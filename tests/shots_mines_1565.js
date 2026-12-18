'use strict';
/* v1565 release shots for Phil (in run_all_tests.sh like shots_release_1563). Phone 2340x1080 (891x411 CSS at 2.625x), phone 857x396,
   PC 1280x720 (the Mines mail in the pop-out and full screen; the World Map itself only opens full):
     1. a mine being held: the mine card ("left" counting down) and the Marches window with "mined so far" ticking up, two shots apart
     2. the retreat mail: retreat at the mine, the Mines tab report (what came home)
     3. the guild-member send-home: a guild mate reaches an empty mine first, our squad is sent home on arrival - the notice + the Mines mail
   A real server (short test marches: 5 s travel, a 10-minute gather so the hold is long), the game's own startMine / Retreat / mail paths.
   Shots come back as SHOT64 lines (the cluster slot is wiped after the run). Run: node tests/shots_mines_1565.js */
const fs=require('fs'),crypto=require('crypto');
const H=require('./helpers/screens-lockdown.js');
const test='shots_mines_1565.js';
const C=H.checker(test), shot=H.shooter(test);
const PHONES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:857,h:396,touch:true,tag:'phone 857x396'}];
const PC={w:1280,h:720,touch:false,tag:'PC 1280x720'};
const Q={quality:84};
const UID='screens-1450-user', MATE='shots-1565-mate', MATE_TOKEN='shots-1565-mate-token';
const HEROES={konwu:60,vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
const HOLD=['vael','aureth','sylthaine','vireo','brannus'], RACE=['calypsa','dandra'], MATE_SETS=[['vael','aureth'],['sylthaine','vireo'],['brannus','grosk']];

async function openWorld(pg,S){
  await H.openBuilding(pg,'wall',S.touch);
  if(S.touch) await pg.tap('#wall>[data-nav="world"]'); else await pg.click('#wall>[data-nav="world"]');
  await pg.waitForFunction(()=>state==='world'&&document.getElementById('wzoneInner'),null,{timeout:60000});
  await H.prep(pg); await pg.evaluate(async()=>{ await worldMineFieldCache().sync(true); }); await H.wait(800); }
const centre=(pg,m)=>pg.evaluate(({x,y})=>{ mapZoomCloseAt(x,y); const zone=document.getElementById('wzone'), b=worldZoomBounds(zone);
  worldZoom=Math.min(b.max,worldZoom*1.35); applyWorldZoom(); zone.scrollLeft=x/100*WORLD_W*worldZoom-zone.clientWidth/2+_wmPadX;
  wzSetTop(zone,y/100*WORLD_H-zone.clientHeight/2/worldZoom); applyMapLOD(); refreshWorldMineField(); },m);
async function mineCard(pg,m){ await pg.evaluate(async()=>{ await worldMineFieldCache().sync(true); }); await centre(pg,m); await H.wait(1200);   /* let the map's scroll settle first - a late scroll closes an open card */
  const mk=pg.locator('.wnode.mine[data-mine-id='+JSON.stringify(m.id)+']'); await mk.waitFor({state:'visible',timeout:20000}); await mk.evaluate(el=>el.click());
  await pg.waitForSelector('.mineMenu',{timeout:10000}); await H.wait(600);
  if(!(await pg.$('.mineMenu'))){ await mk.evaluate(el=>el.click()); await pg.waitForSelector('.mineMenu',{timeout:10000}); await H.wait(600); } }
const leftShown=pg=>pg.evaluate(()=>{ const e=document.querySelector('.mineMenu [data-mine-left]'); return e?+e.textContent.replace(/[^\d]/g,''):null; });
const closeAll=pg=>pg.evaluate(()=>{ try{ closeCityMenu(); }catch(e){} document.querySelectorAll('.gmodal-ov,.ewModal,dialog[open]').forEach(d=>{ try{ d.close?d.close():d.remove(); }catch(e){} }); try{ closeModal&&closeModal(); }catch(e){} });
async function mail(pg,S,tag,mode,match){
  await pg.evaluate(m=>{ try{ closePopout(); }catch(e){} mailTab='mines'; if(m==='pop-out') popoutScreen('mail'); else show('mail'); },mode);
  await H.wait(1500); await H.clean(pg);
  const top=await pg.evaluate(()=>{ const l=(G.mail&&G.mail.mines)||[]; return l[0]?{subj:String(l[0].subj||''),body:String(l[0].body||'').slice(0,200)}:null; });
  C.ok(!!top&&match(top),tag+' '+mode+': the Mines tab shows the report on top',top);
  await shot(pg,tag+' '+mode,Q);
  await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} }); await H.wait(400); }

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=5000000; u.led.gems=50000; u.wall=HOLD.slice(); u.guildId='g1565'; });
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[UID], mate=JSON.parse(JSON.stringify(me));
    Object.assign(mate,{id:MATE,name:'Bryn Ash',created:me.created+1}); delete mate.worldLocation;
    db.users[MATE]=mate; db.byName['bryn ash']=MATE;
    db.tokens[crypto.createHash('sha256').update(MATE_TOKEN).digest('hex')]={id:MATE,iat:Date.now(),exp:Date.now()+90*86400000};
    db.guilds={g1565:{id:'g1565',name:'Mine Keepers',leader:UID,members:[UID,MATE],reqs:[],level:1,exp:0,motd:'',log:[],createdAt:Date.now()-1000}};
    fs.writeFileSync(file,JSON.stringify(db)); }
  const app=await H.server(file,{WORLD_MINE_TEST_MS:'5000',WORLD_MINE_TEST_GATHER_MS:'600000',MINE_LAND_TICK_MS:'300'});
  const mateApi=async(p,body)=>{ const r=await fetch(app.base+p,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-token':MATE_TOKEN},body:body?JSON.stringify(body):undefined}); return r.json(); };
  try{
    await mateApi('/api/world/mines');
    const field=(await app.api('/api/world/mines')).body.nodes.filter(n=>n.level===1);
    C.ok(field.length>=6,'level 1 mines to work with: '+field.length);
    let k=0;
    for(const S of [...PHONES,PC]){
      const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr||(S.touch?2:1)});
      const HM=field[k++], RM=field[k++];
      try{
        await openWorld(pg,S);
        // 1. a mine being held
        await pg.evaluate(async([m,h])=>{ await startMine(worldMines().find(x=>x.id===m)||{},h); },[HM.id,HOLD]);
        await H.wait(7000);
        await mineCard(pg,HM); await H.clean(pg);
        const l1=await leftShown(pg); await shot(pg,S.tag+' 1a mine held - card, left counting down',Q);
        await H.wait(3000); const l2=await leftShown(pg); await shot(pg,S.tag+' 1b mine held - card 3 s later',Q);
        C.ok(l1!=null&&l2!=null&&l2<l1&&l1<HM.total,S.tag+': the held mine card counts "left" down each second',{l1,l2,total:HM.total});
        await closeAll(pg);
        await pg.evaluate(()=>openMarchInfo()); await H.wait(1500);
        const m1=await pg.evaluate(()=>{ const e=document.querySelector('[data-march-mined]'); return e?+e.textContent.replace(/[^\d]/g,''):null; });
        await shot(pg,S.tag+' 1c Marches - mined so far',Q);
        await H.wait(3000);
        const m2=await pg.evaluate(()=>{ const e=document.querySelector('[data-march-mined]'); return e?+e.textContent.replace(/[^\d]/g,''):null; });
        await shot(pg,S.tag+' 1d Marches - mined so far 3 s later',Q);
        C.ok(m1!=null&&m2>m1,S.tag+': the Marches window shows "mined so far" ticking up',{m1,m2});
        // 2. retreat at the mine: the Mines mail
        const before=await pg.evaluate(()=>((G.mail&&G.mail.mines)||[]).length);
        const rb=await pg.evaluate(()=>{ const b=document.querySelector('[data-retreat]'); if(!b) return null; b.scrollIntoView({block:'center'}); const r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; });
        C.ok(!!rb,S.tag+': the Marches window has Retreat');
        if(rb){ if(S.touch) await pg.touchscreen.tap(rb.x,rb.y); else await pg.mouse.click(rb.x,rb.y); }
        await pg.waitForFunction(n=>((G.mail&&G.mail.mines)||[]).length>n,before,{timeout:30000}).catch(()=>{});
        await H.wait(800); await shot(pg,S.tag+' 2a retreat - right after',Q);
        await closeAll(pg);
        for(const mode of ['pop-out','full screen']) await mail(pg,S,S.tag+' 2b retreat mail',mode,t=>/Retreated|retreated/.test(t.subj+t.body)&&/brought home/.test(t.body));
        await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} }); await closeAll(pg); await openWorld(pg,S);
        // 3. a guild mate gets there first: sent home on arrival, no fight
        const ms=await mateApi('/api/world/mine/start',{mineId:RM.id,heroIds:MATE_SETS[(k/2-1)|0],requestId:'mate-'+RM.id});
        C.ok(ms&&ms.ok===true&&ms.attack===false,S.tag+': the guild mate marches to an empty mine',ms);
        await H.wait(400);
        await pg.evaluate(async([m,h])=>{ await startMine(worldMines().find(x=>x.id===m)||{},h); },[RM.id,RACE]);
        const mb=await pg.evaluate(()=>((G.mail&&G.mail.mines)||[]).length);
        await H.wait(6500);
        let seen=false;
        for(let i=0;i<40&&!seen;i++){ await pg.evaluate(()=>syncWorldMarches(true)).catch(()=>{}); await H.wait(250);
          seen=await pg.evaluate(n=>((G.mail&&G.mail.mines)||[]).length>n,mb); }
        await H.wait(300); await shot(pg,S.tag+' 3a guild mate first - the notice',Q);
        const notice=await pg.evaluate(()=>(G.marchLog&&G.marchLog[0])?G.marchLog[0].title+' | '+G.marchLog[0].body:'');
        C.ok(seen&&/guild member/i.test(notice),S.tag+': sent home on arrival with the guild-member notice',notice);
        await closeAll(pg);
        for(const mode of ['pop-out','full screen']) await mail(pg,S,S.tag+' 3b guild mate first - Mines mail',mode,t=>/guild member/i.test(t.subj+t.body));
        if(ms&&ms.marchId) await mateApi('/api/world/mine/recall',{marchId:ms.marchId,requestId:'rc-'+ms.marchId}).catch(()=>{});   /* the mate has 2 army slots: free this one for the next size */
        C.ok(!pg._errs.length,S.tag+' no page errors',pg._errs.slice(0,3));
      }catch(e){ C.ok(false,S.tag+' ran to the end',String(e.stack||e).slice(0,800)); }
      finally{ await pg._ctx.close(); }
    }
  }catch(e){ C.ok(false,'shots ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); await app.stop(); }
  C.done();
})();
