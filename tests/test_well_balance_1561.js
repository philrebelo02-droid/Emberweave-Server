// v1561 Starless Well rebalance (Phil 17 Dec 2026: "We balanced vault and campaign, did we balance starless well" / "It needs a similar balance";
// the rule = his 24 Nov spec, Archive Open Projects/TALENT ERA BALANCE 24NOV2026/02: "Players must be about 85% of this levels max to have a 30%
// win rate. The closer to 100% the more close to 50%"; his boss rule: a boss is 20-35% harder than the fights around it, a wall but not a permanent one).
// Report: Emberweave Archive/5 Crew/Claude/STARLESS WELL REBALANCE 17DEC2026.md.
// What it pins (server/starless-well-heroes.json, written by tools/authoring/well_balance_1561.js from tests/fixtures/well_balance_1561.json):
//  - the enemy heroes fight at the player's own level, every level 61..100 its own row (no more 8 bands = no cliff when a band changes);
//  - the Normal path's last boss is the spec point: k = measured D30 / ramp (a team at 85% of a fully built account of the level wins about 30%,
//    measured on the real engine with talents, and the fully built team about 50%);
//  - enemy strength rises smoothly with the level (never down, never more than MAXSTEP a level);
//  - inside a run the live climb is kept: every boss needs 20-35% more power than the fight before it (and 15-35% more than the one after);
//  - Hard keeps its own steeper ramp on the same k; FOE_CUT, rewards, map, loans, buffs are untouched.
// CONTROL: the v1553 table (6052c7f2b) must fail the spec checks.
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
let P = 0, F = 0;
const ck = (n, c, x) => { if (c) { P++; console.log('  ok   ' + n); } else { F++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const FX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'well_balance_1561.json'), 'utf8'));
const tool = require(path.join(ROOT, 'tools', 'authoring', 'well_balance_1561.js'));
const OLD = JSON.parse(cp.execSync('git show ' + FX.base + ':server/starless-well-heroes.json', { cwd: ROOT }).toString());
const CUR = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'starless-well-heroes.json'), 'utf8'));
const T = process.env.WELL_OLD ? OLD : CUR;
const W = require(path.join(ROOT, 'server', 'starless-well.js'));
const FOES = ['korvux', 'vael', 'tick', 'sylthaine', 'fritz'];
const power = D => Math.pow(D, FX.powerExp);   // enemy power vs D, measured (the 85% and 100% curves' shift)

// 1. the table on disk is exactly what the fixture builds
ck('starless-well-heroes.json = tools/authoring/well_balance_1561.js(fixture)', JSON.stringify(tool.build()) === JSON.stringify(CUR));

// 2. one row per level 61..100, enemy heroes at the player's level
const lv = []; for (let L = 61; L <= 100; L++) lv.push(L);
ck('a row for every level 61..100', JSON.stringify(T.anchors) === JSON.stringify(lv), T.anchors.length);
if (!process.env.WELL_OLD) {
  let bad = []; for (const L of lv) for (const mode of ['normal', 'hard']) { const w = W.fightWaves(mode, 0, L, FOES); if (!w || w[0].some(m => m.lvl !== L)) bad.push(mode + L); }
  ck('fightWaves: every enemy hero is at the player\'s own level (61..100, Normal and Hard)', bad.length === 0, bad.slice(0, 5));
  // FOE_CUT and the d / d^0.7 rule unchanged
  const w = W.fightWaves('normal', 14, 86, FOES)[0][0], D = T.k.normal[86 - 61] * T.ramp.normal[14];
  ck('health x D x 0.70, damage x D^0.7 x 0.70 (v1300 cut and v1414 rule kept)', Math.abs(w.hpMul - +(D * 0.7).toFixed(4)) < 1e-4 && Math.abs(w.dmgMul - +(Math.pow(D, 0.7) * 0.7).toFixed(4)) < 1e-4, w);
}

// 3. the spec point: the Normal last boss follows the measured 30% points (85% team), smoothed never-down over the levels (within 16% of each raw point)
{ const bad = []; for (const m of FX.raw) { const i = T.anchors.indexOf(m.level); const D = i < 0 ? 0 : T.k.normal[i] * T.ramp.normal[14]; if (!(Math.abs(D / m.D30 - 1) < 0.16)) bad.push('L' + m.level + ' ' + D.toFixed(1) + ' vs ' + m.D30); }
  ck('Normal last boss sits on the measured 30% point (85% team) at all ' + FX.raw.length + ' tuned levels (smoothed, within 16%)', bad.length === 0, bad.slice(0, 4)); }
