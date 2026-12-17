'use strict';
/* v1536 (Phil 14 Dec 2026), the Witches Hut / City Wall screen, in a real browser on this checkout's server (temp DB):
   - "Attacks are not buyable with diamonds, only attack cards refresh": no "+10 attacks · diamonds" button, no "Attack buys a day" row on
     the City Wall tab (v1552 port: the server refusal is not checked here - see the note below).
   - "I want all 3 of these to be larger so they don't change in size when you swap between tabs ... fitting them all the screen so you don't
     have to scroll": Defense, Cauldron and City Wall draw ONE panel box (same rect on all 3 tabs), the whole screen fits (no scrollbar, no
     clipped content, every button on screen and tappable).
   - the guide voice-over (Vael / Vireo bottom bar) never sits on a panel button.
   Sizes: Phil's phone (2000x923 at 2.33 = 857x396), phone 844x390, phone 780x360, Fold 915x412, tablet 1024x768, pop-out 960x540,
   desktop 1280x720, short desktop 1280x560, full screen 1920x1080. One screenshot per tab per size (SHOT64 lines). */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_hut_tabs_1536.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
const SIZES=[{w:857,h:396,touch:true,tag:'Phil phone 857x396'},H.SIZES.phone,H.SIZES.phone2,H.SIZES.fold,H.SIZES.tablet,H.SIZES.popout,H.SIZES.desktop,H.SIZES.short,H.SIZES.full];
const ONLY=process.env.HUT_SIZES?new RegExp(process.env.HUT_SIZES):null;
const TABS=['wall','cauldron','dur'];
const press=(pg,S,sel)=>S.touch?pg.tap(sel,{timeout:10000}):pg.click(sel,{timeout:10000});

async function measure(pg){ await H.prep(pg); return pg.evaluate(()=>{
  const scr=document.getElementById('wall'), body=document.getElementById('wallBody');
  const panels=[...body.children].filter(e=>!e.hasAttribute('data-hut-tabs')&&SL.vis(e));   /* the tab's framed panels (inside the one box = #wallBody) */
  const tabs=body.querySelector('[data-wall-tab]')?.parentElement;
  const btns=[...scr.querySelectorAll('button,.btn,[data-nav]')].filter(SL.vis).filter(b=>!b.closest('#ftutBar'));
  const btnInfo=btns.map(b=>({t:SL.txt(b).slice(0,28),on:SL.inView(b,1),front:SL.front(b),who:SL.front(b)?null:SL.whoAt(b),R:SL.R(b)}));
  /* content clipped inside the panel: any descendant past the panel's inner box */
  const clip=panels.flatMap(p=>{ const r=p.getBoundingClientRect(); return [...p.querySelectorAll('*')].filter(SL.vis).filter(e=>{ const q=e.getBoundingClientRect(); return q.width>0&&(q.bottom>r.bottom+1||q.right>r.right+1||q.top<r.top-1||q.left<r.left-1); }).slice(0,3).map(e=>(e.className||e.tagName).toString().slice(0,30)); });
  const sc=[scr,body,...panels,document.scrollingElement].map(e=>SL.scrolls(e)).map(s=>s&&{canY:s.canY,canX:s.canX,sh:s.sh,ch:s.ch});
  const atkBuy=!!document.getElementById('wdBuyAtk')||btns.some(b=>/attack/i.test(SL.txt(b))&&/400|diamond|gem/i.test(b.innerHTML));
  const buysRow=[...scr.querySelectorAll('.patRow')].some(r=>/attack buys/i.test(SL.txt(r)));
  const R=panels.map(p=>p.getBoundingClientRect()), span=R.length?{x:Math.round(Math.min(...R.map(r=>r.left))),y:Math.round(Math.min(...R.map(r=>r.top))),r:Math.round(Math.max(...R.map(r=>r.right))),b:Math.round(Math.max(...R.map(r=>r.bottom)))}:null;
  return {tab:body.querySelector('[data-wall-tab]:not(.secondary)')?.dataset.wallTab,nPanels:panels.length,box:SL.R(body),span,panel:SL.R(body),panels:panels.map(p=>SL.R(p)),tabs:tabs?SL.R(tabs):null,body:SL.R(body),
    scroll:sc,anyScroll:sc.some(s=>s&&(s.canY||s.canX)),clip,btns:btnInfo,offBtns:btnInfo.filter(b=>!b.on||!b.front).map(b=>b.t+(b.on?' covered by '+b.who:' off screen')),atkBuy,buysRow,view:SL.V(),game:SL.R(scr),read:(()=>{ const br=body.getBoundingClientRect(), hs=[]; let low=br.top;
    const w=document.createTreeWalker(body,NodeFilter.SHOW_TEXT); for(let n=w.nextNode();n;n=w.nextNode()){ if(!n.textContent.trim()||!n.parentElement||!SL.vis(n.parentElement)||n.parentElement.closest('[data-hut-tabs]')) continue;
      const rg=document.createRange(); rg.selectNodeContents(n); const rs=[...rg.getClientRects()].filter(q=>q.height>0); if(!rs.length) continue; hs.push(Math.min(...rs.map(q=>q.height))); low=Math.max(low,...rs.map(q=>q.bottom)); }
    for(const e of body.querySelectorAll('button,.btn,img,video,canvas')) if(SL.vis(e)) low=Math.max(low,e.getBoundingClientRect().bottom);
    hs.sort((x,y)=>x-y); return {z:+body.dataset.hutZ||null,lines:hs.length,lineMin:Math.round(hs[0]||0),lineMed:Math.round(hs[hs.length>>1]||0),fill:Math.round((low-br.top)/Math.max(1,br.height)*100)}; })(),
    master:document.getElementById('wall').classList.contains('hutMaster'),
    under:(()=>{ const ms=Math.max(1,parseFloat(document.getElementById('wall').style.getPropertyValue('--hut-master-scale'))||1), lim=2*ms;   /* v1552: the locked master is scaled whole - 2 MASTER px (sub-pixel line boxes grow with the scale) */ const bs=[...body.querySelectorAll('button,.btn')].filter(SL.vis).map(b=>[b,b.getBoundingClientRect()]), out=[];   /* text drawn under a button (seen 15 Dec: Heal on a hero's name) */
      const w=document.createTreeWalker(body,NodeFilter.SHOW_TEXT); for(let n=w.nextNode();n;n=w.nextNode()){ if(!n.textContent.trim()||!n.parentElement||!SL.vis(n.parentElement)) continue;
        const rg=document.createRange(); rg.selectNodeContents(n); for(const q of rg.getClientRects()){ if(!(q.width>0)) continue;
          for(const [b,r] of bs){ if(b.contains(n)) continue; const ox=Math.min(q.right,r.right)-Math.max(q.left,r.left), oy=Math.min(q.bottom,r.bottom)-Math.max(q.top,r.top); if(ox>lim&&oy>lim) out.push(n.textContent.trim().slice(0,20)+' under '+SL.txt(b).slice(0,12)); } } }
      return out.slice(0,5); })()}; }); }

