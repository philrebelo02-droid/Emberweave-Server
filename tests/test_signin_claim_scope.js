'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const start=html.indexOf('let _signinBusy='), end=html.indexOf('function renderSignin()',start);
assert(start>=0&&end>start);
const requests=[], adopted=[], rewards=[], banners=[];
let renders=0;
const ctx=vm.createContext({
  ACC:{token:'first'},G:{signinClaimed:[]},signinEnsure(){},
  signinNow:()=>new Date(2026,11,1),signinMonthKey:()=> '2026-12',
  signinDayReward:()=>({label:'base'}),
  api(route,method,body){return new Promise((resolve,reject)=>requests.push({route,method,body,resolve,reject}));},
  adoptLedger:r=>adopted.push(r.id), showSigninReward:r=>rewards.push(r.label), bannerMsg:m=>banners.push(m),
  saveG(){},updateHubChrome(){}, renderSignin(){ renders++; },
  t:(k,v)=>k+':'+v.n, ewT:k=>k, langMsg:k=>k
});
vm.runInContext(html.slice(start,end),ctx);
const tick=()=>new Promise(setImmediate);
(async()=>{
  ctx.signinClaimToday();
  ctx.signinClaimToday();
  assert.equal(requests.length,1,'one claim per account and save at a time');
  ctx.ACC.token='second';
  ctx.G={signinClaimed:[]};
  ctx.signinClaimToday();
  assert.equal(requests.length,2,'a pending old claim does not block the new account');
  requests[0].resolve({ok:true,ledger:{id:'first'},got:{stamina:60}});
  await tick();
  assert.deepEqual(adopted,[],'ignore the previous account ledger');
  assert.deepEqual(rewards,[],'no previous account reward popup');
  assert.equal(renders,0);
  ctx.signinClaimToday();
  assert.equal(requests.length,2,'old completion did not release the latest claim');
  requests[1].resolve({ok:true,ledger:{id:'second'},got:{stamina:2}});
  await tick();
  assert.deepEqual(adopted,['second']);
  assert.deepEqual(rewards,['shop.plus_stamina_cap:2']);
  assert.equal(renders,1);
  ctx.signinClaimToday();
  assert.deepEqual(requests.slice(1).map(r=>r.body.requestId),['signin:2026-12:1','signin:2026-12:1']);
  requests[2].reject(new Error('offline'));
  await tick();
  ctx.signinClaimToday();
  assert.equal(requests.length,4,'failed transport still permits retry');
  requests[3].resolve(null);
  await tick();
  assert.deepEqual(banners,['signin.not_recorded']);
  assert.deepEqual(rewards,['shop.plus_stamina_cap:2']);
  assert.equal(renders,3);
  console.log('Daily sign-in claims ignore old account replies and keep the same retry ID');
})().catch(e=>{console.error(e);process.exitCode=1;});
