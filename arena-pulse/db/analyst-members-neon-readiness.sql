-- READ-ONLY readiness checks for a NEW isolated ARENA PULSE database.
-- Run only in the verified arena-pulse-analyst-preview project, after enabling
-- the Data API. Run before and after analyst-members-neon.sql. No credentials,
-- user records, writes, schema changes, or access to other databases.
BEGIN READ ONLY;
WITH target(name) AS (VALUES ('ap_analyst_members'),('ap_analyst_requests'),('ap_analyst_request_audit')),
objects AS (
 SELECT t.name,c.oid,c.relrowsecurity
 FROM target t LEFT JOIN pg_namespace n ON n.nspname='public'
 LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=t.name AND c.relkind='r'
), prerequisites AS (
 SELECT to_regprocedure('auth.user_id()') IS NOT NULL AS auth_user_id,
 EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated' AND NOT rolsuper AND NOT rolbypassrls) AS authenticated_role,
 EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anonymous' AND NOT rolsuper AND NOT rolbypassrls) AS anonymous_role,
 (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f')
  AND (c.relname NOT IN (SELECT name FROM target) OR c.relkind<>'r')) AS unexpected_public_objects
), state AS (
 SELECT count(oid) AS installed,coalesce(bool_and(relrowsecurity),false) AS all_rls FROM objects
), expected_policy(name,tab,cmd) AS (VALUES
 ('ap_member_self','ap_analyst_members','SELECT'),
 ('ap_request_read','ap_analyst_requests','SELECT'),
 ('ap_request_insert','ap_analyst_requests','INSERT'),
 ('ap_request_update','ap_analyst_requests','UPDATE')),
policy_checks AS (
 SELECT count(*) AS passed, (SELECT count(*) FROM pg_policies p2 WHERE p2.schemaname='public' AND p2.tablename IN (SELECT name FROM target)) AS total FROM expected_policy e JOIN pg_policies p
 ON p.schemaname='public' AND p.tablename=e.tab AND p.policyname=e.name AND p.cmd=e.cmd
 WHERE p.roles=ARRAY['authenticated']::name[]
), trigger_checks AS (
 SELECT count(*) AS passed FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
 JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_proc f ON f.oid=t.tgfoid
 WHERE n.nspname='public' AND c.relname='ap_analyst_requests' AND NOT t.tgisinternal
 AND t.tgenabled IN ('O','A') AND ((t.tgname='ap_request_guard' AND f.proname='ap_request_guard' AND NOT f.prosecdef)
 OR (t.tgname='ap_request_audit' AND f.proname='ap_request_audit' AND f.prosecdef))
), acl_checks AS (
 SELECT CASE WHEN p.authenticated_role AND p.anonymous_role AND s.installed=3 THEN
 -- Anonymous cannot read any member records. Neither app role has table-level
 -- write privileges or audit access. Column-level draft grants are checked below.
 NOT EXISTS(SELECT 1 FROM objects o WHERE has_table_privilege('anonymous',o.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege('anonymous',o.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
 AND NOT EXISTS(SELECT 1 FROM objects o WHERE o.name<>'ap_analyst_requests' AND has_table_privilege('authenticated',o.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
 AND NOT has_any_column_privilege('authenticated',(SELECT oid FROM objects WHERE name='ap_analyst_request_audit'),'SELECT,INSERT,UPDATE,REFERENCES')
 AND has_table_privilege('authenticated',(SELECT oid FROM objects WHERE name='ap_analyst_members'),'SELECT')
 AND has_table_privilege('authenticated',(SELECT oid FROM objects WHERE name='ap_analyst_requests'),'SELECT')
 AND NOT has_table_privilege('authenticated',(SELECT oid FROM objects WHERE name='ap_analyst_requests'),'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 AND NOT has_column_privilege('authenticated',(SELECT oid FROM objects WHERE name='ap_analyst_requests'),'owner_id','UPDATE')
 AND has_column_privilege('authenticated',(SELECT oid FROM objects WHERE name='ap_analyst_requests'),'request','INSERT')
 AND has_column_privilege('authenticated',(SELECT oid FROM objects WHERE name='ap_analyst_requests'),'request','UPDATE')
 AND has_column_privilege('authenticated',(SELECT oid FROM objects WHERE name='ap_analyst_requests'),'version','INSERT')
 AND has_column_privilege('authenticated',(SELECT oid FROM objects WHERE name='ap_analyst_requests'),'version','UPDATE')
 ELSE false END AS expected_acl FROM prerequisites p CROSS JOIN state s
)
SELECT current_database() AS database_name,
 p.auth_user_id,p.authenticated_role,p.anonymous_role,p.unexpected_public_objects,s.installed AS analyst_tables,s.all_rls,
 pc.passed AS expected_policies,pc.total AS total_policies,tc.passed AS expected_triggers,a.expected_acl,
 CASE WHEN NOT(p.auth_user_id AND p.authenticated_role AND p.anonymous_role) OR p.unexpected_public_objects<>0 THEN 'STOP: wrong database or missing Data API prerequisites'
 WHEN s.installed=0 THEN 'READY FOR INITIALIZATION (operator must also confirm project identity)'
 WHEN s.installed=3 AND s.all_rls AND pc.passed=4 AND pc.total=4 AND tc.passed=2 AND a.expected_acl
 THEN 'CATALOG CHECK PASSED: live Auth/RLS and API verification still required'
 ELSE 'STOP: incomplete or unexpected schema; do not enable membership' END AS readiness
FROM prerequisites p CROSS JOIN state s CROSS JOIN policy_checks pc CROSS JOIN trigger_checks tc CROSS JOIN acl_checks a;
ROLLBACK;
