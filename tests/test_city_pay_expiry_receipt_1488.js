'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const P=require('../server/world-city-pay.js');
const src=fs.readFileSync(process.argv[2]||'server.js','utf8');
const from=src.indexOf('function cityPayTick()'),to=src.indexOf('function siegeState()',from);
assert.ok(from>=0&&to>from);
const staged=1_800_000_000_000,end=staged+2*P.HOUR+1000;
let now=end-500,paid=0;
const line={uid:'u',marchId:'m',arriveAt:staged,cityPay:{stationedAt:staged,expiresAt:end,paidHours:1}};
const holding={type:'guild',id:'g',garrison:[line]},sieges={sites:{s:holding}};
const user={id:'u',guildId:'g'},march={id:'m',depart:staged-350,arriveAt:staged};
const history=[],receipts=new Map();
const c=vm.createContext({Date:{now:()=>now},DB:{cityPayActivatedAt:staged,users:{u:user}},
  PG_BOOT_PENDING:false,WORLD_CITY_PAY_ENABLED:true,WORLD_CITY_PAY:P,
  WORLD_SIEGE:{byId:()=>({name:'City'})},cityPaySite:()=>({each:20}),
  cityPayClock:l=>l.cityPay,siegeState:()=>sieges,_reqCtx:{run:(_ctx,f)=>f()},
  cityPayAccrue:(_u,l,_site,t)=>{const d=P.due(l.cityPay,t);paid+=d.hours*20;l.cityPay.paidHours=d.through;return d;},
  worldCityMarches:()=>[march],siegeLineHome:(_m,t,why)=>({recall:{why},homeAt:t+350}),
  rallyMail:(_u,msg)=>history.push(msg),
  siegeDurable:(leader,key,fn)=>{
    if(receipts.has(key))return receipts.get(key);
    const rsp=fn(leader,sieges);
    if(rsp.ok)receipts.set(key,rsp);
    return rsp;
  }
});
vm.runInContext(src.slice(from,to),c);
c.cityPayTick();
assert.equal(paid,20);
assert.equal(line.cityPay.paidHours,2);
assert.equal(holding.garrison.length,1);
now=end+1;
c.cityPayTick();
assert.equal(holding.garrison.length,0,'expiry must not reuse the same hour receipt');
assert.equal(march.recall.why,'city-pay-expired');
assert.equal(history.length,1);
c.cityPayTick();
assert.equal(paid,20);
assert.equal(history.length,1);
console.log('A still-cached last pay receipt cannot suppress separate expiry return/mail.');
