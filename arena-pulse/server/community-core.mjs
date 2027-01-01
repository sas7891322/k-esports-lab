import {randomBytes,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
export const BRANCH='arena-pulse-community-development';
export const PLANS=Object.freeze([1,3,12]);
export const NOTICE='歡迎理性交流賽事觀點。請勿在聊天室公開、轉貼或轉述未經授權的付費分析內容及推薦結果。違規者將視情節刪除訊息、警告、禁言或停權。';
export const validUser=v=>typeof v==='string'&&/^[a-zA-Z0-9_]{3,24}$/.test(v);
export const validPassword=v=>typeof v==='string'&&v.length>=12&&v.length<=128;
export const digest=v=>createHash('sha256').update(v).digest('hex');
export function hashPassword(password){if(!validPassword(password))throw Error('INVALID_PASSWORD');const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex');}
export function checkPassword(password,stored){if(!validPassword(password)||typeof stored!=='string'||!/^\w{32}:[a-f0-9]{128}$/.test(stored))return false;const [salt,hash]=stored.split(':');return timingSafeEqual(scryptSync(password,salt,64),Buffer.from(hash,'hex'));}
export const newToken=()=>randomBytes(32).toString('hex');
export const validToken=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function closingTime(room){if(!room?.finished_at)return null;const t=Date.parse(room.finished_at);return Number.isFinite(t)?t+86400000:null;}
export function canChat(room,member,now=Date.now()){const close=closingTime(room);return !!member&&!member.suspended&&(!member.muted_until||Date.parse(member.muted_until)<=now)&&!!room&&(close===null||now<close);}
export function entitlement(member,article,grants,now=Date.now()){if(article.access==='public')return true;if(!member||member.suspended)return false;return grants.some(g=>!g.revoked_at&&Date.parse(g.starts_at)<=now&&Date.parse(g.expires_at)>now&&(g.kind==='subscription'||g.kind==='article'&&g.article_id===article.id));}
export function card(article){return {id:article.id,author:article.author,access:article.access,title:article.title,published_at:article.published_at};}
export function addMonths(date,months){if(!PLANS.includes(months))throw Error('INVALID_PLAN');const d=new Date(date),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const next=new Date(d);next.setUTCMonth(next.getUTCMonth()+1,0);d.setUTCDate(Math.min(day,next.getUTCDate()));return d.toISOString();}
export function previewConfig(env){if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==BRANCH||env.VERCEL_GIT_REPO_OWNER!=='sas7891322'||env.VERCEL_GIT_REPO_SLUG!=='k-esports-lab'||env.AP_COMMUNITY_ENABLED!=='true')return null;
 try{const u=new URL(env.AP_COMMUNITY_DATABASE_URL);if(!['postgres:','postgresql:'].includes(u.protocol)||u.username!=='ap_community_preview'||!u.password||!/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(u.hostname)||u.searchParams.get('sslmode')!=='require'||u.pathname!=='/neondb')return null;return u.toString();}catch{return null;}}
export function validPriceInput(b){return !!b&&Object.keys(b).sort().join(',')==='amount,months,revision'&&PLANS.includes(b.months)&&Number.isSafeInteger(b.revision)&&b.revision>=0&&b.revision<=2147483646&&(b.amount===null||Number.isSafeInteger(b.amount)&&b.amount>=1&&b.amount<=100000);}
// Production member records live privately in the original KEL database, with no
// test fixtures. Reuse the existing server-only database credential; no new service.
export function productionCommunityConfig(env){
 if(env.VERCEL_ENV!=='production'||env.VERCEL_GIT_COMMIT_REF!=='main'||env.VERCEL_GIT_REPO_OWNER!=='sas7891322'||env.VERCEL_GIT_REPO_SLUG!=='k-esports-lab'||env.AP_COMMUNITY_PRODUCTION_ENABLED!=='true')return null;
 try{const u=new URL(env.DATABASE_URL);if(!['postgres:','postgresql:'].includes(u.protocol)||!u.username||!u.password||!/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(u.hostname)||u.searchParams.get('sslmode')!=='require'||u.pathname!=='/neondb')return null;return u.toString()}catch{return null}
}
export function communityCookieName(production){return production?'__Host-ap-community':'__Host-ap-community-preview'}
