'use strict';
// v1548 (Phil 16 Dec 2026 ~13:45 ET, verbatim): "Mines dont use daily attack chances unless you are attacking another players mine. If you are
// marching to an empty mine and a player arrives first you fight them for the mine. You cannot attack a guild members mine, if you march to an
// empty mine and a guild member arrives first you get sent back home when you arrive to the mine without fighting"
// A real server, real marches (short fixture trips: WORLD_MINE_TEST_MS out / home, WORLD_MINE_TEST_GATHER_MS at the mine), a restart while
// marches are in flight:
//   1. a march to an empty mine spends no daily attack;
//   2. a march at a mine another player holds spends 1 (in the start's own save), a replay of the same request spends nothing more, a recall
//      before it lands gives it back, and a player with none left is refused;
//   3. an attacker that lands after a restart fights the holder (a real fight, replay in the receipt) - no second attack spent;
//   4. a race to an empty mine lost to another player = a fight on arrival, no daily attack spent by either side;
//   5. a race lost to a guild member = sent home on arrival, no fight, no HP lost, a notice (turned 'guild', named) - no attack spent;
//   6. a guild member's mine is refused at send; the mine card's holder answer greys it (ally) / shows Attack (enemy);
//   7. the page: the mail kinds, the notice, the 15 languages + en-XA patch note.
// Asserts, exits non-zero.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const {spawn}=require('node:child_process');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-minerules-1216-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0;
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,500):''));P++;console.log('  ok   '+n);};
const MS=3000, GATHER=40000;
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'0',SERVER_SECRET:'minerules-1216',
      WORLD_MINE_TEST_MS:String(MS),WORLD_MINE_TEST_GATHER_MS:String(GATHER),MINE_LAND_TICK_MS:'200',ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+45000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await d; await sleep(200); }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.54.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); return {status:r.status,data:await r.json()}; }
