/* Swarm Spire: every ability of every playable hero has its effect (31 Oct 2026, Phil: "Verify all abilities work in spire. Aldrens doesnt").
   For EVERY hero the game offers in the Spire (survivorsRoster() from the game's own page, loaded headless by server/sim-host.js), each
   skill and the ULT is pressed the way the Spire presses it (the kit the game sends the frame -> survivors-core create/step, the same
   fields survivors-dev.html passes) in a quiet arena: seven 1e7-HP dummies round the hero, no spawns, no basic attack, hero at half HP.
   What each one must do comes from the GAME's row for it (KITS[hero].green/blue type, HERO_TYPES ability + ULT_DEF), not from the
   Spire's own reading of it:
     summon types (summon*)                   -> its unit(s) rise and strike a dummy
     heal types (mendburst, hot, heal, ...)   -> the hero's HP goes up
     shield types (lastbreath, ...)           -> the ward is up (HP cannot drop below 1)
     every other skill                        -> a dummy takes damage or a control/debuff (stun, slow, dot, vuln, moved)
     a summon ult raises its unit; Morvayne's ult grants four seconds of self immunity; an offensive ult hurts a dummy.
   Support and defensive skills adapt to the single hero while keeping their original effect family.
   Control: on claude/v1232 3cf22180 (before this fix) Aldren's ULT fails (no Ink Horror), with the dash and 'shot' skills.
   Run: node tests/test_spire_abilities_all.js   (NODE_PATH not needed) */
'use strict';
const path = require('path'), vm = require('vm'), assert = require('node:assert/strict');
const ROOT = path.join(__dirname, '..');
const host = require(path.join(ROOT, 'server', 'sim-host.js')).load(process.env.AUD_HTML || path.join(ROOT, 'emberweave-heroes.html'));
const C = require(path.join(ROOT, 'server', 'survivors-core.js'));

const roster = JSON.parse(vm.runInContext(`JSON.stringify(survivorsRoster().filter(h => h.playable).map(h => {
  const T = HERO_TYPES[h.key] || {}, K = KITS[h.key] || {}, U = ULT_DEF[T.ability] || {};
  return { key: h.key, cls: h.cls, kit: h.kit, game: { green: K.green && K.green.type, blue: K.blue && K.blue.type, ult: T.ability, ultKey: U.key || '' } }; }))`, host.ctx));

const HEAL = new Set(['mendburst', 'linkheal', 'healbuff', 'orbheal', 'hot', 'heal', 'kingsMercy']);   // v1324: Morvayne's King's Mercy heals HIM in the Spire (Phil 9 Nov: "his heal abilities and ult shield should be on himself")
const SHIELD = new Set(['lastbreath', 'harmonyshield', 'dawnward', 'burrowguard', 'thornguard', 'crownShelter']);   // v1324: Morvayne's Shelter of the Crown shields HIM
const DUMMIES = [[3, 0], [4.5, 0.8], [2, -1.2], [6, -0.5], [-2.5, 1], [0, 3], [8, 0]];
const SEC = s => Math.round(s / C.TICK);

