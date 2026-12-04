'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8');
const inline = JSON.parse(html.match(/const EW_LANG_EN=(.*?);\r?\n/)[1]);
const versions = JSON.parse(html.match(/const EW_LANG_V=(.*?);\r?\n/)[1]);
const key = 'ftut.affinity.3';
const english = "Light and Dark are each other's weakness. Each one deals 20% more damage to the other.";
assert.equal(inline[key], english, 'the tutorial fallback describes the mutual bonus');
assert.equal(Object.keys(versions).length, 16);
for (const [code, version] of Object.entries(versions)) {
  const raw = fs.readFileSync(path.join(root, 'lang', code + '.json'));
  const pack = JSON.parse(raw);
  const line = pack[key];
  assert.equal((line.match(/20/g) || []).length, 1, code + ' must state one shared damage bonus, not a penalty');
  assert.ok(line.includes(pack['aff.light_t']) && line.includes(pack['aff.dark_t']), code + ' names both elements');
  assert.equal(crypto.createHash('sha1').update(raw).digest('hex').slice(0, 8), version, code + ' cache version');
  if (code === 'en') assert.equal(line, english, 'pack and fallback agree');
}
console.log('PASS Light/Dark tutorial wording and all 16 locale cache versions');
