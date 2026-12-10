'use strict';
// v1510 GUILD RESEARCH (Phil 8 Dec 2026, "Yes that's good"): the Technology building researches Academy Speed -2 %, Tears of Blood +3 %,
// March Speed +2 %, Guard Building +4 %, Mineral Plunder +3 % a level; the Bloodbanner ("that's the war one") Attack Damage, Ability Power,
// Health, Armor and Magic Resistance +1.5 % a level for members' World Map fights inside their own guild area. Each line's top level = the
// building's level. Leader/officers start ONE research at a time per building, paid with guild points: 5000 x L^2, 8 h x L. Every member
// helps once a day per building: 1 hour off. Finishing is lazy (on read).
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net'), vm=require('node:vm');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const LOC=require(path.join(root,'server/world-location.js')), GB=require(path.join(root,'server/guild-buildings.js'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-gres-1510-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0;
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,400):''));P++;console.log('  ok   '+n);};
const H1=3600000;
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8'), html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
const slice=(a,b)=>{ const i=srv.indexOf(a), j=srv.indexOf(b,i+1); assert.ok(i>=0&&j>i,'slice '+a); return srv.slice(i,j); };

function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'0',SERVER_SECRET:'gres-1510',WORLD_CITY_TEST_MS:'300',
      ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+35000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await d; }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.52.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); return {status:r.status,data:await r.json()}; }
async function register(name,i){ const p={name,ip:'10.52.0.'+i}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/3);i<cells.length;i+=97){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-8;dy<=8&&all;dy++) for(let dx=-8;dx<=8&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }

