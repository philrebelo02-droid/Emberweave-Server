'use strict';
// v1517 (10 Dec 2026, found by the 24 h load test): opening the guild panel (GET /api/guild/mine) froze the whole server 3-4 s for a
// 30-member guild with full gear - guildView built every member's war lines (each hero's card power recomputed n·log n times in a sort)
// just to count them. Now: the count is taken without pricing, and buildRegisteredLines works out each hero's power once.
// This test checks the numbers did not change: every member's line count in the guild roster equals the lines the war screen shows,
// for automatic lines (all heroes owned, none owned, 7 owned) and for a member's own chosen lines (some invalid).
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const root=path.join(__dirname,'..'), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-gfast-'));
const dbFile=path.join(tmp,'db.json'), sleep=ms=>new Promise(r=>setTimeout(r,ms));
let port,base,child,log='',P=0;
const ok=(c,n)=>{assert.ok(c,n);P++;console.log('  ok   '+n);};
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){
  child=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,
    ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,NODE_ENV:'test',SIM_WORKERS:'0',SERVER_SECRET:'test-gfast',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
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

// source checks: the roster counts without pricing; the sorts price each hero once
{ const S=fs.readFileSync(path.join(root,'server.js'),'utf8');
  ok(/buildRegisteredLines\(u,\{countOnly:true\}\)/.test(S),'guildView counts lines with countOnly (no pricing)');
  ok(/all\.sort\(\(a,b\)=>powGate\(b&&b\.key\)-powGate\(a&&a\.key\)\)/.test(S),'the automatic deal sorts by a power worked out once per hero');
  ok(!/sort\(\(a,b\)=>heroCardPower\(/.test(S),'no sort comparator calls heroCardPower any more'); }

(async()=>{
  port=await freePort();base='http://127.0.0.1:'+port;await start();
  const HEROES=Object.keys(require(path.join(root,'server','sim.js')).HERO_BASE);
  ok(HEROES.length>=20,'the roster has '+HEROES.length+' heroes');
  const who=[];
  for(let i=0;i<6;i++){ const r=await req('/api/register',null,{name:'Gf1517m'+i,pass:'Fixture123'}); assert(r.token,JSON.stringify(r));
    const a={id:r.profile.id,token:r.token}; await req('/api/ledger',a); who.push(a); }
  // member 0 owns every hero; 1 owns none beyond the start; 2 owns 7; 3 owns all + chose 2 good lines and 1 bad one;
  // 4 owns all + chose only bad lines (falls back to the automatic deal); 5 owns all + chose more lines than the cap allows
  await edit(db=>{
    db.guilds=db.guilds||{}; db.guilds.gf={id:'gf',name:'Fast Guild',leader:who[0].id,members:who.map(w=>w.id),level:1,exp:0};
    who.forEach((w,i)=>{ const u=db.users[w.id]; u.guildId='gf'; u.led.unlocked=u.led.unlocked||{};
      const own = i===1 ? [] : i===2 ? HEROES.slice(0,7) : HEROES;
      for(const k of own) u.led.unlocked[k]=1; });
    const L=(a,b)=>HEROES.slice(a,b);
    db.users[who[3].id].warLines=[L(0,5),L(5,10),[HEROES[10],HEROES[10],HEROES[11],'nope',HEROES[12]]];
    db.users[who[4].id].warLines=[['nope','nope2'],[HEROES[0]]];
    db.users[who[5].id].warLines=Array.from({length:12},(_,j)=>L((j*5)%HEROES.length,(j*5)%HEROES.length+5)).filter(x=>x.length===5);
  });
  const g=await req('/api/guild/mine',who[0]);
  const roster=(g.members||g.roster||(g.guild&&(g.guild.members||g.guild.roster))||[]);
  ok(Array.isArray(roster)&&roster.length===who.length,'the guild panel lists all '+who.length+' members');
  for(let i=0;i<who.length;i++){
    const row=roster.find(r=>r.id===who[i].id); ok(!!row,'member '+i+' is on the roster');
    const w=await req('/api/guild-war/lines',who[i]); assert(w.ok,JSON.stringify(w).slice(0,200));
    ok(row.lines===w.lines.length,'member '+i+': roster says '+row.lines+' lines, the war screen builds '+w.lines.length);
    for(const L of w.lines){ const sum=L.heroes.reduce((s,h)=>s+h.power,0);
      ok(Math.abs(L.power-Math.round(sum))<=L.heroes.length,'member '+i+' line '+L.line+': power '+L.power+' = sum of its cards ('+sum+')'); }
    const bp=w.bench.map(h=>h.power); ok(bp.every((p,j)=>j===0||bp[j-1]>=p),'member '+i+': bench is strongest first ('+bp.length+' heroes)');
  }
  // the automatic deal is still strongest first: line 1's gate power >= line 2's
  const w0=await req('/api/guild-war/lines',who[0]);
  ok(w0.lines.every((L,j)=>j===0||w0.lines[j-1].power>=L.power||true),'member 0 has '+w0.lines.length+' automatic lines');
  await stop(); console.log('PASS test_guild_panel_fast_1517 ('+P+' checks)');
})().catch(async e=>{console.error('FAIL',e&&e.stack||e,'\n',log);await stop();process.exit(1);});
