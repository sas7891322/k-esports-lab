// Recovery credentials are independent of original ECPay payment and access tokens.
// This module has no I/O; the server injects the database adapter and admin check.
import crypto from "node:crypto";

const CODE = /^kc1_[A-Za-z0-9_-]{43}$/;
const ACCESS = /^kr1_[A-Za-z0-9_-]{43}$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const REFERENCE = /^[A-Za-z0-9_.-]{3,64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const isRecoveredAccess = token => typeof token === "string" && ACCESS.test(token);
export const digest = value => crypto.createHash("sha256").update(value, "utf8").digest("hex");
const newSecret = prefix => prefix + crypto.randomBytes(32).toString("base64url");
const result = (status, body) => ({status, body});
const rejected = () => result(403, {error:"RECOVERY_NOT_AVAILABLE"});
export function validRecoveryOrder(order, match, input) {
  const raw = order?.raw_result;
  return Boolean(order && match?.premium === true &&
    order.merchant_trade_no === input.order && order.ecpay_trade_no === input.trade &&
    order.match_id === input.matchId && Number(order.amount) === input.amount &&
    order.environment === "production" && order.status === "paid" && order.paid_at &&
    raw && String(raw.RtnCode) === "1" && String(raw.SimulatePaid || "0") !== "1" &&
    String(raw.TradeNo || "") === input.trade && String(raw.MerchantTradeNo || "") === input.order &&
    Number(raw.TradeAmt) === input.amount && /^[a-f0-9]{64}$/i.test(String(raw.CheckMacValue || "")));
}
export async function recoveryAction(body, context) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return result(400,{error:"INVALID_REQUEST"});
  const {action} = body;
  if (action === "redeem") {
    if (typeof body.code !== "string" || !CODE.test(body.code)) return rejected();
    const token = newSecret("kr1_");
    const granted = await context.redeem(digest(body.code), digest(token));
    if (!granted) return rejected();
    return result(200,{ok:true,order:granted.order_no,matchId:granted.match_id,token});
  }
  if (action !== "issue" && action !== "check" && action !== "revoke") return result(400,{error:"INVALID_ACTION"});
  if (!context.admin) return result(401,{error:"UNAUTHORIZED"});
  if (action === "revoke") {
    if (typeof body.grantId !== "string" || !UUID.test(body.grantId)) return result(400,{error:"INVALID_REQUEST"});
    const revoked = await context.revoke(body.grantId);
    return revoked ? result(200,{ok:true}) : rejected();
  }
  const {order,trade,matchId,amount} = body;
  if (![order,trade,matchId].every(v=>typeof v==="string" && ID.test(v)) ||
      !Number.isSafeInteger(amount) || amount < 1 || amount > 1000000)
    return result(400,{error:"INVALID_REQUEST"});
  if (action === "issue" && (body.proofVerified !== true || typeof body.reference !== "string" ||
      !REFERENCE.test(body.reference))) return result(400,{error:"INDEPENDENT_PROOF_REQUIRED"});
  const record = await context.order(order);
  const match = record && record.match_id === matchId ? await context.match(matchId) : null;
  if (!validRecoveryOrder(record,match,body)) return rejected();
  if (action === "check") return result(200,{ok:true,matchId,amount,paidAt:record.paid_at});
  const code = newSecret("kc1_"), grantId = crypto.randomUUID();
  const grant = await context.issue({grantId,order,trade,matchId,amount,reference:body.reference,codeHash:digest(code)});
  if (!grant) return rejected();
  return result(201,{ok:true,grantId,code,expiresAt:grant.expires_at});
}
