// v1572 ECONOMY PANEL DAILY LIMITS (18 Dec 2026, Ember's STALE HELP TEXT 18DEC2026 item 1). The in-game Economy panel (openEconomy)
// prints /api/manifest dailyCaps as they come. The manifest held its own copies of the numbers and they went stale:
// guildContributions 20 (enforced 10 since v1508), cityAttacks 20 (base 15 = PATRON.attackBase), mining 60 (no daily mining limit
// since v1210). This test reads the number each ROUTE enforces straight from its enforcement line in server.js, then starts a real
// server and asserts every manifest dailyCaps value equals it - and that the manifest names no limit the server does not enforce.
'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os'),net=require('net'),cp=require('child_process');
const root=path.join(__dirname,'..');
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+(typeof x==='string'?x:JSON.stringify(x)).slice(0,400):'')); pass++; console.log('  ok   '+m); };
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8');
const DSHOP=require(path.join(root,'server/daily-shops.js'));

/* a number, or a constant name resolved to its `const NAME=N` definition (module level or route level) */
function resolve(tok,what){ tok=String(tok).trim();
  if(/^\d+$/.test(tok)) return +tok;
  if(tok==='PATRON.attackBase'){ const m=srv.match(/attackBase:(\d+)/); assert(m,'PATRON.attackBase not found'); return +m[1]; }
  if(tok==='DSHOP.SPIRE_DAY_CAP') return DSHOP.SPIRE_DAY_CAP;
  const m=srv.match(new RegExp('(?:const |, ?)'+tok+'=(\\d+)\\b')); assert(m,what+': no definition for '+tok); return +m[1]; }
function enforced(re,what){ const m=srv.match(re); assert(m,what+': enforcement line not found ('+re+')'); return resolve(m[1],what); }

