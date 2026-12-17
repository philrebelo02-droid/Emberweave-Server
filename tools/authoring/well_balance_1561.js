// v1561 Starless Well rebalance (Phil 17 Dec 2026: "We balanced vault and campaign, did we balance starless well" / "It needs a similar balance").
// Writes server/starless-well-heroes.json from tests/fixtures/well_balance_1561.json (what was measured on the sim farm, method of the
// v1542 Campaign/Vault rebalance - Open Projects/STARLESS WELL REBALANCE 17DEC2026/tools).
//  - anchors: every level 61..100, so the enemy heroes are at the player's own level and their strength moves one level at a time (no band cliffs);
//  - ramp: the live in-run climb kept as it is - measured, each boss (Normal 4 / 9 / 14, Hard 6 / 14) already needs about 20-29% more power than
//    the fights around it (Phil's boss rule: 20-35% harder, a wall but not a permanent one);
//  - k[normal][L] = D30(L) / ramp.normal[14]: the Normal path's last boss is the spec point (a team at 85% of a fully built account of the player's
//    level wins about 30%); D30 is log-interpolated between the measured levels; k[hard] = k[normal] (Hard keeps its own, steeper ramp).
// usage: node tools/authoring/well_balance_1561.js [--check]   (--check: exit 1 if the json on disk differs from what the fixture builds)
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const FX = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'well_balance_1561.json'), 'utf8'));
const r4 = x => +x.toFixed(4);
function rampOf() { return { normal: FX.liveRamp.normal.slice(), hard: FX.liveRamp.hard.slice() }; }
function d30At(L) {
  const M = FX.measured.slice().sort((a, b) => a.level - b.level);
  if (L <= M[0].level) return M[0].D30; if (L >= M[M.length - 1].level) return M[M.length - 1].D30;
  for (let i = 0; i < M.length - 1; i++) { const a = M[i], b = M[i + 1]; if (L >= a.level && L <= b.level) { const f = (L - a.level) / (b.level - a.level); return Math.exp(Math.log(a.D30) * (1 - f) + Math.log(b.D30) * f); } }
}
function build() {
  const ramp = rampOf(), anchors = [], kn = [];
  for (let L = FX.levelFrom; L <= FX.levelTo; L++) { anchors.push(L); kn.push(r4(d30At(L) / ramp.normal[ramp.normal.length - 1])); }
  return { v: 1561, note: FX.tableNote, anchors, rank: FX.rank, ramp, k: { normal: kn, hard: kn.slice() } };
}
module.exports = { build, rampOf, d30At, FX };
if (require.main === module) {
  const out = JSON.stringify(build(), null, 1) + '\n', file = path.join(ROOT, 'server', 'starless-well-heroes.json');
  if (process.argv.includes('--check')) { const same = fs.readFileSync(file, 'utf8') === out; console.log(same ? 'starless-well-heroes.json matches the fixture' : 'starless-well-heroes.json DIFFERS from the fixture'); process.exit(same ? 0 : 1); }
  fs.writeFileSync(file, out); console.log('wrote', file);
}
