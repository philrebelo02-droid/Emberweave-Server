'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf("let WALL_TAB='wall';"),b=html.indexOf('/* v1323 THE CITY WALL TAB',a);assert(a>=0&&b>a);
const loads=[],buys=[],notices=[];let adopted=0,seq=0;
function node(){const opts=new Map();return {isConnected:true,children:[],dataset:{},disabled:false,
  appendChild(c){this.children.push(c);},remove(){this.isConnected=false;},
  querySelector(k){if(k!=='[data-witch-buy]')return null;if(!opts.has(k))opts.set(k,node());return opts.get(k);},
  querySelectorAll(k){return k==='.panel'?this.children:[];}};}
const c=vm.createContext({iwcGet:()=>null,iwcPut(){},   /* v1531: no Hut answer kept on this device */
  state:'wall',ACC:{id:'one',token:'old'},G:{res:{iron:20}},
  document:{createElement:node},api:(p,m,v)=>new Promise(resolve=>(m==='POST'?buys:loads).push({p,m,v,resolve})),
  adoptLedger(){adopted++;},t:k=>k,ewT:k=>k,fmtDur:()=>'',statusIcon:()=>'',hudIcon:()=>'',heroIcon:()=>'',langMsg:x=>x,escapeHTML:x=>x,escAttr:x=>x,
  bannerMsg:m=>notices.push(m),uid8:()=>String(++seq),setInterval:()=>1,clearInterval(){}});
vm.runInContext(html.slice(a,b)+'\nWALL_TAB="cauldron";this.changeWallTab=k=>WALL_TAB=k;',c);
const payload={ok:true,level:1,brew:10,capacity:100,heroes:[],offer:{tier:'first',gems:200}};
const root1=node(),root2=node();
(async()=>{
  const old=c.renderCauldron(root1); c.ACC.id='two';c.ACC.token='new';
  loads[0].resolve({...payload,res:{iron:1}});await old;
  assert.equal(c.G.res.iron,20,'a previous account read cannot replace the resource wallet');
  const current=c.renderCauldron(root2);loads[1].resolve(payload);await current;
  const buy=root2.children[0].querySelector('[data-witch-buy]');buy.dataset.witchBuy='first';
  const purchasing=buy.onclick(); c.changeWallTab('dur');c.state='home';
  buys[0].resolve({ok:true,witch:{ledger:{},res:{iron:18}}});await purchasing;
  assert.equal(adopted,1);assert.equal(c.G.res.iron,18);assert.equal(loads.length,2,'late purchase does not navigate back to the Hut');
  c.state='wall';c.changeWallTab('cauldron');const next=c.renderCauldron(root2);loads[2].resolve(payload);await next;
  const other=root2.children.at(-1).querySelector('[data-witch-buy]');other.dataset.witchBuy='first';
  const stale=other.onclick();c.ACC.id='three';c.ACC.token='third';buys[1].resolve({ok:true,witch:{ledger:{},res:{iron:2}}});await stale;
  assert.equal(adopted,1);assert.equal(c.G.res.iron,18);assert.equal(notices.length,0);
  console.log('Witches Hut reads and spend receipts stay with the active account, with no late panel reopen');
})().catch(e=>{console.error(e);process.exitCode=1;});
