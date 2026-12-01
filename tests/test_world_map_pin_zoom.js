'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_PINS_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const start=page.indexOf('function applyWorldZoom(){'), end=page.indexOf('// scroll so the player',start);
assert(start>=0&&end>start);
const markerStart=page.indexOf('function mapZoomCloseAt('),markerEnd=page.indexOf('function mapFarMarks(',markerStart);
assert(markerStart>=0&&markerEnd>markerStart);
const pins=[{style:{zoom:'1'}},{style:{zoom:'1'}}];
const inner={style:{setProperty(){}},classList:{toggle(){}},querySelectorAll(selector){
  assert.equal(selector,'#telePin,#coordPin');
  return pins;
}};
const zone={clientWidth:600,clientHeight:300};
const ctx={
  document:{getElementById:id=>id==='wzoneInner'?inner:id==='wzone'?zone:null},
  window:{},WORLD_W:1000,WORLD_H:1000,GRID_COLS:1000,WM_PIECES_MAX_SQ:160,WM_LABEL_MAX_SQ:64,
  wmSquaresAcross:()=>100,_worldTreeControlUI:null,worldZoom:1,
  applyMapLOD(){},wmSyncMarchClockZoom(){},closeCityMenu(){},wzSetTop(){},worldZoomBounds:()=>({min:0.6,max:50})
};
vm.createContext(ctx);
vm.runInContext(page.slice(start,end)+page.slice(markerStart,markerEnd),ctx);
ctx.mapZoomCloseAt(50,50);
assert(ctx.worldZoom>2,'far marker enters close zoom');
for(const pin of pins) assert(Math.abs(Number(pin.style.zoom)*ctx.worldZoom-1)<1e-8,'pin keeps the same screen size on the marker jump');
ctx.worldZoom=2;
ctx.applyWorldZoom();
for(const pin of pins) assert.equal(pin.style.zoom,'0.5');
console.log('World Map pins stay screen-sized across zoom paths');
