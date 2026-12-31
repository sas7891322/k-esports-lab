// Factual date ranges from Riot's published 2027 season notices, checked 2026-12-27.
// Dates are the dates printed by the organizer, NOT UTC instants or individual fixtures.
// New match records still enter through the licensed automated Trixcity importer.
const sources={
 LCK:'https://lolesports.com/ko-KR/news/2027-lck-rulebook-update-announcement',
 LPL:'https://www.sina.cn/news/detail/5372387487124375.html',
 LEC:'https://lolesports.com/en-GB/lolesports/news/2027-lec-winter-primer',
 CBLOL:'https://lolesports.com/pt-BR/news/copa-cblol',
 LCS:'https://lolesports.com/en-US/news/lcs-2027-split-1-updates',
 LCP:'https://lolesports.com/zh-TW/news/lcp-2027-season-primer',
 PCS:'https://lolesports.com/zh-TW/lolesports/news/road-to-lcp-pcs-2027',
 VCS:'https://lolesports.com/vi-VN/news/gioi-thieu-vcs-2027',
 LJL:'https://lolesports.com/ja-JP/lolesports/news/ljl2027-overview',
 international:'https://lolesports.com/en-US/news/lol-esports-2027-and-beyond'
};
const rows=(league,entries)=>entries.map(([label,from,to=from])=>({league,label,from:'2027-'+from,to:'2027-'+to,source:sources[league]}));
export const officialWindows=Object.freeze([
 ...rows('LEC',[['冬季例行賽（含休賽週）','01-15','02-21'],['冬季季後賽','02-27','03-14']]),
 ...rows('CBLOL',[
 ['盃賽例行賽','01-23','01-24'],['盃賽例行賽','01-30','01-31'],['盃賽例行賽','02-06','02-07'],
 ['季後賽資格戰','02-13','02-14'],['季後賽勝部首週','02-20','02-21'],['敗部淘汰賽','02-27','02-28'],
 ['勝部決賽','03-06'],['敗部準決賽','03-07'],['敗部決賽','03-13'],['總決賽','03-14']]),
 ...rows('LCS',[
 ['Lock-In 第 1 週','01-23','01-24'],['Lock-In 第 2 週','01-30','01-31'],['Lock-In 第 3 週','02-06','02-07'],['Lock-In 第 4 週','02-13','02-14'],
 ['Lock-In 第 5 週','02-20','02-21'],['Lock-In 第 6 週','02-27','02-28'],['Lock-In 第 7 週','03-06','03-07'],['Lock-In 決賽週','03-13','03-14']]),
 ...rows('LCP',[
 ['第一季賽｜地區聯賽與外卡賽','01-11','02-14'],['第一季賽｜LCP','02-19','03-14'],
 ['第二季賽｜地區聯賽與外卡賽','04-12','05-16'],['第二季賽｜LCP','05-28','06-06'],
 ['第三季賽｜地區聯賽與外卡賽','07-26','09-05'],['第三季賽｜LCP','09-17','09-26']]),
 ...rows('VCS',[['春季賽','01-16','02-14'],['夏季賽','04-02','05-16'],['年度決賽階段','07-30','09-05']]),
 ...rows('LJL',[
 ['第一季｜ELITE 海選','01-08','01-10'],['第一季｜RISING 海選','01-15','01-17'],
 ['第一季｜例行賽','01-22','01-24'],['第一季｜例行賽','01-29','01-31'],['第一季｜例行賽','02-05','02-06'],['第一季｜季後賽資格戰','02-07'],['第一季｜季後賽','02-11','02-14'],
 ['第二季｜ELITE 海選','03-20','03-21'],['第二季｜ELITE 海選','03-27','03-28'],['第二季｜RISING 海選','04-03','04-04'],['第二季｜RISING 海選','04-10','04-11'],
 ['第二季｜例行賽','04-16','04-18'],['第二季｜例行賽','04-23','04-25'],['第二季｜例行賽','04-30','05-01'],['第二季｜季後賽資格戰','05-02'],['第二季｜季後賽','05-07','05-09'],['第二季｜季後賽','05-15','05-16'],
 ['第三季｜ELITE 海選','07-03','07-04'],['第三季｜ELITE 海選','07-10','07-11'],['第三季｜RISING 海選','07-17','07-18'],['第三季｜RISING 海選','07-24','07-25'],
 ['第三季｜例行賽','07-31','08-01'],['第三季｜例行賽','08-06','08-08'],['第三季｜例行賽','08-13','08-15'],['第三季｜例行賽','08-20','08-21'],['第三季｜季後賽資格戰','08-22'],['第三季｜季後賽','08-27','08-29'],['第三季｜季後賽','09-04','09-05']])
].sort((a,b)=>a.from.localeCompare(b.from)));
export const regionNotices=Object.freeze({
 LCS:{text:'LCS 開幕活動已公布為 1/23、1/24 洛杉磯時間 12:00（PST），即台灣 1/24、1/25 04:00。這是官方售票活動時間，不代表逐場對戰或個別賽事開賽時間。',source:'https://www.tixr.com/groups/lcs'},
 LCK:{text:'已公布 2027 賽事規章調整；本站尚未取得 LCK Cup 或例行賽的逐場時間及對戰。',source:sources.LCK},
 LPL:{text:'已公布 2027 聯賽盃、春季賽及夏季賽新賽制；本站尚未取得逐場時間及對戰。',source:sources.LPL},
 PCS:{text:'官方公告第一季正賽預計 2027 年 1 月中旬開打，逐場日期及對戰仍待公布。',source:sources.PCS},
 'First Stand':{text:'2027 First Stand：All In 確認於中國舉行；逐場賽程未收錄。',source:sources.international},
 MSI:{text:'2027 季中邀請賽確認於西班牙瓦倫西亞舉行；逐場賽程未收錄。',source:sources.international},
 Worlds:{text:'2027 世界大賽瑞士制階段在日本名古屋、淘汰賽在韓國；逐場賽程未收錄。',source:sources.international}
});
export function calendarFor({league='all',today,period='published',day=''}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(today))return [];
 if(period==='archive'||period==='recent')return [];
 return officialWindows.filter(x=>(league==='all'||x.league===league)&&x.to>=today&&(!day||(x.from<=day&&x.to>=day)));
}
export function leagueCoverage(matches,league,today){
 const own=matches.filter(g=>g.league===league);
 return {future:own.filter(g=>g.status==='scheduled'&&g.date>=today).length,final:own.filter(g=>g.status==='final').length,
 live:own.filter(g=>g.status==='live').length,windows:officialWindows.filter(x=>x.league===league&&x.to>=today).length,notice:regionNotices[league]||null};
}
