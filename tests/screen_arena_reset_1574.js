'use strict';
/* v1574 (Phil 18 Dec 2026 ~12:2x ET: "Arena reset still should exist, instead it is should be in arena, it should have a reset chances button. It is
   available when you are out of chances"). A real browser on this checkout's server (temp DB, fresh for each case). The Arena only opens full screen
   in the game (it has no pop-out form - popoutScreen('arena') draws an empty frame no player can reach), so "pop-out" here is the lockdown pop-out size
   960x540, next to phone 2340x1080 (891x411 CSS at 2.625x) and PC 1280x720:
   - EGP 5 (3 resets a day), 0 chances left: "Reset chances · 50 diamonds (3/3 left)" shows in the Claim row right of Claim (below the day panel, so the
     panel keeps its size), on screen, tappable, its label fits, clear of the opponents; one tap gives the 5 free chances back (server: 5 left, 50 diamonds
     gone, 1 reset used), the count reads 5 in place, the button goes (> 0 chances = no button), the success is the normal banner (no OK pop-up), and the
     day panel keeps its size and place;
   - EGP 2 (below EGP 3), 0 chances: the button is greyed; a tap gets the server's "Arena resets open at EGP 3." in the OK pop-up, nothing changes;
   - EGP 3 with today's 1 reset used, 0 chances: greyed, "(0/1 left)"; a tap gets "No more Arena resets today (1 a day at your level)." in the pop-up.
   One screenshot per view (SHOT64 lines; the cluster slot is wiped after the run). Run: node tests/screen_arena_reset_1574.js */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_arena_reset_1574.js', C=H.checker(TEST), shot=H.shooter(TEST);
const SIZES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:1280,h:720,touch:false,tag:'PC 1280x720'},{w:960,h:540,touch:false,tag:'pop-out 960x540'}];
const Q={quality:82};
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const EGP=[0,1,6,36,100,200,400,600,1000,1400,2000,3000,4000,8000,16000,30000];
const dayKey=()=>new Date(Date.now()-9*3600000).toLocaleDateString('en-CA',{timeZone:'America/New_York'});   /* the server's nyDayKey (game day from 09:00 ET) */
const seed=(egp,resetsUsed)=>H.seedDB(HEROES,u=>{ u.led.patron={v:1,base:EGP[egp],prestiged:false,edpBase:0}; u.led.gems=5000;
  u.led.arenaAtt={k:dayKey(),used:5,bought:0,buys:0}; if(resetsUsed) u.led.patronDay={k:dayKey(),arenaResets:resetsUsed}; });
const tap=async(pg,S,sel)=>{ try{ if(S.touch) await pg.tap(sel,{timeout:5000}); else await pg.click(sel,{timeout:5000}); }catch(e){ await pg.evaluate(q=>document.querySelector(q)?.click(),sel); } };

async function openArena(pg){
  await pg.evaluate(()=>{ document.getElementById('ewRefusal')?.remove(); try{ closePopout(); }catch(e){} show('home'); show('arena'); });
  await pg.waitForFunction(()=>document.querySelectorAll('#arenaOpps .arOpp').length>0&&!!document.getElementById('arenaAttLeft'),null,{timeout:40000}).catch(()=>{});
  await H.wait(1500); await H.clean(pg); await H.prep(pg);
  return pg.evaluate(()=>{ const a=document.getElementById('arena'); return {state,active:a&&a.classList.contains('active'),pop:!!(a&&/popout/.test(a.className+' '+(a.parentElement&&a.parentElement.className||'')))||!!document.querySelector('.popoutWin #arena, #popout #arena')}; }); }
const look=pg=>pg.evaluate(()=>{ const b=document.getElementById('arenaResetCh'), d=document.querySelector('#arena .arDay'), n=document.getElementById('arenaAttLeft');
  const br=b?SL.R(b):null, dr=SL.R(d);
  return {btn:!!b&&SL.vis(b),txt:b?SL.txt(b):null,off:b?b.classList.contains('off'):null,disabled:b?b.disabled:null,inView:b?SL.inView(b):false,front:b?SL.front(b,.5,.5):false,fits:b?(b.scrollWidth<=b.clientWidth+1&&b.scrollHeight<=b.clientHeight+2):true,
    inPanel:!b||(br.x>=dr.r+2&&br.y>=dr.b+2&&(()=>{ const c=document.getElementById('claimDaily'), cr=c&&SL.R(c); return !cr||br.x>=cr.r+2||br.y>=cr.b+2; })()&&[...document.querySelectorAll('#arenaOpps .arOpp, #arenaOpps button')].every(o=>{ const q=SL.R(o); return q.w<1||q.r<=br.x||q.x>=br.r||q.b<=br.y||q.y>=br.b; })),day:dr,left:n?SL.txt(n):null,pop:!!document.getElementById('ewRefusal'),popTxt:SL.txt('#ewRefusalMsg'),banner:document.getElementById('banner').classList.contains('show')?SL.txt('#banner'):''}; });
const srvState=async app=>{ const L=(await app.api('/api/ledger')).body, led=(L&&(L.ledger||L))||{}, P=led.patron||{}; const o=(await app.api('/api/arena/opponents')).body||{};
  return {left:(o.arena||{}).attemptsLeft,gems:led.gems,used:(P.used||{}).arenaResets,max:(P.rows||{}).arenaResets}; };

