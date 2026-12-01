'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_LOC_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const i=page.indexOf('function renderWorldMap(keepView){');
const j=page.indexOf('  const _keep=',i);
assert(i>=0&&j>i);
const lookups=[],adopted=[],notices=[];
const ctx={
  ACC:{id:'a',token:'token-a'},state:'world',
  _worldServerPending:null,_worldServerAccount:'',_wmView:null,
  document:{getElementById:id=>id==='worldBody'?{}:null},
  wmSaveView(){},ewT:key=>key,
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
  console.log('World Map location recovery checks passed');
}
main().catch(err=>{console.error(err);process.exitCode=1;});
