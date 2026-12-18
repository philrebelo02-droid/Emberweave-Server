'use strict';
// v1559 (Phil 17 Dec 2026 12:4x): War Shrine march speed is "way too fast". The most a fully upgraded player can ever get from ALL
// War Shrine march bonuses together, on any march, is -30 % march time (1.4x speed). New maxes: all marches 20, home 10, mines 5,
// guild sites 5, Group Attack 5, first march of the day 5 - and a hard cap (time x0.70 at the least) on every march path, out and home.
// The Hut Patron's EDP march speed and the guild's March Speed research are not War Shrine: outside the cap, as before.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const W=require(path.join(root,'server','war-shrine.js'));
let P=0; const ok=(c,n,x)=>{ if(!c) console.log('  FAIL '+n+(x!==undefined?' '+JSON.stringify(x):'')); assert.ok(c,n); P++; console.log('  ok   '+n); };
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8').replace(/\r\n/g,'\n');
const slice=(a,b)=>{ const i=srv.indexOf(a), j=srv.indexOf(b,i+1); assert.ok(i>=0&&j>i,'slice '+a); return srv.slice(i,j); };
const maxed=()=>{ const s=W.fresh(); for(const n of W.NODES) s.r[n.id]=n.hub?1:W.LANE_LEVELS; return s; };
const near=(a,b)=>Math.abs(a-b)<1e-9;

