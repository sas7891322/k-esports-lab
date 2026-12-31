import {lolRoute} from './lol-integration-core.mjs';
import {lolRegions} from './lol-core.mjs';
import {boardDate,boardFilters} from './nba-view-core.mjs';
import {taipeiDate} from './contract.mjs';
const tabs=['schedule','analysis','performance'];
export function lolAdminHref(page,date,status='all',region='all',tab='schedule'){
 if(!['review','history'].includes(page)||!tabs.includes(tab))throw Error('INVALID_ADMIN_PAGE');
 lolRoute(date,status,region);
 return '/lol-'+page+'.html?'+new URLSearchParams({date,status,region,tab});
}
export function lolAdminContext(search,defaultDate=taipeiDate()){
 const q=new URLSearchParams(search),status=q.get('status'),region=q.get('region'),tab=q.get('tab');
 return {date:boardDate(q.get('date'))??defaultDate,status:boardFilters.includes(status)?status:'all',region:lolRegions.includes(region)?region:'all',tab:tabs.includes(tab)?tab:'schedule'};
}
export function lolAdminReturn(search,defaultDate){
 if(!search)return '/#lol';const {date,status,region,tab}=lolAdminContext(search,defaultDate);const r=lolRoute(date,status,region);
 return '/'+(tab==='schedule'?r:r.replace('#lol?','#lol-'+tab+'?'));
}
export function lolAdminSibling(page,search,defaultDate){
 if(!['review','history'].includes(page))throw Error('INVALID_ADMIN_PAGE');
 if(!search)return '/lol-'+page+'.html';const {date,status,region,tab}=lolAdminContext(search,defaultDate);return lolAdminHref(page,date,status,region,tab);
}
