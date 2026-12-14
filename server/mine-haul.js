'use strict';
/* v1535 MINE RATE (Phil 14 Dec 2026: mining must not be pointless next to the top-bar resource buy; a higher mine needs a stronger team).
   One home for a mine trip's haul and the squad power a mine needs, both set by the MINE's level (1-10). The client carries copies
   (emberweave-heroes.html MINE_HAUL_TABLE / MINE_POWER_TABLE) that tests/test_mines_rate_1535.js holds equal to these.

   HAUL[m-1] = what one won trip to a level-m mine pays of its resource (before the guild Embassy / city bonus). Sized so one active
   mining day (ACTIVE_DAY_TRIPS = 8 trips) at mine m equals the full day of top-bar buys (8 buys x 4 resources x server.js resShopAmount,
   UNCHANGED) at commander level 10m - the top of the band whose fitting mine is m = ceil(L/10). So HAUL[m-1] = 4 x resShopAmount(10m);
   lower in a band the same mine beats the buy day. A mine holds MINE_HAULS hauls of stock (server.js mineLeft), so its stock follows.

   POWER[m-1] = the talent-less squad card power the server's mine march gate asks (server.js mineNeedPower). Mines 1-3 keep their
   v1399 floors; from mine 4 the floor is the plain five-hero card at the hero level that opens the band, x1.15 - a team must have grown
   into a mine before it can take it. The shop Resource Crate / Chest do NOT read this file (server/daily-shops.js mineHaul keeps v1533). */
const HAUL = Object.freeze([600, 1760, 2880, 4680, 7960, 13320, 21760, 37800, 68400, 152800]);
const POWER = Object.freeze([469, 821, 1438, 22500, 25500, 31500, 34500, 37500, 40500, 43000]);
const MINE_HAULS = 3, ACTIVE_DAY_TRIPS = 8;
const clampMine = m => Math.max(1, Math.min(HAUL.length, m | 0));
function haul(mineLevel) { return HAUL[clampMine(mineLevel) - 1]; }
function needPower(mineLevel) { return POWER[clampMine(mineLevel) - 1]; }
function fitMine(L) { return clampMine(Math.ceil(Math.max(1, L | 0) / 10)); }
module.exports = { HAUL, POWER, MINE_HAULS, ACTIVE_DAY_TRIPS, haul, needPower, fitMine };
