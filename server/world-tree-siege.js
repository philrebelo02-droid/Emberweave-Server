'use strict';
/* v1546 WORLD TREE ON THE LIVE SIEGES (Phil 16 Dec 2026: "All reward pay outs for events should be switched on").
   The points / winner / Tree buff / line timers of the 1 Oct design, joined onto the sieges the game really runs (DB.worldSieges,
   v1235-v1249). The old separate World Tree routes (/api/world-tree/march/*, DB.worldTreeControl) stay switched off.
   Phil's design (CLAUDE WORKLOG 01OCT2026 0700-0800, World Tree concept 29 Sep, WORLD TREE CHECK 16DEC2026):
     - points: an oasis 1 point per 5 min held, the Tree 1 point per 10 min (world-tree-score.js, unchanged)
     - most points at the end wins; a tie goes to whoever reached the score first (world-tree-ranking.js, unchanged)
     - "Tree buff only applies to the guild that is holding the tree": +10% damage and 1% of max health every 30 s for its heroes in
       the oases it holds; "The moment another guild takes it the buff deactivates"
     - "oases is 8 hours duration before heroes are automatically sent back. World tree is 12 hours"
   Pure: no DB, no clock. server.js reads the calendar and the siege table, keeps DB.worldTreeEvent (the open event's holder history)
   and DB.worldTreeResults (one record per finished event: ranking, winning guild + its leader, the winner hook's state). */
const SCORE=require('./world-tree-score.js'), RANK=require('./world-tree-ranking.js'), BENEFIT=require('./world-tree-benefit.js');
const SITES=Object.freeze(['tree','oasis-nw','oasis-ne','oasis-sw','oasis-se']);
const HOUR=3600000, DAY=86400000;
const STAY_MS=Object.freeze({tree:12*HOUR,oasis:8*HOUR});   // Phil 1 Oct: "oases is 8 hours ... World tree is 12 hours"
const DAMAGE_MUL=1.1, REGEN_PCT=0.01, REGEN_EVERY_MS=BENEFIT.PERIOD;   // +10% damage, 1% max HP every 30 s
const RESULTS_KEEP=24;
const isSite=id=>SITES.includes(String(id));
function stayMs(site){ return site&&site.kind==='tree'?STAY_MS.tree:site&&site.kind==='oasis'?STAY_MS.oasis:null; }
// the open event window from a calendar snapshot (world-tree-calendar.js), or null
function windowOf(cal){
  if(!cal||!cal.configured||cal.phase!=='event'||!Number.isSafeInteger(cal.phaseStartedAt))return null;
  const endsAt=Number.isSafeInteger(cal.phaseEndsAt)&&Math.abs(cal.phaseEndsAt-cal.phaseStartedAt-DAY)<=HOUR?cal.phaseEndsAt:cal.phaseStartedAt+DAY;   // 25 h / 23 h on the night the clocks change
  return {startsAt:cal.phaseStartedAt,endsAt,eventId:'wt-'+cal.phaseStartedAt};
}
function guildOf(rec){ return rec&&rec.type==='guild'&&typeof rec.id==='string'&&rec.id&&rec.id.length<=200&&!['__proto__','constructor','prototype'].includes(rec.id)?rec.id:null; }
function holders(sieges){ const out={}; for(const id of SITES) out[id]=guildOf(sieges&&sieges.sites&&sieges.sites[id]); return out; }
function begin(win){
  return {version:1,eventId:win.eventId||'wt-'+win.startsAt,startsAt:win.startsAt,endsAt:win.endsAt,changes:[],holders:Object.fromEntries(SITES.map(s=>[s,null]))};
}
/* record every holder change since the last look. A capture is dated at the siege's landing (rec.since), a loss at `now`; the history
   stays in time order and inside the event. Returns true when something changed. */
function observe(state,sieges,now){
  const asOf=Math.max(state.startsAt,Math.min(now,state.endsAt)), cur=holders(sieges); let changed=false;
  for(const siteId of SITES){
    const prev=state.holders[siteId]??null, gid=cur[siteId];
    if(gid===prev) continue;
    const last=state.changes.length?state.changes[state.changes.length-1].at:state.startsAt;
    const since=gid?+sieges.sites[siteId].since:NaN;
    const at=Math.max(last,state.startsAt,Math.min(Number.isFinite(since)?since:asOf,asOf));
    state.changes.push({sequence:state.changes.length+1,siteId,at,fromGuildId:prev,toGuildId:gid});
    state.holders[siteId]=gid; changed=true;
  }
  return changed;
}
function control(state,changes,through){ return {version:1,eventId:state.eventId,startsAt:state.startsAt,endsAt:state.endsAt,through,controlChanges:changes}; }
// the running score (points so far); GET-safe: it awards nothing, it only counts the recorded history up to now
function score(state,now){
  if(!state) return null;
  const through=Math.max(state.startsAt,Math.min(now,state.endsAt));
  return SCORE.advance(null,control(state,state.changes,through),through);
}
/* the event is over (its 24 h ran out, or the calendar left it): every holder lets go at `settleAt` (the event-end release), the points
   are counted and the guilds ranked. guilds = DB.guilds (creation time is the ranking's last tie-break; a guild gone since counts 0). */
