# Beta 16 — LoL 候選匯入與審核（2026-12-26 台灣時間）

- /lol-review.html：本機貼上兩份 JSON（既有基準、候選），或載入虛構範例。基準由操作者自行提供，並非已部署資料。驗證后顯示新增、更新、未變更、保留、去重及前後異動，確認后僅匯出待審核檔。不直接發布，不寫入資料庫。
- v1 格式：kind=arena-pulse-lol-candidate，version=1，source=demo，demo=true，events 陣列。每份最多 100 筆及 256 KB，合併最多 100 筆；僅接受 LoL 預設賽區、BO1/3/5。賽事及戰隊 ID 分別以 lol-import- / lol-test- 開頭，隊名必須以「測試隊」開頭。見工作區內範例。
- 精確 ID 對照，不猜測同名戰隊或跨來源身份。相同內容去重，衝突同 ID、舊版本、同時間異動、隊伍映射矛盾、非法比分／狀態轉移全部停止。缺少的基準賽事保留；已終結賽事修正須另行審核。預覽顯示台灣時間，儲存 ISO 時間。
- export kind=arena-pulse-lol-pending-review，固定 publication=not-approved-not-published；不視為已核准資料，也不可直接重匯為候選。未提供任何真實資料審核或發布入口。
- Riot × GRID、PandaScore、Oracle's Elixir 繼續停用。候選檔即使自稱已授權也不能突破守門。無 API、付費、帳號新增、排程、Secrets 或部署組態異動。NBA 舊資料不動。
- 既有 88 測試 + 9 項新測試；審核頁手機響應式沿用公共編輯工作區，尚未實體手機驗收。

## 下一階段
Beta 17：LoL 本地審核紀錄、版本回退及差異追蹤；真實來源未有適當授權前絕不開啟。NBA 12/26 完賽後依原有人工核對流程另行辦理。
