import { dbReady, readRecoveryOrder, getMatchById, issuePurchaseRecovery, redeemPurchaseRecovery, revokePurchaseRecovery } from "./_lib/db.js";
import { authReady, isAdmin } from "./_lib/auth.js";
import { recoveryAction } from "./_lib/purchase-recovery.js";

export default async function handler(req,res) {
  res.setHeader("Cache-Control","no-store, max-age=0");
  res.setHeader("X-Content-Type-Options","nosniff");
  if (req.method!=="POST") return res.status(405).json({error:"METHOD_NOT_ALLOWED"});
  // Do not inherit production database or credentials on preview, local or unknown deploys.
  if (process.env.VERCEL_ENV!=="production" || !dbReady()) return res.status(503).json({error:"RECOVERY_NOT_CONFIGURED"});
  const origin = "https://k-esports-lab.vercel.app";
  if (req.headers?.origin !== origin ||
      !String(req.headers?.["content-type"]||"").toLowerCase().startsWith("application/json"))
    return res.status(403).json({error:"RECOVERY_NOT_AVAILABLE"});
  const body=req.body;
  if (!body || typeof body!=="object" || Array.isArray(body) || JSON.stringify(body).length>2048)
    return res.status(400).json({error:"INVALID_REQUEST"});
  try {
    const r=await recoveryAction(body,{
      admin:authReady()&&isAdmin(req),
      order:readRecoveryOrder,match:getMatchById,issue:issuePurchaseRecovery,redeem:redeemPurchaseRecovery,revoke:revokePurchaseRecovery
    });
    return res.status(r.status).json(r.body);
  } catch {
    // Do not log payment records, recovery codes or customer evidence.
    return res.status(503).json({error:"RECOVERY_UNAVAILABLE"});
  }
}
