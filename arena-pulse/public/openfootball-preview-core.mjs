// Read-only source and approved display revision. No settlement or provider writes.
import {openFootballPreview} from './openfootball-preview-data.mjs';
import {footballTeamDirectory,footballDirectoryVisual} from './football-direct-logo-sources.mjs';
import {validateDate} from './contract.mjs';
import {applyOfficialReview,reviewSummary} from './openfootball-review-core.mjs';
import {officialChecks} from './openfootball-official-review.mjs';
import {beta48Batch,beta48ItalyBatch} from './openfootball-beta48-batch.mjs';
import {beta42Batch} from './openfootball-beta42-batch.mjs';
import {beta40Batch} from './openfootball-reviewed-batch.mjs';
import {activateOfficialRevision} from './openfootball-revision-core.mjs';
const clubs=new Map(footballTeamDirectory.map(t=>[t.teamId,t]));
export const previewMeta=Object.freeze({source:openFootballPreview.source,season:openFootballPreview.season,upstreamCommit:openFootballPreview.upstreamCommit,observedDate:openFootballPreview.observedDate,summaries:openFootballPreview.summaries,settlementAllowed:false});
export const previewEvents=Object.freeze(openFootballPreview.rows.map(([id,league,round,sourceDate,sourceTime,date,time,homeId,awayId,ft,ht,status])=>{
 const home=clubs.get(homeId),away=clubs.get(awayId);
 if(!home||!away||home.league!==league||away.league!==league)throw Error('INVALID_PREVIEW_BINDING');
 return Object.freeze({id,league,round,sourceDate,sourceTime,date,time,displayDate:date??sourceDate,home,away,ft,ht,status,provisional:true,settlementAllowed:false});
}));
export const beta38ReviewedEvents=applyOfficialReview(previewEvents,officialChecks);
export const beta38ReviewSummary=reviewSummary(beta38ReviewedEvents);
export const beta40Review=activateOfficialRevision(previewEvents,officialChecks,beta40Batch,{sourceCommit:previewMeta.upstreamCommit,revision:'beta38-r1'},'beta40-r1');
export const beta42Review=activateOfficialRevision(previewEvents,beta40Review.checks,beta42Batch,{sourceCommit:previewMeta.upstreamCommit,revision:beta40Review.version},'beta42-r1');
export const beta48Review=activateOfficialRevision(previewEvents,beta42Review.checks,beta48Batch,{sourceCommit:previewMeta.upstreamCommit,revision:beta42Review.version},'beta48-r1');
export const activeReview=activateOfficialRevision(previewEvents,beta48Review.checks,beta48ItalyBatch,{sourceCommit:previewMeta.upstreamCommit,revision:beta48Review.version},'beta48-r2');
export const reviewedPreviewEvents=activeReview.reviewed;
export const officialReviewSummary=activeReview.summary;
export const previewVisual=id=>footballDirectoryVisual(id);
export const shiftPreviewDate=(date,days)=>{validateDate(date);const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)};
export function selectPreview({league='all',from=previewMeta.observedDate,days=14,status='all',reviewed=false,revision='active'}={}){
 validateDate(from);
 if(!['active','beta38','beta40','beta42'].includes(revision)||!['all',...previewMeta.summaries.map(s=>s.league)].includes(league)||![1,7,14,31].includes(days)||!['all','source-result','result-missing','time-unverified','date-only'].includes(status))throw Error('INVALID_PREVIEW_FILTER');
 const until=shiftPreviewDate(from,days);
 return (reviewed?(revision==='beta38'?beta38ReviewedEvents:revision==='beta40'?beta40Review.reviewed:revision==='beta42'?beta42Review.reviewed:reviewedPreviewEvents):previewEvents).filter(m=>m.displayDate>=from&&m.displayDate<until&&(league==='all'||m.league===league)&&(status==='all'||(status==='date-only'?m.date===null:m.status===status))).sort((a,b)=>a.displayDate.localeCompare(b.displayDate)||(a.time??'99:99').localeCompare(b.time??'99:99')||a.league.localeCompare(b.league)||a.id.localeCompare(b.id));
}
