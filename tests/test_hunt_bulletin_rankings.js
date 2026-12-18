// v1376 (Phil 12 Nov: "Bulletin is good"; "Players or 'guilds' for skyfall or guild raid"; "The rankings should show top 25, then show a back
// or Beck button on the bottom to open next 25 going until 100 max"). GET /api/rankings?board=<id>: every board answers its top 100, sorted,
// from the server's own records, with the caller's own place; guild boards list guilds; bots / banned / deleting accounts are left out
// (Arena keeps its bot ladder); Emberdraft (no lasting record) answers its reason; a board is built in under a second with thousands of accounts.
// Real server on a free port + temp DB (accounts registered, then their records written into the DB file).
// CONTROL: AUD_SERVER=<decbb933 server.js copied into the repo root> must FAIL (the route is missing).
const fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), srvFile=process.env.AUD_SERVER||'server.js', dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-bb1376-'));
const dbFile=path.join(dir,'db.json'), delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
let port,base,child,checks=0,fails=0; const ok=(c,m)=>{ checks++; if(c) console.log('  ok   '+m); else { fails++; console.log('  FAIL '+m); } };
async function start(){ child=spawn(process.execPath,[srvFile],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,REG_PER_MIN:'500',REG_ACCOUNTS_PER_IP:'500'},stdio:'ignore',windowsHide:true});
  for(const t0=Date.now();Date.now()-t0<90000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok)return; }catch(_){} await delay(100); } throw Error('no start'); }