/* coordinator 15 Dec: the bar for "readable" is the game's own building screens at the same size - the typical text line on Temple of Ash and
   the Forge (same measure: the median height of the visible text lines in the screen's body), not a fixed 14 px */
async function barOf(pg,S,nav,bodyId){ await H.openBuilding(pg,nav,S.touch); await H.wait(1800); await H.clean(pg);
  const r=await pg.evaluate(id=>{ const body=document.getElementById(id), V=SL.V(), hs=[]; if(!body) return {lineMed:0,lines:0};
    const w=document.createTreeWalker(body,NodeFilter.SHOW_TEXT); for(let n=w.nextNode();n;n=w.nextNode()){ if(!n.textContent.trim()||!n.parentElement||!SL.vis(n.parentElement)) continue;
      const rg=document.createRange(); rg.selectNodeContents(n); const rs=[...rg.getClientRects()].filter(q=>q.height>0&&q.bottom>0&&q.top<V.height); if(!rs.length) continue; hs.push(Math.min(...rs.map(q=>q.height))); }
    hs.sort((x,y)=>x-y); return {lineMed:Math.round(hs[hs.length>>1]||0),lines:hs.length}; },bodyId);
  r.shot=await shot(pg,S.tag+' bar '+nav); return r; }

async function sizeRun(s,S){
  const pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch});
  try{
    const bars={temple:await barOf(pg,S,'temple','templeBody').catch(e=>({lineMed:0,err:String(e).slice(0,200)})),forge:await barOf(pg,S,'forge','forgeBody').catch(e=>({lineMed:0,err:String(e).slice(0,200)}))};
    const bar=bars.temple.lineMed|0, phoneSize=S.w>700&&S.w<=1000&&S.h<=560;   /* the bar: Temple of Ash (the UI bar screen); the Forge is printed alongside. Phones + the small pop-out (the wide Hut box) must meet it */
    C.ok(bar>0||!phoneSize,S.tag+' the readable bar was measured: Temple of Ash '+bars.temple.lineMed+' px, Forge '+bars.forge.lineMed+' px typical line',bars);
    await H.openBuilding(pg,'wall',S.touch);
    await pg.waitForFunction(()=>document.getElementById('wall').classList.contains('active')&&document.querySelector('#wallBody [data-wall-tab]'),null,{timeout:30000});
    await pg.evaluate(()=>{ G.wall2=['calypsa','dandra','grosk']; G.wall3=['umbris','lumi']; renderWall(); });
    const got={};
    for(const tab of TABS){
      await press(pg,S,'#wallBody [data-wall-tab="'+tab+'"]');
      if(tab==='cauldron') await pg.waitForFunction(()=>!!document.querySelector('#wallBody video'),null,{timeout:30000}).catch(()=>{});
      await H.wait(1800); await H.clean(pg);
      const m=got[tab]=await measure(pg); const sh=await shot(pg,S.tag+' '+tab+' tab');
      C.ok(m.nPanels>=1&&!!m.span&&Math.abs(m.span.b-(m.box.y+m.box.h))<=3&&Math.abs(m.span.x-m.box.x)<=3&&Math.abs(m.span.r-(m.box.x+m.box.w))<=3,S.tag+' '+tab+' tab: the gold frame fills the one box (same edges)',{span:m.span,box:m.box,panels:m.panels,shot:sh});
      C.ok(!m.anyScroll&&!m.clip.length,S.tag+' '+tab+' tab: everything fits - no scrollbar, nothing clipped',{scroll:m.scroll,clip:m.clip});
      C.ok(!m.under.length,S.tag+' '+tab+' tab: no text is drawn under a button',m.under);
      C.ok(!m.offBtns.length,S.tag+' '+tab+' tab: every button on screen and tappable ('+m.btns.length+')',{off:m.offBtns});
      { const msg=S.tag+' '+tab+' tab: the text is as readable as the other building screens - typical line '+m.read.lineMed+' px (Temple of Ash '+bars.temple.lineMed+', Forge '+bars.forge.lineMed+')';
        if(phoneSize&&m.master&&!(m.read.lineMed>=bar)) C.look(msg+' - the text size is the locked master (Phil 17 Dec: "no other resizing is authorized")',Object.assign({bar},m.read));
        else if(phoneSize) C.ok(bar>0&&m.read.lineMed>=bar,msg,Object.assign({bar},m.read));
        else if(!(m.read.lineMed>=bar)) C.look(msg+' - below the bar on a size this pass left as it was (coordinator 15 Dec: phones + pop-out only; desktop not touched)',Object.assign({bar},m.read));
        else C.ok(true,msg,Object.assign({bar},m.read)); }
      C.ok(m.read.fill>=70||m.read.z>=1.79,S.tag+' '+tab+' tab: the content uses the box - it reaches '+m.read.fill+'% of the way down (zoom '+m.read.z+')',m.read);
      if(tab==='dur') C.ok(!m.atkBuy&&!m.buysRow,S.tag+' City Wall tab: no diamond attack buy button, no "Attack buys a day" row (Phil: "Attacks are not buyable with diamonds")',{atkBuy:m.atkBuy,buysRow:m.buysRow});
    }
    const P=TABS.map(t=>got[t].panel), same=P.every(r=>r&&Math.abs(r.x-P[0].x)<=1&&Math.abs(r.y-P[0].y)<=1&&Math.abs(r.w-P[0].w)<=1&&Math.abs(r.h-P[0].h)<=1);
    C.ok(same,S.tag+' the panel is the same box on Defense / Cauldron / City Wall (no jump when switching)',TABS.map((t,i)=>t+' '+JSON.stringify(P[i])).join(' | '));
    const v=got.wall.game; C.ok(P[0]&&P[0].w>=v.w*0.42&&P[0].h>=v.h*0.7,S.tag+' the panel is large: at least 42% of the width (the gatehouse art keeps the rest) and 70% of the height of the game screen',{panel:P[0],game:v,view:got.wall.view});
    /* the guide voice-over over each tab: never on a panel button */
    for(const tab of TABS){
      await press(pg,S,'#wallBody [data-wall-tab="'+tab+'"]'); await H.wait(1500);
      const g=await pg.evaluate(async k=>{ try{ ftutEnd(false); }catch(e){} /* v1563: in English the voice chain owns the Hut / City Wall talk once it has started (vcOn); this check measures the TEXT guide bar every other language gets, so the chain is switched off here (its own bar is checked by test_voice_chain_1554.js) */ if(typeof vcOn==='function') window.vcOn=()=>false; G.ftutOff=false; G.ftutSeen=Object.assign({},G.ftutSeen||{}); delete G.ftutSeen.wall; delete G.ftutSeen.hut; FTUT.retryN=0; ftutCheck('wall');
        for(let i=0;i<40&&!document.querySelector('#ftutBar .ftut-box');i++) await new Promise(r=>setTimeout(r,150));
        await new Promise(r=>setTimeout(r,900)); const bar=document.getElementById('ftutBar'); if(!bar) return {bar:false};
        const parts=['.ftut-box','.ftut-por img','.ftut-foot .btn'].flatMap(s=>[...bar.querySelectorAll(s)]).filter(SL.vis).map(e=>({s:e.className||e.tagName,R:SL.R(e)}));
        const btns=[...document.querySelectorAll('#wall button,#wall .btn')].filter(SL.vis).filter(b=>!b.closest('#ftutBar')).map(b=>({t:SL.txt(b).slice(0,24),R:SL.R(b)}));
        const hits=[]; btns.forEach(b=>parts.forEach(p=>{ if(SL.overlap(b.R,p.R)) hits.push(b.t+' under '+p.s); }));
        const wb=document.getElementById('wallBody'), wr=wb.getBoundingClientRect(), clipped=[...wb.querySelectorAll('button,.btn')].filter(SL.vis).filter(e=>{ const q=e.getBoundingClientRect(); return q.bottom>wr.bottom+1||q.top<wr.top-1; }).map(e=>SL.txt(e).slice(0,20));
        const diag={z:wb.style.getPropertyValue('--hutZ'),sh:wb.scrollHeight,ch:wb.clientHeight,kids:[...wb.children].map(k=>(k.className||k.tagName)+':'+Math.round(k.getBoundingClientRect().height)+'/'+k.scrollHeight)}; try{ hutFit(); }catch(e){} const wr2=wb.getBoundingClientRect(); diag.afterRefit={z:wb.style.getPropertyValue('--hutZ'),sh:wb.scrollHeight,ch:wb.clientHeight,clipped:[...wb.querySelectorAll('button,.btn')].filter(SL.vis).filter(e=>e.getBoundingClientRect().bottom>wr2.bottom+1).length};
        return {bar:true,guide:FTUT.cur&&FTUT.cur.k,box:SL.R(wb),clipped,diag,parts:parts.map(p=>p.s+' '+JSON.stringify(p.R)),hits}; },tab);
      const sh=await shot(pg,S.tag+' '+tab+' tab guide voice-over');
      C.ok(g.bar&&!g.hits.length&&!(g.clipped||[]).length,S.tag+' '+tab+' tab: the guide bar ('+(g.guide||'none')+') covers no panel button and no button is cut off at the box edge',{hits:g.hits,clipped:g.clipped,diag:g.diag,box:g.box,parts:g.parts,shot:sh});
      await pg.evaluate(()=>{ try{ ftutEnd(false); }catch(e){} G.ftutOff=true; }); await H.wait(400);
    }
    C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
  } finally { try{ await pg._ctx.close(); }catch(_){} }
}

