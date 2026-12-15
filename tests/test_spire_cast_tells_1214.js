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
