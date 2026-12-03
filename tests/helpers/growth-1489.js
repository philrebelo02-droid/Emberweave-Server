'use strict';
// v1489 GROWTH BY DAMAGE TYPE (Phil 3 Dec 2026: Attack heroes grow Attack, Magic heroes and healers grow Ability Power, hybrids both; "Ship it,
// but fix Aldren"): every hero's per-level Attack / Ability Power growth now depends on its damage type (growthOffense / MAGIC_GROWTH), and
// Aldren's Ink Spirit is a share of his Ability Power (SUMMON_SCALE['ink spirit'].fromAp). That is an intended BALANCE change after every
// older BASE, so every older "whole fights tick-for-tick identical to BASE" check moves although nothing it protects did.
//   undoGrowth1489(run) -> puts the pre-v1489 growth back on a loaded page (every class grows its ROLE_GROWTH dmg AND apow) and the Ink Spirit
//                          back to 55% of Aldren's Attack. The fight is then the pre-v1489 fight tick for tick (tests/test_fold_replay_18oct.js).
//   undoText(s)         -> the same on a page source (for tests that copy the page into a tree or a server).
//   page(htmlPath)      -> a copy of the page beside it with undoText applied (removed at exit), for tests that hand a page PATH to sim-host.
// Safe on any page (an older page has no growthOffense: nothing to undo). Used beside swing-cancel-1473.js by the tests that compare with an
// older BASE; tests/test_sim_parity.js, tests/test_academy_flat_1098.js and the audit (audit/growth-by-damage-type-03DEC2026.md) run v1489 itself.
const fs = require('fs'), path = require('path');
const CODE = `(()=>{ if(typeof growthOffense!=='function') return 0; growthOffense=function(g){ return {dmg:g.dmg, apow:g.apow}; };
  if(typeof SUMMON_SCALE!=='undefined'&&SUMMON_SCALE['ink spirit']&&SUMMON_SCALE['ink spirit'].fromAp) SUMMON_SCALE['ink spirit']={hp:0.55,dmg:0.55,armor:80,mr:80};
  return 1; })()`;
const G_HEAD = 'function growthOffense(g,t){ if(!t||t.monster||t.growth) return {dmg:g.dmg, apow:g.apow};';
const S_FROM = "SUMMON_SCALE['ink spirit']={hp:0.55,dmg:0.72,fromAp:true,armor:80,mr:80};";
const undoText = s => s.replace(G_HEAD, 'function growthOffense(g,t){ return {dmg:g.dmg, apow:g.apow};   /* v1489 growth by damage type off (tests/helpers/growth-1489.js) */')
  .replace(S_FROM, "SUMMON_SCALE['ink spirit']={hp:0.55,dmg:0.55,armor:80,mr:80};");
const made = [];
process.on('exit', () => { for (const f of made) { try { fs.unlinkSync(f); } catch (e) {} } });
function page(htmlPath) {
  const out = path.join(path.dirname(htmlPath), '.test-growth1489-page-' + process.pid + '-' + made.length + '.html');
  fs.writeFileSync(out, undoText(fs.readFileSync(htmlPath, 'utf8'))); made.push(out); return out; }
module.exports = { undoGrowth1489: run => run(CODE), undoText, page };
