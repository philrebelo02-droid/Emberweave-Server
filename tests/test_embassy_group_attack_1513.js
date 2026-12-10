'use strict';
// v1513 EMBASSY: ATTACK + GROUP ATTACK FROM THE WORLD MAP (Phil 9 Dec 12:3x): "You click an enemy embassy, should have 2 options, attack and group attack.
// Then it brings up a normal attack screen. Attacking a citadel should only be capable in world map".
// Server: an Embassy is a Group Attack target (the normal rally flow: gather, march, helpers lift the leader's army) resolved with the Embassy rules
// (guard teams newest first, break through only when all are beaten, 1 credential to the attacking guild, red = 10 % of the army's surviving HP,
// a level can drop); every start must carry the Embassy's World Map square. Page: the enemy Embassy opens the castle-style action choice
// (Attack + Group Attack), Attack opens the normal attack screen, Group Attack the normal Group Attack picker; no other screen starts one.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-embgrp-1513-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0;
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,400):''));P++;console.log('  ok   '+n);};
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'0',SERVER_SECRET:'embgrp-1513',
      WORLD_CITY_TEST_MS:'300',WORLD_RALLY_ENABLED:'1',ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+35000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await d; await sleep(200); }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.54.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); return {status:r.status,data:await r.json()}; }
async function register(name,i){ const p={name,ip:'10.54.0.'+i}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/3);i<cells.length;i+=97){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-8;dy<=8&&all;dy++) for(let dx=-8;dx<=8&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }
const edit=async(fn,admin)=>{ await sleep(400); await stop(); const w=JSON.parse(fs.readFileSync(db)); fn(w); fs.writeFileSync(db,JSON.stringify(w)); await start(admin); };
const KEYS=['vael','sylthaine','vireo','brannus','mirelle'], RALLY='/api/world/rallies';
async function until(p,id,pred){ const end=Date.now()+25000; while(Date.now()<end){ const l=(await req(RALLY,p)).data, r=(l.rallies||[]).find(v=>v.id===id); if(r&&pred(r)) return r; await sleep(200); } throw Error('rally did not settle: '+log); }

