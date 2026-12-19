'use strict';
/* v1538 Mail remake (Phil 14 Dec 2026: "These mails need to be more efficient they need to be remade. They waste alot of space. The mail at the top
   needs to be solid and not part of the tabs. The tabs and the header need to be unmovable. ... It needs to read neater." + "It can take up the entire
   screen, same as the dev panel size") and the town MENU (Phil 14 Dec: "not sure why it has to be scrollable. Just make it slightly longer so we dont
   have to scroll"). In a real browser on this checkout's server (temp DB, the seeded player), 10 seeded mails in every tab, at every size:
   - MENU: the dropdown does not scroll, every entry and its whole label is inside the dropdown and on screen.
   - Mail window (opened from MENU): the dev panel's box (1280x800 fitted to the screen, centred); a solid header bar at the top (no empty bar above
     it) with the X in it; the tab row right under it; only the list scrolls - header + tabs stay put when the list is scrolled to its end.
   - Rows: one compact row per mail (icon, title, one-line summary, age, small Watch / Share), at least 5 whole rows on a phone; text readable.
   - Tap a row: the full sender / subject / text open under it; tap again: closed. Watch and Share still play / share that mail's fight.
   - All four tabs; the compact empty state; the same fixed header + scrolling list on the full Mail screen (show('mail')).
   Every check prints what it measured. Screenshots come back as SHOT64 lines. Exit 0 = all passed. */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_mail_1538.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:10,vireo:10,sylthaine:10,aureth:10};
const SIZES=[H.SIZES.phone,{w:1000,h:462,touch:true,tag:'phone 1000x462 (2000x923 screen)'},H.SIZES.phone2,H.SIZES.fold,H.SIZES.tablet,H.SIZES.desktop,H.SIZES.popout,H.SIZES.full];
const TABS=['inbox','war','mines','scouts'];

const settle=async(pg,ms)=>{ await H.wait(ms||700); await H.prep(pg); };
const press=async(pg,S,sel)=>{ try{ if(S.touch) await pg.tap(sel,{timeout:6000}); else await pg.click(sel,{timeout:6000}); return 'tap'; }
  catch(e){ await pg.evaluate(s=>{ const el=document.querySelector(s); if(el) el.click(); },sel); return 'js-click ('+String(e.message||e).split('\n')[0].slice(0,80)+')'; } };

/* mails in every tab (10, or n), made by the game's own mail builders */
const seedMail=(pg,N)=>pg.evaluate(N=>{ ensureMail(); const now=Date.now(), R0=RES.map(r=>r[0]);
  const bt=()=>({mine:[{key:'vael',level:10}],foe:[{key:'vael',level:5}],mineSnap:[{key:'vael',level:10}],seed:1});
  MAIL_KINDS.forEach(k=>{ G.mail[k]=[]; });
  for(let i=0;i<N;i++) addMail('inbox',{from:'Emberweave Team',subj:'News from the team',amid:'seed-'+i,body:'Thank you for playing! This is a longer message from the team that runs well past one line, so the row has to cut it short and open for the rest. Message '+(i+1)+'.'});
  for(let i=0;i<N;i++) addMineResultMail(R0[i%R0.length],i%4===3?'held':'cleared',bt(),100+i,'',3);
  for(let i=0;i<N;i++) i%3===2?addWarOutcomeMail({kind:'repelled',name:'Raider'+i,n:2}):addWarOutcomeMail({kind:'practiceVictory',name:'Rival'+i,gold:1200+i,coins:0},bt());
  for(let i=0;i<N;i++) addScoutResultMail({kind:'practice',name:'Castle'+i,rank:5+i,power:12345+i,heavy:i%2===0});
  MAIL_KINDS.forEach(k=>G.mail[k].forEach((m,i)=>{ m.t=now-(i*7+1)*3600000; }));
  try{ saveGLocalOnly(); }catch(e){} return MAIL_KINDS.map(k=>k+' '+G.mail[k].length).join(', '); },N||10);

