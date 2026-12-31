# LoL 站內原生發布資料刷新（2026-12-27）
- 沿用 Trixcity/Liquipedia 既有 CC BY-SA 3.0 資料來源與歸屬；兩個公開 JSON： https://trixcity.lol/api/matches/upcoming.json 、 https://trixcity.lol/api/matches/results.json 。來源說明 https://trixcity.lol/en/api 。
- 實測兩個端點 HTTP 200、CORS `*`、Cache-Control `public, max-age=900`；Last-Modified 均為 2026-12-27 17:40:10 台灣時間。回應含 73 筆賽程與 46 筆賽果；既有保存範圍有 7 場系列賽，沒有賽中來源旗標。以下載資料驗證新前端解析，無重複、有保存範圍限制。未把 46 場全部宣稱為已保存。
- 頁面可見時開始讀取、每 15 分鐘最多兩次 GET，不繞過 HTTP 快取、不新增排程、不需要金鑰、沒有新增費用。原生總覽／LoL 專頁皆使用相同解析。來源通常每日發布，無 5 分鐘即時 SLA。
- 比分與來源發布時刻分離；含主客隊反向、固定 ID、異常及重複隔離、舊快照拒絕、舊完賽保留。來源移除先前賽中記錄時不宣稱完賽。瀏覽器暫存的新資料不算永久保存；原每日工作流程負責永久資料和比分更正記錄。
- 真實勝局可推得完成局數；下一局只是待確認，不能據此宣稱比賽已進入該局。此來源沒有明確 currentGame，亦無遊戲內時鐘。ReadyCheck 顯示仍獨立存在，沒有取得其資料或 API。
- 站內 5 分鐘即時與明確目前進行局數仍待具適當授權的免費來源。免費不表示可再散布或商業使用。禁止測試站索引與專用 iframe CSP 維持。
