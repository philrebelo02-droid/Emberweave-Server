'use strict';
// v1574 SKYFALL LINES BY PATRON LEVEL (Phil 18 Dec 2026 ~12:3x ET: "Should be 3 lines in skyfall for egp 0-4, 4 lines unlocked at egp 5, 5 lines
// open at 11, 6 lines open at edp 1, 7 unlock at edp 8"). WAR_LINES_MAX (7) stays the top; a player's cap is warLinesCap(u) from the Patron rows,
// in every tournament made from v1574 on (patronLines flag). A tournament made before (its sign-up, 18:00 locks, running war) keeps the flat 7.
// Real server on a free port + temp DB:
//  0. static: the rows, the cap helper, every old WAR_LINES_MAX use now reads the player's cap, the chart lines, the client lock hint
//  1. the cap per level over HTTP (Edit lines screen + ledger rows): EGP 0/4 = 3, EGP 5/10 = 4, EGP 11/15 = 5, EDP 1/7 = 6, EDP 8/15 = 7;
//     the automatic deal builds exactly the cap (every hero owned); the next unlock is named (EGP 0 -> 4 at EGP 5, EDP 1 -> 7 at EDP 8, none at EDP 8)
//  2. saving: EGP 0 refused at 4 lines ("Your Patron level lets you field 3 lines.", coded), 3 saved; EDP 15 saves 7, 8 refused (old text)
//  3. a player who saved 7 lines before: at EGP 0 the first 3 of HIS order field, the saved line-up itself is kept (nothing deleted)
//  4. the guild roster's line count (countOnly) uses the cap
//  5. a tournament made before v1574 (no flag - e.g. the one under way at deploy): everyone keeps 7, the over-cap player fields all 7
//  6. the next tournament (four weeks on) gets the flag and the Patron caps
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const root=path.join(__dirname,'..'), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-sky1574-'));
const dbFile=path.join(tmp,'db.json'), sleep=ms=>new Promise(r=>setTimeout(r,ms));
let port,base,child,log='',P=0;
const ok=(c,n,x)=>{ assert.ok(c,n+(x!==undefined?' :: '+JSON.stringify(x).slice(0,500):'')); P++; console.log('  ok   '+n); };
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){
  child=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,
    ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,NODE_ENV:'test',SIM_WORKERS:'0',SERVER_SECRET:'test-sky1574',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  child.stderr.on('data',d=>{log=(log+d).slice(-3000);});
  for(const t=Date.now();Date.now()-t<60000&&child.exitCode===null;){try{if((await fetch(base+'/health')).ok)return;}catch(e){}await sleep(75);}
  throw Error('server readiness: '+log);
}
async function stop(){if(!child)return;if(child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}child=null;}
async function req(route,who,payload){
  const r=await fetch(base+route,{method:payload?'POST':'GET',headers:{'content-type':'application/json','x-token':who?.token||''},body:payload?JSON.stringify(payload):undefined});
  let j={}; try{ j=await r.json(); }catch(e){} j._status=r.status; return j;
}
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function edit(fn){await sleep(400);await stop();const db=disk();fn(db);fs.writeFileSync(dbFile,JSON.stringify(db));await start();}
const EGP=[0,1,6,36,100,200,400,600,1000,1400,2000,3000,4000,8000,16000,30000], EDP=[0,15000,30000,60000,90000,150000,210000,270000,330000,390000,450000,510000,570000,630000,690000,750000];

