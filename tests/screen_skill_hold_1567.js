'use strict';
/* v1567 HOLD + TO LEVEL A SKILL, on screen (Phil 17 Dec 2026: "if i click and hold a skill it auto buys it at a slow pace at first, then
   speeding up, if you hold for 1 second it does 1 skill per .5 seconds then .4 then .3 then .2 then .1"; his phone screenshot also showed
   Chrome's "Open image / Copy image" menu over the Skills tab after a long press).
   Phone 2340x1080 (891x411 CSS at 2.625x, Phil's phone), phone 857x396 and PC 1280x720, a real press on the Skills + (CDP touch on the
   phones, the mouse on PC):
     - a tap = exactly one upgrade; a 0.9 s press = exactly one upgrade
     - a 3.2 s hold: the first hold buy about 1 s in, then faster; the level rose by the hold's count; never two upgrade requests
       open at once; nothing more after the release; the button's price, the gold bar and the server agree
     - no browser menu: a long press / right-click on the +, the panel and the town art is stopped (contextmenu defaultPrevented)
   The phone 2340x1080 and PC runs are recorded (VID64 lines = the webm, base64, for the crew folder). */
const fs=require('fs'),path=require('path'),os=require('os');
const H=require('./helpers/screens-lockdown.js');
const test='screen_skill_hold_1567.js';
const C=H.checker(test),shot=H.shooter(test);
const sizes=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080',video:true},{w:857,h:396,touch:true,tag:'phone 857x396'},{w:1280,h:720,touch:false,tag:'PC 1280x720',video:true}];
const KEY='konwu', IDX=0;
const VDIR=path.join(os.tmpdir(),'ew-skill-hold-video-'+process.pid);

async function state(pg){ return pg.evaluate(([k,i])=>{ const b=document.querySelector('#heroDetail [data-skillup="'+i+'"]');
  return {lv:skillLevel(k,i),gold:G.gold,btn:b?(b.textContent||'').replace(/\s+/g,' ').trim():null,dis:b?b.disabled:null,cost:skillUpCost(i,skillLevel(k,i)),
    pGold:(document.getElementById('pGold')||{}).textContent||null,resGold:(document.getElementById('resGold')||{}).textContent||null}; },[KEY,IDX]); }
async function center(pg){ return pg.evaluate(i=>{ const b=document.querySelector('#heroDetail [data-skillup="'+i+'"]'); if(!b) return null; b.scrollIntoView({block:'center'});
  const r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,front:SL.front(b),who:SL.whoAt(b)}; },IDX); }

/* a press of ms milliseconds on the +: CDP touch on a phone (a real touch stream: pointerdown ... pointerup), the mouse on PC */
async function press(pg,cdp,size,ms){ const c=await center(pg); if(!c) return null;
  await pg.evaluate(([x,y])=>{ window._hold={t0:performance.now(),lv:[],last:skillLevel('konwu',0)}; const d=document.createElement('div'); d.id='holdDot';
    d.style.cssText='position:fixed;left:'+(x-22)+'px;top:'+(y-22)+'px;width:44px;height:44px;border-radius:50%;border:3px solid #ff3b30;background:rgba(255,59,48,.25);z-index:2147483647;pointer-events:none';
    document.body.appendChild(d); window._holdT=setInterval(()=>{ const v=skillLevel('konwu',0); if(v!==window._hold.last){ window._hold.lv.push([Math.round(performance.now()-window._hold.t0),v]); window._hold.last=v; } },10); },[c.x,c.y]);
  if(size.touch){ await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:c.x,y:c.y,id:1}]}); await H.wait(ms); await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); }
  else { await pg.mouse.move(c.x,c.y); await pg.mouse.down(); await H.wait(ms); await pg.mouse.up(); }
  await pg.evaluate(()=>{ const d=document.getElementById('holdDot'); if(d) d.remove(); });
  return c; }
async function settle(pg,ms){ await H.wait(ms||1500); return pg.evaluate(()=>{ clearInterval(window._holdT); return window._hold; }); }