(async()=>{
  // ---------- 1. the page ----------
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  const menu=html.slice(html.indexOf('function openEmbassyMenu('),html.indexOf('const GB_EMB_BASE='));
  ok(/function openEmbassyMenu\(b,marker\)/.test(menu)&&/className='citymenu'/.test(menu)&&/data-a="attack"/.test(menu)&&/data-a="group"/.test(menu)&&(menu.match(/class="cm-b"/g)||[]).length===2,
    'an enemy Embassy opens the castle-style action choice with exactly two buttons: Attack and Group Attack');
  ok(/ewT\('castle\.attack'\)/.test(menu)&&/ewT\('castle\.group_attack'\)/.test(menu),'the two buttons use the castle menu words (already in all 15 languages)');
  ok(/openAttackPrep\('embattack',c,wallOrderedSquad\(\)\)/.test(menu),'Attack opens the normal attack screen (the castle hero picker), wall line preselected');
  ok(/openRallyPicker\('start',\{id:b\.gid,name:c\.name,x:b\.x,y:b\.y,type:'embassy'\}\)/.test(menu),'Group Attack opens the normal Group Attack picker with the Embassy as target');
  ok(/if\(b\.gid!==mine&&ACC\.token\)\{ openEmbassyMenu\(b,el\); return; \}/.test(html),'the World Map tap on another guild\'s Embassy opens the choice; your own still opens its card');
  { const card=html.slice(html.indexOf('function openEmbassyCard('),html.indexOf('function embAttackTarget(')); ok(!/ecAttack|openMarchSelect\('embattack'|openAttackPrep/.test(card),'the Embassy card has no Attack button any more'); }
  ok((html.match(/openAttackPrep\('embattack'/g)||[]).length===2&&!/openMarchSelect\('embattack'/.test(html)&&(html.match(/type:'embassy'\}/g)||[]).length===1,
    'Embassy attacks start only from the World Map choice (no Guild Hall / other screen offers them)');
  ok(/\{gid:c\.gid,x:c\.x,y:c\.y,heroIds:hs\}/.test(html)&&/c\.rallyTarget\.type==='embassy'\?\{targetX:c\.x,targetY:c\.y\}/.test(html),'both starts send the Embassy\'s World Map square');
  ok(/r\.target\.type==='embassy'\?gbName\('embassy'\)/.test(html),'the Group Attack list names an Embassy target as an Embassy');

  // ---------- 2. over HTTP ----------
  await start(); const admin=await register('EgAdmin',11);
  const L=await register('EgLeader',12), M=await register('EgGuard',13), Wk=await register('EgWeakGrd',14), A1=await register('EgRallyLd',15), A2=await register('EgRallyMt',16);
  await stop(); await start(admin.id);
  const grant=async(u,keys,heroXp)=>{ const r=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:keys,heroKeys:keys,px:900000,heroXp}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); };
  await grant(L,KEYS,900000); await grant(M,['vael'],0); await grant(Wk,['vael'],0); await grant(A1,KEYS,900000); await grant(A2,KEYS,900000);
  const gA=(await req('/api/guild/create',L,{name:'Group Keep'})).data.guild, gB=(await req('/api/guild/create',A1,{name:'Group Raiders'})).data.guild; ok(gA&&gB,'two guilds');
  const H=hub();
  await edit(w=>{ const A=w.guilds[gA.id], B=w.guilds[gB.id]; A.members.push(M.id,Wk.id); A.level=4; A.credentials=10; B.members.push(A2.id); B.credentials=0;
    const ring=[[3,0],[-3,0],[0,3]]; [L,M,Wk].forEach((u,i)=>{ w.users[u.id].guildId=gA.id; w.users[u.id].worldLocation=H.at(...ring[i]); });
    w.users[A2.id].guildId=gB.id; w.users[A1.id].worldLocation=H.at(7,0); w.users[A2.id].worldLocation=H.at(7,2);
    for(const u of [A1,A2]){ w.users[u.id].beginnerBroken=true; w.users[u.id].shieldUntil=0; } },admin.id);
  let r; for(const [ex,ey] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){ const E=H.at(ex,ey); r=await req('/api/guild/building/place',L,{kind:'embassy',x:E.x,y:E.y}); if(r.data.code!=='taken') break; }   // the fresh realm can put a mine on the hub square
  ok(r.data.ok,'the defending guild places its Embassy',r.data);
  const view=async()=>(await req('/api/guild/mine',L)).data.guild.embassy;
  const EV=(await view()).buildings.find(k=>k.kind==='embassy'), XY={x:EV.x,y:EV.y};
  r=await req('/api/world/embassy/garrison',M,{heroIds:['vael'],requestId:'gM'}); ok(r.data.ok,'an older guard team',r.data);
  await sleep(150);
  r=await req('/api/world/embassy/garrison',Wk,{heroIds:['vael'],requestId:'gW'}); ok(r.data.ok,'a newer guard team',r.data);
  await sleep(450);
  // refusals: the World Map square is required, own Embassy refused
  const pick=(extra,id)=>Object.assign({targetType:'embassy',targetId:gA.id,wait:5,heroIds:KEYS,requestId:'s-'+id},extra);
  r=await req(RALLY+'/start',A1,pick({},'nomap')); ok(r.data.ok!==true&&r.data.code==='target-moved','a Group Attack start without the Embassy\'s map square is refused',r.data);
  r=await req(RALLY+'/start',A1,pick({targetX:XY.x+3,targetY:XY.y},'wrong')); ok(r.data.ok!==true&&r.data.code==='target-moved','a square the Embassy is not on is refused',r.data);
  r=await req(RALLY+'/start',L,pick({targetX:XY.x,targetY:XY.y},'own')); ok(r.data.ok!==true&&r.data.code==='target','a guild cannot Group Attack its own Embassy',r.data);
  r=await req(RALLY+'/start',A1,pick({targetId:'nope',targetX:XY.x,targetY:XY.y},'gone')); ok(r.data.ok!==true&&r.data.code==='target','no such Embassy: refused',r.data);
  // the Group Attack
  r=await req(RALLY+'/start',A1,pick({targetX:XY.x,targetY:XY.y},'go')); ok(r.data.ok&&r.data.rally.target.type==='embassy'&&r.data.rally.target.id===gA.id&&r.data.rally.target.name==='Group Keep','the Group Attack on the Embassy gathers',r.data);
  const rid=r.data.rally.id;
  r=await req(RALLY+'/join',A2,{rallyId:rid,requestId:'j1',heroIds:KEYS}); ok(r.data.ok&&r.data.rally.lines.length===2&&r.data.rally.power.added>0,'a guild mate joins - their power lifts the leader\'s army (normal Group Attack)',r.data.rally&&r.data.rally.power);
  r=await req('/api/world/embassy/attack/start',A1,{gid:gA.id,...XY,heroIds:['vael'],requestId:'busy'}); ok(r.data.ok!==true,'the gathering heroes cannot also attack alone',r.data);
  const before=await view();
  await stop(); { const w=JSON.parse(fs.readFileSync(db)); w.worldRallies[rid].departAt=Date.now()-500; fs.writeFileSync(db,JSON.stringify(w)); } await start(admin.id);
  const done=await until(A1,rid,v=>v.outcome);
  ok(done.outcome.won===true&&!done.outcome.blocked,'the group army beat every guard team and broke through',done.outcome);
  let v=await view(); for(const end=Date.now()+10000;v.credentials!==before.credentials-1&&Date.now()<end;){ await sleep(200); v=await view(); }   // the guilds change right after the rally's save lands
  ok(v.credentials===before.credentials-1,'the defending guild lost 1 Diplomatic Credential',{was:before.credentials,now:v.credentials});
  { const gb=(await req('/api/guild/mine',A1)).data.guild; const c=gb.embassy?gb.embassy.credentials:(gb.credentials|0); ok(c===1,'the attacking guild gained the credential',c); }
  ok(v.embassy.red>0&&v.embassy.used===0,'red damage on the Embassy bar; both beaten guard teams were cleared',{red:v.embassy.red,used:v.embassy.used});
  { const mail=(await req('/api/pvp/reports',A1)).data.reports||[], m=mail.find(x=>x.marchId===rid);
    ok(m&&m.kind==='embassy-attack'&&m.penetrated&&m.taken===1&&m.red>0&&m.battle&&m.battle.mineSnap.length===5,'the leader\'s war mail: Embassy broken into, credential + red, with the fight',m&&{k:m.kind,t:m.taken,red:m.red});
    ok(v.embassy.red>=m.red-1&&v.embassy.red<=m.red+1,'the bar shows the red the mail reports ('+m.red+')',{bar:v.embassy.red});
    const sv=JSON.parse(fs.readFileSync(db)); const res=sv.worldRallies[rid].result.embassy; ok(res&&res.red===Math.floor(res.landedHp/10)&&res.landedHp>0,'red = 10 % of the HP the group\'s army still had ('+(res&&res.landedHp)+' HP)',res);
    const hm=((await req('/api/pvp/reports',A2)).data.reports||[]).find(x=>x.marchId===rid); ok(hm&&hm.kind==='embassy-attack'&&hm.taken===1&&!hm.battle,'the helper gets the result mail too (no fight replay - the leader\'s army fought)',hm); }
  { const gm=((await req('/api/pvp/reports',M)).data.reports||[]).concat((await req('/api/pvp/reports',Wk)).data.reports||[]);
    ok(gm.some(x=>x.kind==='embassy-report'&&x.from==='EgRallyLd'&&x.won===true&&x.taken===1),'the guards who fought get a war mail line'); }
  { const glog=(await req('/api/guild/mine',L)).data.guild.log||[]; ok(glog.some(e=>/EgRallyLd of Group Raiders broke through the Embassy: -1 Diplomatic Credential/.test(e.tx||'')),'the defending guild\'s log says who broke through'); }
  // restart: applied once
  await stop(); await start(admin.id); await sleep(1500);
  { const v2=await view(); ok(v2.credentials===v.credentials&&v2.embassy.red<=v.embassy.red,'a restart takes nothing more (keyed by the rally)',{c:v2.credentials,red:v2.embassy.red}); }
  // the Embassy moved away while the army gathered: blocked, nothing taken
  await edit(w=>{ const u=w.users[A1.id]; delete u.pvpDay; },admin.id);
  r=await req(RALLY+'/start',A1,pick({targetX:XY.x,targetY:XY.y,heroIds:KEYS},'go2')); const rid2=r.data.rally&&r.data.rally.id; ok(r.data.ok,'a second Group Attack gathers',r.data);
  const b2=await view();
  await stop(); { const w=JSON.parse(fs.readFileSync(db)); w.guilds[gA.id].buildings.embassy.x+=2; w.worldRallies[rid2].departAt=Date.now()-500; fs.writeFileSync(db,JSON.stringify(w)); } await start(admin.id);
  { const end=Date.now()+20000; let n=0; while(Date.now()<end){ const d=(await req('/api/world/marches',A1)).data; if(d&&Array.isArray(d.marches)&&!d.marches.some(m=>m.rallyId===rid2)&&++n>=3) break; await sleep(300); } await sleep(800); }   // released (seen three times), then let the save land
  await stop(); const d2=JSON.parse(fs.readFileSync(db)).worldRallies[rid2]; await start(admin.id);
  ok(d2.phase==='cancelled'&&d2.reason==='target-moved','the Embassy moved before the group left: the Group Attack is called off (castle rule), heroes released',{phase:d2.phase,reason:d2.reason});
  { const v3=await view(); ok(v3.credentials===b2.credentials,'nothing taken'); }
  await stop(); console.log('\ntest_embassy_group_attack_1513: '+P+' passed, 0 failed');
})().catch(async e=>{ console.error('FAIL',e.message); try{ await stop(); }catch(_){} process.exit(1); });
