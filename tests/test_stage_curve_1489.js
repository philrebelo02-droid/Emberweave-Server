// v1489 lockdown line "Smooth stage curve - recommended power never drops and normal stages rise at most 20% each" (audit campaign-01.md).
// Audit: 0 drops, but three Normal steps jumped: 1-3 -> 1-4 x2.51 (318 -> 799 stored), 1-6 -> 1-7 x2.52 (799 -> 2012), 9-10 -> 10-1 x1.91
// (19109 -> 36458). Phil 29 Nov: "Bosses may jump more" - an x-10 boss stage may step over 20%; fix only those big jumps, re-tune nothing else.
// The stage card's recommendedPower is the only number moved (the fights, rewards and every other field are byte-for-byte the base);
// Elite stays Normal x1.5 and Veteran Normal x2 (lockdown "One change, all portals"). Chapter 1 cannot be fixed at one stage: 1-1 .. 1-9 are
// all Normal, so the whole run from 1-1 to 1-9 is laid at +20% a step around 1-4 (799, kept: the starter trio's measured coin-flip stage).
// Chapter 10 keeps its calibrated 10-4 .. 10-10 (Phil 8 Nov) and lowers 10-1 .. 10-3 onto a +20% ramp from 9-10.
// Why the card and not the fights (measured 3 Dec on the real engine, server/sim-host.js, Affinities ON, auto ultimates, 5 line-ups x 6 seeds,
// K = enemy multiplier at a 50% win rate for one fixed team - lower K = harder): with the level-10 ruler team (fixtures/stage_curve_1372_team.json)
// 1-1 28.48, 1-2 15.50, 1-3 15.73, 1-4 10.31, 1-5 6.88, 1-6 6.28, 1-7 4.09, 1-8 3.63, 1-9 3.16, 1-10 2.23 - the fights rise x1.0-1.8 a stage, the old
// card x2.5 at 1-4 and 1-7 (and only +10% from 1-1 to 1-3). With a level-57 team: 9-9 0.143, 9-10 0.169, 10-1 0.131, 10-2 0.162, 10-3 0.150,
// 10-4 0.177 - 10-1 is about 9% harder than 9-9, the old card said x1.91. The fights are untouched (Phil: re-tune nothing else).
// CONTROL: the base table (04516018d) fails the 20% rule at exactly 1-4, 1-7 and 10-1.
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const ROOT = path.join(__dirname, '..'), BASE = '04516018d';
let P = 0, F = 0;
const ck = (n, c, x) => { if (c) { P++; console.log('  ok   ' + n); } else { F++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const FILES = { normal: 'campaign-encounters.json', elite: 'elite-campaign-encounters.json', veteran: 'veteran-campaign-encounters.json' };
const MUL = { normal: 1, elite: 1.5, veteran: 2 };
// v1216 talent-era rebalance: the Normal table carries a per-stage tune on top (talentTune; pinned by tests/test_talent_era_1216.js, which also keeps
// the 20% rule on the new cards). These pins are statements about the table under that tune, so Normal is read back through preTalentNormal().
const cur = f => { const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', f), 'utf8'));
  return require('./helpers/shop-heroes-1532').undoShop1532(require('./helpers/pre-talent-1440.js').preTalentNormal(raw)); }; /* v1542: Elite and Veteran follow the talent-era Normal tune (talentTune, pinned by test_talent_era_1216.js); read back under it */   // v1532: Oakmir -> Mirelle is pinned by test_shop_heroes_1532.js
const old = f => JSON.parse(cp.execSync('git show ' + BASE + ':server/' + f, { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
const NEW = { '1-1': 463, '1-2': 555, '1-3': 666, '1-5': 958, '1-6': 1149, '1-7': 1378, '1-8': 1653, '1-9': 1983, '10-1': 22930, '10-2': 27516, '10-3': 33019 };   // Normal stored recommendedPower of every moved stage
const sorted = T => T.slice().sort((a, b) => a.node - b.node);
const isBoss = s => s.node % 10 === 0;
// a non-boss step may rise at most 20% (Elite / Veteran: +1 for their rounding of Normal x1.5)
function badSteps(T, mode) { const S = sorted(T), out = [];
  for (let i = 1; i < S.length; i++) { const a = S[i - 1].recommendedPower, b = S[i].recommendedPower;
    if (b < a) out.push(S[i].id + ' drops ' + a + ' -> ' + b);
    else if (!isBoss(S[i]) && b > 1.2 * a + (mode === 'normal' ? 0 : 1)) out.push(S[i].id + ' x' + (b / a).toFixed(2) + ' (' + a + ' -> ' + b + ')'); }
  return out; }

console.log('== Normal recommended power, every stage (stored / card = x' + (3.0908 * 1.096).toFixed(4) + '), step from the stage before ==');
{ const S = sorted(cur(FILES.normal)); let line = [];
  S.forEach((s, i) => { const st = i ? s.recommendedPower / S[i - 1].recommendedPower : 1;
    line.push(s.id + (isBoss(s) ? '(B)' : '') + ' ' + s.recommendedPower + (i ? ' x' + st.toFixed(2) : '') + (NEW[s.id] ? '*' : ''));
    if (line.length === 10) { console.log('  ' + line.join('  ')); line = []; } });
  console.log('  (* = moved by v1489, (B) = chapter boss stage, may step more than 20%)'); }

for (const m in FILES) { const T = cur(FILES[m]), b = badSteps(T, m);
  ck(m + ': recommended power never drops and no non-boss stage rises more than 20%', b.length === 0, b); }
for (const m in FILES) { const b = badSteps(old(FILES[m]), m).map(x => x.split(' ')[0]);
  ck('CONTROL ' + m + ': the ' + BASE + ' table jumps at exactly 1-4, 1-7 and 10-1', b.join() === '1-4,1-7,10-1', b); }

// only recommendedPower moved, only on the listed stages, Elite = Normal x1.5, Veteran = Normal x2
for (const m in FILES) { const N = cur(FILES[m]), O = old(FILES[m]), om = Object.fromEntries(O.map(s => [s.id, s])), bad = [];
  if (N.length !== O.length) bad.push('count');
  for (const s of N) { const o = om[s.id], early = s.id === '1-3' || s.id === '1-4';   // v1489 early ultimates: 1-3 / 1-4 enemies carry tuneHp / tuneDmg (tests/test_early_ultimates_1489.js)
    const drop = x => JSON.stringify(x, (k, v) => (k === 'recommendedPower' || (early && (k === 'tuneHp' || k === 'tuneDmg'))) ? undefined : v);
    if (drop(s) !== drop(o)) bad.push(s.id + ' other fields moved');
    const want = NEW[s.id] ? Math.round(NEW[s.id] * MUL[m]) : o.recommendedPower;
    if (s.recommendedPower !== want) bad.push(s.id + ' ' + s.recommendedPower + ' != ' + want); }
  ck(m + ': only recommendedPower moved, only on ' + Object.keys(NEW).join(' ') + (m === 'normal' ? '' : ' (= Normal x' + MUL[m] + ')'), bad.length === 0, bad.slice(0, 8)); }
ck('the moved stages are all Normal (non-boss) stages - no chapter boss card moved', Object.keys(NEW).every(id => !/-10$/.test(id)));
{ const N = sorted(cur(FILES.normal));
  const max = ch => Math.max(...N.filter(s => Math.ceil(s.node / 10) === ch).map(s => s.recommendedPower)), O = sorted(old(FILES.normal));
  const omax = ch => Math.max(...O.filter(s => Math.ceil(s.node / 10) === ch).map(s => s.recommendedPower));
  ck('every chapter keeps its highest card (the Bonus stages read it: chapterPowerRef)', Array.from({ length: 16 }, (_, i) => i + 1).every(ch => max(ch) === omax(ch)));
  ck('each boss stage is still >= the stage before it (Bosses are walls)', N.filter(isBoss).every(s => s.recommendedPower >= N[s.node - 2].recommendedPower)); }
// the fresh starter trio (Vael, Sylthaine, Vireo, card power 2878 = 850 stored on this build) still reads green on 1-1 .. 1-4
{ const N = Object.fromEntries(cur(FILES.normal).map(s => [s.id, s]));
  ck('a new account (starter trio, 850 stored) is at or over the card on 1-1 .. 1-4', ['1-1', '1-2', '1-3', '1-4'].every(id => N[id].recommendedPower <= 850), ['1-1', '1-2', '1-3', '1-4'].map(id => N[id].recommendedPower)); }
console.log('test_stage_curve_1489.js: ' + P + ' passed, ' + F + ' failed');
process.exit(F ? 1 : 0);
