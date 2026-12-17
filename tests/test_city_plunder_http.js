'use strict';
// Mineral-only plunder along the real castle march, settlement, ledger, and mail paths.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const root=path.join(__dirname,'..'), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-city-plunder-'));
const dbFile=path.join(tmp,'db.json'), srvFile=process.env.AUD_SERVER||'server.js';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const keys=['vael','sylthaine','vireo','brannus'], resources=['iron','crystal','silver','coal'];
let port,base,child,log='';
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){
  child=spawn(process.execPath,[srvFile],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,
    ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,NODE_ENV:'test',SIM_WORKERS:'0',
    WORLD_WAR_TEST_MS:'100',WORLD_CITY_TEST_MS:'350',SERVER_SECRET:'test-plunder',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  child.stderr.on('data',d=>{log=(log+d).slice(-3000);});
  for(const t=Date.now();Date.now()-t<30000&&child.exitCode===null;){try{if((await fetch(base+'/health')).ok)return;}catch(e){}await sleep(75);}
  throw Error('server readiness: '+log);
}
async function stop(){if(!child)return;if(child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}child=null;}
async function req(route,who,payload){
  const r=await fetch(base+route,{method:payload?'POST':'GET',headers:{'content-type':'application/json','x-token':who?.token||''},
    body:payload?JSON.stringify(payload):undefined});return r.json();
}
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function edit(fn){await sleep(400);await stop();const db=disk();fn(db);fs.writeFileSync(dbFile,JSON.stringify(db));await start();}
const waitUntil=async t=>{if(t>Date.now())await sleep(t-Date.now()+80);};
const stocks=(db,a)=>db.users[a.id].led.acad.res;
(async()=>{
  port=await freePort();base='http://127.0.0.1:'+port;await start();
  const people=[];
  for(const name of ['PlunderA','PlunderB']){
    const r=await req('/api/register',null,{name,pass:'Fixture123'});
    assert(r.token,JSON.stringify(r));const who={id:r.profile.id,token:r.token};
    await req('/api/ledger',who);people.push(who);
  }
  const [a,b]=people, initial={iron:200000,crystal:150000,silver:2,coal:250};
  await edit(db=>{for(const u of [db.users[a.id],db.users[b.id]]){
    u.created=Date.now()-864000000;u.beginnerBroken=true;u.led.px=9000000;u.led.gold=9000;u.led.gems=800;
    u.wallDur={pct:100,t:Date.now()+3600000};
    u.led.acad={lv:{academy:0},res:u.id===b.id?{...initial}:{iron:0,crystal:0,silver:0,coal:0},learn:{},incAt:Date.now()};
    for(const key of keys){u.led.unlocked[key]=true;u.led.hero[key]={xp:u.id===a.id?9000000:1,stars:u.id===a.id?5:1,pips:0,ref:0};}
    u.team=keys.map(key=>({key}));u.wall=[{key:'vael'}];
  }});
  for(const u of people) await req('/api/world/state',u);
  const war=await req('/api/world/war/declare',a,{defId:b.id,requestId:'plunder-war'});
  assert(war.ok,JSON.stringify(war));await waitUntil(war.readyAt);
  async function launch(i){const m=await req('/api/world/city/start',a,{defId:b.id,heroIds:keys,requestId:'march-'+i});
    assert(m.ok,JSON.stringify(m));await waitUntil(m.arriveAt);return m;}
  const settle=(m,rid)=>req('/api/pvp/attack',a,{defId:b.id,marchId:m.marchId,requestId:rid});
  const m=await launch(1), p=await settle(m,'hit1');
  const carry=p.loot&&p.loot.plunder&&p.loot.plunder.iron;
  assert(carry>0&&carry<150000,'standing heroes carry 5% of their HP: '+JSON.stringify(p.loot));
  const expected={iron:carry,crystal:carry,silver:2,coal:250,tears:0};
  assert(p.ok&&p.won&&p.replay,JSON.stringify(p).slice(0,250));assert.equal(p.wallPct,90); /* v1560: attacker 10+ levels above a level-0 city: 4-hero hit 8 % x 1.30 = 10.4 % (Phil 17 Dec "Actually make it max 10 levels"; was 92) */
  assert.deepEqual(p.loot.plunder,expected,'each resource takes the same carry, capped by what the base holds');
  assert.equal(p.loot.gold,0);assert.equal(p.loot.guildCoins,0,'v1508 Phil: a player castle pays only minerals');
  assert.deepEqual(await settle(m,'hit1'),p);
  assert.deepEqual(await settle(m,'hit1-late'),p,'different request id also replays the march receipt');
  const db=disk();
  assert.deepEqual(stocks(db,a),{iron:carry,crystal:carry,silver:2,coal:250});assert.deepEqual(stocks(db,b),{iron:200000-carry,crystal:150000-carry,silver:0,coal:0});
  assert.equal(db.users[b.id].led.gold,9000);assert.equal(db.users[b.id].led.gems,800);
  assert.equal(db.users[a.id].led.gold,9000,'v1508: a player castle win pays no gold');
  for(const [u,sgn] of [[a,1],[b,-1]]){
    const tx=db.users[u.id].led.txs.filter(t=>t.src==='city-plunder');assert.equal(tx.length,1);
    assert.deepEqual(tx[0].d,Object.fromEntries([...resources,'tears'].map(k=>[k,expected[k]?expected[k]*sgn:0])));
  }
  const out=(await req('/api/pvp/reports',a)).reports.find(r=>r.marchId===m.marchId);
  const lost=(await req('/api/pvp/reports',b)).reports.find(r=>r.marchId===m.marchId);
  assert.deepEqual(out.loot.plunder,expected);assert.deepEqual(lost.plunder,expected);
  await edit(db=>{
    for(const u of people) db.users[u.id].witch.hp={};
    db.users[b.id].wallDur={pct:92,t:Date.now()+3600000};
  });
  await waitUntil(m.homeAt);
  const m2=await launch(2), p2=await settle(m2,'hit2');
  assert(p2.won,JSON.stringify(p2).slice(0,220));assert.deepEqual(p2.loot.plunder,{iron:carry,crystal:carry,silver:0,coal:0,tears:0},'wall damage no longer scales the plunder');
  await edit(db=>{db.users[a.id].witch.hp={};db.users[b.id].witch.hp={vael:0};});
  await waitUntil(m2.homeAt);
  const m3=await launch(3), p3=await settle(m3,'undefended');
  assert(p3.won&&p3.loot.undefended,JSON.stringify(p3).slice(0,220));
  assert.equal(p3.loot.plunder,undefined);
  assert.deepEqual(stocks(disk(),b),{iron:200000-2*carry,crystal:150000-2*carry,silver:0,coal:0});
  console.log('Real castle plunder transfers, mails, retry/restart, repeat hit, gold exclusion and undefended gate pass');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
