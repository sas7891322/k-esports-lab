-- ONLY arena-pulse-analyst-preview. New isolated, append-only public publication archive.
-- Provision a narrowly scoped LOGIN password separately, solely in Preview environment.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE ROLE ap_direct_gateway NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO ap_direct_gateway;
CREATE TABLE public.ap_analyst_direct_publications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE REFERENCES public.ap_analyst_requests(id),
 request_version integer NOT NULL CHECK(request_version BETWEEN 1 AND 10000),
 actor_id text NOT NULL REFERENCES public.ap_analyst_members(user_id),
 analyst_id text NOT NULL,
 sport text NOT NULL CHECK(sport IN ('NBA','football')),
 article_id text NOT NULL,
 match_id text NOT NULL,
 match_start_at timestamptz NOT NULL,
 match_snapshot jsonb NOT NULL,
 request jsonb NOT NULL,
 request_sha text NOT NULL CHECK(request_sha ~ '^[a-f0-9]{64}$'),
 published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(published_at<match_start_at),
 UNIQUE(sport,article_id), UNIQUE(analyst_id,sport,match_id)
);
CREATE INDEX ap_direct_published_time ON public.ap_analyst_direct_publications(published_at DESC,id);
CREATE TABLE public.ap_analyst_direct_moderation (
 publication_id uuid PRIMARY KEY REFERENCES public.ap_analyst_direct_publications(id),
 actor_id text NOT NULL REFERENCES public.ap_analyst_members(user_id),
 reason text NOT NULL CHECK(char_length(trim(reason)) BETWEEN 1 AND 300),
 hidden_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.ap_analyst_direct_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ap_analyst_direct_moderation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ap_analyst_direct_publications,public.ap_analyst_direct_moderation FROM PUBLIC,authenticated,anonymous,ap_direct_gateway;
-- Published requests cannot be edited even through legacy Data API routes.
CREATE FUNCTION public.ap_direct_lock_request() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.ap_analyst_direct_publications p WHERE p.request_id=OLD.id) THEN
   RAISE EXCEPTION 'DIRECT_PUBLISHED_LOCKED' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ap_direct_lock_request() FROM PUBLIC,authenticated,anonymous,ap_direct_gateway;
CREATE TRIGGER ap_direct_lock_request BEFORE UPDATE ON public.ap_analyst_requests FOR EACH ROW EXECUTE FUNCTION public.ap_direct_lock_request();
-- Only the branch-specific trusted backend role calls this procedure. Browser JWT roles cannot.
CREATE FUNCTION public.ap_direct_publish(p_actor text,p_request_id uuid,p_version integer,p_request jsonb,p_match jsonb)
RETURNS TABLE(id uuid,request_id uuid,request_version integer,published_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.ap_analyst_requests%ROWTYPE; m public.ap_analyst_members%ROWTYPE; p public.ap_analyst_direct_publications%ROWTYPE; aid text; start_at timestamptz;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor,418));
 SELECT u.* INTO m FROM public.ap_analyst_members u WHERE u.user_id=p_actor AND u.active;
 IF NOT FOUND THEN RAISE EXCEPTION 'DIRECT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 aid:=CASE WHEN m.role='analyst' THEN m.analyst_id WHEN m.role='admin' AND EXISTS(SELECT 1 FROM public.ap_analyst_account_managers g WHERE g.user_id=m.user_id) THEN 'editorial-desk' ELSE NULL END;
 IF aid IS NULL THEN RAISE EXCEPTION 'DIRECT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT q.* INTO r FROM public.ap_analyst_requests q WHERE q.id=p_request_id FOR UPDATE;
 IF NOT FOUND OR r.owner_id<>p_actor THEN RAISE EXCEPTION 'DIRECT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF r.version<>p_version OR r.request IS DISTINCT FROM p_request THEN RAISE EXCEPTION 'DIRECT_STALE' USING ERRCODE='40001'; END IF;
 SELECT x.* INTO p FROM public.ap_analyst_direct_publications x WHERE x.request_id=r.id;
 IF FOUND THEN RETURN QUERY SELECT p.id,p.request_id,p.request_version,p.published_at; RETURN; END IF;
 IF r.state NOT IN ('draft','submitted','accepted') OR r.request->>'operation'<>'article'
 OR r.request->'payload'->>'analystId' IS DISTINCT FROM aid
 OR r.request->'payload'->>'preparationOnly' IS DISTINCT FROM 'false'
 OR r.request->'payload'->>'sport' NOT IN ('NBA','football')
 OR r.request->'payload'->>'matchStartAt' IS NULL OR p_match->>'startAt' IS NULL
 OR p_match->>'status' IS DISTINCT FROM 'scheduled'
 OR p_match->>'id' IS DISTINCT FROM r.request->'payload'->'draft'->>'matchId'
 THEN RAISE EXCEPTION 'DIRECT_NOT_READY' USING ERRCODE='23514'; END IF;
 start_at:=(r.request->'payload'->>'matchStartAt')::timestamptz;
 IF start_at IS DISTINCT FROM (p_match->>'startAt')::timestamptz OR start_at<=clock_timestamp() THEN RAISE EXCEPTION 'DIRECT_NOT_READY' USING ERRCODE='23514'; END IF;
 INSERT INTO public.ap_analyst_direct_publications(request_id,request_version,actor_id,analyst_id,sport,article_id,match_id,match_start_at,match_snapshot,request,request_sha)
 VALUES(r.id,r.version,p_actor,aid,r.request->'payload'->>'sport',r.request->'payload'->'draft'->>'id',p_match->>'id',start_at,p_match,r.request,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(r.request::text,'UTF8')),'hex')) RETURNING * INTO p;
 RETURN QUERY SELECT p.id,p.request_id,p.request_version,p.published_at;
