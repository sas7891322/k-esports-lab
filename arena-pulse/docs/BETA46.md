# Beta 46 — NBA 免費即時比分測試
- 獨立測試專案；不觸及 KEL、其他網站、會員、訂單或金流。
- BALLDONTLIE NBA Games：https://docs.balldontlie.io/ 。免費方案文件列每分鐘 5 次；僅使用原已核准 GitHub Secret，兩次 GET，至少 30 秒間隔，無重試、無翻頁、無付費端點。
- 供應商條款：https://www.balldontlie.io/terms 。資料依合法取得權限展示，第三方權利仍待確認，台灣時間為日期分組，不保證無延遲。
- 報告只記錄集合統計與取樣時間；不回傳金鑰、原始資料、不更新公開快照、不結算。
- 無賽中場次不是即時同步通過；有變化只證實該兩次取樣有變化，並非 SLA。持續同步與節次時間 UI 留待下一階段。
- 執行記錄：GitHub Actions → Beta 46 - bounded NBA free live probe；手動執行需確認免費方案及零超額費用限制。
