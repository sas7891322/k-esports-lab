-- Apply only to the isolated arena-pulse-analyst-preview Neon database.
-- Does not provision or modify Neon Auth users; provider credentials stay managed by Neon.
BEGIN;
ALTER TABLE public.ap_analyst_members ADD COLUMN account_revision integer NOT NULL DEFAULT 1 CHECK (account_revision BETWEEN 1 AND 2147483646);
CREATE TABLE public.ap_analyst_account_managers (
 user_id text PRIMARY KEY REFERENCES public.ap_analyst_members(user_id),
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.ap_analyst_account_audit (
 audit_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_id text NOT NULL REFERENCES public.ap_analyst_members(user_id),
 target_id text NOT NULL REFERENCES public.ap_analyst_members(user_id),
 operation text NOT NULL CHECK(operation IN ('open','change')),
 before_state jsonb,
 after_state jsonb NOT NULL,
 reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 200),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.ap_analyst_account_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ap_analyst_account_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ap_analyst_account_managers, public.ap_analyst_account_audit FROM PUBLIC, authenticated, anonymous;
REVOKE ALL ON SEQUENCE public.ap_analyst_account_audit_audit_id_seq FROM PUBLIC, authenticated, anonymous;
-- This private check verifies the JWT identity, not email, UI flags or any client role.
CREATE FUNCTION public.ap_account_assert_manager() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor text:=auth.user_id()::text;
BEGIN
 IF actor IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.ap_analyst_members m JOIN public.ap_analyst_account_managers g ON g.user_id=m.user_id
   WHERE m.user_id=actor AND m.active AND m.role='admin'
 ) THEN RAISE EXCEPTION 'ACCOUNT_MANAGER_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN actor;
END $$;
REVOKE ALL ON FUNCTION public.ap_account_assert_manager() FROM PUBLIC, authenticated, anonymous;
CREATE FUNCTION public.ap_account_capability() RETURNS TABLE(enabled boolean)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.ap_analyst_members m JOIN public.ap_analyst_account_managers g ON g.user_id=m.user_id
 WHERE m.user_id=auth.user_id()::text AND m.active AND m.role='admin');
