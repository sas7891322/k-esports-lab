# Beta 10 — 分析中心內容交接與發布基礎
2026-12-25（台灣時間）｜獨立 ARENA PULSE 測試站

## 本版內容
- NBA 已核對賽程以穩定的 bdl-nba 賽事 ID 關聯文章；一般賽事與焦點賽事共用相同內容格式。
- 分析中心提供已撰寫內容，網站不搜尋、生成或修改分析方向。
- 私有候選檔在 public 外，以 SHA-256 綁定人工審核版本；不允許同 ID 覆寫，僅允許公開文章。
- 未開賽才能匯入與核准；無實際賽前發布證明的內容不計歷史績效，且開賽後不再顯示在正常文章入口。
- 文章列表、單場賽事關聯、文章詳情與績效入口；手機版使用既有版型。純文字跳脫呈現，不執行文章 HTML。
- 不包含付費會員文章、線上管理後台、資料庫、真正的發布時間自動驗證或自動金流。

## 操作（限授權操作者）
格式：schemaVersion=1、id（小寫英數、底線或連字號）、matchId、source=analysis-center、category=general 或 featured、audience=public、title、summary、body、directions。directions 可為空陣列，或最多五筆既有結算格式（winner、spread、total、team_total、margin）。拒絕額外欄位及無法核對的賽事。
1. 分析中心將公開版 JSON 交給授權操作者，來源檔不可放在 public；不要將草稿或內部情報加入 Git。
2. `npm run article:stage -- /path/to/draft.json`，人工檢閱本機 .analysis-candidate.json，核對 SHA-256。
3. `npm run article:approve -- <sha256>`；此步只產生本機公開候選，不代表網站已發布。不會自動推送 Git。
4. 檢查測試與變更，經同意才部署到獨立測試專案。首篇真實內容前須將 Beta 9/10 空資料驗收測試調整為基於獨立空 fixture 的測試；不可為通過測試而清除真實紀錄。
5. 實際檢查賽前網站文章及部署版本，保存證據後才執行 `npm run article:confirm -- <article-id> <UTC ISO observedAt> <commit SHA 或 dpl ID>`。此時刻必須為實際可查證的賽前時間，不能補造或倒填。此指令只核對證據欄位及時間邏輯，未串接 Vercel 自動驗證；須由操作者交叉核對並再經審核部署。
6. `npm run settle:nba` 只讀結算；本版不持久化真實績效紀錄。

## 驗收
- 59 項離線自動測試；23 場既有 NBA 快照（18 完賽、5 待完賽核對）、0 篇真實公開文章、0 筆可結算分析；命中率為 null。
- 不新增賽事資料 API 請求、排程、付費服務或正式站變更；保留 noindex 與既有 CSP。
- 若賽事開賽時間改變，文章關聯驗證會保守停用，需人工核對，不自動改寫紀錄。
- 下一步：12/26 完賽後再執行 Beta 9.1 比分更新測試；取得獨立分析中心真正核准文章後，再測試首篇賽前發布及結算閉環。
