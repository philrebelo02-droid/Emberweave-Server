'use strict';
// v1513 SHRINE FLAME STEALING (Phil 9 Dec 2026):
//   "When someone breaks your wall they have a 5% chance to take your shrine flame. When someone has your shrine flame everything you get
//    from war shrine is deactivated until you get your flame back. Each player can hold 10 enemy flames. In the utility tree you need to add
//    something about half way that increases rate to take someone shrine flame maxing at 30% chance per hit."
//   "While you are holding someone flame, you earn their blood per hour upgrade perks from their farming upgrades"
//   "The flame is either automatically sent back after 5 days, with a 24 hour protection when returned, the player can send it back ...
//    Or anyone can hit their wall, any damage done to their wall sends back all flames they are holding. If you receive your flame back
//    early, you receive protection on the flame for every hour you had it lost" (1 d 4 h, 2 d 8.5 h, 3 d 13 h, 4 d 19.5 h, 5 d 24 h).
// Part 1 runs the real server.js wall / flame / Group Attack code in a vm with stubbed storage (like test_shrine_dim_1512.js);
// part 2 runs the real server: the holder's Tears on a Shrine visit and "Send back flame" with both players offline.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),net=require('node:net');
const {spawn}=require('node:child_process');
const root=path.join(__dirname,'..');
const W=require(path.join(root,'server','war-shrine.js')), RALLY=require(path.join(root,'server','world-rally.js'));
const src=fs.readFileSync(path.join(root,'server.js'),'utf8').replace(/\r\n/g,'\n');
let P=0; const ok=(c,n,x)=>{ if(!c) console.error('  FAIL '+n+(x!==undefined?' '+JSON.stringify(x):'')); assert.ok(c,n); P++; console.log('  ok   '+n); };
const slice=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i); assert.ok(i>=0&&j>i,'slice '+a); return src.slice(i,j);};
const H=3600000, D=24*H, NOW=1.9e12, F=W.FLAME;

// ---- 1. the rules module ----
ok(F.basePct===5&&F.maxPct===30&&F.holdMax===10&&F.awayMs===5*D,'one config: 5 % base, 30 % max, hold 10, home after 5 days');
{ const want=[[0,0],[12,2],[24,4],[36,6.25],[48,8.5],[60,10.75],[72,13],[84,16.25],[96,19.5],[108,21.75],[120,24],[200,24]];
  ok(want.every(([h,g])=>W.flameGuardMs(h*H)===Math.round(g*H)),'protection by hours lost: 1 d 4 h, 2 d 8.5 h, 3 d 13 h, 4 d 19.5 h, 5 d 24 h, straight line per hour between (36 h -> 6.25 h, 60 h -> 10.75 h)');
  ok(W.flameGuardMs(36*H+59*60000)===W.flameGuardMs(36*H),'counted in whole hours lost'); }
{ const n=W.BY_ID.u_flamethief, wd=W.BY_ID.u_wardrums;
  ok(n&&n.path==='utility'&&n.row===12&&n.col===2&&n.ranks===5&&!n.hub&&n.side,'Flame Thief sits halfway down Utility: row 12, beside WAR DRUMS, 5 levels');
  ok(JSON.stringify(W.NEEDS.u_flamethief)==='[["u_wardrums",1]]'&&W.NODES.every(m=>!W.NEEDS[m.id].some(([id])=>id==='u_flamethief')),'it opens with WAR DRUMS and nothing else needs it');
  ok(W.nextCost(n)===W.ROW_COST[12]&&wd.big,'a level costs a row-12 lane level ('+W.nextCost(n)+' Tears)');
  ok(W.NODES.filter(m=>m.path==='utility').length===55&&new Set(W.NODES.map(m=>m.id)).size===W.NODES.length,'every old upgrade id is unchanged (Utility 54 -> 55)');
  const s=W.fresh(); ok(W.flameChance(s,NOW)===5,'no Flame Thief: 5 %');
  for(let r=1;r<=5;r++){ s.r.u_flamethief=r; ok(W.flameChance(s,NOW)===5+5*r,'Flame Thief '+r+'/5: '+(5+5*r)+' %'); }
  ok(W.flameChance(s,NOW)===30,'max 30 % a hit');
  ok(W.norm(JSON.parse(JSON.stringify({r:{u_flamethief:9,u_wardrums:1}}))).r.u_flamethief===5,'saved ranks are kept and capped'); }
{ const s=W.fresh(); s.r.w_warlord=1; s.r.u_extraassault=1; s.r.u_breach=1; s.r.f_tearwell=5; s.r.u_flamethief=5;
  s.dimUntil=NOW+H; ok(W.pct(s,'attacks',NOW)===0.5,'(a dimmed flame halves bonuses as before)');
  s.fl={by:'X',name:'X',at:NOW-H};
  ok(W.fightAdd(s,'Tank','pvp',NOW).atkPct===0&&W.pct(s,'attacks',NOW)===0&&!W.hasBreach(s,NOW)&&W.flameChance(s,NOW)===5,'stolen: every War Shrine bonus is off, all trees (WARLORD, Extra Assault, Breach, Flame Thief) - the steal beats the dim');
  ok(W.view(s,NOW).flame.away&&W.view(s,NOW).flame.away.name==='X','the view says who holds it');
  ok(W.pct(s,'attacks',NOW+5*D)===1&&!W.flameAway(s,NOW+5*D),'5 days later it is home by itself, bonuses back');
  ok(W.flameGuardUntil(s,NOW+5*D)===NOW-H+5*D+24*H,'and protected 24 h from its return'); }
{ const s=W.fresh(); s.r.f_tearwell=5; s.r.f_sorrowspring=5; s.r.f_tearwarden=5;   // +100 +150 a day, +10 %
  ok(W.flameTph(s)===Math.round(((250+250)*1.1-250)/24*100)/100,'Tears an hour for the holder = the victim\'s Farming upgrade part of the Shrine\'s daily Tears / 24 ('+W.flameTph(s)+')');
  ok(W.flameTph(W.fresh())===0,'no Farming Tears upgrades: 0 an hour'); }
{ const t=W.fresh(); t.day='2026-01-01'; t.fl={by:'X',name:'X',at:Date.parse('2026-01-03T00:00:00Z')};
  ok(W.trickle(t,'2026-01-06',Date.parse('2026-01-06T00:00:00Z'))===2*250,'the Shrine makes no daily Tears on days the flame is away (5 days, 3 away -> 2 paid)'); }

