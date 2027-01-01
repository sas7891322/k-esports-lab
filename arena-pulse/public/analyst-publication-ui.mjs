import {makeRequest} from './analyst-management-core.mjs';
import {directionText} from './analyst-center-core.mjs';
import {authorDates,matchDay,optionalArticleText} from './analyst-match-groups.mjs';
const $=id=>document.getElementById('publication-'+id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const names={winner:'獨贏',spread:'讓分／受讓',total:'全場大小',team_total:'單隊大小',margin:'淨勝分',series_winner:'系列賽勝負',map_spread:'局數讓分',total_maps:'總局數大小',exact_score:'系列賽正確比分',map_winner:'單局勝負'};
const ruleMarkets={NBA:['winner','spread','total','team_total','margin'],MLB:['winner','spread','total','team_total'],CPBL:['winner','spread','total','team_total'],LoL:['series_winner','map_spread','total_maps','exact_score','map_winner']};
const maxRules=sport=>['MLB','CPBL'].includes(sport)?4:5;
const matchLabel=m=>m.sport==='LoL'?m.home+' vs '+m.away+' · BO'+m.bestOf:m.away+' vs '+m.home;
const localDate=v=>v?new Date(v).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}):'時間未公布';
const taipeiInput=v=>v?new Date(Date.parse(v)+8*3600000).toISOString().slice(0,16):'';
const opt=(value,label)=>{const o=el('option',label);o.value=value;return o;};
function fillSelect(select,items,selected){select.replaceChildren(...items.map(([v,l])=>opt(v,l)));if(items.some(([v])=>v===selected))select.value=selected;}
function field(label,input){const l=el('label',label);l.append(input);return l;}
function select(items,selected){const s=el('select');fillSelect(s,items,selected);return s;}
function numeric(value,step){const n=el('input');n.type='number';n.step=step;n.inputMode='decimal';n.required=true;n.value=value??'';return n;}
export function publicationUI({api,guard,msg,refresh}){
 let data=null,editing=null,articleId=null,preview=null,shown=false,directEnabled=false;
 const paidEnabled=typeof location!=='undefined'&&location.hostname==='k-esports-lab.vercel.app';
 const form=$('form'),rules=$('rules');
 function invalidate(){$('preview').hidden=true;$('confirm').checked=false;$('save').disabled=true;$('publish').disabled=true;$('publish').hidden=true;$('paid').hidden=true;$('paid').disabled=true;$('publish-note').hidden=true;preview=null;}
 function reset(){form.reset();editing=null;articleId=null;rules.replaceChildren();$('add-rule').disabled=false;invalidate();syncDates();count();}
 function clear(){shown=false;directEnabled=false;data=null;$('center').hidden=true;reset();$('stats').replaceChildren();$('author').textContent='';$('notice').textContent='';$('preview-content').replaceChildren();}
 function count(){$('count').textContent=$('body').value.length.toLocaleString('en-US')+' / 12,000';}
 function currentMatch(){return data?.matches.find(m=>m.sport===$('sport').value&&m.id===$('match').value);}
 function syncDates(selected=$('date').value,match=$('match').value){
  const dates=authorDates(data?.matches??[],$('sport').value);
  fillSelect($('date'),[['','選擇日期'],...dates.map(d=>[d,d])],selected);
  if(!$('date').value&&dates.length)$('date').value=dates[0];
  syncMatches(match);
 }
 function syncMatches(selected=$('match').value){
  const sport=$('sport').value,day=$('date').value;
  const items=(data?.matches??[]).filter(m=>m.sport===sport&&(m.startAt?matchDay(m.startAt):m.date)===day);
  fillSelect($('match'),[['','選擇賽事'],...items.map(m=>[m.id,(m.preparationOnly?'草稿 · ':'')+matchLabel(m)+' · '+(m.startAt?localDate(m.startAt):m.date+' · 時間未公布')])],selected);
  $('category-label').hidden=sport!=='NBA';$('nba-rules').hidden=!ruleMarkets[sport];$('football-label').hidden=sport!=='football';$('football').disabled=sport!=='football';$('football').required=sport==='football';
  $('feed').hidden=!data?.sports.includes('NBA');for(const control of rules.querySelectorAll('input,select,button'))control.disabled=!ruleMarkets[sport];
  if(ruleMarkets[sport]&&!rules.childElementCount)addRule();
  matchInfo();
 }
 function matchInfo(){const m=currentMatch(),sport=$('sport').value;
  for(const side of rules.querySelectorAll('select')){const h=[...side.options].find(o=>['home','a'].includes(o.value)),a=[...side.options].find(o=>['away','b'].includes(o.value));if(h&&a){const lol=sport==='LoL';h.textContent=m?m.home+(lol?'（A）':'（主）'):lol?'隊伍 A':'主隊';a.textContent=m?m.away+(lol?'（B）':'（客）'):lol?'隊伍 B':'客隊';}}
  const f=$('football');f.options[1].textContent=m?m.home+' 勝':'主隊勝';f.options[3].textContent=m?m.away+' 勝':'客隊勝';$('quick').disabled=!directEnabled||!m||m.preparationOnly;$('review').disabled=!m;
  const readiness=data?.readiness?.[sport];
  $('match-info').textContent=m?(m.preparationOnly?(m.evidence==='date-only'?'暫定日期 '+m.date+' · 開賽時間未公布；僅能保存草稿。':m.evidence==='announcement-only'?'公告開賽時間 · 尚無正式來源 ID；可保存草稿，不可發布。':(m.sport==='LoL'?'BO'+m.bestOf+' · ':'')+'可保存雲端草稿；公開發布及結算仍待完整來源核對。'):'已核對賽程 · '+m.league+' · '+localDate(m.startAt)):readiness?(sport==='CPBL'?'已收錄 '+readiness.announced+' 場暫定對戰，請選擇日期；確切時間未公布，只可保存草稿。':'目前無選定賽事，請選擇日期及賽事。'):'沒有選定可用賽事；若賽程尚未匯入，請稍後更新。';
  $('plan').disabled=!m?.startAt;if(!m?.startAt)$('plan').value='';
  $('add-rule').disabled=!ruleMarkets[sport]||rules.childElementCount>=maxRules(sport);
 }
 function show(result){data=result;$('center').hidden=false;shown=true;$('author').textContent='公開署名：'+result.authorName+'（'+result.authorId+'）';
  const old=$('sport').value;fillSelect($('sport'),[['','選擇運動'],...Object.entries({NBA:'NBA 籃球',football:'足球',MLB:'棒球 · MLB',CPBL:'棒球 · CPBL',LoL:'英雄聯盟'}).map(([s,l])=>[s,result.sports.includes(s)?l:l+'（尚未開放）'])],old);for(const o of $('sport').options)if(o.value&&!result.sports.includes(o.value))o.disabled=true;if(!result.sports.includes($('sport').value))$('sport').value=result.sports[0]??'';syncDates();
  const stats=$('stats');stats.replaceChildren();
  if(result.stats){for(const [v,l] of [[result.stats.articles,'已證實發布'],[result.stats.decided,'已覆核方向'],[result.stats.rate===null?'—':(100*result.stats.rate).toFixed(1)+'%','長期命中率']]){const c=el('div');c.append(el('strong',String(v)),el('span',l));stats.append(c);}}
  else stats.append(el('p',result.historyState==='partial'?'歷史尚未完整載入；請在公開主頁分頁查看完整績效，不以部分紀錄計算命中率。':'公開績效資料暫不可驗證。','muted'));
  const history=el('a','查看完整公開績效','button secondary');history.href='/analysts.html?analyst='+encodeURIComponent(result.authorId);stats.append(history);
  $('notice').textContent=result.feedState==='unavailable'?'NBA 最新賽程暫時無法取得；可按下方更新賽程重試。':result.feedState==='checked'?'NBA 賽程已自動更新；請選擇日期及賽事，開賽前可發布。':result.matches.length?(directEnabled?'選擇運動、日期及賽事；已核對的可發布，其他可準備雲端草稿。':'自主發布暫不可用，仍可預覽與保存草稿。'):'目前沒有可用的已核對賽事，可補查 NBA 準備用資料。';
 }
 async function load(){show(await api('publication-catalog'));invalidate();}
 function addRule(rule={market:'',side:''}){
  const sport=$('sport').value,limit=maxRules(sport);if(!ruleMarkets[sport]||rules.childElementCount>=limit)return;const card=el('div',undefined,'publication-rule'),market=select([['','選擇盤口'],...ruleMarkets[sport].map(k=>[k,names[k]])],rule.market),fields=el('div',undefined,'publication-grid'),remove=el('button','移除方向','button secondary');remove.type='button';
  const controls={};market.required=true;
  function render(initial={}){fields.replaceChildren();for(const k of Object.keys(controls))delete controls[k];const m=market.value;
   const add=(k,label,control)=>{controls[k]=control;control.required=true;fields.append(field(label,control));};
   if(['winner','spread','team_total','margin'].includes(m))add('side','球隊',select([['','選擇球隊'],['home','主隊'],['away','客隊']],initial.side));
   if(['series_winner','map_spread','map_winner'].includes(m))add('side','隊伍',select([['','選擇隊伍'],['a','隊伍 A'],['b','隊伍 B']],initial.side));
   if(['total','team_total','total_maps'].includes(m))add('direction','大小',select([['','選擇方向'],['over','大'],['under','小']],initial.direction));
   if(['spread','total','team_total','map_spread','total_maps'].includes(m))add('line','盤口數值',numeric(initial.line,'0.5'));
   if(m==='map_winner')add('map','第幾局',numeric(initial.map,'1'));
   if(m==='exact_score'){add('aScore','隊伍 A 局數',numeric(initial.aScore,'1'));add('bScore','隊伍 B 局數',numeric(initial.bScore,'1'));}
   if(m==='margin'){add('min','最低淨勝分',numeric(initial.min,'1'));add('max','最高淨勝分',numeric(initial.max,'1'));}
  }
  render(rule);market.addEventListener('change',()=>{render();matchInfo();invalidate();});remove.addEventListener('click',()=>{card.remove();$('add-rule').disabled=false;invalidate();});
  card.getRule=()=>({market:market.value,...Object.fromEntries(Object.entries(controls).map(([k,c])=>[k,c.type==='number'?(c.value===''?NaN:Number(c.value)):c.value]))});
  card.append(field('盤口類型',market),fields,remove);rules.append(card);$('add-rule').disabled=rules.childElementCount>=limit;matchInfo();invalidate();
 }
 function edit(row){
  if(!shown||row.request.operation!=='article')return false;
  const p=row.request.payload,d=p.draft;reset();editing={id:row.id,version:row.version};articleId=d.id;
  $('sport').value=p.sport;rules.replaceChildren();syncDates(p.matchStartAt?matchDay(p.matchStartAt):d.matchDate,d.matchId);rules.replaceChildren();
  $('title').value=d.title;$('summary').value=d.summary;$('body').value=d.body;$('category').value=d.category??'general';$('football').value=d.direction??'';
  for(const r of d.directions??[])addRule(r);
  $('plan').value=taipeiInput(row.planned_publish_at);count();$('notice').textContent='正在編輯雲端草稿（版本 '+row.version+'）。'+(currentMatch()?'':'原賽事目前不可用；請核對新賽程。');$('center').scrollIntoView({block:'start'});return true;
 }
 $('sport').addEventListener('change',()=>{rules.replaceChildren();$('football').value='';syncDates('','');invalidate();});
 $('date').addEventListener('change',()=>{syncMatches('');invalidate();});
 $('match').addEventListener('change',matchInfo);
 $('add-rule').addEventListener('click',()=>addRule());
 $('reset').addEventListener('click',()=>{reset();$('add-rule').disabled=false;msg('已清空編輯表單；雲端紀錄未刪除。');});
 $('feed').addEventListener('click',()=>guard(async()=>{show(await api('publication-feed'));invalidate();}));
 form.addEventListener('input',()=>{count();invalidate();});form.addEventListener('change',invalidate);
 function buildPreview(){try{
  const m=currentMatch();if(!m)throw Error('請選擇真實賽事。');
  const now=new Date().toISOString();if(m.startAt?m.startAt<=now:m.date<=matchDay(now))throw Error('賽事已開賽，不能補發。');
  articleId??='ap-'+crypto.randomUUID();
  const directions=m.sport==='football'?[{market:'football',direction:$('football').value}]:[...rules.children].map(c=>c.getRule());
  if(!directions.length&&(m.preparationOnly&&m.sport!=='NBA'||!$('body').value.trim()))throw Error('請至少選擇一個分析盤口（NBA 亦可僅填寫文字分析）。');
  const common={id:articleId,matchId:m.id,source:'analysis-center',...optionalArticleText({title:$('title').value,summary:$('summary').value,body:$('body').value,match:m,labels:directions.map(r=>directionText(r,m))})};
  const draft=m.sport==='NBA'?{schemaVersion:1,...common,category:$('category').value,audience:'public',directions}:m.sport==='football'?{...common,direction:$('football').value}:{schemaVersion:1,...common,directions,...(m.sport==='LoL'?{bestOf:m.bestOf}:m.startAt===null?{matchDate:m.date}:{})};
  const request=makeRequest('article',{sport:m.sport,analystId:data.authorId,matchStartAt:m.startAt,preparationOnly:m.preparationOnly,draft},now);
  const plan=$('plan').value?new Date($('plan').value+':00+08:00').toISOString():null;
  if(plan&&(!m.startAt||plan<=now||plan>=m.startAt))throw Error('預定時間必須在現在之後、開賽之前。');
  const content=$('preview-content');content.replaceChildren(el('h3',common.title),el('p',matchLabel(m)+' · '+(m.startAt?localDate(m.startAt):m.date+' · 時間未公布'),'muted'),el('p',common.summary),el('p',common.body,'publication-body-preview'));

  if(directions.length){const ul=el('ul');for(const r of directions)ul.append(el('li',directionText(r,m)));content.append(ul);}
  content.append(el('p',plan?'預定發稿：'+localDate(plan)+'（不會自動發布）':'未設定預定發稿時間','muted'));
  if(m.preparationOnly)content.append(el('p','僅可保存雲端草稿；不會公開發布或進入績效統計。','note'));
  preview={id:editing?.id??null,version:editing?.version??null,request,plannedPublishAt:plan};$('confirm').checked=false;$('save').disabled=true;$('publish').hidden=!directEnabled||m.preparationOnly;$('publish-note').hidden=$('publish').hidden;$('publish').disabled=true;$('paid').hidden=!paidEnabled||!directEnabled||m.preparationOnly;$('paid').disabled=true;return true;
 }catch(err){invalidate();msg(/^[A-Z_]+$/.test(err.message)?'欄位格式不符或含非公開資訊，請檢查標題、摘要、正文與方向。':err.message,true);return false;}}
 form.addEventListener('submit',ev=>{ev.preventDefault();if(!buildPreview())return;$('preview').hidden=false;$('preview').scrollIntoView({block:'start'});});
 $('quick').addEventListener('click',()=>{if(directEnabled&&form.reportValidity()&&buildPreview()&&!preview.request.payload.preparationOnly)guard(publishNow);});
 $('confirm').addEventListener('change',()=>{$('save').disabled=!($('confirm').checked&&preview);$('publish').disabled=!($('confirm').checked&&preview&&directEnabled&&!preview.request.payload.preparationOnly);$('paid').disabled=!($('confirm').checked&&preview&&directEnabled&&paidEnabled&&!preview.request.payload.preparationOnly);});
 $('save').addEventListener('click',()=>guard(async()=>{if(!preview||!$('confirm').checked)return;const result=await api('save',preview);reset();$('add-rule').disabled=false;await refresh();msg('雲端草稿已保存（版本 '+result.row.version+'），尚未發布。');}));
 async function publishNow(){
  if(!preview||!directEnabled||preview.request.payload.preparationOnly)return;
  const candidate=preview;const controls=[...form.querySelectorAll('input,select,textarea,button')];const states=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);$('publish').disabled=true;$('save').disabled=true;
  try{const result=await api('save',candidate);
  editing={id:result.row.id,version:result.row.version};preview={...preview,...editing};
  msg('原稿已保存，正在立即發布。');
  const published=await api('direct-publish',editing);if(!published.published||published.hidden)throw Error('DIRECT_UNCONFIRMED');reset();await refresh();try{await load();}catch{}msg('已公開發布，文章及分析方向已鎖定。');}
  catch(e){await refresh();throw e;}
  finally{controls.forEach((c,i)=>{if(c.isConnected)c.disabled=states[i];});syncMatches();matchInfo();}
 }
 $('publish').addEventListener('click',()=>{if($('confirm').checked)guard(publishNow);});
 $('paid').addEventListener('click',()=>guard(async()=>{if(!paidEnabled||!directEnabled||!preview||!$('confirm').checked||preview.request.payload.preparationOnly)return;const candidate=preview.request;$('paid').disabled=true;try{const result=await api('paid-publish',{request:candidate});if(!result.published)throw Error('DIRECT_UNCONFIRMED');reset();await refresh();msg('已發布付費分析。全文僅對具備權益的會員與作者開放，請至分析聊天室查看。');}finally{if(preview)$('paid').disabled=false;}}));
 return {load,clear,edit,setDirectEnabled(v){directEnabled=!!v;matchInfo();if(!directEnabled){$('publish').hidden=true;$('publish').disabled=true;$('publish-note').hidden=true;}},get shown(){return shown;}};
}

