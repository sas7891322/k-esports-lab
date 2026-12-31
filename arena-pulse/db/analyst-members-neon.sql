-- ISOLATED NEW ARENA PULSE ANALYST TEST DATABASE ONLY.
-- Requires enabled Neon Data API auth.user_id() and authenticated role.
-- No public archive / settlement / existing site tables. Do not run on existing projects.
BEGIN;
CREATE TABLE public.ap_analyst_members (
 user_id text PRIMARY KEY CHECK (char_length(user_id) BETWEEN 1 AND 200),
 role text NOT NULL CHECK (role IN ('analyst','admin')),
 analyst_id text UNIQUE,
 active boolean NOT NULL DEFAULT true,
 CHECK ((role='admin' AND analyst_id IS NULL) OR
 (role='analyst' AND analyst_id ~ '^[a-z0-9][a-z0-9-]{1,47}$' AND analyst_id <> 'editorial-desk' AND analyst_id IS NOT NULL))
);
CREATE TABLE public.ap_analyst_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id text NOT NULL REFERENCES public.ap_analyst_members(user_id),
 request jsonb NOT NULL CHECK (
 jsonb_typeof(request)='object' AND octet_length(request::text)<=65536
 AND request ?& ARRAY['schemaVersion','kind','operation','payload']
 AND request - ARRAY['schemaVersion','kind','operation','payload']='{}'::jsonb
 AND request->'schemaVersion'='1'::jsonb
 AND request->>'kind'='arena-pulse-analyst-management-request'
 AND request->>'operation' IN ('article','update')
 AND jsonb_typeof(request->'payload')='object'
 ),
 state text NOT NULL CHECK (state IN ('draft','submitted','returned','accepted')),
 version integer NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 10000),
 review_note text CHECK (review_note IS NULL OR char_length(review_note) BETWEEN 1 AND 300),
 reviewed_by text REFERENCES public.ap_analyst_members(user_id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((state IN ('draft','submitted') AND review_note IS NULL AND reviewed_by IS NULL) OR
 (state IN ('accepted','returned') AND review_note IS NOT NULL AND reviewed_by IS NOT NULL AND reviewed_by<>owner_id))
);
CREATE INDEX ap_analyst_request_owner ON public.ap_analyst_requests(owner_id,updated_at DESC);
CREATE UNIQUE INDEX ap_analyst_article_unique ON public.ap_analyst_requests(owner_id,(request->'payload'->>'sport'),(request->'payload'->'draft'->>'id')) WHERE request->>'operation'='article';
CREATE UNIQUE INDEX ap_analyst_profile_pending ON public.ap_analyst_requests(owner_id) WHERE request->>'operation'='update' AND state<>'accepted';
CREATE INDEX ap_analyst_request_state ON public.ap_analyst_requests(state,updated_at DESC);
CREATE TABLE public.ap_analyst_request_audit (
 audit_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 request_id uuid NOT NULL REFERENCES public.ap_analyst_requests(id),
 actor text NOT NULL,
 old_state text,
 new_state text NOT NULL,
 version integer NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(request_id,version)
);
ALTER TABLE public.ap_analyst_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ap_analyst_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ap_analyst_request_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ap_analyst_members,public.ap_analyst_requests,public.ap_analyst_request_audit FROM PUBLIC, authenticated, anonymous;
GRANT SELECT ON public.ap_analyst_members TO authenticated;
GRANT SELECT ON public.ap_analyst_requests TO authenticated;
GRANT INSERT(owner_id,request,state,version) ON public.ap_analyst_requests TO authenticated;
GRANT UPDATE(request,state,version,review_note,reviewed_by) ON public.ap_analyst_requests TO authenticated;
CREATE POLICY ap_member_self ON public.ap_analyst_members FOR SELECT TO authenticated
 USING(user_id=(SELECT auth.user_id()) AND active);
CREATE POLICY ap_request_read ON public.ap_analyst_requests FOR SELECT TO authenticated USING(
 EXISTS(SELECT 1 FROM public.ap_analyst_members m WHERE m.user_id=(SELECT auth.user_id()) AND m.active
 AND ((m.role='analyst' AND owner_id=m.user_id) OR (m.role='admin' AND state IN ('submitted','accepted','returned'))))
);
CREATE POLICY ap_request_insert ON public.ap_analyst_requests FOR INSERT TO authenticated WITH CHECK(
 state='draft' AND version=1 AND EXISTS(SELECT 1 FROM public.ap_analyst_members m
 WHERE m.user_id=(SELECT auth.user_id()) AND m.active AND m.role='analyst' AND owner_id=m.user_id)
);
CREATE POLICY ap_request_update ON public.ap_analyst_requests FOR UPDATE TO authenticated
 USING(EXISTS(SELECT 1 FROM public.ap_analyst_members m WHERE m.user_id=(SELECT auth.user_id()) AND m.active
 AND ((m.role='analyst' AND owner_id=m.user_id AND state IN ('draft','returned')) OR (m.role='admin' AND state='submitted'))))
 WITH CHECK(EXISTS(SELECT 1 FROM public.ap_analyst_members m WHERE m.user_id=(SELECT auth.user_id()) AND m.active
 AND ((m.role='analyst' AND owner_id=m.user_id AND state IN ('draft','submitted')) OR (m.role='admin' AND state IN ('accepted','returned')))));
