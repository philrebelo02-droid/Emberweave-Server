'use strict';
/* v1574 (Phil 18 Dec 2026 ~12:3x ET: "Should be 3 lines in skyfall for egp 0-4, 4 lines unlocked at egp 5, 5 lines open at 11, 6 lines open at edp 1,
   7 unlock at edp 8" / "Make sure it reflects in patron descriptions"). A real browser on this checkout's server (temp DB, fresh per player), 40 heroes
   owned, at phone 2340x1080 (891x411 CSS at 2.625x) and PC 1280x720:
   - Skyfall Edit Team (full screen; also at the lockdown pop-out size 960x540 - Skyfall has no pop-out form in the game): EGP 0 reads "Lines: 3/3" with the lock "4 lines at EGP 5", Add line greyed; EDP 8 reads "7/7", no
     lock; the footer fits its panel;
   - the Patron screen: own page EGP 0 "Skyfall lines 3", browsed EGP 4 = 3, EGP 5 = 4, EGP 11 = 5, EDP 1 = 6, EDP 8 = 7 (each level's number row),
     and the "adds" lists of EGP 5 / 11 and EDP 1 / 8 name the new line count; own page EDP 8 = 7; no "Arena instant reset" or "5 heroes on a guild
     war line" on any page.
   One screenshot per view (SHOT64 lines; the cluster slot is wiped after the run). Run: node tests/screen_patron_skyfall_1574.js */
const path=require('path');
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_patron_skyfall_1574.js', C=H.checker(TEST), shot=H.shooter(TEST);
const SIZES=[{w:891,h:411,dpr:2.625,touch:true,tag:'phone 2340x1080'},{w:1280,h:720,touch:false,tag:'PC 1280x720'},{w:960,h:540,touch:false,tag:'pop-out 960x540'}];
const Q={quality:82};
const KEYS=Object.keys(require(path.join(H.ROOT,'server','sim.js')).HERO_BASE).slice(0,40);
const HEROES=Object.fromEntries(KEYS.map(k=>[k,30]));
const EGP=[0,1,6,36,100,200,400,600,1000,1400,2000,3000,4000,8000,16000,30000], EDP=[0,15000,30000,60000,90000,150000,210000,270000,330000,390000,450000,510000,570000,630000,690000,750000];
const PLAYERS=[{tag:'EGP 0',patron:{v:1,base:0,prestiged:false,edpBase:0},cap:3,lock:{n:4,lv:'EGP 5'}},{tag:'EDP 8',patron:{v:1,base:EGP[15],prestiged:true,edpBase:EDP[8]},cap:7,lock:null}];
const BROWSE=[{edp:false,lv:4,n:3,adds:false},{edp:false,lv:5,n:4,adds:true},{edp:false,lv:11,n:5,adds:true},{edp:true,lv:1,n:6,adds:true},{edp:true,lv:8,n:7,adds:true}];
const GONE=/Arena instant reset|heroes on a guild war line/i;

async function skyTeam(pg,S,Pl,mode){ const tag=S.tag+' '+mode+' Skyfall Edit Team '+Pl.tag;
  await pg.evaluate(async mode=>{ try{ closePatron(); }catch(e){} try{ closePopout(); }catch(e){} show('home'); if(mode==='pop-out') popoutScreen('skyfall'); else show('skyfall');
    for(let i=0;i<100&&!document.getElementById('skyStage');i++) await new Promise(r=>setTimeout(r,100)); await new Promise(r=>setTimeout(r,3000));
    const was=document.querySelector('#skyStage .skyBrk'); if(was) was.remove(); const eb=document.getElementById('skyEditTeam'); if(eb) eb.click(); else skyEditTeamOpen();
    for(let i=0;i<100&&(SKYTEAM.loading||!document.querySelector('#skyStage .skyBrk[data-kind="team"] .skyTroopFoot'));i++) await new Promise(r=>setTimeout(r,100)); },mode);
  await H.wait(800); await H.clean(pg); await H.prep(pg);
  const want=await pg.evaluate(Pl=>({cnt:t('skyfall.lines_label')+' '+Pl.cap+'/'+Pl.cap,lock:Pl.lock?t('skyfall.lines_unlock',Pl.lock):null}),Pl);
  const r=await pg.evaluate(()=>{ const p=document.querySelector('#skyStage .skyBrk[data-kind="team"]'); if(!p) return null; const f=p.querySelector('.skyTroopFoot'), lk=f&&f.querySelector('.skyTroopLock'), add=f&&f.querySelector('[data-act="add"]'), pr=SL.R(p), fr=SL.R(f);
    return {cap:SKYTEAM.cap,lines:SKYTEAM.lines.length,foot:SL.txt(f),lock:lk?SL.txt(lk):null,lockOn:lk?SL.vis(lk)&&SL.inView(lk):false,lockIcon:!!(lk&&lk.querySelector('img')),add:add?add.disabled:null,fits:!!f&&f.scrollWidth<=f.clientWidth+1&&fr.x>=pr.x-1&&fr.r<=pr.r+1,panel:pr,footR:fr}; });
  if(!C.ok(!!r,tag+': the Edit Team panel is open')) return;
  C.ok(r.cap===Pl.cap&&r.lines===Pl.cap&&r.foot.includes(want.cnt)&&r.add===true,tag+': "'+want.cnt+'", Add line greyed (cap reached)',r);
  C.ok(Pl.lock?(r.lock===want.lock&&r.lockOn&&r.lockIcon):r.lock===null,tag+': '+(Pl.lock?'the lock "'+want.lock+'" names the next unlock':'no lock (top reached)'),r);
  C.ok(r.fits,tag+': the footer fits its panel',r);
  await shot(pg,tag,Q); }

