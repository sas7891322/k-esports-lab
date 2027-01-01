-- Additive production schema in existing KEL database: no original order mutations, no fixtures.
BEGIN;
CREATE SCHEMA ap_community;
REVOKE ALL ON SCHEMA ap_community FROM PUBLIC;
CREATE TABLE ap_community.members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), username text UNIQUE NOT NULL CHECK(username ~ '^[a-z0-9_]{3,24}$'),
 password_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), suspended boolean NOT NULL DEFAULT false,
 muted_until timestamptz, CHECK(length(password_hash)=161)
);
CREATE TABLE ap_community.sessions (
 token_hash text PRIMARY KEY CHECK(length(token_hash)=64), member_id uuid NOT NULL REFERENCES ap_community.members(id),
 expires_at timestamptz NOT NULL
);
CREATE TABLE ap_community.rooms (
 id text PRIMARY KEY, sport text NOT NULL, home text NOT NULL, away text NOT NULL, starts_at timestamptz NOT NULL,
 finished_at timestamptz, preview_fixture boolean NOT NULL DEFAULT false CHECK(NOT preview_fixture)
);
CREATE TABLE ap_community.articles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), room_id text NOT NULL REFERENCES ap_community.rooms(id), author text NOT NULL,
 title text NOT NULL, body text NOT NULL, access text NOT NULL CHECK(access IN ('public','locked')),
 published_at timestamptz NOT NULL DEFAULT now(), preview_fixture boolean NOT NULL DEFAULT false CHECK(NOT preview_fixture)
);
CREATE TABLE ap_community.messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, room_id text NOT NULL REFERENCES ap_community.rooms(id),
 member_id uuid NOT NULL REFERENCES ap_community.members(id), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 400),
 created_at timestamptz NOT NULL DEFAULT now(), hidden_at timestamptz
);
CREATE INDEX ON ap_community.messages(room_id,id DESC);
CREATE TABLE ap_community.rate_limits (key text PRIMARY KEY, window_start timestamptz NOT NULL, attempts integer NOT NULL);
CREATE TABLE ap_community.member_roles(
 member_id uuid PRIMARY KEY REFERENCES ap_community.members(id),
 role text NOT NULL CHECK(role IN ('analyst','moderator')),
 display_name text NOT NULL CHECK(length(display_name) BETWEEN 1 AND 40)
);
CREATE TABLE ap_community.match_catalog(
 id text PRIMARY KEY,sport text NOT NULL,home text NOT NULL,away text NOT NULL,
 starts_at timestamptz NOT NULL,finished_at timestamptz,
 CHECK(finished_at IS NULL OR finished_at>=starts_at)
);
ALTER TABLE ap_community.articles ADD COLUMN author_member_id uuid REFERENCES ap_community.members(id);
ALTER TABLE ap_community.articles ADD UNIQUE(room_id,author_member_id);
CREATE TABLE ap_community.reports(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message_id bigint NOT NULL REFERENCES ap_community.messages(id),
 reporter_id uuid NOT NULL REFERENCES ap_community.members(id), reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 200),
 created_at timestamptz NOT NULL DEFAULT now(),resolved_at timestamptz, UNIQUE(message_id,reporter_id)
);
CREATE TABLE ap_community.moderation_log(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),moderator_id uuid NOT NULL REFERENCES ap_community.members(id),
 target_id uuid NOT NULL REFERENCES ap_community.members(id),message_id bigint NOT NULL REFERENCES ap_community.messages(id),
 action text NOT NULL CHECK(action IN ('warn','hide','mute','suspend')),reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 200),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION ap_community.production_moderate(p_token text,p_message bigint,p_action text,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
DECLARE actor uuid; target uuid;
BEGIN
 SELECT s.member_id INTO actor FROM ap_community.sessions s JOIN ap_community.members m ON m.id=s.member_id
 JOIN ap_community.member_roles r ON r.member_id=m.id WHERE s.token_hash=p_token AND s.expires_at>now() AND NOT m.suspended AND r.role='moderator';
 IF actor IS NULL OR p_action NOT IN ('warn','hide','mute','suspend') OR length(p_reason) NOT BETWEEN 1 AND 200 THEN RETURN false; END IF;
 SELECT member_id INTO target FROM ap_community.messages WHERE id=p_message;
 IF target IS NULL OR target=actor OR EXISTS(SELECT 1 FROM ap_community.member_roles WHERE member_id=target AND role='moderator') THEN RETURN false; END IF;
 IF p_action='hide' THEN UPDATE ap_community.messages SET hidden_at=COALESCE(hidden_at,now()) WHERE id=p_message;
 ELSIF p_action='mute' THEN UPDATE ap_community.members SET muted_until=GREATEST(COALESCE(muted_until,now()),now()+interval '1 hour') WHERE id=target;
 ELSIF p_action='suspend' THEN UPDATE ap_community.members SET suspended=true WHERE id=target; DELETE FROM ap_community.sessions WHERE member_id=target;
 END IF;
 INSERT INTO ap_community.moderation_log(moderator_id,target_id,message_id,action,reason) VALUES(actor,target,p_message,p_action,p_reason);
 UPDATE ap_community.reports SET resolved_at=COALESCE(resolved_at,now()) WHERE message_id=p_message;
 RETURN true;
END; $$;
ALTER TABLE ap_community.rooms ADD COLUMN source_kind text NOT NULL DEFAULT 'legacy_public' CHECK(source_kind='legacy_public');
ALTER TABLE ap_community.rooms ADD COLUMN settlement_state text NOT NULL DEFAULT 'unverified' CHECK(settlement_state IN('unverified','verified','hold'));
ALTER TABLE ap_community.rooms ADD COLUMN result_evidence jsonb;
ALTER TABLE ap_community.rooms ADD COLUMN score_snapshot jsonb;
ALTER TABLE ap_community.articles ADD COLUMN source_author text;
ALTER TABLE ap_community.articles ADD UNIQUE(room_id,source_author);
CREATE TABLE ap_community.sync_state(id integer PRIMARY KEY CHECK(id=1),last_attempt timestamptz NOT NULL DEFAULT '-infinity',last_success timestamptz,ledger_available boolean NOT NULL DEFAULT false);
INSERT INTO ap_community.sync_state(id) VALUES(1);
CREATE FUNCTION ap_community.production_sync_lease() RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
 WITH leased AS (UPDATE ap_community.sync_state SET last_attempt=now() WHERE id=1 AND last_attempt<=now()-interval '5 minutes' RETURNING 1)
 SELECT EXISTS(SELECT 1 FROM leased);
$$;
CREATE FUNCTION ap_community.production_import_rooms(p_rows jsonb,p_ledger boolean) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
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
   VALUES(rid,x->>'sport',x->>'home',x->>'away',at_time,CASE WHEN st='verified' THEN (ev->>'recordedAt')::timestamptz ELSE NULL END,false,'legacy_public',st,CASE WHEN st='verified' THEN ev ELSE NULL END,x->'score')
   ON CONFLICT(id) DO UPDATE SET settlement_state=EXCLUDED.settlement_state,
   finished_at=COALESCE(r.finished_at,EXCLUDED.finished_at),
   result_evidence=COALESCE(EXCLUDED.result_evidence,r.result_evidence),score_snapshot=COALESCE(EXCLUDED.score_snapshot,r.score_snapshot);
  FOR a IN SELECT jsonb_array_elements_text(x->'analysts') LOOP
   IF a !~ '^[A-Za-z0-9:_-]{1,120}$' THEN RAISE EXCEPTION 'invalid analyst'; END IF;
   INSERT INTO ap_community.articles(room_id,author,title,body,access,preview_fixture,source_author)
   VALUES(rid,a,'既有公開分析','既有公開分析索引。請前往分析師總覽閱讀原分析。','public',false,a)
   ON CONFLICT(room_id,source_author) DO NOTHING;
  END LOOP;
  n:=n+1;
 END LOOP;
 UPDATE ap_community.sync_state SET last_success=now(),ledger_available=p_ledger WHERE id=1;
 RETURN n;
END; $$;
CREATE TABLE ap_community.production_marker(id integer PRIMARY KEY CHECK(id=1));
INSERT INTO ap_community.production_marker VALUES(1);
REVOKE ALL ON ALL TABLES IN SCHEMA ap_community FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ap_community FROM PUBLIC;
COMMIT;
