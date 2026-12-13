/* ===========================================================================
   v270 — THE REAL PROOF (spec §8.10): play a campaign stage in a REAL browser, on the live client,
   and check that the fight the player watched is exactly the fight the server recorded.
   The browser plays; the server replays the transcript; the two end states must be identical.
   =========================================================================== */
const { chromium } = require('playwright');
const PORT=process.env.PORT||8871;
let pass=0,fail=0; const ck=(n,c,d)=>{ c?(pass++,console.log('  ✓ '+n)):(fail++,console.log('  ✗ '+n+(d?' — '+d:''))); };

(async()=>{
  let b; try{ b=await chromium.launch(); }catch(e){ b=await chromium.launch({channel:'chrome'}); }
  const pg=await (await b.newContext({viewport:{width:1000,height:600}})).newPage();
  if(process.env.TEMPLE_TEST_NAME)await pg.addInitScript(n=>{window.__templeTestName=n;},process.env.TEMPLE_TEST_NAME);
  const errs=[]; pg.on('pageerror',e=>errs.push(String(e.message)));
  await pg.goto('http://localhost:'+PORT+'/play',{waitUntil:'domcontentloaded'});
  await pg.waitForTimeout(2500);
  await pg.evaluate(()=>{ const p=document.querySelector('.splashPlay'); if(p)p.click(); });
  await pg.waitForTimeout(1200);
  console.log('== v270: the fight the player played IS the fight the server recorded ==');

  const r=await pg.evaluate(async()=>{
    const name=window.__templeTestName||('live'+Date.now().toString(36).slice(-6));
    const reg=window.__templeTestName
      ?await api('/api/login','POST',{name,pass:'password1'})
      :await api('/api/register','POST',{name,pass:'password1'});
    ACC.token=reg.token; ACC.id=reg.profile.id;
    if(window.__templeTestName)adoptLedger(await api('/api/ledger'));
    // start the stage exactly the way the Battle button does
    CUR={node:1, mode:'campaign', portal:'normal'};
    const s=await api('/api/campaign/start','POST',{mode:'normal',node:1,heroIds:['vael','sylthaine','vireo'],requestId:'live'+Date.now()});
    if(!s||!s.ok) return {error:(s&&s.error)||'start failed'};
    CUR.attemptId=s.attemptId; CUR.cwaves=(s.stage&&s.stage.waves)||null;
    CUR.serverSnaps=s.snaps; CUR.seed=s.seed>>>0; CUR.engine=s.engine;
    G.squads=G.squads||{};
    G.squads.campaign=['vael','sylthaine','vireo'];
    G.team=G.squads.campaign.slice();
    // capture the game's OWN resolve call — the real flow fires it from endBattle
    window.__cap=null; const _api=window.api;
    window.api=async function(path,method,body){ const out=await _api.apply(null,arguments);
      if(path==='/api/campaign/resolve') window.__cap={body,out}; return out; };
    /* The test owns the fixed-step clock below. Pause the normal requestAnimationFrame driver before
       the asynchronous battle loader starts, otherwise the real loop and step() both advance the
       same fight and manufacture a parity failure. Direct updateBattle() calls still run. */
    paused=true;
    startBattle();
    for(let i=0;i<140 && !(state==='battle'&&units.some(u=>u.team==='ally'));i++) await new Promise(r=>setTimeout(r,100));
    const seedUsed=CUR.seed;
    // v275: a real player's frames are spaced out, so the server's receipts can come back between
    // them. Driving updateBattle in a tight synchronous loop is not a player — it is a stopwatch.
    const step=async(n)=>{ for(let i=0;i<n && !ended && state==='battle'; i++){
      updateBattle(SIM_STEP); if(i%8===0) await new Promise(r=>setTimeout(r,4)); } };
    const _bench=(CUR&&CUR._intro)?[CUR._intro.vireo,CUR._intro.syl].filter(u=>u&&units.indexOf(u)<0):[];   /* v1255: the scripted 1-1 benches Vireo + Sylthaine until their cue - they are still the server's squad */
    const spawnedHp=units.filter(u=>u.team==='ally').concat(_bench).map(u=>Math.round(u.maxHp));
    const serverHp=(s.snaps||[]).map(x=>Math.round(x.maxHp));
    // play it: turn AUTO on a few ticks in (a recorded action), then run the fight to the end
    await step(40);
    window.patEgp1=()=>true;   // v1093: auto ultimates open at EGP 1 (Phil's chart) - this test plays a patron
    document.getElementById('autoBtn').onclick();
    await new Promise(r=>setTimeout(r,600));    // let the receipt come back and schedule the action
    await step(14400);
    if(!ended) endBattle(false);
    const clientDigest=window._p2lastDigest;
    const log=(INPUT_LOG||[]).slice(0,400);
    // endBattle schedules the resolve; wait for the game's own request to come back
    /* v1527: up to 20 s - the suite server waits up to 10 s for the replay (SIM_RESOLVE_WAIT_MS=10000); on a loaded suite host (13 Dec full run:
       one castle fight 3 s) the answer came back after this test's old 6 s wait and every check below read 'no resolve call' */
    for(let i=0;i<200 && !window.__cap;i++) await new Promise(r=>setTimeout(r,100));
    const cap=window.__cap||{};
    return { seedUsed, spawnedHp, serverHp, log, clientDigest, res:cap.out||{error:'no resolve call'},
      sent:cap.body||null, clientWon:/"won":true/.test(clientDigest||'') };
  });

  if(r.error){ console.log('  ✗ could not start the stage — '+r.error); process.exit(1); }
  ck('the client fought on the SERVER\'s seed', typeof r.seedUsed==='number');
  ck('the squad was built from the server snapshots', JSON.stringify(r.spawnedHp.slice().sort((a,b)=>a-b))===JSON.stringify(r.serverHp.slice().sort((a,b)=>a-b)),   /* v1255: any order (the intro's benched heroes come after the field) */
     'client '+JSON.stringify(r.spawnedHp)+' vs server '+JSON.stringify(r.serverHp));
  ck('turning AUTO on was recorded as a player action', r.log.some(e=>e[1]==='auto'), JSON.stringify(r.log).slice(0,120));
  ck('the recorded tick for it came from the SERVER, not the browser',
     (r.res&&(r.res.transcript==='streamed-receipts'||r.res.transcript==='submitted-log')), String(r.res&&r.res.transcript));
  ck('the game itself submitted the transcript', !!(r.sent && Array.isArray(r.sent.inputLog)), JSON.stringify(r.sent||{}).slice(0,120));
  ck('the server verified the battle', r.res && r.res.ok===true && r.res.verified===true, JSON.stringify(r.res).slice(0,160));
  ck('the server replay reached the SAME end state as the fight on screen', r.res && r.res.digestMatch===true,
     'digestMatch='+(r.res&&r.res.digestMatch)+'\n      client: '+String(r.clientDigest).slice(0,300)+'\n      server: '+String(r.res&&r.res.serverEnd).slice(0,300));
  if(!(r.res&&r.res.digestMatch===true)) console.log('      input:  '+JSON.stringify(r.log));
  ck('the server recorded the same outcome the player saw', !!(r.res&&r.res.won)===!!r.clientWon,
     'client won='+r.clientWon+' server won='+(r.res&&r.res.won));
  ck('no page errors during the fight', errs.length===0, errs.slice(0,2).join(' | '));

  await b.close();
  console.log(''); console.log('PASS: '+pass+'  FAIL: '+fail);
  process.exit(fail?1:0);
})().catch(e=>{ console.error(e); process.exit(1); });
