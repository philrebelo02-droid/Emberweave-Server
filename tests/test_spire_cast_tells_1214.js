const assert = require("node:assert/strict");
const C = require("../server/survivors-core.js");

function scenario(type = "caster") {
  const S = C.create({ key: "test", cls: "Mage", maxHp: 500, atk: 20, skills: [] }, { seed: 26 });
  S.noSpawn = true;
  S._baseT = 100;
  const m = { id: 1, type, x: 6, y: 0, spd: 2.8, r: 0.5, hp: 100, maxHp: 100, dmg: 12, cdT: 0.09, skin: "sootwing imp" };
  S.monsters = [m];
  return { S, m };
}
const step = (S, n, input = {}) => { for (let i = 0; i < n; i++) C.step(S, input); };
{
  const { S, m } = scenario();
  C.step(S, {});
  assert.ok(m.cast, "caster shows a tell before its projectile can exist");
  assert.equal(S.eshots.length, 0);
  const a = m.cast.angle, x = m.x, y = m.y;
  step(S, 6, { mx: 0, my: 1 });
  assert.ok(m.cast, "wind-up lasts long enough to read");
  assert.equal(m.cast.angle, a, "aim locks when the ground lane first appears");
  assert.ok(Math.hypot(m.x - x, m.y - y) > 0.05, "ordinary casters carry the warning as they steer");
  step(S, Math.ceil(C.CAST.windup / C.TICK) - 6);
  assert.equal(S.eshots.length, 1);
  const shot = S.eshots[0];
  assert.ok(Math.hypot(shot.x - shot.vx * C.TICK - m.x, shot.y - shot.vy * C.TICK - m.y) < 1e-8,
    "the bolt originates from the updated warning position");
  assert.ok(Math.abs(Math.atan2(S.eshots[0].vy, S.eshots[0].vx) - a) < 1e-8, "projectile follows exactly the warned direction");
}
for (const condition of ["stunT", "frozenT", "charmT", "blindT"]) {
  const { S, m } = scenario();
  C.step(S, {});
  assert.ok(m.cast);
  m[condition] = 1.5;
  step(S, 18);
  assert.equal(m.cast, null, condition + " clears the tell");
  assert.equal(S.eshots.length, 0, condition + " cancels the attack");
}
{
  const { S, m } = scenario("boss");
  C.step(S, {});
  assert.ok(m.cast.wind > C.CAST.windup, "boss fan gives a longer warning");
  const { x, y } = m;
  step(S, Math.floor(C.CAST.windup / C.TICK));
  assert.equal(S.eshots.length, 0);
  assert.equal(m.x, x, "the boss remains planted until its fan releases");
  assert.equal(m.y, y, "the boss warning keeps a fixed origin");
  step(S, Math.ceil(C.CAST.bossWindup / C.TICK) - Math.floor(C.CAST.windup / C.TICK));
  assert.equal(S.eshots.length, 5);
  assert.ok(S.eshots.every(s => s.boss), "boss lanes release as one fan");
  const center = Math.atan2(S.eshots[2].vy, S.eshots[2].vx);
  const edge = Math.atan2(S.eshots[0].vy, S.eshots[0].vx);
  const diff = Math.atan2(Math.sin(center - edge), Math.cos(center - edge));
  assert.ok(Math.abs(diff - 2 * C.CAST.fanAngle) < 1e-8);
}
console.log("PASS Spire aiming tells, casting interruption and boss fan");

for (const dodge of [false, true]) {
  const { S, m } = scenario("boss");
  Object.assign(m, { skin: "brukk", x: 5, spd: 0, cdT: 0 });
  C.step(S, {});
  assert.equal(m.cast.kind, "anvil");
  assert.equal(m.cast.wind, C.BRUKK.anvilWind);
  if (dodge) S.hero.y = C.BRUKK.anvilRadius + 0.1;
  const hp = S.hero.hp;
  step(S, Math.ceil(C.BRUKK.anvilWind / C.TICK));
  assert.ok(S.fx.some(fx => fx.kind === "brukk-anvil" && fx.x === 0 && fx.y === 0));
  assert.equal(S.eshots.length, 0);
  if (dodge) assert.equal(S.hero.hp, hp);
  else {
    assert.ok(S.hero.hp < hp && S.hero.brukkStunUntil > S.t + 2);
    step(S, 15, { my: 1 });
    assert.ok(Math.abs(S.hero.y) < 1e-8);
  }
}
for (const dodge of [false, true]) {
  let { S, m } = scenario("boss");
  Object.assign(m, { skin: "brukk", x: 10, spd: 0, cdT: 0 });
  C.step(S, {});
  assert.equal(m.cast.kind, "chain");
  if (dodge) S.hero.y = C.BRUKK.chainWidth + 0.1;
  S = C.restore(C.snapshot(S), []);
  step(S, Math.ceil(C.BRUKK.chainWind / C.TICK));
  assert.equal(!!S.hero.brukkPull, !dodge);
  assert.equal(S.hero.x, 0);
  if (!dodge) {
    step(S, 20, { my: 1 });
    assert.ok(S.hero.x > 0 && S.hero.x < 10);
    assert.ok(Math.abs(S.hero.y) < 1e-8);
    step(S, 30);
    assert.equal(S.hero.brukkPull, null);
    assert.ok(S.hero.x < 10 && S.hero.x > 8);
  }
}
console.log("PASS Brukk Anvil Drop, dodgeable Quench Chain and in-flight saves");

{
  const { S, m } = scenario("caster");
  Object.assign(m, { skin: "skarrn", x: 1.6, spd: 0, r: 0.85, cdT: 0.01 });
  const restored = C.restore(C.snapshot(S), []);
  const skarrn = restored.monsters[0], hp = restored.hero.hp;
  step(restored, 1);
  assert.equal(skarrn.type, "brute");
  assert.ok(skarrn.strike && !skarrn.cast, "a saved Skarrn uses the melee tell");
  step(restored, Math.ceil(C.STRIKE.bruteWindup / C.TICK));
  assert.ok(skarrn.x < 1.6 && restored.hero.hp < hp);
  assert.equal(restored.eshots.length, 0);
  assert.ok(C.roster(1).brute.includes("skarrn") && !C.roster(1).caster.includes("skarrn"));
}
for (const [skin, type] of [["ooznik", "swarmer"], ["skulk", "swarmer"], ["cinder skulk", "runner"], ["shellwark", "wall"]]) {
  const { S, m } = scenario(type);
  Object.assign(m, { skin, x: 0.4, spd: 0, cdT: null });
  const hp = S.hero.hp;
  C.step(S, {});
  assert.ok(S.hero.hp < hp && m.contactUntil > S.t, skin + " opens the attack sheet on the existing contact tick");
  const close = m.contactUntil;
  C.step(S, {});
  assert.equal(m.contactUntil, close, "the same contact cannot restart the animation through iframes");
}
console.log("PASS Skarrn melee, saved caster migration and four contact attack sheets");
