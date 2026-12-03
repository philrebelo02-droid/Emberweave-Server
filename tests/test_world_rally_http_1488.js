'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), SG=require('../assets/ui/world-siege.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-rally-1488-'));
const db=path.join(temp,'world.json');
const keys=['vael','sylthaine','vireo','brannus','mirelle'];
let proc,base,log='',rid=0;
function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer().on('error',reject).listen(0,'127.0.0.1',()=>{let n=s.address().port;s.close(()=>resolve(n));});});}
async function start(admin='',enabled=true){
  const port=await freePort();base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,
      SIM_WORKERS:'0',SERVER_SECRET:'local-rally-fixture',WORLD_RALLY_ENABLED:enabled?'1':'0',WORLD_CITY_TEST_MS:'350',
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
async function until(player,id,pred){
  const end=Date.now()+22_000;
  while(Date.now()<end){
    const list=await yes(rally,player), r=list.rallies.find(v=>v.id===id);
    if(r&&pred(r))return r;
    await sleep(180);
  }
  throw Error('rally did not settle: '+log);
}
(async()=>{
  await start();
  const adm=await register('RallyAdmin',11),a=await register('RallyLeader',12),b=await register('RallyMate',13),
    d=await register('RallyDefender',14),x=await register('RallyOutsider',15);
  await stop();await start(adm.id);
  for(const [p,xp] of [[a,9e6],[b,9e6],[d,0],[x,9e6]]) await yes('/api/admin/led-grant',adm,
    {userId:p.id,unlock:keys,heroKeys:keys,px:900000,heroXp:xp,gems:5000});
  const made=await req('/api/guild/create',a,{name:'Rally Fixture'});assert.ok(made.data.guild,JSON.stringify(made.data));
  await yes('/api/guild/request',b,{guildId:made.data.guild.id});
  assert.ok((await req('/api/guild/approve',a,{id:b.id})).data.guild);
  await sleep(600);
  const v=locations();
  await stop();
  let world=JSON.parse(fs.readFileSync(db));
  for(const [p,pos] of [[a,v.a],[b,v.b],[d,v.c],[x,v.c]]){
    const u=world.users[p.id];u.worldLocation=pos;u.beginnerBroken=true;u.shieldUntil=0;
  }
  world.users[d.id].wall=[{key:'vael'}];
  world.users[a.id].worldWars={[d.id]:{readyAt:Date.now()-1000,expireAt:Date.now()+600_000}};
  fs.writeFileSync(db,JSON.stringify(world));
  await start(adm.id);
  const invalid=await req(rally+'/start',a,{...pick('castle',d.id),wait:15});assert.equal(invalid.data.code,'wait');
  const body=pick('castle',d.id);
  const r=(await yes(rally+'/start',a,body)).rally;
  assert.equal(r.departAt-r.createdAt,300_000);
  assert.equal(r.travelMs,700);
  assert.equal((await yes(rally+'/start',a,body)).rally.id,r.id);
  assert.deepEqual((await yes(rally,x)).rallies,[]);
  assert.equal((await req(rally+'/join',x,{rallyId:r.id,requestId:'foreign',heroIds:keys})).data.code,'guild');
  const waiting=await yes(rally,b);
  assert.equal(waiting.badge,1);
  assert.ok(waiting.activeIds.includes(r.id));
  assert.equal((await yes('/api/world/marches',b)).rallyBadge,1);
  assert.equal((await req('/api/guild/mine',b)).data.guild.rallyBadge,1);
  const join={rallyId:r.id,requestId:'join-1',heroIds:keys};
  const joined=(await yes(rally+'/join',b,join)).rally;
  assert.equal(joined.lines.length,2);
  assert.equal(joined.cap,10);
  assert.equal((await yes(rally,b)).badge,0);
  const row=joined.power,help=row.helpers[0];
  assert.equal(help.uid,b.id);
  assert.equal(help.added,help.power*.15);
  assert.equal(row.total,row.base+help.added);
  assert.equal(row.heroes.length,5);
  for(const h of row.heroes){
    assert.ok(Math.abs(h.power-row.added/5)<=row.added/5*.005,JSON.stringify({h,need:row.added/5}));
    assert.ok(Object.values(h.points).every(n=>n>0));
  }
  assert.equal((await yes(rally+'/join',b,join)).rally.lines.length,2);
  const busy=await req('/api/world/siege/start',b,{siteId:v.site.id,requestId:'overlap',heroIds:keys});
  assert.match(busy.data.error,/already marching/);
  const m=(await yes('/api/world/marches',a)).marches.find(m=>m.rallyId===r.id);
  assert.ok(m&&!m.resultPending&&m.rallyPhase==='assembling');
  assert.equal((await req('/api/world/city/recall',a,{marchId:m.id,requestId:'no-recall'})).data.code,'rally-control');
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  assert.equal(world.worldRallies[r.id].lines.length,2);
  world.worldRallies[r.id].departAt=Date.now()-500;
  fs.writeFileSync(db,JSON.stringify(world));
  await start(adm.id);
  const done=await until(a,r.id,m=>m.outcome);
  assert.equal(done.outcome.won,true);
  assert.equal(done.arriveAt-done.departAt,700);
  assert.equal((await req(rally+'/join',b,{...join,requestId:'late'})).data.code,'closed');
  const mail=(await yesReports(a)),starterMail=mail.find(m=>m.marchId===r.id);
  assert.equal(mail.filter(m=>m.marchId===r.id).length,1);
  assert.equal(starterMail.battle.mineSnap.length,5);
  assert.equal(starterMail.rallyPower.helpers.length,1);
  assert.ok((await yes(rally,b)).recentIds.includes(r.id));
  const helperMail=(await yesReports(b)).find(m=>m.marchId===r.id);
  assert.ok(helperMail&&!helperMail.battle);
  assert.equal((await yes(rally,b)).rallies.find(m=>m.id===r.id).mailId,helperMail.id);
  assert.equal(helperMail.rallyPower.helpers[0].uid,b.id);
  await until(a,r.id,m=>m.phase==='done');
  const city=(await yes(rally+'/start',a,pick('city',v.site.id))).rally;
  await yes(rally+'/join',b,{rallyId:city.id,requestId:'city-join',heroIds:keys});
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  assert.equal(world.users[a.id].pvpDay.n,1);
  assert.ok(!(world.users[b.id].pvpDay?.n>0));
  world.worldRallies[city.id].departAt=Date.now()-500;
  fs.writeFileSync(db,JSON.stringify(world));
  await start(adm.id);
  const cityDone=await until(a,city.id,m=>m.outcome);
  assert.equal(cityDone.outcome.won,true);
  assert.equal(cityDone.arriveAt-cityDone.departAt,700);
  assert.equal(cityDone.travelMs,700);
  const {data:s}=await req('/api/world/sieges',a);
  assert.equal(s.sites[v.site.id].id,made.data.guild.id);
  assert.equal(s.sites[v.site.id].garrison.length,1);
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  assert.equal(world.users[a.id].pvpDay.n,2);
  assert.ok(!(world.users[b.id].pvpDay?.n>0));
  await start(adm.id);
  assert.equal((await until(a,city.id,m=>m.outcome)).outcome.won,true);
  assert.equal((await yesReports(a)).filter(m=>m.marchId===city.id).length,1);
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  const expiry=Date.now()+600_000;
  world.users[b.id].worldWars={[d.id]:{readyAt:Date.now()-1000,expireAt:expiry}};
  fs.writeFileSync(db,JSON.stringify(world));
  await start(adm.id);
  const pending=(await yes(rally+'/start',b,pick('castle',d.id))).rally;
  assert.ok((await yes('/api/world/marches',b)).marches.some(m=>m.rallyId===pending.id));
  await stop();await start(adm.id,false);
  const stopBy=Date.now()+9000;
  let released=false;
  while(Date.now()<stopBy){
    const now=await yes('/api/world/marches',b);
    assert.equal(now.rallyEnabled,false);
    const saved=JSON.parse(fs.readFileSync(db)).worldRallies[pending.id];
    if(saved?.reason==='feature-off'&&!now.marches.some(m=>m.rallyId===pending.id)){released=true;break;}
    await sleep(150);
  }
  assert.ok(released,'feature off releases reservations');
  await stop();
  world=JSON.parse(fs.readFileSync(db));
  assert.equal(world.worldRallies[pending.id].reason,'feature-off');
  assert.equal(world.users[b.id].witch?.wounds?.[keys[0]],undefined);
  console.log('Rally HTTP: closed guild scope, replay-safe reservations, busy heroes, offline dispatch + castle and city resolution, one try each, surviving garrison, restart without duplicate mail.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await stop();const absolute=path.resolve(temp);assert.equal(path.dirname(absolute),path.resolve(os.tmpdir()));assert.ok(path.basename(absolute).startsWith('ew-rally-1488-'));fs.rmSync(absolute,{recursive:true,force:true});});
async function yesReports(p){const {data}=await req('/api/pvp/reports',p);assert.ok(Array.isArray(data.reports));return data.reports;}
