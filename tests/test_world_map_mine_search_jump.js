'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_MINE_JUMP_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const i=page.indexOf('function showMineSearchResult('),j=page.indexOf('function openMineSearch(',i);
assert(i>=0&&j>i,'the search row has a dedicated zoom-aware selection action');
assert.match(page,/const r=rows\[\+el\.dataset\.mi\]; if\(!r\) return; close\(\);\s*showMineSearchResult\(r\.m\)/);
const m={x:37.21,y:61.8};
const calls=[];
let detailed=false;
const ctx={
  mapDetailsOn:()=>detailed,coordOf:()=>({cx:371,cy:619}),
  mapZoomCloseAt:(x,y)=>calls.push(['reveal',x,y]),centerOnCoord:(x,y)=>calls.push(['center',x,y]),
  openMineInfo:node=>calls.push(['info',node])
};
vm.createContext(ctx);vm.runInContext(page.slice(i,j),ctx);
ctx.showMineSearchResult(m);
assert.deepEqual(calls,[['reveal',37.21,61.8],['info',m]]);
calls.length=0;detailed=true;ctx.showMineSearchResult(m);
assert.deepEqual(calls,[['center',371,619],['info',m]]);
console.log('Find Mines reveals the chosen node from overview zoom without changing a close zoom');
