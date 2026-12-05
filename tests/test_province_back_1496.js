'use strict';
/* v1496 (tester report 5 Dec 00:12, forwarded by Phil): Island of Trials > Training Province > Gold / Drill Province opened a stage screen with
   NO Back, and its X closed everything back to the island. Now every way out of a province's stage screen goes ONE step back, to the
   Training Province list; the list's own X still returns to the island. In a real browser (needs playwright; runs on the cluster), at
   desktop 1280x720, phone 844x390 and phone portrait 390x844, opened the way a player does (town plate > island entrance label):
   - the stage screen shows a Back control (the shared "common.back" label, 44 x 40 or more, on screen, on top, not over the title or the X)
   - stage screen Back -> the Training Province list (one list, no stage screen left)
   - stage screen X -> the Training Province list
   - stage screen tap outside the card -> the Training Province list
   - the way back from a province fight / squad screen (provBackToCard) lands on the stage screen, and its Back -> the list
   - desktop: Backspace on the stage screen -> the list
   - the list's X -> the island (no province card left, the island screen still open)
   One screenshot per size (SHOT64 lines). Exit 0 = all passed. */
const fs=require('fs'),path=require('path');
const H=require('./helpers/screens-lockdown.js');
const TEST='test_province_back_1496.js', C=H.checker(TEST), shot=H.shooter(TEST);
const INC=JSON.parse(/const D_TROOP_INC=(\[[^\]]+\])/.exec(fs.readFileSync(path.join(H.ROOT,'server.js'),'utf8'))[1]);
const pxFor=L=>{ let x=0; for(let i=0;i<L-1;i++) x+=INC[i]; return x; };
const HEROES={vael:45,aureth:45,brannus:45,sylthaine:45,vireo:45};
const PORTRAIT={w:390,h:844,touch:true,tag:'phone portrait 390x844'};
const press=(pg,touch,sel)=>touch?pg.tap(sel,{timeout:10000}):pg.click(sel,{timeout:10000});

/* where the player is: 'list' (the Training Province list), 'stage' (a province's stage screen), 'island' (no card) */
const where=pg=>pg.evaluate(()=>{ const ovs=[...document.querySelectorAll('.provScene')];
  const vis=e=>!!e&&e.getClientRects().length>0;
  const list=ovs.filter(o=>vis(o.querySelector('#ipX'))&&o.querySelectorAll('.provRow').length===2).length;
  const stage=ovs.filter(o=>vis(o.querySelector('#pvX'))).length;
  const isl=document.getElementById('skyisland');
  return {overlays:ovs.length,list,stage,island:!!(isl&&isl.classList.contains('active')),title:(ovs[0]&&ovs[0].querySelector('.provTtl')||{}).textContent||'',
    at:ovs.length===0?'island':(ovs.length===1&&list===1?'list':(ovs.length===1&&stage===1?'stage':'mixed'))}; });
const waitAt=(pg,at)=>pg.waitForFunction(a=>{ const ovs=[...document.querySelectorAll('.provScene')];
  if(a==='island') return ovs.length===0;
  if(ovs.length!==1) return false;
  return a==='list'?ovs[0].querySelectorAll('.provRow').length===2&&!!ovs[0].querySelector('#ipX'):!!ovs[0].querySelector('#pvX'); },at,{timeout:15000}).catch(()=>{});

async function openList(pg,S){
  await press(pg,S.touch,'#skyIslandBody .islespot[data-if="training"]>div');
  await waitAt(pg,'list'); await H.wait(600); await H.clean(pg);
}
async function openStage(pg,S,t){
  await press(pg,S.touch,'.provScene .provRow[data-prov="'+t+'"]');
  await waitAt(pg,'stage'); await H.wait(600); await H.clean(pg);
}
/* tap the dark backdrop around the card (a point where the overlay itself is hit) */
async function tapOutside(pg,S){
  const pt=await pg.evaluate(()=>{ const ov=document.querySelector('.provScene'); if(!ov) return null;
    const w=innerWidth, h=innerHeight;
    for(const [x,y] of [[w/2,6],[w/2,h-6],[6,h/2],[w-6,h/2],[10,10],[w-10,h-10],[w/2,12],[12,h/2]]) if(document.elementFromPoint(x,y)===ov) return {x,y};
    return null; });
  if(!pt) return false;
  if(S.touch) await pg.touchscreen.tap(pt.x,pt.y); else await pg.mouse.click(pt.x,pt.y);
  return true;
}

