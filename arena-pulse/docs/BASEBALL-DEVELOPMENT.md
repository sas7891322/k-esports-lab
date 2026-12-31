# 棒球真實賽事資料接入（2026-12-27）
- MLB：BALLDONTLIE MLB Free 文件明列 Teams/Games，每分鐘 5 次，無購買、升級、試用。只執行一次競技脈動原 repo 密鑰的 Games GET，沒有修改 NBA 或其他專案設定、沒有新增排程。失敗／429 不重試，且不在前端使用金鑰。
- GitHub Actions 52101867698 確實回傳 2026 季後賽 41 筆，保留最後 14 天（台灣時間 10/16–10/29）10 場來源完賽比分、局數及逐局得分。尚未與官方獨立核對。前端只讀經嚴格驗證的最小資料封包；不得當作今日同步結果。
- 獨立真實賽程頁：日期、14/30 日區間、聯盟、狀態、歷史資料、主客隊徽與居中比分、局數、逐局得分；來源未提供上下半局不推斷。舊示範仍保留在測試管理入口，主導覽與首頁棒球入口改為真實資料頁，首頁不再顯示虛構棒球賽程。
- 已建立驗證及合併保存規則：按來源 ID 去重，同隊同賽季身份核對，已完賽保留，來源不完整或回退不清除比分，來源更正記錄待確認。此階段尚未部署全天候 MLB Worker 或自動匯入排程。
- CPBL：野球革命 rebas.tw-open-data 的開放歷史資料（ODC-By 1.0）最新來源 v0.1.1-2026 已確認為 2025/03–2026/10，包含兩個 2026 季後小型資料封包；兩個檔案已透過發布端 SHA-256 驗證並成功解析（Actions 52102395293），2026 季後共 10 場，保留最後 14 天 10/13–10/26 的 6 場台灣大賽。以來源隊伍 ID + 中文全名精確對應；由完整逐局得分加總，來源未提供獨立完賽旗標與即時服務，單來源待正式核對。展示頁提供原始發布及 ODC-By 1.0 授權連結。此資料不能當作即時來源。需找到允許使用、具更新保障的免費當季來源，再建立同步。MLB/CPBL 都不接付費試用。未授權隊徽與正式商用資料權利仍待確認。
- 文件：https://mlb.balldontlie.io/；https://www.balldontlie.io/terms；https://github.com/rebas-tw/rebas.tw-open-data/releases


## MLB 獨立自動同步
- BALLDONTLIE MLB 免費 Games 端點；每次查詢固定日期陣列，台灣時間過去 14 天和未來 30 天（兩端加一天來源日期查詢緩衝），支援分頁及完整性標記。今天與前後一天在賽中獨立更新。源端未提供上下半局明確欄位，不由逐局得分、得分事件或經過時間推算。
- Cloudflare Workers Free 的新服務名 arena-pulse-baseball-live；獨立 SQLite Durable Object、每 2 分鐘 cron gate、每日至多 500 次上游 GET、每 2 分鐘至多一次、非賽中每小時近期查詢，完整窗口每 6 小時更新。初始完整窗口可能需要分頁；429 或其他錯誤退避至少一小時，不新增訂閱。既有 NBA/足球 Worker、私有追蹤系統均不改。
- 真實來源完賽按賽事 ID 及台灣日期分別保存；同 ID 後續修訂保留原已完賽比分並記錄差異，拒絕未知隊伍／不完整比分。過去資料不因滾動視窗清除持久化完賽紀錄；指定日期可讀取儲存賽果。前端只讀公開快照，禁止索引、禁止公開 API key，來源空值不等同官方無賽事。
- CPBL：SportStatsAPI 100 次/日，5 次/分鐘免費層限定非商業且最多延遲 15 分鐘；API-SPORTS 免費 100 次/日、有 CPBL 覆蓋但條款不授予資料發布或商業授權。Jbot 只有每日 20 次試用鍵。未確認可用於本平台實際營運前不開通，不從官網繞過限制、不將歷史快照假作即時。保留野球革命歷史資料。
- 來源：https://mlb.balldontlie.io/；https://sportstatsapi.com/coverage/baseball/taiwan/cpbl/；https://api-sports.io/terms；https://api-sports.io/sports/baseball；https://developers.cloudflare.com/durable-objects/platform/pricing/

## 賽季未來賽程與排程備援
- MLB 2027 例行賽與春訓官方已宣布（北美日期 3/24–9/26、春訓自 2/19）；來源連結： https://www.mlb.com/news/mlb-2027-schedule-released 、 https://www.mlb.com/press-release/press-release-mlb-announces-2027-spring-training-schedule 。不由這些公告自行產生個別對戰或未確認開賽時間。
- 新增按月查詢、月封包和來源覆蓋狀態。休賽季自下一賽季 2–11 月分批（優先 3 月）；賽季中只查當月和以後月份，保留原 14/30 日窗口及今日優先順序。每月完整查詢後至少 24 小時再次更新，部分資料 6 小時後重查；上游錯誤維持全服務退避。已收錄月資料不因後續空回應直接丟棄，比分以個別觀測時間合併。公開月 GET 不觸發上游 API；每日至多 500 次以及每 2 分鐘至多一次的原有額度未變。
- Cloudflare Cron 初次發布可能有最多 15 分鐘傳播延遲。部署工作以獨立隨機遮罩密鑰初始化既有棒球 Durable Object，並設定 3 分鐘 watchdog alarm，定時觸發若正常就更新 watchdog；未授權 POST 無法啟動。維持原有 DO 名稱及 migration，不清除資料或修改其他 Worker。 https://developers.cloudflare.com/workers/configuration/cron-triggers/ 、 https://developers.cloudflare.com/durable-objects/api/alarms/
- 棒球卡片：比分加大、局數與開賽時間置中、透明隊徽容器（載入失敗使用隊伍簡稱），不修改原始隊徽素材或擅自宣稱商用授權。月份資料按時間排序，30 場為一頁；來源無資料時明確說明未取得或來源回傳為空，而非宣稱官方休賽。
- CPBL 額外查到政府開放資料 11273，免費、政府開放授權，但公告更新頻率一年一次，無法支援今日即時比分或未來賽程；CSV 內容尚未驗證。暫保留既有 ODC-By 野球革命歷史快照並提供 CPBL 官方賽程外部連結，不採用不明商用授權或以繞過封鎖方式收集的第三方爬蟲。 https://data.gov.tw/en/datasets/11273 。


