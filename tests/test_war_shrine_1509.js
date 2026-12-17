'use strict';
// v1509 War Shrine (Phil 7 Dec 2026): "I need you to have a farming, war, and 1 more section for the war shrine. It's like the talent tree
// but its world map specifically" / "It does stats for specific classes you choose" / "Let's go, farming, offense utility" /
// "You buy the upgrades with enemies tears" / "The stronger the enemy is in comparison to you the more tears you get".
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const root=path.join(__dirname,'..'), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-shrine-'));
const dbFile=path.join(tmp,'db.json'), sleep=ms=>new Promise(r=>setTimeout(r,ms));
const W=require(path.join(root,'server','war-shrine.js'));
let port,base,child,log='',P=0;
const ok=(c,n)=>{assert.ok(c,n);P++;console.log('  ok   '+n);};
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){
  child=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,
    ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,NODE_ENV:'test',SIM_WORKERS:'0',SERVER_SECRET:'test-shrine',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  child.stderr.on('data',d=>{log=(log+d).slice(-3000);});
  for(const t=Date.now();Date.now()-t<30000&&child.exitCode===null;){try{if((await fetch(base+'/health')).ok)return;}catch(e){}await sleep(75);}
  throw Error('server readiness: '+log);
}
async function stop(){if(!child)return;if(child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}child=null;}
async function req(route,who,payload){
  const r=await fetch(base+route,{method:payload?'POST':'GET',headers:{'content-type':'application/json','x-token':who?.token||''},body:payload?JSON.stringify(payload):undefined});
  return r.json();
}
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function edit(fn){await sleep(400);await stop();const db=disk();fn(db);fs.writeFileSync(dbFile,JSON.stringify(db));await start();}