async function paths(pg,S){
  await H.openBuilding(pg,'skyisland',S.touch);
  await pg.waitForFunction(()=>document.getElementById('skyisland').classList.contains('active')&&document.querySelectorAll('#skyIslandBody .islespot').length===3,null,{timeout:30000}).catch(()=>{});
  await H.wait(1000); await H.prep(pg);

  /* 1. Island > Training Province > Gold Province: the stage screen has a Back control */
  await openList(pg,S);
  const l0=await where(pg);
  C.ok(l0.at==='list',S.tag+' the Training Province list opens from the island',l0);
  await openStage(pg,S,'gold'); await H.prep(pg);
  const b=await pg.evaluate(()=>{ const ov=document.querySelector('.provScene'), bk=ov&&ov.querySelector('#pvBack'), tt=ov&&ov.querySelector('.provTtl'), x=ov&&ov.querySelector('#pvX');
    if(!bk) return {back:false};
    const r=SL.R(bk), rt=SL.R(tt), rx=SL.R(x);
    const hit=(a,c)=>!!a&&!!c&&a.x<c.r-0.5&&c.x<a.r-0.5&&a.y<c.b-0.5&&c.y<a.b-0.5;
    return {back:true,text:SL.txt(bk),label:bk.getAttribute('aria-label'),want:ewT('common.back'),box:r,on:SL.inView(bk),front:SL.front(bk),
      overTitle:hit(r,rt),overX:hit(r,rx),title:rt,x:rx,bg:getComputedStyle(bk).backgroundImage}; });
  const s1=await shot(pg,S.tag+' gold stage screen with Back');
  C.ok(b.back&&b.on&&b.front&&b.box.w>=44&&b.box.h>=40&&b.text.includes(b.want)&&b.label===b.want&&!b.overTitle&&!b.overX&&/action-secondary/.test(b.bg||''),
    S.tag+' the Gold Province stage screen shows a Back control ("'+(b.text||'')+'", '+(b.box?b.box.w+'x'+b.box.h:'-')+', on screen, on top, clear of the title and the X)',Object.assign({},b,{shot:s1}));

  /* 2. stage Back -> the list */
  await press(pg,S.touch,'#pvBack'); await waitAt(pg,'list'); await H.wait(300);
  const a1=await where(pg);
  C.ok(a1.at==='list'&&a1.island,S.tag+' stage screen Back -> the Training Province list',a1);

  /* 3. stage X -> the list (Drill this time) */
  await openStage(pg,S,'rune');
  const st=await where(pg);
  C.ok(st.at==='stage',S.tag+' the Drill Province stage screen opens from the list',st);
  await press(pg,S.touch,'#pvX'); await waitAt(pg,'list'); await H.wait(300);
  const a2=await where(pg);
  C.ok(a2.at==='list'&&a2.island,S.tag+' stage screen X -> the Training Province list (not the island)',a2);

  /* 4. stage tap outside -> the list */
  await openStage(pg,S,'gold');
  const tapped=await tapOutside(pg,S); await waitAt(pg,'list'); await H.wait(300);
  const a3=await where(pg);
  C.ok(tapped&&a3.at==='list',S.tag+' stage screen tap outside the card -> the Training Province list',Object.assign({tapped},a3));

  /* 5. the way back from a province fight / its squad screen lands on the stage screen; its Back -> the list */
  await pg.evaluate(()=>document.querySelectorAll('.provScene').forEach(n=>n.remove()));
  await pg.evaluate(()=>provBackToCard('rune')); await waitAt(pg,'stage'); await H.wait(600); await H.clean(pg);
  const f0=await where(pg);
  C.ok(f0.at==='stage'&&f0.island,S.tag+' back from a province fight / squad screen -> the province stage screen',f0);
  await press(pg,S.touch,'#pvBack'); await waitAt(pg,'list'); await H.wait(300);
  const f1=await where(pg);
  C.ok(f1.at==='list',S.tag+' ...and its Back -> the Training Province list',f1);

  /* 6. desktop keyboard: Backspace on the stage screen steps back to the list */
  if(!S.touch){
    await openStage(pg,S,'gold');
    await pg.evaluate(()=>{ try{ document.activeElement&&document.activeElement.blur&&document.activeElement.blur(); }catch(e){} });
    await pg.keyboard.press('Backspace'); await waitAt(pg,'list'); await H.wait(300);
    const k=await where(pg);
    C.ok(k.at==='list',S.tag+' Backspace on the stage screen -> the Training Province list',k);
  }

  /* 7. the list's X -> the island */
  await press(pg,S.touch,'#ipX'); await waitAt(pg,'island'); await H.wait(300);
  const a4=await where(pg);
  C.ok(a4.at==='island'&&a4.island,S.tag+' the Training Province list X -> the Island of Trials',a4);
}

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.px=pxFor(40); u.team=['vael','aureth','brannus','sylthaine','vireo']; });
  const s=await H.server(file); let pg=null;
  const run=async(S,fn)=>{ pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch});
    try{ await fn(pg,S); }catch(e){ C.ok(false,S.tag+' '+fn.name+' ran to the end',String(e&&e.stack||e).slice(0,500)); try{ await shot(pg,S.tag+' '+fn.name+' error'); }catch(_){} }
    C.ok(pg._errs.length===0,S.tag+' '+fn.name+': no page errors',pg._errs.slice(0,3)); await pg._ctx.close(); pg=null; };
  try{
    for(const S of [H.SIZES.desktop,H.SIZES.phone,PORTRAIT]) await run(S,paths);
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
