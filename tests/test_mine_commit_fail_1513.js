'use strict';
// v1513 (Ember's mine field walk 9 Dec 2026, BUG 1): a won mine march writes SHARED world state - the field mine's stock
// (DB.mineStock.used), a guild mine's stock (guildMines.used) and the guild's Diplomatic Credentials - inside the planner, before
// worldMineDurable's player commit. When that commit failed (503 storageFailed) those writes stayed, and the client's retry with the
// same requestId took the stock / paid the credentials a second time. Now they are undone with the failed save.
// Runs the real server.js code (worldMineDurable + the resolve's stock / credential lines) in a vm with a commit that fails once.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const GB=require(path.join(root,'server','guild-buildings.js'));
const src=fs.readFileSync(path.join(root,'server.js'),'utf8').replace(/\r\n/g,'\n');
let P=0; const ok=(c,n,x)=>{assert.ok(c,n+(x===undefined?'':' '+JSON.stringify(x)));P++;console.log('  ok   '+n);};
const slice=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i); assert.ok(i>=0&&j>i,'slice '+a); return src.slice(i,j);};

const DB={idem:{},guilds:{},mineStock:null};
let failNext=0, commits=0;
const ctx=vm.createContext({
  DB, GUILD_BLD:GB, JSON, Object, Math, PG_BOOT_PENDING:false, MINE_HAULS:3,
  receiptMake:(key,t,resp)=>({t,resp}), receiptReply:(key,rec)=>rec.resp,
  durableUserCommit(user,draft,receipts,tag){ commits++; if(failNext>0){ failNext--; return {ok:false,storageFailed:true,error:'World storage failed.'}; }
    Object.assign(user,draft); for(const k of Object.keys(receipts)) DB.idem[k]=receipts[k]; return {ok:true}; },
  WORLD_MINES:{epochAt:()=>7}, mineHaulBase:()=>100, srvSeed:()=>99, WAR_SHRINE:{pct:()=>0}, ensureLedger:u=>(u.led=u.led||{}), shrineOf:()=>({}),
});
vm.runInContext(slice("/* v1513 (Ember's mine field walk",'function worldMineMarches('),ctx);
vm.runInContext(slice('function mineStockState(','function mineMovedOf('),ctx);   /* v1536: the stock helpers (per-second mining: reservations, drain, release) */
ctx.mineMoveIfLow=()=>false;   /* v1536: the 15% move is tested in test_mine_per_second_1536.js */
// the resolve's own stock / credential lines, as written in server.js
const resolveSrc=slice('        const _ep=WORLD_MINES.epochAt(+march.depart||now)',"      heroUsageNote(me,'mine'");
const resolve=vm.runInContext('(function(me,march,now){ const A=me.acad, dk="d", mineLv=3, minerMul=1, partial=false; let granted=0;   /* v1536: a whole trip (partial = a retreat at the mine) */ A.mineDay=A.mineDay||{k:dk}; { /* if(battle.won) */ '+resolveSrc+' march.resolved=true; return {ok:true,granted,credentials:march.credentials||0}; })',ctx);

const player=()=>({id:'U',guildId:'g',acad:{res:{}},marches:[]});
// the route's shape: worldMineDurable(me, key, me=>{ ...resolve the staged march... })
const send=(u,key,node)=>ctx.worldMineDurable(u,key,me=>{ let m=me.marches.find(x=>x.id==='m1'); if(!m){ m={id:'m1',node,depart:1}; me.marches.push(m); }
  if(m.resolved) return m.receipt; const r=resolve(me,m,2); m.receipt=r; return r; });

// 1. field mine: commit fails, then the retry with the same requestId -> the stock is taken once
{ DB.mineStock=null; DB.idem={}; commits=0;
  const node={id:'f1',res:'iron',level:3}, u=player();
  failNext=1; const r1=send(u,'U:mine:req1',node);
  ok(r1.ok===false&&r1.storageFailed,'field mine: the first resolve hits a failed save (503)',r1);
  ok((DB.mineStock.used.f1|0)===0,'field mine: the failed save leaves the shared stock untouched',DB.mineStock.used);
  ok(!u.acad.res.iron,'field mine: the player was not paid either',u.acad.res);
  const r2=send(u,'U:mine:req1',node);
  ok(r2.ok&&r2.granted>0,'field mine: the retry with the same requestId pays',r2);
  ok(DB.mineStock.used.f1===100,'field mine: the stock is taken exactly once (100, not 200)',DB.mineStock.used);
  const r3=send(u,'U:mine:req1',node);
  ok(r3.ok&&DB.mineStock.used.f1===100&&commits===2,'field mine: a third send is answered from the receipt, no new take',{used:DB.mineStock.used,commits});
}
// 2. guild mine with credentials: commit fails, retry -> guild stock and credentials change exactly once
{ DB.idem={}; commits=0;
  const node={id:'gm1',res:'all',level:3,guild:'g',total:1000,cred:true};
  const g={id:'g',level:1,credentials:5,guildMines:{nodes:[node],used:{}}}; DB.guilds={g};
  const cr=GB.credentialsFor(3); ok(cr>0,'fixture: a level 3 credential mine pays credentials',cr);
  const u=player();
  failNext=1; const r1=send(u,'U:mine:req2',node);
  ok(r1.ok===false&&r1.storageFailed,'guild mine: the first resolve hits a failed save (503)',r1);
  ok(g.credentials===5&&!('gm1' in g.guildMines.used),'guild mine: the failed save leaves the guild stock and credentials as they were',g);
  const r2=send(u,'U:mine:req2',node);
  ok(r2.ok&&r2.credentials===cr,'guild mine: the retry pays',r2);
  ok(g.guildMines.used.gm1===100&&g.credentials===5+cr,'guild mine: stock taken once and credentials paid once',g);
  send(u,'U:mine:req2',node);
  ok(g.guildMines.used.gm1===100&&g.credentials===5+cr,'guild mine: a repeat send changes nothing',g);
}
// 3. happy path unchanged: a save that works takes the stock and pays at once
{ DB.mineStock=null; DB.idem={}; failNext=0;
  const r=send(player(),'U:mine:req3',{id:'f2',res:'coal',level:3});
  ok(r.ok&&DB.mineStock.used.f2===100,'a working save takes the stock straight away (unchanged)',DB.mineStock.used); }
// 4. the planner throwing after the stock write also puts it back
{ DB.mineStock=null; DB.idem={}; vm.runInContext('mineStockState(7)',ctx);
  assert.throws(()=>ctx.worldMineDurable(player(),'U:mine:req4',()=>{ ctx.mineShared(DB.mineStock.used,'f3',100); throw new Error('boom'); }));
  ok(!('f3' in DB.mineStock.used),'a planner that throws after the stock write leaves the stock untouched',DB.mineStock.used); }
// 5. every shared write in the mine resolve goes through mineShared
{ ok(!/_gm\.guildMines\.used\[march\.node\.id\]=\(/.test(resolveSrc)&&!/_st\.used\[march\.node\.id\]=\(/.test(resolveSrc)&&!/_gm\.credentials=\(/.test(resolveSrc),
    'no direct write to the shared mine stock or guild credentials left in the resolve'); }
console.log('\n'+P+' passed');
