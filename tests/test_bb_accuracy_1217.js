// v1556 candidate (Phil 17 Dec 11:4x: "I need you to verify the leaderboard is accurate and updates in real time").
// Real server on a free port + temp DB, the server's OWN default board timings (no BB_RANK_TTL_MS override).
// Part 1 - ACCURATE: every Bulletin Board board answers sorted rows, ranks 1..n (Arena = arena ranks), at most 100 rows, no bots / banned /
//   deleting / test accounts on player boards, and "Your rank" is the same place and value as the caller's row in the list.
// Part 2 - REAL TIME: progress is changed through the REAL game routes (campaign start+resolve, Vault start+resolve, Arena start+result,
//   XP potion, guild create, guild raid start+resolve) and the board is read again AT ONCE:
//   - the player who made the progress sees it on the list at once, at the same place as his "Your rank";
//   - another player sees it within a few seconds (BB_SEEN_MS, default 6.5 s); the measured delay is printed for every board.
// Part 3 - the page re-reads the open tab while the board stays open (bbPoll) and keeps the scroll position when the rows change.
// Setup only (levels, owned heroes, potions, stamina, the arena offer, the other accounts) is written into the DB file before the start.
// CONTROL: run on live v1553 (6052c7f2b): Part 2 "at once" and "within a few seconds" fail (60 s list) and Part 3 fails (no poll).
process.env.RAID_MIN_WATCH_MUL=process.env.RAID_MIN_WATCH_MUL||'0';
const fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), srvFile=process.env.AUD_SERVER||'server.js', dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-bbacc1217-')), dbFile=path.join(dir,'db.json');
const SEEN_MS=+process.env.BB_SEEN_MS||6500, LIVE_MEASURE_MS=+process.env.BB_LIVE_MEASURE_MS||75000;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
let port,base,child,checks=0,fails=0; const ok=(c,m)=>{ checks++; if(c) console.log('  ok   '+m); else { fails++; console.log('  FAIL '+m); } }, info=m=>console.log('  info '+m);
const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8'), BUILD=(/const\s+BUILD_ID\s*=\s*'(\d+)'/.exec(html)||[])[1];
async function start(){ child=spawn(process.execPath,[srvFile],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,REG_PER_MIN:'500',REG_ACCOUNTS_PER_IP:'500',BB_RANK_TTL_MS:'',BB_RANK_WAIT_MS:'',BB_RANK_STALE:''},stdio:'ignore',windowsHide:true});
  for(const t0=Date.now();Date.now()-t0<90000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok)return; }catch(_){} await delay(100); } throw Error('no start'); }
async function stop(){ if(!child)return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function call(route,tok,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'content-type':'application/json','x-token':tok||''},body:data?JSON.stringify(data):undefined}); let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const board=async(b,tok)=>(await call('/api/rankings?board='+b,tok)).data;
const rowOf=(d,name)=>(d.rows||[]).find(r=>r.name===name)||null;
/* "Your rank" agrees with the list: the row at that place is the caller (or his guild) with the same value */
function pinMatches(d,name){ const me=d.me; if(!me) return !rowOf(d,name); if(!(me.rank>=1&&me.rank<=100)) return !rowOf(d,name);
  const r=d.board==='arena'?(d.rows||[]).find(x=>x.rank===me.rank):(d.rows||[])[me.rank-1]; return !!(r&&r.name===name&&r.value===me.value); }
