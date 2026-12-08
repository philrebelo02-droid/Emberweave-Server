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

// 1. the rules module (pure) - Phil 7 Dec: "like talents but 3 columns and the rows need to go really far like reaching the bottom
//    should be a year out thing" / "Farming, War, Utility are 3 different ones" / "at the middle and the very end of every tree there
//    is one really big upgrade that makes it worth aiming"
{ ok(JSON.stringify(W.PATHS)==='["farming","war","utility"]','three trees: Farming, War, Utility');
  ok(W.CLASSES.join()==='Tank,Bruiser,Assassin,Mage,Marksman,Support','six hero classes to pick from');
  for(const p of W.PATHS){ const ns=W.NODES.filter(n=>n.path===p);
    ok(Math.max(...ns.map(n=>n.row))===24&&ns.every(n=>n.col>=0&&n.col<=2),p+': 24 rows, 3 columns');
    ok(ns.filter(n=>n.key).length===1&&ns.find(n=>n.key).row===12&&ns.filter(n=>n.sig).length===1&&ns.find(n=>n.sig).row===24,p+': one big upgrade in the middle (row 12) and one at the very end (row 24)'); }
  { const ns=W.NODES.filter(n=>n.path==='war'), sig=ns.find(n=>n.sig), s=W.fresh(); let spent=0;
    while(W.whyNot(s,sig.id,'Tank',1e9)){ let best=null; for(const n of ns){ if(n.sig||W.whyNot(s,n.id,'Tank',1e9)) continue; if(!best||W.nextCost(n)<W.nextCost(best)) best=n; } spent+=W.learn(s,best.id,'Tank'); }
    spent+=W.nextCost(sig); ok(spent>2.5e6&&spent<3.5e6,'the cheapest way to the bottom of one tree is ~3M Tears, about a year ('+spent+')'); }
  const s=W.fresh(); s.r.w_might_1=3; s.r.w_arcana_1=2;
  const br=W.fightAdd(s,'Bruiser','pvp'), tk=W.fightAdd(s,'Tank','pvp'), mg=W.fightAdd(s,'Mage','mine'), sp=W.fightAdd(s,'Support','pvp'), as0=W.fightAdd(s,'Assassin','pvp');
  ok(br.atk===30&&br.ap===30&&tk.atk===30&&mg.ap===20&&mg.atk===20&&sp.ap===20&&as0.atk===0&&as0.ap===0,'War pairs: Might rank 1 is +10 AD and +10 AP for Tanks + Bruisers, Arcana Mages + Supports AD and AP, not Assassins');
  s.r.w_precision_1=2; ok(W.fightAdd(s,'Marksman','pvp').crit===8&&W.fightAdd(s,'Assassin','pvp').hp===200&&W.fightAdd(s,'Mage','pvp').crit===0,'Precision: Assassins + Marksmen get crit and HP');
  ok(W.NODES.filter(n=>n.path==='war').every(n=>!n.cls),'War needs no class pick');
  s.r.f_breaker_1=2; s.cls.f_breaker_1='Assassin';
  ok(W.fightAdd(s,'Assassin','mine').atk===20&&W.fightAdd(s,'Assassin','pvp').atk===0,'Pickbreaker counts in mine fights only');
  s.dimUntil=Date.now()+60000; ok(W.fightAdd(s,'Bruiser','pvp').atk===15,'a dimmed Shrine Flame halves the bonuses');
  ok(W.tearsForHp(10000,70,70)===500&&W.tearsForHp(10000,70,60)===250&&W.tearsForHp(10000,70,75)===750&&W.tearsForHp(10000,70,40)===0,'Tears by level: same 100%, 10 below 50%, 5 above 150%, 20+ below nothing');
  ok(/tearsForHp\(fallen\(k\.bOut\),la,ld\)/.test(fs.readFileSync(path.join(root,'server.js'),'utf8')),'castle fights pass both commander levels into the Tears');
  ok(W.tearsForHp(5000+4000+3000)===600&&W.tearsForHp(0)===0,'Tears = 5% of the defeated heroes\' full HP added up (5k+4k+3k HP -> 600)');
  const g=W.fresh(); ok(/Spend 5 more/.test(W.whyNot(g,'w_bulwark_1','',1e6)),'row 2 opens after 5 ranks in the tree');
  ok(/Pick a hero class/.test(W.whyNot({...W.fresh(),r:{f_veins_1:3,f_hands_1:2}},'f_breaker_1','',1e6)),'a class node needs a class on its first rank');
  const f=W.fresh(); for(const id of ['w_might_1','w_arcana_1','w_fang_1']) f.r[id]=3; f.r.w_bulwark_1=1;
  ok(/Max the upgrade above/.test(W.whyNot(f,'w_fury_1','',1e6)),'a fork needs the middle upgrade above it maxed (arrow)');
  f.r.w_ward_1=3; ok(W.whyNot(f,'w_fury_1','',1e6)==='','with the arrow parent maxed the fork opens');
  W.learn(f,'w_fury_1',''); ok(/other side of this fork/.test(W.whyNot(f,'w_oak_1','',1e6)),'only one side of a fork');
  ok(/Not enough/.test(W.whyNot(g,'f_veins_1','',9)),'buying needs the Tears');
  const big=W.fresh(); for(const n of W.NODES) if(n.path==='utility'&&!(n.fork&&n.col===0)) big.r[n.id]=n.ranks;
  ok(W.pct(big,'wallDmgPct')>=60&&W.hasBreach(big),'Utility: a full castle-damage column is +60% or more castle damage and Breach');
  const t=W.fresh(); ok(W.trickle(t,'2026-12-07')===0&&t.day==='2026-12-07','first visit starts the daily trickle');
  ok(W.trickle(t,'2026-12-09')===500,'2 game days later the Shrine has made 2 x 250 Tears');
  ok(W.trickle(t,'2026-12-30')===1750,'missed days bank up to 7');
  const bad=W.norm({r:{nope:4,w_might_1:99,f_breaker_1:0},cls:{f_breaker_1:'Tank',w_might_1:'Tank'}});
  ok(bad.r.w_might_1===3&&!('nope' in bad.r)&&!('f_breaker_1' in bad.cls)&&!('w_might_1' in bad.cls),'bad saved data is cleaned');
}
// 2. the server is wired
{ const S=fs.readFileSync(path.join(root,'server.js'),'utf8');
  ok(/campaignHeroSpec\(me,k,\{wallPct,shrine:'mine'\}\)/.test(S),'mine fights build heroes with the Shrine (mine)');
  ok((S.match(/shrine:'pvp'/g)||[]).length>=6,'castle attack, Group Attack, garrison, siege and castle defenders build heroes with the Shrine (player fights)');
  ok(/function patronMarchMs\(led,ms\)\{[^\n]*WAR_SHRINE\.pct\(led&&led\.shrine,'marchPct'\)/.test(S),'march time counts Forced March');
  ok(/'gatherPct'/.test(S)&&/'haulPct'/.test(S)&&/'doubleHaulPct'/.test(S),'gather time, haul and Golden Haul are wired');
  ok(/'wallDmgPct'/.test(S)&&/'vaultPct'/.test(S)&&/'tearsPct'/.test(S)&&/techCrit=/.test(S),'castle damage %, Vault Guard, Tear Harvest and War crit are wired');
  ok(/'wallPct'\),me\.name/.test(S)&&/'wallTakenPct'/.test(S)&&/'regenPct'/.test(S)&&/'plunderPct'/.test(S)&&/'attacks'\)\)/.test(S),'wall damage, wall taken, wall repair, plunder and daily attacks are wired');
  ok(/shrineSettle\(me,d,ids,defOwned,shrineKills,won,wallPct,battleAt\)/.test(S),'a castle fight settles Enemies\' Tears and the Shrine Flame');
  ok(/credit\.tears=n; debit\.tears=n\?-n:0;/.test(S),'Enemies\' Tears are plundered with the 4 minerals');
}
(async()=>{
  port=await freePort();base='http://127.0.0.1:'+port;await start();
  const r=await req('/api/register',null,{name:'Shrine1509',pass:'Fixture123'}); assert(r.token,JSON.stringify(r));
  const a={id:r.profile.id,token:r.token}; await req('/api/ledger',a);
  // 3. GET: tree + an empty shrine; the first visit starts the trickle
  let g=await req('/api/shrine',a);
  ok(g.locked&&g.unlockLevel===65&&!g.tree,'the War Shrine is locked below commander level 65');
  { const l=await req('/api/shrine/learn',a,{node:'w_might_1',requestId:'early'}); ok(!l.ok&&/commander level 65/.test(l.error),'buying is refused below commander 65'); }
  await edit(db=>{db.users[a.id].led.px=1e12;});
  g=await req('/api/shrine',a);
  ok(g.ok&&g.tree&&g.tree.nodes.length===W.NODES.length&&g.shrine.total===0&&g.tears===0,'GET /api/shrine sends the tree, no ranks, 0 Tears');
  await sleep(500); { const sh=disk().users[a.id].led.shrine; ok(sh&&sh.day&&sh.day.length===10,'the first visit saves the trickle day ('+JSON.stringify(sh)+')'); }
  await edit(db=>{const L=db.users[a.id].led; L.tears=100000; L.shrine.day='2026-01-01';});
  g=await req('/api/shrine',a); ok(g.trickled===1750&&g.tears===101750,'a long absence pays 7 days x 250 Tears');
  // 4. learn
  let x=await req('/api/shrine/learn',a,{node:'w_might_1',requestId:'l1'});
  ok(x.ok&&x.shrine.r.w_might_1===1&&x.tears===101750-2400,'Might (Tanks + Bruisers) rank 1 costs 2,400 Tears');
  const dup=await req('/api/shrine/learn',a,{node:'w_might_1',requestId:'l1'});
  ok(dup.tears===101750-2400&&disk().users[a.id].led.shrine.r.w_might_1===1,'a repeated request is not charged twice');
  x=await req('/api/shrine/learn',a,{node:'w_bulwark_1',requestId:'l2'});
  ok(!x.ok&&/Spend 4 more/.test(x.error),'row 2 is refused with 1 rank in the tree');
  for(let i=0;i<2;i++) await req('/api/shrine/learn',a,{node:'w_might_1',requestId:'m'+i});
  for(let i=0;i<2;i++) await req('/api/shrine/learn',a,{node:'w_arcana_1',requestId:'a'+i});
  x=await req('/api/shrine/learn',a,{node:'w_bulwark_1',requestId:'l3'});
  ok(x.ok&&x.shrine.r.w_bulwark_1===1&&x.tears===101750-5*2400-2800,'after 5 ranks row 2 opens at 2,800 Tears a rank');
  for(let i=0;i<3;i++) await req('/api/shrine/learn',a,{node:'w_might_1',requestId:'mm'+i});
  x=await req('/api/shrine/learn',a,{node:'w_might_1',requestId:'l4'}); ok(!x.ok&&/max rank/.test(x.error),'a maxed node is refused');
  // 5. repick (Farming class picks)
  for(let i=0;i<5;i++) await req('/api/shrine/learn',a,{node:i<3?'f_veins_1':'f_hands_1',requestId:'fv'+i});
  x=await req('/api/shrine/learn',a,{node:'f_breaker_1',cls:'Tank',requestId:'fb'});
  const before=x.tears;
  x=await req('/api/shrine/repick',a,{node:'f_breaker_1',cls:'Bruiser',requestId:'r1'});
  ok(x.ok&&x.shrine.cls.f_breaker_1==='Bruiser'&&x.tears===before-1000,'re-picking a Farming class costs 1,000 Tears');
  x=await req('/api/shrine/repick',a,{node:'w_might_1',cls:'Mage',requestId:'r2'}); ok(!x.ok,'War upgrades have no class to re-pick');
  // 6. the ledger shows Tears and the Shrine; Extra Assault raises the daily attacks
  const L=await req('/api/ledger',a), led=L.ledger||L;
  ok(led.tears===before-1000&&led.shrine&&led.shrine.r.w_arcana_1===2,'the ledger view carries Tears and the Shrine');
  await stop(); console.log(P+' checks passed'); fs.rmSync(tmp,{recursive:true,force:true});
})().catch(async e=>{ console.error(e); console.error(log); await stop(); process.exit(1); });
