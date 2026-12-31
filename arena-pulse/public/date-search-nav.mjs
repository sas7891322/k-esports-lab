import {dateCenterHref,validSearchDate} from './date-search-core.mjs';
import {taipeiDate} from './contract.mjs';
export function attachArchiveDateLink(day){
 const heading=document.querySelector('main h1');if(!heading||!day)return;
 const a=document.createElement('a');a.className='season-detail-link';heading.after(a);
 const update=()=>{const date=validSearchDate(day.value)?day.value:taipeiDate();a.href=dateCenterHref(date,'all');a.textContent=day.value?'同日跨運動查詢 ›':'跨運動日期查詢 ›'};
 day.addEventListener('change',update);
 for(const id of ['season','year','month','reset'])document.getElementById(id)?.addEventListener(id==='reset'?'click':'change',update);
 update();return update;
}
