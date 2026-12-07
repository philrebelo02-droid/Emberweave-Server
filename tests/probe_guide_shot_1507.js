'use strict';
/* Phil 7 Dec 2026: "show me the positioning of the tutorial voice overs if you put them in the game". A MEASUREMENT, not a gate:
   opens the Market at phone 844x390 and desktop, starts the Market feature guide on its 4th line, and prints
   GUIDESHOT <tag> <json rects> and GUIDEPNG <tag> <base64 png> (screen with the guide bar) so the talking clip can be
   placed on a real game screen. Exit 0 unless the rig breaks. Kept out of the suite. */
const H=require('./helpers/screens-lockdown.js');
const C=H.checker('probe_guide_shot_1507.js');
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,vex:60};
(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.camp={cleared:160,stars:{},att:null}; for(let i=1;i<=160;i++) u.led.camp.stars[i]=3; u.team=Object.keys(HEROES); u.level=60; });
  const s=await H.server(file); let pg=null;
  try{
    for(const S of [H.SIZES.phone,H.SIZES.desktop]){
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch}); await H.prep(pg);
      await pg.waitForFunction(()=>typeof state!=='undefined'&&state==='home',null,{timeout:120000}).catch(()=>{});
      await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} show('market'); }); await H.wait(2500); await H.clean(pg);
      const r=await pg.evaluate(()=>{ try{ if(FTUT.cur) ftutEnd(false); const g=FTUT_GUIDES.find(x=>x.k==='market'); ftutStart(g); FTUT.i=3; ftutRender(); }catch(e){ return {err:String(e)}; }
        const R=el=>{ if(!el) return null; const b=el.getBoundingClientRect(); return {x:b.left,y:b.top,w:b.width,h:b.height}; };
        const bar=document.getElementById('ftutBar');
        return {W:innerWidth,H:innerHeight,dpr:devicePixelRatio,bar:R(bar),por:R(bar&&bar.querySelector('.ftut-por')),box:R(bar&&bar.querySelector('.ftut-box')),
          next:R(bar&&bar.querySelector('.ftut-next')),speaker:bar&&bar.dataset.speaker,text:bar&&bar.querySelector('.ftut-text').textContent}; });
      await H.wait(2500);
      const png=await pg.screenshot({type:'png'});
      console.log('GUIDESHOT '+S.tag+' '+JSON.stringify(r));
      console.log('GUIDEPNG '+S.tag+' '+png.toString('base64'));
      await pg._ctx.close(); pg=null;
    }
    C.ok(true,'shots taken');
  }catch(e){ C.ok(false,'rig: '+(e&&e.message||e)); }
  finally{ try{ if(pg) await pg._ctx.close(); }catch(e){} try{ await H.closeBrowser(); }catch(e){} try{ await s.stop(); }catch(e){} }
  C.done();
})();
