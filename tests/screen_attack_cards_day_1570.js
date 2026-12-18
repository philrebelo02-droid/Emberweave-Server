'use strict';
/* v1570 (Phil 15 Dec 2026: "The only place that should show you how many uses they have left is the world map attack screen. Over their attack
   button"; 18 Dec: "The important part is you kept the daily use" / "The egp and edp is meant to have a limit to using cards per day").
   v1573 (Phil 18 Dec ~09:0x ET: "Remove the cards used from that egp screen" / "There is no point. Thats meant to only tell you what your patron level
   offers"; ~09:1x ET: "The attack card option should pop up over the attack button in world map when you have zero attacks" / "Second place to use it
   is in bag can click and use"). A real browser on this checkout's server (temp DB, fresh for each size), the player at EGP 5 (2 cards a day) with 20
   attack cards and 0 city attacks left today, at phone 2340x1080 (891x411 CSS at 2.625x), PC 1280x720 and PC 1280x720 in German:
   - World Map attack screen (pop-out and full screen) at 0 attacks: "Use attack card (20)" sits over the Attack button (above it, centred on it, on
     screen, tappable, not on the cards-left badge, which reads 2/2); one tap uses one card: 10 attacks back, the option goes, the badge reads 1/2,
     the success shows as the normal banner (no OK pop-up);
   - the Bag: the attack card tile (x19) opens the item card with Use (no Discard); Use spends one (x18, 2/2 used today, +10 attacks); opened again at
     the limit, Use is greyed and a tap sends nothing (the card stays);
   - the Patron screen: no attack-card button, no cards-used count; "Attack cards a day" reads 2 (own page) / 10 (browsed EDP 15);
   - 0 attacks and no card uses left: no option over the Attack button; tapping Attack gets the server's refusal ("No city attacks left today.") in the
     OK pop-up, not the flying banner (the city-start reply is the server's own refusal text, served by the test: no rival castle / war is set up).
   One screenshot per view (SHOT64 lines; the cluster slot is wiped after the run). Run: node tests/screen_attack_cards_day_1570.js */
const H=require('./helpers/screens-lockdown.js');
const fs=require('fs');
const TEST='screen_attack_cards_day_1570.js', C=H.checker(TEST), shot=H.shooter(TEST);
const SIZES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:1280,h:720,touch:false,tag:'PC 1280x720'},{w:1280,h:720,touch:false,lang:'de',tag:'PC 1280x720 de'}];
const Q={quality:82};
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const dayKey=()=>new Date(Date.now()-9*3600000).toLocaleDateString('en-CA',{timeZone:'America/New_York'});   /* the server's nyDayKey (game day from 09:00 ET) */
const seed=n=>H.seedDB(HEROES,u=>{ u.led.patron={v:1,base:200,prestiged:false,edpBase:0}; u.led.gems=50000; u.led.cards={attack:20};   /* base 200 = EGP 5: 2 cards a day */
  if(n!=null) u.pvpDay={k:dayKey(),n,gold:0,coins:0,extra:0,cardUses:0}; });
const tap=async(pg,S,sel,o)=>{ try{ if(S.touch) await pg.tap(sel,Object.assign({timeout:5000},o||{})); else await pg.click(sel,Object.assign({timeout:5000},o||{})); }catch(e){ await pg.evaluate(s=>document.querySelector(s)?.click(),sel); } };
const atk=pg=>pg.evaluate(()=>{ const A=(patNow()||{}).attacks||{}; return {left:Math.max(0,(A.cap|0)-(A.used|0)),cap:A.cap,used:A.used,cards:A.cards,uses:A.cardUses,max:A.cardUsesMax}; });

async function attackScreen(pg,mode,target){
  await pg.evaluate(mode=>{ document.getElementById('atkPrep')?.remove(); document.getElementById('ewRefusal')?.remove(); try{ closePatron(); }catch(e){} if(mode==='pop-out'){ closePopout(); show('home'); popoutScreen('world'); } else { closePopout(); show('world'); } },mode);
  await H.wait(2500); await H.clean(pg);
  const scr=await pg.evaluate(()=>{ const w=document.getElementById('world'); return {state,cls:w?w.className:''}; });
  C.ok(mode==='pop-out'?/popout/.test(scr.cls):!/popout/.test(scr.cls)&&scr.state==='world','the World Map is open as '+mode,scr);
  await pg.evaluate(t=>{ openAttackPrep('attack',t,null); },target); await H.wait(1500); await H.prep(pg); }
