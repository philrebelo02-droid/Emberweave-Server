'use strict';
// v1571 MINE CAPTURE. Phil 1 Oct 2026 ~00:00 (verbatim, blueprint 04 - City Wall, "PHIL'S CAPTURE RULE"): "if an attacker kills a defender and the
// defender mined 60% of the resources, the attacker steals it. the attacker can then retreat from the mine after that to make sure they secure it".
// Phil 18 Dec 2026 07:1x ET: "Yes 1 oct rule".
// A real server, real marches (short fixture trips: WORLD_MINE_TEST_MS out / home, WORLD_MINE_TEST_GATHER_MS at the mine), restarts in flight:
//   1. win: the attacker beats the holder - the holder's mined-so-far (base, from the stored times) goes to the attacker; the holder is sent
//      home with 0 (receipt: lost N, by the attacker); the ore leaves the mine once; the attacker's retreat pays it once (+N captured);
//   2. restart mid-settle: the server stops before the attacker lands and starts after - the landing is settled once from the stored times;
//      another restart, a repeat of the same request and a second request at once never pay it twice (mine-pay record + stock unchanged);
//   3. loss: the attacker is beaten - no transfer, the holder mines on and is paid only what it mined;
//   4. a guild member's mine is still refused at send (no attack spent);
//   5. an empty mine: nothing to capture, and no daily attack used (v1565 rule kept);
//   6. the page: the mail texts (+N captured / lost N to name) and row summaries, 15 languages + en-XA patch note 1.9.120.
// Asserts, exits non-zero.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net'), vm=require('node:vm');
const {spawn}=require('node:child_process');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-minecapture-1571-')), db=path.join(temp,'world.json');
let proc,base,log='',P=0;
const ok=(c,n,x)=>{assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,600):''));P++;console.log('  ok   '+n);};
const MS=3000, GATHER=40000;
function freePort(){return new Promise((res,rej)=>{const s=net.createServer().on('error',rej).listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>res(n));});});}
async function start(admin=''){
  const port=await freePort(); base='http://127.0.0.1:'+port;
  proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DB_STORE:'',DB_FILE:db,PORT:String(port),ADMIN_IDS:admin,SIM_WORKERS:'0',SERVER_SECRET:'minecapture-1571',
      WORLD_MINE_TEST_MS:String(MS),WORLD_MINE_TEST_GATHER_MS:String(GATHER),MINE_LAND_TICK_MS:'200',ACCOUNT_AUTHORITY:'',GITHUB_BACKUP_TOKEN:'',REG_PER_MIN:'1000',REG_ACCOUNTS_PER_IP:'1000'}});
  log=''; proc.stderr.on('data',d=>{log=(log+d).slice(-6000);});
  for(const end=Date.now()+45000;Date.now()<end;){ if(proc.exitCode!==null) throw Error('server stopped: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await sleep(100); }
  throw Error('server did not boot '+log);
}
async function stop(){ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null||c.signalCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await d; await sleep(200); }
async function req(url,p,b){ const h={'x-forwarded-for':p?.ip||'10.71.0.9'}; if(p?.token) h['x-token']=p.token; if(b) h['content-type']='application/json';
  const r=await fetch(base+url,{method:b?'POST':'GET',headers:h,body:b?JSON.stringify(b):undefined}); return {status:r.status,data:await r.json()}; }
async function register(name,i){ const p={name,ip:'10.71.0.'+i}; const {data}=await req('/api/register',p,{name,pass:'localtest123'}); assert.ok(data.token,JSON.stringify(data)); return Object.assign(p,{token:data.token,id:data.profile.id}); }
let ADMIN='';
const readDb=()=>JSON.parse(fs.readFileSync(db));
const edit=async(fn,waitUntil=0)=>{ await sleep(400); await stop(); const w=readDb(); if(fn) fn(w); fs.writeFileSync(db,JSON.stringify(w)); if(waitUntil) await sleep(Math.max(0,waitUntil-Date.now())); await start(ADMIN); };
const KEYS=['vael','sylthaine','vireo','brannus','mirelle','kharos','umbris','lumi'];
const FIVE=['sylthaine','vireo','brannus','mirelle','kharos'];
const marchOf=(w,u,id)=>(w.users[u.id].worldMineMarches||[]).find(m=>m&&m.id===id);
const minePaid=(w,u,res)=>{ const a=w.users[u.id].led&&w.users[u.id].led.acad; return (a&&a.mineDay&&a.mineDay[res])|0; };   // the mine payout record (today)

// ---------------- the page + packs (no server; run after the server part, so a live build fails on the rule itself) ----------------
function pageChecks(){
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  const EN=JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8'));
  const keys=['mine.captured_line','mine.held_captured_body','mine.pushed_out_lost_body','mail.sum_captured','mail.sum_lost_to'];
  ok(keys.every(k=>EN[k]),'English has every new line');
  ok(EN['mail.sum_captured']==='+{n} captured'&&EN['mail.sum_lost_to']==='Lost {amt} to {name}','the row summaries read "+N captured" / "Lost N to name"');
  const CODES=['es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
  for(const c of CODES){ const L=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'));
    for(const k of keys){ assert.ok(L[k]&&L[k]!==EN[k],c+' lacks '+k); for(const v of (EN[k].match(/\{\w+\}/g)||[])) assert.ok(L[k].includes(v),c+' '+k+' lacks '+v); } }
  ok(true,'all 15 languages have every new line, with every {value}');
  ok(!/other game|another game/i.test(keys.map(k=>EN[k]).join(' ')),'no new line names another game');
  // the mail text + row summary, run from the page's own functions
  const grab=(a,b)=>{ const i=html.indexOf(a); assert.ok(i>=0,'missing '+a); const j=html.indexOf(b,i); assert.ok(j>i,'missing '+b); return html.slice(i,j); };
  const ctx={EN,console,Object,String,Number,Math,JSON,Array,
    ewT:(k,v)=>String(EN[k]||k).replace(/\{(\w+)\}/g,(_,n)=>v&&v[n]!=null?String(v[n]):''),mnResIcon:()=>'*',mnResName:r=>r==='crystal'?'Voidglass':r,
    mineLabel:x=>'Lv '+(x.level||1)+' '+x.res+' mine',langErrNote:()=>{},langMsg:x=>x,MAIL_ICON_RE:/^\s*(\{i:[stuha]:[a-zA-Z0-9-]+\})\s*/,mineLegacyMailSource:()=>null};
  vm.createContext(ctx);
  vm.runInContext(grab('const MINE_MAIL_FORMATS={','/* v1536: the Mines-tab report')+grab('function mineMailText(','function addMineResultMail(')
    +grab('function mailRowParts(','/* v1538: the Mail window')+';this.mineMailText=mineMailText;this.mailRowParts=mailRowParts;',ctx);
  const row=mt=>ctx.mailRowParts({mineText:mt},'mines',ctx.mineMailText(mt)).sum;
  const atk={res:'crystal',kind:'retreatHauled',amount:65,extra:'',level:1,cap:52,by:'MrHolder'};
  ok(/52/.test(ctx.mineMailText(atk).body)&&/MrHolder/.test(ctx.mineMailText(atk).body),'attacker mail body names the captured amount and the beaten player',ctx.mineMailText(atk).body);
  ok(row(atk).includes('+52 captured'),'attacker mail row shows "+52 captured"',row(atk));
  const held={res:'crystal',kind:'held',amount:52,extra:'',level:1,cap:52,by:'MrHolder'};
  ok(/52/.test(ctx.mineMailText(held).body)&&row(held)==='+52 captured','guardians held but the captured ore came home: body + row say so',[ctx.mineMailText(held).body,row(held)]);
  const lost={res:'crystal',kind:'pushedOut',amount:0,extra:'',level:1,lost:52,by:'MrAttacker'};
  ok(/52/.test(ctx.mineMailText(lost).body)&&/MrAttacker/.test(ctx.mineMailText(lost).body)&&/nothing/.test(ctx.mineMailText(lost).body),'holder mail body: lost 52 to MrAttacker, came home with nothing',ctx.mineMailText(lost).body);
  ok(row(lost)==='Lost * 52 to MrAttacker','holder mail row shows "Lost 52 to MrAttacker"',row(lost));
  const plain={res:'crystal',kind:'pushedOut',amount:0,extra:'',level:1};
  ok(ctx.mineMailText(plain).body===EN['mine.pushed_out_body'].replace('{mine}','Lv 1 crystal mine'),'nothing lost (pre-rule report): the old pushed-out text');
  ok(/lost:r\.lost\|0,by:r\.by/.test(html)&&/cap:r\.captured\|0,by:r\.capFrom/.test(html),'the receipts carry the amounts into the mail (holder: lost/by; attacker: captured/capFrom)');
  const notes=JSON.parse(fs.readFileSync(path.join(root,'patchnotes.json'),'utf8')).patches, n=notes.find(x=>x.ver==='1.9.120');
  ok(n&&notes.indexOf(n)>=0&&notes.indexOf(n)<10&&n.title==='Mines: beat a mine\'s holder and take what they mined','patch note 1.9.120 is among the newest notes',n);
  const tpl=t=>{ let i=0; return t.replace(/\{[^{}]*\}|<[^>]*>|&#?\w+;|\d+(?:\.\d+)?/g,m=>('{<&'.includes(m[0])?m:'{'+(i++)+'}')); };
  for(const c of CODES.concat(['en-XA'])){ const C=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.content.json'),'utf8')); for(const t of [n.title,...n.items]) assert.ok(C[tpl(t)],c+' lacks the 1.9.120 line '+t); }
  ok(true,'the 1.9.120 note is in all 15 languages + en-XA');
  const src=JSON.parse(fs.readFileSync(path.join(root,'patchnotes-sources.json'),'utf8')).patches.find(x=>x.ver==='1.9.120');
  ok(src&&src.releases==='v1571','patchnotes-sources: 1.9.120 releases v1571');
}

(async()=>{
  await start(); const admin=await register('MrAdmin',11); ADMIN=admin.id;
  const H=await register('MrHolder',12), AT=await register('MrAttacker',13), H2=await register('MrStrong',14), W=await register('MrWeakling',15),
    G1=await register('MrGuildOne',16), G2=await register('MrGuildTwo',17), E=await register('MrEmpty',18);
  await stop(); await start(admin.id);
  for(const u of [H,AT,H2,W,G1,G2,E]){ const r=await req('/api/admin/led-grant',admin,{userId:u.id,unlock:KEYS,heroKeys:KEYS,px:900000,heroXp:900000}); assert.equal(r.data.ok,true,JSON.stringify(r.data)); }
  const g=(await req('/api/guild/create',G1,{name:'Ore Friends'})).data.guild; ok(!!g,'a guild');
  await edit(w=>{ w.users[G2.id].guildId=g.id; w.guilds[g.id].members.push(G2.id); });
  const mines=async p=>{ const r=await req('/api/world/mines',p); assert.equal(r.data.ok,true,JSON.stringify(r.data)); return r.data; };
  const field=(await mines(H)).nodes.filter(n=>n.level===1); for(const p of [AT,H2,W,G1,G2,E]) await mines(p);
  ok(field.length>=4,'level 1 mines to work with: '+field.length);
  const [N1,N2,N3,N4]=field;
  const holder=async(p,n)=>(await req('/api/world/mine/holder?mineId='+encodeURIComponent(n.id),p)).data;
  const left=async p=>(await holder(p,N4)).attacksLeft;
  const send=(p,n,heroIds,rid)=>req('/api/world/mine/start',p,{mineId:n.id,heroIds,requestId:rid});
  const resolve=(p,id,rid)=>req('/api/world/mine/resolve',p,{marchId:id,requestId:rid});
  const recall=(p,id,rid)=>req('/api/world/mine/recall',p,{marchId:id,requestId:rid});
  const landed=async s=>{ await sleep(Math.max(0,s.depart+s.travel-Date.now())+900); };

  // ---- 1 + 2. WIN, with a restart across the landing ----
  const h1=(await send(H,N1,['vael'],'h-n1')).data;
  ok(h1.ok===true&&h1.attack===false,'the holder marches 1 hero to an empty mine (no attack)',h1);
  await landed(h1); await sleep(2500);   // it mines for a few seconds
  ok((await holder(AT,N1)).held?.name==='MrHolder','the holder holds the mine');
  const atLeft=await left(AT);
  const a1=(await send(AT,N1,FIVE,'at-n1')).data;
  ok(a1.ok===true&&a1.attack===true&&await left(AT)===atLeft-1,'the attacker sends 5 heroes at the held mine: 1 daily attack, spent at send',a1);
  // restart mid-settle: down before the attacker lands, up after it has landed
  let paidBefore=0;
  await edit(w=>{ paidBefore=minePaid(w,AT,N1.res); },a1.depart+a1.travel+1500);
  await sleep(1200);   // the land tick (200 ms) settles the landing from the stored times
  let want=0;
  { await stop(); const w=readDb(); const hm=marchOf(w,H,h1.marchId), am=marchOf(w,AT,a1.marchId);
    want=Math.min(hm.take,Math.floor(hm.haul*(am.reachAt-hm.reachAt)/hm.gatherFullMs));
    ok(want>0,'the holder had mined '+want+' when the attacker landed (base, from the stored times)');
    ok(hm.resolved&&hm.turned==='lost'&&hm.receipt.granted===0&&hm.receipt.lost===want&&hm.receipt.by==='MrAttacker','the holder was beaten: sent home with 0, its report says lost '+want+' to MrAttacker',hm.receipt);
    ok(am.captured===want&&am.capFrom==='MrHolder'&&am.minePvp&&am.minePvp.won&&am.minePvp.captured===want,'the attacker carries the '+want+' it captured (from MrHolder)',{captured:am.captured,capFrom:am.capFrom,minePvp:am.minePvp});
    ok((w.mineStock.used[N1.id]|0)===want,'the captured ore left the mine once (used = '+want+')',w.mineStock.used);
    ok(!w.mineStock.mining[h1.marchId]&&!!w.mineStock.mining[a1.marchId],'the holder\'s reservation is gone; the attacker holds and mines on');
    ok(minePaid(w,H,N1.res)===0,'the beaten holder was paid nothing'); }
  await start(admin.id); await sleep(800);
  { await stop(); const w=readDb(); ok(marchOf(w,AT,a1.marchId).captured===want&&(w.mineStock.used[N1.id]|0)===want,'another restart: the capture is not counted again'); await start(admin.id); }
  ok((await holder(H,N1)).held?.name==='MrAttacker','the attacker now holds the mine');
  ok(await left(AT)===atLeft-1,'no second attack spent');
  const hr=(await resolve(H,h1.marchId,'h-n1-res')).data;
  ok(hr.ok&&hr.turned==='lost'&&hr.granted===0&&hr.lost===want&&hr.by==='MrAttacker','the holder\'s page reads: pushed out, lost '+want+' to MrAttacker, 0 home',hr);
  await sleep(1500);
  // the attacker retreats to secure it - two requests at once
  const [ra,rb]=await Promise.all([recall(AT,a1.marchId,'at-n1-rc'),recall(AT,a1.marchId,'at-n1-rc2')]);
  const R=ra.data.captured!=null?ra.data:rb.data;
  ok(ra.data.ok&&rb.data.ok,'two retreat requests at once both answer',[ra.data,rb.data]);
  ok(R.captured===want&&R.capturedBase===want&&R.capFrom==='MrHolder','the retreat pays the captured '+want+' (no bonus: x1)',R);
  ok(R.won===true&&R.partial===true&&R.granted===R.mined+want,'granted = what this squad mined itself ('+R.mined+') + the captured '+want,R);
  const again=(await resolve(AT,a1.marchId,'at-n1-res3')).data;
  ok(again.granted===R.granted&&again.captured===want,'a later read answers the same receipt');
  await stop();
  { const w=readDb(); ok(minePaid(w,AT,N1.res)-paidBefore===R.granted,'the attacker\'s mine pay record grew by exactly '+R.granted+' (paid once)');
    ok((w.mineStock.used[N1.id]|0)===want+R.mined,'the mine gave up exactly the captured + the attacker\'s own ore');
    ok(minePaid(w,H,N1.res)===0,'the holder still has 0 from that hold'); }
  await start(admin.id);
  { const r=(await resolve(AT,a1.marchId,'at-n1-res4')).data; await stop(); const w=readDb();
    ok(r.granted===R.granted&&minePaid(w,AT,N1.res)-paidBefore===R.granted,'after a restart a new request pays nothing more'); await start(admin.id); }

  // ---- 3. LOSS: no transfer ----
  const s2=(await send(H2,N2,FIVE,'h2-n2')).data; ok(s2.ok&&s2.attack===false,'a strong holder (5 heroes) takes an empty mine');
  await landed(s2); await sleep(1500);
  const wLeft=await left(W);
  const w2=(await send(W,N2,['vael'],'w-n2')).data; ok(w2.ok&&w2.attack===true&&await left(W)===wLeft-1,'a weak attacker (1 hero) attacks it: 1 attack');
  await landed(w2); await sleep(600);
  const wr=(await resolve(W,w2.marchId,'w-n2-res')).data;
  ok(wr.ok&&wr.turned==='beaten'&&wr.granted===0&&!wr.captured&&wr.by==='MrStrong','the attacker lost: sent home with nothing, nothing captured',wr);
  ok((await holder(W,N2)).held?.name==='MrStrong','the holder keeps the mine and mines on');
  await sleep(1000);
  const hr2=(await recall(H2,s2.marchId,'h2-n2-rc')).data;
  ok(hr2.ok&&hr2.won===true&&hr2.captured===undefined&&hr2.granted===hr2.mined&&hr2.mined>0,'the holder retreats: paid only what it mined ('+hr2.mined+'), nothing captured either way',hr2);
  await stop();
  { const w=readDb(); ok((w.mineStock.used[N2.id]|0)===hr2.mined,'the mine gave up only the holder\'s own ore');
    ok(!marchOf(w,W,w2.marchId).captured&&!marchOf(w,H2,s2.marchId).captured,'no capture on either march'); }
  await start(admin.id);

  // ---- 4. a guild member's mine is still not attackable ----
  const s3=(await send(G1,N3,['vael'],'g1-n3')).data; ok(s3.ok&&s3.attack===false,'a guild member takes an empty mine');
  await landed(s3);
  const gLeft=await left(G2);
  const g3=(await send(G2,N3,FIVE,'g2-n3')).data;
  ok(g3.ok!==true&&g3.error==="A guild member holds that mine. Guild members cannot attack each other's mines.",'attacking a guild member\'s mine is refused',g3);
  ok(await left(G2)===gLeft,'and spends no attack');

  // ---- 5. an empty mine: nothing to capture, no attack used ----
  const eLeft=await left(E);
  const s4=(await send(E,N4,FIVE,'e-n4')).data;
  ok(s4.ok&&s4.attack===false&&await left(E)===eLeft,'an empty mine: no daily attack used',s4);
  await landed(s4); await sleep(800);
  const er=(await recall(E,s4.marchId,'e-n4-rc')).data;
  ok(er.ok&&er.captured===undefined&&er.granted===er.mined,'nothing to capture: paid only what it mined',er);
  ok(await left(E)===eLeft,'still no attack used');

  pageChecks();
  console.log('test_mine_capture_1571.js: '+P+' checks passed, 0 failed');
  await stop(); try{ fs.rmSync(temp,{recursive:true,force:true}); }catch(_){}
})().catch(async e=>{ console.error(e); console.error(log); await stop(); process.exit(1); });
