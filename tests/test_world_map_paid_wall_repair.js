'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('let wallPaidRepair='), b=html.indexOf('function renderWall()',a);
const start=a>=0?a:html.indexOf('function renderWallDur('); assert(start>=0&&b>start);
let rerenders=0, adopted=0;
const calls=[], notices=[];
const button={disabled:false};
const panel={isConnected:true,querySelector:k=>k==='#wdRepair'?button:null};
const c=vm.createContext({LED:{st:{wall:{pct:50,repairPct:25,repairCost:200},gems:400}},ACC:{token:'one'},WALL_TAB:'dur',state:'wall',
  document:{createElement:()=>panel},patNow:()=>null,t:k=>k,hudIcon:k=>k,escapeHTML:s=>s,langMsg:s=>s,
  resultReplyLost:r=>!r||r.error==='offline',
  adoptLedger:()=>adopted++,updateHubChrome(){},bannerMsg:s=>notices.push(s),renderWall:()=>rerenders++,
  api:(...args)=>new Promise((resolve,reject)=>calls.push({args,resolve,reject}))});
vm.runInContext(html.slice(start,b),c);
const turn=()=>new Promise(setImmediate);
async function run(){
  c.renderWallDur({appendChild(){}});
  const unexpected=[];
  process.on('unhandledRejection',e=>unexpected.push(e));
  button.onclick();
  calls[0].reject(new Error('offline'));
  await turn();
  assert.equal(unexpected.length,0,'connection loss must be handled');
  assert.equal(button.disabled,false,'button allows retry after connection loss');
  assert.equal(notices.at(-1),'patron.server_unreachable');
  button.onclick(); c.state='hub';
  assert.equal(calls[1].args[2].requestId,calls[0].args[2].requestId,'retry must reuse the same charge receipt');
  calls[1].resolve({ok:true,ledger:{}});
  await turn();
  assert.equal(adopted,1,'same account still receives the completed repair');
  assert.equal(rerenders,0,'do not rerender Wall after leaving it');
  c.state='wall'; c.renderWallDur({appendChild(){}}); button.disabled=false;
  button.onclick(); button.onclick();
  assert.equal(calls.length,3,'paid repair must ignore duplicate activation');
  c.ACC.token='two';
  calls[2].resolve({ok:true,ledger:{}});
  await turn();
  assert.equal(adopted,1,'stale response must not overwrite a new account ledger');
  console.log('Paid wall repair blocks double activation, handles retry, and limits late replies to the right account and screen');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
