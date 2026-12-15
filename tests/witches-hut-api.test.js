'use strict';
const sameReply=r=>{ if(!r||typeof r!=='object'||!r.ledger) return r; const o=Object.assign({},r); o.ledger=!!r.ledger; return o; };
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const {spawn} = require('node:child_process');
const mineHost=require('../server/sim-host.js').load(path.join(__dirname,'..','emberweave-heroes.html'));

async function freePort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
async function run() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ember-witch-test-'));
  const db=path.join(dir,'db.json'), port=await freePort(), base=`http://127.0.0.1:${port}`;
  let child;
  async function wholeMap(token){ const out={cities:[],bots:[]};   // v1127 zoom gate: the whole map read as four 5 x 5-tile views
    for(const [c0,r0] of [[0,0],[5,0],[0,5],[5,5]]){ const t=[]; for(let c=c0;c<c0+5;c++)for(let r=r0;r<r0+5;r++)t.push(c+'_'+r);
      const d=await request('GET','/api/world/cities?since=0&tiles='+t.join(','),null,token); out.cities.push(...(d.cities||[])); out.bots.push(...(d.bots||[])); }
    return out; }
  /* 11 Nov 2026 (flakes - "TypeError: fetch failed ... SocketError: other side closed" at the GET /api/witch/state after the bot fight, 10 cluster
     runs 8-11 Nov, reported under the batch's first file mine-no-daily-cap.test.js): the test replays the bot fight with the real-time engine
     (mineHost.auto) right before that GET - synchronous work that holds this process's event loop. On a loaded CT it ran past the server's
     5 s keep-alive timeout (Node's default), so the server closed the pooled connection while this process could not see the FIN; fetch then
     reused the dead socket and got 'other side closed'. The request never reached the server (an idle connection is closed only with no
     request on it), so it is sent again on a fresh connection, once - a server that really died still fails (connection refused). */
  async function request(method,route,data,token) {
    const send=()=>fetch(base+route,{method,headers:{...(token?{'x-token':token}:{}),...(data?{'content-type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
    let response;
    try { response=await send(); }
    catch (e) { const c=e&&e.cause; if(!(c&&c.code==='UND_ERR_SOCKET')||child===null) throw e; response=await send(); }
    return response.json();
  }
  async function start(adminId, mineTestMs='20', cityTestMs='20', warTestMs='200') {
    child=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),windowsHide:true,
      stdio:'ignore',env:{...process.env,PORT:String(port),DB_FILE:db,ADMIN_IDS:adminId||'',REG_PER_MIN:'200',REG_ACCOUNTS_PER_IP:'200',
        NODE_ENV:'test',WORLD_MINE_TEST_MS:mineTestMs,WORLD_WAR_TEST_MS:warTestMs,WORLD_CITY_TEST_MS:cityTestMs}});
    for (const _t0 = Date.now(); Date.now() - _t0 < 60000; ) {   /* 11 Nov: a 60 s deadline, not an iteration count (was 180 tries) */
      if(child.exitCode!==null) throw Error('Fixture server exited before readiness');
      try { const r=await fetch(base+'/health'); if(r.ok) return; } catch (_) {}
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw Error('Fixture server did not start');
  }
  async function stop() {
    if(!child) return;
    const c=child; child=null; c.kill();
    await (async () => { const gone = () => c.exitCode !== null || c.signalCode !== null, ex = new Promise(r => { if (gone()) r(); else c.once('exit', r); }); await Promise.race([ex, new Promise(r => setTimeout(r, 2000))]); if (!gone()) { try { c.kill('SIGKILL'); } catch (_) {} await Promise.race([ex, new Promise(r => setTimeout(r, 10000))]); } })()   /* 11 Nov: until it has exited (the port is free) */;
  }
  try {
    await start();
    const admin=await request('POST','/api/register',{name:'witchAdmin',pass:'password1'});
    assert.ok(admin.token && admin.profile.id);
    await new Promise(resolve=>setTimeout(resolve,700));
    await stop();
    await start(admin.profile.id,'20','20','1500');   /* 22 Oct 2026 (v1213 suite): a 1.5 s war prep so the early-march refusal below is checked while prep is surely running - at 200 ms a loaded suite host sent the march after prep ended */
    const foe=await request('POST','/api/register',{name:'witchFoe',pass:'password1'});
    assert.ok(foe.token && foe.profile.id);
    const grant=await request('POST','/api/admin/led-grant',{
      userId:admin.profile.id,unlock:['vael','sylthaine','vireo'],heroKeys:['vael','sylthaine','vireo'],px:900000,heroXp:200000,gems:400   /* Phil 15 Dec: a teleport scroll is 300 diamonds (was 120) */
    },admin.token);
    assert.equal(grant.ok,true);
    const grantFoe=await request('POST','/api/admin/led-grant',{
      userId:foe.profile.id,unlock:['vael','sylthaine','vireo'],heroKeys:['vael','sylthaine','vireo'],px:900000
    },admin.token);
    assert.equal(grantFoe.ok,true);
    const assignedBeforeMap=JSON.parse(fs.readFileSync(db,'utf8')).users;
    const locationRules=require('../server/world-location.js');
    assert.ok(locationRules.valid(assignedBeforeMap[admin.profile.id].worldLocation),
      'reaching level 20 assigns and saves the first castle before the player opens the map');
    assert.ok(locationRules.valid(assignedBeforeMap[foe.profile.id].worldLocation),
      'a second level-20 player is also placed without visiting the map');
    assert.notEqual(locationRules.castleKey(assignedBeforeMap[admin.profile.id].worldLocation.x,
      assignedBeforeMap[admin.profile.id].worldLocation.y),
      locationRules.castleKey(assignedBeforeMap[foe.profile.id].worldLocation.x,
        assignedBeforeMap[foe.profile.id].worldLocation.y),
      'automatic placement never puts two castles on the same square');
    await request('POST','/api/save',{wall:[{key:'vael'},{key:'sylthaine'},{key:'vireo'}]},foe.token);
    const worldCities=await wholeMap(admin.token);
    assert.equal(worldCities.cities.length,1);
    assert.equal(worldCities.bots.length,398,'each of the two placed players replaces one of 400 filler bots');
    assert.ok(worldCities.bots.every(bot=>bot.bot&&bot.team.length===5));
    const botId=worldCities.bots[0].id;
    const botWar=await request('POST','/api/world/war/declare',{
      defId:botId,requestId:'witch-bot-war-1'
    },admin.token);
    assert.equal(botWar.ok,true,JSON.stringify(botWar));
    assert.equal(botWar.defId,botId);
    const botWarRetry=await request('POST','/api/world/war/declare',{
      defId:botId,requestId:'witch-bot-war-1'
    },admin.token);
    assert.deepEqual(botWarRetry,botWar,'bot war declaration is idempotent');
    const phantomBot=await request('POST','/api/world/war/declare',{
      defId:'bot_'+worldCities.bots[0].region+'_999',requestId:'witch-bot-forged'
    },admin.token);
    assert.equal(phantomBot.ok,false,'client cannot declare war on a fabricated bot');
    const initial=await request('GET','/api/witch/state',null,admin.token);
    assert.equal(initial.locked,false);
    assert.equal(initial.level,20);
    assert.ok(initial.capacity>0);
    const map=await request('GET','/api/world/mines',null,admin.token);
    assert.equal(map.ok,true);
    assert.equal(map.nodes.length,require('../server/world-mines.js').COUNT);   // v1392: 360 per region + 120 wild = 1560
    const castle=await request('GET','/api/world/state',null,admin.token);
    assert.equal(castle.ok,true);
    assert.equal(castle.locked,false);
    assert.ok(require('../server/world-location.js').valid(castle));
    const forged=await request('POST','/api/save',{
      world:{region:'tefron',x:0,y:100,level:100,power:99999999}
    },admin.token);
    assert.equal(forged.ok,true);
    const afterForge=await request('GET','/api/world/state',null,admin.token);
    assert.deepEqual(afterForge,castle,'browser save cannot move a server-assigned castle');
    const legacy=await request('POST','/api/world/mine',{res:'iron',amount:15,requestId:'unverified-mine'},admin.token);
    assert.equal(legacy.ok,false,'unsigned legacy mine grant is retired by default');
    const unregisteredAttack=await request('POST','/api/pvp/attack',{
      defId:foe.profile.id,requestId:'city-no-march'
    },admin.token);
    assert.equal(unregisteredAttack.ok,false,'city fight cannot bypass a registered march');
    const war=await request('POST','/api/world/war/declare',{
      defId:foe.profile.id,requestId:'witch-war-1'
    },admin.token);
    assert.equal(war.ok,true,JSON.stringify(war));
    const earlyMarch=await request('POST','/api/world/city/start',{
      defId:foe.profile.id,heroIds:['vael','sylthaine','vireo'],requestId:'witch-early-city'
    },admin.token);
    assert.equal(earlyMarch.ok,false,'war preparation is enforced by the server');
    await new Promise(resolve=>setTimeout(resolve,1600));
    const cityMarch=await request('POST','/api/world/city/start',{
      defId:foe.profile.id,heroIds:['vael','sylthaine','vireo'],requestId:'witch-city-start'
    },admin.token);
    assert.equal(cityMarch.ok,true,JSON.stringify(cityMarch));
    await new Promise(resolve=>setTimeout(resolve,35));
    const attack=await request('POST','/api/pvp/attack',{
      defId:foe.profile.id,marchId:cityMarch.marchId,requestId:'witch-raid-1'
    },admin.token);
    assert.equal(attack.ok,true,JSON.stringify(attack));
    assert.ok(Array.isArray(attack.injuries.attacker) && Array.isArray(attack.injuries.defender));
    assert.ok(attack.replay?.snaps?.length===3 && attack.replay?.foe?.length===3,
      'real city fight returns both frozen squads');
    const cityReplay=mineHost.auto(attack.replay.snaps,attack.replay.foe,attack.replay.seed);
    assert.equal(cityReplay.won,attack.won,'city receipt replays with the visible real-time engine');
    const retry=await request('POST','/api/pvp/attack',{
      defId:foe.profile.id,marchId:cityMarch.marchId,requestId:'witch-raid-1'
    },admin.token);
    assert.deepEqual(sameReply(retry),sameReply(attack),'retry cannot inflict damage twice');   /* v1490: a resend is answered from a small receipt with the CURRENT ledger view (time fields such as wall.fullAt move) */
    /* v1016 (re-audit Guild #6): a march that arrives after the day's 20 attacks are used is SETTLED (no fight, no loot) - a refusal
       was never committed, so the march stayed open and counted against every later day's start cap */
    { const nyDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()-9*3600000));   /* v1081: the GAME day (starts 09:00 ET since v1065) - the calendar date failed this test every night 00:00-09:00 ET */
      await new Promise(r=>setTimeout(r,300)); await stop();
      const d0=JSON.parse(fs.readFileSync(db,'utf8')); const au=d0.users[admin.profile.id];
      au.pvpDay={k:nyDay,n:14,gold:0,coins:0};   /* v1092: EGP 0 = 15 city attacks a day (Phil's ruling 1, blueprint 25) */ for(const m of [...(au.worldCityMarches||[]),...(au.worldMineMarches||[])]) m.homeAt=0;   /* every earlier army is home */ delete d0.worldTreeControl; if(au.witch&&au.witch.heroes) for(const k of Object.keys(au.witch.heroes)) au.witch.heroes[k].hp=10000;
      fs.writeFileSync(db,JSON.stringify(d0)); await start(admin.profile.id,'20','5000');
      const capMarch=await request('POST','/api/world/city/start',{defId:foe.profile.id,heroIds:['vael','sylthaine','vireo'],requestId:'witch-city-cap'},admin.token);
      assert.equal(capMarch.ok,true,'the 15th march (the EGP 0 limit) may start: '+JSON.stringify(capMarch).slice(0,160));
      await new Promise(r=>setTimeout(r,300)); await stop();
      const d1=JSON.parse(fs.readFileSync(db,'utf8')); d1.users[admin.profile.id].pvpDay.n=15; fs.writeFileSync(db,JSON.stringify(d1));
      await start(admin.profile.id,'20','20'); await new Promise(r=>setTimeout(r,5200));
      const capped=await request('POST','/api/pvp/attack',{defId:foe.profile.id,marchId:capMarch.marchId,requestId:'witch-raid-cap'},admin.token);
      assert.equal(capped.ok,true,'a capped arrival is settled, not refused: '+JSON.stringify(capped).slice(0,160));
      assert.equal(capped.capped,true); assert.equal((capped.loot||{}).gold|0,0,'no loot');
      await new Promise(r=>setTimeout(r,300));
      const d2=JSON.parse(fs.readFileSync(db,'utf8')); const cm=((d2.users[admin.profile.id].worldCityMarches)||[]).find(m=>m.id===capMarch.marchId);
      assert.ok(!cm||cm.resolved,'the capped march is closed on disk: '+JSON.stringify(cm||{}).slice(0,120));
      await stop(); const d3=JSON.parse(fs.readFileSync(db,'utf8')); for(const m of (d3.users[admin.profile.id].worldCityMarches||[])) m.homeAt=0;   /* that army is home before the rest of the suite */
      fs.writeFileSync(db,JSON.stringify(d3)); await start(admin.profile.id,'20','4000'); }   /* 11 Nov 2026 (flakes, cluster run 154912: the fixture guard below failed - the march was home before the double-booking answer came back): a 4 s march (home at 8 s), not 1.5 s (home at 3 s); the double-booking request needed > 3 s on a loaded CT */   /* 10 Oct 2026: a 1.5 s city march (home at 3 s) so the double-booking check below runs while the march is surely out - at 20 ms it landed and came home under suite load before the mine request arrived */
    const botRaider=await request('POST','/api/register',{name:'wBotRaider',pass:'password1'});
    assert.ok(botRaider.token);
    const botGrant=await request('POST','/api/admin/led-grant',{
      userId:botRaider.profile.id,unlock:['vael','sylthaine','vireo'],
      heroKeys:['vael','sylthaine','vireo'],px:900000,heroXp:200000
    },admin.token);
    assert.equal(botGrant.ok,true);
    const botCities=await wholeMap(botRaider.token);
    const targetBot=botCities.bots[0];
    const noBotMarch=await request('POST','/api/world/city/start',{
      defId:targetBot.id,heroIds:['vael','sylthaine','vireo'],requestId:'bot-before-war'
    },botRaider.token);
    assert.equal(noBotMarch.ok,false,'signed-in bot march requires a registered war');
    const verifiedBotWar=await request('POST','/api/world/war/declare',{
      defId:targetBot.id,requestId:'bot-verified-war'
    },botRaider.token);
    assert.equal(verifiedBotWar.ok,true,JSON.stringify(verifiedBotWar));
    await new Promise(resolve=>setTimeout(resolve,250));
    const beforeBotLedger=await request('GET','/api/ledger',null,botRaider.token);
    const botMarch=await request('POST','/api/world/city/start',{
      defId:targetBot.id,heroIds:['vael','sylthaine','vireo'],requestId:'bot-verified-start'
    },botRaider.token);
    assert.equal(botMarch.ok,true,JSON.stringify(botMarch));
    const botHeroDoubleBooked=await request('POST','/api/world/mine/start',{
      mineId:map.nodes[0].id,heroIds:['vael','sylthaine','vireo'],requestId:'bot-hero-double-book'
    },botRaider.token);
    assert.ok(Date.now()<botMarch.homeAt,'fixture: the double-booking check ran while the city march was still out');
    assert.equal(botHeroDoubleBooked.ok,false,'a city march keeps its heroes off a simultaneous mine trip');
    assert.match(botHeroDoubleBooked.error,/already marching/);
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,botMarch.arriveAt-Date.now())+35));   /* the march has landed */
    const forgedBotTarget=await request('POST','/api/pvp/attack',{
      defId:'bot_crystor_999',marchId:botMarch.marchId,requestId:'bot-forged-target'
    },botRaider.token);
    assert.equal(forgedBotTarget.ok,false,'a valid march cannot be redirected to a fabricated bot');
    const botFight=await request('POST','/api/pvp/attack',{
      defId:targetBot.id,marchId:botMarch.marchId,heroIds:['hollow'],requestId:'bot-verified-fight'
    },botRaider.token);
    assert.equal(botFight.ok,true,JSON.stringify(botFight));
    const botReplay=mineHost.auto(botFight.replay.snaps,botFight.replay.foe,botFight.replay.seed);   // one replay (it was run twice, back to back)
    assert.equal(botReplay.won,botFight.won,
      'bot receipt replays with the real-time fight engine');
    const botDigest=JSON.parse(botReplay.digest);
    const botWounds=await request('GET','/api/witch/state',null,botRaider.token);
    for(const snap of botFight.replay.snaps){
      const row=botDigest.u.find(u=>u[0]===snap.key&&u[1]==='ally');
      const hero=botWounds.heroes.find(h=>h.key===snap.key);
      assert.ok(row&&hero,'the bot replay and Hut both identify the marched hero');
      assert.equal(hero.hp,Math.round(Math.max(0,Math.min(snap.worldEntryHpCap,row[3]))/snap.maxHp*10000),
        'bot battle end health persists in the Witches Hut');
    }
    assert.deepEqual(await request('POST','/api/pvp/attack',{
      defId:targetBot.id,marchId:botMarch.marchId,requestId:'bot-verified-fight'
    },botRaider.token),botFight,'retry cannot pay bot loot or wound heroes twice');
    const afterBotLedger=await request('GET','/api/ledger',null,botRaider.token);
    assert.equal(afterBotLedger.gold-beforeBotLedger.gold,botFight.loot.gold);
    assert.equal(afterBotLedger.guildCoins-beforeBotLedger.guildCoins,botFight.loot.guildCoins);
    const forgedMarchEarn=await request('POST','/api/tx/earn',{
      what:'gold',reason:'march',amount:500,requestId:'bot-forged-earn'
    },botRaider.token);
    assert.equal(forgedMarchEarn.ok,false,'unverified browser march cannot mint gold');
    const hurt=await request('GET','/api/witch/state',null,foe.token);
    assert.ok(hurt.heroes.length>0,'defending heroes keep permanent wounds');
    const target=hurt.heroes.reduce((a,b)=>a.healCost>=b.healCost?a:b);
    const fullCost=target.power*0.1*(10000-target.hp)/10000;
    assert.ok(fullCost>0,'the wounded hero has a positive healing cost');
    await stop();
    const partlyFilled=JSON.parse(fs.readFileSync(db,'utf8'));
    partlyFilled.users[foe.profile.id].witch.brew=fullCost/2;
    partlyFilled.users[foe.profile.id].witch.tickAt=Date.now();
    fs.writeFileSync(db,JSON.stringify(partlyFilled));
    await start(admin.profile.id);
    const healed=await request('POST','/api/witch/heal',{
      hero:target.key,requestId:'witch-heal-1'
    },foe.token);
    assert.equal(healed.ok,true,JSON.stringify(healed));
    assert.ok(healed.result.after>healed.result.before);
    assert.ok(healed.result.after<10000,'a half-cost pot heals only part of the missing health');
    assert.ok(healed.result.spent<=fullCost/2+1e-6,'partial healing cannot overspend the pot');
    const healedRetry=await request('POST','/api/witch/heal',{
      hero:target.key,requestId:'witch-heal-1'
    },foe.token);
    assert.deepEqual(sameReply(healedRetry),sameReply(healed),'heal retry cannot spend brew twice');   /* v1490: a resend is answered from a small receipt with the CURRENT ledger view (time fields such as wall.fullAt move) */
    const purchased=await request('POST','/api/witch/buy-brew',{
      tier:'first',requestId:'witch-buy-1'
    },foe.token);
    assert.equal(purchased.ok,true,JSON.stringify(purchased));
    assert.equal(purchased.result.gems,50);
    const purchasedRetry=await request('POST','/api/witch/buy-brew',{
      tier:'first',requestId:'witch-buy-1'
    },foe.token);
    assert.deepEqual(sameReply(purchasedRetry),sameReply(purchased),'shop retry cannot charge diamonds twice');   /* v1490: a resend is answered from a small receipt with the CURRENT ledger view (time fields such as wall.fullAt move) */
    const node=map.nodes.find(n=>n.level===1);
    assert.ok(node);
    const mining=await request('POST','/api/world/mine/start',{
      mineId:node.id,heroIds:['vael','sylthaine','vireo'],requestId:'mine-start-1'
    },admin.token);
    assert.equal(mining.ok,true,JSON.stringify(mining));
    const fake=await request('POST','/api/world/mine/start',{
      mineId:'mn999999_0',heroIds:['vael'],requestId:'mine-fake-1'
    },admin.token);
    assert.equal(fake.ok,false,'a forged mine id is refused');
    await new Promise(resolve=>setTimeout(resolve,60));
    const mined=await request('POST','/api/world/mine/resolve',{
      marchId:mining.marchId,requestId:'mine-resolve-1'
    },admin.token);
    assert.equal(mined.ok,true,JSON.stringify(mined));
    assert.equal(mined.won,true,'high-level squad should clear a level-one mine');
    assert.equal(mined.granted,require('../server/mine-haul.js').haul(1));   /* v1210 (Phil 22 Oct: "Remove the cap"): a level-1 mine pays its full haul with no guild, no 15 clamp (v1535: 600, server/mine-haul.js) */
    assert.equal(mined.garrison.length,5);
    assert.ok(mined.injuries.length>0,'mine fight records hero injuries');
    assert.ok(mined.replay&&mined.replay.snaps.length===3,'mine returns the real battle snapshot');
    const replayed=mineHost.auto(mined.replay.snaps,mined.replay.foe,mined.replay.seed);
    assert.equal(replayed.won,mined.won,'mine receipt replays in the client combat engine');
    const finalHp=JSON.parse(replayed.digest).u.filter(u=>u[1]==='ally');
    for(const wound of mined.injuries){
      assert.ok(finalHp.some(u=>u[0]===wound.key),'wounded hero appears in real-time digest');
      assert.ok(wound.after<=wound.before,'world fight cannot cure permanent injury');
    }
    const minedRetry=await request('POST','/api/world/mine/resolve',{
      marchId:mining.marchId,requestId:'mine-resolve-2'
    },admin.token);
    /* v1520 (march-slim): a late read of a settled march's report carries the CURRENT Witches Hut view (its time fields such as fullAt move) -
       the report itself must be identical, and the heroes' wounds in that view must not have moved (no second injury) */
    const noWitch=b=>Object.assign({},b,{witch:undefined}), wounds=b=>((b.witch&&b.witch.heroes)||[]).map(h=>[h.key,h.hp]);
    assert.deepEqual(noWitch(minedRetry),noWitch(mined),'mine cannot pay or injure twice');
    assert.deepEqual(wounds(minedRetry),wounds(mined),'mine retry shows the same wounds (no second injury)');
    // Keep a real-duration route check separate from the short fixture march above.
    // It verifies the server refuses early settlement without waiting hours for arrival.
    await stop();
    await start(admin.profile.id,'0');
    const botWoundsAfterRestart=await request('GET','/api/witch/state',null,botRaider.token);
    assert.deepEqual(botWoundsAfterRestart.heroes.map(h=>[h.key,h.hp]),
      botWounds.heroes.map(h=>[h.key,h.hp]),'NPC battle injuries survive a server restart');
    const botReceiptAfterRestart=await request('POST','/api/pvp/attack',{
      defId:targetBot.id,marchId:botMarch.marchId,requestId:'bot-retry-after-restart'
    },botRaider.token);
    assert.deepEqual(botReceiptAfterRestart,botFight,'a resolved NPC march cannot pay again after restart');
    const botLedgerAfterRestart=await request('GET','/api/ledger',null,botRaider.token);
    assert.equal(botLedgerAfterRestart.gold,afterBotLedger.gold);
    assert.equal(botLedgerAfterRestart.guildCoins,afterBotLedger.guildCoins);
    const persistedCastle=await request('GET','/api/world/state',null,admin.token);
    assert.equal(persistedCastle.region,castle.region,'assigned home region survives a server restart');
    assert.equal(persistedCastle.x,castle.x,'random castle square survives a server restart');
    assert.equal(persistedCastle.y,castle.y);
    const secondNode=map.nodes.find(n=>n.level===1&&n.id!==node.id);
    assert.ok(secondNode);
    const timedT0=Date.now();   // v1490: the recall below sends the troops home after as long as they have been out - measured from here
    const timed=await request('POST','/api/world/mine/start',{
      mineId:secondNode.id,heroIds:['vael','sylthaine','vireo'],requestId:'mine-production-timer'
    },admin.token);
    assert.equal(timed.ok,true,JSON.stringify(timed));
    assert.ok(timed.travel>=60000,'real march travel has at least one full minute');
    assert.equal(timed.gather,38*60000,'level-one gather uses the full production timer');
    assert.equal(timed.arriveAt,timed.depart+timed.travel+timed.gather);
    const L=require('../server/world-location.js');
    const expectedDistance=L.marchSquares(castle,secondNode);   // v1227: 220-grid squares (march times never follow the grid)
    // v881 (Phil 1 Oct): the part of a march inside the Void takes twice as long, so a random castle can cross it
    const expectedTravel=require('../server/world-void-timing.js').plan(castle,secondNode,expectedDistance*60000).travelMs;
    assert.equal(timed.travel,expectedTravel,'real travel uses the server-assigned castle square');
    const premature=await request('POST','/api/world/mine/resolve',{
      marchId:timed.marchId,requestId:'mine-too-early'
    },admin.token);
    assert.equal(premature.ok,false,'mine cannot resolve before real arrival');
    assert.equal(premature.arriveAt,timed.arriveAt);
    /* v1249 (Phil 1 Nov: "if your troops are marching ... You cannot teleport"): with this march out a teleport is refused; a recall brings them home (1 s here, they had barely left) and the castle may move again */
    const outTele=await request('POST','/api/world/relocate',{kind:'wild',requestId:'tele-troops-out'},admin.token);
    assert.equal(outTele.ok,false); assert.match(String(outTele.error||''),/troops are out/);
    const recalled=await request('POST','/api/world/mine/recall',{marchId:timed.marchId,requestId:'mine-recall-home'},admin.token);
    assert.equal(recalled.ok,true,JSON.stringify(recalled));
    /* v1490 (suite 1204-122744 failed here: "Your troops are out (1)"): the trip back takes max(1 s, the time they were out) (server.js
       /api/world/mine/recall), which on a loaded suite host is more than the old fixed 1.3 s - wait for that, plus 300 ms */
    await new Promise(r=>setTimeout(r,Math.max(1000,Date.now()-timedT0)+300));
    const occupied=new Set(map.nodes.flatMap(n=>L.GEO.mineKeys(n.x,n.y)));   // v1227: a mine holds the 4 cells around its intersection
    const otherCities=await wholeMap(admin.token);
    for(const c of otherCities.cities||[]) for(const k of L.footKeys(c.x,c.y)) occupied.add(k);
    /* v1226 realm map: the picker reads the sea from world-realm.js (the same set as the server's list); the state names the realm */
    assert.deepEqual(castle.terrainBlockedCells,[],'world state no longer resends the 36k sea keys');
    assert.equal(castle.realm,require('../world-realm.js').META.version,'world state names the realm map version');
    const terrainKeys=new Set(require('../world-realm.js').blockedKeys());
    assert.equal(terrainKeys.size,require('../server/world-terrain-blocked.json').count,'the client realm module and the server list are the same squares');
    const _tc=require('../server/world-terrain-blocked.json').cells;   /* 3 Oct audit: four real outline cells (the old four stopped being terrain in v902) */
    for(const [i,key] of [_tc[0],_tc[Math.floor(_tc.length/3)],_tc[Math.floor(2*_tc.length/3)],_tc[_tc.length-1]].entries()){
      assert.ok(terrainKeys.has(key));
      const [cx,cy]=key.split(',').map(Number);
      const denied=await request('POST','/api/world/relocate',{
        kind:'targeted',x:L.cornerX(Math.min(cx,L.GRID_COLS-L.FOOT)),y:L.cornerY(Math.min(cy,L.GRID_ROWS-L.FOOT)),requestId:'blocked-terrain-'+i
      },admin.token);
      assert.equal(denied.ok,false,'server rejects a sea square');
    }
    /* Phil 30 Oct 2026: "the city should not be able to be teleported onto" - a city square of your OWN region (land, not sea) is refused */
    const R_=require('../world-realm.js');
    const ownCity=R_.META.cities.flatMap(c=>c.cells).filter(([cx,cy])=>R_.landZone(cx,cy)===castle.region&&L.footprint(L.cornerX(cx),L.cornerY(cy)).every(([a,b])=>R_.isLand(a,b)));   // v1227: a castle square of land that touches the city
    assert.ok(ownCity.length>0,'the fixture region has city land squares');
    for(const [i,[cx,cy]] of [ownCity[0],ownCity[ownCity.length>>1],ownCity[ownCity.length-1]].entries()){
      assert.ok(terrainKeys.has(cx+','+cy),'a city square is in the blocked set');
      const denied=await request('POST','/api/world/relocate',{kind:'targeted',x:L.cornerX(cx),y:L.cornerY(cy),requestId:'blocked-city-'+i},admin.token);
      assert.equal(denied.ok,false,'server rejects a city square');
      assert.match(denied.error,/city/,'the refusal names the city');
    }
    const afterBlocked=await request('GET','/api/world/state',null,admin.token);
    assert.equal(afterBlocked.teleUsed,0,'a blocked teleport does not consume the daily move');
    assert.equal(L.castleKey(afterBlocked.x,afterBlocked.y),L.castleKey(castle.x,castle.y));
    for(const key of terrainKeys) occupied.add(key);
    const own0=new Set(L.footKeys(castle.x,castle.y));
    // v1227: a castle square = FOOT x FOOT cells starting at (cx,cy); free when no cell is taken and the rules allow it
    function freeTarget(home,except){
      for(let cy=0;cy<=L.GRID_ROWS-L.FOOT;cy++) for(let cx=0;cx<=L.GRID_COLS-L.FOOT;cx++){
        const x=L.cornerX(cx),y=L.cornerY(cy);
        if(L.castleKey(x,y)!==except&&!L.footKeys(x,y).some(k=>occupied.has(k)&&!own0.has(k))&&L.targetAllowed(home,x,y)) return {x,y};
      }
      throw Error('No free teleport target in the fixture');
    }
    let firstTarget=null;
    const T=require('../world-realm.js').META.tree;
    for(const key of terrainKeys){
      const [cx,cy]=key.split(',').map(Number);
      if(Math.abs(cx-T.cx)<=40&&Math.abs(cy-T.cy)<=40) continue; // use a crystal edge, not the tree
      for(const [dx,dy] of [[1,0],[-L.FOOT,0],[0,1],[0,-L.FOOT]]){
        const nx=cx+dx,ny=cy+dy;
        if(nx<0||ny<0||nx>L.GRID_COLS-L.FOOT||ny>L.GRID_ROWS-L.FOOT) continue;
        const x=L.cornerX(nx),y=L.cornerY(ny);
        if(L.footKeys(x,y).some(k=>occupied.has(k))||L.footKeys(x,y).some(k=>own0.has(k))) continue;
        if(L.targetAllowed(castle.region,x,y)){ firstTarget={x,y}; break; }
      }
      if(firstTarget) break;
    }
    assert.ok(firstTarget,'an open floor square next to the crystal footprint exists');
    /* v1009 (re-audit World #4): a targeted teleport onto your own square is refused and charges nothing (the next move still uses the free one) */
    const own=await request('POST','/api/world/relocate',{kind:'targeted',x:castle.x,y:castle.y,requestId:'world-own-square'},admin.token);
    assert.equal(own.ok,false,'teleport onto your own square is refused: '+JSON.stringify(own).slice(0,120));
    assert.match(String(own.error||''),/already on that square/);
    const move=await request('POST','/api/world/relocate',{
      kind:'targeted',...firstTarget,requestId:'world-free-teleport'
    },admin.token);
    assert.equal(move.ok,true,JSON.stringify(move));
    assert.equal(move.teleUsed,1);
    assert.equal(move.x,firstTarget.x);
    const moveRetry=await request('POST','/api/world/relocate',{
      kind:'targeted',...firstTarget,requestId:'world-free-teleport'
    },admin.token);
    assert.deepEqual(sameReply(moveRetry),sameReply(move),'teleport retry does not consume another use');   /* v1490: a resend is answered from a small receipt with the CURRENT ledger view (time fields such as wall.fullAt move) */
    const secondTarget=freeTarget(castle.region,L.castleKey(move.x,move.y));
    const noScroll=await request('POST','/api/world/relocate',{
      kind:'targeted',...secondTarget,requestId:'world-no-scroll'
    },admin.token);
    assert.equal(noScroll.ok,false,'second same-day targeted teleport needs a scroll');
    const boughtScroll=await request('POST','/api/world/buy-scrolls',{
      offer:'targeted1',requestId:'world-buy-one-scroll'
    },admin.token);
    assert.equal(boughtScroll.ok,true,JSON.stringify(boughtScroll));
    assert.equal(boughtScroll.teleScrolls,1);
    const spentScroll=await request('POST','/api/world/relocate',{
      kind:'targeted',...secondTarget,requestId:'world-use-scroll'
    },admin.token);
    assert.equal(spentScroll.ok,true,JSON.stringify(spentScroll));
    assert.equal(spentScroll.teleScrolls,0);
    const otherRegion=L.REGION_KEYS.find(k=>k!==castle.region);
    const transfer=await request('POST','/api/world/relocate',{
      kind:'transfer',region:otherRegion,requestId:'world-free-transfer'
    },admin.token);
    assert.equal(transfer.ok,true,JSON.stringify(transfer));
    assert.equal(transfer.region,otherRegion);
    const repeatTransfer=await request('POST','/api/world/relocate',{
      kind:'transfer',region:castle.region,requestId:'world-paid-transfer-no-gems'
    },admin.token);
    assert.equal(repeatTransfer.ok,false,'second transfer requires 1000 diamonds');
    const wild=await request('POST','/api/world/relocate',{
      kind:'wild',requestId:'world-free-wild'
    },admin.token);
    assert.equal(wild.ok,true,JSON.stringify(wild));
    assert.equal(wild.region,otherRegion);
    await stop();
    await start(admin.profile.id,'0','0');
    const traveler=await request('POST','/api/register',{name:'wTraveler',pass:'password1'});
    assert.ok(traveler.token);
    const travelGrant=await request('POST','/api/admin/led-grant',{
      userId:traveler.profile.id,unlock:['vael','sylthaine','vireo'],
      heroKeys:['vael','sylthaine','vireo'],px:900000,heroXp:200000
    },admin.token);
    assert.equal(travelGrant.ok,true);
    const travelWar=await request('POST','/api/world/war/declare',{
      defId:foe.profile.id,requestId:'travel-war'
    },traveler.token);
    assert.equal(travelWar.ok,true,JSON.stringify(travelWar));
    await new Promise(resolve=>setTimeout(resolve,250));
    const longCity=await request('POST','/api/world/city/start',{
      defId:foe.profile.id,heroIds:['vael','sylthaine','vireo'],requestId:'travel-city'
    },traveler.token);
    assert.equal(longCity.ok,true,JSON.stringify(longCity));
    assert.ok(longCity.travel>=60000,'city travel uses a real minute or more');
    const tooSoon=await request('POST','/api/pvp/attack',{
      defId:foe.profile.id,marchId:longCity.marchId,requestId:'travel-too-soon'
    },traveler.token);
    assert.equal(tooSoon.ok,false,'city fight cannot settle before server arrival');
    assert.equal(tooSoon.arriveAt,longCity.arriveAt);
    await stop();
    const saved=JSON.parse(fs.readFileSync(db,'utf8'));
    saved.users[foe.profile.id].witch.hp={vael:0,sylthaine:0,vireo:0};
    fs.writeFileSync(db,JSON.stringify(saved));
    await start(admin.profile.id,'0','20');
    const fallenField=await request('GET','/api/world/mines',null,foe.token);
    const fallenMine=await request('POST','/api/world/mine/start',{
      mineId:fallenField.nodes.find(n=>n.level===1).id,
      heroIds:['vael','sylthaine','vireo'],requestId:'fallen-mine-start'
    },foe.token);
    assert.equal(fallenMine.ok,false,'a 0%-HP hero cannot depart for a mine fight');
    assert.match(fallenMine.error,/0% HP/);
    const fallenWar=await request('POST','/api/world/war/declare',{
      defId:admin.profile.id,requestId:'fallen-city-war'
    },foe.token);
    assert.equal(fallenWar.ok,true,JSON.stringify(fallenWar));
    await new Promise(resolve=>setTimeout(resolve,250));
    const fallenCity=await request('POST','/api/world/city/start',{
      defId:admin.profile.id,heroIds:['vael'],requestId:'fallen-city-start'
    },foe.token);
    assert.equal(fallenCity.ok,false,'a 0%-HP hero cannot depart for a city fight');
    assert.match(fallenCity.error,/0% HP/);
    await stop();
    const minimallyHealed=JSON.parse(fs.readFileSync(db,'utf8'));
    minimallyHealed.users[foe.profile.id].witch.hp.vael=1;
    fs.writeFileSync(db,JSON.stringify(minimallyHealed));
    await start(admin.profile.id,'0','20');
    const revivedCity=await request('POST','/api/world/city/start',{
      defId:admin.profile.id,heroIds:['vael'],requestId:'revived-city-start'
    },foe.token);
    assert.equal(revivedCity.ok,true,'a positive partial heal gives the hero at least one combat HP');
    await stop();
    const fallenAgain=JSON.parse(fs.readFileSync(db,'utf8'));
    fallenAgain.users[foe.profile.id].witch.hp.vael=0;
    fs.writeFileSync(db,JSON.stringify(fallenAgain));
    await start(admin.profile.id,'0','20');
    const undefRaider=await request('POST','/api/register',{name:'wUndefRaid',pass:'password1'});
    assert.ok(undefRaider.token);
    const undefGrant=await request('POST','/api/admin/led-grant',{
      userId:undefRaider.profile.id,unlock:['vael','sylthaine','vireo'],
      heroKeys:['vael','sylthaine','vireo'],px:900000,heroXp:200000
    },admin.token);
    assert.equal(undefGrant.ok,true);
    await stop();
    const capped=JSON.parse(fs.readFileSync(db,'utf8'));
    capped.users[undefRaider.profile.id].led.gold=2000000000-70;
    capped.users[undefRaider.profile.id].led.guildCoins=50000000-7;
    fs.writeFileSync(db,JSON.stringify(capped));
    await start(admin.profile.id,'0','20');
    const cappedBefore=await request('GET','/api/ledger',null,undefRaider.token);
    const undefWar=await request('POST','/api/world/war/declare',{
      defId:foe.profile.id,requestId:'undef-war'
    },undefRaider.token);
    assert.equal(undefWar.ok,true);
    await new Promise(resolve=>setTimeout(resolve,250));
    const undefStart=await request('POST','/api/world/city/start',{
      defId:foe.profile.id,heroIds:['vael','sylthaine','vireo'],requestId:'undef-start'
    },undefRaider.token);
    assert.equal(undefStart.ok,true,JSON.stringify(undefStart));
    await new Promise(resolve=>setTimeout(resolve,35));
    const undefFight=await request('POST','/api/pvp/attack',{
      defId:foe.profile.id,marchId:undefStart.marchId,requestId:'undef-resolve'
    },undefRaider.token);
    assert.equal(undefFight.ok,true,JSON.stringify(undefFight));
    assert.equal(undefFight.won,true,'an undefended castle falls without a fabricated battle');
    assert.equal(undefFight.replay,null,'no defenders means no battle replay');
    assert.deepEqual(undefFight.injuries.attacker,[],'no fight means no new attacker injury');
    const cappedAfter=await request('GET','/api/ledger',null,undefRaider.token);
    assert.equal(undefFight.loot.gold,cappedAfter.gold-cappedBefore.gold,
      'city receipt names only gold actually credited at the wallet ceiling');
    assert.equal(undefFight.loot.guildCoins,cappedAfter.guildCoins-cappedBefore.guildCoins,
      'city receipt names only guild coins actually credited at the wallet ceiling');
    assert.deepEqual(undefFight.loot,{gold:0,guildCoins:0,undefended:true});   /* v1080 (scan 2 #2): an undefended castle pays nothing (was {gold:70,guildCoins:7} at the wallet ceiling) */
    await stop();
    await start(admin.profile.id,'0','0','0');
    const cityRetryAfterRestart=await request('POST','/api/pvp/attack',{
      defId:foe.profile.id,marchId:undefStart.marchId,requestId:'undef-retry-after-restart'
    },undefRaider.token);
    assert.deepEqual(cityRetryAfterRestart,undefFight,
      'a resolved real-city march replays its receipt after restart with a new request ID');
    const cappedAfterRestart=await request('GET','/api/ledger',null,undefRaider.token);
    assert.equal(cappedAfterRestart.gold,cappedAfter.gold,'city retry cannot grant gold twice');
    assert.equal(cappedAfterRestart.guildCoins,cappedAfter.guildCoins,'city retry cannot grant guild coins twice');
    await stop();
    const oldWall=JSON.parse(fs.readFileSync(db,'utf8'));
    oldWall.users[foe.profile.id].wall=[{key:'konwu'},{key:'grosk'},{key:'vulmar'}];
    oldWall.users[foe.profile.id].witch.hp={vael:10000,sylthaine:10000,vireo:10000};
    fs.writeFileSync(db,JSON.stringify(oldWall));
    await start(admin.profile.id,'0','20','0');
    const legacyMarch=await request('POST','/api/world/city/start',{
      defId:foe.profile.id,heroIds:['vael','sylthaine','vireo'],requestId:'old-wall-start'
    },undefRaider.token);
    assert.equal(legacyMarch.ok,true,JSON.stringify(legacyMarch));
    await new Promise(resolve=>setTimeout(resolve,35));
    const legacyFight=await request('POST','/api/pvp/attack',{
      defId:foe.profile.id,marchId:legacyMarch.marchId,requestId:'old-wall-resolve'
    },undefRaider.token);
    assert.equal(legacyFight.ok,true,JSON.stringify(legacyFight));
    assert.ok(legacyFight.replay,'an old unowned placeholder wall must fight with real starters');
    assert.deepEqual(legacyFight.replay.foe.map(h=>h.key),['vael','sylthaine','vireo'],
      'the old placeholder wall must resolve against its owned starter heroes');
    assert.equal(legacyFight.injuries.defender.length,3,
      'the placeholder wall cannot give a no-combat free win');
    const warClock=await request('POST','/api/register',{name:'wWarClock',pass:'password1'});
    assert.ok(warClock.token);
    const clockGrant=await request('POST','/api/admin/led-grant',{
      userId:warClock.profile.id,unlock:['vael','sylthaine','vireo'],
      heroKeys:['vael','sylthaine','vireo'],px:900000,heroXp:200000
    },admin.token);
    assert.equal(clockGrant.ok,true);
    const declaredAt=Date.now();
    const freshWar=await request('POST','/api/world/war/declare',{
      defId:foe.profile.id,requestId:'production-prep-war'
    },warClock.token);
    assert.equal(freshWar.ok,true,JSON.stringify(freshWar));
    assert.ok(freshWar.readyAt-declaredAt>=30*60000-1000,'production war prep lasts 30 minutes');
    const prepRefusal=await request('POST','/api/world/city/start',{
      defId:foe.profile.id,heroIds:['vael','sylthaine','vireo'],requestId:'production-prep-refusal'
    },warClock.token);
    assert.equal(prepRefusal.ok,false,'cannot attack during production war prep');
    await stop();
    const history=JSON.parse(fs.readFileSync(db,'utf8'));
    const t=Date.now(), marches=history.users[warClock.profile.id].worldMineMarches=[];
    for(let i=0;i<101;i++) marches.push({id:'expired-'+i,resolved:true,
      resolvedAt:t-3*86400000,homeAt:t-3*86400000,receipt:{ok:true}});
    marches.push({id:'recent-receipt',resolved:true,resolvedAt:t-3600000,
      homeAt:t-3600000,receipt:{ok:true,retained:true}});
    marches.push({id:'unfinished-trip',resolved:false,homeAt:t-3*86400000,heroIds:['vex']});
    const cityHistory=history.users[warClock.profile.id].worldCityMarches=[];
    for(let i=0;i<101;i++) cityHistory.push({id:'expired-city-'+i,defId:foe.profile.id,
      resolved:true,resolvedAt:t-3*86400000,homeAt:t-3*86400000,receipt:{ok:true}});
    cityHistory.push({id:'recent-city',defId:foe.profile.id,resolved:true,
      resolvedAt:t-3600000,homeAt:t-3600000,receipt:{ok:true,retained:true}});
    cityHistory.push({id:'unfinished-city',defId:foe.profile.id,resolved:false,
      homeAt:t-3*86400000,heroIds:['vex']});
    fs.writeFileSync(db,JSON.stringify(history));
    await start(admin.profile.id,'20','0','0');
    const stillRetryable=await request('POST','/api/world/mine/resolve',{
      marchId:'recent-receipt',requestId:'recent-receipt-retry'
    },warClock.token);
    assert.deepEqual(stillRetryable,{ok:true,retained:true},'recent settled mine receipt survives a restart');
    const recentCity=await request('POST','/api/pvp/attack',{
      defId:foe.profile.id,marchId:'recent-city',requestId:'recent-city-retry'
    },warClock.token);
    assert.deepEqual(recentCity,{ok:true,retained:true},'recent settled city receipt survives a restart');
    const cleaned=JSON.parse(fs.readFileSync(db,'utf8')).users[warClock.profile.id];
    assert.equal(cleaned.worldMineMarches.some(m=>m.id==='expired-0'),false,'expired settled mine history is bounded');
    assert.equal(cleaned.worldMineMarches.some(m=>m.id==='unfinished-trip'),true,'unresolved mine trips are never discarded');
    assert.equal(cleaned.worldCityMarches.some(m=>m.id==='expired-city-0'),false,'expired settled city history is bounded');
    assert.equal(cleaned.worldCityMarches.some(m=>m.id==='unfinished-city'),true,'unresolved city trips are never discarded');
    await request('GET','/api/witch/state',null,warClock.token);
    await stop();
    const awayDb=JSON.parse(fs.readFileSync(db,'utf8'));
    const awayUser=awayDb.users[warClock.profile.id],awayAt=Date.now()+3600000;
    awayUser.witch.hp.vael=5000;
    awayUser.witch.hp.sylthaine=5000;
    awayUser.worldCityMarches.push({id:'heal-away-city',heroIds:['vael'],homeAt:awayAt,resolved:true});
    fs.writeFileSync(db,JSON.stringify(awayDb));
    await start(admin.profile.id,'20','0','0');
    const awayView=await request('GET','/api/witch/state',null,warClock.token);
    assert.equal(awayView.heroes.find(h=>h.key==='vael').returnAt,awayAt,
      'the Hut marks a wounded marching hero unavailable until home');
    const blockedHeal=await request('POST','/api/witch/heal',{
      hero:'vael',requestId:'heal-away-blocked'
    },warClock.token);
    assert.equal(blockedHeal.ok,false,'a hero away on a city march cannot use the cauldron');
    assert.match(blockedHeal.error,/return to your city/);
    const availableHeal=await request('POST','/api/witch/heal-all',{
      requestId:'heal-all-home-only'
    },warClock.token);
    assert.equal(availableHeal.ok,true,JSON.stringify(availableHeal));
    assert.ok(availableHeal.results.some(h=>h.key==='sylthaine'));
    assert.ok(!availableHeal.results.some(h=>h.key==='vael'),
      'Heal All skips wounded heroes who are still marching');
    await stop();
    const homeDb=JSON.parse(fs.readFileSync(db,'utf8'));
    homeDb.users[warClock.profile.id].worldCityMarches.find(m=>m.id==='heal-away-city').homeAt=Date.now()-1;
    fs.writeFileSync(db,JSON.stringify(homeDb));
    await start(admin.profile.id,'20','0','0');
    const homeHeal=await request('POST','/api/witch/heal',{
      hero:'vael',requestId:'heal-after-return'
    },warClock.token);
    assert.equal(homeHeal.ok,true,'the same hero becomes healable after arriving home');
    await stop();
    const blockedDb=JSON.parse(fs.readFileSync(db,'utf8'));
    const priorRegion=blockedDb.users[warClock.profile.id].worldLocation.region;
    blockedDb.users[warClock.profile.id].worldLocation={region:priorRegion,
      x:(85+0.5)*100/220,y:(98+0.5)*100/220};   // a 220-grid square centre, as stored before v1227
    fs.writeFileSync(db,JSON.stringify(blockedDb));
    await start(admin.profile.id,'20','0','0');
    const migrated=await request('GET','/api/world/state',null,warClock.token);
    assert.equal(migrated.region,priorRegion,'boot migration preserves the home region');
    assert.ok(!locationRules.footKeys(migrated.x,migrated.y).some(k=>new Set(migrated.terrainBlockedCells).has(k)),
      'boot migration moves a castle away from crystal terrain');
    assert.ok(locationRules.valid(migrated),'boot migration persists a valid nearby location');
    const persisted=JSON.parse(fs.readFileSync(db,'utf8')).users[warClock.profile.id].worldLocation;
    assert.equal(locationRules.castleKey(persisted.x,persisted.y),locationRules.castleKey(migrated.x,migrated.y));
    console.log('Witches Hut API integration passed');
  } finally { await stop(); fs.rmSync(dir,{recursive:true,force:true}); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
