'use strict';
// v1513 CASTLE DEFENDERS CAP (Phil 9 Dec ~15:05): "Max for people defending guild member castles is 10 lines. The 11th person to arrive is
// turned away." The v1097 Defend march (helping a guild mate's castle): a line is decided when it ARRIVES - fewer than 10 standing there =
// stationed; 10 already there = turned away, it marches home at once (heroes unhurt) with a war mail. Sending stays open when full. A line
// that leaves (recall) frees its place. Embassy / siege garrisons keep their own caps. The Defend screen shows "Defenders N/10".
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-defcap-1513-')), db=path.join(temp,'world.json');
const MARCH_MS=1500;
let proc,base,log='',P=0;
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,400):''));P++;console.log('  ok   '+n);};
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'0',SERVER_SECRET:'defcap-1513',
      WORLD_CITY_TEST_MS:String(MARCH_MS),ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+35000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await d; await sleep(200); }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.57.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); return {status:r.status,data:await r.json()}; }
async function register(name,i){ const p={name,ip:'10.57.0.'+i}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/3);i<cells.length;i+=97){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-8;dy<=8&&all;dy++) for(let dx=-8;dx<=8&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }

(async()=>{
  // ---------- 1. the source ----------
  const srv=fs.readFileSync(path.join(root,'server.js'),'utf8'), html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  ok(/const DEFEND_CASTLE_CAP=10;/.test(srv),'the cap is 10 defender lines per castle');
  /* v1514 (arrival order, merged 54071e708): a castle fight takes the lines that stood when the attack LANDED (defendStands at march.arriveAt, was
     battleAt), a Group Attack the lines that had arrived when it landed (an extra arriveAt bound beside defendStands). No defend line may be picked
     by a hand-written kind / resolved / defId test that skips the stationed stamp (the v1514 merge briefly did that in the castle fight). */
  ok(/filter\(x=>defendStands\(x,d\.id,at\)(&&\+x\.arriveAt<=\(\+r\.arriveAt\|\|at\))?\)/.test(srv)&&/filter\(x=>defendStands\(x,d\.id,\+march\.arriveAt\)\)/.test(srv)&&/u\.worldCityMarches\.some\(m=>defendStands\(m,defId,now\)\)/.test(srv)
    &&!/x\.kind==='defend'&&!x\.resolved&&x\.defId===d\.id/.test(srv),
    'only stationed lines defend (castle fights, Group Attack fights, scouting) - a turned-away line never does');
  ok(/setInterval\(defendArrivalSweep,2000\)/.test(srv),'arrivals are decided even when nobody looks (a 2 s sweep)');
  { const st=srv.slice(srv.indexOf("p==='/api/world/city/defend' && req.method==='POST'"),srv.indexOf("p==='/api/world/city/defend/arrive'")); ok(!/DEFEND_CASTLE_CAP\)\s*return \{ok:false/.test(st)&&!/return \{ok:false[^}]*(full|defenders)/i.test(st),'sending is never refused because the castle is full'); }
  ok(/api\('\/api\/world\/city\/defend\/arrive','POST',\{marchId:m\.serverCityId\}\)/.test(html)&&/ewT\('march\.defend_full',\{name:m\.tName,n:r\.cap\|\|10\}\)/.test(html),'the page asks the server on arrival and tells the player when the line was turned away');
  ok(/if\(r\.kind==='defend-full'\)/.test(html),'the war mail shows the turned-away line');
  ok(/ewT\('castle\.defenders_n',\{n:defN\.n,cap:defN\.cap\}\)/.test(html)&&/ctype==='defend'&&c\.real&&ACC\.token\) api\('\/api\/world\/city\?id='/.test(html),'the Defend screen shows Defenders N/10');
  { const en=JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8')), codes=['es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
    const keys=['march.defend_full','march.defend_full_subj','castle.defenders_n'];
    ok(keys.every(k=>en[k])&&codes.every(c=>{ const o=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8')); return keys.every(k=>o[k]&&o[k]!==en[k]); }),'the 3 new texts are in English and all 15 languages'); }

  // ---------- 2. over HTTP ----------
  await start(); const admin=await register('DcAdmin',11);
  const O=await register('DcOwner',12), Hs=[]; for(let i=1;i<=12;i++) Hs.push(await register('DcHelp'+i,20+i));
  await stop(); await start(admin.id);
  for(const u of Hs){ const r=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:['vael','brannus'],heroKeys:['vael','brannus'],px:900000,heroXp:0}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); }
  { const r=await req('/api/admin/led-grant',admin,{userId:O.id,unlock:['vael'],heroKeys:['vael'],px:900000,heroXp:0}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); }
  const g=(await req('/api/guild/create',O,{name:'Shield Wall'})).data.guild; ok(g&&g.id,'a guild');
  const H=hub();
  await sleep(400); await stop();
  { const w=JSON.parse(fs.readFileSync(db)); w.guilds[g.id].members.push(...Hs.map(u=>u.id)); w.users[O.id].guildId=g.id; w.users[O.id].worldLocation=H.at(0,0);
    Hs.forEach((u,i)=>{ w.users[u.id].guildId=g.id; w.users[u.id].worldLocation=H.at(-6+(i%6)*2,i<6?4:-4); });
    fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  const send=(u,rid,k='vael')=>req('/api/world/city/defend',u,{defId:O.id,heroIds:[k],requestId:rid});
  const arrive=(u,id)=>req('/api/world/city/defend/arrive',u,{marchId:id});
  const count=async u=>(await req('/api/world/city?id='+encodeURIComponent(O.id),u)).data.defenders;
  // ten lines arrive and stand
  const ids=[];
  for(let i=0;i<10;i++){ const r=await send(Hs[i],'d'+i); assert.equal(r.data.ok,true,JSON.stringify(r.data)); ids.push(r.data.marchId); await sleep(20); }
  ok(ids.length===10,'ten guild mates send a Defend line');
  await sleep(MARCH_MS+300);
  { let all=true; for(let i=0;i<10;i++){ const r=await arrive(Hs[i],ids[i]); if(!(r.data.ok&&r.data.stationed)) all=false; } ok(all,'all ten are stationed when they arrive'); }
  { const c=await count(Hs[0]); ok(c&&c.n===10&&c.cap===10,'the castle shows Defenders 10/10 to a guild mate',c); }
  // the 11th: sending is allowed, arriving is not
  let r=await send(Hs[10],'d10'); ok(r.data.ok===true&&r.data.defenders&&r.data.defenders.n===10,'the 11th may still send (lines can leave before it gets there)',r.data);
  const id11=r.data.marchId; await sleep(MARCH_MS+300);
  r=await arrive(Hs[10],id11); ok(r.data.ok&&r.data.turnedAway===true&&r.data.cap===10&&r.data.name==='DcOwner','the 11th to arrive is turned away',r.data);
  ok(r.data.homeAt>Date.now()-200,'and marches home',r.data);
  { const m=(await req('/api/world/marches',Hs[10])).data.marches.find(x=>x.id===id11); ok(m&&m.phase==='returning'&&m.homeAt-m.arriveAt>=MARCH_MS-50,'its march reads returning, a full trip home from the castle',m); }
  { const rep=((await req('/api/pvp/reports',Hs[10])).data.reports||[]).filter(x=>x.kind==='defend-full'); ok(rep.length===1&&rep[0].to==='DcOwner'&&rep[0].n===10,'it gets a war mail: the castle already has 10 defenders',rep); }
  { await sleep(300); const sv=JSON.parse(fs.readFileSync(db)), m=(sv.users[Hs[10].id].worldCityMarches||[]).find(x=>x.id===id11), w=sv.users[Hs[10].id].witch;
    ok(m&&m.turnedAway===true&&m.resolved===true&&!m.injuries&&!JSON.stringify(w||{}).includes('"vael":{"hp":0'),'saved: the line is turned away, no fight, heroes unhurt',m&&{t:m.turnedAway,r:m.resolved}); }
  { const c=await count(Hs[0]); ok(c.n===10,'still 10 defenders',c); }
  r=await send(Hs[10],'d10b','brannus'); ok(r.data.ok===true,'a turned-away helper may send again with other heroes (its line is home-bound, not defending)',r.data);
  const id11b=r.data.marchId;
  // a recall frees a place: the next one stays
  r=await req('/api/world/city/recall',Hs[0],{marchId:ids[0],requestId:'rc0'}); ok(r.data.ok===true,'a defender recalls its line',r.data);
  { const c=await count(Hs[1]); ok(c.n===9,'9 defenders',c); }
  r=await send(Hs[11],'d11'); ok(r.data.ok===true,'another guild mate sends a line',r.data); const id12=r.data.marchId;
  await sleep(150);
  await sleep(MARCH_MS+300);
  // both arrive; the earlier one (Hs[10]'s second line) takes the free place, the later one is turned away - nobody asks: the sweep decides
  await sleep(2300);
  { const rep=((await req('/api/pvp/reports',Hs[10])).data.reports||[]).filter(x=>x.kind==='defend-full'); ok(rep.length===1,'the first to arrive after the recall takes the freed place (decided by the sweep, no page asked)',rep.length); }
  r=await arrive(Hs[10],id11b); ok(r.data.ok&&r.data.stationed===true,'that line stands',r.data);
  r=await arrive(Hs[11],id12); ok(r.data.ok&&r.data.turnedAway===true,'the next one is turned away again - 10 is the cap',r.data);
  { const c=await count(Hs[1]); ok(c.n===10,'10 defenders',c); }
  // after a second recall the next one stays
  r=await req('/api/world/city/recall',Hs[1],{marchId:ids[1],requestId:'rc1'}); ok(r.data.ok===true,'another recall',r.data);
  r=await send(Hs[11],'d11b','brannus'); ok(r.data.ok===true,'the turned-away mate sends again',r.data);
  await sleep(MARCH_MS+300);
  r=await arrive(Hs[11],r.data.marchId); ok(r.data.ok&&r.data.stationed===true&&r.data.defenders.n===10,'a place freed by a recall lets the next one stay',r.data);
  // only stationed lines defend: a scout of the castle counts 10 ally squads at most
  { const c=await count(Hs[2]); ok(c.n===10,'10 defenders, never 11',c); }
  // the cap survives a restart (stamps are saved)
  await sleep(500); await stop(); await start(admin.id);
  { const c=await count(Hs[2]); ok(c.n===10,'after a restart: still 10 (the decisions were saved)',c); }
  { const w=JSON.parse(fs.readFileSync(db)); const lines=Object.values(w.users).flatMap(u=>(u.worldCityMarches||[]).filter(m=>m.kind==='defend'&&!m.resolved&&m.defId===O.id));
    ok(lines.length===10&&lines.every(m=>m.stationed===true),'the save holds exactly 10 stationed lines at the castle',lines.length); }
  // a stranger (not a guild mate) is not told the count
  { const X=await register('DcOther',60); const d=(await req('/api/world/city?id='+encodeURIComponent(O.id),X)).data; ok(!('defenders' in d),'someone outside the guild is not shown the defender count'); }
  await stop();
  console.log('\ntest_defend_cap_1513: '+P+' passed, 0 failed');
})().catch(async e=>{ console.error('FAIL',e.message,'\n',log.slice(-2000)); await stop(); process.exit(1); });
