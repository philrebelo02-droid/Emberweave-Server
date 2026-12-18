'use strict';
// v1575 HERO ANCHORING (Phil 18 Dec 2026: all heroes properly anchored in battle - he saw heroes drift during casts / attacks; then: "make sure it's
// legitimately a heinous drift" - a teleport, dash, leap, knock-back or a kneel is NOT drift). 23 battle clips get new anchor numbers; every one is a clip
// whose skill does not move the hero (no dash / blink / pull of the caster in its text or its battle code) and whose old numbers threw the figure
// out of its own spot (fixture tests/fixtures/anchor_1575.json, audit E:/Emberweave Archive/5 Crew/Claude/hero_anchor_1218/REPORT.md 'Phil check').
// Pure node (the page's own tables through server/sim-host.js, no browser, no server). This test:
//   1. FIXTURE = PAGE: each of the 23 clips holds its new value, and with them put back (helpers/anchor-1575.js) the whole BATTLE_ANIM table is
//      byte-identical to BASE (v1574) - nothing else moved.
//   2. LEFT ALONE: Aldren's hit (Phil's 7 Nov fix), Korvux's ult, Deepcleft's blue, Vex's Hookline (green), Kon-Wu's clips and every walk are BASE.
//   3. ON THE SPOT: with the anchor the game draws (cx + ax[frame], feet), the measured body of the sheet art (tests/fixtures/anchor_1575_meas.json)
//      moves at most the audit's figure for each clip (game px at 1080p, +1.5 px), and at most half of what it moved on BASE.
//   4. CLIP SWITCH: Vulmar's attack / hit / blue / ult hover within 3.5 px of his idle height (BASE: 17-20 px lower); Tick's attack and ult start
//      within 6 px of where his idle stands (BASE: ~19 px to the side).
//   5. CONTROLS: Vex's ult with its old (sign-flipped) table, Vulmar's attack at its old feet and Tick's idle at its old cx each fail their check.
(function main() {
const path = require('path'), vm = require('vm'), fs = require('fs'), cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const BASE_SHA = process.env.EW_BASE || '175de3240';   // v1574 (the release this one is built on)
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/anchor_1575.json'), 'utf8'));
const MEAS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/anchor_1575_meas.json'), 'utf8')).clips;
const U = require('./helpers/anchor-1575.js');
let pass = 0, fail = 0;
const ck = (name, ok, detail) => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('  FAIL ' + name + (detail ? ' - ' + String(detail).slice(0, 600) : '')); } };
const OLD = path.join(ROOT, '.test-anchor-1575-base.html');
fs.writeFileSync(OLD, cp.execSync('git show ' + BASE_SHA + ':emberweave-heroes.html', { cwd: ROOT, maxBuffer: 64 << 20 }));
process.on('exit', () => { try { fs.unlinkSync(OLD); } catch (e) {} });
const load = f => { const h = require(path.join(ROOT, 'server/sim-host.js')).load(f); return src => vm.runInContext(src, h.ctx); };
// the audit's whole-figure movement after the fix (game px, 1080p): hero_anchor_1218/final_metrics.txt
const CAP = { 'vex.crit': 1.6, 'vex.blue': 2.8, 'vex.ult': 2.6, 'vesper.ult': 12.6, 'calypsa.idle': 6.0, 'calypsa.hit': 7.0, 'lysara.attack': 12.9, 'lysara.hit': 4.3,
  'lysara.green': 24.3, 'lysara.blue': 27.4, 'lysara.ult': 10.3, 'nerisse.attack': 10.0, 'nerisse.green': 5.3, 'nerisse.ult': 3.1, 'seyla.green': 20.4, 'rivet.hit': 35.1,
  'hurne.hit': 3.6, 'mellan.ult': 14.5 };
