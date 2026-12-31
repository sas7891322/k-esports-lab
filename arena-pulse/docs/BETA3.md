# Beta 3 — NBA 免付費同步基礎
版本 0.3.0-beta.3；2026-12-24。只操作獨立 ARENA PULSE。

## 來源及成本
- BALLDONTLIE 官方文件 https://docs.balldontlie.io/ ：Free $0/月、5 requests/min、Games/Teams 基本端點；資料需要 API key。7-day GOAT trial 可能自動轉成付費，禁止啟用。使用 https://app.balldontlie.io/ 建立免費帳號，確認 NBA 方案為 Free 而非 Trial 或 GOAT，不輸入信用卡。
- 官方服務條款 https://www.balldontlie.io/terms 第 6 節允許依法取得資料的商業使用及分發；第 8、9、11 節限定資料品質、延遲及第三方權利，平台不得虛稱官方合作。不使用隊徽、球員照片或第三方圖像，暫用純文字；僅呈現賽事資訊而非博彩資料。不得宣稱保證即時或以此自動正式結算。
- 未申請付費方案、未取得實際免費 key、未呼叫外部 API；未新增 Vercel functions、Cron、資料庫或 CI 用量。既有靜態部署仍依原平台現有用量政策。

## 同步設計
1. scripts/sync-nba.mjs 只在隔離本機手動執行，需由操作者確認 NBA 永久免費層：NBA_FREE_PLAN_CONFIRMED=yes 及安全設定 BALLDONTLIE_API_KEY 環境變數（不貼聊天、原始碼、日誌或前端，不提交任何 .env）。執行 npm run sync:nba -- YYYY-MM-DD。
2. core/nba-client.mjs 僅使用 https://api.balldontlie.io/v1/games；查詢台灣日的相鄰來源日期（三日），完整 cursor 分頁後以 UTC datetime 轉台灣日期篩選。每次上限 4 次請求，間隔 15 秒、逾時 12 秒；本機排他鎖與最後請求後 60 秒冷卻。這不是跨程序或跨產品的全球配額控制：仍需獨立免費帳戶/金鑰或確保其他客戶不併用配額，不以重複執行規避限流。伺服器拒絕重導、401/403/429 停止、不自動重試。
3. 有完整、有效批次後才將正規化快照以原子 rename 寫入本地 public/nba-data.mjs；不自動 commit 或 deploy。失敗時保留舊快照，不假裝成功。隊名與 provider ID 來自賽程自帶隊伍欄位；完整 30 隊名錄與歷史多日儲存留待後續。
4. 網站只讀本地靜態 module，保持 CSP connect-src none。對相同台灣日期，NBA 成功快照替換示範賽事；其他日期或無快照不代表沒比賽。同步時間與 15 分鐘過期標示；進行中標示「快照」，不用即時字眼。其他運動仍是 demo，不與真實 NBA 混淆。
5. 目前 nba-data.mjs = null。測試以虛構 API response 驗證流程，不把測試隊伍當真實資料上線。

## 驗收與後續
- 自動測試涵蓋 23 項（既有 16 新增 7），包含 UTC 跨日、完整分頁、4 次上限、429/401、API key 未配置時不請求、零場次和過期狀態、禁止 demo 混入快照。
- 未實際測量供應商延遲或穩定性；取得真正 Free API key 後以安全路徑做一次只讀同步並對照官方 NBA 賽程，再由使用者核准是否提交公開快照。
- Beta 4：真實 NBA 資料來源驗證、隊名中文化/完整隊伍表、實際同步延遲和額度測試；獨立資料庫/自動同步僅在核實既有免費資源及成本限額後建立。免費帳號沒有核准/憑證前，維持全部示範，不得自行啟用付費試用。
