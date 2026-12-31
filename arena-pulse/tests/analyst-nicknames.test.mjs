import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeNickname,applyPublicNicknames} from '../public/analyst-nickname-core.mjs';
import {nicknameAction,publicNicknames} from '../server/analyst-nickname-core.mjs';
import {directGateway} from '../server/analyst-direct-gateway.mjs';
import {handlerWith} from '../api/analyst-members.mjs';
import {groupMatchAnalyses,groupMatchAuthors} from '../public/analyst-match-groups.mjs';
import {renderAuthorCards} from '../public/analyst-match-reader.mjs';
import {readFileSync} from 'node:fs';
const owner={user_id:'owner-synthetic',role:'admin',analyst_id:null,active:true};
const store={accountCapability:async()=>true},author='editorial-desk';
const origin='https://preview.example.com',config={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin};
test('nickname normalization and alias overlay do not alter IDs, sports, kind, or original records',()=>{
 assert.equal(normalizeNickname('  心豈 ＫＥＬ  '),'心豈 KEL');
 for(const v of ['<script>','A\nB','a@example.com','😀','x'.repeat(25),null,' '])assert.equal(normalizeNickname(v),null);
 const people=[{id:author,name:'編輯室',kind:'editorial',sports:['NBA']},{id:'alice',name:'Alice',kind:'person',sports:['NBA']}];
 const names=applyPublicNicknames(people,[{analystId:author,nickname:'心豈'}]);
 assert.deepEqual(names[0],{...people[0],name:'心豈'});
 assert.equal(people[0].name,'編輯室');
 for(const a of [[{analystId:author,nickname:'Alice'}],[{analystId:author,nickname:'甲'},{analystId:author,nickname:'乙'}],[{analystId:'unknown',nickname:'甲'}]])assert.equal(applyPublicNicknames(people,a),people);
});
test('only a verified author modifies their own public nickname; no ID accepted from client',async()=>{
 let value=null,writes=0;
 const gateway={nicknames:async()=>value?[{analyst_id:author,nickname:value}]:[],setNickname:async(actor,nickname)=>{assert.equal(actor,owner.user_id);value=nickname;writes++;return [{analyst_id:author,nickname}]},};
 const args={member:owner,store,gateway};
 assert.equal((await nicknameAction({...args,action:'nickname-read'})).nickname,null);
 const r=await nicknameAction({...args,action:'nickname-save',body:{nickname:'  心豈  '}});
 assert.equal(r.nickname,'心豈');assert.equal(r.authorId,author);
 assert.deepEqual(await publicNicknames(gateway),[{analystId:author,nickname:'心豈'}]);
 for(const b of [{nickname:'<x>'},{nickname:'甲',authorId:'other'},{nickname:12}])await assert.rejects(nicknameAction({...args,action:'nickname-save',body:b}),/NICKNAME_INVALID/);
 await assert.rejects(nicknameAction({...args,store:{accountCapability:async()=>false},action:'nickname-save',body:{nickname:'甲'}}),/NICKNAME_FORBIDDEN/);
 assert.equal(writes,1);
 assert.equal((await nicknameAction({...args,action:'nickname-save',body:{nickname:null}})).nickname,null);
 assert.deepEqual(await publicNicknames(gateway),[]);
});
test('nickname routes reject guests, cross-origin writes, and production; public history returns aliases without account data',async()=>{
 const gateway={history:async()=>[],nicknames:async()=>[{analyst_id:author,nickname:'心豈',user_id:'never-return'}],setNickname:async()=>{throw Error('must not call')}};
 const h=handlerWith({env:config,openDirect:async()=>gateway,fetcher:()=>{throw Error('guest must not query auth')}});
 const request=(action,opts={})=>new Request(origin+'/api/analyst-members?action='+action,opts);
 assert.equal((await h(request('nickname-read'))).status,401);
 assert.equal((await h(request('nickname-save',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{"nickname":"甲"}'}))).status,401);
 assert.equal((await h(request('nickname-save',{method:'POST',headers:{origin:'https://else.example','content-type':'application/json'},body:'{"nickname":"甲"}'}))).status,403);
 const p=await (await h(request('direct-history'))).json();assert.deepEqual(p.nicknames,[{analystId:author,nickname:'心豈'}]);
 assert.equal((await handlerWith({env:{...config,VERCEL_ENV:'production'}})(request('nickname-read'))).status,503);
});
test('gateway queries use parameters; SQL grants just two procedures and not any table rights',async()=>{
 const queries=[];const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_DIRECT_DATABASE_URL:'postgresql://ap_direct_gateway:synthetic@ep-fixture.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'};
 const g=await directGateway(env,async()=>({query:async(s,p)=>{queries.push([s,p]);return []}}));
 await g.nicknames();await g.setNickname('actor','暱稱');
 assert.deepEqual(queries,[['SELECT * FROM public.ap_direct_nicknames()',[]],['SELECT * FROM public.ap_direct_set_nickname($1,$2)',['actor','暱稱']]]);
 const migration=readFileSync(new URL('../db/analyst-nicknames.sql',import.meta.url),'utf8');assert.match(migration,/ENABLE ROW LEVEL SECURITY/);assert.match(migration,/REVOKE ALL ON public.ap_analyst_nicknames FROM PUBLIC,authenticated,anonymous,ap_direct_gateway/);assert.doesNotMatch(migration,/GRANT (?:SELECT|UPDATE|INSERT|DELETE|ALL)|CREATE ROLE|ALTER ROLE/);
});
test('same author across two markets has one closed card, count two, expandable picks, no extra or hidden picks',()=>{
 const match={id:'123',startAt:'2027-01-02T01:00:00.000Z',away:'Away',home:'Home',league:'NBA'};
 const row=(id,dirs,options={})=>({key:'NBA:'+id,sport:'NBA',analystId:id,visible:true,publishedAt:'2027-01-01T12:00:00.000Z',match,directions:dirs,title:'Away vs Home',summary:dirs.map(d=>d.label).join('；'),body:dirs.map(d=>d.label).join('；'),...options});
 const a=row(author,[{market:'winner',label:'Home 獨贏',state:'pending'},{market:'total',label:'全場小 233',state:'pending'}]),b=row('other',[{market:'spread',label:'Away +3',state:'pending'}]);
 const group=groupMatchAnalyses([a,b,row('hidden',[{market:'winner',label:'hidden pick'}],{visible:false})])[0];
 const authors=groupMatchAuthors(group);assert.equal(authors.length,2);assert.equal(authors.find(x=>x.id===author).pickCount,2);
 const node=(tag)=>({tag,children:[],dataset:{},open:false,append(...x){this.children.push(...x)}});
 const previous=globalThis.document;globalThis.document={createElement:node};
 try{
  const root=node('div');renderAuthorCards(root,group,{people:[{id:author,name:'心豈'},{id:'other',name:'其他'}]});
  assert.equal(root.children.length,2);const card=root.children.find(x=>x.dataset.authorId===author);
  assert.equal(card.tag,'details');assert.equal(card.open,false);assert.deepEqual(card.children[0].children.map(x=>x.textContent),['心豈','2 個推薦方向']);assert.equal(card.children[0].children[0].tag,'a');assert.equal(card.children[0].children[0].href,'/analysts.html?analyst=editorial-desk');
  const pickLabels=card.children[1].children.filter(n=>n.className==='match-author-pick').map(n=>n.children[1].textContent);assert.deepEqual(pickLabels,['Home 獨贏','全場小 233']);
  const reopened=node('div');renderAuthorCards(reopened,group,{expanded:new Set([author])});assert.equal(reopened.children.find(x=>x.dataset.authorId===author).open,true);
 }finally{globalThis.document=previous;}
 const css=readFileSync(new URL('../public/match-analysis-embed.css',import.meta.url),'utf8');assert.match(css,/repeat\(3,minmax\(0,1fr\)\)/);assert.match(css,/@media\(max-width:700px\).*repeat\(2,minmax\(0,1fr\)\)/);
});
