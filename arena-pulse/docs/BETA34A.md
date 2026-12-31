# Beta 34A — 隊伍識別及官方隊徽接入準備（2026-12-26 台灣）
使用者優先要求全部隊伍官方圖像，先於 Beta34 RC 工作處理。**尚未完成官方隊徽上架**；不是授權取得或正式資料同步。未新增服務費、不改既有正式站。

## 現況與來源
- NBA 30 支真實球隊目錄、23 場已驗證非即時賽程：官方隊伍名錄可核對 https://www.nba.com/stats/teams 。官方圖片使用條款 https://www.nba.com/termsofuse 對 NBA 與隊伍商標／圖像有使用限制，未查得本專案可使用全部隊徽的免費授權。
- MLB 官方 30 球隊 https://www.mlb.com/team ，商標使用規定 https://www.mlb.com/official-information/legal-notices 及 https://www.mlb.com/official-information/terms-of-use 。網站現階段 MLB/CPBL 仍為虛構賽程，不能對應真實隊徽。
- CPBL 官網 https://cpbl.com.tw/ ，球團圖像須逐項確認權利與賽季；本次未核對可重用授權。
- 英超 2026/27 官方參考 https://www.premierleague.com/en/news/4365156 ，使用條款 https://www.premierleague.com/en/terms-and-conditions ，商標申請資訊 https://www.premierleague.com/en/news/102426 。五大聯賽皆為虛構賽程，其他四聯賽隊徽權利尚未逐隊核對。
- LoL 官方賽季手冊 https://lolesports.com/zh-TW/season/115547545029543948/handbook ，Riot 自有商標規定 https://www.riotgames.com/en/legal （戰隊自身隊徽須分別確認權利，不以 Riot 的規則代替所有戰隊授權）。網站 LoL 目前為虛構實例；不把指定真實隊徽與虛構隊名配對。
- 上述資料僅供人工參照與未來球隊目錄確認，未發送外部圖像請求。官方可看不等於授權重用，商業目標需確認用途範圍。公開測試站即便禁止索引也不等於私人使用。

## 已完成的程式準備
- 公開首頁、四專區賽事卡及詳細比分頁共用同一隊伍圖像槽。NBA 用標準隊碼，虛構隊用中性文字；明確非官方徽標。
- NBA 30 隊目錄（可展開，不影響原有賽程）；不導入新的真實賽事或捏造名單。
- 審核清單 public/team-logo-registry.mjs 暫為空；逐項核對 sport/league/teamId/teamName，僅接受本地 PNG/WebP、HTTPS 來源記錄及權利確認記錄；虛構行不能匹配真實圖像。預留尺寸、原比例顯示和失敗文字後備；無外部 hotlink，保留 CSP。
- 實際上架須提供權利人允許本平台使用的官方圖片或具體授權來源；未允許的保持文字識別。可用資料包檔名按聯盟、隊碼，授權資料須說明是否涵蓋測試與日後商業用途。不能以手動填寫清單代替真正許可。

## 驗收
278/278 自動測試通過（新增 7），含所有快照 NBA 隊伍識別、四專區隔離及本地檔案限制、頁面圖像槽、保留無外部請求安全設定。官方圖像上架 0，未聲稱完成。手機實機多尺寸未驗收。
下一步：取得經核對的官方圖像或許可來源，新增本地檔案及清單，再逐隊驗證；其餘 Beta34 管理頁工作維持原計畫。
