'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), SG=require('../assets/ui/world-siege.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-skyfall-1488-'));
const db=path.join(temp,'world.json');
const keys=['vael','sylthaine','vireo','brannus','mirelle'];
let proc,base,log='',rid=0;
function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer().on('error',reject).listen(0,'127.0.0.1',()=>{let n=s.address().port;s.close(()=>resolve(n));});});}
async function start(admin=''){
  const port=await freePort();base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,
      SIM_WORKERS:'0',SERVER_SECRET:'local-rally-fixture',SKYFALL_SEASON_REWARDS_ENABLED:'1',WORLD_CITY_TEST_MS:'350',
      ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  log='';proc.stderr.on('data',d=>{log=(log+d).slice(-8000);});
  const end=Date.now()+35_000;
  while(Date.now()<end){if(proc.exitCode!==null)throw Error('test server stopped: '+log);try{if((await fetch(base+'/health')).ok)return;}catch(_){}await sleep(100);}
  throw Error('test server failed to boot '+log);
}
async function stop(){
  if(!proc)return;
  const c=proc;proc=null;
  if(c.exitCode!==null||c.signalCode!==null)return;
  const done=new Promise(r=>c.once('exit',r));c.kill();
  await done;
}
async function req(url,player,b){
  const headers={'x-forwarded-for':player?.ip||'10.42.1.9'};
  if(player?.token)headers['x-token']=player.token;
  if(b)headers['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers,body:b?JSON.stringify(b):undefined});
  return {status:r.status,data:await r.json()};
}
async function yes(url,p,b){const {data}=await req(url,p,b);assert.equal(data.ok,true,url+' '+JSON.stringify(data).slice(0,450));return data;}
const rally='/api/world/rallies';
const pick=(type,id)=>({targetType:type,targetId:id,wait:5,heroIds:keys,requestId:'start-'+(++rid)});
async function register(name,i){const p={name,ip:'10.42.1.'+i};
  const {data}=await req('/api/register',p,{name,pass:'localtest123'});
  assert.ok(data.token,JSON.stringify(data));Object.assign(p,{token:data.token,id:data.profile.id});return p;
}
const R=require('../server/skyfall-season-rewards.js');
const vm=require('node:vm');
function line(u,i,power){return {uid:u.id,line:i,power,sent:1};}
async function waitMail(p,place){
  for(let i=0;i<35;i++){
    const {data}=await req('/api/pvp/reports',p);
    const r=(data.reports||[]).find(x=>x.kind==='skyfall-season'&&x.place===place);
    if(r)return r;
    await sleep(220);
  }
  throw Error('season award missing: '+log);
}
async function comparePower(actor,host,boost){
  const {data:ledger}=await req('/api/ledger',actor),{data:acad}=await req('/api/academy',actor);
  assert.equal(acad.skyfallBoost?.bonus||0,boost);
  assert.equal(ledger.skyfallBoost?.bonus||0,boost);
  assert.equal(acad.lv.atk,60);
  assert.equal(acad.lv.academy,60);
  const {data:stage}=await req('/api/campaign/stage?mode=normal&node=1',actor);
  host.ctx.fixture={ledger,academy:acad,keys};
  const shown=vm.runInContext("(()=>{const {ledger,academy,keys}=fixture; ACC.token='skyfall-fixture'; LED.st=ledger; G.tech=academy.lv; G.unlocked=ledger.unlocked; adoptSkyfallAcademy(academy.skyfallBoost); G.playerXP=ledger.px; G.temple=undefined; G.starPip={}; G.starRefine={}; for(const key of keys){const h=ledger.hero[key];G.heroXP[key]=h.xp; G.starLevel[key]=h.stars; G.starPip[key]=h.pips;G.starRefine[key]=h.ref;} return keys.reduce((n,key)=>n+heroPower(key),0);})()",host.ctx);
  assert.equal(shown,stage.yourPower,'client power equals server in active or expired Skyfall state with 70% city wall');
  return {ledger,shown,academy:acad};
}
(async()=>{
  await start();
  const a=await register('SkyWinner',11),b=await register('SkyMate',12),
    f=await register('SkyFinal',13),n=await register('SkyReserve',14);
  for(const p of [a,b,f,n])await req('/api/ledger',p);
  await stop();
  let world=JSON.parse(fs.readFileSync(db)),now=Date.now();
  const [g1,g2]=['sky-fixture-A','sky-fixture-B'];
  world.guilds||={};
  world.guilds[g1]={id:g1,name:'Dawn Battle',leader:a.id,members:[a.id,b.id,n.id],level:2,exp:900};
  world.guilds[g2]={id:g2,name:'Dusk Battle',leader:f.id,members:[f.id],level:1,exp:0};
  for(const [p,g] of [[a,g1],[b,g1],[f,g2],[n,g1]]){
    const u=world.users[p.id];u.guildId=g;u.led.px=9000000;u.led.gold=1000;u.led.gems=100;u.led.guildCoins=5;u.coins=200;
    u.shields=1;u.wallDur={pct:70,t:now+3600000};u.team=keys;u.wall=keys;
    u.led.acad={lv:{academy:60,...Object.fromEntries(R.TRACKS.map(k=>[k,60]))},learn:{},res:{iron:0,crystal:0,silver:0,coal:0},incAt:now+3600000};
    for(const k of keys){u.led.unlocked[k]=true;u.led.hero[k]={xp:300000,stars:5,pips:0,ref:0};}
  }
  const ended=now-500,tid='gw_fixture_1488';
  world.tournaments={current:{id:tid,weekKey:'fixture',state:'finished',seasonRewardEligible:true,escrowedAt:now,championGuildId:g1,
    entrants:[{guildId:g1},{guildId:g2}],rounds:[{name:'F',matchIds:['f']}],matches:{f:{state:'finished',
      aGuildId:g1,bGuildId:g2,winnerGuildId:g1,seasonEndedAt:ended,
      seasonSent:{[g1]:[line(a,0,100),line(a,1,90),line(b,0,80)],[g2]:[line(f,0,110)]}}}}};
  fs.writeFileSync(db,JSON.stringify(world));await start();
  const winner=await waitMail(a,'champion'),mate=await waitMail(b,'champion'),finalist=await waitMail(f,'finalist');
  assert.equal(winner.rank,1);assert.equal(winner.share,100);assert.equal(winner.prize.gems,1050);
  assert.equal(winner.prize.goldPacks,7);assert.equal(winner.prize.resources,7);assert.equal(winner.prize.scrolls,34);
  assert.equal(winner.prize.guildCoins,3500);assert.equal(winner.prize.teleport,1);assert.equal(winner.prize.shields,2);
  assert.equal(winner.prize.academy,20);assert.equal(winner.prize.endsAt,ended+R.TERM_MS);
  assert.equal(mate.share,50);assert.equal(finalist.prize.academy,17);assert.equal(finalist.prize.gems,700);
  const no=(await req('/api/pvp/reports',n)).data.reports||[];assert.ok(!no.some(x=>x.kind==='skyfall-season'));
  const host=require('../server/sim-host.js').load(path.join(root,'emberweave-heroes.html'));
  const active=await comparePower(a,host,20);
  assert.equal(active.ledger.shields,3);assert.equal(active.ledger.arenaCoins,200);assert.equal(active.ledger.gems,1150);
  assert.equal(active.academy.res.iron,winner.prize.resEach);
  assert.equal((await req('/api/world/state',a)).data.teleScrolls,1);
  assert.equal(active.ledger.skyfallChampionUntil,ended+R.TERM_MS);
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  // v1546 (Phil 16 Dec 2026 ~13:00: "Good, remove the guild exp and arena coins"): a season place pays the guild no guild points
  assert.equal(world.guilds[g1].level,2);assert.equal(world.guilds[g1].exp,900);
  assert.equal(world.guilds[g2].level,1);assert.equal(world.guilds[g2].exp,0);
  assert.equal(world.guilds[g1].skyfallChampionUntil,ended+R.TERM_MS);
  for(const who of [a,b,f])assert.equal(world.users[who.id].led.txs.filter(x=>x.src==='skyfall:season:'+tid).length,1);
  world.users[a.id].led.acad.skyfallBoost.expiresAt=Date.now()-1;
  world.users[a.id].skyfallChampionUntil=Date.now()-1;
  fs.writeFileSync(db,JSON.stringify(world));await start();await sleep(2200);
  const mail=(await req('/api/pvp/reports',a)).data.reports;
  assert.equal(mail.filter(x=>x.kind==='skyfall-season').length,1);
  const expired=await comparePower(a,host,0);
  assert.equal(expired.ledger.skyfallChampionUntil,0);
  assert.equal(expired.ledger.gems,1150);assert.equal(expired.ledger.shields,3);
  assert(active.shown>expired.shown);
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  assert.equal(world.guilds[g1].exp,900);   // v1546: still no guild points after a restart
  console.log('Skyfall HTTP: actual mail and items, sent-only eligibility, new shares, unchanged Arena coins, 14-day boost/wall and client power parity, no double pay or guild XP on restart.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
  await stop();
  const dir=path.resolve(temp);assert.equal(path.dirname(dir),path.resolve(os.tmpdir()));assert.ok(path.basename(dir).startsWith('ew-skyfall-1488-'));
  fs.rmSync(dir,{recursive:true,force:true});
});
