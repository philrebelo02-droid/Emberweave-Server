// v1543 WATCH TOWER ETA FIX (16 Dec 2026, Phil's order "zero bugs by launch"). Bug: a guildmate's reported march vanished 10 min after their
// game last sent a report, even while it was still on its way, and its ETA was frozen at the reported value.
// Real server on a free port + temp DB, its clock moved by the test (clock.cjs, as test_wild_tp_1216.js). Player A reports a 30-min Defend
// march (and a returning attack row), B reports a 30-min scout on A, then both go idle:
//  1. minute 0: A's own row shows ~30 min left; A sees "B scouting you" with ~30 min left
//  2. minute 20 (report 20 min old, past the 10-min window): the march is still listed with ~10 min left - not frozen at 30, not gone;
//     the returning row (no time left to count) goes with the 10-min window as before
//  3. minute 31: the march has arrived - the row is gone, and the report is let go
//  4. a huge eta (10 days) is capped at 24 h when reported; it is gone after 24 h
//  5. the page counts the reported ETAs down (data-wt-end + watchTickEtas) and keeps the answer time (reported._at)
// Asserts (non-zero exit).
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),cp=require('child_process');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-watcheta1216-')), dbFile=path.join(dir,'db.json');
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+(typeof x==='string'?x:JSON.stringify(x)).slice(0,400):'')); pass++; console.log('  ok   '+m); };
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const H=3600000, M=60000;
fs.writeFileSync(path.join(dir,'clock.cjs'),"const RealDate=Date;let off=Number(process.env.FIXTURE_T0)-RealDate.now();global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[RealDate.now()+off]));}static now(){return RealDate.now()+off;}};process.on('message',m=>{if(m&&typeof m.add==='number'){off+=m.add;process.send({off});}});");
const T0=Date.UTC(2026,11,16,17,0,0);   // 12:00 ET
let port,base,child,log='';
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=cp.spawn(process.execPath,['--require',path.join(dir,'clock.cjs'),'server.js'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe','ipc'],
    env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,FIXTURE_T0:String(T0),NODE_ENV:'test',GAME_URL:'http://127.0.0.1:1'}});
  child.stdout.on('data',x=>{ log=(log+x).slice(-8000); }); child.stderr.on('data',x=>{ log=(log+x).slice(-8000); });
  for(const t0=Date.now();Date.now()-t0<60000;){ if(child.exitCode!==null) throw Error('server exited: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(100); } throw Error('no start '+log); }
async function stop(){ if(!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function advance(ms){ await new Promise((res,no)=>{ const to=setTimeout(()=>no(Error('clock ipc')),5000); child.once('message',()=>{ clearTimeout(to); res(); }); child.send({add:ms}); }); }
const P={};
async function call(who,route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':P[who].token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const watch=async who=>{ const r=await call(who,'/api/watch'); assert(r.status===200&&Array.isArray(r.data.mates),'GET /api/watch '+who+' '+JSON.stringify(r.data).slice(0,200)); return r.data; };
const own=d=>d.mates.find(m=>m.you)||null;
const near=(v,want,tol)=>typeof v==='number'&&Math.abs(v-want)<=tol;

(async()=>{ try{
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  for(const n of ['A','B']){ const g=await fetch(base+'/api/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceId:'watcheta1216-'+n+'-'+Date.now()})}).then(r=>r.json());
    P[n]={token:g.token,id:g.profile.id,name:g.profile.name}; await call(n,'/api/ledger'); }
  ok(P.A.name&&P.B.name&&P.A.name!==P.B.name,'two guests with names',[P.A.name,P.B.name]);

  // A: a 30-min Defend march + a returning attack row; B: a 30-min scout on A. Then both idle.
  let r=await call('A','/api/watch/report',{attacks:[{name:'Ashgate',eta:0,ret:true}],defends:[{name:'Bob Keep',eta:30*M,ret:false}],scouts:[]});
  ok(r.status===200&&r.data.ok,'A reports a 30-min Defend march',r);
  r=await call('B','/api/watch/report',{attacks:[],defends:[],scouts:[{name:P.A.name,eta:30*M,ret:false}]});
  ok(r.status===200&&r.data.ok,'B reports a 30-min scout on A',r);

  // 1. minute 0
  let d=await watch('A');
  ok(own(d)&&own(d).defends.length===1&&near(own(d).defends[0].eta,30*M,5000),'minute 0: the Defend row shows ~30 min left',own(d));
  ok(own(d).attacks.length===1&&own(d).attacks[0].ret===true,'minute 0: the returning row is listed',own(d).attacks);
  ok(d.scoutedBy.length===1&&d.scoutedBy[0].by===P.B.name&&near(d.scoutedBy[0].eta,30*M,5000),'minute 0: "B scouting you" with ~30 min left',d.scoutedBy);

  // 2. minute 20 - the old code dropped the report at minute 10 and showed 30:00 until then
  await advance(20*M);
  d=await watch('A');
  ok(own(d)&&own(d).defends.length===1,'minute 20: the Defend march is still listed (report is 20 min old)',d.mates);
  ok(near(own(d).defends[0].eta,10*M,5000),'minute 20: it shows ~10 min left, not a frozen 30',own(d).defends[0]);
  ok(own(d).attacks.length===0,'minute 20: the returning row (nothing to count) went with the 10-min window, as before',own(d).attacks);
  ok(d.scoutedBy.length===1&&near(d.scoutedBy[0].eta,10*M,5000),'minute 20: "B scouting you" still listed with ~10 min left',d.scoutedBy);

  // 3. minute 31 - arrived
  await advance(11*M);
  d=await watch('A');
  ok(!own(d)||own(d).defends.length===0,'minute 31: the arrived Defend march is gone',d.mates);
  ok(d.scoutedBy.length===0,'minute 31: the arrived scout is gone',d.scoutedBy);
  ok(!own(d),"minute 31: A's report (31 min old, nothing on its way) is let go",d.mates);

  // 4. a huge eta is capped at 24 h
  r=await call('B','/api/watch/report',{attacks:[],defends:[],scouts:[{name:P.A.name,eta:10*24*H,ret:false}]});
  ok(r.status===200&&r.data.ok,'B reports a 10-day scout',r);
  d=await watch('A');
  ok(d.scoutedBy.length===1&&d.scoutedBy[0].eta<=24*H&&d.scoutedBy[0].eta>23*H,'a 10-day eta is capped at 24 h',d.scoutedBy);
  await advance(23*H);
  d=await watch('A');
  ok(d.scoutedBy.length===1&&near(d.scoutedBy[0].eta,1*H,10000),'after 23 h the capped scout shows ~1 h left',d.scoutedBy);
  await advance(1*H+M);
  d=await watch('A');
  ok(d.scoutedBy.length===0,'after 24 h the capped scout is gone - a bad report cannot stay forever',d.scoutedBy);

  // 5. the page counts down
  const page=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  const wp=page.slice(page.indexOf('function watchPaint('),page.indexOf('function watchTickEtas(')+1200);
  ok(/reported\._at=Date\.now\(\)/.test(page),'the page keeps when the server answered (reported._at)');
  ok(wp.includes('data-wt-end')&&wp.includes('setInterval(watchTickEtas,1000)')&&/function watchTickEtas\(\)/.test(wp),'the open tower counts the reported ETAs down each second');
  ok(/clearInterval\(_watchTick\)/.test(wp),'the countdown stops when the tower is closed');

  // 6. the tutorial no longer says reported entries vanish after 10 minutes - in all 16 packs, the page's inline English and its ?v= hashes
  const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'], crypto=require('crypto');
  const packs=Object.fromEntries(CODES.map(c=>[c,fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8')]));
  ok(JSON.parse(packs.en)['ftut.watchtower.3']==='Not in a guild? Then you only see yourself. Every march stays on the tower until it lands. Watch the timers.','English tutorial line: every march stays until it lands');
  ok(CODES.every(c=>{ const v=JSON.parse(packs[c])['ftut.watchtower.3']; return typeof v==='string'&&v&&!/10/.test(v); }),'ftut.watchtower.3 is in all 16 packs and none says 10 minutes');
  const LV=JSON.parse(page.match(/\nconst EW_LANG_V=(\{.*?\});/)[1]);
  ok(CODES.every(c=>LV[c]===crypto.createHash('sha1').update(packs[c]).digest('hex').slice(0,8)),'EW_LANG_V matches every pack (players fetch the new line)');
  ok(page.match(/\nconst EW_LANG_EN=(\{.*?\});\r?\n/)[1]===packs.en,'the inline English dictionary is the new en.json');
  const CV=JSON.parse(page.match(/\nconst EW_LANG_CV=(\{.*?\});/)[1]);
  ok(CODES.slice(1).every(c=>CV[c]===crypto.createHash('sha1').update(fs.readFileSync(path.join(root,'lang',c+'.content.json'),'utf8')).digest('hex').slice(0,8)),'EW_LANG_CV matches every content pack (patch note 1.9.86)');

  console.log('test_watch_eta_1216.js: '+pass+' checks passed');
} catch(e){ console.error('FAIL',e&&e.message||e); if(log) console.error(log.slice(-1500)); process.exitCode=1; } finally { await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} } })();
