'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('function doTransfer('), b=html.indexOf('// a big open zone',a); assert(a>=0&&b>a);
const begin=html.lastIndexOf('let wmRegionTransfer=', a);
const pending=[],confirm=[],banners=[];
let adopted=0, draws=0, ids=0, region='a';
const c=vm.createContext({ACC:{token:'one'},G:{gems:2000},ZONES:{a:{name:'A'},b:{name:'B'},c:{name:'C'}},TRANSFER_COST:1000,state:'wall',WALL_TAB:'wall',
  myRegion:()=>region,transferFree:()=>false,worldZoneDisplayName:k=>'Localized '+k,
  t:(k,v)=>k+(v?.region||''),escapeHTML:x=>x,langMsg:x=>x,hudIcon:()=>'',document:{getElementById:()=>null},
  gameConfirm:(msg,go)=>confirm.push({msg,go}),api:(...r)=>new Promise(resolve=>pending.push({r,resolve})),uid8:()=>String(++ids),
  resultReplyLost:r=>!r||r.error==='offline',adoptWorldLocation:r=>{adopted++;region=r.region;},adoptLedger(){},
  bannerMsg:m=>banners.push(m),saveG(){},renderWall(){draws++;},_worldCitiesCache:null});
vm.runInContext(html.slice(begin>=0?begin:a,b),c);
(async()=>{
  c.doTransfer('b'); const first=confirm[0].go();
  pending[0].resolve({error:'offline'}); await first;
  c.doTransfer('b'); const retry=confirm[1].go();
  assert.equal(pending[1].r[2].requestId,pending[0].r[2].requestId,'recover the original transfer receipt');
  c.state='hub'; pending[1].resolve({ok:true,region:'b'}); await retry;
  assert.equal(adopted,1);assert.equal(draws,0,'do not rebuild the wall tab after the player leaves');
  c.state='wall';c.doTransfer('c'); const previous=confirm[2].go();
  c.ACC.token='two'; pending[2].resolve({ok:true,region:'c'}); await previous;
  assert.equal(adopted,1,'ignore a transfer reply from another account');
  c.doTransfer('c');c.ACC.token='three';await confirm[3].go();
  assert.equal(pending.length,3,'old account confirmation cannot initiate a transfer');
  assert.match(confirm[3].msg,/Localized c/);
  console.log('Region transfer uses one receipt on retry and scopes the confirmation and response to the initiating account');
})().catch(e=>{console.error(e);process.exitCode=1;});
