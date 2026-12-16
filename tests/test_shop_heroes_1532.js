// v1532 (Phil 14 Dec 2026 ~07:45 ET): the Arena shop sells Grosk + Zahri fragments, the new Swarm Spire shop Meridian + Oakmir -
// "these 4 heroes need to be removed from diamonds wish and campaign sweeps".
//  1. The Diamond Pool never pays Grosk, Zahri, Meridian or Oakmir - not as a full hero, not as fragments, not from pity.
//  2. No campaign stage in Normal, Elite or Veteran names or pays one of them (fight, first clear or sweep). Oakmir was the only one a stage paid:
//     every stage that paid Oakmir now pays Mirelle (the other non-mythic 3-star Support healer, not a shop hero), and fights her where it fought him.
//  3. Fragments a player already owns of the 4 are kept.
// Asserts (non-zero exit). CONTROLS: the 832204b3b (v1530) tables and server lists DO hand out Oakmir / Meridian - the checks see it.
'use strict';
const assert=require('assert'), fs=require('fs'), os=require('os'), path=require('path'), net=require('net'), vm=require('vm'), cp=require('child_process');
const root=path.join(__dirname,'..'), BASE='832204b3b';
const SHOP=['grosk','zahri','meridian','oakmir'];
let pass=0; const ok=(c,m)=>{ assert(c,m); pass++; console.log('  ok   '+m); };
const FILES={normal:'campaign-encounters.json',elite:'elite-campaign-encounters.json',veteran:'veteran-campaign-encounters.json'};
const cur=f=>{ const t=JSON.parse(fs.readFileSync(path.join(root,'server',f),'utf8')); return require('./helpers/pre-talent-1440.js').preTalentNormal(t); }; /* v1542: Elite and Veteran follow the talent-era Normal tune (talentTune, pinned by test_talent_era_1216.js); read back under it */   // v1542: Normal carries the talent-era tune (pinned by test_talent_era_1216.js); these pins read the table under it
const old=f=>JSON.parse(cp.execSync('git show '+BASE+':server/'+f,{cwd:root,maxBuffer:64<<20}).toString());
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8'), html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
const oldSrv=cp.execSync('git show '+BASE+':server.js',{cwd:root,maxBuffer:64<<20}).toString();
const HB=require(path.join(root,'server','sim.js')).HERO_BASE;

console.log('== 1. the Diamond Pool lists (server) ==');
/* the server's pool code, run on its own: the lines from ARENA_ONLY_HEROES to POOL_GOLD_HEROES */
function poolsOf(src){ const a=src.indexOf('const ARENA_ONLY_HEROES='), b=src.indexOf('const POOL_GOLD_HEROES=',a); const e=src.indexOf('\n',b);
  const code=src.slice(a,e)+'\n;({P2:POOL_P2,P3:POOL_P3,GOLD:POOL_GOLD_HEROES});'; return vm.runInNewContext(code,{SIM:{HERO_BASE:HB}}); }
