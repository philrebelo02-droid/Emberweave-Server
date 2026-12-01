'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const extract=(a,b)=>{const i=page.indexOf(a),j=page.indexOf(b,i);assert(i>=0&&j>i);return page.slice(i,j);};
const createTrigger=()=>{
  const b={isConnected:true,attrs:{},classList:{remove(){},toggle(){}},setAttribute(k,v){this.attrs[k]=v;},
    focus(o){assert.equal(o.preventScroll,true);doc.activeElement=this;},click(){this.onclick({stopPropagation(){}});}};
  return b;
};
let w,b,m,selected,selector;
const val={dataset:{v:'Fire'},closest(s){return s==='.ewDDo'?this:null;}};
const fresh=createTrigger();
const doc={
  activeElement:null,getElementById:()=>true,
  createElement(){b=createTrigger();m={hidden:true};w={dataset:{},
    querySelector:s=>s==='.ewDDb'?b:m,contains:x=>x===b||x===val};return w;},
  querySelectorAll:()=>[],querySelector:s=>{selector=s;return fresh;}
};
const ctx=vm.createContext({document:doc,escapeHTML:s=>s});
vm.runInContext(extract('function ewDropdown(','/* Starless Well (Phil'),ctx);
ctx.ewDropdown('element','Element',[['all','All'],['Fire','Fire']],'all',v=>{selected=v;b.isConnected=false;});
b.click(); assert.equal(m.hidden,false);
doc.activeElement=val;
let handled=0;
w.onkeydown({key:'Escape',repeat:true,preventDefault(){handled++;},stopPropagation(){handled++;}});
assert.equal(handled,2);
assert.equal(m.hidden,false);
w.onkeydown({key:'Escape',preventDefault(){handled++;},stopPropagation(){handled++;}});
assert.equal(m.hidden,true);
assert.equal(doc.activeElement,b);
assert.equal(b.attrs['aria-expanded'],'false');
b.click(); doc.activeElement=val;
m.onclick({target:val,stopPropagation(){}});
assert.equal(selected,'Fire');
assert.equal(doc.activeElement,fresh,'selection keeps focus on the replacement Element control');
assert.equal(selector,'#heroList [data-roster-filter="element"] > .ewDDb');
console.log('Heroes roster filter Escape and selection preserve keyboard focus');
