'use strict';
// v1512 (Ember's Shrine player walk, 9 Dec 2026): the Shrine Flame must dim - and the attackers earn +50 % Tears of Blood - whenever a
// lost castle defence leaves the wall under 70 %, on every path:
//   1. a castle attack whose hit knocks the wall down and relocates the castle at once (owner online) - the wall % used to be read
//      after the relocation reset it to 100, so the dim and the +50 % were skipped;
//   2. the same hit on an owner offline 5+ minutes (relocation grace) - unchanged;
//   3. a lost Group Attack defence - it paid Tears but never dimmed the flame;
//   4. a defence that holds the wall at 70 % or more never dims.
// Runs the real server.js wall / shrine / Group Attack code in a vm with stubbed storage.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const W=require(path.join(root,'server','war-shrine.js')), RALLY=require(path.join(root,'server','world-rally.js'));
const src=fs.readFileSync(path.join(root,'server.js'),'utf8').replace(/\r\n/g,'\n');
let P=0; const ok=(c,n)=>{assert.ok(c,n);P++;console.log('  ok   '+n);};
const slice=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i); assert.ok(i>=0&&j>i,'slice '+a); return src.slice(i,j);};

const NOW=1.9e12, MIN=60000; let n=0;
const ensureLedger=u=>{u.led=u.led||{tears:0}; u.led.shrine=u.led.shrine||W.fresh(); return u.led;};
const host={auto(snaps,foe){ const won=snaps.some(s=>s.win);   // the test line decides who wins
  const u=[...foe.map(s=>[s.key,'enemy',won?0:1,won?0:s.hp]),...snaps.map(s=>[s.key,'ally',won?1:0,won?s.hp:0])];
  return {won,digest:JSON.stringify({won,u})}; }};
const ctx=vm.createContext({kingSheltered:()=>false, /* v1547: no World Tree reign */ guildInfirmarySettle(){},   /* v1513: wallRelocate settles the guild Infirmary first (test_infirmary_move_1513.js) */ 
  WAR_SHRINE:W, WORLD_RALLY:RALLY, ensureLedger, shrineOf:u=>ensureLedger(u).shrine, ledPlayerLevel:()=>70, ledTx(){}, ECON_CAP:{tears:1e7},
  nyDayKey:t=>new Date(t||NOW).toISOString().slice(0,10), uid:()=>'id'+(++n), PVP_MAIL_KEEP:20, DB:{guilds:{}},
  WORLD_LOCATION:{REGIONS:{r:1},footKeys:()=>['old'],openInRegion:(r)=>({region:r,x:40+(++n),y:40})}, worldBlockedKeys:()=>new Set(),
  pvpDayOf:()=>({n:0}), cityPlunder:()=>null, plunderCarry:()=>0, witchState:()=>null, worldCityMarches:()=>[],
  simHost:()=>host, srvSeed:()=>9999,   /* v1513: the Shrine Flame steal roll (99.99: never steals here - test_shrine_flame_steal_1513.js covers it) */
   rallyActor:()=>true, rallyErr:c=>({ok:false,code:c}), rallyAttackSnaps:line=>line.snaps,
  rallyMail(u,rec){ if(u){ u.pvpMail=[...(u.pvpMail||[]),{id:'m'+(++n),...rec}]; } },
});
vm.runInContext(slice('const WALL_DUR=','const PATRON_COSTS='),ctx);
vm.runInContext(slice('function rallyBattleOutcome(','let _rallyTicking='),ctx);
ctx.cityPlunder=()=>null; ctx.plunderCarry=()=>0;   // plunder has its own tests (test_city_plunder_*); keep the minerals out of this one

const castle=(lastSeen,pct)=>({id:'D',name:'Defender',lastSeen,worldLocation:{region:'r',x:1,y:2},wallDur:{pct,t:NOW}});
const attacker=()=>({id:'A',name:'Attacker',guildId:'g'});
// one enemy hero of 2,000 max HP killed, no attacker lost: 5 % = 100 Tears at the same level, +50 % = 150
const kills={aOut:[{hp:900,maxHp:1000}],bOut:[{hp:0,maxHp:2000}]};
// the castle route's own wall % line (server.js castle settle), evaluated against the real wallDur
const routeLine=src.match(/\n\s*(const wallPct=d\.isNpc\?null:[^\n;]+;)/)[1];
const routeWallPct=(d,hit)=>vm.runInContext('(function(d,hit){'+routeLine+' return wallPct;})',ctx)(d,hit);

