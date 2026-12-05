// Swampcall's two different control times are shown by the generated stat line only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('emberweave-heroes.html');
const old = 'The swamp swallows the two farthest enemies: each is rooted and silenced for {0} seconds.';
const expected = 'The swamp opens beneath the two farthest enemies, rooting and silencing enemies it catches.';
const desc = html.match(/bloatus:\{green:[^\r\n]*?blue:\{[^\r\n]*?desc:"([^"]+)"/)?.[1];
assert.equal(desc, expected, 'Swampcall prose must not give both effects the same duration');
const kit = html.match(/bloatus:\{green:[^\r\n]*?blue:(\{deliver:'form',name:'Swampcall'[^\r\n]+?\}),purple:/)?.[1];
const strip = re => {
  const match = html.match(re);
  assert.ok(match, String(re));
  return match[0];
};
const vm = require('node:vm');
const stats = vm.runInNewContext([
  'const METER=1;',
  strip(/^const CC_NERF=[^;]+;/m),
  strip(/^const CC_SECONDS=\{[\s\S]+?^\};/m),
  strip(/^function ccMetaSegs\(o\)\{[\s\S]+?^\}/m),
  'ccMetaSegs(' + kit + ')'
].join('\n'), {ewT: key => key});
assert.ok(stats.some(s => /Root 2\.8s/.test(s)), String(stats));
assert.ok(stats.some(s => /Silence 2s/.test(s)), String(stats));
const hashes = JSON.parse(html.match(/const EW_LANG_CV=(\{[^\r\n]+?\});/)[1]);
assert.equal(Object.keys(hashes).length, 16);
assert.equal(JSON.parse(read('tools/lang/content/en.json'))[expected], 'skill');
assert.equal(JSON.parse(read('tools/lang/todo/content_skills.json'))[expected], expected);
for (const [locale, hash] of Object.entries(hashes)) {
  const file = read('lang/' + (locale === 'qps' ? 'en-XA' : locale) + '.content.json');
  const data = JSON.parse(file);
  assert.equal(data[old], undefined, locale + ' stale shared-duration template');
  assert.ok(data[expected]?.trim(), locale + ' missing replacement');
  assert.doesNotMatch(data[expected], /\{\d+\}/);
  if (locale === 'qps') assert.equal(data[expected], expected);
  else {
    const source = JSON.parse(read('tools/lang/content/' + locale + '/skills.json'));
    assert.notEqual(data[expected], expected, locale + ' falls back to English');
    assert.equal(source[expected], data[expected]);
    assert.equal(source[old], undefined);
  }
  assert.equal(crypto.createHash('sha1').update(file).digest('hex').slice(0, 8), hash);
}
console.log('Swampcall prose leaves distinct durations to the generated stat line in all 16 packs');
