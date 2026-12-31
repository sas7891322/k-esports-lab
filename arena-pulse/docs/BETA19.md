# Beta 19 — 棒球專區基礎（2026-12-26 台灣時間）
- MLB、CPBL 共同入口，依聯盟、時間分組；任選聯盟、日期、狀態，詳情返回保留篩選。6 場虛構樣本含同隊雙重賽、完賽、進行中、延賽、暫停與未開賽。
- 棒球契約擴充：regulationInnings、gameNumber、progress（inning / half）、innings（逐局主客得分，null 表示無半局紀錄）、scoreUnit=runs；總分與逐局一致性、來源及賽事狀態防護。資料以台灣日期分組，ID 不依隊名或開賽時間推算。可表達延長賽與和局，不推斷聯盟官方結算規則。
- 逐局得分表可水平滑動；分析、績效入口獨立、不生成文章、不顯示虛構勝率。既有 NBA 快照、分析、結算及 LoL 資料不變。
- 資料庫預案：沿用 matches(source_id,external_id) 主鍵，新增 baseball_game_details 一對一，及 baseball_inning_runs 以 (source_id,external_id,inning) 為主鍵，主客得分非負，null 代表未有半局資料。未新增或執行遠端資料庫遷移；未來需交易內核對總分、版本與官方終態。
## 來源查核（僅公開文件，無 API 呼叫）
| 來源 | 免費與更新 | 授權／決策 |
|---|---|---|
| [BALLDONTLIE MLB API](https://mlb.balldontlie.io/) | Games/Teams/Players 免費，5 次/分鐘；頻率及穩定性無實測；不開 7 天付費轉訂閱試用 | [條款](https://www.balldontlie.io/terms) 2026-12-20 第6節允許合法取得資料商業使用及展示，第11節第三方權利仍須確認。帳號實際資格未驗證，停用。 |
| [MLB 官方](https://www.mlb.com/official-information/terms-of-use) | 官方網站公開瀏覽，未確認商業免費 API | 網站條款限制自動擷取與未授權使用；不自行抓取。 |
| [CPBL 官方賽程](https://stats.cpbl.com.tw/schedule) | 公開查閱，不等同免費資料介接，更新頻率/SLA 未確認 | 未確認自動擷取及商業重發授權，停用。 |
| [Retrosheet](https://www.retrosheet.org/downloads/csvdownloads.html) | 免費歷史資料；[官網](https://www.retrosheet.org/) 最新 2026-12-11 半年度發布，非即時 | 可商用，須依其通知顯著標示來源；無準確性保證，未匯入。 |
## 下一步
Beta 20：MLB 免費 API 離線轉換測試與 CPBL 手動候選資料契約、去重、延期及雙重賽識別、候選審核流程。僅在使用者同意正式免費同步及資料權利確認後啟用真實來源。不變更付費方案、其他專案、金流、會員或既有 NBA Secrets。
