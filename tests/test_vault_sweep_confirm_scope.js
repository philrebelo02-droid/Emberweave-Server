'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const start=html.indexOf('async function vaultSweep('), end=html.indexOf('\n/* v372',start);
assert(start>=0&&end>start);
const dialogs=[],calls=[],adopted=[],banners=[];
let popups=0,renders=0,requestID=0,block=false,pending;
const ctx=vm.createContext({
  VAULT:{busy:false,st:{highestClearedFloor:40,sweep:{nextCost:200}}},
  ACC:{token:'first'},G:{gems:1000},vaultScreenEpoch:1,
  vaultPendingHeld:()=>block,
  vaultResendPending:()=>new Promise(resolve=>{pending=resolve;}),
  gameConfirm:(text,yes)=>dialogs.push({text,yes}),
  t:(key,args)=>key+(args?.c||''),hudIcon:()=>'',escapeHTML:x=>x,langMsg:x=>x,
  api(route,method,body){ return new Promise((resolve,reject)=>calls.push({route,method,body,resolve,reject})); },
  uid8:()=>String(++requestID), bannerMsg:m=>banners.push(m),
  adoptLedger:l=>adopted.push(l.id), vaultSweepPopup:()=>{popups++;}, ledgerSync(){},
  vaultStatus:async()=>{}, renderDungeon:()=>{renders++;}
});
vm.runInContext(html.slice(start,end),ctx);
(async()=>{
  await ctx.vaultSweep();
  assert.equal(calls.length,0,'do not spend before confirming');
  assert.match(dialogs[0].text,/200/);
  ctx.VAULT.st.sweep.nextCost=400;
  const changed=dialogs[0].yes();
  assert.equal(calls.length,0,'a changed cost needs fresh consent');
  await changed;
  assert.match(dialogs[1].text,/400/);
  ctx.vaultScreenEpoch++;
  await dialogs[1].yes();
  assert.equal(calls.length,0,'a closed or left Vault cannot use the old quote');
  await ctx.vaultSweep();
  const late=dialogs[2].yes();
  assert.equal(calls[0].route,'/api/dungeon/sweep');
  assert.equal(calls[0].method,'POST');
  assert(calls[0].body.requestId);
  await ctx.vaultSweep();
  assert.equal(calls.length,1,'no concurrent sweep submission');
  ctx.ACC.token='second';
  calls[0].resolve({ok:true,ledger:{id:'old'}});
  await late;
  assert.deepEqual(adopted,[]);
  assert.equal(popups,0);
  assert.equal(ctx.VAULT.busy,false);
  ctx.VAULT.st.sweep.nextCost=0;
  const free=ctx.vaultSweep();
  calls[1].reject(new Error('offline'));
  await free;
  assert.equal(ctx.VAULT.busy,false,'transport failure does not strand the control');
  assert.deepEqual(banners,['vault.sweep_unavailable']);
  block=true;
  const flushing=ctx.vaultSweep();
  assert.equal(calls.length,2,'saved result goes before the sweep');
  ctx.vaultScreenEpoch++;
  block=false;
  pending();
  await flushing;
  assert.equal(calls.length,2,'leaving during a resend cannot start a sweep');
  const current=ctx.vaultSweep();
  calls[2].resolve({ok:true,ledger:{id:'current'}});
  await current;
  assert.deepEqual(adopted,['current']);
  assert.equal(popups,1);
  assert.equal(renders,2);
  console.log('Vault sweeps require the current quote and release the control after failure');
})().catch(e=>{console.error(e);process.exitCode=1;});
