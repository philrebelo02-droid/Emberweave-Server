'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_WHEEL_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const i=page.indexOf("  zone.addEventListener('wheel',"),j=page.indexOf("  let _pd=0",i);
assert(i>=0&&j>i);
let wheel,prevented=0,closed=0;const zoom=[];
const ctx={
  zone:{addEventListener(type,fn,opts){assert.equal(type,'wheel');assert.equal(opts.passive,false);wheel=fn;}},
  worldZoom:1.6,closeCityMenu(){closed++;},worldZoomTo:(...values)=>zoom.push(values)
};
vm.createContext(ctx);
const h=page.indexOf('function wmHandleWheel('),end=page.indexOf('// desktop click-drag panning',h);
vm.runInContext((h>=0?page.slice(h,end):'')+page.slice(i,j),ctx);
const event=(dx,dy)=>({deltaX:dx,deltaY:dy,ewGameX:20,ewGameY:40,preventDefault(){prevented++;}});
wheel(event(98,0));
assert.equal(prevented,0,'a horizontal gesture should retain its native scroll');
assert.equal(closed,0);
assert.deepEqual(zoom,[],'a horizontal gesture is not a zoom command');
wheel(event(0,-90));wheel(event(0,90));
assert.equal(prevented,2);assert.equal(closed,2);
assert.deepEqual(zoom,[[1.6*1.12,20,40],[1.6*(1/1.12),20,40]]);
console.log('World Map wheel zoom ignores horizontal-only gestures');
