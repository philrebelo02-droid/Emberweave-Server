'use strict';
// Real endpoints and the exact shipped simulator, on a disposable local DB. No browser.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process'),vm=require('node:vm');
const LOC=require('../server/world-location.js'), SITE=require('../assets/ui/world-siege.js'), REALM=require('../world-realm.js');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-acad-wall-'));
const dbFile=path.join(dir,'db.json'), server=process.env.AUD_SERVER||'server.js';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const keys=['vael','sylthaine','vireo','brannus','mirelle'];
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
let base,port,child,err='';
async function start(){
  child=spawn(process.execPath,[server],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,PORT:String(port),DB_FILE:dbFile,DB_STORE:'',DATABASE_URL:'',ALLOW_NEW_GUESTS:'1',
      NODE_ENV:'test',WORLD_CITY_TEST_MS:'650',SIM_WORKERS:'0',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  child.stderr.on('data',d=>{err=(err+d).slice(-5000);});
  for(const t=Date.now();Date.now()-t<30000&&child.exitCode===null;){try{if((await fetch(base+'/health')).ok)return;}catch(e){}await delay(75);}
  throw Error('Fixture server did not start: '+err);
}
async function stop(){
  if(!child)return;
  if(child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}
  child=null;
}
async function req(route,who,payload){
  const r=await fetch(base+route,{method:payload?'POST':'GET',headers:{'Content-Type':'application/json','x-token':who?.token||''},
    body:payload?JSON.stringify(payload):undefined});
  return {status:r.status,data:await r.json()};
}
function chooseCastle(){
  for(const site of SITE.sites().filter(s=>s.kind==='city')){
    for(let x=site.cx-25;x<=site.cx+25;x++)for(let y=site.cy-25;y<=site.cy+25;y++){
      const ix=Math.floor(x),iy=Math.floor(y),region=REALM.landZone(ix,iy),loc={x:LOC.cornerX(ix),y:LOC.cornerY(iy),region};
      if(region&&LOC.targetAllowed(region,loc.x,loc.y)&&SITE.distance(loc,site)===18)return {site,loc};
    }
  }
  throw Error('No fixture castle square');
}
const hero=(list)=>{const h=list?.find(h=>h.key==='vael');assert(h,'missing vael battle snapshot');return h;};
const funded=async data=>{await stop();const disk=JSON.parse(fs.readFileSync(dbFile,'utf8'));data(disk);fs.writeFileSync(dbFile,JSON.stringify(disk));await start();};
(async()=>{
  port=await freePort();base='http://127.0.0.1:'+port;await start();
  const actors=[];
  for(const pct of [100,70,0]){
    const {data}=await req('/api/register',null,{name:'Academy'+pct,pass:'Fixture123'});
    assert(data.token,JSON.stringify(data));const who={id:data.profile.id,token:data.token,pct};
    await req('/api/ledger',who);actors.push(who);
  }
  const {site,loc}=chooseCastle();
  await delay(700);
  await funded(db=>{
    db.guilds=db.guilds||{};
    for(const [i,a] of actors.entries()){
      const u=db.users[a.id];u.role='admin';u.led.px=9000000;u.led.stam.v=110;
      for(const k of keys){u.led.unlocked[k]=true;u.led.hero[k]={xp:300000,stars:5,pips:0,ref:0};}
      u.led.acad={lv:{academy:40,atk:35,hp:35,ap:35,armor:35,mr:35,crit:35,critres:35,heal:35},learn:{},res:{},incAt:Date.now()};
      u.wallDur={pct:a.pct,t:Date.now()+3600000};
      u.team=keys;u.arenaDef=keys;
      u._arenaOffer=actors.filter(x=>x!==a).map(x=>({id:x.id,t:Date.now()}));
      const gid='wg'+i;u.guildId=gid;db.guilds[gid]={id:gid,name:'Fixture guild '+i,leader:u.id,members:[u.id],level:3,exp:0};
      if(i===0)u.worldLocation=loc;
    }
  });
  const camp=[],atk=[],def=[],power=[],warFight=[],shown=[];
  const host=require('../server/sim-host.js').load(path.join(root,'emberweave-heroes.html'));
  for(const [i,a] of actors.entries()){
    const {data:c}=await req('/api/campaign/start',a,{mode:'normal',node:1,heroIds:keys,requestId:'campaign-'+i});
    assert(c.ok,JSON.stringify(c).slice(0,220));camp.push(hero(c.snaps).maxHp);
    const {data:v}=await req('/api/arena/start',a,{team:keys,oppId:actors[(i+1)%3].id,requestId:'arena-'+i});
    assert(v.ok,JSON.stringify(v).slice(0,220));atk.push(hero(v.mySnaps).maxHp);def.push(hero(v.foeSnaps).maxHp);
    const {data:l}=await req('/api/guild-war/lines',a);
    assert(l.ok,JSON.stringify(l).slice(0,220));power.push(hero(l.lines.flatMap(l=>l.heroes)).power);
    const {data:sim}=await req('/api/guild-war/sim',a,{players:1,linesPer:1,botLevel:50,botAcad:35,captureN:1,seed:'wall-scale-test'});
    assert(sim.ok,JSON.stringify(sim).slice(0,220));
    const side=[sim.fight.a,sim.fight.d].find(x=>x.you);
    warFight.push(hero(side?.snaps).maxHp);
    const {data:ledger}=await req('/api/ledger',a), {data:academy}=await req('/api/academy',a);
    assert.equal(ledger.wall.pct,a.pct);
    host.ctx.auditWallState={ledger,academy,keys};
    const client=vm.runInContext(`(()=>{ const {ledger,academy,keys}=auditWallState; LED.st=ledger; G.tech=academy.lv; G.unlocked=ledger.unlocked; ACC.token="wall-test";
      G.playerXP=ledger.px; G.temple=undefined; G.starPip={}; G.starRefine={};
      for(const key of keys){ const h=ledger.hero[key]; G.heroXP[key]=h.xp; G.starLevel[key]=h.stars;
        G.starPip[key]=h.pips; G.starRefine[key]=h.ref; }
      return keys.reduce((sum,key)=>sum+heroPower(key),0);
    })()`,host.ctx);
    const {data:stage}=await req('/api/campaign/stage?mode=normal&node=1',a);
    assert.equal(client,stage.yourPower,'visible team power matches authoritative server at '+a.pct+'%');
    shown.push(client);
  }
  const fullHp=Math.round(10*(Math.pow(1.04,35)-1)/.04);
  assert.equal(camp[0]-camp[2],fullHp,'Campaign wall 100/0');
  assert.equal(camp[1]-camp[2],Math.round(fullHp*.7),'Campaign wall 70/0');
  assert.deepEqual(atk,camp,'Arena attacker uses same scale');
  assert.deepEqual(def,[camp[1],camp[2],camp[0]],'Arena each defender uses their own scale');
  assert.equal(new Set(power).size,1,'Skyfall real line-card power is unchanged across durability values');
  assert.equal(new Set(warFight).size,1,'Skyfall fight keeps full Academy at all wall levels');
  assert(shown[0]>shown[1]&&shown[1]>shown[2],'team power falls with wall durability');
  console.log('Campaign, Arena attacker/defender, Skyfall fight/line cards and displayed team power pass at 100/70/0');
  const a=actors[0], b=actors[1];
  const {data:m}=await req('/api/world/siege/start',a,{siteId:site.id,heroIds:keys,requestId:'siege-start'});
  assert(m.ok,JSON.stringify(m).slice(0,220));assert.equal(hero(m.snaps).maxHp,camp[0]);
  const wrong=await req('/api/world/siege/prepare',b,{marchId:m.marchId,requestId:'bad'});
  assert.equal(wrong.data.ok,false,'cannot prepare another player\'s march');
  await funded(db=>{db.users[a.id].wallDur={pct:70,t:Date.now()+3600000};});
  await delay(Math.max(0,m.arriveAt-Date.now()+25));
  /* v1514 ARRIVAL ORDER: the server fights the siege at its turn (fight-time durability); prepare / resolve read that result */
  const {data:f}=await req('/api/world/siege/prepare',a,{marchId:m.marchId,requestId:'prep'});
  assert(f.ok&&f.receipt&&f.receipt.replay,JSON.stringify(f).slice(0,220));assert.equal(hero(f.receipt.replay.snaps).maxHp,camp[1]);
  const {data:retry}=await req('/api/world/siege/prepare',a,{marchId:m.marchId,requestId:'prep-retry'});
  assert.deepEqual(retry,f,'a retry (another request id) reads the exact same result');
  const rp=f.receipt.replay, battle=host.auto(rp.snaps,rp.foe,rp.seed>>>0);
  assert.equal(battle.won,rp.won,'the replay the client plays ends the way the server fought it');
  const {data:done}=await req('/api/world/siege/resolve',a,{marchId:m.marchId,requestId:'resolve'});
  assert.deepEqual(done,f.receipt,JSON.stringify(done).slice(0,240));
  console.log('World siege is fought by the server at fight-time durability after restart and its replay replays');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
