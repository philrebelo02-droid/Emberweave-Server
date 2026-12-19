const assert = require("node:assert/strict");
const C = require("../server/survivors-core.js");

function quiet() {
  const S = C.create({ key: "test", cls: "Mage", maxHp: 500, atk: 20, skills: [] }, { seed: 26 });
  S.noSpawn = true;
  S._baseT = 100;
  return S;
}
function mob(id, x, y, spd = 0) {
  return { id, type: "swarmer", x, y, spd, r: 0.24, hp: 100, maxHp: 100, dmg: 12 };
}
function projectile(overrides = {}) {
  return { x: 0, y: 0, vx: 150, vy: 0, r: 0.10, life: 1, pierce: 0, hit: {}, bounce: 0, dmg: 10, fk: "none", ...overrides };
}

{
  const S = quiet();
  // Both targets share a cell. The farther one is deliberately inserted first.
  const far = mob(2, 1.8, 0), close = mob(1, 0.9, 0);
  S.monsters = [far, close];
  S.shots = [projectile()];
  C.step(S, {});
  assert.equal(close.hp, 90, "a fast shot hits the first target along its sweep");
  assert.equal(far.hp, 100, "a non-piercing shot does not hit the next target");
  assert.equal(S.shots.length, 0);
}
{
  const S = quiet();
  const far = mob(2, 1.8, 0), close = mob(1, 0.9, 0), outside = mob(3, 2.7, 0.42);
  S.monsters = [far, outside, close];
  S.shots = [projectile({ pierce: 1 })];
  C.step(S, {});
  assert.equal(close.hp, 90);
  assert.equal(far.hp, 90);
  assert.equal(outside.hp, 100, "being in the sweep query is not an impact");
}
{
  const S = quiet();
  // It misses the centerline but passes within the combined radius.
  const glancing = mob(1, 2, 0.32);
  S.monsters = [glancing];
  S.shots = [projectile()];
  C.step(S, {});
  assert.equal(glancing.hp, 90, "radii are included on a glancing hit");
}
{
  const S = quiet();
  const target = mob(1, 2, 0);
  S.monsters = [target];
  S.shots = [projectile({ life: 0.005 })];
  C.step(S, {});
  assert.equal(target.hp, 100, "a shot does not hit beyond its expiry position");
}
{
  const S = quiet();
  S.monsters = [mob(1, 1.2, 0, 20)];
  const hp = S.hero.hp;
  C.step(S, {});
  assert.ok(S.monsters[0].x <= S.monsters[0].r + 0.45);
  assert.ok(S.hero.hp < hp, "contact uses post-movement position this tick");
}
{
  const S = quiet();
  const hp = S.hero.hp;
  S.eshots = [{ x: -2, y: 0, vx: 120, vy: 0, r: 0.10, life: 1, dmg: 15 }];
  C.step(S, {});
  assert.ok(S.hero.hp < hp, "hostile projectiles cannot tunnel through the hero");
  assert.equal(S.eshots.length, 0);
}
{
  const S = quiet();
  const hp = S.hero.hp;
  S.eshots = [{ x: -2, y: 0.58, vx: 120, vy: 0, r: 0.10, life: 1, dmg: 15 }];
  C.step(S, {});
  assert.equal(S.hero.hp, hp, "a visible hostile near miss stays a miss");
}
function heavy(type) {
  const S = quiet();
  const target = { ...mob(1, 0.9, 0), type, r: C.MONSTERS[type].r };
  S.monsters = [target];
  C.step(S, {});
  return { S, target, frames: Math.ceil(target.strike.wind / C.TICK) };
}

{
  const { S, target, frames } = heavy("brute");
  const hp = S.hero.hp;
  assert.equal(target.strike.wind, C.STRIKE.bruteWindup);
  for (let i = 1; i < frames; i++) C.step(S, {});
  assert.equal(S.hero.hp, hp, "contact waits for the announced strike");
  C.step(S, {});
  assert.ok(S.hero.hp < hp, "a hero in the cone takes damage at impact");
  assert.equal(target.strike, null);
  assert.ok(target.strikeRecovery > 0);
}
{
  const { S, target, frames } = heavy("elite");
  const hp = S.hero.hp;
  assert.equal(target.strike.wind, C.STRIKE.eliteWindup);
  S.hero.x = target.x + 0.5;
  for (let i = 0; i < frames; i++) C.step(S, {});
  assert.equal(S.hero.hp, hp, "crossing behind the locked strike avoids the hit");
  assert.ok(target.strikeRecovery > 0, "a miss still commits the attacker to recovery");
}
{
  const { S, target, frames } = heavy("brute");
  const hp = S.hero.hp;
  target.stunT = 1;
  for (let i = 0; i < frames; i++) C.step(S, {});
  assert.equal(S.hero.hp, hp, "stun stops an already announced strike");
  assert.equal(target.strike, null);
}

for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) {
  const S = quiet();
  S.hero.dirx = dx;
  S.hero.diry = dy;
  S.hero.kit = [{ key: "vex_green", kind: "dash", power: 5, cd: 8, cdLeft: 0 }];
  const bystander = mob(1, -dx, -dy);
  const actual = mob(2, 4 * dx - dy, 4 * dy + dx);
  const furtherHit = mob(3, 5 * dx + dy, 5 * dy - dx);
  S.monsters = [bystander, furtherHit, actual];
  assert.ok(C.useSkill(S, 0));
  const cast = S.fx.find(f => f.kind === "cast");
  assert.deepEqual([cast.sx, cast.sy], [0, 0]);
  assert.deepEqual([cast.x, cast.y], [5 * dx, 5 * dy].map(n => n || 0));
  assert.equal(cast.target.id, actual.id);
  assert.deepEqual([cast.target.x, cast.target.y], [4 * dx - dy, 4 * dy + dx]);
  assert.ok(actual.hp < 100 && furtherHit.hp < 100);
  assert.equal(bystander.hp, 100);
  assert.equal(S.hero.kit[0].cdLeft, 8);
}

{
  const S = quiet();
  S.hero.kit = [{ key: "vex_green", kind: "dash", power: 5, cd: 8, cdLeft: 0 }];
  S.monsters = [mob(1, -1, 0)];
  assert.ok(C.useSkill(S, 0));
  assert.equal(S.fx.find(f => f.kind === "cast").target, null);
}

{
  const S = quiet();
  S.hero.dirx = 0;
  S.hero.diry = -1;
  S.hero.kit = [{ key: "sloe_green", kind: "bolt", power: 2.5, cd: 8, cdLeft: 0 }];
  const bystander = mob(1, 0.9, 0), target = mob(2, 0, -1.5);
  S.monsters = [bystander, target];
  assert.ok(C.useSkill(S, 0));
  const cast = S.fx.find(f => f.kind === "cast");
  assert.equal(S.shots[0].castSeq, cast.seq);
  assert.deepEqual([S.shots[0].vx, S.shots[0].vy], [0, -18]);
  for (let i = 0; i < 5; i++) C.step(S, {});
  assert.ok(target.hp < 100);
  assert.equal(bystander.hp, 100);
}

console.log("PASS Spire swept shots, contact, and heavy strikes");
