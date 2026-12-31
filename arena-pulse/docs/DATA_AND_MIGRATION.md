# 資料來源、品牌風險與 KEL 移轉盤點（初查）
2026-12-24

## 品牌
同名體育比分網站 https://arenapulse.com.ua/en/；曾有同名比分 iOS App https://www.appbrain.com/appstore/arena-pulse/ios-6755721697 。名稱風險不等於確定侵權，待 TIPO 官方 https://cloud.tipo.gov.tw/S282/S282WV1/ 查文字「ARENA PULSE」、「ARENAPULSE」、「競技脈動」及近似字、依服務最終分類核查（初步第 9、35、41、42 類候選，非法律結論），並評估圖樣。尚未完成官方逐筆檢索。
Vercel domain availability：arenapulse.com、arena-pulse.com、arenapulse.net 不可註冊；arenapulse.tw、arenapulse.com.tw 顯示可註冊（不保證未來狀態）；未購買。首選 .tw，需通過商標檢索再決定。

## 免費來源評估（文件核查，未呼叫 API，未驗證實際延遲或 SLA）
- NBA：BALLDONTLIE 免費層 5 req/min，Teams/Players/Games 可用；球員逐場統計、傷病等不在免費層。官方條款允許依法取得的資料商業使用及分發，第三方權利另審；不能當官方資料或假定隊徽可用。實測前標示「更新頻率待驗證」，設集中快取，試行比賽期間 1–3 分鐘（配額內）；來源不可用時顯示過期/暫停。https://docs.balldontlie.io/ https://www.balldontlie.io/terms
- NBA.com：官方網站的 statistics 有明確商用、博彩及即時/綜合資料庫限制，非本案自動商業供應。https://www.nba.com/termsofuse
- MLB：評估 BALLDONTLIE MLB 免費端點及其實際限制（尚需驗證）；MLB Stats API 官方登記條款對材料非商業使用限制，未確認商用分發不啟用。https://inside.mlb.com/UserRegistrationForm/?GROUP=StatsAPI
- CPBL：官方賽程 https://stats.cpbl.com.tw/schedule，可供人工查核，不當作可重發布的免費 API，未找到可明確授權商業更新的公開 API；同步週期與穩定性未知。先保留資料匯入 adapter，需取得書面允許或找到適當資料授權再自動同步。
- 足球：football-data.org 免費涵蓋英、西、德、義、法，10 req/min，賽程與延遲比分；免費不是真即時。須清楚標示來源、域名/應用限制、第三方圖像權利，不付費升級。延遲量與實際可用性待驗證。https://www.football-data.org/pricing https://www.football-data.org/coverage https://www.football-data.org/about
- LoL：GRID Riot Open Access：開源式免費入口（非開放授權），官方 FAQ 說明早期商業專案資格門檻（總收入低於 USD 100k 或募資低於 USD 1m）、延遲資料、明確禁止 betting/gambling 用途。需審核完整條款、平台用途、覆蓋賽區與使用許可；涉及涉賭分析不得接入此來源。https://grid.gg/riot-open-access/ https://lolesports.com/en-GB/news/build-with-official-league-of-legends-esports-data
- 穩定性：均未做連線、實際延遲或長時間測試，不承諾 SLA；免費方案隨政策變動，保留授權登錄、替代來源、停止同步開關。第三方 logo 不使用未核可素材。

## KEL 只讀盤點
已透過 GitHub 讀取 sas7891322/k-esports-lab 的 api/_lib/ecpay.js、api/_lib/db.js、api/ecpay/create-order.js、api/ecpay/return.js、api/order-status.js、api/premium-content.js、package.json 及檔案樹；未讀正式資料庫、未列環境變數值、未觸發任何金流請求。
已確認程式為綠界 ECPay + Neon PostgreSQL，使用環境配置區分 stage/production；建立訂單包含交易編號、賽事 ID、付款金額及客戶端 token hash，付款通知驗 merchant ID 及 CheckMacValue，區分 SimulatePaid；有訂單查詢和單場 Premium 內容。程式使用 PUBLIC_SITE_URL 形成 ReturnURL、ClientBackURL。現有 schema 顯示 orders，另有 match_reminders（推播訂閱，不等同付費訂閱）。不能僅依這些原始碼宣稱現有正式會員、扣款方式、定期訂閱條款或訂單完整性已驗證。
移轉應保留舊 order ID、舊 match ID、訂單與 token hash 對應、既有 premium 存取及未到期權益；不直接覆寫舊 schema。新增 mapping 表，複製到隔離庫後比較筆數/金額/狀態/權益；保持舊 callback URL 與既有訂單查詢相容，避免 callback 路由更換造成漏單。未確認情況下不移除原 API。
正式前向綠界確認：同一商家是否允許品牌、域名、商業範圍從電競分析擴至綜合體育；新商品/訂閱是否需審核；Callback URL、付款方式、定期扣款、對帳與退款是否受影響；若涉及競猜或投注資訊需另確認合規及金流接受範圍。
測試只用官方 stage、虛構訂單與獨立測試庫；驗證成功/失敗/逾時、非法簽章、重複通知、錯誤金額、錯誤商家、SimulatePaid、跨環境回呼、並發、回放與權益稽核。不使用正式金鑰與付款卡。綠界測試：https://developers.ecpay.com.tw/45895/
上線門檻：使用者另外明確批准；金流商及資料授權確認；匯出備份及獨立還原；對帳及版本相容；窗口凍結高風險變更，舊站唯讀/新站 staged 演練；出現交易遺失或權益異常切回舊版與原路由、保留新舊交易事件並人工對帳，不回滾抹除真實新交易。未批准前不得做正式移轉。

## 成本管控
Vercel 現有 team 顯示 Pro；Beta 1 僅靜態檔案，無函式、排程、API、DB、付費外掛、分析或域名採購；不變更既有訂閱，也不保證平台用量永遠零成本。後續如需新方案、超額或付費資料來源必須先獲同意。Hobby 僅個人非商業用途，不作商業上線解法。
