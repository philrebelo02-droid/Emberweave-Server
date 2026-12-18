'use strict';
/* v1570 (Phil 15 Dec 2026: "The only place that should show you how many uses they have left is the world map attack screen. Over their attack
   button"; 18 Dec: "The important part is you kept the daily use" / "The egp and edp is meant to have a limit to using cards per day"). A real browser
   on this checkout's server (temp DB), the player at EGP 3 with 20 attack cards, at phone 2340x1080 (891x411 CSS at 2.625x) and PC 1280x720, plus
   PC 1280x720 in German:
   - the World Map attack screen, World Map as a pop-out and as the full screen: the badge "Attack cards left today: 1/1" sits over the attack
     button (above it, centred on it, on screen, not covering the timer plate or the hero tray, the button still tappable);
   - after one card is used (the Patron screen's button): the badge reads 0/1; a 2nd use is refused with the daily-limit message and the card stays;
   - v1570b (coordinator 18 Dec): at the limit the Patron button is disabled, reads "Cards used today: 1/1", keeps its size, sends nothing, and a
     stale client count is put right from the server when the screen opens; refusals over the open Patron screen (a 2nd device's card, prestige
     before EGP 15) show the game's message banner above the panel, settled (full opacity, normal size) and on screen;
   - the Patron screen (own page EGP 3, browsed EDP 15) shows "Attack cards a day" 1 / 10 and no uses-left counter.
   One screenshot per view (SHOT64 lines; the cluster slot is wiped after the run). Run: node tests/screen_attack_cards_day_1570.js */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_attack_cards_day_1570.js', C=H.checker(TEST), shot=H.shooter(TEST);
const SIZES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:1280,h:720,touch:false,tag:'PC 1280x720'},{w:1280,h:720,touch:false,lang:'de',tag:'PC 1280x720 de'}];
const Q={quality:82};

async function attackScreen(pg,S,mode,want){ const tag=S.tag+' '+mode+' World Map attack screen '+want;
  await pg.evaluate(mode=>{ document.getElementById('atkPrep')?.remove(); try{ closePatron(); }catch(e){} if(mode==='pop-out'){ closePopout(); show('home'); popoutScreen('world'); }   /* from the town: popoutScreen on the screen already open full keeps it full (v1198) */ else { closePopout(); show('world'); } },mode);
  await H.wait(2500); await H.clean(pg);
  const scr=await pg.evaluate(()=>{ const w=document.getElementById('world'); return {state,popout:typeof _popout!=='undefined'?_popout:null,cls:w?w.className:''}; });
  C.ok(mode==='pop-out'?/popout/.test(scr.cls):!/popout/.test(scr.cls)&&scr.state==='world',tag+': the World Map is open as '+mode,scr);
  await pg.evaluate(()=>{ openAttackPrep('attack',{name:'Rival Keep',x:60,y:60},null); }); await H.wait(1500); await H.prep(pg);
  const r=await pg.evaluate(()=>{ const b=document.getElementById('apCards'), g=document.getElementById('apGo'), tm=document.querySelector('#atkPrep .apTimer'), tr=document.querySelector('#atkPrep .apTray');
    return {vis:SL.vis(b),txt:SL.txt(b),b:SL.R(b),g:SL.R(g),tm:SL.R(tm),tr:SL.R(tr),inView:SL.inView(b),goFront:SL.front(g,.5,.5),
      clash:SL.overlap(SL.R(b),SL.R(tm))||SL.overlap(SL.R(b),SL.R(tr)),want:ewT('march.atk_cards_left',{n:0,max:1}),want1:ewT('march.atk_cards_left',{n:1,max:1})}; });
  const exp=want==='1/1'?r.want1:r.want;
  C.ok(r.vis&&r.txt===exp,tag+': the badge reads "'+exp+'"',{txt:r.txt});
  C.ok(r.inView&&r.b&&r.g&&r.b.b<=r.g.y+2&&r.b.x<r.g.r&&r.b.r>r.g.x&&Math.abs((r.b.x+r.b.r)/2-(r.g.x+r.g.r)/2)<r.g.w*0.35,tag+': the badge sits over the attack button (above it, centred on it, on screen)',{badge:r.b,go:r.g});
  C.ok(!r.clash&&r.goFront,tag+': the badge covers neither the timer plate nor the hero tray, and the attack button is still tappable',{clash:r.clash,goFront:r.goFront});
  await shot(pg,tag,Q);
  await pg.evaluate(()=>document.getElementById('atkPrep')?.remove()); }

