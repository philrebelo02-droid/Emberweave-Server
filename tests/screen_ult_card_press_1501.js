'use strict';
/* v1501 (tester report A P4, Kimi re-check 7 Dec 2026 03:13): on phones the ultimate button was only the ~50x44 px portrait window inside the
   60x85 hero card, so presses on the card's frame, HP numbers or class icon did nothing. Now the whole card takes the press.
   In a real browser on this checkout's server, a real campaign fight (manual), at phone, Fold and desktop sizes:
   - the card (.pslot) is bigger than its portrait window, and the press point (lower part of the card, below the portrait) is on the card, not the portrait;
   - a real tap there with full energy starts the ultimate (aim mode or an 'ult' input), exactly like a tap on the portrait;
   - CONTROL: a tap on the same spot with no energy starts nothing;
   - the portrait window itself still works;
   - the ult coach / info chip / gear button rules are untouched (pInfo taps are skipped by attachUltPress, the gear button stops the press).
   Exit 0 = all passed. */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_ult_card_press_1501.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const S_=H.SIZES;
const PLAN=[S_.phone,S_.fold,S_.desktop];

async function startFight(pg){
  await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} try{ if(state==='result'||state==='battle') cancelResult(); }catch(e){} try{ show('home'); }catch(e){} });
  await H.wait(1200);
  await pg.evaluate(()=>show('campaign')); await H.wait(1500); await H.clean(pg);
  await pg.evaluate(()=>openStageModal(14,'normal'));
  await pg.waitForFunction(()=>document.getElementById('stageModal').classList.contains('active'),null,{timeout:20000});
  await H.wait(700); await pg.evaluate(()=>document.getElementById('smBattle').click());
  await pg.waitForFunction(()=>state==='menu',null,{timeout:20000}); await H.wait(1500); await H.clean(pg);
  await pg.evaluate(()=>document.getElementById('startBtn').click());
  await pg.waitForFunction(()=>state==='battle'&&!document.getElementById('battleLoader')&&units.length>0&&document.querySelectorAll('#portraitBar .pslot').length>0,null,{timeout:180000});
  await H.wait(1500);
  /* hold the fight still and listen for ultimates */
  await pg.evaluate(()=>{ paused=true; window._ultHits=[]; const oq=queueInput; queueInput=function(i){ if(i&&i.k==='ult') window._ultHits.push(i.uid); return oq.apply(this,arguments); };
    const oa=enterAim; enterAim=function(u){ window._ultHits.push('aim:'+u.uid); return oa.apply(this,arguments); }; });
}
const reset=pg=>pg.evaluate(()=>{ window._ultHits=[]; try{ if(aiming) cancelAim(); }catch(e){} aiming=null; });
const pick=pg=>pg.evaluate(()=>{
  const slots=[...document.querySelectorAll('#portraitBar .pslot')];
  const u=units.find(x=>x.team==='ally'&&x.alive&&x.slotEl&&!x.gearSkill)||units.find(x=>x.team==='ally'&&x.alive&&x.slotEl);
  if(!u) return {none:true,slots:slots.length};
  const s=u.slotEl.getBoundingClientRect(), p=u.slotEl.querySelector('.portrait').getBoundingClientRect();
  /* a point on the card below the portrait window (HP numbers / frame), centred */
  const x=Math.round(s.left+s.width/2), y=Math.round(Math.min(s.bottom-3,p.bottom+(s.bottom-p.bottom)*0.6));
  const at=document.elementFromPoint(x,y);
  return {uid:u.uid,key:u.key,slot:{w:Math.round(s.width),h:Math.round(s.height)},portrait:{w:Math.round(p.width),h:Math.round(p.height)},x,y,
    px:Math.round(p.left+p.width/2),py:Math.round(p.top+p.height/2),
    onCard:!!at&&u.slotEl.contains(at),onPortrait:!!at&&!!at.closest&&!!at.closest('.portrait'),atCls:at?String(at.className||at.tagName):null};
});
const setEnergy=(pg,uid,e)=>pg.evaluate(([uid,e])=>{ const u=units.find(x=>x.uid===uid); u.energy=e; u.stunned=0; u.fearT=0; u.silencedT=0; },[uid,e]);
const hits=pg=>pg.evaluate(()=>({hits:window._ultHits.slice(),aiming:!!aiming}));
const tap=async(pg,S,x,y)=>{ if(S.touch) await pg.touchscreen.tap(x,y); else await pg.mouse.click(x,y); await H.wait(400); };

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.camp={cleared:160,stars:{},att:null}; for(let i=1;i<=160;i++) u.led.camp.stars[i]=3; u.led.stam={v:300,ts:Date.now()}; u.team=Object.keys(HEROES); });
  const s=await H.server(file); let pg=null;
  try{
    for(const S of PLAN){
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch}); await H.prep(pg);
      try{
        await startFight(pg);
        const p=await pick(pg);
        C.ok(!p.none&&p.slot.h>p.portrait.h+8,S.tag+' the hero card is taller than its portrait window (card '+(p.slot&&p.slot.w)+'x'+(p.slot&&p.slot.h)+', portrait '+(p.portrait&&p.portrait.w)+'x'+(p.portrait&&p.portrait.h)+')',p);
        C.ok(p.onCard&&!p.onPortrait,S.tag+' the press point ('+p.x+','+p.y+') is on the card below the portrait, not on the portrait',p);
        /* CONTROL: no energy - nothing starts */
        await reset(pg); await setEnergy(pg,p.uid,0); await tap(pg,S,p.x,p.y); const c0=await hits(pg);
        C.ok(c0.hits.length===0&&!c0.aiming,S.tag+' CONTROL: a tap on the card with no energy starts no ultimate',c0);
        /* full energy - the card press starts it */
        await reset(pg); await setEnergy(pg,p.uid,100); await tap(pg,S,p.x,p.y); const c1=await hits(pg); const sh=await shot(pg,S.tag+' card press');
        C.ok(c1.hits.length>0||c1.aiming,S.tag+' a tap on the card (outside the portrait) with full energy starts '+p.key+'\'s ultimate',Object.assign({shot:sh},c1));
        /* the portrait still works */
        await reset(pg); await setEnergy(pg,p.uid,100); await tap(pg,S,p.px,p.py); const c2=await hits(pg);
        C.ok(c2.hits.length>0||c2.aiming,S.tag+' a tap on the portrait window still starts the ultimate',c2);
        await reset(pg);
      }catch(e){ C.ok(false,S.tag+' ran to the end',String(e&&e.stack||e).slice(0,500)); }
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
    /* source rules */
    const fs=require('fs'), html=fs.readFileSync(require('path').join(__dirname,'..','emberweave-heroes.html'),'utf8');
    C.ok((html.match(/attachUltPress\(slot,u,(true|false)\)/g)||[]).length===2,'both HUD builders (host and guest) attach the press to the whole card');
    C.ok(/\.pslot\{position:relative;width:120px;height:170px;[^}]*pointer-events:auto;touch-action:none;/.test(html),'the card rule makes the card pressable and stops the page from panning under it');
    C.ok(/classList\.contains\('pInfo'\)\)return;/.test(html)&&/gb\.addEventListener\('pointerdown',\(e\)=>e\.stopPropagation\(\)\)/.test(html),'the info chip and the gear button still keep their own presses');
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
