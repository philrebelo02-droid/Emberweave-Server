'use strict';
/* v1523 WAR SHRINE full screen (Phil 11 Dec 2026: "The rest looks good" / "send everything, we will adjust art"; plates "should be one line
   not 2 rows"). ChatGPT's approved layout (Game Art/UI/War Shrine talents 09DEC2026/war-shrine-full-screen-v3.html) in the game, on every
   window the game runs in - full screen 1920x1080, desktop, the pop-out window, a short desktop, tablet, Fold cover, two phones landscape
   and a turned phone (portrait):
   - every piece of art loads (title, Keeper, frames, board, tabs, plates, node tiles and frames, rank badges);
   - Back, the title, the Keeper, the two plates, the 3 tabs and the tree are on screen; nothing runs off the side; nothing covers a tap target;
   - the Tears of Blood and Shrine Flame plates are each ONE line that fits its plate (no cut-off words);
   - the tree scrolls; the tiles in view can be tapped; a tile opens the Upgrade pop-up (level, Upgrade button on screen), its x closes it;
   - the Shrine Flame plate opens the flame pop-up, on screen.
   Prints PNG shots (SHOTPNG <name> <base64>) of the War tab at 1920x1080 and 844x390 for Phil. */
const H=require('./helpers/screens-lockdown.js');
const W=require('../server/war-shrine.js');
const TEST='screen_war_shrine_full_1523.js', C=H.checker(TEST);
const HEROES={vael:70,aureth:70,sylthaine:70,vireo:70,brannus:70,calypsa:70,dandra:70,grosk:70,umbris:70,lumi:70};
const OWN={f_prospector:1,f_deepveins:5,f_tearwell:3,f_steadyhands:1,f_tearharvest:2,w_bloodoath:1,w_stonehide:2,w_lifebloom:3,w_fleetfoot:1,w_spellfire:1,
  u_galemarch:1,u_forcedmarch:3,u_irongates:2,u_siegecraft:1,u_mason:1};
const NOW=Date.now(), HR=3600000;
const SIZES=['full','desktop','popout','short','tablet','fold','phone','phone2'].map(k=>H.SIZES[k]).concat([{w:390,h:844,touch:true,tag:'phone portrait 390x844'}]);
async function png(pg,name){ try{ const buf=await pg.screenshot({type:'png',scale:'css',timeout:30000}); console.log('SHOTPNG '+name+' '+buf.toString('base64')); }
  catch(e){ console.log('  (screenshot failed: '+String(e.message||e).slice(0,160)+')'); } }
