'use strict';
// Phil 7 Dec 2026: "Let's use the same math as the tears, 5% of the heroes hp is carried back of each resource" - the attacker's heroes
// still standing carry home 5 % of their max HP from EACH resource (4 minerals + Tears of Blood), capped by what the defender has.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(process.argv[2]||'server.js','utf8');
const a=src.indexOf('const PLUNDER_CARRY_HP_PCT='),b=src.indexOf('function commitWallGrace(',a);
assert(a>=0&&b>a,'real castle attack must have a carry-based plunder step');
const keys=['iron','crystal','silver','coal'],settled=[],tx=[];
const shrine={plunderPct:0,vaultPct:0};
const c=vm.createContext({kingPlunderPct:()=>0, /* v1547: no World Tree reign */ ACADEMY_ECON:{RESOURCES:keys},ensureAcad:u=>u.acad,
  acadCollect:(A,now)=>{settled.push(now);A.res.iron+=A.unbooked||0;A.unbooked=0;},
  ledTx:(u,src,delta)=>tx.push({who:u.id,src,delta}),
  WAR_SHRINE:{pct:(s,k)=>s?(s[k]||0):0,levelMul:require(require('node:path').join(__dirname,'..','server','war-shrine.js')).levelMul},ledPlayerLevel:l=>l.lv||10,ensureLedger:u=>(u.led=u.led||{tears:0}),ECON_CAP:{tears:1e7},guildResPct:()=>0,guildStorehousePct:()=>0});   // v1510: no guild research here
vm.runInContext(src.slice(a,b),c);
const atk={id:'a',gold:77,gems:48,acad:{res:{iron:100,crystal:0,silver:0,coal:90}},led:{tears:5}};
const def={id:'d',gold:55,gems:33,acad:{res:{iron:990,crystal:899,silver:2,coal:250},unbooked:10},led:{tears:30}};
const jsonify=o=>JSON.parse(JSON.stringify(o));
assert.equal(c.plunderCarry([{hp:0,maxHp:5000},{hp:10,maxHp:600},{hp:400,maxHp:400}]),1000,'only standing heroes carry (their max HP)');
assert.equal(c.cityPlunder(atk,def,0,1,1000),null,'no wall damage, no plunder');
assert.equal(c.cityPlunder(atk,def,8,1,0),null,'nobody standing, nothing carried');
assert.equal(c.cityPlunder(atk,{...def,isNpc:true},8,1,1000),null);
assert.equal(settled.length,0);
// 1,000 HP standing -> 50 of EACH resource, never more than the pile
assert.deepEqual(jsonify(c.cityPlunder(atk,def,8,6000,1000)),{iron:50,crystal:50,silver:2,coal:50,tears:30});
assert.deepEqual(def.acad.res,{iron:950,crystal:849,silver:0,coal:200});
assert.deepEqual(atk.acad.res,{iron:150,crystal:50,silver:2,coal:140});
assert.equal(def.led.tears,0); assert.equal(atk.led.tears,35);
assert.deepEqual(settled,[6000,6000]);
assert.deepEqual(jsonify(tx),[{who:'a',src:'city-plunder',delta:{iron:50,crystal:50,silver:2,coal:50,tears:30}},
  {who:'d',src:'city-plunder',delta:{iron:-50,crystal:-50,silver:-2,coal:-50,tears:-30}}]);
// War Shrine: Plunderer +20 % carry, defender's Vault Guard locks 90 % of each pile
atk.led.shrine={plunderPct:20}; def.led.shrine={vaultPct:90};
assert.deepEqual(jsonify(c.cityPlunder(atk,def,8,6001,1000)),{iron:60,crystal:60,silver:0,coal:20,tears:0});
assert.deepEqual([atk.gold,atk.gems,def.gold,def.gems],[77,48,55,33]);
assert(keys.every(k=>def.acad.res[k]>=0));
// Ember's 8 Dec check: 'the same math as the tears' includes the level gap - a target 2 levels below gives 90 %, 2 above gives 120 %
atk.led.shrine={}; def.led.shrine={}; Object.assign(def.acad.res,{iron:5000,crystal:5000,silver:5000,coal:5000}); def.led.tears=5000;
def.led.lv=8; assert.equal(c.cityPlunder(atk,def,8,6002,1000).iron,45,'2 levels below: 90 % of 50');
def.led.lv=12; assert.equal(c.cityPlunder(atk,def,8,6003,1000).iron,60,'2 levels above: 120 % of 50');
def.led.lv=10;
// the defender never loses Tears the attacker cannot hold
atk.led.tears=1e7-7; const t0=def.led.tears, got=c.cityPlunder(atk,def,8,6004,1000);
assert.equal(got.tears,7); assert.equal(def.led.tears,t0-7); assert.equal(atk.led.tears,1e7);
console.log('City plunder: standing heroes carry 5% of their HP from each resource; gold and diamonds untouched');
