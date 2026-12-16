'use strict';
/* Phil 16 Dec 2026: "i want you to add in the settings somewhere, Skip all future Dialogue" - and "Make sure the settings isn't a mess".
   Settings > General > Feature guides: "Skip all future dialogue" (off by default, G.ftutOff in the account's cloud save). In a real browser on this
   checkout's server (temp DB, seeded signed-in player):
   - Skip off: a building's guide talk shows (control); its Skip marks it seen.
   - The Settings switch: in the Feature guides card, off by default, the same row look as the other Settings rows (height, font, check box),
     nothing cut off or past the card's edge, the hint readable (not the background colour); clicking it turns skipping on.
   - Skip on: Arena, Dungeon, Temple, Academy, Market, Wishing Pool, Heroes and the XP potion tab open with NO guide; nothing is marked seen;
     tutorial flags, rewards, gold and diamonds are unchanged.
   - Scripted talks (Bonus 1-3): skip on hands straight back to the game exactly like pressing Skip (the same callbacks run, the same
     coach steps end up done, the result talk is marked done the same way) - nothing stays locked.
   - A talk already on screen when skipping turns on stays until the next Next / Skip, which closes it as Skip.
   - Turning it off again: an unseen guide shows again.
   - Persistence: the choice is in the server's cloud save, survives a reload, and a fresh device (new browser, same account) gets it.
   - Shots: Settings before / after at phone 857x396 + 780x360 and PC 960x540 + 1280x720 (SKIPDLG_SHOTS=<dir> writes files; every shot is also
     printed as an "@@SHOT <name> <base64 jpeg>" line so a cluster run brings it back in the job output).
   Every check prints what it measured. Exit 0 = all passed. */
const fs=require('fs'), path=require('path');
const H=require('./helpers/screens-1450.js');
const C=H.checker('test_skip_dialogue_1216.js');
const SHOTS=process.env.SKIPDLG_SHOTS||'';
const HEROES={vael:60,vireo:60,sylthaine:60,vex:60,lumi:60};

const barOf=pg=>pg.evaluate(()=>{ const b=document.getElementById('ftutBar'); return b?{guide:b.dataset.guide,line:+b.dataset.line,step:(b.querySelector('.ftut-step')||{}).textContent||''}:null; });
async function waitBar(pg,ms){ const end=Date.now()+ms; while(Date.now()<end){ const b=await barOf(pg); if(b) return b; await H.wait(200); } return null; }
async function bootWait(p){ for(let i=0;i<60;i++){ const r=await p.evaluate(()=>{ const sp=document.querySelector('.splashPlay'); if(sp) sp.click(); return typeof G==='object'&&typeof _cloudReady!=='undefined'&&!!_cloudReady; }).catch(()=>false); if(r) return true; await H.wait(1000); } return false; }
const tutState=pg=>pg.evaluate(()=>JSON.stringify({tutRewarded:G.tutRewarded||{},tutDone:!!G.tutDone,tutSkipped:!!G.tutSkipped,tutStarted:!!G.tutStarted,
  tutFocusStep:G.tutFocusStep||null,b13:G.tutB13Guided||0,gold:G.gold|0,gems:G.gems|0,xpPotions:G.xpPotions||{}}));
/* the screens that have a guide talk; each opens from town */
const OPEN={
  arena:()=>show('arena'), dungeon:()=>show('dungeon'), temple:()=>show('temple'), tech:()=>show('tech'), market:()=>show('market'), wishing:()=>show('wishing'),
  heroes:()=>{ closePopout(); show('heroesPanel'); },
  xp:()=>{ G.xpPotions=Object.assign({minor:3},G.xpPotions||{}); detailHero='vael'; heroTab='stats'; show('heroDetail'); }};
async function openScreen(pg,k){ await pg.evaluate(()=>{ if(FTUT.cur) ftutEnd(false); try{ closePopout(); }catch(e){} show('home'); }); await H.wait(300);
  await pg.evaluate(`(${OPEN[k].toString()})()`); }

