// 4 Oct 2026 Guild audit #5 (v992): a guild contribution (the player's gold + daily count and the guild's exp) and a raid start
// (the spent attempt and the open fight) are each ONE durable commit. With the disk refusing the save (a preload hook fails the
// DB rename while a flag file exists) both answer 503 with nothing moved; with the disk back they apply once and survive a restart.
// Asserts (non-zero exit). Control: AUD_SERVER=<pre-fix server copied into the repo root> must FAIL.
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), srvFile=process.env.AUD_SERVER||'server.js', dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-guilddur-'));
const dbFile=path.join(dir,'db.json'), flag=path.join(dir,'FAIL'), hook=path.join(dir,'failhook.cjs');
fs.writeFileSync(hook,"const fs=require('node:fs'),rename=fs.renameSync;\nfs.renameSync=function(a,b){ if(b===process.env.DB_FILE&&fs.existsSync(process.env.FAIL_FLAG)) throw Error('injected rename failure'); return rename.apply(this,arguments); };\n");
let port,base,child,token,id,pass=0,missed=[];
const ok=(c,m)=>{ if(process.env.AUD_SERVER&&!c){ missed.push(m); return; } assert(c,m); pass++; };   /* control: count every miss */
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=spawn(process.execPath,['--require',hook,srvFile],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,FAIL_FLAG:flag},stdio:'ignore',windowsHide:true});
  for(const _t0=Date.now();Date.now()-_t0<60000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok)return; }catch(_){} await delay(100);}   /* 11 Nov: a 60 s deadline, not an iteration count */ throw Error('no start'); }
async function stop(){ if(!child)return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); }   /* 11 Nov: until it has exited (the port is free) */ child=null; }
async function call(route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const led=async()=>{ const l=(await call('/api/ledger')).data; return l.ledger||l; };
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function editDB(fn){ await delay(400); await stop(); const db=disk(); fn(db,db.users[id]); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
(async()=>{ try{
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const g=await call('/api/guest',{deviceId:'guilddur-'+Date.now()}); token=g.data.token; id=g.data.profile.id; await call('/api/ledger');
  await editDB((db,u)=>{ u.led.px=1000; /* v1087: the Guild Hall opens at level 13 */ u.led.gold=5000; u.led.gems=5000; u.led.acad={lv:{academy:0},res:{iron:5000,crystal:5000,silver:5000,coal:5000},learn:{},incAt:Date.now()}; u.led.unlocked.vael=true; u.led.hero.vael=u.led.hero.vael||{xp:0,stars:1,pips:0};
    db.guilds=db.guilds||{}; db.guilds.gd={id:'gd',name:'Durable Guild',leader:id,members:[id],level:1,exp:0}; u.guildId='gd'; });
  // --- contribute
  const mine0=(await call('/api/guild/mine')).data, l0=await led(), gm0=mine0.guild, o=mine0.contrib&&mine0.contrib[0];   /* v1508: one of the 3 offers */
  ok(Array.isArray(mine0.contrib)&&mine0.contrib.length===3&&!!o,'the guild reply carries 3 contribution offers');
  const wallet=(l,r)=>o.kind==='gold'?l.gold:o.kind==='gems'?l.gems:(r&&r[o.res]);
  const after=()=>(o.kind==='res'?5000:o.kind==='gold'?l0.gold:l0.gems)-o.cost;
  fs.writeFileSync(flag,'1');
  const cf=await call('/api/guild/contribute',{slot:0,round:o.round,requestId:'gc-1'});
  ok(cf.status===503&&cf.data.storageFailed===true,'contribute: a failed save answers 503 (got '+cf.status+' '+JSON.stringify(cf.data).slice(0,80)+')');
  const l1=await led(), gm1=(await call('/api/guild/mine')).data.guild;
  ok(l1.gold===l0.gold&&l1.gems===l0.gems&&gm1.exp===gm0.exp,'contribute: gold and guild exp unchanged in memory ('+l0.gold+'->'+l1.gold+', exp '+gm0.exp+'->'+gm1.exp+')');
  fs.unlinkSync(flag);
  const cs=await call('/api/guild/contribute',{slot:0,round:o.round,requestId:'gc-1'});
  ok(cs.status===200&&cs.data.guild&&cs.data.ledger&&wallet(cs.data.ledger,cs.data.res)===after(),'contribute: with the disk back it applies once ('+(cs.data.error||'gold '+(cs.data.ledger&&cs.data.ledger.gold))+')');
  // --- raid start
  fs.writeFileSync(flag,'1');
  const rf=await call('/api/guild/raid/start',{heroIds:['vael'],requestId:'rs-1'});
  ok(rf.status===503&&rf.data.storageFailed===true,'raid start: a failed save answers 503 (got '+rf.status+' '+JSON.stringify(rf.data).slice(0,80)+')');
  const rv=(await call('/api/guild/raid')).data.raid||{};
  ok((rv.attemptsLeft|0)===2,'raid start: no attempt spent (2 a day since v1453; '+rv.attemptsLeft+' left)');
  fs.unlinkSync(flag);
  const rs=await call('/api/guild/raid/start',{heroIds:['vael'],requestId:'rs-1'});
  ok(rs.status===200&&rs.data.ok===true&&rs.data.attemptId,'raid start: with the disk back it opens the fight ('+(rs.data.error||'ok')+')');
  await stop(); const d=disk(); await start();
  ok(d.guilds.gd.exp>=o.exp&&wallet(d.users[id].led,d.users[id].led.acad&&d.users[id].led.acad.res)===after(),'the contribution is on disk after a restart');
  ok(d.guilds.gd.raid&&d.guilds.gd.raid.att&&d.guilds.gd.raid.att[id]&&d.guilds.gd.raid.att[id].id===rs.data.attemptId,'the open raid fight is on disk after a restart');
  if(missed.length){ missed.forEach(m=>console.error('FAIL',m)); process.exitCode=1; }
  console.log('test_guild_durable.js: '+pass+' checks passed, '+missed.length+' failed (server '+srvFile+')');
} catch(e){ console.error('FAIL',e&&e.message||e); process.exitCode=1; } finally { await stop(); } })();