END $$;
-- Public read projection never includes account IDs, draft IDs, moderation reasons or source request metadata.
CREATE FUNCTION public.ap_direct_feed()
RETURNS TABLE(id uuid,analyst_id text,sport text,draft jsonb,match_snapshot jsonb,published_at timestamptz,request_sha text)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT p.id,p.analyst_id,p.sport,p.request->'payload'->'draft',p.match_snapshot,p.published_at,p.request_sha
 FROM public.ap_analyst_direct_publications p LEFT JOIN public.ap_analyst_direct_moderation h ON h.publication_id=p.id
 WHERE h.publication_id IS NULL ORDER BY p.published_at DESC,p.id LIMIT 201
$$;
CREATE FUNCTION public.ap_direct_status(p_actor text)
RETURNS TABLE(id uuid,request_id uuid,request_version integer,analyst_id text,sport text,title text,published_at timestamptz,hidden_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT p.id,p.request_id,p.request_version,p.analyst_id,p.sport,p.request->'payload'->'draft'->>'title',p.published_at,h.hidden_at
 FROM public.ap_analyst_members m JOIN public.ap_analyst_direct_publications p ON p.actor_id=m.user_id OR
 (m.role='admin' AND EXISTS(SELECT 1 FROM public.ap_analyst_account_managers g WHERE g.user_id=m.user_id))
 LEFT JOIN public.ap_analyst_direct_moderation h ON h.publication_id=p.id
 WHERE m.user_id=p_actor AND m.active ORDER BY p.published_at DESC,p.id LIMIT 201
$$;
CREATE FUNCTION public.ap_direct_hide(p_actor text,p_id uuid,p_reason text)
RETURNS TABLE(id uuid,hidden_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h public.ap_analyst_direct_moderation%ROWTYPE;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor,418));
 IF NOT EXISTS(SELECT 1 FROM public.ap_analyst_members m JOIN public.ap_analyst_account_managers g ON g.user_id=m.user_id WHERE m.user_id=p_actor AND m.role='admin' AND m.active) THEN RAISE EXCEPTION 'DIRECT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_reason IS NULL OR char_length(trim(p_reason)) NOT BETWEEN 1 AND 300 OR NOT EXISTS(SELECT 1 FROM public.ap_analyst_direct_publications p WHERE p.id=p_id) THEN RAISE EXCEPTION 'DIRECT_NOT_READY' USING ERRCODE='23514'; END IF;
 INSERT INTO public.ap_analyst_direct_moderation(publication_id,actor_id,reason) VALUES(p_id,p_actor,trim(p_reason)) ON CONFLICT(publication_id) DO NOTHING;
 SELECT x.* INTO STRICT h FROM public.ap_analyst_direct_moderation x WHERE x.publication_id=p_id;
 RETURN QUERY SELECT h.publication_id,h.hidden_at;
END $$;
REVOKE ALL ON FUNCTION public.ap_direct_publish(text,uuid,integer,jsonb,jsonb),public.ap_direct_feed(),public.ap_direct_status(text),public.ap_direct_hide(text,uuid,text) FROM PUBLIC,authenticated,anonymous;
GRANT EXECUTE ON FUNCTION public.ap_direct_publish(text,uuid,integer,jsonb,jsonb),public.ap_direct_feed(),public.ap_direct_status(text),public.ap_direct_hide(text,uuid,text) TO ap_direct_gateway;
COMMIT;