// 1. every node's new number and each key's max
{ const want={u_galemarch:['marchPct',1.5],u_forcedmarch:['marchPct',1.5],u_pathfinder:['marchPct',1.5],u_swiftbanners:['marchPct',3],
    u_wardrums:['marchPct',4],u_nightmarch:['marchPct',1.5],u_windrider:['marchPct',3],u_lightningmarch:['marchPct',4],
    u_roadnetwork:['returnMarchPct',2],u_horselines:['returnMarchPct',4],u_ghostroad:['returnMarchPct',4],
    f_longhaul:['mineMarchPct',5],u_relayposts:['guildMarchPct',5],u_warpath:['groupMarchPct',5],u_vanguard:['firstMarchPct',5]};
  for(const [id,[k,v]] of Object.entries(want)){ const n=W.BY_ID[id]; ok(n&&n.fx.some(([a,b])=>a===k&&b===v),id+': '+k+' '+v+' at max',n&&n.fx); }
  const keys=['marchPct','returnMarchPct','mineMarchPct','guildMarchPct','groupMarchPct','firstMarchPct'];
  const owners=W.NODES.filter(n=>n.fx.some(([k])=>keys.includes(k))).map(n=>n.id).sort();
  ok(JSON.stringify(owners)===JSON.stringify(Object.keys(want).sort()),'no other upgrade gives a march key',owners);
  const s=maxed(), got=Object.fromEntries(keys.map(k=>[k,W.pct(s,k)]));
  ok(got.marchPct===20&&got.returnMarchPct===10&&got.mineMarchPct===5&&got.guildMarchPct===5&&got.groupMarchPct===5&&got.firstMarchPct===5,
    'fully maxed: all marches 20, home 10, mines 5, guild sites 5, Group Attack 5, first march 5',got);
  ok(W.MARCH_CAP_PCT===30&&near(W.MARCH_MIN_F,0.7)&&W.TREE.marchCapPct===30,'the cap: 30 % (time x0.70 at the least), sent with the tree');
  const lane=W.BY_ID.u_pathfinder; s.r.u_pathfinder=1; s.r.u_galemarch=0; s.r.u_forcedmarch=0; s.r.u_swiftbanners=0; s.r.u_wardrums=0; s.r.u_nightmarch=0; s.r.u_windrider=0; s.r.u_lightningmarch=0;
  ok(near(W.pct(s,'marchPct'),0.3)&&!lane.hub,'a lane level is a fifth of its max (Pathfinder Lv1 = -0.3 %)',W.pct(s,'marchPct'));
  ok(W.fxText('marchPct',W.BY_ID.u_galemarch.fx[0][1])==='-1.5% march time','the upgrade text shows 1.5, not 2');
}
// 2. the helpers: out and home both capped at 0.70, on any keys
{ const s=maxed();
  for(const keys of [['marchPct'],['marchPct','mineMarchPct'],['marchPct','guildMarchPct'],['marchPct','groupMarchPct'],['marchPct','mineMarchPct','firstMarchPct'],
    ['marchPct','guildMarchPct','firstMarchPct'],['marchPct','groupMarchPct','firstMarchPct'],['marchPct','firstMarchPct']]){
    const f=W.marchFactor(s,keys); ok(f>=0.7-1e-12&&f<=1,'maxed '+keys.join('+')+': x'+f.toFixed(4)+' (>= 0.70)');
    const h=W.homeFactor(s,f); ok(f*h>=0.7-1e-12,'  and its trip home: x'+(f*h).toFixed(4)+' of the base (>= 0.70)'); }
  ok(near(W.marchFactor(s,['marchPct','mineMarchPct','firstMarchPct']),0.722)&&near(W.homeFactor(s,0.722)*0.722,0.7),'maxed mine march on the first march of the day: out x0.722 (0.80 x 0.95 x 0.95), home stops at x0.70 (not 0.722 x 0.90 = 0.65)');
  { const over=maxed(); over.r.u_lightningmarch=50; over.r.u_ghostroad=50;   /* more than any rank can give - proves the clamp itself */
    ok(W.pct(over,'marchPct')>30&&near(W.marchFactor(over,['marchPct']),0.7)&&near(W.homeFactor(over,1),0.7)&&near(W.homeFactor(over,0.7),1),'the cap holds even past every rank: out x0.70, home x0.70, home after a capped out x1'); }
  ok(near(W.marchFactor(s,['marchPct']),0.8)&&near(W.homeFactor(s,1),0.9),'below the cap the numbers are untouched (out x0.80, home x0.90)');
  ok(near(W.homeFactor(s,0.8)*0.8,0.72)&&near(W.homeFactor(s,0.76)*0.76,0.7),'home after x0.80 out = x0.72 of the base; after x0.76 out it stops at x0.70');
  ok(near(W.homeFactor(s,undefined),0.9)&&near(W.homeFactor(s,0),0.9)&&near(W.homeFactor(s,7),0.9),'a bad trip-out factor counts as none');
  ok(W.marchFactor(W.fresh(),['marchPct','mineMarchPct'])===1&&W.homeFactor(W.fresh(),1)===1&&W.marchFactor(null,['marchPct'])===1,'no Shrine: x1');
  ok(W.marchFactor(s,['marchPct',undefined,''])===W.marchFactor(s,['marchPct']),'empty keys are skipped');
}
// 3. the real server.js march code in a sandbox: every War Shrine march path with a fully maxed Shrine is never under 0.70 of base time
const ctx=vm.createContext({Math,Number,Object,Array,Date,JSON,WAR_SHRINE:W,patronSpeed:0,
  ensureLedger:u=>(u.led=u.led||{}),nyDayKey:()=>'2026-12-17',guildResPct:(u)=>u.guildMarch||0,
  WORLD_MARCH_ROUTE:{capture:(a,b,n,ms)=>({ms})},
  WORLD_LOCATION:{marchSquares:()=>10},WORLD_SIEGE:{ATTACK_SPEED:2},
  WORLD_VOID_TIMING:{plan:(a,b,ms,slow)=>({travelMs:Math.round(ms*(slow||1)),pacing:null})},WORLD_RALLY:{SLOWDOWN:1.5,travelMs:x=>x},process:{env:{}},kingMarchMs:(u,ms)=>ms});   /* v1562: no World Tree reign here (v1547 King roles sit outside the War Shrine cap) */
vm.runInContext('function patronMarchSpeed(){ return patronSpeed; }\n'+slice('function shrineMarchMs(','function shrineOf(')
  +'\nfunction shrineOf(u){ const led=ensureLedger(u); return led.shrine=WAR_SHRINE.norm(led.shrine); }\n'
  +slice('function rallyRoute(','function rallyLaunch(')+'\n'+slice('function siegeLineHome(','/* v1237: the defenders of a held site')
  +'\n'+slice('function guildGuardMarchHome(','/* every guard team of one member'),ctx);
