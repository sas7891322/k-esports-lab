// MLB official team directory and CPBL team standings at TSG Hawks' official site.
// Source URLs verified 2026-12-26; no permission representation.
export const baseballDirectLogoEnabled=true;
const mlb=[
 ['AZ',109,'Arizona Diamondbacks','亞利桑那響尾蛇'],['ATH',133,'Athletics','運動家'],
 ['ATL',144,'Atlanta Braves','亞特蘭大勇士'],['BAL',110,'Baltimore Orioles','巴爾的摩金鶯'],
 ['BOS',111,'Boston Red Sox','波士頓紅襪'],['CHC',112,'Chicago Cubs','芝加哥小熊'],
 ['CWS',145,'Chicago White Sox','芝加哥白襪'],['CIN',113,'Cincinnati Reds','辛辛那提紅人'],
 ['CLE',114,'Cleveland Guardians','克里夫蘭守護者'],['COL',115,'Colorado Rockies','科羅拉多落磯'],
 ['DET',116,'Detroit Tigers','底特律老虎'],['HOU',117,'Houston Astros','休士頓太空人','primary'],
 ['KC',118,'Kansas City Royals','堪薩斯市皇家'],['LAA',108,'Los Angeles Angels','洛杉磯天使'],
 ['LAD',119,'Los Angeles Dodgers','洛杉磯道奇'],['MIA',146,'Miami Marlins','邁阿密馬林魚'],
 ['MIL',158,'Milwaukee Brewers','密爾瓦基釀酒人'],['MIN',142,'Minnesota Twins','明尼蘇達雙城'],
 ['NYM',121,'New York Mets','紐約大都會'],['NYY',147,'New York Yankees','紐約洋基'],
 ['PHI',143,'Philadelphia Phillies','費城費城人'],['PIT',134,'Pittsburgh Pirates','匹茲堡海盜'],
 ['SD',135,'San Diego Padres','聖地牙哥教士'],['SF',137,'San Francisco Giants','舊金山巨人'],
 ['SEA',136,'Seattle Mariners','西雅圖水手','primary'],['STL',138,'St. Louis Cardinals','聖路易紅雀'],
 ['TB',139,'Tampa Bay Rays','坦帕灣光芒'],['TEX',140,'Texas Rangers','德州遊騎兵'],
 ['TOR',141,'Toronto Blue Jays','多倫多藍鳥'],['WSH',120,'Washington Nationals','華盛頓國民']
];
const cpbl=[
 ['ACN','Brothers','CTBC Brothers','中信兄弟','兄弟'],
 ['ADD','Lions','Uni-President 7-ELEVEN Lions','統一7-ELEVEn獅','統一'],
 ['AJL','Monkeys','Rakuten Monkeys','樂天桃猿','樂天'],
 ['AEO','Guardians','Fubon Guardians','富邦悍將','富邦'],
 ['AAA','Dragons','Wei Chuan Dragons','味全龍','味全'],
 ['AKP','Hawks','TSG Hawks','台鋼雄鷹','台鋼']
];
const rows=[
 ...mlb.map(([abbreviation,providerId,english,zhTW,variant='cap'])=>({league:'MLB',teamId:'mlb-team-'+providerId,providerId:String(providerId),abbreviation,english,zhTW,sourceUrl:'https://www.mlbstatic.com/team-logos/team-'+variant+'-on-light/'+providerId+'.svg'})),
 ...cpbl.map(([providerId,file,english,zhTW,abbreviation])=>({league:'CPBL',teamId:'cpbl-team-'+providerId,providerId,abbreviation,english,zhTW,sourceUrl:'https://www.tsghawks.com/wp-content/plugins/th-game-schedule/assets/img/'+file+'.png'}))
];
export const baseballTeamDirectory=Object.freeze(rows.map(Object.freeze));
const byId=new Map(baseballTeamDirectory.map(t=>[t.teamId,t]));
export function baseballDirectoryVisual(teamId){
 const t=byId.get(teamId);if(!t)return {kind:'pending',text:'—',src:null};
 return {kind:baseballDirectLogoEnabled?'direct':'pending',text:t.abbreviation,src:baseballDirectLogoEnabled?t.sourceUrl:null};
}
