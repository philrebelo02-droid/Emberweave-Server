'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8'),server=fs.readFileSync(process.argv[3]||'server.js','utf8');
const a=html.indexOf('  const _spd=async(use,hours,anchor)=>{'),b=html.indexOf("  { const b1=card.querySelector('#acSpdScroll')",a);assert(a>=0&&b>a);
let confirmer,renders=0,saves=0;const calls=[];
const c=vm.createContext({ACC:{id:'one',token:'old'},G:{gems:500,techLearn:{attack:9000}},k:'attack',state:'tech',acadReadSeq:0,ACAD_SPEED_GEMS:30,card:{isConnected:true},
  uiConfirm:()=>new Promise(r=>{confirmer=r;}),apiOnce:(...q)=>new Promise(resolve=>calls.push({q,resolve})),
  saveGLocalOnly(){saves++;},renderTech(){renders++;},updateHubChrome(){},bannerMsg(){},t:k=>k,langMsg:x=>x,academySync:async()=>false});
vm.runInContext(html.slice(a,b)+'\nthis.speed=_spd;',c);
(async()=>{
  const waiting=c.speed('gems',2,{});c.G.techLearn={defense:9000};confirmer(true);
  await new Promise(setImmediate);
  assert.equal(calls.length,0,'a confirmation for finished research cannot buy time on another track'); await waiting;
  c.G.techLearn={attack:9800};const sent=c.speed('scroll',1); assert.equal(calls.length,1);
  assert.equal(calls[0].q[2].track,'attack');assert.equal(calls[0].q[2].completesAt,9800);
  c.ACC.token='new'; c.ACC.id='two'; c.G={gems:24,techLearn:{}};
  calls[0].resolve({ok:true,learn:{attack:4000},scrolls:1,ledger:{gems:20}});await sent;
  assert.equal(c.G.gems,24);assert.equal(saves,0);assert.equal(renders,0);
  const i=server.indexOf("    if(p==='/api/academy/speed')"),j=server.indexOf("    if(p==='/api/academy/collect')",i);assert(i>=0&&j>i);
  const S=vm.createContext({p:'/api/academy/speed',Date:{now:()=>1000},me:{id:'one'},A:{learn:{defense:9000},scrolls:3,lv:{},res:{}},led:{gems:50,gold:1},reqId:'x',res:{},
    idem:(_k,fn)=>fn(),send:(_,status,o)=>({status,...o}),ACAD_SPEED_HOUR_MS:3600000,ACAD_SPEED_GEMS_PER_HOUR:30,writeDB(){},acadCollect(){}});
  vm.runInContext('function run(b){'+server.slice(i,j)+'}',S);
  const stale=S.run({use:'scroll',track:'attack',completesAt:9000});assert.equal(stale.status,400);assert.equal(S.A.scrolls,3);
  const valid=S.run({use:'scroll',track:'defense',completesAt:9000});assert.equal(valid.status,200);assert.equal(S.A.scrolls,2);
  console.log('Academy scroll and gem confirmation bind the account and exact research timer');
})().catch(e=>{console.error(e);process.exitCode=1;});