// ---- 2. server.js code in a vm ----
let n=0, seedVal=0;
const ensureLedger=u=>{u.led=u.led||{tears:0}; u.led.shrine=W.norm(u.led.shrine); return u.led;};
const users={};
const host={auto(snaps,foe){ const won=snaps.some(s=>s.win); const u=[...foe.map(s=>[s.key,'enemy',won?0:1,won?0:s.hp]),...snaps.map(s=>[s.key,'ally',won?1:0,won?s.hp:0])]; return {won,digest:JSON.stringify({won,u})}; }};
const ctx=vm.createContext({kingSheltered:()=>false, /* v1547: no World Tree reign */ guildInfirmarySettle(){}, notifyCastleHit(){},   /* v1527 notifications: the defender's ping (server/notify.js) - not part of this check */
  WAR_SHRINE:W, WORLD_RALLY:RALLY, ensureLedger, shrineOf:u=>ensureLedger(u).shrine, ledPlayerLevel:()=>70,
  ledTx(u,src,d){ (u.txs=u.txs||[]).push([src,d]); }, ECON_CAP:{tears:1e9}, nyDayKey:t=>new Date(t||NOW).toISOString().slice(0,10), uid:()=>'id'+(++n), PVP_MAIL_KEEP:200,
  DB:{guilds:{},users}, WORLD_LOCATION:{REGIONS:{r:1},footKeys:()=>['old'],openInRegion:(r)=>({region:r,x:40+(++n),y:40})}, worldBlockedKeys:()=>new Set(),
  pvpDayOf:()=>({n:0}), cityPlunder:()=>null, plunderCarry:()=>0, witchState:()=>null, worldCityMarches:()=>[], srvSeed:()=>seedVal,
  simHost:()=>host, rallyActor:()=>true, rallyErr:c=>({ok:false,code:c}), rallyAttackSnaps:line=>line.snaps,
  rallyMail(u,rec){ if(u){ u.pvpMail=[...(u.pvpMail||[]),{id:'m'+(++n),...rec}]; } }});