$$;
CREATE FUNCTION public.ap_account_roster() RETURNS TABLE(user_id text,email text,role text,analyst_id text,active boolean,revision integer,protected boolean,auth_exists boolean,has_requests boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.ap_account_assert_manager();
 RETURN QUERY SELECT m.user_id,u.email,m.role,m.analyst_id,m.active,m.account_revision,
 EXISTS(SELECT 1 FROM public.ap_analyst_account_managers g WHERE g.user_id=m.user_id),u.id IS NOT NULL,
 EXISTS(SELECT 1 FROM public.ap_analyst_requests r WHERE r.owner_id=m.user_id)
 FROM public.ap_analyst_members m LEFT JOIN neon_auth."user" u ON u.id::text=m.user_id
 ORDER BY m.active DESC, m.user_id LIMIT 200;
END $$;
CREATE FUNCTION public.ap_account_history() RETURNS TABLE(operation text,actor_id text,target_id text,before_state jsonb,after_state jsonb,reason text,recorded_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.ap_account_assert_manager();
 RETURN QUERY SELECT a.operation,a.actor_id,a.target_id,a.before_state,a.after_state,a.reason,a.recorded_at
 FROM public.ap_analyst_account_audit a ORDER BY a.audit_id DESC LIMIT 100;
END $$;
CREATE FUNCTION public.ap_account_validate(p_role text,p_analyst_id text,p_reason text) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF p_role IS NULL OR p_role NOT IN ('analyst','admin') OR
 (p_role='admin' AND p_analyst_id IS NOT NULL) OR
 (p_role='analyst' AND (p_analyst_id IS NULL OR p_analyst_id !~ '^[a-z0-9][a-z0-9-]{1,47}$' OR p_analyst_id='editorial-desk')) OR
 p_reason IS NULL OR char_length(trim(p_reason)) NOT BETWEEN 1 AND 200 THEN
   RAISE EXCEPTION 'INVALID_ACCOUNT_INPUT' USING ERRCODE='22023';
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.ap_account_validate(text,text,text) FROM PUBLIC, authenticated, anonymous;
CREATE FUNCTION public.ap_account_open(p_email text,p_role text,p_analyst_id text,p_reason text)
RETURNS TABLE(user_id text,revision integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor text; target text; m public.ap_analyst_members%ROWTYPE;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(72915145);
 actor:=public.ap_account_assert_manager();
 PERFORM public.ap_account_validate(p_role,p_analyst_id,p_reason);
 IF p_email IS NULL OR char_length(p_email)>254 OR position('@' IN p_email)=0 THEN
  RAISE EXCEPTION 'INVALID_ACCOUNT_INPUT' USING ERRCODE='22023'; END IF;
 BEGIN
  SELECT u.id::text INTO STRICT target FROM neon_auth."user" u WHERE lower(u.email)=lower(trim(p_email));
 EXCEPTION WHEN NO_DATA_FOUND OR TOO_MANY_ROWS THEN
  RAISE EXCEPTION 'AUTH_IDENTITY_NOT_FOUND' USING ERRCODE='P0002';
 END;
 IF target=actor OR EXISTS (SELECT 1 FROM public.ap_analyst_members x WHERE x.user_id=target) THEN
  RAISE EXCEPTION 'ACCOUNT_ALREADY_EXISTS' USING ERRCODE='23505'; END IF;
 IF (SELECT count(*) FROM public.ap_analyst_members)>=200 THEN
  RAISE EXCEPTION 'ACCOUNT_LIMIT' USING ERRCODE='22023'; END IF;
 -- A new membership starts inactive, then requires a separate explicit enable action.
 INSERT INTO public.ap_analyst_members AS x(user_id,role,analyst_id,active) VALUES(target,p_role,p_analyst_id,false) RETURNING x.* INTO m;
 INSERT INTO public.ap_analyst_account_audit(actor_id,target_id,operation,before_state,after_state,reason)
 VALUES(actor,target,'open',NULL,jsonb_build_object('role',m.role,'analyst_id',m.analyst_id,'active',m.active,'revision',m.account_revision),trim(p_reason));
 RETURN QUERY SELECT m.user_id,m.account_revision;
END $$;
CREATE FUNCTION public.ap_account_change(p_user_id text,p_revision integer,p_role text,p_analyst_id text,p_active boolean,p_reason text)
RETURNS TABLE(user_id text,revision integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor text; old_m public.ap_analyst_members%ROWTYPE; new_m public.ap_analyst_members%ROWTYPE;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(72915145);
 actor:=public.ap_account_assert_manager();
 PERFORM public.ap_account_validate(p_role,p_analyst_id,p_reason);
 IF p_user_id IS NULL OR char_length(p_user_id)>200 OR p_revision IS NULL OR p_revision<1 OR p_active IS NULL THEN
  RAISE EXCEPTION 'INVALID_ACCOUNT_INPUT' USING ERRCODE='22023'; END IF;
 IF p_user_id=actor OR EXISTS(SELECT 1 FROM public.ap_analyst_account_managers g WHERE g.user_id=p_user_id) THEN
  RAISE EXCEPTION 'PROTECTED_ACCOUNT' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id,418));
 SELECT x.* INTO old_m FROM public.ap_analyst_members x WHERE x.user_id=p_user_id FOR UPDATE;
 IF NOT FOUND OR old_m.account_revision<>p_revision THEN RAISE EXCEPTION 'STALE_ACCOUNT' USING ERRCODE='40001'; END IF;
 IF p_active AND NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id::text=p_user_id) THEN RAISE EXCEPTION 'AUTH_IDENTITY_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF (p_role<>old_m.role OR p_analyst_id IS DISTINCT FROM old_m.analyst_id) AND (old_m.active OR p_active) THEN
  RAISE EXCEPTION 'SUSPEND_BEFORE_ROLE_CHANGE' USING ERRCODE='22023'; END IF;
 IF (p_role<>old_m.role OR p_analyst_id IS DISTINCT FROM old_m.analyst_id) AND EXISTS(SELECT 1 FROM public.ap_analyst_requests r WHERE r.owner_id=p_user_id) THEN
  RAISE EXCEPTION 'ACCOUNT_HISTORY_LOCKED' USING ERRCODE='23514'; END IF;
 IF p_role=old_m.role AND p_analyst_id IS NOT DISTINCT FROM old_m.analyst_id AND p_active=old_m.active THEN
  RAISE EXCEPTION 'NO_ACCOUNT_CHANGE' USING ERRCODE='22023'; END IF;
 UPDATE public.ap_analyst_members x SET role=p_role,analyst_id=p_analyst_id,active=p_active,account_revision=old_m.account_revision+1
 WHERE x.user_id=p_user_id RETURNING x.* INTO new_m;
 INSERT INTO public.ap_analyst_account_audit(actor_id,target_id,operation,before_state,after_state,reason)
 VALUES(actor,p_user_id,'change',jsonb_build_object('role',old_m.role,'analyst_id',old_m.analyst_id,'active',old_m.active,'revision',old_m.account_revision),
 jsonb_build_object('role',new_m.role,'analyst_id',new_m.analyst_id,'active',new_m.active,'revision',new_m.account_revision),trim(p_reason));
 RETURN QUERY SELECT new_m.user_id,new_m.account_revision;
END $$;
REVOKE ALL ON FUNCTION public.ap_account_capability(),public.ap_account_roster(),public.ap_account_history(),public.ap_account_open(text,text,text,text),public.ap_account_change(text,integer,text,text,boolean,text) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION public.ap_account_capability(),public.ap_account_roster(),public.ap_account_history(),public.ap_account_open(text,text,text,text),public.ap_account_change(text,integer,text,text,boolean,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.ap_request_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE member public.ap_analyst_members%ROWTYPE; actor text; subject text;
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
 IF TG_OP='INSERT' THEN
   IF member.role<>'analyst' OR NEW.owner_id<>actor OR subject IS DISTINCT FROM member.analyst_id OR NEW.state<>'draft' OR NEW.version<>1 THEN
      RAISE EXCEPTION 'invalid owner or state' USING ERRCODE='42501'; END IF;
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
COMMIT;
-- Bootstrap a named and independently authorized active app-admin by database operator only.
-- INSERT INTO public.ap_analyst_account_managers(user_id) VALUES (<verified existing active admin user id>);
-- Never grant ownership, provider admin, database admin, or manage manager flags through the app.