const S=fs.readFileSync(path.join(root,'server.js'),'utf8'), H=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
const B=require(path.join(root,'server','patron-benefits.js')), EC=require(path.join(root,'server','error-codes.js'));
console.log('== 0. static ==');
ok(/warLines:    \[3,3,3,3,3,4,4,4,4,4,4,5,5,5,5,5\] \}\);/.test(S)&&/warLines:    \[5,6,6,6,6,6,6,6,7,7,7,7,7,7,7,7\] \}\);/.test(S),'PATRON_ROWS.warLines (EGP 0-15) and PATRON_EDP_ROWS.warLines (EDP 0-15) are Phil\'s ladder');
ok(/^const WAR_LINES_MAX=7;/m.test(S),'WAR_LINES_MAX stays 7, the top');
ok(S.includes("function warLinesCap(u){ const t=DB.tournaments&&DB.tournaments.current; if(t&&!t.patronLines) return WAR_LINES_MAX;")&&/state:'registration', patronLines:1,/.test(S),'the cap is the Patron row only in a tournament made from v1574 on (patronLines set when a new tournament is made)');
{ const uses=[...S.matchAll(/WAR_LINES_MAX/g)].length, fns=['warLinesValidate','buildRegisteredLines','warLinesView'].map(f=>{ const a=S.indexOf('function '+f+'('); return S.slice(a,S.indexOf('\nfunction ',a+10)); });
  ok(!/out\.length>=WAR_LINES_MAX|Math\.min\(WAR_LINES_MAX, Math\.floor|out\.length<WAR_LINES_MAX/.test(fns[1])&&/const cap=warLinesCap\(u\);/.test(fns[1])&&/if\(raw\.length>cap\)/.test(fns[0])&&/cap:warLinesCap\(u\), capMax:WAR_LINES_MAX, unlocks:warLinesUnlocks\(u\)/.test(fns[2]),'the save check, the line builder (chosen, countOnly and automatic) and the Edit lines view all read the player\'s cap',uses); }
{ const sky=[]; B.egp.forEach((l,i)=>l.forEach(s=>/Skyfall lines/.test(s)&&sky.push('EGP '+i+': '+s))); B.edp.forEach((l,i)=>(l||[]).forEach(s=>/Skyfall lines/.test(s)&&sky.push('EDP '+i+': '+s)));
  ok(JSON.stringify(sky)===JSON.stringify(['EGP 0: 3 Skyfall lines','EGP 5: 4 Skyfall lines','EGP 11: 5 Skyfall lines','EDP 1: 6 Skyfall lines','EDP 8: 7 Skyfall lines']),'the Patron chart names the Skyfall lines at EGP 0 / 5 / 11 and EDP 1 / 8',sky); }
ok(EC.errorInfo('Your Patron level lets you field 3 lines.')?.code==='your_patron_level_lets_you_field'&&EC.errorInfo('Your Patron level lets you field 3 lines.').vars.n==='3','the over-cap refusal has a code (the cap is a var)');
ok(H.includes("SKYTEAM.unlocks=Array.isArray(j.unlocks)?j.unlocks:[];")&&H.includes("t('skyfall.lines_unlock',{n:SKYTEAM.unlocks[0].n,lv:SKYTEAM.unlocks[0].lv})")&&H.includes("'Skyfall lines':'patron.skyfall_lines'"),'the Edit lines screen names the next unlock; the Patron screen labels the Skyfall lines line');

(async()=>{
  port=await freePort();base='http://127.0.0.1:'+port;await start();
  const HEROES=Object.keys(require(path.join(root,'server','sim.js')).HERO_BASE);
  ok(HEROES.length>=35,'the roster has '+HEROES.length+' heroes (enough for 7 full lines)');
  const LV=[['e0',0,0],['e4',4,0],['e5',5,0],['e10',10,0],['e11',11,0],['e15',15,0],['d1',15,1],['d7',15,7],['d8',15,8],['d15',15,15],['over',0,0]];
  const WANT={e0:3,e4:3,e5:4,e10:4,e11:5,e15:5,d1:6,d7:6,d8:7,d15:7,over:3};
  const who={};
  for(const [n] of LV){ const r=await req('/api/register',null,{name:'S74'+n,pass:'Fixture123'}); assert(r.token,JSON.stringify(r)); who[n]={id:r.profile.id,token:r.token}; await req('/api/ledger',who[n]); }
  const L7=Array.from({length:7},(_,j)=>HEROES.slice(j*5,j*5+5));
  await edit(db=>{
    db.guilds=db.guilds||{}; db.guilds.sky74={id:'sky74',name:'Sky Lines',leader:who.e0.id,members:[who.e0.id,who.d15.id,who.over.id],level:1,exp:0};
    for(const [n,egp,edp] of LV){ const u=db.users[who[n].id]; u.led.unlocked=u.led.unlocked||{}; for(const k of HEROES) u.led.unlocked[k]=1;
      u.led.patron=edp?{v:1,base:EGP[15],prestiged:true,edpBase:EDP[edp]}:{v:1,base:EGP[egp],prestiged:false,edpBase:0}; }
    for(const n of ['e0','d15','over']) db.users[who[n].id].guildId='sky74';
    db.users[who.over.id].warLines=L7.map(x=>x.slice()); });

  console.log('== 1. the cap per Patron level ==');
  const t0=disk().tournaments||{};
  for(const [n,egp,edp] of LV.filter(x=>x[0]!=='over')){ const w=await req('/api/guild-war/lines',who[n]), L=await req('/api/ledger',who[n]), led=L.ledger||L;
    const tag=edp?'EDP '+edp:'EGP '+egp;
    ok(w.ok&&w.cap===WANT[n]&&w.capMax===7&&w.lines.length===WANT[n]&&w.lines.every(x=>x.heroes.length===5),tag+': '+WANT[n]+' Skyfall lines (the automatic deal builds exactly that many)',{cap:w.cap,lines:w.lines&&w.lines.length});
    ok(led.patron&&led.patron.rows&&led.patron.rows.warLines===WANT[n],tag+': the Patron rows say '+WANT[n]+' Skyfall lines',led.patron&&led.patron.rows);
    const want=n==='e0'||n==='e4'?{n:4,lv:'EGP 5'}:n==='e5'||n==='e10'?{n:5,lv:'EGP 11'}:n==='e11'||n==='e15'?{n:6,lv:'EDP 1'}:n==='d1'||n==='d7'?{n:7,lv:'EDP 8'}:null;
    ok(want?JSON.stringify(w.unlocks[0])===JSON.stringify(want):w.unlocks.length===0,tag+': the next unlock is '+(want?want.n+' lines at '+want.lv:'none (top reached)'),w.unlocks); }
  { const tb=await req('/api/patron/table',who.e0); ok(JSON.stringify(tb.rows&&tb.rows.warLines)==='[3,3,3,3,3,4,4,4,4,4,4,5,5,5,5,5]'&&JSON.stringify(tb.edpRows&&tb.edpRows.warLines)==='[5,6,6,6,6,6,6,6,7,7,7,7,7,7,7,7]','the browsed-level table carries both warLines rows'); }
  await edit(db=>{ ok(!!(db.tournaments&&db.tournaments.current&&db.tournaments.current.patronLines===1),'the tournament made on this server has the patronLines flag (read from disk after a clean stop)',db.tournaments&&db.tournaments.current&&{state:db.tournaments.current.state,patronLines:db.tournaments.current.patronLines}); });

  console.log('== 2. saving ==');
  { const r=await req('/api/guild-war/lines',who.e0,{lines:L7.slice(0,4)});
    ok(r._status===400&&r.error==='Your Patron level lets you field 3 lines.'&&r.errCode==='your_patron_level_lets_you_field','EGP 0: a 4-line save is refused with the Patron reason',r);
    const r2=await req('/api/guild-war/lines',who.e0,{lines:L7.slice(0,3)}); ok(r2.ok&&r2.lines.length===3,'EGP 0: a 3-line save is kept',r2.lines&&r2.lines.length); }
  { const r=await req('/api/guild-war/lines',who.d15,{lines:L7}); ok(r.ok&&r.lines.length===7,'EDP 15: 7 lines save',r.lines&&r.lines.length);
    const r2=await req('/api/guild-war/lines',who.d15,{lines:[...L7,HEROES.slice(35,40)]}); ok(r2._status===400&&r2.error==='You can field at most 7 lines.','EDP 15: 8 lines refused with the old top text',r2); }

  console.log('== 3. a saved line-up over the new cap ==');
  { const w=await req('/api/guild-war/lines',who.over);
    ok(w.ok&&w.cap===3&&w.lines.length===3&&w.lines.every((x,j)=>JSON.stringify(x.heroes.map(h=>h.key))===JSON.stringify(L7[j])),'EGP 0 with 7 saved lines: his first 3 (his own order) field',w.lines&&w.lines.map(x=>x.heroes.map(h=>h.key)));
    ok(w.bench.length===HEROES.length-15,'the other heroes wait on the bench',w.bench.length);
    ok(disk().users[who.over.id].warLines.length===7,'the saved line-up itself is kept (7 lines; nothing deleted)'); }

  console.log('== 4. the guild roster counts with the cap ==');
  { const g=await req('/api/guild/mine',who.e0); const R=(g.members||g.roster||(g.guild&&(g.guild.members||g.guild.roster))||[]);
    const c=n=>(R.find(r=>r.id===who[n].id)||{}).lines;
    ok(c('e0')===3&&c('d15')===7&&c('over')===3,'roster line counts: EGP 0 = 3, EDP 15 = 7, the over-cap EGP 0 = 3',{e0:c('e0'),d15:c('d15'),over:c('over')}); }

  console.log('== 5. a tournament made before v1574 keeps 7 ==');
  await edit(db=>{ delete db.tournaments.current.patronLines; });
  { const w=await req('/api/guild-war/lines',who.e4), o=await req('/api/guild-war/lines',who.over);
    ok(w.ok&&w.cap===7&&w.lines.length===7&&w.unlocks.length===0,'EGP 4 in the tournament under way at deploy: 7 lines, as before',{cap:w.cap,n:w.lines&&w.lines.length});
    ok(o.ok&&o.cap===7&&o.lines.length===7,'the over-cap player still fields all 7 saved lines there',{cap:o.cap,n:o.lines&&o.lines.length});
    const g=await req('/api/guild/mine',who.e0); const R=(g.members||g.roster||(g.guild&&(g.guild.members||g.guild.roster))||[]);
    ok((R.find(r=>r.id===who.over.id)||{}).lines===7,'and the roster counts 7 for him there'); }

  console.log('== 6. the next tournament uses the Patron caps ==');
  const wk0=disk().tournaments.current.weekKey;
  await edit(db=>{ delete db.tournaments.current.patronLines; db.warTimeOffset=(Number(db.warTimeOffset)||0)+29*86400000; });
  { const w=await req('/api/guild-war/lines',who.e4), o=await req('/api/guild-war/lines',who.over); let T=null; await edit(db=>{ T=db.tournaments.current; });   /* read after a clean stop (saves are batched) */
    ok(T.weekKey!==wk0&&T.patronLines===1,'four weeks on: a new tournament, made with the flag',{wk0,wk:T.weekKey,flag:T.patronLines});
    ok(w.cap===3&&w.lines.length===3&&o.cap===3&&o.lines.length===3,'EGP 4 and the over-cap EGP 0 field 3 lines from the next Skyfall',{e4:w.cap,over:o.cap}); }

  await stop(); console.log('PASS test_skyfall_lines_patron_1574 ('+P+' checks)');
})().catch(async e=>{console.error('FAIL',e&&e.stack||e,'\n',log);await stop();process.exit(1);});
