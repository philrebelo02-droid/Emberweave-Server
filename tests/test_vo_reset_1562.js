'use strict';
/* v1562 (Phil 17 Dec 2026: "Set all current players to reset on voice over"): every existing player hears the guide talks and the voice chain again.
   Server: an old account whose save has every line heard -> after boot its heard list is empty, the save is stamped voReset=1562, nothing else changed
   (diamonds, gold, tutorial rewards, "Skip all future dialogue"); a restart does not reset it again (once per account).
   Page (needs playwright): an old save on the device (no stamp, every line heard) -> migrateG empties it, the base map plays a chain's first line again,
   a line heard after that stays heard, no reward is paid. */
const fs=require('fs'), path=require('path');
const H=require('./helpers/screens-1450.js');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0, fail=0;
const ok=(c,msg,d)=>{ if(c){ pass++; console.log('  ok   '+msg+(d!==undefined?'  '+JSON.stringify(d).slice(0,300):'')); } else { fail++; console.log('  ✗ '+msg+(d!==undefined?'  '+JSON.stringify(d).slice(0,600):'')); } };
const HTML=fs.readFileSync(path.join(H.ROOT,'emberweave-heroes.html'),'utf8');
const CLIPS=[...new Set((HTML.slice(HTML.indexOf('const VC_CHAINS={')).match(/\['[a-z]+_[a-z]+_[0-9]+',/g)||[]).map(x=>x.slice(2,-2)))];   /* ['<clip>',"words",{...}] rows */
const OLD_SEEN=()=>{ const s={}; CLIPS.forEach(c=>{ s['vc:'+c]=1; }); ['market','shadymarket','wishing','rankings','arena','hut','guild','forge','elite','bonus','bonus13f','skyisland'].forEach(k=>{ s[k]=1; }); return s; };
const OTHER='vo-reset-other', OTHER_NAME='Skip Setter';

async function serverPart(){
  const seed=H.seedDB({vael:30,vireo:30,sylthaine:30},u=>{
    u.roster={__save:JSON.stringify({ftutSeen:OLD_SEEN(),ftutOff:false,tutDone:true,tutSkipped:true,tutRewarded:{wish:1,forge:1},playerName:'Old Player',gems:1000})}; });
  const db=JSON.parse(fs.readFileSync(seed.file,'utf8'));
  { const A=db.users[H.UID].led.ach||(db.users[H.UID].led.ach={v:1,at:{},paid:{},c:{}}); A.seededAt=Date.now(); }   /* the one-time Journal backfill (v1556) is already settled on these accounts, so its diamonds are not mistaken for ours */
  const o=JSON.parse(JSON.stringify(db.users[H.UID])); o.id=OTHER; o.name=OTHER_NAME;
  o.roster={__save:JSON.stringify({ftutSeen:OLD_SEEN(),ftutOff:true,tutDone:true})}; db.users[OTHER]=o; db.byName[OTHER_NAME.toLowerCase()]=OTHER;
  const e=JSON.parse(JSON.stringify(o)); e.id='vo-reset-empty'; e.name='Fresh Reset'; e.roster={__save:'{}'}; db.users[e.id]=e; db.byName['fresh reset']=e.id;
  fs.writeFileSync(seed.file,JSON.stringify(db));
  const before=JSON.parse(JSON.stringify(db.users[H.UID].led));
  let srv=await H.server(seed.file); let u=null, v=null;
  try{
    for(let i=0;i<50;i++){ const d=JSON.parse(fs.readFileSync(seed.file,'utf8')); u=d.users[H.UID]; v=d.users[OTHER]; var em=d.users['vo-reset-empty']; if(u.voReset1562&&v.voReset1562) break; await wait(200); }
    const g=JSON.parse(u.roster.__save), g2=JSON.parse(v.roster.__save);
    ok(!!u.voReset1562&&!!v.voReset1562,'the reset is stamped on every account (u.voReset1562)');
    ok(Object.keys(g.ftutSeen||{}).length===0&&g.voReset===1562,'an old account with every line heard has an empty heard list after the update',{left:Object.keys(g.ftutSeen||{}).length,stamp:g.voReset});
    ok(g.tutDone===true&&g.tutSkipped===true&&JSON.stringify(g.tutRewarded)==='{"wish":1,"forge":1}'&&g.playerName==='Old Player','tutorial state, tutorial rewards and the rest of the save are unchanged',{tutRewarded:g.tutRewarded});
    ok(u.led.gems===before.gems&&u.led.gold===before.gold&&u.led.px===before.px&&JSON.stringify(u.led.quests)===JSON.stringify(before.quests),'diamonds, gold, level and quests are unchanged (nothing paid again)',{gems:[before.gems,u.led.gems],gold:[before.gold,u.led.gold]});
    ok(g2.ftutOff===true&&Object.keys(g2.ftutSeen||{}).length===0,'"Skip all future dialogue" ON stays ON (only the heard list is emptied)',{off:g2.ftutOff});
    ok(em&&em.roster.__save==='{}','a save with nothing heard is left as it is (an explicit empty save stays as it is)',em&&em.roster.__save);
    ok(/\[voice\] 3 account\(s\)/.test(srv.log()),'the server logs the reset once',srv.log().split('\n').filter(l=>/\[voice\]/.test(l)));
    /* the player hears two lines after the update, then the server restarts: they stay heard */
    await srv.stop(); srv=null;
    const d=JSON.parse(fs.readFileSync(seed.file,'utf8')); const gg=JSON.parse(d.users[H.UID].roster.__save); gg.ftutSeen={['vc:'+CLIPS[0]]:1,market:1}; d.users[H.UID].roster.__save=JSON.stringify(gg);
    const stamp=d.users[H.UID].voReset1562; fs.writeFileSync(seed.file,JSON.stringify(d));
    srv=await H.server(seed.file); await wait(1500);
    const d2=JSON.parse(fs.readFileSync(seed.file,'utf8')), g3=JSON.parse(d2.users[H.UID].roster.__save);
    ok(g3.ftutSeen&&g3.ftutSeen['vc:'+CLIPS[0]]===1&&g3.ftutSeen.market===1&&d2.users[H.UID].voReset1562===stamp,'after a restart the reset does not run again (lines heard since stay heard)',g3.ftutSeen);
    ok(!/\[voice\]/.test(srv.log()),'the second boot resets nobody');
  } finally { if(srv) await srv.stop(); try{ fs.rmSync(seed.dir,{recursive:true,force:true}); }catch(e){} }
}

async function pagePart(){
  let pw=true; try{ require.resolve(path.join(H.ROOT,'node_modules','playwright')); }catch(e){ pw=false; }
  if(!pw){ console.log('  (playwright missing: page part not run)'); return; }
  const seed=H.seedDB({vael:30,vireo:30,sylthaine:30}); const srv=await H.server(seed.file);
  try{
    const pg=await H.game(srv.port,{w:1280,h:720}); await H.clean(pg);
    const r=await pg.evaluate(async seen=>{ const sleep=ms=>new Promise(r=>setTimeout(r,ms));
      document.querySelectorAll('#patchNotesOv,#tutOffer').forEach(n=>n.remove()); if(FTUT.cur) ftutEnd(false);
      const gems0=G.gems, gold0=G.gold, rew0=JSON.stringify(G.tutRewarded||{});
      /* the old save on this device: every line heard, no reset stamp */
      G.ftutSeen=seen; delete G.voReset; G.ftutOff=false; G.tutDone=true; G.tutSkipped=true; saveGLocalOnly();
      migrateG();
      const after={left:Object.keys(G.ftutSeen||{}).length,stamp:G.voReset,off:G.ftutOff};
      VC.hubDone=false; show('home'); let b=null;
      for(let i=0;i<60&&!b;i++){ await sleep(250); const x=document.getElementById('ftutBar'); if(x&&x.dataset.clip&&!x.classList.contains('ftut-hold')) b=x; }
      const clip=b?b.dataset.clip:'', ch=clip&&VC_LINE[clip]?VC_CHAINS[VC_LINE[clip].k]:null;
      const first=ch?ch.L.find(L=>(!L.lv||_ftLv()>=L.lv)&&(!L.ok||_vcFn(L.ok,true))&&(!L.skipIf||!_vcFn(L.skipIf,false))):null;   /* the chain's first line open at this level */
      if(FTUT.cur) ftutEnd(false);
      /* runs once: a line heard after the reset stays heard */
      if(clip) G.ftutSeen['vc:'+clip]=1; migrateG(); const kept=!!(clip&&G.ftutSeen['vc:'+clip]);
      await sleep(500);
      return {after,clip,first:first&&first.c,kept,gems:[gems0,G.gems],gold:[gold0,G.gold],rew:[rew0,JSON.stringify(G.tutRewarded||{})]};
    },OLD_SEEN());
    ok(r.after.left===0&&r.after.stamp===1562&&r.after.off===false,'an old save on a device (no stamp) starts with nothing heard',r.after);
    ok(!!r.clip&&r.clip===r.first,'the base map plays a chain\'s first line again',{clip:r.clip,first:r.first});
    ok(r.kept,'a line heard after the reset stays heard (the reset runs once)');
    ok(r.gems[0]===r.gems[1]&&r.gold[0]===r.gold[1]&&r.rew[0]===r.rew[1],'no diamonds, gold or tutorial reward paid again',r);
    ok(pg._errs.length===0,'no page errors',pg._errs.slice(0,3));
    await pg._ctx.close();
  } finally { await H.closeBrowser(); await srv.stop(); try{ fs.rmSync(seed.dir,{recursive:true,force:true}); }catch(e){} }
}

(async()=>{
  try{ ok(CLIPS.length>100,'the chain clips are read from the page',CLIPS.length); await serverPart(); await pagePart(); }
  catch(e){ console.log('  ✗ test crashed: '+(e&&e.stack||e)); fail++; }
  finally{ console.log('test_vo_reset_1562.js: PASS: '+pass+'  FAIL: '+fail); process.exitCode=fail?1:0; setTimeout(()=>process.exit(fail?1:0),2000).unref(); }
})();
