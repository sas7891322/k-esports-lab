# ARENA PULSE｜分析師中心開發版

入口：`/analysts.html`，工作區：`/analysts.html?view=workspace`。獨立競技脈動開發分支；本次不合併 main、不調整既有 Worker、服務配額、正式站、私人追蹤、會員或金流。初始顯示名稱採「競技脈動編輯室」，不自動冒用個人品牌／姓名。

- 公開主頁：只匯入原 NBA、足球確有賽前發布證明的公開文章，使用原核准結算帳本；命中率以分析方向計算（命中／命中+未中），走盤、非正式結算、未證明、延期不計入；篩選類別、狀態、標題與隊伍，閱讀文章、查看賽事、複製公開全文。暫未提供個別作者歸屬，既有無作者欄位的內容統稱編輯室。
- 工作區：NBA 五類方向及足球勝／和／負。送審候選使用既有審核賽程快照；另可由使用者手動讀取既有 NBA 公開同步來源，24 小時內來源只允許準備稿，明確標記待核對。準備稿不能跳過原 GitHub 審核賽程驗證；確定未開賽才能輸出。輸入、重新驗證、預覽、確認、複製或下載現有編輯器相容 JSON。可交付 ChatGPT 開發對話或既有 CLI／GitHub 授權操作者，使用既有審核、部署及發布證明流程。此頁不接受密碼、金鑰、私人資料、不寫伺服器、不儲存草稿、不宣稱真實身份驗證或直接發布。
- 賽後：依原 NBA gradeAnalysis／足球 outcome candidate 自動計算可供審查的候選；真正公開績效只讀原核准帳本；更正／延賽／異動需核對，不回填造假。不同運動的統計單位清楚標為分析方向，原單局及歷史賽事不直接充當分析樣本。
- MLB、CPBL、LoL 保留賽程入口，待可靠正式發布及結算資料接軌。未新增付費方案、付費 API、訂閱／金流及定期工作。站內尚未有文章及沒有可送審比賽時顯示空狀態，而非假造測試文章。

## 驗收
`node --test tests/analyst-center.test.mjs`：未證明發布、預結算、正式帳本、走盤、各運動篩選、無效帳本隔離、候選草稿與開始時間防線及空狀態。測試使用虛構比賽，未進入 public 檔或真實帳本。正式整合須在開發預覽分支測試；未經確認不可合併 main。

## NBA 每日公開分析交接
每日原始分析（台灣時間 16:00 後）只提取公開軌，不重做分析，保留當時鎖定的方向與數值。用下列結構輸入工作區，所有欄位都必須存在；不允許額外欄位：
- 根：`schemaVersion:1`、`kind:"arena-pulse-nba-public-daily"`、`audience:"public"`、`date:"YYYY-MM-DD"`（台灣賽事日）、`lockedAt`（真實原分析鎖定的 UTC ISO 8601 時間，須有毫秒與 Z）、`entries`（1–20 場）。
- 每場：`time`（台灣 HH:mm）、`away`、`home`（NBA 官方大寫三字隊碼，例如 GSW、LAL）、`category`（general 或 featured）、`title`、`summary`、`body`、`primary`、`secondary`（依原公開分析；無方向用 null，沒有主要方向時次要亦須 null）。
- 方向欄使用原 article-core 規則：winner {market,side}、spread {market,side,line}、total {market,direction,line}、team_total {market,side,direction,line}、margin {market,side,min,max}；side=home/away，direction=over/under。必須忠實保留原盤口；不補造未提供的盤口、分析文字或時間。
- 批次只在本機記憶體處理，不傳送文字至網路、不儲存於 localStorage，不接受私人欄位。文字敏感詞防線無法證明內容全無私人資訊，送審前必須人工核對原文。讀取同步賽程只使用原有免費來源。
- 台灣日期、分鐘、主客隊代碼及來源 ID 完全相符才建立 deterministic article ID（nba-public-YYYYMMDD-來源 ID）。來源衝突、已開賽、已有文章、未知賽事與已知未開賽場次缺漏時停止；未審核同步資料只能預覽。符合全批條件並人工核對後輸出原有 handoff JSON，可直接交給 `npm run article:batch-stage -- <JSON 路徑>`（依原工具參數執行），再走原 batch-approve、部署及 article:confirm 賽前證明。原分析鎖定時間不是發布時間，匯出也不是發布，不能事後補證。
- 賽後使用原 settlement:stage / settlement:approve 流程，工作區可按台灣日期查詢確有發布證明的每日批次主要和次要方向績效。歷史手動文章不自動歸類；測試樣本不進入資料庫。
- 只有驗證並發布實際文章後才會顯示正式結果。沒有真實完整公開來源時不生成假文章。此階段不修改 NBA 雙軌中心的私人紀錄或既有正式站，不新增 API 或新帳本。

