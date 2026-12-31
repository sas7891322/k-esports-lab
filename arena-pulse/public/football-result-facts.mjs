// Read-only football result facts; never calculates financial settlement or performance.
import {footballSnapshotById} from './football-snapshot.mjs';
export function footballResultFacts(m){
 if(!m||footballSnapshotById(m.id)!==m||m.status!=='final'||m.scoreChecked!==true||m.review?.scoreChecked!==true||m.settlementAllowed!==false||!Array.isArray(m.review.ft))return null;
 const h=m.homeScore,a=m.awayScore;
 if(![h,a].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99)||m.review.ft[0]!==h||m.review.ft[1]!==a)return null;
 return Object.freeze({winner:h===a?'draw':h>a?'home':'away',winnerName:h===a?'和局':h>a?m.home:m.away,total:h+a,margin:Math.abs(h-a),verifiedDate:m.review.checked,settlementAllowed:false});
}