// what was measured there (fixture, 100 + 100 fresh fights a level): 85% team 20-40% each level and 27-33% on average; fully built 35-65% each, 43-57% on average
{ const C = FX.confirm, avg = k => C.reduce((s, c) => s + c[k], 0) / C.length;
  const bad = C.length >= 10 ? C.filter(c => c.w85 < 0.20 || c.w85 > 0.40 || c.w100 < 0.35 || c.w100 > 0.65).map(c => 'L' + c.level + ' ' + c.w85 + '/' + c.w100) : ['fewer than 10 confirmed levels'];
  if (C.length && (avg('w85') < 0.27 || avg('w85') > 0.33)) bad.push('85% average ' + avg('w85').toFixed(3)); if (C.length && (avg('w100') < 0.43 || avg('w100') > 0.57)) bad.push('100% average ' + avg('w100').toFixed(3));
  const kOk = C.every(c => { const i = T.anchors.indexOf(c.level); return i >= 0 && Math.abs(T.k.normal[i] - c.k) < 1e-3; });
  ck('confirm fights at the new numbers (' + C.length + ' levels, ' + C.reduce((s, c) => s + c.n85 + c.n100, 0) + ' fights on the Normal last boss): 85% team ' + (100 * avg('w85')).toFixed(0) + '% on average, fully built ' + (100 * avg('w100')).toFixed(0) + '%', bad.length === 0 && kOk, kOk ? bad : 'confirmed k differs from the table'); }

// 4. smooth over levels: never down, at most MAXSTEP a level (no cliffs)
{ const bad = []; for (let i = 1; i < T.k.normal.length; i++) { const r = T.k.normal[i] / T.k.normal[i - 1]; if (!(r >= 0.999 && r <= 1 + FX.maxStep)) bad.push('L' + T.anchors[i] + ' x' + r.toFixed(3)); }
  ck('enemy strength climbs smoothly with the level (each level x1.000..x' + (1 + FX.maxStep).toFixed(2) + ')', bad.length === 0, bad.slice(0, 4)); }

// 5. bosses 20-35% more power than the fights around them (the fights a run actually plays before and after)
{ const bad = [], R = T.ramp;
  const pairs = [['normal', 4, ['normal', 3], ['normal', 5]], ['normal', 9, ['normal', 8], ['normal', 10]], ['normal', 14, ['normal', 13], null],
    ['hard', 6, ['hard', 4], ['hard', 7]], ['hard', 14, ['hard', 11], null]];
  for (const [m, b, pv, nx] of pairs) { const up = power(R[m][b]) / power(R[pv[0]][pv[1]]); if (!(up >= 1.20 && up <= 1.35)) bad.push(m + b + ' vs before x' + up.toFixed(3));
    if (nx) { const dn = power(R[m][b]) / power(R[nx[0]][nx[1]]); if (!(dn >= 1.15 && dn <= 1.35)) bad.push(m + b + ' vs after x' + dn.toFixed(3)); } }
  // the Hard path's first fight comes after the Normal Gatekeeper (map 1 is always Normal)
  const g = power(R.normal[4]) / power(R.hard[0]); if (!(g >= 1.15 && g <= 1.35)) bad.push('Gatekeeper vs Hard first fight x' + g.toFixed(3));
  ck('every boss needs 20-35% more power than the fight before it, 15-35% more than the one after', bad.length === 0, bad); }
// the ordinary fights keep the live climb
ck('the in-run climb is the live one (v1553), bosses included', JSON.stringify(T.ramp) === JSON.stringify(OLD.ramp) && JSON.stringify(FX.liveRamp) === JSON.stringify(OLD.ramp));
ck('Hard uses the same level row as Normal (its ramp is the harder part)', JSON.stringify(T.k.hard) === JSON.stringify(T.k.normal));

// 6. untouched: rewards and the cut
if (!process.env.WELL_OLD) {
  const src = fs.readFileSync(path.join(ROOT, 'server', 'starless-well.js'), 'utf8'), old = cp.execSync('git show ' + FX.base + ':server/starless-well.js', { cwd: ROOT }).toString();
  ck('server/starless-well.js unchanged (rewards, map, loans, buffs, FOE_CUT)', src === old);
}

console.log('test_well_balance_1561.js: ' + P + ' passed, ' + F + ' failed');
if (process.env.WELL_OLD) { console.log('CONTROL: ' + (F ? 'failed as expected' : 'DID NOT FAIL')); process.exit(F ? 0 : 1); }
process.exit(F ? 1 : 0);
