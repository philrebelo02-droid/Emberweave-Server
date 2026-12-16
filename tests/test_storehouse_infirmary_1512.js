'use strict';
// v1512 (Ember's Infirmary / Storehouse walk, 9 Dec 2026):
//   1. the hit that breaks the wall relocates the castle BEFORE the plunder runs - the Storehouse used to be judged at the NEW
//      (random) square, so that one hit lost the protection. Now the plunder uses the square the castle stood on when hit.
//   2. the Infirmary clock (witch.infAt) was never restarted on guild join / leave, so joining a guild with an Infirmary after N
//      hours away healed those N hours at the new guild's rate. Now every membership change settles the heal first.
// Runs the real server.js code (wall, plunder, Group Attack, guild routes' membership lines) in a vm.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const W=require(path.join(root,'server','war-shrine.js')), RALLY=require(path.join(root,'server','world-rally.js'));
const GB=require(path.join(root,'server','guild-buildings.js')), WITCH=require(path.join(root,'server','witches-hut.js'));
const src=fs.readFileSync(path.join(root,'server.js'),'utf8').replace(/\r\n/g,'\n');
let P=0; const ok=(c,n,x)=>{assert.ok(c,n+(x===undefined?'':' '+JSON.stringify(x)));P++;console.log('  ok   '+n);};
const slice=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i); assert.ok(i>=0&&j>i,'slice '+a); return src.slice(i,j);};

const NOW=1.9e12, H=3600000, KEYS=['iron','crystal','silver','coal']; let n=0;
const guild={id:'g',buildings:{embassy:{level:1,x:50,y:50},storehouse:{level:1,x:50,y:50},infirmary:{level:1,x:50,y:50}},members:[]};
const DB={guilds:{g:guild}};
const ensureLedger=u=>{u.led=u.led||{tears:0}; u.led.shrine=u.led.shrine||W.fresh(); return u.led;};
const host={auto(snaps,foe){ const u=[...foe.map(s=>[s.key,'enemy',0,0]),...snaps.map(s=>[s.key,'ally',1,s.hp])]; return {won:true,digest:JSON.stringify({won:true,u})}; }};
const ctx=vm.createContext({kingSheltered:()=>false, /* v1547: no World Tree reign */ 
  DB, GUILD_BLD:GB, WITCH, WAR_SHRINE:W, WORLD_RALLY:RALLY, ensureLedger, shrineOf:u=>ensureLedger(u).shrine, ledPlayerLevel:()=>70, ledTx(){},
  ECON_CAP:{tears:1e7}, ACADEMY_ECON:{RESOURCES:KEYS}, ensureAcad:u=>u.acad, acadCollect(){}, guildResPct:()=>0,
  nyDayKey:t=>new Date(t||NOW).toISOString().slice(0,10), uid:()=>'id'+(++n), PVP_MAIL_KEEP:20,
  WORLD_LOCATION:{REGIONS:{r:1},footKeys:()=>['old'],openInRegion:r=>({region:r,x:900+(++n),y:900})}, worldBlockedKeys:()=>new Set(),
  pvpDayOf:()=>({n:0}), witchState:()=>null, worldCityMarches:()=>[], simHost:()=>host, srvSeed:()=>9999, /* v1513: Shrine Flame steal roll - never steals here */ rallyActor:()=>true, rallyErr:c=>({ok:false,code:c}),
  rallyAttackSnaps:line=>line.snaps, rallyMail(u,rec){ if(u) u.pvpMail=[...(u.pvpMail||[]),{id:'m'+(++n),...rec}]; },
});
vm.runInContext(slice('/* v1510 Storehouse: 3 % a level','/* Bloodbanner (Phil'),ctx);
vm.runInContext(slice('const WALL_DUR=','const PATRON_COSTS='),ctx);
vm.runInContext(slice('function rallyBattleOutcome(','let _rallyTicking='),ctx);

const pile=()=>({iron:100,crystal:100,silver:100,coal:100});
const defender=(lastSeen,pct)=>({id:'D',name:'Defender',guildId:'g',lastSeen,worldLocation:{region:'r',x:50,y:50},wallDur:{pct,t:NOW},acad:{res:pile()},led:{tears:100,shrine:W.fresh()}});
const attacker=()=>({id:'A',name:'Attacker',guildId:'x',acad:{res:{iron:0,crystal:0,silver:0,coal:0}},led:{tears:0,shrine:W.fresh()}});
ok(GB.storehousePct(guild,50,50)===3&&GB.storehousePct(guild,901,900)===0,'fixture: Storehouse Lv1 keeps 3 % inside the guild area, 0 outside');

