'use strict';
// v1514 hero power balance (ChatGPT 22a-flat 7f8716fc2, merged 883787674; Phil 10 Dec: "Let's try this balance"): an Attack or Hybrid hero's
// Attack growth per level is x1.24 (growthOffense in emberweave-heroes.html and server/sim.js: {dmg:g.dmg*1.24, ...}). Magic heroes, healers,
// monsters and heroes with their own authored growth are unchanged. Base stats, kits, ULT_DEF, timing, targeting: unchanged.
// Several "same fight as BASE" tests (tick-for-tick parity with an older page / server) build their heroes at a level above 1, so every blow
// of an Attack hero hits harder on the live page than on the BASE and the parity fails although nothing those tests protect moved.
// withGrowth(src) writes the same v1514 growth into an older BASE source (page or server/sim.js), so both engines are fed the same, today's
// approved stats and the tests still compare every tick and every number:
//   - v1489+ sources (growthOffense): the two x1.24 lines exactly as 7f8716fc2 wrote them;
//   - older sources (roleGrow, one growth row per class): the Attack growth x1.24 for every hero that is not a monster and not a Magic hero or
//     healer - the same heroes growthOffense gives x1.24 to (heroes with their own authored growth did not exist before v1489).
// Each anchor must be found exactly once, or the change must already be there - anything else throws, so a BASE this does not fit fails
// loudly and never compares against a half-patched file.
const fs = require('fs');
const count = (s, a) => s.split(a).length - 1;
const NEW_HYB = "if(d==='Hybrid') return {dmg:g.dmg*1.24, apow:g.apow};", NEW_ATK = 'return {dmg:g.dmg*1.24, apow:0}; }';
const OLD_HYB = "if(d==='Hybrid') return {dmg:g.dmg, apow:g.apow};", OLD_ATK = 'return {dmg:g.dmg, apow:0}; }';
const ROLE_OLD = 'return {hp:gh*n, dmg:g.dmg*n, apow:g.apow*n, armor:g.armor*n, mr:g.mr*n}; }';
const ROLE_NEW = "return {hp:gh*n, dmg:g.dmg*n*((t.monster||t.damageProfile==='Magic'||t.damageProfile==='Healer')?1:1.24), apow:g.apow*n, armor:g.armor*n, mr:g.mr*n}; }   /* tests/helpers/growth-1514.js: v1514 Attack growth x1.24 */";
function withGrowth(src) {
  if (count(src, NEW_HYB) === 1 && count(src, NEW_ATK) === 1) return src;   // already v1514
  if (src.includes(ROLE_NEW)) return src;
  if (count(src, OLD_HYB) === 1 && count(src, OLD_ATK) === 1) return src.replace(OLD_HYB, NEW_HYB).replace(OLD_ATK, NEW_ATK);
  if (count(src, ROLE_OLD) === 1) return src.replace(ROLE_OLD, ROLE_NEW);
  throw new Error('growth-1514: the BASE source has no growth line this patch knows (growthOffense or roleGrow) - not comparing against a half-patched file');
}
// the same on a file in place (a control tree's copy, never the worktree's own files)
function patchFile(file) { const s = fs.readFileSync(file, 'utf8'), t = withGrowth(s); if (t !== s) fs.writeFileSync(file, t); return t !== s; }
module.exports = { withGrowth, patchFile, NEW_HYB, NEW_ATK };
