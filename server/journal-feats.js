/* v1556 ACHIEVEMENT JOURNAL REWORK (Phil 17 Dec 2026, approved 11:5x: "it needs to be legitimate achievements" / "things that you had to
   actually aim to do" / "should show flat stats Gained per achievement"). Spec: 5 Crew/Claude/ACHIEVEMENT JOURNAL REWORK PROPOSAL 17DEC2026.md.

   58 achievements (50 feats you aim for, 8 plain milestones). Every one is decided HERE, from what the server itself resolved: its own
   battle replay (the end summary rows u[] = [key, team, alive, hp, ...] and the fight time t), its own attempt records (squads, powers,
   floors), its own receipts and ledger - never a number the page sends. Each achievement:
     - gives ONE of the five base stats to EVERY owned hero in every fight, by tier (Bronze/Silver/Gold/Ember = +60/120/240/360 Health
       or +6/12/24/36 Armor / Magic Resistance / Attack Damage / Ability Power). The stats go in beside the star flats (x1, Armor / MR as
       rating points like star Armor) on both fight paths (server.js snapshotHeroFromServer and campaignHeroSpec) and the page's makeUnit;
     - pays diamonds ONCE (Bronze 20, Silver 50, Gold 100, Ember 200 - 4,690 for all 58): led.ach.paid[id] is the durable receipt, written
       in the same ledger (and so the same save) as the unlock and the diamonds. A second earn of the same id finds it and pays nothing.
   The card keeps a flat term priced by tier units (Bronze 1, Silver 2, Gold 4, Ember 6; 179 for all) - JOURNAL_POWER_FULL x earned units /
   179 - and the card's unit is built WITHOUT the Journal stats (noJournalStats), so nothing is counted twice (the glyph model).
   Nothing here names, compares to or copies another game. No mythic hero or fragment is in any reward. */
'use strict';

const TIERS=Object.freeze({
  B:{name:'bronze', units:1, gems:20,  hp:60,  other:6},
  S:{name:'silver', units:2, gems:50,  hp:120, other:12},
  G:{name:'gold',   units:4, gems:100, hp:240, other:24},
  E:{name:'ember',  units:6, gems:200, hp:360, other:36} });
const STATS=Object.freeze(['hp','armor','mr','atk','apow']);   // Health, Armor, Magic Resistance, Attack Damage, Ability Power
const CATS=Object.freeze(['campaign','vault','arena','trials','emberdraft','raid','skyfall','world','city','well','spire','heroes']);