/* MENU: no scroll, every entry + label inside the dropdown and on screen */
async function menuCheck(pg,S){
  await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} show('home'); }); await settle(pg,900); await H.clean(pg);
  await press(pg,S,'#menuBtn'); await settle(pg,700);
  const m=await pg.evaluate(()=>{ const p=document.getElementById('menuPanel'), pr=SL.R(p), V=SL.V(), cs=getComputedStyle(p);
    const items=[...p.querySelectorAll('.mitem')].filter(e=>SL.vis(e)).map(e=>{ const r=SL.R(e), l=e.querySelector('.ml'), lr=SL.R(l), ir=SL.R(e.querySelector('.mi'));
      return {nav:e.dataset.nav,label:SL.txt(l),item:r,icon:ir?ir.w:0,lab:lr,clip:l.scrollWidth>l.clientWidth+1||l.scrollHeight>l.clientHeight+1,
        inPanel:lr.x>=pr.x-1&&lr.r<=pr.r+1&&lr.y>=pr.y-1&&lr.b<=pr.b+1&&r.y>=pr.y-1&&r.b<=pr.b+1,onScreen:SL.inView(l,1)&&SL.inView(e,1)}; });
    return {panel:pr,view:V,scroll:{sh:p.scrollHeight,ch:p.clientHeight,top:p.scrollTop,oy:cs.overflowY},items}; });
  const sh=await shot(pg,S.tag+' MENU dropdown');
  const bad=m.items.filter(x=>x.clip||!x.inPanel||!x.onScreen);
  C.ok(m.items.length>=7&&m.scroll.sh<=m.scroll.ch+1&&bad.length===0&&m.panel.b<=m.view.height+1,
    S.tag+' MENU: the dropdown shows all '+m.items.length+' entries with no scroll ('+m.scroll.sh+' / '+m.scroll.ch+' px), every label whole, inside the dropdown and on screen (icons '+[...new Set(m.items.map(x=>x.icon))].join('/')+' px)',
    {panel:m.panel,view:m.view,scroll:m.scroll,bad,labels:m.items.map(x=>x.label),shot:sh});
  await pg.evaluate(()=>{ try{ setHubMenuOpen(false); }catch(e){ const hm=document.getElementById('hubMenu'); if(hm) hm.classList.remove('open'); } });
}

/* the mail window / screen, the tab `tab` showing: header, tabs, X, list, rows */
const mailProbe=pg=>pg.evaluate(()=>{ const host=document.getElementById('mail'), body=document.getElementById('mailBody'), hdr=host.querySelector(':scope > .hdrbox')||host.querySelector(':scope > .titlebar'), tabs=document.getElementById('mailTabs');
  const x=host.querySelector('.popoutClose')||host.querySelector(':scope > .backbtn'), br=SL.R(body), V=SL.V();
  const rows=[...body.querySelectorAll('.mailrow')].filter(e=>SL.vis(e)).map(e=>{ const r=SL.R(e); return {r,whole:r.y>=br.y-1&&r.b<=br.b+1&&r.y<br.b}; });
  const first=body.querySelector('.mailrow'); let sc=null; for(let e=first;e&&e!==document.body;e=e.parentElement){ const cs=getComputedStyle(e); if(/auto|scroll/.test(cs.overflowY)&&e.scrollHeight>e.clientHeight+1){ sc=e.id||e.className; break; } }
  const t=first&&first.querySelector('.mtitle'), s=first&&first.querySelector('.msum');
  return {view:V,box:SL.R(host),hostScroll:host.scrollTop,header:SL.R(hdr),headerBg:hdr?getComputedStyle(hdr).backgroundImage.slice(0,60)+' '+getComputedStyle(hdr).backgroundColor:null,tabs:SL.R(tabs),x:x?SL.R(x):null,xFront:x?SL.front(x):false,
    body:br,bodyScroll:{top:body.scrollTop,sh:body.scrollHeight,ch:body.clientHeight,oy:getComputedStyle(body).overflowY},scroller:sc,rows:rows.length,whole:rows.filter(r=>r.whole).length,rowH:rows.slice(0,3).map(r=>r.r.h),
    font:t?{title:parseFloat(getComputedStyle(t).fontSize),sum:s?parseFloat(getComputedStyle(s).fontSize):0}:null,empty:(()=>{ const e=body.querySelector('.mailempty'); return e?SL.R(e):null; })(),
    onScreen:{header:SL.inView(hdr,1),tabs:SL.inView(tabs,1),x:x?SL.inView(x,1):false}}; });
const same=(a,b)=>!!a&&!!b&&Math.abs(a.x-b.x)<=1&&Math.abs(a.y-b.y)<=1&&Math.abs(a.w-b.w)<=1&&Math.abs(a.h-b.h)<=1;

