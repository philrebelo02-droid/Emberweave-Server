'use strict';
/* v1567 (Ember audit "ATTACK SPEND ROUTES 18DEC2026" 3.2): a Group Attack spends the leader's daily attack at LAUNCH. A daily attack is used only
   when a real fight happens (as a solo castle attack on a shield: "no fight, no attack counted"; as the v1548 mine rule), so a launched Group
   Attack that ends with NO fight gives the leader's attack back - exactly once, and only on the game day it was spent.
   Real server, real rallies, restarts in flight:
   1. a rally lands on a shielded castle -> blocked, the leader gets 1 attack back, the report says so (one report, survives a restart)
   2. a retry of a landing that was already refunded (r.atk.back saved) never refunds again
   3. a rally with a real fight keeps the attack spent
   4. a rally rolled back by the server while marching (feature off -> rallyRollbackRemainder) is refunded once; a restart after it adds nothing
   5. a rally launched on day A that lands blocked on day B gives day B nothing
   6. the report line "Your daily attack was not used." is in all 16 language packs and the page (EW_LANG_EN / EW_LANG_V / EW_LANG_CV)
   CONTROL: on live 7d3a4b47a (v1566) cases 1 and 4 fail - the leader's attack stays spent. */
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), SG=require('../assets/ui/world-siege.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-rally-refund-1567-'));
const db=path.join(temp,'world.json');
const keys=['vael','sylthaine','vireo','brannus','mirelle'];
let proc,base,log='',rid=0,pass=0;
const fails=[];
function check(cond,msg){ if(cond){pass++;console.log('  ok   '+msg);} else {fails.push(msg);console.log('  FAIL '+msg);} }
function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer().on('error',reject).listen(0,'127.0.0.1',()=>{let n=s.address().port;s.close(()=>resolve(n));});});}
async function start(admin='',enabled=true){
  const port=await freePort();base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,
      SIM_WORKERS:'0',SERVER_SECRET:'local-rally-refund-fixture',WORLD_RALLY_ENABLED:enabled?'1':'0',WORLD_CITY_TEST_MS:'90000',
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
  const headers={'x-forwarded-for':player?.ip||'10.43.1.9'};
  if(player?.token)headers['x-token']=player.token;
  if(b)headers['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers,body:b?JSON.stringify(b):undefined});
  return {status:r.status,data:await r.json()};
}
async function yes(url,p,b){const {data}=await req(url,p,b);assert.equal(data.ok,true,url+' '+JSON.stringify(data).slice(0,450));return data;}
async function reports(p){const {data}=await req('/api/pvp/reports',p);assert.ok(Array.isArray(data.reports));return data.reports;}
const rally='/api/world/rallies';
async function register(name,i){const p={name,ip:'10.43.1.'+i};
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
    for(const a of pts){ const c=pts.find(q=>LOC.marchSquares(a,q)>5); if(c)return {a,c}; }
  }
  throw Error('no fixture site');
}
async function until(player,id,pred,what){
  const end=Date.now()+25_000;
  while(Date.now()<end){
    const list=await yes(rally,player), r=list.rallies.find(v=>v.id===id);
    if(r&&pred(r))return r;
    await sleep(150);
  }
  throw Error('rally '+what+' timed out: '+log);
}
const readDB=()=>JSON.parse(fs.readFileSync(db));
const n=(w,u)=>(w.users[u.id].pvpDay?.n|0);
/* the leader's line is home at once between cases, so the same heroes can go again (the fixture trip home is long) */
function homeNow(w,u){ for(const m of w.users[u.id].worldCityMarches||[]) if(m.rallyId){ m.homeAt=Date.now()-1; m.resolved=true; } }
let A,D,adm;
/* start a rally, make it due, restart so the server launches it, wait until it marches, stop: the attack is spent at launch */
async function launch(label){
  const r=(await yes(rally+'/start',A,{targetType:'castle',targetId:D.id,wait:5,heroIds:keys,requestId:'start-'+(++rid)})).rally;
  await stop();
  const w=readDB(); w.worldRallies[r.id].departAt=Date.now()-300; fs.writeFileSync(db,JSON.stringify(w));
  await start(adm.id);
  await until(A,r.id,v=>v.phase==='marching',label+' launch');
  await stop();
  return r.id;
}
/* make the marching rally land now (restart in flight), wait until it is settled */
async function land(id,label,edit){
  const w=readDB(); w.worldRallies[id].arriveAt=Date.now()-200; if(edit) edit(w); fs.writeFileSync(db,JSON.stringify(w));
  await start(adm.id);
  const done=await until(A,id,v=>v.outcome||v.phase==='cancelled',label+' landing');
  await stop();
  return done;
}
(async()=>{
  await start();
  adm=await register('RfAdmin',21); A=await register('RfLeader',22); D=await register('RfTarget',23);
  await stop();await start(adm.id);
  for(const [p,xp] of [[A,9e6],[D,0]]) await yes('/api/admin/led-grant',adm,{userId:p.id,unlock:keys,heroKeys:keys,px:900000,heroXp:xp,gems:5000});
  const made=await req('/api/guild/create',A,{name:'Refund Fixture'});assert.ok(made.data.guild,JSON.stringify(made.data));
  await sleep(600);
  const v=locations();
  await stop();
  let w=readDB();
  for(const [p,pos] of [[A,v.a],[D,v.c]]){ const u=w.users[p.id];u.worldLocation=pos;u.beginnerBroken=true;u.shieldUntil=0; }
  w.users[D.id].wall=[{key:'vael'}];
  w.users[A.id].worldWars={[D.id]:{readyAt:Date.now()-1000,expireAt:Date.now()+6*3600_000}};
  fs.writeFileSync(db,JSON.stringify(w));
  await start(adm.id);

  console.log('== 1. a Group Attack lands on a shielded castle: blocked, the leader gets the attack back ==');
  const r1=await launch('shielded');
  w=readDB(); const n0=n(w,A);
  check(n0===1,'launch spent the leader\'s daily attack (pvpDay.n '+n0+')');
  const d1=await land(r1,'shielded',w=>{ w.users[D.id].shieldUntil=Date.now()+3600_000; });
  w=readDB();
  check(d1.outcome&&d1.outcome.blocked===true,'the landing was blocked by the shield (no fight)');
  check(n(w,A)===n0-1,'the leader\'s attack was given back: pvpDay.n '+n0+' -> '+n(w,A)+' (want '+(n0-1)+')');
  check(w.worldRallies[r1]?.atk?.back===1,'the once-only flag is saved on the rally (r.atk.back)');
  await start(adm.id);
  let m1=(await reports(A)).filter(m=>m.marchId===r1);
  check(m1.length===1&&m1[0].atkBack===true,'one leader report, and it says the attack was not used (atkBack)');
  await stop();
  w=readDB();
  check(n(w,A)===n0-1,'a restart after the refund changes nothing (pvpDay.n '+n(w,A)+')');

  console.log('== 2. a retry of an already-refunded landing never refunds twice ==');
  { const r=w.worldRallies[r1]; homeNow(w,A);
    w.users[A.id].pvpDay={...w.users[A.id].pvpDay,n:1};   /* the leader used another attack meanwhile */
    r.phase='marching'; delete r.result; r.endedAt=undefined; r.arriveAt=Date.now()-200;
    if(!r.atk) r.atk={k:w.users[A.id].pvpDay.k,back:1};   /* live has no flag: give it the refunded state so the case compares the same thing */
    fs.writeFileSync(db,JSON.stringify(w)); }
  await start(adm.id);
  await until(A,r1,v=>v.outcome,'retry');
  await stop();
  w=readDB();
  check(n(w,A)===1,'the second landing of the same rally keeps today\'s count (pvpDay.n '+n(w,A)+', want 1)');
  w.users[D.id].shieldUntil=0; homeNow(w,A); fs.writeFileSync(db,JSON.stringify(w));
  await start(adm.id);

  console.log('== 3. a Group Attack with a real fight keeps the attack spent ==');
  const r3=await launch('fight');
  w=readDB(); const n3=n(w,A);
  const d3=await land(r3,'fight');
  w=readDB();
  check(d3.outcome&&d3.outcome.blocked===false,'the rally fought (not blocked)');
  check(n(w,A)===n3,'a real fight is never refunded (pvpDay.n '+n3+' -> '+n(w,A)+')');
  check(!w.worldRallies[r3]?.atk?.back,'no refund flag on a fought rally');
  homeNow(w,A); fs.writeFileSync(db,JSON.stringify(w));
  await start(adm.id);
  check(!(await reports(A)).find(m=>m.marchId===r3)?.atkBack,'the fought rally\'s report has no "not used" line');

  console.log('== 4. a marching Group Attack rolled back by the server is refunded once ==');
  const r4=await launch('rollback');
  w=readDB(); const n4=n(w,A);
  await start(adm.id,false);   /* feature off: rallyTick rolls every open rally back (rallyRollbackRemainder) */
  const by=Date.now()+12_000; let rolled=false;
  while(Date.now()<by){ const s=readDB().worldRallies[r4]; if(s?.phase==='cancelled'){rolled=true;break;} await sleep(150); }
  await stop();
  w=readDB();
  check(rolled&&w.worldRallies[r4].reason==='feature-off','the server rolled the marching rally back');
  check(n(w,A)===n4-1,'the rolled-back rally gave the attack back: pvpDay.n '+n4+' -> '+n(w,A)+' (want '+(n4-1)+')');
  check(w.worldRallies[r4]?.atk?.back===1,'the once-only flag is saved on the rolled-back rally');
  const m4=(w.users[A.id].pvpMail||[]).filter(m=>m.marchId===r4);
  check(m4.length===1&&m4[0].atkBack===true&&m4[0].rallyCancelled===true,'one leader report: cancelled, attack not used');
  await start(adm.id,false); await sleep(1500); await stop();
  await start(adm.id); await sleep(1500); await stop();
  w=readDB();
  check(n(w,A)===n4-1&&(w.users[A.id].pvpMail||[]).filter(m=>m.marchId===r4).length===1,'restarts after the rollback refund nothing more and mail nothing more (pvpDay.n '+n(w,A)+')');
  homeNow(w,A); fs.writeFileSync(db,JSON.stringify(w));
  await start(adm.id);

  console.log('== 5. launched on day A, lands blocked on day B: day B gets nothing ==');
  const r5=await launch('day');
  w=readDB();
  const today=w.users[A.id].pvpDay.k, n5=n(w,A);
  const d5=await land(r5,'day',w=>{ w.worldRallies[r5].atk={k:'2026-12-01'}; w.users[D.id].shieldUntil=Date.now()+3600_000; });   /* spent on an earlier game day */
  w=readDB();
  check(d5.outcome&&d5.outcome.blocked===true,'the day-B landing was blocked');
  check(w.users[A.id].pvpDay.k===today&&n(w,A)===n5,'day B keeps its count - no extra attack (pvpDay.n '+n5+' -> '+n(w,A)+')');
  check(!(w.users[A.id].pvpMail||[]).find(m=>m.marchId===r5)?.atkBack,'no "not used" line when nothing was given back');

  console.log('== 6. the report line in every language ==');
  const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
  const page=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8'), h8=t=>require('crypto').createHash('sha1').update(t).digest('hex').slice(0,8);
  check(CODES.every(c=>{const s=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'))['rally.attack_back'];return typeof s==='string'&&s.trim().length>0;}),'rally.attack_back is in all 16 language packs');
  check(page.includes("ewT('rally.attack_back')")&&/atkBack:r\.atkBack/.test(page)&&/rallyCancelled\?'rally\.cancelled'/.test(page),'the war report shows the line (attack-report + Embassy "gone" report)');
  check(page.includes('\nconst EW_LANG_EN='+fs.readFileSync(path.join(root,'lang','en.json'),'utf8')+';'),'the page carries the same English pack');
  const V=JSON.parse(page.match(/\nconst EW_LANG_V=(\{.*?\});/)[1]), CV=JSON.parse(page.match(/\nconst EW_LANG_CV=(\{.*?\});/)[1]);
  check(CODES.every(c=>V[c]===h8(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'))),'EW_LANG_V matches every language pack');
  check(CODES.slice(1).every(c=>CV[c]===h8(fs.readFileSync(path.join(root,'lang',c+'.content.json'),'utf8')))&&CV.qps===h8(fs.readFileSync(path.join(root,'lang','en-XA.content.json'),'utf8')),'EW_LANG_CV matches every content pack + en-XA');

  if(fails.length){ console.error('test_rally_attack_refund_1567.js: '+fails.length+' FAILED, '+pass+' passed:\n  '+fails.join('\n  ')); process.exitCode=1; }
  else console.log('test_rally_attack_refund_1567.js: '+pass+' checks passed - no fight, no attack used: blocked + rolled-back Group Attacks give the leader\'s attack back once, same game day only.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await stop();const absolute=path.resolve(temp);assert.equal(path.dirname(absolute),path.resolve(os.tmpdir()));assert.ok(path.basename(absolute).startsWith('ew-rally-refund-1567-'));fs.rmSync(absolute,{recursive:true,force:true});});
