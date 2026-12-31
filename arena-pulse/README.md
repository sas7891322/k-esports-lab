# ARENA PULSE｜競技脈動
V1.2 開發基準 / Beta 48A (0.48.1-beta.48a)

獨立測試專案，非正式服務。NBA、足球、MLB 使用既有免費同步服務及已收錄歷史資料；CPBL 為已公告賽程與授權歷史資料，LoL 為來源發布快照、歷史與獨立 ReadyCheck 元件。公開資料非官方完整、即時或正式結算保證。分析師會員與績效帳本僅限獨立 Preview 的隔離配置；一般會員與付款尚未開放。禁止索引。收尾基線及上線前必要條件見 [RELEASE-READINESS](docs/RELEASE-READINESS.md)。
- `npm test` 執行零依賴測試。
- `npm run dev` 本機預覽 http://localhost:8000。
- Vercel 靜態部署 public/；不得綁定 KEL 正式網域或正式環境變數。
- 詳見 docs/BLUEPRINT.md、docs/DATA_AND_MIGRATION.md。

- Beta 2 資料核心：docs/BETA2.md；資料庫方案 db/001_test_schema.sql 未執行。

- Beta 3：NBA 手動同步及靜態快照，詳見 docs/BETA3.md。Beta 4 已使用 GitHub 加密 Secrets 手動驗證；Beta 5 只呈現既有資料，不新增 API 請求。見 docs/BETA5.md。

- Beta 6：多日期快照存檔、獨立候選檔與審核流程，見 docs/BETA6.md。仍只有既有已核對真實快照；無自動排程或新 API 請求。

- Beta 7：新增台灣日期 2026-12-23 三場真實完賽資料，保留 12/24 十五場。詳見 docs/BETA7.md；仍無自動排程。

- Beta 8：台灣 12/26 五場真實未開賽資料、狀態更新保護及免費請求守門；詳見 docs/BETA8.md。

- Beta 9：賽後結算基礎與績效空狀態；npm run settle:nba 只讀驗收，詳見 docs/BETA9.md。

- Beta 10：獨立分析中心文章匯入、人工核准、公開內容及賽前發布證據基礎；詳見 docs/BETA10.md。

- Beta 11：本機草稿編輯工作區 /editor.html，詳見 docs/BETA11.md。

- Beta 12：批次分析交接 /handoff.html、人工整批核准及只讀發布結算報告；詳見 docs/BETA12.md。

- Beta 13：本機審核結算保存及分類績效；詳見 docs/BETA13.md。

- Beta 14：NBA 專區日期導航、異常狀態、手機版優化及整合驗收；詳見 docs/BETA14.md。

- Beta 15：LoL 職業賽區、BO1/3/5 系列賽驗證、虛構試作與免費來源授權查核；詳見 docs/BETA15.md。

- Beta 16：LoL 本機候選匯入與審核 /lol-review.html，僅虛構測試；詳見 docs/BETA16.md。

- Beta 17：LoL 本機版本管理、審核、回退及比分修正 /lol-history.html；詳見 docs/BETA17.md。

- Beta 18：LoL 階段整合驗收，賽程／分析／績效導航、同分頁待審核資料交接；詳見 docs/BETA18.md。

- Beta 19：MLB／CPBL 共用逐局得分、賽況及分析績效入口；僅虛構測試，見 docs/BETA19.md。

- Beta 20：棒球離線資料轉換與本機候選審核 /baseball-review.html；僅虛構測試，詳見 docs/BETA20.md。

- Beta 21：棒球本機版本審核、比分修正、回退、備份與還原 /baseball-history.html；詳見 docs/BETA21.md。

- Beta 22：棒球同分頁候選交接、完整版本重驗與三頁管理導航；詳見 docs/BETA22.md。

- Beta 23：足球五大聯賽共同賽程、比分與狀態，來源查核；詳見 docs/BETA23.md。

- Beta 24：足球離線候選匯入、去重與人工審核 /football-review.html；詳見 docs/BETA24.md。

- Beta 25：足球本機版本管理、人工比分修正、回退及備份 /football-history.html；詳見 docs/BETA25.md。

- Beta 26：足球同分頁交接、完整版本鏈重驗及三頁導航整合；詳見 docs/BETA26.md。

- Beta 27：共用會員、訂閱權益及角色權限虛構示範 /account.html、/admin.html；詳見 docs/BETA27.md。

- Beta 28：虛構會員及訂閱管理、權益變更待審核模型 /members.html；詳見 docs/BETA28.md。

