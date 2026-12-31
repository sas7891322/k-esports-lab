export const nbaClassicYears=Object.freeze(Array.from({length:69},(_,i)=>1946+i));
export const NBA_CLASSIC_REV='4c1ff5e3aef1816ae04af63218015066e186c147';
export const NBA_CLASSIC_SOURCE='https://raw.githubusercontent.com/fivethirtyeight/data/'+NBA_CLASSIC_REV+'/nba-elo/nbaallelo.csv';
export const NBA_CLASSIC_ATTRIBUTION='FiveThirtyEight · Historical NBA Elo（比賽事實取自 Basketball-Reference） · CC BY 4.0；僅摘錄日期、球隊與比分';
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),integer=n=>Number.isSafeInteger(n)&&n>=0;
const day=(d,y)=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&[y,y+1].includes(Number(d.slice(0,4)))&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const header=(p,s)=>p?.schema===s&&p.source===NBA_CLASSIC_SOURCE&&p.revision===NBA_CLASSIC_REV&&p.license==='CC BY 4.0'&&p.dateBasis==='source-local-date'&&hash(p.sha256)&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.observedAt??'')&&Number.isFinite(Date.parse(p.observedAt));
const safe=(s,limit)=>typeof s==='string'&&s.trim().length>0&&s.length<=limit&&!/[\u0000-\u001f]/.test(s);
const invariant=(c,m)=>{if(!c)throw Error(m)};
export function assertNbaClassicIndex(p){invariant(header(p,'arena-nba-classic-index-v1')&&integer(p.abaRowsExcluded)&&Object.keys(p.years??{}).length===nbaClassicYears.length,'Invalid NBA archive index');
 for(const y of nbaClassicYears){const m=p.years[y];invariant(m&&integer(m.count)&&m.count>=100&&m.count<=1500&&integer(m.regular)&&integer(m.playoffs)&&m.count===m.regular+m.playoffs&&day(m.earliest,y)&&day(m.latest,y)&&m.earliest<=m.latest,'Invalid NBA season coverage')}return p}
export function assertNbaClassicYear(p,i,y){const m=i.years[y];invariant(nbaClassicYears.includes(y)&&m&&header(p,'arena-nba-classic-year-v1')&&p.season===y&&p.sha256===i.sha256&&p.observedAt===i.observedAt&&Array.isArray(p.rows)&&p.rows.length===m.count&&p.teams&&typeof p.teams==='object'&&!Array.isArray(p.teams),'Invalid NBA archive season');
 for(const [t,n] of Object.entries(p.teams))invariant(/^[A-Z0-9]{3}$/.test(t)&&safe(n,100),'Invalid NBA team');
 const seen=new Set(),teams=new Set();let regular=0,lo='9999',hi='';
 for(const r of p.rows){invariant(Array.isArray(r)&&r.length===8,'Invalid NBA archive row');const [id,d,k,a,b,h,g,v]=r;invariant(typeof id==='string'&&/^[0-9A-Z]{1,25}$/.test(id)&&!seen.has(id)&&day(d,y)&&['regular','playoffs'].includes(k)&&a!==b&&Object.hasOwn(p.teams,a)&&Object.hasOwn(p.teams,b)&&integer(h)&&integer(g)&&h<=500&&g<=500&&h!==g&&['home','neutral'].includes(v),'Invalid NBA game');seen.add(id);teams.add(a);teams.add(b);lo=d<lo?d:lo;hi=d>hi?d:hi;regular+=Number(k==='regular')}
 invariant(lo===m.earliest&&hi===m.latest&&regular===m.regular&&teams.size===Object.keys(p.teams).length,'Inconsistent NBA archive facts');return p}
let indexPromise;const memo=new Map();
export function readNbaClassicIndex(){if(!indexPromise)indexPromise=import('./nba-classic-index.mjs').then(({default:p})=>assertNbaClassicIndex(p)).catch(e=>{indexPromise=null;throw e});return indexPromise}
export function readNbaClassicYear(y){if(!nbaClassicYears.includes(y))return Promise.reject(Error('Invalid NBA archive season'));if(!memo.has(y)){const p=Promise.all([readNbaClassicIndex(),import('./nba-classic-'+y+'.mjs')]).then(([i,{default:v}])=>assertNbaClassicYear(v,i,y));memo.set(y,p);p.catch(()=>memo.delete(y));while(memo.size>4)memo.delete(memo.keys().next().value)}return memo.get(y)}
export const nbaClassicLabel=(p,t)=>t+' · '+p.teams[t];
