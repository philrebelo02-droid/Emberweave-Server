'use strict';
/* v1563 (Phil 17 Dec 2026: "The defense, cauldron, city wall also bugs when you tab between them. Make sure its solid" / "They jump in size" /
   "Also edit button keeps bouncing around in defense"). The City Wall screen (#wall: Defense · Cauldron · City Wall tabs) in a real browser on
   this checkout's server (temp DB), switching tabs in every order, fast and slow, many times, at Phil's phone 857x396, pop-out 960x540,
   desktop 1280x720 and full screen 1920x1080, with three account states (wall damaged + full cauldron + hurt heroes / wall full + empty
   cauldron + nobody hurt / wall repairing on the free-repair clock) and a locked account.
   A recorder samples EVERY painted frame (after requestAnimationFrame, i.e. what the player saw) and the checks run on every frame:
   - the highlighted tab = the tab's content (no stacked / leftover panels of the old tab, no blank frame)
   - the box (#wallBody) never moves or changes size; the gold frame of the panels is ONE identical rect on all three tabs
   - the Defense Edit buttons sit in one fixed spot (every frame, every refresh, every switch)
   - the Cauldron reads the server at most once per open (no reads piling up), an old read never draws over another tab
   - timers keep running (brew countdown, free-repair clock), buttons work, no console / page errors.
   Every measured rect is printed (DTDATA lines) and screenshots come back as SHOT64 lines.
   DEF_SIZES / DEF_STATES (regex) pick a subset when debugging. */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_defense_tabs_1563.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
const SIZES=[{w:857,h:396,touch:true,tag:'Phil phone 857x396'},{w:891,h:411,touch:true,dpr:2.625,tag:'Phil phone 2340x1080 (891x411 css)'},H.SIZES.popout,H.SIZES.desktop,H.SIZES.full];
const ONLY_SIZE=process.env.DEF_SIZES?new RegExp(process.env.DEF_SIZES):null, ONLY_STATE=process.env.DEF_STATES?new RegExp(process.env.DEF_STATES):null;
const LAYOUT_PROOF=process.argv.includes('--layout-proof');
const TABS=['wall','cauldron','dur'], WALL_LV=20;
const PERMS=[['wall','cauldron','dur'],['wall','dur','cauldron'],['cauldron','wall','dur'],['cauldron','dur','wall'],['dur','wall','cauldron'],['dur','cauldron','wall']];
const KIND={wall:'wlDefense',cauldron:'whPanel',dur:'wdPanel'};
const now=Date.now();
const STATES=[
  {name:'damaged',lines:true,seed:u=>{ u.led.gems=50000; u.wallDur={pct:62,t:now};
    u.witch={level:20,brew:4000,tickAt:now,hp:{vael:2500,aureth:4000,sylthaine:6000,vireo:1000,brannus:7000},spent:[],surgeUntil:0,shopDay:'',shopUses:{first:0,second:0}}; }},
  {name:'full-empty',lines:false,seed:u=>{ u.led.gems=50000; u.wallDur={pct:100,t:now};
    u.witch={level:1,brew:0,tickAt:now,hp:{},spent:[],surgeUntil:0,shopDay:'',shopUses:{first:0,second:0}}; }},
  {name:'repairing',lines:true,seed:u=>{ const seededAt=Date.now(); u.led.gems=50000; u.wallDur={pct:31,t:seededAt}; u.wallFreeAt=seededAt+60*60000;
    u.witch={level:8,brew:900,tickAt:seededAt,hp:{vael:5000},spent:[],surgeUntil:0,shopDay:'',shopUses:{first:0,second:0}}; }},
  {name:'locked',locked:true,seed:u=>{ u.led.px=0; }},
];

