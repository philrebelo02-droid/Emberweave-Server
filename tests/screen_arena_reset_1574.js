'use strict';
/* Verify the same Arena action slot before and after a real reset, and check localized text against the frame.
   The pop-out case uses its 960×540 viewport because Arena itself opens as a full-screen game panel. */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_arena_reset_1574.js', C=H.checker(TEST), shot=H.shooter(TEST);
const SIZES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:1280,h:720,touch:false,tag:'PC 1280x720'},{w:960,h:540,touch:false,tag:'pop-out 960x540'}];
const Q={quality:82};
const LOCALES=['en','de','es','fr','hi','id','it','ja','ko','nl','pt-BR','ru','th','tr','zh-Hans','zh-Hant'];
const stable=(a,b)=>['x','y','w','h'].every(k=>Math.abs(a[k]-b[k])<=1);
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
  return {btn:!!b&&SL.vis(b),txt:b?b.getAttribute('aria-label'):null,off:b?b.classList.contains('off'):null,disabled:b?b.disabled:null,inView:b?SL.inView(b):false,front:b?SL.front(b,.5,.5):false,fits:b?(b.scrollWidth<=b.clientWidth+1&&b.scrollHeight<=b.clientHeight+2):true,
    inPanel:!b||(br.x>=dr.x-1&&br.r<=dr.r+1&&br.y>=dr.y-1&&br.b<=dr.b+1),buy:(()=>{ const q=document.getElementById('arenaBuyAtt'); return q?{vis:SL.vis(q),disabled:q.disabled,txt:SL.txt(q)}:null; })(),day:dr,claim:SL.R(document.getElementById('claimDaily')),left:n?SL.txt(n):null,pop:!!document.getElementById('ewRefusal'),popTxt:SL.txt('#ewRefusalMsg'),banner:document.getElementById('banner').classList.contains('show')?SL.txt('#banner'):''}; });
async function inspectLocales(pg,S,phase){
  const result={};
  for(const locale of LOCALES){
    await pg.evaluate(async locale=>{ await langSet(locale); renderArena(); },locale);
    if(locale!=='en'){
      await pg.waitForFunction(locale=>LANG.cur===locale&&LANG.contentVersion===EW_LANG_CV[locale],locale,{timeout:8000});
    }
    await pg.evaluate(async()=>{ await document.fonts.ready; await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))); });
    await H.prep(pg);
    const box=await pg.evaluate(()=>{
      const action=document.querySelector('.arDayAction'), claim=document.getElementById('claimDaily');
      const text=Array.from(action.children), br=action.getBoundingClientRect(), first=text[0].getBoundingClientRect();
      const label=document.createRange(); label.selectNodeContents(text[0]);
      const rects=Array.from(label.getClientRects());
      const ctx=document.createElement('canvas').getContext('2d'), font=getComputedStyle(text[0]);
      ctx.font=[font.fontWeight,font.fontSize,font.fontFamily].join(' ');
      const ink=ctx.measureText(text[0].textContent);
      const probe=document.createElement('i');
      probe.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
      text[0].append(probe);
      const baseline=probe.getBoundingClientRect().top;
      probe.remove();
      const cost=text[1].getBoundingClientRect();
      const inner=rects.every(r=>r.left>=br.left+br.width*.15&&r.right<=br.right-br.width*.15)
        &&baseline-ink.actualBoundingBoxAscent>=br.top+1
        &&baseline+ink.actualBoundingBoxDescent<=cost.top+1;
      const fitted=inner&&rects.length===1&&cost.top>=first.bottom-1&&cost.bottom<=br.bottom-1
        &&cost.left>=br.left+br.width*.15&&cost.right<=br.right-br.width*.15;
      return {action:SL.R(action),claim:SL.R(claim),day:SL.R(action.parentElement),fitted,caption:text[0].textContent,
        locale:LANG.cur,lines:rects.length+1,row:SL.R(action.closest(".arBot"))};
    });
    C.ok(box.fitted&&box.lines===2&&box.locale===locale,S.tag+' '+locale+' '+phase+': two lines inside the trim',box);
    result[locale]=box;
    if(['de','hi','ja','ko','ru','th','zh-Hans','zh-Hant'].includes(locale)) await shot(pg,S.tag+' '+locale+' '+phase,Q);
  }
  await pg.evaluate(async()=>{ await langSet('en'); renderArena(); });
  await H.prep(pg);
  return result;
}
const srvState=async app=>{ const L=(await app.api('/api/ledger')).body, led=(L&&(L.ledger||L))||{}, P=led.patron||{}; const o=(await app.api('/api/arena/opponents')).body||{};
  return {left:(o.arena||{}).attemptsLeft,gems:led.gems,used:(P.used||{}).arenaResets,max:(P.rows||{}).arenaResets}; };