// 1. castle attack, owner online: the hit knocks the wall down and relocates the castle at once
{ const d=castle(NOW-MIN,6), me=attacker(), hit={drop:0};
  const fell=ctx.wallHit(d,5,NOW,70,0,me.name,NOW-1000,hit);
  ok(fell&&fell.x>40,'online owner: the castle relocates at once');
  ok(d.wallDur.pct===100,'the relocation rebuilds the wall to 100 % (the old read-after-reset)');
  const wallPct=routeWallPct(d,hit);
  ok(wallPct===0,'the settle reads the wall the hit left (0 %), not the rebuilt 100 %');
  const t=ctx.shrineSettle(me,d,['a1'],['d1'],kills,true,wallPct,NOW);
  ok(t.dimmed&&d.led.shrine.dimUntil===NOW+W.DIM_MS,'the defender\'s flame dims for 24 h');
  ok(t.atk===150&&me.led.tears===150,'the attacker earns +50 % Tears (100 -> 150)');
}
// 2. the same hit on an owner offline 5+ minutes: the relocation grace path, unchanged
{ const d=castle(NOW-6*MIN,6), me=attacker(), hit={drop:0};
  ok(ctx.wallHit(d,5,NOW,70,0,me.name,NOW-1000,hit)===null&&d.wallGraceUntil>NOW,'offline owner: relocation grace, castle stays put');
  const wallPct=routeWallPct(d,hit);
  ok(wallPct===0,'grace wall reads 0 %');
  const t=ctx.shrineSettle(me,d,['a1'],['d1'],kills,true,wallPct,NOW);
  ok(t.dimmed&&t.atk===150,'grace path still dims and pays +50 %');
}
// 4a. a castle defence lost with the wall still at 70 % or more does not dim
{ const d=castle(NOW-MIN,100), me=attacker(), hit={drop:0};
  ctx.wallHit(d,5,NOW,70,0,me.name,NOW-1000,hit);
  const wallPct=routeWallPct(d,hit);
  ok(wallPct===90,'a 10 % hit leaves the wall at 90 %');
  const t=ctx.shrineSettle(me,d,['a1'],['d1'],kills,true,wallPct,NOW);
  ok(!t.dimmed&&!(d.led.shrine.dimUntil>NOW)&&t.atk===100,'wall at 90 %: no dim, no +50 % (100 Tears)');
}

// Group Attacks
function rally(d,win){
  const A=attacker(), users={A,D:d};
  const line={uid:'A',marchId:'mA',heroIds:['a1','a2','a3','a4','a5'],snaps:['a1','a2','a3','a4','a5'].map(k=>({key:k,hp:1000,maxHp:1000,win}))};
  const r={id:'r1',starterId:'A',guildId:'g',target:{id:'D',name:d.name},lines:[line],seed:7,departAt:NOW-2000,arriveAt:NOW-1,phase:'marching',homeAt:NOW,travel:1000};
  const def={d,snaps:[{key:'d1',hp:2000,maxHp:2000}],owners:new Map([['d1','D']]),bot:false,site:null};
  ctx.rallyDefenders=()=>def;
  const out=ctx.rallyResolve(A,r,id=>users[id],NOW,{});
  assert.equal(out.ok,true);
  return {A,d,r,res:r.result,mail:(d.pvpMail||[]).find(m=>m.marchId==='r1'&&m.won)};
}
// 3. a lost Group Attack defence, owner online: the wall falls, the castle relocates at once
{ const {A,d,res,mail}=rally(castle(NOW-MIN,6),true);
  ok(res.won&&d.wallDur.pct===100&&d.worldLocation.x>40,'Group Attack knocks the wall down and the castle relocates at once');
  ok(res.shrineDimmed===true&&d.led.shrine.dimUntil===NOW+W.DIM_MS,'Group Attack: the defender\'s flame dims for 24 h');
  ok(res.tears.A===150&&A.led.tears===150,'Group Attack: the attacking line earns +50 % Tears (100 -> 150)');
  ok(mail&&mail.wallFell===true&&mail.wallPct===0,'Group Attack mail: wall fell at 0 % (was 100 after the relocation)');
}
// 3b. same, owner offline (grace path)
{ const {A,d,res,mail}=rally(castle(NOW-6*MIN,6),true);
  ok(d.wallGraceUntil>NOW&&res.shrineDimmed===true&&A.led.tears===150,'Group Attack on an offline owner: grace, dim, +50 %');
  ok(mail&&mail.wallPct===0,'Group Attack mail on the grace path: 0 %');
}
// 3c. under 70 % without falling
{ const {res,d}=rally(castle(NOW-MIN,75),true);
  ok(d.wallDur.pct===65&&res.shrineDimmed===true&&res.tears.A===150,'Group Attack leaving the wall at 65 %: dims, +50 %');
}
// 4b. Group Attack: wall stays at 70 % or more -> no dim
{ const {res,d,A}=rally(castle(NOW-MIN,100),true);
  ok(d.wallDur.pct===90&&!res.shrineDimmed&&!(d.led.shrine.dimUntil>NOW)&&res.tears.A===100&&A.led.tears===100,'Group Attack leaving the wall at 90 %: no dim, no +50 %');
}
// 4c. a held Group Attack defence relights the defender's flame and never dims it
{ const d=castle(NOW-MIN,6); ensureLedger(d).shrine.dimUntil=NOW+5*MIN;
  const {res}=rally(d,false);
  ok(!res.won&&!res.shrineDimmed&&d.led.shrine.dimUntil===0&&d.wallDur.pct===6,'held Group Attack defence: no wall hit, flame relit');
  ok(res.tears.def===250,'the defender still earns Tears for the 5 attackers killed (5 x 50)');
}
// Shrine Ward still blocks a second dim within 3 days on the Group Attack path
{ const d=castle(NOW-MIN,6); const s=ensureLedger(d).shrine; const ward=W.NODES.find(x=>x.fx.some(([k])=>k==='shrineWard'));
  s.r[ward.id]=ward.ranks; s.dimAt=NOW-864e5;
  const {res,A}=rally(d,true);
  ok(!res.shrineDimmed&&A.led.tears===100,'Shrine Ward: no second dim in 3 days, no +50 %');
}
console.log('\n'+P+' passed');
