-- Run only in isolated community-development (not KEL payment or analyst DB).
BEGIN;
ALTER TABLE ap_community.rooms ADD COLUMN source_kind text NOT NULL DEFAULT 'fixture' CHECK(source_kind IN('fixture','legacy_public'));
ALTER TABLE ap_community.rooms ADD COLUMN settlement_state text NOT NULL DEFAULT 'unverified' CHECK(settlement_state IN('unverified','verified','hold'));
ALTER TABLE ap_community.rooms ADD COLUMN result_evidence jsonb;
ALTER TABLE ap_community.rooms ADD COLUMN score_snapshot jsonb;
ALTER TABLE ap_community.articles ADD COLUMN source_author text;
ALTER TABLE ap_community.articles ADD UNIQUE(room_id,source_author);
CREATE TABLE ap_community.sync_state(id integer PRIMARY KEY CHECK(id=1),last_attempt timestamptz NOT NULL DEFAULT '-infinity',last_success timestamptz,ledger_available boolean NOT NULL DEFAULT false);
INSERT INTO ap_community.sync_state(id) VALUES(1);
CREATE FUNCTION ap_community.preview_sync_lease() RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
 WITH leased AS (UPDATE ap_community.sync_state SET last_attempt=now() WHERE id=1 AND last_attempt<=now()-interval '5 minutes' RETURNING 1)
 SELECT EXISTS(SELECT 1 FROM leased);
$$;
CREATE FUNCTION ap_community.preview_import_rooms(p_rows jsonb,p_ledger boolean) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
DECLARE x jsonb; a text; n integer:=0; rid text; prior ap_community.rooms%ROWTYPE; ev jsonb; st text; at_time timestamptz;
BEGIN
 IF jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows)>50 OR p_ledger IS NULL THEN RAISE EXCEPTION 'invalid batch'; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  rid:=x->>'id'; ev:=x->'evidence'; st:=COALESCE(x->>'settlement_state','unverified'); at_time:=(x->>'starts_at')::timestamptz;
  IF rid !~ '^(NBA|football):[A-Za-z0-9:_-]{1,110}$' OR x->>'sport' NOT IN('NBA','football') OR split_part(rid,':',1)<>x->>'sport' OR length(x->>'home') NOT BETWEEN 1 AND 100 OR length(x->>'away') NOT BETWEEN 1 AND 100 OR at_time IS NULL OR st NOT IN('verified','unverified','hold') OR jsonb_typeof(x->'analysts')<>'array' OR jsonb_array_length(x->'analysts')>50 THEN RAISE EXCEPTION 'invalid room'; END IF;
  IF st='verified' AND (NOT p_ledger OR jsonb_typeof(ev)<>'object' OR (ev->>'recordedAt')::timestamptz<at_time OR (ev->>'recordedAt')::timestamptz>now() OR jsonb_typeof(ev->'score')<>'array') THEN RAISE EXCEPTION 'invalid ledger evidence'; END IF;
  SELECT * INTO prior FROM ap_community.rooms WHERE id=rid FOR UPDATE;
  IF FOUND AND (prior.source_kind<>'legacy_public' OR prior.home<>x->>'home' OR prior.away<>x->>'away' OR prior.starts_at<>at_time) THEN CONTINUE; END IF;
  IF FOUND AND prior.settlement_state='verified' AND st='unverified' AND NOT p_ledger THEN st:='verified'; ev:=prior.result_evidence; END IF;
  IF FOUND AND prior.settlement_state='verified' AND st='unverified' THEN st:='hold'; END IF;
  INSERT INTO ap_community.rooms AS r(id,sport,home,away,starts_at,finished_at,preview_fixture,source_kind,settlement_state,result_evidence,score_snapshot)
   VALUES(rid,x->>'sport',x->>'home',x->>'away',at_time,CASE WHEN st='verified' THEN (ev->>'recordedAt')::timestamptz ELSE NULL END,true,'legacy_public',st,CASE WHEN st='verified' THEN ev ELSE NULL END,x->'score')
   ON CONFLICT(id) DO UPDATE SET settlement_state=EXCLUDED.settlement_state,
   finished_at=COALESCE(r.finished_at,EXCLUDED.finished_at),
   result_evidence=COALESCE(EXCLUDED.result_evidence,r.result_evidence),score_snapshot=COALESCE(EXCLUDED.score_snapshot,r.score_snapshot);
  FOR a IN SELECT jsonb_array_elements_text(x->'analysts') LOOP
   IF a !~ '^[A-Za-z0-9:_-]{1,120}$' THEN RAISE EXCEPTION 'invalid analyst'; END IF;
   INSERT INTO ap_community.articles(room_id,author,title,body,access,preview_fixture,source_author)
   VALUES(rid,a,'既有公開分析','既有公開分析索引。此測試站不複製原分析正文或既有付費內容。','public',true,a)
   ON CONFLICT(room_id,source_author) DO NOTHING;
  END LOOP;
  n:=n+1;
 END LOOP;
 UPDATE ap_community.sync_state SET last_success=now(),ledger_available=p_ledger WHERE id=1;
 RETURN n;
