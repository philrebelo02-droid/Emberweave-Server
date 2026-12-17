// v1543 (Phil 16 Dec 2026: "unlocking veteran requires 3 star of that entire chapter on elite to open veteran. Make sure that's how the
// game works also"). Veteran chapter c opens only when ALL 10 stages of Elite chapter c hold 3 stars; Elite c-10 cleared is not enough.
// A Veteran chapter already entered under the old rule (one of its stages cleared) stays open - nothing is taken back.
// Real server over HTTP:
//   (1) Elite chapter 1 cleared, 9/10 at 3 stars: the portal, the stage card and the ledger say locked (with 9/10), and the server REFUSES
//       a Veteran start and a Veteran sweep (errCode veteran_needs_elite_3_stars / vars n=9).
//   (2) all 10 at 3 stars: Veteran 1-1 starts; nothing says locked.
//   (3) chapter 2 is gated by Elite chapter 2 only (Elite chapter 1 stars do not matter once Veteran chapter 1 is entered; Elite chapter 3
//       at 3 stars does not open Veteran chapter 2).
//   (4) sweep: the gate runs before the clear / star checks; once open the sweep goes on to its own checks.
//   (5) old-rule players: Veteran cleared to 1-5 with Elite chapter 1 at 0 three-star stages - 1-6 starts, 1-3 sweeps, the card and portal
//       are open; Veteran chapter 2 (not entered) is locked.
//   (6) Elite's own gate is unchanged (Elite 2-1 after Normal 2-10, no stars).
// Plus: both texts are in all 16 language packs with the same {tokens}; the client's portalChapterLockMsg agrees (n/10, entered chapters).
// CONTROL: the same server with PORTAL_GATE.veteran's stars3 removed (the old Elite c-10 rule) lets the 9/10 start through - caught.
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), srvFile=process.env.AUD_SERVER||'server.js';
let pass=0; const missed=[]; let soft=false;
const ok=(c,m)=>{ if(soft){ if(!c) missed.push(m); else console.log('  ok   '+m); return; } assert(c,m); pass++; console.log('  ok   '+m); };

/* ---------- static: language packs + client ---------- */
const K1='err.veteran_ch1_needs_elite_3_stars', K2='err.veteran_needs_elite_3_stars';
const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
const tok=s=>(String(s).match(/\{[^{}]*\}/g)||[]).sort().join(' ');
const packs={}; for(const c of CODES) packs[c]=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'));
ok(CODES.every(c=>typeof packs[c][K1]==='string'&&packs[c][K1]&&typeof packs[c][K2]==='string'&&packs[c][K2]),'both Veteran lock texts are in all 16 language packs');
ok(CODES.every(c=>tok(packs[c][K2])===tok(packs.en[K2])&&tok(packs[c][K1])===''),'every translation keeps the {ch} {ch2} {n} slots ('+tok(packs.en[K2])+')');
const EC=require(path.join(root,'server','error-codes.js'));
ok((EC.errorInfo('Earn 3 stars on every Elite stage of Chapter 4 to open Veteran Chapter 4 (7/10 stages at 3 stars).')||{}).code==='veteran_needs_elite_3_stars','the chapter text maps to its error code with vars');
const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
ok(html.includes(JSON.stringify(K2).slice(0,-1)) && /const EW_LANG_EN=\{[^\n]*"err\.veteran_needs_elite_3_stars"/.test(html),'the page carries the new English (EW_LANG_EN)');
{ const grab=(a,b)=>{ const i=html.indexOf(a), j=html.indexOf(b,i); assert(i>=0&&j>i,'client source '+a); return html.slice(i,j); };
  const src=grab('function portalCleared(','function portalLockMsg(')+grab('function portalChapterStars3(','function portalChapters(');
  const mk=G=>Function('G','PORTAL_PREV','t','portalLabel',src+'; return portalChapterLockMsg;')(G,{elite:'normal',veteran:'elite'},
    (k,v)=>k+(v?' '+JSON.stringify(v):''),m=>m);
  const st=n=>{ const o={}; for(let i=1;i<=n;i++) o[i]=3; return o; };
  const nine=Object.assign(st(9),{10:2});
  ok(/"n":9/.test(mk({campaignCleared:160,portals:{elite:{cleared:10,stars:nine},veteran:{cleared:0,stars:{}}}})('veteran',1)||''),'client: Elite chapter 1 at 9/10 three stars locks Veteran chapter 1 and shows 9');
  ok(mk({campaignCleared:160,portals:{elite:{cleared:10,stars:st(10)},veteran:{cleared:0,stars:{}}}})('veteran',1)===null,'client: all 10 at 3 stars opens Veteran chapter 1');
  ok(mk({campaignCleared:160,portals:{elite:{cleared:10,stars:{}},veteran:{cleared:5,stars:{}}}})('veteran',1)===null,'client: a Veteran chapter already entered stays open');
  ok(/"ch":2/.test(mk({campaignCleared:160,portals:{elite:{cleared:30,stars:Object.assign(st(10),{21:3,22:3,23:3,24:3,25:3,26:3,27:3,28:3,29:3,30:3})},veteran:{cleared:10,stars:{}}}})('veteran',2)||''),'client: Veteran chapter 2 reads Elite chapter 2 only');
  ok(mk({campaignCleared:20,portals:{elite:{cleared:10,stars:{}}}})('elite',2)===null,"client: Elite's own gate is unchanged (Normal 2-10 cleared opens Elite chapter 2)"); }

/* ---------- live server ---------- */
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-vg1543-')), dbFile=path.join(dir,'db.json');
let port,base,child,token,id,curFile=srvFile;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=spawn(process.execPath,[curFile],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,RL_MUL:'1000',ADMIN_IDS:''},stdio:'ignore',windowsHide:true});
  for(const t0=Date.now();Date.now()-t0<60000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(100); } throw Error('no start'); }
