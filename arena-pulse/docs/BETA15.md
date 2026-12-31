# Beta 15 — LoL 專區基礎（2026-12-25 台灣時間）

範圍：沿用原有 LoL PC LCK、LPL、LEC、LCS、LCP、PCS、國際賽分類；分類不是 2027 賽季實際存在或賽制公告的證明。預設全部賽區、依賽區與時間分組，可選擇賽區與狀態。BO1/3/5 以勝局數呈現，不以主客場或擊殺數解讀；所有示範戰隊與比分均為虛構。真實資料需待授權與核對。

## 免費候選來源查核
|來源|免費範圍／更新|穩定性與限制|決策|
|---|---|---|---|
|Riot Games Open Access × GRID|2026 Worlds 為首個活動；直播系列資料延遲約五分鐘；有條件免費|官方合作，完整賽區覆蓋及可用性未實測；禁止投注／賭博用途，收入及募資條件與公開展示授權須核實|停用|
|PandaScore Fixtures|免費賽程、賽果、賽制及隊伍資訊，1000 次／小時；無信用卡|非投注用途，禁止原始資料直接再分發及賠率相關產品；沒有核實更新 SLA，未測可用性|停用|
|Oracle's Elixir|免費歷史 CSV、非即時賽程|資料格式可能調整，遵循 Riot 條款；未驗證穩定性或商業展示權|停用|

來源：
- https://lolesports.com/en-US/news/build-with-official-league-of-legends-esports-data
- https://grid.gg/riot-open-access/
- https://www.pandascore.co/pricing
- https://developers.pandascore.co/docs/introduction
- https://www.pandascore.co/terms-and-condition
- https://lol.timsevenhuysen.com/matchdata/
- https://developer.riotgames.com/policies/general
- https://developer.riotgames.com/docs/lol

## 資料契約
使用既有 canonical event ID、隊伍 ID、UTC 時間與台灣日期；LoL 另加 bestOf (1/3/5), winsNeeded, scoreUnit=games。未開賽無比分；進行中雙方均未達勝出門檻；完賽恰有一方達門檻。超出範圍、非法比分、未授權來源拒絕。未設真實 API、金鑰、排程、資料庫或付款。未將示範比分納入 NBA 分析與績效。後續可用獨立來源 adapter 轉為相同模型，但需先確認用途授權與來源審查；不擴張到其他遊戲。分析中心依舊人工發布，LoL 實際文章／結算尚未啟用。

## 驗收
原有 83 項測試 + 5 項 Beta 15 測試；不使用付費方案或改動既有正式專案。

## 下一步
Beta 16：LoL 候選資料匯入、獨立審核與來源授權閘門；真實來源未取得適當授權前僅限虛構測試。NBA 12/26 賽果待比賽實際完賽另行核對。
