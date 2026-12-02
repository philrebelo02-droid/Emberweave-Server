'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WISH_HISTORY_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const a=page.indexOf('async function wishShowHistory('),b=page.indexOf('function renderWishing()',a);
assert(a>=0&&b>a);
const requests=[],banners=[],made=[];
const source={id:'wishInfo',isConnected:true,contains:el=>el===historyButton,remove(){this.isConnected=false;}};
const historyButton={}, closeButton={focus(){doc.activeElement=this;}};
const doc={activeElement:historyButton,body:{appendChild(ov){made.push(ov);}},getElementById:()=>source.isConnected?source:null,
  createElement(){return {querySelector:()=>closeButton,contains(){return false;}};}};
const ctx=vm.createContext({ACC:{token:'one'},state:'wishing',document:doc,LANG:{cur:'en'},t:k=>k,ewT:k=>k,uiIcon:()=>'',hudIcon:()=>'',escapeHTML:s=>s,wishResultLabel:k=>k,
  api(route){assert.equal(route,'/api/pool/history');return new Promise((resolve,reject)=>requests.push({resolve,reject}));},
  bannerMsg:t=>banners.push(t)});
vm.runInContext(page.slice(a,b),ctx);
(async()=>{
  let p=ctx.wishShowHistory(source);requests[0].resolve(null);await p;
  assert.equal(banners.at(-1),'net.connection_lost','failed history request must not report empty history');
  assert(source.isConnected);
  p=ctx.wishShowHistory(source);await ctx.wishShowHistory(source);
  assert.equal(requests.length,2,'ignore duplicate taps while the same read is pending');
  requests[1].resolve({history:[]});await p;
  assert.equal(banners.at(-1),'wish.no_history');assert(source.isConnected);
  p=ctx.wishShowHistory(source);source.isConnected=false;
  requests[2].resolve({history:[{t:0,pool:'gold',n:1,results:['hero']}]});await p;
  assert.equal(made.length,0,'closed odds dialog cannot be reopened by a late response');
  source.isConnected=true;
  p=ctx.wishShowHistory(source);ctx.ACC.token='two';requests[3].resolve({history:[{pool:'gold',n:1,results:['hero']}]});await p;
  assert.equal(made.length,0,'previous account rolls cannot be shown');
  p=ctx.wishShowHistory(source);requests[4].resolve({history:[{t:0,pool:'gold',n:1,results:['hero']}]});await p;
  assert.equal(made.length,1);assert(!source.isConnected);
  assert.equal(doc.activeElement,closeButton);
  assert.match(page,/if\(state==='wishing'&&name!=='wishing'\) wishShowHistory._pending=null/);
  console.log('Wishing history distinguishes failed and empty reads and stays scoped to the odds dialog');
})().catch(e=>{console.error(e);process.exitCode=1;});
