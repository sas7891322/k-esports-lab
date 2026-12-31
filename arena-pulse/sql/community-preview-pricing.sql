-- Isolated community preview only. No orders, payment credentials, or production writes.
BEGIN;
CREATE TABLE ap_community.billing_managers(member_id uuid PRIMARY KEY REFERENCES ap_community.members(id));
CREATE TABLE ap_community.subscription_prices(
 months integer PRIMARY KEY CHECK(months IN(1,3,12)),
 amount_twd integer CHECK(amount_twd BETWEEN 1 AND 100000),
 revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO ap_community.subscription_prices(months) VALUES(1),(3),(12);
CREATE TABLE ap_community.price_audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid NOT NULL REFERENCES ap_community.members(id),
 months integer NOT NULL REFERENCES ap_community.subscription_prices(months),
 previous_twd integer, new_twd integer, revision integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION ap_community.preview_price_manager(p_token text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
 SELECT EXISTS(SELECT 1 FROM ap_community.sessions s JOIN ap_community.members m ON m.id=s.member_id
 JOIN ap_community.billing_managers b ON b.member_id=m.id
 WHERE s.token_hash=p_token AND s.expires_at>now() AND NOT m.suspended);
$$;
CREATE FUNCTION ap_community.preview_price_set(p_token text,p_months integer,p_amount integer,p_revision integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
DECLARE actor_id uuid; old_price integer; old_rev integer;
BEGIN
 SELECT s.member_id INTO actor_id FROM ap_community.sessions s JOIN ap_community.members m ON m.id=s.member_id
 JOIN ap_community.billing_managers b ON b.member_id=m.id
 WHERE s.token_hash=p_token AND s.expires_at>now() AND NOT m.suspended;
 IF actor_id IS NULL OR p_months IS NULL OR p_months NOT IN(1,3,12) OR p_revision IS NULL OR p_revision<0
 OR (p_amount IS NOT NULL AND p_amount NOT BETWEEN 1 AND 100000) THEN RETURN false; END IF;
 SELECT amount_twd,revision INTO old_price,old_rev FROM ap_community.subscription_prices WHERE months=p_months FOR UPDATE;
 IF NOT FOUND OR old_rev<>p_revision THEN RETURN false; END IF;
 IF old_price IS NOT DISTINCT FROM p_amount THEN RETURN true; END IF;
 UPDATE ap_community.subscription_prices SET amount_twd=p_amount,revision=old_rev+1,updated_at=now() WHERE months=p_months;
 INSERT INTO ap_community.price_audit(actor,months,previous_twd,new_twd,revision) VALUES(actor_id,p_months,old_price,p_amount,old_rev+1);
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION ap_community.preview_price_manager(text),ap_community.preview_price_set(text,integer,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ap_community.preview_price_manager(text),ap_community.preview_price_set(text,integer,integer,integer) TO ap_community_preview;
GRANT SELECT ON ap_community.subscription_prices TO ap_community_preview;
COMMIT;