const prepState=pg=>pg.evaluate(()=>{ const u=document.getElementById('apUseCard'), b=document.getElementById('apCards'), g=document.getElementById('apGo'), tm=document.querySelector('#atkPrep .apTimer'), tr=document.querySelector('#atkPrep .apTray');
  return {use:!!u&&SL.vis(u),useTxt:u?SL.txt(u):null,u:u?SL.R(u):null,b:SL.R(b),g:SL.R(g),badge:b?SL.txt(b):null,inView:u?SL.inView(u):false,useFront:u?SL.front(u,.5,.5):false,goFront:g?SL.front(g,.5,.25):false,
    fits:u?u.scrollWidth<=u.clientWidth+1:true,clash:u?(SL.overlap(SL.R(u),SL.R(b))||SL.overlap(SL.R(u),SL.R(tm))||SL.overlap(SL.R(u),SL.R(tr))||SL.overlap(SL.R(u),SL.R(g))):false}; });

(async()=>{
  let app=null;
  try{
    /* the daily attack count at EGP 5 (no extra): seed today's used = that, so 0 attacks are left */
    let cap0=0; { const {file}=seed(null); app=await H.server(file); const L=(await app.api('/api/ledger')).body; const A=((L&&(L.ledger||L)).patron||{}).attacks||{}; cap0=A.cap|0;
      C.ok(cap0>0&&A.cardUsesMax===2&&A.cards===20,'server: EGP 5 with 20 attack cards, 2 cards a day, '+cap0+' city attacks a day',A); await app.stop(); app=null; }
    for(const S of SIZES){
      const {file}=seed(cap0); app=await H.server(file);
      const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr,lang:S.lang||'en'});
      try{
        await H.prep(pg); await pg.evaluate(()=>{ try{ show('home'); updateHubChrome(); }catch(e){} }); await H.wait(800); await H.clean(pg);
        { const a=await atk(pg); C.ok(a.left===0&&a.cards===20&&a.uses===0&&a.max===2,S.tag+': start - 0 city attacks left, 20 cards, 0/2 used today',a); }
        const want=await pg.evaluate(()=>({use20:t('patron.use_card',{n:20}),b22:ewT('march.atk_cards_left',{n:2,max:2}),b12:ewT('march.atk_cards_left',{n:1,max:2}),b02:ewT('march.atk_cards_left',{n:0,max:2}),plus:t('patron.plus_attacks',{n:10}),noAtk:ewT('err.no_city_attacks_left_today')}));
        /* 1. World Map at 0 attacks: the option over the Attack button */
        for(const mode of ['pop-out','full screen']){ const tag=S.tag+' '+mode+' World Map attack screen at 0 attacks';
          await attackScreen(pg,mode,{name:'Rival Keep',x:60,y:60});
          const r=await prepState(pg);
          C.ok(r.use&&r.useTxt===want.use20&&r.badge===want.b22,tag+': "'+want.use20+'" is offered, the badge reads "'+want.b22+'"',r);
          C.ok(r.inView&&r.u&&r.g&&r.u.b<=r.g.y+2&&Math.abs((r.u.x+r.u.r)/2-(r.g.x+r.g.r)/2)<r.g.w*0.35,tag+': the option sits over the Attack button (above it, centred on it, on screen)',{use:r.u,go:r.g});
          C.ok(!r.clash&&r.useFront&&r.goFront&&r.fits,tag+': it covers neither the badge, the timer, the hero tray nor the Attack button, it is tappable and its label fits',r);
          await shot(pg,tag,Q);
          if(mode==='full screen'){
            await tap(pg,S,'#apUseCard'); await H.wait(2500); await H.prep(pg);
            const a=await atk(pg), r2=await prepState(pg), bn=await pg.evaluate(()=>({show:document.getElementById('banner').classList.contains('show'),txt:SL.txt('#banner'),pop:!!document.getElementById('ewRefusal')}));
            C.ok(a.left===10&&a.cards===19&&a.uses===1,S.tag+': one tap used one card - 10 attacks back, 19 cards, 1/2 used today',a);
            C.ok(!r2.use&&r2.badge===want.b12&&r2.goFront,S.tag+': the option is gone, the badge reads "'+want.b12+'", the Attack button is free',r2);
            C.ok(bn.show&&bn.txt.includes(want.plus)&&!bn.pop,S.tag+': the success shows as the normal banner ("'+want.plus+'"), no OK pop-up',bn);
            await shot(pg,S.tag+' World Map attack screen after Use attack card',Q); }
          await pg.evaluate(()=>document.getElementById('atkPrep')?.remove()); }
        /* 2. the Bag */
        await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} show('home'); popoutScreen('bag'); }); await H.wait(1800); await H.prep(pg); await H.clean(pg);
        { const t=await pg.evaluate(()=>{ const el=document.querySelector('#bagBody .bag-tile[data-kind="attackCard"]'); return el?{vis:SL.vis(el),count:SL.txt(el.querySelector('.bag-count')),inView:SL.inView(el)}:null; });
          C.ok(t&&t.vis&&t.inView&&/19/.test(t.count),S.tag+' Bag: the attack card is listed with its count (x19)',t); }
        await tap(pg,S,'#bagBody .bag-tile[data-kind="attackCard"]'); await H.wait(700); await H.prep(pg);
        { const d=await pg.evaluate(()=>{ const dl=document.getElementById('bagItemDialog'), u=document.getElementById('bagItemUse'), x=document.getElementById('bagItemDiscard');
            return {open:dl.open,name:SL.txt('#bagItemName'),detail:SL.txt('#bagItemDetail'),use:SL.vis(u),useDis:u.disabled,useTxt:SL.txt(u),discard:SL.vis(x),wantName:ewT('wish.attack_card'),wantDetail:t('patron.plus_attacks',{n:10})}; });
          C.ok(d.open&&d.name===d.wantName&&d.detail===d.wantDetail&&d.use&&!d.useDis&&!d.discard,S.tag+' Bag: the attack card opens with "'+d.wantDetail+'" and an active Use (no Discard)',d);
          await shot(pg,S.tag+' Bag attack card',Q); }
        await tap(pg,S,'#bagItemUse'); await H.wait(2500); await H.prep(pg);
        { const a=await atk(pg), t=await pg.evaluate(()=>{ const el=document.querySelector('#bagBody .bag-tile[data-kind="attackCard"]'); return {count:el?SL.txt(el.querySelector('.bag-count')):null,banner:SL.txt('#banner'),pop:!!document.getElementById('ewRefusal')}; });
          C.ok(a.cards===18&&a.uses===2&&a.left===20,S.tag+' Bag: Use spent one card (18 left, 2/2 used today, 20 attacks)',a);
          C.ok(/18/.test(t.count||'')&&t.banner.includes(want.plus)&&!t.pop,S.tag+' Bag: the tile reads x18 and the success is the normal banner',t);
          await shot(pg,S.tag+' Bag after Use',Q); }
        await tap(pg,S,'#bagBody .bag-tile[data-kind="attackCard"]'); await H.wait(700); await H.prep(pg);
        { const d=await pg.evaluate(()=>{ const u=document.getElementById('bagItemUse'); return {open:document.getElementById('bagItemDialog').open,use:SL.vis(u),dis:u.disabled,txt:SL.txt(u),detail:SL.txt('#bagItemDetail')}; });
          C.ok(d.open&&d.use&&d.dis===true&&!/\d\s*\/\s*\d/.test(d.txt+d.detail),S.tag+' Bag at the daily limit: Use is greyed, no count text',d);
          await shot(pg,S.tag+' Bag attack card at the daily limit',Q);
          await pg.evaluate(()=>{ window._acHits=0; const o=window.api; window._apiWas=o; window.api=function(u){ if(/use-attack-card/.test(u)) window._acHits++; return o.apply(this,arguments); }; });
          await tap(pg,S,'#bagItemUse',{timeout:2500,force:true}); await H.wait(800);
          const t=await pg.evaluate(()=>{ const h=window._acHits; window.api=window._apiWas; const A=patNow().attacks; return {hits:h,cards:A.cards,uses:A.cardUses,pop:!!document.getElementById('ewRefusal')}; });
          C.ok(t.hits===0&&t.cards===18&&t.uses===2&&!t.pop,S.tag+' Bag at the limit: a tap on the greyed Use does nothing (no request, the card stays)',t);
          await pg.evaluate(()=>{ const d=document.getElementById('bagItemDialog'); if(d.open) d.close(); try{ closePopout(); }catch(e){} show('home'); }); await H.wait(600); }
        /* 3. the Patron screen: what each level offers, no card button */
        for(const V of [null,{edp:true,lv:15}]){ const tag=S.tag+' Patron screen '+(V?'browse EDP 15':'own page EGP 5');
          await pg.evaluate(V=>{ openPatron(); renderPatron._v=V; renderPatron(); },V); await H.wait(V?1800:1200); await H.prep(pg);
          const p=await pg.evaluate(()=>{ const card=document.querySelector('#patScreen .patCard'), lab=ewT('patron.attack_cards');
            const row=[...card.querySelectorAll('.patRow')].find(r=>SL.txt(r.querySelector('span'))===lab); if(row) row.scrollIntoView({block:'center'});
            const useW=t('patron.use_card',{n:''}).replace(/[\s(（）)]+$/,'').trim(), left=ewT('march.atk_cards_left',{n:'',max:''}).replace(/[:：\s/]+$/,'').trim(), all=SL.txt(card);
            return {row:row?SL.txt(row.querySelector('b')):null,lab,btn:!!document.getElementById('patCard'),useShown:!!useW&&all.includes(useW),leftShown:!!left&&all.includes(left)}; });
          C.ok(p.row===(V?'10':'2')&&!p.btn&&!p.useShown&&!p.leftShown,tag+': "'+p.lab+'" reads '+p.row+'; no attack-card button, no cards-used or uses-left count',p);
          await shot(pg,tag,Q); }
        await pg.evaluate(()=>{ renderPatron._v=null; closePatron(); });
        /* 4. 0 attacks, no card uses left: no option; Attack gets the refusal in the OK pop-up */
        await pg.evaluate(()=>{ const A=patNow().attacks; A.used=A.cap; });   /* the attacks of today spent (client view; the start reply below is the server's refusal) */
        await pg.route(/\/api\/world\/city\/start/,r=>r.fulfill({status:400,contentType:'application/json',body:JSON.stringify({ok:false,error:'No city attacks left today.',errCode:'no_city_attacks_left_today'})}));
        await attackScreen(pg,'full screen',{id:'bot-rival-1573',bot:true,name:'Rival Keep',x:60,y:60});
        { const r=await prepState(pg); C.ok(!r.use&&r.badge===want.b02&&r.goFront,S.tag+' 0 attacks, no card uses left: no option over the Attack button, the badge reads "'+want.b02+'"',r);
          await shot(pg,S.tag+' World Map attack screen 0 attacks no card uses',Q); }
        await pg.evaluate(()=>{ document.getElementById('banner').classList.remove('show'); bannerMsg._html=null; });
        await tap(pg,S,'#apGo'); await H.wait(2200); await H.prep(pg);
        { const p=await pg.evaluate(()=>{ const d=document.getElementById('ewRefusal'), c=document.getElementById('ewRefusalCard'), r=c?c.getBoundingClientRect():null, ok=document.getElementById('ewRefusalOk');
            const hit=r?document.elementFromPoint(r.left+r.width/2,r.top+r.height/2):null;
            return {open:!!d&&d.open,txt:SL.txt('#ewRefusalMsg'),ok:ok?SL.txt(ok):null,wantOk:t('common.ok'),cx:r?Math.round(r.left+r.width/2-innerWidth/2):null,cy:r?Math.round(r.top+r.height/2-innerHeight/2):null,onTop:!!hit&&d.contains(hit),
              banner:document.getElementById('banner').classList.contains('show')}; });
          C.ok(p.open&&p.txt===want.noAtk&&p.ok===p.wantOk&&!p.banner,S.tag+': Attack at 0 attacks shows "'+want.noAtk+'" in the pop-up with "'+p.wantOk+'" (no flying banner)',p);
          C.ok(Math.abs(p.cx)<=2&&Math.abs(p.cy)<=2&&p.onTop,S.tag+': the pop-up is centred on the screen and on top',p);
          await shot(pg,S.tag+' Attack at 0 attacks - OK pop-up',Q);
          await tap(pg,S,'#ewRefusalOk'); await H.wait(500);
          C.ok(await pg.evaluate(()=>!document.getElementById('ewRefusal')),S.tag+': OK closes the pop-up'); }
        await pg.unroute(/\/api\/world\/city\/start/);
        C.ok(!pg._errs.length,S.tag+': no page errors',pg._errs.slice(0,3));
      }catch(e){ C.ok(false,S.tag+' ran to the end',String(e.stack||e).slice(0,800)); }
      finally{ await pg._ctx.close(); await app.stop(); app=null; }
    }
  }catch(e){ C.ok(false,'screen check ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); if(app) await app.stop(); }
  C.done();
})();
