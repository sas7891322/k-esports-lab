export const archiveYears=Object.freeze(Array.from({length:12},(_,i)=>2014+i));
export const historicalLeagues=Object.freeze(['All-Star','Asian Games','CBLOL','CLS','EU LCS','EWC','First Stand','GPL','IEM','IWCQ','KeSPA Cup','LCK','LCL','LCO','LCP','LCS','LEC','LJL','LLA','LLN','LMS','LPL','LTA','LTA North','LTA South','MSI','NA LCS','OGN','OPL','PCS','Rift Rivals','TCL','VCS','Worlds','德瑪西亞盃']);
const num=n=>Number.isSafeInteger(n)&&n>=0;
const day=(d,y)=>typeof d==='string'&&d.startsWith(y+'-')&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const name=s=>typeof s==='string'&&s.trim().length>0&&s.length<=120&&!/[\u0000-\u001f]/.test(s);
const header=(p,s)=>p?.schema===s&&p.source==='https://chaincc.lol/free/data'&&p.license==='CC BY 4.0'&&p.dateBasis==='source-utc-interpreted-to-taipei'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.observedAt??'')&&Number.isFinite(Date.parse(p.observedAt));
const limits=y=>y===2014?[180,1200,3]:y===2015?[300,2000,3]:[500,8500,4];
function validateMeta(m,y){
 const [lo,hi,leagues]=limits(y);
 if(m?.season!==y||m.file!=='https://chaincc.lol/data/chaincc-teams-'+y+'.csv.gz'||!/^[a-f0-9]{64}$/.test(m.sha256??'')||!num(m.count)||m.count<lo||m.count>hi||!num(m.rejected)||!num(m.excluded)||!num(m.sourceGames)||!num(m.unselectedTeamRows)||m.sourceGames!==m.count+m.rejected+m.excluded||m.rejected>m.sourceGames*.30||!m.counts||Object.keys(m.counts).length!==historicalLeagues.length||historicalLeagues.some(l=>!num(m.counts[l]))||historicalLeagues.reduce((n,l)=>n+m.counts[l],0)!==m.count||historicalLeagues.filter(l=>m.counts[l]>0).length<leagues||!day(m.earliest,y)||!day(m.latest,y)||m.earliest>m.latest)throw Error('Invalid historical index scope');
}
export function assertLolYearsIndex(p){
 if(!header(p,'arena-lol-history-year-index-v1')||!p.years||Object.keys(p.years).length!==archiveYears.length)throw Error('Invalid historical years index');
 for(const y of archiveYears)validateMeta(p.years[y],y);return p;
}
export function assertLolHistoricalYear(p,index,y){
 if(!archiveYears.includes(y)||!header(p,'arena-lol-history-year-v1')||p.season!==y||p.observedAt!==index.observedAt||!Array.isArray(p.rows))throw Error('Invalid historical year');
 const m=index.years[y];validateMeta(m,y);
 if(p.rows.length!==m.count||['file','sha256','rejected','excluded','sourceGames','unselectedTeamRows'].some(k=>p[k]!==m[k])||!p.counts||Object.keys(p.counts).length!==historicalLeagues.length||historicalLeagues.some(l=>p.counts[l]!==m.counts[l]))throw Error('Historical manifest mismatch');
 const counts=Object.fromEntries(historicalLeagues.map(l=>[l,0]));const seen=new Set();let earliest='9999-99-99',latest='';
 for(const r of p.rows){if(!Array.isArray(r)||r.length!==7)throw Error('Invalid historical row');const [id,l,d,n,a,b,w]=r;if(typeof id!=='string'||!id.startsWith('chaincc:'+y+':')||id.length>220||seen.has(id)||!Object.hasOwn(counts,l)||!day(d,y)||!Number.isInteger(n)||n<1||n>5||!name(a)||!name(b)||a===b||!['a','b'].includes(w))throw Error('Invalid historical outcome');seen.add(id);counts[l]++;if(d<earliest)earliest=d;if(d>latest)latest=d;}
 if(earliest!==m.earliest||latest!==m.latest||historicalLeagues.some(l=>m.counts[l]!==counts[l]))throw Error('Actual results disagree with manifest');return p;
}
export function archiveIndexStats(index){return archiveYears.reduce((a,y)=>({total:a.total+index.years[y].count,rejected:a.rejected+index.years[y].rejected,excluded:a.excluded+index.years[y].excluded}),{total:0,rejected:0,excluded:0});}
