'use strict';
/* v1536 (Phil 14 Dec 2026) World Map checks, in a real browser on this checkout's server (temp DB):
   - "I dont need this massive text popping up on the screen when I do actions": sending miners and retreating them never shows the big
     centred #banner (watched with a MutationObserver for the whole flow).
   - "auto choose the lines on my wall in order 1 2 3 ... If i have nothing on my wall then it send the top 5 most powerful heroes": the mine
     send panel opens with Wall Line 1 picked.
   - "When i select a hero it bounces me to the top of the screen": scroll the send panel down, tap a hero / a role filter - the scroll stays.
   - "The mining text should be just above the mine name" / "Just the timer" / "Red": a gathering mine's countdown is the first line of its
     own label, under the art, above the name, red, at the three closest zoom levels (where the clocks show).
   - Group Attack from Marches / any window opened from a window lands on top: the element at its centre belongs to it.
   - what an action did shows in the small note at the top (#ewNotify). The same file run on the build before the port gives the before shots.
   Sizes: Phil's phone 857x396, pop-out 960x540, desktop 1280x720, full screen 1920x1080. */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_wm_1536.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60,nox:60,mirelle:60,kharos:60,hobb:60};
const LINE1=['calypsa','dandra','grosk','umbris','lumi'];
const SIZES=[{w:857,h:396,touch:true,tag:'Phil phone 857x396'},H.SIZES.popout,H.SIZES.desktop,H.SIZES.full];
const ONLY=process.env.WM_SIZES?new RegExp(process.env.WM_SIZES):null;
const press=(pg,S,sel)=>S.touch?pg.tap(sel,{timeout:10000}):pg.click(sel,{timeout:10000});

async function openWorld(pg){ await pg.evaluate(()=>{ try{ show('world'); }catch(e){} });
  await pg.waitForFunction(()=>state==='world'&&document.getElementById('wzone')&&document.getElementById('wzoneInner'),null,{timeout:60000});
  await H.wait(2000); await H.clean(pg); await H.prep(pg);
  await pg.evaluate(()=>{ window._bigBanner=[]; const b=document.getElementById('banner'); const rec=()=>{ if(b.classList.contains('show')&&getComputedStyle(b).display!=='none') window._bigBanner.push(SL.txt(b).slice(0,120)); };
    if(!window._bbObs){ window._bbObs=new MutationObserver(rec); window._bbObs.observe(b,{attributes:true,childList:true,subtree:true,characterData:true}); } }); }
const centreOn=(pg,n)=>pg.evaluate(n=>{ const zone=document.getElementById('wzone'); zone.scrollLeft=WORLD_W*worldZoom*n.x/100-zone.clientWidth/2; wzSetTop(zone,n.y/100*WORLD_H-zone.clientHeight/2/worldZoom); zone.dispatchEvent(new Event('scroll')); },n);

