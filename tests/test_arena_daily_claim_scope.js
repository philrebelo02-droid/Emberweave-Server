'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const helper=html.indexOf('function bindArenaDailyClaim(');
const a=html.indexOf("  const cd=b.querySelector('#claimDaily');"), b=html.indexOf("  { const ba=b.querySelector('#arenaBuyAtt');",a);assert(a>=0&&b>a);
let day='day1', adopted=0, renders=0, saved=0;const pending=[],notices=[],button={disabled:false};
const c=vm.createContext({ACC:{id:'one',token:'first'},G:{arenaRank:3},state:'arena',dready:true,b:{querySelector:()=>button},
  arenaDayKey:()=>day,arenaDailyReady:()=>c.G.arenaDailyDay!==day,arenaDailyReward:()=>({gems:1}),
  apiOnce:(...r)=>new Promise(resolve=>pending.push({r,resolve})),adoptLedger(){adopted++;},saveG(){saved++;},saveGLocalOnly(){saved++;},
  updateHubChrome(){},renderArena(){renders++;},t:k=>k,escapeHTML:s=>s,langMsg:s=>s,bannerMsg:s=>notices.push(s),ledgerSync(){},
  document:{getElementById:()=>null}});
const hEnd=helper>=0?html.indexOf('function renderArena()',helper):-1;
vm.runInContext((helper>=0?html.slice(helper,hEnd):'')+html.slice(a,b),c);
const tick=()=>new Promise(setImmediate);
(async()=>{
  button.onclick(); c.ACC.id='two';c.ACC.token='second';c.G={};
  pending[0].resolve({ok:true,day:'day1',ledger:{},reward:{gems:2}});await tick();
  assert.equal(adopted,0,'a paid claim must not alter a switched account');
  assert.equal(c.G.arenaDailyDay,undefined);
  button.onclick();day='day2';c.state='hub';
  pending[1].resolve({ok:true,day:'day1',ledger:{},reward:{gems:2}});await tick();
  assert.equal(adopted,1,'departing the screen does not lose the reward');
  assert.equal(c.G.arenaDailyDay,'day1','receipt must not consume next day after reset');
  assert.equal(renders,0,'late payoff does not rebuild an inactive Arena');
  assert.equal(saved,1);assert.equal(notices.length,0);
  const start=html.indexOf('const _apiOnceBusy={};'), end=html.indexOf('let _kickedNotified=false;',start);
  let current=true, sends=0;
  const retryVm=vm.createContext({uid8:()=>1,api:async()=>{sends++;return {error:'offline'};},setTimeout(fn){current=false;fn();}});
  vm.runInContext(html.slice(start,end),retryVm);
  const aborted=await retryVm.apiOnce('arena','/api/arena/daily-claim',{},()=>current);
  assert.equal(aborted.cancelled,true); assert.equal(sends,1,'retry cannot write to a new account after a timeout');
  const sent=[]; const replies=[{error:'offline'},{ok:true}];
  const legacyVm=vm.createContext({uid8:()=>2,api:async(_p,_m,body)=>{sent.push(body.requestId);return replies.shift();},setTimeout:fn=>fn()});
  vm.runInContext(html.slice(start,end),legacyVm);
  assert.equal((await legacyVm.apiOnce('legacy','/api/arena/daily-claim',{})).ok,true);
  assert.deepEqual(sent,[2,2],'calls without the optional guard keep their existing retry behavior');
  console.log('Arena daily reward stays with the initiating account and server day');
})().catch(e=>{console.error(e);process.exitCode=1;});
