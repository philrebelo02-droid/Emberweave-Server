'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_SERVER_CLOCK_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const i=page.indexOf('function drawServerMarchInfo('),j=page.indexOf('let _worldTreeControlUI=',i);
assert(i>=0&&j>i);
let now=500,tick=null,cleared=false,requests=0;
const mine={id:'mine',kind:'mine',resource:'iron',level:1,depart:0,arriveAt:3000,homeAt:4000,resultPending:true,route:{travelMs:1000,gatherMs:2000}};
const attack={id:'city',kind:'city',depart:0,arriveAt:2000,homeAt:4000,resultPending:true,phase:'outbound'};
let rows=[mine,attack];
const elt=()=>({isConnected:true,children:[],style:{},appendChild(c){this.children.push(c)},replaceChildren(){this.children=[]}});
const ctx={
  document:{createElement:elt},
  worldMarchCache:()=>({state:()=>({loaded:true,now,rows})}),
  syncWorldMarches:()=>{requests++;return {then(){}};},
  fmtDur:x=>String(x),mnResName:x=>x,ewT:(k,p={})=>k+(p.t?' '+p.t:''),
  setInterval(fn,ms){assert.equal(ms,1000);tick=fn;return 4;},clearInterval(id){assert.equal(id,4);cleared=true;}
};
vm.createContext(ctx);vm.runInContext(page.slice(i,j),ctx);
const root=elt();ctx.drawServerMarchInfo(root,[]);
const box=root.children[0],mineLine=box.children[1],cityLine=box.children[2];
const label=l=>l.children[0]?.textContent||l.textContent;
assert.match(label(mineLine),/march\.eta 500/);
assert.match(label(cityLine),/march\.ready_in 1500/);
const retreat=cityLine.children[1];retreat.disabled=true;
now=1600;tick();
assert.match(label(mineLine),/mine\.mining_t 1400/);
assert(retreat.disabled&&!retreat.hidden,'live updates do not replace or re-enable a pending control');
now=2500;tick();
assert(retreat.hidden);assert.match(label(cityLine),/march\.awaiting_result/);
now=3200;tick();assert.match(label(mineLine),/march\.awaiting_result/);
rows=[{...mine,resultPending:false},attack];tick();assert.match(label(mineLine),/march\.returning_dot 800/);
rows=[attack];tick();assert(!box.children.includes(mineLine)||mineLine.hidden,'a finished march is no longer visible');
assert.equal(requests,1,'display ticks do not poll the server');
box.isConnected=false;tick();assert(cleared);
console.log('Server trip clocks show mining phases and advance in place');
