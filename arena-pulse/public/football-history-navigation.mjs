import {footballRoute,footballLeagues} from './football-core.mjs';
import {boardDate,boardFilters} from './nba-view-core.mjs';
import {taipeiDate} from './contract.mjs';
const tabs=['schedule','analysis','performance'];
export function footballAdminHref(page,date,status='all',league='all',tab='schedule'){
 if(!['review','history','publication'].includes(page))throw Error('INVALID_ADMIN_PAGE');
 footballRoute(date,status,league,tab);
 return '/football-'+page+'.html?'+new URLSearchParams({date,status,league,tab});
}
export function footballAdminContext(search,defaultDate=taipeiDate()){
 const q=new URLSearchParams(search),status=q.get('status'),league=q.get('league'),tab=q.get('tab');
 return {date:boardDate(q.get('date'))??defaultDate,status:boardFilters.includes(status)?status:'all',league:footballLeagues.includes(league)?league:'all',tab:tabs.includes(tab)?tab:'schedule'};
}
export function footballAdminReturn(search,defaultDate){
 const {date,status,league,tab}=footballAdminContext(search,defaultDate);return '/'+footballRoute(date,status,league,tab);
}
export function footballAdminSibling(page,search,defaultDate){
 const {date,status,league,tab}=footballAdminContext(search,defaultDate);return footballAdminHref(page,date,status,league,tab);
}
