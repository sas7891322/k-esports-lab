// Fail closed. Beta 2 has no production-approved provider.
const registry=[
 {id:'demo',label:'本地虛構示範',sport:'all',access:'local',permission:'demo-only',freshness:'demo',note:'僅供測試，不是真實比賽。'},
 {id:'bdl-nba',label:'BALLDONTLIE',sport:'籃球 · NBA',access:'verified-manual-snapshot',permission:'provider-data-permitted-third-party-rights-pending',freshness:'snapshot',note:'已核對的 NBA 賽程與比分快照，實際日期及數量依目前資料存檔；供應商條款第 6 節允許合法取得的資料展示及商業使用，第三方權利仍待確認；僅測試站、非官方。免費 Games 端點已部署獨立 Worker，賽中約 31 秒取樣，網站每 30 秒讀取；來源延遲或讀取失敗時保留最後有效資料及原公開比分檔。來源比分與官方核對檔分開；賽中及賽後實戰仍須驗收。'},
 {id:'bdl-mlb',label:'BALLDONTLIE／MLB',sport:'棒球 · MLB',access:'disabled',permission:'pending',freshness:'unverified',note:'官方文件列 Games 免費、5 次／分鐘；供應商允許合法資料商用，第三方權利、帳號實際額度及更新頻率仍待確認，未介接。'},
 {id:'retrosheet',label:'Retrosheet',sport:'棒球 · MLB',access:'disabled',permission:'attribution-required',freshness:'historical',note:'歷史資料可商用，須依官方通知顯著標示來源；非即時賽程，尚未匯入。'},
 {id:'cpbl',label:'CPBL 官方來源',sport:'棒球 · CPBL',access:'disabled',permission:'pending',freshness:'unverified',note:'官方賽程可查閱；無已確認的免費商業資料介接授權或更新保證，不自動擷取。'},
 {id:'football-data',label:'football-data.org',sport:'足球 · 五大聯賽',access:'disabled',permission:'pending',freshness:'delayed',note:'免費層涵蓋五大聯賽，每分鐘 10 次，賽程和比分延遲；單應用／單網域及來源標示要求，停用帳號後不得繼續展示其資料。商業及未來移轉權利待確認；未介接。'},
 {id:'openligadb',label:'OpenLigaDB',sport:'足球 · 英超／德甲',access:'display-cache',permission:'odbl-attribution-required',freshness:'delayed',note:'免金鑰 ODbL 1.0 資料授權允許商業展示並要求署名；2026/27 英超 380 場、德甲 306 場的來源賽程已確認，僅低頻中央核對近期／未來資料，另存獨立來源資料與公開 ODbL 下載；社群維護非官方、不供結算。西甲、義甲、法甲無當季來源。'},
 {id:'openfootball',label:'OpenFootball',sport:'足球 · 五大聯賽',access:'disabled',permission:'public-domain-declared-review-pending',freshness:'historical',note:'專案宣稱資料為公有領域，JSON 每日更新但上游非自動每日更新；無即時保證，隊徽與第三方權利另查。已取得 2026/27 五大聯賽固定檔案，固定快照已整合獨立測試站主賽程，非即時、部分欄位待核對；仍禁止正式介接及結算。'},
 {id:'api-football',label:'API-Football',sport:'足球 · 五大聯賽',access:'disabled',permission:'restricted',freshness:'unverified',note:'免費每日 100 次、賽季受限，文件列 15 秒更新但實際延遲不保證；供應商不授予公開發布或商業權利。Beta 48 僅虛構格式測試，未介接。'},
 {id:'grid',label:'Riot × GRID',sport:'英雄聯盟',access:'disabled',permission:'restricted',freshness:'unverified',note:'Open Access 為有條件免費、直播資料延遲約五分鐘；禁止投注用途，賽區覆蓋及公開展示權尚未驗證，未介接。'},
 {id:'pandascore',label:'PandaScore',sport:'英雄聯盟',access:'disabled',permission:'restricted',freshness:'unverified',note:'免費賽程與賽果每小時 1,000 次；非投注用途，原始資料轉載有條件，更新頻率與商業展示授權未確認。'},
 {id:'oracle',label:'Oracle’s Elixir',sport:'英雄聯盟',access:'disabled',permission:'pending',freshness:'historical',note:'免費歷史資料下載，非即時賽程來源；須遵守 Riot 條款，未確認商業展示授權。'}
];
export const sources=Object.freeze(registry.map(Object.freeze));
export function getSource(id){return sources.find(s=>s.id===id)}
export function assertSourceAllowed(id,mode){
 const s=getSource(id);
 if(mode==='demo'&&s?.id==='demo')return s;
 if(mode==='offline-test'&&s?.id==='bdl-nba')return s;
 throw new Error('source not approved for requested mode: '+id);
}
