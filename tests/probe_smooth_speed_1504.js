'use strict';
/* v1504 smoothness scan (Phil 7 Dec 2026: "i want this game not to just be as smooth as [the reference game], but even more smooth").
   A MEASUREMENT, not a pass/fail gate: in a real browser on this checkout's server, at phone and desktop sizes, it times
   - the cold load (page open -> home screen usable),
   - every building / main screen, opened the way a player does (town plate tap, else the screen call), FIRST open and AGAIN:
       input = tap -> first frame painted after it, settle = tap -> the screen stops changing (no DOM change and no long task for 400 ms),
       long = total and worst main-thread long tasks (>50 ms, taps are blocked while one runs) between the tap and settle,
   - a campaign battle start (stage Battle -> team screen -> Start -> first frame of the fight).
   Prints one "SPEED ..." line per measurement and a sorted summary. Software rendering (cluster) is slower than a phone GPU, so
   read the numbers RELATIVE to each other: the slow ones are the ones to fix. Exit 0 unless the rig itself breaks. */
const H=require('./helpers/screens-lockdown.js');
const TEST='probe_smooth_speed_1504.js', C=H.checker(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const PLATES=['campaign','dungeon','arena','well','forge','tech','wishing','market','shadymarket','cauldron','rankings','guild','skyisland','wall','watchtower','temple'];
const SCREENS=['heroesPanel','quest','mail','account','settings','world','glossary'];
const SIZES=[H.SIZES.phone,H.SIZES.desktop];
/* EW_PART=k/N: this run measures every N-th screen (k-th share) so N hosts run at once; part 1 also times the battle start */
const PART=(/^(\d+)\/(\d+)$/.exec(process.env.EW_PART||'')||[0,1,1]).slice(1).map(Number);
const MINE=(w,i)=>(i%PART[1])===PART[0]-1;

/* page side: watch DOM changes + long tasks, mark the tap time, resolve when quiet */
const ARM=()=>{ window._sp={t0:0,firstFrame:0,lastAct:0,long:[]};
  if(!window._spObs){ window._spObs=1;
    try{ new PerformanceObserver(l=>{ for(const e of l.getEntries()){ if(window._sp&&window._sp.t0&&e.startTime>=window._sp.t0-5){ window._sp.long.push(Math.round(e.duration)); window._sp.lastAct=Math.max(window._sp.lastAct,e.startTime+e.duration); } } }).observe({entryTypes:['longtask']}); }catch(e){}
    new MutationObserver(()=>{ if(window._sp&&window._sp.t0) window._sp.lastAct=performance.now(); }).observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true}); }
  const mark=()=>{ if(window._sp.t0) return; window._sp.t0=performance.now(); window._sp.lastAct=window._sp.t0; requestAnimationFrame(()=>{ window._sp.firstFrame=performance.now(); }); };
  window._spMark=mark;
  for(const ev of ['pointerdown','touchstart','mousedown']) document.addEventListener(ev,mark,{capture:true,once:true}); return true; };
const SETTLE=()=>new Promise(res=>{ const s=window._sp, lim=s.t0+20000;
  const tick=()=>{ const now=performance.now(); if(now-s.lastAct>=400||now>lim){ const long=s.long; res({input:Math.round((s.firstFrame||now)-s.t0),settle:Math.round(Math.min(s.lastAct,lim)-s.t0),longSum:long.reduce((a,b)=>a+b,0),longMax:long.length?Math.max(...long):0,longN:long.length,capped:now>lim}); } else requestAnimationFrame(tick); };
  requestAnimationFrame(tick); });

const rows=[];
const fmt=r=>'input '+r.input+'ms settle '+r.settle+'ms long '+r.longSum+'ms (worst '+r.longMax+'ms, '+r.longN+')'+(r.capped?' CAPPED 20s':'');

async function home(pg){ await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} try{ if(state==='result'||state==='battle') cancelResult(); }catch(e){} try{ show('home'); }catch(e){} }); await H.wait(900); await H.clean(pg); await H.prep(pg); }

async function openTimed(pg,S,what){ await home(pg); await pg.evaluate(ARM);
  const plate=PLATES.includes(what)?'#townHots .townlbl[data-nav="'+what+'"]':null; let how='show()';
  if(plate){ const r=await pg.evaluate(s=>{ const el=document.querySelector(s); if(!el) return null; const b=el.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2,on:b.width>0&&b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight}; },plate);
    if(r&&r.on){ how='tap'; if(S.touch) await pg.touchscreen.tap(r.x,r.y); else await pg.mouse.click(r.x,r.y); } }
  if(how!=='tap') await pg.evaluate(n=>{ window._spMark(); if(n==='well') openWell(); else if(n==='cauldron'){ WALL_TAB='cauldron'; show('wall'); } else { if(n==='wall') WALL_TAB='wall'; show(n); } },what);
  const r=await pg.evaluate(SETTLE); r.how=how; return r; }