/* [id, category, tier, stat, goal]  - goal: the number a counted one shows progress towards (null = done or not done) */
const LIST=Object.freeze([
  // Campaign (11)
  ['first_ember','campaign','B','hp',10],          // Clear Normal 1-10 (milestone)
  ['star_missed','campaign','B','armor',null],     // 3 stars on all 10 stages of one Normal chapter
  ['three_gate','campaign','S','apow',null],       // win an Elite boss stage (x-10) with only 3 heroes
  ['long_way','campaign','S','hp',null],           // win any stage after 3+ of your heroes have fallen
  ['untouched','campaign','G','armor',null],       // win a Veteran stage with all 5 heroes standing
  ['lone_flame','campaign','G','atk',null],        // win a Normal stage of chapter 5+ with a single hero
  ['gilded_road','campaign','G','atk',8],          // 3 stars on every stage of 8 Elite chapters
  ['one_banner','campaign','G','mr',null],         // win a Veteran stage with 5 heroes of one element (not Neutral)
  ['last_page','campaign','E','hp',160],           // clear Veteran 16-10 (milestone)
  ['one_calling','campaign','S','mr',null],        // win an Elite boss stage with 5 heroes of one class
  ['swift_verdict','campaign','G','apow',null],    // win a Veteran boss stage in under 30 s of battle
  // Aether Vault (8)
  ['small_company','vault','S','armor',null],      // boss floor 50+ with no backups
  ['outmatched','vault','S','atk',null],           // floor 50+ with a squad under 90% of the recommended power
  ['kindred_descent','vault','S','apow',null],     // floor 60+ with 5 fighters of one element (not Neutral)
  ['no_reserves','vault','G','mr',null],           // boss floor 90+ with no backups
  ['against_odds','vault','G','atk',null],         // floor 80+ with a squad under 85% of the recommended power
  ['hundredth','vault','G','apow',100],            // clear floor 100 (milestone)
  ['first_boss_below','vault','B','armor',null],   // boss floor 20+ with no backups
  ['calling_below','vault','S','mr',null],         // floor 70+ with 5 fighters of one class
  // Arena (8)
  ['sand_teeth','arena','B','atk',null],           // win your first Arena fight (milestone)
  ['flawless_bout','arena','S','mr',null],         // win with all 5 heroes standing
  ['underdog','arena','S','atk',null],             // beat a squad with 20%+ more power
  ['unbroken_run','arena','G','atk',10],           // 10 wins in a row
  ['wall_sand','arena','G','armor',10],            // your defence beats 10 attackers in a row
  ['crown_sand','arena','E','apow',null],          // reach rank 1 (milestone)
  ['three_v_five','arena','S','apow',null],        // win with 3 heroes against a full squad of 5
  ['giant_killer','arena','G','mr',null],          // beat a squad with 50%+ more power
  // Island of Trials (4)
  ['island_mastered','trials','G','hp',24],        // stage 12 of both the Gold and the Drill Province (milestone)
  ['trial_few','trials','S','apow',null],          // a stage 6+ with 3 or fewer heroes
  ['clean_trial','trials','G','mr',null],          // a stage 9+ with no hero fallen
  ['trial_one','trials','G','atk',null],           // a Drill stage 6+ with a single hero
  // Emberdraft (3)
  ['drafted_victor','emberdraft','B','apow',null], // 1st place
  ['barely_scratched','emberdraft','S','hp',null], // 1st place with 50+ health left
  ['twice_crowned','emberdraft','G','atk',null],   // 1st place on 2 game days in a row
  // Guild Raid (4)
  ['killing_blow','raid','S','atk',null],          // the fight that brings a boss to 0
  ['heavy_hand','raid','G','apow',null],           // 25% of a boss's full health in one fight
  ['elite_hunt','raid','G','hp',null],             // help fell a Tier 20+ boss
  ['lone_champion','raid','S','armor',null],       // top damage in your guild on a boss that falls
  // Skyfall (5)
  ['citadel_breaker','skyfall','S','atk',null],    // your march brings down an enemy citadel
  ['unbroken_line','skyfall','G','mr',null],       // one of your lines takes all 5 kills and still stands
  ['sky_champions','skyfall','E','hp',null],       // win a season with your guild, having marched in it
  ['first_march','skyfall','B','atk',null],        // win a march
  ['last_stand','skyfall','S','hp',null],          // one of your lines beats 3 attackers while defending
  // World Map (8)
  ['line_breaker','world','S','mr',5],             // one siege march beats 5 player garrison lines in a row
  ['line_breaker2','world','G','hp',10],           // ... 10
  ['line_breaker3','world','E','apow',15],         // ... 15 (a full World Tree)
  ['embassy_stormer','world','G','mr',null],       // one attack beats every guard team (3+) of an Embassy
  ['seize_city','world','S','mr',null],            // take a site for your guild with your own march
  ['rally_captain','world','G','hp',null],         // start a Group Attack that takes a capital
  ['hold_line','world','S','armor',null],          // your garrison line stops a siege and the site holds
  ['clean_haul','world','B','armor',null],         // win a mine fight with no hero fallen
  // City (2)
  ['stone_answer','city','S','hp',null],           // a player attacks your castle and loses
  ['unbreachable','city','G','armor',5],           // your castle beats 5 player attacks in a row
  // Starless Well (3)
  ['none_behind','well','G','armor',null],         // clear a path with no hero fallen during the whole run
  ['no_borrowed','well','E','atk',null],           // clear the Hard path without a loaned hero
  ['light_pack','well','G','apow',null],           // clear the Hard path with 3 or fewer heroes in every fight (a buff can't be skipped, so 'no buff' isn't possible)
  // Swarm Spire (1)
  ['spire_climber','spire','S','atk',5],           // clear Story stage 5 (milestone)
  // Heroes (1)
  ['orange_flame','heroes','G','atk',16] ]);       // fully ascend one hero (milestone)
