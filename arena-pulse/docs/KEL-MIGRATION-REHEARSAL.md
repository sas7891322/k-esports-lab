# KEL 舊站權益／既有金流／資料移轉唯讀與離線驗證（2026-12-30）

## 範圍與結論
對照 KEL 正式原始碼 `6c74cad38e7fa590fa1e88557c0301e0a3fc15f7`、
ARENA PULSE Preview `bce2e403564e8b858b903e8f8e8fba533431a555`、
ARENA PULSE main `dc5debcda84fe6ed18251313d9b768f4477c379e`。
本次僅增加離線驗證腳本、測試、唯讀 SQL 草案及文件；沒有改動網頁、正式 KEL、
正式 main、Worker、Vercel 設定、付款商店資料、DNS、帳號、Neon 設定或資料。
不呼叫綠界（含模擬付款）、Neon、舊站 API，不讀正式金鑰，不購買或開通服務。
使用原本 Preview 的既有 GitHub／Vercel 建置流程；沒有新增計費資源。
不能從程式碼推定實際訂單筆數、金額、退款或金流商審核狀態。

## 1. 會員／權益
| 現有系統或權益 | 正確保留方式 | 不得做 |
|---|---|---|
| 訪客 | ARENA PULSE 公開賽程、比分、公開分析、績效不變 | 將所有資料付費牆化 |
| KEL 單場 K Premium | 維護原 merchant_trade_no、原 match_id、client_token_hash 及原賽事內容，仍使用舊站授權路徑直至新機制正式驗收 | 改成月費訂閱、創建虛構帳號、重收費、猜測使用者身分 |
| KEL 待付款／取號 | 保留原訂單狀態、付款期程、舊回呼與取號資訊，未付款不解鎖 | 批次標成付款、取消／重建訂單 |
| KEL stage／模擬／來源不明 | 原資料保留；前兩者不授正式權益；unknown 已付、矛盾付款證據交由人工取證 | 冒充正式收入、刪除或擅撤原權益 |
| KEL match_reminders | 推播訂閱屬獨立服務，不是付費會員；不把 endpoint/keys 轉入新站，保留舊站服務 | 自動通知新站、將推播識別成新站會員 |
| AP 一般會員／訂閱 | 只保留 browser sessionStorage 虛構身分及固定示範時鐘，尚無真實讀者帳號／付款 | 用 demo 授權真實內容／金流 |
| AP 分析師及站長 | 隔離的 Neon authenticated / ap_analyst_members（analyst/admin、active）、既有 RLS 與發稿帳本不變 | 由付款身分自動取得發稿或管理權 |

獨立測試實際讀取 Preview 的 member-core.mjs：訪客四運動公開功能、
免費／停權／到期拒絕、取消續訂至原到期日、管理提案與審核執行分工，
以及舊訂單不能成為示範會員。注意：這是 demo 模型測試，不是伺服器會員驗收。
真實分析師 SQL 及 server/analyst-member-core.mjs 僅允許有效 analyst/admin；
本次不操作真實帳號或將 KEL 的買家憑證匯入既有分析師表。

## 2. 舊金流相容性（維持原商家、正式回呼和舊站）
原 KEL 程式為 ECPay 全方位金流 + Neon。建立訂單只接受 ATM、CVS，
不是信用卡定期定額。訂單價格來自原賽事，並非新方案價格。
保留舊網域、`PUBLIC_SITE_URL`、下列原始路徑與原訂單的資料歸屬：
- `POST /api/ecpay/create-order`：建立訂單、產生 token/hash、正確交易號與簽章。
- `POST /api/ecpay/return`：merchant ID、CheckMacValue、環境、金額檢查；
  僅非模拟的成功付款可更新 paid；接收通知的明文回應是 1|OK。
- `POST /api/ecpay/payment-info`、`GET/POST /api/ecpay/client-redirect`：原取號資訊；
  不代表付款成功。
- `/payment-result.html`、`GET /api/order-status`、`GET /api/premium-content`：
  原訂單與 token、單一賽事的存取關係。切換前不得停止既有路徑，
  不使用 302 客戶端導向取代服務端付款通知，不重新產生舊 token、交易號或賽事 ID。
  token 是持有者憑證，不能放在新公開頁、統計、日誌、分析追蹤或 GitHub。

原始檔以連線讀取的固定版本及 SHA-256 核對，在本機臨時目錄以
純記憶體 fixture 替換 DB adapter；環境僅虛構值，沒有網路請求。
`node scripts/kel-legacy-callback-rehearsal.mjs /path/to/local/kel-source`
可重跑 13 個案例，11 項期望行為通過，另 2 項已重現的相容性風險：
1. 舊 `premium-content` 的 actualPaid 未對 environment 做明確 production 限制。
   若測試資料混進正式庫，stage 的 paid 可能通過；**禁止混庫**。
2. 已 paid 之後收到模擬通知，舊 handler 會覆寫 raw_result；
   既有 ensureOrdersTable 的 DDL/UPDATE 可能在後續讀取把這類訂單調回 pending。
   必須在移轉候選的隔離演練以獨立、不可覆寫的通知紀錄對帳、保留真實付款
   並確認重複／延遲、退款／取消及並發，不能在舊庫以批次自動修正。
   本次沒有變更正式原碼；兩項風險不代表已發生在現有訂單。

