'use strict';
/* vNEXT NOTIFICATIONS (Phil 12 Dec 2026: "we need to add a notification system that can be toggled on and off, and put it in settings -
   attacked by a player (world map) - dropped in rank (arena) - guild started a monster rally (world map) - a player whispered you";
   then "a new day has started").
   PART A (server/notify.js + server/web-push.js, no server): the encryption matches the RFC 8291 example byte for byte; VAPID keys
   check; only push services (and the test's own host) are called; bursts fold - 3 attacks in the window = "Ashwyn attacked" then
   "3 attacks"; 3 rank drops = the first, then the LATEST rank once; a climb back says nothing; whispers from 2 players = "2 new whispers";
   a switch turned off is never sent to; NOTIFY=0 sends nothing.
   PART B (this checkout's server.js over HTTP + a real socket, and a local stand-in push service that checks every VAPID signature
   and decrypts every message the way a phone's browser does):
     - switches: all ON at first, saved on the account (they survive a restart), only booleans for known switches; another player
       cannot read or change them (no id is taken from the request); a push endpoint that is not a push service is refused;
     - the 4 events + the new day, each ON (a phone notification arrives, right text) and OFF (nothing arrives, the server logs 'off'):
         rally:   a guild member starts a Group Attack -> the other members (not the starter, not a member who turned it off);
         attack:  that Group Attack lands on a castle -> its owner ("RallyLead attacked your castle"); turned off -> nothing;
         arena:   knocked down by another player's win -> "You dropped to rank N in the Arena"; turned off -> nothing;
         whisper: in the background -> the sender's name only, never the words; away -> the line is kept and delivered on return;
                  turned off -> nothing, and the sender sees the usual "offline";
         new day: a player with the game on screen gets the in-game toast over the socket, a closed one the phone; off -> nothing;
     - the same phone signed in to a second account stops getting the first account's notifications;
     - NOTIFY=0: Settings says paused, nothing is sent, whispers are not held. */
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net'), http=require('node:http'), crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const WP=require('../server/web-push.js'), NOTIFY=require('../server/notify.js');
const LOC=require('../server/world-location.js'), SG=require('../assets/ui/world-siege.js');
const WS=require(path.join(__dirname,'..','node_modules','ws'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..');
let pass=0; const ok=(c,m,v)=>{ if(!c){ console.log('  FAIL '+m+(v!==undefined?'  ['+JSON.stringify(v).slice(0,600)+']':'')); throw new Error(m); } pass++; console.log('  ok   '+m+(v!==undefined?'  ['+JSON.stringify(v).slice(0,300)+']':'')); };

/* ---------------------------------------------------------------- PART A ---------------------------------------------------------------- */
async function partA(){
  console.log('PART A - the notification module on its own');
  { const out=WP.encrypt('When I grow up, I want to be a watermelon',{keys:{p256dh:'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',auth:'BTBZMqHH6r4Tts7J_aSIgg'}},
      {salt:WP.unb64u('DGv6ra1nlYgDCS1FRnbzlw'),asPrivate:WP.unb64u('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw')});
    ok(WP.b64u(out)==='DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
      'web push encryption = the RFC 8291 example, byte for byte');
    ok(WP.decrypt(out,WP.unb64u('q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94'),WP.unb64u('BTBZMqHH6r4Tts7J_aSIgg'))==='When I grow up, I want to be a watermelon','and it decrypts back with the phone\'s key'); }
  { const k=WP.generateVapidKeys(), v=WP.vapidFromEnv({VAPID_PUBLIC_KEY:k.publicKey,VAPID_PRIVATE_KEY:k.privateKey,VAPID_SUBJECT:'mailto:test@example.com'});
    ok(!!v,'a generated VAPID pair loads');
    const k2=WP.generateVapidKeys();
    ok(WP.vapidFromEnv({VAPID_PUBLIC_KEY:k.publicKey,VAPID_PRIVATE_KEY:k2.privateKey})===null,'CONTROL: a public key that does not match the private key is refused (push stays off)');
    ok(WP.vapidFromEnv({})===null,'no keys = push off'); }
  ok(WP.endpointOk('https://fcm.googleapis.com/fcm/send/abc')&&WP.endpointOk('https://updates.push.services.mozilla.com/wpush/v2/x')&&WP.endpointOk('https://web.push.apple.com/x'),'the real push services are allowed');
  ok(!WP.endpointOk('https://evil.example.com/x')&&!WP.endpointOk('http://fcm.googleapis.com/x')&&!WP.endpointOk('https://fcm.googleapis.com:8443/x')&&!WP.endpointOk('http://127.0.0.1:9/x')&&!WP.endpointOk('https://user:pw@fcm.googleapis.com/x'),
    'CONTROL: any other host, plain http, a port, credentials or localhost are refused (a player-supplied address never makes the server call it)');

  const users={u1:{id:'u1',rank:40},u2:{id:'u2',rank:40,notify:{attack:false}},u3:{id:'u3',rank:40,notify:{on:false}}};
  const sent=[]; const env={NOTIFY_DEFER_MS:'0',NOTIFY_ATTACK_MS:'400',NOTIFY_RANK_MS:'400',NOTIFY_WHISPER_MS:'400',NOTIFY_RALLY_MS:'400'};
  const N=NOTIFY.create({env,getUser:id=>users[id]||null,inApp:()=>true,sendWs:(uid,o)=>sent.push(Object.assign({uid},o)),langText:(l,k,v)=>k+JSON.stringify(v||{})});
  // attacks
  N.event('u1','attack',{name:'Ashwyn'}); N.event('u1','attack',{name:'Brakka'}); N.event('u1','attack',{name:'Ashwyn'});
  await sleep(60);
  ok(sent.length===1&&sent[0].key==='attack'&&sent[0].vars.name==='Ashwyn','3 attacks in the window: the first is told at once ("Ashwyn attacked your castle")',sent);
  await sleep(500);
  ok(sent.length===2&&sent[1].key==='attack_many'&&sent[1].vars.n===3,'... and the rest fold into ONE "3 attacks on your castle" at the end of the window',sent[1]);
  await sleep(500); ok(sent.length===2,'nothing more after a quiet window');
  // rank
  sent.length=0; users.u1.rank=41; N.event('u1','rank',{}); users.u1.rank=45; N.event('u1','rank',{}); users.u1.rank=52; N.event('u1','rank',{});
  await sleep(60); ok(sent.length===1&&sent[0].vars.rank===41,'3 Arena drops: the first at once (rank 41)',sent);
  await sleep(500); ok(sent.length===2&&sent[1].vars.rank===52,'... then ONE line with the latest rank (52), not one per drop',sent[1]);
  await sleep(500);
  sent.length=0; users.u1.rank=60; N.event('u1','rank',{}); users.u1.rank=61; N.event('u1','rank',{}); users.u1.rank=30;
  await sleep(600); ok(sent.length===1&&sent[0].vars.rank===60,'climbed back above the last rank told before the window ended: no second line',sent);
  await sleep(500);
  // whispers
  sent.length=0; let pushes=0;
  const N2=NOTIFY.create({env,getUser:id=>users[id]||null,inApp:()=>false,sendWs:()=>{},langText:(l,k,v)=>k+JSON.stringify(v||{})});
  N2.event('u1','whisper',{name:'Ashwyn'}); N2.event('u1','whisper',{name:'Brakka'});
  await sleep(60); ok(N2.outbox.length===1&&N2.outbox[0].via==='none'&&/notify\.whisper\{"name":"Ashwyn"\}/.test(N2.outbox[0].text),'a whisper names the sender (no phone set up: logged, not sent)',N2.outbox);
  await sleep(500); ok(N2.outbox.length===2&&/whisper_many\{"n":2\}/.test(N2.outbox[1].text),'whispers from 2 players in the window: "2 new whispers"',N2.outbox[1]);
  // switches
  sent.length=0; N.event('u2','attack',{name:'X'}); N.event('u2','rank',{}); N.event('u3','rally',{}); await sleep(60);
  ok(sent.length===1&&sent[0].uid==='u2'&&sent[0].kind==='rank','attack switched off = no attack line; the other switches still work; master off = nothing',sent);
  ok(N.outbox.filter(x=>x.via==='off').length===2,'both refusals are logged as off');
  // privacy of the switches: only booleans for known names
  const p=NOTIFY.prefsClean(NOTIFY.prefsOf({}),{attack:false,rank:'no',evil:true,__proto__:{x:1},on:true});
  ok(p.attack===false&&p.rank===true&&!('evil' in p)&&p.on===true&&Object.keys(p).sort().join()==='attack,newday,on,rally,rank,whisper','switches: only booleans for known names are taken',p);
  // NOTIFY=0
  const sent3=[]; const N3=NOTIFY.create({env:Object.assign({},env,{NOTIFY:'0'}),getUser:id=>users[id]||null,inApp:()=>true,sendWs:(u,o)=>sent3.push(o),langText:()=>'x'});
  ok(N3.event('u1','attack',{name:'A'})==='disabled'&&!N3.enabled(),'NOTIFY=0: nothing is sent');
  await sleep(50); ok(sent3.length===0,'NOTIFY=0: still nothing');
  // new day once
  let stored=null; const got=[]; const N4=NOTIFY.create({env,getUser:id=>users[id]||null,inApp:()=>true,sendWs:(u,o)=>got.push(u),langText:()=>'x'});
  N4.newDayTick('2026-12-12',stored,k=>{ stored=k; },()=>['u1','u2','u3']);
  ok(got.length===0&&stored==='2026-12-12','the first look at the day only records it (a restart never sends the new-day line)');
  N4.newDayTick('2026-12-12',stored,k=>{ stored=k; },()=>['u1','u2','u3']); ok(got.length===0,'same day: nothing');
  N4.newDayTick('2026-12-13',stored,k=>{ stored=k; },()=>['u1','u2','u3']);
  ok(got.join()==='u1,u2','the reset (09:00 ET day key turns): once to each player who has it on (u3 has notifications off)',got);
  N4.newDayTick('2026-12-13',stored,k=>{ stored=k; },()=>['u1','u2','u3']); ok(got.length===2,'... and only once that day');
}

/* ---------------------------------------------------------------- PART B ---------------------------------------------------------------- */
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-notify-'));
const db=path.join(temp,'world.json');
const keys=['vael','sylthaine','vireo','brannus','mirelle'];
const VAPID=WP.generateVapidKeys();
let proc,base,log='',rid=0,pushPort=0;
const pushes=[];   // {to, headers, body, text, json}
const phones={};   // name -> {ecdh, auth, sub}
function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer().on('error',reject).listen(0,'127.0.0.1',()=>{let n=s.address().port;s.close(()=>resolve(n));});});}
function pushService(){ return new Promise(r=>{ const srv=http.createServer((req,res)=>{ const ch=[]; req.on('data',c=>ch.push(c)); req.on('end',()=>{
    const to=decodeURIComponent(req.url.split('/').pop()), body=Buffer.concat(ch), ph=phones[to];
    const rec={to,headers:req.headers,body,text:null,json:null,vapidOk:false,err:null};
    try{ const m=/^vapid t=([^,]+), k=(.+)$/.exec(req.headers.authorization||''); const [h,p,s]=m[1].split('.'); const P=WP.unb64u(m[2]);
      const pk=crypto.createPublicKey({key:{kty:'EC',crv:'P-256',x:WP.b64u(P.subarray(1,33)),y:WP.b64u(P.subarray(33,65))},format:'jwk'});
      const claims=JSON.parse(WP.unb64u(p).toString());
      rec.vapidOk=m[2]===VAPID.publicKey&&crypto.verify('sha256',Buffer.from(h+'.'+p),{key:pk,dsaEncoding:'ieee-p1363'},WP.unb64u(s))&&claims.aud==='http://127.0.0.1:'+pushPort&&claims.exp>Date.now()/1000&&/^mailto:/.test(claims.sub);
      rec.text=WP.decrypt(body,ph.ecdh.getPrivateKey(),ph.auth); rec.json=JSON.parse(rec.text); }catch(e){ rec.err=String(e.message); }
    pushes.push(rec); res.writeHead(ph&&ph.gone?410:201); res.end(); }); });
  srv.listen(0,'127.0.0.1',()=>{ pushPort=srv.address().port; r(srv); }); }); }