(async()=>{
  const {file}=H.seedDB({vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60},u=>{ u.led.patron={v:1,base:36,prestiged:false,edpBase:0}; u.led.gems=50000; u.led.cards={attack:20}; });   /* base 36 = EGP 3 */
  const app=await H.server(file);
  try{
    { const L=(await app.api('/api/ledger')).body; const A=((L&&(L.ledger||L)).patron||{}).attacks||{};
      C.ok(A.cardUsesMax===1&&A.cards===20,'server: EGP 3 with 20 attack cards, 1 card a day',A); }
    let used=false;
    for(const S of SIZES){
      const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr,lang:S.lang||'en'});
      try{
        await H.prep(pg); await pg.evaluate(()=>{ try{ show('home'); updateHubChrome(); }catch(e){} }); await H.wait(800); await H.clean(pg);
        for(const mode of ['pop-out','full screen']) await attackScreen(pg,S,mode,used?'0/1':'1/1');
        if(!used){
          /* the player's own way: the Patron screen's Use attack card button */
          await pg.evaluate(()=>{ openPatron(); }); await H.wait(900); await H.prep(pg);
          const b1=await pg.evaluate(()=>{ const b=document.getElementById('patCard'); return b?SL.txt(b):null; });
          C.ok(!!b1,S.tag+': the Patron screen has the Use attack card button',b1);
          try{ if(S.touch) await pg.tap('#patCard',{timeout:5000}); else await pg.click('#patCard',{timeout:5000}); }catch(e){ await pg.evaluate(()=>document.getElementById('patCard').click()); }
          await H.wait(2500);
          const a=await pg.evaluate(()=>{ const A=(patNow()||{}).attacks||{}; return {cards:A.cards,uses:A.cardUses,max:A.cardUsesMax}; });
          C.ok(a.cards===19&&a.uses===1&&a.max===1,S.tag+': the 1st card today is used (19 left, 1/1 used)',a); used=true;
          await pg.evaluate(()=>{ closePatron(); }); await H.wait(600);
          for(const mode of ['pop-out','full screen']) await attackScreen(pg,S,mode,'0/1');
        }
        /* v1570b (coordinator 18 Dec): at the limit the button is disabled and says "used today 1/1" - same size, server numbers */
        await pg.evaluate(()=>{ closePopout(); show('home'); openPatron(); }); await H.wait(1500); await H.prep(pg);
        { const d=await pg.evaluate(()=>{ const b=document.getElementById('patCard'); if(!b) return null; b.scrollIntoView({block:'center'}); const r=SL.R(b);
            const A=(patNow()||{}).attacks||{}; return {txt:SL.txt(b),dis:b.disabled,r,fits:b.scrollWidth<=b.clientWidth+1,want:ewT('patron.cards_used_today',{used:1,max:1}),uses:A.cardUses,max:A.cardUsesMax}; });
          C.ok(d&&d.dis===true&&d.txt===d.want&&d.uses===1&&d.max===1,S.tag+': at the daily limit the Patron button is disabled and reads "'+(d&&d.want)+'"',d);
          C.ok(d&&d.fits,S.tag+': the label fits inside the button (no overflow)',d);
          /* the same size as the enabled button (drawn from the same state with uses 0, then put back) */
          const e=await pg.evaluate(()=>{ const A=patNow().attacks, u=A.cardUses; A.cardUses=0; renderPatron(); const b=document.getElementById('patCard'), r=SL.R(b), dis=b.disabled, txt=SL.txt(b); A.cardUses=u; renderPatron(); return {r,dis,txt}; });
          C.ok(e&&!e.dis&&d&&Math.abs(e.r.w-d.r.w)<=1&&Math.abs(e.r.h-d.r.h)<=1,S.tag+': the disabled button is the same size as the enabled one ('+(d&&d.r.w)+'x'+(d&&d.r.h)+')',{enabled:e,disabled:d&&d.r});
          await pg.evaluate(()=>document.getElementById('patCard').scrollIntoView({block:'center'})); await H.wait(300);
          await shot(pg,S.tag+' Patron button at the daily limit',Q);
          /* a tap on it does nothing: no request, the card stays */
          const n0=await pg.evaluate(()=>{ window._patHits=0; const o=window.api; window._apiWas=o; window.api=function(u){ if(/use-attack-card/.test(u)) window._patHits++; return o.apply(this,arguments); }; return 1; });
          try{ if(S.touch) await pg.tap('#patCard',{timeout:2500,force:true}); else await pg.click('#patCard',{timeout:2500,force:true}); }catch(e){}
          await H.wait(800);
          const t=await pg.evaluate(()=>{ const h=window._patHits; window.api=window._apiWas; const A=patNow().attacks; return {hits:h,cards:A.cards,uses:A.cardUses}; });
          C.ok(n0&&t.hits===0&&t.cards===19&&t.uses===1,S.tag+': tapping the disabled button sends nothing and the card stays (19)',t);
          /* the server is the truth: a stale client count (uses 0) is corrected when the screen is opened again */
          const s=await pg.evaluate(async()=>{ patNow().attacks.cardUses=0; closePatron(); openPatron(); const b0=document.getElementById('patCard').disabled;
            for(let i=0;i<40&&!document.getElementById('patCard').disabled;i++) await new Promise(r=>setTimeout(r,100));
            const b=document.getElementById('patCard'); return {before:b0,after:b.disabled,txt:SL.txt(b),uses:patNow().attacks.cardUses}; });
          C.ok(s.before===false&&s.after===true&&s.uses===1,S.tag+': opening the Patron screen re-reads the server (a stale 0/1 turns back into the disabled 1/1)',s); }
        /* refusals over the open Patron screen (a 2nd device using a card; prestige before EGP 15): the game's message banner, settled, on top and on screen */
        for(const R of [{route:'/api/patron/use-attack-card',key:'err.no_more_attack_cards_today_a',vars:{max:1},name:'refusal - no more attack cards today'},
                        {route:'/api/patron/prestige',key:null,name:'refusal - prestige before EGP 15'}]){
          const tag=S.tag+' '+R.name;
          const b=await pg.evaluate(async R=>{ const ban=document.getElementById('banner'); ban.classList.remove('show'); bannerMsg._html=null;
            await patAct(R.route,'ok'); const t0=performance.now(); await new Promise(r=>setTimeout(r,450));
            const cs=getComputedStyle(ban), ps=document.getElementById('patScreen'), m=cs.transform&&cs.transform!=='none'?new DOMMatrix(cs.transform):null;
            const rg=document.createRange(); rg.selectNodeContents(ban); const rr=rg.getBoundingClientRect(), rects=[...rg.getClientRects()], vw=innerWidth, vh=innerHeight;
            const pe=ban.style.pointerEvents; ban.style.pointerEvents='auto'; const hit=document.elementFromPoint(rr.left+rr.width/2,rr.top+rr.height/2); ban.style.pointerEvents=pe;
            const A=(patNow()||{}).attacks||{};
            return {txt:SL.txt(ban),show:ban.classList.contains('show'),op:+cs.opacity,scale:m?m.a:1,zB:+cs.zIndex,zP:ps?+getComputedStyle(ps).zIndex:null,onTop:!!hit&&(hit===ban||ban.contains(hit)),
              inView:rects.length>0&&rects.every(r=>r.left>=-1&&r.right<=vw+1&&r.top>=-1&&r.bottom<=vh+1),font:cs.fontSize,ms:Math.round(performance.now()-t0),cards:A.cards,uses:A.cardUses,
              want:R.key?ewT(R.key,R.vars):null,patOpen:!!ps}; },R);
          C.ok(b.show&&b.txt.length>3&&(!b.want||b.txt.includes(b.want))&&b.cards===19&&b.uses===1,tag+': refused with "'+b.txt+'", the card stays (19)',b);
          C.ok(b.patOpen&&b.zB>b.zP&&b.onTop,tag+': the message is drawn above the open Patron screen (z '+b.zB+' over '+b.zP+', top element at its centre)',b);
          C.ok(b.op>=0.95&&Math.abs(b.scale-1)<0.05&&b.inView,tag+': settled, the message is fully shown, normal size and all on screen (opacity '+b.op+', scale '+b.scale.toFixed(2)+')',b);
          await shot(pg,tag,Q); await H.wait(1500); }
        /* the Patron screen: the perk number only */
        await H.wait(3000);
        for(const V of [null,{edp:true,lv:15}]){ const tag=S.tag+' Patron screen '+(V?'browse EDP 15':'own page EGP 3');
          await pg.evaluate(V=>{ renderPatron._v=V; renderPatron(); },V); await H.wait(V?1800:900);
          const p=await pg.evaluate(()=>{ const card=document.querySelector('#patScreen .patCard'), lab=ewT('patron.attack_cards');
            const row=[...card.querySelectorAll('.patRow')].find(r=>SL.txt(r.querySelector('span'))===lab); if(row) row.scrollIntoView({block:'center'});
            const left=ewT('march.atk_cards_left',{n:'',max:''}).replace(/[:：\s/]+$/,'').trim();
            return {row:row?SL.txt(row.querySelector('b')):null,lab,leftShown:!!left&&SL.txt(card).includes(left)}; });
          C.ok(p.row===(V?'10':'1')&&!p.leftShown,tag+': "'+p.lab+'" reads '+p.row+' (the perk only, no uses-left counter)',p);
          await shot(pg,tag,Q); }
        await pg.evaluate(()=>{ renderPatron._v=null; closePatron(); });
        C.ok(!pg._errs.length,S.tag+': no page errors',pg._errs.slice(0,3));
      }catch(e){ C.ok(false,S.tag+' ran to the end',String(e.stack||e).slice(0,800)); }
      finally{ await pg._ctx.close(); }
    }
  }catch(e){ C.ok(false,'screen check ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); await app.stop(); }
  C.done();
})();
