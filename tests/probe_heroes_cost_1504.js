'use strict';
/* v1504 smoothness scan: the speed probe saw the Heroes screen block taps for 125-195 ms on EVERY open (2-3 long tasks), even with
   only 5 owned heroes. This MEASUREMENT times the hero list build (renderHeroList) and splits it by the functions it calls, for a
   5-hero and a 40-hero player, at phone size: sync build time, time to the next painted frame, and ms + calls per helper.
   Exit 0 unless the rig breaks. */
const H=require('./helpers/screens-lockdown.js');
const C=H.checker('probe_heroes_cost_1504.js');
const FN=['heroPower','heroUpgrades','heroSkillsCanUp','heroGlyphCanUp','heroGearCanUp','heroTalentsCanUp','ascFrameHtml','affBadgesHTML','canSummon','summonCost','heroFrag','heroRarity','affElemOf',
  'heroUpDotSet','heroUpDotsSync','ewDropdown','wireRosterTaps','heroHead','fragCard','heroLevel','statusIcon','uiIcon','ewT','t','ftutCheck'];
async function measure(port,label){
  const pg=await H.game(port,{w:844,h:390,touch:true}); await H.prep(pg);
  await pg.waitForFunction(()=>typeof state!=='undefined'&&state==='home',null,{timeout:120000}).catch(()=>{});
  await H.wait(1500); await H.clean(pg);
  const r=await pg.evaluate(async FN=>{
    const acc={}; const orig={};
    for(const n of FN){ const f=window[n]; if(typeof f!=='function') continue; orig[n]=f; acc[n]={ms:0,calls:0};
      let depth=0; window[n]=function(){ const t0=performance.now(); depth++; try{ return f.apply(this,arguments); } finally{ depth--; acc[n].calls++; if(!depth) acc[n].ms+=performance.now()-t0; } }; }
    const owned=Object.keys((G&&G.unlocked)||{}).filter(k=>G.unlocked[k]).length;
    const runs=[];
    for(let i=0;i<4;i++){
      for(const n in acc){ acc[n].ms=0; acc[n].calls=0; }
      const t0=performance.now(); popoutScreen('heroesPanel'); const t1=performance.now();
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); const t2=performance.now();
      runs.push({build:Math.round(t1-t0),toFrame:Math.round(t2-t0),fns:Object.entries(acc).filter(([k,v])=>v.calls).map(([k,v])=>[k,Math.round(v.ms*10)/10,v.calls]).sort((a,b)=>b[1]-a[1])});
      try{ closePopout(); }catch(e){} await new Promise(r=>setTimeout(r,500)); }
    for(const n in orig) window[n]=orig[n];
    return {owned,cards:document.querySelectorAll('#heroList .hero-card').length,runs};
  },FN);
  console.log('HEROCOST '+label+' | owned '+r.owned);
  r.runs.forEach((x,i)=>{ console.log('HEROCOST '+label+' | open '+(i+1)+': build '+x.build+'ms, to painted frame '+x.toFrame+'ms');
    if(i===0||i===3) for(const [k,ms,c] of x.fns.slice(0,14)) console.log('HEROCOST '+label+' |     '+String(ms).padStart(7)+'ms '+String(c).padStart(5)+' calls  '+k); });
  await pg._ctx.close(); return r; }
(async()=>{
  let s=null;
  try{
    const a=H.seedDB({vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60},u=>{ u.led.camp={cleared:160,stars:{},att:null}; u.level=60; });
    s=await H.server(a.file);
    const r5=await measure(s.port,'5 owned'); await s.stop(); s=null;
    /* the full roster keys, read from a page, then a 40-hero player */
    const keys=await (async()=>{ const s2=await H.server(a.file); const pg=await H.game(s2.port,{w:844,h:390,touch:true}); const k=await pg.evaluate(()=>HERO_KEYS.slice()); await pg._ctx.close(); await s2.stop(); return k; })();
    const many={}; keys.slice(0,40).forEach(k=>many[k]=60);
    const b=H.seedDB(many,u=>{ u.led.camp={cleared:160,stars:{},att:null}; u.level=60; });
    s=await H.server(b.file);
    const r40=await measure(s.port,'40 owned');
    C.ok(r5.runs.length===4&&r40.runs.length===4,'measured 4 opens for each player');
  }catch(e){ C.ok(false,'rig error: '+(e.stack||e)); }
  finally{ await H.closeBrowser(); if(s) await s.stop(); }
  C.done();
})();
