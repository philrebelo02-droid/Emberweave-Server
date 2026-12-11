'use strict';
// v1524 AN EMBASSY ATTACK WHOSE SAVE FAILS. A group save that fails answers false (it does not throw); the Embassy attack's guild change
// (1 credential from the defending guild to the attacker's, red on the bar) used to be undone only on a throw - so a failed save kept the
// change in memory and the attack, settled again, took a SECOND credential. The guild change is now on the failed save's undo list.
// One world (an Embassy with no guard, a raider's march landed), settled by /api/dev/arrival-settle (SPEED_AUDIT=1) in four runs from the
// same copy: no failure; 1 failed save; and the same two with WORLD_ARRIVAL_PIPE=0. Every run: exactly 1 credential moved, the same red,
// the march fought (never sent home with no fight). Asserts, exits non-zero.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), WS=require('../server/world-store.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-embfail-1524-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0,ENV={};
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,600):''));P++;console.log('  ok   '+n);};
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'1',SERVER_SECRET:'embfail-1524',WORLD_CITY_TEST_MS:'1500',
      WORLD_ARRIVAL_TICK_MS:'600000',SPEED_AUDIT:'1',ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000',RL_MUL:'1000',MUT_PER_MIN:'100000',...ENV}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+60000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await Promise.race([d,sleep(10000)]); await sleep(300); }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.57.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); return {status:r.status,data:await r.json()}; }
async function register(name,i){ const p={name,ip:'10.57.0.'+i}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/3);i<cells.length;i+=97){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-8;dy<=8&&all;dy++) for(let dx=-8;dx<=8&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }
const edit=async(fn,admin)=>{ await sleep(400); await stop(); const w=JSON.parse(fs.readFileSync(db)); fn(w); fs.writeFileSync(db,JSON.stringify(w)); await start(admin); };
(async()=>{
  await start(); const admin=await register('EfAdmin',11), L=await register('EfLeader',12), X=await register('EfRaider',13);
  await stop(); await start(admin.id);
  for(const u of [L,X]){ const r=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:['vael','sylthaine'],heroKeys:['vael','sylthaine'],px:900000,heroXp:0}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); }
  const gA=(await req('/api/guild/create',L,{name:'Fail Keep'})).data.guild, gB=(await req('/api/guild/create',X,{name:'Fail Raiders'})).data.guild; ok(gA&&gB,'two guilds');
  const H=hub();
  await edit(w=>{ w.guilds[gA.id].level=4; w.guilds[gA.id].credentials=10; w.guilds[gB.id].credentials=0;
    w.users[L.id].guildId=gA.id; w.users[L.id].worldLocation=H.at(3,0); w.users[X.id].guildId=gB.id; w.users[X.id].worldLocation=H.at(7,0); },admin.id);
  let r; for(const [ex,ey] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){ const E=H.at(ex,ey); r=await req('/api/guild/building/place',L,{kind:'embassy',x:E.x,y:E.y}); if(r.data.code!=='taken') break; }
  ok(r.data.ok,'the Embassy is placed',r.data);
  const EV=(await req('/api/guild/mine',L)).data.guild.embassy.buildings.find(k=>k.kind==='embassy');
  r=await req('/api/world/embassy/attack/start',X,{gid:gA.id,x:EV.x,y:EV.y,heroIds:['vael'],requestId:'a1'}); ok(r.data.ok,'the raider marches on the Embassy',r.data);
  const mid=r.data.marchId;
  await sleep(1800); await stop();   // landed; the tick is off - only the dev route settles it
  const W0=fs.readFileSync(db);
  const run=async(env,failSaves,more)=>{ fs.writeFileSync(db,W0); for(const f of fs.readdirSync(temp)) if(f!=='world.json') fs.rmSync(path.join(temp,f),{recursive:true,force:true});
    ENV=Object.assign({DB_STORE:'split'},env); await start(admin.id);
    const s=await req('/api/dev/arrival-settle',admin,Object.assign({failSaves},more||{})); assert.equal(s.status,200,JSON.stringify(s.data));
    await sleep(800); await stop();
    const w=WS.readWorld(db), m=(w.users[X.id].worldCityMarches||[]).find(x=>x&&x.id===mid);
    return {s:s.data,A:w.guilds[gA.id],B:w.guilds[gB.id],m}; };
  const base0=await run({},0);
  ok(base0.m&&base0.m.resolved&&base0.m.receipt&&base0.m.receipt.penetrated&&base0.A.credentials===9&&base0.B.credentials===1&&base0.A.buildings.embassy.red>0,
    'no failure: the attack broke through - 1 credential moved, red '+base0.A.buildings.embassy.red,{A:base0.A.credentials,B:base0.B.credentials,rc:base0.m&&base0.m.receipt});
  for(const [label,env,n,more] of [['pipelined, 1 failed save',{},1],['WORLD_ARRIVAL_PIPE=0, 1 failed save',{WORLD_ARRIVAL_PIPE:'0'},1],['WORLD_ARRIVAL_PIPE=0, 3 failed saves in a row',{WORLD_ARRIVAL_PIPE:'0'},3,{failFull:1}]]){
    const x=await run(env,n,more);
    ok(x.s.saves.failed>=n,label+': the save failed ('+x.s.saves.failed+'x) and the attack settled again',[x.s.saves,x.s.stats]);
    ok(x.A.credentials===9&&x.B.credentials===1,label+': exactly 1 credential moved (the failed save\'s guild change was undone)',{A:x.A.credentials,B:x.B.credentials});
    ok(x.A.buildings.embassy.red===base0.A.buildings.embassy.red&&x.A.buildings.embassy.level===base0.A.buildings.embassy.level,label+': the same red on the bar as without a failure',{red:x.A.buildings.embassy.red,want:base0.A.buildings.embassy.red});
    ok(x.m&&x.m.resolved&&x.m.receipt&&!x.m.receipt.failed&&x.m.receipt.penetrated&&x.s.stats.voided===0,label+': the army fought (never sent home with no fight)',x.m&&x.m.receipt); }
  // right after a failed save, before the attack is settled again (one round only): the guild is back as it was - the attack never happened
  for(const [label,env] of [['pipelined',{}],['WORLD_ARRIVAL_PIPE=0',{WORLD_ARRIVAL_PIPE:'0'}]]){
    const x=await run(env,1,{rounds:1});
    ok(x.s.saves.failed>=1&&x.m&&!x.m.resolved,label+': 1 failed save, not settled again yet - the march is open again',{saves:x.s.saves,m:x.m&&x.m.resolved});
    ok(x.A.credentials===10&&x.B.credentials===0&&!(x.A.embHits&&x.A.embHits[mid])&&!(x.A.buildings.embassy.red>0),label+': the guilds on disk are as before the attack (credentials 10 / 0, no red, no hit record) - the failed save\'s guild change was undone',{A:x.A.credentials,B:x.B.credentials,red:x.A.buildings.embassy.red,hit:!!(x.A.embHits&&x.A.embHits[mid])}); }
  console.log('\ntest_embassy_save_fail_1524.js: '+P+' checks passed, 0 failed');
  try{ fs.rmSync(temp,{recursive:true,force:true}); }catch(_){}
})().catch(async e=>{ console.error('FAIL',e.message,log.slice(-1500)); try{ await stop(); }catch(_){} process.exit(1); });