async function openSettings(pg){ await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} setTab='general'; show('settings'); }); await H.wait(700);
  await pg.evaluate(()=>{ document.querySelectorAll('#patchNotesOv,#tutOffer').forEach(n=>n.remove()); const r=document.getElementById('setSkipDialogue'); if(r) r.scrollIntoView({block:'center'}); }); await H.wait(250); }

/* the switch row against the other Settings rows (Mute all = the same kind of row: a check box and a label) */
const ROWCHK=`(()=>{ const cb=document.getElementById('setSkipDialogue'); if(!cb) return {missing:true};
  const row=cb.closest('.set-row'), lab=cb.closest('label'), sec=row.closest('.set-sec'), hint=document.getElementById('setSkipDialogueHint');
  const ref=document.getElementById('snd_mute'), refRow=ref&&ref.closest('.set-row'), refLab=ref&&ref.closest('label');
  const R=e=>{ const r=e.getBoundingClientRect(); return {l:Math.round(r.left),t:Math.round(r.top),r:Math.round(r.right),b:Math.round(r.bottom),w:Math.round(r.width),h:Math.round(r.height)}; };
  const cs=e=>getComputedStyle(e), rgb=s=>(s.match(/[\\d.]+/g)||[]).slice(0,3).map(Number);
  const bgOf=e=>{ for(let n=e;n;n=n.parentElement){ const c=cs(n).backgroundColor; if(c&&!/rgba\\(0, 0, 0, 0\\)|transparent/.test(c)) return c; } return 'rgb(0, 0, 0)'; };
  const dist=(a,b)=>{ const x=rgb(a),y=rgb(b); return Math.round(Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2])); };
  const pane=row.closest('.set-pane');
  return {head:(sec.querySelector('.set-h')||{}).textContent||'', label:lab.textContent.trim(), hint:hint?hint.textContent.trim():'', checked:cb.checked,
    replayInCard:!!sec.querySelector('#setFtutReplay'), order:[...sec.querySelectorAll('#setSkipDialogue,#setSkipDialogueHint,#setFtutReplay')].map(e=>e.id),
    row:R(row), lab:R(lab), cb:R(cb), sec:R(sec), hintR:hint?R(hint):null, refRow:refRow?R(refRow):null, refCb:ref?R(ref):null,
    font:[cs(lab).fontSize,cs(lab).fontFamily,cs(lab).fontWeight].join('|'), refFont:refLab?[cs(refLab).fontSize,cs(refLab).fontFamily,cs(refLab).fontWeight].join('|'):'',
    rowCls:row.className, refRowCls:refRow?refRow.className:'', labCls:lab.className, refLabCls:refLab?refLab.className:'',
    clipped:lab.scrollWidth>lab.clientWidth+1||row.scrollWidth>row.clientWidth+1||(hint&&hint.scrollWidth>hint.clientWidth+1),
    paneOverflowX:pane?pane.scrollWidth>pane.clientWidth+1:false,
    labContrast:dist(cs(lab).color,bgOf(lab)), hintContrast:hint?dist(cs(hint).color,bgOf(hint)):0,
    scroll:(()=>{ for(let n=row.parentElement;n;n=n.parentElement){ const o=cs(n).overflowY; if(n.scrollHeight>n.clientHeight+2) return {tag:n.className||n.id||n.tagName,o,ok:/auto|scroll/.test(o)}; } return {tag:'none',ok:true}; })(),
    vw:innerWidth, vh:innerHeight}; })()`;

async function shot(pg,name){ try{ const buf=await pg.screenshot({type:'jpeg',quality:62});
    if(SHOTS){ fs.mkdirSync(SHOTS,{recursive:true}); fs.writeFileSync(path.join(SHOTS,name+'.jpg'),buf); }
    console.log('@@SHOT '+name+' '+buf.toString('base64')); }catch(e){ console.log('  (shot '+name+' failed: '+e.message+')'); } }

