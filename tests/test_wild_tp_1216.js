// v1543 WILD TELEPORT RULE (Phil 16 Dec 2026: "6 for cooldown on scroll, you get 1 free every 24 hours, free doesn't stack").
// Real server on a free port + temp DB, its clock moved by the test (clock.cjs, as test_shops_1533.js), POST /api/world/relocate kind 'wild':
//  1. the free one first: a scroll is NOT spent while the free use is ready
//  2. free used -> the next wild teleport takes a Wild Teleport Scroll
//  3. a second scroll inside 6 h is refused (coded refusal, nothing spent, castle stays); a scroll after 6 h works
//  4. the free use comes back 24 h after the last FREE use - not before (a scroll is spent at 23:59), and yes at 24:01
//  5. the free use does not stack: after 48 h idle one free use, then the next is refused (no scroll left)
//  6. requestId stays idempotent: a replayed request answers the same reply, moves nothing and spends nothing
//  7. saved timestamps migrate cleanly: an old account whose free use was ready under the 6 h rule keeps it; one that used it 2 h ago
//     gets it at the old 6 h time (4 h later), not 22 h later; the migration runs once
//  8. the view tells the client both times; the page reads them and shows free ready / next free / next scroll use; the new texts and
//     the refusal are in all 16 languages; patch note 1.9.94 is in all 15 content packs + en-XA
// Asserts (non-zero exit).
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),cp=require('child_process'),vm=require('vm');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-wildtp1216-')), dbFile=path.join(dir,'db.json');
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+(typeof x==='string'?x:JSON.stringify(x)).slice(0,400):'')); pass++; console.log('  ok   '+m); };
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const H=3600000, M=60000;
fs.writeFileSync(path.join(dir,'clock.cjs'),"const RealDate=Date;let off=Number(process.env.FIXTURE_T0)-RealDate.now();global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[RealDate.now()+off]));}static now(){return RealDate.now()+off;}};process.on('message',m=>{if(m&&typeof m.add==='number'){off+=m.add;process.send({off});}});");
const T0=Date.UTC(2026,11,16,16,0,0);   // 11:00 ET, Wednesday 16 Dec 2026
let port,base,child,log='',clockAdd=0;
async function start(){ child=cp.spawn(process.execPath,['--require',path.join(dir,'clock.cjs'),'server.js'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe','ipc'],
    env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,FIXTURE_T0:String(T0+clockAdd),NODE_ENV:'test',GAME_URL:'http://127.0.0.1:1'}});
  child.stdout.on('data',x=>{ log=(log+x).slice(-8000); }); child.stderr.on('data',x=>{ log=(log+x).slice(-8000); });
  for(const t0=Date.now();Date.now()-t0<60000;){ if(child.exitCode!==null) throw Error('server exited: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(100); } throw Error('no start '+log); }
async function stop(){ if(!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function advance(ms){ clockAdd+=ms; await new Promise((ok,no)=>{ const to=setTimeout(()=>no(Error('clock ipc')),5000); child.once('message',()=>{ clearTimeout(to); ok(); }); child.send({add:ms}); }); }
const P={};
async function call(who,route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':P[who].token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
async function editDB(fn){ await delay(300); await stop(); const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); fn(db.users,db); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8');
const INC=JSON.parse(srv.match(/const D_TROOP_INC=(\[[^\]]*\])/)[1]);
const pxFor=L=>{ let c=0; for(let i=2;i<=L;i++) c+=INC[i-2]; return c; };
const state=async who=>{ const r=await call(who,'/api/world/state'); assert(r.data&&r.data.ok&&!r.data.locked,'world state '+who+' '+JSON.stringify(r.data).slice(0,200)); return r.data; };
const wild=(who,rid)=>call(who,'/api/world/relocate',{kind:'wild',requestId:rid});
const SCROLL_CD='A Wild Teleport Scroll can be used once every 6 hours.', NO_SCROLL='Wild teleport is on cooldown and no scroll remains.';

(async()=>{ try{
  port=await new Promise(r=>{ const s=net.createServer(); s.listen(0,'127.0.0.1',()=>{ const p=s.address().port; s.close(()=>r(p)); }); }); base='http://127.0.0.1:'+port;
  await start();
  for(const n of ['A','B','C']){ const g=await fetch(base+'/api/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceId:'wildtp1216-'+n+'-'+Date.now()})}).then(r=>r.json());
    P[n]={token:g.token,id:g.profile.id}; await call(n,'/api/ledger'); }
  await editDB(us=>{ for(const n of ['A','B','C']){ const u=us[P[n].id]; u.led.px=pxFor(30); } });
  for(const n of ['A','B','C']) await state(n);   // the castles are placed
  await editDB(us=>{ const a=us[P.A.id]; a.worldTravel=Object.assign({},a.worldTravel||{},{wildScrolls:3});
    const sNow=T0+clockAdd;   // the server clock restarts at T0+clockAdd
    us[P.B.id].worldTravel={teleUsed:0,teleScrolls:0,wildScrolls:0,wildLast:sNow-2*H,lastTransfer:0};    // old save: free used 2 h ago (old rule: back in 4 h)
    us[P.C.id].worldTravel={teleUsed:0,teleScrolls:0,wildScrolls:0,wildLast:sNow-10*H,lastTransfer:0}; });  // old save: free ready (used 10 h ago)

  console.log('== 8a. the view tells both times ==');
  let s=await state('A');
  ok(s.wildFreeMs===24*H&&s.wildScrollMs===6*H,'the world view sends the free time (24 h) and the scroll cooldown (6 h)',{f:s.wildFreeMs,s:s.wildScrollMs});
  ok(s.wildLast===0&&s.wildScrollLast===0&&s.wildScrolls===3,'a fresh account: no free use spent, 3 scrolls',s);

  console.log('== 1-2. free once, then a scroll ==');
  const at0={x:s.x,y:s.y};
  let r=await wild('A','w1'); ok(r.status===200&&r.data.ok,'wild 1 is accepted',r.data);
  ok(r.data.wildScrolls===3&&r.data.wildLast>0,'wild 1 used the FREE one (no scroll spent)',r.data);
  ok(r.data.x!==at0.x||r.data.y!==at0.y,'wild 1 moved the castle');
  const tFree1=r.data.wildLast, at1={x:r.data.x,y:r.data.y};
  console.log('== 6. requestId idempotent ==');
  let rr=await wild('A','w1'); ok(rr.status===200&&rr.data.ok&&rr.data.x===at1.x&&rr.data.y===at1.y&&rr.data.wildScrolls===3,'a replayed requestId answers the same reply',rr.data);
  s=await state('A'); ok(s.x===at1.x&&s.y===at1.y&&s.wildScrolls===3&&s.wildLast===tFree1,'the replay moved nothing and spent nothing',s);
  r=await wild('A','w2'); ok(r.status===200&&r.data.ok&&r.data.wildScrolls===2&&r.data.wildLast===tFree1&&r.data.wildScrollLast>0,'wild 2 (free used) takes a scroll: 3 -> 2',r.data);
  const tScroll1=r.data.wildScrollLast, at2={x:r.data.x,y:r.data.y};
  rr=await wild('A','w2'); ok(rr.data.ok&&rr.data.wildScrolls===2&&rr.data.x===at2.x,'a replayed scroll requestId spends no second scroll',rr.data);

  console.log('== 3. scroll cooldown 6 h ==');
  r=await wild('A','w3'); ok(r.status===400&&!r.data.ok&&r.data.error===SCROLL_CD&&r.data.errCode==='a_wild_teleport_scroll_can_be','a second scroll inside 6 h is refused with a coded text',r.data);
  s=await state('A'); ok(s.wildScrolls===2&&s.x===at2.x&&s.y===at2.y,'the refusal spent nothing and moved nothing',s);
  await advance(6*H-2*M);
  r=await wild('A','w4'); ok(r.status===400&&r.data.error===SCROLL_CD,'still refused 2 minutes before the 6 h',r.data);
  await advance(3*M);
  r=await wild('A','w5'); ok(r.status===200&&r.data.ok&&r.data.wildScrolls===1&&r.data.wildScrollLast>tScroll1,'a scroll after 6 h works: 2 -> 1',r.data);
  ok(r.data.wildLast===tFree1,'the free use did not come back at 6 h (the scroll was spent, not a free use)');
  const tScroll2=r.data.wildScrollLast;

  console.log('== 4. free back 24 h after the last FREE use ==');
  await advance((tFree1+24*H-M)-tScroll2);   // 23:59 after the free use (> 6 h after the last scroll)
  r=await wild('A','w6'); ok(r.status===200&&r.data.ok&&r.data.wildScrolls===0&&r.data.wildLast===tFree1,'at 23:59 the free use is not back yet - a scroll is spent: 1 -> 0',r.data);
  await advance(2*M);
  r=await wild('A','w7'); ok(r.status===200&&r.data.ok&&r.data.wildScrolls===0&&r.data.wildLast>tFree1,'at 24:01 the free use is back and used (no scroll needed)',r.data);
  r=await wild('A','w8'); ok(r.status===400&&r.data.error===NO_SCROLL&&r.data.errCode==='wild_teleport_is_on_cooldown_and','free used and no scroll: refused',r.data);

  console.log('== 5. free does not stack ==');
  await advance(48*H);
  s=await state('A'); ok(s.wildScrolls===0&&s.wildLast>tFree1,'48 h idle, no scrolls');
  r=await wild('A','w9'); ok(r.status===200&&r.data.ok,'after 48 h idle: one free wild teleport',r.data);
  r=await wild('A','w10'); ok(r.status===400&&r.data.error===NO_SCROLL,'and only one - the 48 h did not stack a second free use',r.data);

  console.log('== 7. old saves migrate cleanly ==');
  r=await wild('C','c1'); ok(r.status===200&&r.data.ok,'an old account whose free use was ready under the 6 h rule keeps it',r.data);
  // B saved 'free used 2 h ago' at the move; the old rule promised the next free use 4 h later. The clock has moved > 4 h since: it is there.
  r=await wild('B','b1'); ok(r.status===200&&r.data.ok&&r.data.wildScrolls===0,'B: the free use the old rule promised (2 h + 4 h) is there',r.data);

  console.log('== 7b. migration math, B-style, without waiting ==');
  await editDB(us=>{ const sNow=T0+clockAdd; us[P.B.id].worldTravel={teleUsed:0,teleScrolls:0,wildScrolls:0,wildLast:sNow-2*H,lastTransfer:0}; });
  r=await wild('B','b2'); ok(r.status===400&&r.data.error===NO_SCROLL,'an old save that used its free one 2 h ago has no free one now');
  s=await state('B'); { const sNow=T0+clockAdd; const due=s.wildLast+24*H-sNow;
    ok(due>4*H-5*M&&due<=4*H+5*M,'its next free use is ~4 h away (the old 6 h promise), not 22 h ('+(due/H).toFixed(2)+' h)'); }
  await advance(4*H+2*M);
  r=await wild('B','b3'); ok(r.status===200&&r.data.ok,'and it comes at that time',r.data);
  s=await state('B'); ok(s.wildLast>0&&r.data.wildLast===s.wildLast,'B: the migration ran once (the new free-use time is kept as written)');

  console.log('== 8b. the page and the language packs ==');
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8').replace(/\r\n/g,'\n');
  { const i=html.indexOf('var WILD_TELE_FREE_MS='),j=html.indexOf('function toggleTeleMode(',i); ok(i>0&&j>i,'the page has the v1543 wild helpers');
    const G={wildTeleLast:0,wildScrollLast:0}; const cx=vm.createContext({G,Date,Math}); vm.runInContext(html.slice(i,j),cx);
    const now=Date.now(); G.wildTeleLast=now-23*H; ok(!cx.wildTeleFreeReady()&&Math.abs(cx.wildTeleNextMs()-H)<5000,'page: free used 23 h ago -> not ready, next free in 1 h');
    G.wildTeleLast=now-48*H; ok(cx.wildTeleFreeReady(),'page: 48 h ago -> free ready');
    G.wildScrollLast=now-5*H; ok(Math.abs(cx.wildScrollNextMs()-H)<5000,'page: scroll used 5 h ago -> next scroll use in 1 h');
    G.wildScrollLast=now-7*H; ok(cx.wildScrollNextMs()===0,'page: scroll used 7 h ago -> a scroll can be used'); }
  { const pop=html.slice(html.indexOf('function openTelePopout('),html.indexOf('function enterTeleMode('));
    ok(/wover\.wild_desc_day/.test(pop)&&/wover\.wild_free_in/.test(pop)&&/wover\.wild_scroll_in/.test(pop)&&/id="tpWild" \$\{!free&&scrollWait>0\?'disabled':''\}/.test(pop),'the Teleport window shows free ready / next free / next scroll use and greys the button while the scroll waits');
    const dw=html.slice(html.indexOf('function doWildTeleport('),html.indexOf('function tapToWorldPct('));
    ok(dw.indexOf("wover.wild_scroll_wait")>0&&dw.indexOf("wover.wild_scroll_wait")<dw.indexOf('buy_wild_q'),'a tap while the scroll waits says when - before any buy-and-jump offer');
    ok(/G\.wildScrollLast=loc\.wildScrollLast\|\|0/.test(html)&&/WILD_TELE_FREE_MS=\+loc\.wildFreeMs/.test(html),'the page adopts the server times'); }
  const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
  const KEYS={'wover.wild_desc_day':'h random s','wover.wild_free_in':'t','wover.wild_scroll_in':'t','wover.wild_scroll_wait':'h t','err.a_wild_teleport_scroll_can_be':''};
  const ph=x=>[...String(x).matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort().join(' ');
  const EN0=JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8'));
  for(const c of CODES){ const d=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'));
    const bad=Object.entries(KEYS).filter(([k,v])=>typeof d[k]!=='string'||!d[k].trim()||ph(d[k])!==v||(c!=='en'&&d[k]===EN0[k]));
    ok(!bad.length,c+': the new wild texts are there, translated, with their placeholders',bad.map(b=>b[0]).join(', ')); }
  { const en=JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8')); const page=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
    ok(page.includes('\nconst EW_LANG_EN='+JSON.stringify(en)+';'),'the page carries the same English pack');
    const V=JSON.parse(page.match(/\nconst EW_LANG_V=(\{.*?\});/)[1]), h8=t=>require('crypto').createHash('sha1').update(t).digest('hex').slice(0,8);
    ok(CODES.every(c=>V[c]===h8(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'))),'EW_LANG_V matches every language pack (players fetch the new words)');
    const CV=JSON.parse(page.match(/\nconst EW_LANG_CV=(\{.*?\});/)[1]);
    ok(CODES.slice(1).every(c=>CV[c]===h8(fs.readFileSync(path.join(root,'lang',c+'.content.json'),'utf8')))&&CV.qps===h8(fs.readFileSync(path.join(root,'lang','en-XA.content.json'),'utf8')),'EW_LANG_CV matches every content pack + en-XA'); }
  { const EC=require(path.join(root,'server','error-codes.js')); ok(EC.errorInfo(SCROLL_CD)?.code==='a_wild_teleport_scroll_can_be','the new refusal has a code'); }
  { const feed=JSON.parse(fs.readFileSync(path.join(root,'patchnotes.json'),'utf8')).patches; const n=feed.find(p=>p.ver==='1.9.94');
    ok(n&&/24 hours/.test(n.items.join(' '))&&/6 hours/.test(n.items.join(' ')),'patch note 1.9.94 says 24 h free and 6 h scroll');
    let k=0; const tpl=t=>t.replace(/\{[^{}]*\}|<[^>]*>|&#?\w+;|\d+(?:\.\d+)?/g,m=>('{<&'.includes(m[0])?m:'{'+(k++)+'}'));
    const lines=[n.title,...n.items].map(t=>{ k=0; return tpl(t); });
    for(const c of CODES.slice(1).concat(['en-XA'])){ const d=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.content.json'),'utf8'));
      ok(lines.every(l=>typeof d[l]==='string'&&d[l].trim()&&(c==='en-XA'?d[l]===l:d[l]!==l)),'patch note 1.9.94 is in '+c); }
    ok(!/[A-Z][a-z]+scape|Old School|RuneScape|Clash|Rise of Kingdoms/i.test(JSON.stringify(n)),'the note names no other game'); }

  console.log('test_wild_tp_1216.js: '+pass+' checks passed');
  await stop(); process.exit(0);
}catch(e){ console.error('FAIL',e&&e.stack||e); console.error(log.slice(-3000)); await stop(); process.exit(1); } })();