const BY_ID=Object.freeze(Object.fromEntries(LIST.map(([id,cat,tier,stat,goal],i)=>[id,Object.freeze({id,cat,tier,stat,goal,i})])));
const TOTAL=LIST.length;
const UNITS_TOTAL=LIST.reduce((s,r)=>s+TIERS[r[2]].units,0);
const GEMS_TOTAL=LIST.reduce((s,r)=>s+TIERS[r[2]].gems,0);
function amount(id){ const a=BY_ID[id]; if(!a) return 0; const T=TIERS[a.tier]; return a.stat==='hp'?T.hp:T.other; }
function gemsOf(id){ const a=BY_ID[id]; return a?TIERS[a.tier].gems:0; }

/* ---- thresholds (one place) ---- */
const RULE=Object.freeze({ LONG_WAY_DOWN:3, LONE_FLAME_NODE:41, SWIFT_VERDICT_S:30, SMALL_COMPANY_FLOOR:50, FIRST_BOSS_FLOOR:20, NO_RESERVES_FLOOR:90,
  OUTMATCHED_FLOOR:50, OUTMATCHED_RATIO:0.90, AGAINST_FLOOR:80, AGAINST_RATIO:0.85, KINDRED_FLOOR:60, CALLING_FLOOR:70,
  UNDERDOG:1.20, GIANT:1.50, ARENA_RUN:10, ARENA_WALL:10, TRIAL_FEW_STAGE:6, CLEAN_TRIAL_STAGE:9, TRIAL_ONE_STAGE:6,
  ED_HEALTH:50, HEAVY_HAND:0.25, ELITE_HUNT_TIER:20, LAST_STAND_KILLS:3, KILL_CAP:5, EMBASSY_TEAMS:3, CASTLE_RUN:5, SPIRE_STAGE:5,
  ELITE_CHAPTERS:8, LINES:[5,10,15], WELL_LIGHT:3 });

/* ---- the ledger part: led.ach = { v, at:{id:time}, paid:{id:{t,gems}}, c:{counters}, seededAt } ---- */
function state(led){ if(!led) return null; let A=led.ach;
  if(!A||typeof A!=='object'){ A=led.ach={v:1,at:{},paid:{},c:{}}; }
  if(!A.at||typeof A.at!=='object') A.at={}; if(!A.paid||typeof A.paid!=='object') A.paid={}; if(!A.c||typeof A.c!=='object') A.c={};
  return A; }
function peek(led){ const A=led&&led.ach; return (A&&typeof A==='object'&&A.at&&typeof A.at==='object')?A:null; }
/* done = earned for real; the dev panel's "Unlock all achievement journal" (led.devJournal) shows (and gives the stats of) every one,
   pays nothing and stays off the ranking board */