async function review(pg,size,app){
  const tag=size.tag;
  /* open requests to the upgrade route, counted as the browser sees them */
  let open=0,maxOpen=0,sent=0; const onReq=r=>{ if(r.url().includes('/api/skill/upgrade')){ open++; sent++; maxOpen=Math.max(maxOpen,open); } };
  const onEnd=r=>{ if(r.url().includes('/api/skill/upgrade')) open--; };
  pg.on('request',onReq); pg.on('requestfinished',onEnd); pg.on('requestfailed',onEnd);
  await pg.evaluate(()=>{ window._cm=[]; window.addEventListener('contextmenu',e=>window._cm.push({prevented:e.defaultPrevented,on:(e.target&&(e.target.id||e.target.tagName))||''}),false); });
  await pg.evaluate(()=>{ detailHero='konwu'; heroTab='skills'; popoutScreen('heroDetail'); });
  await H.clean(pg); await H.prep(pg); await H.wait(1200);
  const cdp=size.touch?await pg._ctx.newCDPSession(pg):null;
  const c0=await center(pg);
  C.ok(!!c0&&c0.front,tag+' the Skills + is on screen and nothing covers it',c0);
  const s0=await state(pg); await shot(pg,tag+'-before',{quality:80});

  /* 1. a tap = one upgrade */
  if(size.touch) await pg.touchscreen.tap(c0.x,c0.y); else await pg.mouse.click(c0.x,c0.y);
  await H.wait(1500); const s1=await state(pg);
  C.ok(s1.lv===s0.lv+1,tag+' a tap = exactly one upgrade',{before:s0.lv,after:s1.lv});

  /* 2. a 0.9 s press = one upgrade (no hold buy yet; the release is the tap) */
  await press(pg,cdp,size,900); const h09=await settle(pg,1500); const s2=await state(pg);
  C.ok(s2.lv===s1.lv+1,tag+' a 0.9 s press = exactly one upgrade',{before:s1.lv,after:s2.lv,times:h09.lv});

  /* 3. a 3.2 s hold */
  const sentBefore=sent; maxOpen=0;
  await press(pg,cdp,size,3200); const atRelease=await state(pg);
  const h=await settle(pg,1800); const s3=await state(pg);
  const times=h.lv.map(x=>x[0]), n=s3.lv-s2.lv, gaps=times.slice(1).map((t,i)=>t-times[i]);
  console.log('HOLD '+tag+' '+JSON.stringify({n,times,gaps,sent:sent-sentBefore,maxOpen}));
  C.ok(times.length>0&&times[0]>=950&&times[0]<=1600,tag+' the first hold buy lands about 1 s into the hold (request + reply included)',times[0]);
  C.ok(n>=8&&n<=14,tag+' a 3.2 s hold bought '+n+' (the clock allows 13: 1.0, 1.5, 1.9, 2.2, 2.4, then every 0.1 s to 3.2; slow replies may drop a few)',n);
  C.ok(gaps.length>=4&&gaps[0]>=300&&gaps.slice(-3).every(g=>g<=gaps[0]),tag+' it speeds up: the last gaps are shorter than the first',gaps);
  C.ok(maxOpen===1,tag+' never two upgrade requests open at once',maxOpen);
  C.ok(sent-sentBefore===n,tag+' one request per upgrade, none refused',{sent:sent-sentBefore,n});
  C.ok(s3.lv<=atRelease.lv+1,tag+' nothing more after the release (at most the one reply already on its way)',{atRelease:atRelease.lv,after:s3.lv});
  const srv=await pg.evaluate(async()=>{ await ledgerSync(); return {lv:skillLevel('konwu',0),gold:G.gold}; });
  C.ok(srv.lv===s3.lv&&srv.gold===s3.gold,tag+' the server ledger agrees (level and gold)',{page:{lv:s3.lv,gold:s3.gold},server:srv});
  C.ok(s3.btn&&s3.btn.replace(/\D/g,'')===String(s3.cost),tag+' the + shows the new price',{btn:s3.btn,cost:s3.cost});
  C.ok(String(s3.gold)===String(s3.pGold).replace(/\D/g,'')||String(s3.gold)===String(s3.resGold).replace(/\D/g,''),tag+' the gold bar shows the new gold',{gold:s3.gold,pGold:s3.pGold,resGold:s3.resGold});
  C.ok(s0.gold-s3.gold>0,tag+' gold was spent',{from:s0.gold,to:s3.gold});
  await shot(pg,tag+'-after-hold',{quality:80});

  /* 4. no browser long-press / right-click menu: on the +, on the skills panel, on the town art behind */
  const c=await center(pg);
  if(size.touch){ /* a synthetic long-press menu event on each (headless has no long-press menu of its own) */ }
  else { await pg.mouse.click(c.x,c.y,{button:'right'}); }
  const menus=await pg.evaluate(()=>{ const out={}; const fire=(n,el)=>{ if(!el){ out[n]='missing'; return; } const ev=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2}); el.dispatchEvent(ev); out[n]=ev.defaultPrevented; };
    fire('plus',document.querySelector('#heroDetail [data-skillup="0"]')); fire('panel',document.getElementById('heroDetailBody')); fire('town',document.getElementById('townImg')); fire('body',document.body);
    const cs=el=>el?getComputedStyle(el).webkitTouchCallout||getComputedStyle(el).getPropertyValue('-webkit-touch-callout'):null;
    out.callout={plus:cs(document.querySelector('#heroDetail [data-skillup="0"]')),town:cs(document.getElementById('townImg'))}; out.seen=window._cm.slice(); return out; });
  C.ok(menus.plus===true&&menus.panel===true&&menus.town===true&&menus.body===true,tag+' a long press / right-click opens no browser menu (+, panel, town art, page)',menus);
  C.ok(menus.seen.length>0&&menus.seen.every(x=>x.prevented),tag+' every menu event the page saw (real ones included) was stopped',menus.seen);
  const s4=await state(pg); C.ok(s4.lv===s3.lv,tag+' the right-click / menu events bought nothing',{before:s3.lv,after:s4.lv});
  C.ok(await pg.evaluate(()=>{ const i=document.createElement('input'); document.body.appendChild(i); const ev=new MouseEvent('contextmenu',{bubbles:true,cancelable:true}); i.dispatchEvent(ev); i.remove(); return !ev.defaultPrevented; }),tag+' a text field keeps its menu');

  /* 5. leaving the + stops the hold (mouse: move off; phone: the finger slides off) */
  { const before=(await state(pg)).lv; const p=await center(pg);
    await pg.evaluate(()=>{ window._hold={t0:performance.now(),lv:[],last:skillLevel('konwu',0)}; window._holdT=setInterval(()=>{ const v=skillLevel('konwu',0); if(v!==window._hold.last){ window._hold.lv.push([Math.round(performance.now()-window._hold.t0),v]); window._hold.last=v; } },10); });
    if(size.touch){ await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y,id:1}]}); await H.wait(1300); await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x,y:p.y-120,id:1}]}); await H.wait(1500); await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); }
    else { await pg.mouse.move(p.x,p.y); await pg.mouse.down(); await H.wait(1300); await pg.mouse.move(p.x,p.y-120,{steps:4}); await H.wait(1500); await pg.mouse.up(); }
    const hh=await settle(pg,1000); const after=(await state(pg)).lv;
    C.ok(after-before>=1&&after-before<=2,tag+' moving off the + stops the hold (1 buy at 1.0 s, none after leaving)',{bought:after-before,times:hh.lv}); }

  pg.off('request',onReq); pg.off('requestfinished',onEnd); pg.off('requestfailed',onEnd);
  C.ok(!pg._errs.length,tag+' no uncaught page errors',pg._errs);
}

