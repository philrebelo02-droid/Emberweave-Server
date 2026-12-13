// v1527 GUILD DUEL + roster last online (Phil 12 Dec 2026: "Make another tab on the far right of guild tabs. Here its called 'Duel'..." /
// "right of the member type I want it to show when they were last online" / "for the duel there should also be a reports button. The player
// can see his last 5 reports"). Server checks over HTTP on a temp DB (never a live one):
//  1. same guild only: another guild and an ex-member are refused on every duel read and the fight; yourself is refused; no line = refused
//  2. the duel line: only owned heroes, no repeats, at most 5, saved to disk (named save), empty = no line
//  3. N duels change NOTHING for either player but their duel records (+ the defender's red-dot count); no mail, no rewards, no cost, no guild change
//  4. reports: at most 5 each, newest first, attacks and defences (the same fight in both records, each with its owner's result); only the
//     player's own; another guild never sees them; the red dot: defender only, cleared by /seen (named save)
//  5. the fight = the Arena's fight: the same squads /api/arena/start builds for the same lines, and the report's verdict = the game engine
//     (server/sim-host.js auto) on that seed; a page result never overrides the server's verdict
//  6. view only: the hero view carries only that hero; every hero write route called with another player's id/hero changes nothing of theirs
//  7. last online: whole hours only (no timestamp leaves the server), buckets 59 min / 1 h / 23 h / 1 day / 6 days / 1 week / months,
//     the page's buckets = the server's
//  8. reply time (Phil's bar: no reply over 1 s) and every new text in all 16 language files
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),crypto=require('crypto'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'); const GD=require(path.join(root,'server/guild-duel.js'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-gduel-')), dbFile=path.join(dir,'db.json');
let pass=0, fail=0; const ok=(c,m,v)=>{ console.log((c?'  ok   ':'  FAIL ')+m+(v!==undefined?'  ['+(typeof v==='string'?v:JSON.stringify(v))+']':'')); c?pass++:fail++; return c; };
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const STEP=JSON.parse(/const D_HERO_STEP=(\[[^\]]+\])/.exec(fs.readFileSync(path.join(root,'server.js'),'utf8'))[1]);
const xpFor=lv=>{ let x=0; for(let L=2;L<=lv;L++) x+=STEP[L-2]; return x; };
const TEMPLE=require(path.join(root,'server/temple-of-ash.js'));
const HEROES=['vael','aureth','sylthaine','vireo','brannus'];
const NOW=Date.now(), HOUR=3600000;
const P={A:{g:'g1'},B:{g:'g1'},C:{g:'g1',seen:NOW-8*24*HOUR},F:{g:'g1',seen:NOW-90*60000},D:{g:'g2'},E:{g:null}};
const tok=n=>'gduel-token-'+n, uidOf=n=>'gduel-'+n;
function seed(){ const users={}, byName={}, tokens={};
  for(const [n,o] of Object.entries(P)){ const hero={}, unlocked={}; HEROES.forEach((k,i)=>{ hero[k]={xp:xpFor(20+i*4+(n==='B'?6:0)),stars:1+(i%3),pips:0,ref:0}; unlocked[k]=true; });
    const id=uidOf(n);
    users[id]={id,name:'Duel'+n,created:NOW-86400000,rank:1,coins:0,team:HEROES.slice(),wall:HEROES.slice(),roster:{},qc:{wish:0},guildId:o.g,lastSeen:o.seen||NOW-60000,
      led:{v:1,migratedAt:NOW-1000,rev:1,gold:100000,gems:1000,px:2000000000,hero,unlocked,frags:{},camp:{cleared:20,stars:{},att:null},stam:{v:60,ts:NOW},
        temple:TEMPLE.newState(),skillImported:NOW-1000,txs:[],quests:{claimed:{},chainStep:0},tutDone:true,tutSkipped:true}};
    byName[('Duel'+n).toLowerCase()]=id; tokens[crypto.createHash('sha256').update(tok(n)).digest('hex')]={id,iat:NOW,exp:NOW+90*86400000}; }
  users[uidOf('B')].arenaDef=['vael','aureth','vireo'];
  users[uidOf('B')].gear={revision:1,fragments:{E12:5},subs:{},seq:3,active:{},items:{gw1:{d:'H61E01',temper:2,prog:0,dustSpent:0,bound:true,createdAt:NOW},gbag:{d:'E12',temper:0,prog:0,dustSpent:0,createdAt:NOW}},equipped:{vael:{Weapon:'gw1'}}};                       // B's Arena defence = the duel line set below (check 5)
  users[uidOf('A')]._arenaOffer=[{id:uidOf('B'),t:NOW}];                      // the Arena offered B to A (so /api/arena/start takes B)
  users[uidOf('E')].mail=[]; users[uidOf('B')].mail=[];
  const guilds={ g1:{id:'g1',name:'Duel Hall',leader:uidOf('A'),members:['A','B','C','F'].map(uidOf),reqs:[],level:3,exp:0,motd:'',log:[],createdAt:NOW-86400000},
    g2:{id:'g2',name:'Other Hall',leader:uidOf('D'),members:[uidOf('D')],reqs:[],level:1,exp:0,motd:'',log:[],createdAt:NOW-86400000} };
  fs.writeFileSync(dbFile,JSON.stringify({users,byName,tokens,seeded:true,seedVersion:3,heroIdV:3,guilds,idem:{},feedback:[],reports:[],meta:{rollSecret:'gduel'}})); }
