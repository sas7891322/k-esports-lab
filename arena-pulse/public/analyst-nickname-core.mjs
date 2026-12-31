// Display names only: never use nicknames as account, attribution or settlement keys.
export const nicknameKey=value=>value.normalize('NFKC').toLocaleLowerCase('zh-TW');
export function normalizeNickname(value){
 if(typeof value!=='string')return null;
 const name=value.normalize('NFKC').trim().replace(/ +/g,' ');
 if(name===''||[...name].length>24||!/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(name))return null;
 return name;
}
export function applyPublicNicknames(people,aliases){
 if(!Array.isArray(aliases)||aliases.length>201)return people;
 const trusted=new Map(people.map(p=>[p.id,p])),realNames=new Map(people.map(p=>[nicknameKey(p.name),p.id])),seen=new Set(),names=new Set(),valid=new Map();
 for(const a of aliases){
  if(!a||!trusted.has(a.analystId)||seen.has(a.analystId)||normalizeNickname(a.nickname)!==a.nickname||!a.nickname)return people;
  const key=nicknameKey(a.nickname);
  if(names.has(key)||(realNames.has(key)&&realNames.get(key)!==a.analystId))return people;
  seen.add(a.analystId);names.add(key);valid.set(a.analystId,a.nickname);
 }
 return people.map(p=>valid.has(p.id)?{...p,name:valid.get(p.id)}:p);
}
