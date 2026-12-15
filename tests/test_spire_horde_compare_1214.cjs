// Temporary cluster-only diagnosis of the existing 30-minute horde regression.
"use strict";

if (process.env.SUITE_SIDE !== "cluster") {
  console.log("SKIP Spire horde comparison: requires the approved cluster.");
  process.exit(0);
}

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const vm = require("node:vm");
const path = require("node:path");

const root = path.resolve(process.env.EW_ROOT || process.env.SUITE_ROOT || path.join(__dirname, ".."));
const auras = require(path.join(root, "server/survivors-auras.json"));
const hero = { key: "rhukk", cls: "Tank", maxHp: 1e9, atk: 300, armor: 400, crit: 0.1, critDmg: 0.6, lifesteal: 0 };
const revisions = [
  ["baseline", "a7b917097411a25a6ac6aa82174ffca42b8be52c"],
  ["swept hits and post-move contact", "3bfb6fa9d"],
  ["cast warnings", "8d358f655"],
  ["heavy strikes", "ef82bcdcd"],
];

for (const [name, sha] of revisions) {
  const source = execFileSync("git", ["show", sha + ":server/survivors-core.js"], { cwd: root, encoding: "utf8", maxBuffer: 2 * 1024 * 1024 });
  const context = vm.createContext({});
  vm.runInContext(source, context);
  const core = context.SurvivorsCore;
  const state = core.create(hero, { seed: 9, mode: "story", stage: 1, auras });
  state.hero.hp = 1e9;
  const snapshots = [];
  let nextSample = 300;
  let maxMonsters = 0;
  for (let i = 0; i < (core.STORY_SECONDS + 5) * 30 * 3 && !state.ended && !state.bossSpawned; i++) {
    const angle = state.tick * 0.004;
    const input = { mx: Math.cos(angle), my: Math.sin(angle) };
    if (state.choice) input.pick = 0;
    core.step(state, input);
    maxMonsters = Math.max(maxMonsters, state.monsters.length);
    if (state.t >= nextSample || state.bossSpawned) {
      snapshots.push([Math.round(state.t), state.kills, state.hero.level, state.monsters.length, state.nextId]);
      nextSample += 300;
    }
  }
  assert.ok(state.bossSpawned, name + " reached the baseline test's end condition");
  console.log(JSON.stringify({ name, sha, kills: state.kills, dealt: Math.round(state.dealt), maxMonsters, snapshots }));
}