/* page side: a recorder of every painted frame + a counter of Cauldron reads */
const REC=()=>{ if(window.__DT) return true;
  const D=window.__DT={frames:[],reads:0,inflight:0,maxInflight:0,on:true,fits:0};
  if(typeof hutFit==='function'){ const f0=hutFit; window.hutFit=function(){ D.fits++; return f0.apply(this,arguments); }; }   /* how often the box is re-fitted */
  const of=window.fetch; window.fetch=function(u,...a){ const s=String(u&&u.url||u); const w=/\/api\/witch\/state/.test(s);
    if(w){ D.reads++; D.inflight++; D.maxInflight=Math.max(D.maxInflight,D.inflight); } const p=of.call(this,u,...a); if(w) p.then(()=>D.inflight--,()=>D.inflight--); return p; };
  const R=e=>{ const r=e.getBoundingClientRect(); return [Math.round(r.left*10)/10,Math.round(r.top*10)/10,Math.round(r.width*10)/10,Math.round(r.height*10)/10]; };
  const snap=()=>{ const wall=document.getElementById('wall'), body=document.getElementById('wallBody'); if(!wall||!body||!wall.classList.contains('active')) return null;
    const hl=[...body.querySelectorAll('[data-wall-tab]:not(.secondary)')].map(b=>b.dataset.wallTab);
    const kinds={}; for(const k of ['wlDefense','wlRegion','whPanel','wdPanel']) kinds[k]=body.querySelectorAll(':scope>.'+k).length;
    const panels=[...body.children].filter(e=>!e.hasAttribute('data-hut-tabs')&&e.getBoundingClientRect().height>0);
    const rs=panels.map(p=>p.getBoundingClientRect());
    const frame=getComputedStyle(body,'::before'), bounds=body.getBoundingClientRect();
    const sx=bounds.width/body.offsetWidth, sy=bounds.height/body.offsetHeight;
    const hasFrame=frame.content!=='none'&&frame.borderImageSource!=='none';
    const span=hasFrame?[
      bounds.left+parseFloat(frame.left)*sx,bounds.top+parseFloat(frame.top)*sy,
      bounds.right-parseFloat(frame.right)*sx,bounds.bottom-parseFloat(frame.bottom)*sy
    ].map(n=>Math.round(n*10)/10):rs.length?[Math.round(Math.min(...rs.map(r=>r.left))*10)/10,Math.round(Math.min(...rs.map(r=>r.top))*10)/10,Math.round(Math.max(...rs.map(r=>r.right))*10)/10,Math.round(Math.max(...rs.map(r=>r.bottom))*10)/10]:null;
    const tabsRow=body.querySelector(':scope>[data-hut-tabs]');
    return {tab:WALL_TAB,view:wall.dataset.hutView,hl,kinds,n:panels.length,body:R(body),span,panels:panels.map(p=>(p.className||'').replace('panel ','')+':'+R(p).join(',')),
      edits:[...body.querySelectorAll('.wlDefense [data-wc]')].map(R),tabs:tabsRow?R(tabsRow):null,z:body.dataset.hutZ||null,
      chrome:[wall.querySelector(':scope>.backbtn'),wall.querySelector(':scope>[data-nav="world"]'),wall.querySelector('h1'),document.getElementById('wallSub')].map(e=>e?R(e).join(','):'-').join(' | ')+' | sub '+((document.getElementById('wallSub')||{}).textContent||'').trim().slice(0,30)+' | bg '+(getComputedStyle(wall).backgroundImage.match(/[\w-]+\.webp/g)||[]).join('+')+'/'+(getComputedStyle(document.body,'::before').backgroundImage.match(/[\w-]+\.webp/g)||[]).join('+'),
      scroll:[body.scrollTop,body.scrollLeft],sig:panels.map(p=>p.className).join('|')+':'+body.getElementsByTagName('*').length,fits:D.fits,guide:!!document.querySelector('#ftutBar:not(.ftut-hold) .ftut-box'),title:(document.querySelector('#wall h1')||{}).textContent||''}; };
  D.snap=snap;
  /* sample what is PAINTED: a ResizeObserver callback runs after every rAF callback of the frame (the page's own re-fit included) and after
     layout, right before paint. A 1-px probe changes width every frame so the observer fires once per frame. (A task posted from rAF can run
     after a later tap's redraw and before that redraw's re-fit - a state never painted.) */
  const probe=document.createElement('div'); probe.style.cssText='position:fixed;left:0;top:0;height:1px;width:1px;pointer-events:none;opacity:0;z-index:-1'; document.body.appendChild(probe);
  let alt=false; new ResizeObserver(()=>{ if(!D.on) return; const s=snap(); if(s){ s.t=Math.round(performance.now()); D.frames.push(s); if(D.frames.length>30000) D.frames.splice(0,5000); } }).observe(probe);
  const loop=()=>{ alt=!alt; probe.style.width=(alt?2:1)+'px'; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  return true; };

const sameR=(a,b,tol)=>!!a&&!!b&&a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<=(tol==null?1:tol));
const sameList=(a,b,tol)=>!!a&&!!b&&a.length===b.length&&a.every((r,i)=>sameR(r,b[i],tol));