async function register(name,i){ const p={name,ip:'10.54.0.'+i}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
const edit=async(fn,admin)=>{ await sleep(400); await stop(); const w=JSON.parse(fs.readFileSync(db)); fn(w); fs.writeFileSync(db,JSON.stringify(w)); await start(admin); };
const KEYS=['vael','sylthaine','vireo','brannus','mirelle','kharos','umbris','lumi'];

// ---------------- the page + packs (no server) ----------------
{
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8'), SRC=fs.readFileSync(path.join(root,'server.js'),'utf8');
  ok(/guildFirst:\['mine\.guild_first','mine\.guild_first_body'\],beaten:\['mine\.beaten','mine\.beaten_body'\],pushedOut:\['mine\.pushed_out','mine\.pushed_out_body'\]/.test(html),'the Mines mail has the three sent-home reports (guild member first, beaten, pushed out)');
  ok(/r\.turned==='guild'\?'guildFirst':r\.turned==='beaten'\?'beaten':r\.turned==='lost'\?'pushedOut'/.test(html)&&/if\(r\.turned\)\{ const f=MINE_MAIL_FORMATS\[kind\]; try\{ marchReport\(/.test(html),'a turned march mails its report and shows a short notice');
  ok(/row\.kind!=='mine'\|\|!\(row\.mineGone\|\|row\.turned\)/.test(html),'the march sync turns a squad sent home at the mine back at once');
  ok(/api\('\/api\/world\/mine\/holder\?mineId='/.test(html)&&/if\(r\.held\.ally\)\{ send\.disabled=true;/.test(html)&&/send\.onclick=\(\)=>\{ if\(send\.disabled\) return;/.test(html),'the mine card greys the button on a guild member\'s mine and says Attack on another player\'s');
  ok(/if\(atk\)\{ pvpDayOf\(me\)\.n\+\+; march\.atk=atk; \}/.test(SRC)&&/'world-mine':\{related:true,fields:null\}/.test(SRC),'the start spends the attack in its own save; a landing saves every player it changes in one commit');
  const EN=JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8'));
  const keys=['mine.guild_first','mine.guild_first_body','mine.beaten','mine.beaten_body','mine.pushed_out','mine.pushed_out_body','mine.held_ally','mine.held_enemy','mine.ally_holds','mine.attack_held','err.a_guild_member_holds_that_mine','err.no_attacks_left_today_attacking_a'];
  ok(keys.every(k=>EN[k]),'English has every new line');
  const CODES=['es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
  for(const c of CODES){ const L=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8')); assert.ok(keys.every(k=>L[k]&&L[k]!==EN[k]),c+' lacks a v1548 line'); }
  ok(true,'all 15 languages have every new line');
  ok(!/other game|another game/i.test(keys.map(k=>EN[k]).join(' ')),'no new line names another game');
  const notes=JSON.parse(fs.readFileSync(path.join(root,'patchnotes.json'),'utf8')).patches, n=notes.find(x=>x.ver==='1.9.113');
  ok(n&&notes.indexOf(n)>=0&&n.items.length===3,'patch note 1.9.113 (v1565; was 1.9.90 on the unshipped v1548) is in the notes, three items');   /* v1574: 1.9.123 pushed it past the newest 10 - the window check aged out */
  const tpl=t=>{ let i=0; return t.replace(/\{[^{}]*\}|<[^>]*>|&#?\w+;|\d+(?:\.\d+)?/g,m=>('{<&'.includes(m[0])?m:'{'+(i++)+'}')); };
  for(const c of CODES.concat(['en-XA'])){ const C=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.content.json'),'utf8')); for(const t of [n.title,...n.items]) assert.ok(C[tpl(t)],c+' lacks the 1.9.113 line '+t); }
  ok(true,'the 1.9.113 note is in all 15 languages + en-XA');
  const src=JSON.parse(fs.readFileSync(path.join(root,'patchnotes-sources.json'),'utf8')).patches.find(x=>x.ver==='1.9.113');
  ok(src&&src.releases==='v1565','patchnotes-sources: 1.9.113 releases v1565');
}

(async()=>{
  await start(); const admin=await register('MrAdmin',11);
  const A=await register('MrAlda',12), A2=await register('MrAldaMate',13), E1=await register('MrEnemyOne',14), E2=await register('MrEnemyTwo',15), X=await register('MrNoAtk',16);
  await stop(); await start(admin.id);
  for(const u of [A,A2,E1,E2,X]){ const r=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:KEYS,heroKeys:KEYS,px:900000,heroXp:900000}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); }
  const g=(await req('/api/guild/create',A,{name:'Mine Keepers'})).data.guild; ok(!!g,'a guild');
  await edit(w=>{ w.users[A2.id].guildId=g.id; w.guilds[g.id].members.push(A2.id); },admin.id);
  const mines=async p=>{ const r=await req('/api/world/mines',p); assert.equal(r.data.ok,true,JSON.stringify(r.data)); return r.data; };
  const field=(await mines(A)).nodes.filter(n=>n.level===1); for(const p of [A2,E1,E2,X]) await mines(p);
  ok(field.length>=5,'level 1 mines to work with: '+field.length);
  const [N1,N2,N3,N4]=field;
  const holder=async(p,n)=>(await req('/api/world/mine/holder?mineId='+encodeURIComponent(n.id),p)).data;
  const left=async p=>(await holder(p,N4)).attacksLeft;
  const send=(p,n,heroIds,rid)=>req('/api/world/mine/start',p,{mineId:n.id,heroIds,requestId:rid});
  const resolve=(p,id,rid)=>req('/api/world/mine/resolve',p,{marchId:id,requestId:rid});
  const landed=async(s)=>{ await sleep(Math.max(0,s.depart+s.travel-Date.now())+900); };

  // 1. an empty mine spends nothing
  const e1Left=await left(E1);
  const s1=(await send(E1,N1,['vael','sylthaine','vireo','brannus','mirelle'],'e1-n1')).data;
  ok(s1.ok===true&&s1.attack===false,'a march to an empty mine is not an attack',s1);
  ok(await left(E1)===e1Left,'and spends no daily attack ('+e1Left+' left before and after)');
  await landed(s1);
  { const h=await holder(A,N1); ok(h.held&&h.held.name==='MrEnemyOne'&&h.held.ally===false,'the squad landed: the mine card says another player holds it',h); }

  // 2. a mine another player holds spends 1; a replay spends nothing more; a recall before landing gives it back; none left = refused
  const aLeft=await left(A);
  const s2=(await send(A,N1,['vael'],'a-n1-atk')).data;
  ok(s2.ok===true&&s2.attack===true,'a march at a mine another player holds is an attack',s2);
  ok(await left(A)===aLeft-1&&s2.attacksLeft===aLeft-1,'it spends exactly 1 daily attack ('+aLeft+' -> '+(aLeft-1)+')');
  const s2b=(await send(A,N1,['vael'],'a-n1-atk')).data;
  ok(s2b.ok===true&&s2b.marchId===s2.marchId,'the same request again answers the same march');
  ok(await left(A)===aLeft-1,'and does not spend a second attack');
  const a2Left=await left(A2);
  const s3=(await send(A2,N1,['lumi'],'a2-n1-atk')).data; ok(s3.ok===true&&s3.attack===true&&await left(A2)===a2Left-1,'a second attacker spends 1 too',s3);
  const rc=(await req('/api/world/mine/recall',A2,{marchId:s3.marchId,requestId:'a2-n1-rc'})).data;
  ok(rc.ok&&rc.recalled&&rc.granted===0,'recalled before it reaches the mine',rc);
  ok(await left(A2)===a2Left,'a recall before landing gives the attack back (as a castle attack)');
  // a restart with A's attack in flight; X has used every attack today
  let dayKey=null;
  await edit(w=>{ dayKey=w.users[A.id].pvpDay.k; w.users[X.id].pvpDay={k:dayKey,n:999,gold:0,coins:0,extra:0}; },admin.id);
  ok(!!dayKey,'(restart while the attack march is on its way)');
  const xr=(await send(X,N1,['vael'],'x-n1')).data;
  ok(xr.ok!==true&&xr.error==='No attacks left today. Attacking a mine another player holds uses one.','no daily attack left: a mine another player holds is refused',xr);
  const xe=(await send(X,N4,['vael'],'x-n4')).data;
  ok(xe.ok===true&&xe.attack===false,'the same player can still march to an empty mine (no attack needed)',xe);

  // 3. the attacker lands (after the restart) and fights the holder
  await sleep(Math.max(0,s2.depart+s2.travel-Date.now())+1200);
  const r2=(await resolve(A,s2.marchId,'a-n1-res')).data;
  ok(r2.ok===true&&r2.recalled===true&&(r2.turned==='beaten'),'the attacker fought the holder on landing and lost (1 hero against 5): sent home with nothing',r2);
  ok(r2.granted===0&&r2.replay&&Array.isArray(r2.replay.snaps)&&Array.isArray(r2.replay.foe)&&r2.replay.foe.length===5&&r2.by==='MrEnemyOne','a real fight against the holder\'s five heroes, with a replay and the holder named');
  ok(await left(A)===aLeft-1,'the fight spent no second attack');
  { const h=await holder(A2,N1); ok(h.held&&h.held.name==='MrEnemyOne','the holder keeps the mine',h); }
  { const again=(await resolve(A,s2.marchId,'a-n1-res2')).data; ok(again.turned==='beaten'&&again.granted===0,'a later read answers the same result'); }

  // 4. a race for an empty mine lost to another player: a fight on arrival, no attack spent
  const aBefore=await left(A), e2Before=await left(E2);
  const s4=(await send(A,N2,['sylthaine','vireo','brannus','mirelle','kharos'],'a-n2')).data;
  await sleep(300);
  const s5=(await send(E2,N2,['vael'],'e2-n2')).data;
  ok(s4.ok&&s4.attack===false&&s5.ok&&s5.attack===false,'both marched to an EMPTY mine: neither is an attack',[s4,s5]);
  await landed(s5); await sleep(400);
  const r5=(await resolve(E2,s5.marchId,'e2-n2-res')).data, r4=(await resolve(A,s4.marchId,'a-n2-res')).data;
  const fought=(r5.turned==='beaten'&&r5.replay)||(r4.ok===false&&(await holder(A,N2)).held?.name==='MrEnemyTwo');
  ok(fought,'the later arrival fought the player who got there first',{r5,r4});
  ok(r5.turned==='beaten'&&r5.by==='MrAlda'&&r5.granted===0,'(1 hero against 5: the newcomer lost and was sent home)',r5);
  ok(await left(A)===aBefore&&await left(E2)===e2Before,'no daily attack spent by either side (they marched to an empty mine)');
  { const h=await holder(E2,N2); ok(h.held&&h.held.name==='MrAlda','the first squad keeps the mine',h); }

  // 5. a race lost to a guild member: sent home on arrival, no fight, a notice
  const a2b=await left(A2), aB2=await left(A);
  const s6=(await send(A2,N3,['vael','sylthaine'],'a2-n3')).data;
  await sleep(300);
  const s7=(await send(A,N3,['umbris'],'a-n3')).data;
  ok(s6.ok&&s6.attack===false&&s7.ok&&s7.attack===false,'two guild members march to the same empty mine',[s6,s7]);
  await landed(s7); await sleep(400);
  const marches=(await req('/api/world/marches',A)).data.marches, row=marches.find(m=>m.id===s7.marchId);
  ok(row&&row.turned==='guild'&&row.phase==='returning','the march list shows the squad turned home (turned guild)',row);
  const r7=(await resolve(A,s7.marchId,'a-n3-res')).data;
  ok(r7.ok&&r7.recalled&&r7.turned==='guild'&&r7.by==='MrAldaMate','sent home on arrival: a guild member got there first (named in the notice)',r7);
  ok(!r7.replay&&!(r7.injuries&&r7.injuries.length)&&r7.granted===0,'no fight, no HP lost, nothing mined');
  ok(row.homeAt-row.arriveAt>=MS-50&&row.homeAt-Date.now()<MS+1500,'the trip home is the trip back from the mine');
  ok(await left(A)===aB2&&await left(A2)===a2b,'no daily attack spent');
  { const h=await holder(A,N3); ok(h.held&&h.held.name==='MrAldaMate'&&h.held.ally===true,'the guild member holds it (the card shows a guild member\'s mine)',h);
    const he=await holder(E1,N3); ok(he.held&&he.held.ally===false,'to another player it is an enemy-held mine',he); }

  // 6. a guild member's mine is refused at send
  const s8=(await send(A,N3,['lumi'],'a-n3-again')).data;
  ok(s8.ok!==true&&s8.error==="A guild member holds that mine. Guild members cannot attack each other's mines."&&s8.errCode==='a_guild_member_holds_that_mine','a march at a guild member\'s mine is refused (coded message)',s8);
  ok(await left(A)===aB2,'a refusal spends nothing');

  // restart again: everything above is on disk
  await edit(()=>{},admin.id);
  { const h=await holder(A,N3); ok(h.held&&h.held.name==='MrAldaMate','after a restart the holder is the same',h);
    const r=(await resolve(A,s7.marchId,'a-n3-res3')).data; ok(r.turned==='guild','and the sent-home result is kept'); }
  console.log('test_mine_rules_1216.js: '+P+' checks passed, 0 failed');
  await stop(); try{ fs.rmSync(temp,{recursive:true,force:true}); }catch(_){}
})().catch(async e=>{ console.error(e); console.error(log); await stop(); process.exit(1); });
