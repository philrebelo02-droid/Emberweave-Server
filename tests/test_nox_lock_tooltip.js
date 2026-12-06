const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname,'..');
const {ctx} = require('../server/sim-host.js').load(path.join(root,'emberweave-heroes.html'));
const run = expr => vm.runInContext(expr,ctx);
const output = run("skillEffectStr('nox',0,40,245,40)");
assert.equal(run("ccDur(ULT_DEF.openeverydoor.lock).toFixed(2)"), '1.12');
assert.match(output, /^1\.12s lock all/, output);
const key = run('langTpl('+JSON.stringify(output)+').k');
for (const pack of fs.readdirSync(path.join(root,'lang')).filter(f=>f.endsWith('.content.json'))) {
  const entries = JSON.parse(fs.readFileSync(path.join(root,'lang',pack),'utf8'));
  assert.ok(entries[key], pack + ': missing template ' + key);
}
console.log('Open Every Door displays the applied 1.12 s lock using existing templates across the language packs');
