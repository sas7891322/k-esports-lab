// Beta 36: public, read-only readiness status. Not a connector or permission grant.
import {leagueScope} from './contract.mjs';
const row=(source,sport,leagues,priority,quota,freshness,gate)=>Object.freeze({source,sport,leagues:Object.freeze([...leagues]),priority,quota,freshness,gate,enabled:false});
export const scheduleReadiness=Object.freeze([
 row('bdl-mlb','baseball',['MLB'],'優先查核','文件列免費 Games；5 次／分鐘待帳號確認','賽中資料宣稱即時，未實測延遲','確認 MLB 免費權限、第三方資料權利、賽季與 ID 對照'),
 row('retrosheet','baseball',['MLB'],'歷史備援','免費下載，須顯著署名','歷史資料，不保證未來賽程','查核完整性與署名；不作即時來源'),
 row('cpbl','baseball',['CPBL'],'等待授權','未確認免費 API','官方網站可查，更新 SLA 未確認','確認機器介接與商業展示許可；不擷取'),
 row('openfootball','football',leagueScope.football,'優先離線候選','公有領域聲明，免 API 金鑰','JSON 每日重建，上游不保證每日更新','核對原始來源、當季時區與完整性；不宣稱即時'),
 row('football-data','football',leagueScope.football,'次要候選','€0；10 次／分鐘、五大聯賽','賽程及比分延遲，實際延遲未測','確認單網域、署名、商用與未來遷移權限'),
 row('api-football','football',leagueScope.football,'停用','免費額度不等於展示授權','未驗證','不在權利未確認時介接'),
 row('grid','lol',leagueScope.lol,'用途限制','有條件免費','直播延遲；賽區完整性未驗證','排除投注用途；與平台分析功能相容性未確認'),
 row('pandascore','lol',leagueScope.lol,'用途限制','免費賽程／賽果 1,000 次／小時','非即時方案；延遲未驗證','限非投注用途；展示／分析用途須確認'),
 row('oracle','lol',leagueScope.lol,'歷史參考','免費歷史下載','非即時賽程','授權與賽區覆蓋待查')
]);
export const readinessSource=id=>scheduleReadiness.find(r=>r.source===id)??null;
