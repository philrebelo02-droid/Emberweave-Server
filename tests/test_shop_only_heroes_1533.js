// v1533 (Phil 14 Dec 2026): Grosk and Zahri (Arena Shop) and Meridian and Oakmir (Spire Shop) are obtainable ONLY in their shops.
// Sweeps every random / free hero source on the server AND the client:
//  server (real server on a free port + temp DB): the campaign star chest (/api/stars/claim, every 4th tier), the q_collect quest's random
//    fragments (/api/quest/claim) - with every other hero owned, a leak would land on a shop hero; the daily shops never roll one outside
//    its own fixed slot; static: one shared list SHOP_ONLY_HEROES and one test heroNoFreeDrop() on every random source + the sign-in
//    Saturday hero skips the shop heroes;
//  client (the page in a vm): randLockedHero() (portal / quest / tutorial / wish fragments), monthlyHeroKey() over 50 years of months,
//    ELITE_HERO_POOL, eliteTierPool, the Diamond star pools - never a shop hero, never a mythical.
// Players keep the fragments they own: a player holding shop-hero fragments keeps them through every claim.
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),vm=require('vm'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-shoponly-')), dbFile=path.join(dir,'db.json');
const SHOP=['grosk','zahri','meridian','oakmir'];
let port,base,child,token,id,pass=0; const ok=(c,m)=>{ assert(c,m); pass++; console.log('  ok   '+m); }, delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile},stdio:'ignore',windowsHide:true});
  for(const t0=Date.now();Date.now()-t0<60000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(100); } throw Error('no start'); }
