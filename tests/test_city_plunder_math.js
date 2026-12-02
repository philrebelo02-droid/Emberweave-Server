'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(process.argv[2]||'server.js','utf8');
const a=src.indexOf('function cityPlunder('),b=src.indexOf('function commitWallGrace(',a);
assert(a>=0&&b>a,'real castle attack must have a mineral-only plunder step');
const keys=['iron','crystal','silver','coal'],settled=[],tx=[];
const c=vm.createContext({ACADEMY_ECON:{RESOURCES:keys},ensureAcad:u=>u.acad,
  acadCollect:(A,now)=>{settled.push(now);A.res.iron+=A.unbooked||0;A.unbooked=0;},
  ledTx:(u,src,delta)=>tx.push({who:u.id,src,delta})});
vm.runInContext(src.slice(a,b),c);
const atk={id:'a',gold:77,gems:48,acad:{res:{iron:100,crystal:0,silver:0,coal:90}}};
const def={id:'d',gold:55,gems:33,acad:{res:{iron:990,crystal:899,silver:2,coal:250},unbooked:10}};
const jsonify=o=>JSON.parse(JSON.stringify(o));
assert.equal(c.cityPlunder(atk,def,0,1),null);
assert.equal(c.cityPlunder(atk,{...def,isNpc:true},8,1),null);
assert.equal(settled.length,0);
assert.deepEqual(jsonify(c.cityPlunder(atk,def,8,6000)),{iron:40,crystal:35,silver:0,coal:10});
assert.deepEqual(def.acad.res,{iron:960,crystal:864,silver:2,coal:240});
assert.deepEqual(atk.acad.res,{iron:140,crystal:35,silver:0,coal:100});
assert.deepEqual(settled,[6000,6000]);
assert.deepEqual(jsonify(tx),[{who:'a',src:'city-plunder',delta:{iron:40,crystal:35,silver:0,coal:10}},
  {who:'d',src:'city-plunder',delta:{iron:-40,crystal:-35,silver:0,coal:-10}}]);
assert.deepEqual(jsonify(c.cityPlunder(atk,def,8,6001)),{iron:38,crystal:34,silver:0,coal:9});
assert.deepEqual([atk.gold,atk.gems,def.gold,def.gems],[77,48,55,33]);
assert(keys.every(k=>def.acad.res[k]>=0));
console.log('City plunder transfers the right fraction of each accrued mineral and leaves gold and diamonds alone');
