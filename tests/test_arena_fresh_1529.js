// v1529 ARENA SHOWS THE DEFENDER AS THEY ARE NOW (Phil 13 Dec: "Soul eater isn't updating. I know for a fact he's level 100. With way more
// than 33k power" / "This game isn't tracking power and level of people").
// Live S1, 13 Dec: SOUL EATER's Arena card read 33,178 - the browser's base-stat ESTIMATE of {key,level,rank} - while his five defense hero
// cards add up to 304,291 (skills, gear, glyphs, Academy, Temple, Journal are all missing from the estimate); the Arena podium on the same
// screen (ladder = real cards) showed the big number. And the board, once fetched, was never re-read until your own rank changed.
// Real server on a free port + temp DB. Control: AUD_SERVER=<pre-fix server copied into the repo root> must FAIL.
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),vm=require('vm'),Module=require('module'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), srvFile=process.env.AUD_SERVER||'server.js', dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-af1529-'));
const dbFile=path.join(dir,'db.json');
let port,base,child,pass=0,missed=[];
const ok=(c,m)=>{ if(process.env.AUD_SERVER&&!c){ missed.push(m); return; } assert(c,m); pass++; }, delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=spawn(process.execPath,[srvFile],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile},stdio:'ignore',windowsHide:true});
  for(const t0=Date.now();Date.now()-t0<60000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok)return; }catch(_){} await delay(100); } throw Error('no start'); }
async function stop(){ if(!child)return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function call(route,data,tok){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':tok},body:data?JSON.stringify(data):undefined}); let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8')), save=db=>fs.writeFileSync(dbFile,JSON.stringify(db));

/* the client-exact level tables, read from the server source (never retyped here) */
const srcLines=fs.readFileSync(path.join(root,'server.js'),'utf8').split(/\r?\n/), pick=p=>{ const l=srcLines.find(x=>x.startsWith(p)); if(!l) throw Error('anchor '+p); return l; };
const LV=new Function([pick('const D_MAX_LEVEL=100;'),pick('const D_TROOP_INC='),pick('const D_HERO_STEP='),pick('function d_runSum'),pick('function d_cum'),
  'const D_TROOP_CUM=d_cum(D_TROOP_INC), D_HERO_CUM=d_cum(D_HERO_STEP);','return {D_TROOP_CUM,D_HERO_CUM};'].join('\n'))();

/* the truth: the server's own hero-card numbers on the final world (in-process, no port, no timers) */
function cardTruth(file){
  process.env.DB_FILE=file; process.env.PORT='0'; process.env.DATABASE_URL=''; process.env.DB_STORE='';
  const http=require('http'), fakeHttp=Object.assign({},http,{createServer:()=>({listen(){},on(){},prependListener(){},close(){},address(){return{port:0};}})});
  const req=Module.createRequire(path.join(root,'server.js')), myReq=n=>n==='http'?fakeHttp:req(n), noop=()=>({unref(){},ref(){}});
  const src=fs.readFileSync(path.join(root,'server.js'),'utf8'), log=console.log, err=console.error; console.log=()=>{}; console.error=()=>{};
  try{ const wrap=vm.runInThisContext('(function(exports,require,module,__filename,__dirname,setInterval,setTimeout){'+src+
      '\n;return {getDB:()=>DB,cardPower,unitCardPower,SIM,ledHeroLevel};})',{filename:'server.js'});
    const m={exports:{}}; return wrap(m.exports,myReq,m,path.join(root,'server.js'),root,noop,noop); }
  finally{ console.log=log; console.error=err; } }

const KEYS=['vael','sylthaine','vireo','bloatus','fritz'];
function setDefender(db,bid,heroLv,skill){
  const b=db.users[bid]; assert(b&&b.led&&b.led.hero,'the defender has a ledger');
  b.led.px=LV.D_TROOP_CUM[90];
  for(const k of KEYS){ b.led.unlocked[k]=true; b.led.hero[k]=Object.assign({},b.led.hero[k]||{},{xp:LV.D_HERO_CUM[heroLv],stars:3}); b.led.skill=b.led.skill||{}; b.led.skill[k]=[skill,skill,skill,skill]; }
  b.arenaDef=KEYS.map(k=>({key:k})); }