const NOW=poolsOf(srv), WAS=poolsOf(oldSrv);
ok(SHOP.every(k=>!NOW.P2.includes(k)&&!NOW.P3.includes(k)),'no shop hero in the Diamond 2-star / 3-star lists (P3 = '+NOW.P3.length+': '+NOW.P3.join(',')+')');
ok(WAS.P3.includes('meridian')&&WAS.P3.includes('oakmir'),'CONTROL: on '+BASE+' Meridian and Oakmir were in the Diamond 3-star list ('+WAS.P3.length+')');
ok(JSON.stringify(WAS.P3.filter(k=>!SHOP.includes(k)))===JSON.stringify(NOW.P3)&&JSON.stringify(WAS.P2)===JSON.stringify(NOW.P2),'only Meridian and Oakmir left the lists - every other hero stays (P2 '+NOW.P2.length+', P3 '+WAS.P3.length+' -> '+NOW.P3.length+')');
ok(SHOP.every(k=>!NOW.GOLD.includes(k))&&JSON.stringify(NOW.GOLD)===JSON.stringify(WAS.GOLD),'the Gold Pool is unchanged and never had them (1-star heroes only: '+NOW.GOLD.join(',')+')');
ok(/const SPIRE_SHOP_HEROES=\['meridian','oakmir'\];/.test(srv)&&/const ARENA_ONLY_HEROES=\['grosk','zahri'\];/.test(srv),'server names the two shop lists (Arena: Grosk, Zahri; Swarm Spire: Meridian, Oakmir)');
ok(/reason==='arena' && !ARENA_ONLY_HEROES\.includes/.test(srv)&&/groskfrag:\{cost:500,frag:'grosk'/.test(srv)&&/zahrifrag:\{cost:500,frag:'zahri'/.test(srv),'the Arena shop still sells only Grosk + Zahri fragments');

console.log('== 2. the client keeps the same pools ==');
const row=k=>{ const m=html.match(new RegExp('^\\s*'+k+':\\s*\\{name:[^\\n]*','m')); return m?m[0]:''; };
ok(/const SPIRE_SHOP_HEROES=\['meridian','oakmir'\];/.test(html),"client names the Swarm Spire shop heroes (= server SPIRE_SHOP_HEROES)");
ok(!/source:'/.test(row('meridian'))&&!/source:'/.test(row('oakmir')),'client: Meridian and Oakmir hero lines are untouched (no source field - Market and sign-in unchanged)');
ok(row('grosk').includes("source:'arena'")&&row('zahri').includes("source:'arena'"),"client: Grosk and Zahri stay source:'arena'");
ok(/function wishStarPool\(n\)\{ return HERO_KEYS\.filter\(k=>\{ const t=HERO_TYPES\[k\];\s*return t && t\.locked && !t\.myth && !t\.source && !SPIRE_SHOP_HEROES\.includes\(k\)/.test(html),'client wishStarPool leaves out the Arena heroes (source) and the Swarm Spire heroes');
{ const host=require(path.join(root,'server','sim-host.js')).load(path.join(root,'emberweave-heroes.html'));
  const cp2=JSON.parse(vm.runInContext('JSON.stringify([wishStarPool(2),wishStarPool(3)])',host.ctx)).flat();
  ok(cp2.length>20&&!SHOP.some(k=>cp2.includes(k)),'client wishStarPool(2)+(3) has '+cp2.length+' heroes and none of the 4'); }
{ const cs=(html.match(/const ELITE_SEQ_CLIENT=(\[[^\]]*\])/)||[])[1], ss=(srv.match(/const ELITE_SEQ_SRV=(\[[^\]]*\])/)||[])[1];
  ok(cs&&cs===ss&&!SHOP.some(k=>cs.includes('"'+k+'"'))&&cs.includes('"mirelle"'),'ELITE_SEQ_CLIENT = ELITE_SEQ_SRV, Mirelle in Oakmir\'s slot ('+ss+')'); }

console.log('== 3. no campaign stage names or pays a shop hero ==');
{ const a=srv.indexOf('const ELITE_SEQ_SRV='), fnA=srv.indexOf('function isEliteStageSrv('), fnB=srv.indexOf('function eliteHeroForSrv('), fnE=srv.indexOf('ELITE_SEQ_SRV.length]; }',fnB)+'ELITE_SEQ_SRV.length]; }'.length;
  const code=srv.slice(a,srv.indexOf('\n',a))+'\n'+srv.slice(fnA,srv.indexOf('\n',srv.indexOf('function isHeroRewardStageSrv(')))+'\n'+srv.slice(fnB,fnE)+'\n;eliteHeroForSrv;';
  const f=vm.runInNewContext(code,{campIsBoss:g=>g%10===0}); const seq=[]; for(let g=1;g<=160;g++){ const h=f(g); if(h) seq.push(h); }
  ok(seq.length===64&&!seq.some(h=>SHOP.includes(h)),'the server\'s node -> hero rule (eliteHeroForSrv, the sweep fallback) never gives a shop hero on any of the 160 nodes ('+seq.length+' hero stages)'); }
const T={}, O={}; for(const m in FILES){ T[m]=cur(FILES[m]); O[m]=old(FILES[m]); }
for(const m in FILES){
  const bad=T[m].filter(s=>SHOP.includes(s.rewardHero)||(s.companionSwap&&SHOP.includes(s.companionSwap.rewardHero))||s.waves.flat().some(u=>u.rewardHero&&SHOP.includes(u.key)));
  ok(bad.length===0,m+': no stage names a shop hero as its reward ('+T[m].filter(s=>s.rewardHero).length+' hero stages)');
  const oldBad=O[m].filter(s=>SHOP.includes(s.rewardHero));
  ok(oldBad.length>0&&oldBad.every(s=>s.rewardHero==='oakmir'),'CONTROL '+m+': on '+BASE+' '+oldBad.length+' stages paid Oakmir ('+oldBad.map(s=>s.id).join(' ')+')');
}
/* every changed stage: Oakmir -> Mirelle, in the reward field AND the fight; nothing else on any stage moved */
const swap=x=>JSON.stringify(x).replace(/"oakmir"/g,'"mirelle"');
for(const m in FILES){
  const changed=[], other=[];
  T[m].forEach((s,i)=>{ const o=O[m][i]; if(JSON.stringify(s)!==JSON.stringify(o)) changed.push(s.id); if(swap(o)!==JSON.stringify(s)) other.push(s.id); });
  const oak=O[m].filter(s=>s.rewardHero==='oakmir').map(s=>s.id);
  ok(other.length===0,m+': the only change on any stage is Oakmir -> Mirelle (same slot, level, multipliers, rank)'+(other.length?' - '+other.join(' '):''));
  ok(oak.every(id=>{ const s=T[m].find(x=>x.id===id); return s.rewardHero==='mirelle'&&s.waves[s.waves.length-1].some(u=>u.isHero&&u.rewardHero&&u.key==='mirelle'); }),
    m+': each of the '+oak.length+' old Oakmir stages now names Mirelle and fights her in its final wave');
  ok(!JSON.stringify(T[m]).includes('"oakmir"'),m+': no stage fights Oakmir any more (Veteran = Normal x2 keeps its copies equal)');
  console.log('     '+m+' changed: '+changed.join(' '));
}
{ const cnt=m=>{ const c={}; for(const s of T[m]) if(s.rewardHero) c[s.rewardHero]=(c[s.rewardHero]|0)+1; return c; };
  for(const m in FILES){ const c=cnt(m), o={}; for(const s of O[m]) if(s.rewardHero) o[s.rewardHero]=(o[s.rewardHero]|0)+1;
    ok((c.mirelle|0)===(o.oakmir|0)&&!c.oakmir&&Object.keys(o).filter(k=>k!=='oakmir').every(k=>c[k]===o[k]),m+': reward spread unchanged, Mirelle has Oakmir\'s '+(o.oakmir|0)+' stages ('+JSON.stringify(c)+')'); } }
ok(HB.mirelle&&HB.mirelle.stars===3&&HB.mirelle.role==='Support'&&HB.mirelle.healer===true&&HB.oakmir.role==='Support','Mirelle is a 3-star Support healer like Oakmir');
ok(!/myth:true/.test(row('mirelle'))&&!/source:'/.test(row('mirelle')),'Mirelle is not mythical and not a shop hero (earnable without paying)');

/* ---- difficulty: the swap keeps the stages about as hard (real engine, Affinities ON as live, the v1372 ruler-team method) ---- */
console.log('== 4. the swapped stages stay about as hard (real engine) ==');
{ const tmp=path.join(root,'.shop_heroes_1532_'+process.pid+'.html');
  fs.writeFileSync(tmp,html.replace(/const AFFINITIES_LIVE=(true|false);/,'const AFFINITIES_LIVE=true;'));
  let host; try{ host=require(path.join(root,'server','sim-host.js')).load(tmp); } finally{ try{ fs.unlinkSync(tmp); }catch(e){} }
  vm.runInContext('autoUlt=true;',host.ctx); const SB=host.sandbox;
  const TEAM=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','stage_curve_1372_team.json'),'utf8'));
  const SN={}; for(const k in TEAM.specs) SN[k]=JSON.stringify(host.snapFromSpecs([TEAM.specs[k]])[0]);
  const COMPS=[['vael','sylthaine','vireo','tick','fritz'],['askel','rivet','aureth','sloe','vael'],['gruel','yenna','dandra','carn','astra'],['brannus','orryn','nerisse','joss','umbris']].map(c=>c.filter(k=>SN[k]));
  const rate=(st,k)=>{ const waves=st.waves.map(w=>w.map(u=>Object.assign({},u,{hpMul:u.hpMul*k,dmgMul:u.dmgMul*k}))); let n=0,won=0;
    COMPS.forEach((c,ci)=>{ for(let s=0;s<5;s++){ n++; if(SB.simCampaignReplay(c.map(x=>JSON.parse(SN[x])),JSON.parse(JSON.stringify(waves)),(9001+s*7919+st.node*131+ci*17)>>>0,[],false)) won++; } }); return won/n; };
  const K50=st=>{ let lo=1e-4, hi=10; for(let i=0;i<14;i++){ const mid=Math.sqrt(lo*hi); if(rate(st,mid)>=0.5) lo=mid; else hi=mid; } return Math.sqrt(lo*hi); };
  for(const [m,id] of [['normal','3-3'],['normal','16-9'],['elite','16-10'],['veteran','16-10']]){
    const a=O[m].find(s=>s.id===id), b=T[m].find(s=>s.id===id), ka=K50(a), kb=K50(b), r=kb/ka;
    console.log('     '+m+' '+id+': K50 with Oakmir '+ka.toFixed(4)+', with Mirelle '+kb.toFixed(4)+' (Mirelle stage is x'+(1/r).toFixed(2)+' as hard)');
    /* measured 14 Dec (cluster, this ruler): Normal 3-3 x0.83, 16-9 x1.08, Elite 16-10 x0.81, Veteran 16-10 x0.71 - Mirelle is never a wall (never over x1.33),
       and never makes a stage a walkover (never under x0.67 - she is the same slot, level, multipliers and rank, only the hero differs) */
    ok(r>=0.75&&r<=1.5,m+' '+id+': with Mirelle the stage is no more than 1.33x harder and no less than 0.67x as hard as with Oakmir (x'+(1/r).toFixed(2)+')'); } }

/* ---- live server: wishes, pity, sweeps, owned fragments ---- */
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-shop1532-')), dbFile=path.join(dir,'db.json');
let port,base,child,token,id;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=cp.spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,RL_MUL:'1000',ADMIN_IDS:''},stdio:'ignore',windowsHide:true});
  for(const t0=Date.now();Date.now()-t0<60000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(100); } throw Error('no start'); }