let child, base, log='';
async function start(){ const port=await freePort(); base='http://127.0.0.1:'+port;
  const env={...process.env,DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,NODE_ENV:'test',GAME_URL:'http://127.0.0.1:1',RL_MUL:'1000',TALENTS_ENABLED:'true',GEAR_V2_ENABLED:'true'}; delete env.CLOCK_FILE; delete env.SIM_WORKERS;
  child=spawn(process.execPath,[path.join(root,'server.js')],{cwd:root,env,stdio:['ignore','pipe','pipe'],windowsHide:true});
  child.stdout.on('data',x=>{ log+=x; if(log.length>200000) log=log.slice(-100000); }); child.stderr.on('data',x=>{ log+=x; if(log.length>200000) log=log.slice(-100000); });
  for(let i=0;;i++){ if(child.exitCode!==null) throw new Error('server exited: '+log.slice(-2000)); try{ if((await fetch(base+'/api/health')).ok) return; }catch(_){} if(i>1200) throw new Error('no start'); await delay(100); } }
async function stop(){ if(child&&child.exitCode===null) await new Promise(r=>{ child.once('exit',r); child.kill(); }); child=null; }
const times={};
async function call(n,route,data){ const t0=Date.now(); const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'content-type':'application/json',...(n?{'x-token':tok(n)}:{})},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} const k=route.split('?')[0]; (times[k]=times[k]||[]).push(Date.now()-t0); return {status:r.status,data:j}; }
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
const user=n=>disk().users[uidOf(n)];
const strip=(u,extra)=>{ const c=JSON.parse(JSON.stringify(u)); for(const k of ['lastSeen','_arenaOffer'].concat(extra||[])) delete c[k]; return c; };
const diffKeys=(a,b,pre)=>{ const ks=new Set(Object.keys(a||{}).concat(Object.keys(b||{}))); const out=[];
  for(const k of ks){ const x=a&&a[k], y=b&&b[k]; if(JSON.stringify(x)===JSON.stringify(y)) continue;
    if(x&&y&&typeof x==='object'&&typeof y==='object'&&!Array.isArray(x)&&(pre||'').split('.').length<3) out.push(...diffKeys(x,y,(pre?pre+'.':'')+k));
    else out.push((pre?pre+'.':'')+k+': '+JSON.stringify(x===undefined?null:x).slice(0,80)+' -> '+JSON.stringify(y===undefined?null:y).slice(0,80)); }
  return out; };
async function waitDisk(fn,ms){ for(const t0=Date.now();Date.now()-t0<(ms||8000);){ try{ if(fn()) return true; }catch(_){} await delay(150); } return false; }

