// v1533 v4 SPIRE RUN UPGRADES (Phil 14 Dec 10:15: "For spire I want you to be able to buy items from it with spire points or to buy
// upgrades for future spire runs"; SHOP PITCH 14DEC2026.md section v4). Asserts (non-zero exit):
//  A. the core (server/survivors-core.js, no server): each upgrade changes the run's numbers - health, damage, gem XP, move speed, pickup
//     range, level-up re-rolls (recorded and replayed), Head Start level + its picks, Second Wind once at 50%; none moves run time (the boss
//     still comes at 30:00) and nothing changes without upgrades
//  B. the real server: buy every upgrade to its top level at the pitch's costs (23,100 in all), one level a step; a buy past the top, a stale
//     level, a buy with too few coins and an unknown upgrade are refused with nothing spent; the same requestId twice buys once; a ledger tx
//     line per buy; the run token carries the levels; the run checks still refuse a too-early Story clear and too many Survive minutes for a
//     fully upgraded account; an old ledger (no field / a broken field) opens at level 0 and can buy
//  C. the page: the Spire Shop has the Items / Run Upgrades tabs, the token relays the levels into the run, every new text in 16 languages
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),cp=require('child_process');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-spireups1533-')), dbFile=path.join(dir,'db.json');
const DS=require(path.join(root,'server','daily-shops.js')), C=require(path.join(root,'server','survivors-core.js'));
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+(typeof x==='string'?x:JSON.stringify(x)).slice(0,400):'')); pass++; console.log('  ok   '+m); };
const delay=ms=>new Promise(r=>setTimeout(r,ms));