(async()=>{
  // 1. the pure rules
  ok(GB.researchCost(1)===5000&&GB.researchCost(2)===20000&&GB.researchCost(3)===45000,'cost 5000 x L^2 guild points');
  ok(GB.researchMs(1)===8*H1&&GB.researchMs(3)===24*H1,'time 8 h x L');
  ok(Object.keys(GB.RESEARCH.technology).join()==='academy,tears,march,guard,minerals'&&Object.keys(GB.RESEARCH.bloodbanner).join()==='atk,ap,hp,armor,mr','5 lines in each building');
  { const g={exp:30000,buildings:{}}, t0=1e12;
    ok(GB.researchStart(g,'technology','academy',t0).code==='no-building','no research before the building is placed');
    g.buildings.technology={level:1}; g.buildings.bloodbanner={level:1};
    ok(GB.researchStart(g,'technology','nope',t0).code==='line'&&GB.researchStart(g,'embassy','academy',t0).code==='kind','unknown line / building refused');
    let r=GB.researchStart(g,'technology','academy',t0); ok(r.ok&&r.cost===5000&&r.to===1&&g.exp===25000&&r.endsAt===t0+8*H1,'start: pays 5000 guild points, 8 h',r);
    ok(GB.researchStart(g,'technology','tears',t0).code==='busy','one research at a time per building');
    ok(GB.researchStart(g,'bloodbanner','hp',t0).ok&&g.exp===20000,'the Bloodbanner runs its own research at the same time');
    r=GB.researchHelp(g,'technology','m1',t0+H1); ok(r.ok&&g.research.technology.run.endsAt===t0+7*H1,'a member helps: 1 hour off',r);
    ok(GB.researchHelp(g,'technology','m1',t0+2*H1).code==='helped','once a day per member');
    ok(GB.researchHelp(g,'bloodbanner','m1',t0+2*H1).ok,'...per building (the Bloodbanner help still open)');
    ok(GB.researchHelp(g,'technology','m2',t0+2*H1).ok&&g.research.technology.run.endsAt===t0+6*H1,'another member helps too');
    ok(GB.researchView(g,'technology','m1',t0+H1+864e5-1).helpedToday===true&&GB.researchView(g,'technology','m1',t0+H1+864e5).helpedToday===false&&GB.researchView(g,'technology','m1',t0).helpReadyAt===t0+H1+864e5,'not again inside 24 h (a full day after the help)');
    ok(GB.researchSettle(g,t0+6*H1-1).length===0&&GB.researchLevel(g,'technology','academy')===0,'not finished a moment before the end');
    const done=GB.researchSettle(g,t0+6*H1); ok(done.length===1&&done[0].line==='academy'&&GB.researchLevel(g,'technology','academy')===1&&!g.research.technology.run,'finished on read: level 1',done);
    ok(GB.researchPct(g,'technology','academy')===2,'Academy Speed 2 % at level 1');
    ok(GB.researchStart(g,'technology','academy',t0+7*H1).code==='max','the top level is the building level (1)');
    g.buildings.technology.level=2; g.exp=19999; ok(GB.researchStart(g,'technology','academy',t0+7*H1).code==='points','level 2 needs 20,000 guild points');
    g.exp=20000; r=GB.researchStart(g,'technology','academy',t0+7*H1); ok(r.ok&&g.exp===0&&r.endsAt===t0+7*H1+16*H1,'level 2: 20,000 points, 16 h',r);
    g.research.technology.run.endsAt=t0+48*H1;   // still running a day after m1's first help
    ok(GB.researchHelp(g,'technology','m1',t0+H1+864e5).ok&&g.research.technology.run.endsAt===t0+47*H1,'a new day: the member can help again');
    ok(GB.researchHelp(g,'infirmary','m1',t0).code==='kind'&&GB.researchHelp({buildings:{technology:{level:1}}},'technology','m1',t0).code==='none','help needs a running research');
    const v=GB.researchView(g,'technology','m3',t0+8*H1); ok(v.cap===2&&v.run.line==='academy'&&v.helpedToday===false&&v.lines.length===5&&v.lines[0].level===1&&v.lines[0].pct===2
      &&v.lines[1].next.cost===5000&&v.lines[1].next.hours===8,'the view: cap, running line, help state, next cost and time per line',v); }
  { // a help that brings the end to now finishes it
    const g={exp:5000,buildings:{technology:{level:1}}}; GB.researchStart(g,'technology','march',0); const r=GB.researchHelp(g,'technology','a',8*H1-10);
    ok(r.ok&&r.finished.length===1&&GB.researchLevel(g,'technology','march')===1,'the last hour helped away: finished at once',r); }
  // Guard Building: +4 % build points a level
  { const g={buildings:{embassy:{level:1}},embassyGarrison:[{power:100000,arriveAt:0}],research:{technology:{lv:{guard:5}}}};
    GB.accrue(g,2*H1); ok(g.buildings.embassy.build===240&&GB.buildRate(g,3*H1)===120,'Guard Building Lv5 (+20 %): 100 build points an hour become 120',g.buildings.embassy); }

  // 2. the server hooks (the real server code run in a small sandbox)
  { const DB={guilds:{}}, users={};
    const ctx=vm.createContext({Math,Number,Object,Array,Date,JSON,DB,GUILD_BLD:GB,guildLogCap:()=>{},
      shrineOf:()=>({}),WAR_SHRINE:{pct:()=>0,levelMul:()=>1},nyDayKey:()=>'d',
      ACADEMY_ECON:{RESOURCES:['iron','crystal','silver','coal']},ensureAcad:u=>u.acad,acadCollect:()=>{},ledTx:()=>{},ledPlayerLevel:()=>10,
      ensureLedger:u=>(u.led=u.led||{tears:0}),ECON_CAP:{tears:1e7}});
    vm.runInContext(slice('/* v1510 GUILD RESEARCH (Phil 8 Dec 2026): a finished research','const _simInflight=')+'\n'
      +slice('function shrineMarchMs(','function shrineBackMs(')+'\n'+slice('const PLUNDER_CARRY_HP_PCT=','function commitWallGrace('),ctx);
    const E={x:LOC.GEO.xOf(200),y:LOC.GEO.yOf(150),level:1};
    DB.guilds.g1={id:'g1',log:[],buildings:{embassy:E,technology:{level:3},bloodbanner:{level:3}},
      research:{technology:{lv:{march:3,minerals:2,tears:1}},bloodbanner:{lv:{hp:3,armor:1},run:{line:'atk',to:1,endsAt:5}}}};
    const me={guildId:'g1'}, lone={};
    ok(ctx.shrineMarchMs(me,100000,'mine',10)===94000&&ctx.shrineMarchMs(lone,100000,'mine',10)===100000,'March Speed Lv3: every World Map march 6 % faster (no guild: unchanged)');
    const atk={id:'a',guildId:'g1',acad:{res:{iron:0,crystal:0,silver:0,coal:0}},led:{tears:0}}, def=()=>({id:'d',acad:{res:{iron:5000,crystal:5000,silver:5000,coal:5000}},led:{tears:5000}});
    const got=ctx.cityPlunder(atk,def(),8,10,1000), plain=ctx.cityPlunder({...atk,guildId:null,led:{tears:0},acad:{res:{}}},def(),8,10,1000);
    ok(plain.iron===50&&plain.tears===50&&got.iron===53&&got.coal===53&&got.tears===51,'Mineral Plunder Lv2 +6 % (50 -> 53 each), Enemies\x27 Tears Lv1 +3 % (50 -> 51)',{got,plain});
    ok(ctx.guildResPct(me,'technology','march',10)===6&&DB.guilds.g1.research.bloodbanner.lv.atk===1&&DB.guilds.g1.log.some(l=>/Bloodbanner research finished: Attack Damage level 1/.test(l.tx)),
      'reading an effect finishes a due research and writes the guild log',DB.guilds.g1.log);
    const inside=ctx.guildBloodPct(me,{x:LOC.GEO.xOf(205),y:LOC.GEO.yOf(150)},10), outside=ctx.guildBloodPct(me,{x:LOC.GEO.xOf(240),y:LOC.GEO.yOf(150)},10);
    ok(inside&&inside.hp===4.5&&inside.armor===1.5&&inside.atk===1.5&&!('mr' in inside)&&outside===null&&ctx.guildBloodPct(lone,{x:E.x,y:E.y},10)===null,
      'Bloodbanner: Health Lv3 +4.5 %, Armor +1.5 %, Attack +1.5 % inside the guild area; nothing outside it or without a guild',{inside,outside}); }

  // 3. the fight engine: makeUnit raises the stats by the spec's guildPct (the client engine the server runs)
  { const SH=require(path.join(root,'server/sim-host.js')), host=SH.load(path.join(root,'emberweave-heroes.html'));
    const spec=gp=>({key:'vael',level:60,stars:3,pips:0,ref:0,glyphRank:6,tt:{},ex:{techCrit:0,techCritRes:0,techHeal:0,equip:{}},fAtk:40,fHp:300,fApow:20,techArmor:60,techMr:40,techHeal:0,apMul:1,skillLv:[10,10,10,10],gearSkill:null,templeBonuses:null,...(gp?{guildPct:gp}:{})});
    const [a]=JSON.parse(JSON.stringify(host.snapFromSpecs([spec(null)]))), [b]=JSON.parse(JSON.stringify(host.snapFromSpecs([spec({hp:3,atk:3,ap:3,armor:3,mr:3})])));
    const near=(x,y)=>Math.abs(x/y-1.03)<0.002;
    ok(near(b.maxHp,a.maxHp)&&near(b.dmg,a.dmg)&&near(b.armorRating,a.armorRating)&&near(b.mrRating,a.mrRating)&&b.apow===Math.round(a.apow*1.03),
      'a +3 % Bloodbanner spec gives 3 % more health, attack, ability power, armor and magic resistance in the fight',{a:[a.maxHp,a.dmg,a.apow,a.armorRating,a.mrRating],b:[b.maxHp,b.dmg,b.apow,b.armorRating,b.mrRating]}); }

  // 4. where the hooks sit
  ok(/A\.learn\[track\]=Date\.now\(\)\+Math\.max\(1,Math\.round\(learnDurSrv\(lvl,A\.lv\.academy\|0\)\*\(1-guildResPct\(me,'technology','academy'\)\/100\)\)\)/.test(srv),'Academy research time reads Academy Speed');
  ok(/if\(opt\.at\)\{ const gp=guildBloodPct\(u,opt\.at/.test(srv)&&/shrine:'mine',at:node/.test(srv)&&/shrineCtx:\{def:true\},at:d\.worldLocation/.test(srv)&&/shrine:'pvp',at:\(d\?d\.worldLocation/.test(srv),
    'Bloodbanner reaches mine fights, castle defence and castle attacks (World Map fights only, inside the shrine branch)');
  ok(/if\(S&&S\.guildPct\)/.test(html),'the client fight engine reads guildPct');

  // 5. over HTTP: start, pay, one at a time, help once a day, finish, cap, the view, and the Academy timer
  await start(); const admin=await register('GrAdmin',11), L=await register('GrLeader',12), O=await register('GrOfficer',13), M=await register('GrMember',14), X=await register('GrLone',15);
  await stop(); await start(admin.id);
  for(const u of [L,O,M,X]){ const r0=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:['vael','sylthaine'],heroKeys:['vael','sylthaine'],px:900000}); assert.equal(r0.data.ok,true,JSON.stringify(r0.data)); }
  const g=(await req('/api/guild/create',L,{name:'Research Hall'})).data.guild; ok(!!g,'guild created');
  const Hb=hub();
  await sleep(400); await stop();
  { const w=JSON.parse(fs.readFileSync(db)), G=w.guilds[g.id];
    G.members.push(O.id,M.id); G.level=4; G.exp=100000; G.ranks=[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}]; G.memberRank={[O.id]:'officer'};
    [[L,[4,0]],[O,[-4,0]],[M,[0,4]]].forEach(([u,p])=>{ w.users[u.id].guildId=g.id; w.users[u.id].worldLocation=Hb.at(...p); });
    fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  const view=async p=>(await req('/api/guild/mine',p)).data.guild.embassy.research;
  let r=await req('/api/guild/research/start',O,{building:'technology',line:'academy'}); ok(r.status===400&&r.data.code==='no-building','no research before the Technology is placed',r.data);
  for(const [kind,[dx,dy]] of [['embassy',[0,0]],['technology',[3,3]],['bloodbanner',[-3,3]]]){   // a fresh realm can put a mine on a planned square: try the squares next to it
    for(const [ex,ey] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){ const p=Hb.at(dx+ex,dy+ey); r=await req('/api/guild/building/place',O,{kind,x:p.x,y:p.y}); if(r.data.code!=='taken') break; }
    ok(r.data.ok,'officer places the '+kind,r.data); }
  let v=await view(M); ok(v.technology.placed&&v.technology.cap===1&&!v.technology.run&&v.technology.points===100000&&v.technology.lines.length===5&&v.technology.lines[0].next.cost===5000,'the guild view carries the research state',v.technology);
  r=await req('/api/guild/research/start',M,{building:'technology',line:'academy'}); ok(r.status===403&&r.data.code==='rank','a member cannot start research',r.data);
  r=await req('/api/guild/research/start',O,{building:'technology',line:'academy'}); ok(r.data.ok&&r.data.cost===5000&&r.data.guild.exp===95000,'an officer starts Academy Speed: 5,000 guild points',r.data);
  const end0=r.data.endsAt;
  r=await req('/api/guild/research/start',L,{building:'technology',line:'march'}); ok(r.status===400&&r.data.code==='busy','one research at a time in the Technology',r.data);
  r=await req('/api/guild/research/start',L,{building:'bloodbanner',line:'hp'}); ok(r.data.ok,'the leader starts Health in the Bloodbanner at the same time',r.data);
  r=await req('/api/guild/research/help',M,{building:'technology'}); ok(r.data.ok&&r.data.endsAt===end0-H1,'a member helps: 1 hour off',r.data);
  r=await req('/api/guild/research/help',M,{building:'technology'}); ok(r.status===400&&r.data.code==='helped','only once a day',r.data);
  v=await view(M); ok(v.technology.helpedToday===true&&v.bloodbanner.helpedToday===false&&v.technology.run.line==='academy'&&v.technology.run.endsAt===end0-H1,'the view shows the help state per building',v.technology);
  ok(((await req('/api/guild/mine',L)).data.guild.log||[]).some(l=>/started Technology research: Academy Speed level 1/.test(l.tx)),'the guild log names the research');
  await sleep(400); await stop();
  { const w=JSON.parse(fs.readFileSync(db)); w.guilds[g.id].research.technology.run.endsAt=Date.now()-1000; fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  v=await view(M); ok(!v.technology.run&&v.technology.lines[0].level===1&&v.technology.lines[0].pct===2,'a finished research is applied on the next read',v.technology.lines[0]);
  ok(((await req('/api/guild/mine',L)).data.guild.log||[]).some(l=>/Technology research finished: Academy Speed level 1/.test(l.tx)),'the guild log says it finished');
  r=await req('/api/guild/research/start',O,{building:'technology',line:'academy'}); ok(r.status===400&&r.data.code==='max','the top level is the Technology\x27s level',r.data);
  // the Academy timer: Academy Speed Lv3 (-6 %) for the member, nothing for a player outside the guild
  await sleep(400); await stop();
  { const w=JSON.parse(fs.readFileSync(db)), now=Date.now(); w.guilds[g.id].research.technology.lv.academy=3;
    for(const u of [M,X]){ const U=w.users[u.id]; U.led=U.led||{}; U.led.px=1e9; U.led.gold=1e7;
      U.led.acad={lv:{academy:10,atk:9,hp:0,ap:0,armor:0,mr:0,crit:0,critres:0,heal:0},learn:{},res:{iron:1e7,crystal:1e7,silver:1e7,coal:1e7},mineDay:null,incAt:now}; }
    fs.writeFileSync(db,JSON.stringify(w)); }
  await start(admin.id);
  const full=Math.round((120+9*9*45)*1000*0.8);
  for(const [u,mul,name] of [[X,1,'outside a guild'],[M,0.94,'with Academy Speed Lv3']]){
    const t0=Date.now(); r=await req('/api/academy/research',u,{track:'atk',requestId:'gr-'+u.id}); const t1=Date.now(), want=Math.max(1,Math.round(full*mul));
    ok(r.data.ok&&r.data.completesAt-t1<=want&&r.data.completesAt-t0>=want,'Academy research time '+name+': '+want/1000+' s',{got:r.data.completesAt-t0,want,err:r.data.error}); }
  console.log('test_guild_research_1510.js: '+P+' checks passed');
})().catch(e=>{ console.error('FAIL',e&&e.message||e); console.error(log.slice(-1500)); process.exitCode=1; })
  .finally(async()=>{ await stop(); try{ fs.rmSync(temp,{recursive:true,force:true}); }catch(_){} });