const BASE=600000, user=()=>({led:{shrine:maxed()}});
{ for(const kind of ['','mine','guild','group']) for(const first of [true,false]){
    const u=user(); if(!first) u.led.shrine.firstMarchDay='2026-12-17';
    const sh={}, out=ctx.shrineMarchMs(u,BASE,kind,Date.parse('2026-12-17T12:00:00Z'),sh);
    ok(out>=Math.floor(BASE*0.7)&&near(out/BASE,sh.shF),'shrineMarchMs '+(kind||'castle/siege')+(first?' (first march)':'')+': '+out+' ms of '+BASE+' (x'+(out/BASE).toFixed(4)+')',{out,sh});
    const back=ctx.shrineBackMs(u,out,Date.now(),sh.shF);
    ok(back>=Math.floor(BASE*0.7),'  trip home '+back+' ms (x'+(back/BASE).toFixed(4)+' of the base)'); }
  const u=user(), sh={}; ctx.shrineMarchMs(u,BASE,'mine',Date.now(),sh); ok(u.led.shrine.firstMarchDay==='2026-12-17'&&near(sh.shF,0.722),'Vanguard is used up by the first march (x0.722)',sh);
  const sh2={}; ctx.shrineMarchMs(u,BASE,'mine',Date.now(),sh2); ok(near(sh2.shF,0.76),'the second mine march that day: x0.76 (0.80 x 0.95)',sh2);
  ok(ctx.patronMarchMs({shrine:maxed()},BASE)===BASE,'patronMarchMs no longer holds the War Shrine part (no double count)');
}
// the Hut Patron and the guild research stay outside the cap
{ ctx.patronSpeed=20; const u=user(); u.guildMarch=6; u.led.shrine.firstMarchDay='2026-12-17';
  const sh={}, t=ctx.shrineMarchMs(u,ctx.patronMarchMs(u.led,BASE),'',Date.now(),sh);
  ok(t===Math.round(Math.round(BASE*0.8)*0.8*0.94),'EDP 20 % x War Shrine 0.80 x guild March Speed 6 %: '+t+' ms (the Patron and guild apply on their own)',t);
  ctx.patronSpeed=0; }
// Group Attack (rallyRoute) and its turn home
{ const led={shrine:maxed()}, r=ctx.rallyRoute({x:0,y:0},{x:1,y:1,type:'castle'},led);
  ok(near(r.shF,0.76)&&r.normal===Math.round(BASE*0.76),'Group Attack: Forced March & co x Warpath = x0.76',r);
  const rc=ctx.rallyRoute({x:0,y:0},{x:1,y:1,type:'city'},led); ok(rc.normal===Math.round(BASE/2*0.76),'Group Attack on a city: 2x speed, then x0.76',rc);
  ok(ctx.shrineBackMs({led},r.normal,Date.now(),r.shF)>=Math.floor(BASE*0.7),'Group Attack trip home: x0.70 of the base at the least'); }
// the recalls (defend / embassy / garrison) - stamped marches and old marches (no shF: worked out from today's Shrine)
{ for(const m0 of [{kind:'defend',shF:0.7},{kind:'garrison',shF:0.76},{kind:'embassy'},{kind:'defend'},{kind:'siege'}]){
    const u=user(), travel=Math.round(BASE*(m0.shF||0.76)), march={...m0,id:'m',depart:0,arriveAt:travel,route:{from:{x:0,y:0},to:{x:1,y:1}}};
    const f=ctx.siegeLineHome({...march},travel+1,'x',u), home=f.homeAt-f.resolvedAt;
    ok(home>=Math.floor(BASE*0.7),'siegeLineHome '+m0.kind+(m0.shF?' (shF '+m0.shF+')':' (old march)')+': home '+home+' ms (x'+(home/BASE).toFixed(4)+')');
    const g={...march}; ctx.guildGuardMarchHome(u,g,travel+1); ok(g.homeAt-g.resolvedAt>=Math.floor(BASE*0.7),'guildGuardMarchHome '+m0.kind+': x'+((g.homeAt-g.resolvedAt)/BASE).toFixed(4)); }
  const u=user(), m={kind:'defend',shF:0.95,depart:0,arriveAt:BASE*0.95,route:{}}, f=ctx.siegeLineHome(m,BASE,'x',u);
  ok(f.homeAt-f.resolvedAt===Math.round(BASE*0.95*0.9),'a march out at x0.95 still gets the full home bonus (x0.90)'); }
