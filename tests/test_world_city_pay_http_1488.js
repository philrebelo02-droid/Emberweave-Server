'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), SG=require('../assets/ui/world-siege.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-city-pay-1488-'));
const db=path.join(temp,'world.json');
const keys=['vael','sylthaine','vireo','brannus','mirelle'];
let proc,base,log='',rid=0;
function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer().on('error',reject).listen(0,'127.0.0.1',()=>{let n=s.address().port;s.close(()=>resolve(n));});});}
async function start(admin='',payEnabled=true){
  const port=await freePort();base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,
      SIM_WORKERS:'0',SERVER_SECRET:'local-rally-fixture',WORLD_RALLY_ENABLED:'1',WORLD_CITY_PAY_ENABLED:payEnabled?'1':'0',WORLD_CITY_TEST_MS:'350',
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
function locations(){
  const world=LOC.REALM;
  for(const site of SG.sites().filter(s=>s.kind==='city'&&!SG.isCapital(s))){
    const pts=[];
    for(let y=Math.round(site.cy)-23;y<=Math.round(site.cy)+23;y+=2)for(let x=Math.round(site.cx)-23;x<=Math.round(site.cx)+23;x+=2){
      const region=world.landZone(x,y), p={x:LOC.cornerX(x),y:LOC.cornerY(y),region};
      if(region&&LOC.targetAllowed(region,p.x,p.y)&&SG.distance(p,site)>=8&&SG.distance(p,site)<=19)pts.push(p);
    }
    for(const a of pts){
      const b=pts.find(q=>{const d=LOC.marchSquares(a,q);return d===4||d===5;});
      const c=pts.find(q=>LOC.marchSquares(a,q)>5&&(!b||LOC.marchSquares(b,q)>3));
      if(b&&c)return {site,a,b,c};
    }
  }
  throw Error('no fixture site');
}
const P=require('../server/world-city-pay.js');
const h=P.HOUR;
async function reports(p){const {data}=await req('/api/pvp/reports',p);return data.reports||[];}
async function spin(fn){for(let i=0;i<36;i++){const result=await fn();if(result)return result;await sleep(300);}throw Error('city pay tick did not arrive: '+log);}
(async()=>{
  await start();
  const admin=await register('PayAdmin',11),a=await register('PayLeader',12),m=await register('PayMate',13);
  await stop();await start(admin.id);
  for(const u of [a,m])await yes('/api/admin/led-grant',admin,{userId:u.id,unlock:keys,heroKeys:keys,px:900000,heroXp:u===a?9e6:0,gems:5000});
  const created=(await req('/api/guild/create',a,{name:'City Pay Test'})).data.guild;
  assert.ok(created);
  const {site,a:pos,b:matePos}=locations(), rule=P.rule(site,false);
  await sleep(500);await stop();
  let world=JSON.parse(fs.readFileSync(db)), t=Date.now();
  world.users[a.id].worldLocation=pos;world.users[m.id].worldLocation=matePos;
  world.worldSieges={version:1,rev:1,sites:{[site.id]:{type:'guild',id:created.id,name:created.name,garrison:[],since:t-10000,protectedUntil:0}}};
  world.cityPayActivatedAt=t-2*h;
  const lv={academy:10},res={iron:0,crystal:0,silver:0,coal:0};
  for(const u of [a,m])world.users[u.id].led.acad={lv:{...lv},learn:{},res:{...res},incAt:t-4*h};
  fs.writeFileSync(db,JSON.stringify(world));
  await start(admin.id);
  const ac=(await req('/api/academy',a)).data;
  const base=require('../server/academy-economy.js').ratePerHour(10);
  assert.equal(ac.cityIncomePct,rule.bonus);
  assert.equal(ac.incomePerHour,base*(1+rule.bonus/100));
  assert.equal(ac.res.iron,Math.floor(base*(2+2*(1+rule.bonus/100))));
  assert.equal((await req('/api/academy',m)).data.cityIncomePct,0);
  await yes('/api/guild/request',m,{guildId:created.id});
  assert.ok((await req('/api/guild/approve',a,{id:m.id})).data.guild);
  assert.equal((await req('/api/academy',m)).data.cityIncomePct,rule.bonus);
  const guild=(await req('/api/guild/mine',a)).data.guild;
  assert.deepEqual(guild.cityBonus,{pct:rule.bonus,sites:[site.id]});
  const cap=SG.CAPITALS[0];
  const denied=await req('/api/world/siege/start',a,{siteId:cap,heroIds:[keys[0]],requestId:'capital'});
  assert.equal(denied.data.code,'capital-level');
  const station=async (id,key)=>yes('/api/world/siege/garrison',a,{siteId:site.id,heroIds:[key],requestId:id});
  const one=await station('line1',keys[0]), two=await station('line2',keys[1]);
  assert.notEqual(one.marchId,two.marchId);
  assert.equal((await station('line1',keys[0])).marchId,one.marchId);
  const rows=async()=>(await yes('/api/world/sieges',a)).sites[site.id].garrison;
  let g=await rows();assert.equal(g.length,2);
  for(const l of g){assert.equal(l.cityPay.each,rule.each);assert.equal(l.cityPay.expiresAt-l.arriveAt,18*h);assert.equal(l.cityPay.paidHours,0);}
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  const aUser=world.users[a.id], lines=world.worldSieges.sites[site.id].garrison, at=Date.now();
  for(const [i,l] of lines.entries()){
    const elapsed=i===0?19*h:2*h+3000;
    l.arriveAt=at-elapsed;l.cityPay=P.stay(l.arriveAt);
    const march=aUser.worldCityMarches.find(x=>x.id===l.marchId);
    Object.assign(march,{arriveAt:l.arriveAt,depart:l.arriveAt-350,homeAt:l.cityPay.expiresAt+350});
  }
  fs.writeFileSync(db,JSON.stringify(world));
  await start(admin.id);
  await spin(async()=>{const g=await rows();return g.length===1&&g[0].cityPay.paidHours===2;});
  const ret=(await reports(a)).filter(r=>r.kind==='city-garrison-expired');
  assert.equal(ret.length,1);assert.equal(ret[0].marchId,one.marchId);
  const three=await station('line3',keys[0]);assert.ok(three.marchId);
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  const credits=world.users[a.id].led.txs.filter(x=>x.src==='city-garrison-hour');
  assert.deepEqual(credits.map(x=>x.d.iron).sort((a,b)=>a-b),[2*rule.each,18*rule.each]);
  for(const x of credits)assert.deepEqual(Object.values(x.d),Array(4).fill(x.d.iron));
  await start(admin.id);
  await sleep(5500);
  assert.equal((await reports(a)).filter(r=>r.kind==='city-garrison-expired').length,1);
  assert.equal((await rows()).length,2);
  await yes('/api/guild/leave',m,{});
  assert.equal((await req('/api/academy',m)).data.cityIncomePct,0);
  assert.ok((await req('/api/guild/create',m,{name:'City Pay Opponent'})).data.guild);
  const atk=await yes('/api/world/siege/start',m,{siteId:site.id,heroIds:[keys[4]],requestId:'enemy-attack'});
  await sleep(500);
  const host=require('../server/sim-host.js').load(path.join(root,'emberweave-heroes.html'));
  const fight=host.auto(atk.snaps,atk.foe,atk.seed>>>0);
  assert.equal(fight.won,false,'the seeded one-hero attacker loses to the two garrison lines');
  const done=await yes('/api/world/siege/resolve',m,{marchId:atk.marchId,requestId:'enemy-result',won:false,digest:fight.digest,build:host.buildVersion});
  assert.equal(done.won,false);
  await yes('/api/world/siege/resolve',m,{marchId:atk.marchId,requestId:'enemy-result-retry',won:false,digest:fight.digest,build:host.buildVersion});
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  assert.equal(world.users[a.id].led.txs.filter(x=>x.src==='city-garrison-hour').length,2);
  const defense=world.users[a.id].led.txs.filter(x=>x.src==='city-garrison-defense');
  /* v1514: the attacker fights the lines one by one (newest first) - each line that FOUGHT is paid its 20; the one-hero attacker falls to the first */
  assert.ok(done.fights>=1);
  assert.deepEqual(defense.map(x=>x.d.guildCoins),Array(done.fights).fill(20));
  const h0=world.worldSieges.sites[site.id],l0=h0.garrison[0],when=Date.now()-1000;
  l0.cityPay.expiresAt=when;
  const m0=world.users[a.id].worldCityMarches.find(m=>m.id===l0.marchId);
  m0.homeAt=when+350;
  const ld=world.users[a.id].led.acad,before=ld.res.iron;
  ld.incAt=Date.now()-3600000;ld.incCarry=0;
  fs.writeFileSync(db,JSON.stringify(world));
  await start(admin.id,false);
  await yes('/api/academy/collect',a,{requestId:'base-collect-'+(++rid)});
  assert.equal(JSON.parse(fs.readFileSync(db)).users[a.id].led.acad.res.iron,before+Math.floor(base));
  const baseIncome=await req('/api/academy',a);
  assert.equal(baseIncome.data.res.iron,before+Math.floor(base));
  await yes('/api/academy/collect',a,{requestId:'base-collect-'+(++rid)});
  assert.equal((await req('/api/academy',a)).data.res.iron,baseIncome.data.res.iron);
  await spin(async()=>!(await rows()).some(l=>l.marchId===l0.marchId));
  assert.ok((await reports(a)).some(r=>r.kind==='city-garrison-expired'&&r.marchId===l0.marchId));
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  assert.equal(world.users[a.id].led.txs.filter(x=>x.src==='city-garrison-hour').length,2);
  console.log('City pay HTTP: historical Academy rate and guild boundary, capital gate, two lines per player, hourly pay/caps, 18h expiry and mail, immediate restation, two defending-line rewards and restart without duplicate credit.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await stop();const absolute=path.resolve(temp);assert.equal(path.dirname(absolute),path.resolve(os.tmpdir()));assert.ok(path.basename(absolute).startsWith('ew-city-pay-1488-'));fs.rmSync(absolute,{recursive:true,force:true});});