async function patron(pg,S,V,want){ const tag=S.tag+' Patron screen '+(V?'browse '+(V.edp?'EDP ':'EGP ')+V.lv:'own page '+want.own);
  await pg.evaluate(V=>{ try{ closePopout(); }catch(e){} show('home'); if(!document.getElementById('patScreen')) openPatron(); renderPatron._v=V?{edp:V.edp,lv:V.lv}:null; renderPatron(); },V); await H.wait(V?1600:1000); await H.prep(pg);
  const r=await pg.evaluate(V=>{ const card=document.querySelector('#patScreen .patCard'); if(!card) return null; const lab=ewT('patron.skyfall_lines');
    const row=[...card.querySelectorAll('.patRow')].find(x=>SL.txt(x.querySelector('span'))===lab); if(row) row.scrollIntoView({block:'center'});
    const adds=[...card.querySelectorAll('.patList.next li')].map(li=>SL.txt(li));
    return {lab,row:row?SL.txt(row.querySelector('b')):null,rowOn:row?SL.inView(row,2)&&SL.vis(row):false,adds,all:SL.txt(card)}; },V);
  if(!C.ok(!!r,tag+': the Patron screen is open')) return;
  C.ok(r.row===String(want.n)&&r.rowOn,tag+': "'+r.lab+'" reads '+want.n,{row:r.row,on:r.rowOn});
  if(V&&V.adds) C.ok(r.adds.includes(want.n+' Skyfall lines'),tag+': the "adds" list names "'+want.n+' Skyfall lines"',r.adds);
  C.ok(!GONE.test(r.all),tag+': no "Arena instant reset" or "5 heroes on a guild war line"');
  await shot(pg,tag,Q); }

(async()=>{
  let app=null;
  try{
    for(const S of SIZES) for(const Pl of PLAYERS){
      const {file}=H.seedDB(HEROES,u=>{ u.led.patron=Pl.patron; }); app=await H.server(file);
      const pg=await H.game(app.port,{w:S.w,h:S.h,touch:S.touch,dpr:S.dpr});
      try{
        await H.prep(pg); await pg.evaluate(()=>{ try{ show('home'); updateHubChrome(); }catch(e){} }); await H.wait(800); await H.clean(pg);
        await skyTeam(pg,S,Pl,'full screen');   /* Skyfall opens full screen only in the game (no pop-out form); the pop-out size 960x540 is a SIZE */
        await pg.evaluate(()=>{ try{ closePopout(); }catch(e){} show('home'); }); await H.wait(600);
        await patron(pg,S,null,{own:Pl.tag,n:Pl.cap});
        if(Pl.tag==='EGP 0') for(const V of BROWSE) await patron(pg,S,V,{n:V.n});
        await pg.evaluate(()=>{ renderPatron._v=null; closePatron(); });
        C.ok(!pg._errs.length,S.tag+' '+Pl.tag+': no page errors',pg._errs.slice(0,3));
      }catch(e){ C.ok(false,S.tag+' '+Pl.tag+' ran to the end',String(e.stack||e).slice(0,800)); }
      finally{ await pg._ctx.close(); await app.stop(); app=null; }
    }
  }catch(e){ C.ok(false,'screen check ran to the end',String(e.stack||e).slice(0,800)); }
  finally{ await H.closeBrowser(); if(app) await app.stop(); }
  C.done();
})();
