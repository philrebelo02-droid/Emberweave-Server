'use strict';
/* v1513 (Phil 9 Dec: "Make this a similar art style to the other buildings"): the War Shrine screen wears ChatGPT's art - the hall behind it,
   the title plaque, blank tab / Tears / Shrine Flame plates with the words on top, and the 9 card frames. On phone landscape, desktop and
   phone portrait: the art loads, the words are still text, everything fits, nothing covers a tap target, and tapping still works.
   Prints PNG shots (SHOTPNG lines) of the Farming tab (flame lit) and the War tab for Phil. */
const H=require('./helpers/screens-lockdown.js');
const W=require('../server/war-shrine.js');
const TEST='screen_war_shrine_art_1513.js', C=H.checker(TEST);
const HEROES={vael:70,aureth:70,sylthaine:70,vireo:70,brannus:70,calypsa:70,dandra:70,grosk:70,umbris:70,lumi:70};
const OWN={w_bloodoath:1,w_stonehide:5,w_lifebloom:3,w_fleetfoot:2,w_warbrand:2,w_spellfire:2,w_keenedge:2,w_battlehymn:1,w_ironwill:1,
  f_prospector:1,f_deepveins:3,f_tearwell:2,f_quarryworks:5,f_steadyhands:2,f_tearharvest:1,
  u_galemarch:1,u_forcedmarch:2,u_irongates:2,u_siegecraft:4,u_vanguard:1};
const SIZES=[{w:844,h:390,touch:true,tag:'phone 844x390'},{w:1280,h:720,touch:false,tag:'desktop 1280x720'},{w:390,h:844,touch:true,tag:'phone portrait 390x844'}];
async function png(pg,name){ try{ const buf=await pg.screenshot({type:'png',scale:'css',timeout:30000}); console.log('SHOTPNG '+name+' '+buf.toString('base64')); }
  catch(e){ console.log('  (screenshot failed: '+String(e.message||e).slice(0,160)+')'); } }
