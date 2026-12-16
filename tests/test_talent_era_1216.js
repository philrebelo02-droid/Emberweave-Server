// v1216 talent-era rebalance (Phil 16 Dec 2026: "Need a seriously rebalance of the campaign and vault since we added talents" /
// "Ship the numbers we agreed on"; the rule = Archive Open Projects/TALENT ERA BALANCE 24NOV2026/02 - PHILS CAMPAIGN CURVE (the spec), approved
// 24 Nov: "Players must be about 85% of this levels max to have a 30% win rate. The closer to 100% the more close to 50%" / "I want the same ramp
// for vault" / "30% rate with 85% level 86 done"). Report: Open Projects/TALENT ERA REBALANCE 16DEC2026/.
// What it does - the 160 NORMAL campaign stages and the 100 Vault floors only:
//  - every stage / floor has a REQUIRED LEVEL (campaign: the approved boss table 1-10 = 9 ... 16-10 = 86 and the in-chapter shape; Vault: floor 1 =
//    10 ... floor 100 = 86, the boss floor a step up), and its enemies are the v1539 (bc1f4172d) enemies x its own measured d (health x d,
//    damage x d^0.7 - the v1414 rule): d = where ten line-ups, each at 85% of the card power of a fully built account of the required level, win
//    about 30% of their fights on average (sim farm; tests/fixtures/talent_era_1216.json holds d and what was measured at it);
//  - the campaign card shows the required level and the required power (85% of a fully built account; v1489: no Normal card rises more than
//    20% over the one before, bosses excepted); 1-1 .. 1-5 are the tutorial stages (v1489 early ultimates, Phil 3 Dec: 1-3 / 1-4 need an ultimate, 1-5 still needs one) and keep their numbers;
//  - the Vault keeps recommendedPower in its unit (median line-up, fully built account of the floor level) and the talent-less under-power gate.
//  - Elite and Veteran follow the new Normal (x1.5 / x2, Phil's standing rule): the same per-stage scale, recommendedPower 1.5x / 2x the new Normal.
//  - every Bonus stage follows the new Normal (card = new x-10 x 1.35, lane monsters as they stand in the new Normal; Bonus 1-3 and 1-4 unchanged).
// NOT changed: Province, rewards,
// monsters, monster levels, boss rules.
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
let P = 0, F = 0;
const ck = (n, c, x) => { if (c) { P++; console.log('  ok   ' + n); } else { F++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const FX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'talent_era_1216.json'), 'utf8'));
const tool = require(path.join(ROOT, 'tools', 'authoring', 'talent_era_1216.js'));
const cur = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'server', f), 'utf8'));
const old = f => JSON.parse(cp.execSync('git show ' + FX.base + ':server/' + f, { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
const J = JSON.stringify;
const N = cur('campaign-encounters.json'), O = old('campaign-encounters.json'), V = cur('vault-encounters.json'), VO = old('vault-encounters.json');
const eOf = t => (t.e != null ? t.e : FX.dmgExp);
const ids = O.map(s => s.id), TUT = ['1-1', '1-2', '1-3', '1-4', '1-5'];

// ---- the required levels: what Phil approved ----
ck('the boss table is the approved one: 9 13 17 21 26 31 36 41 46 51 56 61 66 72 78 86', J(Object.values(FX.bossLevel)) === J([9, 13, 17, 21, 26, 31, 36, 41, 46, 51, 56, 61, 66, 72, 78, 86]));
ck('every chapter boss asks its table level; 16-10 asks 86', Object.keys(FX.bossLevel).every(c => FX.campaign[c + '-10'].level === FX.bossLevel[c]));
ck('the Vault runs from level 10 on floor 1 to level 86 on floor 100, every 5th floor (the boss) above the floor before it',
  FX.vault[1].level === 10 && FX.vault[100].level === 86 && Array.from({ length: 20 }, (_, i) => 5 * i + 5).every(f => FX.vault[f].level > FX.vault[f - 1].level));

// ---- the fixture: one measured row per stage / floor ----
{ const camp = ids.filter(id => !TUT.includes(id)).map(id => FX.campaign[id]), vault = Object.values(FX.vault);
  const avg = (a, k) => a.reduce((s, t) => s + t[k], 0) / a.length;
  const offC = ids.filter(id => !TUT.includes(id) && !FX.campaign[id].wall && !FX.campaign[id].cardMatch && !(FX.campaign[id].win85 >= 0.24 && FX.campaign[id].win85 <= 0.36));
  const offV = Object.keys(FX.vault).filter(f => !(FX.vault[f].win85 >= 0.24 && FX.vault[f].win85 <= 0.36));
  console.log('       campaign (' + camp.length + ' stages): 85% team ' + (100 * avg(camp, 'win85')).toFixed(0) + '% | fully built ' + (100 * avg(camp, 'win100')).toFixed(0) + '% ; Vault (100 floors): 85% ' + (100 * avg(vault, 'win85')).toFixed(0) + '% | fully built ' + (100 * avg(vault, 'win100')).toFixed(0) + '%');
  ck('all 160 stages and 100 floors carry a measured d and what was measured at it', Object.keys(FX.campaign).length === 160 && Object.keys(FX.vault).length === 100 && [...Object.values(FX.campaign), ...vault].every(t => t.d > 0 && t.win85 >= 0 && t.level > 0));
  ck('measured at its d, the 85% team wins 24-36% on every tuned stage (target 30%), about 30% overall', offC.length === 0 && Math.abs(avg(camp.filter(t => !t.wall && !t.cardMatch), 'win85') - 0.3) < 0.03, offC);
  { const cm = ids.filter(id => FX.campaign[id].cardMatch), bad = cm.filter(id => { const c = FX.campaign[id].cardMatch; return !(c.n >= 128 && c.wr >= 0.24 && c.wr <= 0.36 && c.card === FX.campaign[id].card); });
    ck('1-6 .. 1-9 match their capped cards: a new-account team at the card power wins 24-36% (128 fights each); only these four are set that way', J(cm) === J(['1-6', '1-7', '1-8', '1-9']) && bad.length === 0, bad); }
  ck('measured at its d, the 85% team wins 24-36% on every Vault floor, about 30% overall (floor 100 = a level-86 account at 85%)', offV.length === 0 && Math.abs(avg(vault, 'win85') - 0.3) < 0.03, offV);
  ck('a fully built account of the required level wins more often than the 85% one', avg(camp, 'win100') > avg(camp, 'win85') + 0.1 && avg(vault, 'win100') > avg(vault, 'win85') + 0.1);
  { const w = FX.campaign['16-10'].wall, walls = ids.filter(id => FX.campaign[id].wall);
    ck("16-10 is the wall (spec line 6): Phil's level-86 build wins 36-44% on 160+ fights, and 16-10 is the only stage set that way", J(walls) === J(['16-10']) && w && w.phil.n >= 160 && w.phil.wr >= 0.36 && w.phil.wr <= 0.44, w && w.phil); }
  ck('the tutorial stages 1-1 .. 1-5 (v1489 early ultimates) keep d 1', TUT.every(id => FX.campaign[id].d === 1)); }

// ---- what changed, exactly ----
function campProblems(table) { const bad = [];
  table.forEach((s, i) => { const o = O[i], t = FX.campaign[o.id], d = t.d, e = eOf(t);
    if (s.id !== o.id || s.waves.length !== o.waves.length) { bad.push(s.id + ' shape'); return; }
    s.waves.forEach((w, wi) => w.forEach((m, mi) => { const q = o.waves[wi][mi];
      const eh = d === 1 ? q.hpMul : +(q.hpMul * d).toFixed(4), ed = d === 1 ? q.dmgMul : +(q.dmgMul * Math.pow(d, e)).toFixed(4);
      if (m.hpMul !== eh || m.dmgMul !== ed) bad.push(s.id + ' w' + wi + 'u' + mi); }));
    if (s.recommendedPower !== Math.round(t.card / tool.CAMP_POWER_SCALE)) bad.push(s.id + ' recommendedPower');
    if (s.targetLevel !== Math.max(1, Math.round(t.level))) bad.push(s.id + ' targetLevel');
    if (s.difficultyTune !== (d === 1 ? o.difficultyTune : +(o.difficultyTune * d).toFixed(4))) bad.push(s.id + ' difficultyTune');
    const tt = s.talentTune;
    if (!(tt && tt.v === 'v1216' && tt.d === d && tt.e === e && tt.recBefore === o.recommendedPower && tt.levelBefore === o.targetLevel && (d === 1 ? !('pre' in tt) : Array.isArray(tt.pre) && tt.pre.length === o.waves.length))) bad.push(s.id + ' talentTune'); });
  return bad; }
function vaultProblems(table) { const bad = [];
  table.floors.forEach((f, i) => { const o = VO.floors[i], t = FX.vault[o.floor], d = t.d, e = eOf(t);
    f.waves.forEach((w, wi) => w.forEach((m, mi) => { const q = o.waves[wi][mi];
      const eh = d === 1 ? q.hpMul : +(q.hpMul * d).toFixed(4), ed = d === 1 ? q.dmgMul : +(q.dmgMul * Math.pow(d, e)).toFixed(4);
      if (m.hpMul !== eh || m.dmgMul !== ed || m.key !== q.key || m.lvl !== q.lvl || !!m.boss !== !!q.boss) bad.push('f' + o.floor + ' w' + wi + 'u' + mi); }));
    if (f.recommendedPower !== t.recommendedPower || f.recommendedPowerGate !== t.gate) bad.push('f' + o.floor + ' power');
    for (const k of Object.keys(o)) if (!['waves', 'recommendedPower', 'recommendedPowerGate', 'tunedFor'].includes(k) && J(f[k]) !== J(o[k])) bad.push('f' + o.floor + ' ' + k); });
  return bad; }
{ const bad = campProblems(N);
  ck('160 Normal stages; every enemy is exactly the v1539 value x d (health) / x d^0.7 (damage); the card shows the required level and power; each stage records talentTune', N.length === 160 && bad.length === 0, bad.slice(0, 6)); }
{ const bad = vaultProblems(V);
  ck('100 Vault floors; every enemy is exactly the v1539 value x d / x d^0.7; rewards, boss rules, monsters and levels unchanged; the new recommended power and gate', V.floors.length === 100 && bad.length === 0, bad.slice(0, 6)); }
ck('the data files are exactly what tools/authoring/talent_era_1216.js writes from the fixture',
  fs.readFileSync(path.join(ROOT, 'server', 'campaign-encounters.json'), 'utf8').replace(/\r\n/g, '\n') === J(tool.buildCampaign(O), null, 2) &&
  fs.readFileSync(path.join(ROOT, 'server', 'vault-encounters.json'), 'utf8').replace(/\r\n/g, '\n') === J(tool.buildVault(VO), null, 1));
{ const { preTalentNormal } = require('./helpers/pre-talent-1440.js'), back = preTalentNormal(N), diff = back.filter((s, i) => J(s) !== J(O[i])).map(s => s.id);
  ck('nothing else moved: with the tune read back out, all 160 stages are the v1539 stages byte for byte', diff.length === 0, diff.slice(0, 6)); }
ck('the tutorial 1-1 .. 1-5 fight exactly as on v1539', TUT.every(id => J(N.find(s => s.id === id).waves) === J(O.find(s => s.id === id).waves)));
{ const card = N.map(s => s.recommendedPower * tool.CAMP_POWER_SCALE), bad = [];
  for (let i = 1; i < 160; i++) if (N[i].node % 10 !== 0 && card[i] > 1.2 * card[i - 1] + 4) bad.push(N[i].id);
  ck('v1489: no Normal stage card rises more than 20% over the one before it (bosses may jump more)', bad.length === 0, bad); }
{ const lv = N.map(s => s.targetLevel), back = []; for (let i = 1; i < 160; i++) if (lv[i] < lv[i - 1] && N[i].node % 10 !== 1) back.push(N[i].id);
  ck('the level on the card never steps back inside a chapter, and ends at 86', back.length === 0 && lv[159] === 86, back); }
{ const rp = id => Math.round(N.find(s => s.id === id).recommendedPower * tool.CAMP_POWER_SCALE);
  console.log('       required power on the card: 1-6 ' + rp('1-6') + ' | 1-10 ' + rp('1-10') + ' | 2-1 ' + rp('2-1') + ' | 4-10 ' + rp('4-10') + ' | 8-10 ' + rp('8-10') + ' | 12-10 ' + rp('12-10') + ' | 16-10 ' + rp('16-10'));
  ck('the card asks the measured power: 16-10 330k-480k, 8-10 70k-140k', rp('16-10') > 330000 && rp('16-10') < 480000 && rp('8-10') > 70000 && rp('8-10') < 140000, [rp('8-10'), rp('16-10')]); }
{ const g = V.floors.map(f => f.recommendedPowerGate), r = V.floors.map(f => f.recommendedPower), bad = [];
  for (let i = 0; i < 100; i++) if (!(g[i] > 0 && g[i] < r[i])) bad.push(i + 1);
  ck('every Vault floor carries a talent-less under-power gate below its recommended power (the 41d review prices squads talent-less)', bad.length === 0, bad.slice(0, 6)); }

// ---- what did not change ----
for (const f of ['province-encounters.json'])   // Elite and Veteran follow the new Normal (checked below)
  ck(f + ' is identical to v1539', J(cur(f)) === J(old(f)));
{ const B = require(path.join(ROOT, 'server', 'bonus-stages.js'));
  // v1542 (coordinator 16 Dec; Phil BP 20: "the bonus is not meant to be cleared right away ... you go back later to do it"): Bonus follows the new Normal
  const last = c => N.find(s => s.id === c + '-10'), want = c => Math.round(last(c).recommendedPower * B.BONUS_POWER_MARGIN), CH = Array.from({ length: B.CHAPTERS }, (_, i) => i + 1);
  const offP = CH.filter(c => B.chapterPowerRef(N, c) !== want(c) || !(B.chapterPowerRef(N, c) > last(c).recommendedPower));
  ck('every chapter\'s Bonus card = its new last stage (x-10) recommendedPower x ' + B.BONUS_POWER_MARGIN + ', above that stage in all 16 chapters', offP.length === 0, offP);
  const str = l => l.flat(2).reduce((t, m) => t + Math.sqrt(m.hpMul * m.dmgMul) * (1 + 0.05 * m.lvl), 0), bad = [];
  for (const c of CH) { const f = ids.filter(id => +id.split('-')[0] === c).map(id => Math.pow(FX.campaign[id].d, (1 + eOf(FX.campaign[id])) / 2));
    const lo = Math.min(...f) - 0.01, hi = Math.max(...f) + 0.01;
    for (const sl of B.BONUS_CODES) { if (B.isTutorialBonus(c + '-' + sl)) continue; const r = str(B.buildLanes(N, c, sl)) / str(B.buildLanes(O, c, sl)); if (!(r >= lo && r <= hi)) bad.push(c + '-' + sl + ' x' + r.toFixed(2)); } }
  ck('every Bonus lane monster is its new Normal self: each Bonus stage moved within the d of its chapter\'s Normal stages (health x d, damage x d^0.7)', bad.length === 0, bad.slice(0, 6));
  ck('chapters 2-16: every Bonus stage is harder than on v1539', B.BONUS_CODES.every(sl => CH.slice(1).every(c => str(B.buildLanes(N, c, sl)) > str(B.buildLanes(O, c, sl)) * 1.2)));
  ck('Bonus 1-3 (the teaching stage) and Bonus 1-4 (Phil: "the loss is correct" for a 5-hero starter team) build exactly their v1539 lanes', J(B.buildLanes(N, 1, 3)) === J(B.buildLanes(O, 1, 3)) && J(B.buildLanes(N, 1, 4)) === J(B.buildLanes(O, 1, 4)));
  { const bo = B.bossFor(O, 1), bn = B.bossFor(N, 1), d = FX.campaign['1-10'].d;
    ck('the Bonus 1-6 boss pin (Brukk) takes 1-10\'s d: health x' + d + ', damage x' + d + '^0.7', bn.key === bo.key && Math.abs(bn.hpMul - bo.hpMul * d) < 1e-3 && Math.abs(bn.dmgMul - bo.dmgMul * Math.pow(d, 0.7)) < 1e-3, [bo, bn]); }
  ck('CONTROL: the v1539 Normal table fails the Bonus card pin', CH.some(c => B.chapterPowerRef(O, c) !== want(c))); }

// ---- controls ----
// ---- Elite and Veteran follow the new Normal (Phil's standing rule, BP 01: "elite should be roughly 1.5x harder than normal and veteran 2.0 times") ----
{ const { preTalentNormal } = require('./helpers/pre-talent-1440.js');
  const str = s => s.waves.flat().reduce((t, m) => t + Math.sqrt(m.hpMul * m.dmgMul) * (1 + 0.05 * m.lvl), 0);   // the test_farm_map strength measure
  for (const [f, mul] of [['elite-campaign-encounters.json', 1.5], ['veteran-campaign-encounters.json', 2]]) {
    const X = cur(f), XO = old(f), name = f.split('-')[0];
    const offS = X.filter((x, i) => Math.abs(str(x) / str(N[i]) - mul) > 0.005).map(x => x.id), offP = X.filter((x, i) => Math.abs(x.recommendedPower / N[i].recommendedPower - mul) > 0.002).map(x => x.id);
    ck(name + ' = ' + mul + 'x the NEW Normal on every stage (enemy strength and recommended power)', X.length === 160 && offS.length === 0 && offP.length === 0, { offS: offS.slice(0, 5), offP: offP.slice(0, 5) });
    const unit = X.filter((x, i) => { const t = FX.campaign[x.id], o = XO[i]; return x.waves.some((w, wi) => w.some((m, mi) => Math.abs(m.hpMul - +(o.waves[wi][mi].hpMul * t.d).toFixed(4)) > 1e-4 || Math.abs(m.dmgMul - +(o.waves[wi][mi].dmgMul * Math.pow(t.d, eOf(t))).toFixed(4)) > 1e-4)); }).map(x => x.id);
    ck(name + ': every enemy gets the scale of its Normal stage (health x d, damage x d^0.7)', unit.length === 0, unit.slice(0, 5));
    const back = preTalentNormal(X).filter((x, i) => J(x) !== J(XO[i])).map(x => x.id);
    ck(name + ': under the tune it is the v1539 table exactly - line-ups, levels, bosses and rewards unchanged', back.length === 0, back.slice(0, 5));
    ck(name + ': the tutorial 1-1 .. 1-5 is untouched', TUT.every(id => { const i = ids.indexOf(id); return J(X[i]) === J(XO[i]); })); } }
ck('CONTROL: the v1539 tables fail the pins', campProblems(O).length >= 150 && vaultProblems(VO).length >= 90);
{ const copy = JSON.parse(J(N)), u = copy.find(s => s.id === '9-5').waves[0][0]; u.hpMul = +(u.hpMul * 1.05).toFixed(4);
  ck('CONTROL: a stage pushed off its d is caught', campProblems(copy).some(b => b.startsWith('9-5 '))); }
{ const copy = JSON.parse(J(V)); copy.floors[49].waves[1][0].dmgMul *= 1.1;
  ck('CONTROL: a Vault floor pushed off its d is caught', vaultProblems(copy).some(b => b.startsWith('f50 '))); }
{ const copy = JSON.parse(J(V)); copy.floors[9].dust += 1;
  ck('CONTROL: a Vault reward change is caught', vaultProblems(copy).some(b => b === 'f10 dust')); }
console.log('test_talent_era_1216.js: ' + P + ' passed, ' + F + ' failed');
process.exit(F ? 1 : 0);
