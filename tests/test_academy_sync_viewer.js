'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('let ACAD_SYNCED='), b=html.indexOf('setTimeout(()=>{ academySync();',a);assert(a>=0&&b>a);
const calls=[]; let saves=0;
const c=vm.createContext({ACC:{id:'one',token:'old'},G:{tech:{academy:2},techLearn:{},res:{ore:7},acadScrolls:0},
  api:()=>new Promise(resolve=>calls.push(resolve)),saveGLocalOnly(){saves++;}});
vm.runInContext(html.slice(a,b),c);
(async()=>{
  const old=c.academySync();c.ACC.id='two';c.ACC.token='new';c.G={tech:{academy:5},techLearn:{},res:{ore:7},acadScrolls:0};
  const latest=c.academySync();calls[0]({lv:{academy:1},learn:{alchemy:123},res:{ore:0},scrolls:9});
  assert.equal(await old,false,'Academy reads must be ignored after switching accounts');
  assert.equal(c.G.tech.academy,5);assert.equal(saves,0);
  calls[1]({lv:{academy:5},learn:{alchemy:200},res:{ore:7},scrolls:2});
  assert.equal(await latest,true,'research timers and scroll changes must refresh even with the same wallet');
  assert.equal(c.G.techLearn.alchemy,200);assert.equal(c.G.acadScrolls,2);
  const same=c.academySync();calls[2]({lv:{academy:5},learn:{alchemy:200},res:{ore:7},scrolls:2});assert.equal(await same,false);
  const slow=c.academySync(), fast=c.academySync();calls[4]({lv:{academy:6},learn:{},res:{ore:7},scrolls:1});await fast;
  calls[3]({lv:{academy:1},learn:{},res:{ore:0},scrolls:0});assert.equal(await slow,false);assert.equal(c.G.tech.academy,6);
  console.log('Academy sync keeps research, scrolls and wallet with the current viewer and newest read');
})().catch(e=>{console.error(e);process.exitCode=1;});