/* the same Settings card as live v1540, for the "before" shots: this checkout's page with the old row put back */
const NEW_ROWS=/<div class="set-row"><label class="set-chk"><input type="checkbox" id="setSkipDialogue"[^\n]*\r?\n\s*<div class="set-data" id="setSkipDialogueHint">[^\n]*<\/div>\r?\n/;
const OLD_ROW='<div class="set-row"><label class="set-chk"><input type="checkbox" id="setFtutOn" ${G.ftutOff?\'\':\'checked\'}> ${t(\'ftut.set_on\')}</label></div>\r\n';

async function settingsShots(srv,before){
  const page=fs.readFileSync(path.join(H.ROOT,'emberweave-heroes.html'),'utf8'); const old=before?page.replace(NEW_ROWS,()=>OLD_ROW):null;
  if(before) C.ok(old!==page&&old.includes('id="setFtutOn"'),'before page: the live v1540 Feature guides row is put back for the "before" shots');
  for(const [w,h,touch,tag] of [[857,396,true,'phone-857x396'],[780,360,true,'phone-780x360'],[960,540,false,'pc-960x540'],[1280,720,false,'pc-1280x720']]){
    const b=await H.browser(); const ctx=await b.newContext(Object.assign({viewport:{width:w,height:h},locale:'en-US'},touch?{hasTouch:true,isMobile:true}:{}));
    await ctx.addInitScript(([tok,uid])=>{ try{ localStorage.setItem('ew_acc',JSON.stringify({token:tok,name:'Screen Check',rank:1,coins:0,id:uid,created:Date.now()-1000})); localStorage.setItem('ew_lang','en'); localStorage.setItem('ew_guest_step_'+uid,'1'); }catch(e){}
      window.AudioContext=undefined; window.webkitAudioContext=undefined; },[H.TOKEN,H.UID]);
    const pg=await ctx.newPage(); const errs=[]; pg.on('pageerror',e=>errs.push(String(e.message))); pg.on('dialog',d=>d.dismiss().catch(()=>{}));
    await pg.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
    if(before) await pg.route(/\/play(\?.*)?$/,r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:old}));
    await pg.goto(srv.base+'/play',{waitUntil:'domcontentloaded',timeout:180000});
    await pg.waitForFunction(()=>typeof renderSettings==='function'&&typeof api==='function'&&typeof LANG==='object',null,{timeout:180000});
    await H.wait(1500); await pg.evaluate(()=>{ const p=document.querySelector('.splashPlay'); if(p) p.click(); }); await H.wait(1000);
    await pg.evaluate(async()=>{ G.tutSkipped=true; G.tutDone=true; G.ftutOff=false; try{_whatsNewDone=true;}catch(e){} document.querySelectorAll('#tutOffer,#patchNotesOv').forEach(n=>n.remove()); try{ await ledgerSync(); }catch(e){} G.ftutOff=false; });
    await H.clean(pg);
    await pg.evaluate(()=>{ setTab='general'; show('settings'); }); await H.wait(900); await pg.evaluate(()=>document.querySelectorAll('#patchNotesOv').forEach(n=>n.remove()));
    const name=(before?'before':'after')+'-'+tag;
    await shot(pg,name+'-top');
    await pg.evaluate(()=>{ const r=document.getElementById(document.getElementById('setSkipDialogue')?'setSkipDialogue':'setFtutOn'); if(r) r.scrollIntoView({block:'center'}); }); await H.wait(300);
    await shot(pg,name+'-guides');
    if(!before){ const r=await pg.evaluate(ROWCHK);
      C.ok(!r.missing&&r.checked===false,tag+': the switch is in Settings > General and OFF by default',{checked:r.checked});
      C.ok(r.label==='Skip all future dialogue'&&/^Hero talks/.test(r.hint),tag+': label + one-line hint',{label:r.label,hint:r.hint});
      C.ok(r.replayInCard&&r.order.join()==='setSkipDialogue,setSkipDialogueHint,setFtutReplay',tag+': grouped in the Feature guides card ("'+r.head.trim()+'"), above Replay all guides',r.order);
      C.ok(r.rowCls===r.refRowCls&&r.labCls===r.refLabCls&&r.font===r.refFont,tag+': same row / label classes and font as the Mute all row',{row:r.rowCls,lab:r.labCls,font:r.font,ref:r.refFont});
      C.ok(r.refRow&&Math.abs(r.row.h-r.refRow.h)<=1&&r.refCb&&r.cb.w===r.refCb.w&&r.cb.h===r.refCb.h,tag+': same row height and check box size as Mute all',{row:r.row.h,ref:r.refRow&&r.refRow.h,cb:[r.cb.w,r.cb.h],refCb:r.refCb&&[r.refCb.w,r.refCb.h]});
      C.ok(!r.clipped&&!r.paneOverflowX&&r.row.l>=r.sec.l&&r.row.r<=r.sec.r&&r.hintR.l>=r.sec.l&&r.hintR.r<=r.sec.r&&r.hintR.b<=r.sec.b,tag+': nothing cut off or past the card edge',{row:r.row,hint:r.hintR,card:r.sec});
      C.ok(r.refRow&&r.row.l-r.sec.l>=r.refRow.l-r.sec.l&&r.sec.r-r.row.r>=r.sec.r-r.refRow.r&&r.hintR.l>=r.row.l,tag+': the row keeps the same gap to the card frame as Mute all',{row:[r.row.l-r.sec.l,r.sec.r-r.row.r],ref:r.refRow&&[r.refRow.l-r.sec.l,r.sec.r-r.refRow.r]});
      C.ok(r.scroll.ok,tag+': a Settings page taller than the screen scrolls (no row pushed off-screen)',r.scroll);
      C.ok(r.labContrast>=120&&r.hintContrast>=80,tag+': label and hint readable against their background (colour distance)',{label:r.labContrast,hint:r.hintContrast});
      C.ok(r.row.t>=0&&r.hintR.b<=r.vh,tag+': the row and hint scroll fully on screen',{row:r.row.t,hintBottom:r.hintR.b,vh:r.vh}); }
    C.ok(errs.length===0,(before?'before ':'after ')+tag+': no page errors',errs.slice(0,3));
    await ctx.close(); } }

