// v1525 MYTHICAL EDGE - Phil's three measurements (open orders 17NOV2026 ~783-797), on the server line combat (resolveLineBattle).
//  A. Edge per Mythical added: the SAME composition, a Mythical vs a same-class non-Mythical, equal card power. The lift is the win rate with
//     the edge on minus the same fight with it off (paired seeds, both sides). Phil: "mythicals should give a good edge" -> every lift > 0.
//  B. A blind five-Mythical stack must NOT beat a good synergy team of equal strength ("trickled into teams, not blindly run 5"): B1 reports equal
//     CARD power (often saturated in line combat); B2 is the bar - the team's level set so the stack without the edge is just under 50%.
//  C. Tanks stay killable: seconds-to-kill a lone front unit, edge off vs on, +20% at most; fights ending on the round cap do not climb.
// Card power never shows the edge (noMythEdge), so equal power = equal investment. Prints a JSON line per measurement for the report.
// v1527 BARS = PHIL'S DECISION (13 Dec 2026, option 1, "Ship it as ordered"): he chose option 1 knowing a blind five-Mythical stack wins
//   about 51-61% against an equally strong synergy team. So the bars are: every Mythical adds a small edge (> 0; a Support Mythical at the
//   back, hero61, shows it as kill time rather than win rate - its own fixtures here are lost or won by the front line either way), the
//   edge never costs wins, and a blind stack vs a synergy team at equal strength stays within 45-65% (an edge, never unbeatable).
//   The checks that catch a broken edge stay: the edge fields reach every Mythical's unit, edge off = the base line (noMythEdge, and
//   non-Mythicals are untouched), the stack's mean lift is > 0, tanks stay killable and round-cap fights do not climb.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), Module = require('module');
const ROOT = path.join(__dirname, '..');
let PASS = 0, FAIL = 0;
const ck = (n, c, x) => { if (c) { PASS++; console.log('  ok   ' + n); } else { FAIL++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const dirs = []; process.on('exit', () => { for (const d of dirs) try { for (const f of fs.readdirSync(d)) fs.unlinkSync(path.join(d, f)); fs.rmdirSync(d); } catch (e) {} });
function loadServer() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-meb1525-')); dirs.push(tmp);
  process.env.DB_FILE = path.join(tmp, 'db.json'); process.env.PORT = '0'; process.env.DATABASE_URL = '';
  const http = require('http'), fakeHttp = Object.assign({}, http, { createServer: () => ({ listen() {}, on() {}, prependListener() {}, close() {}, address() { return { port: 0 }; } }) });
  const req = Module.createRequire(path.join(ROOT, 'server.js')), myReq = n => n === 'http' ? fakeHttp : req(n), noop = () => ({ unref() {}, ref() {} });
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const log = console.log, err = console.error; console.log = () => {}; console.error = () => {};
  try {
    const wrap = vm.runInThisContext('(function(exports,require,module,__filename,__dirname,setInterval,setTimeout){' + src + '\n;return {unitCardPower,SIM};})', { filename: 'server.js' });
    const m = { exports: {} }; return wrap(m.exports, myReq, m, path.join(ROOT, 'server.js'), ROOT, noop, noop);
  } finally { console.log = log; console.error = err; }
}
const S = loadServer(), SIM = S.SIM;
const N = Math.max(250, Number(process.env.EW_MYTH_N || 500));   // seeds per rate; x2 sides = outcomes
const LV = 60;
const unit = (k, lv, on) => SIM.heroCombatStats(k, { level: lv, stars: 3, pips: 0, extra: on ? {} : { noMythEdge: true } });
const card = (k, lv) => S.unitCardPower(unit(k, lv, false), k);   // the card never carries the edge
const teamCard = (keys, lv) => keys.reduce((s, k) => s + card(k, typeof lv === 'function' ? lv(k) : lv), 0);
const snaps = (keys, lv, on) => keys.map(k => unit(k, typeof lv === 'function' ? lv(k) : lv, on));
const fight = (a, b, seed) => SIM.resolveLineBattle(SIM.makeLine(a), SIM.makeLine(b), seed);
function rate(a, b, n, offset) { let w = 0, d = 0, cap = 0, rounds = 0;
  for (let i = 1; i <= n; i++) { const seed = ((i + offset) * 7919) >>> 0;
    for (const [v, swap] of [[fight(a, b, seed), false], [fight(b, a, seed), true]]) {
      rounds += v.rounds; if (v.rounds >= 300) cap++;
      const l = v.aState.some(x => x.hp > 0), r = v.bState.some(x => x.hp > 0);
      if (l === r) { d++; continue; } if ((!swap && l) || (swap && r)) w++; } }
  return { pct: +(100 * (w + d / 2) / (2 * n)).toFixed(2), draws: d, capped: cap, rounds: +(rounds / (2 * n)).toFixed(2) }; }
const out = x => console.log('MYTHEDGE ' + JSON.stringify(x));
/* the level of `slot` (others fixed at LV) that makes the team's card power closest to target */
function matchLevel(keys, slot, target) { let best = null;
  for (let l = 1; l <= 200; l++) { const g = Math.abs(teamCard(keys, k => k === slot ? l : LV) - target); if (!best || g < best.g) best = { l, g }; }
  return best.l; }
function matchUniform(keys, target) { let best = null;
  for (let l = 1; l <= 200; l++) { const g = Math.abs(teamCard(keys, l) - target); if (!best || g < best.g) best = { l, g }; }
  return best.l; }
let allCapOff = 0, allCapOn = 0, allN = 0;

console.log('== 0. the edge reaches the unit; edge off = the base line ==');
const MYTHS = ['konwu', 'aureth', 'hurne', 'hollow', 'vulmar', 'hero61'];
for (const k of MYTHS) {
  const b = SIM.HERO_BASE[k], on = unit(k, LV, true), off = unit(k, LV, false), near = (x, y) => Math.abs(x - y) < 1e-6 * Math.max(1, Math.abs(y));
  ck(k + ': edge on = Armor x' + (1 + (+b.armorPct || 0)) + ', MR x' + (1 + (+b.mrPct || 0)) + ', Crit Resist +' + (+b.critRes0 || 0) + ', MR ignore ' + (+b.mrIgnore || 0) + ', Armor ignore ' + (+b.arIgnore || 0) + ' over edge off',
    near(on.armor, off.armor * (1 + (+b.armorPct || 0))) && near(on.mr, off.mr * (1 + (+b.mrPct || 0))) && near(on.critRes, off.critRes + (+b.critRes0 || 0)) &&
    (on.mrIgnore || 0) === (+b.mrIgnore || 0) && (on.arIgnore || 0) === (+b.arIgnore || 0) && !off.mrIgnore && !off.arIgnore &&
    ((+b.armorPct || 0) + (+b.mrIgnore || 0) + (+b.arIgnore || 0)) > 0, { on: [on.armor, on.mr, on.critRes, on.mrIgnore], off: [off.armor, off.mr, off.critRes, off.mrIgnore] });
}
ck('non-Mythicals: edge on = edge off exactly', ['tharl', 'yenna', 'mellan', 'lumi', 'meridian', 'grosk'].every(k => JSON.stringify(unit(k, LV, true)) === JSON.stringify(unit(k, LV, false))));

console.log('== A. edge per Mythical added (same composition, equal card power) ==');
const FILL = { Bruiser: ['tharl', 'yenna', 'aldren', 'mellan'], Assassin: ['tharl', 'deepcleft', 'yenna', 'mellan'], Mage: ['tharl', 'deepcleft', 'yenna', 'mellan'], Support: ['tharl', 'deepcleft', 'yenna', 'aldren'] };
const PAIRS = [['konwu', 'hobb'], ['konwu', 'deepcleft'], ['aureth', 'hobb'], ['hurne', 'hobb'], ['hurne', 'carn'], ['hollow', 'kharos'], ['hollow', 'sorrel'],
  ['vulmar', 'aldren'], ['vulmar', 'ceraline'], ['hero61', 'mellan'], ['hero61', 'lumi']];
const lifts = {};
for (const [m, p] of PAIRS) {
  const role = SIM.HERO_BASE[m].role; let fill = FILL[role].slice(); if (fill.includes(p)) fill = fill.map(k => k === p ? 'carn' : k);
  const A = fill.concat([m]), B = fill.concat([p]);
  const target = teamCard(A, LV), lp = matchLevel(B, p, target), lvB = k => k === p ? lp : LV, gap = teamCard(B, lvB) / target - 1;
  const b = snaps(B, lvB, false), aOff = snaps(A, LV, false), aOn = snaps(A, LV, true);
  const off = rate(aOff, b, N, 0), on = rate(aOn, b, N, 0), off2 = rate(aOff, b, N, N), on2 = rate(aOn, b, N, N);
  allCapOff += off.capped + off2.capped; allCapOn += on.capped + on2.capped; allN += 4 * N;
  const lift = +(on.pct - off.pct).toFixed(2), lift2 = +(on2.pct - off2.pct).toFixed(2);
  (lifts[m] = lifts[m] || []).push(lift, lift2);
  out({ test: 'A', mythic: m, vs: p, role, swapLevel: lp, powerGapPct: +(100 * gap).toFixed(2), off: off.pct, on: on.pct, lift, offIndep: off2.pct, onIndep: on2.pct, liftIndep: lift2, cappedOff: off.capped, cappedOn: on.capped });
  ck(m + ' vs ' + p + ': equal card power (gap ' + (100 * gap).toFixed(2) + '%), the edge never costs wins and stays small (' + lift + ' / ' + lift2 + ' pp)', Math.abs(gap) < 0.02 && lift >= 0 && lift2 >= 0 && lift <= 5 && lift2 <= 5, { off, on, off2, on2 });
}
const meanLift = {};
for (const m in lifts) { meanLift[m] = +(lifts[m].reduce((s, v) => s + v, 0) / lifts[m].length).toFixed(2); out({ test: 'A-summary', mythic: m, meanLiftPP: meanLift[m], min: Math.min(...lifts[m]), max: Math.max(...lifts[m]) }); }

console.log('== B. blind five-Mythical stack vs good synergy teams ==');
const STACKS = { stack5: ['konwu', 'vulmar', 'aureth', 'hurne', 'hollow'], stack5h61: ['konwu', 'vulmar', 'aureth', 'hurne', 'hero61'] };
const SYN = { synergy1: ['yenna', 'umbris', 'sylthaine', 'zahri', 'vireo'], synergy2: ['yenna', 'umbris', 'sylthaine', 'zahri', 'mirelle'], counter: ['vael', 'vireo', 'zahri', 'nox', 'joss'] };
/* B1 (reported): equal CARD power, as a player sees it. Line combat often saturates here (one side wins every fight). */
for (const sk in STACKS) for (const tk in SYN) {
  const st = STACKS[sk], sy = SYN[tk], target = teamCard(st, LV), l = matchUniform(sy, target), gap = teamCard(sy, l) / target - 1;
  const y = snaps(sy, l, false), off = rate(snaps(st, LV, false), y, N, 0), on = rate(snaps(st, LV, true), y, N, 0), on2 = rate(snaps(st, LV, true), y, N, N);
  allCapOff += off.capped; allCapOn += on.capped; allN += 2 * N;
  out({ test: 'B1-cardpower', stack: sk, vs: tk, synergyLevel: l, powerGapPct: +(100 * gap).toFixed(2), off: off.pct, on: on.pct, onIndep: on2.pct, lift: +(on.pct - off.pct).toFixed(2) });
}
/* B2 (the bar): the synergy team's level is set so the stack WITHOUT the edge sits just under 50% (an equally strong good team);
   with the edge on, the blind stack must still not beat it. Calibration seeds are separate from the measured ones. */
const verdicts = [];
for (const sk in STACKS) for (const tk in SYN) {
  const st = STACKS[sk], sy = SYN[tk], aOff = snaps(st, LV, false), aOn = snaps(st, LV, true), cal = l => rate(aOff, snaps(sy, l, false), Math.ceil(N / 2), 3 * N).pct;
  let l = null; for (let z = 1; z <= 200; z++) if (cal(z) < 50) { l = z; break; }
  if (l == null) { out({ test: 'B2', stack: sk, vs: tk, note: 'no level of this team holds the stack under 50%' }); continue; }
  const y = snaps(sy, l, false), off = rate(aOff, y, N, 0), on = rate(aOn, y, N, 0), off2 = rate(aOff, y, N, N), on2 = rate(aOn, y, N, N);
  allCapOff += off.capped + off2.capped; allCapOn += on.capped + on2.capped; allN += 4 * N;
  const near50 = off.pct >= 40 && off.pct < 50.5;
  const v = { test: 'B2', stack: sk, vs: tk, synergyLevel: l, offCalib: cal(l), off: off.pct, on: on.pct, offIndep: off2.pct, onIndep: on2.pct, lift: +(on.pct - off.pct).toFixed(2), liftIndep: +(on2.pct - off2.pct).toFixed(2), nonSaturated: near50,
    verdict: !near50 ? 'SATURATED' : (on.pct >= 45 && on.pct <= 65 && on2.pct >= 45 && on2.pct <= 65) ? 'PASS' : 'FAIL' };   /* Phil 13 Dec option 1: 45-65% */
  out(v); verdicts.push(v);
}
const usable = verdicts.filter(v => v.nonSaturated);
ck('B2 has non-saturated stack fixtures (' + usable.length + ')', usable.length >= 2, verdicts.map(v => [v.stack, v.vs, v.off]));
for (const v of usable) ck('blind ' + v.stack + ' vs ' + v.vs + ' at equal strength: an edge, never unbeatable - within 45-65% (' + v.off + ' -> ' + v.on + ' / ' + v.onIndep + '%) [' + v.verdict + ']', v.verdict === 'PASS', v);
if (usable.length) { const ml = usable.reduce((s, v) => s + v.lift + v.liftIndep, 0) / (2 * usable.length);
  ck('the edge lifts the blind stack on average (mean ' + ml.toFixed(2) + ' pp > 0 - edge off would be 0)', ml > 0, usable.map(v => [v.lift, v.liftIndep])); }

console.log('== C. tanks stay killable ==');
/* seconds (rounds) to kill one front unit, by a team 25 levels below it so the kill takes long enough to measure a 10% change */
const ALV = LV - 25; const killRatio = {};
function killRounds(attackers, lone, n) { const r = []; let cap = 0;
  for (let i = 1; i <= n; i++) { const v = fight(attackers, [lone], ((i + 77) * 7919) >>> 0); if (v.rounds >= 300 || v.bState.some(x => x.hp > 0)) cap++; r.push(v.rounds); }
  r.sort((a, b) => a - b); return { med: r[Math.floor(n / 2)], p90: r[Math.floor(n * 0.9)], mean: +(r.reduce((s, x) => s + x, 0) / n).toFixed(2), cap }; }
const HIT = snaps(['deepcleft', 'kharos', 'yenna', 'aldren', 'mellan'], ALV, false);
for (const k of ['hurne', 'aureth', 'konwu', 'hollow', 'hero61']) {
  const off = killRounds(HIT, unit(k, LV, false), N), on = killRounds(HIT, unit(k, LV, true), N), ratio = on.mean / off.mean;
  out({ test: 'C', front: k, by: 'standard team L' + ALV, meanOff: off.mean, meanOn: on.mean, medOff: off.med, medOn: on.med, p90Off: off.p90, p90On: on.p90, ratio: +ratio.toFixed(3), capOff: off.cap, capOn: on.cap });
  ck(k + ' (Mythical front): kill time +' + (100 * (ratio - 1)).toFixed(1) + '% (< 20%), never unkillable', ratio < 1.2 && on.p90 / off.p90 < 1.2 && on.cap <= off.cap, { off, on });
  killRatio[k] = ratio;
}
/* A + C: every Mythical adds a small edge > 0 - in wins (mean lift), or for one whose fixtures the front line decides (hero61) in time to kill it */
for (const k of MYTHS) ck(k + ': adds an edge > 0 (mean win lift ' + meanLift[k] + ' pp' + (killRatio[k] ? ', kill time x' + killRatio[k].toFixed(3) : '') + ')',
  meanLift[k] > 0 || (killRatio[k] || 0) > 1.005, { meanLift: meanLift[k], killRatio: killRatio[k] });
for (const t of ['brannus', 'tharl', 'askel', 'grosk']) {
  const off = killRounds(snaps(STACKS.stack5, ALV, false), unit(t, LV, false), N), on = killRounds(snaps(STACKS.stack5, ALV, true), unit(t, LV, false), N);
  out({ test: 'C', front: t, by: 'Mythical stack L' + ALV, meanOff: off.mean, meanOn: on.mean, ratio: +(on.mean / off.mean).toFixed(3), capOff: off.cap, capOn: on.cap });
  ck(t + ' (Tank) is not harder to kill for Mythicals', on.mean <= off.mean * 1.001 && on.cap <= off.cap, { off, on });
}
out({ test: 'C-timeouts', fights: allN, cappedOff: allCapOff, cappedOn: allCapOn });
ck('fights ending on the round cap do not climb (' + allCapOff + ' -> ' + allCapOn + ' of ' + allN + ')', allCapOn <= allCapOff + Math.ceil(allN * 0.001));

console.log('test_mythic_edge_balance_1525.js: ' + PASS + ' passed, ' + FAIL + ' failed');
process.exit(FAIL ? 1 : 0);