async function stop(){ if(!child)return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function call(route,tok){ const r=await fetch(base+route,{headers:{'x-token':tok||''}}); let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const sortedDesc=(rows,f)=>rows.every((r,i)=>i===0||f(rows[i-1])>=f(r));
(async()=>{ try{
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const tag=Date.now().toString(36).slice(-4), names=['Ash','Birch','Cedar','Dune','Elm','Fern','Gale','Hollow'].map(n=>n+tag), tok={};
  for(const n of names){ const r=await fetch(base+'/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:n,pass:'password1'})}).then(r=>r.json()); tok[n]=r.token; }
  for(const n of names) await call('/api/ledger',tok[n]);   // builds each ledger
  await delay(600); await stop();
  const db=JSON.parse(fs.readFileSync(dbFile,'utf8')), byName={}; for(const u of Object.values(db.users)) if(names.includes(u.name)) byName[u.name]=u;
  ok(names.every(n=>byName[n]&&byName[n].led&&byName[n].led.migratedAt),'8 accounts registered, each with a ledger');
  const [A,B,C,D,E,F,G,H]=names.map(n=>byName[n]);
  // Campaign: A 45, B 30, C 12, D 0 (unranked); E banned at 99, F pending deletion at 98, an NPC with a ledger at 97
  A.led.camp.cleared=45; B.led.camp.cleared=30; C.led.camp.cleared=12; D.led.camp.cleared=0; E.led.camp.cleared=99; F.led.camp.cleared=98;
  A.led.portals={elite:{cleared:20},veteran:{cleared:10}};
  E.bannedUntil=Date.now()+86400000*30; F.delReq={wipeAt:Date.now()+86400000*5,at:Date.now()};
  const npc=JSON.parse(JSON.stringify(G)); npc.id='bot_bb_npc'; npc.name='BotLedger'+tag; npc.isNpc=true; npc.led.camp.cleared=97; npc.led.spire={first:{10:1}}; db.users[npc.id]=npc;
  // Vault: B 60 (complete=no), A 20, C 100 complete
  db.dungeonProgress=db.dungeonProgress||{}; db.dungeonProgress[B.id]={highestClearedFloor:60,vaultStatus:'active'}; db.dungeonProgress[A.id]={highestClearedFloor:20,vaultStatus:'active'}; db.dungeonProgress[C.id]={highestClearedFloor:100,vaultStatus:'complete'}; db.dungeonProgress[E.id]={highestClearedFloor:100,vaultStatus:'complete'};
  // Spire (v1555: the Swarm Spire Story stage, led.spire.first): C stage 9, A stage 3; A's old tower floor 99 must not count
  C.led.spire={first:{1:1,2:1,9:1}}; A.led.spire={first:{1:1,3:1}}; A.led.tower={floor:99,trib:'',mig:0,srv:0};
  // Bonus stages: B 3 distinct, A 1
  B.led.bonus={done:{'1-3':{stars:3,at:1},'2-3':{stars:1,at:1},'3-3':{stars:2,at:1}},ts:0,att:null}; A.led.bonus={done:{'1-3':{stars:1,at:1}},ts:0,att:null};
  // Journal (v1556: achievements, credited by the boot backfill from what the server already keeps): H = Island Mastered + Spire Climber +
  // Drafted Victor + Twice Crowned (4: two unflagged 1st places a day apart in the ledger log); A = Normal 45 -> First Ember only (1); C = Normal 12 + Vault complete (2)
  for(const u of [A,B,C,D,E,F,G,H]) delete u.led.ach;   // v1564: a ledger made since v1556 is born seeded (led.ach.seededAt) - these stand for pre-v1556 accounts, so the boot backfill credits them
  const keys=Object.keys(H.led.unlocked).filter(k=>H.led.unlocked[k]);
  for(const k of keys){ H.led.hero[k].stars=5; H.led.hero[k].xp=5000000; } H.led.px=60000000;
  H.led.prov={gold:{stage:12},rune:{stage:12}}; H.led.spire={first:{5:1}}; const _t1=Date.now()-3*86400000;
  H.led.txs=(H.led.txs||[]).concat([{id:'ed1',t:_t1,src:'emberdraft:place1',d:{stamina:20}},{id:'ed2',t:_t1+86400000,src:'emberdraft:place1',d:{stamina:20}}]);
  // Guilds: Iron (A,B; level 3), Oak (C; level 5), Ember (D,G; level 1); raid + Skyfall records
  const now=Date.now(), gmk=(id,name,level,members,raid)=>({id,name,level,exp:0,members:members.map(u=>u.id),leader:members[0].id,officers:[],reqs:[],log:[],created:now,raid});
  db.guilds=db.guilds||{};
  db.guilds.gIron=gmk('gIron','Iron'+tag,3,[A,B],{level:4,max:1,hp:1,kills:3,contrib:{[A.id]:500},used:{},day:''});
  db.guilds.gOak=gmk('gOak','Oak'+tag,5,[C],{level:2,max:1,hp:1,kills:1,contrib:{[C.id]:90000},used:{},day:''});
  db.guilds.gEmb=gmk('gEmb','Ember'+tag,1,[D,G],null);
  db.guilds.gEmpty={id:'gEmpty',name:'Empty'+tag,level:7,members:[],leader:null,reqs:[],log:[]};
  A.guildId='gIron'; B.guildId='gIron'; C.guildId='gOak'; D.guildId='gEmb'; G.guildId='gEmb';
  db.tournaments=db.tournaments||{}; db.tournaments.history=db.tournaments.history||{};
  const who=g=>({guildId:g,name:g,seed:1,banner:null});
  db.tournaments.history['2026-W40']={weekKey:'2026-W40',id:'gw_x',endedAt:now,championGuildId:'gEmb',champion:who('gEmb'),entrants:[],
    rounds:[{name:'SF',matches:[{a:who('gEmb'),b:who('gOak'),winnerGuildId:'gEmb',towers:{a:5,b:2}},{a:who('gIron'),b:who('gGone'),winnerGuildId:'gIron',towers:{a:3,b:1}}]},
            {name:'F',matches:[{a:who('gEmb'),b:who('gIron'),winnerGuildId:'gEmb',towers:{a:4,b:4}}]}]};
  // 3,000 extra players (load + paging to 100): campaign 1..25, ledgers cloned from D
  const N=3000; for(let i=0;i<N;i++){ const u=JSON.parse(JSON.stringify(D)); u.id='bbfake'+i; u.name='Fake'+String(i).padStart(4,'0'); u.guildId=null; delete u.login; delete u.hash; delete u.salt; delete u.email; u.gid=undefined;
    u.led.camp.cleared=1+(i%25); u.led.spire={first:{[1+(i%7)]:1}}; db.users[u.id]=u; }
  fs.writeFileSync(dbFile,JSON.stringify(db)); await start();
  const get=async(board,who)=>(await call('/api/rankings?board='+board,tok[who||names[0]]));
  // --- every board answers
  const boards=['campaign','vault','arena','emberdraft','guildraid','skyfall','spire','bonus','power','guilds','journal'];
  const res={}; for(const b of boards){ res[b]=await get(b); ok(res[b].status===200&&res[b].data.ok&&Array.isArray(res[b].data.rows),b+': answers 200 with rows ('+((res[b].data.rows||[]).length)+')'); }
  ok((await call('/api/rankings?board=campaign','')).status===401,'needs sign-in');
  ok((await get('nonsense')).status===400,'an unknown board is refused');
  // --- campaign: sorted, top order, bots / banned / deleting absent, paging covers 100
  let rows=res.campaign.data.rows||[];
  ok(rows.length===100,'campaign: 100 rows for four pages of 25 (got '+rows.length+')');
  ok(rows[0]&&rows[0].name===A.name&&rows[1].name===B.name,'campaign: '+A.name+' (45) first, '+B.name+' (30) second (got '+(rows[0]&&rows[0].name)+')');
  ok(rows.map(r=>r.rank).join()===rows.map((_,i)=>i+1).join(),'campaign: ranks run 1..100');
  ok(sortedDesc(rows,r=>r.value),'campaign: sorted by stage, highest first');
  ok(!rows.some(r=>r.name===E.name||r.name===F.name||r.name===npc.name),'campaign: banned, deleting and NPC accounts are absent');
  ok(!rows.some(r=>/^bot_|isNpc/.test(r.name))&&!rows.some(r=>r.npc),'campaign: no bot rows');
  ok(res.campaign.data.me&&res.campaign.data.me.rank===1&&res.campaign.data.me.value===45,'campaign: my rank pinned (#1, 45)');
  const meB=(await get('campaign',names[1])).data.me; ok(meB&&meB.value===30&&meB.rank===2,'campaign: B is #2 with 30 (got '+JSON.stringify(meB)+')');
  const meD=(await get('campaign',names[3])).data.me; ok(meD===null,'campaign: a player with no stage cleared is not on the board (me null)');
  const meC=(await get('campaign',names[2])).data.me; ok(meC&&meC.rank>100,'campaign: C (12) ranks outside the top 100 (#'+(meC&&meC.rank)+')');
  // --- vault
  rows=res.vault.data.rows; ok(rows.map(r=>r.name).join()===[C.name,B.name,A.name].join(),'vault: C (100 complete), B (60), A (20); banned E absent');
  ok(res.vault.data.me&&res.vault.data.me.rank===3&&res.vault.data.me.value===20,'vault: my rank #3');
  // --- spire: Story stage, NPC on stage 10 absent
  rows=res.spire.data.rows; ok(rows[0]&&rows[0].name===C.name&&rows[0].value===9,'spire: C first on Story stage 9 (NPC on stage 10 absent; tower floor 99 of A ignored)'); ok(sortedDesc(rows,r=>r.value)&&rows.length===100,'spire: sorted, 100 rows');
  // --- bonus
  rows=res.bonus.data.rows; ok(rows.map(r=>r.name+':'+r.value).join()===[B.name+':3',A.name+':1'].join(),'bonus: B 3 distinct stages, A 1');
  // --- power
  rows=res.power.data.rows; ok(rows.length===100&&sortedDesc(rows,r=>r.value)&&rows[0].value>0,'power: 100 rows sorted by top-5 card power (top '+(rows[0]&&rows[0].value)+')');
  ok(rows[0].name===H.name,'power: H (every hero five-star, high level) is first');
  ok(res.power.data.me&&res.power.data.me.value>0&&res.power.data.me.rank>=2,'power: my rank and value ('+JSON.stringify(res.power.data.me)+')');
  // --- journal
  rows=res.journal.data.rows; ok(rows[0]&&rows[0].name===H.name&&rows[0].value===4&&res.journal.data.of===58&&rows[0].value>rows[rows.length-1].value,'journal: H has the most achievements ('+(rows[0]&&rows[0].value)+' of '+res.journal.data.of+')');
  ok(res.journal.data.me&&res.journal.data.me.value===1,'journal: A has 1 achievement (First Ember: Normal 1-10 cleared) (got '+JSON.stringify(res.journal.data.me)+')');
  // --- guild boards list guilds
  ok(res.guilds.data.guild&&res.guildraid.data.guild&&res.skyfall.data.guild,'guild boards say they are guild boards');
  rows=res.guilds.data.rows; ok(rows.map(r=>r.name).join()===['Oak'+tag,'Iron'+tag,'Ember'+tag].join(),'guilds: Oak (L5), Iron (L3), Ember (L1); the empty guild absent');
  ok(rows[1].count===2&&rows[1].level===3&&rows[1].cap===40,'guilds: level, members and cap on a row');
  ok(res.guilds.data.me&&res.guilds.data.me.rank===2&&res.guilds.data.me.name==='Iron'+tag,'guilds: my guild rank #2');
  rows=res.guildraid.data.rows; ok(rows.map(r=>r.name).join()===['Iron'+tag,'Oak'+tag].join(),'guild raid: Iron (3 bosses) over Oak (1 boss, more damage); Ember (no raid) absent');
  ok(res.guildraid.data.me&&res.guildraid.data.me.rank===1,'guild raid: my guild #1');
  rows=res.skyfall.data.rows; ok(rows.map(r=>r.name+':'+r.titles+'/'+r.value).join()===['Ember'+tag+':1/2','Iron'+tag+':0/1','Oak'+tag+':0/0'].join()&&rows[2].towers===2,'skyfall: Ember (title, 2 wins), Iron (1 win), Oak (0 wins, 2 citadels felled); a deleted guild absent ('+rows.map(r=>r.name+':'+r.titles+'/'+r.value).join()+')');
  ok(res.skyfall.data.me&&res.skyfall.data.me.rank===2,'skyfall: my guild #2');
  ok((await get('guilds',names[7])).data.me===null,'guilds: a player with no guild has no guild rank');
  // --- arena keeps its bot ladder
  rows=res.arena.data.rows; ok(rows.length===100&&rows.some(r=>r.npc)&&rows[0].rank===1,'arena: the ladder (bots included) from rank 1');
  ok(res.arena.data.me&&res.arena.data.me.rank>5000,'arena: my arena rank (#'+(res.arena.data.me&&res.arena.data.me.rank)+')');
  // --- emberdraft has no source
  ok(res.emberdraft.data.rows.length===0&&res.emberdraft.data.reason==='no-record','emberdraft: empty with reason "'+res.emberdraft.data.reason+'"');
  // --- cache + build time with 3,000+ players
  ok((res.power.data.buildMs|0)<1500&&(res.campaign.data.buildMs|0)<1500,'build time with '+(N+8)+' players: campaign '+res.campaign.data.buildMs+' ms, power '+res.power.data.buildMs+' ms, journal '+res.journal.data.buildMs+' ms');
  const once=await get('campaign'), again=await get('campaign'); ok(again.data.builtAt===once.data.builtAt,'a second read straight after is the cached board');   // v1556: the list is kept 5 s, not a minute
  const ledA=(await call('/api/ledger',tok[names[0]])).data;
  const ledB=(await call('/api/ledger',tok[names[1]])).data;
  ok(ledA.journalAdventure?.bonus===1&&ledB.journalAdventure?.bonus===3,'personal journal gets only the authenticated account bonus count');
  ok(ledA.journalAdventure?.wellNormal===0&&ledA.journalAdventure?.wellHard===0,'personal journal reports confirmed zero Well progress');
  // --- v1556: the personal Journal is the server's 58 rows (the old count tracks are gone from both sides)
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8'), srv=fs.readFileSync(path.join(root,srvFile),'utf8');
  const fe=(ledA.journal&&ledA.journal.rows||[]).find(r=>r.id==='first_ember');
  ok(ledA.journal&&ledA.journal.rows.length===58&&ledA.journal.earned===1&&fe&&fe.done&&ledA.journal.stats.hp===60,'journal: the ledger of A view lists 58 achievements, First Ember earned, +60 Health on every hero');
  ok(html.indexOf('const BB_TRACKS=')<0&&!/const BB_JOURNAL_TRACKS=/.test(srv),'journal: the old count tracks are gone from the page and the server');
} catch(e){ console.error('ERROR',e&&e.stack||e); fails++; } finally{ await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){}
  console.log('test_hunt_bulletin_rankings.js: '+(checks-fails)+'/'+checks+' checks passed, '+fails+' failed (server '+srvFile+')'); if(fails) process.exitCode=1; } })();