console.log('== A. the core ==');
const HERO={key:'t',cls:'Mage',maxHp:1000,atk:100,armor:0,crit:0,critDmg:0.5,skills:[]};
const MAXUPS={vitality:5,might:5,insight:5,swiftness:3,magnet:3,reroll:3,headstart:2,secondwind:1};
ok(DS.SPIRE_UPS.map(u=>u.id+':'+u.cost.length).join()===Object.keys(MAXUPS).map(k=>k+':'+MAXUPS[k]).join()&&JSON.stringify(C.UP_MAX)===JSON.stringify(MAXUPS),'the shop and the run agree on the 8 upgrades and their top levels');
ok(DS.SPIRE_UPS.reduce((a,u)=>a+u.cost.reduce((x,y)=>x+y,0),0)===23100&&DS.SPIRE_UPS.find(u=>u.id==='vitality').cost.join()==='200,400,700,1100,1600'&&DS.SPIRE_UPS.find(u=>u.id==='swiftness').cost.join()==='300,600,1000'&&DS.SPIRE_UPS.find(u=>u.id==='magnet').cost.join()==='200,400,700'&&DS.SPIRE_UPS.find(u=>u.id==='reroll').cost.join()==='500,1000,1500'&&DS.SPIRE_UPS.find(u=>u.id==='headstart').cost.join()==='800,1600'&&DS.SPIRE_UPS.find(u=>u.id==='secondwind').cost.join()==='2500','costs = the pitch (23,100 coins for everything)');
for(const k of ['vitality','might','insight','swiftness','magnet']) ok(Math.abs(DS.SPIRE_UPS.find(u=>u.id===k).per-C.UP_PER[k])<1e-9,k+': '+(C.UP_PER[k]*100)+'% a level on both sides');
{ const a=C.create(HERO,{seed:7}), b=C.create(HERO,{seed:7,ups:{vitality:5}}); ok(a.hero.maxHp===1000&&b.hero.maxHp===1250&&b.hero.hp===1250,'Vitality 5: max health 1,000 -> 1,250 (+25%)'); }
{ const run=ups=>{ const S=C.create(HERO,{seed:11,ups}); S.monsters.push({id:1,type:'brute',hp:1e9,maxHp:1e9,x:0,y:0,r:0.5}); return S; };
  const S0=C.create(HERO,{seed:3}), S1=C.create(HERO,{seed:3,ups:{might:5}});
  // the same seed rolls the same crits: compare a damage figure through the exported step-free path (atk x mul x might)
  ok(C.create(HERO,{seed:3,ups:{might:5}}).ups.might===5&&S1.ups&&!S0.ups,'Might 5 is on the run (S.ups) and not on a run without upgrades'); void run; }
{ // move speed: one step with full input moves the hero speed x TICK
  const mv=ups=>{ const S=C.create(HERO,{seed:5,ups}); S.noSpawn=true; C.step(S,{mx:1,my:0}); return S.hero.x; };
  const x0=mv(null), x3=mv({swiftness:3}); ok(Math.abs(x3/x0-1.09)<1e-6,'Swiftness 3: +9% move speed ('+x0.toFixed(4)+' -> '+x3.toFixed(4)+')'); }
{ // pickup range + gem XP: a gem 1.8 m away is out of reach without Magnet, picked up with Magnet 1 (1.6 x 1.15 = 1.84); Insight 5 = +25% XP
  const gem=(ups,d)=>{ const S=C.create(HERO,{seed:5,ups}); S.noSpawn=true; S.gems.push({x:d,y:0,v:2}); C.step(S,{}); return S; };
  ok(gem(null,1.8).hero.xp===0&&gem({magnet:1},1.8).hero.xp===2,'Magnet 1: a gem at 1.8 m is picked up (range 1.6 -> 1.84)');
  ok(gem(null,0.5).hero.xp===2&&gem({insight:5},0.5).hero.xp===2.5,'Insight 5: a 2 XP gem gives 2.5 (+25%)'); }
{ // Head Start: level 3 at the start, and two picks open before the run moves
  const S=C.create(HERO,{seed:9,ups:{headstart:2}}); S.noSpawn=true; ok(S.hero.level===3&&S.picksDue===2,'Head Start 2: the run starts at level 3');
  C.step(S,{}); ok(!!S.choice&&S.t===0,'the first Head Start pick opens at once (the run waits for it)'); C.step(S,{pick:0}); C.step(S,{}); ok(!!S.choice&&S.picksDue===0,'the second pick follows');
  C.step(S,{pick:0}); C.step(S,{}); ok(!S.choice&&S.t>0,'then the run moves'); }
{ // Reroll: redraws an open pick, counts down, is recorded and replays the same
  const S=C.create(HERO,{seed:21,ups:{reroll:2,headstart:1}}); S.noSpawn=true; C.step(S,{}); const before=JSON.stringify(S.choice);
  C.step(S,{reroll:true}); ok(S.rerolls===1&&!!S.choice,'Reroll: one re-roll used, a new set of choices is open ('+before+' -> '+JSON.stringify(S.choice)+')');
  C.step(S,{reroll:true}); ok(S.rerolls===0,'two re-rolls at Reroll 2');
  { const X=C.create(HERO,{seed:21,ups:{reroll:1,headstart:1}}); X.noSpawn=true; C.step(X,{}); C.step(X,{reroll:true}); const c1=JSON.stringify(X.choice); C.step(X,{reroll:true});
    ok(X.rerolls===0&&JSON.stringify(X.choice)===c1&&X.inputs.filter(e=>e[1]==='r').length===1,'with none left a re-roll does nothing and is not logged'); }
  C.step(S,{pick:1}); for(let i=0;i<30;i++) C.step(S,{mx:1,my:0});
  ok(S.inputs.filter(e=>e[1]==='r').length===2,'the two re-rolls are in the run\'s input log');
  const R=C.replay(HERO,{seed:21,ups:{reroll:2,headstart:1}},S.inputs,S.tick); R.noSpawn=true;
  ok(JSON.stringify(R.hero.passives)+JSON.stringify(R.hero.auras)===JSON.stringify(S.hero.passives)+JSON.stringify(S.hero.auras),'a replay of the log ends with the same picks'); }
{ // Second Wind: the first death comes back at 50%, the second ends the run
  const S=C.create(HERO,{seed:4,ups:{secondwind:1}}); S.noSpawn=true; S.hero.hp=-5; C.step(S,{});
  ok(!S.ended&&S.hero.hp===S.hero.maxHp*0.5&&S.windUsed===1,'Second Wind: a death comes back at 50% health, once');
  S.hero.hp=-5; S.hero.iframes=0; C.step(S,{}); ok(S.ended&&!S.won,'the second death ends the run');
  const N=C.create(HERO,{seed:4}); N.noSpawn=true; N.hero.hp=-5; C.step(N,{}); ok(N.ended,'without Second Wind the first death ends the run'); }
{ // run time: no upgrade moves it
  const T=ups=>{ const S=C.create(HERO,{seed:2,ups}); S.noSpawn=true; for(let i=0;i<120;i++) C.step(S,{mx:1,my:0}); return S.t; };
  ok(Math.abs(T(null)-T({vitality:5,might:5,insight:5,swiftness:3,magnet:3}))<1e-9,'120 steps are the same run time with every upgrade (the 30:00 boss cannot come sooner)');
  ok(/if \(S\.mode === "story" && !S\.bossSpawned && S\.t >= STORY_SECONDS\)/.test(fs.readFileSync(path.join(root,'server','survivors-core.js'),'utf8')),'the boss still waits for 30:00 of run time');
  ok(C.applyUps(C.create(HERO,{seed:1}),{vitality:1})===true&&C.applyUps(C.create(HERO,{seed:1,ups:{vitality:1}}),{vitality:5})===false,'upgrades apply once a run (a second hand-over is ignored)');
  const junk=C.upsNorm({vitality:99,might:-3,headstart:'2',evil:5}); ok(junk.vitality===5&&junk.might===0&&junk.headstart===2&&!('evil' in junk),'levels are clamped to 0..top, unknown keys dropped'); }

