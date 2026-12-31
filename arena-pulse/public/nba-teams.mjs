// Taiwan Traditional Chinese editorial names. This is a reference directory,
// not a provider-verified API snapshot. Abbreviations are NBA team abbreviations.
const rows = [
 ['ATL','Atlanta Hawks','亞特蘭大老鷹'],['BOS','Boston Celtics','波士頓塞爾提克'],
 ['BKN','Brooklyn Nets','布魯克林籃網'],['CHA','Charlotte Hornets','夏洛特黃蜂'],
 ['CHI','Chicago Bulls','芝加哥公牛'],['CLE','Cleveland Cavaliers','克里夫蘭騎士'],
 ['DAL','Dallas Mavericks','達拉斯獨行俠'],['DEN','Denver Nuggets','丹佛金塊'],
 ['DET','Detroit Pistons','底特律活塞'],['GSW','Golden State Warriors','金州勇士'],
 ['HOU','Houston Rockets','休士頓火箭'],['IND','Indiana Pacers','印第安那溜馬'],
 ['LAC','Los Angeles Clippers','洛杉磯快艇'],['LAL','Los Angeles Lakers','洛杉磯湖人'],
 ['MEM','Memphis Grizzlies','曼菲斯灰熊'],['MIA','Miami Heat','邁阿密熱火'],
 ['MIL','Milwaukee Bucks','密爾瓦基公鹿'],['MIN','Minnesota Timberwolves','明尼蘇達灰狼'],
 ['NOP','New Orleans Pelicans','紐奧良鵜鶘'],['NYK','New York Knicks','紐約尼克'],
 ['OKC','Oklahoma City Thunder','奧克拉荷馬雷霆'],['ORL','Orlando Magic','奧蘭多魔術'],
 ['PHI','Philadelphia 76ers','費城76人'],['PHX','Phoenix Suns','鳳凰城太陽'],
 ['POR','Portland Trail Blazers','波特蘭拓荒者'],['SAC','Sacramento Kings','沙加緬度國王'],
 ['SAS','San Antonio Spurs','聖安東尼奧馬刺'],['TOR','Toronto Raptors','多倫多暴龍'],
 ['UTA','Utah Jazz','猶他爵士'],['WAS','Washington Wizards','華盛頓巫師']
];
export const nbaTeams=Object.freeze(rows.map(([abbreviation,english,zhTW])=>Object.freeze({abbreviation,english,zhTW})));
const byName=new Map(nbaTeams.map(t=>[t.english.toLowerCase(),t.zhTW]));
byName.set('la clippers','洛杉磯快艇');
export const nbaTeamName=name=>typeof name==='string'?(byName.get(name.trim().toLowerCase())??name):name;
