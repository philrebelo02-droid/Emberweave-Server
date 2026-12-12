'use strict';
// v1514 ARRIVAL ORDER (Phil 9 Dec 2026, his words):
//   "If 10 people attack a city at the same time, and land at the same second to attack. The server calculated by ms which order they will fight.
//    They are queued in order to fight. Anything arrive after them fights after not before."
//   "This is the same for rally attack. If a rally attack lands 1 second before 10 attacks. And the rally attack is fighting 15 garrison lines. The 10
//    attacks MUST wait until the rally fails or breaks through all defending lines. Then the other attacks proceed based on who arrived first by milliseconds."
//   "When a line is defeated, its instantly sent back to the castle it belongs to."
// A real server, one-file world. Landing times are set exactly (ms) by editing the saved world while the server is down.
//   1. (the tick switched off, so only the players' calls settle) 10 castle attacks landing within one second, called in REVERSE order, one attacker
//      never calls: every attack is settled in landing-ms order (ties: set-off ms, then the march id) - the defender's war mail lists them in that
//      order, the offline attacker's included; an ally Defend squad that arrived before is beaten by the first attack and is home at once (its slot
//      free) - no later attack fights it; a Defend squad that arrived after the landings fights none of them.
//   2. (same) an Embassy hit by two attacks 10 ms apart, called in reverse: the first beats the guard team (home at once) and takes 1 credential, the
//      second walks in (0 fights) - the guard is never fought twice and each attack takes exactly its own credential.
//   3. (the server tick on) a Group Attack lands on a city 1 s before 3 solo sieges; the city holds 15 garrison lines: the Group Attack fights them
//      one by one and breaks through - every line is home at once, the city is the rally guild's; only then do the solos settle, in landing order,
//      against what is left (taken first - protected), the one whose player never calls included.
// Asserts, exits non-zero. Runs on the cluster.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), SG=require('../assets/ui/world-siege.js'), RLM=require('../world-realm.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-arrival-1514-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0,TICK='600000';
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,500):''));P++;console.log('  ok   '+n);};
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'0',SERVER_SECRET:'arrival-1514',
      WORLD_CITY_TEST_MS:'600000',WORLD_WAR_TEST_MS:'100',WORLD_RALLY_ENABLED:'1',WORLD_ARRIVAL_TICK_MS:TICK,
      ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+60000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await Promise.race([d,sleep(10000)]); await sleep(300); }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.54.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); const t=await r.text(); let data={}; try{ data=JSON.parse(t); }catch(_){} return {status:r.status,data}; }
let ipN=10;
async function register(name){ const p={name,ip:'10.54.'+(1+Math.floor(ipN/200))+'.'+(ipN++%200+1)}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
const readWorld=()=>JSON.parse(fs.readFileSync(db,'utf8'));
let adminId='';
const edit=async fn=>{ await sleep(500); await stop(); const w=readWorld(); fn(w); fs.writeFileSync(db,JSON.stringify(w)); await start(adminId); };
const marchOf=(w,u,id)=>(w.users[u.id].worldCityMarches||[]).find(m=>m.id===id);
const order=(a,b)=>(a.arriveAt-b.arriveAt)||(a.depart-b.depart)||(a.id<b.id?-1:a.id>b.id?1:0);
/* v1526 (12 Dec cluster: 'the Embassy is placed ... That square is occupied'): the World Map mines move every 8 hours (world-mines.js
   field(epoch)); from 12 Dec 08:00 ET one stood on this hub's centre. The hub now also keeps its row (where the castles and the Embassy go) clear of every mine of this 8 h field and the next. */
function hub(){ const cells=LOC.REALM.zoneCells('crystor'), WM=require('../server/world-mines.js'), mines=new Set(), ep=WM.epochAt(Date.now());
  for(const e of [ep,ep+1]) for(const n of WM.field(e)) for(const k of LOC.GEO.mineKeys(n.x,n.y)) mines.add(k);
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/3);i<cells.length;i++){ const [cx,cy]=cells[i]; let all=true;   // every cell: few hubs have a mine-free row in two fields
    for(let dy=-8;dy<=8&&all;dy++) for(let dx=-8;dx<=8&&all;dx++) if(!good(cx+dx,cy+dy)||(Math.abs(dy)<=2&&mines.has((cx+dx)+','+(cy+dy)))) all=false;   // the squares the test uses: the row x-7..x+7
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }
// castle squares within reach of a city (a siege / Group Attack starts within 20 squares of the site), kept apart from each other
function nearSite(site,n){ const out=[], cells=[], [sx,sy]=[Math.round(site.cx),Math.round(site.cy)];
  for(let r=4;r<=60&&out.length<n;r++) for(let a=0;a<360&&out.length<n;a+=4){
    const x=Math.round(sx+Math.cos(a*Math.PI/180)*r), y=Math.round(sy+Math.sin(a*Math.PI/180)*r);
    if(!RLM.isOpen(x,y)) continue; const zone=RLM.landZone(x,y); if(!zone||!LOC.REGIONS[zone]) continue;
    const pos={x:LOC.cornerX(x),y:LOC.cornerY(y),region:zone}; if(!LOC.targetAllowed(zone,pos.x,pos.y)) continue;
    const d=SG.distance(pos,site); if(d>18||d<3) continue;
    if(cells.some(([cx,cy])=>Math.abs(cx-x)<6&&Math.abs(cy-y)<6)) continue;   // apart in realm squares (pos is in map percent)
    out.push(pos); cells.push([x,y]); }
  return out.length>=n?out:null; }
