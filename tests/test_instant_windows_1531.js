'use strict';
// v1531 INSTANT WINDOWS (Phil 14 Dec 2026, playing live on his phone: "it seemed like almost everything was leveled off at 1 second delay.
// Almost half the windows I tried to open. That needs to be fixed i want 1 seconds to be rare and 10-20 ms to be standard").
// The live servers answer in 0-2 ms; the second was the phone's network (Cloudflare round trip ~150 ms) times the requests a window
// waited for, one after another, before it drew. This test opens every main window in the real page with 150 ms added to EVERY request
// (Chrome's own network emulation, so the browser cache still works) and measures, per window: pass 1 on a device that never opened it
// (informational), pass 2 after a reload of the same device (an update / reopening the app) - first open and second open:
//   shown   = tap -> the window is up (one frame)
//   content = tap -> the window shows its real content (no "Loading..." text, at least 90% of its settled text)
//   net     = tap -> the last request the tap started has its answer (the background refresh)
// It fails if a window is not up at once, or if after the reload its content waits for the network (content >= one round trip on the first
// or second open), and prints the table. CONTROL: IW_ROOT=<a v1530 checkout> fails (the Well, Shrine, Rankings, ... wait).
const fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const {chromium}=require('playwright');
const ROOT=process.env.IW_ROOT?path.resolve(process.env.IW_ROOT):path.join(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-iw1531-')), dbFile=path.join(temp,'db.json');
const LAT=+(process.env.IW_LATENCY_MS||150);
const NET_WAIT_MS=+(process.env.IW_NET_WAIT_MS||LAT);   // a content time at or past one round trip = it waited for the network
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise((res,rej)=>{const s=net.createServer();s.once('error',rej);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});});
let child,browser,fails=0,checks=0,base;
const ok=(c,msg)=>{ checks++; if(c) console.log('  ok   '+msg); else { fails++; console.log('  FAIL '+msg); } };
const env=port=>({...process.env,DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,ALLOW_NEW_GUESTS:'1',REG_PER_MIN:'500',REG_ACCOUNTS_PER_IP:'500',RL_MUL:'1000',SIM_WORKERS:'0'});
async function up(){ for(const t0=Date.now();Date.now()-t0<60000;){ try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(150); } throw new Error('server did not start'); }
async function stop(){ if(!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++) await delay(50); child=null; await delay(300); }
const J=async(p,b,tok)=>(await fetch(base+p,{method:b?'POST':'GET',headers:Object.assign({'content-type':'application/json'},tok?{'x-token':tok}:{}),body:b?JSON.stringify(b):undefined})).json();

/* every main window: how a tap opens it, and the element that is the window */
const WINDOWS=[
  ['Campaign',        "show('campaign')",                       '#campaign'],
  ['Market',          "show('market')",                         '#market'],
  ['Shady Market',    "show('shadymarket')",                    '#shadymarket'],
  ['Temple of Ash',   "show('temple')",                         '#temple'],
  ['Academy',         "show('tech')",                           '#tech'],
  ['Bulletin Board',  "show('rankings')",                       '#rankings'],
  ['Vault',           "show('dungeon')",                        '#dungeon'],
  ['Wishing Pool',    "show('wishing')",                        '#wishing'],
  ['Arena',           "show('arena')",                          '#arena'],
  ['Watch Tower',     "show('watchtower')",                     '#watchtower'],
  ['Guild Hall',      "show('guild')",                          '#guild'],
  ['Island of Trials',"show('skyisland')",                      '#skyisland'],
  ['Forge',           "show('forge')",                          '#forge'],
  ['City Wall',       "WALL_TAB='wall'; show('wall')",          '#wall'],
  ["Witches Hut",     "WALL_TAB='cauldron'; show('wall')",      '#wall'],
  ['Starless Well',   "openWell()",                             '#wlMap'],
  ['War Shrine',      "openShrine()",                           '#wsMap'],
  ['Heroes',          "popoutScreen('heroesPanel')",            '#heroesPanel'],
  ['Bag',             "popoutScreen('bag')",                    '#bag'],
  ['Quests',          "popoutScreen('quest')",                  '#quest'],
  ['Sign-In',         "popoutScreen('signin')",                 '#signin'],
  ['Mail',            "popoutScreen('mail')",                   '#mail'],
  ['Settings',        "popoutScreen('settings')",               '#settings'],
  ['Profile',         "openProfile()",                          '#profileModal'],
  ['Stage 1-1 card',  "show('campaign'); openStageModal(1,'normal')", '#stageModal'],
];
const LOADING=/Loading|loading…|Downloading/;