async function sizeRun(S,node){
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; u.wall=LINE1.slice(); u.guildId='g1577'; });
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), id=Object.keys(db.users)[0]; db.guilds={g1577:{id:'g1577',name:'Wall Line',leader:id,members:[id],reqs:[],level:5,exp:0,motd:'',log:[],createdAt:Date.now()-1000}}; fs.writeFileSync(file,JSON.stringify(db)); }
  const s=await H.server(file,{WORLD_RALLY_ENABLED:'1'}); const pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch});
  try{
    await pg.evaluate(L=>{ G.wall=L.slice(); G.wall2=['vael','aureth']; G.wall3=[]; },LINE1);
    await openWorld(pg);
    await pg.evaluate(()=>worldZoomTo(worldZoomBounds(document.getElementById('wzone')).max)); await H.wait(400);
    await pg.evaluate(()=>worldMineFieldCache().sync(true)).catch(()=>{}); await H.wait(800);
    const m=await pg.evaluate(()=>{ const c=myCastlePos(); const ms=worldMines().filter(x=>mineAvailable(x)&&!(Number.isFinite(x.left)&&x.left<=0)).sort((a,b)=>a.level-b.level||Math.hypot(a.x-c.x,a.y-c.y)-Math.hypot(b.x-c.x,b.y-c.y)); return ms[0]?{id:ms[0].id,x:ms[0].x,y:ms[0].y,level:ms[0].level}:null; });
    C.ok(!!m,S.tag+' setup: a mine on the World Map',m);
    if(!m) return;
    await centreOn(pg,m); await H.wait(2000); await H.prep(pg);
    /* the mine info card (ASK 4 look) */
    await pg.evaluate(id=>{ const mm=worldMines().find(x=>x.id===id); openMineInfo(mm); },m.id); await H.wait(600);
    const sInfo=await shot(pg,S.tag+' mine info card');
    C.ok(await pg.evaluate(()=>!!document.querySelector('.citymenu [data-a="mine"]')),S.tag+' the mine info card opens with Send miners',{shot:sInfo});
    await press(pg,S,'.citymenu [data-a="mine"]'); await pg.waitForSelector('#mcGo',{timeout:15000}); await H.wait(1500);
    /* ASK 5: Line 1 picked */
    const picked=await pg.evaluate(()=>[...document.querySelectorAll('[data-rsp-slot]')].map(e=>e.dataset.rspSlot));
    const sPick=await shot(pg,S.tag+' mine send panel just opened');
    C.ok(JSON.stringify(picked)===JSON.stringify(LINE1),S.tag+' the mine send panel opens with Wall Line 1 picked ('+picked.join(', ')+')',{picked,line1:LINE1,shot:sPick});
    /* ASK 6: the scroll stays on a pick, an un-pick and a role filter */
    const box='document.getElementById("mcX").parentElement.parentElement';
    const sc0=await pg.evaluate(b=>{ const el=eval(b); el.scrollTop=el.scrollHeight; return {top:el.scrollTop,max:el.scrollHeight-el.clientHeight}; },box);
    const card=await pg.evaluate(b=>{ const el=eval(b), r=el.getBoundingClientRect(); const c=[...document.querySelectorAll('.mc-hero')].find(x=>{ const q=x.getBoundingClientRect(); return q.top>=r.top+4&&q.bottom<=r.bottom-4&&!x.classList.contains('selected'); }); return c?c.dataset.k:null; },box);
    let afterPick=null, afterUnpick=null, afterFilter=null;
    if(card){ await pg.evaluate(k=>document.querySelector('.mc-hero[data-k="'+k+'"]').click(),card); await H.wait(300); afterPick=await pg.evaluate(b=>eval(b).scrollTop,box);
      await pg.evaluate(k=>document.querySelector('.mc-hero[data-k="'+k+'"]').click(),card); await H.wait(300); afterUnpick=await pg.evaluate(b=>eval(b).scrollTop,box); }
    const sScroll=await shot(pg,S.tag+' mine send panel scrolled, after a pick');
    C.ok(sc0.max>0?(card&&Math.abs(afterPick-sc0.top)<=4&&Math.abs(afterUnpick-sc0.top)<=4):true,S.tag+' picking / removing a hero keeps the send panel\'s scroll ('+sc0.top+' -> '+afterPick+' -> '+afterUnpick+')',{sc0,card,shot:sScroll});
    await pg.evaluate(()=>{ const b=document.querySelector('[data-rsp-class]:not(.on)'); if(b) b.click(); }); await H.wait(300);
    afterFilter=await pg.evaluate(b=>{ const el=eval(b); return {top:el.scrollTop,max:el.scrollHeight-el.clientHeight}; },box);
    C.ok(sc0.max>0?Math.abs(afterFilter.top-Math.min(sc0.top,afterFilter.max))<=1:true,S.tag+' a role filter keeps the scroll (or the end of a shorter list)',{sc0,afterFilter});
    await pg.evaluate(()=>{ const b=document.querySelector('[data-rsp-class="All"]'); if(b) b.click(); }); await H.wait(300);
    /* ASK 3: Send - no big banner */
    const canSend=await pg.evaluate(()=>!document.getElementById('mcGo').disabled);
    if(canSend){ await pg.evaluate(()=>document.getElementById('mcGo').click()); }
    const said=()=>pg.waitForFunction(()=>document.querySelector('#banner.show,#ewNotify.show'),null,{timeout:10000}).then(async()=>{ await H.wait(350); return pg.evaluate(()=>{ const n=document.querySelector('#ewNotify.show'), r=n&&n.firstElementChild.getBoundingClientRect(); return {big:!!document.querySelector('#banner.show'),note:n?n.textContent:'',r:r&&[r.left,r.top,r.right,r.bottom].map(Math.round),vw:innerWidth,vh:innerHeight}; }); }).catch(()=>null);
    const noteOk=n=>!!n&&!n.big&&!!n.note&&n.r[0]>=0&&n.r[2]<=n.vw&&n.r[1]>=0&&n.r[3]<=n.vh*0.3;
    const n1=canSend?await said():null, sSend=await shot(pg,S.tag+' right after Send miners');
    C.ok(noteOk(n1),S.tag+' sending miners shows the small note at the top, fully on screen ("'+(n1&&n1.note)+'")',{...n1,shot:sSend});
    for(let i=0;i<20&&!(await pg.evaluate(()=>activeMarches().some(x=>x.ctype==='mine')));i++) await H.wait(500);
    const sent=await pg.evaluate(()=>activeMarches().filter(x=>x.ctype==='mine').length), note=await pg.evaluate(()=>(document.getElementById('ewNotify')||{}).textContent||'');
    const bb1=await pg.evaluate(()=>window._bigBanner.slice());
    C.ok(canSend&&sent>0&&!bb1.length,S.tag+' sending miners shows no big centred text',{canSend,sent,banner:bb1,note});
    /* the Marches window (ASK 4 look) + Retreat */
    await pg.evaluate(()=>openMarchInfo()); await H.wait(1500);
    const sMarch=await shot(pg,S.tag+' Marches window');
    const rt=await pg.evaluate(()=>{ const b=document.querySelector('.gmodal-ov [data-retreat]'); if(!b) return false; b.click(); return true; });
    const n2=rt?await said():null, sRet=await shot(pg,S.tag+' right after Retreat');
    C.ok(noteOk(n2),S.tag+' Retreat shows the small note at the top, fully on screen ("'+(n2&&n2.note)+'")',{...n2,shot:sRet}); await H.wait(3000);
    const bb2=await pg.evaluate(()=>window._bigBanner.slice());
    C.ok(rt&&!bb2.length,S.tag+' retreating the miners shows no big centred text',{retreat:rt,banner:bb2,shot:sMarch});
    /* ASK 8: Group Attack (when the server has rallies on) lands on top */
    const ga=await pg.evaluate(async()=>{ openMarchInfo(); await new Promise(r=>setTimeout(r,1500)); const b=[...document.querySelectorAll('.gmodal-ov button')].find(x=>x.textContent===ewT('rally.tab')); if(!b) return {button:false,rally:typeof rallyEnabled==='function'&&rallyEnabled()};
      b.click(); await new Promise(r=>setTimeout(r,800)); const lob=document.getElementById('rallyLobby'); if(!lob) return {button:true,lobby:false};
      const sec=lob.querySelector('section')||lob, r=sec.getBoundingClientRect(), hit=document.elementFromPoint(r.left+r.width/2,r.top+Math.min(40,r.height/2));
      return {button:true,lobby:true,onTop:!!hit&&lob.contains(hit),hit:hit&&(hit.id||hit.className||hit.tagName)}; });
    C.ok(ga.button,S.tag+' setup: Marches has the Group Attack button',ga);
    if(ga.button){ const sGa=await shot(pg,S.tag+' Group Attack from Marches'); C.ok(ga.lobby&&ga.onTop,S.tag+' Group Attack from the Marches window opens on top',{...ga,shot:sGa}); }
    else console.log('  INFO   '+S.tag+' Group Attack button not shown (rallies off on this server): '+JSON.stringify(ga));
    await pg.evaluate(()=>{ document.getElementById('rallyLobby')?.remove(); document.querySelectorAll('.gmodal-ov').forEach(e=>e.remove()); });
    /* PANEL STACK: a lower window opened from a tap lands over the open one */
    const st=await pg.evaluate(async()=>{ const a=modalShell(); const ov=document.createElement('div'); ov.id='stackProbe'; ov.style.cssText='position:fixed;inset:0;z-index:11000;background:#0008';
      document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})); document.body.appendChild(ov); await new Promise(r=>setTimeout(r,50));
      const hit=document.elementFromPoint(innerWidth/2,innerHeight/2), z=ov.style.zIndex; ov.remove(); a.close(); return {onTop:hit===ov,z}; });
    C.ok(st.onTop,S.tag+' a window (z 11000) opened from a tap while a 12000 window is open lands on top (z '+st.z+')',st);
    /* ASK 7: the gathering clock over the mine name, red, at the three closest zooms */
    for(const step of [0,1,2]){
      const r=await pg.evaluate(async([id,step])=>{ const n=worldMines().find(x=>x.id===id); const zone=document.getElementById('wzone');
        worldZoomTo(worldZoomBounds(zone).max-step*WM_ZOOM_STEP); await new Promise(r=>setTimeout(r,300));
        zone.scrollLeft=WORLD_W*worldZoom*n.x/100-zone.clientWidth/2; wzSetTop(zone,n.y/100*WORLD_H-zone.clientHeight/2/worldZoom); zone.dispatchEvent(new Event('scroll')); await new Promise(r=>setTimeout(r,900));
        const inner=document.getElementById('wzoneInner'), now=Date.now();
        G.marches=(G.marches||[]).filter(x=>x.id!=='mnT1536'); G.marches.push({id:'mnT1536',dir:'out',ctype:'mine',mineId:n.id,res:n.res,mineLevel:n.level,tName:'x',fx:n.x,fy:n.y,heroes:[],depart:now-60000,reachAt:now-30000,arrive:now+5460000,home:now+5490000,out:30000,resolved:false});
        mineClaimedSet().push(n.id); paintWorldMineField(inner); drawMarches(); await new Promise(r=>setTimeout(r,400));
        const el=inner.querySelector('.wnode.mine[data-mine-id="'+id+'"]'), t=el&&el.querySelector('.wlab>.marchTimer'), nm=el&&el.querySelector('.wlab .nl'), spr=el&&el.querySelector('.wm-mine-spr');
        const all=[...document.querySelectorAll('.marchTimer.mining')];
        const R=e=>e?SL.R(e):null; return {zoom:worldZoom,timer:t?SL.txt(t):null,color:t?getComputedStyle(t).color:null,t:R(t),name:R(nm),art:R(spr),count:all.length,inView:!!t&&SL.inView(t)}; },[m.id,step]);
      const sT=await shot(pg,S.tag+' mining countdown zoom step '+step);
      const ok=r.t&&r.name&&r.art&&/^\d+(:\d\d)+$/.test(r.timer||'')&&r.t.b<=r.name.y+1&&r.t.y>=r.art.b-1&&Math.abs((r.t.x+r.t.w/2)-(r.name.x+r.name.w/2))<=2&&/rgb\(255, 59, 59\)/.test(r.color||'')&&r.count===1;
      C.ok(ok,S.tag+' zoom step '+step+': the mining countdown "'+r.timer+'" sits just above the mine name, under the art, centred, red, once',{...r,shot:sT});
    }
    await pg.evaluate(()=>{ G.marches=(G.marches||[]).filter(x=>x.id!=='mnT1536'); });
    C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
  } finally { try{ await pg._ctx.close(); }catch(_){} await s.stop(); }
}

(async()=>{
  try{ for(const S of SIZES){ if(ONLY&&!ONLY.test(S.tag)) continue; try{ await sizeRun(S); }catch(e){ C.ok(false,S.tag+' ran to the end',String(e&&e.stack||e).slice(0,600)); } } }
  finally{ await H.closeBrowser(); }
  C.done();
})();
