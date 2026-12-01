'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_LOC_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const i=page.indexOf('function renderWorldMap(keepView){');
const j=page.indexOf('  const _keep=',i);
assert(i>=0&&j>i);
const lookups=[],adopted=[],notices=[],deadlines=new Map();
let timerId=0;
const ctx={
  ACC:{id:'a',token:'token-a'},state:'world',
  _worldServerPending:null,_worldServerAccount:'',_wmView:null,
  document:{getElementById:id=>id==='worldBody'?{}:null},
  wmSaveView(){},ewT:key=>key,
  setTimeout(fn,ms){assert.equal(ms,20000);deadlines.set(++timerId,fn);return timerId;},
  clearTimeout(id){deadlines.delete(id);},
  api:()=>new Promise((resolve,reject)=>lookups.push({resolve,reject})),
  worldMsg:(_,key,retry)=>notices.push({key,retry}),
  adoptWorldLocation(loc){
    if(loc.region!=='ashford') return false;
    adopted.push(loc);
    ctx._worldServerAccount=ctx.ACC.token;
    return true;
  },
  completed:0
};
vm.createContext(ctx);
vm.runInContext(page.slice(i,j)+'completed++;}',ctx);
const tick=()=>new Promise(setImmediate);
async function main(){
  ctx.renderWorldMap();
  ctx.renderWorldMap();
  assert.equal(lookups.length,1,'redraws share a lookup for the same session');
  lookups[0].resolve({x:1,y:2,region:'unknown'});
  await tick();
  assert.deepEqual(notices.at(-1),{key:'wover.loc_unavail',retry:true},'an unusable region offers retry');
  ctx.renderWorldMap();
  lookups[1].resolve({region:'ashford',x:null,y:2});
  await tick();
  assert.equal(adopted.length,0,'an incomplete location is not stored');
  assert.deepEqual(notices.at(-1),{key:'wover.loc_unavail',retry:true});
  ctx.renderWorldMap();
  lookups[2].reject(Error('network unavailable'));
  await tick();
  assert.deepEqual(notices.at(-1),{key:'wover.loc_unavail',retry:true});
  ctx.renderWorldMap();
  ctx.ACC={id:'b',token:'token-b'};
  ctx.renderWorldMap();
  assert.equal(lookups.length,5,'a changed session starts its own lookup');
  lookups[3].resolve({x:1,y:2,region:'ashford'});
  await tick();
  assert.equal(adopted.length,0);
  ctx.renderWorldMap();
  assert.equal(lookups.length,5,'old completion cannot clear the current lookup');
  lookups[4].resolve({x:3,y:4,region:'ashford'});
  await tick();
  assert.deepEqual(adopted,[{x:3,y:4,region:'ashford'}]);
  assert.equal(ctx.completed,1);
  assert.equal(deadlines.size,0,'successful or failed replies disarm their own timers');
  ctx.ACC={id:'c',token:'token-c'};
  ctx.renderWorldMap();
  assert.equal(notices.at(-1).key,'wover.locating');
  assert.equal(deadlines.size,1,'a lookup arms its own 20s recovery deadline');
  const [id,expire]=deadlines.entries().next().value;
  deadlines.delete(id);expire();
  assert.deepEqual(notices.at(-1),{key:'wover.loc_unavail',retry:true},'an unresolved transport still produces Retry');
  assert.equal(ctx._worldServerPending,null,'the timeout allows another lookup');
  ctx.renderWorldMap();
  assert.equal(lookups.length,7);
  lookups[5].resolve({x:9,y:10,region:'ashford'});
  await tick();
  assert.equal(adopted.length,1,'a late answer after the timeout never replaces the current map');
  assert.equal(deadlines.size,1,'the late request cannot cancel the new deadline');
  lookups[6].resolve({x:11,y:12,region:'ashford'});
  await tick();
  assert.deepEqual(adopted.at(-1),{x:11,y:12,region:'ashford'});
  assert.equal(deadlines.size,0);
  console.log('World Map location recovery checks passed');
}
main().catch(err=>{console.error(err);process.exitCode=1;});
