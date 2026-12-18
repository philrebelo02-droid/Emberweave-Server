'use strict';
/* v1563 release shots for Phil (not in run_all_tests.sh - a proof run only). Phone 2340x1080 (891x411 CSS at 2.625x), phone 857x396,
   PC 1280x720 in the pop-out and full screen (PC full screen = 1920x1080 for the City Wall, which only opens full):
     - the Bag (picture stacks, an item's Use / Discard pop-up, the discard question)
     - Defense / Cauldron / City Wall with the larger shared frame, switching between the tabs
     - a skill's + held down (mid-hold and after)
   Shots come back as SHOT64 lines (the cluster slot is wiped after the run). Run: node tests/shots_release_1563.js */
const H=require('./helpers/screens-lockdown.js');
const test='shots_release_1563.js';
const C=H.checker(test), shot=H.shooter(test);
const PHONES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:857,h:396,touch:true,tag:'phone 857x396'}];
const PC={w:1280,h:720,touch:false,tag:'PC 1280x720'}, PCFULL={w:1920,h:1080,touch:false,tag:'PC full screen 1920x1080'};
const Q={quality:82};
const now=Date.now();

async function bag(pg,S,mode){ const tag=S.tag+' '+mode+' Bag';
  await pg.evaluate(m=>{ try{ closePopout(); }catch(e){} show('home'); if(m==='pop-out') popoutScreen('bag'); else show('bag'); },mode);
  await H.wait(1500); await H.clean(pg);
  const n=await pg.evaluate(()=>document.querySelectorAll('#bag .bag-tile').length);
  C.ok(n>0,tag+': item tiles shown',n); await shot(pg,tag,Q);
  const tile=await pg.evaluate(()=>{ const t=document.querySelector('#bag .bag-tile'); if(!t) return null; t.scrollIntoView({block:'center'}); const r=t.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; });
  if(tile){ if(S.touch) await pg.touchscreen.tap(tile.x,tile.y); else await pg.mouse.click(tile.x,tile.y); await H.wait(900);
    const open=await pg.evaluate(()=>{ const d=document.getElementById('bagItemDialog'); return !!(d&&d.open); });
    C.ok(open,tag+': tapping an item opens its pop-up'); await shot(pg,tag+' item pop-up',Q);
    const d=await pg.evaluate(()=>{ const b=document.getElementById('bagItemDiscard'); if(!b||b.disabled) return null; const r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; });
    if(d){ if(S.touch) await pg.touchscreen.tap(d.x,d.y); else await pg.mouse.click(d.x,d.y); await H.wait(700); await shot(pg,tag+' discard asks first',Q); }
    await pg.evaluate(()=>{ const d=document.getElementById('bagItemDialog'); if(d&&d.open) d.close(); }); await H.wait(400); }
  await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} show('home'); }); await H.wait(500); }

const tabPress=(pg,S,tab)=>S.touch?pg.tap('#wallBody [data-wall-tab="'+tab+'"]',{timeout:10000}):pg.click('#wallBody [data-wall-tab="'+tab+'"]',{timeout:10000});
async function hut(pg,S){ const tag=S.tag+' Witches Hut tabs';
  await H.openBuilding(pg,'wall',S.touch);
  await pg.waitForFunction(()=>document.querySelector('#wallBody [data-wall-tab]'),null,{timeout:30000});
  await pg.evaluate(()=>{ G.wall2=['calypsa','dandra','grosk']; G.wall3=['umbris','lumi']; renderWall(); }); await H.wait(1500);
  for(const [i,tab] of [['1','wall'],['2','cauldron'],['3','dur'],['4','cauldron'],['5','wall'],['6','dur']]){
    await tabPress(pg,S,tab); await H.wait(1600); await H.clean(pg);
    const f=await pg.evaluate(()=>{ const b=document.getElementById('wallBody'); const r=b.getBoundingClientRect(); return {tab:WALL_TAB,box:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]}; });
    console.log('  INFO   '+tag+' step '+i+' '+JSON.stringify(f));
    await shot(pg,tag+' '+i+' '+({wall:'Defense',cauldron:'Cauldron',dur:'City Wall'})[tab],Q); } }

