# Beta 23 — 足球五大聯賽（2026-12-26 台灣時間）
## 範圍
- 單一足球入口，預設全部聯賽、按聯盟分組並以開賽時間排序；可選英超、西甲、德甲、義甲、法甲，不擴充其他賽事。
- 以共用 event contract 建立足球 demo-only 模型，9 場虛構案例，涵蓋未開賽、上／下半場、中場、補時、正規時間完賽與和局、延期、中止、取消。保留台灣日期和時間、主客場、輪次、半場比分及全場／示範比分；半場未知為 null，不推算為零。驗證比分完整性、非負整數、狀態、分鐘、補時、半場不高於總分；延遲視為開賽前延遲。暫不支援盃賽、延長賽、點球大戰；上限為測試資料守門，不宣稱正式聯賽規則。
- 既有響應式賽程模板、日期及狀態篩選、聯賽下拉選單、賽事詳情、返回保留篩選及足球獨立分析與績效空狀態。虛構比分不公開為真實數據、不自行生成分析、不做結算。
## 免費來源查核
以下為公開文件查核，未申請帳戶、接受條款、呼叫 API 或驗證實際 uptime。免費不等於即時或授權；全部保持 disabled。
| 來源 | 費用／額度、資料與更新 | 權利及限制／決策 |
|---|---|---|
| football-data.org | 免費 12 項競賽，含五大聯賽，每分鐘 10 請求；賽程與比分延遲，未承諾免費延遲秒數。 | 單一應用／網域；須顯著註明來源；取消後不能繼續展示所得資料，隊徽另需權利。商用、分析內容用途及測試站到正式站網域移轉待確認，優先候選，不啟用。 |
| OpenFootball | 專案宣稱公開資料屬公有領域、不用 API key；最新賽季 JSON 每日 05:00 UTC 由上游生成，上游不保證每日更新，非即時。 | 適合後續歷史與賽程備援。來源、完整性、時間欄位、第三方權利仍需逐批校驗。不自動抓取、不使用隊徽。 |
| API-Football | 官方定價免費 100 次／日，賽季受限；文件更新頻率為參考、不保證。 | 條款明示不授予發布、商業賽事資料權利，須自行取得必要授權；暫不採用。 |
### 官方出處
- https://www.football-data.org/coverage
- https://www.football-data.org/pricing
- https://docs.football-data.org/general/v4/policies.html
- https://www.football-data.org/client/register
- https://www.football-data.org/documentation/faq
- https://github.com/openfootball/football.json
- https://github.com/openfootball/football.json/blob/master/README.md?plain=1
- https://www.api-football.com/pricing
- https://www.api-football.com/terms
## 安全與驗收
- 全部來源關閉，僅本地虛構資料。未新增依賴、金鑰、資料庫、付費服務、排程、正式金流、會員功能或發布。原站及其他專案不修改。
- 153 既有測試 + 7 新增測試，包含範圍、日期、比分、狀態、授權閘門、導航、UI 和既有功能回歸。實體手機尚待驗收。
## 下一步
Beta 24：足球離線候選資料匯入、去重、版本與狀態保護、人工差異審核；僅虛構資料，未經核准不啟用真實提供者。
