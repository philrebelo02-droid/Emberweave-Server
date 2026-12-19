'use strict';
/* v1573 (Phil 18 Dec 2026 ~08:55 ET, on "No more attack cards today (1 a day at your level)." flying over the screen as the big banner text: "This text
   over the screen is obnoxious. Make is a mid screen pop up, they have to hit ok to [close it]"). A real browser on this checkout's server (temp DB),
   the player at EGP 3 with 20 attack cards and 0 diamonds, at phone 2340x1080 (891x411 CSS at 2.625x), PC 1280x720 and PC 1280x720 in German.
   Refusals - each from the game's own path:
     a. the attack-card daily limit (the server's refusal, over the open Patron screen),
     b. Prestige before EGP 15 (the server's refusal, over the open Patron screen),
     c. not enough diamonds (the client's check, buying a meal with the Stamina shop open);
     d. v1573b: a long event notice ("Your miners were attacked - troops returned home" + its body, the v1571 mine notice; a raid report before 1571
        is merged) with the World Map open.
   For each: the centred pop-up (the gameConfirm card) with the message and the game's OK button opens; it is centred on the screen, on top of the open
   panel (the top element at its centre), the whole text is visible, no flying banner shows, and it stays until OK (still open after 3 s). OK closes it
   (PC: also Enter and Escape - and Escape leaves the panel under it open). Two refusals in a row: one pop-up, the newer text (replaced).
   Successes stay as they were: the 1st attack card of the day ("+10 attacks") shows the normal banner and no pop-up.
   One screenshot per view (SHOT64 lines). BEFORE=1 (run on the live page): the same steps, shots of the old flying banner; the checks fail there.
   Run: node tests/screen_refusal_popup_1573.js */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_refusal_popup_1573.js', C=H.checker(TEST), shot=H.shooter(TEST);
const SIZES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:1280,h:720,touch:false,tag:'PC 1280x720'},{w:1280,h:720,touch:false,lang:'de',tag:'PC 1280x720 de'}];
const Q={quality:82};
const tap=async(pg,S,sel)=>{ try{ if(S.touch) await pg.tap(sel,{timeout:5000}); else await pg.click(sel,{timeout:5000}); }catch(e){ await pg.evaluate(s=>document.querySelector(s)?.click(),sel); } };

/* the pop-up as the player sees it */
const popState=(pg,panelSel)=>pg.evaluate(panelSel=>{ const d=document.getElementById('ewRefusal'), c=document.getElementById('ewRefusalCard'), m=document.getElementById('ewRefusalMsg'), ok=document.getElementById('ewRefusalOk'), ban=document.getElementById('banner');
  const r=c?c.getBoundingClientRect():null, hit=r?document.elementFromPoint(r.left+r.width/2,r.top+r.height/2):null, okHit=ok?document.elementFromPoint(ok.getBoundingClientRect().left+ok.getBoundingClientRect().width/2,ok.getBoundingClientRect().top+ok.getBoundingClientRect().height/2):null;
  const panel=panelSel?document.querySelector(panelSel):null;
  return {open:!!d&&d.open,count:document.querySelectorAll('#ewRefusal').length,txt:m?SL.txt(m):'',ok:ok?SL.txt(ok):null,wantOk:t('common.ok'),
    cx:r?Math.round(r.left+r.width/2-innerWidth/2):null,cy:r?Math.round(r.top+r.height/2-innerHeight/2):null,
    inView:!!r&&r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,
    fullText:!!m&&m.scrollHeight<=m.clientHeight+1&&m.scrollWidth<=m.clientWidth+1&&(!c||c.scrollHeight<=c.clientHeight+1),
    onTop:!!hit&&!!d&&d.contains(hit), okTop:!!okHit&&(okHit===ok||ok.contains(okHit)),
    banner:!!ban&&ban.classList.contains('show')&&+getComputedStyle(ban).opacity>0.05, bannerTxt:ban?SL.txt(ban):'',
    panelOpen:panelSel?(!!panel&&SL.vis(panel)):null}; },panelSel);

