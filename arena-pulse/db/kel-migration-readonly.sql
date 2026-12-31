-- Approved, ISOLATED restored copy only. Not run on live KEL or AP.
-- Run with an existing read-only role, in one SQL session, with error-stop.
-- No customer IDs, raw token hashes, callback payloads or subscription endpoints output.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '20s';
SELECT table_name,column_name,data_type,is_nullable
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('orders','matches','match_reminders')
ORDER BY table_name,ordinal_position;

-- Stop on missing orders/matches schema. Do NOT call ensureOrdersTable:
-- it contains DDL and a legacy simulated-payment UPDATE.
SELECT CASE WHEN environment IN ('production','stage','unknown') THEN environment ELSE 'other' END AS environment,
       CASE WHEN status IN ('pending','paid','stage_paid','failed','expired','canceled','refunded') THEN status ELSE 'other' END AS status,
       count(*) AS order_count,coalesce(sum(amount::numeric),0) AS ordered_twd
FROM public.orders GROUP BY 1,2 ORDER BY 1,2;

SELECT count(*) AS archived_matches FROM public.matches;
SELECT count(*) AS orphan_order_count
FROM public.orders o LEFT JOIN public.matches m ON m.id=o.match_id WHERE m.id IS NULL;
SELECT count(*) AS duplicate_trade_groups
FROM (SELECT environment,ecpay_trade_no FROM public.orders
      WHERE ecpay_trade_no IS NOT NULL AND ecpay_trade_no<>''
      GROUP BY environment,ecpay_trade_no HAVING count(*)>1) d;
SELECT count(*) FILTER(WHERE status='paid' AND environment='unknown') AS unknown_paid,
       count(*) FILTER(WHERE status='paid' AND raw_result->>'SimulatePaid'='1') AS simulated_paid,
       count(*) FILTER(WHERE status='paid' AND environment='stage') AS stage_paid_rows,
       count(*) FILTER(WHERE status='stage_paid' AND environment<>'stage') AS stage_unlock_outside_stage,
       count(*) FILTER(WHERE status='paid' AND paid_at IS NULL) AS paid_without_timestamp
FROM public.orders;

-- Read counts only if reminder table exists. Active push endpoints/keys stay in KEL.
-- Missing reminder table is allowed: it is created lazily by legacy code.
SELECT to_regclass('public.match_reminders') IS NOT NULL AS reminder_table_exists;
ROLLBACK;
