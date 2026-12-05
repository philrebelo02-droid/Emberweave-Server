// Fritz's tooltip shows the initial cast reach, not basic range or the distance of a jump.
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const {ctx} = require('../server/sim-host.js').load(path.join(root, 'emberweave-heroes.html'));
const run = source => vm.runInContext(source,ctx);
const tooltip = run("skillDesc('fritz',2,false)");
assert.match(tooltip, /(?:^| · )Range 28 m(?: · |$)/, tooltip);
assert.doesNotMatch(tooltip, /Range (4\.6|15) m/);
assert.equal(run("KITS.fritz.blue.jumpRange/METER"),15,'jump distance unchanged');
assert.equal(run("kitCrossRowCastFloor('fritz',HERO_TYPES.fritz,false)/METER"),28);
assert.equal(run("kitCrossRowCastFloor('fritz',HERO_TYPES.fritz,true)"),0);
assert.equal(run("kitCrossRowCastFloor('fritz',{...HERO_TYPES.fritz,monster:true},false)"),0);
console.log("Fritz’s tooltip shows 28 m start reach and preserves the 15 m jump");
