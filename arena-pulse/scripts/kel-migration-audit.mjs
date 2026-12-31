// Local-only rehearsal for KEL's legacy single-match archive. No DB, network,
// payment, account creation or entitlement writes. Never commit real snapshots.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const FORMAT = 'kel-archive-v1';
const ORDER_FIELDS = ['merchant_trade_no','match_id','amount','status','environment',
  'client_token_hash','ecpay_trade_no','payment_type','rtn_code','rtn_msg',
  'payment_info','raw_result','created_at','paid_at'];
const MATCH_FIELDS = ['id','data','updated_at'];
const statuses = new Set(['pending','paid','stage_paid','failed','expired','canceled','refunded']);
const environments = new Set(['production','stage','unknown']);
const text = v => typeof v === 'string' && v.length > 0;
const date = v => text(v) && Number.isFinite(Date.parse(v));
const object = v => v != null && typeof v === 'object' && !Array.isArray(v);
const owns = (v, keys) => object(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
const nullableText = v => v === null || typeof v === 'string';
const validOrder = r => owns(r, ORDER_FIELDS) &&
  text(r.merchant_trade_no) && text(r.match_id) &&
  Number.isSafeInteger(r.amount) && r.amount > 0 &&
  statuses.has(r.status) && environments.has(r.environment) &&
  typeof r.client_token_hash === 'string' && /^[a-f0-9]{64}$/.test(r.client_token_hash) &&
  ['ecpay_trade_no','payment_type','rtn_code','rtn_msg'].every(k=>nullableText(r[k])) &&
  object(r.payment_info) && object(r.raw_result) && date(r.created_at) &&
  (r.paid_at === null || date(r.paid_at));
const validMatch = r => owns(r,MATCH_FIELDS) && text(r.id) &&
  object(r.data) && r.data.id === r.id && date(r.updated_at);
const pick = (r,fields) => Object.fromEntries(fields.map(k=>[k,r[k]]));
const same = (a,b,fields) => isDeepStrictEqual(pick(a,fields),pick(b,fields));
const verifiedPaymentShape = r => r.status === 'paid' && r.environment === 'production' &&
  String(r.rtn_code) === '1' && String(r.raw_result.RtnCode) === '1' &&
  (r.raw_result.SimulatePaid == null || String(r.raw_result.SimulatePaid) === '0') &&
  date(r.paid_at) && text(r.ecpay_trade_no) &&
  String(r.raw_result.TradeNo) === r.ecpay_trade_no &&
  String(r.raw_result.MerchantTradeNo) === r.merchant_trade_no &&
  Number(r.raw_result.TradeAmt) === r.amount;

function index(rows, key, validate, label, add) {
  const result = new Map();
  if (!Array.isArray(rows)) { add(label+'_MISSING'); return result; }
  for (const row of rows) {
    if (!validate(row)) { add(label+'_INVALID'); continue; }
    if (result.has(row[key])) { add(label+'_DUPLICATE'); continue; }
    result.set(row[key],row);
  }
  return result;
}
function checkArchive(source,target,fields,label,add) {
  for (const [id,row] of source) {
    const other = target.get(id);
    if (!other) add(label+'_MISSING_IN_TARGET');
    else if (!same(row,other,fields)) add(label+'_CHANGED');
  }
  for (const id of target.keys()) if (!source.has(id)) add(label+'_EXTRA_IN_TARGET');
}
function totals(rows,add) {
  const groups = {};
  let amount = 0;
  for (const r of rows.values()) {
    amount += r.amount;
    const key = r.environment+':'+r.status;
    const group = groups[key] ??= {count:0,amount:0};
    group.count++; group.amount += r.amount;
    if (!Number.isSafeInteger(group.amount)) add('TOTAL_OVERFLOW');
  }
  if (!Number.isSafeInteger(amount)) add('TOTAL_OVERFLOW');
  return { count:rows.size, amount, groups };
}

// Inputs are archived rows from the same fixed point in time, plus target-only
// proposed legacy rights. The output contains aggregate numbers and codes only.
export function auditMigration(source,target) {
  const issues = {};
  const add = code => { issues[code] = (issues[code] ?? 0)+1; };
  if (source?.format !== FORMAT || target?.format !== FORMAT ||
      typeof source?.sourceRef !== 'string' || !/^[a-f0-9]{40}$/.test(source.sourceRef) ||
      source.sourceRef !== target?.sourceRef ||
      !date(source?.snapshotAt) || source.snapshotAt !== target?.snapshotAt) add('SNAPSHOT_IDENTITY_MISMATCH');
  const baseKeys = ['format','sourceRef','snapshotAt','orders','matches'];
  const nonOrderKeys = ['memberships','subscriptions','analyst_accounts','role_grants','match_reminders'];
  if (!owns(source,baseKeys) || !object(target) ||
      Object.keys(target).some(k=>![...baseKeys,'proposed_entitlements',...nonOrderKeys].includes(k)))
    add('UNEXPECTED_SNAPSHOT_FIELDS');
  const so = index(source?.orders,'merchant_trade_no',validOrder,'SOURCE_ORDER',add);
  const to = index(target?.orders,'merchant_trade_no',validOrder,'TARGET_ORDER',add);
  const sm = index(source?.matches,'id',validMatch,'SOURCE_MATCH',add);
  const tm = index(target?.matches,'id',validMatch,'TARGET_MATCH',add);
  checkArchive(so,to,ORDER_FIELDS,'ORDER',add);
  checkArchive(sm,tm,MATCH_FIELDS,'MATCH',add);
  const sourceTotals = totals(so,add), targetTotals = totals(to,add);
  if (!isDeepStrictEqual(sourceTotals,targetTotals)) add('ORDER_TOTALS_MISMATCH');
  // Every distinct order can only propose access to its own legacy match.
  // No membership, subscription, admin or analyst privileges can be inferred.
  const proposed = new Map(), tradeNos = new Set();
  let pendingReview = 0, candidateAmount = 0;
  for (const [id,r] of so) {
    const m = sm.get(r.match_id);
    if (!m) add('ORDER_MATCH_MISSING');
    if (r.ecpay_trade_no) {
      const key = r.environment+':'+r.ecpay_trade_no;
      if (tradeNos.has(key)) add('DUPLICATE_PROVIDER_TRADE');
      tradeNos.add(key);
    }
    if (r.status !== 'paid') {
      if (r.status === 'stage_paid' && r.environment !== 'stage') add('INVALID_STAGE_UNLOCK');
      continue;
    }
    if (r.environment === 'stage') continue; // archive only, never a live right
    if (!verifiedPaymentShape(r) || m?.data?.premium !== true ||
        (m.data.analysisPublished === false && m.data.status !== 'finished')) {
      pendingReview++; add('PAID_ORDER_REQUIRES_RECONCILIATION'); continue;
    }
    candidateAmount += r.amount;
    proposed.set(id,{order_id:id,match_id:r.match_id,scope:'legacy-match',state:'candidate-only'});
  }
  if (!Number.isSafeInteger(candidateAmount)) add('TOTAL_OVERFLOW');
  const validRight = r => object(r) && Object.keys(r).length === 4 &&
    text(r.order_id) && text(r.match_id) && r.scope === 'legacy-match' && r.state === 'candidate-only';
  const actual = index(target?.proposed_entitlements,'order_id',validRight,'TARGET_RIGHT',add);
  for (const [id,r] of proposed) {
    if (!actual.has(id)) add('CANDIDATE_RIGHT_MISSING');
    else if (!isDeepStrictEqual(r,actual.get(id))) add('CANDIDATE_RIGHT_CHANGED');
  }
  for (const id of actual.keys()) if (!proposed.has(id)) add('UNEXPECTED_RIGHT');
  // Browser demo accounts, push subscriptions and role assignments stay separate.
  for (const k of nonOrderKeys) {
    if (Object.hasOwn(target ?? {},k) && (!Array.isArray(target[k]) || target[k].length !== 0))
      add('UNAUTHORIZED_NON_ORDER_DATA');
  }
  return { rehearsed: Object.keys(issues).length === 0, productionApproved:false,
    source:sourceTotals,target:targetTotals,sourceMatches:sm.size,targetMatches:tm.size,
    candidateRights:proposed.size,candidateAmount,pendingReview,issues };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 4) throw Error();
    const [source,target] = process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,'utf8')));
    const report = auditMigration(source,target);
    console.log(JSON.stringify(report,null,2));
    process.exitCode = report.rehearsed ? 0 : 1;
  } catch {
    // Do not expose filenames, identifiers, token hashes or raw payment data.
    console.error('INVALID_OR_UNREADABLE_LOCAL_SNAPSHOT');
    process.exitCode = 2;
  }
}
