'use strict';
// v1510 Embassy guards + build points + upgrade (Phil 8 Dec 2026): "Garrison the level 1 embassy. It can hold 8 at level 1, and 1 more per level" /
// "The total power of the lines garrisoning brings the embassy build points up" / "Only credentials and build points" / "Make it so the officers have to upgrade it in guild tabs embassy".
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-embg-1510-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0;
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,300):''));P++;console.log('  ok   '+n);};
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'0',SERVER_SECRET:'embg-1510',WORLD_CITY_TEST_MS:'300',
      ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+35000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await d; }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.51.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); return {status:r.status,data:await r.json()}; }
async function register(name,i){ const p={name,ip:'10.51.0.'+i}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
// an open square in the home region with open land all around (so the castles and buildings fit)
function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/3);i<cells.length;i+=97){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-8;dy<=8&&all;dy++) for(let dx=-8;dx<=8&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all&&good(cx+24,cy)) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }

const KEYS=['vael','sylthaine','vireo','brannus','mirelle'];
const H1=3600000;
(async()=>{
  // 1. the pure rules (Phil 8 Dec: "It can hold 8 at level 1, and 1 more per level" / "The total power of the lines garrisoning brings the embassy build points up")
  ok(GB.garrisonCap(1)===8&&GB.garrisonCap(2)===9&&GB.garrisonCap(8)===15,'Embassy guards: 8 teams at level 1, 1 more a level (15 at 8)');
  ok(GB.lineRate({power:100000})===100&&GB.lineRate({power:1999})===1,'a guarding team adds power/1000 build points an hour (rounded down)');
  { const g={buildings:{embassy:{level:1}},embassyGarrison:[{power:100000,arriveAt:0},{power:50000,arriveAt:2*H1}]};
    GB.accrue(g,4*H1); ok(g.buildings.embassy.build===100*4+50*2,'build points: each line counts from its arrival, by the hour',g.buildings.embassy);
    GB.accrue(g,4*H1+H1/2); ok(g.buildings.embassy.build===500+75,'half an hour later: half an hour more (no double count)',g.buildings.embassy);
    ok(GB.buildRate(g,5*H1)===150,'the rate is the sum of the arrived lines'); }
  { const v=GB.embassyView({},4,0,'x'); ok(v.buildings.length===6&&!v.embassy,'no Embassy yet: the tab lists the 6 buildings, not placed'); }

  // 2. over HTTP
  await start(); const admin=await register('EgAdmin',11), L=await register('EgLeader',12), O=await register('EgOfficer',13), M=await register('EgMember',14);
  const others=[]; for(let i=0;i<8;i++) others.push(await register('EgCastle'+i,20+i));
  await stop(); await start(admin.id);
  for(const u of [L,O,M]){ const r=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:KEYS,heroKeys:KEYS,px:900000}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); }
  const g=(await req('/api/guild/create',L,{name:'Embassy Guard'})).data.guild; ok(!!g,'guild created');
  const H=hub();
  await sleep(400); await stop();
  { const w=JSON.parse(fs.readFileSync(db)), G=w.guilds[g.id];
    G.members.push(O.id,M.id,...others.map(o=>o.id)); G.level=4; G.ranks=[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}]; G.memberRank={[O.id]:'officer'};
    const ring=[[4,0],[-4,0],[0,4],[0,-4],[3,3],[-3,3],[3,-3],[-3,-3],[6,2],[-6,-2],[2,-6]];
    [L,O,M,...others].forEach((u,i)=>{ w.users[u.id].guildId=g.id; w.users[u.id].worldLocation=H.at(...ring[i%ring.length]); });
    fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  const view=async p=>(await req('/api/guild/mine',p)).data.guild.embassy;
  let v=await view(M); ok(v&&v.buildings.length===6&&!v.embassy&&v.canManage===false,'the Guild Hall Embassy tab gets its data from the guild (no World Map load): nothing placed yet; a member cannot manage',v);
  let r=await req('/api/world/embassy/garrison',M,{heroIds:KEYS.slice(0,2),requestId:'g0'}); ok(r.data.ok!==true&&/no Embassy/i.test(r.data.error||''),'no guards before the Embassy stands',r.data);
  for(const [ex,ey] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){ const E=H.at(ex,ey); r=await req('/api/guild/building/place',O,{kind:'embassy',x:E.x,y:E.y}); if(r.data.code!=='taken') break; }   // the fresh realm can put a mine on the hub square
  ok(r.data.ok,'an officer places the Embassy',r.data);
  v=await view(O); ok(v.canManage===true&&v.embassy&&v.embassy.level===1&&v.embassy.radius===16&&v.embassy.cap===8&&v.embassy.used===0&&v.embassy.upgrade.code==='build'&&v.embassy.upgrade.build===200000,
    'the tab shows Embassy Lv1, area 16, guards 0/8, next upgrade 200k build points',v.embassy);
  // a member sends a team to guard
  r=await req('/api/world/embassy/garrison',M,{heroIds:KEYS.slice(0,2),requestId:'g1'}); ok(r.data.ok&&r.data.used===1&&r.data.cap===8,'a member sends a team to guard the Embassy (1/8)',r.data);
  const mMarch=r.data.marchId;
  r=await req('/api/world/embassy/garrison',M,{heroIds:KEYS.slice(1,3),requestId:'g2'}); ok(r.data.ok!==true&&r.data.code==='one-building'&&r.data.at==='embassy','a player already guarding cannot send a second team (one building at a time, Phil 9 Dec)',r.data);
  r=await req('/api/world/embassy/garrison',M,{heroIds:KEYS.slice(0,2),requestId:'g1'}); ok(r.data.ok&&r.data.marchId===mMarch,'a retried request is the same team, not a second one',r.data);
  v=await view(L); ok(v.embassy.used===1&&v.embassy.lines[0].name==='EgMember'&&v.embassy.lines[0].power>0,'the leader sees the guard line with its power',v.embassy.lines);
  { const mk=await req('/api/world/marches',M); const row=(mk.data.marches||[]).find(x=>x.id===mMarch); ok(row&&row.embassy&&row.defend,'the team shows in the member\'s marches as a stationed Embassy guard',row); }
  // fill the Embassy: 7 more guard lines (other members), then it is full
  await sleep(400); await stop();
  let now=Date.now();
  { const w=JSON.parse(fs.readFileSync(db)), G=w.guilds[g.id];
    others.slice(0,7).forEach((o,i)=>{ const id='fm'+i; w.users[o.id].worldCityMarches=[{id,kind:'embassy',gid:g.id,heroIds:[],depart:now-11*H1,arriveAt:now-10*H1,homeAt:now+1e12,resolved:false}];
      G.embassyGarrison.push({marchId:id,uid:o.id,name:'EgCastle'+i,heroIds:[],power:100000,arriveAt:now-10*H1,lastAt:now-10*H1}); });
    fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  r=await req('/api/world/embassy/garrison',O,{heroIds:KEYS.slice(0,1),requestId:'g3'}); ok(r.data.ok!==true&&r.data.code==='full'&&r.data.used===8&&r.data.cap===8,'the Embassy holds 8 teams at level 1 - the 9th is refused',r.data);
  v=await view(L); ok(v.embassy.build>=7*100*10&&v.embassy.build<7*100*10+200,'7 lines of 100k power for 10 hours = 7,000 build points',v.embassy.build);
  ok(v.embassy.ratePerHour>=700,'the tab shows the build rate an hour',v.embassy.ratePerHour);
  // upgrade: only the leader and officers, only from the Guild Hall Embassy tab
  r=await req('/api/guild/embassy/upgrade',M,{}); ok(r.status===403&&r.data.code==='rank','a plain member is refused the Embassy upgrade',r.data);
  r=await req('/api/guild/embassy/upgrade',O,{}); ok(r.status===400&&r.data.code==='build','not enough build points: refused, says why',r.data);
  await sleep(400); await stop();
  { const w=JSON.parse(fs.readFileSync(db)), G=w.guilds[g.id]; G.buildings.embassy.build=250000; G.credentials=1500; fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  r=await req('/api/guild/embassy/upgrade',O,{}); ok(r.data.ok&&r.data.level===2,'an officer upgrades the Embassy to level 2',r.data);
  v=r.data.guild.embassy; ok(v.embassy.level===2&&v.embassy.cap===9&&v.embassy.radius===18&&v.credentials===1150&&v.embassy.build>=50000&&v.embassy.build<52000,'the upgrade spends 200k build points + 350 credentials; guards 9, area 18',{lv:v.embassy.level,cap:v.embassy.cap,cred:v.credentials,build:v.embassy.build});
  ok(v.embassy.upgrade.code==='wait'&&v.embassy.upgrade.waitDays===8,'then an 8-day wait before level 3',v.embassy.upgrade);
  r=await req('/api/guild/embassy/upgrade',L,{}); ok(r.status===400&&r.data.code==='wait','a second upgrade at once is refused',r.data);
  { const glog=(await req('/api/guild/mine',L)).data.guild.log||[]; ok(glog.some(e=>/upgraded the Embassy to level 2/.test(e.tx||'')),'the guild log says who upgraded it'); }
  // recall: the team leaves the Embassy
  r=await req('/api/world/city/recall',M,{marchId:mMarch,requestId:'rc1'}); ok(r.data.ok,'the member recalls their guard team',r.data);
  v=await view(M); ok(!v.embassy.lines.some(l=>l.marchId===mMarch)&&v.embassy.used===7,'the line leaves the Embassy (7/9)',v.embassy.used);
  // client: the upgrade lives only in the Guild Hall Embassy tab
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  ok((html.match(/\/api\/guild\/embassy\/upgrade/g)||[]).length===1&&/function gbUpgradeEmbassy/.test(html),'the client upgrades the Embassy from one place only (Guild Hall > Embassy)');
  ok(/v\.canManage\?`<button class="btn sm" id="gbUpgrade"/.test(html.replace(/\r/g,''))||/\$\{can\?`<button class="btn sm" id="gbUpgrade"/.test(html.replace(/\r/g,'')),'only the leader and officers see the Upgrade button');
  await stop(); console.log('\n'+P+' passed');
})().catch(async e=>{ console.error('FAIL',e.message); try{ await stop(); }catch(_){} process.exit(1); });
