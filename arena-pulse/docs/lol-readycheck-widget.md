# LoL 第三方比分顯示 — 2026-12-27
- ReadyCheck 於 2026-12-25 公告免費、免帳號、供網站嵌入的賽程及賽果工具：https://rdycheck.gg/news/how-to-embed-free-esports-schedule-widget-on-your-website
- 2026-12-27 以各賽區頁面「Embed schedule widget」原生設置工具逐一驗證 11 個 evergreen league URL：LCP/LCK/LPL/LEC/LCS/CBLOL/PCS/VCS/Worlds/MSI/First Stand。LEC 預覽確有預定賽程；LCP 2027 Split 1 預覽列 0 場，不能視為確認無比賽。
- 元件說明為每 3 分鐘刷新、最多 8 場近期/賽中賽事及 8 場完賽；上游延遲未承諾，現時未有 LoL 賽中資料可核驗，不能保證總延遲在五分鐘內或者目前局數。
- 條款：https://rdycheck.gg/terms 。只展示官方提供的 iframe，保留品牌與原元件，不擷取/批量匯入、保存、結算或重新散布資料。免費網站展示不等於商業 API 授權，未來若用於收費分析、盤口、博彩相關功能，須另行確認權利。
- 專用頁面 /lol-live.html 僅在點擊載入後連線，sandbox 不允許頂層導航/表單/彈窗；CSP 僅此頁允許 ReadyCheck 官方嵌入路徑；其他頁維持既有 CSP。無新增付費服務、API key、Worker、GitHub 定時任務。元件可能以英文及 UTC 顯示，清楚標示來源時間，不改變站內台灣時間賽程。
- 原生 Trixcity/ChainCC 導入與保存不變；此功能是可免費使用的賽中顯示替代，不是站內即時比分同步完成。