async function tabCheck(pg,S,tab,mode){
  await press(pg,S,'#mailTabs .tab[data-t="'+tab+'"]'); await settle(pg,600);
  const a=await mailProbe(pg); const s1=await shot(pg,S.tag+' '+mode+' Mail '+tab+' top');
  await pg.evaluate(()=>{ const b=document.getElementById('mailBody'); b.scrollTop=b.scrollHeight; }); await settle(pg,500);
  const b=await mailProbe(pg); const s2=await shot(pg,S.tag+' '+mode+' Mail '+tab+' scrolled to the end');
  await pg.evaluate(()=>{ document.getElementById('mailBody').scrollTop=0; }); await H.wait(200);
  const fixed=same(a.header,b.header)&&same(a.tabs,b.tabs)&&(!a.x||same(a.x,b.x))&&b.onScreen.header&&b.onScreen.tabs&&b.onScreen.x;
  C.ok(a.scroller==='mailBody'&&b.bodyScroll.top>0&&b.hostScroll===0&&fixed,
    S.tag+' '+mode+' '+tab+': only the list scrolls (scroller '+a.scroller+', list '+b.bodyScroll.top+' px down) - the header, the tab row and the X stay put and on screen',
    {before:{header:a.header,tabs:a.tabs,x:a.x},after:{header:b.header,tabs:b.tabs,x:b.x,hostScroll:b.hostScroll,onScreen:b.onScreen},list:b.bodyScroll,shot:[s1,s2]});
  const order=a.header&&a.tabs&&a.body&&a.header.b<=a.tabs.y+1&&a.tabs.b<=a.body.y+1;
  const xIn=!!a.x&&a.x.y>=a.header.y-2&&a.x.b<=a.header.b+2&&a.xFront;
  C.ok(order&&xIn&&a.header.y-a.box.y<=14,S.tag+' '+mode+' '+tab+': a solid header bar at the very top ('+Math.round(a.header.y-a.box.y)+' px from the window edge, '+a.header.h+' px tall) with the X in it, the tab row right under it, then the list',
    {box:a.box,header:a.header,bg:a.headerBg,tabs:a.tabs,x:a.x,xFront:a.xFront,body:a.body});
  const minWhole=S.h<=480?5:6;
  C.ok(a.whole>=minWhole&&a.rowH.every(h=>h<=46)&&!!a.font&&a.font.title>=12&&a.font.sum>=11,
    S.tag+' '+mode+' '+tab+': '+a.whole+' whole mails on screen (of '+a.rows+'; at least '+minWhole+'), rows '+a.rowH.join('/')+' px tall, text '+(a.font?a.font.title+' / '+a.font.sum:'?')+' px',
    {whole:a.whole,rows:a.rows,rowH:a.rowH,font:a.font,body:a.body});
  return a;
}