async function refusal(pg,S,name,panelSel,fire,want,closeWith){ const tag=S.tag+' '+name;
  await pg.evaluate(()=>{ const b=document.getElementById('banner'); b.classList.remove('show'); bannerMsg._html=null; document.getElementById('ewRefusal')?.remove(); });
  await pg.evaluate(fire); await H.wait(700); await H.prep(pg);
  const p=await popState(pg,panelSel), w=await pg.evaluate(want);
  C.ok(p.open&&p.count===1&&p.txt.includes(w)&&p.ok===p.wantOk,tag+': the pop-up shows "'+w+'" with "'+p.wantOk+'"',p);
  C.ok(!p.banner,tag+': no flying banner',{banner:p.banner,txt:p.bannerTxt});
  C.ok(Math.abs(p.cx)<=2&&Math.abs(p.cy)<=2&&p.inView,tag+': centred on the screen (off by '+p.cx+', '+p.cy+' px) and all on screen',p);
  C.ok(p.onTop&&p.okTop&&(panelSel?p.panelOpen:true),tag+': on top of the open panel ('+panelSel+'), OK is tappable',p);
  C.ok(p.fullText,tag+': the whole text is visible (nothing cut or scrolled)',p);
  await shot(pg,tag,Q);
  await H.wait(3000); const still=await popState(pg,panelSel);
  C.ok(still.open,tag+': still open after 3 s (it waits for OK)',{open:still.open});
  if(closeWith==='Enter'||closeWith==='Escape'){ await pg.keyboard.press(closeWith); } else await tap(pg,S,'#ewRefusalOk');
  await H.wait(500); const after=await popState(pg,panelSel);
  C.ok(!after.open&&after.count===0&&(panelSel?after.panelOpen:true),tag+': '+(closeWith||'OK')+' closes it'+(panelSel?' and the panel under it stays open':''),after); }