## 分析師主頁、追蹤與長期排行榜
- `/analysts.html`：分析師名單及既有全站公開文章；`/analysts.html?view=rank`：排行榜；`/analysts.html?view=following`：本機追蹤；`/analysts.html?analyst=editorial-desk`：預設編輯室主頁；其他作者使用相同的 analyst 參數。
- 個人公開名冊和文章署名在 `public/analyst-directory-data.mjs`，不更改原 NBA／足球文章或結算 schema。原文章沒有作者歸屬的，一律保留編輯室。編輯室不參與個人排名；不預建虛構分析師。新作者只記公開暱稱、簡短縮寫、簡介及專長運動，不收個資、帳號密碼及財務資料。
- 授權 GitHub 編輯者在開發分支本機使用 `node scripts/analyst-directory-review.mjs review register <request.json>`，先檢查公開資料；再 `node scripts/analyst-directory-review.mjs apply register <request.json> <reviewDigest>`。request 必須正好含 id（小寫英數與連字號）、name、initials、bio、sports（NBA、football、MLB、CPBL、LoL）。不得以測試身份提交公開資料。此為編輯管理流程，不是自助註冊或登入。
- 歸屬設定在原文章審核完成、尚未部署或核對發布證明之前：request 正好含 sport、articleId、analystId，以 `review assign`、`apply assign` 同樣方式核對。必須使用真實核准文章摘要、賽事 ID 和當時時間，同一作者同一賽事最多一篇個人署名文章；禁止重複、事後轉移及已開賽才補署名。若既有資料已經發布，不事後補署名。完成後將文章與名冊一起提交至開發分支，依原流程取得真正賽前發布證明。CLI 不做部署或對外發布；審核摘要綁定原名冊、請求及文章身份，使用實際時間再驗證，資料異動則重新 review。
- 榜單和個人績效皆由原公開文章的已核准結算衍生，不另建結算帳本；按台灣賽事日期（含當日、近 7 天／30 天／累計），運動與方向類別可分開查詢。每日交接的主要、次要方向只套用每日交接 ID 及既有順序；不自動把手動文章列為主要／次要。未來賽事可見於已發布文章但不計入績效期間。
- 榜單只排名當前篩選範圍內至少 30 個命中／未中方向且涵蓋至少 20 場不同賽事的個人分析師。以精確命中率降序、有效方向數降序、有效場次降序，同分同樣本共享名次。此排名不等於獲利能力或未來表現；各方向的難度可能不同。未達門檻列樣本累積中；走盤、待結算與覆核不計分母；來源或作者歸屬異常時停用受影響排行。未有可靠結算來源的運動不虛構績效。
- 追蹤只使用此站預覽網域瀏覽器的獨立 localStorage 鍵 `arena-pulse:analyst-follows:v1`，不讀取私人追蹤中心、不提供同步、帳號登入、追蹤人數或推播；儲存被瀏覽器阻擋時僅本次頁面有效。無新資料庫、API、排程或費用。
- 測試：`node --test tests/analyst-directory.test.mjs tests/analyst-center.test.mjs tests/nba-public-daily.test.mjs`。測試使用虛構作者及比賽，公開名冊與帳本保持空白（編輯室預設存在）。

## 手機管理後台
入口：`/analysts.html?view=manage`。五個分頁：
- 總覽：已審核名冊、公開文章、賽前發布證明、本機待處理請求。
- 分析師：建立與編輯公開資料；作者 ID 與註冊時間不可更改；已有署名文章後鎖定公開名稱，不允許刪除既有署名的專長運動。新個人作者仍需有真實公開資料及授權同意。
- 文章：沿用原 NBA 每日交接、NBA／足球編輯器及賽後統計。新增記事作者選擇、保存交接包、編輯本機草稿；未審核同步賽程僅準備稿。已開賽、已發布、時間異動、重複 ID 或同作者同賽事再署名皆不能跳過審核。
- 審核：本機隊列、複製、下載、匯入、編輯與確認移除。由載入的現有核准資料判斷狀態；手動標記已交接只是本機提示，非審核證明。正式作者歸屬只接受已核准、未發布、未開賽的賽事文章。隊列隔離在預覽網域 `arena-pulse:analyst-management-queue:v1`，最多 40 項／512 KiB，不傳送網路、不使用私人追蹤中心；無跨裝置或跨瀏覽器同步。請只輸入擬公開資料，且下載重要草稿備份。
- 績效：作者、運動、近 7 天／30 天／累計、方向篩選，沿用唯一公開結算來源，沒有正式來源時顯示不可核對。

