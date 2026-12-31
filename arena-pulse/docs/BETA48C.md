# Beta 48C — 免費 NBA 獨立資料發布及網站唯讀同步
- 公開資料專案：sas7891322/arena-pulse-nba-feed，只含 README 與 nba-scores.json；其餘程式、會員、分析、金流、API 金鑰及正式審核檔保留於原私人專案。資料來源 BALLDONTLIE 條款第 6 節允許分發合法取得的資料；第三方權利保留，僅限 Beta 測試，不主張 NBA 官方身份或商業正式授權。
- 既有每日四次 GitHub Actions 排程（臺灣 06:17、09:17、12:17、15:17）維持一個免費 Games GET、不重試。通過驗證後，使用固定 GitHub Contents API 目標及 SHA 條件更新公開 JSON，無私有 repo push、Vercel deploy hook 或付費服務。每次較舊、缺場、衝突、超過 256 KiB、未授權、429 等停止，保留最後有效版本。
- GitHub fine-grained token 只允許 arena-pulse-nba-feed 一個 repository 的 Contents read/write 和必要 Metadata read，90 天至 2027-03-26。加密存在私人 arena-pulse 的 NBA_FEED_WRITE_TOKEN Secret；不放入任何程式碼、公開內容或 log。既有 BALLDONTLIE_API_KEY 不變。到期前更換或撤銷；到期後發布停止但站點保留舊快照。
- 網站只允許固定公開 JSON 路徑的 GET（不送憑證、不直接呼叫資料商）、5 分鐘最多一次且只在首頁、NBA 賽程／詳情可見時讀取。CSP 其餘來源及 noindex、無表單、正式環境隔離不變。無賽中秒級 SLA；資料擷取與網站讀檔頻率不同，GitHub schedule 可延遲或跳過。
- 自動來源賽果標示待官方核對；只讀顯示而非結算／績效。篩選、日期、詳情及獨立正式審核檔仍保持原有規則。
- GitHub 預算 $0 超額停用沿用，無新增方案、金流、不改 KEL 或其他專案。沒有正式部署；既有測試站僅本次發版。公開資料 repo 不綁 Vercel、不使用 Pages 商務主機；資料檔低頻 Beta 使用，不承諾高流量服務。
- 回退 private commit e1b6833612b8e0afde6053a3525dd6f3842a8046；單獨停用工作流或撤銷 scoped token 可停止公共更新。
