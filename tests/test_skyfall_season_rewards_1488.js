'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const R=require('../server/skyfall-season-rewards.js');
test('power share for 1, 4, 10 and 30 senders with stable ties and no reserves',()=>{
  for(const [n,expected] of [[1,[1,0,0,0]],[4,[1,0,2,1]],[10,[1,1,5,3]],[30,[1,3,18,8]]]){
    const input=Array.from({length:n},(_,i)=>({uid:'p'+String(i).padStart(2,'0'),power:1000-i,sent:1}));
    input.push({uid:'reserve',power:1e8,sent:0},{uid:'p00',power:100,sent:1});
    const roster=R.rank(input);
    assert.equal(roster.length,n);
    assert.equal(roster[0].uid,'p00');
    assert.deepEqual([100,90,75,50].map(p=>roster.filter(x=>x.share===p).length),expected);
  }
  assert.deepEqual(R.rank([{uid:'z',power:90,sent:1},{uid:'a',power:90,sent:1}]).map(x=>x.uid),['a','z']);
});
test('approved v3 base and per-share rounding',()=>{
  assert.deepEqual(R.reward('champion',100),{diamonds:1050,resources:7,gold:7,scrolls:34,guildCoins:3500,teleport:1,shields:2,academy:20,title:true});
  assert.deepEqual(R.reward('champion',75),{diamonds:788,resources:6,gold:6,scrolls:26,guildCoins:2625,teleport:1,shields:2,academy:15,title:true});
  for(const [place,levels] of [['champion',[20,18,15,10]],['finalist',[17,15,13,9]],['semi',[14,13,11,7]],['quarter',[10,9,8,5]],['round16',[7,6,5,4]]])
    assert.deepEqual([100,90,75,50].map(p=>R.reward(place,p).academy),levels);
  assert.equal(R.reward('champion',0),null);
  // v1546 (Phil 16 Dec 2026 ~13:00: "Good, remove the guild exp and arena coins"): no guild experience column in any place
  for(const place of Object.keys(R.PLACES))assert.equal(Object.hasOwn(R.PLACES[place],'guildExp'),false);
  assert.deepEqual(R.PLACES.round16,{diamonds:140,resources:1,gold:1,scrolls:4,guildCoins:560,teleport:0,shields:0,academy:7});
});
test('temporary levels never alter the Academy building and expire exactly at 14 days',()=>{
  const at=1_800_000_000_000,row=R.boost('t1',20,at);
  for(const k of R.TRACKS)assert.equal(R.level(60,k,row,row.expiresAt-1),80);
  assert.equal(R.level(60,'academy',row,row.expiresAt-1),60);
  assert.equal(R.level(60,'atk',row,row.expiresAt),60);
  assert.equal(row.expiresAt-at,14*86400000);
  assert.equal(R.level(60,'atk',row,at-1),60);
});

test('placement ignores unsettled matches, byes and later round repeats do not inflate power',()=>{
  const rows=R.sentRows({citadels:[{defenders:[
    {memberId:'a',line:0,power:100,lineSnapshot:[{}]},
    {memberId:'a',line:0,power:100,lineSnapshot:[{}]},
    {memberId:'a',line:1,power:20,lineSnapshot:[{}]},
    {memberId:'reserve',line:0,power:999}
  ]}]});
  assert.equal(rows.length,2);
  const t={rounds:[{name:'QF',matchIds:['q','bye']},{name:'SF',matchIds:['s']},{name:'F',matchIds:['f']}],
    matches:{
      q:{state:'finished',aGuildId:'A',bGuildId:'Q',winnerGuildId:'A',seasonEndedAt:100,seasonSent:{A:rows}},
      bye:{state:'finished',aGuildId:'B',bGuildId:null,winnerGuildId:'B',seasonEndedAt:100},
      s:{state:'finished',aGuildId:'A',bGuildId:'S',winnerGuildId:'A',seasonEndedAt:200,seasonSent:{A:[{...rows[0],power:110}]}},
      f:{state:'live',aGuildId:'A',bGuildId:'B'}
    }};
  assert.deepEqual(R.rank(R.sentFor(t,'A')),[{uid:'a',power:130,rank:1,share:100}]);
  assert.deepEqual(R.placements(t),[{gid:'Q',place:'quarter',endedAt:100},{gid:'S',place:'semi',endedAt:200}]);
  Object.assign(t.matches.f,{state:'finished',winnerGuildId:'B',seasonEndedAt:300});
  assert.deepEqual(R.placements(t).slice(-2),[{gid:'B',place:'champion',endedAt:300},{gid:'A',place:'finalist',endedAt:300}]);
});
