// v1097 - sweep 9 Oct (real server on a free port + temp DB, plus static client checks):
//  #19 the Market sells only the server's stock (v1533: the daily Market, /api/shops/state/market), stable through the day and across a restart;
//      a buy for an item the slot does not hold is refused with nothing spent; a slot sells once (SOLD);
//  #7  /api/hero/summon-table serves the summon cost and stars /api/hero/summon uses (Brannus: 80 fragments, 3 stars), and the client reads it;
//  #14 (static) the client claims the hourly bonus-stage fragments (/api/bonus/claim) from the result card and the bonus picker;
//  #8  (static) "Wish Again x10" after a Mythical x10 repeats the Mythical pool.
// Asserts (non-zero exit). Control: AUD_SERVER=<pre-fix server copied into the repo root> must FAIL.
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), srvFile=process.env.AUD_SERVER||'server.js', dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-sh1097-'));
const dbFile=path.join(dir,'db.json');
let port,base,child,token,id,pass=0,missed=[];
const ok=(c,m)=>{ if(process.env.AUD_SERVER&&!c){ missed.push(m); return; } assert(c,m); pass++; console.log('  ok '+m); };
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=spawn(process.execPath,[srvFile],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile},stdio:'ignore',windowsHide:true});
  for(const _t0=Date.now();Date.now()-_t0<60000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok)return; }catch(_){} await delay(100);}   /* 11 Nov: a 60 s deadline, not an iteration count */ throw Error('no start'); }
