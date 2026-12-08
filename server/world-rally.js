'use strict';

const WAIT_MINUTES=Object.freeze([5,10,30]);
const MAX_LINES=10;
const JOIN_MS=300_000;
const SLOWDOWN=2;

function create({id,guildId,starter,target,origin,now,wait}){
  if(!WAIT_MINUTES.includes(wait)) return null;
  return {id,guildId,starterId:starter.uid,target,origin,createdAt:now,departAt:now+wait*60_000,phase:'assembling',rev:1,lines:[{...starter,joinedAt:now}]};
}

function phaseAt(r,now){
  if(r.phase==='assembling') return now<r.departAt?'assembling':'due';
  if(r.phase==='marching') return now<r.arriveAt?'marching':'arrived';
  if(r.phase==='settled') return now<r.homeAt?'returning':'done';
  return r.phase;
}

function join(r,line,now,joinMs){
  if(phaseAt(r,now)!=='assembling') return 'closed';
  if(r.lines.some(l=>l.uid===line.uid)) return 'already-joined';
  if(r.lines.length>=(r.cap||MAX_LINES)) return 'full';   // v1509: War Shrine Siege Camp raises r.cap
  if(!Number.isFinite(joinMs)||joinMs<0||joinMs>JOIN_MS) return 'too-far';
  r.lines.push({...line,joinedAt:now});
  r.rev++;
  return null;
}

function leave(r,uid,now){
  if(phaseAt(r,now)!=='assembling') return 'closed';
  if(uid===r.starterId) return 'starter';
  const i=r.lines.findIndex(l=>l.uid===uid);
  if(i<0) return 'not-joined';
  r.lines.splice(i,1);
  r.rev++;
  return null;
}

function travelMs(normalMs){
  if(!Number.isFinite(normalMs)||normalMs<0) throw new RangeError('Invalid rally travel time');
  return Math.max(1,SLOWDOWN*Math.round(normalMs));
}

function launch(r,normalMs,plannedMs=travelMs(normalMs)){
  if(r.phase!=='assembling') return false;
  r.travel=Math.max(1,plannedMs);
  r.arriveAt=r.departAt+r.travel;
  r.homeAt=r.arriveAt+r.travel;
  r.phase='marching';
  r.rev++;
  return true;
}

function cancel(r,now,reason){
  if(r.phase!=='assembling') return false;
  r.phase='cancelled';
  r.endedAt=now;
  r.reason=reason;
  r.rev++;
  return true;
}

function finish(r,now,result){
  if(phaseAt(r,now)!=='arrived') return false;
  r.phase='settled';
  r.endedAt=now;
  r.homeAt=Math.max(r.homeAt,now+r.travel);
  r.result=result;
  r.rev++;
  return true;
}

function fightLines(lines,initialDefenders,resolve){
  let defenders=initialDefenders;
  const results=[];
  for(const line of lines){
    const result=resolve(line,defenders);
    results.push({...result,uid:line.uid});
    defenders=result.defenders;
    if(result.won) return {won:true,winner:line.uid,results,defenders};
  }
  return {won:false,winner:null,results,defenders};
}

module.exports={WAIT_MINUTES,MAX_LINES,JOIN_MS,SLOWDOWN,create,phaseAt,join,leave,travelMs,launch,cancel,finish,fightLines};