const KEYS=['vael','sylthaine','vireo','brannus','mirelle'];

(async()=>{
  await start(); const admin=await register('ArAdmin'); adminId=admin.id; await stop(); await start(adminId);
  const grant=async(u,keys,heroXp)=>{ const r=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:keys,heroKeys:keys,px:900000,heroXp}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); };
  const place=async u=>{ const w=await req('/api/world/state',u); assert.ok(w.data&&w.data.locked===false,'castle placed '+JSON.stringify(w.data).slice(0,200)); };

  // ======================= 1 + 2: set-up (castle + Embassy) =======================
  const D=await register('ArDef'), E1=await register('ArEarly'), E2=await register('ArLate'), S0=await register('ArStrong');
  const A=[]; for(let i=1;i<=9;i++) A.push(await register('ArAtk'+i));
  const L=await register('ArEmbLd'), G1=await register('ArEmbGd'), X1=await register('ArRaidS'), X2=await register('ArRaidW');
  await grant(D,['vael'],0); await grant(E1,['sylthaine'],0); await grant(E2,['vireo'],0); await grant(S0,KEYS,900000);
  for(const a of A) await grant(a,['vael'],0);
  await grant(L,KEYS,0); await grant(G1,['vael'],0); await grant(X1,KEYS,900000); await grant(X2,['vael'],0);
  for(const u of [D,E1,E2,S0,...A]) await place(u);
  await req('/api/save',D,{wall:[{key:'vael'}]});
  const gD=(await req('/api/guild/create',D,{name:'Arrival Keep'})).data.guild, gA=(await req('/api/guild/create',L,{name:'Arrival Embassy'})).data.guild, gX=(await req('/api/guild/create',X1,{name:'Arrival Raiders'})).data.guild;
  ok(gD&&gA&&gX,'three guilds');
  const H=hub();
  await edit(w=>{ w.guilds[gD.id].members.push(E1.id,E2.id); w.users[E1.id].guildId=gD.id; w.users[E2.id].guildId=gD.id;
    const dd=w.users[D.id]; dd.beginnerBroken=true; dd.shieldUntil=0;
    const GA=w.guilds[gA.id]; GA.members.push(G1.id); GA.level=4; GA.credentials=10; w.users[G1.id].guildId=gA.id;
    w.guilds[gX.id].members.push(X2.id); w.guilds[gX.id].credentials=0; w.users[X2.id].guildId=gX.id;
    w.users[L.id].worldLocation=H.at(3,0); w.users[G1.id].worldLocation=H.at(-3,0); w.users[X1.id].worldLocation=H.at(7,0); w.users[X2.id].worldLocation=H.at(-7,0); });
  let r=await req('/api/guild/building/place',L,{kind:'embassy',...H.at(0,0)}); ok(r.data.ok,'the Embassy is placed',r.data);
  const EV=(await req('/api/guild/mine',L)).data.guild.embassy.buildings.find(k=>k.kind==='embassy'), XY={x:EV.x,y:EV.y};
  r=await req('/api/world/embassy/garrison',G1,{heroIds:['vael'],requestId:'g1'}); ok(r.data.ok,'a weak guard team stands at the Embassy',r.data); const g1March=r.data.marchId;
  // Defend squads at D's castle
  r=await req('/api/world/city/defend',E1,{defId:D.id,heroIds:['sylthaine'],requestId:'e1'}); ok(r.data.ok,'an ally sends a Defend squad (it will have arrived before the attacks land)',r.data); const e1March=r.data.marchId;
  r=await req('/api/world/city/defend',E2,{defId:D.id,heroIds:['vireo'],requestId:'e2'}); ok(r.data.ok,'another ally sends one (it will arrive AFTER the attacks land)',r.data); const e2March=r.data.marchId;
  // ten attacks on D
  const atk=[S0,...A], marches=[];
  for(const [i,u] of atk.entries()){ const wd=await req('/api/world/war/declare',u,{defId:D.id,requestId:'war'+i}); assert.ok(wd.data.ok,JSON.stringify(wd.data)); }
  await sleep(400);
  for(const [i,u] of atk.entries()){ const s=await req('/api/world/city/start',u,{defId:D.id,heroIds:i===0?KEYS:['vael'],requestId:'atk'+i}); assert.ok(s.data.ok,u.name+' '+JSON.stringify(s.data)); marches.push(s.data.marchId); }
  ok(marches.length===10,'ten castle attacks are on the road');
  const x1=await req('/api/world/embassy/attack/start',X1,{gid:gA.id,...XY,heroIds:KEYS,requestId:'x1'}), x2=await req('/api/world/embassy/attack/start',X2,{gid:gA.id,...XY,heroIds:['vael'],requestId:'x2'});
  ok(x1.data.ok&&x2.data.ok,'two Embassy attacks are on the road',[x1.data,x2.data]);

  // land them all within ONE second (exact ms), with ties on the landing ms broken by the set-off ms, then by the march id
  const OFF=[0,120,120,120,333,450,700,860,860,999], DEP=[-100000,-90000,-95000,-95000,-80000,-80000,-80000,-70000,-75000,-60000];
  const OFFLINE=4;   // ArAtk4 never calls
  let L0=0, expect=[];
  await edit(w=>{ L0=Date.now()+1500;
    atk.forEach((u,i)=>{ const m=marchOf(w,u,marches[i]); m.arriveAt=L0+OFF[i]; m.depart=L0+DEP[i]; m.homeAt=m.arriveAt+600000; });
    const e1=marchOf(w,E1,e1March); e1.depart=L0-120000; e1.arriveAt=L0-60000;
    const e2=marchOf(w,E2,e2March); e2.depart=L0-60000; e2.arriveAt=L0+1500;   // lands after every attack - and before anyone calls
    const GA=w.guilds[gA.id]; for(const l of GA.embassyGarrison||[]){ l.arriveAt=L0-60000; l.lastAt=L0-60000; }
    const gm=marchOf(w,G1,g1March); gm.depart=L0-120000; gm.arriveAt=L0-60000;
    const a1=marchOf(w,X1,x1.data.marchId), a2=marchOf(w,X2,x2.data.marchId);
    a1.depart=L0-50000; a1.arriveAt=L0+2000; a1.homeAt=a1.arriveAt+600000; a2.depart=L0-60000; a2.arriveAt=L0+2010; a2.homeAt=a2.arriveAt+600000;
    w.users[D.id].shieldUntil=0;
    expect=atk.map((u,i)=>({u,i,...marchOf(w,u,marches[i])})).sort(order); });
  ok(expect[0].u===S0&&expect[expect.length-1].i===9,'landing order worked out: '+expect.map(e=>e.u.name+'@'+(e.arriveAt-L0)).join(' '));
  while(Date.now()<L0+2600) await sleep(100);

  // ======================= 1. ten castle attacks, called in reverse, one never calls =======================
  const replies=new Map();
  for(const e of expect.slice().reverse()){ if(e.i===OFFLINE) continue;
    const a=await req('/api/pvp/attack',e.u,{defId:D.id,marchId:marches[e.i],requestId:'res'+e.i});
    replies.set(e.i,a); ok(a.status===200&&a.data.ok===true,e.u.name+' (landed +'+(e.arriveAt-L0)+' ms) reads its result',a.data); }
  // ======================= 2. the Embassy: two attacks 10 ms apart, called in reverse =======================
  const rx2=await req('/api/world/embassy/attack',X2,{marchId:x2.data.marchId,requestId:'rx2'}), rx1=await req('/api/world/embassy/attack',X1,{marchId:x1.data.marchId,requestId:'rx1'});
  ok(rx1.status===200&&rx2.status===200,'both Embassy attacks read their results (the later one called first)',[rx1.data,rx2.data]);
  await sleep(400); await stop();
  { const w=readWorld(), dm=(w.users[D.id].pvpMail||[]).filter(m=>m.verified&&marches.includes(m.marchId)).map(m=>m.marchId);
    ok(dm.length===10,'the defender got all ten attack reports - the offline attacker\'s too',dm.length);
    ok(dm.join(',')===expect.map(e=>marches[e.i]).join(','),'they were fought in landing-ms order (set-off ms, then march id, on a tie) - not in the order the players called');
    const ms=expect.map(e=>marchOf(w,e.u,marches[e.i]));
    ok(ms.every(m=>m.resolved&&m.receipt&&m.receipt.ok),'every attack is settled with a receipt (the offline one included)');
    ok(ms.every((m,i)=>i===0||m.resolvedAt>=ms[i-1].resolvedAt),'settle times follow the landing order');
    const first=ms[0].receipt;
    ok(first.won===true&&first.allyDefenders===1,'the first arrival fought the castle with the ally squad that had arrived (and won)',first);
    const e1=marchOf(w,E1,e1March);
    ok(e1.resolved&&e1.recall&&e1.recall.why==='defeated'&&e1.homeAt===e1.resolvedAt&&e1.arriveAt===e1.resolvedAt,'the beaten Defend squad is home at once - no walk, its slot free',e1);
    ok(ms.slice(1).every(m=>(m.receipt.allyDefenders|0)===0),'no later attack fought the beaten squad, nor the squad that arrived after the landings');
    const e2=marchOf(w,E2,e2March);
    ok(!e2.resolved&&!(w.users[E2.id].pvpMail||[]).some(m=>m.kind==='defend-report'),'the squad that arrived after the attacks landed fought none of them',e2);
    // Embassy
    const r1=marchOf(w,X1,x1.data.marchId).receipt, r2=marchOf(w,X2,x2.data.marchId).receipt;
    ok(r1.fights===1&&r1.cleared===1&&r1.penetrated&&r1.taken===1,'the first Embassy attack beat the guard team and took 1 credential',r1);
    ok(r2.fights===0&&r2.defenders===0&&r2.penetrated&&r2.taken===1,'the second (10 ms later) found no guard left - it walked in, never fought the beaten team',r2);
    ok(JSON.stringify(rx1.data.replay)===JSON.stringify(r1.replay)&&rx2.data.fights===0,'each player read the result the server fought');
    const GA=w.guilds[gA.id], GX=w.guilds[gX.id];
    ok(GA.credentials===8&&GX.credentials===2&&GA.embHits[x1.data.marchId]&&GA.embHits[x2.data.marchId],'credentials moved exactly once per attack, in the same save as each fight',{a:GA.credentials,x:GX.credentials});
    ok(!(GA.embassyGarrison||[]).some(l=>l.marchId===g1March),'the beaten guard team left the Embassy');
    const gm=marchOf(w,G1,g1March); ok(gm.resolved&&gm.recall&&gm.recall.why==='defeated'&&gm.homeAt===gm.resolvedAt,'the beaten guard team is home at once',gm);
    ok((w.users[G1.id].pvpMail||[]).filter(m=>m.kind==='embassy-report').length===1,'the guard team fought exactly once');
  }

  // ======================= 3. a Group Attack on a city 1 s before three solo sieges; 15 garrison lines =======================
  TICK='250'; await start(adminId);
  const site=SG.sites().filter(s=>s.kind==='city'&&!SG.isCapital(s)).find(s=>nearSite(s,4)); assert.ok(site,'a city with room around it');
  const spots=nearSite(site,4);
  const Hs=[]; for(let i=0;i<8;i++) Hs.push(await register('ArHold'+i));
  const B1=await register('ArRallyLd'), C=[await register('ArSiege1'),await register('ArSiege2'),await register('ArSiege3')];
  for(const u of Hs) await grant(u,['vael'],0);
  await grant(B1,KEYS,900000); for(const u of C) await grant(u,['vael'],0);
  for(const u of [...Hs,B1,...C]) await place(u);
  const gH=(await req('/api/guild/create',Hs[0],{name:'Arrival Holders'})).data.guild, gB=(await req('/api/guild/create',B1,{name:'Arrival Rally'})).data.guild, gC=(await req('/api/guild/create',C[0],{name:'Arrival Sieges'})).data.guild;
  ok(gH&&gB&&gC,'three more guilds');
  await edit(w=>{ for(const u of Hs.slice(1)){ w.guilds[gH.id].members.push(u.id); w.users[u.id].guildId=gH.id; }
    for(const u of C.slice(1)){ w.guilds[gC.id].members.push(u.id); w.users[u.id].guildId=gC.id; }
    w.guilds[gB.id].level=3; w.guilds[gC.id].level=3;
    w.users[B1.id].worldLocation=spots[0]; C.forEach((u,i)=>{ w.users[u.id].worldLocation=spots[i+1]; });
    w.worldSieges={version:1,rev:1,sites:{[site.id]:{type:'guild',id:gH.id,name:'Arrival Holders',since:0,protectedUntil:0,by:Hs[0].id,byName:Hs[0].name,marchId:'seed',garrison:[]}}}; });
  for(const [i,u] of Hs.entries()){ const g=await req('/api/world/siege/garrison',u,{siteId:site.id,heroIds:['vael'],requestId:'gl'+i}); assert.ok(g.data.ok,JSON.stringify(g.data)); }
  const rs=await req('/api/world/rallies/start',B1,{targetType:'city',targetId:site.id,wait:5,heroIds:KEYS,requestId:'rally1'}); ok(rs.data.ok,'a Group Attack gathers on '+site.name,rs.data);
  const rallyId=rs.data.rally.id;
  await edit(w=>{ const t=w.worldRallies[rallyId]; t.departAt=Date.now()+2500; });   // it sets off now
  for(const end=Date.now()+30000;Date.now()<end;){ const v=await req('/api/world/rallies',B1); const row=(v.data.rallies||[]).find(x=>x.id===rallyId); if(row&&row.phase==='marching') break; await sleep(300); }
  const sStarts=[]; for(const [i,u] of C.entries()){ const s=await req('/api/world/siege/start',u,{siteId:site.id,heroIds:['vael'],requestId:'sg'+i}); assert.ok(s.data.ok,u.name+' '+JSON.stringify(s.data)); sStarts.push(s.data.marchId); }
  ok(sStarts.length===3,'three solo sieges are on the road');
  let L1=0, lineIds=[];
  const SOFF=[300,0,150];   // ArSiege2 lands first, then ArSiege3 (never calls), then ArSiege1
  await edit(w=>{ L1=Date.now()+4000;
    const t=w.worldRallies[rallyId]; assert.equal(t.phase,'marching'); t.arriveAt=L1; t.homeAt=L1+t.travel;
    for(const line of t.lines){ const m=marchOf(w,{id:line.uid},line.marchId); if(m){ m.arriveAt=L1; } }
    // 8 real lines, cloned to 15 (each with its own march on its owner's account); newest garrisoned last
    const h=w.worldSieges.sites[site.id], base=h.garrison.slice(); h.garrison=[];
    for(let i=0;i<15;i++){ const src=base[i%base.length], id=i<base.length?src.marchId:'clone'+i+'-'+src.marchId, owner=w.users[src.uid];
      if(i>=base.length){ const om=owner.worldCityMarches.find(m=>m.id===src.marchId); owner.worldCityMarches.push({...JSON.parse(JSON.stringify(om)),id}); }
      const om=owner.worldCityMarches.find(m=>m.id===id); om.arriveAt=L1-60000+i*10; om.depart=L1-120000;
      h.garrison.push({...JSON.parse(JSON.stringify(src)),marchId:id,arriveAt:L1-60000+i*10,since:L1-60000}); }
    lineIds=h.garrison.map(l=>({uid:l.uid,marchId:l.marchId}));
    C.forEach((u,i)=>{ const m=marchOf(w,u,sStarts[i]); m.depart=L1-30000; m.arriveAt=L1+1000+SOFF[i]; m.homeAt=m.arriveAt+600000; }); });
  ok(lineIds.length===15,'the city holds 15 garrison lines');
  while(Date.now()<L1+1500) await sleep(100);
  const sr1=await req('/api/world/siege/resolve',C[0],{marchId:sStarts[0],requestId:'sr1'}), sr2=await req('/api/world/siege/resolve',C[1],{marchId:sStarts[1],requestId:'sr2'});
  ok(sr1.status===200&&sr2.status===200,'the two online sieges read their results (the later one called first)',[sr1.data,sr2.data]);
  for(const end=Date.now()+20000;Date.now()<end;){ const v=await req('/api/world/rallies',B1); const row=(v.data.rallies||[]).find(x=>x.id===rallyId); if(row&&row.outcome) break; await sleep(300); }
  await sleep(1500); await stop();
  { const w=readWorld(), t=w.worldRallies[rallyId], h=w.worldSieges.sites[site.id];
    ok(t.result&&t.result.won===true&&t.result.seized===true,'the Group Attack fought the garrison lines one by one and broke through all 15',t.result);
    const lines=lineIds.map(x=>marchOf(w,{id:x.uid},x.marchId));
    ok(lines.every(m=>m&&m.resolved&&m.recall&&m.recall.why==='defeated'&&m.homeAt===m.resolvedAt),'every defeated line is home at once (no walk)',lines.map(m=>m&&m.recall));
    ok(Hs.every(u=>(w.users[u.id].pvpMail||[]).some(r=>r.kind==='garrison-report'&&r.held===false&&r.beaten===true)),'every beaten line owner gets the sent-home garrison mail (beaten), not the marching one');
    ok(h.type==='guild'&&h.id===gB.id&&h.garrison.length===1&&h.garrison[0].uid===B1.id&&!h.garrison.some(l=>lineIds.some(x=>x.marchId===l.marchId)),'the city is the rally guild\'s; the 15 slots are free and its leader\'s line holds it',h.garrison.map(l=>l.name));
    const sm=sStarts.map((id,i)=>marchOf(w,C[i],id)), ord=[1,2,0].map(i=>sm[i]);
    ok(sm.every(m=>m.resolved&&m.receipt&&m.receipt.ok),'all three sieges are settled - the one whose player never called too');
    ok(sm.every(m=>m.resolvedAt>=t.endedAt),'the sieges waited for the Group Attack to finish');
    ok(sm.every(m=>m.receipt.fights===0&&m.receipt.won===false&&m.receipt.noteReasons.some(x=>x.kind==='protected')),'each fought the city as the rally left it - taken first, protected',sm.map(m=>m.receipt.note));
    ok(ord.every((m,i)=>i===0||m.resolvedAt>=ord[i-1].resolvedAt),'the sieges settled in landing-ms order');
    ok(JSON.stringify(sr1.data.noteReasons)===JSON.stringify(sm[0].receipt.noteReasons),'the players read the server\'s result');
  }
  // the client reads results; it no longer fights the siege itself
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  ok(!/api\('\/api\/world\/siege\/prepare'/.test(html)&&/r&&r\.pending/.test(html),'the client asks the server for the siege result and waits its turn (no local siege fight)');
  console.log('\n'+P+' passed');
})().catch(async e=>{ console.error('FAIL',e.message,log.slice(-1500)); try{ await stop(); }catch(_){} process.exit(1); });
