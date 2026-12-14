'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const start=html.indexOf('function openStageModal(');
const end=html.indexOf('  if(STAGE_CACHE[mode+',start);
const close=html.match(/^function closeStageModal\(\).*$/m)[0];
assert(start>=0&&end>start);
const requests=[], preloaded=[], nodes={};
for(const key of ['smDetails','smFragTarget','smDetRetry']) nodes[key]={innerHTML:''};
let active=false;
nodes.stageModal={classList:{contains:()=>active,remove:()=>{active=false;}}};
const daily={n:{}};
const ctx=vm.createContext({
  iwcGet:()=>null,iwcPut(){},   /* v1531: no stage kept on this device */
  PORTAL:'normal',ACC:{token:'first'},STAGE_CACHE:{},STAGE_POWER:{},STAGE_GATE:{},
  G:{},ELITE_BOSS_DAILY:3,document:{getElementById:k=>nodes[k]},window:{},
  portalChapterLockMsg:()=>'',chapterOf:()=>1,portalCleared:()=>10,
  api(route){return new Promise(resolve=>requests.push({route,resolve}));},
  stageDaily:()=>daily,stageRunsLeft:(i,mode)=>3-(daily.n[mode+':'+i]||0),
  stageDetailHTML:s=>s.title,stageDropsHTML:s=>s.drop,preloadStageArt:s=>preloaded.push(s.title),
  t:k=>k
});
vm.runInContext(html.slice(start,end)+
  "window._smLeft={key:_smKey,left:stageRunsLeft(i,mode)}; }\n"+close,ctx);
function open(i){ctx.openStageModal(i,'normal');active=true;}
function resolve(i,title,runsLeft=3){ requests[i].resolve({stage:{title,drop:title+' drop'},yourPower:20,runsLeft}); }
const tick=()=>new Promise(setImmediate);
(async()=>{
  open(2);
  ctx.closeStageModal();
  open(2);
  resolve(1,'new card',2);
  await tick();
  assert.equal(ctx.STAGE_CACHE['normal:2'].title,'new card');
  assert.equal(ctx.window._smLeft.left,2,'fresh counts still redraw the whole card');
  assert.equal(requests.length,2,'server redraw does not refetch');
  resolve(0,'reopened stale',0);
  await tick();
  assert.equal(ctx.STAGE_CACHE['normal:2'].title,'new card','a closed and reopened stage ignores its earlier reply');
  assert.equal(ctx.window._smLeft.left,2);
  open(3);
  open(4);
  resolve(2,'different stage');
  await tick();
  assert.equal(ctx.STAGE_CACHE['normal:3'],undefined,'old visit cannot write stale account values');
  resolve(3,'current stage');
  await tick();
  assert.equal(nodes.smDetails.innerHTML,'current stage');
  open(4);
  ctx.ACC.token='other';
  resolve(4,'old account');
  await tick();
  assert.equal(ctx.STAGE_CACHE['normal:4'].title,'current stage');
  assert.deepEqual(preloaded,['new card','current stage']);
  open(5);
  ctx.closeStageModal();
  requests[5].resolve(null);
  await tick();
  assert.equal(nodes.smDetails.innerHTML,'current stage');
  open(6);
  requests[6].resolve(null);
  await tick();
  assert.match(nodes.smDetails.innerHTML,/stage\.try_again/,'current failure still offers retry');
  nodes.smDetRetry.onclick();
  assert.equal(requests.length,8);
  resolve(7,'retry ready');
  await tick();
  assert.equal(nodes.smDetails.innerHTML,'retry ready');
  console.log('Campaign stage details and run counts stay on the active visit and account');
})().catch(e=>{console.error(e);process.exitCode=1;});
