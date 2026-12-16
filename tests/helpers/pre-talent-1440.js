// v1440 (Phil's campaign curve, 24 Nov 2026): Normal campaign stages carry a per-stage tune ON TOP of the table the older tests pin
// (enemy hpMul x d, dmgMul x d^e, difficultyTune x d, new recommendedPower and targetLevel; each stage records talentTune
// {v, d, e, level, recBefore, levelBefore, tuneBefore, pre}).
// The pre-v1440 Normal pins ("the v1414 retune scalar", "9-10 eased", "Elite keeps its ratio to Normal" ...) are statements about the
// PRE-TALENT Normal table. preTalentNormal() returns it: every enemy's multipliers come back from talentTune.pre (the v1439 numbers
// themselves, "hp:dmg" a unit, one string a wave - exact whatever d is, as tests/test_talent_rebalance_1440.js proves against
// git show af4aab45c) and talentTune is dropped. A table with no talentTune comes back unchanged.
'use strict';
function preWaves(st) {
  const t = st && st.talentTune; if (!t || !t.pre) return st.waves;
  return st.waves.map((w, wi) => { const p = String(t.pre[wi] || '').split(' '); return w.map((m, mi) => { const a = (p[mi] || '').split(':'); return Object.assign({}, m, { hpMul: +a[0], dmgMul: +a[1] }); }); });
}
function preTalentStage(st) {
  const t = st && st.talentTune; if (!t) return st;
  const o = {};
  for (const k of Object.keys(st)) {
    if (k === 'talentTune') continue;
    if (k === 'waves') o.waves = preWaves(st);
    else if (k === 'recommendedPower') o.recommendedPower = t.recBefore;
    else if (k === 'targetLevel') o.targetLevel = t.levelBefore != null ? t.levelBefore : st.targetLevel;
    else if (k === 'difficultyTune') o.difficultyTune = t.tuneBefore != null ? t.tuneBefore : st.difficultyTune;
    else o[k] = st[k];
  }
  return o;
}
const preTalentNormal = list => list.map(preTalentStage);
module.exports = { preTalentStage, preTalentNormal, preWaves };
