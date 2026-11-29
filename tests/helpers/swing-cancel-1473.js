'use strict';
// v1473 SWING CANCEL (Phil 29 Nov: "Cancel that hit"; his 4 Sep rule "Never cancel an auto attack, unless to use the ult, or CC"): the ult
// (castAbility) and hard CC (stun / fear / knock-up / pull) now cancel a basic attack's pending blow - fuseStrike tags it `auto`, dropSwing drops it
// (and Umbris's held orb, and its queued swing sound). That is an intended ENGINE change after every older BASE: about 18% of blows used to land
// after the ult or CC had cut their swing, so every older "whole fights tick-for-tick identical to BASE" check moves although nothing it protects did.
//   undoSwingCancel1473(run) -> switches the cancel off on a loaded page: dropSwing becomes a no-op, so every tagged blow lands as it did before v1473
//                               (the `auto` tag is then read by nothing). The fight is the pre-v1473 fight tick for tick; the v1473 render fix in
//                               syncMesh (a skill clip fitted to its own hold) is render only and reaches no fight trace.
//   undoText(s)              -> the same switch on a page source (for tests that copy the page into a tree or a server): dropSwing returns at once.
//   page(htmlPath)           -> a copy of the page beside it with undoText applied (removed at exit), for tests that hand a page PATH to sim-host.
// Safe on any page (an older page has no dropSwing: nothing to undo). Used by the older art / sound / weapon tests on the side they compare with
// their BASE; tests/test_battle_rules_1464.js (line 6) and tests/test_skill_anim_hold.js run v1473 itself.
const fs = require('fs'), path = require('path');
const CODE = `(()=>{ if(typeof dropSwing!=='function') return 0; dropSwing=function(){}; return 1; })()`;
const HEAD = 'function dropSwing(u){ if(!u) return;';
const undoText = s => s.includes(HEAD) ? s.replace(HEAD, 'function dropSwing(u){ return;   /* v1473 swing cancel off (tests/helpers/swing-cancel-1473.js) */') : s;
const made = [];
process.on('exit', () => { for (const f of made) { try { fs.unlinkSync(f); } catch (e) {} } });
function page(htmlPath) {
  const out = path.join(path.dirname(htmlPath), '.test-swingcancel1473-page-' + process.pid + '-' + made.length + '.html');
  fs.writeFileSync(out, undoText(fs.readFileSync(htmlPath, 'utf8'))); made.push(out); return out; }
module.exports = { undoSwingCancel1473: run => run(CODE), undoText, page };