### 真正的授權審核
此版本是手機編輯及審核交接工作區，不是有伺服器登入的後台。瀏覽器並無寫入權限、不保存密碼、不接受自行設定管理員角色、不建立發布證明。授權 GitHub 編輯者需核對每項請求與原資料，正式寫入仍須原有審核流程，避免為新登入或資料庫增加費用或影響原正式站。
`arena-pulse-analyst-management-request` v1 根物件正好包含 schemaVersion、kind、operation、payload。register、update、assign 使用 `node scripts/analyst-directory-review.mjs review <operation> <交接檔>`，取審核摘要後 `apply <operation> <交接檔> <reviewDigest>`。apply 強制本機 Git 分支為 analyst-center-development；名冊異動或請求異動須重新 review。原始 JSON 格式仍相容。名冊 update 需包含原資料 expected，以免覆寫新版本。
所有交接檔可先執行 `node scripts/analyst-management-review.mjs <交接檔>`，唯讀辨識真正的 ready／preparation／approved／published／conflict／expired 等狀態。article 包含 sport、analystId、matchStartAt、preparationOnly、draft；只在 ready 時取出原格式 draft 給原文章審核工具，作者若非編輯室，另在文章已核准、發布前用 assign 審核。未審核準備稿不可送正式發布，需先核對賽程、重新執行檢查。正式結算仍沿用原 settlement review，不改原帳本或排程。

## 會員中心（連線前預覽）
- 入口 `/analyst-members.html`，與原本手機本機管理工作區共存；沒有公開註冊、測試帳號、前端自行選角色、模擬登入或直接發布。既有名冊、文章及結算仍由 GitHub 的原審核流程處理。
- 會員方案選擇獨立 Neon Free 專案（須先確認帳戶仍為免費方案及配額）。現有 Supabase 已有兩個使用中免費專案，不挪用、不停用。此版不建立雲端專案、不寫入任何現有資料庫，Neon 尚未連接，介面將明確顯示未啟用。
- 新增 Vercel Function `api/analyst-members.mjs`，只允許 `VERCEL_ENV=preview`、`VERCEL_GIT_COMMIT_REF=analyst-center-development`，且經獨立 DB 驗收後才設 `AP_MEMBER_ENABLED=true`。還需同分支環境專屬 `AP_MEMBER_ORIGIN`（精確 HTTPS 預覽來源）、`AP_MEMBER_AUTH_URL`（Neon Auth URL）、`AP_MEMBER_DATA_URL`（Neon Data API /rest/v1 URL）。不變更正式站設定。Auth trusted origin 只允許該預覽來源；停用公開註冊、限制登入請求，禁用 localhost（真正上線前依供應商最新文件確認）。不可把密碼、服務管理憑證、JWT 或 cookie 寫進 repo 或公開頁面。
- Auth 使用 Neon 託管 Better Auth 的 sign-in/email、get-session、sign-out REST 契約；同源 HttpOnly Secure SameSite=Strict cookie 60 分鐘；服務端每次重新查驗 get-session 並取得 Set-Auth-Jwt，Data API 採受驗證會員 JWT 及 RLS，不使用管理員 master key。不載入第三方 script，不把 JWT 或密碼存到 localStorage，不記錄密碼或回傳 provider 內容。需在實際 Neon 專案驗證 cookie 名稱與 JWT 角色契約，若不符維持停用。
- SQL 初始化 `db/analyst-members-neon.sql`：僅在全新的空白 ARENA PULSE DB、確認 Data API 與 auth.user_id() 存在後執行。建立會員綁定、公開草稿、不可由 API 修改的轉移稽核表、RLS、最小欄位授權及狀態轉移 trigger；會員由資料庫管理員建立並綁定已核對公開作者 ID，審核員與作者分離。分析師只能讀取本人的記錄；管理員只可查看已送審／已退回／已覆核項目，不可讀他人的草稿或改正文。只有本人草稿可儲存、送審；退回後須另存新版，提交鎖定；管理員可退回或覆核；覆核後仍須由 GitHub 審核並取得真正賽前發布證明，絕不計入績效。100 項記錄／人、64 KiB／筆、有版本衝突拒絕覆寫，無背景查詢或輪詢。
- 上線前驗收（未進行的雲端步驟）：新建獨立免費 project，啟用 Better Auth 與 Data API；執行 SQL、檢查 DB grants/RLS/trigger、設定禁止未授權註冊、確認來源及登入限流；建立兩個隔離測試作者和一位測試審核員，實測未登入、未開通、直接 API 繞過、跨作者讀寫、偽造 role、權限撤銷、不同裝置同帳號同步、舊版本衝突、賽前限制、審核後不可改正文、登出與資料庫稽核。確認供應商 cookie、JWT、session 撤銷、配額及不收費後才將分支環境啟用；若任一失敗，不啟用。測試帳號不進正式作者名冊。
- 本機測試：`node --test tests/analyst-members.test.mjs tests/analyst-management.test.mjs tests/analyst-directory.test.mjs tests/analyst-center.test.mjs tests/nba-public-daily.test.mjs`。新測試為模擬 provider 的 API/權限/版本/狀態測試，非雲端 DB 驗收。

