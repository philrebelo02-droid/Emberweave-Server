'use strict';
// v1525 MYTHICAL EDGE (Phil 9 Dec 2026, shipped in v1527 as option 1 - Phil 13 Dec: "Ship it as ordered"): the Mythicals' own hero lines carry
// armorPct / mrPct / critRes0 (melee + support) and mrIgnore / arIgnore (casters / marksmen), on the page's HERO_TYPES, in hero61.js BASE and on
// server/sim.js HERO_BASE. That is an intended BALANCE change after every older BASE, so every older "whole fights tick-for-tick identical to
// BASE" check (art, FX, sound, layout - checks that guard "the art does not change combat") moves wherever a Mythical fights, although nothing
// they protect did.
//   undoMythEdge1525(run) -> the edge OFF on a loaded page: the five fields are taken off every HERO_TYPES line (hero61's copy included), so
//                            makeUnit / defMul / the hero screen read the base line - the pre-v1525 fight tick for tick. The game keeps the
//                            edge ON; only the test's copy of the page changes. No switch lives in the page: the edge is hidden, and
//                            tests/test_mythic_edge_1525.js fails on any new page text that names it.
//   undoText(s)            -> the same on a page / server/sim.js / hero61.js source (for tests that copy files into a tree or a server).
//   page(htmlPath)         -> a copy of the page beside it with undoText applied (removed at exit), for tests that hand a page PATH to sim-host.
// Safe on any page (an older page has no edge fields: nothing to undo). Used beside growth-1489.js / swing-cancel-1473.js by the tests that
// compare with an older BASE; tests/test_mythic_edge_1525.js and tests/test_mythic_edge_balance_1525.js measure the edge itself.
const fs = require('fs'), path = require('path');
const FIELDS = ['armorPct', 'mrPct', 'critRes0', 'arIgnore', 'mrIgnore'];
const CODE = `(()=>{ if(typeof HERO_TYPES==='undefined') return 0; let n=0;
  for(const k of Object.keys(HERO_TYPES)){ const t=HERO_TYPES[k]; if(!t||typeof t!=='object') continue;
    for(const f of ${JSON.stringify(FIELDS)}) if(Object.prototype.hasOwnProperty.call(t,f)){ delete t[f]; n++; } }
  return n; })()`;
const FIELD_RE = new RegExp(',\\s*(?:' + FIELDS.join('|') + '):\\s*[0-9.]+', 'g');
const STRIP = '(o=>{ for(const f of ' + JSON.stringify(FIELDS) + ') delete o[f]; return o; })';
const undoText = s => s.replace(FIELD_RE, '')
  .replace('HERO_TYPES.hero61=Object.assign({},HERO61.BASE);', 'HERO_TYPES.hero61=' + STRIP + '(Object.assign({},HERO61.BASE));')
  .replace('HERO_BASE.hero61=Object.assign({},HERO61.BASE);', 'HERO_BASE.hero61=' + STRIP + '(Object.assign({},HERO61.BASE));');
const made = [];
process.on('exit', () => { for (const f of made) { try { fs.unlinkSync(f); } catch (e) {} } });
function page(htmlPath) {
  const out = path.join(path.dirname(htmlPath), '.test-mythedge1525-page-' + process.pid + '-' + made.length + '.html');
  fs.writeFileSync(out, undoText(fs.readFileSync(htmlPath, 'utf8'))); made.push(out); return out; }
module.exports = { undoMythEdge1525: run => run(CODE), undoText, page, FIELDS };
