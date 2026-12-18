'use strict';
/* v1535 MINE RATE (Phil 14 Dec 2026: mining must not be pointless next to the top-bar resource buy; a higher mine needs a stronger team).
   One home for a mine trip's haul and the RECOMMENDED squad power of a mine, both set by the MINE's level (1-10). The client carries copies
   (emberweave-heroes.html MINE_HAUL_TABLE / MINE_POWER_TABLE / mineOddsHint) that tests/test_mines_rate_1535.js holds equal to these.

   HAUL[m-1] = what one won trip to a level-m mine pays of its resource (before the guild Embassy / city bonus). Set by Phil 17 Dec 2026
   (levels 2-10 cut): level 1 stays 600, levels 2-7 are 600 x 1.6 per level (600 x 1.6^(m-1), rounded to 10), levels 8 / 9 / 10 are Phil's own 15,120 / 22,180 /
   29,860. (The v1535 table was sized so 8 trips matched a day of top-bar buys; that rule no longer holds - the hauls are Phil's numbers.)
   With per-second mining (v1536) a squad that holds a mine for its full gather time is paid exactly one HAUL; a retreat pays what was
   mined so far. A mine holds MINE_HAULS hauls of stock (server.js mineTotal / mineLeft), so its stock follows.

   POWER[m-1] = the RECOMMENDED talent-less squad card power (server.js mineSquadPower) of a level-m mine. Phil 15 Dec 2026: "None of it
   should be level locked. It should all be power locked. You dont need the power to do it, that's the recommended power. If you are less
   than 5% [power] than it, it should be pretty hard to take the mine. 5% more should be easier to take." So there is NO gate: any squad
   can march to any mine, and winChance(power, POWER) decides how likely the guardians fall - 50% at the recommended power, about 21% at
   -5% and 78% at +5%, 6% at -10% and 92% at +10% (ODDS_SLOPE). The numbers are 90% of the average player's gate power at the commander
   level that opens the mine's band (1 / 11 / 21 / ... / 91), rounded to 500 - "POWER BY LEVEL 15DEC2026.md" (5 Crew/Claude/mines-rate-1535).
   Phil tunes a mine's difficulty here (and the client copy). The shop Resource Crate / Chest do NOT read this file (server/daily-shops.js). */
const HAUL = Object.freeze([600, 960, 1540, 2460, 3930, 6290, 10070, 15120, 22180, 29860]);   /* Phil 17 Dec 2026: levels 2-10 cut (v1535 was 600 / 1,760 / 2,880 / 4,680 / 7,960 / 13,320 / 21,760 / 37,800 / 68,400 / 152,800) */
const POWER = Object.freeze([7500, 15000, 25000, 36500, 50500, 70000, 90000, 130000, 177500, 216500]);
const MINE_HAULS = 3, ACTIVE_DAY_TRIPS = 8;
const ODDS_SLOPE = 26;
const GUARD_STEP = 3, GUARD_STEPS = 8;   // chance = 1 / (1 + (rec/power)^26): -10% 6%, -5% 21%, even 50%, +5% 78%, +10% 92%, +20% 99%
const clampMine = m => Math.max(1, Math.min(HAUL.length, m | 0));
function haul(mineLevel) { return HAUL[clampMine(mineLevel) - 1]; }
function recPower(mineLevel) { return POWER[clampMine(mineLevel) - 1]; }
function fitMine(L) { return clampMine(Math.ceil(Math.max(1, L | 0) / 10)); }
/* the chance (0..1) that a squad of this power takes a mine of this level */
function winChance(power, mineLevel) {
  const p = +power || 0; if (!(p > 0)) return 0;
  return 1 / (1 + Math.pow(recPower(mineLevel) / p, ODDS_SLOPE));
}
/* the plain hint the send panel shows (the client's mineOddsHint is the same): power / recommended */
function hint(power, mineLevel) {
  const r = (+power || 0) / recPower(mineLevel);
  return r <= 0.90 ? 'very_hard' : r < 0.97 ? 'hard' : r <= 1.03 ? 'even' : r < 1.10 ? 'easier' : 'easy';
}
/* the server's roll: u32 is a server-seeded 32-bit number (server.js srvSeed) - won when it falls under the chance */
function rollWon(power, mineLevel, u32) { return ((u32 >>> 0) / 4294967296) < winChance(power, mineLevel); }
/* The fight the player can watch must end the way the roll said. When the real fight with the mine's usual guardians ends the other way,
   the server fights again with weaker (roll won) or stronger (roll lost) guardians until the fight agrees. The guardians KEEP the mine's
   own level (the page's mineReqLevel: 1 / 8 / 16 / 26 / 36 / 44 / 52 / 58 / 66 / 74 - a rewatch never shows an odd monster level);
   each step is a stat factor statMul /3 or x3 on their HP, damage and ability power (the page's setupMarchTeams reads it), 8 steps reach
   x6,561 or /6,561; the last weaker step also drops their quality to 0. A fight costs ~10-80 ms. */
function guardSteps(wantWin) {
  const out = [];
  for (let i = 1; i <= GUARD_STEPS; i++) out.push({ statMul: Math.pow(wantWin ? 1 / GUARD_STEP : GUARD_STEP, i) });
  if (wantWin) out.push({ statMul: Math.pow(1 / GUARD_STEP, GUARD_STEPS), rank: 0 });
  return out;
}
/* one re-fought guardian: the usual one (same key and level) with the step's stat factor */
function guardAt(g, st) { return { ...g, statMul: st.statMul, rank: st.rank != null ? st.rank : g.rank }; }
module.exports = { HAUL, POWER, MINE_HAULS, ACTIVE_DAY_TRIPS, ODDS_SLOPE, haul, recPower, fitMine, winChance, hint, rollWon, guardSteps, guardAt };
