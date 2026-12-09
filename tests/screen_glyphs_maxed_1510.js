'use strict';
/* v1510 (Phil 8 Dec 2026: "Ok the glyphs page, can you please show the completed glyphs here instead of the completed glyphs prompt" /
   "It should just show me the filled in glyphs"): a fully ascended hero's Glyphs tab shows its six filled-in top-tier glyphs on the board,
   not the "This hero has completed every ascension." line. Full screen + phone, sharp shots (SHOT64). */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_glyphs_maxed_1510.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:100,sylthaine:100,vireo:100};
function glyphSeed(){ const now=Date.now(), boards={};
  boards.sylthaine={slots:[null,null,null,null,null,null],ascensionIndex:16,ascended:{},personalPathVersion:1};
  return {revision:1,fragments:{},subGlyphs:{},finished:{},boards,audit:[],seq:1,migratedAt:now,flow2At:now}; }
(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.team=['vael','vireo','sylthaine']; u.glyphs=glyphSeed(); });
  const s=await H.server(file); let pg=null;
  try{
    for(const k of ['full','phone']){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:2});
      await H.prep(pg);
      await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} detailHero='sylthaine'; heroTab='glyphs'; popoutScreen('heroDetail'); try{ renderHeroDetail(); }catch(e){} });
      await pg.waitForFunction(()=>document.querySelectorAll('#heroDetailBody .g2done').length===6,null,{timeout:30000}).catch(()=>{});
      await pg.waitForFunction(()=>[...document.querySelectorAll('#heroDetailBody .g2done img')].every(i=>i.complete),null,{timeout:20000}).catch(()=>{});
      await H.wait(1200);
      const v=await pg.evaluate(()=>{ const b=document.getElementById('heroDetailBody'), tx=b?b.innerText:'';
        return {tx, done:b.querySelectorAll('.g2done').length, imgs:[...b.querySelectorAll('.g2done img')].map(i=>({src:(i.getAttribute('src')||'').replace(/^.*glyphs-v3\//,''),ok:i.naturalWidth>0}))}; });
      C.ok(/FULLY ASCENDED/i.test(v.tx),S.tag+' the Glyphs tab still says Fully Ascended at the top',v.tx.slice(0,160));
      C.ok(v.done===6&&v.imgs.every(i=>i.ok),S.tag+' the six filled-in glyphs show on the board (all pictures load)',v.imgs);
      C.ok(!/completed every ascension/i.test(v.tx),S.tag+' no "completed every ascension" line any more (Phil 8 Dec)',v.tx.slice(0,200));
      await shot(pg,S.tag+' Glyphs tab fully ascended',{quality:92,scale:'device'});
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'test ran without throwing',String(e&&e.stack||e)); }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
