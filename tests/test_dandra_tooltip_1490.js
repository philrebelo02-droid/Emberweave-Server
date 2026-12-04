// Queen's Call's long description and compact readout must agree with the cast.
// Run only the relevant client functions/expressions, no browser or server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'emberweave-heroes.html'), 'utf8');
function find(re) {
  const match = html.match(re);
  assert.ok(match, 'missing client source: ' + re);
  return match[1] || match[0];
}
const ctx = vm.createContext({});
vm.runInContext([
  find(/^function lvStep\(lv\)\{[^\r\n]+/m),
  find(/^function lvRange\(lo,hi,lv\)\{[^\r\n]+/m),
  find(/^function lvPct\(x\)\{[^\r\n]+/m),
  'function skLvNum(type,o,lv) { const g = (o.perLv || 0)*lvStep(lv); ' +
    find(/^    case 'rally': (return [^;]+;)/m) + ' }',
  'const ULT_DEF = {' + find(/rally:\{heal:[^}]+\}/) + '};',
  'const raw = ' + find(/rally:('[^'\r\n]*the whole team is healed[^'\r\n]*')/) + ';',
  'const describe = ' + find(/^  rally:(\(lv,s\)=>[^\r\n]+?),[ \t]*(?:\/\*.*\*\/)?\r?$/m) + ';',
  'const readout = lv => ' + find(/if\(t\.ability==='rally'\) return ([^;]+);/) + ';',
  'const cast = _ul => ' + find(/_pc=([^;]+);\s*alliesOf\(u\)\.forEach\(a=>\{a\.energy=/) + ';',
].join('\n'), ctx);
for (const [lv, expected] of [[1, '5%'], [50, '9.9%'], [100, '15%']]) {
  const result = vm.runInContext(`({card:describe(${lv},raw), summary:readout(${lv}), pct:lvPct(cast(${lv}))})`, ctx);
  assert.equal(result.pct, expected, 'cast max HP share at level ' + lv);
  assert.ok(result.card.includes('healed for ' + expected + ' of their max health'), result.card);
  assert.ok(result.summary.includes(expected + ' max HP + 30% Ability Power + 50% Healing Power'), result.summary);
}
console.log("Queen's Call tooltip, readout and cast agree at levels 1, 50 and 100");
