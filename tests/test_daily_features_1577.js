// v1577 DAILY FEATURES, batch 1 (Phil 18 Dec 2026). Real server on a free port + temp DB; the test moves its clock and fixes the wheel's roll.
//  1. rules: the wheel's chances, no mythic / shop hero in any prize, about 3.5 diamonds a day
//  2. locked below stage 1-5, signed out, bad kind, no requestId   3. Ember Hearth: fill, 24 h stop, double collect, replay
//  4. Fortune Wheel: every slice pays exactly what it says, one spin a day, 8 at once, restart, next day, missed days
//  5. Daily Crown: a loss keeps it, the first win pays x3, the second x1   6. free wish state + missed days, Spire attempts row   7. the reset on clock-change nights
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),cp=require('child_process');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-daily1577-')), dbFile=path.join(dir,'db.json'), D=require(path.join(root,'server','daily-hook.js'));
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+JSON.stringify(x).slice(0,600):'')); pass++; console.log('  ok   '+m); };
const delay=ms=>new Promise(r=>setTimeout(r,ms)), H=3600000;
fs.writeFileSync(path.join(dir,'clock.cjs'),"const RealDate=Date;let off=Number(process.env.FIXTURE_T0)-RealDate.now(),roll=null;global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[RealDate.now()+off]));}static now(){return RealDate.now()+off;}};const c=require('crypto'),ri=c.randomInt;c.randomInt=function(a,...r){ return a===100&&!r.length&&roll!==null?roll:ri.call(c,a,...r); };process.on('message',m=>{ if(typeof m.add==='number') off+=m.add; if('roll' in m) roll=m.roll; process.send({ok:1}); });\n");
let t0=Date.UTC(2026,11,15,15,30,0), clock=t0, real=Date.now(), port, base, child, log='';   // 10:30 ET, 15 Dec 2026
const now=()=>clock+Date.now()-real;
async function start(at){ clock=at===undefined?now():at; real=Date.now(); child=cp.spawn(process.execPath,['--require',path.join(dir,'clock.cjs'),'server.js'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe','ipc'],
    env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,FIXTURE_T0:String(clock),NODE_ENV:'test',GAME_URL:'http://127.0.0.1:1',REG_PER_MIN:'500',REG_ACCOUNTS_PER_IP:'500',RL_MUL:'1000',SIM_WORKERS:'0'}});
  child.stdout.on('data',x=>{ log=(log+x).slice(-8000); }); child.stderr.on('data',x=>{ log=(log+x).slice(-8000); });
  for(const s=Date.now();Date.now()-s<90000;){ if(child.exitCode!==null) throw Error('server exited: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(100); } throw Error('no start '+log); }
async function stop(){ if(!child) return; const c=child; child=null; c.kill(); for(let i=0;i<400&&c.exitCode===null&&c.signalCode===null;i++){ if(i===200) try{ c.kill('SIGKILL'); }catch(_){} await delay(50); } }
const tell=m=>new Promise((res,no)=>{ const to=setTimeout(()=>no(Error('clock ipc')),5000); child.once('message',()=>{ clearTimeout(to); res(); }); child.send(m); });
const advance=async ms=>{ clock+=ms; await tell({add:ms}); };
const P={};
async function call(who,route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:Object.assign({'Content-Type':'application/json'},who?{'x-token':P[who].token}:{}),body:data?JSON.stringify(data):undefined}); let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
async function editDB(fn,at){ await delay(300); await stop(); const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); if(fn) fn(db.users,db); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(at); }
let rq=0; const claim=(who,kind,id)=>call(who,'/api/daily/claim',{kind,requestId:id||'t1577-'+(++rq)}), st=async who=>(await call(who,'/api/daily/state')).data;
const led=async who=>{ const l=(await call(who,'/api/ledger')).data; return l.ledger||l; }, row=(s,id)=>s.rows.find(r=>r.id===id);
(async()=>{ try{
  console.log('== 1. the rules ==');
  ok(D.WHEEL.length===8&&D.WHEEL.reduce((s,x)=>s+x.pct,0)===100,'the wheel has 8 slices and its chances add to 100');
  { const c=Array(8).fill(0); for(let r=0;r<100;r++) c[D.wheelPick(r)]++; ok(c.every((n,i)=>n===D.WHEEL[i].pct),'each slice gets exactly its chance',c); }
  const gems=D.WHEEL.reduce((s,x)=>s+x.pct*(x.gems||0)/100,0); ok(gems>3&&gems<4,'the wheel gives about 3.5 diamonds a day on average',gems);
  port=await new Promise(r=>{ const s=net.createServer(); s.listen(0,'127.0.0.1',()=>{ const p=s.address().port; s.close(()=>r(p)); }); }); base='http://127.0.0.1:'+port; await start(t0);
  for(const who of ['low','a','b','opp']){ const g=await call(null,'/api/guest',{deviceId:'d1577-'+who+'-'+Date.now()}); P[who]={token:g.data.token,id:g.data.profile.id}; await call(who,'/api/ledger'); }
  console.log('== 2. who can claim ==');
  ok((await call(null,'/api/daily/state')).status===401&&(await call(null,'/api/daily/claim',{kind:'wheel',requestId:'x'})).status===401,'signed out: no state, no claim');
  { const s=await st('low'), h=await claim('low','hearth'), w=await claim('low','wheel'); ok(s.ok&&!s.hearth.unlocked&&!s.wheel.unlocked&&!row(s,'hearth')&&!row(s,'wheel')&&!row(s,'crown')&&!s.crown.unlocked,'a new player sees no locked row or icon',s);
    ok(h.status===400&&h.data.error==='daily_locked'&&w.data.error==='daily_locked','a new player cannot claim either one'); }
  const strong=['vael','sylthaine','vireo','vex','gruel'];
  await editDB(u=>{ for(const w of ['a','b']){ const x=u[P[w].id], l=x.led; l.px=900000; l.gold=1000; l.gems=50; l.camp=l.camp||{}; l.camp.cleared=5; l.stam={v:10,ts:now()}; for(const k of strong){ l.unlocked[k]=true; l.hero[k]={xp:9000000,stars:5,pips:0}; } x.team=strong.slice(); } const o=u[P.opp.id]; o.team=[]; o.wall=[]; });
  ok((await call('a','/api/daily/claim',{kind:'wheel'})).status===400&&(await claim('a','gems')).status===400,'a claim needs a requestId and a known kind');
  console.log('== 3. Ember Hearth ==');
  { const s=await st('a'), h=s.hearth; ok(h.unlocked&&h.ready&&h.shine&&Math.abs(h.fill-.5)<.01,'the first fire is half full and shines',h);
    const b=await led('a'), r=await claim('a','hearth','hearth-1'), again=await claim('a','hearth','hearth-1'), second=await claim('a','hearth'), e=await led('a');
    ok(r.data.ok&&r.data.got.gold>0&&Math.abs(r.data.got.gold-h.now.gold)<=2+h.now.gold*.001&&r.data.got.stamina>=11&&r.data.got.stamina<=12&&r.data.got.xp===h.now.xp,'collect pays what the panel showed',{got:r.data.got,shown:h.now});
    ok(e.gold===b.gold+r.data.got.gold,'the gold is in the account once',{b:b.gold,e:e.gold}); ok(again.data.ok&&again.data.got.gold===r.data.got.gold,'the same request answers the same receipt');
    ok(second.status===400&&second.data.error==='daily_not_ready','a second collect straight away is refused'); ok(r.data.daily.hearth.used&&!r.data.daily.hearth.shine&&row(r.data.daily,'hearth').done,'collected today: no shine, done in Today');
    await advance(24*H); const f=(await st('a')).hearth; ok(f.full&&f.shine&&Math.floor(f.fill)===1,'24 hours later it is full and shines',f);
    await advance(10*H); const g=(await st('a')).hearth; ok(g.now.gold===f.now.gold&&g.now.stamina===24&&Math.abs(g.lostMs-10*H)<60000,'it stops at 24 hours: 10 hours more adds nothing, shown as lost',g); }
  console.log('== 4. Fortune Wheel ==');
  const src=fs.readFileSync(path.join(root,'server.js'),'utf8'), arr=n=>eval((new RegExp('const '+n+'=(\\[[^\\]]*\\])').exec(src)||[])[1]);
  const myth=arr('POOL_MYTHIC'); ok(myth.length>0,'the mythical list is read',myth);
  for(let i=0,a=0;i<8;i++){ await tell({roll:a}); a+=D.WHEEL[i].pct; const S=D.WHEEL[i], b=await led('a'), s0=await st('a'), r=await claim('a','wheel'), g=r.data.got||{}, e=await led('a');
    ok(r.data.ok&&r.data.slice===i&&s0.wheel.shine&&!r.data.daily.wheel.shine&&r.data.daily.wheel.used,'slice '+S.id+' pays and the shine goes out',r.data);
    ok((g.gems||0)===(S.gems||0)&&e.gems===b.gems+(S.gems||0)&&e.gold===b.gold+(g.gold||0)&&(S.id!=='gold'||g.gold===s0.odds[0].n),'  '+S.id+': the account changes by exactly the prize',{g,odds:s0.odds[i]});
    if(g.hero) ok(g.frags===S.n&&!myth.includes(g.hero)&&(S.id!=='jackpot'||g.hero===s0.monthHero),'  '+S.id+': '+g.frags+' fragments of '+g.hero+', never a mythical hero');
    const no=await claim('a','wheel'); ok(no.status===400&&no.data.error==='daily_used','  one spin a day'); await advance(24*H); }
  await tell({roll:null});
  { const all=await Promise.all(Array.from({length:8},()=>claim('a','wheel'))); ok(all.filter(r=>r.data.ok).length===1,'8 spins at once from two devices: one pays'); await editDB(null); ok((await claim('a','wheel')).data.error==='daily_used','a server restart does not give it back');
    ok((await st('a')).wheel.missed===1,'the one unspun day this month is counted (16 Dec)',(await st('a')).wheel); await advance(72*H); ok((await st('a')).wheel.missed===3,'two more days away: 3 missed',(await st('a')).wheel); }
  { let bad=[]; for(let i=0;i<25;i++){ await tell({roll:75}); const r=await claim('a','wheel'); if(!r.data.ok||myth.includes(r.data.got.hero)) bad.push(r.data); await advance(24*H); } await tell({roll:null}); ok(!bad.length,'25 fragment spins: never a mythical hero',bad); }
  { const ms=(await st('a')).resetMs; await claim('a','wheel'); await advance(ms-20000); ok((await claim('a','wheel')).data.error==='daily_used','20 s before 09:00 New York the day is still the old one'); await advance(25000); ok((await claim('a','wheel')).data.ok,'just after it the next spin is there'); }
  console.log('== 5. Daily Crown ==');
  const fight=async won=>{ const id='cr'+(++rq); const s=await call('b','/api/arena/start',{oppId:P.opp.id,requestId:id+'s'}); assert(s.data.ok,'fight starts '+JSON.stringify(s.data).slice(0,300)); return (await call('b','/api/arena/result',{oppId:P.opp.id,won,requestId:id})).data; };
  const offer=team=>editDB(u=>{ const b=u[P.b.id]; b._arenaOffer=[{id:P.opp.id,t:now()}]; b._arenaPend=undefined; const o=u[P.opp.id], l=o.led; o.team=team?strong.slice():[]; o.wall=o.team.slice(); if(team){ for(const k of strong){ l.unlocked[k]=true; l.hero[k]={xp:90000000,stars:5,pips:0}; } for(const k of strong) b.led.hero[k]={xp:0,stars:1,pips:0}; } else for(const k of strong) b.led.hero[k]={xp:9000000,stars:5,pips:0}; });
  await offer(true); const L=await fight(false); ok(L.won===false&&!L.crown&&(await st('b')).crown.shine,'a loss keeps the crown',{won:L.won,crown:L.crown});
  await offer(false); const W=await fight(true); ok(W.won===true&&W.crown&&W.crown.mult===3&&W.crown.base===W.reward&&W.crown.total===W.reward*3&&W.coins===L.coins+W.reward*3,'the first win pays three times the coins into the account',{crown:W.crown,reward:W.reward,before:L.coins,after:W.coins}); ok(!(await st('b')).crown.shine,'the crown stops shining');
  await offer(false); const X=await fight(true); ok(X.won===true&&!X.crown&&X.coins===W.coins+X.reward,'the second win pays the normal coins',{reward:X.reward,before:W.coins,after:X.coins}); await advance(24*H); ok((await st('b')).crown.shine,'the crown is back the next day');
  console.log('== 6. free daily wish ==');
  { const s=await st('b'); ok(s.wish.unlocked&&s.wish.shine&&!row(s,'wish').done,'the free wish shines',s.wish); const w=await call('b','/api/pool/wish',{pool:'gem',n:1,requestId:'w1577'}); const e=await st('b'); ok(w.data.ok!==false&&w.status===200&&w.data.free===true&&e.wish.used&&!e.wish.shine&&row(e,'wish').done&&e.left===s.left-1,'using it stops the shine and ticks Today',{w:w.data.error,e:e.wish}); }
  console.log('== 6b. Swarm Spire attempts in Today ==');
  { const INC=JSON.parse(src.match(/const D_TROOP_INC=(\[[^\]]*\])/)[1]);
    const px=L=>{ let c=0; for(let i=2;i<=L;i++) c+=INC[i-2]; return c; };
    await editDB(u=>{ u[P.b.id].led.px=px(39); }); ok(!row(await st('b'),'spire'),'level 39: no Spire row (the building opens at 40)');
    await editDB(u=>{ u[P.b.id].led.px=px(40); }); const s=await st('b'), A=async()=>(await call('b','/api/spire/attempts')).data; { const r=row(s,'spire'), g=await A(); ok(r&&r.left===3&&r.max===3&&!r.done&&r.go==='skyisland'&&g.left===r.left&&g.max===r.max,'level 40: 3/3, the same as GET /api/spire/attempts',{r,g}); }
    /* batch 2: the Wandering Merchant is listed from level 20 but never counted (Today has no way to him), so he is the one open row outside the count */
    const open=s.rows.filter(r=>!r.done), out=open.filter(r=>!r.go).map(r=>r.id).join(); ok(out==='merchant'&&s.left===open.length-1&&open.some(r=>r.id==='spire'),'the header count includes it',{left:s.left,open:open.map(r=>r.id)});
    for(let i=1;i<=3;i++){ const r=await call('b','/api/spire/run/start',{mode:i===2?'survive':'story',stage:1,requestId:'sp1577-'+i}); const e=await st('b'), w=row(e,'spire'), g=await A(); ok(r.data.ok&&w.left===3-i&&g.left===w.left&&w.done===(i===3)&&e.left===s.left-(i===3?1:0),'run '+i+' started: '+w.left+'/3'+(w.done?', done, one less in the header':''),{w,left:e.left,was:s.left}); }
    const no=await call('b','/api/spire/run/start',{mode:'story',stage:1,requestId:'sp1577-4'}); ok(no.data.ok===false&&row(await st('b'),'spire').left===0,'a 4th start is refused and the row stays at 0/3');
    await advance(24*H); ok(row(await st('b'),'spire').left===3,'the next game day it is 3/3 again'); }
  console.log('== 7. clock-change nights ==');
  for(const [name,at] of [['autumn, 25 h',Date.UTC(2026,9,31,16,0,0)],['spring, 23 h',Date.UTC(2027,2,13,17,0,0)]]){ await editDB(null,at); const s=await st('b'); await advance(s.resetMs-15000); const b=await st('b'); await advance(20000); const e=await st('b'); ok(b.day===s.day&&e.day>s.day,name+': the countdown ends exactly when the day changes',{ms:s.resetMs,from:s.day,before:b.day,after:e.day}); }
  console.log('test_daily_features_1577.js: PASS: '+pass+'  FAIL: 0');
}catch(e){ console.error('FAIL',e&&e.stack||e); console.error(log.slice(-1500)); console.log('test_daily_features_1577.js: PASS: '+pass+'  FAIL: 1'); process.exitCode=1; } finally{ await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} } })();
