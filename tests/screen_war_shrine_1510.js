'use strict';
/* v1510 (Phil 8 Dec 22:00: "war shrin and embassy system needs to be implemented and working"): the War Shrine is now in the game.
   A commander past level 65 with Tears of Blood and some upgrades taps the town's War Shrine plate, sees the Shrine screen (Tears, Shrine
   Flame, Farming / War / Utility tabs), switches tabs, picks an upgrade and buys one level through the server. Full screen + phone, SHOT64. */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const W=require('../server/war-shrine.js');
const TEST='screen_war_shrine_1510.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:70,aureth:70,sylthaine:70,vireo:70,brannus:70,calypsa:70,dandra:70,grosk:70,umbris:70,lumi:70};
const OWN={w_bloodoath:1,w_stonehide:5,w_lifebloom:3,w_fleetfoot:2,w_warbrand:2,w_spellfire:2,w_keenedge:2,w_battlehymn:1,w_ironwill:1,
  f_prospector:1,f_deepveins:3,f_tearwell:2,f_quarryworks:2,f_steadyhands:2,f_tearharvest:1,
  u_galemarch:1,u_forcedmarch:2,u_irongates:2,u_siegecraft:4,u_vanguard:1};
(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.tears=250000; u.led.shrine={r:{...OWN},dimUntil:0,day:'2026-01-01'}; });
  C.ok(Object.keys(OWN).every(id=>W.BY_ID[id]),'setup: commander past 65, 250k Tears of Blood, 20 upgrades owned across the 3 trees, Shrine last visited long ago');
  const s=await H.server(file); let pg=null;
  try{
    for(const k of ['full','phone']){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:2});
      await H.prep(pg);
      const plate=await pg.evaluate(()=>{ try{ show('home'); }catch(e){} const l=document.querySelector('#townHots .townlbl[data-nav="shrine"]'); return l?{tx:l.innerText,locked:!!l.querySelector('.lkIc')}:null; });
      C.ok(plate&&/War Shrine/.test(plate.tx)&&!plate.locked,S.tag+' the town shows the War Shrine plate, open past commander 65',plate);
      const how=await H.openBuilding(pg,'shrine',S.touch);
      await pg.waitForFunction(()=>document.querySelector('#wsMap .wsTree'),null,{timeout:30000}).catch(()=>{});
      await H.wait(900);
      const v=await pg.evaluate(()=>{ const o=document.getElementById('wsMap'); if(!o) return null; return {tx:o.innerText, tabs:[...o.querySelectorAll('[data-wstab]')].map(b=>b.dataset.wstab),
        cards:o.querySelectorAll('[data-ws]').length, can:o.querySelectorAll('.wsCan').length, lock:o.querySelectorAll('.wsLock').length,
        labels:[...o.querySelectorAll('[data-ws]')].map(b=>b.getAttribute('aria-label')).join('|')}; });   /* v1523: the tree is icon tiles - names are their labels, class pairs in the Upgrade pop-up */
      C.ok(v&&/WAR SHRINE|War Shrine/.test(v.tx)&&/Tears of Blood/.test(v.tx)&&/Shrine Flame lit/.test(v.tx),S.tag+' the plate opens the War Shrine screen: Tears and the Shrine Flame ('+how+')',v&&v.tx.slice(0,200));
      const trick=W.trickle(W.norm({r:{...OWN},dimUntil:0,day:'2026-01-01'}),'2026-12-31'), cost=W.nextCost(W.BY_ID.w_lifebloom), had=k==='full'?250000+trick:250000+trick-cost, r0=k==='full'?3:4;   /* 7 days x (250 + Tear Well) */   /* the phone run reuses the same account */
      C.ok(v&&v.tx.includes(had.toLocaleString('en-US'))&&(k!=='full'||v.tx.includes('+'+trick.toLocaleString('en-US')+" Tears of Blood from the Shrine today")),S.tag+(k==='full'?' the Shrine pays the Tears it made while you were away (7 days, Tear Well included: +'+trick+')':' Tears carry over from the last visit'),v&&v.tx.slice(0,300));
      C.ok(v&&v.tabs.join()==='farming,war,utility'&&v.cards===54,S.tag+' 3 tabs; the War tree shows 54 upgrades',v&&{tabs:v.tabs,cards:v.cards});
      C.ok(v&&v.can>0&&v.lock>0&&/Blood Oath/.test(v.labels)&&/CONQUEROR/.test(v.labels),S.tag+' upgrades you can buy are lit, the rest wait (row 1 Blood Oath to row 24 CONQUEROR)',v&&{can:v.can,lock:v.lock});
      await shot(pg,S.tag+' War Shrine - War tab',{quality:90,scale:'device'});
      for(const tab of ['farming','utility']){
        await pg.evaluate(t=>document.querySelector('[data-wstab="'+t+'"]').click(),tab); await H.wait(500);
        const tv=await pg.evaluate(()=>{ const o=document.getElementById('wsMap'); return {tx:[...o.querySelectorAll('[data-ws]')].map(b=>b.getAttribute('aria-label')).join('|'), cards:o.querySelectorAll('[data-ws]').length}; });
        C.ok(tv.cards===(tab==='utility'?55:54)&&(tab==='farming'?/Prospector/.test(tv.tx)&&/MIDAS/.test(tv.tx):/Gale March/.test(tv.tx)&&/BREACH/.test(tv.tx)),
          S.tag+' the '+tab+' tab shows its own '+(tab==='utility'?55:54)+' upgrades',tv.tx.slice(0,160));
        await shot(pg,S.tag+' War Shrine - '+tab+' tab',{quality:90,scale:'device'}); }
      // pick an open upgrade and buy one level
      await pg.evaluate(()=>document.querySelector('[data-wstab="war"]').click()); await H.wait(400);
      await pg.evaluate(()=>document.querySelector('[data-ws="w_lifebloom"]').click()); await H.wait(300);
      const d1=await pg.evaluate(()=>{ const d=document.querySelector('.wsDet'); const b=document.getElementById('wsBuy'); return {tx:d.innerText, can:!!b&&!b.disabled}; });
      C.ok(/Lifebloom/.test(d1.tx)&&d1.tx.includes('Level '+r0+'/5')&&d1.tx.includes('Now: +'+(r0*200)+' health')&&d1.tx.includes('Next: +'+((r0+1)*200)+' health')&&/Mage \+ Support/.test(d1.tx)&&d1.can,S.tag+' tapping Lifebloom shows level '+r0+'/5, now +'+(r0*200)+' health, next +'+((r0+1)*200)+', its cost and Upgrade',d1.tx);
      await shot(pg,S.tag+' War Shrine - upgrade picked',{quality:90,scale:'device'});
      await pg.evaluate(()=>document.getElementById('wsBuy').click());
      await pg.waitForFunction(r=>((document.querySelector('.wsDet')||{}).innerText||'').includes('Level '+r+'/5'),r0+1,{timeout:15000}).catch(()=>{});
      const d2=await pg.evaluate(()=>({tx:document.querySelector('.wsDet').innerText, top:document.querySelector('.wsBar').innerText}));
      const left=had-cost;
      C.ok(d2.tx.includes('Level '+(r0+1)+'/5')&&d2.top.includes(left.toLocaleString('en-US'))&&(r0+1<5||/Max level/.test(d2.tx)),S.tag+' Upgrade buys one level on the server: Lifebloom '+(r0+1)+'/5, Tears '+left.toLocaleString('en-US'),{det:d2.tx,top:d2.top});
      // a locked one says why
      await pg.evaluate(()=>document.querySelector('[data-ws="w_conqueror"]').click()); await H.wait(300);
      const d3=await pg.evaluate(()=>{ const b=document.getElementById('wsBuy'); return {tx:document.querySelector('.wsDet').innerText, dis:!!b&&b.disabled}; });
      C.ok(/CONQUEROR/.test(d3.tx)&&/first/.test(d3.tx)&&d3.dis,S.tag+' a locked upgrade says what to raise first and cannot be bought',d3.tx);
      await pg.evaluate(()=>document.querySelector('#wsMap [data-wsclose]').click()); await H.wait(300);
      C.ok(await pg.evaluate(()=>!document.querySelector('#wsMap .wsDet')&&!!document.querySelector('#wsMap .wsTree')),S.tag+' the pop-up closes with its x, the tree stays');
      await pg.evaluate(()=>document.querySelector('#wsMap .wsBackB').click()); await H.wait(300);
      C.ok(await pg.evaluate(()=>!document.getElementById('wsMap')),S.tag+' Back closes the War Shrine');
      try{ await pg._ctx.close(); }catch(_){} pg=null; }
  } finally { if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})().catch(e=>{ console.error(e); process.exit(1); });