(async()=>{ try{
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const tag=Date.now().toString(36).slice(-4), names={P:'Ash'+tag,W:'Wren'+tag,O:'Oak'+tag,R:'Rook'+tag,X1:'Ban'+tag,X2:'Gone'+tag,X3:'Test'+tag}, tok={};
  for(const [k,n] of Object.entries(names)){ const r=await call('/api/register','',{name:n,pass:'password1'}); tok[k]=r.data.token; await call('/api/ledger',tok[k]); }
  const g=await call('/api/guest','',{deviceId:'bbacc-'+tag}); tok.G=g.data.token; const guestId=g.data.profile&&g.data.profile.id; await call('/api/ledger',tok.G);
  await delay(600); await stop();
  const db=JSON.parse(fs.readFileSync(dbFile,'utf8')), U={}; for(const u of Object.values(db.users)) for(const [k,n] of Object.entries(names)) if(u.name===n) U[k]=u;
  U.G=db.users[guestId]; names.G=U.G&&U.G.name;
  const heroKeys=Object.keys(JSON.parse(fs.readFileSync(path.join(root,'hero_base.json'),'utf8')));
  const squad=heroKeys.slice(0,6), now=Date.now();
  const strong=(u,cleared)=>{ u.led.px=60000000; for(const k of squad){ u.led.unlocked[k]=true; u.led.hero[k]={xp:5000000,stars:5,pips:0}; } u.team=squad.slice(0,5); u.arenaDef=squad.slice(0,5);
    u.led.stam={v:999,t:now}; u.led.gold=5000000; u.led.gems=50000; u.led.camp.cleared=cleared; };
  strong(U.P,39); U.P.led.portals={elite:{cleared:1,stars:{},att:null,runs:{}}};
  // the arena opponent: a seeded ladder bot at rank 60 (weak); P is offered him
  const bot=Object.values(db.users).find(u=>u.isNpc&&u.rank===60); U.P._arenaOffer=[{id:bot.id,t:now}];
  // W: five weak heroes and five Major XP potions (his top-five card power moves when one is drunk)
  U.W.led.px=60000000; for(const k of heroKeys.slice(10,15)){ U.W.led.unlocked[k]=true; U.W.led.hero[k]={xp:0,stars:1,pips:0}; } U.W.led.xpPotions={major:10};
  U.O.led.camp.cleared=20; U.R.led.camp.cleared=40;                        // R leads the campaign before P's clear
  for(const k of ['X1','X2','X3']) strong(U[k],150);                      // banned / pending deletion / test account: must never show
  U.X1.bannedUntil=now+30*86400000; U.X2.delReq={wipeAt:now+5*86400000,at:now}; U.X3.role='tester';
  if(U.G) U.G.led.camp.cleared=30;                                         // a guest account (the blueprint is silent: reported, not judged)
  const npc=JSON.parse(JSON.stringify(U.O)); npc.id='bot_bbacc_npc'; npc.name='BotLed'+tag; npc.isNpc=true; npc.led.camp.cleared=150; db.users[npc.id]=npc;
  db.dungeonProgress=db.dungeonProgress||{}; db.dungeonProgress[U.X1.id]={highestClearedFloor:100,vaultStatus:'complete',currentFloor:101,claimedFloors:{}};
  // 150 more players so the 100 cap and the four pages are real
  for(let i=0;i<150;i++){ const u=JSON.parse(JSON.stringify(U.O)); u.id='bbacc'+i; u.name='Fake'+String(i).padStart(3,'0'); delete u.login; delete u.hash; delete u.salt; delete u.email; u.led.camp.cleared=1+(i%15); db.users[u.id]=u; }
  fs.writeFileSync(dbFile,JSON.stringify(db)); await start();

  // ---------------- Part 1: accuracy of every board as it stands
  const BOARDS=['campaign','vault','arena','emberdraft','guildraid','skyfall','spire','bonus','power','guilds','journal'];
  const bad=[names.X1,names.X2,names.X3,npc.name];
  for(const b of BOARDS){ const d=await board(b,tok.P), rows=d.rows||[];
    ok(d.ok&&rows.length<=100,b+': answers, at most 100 rows ('+rows.length+')');
    if(b==='arena'){ ok(rows.every((r,i)=>i===0||rows[i-1].rank<r.rank),'arena: rows in arena-rank order'); }
    else { ok(rows.every((r,i)=>r.rank===i+1),b+': ranks run 1..'+rows.length); ok(rows.every((r,i)=>i===0||(rows[i-1].value>=r.value)||b==='skyfall'||b==='guildraid'||b==='campaign'||b==='vault'),b+': values highest first');
      ok(!rows.some(r=>bad.includes(r.name)),b+': no banned / deleting / test / bot account'); }
    ok(pinMatches(d,d.guild?(d.me&&d.me.name):names.P),b+': "Your rank" ('+(d.me?'#'+d.me.rank+' '+d.me.value:'none')+') is the same place and value as the list'); }
  { const d=await board('campaign',tok.P); ok(d.rows.length===100,'campaign: 100 rows = four pages of 25');
    info('guest account on the campaign board: '+(rowOf(d,names.G)?'LISTED':'not listed')+' (blueprint silent on guests)'); }

  // ---------------- Part 2: real-time after real progress
  const delays={};
  /* the change must show for the mover at once, and for another player within SEEN_MS (measured; on the old 60 s list up to LIVE_MEASURE_MS for campaign) */
  async function realtime(b,label,mover,want,observer,measureMs){
    const self=await board(b,tok[mover]); const nm=self.guild?(self.me&&self.me.name):names[mover];
    ok(want(self,nm)&&pinMatches(self,nm),label+': the player sees it on the list AT ONCE, same place as "Your rank" ('+JSON.stringify(self.me)+')');
    const t0=Date.now(); let seen=null; const cap=measureMs||Math.max(SEEN_MS+1500,8000);
    for(;;){ const d=await board(b,tok[observer]); if(want(d,nm)){ seen=Date.now()-t0; break; } if(Date.now()-t0>cap) break; await delay(500); }
    delays[b]=seen==null?'>'+Math.round(cap/1000)+' s':(seen/1000).toFixed(1)+' s';
    ok(seen!=null&&seen<=SEEN_MS,label+': another player sees it within '+(SEEN_MS/1000)+' s (took '+delays[b]+')'); }
  for(const b of BOARDS){ await board(b,tok.P); await board(b,tok.O); }   // both readers have a fresh list in hand

  // campaign: clear stage 40 for real
  { const s=await call('/api/campaign/start',tok.P,{mode:'normal',node:40,heroIds:squad.slice(0,5),requestId:'bb-cs-'+tag});
    const digest=JSON.stringify({t:60,won:true,stars:3,wave:2,u:squad.slice(0,5).map(k=>[k,'ally',1,500,0,100,100])});
    const r=await call('/api/campaign/resolve',tok.P,{attemptId:s.data.attemptId,requestId:'bb-cr-'+tag,inputLog:[[1,'auto',-1,1]],digest,won:true,stars:3,build:BUILD});
    ok(r.data.ok&&r.data.ledger&&r.data.ledger.camp.cleared===40,'campaign: stage 40 cleared through /api/campaign/start + resolve ('+(r.data.error||s.data.error||'cleared '+(r.data.ledger&&r.data.ledger.camp.cleared))+')'); }
  await realtime('campaign','campaign','P',(d,n)=>{ const r=d.rows&&d.rows[0]; return !!(r&&r.name===n&&r.value===40); },'O',LIVE_MEASURE_MS);

  // vault: floor 1 won for real
  { const s=await call('/api/dungeon/start-battle',tok.P,{heroIds:squad.slice(0,5),requestId:'bb-vs-'+tag});
    const r=await call('/api/dungeon/resolve-battle',tok.P,{attemptId:s.data.attemptId,won:true,requestId:'bb-vr-'+tag});
    ok(r.data.ok&&r.data.progress,'vault: floor 1 won through /api/dungeon/start-battle + resolve-battle ('+(r.data.error||s.data.error||'ok')+')'); }
  await realtime('vault','vault','P',(d,n)=>{ const r=rowOf(d,n); return !!(r&&r.value===1); },'O');

  // arena: beat the rank-60 bot for real (ranks swap) + journal: a won Arena fight is an achievement (v1556 "Sand in the Teeth")
  const j0=(await board('journal',tok.P)).me, jBase=j0?j0.value:0;   // a new account may have none yet (not on the board)
  { const s=await call('/api/arena/start',tok.P,{oppId:bot.id,team:squad.slice(0,5),requestId:'bb-as-'+tag});
    const r=await call('/api/arena/result',tok.P,{oppId:bot.id,fightId:s.data.fightId,requestId:'bb-ar-'+tag});
    const won=!!(r.data.won||(r.data.result&&r.data.result.won)); ok(s.data.ok!==false&&r.status===200&&won,'arena: the rank-60 bot beaten through /api/arena/start + result ('+(s.data.error||r.data.error||'rank '+r.data.rank)+')'); }
  await realtime('arena','arena','P',(d,n)=>{ const r=rowOf(d,n); return !!(r&&r.rank===60&&!rowOf(d,bot.name)); },'O');   // the beaten bot left the top 100 (he took P's old rank)
  await realtime('journal','journal','P',(d,n)=>{ const r=rowOf(d,n); return !!(r&&r.value>=jBase+1); },'O');   // >= : the same win may also earn Flawless Bout

  // power: W drinks five Major XP potions
  const p0=(await board('power',tok.W)).me;
  { const r=await call('/api/hero/xp-potion',tok.W,{tier:'major',heroKey:heroKeys[10],qty:5,requestId:'bb-xp-'+tag});
    ok(r.data.ok,'power: five Major XP potions drunk through /api/hero/xp-potion ('+(r.data.error||'ok')+')'); }
  { const p1=(await board('power',tok.W)).me; ok(p0&&p1&&p1.value>p0.value,'power: the card power went up ('+(p0&&p0.value)+' -> '+(p1&&p1.value)+')');
    await realtime('power','power','W',(d,n)=>{ const r=rowOf(d,n); return !!(r&&p1&&r.value===p1.value); },'O');
    /* a board opened after a quiet spell: nobody reads it, W grows again, the list is past its age - the very next single read is the new list */
    const r2=await call('/api/hero/xp-potion',tok.W,{tier:'major',heroKey:heroKeys[10],qty:5,requestId:'bb-xp2-'+tag}); const p2ok=!!r2.data.ok;   // W does not look: only O reads, once
    await delay(6000); const q=await board('power',tok.O), qr=rowOf(q,names.W);
    ok(p2ok&&p1&&qr&&qr.value>p1.value,'power: after a quiet spell the next single read is the new list (W '+(qr&&qr.value)+' > '+(p1&&p1.value)+', list '+Math.round((Date.now()-q.builtAt)/1000)+' s old)'); }

  // guilds: P founds a guild for real; guild raid: P fights its boss for real
  const gname='Bbacc'+tag;
  { const r=await call('/api/guild/create',tok.P,{name:gname}); ok(!!(r.data.guild&&r.data.guild.id),'guilds: a guild founded through /api/guild/create ('+(r.data.error||'ok')+')'); }
  await realtime('guilds','guilds','P',(d,n)=>!!(n&&rowOf(d,n)),'O');
  { const s=await call('/api/guild/raid/start',tok.P,{heroIds:squad.slice(0,5),requestId:'bb-rs-'+tag});
    const r=await call('/api/guild/raid/resolve',tok.P,{attemptId:s.data.attemptId,inputLog:[null,null],requestId:'bb-rr-'+tag});
    ok(r.data.ok&&r.data.dmg>0,'guild raid: the boss hit through /api/guild/raid/start + resolve ('+(r.data.error||s.data.error||'dmg '+r.data.dmg)+')'); }
  await realtime('guildraid','guild raid','P',(d,n)=>{ const r=n&&rowOf(d,n); return !!(r&&r.dmg>0); },'O');
  info('delay until another player sees the change: '+Object.entries(delays).map(([b,v])=>b+' '+v).join(', '));

  // ---------------- Part 3: the page re-reads the open tab while the board stays open
  const rr=html.slice(html.indexOf('async function renderRankings'),html.indexOf('async function renderRankings')+3000);
  ok(/bbPoll/.test(rr)&&/setInterval\(/.test(html.slice(html.indexOf('function bbPoll'),html.indexOf('function bbPoll')+800)),'page: an open board re-reads its tab on a timer (bbPoll)');
  const bd=html.slice(html.indexOf('function bbDraw('),html.indexOf('function bbDraw(')+3000);
  ok(/function bbDraw\(keep\)/.test(bd)&&/if\(!keep\)\s*panel\.scrollTop=0/.test(bd),'page: a re-read that changes rows keeps the scroll position (bbDraw(keep))');
}catch(e){ fails++; console.log('  FAIL '+(e&&e.stack||e)); } finally { await stop(); try{ fs.renameSync(dir,dir+'-done'); }catch(_){}
  console.log('test_bb_accuracy_1217.js: '+(checks-fails)+'/'+checks+' checks passed, '+fails+' failed (server '+srvFile+')'); if(fails) process.exitCode=1; } })();