### 獨立 Neon 雲端驗收準備（2026-12-29）
- 已確認現有 Neon 帳戶為 Free 方案，預備建立一個全新專案 `arena-pulse-analyst-preview`（AWS Singapore）；不共用既有專案、資料表或憑證，不加購、升級或建立 AI Gateway／Functions／Realtime／Storage。建立前需使用者明確確認；尚未建立。
- 新增 `db/analyst-members-neon-readiness.sql`：只在已核對名稱的新專案及啟用 Data API 後執行，使用 read-only transaction 檢查必要 auth function、非特權角色、非預期 public 資料表、三張會員資料表的 RLS、四條限定策略、兩個 trigger 與最小授權。第一次應得到可初始化狀態；執行原初始化 SQL 後再跑一次應得到目錄檢查通過。出現 STOP、SQL 錯誤或非預期結果不得啟用。這只是 schema/ACL 靜態驗收，不能代替真實身分驗證、跨作者 RLS、Data API 及手機同步測試。
- 雲端尚未可驗收，會員功能仍停用；本機後台可繼續運作。不要把供應商 JWT、密碼及連線字串寫進 repo、公開頁面或聊天。


## 帳號與權限管理（獨立 Preview）
- 新頁面 `/analyst-accounts.html` 僅使用既有會員 session。一般審核員不是帳號管理員，只有另外列入 `ap_analyst_account_managers` 且仍啟用的審核員才可使用新增授權、停權、恢復、修改角色與稽核。
- 安裝 `db/analyst-account-management.sql` 僅限隔離的 `arena-pulse-analyst-preview`，以現有資料庫擁有者執行一次（交易式 migration）。不開放新表的直接讀寫，也不授予 Neon Auth schema 取用權給 API role；RPC 以 JWT 身分驗證管理資格，僅對既有 Auth 身分 email 精確配對。新會員預設停權。沒有共用 API 金鑰、密碼、公開註冊或自動寄信。實際登入身分必須透過 Neon Auth 先建立。
- 帳號管理員的授權或撤銷由資料庫擁有者獨立核准，不能在網站提升本人或他人至帳號管理員。首次真實管理員需先建立並確認登入身分，再由擁有者單獨授權；合成驗收帳號不可保留管理權。
- 角色 `admin` 仍是文章審核員，網站上的帳號管理員是附加資格而非 Neon 管理角色。已有文章的作者 ID 與角色不可改；其他身分須先停權才可改角色，修改完再啟用。無法刪除會員或稽核。管理權操作寫入前後狀態與理由，版本衝突拒絕覆寫。
- 管理員能新增既有 Auth 使用者的應用會員身份，但不管理登入憑證、驗證郵件、密碼重設或 Neon Auth 使用者；身份建立仍由服務管理者處理。公開作者資料仍走原交接包及 Git 審核，管理中心不能直接修改已發布資料。


### 站長身份初次密碼設定（僅 Preview）
- Neon Auth 控制台建立登入身份但維持公開註冊關閉；待指定的站長信箱完成 OTP 密碼設定，再由資料庫擁有者確認身份及登入憑證存在，單獨建立啟用會員與帳號管理資格。不得把 QA 帳號當作真實站長。
- `AP_MEMBER_RECOVERY_EMAIL` 是 Preview 指定分支的站長信箱；未設定時入口隱藏、API 禁用。只允許該信箱使用 Neon Auth Email OTP 密碼重設，沒有註冊端點；其他信箱不發送驗證碼，回應不透露身份是否存在。密碼和 OTP 僅經同源 HTTPS 後端轉至 Neon，不存入儲存區、不輸出至日誌或 URL。新密碼最少 12 字元。
- 使用 Neon 預設共享郵件提供者與既有方案，不擴增付費服務。若需其他真實會員的恢復流程，另行核准開通，不能以站長信箱作為通用登入入口。