CREATE FUNCTION public.ap_request_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE member public.ap_analyst_members%ROWTYPE; actor text; subject text;
BEGIN
 IF current_user <> 'authenticated' THEN RAISE EXCEPTION 'authenticated role required' USING ERRCODE='42501'; END IF;
 -- RLS exposes only the active membership matching the validated JWT. No auth schema grant.
 BEGIN SELECT * INTO STRICT member FROM public.ap_analyst_members WHERE active;
 EXCEPTION WHEN NO_DATA_FOUND OR TOO_MANY_ROWS THEN RAISE EXCEPTION 'membership required' USING ERRCODE='42501'; END;
 actor:=member.user_id;
 IF NEW.request->>'operation'='article' THEN subject:=NEW.request->'payload'->>'analystId';
 ELSIF NEW.request->>'operation'='update' THEN subject:=NEW.request->'payload'->>'id';
 ELSE RAISE EXCEPTION 'unsupported operation' USING ERRCODE='42501'; END IF;
 IF TG_OP='INSERT' THEN
   IF member.role<>'analyst' OR NEW.owner_id<>actor OR subject IS DISTINCT FROM member.analyst_id OR NEW.state<>'draft' OR NEW.version<>1 THEN
      RAISE EXCEPTION 'invalid owner or state' USING ERRCODE='42501'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(actor, 418));
   IF (SELECT count(*) FROM public.ap_analyst_requests WHERE owner_id=actor)>=100 THEN RAISE EXCEPTION 'request limit'; END IF;
   NEW.created_at:=clock_timestamp(); NEW.updated_at:=NEW.created_at; RETURN NEW;
 END IF;
 IF NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.id IS DISTINCT FROM OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.version<>OLD.version+1 THEN
    RAISE EXCEPTION 'immutable or stale record' USING ERRCODE='42501'; END IF;
 IF member.role='analyst' THEN
   IF OLD.owner_id<>actor OR subject IS DISTINCT FROM member.analyst_id OR OLD.state NOT IN ('draft','returned')
      OR NEW.state NOT IN ('draft','submitted') OR NEW.reviewed_by IS NOT NULL OR NEW.review_note IS NOT NULL
      OR (NEW.state='submitted' AND (OLD.state<>'draft' OR NEW.request IS DISTINCT FROM OLD.request)) THEN
      RAISE EXCEPTION 'invalid author transition' USING ERRCODE='42501'; END IF;
 ELSE
   IF member.role<>'admin' OR OLD.owner_id=actor OR OLD.state<>'submitted' OR NEW.state NOT IN ('accepted','returned')
      OR NEW.request IS DISTINCT FROM OLD.request OR NEW.reviewed_by IS DISTINCT FROM actor OR length(trim(coalesce(NEW.review_note,'')))=0 THEN
      RAISE EXCEPTION 'invalid review transition' USING ERRCODE='42501'; END IF;
 END IF;
 IF NEW.state IN ('submitted','accepted') AND NEW.request->>'operation'='article' THEN
   IF NEW.request->'payload'->>'preparationOnly' IS DISTINCT FROM 'false' OR
      NEW.request->'payload'->>'matchStartAt' IS NULL OR
      (NEW.request->'payload'->>'matchStartAt')::timestamptz <= clock_timestamp() THEN
        RAISE EXCEPTION 'scheduled match required' USING ERRCODE='42501'; END IF;
 END IF;
 NEW.updated_at:=clock_timestamp(); RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.ap_request_guard() FROM PUBLIC, authenticated, anonymous;
CREATE TRIGGER ap_request_guard BEFORE INSERT OR UPDATE ON public.ap_analyst_requests FOR EACH ROW EXECUTE FUNCTION public.ap_request_guard();
-- Definer restricted to writing an audit row; no caller-supplied SQL, no data returned, not callable as RPC.
CREATE FUNCTION public.ap_request_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 INSERT INTO public.ap_analyst_request_audit(request_id,actor,old_state,new_state,version)
 VALUES(NEW.id,auth.user_id(),CASE WHEN TG_OP='UPDATE' THEN OLD.state ELSE NULL END,NEW.state,NEW.version);
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.ap_request_audit() FROM PUBLIC, authenticated, anonymous;
CREATE TRIGGER ap_request_audit AFTER INSERT OR UPDATE ON public.ap_analyst_requests FOR EACH ROW EXECUTE FUNCTION public.ap_request_audit();
COMMIT;
-- Membership provisioning is deliberately operator-only and never via the web UI:
-- INSERT INTO public.ap_analyst_members(user_id,role,analyst_id) VALUES (<actual auth user id>,'analyst',<verified public directory id>);
-- INSERT INTO public.ap_analyst_members(user_id,role,analyst_id) VALUES (<actual auth user id>,'admin',NULL);
