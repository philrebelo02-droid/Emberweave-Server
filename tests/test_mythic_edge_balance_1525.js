// v1525 MYTHICAL EDGE - Phil's three measurements (open orders 17NOV2026 ~783-797), on the server line combat (resolveLineBattle).
//  A. Edge per Mythical added: the SAME composition, a Mythical vs a same-class non-Mythical, equal card power. The lift is the win rate with
//     the edge on minus the same fight with it off (paired seeds, both sides). Phil: "mythicals should give a good edge" -> every lift > 0.
//  B. A blind five-Mythical stack must NOT beat a good synergy team of equal card power ("trickled into teams, not blindly run 5").
//  C. Tanks stay killable: seconds-to-kill a lone front unit, edge off vs on, +20% at most; fights ending on the round cap do not climb.
// Card power never shows the edge (noMythEdge), so equal power = equal investment. Prints a JSON line per measurement for the report.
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
  ck(m + ' vs ' + p + ': equal card power (gap ' + (100 * gap).toFixed(2) + '%) and the edge adds wins (' + lift + ' / ' + lift2 + ' pp)', Math.abs(gap) < 0.02 && lift > 0 && lift2 > 0, { off, on, off2, on2 });
}
for (const m in lifts) out({ test: 'A-summary', mythic: m, meanLiftPP: +(lifts[m].reduce((s, v) => s + v, 0) / lifts[m].length).toFixed(2), min: Math.min(...lifts[m]), max: Math.max(...lifts[m]) });

console.log('== B. blind five-Mythical stack vs good synergy teams of equal card power ==');
const STACKS = { stack5: ['konwu', 'vulmar', 'aureth', 'hurne', 'hollow'], stack5h61: ['konwu', 'vulmar', 'aureth', 'hurne', 'hero61'] };
const SYN = { synergy1: ['yenna', 'umbris', 'sylthaine', 'zahri', 'vireo'], synergy2: ['yenna', 'umbris', 'sylthaine', 'zahri', 'mirelle'], counter: ['vael', 'vireo', 'zahri', 'nox', 'joss'] };
for (const sk in STACKS) for (const tk in SYN) {
  const st = STACKS[sk], sy = SYN[tk], target = teamCard(st, LV), l = matchUniform(sy, target), gap = teamCard(sy, l) / target - 1;
  const y = snaps(sy, l, false), off = rate(snaps(st, LV, false), y, N, 0), on = rate(snaps(st, LV, true), y, N, 0), on2 = rate(snaps(st, LV, true), y, N, N);
  allCapOff += off.capped; allCapOn += on.capped; allN += 2 * N;
  out({ test: 'B', stack: sk, vs: tk, synergyLevel: l, powerGapPct: +(100 * gap).toFixed(2), off: off.pct, on: on.pct, onIndep: on2.pct });
  if (sk === 'stack5' && tk === 'synergy1') ck('the blind stack does not beat the primary synergy team at equal power (' + on.pct + '% / ' + on2.pct + '%)', Math.abs(gap) < 0.02 && on.pct <= 50 && on2.pct <= 50, { off, on, on2, gap });
}

console.log('== C. tanks stay killable ==');
function killRounds(attackers, lone, n) { const r = []; let cap = 0;
  for (let i = 1; i <= n; i++) { const v = fight(attackers, [lone], ((i + 77) * 7919) >>> 0); if (v.rounds >= 300 || v.bState.some(x => x.hp > 0)) cap++; r.push(v.rounds); }
  r.sort((a, b) => a - b); return { med: r[Math.floor(n / 2)], p90: r[Math.floor(n * 0.9)], cap }; }
const HIT = snaps(['deepcleft', 'kharos', 'yenna', 'aldren', 'mellan'], LV, false);
for (const k of ['hurne', 'aureth', 'konwu', 'hollow', 'hero61']) {
  const off = killRounds(HIT, unit(k, LV, false), N), on = killRounds(HIT, unit(k, LV, true), N), ratio = on.med / off.med;
  out({ test: 'C', front: k, by: 'standard team', medOff: off.med, medOn: on.med, p90Off: off.p90, p90On: on.p90, ratio: +ratio.toFixed(3), capOff: off.cap, capOn: on.cap });
  ck(k + ' (Mythical front): kill time +' + (100 * (ratio - 1)).toFixed(1) + '% (< 20%), never unkillable', ratio < 1.2 && on.p90 / off.p90 < 1.2 && on.cap <= off.cap, { off, on });
}
for (const t of ['brannus', 'tharl', 'askel', 'grosk']) {
  const off = killRounds(snaps(STACKS.stack5, LV, false), unit(t, LV, false), N), on = killRounds(snaps(STACKS.stack5, LV, true), unit(t, LV, false), N);
  out({ test: 'C', front: t, by: 'Mythical stack', medOff: off.med, medOn: on.med, ratio: +(on.med / off.med).toFixed(3), capOff: off.cap, capOn: on.cap });
  ck(t + ' (Tank) is not harder to kill for Mythicals', on.med <= off.med && on.cap <= off.cap, { off, on });
}
out({ test: 'C-timeouts', fights: allN, cappedOff: allCapOff, cappedOn: allCapOn });
ck('fights ending on the round cap do not climb (' + allCapOff + ' -> ' + allCapOn + ' of ' + allN + ')', allCapOn <= allCapOff + Math.ceil(allN * 0.001));

console.log('test_mythic_edge_balance_1525.js: ' + PASS + ' passed, ' + FAIL + ' failed');
process.exit(FAIL ? 1 : 0);