async function mailCheck(pg,S){
  const seeded=await seedMail(pg,S.h>480?30:10);   /* 10 on a phone (the 5-rows bar); 30 where 10 rows fit without scrolling */ console.log('  INFO   '+S.tag+' seeded mail: '+seeded);
  await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} show('home'); }); await settle(pg,800); await H.clean(pg);
  await press(pg,S,'#menuBtn'); await settle(pg,600);
  const how=await press(pg,S,'#hubMenu .mitem[data-nav="mail"]');
  await pg.waitForFunction(()=>{ const m=document.getElementById('mail'); return m&&m.classList.contains('popout')&&m.classList.contains('active')&&document.querySelector('#mailBody .mailrow'); },null,{timeout:15000}).catch(()=>{}); await settle(pg,900);
  /* the dev panel's box: 1280x800 fitted inside the screen, centred */
  const box=await pg.evaluate(()=>{ const m=document.getElementById('mail'), P=m.parentElement, A=SL.R(P), s=Math.min(P.clientWidth/1280,P.clientHeight/800), w=1280*s, h=800*s; return {want:{x:A.x+(A.w-w)/2,y:A.y+(A.h-h)/2,w,h},got:SL.R('#mail'),area:A,view:SL.V()}; });   /* the game area Mail opens over (a tablet letterboxes it) */
  const near=(p,q)=>Math.abs(p-q)<=3;
  C.ok(near(box.got.x,box.want.x)&&near(box.got.y,box.want.y)&&near(box.got.w,box.want.w)&&near(box.got.h,box.want.h),
    S.tag+' Mail (MENU > Mail, '+how+') opens at the dev panel\'s size: '+Math.round(box.got.w)+' x '+Math.round(box.got.h)+' at '+Math.round(box.got.x)+','+Math.round(box.got.y)+' (want '+Math.round(box.want.w)+' x '+Math.round(box.want.h)+')',box);
  for(const tab of TABS) await tabCheck(pg,S,tab,'window');
  /* Mines: open a row, Watch, Share */
  await press(pg,S,'#mailTabs .tab[data-t="mines"]'); await settle(pg,500);
  await pg.evaluate(()=>{ window.__mw=[]; window.__ms=[]; watchBattle=function(b){ window.__mw.push(b&&b.oppName||'?'); }; shareBattle=function(b){ window.__ms.push(b&&b.oppName||'?'); }; });
  const want=await pg.evaluate(()=>{ const m=G.mail.mines[0], d=mailReplayForDisplay(m); return {opp:d&&d.oppName,text:mailDisplayText(m,'mines')}; });
  await press(pg,S,'#mailBody .mailrow:first-child .mline'); await settle(pg,500);
  const op=await pg.evaluate(()=>{ const r=document.querySelector('#mailBody .mailrow'), d=r.querySelector('.mdet'), b=r.querySelector('.mbody'), l=r.querySelector('.mline');
    return {open:r.classList.contains('open'),aria:l.getAttribute('aria-expanded'),det:SL.vis(d),body:SL.txt(b),bodyOn:SL.inView(b,1),sub:SL.txt(r.querySelector('.msub')),from:SL.txt(r.querySelector('.mfrom'))}; });
  const s1=await shot(pg,S.tag+' Mail mines row opened');
  C.ok(op.open&&op.aria==='true'&&op.det&&op.bodyOn&&op.body.length>20,S.tag+' tap a mail row: its full text opens under it ("'+op.body.slice(0,60)+'")',op);
  await press(pg,S,'#mailBody .mailrow:first-child .mline'); await settle(pg,400);
  const cl=await pg.evaluate(()=>{ const r=document.querySelector('#mailBody .mailrow'); return {open:r.classList.contains('open'),det:SL.vis(r.querySelector('.mdet'))}; });
  C.ok(!cl.open&&!cl.det,S.tag+' tap it again: it closes',cl);
  const btn=await pg.evaluate(()=>{ const w=document.querySelector('#mailBody .mailrow:first-child [data-battle]'), s=document.querySelector('#mailBody .mailrow:first-child [data-mshare]');
    return {watch:w?{box:SL.R(w),front:SL.front(w),on:SL.inView(w,1),aria:w.getAttribute('aria-label')}:null,share:s?{box:SL.R(s),front:SL.front(s),on:SL.inView(s,1),aria:s.getAttribute('aria-label')}:null}; });
  const hw=await press(pg,S,'#mailBody .mailrow:first-child [data-battle]'); await H.wait(400);
  const hs=await press(pg,S,'#mailBody .mailrow:first-child [data-mshare]'); await H.wait(400);
  const got=await pg.evaluate(()=>({watch:window.__mw.slice(),share:window.__ms.slice(),open:document.querySelector('#mailBody .mailrow').classList.contains('open')}));
  C.ok(!!btn.watch&&!!btn.share&&btn.watch.front&&btn.share.front&&btn.watch.on&&btn.share.on&&btn.watch.box.w>=26&&btn.share.box.w>=26&&got.watch.length===1&&got.share.length===1&&got.watch[0]===want.opp&&got.share[0]===want.opp&&!got.open,
    S.tag+' Watch ('+hw+') plays and Share ('+hs+') shares that mail\'s fight ("'+want.opp+'"), both on the row, '+(btn.watch?btn.watch.box.w+' px':'?')+' buttons; tapping them does not open the row',{btn,got,want:want.opp});
  /* compact empty state */
  await pg.evaluate(()=>{ G.mail.mines=[]; renderMail(); }); await settle(pg,400);
  const em=await mailProbe(pg); const s3=await shot(pg,S.tag+' Mail mines empty');
  C.ok(!!em.empty&&em.empty.h<=70&&em.onScreen.header&&em.onScreen.tabs,S.tag+' empty Mines tab: a compact empty note ('+(em.empty?em.empty.h:'?')+' px tall)',{empty:em.empty,shot:s3});
  await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} }); await settle(pg,400);
  /* the full Mail screen */
  await seedMail(pg,S.h>480?30:10); await pg.evaluate(()=>{ show('mail'); }); await settle(pg,900);
  await tabCheck(pg,S,'war','full screen');
  await pg.evaluate(()=>{ show('home'); }); await settle(pg,500);
}

