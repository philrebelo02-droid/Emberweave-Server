'use strict';
const {test}=require('node:test'),vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync(require('node:path').join(__dirname,'../server.js'),'utf8');
function block(a,b){const i=src.indexOf(a),j=src.indexOf(b,i+1);assert.ok(i>=0&&j>i);return src.slice(i,j);}
const turn=()=>new Promise(r=>setImmediate(r));
function setup(){
  const seen=[],messages=[],state={jobs:{broken:{gid:'x'},valid:{gid:'x'}},done:{}};
  const c=vm.createContext({
    DB:{guilds:{x:{leader:'member'}},users:{member:{id:'member'}},idem:{},skyfallSeason:state,worldRallies:{}},
    console:{error:(...x)=>messages.push(x.join(' '))},
    WORLD_RALLY_ENABLED:true,SKYFALL_SEASON_REWARDS_ENABLED:true,PG_BOOT_PENDING:false,
    WORLD_RALLY:{phaseAt:r=>r.phase==='marching'?'arrived':'due'},
    _reqCtx:{run:(_ctx,f)=>f()},
    rallyTable:()=>c.DB.worldRallies,rallyErr:code=>({ok:false,code}),
    rallyDurable:(a,k,f)=>f(a,c.DB.worldRallies,id=>c.DB.users[id],Date.now(),{}),
    simRun:fn=>fn(),rallyRelease:(_u,l)=>seen.push('released:'+l.uid),
    rallyResolve:(_a,r)=>{if(r.id==='bad')throw Error('fight error');seen.push(r.id);r.phase='settled';return {ok:true};},
    rallyLaunch:()=>{throw Error('unexpected launch')},
    durableUserCommit:(_a,_b,_c,_d,_e,extra)=>{c.DB.skyfallSeason=extra.skyfallSeason;return {ok:true};},
    seasonPayJob:key=>{if(key==='broken')throw Error('broken reward');seen.push(key);delete c.DB.skyfallSeason.jobs[key];return {ok:true};}
  });
  vm.runInContext(block('let _rallyTicking=false;','const cityPaySite=')
    +block('function seasonRewardsState()','function warQueueSeasonRewards')
    +block('function seasonArchiveFailure(','function getTournament()'),c);
  return {c,seen,messages};
}
test('one throwing rally does not starve the healthy one, then releases its reserved line',async()=>{
  const {c,seen,messages}=setup();
  for(const id of ['bad','good'])c.DB.worldRallies[id]={id,starterId:'member',phase:'marching',lines:[{uid:'member'}]};
  for(let j=0;j<4;j++){vm.runInContext('rallyTick()',c);await turn();}
  assert.deepEqual(seen,['good','released:member']);
  assert.equal(c.DB.worldRallies.bad.phase,'cancelled');
  assert.equal(c.DB.worldRallies.bad.reason,'battle-failed');
  assert.ok(messages.some(x=>x.includes('cancelled after repeated failures')));
});
test('one throwing reward does not block the next, and is retained for manual retry',async()=>{
  const {c,seen,messages}=setup();
  for(let j=0;j<4;j++)await vm.runInContext('seasonRewardTick()',c);
  assert.deepEqual(seen,['valid']);
  assert.equal(Object.keys(c.DB.skyfallSeason.jobs).length,0);
  assert.equal(c.DB.skyfallSeason.failed.broken.job.gid,'x');
  assert.ok(messages.some(x=>x.includes('manual retry')));
});
