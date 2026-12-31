// Only the evergreen iframe URLs produced by ReadyCheck's public widget controls on 2026-12-27.
// This is display-only: no access to iframe DOM, raw data extraction, or downstream processing.
const origin='https://rdycheck.gg/embed/league-of-legends/league/';
export const readyCheckLeagues=Object.freeze({
 LCP:'lcp',LCK:'lck-champions-korea',LPL:'lpl-china',LEC:'lec',LCS:'lcs',CBLOL:'cblol-brazil',PCS:'pcs',VCS:'vcs',
 Worlds:'world-championship',MSI:'mid-invitational','First Stand':'first-stand'
});
export function readyCheckWidget(league){
 return Object.hasOwn(readyCheckLeagues,league)?origin+readyCheckLeagues[league]:null;
}
export function readyCheckSelection(search){
 const league=new URLSearchParams(search).get('league');return readyCheckWidget(league)?league:'LCP';
}
export function lolLiveHref(league){
 return '/lol-live.html'+(readyCheckWidget(league)?'?'+new URLSearchParams({league}):'');
}
