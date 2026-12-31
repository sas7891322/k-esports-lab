# LoL 站內即時比分來源與完整性 — 2026-12-27
## 權利與供應
- Riot 官方公告：https://lolesports.com/en-AU/news/build-with-official-league-of-legends-esports-data — 2026-11-12 公告 GRID Open Access，官方系列資料延遲五分鐘。
- GRID：https://grid.gg/riot-open-access/ — 免費小型專案可符合營收/募資門檻，但禁止博彩用途；競技脈動曾規劃盤口、賠率、付費分析及結算，因此未取得明確書面授權以前，不宣告不涉及博彩以註冊、不建金鑰、不接 API。
- PandaScore：https://www.pandascore.co/pricing — 免費有賽程及系列賽果；逐局及即時費用非零，統計方案限非博彩用途。
- ReadyCheck：https://rdycheck.gg/terms — 禁止自動擷取，資料包括已授權 PandaScore；已公開免費 iframe 展示功能 https://rdycheck.gg/news/how-to-embed-free-esports-schedule-widget-on-your-website 。不讀 iframe DOM、不抓未公開內部端點；原生再利用需書面許可及上游權利。官方合作聯絡：https://rdycheck.gg/contact ，contact@rdycheck.gg。可詢問免費、五分鐘延遲、系列比分、明確局數、狀態、UTC 開賽、最終比分保存及商業分析/盤口規劃的許可；不假設許可已取得。
- Liquipedia：https://liquipedia.net/api — 一般方案當前暫停，只服務企業方案；不以 MediaWiki 編輯 API 繞過條款。
- Trixcity：https://trixcity.lol/en/terms — API 個人或編輯用途，明確例外允許 Liquipedia CC BY-SA 3.0 既有賽事資料重新利用並保留歸屬、相同授權；只用必要事實欄位，不採集原創分析、文本或評分。https://trixcity.lol/en/about — 每天更新，不承諾五分鐘內資料。
## 完整性修訂
- 全站 UI 驗收失敗的實際原因：新增的兩個 Trixcity URL 尚未列入本地測試攔截處理，其他 LoL 及共用卡片測試已通過。只放行兩個精確 GET 並模擬 HTTP 503；不開放任意同網域請求，不改 Vercel CSP。
- 瀏覽器及永久匯入均辨識來源發布時刻；拒絕倒退時間、不合法時間、同一發布中衝突完賽比分及賽中比分回退。既有完賽比分不會被缺少、舊版本或衝突資料覆蓋；真正較新的最終更正沿用更正紀錄。
- 賽中快照超過五分鐘標記為上次比分、目前局數待更新；不以成功重讀或其他比賽資料刷新當成該場新比分。五分鐘是顯示陳舊門檻，不是來源 SLA。
- 維持現有零新增費用、既有 GitHub 每日排程、正式站及其他專案不變。無真實賽中資料時僅以受控測試驗證程式，不視作真實即時驗收。


## 2026-12-28 接續開發：賽中狀態與來源更新防護
- 原生瀏覽器更新與每日保存流程一致：已有賽中觀測紀錄的系列，不會因賽程來源重新列為未來開賽而回到「未開賽」。只以有效賽果來源更新；乾淨的新版結果清單明確缺少該場時改為待確認，保留上次比分及觀測時間。不以只有非支援賽區的結果列表確認賽中資料消失。
- CPBL 開放資料發布監控拒絕舊年份／舊版本回退、同標籤資產缺失，以及同一資產發布時間內的矛盾資訊；保留上次通過驗證的資料。這是歷史快照防護，不是 CPBL 即時服務。
- LoL 補充賽程或結果來源失敗時讓後續獨立來源步驟繼續；所有測試通過後用非強制 Git push 原子發布本次變更的資料封包，若 main 已更新則拒絕覆蓋。不另外啟用排程或付費服務。
- Rebas 及 ReadyCheck 免費原生資料授權仍待書面確認；不擅自接入、購買或推算即時比分。保留既有介面與各運動資料。