## 手機文章發布中心（獨立 Preview）
- 會員中心新增結構化文章表單、已核對賽事選擇、NBA 五類方向與足球勝和負、文章預覽、雲端草稿版本與預定發稿時間（台灣時間）。
- 已授權的帳號管理員可使用「競技脈動編輯室」公開署名寫文；不能代表其他分析師、不能自行覆核。未授權審核員仍只有審核能力。
- NBA 免費補查資料僅可準備草稿；待正式賽程核對後重新選擇賽事並保存才可送審。MLB／CPBL／LoL 未具備已核對結算流程，不在此開放。
- 預定發稿時間是計畫，不是自動發布。只有不同審核員通過覆核後，才可複製 Git 交接包，依原有授權審核流程、實際賽前發布證明及賽後覆核計入績效。
- 只在獨立 Neon 專案執行 `db/analyst-publication-center.sql`（既有會員及帳號管理遷移之後），再部署 `analyst-center-development`。不修改正式分支、不新增付費服務、不新增排程。計畫時間由新增 nullable 欄位保存；原有草稿與審核紀錄保留。RLS、版本檢查、審核稽核及禁止自行審核持續生效。

## NBA 每日公開分析自動稿件收件匣（Preview）
- 既有 18:00「競技脈動 NBA 公開交接」任務只讀取已完成的 NBA 公開分析／公開復盤結果。不重新分析；原 16:00 及 15:30 排程不變，不存入私人軌、不寫入正式帳本。
- 僅在已確認為 private 的 sas7891322/arena-pulse，且僅於 analyst-center-development 分支，將驗證完整的新一日公開批次保存為 `server/analyst-daily-inbox.json`（既有 dailyKind JSON 物件，或 null）。不放到 public/，不改 GitHub main、私人追蹤、資料源專案或任何環境設定；不產生新的服務憑證或付費 API。鎖定時間取真實可證實的紀錄時間，絕不是發布證明。每日最多一個有效提交；相同日期及原鎖定內容不覆蓋、不重送。若無資料、來源衝突、權限不明、可能超額費用或分支有衝突，不提交，僅於 ChatGPT 報告，保留原紀錄。
- 登入會員中心的站長收件匣透過同源 API 在伺服器端驗證、比對 NBA 已審核賽程及免費同步來源，出示每場原文與方向。本人確認後「全部匯入」才將可用稿件寫到既有 Neon 雲端草稿表。整批須完全匹配、不可省略其他已知賽事、不可使用已開賽或衝突賽程；未審核賽程只可準備草稿。
- 預覽 token 綁定當時的來源、對戰、狀態及既有稿件；寫入前重新檢查。固定 article ID、同作者同 match 既有稿件跳過，不覆蓋人工編輯、已送審或退回稿件；新增稿件以一個 RLS 保護的 Data API 批次交易寫入，重複 ID 由既有唯一索引阻擋，全批失敗不視為成功。若全部賽程尚未核對，整批新稿設 preparationOnly；日後須核對後編輯並保存，才可提交獨立審核。沒有自動通過審核或公開。
- 前一日網站績效依現有 `dailyPerformance`，只有實際賽前發布證明及獨立覆核的結算紀錄才可計入；ChatGPT 的公開復盤不會直接寫成網站績效。
- 測試：`node --test tests/analyst-daily-inbox.test.mjs`。每天收件純 JSON 通過既有 daily 校驗，未傳送登入或其他機密資訊。

## 手機文章審核與發布管理中心（Preview）
- 會員中心 `/analyst-members.html` 登入後優先顯示新的管理佇列，含待審核、待發布交接、已證實發布及待處理摘要、狀態／運動／文章作者隊伍搜尋；審核中稿件依開賽時間優先，手機可展開完整正文、方向和版本。最多最近 100 筆可見記錄，摘要不是全站歷史總數。原文章編輯、NBA 每日收件匣、帳號管理及進階 JSON 工作區仍保留。
- 既有同源 API 新增 `editorial-queue` (GET) 及 `editorial-handoff` (POST，正好 id/version)，兩者都需有效會員 session，僅允許獨立 Preview 分支。資料仍取自既有 RLS 授權範圍；額外排除他人未送審草稿及非本人分析師稿件，不傳回內部 owner/reviewer ID。無資料庫遷移或背景任務。原 save/submit/review 保持相同獨立審核與資料庫稽核。
- 審核畫面需閱讀公開文章、輸入審核意見並勾確認後操作；通過仍需獨立審核員；原作者不得自審。退回及重新編輯沿用原版本序列。賽程異動、準備稿、逾期、計畫失效或來源錯誤不得通過，仍可退回已送審的有效稿件。
- 只有獨立線上覆核的稿件，重新以伺服器端真實時間、雲端版本、正式已核對賽程、作者署名與既有 Git 文章狀態檢查後可取交接包；衝突、已開賽或已發布不得再次交接。保留原 JSON 格式；此按鈕只重新核對並複製，不寫 Git、不部署、不發布。已核准但待發布證明仍須原有授權 Git 審核／署名／實際賽前發布證明流程。預定時間只是計畫。
- 已發布及已正式結算是唯讀衍生狀態：必須與該稿件的原內容、開賽時間、作者歸屬、官方既有 verified archive/公開發布證明精確相符，且雲端稿件已獨立覆核，才顯示實際核准／發布時間、部署紀錄、賽果及逐方向結算狀態。賽後候選並非已結算，缺證明、假資料、錯誤帳本或異動不採認，不自行記錄新績效。
- 只改 analyst-center-development 的 API、測試、會員中心與文件；不變更正式站、私人追蹤中心、現有 Neon schema、其他服務或排程，不新增付費服務。測試：`node --test tests/analyst-editorial.test.mjs`，使用合成資料、模擬 DOM 和驗證流程；真實站長登入或雲端寫入需另行手機驗收，不在測試中建立假文章。