const VULMAR = ['attack', 'hit', 'blue', 'ult'];
try {
  const run = load(path.join(ROOT, 'emberweave-heroes.html')), R0 = load(OLD);
  const NOW = JSON.parse(run('JSON.stringify(BATTLE_ANIM)')), BASE = JSON.parse(R0('JSON.stringify(BATTLE_ANIM)'));
  // ------------------------------------------------------------ 1. FIXTURE = PAGE
  const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  const bad1 = [];
  for (const c of FIX.changes) for (const f in c.fields) { const x = c.fields[f], A = NOW[c.key][c.state], B = BASE[c.key][c.state];
    if (!same(A[f], x.after)) bad1.push(c.key + '.' + c.state + '.' + f + ' page'); if (!same(B[f], x.before)) bad1.push(c.key + '.' + c.state + '.' + f + ' base'); }
  ck('the ' + FIX.changes.length + ' fixed clips hold their new numbers on this page and their old ones on BASE ' + BASE_SHA, FIX.changes.length === 23 && bad1.length === 0, bad1.join(', '));
  const n = U.undoAnchor1575(run);
  ck('with the 23 fixes put back, every BATTLE_ANIM entry is byte-identical to BASE (' + n + ' fields restored)', n === 23 && run('JSON.stringify(BATTLE_ANIM)') === R0('JSON.stringify(BATTLE_ANIM)'));
  // ------------------------------------------------------------ 2. LEFT ALONE
  const keep = ['aldren.hit', 'korvux.ult', 'deepcleft.blue', 'vex.green', 'vex.hit', 'seyla.blue', 'rhukk.ult'].concat(Object.keys(NOW.konwu || {}).map(s => 'konwu.' + s))
    .concat(Object.keys(NOW).filter(k => NOW[k].walk).map(k => k + '.walk'));
  const moved = keep.filter(id => { const [k, s] = id.split('.'); return !same(NOW[k] && NOW[k][s], BASE[k] && BASE[k][s]); });
  ck('left alone: Aldren hit (Phil 7 Nov), Korvux ult, Deepcleft blue, Vex Hookline + hit, Seyla Hooded Feint, Rhukk charge, Kon-Wu, every walk (' + keep.length + ' clips)', keep.length > 60 && moved.length === 0, moved.join(','));
  // ------------------------------------------------------------ 3. ON THE SPOT
  const a = (c, i) => (c.cx != null ? c.cx : c.fw / 2) + ((c.ax && c.ax.length) ? (c.ax[Math.min(i, c.ax.length - 1)] || 0) : 0);
  const ser = (T, id, j) => { const [k, s] = id.split('.'), c = T[k][s], m = MEAS[id];
    return m.f.map((f, i) => f ? (j === 2 ? (f[2] - c.feet) * m.k : (f[j] - a(c, i)) * m.k) : NaN).filter(x => !isNaN(x)); };
  const rng = v => Math.max(...v) - Math.min(...v);
  const med = v => { const s = v.slice().sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  const badS = [], rows = [];
  for (const id of Object.keys(CAP)) { const b = rng(ser(BASE, id, 0)), f = rng(ser(NOW, id, 0)); rows.push(id + ' ' + b.toFixed(0) + '->' + f.toFixed(0));
    if (!(f <= CAP[id] + 1.5 && f <= b * 0.5)) badS.push(id + ' ' + b.toFixed(1) + ' -> ' + f.toFixed(1) + ' (cap ' + CAP[id] + ')'); }
  ck('ON THE SPOT: ' + Object.keys(CAP).length + ' clips - the figure moves at most the audit figure and at most half of BASE (' + rows.join(', ') + ')', badS.length === 0, badS.join('; '));
  // ------------------------------------------------------------ 4. CLIP SWITCH
  const yIdle = T => med(ser(T, 'vulmar.idle', 2));
  const vy = T => VULMAR.map(s => med(ser(T, 'vulmar.' + s, 2)) - yIdle(T));
  const vN = vy(NOW), vB = vy(BASE);
  ck('Vulmar hovers at his idle height in attack / hit / blue / ult: ' + vN.map(x => x.toFixed(1)).join(', ') + ' px (BASE ' + vB.map(x => x.toFixed(1)).join(', ') + ')',
    vN.every(x => Math.abs(x) <= 3.5) && vB.every(x => Math.abs(x) > 15));
  const tx = (T, s) => med(ser(T, 'tick.' + s, 1).slice(0, 3)) - med(ser(T, 'tick.idle', 1));
  const tN = ['attack', 'ult'].map(s => tx(NOW, s)), tB = ['attack', 'ult'].map(s => tx(BASE, s));
  ck('Tick\'s attack and ult start where his idle stands: ' + tN.map(x => x.toFixed(1)).join(', ') + ' px (BASE ' + tB.map(x => x.toFixed(1)).join(', ') + ')',
    tN.every(x => Math.abs(x) <= 6) && tB.every(x => Math.abs(x) > 12));
  // ------------------------------------------------------------ 5. CONTROLS
  const T2 = JSON.parse(JSON.stringify(NOW)); T2.vex.ult.ax = BASE.vex.ult.ax.slice();
  ck('CONTROL: Vex\'s ult with its old sign-flipped table fails the on-the-spot check (' + rng(ser(T2, 'vex.ult', 0)).toFixed(0) + ' px)', rng(ser(T2, 'vex.ult', 0)) > CAP['vex.ult'] + 1.5);
  const T3 = JSON.parse(JSON.stringify(NOW)); T3.vulmar.attack.feet = BASE.vulmar.attack.feet;
  ck('CONTROL: Vulmar\'s attack at its old feet fails the height check', Math.abs(med(ser(T3, 'vulmar.attack', 2)) - yIdle(T3)) > 3.5);
  const T4 = JSON.parse(JSON.stringify(NOW)); T4.tick.idle.cx = BASE.tick.idle.cx;
  ck('CONTROL: Tick\'s idle at its old cx fails the clip-switch check', Math.abs(tx(T4, 'attack')) > 6);
} catch (e) { fail++; console.log('  FAIL threw: ' + (e && e.stack || e)); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
})();
