# ARENA PULSE｜競技脈動 V1.2 產品開發藍圖
2026-12-24（台灣時間）｜Beta 1

## 範圍與原則
獨立的綜合運動與電競賽程、比分、資訊、分析發布平台。首頁四入口：籃球 NBA；棒球 MLB + CPBL；足球英、西、德、義、法五大聯賽；LoL PC 職業賽區及國際職業賽事。LoL 賽區按當季正式賽制映射，Beta 1 的賽區字串是展示分類，並非已校正的正式名單。Dota 2、CS2 不建立入口、資料介接或 UI。所有時間以 Asia/Taipei 顯示，資料統一使用 UTC 儲存。
網站只發布獨立分析中心審核稿件，不生成分析、不加入付費 AI API。無新付費服務、無正式金流金鑰、無正式資料庫連線、無扣款、禁止測試站索引；現有 KEL、RIFT SIGNAL、WRGuide 與 NBA 私人中心保持不變。
品牌暫定名，不代表取得商標權。商業發布前需完成 TIPO 近似商標查詢、必要時專業審查，不先購買網域。

## 資訊架構
- / 首頁：四大入口、依日期與聯賽分組的跨運動賽程入口、資料狀態。
- /basketball、/baseball、/football、/lol：預設全部所屬聯盟，聯盟篩選可選而非必須；日曆、狀態與比分卡。Beta 1 採 hash 導航，後續切換實際可索引路由。
- /match/:id：比分、比賽狀態與時間、分節/局/系列小分、主要統計、已核准分析。
- /analysis、/analysis/:slug：依運動、聯盟、日期分類；版本及發布時間、權限。
- /performance：全站與各類運動、分析類型、時段與樣本數。勝、敗、走水、作廢、未結算分開，不把未結算納入勝率；勝率=勝/(勝+敗)，無樣本顯示未有資料。
- /account、/account/orders、/account/subscriptions：登入、個人權益、付款歷史；Beta 6 前不開啟。
- /admin：資料來源健康、人工匯入、文章審稿發布、結算稽核、RBAC 管理、操作紀錄。
- /about、/privacy、/terms、/sources：服務說明、隱私條款、授權標示及申訴流程。
手機：底層資訊架構固定，橫滑運動導覽、日期/狀態容易點選、桌面多欄比分卡；不以長文遮住比分，詳細統計在賽事頁；空白時顯示無資料而非假比分。
運動差異：NBA 分節與加時；棒球局數/延賽；足球正規、補時、延長、點球分開；LoL BO 系列和單局比分。統一狀態機 scheduled/live/final/postponed/cancelled/unknown；詳細狀態由 sports-specific metadata 管理。

## 品牌設計
底色 #101822，文字 #F2F6FA，螢光青綠 #B8F55B；籃球橙、棒球綠、足球藍、LoL 紫色識別。原創 AP 字標與幾何脈動圖型，非既有球隊、聯盟圖示。比賽資訊重於裝飾。手機首屏能切換專區與日期；桌面較寬密度。另規劃分享卡、favicon、正式字標及尺寸規範；均待品牌查核後定稿。

## 技術與資料流
Beta 1：零外部依賴靜態網站、原生 JS 模組、JSON 型資料模型、Node 測試。
後續：保留前端獨立層；Vercel server-side API + PostgreSQL（可評估現有 Neon 帳號的隔離測試庫；不開新付費方案）。API 金鑰只在 server，前端只讀正規化資料。來源 adapter -> 原始/最小必要紀錄（需授權）-> 正規化與去重 -> 賽事快取 -> 前端讀取；失敗退避、限制刷新、標示最後成功同步時間及延遲。來源需先過授權閘門，必要時人工授權資料匯入；不爬未授權站點。利用單一批次取多場賽事，不由每位訪客觸發 API。
建議目標（非供應商保證）：賽程每 6 小時；有已授權比分且供應端支持時每 1–3 分鐘；完賽後 5–15 分鐘再次核對，再隔日核對。遇 429、故障、配額耗盡，停止短間隔刷新而保留舊資料並標示過期；不虛構新分數。先記錄 7 天實測配額、可用率與延遲再定頻率。無賽日低頻/停止。跨來源更新不得直接覆蓋已人工確認的結算。

