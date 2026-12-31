# 免費資料介接準備（不啟用）
核對日期：2026-12-26 台灣時間。價格與權限可能改變；免費查閱不同於自動擷取及商業展示授權。每個候選在 sources.mjs 都 disabled，所有真實賽程仍需資料授權、帳戶免費資格、實際觀測日期、賽季名冊及人工審核。

| 來源 | 官方文件與用途 | 候選介接方式（未開啟） |
|---|---|---|
| BALLDONTLIE MLB | https://mlb.balldontlie.io/ ; https://www.balldontlie.io/account/ — Games 及 Teams；官方稱進行中賽事即時更新，實際免費權限/5次每分鐘/延遲待帳號驗證 | GET /mlb/v1/teams 與 /mlb/v1/games；先只讀一次七天、注意日期區域與 cursor 分頁、保留 429/401/403 不重試、不升級；春訓與正季分開 |
| Retrosheet | https://www.retrosheet.org/downloads/csvdownloads.html ; https://www.retrosheet.org/schedule/ — 免費歷史商用須顯著呈現官方指定文字 | 離線下載歷史檔；不作即時賽程 |
| CPBL | https://www.cpbl.com.tw/ — 官方可人工查閱；自動介接及商業使用未確認 | 等書面授權或具授權公開資料 |
| OpenFootball | https://github.com/openfootball/football.json — 公有領域聲明、五大聯賽、每日 05:00 UTC 重建；上游未保證每日更新 | 先一聯賽固定版檔，核對比賽日期、時間缺值、換季升降級及來源；只有資料核驗後才考慮發布 |
| football-data.org | https://www.football-data.org/pricing ; https://www.football-data.org/coverage ; https://www.football-data.org/about ; https://www.football-data.org/documentation/faq — €0，10 calls/min，五大聯賽，延遲比分/賽程；單一網域/應用及署名 | 確認商業用途及移轉條款，才可申請免費帳號，不自動申請 |
| API-Football | https://www.api-football.com/ — 免費方案與轉載/商用權分開 | 停用 |
| GRID | https://grid.gg/riot-open-access/ — 條件式免費、投注用途排除，直播有延遲 | 不宣告平台為非投注用途以繞過限制；等待用途授權 |
| PandaScore | https://www.pandascore.co/stats ; https://developers.pandascore.co/docs/rate-and-connections-limits ; https://www.pandascore.co/terms-and-condition — 每小時 1000 次、非投注用途限制 | 不啟用；先確認用途及發布權 |
| Oracle's Elixir | https://oracleselixir.com/ — 歷史參考 | 不作賽程來源；使用權待核 |

預檢設計：來源＋賽區＋賽季＋供應商比賽 ID 不跨來源合併；未知時間或狀態不得猜；取消/延賽保留狀態；比分 null 不等於 0；輸出 SQLite/DB 或發布流程尚未介接。僅用合成輸入測試。供應商既有上游圖像不等於授權；目錄賽季不等於新賽季參賽名單。下一輪需另外確認，先手動單次，預算維持 0 元，不啟用或擴大任何賽事。