console.log('== 1. the number each route enforces (read from the enforcement line) ==');
const ENF={
  // /api/guild/contribute: refused when today's count reaches the cap
  guildContributions: enforced(/if\(du\.guildContrib\.n>=([\w.]+)\) return \{ ok:false, capped:true/,'guild contribute'),
  // City attacks: attackCap = patronFreeAttacks + bought + Shrine; the base (EGP 0, nothing bought) is the first term
  cityAttacks: enforced(/function patronFreeAttacks\(led\)\{[^}]*return ([\w.]+)\+Math\.floor\(L\.egp\/3\)/,'city attack base'),
  // Vault: the free sweeps each new day
  vaultSweeps: enforced(/sw\.freeUsesRemaining=([\w.]+); sw\.totalSweepsToday=0;/,'vault free sweeps'),
  // Training provinces: plays left = cap - used
  trainingProvincePlays: enforced(/function provPlaysLeft\(u,pr\)\{ return isDev\(u\)\?[\w.]+:Math\.max\(0,([\w.]+)-\(pr\.used\|0\)\)/,'province plays'),
  // Guardian / boss stage runs: the start route refuses at the cap
  eliteBossStageRuns: enforced(/\(_r\['n'\+node\]\|0\)>=([\w.]+) && !isDev\(me\)\) return send\(res,400,\{error:'Daily limit reached/,'guardian/boss runs'),
  // Swarm Spire coins from runs: the room left today
  spireCoins: enforced(/const room=Math\.max\(0,Math\.min\(([\w.]+)-\(S\.day\.n\|0\)/,'spire coins'),
};
for(const [k,v] of Object.entries(ENF)) ok(Number.isInteger(v)&&v>0,'enforced '+k+' = '+v);
ok(ENF.guildContributions===10,'guild contributions are 10 a day (v1508, unchanged)',ENF.guildContributions);
ok(ENF.cityAttacks===15,'base city attacks are 15 a day (unchanged)',ENF.cityAttacks);
// the other guardian/boss checks agree with the start route (one cap, not several)
for(const re of [/const left=Math\.max\(0,([\w.]+)-used\);/, /if\(_rused>=([\w.]+)\) rewarded=false;/, /if\(_used<([\w.]+) \|\| \(capStage&&!first\)\)/, /runsLeft:campCapStageSrv\(mode,node\)\?Math\.max\(0,([\w.]+)-\(/])
  ok(enforced(re,'guardian/boss check')===ENF.eliteBossStageRuns,'guardian/boss check '+re.source.slice(0,30)+'... = '+ENF.eliteBossStageRuns);
// no daily mining limit (v1210 "Remove the cap"): the march grant has no per-day clamp
ok(!/A\.mineDay\[[^\]]+\]\|0\)\s*>=/.test(srv),'mining: no daily limit is enforced (the mine grant has no per-day clamp)');

console.log('== 2. the manifest a real server answers ==');
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-manifest-1572-')), file=path.join(dir,'db.json');
  fs.writeFileSync(file,JSON.stringify({users:{},byName:{},tokens:{},seeded:true,seedVersion:3,heroIdV:3,guilds:{},idem:{},feedback:[],reports:[],meta:{rollSecret:'manifest-1572'}}));
  const s=net.createServer(); await new Promise(r=>s.listen(0,'127.0.0.1',r)); const port=s.address().port; await new Promise(r=>s.close(r));
  let log=''; const child=cp.spawn(process.execPath,[path.join(root,'server.js')],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe'],
    env:{...process.env,DATABASE_URL:'',PORT:String(port),DB_FILE:file,NODE_ENV:'test',GAME_URL:'http://127.0.0.1:1'}});
  child.stdout.on('data',x=>log+=x); child.stderr.on('data',x=>log+=x);
  let m=null;
  try{
    for(let i=0;i<600&&!m;i++){ if(child.exitCode!==null) throw Error('server exited '+child.exitCode+'\n'+log.slice(-2000));
      try{ const r=await fetch('http://127.0.0.1:'+port+'/api/manifest'); if(r.ok) m=await r.json(); }catch(e){} if(!m) await new Promise(r=>setTimeout(r,100)); }
    ok(m&&m.dailyCaps&&typeof m.dailyCaps==='object','the server answers /api/manifest with dailyCaps');
    const caps=m.dailyCaps;
    const bad=Object.entries(ENF).filter(([k,v])=>caps[k]!==v).map(([k,v])=>k+' shows '+caps[k]+', enforced '+v)
      .concat(Object.keys(caps).filter(k=>!(k in ENF)).map(k=>k+' shows '+caps[k]+', not enforced at all'));
    for(const x of bad) console.log('  MISMATCH '+x);
    ok(bad.length===0,'every manifest dailyCaps value = the number the server enforces',bad);
    for(const [k,v] of Object.entries(ENF)) ok(caps[k]===v,'manifest dailyCaps.'+k+' = enforced '+v,caps[k]);
    ok(Object.keys(caps).every(k=>k in ENF),'the manifest names no daily limit the server does not enforce (no mining cap)',Object.keys(caps));
    const cr=(m.currencies||[]).find(c=>c.id==='cityResources'), hf=(m.currencies||[]).find(c=>c.id==='heroFragments');
    ok(cr&&!('perResourcePerDay' in (cr.caps||{}))&&!/capped/.test((cr.sources||[]).join(' ')),'City Resources: no daily mining cap advertised',cr);
    ok(hf&&hf.caps&&hf.caps.guardianPerStagePerDay===ENF.eliteBossStageRuns,'Hero Fragments: guardian runs a stage a day = enforced',hf&&hf.caps);
    // the panel shows what it is sent: it renders m.dailyCaps live (no client-side copy of the numbers)
    const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
    ok(html.includes("const caps=Object.entries(m.dailyCaps||{}).map(([k,v])=>"),'the Economy panel renders the manifest dailyCaps as sent');
  } finally { if(child.exitCode===null){ await new Promise(r=>{ child.once('exit',r); child.kill(); }); } try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(e){} }
  console.log('\nPASS test_manifest_caps_1572: '+pass+' checks');
})().catch(e=>{ console.error('FAIL test_manifest_caps_1572: '+(e&&e.message||e)); process.exit(1); });
