'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_GRID_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const tree={id:'worldTreeTerrain'}, city={id:'city'}, children=[tree,city];
const inner={
  querySelector(sel){return sel==='#worldTreeTerrain'?tree:children.find(e=>e.className==='wmGridOverlay');},
  insertBefore(node,ref){if(ref)children.splice(children.indexOf(ref),0,node);else children.push(node);}
};
let pressed, saves=0;
const button={setAttribute(k,v){assert.equal(k,'aria-pressed');pressed=v;}};
const ctx={inner,gridButton:button,G:{},saveG(){saves++},
  renderWorldMap(){assert.fail('grid toggle must not rebuild the map or replace the focused button');},
  GRID_COLS:1000,GRID_ROWS:600,GRID_CELL:0.1,REALM_MAP:{GEO:{Y0:20}},wmGridCityMask:()=>'/mask.svg',
  document:{createElement:()=>({style:{},remove(){children.splice(children.indexOf(this),1);}})}};
vm.createContext(ctx);
const start=page.indexOf('function wmSetGridOverlay(');
if(start>=0) vm.runInContext(page.slice(start,page.indexOf('function wmCtlPreferenceKey(',start)),ctx);
const handler=page.match(/(?:gridButton|head\.querySelector\('#wbGrid'\))\.onclick=(\(\)=>\{[^\n]+\});/);
assert(handler,'real grid button handler found');
const click=vm.runInContext(handler[1],ctx);
click();
assert.equal(ctx.G.showGrid,false);
assert.equal(pressed,'false');
assert.deepEqual(children,[tree,city]);
click();
assert.equal(ctx.G.showGrid,true);
assert.equal(pressed,'true');
const [grid]=children;
assert.equal(grid.className,'wmGridOverlay');
assert.match(grid.style.cssText,/top:20%;height:60%/);
assert.equal(grid.style.maskImage,'url("/mask.svg")');
ctx.wmSetGridOverlay(inner,true,button);
assert.deepEqual(children,[grid,tree,city],'keep one overlay below landmarks');
click();
assert.deepEqual(children,[tree,city],'only the overlay is removed');
assert.equal(saves,3);
console.log('World Map grid toggle preserves the map and the focused control');