vm.runInContext(slice('const WALL_DUR=','const PATRON_COSTS='),ctx);
vm.runInContext(slice('function rallyBattleOutcome(','let _rallyTicking='),ctx);
ctx.cityPlunder=()=>null;
const mk=(id,extra)=>{ const u={id,name:'P'+id,lastSeen:NOW-H,worldLocation:{region:'r',x:1,y:2},wallDur:{pct:100,t:NOW},...(extra||{})}; ensureLedger(u); users[id]=u; return u; };
const mails=(u,k)=>(u.pvpMail||[]).filter(m=>m.kind===k);
const roll=pct=>Math.round(pct*100);   // a seed whose roll is exactly pct
const hit=(a,d,t,seed)=>{ seedVal=seed; return ctx.shrineFlameHit(a,d,10,t,id=>users[id]||null,seed); };

// the seeded roll and the 5 % base
{ ok(W.flameRoll(499)===4.99&&W.flameRoll(500)===5&&W.flameRoll(10499)===4.99,'the roll is the seed as 0.00-99.99');
  const a=mk('A'), d=mk('D');
  let r=hit(a,d,NOW,roll(5)); ok(r&&!r.stolen&&r.chance===5&&r.roll===5,'roll 5.00 at 5 %: kept',r);
  ok(ctx.shrineFlameHit(a,d,0,NOW,()=>null,0)===null,'a hit that does no wall damage rolls nothing');
  r=hit(a,d,NOW,roll(4.99)); ok(r.stolen&&d.led.shrine.fl.by==='A'&&a.led.shrine.held.length===1&&a.led.shrine.held[0].id==='D','roll 4.99 at 5 %: A takes D\'s flame');
  ok(mails(d,'flame-stolen')[0].from==='PA'&&mails(a,'flame-taken')[0].to==='PD','D is told who took it, A that it has it');
  ok(!hit(mk('C'),d,NOW+60000,0).stolen,'a stolen flame cannot be taken again'); }
// Flame Thief to 30 %
{ const a=mk('A2'), d=mk('D2'); a.led.shrine.r.u_wardrums=1; a.led.shrine.r.u_flamethief=5;
  ok(!hit(a,d,NOW,roll(30)).stolen&&hit(a,d,NOW,roll(29.99)).stolen,'Flame Thief 5/5: 29.99 takes it, 30.00 does not'); }
// cap 10
{ const a=mk('A3'); for(let i=0;i<10;i++) ok(hit(a,mk('V'+i),NOW,0).stolen||false,'flame '+(i+1)+' taken');
  const r=hit(a,mk('V10'),NOW,0); ok(!r.stolen&&a.led.shrine.held.length===10&&!users.V10.led.shrine.fl,'the 11th is refused: 10 enemy flames at most'); }
// holder's Tears an hour, paid once
{ const a=mk('A4'), d=mk('D4'); Object.assign(d.led.shrine.r,{f_tearwell:5,f_sorrowspring:5});   // +250 a day -> 10.42 an hour
  hit(a,d,NOW,0); const e=a.led.shrine.held[0]; ok(e.tph===10.42,'held flame earns 10.42 Tears an hour',e);
  d.led.tears=0; let paid=ctx.shrineFlameSettle(a,NOW+10*H).tears;
  ok(paid===104&&a.led.tears===104,'10 h later the holder is paid 104 (10.42 x 10, the part under 1 kept)',paid);
  ok(ctx.shrineFlameSettle(a,NOW+10*H).tears===0,'settling again pays nothing (never twice)');
  ok(ctx.shrineFlameSettle(a,NOW+20*H).tears===104,'the next 10 h pay 104');
  ok(d.led.tears===0&&W.pct(d.led.shrine,'trickleAdd',NOW+H)===0,'the victim gets none of it (all their bonuses are off)');
  // 5-day auto return
  paid=ctx.shrineFlameSettle(a,NOW+6*D).tears;
  ok(a.led.tears===Math.floor(10.42*120+1e-9)&&a.led.shrine.held.length===0,'after 5 days: paid up to day 5 only, the flame is gone from the holder ('+a.led.tears+')');
  ok(mails(a,'flame-gone')[0].why==='time','holder told it went home (5 days)');
  ok(!W.flameAway(d.led.shrine,NOW+5*D)&&W.flameGuardUntil(d.led.shrine,NOW+5*D+H)===NOW+6*D,'victim: home at 5 days with 24 h protection, before any write');
  ctx.shrineFlameSettle(d,NOW+5*D+H); const m=mails(d,'flame-home')[0];
  ok(!d.led.shrine.fl&&d.led.shrine.guard===NOW+6*D&&m&&m.guardMs===24*H&&m.why==='time','victim\'s visit writes it: told it is back, 24 h protection');
  ok(!hit(mk('A5'),d,NOW+6*D-1,0).stolen&&hit(mk('A6'),d,NOW+6*D,0).stolen,'a protected flame cannot be taken; the minute protection ends it can'); }