## PostgreSQL 概念資料表（未執行）
- sports(id, slug UNIQUE, title); leagues(id, sport_id FK, slug, season, active), unique(sport_id,slug,season)
- teams(id, sport_id, display_name); league_teams(league_id, team_id)
- matches(id UUID, league_id, home_team_id, away_team_id, starts_at timestamptz, status, score_home/away nullable, source_id, source_updated_at, last_verified_at, metadata jsonb, revision); index(league_id, starts_at), index(status, starts_at); CHECK home != away
- sources(id, provider, license_review_state, allowed_use, freshness, quota, attribution); provider_ids(source_id, external_id, match_id), unique(source_id,external_id)
- match_segments(match_id, segment_index, kind, home_score, away_score, metadata); unique(match_id,segment_index)
- source_sync_runs(source_id, started_at, ended_at, result, fetched, errors, latency); score_revisions(match_id, observed_at, revision, result, verified_by)
- users(id, auth_subject UNIQUE, email, status); roles, user_roles; subscriptions(user_id, plan_id, status, expiry), entitlements(user_id/order_id, scope, valid_until)
- articles(id, match_id, slug UNIQUE, sport_id, version, title, body, status draft/review/published/withdrawn, author_id, reviewer_id, published_at, access_level); immutable published revision
- predictions(id, article_revision_id, match_id, market, direction, threshold, locked_at, rules_version); settlements(prediction_id, score_revision_id, result pending/win/loss/push/void, computed_at, reviewed_at, rules_version); idempotent unique keys, audit revisions
- orders(id, legacy_order_ref UNIQUE nullable, owner_id nullable pending legacy claim, merchant_trade_no UNIQUE, amount_twd, status, environment, product_ref, created_at); payment_events(order_id, provider_event_id, verified_at, result, payload_hash); UNIQUE provider_event_id
- audit_logs(actor_id, action, object_type, object_id, at, nonsecret_details)
DB 採外鍵、最小權限、交易完整性、時間索引、備份還原演練，測試和正式 DB 帳密分離；所有管理操作需授權與稽核。HTML 文章以白名單 sanitizer；會員操作 server-side 權限驗證，防 XSS/CSRF，登入限流、secure/httpOnly cookie、無前端金鑰。資料來源、錯誤、資料更新時間與授權狀態可追溯。
發布流程：獨立分析中心提供結構化稿件＋稿件版本＋賽事 canonical ID＋鎖定時間；網站後台草稿 -> 審核 -> 發布；改稿留下 revision，禁止賽後竄改原預測；賽後自動算結算候選，爭議或延期人工覆核。比分與分析投稿分離，網站不產生競技預測。

## Beta 里程碑與驗收
1. Beta 1：品牌未定稿、首頁/四 sport 路由、同類整合、日期與狀態篩選、賽事詳細空間、來源狀態、資料模型/測試、不索引，全部 demo。
2. Beta 2：共用資料層、來源授權登錄與 provider adapter、獨立 DB 規劃/開通前費用核查、正規化、快取、日期跨日；驗收去重/離線/配額/過期狀態。
3. Beta 3–4（NBA）：授權 free endpoint 試接、主客/時間/狀態/延期、比分詳情，七天實測更新與限制；不採買付費傷病或球員統計。
4. Beta 5–6（LoL）：核對當季一級賽區、BO 與單局狀態，合法來源與延遲標示；禁止將禁止投注用途的資料轉用投注分析；無授權則只保留入口/手動上架合法內容。
5. Beta 7–8（棒球）：MLB、CPBL 同區，兩聯盟 adapter、局數與再排程，CPBL 授權未明則不自動擷取。
6. Beta 9–10（足球）：五大聯賽統一賽程、延遲比分及狀態、加時與點球；不額外納入其他賽事。
7. Beta 11–13：共用會員與後台、稿件/審核/發布/歷史績效、會員存取及訂閱資料模型、社群分享、SEO 正式設定包、備份、安全。不得收款。
8. Beta 14–15：綠界 sandbox adapter、驗證簽章/金額/環境/重複通知、訂單與舊權益對照、資料備份與回退演練；無真實交易。
9. RC1 全站驗收：手機/桌機、無障礙、資料真確性與時間、授權、降級、安全、載入時間、SEO 切換及金流商確認；未通過不得正式上線。
每個 Beta 記錄 commit、測試輸出、部署 URL、已知缺陷及下一版。遇付費/授權缺口，只提出方案不自行購買。