(async()=>{
  const {file}=H.seedDB({vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60},u=>{ u.led.patron={v:1,base:36,prestiged:false,edpBase:0}; u.led.gems=0; u.led.cards={attack:20}; });   /* base 36 = EGP 3: 1 card a day */
  const app=await H.server(file);
  try{
    let first=true;
    for(const S of SIZES){
      const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr,lang:S.lang||'en'});
      try{
        await H.prep(pg); await pg.evaluate(()=>{ try{ show('home'); updateHubChrome(); }catch(e){} }); await H.wait(800); await H.clean(pg);
        await pg.evaluate(()=>{ openPatron(); }); await H.wait(1500); await H.prep(pg);
        if(first){ /* a success: the 1st card of the day - the normal banner, no pop-up */
          await pg.evaluate(async()=>{ document.getElementById('banner').classList.remove('show'); bannerMsg._html=null; await patAct('/api/patron/use-attack-card',t('patron.plus_attacks',{n:10})); });
          await H.wait(400); const p=await popState(pg,'#patScreen'), w=await pg.evaluate(()=>t('patron.plus_attacks',{n:10}));
          C.ok(p.banner&&p.bannerTxt.includes(w)&&!p.open,S.tag+' success: "'+w+'" shows as the normal banner, no pop-up',p);
          await shot(pg,S.tag+' success banner',Q); first=false; await H.wait(1800); }
        /* the same success text through the banner path at every size (no server use left) */
        { await pg.evaluate(()=>{ document.getElementById('banner').classList.remove('show'); bannerMsg._html=null; bannerMsg(t('patron.plus_attacks',{n:10})); }); await H.wait(300);
          const p=await popState(pg,'#patScreen'); C.ok(p.banner&&!p.open,S.tag+' success text: the banner, not the pop-up',p); await H.wait(1600); }
        const kb=S.touch?[null,null,null]:[null,'Enter','Escape'];
        await refusal(pg,S,'refusal a - attack card daily limit (Patron screen open)','#patScreen',
          async()=>{ await patAct('/api/patron/use-attack-card','ok'); },()=>ewT('err.no_more_attack_cards_today_a',{max:1}),kb[0]);
        await refusal(pg,S,'refusal b - Prestige before EGP 15 (Patron screen open)','#patScreen',
          async()=>{ await patAct('/api/patron/prestige','ok'); },()=>ewT('err.reach_egp_15_first')||'EGP 15',kb[1]);
        await pg.evaluate(()=>{ closePatron(); openHudShop('food'); }); await H.wait(1200); await H.prep(pg);
        await refusal(pg,S,'refusal c - not enough diamonds (Stamina shop open)','#hudShop',
          async()=>{ G.gems=0; await buyFood(); }   /* the client's own check (the account's diamonds are read as 0 here; the seeded ledger may hold some) */,()=>SL.txt((()=>{ const d=document.createElement('div'); d.innerHTML=t('shop.not_enough_diamonds',{gem:hudIcon('gem')}); return d; })()),kb[2]);
        /* v1573b: a long event notice (marchReport title + body - the v1571 mine notice when that release is merged, else a raid report) on the World Map */
        await pg.evaluate(()=>{ try{ closeHudShop(); }catch(e){} try{ closePopout(); }catch(e){} show('world'); }); await H.wait(2500); await H.prep(pg); await H.clean(pg);
        await refusal(pg,S,'notice d - your miners were attacked (World Map open)','#world',
          async()=>{ const T=EW_LANG_EN['mine.pushed_out']?ewT('mine.pushed_out'):ewT('march.raided_by',{name:'Kael Rust'}), B=EW_LANG_EN['mine.pushed_out_lost_body']?ewT('mine.pushed_out_lost_body',{mine:ewT('wmap.lv',{n:1})+' Emberite',name:'Kael Rust',amt:120,res:'Emberite'}):ewT('march.raided_stole',{gold:'120'});
            window._noticeWant=T; marchReport('{i:u:mode-mine} '+T,B); },()=>window._noticeWant,kb[0]);
        /* v1573c: a one-line bad-news notice (beaten at a mine) - the pop-up too (Phil: failures only) */
        await refusal(pg,S,'notice e - beaten for a mine (World Map open)','#world',
          async()=>{ bannerMsg('◆ '+ewT('mine.beaten')); },()=>ewT('mine.beaten'),kb[1]);
        /* v1573c: a long success notice (title + body) is no pop-up - Phil: the pop-up is only for failures. On the World Map it is the small note (Phil 14 Dec) */
        { await pg.evaluate(()=>{ const b=document.getElementById('banner'); b.classList.remove('show'); bannerMsg._html=null; document.getElementById('ewRefusal')?.remove();
            marchReport(ewT('march.wall_held_vs',{name:'Kael Rust'}),ewT('march.wall_held_n',{name:'Kael Rust',n:2})); }); await H.wait(400);
          const p=await popState(pg,'#world'); p.note=await pg.evaluate(()=>!!document.querySelector('#ewNotify.show .wmNote')); C.ok(!p.banner&&p.note&&!p.open&&p.count===0,S.tag+' long success notice (wall held) on the World Map: the small note at the top (Phil 14 Dec), no big centred text, no pop-up',p);
          await shot(pg,S.tag+' success notice banner',Q); await H.wait(1800); }
        /* two refusals in a row: one pop-up, the newer text */
        { await pg.evaluate(()=>{ bannerMsg(ewT('err.no_more_attack_cards_today_a',{max:1})); bannerMsg(t('shop.not_enough_diamonds',{gem:hudIcon('gem')})); }); await H.wait(400);
          const p=await popState(pg,'#hudShop'), w=await pg.evaluate(()=>{ const d=document.createElement('div'); d.innerHTML=t('shop.not_enough_diamonds',{gem:hudIcon('gem')}); return d.textContent.replace(/\s+/g,' ').trim(); });
          C.ok(p.open&&p.count===1&&p.txt===w&&!p.banner,S.tag+' two refusals in a row: one pop-up with the newer text (replaced)',p);
          await tap(pg,S,'#ewRefusalOk'); await H.wait(400); }
        await pg.evaluate(()=>{ try{ closeHudShop(); }catch(e){ document.getElementById('hudShop')?.classList.remove('active'); } });
        C.ok(!pg._errs.length,S.tag+': no page errors',pg._errs.slice(0,3));
      }catch(e){ C.ok(false,S.tag+' ran to the end',String(e.stack||e).slice(0,800)); }
      finally{ await pg._ctx.close(); }
    }
  }catch(e){ C.ok(false,'screen check ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); await app.stop(); }
  C.done();
})();