// send back early
{ const a=mk('A7'), d=mk('D7'); hit(a,d,NOW,0);
  const r=ctx.shrineFlameReturn(a,d,NOW+36*H,'sent','PA7');
  ok(r&&r.guardMs===6.25*H&&d.led.shrine.guard===NOW+36*H+6.25*H&&!d.led.shrine.fl&&a.led.shrine.held.length===0,'sent back after 36 h: home now, 6.25 h protection');
  ok(mails(d,'flame-home')[0].why==='sent'&&mails(a,'flame-gone')[0].why==='sent','both told (sent back)');
  ok(ctx.shrineFlameReturn(a,d,NOW+37*H,'sent','PA7')===null,'sending twice does nothing'); }
// any damage to the holder's wall sends home ALL flames, then the hitter rolls
{ const a=mk('A8'), v=[1,2,3].map(i=>mk('W'+i)); for(const x of v) hit(a,x,NOW,0);
  const b=mk('B8'); const r=hit(b,a,NOW+2*D,roll(50));
  ok(r.returned.length===3&&a.led.shrine.held.length===0&&v.every(x=>!x.led.shrine.fl&&x.led.shrine.guard===NOW+2*D+8.5*H),'B damages A\'s wall: all 3 flames A held go home, each with 8.5 h protection (2 days lost)');
  ok(v.every(x=>mails(x,'flame-home')[0].by==='PB8')&&mails(a,'flame-gone').length===3&&mails(a,'flame-gone')[0].why==='wall','owners told who freed them; A told why');
  ok(!r.stolen&&!a.led.shrine.fl,'then B\'s own roll (50 at 5 %) misses');
  // the victim hitting back frees its own flame
  const c=mk('C8'), e=mk('E8'); hit(c,e,NOW,0); const r2=hit(e,c,NOW+D,0);
  ok(r2.returned[0]==='PE8'&&!e.led.shrine.fl&&e.led.shrine.guard===NOW+D+4*H&&r2.stolen&&c.led.shrine.fl.by==='E8','E hits C, who holds E\'s flame: E\'s flame comes home (4 h) and E takes C\'s'); }
// Group Attack: the leader steals
{ const A=mk('GA',{guildId:'g'}), M=mk('GM',{guildId:'g'}), d=mk('GD',{wallDur:{pct:100,t:NOW}});
  const lines=[['GA',true],['GM',true]].map(([uid,win])=>({uid,marchId:'m'+uid,heroIds:['a1'],snaps:[{key:'a1'+uid,hp:1000,maxHp:1000,win}]}));
  const r={id:'r1',starterId:'GA',guildId:'g',target:{id:'GD',name:d.name},lines,seed:7,departAt:NOW-2000,arriveAt:NOW-1,phase:'marching',homeAt:NOW,travel:1000};
  ctx.rallyDefenders=()=>({d,snaps:[{key:'d1',hp:2000,maxHp:2000}],owners:new Map([['d1','GD']]),bot:false,site:null});
  seedVal=0; const out=ctx.rallyResolve(A,r,id=>users[id],NOW,{});
  ok(out.ok&&r.result.won&&r.result.flame&&r.result.flame.stolen&&d.led.shrine.fl.by==='GA'&&A.led.shrine.held.length===1&&M.led.shrine.held.length===0,'a won Group Attack that damages the wall: the leader takes the flame',r.result); }
// the castle route wires it
ok(/const flameHit=won&&!d\.isNpc&&hit\.drop>0\?shrineFlameHit\(me,d,hit\.drop,battleAt,id=>flameSet\.has\(id\)\?DB\.users\[id\]:null,srvSeed\('shrineflame',me\.id,march\.id\)\)/.test(src),'castle attacks roll after the wall hit, the held flames\' owners staged with the fight');
ok(/garrisonIds\.concat\(flameIds/.test(src),'the castle owner\'s held-flame owners commit with the castle attack');

// ---- 3. the real server: Tears on a Shrine visit, Send back flame, both players offline ----
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-flame-')), dbFile=path.join(tmp,'db.json'), sleep=ms=>new Promise(r=>setTimeout(r,ms));
let port,base,child,log='';
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,
    ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,NODE_ENV:'test',SIM_WORKERS:'0',SERVER_SECRET:'test-flame',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  child.stderr.on('data',d=>{log=(log+d).slice(-3000);});
  for(const t=Date.now();Date.now()-t<30000&&child.exitCode===null;){try{if((await fetch(base+'/health')).ok)return;}catch(e){}await sleep(75);} throw Error('server readiness: '+log); }
