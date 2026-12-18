'use strict';
/* v1571 release shots for Phil (Phil 1 Oct rule, OK 18 Dec: "Yes 1 oct rule"). Phone 2340x1080 (891x411 CSS at 2.625x) and PC 1280x720,
   the Mines mail in the pop-out and full screen, the top report as its Mail-list row and opened:
     1. the ATTACKER's mail: another player holds a mine (1 hero); our 5 heroes attack it, win on landing, then Retreat from the Marches
        window - the Mines report says what came home and "+N captured" (row) / "captured from <name>" (body);
     2. the beaten HOLDER's mail: we hold a mine with 1 hero; the other player attacks it with 5 and wins - our squad is sent home with
        nothing, the notice + the Mines report say "Lost N to <name>" (row) / what they had mined was taken (body).
   A real server (5 s test marches, a 10-minute gather so the hold is long), the game's own startMine / Retreat / march sync / mail paths.
   Shots come back as SHOT64 lines (the cluster slot is wiped after the run). Run: node tests/shots_mine_capture_1571.js */
const fs=require('fs'),crypto=require('crypto');
const H=require('./helpers/screens-lockdown.js');
const test='shots_mine_capture_1571.js';
const C=H.checker(test), shot=H.shooter(test);
const SIZES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:1280,h:720,touch:false,tag:'PC 1280x720'}];
const Q={quality:84};
const UID='screens-1450-user', FOE='shots-1571-foe', FOE_TOKEN='shots-1571-foe-token', FOE_NAME='Kael Rust';
const HEROES={konwu:60,vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
const ATTACK=['vael','aureth','sylthaine','vireo','brannus'], HOLD1=[['calypsa'],['lumi']];   // our 1-hero holder: a fresh hero per size
const FOE_HOLD=[['konwu'],['lumi']], FOE_ATTACK=[['dandra','grosk','umbris','aureth','vireo'],['dandra','grosk','umbris','aureth','vireo']];

async function openWorld(pg,S){
  await H.openBuilding(pg,'wall',S.touch);
  if(S.touch) await pg.tap('#wall>[data-nav="world"]'); else await pg.click('#wall>[data-nav="world"]');
  await pg.waitForFunction(()=>state==='world'&&document.getElementById('wzoneInner'),null,{timeout:60000});
  await H.prep(pg); await pg.evaluate(async()=>{ await worldMineFieldCache().sync(true); }); await H.wait(800); }
const closeAll=pg=>pg.evaluate(()=>{ try{ closeCityMenu(); }catch(e){} document.querySelectorAll('.gmodal-ov,.ewModal,dialog[open]').forEach(d=>{ try{ d.close?d.close():d.remove(); }catch(e){} }); try{ closeModal&&closeModal(); }catch(e){} });
const minesLen=pg=>pg.evaluate(()=>((G.mail&&G.mail.mines)||[]).length);
async function mail(pg,S,tag,mode,match,rowMatch){
  await pg.evaluate(m=>{ try{ closePopout(); }catch(e){} mailTab='mines'; if(m==='pop-out') popoutScreen('mail'); else show('mail'); },mode);
  await H.wait(1500); await H.clean(pg);
  const top=await pg.evaluate(()=>{ const l=(G.mail&&G.mail.mines)||[]; if(!l[0]) return null; const t=mailDisplayText(l[0],'mines'); return {subj:String(t.subj||''),body:String(t.body||''),sum:mailRowParts(l[0],'mines',t).sum}; });
  C.ok(!!top&&match(top),tag+' '+mode+': the Mines tab shows the report on top',top);
  const row=await pg.evaluate(()=>{ const e=document.querySelector('[data-mopen="0"]'); return e&&e.parentElement?(e.parentElement.innerText||'').replace(/\s+/g,' ').trim():''; });
  C.ok(rowMatch(row),tag+' '+mode+': the Mail list row reads right',row);
  await shot(pg,tag+' '+mode+' - row',Q);
  await pg.evaluate(()=>{ const e=document.querySelector('[data-mopen="0"]'); if(e&&!e.parentElement.classList.contains('open')) e.click(); });
  await H.wait(700);
  await shot(pg,tag+' '+mode+' - opened',Q);
  await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} }); await H.wait(400); }

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=5000000; u.led.gems=50000; u.wall=ATTACK.slice(); delete u.guildId; });
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[UID], foe=JSON.parse(JSON.stringify(me));
    Object.assign(foe,{id:FOE,name:FOE_NAME,created:me.created+1}); delete foe.worldLocation; delete foe.guildId;
    db.users[FOE]=foe; db.byName[FOE_NAME.toLowerCase()]=FOE;
    db.tokens[crypto.createHash('sha256').update(FOE_TOKEN).digest('hex')]={id:FOE,iat:Date.now(),exp:Date.now()+90*86400000};
    fs.writeFileSync(file,JSON.stringify(db)); }
  const app=await H.server(file,{WORLD_MINE_TEST_MS:'5000',WORLD_MINE_TEST_GATHER_MS:'600000',MINE_LAND_TICK_MS:'300'});
  const foeApi=async(p,body)=>{ const r=await fetch(app.base+p,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-token':FOE_TOKEN},body:body?JSON.stringify(body):undefined}); return r.json(); };
  try{
    await foeApi('/api/world/mines');
    const field=(await app.api('/api/world/mines')).body.nodes.filter(n=>n.level===1);
    C.ok(field.length>=4,'level 1 mines to work with: '+field.length);
    let k=0, si=0;
    for(const S of SIZES){
      const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr||(S.touch?2:1)});
      const AM=field[k++], HM=field[k++], foeMarches=[];
      try{
        await openWorld(pg,S);
        // 1. ATTACKER: the foe holds AM with 1 hero; our 5 attack it, win on landing, then Retreat
        const fh=await foeApi('/api/world/mine/start',{mineId:AM.id,heroIds:FOE_HOLD[si],requestId:'foe-hold-'+AM.id});
        C.ok(fh&&fh.ok===true,S.tag+': the other player holds a mine with 1 hero',fh); if(fh&&fh.marchId) foeMarches.push(fh.marchId);
        await H.wait(8000);   // it lands and mines for a few seconds
        await pg.evaluate(async([m,h])=>{ await startMine(worldMines().find(x=>x.id===m)||{},h); },[AM.id,ATTACK]);
        await H.wait(7500);   // our squad lands: the fight for the mine
        await pg.evaluate(()=>syncWorldMarches(true)).catch(()=>{}); await closeAll(pg);
        await pg.evaluate(()=>openMarchInfo()); await H.wait(1500);
        const before=await minesLen(pg);
        const rb=await pg.evaluate(()=>{ const b=document.querySelector('[data-retreat]'); if(!b) return null; b.scrollIntoView({block:'center'}); const r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; });
        C.ok(!!rb,S.tag+': the Marches window has Retreat');
        if(rb){ if(S.touch) await pg.touchscreen.tap(rb.x,rb.y); else await pg.mouse.click(rb.x,rb.y); }
        await pg.waitForFunction(n=>((G.mail&&G.mail.mines)||[]).length>n,before,{timeout:30000}).catch(()=>{});
        await H.wait(800); await closeAll(pg);
        for(const mode of ['pop-out','full screen']) await mail(pg,S,S.tag+' 1 attacker mail',mode,
          t=>/captured from Kael Rust/.test(t.body)&&/\+\d+ captured/.test(t.sum),r=>/\+\d+ captured/.test(r));
        await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} }); await closeAll(pg); await openWorld(pg,S);
        // 2. HOLDER: we hold HM with 1 hero; the foe attacks with 5 and wins
        await pg.evaluate(()=>{ if(!window._bmHook){ window._bmHook=1; window._bm=[]; const f=bannerMsg; bannerMsg=function(t){ try{ window._bm.push(String(t).slice(0,160)); }catch(e){} return f.apply(this,arguments); }; } });
        let held=null;   // the other player attacks only once the server says our squad holds the mine (a refused send is tried again, up to 3 times)
        for(let tries=0;tries<3&&!(held&&held.name==='Screen Check');tries++){
          await pg.evaluate(async([m,h])=>{ await startMine(worldMines().find(x=>x.id===m)||{},h); },[HM.id,HOLD1[si]]);
          for(let i=0;i<30&&!(held&&held.name==='Screen Check');i++){ await H.wait(500); held=((await foeApi('/api/world/mine/holder?mineId='+encodeURIComponent(HM.id)))||{}).held||null; } }
        C.ok(!!held&&held.name==='Screen Check',S.tag+': our squad holds the mine',{held,banners:await pg.evaluate(()=>window._bm||[])});
        await H.wait(3000);   // it mines a few seconds
        const mb=await minesLen(pg);
        const fa=await foeApi('/api/world/mine/start',{mineId:HM.id,heroIds:FOE_ATTACK[si],requestId:'foe-atk-'+HM.id});
        C.ok(fa&&fa.ok===true&&fa.attack===true,S.tag+': the other player attacks our mine (1 daily attack)',fa); if(fa&&fa.marchId) foeMarches.push(fa.marchId);
        await H.wait(6000);
        let seen=false;
        for(let i=0;i<120&&!seen;i++){ await pg.evaluate(()=>syncWorldMarches(true)).catch(()=>{}); await H.wait(250); seen=await pg.evaluate(n=>((G.mail&&G.mail.mines)||[]).length>n,mb); }
        await H.wait(300); await shot(pg,S.tag+' 2a beaten holder - the notice',Q);
        const notice=await pg.evaluate(()=>(G.marchLog&&G.marchLog[0])?G.marchLog[0].title+' | '+G.marchLog[0].body:'');
        C.ok(seen&&/Kael Rust/.test(notice)&&/nothing/.test(notice),S.tag+': sent home with the "lost to Kael Rust" notice',notice);
        await closeAll(pg);
        for(const mode of ['pop-out','full screen']) await mail(pg,S,S.tag+' 2b beaten holder mail',mode,
          t=>/Kael Rust/.test(t.body)&&/nothing/.test(t.body)&&/^Lost .*\d+ to Kael Rust$/.test(t.sum),r=>/Lost .*\d+ to Kael Rust/.test(r));
        C.ok(!pg._errs.length,S.tag+' no page errors',pg._errs.slice(0,3));
      }catch(e){ C.ok(false,S.tag+' ran to the end',String(e.stack||e).slice(0,800)); }
      finally{ for(const id of foeMarches) await foeApi('/api/world/mine/recall',{marchId:id,requestId:'rc-'+id}).catch(()=>{}); await pg._ctx.close(); si++; }
    }
  }catch(e){ C.ok(false,'shots ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); await app.stop(); }
  C.done();
})();