async function skills(pg,S,mode){ const tag=S.tag+' '+mode+' skill hold';
  await pg.evaluate(m=>{ try{ closePopout(); }catch(e){} show('home'); detailHero='konwu'; heroTab='skills'; if(m==='pop-out'){ popoutScreen('heroesPanel'); popoutScreen('heroDetail'); } else show('heroDetail'); },mode);
  await H.wait(1500); await H.clean(pg);
  const c=await pg.evaluate(()=>{ const b=document.querySelector('#heroDetail [data-skillup="0"]'); if(!b) return null; b.scrollIntoView({block:'center'}); const r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,lv:skillLevel('konwu',0)}; });
  C.ok(!!c,tag+': the Skills + is on screen'); if(!c) return;
  await shot(pg,tag+' 1 before',Q);
  await pg.evaluate(([x,y])=>{ const d=document.createElement('div'); d.id='holdDot'; d.style.cssText='position:fixed;left:'+(x-22)+'px;top:'+(y-22)+'px;width:44px;height:44px;border-radius:50%;border:3px solid #ff3b30;background:rgba(255,59,48,.25);z-index:2147483647;pointer-events:none'; document.body.appendChild(d); },[c.x,c.y]);
  const cdp=S.touch?await pg._ctx.newCDPSession(pg):null;
  if(S.touch) await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:c.x,y:c.y,id:1}]}); else { await pg.mouse.move(c.x,c.y); await pg.mouse.down(); }
  await H.wait(2500); await shot(pg,tag+' 2 holding (red dot = finger)',Q); await H.wait(700);
  if(S.touch) await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); else await pg.mouse.up();
  await pg.evaluate(()=>{ const d=document.getElementById('holdDot'); if(d) d.remove(); }); await H.wait(1500);
  const lv=await pg.evaluate(()=>skillLevel('konwu',0));
  /* the hold itself is proven by screen_skill_hold_1567 + test_skill_hold_1567; here a slow software-rendered device-scale shot taken mid-hold
     can stall the page past the hold (seen once at 2340x1080: 15 -> 16), so a short hold is a note, not a failure of the release shots */
  if(lv>c.lv+3) C.ok(true,tag+': the hold bought several levels',{before:c.lv,after:lv}); else if(lv>c.lv) C.look(tag+': the hold bought only '+(lv-c.lv)+' level(s) while the shot was taken'); else C.ok(false,tag+': the hold bought nothing',{before:c.lv,after:lv});
  await shot(pg,tag+' 3 after release',Q);
  await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} show('home'); }); await H.wait(500); }

(async()=>{
  const HEROES={konwu:100,vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=5000000; u.led.gems=50000; u.led.xpPotions={minor:10,greater:8,major:6,superior:4}; u.led.stamItems=5;
    u.glyphs={revision:1,fragments:{'Grey Stoneheart':12,'Grey Ironwall':3},subGlyphs:{},finished:{},boards:{},audit:[],seq:1};
    u.wall=['vael','aureth','sylthaine','vireo','brannus']; u.wallDur={pct:62,t:now};
    u.witch={level:20,brew:4000,tickAt:now,hp:{vael:2500,aureth:4000,sylthaine:6000,vireo:1000,brannus:7000},spent:[],surgeUntil:0,shopDay:'',shopUses:{first:0,second:0}}; });
  const app=await H.server(file);
  try{
    for(const S of [...PHONES,PC,PCFULL]){
      const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr||(S.touch?2:1)});
      try{
        if(S!==PCFULL){ for(const mode of ['pop-out','full screen']){ await bag(pg,S,mode); await skills(pg,S,mode); } }
        await hut(pg,S);
        C.ok(!pg._errs.length,S.tag+' no page errors',pg._errs.slice(0,3));
      }catch(e){ C.ok(false,S.tag+' ran to the end',String(e.stack||e).slice(0,800)); }
      finally{ await pg._ctx.close(); }
    }
  }catch(e){ C.ok(false,'shots ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); await app.stop(); }
  C.done();
})();
