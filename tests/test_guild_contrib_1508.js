'use strict';
// v1508 guild contributions (Phil 7 Dec 2026): "The guild should offer 3 contributions its random between resources, gold, and diamonds.
// Resources give more contributions points then gold and diamonds gives more than resources" / "After level 3 guild it doesn't offer gold
// anymore" / "When you click continue it randomly generates 3 new contributions" / "You can only do 10 per day".
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const root=path.join(__dirname,'..'), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-gcontrib-'));
const dbFile=path.join(tmp,'db.json'), sleep=ms=>new Promise(r=>setTimeout(r,ms));
let port,base,child,log='',P=0;
const ok=(c,n)=>{assert.ok(c,n);P++;console.log('  ok   '+n);};
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){
  child=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,
    ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,NODE_ENV:'test',SIM_WORKERS:'0',SERVER_SECRET:'test-gcontrib',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  child.stderr.on('data',d=>{log=(log+d).slice(-3000);});
  for(const t=Date.now();Date.now()-t<30000&&child.exitCode===null;){try{if((await fetch(base+'/health')).ok)return;}catch(e){}await sleep(75);}
  throw Error('server readiness: '+log);
}
async function stop(){if(!child)return;if(child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}child=null;}
async function req(route,who,payload){
  const r=await fetch(base+route,{method:payload?'POST':'GET',headers:{'content-type':'application/json','x-token':who?.token||''},body:payload?JSON.stringify(payload):undefined});
  return r.json();
}
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function edit(fn){await sleep(400);await stop();const db=disk();fn(db);fs.writeFileSync(dbFile,JSON.stringify(db));await start();}
// Phil 7 Dec: "8 is now the max at 65 players" - server and page agree
{ const S=fs.readFileSync(path.join(root,'server.js'),'utf8'), H=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  ok(/const GBASE=30,GPER=5,GMAXCAP=65,GMAXLVL=10;/.test(S)&&/function gCapOf\(g\)\{ return Math\.min\(65, 30\+/.test(S),'server: max guild level 10, members stop at 65');   /* Phil 7 Dec 18:40: raise to 10, 9-10 stay at 65 */
  ok(/const GUILD_BASE_CAP=30, GUILD_CAP_PER_LEVEL=5, GUILD_MAX_CAP=65;/.test(H)&&/const GUILD_MAX_LEVEL=10;/.test(H),'page: GUILD_MAX_CAP 65, GUILD_MAX_LEVEL 10'); }
(async()=>{
  port=await freePort();base='http://127.0.0.1:'+port;await start();
  const r=await req('/api/register',null,{name:'Contrb1508',pass:'Fixture123'}); assert(r.token,JSON.stringify(r));
  const a={id:r.profile.id,token:r.token}; await req('/api/ledger',a);
  const RICH={iron:9000,crystal:9000,silver:9000,coal:9000};
  await edit(db=>{const u=db.users[a.id];u.led.px=9000000;u.led.gold=90000;u.led.gems=9000;u.led.acad={lv:{academy:0},res:{...RICH},learn:{},incAt:Date.now()};
    db.guilds=db.guilds||{};db.guilds.gc={id:'gc',name:'Contrib Guild',leader:a.id,members:[a.id],level:1,exp:0};u.guildId='gc';});
  // 1. level 1: 3 offers; across rounds gold, minerals and diamonds all appear; exp order gold < minerals < diamonds
  let m=await req('/api/guild/mine',a);
  ok(Array.isArray(m.contrib)&&m.contrib.length===3&&m.contrib.every((o,i)=>o.slot===i&&o.cost>0&&o.exp>0),'the guild reply carries 3 offers');
  const seen={}, exp={};
  for(let k=0;k<10;k++){
    const o=m.contrib[k%3], before=m.contrib.map(x=>x.round);
    for(const x of m.contrib){ seen[x.kind]=(seen[x.kind]||0)+1; exp[x.kind]=x.exp; }
    const c=await req('/api/guild/contribute',a,{slot:o.slot,round:o.round,requestId:'c'+k});
    assert(c.ok,JSON.stringify(c).slice(0,200));
    ok(Array.isArray(c.contrib)&&c.contrib.every(x=>x.round===before[0]+1),'contribution '+(k+1)+' ('+o.kind+'): all 3 offers are new (round '+before[0]+' -> '+(before[0]+1)+')');
    m={contrib:c.contrib}; }
  ok(seen.gold>0&&seen.res>0&&seen.gems>0,'guild Lv 1: gold, minerals and diamonds are all offered ('+JSON.stringify(seen)+')');
  ok(exp.gold<exp.res&&exp.res<exp.gems,'minerals give more exp than gold, diamonds more than minerals ('+exp.gold+' < '+exp.res+' < '+exp.gems+')');
  // 2. 10 a day
  const o11=m.contrib[0], capped=await req('/api/guild/contribute',a,{slot:o11.slot,round:o11.round,requestId:'c10'});
  ok(capped.capped===true&&!capped.ok,'the 11th contribution of the day is refused ("10 per day")');
  // 3. the spend matches the offer, and a stale round spends nothing
  await edit(db=>{const u=db.users[a.id];u.guildContrib={day:'x',n:0};db.guilds.gc.level=4;db.guilds.gc.exp=0;});
  m=await req('/api/guild/mine',a);
  const stale=await req('/api/guild/contribute',a,{slot:0,round:m.contrib[0].round-1,requestId:'st'});
  ok(!stale.ok&&stale.stale&&Array.isArray(stale.contrib),'a stale round answers with the current offers and spends nothing');
  // 4. level 4+: never gold, over many rounds
  let gold4=0,n4=0, resPrev=Object.assign({},RICH,(disk().users[a.id].led.acad||{}).res);
  for(let k=0;k<10;k++){ for(const x of m.contrib){ n4++; if(x.kind==='gold') gold4++; }
    const o=m.contrib[0], l0=(await req('/api/ledger',a)); const L0=l0.ledger||l0;
    const c=await req('/api/guild/contribute',a,{slot:o.slot,round:o.round,requestId:'d'+k}); assert(c.ok,JSON.stringify(c).slice(0,200));
    const L1=c.ledger;
    if(o.kind==='gems') ok(L1.gems===L0.gems-o.cost,'Lv 4 diamond offer took '+o.cost+' diamonds');
    else ok(c.res&&c.res[o.res]===resPrev[o.res]-o.cost,'Lv 4 mineral offer took '+o.cost+' '+o.res+' ('+resPrev[o.res]+' -> '+(c.res&&c.res[o.res])+')');
    resPrev=c.res; m={contrib:c.contrib}; }
  ok(gold4===0&&n4===30,'guild Lv 4: no gold offer in 30 offers');
  const d=disk(); ok(d.users[a.id].guildContrib.n===10,'the day count is saved (10)');
  // 5. Phil 7 Dec 18:45: after level 8 a 4-month wait for level 9, after level 9 a 6-month wait for level 10 (max level 10)
  const DAY=864e5, give=async(id)=>{ const mm=await req('/api/guild/mine',a), o=mm.contrib[0]; const c=await req('/api/guild/contribute',a,{slot:o.slot,round:o.round,requestId:id}); assert(c.ok,JSON.stringify(c).slice(0,200)); return c; };
  await edit(db=>{const u=db.users[a.id];u.guildContrib={day:'x',n:0};db.guilds.gc.level=7;db.guilds.gc.exp=6999;delete db.guilds.gc.levelAt;});
  let g=(await give('w1')).guild;
  const at8=disk().guilds.gc.levelAt;
  ok(g.level===8&&at8>0&&Math.abs(g.levelReadyAt-(at8+120*DAY))<5,'reaching level 8 starts a 120-day wait (levelReadyAt = reached + 120 days)');
  await edit(db=>{db.guilds.gc.exp=999999;});
  g=(await give('w2')).guild; ok(g.level===8,'with plenty of exp the guild stays at 8 during the 4-month wait');
  await edit(db=>{db.guilds.gc.levelAt=Date.now()-121*DAY;});
  g=(await give('w3')).guild; const at9=disk().guilds.gc.levelAt;
  ok(g.level===9&&Math.abs(g.levelReadyAt-(at9+180*DAY))<5,'after the wait it reaches 9, and a 180-day wait starts');
  await edit(db=>{db.guilds.gc.exp=999999;});
  g=(await give('w4')).guild; ok(g.level===9,'it stays at 9 during the 6-month wait');
  await edit(db=>{db.guilds.gc.levelAt=Date.now()-181*DAY;});
  g=(await give('w5')).guild; ok(g.level===10&&g.levelReadyAt==null,'after 6 months it reaches 10, the max (no further wait)');
  const r10=(await req('/api/guild/mine',a)).contrib[0], capped10=await req('/api/guild/contribute',a,{slot:r10.slot,round:r10.round,requestId:'w6'});
  ok(!capped10.ok&&/guild points are full/.test(capped10.error||''),'v1513: level 10 with a full guild points pool (12,600) refuses the contribution');
  await edit(db=>{db.guilds.gc.exp=0;});
  g=(await give('w7')).guild; ok(g.level===10&&g.exp>0&&g.expMax===12600,'v1513 (Phil 9 Dec "After 10, points continue"): level 10 keeps taking contributions, bar N / 12,600');
  { const HP=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8'); ok(/function guildWaitTxt\(\)/.test(HP)&&/guildWaitTxt\(\)/.test(HP.slice(HP.indexOf('function renderGuildContribute'))),'page: the guild level bar shows the wait countdown'); }
  await stop(); console.log('\ntest_guild_contrib_1508: '+P+' passed, 0 failed');
})().catch(async e=>{console.error('FAIL',e.message,log.slice(-600));await stop();process.exit(1);});
