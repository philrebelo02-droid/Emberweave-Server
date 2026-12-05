// Smoke Bomb's authored description must show the slow that actually lands.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(process.argv[2] || path.join(root, 'emberweave-heroes.html'), 'utf8');
const kit = html.match(/^  rivet:\{green:[^\r\n]*?blue:\{deliver:'shot',name:'Smoke Bomb',type:'slow',[^\r\n]*?desc:"([^"]+)"/m);
const slow = html.match(/case 'slow':\{if\(!tgt\)break;[^\r\n]*?ccApply\(u,tgt,'slow',([\d.]+)\)/);
const nerf = html.match(/const CC_NERF=([\d.]+);/);
assert.ok(kit && slow && nerf, 'find the Smoke Bomb description, slow application, and CC multiplier');
assert.match(html, /function ccApply\(u, t, field, dur\)\{[\s\S]+?dur=ccDur\(dur\)/);
assert.match(html, /function ccDur\(d\)\{ return \(\+d\|\|0\)\*CC_NERF; \}/);
const impactDuration = Number((Number(slow[1]) * Number(nerf[1])).toFixed(2));
assert.ok(kit[1].includes('slowing it for ' + impactDuration + ' seconds'), kit[1]);
const template = kit[1].replace(/\d+(?:\.\d+)?/g, '{0}');
const de = JSON.parse(fs.readFileSync(path.join(root, 'lang', 'de.content.json'), 'utf8'));
assert.match(de[template] || '', /\{0\}/, 'numeric correction keeps the live translation template');
console.log("Rivet's Smoke Bomb description matches the applied slow and keeps its translation template");
