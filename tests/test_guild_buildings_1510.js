'use strict';
// v1510 Guild buildings (Phil 7-8 Dec 2026): the Embassy + 5 small buildings placed on the World Map by the leader or an officer.
// "Embassy shouldn't open until guild is level 4. And the embassy starts level 1" / guild area 16 squares out, +2 per level (a diamond) /
// "The small ones cannot surpass the embassy level" / small buildings only inside the guild area / "I want to see castles surrounding the buildings".
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-gbld-1510-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0;
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,300):''));P++;console.log('  ok   '+n);};
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'0',SERVER_SECRET:'gbld-1510',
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

(async()=>{
  // 1. the pure rules
  ok(GB.radius(1)===16&&GB.radius(8)===30&&GB.radius(10)===34,'guild area: 16 squares out at level 1, +2 a level (30 at 8, 34 at 10)');
  ok(GB.SMALL.length===5&&GB.KINDS.embassy,'one Embassy + 5 small buildings');
  const H=hub(), E=H.at(0,0);
  ok(GB.inArea({...E,level:1},H.at(16,0).x,H.at(16,0).y)&&!GB.inArea({...E,level:1},H.at(9,8).x,H.at(9,8).y),'the area is a diamond (16 straight out is in, 9+8 is out)');

  // 2. over HTTP
  await start(); const admin=await register('GbAdmin',11), L=await register('GbLeader',12), O=await register('GbOfficer',13), M=await register('GbMember',14);
  const others=[]; for(let i=0;i<8;i++) others.push(await register('GbCastle'+i,20+i));
  await stop(); await start(admin.id);
  for(const u of [L,O,M]) { const r=await req('/api/admin/led-grant',admin,{userId:u.id,px:900000}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); }
  const g=(await req('/api/guild/create',L,{name:'Iron Vow Test'})).data.guild; ok(!!g,'guild created');
  await sleep(400); await stop();
  { const w=JSON.parse(fs.readFileSync(db)), G=w.guilds[g.id];
    G.members.push(O.id,M.id,...others.map(o=>o.id)); G.level=3; G.ranks=[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}]; G.memberRank={[O.id]:'officer'};
    for(const u of [O,M,...others]) w.users[u.id].guildId=g.id;
    // castles in a ring around the Embassy square (the picture Phil asked for)
    const ring=[[4,0],[-4,0],[0,4],[0,-4],[3,3],[-3,3],[3,-3],[-3,-3],[6,2],[-6,-2],[2,-6]];
    [L,O,M,...others].forEach((u,i)=>{ w.users[u.id].worldLocation=H.at(...ring[i%ring.length]); });
    fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  const place=(p,kind,dx,dy)=>{ const s=H.at(dx,dy); return req('/api/guild/building/place',p,{kind,x:s.x,y:s.y}); };
  let r=await place(L,'embassy',0,0); ok(r.status===400&&r.data.code==='guild-level','guild level 3: no Embassy yet',r.data);
  await stop(); { const w=JSON.parse(fs.readFileSync(db)); w.guilds[g.id].level=4; fs.writeFileSync(db,JSON.stringify(w)); } await start(admin.id);
  r=await place(M,'embassy',0,0); ok(r.status===403,'a plain member cannot place guild buildings',r.data);
  for(const [ex,ey] of [[2,0],[0,2],[-2,0],[0,-2],[2,2],[-2,-2]]){ r=await place(O,'quarry',ex,ey); if(r.data.code!=='taken') break; }   // the fresh realm can put a mine on a square
  ok(r.data.code==='embassy-first','small buildings wait for the Embassy',r.data);
  r=await place(O,'embassy',4,0); ok(r.data.code==='taken','not on a castle',r.data);
  let ED=[0,0]; for(const [ex,ey] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){ r=await place(O,'embassy',ex,ey); ED=[ex,ey]; if(r.data.code!=='taken') break; }   // the fresh realm can put a mine on the hub square
  ok(r.data.ok&&r.data.building.level===1,'an officer places the Embassy at level 1',r.data);
  const EA=H.at(...ED);   // the square the Embassy actually stands on
  { let out=null; for(const [dx,dy] of [[20,0],[0,20],[-20,0],[0,-20],[21,1],[-21,-1],[1,21],[-1,-21]]){ r=await place(L,'technology',dx,dy); if(r.data.code!=='taken'){ out=r; break; } }
    ok(out&&out.data.code==='outside','small buildings stay inside the guild area (first free square 20+ away)',out&&out.data); }
  const spots={technology:[2,1],bloodbanner:[-2,1],infirmary:[1,-2],quarry:[-1,-2],storehouse:[0,2]};
  /* a wild mine of the current 8 h field can stand on a planned spot (the field is random per epoch): step to the next free square near it */
  for(const [k,[dx,dy]] of Object.entries(spots)){ for(const [ex,ey] of [[0,0],[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,-1]]){ r=await place(L,k,dx+ex,dy+ey); if(r.data.code!=='taken') break; }
    ok(r.data.ok,'the leader places '+GB.KINDS[k].name,r.data); }
  r=await place(L,'quarry',...ED); ok(r.data.code==='taken','not on another guild building',r.data);
  ok(GB.keysAt('embassy',E.x,E.y).length===1&&GB.keysAt('quarry',E.x,E.y).length===1,'Embassy 1x1 on the bigger squares (Phil 8 Dec 15:10), small buildings 1 square');
  for(const [ex,ey] of [[0,0],[1,0],[-1,0],[0,-1]]){ r=await place(L,'quarry',-1+ex,-3+ey); if(r.data.code!=='taken') break; } ok(r.data.ok,'placing again moves a building',r.data);
  // every player's map gets them, with the area
  const c=await req('/api/world/cities?tiles='+'0_0',M); const gbs=c.data.guildBuildings||[];
  ok(gbs.length===6&&gbs.find(b=>b.kind==='embassy').r===16,'the World Map gets the 6 buildings and the Embassy area',gbs);
  ok(fs.readFileSync(path.join(root,'assets','img','world-map','guild','embassy_lv1.png')).length>1000,'the Embassy art is served from assets');
  for(const k of ['guild-technology','bloodbanner-hall','guild-infirmary','guild-quarry','guild-storehouse']) ok(fs.existsSync(path.join(root,'assets','img','world-map','guild',k+'.png')),k+' art is there');
  // a castle cannot teleport onto a building
  const tgt=H.at(...spots.technology); r=await req('/api/world/relocate',M,{kind:'targeted',x:tgt.x,y:tgt.y,requestId:'tp1'});
  ok(r.data.ok!==true&&/occupied/i.test(r.data.error||''),'no castle can teleport onto a guild building',r.data);
  // Guild Quarry (Phil 8 Dec): +4% mining speed a level inside the area; Open Mines every 24 h - 1 h a level; 10 mines +2 a level, a third
  // at once and the rest over 2 hours; a haul pays all four materials + Diplomatic Credentials
  ok(GB.guildMineCount(1)===10&&GB.guildMineCount(2)===12&&GB.guildMineCount(8)===24,'Open Mines: 10 guild mines at Quarry level 1, 2 more a level');
  ok(GB.openMinesCooldownMs(1)===23*3600000&&GB.openMinesCooldownMs(8)===16*3600000,'Open Mines every 24 h minus 1 h a Quarry level');
  { const q=await req('/api/world/mines',L); ok(q.data.quarry&&q.data.quarry.level===1&&q.data.quarry.speedPct===4&&q.data.quarry.mines===10&&q.data.quarry.cooldownH===23,'the mines list tells members the Quarry (Lv1: 4% faster, 10 mines, every 23 h)',q.data.quarry);
    ok(Array.isArray(q.data.nodes)&&q.data.nodes.every(n=>/^mn\d+_\d+$/.test(n.id)),'guild mines never go in the field list (the client checks every field id)'); }
  r=await req('/api/guild/quarry/open',M,{}); ok(r.status===403,'a plain member cannot open the guild mines',r.data);
  r=await req('/api/guild/quarry/open',L,{}); ok(r.data.ok&&r.data.mines===10&&r.data.openNow===4,'the leader opens 10 guild mines, 4 at once',r.data);
  r=await req('/api/guild/quarry/open',O,{}); ok(r.status===400&&r.data.code==='cooldown','Open Mines waits for its cooldown',r.data);
  { const q=await req('/api/world/mines',M), gm=q.data.guildMines||[];
    ok(gm.length===4&&gm.every(n=>n.res==='all'&&n.level===4&&n.guild===g.id),'members see the 4 open guild mines (all four materials, level 4)',gm.map(n=>n.id));
    ok(gm.every(n=>GB.inArea({...EA,level:1},n.x,n.y)),'every guild mine is inside the guild area'); }
  { /* Phil 8 Dec: guild mines appear anywhere in the sanctuary, on tile corners, like the field mines (no edge margin, no ring kept clear, no gap) */
    const GEO=require('../server/world-location.js').GEO, ec=GB.cellOf(E.x,E.y), r=GB.radius(1); let far=0, near=99, bad=0, share=0;
    for(let sd=1;sd<=40;sd++){ let x=sd*7919; const rnd=()=>{ x=(x*1103515245+12345)%2147483648; return x/2147483648; };
      const gg={id:'tq'+sd,buildings:{embassy:{...E,level:1},quarry:{level:1}}}, out=GB.openMines(gg,new Set(),Date.now(),()=>100,rnd); if(!out.ok){ bad++; continue; }
      const seen=new Set(); for(const n of out.nodes) for(const [cx,cy] of GEO.mineCellsAt(n.gx,n.gy)){ const d=Math.abs(cx-ec.cx)+Math.abs(cy-ec.cy); far=Math.max(far,d); near=Math.min(near,d); if(d>r) bad++; const k=cx+','+cy; if(seen.has(k)) share++; seen.add(k); } }
    ok(!bad&&!share&&far>=r-1&&near<=2,'guild mines spread over the whole sanctuary: tiles up to '+far+' of '+r+' squares out and as close as '+near+'; none outside, none sharing a tile',{far,near,bad,share}); }
  ok(GB.credentialsFor(4)===4&&GB.credentialsFor(12)===10,'a guild mine haul gives credentials = its level');
  { /* Phil 8 Dec: 'a 33% chance when they spawn' - each guild mine rolls once whether it carries credentials */
    const E1={...E,level:1}; let n=0, c=0; for(let sd=1;sd<=300;sd++){ let x=sd*104729; const rnd=()=>{ x=(x*1103515245+12345)%2147483648; return x/2147483648; };
      const out=GB.openMines({id:'tc'+sd,buildings:{embassy:E1,quarry:{level:1}}},new Set(),Date.now(),()=>100,rnd); if(out.ok) for(const m of out.nodes){ n++; if(m.cred===true) c++; else if(m.cred!==false) c=-1e9; } }
    ok(GB.CRED_CHANCE===1/3&&n>0&&c/n>0.28&&c/n<0.39,'about 1 guild mine in 3 carries credentials ('+c+' of '+n+')',{c,n}); }
  { const quarry=GB.quarrySpeedPct({buildings:{embassy:{...E,level:1},quarry:{...H.at(-1,-3),level:1}}},E.x,E.y); ok(quarry===4,'mining inside the area is 4% faster at Quarry level 1',quarry);
    ok(GB.quarrySpeedPct({buildings:{embassy:{...E,level:1},quarry:{level:1}}},H.at(30,0).x,H.at(30,0).y)===0,'no Quarry speed outside the guild area'); }
  // Embassy upgrades: build points + credentials only (no guild points), a wait after each upgrade
  { const now=Date.now(), base={buildings:{embassy:{...E,level:1,build:0}},credentials:0};
    let u=GB.embassyUpgrade(base,4,now); ok(u.code==='build'&&u.build===200000&&u.credentials===350,'Embassy Lv2 needs 200k build points + 350 credentials',u);
    base.buildings.embassy.build=200000; base.credentials=350; u=GB.embassyUpgrade(base,4,now); ok(u.ok,'with both it can upgrade',u);
    base.buildings.embassy.upAt=now; u=GB.embassyUpgrade(base,4,now); ok(u.code==='wait'&&u.waitDays===6,'6 days after the last upgrade before the next',u);
    u=GB.embassyUpgrade({buildings:{embassy:{...E,level:4,build:9e9}},credentials:9e9},4,now); ok(u.code==='guild-level','the Embassy cannot pass the guild level',u);
    ok(Object.keys(GB.EMBASSY_UP).length===9,'Embassy levels 2-10 have costs'); }
  // the client draws them
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  ok(/drawGuildBuildings\(inner\);\n?\s*drawMines\(inner\)/.test(html.replace(/\r/g,''))&&/GUILD_BLDS=d\.guildBuildings/.test(html),'the map draws the guild buildings with the castles');
  await stop(); console.log('\n'+P+' passed');
})().catch(async e=>{ console.error('FAIL',e.message); try{ await stop(); }catch(_){} process.exit(1); });
