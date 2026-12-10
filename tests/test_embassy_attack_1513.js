'use strict';
// v1513 Embassy attacks (Phil 9 Dec 2026 11:0x): "The embassies can be attacked, when they are attacked if they penetrate they take 1 credential per attack,
// also they do temporary damage equal to 10% of the troops hp that landed. The temporary damage is displayed as red. Red health on the building bar is
// built back 3x as fast as normal buildings. You recover the embassy by buildings it" + 11:2x "The attackers guild gets the credentials added. Yes it can
// drop it a level, lowering the size of the embass".
//   1. pure rules (server/guild-buildings.js): red = 10 % of landed HP; guard points repair red 3x before building; credential moves; level drop + carry; never below 1.
//   2. a real server: own guild refused, guild-less refused, the attacker's shield breaks, today's attacks respected; a walk-in (no guard) breaks through
//      (-1 credential to the attacker's guild, red = 10 % of landed HP); a retry changes nothing; while any guard team still stands nothing happens
//      (Phil 10:3x: only clearing every guard team penetrates); a strong attack beats every team; red past the bar drops a level; the upgrade waits for the repair.
// Asserts, exits non-zero.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-embatk-1513-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0;
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,400):''));P++;console.log('  ok   '+n);};
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'0',SERVER_SECRET:'embatk-1513',WORLD_CITY_TEST_MS:'1500',
      ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+35000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await d; await sleep(200); }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.53.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); return {status:r.status,data:await r.json()}; }
async function register(name,i){ const p={name,ip:'10.53.0.'+i}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/3);i<cells.length;i+=97){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-8;dy<=8&&all;dy++) for(let dx=-8;dx<=8&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }
const edit=async(fn,admin)=>{ await sleep(400); await stop(); const w=JSON.parse(fs.readFileSync(db)); fn(w); fs.writeFileSync(db,JSON.stringify(w)); await start(admin); };