## 2026-12-28 開幕週公告擴充
- 延續已人工核對的 15 場開幕對戰，補入 MLB 與 CBS 公開賽程雙方一致的 3/26（6 場）、3/27（15 場）、3/28（11 場）美東日期事實，共 47 場開幕週公告。全部以主客隊、來源日期、明示美東時間或 TBD 表達；其中 41 場可轉換台灣日期，另 6 場保持美東日期、時間待公布，不進入台灣日場次統計。公告可能異動、非即時資料，不等於完整賽季。
- 官方及輔助來源：https://www.mlb.com/schedule/2027-03-26 、 https://www.mlb.com/schedule/2027-03-27 、 https://www.mlb.com/schedule/2027-03-28 ；https://www.cbssports.com/mlb/schedule/20270326/ 、 https://www.cbssports.com/mlb/schedule/20270327/ 、 https://www.cbssports.com/mlb/schedule/20270328/ 。僅補有限公開賽程事實，不建立未取得授權的批量抓取器。
- 棒球賽程月檢視、全站日期總覽、30 場分頁及未知時間區塊同步更新；既有 BALLDONTLIE 賽季/月查詢和來源優先權未改。修正總覽月狀態查詢鍵，保留原有免費額度與 Worker 設定，不新增服務。

## 整季瀏覽與資料覆蓋
- 棒球頁新增整季模式，2–11 月既有月封包一次讀取，並行上限 3；模式首次開啟或手動重新讀取才請求 10 個月（不新增自動輪詢、不觸發上游、不改 Worker 或免費額度）。每個月為可點選的導覽入口，來源場次與人工開幕公告、時間待定分開計數。已收錄賽事仍用原分頁；失敗、缺少或舊封包保留已接受資料。來源日期查詢完成不代表官方賽季完整，未回傳逐場資料有明確狀態。
- 既有手機驗收工作一併讀取公開月封包，僅記錄統計與讀取狀態，不輸出密鑰、不新增排程、不直接呼叫 BALLDONTLIE。跨日的原訂開賽已過不顯示為確認未開賽。

## 2026 MLB 整季歷史賽果備援（Retrosheet）
- 來源 https://www.retrosheet.org/gamelogs/index.html 已發布 2026 例行賽 game log ZIP 並明示允許商用與散布（須顯示指定英文聲明）；格式 https://www.retrosheet.org/gamelogs/glfields.txt 及球隊代碼 https://www.retrosheet.org/downloads/csvteams.html 。新增一次性匯入與可手動重跑驗收，僅下載官方列示的 GL2026 ZIP、只衍生日期、主客隊、場次、比分、可核對逐局得分及續賽日期。資料不含開賽時刻，獨立於台灣日期即時比分，避免誤轉跨日及重複計入。發現未識別隊伍、重複、異常或不完整資料則停止發布，保留原檔。
- 2027 Fixture Download 雖有整季下載，但條款 https://fixturedownload.com/terms 限制轉載及商用，未取得書面同意不匯入。Retrosheet 原始排程只到 2026；不能當成 2027 未來賽程。TheSportsDB 免費 API 僅適合開發及測試，未加入正式來源。既有 MLB 同步、CPBL、LoL 排程及獨立服務未修改，不新增付費項目。

- 2026-12-28 首次匯入共 2,429 場，無缺少逐局得分；保留 JSON 作稽核及同內容的靜態 ES module 供頁面載入，兩份資料一致性測試。原站 CSP 不放寬，不需網路 API 請求；再次匯入僅手動觸發。

## CPBL 歷史資料獨立擴充（2026-12-28）
- 查核 v0.1.1-2026：2025、2026 例行賽、季後挑戰賽與台灣大賽六個 ZIP 資產均有 SHA-256，採 ODC-By 1.0 並標明野球革命來源。一次性匯入獨立歷史頁，保留台灣日期、來源列示時間、對戰與逐局加總，平手比分不冒充官方確認完賽，不完整比分列入排除數；不改現有即時來源、最近窗口、排程或金鑰。
- 2027 MLB 季程公告 https://www.mlb.com/news/mlb-2027-schedule-released 的賽季里程碑另列於棒球頁，只作公告，不計為逐場賽程。SportsDataverse 的 DATA-USE.md 明示上游資料仍受供應商條款約束，未取得相應商用及再散布權前不匯入。