const tap=async(pg,S,sel)=>{ if(S.touch) await pg.tap(sel); else await pg.click(sel); await H.wait(500); };
(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.tears=9250; u.led.shrine={r:{...OWN},dimUntil:0,day:new Date().toISOString().slice(0,10),guard:0,
    held:[{id:'nobody1',name:'Ashbound',at:NOW-20*HR,tph:5,paid:NOW-20*HR,frac:0}],fl:null}; });
  C.ok(Object.keys(OWN).every(id=>W.BY_ID[id]),'setup: commander past 65, 9,250 Tears of Blood, upgrades owned in all 3 trees');
  const s=await H.server(file); let pg=null;
  try{
    for(const S of SIZES){ const size=S.w+'x'+S.h;
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch});
      await H.prep(pg);
      const how=await H.openBuilding(pg,'shrine',S.touch);
      await pg.waitForFunction(()=>document.querySelector('#wsMap .wsTree [data-ws]'),null,{timeout:30000}).catch(()=>{});
      if(await pg.evaluate(()=>!!document.querySelector('[data-wstab="war"]'))) await tap(pg,S,'[data-wstab="war"]');
      await H.wait(1500); await H.prep(pg);
      const art=await pg.evaluate(async()=>{ const o=document.getElementById('wsMap'); if(!o) return null;
        const urls=new Set();
        for(const el of [o,...o.querySelectorAll('*')]){ const cs=getComputedStyle(el), cs2=getComputedStyle(el,'::after');
          for(const v of [cs.backgroundImage,cs.borderImageSource,cs2.borderImageSource,cs2.backgroundImage]) for(const m of String(v||'').matchAll(/url\(["']?([^"')]+)["']?\)/g)) urls.add(m[1]); }
        for(const im of o.querySelectorAll('img')) urls.add(im.getAttribute('src'));
        const loads=await Promise.all([...urls].map(SL.loadImg));
        return {n:loads.length, bad:loads.filter(l=>!l.ok).map(l=>l.url.replace(location.origin,'')),
          need:['war-shrine-title','shrine-keeper.webp','shrine-outer-frame','shrine-inset-frame','shrine-panel-war','tab-active','tab-inactive','shrine-plate-tears-v2','shrine-plate-flame-v2','node-frame-','rank-badge','war/w_bloodoath'].filter(k=>![...urls].some(u=>u.includes(k)))}; });
      C.ok(art&&art.bad.length===0&&art.need.length===0&&art.n>=60,size+' the War Shrine art all loads: title, Keeper, frames, board, tabs, plates, tiles ('+how+')',art);
      const fit=await pg.evaluate(()=>{ const o=document.getElementById('wsMap'), q=s=>o.querySelector(s);
        const ctl=[q('.wsBackB'),...o.querySelectorAll('.wsTab'),q('.wsTears'),q('.wsFlame')];
        const out={};
        out.offScreen=ctl.concat([q('.wsH1'),q('.wsKeeper'),q('.wsKeeperCap'),q('.wsTree')]).filter(e=>!e||!SL.inView(e)).map(e=>e?e.className:'missing');
        out.covered=ctl.filter(e=>e&&!SL.front(e)).map(e=>e.className+' <- '+SL.whoAt(e));
        out.wide=o.scrollWidth>o.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1;
        out.plates=[...o.querySelectorAll('.wsPlateTx')].map(t=>{ const lh=parseFloat(getComputedStyle(t).lineHeight)||parseFloat(getComputedStyle(t).fontSize)*1.3;
          return {tx:t.innerText, fs:parseFloat(getComputedStyle(t).fontSize), fits:t.scrollWidth<=t.clientWidth+1, oneLine:t.getBoundingClientRect().height<=lh*1.5+1}; });
        const tr=q('.wsTree'), tb=tr.getBoundingClientRect();
        const inTree=[...o.querySelectorAll('[data-ws]')].filter(c=>{ const r=c.getBoundingClientRect(); return r.top>=tb.top&&r.bottom<=tb.bottom&&r.left>=tb.left&&r.right<=tb.right; });
        out.tiles=inTree.length; out.tileCovered=inTree.filter(c=>!SL.front(c)).map(c=>c.dataset.ws+' <- '+SL.whoAt(c));
        out.tabsOverTitle=[...o.querySelectorAll('.wsTab')].some(t=>SL.overlap(SL.R(t),SL.R(q('.wsBackB'))));
        out.scroll=SL.scrolls(tr); out.cards=o.querySelectorAll('[data-ws]').length; out.on=(q('.wsTab.wsOn')||{}).dataset?.wstab;
        return out; });
      C.ok(fit.offScreen.length===0&&!fit.wide,size+' Back, title, Keeper, both plates, the 3 tabs and the tree are on screen; nothing runs off the side',fit);
      C.ok(fit.covered.length===0&&!fit.tabsOverTitle,size+' nothing covers Back, the tabs or the plates',fit.covered);
      C.ok(fit.plates.length===2&&fit.plates.every(p=>p.fits&&p.oneLine&&p.fs>=7)&&/^[\d,.]+ Tears of Blood$/.test(fit.plates[0].tx.trim())&&/Shrine Flame lit · 1 held/.test(fit.plates[1].tx),
        size+' each plate is ONE line that fits: "9,250 Tears of Blood" and "Shrine Flame lit · 1 held"',fit.plates);
      C.ok(fit.on==='war'&&fit.cards===54&&fit.tiles>=3&&fit.tileCovered.length===0&&fit.scroll&&fit.scroll.canY,size+' the War tab shows its 54 tiles, '+fit.tiles+' in view and tappable, and the tree scrolls',fit);
      if(S.w===1920&&S.h===1080) await png(pg,'ingame-war-tab-1920x1080-v1523.png');
      if(S.w===844&&S.h===390) await png(pg,'ingame-war-tab-844x390-v1523.png');
      // a tile opens the Upgrade pop-up
      await tap(pg,S,'#wsMap [data-ws="w_lifebloom"]');
      const up=await pg.evaluate(()=>({tx:SL.txt('#wsMap .wsDet'),pop:SL.inView('#wsMap .wsPop'),buy:!!document.getElementById('wsBuy')&&SL.inView('#wsBuy')&&SL.front('#wsBuy'),x:SL.front('#wsMap [data-wsclose]')}));
      C.ok(/Lifebloom/.test(up.tx)&&/Level 3\/5/.test(up.tx)&&up.pop&&up.buy&&up.x,size+' tapping Lifebloom opens its Upgrade pop-up on screen: level 3/5, Upgrade and x can be tapped',up);
      await tap(pg,S,'#wsMap [data-wsclose]');
      C.ok(await pg.evaluate(()=>!document.querySelector('#wsMap .wsPop')),size+' the x closes the pop-up');
      if(S.w===1920&&S.h===1080){ await tap(pg,S,'#wsMap [data-ws="w_lifebloom"]'); await png(pg,'ingame-war-upgrade-1920x1080-v1523.png'); await tap(pg,S,'#wsMap [data-wsclose]'); }
      // the Shrine Flame plate opens the flame pop-up
      await tap(pg,S,'#wsMap [data-wsflame]');
      const fl=await pg.evaluate(()=>({p:!!document.getElementById('wsFlPanel'),view:SL.inView('#wsMap .wsPop'),x:SL.front('#wsMap [data-wsflclose]'),tx:SL.txt('#wsFlPanel')}));
      C.ok(fl.p&&fl.view&&fl.x&&/Ashbound/.test(fl.tx)&&/1\/10/.test(fl.tx),size+' the Shrine Flame plate opens the flame pop-up on screen (1 of 10 held: Ashbound)',fl);
      if(S.w===844&&S.h===390) await png(pg,'ingame-flame-844x390-v1523.png');
      await tap(pg,S,'#wsMap [data-wsflclose]');
      await tap(pg,S,'#wsMap .wsBackB');
      C.ok(await pg.evaluate(()=>!document.getElementById('wsMap')),size+' Back closes the War Shrine');
      try{ await pg._ctx.close(); }catch(_){} pg=null; }
  } finally { if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})().catch(e=>{ console.error(e); process.exit(1); });
