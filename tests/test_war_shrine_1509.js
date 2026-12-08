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

// 1. the rules module (pure)
{ ok(JSON.stringify(W.PATHS)==='["farming","offense","utility"]','three paths: Farming, Offense, Utility');
  ok(W.CLASSES.join()==='Tank,Bruiser,Assassin,Mage,Marksman,Support','six hero classes to pick from');
  const s=W.fresh(); s.r.o_might1=5; s.cls.o_might1='Assassin'; s.r.o_arc1=2; s.cls.o_arc1='Mage';
  const as=W.fightAdd(s,'Assassin','pvp'), tk=W.fightAdd(s,'Tank','pvp'), mg=W.fightAdd(s,'Mage','mine');
  ok(as.atk===30&&as.ap===0&&tk.atk===0&&tk.ap===0&&mg.ap===12,'Offense adds flat AD / AP only to the picked class (Assassin +30 AD, Mage +12 AP, Tank 0)');
  s.r.f_break=2; s.cls.f_break='Tank';
  ok(W.fightAdd(s,'Tank','mine').atk===16&&W.fightAdd(s,'Tank','pvp').atk===0,'Guard Breaker counts in mine fights only');
  s.dimUntil=Date.now()+60000; ok(W.fightAdd(s,'Assassin','pvp').atk===15,'a dimmed Shrine Flame halves the bonuses');
  ok(W.tearsForHp(5000+4000+3000)===600&&W.tearsForHp(0)===0,'Tears = 5% of the defeated heroes\' full HP added up (5k+4k+3k HP -> 600)');
  const g=W.fresh(); ok(/Spend 10 more/.test(W.whyNot(g,'o_might2','Tank',999)),'tier 2 opens after 10 ranks in the path');
  ok(/Pick a hero class/.test(W.whyNot(g,'o_might1','',999)),'a class node needs a class on its first rank');
  ok(/Max every other/.test(W.whyNot(g,'u_breach','',999)),'a capstone needs every other rank in its path');
  ok(/Not enough/.test(W.whyNot(g,'f_veins','',9)),'buying needs the Tears');
  const t=W.fresh(); ok(W.trickle(t,'2026-12-07')===0&&t.day==='2026-12-07','first visit starts the daily trickle');
  ok(W.trickle(t,'2026-12-09')===500,'2 game days later the Shrine has made 2 x 250 Tears');
  ok(W.trickle(t,'2026-12-30')===1750,'missed days bank up to 7');
}
// 2. the server is wired
{ const S=fs.readFileSync(path.join(root,'server.js'),'utf8');
  ok(/campaignHeroSpec\(me,k,\{wallPct,shrine:'mine'\}\)/.test(S),'mine fights build heroes with the Shrine (mine)');
  ok((S.match(/shrine:'pvp'/g)||[]).length>=6,'castle attack, Group Attack, garrison, siege and castle defenders build heroes with the Shrine (player fights)');
  ok(/function patronMarchMs\(led,ms\)\{[^\n]*WAR_SHRINE\.pct\(led&&led\.shrine,'marchPct'\)/.test(S),'march time counts Forced March');
  ok(/'gatherPct'/.test(S)&&/'haulPct'/.test(S)&&/'doubleHaulPct'/.test(S),'gather time, haul and Golden Haul are wired');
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
  ok(g.ok&&g.tree&&g.tree.nodes.length===W.NODES.length&&g.shrine.total===0&&g.tears===0,'GET /api/shrine sends the tree, no ranks, 0 Tears');
  await sleep(500); { const sh=disk().users[a.id].led.shrine; ok(sh&&sh.day&&sh.day.length===10,'the first visit saves the trickle day ('+JSON.stringify(sh)+')'); }
  await edit(db=>{const L=db.users[a.id].led; L.tears=100000; L.shrine.day='2026-01-01';});
  g=await req('/api/shrine',a); ok(g.trickled===1750&&g.tears===101750,'a long absence pays 7 days x 250 Tears');
  // 4. learn
  let x=await req('/api/shrine/learn',a,{node:'o_might1',cls:'Assassin',requestId:'l1'});
  ok(x.ok&&x.shrine.r.o_might1===1&&x.shrine.cls.o_might1==='Assassin'&&x.tears===101250,'Might I rank 1 for Assassins costs 500 Tears');
  const dup=await req('/api/shrine/learn',a,{node:'o_might1',cls:'Assassin',requestId:'l1'});
  ok(dup.tears===101250&&disk().users[a.id].led.shrine.r.o_might1===1,'a repeated request is not charged twice');
  x=await req('/api/shrine/learn',a,{node:'o_might2',cls:'Tank',requestId:'l2'});
  ok(!x.ok&&/Spend 9 more/.test(x.error),'tier 2 is refused with 1 rank in the path');
  for(let i=0;i<4;i++) await req('/api/shrine/learn',a,{node:'o_might1',requestId:'m'+i});
  for(let i=0;i<5;i++) await req('/api/shrine/learn',a,{node:'o_arc1',cls:'Mage',requestId:'a'+i});
  x=await req('/api/shrine/learn',a,{node:'o_might2',cls:'Tank',requestId:'l3'});
  ok(x.ok&&x.shrine.r.o_might2===1&&x.tears===101750-5000-1250,'after 10 ranks tier 2 opens at 1,250 Tears a rank');
  x=await req('/api/shrine/learn',a,{node:'o_might1',requestId:'l4'}); ok(!x.ok&&/max rank/.test(x.error),'a maxed node is refused');
  // 5. repick
  x=await req('/api/shrine/repick',a,{node:'o_might1',cls:'Bruiser',requestId:'r1'});
  ok(x.ok&&x.shrine.cls.o_might1==='Bruiser'&&x.tears===95500-1000,'re-picking a class costs 1,000 Tears');
  // 6. the ledger shows Tears and the Shrine; Extra Assault raises the daily attacks
  const L=await req('/api/ledger',a), led=L.ledger||L;
  ok(led.tears===94500&&led.shrine&&led.shrine.r.o_arc1===5,'the ledger view carries Tears and the Shrine');
  await stop(); console.log(P+' checks passed'); fs.rmSync(tmp,{recursive:true,force:true});
})().catch(async e=>{ console.error(e); console.error(log); await stop(); process.exit(1); });
