'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_SIEGE_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const start=page.indexOf('async function openSiegePanel('),end=page.indexOf('function openWorldTreeMenu()',start);
assert(start>=0&&end>start);
let resolveRequest,refreshes=0;
const close={};
const ov={
  isConnected:true,dataset:{},style:{},addEventListener(){},
  querySelector:id=>id==='#spClose'?close:null,
  remove(){this.isConnected=false;}
};
const ctx={
  siegeApi:()=>({byId:id=>({id,kind:'oasis'})}),closeCityMenu(){},ewT:key=>key,
  document:{querySelectorAll:()=>[],createElement:()=>ov,body:{appendChild(){}}},
  window:{},
  api:(url,method)=>{assert.equal(url,'/api/world-tree/status');assert.equal(method,'GET');return new Promise(r=>{resolveRequest=r;});},
  fetch:()=>new Promise(()=>{}),
  siegeRefresh(){refreshes++;}
};
vm.createContext(ctx);vm.runInContext(page.slice(start,end),ctx);
async function check(){
  const run=ctx.openSiegePanel('oasis-nw');
  assert.match(ov.innerHTML||'',/common\.loading/);
  assert.equal(typeof close.onclick,'function');
  close.onclick();
  assert(!ov.isConnected);
  resolveRequest({configured:false});
  await run;
  assert.equal(refreshes,0,'closed panels do not schedule another refresh');
  console.log('World Tree/Oasis siege status is closable while loading');
}
check().catch(err=>{console.error(err);process.exitCode=1;});