/* the frame-by-frame checks over a stretch of recorded frames */
function frameIssues(frames,ref){ const out=[]; let prev=null;
  for(const f of frames){ const why=[];
    /* the content's size (zoom) is set once per tab: it never changes while the same tab and the same content show (Phil's video: the City
       Wall / Defense content drew big for a moment, then shrank) */
    if(prev&&prev.tab===f.tab&&prev.sig===f.sig&&prev.z!==f.z) why.push('content size jumped (zoom '+prev.z+' -> '+f.z+') on the same tab');
    if(f.hl.length!==1) why.push('highlighted tabs '+JSON.stringify(f.hl));
    else if(f.hl[0]!==f.tab) why.push('highlight '+f.hl[0]+' but WALL_TAB '+f.tab);
    if(f.view!==f.tab) why.push('screen view '+f.view+' but tab '+f.tab);
    const want=KIND[f.tab]; for(const k of ['wlDefense','whPanel','wdPanel']) if(k!==want&&f.kinds[k]) why.push('leftover '+k+' on the '+f.tab+' tab');
    if(f.kinds[want]>1) why.push(f.kinds[want]+' '+want+' stacked');
    if(f.tab!=='wall'&&f.kinds.wlRegion) why.push('leftover wlRegion');
    if(!f.n) why.push('blank (no panel)');
    if(ref.title!=null&&f.title!==ref.title) why.push('screen title "'+f.title+'" vs "'+ref.title+'"');
    if(ref.chrome!=null&&f.chrome!==ref.chrome) why.push('screen around the box changed: '+f.chrome+' vs '+ref.chrome);
    if(ref.body&&!sameR(f.body,ref.body)) why.push('box moved/resized '+f.body+' vs '+ref.body);
    if(ref.tabs&&f.tabs&&!sameR(f.tabs,ref.tabs)) why.push('tab row moved '+f.tabs+' vs '+ref.tabs);
    if(ref.frame&&f.span&&!sameR(f.span,ref.frame,1.5)) why.push('gold frame '+f.span+' vs '+ref.frame);
    if(f.tab==='wall'&&ref.edits&&f.edits.length&&!sameList(f.edits,ref.edits,1)) why.push('Edit buttons at '+JSON.stringify(f.edits)+' vs '+JSON.stringify(ref.edits));
    if(why.length) out.push({t:f.t,tab:f.tab,why}); prev=f; }
  return out; }

const press=(pg,S,tab)=>S.touch?pg.tap('#wallBody [data-wall-tab="'+tab+'"]',{timeout:10000}):pg.click('#wallBody [data-wall-tab="'+tab+'"]',{timeout:10000});
/* in-page fast taps: a real click on the CURRENT tab button (the row is redrawn on every switch), gap ms between taps */
const fastSeq=(pg,seq,gap)=>pg.evaluate(async([seq,gap])=>{ for(const k of seq){ const b=document.querySelector('#wallBody [data-wall-tab="'+k+'"]'); if(b) b.click(); if(gap) await new Promise(r=>setTimeout(r,gap)); } },[seq,gap]);
async function settle(pg){ await pg.waitForFunction(()=>window.__DT&&window.__DT.inflight===0,null,{timeout:20000}).catch(()=>{}); await H.wait(900); }
const mark=pg=>pg.evaluate(()=>window.__DT.frames.length);
const framesFrom=(pg,i)=>pg.evaluate(i=>window.__DT.frames.slice(i),i);
const snapNow=pg=>pg.evaluate(()=>window.__DT.snap());

