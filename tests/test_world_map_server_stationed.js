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
  {id:'held',kind:'city',phase:'stationed',stationed:true,garrison:true,siteName:'Ashford',siteId:'ashford',resultPending:false,arriveAt:1000,homeAt:2000},
  {id:'defend',kind:'city',phase:'stationed',defend:true,resultPending:false,arriveAt:1000,homeAt:2000},
  {id:'out',kind:'city',phase:'outbound',siteName:'Oriel',resultPending:true,arriveAt:2000,homeAt:3000},
  {id:'returning',kind:'city',phase:'returning',defend:true,resultPending:false,arriveAt:1000,homeAt:2000},
  {id:'settle',kind:'city',phase:'awaiting-resolution',resultPending:true,arriveAt:1000,homeAt:2000}
];
const root=el(),ctx={
  document:{createElement:el},setInterval(){},
  worldMarchCache:()=>({state:()=>({loaded:true,rows,now:1500})}),
  syncWorldMarches:()=>({then(){}}),fmtDur:t=>String(t),
  siegeSiteDisplayName:(name,id)=>id==='ashford'?'Localized Ashford':name,
  ewT:(key,v={})=>key+(v.t?' '+v.t:v.name?' '+v.name:'')
};
vm.createContext(ctx);vm.runInContext(page.slice(start,end),ctx);ctx.drawServerMarchInfo(root,[]);
const [title,held,defend,out,returning,settle]=root.children[0].children;
assert.match(held.children[0].textContent,/march\.stationed/);
assert.match(defend.children[0].textContent,/march\.stationed/);
assert.match(out.children[0].textContent,/march\.ready_in 500/);
assert.match(held.children[0].textContent,/march\.l_garrison Localized Ashford/);
assert.match(out.children[0].textContent,/march\.l_sieging Oriel/);
assert.match(defend.children[0].textContent,/march\.city_march/);
assert.match(returning.children[0].textContent,/march\.returning_dot 500/);
assert.match(settle.children[0].textContent,/march\.awaiting_result/);
assert.equal(out.children.length,2,'outbound Retreat is unchanged');
assert.equal(held.children.length,1,'the existing stationed control flow is unchanged');
console.log('Server-only World Map trips display Stationed only for parked parties');
