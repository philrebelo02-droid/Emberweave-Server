'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j);}
let active=null, menu, dialog;
const focusable=(name,rest={})=>Object.assign({name,isConnected:true,focus(opts){assert.equal(opts.preventScroll,true);active=this;}},rest);
const marker=focusable('castle marker');
const make=()=>{
  const events={}, controls=new Map();
  return {style:{},events,isConnected:true,contains:n=>[...controls.values()].includes(n),
    addEventListener(k,fn){events[k]=fn;}, remove(){this.isConnected=false;},
    querySelector(sel){if(!controls.has(sel))controls.set(sel,focusable(sel));return controls.get(sel);},
    querySelectorAll(){return [...this.innerHTML.matchAll(/data-a="([^"]+)"/g)].map(m=>{
      if(!controls.has(m[1]))controls.set(m[1],focusable(m[1],{dataset:{a:m[1]}}));
      return controls.get(m[1]);
    });}
  };
};
const ctx=vm.createContext({
  document:{get activeElement(){return active;},getElementById:()=>({appendChild:n=>{menu=n;}}),createElement:make,body:{appendChild:n=>{dialog=n;}}},
  canAttackCity:()=>false,castleCoord:()=>({cx:2,cy:3}),cityTeamFetch(){},worldZoom:1,ZONES:{},
  escapeHTML:s=>s,uiIcon:()=>'',statusIcon:()=>'',hudIcon:()=>'',ewT:k=>k,t:k=>k
});
const menuStart=html.includes('function wmWireCastleMenu(')?'function wmWireCastleMenu(':'function openCityMenu(';
vm.runInContext(part('let cityMenuEl=null;','// The World Tree can be attacked')+
  part(menuStart,'// the attacking army')+
  part('function cityAction(','  if(a===\'whisper\')')+'}',ctx);
const castle={name:'North Keep',x:10,y:10,level:2,bot:true};
active=marker;
ctx.openCityMenu(castle,marker);
assert.equal(active.name,'info','opening a read-only castle should place focus on its first action');
assert(menu.isConnected);
active.onclick();
assert.equal(menu.isConnected,false);
assert.equal(active.name,'#ciClose','castle Info receives focus when opened');
assert.match(dialog.innerHTML,/role="dialog" aria-modal="true" aria-labelledby="wmCastleInfoTitle"/);
let trapped=false;
dialog.events.keydown({key:'Tab',preventDefault(){trapped=true;}});
assert(trapped);
active.onclick();
assert.equal(dialog.isConnected,false);
assert.equal(active,marker,'closing the Info dialog returns to the exact castle marker');
ctx.openCityMenu({...castle,ally:true},marker);
assert.equal(active.name,'info','actionable castle uses the same focus wiring');
ctx.closeCityMenu();
assert.equal(active,marker);
const outside=focusable('outside');
active=outside;
ctx.openCityMenu(castle);
assert.equal(active,outside,'opening without a focused marker does not move focus into the card');
ctx.closeCityMenu();
assert.equal(active,outside);
console.log('World Map castle actions and Info keep focus on the selected castle');