async function stateRun(s,S,ST){
  const pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr});
  const tag=S.tag+' ['+ST.name+']';
  try{
    await H.openBuilding(pg,'wall',S.touch);
    /* a locked account: the town City Wall plate is a locked plate (live since before v1563) - it keeps the player in town, so there is no
       City Wall screen to switch tabs on. Checked as that, not waited on for 30 s. */
    if(ST.locked){ await H.wait(1500); const scr=await pg.evaluate(()=>[...document.querySelectorAll('.screen.active')].map(e=>e.id));
      if(!scr.includes('wall')){ C.ok(scr.includes('home'),tag+' a locked City Wall plate keeps the player in town (it opens at level '+WALL_LV+')',scr); await shot(pg,tag+' locked plate'); C.ok(pg._errs.length===0,tag+' no page errors',pg._errs.slice(0,3)); return; } }
    await pg.waitForFunction(()=>document.getElementById('wall').classList.contains('active'),null,{timeout:30000});
    await pg.evaluate(REC);
    if(ST.locked){ await H.wait(800); const f=await snapNow(pg);
      C.ok(f&&f.hl.length===0&&f.n===1,tag+' a locked account sees the locked note only (no tabs)',f);
      await shot(pg,tag+' locked'); C.ok(pg._errs.length===0,tag+' no page errors',pg._errs.slice(0,3)); return; }
    await pg.waitForFunction(()=>document.querySelector('#wallBody [data-wall-tab]'),null,{timeout:30000});
    if(ST.lines) await pg.evaluate(()=>{ G.wall2=['calypsa','dandra','grosk']; G.wall3=['umbris','lumi']; renderWall(); });
    else await pg.evaluate(()=>{ G.wall2=[]; G.wall3=[]; renderWall(); });
    await H.wait(1500);
    /* 1. the reference: each tab opened slowly (tap, settle), measured */
    const ref={}, settled={};
    for(const tab of TABS){ await press(pg,S,tab); await settle(pg); await H.clean(pg); settled[tab]=await snapNow(pg);
      if(ST.name==='damaged'||S.w===857){
        const capture=await shot(pg,tag+' '+tab+' settled',LAYOUT_PROOF&&S.dpr?{scale:'device',quality:85}:undefined);
        if(LAYOUT_PROOF) C.ok(!!capture,tag+' '+tab+' screenshot saved',capture);
      } }
    console.log('DTDATA '+JSON.stringify({size:S.tag,state:ST.name,settled:Object.fromEntries(TABS.map(t=>[t,{body:settled[t].body,frame:settled[t].span,tabs:settled[t].tabs,panels:settled[t].panels,edits:settled[t].edits,z:settled[t].z}]))}));
    ref.body=settled.wall.body; ref.tabs=settled.wall.tabs; ref.edits=settled.wall.edits; ref.title=settled.wall.title; ref.chrome=settled.wall.chrome;
    C.ok(TABS.every(t=>settled[t].title===ref.title&&settled[t].chrome===ref.chrome),tag+' opened from the City Wall: the title, sub line, backdrop and Base / World buttons stay the same on all three tabs',TABS.map(t=>t+': '+settled[t].title+' | '+settled[t].chrome).join(' || '));
    C.ok(TABS.every(t=>sameR(settled[t].body,ref.body)),tag+' the box (#wallBody) is one rect on all three tabs',TABS.map(t=>t+' '+settled[t].body).join(' | '));
    const sameFrame=TABS.every(t=>sameR(settled[t].span,settled.wall.span,1.5));
    C.ok(sameFrame,tag+' the gold frame is ONE identical rect on Defense / Cauldron / City Wall (Phil: "They jump in size")',TABS.map(t=>t+' '+settled[t].span).join(' | '));
    ref.frame=settled.wall.span;
    if(LAYOUT_PROOF){
      const paintedFrames=[];
      for(const tab of TABS){
        await press(pg,S,tab); await settle(pg);
        const metrics=await pg.evaluate(()=>{
          const body=document.getElementById('wallBody'), tabs=body.querySelector('[data-hut-tabs]');
          const frame=getComputedStyle(body,'::before');
          const bounds=body.getBoundingClientRect(), scale=bounds.width/body.offsetWidth;
          const rect=[bounds.left+parseFloat(frame.left)*scale,bounds.top+parseFloat(frame.top)*scale,
            bounds.right-parseFloat(frame.right)*scale,bounds.bottom-parseFloat(frame.bottom)*scale];
          const editButtons=[...body.querySelectorAll('.wlDefense [data-wc]')];
          const editsReachable=editButtons.every(button=>{
            const b=button.getBoundingClientRect();
            return button.contains(document.elementFromPoint((b.left+b.right)/2,(b.top+b.bottom)/2));
          });
          return {rect,tabsBottom:tabs.getBoundingClientRect().bottom,
            footGap:body.offsetParent.clientHeight-body.offsetTop-body.clientHeight,
            overflow:[body.scrollWidth-body.clientWidth,body.scrollHeight-body.clientHeight],
            decorated:frame.content!=='none'&&frame.borderImageSource!=='none',editsReachable,
            browserSize:[innerWidth,innerHeight,devicePixelRatio]};
        });
        paintedFrames.push(metrics.rect);
        C.ok(metrics.decorated&&metrics.rect[1]>=metrics.tabsBottom-.5&&metrics.footGap>=0&&metrics.footGap<=9
          &&metrics.overflow.every(n=>n<=1)&&metrics.editsReachable,
          tag+' '+tab+' shows the carved frame, fits below the tabs and keeps Edit reachable',metrics);
      }
      C.ok(paintedFrames.every(rect=>sameR(rect,paintedFrames[0])),tag+' the painted frame has one set of edges',paintedFrames);
      const i=await mark(pg);
      for(const seq of PERMS) await fastSeq(pg,seq,120);
      await settle(pg);
      const issues=frameIssues(await framesFrom(pg,i),ref);
      C.ok(!issues.length,tag+' switches keep the shared frame and Edit buttons steady',issues.slice(0,4));
      C.ok(pg._errs.length===0,tag+' no page errors',pg._errs.slice(0,3));
      return;
    }
    /* 2. every order, slow (real taps, 1.2 s) and fast (in-page taps 0 / 60 / 150 ms apart), many times */
    let i0=await mark(pg); const slowSeen=[];
    for(const p of PERMS){ for(const tab of p){ await press(pg,S,tab); await H.wait(1200); const f=await snapNow(pg); slowSeen.push(f); } }
    let fr=await framesFrom(pg,i0); let bad=frameIssues(fr,ref);
    C.ok(!bad.length,tag+' slow taps, all 6 orders: every painted frame right ('+fr.length+' frames)',bad.slice(0,6));
    for(const gap of [0,60,150]){ i0=await mark(pg);
      for(let rep=0;rep<3;rep++) for(const p of PERMS) await fastSeq(pg,p,gap);
      const last=PERMS[PERMS.length-1][2]; await settle(pg);
      const f=await snapNow(pg); fr=await framesFrom(pg,i0); bad=frameIssues(fr,ref);
      C.ok(f.tab===last&&f.hl[0]===last&&f.kinds[KIND[last]]===1,tag+' fast taps '+gap+' ms apart (54 switches): ends on the last tab tapped with only its panel',{tab:f.tab,hl:f.hl,kinds:f.kinds});
      C.ok(!bad.length,tag+' fast taps '+gap+' ms apart: every painted frame right ('+fr.length+' frames)',bad.slice(0,6));
    }
    /* 3. random taps (seeded), then the screen settles back to the reference rects */
    { let x=7; const rnd=()=>{ x=(x*48271)%2147483647; return x/2147483647; }; const seq=[]; for(let k=0;k<40;k++) seq.push(TABS[Math.floor(rnd()*3)]);
      i0=await mark(pg); await fastSeq(pg,seq,40); await settle(pg); fr=await framesFrom(pg,i0); bad=frameIssues(fr,ref);
      C.ok(!bad.length,tag+' 40 random taps 40 ms apart: every painted frame right',bad.slice(0,6)); }
    /* 4. the Cauldron does not pile up reads: one read per open */
    { const r0=await pg.evaluate(()=>({reads:__DT.reads,max:__DT.maxInflight})); await press(pg,S,'cauldron'); await settle(pg); const r1=await pg.evaluate(()=>({reads:__DT.reads,max:__DT.maxInflight}));
      C.ok(r1.reads-r0.reads<=1&&r1.max<=2,tag+' one Cauldron open = at most one server read (none within 5 s of the last), never a pile of reads in flight',{before:r0,after:r1}); }
    /* 5. a slow server: the Cauldron read lands AFTER the player left the tab - it must not draw over Defense / City Wall */
    await pg.route('**/api/witch/state',async r=>{ await new Promise(z=>setTimeout(z,1500)); await r.continue().catch(()=>{}); });
    for(const away of ['wall','dur']){ await press(pg,S,away); await H.wait(300); await pg.evaluate(()=>{ try{ iwcPut('hut',null); }catch(e){} });
      i0=await mark(pg); await fastSeq(pg,['cauldron',away],120); await H.wait(2400); fr=await framesFrom(pg,i0); bad=frameIssues(fr,ref);
      const f=await snapNow(pg);
      C.ok(!bad.length&&f.tab===away&&!f.kinds.whPanel,tag+' a late Cauldron reply (1.5 s) after leaving for '+away+' draws nothing over it',{bad:bad.slice(0,4),now:{tab:f.tab,kinds:f.kinds}}); }
    /* the Cauldron opened on a slow server with nothing kept: the frame is the same while it loads */
    { await press(pg,S,'wall'); await H.wait(400); await pg.evaluate(()=>{ try{ iwcPut('hut',null); }catch(e){} }); i0=await mark(pg); await press(pg,S,'cauldron'); await H.wait(500);
      const shLoad=await shot(pg,tag+' cauldron loading (slow server)'); await settle(pg); fr=await framesFrom(pg,i0); bad=frameIssues(fr,ref);
      C.ok(!bad.length,tag+' Cauldron loading on a slow server: same frame, no blank, no jump while it loads',{bad:bad.slice(0,4),shot:shLoad}); }
    await pg.unroute('**/api/witch/state');
    /* 6. Defense: the Edit buttons never move - over 15 redraws, a ledger sync and 3 s of timers */
    { await press(pg,S,'wall'); await settle(pg); i0=await mark(pg);
      for(let k=0;k<15;k++){ await pg.evaluate(()=>renderWall()); await H.wait(150); }
      await pg.evaluate(async()=>{ try{ await ledgerSync(); }catch(e){} }); await H.wait(3000);
      fr=await framesFrom(pg,i0); const ed=fr.filter(f=>f.tab==='wall').map(f=>JSON.stringify(f.edits)); const uniq=[...new Set(ed)];
      C.ok(uniq.length===1&&uniq[0]===JSON.stringify(ref.edits),tag+' Defense Edit buttons in ONE spot over 15 redraws + a sync + 3 s ('+ed.length+' frames, '+uniq.length+' distinct)',uniq.slice(0,4));
      const btn=await pg.evaluate(()=>{ const b=document.querySelector('#wallBody .wlDefense [data-wc]'); if(!b) return null; const r=b.getBoundingClientRect(), t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return {front:!!t&&(b===t||b.contains(t))}; });
      C.ok(btn&&btn.front,tag+' the Edit button is tappable where it is drawn',btn);
      /* buttons work: Edit opens the team screen for that line, Back returns to Defense with the same rects */
      await pg.evaluate(()=>document.querySelector('#wallBody .wlDefense [data-wc]').click()); await H.wait(900);
      const inMenu=await pg.evaluate(()=>state); await pg.evaluate(()=>{ try{ show('wall'); }catch(e){} }); await settle(pg);
      const back=await snapNow(pg);
      C.ok(inMenu==='menu'&&back.tab==='wall'&&sameList(back.edits,ref.edits,1)&&sameR(back.span,ref.frame,1.5),tag+' Edit opens the team screen; back on Defense the frame and Edit buttons are where they were',{inMenu,edits:back.edits,frame:back.span}); }
    /* 7. timers keep running across switches */
    { const full=()=>pg.waitForFunction(()=>!!document.querySelector('#wallBody .whFull'),null,{timeout:15000}).catch(()=>{});
      await press(pg,S,'cauldron'); await settle(pg); await full(); const a=await pg.evaluate(()=>(document.querySelector('#wallBody .whFull')||{}).textContent||'');
      await press(pg,S,'dur'); await H.wait(600); await press(pg,S,'cauldron'); await settle(pg); await full(); await H.wait(2200);
      const b=await pg.evaluate(()=>(document.querySelector('#wallBody .whFull')||{}).textContent||'');
      if(ST.name==='full-empty'||ST.name==='damaged'||ST.name==='repairing') C.ok(a!==''&&b!==''&&(a!==b||/full/i.test(a)),tag+' the brew countdown keeps running after switching away and back',{a,b});
      if(ST.name==='repairing'){ await press(pg,S,'dur'); await H.wait(600); const c1=await pg.evaluate(()=>(document.getElementById('wdFreeWait')||{}).textContent||''); await press(pg,S,'wall'); await H.wait(500); await press(pg,S,'dur'); await H.wait(2300);
        const c2=await pg.evaluate(()=>(document.getElementById('wdFreeWait')||{}).textContent||'');
        C.ok(c1&&c2&&c1!==c2,tag+' the free-repair clock keeps running after switching away and back',{c1,c2}); } }
    /* 7b. idle on each tab: nothing re-fits the box over and over (each re-fit re-placed the Edit buttons) */
    for(const tab of TABS){ await press(pg,S,tab); await settle(pg); const a=await pg.evaluate(()=>__DT.fits); i0=await mark(pg); await H.wait(4000); const b=await pg.evaluate(()=>__DT.fits);
      fr=await framesFrom(pg,i0); bad=frameIssues(fr,ref);
      const zs=[...new Set(fr.map(f=>f.z))], es=[...new Set(fr.filter(f=>f.tab==='wall').map(f=>JSON.stringify(f.edits)))];
      C.ok(!bad.length&&zs.length<=1&&es.length<=1,tag+' idle 4 s on '+tab+': nothing moves or resizes ('+(b-a)+' re-fits, e.g. the brew clock; zoom '+zs.join('/')+')',{fits:b-a,zs,edits:es.length,bad:bad.slice(0,4)}); }
    /* 7c. Phil's video: the Vael guide strip open at the bottom while switching. The box sits above it - still ONE rect on all three tabs,
       and switching / idling never moves the Edit buttons or the frame */
    { const g=await pg.evaluate(async()=>{ try{ ftutEnd(false); }catch(e){} G.ftutOff=false; G.ftutSeen=Object.assign({},G.ftutSeen||{}); delete G.ftutSeen.wall; delete G.ftutSeen.hut; FTUT.retryN=0; ftutCheck('wall');
        for(let i=0;i<40&&!document.querySelector('#ftutBar .ftut-box');i++) await new Promise(r=>setTimeout(r,150)); return !!document.querySelector('#ftutBar .ftut-box'); });
      if(!g) C.look(tag+' the guide strip did not open - the guide pass is skipped');
      else { await H.wait(1500); const gs={};
        for(const tab of TABS){ await press(pg,S,tab); await settle(pg); gs[tab]=await snapNow(pg); if(S.w===857||/2340/.test(S.tag)) await shot(pg,tag+' '+tab+' with the guide strip'); }
        console.log('DTDATA '+JSON.stringify({size:S.tag,state:ST.name,guide:true,settled:Object.fromEntries(TABS.map(t=>[t,{body:gs[t].body,frame:gs[t].span,edits:gs[t].edits,z:gs[t].z,guide:gs[t].guide}]))}));
        const gref={body:gs.wall.body,tabs:gs.wall.tabs,edits:gs.wall.edits,frame:gs.wall.span,title:ref.title,chrome:ref.chrome};
        C.ok(TABS.every(t=>sameR(gs[t].body,gref.body)&&sameR(gs[t].span,gref.frame,1.5)),tag+' guide strip open: ONE box + gold frame on all three tabs',TABS.map(t=>t+' '+gs[t].span).join(' | '));
        i0=await mark(pg); for(const p of PERMS) for(const tab of p){ await press(pg,S,tab); await H.wait(700); }
        await press(pg,S,'wall'); await settle(pg); const a=await pg.evaluate(()=>__DT.fits); await H.wait(4000); const b=await pg.evaluate(()=>__DT.fits);
        fr=await framesFrom(pg,i0); bad=frameIssues(fr.filter(f=>f.guide),gref);
        C.ok(!bad.length,tag+' guide strip open: all 6 orders + 4 s idle on Defense, every painted frame right ('+fr.length+' frames, '+(b-a)+' idle re-fits)',bad.slice(0,6));
        await pg.evaluate(()=>{ try{ ftutEnd(false); }catch(e){} G.ftutOff=true; }); await H.wait(600); } }
    /* 7d. opened from the Witches Hut building (lands on the Cauldron tab): the Hut's own title + backdrop, steady on all three tabs, same box + frame */
    { await H.openBuilding(pg,'cauldron',S.touch); await pg.waitForFunction(()=>document.getElementById('wall').classList.contains('active')&&WALL_TAB==='cauldron',null,{timeout:20000}).catch(()=>{}); await settle(pg);
      const hs={}; for(const tab of ['cauldron','wall','dur','cauldron']){ await press(pg,S,tab); await settle(pg); hs[tab]=await snapNow(pg); }
      const hut=hs.cauldron; i0=await mark(pg); for(const p of PERMS) await fastSeq(pg,p,60); await press(pg,S,'cauldron'); await settle(pg);
      fr=await framesFrom(pg,i0); bad=frameIssues(fr,Object.assign({},ref,{title:hut.title,chrome:hut.chrome}));
      C.ok(/witch/i.test(hut.title)&&TABS.every(t=>hs[t].title===hut.title&&hs[t].chrome===hut.chrome)&&!bad.length,tag+' opened from the Witches Hut: its title + backdrop stay on all three tabs, the box + frame match the City Wall\'s, every frame right',{title:TABS.map(t=>hs[t].title+' | '+hs[t].chrome),bad:bad.slice(0,4)});
      if(S.w===857||/2340/.test(S.tag)) await shot(pg,tag+' opened from the Witches Hut, cauldron tab after switching');
      await H.openBuilding(pg,'wall',S.touch); await settle(pg); }
    /* 8. one last settled pass: the same rects as the reference; no scroll left in the box */
    for(const tab of TABS){ await press(pg,S,tab); await settle(pg); const f=await snapNow(pg);
      C.ok(sameR(f.body,ref.body)&&sameR(f.span,ref.frame,1.5)&&f.scroll[0]===0&&f.scroll[1]===0,tag+' after all the switching, '+tab+' sits in the same box + frame, scrolled to the top',{body:f.body,frame:f.span,scroll:f.scroll});
      if(ST.name==='damaged') await shot(pg,tag+' '+tab+' after switching'); }
    C.ok(pg._errs.length===0,tag+' no page errors',pg._errs.slice(0,3));
  } finally { try{ await pg._ctx.close(); }catch(_){} }
}

(async()=>{
  try{
    for(const ST of STATES){ if(LAYOUT_PROOF&&ST.name!=='damaged') continue;
      if(ONLY_STATE&&!ONLY_STATE.test(ST.name)) continue;
      const {file}=H.seedDB(HEROES,u=>{ u.wall=['vael','aureth','sylthaine','vireo','brannus']; ST.seed(u); });
      const s=await H.server(file);
      try{
        for(const S of SIZES){ if(ONLY_SIZE&&!ONLY_SIZE.test(S.tag)) continue;
          if(ST.name!=='damaged'&&!/857|1280/.test(S.tag)) continue;   /* the other states: Phil's phone + desktop */
          if(ST.locked&&!/857/.test(S.tag)) continue;
          try{ await stateRun(s,S,ST); }catch(e){ C.ok(false,S.tag+' ['+ST.name+'] ran to the end',String(e&&e.stack||e).slice(0,600)); } }
      } finally{ await s.stop(); }
    }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); }
  finally{ await H.closeBrowser(); }
  C.done();
})();
