-- Only arena-pulse-analyst-preview; no new account, table grants or source credentials.
-- Add independently corroborated FREE football final-score evidence to the existing ledger.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.ap_analyst_direct_settlements
 DROP CONSTRAINT ap_analyst_direct_settlements_result_source_check,
 ADD CONSTRAINT ap_analyst_direct_settlements_result_source_check
 CHECK(result_source IN ('nba-reviewed-archive','nba-bdl-two-paths','football-official-review','football-verified-feed'));
DO $migration$
DECLARE definition text; marker constant text := $old$IF src IS DISTINCT FROM 'football-official-review' OR jsonb_array_length(rv)<>7 OR greatest(h,a)>99 OR obs IS NULL
    OR obs !~ '^\d{4}-\d{2}-\d{2}$' OR obs IS DISTINCT FROM rv->>6
    OR obs::date>(clock_timestamp() AT TIME ZONE 'Asia/Taipei')::date
    OR obs::date<(p.match_start_at AT TIME ZONE 'Asia/Taipei')::date-1 THEN$old$;
replacement constant text := $new$IF greatest(h,a)>99 OR src IS NULL OR obs IS NULL OR obs IS DISTINCT FROM rv->>6 OR NOT (
     (src='football-official-review' AND jsonb_array_length(rv)=7
       AND obs ~ '^\d{4}-\d{2}-\d{2}$'
       AND obs::date<=(clock_timestamp() AT TIME ZONE 'Asia/Taipei')::date
       AND obs::date>=(p.match_start_at AT TIME ZONE 'Asia/Taipei')::date-1)
     OR
     (src='football-verified-feed' AND jsonb_array_length(rv)=8
       AND obs ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$' AND obs::timestamptz>p.match_start_at AND obs::timestamptz<=clock_timestamp()
       AND jsonb_typeof(rv->7)='array'
       AND (rv->7) IN ('["football-data","openfootball"]'::jsonb,'["football-data","openligadb"]'::jsonb,'["openfootball","openligadb"]'::jsonb,'["football-data","openfootball","openligadb"]'::jsonb))
    ) THEN$new$;
BEGIN
 SELECT pg_get_functiondef('public.ap_direct_record_settlements_internal(text,jsonb)'::regprocedure) INTO definition;
 IF definition IS NULL OR strpos(definition,marker)=0 OR strpos(substring(definition from strpos(definition,marker)+length(marker)),marker)>0 THEN
  RAISE EXCEPTION 'Unexpected settlement function; migration stopped';
 END IF;
 IF strpos(definition,$nba$IF src IS DISTINCT FROM 'nba-reviewed-archive' OR jsonb_array_length(rv)<>6$nba$)=0 THEN RAISE EXCEPTION 'Unexpected NBA settlement function; migration stopped'; END IF;
 EXECUTE replace(replace(definition,marker,replacement),$nba$IF src IS DISTINCT FROM 'nba-reviewed-archive' OR jsonb_array_length(rv)<>6$nba$,$nba$IF src IS NULL OR src NOT IN ('nba-reviewed-archive','nba-bdl-two-paths') OR jsonb_array_length(rv)<>6$nba$);
END $migration$;
-- The internal SECURITY DEFINER entry point remains inaccessible from any browser/API role.
REVOKE ALL ON FUNCTION public.ap_direct_record_settlements_internal(text,jsonb) FROM PUBLIC,authenticated,anonymous,ap_direct_gateway;
COMMIT;
