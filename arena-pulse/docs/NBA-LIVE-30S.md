# NBA 快速比分（30 秒目標）｜隔離開發與啟用流程

僅限 ARENA PULSE 獨立測試專案。ESPN 未找到允許此公開／商業用途的免費資料授權，故不介接；仍為單一 BALLDONTLIE 資料來源、雙分發路徑（Cloudflare 快速比分、既有 GitHub 資料備援）。不得動到私人追蹤中心、其他專案、正式環境或金流。

## 設計與費用邊界
- Worker 使用一個固定命名 SQLite Durable Object。Cron 每五分鐘只協助啟動遺失的 alarm，訪客讀取不會觸發任何提供商請求。賽前十分鐘、進行中及異常比賽期間每至少 31 秒取樣（滾動一分鐘最多二次）；離峰五分鐘。瀏覽器每 30 秒讀一次，90 秒以上的快速來源視為待更新。
- 每次僅一個既有免費 Games API 請求，UTC 每日上限 2,800；持久化預留額度，限制重試；429 退避五分鐘，401/403 退避 30 分鐘，其他錯誤退避一分鐘，保留最後有效快照。公開 GET 僅有兩個固定路徑及獨立測試站 CORS，不公開金鑰或 raw API 回應。比賽時間只取來源欄位，不產生倒數。供應商延遲、alarm 排程延遲、快照未變均可能發生，不承諾 30 秒內實際比分改變。
- GitHub 每次既有定時作業最多 3 次 API 請求，與 Worker 的最多 2 次/滾動分鐘共用既有免費 5 次/分鐘限額。啟用前確認無其他共享 API key 的請求者；啟用後不並行啟動既有手動 smoke/audit、其他手動資料匯入或額外 GitHub dispatch（若需操作先暫停 Worker）。若超限仍會退避，不升級、不重試轟炸。既有 GitHub 定時備援和歷史／未來匯入不變。
- 官方 Cloudflare Workers Free SQLite DO 具每日 100,000 次請求及 13,000 GB-s 等限制（共享帳戶配額）。超過免費配額會拒絕操作。Worker 與 DO 也受流量配額限制；不升級付費、不新增付款方式。先在後台親自確認帳戶確為 Workers Free，並查看現有用量。不能以程式設定取代實際帳戶方案；若是 Paid 或需要付費，保持停用。
- 參考：https://developers.cloudflare.com/durable-objects/platform/pricing/ 、https://developers.cloudflare.com/durable-objects/api/alarms/ 、https://developers.cloudflare.com/workers/configuration/secrets/ 、https://docs.balldontlie.io/ 。

## 啟用程序與回退
- workers/nba-live/wrangler.toml 預設 NBA_FREE_PLAN_CONFIRMED=no；尚未驗收部署時，前端的 URL 應維持 null。原排程不改。不可使用架構測試資料作真實比分。
- Cloudflare 部署使用獨立 worker 名稱 arena-pulse-nba-live，不綁任何正式網域。從本 repo 私有開發分支使用 Wrangler 部署（wrangler deploy --config workers/nba-live/wrangler.toml）；此設定部署後仍停用，僅 SQLite DO 與有限 cron。僅授權此 repo，不應公開 repo 或上傳其他私人專案。
- 建立 Worker 後，經使用者授權，僅使用競技脈動 GitHub Actions 既有 BALLDONTLIE_API_KEY secret，透過手動工作流程的 Wrangler secret put 標準輸入直接存入指定 Worker 的加密 Secret。不得讀出、複製至對話、URL、普通變數、commit、環境檔、建置紀錄或網頁，不撤銷正在使用的金鑰。部署使用短期、帳戶範圍限定的 Cloudflare Workers Scripts Write token。
- 確認帳戶是 Free、共用 API 配額安全後，將 Worker 的 NBA_FREE_PLAN_CONFIRMED 改成 yes。測試實際 endpoint，確認 noindex、只回傳正規化 JSON、前後至少兩次實際觀測、429 退避與操作時鐘。通過後才在 public/nba-live-config.mjs 填入真實 workers.dev 固定網址並隨 vercel.json 新增完全相符的 connect-src 路徑；同步調整安全測試，禁止萬用字元或直接 API 網址。跑完 npm test、部署獨立測試站、手機及電腦實戰驗收後才回報啟用。新鮮快速來源優先，讀取失敗時原公開資料檔仍五分鐘最多一次；陳舊備援不得覆蓋較新的有效資料。
- 回退：設 Worker NBA_FREE_PLAN_CONFIRMED=no，網頁 URL=null，移除新增的 CSP 路徑。原 GitHub 流程不需任何修改。

## 驗收
- 本機 Node fixtures 僅驗證預留額度、單一物件、30 秒頁面輪詢、31 秒最低間隔、回退、過期、限流、比分回退隔離、固定路徑及憑證邊界。
- 2026-12-27（台灣）：Cloudflare Workers Free 方案及無新增付款方式已核對；GitHub Actions #51984477564 已成功部署獨立 Worker，#51985463631 已成功設定加密 Secret 及啟用取樣。後台確認 Secret 類型與 NBA_FREE_PLAN_CONFIRMED=yes。網址：https://arena-pulse-nba-live.sas7891322.workers.dev/nba-scores.json 。438 項本機自動化測試通過，僅為程式驗收。真實取樣、賽中節次／時鐘、完賽及手機／電腦實際顯示須另外紀錄，不得將 fixtures 視為實戰。

- 第一筆真實 Worker 快照：台灣時間 2026-12-27 01:55:21（UTC 2026-12-26T17:55:21.048Z）；12/26 5 場完賽、12/27 8 場待開賽、12/28 12 場待開賽；來源為實際 Worker 公開 JSON，非 fixtures。
- 第二筆真實 Worker 快照：台灣時間 01:55:52（UTC 2026-12-26T17:55:52.044Z），兩次觀測相隔 30.996 秒，三天各場數及狀態一致。確認賽前定時取樣有效，尚未開賽；比分／節次／時鐘變動與本日完賽仍需以真實賽事補驗。
- 獨立 Vercel 測試站可進入連線驗收：使用上述真實 endpoint 與固定 CSP，保留既有公開比分及賽季資料備援；不是正式上線，也不是 NBA 全功能完成。

## 比賽時間相容性與來源診斷
- 三條既有資料路徑共用時鐘解析器。僅接受有效且符合節次上限的來源時鐘；中場、缺值、無效格式均不得模擬倒數。秒數小數及 ISO 時長是相容性解析測試，不代表實戰資料來源已提供該格式。
- 新增固定唯讀 /nba-clock-status.json，隨同現有快速比分快照原子保存各種時鐘格式與缺值分類統計，供實戰定位。只回傳彙總，不回傳原始 API 資料或憑證；不額外向提供商發送請求。
- 441 項本機測試通過。實際進行中比賽是否有來源時鐘、前端時間是否同步，仍須以部署後真實資料驗收。既有歷史和未來賽程更新頻率與費用邊界不變。
- 02:28:56 實戰確認新版診斷與比分同一取樣時間；巫師對拓荒者 25:18，第 1 節，有 1 場進行中且 invalidFormat=1。來源提供非空、未受支援的型態或格式，而不是單純缺少欄位；不可因此假定其包含可用的剩餘秒數。新增相符節次的明確時鐘格式相容性（日期、民用時間、錯誤節次不接受），以及固定、不可還原原始字串的格式分類統計。442 項本機測試通過。資料源的實際可用時鐘仍待新增診斷驗收。