// 1. the rules module (pure) - v5c (Phil 8 Dec "This is better"): hub-and-lane trees, every upgrade different, 3 trees x 24 rows,
//    big hubs in the middle (row 12) and at the very end (row 24); bottom of one tree ~ a year of Tears.
{ ok(JSON.stringify(W.PATHS)==='["farming","war","utility"]','three trees: Farming, War, Utility');
  ok(W.NODES.length===163&&new Set(W.NODES.map(n=>n.name)).size===163,'163 upgrades (v1513: + Flame Thief), every one with its own name');
  for(const p of W.PATHS){ const ns=W.NODES.filter(n=>n.path===p), hubs=ns.filter(n=>n.hub);
    ok(Math.max(...ns.map(n=>n.row))===24&&ns.every(n=>n.col>=0&&n.col<=2)&&ns.length===(p==='utility'?55:54),p+': 24 rows, 3 columns, '+(p==='utility'?'55 upgrades (v1513: Flame Thief beside WAR DRUMS)':'54 upgrades'));
    ok(hubs.length===9&&hubs.every(n=>n.col===1&&n.ranks===1)&&ns.filter(n=>!n.hub).every(n=>n.ranks===5),p+': 9 hubs (1 level), lane upgrades have 5 levels');
    ok(hubs.filter(n=>n.big).map(n=>n.row).join()==='12,24',p+': one BIG hub in the middle (row 12) and one at the very end (row 24)');
    let bottom=0; for(const n of ns) bottom+=W.nextCost(n)*(n.hub?1:2);
    ok(bottom>600000&&bottom<800000,p+': the cheapest way to the bottom is ~700k Tears, about a year ('+bottom+')'); }
  ok(W.BY_ID.w_warlord.big&&W.BY_ID.w_conqueror.big&&W.BY_ID.f_motherlode.big&&W.BY_ID.f_midas.big&&W.BY_ID.u_wardrums.big&&W.BY_ID.u_breach.big,'the six big hubs are Warlord, Conqueror, Mother Lode, Midas, War Drums, Breach');
  // Phil 8 Dec: "The wall repair ones need a nerf. 40% plus twice as fast is too strong"
  { const s=W.fresh(); for(const id of ['u_mason','u_rebuild','u_stonewright','u_unbreakablewall']) s.r[id]=5;
    ok(W.pct(s,'regenPct')===35,'wall repair: Mason 5 + Rebuild 8 + Stonewright 10 + Unbreakable Wall 12 = 35% faster at max'); }
  // gating
  { const g=W.fresh();
    ok(W.whyNot(g,'w_bloodoath','',1e9)==='','row 1 hub opens first');
    ok(/Unlock Blood Oath/.test(W.whyNot(g,'w_stonehide','',1e9)),'lanes under a hub need the hub');
    W.learn(g,'w_bloodoath'); ok(W.whyNot(g,'w_stonehide','',1e9)===''&&W.whyNot(g,'w_lifebloom','',1e9)==='','with the hub owned all three lanes open');
    ok(/Raise Stonehide to level 2/.test(W.whyNot(g,'w_warbrand','',1e9)),'a lane upgrade needs the one above it at level 2');
    W.learn(g,'w_stonehide'); W.learn(g,'w_stonehide'); ok(W.whyNot(g,'w_warbrand','',1e9)===''&&W.whyNot(g,'w_spellfire','',1e9)!=='','its own column opens, the next column stays shut');
    for(const id of ['w_lifebloom','w_fleetfoot']){ W.learn(g,id); W.learn(g,id); } W.learn(g,'w_warbrand'); W.learn(g,'w_warbrand'); W.learn(g,'w_spellfire');
    ok(/all three upgrades above to level 2/.test(W.whyNot(g,'w_battlehymn','',1e9)),'a hub needs all three lane upgrades above at level 2');
    W.learn(g,'w_spellfire'); for(const _ of [1,2]) W.learn(g,'w_keenedge'); ok(W.whyNot(g,'w_battlehymn','',1e9)==='','then the hub opens');
    ok(/Not enough/.test(W.whyNot(g,'w_battlehymn','',9)),'buying needs the Tears');
    for(let i=0;i<5;i++) if(W.rank(g,'w_stonehide')<5) W.learn(g,'w_stonehide'); ok(/max rank/.test(W.whyNot(g,'w_stonehide','',1e9)),'a maxed upgrade is refused'); }
  // War columns are class pairs (Phil 7 Dec 22:15) and give AD + AP (22:25)
  { const s=W.fresh(); s.r.w_warbrand=5; s.r.w_spellfire=1; s.r.w_keenedge=5; s.r.w_bloodoath=1;
    const tk=W.fightAdd(s,'Tank','pvp'), br=W.fightAdd(s,'Bruiser','mine'), mg=W.fightAdd(s,'Mage','pvp'), as=W.fightAdd(s,'Assassin','pvp');
    ok(tk.atk===120&&tk.ap===120&&br.atk===120&&mg.atk===30&&mg.ap===30&&as.atk===150,'War pairs: Warbrand max +120 AD/AP for Tanks + Bruisers, Spellfire level 1 = a fifth of 150 for Mages + Supports');
    ok(tk.hp===500&&mg.hp===500,'Blood Oath gives every hero +500 HP');
    s.r.w_deadeye=5; ok(W.fightAdd(s,'Marksman','pvp').crit===120&&W.fightAdd(s,'Support','pvp').crit===0,'Deadeye +6% crit (120 rating) for Assassins + Marksmen only');
    s.r.w_warlord=1; ok(W.fightAdd(s,'Marksman','pvp').atkPct===10&&W.fightAdd(s,'Marksman','pvp').hpPct===10,'WARLORD +10% AD, AP and HP for every hero');
    s.dimUntil=Date.now()+60000; ok(W.fightAdd(s,'Tank','pvp').atk===60,'a dimmed Shrine Flame halves the bonuses'); }
  { const s=W.fresh(); s.r.f_pickbreaker=5; s.r.w_veteranscars=1;
    ok(W.fightAdd(s,'Mage','mine').atk===100&&W.fightAdd(s,'Mage','pvp').atk===0,'Pickbreaker counts in mine fights only');
    ok(W.fightAdd(s,'Mage','pvp').dmgTaken===5&&W.fightAdd(s,'Mage','mine').dmgTaken===0,'Veteran Scars counts against players only'); }
  ok(W.NODES.filter(n=>n.wired).length===163,'v1510: '+W.NODES.filter(n=>n.wired).length+' of 163 upgrades use effects the game already runs');
  ok(W.tearsForHp(10000,70,70)===500&&W.tearsForHp(10000,70,60)===250&&W.tearsForHp(10000,70,75)===750&&W.tearsForHp(10000,70,40)===0,'Tears by level: same 100%, 10 below 50%, 5 above 150%, 20+ below nothing');
  ok(/tearsForHp\(fallen\(k\.bOut\),la,ld\)/.test(fs.readFileSync(path.join(root,'server.js'),'utf8')),'castle fights pass both commander levels into the Tears');
  ok(W.tearsForHp(5000+4000+3000)===600&&W.tearsForHp(0)===0,'Tears = 5% of the defeated heroes\' full HP added up (5k+4k+3k HP -> 600)');
  { const big=W.fresh(); for(const n of W.NODES) if(n.path==='utility') big.r[n.id]=n.ranks;
    ok(W.pct(big,'wallDmgPct')===50&&W.pct(big,'wallPct')===0&&W.pct(big,'wallTakenPct')===30&&W.hasBreach(big)&&W.pct(big,'attacks')===3,'Utility full: +50% of the base castle hit (v1560, was +150% and +11 points), -30% wall damage taken (was -55%), Breach, +3 attacks a day'); }
  const t=W.fresh(); ok(W.trickle(t,'2026-12-07')===0&&t.day==='2026-12-07','first visit starts the daily trickle');
  ok(W.trickle(t,'2026-12-09')===500,'2 game days later the Shrine has made 2 x 250 Tears');
  ok(W.trickle(t,'2026-12-30')===1750,'missed days bank up to 7');
  t.r.f_tearwell=5; ok(W.trickle(t,'2026-12-31')===350,'Tear Well at max adds +100 a day');
  const bad=W.norm({r:{nope:4,w_warbrand:99,f_deepveins:0},cls:{w_warbrand:'Tank'}});
  ok(bad.r.w_warbrand===5&&!('nope' in bad.r)&&!('f_deepveins' in bad.r)&&!('cls' in bad),'bad or old saved data is cleaned');
}
// 2. the server is wired
{ const S=fs.readFileSync(path.join(root,'server.js'),'utf8');
  ok(/campaignHeroSpec\(me,k,\{wallPct,shrine:'mine'(,at:node)?\}\)/.test(S),'mine fights build heroes with the Shrine (mine)');
  ok((S.match(/shrine:'pvp'/g)||[]).length>=6,'castle attack, Group Attack, garrison, siege and castle defenders build heroes with the Shrine (player fights)');
  ok(/function shrineMarchMs\(u,ms,kind,now=Date\.now\(\),out\)\{[^\n]*\n[^\n]*keys=\['marchPct',k\]/.test(S),'march time counts Forced March (v1559: in shrineMarchMs, under the 30 % cap)');
  ok(/'gatherPct'/.test(S)&&/'haulPct'/.test(S)&&/'doubleHaulPct'/.test(S),'gather time, haul and Golden Haul are wired');
  ok(/'wallDmgPct'/.test(S)&&/'vaultPct'/.test(S)&&/'tearsPct'/.test(S)&&/techCrit=/.test(S),'castle damage %, Vault Guard, Tear Harvest and War crit are wired');
  ok(/wallHit\(d,ids\.length,battleAt,ledPlayerLevel\(ensureLedger\(me\)\),0,me\.name/.test(S)&&/hit\.mult=shrineBreach\(me,battleAt\)/.test(S)&&/'wallTakenPct'/.test(S)&&/'regenPct'/.test(S)&&/'plunderPct'/.test(S)&&/'attacks'\)\)/.test(S),'wall damage, wall taken, wall repair, plunder and daily attacks are wired');
  ok(/shrineSettle\(me,d,ids,defOwned,shrineKills,won,wallPct,battleAt\)/.test(S),'a castle fight settles Tears of Blood and the Shrine Flame');
  ok(/credit\.tears=n; debit\.tears=n\?-n:0;/.test(S),'Tears of Blood are plundered with the 4 minerals');
}
(async()=>{
  port=await freePort();base='http://127.0.0.1:'+port;await start();
  const r=await req('/api/register',null,{name:'Shrine1509',pass:'Fixture123'}); assert(r.token,JSON.stringify(r));
  const a={id:r.profile.id,token:r.token}; await req('/api/ledger',a);
  // 3. GET: tree + an empty shrine; the first visit starts the trickle
  let g=await req('/api/shrine',a);
  ok(g.locked&&g.unlockLevel===65&&!g.tree,'the War Shrine is locked below commander level 65');
  { const l=await req('/api/shrine/learn',a,{node:'w_bloodoath',requestId:'early'}); ok(!l.ok&&/commander level 65/.test(l.error),'buying is refused below commander 65'); }
  await edit(db=>{db.users[a.id].led.px=1e12;});
  g=await req('/api/shrine',a);
  ok(g.ok&&g.tree&&g.tree.nodes.length===W.NODES.length&&g.shrine.total===0&&g.tears===0,'GET /api/shrine sends the tree, no ranks, 0 Tears');
  await sleep(500); { const sh=disk().users[a.id].led.shrine; ok(sh&&sh.day&&sh.day.length===10,'the first visit saves the trickle day ('+JSON.stringify(sh)+')'); }
  await edit(db=>{const L=db.users[a.id].led; L.tears=100000; L.shrine.day='2026-01-01';});
  g=await req('/api/shrine',a); ok(g.trickled===1750&&g.tears===101750,'a long absence pays 7 days x 250 Tears');
  // 4. learn
  const c1=W.nextCost(W.BY_ID.w_bloodoath), c2=W.nextCost(W.BY_ID.w_stonehide);
  let x=await req('/api/shrine/learn',a,{node:'w_bloodoath',requestId:'l1'});
  ok(x.ok&&x.shrine.r.w_bloodoath===1&&x.tears===101750-c1,'Blood Oath (row 1 hub) costs '+c1+' Tears');
  const dup=await req('/api/shrine/learn',a,{node:'w_bloodoath',requestId:'l1'});
  ok(dup.tears===101750-c1&&disk().users[a.id].led.shrine.r.w_bloodoath===1,'a repeated request is not charged twice');
  x=await req('/api/shrine/learn',a,{node:'w_warbrand',requestId:'l2'});
  ok(!x.ok&&/Raise Stonehide to level 2/.test(x.error),'row 3 is refused until the lane above is level 2');
  for(let i=0;i<2;i++) await req('/api/shrine/learn',a,{node:'w_stonehide',requestId:'s'+i});
  x=await req('/api/shrine/learn',a,{node:'w_warbrand',requestId:'l3'});
  ok(x.ok&&x.shrine.r.w_warbrand===1&&x.tears===101750-c1-2*c2-W.nextCost(W.BY_ID.w_warbrand),'then Warbrand opens at '+W.nextCost(W.BY_ID.w_warbrand)+' Tears a level');
  for(let i=0;i<3;i++) await req('/api/shrine/learn',a,{node:'w_stonehide',requestId:'ss'+i});
  x=await req('/api/shrine/learn',a,{node:'w_stonehide',requestId:'l4'}); ok(!x.ok&&/max rank/.test(x.error),'a maxed upgrade is refused');
  // 5. no class re-pick in v5c (War lanes are fixed pairs)
  { const r2=await fetch(base+'/api/shrine/repick',{method:'POST',headers:{'content-type':'application/json','x-token':a.token},body:JSON.stringify({node:'w_warbrand',cls:'Mage',requestId:'r1'})});
    ok(r2.status===404||!(await r2.json().catch(()=>({}))).ok,'there is no class re-pick any more'); }
  const before=(await req('/api/shrine',a)).tears;
  // 6. the ledger shows Tears and the Shrine; Extra Assault raises the daily attacks
  const L=await req('/api/ledger',a), led=L.ledger||L;
  ok(led.tears===before&&led.shrine&&led.shrine.r.w_stonehide===5,'the ledger view carries Tears and the Shrine');
  await stop(); console.log(P+' checks passed'); fs.rmSync(tmp,{recursive:true,force:true});
})().catch(async e=>{ console.error(e); console.error(log); await stop(); process.exit(1); });
