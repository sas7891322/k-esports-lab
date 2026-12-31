-- ONLY the existing isolated arena-pulse-analyst-preview database.
-- Append-only intent, NOT a published article, Git authority, or settlement proof.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.ap_analyst_release_intents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL REFERENCES public.ap_analyst_requests(id),
 request_version integer NOT NULL CHECK(request_version BETWEEN 1 AND 10000),
 request_sha text NOT NULL CHECK(request_sha ~ '^[a-f0-9]{64}$'),
 confirmed_by text NOT NULL REFERENCES public.ap_analyst_members(user_id),
 confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CONSTRAINT ap_release_request_version_unique UNIQUE(request_id,request_version)
);
ALTER TABLE public.ap_analyst_release_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ap_analyst_release_intents FROM PUBLIC, authenticated, anonymous;
-- Existing trusted account manager only. All start/version/state checks repeated at DB clock.
CREATE FUNCTION public.ap_release_confirm(p_request_id uuid,p_version integer)
RETURNS TABLE(id uuid,request_id uuid,request_version integer,request_sha text,confirmed_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor text; r public.ap_analyst_requests%ROWTYPE; i public.ap_analyst_release_intents%ROWTYPE;
BEGIN
 actor:=public.ap_account_assert_manager();
 SELECT q.* INTO r FROM public.ap_analyst_requests q WHERE q.id=p_request_id FOR UPDATE;
 IF NOT FOUND OR p_version IS NULL OR p_version<>r.version THEN
  RAISE EXCEPTION 'RELEASE_STALE' USING ERRCODE='40001'; END IF;
 IF r.state<>'accepted' OR r.reviewed_by IS NULL OR r.reviewed_by=r.owner_id
 OR r.request->>'operation' IS DISTINCT FROM 'article'
 OR r.request->'payload'->>'preparationOnly' IS DISTINCT FROM 'false'
 OR r.request->'payload'->>'matchStartAt' IS NULL
 OR (r.request->'payload'->>'matchStartAt')::timestamptz<=clock_timestamp()
 OR NOT EXISTS(SELECT 1 FROM public.ap_analyst_members u WHERE u.user_id=r.owner_id AND u.active)
 OR NOT EXISTS(SELECT 1 FROM public.ap_analyst_members u WHERE u.user_id=r.reviewed_by AND u.active AND u.role='admin') THEN
  RAISE EXCEPTION 'RELEASE_NOT_READY' USING ERRCODE='23514'; END IF;
 -- DB computes digest from immutable jsonb; no user-supplied time, digest, owner, or state.
 INSERT INTO public.ap_analyst_release_intents AS x(request_id,request_version,request_sha,confirmed_by)
 VALUES(r.id,r.version,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(r.request::text,'UTF8')),'hex'),actor)
 ON CONFLICT ON CONSTRAINT ap_release_request_version_unique DO NOTHING;
 SELECT x.* INTO STRICT i FROM public.ap_analyst_release_intents x WHERE x.request_id=r.id AND x.request_version=r.version;
 RETURN QUERY SELECT i.id,i.request_id,i.request_version,i.request_sha,i.confirmed_at;
END $$;
-- Caller only sees receipts accessible via their authorized requests. No internal identity fields.
CREATE FUNCTION public.ap_release_receipts()
RETURNS TABLE(id uuid,request_id uuid,request_version integer,request_sha text,confirmed_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT i.id,i.request_id,i.request_version,i.request_sha,i.confirmed_at
 FROM public.ap_analyst_release_intents i JOIN public.ap_analyst_requests r ON r.id=i.request_id AND r.version=i.request_version
 JOIN public.ap_analyst_members m ON m.user_id=auth.user_id()::text AND m.active
 WHERE r.state='accepted' AND (m.role='admin' OR (m.role='analyst' AND r.owner_id=m.user_id))
 ORDER BY i.confirmed_at DESC LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.ap_release_confirm(uuid,integer),public.ap_release_receipts() FROM PUBLIC,authenticated,anonymous;
GRANT EXECUTE ON FUNCTION public.ap_release_confirm(uuid,integer),public.ap_release_receipts() TO authenticated;
COMMIT;
