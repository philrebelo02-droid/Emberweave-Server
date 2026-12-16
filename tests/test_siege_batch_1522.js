'use strict';
// v1522 SIEGE RESULTS WITHOUT THE LINE (test 1e, 11 Dec 08:15: ~95 sieges landed on a site within a minute; each was fought on the helpers and
// saved before the next was planned, so results waited up to 40.3 s). Now a site's arrivals are planned back to back on the in-memory result
// (one group save), the next sieges' first fights are fetched ahead in parallel, and a player's call answers once its own entry is on disk.
// The order and every outcome must be EXACTLY today's. A real server (battle workers on), one world built once and copied, landing times set
// exactly; every run settles the same arrivals with the clock held at the same ms (/api/dev/arrival-settle, SPEED_AUDIT=1):
//   (a) 24 sieges on two cities within one second - one held by a guild with 4 garrison lines, one held by its guards - with a few strong
//       armies among weak ones (lines beaten and wounded, a city taken, later armies stationed or turned away): settled the old way
//       (WORLD_ARRIVAL_PIPE=0 WORLD_ARRIVAL_SPEC=0) and the new way, every player, the cities and every receipt are byte-identical
//   (b) the new way planned them back to back (fewer group saves than sieges) and fetched fights ahead that were used (memo hits)
//   (c) the new way with a group save failing in the middle: the unsaved sieges are undone and settled again in order - the same
//       byte-identical world
//   (d) the new way, clock running, the players call for their results while the line settles: every answer is the result on disk
// Runs on the cluster (a server). Usage: node tests/test_siege_batch_1522.js
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const WS=require('../server/world-store.js'), LOC=require('../server/world-location.js'), SG=require('../assets/ui/world-siege.js'), RLM=require('../world-realm.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-siege-1522-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0,ENV={};
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,700):''));P++;console.log('  ok   '+n);};
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'2',SERVER_SECRET:'siege-1522',
      WORLD_CITY_TEST_MS:'600000',WORLD_WAR_TEST_MS:'100',WORLD_RALLY_ENABLED:'1',WORLD_ARRIVAL_TICK_MS:'600000',SPEED_AUDIT:'1',
      ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000',RL_MUL:'1000',MUT_PER_MIN:'100000',...ENV}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+90000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await Promise.race([d,sleep(10000)]); await sleep(300); }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.55.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); const t=await r.text(); let data={}; try{ data=JSON.parse(t); }catch(_){} return {status:r.status,data}; }
let ipN=10;
async function register(name){ const p={name,ip:'10.55.'+(1+Math.floor(ipN/200))+'.'+(ipN++%200+1)}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
const readWorld=()=>JSON.parse(fs.readFileSync(db,'utf8'));
let adminId='';
const edit=async fn=>{ await sleep(500); await stop(); const w=readWorld(); fn(w); fs.writeFileSync(db,JSON.stringify(w)); await start(adminId); };
const marchOf=(w,u,id)=>(w.users[u.id].worldCityMarches||[]).find(m=>m.id===id);
function nearSite(site,n){ const out=[], cells=[], [sx,sy]=[Math.round(site.cx),Math.round(site.cy)];
  for(let r=4;r<=60&&out.length<n;r++) for(let a=0;a<360&&out.length<n;a+=4){
    const x=Math.round(sx+Math.cos(a*Math.PI/180)*r), y=Math.round(sy+Math.sin(a*Math.PI/180)*r);
    if(!RLM.isOpen(x,y)) continue; const zone=RLM.landZone(x,y); if(!zone||!LOC.REGIONS[zone]) continue;
    const pos={x:LOC.cornerX(x),y:LOC.cornerY(y),region:zone}; if(!LOC.targetAllowed(zone,pos.x,pos.y)) continue;
    const d=SG.distance(pos,site); if(d>18||d<3) continue;
    if(cells.some(([cx,cy])=>Math.abs(cx-x)<6&&Math.abs(cy-y)<6)) continue;
    out.push(pos); cells.push([x,y]); }
  return out.length>=n?out:null; }
const KEYS=['vael','sylthaine','vireo','brannus','mirelle'];
// what a settle may change: every player (all their fields), the cities, the guilds, the receipts
// a mail line's id is random (uid()) on every run, whichever way - replaced by its place in the list; everything else is compared as it is
// v1546: a ledger line's id is random too (uid()) - city garrison pay is on by default now (Phil 16 Dec: "All reward pay outs for events
// should be switched on"), so a settle writes city-garrison ledger lines; their ids are replaced by their place in the list the same way
const unTx=u=>u&&u.led&&Array.isArray(u.led.txs)?{...u,led:{...u.led,txs:u.led.txs.map((t,i)=>t&&typeof t==='object'?{...t,id:'tx#'+i}:t)}}:u;
const unRandom=users=>Object.fromEntries(Object.entries(users).map(([id,u])=>[id,unTx(Array.isArray(u&&u.pvpMail)?{...u,pvpMail:u.pvpMail.map((m,i)=>m&&typeof m==='object'?{...m,id:'mail#'+i}:m)}:u)]));
const snap=w=>({users:unRandom(w.users),worldSieges:w.worldSieges,guilds:w.guilds,idem:Object.fromEntries(Object.entries(w.idem||{}).filter(([k])=>/:arrival/.test(k)).sort(([a],[b])=>a<b?-1:1))});
// every differing path (up to 200); the only one allowed is the admin's lastSeen: the admin signs in to call the settle route BEFORE the
// clock is held, so that one field carries the real time of each run - test-harness noise, no player's field
function allDiffs(a,b,p='',out=[]){ if(out.length>=200||JSON.stringify(a)===JSON.stringify(b)) return out;
  if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){ for(const k of new Set([...Object.keys(a),...Object.keys(b)])) allDiffs(a[k],b[k],p+'.'+k,out); return out; }
  out.push(p+': '+JSON.stringify(a).slice(0,120)+' vs '+JSON.stringify(b).slice(0,120)); return out; }