(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.tears=250000; u.led.shrine={r:{...OWN},dimUntil:0,day:'2026-01-01'}; });
  C.ok(Object.keys(OWN).every(id=>W.BY_ID[id]),'setup: commander past 65, 250k Tears of Blood, upgrades owned in all 3 trees');
  const s=await H.server(file); let pg=null;
  try{
    for(const S of SIZES){ const size=S.w+'x'+S.h;
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch});
      await H.prep(pg);
      const how=await H.openBuilding(pg,'shrine',S.touch);
      await pg.waitForFunction(()=>document.querySelector('#wsMap .wsTree [data-ws]'),null,{timeout:30000}).catch(()=>{});
      await pg.evaluate(()=>document.querySelector('[data-wstab="farming"]').click()); await H.wait(1200);
      await H.prep(pg);
      const art=await pg.evaluate(async()=>{ const o=document.getElementById('wsMap'); if(!o) return null;
        const pick=[o,o.querySelector('.wlH1'),o.querySelector('.wlBackB'),o.querySelector('.wsTab.wsOn'),o.querySelector('.wsTab:not(.wsOn)'),o.querySelector('.wsTears'),o.querySelector('.wsFlame')];
        const urls=new Set(); for(const el of pick) for(const u of SL.bgUrls(el)) urls.add(u);
        for(const el of o.querySelectorAll('.wsCard,.wsDet')){ const bi=getComputedStyle(el).borderImageSource||''; const m=bi.match(/url\(["']?([^"')]+)["']?\)/); if(m) urls.add(m[1]); }
        for(const el of [o.querySelector('.wsTears'),o.querySelector('.wsFlame'),o.querySelector('.wsTab')]){ const m=(getComputedStyle(el).borderImageSource||'').match(/url\(["']?([^"')]+)["']?\)/); if(m) urls.add(m[1]); }
        const loads=await Promise.all([...urls].map(SL.loadImg));
        return {urls:loads.map(l=>l.url.replace(location.origin,'').replace(/^.*war-shrine\//,'')+(l.ok?'':' FAILED')), bad:loads.filter(l=>!l.ok).length,
          h1:(o.querySelector('.wlH1').innerText||'').trim(), aria:o.querySelector('.wlH1').getAttribute('aria-label'),
          tabs:[...o.querySelectorAll('.wsTab')].map(b=>b.innerText.trim()), tears:SL.txt('#wsMap .wsTears'), flame:SL.txt('#wsMap .wsFlame'),
          frames:[...new Set([...o.querySelectorAll('.wsCard')].map(c=>(c.className.match(/wsFr\w+/)||[''])[0]+(c.classList.contains('wsBig')?'/big':c.classList.contains('wsHub')?'/hub':'/normal')))]}; });
      C.ok(art&&/war-shrine-hall\.webp/.test(art.urls.join())&&/war-shrine-title\.webp/.test(art.urls.join())&&art.bad===0,size+' the hall, title plaque and every plate / frame load ('+how+')',art&&art.urls);
      C.ok(art&&/^War Shrine$/.test(art.h1)&&art.aria==='War Shrine'&&/Tears of Blood/.test(art.tears)&&/Shrine Flame lit/.test(art.flame)&&/^Farming · \d+$/.test(art.tabs[0])&&/^War · \d+$/.test(art.tabs[1]),
        size+' the title, Tears, Shrine Flame and tabs are still real text',art&&{h1:art.h1,tears:art.tears,flame:art.flame,tabs:art.tabs});
      C.ok(art&&['wsFrMax/normal','wsFrAv/normal','wsFrLock/normal'].every(f=>art.frames.includes(f))&&art.frames.some(f=>/hub|big/.test(f)),size+' maxed, open and locked cards each wear their frame, hubs their wider one',art&&art.frames);
      const fit=await pg.evaluate(()=>{ const o=document.getElementById('wsMap'), q=s=>o.querySelector(s);
        const ctl=[q('.wlBackB'),...o.querySelectorAll('.wsTab')];
        const out={}; out.inView=ctl.concat([q('.wsTears'),q('.wsFlame'),q('.wlH1'),q('.wsDet'),q('.wsTree')]).filter(e=>!SL.inView(e)).map(e=>e.className);
        out.covered=ctl.filter(e=>!SL.front(e)).map(e=>e.className+' <- '+SL.whoAt(e));
        const tr=q('.wsTree'), tb=SL.R(tr), top=tb.y+(q('.wsCols')?q('.wsCols').offsetHeight:0); const cards=[...o.querySelectorAll('.wsCard')].filter(c=>{ const r=SL.R(c); return r.y>=top-0.5&&r.b<=tb.b+0.5; });   /* game rectangles: a portrait phone shows the game turned */
        out.cards=cards.length; out.cardCovered=cards.filter(c=>!SL.front(c)).map(c=>c.dataset.ws+' <- '+SL.whoAt(c));
        const tt=SL.R(q('.wlH1')), lab=[q('.wsTears'),q('.wsFlame'),q('.wlBackB')].map(SL.R);
        out.titleHit=lab.filter(r=>SL.overlap(r,tt)).length; out.tabsOverBar=[...o.querySelectorAll('.wsTab')].some(t=>SL.overlap(SL.R(t),SL.R(q('.wsTears')))||SL.overlap(SL.R(t),SL.R(q('.wsFlame'))));
        out.scroll=SL.scrolls(tr); out.wide=o.scrollWidth>o.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1;
        return out; });
      C.ok(fit.inView.length===0&&!fit.wide,size+' back, tabs, title, Tears, Flame, the tree and the detail plate are all on screen; nothing runs off the side',fit);
      C.ok(fit.covered.length===0&&fit.cards>=3&&fit.cardCovered.length===0,size+' nothing covers back, the tabs or the '+fit.cards+' cards in view (tap at the centre hits each)',fit);
      C.ok(fit.titleHit===0&&!fit.tabsOverBar,size+' the Tears and Flame plates sit clear of the title plaque and the tabs',fit);
      C.ok(fit.scroll&&fit.scroll.canY,size+' the tree scrolls (54 upgrades)',fit.scroll);
      await png(pg,'ingame-farming-'+size+'.png');
      // tap still works: pick an upgrade, see its detail; switch to War
      const id=await pg.evaluate(()=>{ const c=document.querySelector('#wsMap .wsCard.wsFrAv:not(.wsMax)'); return c&&c.dataset.ws; });
      if(S.touch) await pg.tap('[data-ws="'+id+'"]'); else await pg.click('[data-ws="'+id+'"]'); await H.wait(400);
      const det=await pg.evaluate(()=>({tx:SL.txt('#wsMap .wsDet'), buy:!!document.getElementById('wsBuy'), buyFront:document.getElementById('wsBuy')?SL.front('#wsBuy'):null, sel:!!document.querySelector('#wsMap .wsCard.wsSel')}));
      C.ok(det.sel&&/Level \d\/\d/.test(det.tx)&&det.buy&&det.buyFront,size+' tapping an open upgrade selects it and shows its level and an Upgrade button nothing covers',det);
      if(S.touch) await pg.tap('[data-wstab="war"]'); else await pg.click('[data-wstab="war"]'); await H.wait(900);
      const war=await pg.evaluate(()=>({on:(document.querySelector('#wsMap .wsTab.wsOn')||{}).dataset.wstab, cols:SL.txt('#wsMap .wsCols'), pressed:document.querySelector('[data-wstab="war"]').getAttribute('aria-pressed')}));
      C.ok(war.on==='war'&&war.pressed==='true'&&/Tank \+ Bruiser/.test(war.cols),size+' tapping the War plate lights it and shows the War tree',war);
      await png(pg,'ingame-war-'+size+'.png');
      try{ await pg._ctx.close(); }catch(_){} pg=null; }
  } finally { if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})().catch(e=>{ console.error(e); process.exit(1); });
