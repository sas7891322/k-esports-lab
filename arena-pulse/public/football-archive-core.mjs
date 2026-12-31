export const SOURCE='https://github.com/openfootball/football.json',REV='d2e7f3a19cc33c927bc094a6206e6251475cfa20';
export const years=Object.freeze(Array.from({length:16},(_,i)=>2010+i));
export const leagues=Object.freeze({en:'英超',es:'西甲',de:'德甲',it:'義甲',fr:'法甲'});
const earliest={en:2010,de:2010,es:2012,it:2013,fr:2014};
export const seasonLabel=y=>y+'–'+String(y+1).slice(-2);
const filePath=(y,l)=>y+'-'+String(y+1).slice(-2)+'/'+l+'.1.json';
const expected=(y,l)=>l==='de'||l==='fr'&&y>=2023?306:380;
const invariant=(c,m)=>{if(!c)throw Error(m)};
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,k)=>object(x)&&Object.keys(x).length===k.length&&k.every(i=>Object.hasOwn(x,i));
const whole=(n,min=0,max=500)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const name=(s,n=120)=>typeof s==='string'&&s.length>0&&s.length<=n&&!!s.trim()&&!/[\u0000-\u001f]/.test(s);
export const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const inSeason=(d,y)=>validDate(d)&&d>=y+'-07-01'&&d<(y+1)+'-10-01';
function sourceCheck(v){invariant(v.source===SOURCE&&v.revision===REV&&v.license==='CC0-1.0'&&v.dateBasis==='league-local-source-date','Invalid provenance')}
function meta(m,y){
 invariant(object(m)&&whole(m.count,150,2500)&&inSeason(m.first,y)&&inSeason(m.last,y)&&m.first<=m.last&&keys(m.leagues,Object.keys(leagues)),'Invalid season meta');
 let sum=0;
 for(const l of Object.keys(leagues)){const p=m.leagues[l];if(y<earliest[l]){invariant(p===null,'Unavailable league treated as data');continue}
 invariant(keys(p,['file','sha256','expected','sourceRows','count','missing','rejected','duplicates'])&&p.file===filePath(y,l)&&/^[a-f0-9]{64}$/.test(p.sha256)&&p.expected===expected(y,l)&&whole(p.sourceRows,200)&&whole(p.count,150)&&[p.missing,p.rejected,p.duplicates].every(n=>whole(n))&&p.sourceRows===p.count+p.missing+p.rejected+p.duplicates,'Invalid coverage');
 sum+=p.count;
 }invariant(sum===m.count,'Invalid coverage sum');return m;
}
export function assertIndex(v){invariant(object(v)&&v.schema==='arena-football-archive-index-v1','Invalid index');sourceCheck(v);invariant(keys(v.seasons,years.map(String)),'Missing seasons');for(const y of years)meta(v.seasons[y],y);return v}
export function assertSeason(p,index,y){
 invariant(years.includes(y)&&object(p)&&p.schema==='arena-football-archive-season-v1'&&p.year===y&&Array.isArray(p.rows),'Invalid season payload');sourceCheck(p);meta(p,y);
 const m=index.seasons[y];invariant(m&&p.count===m.count&&p.first===m.first&&p.last===m.last&&Object.keys(leagues).every(l=>JSON.stringify(p.leagues[l])===JSON.stringify(m.leagues[l]))&&p.rows.length===p.count,'Manifest mismatch');
 const counts={},seen=new Set();let last='';
 for(const row of p.rows){invariant(Array.isArray(row)&&row.length===7,'Invalid match');const [l,d,a,b,h,g,r]=row;invariant(Object.hasOwn(leagues,l)&&m.leagues[l]&&inSeason(d,y)&&name(a)&&name(b)&&a!==b&&whole(h,0,30)&&whole(g,0,30)&&(r===''||name(r,100))&&d>=last,'Invalid match value');last=d;const id=JSON.stringify([l,a,b]);invariant(!seen.has(id),'Duplicate fixture');seen.add(id);counts[l]=(counts[l]??0)+1}
 for(const l of Object.keys(leagues))invariant((counts[l]??0)===(m.leagues[l]?.count??0),'League count mismatch');
 invariant(p.rows[0][1]===p.first&&p.rows.at(-1)[1]===p.last,'Invalid match dates');return p
}
export const indexTotal=i=>years.reduce((s,y)=>s+i.seasons[y].count,0);
export function teamNames(p,l){return [...new Set(p.rows.filter(r=>l==='all'||r[0]===l).flatMap(r=>[r[2],r[3]]))].sort((a,b)=>a.localeCompare(b))}
export function filterResults(p,{league='all',month='all',day='',team='all',query=''}={}){
 const q=query.trim().toLowerCase();
 return p.rows.filter(([l,d,a,b])=>(league==='all'||l===league)&&(month==='all'||d.slice(0,7)===month)&&(!day||d===day)&&(team==='all'||a===team||b===team)&&(!q||a.toLowerCase().includes(q)||b.toLowerCase().includes(q))).slice().reverse()
}
