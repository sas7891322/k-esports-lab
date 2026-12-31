import {analystDirectory} from './analyst-directory-data.mjs';
import {projectDirectory,scopePublic,performance,leaderboard,scopeAvailable,marketLabels,periodLabels,minDecided,minMatches,followKey,parseFollows,toggleFollow} from './analyst-directory-core.mjs?v=public-profile-1';
import {profileOverview,publicPerson} from './analyst-profile-core.mjs';
import {followedPeople,followedPublicRows} from './analyst-following-core.mjs';
import {leagues} from './analyst-center-core.mjs';
const $=id=>document.getElementById(id);
const el=(tag,t,cls)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;if(cls)n.className=cls;return n;};
const opt=(value,t)=>{const o=el('option',t);o.value=value;return o;};
const href=id=>'/analysts.html?analyst='+encodeURIComponent(id);
const anchor=(t,url,cls='text-link')=>{const a=el('a',t,cls);a.href=url;return a;};
const btn=(t,action,cls='button secondary')=>{const b=el('button',t,cls);b.type='button';b.addEventListener('click',action);return b;};
const clock=()=>new Date().toISOString();
const pct=s=>s.rate===null?'—':(s.rate*100).toFixed(1)+'%';
const marketLabel=k=>marketLabels[k]??k;
const sportLabel=s=>s==='all'?'所有運動':leagues[s]??s;
const summary=s=>'命中 '+s.hit+' · 未中 '+s.miss+' · 走盤 '+s.push+' · 待結算 '+s.pending;
function empty(title,desc){const box=el('div',undefined,'empty');box.append(el('strong',title),el('p',desc));return box;}
function metricCard(title,stats,available=true){const d=el('div',undefined,'metric');d.append(el('h3',title),el('strong',available?pct(stats):'—'),el('p',available?'有效 '+stats.decided+' 方向 · '+stats.decidedMatches+' 場':'資料尚未完成核對','muted'),el('p',available?summary(stats):'','muted'));return d;}
export function initDirectory(projection,params,{onChange}){
 let model=projectDirectory(analystDirectory,projection,clock()),id=params.get('analyst'),view=params.get('view'),profile=id!==null,selected=model.people.find(p=>p.id===id&&publicPerson(p))??null;
 const mode=profile?'profile':view==='rank'?'rank':view==='following'?'following':view==='directory'?'directory':'home';
 let follows=[],storageOK=true;
 try{follows=parseFollows(localStorage.getItem(followKey),model.people)}catch{storageOK=false;}
 const rank=$('leaderboard-view'),profilePanel=$('profile-performance');
 $('directory-nav').hidden=false;
 for(const a of $('directory-nav').querySelectorAll('a'))if(a.dataset.mode===(['profile','directory'].includes(mode)?'home':mode))a.setAttribute('aria-current','page');
 $('public-view').hidden=mode==='rank'||mode==='directory'||(profile&&!selected);
 $('sport-tabs').hidden=mode==='rank'||mode==='directory'||profile;
 $('public-metrics-block').hidden=profile||mode==='following';
 $('directory-view').hidden=profile||mode==='rank';$('leaderboard-view').hidden=mode!=='rank';profilePanel.hidden=!profile||!selected;
 $('profile-header').hidden=mode==='rank'||mode==='following'||!profile||!selected;
 if(mode==='following'){
  $('following-controls').hidden=false;
  $('public-articles-heading').textContent='最新發布';
  $('match-scope-clear').href='/analysts.html?view=following';
  $('public-view').after($('directory-view'));
  $('following-author').addEventListener('change',onChange);
 }
 if(mode==='home'){const pub=$('public-view');pub.after($('directory-view'));pub.append($('public-metrics-block'));$('public-metrics-block').classList.add('after-records');}
 if(profile){
  $('page-title').textContent='分析師個人主頁';
  document.title=(selected?.name??'分析師主頁')+'｜ARENA PULSE 競技脈動';
  if(selected){$('profile-jump').addEventListener('click',()=>$('public-view').scrollIntoView({block:'start'}));$('public-articles-heading').textContent='已發布分析';$('publisher-name').textContent=selected.name;$('publisher-description').textContent=selected.bio;$('profile-initials').textContent=selected.initials;$('profile-subtitle').textContent=selected.kind==='editorial'?'競技脈動 · 編輯室':'ARENA PULSE · 公開分析師';$('profile-sports').textContent='分析領域：'+selected.sports.map(sportLabel).join(' · ');$('profile-sports').hidden=false;}
  else{$('directory-view').hidden=false;$('directory-heading').textContent='找不到已審核分析師';$('directory-cards').append(empty('此分析師未建立或資料待核對','請回到分析師名單查閱目前已審核的公開作者。'));}
 }else if(mode==='rank')$('page-title').textContent='分析師排行榜';else if(mode==='following')$('page-title').textContent='我的追蹤';else if(mode==='directory')$('page-title').textContent='分析師名單';
 function changeFollow(person){
  follows=toggleFollow(follows,person.id,model.people);try{localStorage.setItem(followKey,JSON.stringify(follows));storageOK=true}catch{storageOK=false;}
  renderDirectory();renderProfile();renderRank();if(mode==='following')onChange();
 }
 function followButton(p){const active=follows.includes(p.id),b=btn(active?'已追蹤':'＋ 追蹤',()=>changeFollow(p));b.setAttribute('aria-pressed',String(active));b.setAttribute('aria-label',(active?'取消追蹤 ':'追蹤 ')+p.name);if(active)b.classList.add('follow-active');return b;}
 function personCard(p){
  const d=el('article',undefined,'analyst-card'),meta=el('div',undefined,'analyst-card-head'),avatar=el('div',p.initials,'small-avatar'),body=el('div',undefined,'analyst-card-copy'),stats=performance(model.performanceRows??model.rows,{analystId:p.id},clock());
  body.append(anchor(p.name,href(p.id),'analyst-name'),el('p',p.kind==='editorial'?'編輯室 · 不列入個人排行':p.sports.map(sportLabel).join(' · '),'muted'));
  meta.append(avatar,body,followButton(p));d.append(meta,el('p',p.bio,'muted'));
  const foot=el('div',undefined,'analyst-card-foot');foot.append(el('span',scopeAvailable(model,'all')?'累計 '+pct(stats)+' · '+stats.decided+' 有效方向':'累計資料待核對','muted'),anchor('個人主頁 ›',href(p.id)));d.append(foot);return d;
 }
 function renderDirectory(){
  if(profile)return;
  const host=$('directory-cards');host.replaceChildren();
  if(mode==='following'){
   const people=followedPeople(model,follows),select=$('following-author'),old=select.value;
   select.replaceChildren(opt('all','所有已追蹤分析師'),...people.map(p=>opt(p.id,p.name)));
   select.value=people.some(p=>p.id===old)?old:'all';
   $('following-count').textContent=model.valid?'已追蹤 '+people.length+' 位分析師 · 依發文時間排序':'分析師資料待核對';
   $('following-local-note').textContent=storageOK?'追蹤名單只保存在目前瀏覽器，不需登入。':'瀏覽器不允許儲存；追蹤只在目前頁面有效。';
   $('following-author-label').hidden=!people.length;
   $('analysis-filters').hidden=!people.length;
   $('sport-tabs').hidden=!people.length;
   $('directory-view').hidden=!people.length;
  }
  $('directory-heading').textContent=mode==='following'?'已追蹤分析師':'分析師名單';
  $('directory-note').textContent=storageOK?'追蹤只保存在目前瀏覽器，不需要登入。':'此瀏覽器無法儲存追蹤；本次操作僅保留至頁面關閉。';
  if(!model.valid){host.append(empty('分析師歸屬待核對','暫不顯示未經核對的個人績效。'));return;}
  const people=mode==='following'?followedPeople(model,follows):model.people.filter(publicPerson);
  if(people.length)host.append(...people.map(personCard));else host.append(empty('尚未追蹤分析師','從分析師名單選擇想追蹤的作者，這裡就會顯示。'));
  if(['home','directory'].includes(mode)&&model.people.filter(publicPerson).every(p=>p.kind==='editorial'))host.append(el('p','目前僅有編輯室；個人分析師待建立及審核。','muted'));
 }
 function renderRank(){
  if(rank.hidden)return;
  const sport=$('rank-sport').value,market=$('rank-market').value,period=$('rank-period').value,r=leaderboard(model,{sport,market,period},clock()),host=$('rank-rows');
  host.replaceChildren();
  if(!r.available){host.append(empty('此範圍尚無可核對排行','請切換至有正式分析結算的運動；資料異常時暫不產生排名。'));return;}
  if(!r.ranked.length)host.append(empty('尚無符合排名門檻的個人分析師','有效方向至少 '+minDecided+' 筆且至少 '+minMatches+' 場不同賽事後，才列入此範圍的排行榜。'));
  for(const item of r.ranked){
   const {person:p,stats:s}=item,d=el('article',undefined,'ranking-row');
   const label=el('div',undefined,'rank-main');label.append(el('strong','#'+item.rank,'rank-number'),el('div',p.initials,'small-avatar'),anchor(p.name,href(p.id),'analyst-name'));
   const details=el('div',undefined,'rank-detail');details.append(el('strong',pct(s),'rank-rate'),el('p',s.decided+' 有效方向 · '+s.decidedMatches+' 場','muted'),el('p',summary(s),'muted'));d.append(label,details,followButton(p));host.append(d);
  }
  if(r.unranked.length){host.append(el('h3','樣本累積中','rank-subhead'));for(const {person:p,stats:s} of r.unranked){const d=el('div',undefined,'ranking-row');d.append(anchor(p.name,href(p.id),'analyst-name'),el('p',s.decided+'/'+minDecided+' 有效方向 · '+s.decidedMatches+'/'+minMatches+' 場','muted'),followButton(p));host.append(d);}}
 }
 function renderProfile(){
  if(!profile||!selected)return;
  $('profile-follow').replaceChildren(followButton(selected));
  const sport=$('profile-sport').value,market=$('profile-market').value,scope={analystId:id,sport,market},period=$('profile-period').value,available=scopeAvailable(model,sport),now=clock();
  const result=profileOverview(model,{...scope,period},now),overview=$('profile-overview'),recent=$('profile-recent-rows');
  overview.replaceChildren();recent.replaceChildren();
  if(result.available){
   const s=result.stats,lead=el('div',undefined,'profile-rate-card'),count=el('div',undefined,'profile-score-grid');
   const rateTitle=el('span',periodLabels[period]+'命中率','muted');lead.append(rateTitle,el('strong',pct(s),'profile-big-rate'),el('p',s.articles+' 篇正式紀錄 · '+s.decided+' 筆有效方向 · '+s.decidedMatches+' 場不同賽事','muted'));
   if(s.decided===0)lead.append(el('p','等待正式賽果結算','muted'));else if(selected.kind==='person'&&(s.decided<minDecided||s.decidedMatches<minMatches))lead.append(el('p','樣本累積中，未達排行榜門檻','muted'));
   for(const [title,value,cls] of [['命中',s.hit,'hit'],['未中',s.miss,'miss'],['走盤',s.push,'push'],['待結算',s.pending,'pending']]){
    const tile=el('div',undefined,'profile-score '+cls);tile.append(el('span',title,'muted'),el('strong',String(value)));count.append(tile);
   }
   overview.append(lead,count);
   if(result.hiddenArticles)overview.append(el('p','此範圍含 '+result.hiddenArticles+' 篇已下架的正式績效紀錄；不顯示下架內容。','muted profile-hidden-note'));
   if(result.recent.length){
    const list=el('div',undefined,'profile-recent-list'),status={hit:'命中',miss:'未中',push:'走盤'};
    for(const r of result.recent){const item=el('div',undefined,'profile-recent-row');item.append(el('span',r.date,'muted'),el('span',sportLabel(r.sport)+' · '+marketLabel(r.market)),el('span',status[r.state],'tag '+r.state));list.append(item);}
    recent.append(list);
   }else recent.append(el('p','此範圍尚無已結算方向。','muted'));
  }else{
   overview.append(empty('績效資料待核對','完整歷史載入並通過核對之後才會顯示統計；不以零筆或零命中率代替缺少的資料。'));
   recent.append(el('p','績效尚未完整載入。','muted'));
  }
  $('profile-windows').replaceChildren(...Object.entries(periodLabels).map(([period,title])=>metricCard(title,performance(model.performanceRows??model.rows,{...scope,period},now),available)));
  const breakdown=$('profile-breakdown');breakdown.replaceChildren();
  if(!available){breakdown.append(empty('績效暫未開放','尚無此類正式結算或資料待核對。'));return;}

  function section(title,parts){
   const box=el('div',undefined,'breakdown-section'),list=el('div',undefined,'breakdown-list');box.append(el('h3',title));
   for(const [label,s] of parts){const row=el('div',undefined,'breakdown-row');row.append(el('span',label),el('span',s.decided+' 筆','muted'),el('strong',pct(s)));list.append(row);}
   if(!parts.length)list.append(el('p','尚無已發布方向','muted'));box.append(list);return box;
  }
  const sports=(sport==='all'?['NBA','football']:[sport]).map(s=>[sportLabel(s),performance(model.performanceRows??model.rows,{...scope,sport:s,period},clock())]);
  const markets=(market==='all'?Object.keys(marketLabels).filter(m=>m!=='all'):[market]).map(m=>[marketLabel(m),performance(model.performanceRows??model.rows,{...scope,market:m,period},clock())]).filter(([,s])=>s.articles>0);
  breakdown.append(section('運動別',sports),section('方向類別',markets));
 }
 for(const k of ['rank-period','profile-period'])$(k).replaceChildren(...['7','30','all'].map(v=>opt(v,periodLabels[v])));
 $('rank-period').value='30';$('profile-period').value='all';
 for(const k of ['rank-sport','profile-sport'])$(k).replaceChildren(...['all','NBA','football','MLB','CPBL','LoL'].map(v=>opt(v,sportLabel(v))));
 for(const k of ['rank-market','profile-market'])$(k).replaceChildren(...Object.entries(marketLabels).map(([v,t])=>opt(v,t)));
 for(const k of ['rank-period','rank-sport','rank-market'])$(k).addEventListener('change',renderRank);
 for(const k of ['profile-period','profile-sport','profile-market'])$(k).addEventListener('change',()=>{renderProfile();onChange()});
 renderDirectory();renderRank();renderProfile();
 return {
  profile,selected,mode,model,
  update(p){model=projectDirectory(analystDirectory,p,clock());this.model=model;if(profile&&selected){selected=model.people.find(x=>x.id===id&&publicPerson(x))??selected;this.selected=selected;$('publisher-name').textContent=selected.name;document.title=selected.name+'｜ARENA PULSE 競技脈動';}},
  scope(){return profile&&selected?{analystId:id,period:$('profile-period').value,sport:$('profile-sport').value,market:$('profile-market').value}:null;},
  followCount(){return followedPeople(model,follows).length;},
  articleRows(){if(!model.valid)return [];if(mode==='following')return followedPublicRows(model,follows,$('following-author').value);const scope=this.scope();return scope?scopePublic(model.rows,{...scope,includeUpcoming:true},clock()).filter(r=>r.performanceExcluded!==true):model.rows;},
  refresh(){renderDirectory();renderRank();renderProfile();}
 };
}
export function byline(row,model){return model?.people.find(p=>p.id===row.analystId)??null;}


