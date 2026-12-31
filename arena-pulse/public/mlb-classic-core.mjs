import {RETRO_ATTRIBUTION} from './mlb-retrosheet-core.mjs';
export const classicYears=Object.freeze(Array.from({length:139},(_,i)=>1871+i));
export const classicStages=Object.freeze({regular:'例行賽',division:'分區系列賽',league:'聯盟冠軍賽',world:'世界大賽',chronicle:'1900 冠軍盃'});
const root='https://www.retrosheet.org/gamelogs/',hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),count=x=>Number.isSafeInteger(x)&&x>=0;
const teamKey=x=>typeof x==='string'&&/^[A-Z0-9]{3}-(NA|NL|AA|UA|PL|AL|FL)$/.test(x);
const day=(d,y=null)=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d&&(y===null||d.startsWith(y+'-'));
const stem=y=>y<1900?'gl1871_99':y<1920?'gl1900_19':y<1940?'gl1920_39':y<1960?'gl1940_59':'gl'+Math.floor(y/10)*10+'_'+String(Math.floor(y/10)*10+9).slice(-2);
const file=(y,k)=>root+(k==='regular'?stem(y):({division:'gldv',league:'gllc',world:'glws',chronicle:'glct'})[k])+'.zip';
const invariant=(c,m)=>{if(!c)throw Error(m)};
const header=(p,s)=>p?.schema===s&&p.dateBasis==='venue-local-date'&&p.attribution===RETRO_ATTRIBUTION&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.observedAt??'')&&Number.isFinite(Date.parse(p.observedAt));
function meta(m,y){
 invariant(m?.season===y&&Object.hasOwn(classicStages,m.kind)&&(m.source===file(y,m.kind)||m.kind==='regular'&&m.source===root+'gl'+y+'.zip')&&hash(m.sha256)&&['count','sourceRows','excluded','missingLineScores','ties','unknownTeams'].every(k=>count(m[k]))&&m.count+m.excluded===m.sourceRows&&m.ties<=m.count&&m.missingLineScores<=m.count&&m.excluded<=Math.max(20,m.sourceRows*.1),'Invalid classic source meta');
 if(m.kind==='regular')invariant(m.sourceRows>=100&&m.sourceRows<=2600,'Invalid historic volume');
 else invariant(m.sourceRows<=100&&(m.kind!=='chronicle'||y===1900),'Invalid playoffs volume');
}
export function assertClassicIndex(p){
 invariant(header(p,'arena-mlb-classic-index-v1')&&p.teamSource==='https://www.retrosheet.org/TEAMABR.TXT'&&hash(p.teamSha256)&&Object.keys(p.years??{}).length===classicYears.length,'Invalid classic index');
 const hashes=new Map();for(const y of classicYears){const a=p.years[y];invariant(Array.isArray(a)&&a.some(m=>m.kind==='regular')&&new Set(a.map(m=>m.kind)).size===a.length,'Missing season');for(const m of a){meta(m,y);invariant(!hashes.has(m.source)||hashes.get(m.source)===m.sha256,'Source hash mismatch');hashes.set(m.source,m.sha256)}}return p;
}
const score=x=>count(x)&&x<=99;
const innings=(a,s)=>Array.isArray(a)&&a.length<=40&&a.every(x=>x===null||score(x))&&(!a.length||a.reduce((n,x)=>n+(x??0),0)===s);
export function assertClassicYear(p,i,y){
 invariant(classicYears.includes(y)&&header(p,'arena-mlb-classic-year-v1')&&p.season===y&&p.observedAt===i.observedAt&&p.teams&&typeof p.teams==='object'&&!Array.isArray(p.teams)&&Array.isArray(p.packs)&&p.packs.length===i.years[y].length&&new Set(p.packs.map(m=>m.kind)).size===p.packs.length,'Invalid classic year');
 for(const [key,val] of Object.entries(p.teams))invariant(teamKey(key)&&typeof val==='string'&&val.trim().length>0&&val.length<=160&&!/[\u0000-\u001f]/.test(val),'Invalid historical club');
 const seen=new Set(),used=new Set();for(const v of p.packs){const m=i.years[y].find(m=>m.kind===v.kind);invariant(m&&Array.isArray(v.rows)&&v.rows.length===m.count&&Object.keys(m).filter(k=>k!=='count').every(k=>v[k]===m[k]),'Archive manifest mismatch');let ties=0,missing=0;const clubs=new Set();
 for(const r of v.rows){invariant(Array.isArray(r)&&r.length===9,'Invalid row');const [d,n,h,a,hs,as,hi,ai,completion]=r,k=r.slice(0,4).join('|');invariant(day(d,y)&&/^[0-9A-Z]$/.test(n)&&h!==a&&Object.hasOwn(p.teams,h)&&Object.hasOwn(p.teams,a)&&!seen.has(k)&&score(hs)&&score(as)&&innings(hi,hs)&&innings(ai,as)&&Boolean(hi.length)===Boolean(ai.length)&&(completion===null||day(completion)&&completion>=d),'Invalid classic game');seen.add(k);for(const t of [h,a]){clubs.add(t);used.add(t)}ties+=Number(hs===as);missing+=Number(!hi.length)}
 invariant(ties===m.ties&&missing===m.missingLineScores&&[...clubs].filter(k=>p.teams[k]===k).length===m.unknownTeams,'Inconsistent classic statistics');
 }invariant(used.size===Object.keys(p.teams).length,'Unused club records');return p;
}
export function classicStats(i){return Object.values(i.years).flat().reduce((a,m)=>{for(const k of Object.keys(a))a[k]+=m[k];return a},{count:0,excluded:0,ties:0,missingLineScores:0,unknownTeams:0})}
const memo=new Map();let indexPromise;
export async function readClassicIndex(){if(!indexPromise)indexPromise=import('./mlb-classic-index.mjs').then(({default:p})=>assertClassicIndex(p)).catch(e=>{indexPromise=null;throw e});return indexPromise}
export async function readClassicYear(y){if(!classicYears.includes(y))throw Error('Invalid classic year');if(!memo.has(y)){const pending=Promise.all([readClassicIndex(),import('./mlb-classic-'+y+'.mjs')]).then(([i,{default:p}])=>assertClassicYear(p,i,y));memo.set(y,pending);pending.catch(()=>memo.delete(y));while(memo.size>4)memo.delete(memo.keys().next().value)}return memo.get(y)}
