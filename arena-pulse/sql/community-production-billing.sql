-- Candidate migration: only on existing KEL payment DB after verification. No modifications to public tables.
BEGIN;
CREATE SCHEMA ap_billing;
REVOKE ALL ON SCHEMA ap_billing FROM PUBLIC;
CREATE TABLE ap_billing.legacy_claims(order_no text PRIMARY KEY,member_id uuid NOT NULL,match_id text NOT NULL,proof_hash text NOT NULL CHECK(length(proof_hash)=64),recovered boolean NOT NULL,claimed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE ap_billing.plans(months integer PRIMARY KEY CHECK(months IN(1,3,12)),amount_twd integer CHECK(amount_twd BETWEEN 1 AND 100000),revision integer NOT NULL DEFAULT 0);
INSERT INTO ap_billing.plans(months) VALUES(1),(3),(12);
CREATE TABLE ap_billing.price_audit(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor text NOT NULL,months integer NOT NULL,old_amount integer,new_amount integer,revision integer NOT NULL,changed_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION ap_billing.set_plan(p_actor text,p_months integer,p_amount integer,p_revision integer) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,ap_billing AS $$
DECLARE r ap_billing.plans%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 120 OR p_revision IS NULL OR p_revision<0 OR (p_amount IS NOT NULL AND p_amount NOT BETWEEN 1 AND 100000) THEN RETURN false; END IF;
 SELECT * INTO r FROM ap_billing.plans WHERE months=p_months FOR UPDATE;
 IF NOT FOUND OR r.revision<>p_revision THEN RETURN false; END IF;
 IF r.amount_twd IS NOT DISTINCT FROM p_amount THEN RETURN true; END IF;
 UPDATE ap_billing.plans SET amount_twd=p_amount,revision=revision+1 WHERE months=p_months;
 INSERT INTO ap_billing.price_audit(actor,months,old_amount,new_amount,revision) VALUES(p_actor,p_months,r.amount_twd,p_amount,r.revision+1);
 RETURN true;
END $$;
CREATE TABLE ap_billing.subscription_orders(order_no text PRIMARY KEY CHECK(order_no ~ '^AP[A-Z0-9]{18}$'),member_id uuid NOT NULL,months integer NOT NULL REFERENCES ap_billing.plans(months),amount_twd integer NOT NULL CHECK(amount_twd BETWEEN 1 AND 100000),revision integer NOT NULL,state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','paid')),created_at timestamptz NOT NULL DEFAULT now(),paid_at timestamptz,expires_at timestamptz,trade_no text UNIQUE,mac text,revoked_at timestamptz);
CREATE INDEX ON ap_billing.subscription_orders(member_id,expires_at);
CREATE FUNCTION ap_billing.valid_legacy(p_order text,p_match text,p_hash text,p_recovered boolean) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,ap_billing,public AS $$
DECLARE ok boolean;
BEGIN
 SELECT EXISTS(SELECT 1 FROM public.orders o JOIN public.matches m ON m.id=o.match_id
 WHERE o.merchant_trade_no=p_order AND o.match_id=p_match AND o.environment='production' AND o.status='paid' AND o.paid_at IS NOT NULL AND o.amount>0 AND o.raw_result->>'RtnCode'='1' AND COALESCE(o.raw_result->>'SimulatePaid','0')<>'1' AND o.raw_result->>'TradeNo'=o.ecpay_trade_no AND o.raw_result->>'MerchantTradeNo'=o.merchant_trade_no AND o.raw_result->>'TradeAmt'=o.amount::text AND o.raw_result->>'CheckMacValue' ~ '^[A-Fa-f0-9]{64}$' AND m.data->>'premium'='true' AND (p_recovered OR o.client_token_hash=p_hash)) INTO ok;
 IF NOT ok THEN RETURN false; END IF;
 IF NOT p_recovered THEN RETURN true; END IF;
 IF to_regclass('public.kel_purchase_recovery') IS NULL THEN RETURN false; END IF;
 EXECUTE 'SELECT EXISTS(SELECT 1 FROM public.kel_purchase_recovery r JOIN public.orders o ON o.merchant_trade_no=r.order_no WHERE r.order_no=$1 AND r.match_id=$2 AND r.access_hash=$3 AND r.redeemed_at IS NOT NULL AND r.revoked_at IS NULL AND r.amount=o.amount AND r.trade_no=o.ecpay_trade_no)' INTO ok USING p_order,p_match,p_hash;
 RETURN ok;
END $$;
CREATE FUNCTION ap_billing.claim_legacy(p_member uuid,p_order text,p_match text,p_hash text,p_recovered boolean) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,ap_billing AS $$
BEGIN
 IF p_member IS NULL OR p_recovered IS NULL OR p_hash IS NULL OR length(p_hash)<>64 OR NOT ap_billing.valid_legacy(p_order,p_match,p_hash,p_recovered) THEN RETURN false; END IF;
 INSERT INTO ap_billing.legacy_claims(order_no,member_id,match_id,proof_hash,recovered) VALUES(p_order,p_member,p_match,p_hash,p_recovered) ON CONFLICT(order_no) DO NOTHING;
 RETURN EXISTS(SELECT 1 FROM ap_billing.legacy_claims WHERE order_no=p_order AND member_id=p_member AND match_id=p_match AND ap_billing.valid_legacy(order_no,match_id,proof_hash,recovered));
END $$;
CREATE FUNCTION ap_billing.member_has_legacy(p_member uuid,p_match text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,ap_billing AS $$
 SELECT EXISTS(SELECT 1 FROM ap_billing.legacy_claims WHERE member_id=p_member AND match_id=p_match AND ap_billing.valid_legacy(order_no,match_id,proof_hash,recovered));
$$;
CREATE FUNCTION ap_billing.member_history(p_member uuid) RETURNS TABLE(order_no text,kind text,match_id text,months integer,amount integer,state text,paid_at timestamptz,expires_at timestamptz) LANGUAGE sql STABLE SET search_path=pg_catalog,ap_billing,public AS $$
 SELECT c.order_no,'legacy',c.match_id,NULL::integer,o.amount,CASE WHEN ap_billing.valid_legacy(c.order_no,c.match_id,c.proof_hash,c.recovered) THEN 'paid' ELSE 'review' END,o.paid_at,NULL::timestamptz FROM ap_billing.legacy_claims c JOIN public.orders o ON o.merchant_trade_no=c.order_no WHERE c.member_id=p_member
 UNION ALL SELECT s.order_no,'subscription',NULL::text,s.months,s.amount_twd,CASE WHEN s.revoked_at IS NOT NULL THEN 'revoked' ELSE s.state END,s.paid_at,s.expires_at FROM ap_billing.subscription_orders s WHERE s.member_id=p_member;
$$;
CREATE FUNCTION ap_billing.create_subscription(p_member uuid,p_order text,p_months integer,p_revision integer) RETURNS TABLE(order_no text,months integer,amount_twd integer,state text) LANGUAGE sql SET search_path=pg_catalog,ap_billing AS $$
 INSERT INTO ap_billing.subscription_orders AS s(member_id,order_no,months,amount_twd,revision) SELECT p_member,p_order,p.months,p.amount_twd,p.revision FROM ap_billing.plans p WHERE p.months=p_months AND p.revision=p_revision AND p.amount_twd IS NOT NULL ON CONFLICT DO NOTHING RETURNING s.order_no,s.months,s.amount_twd,s.state;
$$;
CREATE FUNCTION ap_billing.settle_subscription(p_order text,p_amount integer,p_trade text,p_mac text) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,ap_billing AS $$
DECLARE r ap_billing.subscription_orders%ROWTYPE; t timestamptz; base timestamptz;
BEGIN
 IF p_amount IS NULL OR p_trade IS NULL OR p_trade !~ '^[A-Za-z0-9]{1,20}$' OR p_mac IS NULL OR p_mac !~ '^[A-F0-9]{64}$' THEN RETURN false; END IF;
 SELECT * INTO r FROM ap_billing.subscription_orders WHERE order_no=p_order;
 IF NOT FOUND OR r.amount_twd<>p_amount THEN RETURN false; END IF;
 -- serialize all callbacks for this member, including multiple renewals.
 PERFORM pg_advisory_xact_lock(hashtextextended(r.member_id::text,42115));
 SELECT * INTO r FROM ap_billing.subscription_orders WHERE order_no=p_order FOR UPDATE;
 IF r.state='paid' THEN RETURN r.trade_no=p_trade; END IF;
 IF EXISTS(SELECT 1 FROM ap_billing.subscription_orders WHERE trade_no=p_trade) THEN RETURN false; END IF;
 t:=now(); SELECT GREATEST(t,COALESCE(max(expires_at),t)) INTO base FROM ap_billing.subscription_orders WHERE member_id=r.member_id AND state='paid' AND revoked_at IS NULL;
 UPDATE ap_billing.subscription_orders SET state='paid',paid_at=t,expires_at=((base AT TIME ZONE 'Asia/Taipei')+make_interval(months=>r.months)) AT TIME ZONE 'Asia/Taipei',trade_no=p_trade,mac=p_mac WHERE order_no=p_order;
 RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA ap_billing FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ap_billing FROM PUBLIC;
COMMIT;
