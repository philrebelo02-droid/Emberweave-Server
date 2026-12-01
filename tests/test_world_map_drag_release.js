'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_DRAG_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const start=page.indexOf('let curWorldZone=null,_wdrag=false');
const end=page.indexOf('// At level 20',start);
assert(start>=0&&end>start);
const doc={},win={};
let flushes=0;
const zone={isConnected:true,scrollLeft:100,scrollTop:200,style:{}};
const ctx={
  zone,_wmRebuildPending:true,wmFlushRebuild:()=>flushes++,
  document:{addEventListener:(event,fn)=>{doc[event]=fn;}},
  window:{addEventListener:(event,fn)=>{win[event]=fn;}}
};
vm.createContext(ctx);
vm.runInContext(page.slice(start,end),ctx);
const begin=()=>vm.runInContext("curWorldZone=zone;_wdrag=true;_wMoved=false;_wsx=10;_wsy=20;_wsl=100;_wst=200;zone.style.cursor='grabbing';",ctx);
const dragging=()=>vm.runInContext('_wdrag',ctx);
const moved=()=>vm.runInContext('_wMoved',ctx);
begin();
doc.mousemove({buttons:1,ewGameX:20,ewGameY:40});
assert.deepEqual([zone.scrollLeft,zone.scrollTop],[90,180]);
assert(dragging()&&moved());
doc.mousemove({buttons:0,ewGameX:80,ewGameY:100});
assert(!dragging(),'returning after an outside release ends the drag');
assert.deepEqual([zone.scrollLeft,zone.scrollTop],[90,180],'hover no longer pans the map');
assert.equal(zone.style.cursor,'grab');
assert.equal(flushes,1,'a waiting map rebuild resumes');
begin();
win.blur();
assert(!dragging()&&moved(),'switching windows cancels the drag without a click');
assert.equal(flushes,2);
begin();
doc.mouseup({button:2});
assert(dragging(),'releasing the secondary button does not end primary drag');
doc.mouseup({button:0});
assert(!dragging()&&!moved(),'an ordinary click is still a click');
assert.equal(flushes,3);
assert.match(page,/zone\.addEventListener\('click',wmIgnoreDragClick,\{capture:true\}\)/,'map intercepts drag clicks before markers');
function click(detail){
  let prevented=false,stopped=false;
  ctx.wmIgnoreDragClick({detail,preventDefault(){prevented=true;},stopImmediatePropagation(){stopped=true;}});
  assert.equal(prevented,stopped);
  return stopped;
}
assert(!click(1),'an ordinary marker click still runs');
begin();
doc.mousemove({buttons:1,ewGameX:20,ewGameY:40});
doc.mouseup({button:0});
assert(click(1),'a click synthesized by releasing a drag cannot open a map target');
assert(!click(0),'keyboard activation is not blocked by the last pointer gesture');
console.log('World Map drag release, queued rebuild, and accidental marker click checks passed');