END; $$;
-- Preview-only order fixture: one explicit paid proof, never sourced from actual payment data.
CREATE TABLE ap_community.purchase_fixture(order_no text PRIMARY KEY,match_id text NOT NULL,capability_hash text NOT NULL CHECK(length(capability_hash)=64),paid boolean NOT NULL,revoked boolean NOT NULL DEFAULT false);
INSERT INTO ap_community.purchase_fixture(order_no,match_id,capability_hash,paid) VALUES ('PREVIEW-PAID-001','demo-nba',encode(sha256(convert_to('preview-claim-only-2027','UTF8')),'hex'),true),('PREVIEW-PENDING-001','demo-nba',encode(sha256(convert_to('preview-claim-only-2027','UTF8')),'hex'),false);
CREATE TABLE ap_community.purchase_bindings(order_no text PRIMARY KEY,member_id uuid NOT NULL REFERENCES ap_community.members(id),match_id text NOT NULL,proof_hash text NOT NULL CHECK(length(proof_hash)=64),created_at timestamptz NOT NULL DEFAULT now());
-- Production claims require a separately verified existing order; these RPCs are entirely isolated fixtures.
CREATE FUNCTION ap_community.preview_bind_purchase(p_session text,p_order text,p_match text,p_proof text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
DECLARE actor uuid; owner_id uuid;
BEGIN
 SELECT s.member_id INTO actor FROM ap_community.sessions s JOIN ap_community.members m ON m.id=s.member_id WHERE s.token_hash=p_session AND s.expires_at>now() AND NOT m.suspended;
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM ap_community.purchase_fixture WHERE order_no=p_order AND match_id=p_match AND capability_hash=p_proof AND paid AND NOT revoked) THEN RETURN false; END IF;
 INSERT INTO ap_community.purchase_bindings(order_no,member_id,match_id,proof_hash) VALUES(p_order,actor,p_match,p_proof) ON CONFLICT(order_no) DO NOTHING;
 SELECT member_id INTO owner_id FROM ap_community.purchase_bindings WHERE order_no=p_order AND match_id=p_match AND proof_hash=p_proof;
 RETURN COALESCE(owner_id=actor,false);
END; $$;
CREATE FUNCTION ap_community.preview_bound_purchases(p_session text) RETURNS TABLE(match_id text,created_at timestamptz) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
 SELECT b.match_id,b.created_at FROM ap_community.sessions s JOIN ap_community.members m ON m.id=s.member_id JOIN ap_community.purchase_bindings b ON b.member_id=m.id JOIN ap_community.purchase_fixture f ON f.order_no=b.order_no AND f.match_id=b.match_id AND f.capability_hash=b.proof_hash
 WHERE s.token_hash=p_session AND s.expires_at>now() AND NOT m.suspended AND f.paid AND NOT f.revoked;
$$;
REVOKE ALL ON FUNCTION ap_community.preview_sync_lease(),ap_community.preview_import_rooms(jsonb,boolean),ap_community.preview_bind_purchase(text,text,text,text),ap_community.preview_bound_purchases(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ap_community.preview_sync_lease(),ap_community.preview_import_rooms(jsonb,boolean),ap_community.preview_bind_purchase(text,text,text,text),ap_community.preview_bound_purchases(text) TO ap_community_preview;
GRANT SELECT ON ap_community.sync_state TO ap_community_preview;
COMMIT;
