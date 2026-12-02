'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const src=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const begin=src.indexOf('function wmShieldStatus('), end=src.indexOf('// Guild shop modal (world-map Shield button)',begin);
assert(begin>=0&&end>begin);
let seq=0, adopted=0, saved=0, current;
const calls=[], messages=[];
const ctx=vm.createContext({ACC:{token:'one'},G:{shieldItems:2},shieldLeft:()=>0,
  ewT:k=>k,statusIcon:()=>'',langMsg:s=>s,uid8:()=>String(++seq),resultReplyLost:r=>!r||r.error==='offline',
  api:(...args)=>new Promise(resolve=>calls.push({args,resolve})),
  bannerMsg:s=>messages.push(s),adoptLedger(){adopted++;},saveG(){saved++;},updateHubChrome(){},
  document:{getElementById:()=>null},setInterval:()=>1,clearInterval(){},openGuildShop(){},
  modalShell(){ if(current) current.body.isConnected=false;
    const button={disabled:false}, body={isConnected:true,querySelector:k=>k==='#shUse'?button:null};
    current={body,button,close(){body.isConnected=false;}}; return current;
  }
});
vm.runInContext(src.slice(begin,end),ctx);
(async()=>{
  ctx.openShield();
  const first=current.button.onclick();
  calls[0].resolve({error:'offline'}); await first;
  ctx.openShield();
  const retry=current.button.onclick();
  assert.equal(calls[1].args[2].requestId,calls[0].args[2].requestId,'lost activation reply must reuse receipt across reopening');
  ctx.openShield();
  current.button.onclick();
  assert.equal(calls.length,2,'reopening must not permit another activation while pending');
  const newest=current;
  calls[1].resolve({ok:true,ledger:{}}); await retry;
  assert.equal(adopted,1); assert.equal(saved,1);
  assert.equal(newest.body.isConnected,true,'old modal completion does not close its replacement');
  ctx.openShield();
  const oldAccount=current.button.onclick();
  ctx.ACC.token='two'; ctx.openShield();
  const newAccount=current.button.onclick();
  assert.notEqual(calls[3].args[2].requestId,calls[2].args[2].requestId);
  calls[2].resolve({ok:true,ledger:{}}); await oldAccount;
  assert.equal(adopted,1,'old account cannot adopt shield result into new account');
  calls[3].resolve({ok:false,error:'refused'}); await newAccount;
  assert.equal(messages.at(-1),'refused');
  assert.equal(current.button.disabled,false);
  console.log('Shield activation reuses lost receipts across closing, blocks duplicates and ignores old accounts');
})().catch(e=>{console.error(e);process.exitCode=1;});
