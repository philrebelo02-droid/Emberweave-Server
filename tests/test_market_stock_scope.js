'use strict';
/* v1533: the hourly Market is gone - every daily shop (Market, Arena, Spire, Shady) reads its stock through dshopSync(). The v1097 rules
   this test guarded still hold there: one request per account and save; a new account fetches at once even while the old one waits; an
   answer for a previous account (or a signed-out page) is dropped; only the visible shop is redrawn; a stock is never shown to another account. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const start=html.indexOf('const DSHOP_SCREEN='), end=html.indexOf('let _dshopTick=0;',start);
assert(start>=0&&end>start,'the daily shop sync code is in the page');
let shown=true, redraws=0, adopted=0;
const requests=[];
const ctx=vm.createContext({
  ACC:{token:'old'},G:{},
  document:{getElementById:id=>id==='market'?{classList:{contains:k=>k==='active'&&shown}}:null},
  api(route,method){return new Promise((resolve,reject)=>requests.push({route,method,resolve,reject}));},
  adoptLedger(){adopted++;},
  uiIcon:()=>'',
  dshopRender(){redraws++;}
});
vm.runInContext(html.slice(start,end)+';this.dshopGet=dshopGet;this.dshopSync=dshopSync;',ctx);
const tick=()=>new Promise(setImmediate);
const stock=hero=>({ok:true,shop:{shop:'market',day:'2026-12-15',nextReset:Date.now()+3600000,slots:[{s:'h1',k:'hero',hero,qty:10,pay:'gold',price:5,left:1,limit:1,sig:'h1:'+hero}]},ledger:{}});
(async()=>{
  ctx.dshopSync('market');
  ctx.dshopSync('market');
  assert.equal(requests.length,1,'one request per account and save');
  const old=ctx.G;
  ctx.ACC.token='new';
  ctx.G={};
  ctx.dshopSync('market');
  assert.equal(requests.length,2,'new account can fetch even while the old one waits');
  assert.deepEqual([requests[1].route,requests[1].method],['/api/shops/state/market','GET']);
  requests[0].reject(new Error('old timeout'));
  await tick();
  ctx.dshopSync('market');
  assert.equal(requests.length,2,'old failure does not clear the new account request');
  requests[1].resolve(stock('fresh'));
  await tick(); await tick();
  assert.equal(ctx.dshopGet('market').slots[0].hero,'fresh');
  assert.equal(redraws,1,'repaint an active shop');
  assert.equal(adopted,1,'the ledger that came with the stock is adopted');
  void old;
  ctx.dshopSync('market');
  shown=false;
  ctx.ACC.token='';
  ctx.G={};
  requests[2].resolve(stock('logged-out stale'));
  await tick(); await tick();
  assert.equal(ctx.dshopGet('market'),null,'signed-out state never gets the previous account stock');
  assert.equal(adopted,1);
  ctx.ACC.token='other';
  assert.equal(ctx.dshopGet('market'),null,'another account never sees the stock fetched for the first');
  ctx.ACC.token='new';
  ctx.dshopSync('market');
  requests[3].resolve(stock('background'));
  await tick(); await tick();
  assert.equal(ctx.dshopGet('market').slots[0].hero,'background');
  assert.equal(redraws,1,'do not draw or reopen a closed shop');
  console.log('Daily shop stock refresh follows the current account and visible shop');
})().catch(e=>{console.error(e);process.exitCode=1;});
