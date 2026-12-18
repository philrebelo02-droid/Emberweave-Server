'use strict';
/* v1568 (Phil 14 Dec 2026: "Attacks are not buyable with diamonds" / "only attack cards refresh"): the Patron screen in a real browser on this
   checkout's server (temp DB), at phone 2340x1080 (891x411 CSS at 2.625x) and PC 1280x720, plus PC 1280x720 in German:
   - the player's own page at EGP 2 ("EGP 3 adds" list), and the browsed levels EGP 3, EGP 5, EGP 15, EDP 3, EDP 15 (the arrows' views);
   - no line on any of them offers buying attacks or "10 attacks for 400 diamonds" (English, and the German pack's words for it);
   - every "adds" list shows exactly the chart's lines for that level (no level comes up empty), no page errors.
   One screenshot per view per size (SHOT64 lines; the cluster slot is wiped after the run). Run: node tests/screen_patron_chart_1568.js */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_patron_chart_1568.js', C=H.checker(TEST), shot=H.shooter(TEST);
const SIZES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:1280,h:720,touch:false,tag:'PC 1280x720'},{w:1280,h:720,touch:false,lang:'de',tag:'PC 1280x720 de'}];
const VIEWS=[null,{edp:false,lv:3},{edp:false,lv:5},{edp:false,lv:15},{edp:true,lv:3},{edp:true,lv:15}];
const Q={quality:82};
const ATK=/attack buys|buying attacks|attacks for 400 diamonds|Angriffsk[äa]uf/i;

async function view(pg,S,V){ const tag=S.tag+' '+(V?'browse '+(V.edp?'EDP ':'EGP ')+V.lv:'own page EGP 2');
  await pg.evaluate(V=>{ renderPatron._v=V; renderPatron(); },V); await H.wait(V?1500:900);
  const r=await pg.evaluate(V=>{ const o=document.getElementById('patScreen'), card=o&&o.querySelector('.patCard'); if(!card) return null;
    const B=window.PATRON_BENEFITS, want=V?((V.edp?B.edp:B.egp)[V.lv]||[]).length:(B.egp[3]||[]).length;
    const next=[...card.querySelectorAll('.patList.next li')].map(li=>SL.txt(li));
    card.scrollTop=card.scrollHeight;   /* the "adds" list sits at the bottom of the card */
    return {next,want,head:SL.txt(card.querySelector('.patLv')),all:SL.txt(card),atkLabel:ewT('patron.attack_buys'),lang:LANG.cur}; },V);
  if(!C.ok(!!r,tag+': the Patron screen is open')) return;
  const bad=r.next.filter(s=>ATK.test(s)||(r.lang!=='en'&&s.includes(r.atkLabel)));
  C.ok(bad.length===0&&!/attack buys|buying attacks|attacks for 400 diamonds/i.test(r.all),tag+': no line offers buying attacks',bad);
  C.ok(r.next.length>0&&r.next.length===r.want&&r.next.every(s=>s.trim()),tag+': the "adds" list shows the chart\'s '+r.want+' line(s) for '+r.head+(V?'':' -> EGP 3'),r.next);
  await shot(pg,tag,Q); }

(async()=>{
  const {file}=H.seedDB({vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60},u=>{ u.led.patron={v:1,base:10,prestiged:false,edpBase:0}; u.led.gems=50000; });   /* base 10 = EGP 2 */
  const app=await H.server(file);
  try{
    for(const S of SIZES){
      const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr,lang:S.lang||'en'});
      try{
        await H.prep(pg); await pg.evaluate(()=>{ try{ show('home'); updateHubChrome(); }catch(e){} }); await H.wait(800); await H.clean(pg);
        const badge=await pg.evaluate(()=>{ const b=document.getElementById('patBadge'); return b&&!b.hidden&&SL.vis(b)?SL.txt(b):null; });
        C.ok(badge==='EGP 2',S.tag+': the HUD shows the seeded EGP 2 badge',badge);
        try{ if(S.touch) await pg.tap('#patBadge',{timeout:5000}); else await pg.click('#patBadge',{timeout:5000}); }catch(e){ await pg.evaluate(()=>openPatron()); }
        await H.wait(900); if(!(await pg.evaluate(()=>!!document.getElementById('patScreen')))) await pg.evaluate(()=>openPatron());
        for(const V of VIEWS) await view(pg,S,V);
        C.ok(!pg._errs.length,S.tag+': no page errors',pg._errs.slice(0,3));
      }catch(e){ C.ok(false,S.tag+' ran to the end',String(e.stack||e).slice(0,800)); }
      finally{ await pg._ctx.close(); }
    }
  }catch(e){ C.ok(false,'screen check ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); await app.stop(); }
  C.done();
})();
