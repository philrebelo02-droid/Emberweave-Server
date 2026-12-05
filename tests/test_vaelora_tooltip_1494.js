// Featherfang has no target cap. Check the player-facing sentence and translation delivery.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const old = 'Throws the ice-feather chakram through two enemies.';
const expected = 'Throws an ice-feather chakram that hits every enemy in its path.';
const html = read('emberweave-heroes.html');
const description = html.match(/vaelora:\{green:\{name:'Featherfang',type:'piercethrow'[^\r\n]*?desc:"([^"]+)"/);
assert.equal(description?.[1], expected, 'Featherfang describes all foes in the line, not a two-target cap');
const hashes = JSON.parse(html.match(/const EW_LANG_CV=(\{[^\r\n]+?\});/)[1]);
assert.equal(Object.keys(hashes).length, 16, '15 translations plus the pseudo-locale');
assert.equal(JSON.parse(read('tools/lang/content/en.json'))[expected], 'skill');
assert.equal(JSON.parse(read('tools/lang/todo/content_skills.json'))[expected], expected);
for (const [locale, hash] of Object.entries(hashes)) {
  const file = read('lang/' + (locale === 'qps' ? 'en-XA' : locale) + '.content.json');
  const data = JSON.parse(file);
  assert.equal(data[old], undefined, locale + ' has no stale template');
  assert.ok(data[expected]?.trim(), locale + ' has the new template');
  if (locale === 'qps') assert.equal(data[expected], expected);
  else {
    assert.notEqual(data[expected], expected, locale + ' does not fall back to English');
    const source = JSON.parse(read('tools/lang/content/' + locale + '/skills.json'));
    assert.equal(source[expected], data[expected], locale + ' matches translation source');
    assert.equal(source[old], undefined, locale + ' has no stale source key');
  }
  assert.equal(crypto.createHash('sha1').update(file).digest('hex').slice(0, 8), hash, locale + ' hash matches content');
}
console.log('Featherfang tooltip and all 16 content packs agree');
