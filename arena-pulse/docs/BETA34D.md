# Beta 34D — 棒球官方來源隊徽（2026-12-26 台灣）
- MLB 30 隊：官方球隊目錄 https://www.mlb.com/team 使用官方 CDN 的帽徽／主徽 SVG；CLE 依現行 Guardians 名稱，Athletics 不沿用 Oakland 地名。
- CPBL 6 隊：聯盟首頁於驗證環境回傳 403，改用台鋼雄鷹官方網站 https://www.tsghawks.com/ 戰績表實際載入的 6 張隊徽 PNG。
- 同一棒球專區以 MLB／CPBL 分組可展開目錄。棒球仍為虛構賽程，不冒用真實隊徽；真實棒球資料接入後才將身份映射至賽事卡片。
- 直接引用來源，圖像權利仍未確認；非官方授權、合作或背書。無新增付費服務；KEL 正式站、會員、金流、其他專案不修改。
- CSP 新增兩個圖像路徑白名單，保留 no-referrer、noindex、非圖像外部連線限制；來源失效時顯示隊碼。
- 本機 283/283 自動測試通過。回退：baseballDirectLogoEnabled=false，或回滾至 3de9a156cdaaba91ae55e21552bee5d480ae11c0。
- 下一步：核對上線瀏覽器載入，再處理其他專區圖像。
