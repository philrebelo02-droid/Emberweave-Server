'use strict';
const TRACKS=Object.freeze(['atk','hp','ap','heal','armor','mr','crit','critres']);
const RATE=.15;

// Compute usable Academy points (to three decimal places), keeping a fixed eight-track mix. The price
// callback measures them on this specific hero, using the same power kernel as cards.
function split(power,count,mix,price){
  if(!Number.isFinite(power)||power<0||!Number.isInteger(count)||count<1||count>5||
      TRACKS.some(k=>!(mix[k]>0&&Number.isFinite(mix[k]))))throw RangeError('Invalid rally bonus');
  const each=power/count;
  const all=i=>{
    const points=n=>Object.fromEntries(TRACKS.map(k=>[k,Math.round(n*mix[k]*1000)/1000]));
    const base=price(i,points(0));
    if(!Number.isFinite(base))throw Error('Invalid rally baseline');
    if(!each)return {points:points(0),power:0};
    let low=0,high=1;
    const diff=n=>price(i,points(n))-base;
    while(diff(high)<each&&high<2**24)high*=2;
    for(let j=0;j<28;j++){
      const m=(low+high)/2;
      if(diff(m)<each)low=m;else high=m;
    }
    const best=Math.abs(diff(low)-each)<Math.abs(diff(high)-each)?low:high;
    let stats=points(best),actual=price(i,stats)-base;
    // Integer attack/AP changes can leap over the target. Use the smallest
    // HP correction to close that quantization gap without changing the other tracks.
    if(Math.abs(actual-each)>Math.max(.5,each*.002)){
      const delta=hp=>price(i,{...stats,hp})-base;
      let a=0,b=Math.max(1,Math.ceil(stats.hp)*2);
      while(delta(b)<each&&b<2**24)b*=2;
      while(b-a>1){const m=Math.floor((a+b)/2);if(delta(m)<each)a=m;else b=m;}
      const h=Math.abs(delta(a)-each)<Math.abs(delta(b)-each)?a:b;
      if(Math.abs(delta(h)-each)<Math.abs(actual-each)){actual=delta(h);stats={...stats,hp:h};}
    }
    if(!Number.isFinite(actual)||actual<0)throw Error('Invalid rally preview');
    return {points:stats,power:actual};
  };
  return Array.from({length:count},(_,i)=>all(i));
}
function contribution(lines){
  return lines.filter(l=>Number.isFinite(l.power)&&l.power>0)
    .map(l=>({uid:l.uid,name:l.name,power:l.power,added:l.power*RATE}));
}
module.exports={TRACKS,RATE,split,contribution};