// 4. every march path in server.js goes through the capped helpers - no path reads a march key on its own
{ const raw=k=>(srv.match(new RegExp("WAR_SHRINE\\.pct\\([^)]*'"+k+"'","g"))||[]).length;
  ok(raw('marchPct')===0&&raw('returnMarchPct')===0&&raw('mineMarchPct')===0&&raw('guildMarchPct')===0&&raw('groupMarchPct')===0,'server.js never reads marchPct / returnMarchPct / mine / guild / group march keys outside the capped helpers');
  ok((srv.match(/WAR_SHRINE\.pct\([^)]*'firstMarchPct'/g)||[]).length===1,'Vanguard is read only in shrineMarchMs (to use it up), then capped there');
  const calls=srv.match(/shrineMarchMs\(me,[^\n]*?,now(,sh)?\)/g)||[];
  ok(calls.length===7&&calls.every(c=>c.endsWith(',now,sh)')),'all 7 march launches pass sh (the trip-out factor)',calls);
  ok((srv.match(/\.\.\.\(sh\.shF<1\?\{shF:sh\.shF\}:\{\}\)/g)||[]).length===7,'all 7 launches keep shF on the march');
  const backs=(srv.match(/shrineBackMs\([^)]*\)/g)||[]).filter(b=>!b.includes('now=Date.now('));
  ok(backs.length===5&&backs.every(b=>/sh\.shF\)$|timing\.shF\)$/.test(b)),'every trip home planned at launch is capped with its trip out',backs);
  ok((srv.match(/shrineHomeF\(/g)||[]).length===5,'the 4 recall / turned-away / guard-home paths use shrineHomeF (+ its definition)');
  ok(/const shF=WAR_SHRINE\.marchFactor\(led&&led\.shrine,\['marchPct','groupMarchPct'\]\)/.test(srv),'Group Attack uses the capped factor');
}
// 5. marches already on the road keep their times: the new numbers apply only when a march is planned (or recalled)
{ const routes=srv.split('\n').filter(l=>/arriveAt:now\+travel/.test(l)); ok(routes.length>=4,'arrival times are set once, at launch',routes.length);
  ok(!/shF/.test(fs.readFileSync(path.join(root,'server','war-shrine.js'),'utf8').split('function norm')[1].split('\n}')[0]),'loading a save never touches marches');
  const old={id:'old',depart:1000,arriveAt:1000+BASE*0.3,homeAt:1000+BASE*0.3+BASE*0.15,resolved:false};
  const copy=JSON.parse(JSON.stringify(old)); W.norm(maxed()); ok(JSON.stringify(copy)===JSON.stringify(old),'an old march (70 % off out, 50 % off home) keeps its times');
}
// 6. the patch note says so in every language
{ const feed=JSON.parse(fs.readFileSync(path.join(root,'patchnotes.json'),'utf8')), list=(Array.isArray(feed)?feed:feed.patches||[]).slice(0,30);   /* v1564: the combined releases put more notes on top (1.9.101 is the 11th) */
  const n=list.find(x=>/War Shrine march/.test(x.title||''));
  ok(n&&n.items.some(t=>/at most 30%/.test(t))&&n.items.some(t=>/already on the road keep their times/.test(t))&&n.items.some(t=>/keep your upgrade levels and the Tears of Blood/.test(t)),
    'the patch note: smaller bonuses, at most 30 % all together, marches on the road unchanged, ranks and Tears kept',n);
  const tpl=t=>{ let i=0; return t.replace(/\{[^{}]*\}|<[^>]*>|&#?\w+;|\d+(?:\.\d+)?/g,m=>('{<&'.includes(m[0])?m:'{'+(i++)+'}')); };
  for(const c of ['es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi','en-XA']){
    const pk=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.content.json'),'utf8'));
    ok([n.title,...n.items].every(t=>typeof pk[tpl(t)]==='string'&&pk[tpl(t)].length>0),'  '+c+': the note is translated'); } }
console.log('\ntest_shrine_march_cap_1559: '+P+' passed');