function isDone(led,id){ if(!led||!BY_ID[id]) return false; if(led.devJournal) return true; const A=peek(led); return !!(A&&A.at[id]); }
function doneIds(led){ if(!led) return []; if(led.devJournal) return LIST.map(r=>r[0]); const A=peek(led); return A?LIST.map(r=>r[0]).filter(id=>A.at[id]):[]; }
function earnedCount(led){ return doneIds(led).length; }
function tierCounts(led){ const o={B:0,S:0,G:0,E:0}; for(const id of doneIds(led)) o[BY_ID[id].tier]++; return o; }
function units(led){ return doneIds(led).reduce((s,id)=>s+TIERS[BY_ID[id].tier].units,0); }
function stats(led){ const o={hp:0,armor:0,mr:0,atk:0,apow:0}; for(const id of doneIds(led)) o[BY_ID[id].stat]+=amount(id); return o; }
/* the ranking score: achievements earned, ties to the higher tiers (Ember, then Gold, Silver, Bronze) */
function rankScore(led){ const n=earnedCount(led), t=tierCounts(led); return n*1e8+t.E*1e6+t.G*1e4+t.S*1e2+t.B; }

/* the ledger row's id: the same for a player + achievement every time (each is earned once), so two ways of settling the same fights
   write byte-identical ledgers (test_siege_batch_1522) - 16 hex like uid() */
function txId(u,id){ return require('crypto').createHash('sha1').update('journal:'+String((u&&u.id)||'')+':'+id).digest('hex').slice(0,16); }
let DEPS=null;   // {creditGems(u,led,n,reason), uid()} - set once by server.js
function init(deps){ DEPS=deps; }
/* earn one achievement for u (the account the route commits). true = newly earned now. The diamonds are paid once, by the server, with a
   receipt in the same ledger: a replayed request, a retried resolve or the boot backfill running twice finds at[id] / paid[id] and pays
   nothing. A dev-unlocked Journal still records a real earn (so it counts once the dev flag is cleared) but pays at that moment as usual. */
function earn(u,id,now,why){ const led=u&&u.led; if(!led||!BY_ID[id]) return false; const A=state(led); if(A.at[id]) return false;
  now=now||Date.now(); A.at[id]=now;
  if(!A.paid[id]){ const want=gemsOf(id); let got=0;
    try{ got=DEPS&&DEPS.creditGems?DEPS.creditGems(u,led,want,'journal'):0; }catch(e){ got=0; }
    A.paid[id]={t:now,gems:got|0};
    if(Array.isArray(led.txs)){ led.txs.push({id:txId(u,id),t:now,src:'journal:'+id,d:{gems:got|0,why:why||undefined}});
      if(led.txs.length>300) led.txs=led.txs.slice(-300); } }
  led.rev=(led.rev|0)+1; return true; }
function earnAll(u,ids,now,why){ const out=[]; for(const id of ids||[]) if(earn(u,id,now,why)) out.push(id); return out; }
/* a counter that only goes up (a best streak, a best chain); returns the new best */
function best(led,k,v){ const A=state(led); const b=Math.max(A.c[k]|0,v|0); if(b!==(A.c[k]|0)){ A.c[k]=b; led.rev=(led.rev|0)+1; } return b; }

/* ---- the server replay's end summary: digest = {t, won, u:[[key, team, alive, hp, energy, x, y], ...]} ----
   heroIds = the squad that entered. A hero missing from the summary has fallen (the Well's rule). */
function endSummary(digest,heroIds,side){ let d=digest; if(typeof d==='string'){ try{ d=JSON.parse(d); }catch(e){ d=null; } }
  if(!d||!Array.isArray(d.u)) return null; side=side||'ally';
  const ids=[...new Set((heroIds||[]).filter(Boolean).map(String))], up=new Set();
  for(const r of d.u) if(Array.isArray(r)&&r[1]===side&&r[2]) up.add(String(r[0]));
  const standing=ids.filter(k=>up.has(k)).length;
  return { t:Number.isFinite(+d.t)?+d.t:null, won:d.won===true, n:ids.length, standing, down:ids.length-standing }; }

function sameOf(keys,fn,skip){ const ks=[...new Set((keys||[]).filter(Boolean))]; if(ks.length<5) return false; const v=ks.map(fn);
  return !!v[0]&&v.every(x=>x===v[0])&&!(skip&&v[0]===skip); }