## 站長發布確認單（獨立 Preview）
- 在手機審核佇列中，獨立審核通過且官方賽程已核對的稿件可由站長選「預覽發布確認單」，閱讀稿件標題、版本、賽事時間、既有發布階段並勾選確認。伺服器再次核對原稿、版本、作者、賽程和 Git 狀態；資料庫以自身時鐘、鎖定版本與啟用中會員權限再次驗證。重試同版本只返回同一張確認單。
- 安裝 `db/analyst-release-confirmation.sql` 僅限既有獨立 `arena-pulse-analyst-preview` DB，由目前擁有者執行。新表不給 API 身分直接讀寫；僅既有帳號管理員可建立，作者只能查看自己的已覆核稿件確認單，審核員可查看已覆核稿件確認單。確認單不能由 API 修改或刪除；無新 Git token、排程、付費服務、公開文章或績效變更。
- 確認單不是發布證明，也不會自動提交 Git。待實際發稿，可將確認單編號交給站務操作員；操作員必須從隔離 Neon 的 SQL editor 以唯讀查詢查核，而非信任聊天中自稱的確認單或外部 JSON。以下查詢中的 UUID 只可替換為實際確認單編號：
```sql
BEGIN READ ONLY;
SELECT i.id, i.request_id, i.request_version, i.confirmed_at, i.request_sha,
       r.request,
       i.request_sha = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(r.request::text,'UTF8')),'hex')
       AND r.version = i.request_version AND r.state = 'accepted'
       AND r.reviewed_by <> r.owner_id
       AND a.active AND v.active AND v.role = 'admin'
       AND m.active AND m.role = 'admin'
       AND EXISTS (SELECT 1 FROM public.ap_analyst_account_managers g WHERE g.user_id=i.confirmed_by)
       AND r.request->>'operation' = 'article'
       AND r.request->'payload'->>'preparationOnly' = 'false'
       AND i.confirmed_at < (r.request->'payload'->>'matchStartAt')::timestamptz
       AND clock_timestamp() < (r.request->'payload'->>'matchStartAt')::timestamptz AS eligible
FROM public.ap_analyst_release_intents i
JOIN public.ap_analyst_requests r ON r.id=i.request_id
JOIN public.ap_analyst_members a ON a.user_id=r.owner_id
JOIN public.ap_analyst_members v ON v.user_id=r.reviewed_by
JOIN public.ap_analyst_members m ON m.user_id=i.confirmed_by
WHERE i.id = '<實際確認單 UUID>'::uuid;
COMMIT;
```
- 只有查到一筆且 eligible 為 true，才在最新 analyst-center-development 以既有 `node scripts/analyst-management-review.mjs <交接檔>` 再次唯讀核對，從 request.payload.draft 轉入原文章審核程序。檢查實際 startAt、署名、原已核准 archive 與部署證明，發生衝突／已開賽／已發布即停止。原有 article stage/approve/confirm 與作者歸屬審核不可省略；僅有實際賽前部署證明才認列發布。正式站及私人中心皆不可寫入。測試 `node --test tests/analyst-release.test.mjs`。