async function mailRefreshProof(port){
  const fs=require('node:fs'), path=require('node:path');
  const candidate=fs.readFileSync(path.join(H.ROOT,'emberweave-heroes.html'),'utf8').replace(/\r\n/g,'\n');
  // Both pages use this checkout's build. Only the three Mail scroll changes
  // are removed from the control page.
  const controlEdits=[
    /^  const keepScroll=b\.dataset\.category===mailTab[\s\S]*?^  const anchorTop=anchor\?anchor\.ewGameRect\(\)\.top:0;\n/gm,
    / data-mail-id="\$\{escAttr\(rptId\(m\)\)\}"/g,
    /^  if\(keepScroll\)\{[\s\S]*?^  \}\n/gm,
  ];
  let baseline=candidate;
  for(const edit of controlEdits){
    if([...baseline.matchAll(edit)].length!==1) throw Error('Expected one Mail scroll change for '+edit);
    baseline=baseline.replace(edit,'');
  }
  for(const S of [H.SIZES.phone,H.SIZES.desktop]){
    for(const before of [true,false]){
      const pg=await H.game(port,{w:S.w,h:S.h,touch:S.touch,playHTML:before?baseline:undefined});
      try{
        await seedMail(pg,30);
        await pg.evaluate(()=>{
          G.mail.inbox.forEach((m,i)=>{m.subj='Seeded report '+(i+1);});
          mailTab='inbox'; show('mail'); renderMail();
          const body=document.getElementById('mailBody'); body.scrollTop=189;
        });
        const initial=await shot(pg,S.tag+' '+(before?'baseline':'fixed')+' before arrival');
        const result=await pg.evaluate(()=>{
          const body=document.getElementById('mailBody');
          const top=body.ewGameRect().top, row=[...body.querySelectorAll('.mline')].find(n=>n.ewGameRect().bottom>top);
          const id=rptId(G.mail.inbox[+row.dataset.mopen]), start=row.ewGameRect().top;
          const size=()=>{const e=document.getElementById('mail').ewGameRect();return [e.width,e.height];};
          const initialSize=size();
          for(let i=0;i<3;i++) addMail('inbox',{from:'Emberweave Team',subj:'Just arrived '+i,body:'A fresh report arrived while the player was reading.',t:Date.now()+i});
          renderMail();
          const current=[...body.querySelectorAll('.mline')].find(n=>rptId(G.mail.inbox[+n.dataset.mopen])===id);
          return {moved:current?current.ewGameRect().top-start:null,initialSize,afterSize:size()};
        });
        const after=await shot(pg,S.tag+' '+(before?'baseline':'fixed')+' after arrival');
        const moved=result.moved!==null&&Math.abs(result.moved)>1;
        C.ok(result.moved!==null && (before?moved:!moved),S.tag+' '+(before?'unmodified Mail reproduces the jump':'candidate keeps the chosen row'),{...result,initial,after});
        C.ok(JSON.stringify(result.initialSize)===JSON.stringify(result.afterSize)&&pg._errs.length===0,S.tag+' Mail outer dimensions unchanged and no page errors',pg._errs);
      } finally { await pg._ctx.close(); }
    }
  }
}

(async()=>{
  let pg=null;
  const {file}=H.seedDB(HEROES); const s=await H.server(file);
  try{
    await mailRefreshProof(s.port);
    for(const S of SIZES){
      try{
        pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch}); await H.prep(pg);
        for(const [nm,fn] of [['MENU',()=>menuCheck(pg,S)],['Mail',()=>mailCheck(pg,S)]]){ try{ await fn(); }catch(e){ C.ok(false,S.tag+' '+nm+': ran to the end',String(e&&e.stack||e).slice(0,500)); await shot(pg,S.tag+' '+nm+' stopped'); } }
        C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      }finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} pg=null; }
    }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
