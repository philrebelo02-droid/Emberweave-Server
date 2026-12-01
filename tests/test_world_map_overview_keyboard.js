'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_MARK_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const extract=(first,last)=>{const i=page.indexOf(first),j=page.indexOf(last,i);assert(i>=0&&j>i);return page.slice(i,j);};
const jumps=[];
const marker=(me,x,y)=>({
  dataset:{x,y},attributes:{},classList:{contains:key=>key==='me'&&me},
  setAttribute(name,value){this.attributes[name]=value;},
  click(){this.onclick({stopPropagation(){}});}
});
let marks=[marker(false,18,70),marker(true,5,10)];
const lay={dataset:{},style:{},querySelectorAll:()=>marks};
const ctx={
  LANG:{cur:'en'},_teleMode:false,worldZoom:1,
  myCastlePos:()=>({x:5,y:10}),mapFarTargets:()=>[{x:18,y:70}],coordOf:(x,y)=>({cx:x,cy:y}),
  mapZoomCloseAt:(x,y)=>jumps.push([x,y]),ewT:key=>key,inner:{querySelector:()=>lay}
};
vm.createContext(ctx);vm.runInContext(extract('function worldMapTarget(','function drawMapDetails(')+extract('function mapFarMarks(','// cells that already hold'),ctx);
ctx.mapFarMarks(ctx.inner,true);
assert.equal(marks[0].attributes.role,'button');
assert.equal(marks[0].tabIndex,0);
assert.match(marks[1].attributes['aria-label'],/wmap\.you_tag.*X5 Y10/);
marks[0].onkeydown({key:'Enter',preventDefault(){}});
marks[1].onkeydown({key:' ',preventDefault(){}});
assert.deepEqual(jumps,[[18,70],[5,10]]);
ctx._teleMode=true;
marks=[marker(false,18,70),marker(true,5,10)];
ctx.mapFarMarks(ctx.inner,true);
assert(marks.every(m=>m.tabIndex===-1&&m.attributes['aria-disabled']==='true'));
marks[0].onkeydown({key:'Enter',preventDefault(){assert.fail('disabled marker received keyboard activation');}});
assert.equal(jumps.length,2);
console.log('World Map overview markers can be focused and activated without a pointer');