(async()=>{
  const now=Date.now();
  const {file}=H.seedDB(HEROES,u=>{ u.wall=['vael','aureth','sylthaine','vireo','brannus'];
    u.led.patron={v:1,base:3000,prestiged:false,edpBase:0};   /* EGP 11: the old diamond attack button showed here */
    u.led.gems=50000; u.wallDur={pct:62,t:now};
    u.witch={level:20,brew:4000,tickAt:now,hp:{vael:2500,aureth:4000,sylthaine:6000,vireo:1000,brannus:7000},spent:[],surgeUntil:0,shopDay:'',shopUses:{first:0,second:0}}; });
  const s=await H.server(file);
  try{
    /* v1552 Hut-only port: the server-side refusal of POST /api/patron/buy-attacks (v1536 line) is NOT in this release - only the Hut's
       City Wall tab drops the diamond button (the locked master picture has none). The server check is left out until that change ships. v1558: it ships - the route refuses (checked in test_wall_dur_1323 / test_patron_1092). */
    for(const S of SIZES){ if(ONLY&&!ONLY.test(S.tag)) continue; try{ await sizeRun(s,S); }catch(e){ C.ok(false,S.tag+' ran to the end',String(e&&e.stack||e).slice(0,600)); } }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); }
  finally{ await H.closeBrowser(); await s.stop(); }
  C.done();
})();
