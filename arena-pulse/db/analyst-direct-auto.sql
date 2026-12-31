-- Only independent analyst preview database. NULL recorded_by denotes the scheduler, never a person.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.ap_analyst_direct_settlements ALTER COLUMN recorded_by DROP NOT NULL;
COMMENT ON COLUMN public.ap_analyst_direct_settlements.recorded_by IS 'Authenticated manager user_id; NULL = automated verified-result reconciliation.';
ALTER FUNCTION public.ap_direct_record_settlements(text,jsonb) RENAME TO ap_direct_record_settlements_internal;
REVOKE ALL ON FUNCTION public.ap_direct_record_settlements_internal(text,jsonb) FROM PUBLIC,authenticated,anonymous,ap_direct_gateway;
-- Preserve the exact existing independently checked grading and locking rules.
DO $migration$
DECLARE definition text; marker constant text := 'IF NOT EXISTS(SELECT 1 FROM public.ap_analyst_members';
BEGIN
 SELECT pg_get_functiondef('public.ap_direct_record_settlements_internal(text,jsonb)'::regprocedure) INTO definition;
 IF definition IS NULL OR strpos(definition,marker)=0 OR strpos(substring(definition from strpos(definition,marker)+length(marker)),marker)>0 THEN
  RAISE EXCEPTION 'Unexpected settlement function; migration stopped';
 END IF;
 EXECUTE replace(definition,marker,'IF p_actor IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.ap_analyst_members');
END $migration$;
CREATE FUNCTION public.ap_direct_record_settlements(p_actor text,p_items jsonb)
RETURNS TABLE(publication_id uuid,sequence integer,recorded boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_actor IS NULL THEN RAISE EXCEPTION 'DIRECT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT * FROM public.ap_direct_record_settlements_internal(p_actor,p_items);
END $$;
CREATE FUNCTION public.ap_direct_record_auto_settlements(p_items jsonb)
RETURNS TABLE(publication_id uuid,sequence integer,recorded boolean)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT * FROM public.ap_direct_record_settlements_internal(NULL::text,p_items)
$$;
REVOKE ALL ON FUNCTION public.ap_direct_record_settlements(text,jsonb),public.ap_direct_record_auto_settlements(jsonb) FROM PUBLIC,authenticated,anonymous,ap_direct_gateway;
GRANT EXECUTE ON FUNCTION public.ap_direct_record_settlements(text,jsonb),public.ap_direct_record_auto_settlements(jsonb) TO ap_direct_gateway;
COMMIT;
