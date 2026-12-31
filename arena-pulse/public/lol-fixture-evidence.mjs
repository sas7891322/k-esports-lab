// Date, matchup and order independently checked against Riot's Dec 17 Copa CBLOL notice.
// Exact source IDs/pairs/UTC snapshots are from the already imported Trixcity data.
// Only each day's first game has an official fixed time; all other games follow in sequence.
export const CBLOL_SCHEDULE_NOTICE='https://lolesports.com/pt-BR/news/copa-cblol';
const review=[
 ["2027-01-24",[["trix:910013","LOS","FURIA","2027-01-23T16:00:00Z"],["trix:910015","KaBuM! Ilha das Lendas","paiN Gaming","2027-01-23T17:00:00Z"],["trix:910016","Fluxo W7M","Keyd Stars","2027-01-23T18:00:00Z"],["trix:910018","LOUD","paiN Gaming","2027-01-23T19:00:00Z"],["trix:910019","RED Canids","Keyd Stars","2027-01-23T20:00:00Z"]]],
 ["2027-01-25",[["trix:910022","FURIA","LOUD","2027-01-24T16:00:00Z"],["trix:910023","paiN Gaming","Fluxo W7M","2027-01-24T17:00:00Z"],["trix:910025","LOUD","RED Canids","2027-01-24T18:00:00Z"],["trix:910026","Keyd Stars","LOS","2027-01-24T19:00:00Z"],["trix:910027","Fluxo W7M","KaBuM! Ilha das Lendas","2027-01-24T20:00:00Z"]]],
 ["2027-01-31",[["trix:910034","paiN Gaming","Keyd Stars","2027-01-30T16:00:00Z"],["trix:910036","RED Canids","FURIA","2027-01-30T17:00:00Z"],["trix:910037","KaBuM! Ilha das Lendas","LOUD","2027-01-30T18:00:00Z"],["trix:910039","LOS","RED Canids","2027-01-30T19:00:00Z"],["trix:910040","FURIA","Fluxo W7M","2027-01-30T20:00:00Z"]]],
 ["2027-02-01",[["trix:910043","RED Canids","KaBuM! Ilha das Lendas","2027-01-31T16:00:00Z"],["trix:910044","Keyd Stars","FURIA","2027-01-31T17:00:00Z"],["trix:910046","KaBuM! Ilha das Lendas","LOS","2027-01-31T18:00:00Z"],["trix:910047","LOUD","Fluxo W7M","2027-01-31T19:00:00Z"],["trix:910048","LOS","paiN Gaming","2027-01-31T20:00:00Z"]]],
 ["2027-02-07",[["trix:910055","Keyd Stars","LOUD","2027-02-06T16:00:00Z"],["trix:910057","Fluxo W7M","LOS","2027-02-06T17:00:00Z"],["trix:910058","paiN Gaming","RED Canids","2027-02-06T18:00:00Z"],["trix:910060","FURIA","KaBuM! Ilha das Lendas","2027-02-06T19:00:00Z"]]],
 ["2027-02-08",[["trix:910063","RED Canids","Fluxo W7M","2027-02-07T16:00:00Z"],["trix:910064","LOUD","LOS","2027-02-07T17:00:00Z"],["trix:910066","paiN Gaming","FURIA","2027-02-07T18:00:00Z"],["trix:910067","KaBuM! Ilha das Lendas","Keyd Stars","2027-02-07T19:00:00Z"]]]
];
const checked=new Map(review.flatMap(([date,rows])=>rows.map(([id,a,b,startUtc],i)=>[id,Object.freeze({date,a,b,startUtc,slot:i+1,officialTime:i===0?'00:00':null,source:CBLOL_SCHEDULE_NOTICE})])));
export function fixtureEvidence(g){
 const e=checked.get(g?.id);
 if(!e||g.league!=='CBLOL'||g.bestOf!==1||g.date!==e.date||g.startUtc!==e.startUtc)return null;
 if(!((g.a===e.a&&g.b===e.b)||(g.a===e.b&&g.b===e.a)))return null;
 // Validate the source time/date correspondence before applying a checked label.
 const local=new Date(Date.parse(e.startUtc)+8*3600000).toISOString();
 if(local.slice(0,10)!==g.date||local.slice(11,16)!==g.time)return null;
 return e;
}
export function fixtureTimePresentation(g){
 const e=fixtureEvidence(g);
 if(e?.slot>1)return {label:'第 '+e.slot+' 場接續開打',when:'官方僅公布接續順序（台灣日期）',detail:'第 '+e.slot+' 場接續，官方未公布固定時刻',estimate:g.time,source:e.source,slot:e.slot};
 if(e)return {label:e.officialTime,when:e.officialTime+'（台灣，官方核對）',detail:e.officialTime+'（台灣，官方核對）',estimate:null,source:e.source,slot:1};
 return {label:g?.time??'時間未提供',when:g?.time?g.time+'（台灣，來源預定）':'時間未提供',detail:g?.time?g.time+'（台灣，來源預定）':'未提供',estimate:null,source:null,slot:null};
}