- Beta 29：權益本機獨立執行、版本及回退、對應會員中心；詳見 docs/BETA29.md。

- Beta 30：統一管理、唯讀本機稽核及整合備份預演 /operations.html；詳見 docs/BETA30.md。

- Beta 31：RC 前驗收與導航修正，詳見 docs/BETA31.md；已有 Playwright/Chromium 時可執行 npm run verify:rc-browser（不需新服務）。

- Beta 32：LoL 與棒球完整歷史交接驗證及衝突防護；詳見 docs/BETA32.md。

- Beta 33：LoL 還原二次確認、三專區協作寫入鎖及待交接提示；詳見 docs/BETA33.md。

- Beta 34A：隊伍統一圖像槽與 NBA 30 隊識別目錄，官方隊徽仍待使用權確認；見 docs/BETA34A.md。

- Beta 34C：依使用者指定直接引用 NBA 30 隊官方來源圖像，授權未確認；保留文字後備及獨立回退開關。

- Beta 34D：MLB 30 隊與 CPBL 6 隊官方來源目錄，與虛構賽程隔離。
- Beta 34E：2026/27 五大足球聯賽 96 隊官方官網來源隊徽目錄，與虛構賽程隔離。
- Beta 34F：LoL 官方 2026 六個一級聯賽名錄及亞太地區已查核戰隊，77 個唯一隊徽；獨立標記 2027 LCP 第一賽季已公告資格。
- Beta 35：四大專區 239 個唯一球隊的共用身份層、來源審核配對、統一比分卡與圖片載入失敗後備；新資料來源仍停用。可用既有 Playwright/Chromium 執行 npm run verify:team-ui（離線模擬圖片，不新增依賴）。

- Beta 36：免費真實賽程預檢、來源限制、手機驗收工作流程；候選一律停用。見 docs/BETA36.md。

- Beta 37：OpenFootball 2026/27 五大聯賽固定版本資料候選測試，獨立預覽，不進入主賽程及結算。見 docs/BETA37.md。

- Beta 38：官方抽查 15 場，9 場校正，固定來源無變更；隔離校正層、只讀更新差異審核。見 docs/BETA38.md。

- Beta 39：足球主賽程接入 OpenFootball 校正後固定快照，96 隊既有官方來源隊徽；欄位抽查、待確認日期及比分分開標示，唯讀、不結算。見 docs/BETA39.md。

- Beta 40：新增 24 場官方欄位核對、補 20 場比分及 19 場缺漏時間；受控審核版切換、最新來源免費只讀測試（最多 7 請求）。見 docs/BETA40.md。

- Beta 41：每日免費來源候選檢查、比分差異分類、官方核對賽後事實展示，無自動發布或金流。見 docs/BETA41.md。

- Beta 42：20 場官方比分校正；足球文章發布證明、賽果審核與績效基礎（不含金流）。見 docs/BETA42.md。

- Beta 43：足球分析發布工作區、角色示範、賽果候選及賽前發布證明準備，待審核匯出。見 docs/BETA43.md。

- Beta 44：足球批次文章交接、實際部署驗證閘門、批次賽後審核與整合驗收，見 docs/BETA44.md。

- Beta 45：統一分析發布中心、跨運動原生交接、未核驗來源閘門、各運動獨立績效及資料狀態。見 docs/BETA45.md。

- Beta 46：NBA 免費 Games 端點雙次唯讀取樣及賽中變化檢核；尚未啟用持續即時同步。見 docs/BETA46.md。

- Beta 47：賽中候選顯示、節次／中場／延長賽／完賽狀態及延遲保護；仍未啟用持續真實同步。見 docs/BETA47.md。

- Beta 48：足球免費比分來源研究及五大聯賽虛構格式測試；未確認可免費公開發布的即時來源，保留 OpenFootball 快照。見 docs/BETA48.md。

- Beta 48A：12/26 NBA 五場官方核對比分更新主賽程；保留人工審核、無持續自動同步。見 docs/BETA48A.md。

## Beta 48B
NBA 免費定時取樣與顯示隔離，見 [BETA48B](docs/BETA48B.md)；不啟用定時部署。

## Beta 48C
NBA 公開資料檔自動分發與可見頁面唯讀同步，詳見 [BETA48C](docs/BETA48C.md)。

## Beta 48D
NBA 賽中觀測證據與免費取樣時段優化；見 [BETA48D](docs/BETA48D.md)。