(async()=>{
  const {file}=H.seedDB({konwu:100,vael:100},u=>{ u.led.gold=5000000; });
  const app=await H.server(file);
  fs.mkdirSync(VDIR,{recursive:true});
  try{
    for(const size of sizes){
      const o=Object.assign({},size); if(size.video) o.ctxOpt={recordVideo:{dir:VDIR,size:{width:size.w,height:size.h}}};
      const pg=await H.game(app.port,o); let vpath=null;
      try{ try{ vpath=pg.video()?await pg.video().path():null; }catch(_){} await review(pg,size,app); }
      catch(e){ C.ok(false,size.tag+' finished',String(e.stack||e).slice(0,900)); }
      finally{ await pg._ctx.close(); }
      if(vpath&&fs.existsSync(vpath)){ const buf=fs.readFileSync(vpath); console.log('VID64 '+test.replace(/\.js$/,'')+'/'+size.tag.replace(/[^A-Za-z0-9]+/g,'_')+'.webm '+buf.toString('base64')); console.log('  INFO   video '+size.tag+' '+buf.length+' bytes'); }
    }
  }catch(e){ C.ok(false,'skill hold fixture finished',String(e.stack||e).slice(0,900)); }
  finally{ await H.closeBrowser(); await app.stop(); }
  C.done();
})();