const harness=d=>d.startsWith('.users.'+adminId+'.lastSeen:');
function firstDiff(a,b,p=''){ if(JSON.stringify(a)===JSON.stringify(b)) return null;
  if(a&&b&&typeof a==='object'&&typeof b==='object'){ for(const k of new Set([...Object.keys(a),...Object.keys(b)])){ const d=firstDiff(a[k],b[k],p+'.'+k); if(d) return d; } }
  return p+': '+JSON.stringify(a).slice(0,160)+' vs '+JSON.stringify(b).slice(0,160); }

(async()=>{
  await start(); const admin=await register('SbAdmin'); adminId=admin.id; await stop(); await start(adminId);
  const grant=async(u,keys,heroXp)=>{ const r=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:keys,heroKeys:keys,px:900000,heroXp}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); };
  const place=async u=>{ const w=await req('/api/world/state',u); assert.ok(w.data&&w.data.locked===false,'castle placed '+JSON.stringify(w.data).slice(0,200)); };

  // ---------- one world (built on the one-file store, so it can be edited and copied): two cities, 4 holders, 24 attackers in one guild ----------
  const cities=SG.sites().filter(s=>s.kind==='city'&&!SG.isCapital(s)&&nearSite(s,2)).slice(0,2); ok(cities.length===2,'two cities with room around them');
  const [S1,S2]=cities, sp1=nearSite(S1,2), sp2=nearSite(S2,2);
  const Hs=[]; for(let i=0;i<4;i++) Hs.push(await register('SbHold'+i));
  const A=[]; for(let i=0;i<24;i++) A.push(await register('SbAtk'+i));
  const STRONG=new Set([5,23]);   // city 1 (attackers 0-11): strong garrison lines wear the weak ones down, #5 hits them hard; city 2 (12-23): wounded armies lose to the guards one after another, #23 (the last) takes it
  for(const u of Hs) await grant(u,KEYS,900000);
  for(const [i,u] of A.entries()) await grant(u,STRONG.has(i)?KEYS:['vael'],STRONG.has(i)?900000:0);
  for(const u of [...Hs,...A]) await place(u);
  const gH=(await req('/api/guild/create',Hs[0],{name:'Siege Holders'})).data.guild, gA=(await req('/api/guild/create',A[0],{name:'Siege Callers'})).data.guild;
  ok(gH&&gA,'two guilds');
  await edit(w=>{ for(const u of Hs.slice(1)){ w.guilds[gH.id].members.push(u.id); w.users[u.id].guildId=gH.id; }
    for(const u of A.slice(1)){ w.guilds[gA.id].members.push(u.id); w.users[u.id].guildId=gA.id; }
    w.guilds[gA.id].level=3; w.guilds[gH.id].level=3;
    Hs.forEach((u,i)=>{ w.users[u.id].worldLocation=sp1[i%2]; });
    A.forEach((u,i)=>{ w.users[u.id].worldLocation=(i<12?sp1:sp2)[i%2]; });
    w.worldSieges={version:1,rev:1,sites:{[S1.id]:{type:'guild',id:gH.id,name:'Siege Holders',since:0,protectedUntil:0,by:Hs[0].id,byName:Hs[0].name,marchId:'seed',garrison:[]}}}; });
  for(const [i,u] of Hs.entries()){ const g=await req('/api/world/siege/garrison',u,{siteId:S1.id,heroIds:KEYS,requestId:'gl'+i}); assert.ok(g.data.ok,JSON.stringify(g.data)); }
  const marches=[]; for(const [i,u] of A.entries()){ const s=await req('/api/world/siege/start',u,{siteId:(i<12?S1:S2).id,heroIds:STRONG.has(i)?KEYS:['vael'],requestId:'sg'+i}); assert.ok(s.data.ok,u.name+' '+JSON.stringify(s.data)); marches.push(s.data.marchId); }
  ok(marches.length===24,'24 sieges are on the road (12 per city)');
  let L1=0;
  await edit(w=>{ L1=Date.now()+3000;
    const h=w.worldSieges.sites[S1.id]; ok(h.garrison.length===4,'city 1 holds 4 garrison lines',h.garrison.length);
    h.garrison.forEach((l,i)=>{ l.arriveAt=L1-60000+i*10; l.since=L1-60000; const om=marchOf(w,{id:l.uid},l.marchId); if(om){ om.arriveAt=l.arriveAt; om.depart=L1-120000; } });
    A.forEach((u,i)=>{ const m=marchOf(w,u,marches[i]); m.depart=L1-30000+i; m.arriveAt=L1+(i===23?999:((i*37)%997)); m.homeAt=m.arriveAt+600000;
      if(i>=12&&!STRONG.has(i)) for(const s of m.snaps||[]){ s.hp=1; s.worldEntryHpCap=1; } }); });   // city 2's weak armies arrive wounded
  await sleep(500); await stop();
  const W0=fs.readFileSync(db), AT=L1+5000;
  const settle=async(env,body)=>{ fs.writeFileSync(db,W0); for(const f of fs.readdirSync(temp)) if(f!=='world.json') fs.rmSync(path.join(temp,f),{recursive:true,force:true});
    ENV=Object.assign({DB_STORE:'split'},env); await start(adminId);   // the game's store: journal + io worker (the world above is a one-file copy - it boots into it)
    const r=await req('/api/dev/arrival-settle',admin,Object.assign({at:AT},body||{})); assert.equal(r.status,200,JSON.stringify(r.data));
    await sleep(800); await stop(); return {r:r.data,w:WS.readWorld(db)}; };

  // ---------- (a) old way vs new way ----------
  const old=await settle({WORLD_ARRIVAL_PIPE:'0',WORLD_ARRIVAL_SPEC:'0'});
  const now=await settle({WORLD_ARRIVAL_SPEC:'1'});   // fetching ahead is off by default - proved exact here with it on
  const sm=w=>marches.map((id,i)=>marchOf(w,A[i],id));
  const om=sm(old.w);
  ok(om.every(m=>m&&m.resolved&&m.receipt&&m.receipt.ok),'old way: all 24 sieges settled',om.map(m=>m&&m.receipt&&m.receipt.note));
  const won=om.filter(m=>m.receipt.won).length, fought=om.reduce((n,m)=>n+(m.receipt.fights|0),0), stationed=om.filter(m=>m.receipt.garrisoned).length, seized=om.filter(m=>m.receipt.seized).length;
  console.log('      outcomes: '+won+' won, '+seized+' seized, '+stationed+' stationed, '+fought+' fights; old '+old.r.ms+' ms ('+old.r.saves.batches+' saves), new '+now.r.ms+' ms ('+now.r.saves.batches+' saves)');
  ok(seized>=1&&won<12&&fought>=16,'the line mixes outcomes (a city taken, lost fights, armies stationed or turned away)',{won,seized,stationed,fought});
  const D1=allDiffs(snap(old.w),snap(now.w)); console.log('      differing fields, new vs old: '+(D1.length?D1.join(' | '):'none'));
  ok(D1.every(harness),'(a) every player (the admin too, but for its sign-in time), both cities, the guilds and every receipt are byte-identical to the old way',D1.filter(d=>!harness(d)));
  // ---------- (b) back to back, fights fetched ahead ----------
  ok(now.r.stats.pipe&&now.r.stats.spec&&now.r.stats.settled===24,'(b) new way on: 24 settled',now.r.stats);
  ok(now.r.saves.batches<old.r.saves.batches,'(b) the sieges shared group saves: '+now.r.saves.batches+' vs '+old.r.saves.batches+' the old way',[now.r.saves,old.r.saves]);
  const waitedOld=old.r.sim.collected, waitedNew=now.r.sim.collected-now.r.stats.specFights;   // fights a planner had to stop and fetch at its turn
  ok(now.r.stats.specFights>0&&waitedNew<waitedOld,'(b) fights were fetched ahead and used: '+now.r.stats.specFights+' fetched ahead; planners stopped to fetch '+waitedNew+' fights vs '+waitedOld+' the old way',[now.r.stats,now.r.sim,old.r.sim]);
  // ---------- (c) a save failing in the middle ----------
  const bad=await settle({WORLD_ARRIVAL_SPEC:'1'},{failSaves:1});
  ok(bad.r.saves.failed>=1&&bad.r.stats.saveFailed>=1,'(c) a group save failed in the middle: '+bad.r.stats.saveFailed+' sieges undone and settled again',[bad.r.saves,bad.r.stats]);
  const D2=allDiffs(snap(old.w),snap(bad.w)); console.log('      differing fields, failed-save run vs old: '+(D2.length?D2.join(' | '):'none'));
  ok(D2.every(harness),'(c) after the failed save the world is still byte-identical to the old way',D2.filter(d=>!harness(d)));
  // ---------- (e) v1524: the old way (WORLD_ARRIVAL_PIPE=0) with 3 saves failing in a row ----------
  // a failed save is a storage failure: the siege is held and settled again - never counted toward the 3-try limit (that sent an army home with no fight)
  const bad0=await settle({WORLD_ARRIVAL_PIPE:'0',WORLD_ARRIVAL_SPEC:'0'},{failSaves:3});
  ok(bad0.r.saves.failed>=3&&bad0.r.stats.voided===0&&bad0.r.stats.held>=3,'(e) old way, 3 saves failed: '+bad0.r.stats.held+' held, '+bad0.r.stats.voided+' sent home with no fight',[bad0.r.saves,bad0.r.stats]);
  ok(sm(bad0.w).every(m=>m&&m.resolved&&m.receipt&&!m.receipt.failed),'(e) every siege fought (no "came home with nothing" receipt)',sm(bad0.w).map(m=>m&&m.receipt&&m.receipt.note));
  const D3=allDiffs(snap(old.w),snap(bad0.w)); console.log('      differing fields, old way with failed saves vs old: '+(D3.length?D3.join(' | '):'none'));
  ok(D3.every(harness),'(e) the world is byte-identical to the old way without failures',D3.filter(d=>!harness(d)));
  // ---------- (d) players read their results while the line settles (clock running) ----------
  fs.writeFileSync(db,W0); for(const f of fs.readdirSync(temp)) if(f!=='world.json') fs.rmSync(path.join(temp,f),{recursive:true,force:true});
  ENV={DB_STORE:'split'}; await start(adminId);
  const t0=Date.now(), calls=A.map((u,i)=>req('/api/world/siege/resolve',u,{marchId:marches[i],requestId:'sr'+i}).then(r=>({r,ms:Date.now()-t0})));
  const tick=req('/api/dev/arrival-settle',admin,{});
  const got=await Promise.all(calls); await tick; await sleep(800); await stop();
  const wd=WS.readWorld(db), dm=sm(wd);
  ok(got.every(x=>x.r.status===200||x.r.status===503),'(d) every call answered (a result, or "busy - in a moment")',got.map(x=>x.r.status));
  const mine=got.map((x,i)=>({x,m:dm[i]})).filter(({x})=>x.r.status===200&&x.r.data&&x.r.data.ok);
  ok(mine.length>=12,'(d) '+mine.length+' of 24 players got their result while the line settled',got.map(x=>x.r.status));
  ok(mine.every(({x,m})=>m&&m.resolved&&JSON.stringify(x.r.data.noteReasons)===JSON.stringify(m.receipt.noteReasons)&&x.r.data.won===m.receipt.won),'(d) every answer is the result on disk');
  console.log('      answer times (ms): '+got.map(x=>x.ms).sort((a,b)=>a-b).join(' '));
  console.log('\ntest_siege_batch_1522.js: '+P+' checks passed, 0 failed');
  try{ fs.rmSync(temp,{recursive:true,force:true}); }catch(_){}
})().catch(async e=>{ console.error('FAIL',e.message,log.slice(-1500)); try{ await stop(); }catch(_){} process.exit(1); });
