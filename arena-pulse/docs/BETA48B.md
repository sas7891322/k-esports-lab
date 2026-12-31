# Beta 48B — NBA 免費自動取樣與主賽程顯示隔離
- GitHub Actions 每日台灣 06:17、09:17、12:17、15:17 排程（GitHub 可能延後或略過）；每次最多 1 次免費 Games GET、無重試、2 分鐘 job 上限，同既有 NBA 工作流共用 concurrency。查詢昨天、今天、明天的台灣日期。既有 Secret 不外流。
- 2026-12-26 檢查 GitHub Actions 帳號預算 $0、超額使用 blocked；Vercel 既有 Pro 方案 $20 included credit、用量 $2.86、on-demand $0；$10 預算只通知，非硬停止。故自動工作流只產生私人候選紀錄，不寫 GitHub、不觸發 Vercel 部署；不變更共享團隊預算或任何正式專案。
- 來源候選僅在開發者核查 GitHub Actions 紀錄後，以 node scripts/nba-auto.mjs --import <packet.json> 更新 display-only 資料檔並進行正常測試站版本發布。保留官方核對比分、拒絕缺場、身份衝突、狀態回退、比分回退、重複、不完整頁面。正式結算與分析績效只讀原始審核檔。新來源快照各場標明待核對與時間，非即時。
- 尚未啟用無人值守網站發布；不能承諾賽中秒級更新。後續需要不增加付費用量的資料分發通道或僅限此測試專案的可靠零超額保護，才可啟用公開自動更新。無須改正式 KEL 或共用 Vercel 帳號設定。
- 回退：Beta 48A commit 0c7f716aa6c7cdf9845c0827096b548bdccf6f24；可單獨停用本排程。
- 初次真實取樣：GitHub Actions https://github.com/sas7891322/arena-pulse/actions/runs/51954845820 ，collect job 160634733587，2026-12-26T13:32:14.765Z（台灣 21:32:14）。一次 GET；12/25 0 場、12/26 五場比分與審核檔一致、12/27 八場未開賽。匯入顯示檔不改正式審核檔。