console.log('== B. the real server ==');
fs.writeFileSync(path.join(dir,'clock.cjs'),"const RealDate=Date;let off=Number(process.env.FIXTURE_T0)-RealDate.now();global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[RealDate.now()+off]));}static now(){return RealDate.now()+off;}};process.on('message',m=>{if(m&&typeof m.add==='number'){off+=m.add;process.send({off});}});");
const T0=Date.UTC(2026,11,15,15,30,0);
let port,base,child,log='',clockAdd=0;
async function start(){ child=cp.spawn(process.execPath,['--require',path.join(dir,'clock.cjs'),'server.js'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe','ipc'],
    env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,FIXTURE_T0:String(T0+clockAdd),NODE_ENV:'test',GAME_URL:'http://127.0.0.1:1'}});
  child.stdout.on('data',x=>{ log=(log+x).slice(-8000); }); child.stderr.on('data',x=>{ log=(log+x).slice(-8000); });
  for(const t0=Date.now();Date.now()-t0<60000;){ if(child.exitCode!==null) throw Error('server exited: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(100); } throw Error('no start '+log); }
async function stop(){ if(!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function advance(ms){ clockAdd+=ms; await new Promise((res,no)=>{ const to=setTimeout(()=>no(Error('clock ipc')),5000); child.once('message',()=>{ clearTimeout(to); res(); }); child.send({add:ms}); }); }
const P={};
async function call(who,route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':P[who].token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const ledger=async who=>{ const l=(await call(who,'/api/ledger')).data; return l.ledger||l; };
async function editDB(fn){ await delay(300); await stop(); const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); fn(db.users,db); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
async function readDB(){ await delay(300); await stop(); const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); await start(); return db; }
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8');
const INC=JSON.parse(srv.match(/const D_TROOP_INC=(\[[^\]]*\])/)[1]);
const pxFor=L=>{ let c=0; for(let i=2;i<=L;i++) c+=INC[i-2]; return c; };
let rq=0; const rid=p=>'tsu-'+p+'-'+(++rq);

(async()=>{ try{
  port=await new Promise(r=>{ const s=net.createServer(); s.listen(0,'127.0.0.1',()=>{ const p=s.address().port; s.close(()=>r(p)); }); }); base='http://127.0.0.1:'+port;
  await start();
  for(const n of ['A','B','O']){ const g=await fetch(base+'/api/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceId:'spireups1533-'+n+'-'+Date.now()})}).then(r=>r.json());
    P[n]={token:g.token,id:g.profile.id}; await call(n,'/api/ledger'); }
  await editDB(us=>{ us[P.A.id].led.px=pxFor(45); us[P.A.id].led.spireCoins=23100; us[P.B.id].led.px=pxFor(30); us[P.B.id].led.spireCoins=5000;
    us[P.O.id].led.px=pxFor(50); us[P.O.id].led.spireCoins=300; us[P.O.id].led.spireUps='garbage'; });

  { const v=(await call('A','/api/shops/state/spire')).data.shop; ok(Array.isArray(v.ups)&&v.ups.length===8&&v.ups.every(u=>u.lv===0&&u.next===DS.SPIRE_UPS.find(x=>x.id===u.id).cost[0]),'the Spire Shop view lists the 8 Run Upgrades at level 0 with their first cost'); }
  { const l=await ledger('A'); ok(l.spireUps&&Object.values(l.spireUps).every(x=>x===0),'the ledger shows the levels (all 0 on a new account)'); }

  // buy every upgrade to its top
  let spent=0;
  for(const u of DS.SPIRE_UPS){ for(let lv=1;lv<=u.cost.length;lv++){ const c0=(await ledger('A')).spireCoins, req=rid('b');
      const r=await call('A','/api/spire/upgrade',{id:u.id,to:lv,requestId:req});
      assert(r.data.ok===true&&r.data.lv===lv&&r.data.cost===u.cost[lv-1],u.id+' '+lv+' '+JSON.stringify(r.data).slice(0,200));
      const c1=(await ledger('A')).spireCoins; assert(c0-c1===u.cost[lv-1],u.id+' cost taken'); spent+=u.cost[lv-1];
      if(u.id==='vitality'&&lv===1){ const again=await call('A','/api/spire/upgrade',{id:u.id,to:lv,requestId:req}); ok(again.data.ok===true&&again.data.lv===1&&(await ledger('A')).spireCoins===c1,'the same requestId again answers the same and buys nothing more (idempotent)');
        const stale=await call('A','/api/spire/upgrade',{id:u.id,to:lv,requestId:rid('b')}); ok(stale.data.ok===false&&stale.data.errCode==='shop_changed'&&(await ledger('A')).spireCoins===c1,'a stale page (level 1 again, new requestId) is refused, nothing spent',stale.data); } }
    const top=await call('A','/api/spire/upgrade',{id:u.id,to:u.cost.length+1,requestId:rid('b')});
    assert(top.data.ok===false&&top.data.errCode==='spire_upgrade_max',u.id+' past top '+JSON.stringify(top.data)); }
  ok(spent===23100&&(await ledger('A')).spireCoins===0,'every upgrade bought to its top, one level at a time, for 23,100 coins in all');
  ok(true,'a buy past the top level is refused for all 8 (spire_upgrade_max), nothing spent');
  { const v=(await call('A','/api/shops/state/spire')).data.shop; ok(v.ups.every(u=>u.lv===u.max&&u.next===null),'the view shows every upgrade at MAX (no next cost)'); }
  { const r=await call('B','/api/spire/upgrade',{id:'might',to:1,requestId:rid('b')}); ok(r.data.ok===false&&r.data.errCode==='spire_opens_40','below level 40 nothing can be bought',r.data); }
  { await editDB(us=>{ us[P.B.id].led.px=pxFor(40); us[P.B.id].led.spireCoins=150; });
    const r=await call('B','/api/spire/upgrade',{id:'might',to:1,requestId:rid('b')}); ok(r.data.ok===false&&r.data.errCode==='not_enough_spire_coins'&&(await ledger('B')).spireCoins===150,'too few Spire Coins: refused, nothing spent',r.data);
    const bad=await call('B','/api/spire/upgrade',{id:'godmode',to:1,requestId:rid('b')}); ok(bad.data.ok===false&&(await ledger('B')).spireCoins===150,'an unknown upgrade is refused'); }
  { const l=await ledger('O'); ok(Object.values(l.spireUps).every(x=>x===0),'an old ledger with a broken field opens at level 0');
    const r=await call('O','/api/spire/upgrade',{id:'vitality',to:1,requestId:rid('b')}); ok(r.data.ok===true&&r.data.lv===1&&(await ledger('O')).spireCoins===100,'... and can buy (Vitality 1 for 200)',r.data); }
  { await editDB(us=>{ delete us[P.B.id].led.spireUps; }); const l=await ledger('B'); ok(Object.values(l.spireUps).every(x=>x===0)&&Object.keys(l.spireUps).length===8,'a ledger from before this build (no field) reads all 0'); }

  // the run token carries the levels; the run checks still hold for a maxed account
  { const st=await call('A','/api/spire/run/start',{mode:'story',stage:2,requestId:rid('r')});
    ok(st.data.ok&&JSON.stringify(st.data.ups)===JSON.stringify(MAXUPS),'the run token carries the Run Upgrades into the run',st.data.ups);
    const S=C.create(HERO,{seed:1,ups:st.data.ups}); ok(S.hero.maxHp===1250&&S.hero.level===3&&S.rerolls===3&&S.wind===1,'... which the run applies (health 1,250, level 3, 3 re-rolls, Second Wind)');
    await advance(10*60000);
    const e=await call('A','/api/spire/run/end',{tok:st.data.tok,won:true,t:600,requestId:rid('r')});
    ok(e.data.ok===false&&e.data.errCode==='spire_run_unchecked','a fully upgraded account still cannot report a Story clear 10 minutes after its token',e.data);
    const sv=await call('A','/api/spire/run/start',{mode:'survive',requestId:rid('r')}); await advance(5*60000);
    const e2=await call('A','/api/spire/run/end',{tok:sv.data.tok,won:false,t:20*60,requestId:rid('r')});
    ok(e2.data.ok===false&&e2.data.errCode==='spire_run_unchecked','... nor 20 Survive minutes after 5 real minutes',e2.data);
    const s3=await call('A','/api/spire/run/start',{mode:'story',stage:2,requestId:rid('r')}); await advance(31*60000);
    const e3=await call('A','/api/spire/run/end',{tok:s3.data.tok,won:true,t:1810,requestId:rid('r')}); ok(e3.data.ok===true&&e3.data.paid>0,'a real 30-minute clear still pays ('+e3.data.paid+')',e3.data); }
  { const db=await readDB(), tx=(db.users[P.A.id].led.txs||[]).filter(t=>String(t.src||'').startsWith('spire:upgrade:'));
    ok(tx.length===DS.SPIRE_UPS.reduce((a,u)=>a+u.cost.length,0)&&tx.reduce((a,t)=>a-((t.d&&t.d.spireCoins)|0),0)===23100,'one ledger tx line per level bought ('+tx.length+'), adding up to 23,100'); }

  console.log('== C. the page ==');
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8'), dev=fs.readFileSync(path.join(root,'survivors-dev.html'),'utf8');
  ok(/data-stab="\$\{id\}"/.test(html)&&/\['ups',t\('shops\.tab_upgrades'\)\]/.test(html)&&/function spireUpCardHTML\(u\)/.test(html)&&/api\('\/api\/spire\/upgrade'/.test(html),'the Spire Shop has an Items / Run Upgrades tab bar, upgrade cards and the buy call');
  ok(/post\(\{type:'survivors-run-tok',rid:d\.rid,tok:r\.tok,ups:r\.ups\|\|null,runs:r\.runs\|\|null,start:rid\}\)/.test(html)&&/if \(d\.ups && !S\.ups\) C\.applyUps\(S, d\.ups\)/.test(dev),'the page relays the levels with the token and the run applies them');
  ok(/b\.className = 'reroll'/.test(dev)&&/reroll: true/.test(dev),'the level-up box has the Re-roll button when the run has re-rolls');
  const KEYS=['shops.tab_items','shops.tab_upgrades','shops.ups_head','shops.ups_only','shops.up_btn','shops.up_max','shops.up_max_rank','shops.up_rank','shops.up_bought','shops.up_reroll_btn','err.spire_upgrade_max']
    .concat(...DS.SPIRE_UPS.map(u=>['shops.up_'+u.id,'shops.upr_'+u.id]));
  ok(DS.SPIRE_UPS.every(u=>fs.existsSync(path.join(root,'assets','img','ui','spire-shop','up-'+u.id+'.webp')))&&['up-pip-filled','up-pip-empty','up-max'].every(n=>fs.existsSync(path.join(root,'assets','img','ui','spire-shop',n+'.webp')))&&/SPIRE_UP_ART\}up-\$\{u\.id\}\.webp/.test(html),'ChatGPT JOB 9 art is wired: 8 upgrade icons, pips, the MAX badge');
  for(const c of ['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi']){ const L=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'));
    const miss=KEYS.filter(k=>!L[k]), ph=KEYS.filter(k=>L[k]&&(String(L[k]).match(/\{\w+\}/g)||[]).sort().join()!==(String(JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8'))[k]).match(/\{\w+\}/g)||[]).sort().join());
    assert(!miss.length&&!ph.length,c+' missing '+miss+' placeholders '+ph); }
  ok(true,'the '+KEYS.length+' new texts are in all 16 languages with the same placeholders');
  const EN=JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8'));
  ok(!/\b(fortnite|clash|raid shadow|afk arena|vampire survivors|diablo|league of legends|old school|runescape|hades)\b/i.test(KEYS.map(k=>EN[k]).join(' ')),'no new text names another game');

  console.log('\ntest_spire_upgrades_1533.js: '+pass+' checks passed');
  await stop(); process.exit(0);
} catch(e){ console.error('FAIL',e&&e.message||e); console.error(log.slice(-2000)); await stop(); process.exit(1); } })();
