// v1524 (test3h-v1522, 11 Dec: the worst replies of every hour, 8-24 s, were all GET /api/rankings - the asker waited for the whole rebuild).
// A reader past the list's minute is answered at once from the last FINISHED list while a new one builds; the new list then replaces it.
// The first read after boot still waits (there is no older list). BB_RANK_STALE=0 = every reader past the minute waits for the new build.
// Real server on a free port + temp DB (3,000 cloned players so the power build takes real time), BB_RANK_TTL_MS=1500.
const fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-rank1524-')), dbFile=path.join(dir,'db.json');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
let port,base,child,checks=0,fails=0; const ok=(c,m)=>{ checks++; if(c) console.log('  ok   '+m); else { fails++; console.log('  FAIL '+m); } };
async function start(env){ child=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,REG_PER_MIN:'500',REG_ACCOUNTS_PER_IP:'500',BB_RANK_TTL_MS:'1500',BB_RANK_WAIT_MS:'0',...(env||{})},stdio:'ignore',windowsHide:true});
  for(const t0=Date.now();Date.now()-t0<90000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok)return; }catch(_){} await delay(100); } throw Error('no start'); }
async function stop(){ if(!child)return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function call(route,tok){ const t0=Date.now(); const r=await fetch(base+route,{headers:{'x-token':tok||''}}); let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j,ms:Date.now()-t0}; }
(async()=>{ try{
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const tag=Date.now().toString(36).slice(-4), names=['Ash','Birch'].map(n=>n+tag), tok={};
  for(const n of names){ const r=await fetch(base+'/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:n,pass:'password1'})}).then(r=>r.json()); tok[n]=r.token; }
  for(const n of names) await call('/api/ledger',tok[n]);
  await delay(600); await stop();
  const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); const A=Object.values(db.users).find(u=>u.name===names[0]), B=Object.values(db.users).find(u=>u.name===names[1]);
  A.led.camp.cleared=45; B.led.camp.cleared=30;
  for(const k of Object.keys(A.led.unlocked).filter(k=>A.led.unlocked[k])) A.led.hero[k].stars=5;
  const N=3000; for(let i=0;i<N;i++){ const u=JSON.parse(JSON.stringify(B)); u.id='rkfake'+i; u.name='Fake'+String(i).padStart(4,'0'); delete u.login; delete u.hash; delete u.salt; delete u.email;
    u.led.camp.cleared=1+(i%25); db.users[u.id]=u; }
  fs.writeFileSync(dbFile,JSON.stringify(db));
  const run=async(label,env)=>{ await start(env); const out={};
    for(const board of ['power','campaign']){
      const first=await call('/api/rankings?board='+board,tok[names[0]]); ok(first.status===200&&first.data.ok,label+' '+board+': first read after boot answers (waits for the build: '+first.ms+' ms, build '+first.data.buildMs+' ms)');
      await delay(1700);   // past the list's 1.5 s
      const second=await call('/api/rankings?board='+board,tok[names[0]]);
      let third=second; for(let i=0;i<200&&third.data.builtAt===first.data.builtAt;i++){ await delay(50); third=await call('/api/rankings?board='+board,tok[names[0]]); }
      out[board]={first,second,third}; }
    await stop(); return out; };
  const on=await run('new'), off=await run('off',{BB_RANK_STALE:'0'});
  for(const board of ['power','campaign']){ const n=on[board], o=off[board];
    ok(n.second.status===200&&n.second.data.builtAt===n.first.data.builtAt,'new '+board+': a read past the minute answers the last finished list at once ('+n.second.ms+' ms, list built '+n.second.data.builtAt+')');
    ok(JSON.stringify(n.second.data.rows)===JSON.stringify(n.first.data.rows),'new '+board+': that list is the finished one, whole ('+n.second.data.rows.length+' rows)');
    ok(n.third.data.builtAt>n.first.data.builtAt,'new '+board+': the next list replaces it once built (build '+n.third.data.buildMs+' ms)');
    ok(JSON.stringify(n.third.data.rows)===JSON.stringify(n.first.data.rows),'new '+board+': the rebuilt list is the same (nothing changed)');
    ok(n.second.data.me&&n.second.data.me.rank===n.third.data.me.rank,'new '+board+': the caller\'s own place is answered live on both');
    ok(o.second.data.builtAt>o.first.data.builtAt,'off '+board+': a read past the minute waits for the new list (old behaviour, '+o.second.ms+' ms)'); }
  ok(on.power.first.data.rows[0]&&on.power.first.data.rows[0].name===names[0],'power board: the five-star account leads');
  ok(on.power.second.ms<Math.max(250,(on.power.third.data.buildMs|0)),'power: the stale read ('+on.power.second.ms+' ms) does not wait for the build ('+on.power.third.data.buildMs+' ms)');
}catch(e){ fails++; console.log('  FAIL '+(e&&e.stack||e)); } finally { await stop(); try{ fs.renameSync(dir,dir+'-done'); }catch(_){}
  console.log('test_rank_stale_1524.js: '+(checks-fails)+'/'+checks+' checks passed, '+fails+' failed'); if(fails) process.exitCode=1; } })();
