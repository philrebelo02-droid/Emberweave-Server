'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_MARK_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const extract=(first,last)=>{const i=page.indexOf(first),j=page.indexOf(last,i);assert(i>=0&&j>i);return page.slice(i,j);};
const jumps=[];
const focused=[];
const near={focus:opt=>focused.push(['own castle',opt.preventScroll])};
const back={focus:opt=>focused.push(['base control',opt.preventScroll])};
const marker=(me,x,y)=>({
  dataset:{x,y},attributes:{},isConnected:true,classList:{contains:key=>key==='me'&&me},
  setAttribute(name,value){this.attributes[name]=value;},
  click(){this.onclick({stopPropagation(){}});}
});
let marks=[marker(false,18,70),marker(true,5,10)];
const lay={dataset:{},style:{},querySelectorAll:()=>marks};
const doc={activeElement:null,getElementById:id=>id==='wmBack'?back:null};
const ctx={
  LANG:{cur:'en'},_teleMode:false,worldZoom:1,document:doc,
  myCastlePos:()=>({x:5,y:10}),mapFarTargets:()=>[{x:18,y:70}],coordOf:(x,y)=>({cx:x,cy:y}),
  mapZoomCloseAt:(x,y)=>{jumps.push([x,y]); marks.find(m=>m.dataset.x===x).isConnected=false;},
  ewT:key=>key,inner:{querySelector:sel=>sel==='.wnode.city.me'?near:lay}
};
vm.createContext(ctx);vm.runInContext(extract('function worldMapTarget(','function drawMapDetails(')+extract('function mapFarMarks(','// cells that already hold'),ctx);
ctx.mapFarMarks(ctx.inner,true);
assert.equal(marks[0].attributes.role,'button');
assert.equal(marks[0].tabIndex,0);
assert.match(marks[1].attributes['aria-label'],/wmap\.you_tag.*X5 Y10/);
doc.activeElement=marks[0]; marks[0].onkeydown({key:'Enter',preventDefault(){}});
doc.activeElement=marks[1]; marks[1].onkeydown({key:' ',preventDefault(){}});
assert.deepEqual(jumps,[[18,70],[5,10]]);
assert.deepEqual(focused,[['base control',true],['own castle',true]],'keyboard focus survives removal of each overview marker without scrolling');
doc.activeElement=null; marks[0].click();
assert.equal(focused.length,2,'pointer activation does not move keyboard focus');
ctx._teleMode=true;
marks=[marker(false,18,70),marker(true,5,10)];
ctx.mapFarMarks(ctx.inner,true);
assert(marks.every(m=>m.tabIndex===-1&&m.attributes['aria-disabled']==='true'));
marks[0].onkeydown({key:'Enter',preventDefault(){assert.fail('disabled marker received keyboard activation');}});
assert.equal(jumps.length,3);
console.log('World Map overview markers can be focused and activated without a pointer');