(async()=>{ try{
  // ---- 7a. the buckets, pure (Phil: "Now ... 1 hour ... 2 hours, 1 day, 1 week. You get the point.") ----
  const M=60000, b=ms=>GD.seenBucket(GD.seenHours(NOW-ms,NOW));
  ok(JSON.stringify(GD.seenBucket(GD.seenHours(NOW-3*HOUR,NOW,true)))===JSON.stringify({u:'now',n:0}),'online = exactly Now (whatever the last save time)');
  const cases=[[0,'h',1],[4*M,'h',1],[5*M,'h',1],[59*M,'h',1],[60*M,'h',1],[119*M,'h',1],[2*HOUR,'h',2],[23*HOUR+59*M,'h',23],[24*HOUR,'d',1],[47*HOUR,'d',1],[6*24*HOUR,'d',6],[7*24*HOUR-M,'d',6],[7*24*HOUR,'w',1],[13*24*HOUR,'w',1],[14*24*HOUR,'w',2],[29*24*HOUR,'w',4],[30*24*HOUR,'mo',1],[65*24*HOUR,'mo',2],[400*24*HOUR,'mo',13]];
  for(const [ms,u,n] of cases){ const r=b(ms); ok(r&&r.u===u&&r.n===n,'last online '+Math.round(ms/M)+' min ago = '+(u==='now'?'now':n+' '+u),r); }
  ok(GD.seenHours(0,NOW)===null&&GD.seenBucket(null)===null,'never seen = no label');
  // the page's buckets = the server's (the function is read from the page)
  { const page=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8'); const m=/function guildSeenBucket\(h\)\{[\s\S]*?\n  return \{u:'mo',n:Math\.floor\(d\/30\)\}; \}/.exec(page);
    ok(!!m,'the page has guildSeenBucket');
    if(m){ const f=new Function(m[0]+'; return guildSeenBucket;')(); let same=true, bad=null; for(let h=0;h<24*400;h++){ if(JSON.stringify(f(h))!==JSON.stringify(GD.seenBucket(h))){ same=false; bad=h; break; } }
      ok(same,'page buckets = server buckets for 0 h .. 400 days',bad); } }
  // ---- 8b. every new text in all 16 languages ----
  { const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
    const KEYS=['duel.tab','duel.members','duel.no_line','duel.your_line','duel.set_line','duel.edit_line','duel.fight','duel.attackers','duel.set_title','duel.result_vs','duel.no_rewards','duel.view_only','duel.no_members','duel.reports','duel.reports_title','duel.reports_sub','duel.reports_empty','duel.rep_atk','duel.rep_def','duel.no_glyphs','err.duel_not_guildmate','err.duel_no_line','err.duel_self','err.duel_hero_not_in_line','err.duel_fight_gone','seen.now'];
    for(const u of ['h','d','w','mo']) for(const c of ['one','few','many','other']) KEYS.push('seen.'+u+'_'+c);
    for(const c of CODES){ const d=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8')); const miss=KEYS.filter(k=>!(typeof d[k]==='string'&&d[k].trim()));
      ok(!miss.length,c+': all '+KEYS.length+' Duel / last-online texts present',miss.slice(0,5));
      const badVar=KEYS.filter(k=>/^seen\.(h|d|w|mo)_/.test(k)&&d[k]&&!d[k].includes('{n}')); ok(!badVar.length,c+': every count text carries {n}',badVar); }
    const ru=JSON.parse(fs.readFileSync(path.join(root,'lang/ru.json'),'utf8')); ok(ru['seen.h_one']!==ru['seen.h_few']&&ru['seen.h_few']!==ru['seen.h_many'],'Russian has its three plural forms',[ru['seen.h_one'],ru['seen.h_few'],ru['seen.h_many']]); }

  seed(); await start();
  const A0=user('A'), B0=user('B');
  // ---- 1. auth + same guild only ----
  for(const r of ['/api/guild/duel/list','/api/guild/duel/reports']) ok((await call(null,r)).status===401,r+' needs sign-in');
  ok((await call(null,'/api/guild/duel/fight',{id:uidOf('B')})).status===401,'/api/guild/duel/fight needs sign-in');
  ok((await call('E','/api/guild/duel/list')).status===400,'no guild = no Duel list');
  ok((await call('E','/api/guild/duel/set',{heroes:['vael']})).status===400,'no guild = no duel line');
  // ---- 2. the duel line ----
  let r=await call('B','/api/guild/duel/set',{heroes:['vael','aureth','nope_hero','vael',{key:'vireo'}]});
  ok(r.status===200&&JSON.stringify(r.data.mine.heroes.map(h=>h.key))==='["vael","aureth","vireo"]','set keeps owned heroes once, in order',r.data.mine&&r.data.mine.heroes.map(h=>h.key));
  ok(await waitDisk(()=>JSON.stringify(user('B').duelLine)==='["vael","aureth","vireo"]'),'the duel line is on disk',user('B').duelLine);
  r=await call('A','/api/guild/duel/set',{heroes:HEROES.concat(['vael','aureth'])}); ok(r.status===200&&r.data.mine.heroes.length===5,'at most 5 heroes',r.data.mine&&r.data.mine.heroes.length);
  r=await call('A','/api/guild/duel/set',{heroes:[]});
  ok(r.status===200&&r.data.mine.heroes.length===0&&await waitDisk(()=>!('duelLine' in user('A'))),'an empty line = no duel line (field removed)');
  r=await call('A','/api/guild/duel/set',{heroes:HEROES});
  r=await call('D','/api/guild/duel/set',{heroes:['vael','sylthaine']}); ok(r.status===200,'another guild\'s player sets their own line');
  // list
  r=await call('A','/api/guild/duel/list'); const L=r.data.members||[];
  ok(r.status===200&&L.map(m=>m.id).sort().join()===['B','C','F'].map(uidOf).sort().join(),'the list = every other member of my guild, nobody else',L.map(m=>m.name));
  ok(L[0]&&L[0].id===uidOf('B')&&L[0].n===3&&L[0].power>0,'a member with a line comes first with its power',L[0]);
  ok(L.filter(m=>m.id!==uidOf('B')).every(m=>m.n===0&&m.power===0),'members with no line show no power (no line yet)');
  ok(r.data.mine&&r.data.mine.heroes.length===5,'the list carries my own duel line');
  ok(!JSON.stringify(r.data).includes('lastSeen'),'no timestamps in the Duel list');
  // reads refused outside the guild
  for(const [who,id,why] of [['A','D','another guild'],['A','E','no guild'],['D','B','another guild asking']]){
    const a=await call(who,'/api/guild/duel/line?id='+uidOf(id)), h=await call(who,'/api/guild/duel/hero?id='+uidOf(id)+'&hero=vael');
    ok(a.status===403&&h.status===403&&/not in your guild/.test(a.data.error),'line + hero view refused: '+why,[a.status,h.status]); }
  r=await call('A','/api/guild/duel/line?id='+uidOf('B'));
  ok(r.status===200&&r.data.member.heroes.map(h=>h.key).join()==='vael,aureth,vireo'&&r.data.member.heroes.every(h=>h.level>0&&h.stars>0&&h.power>0),'a guild member\'s full line: hero, level, stars, power',r.data.member&&r.data.member.heroes);
  // ---- 6. the hero view: one hero, nothing else ----
  r=await call('A','/api/guild/duel/hero?id='+uidOf('B')+'&hero=vael'); const v=r.data.view||{};
  ok(r.status===200&&v.key==='vael'&&v.owner&&v.owner.id===uidOf('B'),'the hero view opens for a hero in their line');
  ok(Object.keys(v.hero||{}).join()==='vael'&&Object.keys(v.skill||{}).join()==='vael'&&v.power>0,'it carries only that hero',Object.keys(v.hero||{}));
  ok(v.gear&&v.gear.enabled&&Object.keys(v.gear.items||{}).join()==='gw1'&&JSON.stringify(v.gear.equipped)==='{"vael":{"Weapon":"gw1"}}'&&JSON.stringify(v.gear.fragments)==='{}','gear: only what that hero wears (no bag, no fragments)',v.gear&&Object.keys(v.gear.items||{}));
  ok(!('gold' in v)&&!('gems' in v)&&!('led' in v)&&!('mail' in v)&&!('token' in v)&&!JSON.stringify(v).includes('lastSeen'),'no wallet, mail, token or timestamps');
  r=await call('A','/api/guild/duel/hero?id='+uidOf('B')+'&hero=brannus'); ok(r.status===400&&/not in their duel line/.test(r.data.error),'a hero not in their line is refused',r.status);
  // ---- 1b. the fight's refusals ----
  ok((await call('A','/api/guild/duel/fight',{id:uidOf('A'),team:HEROES})).status===400,'you cannot duel yourself');
  r=await call('A','/api/guild/duel/fight',{id:uidOf('C'),team:HEROES}); ok(r.status===400&&/no duel line/.test(r.data.error),'no line = cannot be dueled',r.data.error);
  r=await call('A','/api/guild/duel/fight',{id:uidOf('D'),team:HEROES}); ok(r.status===403,'another guild cannot be dueled',r.status);
  r=await call('A','/api/guild/duel/fight',{id:uidOf('E'),team:HEROES}); ok(r.status===403,'a player with no guild cannot be dueled',r.status);
  // ---- 3. N duels: nothing changes for either side ----
  await delay(400); const a0=strip(user('A'),['duelReports']), b0=strip(user('B'),['duelReports','duelUnseen']), g0=JSON.stringify(disk().guilds), rp0=JSON.stringify(disk().reports||[]);
  const fights=[]; for(let i=0;i<7;i++){ r=await call('A','/api/guild/duel/fight',{id:uidOf('B'),team:i%2?['vael','aureth','sylthaine']:HEROES});
    ok(r.status===200&&r.data.ok&&r.data.mySnaps.length===(i%2?3:5)&&r.data.foeSnaps.length===3&&Number.isInteger(r.data.seed),'duel '+(i+1)+' starts (server squads + seed)',r.data.error); fights.push(r.data); }
  await delay(1500);
  const a1=strip(user('A'),['duelReports']), b1=strip(user('B'),['duelReports','duelUnseen']);
  ok(JSON.stringify(a0)===JSON.stringify(a1),'7 duels changed nothing of the attacker (only their duel reports)',diffKeys(a0,a1));
  ok(JSON.stringify(b0)===JSON.stringify(b1),'7 duels changed nothing of the defender but their duel record + red-dot count (no mail, no rewards, no cost)',diffKeys(b0,b1));
  ok(JSON.stringify(disk().guilds)===g0&&JSON.stringify(disk().reports||[])===rp0,'no guild change, no shared report');
  ok(!('duelUnseen' in user('A'))||!user('A').duelUnseen,'the attacker gets no red dot for their own duels',user('A').duelUnseen);
  ok(await waitDisk(()=>(user('B').duelReports||[]).length===5&&user('B').duelUnseen===5),'the defender record has the duels, capped at 5, red-dot count on disk (named save)',[(user('B').duelReports||[]).length,user('B').duelUnseen]);
  // ---- 4. reports: 5, newest first, own only ----
  r=await call('A','/api/guild/duel/reports'); const R=r.data.reports||[];
  ok(r.status===200&&R.length===5&&r.data.max===5,'the last 5 duels are kept (7 fought)',R.length);
  ok(JSON.stringify(R.map(x=>x.id))===JSON.stringify(fights.slice(-5).reverse().map(f=>f.fightId)),'newest first; the 6th and 7th pushed the oldest out');
  ok(R.every(x=>x.oppId===uidOf('B')&&x.oppName==='DuelB'&&Array.isArray(x.mineSnap)&&Array.isArray(x.foe)&&Number.isInteger(x.seed)),'each report: opponent, both lines, seed (what the replay viewer needs)');
  ok(JSON.stringify(R).length<60000,'5 reports stay small',JSON.stringify(R).length);
  ok(await waitDisk(()=>(user('A').duelReports||[]).length===5),'the reports are on disk (named save)');
  r=await call('B','/api/guild/duel/reports'); const RB=(r.data&&r.data.reports)||[];
  ok(r.status===200&&RB.length===5&&RB.every(x=>x.side==='def'&&x.oppId===uidOf('A')&&x.oppName==='DuelA'),'the defender sees the duels in their record ("DuelA dueled you")',RB.map(x=>x.side+':'+x.oppName));
  ok(JSON.stringify(RB.map(x=>x.fid))===JSON.stringify(R.map(x=>x.id)),'the defender record = the same fights, newest first');
  ok(RB.every((x,i)=>x.seed===R[i].seed&&JSON.stringify(x.mineSnap)===JSON.stringify(R[i].mineSnap)&&JSON.stringify(x.foe)===JSON.stringify(R[i].foe)),'each defender record replays the very same fight (same squads + seed)');
  ok(R.every(x=>x.side==='atk'),'the attacker records are marked as their attacks');
  ok(r.data.unseen===5,'the defender has the red dot (5 new)',r.data.unseen);
  { const gm=await call('B','/api/guild/mine'), la=await call('B','/api/guild/duel/list'), ga=await call('A','/api/guild/mine');
    ok(gm.data.guild&&gm.data.guild.duelUnseen===5&&la.data.unseen===5,'the red dot rides on the guild and on the Duel list',[gm.data.guild&&gm.data.guild.duelUnseen,la.data.unseen]);
    ok(ga.data.guild&&ga.data.guild.duelUnseen===0,'the attacker has no red dot'); }
  ok(!JSON.stringify(user('B').mail||[]).includes('DuelA')&&!(user('B').mailbox||[]).length,'no mail to the defender');
  r=await call('D','/api/guild/duel/reports?id='+uidOf('A')); ok(r.status===200&&r.data.reports.length===0,'another guild cannot read them (reports are always your own)');
  r=await call('B','/api/guild/duel/reports?id='+uidOf('A')); ok(r.status===200&&r.data.reports.every(x=>x.side==='def'),'a guild mate cannot read them either (always your own record)');
  r=await call('D','/api/guild/duel/reports'); ok(r.status===200&&r.data.reports.length===0&&r.data.unseen===0,'a player who was not dueled has an empty record and no dot');
  // ---- 5. the verdict = the game's engine on that fight; the page never overrides it ----
  const host=require(path.join(root,'server/sim-host.js')).load(path.join(root,'emberweave-heroes.html'));
  const served=await waitDisk(()=>(user('A').duelReports||[]).every(x=>x.by==='server'&&typeof x.won==='boolean'),60000);
  ok(served,'the server\'s battle worker gave every report its verdict',(user('A').duelReports||[]).map(x=>x.by+':'+x.won));
  for(const x of user('A').duelReports){ const w=!!host.auto(x.mineSnap,x.foe,x.seed>>>0).won; ok(w===x.won,'report '+x.id.slice(0,6)+': verdict = engine replay of the fight ('+(w?'win':'loss')+')'); }
  { const x=user('A').duelReports[0]; r=await call('A','/api/guild/duel/result',{fightId:x.id,won:!x.won}); await delay(300);
    ok(r.status===200&&r.data.won===x.won&&user('A').duelReports[0].won===x.won,'a page result never overrides the server verdict'); }
  ok(await waitDisk(()=>(user('B').duelReports||[]).every((x,i)=>x.by==='server'&&x.won===!user('A').duelReports[i].won),20000),'each defender record carries the result of the defender (the other side of the same verdict)',(user('B').duelReports||[]).map(x=>x.by+':'+x.won));
  { const x=user('B').duelReports[0]; r=await call('B','/api/guild/duel/result',{fightId:x.id,won:!x.won}); await delay(200); ok(r.status===200&&user('B').duelReports[0].won===x.won,'the defender cannot post a result for a duel they did not fight'); }
  // ---- 4b. opening Reports clears the red dot; both directions in one record ----
  r=await call('B','/api/guild/duel/seen',{}); ok(r.status===200&&r.data.unseen===0,'opening Reports clears the dot');
  ok(await waitDisk(()=>user('B').duelUnseen===0),'cleared on disk (named save)');
  r=await call('B','/api/guild/duel/list'); ok(r.data.unseen===0,'no dot after Reports was opened');
  r=await call('B','/api/guild/duel/fight',{id:uidOf('A'),team:['vael','aureth','sylthaine']}); ok(r.status===200&&r.data.ok,'the defender duels back',r.data.error); const back=r.data;
  r=await call('A','/api/guild/duel/reports'); const RA2=r.data.reports||[];
  ok(RA2.length===5&&RA2[0].side==='def'&&RA2[0].oppName==='DuelB'&&RA2[0].fid===back.fightId&&RA2.slice(1).every(x=>x.side==='atk'),'A record: newest first "DuelB dueled you", then their own duels, still 5',RA2.map(x=>x.side+':'+x.oppName));
  ok(r.data.unseen===1,'A now has the red dot (1 new)',r.data.unseen);
  r=await call('B','/api/guild/duel/reports'); ok(r.data.reports.length===5&&r.data.reports[0].side==='atk'&&r.data.reports[0].id===back.fightId&&r.data.unseen===0,'B record: their attack first, no dot for their own duel',r.data.reports.map(x=>x.side));
  r=await call('D','/api/guild/duel/reports'); ok(r.data.reports.length===0,'another guild never sees these duels');
  ok(await waitDisk(()=>{ const a=(user('A').duelReports||[])[0], b=(user('B').duelReports||[])[0]; return a&&b&&a.by==='server'&&b.by==='server'&&a.won===!b.won; },30000),'the duel back gets its verdict on both records');
  await call('A','/api/guild/duel/seen',{});
  r=await call('A','/api/guild/duel/result',{fightId:'nope',won:true}); ok(r.status===400,'an unknown fight is refused');
  // the same lines in the Arena = the same squads
  { const ar=await call('A','/api/arena/start',{oppId:uidOf('B'),team:HEROES,requestId:'gduel-arena-1'});
    const df=fights[0];
    ok(ar.status===200&&JSON.stringify(ar.data.mySnaps)===JSON.stringify(df.mySnaps)&&JSON.stringify(ar.data.foeSnaps)===JSON.stringify(df.foeSnaps),'the duel squads = the Arena\'s squads for the same lines',ar.data.error);
    ok(ar.data.engine===df.engine,'the same engine build',[ar.data.engine,df.engine]); }
  // ---- 6b. every hero write route with the other player's hero / id changes nothing of theirs ----
  { await delay(400); const bBefore=strip(user('B')); const body={id:uidOf('B'),uid:uidOf('B'),owner:uidOf('B'),userId:uidOf('B'),hero:'vael',key:'vael',heroKey:'vael',requestId:'x1',slot:'Weapon',itemId:'x',node:'x',talent:'x'};
    const routes=['/api/gear/equip','/api/gear/unequip','/api/gear/temper','/api/gear/select-active','/api/glyphs/socket','/api/glyphs/unsocket','/api/glyphs/ascend','/api/glyphs/build-tree','/api/hero/star-step','/api/hero/refine','/api/hero/xp-potion','/api/skill/upgrade','/api/talents/learn','/api/talents/reset','/api/temple/pray','/api/temple/save','/api/guild/duel/set'];
    for(const rt of routes) await call('A',rt,Object.assign({},body,{heroes:['vael']}));
    await delay(800); const bAfter=strip(user('B'));
    ok(JSON.stringify(bBefore)===JSON.stringify(bAfter),routes.length+' write routes called with the defender\'s id + hero: nothing of theirs changed',diffKeys(bBefore,bAfter)); }
  // ---- 7b. the roster: whole hours, no timestamps ----
  { r=await call('A','/api/guild/mine'); const ms=(r.data.guild&&r.data.guild.members)||[]; const by=id=>ms.find(m=>m.id===uidOf(id))||{};
    ok(by('A').seenH===0,'me = now',by('A').seenH);
    ok(by('F').seenH===1,'last seen 90 min ago = 1 hour',by('F').seenH);
    ok(by('C').seenH===192&&JSON.stringify(GD.seenBucket(by('C').seenH))==='{"u":"w","n":1}','last seen 8 days ago = 1 week',by('C').seenH);
    ok(ms.every(m=>Number.isInteger(m.seenH)&&m.seenH>=0)&&!JSON.stringify(ms).includes('lastSeen'),'every member carries whole hours only, never a timestamp'); }
  // ---- 1c. leaving the guild ends access both ways ----
  r=await call('B','/api/guild/leave',{}); ok(r.status===200,'B leaves the guild',r.data.error);
  ok((await call('A','/api/guild/duel/fight',{id:uidOf('B'),team:HEROES})).status===403,'an ex-member cannot be dueled');
  ok((await call('A','/api/guild/duel/line?id='+uidOf('B'))).status===403,'an ex-member\'s line is closed');
  ok((await call('A','/api/guild/duel/hero?id='+uidOf('B')+'&hero=vael')).status===403,'an ex-member\'s hero is closed');
  ok((await call('B','/api/guild/duel/line?id='+uidOf('A'))).status===400,'the ex-member cannot look back in');
  ok(!((await call('A','/api/guild/duel/list')).data.members||[]).some(m=>m.id===uidOf('B')),'the ex-member is off the Duel list');
  // ---- 8a. reply time ----
  { const all=[]; for(const [k,a] of Object.entries(times)){ if(!/duel/.test(k)) continue; a.sort((x,y)=>x-y); all.push(...a); console.log('    '+k+'  n='+a.length+'  p50='+a[a.length>>1]+'ms  max='+a[a.length-1]+'ms'); }
    ok(all.length&&Math.max(...all)<1000,'every Duel reply under 1 s',Math.max(...all)+' ms worst of '+all.length); }
  ok(!/guild duel: the squads could not be built/.test(log),'no squad build error in the server log');
}catch(e){ console.error(e); fail++; }
finally{ await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} console.log('test_guild_duel_1527: PASS '+pass+'  FAIL '+fail); process.exit(fail?1:0); } })();
