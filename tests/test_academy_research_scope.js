'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8'),server=fs.readFileSync(process.argv[3]||'server.js','utf8');
const a=html.indexOf("  const lb=card.querySelector('#techLearnBtn');"),b=html.indexOf('  /* 3 Oct 2026: the explanatory footer',a);assert(a>=0&&b>a);
const lb={disabled:false,isConnected:true},calls=[];let renders=0,saves=0;
const c=vm.createContext({ACC:{id:'one',token:'old'},G:{gold:200,tech:{academy:5},techLearn:{}},card:{querySelector:()=>lb},
  k:'academy',lvl:5,tmax:30,acadLocked:false,acadReadSeq:0,state:'tech',learnBusy:()=>false,
  apiOnce:(...r)=>new Promise(resolve=>calls.push({r,resolve})),saveGLocalOnly(){saves++;},updateHubChrome(){},renderTech(){renders++;},
  bannerMsg(){},t:k=>k,langMsg:x=>x,academySync:async()=>false});
vm.runInContext(html.slice(a,b),c);
(async()=>{
  const req=lb.onclick();c.ACC.token='new';c.ACC.id='two';c.G={gold:70,tech:{academy:5},techLearn:{}};
  calls[0].resolve({ok:true,completesAt:90,ledger:{gold:20}});await req;
  assert.equal(c.G.gold,70,'old Academy upgrade response must not debit current wallet');assert.equal(saves,0);
  const right=lb.onclick();assert.equal(calls[1].r[2].expectedLevel,5);c.state='home';
  calls[1].resolve({ok:true,completesAt:100,ledger:{gold:65}});await right;
  assert.equal(c.G.techLearn.academy,100);assert.equal(c.G.gold,65);assert.equal(renders,0);
  const i=server.indexOf("    if(p==='/api/academy/research')"),j=server.indexOf('    /* v1425 (Phil 19 Nov): speed up the research',i);assert(i>=0&&j>i);
  const S=vm.createContext({p:'/api/academy/research',Date:{now:()=>1000},me:{id:'one'},A:{learn:{},lv:{academy:6},res:{}},led:{gold:1000},reqId:'x',res:{},
    idem:(_k,fn)=>fn(),send:(_,status,o)=>({status,...o}),ledPlayerLevel:()=>40,ACADEMY_UNLOCK_LEVEL:20,ACAD_TRACKS:['academy'],
    acadTrackMax:()=>30,learnResCostSrv:()=>({}),learnDurSrv:()=>6000,writeDB(){},ledTx(){},kingBuildCost:(u,n)=>n,kingAcadMs:(u,t,ms)=>ms});   /* v1547: no World Tree reign here */
  vm.runInContext('function run(b){'+server.slice(i,j)+'}',S);
  const stale=S.run({track:'academy',expectedLevel:5});assert.equal(stale.status,400);assert.equal(S.led.gold,1000);
  assert.equal(S.run({track:'academy',expectedLevel:6}).status,200);assert.equal(S.A.learn.academy,7000);
  console.log('Academy research and upgrade require the displayed level and retain account and screen ownership');
})().catch(e=>{console.error(e);process.exitCode=1;});
