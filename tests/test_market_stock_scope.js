'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const start=html.indexOf('let _marketFetch='), end=html.indexOf('function ensureMarket()',start);
assert(start>=0&&end>start);
let shown=true, redraws=0, saves=0;
const requests=[];
const ctx=vm.createContext({
  ACC:{token:'old'},G:{},state:'home',MARKET_REFRESH_MS:3600000,
  document:{getElementById:id=>id==='market'?{classList:{contains:k=>k==='active'&&shown}}:null},
  api(route,method){return new Promise((resolve,reject)=>requests.push({route,method,resolve,reject}));},
  rollMarket(){ctx.G.market={offers:[{kind:'shield'}]};},
  playerLevel:()=>10,
  saveG(){saves++;},
  renderMarket(){redraws++;}
});
vm.runInContext(html.slice(start,end),ctx);
const tick=()=>new Promise(setImmediate);
const stock=(hero,used)=>({ok:true,hour:2,today:{used,max:10},offers:[{i:0,hero,qty:1,pay:'gold',price:5}]});
(async()=>{
  ctx.marketSync();
  ctx.marketSync();
  assert.equal(requests.length,1,'one request per account and save');
  const old=ctx.G;
  ctx.ACC.token='new';
  ctx.G={};
  ctx.marketSync();
  assert.equal(requests.length,2,'new account can fetch even while the old one waits');
  assert.deepEqual([requests[1].route,requests[1].method],['/api/market/offers','GET']);
  requests[0].reject(new Error('old timeout'));
  await tick();
  ctx.marketSync();
  assert.equal(requests.length,2,'old failure does not clear the new account request');
  requests[1].resolve(stock('fresh',1));
  await tick();
  assert.equal(ctx.G.market.offers[0].hero,'fresh');
  assert.equal(ctx.G.market.offers[1].kind,'shield');
  assert.equal(redraws,1,'repaint an active Market even over a different base screen');
  assert.equal(old.market,undefined);
  ctx.marketSync();
  shown=false;
  ctx.ACC.token='';
  ctx.G={};
  requests[2].resolve(stock('logged-out stale',9));
  await tick();
  assert.equal(ctx.G.market,undefined,'signed-out state never gets the previous account stock');
  assert.equal(ctx.G.marketToday,undefined);
  assert.equal(saves,1);
  ctx.ACC.token='new';
  ctx.marketSync();
  requests[3].resolve(stock('background',2));
  await tick();
  assert.equal(ctx.G.market.offers[0].hero,'background');
  assert.equal(redraws,1,'do not draw or reopen a closed Market');
  assert.equal(saves,2);
  console.log('Market stock refresh follows the current account and visible Market');
})().catch(e=>{console.error(e);process.exitCode=1;});