(async()=>{
  let app=null;
  try{
    for(const S of SIZES){
      /* A. EGP 5, 0 chances: the button, a reset that works */
      { const {file}=seed(5,0); app=await H.server(file); const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr});
        try{
          const want=await pg.evaluate(()=>({lbl:t('arena.reset_chances',{cost:50})+' '+t('arena.resets_left',{left:3,max:3}),done:t('patron.arena_reset_done')}));
          { const o=await openArena(pg); const r=await look(pg), tag=S.tag+' Arena at 0 chances (EGP 5)';
            C.ok(o.active&&r.left==='0'&&r.btn&&r.txt===want.lbl&&!r.off,tag+': "'+want.lbl+'" shows at 0 chances',{o,r});
            C.ok(r.inView&&r.front&&r.fits&&r.inPanel,tag+': the button sits in the Claim row right of Claim, on screen, tappable, its label fits, clear of the opponents',r);
            await shot(pg,tag,Q); }
          const before=await look(pg), s0=await srvState(app);
          await pg.evaluate(()=>{ document.getElementById('banner').classList.remove('show'); bannerMsg._html=null; window._bm=[]; const o=bannerMsg; window.bannerMsg=function(m,x){ window._bm.push({m:String(m),refusal:!!(x&&x.refusal)}); return o.apply(this,arguments); }; });   /* the banner holds 1.5 s: record what was shown */
          await tap(pg,S,'#arenaResetCh'); await H.wait(2500); await H.prep(pg);
          const r=await look(pg), s1=await srvState(app); r.shown=await pg.evaluate(()=>window._bm);
          C.ok(s0.left===0&&s1.left===5&&s1.gems===s0.gems-50&&s1.used===1&&s1.max===3,S.tag+': one tap reset the chances on the server (5 back, 50 diamonds, 1/3 resets used today)',{s0,s1});
          C.ok(r.left==='5'&&!r.btn&&!r.pop&&r.shown.some(x=>x.m.includes(want.done)&&!x.refusal),S.tag+': the count reads 5 in place, the button is gone (chances left), the success is the normal banner',r);
          C.ok(Math.abs(r.day.w-before.day.w)<=1&&Math.abs(r.day.h-before.day.h)<=1&&Math.abs(r.day.x-before.day.x)<=1&&Math.abs(r.day.y-before.day.y)<=1,S.tag+': the day panel keeps its size and place with and without the button',{with:before.day,without:r.day});
          await shot(pg,S.tag+' Arena after Reset chances',Q);
          C.ok(!pg._errs.length,S.tag+' A: no page errors',pg._errs.slice(0,3));
        }catch(e){ C.ok(false,S.tag+' A ran to the end',String(e.stack||e).slice(0,800)); }
        finally{ await pg._ctx.close(); await app.stop(); app=null; } }
      /* B. EGP 2: greyed, the server's reason in the pop-up; C. EGP 3 with today's reset used: greyed, at the cap */
      for(const [egp,used,cs] of [[2,0,'B'],[3,1,'C']]){ const {file}=seed(egp,used); app=await H.server(file); const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr});
        try{
          const want=await pg.evaluate(cs=>({lbl:t('arena.reset_chances',{cost:50})+(cs==='C'?' '+t('arena.resets_left',{left:0,max:1}):''),why:ewT(cs==='B'?'err.arena_resets_open_at_egp_3':'err.no_more_arena_resets_today_a',{v:1})}),cs);
          const tag=S.tag+' Arena at 0 chances '+(cs==='B'?'EGP 2 (below EGP 3)':'EGP 3, today\'s reset used');
          const o=await openArena(pg); const r=await look(pg);
          C.ok(o.active&&r.left==='0'&&r.btn&&r.off&&!r.disabled&&r.txt===want.lbl,tag+': the button is greyed ("'+want.lbl+'")',r);
          C.ok(r.inView&&r.front&&r.inPanel,tag+': greyed but on screen and tappable, in the Claim row (the day panel keeps its size)',r);
          await shot(pg,tag,Q);
          const s0=await srvState(app);
          await tap(pg,S,'#arenaResetCh'); await H.wait(2200); await H.prep(pg);
          const p=await pg.evaluate(()=>{ const d=document.getElementById('ewRefusal'); return {open:!!d&&d.open,txt:SL.txt('#ewRefusalMsg'),ok:SL.txt('#ewRefusalOk'),wantOk:t('common.ok')}; }), s1=await srvState(app);
          C.ok(p.open&&p.txt===want.why&&p.ok===p.wantOk,tag+': a tap shows "'+want.why+'" in the OK pop-up',p);
          C.ok(s1.left===0&&s1.gems===s0.gems&&s1.used===s0.used,tag+': nothing changed on the server (0 chances, diamonds kept)',{s0,s1});
          await shot(pg,tag+' - OK pop-up',Q);
          await tap(pg,S,'#ewRefusalOk'); await H.wait(500);
          C.ok(await pg.evaluate(()=>!document.getElementById('ewRefusal')&&!!document.getElementById('arenaResetCh')),tag+': OK closes the pop-up, the Arena stays');
          C.ok(!pg._errs.length,S.tag+' '+cs+': no page errors',pg._errs.slice(0,3));
        }catch(e){ C.ok(false,S.tag+' '+cs+' ran to the end',String(e.stack||e).slice(0,800)); }
        finally{ await pg._ctx.close(); await app.stop(); app=null; } }
    }
  }catch(e){ C.ok(false,'screen check ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); if(app) await app.stop(); }
  C.done();
})();
