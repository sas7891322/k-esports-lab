import {publicationAuthor,reject} from './analyst-member-core.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
import {editorial} from '../public/analyst-directory-core.mjs';
import {qaAuthor} from '../public/analyst-direct-settlement.mjs';
import {nicknameKey,normalizeNickname,applyPublicNicknames} from '../public/analyst-nickname-core.mjs';
const people=[editorial,...analystDirectory.people];
export async function publicNicknames(gateway){
 if(typeof gateway?.nicknames!=='function')return null;
 try{
  const rows=await gateway.nicknames();
  if(!Array.isArray(rows)||rows.length>201)return null;
  const valid=rows.filter(r=>r&&people.some(p=>p.id===r.analyst_id)&&!qaAuthor(r.analyst_id)).map(r=>({analystId:r.analyst_id,nickname:r.nickname}));
  if(valid.some(r=>!r.nickname||normalizeNickname(r.nickname)!==r.nickname))return null;
  const projected=applyPublicNicknames(people,valid);
  if(projected===people&&valid.length)return null;
  return valid;
 }catch{return null;}
}
export async function nicknameAction({action,member,store,gateway,body}){
 const author=await publicationAuthor(member,store),person=people.find(p=>p.id===author);
 if(!person||qaAuthor(author))reject('NICKNAME_FORBIDDEN',403);
 if(!gateway?.nicknames||!gateway?.setNickname)reject('NICKNAME_UNAVAILABLE',503);
 if(action==='nickname-save'){
  if(!body||Object.keys(body).join(',')!=='nickname'||body.nickname!==null&&typeof body.nickname!=='string')reject('NICKNAME_INVALID');
  const nickname=body.nickname===null?null:normalizeNickname(body.nickname);
  if(body.nickname!==null&&!nickname)reject('NICKNAME_INVALID');
  if(nickname&&people.some(p=>p.id!==author&&nicknameKey(p.name)===nicknameKey(nickname)))reject('NICKNAME_TAKEN',409);
  const rows=await gateway.setNickname(member.user_id,nickname);
  if(!Array.isArray(rows)||rows.length!==1||rows[0].analyst_id!==author||rows[0].nickname!==nickname)reject('NICKNAME_UNAVAILABLE',503);
  return {authorId:author,defaultName:person.name,nickname};
 }
 const aliases=await publicNicknames(gateway);if(!aliases)reject('NICKNAME_UNAVAILABLE',503);
 return {authorId:author,defaultName:person.name,nickname:aliases.find(a=>a.analystId===author)?.nickname??null};
}
