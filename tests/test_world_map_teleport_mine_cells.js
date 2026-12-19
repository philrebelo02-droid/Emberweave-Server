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
  worldCities:()=>[],mineAvailable:m=>m.status==='open',
  GUILD_BLDS:[]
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
/* 19 Dec 2026: the server refuses a castle on a guild building; the green preview must not offer that square */
const BLD=require('../server/guild-buildings.js');
const guilds={g1:{id:'g1',name:'G',buildings:{}}};
for(const [i,kind] of Object.keys(BLD.KINDS).entries()) guilds.g1.buildings[kind]={x:GEO.cornerX(60+i*12),y:GEO.cornerY(60),level:1};
const held=BLD.blockedKeys(guilds); assert(held.size>0);
for(const key of held) assert(!ctx.occupiedCells().has(key),'control: free before the building is on the map '+key);
ctx.GUILD_BLDS=BLD.mapView(guilds,Date.now());
for(const key of held) assert(ctx.occupiedCells().has(key),'guild building should reserve '+key);
console.log('World Map teleport previews reserve all '+held.size+' guild building squares');
console.log('World Map teleport previews reserve all current field nodes');
