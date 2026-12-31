-- Apply ONLY to isolated arena-pulse-analyst-preview, after publication center.
-- Existing direct publication and settlement allowlists remain unchanged.
-- No table grants, RLS changes, accounts or historical row mutations.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.ap_analyst_requests ADD CONSTRAINT ap_extended_preparation_only CHECK (
  request->>'operation' IS DISTINCT FROM 'article' OR
  coalesce(request->'payload'->>'sport','') NOT IN ('MLB','CPBL','LoL') OR
  ((request->'payload'->'preparationOnly' = 'true'::jsonb) IS TRUE AND state IN ('draft','returned') AND
   ((jsonb_typeof(request->'payload'->'matchStartAt')='string') IS TRUE OR ((request->'payload'->'matchStartAt'='null'::jsonb) IS TRUE AND request->'payload'->>'sport'='CPBL' AND planned_publish_at IS NULL AND (jsonb_typeof(request->'payload'->'draft'->'matchDate')='string') IS TRUE)))
) NOT VALID;
ALTER TABLE public.ap_analyst_requests VALIDATE CONSTRAINT ap_extended_preparation_only;
COMMIT;
-- Reversal, ONLY after rolling back the preview app and verifying that no
-- extended requests could enter submission: ALTER TABLE public.ap_analyst_requests
-- DROP CONSTRAINT ap_extended_preparation_only;
