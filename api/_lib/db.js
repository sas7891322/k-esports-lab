import { neon } from "@neondatabase/serverless";

export function dbReady() {
  return (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production") && Boolean(process.env.DATABASE_URL);
}

export function sql() {
  if (!dbReady()) {
    const err = new Error("DATABASE_URL is not configured");
    err.code = "DB_NOT_CONFIGURED";
    throw err;
  }
  return neon(process.env.DATABASE_URL);
}

export async function listMatches() {
  const q = sql();
  const rows = await q`SELECT data FROM matches ORDER BY (data->>'date') ASC, (data->>'time') ASC`;
  return rows.map(r => r.data);
}

export async function getMatchById(id) {
  const q = sql();
  const rows = await q`SELECT data FROM matches WHERE id = ${id} LIMIT 1`;
  return rows[0]?.data || null;
}

export async function upsertMatch(match) {
  const q = sql();
  await q`
    INSERT INTO matches (id, data, updated_at)
    VALUES (${match.id}, ${JSON.stringify(match)}::jsonb, NOW())
    ON CONFLICT (id)
    DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
  `;
}

export async function deleteMatch(id) {
  const q = sql();
  await q`DELETE FROM matches WHERE id = ${id}`;
}

export async function ensureOrdersTable() {
  const q = sql();
  await q`
    CREATE TABLE IF NOT EXISTS orders (
      merchant_trade_no TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      environment TEXT NOT NULL DEFAULT 'unknown',
      client_token_hash TEXT NOT NULL,
      ecpay_trade_no TEXT,
      payment_type TEXT,
      rtn_code TEXT,
      rtn_msg TEXT,
      payment_info JSONB NOT NULL DEFAULT '{}'::jsonb,
      raw_result JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      paid_at TIMESTAMPTZ
    )
  `;
  // Existing v2.3 databases are upgraded automatically without deleting data.
  await q`ALTER TABLE orders ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'unknown'`;
  // v2.3 曾把綠界 SimulatePaid=1 誤當成真實付款；v2.4 自動撤銷這類 legacy 測試解鎖。
  await q`
    UPDATE orders
    SET status = 'pending',
        paid_at = NULL,
        environment = CASE WHEN environment = 'unknown' THEN 'stage' ELSE environment END
    WHERE status = 'paid'
      AND raw_result->>'SimulatePaid' = '1'
  `;
  await q`CREATE INDEX IF NOT EXISTS orders_match_id_idx ON orders (match_id, status)`;
}

export async function createOrderRecord({ merchantTradeNo, matchId, amount, clientTokenHash, environment }) {
  await ensureOrdersTable();
  const q = sql();
  await q`
    INSERT INTO orders (merchant_trade_no, match_id, amount, client_token_hash, environment)
    VALUES (${merchantTradeNo}, ${matchId}, ${amount}, ${clientTokenHash}, ${environment || "unknown"})
  `;
}

export async function getOrder(merchantTradeNo) {
  await ensureOrdersTable();
  const q = sql();
  const rows = await q`
    SELECT merchant_trade_no, match_id, amount, status, environment, client_token_hash,
           ecpay_trade_no, payment_type, rtn_code, rtn_msg, payment_info, raw_result,
           created_at, paid_at
    FROM orders
    WHERE merchant_trade_no = ${merchantTradeNo}
    LIMIT 1
  `;
  return rows[0] || null;
}

export async function savePaymentInfo(merchantTradeNo, fields) {
  await ensureOrdersTable();
  const q = sql();
  await q`
    UPDATE orders
    SET payment_info = ${JSON.stringify(fields)}::jsonb,
        ecpay_trade_no = COALESCE(${fields.TradeNo || null}, ecpay_trade_no),
        payment_type = COALESCE(${fields.PaymentType || null}, payment_type)
    WHERE merchant_trade_no = ${merchantTradeNo}
      AND status <> 'paid'
  `;
}

export async function recordEcpayReturn(merchantTradeNo, fields) {
  await ensureOrdersTable();
  const q = sql();
  await q`
    UPDATE orders
    SET ecpay_trade_no = COALESCE(${fields.TradeNo || null}, ecpay_trade_no),
        payment_type = COALESCE(${fields.PaymentType || null}, payment_type),
        rtn_code = ${String(fields.RtnCode || "")},
        rtn_msg = ${String(fields.RtnMsg || "")},
        raw_result = ${JSON.stringify(fields)}::jsonb
    WHERE merchant_trade_no = ${merchantTradeNo}
      AND status <> 'paid'
  `;
}

export async function markOrderFromEcpay(merchantTradeNo, fields) {
  await ensureOrdersTable();
  const q = sql();
  // 僅由已驗證、非 SimulatePaid 的 RtnCode=1 通知呼叫此函式。
  await q`
    UPDATE orders
    SET status = 'paid',
        ecpay_trade_no = COALESCE(${fields.TradeNo || null}, ecpay_trade_no),
        payment_type = COALESCE(${fields.PaymentType || null}, payment_type),
        rtn_code = ${String(fields.RtnCode || "")},
        rtn_msg = ${String(fields.RtnMsg || "")},
        raw_result = ${JSON.stringify(fields)}::jsonb,
        paid_at = COALESCE(paid_at, NOW())
    WHERE merchant_trade_no = ${merchantTradeNo}
      AND status <> 'paid'
  `;
}

export async function markStageOrderUnlocked(merchantTradeNo) {
  await ensureOrdersTable();
  const q = sql();
  await q`
    UPDATE orders
    SET status = 'stage_paid',
        paid_at = COALESCE(paid_at, NOW())
    WHERE merchant_trade_no = ${merchantTradeNo}
      AND environment = 'stage'
      AND status <> 'paid'
  `;
}

export async function listPaidOrderStats() {
  await ensureOrdersTable();
  const q = sql();
  // 僅統計非 STAGE 的成功付款訂單。待付款、失敗與 STAGE 測試解鎖都不列入銷售數字；
  // 保留 unknown 是為了兼容舊版已收款、尚未寫入 environment 的訂單。
  const rows = await q`
    SELECT match_id,
           COUNT(*)::int AS purchase_count,
           COALESCE(SUM(amount), 0)::int AS sales_total
    FROM orders
    WHERE status = 'paid'
      AND environment <> 'stage'
    GROUP BY match_id
  `;

  return Object.fromEntries(rows.map(row => [String(row.match_id), {
    purchaseCount: Number(row.purchase_count || 0),
    salesTotal: Number(row.sales_total || 0)
  }]));
}

export async function ensureMatchRemindersTable() {
  const q = sql();
  await q`
    CREATE TABLE IF NOT EXISTS match_reminders (
      match_id TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      subscription JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (match_id, endpoint)
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS match_reminders_match_idx ON match_reminders (match_id)`;
}

export async function upsertMatchReminder(matchId, subscription) {
  await ensureMatchRemindersTable();
  const q = sql();
  const endpoint = String(subscription?.endpoint || "");
  await q`
    INSERT INTO match_reminders (match_id, endpoint, subscription, updated_at)
    VALUES (${matchId}, ${endpoint}, ${JSON.stringify(subscription)}::jsonb, NOW())
    ON CONFLICT (match_id, endpoint)
    DO UPDATE SET subscription = EXCLUDED.subscription, updated_at = NOW()
  `;
}

export async function removeMatchReminder(matchId, endpoint) {
  await ensureMatchRemindersTable();
  const q = sql();
  await q`DELETE FROM match_reminders WHERE match_id = ${matchId} AND endpoint = ${endpoint}`;
}

export async function countMatchReminders(matchId) {
  await ensureMatchRemindersTable();
  const q = sql();
  const rows = await q`SELECT COUNT(*)::int AS count FROM match_reminders WHERE match_id = ${matchId}`;
  return Number(rows[0]?.count || 0);
}

export async function listMatchReminderCounts() {
  await ensureMatchRemindersTable();
  const q = sql();
  const rows = await q`
    SELECT match_id, COUNT(*)::int AS count
    FROM match_reminders
    GROUP BY match_id
  `;
  return Object.fromEntries(rows.map(row => [String(row.match_id), Number(row.count || 0)]));
}

export async function listMatchReminders(matchId) {
  await ensureMatchRemindersTable();
  const q = sql();
  const rows = await q`SELECT endpoint, subscription FROM match_reminders WHERE match_id = ${matchId} ORDER BY created_at ASC LIMIT 500`;
  return rows.map(row => ({ endpoint: row.endpoint, subscription: row.subscription }));
}

export async function clearMatchReminders(matchId) {
  await ensureMatchRemindersTable();
  const q = sql();
  await q`DELETE FROM match_reminders WHERE match_id = ${matchId}`;
}

// Recovery is append-only and independent of the original payment data.
// No payment state or client_token_hash is ever updated by these functions.
const missingRecoveryTable = e => e?.code === "42P01";
export async function issuePurchaseRecovery(g) {
  const q = sql();
  await q`
    CREATE TABLE IF NOT EXISTS kel_purchase_recovery (
      grant_id UUID PRIMARY KEY,
      order_no TEXT NOT NULL,
      trade_no TEXT NOT NULL,
      match_id TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0),
      support_ref TEXT NOT NULL,
      code_hash TEXT NOT NULL UNIQUE CHECK (length(code_hash)=64),
      access_hash TEXT UNIQUE CHECK (access_hash IS NULL OR length(access_hash)=64),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW()+INTERVAL '24 hours'),
      redeemed_at TIMESTAMPTZ,
      revoked_at TIMESTAMPTZ,
      UNIQUE(order_no,support_ref)
    )
  `;
  const rows = await q`
    INSERT INTO kel_purchase_recovery
      (grant_id,order_no,trade_no,match_id,amount,support_ref,code_hash)
    SELECT ${g.grantId}::uuid,o.merchant_trade_no,o.ecpay_trade_no,o.match_id,o.amount,${g.reference},${g.codeHash}
    FROM orders o JOIN matches m ON m.id=o.match_id
    WHERE o.merchant_trade_no=${g.order} AND o.ecpay_trade_no=${g.trade}
      AND o.match_id=${g.matchId} AND o.amount=${g.amount}
      AND o.status='paid' AND o.environment='production' AND o.paid_at IS NOT NULL
      AND o.raw_result->>'RtnCode'='1' AND COALESCE(o.raw_result->>'SimulatePaid','0')<>'1'
      AND o.raw_result->>'TradeNo'=o.ecpay_trade_no
      AND o.raw_result->>'MerchantTradeNo'=o.merchant_trade_no
      AND o.raw_result->>'TradeAmt'=o.amount::text
      AND (o.raw_result->>'CheckMacValue') ~ '^[A-Fa-f0-9]{64}$'
      AND m.data->>'premium'='true'
    ON CONFLICT (order_no,support_ref) DO NOTHING
    RETURNING expires_at
  `;
  return rows[0] || null;
}
export async function redeemPurchaseRecovery(codeHash, accessHash) {
  try {
    const q = sql();
    const rows = await q`
      UPDATE kel_purchase_recovery r
      SET redeemed_at=NOW(),access_hash=${accessHash}
      FROM orders o JOIN matches m ON m.id=o.match_id
      WHERE r.code_hash=${codeHash} AND r.redeemed_at IS NULL AND r.revoked_at IS NULL
        AND r.expires_at>NOW() AND o.merchant_trade_no=r.order_no
        AND o.ecpay_trade_no=r.trade_no AND o.match_id=r.match_id AND o.amount=r.amount
        AND o.status='paid' AND o.environment='production' AND o.paid_at IS NOT NULL
        AND o.raw_result->>'RtnCode'='1' AND COALESCE(o.raw_result->>'SimulatePaid','0')<>'1'
        AND m.data->>'premium'='true'
      RETURNING r.order_no,r.match_id
    `;
    return rows[0] || null;
  } catch(e) { if(missingRecoveryTable(e)) return null; throw e; }
}
export async function recoveryAccessMatches(orderNo,matchId,accessHash) {
  try {
    const q = sql();
    const rows = await q`
      SELECT 1 FROM kel_purchase_recovery r JOIN orders o ON o.merchant_trade_no=r.order_no
      WHERE r.order_no=${orderNo} AND r.match_id=${matchId} AND r.access_hash=${accessHash}
        AND r.redeemed_at IS NOT NULL AND r.revoked_at IS NULL
        AND o.match_id=r.match_id AND o.ecpay_trade_no=r.trade_no AND o.amount=r.amount
        AND o.environment='production' AND o.status='paid' AND o.paid_at IS NOT NULL
        AND o.raw_result->>'RtnCode'='1' AND COALESCE(o.raw_result->>'SimulatePaid','0')<>'1' 
      LIMIT 1
    `;
    return rows.length===1;
  } catch(e) { if(missingRecoveryTable(e)) return false; throw e; }
}
export async function revokePurchaseRecovery(grantId) {
  try {
    const q = sql();
    const rows=await q`UPDATE kel_purchase_recovery SET revoked_at=NOW()
      WHERE grant_id=${grantId}::uuid AND revoked_at IS NULL RETURNING grant_id`;
    return rows.length===1;
  } catch(e) { if(missingRecoveryTable(e)) return false; throw e; }
}

// The recovery administrator must not invoke the legacy lazy schema/repair path.
export async function readRecoveryOrder(orderNo) {
  const q=sql();
  const rows=await q`SELECT merchant_trade_no,match_id,amount,status,environment,
    ecpay_trade_no,raw_result,paid_at FROM orders WHERE merchant_trade_no=${orderNo} LIMIT 1`;
  return rows[0]||null;
}