## 分析師自主發布（獨立 Preview）
- 已開通且具有效公開名冊的分析師／站長編輯室可直接發表已核對賽程的本人稿件。手機文章預覽勾確認後「立即發布」，無須他人覆核、Git 寫入或另製確認單；原 profile 更新及歷史審核保留。準備稿、過期或已異動賽程不可發布，退回稿先修訂。發文前選填的預定時間仍僅計畫，不新增排程。
- 新 DB 遷移 `db/analyst-direct-publication.sql` 限既有獨立 `arena-pulse-analyst-preview`，新增不可由瀏覽器 JWT 直接寫入的正式公開表、下架稽核表、發稿後阻止修改原稿的 trigger。四個 SECURITY DEFINER RPC 僅賦予無資料表權限的 `ap_direct_gateway`；初始 NOLOGIN。由 DB 管理員為該角色配置隨機登入秘密；僅在 Vercel analyst-center-development Preview 設定敏感 `AP_DIRECT_DATABASE_URL`。不可配置資料庫 owner、其他專案、Production、Development 或共用憑證；不必啟用匿名註冊或 Git token。透過官方 Neon Serverless Driver（固定版本、參數化 SQL）接入。
- 服務端先經既有 Neon Auth session 與 active membership 驗證，對本人原稿及目前 Git 已核對賽程執行自動核對；資料庫重新檢查本人權限、精確鎖定版本、原稿摘要、賽前時點，按作者/運動/賽事唯一，重試同一稿回傳同一發布編號。下架僅站長可操作、理由必填、公開內容不再傳出；不可刪除原文或改時間。公開查詢不帶 owner、登入、草稿、審核員、下架理由等資料。
- `/analysts.html` 既有公開總覽及主頁加入公開 DB 記錄，僅在 Preview 專屬功能啟用時載入，保留既有 Git 歷史、結算及名冊。新稿之真實發布證明為 DB 交易時間（非虛構 Git/部署 proof）。自主發布文章依下述已核對賽果自動計算；原有 Git 獨立覆核結算帳本維持不變。公開／管理列表最多最近 200 篇並提示限制；所有原始稿件仍保留在 DB，歷史分頁另行補強。
- 新支援僅 NBA／五大足球已核實賽程。未核對免費 NBA 來源仍只能保存草稿；分析師首次公開名冊開通仍依原本權限管理。無新增付費 API、註冊、排程、服務管理憑證或正式分支修改。
- `node --test tests/analyst-direct.test.mjs` 為本機合成驗證，並非真實手機發文或真實雲端結算。

### 自主發布上線與回復驗收
- 狀態核對：專用角色允許登入，但不具 SUPERUSER、CREATEDB、CREATEROLE、BYPASSRLS 或 INHERIT，無任何角色成員資格、schema CREATE 或應用資料表讀寫權；只允許四個自主發布 SECURITY DEFINER RPC，兩張新表 RLS 皆開啟。不得使用 `neondb_owner` 或放寬任何舊表／函式權限來排除連線問題。
- Vercel 的 `AP_DIRECT_DATABASE_URL` 必須為不可揭露的 Secret，唯一選定環境為 Preview 的 `analyst-center-development` 分支。設定後須建立同分支的新 Preview deployment；禁止 Promote to Production、將值加入全部 Preview 或修改其他專案。密鑰不可放入 Git、文件、日誌或前端。
- 新部署 Ready 後以未登入訪客開啟測試站 `/analysts.html`。公開 API 成功時頁面會標記「含自主發布」，而非「自主發布資料暫不可用」；零筆正常，不能為驗收憑空新增真實賽事文章。登入及發稿仍需由已授權帳號與已核對且未開賽的真實稿件驗收，勿以合成文章冒充績效。
- 若連線異常，保留過往 Git 公開內容，關閉新發布路徑；僅檢查 Preview Secret 的分支篩選、部署版本與 SQL 角色權限，不複製憑證到其他環境。若需撤回接入，先由管理員撤回專用角色的登入及秘密，再移除僅此分支的 Secret 並重新部署 Preview；既有資料及其他站台不改動。


## 自主發布文章：自動賽後績效（獨立 Preview，唯讀推導）
- 新模組 `public/analyst-direct-settlement.mjs` 使用不可修改的 DB 發稿時間、原方向及賽事快照，僅比對既有已核對的賽果檔。NBA 支援獨贏、讓分、大小、單隊大小、淨勝分；足球支援全場勝／和／負。走盤不列入命中率分母。足球僅採官方引用已核對之全場比分，NBA 僅使用既有已審核 archive（不採即時顯示用自動快照）。
- 賽程、主客隊、日期、來源、開賽時間必須一致；未完賽、賽程異動、取消／延期、資料缺失、來源衝突、未核實或未來的比分一律待結算／待覆核。依已核對 archive 修訂重新計算，保留來源及賽果 revision；不修改原文、發文時間、原有 Git 帳本或 Neon schema，不新增背景工作或付費 API。此為可重算的唯讀績效投影，不冒充已完成獨立永久結算／修訂帳本。
- 已下架稿件不在公開 feed，不會進入自動績效。合成驗收使用保留的 `qa-` 或 `ap-qa-` 公開作者 ID，不可借用真實分析師或編輯室署名；即使短暫公開，該測試稿也不計入文章數、有效方向或排行榜，且驗收後立即下架與停權。
- 公開總覽、個人主頁、排行榜及會員文章發布中心共享同一自動績效投影。若自主發布 feed 不完整、驗證失敗或超過既有 200 篇上限，暫停顯示累計績效與排行；稿件列表與已核對未開賽草稿功能仍可用。真正無上限的歷史分頁與持久結算修訂稽核尚待完成。
- 測試 `node --test tests/*analyst*.test.mjs`，使用合成資料；不建立或啟用真實 Neon 帳號、不寫任何真實成績。正式手機登入及自主發稿須在獨立測試資料庫管理端恢復後另行驗收。

