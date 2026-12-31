# KEL → ARENA PULSE 正式上線候選整合（2026-12-30）

## 範圍及放行判定
僅 `analyst-center-development`。對照上一次 Preview d60dea4224bffc8d980914db3f498e9ac5582660、
AP main dc5debcda84fe6ed18251313d9b768f4477c379e、KEL main 6c74cad38e7fa590fa1e88557c0301e0a3fc15f7。
保留原站全部路由、既有單場購買權益、原付費查詢與綠界通知；不改正式分支、DNS、
金流商店資料、Neon 分支或訂閱，不建立新的 API/排程/服務，不接受、不發起真實交易。
候選程式仍不接入網頁、公開 API、正式金流或會員帳號；不可正式上線收款。

## A. 候選金流修正及驗證
新增 `server/kel-payment-rc.mjs`，將舊通知的 CheckMacValue、MerchantID、
原交易號和金額比對與不可覆寫的交易證據分開；純伺服器模組，無外部 API call、
無環境變數讀取、無正式資料庫 adapter 或公開路由。
- 只接受固定隔離 rehearsal 環境，訂單環境必須等於資料庫環境及可信配置。
  production-rehearsal 的 stage、unknown 訂單一律拒絕；stage 成功也不能取得正式候選權益。
- 仍需商家 ID、簽章、交易號、金額一致；重複表單 key（含不同大小寫）及不明模擬值拒絕。
- 已驗證成功證據與通知事件使用同一交易寫入，唯一訂單號與金流交易號、重複通知去重。
  模擬/失敗/後續不同內容只新增已驗證通知事件，不覆蓋第一筆成功證據或原始封存。
  相互衝突回報待核；不自動取消、退款或改狀態。未驗證或退款等異常不授權，交由人工對帳。
- 有效證據與原訂單、原 match_id、原 token hash 一致時，也只回傳
  `legacy-match / candidate-only`；沒有會員、訂閱、分析師或站長權限，
  所有回傳固定 `productionApproved:false`。
- 22/22 離線回歸測試通過；另外使用固定 KEL 原始碼及虛構配置對照三組
  CheckMacValue（含中文/特殊字元）簽章值一致。沒有連外通知、真實金鑰或付款。
- `scripts/kel-local-restore-rehearsal.mjs` 使用 SQLite 實際交易、唯一約束、
  不可更新/刪除 journal/evidence 的觸發器檢驗候選；不是 Neon/PostgreSQL 正式 adapter。
  不能把 SQLite 驗證視為正式 PostgreSQL RLS、權限、競態或實際付款驗收。
- 後續如允許新站正式金流，應先在經核准的獨立 PostgreSQL 候選中以真正交易、
  獨立連線與最小權限落實 storage contract、對帳已付款、延遲通知/退款/取消與併發。
  未完成前既有訂單留在舊路由，候選只供離線檢查。

## B. 既有綠界商家與服務範圍核查
檢查到既有原商家曾有收款/結算通知，但綠界條款指出電子郵件僅作提醒，
實際狀態仍須查核商家系統及官方報表；不把信件當作完整正式訂單總表，
不保存或公開會員編號、交易編號、單據或私人資料。

綠界 [會員服務條款](https://support.ecpay.com.tw/10075/)（2026-04-30 生效）
第八條明列提供賭博資訊、引誘參與賭博為禁止行為；
[交易管理規章](https://support.ecpay.com.tw/10130/)亦有限制。
ARENA PULSE 現有包含盤口及運彩方向資訊的分析，不能直接推定適合原金流核定服務。
因此保留公開比分與現有免費功能、保持新站付費流程關閉。
禁止把付費運彩資訊用改名、分類或隱藏內容的方式規避審核；只有真正可被核准的
商品內容、網址、營業範圍、商店身分、交易及退款方式可以另行審核。
[變更商店名稱](https://support.ecpay.com.tw/4726/) 亦依賣家身分有不同程序，
不採取變更、不申請新特店、無費用方案或合約接受。
尚無個案書面核定；因向供應商送出具原商家識別的審核/異動有可能影響正式服務，
本次僅唯讀條款查核，未提交問題或異動以遵守「不影響正式站」。
若需確認商家資格，應由站長就真實服務內容向
[綠界正式線上客服](https://vendor.ecpay.com.tw/ServiceReply/CreateProblem)詢問，
清楚區分單純賽事統計、編輯分析與盤口/運彩方向，不要求規避條款或開通、異動。
查核結論：原交易曾存在不等於新業務可收款；現階段不啟用。

## C. 備份與實際隔離還原驗證
已唯讀檢查 Neon Console 原 KEL 的 Vercel 關聯專案（Free plan）：
只有預設 production/main 1 個分支，Create child branch 按鈕不可用；
該分支顯示 archived，查詢會自動解除封存；備份頁顯示 6 小時歷史保留、無 snapshot、
無排程、建置還原可能改動既有分支。Library 查到的是較早的 KEL 原始碼 ZIP，
未找到可辨識的正式 PostgreSQL 訂單資料備份。未執行原站 SQL、喚醒或還原正式分支，
未新增快照、分支、資料庫、角色或付費方案。
[Neon 官方 Instant restore](https://neon.com/docs/postgres/backup-restore/branch-restore)
明確指出還原會覆寫目前資料且短暫中斷連線；[Neon 方案](https://neon.com/docs/introduction/plans)
的分支/歷史及用量限制應先確認，不能猜測有額外免費空間。
故正式資料還原及實際金額對帳未通過上線門檻，不把通知信或程式備份冒充訂單資料庫。

在既有本機 Node 24 的內建 SQLite 進行**真實檔案備份與還原**（內容全為合成資料）：
建立 archive、production-rehearsal、stage-rehearsal 三個獨立暫存資料庫，
製作三個備份檔、複製為三個還原檔，重新開啟並核對完整性及關聯。
從來源與實際還原庫分別讀出 orders/matches 再執行既有 auditMigration，
比對 4 筆虛構訂單、金額、歷史內容、原 token hash、環境及候選權益。
12/12 檢查通過：隔離、真正檔案備份還原、通知及證據保存、唯一性、
候選單場權益、延遲/重送、交易 rollback、模擬異常及還原庫資料破壞被檢出；
原始來源不變。暫存資料自動清除，不留任何實際資料。
```sh
node --test tests/kel-payment-rc.test.mjs
node scripts/kel-local-restore-rehearsal.mjs
```

## 正式切換前剩餘阻擋條件
1. 綠界新服務範圍、商品與原商家書面判定；不相容則不啟用金流。
2. 現有真實訂單的已核准、獨立且不增費備份/還原環境，資料與綠界完整報表對帳。
3. 隔離 PostgreSQL adapter、真實存取權限、伺服器回呼與退款/並發演練；
   新站沒有新正式收款入口，保留既有正式入口、不可抹除原付款交易。
4. 正式切換必須另有明確授權，不使用 preview 的成功部署取代這些條件。