/* ---- the feats of one fight: each returns the ids its conditions prove (pure: tests/test_journal_feats_1556.js) ---- */
/* campaign: mode normal|elite|veteran, node 1..160 (x-10 = node%10===0 boss stage), the squad, the server replay's digest (only when the
   replay matched the player's fight - digestMatch, or the late check passing) */
function campaignFeats(o){ const out=[]; if(!o||!o.won) return out; const s=endSummary(o.digest,o.heroIds); if(!s||!s.won) return out;
  const n=new Set((o.heroIds||[]).filter(Boolean)).size, boss=(o.node|0)%10===0;
  if(o.mode==='elite'&&boss&&n===3) out.push('three_gate');
  if(s.down>=RULE.LONG_WAY_DOWN) out.push('long_way');
  if(o.mode==='veteran'&&n===5&&s.down===0&&s.standing===5) out.push('untouched');
  if(o.mode==='normal'&&n===1&&(o.node|0)>=RULE.LONE_FLAME_NODE) out.push('lone_flame');
  if(o.mode==='veteran'&&n===5&&sameOf(o.heroIds,o.elementOf,'Neutral')) out.push('one_banner');
  if(o.mode==='elite'&&boss&&n===5&&sameOf(o.heroIds,o.classOf)) out.push('one_calling');
  if(o.mode==='veteran'&&boss&&s.t!=null&&s.t<RULE.SWIFT_VERDICT_S) out.push('swift_verdict');
  return out; }
/* Aether Vault: the floor was accepted as cleared (the Vault is the player's fight; the server keeps no replay of it, so only what the
   server fixed at the start counts - the squad, the backups, the talent-less squad power and the floor's authored recommendation) */
function vaultFeats(o){ const out=[]; if(!o||!o.won) return out; const f=o.floor|0, boss=f%5===0, fighters=(o.fighters||[]).filter(Boolean), nb=(o.backups||[]).filter(Boolean).length;
  if(boss&&nb===0&&f>=RULE.FIRST_BOSS_FLOOR) out.push('first_boss_below');
  if(boss&&nb===0&&f>=RULE.SMALL_COMPANY_FLOOR) out.push('small_company');
  if(boss&&nb===0&&f>=RULE.NO_RESERVES_FLOOR) out.push('no_reserves');
  const sq=+o.squad, rec=+o.rec;
  if(rec>0&&sq>0){ if(f>=RULE.OUTMATCHED_FLOOR&&sq<RULE.OUTMATCHED_RATIO*rec) out.push('outmatched');
    if(f>=RULE.AGAINST_FLOOR&&sq<RULE.AGAINST_RATIO*rec) out.push('against_odds'); }
  if(f>=RULE.KINDRED_FLOOR&&fighters.length===5&&sameOf(fighters,o.elementOf,'Neutral')) out.push('kindred_descent');
  if(f>=RULE.CALLING_FLOOR&&fighters.length===5&&sameOf(fighters,o.classOf)) out.push('calling_below');
  return out; }
/* Arena (the attacker): the server's own fight (host.auto on the squads /api/arena/start fixed), both squads' card power taken at the start */
function arenaFeats(o){ const out=[]; if(!o||!o.won) return out; out.push('sand_teeth');
  const s=endSummary(o.digest,o.myKeys), mine=(o.myKeys||[]).length, foe=(o.foeKeys||[]).length;
  if(s&&s.won&&mine===5&&s.down===0&&s.standing===5) out.push('flawless_bout');
  if(mine===3&&foe===5) out.push('three_v_five');
  const a=+o.myPow, b=+o.foePow; if(a>0&&b>0){ if(b>=RULE.UNDERDOG*a) out.push('underdog'); if(b>=RULE.GIANT*a) out.push('giant_killer'); }
  if((o.rank|0)===1) out.push('crown_sand');
  return out; }
