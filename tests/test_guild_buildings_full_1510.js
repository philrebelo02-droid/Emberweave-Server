'use strict';
// v1510 (Phil 8 Dec 22:00: "war shrin and embassy system needs to be implemented and working"): the 5 small buildings level up like the Embassy
// (guards + build points + credentials, capped at the Embassy level), Infirmary heals (full-health teams only), Storehouse guards minerals,
// Bloodbanner reaches group attacks + sieges, guard teams go home when a member leaves / is kicked or the building moves.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-gbfull-1510-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0;
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,300):''));P++;console.log('  ok   '+n);};
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'0',SERVER_SECRET:'gbfull-1510',WORLD_CITY_TEST_MS:'300',
      ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+35000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await d; }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.53.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); return {status:r.status,data:await r.json()}; }
async function register(name,i){ const p={name,ip:'10.53.0.'+i}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
// an open square in the home region with open land all around (so the castles and buildings fit)
function hub(){ return require('./helpers/world-hub.js').pickHub({box:[-8,8,-8,8],also:[[24,0]],clear:[[0,0],[3,2],[-3,2],[2,-3],[-2,-3]]}); }   // v1526: the shared picker - open land as before + the squares placed on free of the 8 h World Map mines (now and next)
const KEYS=['vael','sylthaine','vireo','brannus','mirelle'];
const H1=3600000;
(async()=>{
  // 1. the pure rules
  ok(GB.garrisonCapOf('technology',1)===8&&GB.garrisonCapOf('infirmary',3)===8&&GB.garrisonCapOf('quarry',10)===8&&GB.garrisonCapOf('embassy',1)===8,'small buildings always hold 8 guard teams at any level (Phil 9 Dec; the Embassy 8 at level 1)');
  { const g={buildings:{embassy:{level:1,x:50,y:50},technology:{level:1,x:50,y:50,build:200000}},credentials:5000};
    let u=GB.upgradeFor(g,6,'technology',10*864e5); ok(u.code==='embassy-level'&&u.build===100000&&u.credentials===0,'a small building costs half the Embassy (100k build points to Lv2, no credentials - Phil 9 Dec) and never passes the Embassy level',u);
    g.buildings.embassy.level=2; u=GB.upgradeFor(g,6,'technology',10*864e5); ok(u.ok&&u.to===2,'with the Embassy at 2 it can upgrade',u);
    g.bldGarrison={technology:[{power:200000,arriveAt:0}]}; g.buildings.technology.build=0; GB.accrueKind(g,'technology',3*H1);
    ok(g.buildings.technology.build===600,'guards earn that building power/1000 build points an hour',g.buildings.technology.build); }
  { const g={buildings:{embassy:{level:3,x:50,y:50},infirmary:{level:2,x:50,y:50},storehouse:{level:3,x:50,y:50}}};
    ok(GB.infirmaryPct(g,50,50)===4&&GB.infirmaryPctPerHour(1)===3,'Infirmary: 2 % + 1 % a level of max HP an hour (3 % at Lv1, 4 % at Lv2)');
    ok(GB.storehousePct(g,50,50)===9&&GB.storehousePct(g,50,50,true)===4.5&&GB.storehousePct(g,5,5)===0,'Storehouse: 3 % a level safe, only inside the guild area'); }
  // Storehouse inside the real plunder step (same slice test as test_city_plunder_math)
  { const vm=require('node:vm'), src=fs.readFileSync(path.join(root,'server.js'),'utf8'), a=src.indexOf('const PLUNDER_CARRY_HP_PCT='), b=src.indexOf('function commitWallGrace(',a);
    const keys=['iron','crystal','silver','coal'], c=vm.createContext({kingPlunderPct:()=>0, /* v1547: no World Tree reign */ ACADEMY_ECON:{RESOURCES:keys},ensureAcad:u=>u.acad,acadCollect:()=>{},ledTx:()=>{},
      WAR_SHRINE:{pct:()=>0,levelMul:()=>1},ledPlayerLevel:()=>10,ensureLedger:u=>u.led,ECON_CAP:{tears:1e7},guildResPct:()=>0,guildStorehousePct:(u,t)=>t?(u.safeT||0):(u.safe||0)});
    vm.runInContext(src.slice(a,b),c);
    const atk={id:'a',acad:{res:{iron:0,crystal:0,silver:0,coal:0}},led:{tears:0}}, def=()=>({id:'d',acad:{res:{iron:100,crystal:100,silver:100,coal:100}},led:{tears:100}});
    const plain=c.cityPlunder(atk,def(),8,1,1e6), kept=c.cityPlunder(atk,{...def(),safe:40,safeT:20},8,1,1e6);
    ok(plain.iron===100&&kept.iron===60&&plain.tears===100&&kept.tears===80,'a Storehouse at 40 % minerals / 20 % Tears keeps 40 of 100 iron and 20 of 100 Tears safe (Phil 8 Dec: "Should include tears protection")',{plain,kept}); }
  // Bloodbanner reaches group attacks, group defenders and sieges (each passes the fight's place)
  { const src=fs.readFileSync(path.join(root,'server.js'),'utf8');
    ok(/shrineCtx:\{group:true\},at:r\.target/.test(src)&&/shrineCtx:\{def:true\},at:d\.worldLocation(,king:[^}]*)?\}\)\);if/.test(src)&&(src.match(/shrine:'pvp',at:\{x:site\.x,y:site\.y\}/g)||[]).length===2,'Bloodbanner: group attacks, group defence and city sieges pass where the fight is'); }

  // 2. over HTTP
  await start(); const admin=await register('GfAdmin',11), L=await register('GfLeader',12), O=await register('GfOfficer',13), M=await register('GfMember',14), X=await register('GfLeaver',15);
  await stop(); await start(admin.id);
  for(const u of [L,O,M,X]){ const r=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:KEYS,heroKeys:KEYS,px:900000}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); }
  const g=(await req('/api/guild/create',L,{name:'Full Buildings'})).data.guild; ok(!!g,'guild created');
  const H=hub();
  await sleep(400); await stop();
  { const w=JSON.parse(fs.readFileSync(db)), G=w.guilds[g.id];
    G.members.push(O.id,M.id,X.id); G.level=6; G.ranks=[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}]; G.memberRank={[O.id]:'officer'};
    [[L,4,0],[O,-4,0],[M,0,4],[X,0,-4]].forEach(([u,dx,dy])=>{ w.users[u.id].guildId=g.id; w.users[u.id].worldLocation=H.at(dx,dy); });
    fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  const view=async p=>(await req('/api/guild/mine',p)).data.guild.embassy;
  /* a fresh realm can put a mine on a planned square: try it, then the squares next to it, and stop at the first answer that is not 'taken' */
  const RING=[[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]];
  const placeNear=async(p,kind,dx,dy)=>{ let r; for(const [ex,ey] of RING){ const at=H.at(dx+ex,dy+ey); r=await req('/api/guild/building/place',p,{kind,x:at.x,y:at.y}); if(r.data.code!=='taken') break; } return r; };
  let r=await placeNear(O,'embassy',0,0); ok(r.data.ok,'officer places the Embassy',r.data);
  for(const [k,dx,dy] of [['technology',3,2],['infirmary',-3,2],['storehouse',2,-3]]){ r=await placeNear(O,k,dx,dy); ok(r.data.ok,'officer places the '+k,r.data); }
  let v=await view(M); let tech=v.buildings.find(b=>b.kind==='technology');
  ok(tech.cap===8&&tech.used===0&&tech.upgrade&&tech.upgrade.code==='embassy-level'&&tech.upgrade.build===100000,'the tab shows Technology guards 0/8 and its upgrade (100k build points, needs the Embassy first)',tech);
  ok(v.buildings.find(b=>b.kind==='infirmary').effect.pctPerHour===3&&v.buildings.find(b=>b.kind==='storehouse').effect.safePct===3&&v.buildings.find(b=>b.kind==='storehouse').effect.tearsPct===1.5,'the tab shows the real Infirmary (3 %/h) and Storehouse (3 %) numbers');
  // A) guards on a small building
  r=await req('/api/world/embassy/garrison',M,{heroIds:KEYS.slice(0,2),kind:'technology',requestId:'t1'}); ok(r.data.ok&&r.data.bkind==='technology'&&r.data.cap===8&&r.data.used===1,'a member sends a team to guard the Technology (1/8)',r.data);
  const techMarch=r.data.marchId;
  v=await view(L); tech=v.buildings.find(b=>b.kind==='technology'); ok(tech.used===1&&tech.lines[0].name==='GfMember'&&v.embassy.used===0,'the line counts for the Technology, not the Embassy',{tech:tech.used,emb:v.embassy.used});
  { const mk=await req('/api/world/marches',M); const row=(mk.data.marches||[]).find(x=>x.id===techMarch); ok(row&&row.embassy&&row.siteName==='Technology','the march shows as guarding the Technology',row); }
  // B) Infirmary: full-health teams only
  await sleep(400); await stop();
  let now=Date.now();
  { const w=JSON.parse(fs.readFileSync(db)), u=w.users[M.id]; u.witch=Object.assign(u.witch||{level:20,brew:0,tickAt:now,spent:[],surgeUntil:0,shopDay:'',shopUses:{first:0,second:0}},{hp:{vireo:9000,brannus:5000},infAt:now-2*H1});
    const o=w.users[O.id]; o.witch=Object.assign(o.witch||{level:20,brew:0,tickAt:now,spent:[],surgeUntil:0,shopDay:'',shopUses:{first:0,second:0}},{hp:{vireo:9000}});
    fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  r=await req('/api/world/embassy/garrison',M,{heroIds:['mirelle'],kind:'infirmary',requestId:'i0'}); ok(r.data.ok!==true&&r.data.code==='one-building'&&r.data.at==='technology','one building at a time: a member guarding the Technology cannot also guard the Infirmary (Phil 9 Dec)',r.data);
  r=await req('/api/world/embassy/garrison',O,{heroIds:['vireo'],kind:'infirmary',requestId:'i1'}); ok(r.data.ok!==true&&r.data.code==='not-full','a hurt hero cannot guard the Infirmary',r.data);
  { const ws=(await req('/api/witch/state',M)).data, hp=k=>(ws.heroes||[]).find(h=>h.key===k)?.hp;
    ok(hp('brannus')===5600&&hp('vireo')===9600,'Infirmary Lv1: 2 hours inside the guild area heal 6 % (5000 -> 5600, 9000 -> 9600)',(ws.heroes||[]).map(h=>[h.key,h.hp])); }
  r=await req('/api/world/embassy/garrison',O,{heroIds:['mirelle'],kind:'infirmary',requestId:'i2'}); ok(r.data.ok&&r.data.bkind==='infirmary','a full-health team guards the Infirmary',r.data);
  // A) Phil 9 Dec: small buildings need no officer - at 100% build they level up by themselves (capped by the Embassy, half its build points, no credentials)
  r=await req('/api/guild/embassy/upgrade',O,{kind:'technology'}); ok(r.status===400&&r.data.code==='auto','nobody upgrades the Technology by hand (it levels itself)',r.data);
  await sleep(400); await stop();
  { const w=JSON.parse(fs.readFileSync(db)), G=w.guilds[g.id]; G.buildings.technology.build=120000; G.credentials=1000; fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  r=await req('/api/guild/mine',M); tech=r.data.guild.embassy.buildings.find(b=>b.kind==='technology');
  ok(tech.level===1&&tech.build===100000&&tech.upgrade&&tech.upgrade.code==='embassy-level','full but the Embassy is level 1: the Technology holds at 100% (100k)',{lv:tech.level,b:tech.build,u:tech.upgrade});
  await sleep(400); await stop();
  { const w=JSON.parse(fs.readFileSync(db)), G=w.guilds[g.id]; G.buildings.embassy.level=2; fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  r=await req('/api/guild/mine',M); tech=r.data.guild.embassy.buildings.find(b=>b.kind==='technology');
  ok(tech.level===2&&tech.cap===8&&r.data.guild.embassy.credentials===1000&&tech.build>=0&&tech.build<2000,'once the Embassy is level 2 the Technology levels itself to 2: 100k build points spent, no credentials; still 8 guards',{lv:tech.level,cap:tech.cap,cr:r.data.guild.embassy.credentials,b:tech.build});
  { const glog=r.data.guild.log||[]; ok(glog.some(e=>/The Technology reached level 2/.test(e.tx||'')),'the guild log says the Technology reached level 2'); }
  { let G={buildings:{embassy:{level:5,x:0,y:0},quarry:{level:1,build:GB.upgradeFor({buildings:{embassy:{level:5},quarry:{level:1}}},9,'quarry',0).build+5}}};
    GB.smallAutoLevel(G,'quarry',1); ok(G.buildings.quarry.level===2&&G.buildings.quarry.build===5,'the leftover build points carry into the next level',G.buildings.quarry); }
  // E) a moved building sends its guards home
  { r=await placeNear(O,'technology',-2,-3); ok(r.data.ok&&r.data.sentHome===1,'moving the Technology sends its 1 guard team home',r.data); }
  v=await view(M); ok(v.buildings.find(b=>b.kind==='technology').used===0,'the Technology has no guards after the move');
  { const mk=await req('/api/world/marches',M); const row=(mk.data.marches||[]).find(x=>x.id===techMarch); ok(row?(row.resolved||row.recall||row.dir==='home'||row.homeAt>Date.now()):(mk.data.ok===true&&!mk.data.locked),'the team walks home'+(row?'':' (already home: the list drops a march only once it is resolved and home - a stationed one always shows, see world-march-state.js)'),row||mk.data); }   // v1526: on a busy suite host the short walk home ended before this read (row gone) - full suite 1212-185753
  // E) a kicked member / a member who leaves: their guards go home
  r=await req('/api/world/embassy/garrison',X,{heroIds:KEYS.slice(0,2),requestId:'x1'}); ok(r.data.ok,'a member guards the Embassy',r.data);
  r=await req('/api/world/embassy/garrison',X,{heroIds:KEYS.slice(2,4),kind:'storehouse',requestId:'x2'}); ok(r.data.ok!==true&&r.data.code==='one-building','but not the Storehouse too (one building at a time)',r.data);
  r=await req('/api/guild/kick',L,{id:X.id}); ok(!!r.data.guild,'the leader removes that member',r.data);
  v=await view(L); ok(v.embassy.used===0&&v.buildings.find(b=>b.kind==='storehouse').used===0,'their guard team leaves the Embassy',{emb:v.embassy.used});
  r=await req('/api/world/embassy/garrison',X,{heroIds:KEYS.slice(0,2),requestId:'x3'}); ok(r.data.ok!==true,'their heroes are free again (not stuck guarding) and they can no longer guard',r.data);
  { const mk=await req('/api/world/marches',X); ok((mk.data.marches||[]).every(m=>!m.embassy||m.resolved||m.recall||m.homeAt<1e12+Date.now()),'no guard march is left stationed',mk.data.marches); }
  await sleep(1200);   // the Technology team (sent home by the move, 300 ms trip in tests) is home again
  r=await req('/api/world/embassy/garrison',M,{heroIds:['brannus'],kind:'storehouse',requestId:'m5'}); ok(r.data.ok,'another member guards the Storehouse',r.data);
  r=await req('/api/guild/leave',M,{}); ok(r.data.ok,'that member leaves the guild',r.data);
  v=await view(L); ok(v.buildings.find(b=>b.kind==='storehouse').used===0&&v.buildings.find(b=>b.kind==='infirmary').used===1,'the leaver\'s guards leave the Storehouse (the officer team on the Infirmary stays)');
  // client: every small building tab has its guards + upgrade, no "coming update"
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  ok(!/Its effect opens in a coming update/.test(html)&&/function gbSmallGuards/.test(html)&&/data-gbguard=/.test(html)&&!/data-gbup="${b.kind}"/.test(html)&&/Levels up by itself when the bar is full/.test(html),'each small building tab shows its effect, guards and "levels up by itself" (no Upgrade button, no "coming update")');
  await stop(); console.log('\n'+P+' passed');
})().catch(async e=>{ console.error('FAIL',e.message); try{ await stop(); }catch(_){} process.exit(1); });
