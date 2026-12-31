# Beta 48：足球五大聯賽免費即時比分可行性
查核日 2026-12-26（台灣）
- OpenFootball：既有固定快照、來源更新候選及人工審核不變；非即時。原始專案 https://github.com/openfootball/football.json 。
- football-data.org：五大免費覆蓋、免費 10 次/分鐘但延遲比分；即時方案 €12/月，不啟用。https://www.football-data.org/pricing 、https://www.football-data.org/coverage 、https://www.football-data.org/about 。來源標示、停用後資料限制及商業使用待核對。
- API-Football：100 次/日、免費季別限縮，文件稱 fixtures 15 秒更新但不保證時效；當季覆蓋仍未驗證。供應商不授予公開發布及商業權利。https://www.api-football.com/pricing 、https://www.api-football.com/documentation_v3 、https://www.api-football.com/terms 。僅使用自造結構測試，不開帳、不擷取、不發布。
- BALLDONTLIE：五大新版 Matches 皆不在免費層，英超 v1 舊版雖列免費 Games 但已棄用，不能作為五大可持續策略。https://epl.balldontlie.io/ 、https://laliga.balldontlie.io/ 、https://bundesliga.balldontlie.io/ 、https://seriea.balldontlie.io/ 、https://ligue1.balldontlie.io/ 、https://eplv1.balldontlie.io/ 。https://www.balldontlie.io/terms 允許合法取得資料之使用但不代表取得第三方權利。NBA 金鑰不用於足球。
- Sportmonks：免費方案頁列固定丹麥及蘇格蘭及兩輪替頂級聯賽、180次/小時；FAQ 仍只列固定兩聯賽。五大無固定涵蓋。https://www.sportmonks.com/football-api/free-plan/ 、https://www.sportmonks.com/faq/ 。
- TheSportsDB：兩分鐘 Livescores 需付費支持者方案；不啟用。https://www.thesportsdb.com/api.php 。
- 結論：未確認任何同時符合五大聯賽、當季、免費、商業公開發布、即時的候選。先保留已核對快照。不能將文件的刷新頻率當成實際觀測或 SLA。
- 試算：每日 100 次、預留 10 次；單一跨聯賽每分鐘一次僅 90 分鐘，兩分鐘一次 180 分鐘，全天每分鐘 1440 次不可行；不自動排程。
- 離線格式支援五大、狀態與時間、候選 ID 綁定必須人工核對同季聯盟主客及完全一致核對過的 kickoff；比分更正／時間倒退一律待審核；所有候選禁止發布、結算。未啟用新服務或新金鑰。
