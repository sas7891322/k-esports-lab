import {marketNames,sportLabels,groupMatchAuthors} from './analyst-match-groups.mjs';
import {resultStatus} from './analyst-result-status.mjs?v=rc-status-1';
const resultTag=(r,d,observations,now)=>{const x=resultStatus(r,d,observations.get(r.match.id),now);return el('span',d.state?x.label:'','tag '+x.className)};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const link=(text,href)=>{const n=el('a',text,'text-link');n.href=href;return n;};
const fmt=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t));
const fmtPublished=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t));
export function renderMatchGroups(root,groups,{people=[],matchLink=null,compact=false,showPublishedDate=false,observations=new Map(),now=Date.now()}={}){
 let date='',sport='';
 for(const g of groups){
  if(!compact&&g.date!==date){root.append(el('h3',g.date+'（台灣）','analysis-day'));date=g.date;sport='';}
  if(!compact&&g.sport!==sport){root.append(el('h4',sportLabels[g.sport]??g.sport,'analysis-sport'));sport=g.sport;}
  const box=el('section',undefined,'match-analysis-card');
  const header=el('div',undefined,'match-analysis-head'),label=el('div');
  label.append(el('span',g.match.league+' · '+fmt(g.match.startAt),'muted'),el('h3',g.match.away+' vs '+g.match.home));
  if(g.finalScore)label.append(el('p','已核對賽果（客：主） '+g.finalScore[1]+' : '+g.finalScore[0],'muted'));
  header.append(label,el('span',g.articleCount+' 篇','muted'));box.append(header);
  if(matchLink&&!compact)box.append(link('查看賽事 ›',matchLink({sport:g.sport,match:g.match})));
  for(const {market,entries} of g.markets){
   const section=el('div',undefined,'market-group');section.append(el('h4',marketNames[market]));
   for(const {row:r,direction:d} of entries){
    const entry=el('article',undefined,'market-entry'),top=el('div',undefined,'market-entry-top'),person=people.find(p=>p.id===r.analystId),author=person?.name??r.analystId??'競技脈動編輯室';
    top.append(el('strong',d.label,'market-pick'),resultTag(r,d,observations,now));entry.append(top);
    const line=el('div',undefined,'market-author');line.append(link(author,'/analysts.html?analyst='+encodeURIComponent(r.analystId??'editorial-desk')),el('span','發布 '+(showPublishedDate?fmtPublished(r.publishedAt):fmt(r.publishedAt)),'muted'));entry.append(line);
    const selected=r.directions.map(x=>x.label).join('；'),autoTitle=g.match.away+' vs '+g.match.home;
    const title=r.title===autoTitle?'':r.title,summary=r.summary===selected||r.summary===r.body?'':r.summary,body=r.body===selected||r.body==='賽事分析'?'':r.body;
    if(title||summary||body){const details=el('details',undefined,'market-details');details.append(el('summary',title||'閱讀分析內容'));if(summary)details.append(el('p',summary));if(body)details.append(el('p',body,'market-body'));entry.append(details);}
    section.append(entry);
   }
   box.append(section);
  }
  root.append(box);
 }
}

// Compact detail-page access: default closed; expand one author to see all of their picks.
export function renderAuthorCards(root,group,{people=[],expanded=new Set(),observations=new Map(),now=Date.now()}={}){
 const authors=groupMatchAuthors(group);
 for(const a of authors){
  const p=people.find(x=>x.id===a.id),name=p?.name??a.id,card=el('details',undefined,'match-author-card');
  card.dataset.authorId=a.id;card.open=expanded.has(a.id);
  const summary=el('summary',undefined,'match-author-summary');
  const authorLink=link(name,'/analysts.html?analyst='+encodeURIComponent(a.id));authorLink.className='match-author-name';
  summary.append(authorLink,el('span',a.pickCount?a.pickCount+' 個推薦方向':'文字分析','match-author-count'));
  card.append(summary);
  const body=el('div',undefined,'match-author-content');
  for(const {row,picks} of a.articles){
   const selected=row.directions.map(x=>x.label).join('；'),defaultTitle=group.match.away+' vs '+group.match.home;
   if(row.title&&row.title!==defaultTitle)body.append(el('h4',row.title,'match-author-title'));
   for(const {market,direction:d} of picks){
    if(market==='text')continue;
    const pick=el('div',undefined,'match-author-pick');
    pick.append(el('span',marketNames[market],'match-author-market'),el('strong',d.label,'market-pick'),resultTag(row,d,observations,now));body.append(pick);
   }
   if(row.summary&&row.summary!==selected&&row.summary!==row.body)body.append(el('p',row.summary,'market-body'));
   if(row.body&&row.body!==selected&&row.body!=='賽事分析')body.append(el('p',row.body,'market-body'));
   body.append(el('p','發布 '+fmt(row.publishedAt),'muted match-author-time'));
  }
  body.append(link('查看分析師主頁 ›','/analysts.html?analyst='+encodeURIComponent(a.id)));
  card.append(body);root.append(card);
 }
}
