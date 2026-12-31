-- ONLY existing arena-pulse-analyst-preview / neondb. Additive display-name migration.
-- No changes to existing author ID, published picks, roles, ranking or settlement ledger.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_database()<>'neondb' OR to_regclass('public.ap_analyst_members') IS NULL
 OR to_regclass('public.ap_analyst_account_managers') IS NULL OR to_regclass('public.ap_analyst_direct_publications') IS NULL
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='ap_direct_gateway')
 THEN RAISE EXCEPTION 'isolated analyst preview prerequisites missing'; END IF;
END $$;
CREATE TABLE public.ap_analyst_nicknames (
 analyst_id text PRIMARY KEY CHECK (analyst_id ~ '^[a-z0-9][a-z0-9-]{1,47}$'),
 nickname text CHECK(nickname IS NULL OR (char_length(nickname) BETWEEN 1 AND 24 AND nickname=trim(nickname) AND nickname !~ '[[:cntrl:]<>]' AND nickname !~ '[[:space:]]{2}')),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX ap_nickname_unique ON public.ap_analyst_nicknames(lower(nickname)) WHERE nickname IS NOT NULL;
ALTER TABLE public.ap_analyst_nicknames ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ap_analyst_nicknames FROM PUBLIC,authenticated,anonymous,ap_direct_gateway;
CREATE FUNCTION public.ap_direct_nicknames()
RETURNS TABLE(analyst_id text,nickname text)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT n.analyst_id,n.nickname FROM public.ap_analyst_nicknames n
 WHERE n.nickname IS NOT NULL AND n.analyst_id !~ '^(ap-)?qa(-|$)'
 ORDER BY n.analyst_id LIMIT 201
$$;
CREATE FUNCTION public.ap_direct_set_nickname(p_actor text,p_nickname text)
RETURNS TABLE(analyst_id text,nickname text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE aid text;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor,418));
 SELECT CASE WHEN m.role='analyst' THEN m.analyst_id
 WHEN m.role='admin' AND EXISTS(SELECT 1 FROM public.ap_analyst_account_managers g WHERE g.user_id=m.user_id) THEN 'editorial-desk' ELSE NULL END
 INTO aid FROM public.ap_analyst_members m WHERE m.user_id=p_actor AND m.active;
 IF aid IS NULL OR aid ~ '^(ap-)?qa(-|$)' THEN RAISE EXCEPTION 'NICKNAME_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_nickname IS NOT NULL AND (char_length(p_nickname) NOT BETWEEN 1 AND 24 OR p_nickname<>trim(p_nickname) OR p_nickname ~ '[[:cntrl:]<>]' OR p_nickname ~ '[[:space:]]{2}') THEN
 RAISE EXCEPTION 'NICKNAME_INVALID' USING ERRCODE='23514'; END IF;
 INSERT INTO public.ap_analyst_nicknames AS n(analyst_id,nickname) VALUES(aid,p_nickname)
 ON CONFLICT ON CONSTRAINT ap_analyst_nicknames_pkey DO UPDATE SET nickname=EXCLUDED.nickname,updated_at=clock_timestamp();
 RETURN QUERY SELECT n.analyst_id,n.nickname FROM public.ap_analyst_nicknames n WHERE n.analyst_id=aid;
END $$;
REVOKE ALL ON FUNCTION public.ap_direct_nicknames(),public.ap_direct_set_nickname(text,text) FROM PUBLIC,authenticated,anonymous;
GRANT EXECUTE ON FUNCTION public.ap_direct_nicknames(),public.ap_direct_set_nickname(text,text) TO ap_direct_gateway;
COMMIT;