(async()=>{ let srv=null, seed=null;
  try{
    seed=H.seedDB(HEROES,u=>{ u.led.camp.cleared=45; u.led.gems=5000; });
    srv=await H.server(seed.file);
    const pg=await H.game(srv.port,{w:844,h:390,touch:true});
    await pg.evaluate(()=>{ G.ftutOff=false; G.ftutSeen={}; G.tutDone=true; G.tutSkipped=true; try{_whatsNewDone=true;}catch(e){} saveG(); }); await H.clean(pg);

    /* 1. control: skip off - a guide shows; Skip marks it seen */
    await openScreen(pg,'arena'); const b0=await waitBar(pg,8000);
    C.ok(b0&&b0.guide==='arena','skip OFF: the Arena guide talk shows (control)',b0);
    if(b0){ await pg.click('#ftutBar .ftut-skip'); await H.wait(400); }
    C.ok(await pg.evaluate(()=>!document.getElementById('ftutBar')&&!!(G.ftutSeen&&G.ftutSeen.arena)),'skip OFF: Skip closes it and marks it seen');
    await pg.evaluate(()=>{ G.ftutSeen={}; saveG(); });

    /* 2. the switch in Settings: off by default; a click turns skipping on */
    await openSettings(pg);
    const s0=await pg.evaluate(()=>{ const cb=document.getElementById('setSkipDialogue'); return {has:!!cb,checked:cb&&cb.checked,off:!!G.ftutOff,old:!!document.getElementById('setFtutOn')}; });
    C.ok(s0.has&&!s0.checked&&!s0.off&&!s0.old,'Settings shows "Skip all future dialogue" unticked (one switch, the old "Show a short guide" box is gone)',s0);
    await pg.click('#setSkipDialogue'); await H.wait(300);
    C.ok(await pg.evaluate(()=>G.ftutOff===true&&document.getElementById('setSkipDialogue').checked),'clicking it turns Skip all future dialogue ON');

    /* 3. skip on: no guide on any building / hero screen; nothing marked seen; tutorial state and rewards unchanged */
    const t0=await tutState(pg);
    for(const k of Object.keys(OPEN)){ await openScreen(pg,k); const b=await waitBar(pg,2600); C.ok(!b,'skip ON: '+k+' opens with no guide talk',b||'none'); }
    await pg.evaluate(()=>show('home')); await H.wait(300);
    const t1=await tutState(pg), seen1=await pg.evaluate(()=>Object.keys(G.ftutSeen||{}));
    C.ok(t1===t0,'skip ON: tutorial flags, rewards, gold, diamonds and potions unchanged',t1===t0?'same':{before:t0,after:t1});
    C.ok(seen1.length===0,'skip ON: no guide marked seen (they stay unseen for later)',seen1);

    /* 4. scripted talks (Bonus 1-3): skip on = exactly what Skip does */
    const script=await pg.evaluate(async()=>{ const out={};
      const run=async(on)=>{ G.ftutOff=on; let done=0; const coach={}; const r={};
        ftutScript('bonus13a',()=>document.getElementById('app'),()=>{ done++; }); await new Promise(x=>setTimeout(x,300));
        r.barWhile=!!document.getElementById('ftutBar'); const sk=document.querySelector('#ftutBar .ftut-skip'); if(sk) sk.click(); await new Promise(x=>setTimeout(x,200));
        r.done=done; r.barAfter=!!document.getElementById('ftutBar');
        /* the Bonus 1-3 coach steps (pick / roads / boon): the step must end up done and the dialog slot free, so the glow and buttons unlock */
        for(const st of ['pick','roads','boon']){ const host=document.createElement('div'); host.id=st==='pick'||st==='roads'?'gsplitPicker':'b13tmp'; host.style.cssText='position:fixed;inset:0;'; document.body.appendChild(host);
          let fin=0; bonus13Bubble(coach,[st],()=>{ fin=1; coach[st]=true; }); await new Promise(x=>setTimeout(x,250)); const s=document.querySelector('#ftutBar .ftut-skip'); if(s) s.click(); await new Promise(x=>setTimeout(x,200));
          r[st]={fin,step:!!coach[st],dialogFree:!coach.dialog}; host.remove(); }
        /* the result talk marks itself done through its own callback (ftutMark) */
        delete G.ftutSeen.bonus13f; ftutScript('bonus13f',()=>document.getElementById('app'),()=>ftutMark('bonus13f')); await new Promise(x=>setTimeout(x,250));
        const s2=document.querySelector('#ftutBar .ftut-skip'); if(s2) s2.click(); await new Promise(x=>setTimeout(x,200)); r.resultSeen=!!G.ftutSeen.bonus13f; delete G.ftutSeen.bonus13f;
        return r; };
      out.off=await run(false); out.on=await run(true); G.ftutOff=true; return out; });
    C.ok(script.off.barWhile&&script.off.done===1,'skip OFF: the Bonus 1-3 talk shows, and its Skip hands back to the game once',script.off);
    C.ok(!script.on.barWhile&&script.on.done===1&&!script.on.barAfter,'skip ON: no Bonus 1-3 talk, and the game gets the same hand-back once',script.on);
    C.ok(['pick','roads','boon'].every(s=>JSON.stringify(script.on[s])===JSON.stringify(script.off[s])&&script.on[s].fin&&script.on[s].step&&script.on[s].dialogFree),'skip ON: every Bonus 1-3 coach step ends done with the talk slot free, the same as Skip',{on:script.on,off:script.off});
    C.ok(script.on.resultSeen===script.off.resultSeen&&script.on.resultSeen===true,'skip ON: the Bonus 1-3 result talk is marked done the same as Skip',{on:script.on.resultSeen,off:script.off.resultSeen});

    /* 5. off again: an unseen guide shows again; then a talk already up when skipping turns on closes on its next Next, as Skip */
    await openSettings(pg); await pg.click('#setSkipDialogue'); await H.wait(300);
    C.ok(await pg.evaluate(()=>G.ftutOff===false&&!document.getElementById('setSkipDialogue').checked),'clicking it again turns skipping OFF');
    await openScreen(pg,'dungeon'); const b2=await waitBar(pg,8000);
    C.ok(b2&&b2.guide==='dungeon','skip OFF again: the unseen Dungeon guide shows again',b2);
    if(b2){ await pg.evaluate(()=>{ G.ftutOff=true; }); await H.wait(1500); const b3=await barOf(pg);
      C.ok(b3&&b3.guide==='dungeon'&&b3.line===b2.line,'a talk already on screen stays up when skipping turns on (until the next tap)',b3);
      await pg.click('#ftutBar .ftut-next'); await H.wait(400);
      C.ok(await pg.evaluate(()=>!document.getElementById('ftutBar')&&!!(G.ftutSeen&&G.ftutSeen.dungeon)),'its next Next closes it, as Skip (marked seen)');
      await openScreen(pg,'temple'); C.ok(!(await waitBar(pg,2600)),'and no further guide opens'); }

    /* 6. persistence: the server cloud save, a reload, a fresh device */
    await openSettings(pg); const ck=await pg.evaluate(()=>document.getElementById('setSkipDialogue').checked);
    C.ok(ck===true,'Settings shows the switch ON when skipping is on');
    await pg.evaluate(()=>flushCloud()); await H.wait(2500);
    const cloud=await srv.api('/api/profile'); let sv=null; try{ sv=JSON.parse(cloud.body.profile.roster.__save).ftutOff; }catch(e){ sv='err '+e.message; }
    C.ok(sv===true,'the choice is in the account\'s server cloud save',sv);
    await pg.reload({waitUntil:'domcontentloaded'}); C.ok(await bootWait(pg),'reload: the account save loads'); await H.wait(1500);
    C.ok(await pg.evaluate(()=>G.ftutOff===true),'after a reload skipping is still on');
    await pg._ctx.close();
    { const b=await H.browser(); const ctx=await b.newContext({viewport:{width:1280,height:720}});   /* a fresh device: empty storage, the same account */
      await ctx.addInitScript(([tok,uid])=>{ try{ if(!localStorage.getItem('ew_acc')) localStorage.setItem('ew_acc',JSON.stringify({token:tok,name:'Screen Check',rank:1,coins:0,id:uid,created:Date.now()-1000})); }catch(e){} window.AudioContext=undefined; window.webkitAudioContext=undefined; },[H.TOKEN,H.UID]);
      const p2=await ctx.newPage(); await p2.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
      await p2.goto(srv.base+'/play',{waitUntil:'domcontentloaded',timeout:180000});
      C.ok(await bootWait(p2),'fresh device: the account save loads'); await H.wait(1500);
      const f=await p2.evaluate(()=>({off:G.ftutOff===true,local:(()=>{ try{ return !!localStorage.getItem('ew_acc'); }catch(e){ return false; } })()}));
      C.ok(f.off,'a fresh device signed in to the same account has skipping on',f);
      await ctx.close(); }

    /* 7. Settings before / after shots and the row-look checks at the four sizes (skipping off, the default look) */
    await srv.api('/api/profile');
    await settingsShots(srv,true);
    await settingsShots(srv,false);
  }catch(e){ console.log('  ✗ test crashed: '+(e&&e.stack||e)); C.ok(false,'test ran to the end'); }
  finally{ await H.closeBrowser(); if(srv) await srv.stop(); try{ if(seed) fs.rmSync(seed.dir,{recursive:true,force:true}); }catch(e){} C.done(); }
})();