async function stop(){ if(!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
let ip=0;
async function call(route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':token,'x-forwarded-for':'10.15.'+((ip>>8)&255)+'.'+(ip++&255)},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function editDB(fn){ await delay(400); await stop(); const db=disk(); fn(db.users[id]); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
const ledger=async()=>{ const l=(await call('/api/ledger')).data; return l.ledger||l; };
let rq=0; const R=()=>'s1532-'+(rq++)+'-'+Date.now();
const OWNED={grosk:11,zahri:12,meridian:37,oakmir:41};
(async()=>{ try{
  console.log('== 5. a real server: Diamond wishes ==');
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const g=await call('/api/guest',{deviceId:'shop1532-'+Date.now()}); token=g.data.token; id=g.data.profile.id; await call('/api/ledger');
  await editDB(u=>{ u.led.camp.cleared=5; u.led.gems=50000000; u.led.frags=Object.assign(u.led.frags||{},OWNED); });
  const seen={}, shopHits=[]; let rolls=0;
  const tally=rs=>{ for(const r of rs||[]){ rolls++; if(r.hero){ seen[r.hero]=(seen[r.hero]|0)+1; if(SHOP.includes(r.hero)) shopHits.push(r); } } };
  for(let i=0;i<200;i++){ const w=(await call('/api/pool/wish',{pool:'gem',n:10,requestId:R()})).data; assert(w.ok===true,'wish '+i+': '+JSON.stringify(w).slice(0,200)); tally(w.results); }
  const p3seen=NOW.P3.filter(k=>seen[k]).length;
  ok(rolls===2000&&shopHits.length===0,'2000 Diamond wishes: no Grosk, Zahri, Meridian or Oakmir - hero or fragments ('+Object.keys(seen).length+' different heroes paid, '+p3seen+'/'+NOW.P3.length+' of the 3-star list)');
  /* pity with EVERY other 2/3-star hero owned: the guaranteed hero must still not be a shop hero */
  await editDB(u=>{ u.led.unlocked=u.led.unlocked||{}; for(const k of NOW.P2.concat(NOW.P3)) u.led.unlocked[k]=true; u.led.pool.pity=39; });
  const pity=[]; for(let i=0;i<4;i++){ const w=(await call('/api/pool/wish',{pool:'gem',n:10,requestId:R()})).data; tally(w.results); for(const r of w.results||[]) if(r.pity) pity.push(r); if(i<3) await editDB(u=>{ u.led.pool.pity=39; }); }
  ok(pity.length===4&&pity.every(r=>!SHOP.includes(r.hero)),'pity with every other hero owned never falls to a shop hero ('+pity.map(r=>r.type+':'+r.hero).join(' ')+')');
  ok(shopHits.length===0,'still no shop hero after '+rolls+' Diamond rolls');

  console.log('== 6. a real server: every hero stage of every portal, swept ==');
  await editDB(u=>{ u.led.px=99000000; u.led.camp.cleared=160; u.led.stam={v:99999,t:Date.now()};
    const stars={}; for(let n=1;n<=160;n++) stars[n]=3; u.led.camp.stars=Object.assign({},stars); u.led.camp.runs={};
    u.led.portals={elite:{cleared:160,stars:Object.assign({},stars),att:null,runs:{}},veteran:{cleared:160,stars:Object.assign({},stars),att:null,runs:{}}}; });
  const paid={normal:{},elite:{},veteran:{}}, wrong=[], fails=[];
  for(const m of ['normal','elite','veteran']){
    const nodes=m==='normal'?T.normal.filter(s=>[3,6,9,0].includes(s.node%10)).map(s=>s.node):T[m].filter(s=>s.rewardHero).map(s=>s.node);
    for(const node of nodes){ const st=T[m].find(s=>s.node===node), w=(await call('/api/campaign/sweep',{mode:m,node,times:1,requestId:R()})).data;
      if(!w.ok){ fails.push(m+' '+st.id+': '+w.error); continue; }
      const hk=w.eliteFrag&&w.eliteFrag.heroKey; paid[m][hk]=(paid[m][hk]|0)+1;
      if(!hk||SHOP.includes(hk)||hk!==st.rewardHero) wrong.push(m+' '+st.id+' paid '+hk+' (stage names '+st.rewardHero+')'); } }
  ok(fails.length===0,'every hero stage sweeps ('+fails.slice(0,4).join('; ')+')');
  for(const m in paid) ok(Object.keys(paid[m]).length&&!SHOP.some(k=>paid[m][k]),m+': '+Object.values(paid[m]).reduce((a,b)=>a+b,0)+' sweeps, no shop hero paid ('+JSON.stringify(paid[m])+')');
  ok(wrong.length===0,'each sweep pays exactly the hero its stage names'+(wrong.length?' - '+wrong.slice(0,4).join('; '):''));
  for(const m in paid){ const oak=O[m].filter(s=>s.rewardHero==='oakmir').length; ok((paid[m].mirelle|0)===oak,m+': the '+oak+' old Oakmir stages pay Mirelle ('+(paid[m].mirelle|0)+')'); }

  console.log('== 7. owned fragments stay ==');
  const L=await ledger();
  ok(SHOP.every(k=>((L.frags||{})[k]|0)===OWNED[k]),'the fragments already owned of the 4 are untouched ('+SHOP.map(k=>k+' '+((L.frags||{})[k]|0)).join(', ')+')');
  await stop();
  console.log('test_shop_heroes_1532.js: '+pass+' checks passed');
  try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){}
  process.exit(0);
}catch(e){ console.error('FAIL',e&&e.message||e); await stop(); process.exit(1); } })();
