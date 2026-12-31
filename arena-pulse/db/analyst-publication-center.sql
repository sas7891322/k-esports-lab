-- Apply ONLY to isolated arena-pulse-analyst-preview, after account management migration.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.ap_analyst_requests ADD COLUMN planned_publish_at timestamptz;
GRANT INSERT(planned_publish_at), UPDATE(planned_publish_at) ON public.ap_analyst_requests TO authenticated;
DROP POLICY ap_request_read ON public.ap_analyst_requests;
DROP POLICY ap_request_insert ON public.ap_analyst_requests;
DROP POLICY ap_request_update ON public.ap_analyst_requests;
CREATE POLICY ap_request_read ON public.ap_analyst_requests FOR SELECT TO authenticated USING(
 EXISTS(SELECT 1 FROM public.ap_analyst_members m WHERE m.user_id=(SELECT auth.user_id()) AND m.active
 AND (((m.role='analyst' OR (m.role='admin' AND (SELECT enabled FROM public.ap_account_capability()))) AND owner_id=m.user_id) OR (m.role='admin' AND owner_id<>m.user_id AND state IN ('submitted','accepted','returned'))))
);
CREATE POLICY ap_request_insert ON public.ap_analyst_requests FOR INSERT TO authenticated WITH CHECK(
 state='draft' AND version=1 AND EXISTS(SELECT 1 FROM public.ap_analyst_members m
 WHERE m.user_id=(SELECT auth.user_id()) AND m.active AND (m.role='analyst' OR (m.role='admin' AND (SELECT enabled FROM public.ap_account_capability()))) AND owner_id=m.user_id)
);
CREATE POLICY ap_request_update ON public.ap_analyst_requests FOR UPDATE TO authenticated
 USING(EXISTS(SELECT 1 FROM public.ap_analyst_members m WHERE m.user_id=(SELECT auth.user_id()) AND m.active
 AND (((m.role='analyst' OR (m.role='admin' AND (SELECT enabled FROM public.ap_account_capability()))) AND owner_id=m.user_id AND state IN ('draft','returned')) OR (m.role='admin' AND owner_id<>m.user_id AND state='submitted'))))
 WITH CHECK(EXISTS(SELECT 1 FROM public.ap_analyst_members m WHERE m.user_id=(SELECT auth.user_id()) AND m.active
 AND (((m.role='analyst' OR (m.role='admin' AND (SELECT enabled FROM public.ap_account_capability()))) AND owner_id=m.user_id AND state IN ('draft','submitted')) OR (m.role='admin' AND owner_id<>m.user_id AND state IN ('accepted','returned')))));
CREATE OR REPLACE FUNCTION public.ap_request_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE member public.ap_analyst_members%ROWTYPE; actor text; subject text; author_ok boolean; expected_subject text;
BEGIN
 IF current_user <> 'authenticated' THEN RAISE EXCEPTION 'authenticated role required' USING ERRCODE='42501'; END IF;
 -- RLS exposes only the active membership matching the validated JWT. No auth schema grant.
 BEGIN SELECT * INTO STRICT member FROM public.ap_analyst_members WHERE active;
 EXCEPTION WHEN NO_DATA_FOUND OR TOO_MANY_ROWS THEN RAISE EXCEPTION 'membership required' USING ERRCODE='42501'; END;
 actor:=member.user_id;
 PERFORM pg_advisory_xact_lock(hashtextextended(actor,418));
 BEGIN SELECT * INTO STRICT member FROM public.ap_analyst_members WHERE active;
 EXCEPTION WHEN NO_DATA_FOUND OR TOO_MANY_ROWS THEN RAISE EXCEPTION 'membership required' USING ERRCODE='42501'; END;
 IF member.user_id<>actor THEN RAISE EXCEPTION 'membership changed' USING ERRCODE='42501'; END IF;
 IF NEW.request->>'operation'='article' THEN subject:=NEW.request->'payload'->>'analystId';
 ELSIF NEW.request->>'operation'='update' THEN subject:=NEW.request->'payload'->>'id';
 ELSE RAISE EXCEPTION 'unsupported operation' USING ERRCODE='42501'; END IF;
 author_ok:=member.role='analyst' OR (member.role='admin' AND NEW.request->>'operation'='article' AND (SELECT enabled FROM public.ap_account_capability()));
 expected_subject:=CASE WHEN member.role='analyst' THEN member.analyst_id ELSE 'editorial-desk' END;
 IF NEW.planned_publish_at IS NOT NULL AND (TG_OP='INSERT' OR NEW.state IN ('draft','submitted','accepted')) THEN
   IF NEW.request->>'operation'<>'article' OR NEW.request->'payload'->>'matchStartAt' IS NULL OR
      NEW.planned_publish_at<=clock_timestamp() OR NEW.planned_publish_at >= (NEW.request->'payload'->>'matchStartAt')::timestamptz THEN
      RAISE EXCEPTION 'invalid publication plan' USING ERRCODE='42501'; END IF;
 END IF;
 IF TG_OP='INSERT' THEN
   IF NOT author_ok OR NEW.owner_id<>actor OR subject IS DISTINCT FROM expected_subject OR NEW.state<>'draft' OR NEW.version<>1 THEN
      RAISE EXCEPTION 'invalid owner or state' USING ERRCODE='42501'; END IF;
   IF (SELECT count(*) FROM public.ap_analyst_requests WHERE owner_id=actor)>=100 THEN RAISE EXCEPTION 'request limit'; END IF;
   NEW.created_at:=clock_timestamp(); NEW.updated_at:=NEW.created_at; RETURN NEW;
 END IF;
 IF NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.id IS DISTINCT FROM OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.version<>OLD.version+1 THEN
    RAISE EXCEPTION 'immutable or stale record' USING ERRCODE='42501'; END IF;
 IF OLD.owner_id=actor THEN
   IF NOT author_ok OR subject IS DISTINCT FROM expected_subject OR OLD.state NOT IN ('draft','returned')
      OR NEW.state NOT IN ('draft','submitted') OR NEW.reviewed_by IS NOT NULL OR NEW.review_note IS NOT NULL
      OR (NEW.state='submitted' AND (OLD.state<>'draft' OR NEW.request IS DISTINCT FROM OLD.request OR NEW.planned_publish_at IS DISTINCT FROM OLD.planned_publish_at)) THEN
      RAISE EXCEPTION 'invalid author transition' USING ERRCODE='42501'; END IF;
 ELSE
   IF member.role<>'admin' OR OLD.owner_id=actor OR OLD.state<>'submitted' OR NEW.state NOT IN ('accepted','returned')
      OR NEW.request IS DISTINCT FROM OLD.request OR NEW.planned_publish_at IS DISTINCT FROM OLD.planned_publish_at OR NEW.reviewed_by IS DISTINCT FROM actor OR length(trim(coalesce(NEW.review_note,'')))=0 THEN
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
COMMIT;