// 1a. castle attack: the hit that breaks the wall (owner online -> instant relocation) still keeps the Storehouse 3 %
{ const d=defender(NOW-60000,6), me=attacker(), hit={drop:0};
  const fell=ctx.wallHit(d,5,NOW,70,0,me.name,NOW-1000,hit);
  ok(fell&&d.worldLocation.x>900,'the wall breaks and the castle moves out of the guild area at once');
  // the castle route's own plunder line, evaluated as written in server.js
  const line=src.match(/\n\s*(const plunder=won&&defSnaps\.length&&!d\.isNpc\?cityPlunder\([^\n;]+;)/)[1];
  const plunder=vm.runInContext('(function(won,defSnaps,d,me,hit,battleAt,shrineKills){'+line+' return plunder;})',ctx)(true,[1],d,me,hit,NOW,{aOut:[{hp:1,maxHp:1e7}]});
  ok(plunder.iron===97&&d.acad.res.iron===3,'castle attack: the wall-breaking hit leaves the Storehouse 3 iron of 100',plunder);
  ok(plunder.tears===98,'castle attack: Storehouse Tears 1.5 % still kept on that hit (98 of 100 taken, 100 without it)',plunder);
}
// 1b. a hit that does not break the wall: unchanged
{ const d=defender(NOW-60000,100), me=attacker(), hit={drop:0};
  ctx.wallHit(d,5,NOW,70,0,me.name,NOW-1000,hit);
  const p=ctx.cityPlunder(me,d,hit.drop,NOW,1e7,hit.loc);
  ok(d.worldLocation.x===50&&p.iron===97,'a hit that leaves the wall standing keeps the 3 % (unchanged)',p);
}
// 1c. Group Attack: the same through rallyResolve -> rallyCastleLoot -> cityPlunder
{ const d=defender(NOW-60000,6), A=attacker(), users={A,D:d};
  const line={uid:'A',marchId:'mA',heroIds:['a1','a2','a3','a4','a5'],snaps:['a1','a2','a3','a4','a5'].map(k=>({key:k,hp:2e6,maxHp:2e6}))};
  const r={id:'r1',starterId:'A',guildId:'x',target:{id:'D',name:d.name},lines:[line],seed:7,departAt:NOW-2000,arriveAt:NOW-1,phase:'marching',homeAt:NOW,travel:1000};
  ctx.rallyDefenders=()=>({d,snaps:[{key:'d1',hp:2000,maxHp:2000}],owners:new Map([['d1','D']]),bot:false,site:null});
  assert.equal(ctx.rallyResolve(A,r,id=>users[id],NOW,{}).ok,true);
  const p=r.result.loot&&r.result.loot.plunder;
  ok(d.worldLocation.x>900&&p&&p.iron===97&&d.acad.res.iron===3,'Group Attack: the wall-breaking hit leaves the Storehouse 3 iron of 100',p);
}

// 2. Infirmary: guild membership changes restart the heal clock
const hurt=(guildId,awayH)=>({id:'U',guildId,worldLocation:{region:'r',x:50,y:50},witch:{hp:{k1:5000},infAt:NOW-awayH*H}});
const pct1=GB.infirmaryPct(guild,50,50);   // Lv1: 3 % of max HP an hour
ok(pct1===3,'fixture: Infirmary Lv1 heals 3 % an hour inside the area');
// the approve route's own join lines (cityMembershipRate .. tu.guildId=g.id), as written in server.js
const joinSrc=slice('      cityMembershipRate(tu,g.id,joinedAt);','g.reqs=g.reqs.filter(');
const runJoin=vm.runInContext('(function(tu,tid,g,joinedAt){ const cityMembershipRate=()=>{}; '+joinSrc+' })',ctx);
{ const u=hurt(undefined,10); runJoin(u,u.id,{id:'g',members:[]},NOW);
  ok(u.guildId==='g','the approve route\'s join lines put the member in the guild');
  ctx.guildInfirmaryHeal(u,u.witch,NOW+H);
  ok(u.witch.hp.k1===5000+pct1*100,'join after 10 h away: the next hour heals 3 % (5300), not 11 h at the new guild\'s rate',u.witch.hp.k1);
}
// the leave route's own lines: the hours already served in the guild still heal, nothing after
const leaveSrc=slice('      g.members=(g.members||[]).filter(x=>x!==me.id); cityMembershipRate(me,null,Date.now());','if(g.memberRank) delete g.memberRank[me.id];');
const runLeave=vm.runInContext('(function(me,g){ const cityMembershipRate=()=>{}; '+leaveSrc+' })',ctx);
{ const u=hurt('g',2); u.witch.infAt=Date.now()-2*H; runLeave(u,{id:'g',members:['U']});
  ok(u.guildId===undefined,'the leave route\'s lines take the member out of the guild');
  const hp=u.witch.hp.k1;
  ok(hp>=5000+2*pct1*100-1&&hp<=5000+2*pct1*100+5,'leaving after 2 h inside: those 2 h heal on the way out (about 5600)',hp);
  ctx.guildInfirmaryHeal(u,u.witch,Date.now()+5*H);
  ok(u.witch.hp.k1===hp,'after leaving, no more Infirmary healing',u.witch.hp.k1);
}
// every membership change settles the Infirmary BEFORE guildId changes (create, approve, kick, disband, leave)
{ const checks=[[/guildInfirmarySettle\(me\); DB\.guilds\[id\]=g; me\.guildId=id;/,'create'],
    [/guildInfirmarySettle\(tu,joinedAt\);[^\n]*\n\s*g\.members\.push\(tid\); tu\.guildId=g\.id;/,'approve'],
    [/guildInfirmarySettle\(tu\);delete tu\.guildId;/,'kick'],[/guildInfirmarySettle\(mu\);delete mu\.guildId;/,'disband'],
    [/guildInfirmarySettle\(me\); delete me\.guildId;/,'leave']];
  for(const [re,name] of checks) ok(re.test(src),'guild '+name+' settles the Infirmary before the guild changes'); }
console.log('\n'+P+' passed');
