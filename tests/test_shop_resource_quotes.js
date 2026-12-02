'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(process.argv[2]||'server.js','utf8');
const a=src.indexOf('const SHOP_RES_COSTS='), b=src.indexOf('/* v1050 (Phil 7 Oct',a);
assert(a>=0&&b>a,'resource and gold buy must share a server-owned quote');
const rows=[4,4,5,5,6,6,7,7,8,8,8,8,8,8,8,8];
const c=vm.createContext({ACADEMY_ECON:require('../server/academy-economy.js'),SKILL_UP_BASE_SRV:[300,220,260,400],SKILL_COST_R_SRV:1.04,
  ledPlayerLevel:l=>l.level,patronRow:(l,k)=>{assert.equal(k,'resBuys');return rows[l.egp];},nyDayKey:()=> 'fixture-day',ensureLedger:u=>u.led});
vm.runInContext(src.slice(a,b),c);
for(const [level,res,gold] of [[1,100,1180],[39,1110,5036],[40,1170,5239],[41,1230,5448],[60,3330,11477],[100,38200,55100],[120,79520,55100]]){
  assert.equal(c.resShopAmount(level),res);
  assert.equal(c.goldShopAmount(level),gold);
}
for(const [egp,max] of rows.entries()){
  const led={egp,level:40,edp:15};
  for(const [used,cost] of [20,20,30,30,50,50,100,100].entries()){
    const quote=c.resShopQuote(led,{day:'fixture-day',res:used});
    assert.equal(quote.max,max);assert.equal(quote.eligible,used<max);
    assert.equal(quote.cost,used<max?cost:null);
    assert.equal(quote.each,1170);
  }
}
const u={led:{shop:{day:'previous-day',gold:4,food:2,res:3}}};
assert.equal(c.shopState(u).res,0);
assert.equal(c.shopState(u).gold,0);
console.log('Resource and gold quotes match the per-level math and EGP-only allowance');