const KEYS=['vael','sylthaine','vireo','brannus','mirelle'];
const H1=3600000;
(async()=>{
  // ---------- 1. pure rules ----------
  ok(GB.redFor(123456)===12345&&GB.RED_HP_PCT===10&&GB.ATTACK_CREDENTIALS===1&&GB.RED_REPAIR_MUL===3,'red = 10 % of the landed HP (rounded down), 1 credential an attack, red rebuilt 3x');
  ok(GB.embassyBar(1)===200000&&GB.embassyBar(2)===390000&&GB.embassyBar(10)===GB.EMBASSY_UP[10][0],'the bar = the next level\'s build points (level 10 keeps the last bar)');
  { const g={buildings:{embassy:{level:1,build:1000,red:3000}},embassyGarrison:[{power:100000,arriveAt:0}]};   // 100 build points an hour
    GB.accrue(g,10*H1); ok(g.buildings.embassy.red===0&&g.buildings.embassy.build===1000,'10 h of guards (1,000 points) repair 3,000 red - 3x - and add no build yet',g.buildings.embassy);
    GB.accrue(g,15*H1); ok(g.buildings.embassy.build===1500,'once the red is gone the points build normally',g.buildings.embassy); }
  { const g={buildings:{embassy:{level:1,build:0,red:300}},embassyGarrison:[{power:100000,arriveAt:0}]};
    GB.accrue(g,H1/2); ok(g.buildings.embassy.red===150&&g.buildings.embassy.build===0,'half an hour (50 points) repairs 150 red',g.buildings.embassy);
    ok(GB.redNow(g,H1)===0&&g.buildings.embassy.red===150,'redNow projects the repair without changing anything'); }
  { const d={id:'d',credentials:5,buildings:{embassy:{level:2,build:1000}},embassyGarrison:[]}, a={id:'a',credentials:2};
    const r=GB.embassyHit(d,a,50000,0); ok(r.taken===1&&d.credentials===4&&a.credentials===3&&r.red===5000&&d.buildings.embassy.red===5000&&d.buildings.embassy.level===2&&d.buildings.embassy.build===1000,'a break-through: 1 credential to the attacker\'s guild, 5,000 red on the bar, level and build kept',{r,d,a});
    ok(GB.embassyUpgrade(d,10,1e15).code==='damaged','the upgrade waits while there is red'); }
  { const d={credentials:0,buildings:{embassy:{level:3,build:10}},embassyGarrison:[]}, a={credentials:0};
    const r=GB.embassyHit(d,a,(GB.embassyBar(3)+GB.embassyBar(2)+1000)*10,0);
    ok(r.taken===0&&d.credentials===0&&a.credentials===0,'credentials never go below 0 (nothing to take, nothing given)');
    ok(r.lost===2&&d.buildings.embassy.level===1&&d.buildings.embassy.red===1000,'red past the bar drops a level and the rest carries down (Lv3 -> Lv1, 1,000 red left)',{r,e:d.buildings.embassy}); }
  { const d={buildings:{embassy:{level:1}},embassyGarrison:[]}; GB.embassyHit(d,null,1e9,0);
    ok(d.buildings.embassy.level===1&&d.buildings.embassy.red===GB.embassyBar(1),'never below level 1: at level 1 the red stops at the bar'); }

  // ---------- 2. over HTTP ----------
  await start(); const admin=await register('EaAdmin',11);
  const L=await register('EaLeader',12), M=await register('EaGuard',13), Wk=await register('EaWeakGrd',14), X=await register('EaRaider',15), Z=await register('EaStrong',16), Y=await register('EaLoner',17), W2=await register('EaWeak2',18);
  await stop(); await start(admin.id);
  const grant=async(u,keys,heroXp)=>{ const r=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:keys,heroKeys:keys,px:900000,heroXp}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); };
  await grant(L,KEYS,900000); await grant(M,KEYS,900000); await grant(Wk,['vael'],0); await grant(W2,['vael'],0); await grant(X,['vael','sylthaine'],0); await grant(Z,KEYS,900000); await grant(Y,KEYS,0);
  const gA=(await req('/api/guild/create',L,{name:'Embassy Keep'})).data.guild, gB=(await req('/api/guild/create',X,{name:'Raiders'})).data.guild; ok(gA&&gB,'two guilds');
  const H=hub();
  await edit(w=>{ const A=w.guilds[gA.id], B=w.guilds[gB.id]; A.members.push(M.id,Wk.id,W2.id); A.level=4; A.credentials=10; B.members.push(Z.id); B.credentials=0;
    const ring=[[3,0],[-3,0],[0,3],[0,-3],[3,3],[-3,3],[3,-3],[-3,-3],[6,2],[-6,-2],[2,-6],[6,-2],[-2,6],[5,5],[-5,-5],[5,-5]];
    [L,M,Wk,W2].forEach((u,i)=>{ w.users[u.id].guildId=gA.id; w.users[u.id].worldLocation=H.at(...ring[i]); });
    w.users[Z.id].guildId=gB.id; w.users[X.id].worldLocation=H.at(7,0); w.users[Z.id].worldLocation=H.at(-7,0); w.users[Y.id].worldLocation=H.at(0,7);
    w.users[X.id].shieldUntil=Date.now()+12*H1; },admin.id);
  let r; for(const [ex,ey] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){ const E=H.at(ex,ey); r=await req('/api/guild/building/place',L,{kind:'embassy',x:E.x,y:E.y}); if(r.data.code!=='taken') break; }   // the fresh realm can put a mine on the hub square
  ok(r.data.ok,'the leader places the Embassy',r.data);
  const view=async()=>(await req('/api/guild/mine',L)).data.guild.embassy;
  const credB=async()=>{ const w=await req('/api/guild/mine',X); return w.data.guild.embassy?w.data.guild.embassy.credentials:(w.data.guild.credentials|0); };
  const EV=(await view()).buildings.find(k=>k.kind==='embassy'), XY={x:EV.x,y:EV.y};   // v1513 (Phil 12:3x): a start names the Embassy's World Map square
  r=await req('/api/world/embassy/attack/start',X,{gid:gA.id,heroIds:['vael'],requestId:'nomap'}); ok(r.data.ok!==true&&r.data.code==='emb-attack-gone','v1513: a start without the World Map square is refused (attacks start from the map only)',r.data);
  r=await req('/api/world/embassy/attack/start',X,{gid:gA.id,x:XY.x+5,y:XY.y,heroIds:['vael'],requestId:'wrongsq'}); ok(r.data.ok!==true&&r.data.code==='emb-attack-gone','v1513: a square the Embassy is not on is refused',r.data);
  // refusals
  r=await req('/api/world/embassy/attack/start',M,{gid:gA.id,...XY,heroIds:KEYS.slice(0,1),requestId:'own'}); ok(r.data.ok!==true&&r.data.code==='emb-attack-own','a guild cannot attack its own Embassy',r.data);
  r=await req('/api/world/embassy/attack/start',Y,{gid:gA.id,...XY,heroIds:KEYS.slice(0,1),requestId:'lone'}); ok(r.data.ok!==true&&r.data.code==='emb-attack-no-guild','a player in no guild cannot attack an Embassy (the credential goes to a guild)',r.data);
  r=await req('/api/world/embassy/attack/start',X,{gid:'nope',heroIds:['vael'],requestId:'gone'}); ok(r.data.ok!==true&&r.data.code==='emb-attack-gone','no such Embassy: refused',r.data);
  // 2a. walk-in: no guard at the Embassy
  const before=await view(); /* v1514: the server settles it at landing on its own - read the guild before the march lands */
  r=await req('/api/world/embassy/attack/start',X,{gid:gA.id,...XY,heroIds:['vael'],requestId:'a1'}); ok(r.data.ok&&r.data.guild==='Embassy Keep','an enemy guild member marches on the Embassy',r.data);
  const m1=r.data.marchId;
  { const w=await req('/api/world/state',X); ok(!(w.data.shieldUntil>Date.now()),'attacking an Embassy breaks the attacker\'s own shield (castle rule)',w.data.shieldUntil); }
  { const mk=await req('/api/world/marches',X); const row=(mk.data.marches||[]).find(x=>x.id===m1); ok(row&&row.embAttack&&row.siteName==='Embassy Keep'&&row.resultPending,'the march lists as an Embassy attack awaiting its result',row); }
  r=await req('/api/world/embassy/attack',X,{marchId:m1,requestId:'early'}); ok(r.data.ok!==true&&/not reached/.test(r.data.error||''),'not before it arrives',r.data);   // v1513: marches take 1.5 s in this test (was 0.3 s - a busy cluster node got there first)
  await sleep(1650);
  r=await req('/api/world/embassy/attack',X,{marchId:m1,requestId:'r1'});
  ok(r.data.ok&&r.data.won&&r.data.penetrated&&r.data.defenders===0&&r.data.taken===1,'no guard: the army walks in - it broke through and took 1 credential',r.data);
  ok(r.data.landedHp>0&&r.data.red===Math.floor(r.data.landedHp/10),'red = 10 % of the HP that landed ('+r.data.landedHp+' HP -> '+r.data.red+')',r.data);
  let v=await view(); ok(v.credentials===before.credentials-1&&v.embassy.red===r.data.red&&v.embassy.level===1,'the defending guild: -1 credential, the red shows on the Embassy bar',{cred:v.credentials,red:v.embassy.red,bar:v.embassy.bar});
  ok(v.embassy.bar===GB.embassyBar(1)&&v.embassy.upgrade.code!=='ok','the tab carries the bar size',v.embassy);
  ok(await credB()===1,'the attacker\'s guild gained the credential (Phil 11:2x)');
  { const glog=(await req('/api/guild/mine',L)).data.guild.log||[]; ok(glog.some(e=>/EaRaider of Raiders broke through the Embassy: -1 Diplomatic Credential, \d+ red damage\./.test(e.tx||'')),'the defending guild\'s log says who broke through and what it cost'); }
  { const mail=(await req('/api/pvp/reports',X)).data.reports||[]; ok(mail.some(m=>m.kind==='embassy-attack'&&m.penetrated&&m.taken===1&&m.red===r.data.red),'the attacker\'s war mail: credential taken + red damage dealt'); }
  const r1b=await req('/api/world/embassy/attack',X,{marchId:m1,requestId:'r1'}), r1c=await req('/api/world/embassy/attack',X,{marchId:m1,requestId:'r1x'});
  v=await view(); ok(r1b.data.red===r.data.red&&r1c.data.red===r.data.red&&v.credentials===before.credentials-1&&v.embassy.red===r.data.red&&await credB()===1,'a retried result (same or new request id) takes nothing more');
  { const mp=(await req('/api/world/cities?tiles=0_0',X)).data.guildBuildings||[]; const e=mp.find(b=>b.kind==='embassy'&&b.gid===gA.id);
    ok(e&&e.red>0&&e.bar===GB.embassyBar(1)&&e.guards===0&&e.cap===8,'the World Map card gets the bar with its red (and the burning look)',e); }
  // 2b. Phil 10:3x: it penetrates only when EVERY guard team is beaten; Phil 10:4x: newest garrison first, oldest last.
  //     The strong team garrisons first (oldest), the weak one after (newest): the raider beats the weak team, then the strong one holds -> nothing happens
  r=await req('/api/world/embassy/garrison',M,{heroIds:KEYS,requestId:'gM'}); ok(r.data.ok,'a strong team garrisons first',r.data);
  await sleep(120);
  r=await req('/api/world/embassy/garrison',Wk,{heroIds:['vael'],requestId:'gW'}); ok(r.data.ok,'then a weak team',r.data);
  await sleep(1650);
  const b2=await view(); /* v1514: the server settles it at landing on its own - read the guild before the march lands */
  r=await req('/api/world/embassy/attack/start',X,{gid:gA.id,...XY,heroIds:['vael','sylthaine'],requestId:'a2'}); const m2=r.data.marchId; ok(r.data.ok,'a weak raider attacks the guarded Embassy',r.data);
  await sleep(1650);
  r=await req('/api/world/embassy/attack',X,{marchId:m2,requestId:'r2'});
  ok(r.data.ok&&r.data.fought&&r.data.fought[0]==='EaWeakGrd','the newest guard team fights first (Phil 10:4x)',r.data.fought);
  ok(r.data.won===false&&!r.data.penetrated&&r.data.defenders===2&&r.data.taken===0&&r.data.red===0&&r.data.replay,'a guard team still stands: no break-through, nothing taken ('+r.data.fights+' fight(s), '+r.data.cleared+' team(s) cleared)',r.data);
  ok(r.data.cleared===0||(r.data.fights===2&&r.data.fought[1]==='EaGuard'),'after the newest team falls the next-newest (the oldest here) fights',r.data.fought);
  v=await view(); ok(v.credentials===b2.credentials&&v.embassy.red<=b2.embassy.red&&v.embassy.level===b2.embassy.level&&await credB()===1,'credentials, bar and level untouched',{v:v.embassy.red,b:b2.embassy.red});
  ok(v.embassy.lines.some(l=>l.name==='EaGuard'),'the strong team still guards');
  if(r.data.cleared===1) ok(!v.embassy.lines.some(l=>l.name==='EaWeakGrd'),'the beaten weak team was cleared (sent home)');
  { const mail=(await req('/api/pvp/reports',M)).data.reports||[], mw=(await req('/api/pvp/reports',Wk)).data.reports||[];
    ok([...mail,...mw].some(m=>m.kind==='embassy-report'&&m.from==='EaRaider'&&m.won===false),'the guards who fought get a war mail line (held)'); }
  // 2c. a strong raider beats every team left -> it penetrates; red = 10 % of what the army still has
  { const mk=(await req('/api/world/marches',M)).data.marches.find(x=>x.embassy); r=await req('/api/world/city/recall',M,{marchId:mk.id,requestId:'rcM'}); ok(r.data.ok,'the strong guards go home'); }
  { const mk=((await req('/api/world/marches',Wk)).data.marches||[]).find(x=>x.embassy&&x.phase==='stationed'); if(mk) await req('/api/world/city/recall',Wk,{marchId:mk.id,requestId:'rcW'}); }
  r=await req('/api/world/embassy/garrison',W2,{heroIds:['vael'],requestId:'gW2'}); ok(r.data.ok,'a weak team guards instead',r.data);
  await sleep(1650);
  const b3=await view(); /* v1514: the server settles it at landing on its own - read the guild before the march lands */
  r=await req('/api/world/embassy/attack/start',Z,{gid:gA.id,...XY,heroIds:KEYS,requestId:'a3'}); const m3=r.data.marchId; ok(r.data.ok,'a strong raider attacks',r.data);
  await sleep(1650);
  r=await req('/api/world/embassy/attack',Z,{marchId:m3,requestId:'r3'});
  ok(r.data.ok&&r.data.won&&r.data.penetrated&&r.data.defenders===1&&r.data.fights===1&&r.data.cleared===1&&r.data.taken===1&&r.data.red===Math.floor(r.data.landedHp/10)&&r.data.landedHp>0,'it beat every guard team: red = 10 % of the survivors\' HP',r.data);
  v=await view(); ok(v.credentials===b3.credentials-1&&v.embassy.red>=b3.embassy.red+r.data.red-5&&v.embassy.used===0,'credential gone, red added on top, the beaten team cleared',{v:v.embassy.red,b:b3.embassy.red,add:r.data.red,used:v.embassy.used});
  { const mail=(await req('/api/pvp/reports',W2)).data.reports||[]; ok(mail.some(m=>m.kind==='embassy-report'&&m.from==='EaStrong'&&m.won===true&&m.taken===1&&m.red===r.data.red),'the beaten guard\'s war mail says the Embassy was broken into'); }
  // 2d. today's attacks are respected
  await edit(w=>{ const u=w.users[X.id]; u.pvpDay={k:(u.pvpDay&&u.pvpDay.k)||'x',n:999,gold:0,coins:0,extra:0}; },admin.id);
  r=await req('/api/world/embassy/attack/start',X,{gid:gA.id,...XY,heroIds:['vael'],requestId:'a4'}); ok(r.data.ok!==true&&/No city attacks left today/.test(r.data.error||''),'no city attacks left today: refused',r.data);
  // 2e. level drop (no guard left - Phil 10:3x): Embassy Lv2 with red near its bar -> level 1, the rest of the red carries down
  await edit(w=>{ const A=w.guilds[gA.id], e=A.buildings.embassy; e.level=2; e.red=GB.embassyBar(2)-1; e.build=5000; A.embassyGarrison=[]; A.credentials=3; delete w.users[Z.id].pvpDay; },admin.id);
  v=await view(); ok(v.embassy.level===2&&v.embassy.used===0&&v.embassy.upgrade.code==='damaged','set up: Embassy Lv2, no guards, red near the bar - a damaged Embassy cannot upgrade',{lv:v.embassy.level,up:v.embassy.upgrade.code,red:v.embassy.red});
  r=await req('/api/world/embassy/attack/start',Z,{gid:gA.id,...XY,heroIds:KEYS,requestId:'a5'}); const m5=r.data.marchId; ok(r.data.ok,'attack on the damaged Embassy',r.data);
  await sleep(1650);
  r=await req('/api/world/embassy/attack',Z,{marchId:m5,requestId:'r5'});
  ok(r.data.ok&&r.data.penetrated&&r.data.lost===1&&r.data.level===1,'red past the bar: the Embassy drops to level 1 (Phil 11:2x)',r.data);
  v=await view(); ok(v.embassy.level===1&&v.embassy.radius===16&&v.embassy.cap===8,'level 1: the guild area shrinks to 16, guards 8',{lv:v.embassy.level,r:v.embassy.radius});
  ok(v.embassy.red>0&&v.embassy.red<=GB.embassyBar(1)&&v.embassy.build===5000,'the rest of the red carries into the level 1 bar; build points kept',{red:v.embassy.red,build:v.embassy.build});
  { const glog=(await req('/api/guild/mine',L)).data.guild.log||[]; ok(glog.some(e=>/The Embassy fell to level 1\./.test(e.tx||'')),'the guild log says the Embassy fell a level'); }
  // the client: the Embassy tab and the map card draw the red, a burning look while damaged, the attack march + its report
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  ok(/\/api\/world\/embassy\/attack\/start/.test(html)&&/\/api\/world\/embassy\/attack'/.test(html),'the client starts and settles Embassy attacks');
  ok(/function gbRedBar/.test(html)&&/gbBurnArt/.test(html)&&/function openEmbassyCard/.test(html),'the bar with its red part, the burning art map and the map card are in the page');
  { /* v1513 release merge: red repair (3x) and guild points live together in accrue() - repair build points pay guild points too (1 per 100 produced) */
    const g={level:8,exp:0,buildings:{embassy:{level:3,x:50,y:50,red:3000}},embassyGarrison:[{power:1000000,arriveAt:0}]};
    const w=GB.accrue(g,2*H1); ok(w===1000&&g.buildings.embassy.red===0&&g.exp===20,'2,000 build points: 1,000 mend 3,000 red, 1,000 go on the bar, and all 2,000 pay 20 guild points',{w,red:g.buildings.embassy.red,exp:g.exp}); }
  await stop(); console.log('\n'+P+' passed');
})().catch(async e=>{ console.error('FAIL',e.message); try{ await stop(); }catch(_){} process.exit(1); });