async function battleStart(pg,S){ await home(pg);
  await pg.evaluate(()=>show('campaign')); await H.wait(1500); await H.clean(pg);
  await pg.evaluate(ARM); await pg.evaluate(()=>{ window._spMark(); openStageModal(14,'normal'); });
  const modal=await pg.evaluate(SETTLE);
  await pg.evaluate(ARM); await pg.evaluate(()=>{ window._spMark(); document.getElementById('smBattle').click(); });
  await pg.waitForFunction(()=>state==='menu',null,{timeout:20000}); const team=await pg.evaluate(SETTLE);
  await H.clean(pg);
  const t0=Date.now(); await pg.evaluate(()=>document.getElementById('startBtn').click());
  await pg.waitForFunction(()=>state==='battle'&&!document.getElementById('battleLoader')&&units.length>0,null,{timeout:180000});
  const fight=Date.now()-t0;
  await pg.evaluate(()=>{ try{ cancelResult(); }catch(e){} });
  return {modal,team,fight}; }

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.camp={cleared:160,stars:{},att:null}; for(let i=1;i<=160;i++) u.led.camp.stars[i]=3; u.led.stam={v:300,ts:Date.now()}; u.team=Object.keys(HEROES); u.level=60; });
  const s=await H.server(file); let pg=null;
  try{
    for(const S of SIZES){
      const t0=Date.now(); pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch}); await H.prep(pg);
      await pg.waitForFunction(()=>typeof state!=='undefined'&&state==='home',null,{timeout:120000}).catch(()=>{});
      const load=Date.now()-t0; console.log('SPEED '+S.tag+' | cold load -> home | '+load+'ms'); rows.push({S:S.tag,what:'cold load',settle:load});
      for(const w of PLATES.concat(SCREENS).filter(MINE)){
        for(const pass of ['first','again']){
          try{ const r=await openTimed(pg,S,w); console.log('SPEED '+S.tag+' | '+w+' ('+pass+', '+r.how+') | '+fmt(r)); rows.push(Object.assign({S:S.tag,what:w+' '+pass},r)); }
          catch(e){ console.log('SPEED '+S.tag+' | '+w+' ('+pass+') | FAILED '+String(e.message||e).slice(0,160)); }
        }
      }
      if(PART[0]===1) try{ const b=await battleStart(pg,S);
        console.log('SPEED '+S.tag+' | stage popup | '+fmt(b.modal)); console.log('SPEED '+S.tag+' | team screen | '+fmt(b.team)); console.log('SPEED '+S.tag+' | Start -> fight on screen | '+b.fight+'ms');
        rows.push(Object.assign({S:S.tag,what:'stage popup'},b.modal),Object.assign({S:S.tag,what:'team screen'},b.team),{S:S.tag,what:'battle start',settle:b.fight}); }
      catch(e){ console.log('SPEED '+S.tag+' | battle start | FAILED '+String(e.message||e).slice(0,160)); }
      await pg._ctx.close().catch(()=>{}); pg=null;
    }
    C.ok(rows.length>=4,'the probe measured '+rows.length+' screens');
    console.log('\nSPEED SUMMARY - slowest settle first');
    for(const r of rows.slice().sort((a,b)=>b.settle-a.settle).slice(0,25)) console.log('  '+String(r.settle).padStart(6)+'ms settle'+(r.longMax!=null?'  worst long task '+r.longMax+'ms':'')+(r.input!=null?'  input '+r.input+'ms':'')+'  '+r.S+' | '+r.what);
    console.log('\nSPEED SUMMARY - worst blocked taps (long task) first');
    for(const r of rows.filter(r=>r.longMax!=null).sort((a,b)=>b.longMax-a.longMax).slice(0,15)) console.log('  '+String(r.longMax).padStart(6)+'ms worst long task, '+r.longSum+'ms total  '+r.S+' | '+r.what);
  } catch(e){ C.ok(false,'rig error: '+(e.stack||e)); }
  finally{ try{ if(pg) await pg._ctx.close(); }catch(e){} try{ await H.closeBrowser(); }catch(e){} await s.stop(); }
  C.done();
})();