/* in the page: open one window and sample every frame until its requests are answered and it has settled */
async function measure(page,open,sel){
  return page.evaluate(async([open,sel,LOADING_SRC])=>{
    const LOADING=new RegExp(LOADING_SRC);
    const W=window.__iw; W.reqs=[]; W.t0=performance.now();
    const t0=W.t0; (0,eval)(open); const tSync=performance.now()-t0;
    const samples=[]; let lastBusy=performance.now();
    const look=()=>{ const el=document.querySelector(sel); if(!el) return {up:false,len:0,loading:false,imgs:0};
      const cs=getComputedStyle(el), r=el.getBoundingClientRect(); const up=cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>40&&r.height>40;
      const txt=up?(el.innerText||''):''; let imgs=0; if(up) el.querySelectorAll('img').forEach(i=>{ if(i.getClientRects().length&&!i.complete) imgs++; });
      return {up,len:txt.replace(/\s+/g,'').length,loading:LOADING.test(txt),imgs}; };
    await new Promise(done=>{ const step=()=>{ const now=performance.now(), t=now-t0; const s=look(); s.t=t; samples.push(s);
        const pending=W.reqs.some(q=>q.end==null); if(pending) lastBusy=now;
        if((t>700&&!pending&&now-lastBusy>500)||t>12000) return done(); requestAnimationFrame(step); };
      requestAnimationFrame(step); });
    const fin=samples[samples.length-1]; const finLen=fin.len;
    const first=(f)=>{ const s=samples.find(f); return s?Math.round(s.t):null; };
    const net=W.reqs.reduce((m,q)=>Math.max(m,q.end==null?99999:q.end-t0),0);
    return { sync:Math.round(tSync), shown:first(s=>s.up), content:first(s=>s.up&&!s.loading&&s.len>0&&s.len>=0.9*finLen),
      imgs:first(s=>s.up&&s.imgs===0), net:Math.round(net), finLen, loadingAtEnd:fin.loading,
      reqs:W.reqs.map(q=>({u:q.u, s:Math.round(q.start-t0), e:q.end==null?null:Math.round(q.end-t0)})) };
  },[open,sel,LOADING.source]);
}
async function home(page){ await page.evaluate(()=>{ try{ const w=document.getElementById('wlMap'); if(w) w.remove(); }catch(e){} try{ if(typeof wsClose==='function'&&document.getElementById('wsMap')) wsClose(); }catch(e){}
  try{ document.getElementById('profileModal').classList.remove('active'); }catch(e){} try{ document.getElementById('stageModal').classList.remove('active'); }catch(e){} try{ closePopout(); }catch(e){} show('home'); }); await delay(400); }

