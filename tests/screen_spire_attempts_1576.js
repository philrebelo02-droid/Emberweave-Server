'use strict';
/* v1576 (Phil 18 Dec 2026: "cap Spire at 3 attempts per day ... if I join a Spire and then save and quit and then come back to that game, that's
   still 1 attempt"). A real browser on this checkout's server (temp DB, fresh for each case), the Swarm Spire lobby opened the way the game opens it
   (openSurvivors -> the /survivors frame), at phone 2340x1080 (891x411 CSS at 2.625x), 857x396 and PC 1280x720 (+ the Patch Notes window with the 1.9.125 note on 857x396 and PC):
   - 3/3 (fresh day): "Attempts today: 3/3" at the left end of the Play row, Play usable;
   - 1/3: "Attempts today: 1/3"; one tap on Play starts a run and the SERVER now says 0 left (the attempt is used at the start);
   - 0/3: "Attempts today: 0/3" + "No attempts left - resets at <time>", Play greyed (a tap sends nothing: the server still says 3 used), the
     Story / Survive and Stage pickers (new runs only) step aside;
   - 0/3 with a saved run: Continue is there and usable, Play greyed.
   The line is on screen, its text fits, it overlaps none of the row's buttons, and the row keeps its height. One screenshot per view
   (SHOT64 lines; the cluster slot is wiped after the run). Run: node tests/screen_spire_attempts_1576.js */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_spire_attempts_1576.js', C=H.checker(TEST), shot=H.shooter(TEST);
const SIZES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:857,h:396,touch:true,tag:'Phil phone 857x396'},{w:1280,h:720,touch:false,tag:'PC 1280x720'}];
const Q={quality:82};
const HEROES={linnet:60,vael:60,aureth:60,sylthaine:60,vireo:60};
const dayKey=()=>new Date(Date.now()-9*3600000).toLocaleDateString('en-CA',{timeZone:'America/New_York'});   /* the server's nyDayKey (game day from 09:00 ET) */
const seed=used=>H.seedDB(HEROES,u=>{ u.led.spire={day:{k:dayKey(),n:0,r:used},first:{}}; u.led.spireCoins=0; });

async function openSpire(pg,saved){
  if(saved) await pg.evaluate(()=>localStorage.setItem('ew_surv_save_v1',JSON.stringify({v:1,hero:'linnet',at:Date.now(),t:754,level:9,kills:412,mode:'story',stage:2,tok:'saved-run-token',state:{}})));
  await pg.evaluate(()=>{ document.getElementById('ewRefusal')?.remove(); try{ closePopout(); }catch(e){} openSurvivors(); });
  const fh=await pg.waitForSelector('#survFrame',{timeout:30000}); const fr=await fh.contentFrame();
  await fr.waitForFunction(()=>{ const L=document.getElementById('lobby'), x=document.getElementById('lbTries'); return L&&!L.hidden&&!L.classList.contains('wait')&&x&&!x.hidden; },null,{timeout:60000}).catch(()=>{});
  await H.wait(1200); return fr; }
const look=fr=>fr.evaluate(()=>{ const R=e=>{ const r=e.getBoundingClientRect(); return {x:Math.round(r.left),y:Math.round(r.top),r:Math.round(r.right),b:Math.round(r.bottom),w:Math.round(r.width),h:Math.round(r.height)}; };
  const vis=e=>!!e&&!e.hidden&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().width>0;
  const x=document.getElementById('lbTries'), play=document.getElementById('lbPlay'), cont=document.getElementById('lbCont'), go=document.querySelector('.lbGo');
  const xr=R(x), hit=[...go.children].filter(e=>e!==x&&vis(e)).filter(e=>{ const r=R(e); return !(r.r<=xr.x||r.x>=xr.r||r.b<=xr.y||r.y>=xr.b); }).map(e=>e.id||e.className);
  const inView=xr.x>=0&&xr.y>=0&&xr.r<=innerWidth&&xr.b<=innerHeight;
  const fits=[x,...x.children].every(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+2);
  /* nothing in the row is squeezed (a clipped Story / Survive switch, a cut label) and the row is exactly as tall as without the line */
  const squeezed=[...go.querySelectorAll('button,select,.lbSeg')].filter(e=>e!==x&&vis(e)&&e.scrollWidth>e.clientWidth+1).map(e=>e.id||e.className||e.textContent);
  const hWith=go.getBoundingClientRect().height; x.hidden=true; const hBare=go.getBoundingClientRect().height; x.hidden=false;
  const pickers=vis(document.getElementById('lbMode'))&&vis(document.getElementById('lbStage'));
  return {line:vis(x)?x.firstChild&&x.firstChild.nodeType===3?x.firstChild.textContent:'':null,small:x.querySelector('small')?x.querySelector('small').textContent:'',vis:vis(x),inView,fits,hit,
    playDisabled:play.disabled,playVis:vis(play),cont:vis(cont),contDisabled:cont.disabled,row:R(go),hWith:Math.round(hWith*10)/10,hBare:Math.round(hBare*10)/10,squeezed,pickers,tries:xr,lobby:!document.getElementById('lobby').hidden}; });
