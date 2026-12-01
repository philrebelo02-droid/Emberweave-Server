'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const REALM_MAP=require('../world-realm.js');
const {GEO}=REALM_MAP;
const page=fs.readFileSync(process.env.WM_TELE_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const start=page.indexOf('function occupiedCells(){');
const end=page.indexOf('// draw a faded green',start);
assert(start>=0&&end>start);
const field=[
  {status:'open',x:GEO.mineX(12),y:GEO.mineY(12)},
  {status:'working',x:GEO.mineX(24),y:GEO.mineY(24)},
  {status:'depleted',x:GEO.mineX(36),y:GEO.mineY(36)}
];
const ctx={
  REALM_MAP,worldMines:()=>field,
  myCastlePos:()=>({x:GEO.cornerX(48),y:GEO.cornerY(48)}),
  worldCities:()=>[],mineAvailable:m=>m.status==='open'
};
vm.createContext(ctx);
vm.runInContext(page.slice(start,end),ctx);
for(const node of field){
  const keys=GEO.mineKeys(node.x,node.y);
  assert.equal(keys.length,4);
  for(const key of keys) assert(ctx.occupiedCells().has(key),node.status+' mine should reserve '+key);
}
const staleKey=GEO.mineKeys(field[2].x,field[2].y)[0];
field.pop();
assert(!ctx.occupiedCells().has(staleKey),'a node no longer in the field does not reserve its old cells');
console.log('World Map teleport previews reserve all current field nodes');