async function stop(){if(!child)return;if(child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}child=null;}
const req=async(route,who,payload)=>(await fetch(base+route,{method:payload?'POST':'GET',headers:{'content-type':'application/json','x-token':who?.token||''},body:payload?JSON.stringify(payload):undefined})).json();
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function edit(fn){await sleep(400);await stop();const db=disk();fn(db);fs.writeFileSync(dbFile,JSON.stringify(db));await start();}
(async()=>{
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const reg=async nm=>{ const r=await req('/api/register',null,{name:nm,pass:'Fixture123'}); assert(r.token,JSON.stringify(r)); const a={id:r.profile.id,token:r.token}; await req('/api/ledger',a); return a; };
  const a=await reg('FlameHold'), v=await reg('FlameOwner');
  const t0=Date.now()-36*H;
  await edit(db=>{ const A=db.users[a.id], V=db.users[v.id]; A.led.px=1e12; V.led.px=1e12; A.led.tears=0; V.led.tears=0;
    V.led.shrine={r:{f_prospector:1,f_tearwell:5,f_sorrowspring:5,w_bloodoath:1},dimUntil:0,day:'',fl:{by:a.id,name:'FlameHold',at:t0},guard:0,held:[]};
    A.led.shrine={r:{},dimUntil:0,day:'',held:[{id:v.id,name:'FlameOwner',at:t0,tph:10.42,paid:t0,frac:0}]};
    A.lastSeen=V.lastSeen=Date.now()-2*D; });
  let g=await req('/api/shrine',a);
  ok(g.ok&&g.flameTears===Math.floor(10.42*36)&&g.tears===Math.floor(10.42*36),'GET /api/shrine pays the holder 36 h x 10.42 = '+Math.floor(10.42*36)+' Tears',{ft:g.flameTears,t:g.tears});
  ok(g.shrine.flame.held.length===1&&g.shrine.flame.held[0].name==='FlameOwner'&&g.shrine.flame.held[0].tph===10.42&&g.shrine.flame.chance===5,'the view lists the held flame (name, Tears an hour) and the 5 % chance');
  g=await req('/api/shrine',a); ok(g.flameTears===0&&g.tears===Math.floor(10.42*36),'a second visit pays nothing more');
  const gv=await req('/api/shrine',v);
  ok(gv.shrine.flame.away&&gv.shrine.flame.away.name==='FlameHold'&&gv.trickled===0,'the owner sees who holds it; no Shrine Tears while it is away');
  const bad=await req('/api/shrine/flame/send',v,{id:a.id,requestId:'x1'}); ok(!bad.ok&&/do not hold/.test(bad.error),'you cannot send back a flame you do not hold');
  const s1=await req('/api/shrine/flame/send',a,{id:v.id,requestId:'s1'});
  ok(s1.ok&&s1.shrine.flame.held.length===0&&s1.sent.guardMs===6.25*H,'Send back flame after 36 h: gone from the holder, 6.25 h protection',s1);
  const s2=await req('/api/shrine/flame/send',a,{id:v.id,requestId:'s1'}); ok(s2.ok,'a retried request answers the same');
  await sleep(500); const db=disk(), V=db.users[v.id].led.shrine, A=db.users[a.id];
  ok(!V.fl&&V.guard>Date.now()+6*H&&V.guard<=Date.now()+6.25*H+60000,'saved: the owner (offline) has the flame back and its protection');
  ok((db.users[v.id].pvpMail||[]).some(m=>m.kind==='flame-home'&&m.why==='sent')&&(A.pvpMail||[]).some(m=>m.kind==='flame-gone'&&m.why==='sent'),'both get war mail');
  const gv2=await req('/api/shrine',v); ok(!gv2.shrine.flame.away&&gv2.shrine.flame.guardUntil>Date.now(),'the owner\'s Shrine shows it home and protected');
  await stop(); fs.rmSync(tmp,{recursive:true,force:true});
  console.log('\n'+P+' passed');
})().catch(async e=>{ console.error(e); console.error(log); await stop(); process.exit(1); });