此外即便 GET /api/order-status 或 premium-content 看似唯讀，
getOrder 會執行 ensureOrdersTable（DDL、legacy UPDATE）；因此本次連 GET 都不打。
原碼不能證實已實際接入商店後台、正式金鑰、核定販售品項或退款狀態。

參考綠界官方全方位金流文件：
[付款結果通知](https://developers.ecpay.com.tw/2878/)、
[取號結果通知](https://developers.ecpay.com.tw/2881/)、
[模擬付款](https://developers.ecpay.com.tw/2856/)、
[回呼 FAQ](https://developers.ecpay.com.tw/70200/)。
正式上線前，仍須確認綠界允許原特店從 KEL 電競分析擴展至綜合運動分析、
品牌與網址、商品型態及收款／退款方式；本次沒有詢問或更動商店資料，
未獲核定，不能宣稱既有金流已可移轉，也不加入定期扣款。
實際對帳應使用既有商家已核可的官方報表或交易證據，不以本地 raw_result 單獨證明收款。

## 3. 資料移轉的可執行驗證（離線）
新增 `scripts/kel-migration-audit.mjs`，全程無 DB、網路或寫入。
以**同一時間點**的來源及隔離還原快照核對 orders 與 matches 的全部原碼已知欄位；
嚴格比較原交易號、單場 ID、訂單金額、狀態、stage/unknown/production、
原 token hash、綠界交易編號、取號、回呼、建立／付款時間及原內容。
來源欄位變動須明確更新 schema，不默默丟欄位。檢查重複、孤兒、缺失、額外資料、
各環境狀態的筆數與訂單金額（不是實收款），且不印出單筆訂單、token/hash、付款內容。
候選權益限 `legacy-match`、`candidate-only`：
僅 production paid、付款紀錄欄位一致、非模擬且具對應可讀 premium match；
仍只是候選，需獨立綠界對帳通過才能放行。unknown paid 等異常保留在封存中、
列待核對；不得刪除、把它標成失敗或撤除既有權益。stage/pending 不得產生候選。
不允許把訂單、推播或測試資料推導成新會員、訂閱、分析師角色或管理權。

離線快照格式：來源 `{format:"kel-archive-v1",sourceRef:"<40 字元 commit>",snapshotAt:"<ISO timestamp>",orders:[],matches:[]}`。
orders 為舊 `orders` 全部明確 14 欄；matches 為 `id,data,updated_at` 三欄。
保留原始 JSON 與時區正規化方式一致；不得將實際資料放 GitHub、傳一般通訊或打開公開網址。
target 為同一份識別資訊與從獨立目標重新讀出的 legacy archive rows，
另加 `proposed_entitlements:[{order_id,match_id,scope:"legacy-match",state:"candidate-only"}]`。
不是用來源覆製成目標 JSON 冒充真正還原結果；新賽事 ID 若須合併，另建待核 mapping，
不改 legacy ID、內容與原購買憑證。工具無執行寫入或產生正式權益功能。
```sh
node scripts/kel-migration-audit.mjs /private/local/source.json /private/local/restored.json
node --test tests/kel-migration-audit.test.mjs tests/kel-member-boundary.test.mjs
```
僅以合成資料驗證，34/34（28 移轉、6 會員邊界）通過。
另提供 `db/kel-migration-readonly.sql`（**只在既有核准的獨立還原副本**、唯讀角色與交易）
核對資料表/欄位、訂單分組總額、孤兒、交易重複、付款狀態異常、推播表是否存在。
並未執行該 SQL，也未匯出正式資料、建立資料庫分支或測試訂單。
任何資料對不上或待核對項目未結清即停止。工具即使合成資料通過也固定輸出
`productionApproved:false`，不代表真實資料移轉成功。

## 4. 切換閘門與回退
- 先取得既有備份、核准的免費/既存隔離還原環境和綠界核定範圍；
  比對真實庫 schema、訂單總額及正式對帳，保留退款、待付款、權益歷史。
- 舊回呼與取號路徑維持原處，驗證所有舊訂單仍可查、原付費內容仍可開；
  新會員與金流保持關閉，付款、交易通知、查詢與權益驗證都不以 demo 代替。
- 需要防止舊回呼被延遲轉送、重複付款通知覆寫、測試與正式混用。
  兩項發現必須在隔離候選版修正並另行驗收；不直接在舊正式站修正。
- 任何差異、商家/授權未獲確認、缺備份或真實支付/登入未驗收，禁止切換。
- 若日後已核准切換而異常：停止**新**訂單，保留舊服務與既有通知收件和原部署，
  保留期間所有新交易事件、客服查找及單獨對帳；回復應用路由，不能復原成舊備份而抹掉真實交易。
- 不新增域名、環境、試用、付費 API 或排程。是否有足夠既有免費隔離還原容量待核實；
  若現有資源不滿足，停止而不是升級或在正式庫執行。