function finish(state,settleAt,guilds){
  const end=Math.max(state.startsAt,Math.min(settleAt,state.endsAt)), changes=state.changes.map(c=>({...c}));
  for(const siteId of SITES){ const gid=state.holders[siteId]; if(!gid) continue;
    const last=changes.length?changes[changes.length-1].at:state.startsAt;
    changes.push({sequence:changes.length+1,siteId,at:Math.max(last,end),fromGuildId:gid,toGuildId:null}); }
  const c=control(state,changes,state.endsAt), sc=SCORE.advance(null,c,state.endsAt);
  const created={}; for(const row of sc.scores){ const g=guilds&&guilds[row.guildId]; created[row.guildId]={createdAt:Number.isSafeInteger(g&&g.createdAt)&&g.createdAt>=0?g.createdAt:0}; }
  const ranked=RANK.standings(sc,c,created);
  return {version:1,eventId:state.eventId,startsAt:state.startsAt,endsAt:state.endsAt,endedAt:end,rows:ranked.rows,winnerGuildId:ranked.winnerGuildId};
}
// the guild that holds the Tree (only while the event is open), or null
function treeGuild(sieges,open){ return open?holders(sieges).tree:null; }
// Tree buff: an oasis held by the guild that holds the Tree (Phil 1 Oct: "Tree buff only applies to the guild that is holding the tree")
function buffed(sieges,siteId,open){
  const tg=treeGuild(sieges,open); if(!tg||!String(siteId).startsWith('oasis-')) return false;
  return guildOf(sieges&&sieges.sites&&sieges.sites[siteId])===tg;
}
// the +10% damage on a defending line's fight snapshots (a copy for that fight; the stored line is unchanged)
function damageSnaps(snaps){ return snaps.map(s=>({...s,dmgBonusMul2:(Number.isFinite(+s.dmgBonusMul2)&&+s.dmgBonusMul2>0?+s.dmgBonusMul2:1)*DAMAGE_MUL})); }
/* 1% of max health every 30 s for a stationed line while it is buffed; the clock (line.wtRegenAt) starts when the buff starts and is
   dropped the moment it ends, so a lost Tree heals nothing more. A fallen hero (0 HP) does not come back. Returns true when changed. */
function regenLine(l,eligible,now){
  if(!l||!Array.isArray(l.snaps)) return false;
  if(!eligible||!(+l.arriveAt<=now)){ if(l.wtRegenAt!==undefined){ delete l.wtRegenAt; return true; } return false; }
  if(!Number.isSafeInteger(l.wtRegenAt)||l.wtRegenAt>now){ l.wtRegenAt=now; return true; }
  const ticks=Math.floor((now-l.wtRegenAt)/REGEN_EVERY_MS); if(ticks<=0) return false;
  for(const s of l.snaps){ if(!s||!(+s.hp>0)||!(+s.maxHp>0)) continue;
    const hp=Math.min(+s.maxHp,Math.floor(+s.hp+ticks*REGEN_PCT*s.maxHp)); s.hp=hp; s.worldEntryHpCap=hp; }
  l.wtRegenAt+=ticks*REGEN_EVERY_MS; return true;
}
function lineExpired(l,now){ return Number.isFinite(l&&l.wtExpiresAt)&&l.wtExpiresAt<=now; }
function keepResults(results){
  const ids=Object.keys(results||{}); if(ids.length<=RESULTS_KEEP) return results;
  const out={...results}; for(const id of ids.sort((a,b)=>(+results[a].endedAt||0)-(+results[b].endedAt||0)).slice(0,ids.length-RESULTS_KEEP)) delete out[id];
  return out;
}
module.exports={SITES,STAY_MS,DAMAGE_MUL,REGEN_PCT,REGEN_EVERY_MS,isSite,stayMs,windowOf,holders,begin,observe,score,finish,treeGuild,buffed,
  damageSnaps,regenLine,lineExpired,keepResults};
