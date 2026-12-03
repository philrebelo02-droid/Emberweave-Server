'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const h=fs.readFileSync(process.argv[2]||path.join(__dirname,'../emberweave-heroes.html'),'utf8');
const start=h.indexOf('function mountRallyRows('),end=h.indexOf('function openRallyPanel(',start);
assert.ok(start>=0&&end>start);
class Node{
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.classList={add(){}};this.isConnected=true;}
  append(...rows){this.children.push(...rows);}
  replaceChildren(){this.children=[];}
}
const model={id:'R',target:{id:'site',type:'city',name:'City',x:13,y:41},starterName:'Leader',phase:'assembling',travelMs:840000,cap:10,eligible:true,mine:false,
  lines:[{name:'Leader',heroIds:['vael']}],power:{base:2500,added:0,total:2500}};
const hist={...model,id:'Q',phase:'done',outcome:{won:true},mailId:'M'};
const seen=[],paints=[];
let badge=1,active=true;
const c=vm.createContext({
 document:{createElement:t=>new Node(t),activeElement:null},
 ewT:(k,v)=>k+(v?' '+JSON.stringify(v):''),rallyName:t=>t.name,coordOf:(cx,cy)=>({cx,cy}),
 fmtDur:ms=>String(ms),rallyStatus:r=>r.phase,rallyPowerText:(_p,full)=>full?'header\ndetail':'header',
 rallyLootText:()=>'loot',rallyGoToTarget:t=>seen.push(t.id),rallyOpenReport:r=>seen.push(r.mailId),
 openRallyPicker:(...a)=>seen.push(a),paintRallyBadge:n=>paints.push(n),
 setInterval:()=>0,clearInterval(){},requestAnimationFrame:fn=>fn(),
 api:async()=>({ok:true,now:Date.now(),badge,rallies:active?[model,hist]:[hist],activeIds:active?['R']:[],recentIds:['Q']})
});
vm.runInContext(h.slice(start,end),c);
const turn=()=>new Promise(r=>setImmediate(r)),find=(n,k)=>n.dataset.rallyKey===k?n:n.children.map(a=>find(a,k)).find(Boolean);
(async()=>{
 const root=new Node('div');
 c.mountRallyRows(root,()=>true,()=>seen.push('close'),true);
 await turn();
 assert.deepEqual(paints,[1]);
 const join=find(root,'R:join');assert.ok(join&&!join.disabled);
 join.onclick();assert.deepEqual(seen[1],['join',model.target,model.id,840000]);
 find(root,'R:target').onclick();assert.equal(seen[3],'site');
 find(root,'Q:mail').onclick();assert.equal(seen[5],'M');
 active=false;badge=0;
 const empty=new Node('div');c.mountRallyRows(empty,()=>true,()=>{},true);await turn();
 assert.deepEqual(paints,[1,0]);assert.equal(find(empty,'R:join'),undefined);
 assert.ok(empty.children.some(n=>n.textContent==='rally.start_hint'));
 console.log('Guild Group Attack uses the same join picker, target, results/mail and badge data; empty guidance verified.');
})().catch(e=>{console.error(e);process.exitCode=1;});