/* Island of Trials (Training Province): type gold|rune (Drill), stage 1..12, replay matched */
function trialFeats(o){ const out=[]; if(!o||!o.won) return out; const s=endSummary(o.digest,o.heroIds); if(!s||!s.won) return out;
  const n=new Set((o.heroIds||[]).filter(Boolean)).size, st=o.stage|0;
  if(st>=RULE.TRIAL_FEW_STAGE&&n<=3) out.push('trial_few');
  if(st>=RULE.CLEAN_TRIAL_STAGE&&s.down===0&&s.standing===n&&n>0) out.push('clean_trial');
  if(o.type==='rune'&&st>=RULE.TRIAL_ONE_STAGE&&n===1) out.push('trial_one');
  return out; }
/* Emberdraft: a 1st place the server's own round record supports, with no review flag, not God Mode; hp = your health in that record */
function emberdraftFeats(o){ const out=[]; if(!o||o.place!==1||!o.recorded||o.flagged||o.god) return out; out.push('drafted_victor');
  if(Number.isFinite(+o.hp)&&+o.hp>=RULE.ED_HEALTH) out.push('barely_scratched');
  if(o.prevDay&&o.day&&nextDay(o.prevDay)===o.day) out.push('twice_crowned');
  return out; }
function nextDay(k){ const t=Date.parse(String(k)+'T12:00:00Z'); return Number.isFinite(t)?new Date(t+86400000).toISOString().slice(0,10):null; }
/* Guild Raid: the damage the server's replay dealt, the boss's full health and tier, whether this fight felled it */
function raidFeats(o){ const out=[]; if(!o) return out;
  if(o.killed) out.push('killing_blow');
  if(+o.max>0&&+o.dmg>=RULE.HEAVY_HAND*o.max) out.push('heavy_hand');
  return out; }
/* a boss that fell: who dealt damage (contrib before the reset) - elite_hunt for each, lone_champion for the top one */
function raidFellFeats(fell,uid){ const out=[]; if(!fell||!uid) return out; const c=fell.contrib||{};
  if(!((+c[uid]||0)>0)) return out;
  if((fell.lv|0)>=RULE.ELITE_HUNT_TIER) out.push('elite_hunt');
  if(fell.top===uid) out.push('lone_champion');
  return out; }
function raidTop(contrib){ let top=null, v=0; for(const [k,x] of Object.entries(contrib||{})) if((+x||0)>v){ v=+x; top=k; } return top; }
/* World Map siege (one march, siegeLineChain): beaten = player garrison lines beaten in fights, in a row */
/* Starless Well: a run that reached its end (map 3 boss). jv = the run kept the record from its first step (a run begun before v1556 has none);
   unproven = a win the server's replay did not confirm */
function wellFeats(o){ const out=[]; if(!o||!o.jv||o.unproven) return out;
  if(!o.fell) out.push('none_behind');
  if(o.path==='hard'&&!o.usedLoan) out.push('no_borrowed');
  if(o.path==='hard'&&(o.maxSquad|0)>0&&(o.maxSquad|0)<=RULE.WELL_LIGHT) out.push('light_pack');
  return out; }
function lineFeats(beaten){ const out=[]; if((beaten|0)>=RULE.LINES[0]) out.push('line_breaker'); if((beaten|0)>=RULE.LINES[1]) out.push('line_breaker2'); if((beaten|0)>=RULE.LINES[2]) out.push('line_breaker3'); return out; }

module.exports={ TIERS, STATS, CATS, LIST, BY_ID, TOTAL, UNITS_TOTAL, GEMS_TOTAL, RULE, amount, gemsOf, state, peek, isDone, doneIds, earnedCount,
  tierCounts, units, stats, rankScore, init, earn, earnAll, best, endSummary, sameOf, campaignFeats, vaultFeats, arenaFeats, trialFeats,
  emberdraftFeats, nextDay, wellFeats, raidFeats, raidFellFeats, raidTop, lineFeats };