async function stop(){ if(!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function call(route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const led=async()=>{ const l=(await call('/api/ledger')).data; return l.ledger||l; };
async function editDB(fn){ await delay(300); await stop(); const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); fn(db.users[id]); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }

(async()=>{ try{
  const srv=fs.readFileSync(path.join(root,'server.js'),'utf8'), html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  const SIM=require(path.join(root,'server','sim.js')), HB=SIM.HERO_BASE, MYTH=Object.keys(HB).filter(k=>HB[k].myth);
  console.log('== static: one shared list, one test on every random source ==');
  const lst=srv.match(/const ARENA_ONLY_HEROES=(\[[^\]]*\]);[\s\S]*?const SPIRE_SHOP_HEROES=(\[[^\]]*\]);\s*\r?\nconst SHOP_ONLY_HEROES=ARENA_ONLY_HEROES\.concat\(SPIRE_SHOP_HEROES\);/);
  ok(lst&&JSON.stringify(JSON.parse(lst[1].replace(/'/g,'"')).concat(JSON.parse(lst[2].replace(/'/g,'"'))).sort())===JSON.stringify(SHOP.slice().sort()),'server SHOP_ONLY_HEROES = Grosk, Zahri, Meridian, Oakmir');
  ok(/function heroNoFreeDrop\(k\)\{ return HERO_NOT_SOLD\.has\(k\)\|\|SHOP_ONLY_HEROES\.includes\(k\)\|\|POOL_MYTHIC\.includes\(k\)\|\|/.test(srv),'heroNoFreeDrop = not sold OR shop hero OR mythical');
  ok(/'\/api\/stars\/claim'[\s\S]{0,2500}Object\.keys\(SIM\.HERO_BASE\)\.filter\(k=>!heroNoFreeDrop\(k\)\)/.test(srv),'the campaign star chest draws only from heroNoFreeDrop-free heroes');
  ok(/if\(rw\.randFrags\)\{ const pool=Object\.keys\(SIM\.HERO_BASE\)\.filter\(k=>!ownsHeroK\(led,k\)&&!heroNoFreeDrop\(k\)\);/.test(srv),'the quest random fragments draw only from heroNoFreeDrop-free heroes');
  ok(/while\(SHOP_ONLY_HEROES\.includes\(SIGNIN_HERO_POOL\[_si\]\)\)/.test(srv),'the sign-in Saturday hero skips every shop hero (its month goes to the next hero)');
  ok(/if\(heroNoFreeDrop\(k\)\) continue;/.test(srv),'the daily shops\' rotating hero offers skip every shop hero (they sell only in their own fixed slots)');
  ok(/HERO_NOT_SOLD\.has\(k\)/.test(srv)&&!/Object\.keys\(SIM\.HERO_BASE\)\.filter\(k=>!HERO_NOT_SOLD\.has\(k\)\)/.test(srv)&&!/filter\(k=>!ownsHeroK\(led,k\)&&!heroNotSold\(k\)\)/.test(srv),'no random source still uses the old not-sold-only test');
  // the Saturday hero over 50 years of months, with the server's own pool and rule
  const pool=JSON.parse(srv.match(/const SIGNIN_HERO_POOL=(\[[^\]]*\]);/)[1].replace(/'/g,'"')), sat=new Set();
  for(let y=2026;y<2076;y++) for(let m=0;m<12;m++){ let i=(y*12+m)%pool.length; while(SHOP.includes(pool[i])) i=(i+1)%pool.length; sat.add(pool[i]); }
  ok(!SHOP.some(k=>sat.has(k))&&!MYTH.some(k=>sat.has(k)),'600 months of sign-in Saturday heroes: no shop hero, no mythical ('+sat.size+' heroes)');

  console.log('== real server: star chest + quest fragments with every other hero owned ==');
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const g=await call('/api/guest',{deviceId:'shoponly-'+Date.now()}); token=g.data.token; id=g.data.profile.id; await call('/api/ledger');
  const owned={}; for(const k of Object.keys(HB)) if(!SHOP.includes(k)&&!MYTH.includes(k)&&k!=='vex') owned[k]=1;
  await editDB(u=>{ u.led.unlocked=Object.assign({},owned); u.led.frags=Object.assign(u.led.frags||{},{grosk:7,meridian:11}); const st={}; for(let i=1;i<=200;i++) st['n'+i]=3; u.led.camp=Object.assign(u.led.camp||{},{stars:st}); u.led.starClaimed=0; });
  const l0=await led(), f0=Object.assign({},l0.frags||{}); const got={};
  for(let i=0;i<40;i++){ const r=await call('/api/stars/claim',{requestId:'st'+i}); if(!r.data.ok) break; for(const [k,n] of Object.entries((r.data.got&&r.data.got.frags)||{})) got[k]=(got[k]|0)+n; }
  const keys=Object.keys(got);
  ok(keys.length>0&&!keys.some(k=>SHOP.includes(k)||MYTH.includes(k)),'10 star chests pay hero fragments ('+keys.map(k=>k+' '+got[k]).join(', ')+') - no shop hero, no mythical');
  const lq0=(await led()).frags||{}, q=await call('/api/quest/claim',{id:'q_collect',requestId:'qc1'}), lq1=(await led()).frags||{};   // got.frags is the count granted
  const qf={}; for(const k of new Set(Object.keys(lq0).concat(Object.keys(lq1)))){ const dlt=(lq1[k]|0)-(lq0[k]|0); if(dlt) qf[k]=dlt; }
  ok(q.data.ok===true&&q.data.got.frags===5&&Object.keys(qf).join()==='vex'&&qf.vex===5,'the 5 random quest fragments go to the one ordinary hero not owned (Vex), never a shop hero ('+JSON.stringify(qf)+(q.data.error||'')+')');
  const l1=await led();
  ok((l1.frags.grosk|0)===(f0.grosk|0)&&(l1.frags.meridian|0)===(f0.meridian|0)&&(l1.frags.zahri|0)===(f0.zahri|0)&&(l1.frags.oakmir|0)===(f0.oakmir|0),'the shop-hero fragments the player owns stay exactly as they were (Grosk '+(l1.frags.grosk|0)+', Meridian '+(l1.frags.meridian|0)+')');
  // the daily shops: the Market's hero slots and Arena / Spire rotating slots never carry a shop hero; only f1/f2 do
  await editDB(u=>{ u.led.px=5e7; u.led.unlocked={}; });
  for(const s of ['market','arena','spire','shady']){ const v=(await call('/api/shops/state/'+s)).data.shop||{};
    const bad=(v.slots||[]).filter(x=>x.k==='hero'&&SHOP.includes(x.hero)&&!x.fixed);
    ok(Array.isArray(v.slots)&&v.slots.length>0&&!bad.length&&!(v.slots||[]).some(x=>x.k==='hero'&&MYTH.includes(x.hero)),'the '+s+' stock has no shop hero outside its fixed slots and no mythical ('+(v.slots||[]).filter(x=>x.k==='hero').map(x=>x.s+':'+x.hero).join(' ')+')'); }

  console.log('== client: every random hero pick in the page ==');
  const host=require(path.join(root,'server','sim-host.js')).load(path.join(root,'emberweave-heroes.html'));
  const R=s=>JSON.parse(vm.runInContext('JSON.stringify('+s+')',host.ctx));
  const picks=R(`(function(){ const o={}; G.unlocked={}; for(let i=0;i<3000;i++){ const k=randLockedHero(); o[k]=(o[k]|0)+1; } return o; })()`);
  ok(!SHOP.some(k=>picks[k])&&!MYTH.some(k=>picks[k])&&Object.keys(picks).length>10,'3,000 random fragment picks (portal, quests, tutorial, wish) - no shop hero, no mythical ('+Object.keys(picks).length+' heroes)');
  const months=R(`(function(){ const real=signinNow, s=new Set(); try{ for(let y=2026;y<2076;y++) for(let m=0;m<12;m++){ signinNow=()=>new Date(y,m,15); s.add(monthlyHeroKey()); } } finally{ signinNow=real; } return [...s]; })()`);
  ok(!months.some(k=>SHOP.includes(k)||MYTH.includes(k)),'600 months of the client\'s Saturday hero - no shop hero, no mythical');
  const elite=R('ELITE_HERO_POOL.concat([1,2,3].flatMap(s=>eliteTierPool(s)))'), wishP=R('[2,3].flatMap(n=>typeof wishStarPool==="function"?wishStarPool(n):[])');
  ok(!elite.some(k=>SHOP.includes(k))&&!wishP.some(k=>SHOP.includes(k)),'the elite and Diamond star pools hold no shop hero ('+elite.length+' / '+wishP.length+')');
  ok(R('SHOP_ONLY_HERO_KEYS').slice().sort().join()===SHOP.slice().sort().join(),'client SHOP_ONLY_HERO_KEYS = the server list');
  console.log('test_shop_only_heroes_1533.js: '+pass+' checks passed');
} catch(e){ console.error('FAIL',e&&e.message||e); process.exitCode=1; } finally { await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} } })();