## 長期績效帳本與歷史分頁（2026-12-29，獨立 Preview）
- 上一節的 200 筆唯讀推導限制由新歷史路徑取代；既有 feed 只作降級顯示，資料不完整時不顯示正式累計。每頁 100 筆、固定查詢時間及精確 UTC 游標；公開介面每次最多讀 5 頁，尚有資料可繼續載入。個人主頁、總覽、排行榜使用完整歷史，會員發稿目錄只讀第一頁，若還有下一頁就暫不顯示累計值。
- 獨立 Neon 遷移 `db/analyst-direct-history.sql` 增設 RLS 帳本；專用 gateway 僅新增兩個限定 RPC，仍無直接 table grant。發布與賽果證明分開，保存不可覆寫的序號與更正版本；相同結算不重複寫入，明確衝突需再次核對。真實文章下架保留績效但不公開文字；所有 QA 作者排除計績。
- 站長登入會員中心手動按「核對並保存結算」，伺服器以已核對來源計算，DB 再獨立驗算；有下一頁可續按。公開 GET 只讀，不自動寫入；無新增排程、付費 API 或服務。NBA 與五大足球規則仍依可信結果；MLB、CPBL、LoL 未完成賽果結算，不顯示臆造績效。
- 離線合成測試 `node --test tests/*analyst*.test.mjs`，包括 100+1 分頁、下架保留、測試排除、更正、重複及未授權攔截。獨立 Neon 已驗證 table RLS、gateway 直接讀寫均禁止、限定 RPC 允許、authenticated/anonymous 不可執行、帳本與歷史均為 0；沒有啟用合成帳號或寫入實際成績。真實登入自主發稿、已完賽非空帳本驗收另行紀錄。

## 免費賽果來源穩定性與自動結算（2026-12-30，僅獨立 Preview）
- 保留既有每 30 分鐘專用排程及機器驗證，不增加新排程、不修改記分板或原正式站。來源健康分開記錄，單一來源逾時或資料無效不阻塞其他項目；缺少證據時維持原已核實紀錄，不將即時比分推定為完賽。
- NBA：原 BDL 保存檔／NBA 官方雙來源驗證仍可用；新增快速 Worker 與保存檔核對，同供應商兩路備援（不同於兩家獨立供應商）預設停用，須取得站長同意及設定 Preview 環境變數 AP_NBA_SAME_PROVIDER_CONSENSUS=true。比分、球隊、開賽時間或官方狀態衝突即暫緩。
- 足球：OpenFootball 與 OpenLigaDB（或站長自願設定的免費 football-data.org AP_FOOTBALL_DATA_TOKEN）至少兩家允許使用的來源一致，並維持原已核對 kickoff、主客、聯賽。SportScore 僅顯示，可攔截衝突，不列為正面證據。不購買服務、不擴充 API 額度；未設定 token 不發出該服務請求。尚非所有聯賽都有兩家可用來源。
- MLB：獨立檢查既有免費 Worker、保存檔及日期封存的一致性；CPBL：保留可重現授權歷史資料、檢查 Rebas 最新發布與同 tag 檔案修訂；LoL：檢查 Trixcity 與逐局已核對歷史證明。這三項目前僅來源健康監控，既有分析師自主發布與績效 schema 尚未支援其結算，禁止寫入推測性績效。
- 首先在獨立 Neon 套用 db/analyst-football-verified-source.sql（二階段驗證已支援的新證據、保留原 RLS 與限定 RPC），然後才能部署分支。永久帳本記錄證據種類、比賽與比分及修訂來源；更正衝突保留原紀錄待覆核。離線測試含來源衝突、停擺、來源授權與重複結算攔截。

- 2026-12-30 站長已同意 NBA 同供應商兩路備援，僅 VERCEL_ENV=preview 且 VERCEL_GIT_COMMIT_REF=analyst-center-development 啟用，AP_NBA_SAME_PROVIDER_CONSENSUS=false 可暫停。首頁賽中篩選保留上一筆賽中但逾時的紀錄，清楚區分來源賽中與上次賽中待更新，不修改來源比分、時鐘或結算狀態。