async function stop(){ if(!child)return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); }   /* 11 Nov: until it has exited (the port is free) */ child=null; }
async function call(route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function editDB(fn){ await delay(400); await stop(); const db=disk(); fn(db.users[id]); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
const led=async()=>{ const l=(await call('/api/ledger')).data; return l.ledger||l; };
(async()=>{ try{
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const g=await call('/api/guest',{deviceId:'sh1097-'+Date.now()}); token=g.data.token; id=g.data.profile.id; await call('/api/ledger');
  await editDB(u=>{ u.led.px=113200; u.led.gold=1000000; u.led.gems=10000; });
  const NOT_SOLD=['konwu','grosk','vulmar','aureth','hurne','hollow'], HB=Object.keys(require(path.join(root,'server/sim.js')).HERO_BASE);
  // ---- #19 the Market sells only the server's stock (v1533: the daily Market - one stock a game day per player, one-time buys)
  const o1=(await call('/api/shops/state/market')).data.shop||{};
  const offers=Array.isArray(o1.slots)?o1.slots:[];
  ok(offers.length>=6&&offers.every(o=>o.left===1&&o.price>0&&o.sig&&(o.k!=='hero'||(HB.includes(o.hero)&&!NOT_SOLD.includes(o.hero)))),
    'the server lists today\'s Market stock, no unsold hero ('+offers.map(o=>o.s+':'+(o.hero||o.key||o.k)+'@'+o.price).join(' ')+')');
  const o2=(await call('/api/shops/state/market')).data.shop; await editDB(()=>{}); const o3=(await call('/api/shops/state/market')).data.shop;
  ok(o2.slots.map(x=>x.sig).join()===offers.map(x=>x.sig).join()&&o3.slots.map(x=>x.sig).join()===offers.map(x=>x.sig).join(),'the stock stays the same through the day, across a restart');
  const o=offers.find(x=>x.k==='hero'&&x.pay==='gold')||offers.find(x=>x.pay==='gold'), other=offers.find(x=>x.s!==o.s);
  const l0=await led();
  const bad=await call('/api/shops/buy',{shop:'market',slot:o.s,sig:other.sig,requestId:'sh-off'});
  const l1=await led();
  ok(bad.data.ok===false&&l1.gold===l0.gold&&l1.gems===l0.gems,'a buy naming an item the slot does not hold is refused, nothing spent ('+(bad.data.error||'SOLD')+')');
  const buy=await call('/api/shops/buy',{shop:'market',slot:o.s,sig:o.sig,qty:99,price:1,requestId:'sh-buy0'});
  const l2=await led();
  ok(buy.data.ok===true&&buy.data.cost===o.price&&l1.gold-l2.gold===o.price&&(o.k!=='hero'||((l2.frags||{})[o.hero]|0)-((l1.frags||{})[o.hero]|0)===o.qty),'slot '+o.s+' sells at its own quantity and price, whatever the client sends ('+(buy.data.error||o.qty+' for '+o.price)+')');
  const again=await call('/api/shops/buy',{shop:'market',slot:o.s,sig:o.sig,requestId:'sh-buy0b'});
  ok(again.data.ok===false&&(await led()).gold===l2.gold,'the same slot does not sell twice ('+(again.data.error||'SOLD')+')');
  const o4=(await call('/api/shops/state/market')).data.shop;
  ok(o4.slots.find(x=>x.s===o.s).left===0&&o4.slots.find(x=>x.s===other.s).left===1,'the view marks the bought slot as sold');
  // ---- #7 summon table
  const st=(await call('/api/hero/summon-table')).data, t=st.table||{};
  ok(t.brannus&&t.brannus.cost===80&&t.brannus.stars===3&&t.tick&&t.tick.cost>0&&Object.keys(t).length===HB.length,'the summon table serves Brannus at 80 fragments and 3 stars, one row per hero ('+JSON.stringify(t.brannus)+')');
  await editDB(u=>{ u.led.frags=u.led.frags||{}; u.led.frags.brannus=30; delete u.led.unlocked.brannus; delete u.led.hero.brannus; });
  const s30=await call('/api/hero/summon',{heroKey:'brannus',requestId:'sh-s30'});
  ok(s30.data.ok===false&&/Need 80/.test(s30.data.error||''),'the summon route charges what the table says (30 is refused: '+(s30.data.error||'summoned')+')');
  await editDB(u=>{ u.led.frags.brannus=80; });
  const s80=await call('/api/hero/summon',{heroKey:'brannus',requestId:'sh-s80'}); const l3=await led();
  ok(s80.data.ok===true&&((l3.hero||{}).brannus||{}).stars===3,'at 80 Brannus is summoned at the table\'s 3 stars ('+(s80.data.error||JSON.stringify((l3.hero||{}).brannus))+')');
  // ---- static: the client
  if(!process.env.AUD_SERVER){
    const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
    ok(/api\('\/api\/hero\/summon-table','GET'\)/.test(html)&&/function summonCost\(key\)\{ const s=SUMMON_SRV&&SUMMON_SRV\[key\]; if\(s&&s\.cost>0\) return s\.cost\|0;/.test(html)&&/ewT\('hero\.summoned_at',\{hero:t\.name,stars:summonStars\(key\)\+uiIcon\('star-filled'\)\}\)/.test(html)
      &&JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8'))['hero.summoned_at']==='{hero} summoned at {stars}!',
      'the client reads the summon cost and stars from the server\'s table');
    ok(/api\('\/api\/shops\/state\/'\+name,'GET'\)/.test(html)&&/api\('\/api\/shops\/buy','POST',\{shop:name,slot:it\.s,sig:it\.sig,/.test(html),'the client shows the server\'s stock and buys by slot + signature (v1533)');
    ok(/apiOnce\('bonusclaim','\/api\/bonus\/claim',\{\}\)/.test(html)&&/CLAIM HOURLY FRAGMENTS/.test(html)&&/onclick="bonusHourlyClaim\(\)"/.test(html),'the client claims the hourly bonus fragments (result card + bonus picker)');
    ok(/\(pool==='myth'\?wishMyth10:pool==='gem'\?wishGem10:wishGold10\)\(\)/.test(html)&&!/\(pool==='gem'\?wishGem10:wishGold10\)\(\)/.test(html),'Wish Again x10 repeats the pool that was used, Mythical included');
  }
  if(missed.length){ missed.forEach(m=>console.error('FAIL',m)); process.exitCode=1; }
  console.log('test_shop_sweep_1097.js: '+pass+' checks passed, '+missed.length+' failed (server '+srvFile+')');
} catch(e){ console.error('FAIL',e&&e.stack||e); process.exitCode=1; } finally { await stop(); } })();