function arena(h) {
  const k = h.kit;
  const S = C.create({ key: h.key, cls: h.cls, maxHp: 3000, atk: 260, armor: 300, crit: 0, critDmg: 0.6,
    skills: k.skills.map(s => Object.assign({ anim: 'Cast' }, s)), ultSummon: k.ult && k.ult.summon, ultImmune: k.ult?.immune, ultHeal: k.ult?.heal, ultLastStand: k.ult?.lastStand, ultSupport: k.ult?.support, ultChoir: k.ult?.choir, ultRewind: k.ult?.rewind, ultHive: k.ult?.hive,
    melee: !!k.melee, mixed: !!k.mixed, reach: k.reach }, { mode: 'story', stage: 1, seed: 11 });
  S.noSpawn = true; S._baseT = 1e9; S.hero.hp = S.hero.maxHp * 0.5;
  DUMMIES.forEach(([x, y]) => S.monsters.push({ id: S.nextId++, type: 'brute', x, y, hp: 1e7, maxHp: 1e7, dmg: 0, spd: 0, r: 0.6 }));
  return S;
}
// press (skill slot i, or 'ult'), then watch for `secs`
function press(h, which, secs) {
  const S = arena(h);
  if (which === 'ult' && h.key === 'linnet') { S.hero.hp = S.hero.maxHp; C.step(S, {}); S.hero.hp = S.hero.maxHp * 0.5; }
  const hp0 = S.hero.hp, x0 = S.hero.x, y0 = S.hero.y, pos0 = S.monsters.map(m => [m.x, m.y]);
  let ward = 0, allies = 0, units = new Set(), healed = 0, deb = 0;
  if (which === 'ult') S.hero.ult = S.hero.ultMax;
  const look = () => { if (S.hero.wardT > 0) ward = 1; if (S.hero.hp > hp0 + 1e-6) healed = 1;
    (S.allies || []).forEach(a => units.add(a.unit)); allies = Math.max(allies, (S.allies || []).length);
    S.monsters.forEach((m, i) => { if (m.stunT > 0 || m.silencedUntil > S.t || m.sleepT > 0 || m.slowT > 0 || m.dotT > 0 || m.vuln > 0 || Math.hypot(m.x - pos0[i][0], m.y - pos0[i][1]) > 0.05) deb = 1; }); };
  C.step(S, which === 'ult' ? { ult: true } : { skill: which }); look();
  const counter = S.hero.counter, castDamage = S.dealt;
  const used = which === 'ult' ? S.fx.some(f => f.kind === 'ult' && f.seq) : S.hero.kit[which].cdLeft > 0;
  for (let t = 0; t < SEC(secs); t++) { C.step(S, {}); look(); }
  const dmg = S.monsters.reduce((a, m) => a + (1e7 - m.hp), 0);
  return { used, dmg, deb, healed, ward, allies, units, immune: S.hero.iframes, shield: S.hero.supportShield, mitigated: S.hero.mitigationMul, energy: S.hero.ult, counter, castDamage, attackRate: S.hero.attackRateMul, damageBuff: S.hero.damageBuffMul, lifeSteal: S.hero.lifeStealBuff, moved: Math.hypot(S.hero.x - x0, S.hero.y - y0) };
}

function assertMorvayneImmunity() {
  const hero = roster.find(hero => hero.key === "hero61");
  assert.equal(hero.kit.ult.immune, 4);
  const initial = arena(hero);
  initial.hero.ult = initial.hero.ultMax;
  initial.monsters.push({ id: initial.nextId++, type: "swarmer", x: 0.65, y: 0, hp: 1e7, maxHp: 1e7, dmg: 40, spd: 0, r: 0.6 });
  const hp = initial.hero.hp;
  const addEnemyBolt = S => S.eshots.push({ x: -0.55, y: 0, vx: 20, vy: 0, r: 0.3, dmg: 90, life: 0.1 });
  addEnemyBolt(initial);
  C.step(initial, { ult: true });
  assert.equal(initial.hero.ult, 0);
  assert.equal(initial.hero.hp, hp);
  assert.equal(initial.dealt, 0);
  assert.ok(initial.fx.some(f => f.kind === "ult" && f.immune === 4));
  for (let t = 1; t < SEC(2); t++) C.step(initial, {});
  const restored = C.restore(C.snapshot(initial), []);
  assert.ok(restored.hero.iframes > 1.9 && restored.hero.iframes < 2.1);
  assert.ok(restored.fx.some(f => f.kind === "ult" && f.immune === 4));
  for (let t = SEC(2); t < SEC(4); t++) {
    addEnemyBolt(restored);
    C.step(restored, {});
    assert.equal(restored.hero.hp, hp);
  }
  for (let t = 0; t < 2; t++) { addEnemyBolt(restored); C.step(restored, {}); }
  assert.ok(restored.hero.hp < hp);
  assert.ok(!restored.fx.some(f => f.kind === "ult" && f.immune));
}
assertMorvayneImmunity();