(async()=>{ try{
  const port=await freePort(); base='http://127.0.0.1:'+port;
  child=spawn(process.execPath,['server.js'],{cwd:ROOT,env:env(port),stdio:'ignore',windowsHide:true}); await up();
  const U=await J('/api/register',{name:'Iw1531a',pass:'password1'}); await J('/api/ledger',null,U.token);
  await delay(600); await stop();
  { const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); const u=db.users[U.profile.id]; if(u.led) u.led.px=99000000; fs.writeFileSync(dbFile,JSON.stringify(db)); }
  child=spawn(process.execPath,['server.js'],{cwd:ROOT,env:env(port),stdio:'ignore',windowsHide:true}); await up();
  const L=await J('/api/login',{name:'Iw1531a',pass:'password1'}); if(!L.token) throw new Error('login '+JSON.stringify(L).slice(0,200));
  browser=await chromium.launch({args:['--disable-audio-output','--use-gl=swiftshader','--enable-unsafe-swiftshader'],ignoreDefaultArgs:['--mute-audio']});
  const ctx=await browser.newContext({viewport:{width:844,height:390},serviceWorkers:'block'}); const page=await ctx.newPage(); const errs=[];
  page.on('pageerror',e=>errs.push(String(e.message||e)));
  await page.addInitScript(([tok,id,name])=>{ try{ window.AudioContext=undefined; window.webkitAudioContext=undefined; }catch(e){}
    try{ localStorage.setItem('ew_acc',JSON.stringify({token:tok,id,name})); localStorage.setItem('ew_tos_accepted','9999'); }catch(e){}
    /* every request the page makes, with its start and end (the window's own requests are the ones after the tap) */
    window.__iw={reqs:[],t0:0}; const F=window.fetch;
    window.fetch=function(u,o){ const q={u:String(u&&u.url||u).replace(/^https?:\/\/[^/]+/,'').slice(0,80),start:performance.now(),end:null};
      const W=window.__iw; if(W.t0) W.reqs.push(q); const p=F.apply(this,arguments); p.then(()=>{q.end=performance.now();},()=>{q.end=performance.now();}); return p; };
  },[L.token,L.profile.id,L.profile.name]);
  const cdp=await ctx.newCDPSession(page); await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:LAT,downloadThroughput:20e6/8,uploadThroughput:5e6/8});
  const boot=async()=>{
    await page.goto(base+'/play',{waitUntil:'load',timeout:120000});
    await page.waitForFunction(()=>typeof show==='function'&&typeof ACC!=='undefined'&&ACC.token&&typeof _cloudReady!=='undefined'&&_cloudReady,null,{timeout:120000});
    await page.evaluate(()=>{ const p=document.querySelector('.splashPlay'); if(p) p.click(); });
    await delay(1500);
    await page.evaluate(()=>{ G.tutStarted=true; G.tutDone=true; try{_whatsNewDone=true;}catch(e){} document.body.classList.remove('gated');
      document.querySelectorAll('.gmodal-ov').forEach(e=>e.remove()); try{ document.querySelectorAll('#rotateGate').forEach(e=>e.style.display='none'); }catch(e){} show('home'); });
    await delay(4000);   // the page's own sign-in reads finish, as on a phone that has been on the town a few seconds
  };
  const slow=r=>r.reqs.filter(q=>q.e==null||q.e>=LAT).map(q=>q.u+'@'+q.s+'-'+q.e).slice(0,6).join(' ');
  console.log('instant windows 1531: root='+ROOT+' latency '+LAT+' ms per request, 844x390');
  /* pass 1: a device that has never opened these windows (informational: it has nothing to show yet but the window itself) */
  await boot();
  const fresh={};
  for(const [name,open,sel] of WINDOWS){ const n=await measure(page,open,sel); await home(page); fresh[name]=n;
    console.log(`  new device   ${name.padEnd(17)} shown ${String(n.shown).padStart(4)} content ${String(n.content).padStart(5)} net ${String(n.net).padStart(5)}   ${slow(n)}`); }
  /* pass 2: the same device after a reload (an update / reopening the app - what Phil's phone did after the overnight deploys) */
  await boot();
  const rows=[];
  for(const [name,open,sel] of WINDOWS){
    const a=await measure(page,open,sel); await home(page);
    const b=await measure(page,open,sel); await home(page);
    rows.push({name,n:fresh[name],a,b});
    console.log(`  ${name.padEnd(17)} 1st after reload: shown ${String(a.shown).padStart(4)} content ${String(a.content).padStart(5)} net ${String(a.net).padStart(5)} | 2nd: shown ${String(b.shown).padStart(4)} content ${String(b.content).padStart(5)} net ${String(b.net).padStart(5)} | sync ${a.sync}/${b.sync} ms   ${slow(a)}`);
  }
  console.log('\n| window | new device: content ms | 1st open after reload: content ms | its requests done ms | 2nd open: content ms | its requests done ms |');
  for(const r of rows) console.log(`| ${r.name} | ${r.n.content} | ${r.a.content} | ${r.a.net} | ${r.b.content} | ${r.b.net} |`);
  for(const r of rows){
    ok(r.n.shown!=null&&r.n.shown<NET_WAIT_MS, r.name+': new device - the window is up at once ('+r.n.shown+' ms)');
    ok(r.a.shown!=null&&r.a.shown<NET_WAIT_MS, r.name+': after reload - the window is up at once ('+r.a.shown+' ms)');
    ok(r.a.content!=null&&r.a.content<NET_WAIT_MS, r.name+': first open after reload shows its content without waiting for the network ('+r.a.content+' ms < '+NET_WAIT_MS+')');
    ok(r.b.content!=null&&r.b.content<NET_WAIT_MS, r.name+': second open shows its content without waiting for the network ('+r.b.content+' ms < '+NET_WAIT_MS+')');
    ok(!r.a.loadingAtEnd&&!r.b.loadingAtEnd, r.name+': no Loading text once its requests are answered');
  }
  ok(errs.length===0,'no page errors ('+errs.slice(0,3).join(' | ')+')');
  await ctx.close();
  console.log(`instant windows 1531: ${checks-fails}/${checks} checks passed, ${fails} failed`);
  if(fails) process.exitCode=1;
}catch(e){ console.error('FAIL',e); process.exitCode=1; } finally{ if(browser) await browser.close().catch(()=>{}); await stop().catch(()=>{}); try{ fs.rmSync(temp,{recursive:true,force:true}); }catch(e){} } })();
