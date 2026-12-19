// v1576 SPIRE ATTEMPTS (Phil 18 Dec 2026: "Okay, cap Spire at 3 attempts per day. And no, this does not include save and continue and coming
// back... So if I join a Spire and then save and quit and then come back to that game, that's still 1 attempt, right?"). Asserts (non-zero exit):
//  A. the numbers: 3 new runs a game day (DSHOP.SPIRE_DAY_RUNS); the 1,000 Spire Coins a day cap is unchanged
//  B. the real server (its clock moved by IPC): GET /api/spire/attempts starts at 3/3 with the next 09:00 ET reset; a Story start uses one,
//     the same requestId again does not; Save and quit + Continue (no server call, the saved token) is still that one attempt and the clear
//     pays; Quit run (run/end quit:true) closes the run, pays 0, keeps the attempt used; the 3rd start leaves 0; a 4th start is refused in
//     both modes (spire_no_attempts_left, no token) - a client claiming a "resume" gets nothing either; the run saved at 0 can still be
//     finished and paid; the next game day (09:00 ET) is 3/3 again; a new run over a saved one uses a new attempt and kills the old token
//  C. the pages: Continue never asks for a token, a new run waits for the server's token, Quit run tells the server, the lobby line and the
//     greyed Play, the game page relays the count; the 4 new texts in 16 languages; patch note 1.9.125 in 15 languages + en-XA
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),cp=require('child_process');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-spiretries1576-')), dbFile=path.join(dir,'db.json');
const DS=require(path.join(root,'server','daily-shops.js'));
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+(typeof x==='string'?x:JSON.stringify(x)).slice(0,500):'')); pass++; console.log('  ok   '+m); };
const delay=ms=>new Promise(r=>setTimeout(r,ms));

console.log('== A. the numbers ==');
ok(DS.SPIRE_DAY_RUNS===3,'3 Spire attempts a game day');
ok(DS.SPIRE_DAY_CAP===1000,'the 1,000 Spire Coins a day cap is unchanged');

console.log('== B. the real server ==');
fs.writeFileSync(path.join(dir,'clock.cjs'),"const RealDate=Date;let off=Number(process.env.FIXTURE_T0)-RealDate.now();global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[RealDate.now()+off]));}static now(){return RealDate.now()+off;}};process.on('message',m=>{if(m&&typeof m.add==='number'){off+=m.add;process.send({off});}});");
const T0=Date.UTC(2026,11,15,15,30,0);   // 15 Dec 10:30 ET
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
async function editDB(fn){ await delay(300); await stop(); const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); fn(db.users,db); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8');
const INC=JSON.parse(srv.match(/const D_TROOP_INC=(\[[^\]]*\])/)[1]);
const pxFor=L=>{ let c=0; for(let i=2;i<=L;i++) c+=INC[i-2]; return c; };
let rq=0; const rid=p=>'t1576-'+p+'-'+(++rq);
const tries=async who=>(await call(who,'/api/spire/attempts')).data;
const coins=async who=>{ const l=(await call(who,'/api/ledger')).data; return ((l.ledger||l).spireCoins)|0; };

