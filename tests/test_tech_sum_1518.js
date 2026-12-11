'use strict';
// v1518 (10 Dec 2026, found by the 24 h load test's CPU profile): techTotalSrv re-added every Academy research level on every hero card
// power - 47% of the game thread at 2,000 players. It now keeps one running total per track. This test loads the real server.js lines
// and checks the new total equals the old loop BIT FOR BIT on every track at levels 0..400 (plus missing / negative / odd levels),
// in any order of first use, and that the rounded flats (techFlatSrv, what the hero card adds) are unchanged.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
let P=0; const ok=(c,n)=>{assert.ok(c,n);P++;console.log('  ok   '+n);};
const S=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
const grab=re=>{const m=S.match(re);assert(m,'server.js lost '+re);return m[0];};
const src=[grab(/const TECH_BASE_SRV=\{[^\n]*\n/),grab(/const TECH_GROWTH_SRV=[^\n]*\n/),grab(/function techGainSrv\([^\n]*\n/),
  grab(/const TECH_CUM_SRV=[^\n]*\n/),grab(/function techTotalSrv\(A,k\)\{[\s\S]*?return c\[lvl\]; \}\n/),grab(/function techTotalSrvSlow\([^\n]*\n/),
  grab(/function techFlatSrv\([^\n]*\n/)].join('')+'\n({TECH_BASE_SRV,techTotalSrv,techTotalSrvSlow,techFlatSrv,TECH_CUM_SRV})';
const make=()=>vm.runInNewContext(src,{Math,Object});
ok(/acadCombatOf[\s\S]{0,200}techFlatSrv\(A,'atk'/.test(S),'the hero card still reads the Academy through techFlatSrv');
const T=make(), keys=Object.keys(T.TECH_BASE_SRV).concat(['unknown_track']);
let n=0,bad=[];
for(const k of keys) for(let l=0;l<=400;l++){ const A={lv:{[k]:l}}; n++;
  if(!Object.is(T.techTotalSrv(A,k),T.techTotalSrvSlow(A,k))) bad.push(k+'@'+l);
  for(const pct of [100,50,35,0]) if(T.techFlatSrv(A,k,pct)!==Math.round(Math.round(T.techTotalSrvSlow(A,k))*pct/100)) bad.push(k+'@'+l+'%'+pct); }
ok(bad.length===0,'every track, levels 0..400, totals bit-identical and flats identical ('+n+' cases'+(bad.length?' BAD '+bad.slice(0,5):'')+')');
const T2=make(); bad=[];
for(const k of keys) for(const l of [400,3,250,0,399,1,120,7]) if(!Object.is(T2.techTotalSrv({lv:{[k]:l}},k),T2.techTotalSrvSlow({lv:{[k]:l}},k))) bad.push(k+'@'+l);
ok(bad.length===0,'first use at a high level then lower levels gives the same numbers');
ok(T.techTotalSrv(null,'atk')===0&&T.techTotalSrv({},'atk')===0&&T.techTotalSrv({lv:{}},'atk')===0,'no Academy / no level = 0');
ok(Object.is(T.techTotalSrv({lv:{atk:5000}},'atk'),T.techTotalSrvSlow({lv:{atk:5000}},'atk'))&&T.TECH_CUM_SRV.atk.length<=4097,'a corrupt huge level gives the old answer and never grows the table');
ok(T.techTotalSrv({lv:{atk:-5}},'atk')===0&&T.techTotalSrvSlow({lv:{atk:-5}},'atk')===0,'a negative level = 0, as before');
ok(Object.is(T.techTotalSrv({lv:{atk:'12'}},'atk'),T.techTotalSrvSlow({lv:{atk:'12'}},'atk'))&&Object.is(T.techTotalSrv({lv:{atk:7.9}},'atk'),T.techTotalSrvSlow({lv:{atk:7.9}},'atk')),'text and fractional levels read the same as before');
const A={lv:{atk:60,hp:60,ap:60,heal:60,armor:60,mr:60,crit:60,critres:60}};
let t=process.hrtime.bigint(); for(let i=0;i<20000;i++) for(const k in A.lv) T.techTotalSrvSlow(A,k); const slow=Number(process.hrtime.bigint()-t)/1e6;
t=process.hrtime.bigint(); for(let i=0;i<20000;i++) for(const k in A.lv) T.techTotalSrv(A,k); const fast=Number(process.hrtime.bigint()-t)/1e6;
console.log('  info 160k level-60 totals: old '+slow.toFixed(1)+' ms, new '+fast.toFixed(1)+' ms');
ok(fast<slow,'the new total is faster than the old loop');
console.log('test_tech_sum_1518: '+P+' passed');
// v1518 part 2: no durable commit hands the whole receipt table to finish() (it walked every receipt on every Hut / Academy read)
{ const calls=S.split('\n').filter(l=>/durableUserCommit\(/.test(l)&&!/^function durableUserCommit/.test(l));
  ok(!calls.some(l=>/durableUserCommit\([^;]*,DB\.idem[,)]/.test(l)),'no durableUserCommit call passes DB.idem itself ('+calls.length+' calls)');
  ok(!/\):DB\.idem;/.test(S),'a march save with no receipt key passes an empty overlay, not the table');
  ok(/function idemOverlay\(\)\{ if\(!DB\.idem\) DB\.idem=\{\}; return Object\.create\(DB\.idem\); \}/.test(S),'idemOverlay is an empty overlay on the live table');
  ok(/overlay=!!proto&&Object\.getPrototypeOf\(proto\)!==null/.test(S),'finish() still reads an object whose prototype is the live table as an overlay');
  console.log('test_tech_sum_1518 (with receipts): '+P+' passed'); }