(async()=>{ try{
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const tag=Date.now().toString(36);
  const A=(await call('/api/guest',{deviceId:'af1529a-'+tag})).data, B=(await call('/api/guest',{deviceId:'af1529b-'+tag})).data;
  assert(A.token&&B.token&&A.profile&&B.profile,'two accounts '+JSON.stringify([A.error,B.error]));
  await call('/api/ledger',null,A.token); await call('/api/ledger',null,B.token);   /* each account builds its ledger */
  const aid=A.profile.id, bid=B.profile.id;
  await delay(400); await stop();
  /* B: rank 1, five heroes at level 40 with trained skills (skills are on the card, never in the estimate); A: rank 2 */
  { const db=disk(); for(const u of Object.values(db.users)){ if(u.rank===1) u.rank=db.users[bid].rank; if(u.rank===2) u.rank=db.users[aid].rank; }
    db.users[bid].rank=1; db.users[aid].rank=2; setDefender(db,bid,40,10); save(db); }
  await start();
  let row=null, firstIds=[];
  for(let i=0;i<30&&!row;i++){ const r=await call('/api/arena/opponents',null,A.token); const o=r.data.opponents||[]; row=o.find(x=>x.id===bid)||null; if(row) firstIds=o.map(x=>x.id); }
  assert(row,'the rank-1 defender reaches the rank-2 board');
  ok(row.team.length===5&&row.team.every(h=>h.level===40),'card levels = the ledger (40): '+row.team.map(h=>h.level).join(','));
  ok(typeof row.power==='number'&&row.power>0,'the opponent row carries the server power (got '+row.power+')');
  const lad=(await call('/api/arena/ladder?offset=0&limit=20',null,A.token)).data.entries||[], ladB=lad.find(e=>e.rank===1);
  ok(ladB&&ladB.power===row.power,'the Arena podium/ladder and the opponent card show ONE number ('+(ladB&&ladB.power)+' vs '+row.power+')');

  /* B levels up to 55 while A keeps the same board: the re-read shows it, same people, no new pick */
  await delay(400); await stop();
  { const db=disk(); setDefender(db,bid,55,10); save(db); }
  await start();
  const notOffered=Object.values(disk().users).find(u=>u.id!==aid&&u.id!==bid&&!firstIds.includes(u.id)&&u.isNpc);
  const rr=await call('/api/arena/opponents?ids='+encodeURIComponent(bid)+','+encodeURIComponent(notOffered.id),null,A.token);
  ok(rr.status===200&&rr.data.same===true,'?ids= re-reads the same board');
  const fresh=(rr.data.opponents||[]).find(x=>x.id===bid);
  ok(fresh&&fresh.team.every(h=>h.level===55),'the re-read card shows the CURRENT level 55 (got '+(fresh&&fresh.team.map(h=>h.level).join(','))+')');
  ok(fresh&&fresh.power>row.power,'the re-read power grew with the levels ('+row.power+' -> '+(fresh&&fresh.power)+')');
  ok(!(rr.data.opponents||[]).some(x=>x.id===notOffered.id),'a player never offered to you is not handed out by the re-read');
  const offersBefore=(disk().users[aid]._arenaOffer||[]).length;

  await delay(400); await stop();
  ok(((disk().users[aid]._arenaOffer||[]).length)===offersBefore,'the re-read adds no new offer');
  /* RULE 26 ONE POWER: the row = the sum of the defender's own hero cards; the old browser estimate was far lower */
  const copy=path.join(dir,'truth.json'); fs.copyFileSync(dbFile,copy);
  const S=cardTruth(copy), u=S.getDB().users[bid];
  const cards=Math.round(KEYS.reduce((s,k)=>s+S.cardPower(u,k,true),0));
  const estimate=KEYS.reduce((s,k)=>{ const b=S.SIM.HERO_BASE[k]; return s+Math.round(S.unitCardPower(S.SIM.heroCombatStats(k,{level:55,stars:Math.max(b.stars||1,3),extra:{noMythEdge:true}}),k)); },0);
  ok(fresh&&fresh.power===cards,'the Arena power IS the hero cards: '+(fresh&&fresh.power)+' = '+cards);
  ok(cards>estimate,'the stale-card reproduction: the old browser estimate ('+estimate+') is below the cards ('+cards+')');

  /* the browser: uses the server number, re-reads a board older than 30 s without spending a refresh */
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  const grab=name=>{ const i=html.indexOf('function '+name+'('); if(i<0) return null; let d=0,j=html.indexOf('{',i); for(;j<html.length;j++){ if(html[j]==='{')d++; else if(html[j]==='}'){ d--; if(!d) break; } } return html.slice(i,j+1); };
  const fns=['_arenaTeamPow','_arenaOppPow','_arenaOppRow'].map(grab);
  ok(fns.every(Boolean),'the browser has the server-power row builder');
  if(fns.every(Boolean)){ const ctx={HERO_TYPES:{vael:{},sylthaine:{}},teamPower:t=>t.length*1000}; vm.createContext(ctx); vm.runInContext(fns.join('\n')+';this.R=_arenaOppRow;',ctx);
    const r1=ctx.R({id:'x',name:'n',rank:1,team:[{key:'vael',level:74,rank:5},{key:'sylthaine',level:74,rank:5}],power:304291});
    ok(r1.power===304291&&r1.team[0].level===74,'the card shows the server power, not the estimate');
    ok(ctx.R({id:'x',name:'n',rank:1,team:[{key:'vael',level:1}]}).power===1000,'an old server without power still gets the estimate'); }
  const ra=grab('renderArena')||'';
  ok(/arenaReread\(\)/.test(ra)&&/ARENA_REREAD_MS/.test(ra),'the Arena screen re-reads its board when it is older than ARENA_REREAD_MS');
  ok(/'\/api\/arena\/opponents\?ids='/.test(grab('arenaReread')||''),'the re-read asks for the SAME ids (no refresh spent)');

  if(process.env.AUD_SERVER){ assert(missed.length>0,'CONTROL: the old server should miss something'); console.log('CONTROL ok: old server misses '+missed.length+': '+missed[0]); }
  else console.log('test_arena_fresh_1529.js: '+pass+' checks passed, 0 failed (server '+srvFile+')');
} catch(e){ console.error('FAIL',e.message); process.exitCode=1; } finally{ await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} process.exit(process.exitCode||0); } })();
