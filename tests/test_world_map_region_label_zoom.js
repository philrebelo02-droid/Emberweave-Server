'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_REGION_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
assert.match(page,/#wzoneInner\[data-details="1"\] \.wmRegionName\{opacity:0;visibility:hidden/,
  'only region names hide at the castle detail gate');
assert.match(page,/if\(z.type==='region'\) pane.firstElementChild.classList.add\('wmRegionName'\)/);
assert.match(page,/prefers-reduced-motion:reduce\)\{#wzoneInner \.wmRegionName\{transition:none/);
const a=page.indexOf('function applyMapLOD()'),b=page.indexOf('function wmNameLines(',a);
assert(a>=0&&b>a);
let across=140, level=9, draw=0, remove=0, far=false;
const zone={clientWidth:1280,clientHeight:720},label={style:{}};
const inner={dataset:{},querySelector:()=>null,classList:{toggle(k,v){assert.equal(k,'wfar');far=v;}},
  querySelectorAll(s){return s==='.worldZoneLabel'?[label]:[{remove(){remove++;}}];}};
const RL={z:1,cellPx:1},ctx=vm.createContext({
  worldZoom:1,WORLD_W:11000,WM_PIECES_MAX_SQ:128,REALM_MAP:{META:{cols:800,tile:512,levels:[RL]}},
  document:{getElementById:k=>k==='wzoneInner'?inner:zone},mapVisibleSquares:()=>({}),
  wzLeft:()=>0,wzTop:()=>0,worldPictureLevelForViewport:()=>level,worldPictureTilesForViewport:()=>[],
  realmLevelFor:()=>RL,realmTilesForView:()=>[],wmDetailTiles:()=>[],wmPreloadNeigh(){},paintRealmTiles(){},queueTeleGhosts(){},
  wmSquaresAcross:()=>across,drawMapDetails(){draw++;},mapViewChangedSoon(){},mapFarMarks(_,on){assert.equal(on,far);}
});
vm.runInContext(page.slice(a,b),ctx);
function zoom(sq,details,visibility){
  across=sq;
  ctx.applyMapLOD();
  assert.equal(inner.dataset.details,details);
  assert.equal(label.style.display,visibility,'existing whole-world label behavior is preserved');
  assert.equal(far,details==='0');
}
zoom(129,'0','');
zoom(128,'1','');
assert.equal(draw,1);
zoom(127,'1','');
assert.equal(draw,1,'only one redraw on entering the detail range');
zoom(130,'0','');
assert.equal(remove,2);
level=1;
zoom(800,'0','none');
console.log('Region names use the same zoom gate as castle markers without changing other map labels');
