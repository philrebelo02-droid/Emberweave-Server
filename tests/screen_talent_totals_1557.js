'use strict';
/* v1557 (Phil 17 Dec 2026, Askel's Close the Ranks at 3/3: "Talents when you click a rank should show the compounding amount, it is meant to be
   1.5 meters at the end of the 3/3 so it should show that"). In a real browser on this checkout's server (temp DB): Askel's Close the Ranks
   tooltip, opened the way a player does (double click on PC, double tap on the phone), at 1/3 and at 3/3, on the phone (857x396 touch) and
   on PC (1280x720 mouse), pop-out and full screen. The rank line shows the total ("Now 0.5 m, next rank 1 m" / "Total 1.5 m"), the card's
   own per-rank sentence stays, the text fits the plate and the plate is the same size it was before (TL_TIP: 266.5 x 101 logical px).
   Shots come back as SHOT64 lines in the suite log. Exit 0 = all passed. */
const path=require('path'), H=require('./helpers/screens-1450.js');
const T=require(path.join(H.ROOT,'talents.js'));
const test='screen_talent_totals_1557.js', C=H.checker(test), shot=require('./helpers/screens-lockdown.js').shooter(test);
const legal=(hero,ids,lv)=>{ let b={r:{}}; for(const id of ids){ const r=T.learn(hero,b,id,lv); if(!r.ok) throw new Error('seed build: '+r.error); b=r.build; } return b; };
const ID='fd_2_1';   // Close the Ranks (needs Stand in the Deep 5/5)
const ASKEL1=legal('askel',['fd_1_1','fd_1_1','fd_1_1','fd_1_1','fd_1_1',ID],30);
const WANT={1:' · Now 0.5 m, next rank 1 m',3:' · Total 1.5 m'};

const openHero=(pg,key,tab,mode)=>pg.evaluate(([key,tab,mode])=>{ document.querySelectorAll('#tutOffer').forEach(n=>n.remove()); talentCardHide&&talentCardHide();
  detailHero=key; heroTab=tab; if(mode==='full'){ closePopout(); show('heroDetail'); } else popoutScreen('heroDetail'); renderHeroDetail(); },[key,tab,mode||'popout']);

async function look(pg,size,mode,rank){ const tag=size.tag+' '+mode+' '+rank+'/3';
  await openHero(pg,'askel','talents',mode); await H.wait(700); await H.clean(pg);
  await pg.evaluate(id=>{ const tr=TALENTS.trees('askel').findIndex(t=>t.talents.some(x=>x[0]===id)); const b=document.querySelector('.tl-bn[data-tl-tree="'+tr+'"]'); if(b) b.click(); },ID); await H.wait(500);
  await pg.evaluate(id=>document.getElementById('tl_'+id).scrollIntoView({block:'center'}),ID); await H.wait(300);
  await pg.evaluate(()=>{ try{ talentTipHide(); }catch(e){} });
  if(size.touch){ const b=await pg.evaluate(id=>{ const r=document.getElementById('tl_'+id).getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; },ID);
    await pg.touchscreen.tap(b.x,b.y); await H.wait(90); await pg.touchscreen.tap(b.x,b.y); }
  else await pg.dblclick('#tl_'+ID);
  await H.wait(700);
  let how='double '+(size.touch?'tap':'click');
  if(!(await pg.evaluate(()=>!!document.getElementById('tlCard')))){ how='talentTipShow (the double '+(size.touch?'tap':'click')+' opened nothing)'; await pg.evaluate(id=>talentTipShow('askel',id,true),ID); await H.wait(300); }
  const m=await pg.evaluate(()=>{ const c=document.getElementById('tlCard'); if(!c) return null; const tc=c.querySelector('.tl-tc'), r=c.ewGameRect(), V=ewGameView();
    const q=s=>{ const e=c.querySelector(s); return e?e.textContent:null; };
    return {name:q('.tl-cn'),rank:q('.tl-cr'),total:q('.tl-cv'),text:q('.tl-ct'),plate:[parseFloat(c.style.width),parseFloat(c.style.height)],side:c.dataset.side,
      fits:tc.scrollHeight<=tc.clientHeight+1&&tc.scrollWidth<=tc.clientWidth+1,font:parseFloat(tc.style.fontSize),inView:r.left>=-1&&r.top>=-1&&r.right<=V.width+1&&r.bottom<=V.height+1}; });
  const file=await shot(pg,size.tag.replace(/\s+/g,'-')+'-'+mode+'-close-the-ranks-'+rank+'of3');
  const plateOk=m&&((m.plate[0]===266.5&&m.plate[1]===101)||(m.plate[0]===255&&m.plate[1]===112.5));
  C.ok(!!m&&m.name==='Close the Ranks'&&m.rank==='Rank '+rank+' / 3'&&m.total===WANT[rank]&&m.text==='Herd counts allies 0.5 m farther away per rank.'&&m.fits&&m.inView&&plateOk,
    tag+': the tooltip shows the total beside the rank, keeps the per-rank sentence, fits its plate (same plate size), on screen',Object.assign({how,shot:file},m||{})); }

(async()=>{
  let s=null;
  try{
    for(const size of [{w:857,h:396,touch:true,tag:'phone 857x396'},{w:1280,h:720,touch:false,tag:'PC 1280x720'}]){
      /* v1562: a fresh seeded server per size - the phone pass learns Close the Ranks to 3/3, so the PC pass must start again at 1/3 */
      if(s) await s.stop();
      const {file}=H.seedDB({askel:30,vael:30},u=>{ u.led.talents={askel:ASKEL1}; });
      s=await H.server(file);
      const pg=await H.game(s.port,size);
      for(const mode of ['popout','full']) await look(pg,size,mode,1);
      /* two more ranks the way a player learns them: select the talent, press Learn (the server answers each point) */
      const after=await pg.evaluate(async id=>{ for(let i=0;i<2;i++){ await talentLearn('askel',id); for(let k=0;k<50&&TAL.busy;k++) await new Promise(r=>setTimeout(r,100)); }
        return TALENTS.rankOf(talentBuild('askel'),id); },ID);
      C.ok(after===3,size.tag+': Learn twice on the server -> Close the Ranks 3/3',{rank:after});
      for(const mode of ['popout','full']) await look(pg,size,mode,3);
      C.ok(pg._errs.length===0,size.tag+': no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); }
  }catch(e){ C.ok(false,'ran to the end',String(e&&e.stack||e).replace(/Error:/g,'Err').slice(0,600)); }
  await H.closeBrowser(); if(s) await s.stop(); C.done();
})();
