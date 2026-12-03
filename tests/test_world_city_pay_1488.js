'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const P=require('../server/world-city-pay.js');
const h=P.HOUR, start=1_800_000_000_000;
const city=(id,guardLevel,capital=false)=>({id,kind:'city',guardLevel,capital});
const small=city('a',5), large=city('b',6), capital=city('c',10,true);
test('approved city orders only and 18 completed hourly payouts',()=>{
  assert.deepEqual([small,large,capital].map(s=>P.rule(s,s.capital).each),[20,50,80]);
  assert.equal(P.rule({kind:'oasis',guardLevel:10},false),null);
  const stay=P.stay(start);
  assert.equal(stay.expiresAt,start+18*h);
  assert.equal(P.due(stay,start+h-1).hours,0);
  assert.equal(P.due(stay,start+h).hours,1);
  assert.equal(P.due(stay,start+99*h).hours,18);
  const pay=P.due(stay,start+9*h);
  stay.paidHours=pay.through;
  assert.equal(P.due(stay,start+9*h).hours,0);
  assert.equal(P.due(stay,start+99*h).hours,9);
});
test('top 3 stable ordering and additive bonuses',()=>{
  const rows=[small,city('z',6),large,capital,city('d',9,true)];
  assert.deepEqual(P.top(rows, s=>s.capital),{pct:16,sites:['c','d','b']});
  assert.equal(P.top([small,large,capital],s=>s.capital).pct,13);
});
test('defense coins respect combined city cap and wallet cap',()=>{
  assert.equal(P.defenseCoins(399,0,99999),1);
  assert.equal(P.defenseCoins(0,99990,99999),9);
  assert.equal(P.defenseCoins(0,0,99999),20);
  assert.equal(P.defenseCoins(400,0,99999),0);
});