const srv=async app=>(await app.api('/api/spire/attempts')).body||{};
const tap=async(fr,S,sel)=>{ try{ if(S.touch) await fr.tap(sel,{timeout:5000}); else await fr.click(sel,{timeout:5000}); }catch(e){ await fr.evaluate(q=>document.querySelector(q)?.click(),sel); } };

(async()=>{
  let app=null; const rowH={};
  try{
    for(const S of SIZES){
      for(const [used,saved,cs] of [[0,false,'3/3'],[2,false,'1/3'],[3,false,'0/3'],[3,true,'0/3 with a saved run']]){
        const {file}=seed(used); app=await H.server(file); const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr});
        const tag=S.tag+' Spire lobby '+cs;
        try{
          const fr=await openSpire(pg,saved); const r=await look(fr), s0=await srv(app), left=3-used;
          const want=await fr.evaluate(([l,nr])=>{ return {line:'Attempts today: '+l+'/3',
            small:l>0?'':'No attempts left - resets at '+new Date(nr).toLocaleTimeString(document.documentElement.lang||'en',{hour:'numeric',minute:'2-digit'})}; },[left,s0.nextReset]);
          C.ok(s0.ok&&s0.left===left&&s0.max===3,tag+': the server says '+left+'/3 left',s0);
          C.ok(r.lobby&&r.vis&&r.line===want.line&&r.small===want.small,tag+': the lobby line reads "'+want.line+(want.small?' / '+want.small:'')+'"',r);
          C.ok(r.inView&&r.fits&&!r.hit.length,tag+': the line is on screen, its text fits, and it covers none of the Play row\'s buttons',r);
          C.ok(r.playVis&&r.playDisabled===(left===0),tag+': Play is '+(left===0?'greyed (no attempts left)':'usable'),{playDisabled:r.playDisabled});
          if(saved) C.ok(r.cont&&!r.contDisabled,tag+': Continue (the saved run) is there and usable at 0 attempts',r);
          C.ok(Math.abs(r.hWith-r.hBare)<=0.5&&!r.squeezed.length,tag+': the line adds no height to the Play row ('+r.hWith+' vs '+r.hBare+' without it) and squeezes none of its buttons',{squeezed:r.squeezed});
          C.ok(r.pickers===(left>0),tag+': the Story / Survive and Stage pickers '+(left>0?'are there':'step aside (no new run can start)'),{pickers:r.pickers});
          const k=S.tag+(saved?' saved':''); if(rowH[k]==null) rowH[k]=r.row.h; else C.ok(r.row.h===rowH[k],tag+': the Play row keeps the 3/3 height ('+r.row.h+' vs '+rowH[k]+')');
          await shot(pg,tag,Q);
          if(left===0){ await tap(fr,S,'#lbPlay'); await H.wait(1500); const s1=await srv(app), r1=await look(fr);
            C.ok(s1.used===3&&s1.left===0&&r1.lobby,tag+': a tap on the greyed Play starts nothing and sends nothing (server: 3 used)',{s1,lobby:r1.lobby}); }
          if(used===2){ await tap(fr,S,'#lbPlay');
            await fr.waitForFunction(()=>document.getElementById('lobby').hidden,null,{timeout:30000}).catch(()=>{}); await H.wait(1500);
            const s1=await srv(app), inRun=await fr.evaluate(()=>document.getElementById('lobby').hidden&&!!window._S);
            C.ok(inRun&&s1.left===0&&s1.used===3&&s1.open===true,tag+': Play started a run with the server\'s token - the server now says 0/3 left and the run is open',{inRun,s1});
            await shot(pg,S.tag+' Spire run started from 1/3',Q); }
          C.ok(!pg._errs.length,tag+': no page errors',pg._errs.slice(0,3));
        }catch(e){ C.ok(false,tag+' ran to the end',String(e.stack||e).slice(0,800)); }
        finally{ await pg._ctx.close(); await app.stop(); app=null; } }
    }
    /* a server reply that comes after the lobby's 20 s wait: the attempt is never lost. The server grants the start at once, the browser gets
       the answer 23 s later (or never, when the player left); Play again brings the same run. Last attempt of the day, so a loss would lock him out. */
    for(const reopen of [false,true]){ const S=SIZES[1], tag=S.tag+(reopen?' late reply, Spire reopened, Survive picked':' late reply'); const {file}=seed(2); app=await H.server(file);
      const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch}); const toks=[]; let n=0;
      try{ await pg.route('**/api/spire/run/start',async route=>{ const first=++n===1, res=await route.fetch(), j=await res.json(); toks.push(j.tok||null); if(first) await H.wait(23000); await route.fulfill({response:res,json:j}).catch(()=>{}); });
        let fr=await openSpire(pg,false); const t0=Date.now(); await tap(fr,S,'#lbPlay'); await H.wait(3000);
        const s0=await srv(app); C.ok(s0.left===0&&s0.open===true&&toks.length===1&&toks[0],tag+': the server granted the last attempt while the browser still waits',{s0,n});
        if(reopen){ await fr.evaluate(()=>document.getElementById('lbLeave').click()); await H.wait(500); fr=await openSpire(pg,false); await tap(fr,S,'#lbMode [data-m=survive]'); }
        else { await fr.waitForFunction(()=>/Could not start/.test(document.getElementById('lbTries').textContent),null,{timeout:30000}); await H.wait(Math.max(0,25000-(Date.now()-t0))); }
        const r=await look(fr); C.ok(r.lobby&&r.line==='Attempts today: 1/3'&&!r.playDisabled,tag+': the lobby still shows 1/3 and Play is usable (no run yet, nothing lost)',r); await shot(pg,tag,Q);
        await tap(fr,S,'#lbPlay'); await fr.waitForFunction(()=>document.getElementById('lobby').hidden,null,{timeout:30000}).catch(()=>{}); await H.wait(800);
        const s1=await srv(app), run=await fr.evaluate(()=>({on:document.getElementById('lobby').hidden&&!!window._S,mode:window._S&&window._S.mode}));
        C.ok(run.on&&run.mode===(reopen?'survive':'story')&&toks.length===2&&toks[1]===toks[0]&&s1.used===3&&s1.left===0&&s1.open===true,tag+': Play again starts the very run that was granted ('+run.mode+'), no attempt lost',{run,s1,same:toks[0]===toks[1]});
        C.ok(await pg.evaluate(()=>localStorage.getItem('ew_spire_start_v1'))===null,tag+': once the run began nothing is kept (the next Play is a new attempt)'); C.ok(!pg._errs.length,tag+': no page errors',pg._errs.slice(0,3)); }
      catch(e){ C.ok(false,tag+' ran to the end',String(e.stack||e).slice(0,800)); }
      finally{ await pg.unrouteAll({behavior:'ignoreErrors'}).catch(()=>{}); await pg._ctx.close(); await app.stop(); app=null; } }
    for(const S of SIZES.slice(1)){ const {file}=seed(0); app=await H.server(file); const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr}); const tag=S.tag+' Patch Notes, newest note';
      try{ await pg.evaluate(()=>{ document.getElementById('ewRefusal')?.remove(); try{ closePopout(); }catch(e){} return openPatchNotes(); }); await H.wait(800);
        const r=await pg.evaluate(async()=>{ const n=(await (await fetch('/patchnotes.json')).json()).patches[0], ov=document.getElementById('patchNotesOv'), first=ov&&ov.querySelector('[data-patch-scroll]>div'), box=ov&&ov.firstElementChild.getBoundingClientRect();
          return {ver:n.ver,want:[n.title,...n.items],text:first?first.innerText:'',inView:!!box&&box.left>=0&&box.top>=0&&box.right<=innerWidth&&box.bottom<=innerHeight}; });
        C.ok(r.want.length>1&&r.want.every(x=>r.text.includes(x)),tag+': the newest note is on top with its title and every line',r); C.ok(r.inView,tag+': the window is on screen'); await shot(pg,tag,Q);
        if(S.touch){ await pg.evaluate(()=>{ const b=document.querySelector('#patchNotesOv [data-patch-scroll]'); b.scrollTop=b.clientHeight-30; }); await H.wait(300); await shot(pg,tag+' scrolled',Q); }
        C.ok(!pg._errs.length,tag+': no page errors',pg._errs.slice(0,3)); }
      catch(e){ C.ok(false,tag+' ran to the end',String(e.stack||e).slice(0,800)); }
      finally{ await pg._ctx.close(); await app.stop(); app=null; } }
  }catch(e){ C.ok(false,'screen check ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); if(app) await app.stop(); }
  C.done();
})();
