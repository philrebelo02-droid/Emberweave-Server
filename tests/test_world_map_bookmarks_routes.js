'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const source=fs.readFileSync(process.argv[2]||'server.js','utf8');
const a=source.indexOf("  if(p==='/api/world/bookmarks'");
const b=source.indexOf("  if(p==='/api/world/state'",a);
assert(a>=0&&b>a,'authenticated World Map bookmark route must exist');
const owners={a:{id:'a',led:{level:20}},b:{id:'b',led:{level:20}},low:{id:'low',led:{level:19}}};
const receipts=new Map(); let uuid=0;
const { REALM }=require('../server/world-location.js');
const ctx=vm.createContext({WITCH:{UNLOCK_LEVEL:20}, ledPlayerLevel:l=>l.level,
  WORLD_LOCATION:{REALM},crypto:{randomUUID:()=>`id-${++uuid}`},
  body:async req=>req.payload,send:(_res,status,value)=>({status,value}),
  durableCommit(user,key,fn){ if(receipts.has(key))return receipts.get(key); const save=fn(user); if(save.ok)receipts.set(key,save); return save; }
});
vm.runInContext(`async function call(me,method,payload){const p='/api/world/bookmarks',req={method,payload},res={};${source.slice(a,b)}}`,ctx);
const call=async (who,method,payload)=>JSON.parse(JSON.stringify(await ctx.call(owners[who],method,payload)));
const make=(i,overrides={})=>({op:'add',requestId:`req-${i}`,name:`  Place ${i}  `,x:i,y:4,...overrides});
(async()=>{
  assert.equal((await call('nobody','GET')).status,401);
  assert.equal((await call('low','POST',make(0))).status,403);
  assert.equal((await call('a','POST',make(0,{x:REALM.GEO.COLS}))).status,400);
  assert.equal((await call('a','POST',make(0,{y:1.25}))).status,400);
  assert.equal((await call('a','POST',make(0,{name:'\n  '}))).status,400);
  assert.equal((await call('a','POST',make(0,{name:'x'.repeat(33)}))).status,400);
  const one=await call('a','POST',make(0));
  assert.deepEqual(one.value.bookmark,{id:'id-1',name:'Place 0',x:0,y:4});
  assert.deepEqual(await call('a','POST',make(0)),one,'lost save reply reuses receipt');
  assert.deepEqual((await call('b','GET')).value.bookmarks,[]);
  for(let i=1;i<50;i++)assert.equal((await call('a','POST',make(i))).status,200);
  assert.equal((await call('a','POST',make(50))).value.code,'full');
  assert.equal((await call('b','POST',{op:'delete',requestId:'del',id:one.value.bookmark.id})).status,200);
  assert.equal((await call('a','GET')).value.bookmarks.length,50,'other accounts cannot delete a bookmark');
  assert.equal((await call('a','POST',{op:'delete',requestId:'del',id:one.value.bookmark.id})).status,200);
  assert.equal((await call('a','GET')).value.bookmarks.length,49);
  assert.equal((await call('a','POST',make(50))).status,200,'deleting frees one slot');
  console.log('World Map bookmarks: auth, account separation, receipts, coordinates, names and 50-slot cap pass');
})().catch(e=>{console.error(e);process.exitCode=1;});
