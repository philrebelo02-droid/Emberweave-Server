'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const start=html.indexOf('function drawServerMarchInfo('), end=html.indexOf('let _worldTreeControlUI=',start);
assert(start>=0&&end>start);
let active, polling, cleared=false, finishRecall, requests=0;
function el(){return {textContent:'',style:{},children:[],isConnected:true,
  appendChild(n){this.children.push(n);},replaceChildren(){this.children.length=0;},
  focus(opts){assert.equal(opts.preventScroll,true);active=this;}
};}
const root=el(), trip=id=>({id,kind:'city',siteName:id,resultPending:true,arriveAt:3000,homeAt:5000});
const state={loaded:true,rows:[],now:1000};
const ctx=vm.createContext({
  document:{createElement:el,get activeElement(){return active;}},
  setInterval(fn,ms){assert.equal(ms,1000);polling=fn;return 3;},clearInterval(i){assert.equal(i,3);cleared=true;},
  worldMarchCache:()=>({state:()=>state}),syncWorldMarches:()=>({then(){}}),
  recallServerCity(){requests++;return new Promise(resolve=>{finishRecall=resolve;});},
  ewT:(k,v={})=>k+(v.name?' '+v.name:v.t?' '+v.t:''),fmtDur:String,siegeSiteDisplayName:s=>s
});
vm.runInContext(html.slice(start,end),ctx);
const box=()=>root.children[0];
const row=name=>box().children.find(e=>e.children[0]?.textContent.includes(' '+name+' —'));
const retreat=name=>row(name)?.children[1];
(async()=>{
  ctx.drawServerMarchInfo(root,[{serverCityId:'local'}]);
  assert.equal(box().children[1].textContent,'march.no_extra_trips');
  state.rows=[trip('local'),trip('new')];
  polling();
  assert(row('new'),'a server march that arrives after the list opens appears without reopening it');
  assert(!row('local'),'server row is not duplicated when already shown locally');
  let button=retreat('new');
  button.focus({preventScroll:true});
  state.rows.push(trip('second'));
  polling();
  assert.equal(active,retreat('new'),'a row insertion retains the focused Recall');
  button=retreat('new');
  const startRecall=button.onclick();
  state.rows.push(trip('third'));
  polling();
  assert(retreat('new').disabled,'redraw keeps the in-flight Recall locked');
  await retreat('new').onclick();
  assert.equal(requests,1);
  finishRecall(false);
  await startRecall;
  assert.equal(retreat('new').disabled,false,'failed Recall leaves the current row retryable');
  state.rows=[];
  polling();
  assert(!row('new'));
  assert.equal(box().children[1].textContent,'march.no_extra_trips');
  box().isConnected=false;
  polling();
  assert(cleared);
  console.log('Open Marches tracks added and removed server trips without losing Recall state');
})().catch(e=>{console.error(e);process.exitCode=1;});
