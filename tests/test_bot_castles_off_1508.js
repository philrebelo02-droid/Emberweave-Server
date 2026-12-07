'use strict';
// v1508 (Phil 7 Dec: "All bot castles should be removed when launch day comes. Server will start fresh"):
// DB.worldBotsOff (set by the launch reset) leaves the world map with only real players' castles; a bot id can no longer be
// scouted, declared on or marched on. Control: before the switch the same player sees bot castles.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const root=path.join(__dirname,'..'), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-botsoff-'));
const dbFile=path.join(tmp,'db.json'), sleep=ms=>new Promise(r=>setTimeout(r,ms));
let port,base,child,log='',P=0;
const ok=(c,n)=>{assert.ok(c,n);P++;console.log('  ok   '+n);};
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){
  child=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,
    ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,NODE_ENV:'test',SIM_WORKERS:'0',
    WORLD_WAR_TEST_MS:'100',WORLD_CITY_TEST_MS:'350',SERVER_SECRET:'test-botsoff',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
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
const keys=['vael','sylthaine','vireo','brannus'];
async function wholeMap(who){ const out={cities:[],bots:[]};   // the whole map read as four 5 x 5-tile views (as witches-hut-api)
  for(const [c0,r0] of [[0,0],[5,0],[0,5],[5,5]]){ const t=[]; for(let c=c0;c<c0+5;c++)for(let r=r0;r<r0+5;r++)t.push(c+'_'+r);
    const d=await req('/api/world/cities?since=0&tiles='+t.join(','),who); out.cities.push(...(d.cities||[])); out.bots.push(...(d.bots||[])); }
  return out; }
(async()=>{
  port=await freePort();base='http://127.0.0.1:'+port;await start();
  const r=await req('/api/register',null,{name:'BotsOffA',pass:'Fixture123'});
  assert(r.token,JSON.stringify(r));const a={id:r.profile.id,token:r.token};
  await req('/api/ledger',a);
  await edit(db=>{const u=db.users[a.id];u.created=Date.now()-864000000;u.beginnerBroken=true;u.led.px=9000000;
    for(const key of keys){u.led.unlocked[key]=true;u.led.hero[key]={xp:9000000,stars:5,pips:0,ref:0};}u.team=keys.map(key=>({key}));});
  await req('/api/world/state',a);
  const bots0=(await wholeMap(a)).bots;
  ok(bots0.length>0,'CONTROL: before the switch the map has bot castles ('+bots0.length+')');
  const target=bots0[0];
  await edit(db=>{db.worldBotsOff=true;});
  const after=await wholeMap(a);
  ok(after.bots.length===0,'with worldBotsOff the map sends no bot castles');
  const scout=await req('/api/world/scout',a,{defId:target.id,requestId:'bo-scout'});
  ok(!scout.ok,'a former bot castle cannot be scouted: '+JSON.stringify(scout).slice(0,80));
  const war=await req('/api/world/war/declare',a,{defId:target.id,requestId:'bo-war'});
  ok(!war.ok,'war cannot be declared on a former bot castle: '+JSON.stringify(war).slice(0,80));
  const go=await req('/api/world/city/start',a,{defId:target.id,heroIds:keys,requestId:'bo-march'});
  ok(!go.ok,'no march can start on a former bot castle: '+JSON.stringify(go).slice(0,80));
  const LR=fs.readFileSync(path.join(root,'server/launch-reset.js'),'utf8');
  ok(/DB\.worldBotsOff = true;/.test(LR),'the launch reset sets the switch');
  await stop(); console.log('\ntest_bot_castles_off_1508: '+P+' passed, 0 failed');
})().catch(async e=>{console.error('FAIL',e.message,log.slice(-600));await stop();process.exit(1);});
