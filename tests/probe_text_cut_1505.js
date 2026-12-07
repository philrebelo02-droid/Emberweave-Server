'use strict';
/* v1505 smoothness scan (Phil 7 Dec 2026; Kimi SMOOTHNESS FRICTION asked for it): phone-width TEXT CUT-OFF.
   A MEASUREMENT, not a gate. At phone 844x390 and Fold cover 915x412 it opens every building / main screen and lists text that
   the player cannot read in full:
     CLIPPED  - an element holding text whose content is wider/taller than its box while its overflow hides the rest (incl. ellipsis),
     OFFSCREEN - visible text whose box runs past the screen edge.
   Prints "TEXTCUT <size> | <screen> | <kind> | <selector> | <text>" lines plus a per-screen count. EW_PART=k/N splits the screens
   across hosts. Exit 0 unless the rig breaks. */
const H=require('./helpers/screens-lockdown.js');
const C=H.checker('probe_text_cut_1505.js');
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const PLATES=['campaign','dungeon','arena','well','forge','tech','wishing','market','shadymarket','cauldron','rankings','guild','skyisland','wall','watchtower','temple'];
const SCREENS=['heroesPanel','quest','mail','account','settings','world','glossary'];
const SIZES=[H.SIZES.phone,H.SIZES.fold];
const PART=(/^(\d+)\/(\d+)$/.exec(process.env.EW_PART||'')||[0,1,1]).slice(1).map(Number);
const MINE=(w,i)=>(i%PART[1])===PART[0]-1;

const SCAN=()=>{
  const W=innerWidth, Hh=innerHeight, out=[];
  const sel=el=>{ let s=el.tagName.toLowerCase(); if(el.id) return s+'#'+el.id; if(typeof el.className==='string'&&el.className.trim()) s+='.'+el.className.trim().split(/\s+/).slice(0,2).join('.');
    const p=el.parentElement; return (p?(p.id?'#'+p.id:(typeof p.className==='string'&&p.className.trim()?'.'+p.className.trim().split(/\s+/)[0]:p.tagName.toLowerCase()))+' > ':'')+s; };
  const vis=el=>{ const cs=getComputedStyle(el); if(cs.visibility==='hidden'||cs.display==='none'||+cs.opacity===0) return false; const r=el.getBoundingClientRect(); return r.width>0&&r.height>0&&r.bottom>0&&r.right>0&&r.top<Hh&&r.left<W; };
  for(const el of document.body.querySelectorAll('*')){
    if(/^(SCRIPT|STYLE|SVG|PATH|CANVAS|IMG|VIDEO|INPUT|TEXTAREA|SELECT|OPTION)$/i.test(el.tagName)) continue;
    const own=[...el.childNodes].filter(n=>n.nodeType===3&&n.nodeValue.trim()).map(n=>n.nodeValue.trim()).join(' ');
    if(!own||own.length<2) continue;
    if(!vis(el)) continue;
    let a=el; while(a&&a!==document.body){ const cs=getComputedStyle(a); if(cs.display==='none'||cs.visibility==='hidden') break; a=a.parentElement; } if(a&&a!==document.body) continue;
    const cs=getComputedStyle(el), r=el.getBoundingClientRect();
    const hides=v=>v==='hidden'||v==='clip'||v==='auto'||v==='scroll';
    if((hides(cs.overflowX)||cs.textOverflow==='ellipsis')&&el.scrollWidth>el.clientWidth+2&&cs.overflowX!=='auto'&&cs.overflowX!=='scroll') out.push({k:'CLIPPED-W',s:sel(el),t:own.slice(0,70)});
    else if(hides(cs.overflowY)&&cs.overflowY!=='auto'&&cs.overflowY!=='scroll'&&el.scrollHeight>el.clientHeight+3&&el.clientHeight>0) out.push({k:'CLIPPED-H',s:sel(el),t:own.slice(0,70)});
    else if(r.right>W+2||r.left<-2) out.push({k:'OFFSCREEN',s:sel(el),t:own.slice(0,70)});
  }
  return out; };

async function home(pg){ await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} try{ show('home'); }catch(e){} }); await H.wait(700); await H.clean(pg); }
(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.camp={cleared:160,stars:{},att:null}; for(let i=1;i<=160;i++) u.led.camp.stars[i]=3; u.team=Object.keys(HEROES); u.level=60; });
  const s=await H.server(file); let pg=null; const tot={};
  try{
    for(const S of SIZES){
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch}); await H.prep(pg);
      await pg.waitForFunction(()=>typeof state!=='undefined'&&state==='home',null,{timeout:120000}).catch(()=>{});
      const list=['home'].concat(PLATES,SCREENS).filter(MINE);
      for(const w of list){
        try{
          await home(pg);
          if(w!=='home') await pg.evaluate(n=>{ if(n==='well') openWell(); else if(n==='cauldron'){ WALL_TAB='cauldron'; show('wall'); } else if(n==='heroesPanel'||n==='quest'||n==='mail'){ try{ popoutScreen(n); }catch(e){ show(n); } } else { if(n==='wall') WALL_TAB='wall'; show(n); } },w);
          await H.wait(2200); await H.clean(pg);
          const r=await pg.evaluate(SCAN);
          tot[S.tag+' | '+w]=r.length;
          for(const x of r.slice(0,25)) console.log('TEXTCUT '+S.tag+' | '+w+' | '+x.k+' | '+x.s+' | '+x.t);
          if(r.length>25) console.log('TEXTCUT '+S.tag+' | '+w+' | ... '+(r.length-25)+' more');
        }catch(e){ console.log('TEXTCUT '+S.tag+' | '+w+' | FAILED '+String(e.message||e).slice(0,160)); }
      }
      await pg._ctx.close(); pg=null;
    }
    for(const [k,v] of Object.entries(tot).sort((a,b)=>b[1]-a[1])) console.log('TEXTCUT SUMMARY '+String(v).padStart(4)+'  '+k);
    C.ok(true,'measured '+Object.keys(tot).length+' screen x size pairs');
  }catch(e){ C.ok(false,'rig error: '+(e.stack||e)); }
  finally{ try{ if(pg) await pg._ctx.close(); }catch(e){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
