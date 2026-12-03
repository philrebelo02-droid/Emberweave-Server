'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('../server/world-rally.js');
const start=1_800_000_000_000;
const a={uid:'a',name:'A',heroIds:['h1']}, b={uid:'b',name:'B',heroIds:['h2']};
const make=wait=>R.create({id:'r',guildId:'g',starter:a,target:{type:'city',id:'c',name:'City',x:6,y:7},origin:{x:1,y:2},now:start,wait});
test('only the approved waits, exact server deadline, and persisted order',()=>{
  assert.equal(make(15),null);
  for(const min of [5,10,30]) assert.equal(make(min).departAt,start+min*60_000);
  const r=make(5);
  assert.equal(R.join(r,b,r.departAt-1,300_000),null);
  assert.equal(R.join(r,{...b,uid:'c'},r.departAt,1),'closed');
  assert.equal(R.phaseAt(r,r.departAt-1),'assembling');
  assert.equal(R.phaseAt(r,r.departAt),'due');
  assert.deepEqual(JSON.parse(JSON.stringify(r)).lines.map(x=>x.uid),['a','b']);
});
test('distance, one line per player, cap and withdrawal',()=>{
  const r=make(10);
  assert.equal(R.join(r,b,start,300_001),'too-far');
  assert.equal(R.join(r,b,start,300_000),null);
  assert.equal(R.join(r,b,start,0),'already-joined');
  const helpers=['b','c','d','e','f','g','h','i','j'];
  for(const uid of helpers.slice(1)) assert.equal(R.join(r,{...b,uid},start,0),null);
  assert.equal(r.lines.length,10);
  assert.equal(R.join(r,{...b,uid:'k'},start,0),'full');
  assert.equal(R.join(r,{...b,uid:'j'},start,0),'already-joined');
  assert.equal(R.leave(r,'a',start),'starter');
  assert.equal(R.leave(r,'c',start),null);
  assert.deepEqual(r.lines.map(x=>x.uid),['a',...helpers.filter(x=>x!=='c')]);
  assert.equal(R.join(r,{...b,uid:'k'},start,0),null);
});
test('twice the normal travel, schedule fixed, settlement due after restart',()=>{
  const r=make(5);
  assert.equal(R.travelMs(120_000),240_000);
  R.launch(r,120_000);
  assert.equal(r.arriveAt,r.departAt+240_000);
  const loaded=JSON.parse(JSON.stringify(r));
  assert.equal(R.phaseAt(loaded,r.arriveAt-1),'marching');
  assert.equal(R.phaseAt(loaded,r.arriveAt),'arrived');
  R.finish(loaded,r.arriveAt+1,{won:true});
  assert.equal(R.phaseAt(loaded,r.arriveAt+2),'returning');
  assert.equal(R.phaseAt(loaded,loaded.homeAt),'done');
});
test('defender casualties carry and a single win stops further fights',()=>{
  const r=make(5);
  R.join(r,b,start,0);R.join(r,{...b,uid:'c'},start,0);
  const fought=[];
  const chain=R.fightLines(r.lines,[{key:'guard',hp:60}],(line,foe)=>{
    fought.push([line.uid,foe[0].hp]);
    return {won:line.uid==='b',defenders:[{key:'guard',hp:20}],outcomes:[]};
  });
  assert.deepEqual(fought,[['a',60],['b',20]]);
  assert.deepEqual(chain.results.map(x=>x.uid),['a','b']);
  assert.equal(chain.winner,'b');
});

test('long castle route crossing the Void uses twice the rounded regular march at every endpoint',()=>{
  const normal=1_993_807,from={x:7.4,y:7.4},to={x:97.1,y:97.1},V=require('../server/world-void-timing.js');
  const a=V.plan(from,to,normal),b=V.plan(from,to,normal,R.SLOWDOWN);
  assert.ok(a.pacing.insideFraction>0);
  assert.equal(b.travelMs,2*a.travelMs);
  const r=make(5);
  R.launch(r,a.travelMs,b.travelMs);
  assert.equal(r.arriveAt-r.departAt,2*a.travelMs);
  assert.equal(r.homeAt-r.arriveAt,2*a.travelMs);
  assert.equal(V.matches(from,to,b.travelMs,b.pacing),true);
  assert.equal(V.matches(from,to,b.travelMs+1,b.pacing),false);
});