(async()=>{
  let app=null;
  try{
    for(const S of SIZES){
      /* A. EGP 5, 0 chances: the button, a reset that works */
      { const {file}=seed(5,0); app=await H.server(file); const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr});
        try{
          const want=await pg.evaluate(()=>({lbl:t('arena.reset_chances',{cost:50}),done:t('patron.arena_reset_done')}));
          { const o=await openArena(pg); const r=await look(pg), tag=S.tag+' Arena at 0 chances (EGP 5)';
            C.ok(o.active&&r.left==='0'&&r.btn&&r.txt===want.lbl&&!r.off&&!r.buy,tag+': "'+want.lbl+'" shows at 0 chances, in place of Buy +5',{o,r});
            C.ok(r.inView&&r.front&&r.fits&&r.inPanel,tag+': the button sits inside the day panel in the framed Buy +5 spot, on screen, tappable, its label fits',r);
            await shot(pg,tag,Q); }
          const regionalBefore=await inspectLocales(pg,S,'Reset');
          const before=await look(pg), s0=await srvState(app);
          await pg.evaluate(()=>{ document.getElementById('banner').classList.remove('show'); bannerMsg._html=null; window._bm=[]; const o=bannerMsg; window.bannerMsg=function(m,x){ window._bm.push({m:String(m),refusal:!!(x&&x.refusal)}); return o.apply(this,arguments); }; });   /* the banner holds 1.5 s: record what was shown */
          await tap(pg,S,'#arenaResetCh'); await H.wait(2500); await H.prep(pg);
          const r=await look(pg), s1=await srvState(app); r.shown=await pg.evaluate(()=>window._bm);
          C.ok(s0.left===0&&s1.left===5&&s1.gems===s0.gems-50&&s1.used===1&&s1.max===3,S.tag+': one tap reset the chances on the server (5 back, 50 diamonds, 1/3 resets used today)',{s0,s1});
          C.ok(r.left==='5'&&!r.btn&&r.buy&&r.buy.vis&&!r.pop&&r.shown.some(x=>x.m.includes(want.done)&&!x.refusal),S.tag+': the count reads 5 in place, Reset is gone and Buy +5 is back in its spot, the success is the normal banner',r);
          C.ok(Math.abs(r.day.w-before.day.w)<=1&&Math.abs(r.day.h-before.day.h)<=1&&Math.abs(r.day.x-before.day.x)<=1&&Math.abs(r.day.y-before.day.y)<=1,S.tag+': the day panel keeps its size and place with and without the button',{with:before.day,without:r.day});
          await shot(pg,S.tag+' Arena after Reset chances',Q);
          const regionalAfter=await inspectLocales(pg,S,'Buy');
          for(const locale of LOCALES){
            const a=regionalBefore[locale], b=regionalAfter[locale];
            const inRow=(record,key)=>({...record[key],x:record[key].x-record.row.x,y:record[key].y-record.row.y});
            C.ok(['action','claim','day'].every(key=>stable(inRow(a,key),inRow(b,key))),
              S.tag+' '+locale+': the shared action slot, day card and Claim stay in place',{reset:a,buy:b});
          }
          C.ok(!pg._errs.length,S.tag+' A: no page errors',pg._errs.slice(0,3));
        }catch(e){ C.ok(false,S.tag+' A ran to the end',String(e.stack||e).slice(0,800)); }
        finally{ await pg._ctx.close(); await app.stop(); app=null; } }
      /* B. EGP 2: greyed, the server's reason in the pop-up; C. EGP 3 with today's reset used: greyed, at the cap */
      for(const [egp,used,cs] of [[2,0,'B'],[3,1,'C']]){ const {file}=seed(egp,used); app=await H.server(file); const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr});
        try{
          const tag=S.tag+' Arena at 0 chances '+(cs==='B'?'EGP 2 (below EGP 3)':"EGP 3, today's reset used");
          const o=await openArena(pg); const r=await look(pg);
          C.ok(o.active&&r.left==='0'&&!r.btn&&r.buy&&r.buy.vis&&!r.buy.disabled,tag+': no Reset button (none left), Buy +5 shows in its framed spot and is usable',r);
          await shot(pg,tag,Q);
          C.ok(!pg._errs.length,S.tag+' '+cs+': no page errors',pg._errs.slice(0,3));
        }catch(e){ C.ok(false,S.tag+' '+cs+' ran to the end',String(e.stack||e).slice(0,800)); }
        finally{ await pg._ctx.close(); await app.stop(); app=null; } }
    }
  }catch(e){ C.ok(false,'screen check ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); if(app) await app.stop(); }
  C.done();
})();
