import {RETRO_ATTRIBUTION,assertRetroRows,assertRetroPacket} from './mlb-retrosheet-core.mjs';
export const RETRO_STAGES=Object.freeze({regular:'例行賽',wildcard:'外卡系列賽',division:'分區系列賽',league:'聯盟冠軍賽',world:'世界大賽'});
const definitions={regular:['gl2025',2200,2500],wildcard:['glwc',8,12],division:['gldv',12,20],league:['gllc',8,14],world:['glws',4,7]};
const keys=new Set(Object.keys(definitions).flatMap(k=>(k==='regular'?[2025]:[2025,2026]).map(y=>y+'|'+k)));
const isCount=n=>Number.isSafeInteger(n)&&n>=0;
export function assertRetroSupplement(p){
 if(p?.schema!=='arena-mlb-retrosheet-supplement-v1'||p.dateBasis!=='venue-local-date'||p.attribution!==RETRO_ATTRIBUTION||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.observedAt??'')||!Number.isFinite(Date.parse(p.observedAt))||!Array.isArray(p.packs)||p.packs.length!==keys.size)throw Error('Invalid supplemental archive');
 const seen=new Set(),games=new Set(),hashes=new Map();
 for(const v of p.packs){const key=v.season+'|'+v.kind;if(!keys.has(key)||seen.has(key)||!isCount(v.excluded)||!isCount(v.missingLineScores)||!/^[a-f0-9]{64}$/.test(v.sha256??''))throw Error('Invalid archive scope');seen.add(key);const [file,min,max]=definitions[v.kind];
  if(v.source!=='https://www.retrosheet.org/gamelogs/'+file+'.zip'||hashes.has(file)&&hashes.get(file)!==v.sha256)throw Error('Invalid archive source');hashes.set(file,v.sha256);
  assertRetroRows(v.rows,{season:v.season,min,max,teamsRequired:v.kind==='regular'?30:null,missingExpected:v.missingLineScores});
  for(const r of v.rows){const id=r.slice(0,4).join('|');if(games.has(id)||v.kind!=='regular'&&!['09','10','11'].includes(r[0].slice(5,7)))throw Error('Invalid stage identity or date');games.add(id);}
 }
 return p;
}
export function combineRetro(base,supplement=null){
 const b=assertRetroPacket(base),packs=[{...b,kind:'regular'}];
 if(supplement)packs.push(...assertRetroSupplement(supplement).packs);
 const ids=new Set();for(const p of packs)for(const r of p.rows){const k=r.slice(0,4).join('|');if(ids.has(k))throw Error('Duplicate historical game across archives');ids.add(k);}
 return packs;
}
export function filterRetroPacks(packs,{season='2026',kind='regular',month='all',date='',team='all'}={}){
 const scope=packs.filter(v=>(season==='all'||String(v.season)===season)&&(kind==='all'||kind==='playoffs'&&v.kind!=='regular'||kind===v.kind));
 const rows=scope.flatMap(v=>v.rows.filter(r=>(month==='all'||r[0].slice(5,7)===month)&&(!date||r[0]===date)&&(team==='all'||r[2]===team||r[3]===team)).map(row=>({kind:v.kind,row}))).sort((a,b)=>b.row[0].localeCompare(a.row[0])||a.row[1].localeCompare(b.row[1])||a.row[2].localeCompare(b.row[2]));
 return {rows,scopeCount:scope.reduce((n,v)=>n+v.rows.length,0),total:packs.reduce((n,v)=>n+v.rows.length,0)};
}
