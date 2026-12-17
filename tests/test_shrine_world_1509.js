'use strict';
// v1509 War Shrine stage 2b (Phil 8 Dec 2026): "Make sure they are all working. Remember these perks are for WORLDMAP only".
// The non-fight perks: marches, Group Attacks, walls, defence, Tears, mines. Each key the tree gives must be read by the server
// (or be on the short list that waits for Phil because the game has nothing for it to act on yet).
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const W=require(path.join(root,'server','war-shrine.js'));
const ROUTE=require(path.join(root,'server','world-march-route.js')), RALLY=require(path.join(root,'server','world-rally.js'));
let P=0; const ok=(c,n)=>{assert.ok(c,n);P++;console.log('  ok   '+n);};
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8');
const ranked=(ids,lv)=>{const s=W.fresh(); for(const id of ids) s.r[id]=lv||W.BY_ID[id].ranks; return s;};
// Parked for Phil: the game has nothing on the World Map for these to act on (Academy is not World Map; no World Map monsters
// besides mine guardians; no raiders; mine hauls are already shown to everyone; enemies never see your march; a 6th defender).
const PARKED=[];   /* v1510: none left - the 15 that waited now use World Map effects (test_war_shrine_final_1510) */

// 1. every key the tree gives is wired or parked - and every wired non-fight key is read by server.js
{ const keys=new Set(); for(const n of W.NODES) for(const [k] of n.fx) keys.add(k);
  const wired=new Set(W.WIRED), loose=[...keys].filter(k=>!wired.has(k)&&!PARKED.includes(k));
  ok(loose.length===0,'every War Shrine effect is wired or parked for Phil'+(loose.length?' (loose: '+loose.join(', ')+')':''));
  ok(PARKED.every(k=>!wired.has(k)),'parked effects are not claimed as wired');
  const fight=new Set(['pierce','lifesteal','block','dodge','ccRes','haste','aspd','critDmg','startEnergy','energyRegen','dmgTaken','ability','enemyCrit',
    'hp','atk','ap','armor','mr','crit','atkAp','armorMr','atkApPct','hpPct','atkPct']);
  const inMod=['trickleAdd','trickleDays','trickleMulPct','breach','flameSteal','returnMarchPct'];   /* v1513: Flame Thief is read by flameChance; v1559: the trip home by homeFactor (30 % cap) */   // read inside war-shrine.js itself
  for(const k of wired){ const bare=k.includes(':')?k.split(':')[1]:k; if(fight.has(bare)||k.includes(':')||inMod.includes(k)) continue;
    ok(new RegExp("'"+k+"'").test(srv),'server.js reads '+k); }
}
// 2. the trip home can be shorter than the trip out (Road Network / Horse Lines) and the map still accepts the march
{ const r=ROUTE.capture({x:10,y:10},{x:20,y:20},'x',60000,5000,undefined,48000);
  ok(r.returnMs===48000,'a shorter trip home is stored on the route');
  ok(ROUTE.project({route:r,depart:0,arriveAt:65000,homeAt:113000})!==null,'the map accepts a march that comes home sooner');
  ok(ROUTE.project({route:r,depart:0,arriveAt:65000,homeAt:125000})===null,'a march whose clock does not match its route is refused');
  const same=ROUTE.capture({x:10,y:10},{x:20,y:20},'x',60000,0,undefined,60000);
  ok(!('returnMs' in same)&&ROUTE.project({route:same,depart:0,arriveAt:60000,homeAt:120000})!==null,'no perk = the old route, unchanged');
  const vis=fs.readFileSync(path.join(root,'assets','ui','world-march-visual.js'),'utf8');
  ok(/r\.returnMs\|\|r\.travelMs/.test(vis),'the map draws the trip home on its own clock');
}
// 3. Siege Camp: a Group Attack holds one more army
{ const line=u=>({uid:u,heroIds:['a']}); const r=RALLY.create({id:'r',guildId:'g',starter:line('s'),target:{},origin:{},now:0,wait:5});
  for(let i=1;i<RALLY.MAX_LINES;i++) assert.equal(RALLY.join(r,line('u'+i),1,0),null);
  ok(RALLY.join(r,line('extra'),1,0)==='full','a full Group Attack refuses the next army');
  r.cap=RALLY.MAX_LINES+1; ok(RALLY.join(r,line('extra'),1,0)===null,'Siege Camp lets one more army in');
}
// 4. Tear Lantern banks more days, Tearwarden raises the trickle
{ const base=W.fresh(); base.day='2026-12-01'; const plain=W.trickle(base,'2026-12-20');
  const lit=ranked(['f_tearlantern','f_tearwarden']); lit.day='2026-12-01'; const more=W.trickle(lit,'2026-12-20');
  ok(plain===7*250,'no perk: 7 days banked ('+plain+')');
  ok(more>plain*10/7*1.09,'Tear Lantern + Tearwarden: 10 days at +10 % ('+more+')');
}
// 5. Moat and Last Gate on the castle wall (the server's own wall code, in a sandbox)
{ const src=srv.slice(srv.indexOf('const WALL_DUR='),srv.indexOf('const PATRON_COSTS='));
  const ctx=vm.createContext({Math,Number,Object,Set,Date,ensureAcad:u=>({lv:{academy:0}}),WORLD_LOCATION:{REGIONS:{},footKeys:()=>[],openInRegion:()=>null},
    worldBlockedKeys:()=>new Set(),WAR_SHRINE:W,ensureLedger:u=>(u.led=u.led||{}),shrineOf:u=>((u.led=u.led||{}).shrine=W.norm(u.led.shrine)),
    nyDayKey:t=>new Date(t).toISOString().slice(0,10)});
  vm.runInContext(src+'\nthis.wallHit=wallHit;',ctx);
  const t0=Date.parse('2026-12-08T12:00:00Z'), castle=sh=>({led:{shrine:sh},wallDur:{pct:100,t:t0}});
  const plain=castle(W.fresh()), hit=(u,t)=>{const h={};ctx.wallHit(u,5,t,0,0,'x',null,h);return h.drop;};
  const d0=hit(plain,t0); const m=castle(ranked(['u_moat']));
  ok(Math.abs(hit(m,t0)-d0/2)<1e-9,'Moat: the first hit of the day does half');
  ok(Math.abs(hit(m,t0+1000)-d0)<1e-9,'Moat: the second hit that day is full');
  const g=castle(ranked(['u_lastgate'])); g.wallDur.pct=12; hit(g,t0);
  ok(Math.abs(g.wallDur.pct-10)<1e-9,'Last Gate: one hit cannot take the wall below 10 %');
}
// 6. the places each perk is read (source checks - these routes need a full world to run)
{ ok(/function shrineMarchMs\(u,ms,kind,now=Date\.now\(\),out\)/.test(srv)&&/firstMarchDay!==dk/.test(srv),'Vanguard: the first march of the game day only');
  ok(/shrineMarchMs\(me,patronMarchMs\(led,distance\*60000\),'mine',now,sh\)/.test(srv),'Long Haul on mine marches');
  ok((srv.match(/shrineMarchMs\(me,patronMarchMs\(led,distance\*(60000|30000)\),'guild',now,sh\)/g)||[]).length===3,'Relay Posts on defend, garrison and Embassy guard marches');
  ok(/marchFactor\(led&&led\.shrine,\['marchPct','groupMarchPct'\]\);   \/\* v1509: War Shrine Warpath/.test(srv),'Warpath on Group Attack marches');
  ok((srv.match(/shrineBackMs\((me|actor),travel|shrineBackMs\(actor,timing\.travel/g)||[]).length>=4,'Road Network / Horse Lines on every normal trip home');
  ok(/'mineMarches',now\)/.test(srv),'Caravan Master / MIDAS raise the mine march cap');
  ok(/aSnaps=shrineSpikes\(d,aSnaps,battleAt\)/.test(srv)&&/if\(castleU\) snaps=shrineSpikes\(castleU,snaps,at\)/.test(srv),'Spiked Walls: castle attacks and Group Attacks');
  ok(/if\(!fight\.won\) shrineCounter\(d,aOut,battleAt\)/.test(srv)&&/if\(castleU&&!fight\.won\) shrineCounter\(castleU,outcomes,at\)/.test(srv),'Counterstrike: castle attacks and Group Attacks');
  ok(/'tearsGroupPct',at\)/.test(srv)&&/'tearsDefPct',at\)/.test(srv),'Group Attacks pay Tears (Grief Harvest, Tear Toll)');
  ok(/'harvestMoon',now\)>=1&&sh\.moonDay!==dk/.test(srv),'Harvest Moon: once a game day');
}
console.log('\n'+P+' passed');
