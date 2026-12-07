'use strict';
/* v1504 smoothness scan: the speed probe saw the World Map never stop changing the page (no 400 ms quiet window in 20 s).
   This MEASUREMENT opens the World Map at phone and desktop size, waits 4 s, then records for 3 s every DOM change
   (which element, which attribute / child list / text) and prints the top writers, plus the main-thread busy time.
   GUARD (v1504): an idle World Map must change the page fewer than 60 times in 3 s. */
const H=require('./helpers/screens-lockdown.js');
const C=H.checker('probe_world_churn_1504.js');
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.camp={cleared:160,stars:{},att:null}; for(let i=1;i<=160;i++) u.led.camp.stars[i]=3; u.team=Object.keys(HEROES); u.level=60; });
  const s=await H.server(file); let pg=null;
  try{
    for(const S of [H.SIZES.phone,H.SIZES.desktop]){
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch}); await H.prep(pg);
      await pg.waitForFunction(()=>typeof state!=='undefined'&&state==='home',null,{timeout:120000}).catch(()=>{});
      await pg.evaluate(()=>show('world')); await H.wait(4000); await H.clean(pg);
      const r=await pg.evaluate(()=>new Promise(res=>{
        const name=el=>{ if(!el||!el.tagName) return String(el&&el.nodeName); let n=el.tagName.toLowerCase(); if(el.id) n+='#'+el.id; else if(typeof el.className==='string'&&el.className.trim()) n+='.'+el.className.trim().split(/\s+/).slice(0,2).join('.');
          const p=el.parentElement; let pn=''; if(p){ pn=p.id?'#'+p.id:(typeof p.className==='string'&&p.className.trim()?'.'+p.className.trim().split(/\s+/)[0]:p.tagName.toLowerCase()); } return pn+' > '+n; };
        const cnt={}; let total=0, long=0;
        const mo=new MutationObserver(list=>{ for(const m of list){ total++; const k=name(m.target.nodeType===3?m.target.parentElement:m.target)+' ['+m.type+(m.attributeName?':'+m.attributeName:'')+']'; cnt[k]=(cnt[k]||0)+1; } });
        mo.observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true});
        let po=null; try{ po=new PerformanceObserver(l=>{ for(const e of l.getEntries()) long+=e.duration; }); po.observe({entryTypes:['longtask']}); }catch(e){}
        let frames=0; const t0=performance.now(); const f=()=>{ frames++; if(performance.now()-t0<3000) requestAnimationFrame(f); }; requestAnimationFrame(f);
        setTimeout(()=>{ mo.disconnect(); try{ po&&po.disconnect(); }catch(e){} res({total,long:Math.round(long),frames,state,top:Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,15)}); },3000); }));
      console.log('CHURN '+S.tag+' | state '+r.state+' | '+r.total+' DOM changes in 3 s, '+r.frames+' frames, long tasks '+r.long+'ms');
      for(const [k,v] of r.top) console.log('CHURN '+S.tag+' |   '+String(v).padStart(5)+'  '+k);
      C.ok(r.state==='world',S.tag+' the World Map was open while measuring');
      /* v1504 guard: idle, the map changed the page 445 (phone) / 785 (desktop) times in 3 s before the fix, 6 after (the clock + the tree frame) */
      C.ok(r.total<60,S.tag+' an idle World Map changes the page fewer than 60 times in 3 s (got '+r.total+')');
      await pg._ctx.close(); pg=null;
    }
  }catch(e){ C.ok(false,'rig error: '+(e.stack||e)); }
  finally{ try{ if(pg) await pg._ctx.close(); }catch(e){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