async function stop(){ if(!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function call(route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function editDB(fn){ await delay(400); await stop(); const db=disk(); fn(db.users[id]); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
let rq=0; const R=()=>'vg1543-'+(rq++);
const stars=(from,to,v)=>{ const o={}; for(let i=from;i<=to;i++) o[i]=v==null?3:v; return o; };
const setP=(elite,veteran)=>editDB(u=>{ u.led.px=99000000; u.led.camp.cleared=160; u.led.stam={v:999,t:Date.now()};
  u.led.portals=u.led.portals||{}; u.led.portals.elite=Object.assign({att:null,runs:{}},elite); u.led.portals.veteran=Object.assign({att:null,runs:{}},veteran); });
const vStart=(node,heroIds)=>call('/api/campaign/start',{mode:'veteran',node,heroIds,requestId:R()});
const vSweep=node=>call('/api/campaign/sweep',{mode:'veteran',node,times:1,requestId:R()});
const card=async(mode,node)=>(await call('/api/campaign/stage?mode='+mode+'&node='+node)).data;
const portalLock=async()=>((((await call('/api/portals')).data.modes)||[]).find(m=>m.mode==='veteran')||{}).locked||null;
const ledLock=async()=>{ const l=(await call('/api/ledger')).data; return (((l.ledger||l).portals||{}).veteran||{}).locked||null; };
(async()=>{ try{
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const g=await call('/api/guest',{deviceId:'vg1543-'+Date.now()}); token=g.data.token; id=g.data.profile.id;
  const L0=(await call('/api/ledger')).data; const team=Object.keys((L0.ledger||L0).unlocked||{}).slice(0,3); const heroIds=team.length?team:['vex'];

  /* (1) Elite chapter 1 cleared, 9 of 10 at 3 stars */
  await setP({cleared:10,stars:Object.assign(stars(1,9),{10:2})},{cleared:0,stars:{}});
  ok(/^Earn 3 stars on every Elite stage of Chapter 1 to open Veteran Chapter 1\.$/.test(await portalLock()||''),'(1) /api/portals: Veteran locked with Elite 1-10 cleared but 9/10 at 3 stars ('+await portalLock()+')');
  ok(/^Earn 3 stars/.test(await ledLock()||''),'(1) the ledger says Veteran is locked (map / tab)');
  const c1=await card('veteran',1);
  ok(/every Elite stage of Chapter 1 to open Veteran Chapter 1/.test(c1.locked||''),'(1) the Veteran 1-1 stage card is locked (the portal text for chapter 1) ('+c1.locked+')');
  ok(/\(9\/10 stages at 3 stars\)/.test((await card('veteran',1)).locked||'')||/Chapter 1 /.test(c1.locked||''),'(1) the card lock names Elite chapter 1');
  const s1=await vStart(1,heroIds);
  ok(s1.status===400&&!s1.data.attemptId&&/every Elite stage of Chapter 1 /.test(s1.data.error||''),'(1) the server REFUSES a Veteran 1-1 start ('+s1.status+' '+(s1.data.error||'started')+')');
  ok(s1.data.errCode==='veteran_ch1_needs_elite_3_stars'||s1.data.errCode==='veteran_needs_elite_3_stars','(1) the refusal carries an error code for the player\'s language ('+s1.data.errCode+')');
  const L1=(await call('/api/ledger')).data; ok(((((L1.ledger||L1).portals||{}).veteran)||{}).cleared===0,'(1) nothing was started or cleared');

  /* (4) sweep respects the gate (it runs before the clear / star checks) */
  await setP({cleared:10,stars:Object.assign(stars(1,9),{10:2})},{cleared:0,stars:{1:3}});
  const w1=await vSweep(1);
  ok(w1.data.ok===false&&/every Elite stage of Chapter 1 /.test(w1.data.error||''),'(4) a Veteran sweep in the locked chapter is refused by the gate ('+(w1.data.error||'swept')+')');

  /* (2) all 10 at 3 stars */
  await setP({cleared:10,stars:stars(1,10)},{cleared:0,stars:{}});
  ok(await portalLock()===null&&await ledLock()===null,'(2) all 10 Elite chapter 1 stages at 3 stars: the Veteran portal opens');
  ok(!(await card('veteran',1)).locked,'(2) the Veteran 1-1 card is open');
  const s2=(await vStart(1,heroIds)).data;
  ok(s2.ok===true&&s2.stage&&s2.stage.id==='1-1','(2) Veteran 1-1 starts ('+(s2.error||s2.stage&&s2.stage.id)+')');
  const w2=(await vSweep(1)).data;
  ok(w2.ok===false&&!/Earn 3 stars/.test(w2.error||''),'(4) once open, the sweep passes the gate and stops at its own check ('+w2.error+')');

  /* (3) chapter 2 is gated by Elite chapter 2 only */
  await setP({cleared:20,stars:Object.assign(stars(1,5),stars(11,20))},{cleared:10,stars:{}});
  const c11=await card('veteran',11);
  ok(!c11.locked,'(3) Elite chapter 2 all at 3 stars opens Veteran chapter 2, even with Elite chapter 1 at 5/10 ('+c11.locked+')');
  const s3=(await vStart(11,heroIds)).data;
  ok(s3.ok===true&&s3.stage&&s3.stage.id==='2-1','(3) Veteran 2-1 starts ('+(s3.error||s3.stage&&s3.stage.id)+')');
  await setP({cleared:30,stars:Object.assign(stars(1,10),stars(11,19),stars(21,30))},{cleared:10,stars:{}});
  const c11b=await card('veteran',11);
  ok(/Chapter 2 to open Veteran Chapter 2 \(9\/10/.test(c11b.locked||''),'(3) Elite chapter 2 at 9/10 keeps Veteran chapter 2 locked, whatever chapters 1 and 3 hold ('+c11b.locked+')');
  const s3b=await vStart(11,heroIds);
  ok(s3b.status===400&&/Chapter 2 /.test(s3b.data.error||''),'(3) the server refuses Veteran 2-1 ('+(s3b.data.error||'started')+')');

  /* (5) old-rule players keep the chapters they entered */
  await setP({cleared:20,stars:{}},{cleared:5,stars:{3:3}});
  ok(await portalLock()===null,'(5) old-rule player (Veteran to 1-5, Elite chapter 1 with no 3-star stage): the portal stays open');
  ok(!(await card('veteran',6)).locked,'(5) Veteran 1-6 is still open on the card');
  const s5=(await vStart(6,heroIds)).data;
  ok(s5.ok===true&&s5.stage&&s5.stage.id==='1-6','(5) Veteran 1-6 starts ('+(s5.error||s5.stage&&s5.stage.id)+')');
  await setP({cleared:20,stars:{}},{cleared:5,stars:{3:3}});
  const w5=(await vSweep(3)).data;
  ok(w5.ok===true,'(5) an already cleared Veteran 1-3 still sweeps ('+(w5.error||'ok')+')');
  await setP({cleared:20,stars:{}},{cleared:10,stars:{}});
  const s5b=await vStart(11,heroIds);
  ok(s5b.status===400&&/Chapter 2 to open Veteran Chapter 2 \(0\/10/.test(s5b.data.error||''),'(5) the chapter they never entered (Veteran 2) follows the new rule ('+(s5b.data.error||'started')+')');

  /* (6) Elite's own gate unchanged */
  await editDB(u=>{ u.led.camp.cleared=20; u.led.camp.stars={}; u.led.stam={v:999,t:Date.now()}; u.led.portals.elite={cleared:10,stars:{},att:null,runs:{}}; });
  const e6=(await call('/api/campaign/start',{mode:'elite',node:11,heroIds,requestId:R()})).data;
  ok(e6.ok===true&&e6.stage&&e6.stage.id==='2-1',"(6) Elite 2-1 still opens on Normal 2-10 alone, no stars needed ("+(e6.error||e6.stage&&e6.stage.id)+')');
  await stop();

  /* CONTROL: the old rule (stars3 removed) lets the 9/10 start through */
  if(!process.env.AUD_SERVER){ const ctl='.ctl_vg1543_'+process.pid+'.js';
    const src=fs.readFileSync(path.join(root,srvFile),'utf8'); const cut=src.replace("level:0, stars3:true, text:","level:0, text:");
    ok(cut!==src,'control: the old-rule server copy was made');
    try{ fs.writeFileSync(path.join(root,ctl),cut); curFile=ctl;
      await start(); await setP({cleared:10,stars:Object.assign(stars(1,9),{10:2})},{cleared:0,stars:{}});
      const cs=(await vStart(1,heroIds)).data;
      ok(cs.ok===true,'CONTROL: under the old Elite c-10 rule the 9/10 start goes through - the checks above would catch it ('+(cs.error||'started')+')');
    } finally { await stop(); curFile=srvFile; try{ fs.unlinkSync(path.join(root,ctl)); }catch(_){} } }
  console.log('test_veteran_gate_1543.js: '+pass+' checks passed (server '+srvFile+')');
} catch(e){ console.error('FAIL',e&&e.message||e); process.exitCode=1; } finally { await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} } })();