function phone(name){ const ecdh=crypto.createECDH('prime256v1'); ecdh.generateKeys(); const auth=crypto.randomBytes(16);
  phones[name]={ecdh,auth,sub:{endpoint:'http://127.0.0.1:'+pushPort+'/push/'+encodeURIComponent(name),keys:{p256dh:WP.b64u(ecdh.getPublicKey()),auth:WP.b64u(auth)}}}; return phones[name].sub; }
async function start(admin='',extra={}){
  const port=await freePort();base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,
      SIM_WORKERS:'0',SERVER_SECRET:'local-notify-fixture',WORLD_RALLY_ENABLED:'1',WORLD_CITY_TEST_MS:'350',
      ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000',
      NOTIFY:'1',NOTIFY_TEST:'1',NOTIFY_DEFER_MS:'150',NOTIFY_ATTACK_MS:'1000',NOTIFY_RANK_MS:'1000',NOTIFY_RALLY_MS:'1000',NOTIFY_WHISPER_MS:'1000',NOTIFY_PUSH_HOSTS:'127.0.0.1:'+pushPort,
      VAPID_PUBLIC_KEY:VAPID.publicKey,VAPID_PRIVATE_KEY:VAPID.privateKey,VAPID_SUBJECT:'mailto:test@example.com',...extra}});
  log='';proc.stderr.on('data',d=>{log=(log+d).slice(-8000);});
  const end=Date.now()+35_000;
  while(Date.now()<end){if(proc.exitCode!==null)throw Error('test server stopped: '+log);try{if((await fetch(base+'/health')).ok)return;}catch(_){}await sleep(100);}
  throw Error('test server failed to boot '+log);
}
async function stop(){ if(!proc)return; const c=proc;proc=null; if(c.exitCode!==null||c.signalCode!==null)return; const done=new Promise(r=>c.once('exit',r));c.kill(); await done; }
async function req(url,player,b){
  const headers={'x-forwarded-for':player?.ip||'10.43.1.9'};
  if(player?.token)headers['x-token']=player.token;
  if(b)headers['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers,body:b?JSON.stringify(b):undefined});
  let data=null; try{ data=await r.json(); }catch(_){}
  return {status:r.status,data};
}
async function yes(url,p,b){const {data}=await req(url,p,b);assert.equal(data&&data.ok,true,url+' '+JSON.stringify(data).slice(0,450));return data;}
const rally='/api/world/rallies';
const pick=(type,id)=>({targetType:type,targetId:id,wait:5,heroIds:keys,requestId:'start-'+(++rid)});
async function register(name,i){const p={name,ip:'10.43.1.'+i};
  const {data}=await req('/api/register',p,{name,pass:'localtest123'});
  assert.ok(data.token,JSON.stringify(data));Object.assign(p,{token:data.token,id:data.profile.id});return p;}
function locations(){
  const world=LOC.REALM;
  for(const site of SG.sites().filter(s=>s.kind==='city'&&!SG.isCapital(s))){
    const pts=[];
    for(let y=Math.round(site.cy)-23;y<=Math.round(site.cy)+23;y+=2)for(let x=Math.round(site.cx)-23;x<=Math.round(site.cx)+23;x+=2){
      const region=world.landZone(x,y), p={x:LOC.cornerX(x),y:LOC.cornerY(y),region};
      if(region&&LOC.targetAllowed(region,p.x,p.y)&&SG.distance(p,site)>=8&&SG.distance(p,site)<=19)pts.push(p);
    }
    for(const a of pts){
      const b=pts.find(q=>{const d=LOC.marchSquares(a,q);return d===4||d===5;});
      const c=pts.find(q=>LOC.marchSquares(a,q)>5&&(!b||LOC.marchSquares(b,q)>3));
      if(b&&c)return {site,a,b,c};
    }
  }
  throw Error('no fixture site');
}
async function until(player,id,pred){ const end=Date.now()+22_000;
  while(Date.now()<end){ const list=await yes(rally,player), r=list.rallies.find(v=>v.id===id); if(r&&pred(r))return r; await sleep(180); }
  throw Error('rally did not settle: '+log); }
async function pushFor(name,kind,ms){ const end=Date.now()+(ms||6000); while(Date.now()<end){ const p=pushes.find(x=>x.to===name&&x.json&&x.json.data&&x.json.data.kind===kind&&!x.seen); if(p){ p.seen=true; return p; } await sleep(80); } return null; }
const noPush=async(name,kind,ms)=>{ await sleep(ms||1500); return !pushes.some(x=>x.to===name&&!x.seen&&x.json&&x.json.data&&x.json.data.kind===kind); };
async function outbox(p){ return (await yes('/api/notify/debug',p)).outbox; }
function sock(p){ return new Promise((res,rej)=>{ const w=new WS(base.replace('http','ws')); const got=[]; w.got=got;
  w.on('message',m=>{ try{ got.push(JSON.parse(String(m))); }catch(_){} }); w.on('error',rej);
  w.on('open',()=>{ w.say=o=>w.send(JSON.stringify(Object.assign({token:p.token},o))); w.say({t:'chatjoin',name:p.name}); setTimeout(()=>res(w),300); }); }); }
async function waitMsg(w,pred,ms){ const end=Date.now()+(ms||5000); while(Date.now()<end){ const m=w.got.find(x=>pred(x)&&!x._seen); if(m){ m._seen=true; return m; } await sleep(60); } return null; }

async function partB(){
  console.log('PART B - the server, a socket and a stand-in push service');
  const svc=await pushService();
  try{
  await start();
  const adm=await register('NtfAdmin',11),a=await register('RallyLead',12),b=await register('RallyMate',13),c=await register('QuietMate',16),
    d=await register('CastleLord',14),x=await register('Outsider',15),w1=await register('Whisperer',17),w2=await register('Listener',18),w3=await register('NoWhisper',19),
    r1=await register('ArenaTop',20),r2=await register('ArenaClimb',21);
  // --- switches ---
  { const g=await yes('/api/notify',d); ok(g.on===true&&Object.values(g.prefs).every(v=>v===true)&&g.vapidKey===VAPID.publicKey&&g.devices===0,'a new account: notifications on, every switch ON, the server offers its push key',g); }
  ok((await req('/api/notify',null)).status===401&&(await req('/api/notify/prefs',null,{prefs:{on:false}})).status===401,'signed out: 401 (no switches read or written)');
  { const s=await yes('/api/notify/prefs',x,{userId:d.id,id:d.id,name:'CastleLord',prefs:{attack:false,evil:1,rank:'off'}});
    ok(s.prefs.attack===false&&s.prefs.rank===true&&!('evil' in s.prefs),'a player saves a switch (only known switches, only booleans)',s.prefs);
    const dd=await yes('/api/notify',d); ok(dd.prefs.attack===true,'another player\'s id in the request changes nothing: CastleLord\'s switches are untouched (the route only ever uses the signed-in account)',dd.prefs);
    await yes('/api/notify/prefs',x,{prefs:{attack:true}}); }
  { const bad=await req('/api/notify/subscribe',d,{sub:{endpoint:'https://evil.example.com/steal',keys:phone('evil').keys},lang:'en'});
    ok(bad.status===400&&bad.data.code==='bad_sub','a push address that is not a push service is refused',bad.data); }
  for(const [p,name,lang] of [[b,'b','en'],[c,'c','en'],[d,'d','en'],[a,'a','en'],[w2,'w2','de'],[w3,'w3','en'],[r1,'r1','en'],[x,'x','en']]){
    const s=await yes('/api/notify/subscribe',p,{sub:phone(name),lang}); ok(s.devices===1,p.name+' turns phone notifications on ('+lang+')'); }
  await yes('/api/notify/prefs',c,{prefs:{rally:false}});
  await yes('/api/notify/prefs',w3,{prefs:{whisper:false}});
  // --- the world fixture (as test_world_rally_http_1488) ---
  await stop(); await start(adm.id);
  ok((await yes('/api/notify',c)).prefs.rally===false&&(await yes('/api/notify',b)).devices===1,'switches and phones are saved on the account (they survive a restart)');
  for(const [p,xp] of [[a,9e6],[b,9e6],[c,9e6],[d,0],[x,9e6]]) await yes('/api/admin/led-grant',adm,{userId:p.id,unlock:keys,heroKeys:keys,px:900000,heroXp:xp,gems:5000});
  const made=await req('/api/guild/create',a,{name:'Notify Fixture'}); assert.ok(made.data.guild,JSON.stringify(made.data));
  for(const m of [b,c]){ await yes('/api/guild/request',m,{guildId:made.data.guild.id}); assert.ok((await req('/api/guild/approve',a,{id:m.id})).data.guild); }
  await sleep(600);
  const v=locations();
  await stop();
  let world=JSON.parse(fs.readFileSync(db));
  for(const [p,pos] of [[a,v.a],[b,v.b],[c,v.b],[d,v.c],[x,v.c]]){ const u=world.users[p.id]; u.worldLocation=pos; u.beginnerBroken=true; u.shieldUntil=0; }
  world.users[d.id].wall=[{key:'vael'}];
  world.users[a.id].worldWars={[d.id]:{readyAt:Date.now()-1000,expireAt:Date.now()+600_000}};
  world.users[b.id].worldWars={[d.id]:{readyAt:Date.now()-1000,expireAt:Date.now()+600_000}};
  fs.writeFileSync(db,JSON.stringify(world));
  await start(adm.id);
  // --- RALLY: guild started a Group Attack ---
  const r=(await yes(rally+'/start',a,pick('castle',d.id))).rally;
  { const p=await pushFor('b','rally'); ok(p&&p.vapidOk&&p.json.body==='Your guild started a Group Attack'&&p.json.title==='Emberweave Heroes'&&p.headers.topic==='rally'&&p.headers['content-encoding']==='aes128gcm',
      'RALLY ON: a guild member\'s phone gets "Your guild started a Group Attack" (VAPID signed, encrypted, topic rally)',p&&{body:p.json.body,ttl:p.headers.ttl,urgency:p.headers.urgency}); }
  ok(await noPush('c','rally',1200),'RALLY OFF: the member who turned Group Attacks off gets nothing');
  ok(!pushes.some(p=>p.to==='a'&&p.json&&p.json.data.kind==='rally'),'the starter is not told about their own Group Attack');
  ok(!pushes.some(p=>p.to==='x'&&p.json&&p.json.data.kind==='rally'),'a player outside the guild is not told');
  ok((await outbox(adm)).some(o=>o.uid===c.id&&o.kind==='rally'&&o.via==='off'),'the server logged the switched-off member as off');
  { const again=await req(rally+'/start',a,Object.assign(pick('castle',d.id),{requestId:'start-'+rid}));   // the same request again (a retry; the heroes are already out, so it may be refused as busy)
    ok(await noPush('b','rally',1200),'a repeated start request is not a second notification',again.data&&(again.data.code||again.data.ok)); }
  // --- RAID: the other reading of "monster rally" - the guild Raid boss (Guild Hall > Raid), same switch ---
  { const st=await req('/api/guild/raid/start',b,{requestId:'raid-b-1',heroIds:keys});
    ok(st.data&&st.data.ok&&st.data.boss&&st.data.boss.name,'(RallyMate opens the day fight on the guild Raid boss)',st.data&&(st.data.error||st.data.boss));
    const boss=st.data.boss.name;
    const p=await pushFor('a','rally'); ok(p&&p.vapidOk&&p.json.body==='Your guild started a raid on '+boss&&p.json.data.sub==='raid','RAID ON: the other members phones get "Your guild started a raid on '+boss+'" (taps to Guild Hall > Raid)',p&&p.json);
    ok(await noPush('c','rally',800),'RAID OFF: the member who turned Group Attacks off gets nothing (same switch)');
    ok(!pushes.some(x=>x.to==='b'&&x.json&&/raid on/.test(x.json.body)),'the member who opened it is not told');
    const st2=await req('/api/guild/raid/start',a,{requestId:'raid-a-1',heroIds:keys});
    ok(st2.data&&st2.data.ok,'(RallyLead fights the boss too)',st2.data&&st2.data.error);
    ok(await noPush('b','rally',1500),'a second member fight the same day is not announced again (once per guild per raid day)'); }
  // --- ATTACK: the Group Attack lands on CastleLord's castle ---
  await stop(); world=JSON.parse(fs.readFileSync(db)); world.worldRallies[r.id].departAt=Date.now()-500; fs.writeFileSync(db,JSON.stringify(world));
  await start(adm.id);
  const done=await until(a,r.id,m=>m.outcome);
  { const p=await pushFor('d','attack',8000); ok(p&&p.vapidOk&&p.json.body==='RallyLead attacked your castle'&&p.headers.urgency==='high','ATTACK ON: the castle owner\'s phone gets "RallyLead attacked your castle" (outcome won='+done.outcome.won+')',p&&p.json);
    ok(p&&!/\d/.test(p.json.body)&&!/gold|loot|plunder/i.test(p.text),'the attack line names the attacker only - no numbers, no loot',p&&p.text); }
  await until(a,r.id,m=>m.phase==='done');
  await yes('/api/notify/prefs',d,{prefs:{attack:false}});
  const r2x=(await yes(rally+'/start',b,pick('castle',d.id))).rally;
  ok(!!(await pushFor('a','rally')),'(the second Group Attack, started by RallyMate, reaches RallyLead)');
  await stop(); world=JSON.parse(fs.readFileSync(db)); world.worldRallies[r2x.id].departAt=Date.now()-500; fs.writeFileSync(db,JSON.stringify(world));
  await start(adm.id);
  await until(b,r2x.id,m=>m.outcome);
  ok(await noPush('d','attack',2000),'ATTACK OFF: the castle owner who turned attacks off gets nothing');
  ok((await outbox(adm)).some(o=>o.uid===d.id&&o.kind==='attack'&&o.via==='off'),'... and the server logged it as off (the attack did happen)');
  // --- ARENA: knocked down by another player's win ---
  await stop(); world=JSON.parse(fs.readFileSync(db));
  for(const u of Object.values(world.users)) if(u.rank===1&&u.id!==r1.id) u.rank=4999;
  world.users[r1.id].rank=1; world.users[r2.id].rank=37; fs.writeFileSync(db,JSON.stringify(world));
  await start(adm.id);
  await yes('/api/admin/led-grant',adm,{userId:r2.id,arenaRank:1});
  { const p=await pushFor('r1','rank'); ok(p&&p.vapidOk&&p.json.body==='You dropped to rank 37 in the Arena','ARENA ON: knocked from 1 to 37 by another player\'s win -> "You dropped to rank 37 in the Arena"',p&&p.json); }
  await yes('/api/notify/prefs',r2,{prefs:{rank:false}});
  await yes('/api/notify/subscribe',r2,{sub:phone('r2'),lang:'en'});
  await yes('/api/admin/led-grant',adm,{userId:r1.id,arenaRank:1});
  ok(await noPush('r2','rank',1500),'ARENA OFF: the player who turned rank drops off gets nothing');
  ok((await outbox(adm)).some(o=>o.uid===r2.id&&o.kind==='rank'&&o.via==='off'),'... logged as off');
  // --- WHISPER ---
  const s1=await sock(w1), s2=await sock(w2);
  s2.say({t:'vis',v:0}); await sleep(200);                                   // Listener's game is in the background
  const SECRET='meet me at the old mill at midnight';
  s1.say({t:'whisper',to:'Listener',text:SECRET});
  ok(!!(await waitMsg(s2,m=>m.t==='whispermsg'&&m.txt===SECRET)),'the whisper itself still reaches the open socket');
  { const p=await pushFor('w2','whisper'); ok(p&&p.vapidOk&&p.json.body==='Whisperer hat dir geflüstert'&&p.json.data.name==='Whisperer','WHISPER ON (game in the background): the phone says who, in the player\'s language (German)',p&&p.json);
    ok(p&&p.text.indexOf('mill')<0&&p.text.indexOf('midnight')<0,'the whisper\'s words are NOT in the phone notification (decrypted payload checked)',p&&p.text); }
  s2.say({t:'vis',v:1}); await sleep(200);
  s1.say({t:'whisper',to:'Listener',text:'second'}); await waitMsg(s2,m=>m.t==='whispermsg'&&m.txt==='second');
  ok(await noPush('w2','whisper',1200),'game on screen: no phone notification (the page shows its own toast)');
  s2.close(); await sleep(400);
  s1.say({t:'whisper',to:'Listener',text:'are you there'});
  const held=await waitMsg(s1,m=>m.t==='whisperfail');
  ok(held&&held.reason==='held','Listener away with phone notifications on: the sender is told it is kept for their return',held);
  ok(!!(await pushFor('w2','whisper')),'... and Listener\'s phone is told');
  const s2b=await sock(w2);
  ok(!!(await waitMsg(s2b,m=>m.t==='whispermsg'&&m.txt==='are you there'&&m.held===true)),'Listener comes back: the kept whisper is delivered');
  s1.say({t:'whisper',to:'NoWhisper',text:'hello'});
  const off=await waitMsg(s1,m=>m.t==='whisperfail'&&m.to==='NoWhisper');
  ok(off&&off.reason==='offline','WHISPER OFF: a player who turned whispers off - the sender sees the usual offline, nothing kept',off);
  ok(await noPush('w3','whisper',1200),'WHISPER OFF: no phone notification');
  // --- NEW DAY ---
  const sb=await sock(b); await sleep(200);
  await yes('/api/notify/prefs',x,{prefs:{newday:false}});
  await yes('/api/notify/debug',adm,{action:'newday'});
  ok(!!(await waitMsg(sb,m=>m.t==='notify'&&m.kind==='newday'&&m.key==='newday')),'NEW DAY, game open on screen: the in-game toast arrives over the socket');
  ok(await noPush('b','newday',800),'... and no phone notification for that player');
  { const p=await pushFor('d','newday'); ok(p&&p.json.body==='A new day has begun - your daily rewards are ready.','NEW DAY, game closed: the phone says "A new day has begun - your daily rewards are ready."',p&&p.json); }
  ok(await noPush('x','newday',1000),'NEW DAY OFF: nothing');
  sb.close(); s1.close(); s2b.close();
  // --- one phone, one account ---
  await yes('/api/notify/subscribe',c,{sub:phones.b.sub,lang:'en'});
  ok((await yes('/api/notify',b)).devices===0&&(await yes('/api/notify',c)).devices===2,'the same phone signed in to another account: it leaves the first account (no notifications for someone else)');
  { const u=await yes('/api/notify/unsubscribe',c,{endpoint:phones.b.sub.endpoint}); ok(u.devices===1,'turning the phone off removes it'); }
  // --- a dead subscription is dropped ---
  phones.r1.gone=true; await yes('/api/admin/led-grant',adm,{userId:r2.id,arenaRank:1});   // r1 is knocked down again; the push service says 410
  await pushFor('r1','rank'); await sleep(600);
  ok((await yes('/api/notify',r1)).devices===0,'a phone the push service no longer knows (410) is dropped from the account');
  // --- NOTIFY=0 ---
  await stop(); await start(adm.id,{NOTIFY:'0'});
  { const g=await yes('/api/notify',d); ok(g.on===false&&g.vapidKey===null,'NOTIFY=0: Settings learns notifications are paused (no push key offered)',g); }
  const n0=pushes.length;
  const t1=await sock(w1); t1.say({t:'whisper',to:'Listener',text:'paused'});
  const p0=await waitMsg(t1,m=>m.t==='whisperfail');
  ok(p0&&p0.reason==='offline','NOTIFY=0: a whisper to an away player is not kept (the old behaviour)',p0);
  await yes('/api/notify/debug',adm,{action:'newday'}); await sleep(1200);
  ok(pushes.length===n0,'NOTIFY=0: nothing is sent at all');
  t1.close();
  await stop(); await start(adm.id,{NOTIFY_TEST:''});
  ok((await req('/api/notify/debug',adm)).status!==200||!(await req('/api/notify/debug',adm)).data?.outbox,'the test-only debug route does not exist without NOTIFY_TEST=1');
  ok(pushes.every(p=>!p.err),'every message the push service got decrypted cleanly',pushes.filter(p=>p.err).map(p=>p.err));
  } finally { await stop(); svc.close(); }
}

(async()=>{ await partA(); if(process.env.NOTIFY_PART_A_ONLY!=='1') await partB(); console.log('test_notify_server.js: '+pass+' checks passed'); })()
  .catch(e=>{ console.error(e); console.error(log.slice(-3000)); process.exitCode=1; })
  .finally(async()=>{ await stop(); try{ fs.rmSync(temp,{recursive:true,force:true}); }catch(_){} setTimeout(()=>process.exit(process.exitCode||0),200); });
