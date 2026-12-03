'use strict';

const HOUR=60*60*1000, STAY_HOURS=18, DEFENSE_COINS=20, DAY_CAP=400;
const RULES=Object.freeze({
  small:Object.freeze({tier:'small',each:20,bonus:3}),
  large:Object.freeze({tier:'large',each:50,bonus:4}),
  capital:Object.freeze({tier:'capital',each:80,bonus:6})
});
function rule(site,isCapital=false){
  return site?.kind==='city'?RULES[isCapital?'capital':site.guardLevel>=6?'large':'small']:null;
}
function stay(stationedAt){
  if(!Number.isFinite(stationedAt)||stationedAt<=0)throw new RangeError('Invalid station arrival');
  return {stationedAt,expiresAt:stationedAt+STAY_HOURS*HOUR,paidHours:0};
}
function due(row,now){
  const elapsed=Number.isFinite(now)?Math.floor((Math.min(now,row.expiresAt)-row.stationedAt)/HOUR):0;
  const through=Math.max(0,Math.min(STAY_HOURS,elapsed));
  const paid=Math.max(0,Math.min(STAY_HOURS,row.paidHours|0));
  return {through:Math.max(through,paid),hours:Math.max(0,through-paid),expired:now>=row.expiresAt,
    nextAt:through<STAY_HOURS?row.stationedAt+(Math.max(through,paid)+1)*HOUR:null};
}
function top(sites,isCapital){
  const rows=sites.flatMap(s=>{const r=rule(s,isCapital(s));return r?[{id:s.id,pct:r.bonus}]:[];})
    .sort((a,b)=>b.pct-a.pct||a.id.localeCompare(b.id)).slice(0,3);
  return {pct:rows.reduce((n,r)=>n+r.pct,0),sites:rows.map(r=>r.id)};
}
function defenseCoins(paid,wallet,limit){
  return Math.max(0,Math.min(DEFENSE_COINS,DAY_CAP-(paid|0),limit-wallet));
}
module.exports={HOUR,STAY_HOURS,DEFENSE_COINS,DAY_CAP,rule,stay,due,top,defenseCoins};
