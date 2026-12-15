'use strict';
/* v1533: the Arena shop buys through the daily-shop buy (dshopBuy, shared by Market / Arena / Spire / Shady). The rules this test guarded
   for the old Arena list still hold: a reply for a previous account cannot change the new wallet; a lost reply is retried with the SAME
   requestId by the same account; another account never shares it; a tap while a buy is out cannot buy twice; a buy settles after the
   player left the shop without repainting the closed shop. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('const DSHOP_SCREEN='),b=html.indexOf('/* the War Chest stays',a);assert(a>=0&&b>a,'daily shop code found');
const calls=[],receipts=new Map();let adopted=0,saved=0,draws=0,id=0,busy=false,active=true;
const c=vm.createContext({ACC:{id:'one',token:'token-one'},G:{arenaCoins:1000},
  document:{getElementById:k=>k==='arenaShop'?{classList:{contains:x=>x==='active'&&active}}:null},
  uiIcon:()=>'',hudIcon:()=>'',heroFrag:()=>0,t:k=>k,marketNumber:n=>String(n),escapeHTML:s=>s,HERO_TYPES:{grosk:{name:'Grosk'}},heroIcon:()=>'',
  api:(...r)=>new Promise(resolve=>calls.push({r,resolve})),
  shopRid(k){if(!receipts.has(k))receipts.set(k,'rid'+(++id));return receipts.get(k);},shopRidDone(k,r){if(!(r&&(r.error==='offline'||r.storageFailed)))receipts.delete(k);},
  async shopOnce(fn){if(busy)return;busy=true;try{await fn();}finally{busy=false;}},
  bannerMsg(){},langMsg:x=>x,adoptLedger(){adopted++;},saveG(){saved++;},updateHubChrome(){},glyphV2Sync(){},academySync(){}});
vm.runInContext(html.slice(a,b)+';this.dshopSet=dshopSet;this.dshopBuy=dshopBuy;',c);
c.dshopRender=()=>{draws++;}; c.dshopCard=()=>({nm:'x'});
const stock=()=>({shop:'arena',day:'2026-12-15',nextReset:Date.now()+3600000,slots:[{s:'f1',k:'hero',hero:'grosk',qty:5,pay:'coins',price:500,left:10,limit:10,sig:'f1:hero:grosk',fixed:true}]});
(async()=>{
  c.dshopSet('arena',stock());const first=c.dshopBuy('arena',0);
  assert.equal(calls.length,1,'the buy is sent');assert.equal(calls[0].r[0],'/api/shops/buy');assert.equal(calls[0].r[2].slot,'f1');assert.equal(calls[0].r[2].sig,'f1:hero:grosk');
  c.ACC.id='two';c.ACC.token='token-two';c.G={arenaCoins:1000};calls[0].resolve({ok:true,ledger:{}});await first;
  assert.equal(adopted,0,'old account receipt cannot change the new wallet');
  c.dshopSet('arena',stock());const lost=c.dshopBuy('arena',0);calls[1].resolve({error:'offline'});await lost;
  c.dshopSet('arena',stock());const retry=c.dshopBuy('arena',0);
  assert.equal(calls[2].r[2].requestId,calls[1].r[2].requestId,'same-account retry reuses the receipt');
  assert.notEqual(calls[0].r[2].requestId,calls[1].r[2].requestId,'different accounts do not share a pending receipt');
  await c.dshopBuy('arena',0);assert.equal(calls.length,3,'a tap while a buy is out cannot duplicate it');
  active=false;const before=draws;calls[2].resolve({ok:true,ledger:{}});await retry;
  assert.equal(adopted,1,'same-account purchase still settles after leaving');assert.equal(saved,1);assert.equal(draws,before,'a closed shop is not repainted');
  console.log('Arena shop retries and results stay with the buyer without repainting a closed shop');
})().catch(e=>{console.error(e);process.exitCode=1;});
