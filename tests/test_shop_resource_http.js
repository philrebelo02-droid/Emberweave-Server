'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-shop-res-')), dbFile=path.join(dir,'db.json');
const root=path.join(__dirname,'..'), file=process.env.AUD_SERVER||'server.js';
const cents=[20,20,30,30,50,50,100,100];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
let port,base,child,errors='';
async function start(){
  child=spawn(process.execPath,[file],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,
    PORT:String(port),DB_FILE:dbFile,DB_STORE:'',DATABASE_URL:'',NODE_ENV:'test',ALLOW_NEW_GUESTS:'1',REG_PER_MIN:'1000',
    REG_ACCOUNTS_PER_IP:'1000',SERVER_SECRET:'shop-res-fixture'}});
  child.stderr.on('data',d=>{errors=(errors+d).slice(-2000);});
  for(const t=Date.now();Date.now()-t<30000&&child.exitCode===null;){try{if((await fetch(base+'/health')).ok)return;}catch(e){}await sleep(75);}
  throw Error('fixture did not start: '+errors);
}
async function stop(){if(!child)return;if(child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}child=null;}
async function call(route,who,payload){
  const r=await fetch(base+route,{method:payload?'POST':'GET',headers:{'content-type':'application/json','x-token':who?.token||''},body:payload?JSON.stringify(payload):undefined});
  return r.json();
}
async function edit(fn){await sleep(350);await stop();const db=JSON.parse(fs.readFileSync(dbFile));fn(db);fs.writeFileSync(dbFile,JSON.stringify(db));await start();}
const quote=(who)=>call('/api/ledger',who);
const buy=(who,rid,q,what='res')=>call('/api/shop/buy',who,{what,requestId:rid,quote:q});
(async()=>{
  port=await freePort();base='http://127.0.0.1:'+port;await start();
  const players=[];
  for(const name of ['FreshRes','PatronRes','PoorRes']){
    const r=await call('/api/register',null,{name,pass:'Fixture123'});assert(r.token,JSON.stringify(r));
    const who={id:r.profile.id,token:r.token};await quote(who);players.push(who);
  }
  const [fresh,richer,poor]=players;
  await edit(db=>{
    for(const p of players){
      const led=db.users[p.id].led;led.gems=1000;led.gold=0;led.acad={lv:{academy:0},res:{},learn:{},incAt:Date.now()};
    }
    db.users[richer.id].led.px=99000000;
    db.users[richer.id].led.patron={v:1,base:30000,prestiged:true,edpBase:750000};
    db.users[poor.id].led.gems=19;
  });
  const q=(await quote(fresh)).shop.res;
  assert.equal(q?.each,10,'v1565: commander level 1 gives 10 of each (1% of the level-1 Academy cost, minimum 10)');assert.equal(q.max,4);
  assert.equal((await buy(poor,'poor',(await quote(poor)).shop.res)).code,'shop_res_diamonds');
  const stale=await buy(fresh,'stale',{...q,used:1});
  assert.equal(stale.code,'shop_res_quote_changed');assert.equal((await quote(fresh)).gems,1000);
  const first=await buy(fresh,'first',q);
  assert(first.ok,JSON.stringify(first).slice(0,220));
  assert.deepEqual(first.got.res,{iron:10,crystal:10,silver:10,coal:10});
  assert.equal(first.cost,20);assert.equal(first.ledger.gems,980);
  await edit(()=>{});assert.deepEqual(await buy(fresh,'first',q),first,'original purchase receipt survives restart');
  assert.equal((await quote(fresh)).shop.res.used,1);
  const actual=[];
  for(let i=1;i<4;i++){const r=await buy(fresh,'fresh-'+i,(await quote(fresh)).shop.res);assert(r.ok,JSON.stringify(r).slice(0,220));actual.push(r.cost);}
  assert.deepEqual(actual,[20,30,30]);
  assert.equal((await buy(fresh,'past-cap')).code,'shop_res_daily_cap');
  const rich=(await quote(richer)).shop, actualRich=[];
  assert.equal(rich.res.max,8,'EDP gives no extra buys');assert.equal(rich.goldAmount,55100);
  for(let i=0;i<8;i++){
    const r=await buy(richer,'rich-'+i,(await quote(richer)).shop.res);
    assert(r.ok,JSON.stringify(r).slice(0,220));actualRich.push(r.cost);
    assert.deepEqual(r.got.res,Object.fromEntries(['iron','crystal','silver','coal'].map(k=>[k,rich.res.each])));
  }
  assert.deepEqual(actualRich,cents);assert.equal((await buy(richer,'rich-past-cap')).code,'shop_res_daily_cap');
  const gold=await buy(richer,'gold',null,'gold');assert(gold.ok,JSON.stringify(gold).slice(0,220));
  assert.equal(gold.cost,20);assert.equal(gold.gold,rich.goldAmount*(gold.doubled?2:1));
  assert.equal(gold.ledger.shop.res.used,8,'gold buy uses its own counter');
  assert.equal(gold.ledger.shop.gold,1);
  await edit(db=>{db.users[richer.id].led.shop.day='2000-01-01';});
  const reopened=(await quote(richer)).shop;
  assert.equal(reopened.res.used,0);assert.equal(reopened.res.cost,20);assert.equal(reopened.gold,0);
  console.log('Resource shop debits gems, grants all four minerals, replays receipts and resets independent daily caps; Gold quote and payout agree');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