(async()=>{ try{
  port=await new Promise(r=>{ const s=net.createServer(); s.listen(0,'127.0.0.1',()=>{ const p=s.address().port; s.close(()=>r(p)); }); }); base='http://127.0.0.1:'+port;
  await start();
  for(const n of ['A','B','C']){ const g=await fetch(base+'/api/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceId:'spiretries1576-'+n+'-'+Date.now()})}).then(r=>r.json());
    P[n]={token:g.token,id:g.profile.id}; await call(n,'/api/ledger'); }
  await editDB(us=>{ for(const n of ['A','B','C']){ us[P[n].id].led.px=pxFor(45); us[P[n].id].led.spireCoins=0; } });

  { const t=await tries('A'), now=T0+clockAdd;
    ok(t.ok===true&&t.left===3&&t.max===3&&t.used===0&&t.open===false,'a fresh day: Attempts today 3/3, no run open',t);
    ok(t.nextReset>now&&t.nextReset-now<=24*3600000&&new Date(t.nextReset).getUTCHours()===14&&new Date(t.nextReset).getUTCMinutes()===0,'the count comes back at the next 09:00 ET (14:00 UTC in December): '+new Date(t.nextReset).toISOString()); }

  // 1. a Story run starts: one attempt. The same request again (a lost reply retried) uses nothing more.
  const r1id=rid('s'), r1=await call('A','/api/spire/run/start',{mode:'story',stage:2,requestId:r1id});
  ok(r1.data.ok===true&&typeof r1.data.tok==='string'&&r1.data.runs&&r1.data.runs.left===2&&r1.data.runs.used===1,'START 1 (Story) gets a token and uses an attempt: 2/3 left',r1.data.runs);
  { const again=await call('A','/api/spire/run/start',{mode:'story',stage:2,requestId:r1id}); ok(again.data.tok===r1.data.tok&&(await tries('A')).left===2,'the same start retried (same requestId) answers the same token and uses no second attempt'); }

  // 2. Save and quit, then come back: the frame keeps the token in its save and Continue calls nothing - still that one attempt
  await advance(12*60000);   // "saved", away for a while
  { const t=await tries('A'); ok(t.left===2&&t.open===true,'Save and quit + Continue: still 2/3 left and the server still holds the saved run (open)',t); }
  await advance(20*60000);   // ... played on to the boss
  { const e=await call('A','/api/spire/run/end',{tok:r1.data.tok,won:true,t:1810,requestId:rid('e')});
    ok(e.data.ok===true&&e.data.paid>0,'the continued run is the same run: its clear pays ('+e.data.paid+')',e.data);
    ok((await tries('A')).left===2&&(await tries('A')).open===false,'clearing ends the run and gives nothing back: 2/3 left, no run open'); }

  // 3. a Survive run, then Quit run: the attempt stays used, the run closes, nothing is paid
  const r2=await call('A','/api/spire/run/start',{mode:'survive',requestId:rid('s')});
  ok(r2.data.ok===true&&r2.data.runs.left===1,'START 2 (Survive) uses an attempt: 1/3 left',r2.data.runs);
  await advance(6*60000);
  { const c0=await coins('A'), q=await call('A','/api/spire/run/end',{tok:r2.data.tok,quit:true,t:360,requestId:rid('e')});
    ok(q.data.ok===true&&q.data.quit===true&&q.data.paid===0&&(await coins('A'))===c0,'Quit run closes the run on the server and pays nothing (6 Survive minutes are not paid)',q.data);
    const q2=await call('A','/api/spire/run/end',{tok:r2.data.tok,t:360,requestId:rid('e')}); ok(q2.data.ok===false&&q2.data.errCode==='spire_run_no_pay','... and the quit run\'s token is spent (a later report pays nothing)',q2.data);
    ok((await tries('A')).left===1,'Quit run does not give the attempt back: still 1/3'); }

  // 4. the 3rd start leaves 0; a 4th is refused in both modes, and a "resume" claim changes nothing
  const r3=await call('A','/api/spire/run/start',{mode:'story',stage:1,requestId:rid('s')});
  ok(r3.data.ok===true&&r3.data.runs.left===0,'START 3 uses the last attempt: 0/3',r3.data.runs);
  for(const body of [{mode:'story',stage:1},{mode:'survive'},{mode:'story',stage:1,resume:true,tok:r3.data.tok},{mode:'story',stage:3,resume:true,tok:'deadbeef'}]){
    const r=await call('A','/api/spire/run/start',Object.assign({requestId:rid('s')},body));
    assert(r.status===400&&r.data.ok===false&&r.data.errCode==='spire_no_attempts_left'&&!r.data.tok&&r.data.runs&&r.data.runs.left===0,'4th start '+JSON.stringify(body)+' -> '+JSON.stringify(r.data).slice(0,300)); }
  ok(true,'a 4th new run is refused (Story, Survive, and with a made-up "resume" flag / token): spire_no_attempts_left, no token');
  { const t=await tries('A'); ok(t.left===0&&t.used===3&&t.open===true,'the refusals used nothing and did not touch the saved run 3 (still open)',t); }
  ok(r3.data.ok&&(await call('A','/api/spire/run/end',{tok:'x'+r3.data.tok,t:60,requestId:rid('e')})).data.ok===false,'a wrong token cannot end or pay for the saved run');
  await advance(31*60000);
  { const e=await call('A','/api/spire/run/end',{tok:r3.data.tok,won:true,t:1815,requestId:rid('e')});
    ok(e.data.ok===true&&e.data.paid>0,'at 0 attempts the saved run 3 can still be continued and finished - and it pays ('+e.data.paid+')',e.data); }

  // 5. the next game day: 3/3 again (at the 09:00 ET reset, not before)
  { const t=await tries('A'), now=T0+clockAdd; await advance(t.nextReset-now-60000);
    ok((await tries('A')).left===0,'one minute before 09:00 ET: still 0/3');
    const ref=await call('A','/api/spire/run/start',{mode:'survive',requestId:rid('s')}); ok(ref.data.errCode==='spire_no_attempts_left','... and still refused');
    await advance(2*60000); const t2=await tries('A'); ok(t2.left===3&&t2.used===0,'after 09:00 ET: 3/3 again',t2); }

  // 6. a new run over a saved one is a new attempt; the saved run's token dies
  { const a=await call('A','/api/spire/run/start',{mode:'story',stage:2,requestId:rid('s')}); await advance(60000);
    const b=await call('A','/api/spire/run/start',{mode:'story',stage:2,requestId:rid('s')});
    ok(a.data.ok&&b.data.ok&&b.data.runs.left===1&&a.data.tok!==b.data.tok,'"Start a new run? Your saved run will be lost." - New run uses a second attempt (1/3 left)',b.data.runs);
    await advance(31*60000);
    const ea=await call('A','/api/spire/run/end',{tok:a.data.tok,won:true,t:1810,requestId:rid('e')}); ok(ea.data.ok===false&&ea.data.errCode==='spire_run_no_pay','the run it replaced is gone (its token pays nothing)',ea.data);
    const eb=await call('A','/api/spire/run/end',{tok:b.data.tok,won:true,t:1810,requestId:rid('e')}); ok(eb.data.ok===true,'the new run pays as before',eb.data); }

  // 7. every player has his own count; old ledgers (no r field) read 0 used
  { ok((await tries('B')).left===3,'another player still has 3/3');
    await editDB(us=>{ const s=us[P.B.id].led.spire||(us[P.B.id].led.spire={}); s.day={k:(s.day&&s.day.k)||'',n:0}; });
    const t=await tries('B'); ok(t.left===3,'a game day saved before this build (no attempt count) reads 3/3',t); }
  // 8. a start whose reply is lost or late never costs an attempt without a run: the same requestId brings the run already granted
  { const pend=async id=>(await call('B','/api/spire/attempts?pend='+encodeURIComponent(id))).data, id=rid('late');
    const g=await call('B','/api/spire/run/start',{mode:'story',stage:2,requestId:id,n:1});
    ok(g.data.ok&&(await tries('B')).left===2&&(await pend(id)).left===3,'a start whose reply never arrived: the lobby that still waits for it keeps counting 3/3 (2/3 for everyone else)');
    ok((await pend('someone-else')).left===2,'... only for that very start, not for a made-up one');
    const again=await call('B','/api/spire/run/start',{mode:'story',stage:2,requestId:id,n:2});
    ok(again.data.ok&&again.data.tok===g.data.tok&&again.data.runs.left===2&&(await tries('B')).left===2,'Play again (same start): the same run, still one attempt',again.data.runs);
    const sw=await call('B','/api/spire/run/start',{mode:'survive',requestId:id,n:3});
    ok(sw.data.ok&&sw.data.tok===g.data.tok&&sw.data.mode==='survive'&&sw.data.runs.left===2,'Play again in Survive: the waiting run becomes a Survive run, still one attempt',sw.data);
    const old=await call('B','/api/spire/run/start',{mode:'story',stage:2,requestId:id,n:1});
    ok(old.data.ok&&old.data.mode==='survive','an older copy of the request that arrives afterwards changes nothing',old.data);
    await advance(5*60000+1000);
    const e=await call('B','/api/spire/run/end',{tok:g.data.tok,t:300,requestId:rid('e')}); ok(e.data.ok&&e.data.mode==='survive'&&e.data.paid===50,'that run pays as Survive (5 minutes = 50)',e.data);
    const dead=await call('B','/api/spire/run/start',{mode:'story',stage:1,requestId:id,n:4}); ok(dead.status===400&&dead.data.stale===true&&!dead.data.tok&&(await tries('B')).left===2,'after the run ended the old start gives no second run and uses nothing (stale: the page asks for a new one)',dead.data);
    // the last attempt: granted, reply lost -> the waiting lobby still shows 1/3 and can play it; after that 0/3
    await call('B','/api/spire/run/start',{mode:'survive',requestId:rid('s')}); const last=rid('late');
    const l1=await call('B','/api/spire/run/start',{mode:'survive',requestId:last,n:1});
    ok(l1.data.ok&&(await tries('B')).left===0&&(await pend(last)).left===1,'the last attempt with a lost reply still shows 1/3 to the lobby that waits for it');
    const l2=await call('B','/api/spire/run/start',{mode:'survive',requestId:last,n:2}); ok(l2.data.ok&&l2.data.tok===l1.data.tok&&l2.data.runs.left===0,'... and Play brings its run at 0/3',l2.data.runs);
    const l3=await call('B','/api/spire/run/start',{mode:'survive',requestId:rid('s')}); ok(l3.data.errCode==='spire_no_attempts_left','... while a new start is still refused'); }
  // 9. a late start over a SAVED run: until the new run begins, the saved run still ends and pays (pend), and the new one keeps waiting
  { const c0=await call('C','/api/spire/run/start',{mode:'survive',requestId:rid('s')}); await advance(5*60000+1000);
    const id=rid('late'), n1=await call('C','/api/spire/run/start',{mode:'survive',requestId:id,n:1}); ok(c0.data.ok&&n1.data.ok,'C: a saved run, then a new start whose reply is lost');
    const no=await call('C','/api/spire/run/end',{tok:c0.data.tok,t:300,requestId:rid('e')}); ok(no.data.errCode==='spire_run_no_pay','without the waiting start named, the replaced run pays nothing (as before)',no.data);
    const yes=await call('C','/api/spire/run/end',{tok:c0.data.tok,t:300,pend:id,requestId:rid('e')}); ok(yes.data.ok&&yes.data.paid===50,'Continue of the saved run still pays its 5 minutes',yes.data);
    const two=await call('C','/api/spire/run/end',{tok:c0.data.tok,t:300,pend:id,requestId:rid('e')}); ok(two.data.errCode==='spire_run_no_pay','... once only',two.data);
    const n2=await call('C','/api/spire/run/start',{mode:'survive',requestId:id,n:2}); ok(n2.data.ok&&n2.data.tok===n1.data.tok&&n2.data.runs.left===1,'the new run is still waiting, no extra attempt',n2.data.runs); }
  { const r=await fetch(base+'/api/spire/attempts'); ok(r.status===401,'the count needs a signed-in player'); }

  console.log('== C. the pages ==');
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8'), dev=fs.readFileSync(path.join(root,'survivors-dev.html'),'utf8');
  { const go=dev.slice(dev.indexOf("document.getElementById('go').onclick"),dev.indexOf('SKILL_CONTACTS.length = 0;'));
    ok(go.length>200&&!/survivors-run-start/.test(go)&&go.includes("const d = window._resumeTok ? null : window._newRun; if (d) { RUN_TOK = d.tok; if (d.ups && !S.ups) C.applyUps(S, d.ups); }"),'a run never asks for a token itself: Continue keeps the saved one, a new run brings the lobby\'s'); }
  { const lb=dev.slice(dev.indexOf('function lobby()'),dev.indexOf("document.getElementById('go').onclick"));
    ok(/cont\.onclick = \(\) => \{ const s2 = saveRead\(\); if \(s2\) begin\(s2\); \};/.test(lb)&&!/cont\.onclick[^\n]*askRun/.test(lb),'Continue starts the saved run straight away - no server call, no attempt');
    ok(lb.includes("play.onclick = () => { if (saveRead()) { ask.hidden = false; return; } startNew(); };")&&lb.includes("document.getElementById('lbAskYes').onclick = () => startNew();"),'Play and New run (over a saved run) go through startNew');
    ok(lb.includes("askRun(mode, +lbS.value || 1).then(d => { starting = false;")&&/if \(d && d\.tok\) \{ [^\n]*saveDrop\(\); window\._newRun = \{ tok: d\.tok, ups: d\.ups \|\| null \}; begin\(null\); return; \}/.test(lb),'a new run begins only with the server\'s token, and the saved run is dropped only then (a refusal keeps it)');
    ok(lb.includes("play.disabled = !h?.playable || starting || !!(TRIES && TRIES.left <= 0);"),'at 0 attempts Play is greyed (Continue is not)');
    ok(lb.includes("document.getElementById('lbMode').hidden = lbS.hidden = !!TRIES && TRIES.left <= 0;"),'at 0 attempts the new-run pickers (Story / Survive, Stage) step aside, so the line never squeezes the row');
    ok(lb.includes("t('swarm.attempts_today', 'Attempts today: {n}/{max}', { n: TRIES.left, max: TRIES.max })")&&lb.includes("t('swarm.no_attempts', 'No attempts left - resets at {time}', { time: at })"),'the lobby line: Attempts today: n/3, and at 0 the reset time'); }
  ok(/<div class="lbGo"><div class="lbTries" id="lbTries" hidden><\/div><div class="lbSeg" id="lbMode">/.test(dev),'the line sits at the start of the Play row (no new row, no panel size change)');
  ok(/document\.getElementById\('pzQuitYes'\)\.onclick = \(\) => \{ leaving = true; [^\n]*if \(RUN_TOK\) \{ spireAsk\('survivors-run-end', \{ tok: RUN_TOK, quit: true \}\); RUN_TOK = null; \}/.test(dev),'Quit run tells the server the run is over');
  { const q=(dev.match(/document\.getElementById\('pzQuitYes'\)\.onclick = [^\n]*/)||[''])[0].replace(/\/\*.*?\*\//g,'').replace(/\/\/.*$/,'');
    ok(q.includes('SAVE = null; try { localStorage.removeItem(SAVE_KEY); } catch (e) {}'),'Quit run also clears the local save (not commented out), so the quit run is never offered again'); }
  ok(!/pzSave[^\n]*spireAsk/.test(dev),'Save and quit tells the server nothing (the run stays open, the attempt stays one)');
  ok(html.includes("async function spireAttemptsTo(f){ if(!ACC.token) return; const pend=spirePend(), r=await api('/api/spire/attempts'+(pend?'?pend='+encodeURIComponent(pend.rid):''));")&&/survivors-ready'\)\{[^\n]*spireAttemptsTo\(f\); \}/.test(html),'the game page fetches the count when the Spire opens and hands it to the frame');
  ok(html.includes("else post({type:'survivors-run-tok',rid:d.rid,tok:null,runs:(r&&r.runs)||null});")&&html.includes('quit:d.quit===true'),'the game page answers a refused start (tok null + the count) and relays Quit run');
  const KEYS=['swarm.attempts_today','swarm.no_attempts','swarm.start_failed','err.spire_no_attempts_left'];
  const EN=JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8'));
  ok(EN['swarm.attempts_today']==='Attempts today: {n}/{max}'&&EN['swarm.no_attempts']==='No attempts left - resets at {time}'&&EN['err.spire_no_attempts_left']==='No Spire attempts left today.','the English texts');
  ok(dev.includes("'Attempts today: {n}/{max}'")&&dev.includes("'No attempts left - resets at {time}'")&&dev.includes("'Could not start the run. Try again.'"),'the frame\'s English fallbacks are the same text');
  const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
  for(const c of CODES){ const L=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'));
    const miss=KEYS.filter(k=>!L[k]), ph=KEYS.filter(k=>L[k]&&(String(L[k]).match(/\{\w+\}/g)||[]).sort().join()!==(String(EN[k]).match(/\{\w+\}/g)||[]).sort().join()), same=c!=='en'?KEYS.filter(k=>L[k]===EN[k]):[];
    assert(!miss.length&&!ph.length&&!same.length,c+' missing '+miss+' placeholders '+ph+' untranslated '+same); }
  ok(true,'the 4 new texts are in all 16 languages, translated, with the same placeholders');
  { const notes=JSON.parse(fs.readFileSync(path.join(root,'patchnotes.json'),'utf8')).patches, at=notes.findIndex(x=>x.ver==='1.9.125'), n=notes[at]||{items:[]};   // by its number: later builds put newer notes above it
    ok(n.ver==='1.9.125'&&notes[at+1].ver==='1.9.124'&&n.title==='Swarm Spire: 3 attempts a day and clearer fights'&&n.items.length===5&&n.items.includes('You need to be connected to start a new Swarm Spire run.'),'patch note 1.9.125 is there, right above 1.9.124',n);
    const tpl=t=>{ let i=0; return t.replace(/\{[^{}]*\}|<[^>]*>|&#?\w+;|\d+(?:\.\d+)?/g,m=>('{<&'.includes(m[0])?m:'{'+(i++)+'}')); };
    for(const c of CODES.slice(1).concat(['en-XA'])){ const C=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.content.json'),'utf8')); for(const t of [n.title,...n.items]) assert.ok(C[tpl(t)]&&(c==='en-XA'||C[tpl(t)]!==tpl(t)),c+' lacks the 1.9.125 line '+t); }
    ok(true,'the 1.9.125 note is in all 15 languages + en-XA');
    const src=JSON.parse(fs.readFileSync(path.join(root,'patchnotes-sources.json'),'utf8')).patches.find(x=>x.ver==='1.9.125'); ok(src&&src.releases==='v1576','patchnotes-sources: 1.9.125 releases v1576');
    ok(!/\b(fortnite|clash|raid shadow|afk arena|vampire survivors|diablo|league of legends|old school|runescape|hades)\b/i.test(JSON.stringify(n)+KEYS.map(k=>EN[k]).join(' ')),'no new text names another game'); }

  console.log('\ntest_spire_attempts_1576.js: '+pass+' checks passed');
  await stop(); process.exit(0);
} catch(e){ console.error('FAIL',e&&e.message||e); console.error(log.slice(-2000)); await stop(); process.exit(1); } })();
