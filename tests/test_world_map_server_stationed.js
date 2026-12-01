'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_STATION_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const start=page.indexOf('function drawServerMarchInfo('),end=page.indexOf('let _worldTreeControlUI=',start);
assert(start>=0&&end>start);
function el(){
  return {textContent:'',style:{},children:[],isConnected:true,appendChild(child){this.children.push(child);},replaceChildren(){this.children=[];}};
}
const rows=[
  {id:'held',kind:'city',phase:'stationed',stationed:true,resultPending:false,arriveAt:1000,homeAt:2000},
  {id:'defend',kind:'city',phase:'stationed',defend:true,resultPending:false,arriveAt:1000,homeAt:2000},
  {id:'out',kind:'city',phase:'outbound',resultPending:true,arriveAt:2000,homeAt:3000},
  {id:'returning',kind:'city',phase:'returning',defend:true,resultPending:false,arriveAt:1000,homeAt:2000},
  {id:'settle',kind:'city',phase:'awaiting-resolution',resultPending:true,arriveAt:1000,homeAt:2000}
];
const root=el(),ctx={
  document:{createElement:el},
  worldMarchCache:()=>({state:()=>({loaded:true,rows,now:1500})}),
  syncWorldMarches:()=>({then(){}}),fmtDur:t=>String(t),ewT:(key,v={})=>key+(v.t?' '+v.t:'')
};
vm.createContext(ctx);vm.runInContext(page.slice(start,end),ctx);ctx.drawServerMarchInfo(root,[]);
const [title,held,defend,out,returning,settle]=root.children[0].children;
assert.match(held.textContent,/march\.stationed/);
assert.match(defend.textContent,/march\.stationed/);
assert.match(out.textContent,/march\.ready_in 500/);
assert.match(returning.textContent,/march\.returning_dot 500/);
assert.match(settle.textContent,/march\.awaiting_result/);
assert.equal(out.children.length,1,'outbound Retreat is unchanged');
assert.equal(held.children.length,0,'the existing stationed control flow is unchanged');
console.log('Server-only World Map trips display Stationed only for parked parties');
