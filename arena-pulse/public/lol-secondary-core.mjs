// Publicly displayed CC BY-SA event facts only; not a second independent upstream.
import {lolSecondarySnapshot} from './lol-secondary-data.mjs';
const origin='https://esportsschedule.com/league-of-legends/';
const eventPattern=/^(lec|lck|lpl|lcs|vcs|pcs|ljl|cblol|lcp)-2027-(?:(?:winter|spring|summer|fall|cup|league-cup|lock-in|split-[123]|season-[123])(?:-(?:playoffs|play-ins|wild-card|qualifiers|placements|seeding|group-stage))?|grand-finals|regional-finals|promotion|promotion-wild-card-playoffs)$/;
const international=new Map([['first-stand-2027','First Stand'],['mid-season-invitational-2027','MSI'],['msi-2027','MSI'],['world-championship-2027','Worlds'],['worlds-2027','Worlds']]);
export function validEssUrl(url,league){
 if(typeof url!=='string')return false;
 if(league==='LCP'&&url===origin+'leagues/lcp/')return true;
 const prefix=origin+'events/';
 if(!url.startsWith(prefix)||!url.endsWith('/'))return false;
 const slug=url.slice(prefix.length,-1),event=eventPattern.exec(slug);
 return (!!event&&event[1].toUpperCase()===league)||(international.has(slug)&&international.get(slug)===league);
}
const norm=s=>typeof s==='string'?s.trim().toLowerCase().replace(/\s+/g,' '):'';
const pair=g=>[norm(g.a),norm(g.b)].sort().join('|');
const valid=(g,league,now,elapsed=false)=>{
 const t=Date.parse(g?.startUtc);
 if(!g||g.league!==league||!/^ess:[a-f0-9]{32}$/.test(g.id)||!validEssUrl(g.sourceUrl,league)||!Number.isFinite(t)||(elapsed?(t>now||now-t>7*86400000):t<=now)||g.status!=='scheduled'||g.aScore!==null||g.bScore!==null||g.currentGame!==null||![1,3,5,7].includes(g.bestOf)||!norm(g.a)||!norm(g.b)||norm(g.a)===norm(g.b))return false;
 const local=new Date(t+8*3600000).toISOString();
 return g.date===local.slice(0,10)&&g.time===local.slice(11,16);
};
const calendarDays=g=>{
 const days=new Set();
 for(const d of [g.date,g.sourceDate])if(typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d))days.add(d);
 const t=Date.parse(g.startUtc);
 if(Number.isFinite(t)){
  days.add(new Date(t).toISOString().slice(0,10));
  days.add(new Date(t+8*3600000).toISOString().slice(0,10));
 }
 return days;
};
const overlapsDay=(a,b)=>[...calendarDays(a)].some(d=>calendarDays(b).has(d));
// Primary records remain authoritative on overlapping Taipei/UTC dates.
// Verified supplemental fixtures can fill other dates of the same league.
// Near-identical pair/time conflicts and ambiguous supplemental slots are excluded.
// Failed refresh preserves source facts but does not import them as confirmed upcoming fixtures.
export function withLolSecondary(packet,secondary=lolSecondarySnapshot,now=Date.now()){
 const primary=packet.matches.filter(g=>!g.id.startsWith('ess:')).map(g=>({...g}));
 const supplement=[],coverage={};
 const ids=new Set(),quarantined=new Set(Array.isArray(secondary?.quarantinedFixtureIds)?secondary.quarantinedFixtureIds:[]);
 for(const [league,region] of Object.entries(secondary?.regions||{})){
  if(!validEssUrl(region.sourceUrl,league))continue;
  const own=primary.filter(g=>g.league===league);
  const confirmed=new Set(Array.isArray(region.confirmedSourceUrls)?region.confirmedSourceUrls.filter(u=>validEssUrl(u,league)):[]);
  const rows=['available','partial'].includes(region.state)&&Array.isArray(region.matches)?region.matches.filter(g=>valid(g,league,now)&&(region.state==='available'||confirmed.has(g.sourceUrl))):[];
  const c=coverage[league]={sourceUrl:region.sourceUrl,state:region.state,observedAt:region.observedAt,available:rows.length,matched:0,unmatched:0,added:0};
  const count=new Map(),slots=new Map();
  const slot=g=>pair(g)+'|'+Date.parse(g.startUtc);
  for(const g of rows){count.set(g.id,(count.get(g.id)||0)+1);slots.set(slot(g),(slots.get(slot(g))||0)+1)}
  for(const g of rows){
   if(quarantined.has(g.id)||ids.has(g.id)||count.get(g.id)!==1||slots.get(slot(g))!==1){c.unmatched++;continue}ids.add(g.id);
   const exact=own.filter(p=>p.status==='scheduled'&&pair(p)===pair(g)&&Date.parse(p.startUtc)===Date.parse(g.startUtc)&&p.bestOf===g.bestOf);
   if(exact.length===1){exact[0].secondarySourceUrl=g.sourceUrl;c.matched++;continue}
   if(!own.some(p=>overlapsDay(p,g))&&!own.some(p=>pair(p)===pair(g)&&Math.abs(Date.parse(p.startUtc)-Date.parse(g.startUtc))<86400000)&&!rows.some(p=>p.id!==g.id&&pair(p)===pair(g)&&Math.abs(Date.parse(p.startUtc)-Date.parse(g.startUtc))<86400000)){
    supplement.push({...g,secondaryObservedAt:region.observedAt});c.added++;
   }else c.unmatched++;
  }
 }
 // Use the persisted fixture ledger to keep elapsed, unscored supplemental
 // fixtures visible for seven days, without claiming that play started.
 // A primary source row for the day/pair or quarantined evidence wins.
 const observed=[...primary,...(packet.archivedFinals||[]),...supplement];
 const elapsedRows=[...(Array.isArray(secondary?.fixtureLedger)?secondary.fixtureLedger:[]),...Object.values(secondary?.regions||{}).flatMap(r=>Array.isArray(r.matches)?r.matches:[])].filter(g=>valid(g,g?.league,now,true));
 const elapsedById=new Map(),ambiguous=new Set();
 for(const g of elapsedRows){
  const old=elapsedById.get(g.id);
  if(old&&(old.league!==g.league||pair(old)!==pair(g)||old.startUtc!==g.startUtc||old.bestOf!==g.bestOf||old.sourceUrl!==g.sourceUrl))ambiguous.add(g.id);
  else elapsedById.set(g.id,g);
 }
 for(const g of elapsedById.values()){
  if(quarantined.has(g.id)||ambiguous.has(g.id)||observed.some(p=>p.id===g.id||p.league===g.league&&(overlapsDay(p,g)||pair(p)===pair(g)&&Math.abs(Date.parse(p.startUtc)-Date.parse(g.startUtc))<86400000))||
    [...elapsedById.values()].some(p=>p.id!==g.id&&p.league===g.league&&pair(p)===pair(g)&&Math.abs(Date.parse(p.startUtc)-Date.parse(g.startUtc))<86400000))continue;
  supplement.push({...g,status:'unconfirmed',secondaryObservedAt:secondary.regions?.[g.league]?.observedAt??null,elapsedSupplement:true});
  if(coverage[g.league])coverage[g.league].elapsedPending=(coverage[g.league].elapsedPending??0)+1;
 }
 return {...packet,matches:[...primary,...supplement],secondaryCoverage:coverage,secondaryQuarantinedFixtureIds:[...quarantined]};
}