const rows = [], fails = [];
let ok = 0;
for (const h of roster) {
  const cells = [];
  const slots = h.kit.skills.map((s, i) => ({ i, s, type: h.game[i === 0 ? 'green' : 'blue'] || '' }));
  for (const { i, s, type } of slots) {
    const summon = /^summon/.test(type), r = press(h, i, summon ? 5 : 3);
    let why = '';
    if (!r.used) why = 'press did not fire';
    else if (summon) { if (!r.allies) why = 'no summon'; else if (!(r.dmg > 0)) why = 'summon never struck'; else if (s.unit && !r.units.has(s.unit)) why = 'wrong unit'; }
    else if (HEAL.has(type)) { if (!r.healed) why = 'no heal (' + s.kind + ')'; }
    else if (type === 'honeyglob' || type === 'incense') { if (!r.healed || r.dmg !== 0) why = 'expected support healing and no direct damage'; }
    else if (type === 'evadecounter') { if (!r.counter || r.castDamage !== 0) why = 'expected an armed counter and no immediate damage'; }
    else if (type === 'taunt' || type === 'banner') { if (!(r.mitigated < 1) || r.dmg !== 0 || type === 'banner' && !(r.attackRate > 1)) why = 'expected protection, rally haste as applicable, and no damage'; }
    else if (type === 'energygift') { if (!(r.energy > 0 && r.damageBuff > 1) || r.dmg !== 0) why = 'expected energy and typed damage buff'; }
    else if (type === 'lifestealbuff') { if (!(r.lifeSteal > 0) || r.dmg !== 0) why = 'expected lifesteal with no damage on cast'; }
    else if (type === 'haste') { if (!(r.attackRate > 1) || r.dmg !== 0) why = 'expected increased attack speed and no direct damage'; }
    else if (type === 'dmgbuff') { if (!(r.damageBuff > 1) || r.dmg !== 0) why = 'expected a damage buff and no direct damage'; }
    else if (type === 'defensive') { if (!(r.mitigated > 0 && r.mitigated < 1) || r.dmg !== 0) why = 'expected self damage reduction and no damage'; }
    else if (SHIELD.has(type)) { if (!r.ward) why = 'no ward (' + s.kind + ')'; }
    else if (!(r.dmg > 0) && !r.deb) why = 'no hit on an enemy (' + s.kind + (r.healed ? ', healed self instead' : '') + ')';
    cells.push([s.name, why]); why ? fails.push(h.key + ' ' + s.name + ': ' + why) : ok++;
  }
  { const summon = /^summon/.test(h.game.ult || '') && h.game.ultKey, r = press(h, 'ult', summon ? 5 : 1.5), nm = (h.kit.ult && h.kit.ult.name) || 'Ultimate';
    let why = '';
    if (!r.used) why = 'press did not fire';
    else if (summon) { if (!r.units.has(h.game.ultKey)) why = 'no ' + h.game.ultKey + ' (game ult is a summon)'; else if (!(r.dmg > 0)) why = h.game.ultKey + ' never struck'; }
    else if (h.key === 'mellan') { if (!r.healed || !(r.dmg > 0) || r.castDamage !== 0) why = 'expected Hive Mind bees to heal and sting on arrival'; }
    else if (h.key === 'linnet') { if (!r.healed || r.dmg !== 0) why = 'expected historical healing without cone damage'; }
    else if (h.key === 'nerisse') { if (!r.deb || r.dmg !== 0) why = 'expected Choir silence without cone damage'; }
    else if (h.key === 'lysara') { if (!r.deb || r.dmg !== 0 || !(r.attackRate > 1 && r.damageBuff > 1)) why = 'expected sleep, haste and damage buff'; }
    else if (h.key === 'mirelle') { if (!r.healed || r.dmg !== 0 || !(r.shield > 0)) why = 'expected heal and shield without cone damage'; }
    else if (h.key === 'vireo') { if (!r.healed || !(r.dmg > 0)) why = 'expected global healing and damage'; }
    else if (h.key === 'dandra') { if (!r.healed || r.dmg !== 0 || r.energy !== 20 || !(r.attackRate > 1)) why = 'expected Queen’s Call healing, energy and speed'; }
    else if (h.key === 'vael') { if (!r.healed || r.dmg !== 0 || !(r.mitigated < 1) || r.lifeSteal !== 1) why = 'expected Last Stand self effects and no direct damage'; }
    else if (h.key === 'oakmir') { if (!r.healed || r.dmg !== 0) why = 'expected healing and no damage'; }
    else if (h.key === 'hero61') { if (r.dmg !== 0 || r.immune <= 0) why = 'expected active self immunity and no damage'; }
    else if (!(r.dmg > 0)) why = 'no hit on an enemy';
    cells.push(['ULT ' + nm, why]); why ? fails.push(h.key + ' ULT ' + nm + ': ' + why) : ok++; }
  rows.push([h.key, cells]);
}

const w = Math.max(...rows.map(r => r[0].length));
for (const [k, cells] of rows) console.log(k.padEnd(w), ' | ', cells.map(([n, why]) => n + ' = ' + (why ? 'FAIL (' + why + ')' : 'OK')).join('  |  '));
console.log('\n' + roster.length + ' heroes, ' + (ok + fails.length) + ' abilities: ' + ok + ' OK, ' + fails.length + ' FAIL');
if (roster.length < 50) { console.log('FAIL roster too small: ' + roster.length); process.exit(1); }
if (fails.length) { fails.forEach(f => console.log('FAIL ' + f)); process.exit(1); }
console.log('test_spire_abilities_all: all ' + ok + ' abilities have their effect');
