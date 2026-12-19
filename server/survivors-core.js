/* =============================================================================
 * HERO SURVIVORS - the simulation core (24 Oct 2026). One module for both sides: the server require()s it, the browser
 * gets window.SurvivorsCore. The new Tower of Trials (Phil, 24 Oct 2026: "heroes against monster
 * hordes"), design: 1. taskings/TOWER ROUND 2 - 20 IDEAS 24OCT2026/TOWER - HERO SURVIVORS - DESIGN v1.
 * -----------------------------------------------------------------------------
 *   - ONE hero, its REAL card (the frozen snapshot's maxHp / dmg / armour / crit / lifesteal), steered with a joystick.
 *   - Auras and the base shot fire on their own; directional things aim the way the hero moves (Phil: "aim your abilities the
 *     direction of movement"). The hero's OWN skills are buttons, roguelike style, bottom right beside the ULT (Phil 24 Oct:
 *     "like a rogue likes, the player can use their skills" / "On the bottom right of the screen"), each on its own cooldown.
 *   - Monster hordes from every side, growing with time and stage. Kills drop XP gems; a level-up offers 3 picks.
 *   - Loadout: up to 5 own skills (buttons) + 5 auras from the hero's CLASS pool of 10 + 5 passives. Auras have 10 levels; level 10 is
 *     the special form (its own art).
 *   - STORY: 30 minutes, then the stage boss; SURVIVE: endless.
 *   - DETERMINISTIC: a seed + the recorded inputs reproduce the run exactly, with no rendering, so the server can replay it
 *     (Phil 28 Sep: the player's run is the result; the replay only checks it).
 * Nothing here draws. The renderer reads state; the art keys (aura key, lv10 flag) say what to draw.
 * ============================================================================= */
(function (global) {
  "use strict";
  var TICK = 1 / 30;                              // the sim's fixed step (s)
  var STORY_SECONDS = 30 * 60;                    // Phil: "30 minutes to clear stage"
  var STAGES = 10;                                // Phil: "10 stages for now"
  var SLOTS = { aura: 5, passive: 5, skill: 5 };  // Phil: "5 skill / 5 possible aura skills / 5 possible passives"
  var AURA_MAX = 10, PASSIVE_MAX = 5;
  var MAX_MONSTERS = 300;                         // waves stop topping up at 300 alive (as the genre does)
  var HARD_MAX = 360;                             // phone budget: bosses + map events may go over 300, never over this
  // the VIEW, in metres, the same for every player (a bigger phone must not see more of the horde). Landscape (the game is
  // landscape); Phil 24 Oct "Zoom out more the game is too zoomed in": 22 m high -> 30 m, then "just slightly more": 34 m.
  // Spawns land just outside it.
  var VIEW = { w: 72, h: 34 };
  var CELL = 2.5;                                 // spatial-hash cell (world units ~ metres)

  function mulberry32(a) { return function () { var t = a += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function r4(v) { return Math.round(v * 1e4) / 1e4; }

  /* ---- passives (Phil: "the passive are easy because they essentially wont have art") - 5 levels each ---------------------- */
  var PASSIVES = {
    might:    { name: "Might",        per: 0.10, what: "+10% damage" },
    swift:    { name: "Swiftness",    per: 0.08, what: "+8% move speed" },
    haste:    { name: "Haste",        per: 0.07, what: "-7% cooldowns" },
    reach:    { name: "Reach",        per: 0.10, what: "+10% area" },
    magnet:   { name: "Magnet",       per: 0.25, what: "+25% pickup range" },
    keen:     { name: "Keen Eye",     per: 0.05, what: "+5% crit chance" },
    leech:    { name: "Leech",        per: 0.02, what: "+2% lifesteal" },
    plating:  { name: "Plating",      per: 0.08, what: "-8% damage taken" },
    vigor:    { name: "Vigor",        per: 0.12, what: "+12% max health" },
    growth:   { name: "Growth",       per: 0.10, what: "+10% XP" },
    plenty:   { name: "Plenty",       per: 1,    what: "+1 projectile / unit (levels 2 and 4)" },
    renewal:  { name: "Renewal",      per: 0.004, what: "+0.4% max health per second" },
  };

  /* ---- aura family ladders: what levels 1..10 give (Phil's Ember Orbit example) -------------------------------------------- */
  // n = unit count, dmg = damage multiplier on the hero's attack, spd = speed factor, size = size factor, rad = reach factor,
  // cd = seconds between activations. Level 10 sets `special` (the new-art form) and is the strongest step of each ladder.
  var LADDER = {
    orbit:   [ { n: 1, dmg: 0.40, spd: 1.0, size: 1.0, rad: 1.0 }, { n: 1, dmg: 0.50, spd: 1.2, size: 1.0, rad: 1.0 }, { n: 2, dmg: 0.50, spd: 1.2, size: 1.0, rad: 1.0 },
               { n: 2, dmg: 0.62, spd: 1.2, size: 1.3, rad: 1.0 }, { n: 3, dmg: 0.62, spd: 1.4, size: 1.3, rad: 1.0 }, { n: 3, dmg: 0.75, spd: 1.4, size: 1.3, rad: 1.25 },
               { n: 4, dmg: 0.75, spd: 1.4, size: 1.3, rad: 1.25 }, { n: 4, dmg: 0.90, spd: 1.6, size: 1.3, rad: 1.25 }, { n: 5, dmg: 0.90, spd: 1.6, size: 1.3, rad: 1.25 },
               { n: 5, dmg: 1.30, spd: 1.8, size: 1.6, rad: 1.35, special: true } ],
    pulse:   [ { cd: 4.0, dmg: 0.70, rad: 2.6, rings: 1 }, { cd: 4.0, dmg: 0.85, rad: 2.6, rings: 1 }, { cd: 3.0, dmg: 0.85, rad: 2.6, rings: 1 }, { cd: 3.0, dmg: 0.85, rad: 3.2, rings: 1 },
               { cd: 3.0, dmg: 0.85, rad: 3.2, rings: 2 }, { cd: 3.0, dmg: 1.05, rad: 3.2, rings: 2, fx: 1.4 }, { cd: 2.0, dmg: 1.05, rad: 3.2, rings: 2, fx: 1.4 },
               { cd: 2.0, dmg: 1.25, rad: 3.8, rings: 2, fx: 1.4 }, { cd: 2.0, dmg: 1.25, rad: 3.8, rings: 3, fx: 1.4 }, { cd: 1.6, dmg: 1.70, rad: 4.6, rings: 3, fx: 1.8, special: true } ],
    trail:   [ { dmg: 0.25, len: 6, life: 2.0, w: 0.8 }, { dmg: 0.32, len: 6, life: 2.0, w: 0.8 }, { dmg: 0.32, len: 9, life: 2.0, w: 0.8 }, { dmg: 0.32, len: 9, life: 3.0, w: 0.8 },
               { dmg: 0.32, len: 9, life: 3.0, w: 0.8, fx: 1 }, { dmg: 0.42, len: 9, life: 3.0, w: 1.1, fx: 1 }, { dmg: 0.42, len: 12, life: 3.0, w: 1.1, fx: 1 },
               { dmg: 0.52, len: 12, life: 3.0, w: 1.1, fx: 1.5 }, { dmg: 0.52, len: 12, life: 3.0, w: 1.1, fx: 1.5, split: true }, { dmg: 0.80, len: 16, life: 4.0, w: 1.6, fx: 2, split: true, special: true } ],
    rain:    [ { cd: 3.0, n: 1, dmg: 1.0, rad: 1.2 }, { cd: 3.0, n: 1, dmg: 1.2, rad: 1.2 }, { cd: 3.0, n: 2, dmg: 1.2, rad: 1.2 }, { cd: 3.0, n: 2, dmg: 1.2, rad: 1.6 },
               { cd: 2.0, n: 2, dmg: 1.2, rad: 1.6 }, { cd: 2.0, n: 3, dmg: 1.45, rad: 1.6 }, { cd: 2.0, n: 3, dmg: 1.45, rad: 2.0 }, { cd: 2.0, n: 4, dmg: 1.45, rad: 2.0 },
               { cd: 1.5, n: 4, dmg: 1.7, rad: 2.0 }, { cd: 1.5, n: 6, dmg: 2.4, rad: 2.8, special: true } ],
    shot:    [ { cd: 2.0, n: 1, dmg: 0.9, spd: 12, pierce: 0, size: 1.0 }, { cd: 2.0, n: 1, dmg: 1.1, spd: 12, pierce: 0, size: 1.0 }, { cd: 2.0, n: 2, dmg: 1.1, spd: 12, pierce: 0, size: 1.0 },
               { cd: 2.0, n: 2, dmg: 1.1, spd: 15, pierce: 1, size: 1.0 }, { cd: 2.0, n: 3, dmg: 1.1, spd: 15, pierce: 1, size: 1.0 }, { cd: 2.0, n: 3, dmg: 1.35, spd: 15, pierce: 1, size: 1.3 },
               { cd: 2.0, n: 4, dmg: 1.35, spd: 15, pierce: 1, size: 1.3 }, { cd: 1.5, n: 4, dmg: 1.35, spd: 15, pierce: 1, size: 1.3 }, { cd: 1.5, n: 5, dmg: 1.35, spd: 15, pierce: 3, size: 1.3 },
               { cd: 1.2, n: 7, dmg: 1.9, spd: 18, pierce: 6, size: 1.6, special: true } ],
    buddy:   [ { n: 1, cd: 1.6, dmg: 0.8, range: 6 }, { n: 1, cd: 1.6, dmg: 1.0, range: 6 }, { n: 1, cd: 1.2, dmg: 1.0, range: 6 }, { n: 2, cd: 1.2, dmg: 1.0, range: 6 },
               { n: 2, cd: 1.2, dmg: 1.2, range: 8 }, { n: 2, cd: 0.9, dmg: 1.2, range: 8 }, { n: 3, cd: 0.9, dmg: 1.2, range: 8 }, { n: 3, cd: 0.9, dmg: 1.45, range: 8 },
               { n: 3, cd: 0.9, dmg: 1.45, range: 8, fx: 1 }, { n: 4, cd: 0.7, dmg: 2.0, range: 10, fx: 1.5, special: true } ],
    zone:    [ { rad: 2.0, dmg: 0.30, tick: 0.5 }, { rad: 2.0, dmg: 0.38, tick: 0.5 }, { rad: 2.5, dmg: 0.38, tick: 0.5 }, { rad: 2.5, dmg: 0.38, tick: 0.4 },
               { rad: 3.0, dmg: 0.47, tick: 0.4 }, { rad: 3.0, dmg: 0.47, tick: 0.4, fx: 1 }, { rad: 3.5, dmg: 0.47, tick: 0.4, fx: 1 }, { rad: 3.5, dmg: 0.58, tick: 0.4, fx: 1.5 },
               { rad: 4.3, dmg: 0.58, tick: 0.4, fx: 1.5 }, { rad: 5.2, dmg: 0.85, tick: 0.3, fx: 2, special: true } ],
    trigger: [ { p: 1.0 }, { p: 1.25 }, { p: 1.25, often: 1.25 }, { p: 1.25, often: 1.25, dur: 1.3 }, { p: 1.5, often: 1.25, dur: 1.3, area: 1.3 },
               { p: 1.5, often: 1.55, dur: 1.3, area: 1.3 }, { p: 1.5, often: 1.55, dur: 1.6, area: 1.3 }, { p: 1.8, often: 1.55, dur: 1.6, area: 1.3 },
               { p: 2.1, often: 1.55, dur: 1.6, area: 1.6 }, { p: 3.0, often: 2.0, dur: 2.0, area: 2.0, special: true } ],
  };
  // what a secondary effect does when it lands (the aura table's `fx` words -> one mechanic each)
  function fxKind(word) {
    var w = String(word || "").toLowerCase();
    if (/burn|bleed|poison|shock/.test(w)) return "dot";
    if (/slow|blind|charm/.test(w)) return "slow";
    if (/stun|freeze/.test(w)) return "stun";
    if (/knock/.test(w)) return "knock";
    if (/pull/.test(w)) return "pull";
    if (/vulnerab|bonus damage|crit|execute/.test(w)) return "vuln";
    if (/heal|lifesteal/.test(w)) return "heal";
    if (/block|reflect|dodge/.test(w)) return "guard";
    if (/xp/.test(w)) return "magnet";
    if (/speed/.test(w)) return "speed";
    return "none";                                  // pierce / bounce / chain are handled by the family itself
  }

  /* ---- monsters: archetypes; the stage + clock scale them ------------------------------------------------------------------ */
  // r = body radius in metres (sized to the real monster art at the 30 m view, 24 Oct: the art reads at ~1.4-6 m tall)
  var MONSTERS = {
    swarmer: { hp: 30,  dmg: 6,  spd: 2.6, r: 0.55, xp: 1 },
    brute:   { hp: 140, dmg: 14, spd: 1.5, r: 0.85, xp: 4 },
    runner:  { hp: 22,  dmg: 5,  spd: 4.2, r: 0.45, xp: 1 },
    elite:   { hp: 900, dmg: 26, spd: 1.8, r: 1.20, xp: 25 },
    boss:    { hp: 24000, dmg: 45, spd: 1.6, r: 2.20, xp: 0 },
    wall:    { hp: 260, dmg: 12, spd: 0.9, r: 0.90, xp: 3 },     // slow and tanky: wall waves + the encircling wall event
    caster:  { hp: 26,  dmg: 4,  spd: 2.8, r: 0.50, xp: 2 },      // keeps its distance and shoots a slow bolt you can dodge
  };
  // CASTERS (Phil 24 Oct: "projectiles you can dodge if they are casters"): a caster holds ~8 m off and, every 3-4.5 s, fires one
  // slow bolt at where the hero is. Brukk uses his own two casts.
  var BRUKK = { anvilRadius: 4, anvilWind: 0.9, anvilStun: 2.5, anvilCd: 8, anvilLife: 1.4, chainWind: 0.7, chainRange: 15, chainWidth: 0.75, chainTime: 1.4, chainCd: 10 };
  var CAST = { range: 8, cd: 3.2, cdRand: 1.3, speed: 7, r: 0.35, life: 2.6, dmgMul: 1.1, maxShots: 60, windup: 0.50, bossWindup: 0.83, recovery: 0.27, fanAngle: 0.32 };
  var STRIKE = { bruteWindup: 0.33, eliteWindup: 0.50, recovery: 0.43, skarrnLunge: 0.40, halfAngle: Math.PI * 55 / 180 };
  var CONTACT_SHEETS = { ooznik: true, skulk: true, "cinder skulk": true, shellwark: true };
  /* ROSTERS: which of OUR monsters wear each role on a stage (in-game keys, as in MONSTER_TYPES). Stage 1 = Emberfall Vale, the
   * campaign's Chapter 1 cast: fodder = Ooznik / Skulk, fast = Cinder Skulk, casters = Sootwing Imp /
   * Vexmite, heavies = Grushak / Cindertusk / Skarrn, the slow wall = Shellwark, elites = Grushak (Cindertusk for the 3x "big" one), the stage boss = Brukk,
   * Master of the Black Kiln (Chapter 1's own x-10 boss). Stages without a roster yet borrow Stage 1's. The skin is cosmetic:
   * the role's numbers drive the fight. */
  var ROSTERS = {
    1: { name: "Emberfall Vale", swarmer: ["ooznik", "skulk"], runner: ["cinder skulk"], caster: ["sootwing imp", "vexmite"],
         brute: ["grushak", "cindertusk", "skarrn"], wall: ["shellwark"], elite: ["grushak"], big: ["cindertusk"], boss: ["brukk"] },
  };
  function roster(stage) { return ROSTERS[stage] || ROSTERS[1]; }

  /* ---- WAVES, the survivors-genre way (studied 24 Oct 2026 from a reference first-stage wave table; notes in the design folder:
   * "HERO SURVIVORS - WAVES STUDY.md"). One wave per minute. Each wave has:
   *   min  - the horde it keeps alive: every interval, if fewer than min are alive it tops up to min at once
   *   iv   - the interval in seconds; at or above min it adds ONE of each type in the wave per interval
   *   ty   - the monster types of that minute
   *   boss - an elite at the start of the minute ("big" = a 3x elite)
   *   ev   - a map event: swarm = a pack that sweeps straight across, wall = a ring that closes in; n repeats, p chance each
   * The count is NOT a rising line: it breathes - lulls (min 10-20) right after spikes (min 300 at 0.1 s), so a run has rhythm.
   * Waves stop topping up at 300 alive. The stage multiplies HP (stageScale) and a little of the min; time multiplies HP (clockScale).
   * Row i is minute i of a 30-minute stage; after 30:00 Story has its boss, Survive loops minutes 20-29. */
  var WAVES = [
    { min: 15,  iv: 1.0,  ty: ["swarmer"] },
    { min: 30,  iv: 1.0,  ty: ["swarmer", "runner"], boss: "elite" },
    { min: 50,  iv: 0.5,  ty: ["swarmer", "runner", "caster"], ev: { k: "swarm", n: 3, p: 1 } },
    { min: 40,  iv: 0.25, ty: ["swarmer"], boss: "elite", ev: { k: "swarm", n: 2, p: 0.1 } },
    { min: 30,  iv: 1.0,  ty: ["swarmer", "runner"], ev: { k: "swarm", n: 2, p: 0.1 } },
    { min: 10,  iv: 1.0,  ty: ["brute"], boss: "big", ev: { k: "wall", n: 1, p: 1, dur: 30 } },
    { min: 20,  iv: 0.5,  ty: ["swarmer", "brute"], ev: { k: "swarm", n: 2, p: 0.1 } },
    { min: 80,  iv: 0.5,  ty: ["runner", "caster", "brute"], boss: "elite", ev: { k: "swarm", n: 6, p: 0.8 } },
    { min: 100, iv: 1.5,  ty: ["swarmer"], boss: "elite", ev: { k: "swarm", n: 3, p: 0.8 } },
    { min: 30,  iv: 0.5,  ty: ["brute", "swarmer"], boss: "elite", ev: { k: "swarm", n: 3, p: 0.7 } },
    { min: 10,  iv: 0.5,  ty: ["brute", "brute"], boss: "big", ev: { k: "wall", n: 1, p: 1, dur: 60 } },
    { min: 300, iv: 0.1,  ty: ["swarmer"], boss: "elite", ev: { k: "swarm", n: 2, p: 0.1 } },
    { min: 20,  iv: 0.25, ty: ["caster", "swarmer", "swarmer"], boss: "elite", ev: { k: "swarm", n: 2, p: 0.1 } },
    { min: 150, iv: 0.5,  ty: ["runner", "swarmer"], ev: { k: "swarm", n: 6, p: 0.7 } },
    { min: 20,  iv: 0.1,  ty: ["brute", "runner"], boss: "elite" },
    { min: 100, iv: 0.1,  ty: ["runner", "brute", "brute"], boss: "big", ev: { k: "wall", n: 1, p: 0.8, dur: 60 } },
    { min: 100, iv: 0.1,  ty: ["caster", "brute", "brute"], boss: "elite" },
    { min: 20,  iv: 1.0,  ty: ["brute"] },
    { min: 60,  iv: 0.5,  ty: ["brute", "brute"], boss: "elite" },
    { min: 100, iv: 0.5,  ty: ["brute", "brute"] },
    { min: 100, iv: 0.1,  ty: ["brute", "brute", "runner"], boss: "big", ev: { k: "swarm", n: 6, p: 0.7 } },
    { min: 300, iv: 0.1,  ty: ["wall"], boss: "elite" },
    { min: 200, iv: 0.1,  ty: ["wall", "brute"], boss: "elite" },
    { min: 300, iv: 0.1,  ty: ["wall", "brute"], boss: "elite" },
    { min: 300, iv: 0.1,  ty: ["wall", "brute"], boss: "elite" },
    { min: 100, iv: 0.1,  ty: ["brute"], boss: "big", ev: { k: "wall", n: 6, p: 1, dur: 10 } },
    { min: 150, iv: 0.1,  ty: ["brute", "wall"] },
    { min: 300, iv: 0.1,  ty: ["brute", "brute", "brute"], boss: "elite", ev: { k: "swarm", n: 6, p: 1 } },
    { min: 300, iv: 0.1,  ty: ["runner", "runner", "caster"] },
    { min: 300, iv: 0.1,  ty: ["runner", "runner", "caster"], boss: "elite", ev: { k: "swarm", n: 20, p: 1 } },
  ];
  function waveIndex(t) { var w = Math.floor(t / 60); return w < WAVES.length ? w : 20 + (w - WAVES.length) % 10; }
  function stageScale(stage) { return Math.pow(1.6, (stage | 0) - 1); }        // each stage ~1.6x the last
  function clockScale(t) { return 1 + t / 300; }                               // +100% every 5 minutes inside a run

  /* ---- create a run ---------------------------------------------------------------------------------------------------------
   * hero: { key, cls, maxHp, atk, armor, crit, critDmg, lifesteal, speedMul } - from the real hero card snapshot
   * opts: { mode: 'story'|'survive', stage: 1..10, seed, auras: [aura table rows] } */
  function create(hero, opts) {
    opts = opts || {};
    var seed = (opts.seed >>> 0) || 1;
    var S = {
      v: 1, seed: seed, rng: mulberry32(seed), tick: 0, t: 0,
      mode: opts.mode === "survive" ? "survive" : "story", stage: clamp(opts.stage | 0 || 1, 1, STAGES),
      aurasTable: (opts.auras || []).filter(function (a) { return a && a.cls === hero.cls; }),
      hero: {
        key: hero.key, cls: hero.cls, x: 0, y: 0, dirx: 1, diry: 0, mvx: 0, mvy: 0,
        baseHp: Math.max(1, +hero.maxHp || 500), maxHp: Math.max(1, +hero.maxHp || 500), hp: Math.max(1, +hero.maxHp || 500),
        atk: Math.max(1, +hero.atk || 40), armor: Math.max(0, +hero.armor || 0), crit: clamp(+hero.crit || 0.05, 0, 1),
        critDmg: Math.max(0.5, +hero.critDmg || 0.6), lifesteal: Math.max(0, +hero.lifesteal || 0), speed: 4.0 * (+hero.speedMul || 1),
        level: 1, xp: 0, xpNext: 5, iframes: 0, ult: 0, ultMax: 100,
        auras: {}, passives: {}, skills: {},
        kit: (hero.skills || []).slice(0, SLOTS.skill).map(function (k) {
          return { key: String(k.key), name: String(k.name || k.key), kind: SKILL_KINDS[k.kind] ? k.kind : "nova",
                   cd: Math.max(1, +k.cd || 10), power: Math.max(0, +k.power || 1), dur: Math.max(0, +k.dur || 0), cdLeft: 0,
                   fk: FKS[k.fk] ? k.fk : "", fp: clamp(+k.fp || 0, 0, 5), n: clamp(k.n | 0 || 1, 1, 6), jumps: clamp(k.jumps | 0 || 4, 1, 8),
                   unit: String(k.unit || ""), attackRate: +k.attackRate || 1, critBonus: +k.critBonus || 0, hitHeal: +k.hitHeal || 0, damageRate: +k.damageRate || 1, guardRate: +k.guardRate || 1,
                   frostCounter: !!k.frostCounter, blinkCounter: !!k.blinkCounter,
                   regenPct: +k.regenPct || 0, radius: +k.radius || 0, healScale: +k.healScale || 0 };
        }),
        melee: !!hero.melee, reach: clamp(+hero.reach || 2.2, 1.6, 4.5), swing: null,
        // 29/31 Oct (Phil: "Aldrens doesnt"): a hero whose game ult is a summon (Aldren's Final Volume = an Elder Ink Horror) summons it
        ultSummon: hero.ultSummon && hero.ultSummon.unit ? { unit: String(hero.ultSummon.unit), n: Math.max(1, hero.ultSummon.n | 0 || 1), dur: Math.max(1, +hero.ultSummon.dur || 20), power: Math.max(0, +hero.ultSummon.power || 0.8) } : null,
        wardT: 0, ultImmune: +hero.ultImmune || 0, ultHeal: hero.ultHeal || null, ultLastStand: hero.ultLastStand || null, ultSupport: hero.ultSupport || null, ultChoir: hero.ultChoir || null, ultRewind: +hero.ultRewind || 0, ultHive: hero.ultHive || null,
      },
      monsters: [], nextId: 1, gems: [], shots: [], zones: [], fx: [], rollers: [], notes: [],
      bossSpawned: false, boss: null, noSpawn: false, eshots: [],
      choice: null, kills: 0, dealt: 0, taken: 0, ended: false, won: false, score: 0,
      inputs: [],                                   // the run's input log - replayed by the server
      _state: {},                                   // per-aura timers
    };
    if (opts.ups) applyUps(S, opts.ups);
    return S;
  }
  /* ---- v1533 SPIRE RUN UPGRADES (Phil 14 Dec: "buy upgrades for future spire runs") ------------------------------------------------------
   * Bought in the Spire Shop with Spire Coins, kept on the account, handed to the run with its server token (/api/spire/run/start -> ups).
   * Levels: vitality +5% max health, might +4% damage, insight +5% gem XP, swiftness +3% move speed, magnet +15% pickup range, reroll +1
   * re-roll of the level-up choices, headstart +1 starting level (with its picks), secondwind: once a run, back at 50% health instead of
   * dying. Applied once per run (a Continue keeps S.ups in the save). Upgrades never touch run time: the boss still comes at STORY_SECONDS. */
  var UP_MAX = { vitality: 5, might: 5, insight: 5, swiftness: 3, magnet: 3, reroll: 3, headstart: 2, secondwind: 1 };
  var UP_PER = { vitality: 0.05, might: 0.04, insight: 0.05, swiftness: 0.03, magnet: 0.15 };
  function upsNorm(o) { var out = {}; o = o && typeof o === "object" ? o : {};
    Object.keys(UP_MAX).forEach(function (k) { out[k] = clamp(Math.floor(+o[k] || 0), 0, UP_MAX[k]); }); return out; }
  function up(S, k) { return S.ups ? (S.ups[k] | 0) * (UP_PER[k] || 0) : 0; }
  function applyUps(S, o) {
    if (!S || S.ups) return false;                   // once per run
    var u = S.ups = upsNorm(o), h = S.hero;
    var hpMul = 1 + up(S, "vitality"), frac = h.maxHp > 0 ? h.hp / h.maxHp : 1;
    h.baseHp = h.baseHp * hpMul; h.maxHp = h.baseHp * (1 + pas(S, "vigor")); h.hp = Math.max(1, h.maxHp * frac);
    S.rerolls = u.reroll | 0; S.wind = u.secondwind | 0;
    for (var i = 0; i < (u.headstart | 0); i++) { h.level++; S.picksDue = (S.picksDue | 0) + 1; }
    if (u.headstart) h.xpNext = Math.round(5 + h.level * 4 + h.level * h.level * 0.35);
    return true;
  }

  /* ---- derived stats from passives -------------------------------------------------------------------------------------------- */
  function pas(S, k) { return (S.hero.passives[k] | 0) * PASSIVES[k].per; }
  function heroDmg(S, mul) {
    var h = S.hero, d = h.atk * mul * (1 + pas(S, "might")) * (1 + up(S, "might"));
    if (S.t + 1e-9 < h.damageBuffUntil) d *= h.damageBuffMul;
    var crit = h.crit + pas(S, "keen");
    if (S.t + 1e-9 < h.critBuffUntil) crit += h.critBuff;
    if (S.rng() < crit) d *= 1 + h.critDmg;
    return S._echo ? d * S._echo : d;
  }
  // Shadow Clone: each living clone repeats what the hero just did from its own spot, the way the hero faces, at 20% damage.
  // The hero is moved onto the clone for the call and put back; a clone's hits charge no ult.
  function echo(S, fn) {
    var st = S._state["shadow-clone"], cl = st && st.c; if (!cl || !cl.length || S._echo || !(S.hero.auras["shadow-clone"] | 0)) return;
    var h = S.hero, hx = h.x, hy = h.y, hi = h.iframes;
    for (var i = 0; i < cl.length; i++) { h.x = cl[i].x; h.y = cl[i].y; S._echo = 0.2; fn(cl[i]); cl[i].cast = 0.35; }
    S._echo = 0; h.x = hx; h.y = hy; h.iframes = hi;
  }
  var ULT_REACH = 7, NOVA_RADIUS = 4, DASH_STRIKE_RADIUS = 2.2;
  function areaMul(S) { return 1 + pas(S, "reach"); }
  function cdMul(S) { return Math.max(0.35, 1 - pas(S, "haste")); }
  function plenty(S) { var l = S.hero.passives.plenty | 0; return l >= 4 ? 2 : l >= 2 ? 1 : 0; }

  /* ---- spatial hash over monsters (rebuilt each tick) ----------------------------------------------------------------------- */
  function buildGrid(S) {
    var g = {};
    for (var i = 0; i < S.monsters.length; i++) { var m = S.monsters[i]; var k = Math.floor(m.x / CELL) + "," + Math.floor(m.y / CELL); (g[k] || (g[k] = [])).push(m); }
    S._grid = g;
  }
  function near(S, x, y, rad, fn) {
    if (!S._grid) buildGrid(S);                                                               // a skill on the very first tick
    var g = S._grid, c0 = Math.floor((x - rad) / CELL), c1 = Math.floor((x + rad) / CELL), r0 = Math.floor((y - rad) / CELL), r1 = Math.floor((y + rad) / CELL), rr = rad * rad;
    for (var cx = c0; cx <= c1; cx++) for (var cy = r0; cy <= r1; cy++) {
      var b = g[cx + "," + cy]; if (!b) continue;
      for (var i = 0; i < b.length; i++) { var m = b[i]; if (m.hp <= 0) continue; var dx = m.x - x, dy = m.y - y, rm = rad + m.r; if (dx * dx + dy * dy <= rm * rm) fn(m, dx, dy); }
    }
  }
  function nearest(S, x, y, rad) { var best = null, bd = 1e18; near(S, x, y, rad, function (m, dx, dy) { var d = dx * dx + dy * dy; if (d < bd) { bd = d; best = m; } }); return best; }

  // First touch of a swept disc and a stationary disc, as a fraction of the
  // tick. Returning -1 distinguishes a miss from overlap at the start.
  function sweepTouch(x, y, vx, vy, cx, cy, radius) {
    var dx = x - cx, dy = y - cy, c = dx * dx + dy * dy - radius * radius;
    if (c <= 0) return 0;
    var a = vx * vx + vy * vy, b = dx * vx + dy * vy;
    if (a <= 1e-12 || b >= 0) return -1;
    var hb = b * b - a * c;
    if (hb < 0) return -1;
    var t = (-b - Math.sqrt(hb)) / a;
    return t >= 0 && t <= 1 ? t : -1;
  }

  // Earlier auras can move enemies across grid cells. Bucket their current
  // positions once before the shot phase. Include the largest target radius
  // in the broadphase, then order exact first touches along the segment.
  function shotStep(S, dt) {
    if (!S.shots.length) return;
    buildGrid(S);
    var largest = 0;
    for (var i = 0; i < S.monsters.length; i++) if (S.monsters[i].hp > 0) largest = Math.max(largest, S.monsters[i].r);
    for (var s = S.shots.length - 1; s >= 0; s--) {
      var sh = S.shots[s], x0 = sh.x, y0 = sh.y, span = Math.min(dt, sh.life);
      if (span <= 0) { S.shots.splice(s, 1); continue; }
      var vx = sh.vx * span, vy = sh.vy * span, touches = [];
      var range = Math.hypot(vx, vy) * 0.5 + sh.r + largest;
      near(S, x0 + vx * 0.5, y0 + vy * 0.5, range, function (m) {
        if (sh.hit[m.id]) return;
        var t = sweepTouch(x0, y0, vx, vy, m.x, m.y, sh.r + m.r);
        if (t >= 0) touches.push({ m: m, t: t });
      });
      touches.sort(function (a, b) { return a.t - b.t || a.m.id - b.m.id; });
      sh.x = x0 + vx; sh.y = y0 + vy; sh.life -= dt;
      var spent = false;
      for (var j = 0; j < touches.length; j++) {
        var h = touches[j], m = h.m;
        // An earlier shot effect can have moved a target. Recheck the
        // overlap before using the contact fraction captured for ordering.
        var t = sweepTouch(x0, y0, vx, vy, m.x, m.y, sh.r + m.r);
        if (t < 0 || m.hp <= 0 || sh.hit[m.id]) continue;
        sh.hit[m.id] = 1;
        var contactKey = S._onSkillContact && S.hero.kit.some(function (skill) { return skill.key === sh.key; }) ? sh.key : null;
        hit(S, m, sh.dmg, sh.fk, sh.fp || 1, contactKey, x0 + vx * t, y0 + vy * t);
        if (sh.bounce > 0) {
          var nb = null, bd = 1e9;
          near(S, m.x, m.y, 5 + largest, function (o, dx, dy) {
            if (sh.hit[o.id]) return;
            var dd = dx * dx + dy * dy, lim = 5 + o.r;
            if (dd <= lim * lim && (dd < bd || (dd === bd && nb && o.id < nb.id))) { bd = dd; nb = o; }
          });
          if (nb) {
            // Bounce from the impact, not from the overshot endpoint.
            sh.x = x0 + vx * t; sh.y = y0 + vy * t;
            var bx = nb.x - sh.x, by = nb.y - sh.y, bl = Math.hypot(bx, by) || 1, sp = Math.hypot(sh.vx, sh.vy);
            sh.vx = bx / bl * sp; sh.vy = by / bl * sp; sh.bounce--;
            break;
          }
        }
        if (sh.pierce-- <= 0) { spent = true; break; }
      }
      if (spent || sh.life <= 0) S.shots.splice(s, 1);
    }
  }

  /* ---- damage and effects ---------------------------------------------------------------------------------------------------- */
  function hit(S, m, amount, kind, power, contactKey, contactX, contactY) {
    if (!m || m.hp <= 0) return;
    var beforeX = m.x, beforeY = m.y;
    if (m.vuln > 0) amount *= 1.25;
    if (m.frozenT > 0 && amount > 0) { amount *= 2; m.frozenT = 0; m.shatter = 0.3; }        // Frost Nova: a frozen monster shatters
    if (m.marked) amount *= 2;                                                                 // Death Mark: double damage
    if (m.grudge) amount *= 1 + 0.25 * m.grudge;                                               // Grudge Mark: +25% per mark
    var hpLost = Math.min(m.hp, amount);
    if (hpLost > 0 && m.sleepT > 0) m.sleepT = 0;
    m.hp -= amount; S.dealt += amount; if (!S._echo) S.hero.ult = Math.min(S.hero.ultMax, S.hero.ult + amount * 0.002);
    var h = S.hero, ls = h.lifesteal + pas(S, "leech");
    var heal = ls > 0 ? amount * ls * 0.1 : 0;
    if (!S._echo && S.t + 1e-9 < h.lifeStealUntil) heal += hpLost * h.lifeStealBuff;
    if (heal > 0) h.hp = Math.min(h.maxHp, h.hp + heal);
    power = power || 1;
    if (kind === "dot") m.dot = Math.max(m.dot || 0, amount * 0.15 * power), m.dotT = 2.0;
    else if (kind === "slow") m.slowT = Math.max(m.slowT || 0, 1.0 * power);
    else if (kind === "stun") m.stunT = Math.max(m.stunT || 0, 0.35 * power);
    else if (kind === "knock" || kind === "pull") {
      var dx = m.x - S.hero.x, dy = m.y - S.hero.y, d = Math.sqrt(dx * dx + dy * dy) || 1, s = (kind === "knock" ? 0.9 : -0.6) * power;
      m.x += dx / d * s; m.y += dy / d * s;
    } else if (kind === "vuln") m.vuln = Math.max(m.vuln || 0, 2.0 * power);
    if (m.marked && m.hp > 0 && m.type !== "boss" && m.hp < m.maxHp * (m.exec || 0.2)) { m.hp = 0; m.executed = 1; }   // ...and executed under the line
    if (contactKey && S._onSkillContact) {
      S._onSkillContact(contactKey, contactX == null ? beforeX : contactX, contactY == null ? beforeY : contactY,
        m.r, amount, m.id, m.x - beforeX, m.y - beforeY, beforeX, beforeY);
    }
    if (m.hp <= 0) kill(S, m);
  }
  function kill(S, m) {
    S.kills++; (S._kills || (S._kills = [])).push([m.x, m.y, m.grudge || 0, m.plague > 0 ? 1 : 0]);
    if (m.type === "boss") { S.won = true; S.ended = true; }
    if (m.type === "elite") S.gems.push({ x: m.x, y: m.y, v: 0, heal: 0.25 });   // an elite drops a heal orb (25% max HP), as genre floor food
    if (MONSTERS[m.type].xp) {
      if (S.gems.length < 400) S.gems.push({ x: m.x, y: m.y, v: MONSTERS[m.type].xp });
      else { var gk = S.gems[S.tick % 400]; if (!gk.heal) gk.v += MONSTERS[m.type].xp; }                 // phone budget: past 400 gems, XP folds into an old one
    }
    var trig = S.hero._onKill; if (trig) trig(m);
  }

  /* ===== SPELLS v3: one behaviour per spell (Phil 24 Oct: "All of them should be different in nature" / "Not repeating").
   * Design table: taskings/.../HERO SURVIVORS - 60 SPELLS v3 - EACH UNIQUE.md. A spell with an entry here runs
   * ITS function; the rest still use the v2 shared family until their turn. lin(lv, a, b) = a at level 1 .. b at level 9;
   * level 10 is each spell's final form. Everything is deterministic (S.rng only), so the server replay matches.          */
  function lin(lv, a, b) { return a + (b - a) * (Math.min(lv, 9) - 1) / 8; }
  function segDist(px, py, x, y, ang, len) { var ux = Math.cos(ang), uy = Math.sin(ang), t = clamp((px - x) * ux + (py - y) * uy, 0, len), qx = x + ux * t - px, qy = y + uy * t - py; return Math.sqrt(qx * qx + qy * qy); }
  // the shield bubble (Blessed Shield) soaks damage before HP
  function absorb(S, a) { var h = S.hero;
    if (S.t + 1e-9 < h.supportShieldUntil && h.supportShield > 0) { var shielded = Math.min(h.supportShield, a); h.supportShield -= shielded; a -= shielded; }
    if (h.bubble > 0) { var t = Math.min(h.bubble, a); h.bubble -= t; a -= t; if (h.bubble <= 0) { h.bubble = 0; h.bubblePopped = true; } } return a; }
  function crack(S, key, x, y, ang, len, w, dmg, life, fk) { S.zones.push({ kind: "crack", key: key, x: x, y: y, ang: ang, len: len, w: w, t: 0, life: life, grow: 0.25, dmg: dmg, fk: fk, hit: {}, tick: 0 }); }
  var SPELL = {
    // 2. ripples of spikes roll OUTWARD; L10 the hedge stays up round you and roots what touches it
    "spike-ring": function (S, st, lv, dt, h, am) {
      if (lv >= 10) { st.hedge = 4.5 * am; st.t -= dt; if (st.t > 0) return; st.t = 0.4;
        near(S, h.x, h.y, st.hedge + 0.9, function (m, dx, dy) { if (Math.abs(Math.sqrt(dx * dx + dy * dy) - st.hedge) <= m.r + 0.6) { m.stunT = Math.max(m.stunT || 0, 0.7); hit(S, m, heroDmg(S, 0.9), "none"); } }); return; }
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 4, 2) * cdMul(S);
      var waves = lv >= 9 ? 3 : lv >= 5 ? 2 : 1, R = lin(lv, 4, 7) * am;
      for (var k = 0; k < waves; k++) S.zones.push({ kind: "ripple", key: "spike-ring", x: h.x, y: h.y, r0: 0.6, r1: R, t: 0, life: 0.55, delay: k * 0.35, n: Math.round(lin(lv, 10, 22)), dmg: heroDmg(S, lin(lv, 0.8, 1.6)), fk: "stun", fp: 1.5, hit: {} });
    },
    // 3. (v2, Phil 24 Oct: "iron bulwark is bad") a SHIELD BASH: the plates form a wall in front of you and CHARGE out, bulldozing
    // the horde ahead and blocking bolts, then swing back; L10 CITADEL: four walls slam out every way and hold as a square fort
    "iron-bulwark": function (S, st, lv, dt, h, am) {
      var big = lv >= 10;
      if (!st.b) { st.t -= dt; st.walls = null; if (st.t > 0) return;
        st.t = (big ? 7 : lin(lv, 4.5, 2.5)) * cdMul(S);
        var a0 = Math.atan2(h.diry, h.dirx), dirs = big ? [a0, a0 + Math.PI / 2, a0 + Math.PI, a0 - Math.PI / 2] : [a0];
        st.b = { dirs: dirs, d: 1.2, ph: 0, reach: (big ? 5 : lin(lv, 5, 7.5)) * am, hold: big ? 4 : 0.15, n: big ? 6 : (lv >= 7 ? 4 : lv >= 5 ? 3 : lv >= 3 ? 2 : 1), hit: {} }; }
      var b = st.b, sp = 16 * dt;
      if (b.ph === 0) { b.d = Math.min(b.reach, b.d + sp); if (b.d >= b.reach) b.ph = 1; }          // charge out
      else if (b.ph === 1) { b.hold -= dt; if (b.hold <= 0) b.ph = 2; }                              // hold (the fort)
      else { b.d -= sp * 0.8; if (b.d <= 1.2) { st.b = null; st.walls = null; return; } }           // swing back
      var half = (big ? b.d : (b.n * 1.25 * am) / 2), push = b.ph === 0;
      st.walls = b.dirs.map(function (a) { return { x: h.x + Math.cos(a) * b.d, y: h.y + Math.sin(a) * b.d, a: a, half: half }; });
      st.walls.forEach(function (w) { var ux = Math.cos(w.a), uy = Math.sin(w.a), px = -uy, py = ux;
        for (var e = S.eshots.length - 1; e >= 0; e--) { var es = S.eshots[e], ex = es.x - w.x, ey = es.y - w.y; if (Math.abs(ex * ux + ey * uy) < 0.7 && Math.abs(ex * px + ey * py) <= w.half) S.eshots.splice(e, 1); }
        near(S, w.x, w.y, w.half + 1.2, function (m, ex, ey) { var along = ex * ux + ey * uy, side = ex * px + ey * py;
          if (Math.abs(side) > w.half + m.r || along < -0.6 - m.r || along > 0.9 + m.r) return;
          if (!b.hit[m.id]) { b.hit[m.id] = 1; hit(S, m, heroDmg(S, big ? 2.2 : lin(lv, 1.2, 2.2)), "stun", big ? 1.5 : 0.8); }
          if (m.type === "boss") return;
          var to = 0.9 + m.r; if (push || along < to) { m.x += ux * (to - along); m.y += uy * (to - along); } });   // carried in front of the wall
      });
    },
    // 4. every few steps a crack shoots FORWARD and forks; L10 one fissure across the screen
    "quake-step": function (S, st, lv, dt, h, am) {
      if (h.mvx || h.mvy) st.walk = (st.walk || 0) + h.speed * dt;
      if ((st.walk || 0) < (lv >= 10 ? 6 : lin(lv, 3.0, 1.8))) return; st.walk = 0;
      var a0 = Math.atan2(h.diry, h.dirx), d = heroDmg(S, lin(lv, 0.9, 1.8));
      if (lv >= 10) { crack(S, "quake-step", h.x, h.y, a0, VIEW.w / 2 * am, 1.6, heroDmg(S, 2.5), 3.3, "slow"); return; }
      var len = lin(lv, 4, 8) * am, forks = lv >= 7 ? 2 : lv >= 3 ? 1 : 0; crack(S, "quake-step", h.x, h.y, a0, len, 0.7, d, 0.8, "slow");
      for (var f = 1; f <= forks; f++) crack(S, "quake-step", h.x + Math.cos(a0) * len * 0.5, h.y + Math.sin(a0) * len * 0.5, a0 + (f % 2 ? 0.5 : -0.5), len * 0.55, 0.6, d, 0.8, "slow");
    },
    // 5. a monster that hits you gets LASHED by a vine (and, higher, its neighbours); L10 a thicket grows out in 8 directions
    "thorn-hide": function (S, st, lv, dt, h, am) {
      var extra = Math.floor(lin(lv, 0, 3)), reach = lin(lv, 3, 6) * am;
      function lash(m) { hit(S, m, heroDmg(S, lin(lv, 1.2, 2.6)), "dot", 1.5); S.fx.push({ kind: "lash", key: "thorn-hide", x: h.x, y: h.y, tx: m.x, ty: m.y, t: 0, life: 0.3 }); }
      (S._hurtPrev || []).forEach(function (m) { if (m.hp <= 0) return; lash(m); var c = 0; if (extra) near(S, h.x, h.y, reach, function (o) { if (o !== m && c < extra) { c++; lash(o); } }); });
      if (lv >= 10) { st.t -= dt; if (st.t <= 0) { st.t = 3; for (var i = 0; i < 8; i++) crack(S, "thorn-hide", h.x, h.y, i * Math.PI / 4 + S.t * 0.7, 6 * am, 0.8, heroDmg(S, 2), 1.2, "dot"); } }
    },
    // 6. the roar SUCKS monsters in, then stuns them in a heap; L10 the whole screen
    "taunting-roar": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 7, 4) * cdMul(S);
      var R = lv >= 10 ? VIEW.w / 2 : lin(lv, 6, 9) * am, stun = lin(lv, 1.0, 2.0), d = heroDmg(S, lin(lv, 0.6, 1.2));
      near(S, h.x, h.y, R, function (m) { if (m.type === "boss") return; m.pullT = 0.45; m.pullStun = stun; m.pullDmg = d; });
      S.zones.push({ kind: "roar", key: "taunting-roar", x: h.x, y: h.y, r0: R, r1: 0.5, t: 0, life: 0.45, delay: 0, hit: {} });
    },
    // 7. a boulder ROLLS forward, GROWING as it goes, then crumbles; L10 a mountain rolls the screen
    "boulder-roll": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 4, 2.5) * cdMul(S);
      var big = lv >= 10, n = !big && lv >= 7 ? 2 : 1, a0 = Math.atan2(h.diry, h.dirx);
      for (var i = 0; i < n; i++) { var a = a0 + (n > 1 ? (i ? 0.35 : -0.35) : 0), sp = big ? 7 : 6;
        S.rollers.push({ key: "boulder-roll", x: h.x, y: h.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: (big ? 3 : lin(lv, 0.6, 1.0)) * am, grow: big ? 0 : lin(lv, 0.25, 0.45) * am,
                         rmax: (big ? 3 : lin(lv, 1.6, 2.6)) * am, life: big ? 6 : lin(lv, 3, 5), dmg: heroDmg(S, big ? 6 : lin(lv, 1.2, 2.4)), hit: {}, big: big ? 1 : 0 }); }
    },
    // 8. lava wells up where you STAND STILL and widens the longer you hold; walk off and it cools
    "molten-ground": function (S, st, lv, dt, h, am) {
      // L10 MAGMA SEA (v2, Phil 24 Oct: "magma sea pretty much needs a rework"): standing still, a LAVA TIDE rolls out from you every
      // 2 s to ~9 m, burning and slowing what it crosses, and leaves burning pools scattered behind it (3 s). Moving starts no new
      // tide; the ones rolling finish.
      if (lv >= 10) {
        st.tides = st.tides || []; st.pools = st.pools || [];
        if (!(h.mvx || h.mvy)) { st.tt = (st.tt || 0) - dt; if (st.tt <= 0) { st.tt = 2; st.tides.push({ x: h.x, y: h.y, r: 0.8, R: 9 * am, hit: {}, drop: 0 }); } }
        for (var ti = st.tides.length - 1; ti >= 0; ti--) { var td = st.tides[ti]; td.r += dt * 7; td.drop -= dt;
          if (td.r >= td.R) { st.tides.splice(ti, 1); continue; }
          near(S, td.x, td.y, td.r + 0.9, function (m, dx, dy) { if (!td.hit[m.id] && Math.abs(Math.sqrt(dx * dx + dy * dy) - td.r) <= 0.9 + m.r) { td.hit[m.id] = 1; hit(S, m, heroDmg(S, 1.6), "dot", 1.5); m.slowT = Math.max(m.slowT || 0, 1.5); } });
          if (td.drop <= 0 && st.pools.length < 24) { td.drop = 0.18; var pa = S.rng() * Math.PI * 2; st.pools.push({ x: td.x + Math.cos(pa) * td.r, y: td.y + Math.sin(pa) * td.r, life: 3, a: pa }); } }
        st.k = (st.k || 0) - dt; var tk = st.k <= 0; if (tk) st.k = 0.5;
        for (var pi = st.pools.length - 1; pi >= 0; pi--) { var pl = st.pools[pi]; pl.life -= dt; if (pl.life <= 0) { st.pools.splice(pi, 1); continue; }
          if (tk) near(S, pl.x, pl.y, 1.3 * am, function (m) { hit(S, m, heroDmg(S, 0.5), "slow", 1); }); }
        st.pool = null; return;
      }
      var still = !(h.mvx || h.mvy), max = (lv >= 10 ? 9 : lin(lv, 2.5, 4.5)) * am, p = st.pool;
      if (still) { if (!p || p.cool) p = st.pool = { x: h.x, y: h.y, r: 0.6, cool: false, heat: 1 }; p.r = Math.min(max, p.r + dt * lin(lv, 0.8, 1.6) * (lv >= 10 ? 2 : 1)); p.heat = 1; }
      else if (p && !p.cool) { var dx = h.x - p.x, dy = h.y - p.y; if (dx * dx + dy * dy > (p.r * 0.5 + 0.5) * (p.r * 0.5 + 0.5)) p.cool = true; }
      if (p && p.cool) { p.heat -= dt / 1.5; if (p.heat <= 0) { st.pool = null; return; } }
      if (!p) return; st.t -= dt; if (st.t > 0) return; st.t = 0.5;
      near(S, p.x, p.y, p.r, function (m) { hit(S, m, heroDmg(S, lin(lv, 0.5, 1.0) * p.heat), "slow", 1.5); });
    },
    // 9. a dome DROPS where you are and stays: monsters inside crawl, you take less inside; L10 a golden sphere that travels with you
    "bastion-dome": function (S, st, lv, dt, h, am) {
      h.domeDR = 0;
      if (lv >= 10) st.dome = { x: h.x, y: h.y, r: 3.5 * am, life: 1, max: 1, follow: 1 };
      else { st.t -= dt; if (st.t <= 0) { st.t = lin(lv, 12, 7) * cdMul(S); var L = lin(lv, 5, 8); st.dome = { x: h.x, y: h.y, r: lin(lv, 3, 4.5) * am, life: L, max: L }; }
        if (st.dome) { st.dome.life -= dt; if (st.dome.life <= 0) st.dome = null; } }
      var dm = st.dome; if (!dm) return;
      near(S, dm.x, dm.y, dm.r, function (m) { m.slowT = Math.max(m.slowT || 0, 0.3); });
      var dx = h.x - dm.x, dy = h.y - dm.y; if (dx * dx + dy * dy <= dm.r * dm.r) h.domeDR = lv >= 10 ? 0.5 : lin(lv, 0.4, 0.6);
      if (lv >= 10) for (var e = S.eshots.length - 1; e >= 0; e--) { var es = S.eshots[e], ex = es.x - dm.x, ey = es.y - dm.y; if (ex * ex + ey * ey <= dm.r * dm.r) S.eshots.splice(e, 1); }
    },
    // 10. rocks fall on the THICKEST crowd on screen; L10 one colossal rock
    "avalanche-fall": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = (lv >= 10 ? 5 : lin(lv, 3, 2)) * cdMul(S);
      var best = null, bc = 0;
      for (var k in S._grid) { var b = S._grid[k]; if (b.length > bc && Math.abs(b[0].x - h.x) < VIEW.w / 2 && Math.abs(b[0].y - h.y) < VIEW.h / 2) { bc = b.length; best = b[0]; } }
      var tx = best ? best.x : h.x + h.dirx * 6, ty = best ? best.y : h.y + h.diry * 6;
      if (lv >= 10) { S.zones.push({ kind: "drop", key: "avalanche-fall", x: tx, y: ty, r1: 5 * am, t: 0, life: 0.3, delay: 0.9, dmg: heroDmg(S, 8), fk: "stun", fp: 3, hit: {}, big: 1 }); return; }
      for (var j = 0, n = Math.round(lin(lv, 1, 4)); j < n; j++) S.zones.push({ kind: "drop", key: "avalanche-fall", x: tx + (S.rng() - 0.5) * 3, y: ty + (S.rng() - 0.5) * 3, r1: lin(lv, 1.4, 2.2) * am, t: 0, life: 0.15, delay: 0.6 + j * 0.1, dmg: heroDmg(S, lin(lv, 1.4, 2.6)), fk: "stun", fp: 1.5, hit: {} });
    },
    // ===== SUPPORT =====
    // 31. a halo over your head heals you; its light slowly PURIFIES monsters standing in it; L10 the light fills the screen
    "halo-of-light": function (S, st, lv, dt, h, am) {
      st.r = (lv >= 10 ? VIEW.h / 2 : lin(lv, 3, 5.5)) * am; st.t -= dt; if (st.t > 0) return; st.t = 0.5;
      h.hp = Math.min(h.maxHp, h.hp + h.maxHp * lin(lv, 0.002, 0.004) * (lv >= 10 ? 1.5 : 1));
      near(S, h.x, h.y, st.r, function (m) { hit(S, m, heroDmg(S, lin(lv, 0.25, 0.5) * (lv >= 10 ? 1.4 : 1)), "none"); });
    },
    // 32. notes float out on a WAVY line; a monster hit is CHARMED and fights the horde; L10 notes spiral out every way
    "song-notes": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 2.4, 1.4) * cdMul(S);
      var n = lv >= 10 ? 8 : Math.round(lin(lv, 1, 3)), a0 = Math.atan2(h.diry, h.dirx);
      for (var i = 0; i < n; i++) { var a = lv >= 10 ? a0 + i * Math.PI / 4 : a0 + (i - (n - 1) / 2) * 0.25;
        S.notes.push({ key: "song-notes", x0: h.x, y0: h.y, ang: a, t: 0, sp: 7, amp: 1.1 * am, fq: 6, life: 1.8, spiral: lv >= 10 ? 1 : 0, hit: {}, dmg: heroDmg(S, lin(lv, 0.6, 1.1)), charm: lin(lv, 2, 4) }); }
    },
    // 33. a holy circle is laid WHERE YOU STAND and stays; monsters in it crawl; L10 it follows you
    "sanctuary": function (S, st, lv, dt, h, am) {
      if (lv >= 10) st.c = { x: h.x, y: h.y, r: 5 * am, life: 1, max: 1, follow: 1 };
      else { st.t -= dt; if (st.t <= 0) { st.t = lin(lv, 10, 6) * cdMul(S); var L = lin(lv, 6, 10); st.c = { x: h.x, y: h.y, r: lin(lv, 3, 5) * am, life: L, max: L }; }
        if (st.c) { st.c.life -= dt; if (st.c.life <= 0) st.c = null; } }
      var c = st.c; if (!c) return; st.k = (st.k || 0) - dt; var tick = st.k <= 0; if (tick) st.k = 0.5;
      near(S, c.x, c.y, c.r, function (m) { m.slowT = Math.max(m.slowT || 0, 0.4); m.crawl = 1; if (tick) hit(S, m, heroDmg(S, lin(lv, 0.15, 0.35)), "none"); });
    },
    // 34. a beam SWEEPS ROUND you like a lighthouse and blinds; L10 six coloured beams
    "prism-beam": function (S, st, lv, dt, h, am) {
      st.a = (st.a || 0) + dt * lin(lv, 1.6, 2.6); st.len = (lv >= 10 ? 12 : lin(lv, 6, 10)) * am; st.n = lv >= 10 ? 6 : lv >= 6 ? 2 : 1;
      st.t -= dt; if (st.t > 0) return; st.t = 0.2;
      for (var i = 0; i < st.n; i++) { var a = st.a + i * Math.PI * 2 / st.n;
        near(S, h.x + Math.cos(a) * st.len / 2, h.y + Math.sin(a) * st.len / 2, st.len / 2 + 0.6, function (m) { if (segDist(m.x, m.y, h.x, h.y, a, st.len) <= 0.55 + m.r) { hit(S, m, heroDmg(S, lin(lv, 0.3, 0.6)), "none"); m.blindT = Math.max(m.blindT || 0, lin(lv, 0.8, 1.6)); } }); }
    },
    // 35. a bubble soaks damage, then POPS in a burst and regrows; L10 the pop flares angel wings: untouchable + a feather burst
    "blessed-shield": function (S, st, lv, dt, h, am) {
      var cap = h.maxHp * lin(lv, 0.1, 0.25) * (lv >= 10 ? 1.3 : 1);
      if (h.bubblePopped) { h.bubblePopped = false; st.t = lin(lv, 9, 5) * cdMul(S);
        S.zones.push({ kind: "ripple", key: "blessed-shield", x: h.x, y: h.y, r0: 0.5, r1: lin(lv, 3, 5) * am * (lv >= 10 ? 1.5 : 1), t: 0, life: 0.4, delay: 0, n: 12, dmg: heroDmg(S, lin(lv, 1.0, 2.0)), fk: "knock", fp: 1.5, hit: {} });
        if (lv >= 10) { h.iframes = Math.max(h.iframes, 3); h.wings = 3; } }
      if (h.wings > 0) h.wings -= dt;
      if (!(h.bubble > 0)) { st.t -= dt; if (st.t <= 0) h.bubble = cap; }
      h.bubbleMax = cap;
    },
    // 36. a lantern floats out to GATHER XP GEMS, lighting monsters as it passes; L10 every 10 s it calls in every gem on screen
    "spirit-lantern": function (S, st, lv, dt, h, am) {
      if (st.lx == null) { st.lx = h.x; st.ly = h.y; }
      var R = lin(lv, 6, 12) * am, tgt = null, bd = R * R;
      for (var i = 0; i < S.gems.length; i++) { var gm = S.gems[i], gx = gm.x - h.x, gy = gm.y - h.y, gd = gx * gx + gy * gy; if (gd < bd) { bd = gd; tgt = gm; } }
      var tx = tgt ? tgt.x : h.x + 1.5, ty = tgt ? tgt.y : h.y - 1.5, dx = tx - st.lx, dy = ty - st.ly, d = Math.sqrt(dx * dx + dy * dy) || 1, sp = lin(lv, 8, 12) * dt;
      st.lx += dx / d * Math.min(d, sp); st.ly += dy / d * Math.min(d, sp);
      S.gems.forEach(function (gm) { var ex = gm.x - st.lx, ey = gm.y - st.ly; if (ex * ex + ey * ey < 1.2) { gm.x = h.x; gm.y = h.y; } });   // carried home
      st.k = (st.k || 0) - dt; if (st.k <= 0) { st.k = 0.4; near(S, st.lx, st.ly, 1.4 * am, function (m) { hit(S, m, heroDmg(S, lin(lv, 0.3, 0.6)), "none"); }); }
      if (lv >= 10) { st.t -= dt; if (st.t <= 0) { st.t = 10; st.call = 1.2; S.gems.forEach(function (gm) { if (Math.abs(gm.x - h.x) < VIEW.w / 2 && Math.abs(gm.y - h.y) < VIEW.h / 2) { gm.x = h.x; gm.y = h.y; } }); } if (st.call > 0) st.call -= dt; }
    },
    // 37. flowers bloom where you walk; walk back OVER one and it bursts in healing pollen; L10 they burst on their own
    "bloom-path": function (S, st, lv, dt, h, am) {
      st.fl = st.fl || []; var max = Math.round(lin(lv, 12, 30));
      if (h.mvx || h.mvy) { st.walk = (st.walk || 0) + h.speed * dt; if (st.walk >= 1.5) { st.walk = 0; st.fl.push({ x: h.x, y: h.y, age: 0 }); if (st.fl.length > max) st.fl.shift(); } }
      var R = lin(lv, 2.2, 3.2) * am;
      for (var i = st.fl.length - 1; i >= 0; i--) { var f = st.fl[i]; f.age += dt; var dx = h.x - f.x, dy = h.y - f.y;
        if ((f.age > 2 && dx * dx + dy * dy < 1.0) || (lv >= 10 && f.age > 3)) {
          h.hp = Math.min(h.maxHp, h.hp + h.maxHp * lin(lv, 0.01, 0.02));
          near(S, f.x, f.y, R, function (m) { hit(S, m, heroDmg(S, lin(lv, 1.0, 2.0)), "none"); });
          S.fx.push({ kind: "pollen", key: "bloom-path", x: f.x, y: f.y, r: R, t: 0, life: 0.6 }); st.fl.splice(i, 1); } }
    },
    // 38. a chime RINGS: thin echo rings roll out one after another, the last one stuns; L10 a giant bell drops from the sky
    "chime-pulse": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 4, 2.5) * cdMul(S);
      if (lv >= 10) { S.zones.push({ kind: "drop", key: "chime-pulse", x: h.x, y: h.y, r1: 8 * am, t: 0, life: 0.3, delay: 0.8, dmg: heroDmg(S, 3), fk: "stun", fp: 5, hit: {}, big: 1 }); return; }
      var k = Math.round(lin(lv, 2, 5)), R = lin(lv, 4, 6) * am;
      for (var i = 0; i < k; i++) S.zones.push({ kind: "ripple", key: "chime-pulse", x: h.x, y: h.y, r0: 0.5, r1: R, t: 0, life: 0.5, delay: i * 0.22, n: 0, dmg: heroDmg(S, lin(lv, 0.4, 0.7)), fk: i === k - 1 ? "stun" : "none", fp: 3, hit: {} });
    },
    // 39. spirits STAND GUARD round you, their square turning slowly so they sweep the horde (v2, Phil 25 Oct: "guardian spirits do nothing"):
    // they block what comes (and bolts), strike and shove it back; L10 a ring of 8 ancestors
    "guardian-spirits": function (S, st, lv, dt, h, am) {
      var n = lv >= 10 ? 8 : lv >= 7 ? 4 : lv >= 4 ? 3 : 2, R = (lv >= 10 ? 3.2 : 2.6) * am; st.sp = []; st.rot = (st.rot || 0) + dt * 0.9;
      for (var i = 0; i < n; i++) { var a = st.rot + i / n * Math.PI * 2; st.sp.push([h.x + Math.cos(a) * R, h.y + Math.sin(a) * R]); }
      st.k = (st.k || 0) - dt; var tick = st.k <= 0; if (tick) st.k = 0.3;
      st.sp.forEach(function (p) {
        for (var e = S.eshots.length - 1; e >= 0; e--) { var es = S.eshots[e], ex = es.x - p[0], ey = es.y - p[1]; if (ex * ex + ey * ey < 1.0) S.eshots.splice(e, 1); }
        if (tick) near(S, p[0], p[1], 1.4 * am, function (m) { hit(S, m, heroDmg(S, lin(lv, 1.0, 1.9)), "none"); var dx = m.x - h.x, dy = m.y - h.y, d = Math.sqrt(dx * dx + dy * dy) || 1; m.x += dx / d * lin(lv, 1.6, 2.6); m.y += dy / d * lin(lv, 1.6, 2.6); }); });
    },
    // 40. (v2, Phil 24 Oct: "sunburst is lame") the star BURSTS OUT as a ring of sun rays flying outward, burning and blinding each
    // monster they pass; L10 DAWNBREAK: a sun hangs over you, firing a turning wheel of 12 rays every 0.8 s and scorching what is near
    "sunburst": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; st.t -= dt;
      var big = lv >= 10, n = big ? 12 : Math.round(lin(lv, 8, 16)), range = (big ? 14 : lin(lv, 7, 11)) * am;
      if (st.t <= 0) { st.t = big ? 0.8 : lin(lv, 6, 3.5) * cdMul(S); st.flash = big ? 0.12 : 0.25; st.wheel = (st.wheel || 0) + (big ? 0.26 : 0.4);
        for (var i = 0; i < n; i++) st.o.push({ a: st.wheel + i * Math.PI * 2 / n, d: 0.6, R: range, hit: {} }); }
      for (var k = st.o.length - 1; k >= 0; k--) { var r = st.o[k]; r.d += dt * 15; if (r.d >= r.R) { st.o.splice(k, 1); continue; }
        r.x = h.x + Math.cos(r.a) * r.d; r.y = h.y + Math.sin(r.a) * r.d;
        near(S, r.x, r.y, 0.8 * am, function (m) { if (r.hit[m.id]) return; r.hit[m.id] = 1; hit(S, m, heroDmg(S, big ? 1.3 : lin(lv, 0.8, 1.4)), "dot", 1); m.blindT = Math.max(m.blindT || 0, lin(lv, 1.0, 2.5)); }); }
      if (big) { st.sun = 1; st.k = (st.k || 0) - dt; if (st.k <= 0) { st.k = 0.5; near(S, h.x, h.y, 3 * am, function (m) { hit(S, m, heroDmg(S, 0.8), "dot", 1); }); } }
    },
    // ===== MAGE =====
    // 21. orbs SPIRAL OUTWARD from you; L10 the orrery: big orbs orbit you and small ones orbit them
    "arcane-orbs": function (S, st, lv, dt, h, am) {
      st.o = st.o || [];
      if (lv >= 10) { st.a = (st.a || 0) + dt * 1.2; st.o = []; for (var i = 0; i < 3; i++) { var a = st.a + i * Math.PI * 2 / 3, bx = h.x + Math.cos(a) * 3.6 * am, by = h.y + Math.sin(a) * 3.6 * am; st.o.push({ x: bx, y: by, big: 1 });
          for (var j = 0; j < 3; j++) { var b = -st.a * 3 + j * Math.PI * 2 / 3; st.o.push({ x: bx + Math.cos(b) * 1.3, y: by + Math.sin(b) * 1.3 }); } }
        st.k = (st.k || 0) - dt; if (st.k <= 0) { st.k = 0.3; st.o.forEach(function (o) { near(S, o.x, o.y, o.big ? 1.0 : 0.6, function (m) { hit(S, m, heroDmg(S, o.big ? 1.2 : 0.6), "none"); }); }); } return; }
      st.t -= dt; if (st.t <= 0) { st.t = lin(lv, 2.5, 1.4) * cdMul(S); for (var n = Math.round(lin(lv, 1, 4)), q = 0; q < n; q++) st.o.push({ a: Math.atan2(h.diry, h.dirx) + q * Math.PI * 2 / n, r: 0.5, hit: {} }); }
      for (var k = st.o.length - 1; k >= 0; k--) { var o = st.o[k]; o.r += dt * 3.2; o.a += dt * lin(lv, 2.2, 3.2); o.x = h.x + Math.cos(o.a) * o.r; o.y = h.y + Math.sin(o.a) * o.r;
        if (o.r > lin(lv, 7, 11) * am) { st.o.splice(k, 1); continue; }
        near(S, o.x, o.y, 0.6 * am, function (m) { if (!o.hit[m.id]) { o.hit[m.id] = 1; hit(S, m, heroDmg(S, lin(lv, 0.9, 1.6)), "none"); } }); }
    },
    // 22. a ring of fire FOLLOWS a second behind you: its EDGE burns, its middle is safe; L10 a crown that flares out in pulses
    "fire-halo": function (S, st, lv, dt, h, am) {
      if (st.cx == null) { st.cx = h.x; st.cy = h.y; } var f = Math.min(1, dt * lin(lv, 1.0, 1.8)); st.cx += (h.x - st.cx) * f; st.cy += (h.y - st.cy) * f;
      st.r = (lv >= 10 ? 3 + 3 * (0.5 + 0.5 * Math.sin(S.t * Math.PI)) : lin(lv, 2.5, 4)) * am;
      st.k = (st.k || 0) - dt; if (st.k > 0) return; st.k = 0.4;
      near(S, st.cx, st.cy, st.r + 0.8, function (m, dx, dy) { if (Math.abs(Math.sqrt(dx * dx + dy * dy) - st.r) <= 0.7 + m.r) hit(S, m, heroDmg(S, lin(lv, 0.6, 1.1) * (lv >= 10 ? 1.5 : 1)), "dot", 1); });
    },
    // 23. FREEZES monsters solid; a frozen monster SHATTERS for double when hit; L10 a blizzard follows you
    "frost-nova": function (S, st, lv, dt, h, am) {
      if (lv >= 10) { st.k = (st.k || 0) - dt; if (st.k <= 0) { st.k = 0.5; near(S, h.x, h.y, 5 * am, function (m) { hit(S, m, heroDmg(S, 0.8), "none"); if (m.type !== "boss") m.frozenT = Math.max(m.frozenT || 0, 1.2); }); } return; }   // hit (shatters), THEN refreeze
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 5, 3) * cdMul(S); st.burst = 0.4;
      near(S, h.x, h.y, lin(lv, 3.5, 5.5) * am, function (m) { hit(S, m, heroDmg(S, 0.5), "none"); if (m.type !== "boss") m.frozenT = Math.max(m.frozenT || 0, lin(lv, 1.5, 3)); });   // hit, THEN freeze
    },
    // 24. a bolt JUMPS monster to monster; L10 three chains from a crown over your head every second
    "chain-lightning": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = (lv >= 10 ? 1 : lin(lv, 2.4, 1.3)) * cdMul(S); st.paths = [];
      for (var c = 0; c < (lv >= 10 ? 3 : 1); c++) { var from = { x: h.x, y: h.y - (lv >= 10 ? 2 : 0) }, seen = {}, path = [[from.x, from.y]], jumps = lv >= 10 ? 8 : Math.round(lin(lv, 3, 8)), rad = 8 * am;
        for (var j = 0; j < jumps; j++) { var best = null, bd = rad * rad; near(S, from.x, from.y, rad, function (m, dx, dy) { var d = dx * dx + dy * dy; if (!seen[m.id] && d < bd && !(st.paths.some(function (p) { return p.ids && p.ids[m.id]; }))) { bd = d; best = m; } });
          if (!best) break; seen[best.id] = 1; hit(S, best, heroDmg(S, lin(lv, 1.0, 1.6)), "stun", 0.6); path.push([best.x, best.y]); from = best; rad = 4.5 * am; }
        st.paths.push({ pts: path, ids: seen, t: 0.25 }); }
    },
    // 25. shooting stars STREAK DIAGONALLY across the screen; L10 one comet sweeps it all
    "starfall": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; st.t -= dt;
      if (st.t <= 0) { st.t = (lv >= 10 ? 6 : lin(lv, 2.2, 1.2)) * cdMul(S); var n = lv >= 10 ? 1 : Math.round(lin(lv, 1, 4));
        for (var i = 0; i < n; i++) { var off = (S.rng() - 0.5) * 10; st.o.push({ x: h.x - 20 + off, y: h.y - 14 - off * 0.3, vx: 16, vy: 11, r: (lv >= 10 ? 2.6 : 0.8) * am, life: 3, hit: {}, big: lv >= 10 ? 1 : 0 }); } }
      for (var k = st.o.length - 1; k >= 0; k--) { var o = st.o[k]; o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt; if (o.life <= 0) { st.o.splice(k, 1); continue; }
        near(S, o.x, o.y, o.r, function (m) { if (!o.hit[m.id]) { o.hit[m.id] = 1; hit(S, m, heroDmg(S, o.big ? 6 : lin(lv, 1.4, 2.4)), "dot", 1); } }); }
    },
    // 26. an orb is placed FAR AHEAD: it PULLS monsters in, then IMPLODES; L10 a drifting black hole
    "gravity-well": function (S, st, lv, dt, h, am) {
      if (lv >= 10) { if (!st.w) st.w = { x: h.x + h.dirx * 6, y: h.y + h.diry * 6 }; var w = st.w, dx = h.x + h.dirx * 6 - w.x, dy = h.y + h.diry * 6 - w.y; w.x += dx * dt * 0.4; w.y += dy * dt * 0.4;
        near(S, w.x, w.y, 7 * am, function (m, ex, ey) { if (m.type === "boss") return; var d = Math.sqrt(ex * ex + ey * ey) || 1; m.x -= ex / d * Math.min(d, 6 * dt); m.y -= ey / d * Math.min(d, 6 * dt); });
        st.k = (st.k || 0) - dt; if (st.k <= 0) { st.k = 0.4; near(S, w.x, w.y, 2 * am, function (m) { hit(S, m, heroDmg(S, 0.9), "none"); }); } return; }
      if (!st.w) { st.t -= dt; if (st.t <= 0) { st.t = lin(lv, 7, 4.5) * cdMul(S); st.w = { x: h.x + h.dirx * 7, y: h.y + h.diry * 7, life: 2 }; } return; }
      var g = st.w; g.life -= dt; var R = lin(lv, 4, 6) * am;
      near(S, g.x, g.y, R, function (m, ex, ey) { if (m.type === "boss") return; var d = Math.sqrt(ex * ex + ey * ey) || 1; m.x -= ex / d * Math.min(d, 5 * dt); m.y -= ey / d * Math.min(d, 5 * dt); });
      if (g.life <= 0) { near(S, g.x, g.y, R * 0.6, function (m) { hit(S, m, heroDmg(S, lin(lv, 2.5, 4.5)), "knock", 1.5); }); S.fx.push({ kind: "implode", key: "gravity-well", x: g.x, y: g.y, r: R, t: 0, life: 0.4 }); st.w = null; }
    },
    // 27. runes are left WHERE YOU WERE 2 s AGO, then explode; L10 a huge sigil burns under the biggest crowd
    "rune-circle": function (S, st, lv, dt, h, am) {
      st.hist = st.hist || []; st.hist.push([S.t, h.x, h.y]); while (st.hist.length && st.hist[0][0] < S.t - 2) st.hist.shift(); st.o = st.o || [];
      st.t -= dt; if (st.t <= 0) { st.t = (lv >= 10 ? 5 : lin(lv, 1.6, 0.9)) * cdMul(S);
        if (lv >= 10) { var best = null, bc = 0; for (var kk in S._grid) { var b = S._grid[kk]; if (b.length > bc) { bc = b.length; best = b[0]; } } if (best) st.o.push({ x: best.x, y: best.y, r: 7 * am, fuse: 1.2, max: 1.2, big: 1 }); }
        else { var p = st.hist[0]; st.o.push({ x: p[1], y: p[2], r: lin(lv, 1.8, 3) * am, fuse: 1, max: 1 }); } }
      for (var k = st.o.length - 1; k >= 0; k--) { var o = st.o[k]; o.fuse -= dt; if (o.fuse <= 0) { near(S, o.x, o.y, o.r, function (m) { hit(S, m, heroDmg(S, o.big ? 5 : lin(lv, 1.6, 2.8)), "dot", 1); }); S.fx.push({ kind: "rune", key: "rune-circle", x: o.x, y: o.y, r: o.r, t: 0, life: 0.35 }); st.o.splice(k, 1); } }
    },
    // 28. wisps fly off ON THEIR OWN to hunt single monsters, then come back; L10 a choir of 10
    "wisp-familiars": function (S, st, lv, dt, h, am) {
      var n = lv >= 10 ? 10 : Math.round(lin(lv, 1, 4)); st.o = st.o || []; while (st.o.length < n) st.o.push({ x: h.x, y: h.y, tg: null, cd: st.o.length * 0.3 });
      st.o.forEach(function (w, i) { w.cd -= dt;
        if (!w.tg || w.tg.hp <= 0) { if (w.cd > 0) { var a = S.t * 1.5 + i * Math.PI * 2 / n; w.x += (h.x + Math.cos(a) * 1.6 - w.x) * Math.min(1, dt * 4); w.y += (h.y + Math.sin(a) * 1.6 - w.y) * Math.min(1, dt * 4); return; }
          w.tg = nearest(S, h.x, h.y, 10 * am); if (!w.tg) return; }
        var dx = w.tg.x - w.x, dy = w.tg.y - w.y, d = Math.sqrt(dx * dx + dy * dy) || 1, sp = lin(lv, 9, 13) * dt;
        if (d <= sp + w.tg.r) { hit(S, w.tg, heroDmg(S, lin(lv, 1.0, 1.8)), "dot", 1); w.tg = null; w.cd = lin(lv, 0.9, 0.5); } else { w.x += dx / d * sp; w.y += dy / d * sp; } });
    },
    // 29. a cloud floats ABOVE you, firing random lightning beneath it; L10 a storm centred on you
    "mana-storm": function (S, st, lv, dt, h, am) {
      if (st.cx == null) { st.cx = h.x; st.cy = h.y; } st.cx += (h.x - st.cx) * Math.min(1, dt * 1.5); st.cy += (h.y - st.cy) * Math.min(1, dt * 1.5);
      st.r = (lv >= 10 ? 8 : lin(lv, 3, 5)) * am; st.strikes = (st.strikes || []).filter(function (s2) { s2.t -= dt; return s2.t > 0; });
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 0.6, 0.3);
      for (var i = 0; i < (lv >= 10 ? 3 : 1); i++) { var a = S.rng() * Math.PI * 2, rr = Math.sqrt(S.rng()) * st.r, x = st.cx + Math.cos(a) * rr, y = st.cy + Math.sin(a) * rr;
        near(S, x, y, 1.3, function (m) { hit(S, m, heroDmg(S, lin(lv, 0.9, 1.5)), "stun", 0.6); }); st.strikes.push({ x: x, y: y, t: 0.18 }); }
    },
    // 30. one big meteor lands WHERE YOU'RE HEADING, after a long warning; L10 a rain of six
    "meteor-call": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 6, 4) * cdMul(S);
      var n = lv >= 10 ? 6 : 1;
      for (var i = 0; i < n; i++) { var a = Math.atan2(h.diry, h.dirx) + (n > 1 ? (i - 2.5) * 0.45 : 0), d = n > 1 ? 7 + (i % 2) * 3 : 8;
        S.zones.push({ kind: "drop", key: "meteor-call", x: h.x + Math.cos(a) * d, y: h.y + Math.sin(a) * d, r1: (lv >= 10 ? 4 : lin(lv, 3, 4.5)) * am, t: 0, life: 0.3, delay: 1.5 + i * 0.25, dmg: heroDmg(S, lin(lv, 4, 7)), fk: "dot", fp: 2, hit: {}, big: lv >= 10 ? 1 : 0 }); }
    },

    // ===== BRUISER =====
    // 11. you SPIN: the axe sweeps a full circle round you once, then rests; L10 a blade cyclone that travels with you
    "blade-whirl": function (S, st, lv, dt, h, am) {
      var R = (lv >= 10 ? 3 : lin(lv, 2.4, 3.6)) * am;
      if (lv >= 10) { st.sw = (st.sw || 0) + dt * 9; st.k = (st.k || 0) - dt; if (st.k <= 0) { st.k = 0.25; near(S, h.x, h.y, R, function (m) { hit(S, m, heroDmg(S, 0.8), "dot", 1); }); } return; }
      if (st.sp > 0) { var prev = st.sw; st.sw += dt * Math.PI * 2 / 0.4; st.sp -= dt;
        near(S, h.x, h.y, R, function (m, dx, dy) { var a = Math.atan2(dy, dx), da = ((a - prev) % (Math.PI * 2) + Math.PI * 4) % (Math.PI * 2); if (da <= st.sw - prev + 0.2 && !st.hit[m.id]) { st.hit[m.id] = 1; hit(S, m, heroDmg(S, lin(lv, 1.4, 2.6)), "dot", 1); } });
        return; }
      st.t -= dt; if (st.t <= 0) { st.t = lin(lv, 3, 1.8) * cdMul(S); st.sp = lv >= 6 ? 0.8 : 0.4; st.sw = Math.atan2(h.diry, h.dirx); st.hit = {}; }
    },
    // 12. a stomp sends a shockwave ROLLING ALONG THE GROUND in a straight line forward; L10 four lines in a cross
    "shock-stomp": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; st.t -= dt;
      if (st.t <= 0) { st.t = lin(lv, 3.5, 2) * cdMul(S); var a0 = Math.atan2(h.diry, h.dirx), dirs = lv >= 10 ? [0, 1, 2, 3].map(function (i) { return a0 + i * Math.PI / 2; }) : lv >= 7 ? [a0 - 0.35, a0 + 0.35] : [a0];
        dirs.forEach(function (a) { st.o.push({ x: h.x, y: h.y, a: a, d: 0, len: (lv >= 10 ? 14 : lin(lv, 6, 10)) * am, w: lin(lv, 1.0, 1.6) * am, hit: {} }); }); }
      for (var k = st.o.length - 1; k >= 0; k--) { var o = st.o[k]; o.d += dt * 12; if (o.d >= o.len) { st.o.splice(k, 1); continue; }
        var fx = o.x + Math.cos(o.a) * o.d, fy = o.y + Math.sin(o.a) * o.d; o.fx = fx; o.fy = fy;
        near(S, fx, fy, o.w, function (m) { if (!o.hit[m.id]) { o.hit[m.id] = 1; hit(S, m, heroDmg(S, lin(lv, 1.2, 2.2)), "knock", 1.5); } }); }
    },
    // 13. the flail SWINGS BEHIND you like a pendulum and WHIPS out when you turn; L10 a giant wrecking star
    "chain-flail": function (S, st, lv, dt, h, am) {
      var L = (lv >= 10 ? 4.5 : lin(lv, 2.6, 3.6)) * am; if (st.fx == null) { st.fx = h.x - h.dirx * L; st.fy = h.y - h.diry * L; st.vx = 0; st.vy = 0; }
      var tx = h.x - h.dirx * L, ty = h.y - h.diry * L; st.vx += (tx - st.fx) * 18 * dt; st.vy += (ty - st.fy) * 18 * dt; st.vx *= Math.pow(0.15, dt); st.vy *= Math.pow(0.15, dt);
      st.fx += st.vx * dt; st.fy += st.vy * dt; var dx = st.fx - h.x, dy = st.fy - h.y, d = Math.sqrt(dx * dx + dy * dy) || 1; if (d > L) { st.fx = h.x + dx / d * L; st.fy = h.y + dy / d * L; }
      var speed = Math.sqrt(st.vx * st.vx + st.vy * st.vy); st.k = (st.k || 0) - dt; if (st.k > 0) return; st.k = 0.2;
      near(S, st.fx, st.fy, (lv >= 10 ? 2 : 1.0) * am, function (m) { hit(S, m, heroDmg(S, lin(lv, 0.5, 0.9) * (1 + speed / 6) * (lv >= 10 ? 1.5 : 1)), "knock", 1 + speed / 8); });
    },
    // 14. flames grow ON YOUR BODY with every monster near you; at full they BURST; L10 you stay ablaze
    "rage-ember": function (S, st, lv, dt, h, am) {
      var c = 0; near(S, h.x, h.y, 4, function () { c++; }); st.rage = Math.min(100, (st.rage || 0) + c * dt * lin(lv, 4, 8));
      if (lv >= 10) { st.k = (st.k || 0) - dt; if (st.k <= 0) { st.k = 0.3; near(S, h.x, h.y, 1.8 * am, function (m) { hit(S, m, heroDmg(S, 0.7), "dot", 1); }); } }
      if (st.rage >= 100) { st.rage = 0; var R = lin(lv, 3, 5) * am * (lv >= 10 ? 1.3 : 1); near(S, h.x, h.y, R, function (m) { hit(S, m, heroDmg(S, lin(lv, 2.5, 4.5)), "knock", 1.5); }); S.fx.push({ kind: "burst", key: "rage-ember", x: h.x, y: h.y, r: R, t: 0, life: 0.45 }); }
    },
    // 15. (v2, Phil 24 Oct: "iron fist and titan hands needs a redo") two big spectral FISTS float at your shoulders and PUNCH one-two:
    // a fist rockets out at the nearest monster, ploughs through everything in its line (knocked back), then flies home; from level 5
    // both punch together. L10 TITAN'S HANDS: two giant stone hands hover either side of you and CLAP together in front of you,
    // crushing and stunning everything between them, then pull apart.
    "iron-fists": function (S, st, lv, dt, h, am) {
      var px = -h.diry, py = h.dirx;
      if (lv >= 10) {
        var T = st.ti || (st.ti = { ph: 0, t: 0, cd: 1 }); T.cd -= dt;
        var cx0 = h.x + h.dirx * 3, cy0 = h.y + h.diry * 3, open = 4.2 * am, k;
        if (T.ph === 0 && T.cd <= 0) { T.ph = 1; T.t = 0; T.hit = {}; }
        if (T.ph === 1) { T.t += dt; k = Math.min(1, T.t / 0.28); if (k >= 1) { T.ph = 2; T.t = 0;
            near(S, cx0, cy0, 3.5 * am, function (m) { hit(S, m, heroDmg(S, 3.2), "stun", 2); }); S.fx.push({ kind: "clap", key: "iron-fists", x: cx0, y: cy0, r: 3.5 * am, t: 0, life: 0.45 }); } }
        else if (T.ph === 2) { T.t += dt; k = 1 - Math.min(1, T.t / 0.6); if (T.t >= 0.6) { T.ph = 0; T.cd = 2.2 * cdMul(S); } }
        else k = 0;
        var gap = open * (1 - k) + 0.9 * k;
        st.hands = [[cx0 + px * gap, cy0 + py * gap, -1], [cx0 - px * gap, cy0 - py * gap, 1]];
        if (T.ph === 1) st.hands.forEach(function (hd) { near(S, hd[0], hd[1], 1.6 * am, function (m) { if (!T.hit[m.id]) { T.hit[m.id] = 1; m.x += (cx0 - m.x) * 0.6; m.y += (cy0 - m.y) * 0.6; } }); });
        st.f = null; return;
      }
      st.hands = null;
      if (!st.f) st.f = [{ side: 1, s: 0 }, { side: -1, s: 0 }];
      var reach = lin(lv, 4.5, 7.5) * am, both = lv >= 5;
      st.f.forEach(function (f) { var hx = h.x + px * f.side * 1.3 - h.dirx * 0.2, hy = h.y + py * f.side * 1.3 - h.diry * 0.2;
        if (f.s === 0) { f.x = hx; f.y = hy; return; }
        if (f.s === 1) { f.d += dt * 20; f.x = f.ox + Math.cos(f.a) * f.d; f.y = f.oy + Math.sin(f.a) * f.d;
          near(S, f.x, f.y, (both ? 1.0 : 0.85) * am, function (m) { if (f.hit[m.id]) return; f.hit[m.id] = 1; hit(S, m, heroDmg(S, lin(lv, 1.0, 1.8)), "stun", 0.5);
            if (m.type !== "boss") { m.x += Math.cos(f.a) * 1.4; m.y += Math.sin(f.a) * 1.4; } });
          if (f.d >= reach) f.s = 2; return; }
        var dx = hx - f.x, dy = hy - f.y, d = Math.sqrt(dx * dx + dy * dy) || 1, sp = dt * 16;          // flying home
        if (d <= sp) { f.s = 0; f.x = hx; f.y = hy; } else { f.x += dx / d * sp; f.y += dy / d * sp; } });
      st.t -= dt; if (st.t > 0) return; var tg = nearest(S, h.x, h.y, reach); if (!tg) return;
      st.t = lin(lv, 1.3, 0.7) * cdMul(S); st.turn = ((st.turn || 0) + 1) % 2;
      st.f.forEach(function (f, i) { if (f.s !== 0 || (!both && i !== st.turn)) return;
        f.s = 1; f.d = 0; f.ox = f.x; f.oy = f.y; f.a = Math.atan2(tg.y - f.oy, tg.x - f.ox); f.hit = {}; });
    },
    // 16. cleavers are hurled UP in an ARC and come down in a line ahead; L10 they whirl down all round you
    "cleaver-rain": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 3, 1.8) * cdMul(S);
      if (lv >= 10) { for (var i = 0; i < 12; i++) { var a = i * Math.PI / 6; S.zones.push({ kind: "drop", key: "cleaver-rain", x: h.x + Math.cos(a) * 4 * am, y: h.y + Math.sin(a) * 4 * am, r1: 1.6 * am, t: 0, life: 0.15, delay: 0.4 + i * 0.06, dmg: heroDmg(S, 2.2), fk: "dot", fp: 1.5, hit: {}, arc: 1, fx0: h.x, fy0: h.y }); } return; }
      var n = Math.round(lin(lv, 2, 6));
      for (var j = 0; j < n; j++) { var d = 2 + j * 1.6; S.zones.push({ kind: "drop", key: "cleaver-rain", x: h.x + h.dirx * d, y: h.y + h.diry * d, r1: lin(lv, 1.2, 1.7) * am, t: 0, life: 0.15, delay: 0.35 + d * 0.05, dmg: heroDmg(S, lin(lv, 1.2, 2.0)), fk: "dot", fp: 1.5, hit: {}, arc: 1, fx0: h.x, fy0: h.y }); }
    },
    // 17. beats on a RHYTHM: every 4th beat is big and leaves monsters taking more damage; L10 lightning on every big beat
    "war-drum": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 1.0, 0.6); st.beat = ((st.beat || 0) + 1) % 4; var big = st.beat === 0, R = (big ? lin(lv, 5, 7) : 3) * am;
      near(S, h.x, h.y, R, function (m) { hit(S, m, heroDmg(S, big ? lin(lv, 1.2, 2) : 0.4), big ? "vuln" : "none", big ? lin(lv, 1, 2) : 1); });
      S.fx.push({ kind: "beat", key: "war-drum", x: h.x, y: h.y, r: R, big: big ? 1 : 0, t: 0, life: 0.35 });
      if (big && lv >= 10) for (var i = 0; i < 5 && S.monsters.length; i++) { var m = S.monsters[(S.rng() * S.monsters.length) | 0]; if (Math.abs(m.x - h.x) < VIEW.w / 2 && Math.abs(m.y - h.y) < VIEW.h / 2) { hit(S, m, heroDmg(S, 3), "stun", 1); S.fx.push({ kind: "bolt", key: "war-drum", x: m.x, y: m.y, t: 0, life: 0.25 }); } }
    },
    // 18. (v2, Phil 24 Oct: "18 needs a remake") GRUDGE MARK: every couple of seconds you HURL a heavy axe at whoever hit you last (or
    // the strongest monster near you); it sticks in and MARKS it - each mark (up to 3) makes it take +25%; a marked monster that dies
    // BLOWS UP in a grudge blast that hits its neighbours, bigger with more marks. L10 VENDETTA: axes fly at up to 5 marks at once.
    "grudge-mark": function (S, st, lv, dt, h, am) {
      st.foes = (st.foes || []).filter(function (f) { return f.m.hp > 0 && S.t - f.at < 6; });
      (S._hurtPrev || []).forEach(function (m) { st.foes = st.foes.filter(function (f) { return f.m !== m; }); st.foes.push({ m: m, at: S.t }); });
      (S._killsPrev || []).forEach(function (k) { if (!k[2]) return; var R = (1.8 + k[2] * 0.6) * am;          // a marked monster died: grudge blast
        near(S, k[0], k[1], R, function (m) { hit(S, m, heroDmg(S, lin(lv, 0.9, 1.5) * k[2]), "knock", 1.2); }); S.fx.push({ kind: "grudgeblast", key: "grudge-mark", x: k[0], y: k[1], r: R, t: 0, life: 0.4 }); });
      st.o = st.o || [];
      for (var i = st.o.length - 1; i >= 0; i--) { var ax = st.o[i], tg = ax.tg; if (!tg || tg.hp <= 0) { st.o.splice(i, 1); continue; }
        ax.t += dt; var u = Math.min(1, ax.t / ax.T); ax.x = ax.x0 + (tg.x - ax.x0) * u; ax.y = ax.y0 + (tg.y - ax.y0) * u - Math.sin(u * Math.PI) * 1.5; ax.rot = (ax.rot || 0) + dt * 16;
        if (u >= 1) { tg.grudge = Math.min(3, (tg.grudge || 0) + 1); hit(S, tg, heroDmg(S, lin(lv, 1.6, 2.8)), "none"); st.o.splice(i, 1); } }
      st.t -= dt; if (st.t > 0) return; st.t = (lv >= 10 ? 1.5 : lin(lv, 2.2, 1.2)) * cdMul(S);
      var picks = [], add = function (m) { if (m && m.hp > 0 && picks.indexOf(m) < 0) picks.push(m); };
      for (var f = st.foes.length - 1; f >= 0; f--) add(st.foes[f].m);
      if (!picks.length || lv >= 10) { var strong = []; near(S, h.x, h.y, 9 * am, function (m) { strong.push(m); }); strong.sort(function (p, q) { return q.hp - p.hp || p.id - q.id; }); strong.forEach(add); }
      picks.slice(0, lv >= 10 ? 5 : 1).forEach(function (m) { var dx = m.x - h.x, dy = m.y - h.y; st.o.push({ x0: h.x, y0: h.y, x: h.x, y: h.y, tg: m, t: 0, T: Math.max(0.2, Math.sqrt(dx * dx + dy * dy) / 14) }); });
    },
    // 19. (v2, Phil 24 Oct: "19 makes no sense") RENDING GALE: you fling a CRESCENT of wind forward; it spins out, WIDENING as it flies,
    // slicing everything it passes and throwing them aside - it splits the horde down the middle. Two crescents from level 6.
    // L10 HURRICANE: a tornado wanders the field, pulling monsters round it.
    "rending-gale": function (S, st, lv, dt, h, am) {
      if (lv >= 10) { if (!st.tw) st.tw = { x: h.x + 6, y: h.y }; var tw = st.tw, wa = S.t * 0.7; tw.x += (Math.cos(wa) * 3 + (h.x - tw.x) * 0.25) * dt; tw.y += (Math.sin(wa * 1.3) * 3 + (h.y - tw.y) * 0.25) * dt;
        near(S, tw.x, tw.y, 3.5 * am, function (m, ex, ey) { var d = Math.sqrt(ex * ex + ey * ey) || 1; m.x -= ey / d * 4 * dt + ex / d * 2 * dt; m.y += ex / d * 4 * dt - ey / d * 2 * dt; });
        st.k = (st.k || 0) - dt; if (st.k <= 0) { st.k = 0.3; near(S, tw.x, tw.y, 3.5 * am, function (m) { hit(S, m, heroDmg(S, 0.9), "none"); }); } return; }
      st.o = st.o || [];
      for (var i = st.o.length - 1; i >= 0; i--) { var c = st.o[i]; c.x += c.vx * dt; c.y += c.vy * dt; c.life -= dt; c.w = Math.min(c.wmax, c.w + dt * 3.2); c.spin = (c.spin || 0) + dt * 10;
        if (c.life <= 0) { st.o.splice(i, 1); continue; }
        var ux = c.vx / c.sp, uy = c.vy / c.sp, px = -uy, py = ux;
        near(S, c.x, c.y, c.w + 1, function (m, ex, ey) { var along = ex * ux + ey * uy, side = ex * px + ey * py; if (c.hit[m.id] || Math.abs(along) > 0.9 + m.r || Math.abs(side) > c.w + m.r) return;
          c.hit[m.id] = 1; hit(S, m, heroDmg(S, lin(lv, 1.2, 2.0)), "none"); if (m.type === "boss") return; var sd = side >= 0 ? 1 : -1; m.x += px * sd * 2.4; m.y += py * sd * 2.4; }); }
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 2.2, 1.2) * cdMul(S);
      var a0 = Math.atan2(h.diry, h.dirx), dirs = lv >= 6 ? [a0 - 0.4, a0 + 0.4] : [a0];
      dirs.forEach(function (a) { st.o.push({ x: h.x, y: h.y, vx: Math.cos(a) * 13, vy: Math.sin(a) * 13, sp: 13, w: 1.0, wmax: lin(lv, 3, 5) * am, life: 1.1, hit: {} }); });
    },
    // 20. kills spill blood that FLIES BACK into you, healing and speeding you; L10 a wave of blood rolls outward
    "bloodlust": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; (S._killsPrev || []).forEach(function (k) { if (st.o.length < 40) st.o.push({ x: k[0], y: k[1] }); });
      for (var i = st.o.length - 1; i >= 0; i--) { var o = st.o[i], dx = h.x - o.x, dy = h.y - o.y, d = Math.sqrt(dx * dx + dy * dy) || 1, sp = 12 * dt;
        if (d <= sp + 0.4) { h.hp = Math.min(h.maxHp, h.hp + h.maxHp * lin(lv, 0.002, 0.005)); h.haste = Math.max(h.haste || 0, lin(lv, 0.5, 1.2)); st.o.splice(i, 1); } else { o.x += dx / d * sp; o.y += dy / d * sp; } }
      if (lv >= 10) { st.t -= dt; if (st.t <= 0) { st.t = 6; S.zones.push({ kind: "ripple", key: "bloodlust", x: h.x, y: h.y, r0: 0.5, r1: 8 * am, t: 0, life: 0.7, delay: 0, n: 0, dmg: heroDmg(S, 2), fk: "knock", fp: 1.5, hit: {} }); } }
    },
    // ===== ASSASSIN =====
    // 41. knives are thrown BEHIND you, at whatever is chasing; L10 knives in every direction
    "shadow-knives": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 1.4, 0.8) * cdMul(S);
      var n = lv >= 10 ? 16 : Math.round(lin(lv, 2, 5)), back = Math.atan2(-h.diry, -h.dirx);
      for (var i = 0; i < n; i++) { var a = lv >= 10 ? i * Math.PI * 2 / n : back + (i - (n - 1) / 2) * 0.18;
        S.shots.push({ key: "shadow-knives", x: h.x, y: h.y, vx: Math.cos(a) * 16, vy: Math.sin(a) * 16, r: 0.35 * am, life: 0.8, pierce: 1, dmg: heroDmg(S, lin(lv, 0.8, 1.3)), fk: "dot", hit: {}, bounce: 0 }); }
    },
    // 42. (v2, Phil 24 Oct: "poison cloud entire ability is bad") POISON CLOUD: you LOB a poison flask into the thickest pack near you;
    // it bursts into a lingering toxic cloud that poisons and slows. A monster that dies POISONED bursts into a fresh cloud - the plague
    // spreads through the horde. Levels: bigger, longer clouds, more flasks. L10 PLAGUE FOG: the spread runs further (more clouds alive).
    "poison-cloud": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; st.v = st.v || []; var big = lv >= 10, cap = big ? 18 : 8;
      var cloud = function (x, y, r, life) { if (st.o.length < cap) st.o.push({ x: x, y: y, r: r, life: life, max: life, a: S.rng() * 6.3 }); };
      (S._killsPrev || []).forEach(function (k) { if (k[3]) cloud(k[0], k[1], (big ? 2.4 : 1.6) * am, big ? 4 : 2.5); });   // the plague spreads
      for (var i = st.v.length - 1; i >= 0; i--) { var v = st.v[i]; v.t += dt; var u = Math.min(1, v.t / v.T); v.x = v.x0 + (v.tx - v.x0) * u; v.y = v.y0 + (v.ty - v.y0) * u - Math.sin(u * Math.PI) * 2; v.spin = (v.spin || 0) + dt * 10;
        if (u >= 1) { cloud(v.tx, v.ty, lin(lv, 2.4, 3.6) * am * (big ? 1.3 : 1), lin(lv, 4, 6)); st.v.splice(i, 1); } }
      st.k = (st.k || 0) - dt; var tick = st.k <= 0; if (tick) st.k = 0.45;
      for (var c = st.o.length - 1; c >= 0; c--) { var cl = st.o[c]; cl.life -= dt; cl.a += dt * 0.4; if (cl.life <= 0) { st.o.splice(c, 1); continue; }
        if (tick) near(S, cl.x, cl.y, cl.r, function (m) { hit(S, m, heroDmg(S, lin(lv, 0.35, 0.65)), "slow", 1); m.plague = 1.5; }); }
      S.monsters.forEach(function (m) { if (m.plague > 0) m.plague -= dt; });
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 3.2, 1.8) * cdMul(S);
      var n = big ? 3 : Math.round(lin(lv, 1, 2)), best = [];
      for (var kk in S._grid) { var b = S._grid[kk]; if (b.length && Math.abs(b[0].x - h.x) < 11 && Math.abs(b[0].y - h.y) < 9) best.push([b.length, b[0]]); }
      best.sort(function (p, q) { return q[0] - p[0] || p[1].id - q[1].id; });
      for (var j = 0; j < n; j++) { var tg = best[j] ? best[j][1] : { x: h.x + h.dirx * 5, y: h.y + h.diry * 5 }, dx = tg.x - h.x, dy = tg.y - h.y;
        st.v.push({ x0: h.x, y0: h.y, x: h.x, y: h.y, tx: tg.x, ty: tg.y, t: 0, T: Math.max(0.3, Math.sqrt(dx * dx + dy * dy) / 12) }); }
    },
    // 43. blades fly out and come BACK like boomerangs, cutting both ways; L10 a blossom of 12 all round
    "phantom-blades": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; st.t -= dt;
      if (st.t <= 0) { st.t = lin(lv, 2.4, 1.4) * cdMul(S); var n = lv >= 10 ? 12 : Math.round(lin(lv, 1, 4)), a0 = Math.atan2(h.diry, h.dirx);
        for (var i = 0; i < n; i++) st.o.push({ a: lv >= 10 ? i * Math.PI * 2 / n : a0 + (i - (n - 1) / 2) * 0.4, d: 0, out: 1, R: (lv >= 10 ? 7 : lin(lv, 5, 8)) * am, hit: {} }); }
      for (var k = st.o.length - 1; k >= 0; k--) { var o = st.o[k]; o.d += (o.out ? 1 : -1) * dt * 11; if (o.out && o.d >= o.R) { o.out = 0; o.hit = {}; } if (!o.out && o.d <= 0) { st.o.splice(k, 1); continue; }
        o.x = h.x + Math.cos(o.a) * o.d; o.y = h.y + Math.sin(o.a) * o.d; o.spin = (o.spin || 0) + dt * 16;
        near(S, o.x, o.y, 0.7 * am, function (m) { if (!o.hit[m.id]) { o.hit[m.id] = 1; hit(S, m, heroDmg(S, lin(lv, 0.9, 1.6)), "dot", 1); } }); }
    },
    // 44. a smoke puff, and you VANISH: the horde runs to where you were; L10 you walk unseen
    "smoke-veil": function (S, st, lv, dt, h, am) {
      if (lv >= 10) { if (h.mvx || h.mvy) { if (!(h.hidden > 0)) { h.decoyX = h.x; h.decoyY = h.y; } h.hidden = 0.3; } else if (h.hidden > 0) h.hidden -= dt; return; }
      if (h.hidden > 0) { h.hidden -= dt; return; }
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 10, 6) * cdMul(S); h.hidden = lin(lv, 2, 4); h.decoyX = h.x; h.decoyY = h.y;
      S.fx.push({ kind: "puff", key: "smoke-veil", x: h.x, y: h.y, r: lin(lv, 2, 3.5) * am, t: 0, life: 0.8 });
    },
    // 45. the strongest monster is MARKED to take double damage; under 20% it is EXECUTED; L10 a scythe falls on five marks
    "death-mark": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = (lv >= 10 ? 3 : lin(lv, 4, 2.5)) * cdMul(S);
      var cands = S.monsters.filter(function (m) { return !m.marked && m.hp > 0 && Math.abs(m.x - h.x) < VIEW.w / 2 && Math.abs(m.y - h.y) < VIEW.h / 2; }).sort(function (a, b) { return b.hp - a.hp || a.id - b.id; });
      cands.slice(0, lv >= 10 ? 5 : 1).forEach(function (m) { m.marked = 1; m.exec = lin(lv, 0.2, 0.35);
        if (lv >= 10) S.zones.push({ kind: "drop", key: "death-mark", x: m.x, y: m.y, r1: 1.4, t: 0, life: 0.2, delay: 0.7, dmg: heroDmg(S, 4), fk: "none", fp: 1, hit: {} }); });
    },
    // 46. shurikens are thrown ahead and STICK IN THE GROUND, spinning there as saw traps; L10 a field of 8 spinning stars
    "shuriken-storm": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; st.t -= dt;
      if (st.t <= 0) { st.t = lin(lv, 3, 1.8) * cdMul(S);
        if (lv >= 10) { st.o = []; for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4; st.o.push({ x: h.x + Math.cos(a) * 5, y: h.y + Math.sin(a) * 5, life: 3, fly: 0, r: 1.4 * am }); } }
        else for (var n = Math.round(lin(lv, 1, 3)), q = 0; q < n; q++) { var a2 = Math.atan2(h.diry, h.dirx) + (q - (n - 1) / 2) * 0.5; st.o.push({ x: h.x, y: h.y, tx: h.x + Math.cos(a2) * 5, ty: h.y + Math.sin(a2) * 5, fly: 0.3, life: lin(lv, 3, 6), r: 1.0 * am }); } }
      st.k = (st.k || 0) - dt; var tick = st.k <= 0; if (tick) st.k = 0.3;
      for (var k = st.o.length - 1; k >= 0; k--) { var o = st.o[k]; if (o.fly > 0) { var f = Math.min(1, dt / o.fly); o.x += (o.tx - o.x) * f; o.y += (o.ty - o.y) * f; o.fly -= dt; continue; }
        o.life -= dt; o.spin = (o.spin || 0) + dt * 18; if (o.life <= 0) { st.o.splice(k, 1); continue; }
        if (tick) near(S, o.x, o.y, o.r, function (m) { hit(S, m, heroDmg(S, lin(lv, 0.5, 0.9)), "dot", 1); }); }
    },
    // 47. (v2, Phil 24 Oct: "skeleton made, like a snake that moves realistically") VENOM TRAIL: a snake on a SPINE of joints with a
    // fixed bone length. Its head steers toward prey at a limited turn rate and SLITHERS (a lateral wave); every joint follows the one
    // ahead at bone length, so the whole body undulates. The head bites, the body poisons + slows what it crosses. L10 a giant cobra.
    "venom-trail": function (S, st, lv, dt, h, am) {
      var big = lv >= 10, n = big ? 22 : Math.round(lin(lv, 9, 16)), bone = (big ? 0.62 : 0.42) * am, sp = lin(lv, 4.6, 6.6) * (big ? 1.1 : 1);
      if (!st.J || st.J.length !== n) { st.J = []; for (var i = 0; i < n; i++) st.J.push([h.x - i * bone, h.y]); st.ha = 0; st.ph = 0; }
      var J = st.J, hd = J[0], tg = nearest(S, hd[0], hd[1], 12) || { x: h.x + h.dirx * 3, y: h.y + h.diry * 3 };
      var want = Math.atan2(tg.y - hd[1], tg.x - hd[0]), da = ((want - st.ha) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
      st.ha += clamp(da, -2.6 * dt, 2.6 * dt); st.ph += dt * 7.5;
      var mv = st.ha + Math.sin(st.ph) * 0.55;                                        // the slither: the head swings side to side
      hd[0] += Math.cos(mv) * sp * dt; hd[1] += Math.sin(mv) * sp * dt;
      for (var j = 1; j < n; j++) { var a = J[j - 1], b = J[j], dx = a[0] - b[0], dy = a[1] - b[1], d = Math.sqrt(dx * dx + dy * dy) || 1;
        if (d > bone) { b[0] = a[0] - dx / d * bone; b[1] = a[1] - dy / d * bone; } }   // each bone keeps its length: the body follows
      var ex = h.x - hd[0], ey = h.y - hd[1]; if (ex * ex + ey * ey > 400) { st.J = null; return; }                // left far behind: back to you
      st.k = (st.k || 0) - dt; if (st.k > 0) return; st.k = 0.35; var w = (big ? 1.1 : 0.6) * am;
      near(S, hd[0], hd[1], w * 1.3, function (m) { hit(S, m, heroDmg(S, lin(lv, 1.0, 1.6) * (big ? 1.5 : 1)), "slow", 1.2); });
      for (var q = 2; q < n; q += 3) near(S, J[q][0], J[q][1], w, function (m) { hit(S, m, heroDmg(S, 0.35 * lin(lv, 1, 1.6)), "slow", 1); });
    },
    // 48. (v2, Phil 24 Oct: "left in a spot and mimic any hero abilities done but at 20% damage") SHADOW CLONE: a shadow of you is LEFT
    // where you stand and stays there; while it lasts, every skill, ult and basic attack you use, it uses too - from its own spot, the
    // way you face, at 20% damage (see echo()). Levels: more clones at once, lasting longer. L10 SHADOW LEGION: up to 6, and each one
    // bursts when it fades.
    "shadow-clone": function (S, st, lv, dt, h, am) {
      st.c = st.c || []; var big = lv >= 10, max = big ? 6 : Math.round(lin(lv, 1, 3)), life = big ? 12 : lin(lv, 6, 9);
      for (var i = st.c.length - 1; i >= 0; i--) { var c = st.c[i]; c.life -= dt; if (c.life > 0) continue; st.c.splice(i, 1);
        if (big) { S.fx.push({ kind: "cloneburst", key: "shadow-clone", x: c.x, y: c.y, t: 0, life: 0.5 }); near(S, c.x, c.y, 3 * am, function (m) { hit(S, m, heroDmg(S, 2), "knock", 1); }); } }
      st.t -= dt; if (st.t > 0) return; st.t = (big ? 2 : lin(lv, 6, 3.5)) * cdMul(S);
      if (st.c.length >= max) st.c.shift();
      st.c.push({ x: h.x, y: h.y, life: life, max: life });
    },
    // 49. when you CHANGE DIRECTION you DASH-SLASH through what's in the way; L10 after-images keep slashing
    // (v2, Phil 24 Oct: "swift strike is a bit weak"): smaller turns trigger it, faster reset, longer + wider cut, harder hits, a knock)
    "swift-strikes": function (S, st, lv, dt, h, am) {
      st.cd = (st.cd || 0) - dt; st.ai = (st.ai || []).filter(function (a) { a.t -= dt; return a.t > 0; });
      if (lv >= 10) { st.k = (st.k || 0) - dt; if (st.k <= 0) { st.k = 0.3; st.ai.forEach(function (a) { near(S, a.x, a.y, 1.5, function (m) { hit(S, m, heroDmg(S, 0.8), "dot", 1); }); }); } }
      var moving = h.mvx || h.mvy; if (!moving) return; var a = Math.atan2(h.mvy, h.mvx);
      if (st.pa == null) { st.pa = a; return; } var turn = Math.abs(((a - st.pa) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI); st.pa = a;
      if (turn < 0.7 || st.cd > 0) return; st.cd = lin(lv, 0.8, 0.35);
      var L = lin(lv, 3.2, 5.5) * am, x0 = h.x, y0 = h.y; h.x += Math.cos(a) * L; h.y += Math.sin(a) * L; h.iframes = Math.max(h.iframes, 0.25);
      near(S, x0 + Math.cos(a) * L / 2, y0 + Math.sin(a) * L / 2, L / 2 + 1, function (m) { if (segDist(m.x, m.y, x0, y0, a, L) <= 1.5 + m.r) { hit(S, m, heroDmg(S, lin(lv, 2.4, 4.0)), "knock", 0.6); if (lv >= 5) hit(S, m, heroDmg(S, 1.0), "dot", 1); } });
      near(S, h.x, h.y, 2.2 * am, function (m) { hit(S, m, heroDmg(S, lin(lv, 1.2, 2.0)), "knock", 1); });   // the X-cut where you land
      S.fx.push({ kind: "dash", key: "swift-strikes", x: x0, y: y0, tx: h.x, ty: h.y, t: 0, life: 0.35 }); if (lv >= 10) st.ai.push({ x: x0 + Math.cos(a) * L / 2, y: y0 + Math.sin(a) * L / 2, t: 1.5 });
    },
    // 50. (v2, Phil 24 Oct: "night sickles needs a change") NIGHT SICKLES: a sickle flies out and BURIES itself in a monster, cutting it
    // while it is stuck; when that monster dies (or after 3 s) it SPRINGS to the next nearest one - the sickles work their own way
    // through the horde. Levels: more sickles, deeper cuts. L10 REAPING MOON: each spring cuts a crescent through all on its path.
    "night-sickles": function (S, st, lv, dt, h, am) {
      var big = lv >= 10, n = big ? 6 : Math.round(lin(lv, 1, 4)), sp = 20; st.s = st.s || [];
      while (st.s.length < n) st.s.push({ x: h.x, y: h.y, m: null, t: 0, fx: h.x, fy: h.y, spin: 0 });
      st.s.length = n;
      var taken = function (m, me) { return st.s.some(function (o) { return o !== me && o.m === m; }); };
      st.s.forEach(function (k) {
        k.spin += dt * 14;
        if (k.m && k.lodged) { k.x = k.m.x; k.y = k.m.y; k.t += dt; if (k.m.hp > 0 && k.t < 3) return;      // stuck in: ride it
          var prev = k.m; k.m = null; k.lodged = 0; k.fx = k.x; k.fy = k.y; k.skip = prev; }
        if (!k.m) { var best = null, bd = 1e18; near(S, k.x, k.y, 9 * am, function (m, dx, dy) { if (m === k.skip || taken(m, k)) return; var d = dx * dx + dy * dy; if (d < bd) { bd = d; best = m; } });
          if (!best) { var ex = h.x - k.x, ey = h.y - k.y, el = Math.sqrt(ex * ex + ey * ey); if (el > 0.5) { k.x += ex / el * Math.min(el, sp * dt); k.y += ey / el * Math.min(el, sp * dt); } return; }   // none near: back to you
          k.m = best; k.fx = k.x; k.fy = k.y; }
        var dx = k.m.x - k.x, dy = k.m.y - k.y, d = Math.sqrt(dx * dx + dy * dy), s = sp * dt;
        if (d > s) { k.x += dx / d * s; k.y += dy / d * s; return; }
        k.x = k.m.x; k.y = k.m.y; k.lodged = 1; k.t = 0; k.skip = null; hit(S, k.m, heroDmg(S, lin(lv, 1.0, 1.6)), "dot", 1);   // it bites in
        if (big) { var ax = k.fx, ay = k.fy, a = Math.atan2(k.y - ay, k.x - ax), L = Math.sqrt((k.x - ax) * (k.x - ax) + (k.y - ay) * (k.y - ay));
          S.fx.push({ kind: "reap", key: "night-sickles", x: ax, y: ay, tx: k.x, ty: k.y, t: 0, life: 0.4 });
          near(S, (ax + k.x) / 2, (ay + k.y) / 2, L / 2 + 1.5, function (m) { if (segDist(m.x, m.y, ax, ay, a, L) <= 1.5 + m.r) hit(S, m, heroDmg(S, 1.4), "dot", 1); }); }
      });
      st.k = (st.k || 0) - dt; if (st.k > 0) return; st.k = 0.3;
      st.s.forEach(function (k) { if (k.m && k.lodged && k.m.hp > 0) hit(S, k.m, heroDmg(S, lin(lv, 0.5, 0.9) * (big ? 1.4 : 1)), "dot", 1); });
    },

    // ===== MARKSMAN =====
    // 51. a FAN of arrows forward; L10 SKY VOLLEY (v2, Phil 24 Oct: "sky volley is bad"): you loose a burst of arrows straight UP,
    // and a beat later ~30 big arrows slam down across a wide cone in front of you, landings staggered, each with its own shadow
    "arrow-volley": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 1.6, 1.0) * cdMul(S);
      if (lv >= 10) { st.t = 2.0 * cdMul(S); var a0 = Math.atan2(h.diry, h.dirx);
        S.fx.push({ kind: "volleyup", key: "arrow-volley", x: h.x, y: h.y, t: 0, life: 0.6 });
        for (var j = 0; j < 30; j++) { var a = a0 + (S.rng() - 0.5) * 1.1, d = 4.5 + S.rng() * 9;
          S.zones.push({ kind: "drop", key: "arrow-volley", x: h.x + Math.cos(a) * d, y: h.y + Math.sin(a) * d, r1: 1.1 * am, t: 0, life: 0.12, delay: 0.65 + S.rng() * 0.55, dmg: heroDmg(S, 1.6), fk: "none", fp: 1, hit: {}, sky: 1 }); }
        return; }
      var n = Math.round(lin(lv, 3, 7)), a0 = Math.atan2(h.diry, h.dirx), spread = lin(lv, 0.5, 0.9);
      for (var i = 0; i < n; i++) { var a = a0 + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0); S.shots.push({ key: "arrow-volley", x: h.x, y: h.y, vx: Math.cos(a) * 18, vy: Math.sin(a) * 18, r: 0.3 * am, life: 0.9, pierce: 0, dmg: heroDmg(S, lin(lv, 0.8, 1.3)), fk: "none", hit: {}, bounce: 0 }); }
    },
    // 52. a turret is PLANTED and shoots the nearest monster; L10 one siege ballista whose bolts pierce everything
    "hunter-s-turret": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; st.t -= dt; var max = lv >= 10 ? 1 : Math.round(lin(lv, 1, 3));
      if (st.t <= 0) { st.t = lin(lv, 6, 4) * cdMul(S); st.o.push({ x: h.x, y: h.y, life: lv >= 10 ? 1e9 : 12, cd: 0, aim: 0 }); while (st.o.length > max) st.o.shift(); }
      if (lv >= 10 && st.o[0]) { var b = st.o[0], bx = h.x - b.x, by = h.y - b.y; if (bx * bx + by * by > 100) { b.x = h.x; b.y = h.y; } }   // the ballista keeps up
      for (var i = st.o.length - 1; i >= 0; i--) { var tu = st.o[i]; tu.life -= dt; if (tu.life <= 0) { st.o.splice(i, 1); continue; } tu.cd -= dt; if (tu.cd > 0) continue;
        var tg = nearest(S, tu.x, tu.y, lv >= 10 ? 16 : 9); if (!tg) continue; tu.cd = lv >= 10 ? 1 : lin(lv, 0.7, 0.4); var dx = tg.x - tu.x, dy = tg.y - tu.y, d = Math.sqrt(dx * dx + dy * dy) || 1; tu.aim = Math.atan2(dy, dx);
        S.shots.push({ key: "hunter-s-turret", x: tu.x, y: tu.y, vx: dx / d * 20, vy: dy / d * 20, r: (lv >= 10 ? 0.6 : 0.3) * am, life: 1, pierce: lv >= 10 ? 99 : 0, dmg: heroDmg(S, lv >= 10 ? 3 : lin(lv, 0.7, 1.2)), fk: "knock", hit: {}, bounce: 0 }); }
    },
    // 53. a bolt CHARGES up, then fires through a long line; L10 a beam across the whole screen
    "piercing-bolt": function (S, st, lv, dt, h, am) {
      st.ch = (st.ch || 0) + dt; var need = lin(lv, 2.0, 1.2) * cdMul(S); st.need = need; if (st.ch < need) return; st.ch = 0;
      if (lv >= 10) { var a = Math.atan2(h.diry, h.dirx), L = VIEW.w; near(S, h.x + h.dirx * L / 2, h.y + h.diry * L / 2, L / 2 + 1.5, function (m) { if (segDist(m.x, m.y, h.x, h.y, a, L) <= 1.2 * am + m.r) hit(S, m, heroDmg(S, 6), "none"); });
        S.fx.push({ kind: "rail", key: "piercing-bolt", x: h.x, y: h.y, a: a, len: L, t: 0, life: 0.35 }); return; }
      S.shots.push({ key: "piercing-bolt", x: h.x, y: h.y, vx: h.dirx * 30, vy: h.diry * 30, r: 0.5 * am, life: lin(lv, 0.6, 0.9), pierce: 99, dmg: heroDmg(S, lin(lv, 2.4, 4)), fk: "none", hit: {}, bounce: 0 });
    },
    // 54. a falcon DIVES on monsters from above, then climbs; L10 the stormhawk: each dive throws lightning to 3 more
    "falcon-companion": function (S, st, lv, dt, h, am) {
      var f = st.f || (st.f = { x: h.x, y: h.y, alt: 1, tg: null, cd: 0 }); f.cd -= dt;
      if (!f.tg) { var a = S.t * 1.2; f.x += (h.x + Math.cos(a) * 3 - f.x) * Math.min(1, dt * 3); f.y += (h.y + Math.sin(a) * 2 - f.y) * Math.min(1, dt * 3); f.alt = Math.min(1, f.alt + dt * 2);
        if (f.cd <= 0) { f.tg = nearest(S, h.x, h.y, 11); } return; }
      if (f.tg.hp <= 0) { f.tg = null; return; }
      var dx = f.tg.x - f.x, dy = f.tg.y - f.y, d = Math.sqrt(dx * dx + dy * dy) || 1, sp = 18 * dt; f.alt = Math.max(0, f.alt - dt * 3);
      if (d <= sp + f.tg.r) { hit(S, f.tg, heroDmg(S, lin(lv, 1.6, 2.8) * (lv >= 10 ? 1.4 : 1)), "dot", 1.5);
        if (lv >= 10) { var tg0 = f.tg, c = 0; near(S, tg0.x, tg0.y, 5 * am, function (m) { if (m !== tg0 && c < 3) { c++; hit(S, m, heroDmg(S, 1.5), "stun", 0.6); S.fx.push({ kind: "bolt2", key: "falcon-companion", x: tg0.x, y: tg0.y, tx: m.x, ty: m.y, t: 0, life: 0.2 }); } }); }
        f.tg = null; f.cd = lin(lv, 1.6, 0.8); } else { f.x += dx / d * sp; f.y += dy / d * sp; }
    },
    // 55. mines are dropped BEHIND you as you walk and blow when stepped on; L10 a minefield
    "spark-mines": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; var max = lv >= 10 ? 30 : Math.round(lin(lv, 3, 8));
      if (h.mvx || h.mvy) { st.walk = (st.walk || 0) + h.speed * dt; if (st.walk >= (lv >= 10 ? 1.2 : 2)) { st.walk = 0; st.o.push({ x: h.x - h.dirx * 0.8, y: h.y - h.diry * 0.8, arm: 0.5 }); if (st.o.length > max) st.o.shift(); } }
      for (var i = st.o.length - 1; i >= 0; i--) { var mn = st.o[i]; if (mn.arm > 0) { mn.arm -= dt; continue; } var trip = false; near(S, mn.x, mn.y, 0.9, function () { trip = true; });
        if (trip) { var R = lin(lv, 1.8, 2.6) * am * (lv >= 10 ? 1.2 : 1); near(S, mn.x, mn.y, R, function (m) { hit(S, m, heroDmg(S, lin(lv, 1.6, 2.6)), "stun", 1); }); S.fx.push({ kind: "boom", key: "spark-mines", x: mn.x, y: mn.y, r: R, t: 0, life: 0.35 }); st.o.splice(i, 1); } }
    },
    // 56. a CROSSHAIR settles on a FAR monster, then a sniper shot crits it; L10 every far monster is marked
    "eagle-eye": function (S, st, lv, dt, h, am) {
      st.aims = st.aims || [];
      if (!st.aims.length) { st.t -= dt; if (st.t > 0) return; var far = S.monsters.filter(function (m) { var dx = m.x - h.x, dy = m.y - h.y; return m.hp > 0 && dx * dx + dy * dy > 64 && Math.abs(dx) < VIEW.w / 2 && Math.abs(dy) < VIEW.h / 2; });
        far.sort(function (a, b) { return Math.hypot(b.x - h.x, b.y - h.y) - Math.hypot(a.x - h.x, a.y - h.y) || a.id - b.id; });
        st.aims = far.slice(0, lv >= 10 ? 6 : 1).map(function (m) { return { m: m, t: lin(lv, 1.2, 0.6) }; }); st.t = lin(lv, 3, 1.8) * cdMul(S); return; }
      for (var i = st.aims.length - 1; i >= 0; i--) { var a = st.aims[i]; a.t -= dt; if (a.m.hp <= 0) { st.aims.splice(i, 1); continue; }
        if (a.t <= 0) { hit(S, a.m, heroDmg(S, lin(lv, 5, 9)) * (1 + h.critDmg), "none"); S.fx.push({ kind: "snipe", key: "eagle-eye", x: h.x, y: h.y, tx: a.m.x, ty: a.m.y, t: 0, life: 0.2 }); st.aims.splice(i, 1); } }
    },
    // 57. shots BOUNCE OFF THE SCREEN EDGES like pinballs; L10 they never stop
    "ricochet-shots": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; st.t -= dt;
      if (st.t <= 0) { st.t = lin(lv, 2.4, 1.4) * cdMul(S); if (lv < 10 || st.o.length < 4) for (var n = lv >= 10 ? 4 : Math.round(lin(lv, 1, 3)), i = 0; i < n; i++) { var a = Math.atan2(h.diry, h.dirx) + (i - (n - 1) / 2) * 0.5;
          st.o.push({ x: h.x, y: h.y, vx: Math.cos(a) * 15, vy: Math.sin(a) * 15, b: lv >= 10 ? 1e9 : Math.round(lin(lv, 2, 6)), life: lv >= 10 ? 1e9 : 6, hit: {}, rh: 0 }); } }
      var hx = VIEW.w / 2 - 0.5, hy = VIEW.h / 2 - 0.5;
      for (var k = st.o.length - 1; k >= 0; k--) { var o = st.o[k]; o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt; o.rh -= dt; if (o.rh <= 0) { o.rh = 0.4; o.hit = {}; }
        if (o.x < h.x - hx || o.x > h.x + hx) { o.vx = -o.vx; o.x = clamp(o.x, h.x - hx, h.x + hx); o.b--; } if (o.y < h.y - hy || o.y > h.y + hy) { o.vy = -o.vy; o.y = clamp(o.y, h.y - hy, h.y + hy); o.b--; }
        if (o.b < 0 || o.life <= 0) { st.o.splice(k, 1); continue; }
        near(S, o.x, o.y, 0.5 * am, function (m) { if (!o.hit[m.id]) { o.hit[m.id] = 1; hit(S, m, heroDmg(S, lin(lv, 0.9, 1.5)), "none"); } }); }
    },
    // 58. arrows rain in a RING round you, hitting what comes close; L10 rain over the whole screen
    "rain-of-arrows": function (S, st, lv, dt, h, am) {
      st.t -= dt; if (st.t > 0) return; st.t = lin(lv, 0.35, 0.18);
      for (var i = 0, n = lv >= 10 ? 6 : 1; i < n; i++) { var a = S.rng() * Math.PI * 2, r = lv >= 10 ? Math.sqrt(S.rng()) * VIEW.h / 2 : lin(lv, 3, 4.5) * am * (0.85 + S.rng() * 0.3);
        S.zones.push({ kind: "drop", key: "rain-of-arrows", x: h.x + Math.cos(a) * r * (lv >= 10 ? VIEW.w / VIEW.h : 1), y: h.y + Math.sin(a) * r, r1: 0.9, t: 0, life: 0.1, delay: 0.25, dmg: heroDmg(S, lin(lv, 0.7, 1.1)), fk: "none", fp: 1, hit: {} }); }
    },
    // 59. a gust shot BLOWS a corridor clear ahead; L10 an arrow carrying a tornado that drags monsters along
    "wind-shot": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; st.t -= dt;
      if (st.t <= 0) { st.t = lin(lv, 2.6, 1.6) * cdMul(S); st.o.push({ x: h.x, y: h.y, vx: h.dirx * 12, vy: h.diry * 12, w: (lv >= 10 ? 2.4 : lin(lv, 1.2, 2)) * am, life: lin(lv, 1.0, 1.5), hit: {}, big: lv >= 10 ? 1 : 0 }); }
      for (var k = st.o.length - 1; k >= 0; k--) { var o = st.o[k]; o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt; if (o.life <= 0) { st.o.splice(k, 1); continue; }
        var vl = Math.sqrt(o.vx * o.vx + o.vy * o.vy) || 1;
        near(S, o.x, o.y, o.w, function (m) { if (m.type === "boss") return; if (o.big) { m.x += (o.x - m.x) * Math.min(1, dt * 8) + o.vx * dt; m.y += (o.y - m.y) * Math.min(1, dt * 8) + o.vy * dt; } else { m.x += o.vx / vl * lin(lv, 3, 5) * dt * 4; m.y += o.vy / vl * lin(lv, 3, 5) * dt * 4; }
          if (!o.hit[m.id]) { o.hit[m.id] = 1; hit(S, m, heroDmg(S, lin(lv, 0.8, 1.4) * (o.big ? 2 : 1)), "none"); } }); }
    },
    // 60. (v2, Phil 24 Oct: "60 is no good") FLARE TRAIL: a flare SKIDS along the ground the way you face, leaving a LINE of burning
    // flares stuck in the ground behind it; anything that crosses the line burns and is blinded - wall off a lane. Levels: a longer line
    // that lasts longer, more often. L10 SIGNAL FIRE: a column of fire on you calls a barrage down across the screen.
    "flare-trail": function (S, st, lv, dt, h, am) {
      st.o = st.o || []; st.sk = st.sk || []; st.t -= dt;
      if (st.t <= 0) { st.t = (lv >= 10 ? 3.5 : lin(lv, 3.2, 1.8)) * cdMul(S);
        if (lv >= 10) { var fa = Math.atan2(h.diry, h.dirx); [-0.8, 0, 0.8].forEach(function (da) { st.sk.push({ x: h.x, y: h.y, vx: Math.cos(fa + da) * 14, vy: Math.sin(fa + da) * 14, d: 0, L: 16 * am, drop: 0 }); });
          st.col = 1.2; for (var j = 0; j < 12; j++) S.zones.push({ kind: "drop", key: "flare-trail", x: h.x + (S.rng() - 0.5) * VIEW.w * 0.8, y: h.y + (S.rng() - 0.5) * VIEW.h * 0.8, r1: 2.2, t: 0, life: 0.2, delay: 1 + j * 0.12, dmg: heroDmg(S, 2.5), fk: "dot", fp: 1.5, hit: {}, big: 1 }); }
        else st.sk.push({ x: h.x, y: h.y, vx: h.dirx * 14, vy: h.diry * 14, d: 0, L: lin(lv, 8, 14) * am, drop: 0 }); }
      for (var q = st.sk.length - 1; q >= 0; q--) { var sk = st.sk[q], step = 14 * dt; sk.x += sk.vx * dt; sk.y += sk.vy * dt; sk.d += step; sk.drop -= step;
        if (sk.drop <= 0) { sk.drop = 0.9; st.o.push({ x: sk.x, y: sk.y, life: lin(lv, 3, 5), max: lin(lv, 3, 5), r: 0.9 * am }); }
        if (sk.d >= sk.L) st.sk.splice(q, 1); }
      if (st.col > 0) st.col -= dt;
      st.k = (st.k || 0) - dt; var tick = st.k <= 0; if (tick) st.k = 0.4;
      for (var k = st.o.length - 1; k >= 0; k--) { var o = st.o[k]; o.life -= dt; if (o.life <= 0) { st.o.splice(k, 1); continue; }
        if (tick) near(S, o.x, o.y, o.r, function (m) { hit(S, m, heroDmg(S, lin(lv, 0.5, 0.9)), "dot", 1); m.blindT = Math.max(m.blindT || 0, 0.8); }); }
    },
  };

  /* ---- auras ------------------------------------------------------------------------------------------------------------------- */
  function auraRow(S, key) { for (var i = 0; i < S.aurasTable.length; i++) if (S.aurasTable[i].key === key) return S.aurasTable[i]; return null; }
  function runAura(S, key, lvl, dt) {
    var row = auraRow(S, key); if (!row) return;
    var L = LADDER[row.fam][clamp(lvl, 1, AURA_MAX) - 1], st = S._state[key] || (S._state[key] = { t: 0, a: 0, trail: [] });
    if (SPELL[key]) { SPELL[key](S, st, clamp(lvl, 1, AURA_MAX), dt, S.hero, areaMul(S)); return; }   // v3: its own behaviour
    var h = S.hero, fk = fxKind(row.fx), am = areaMul(S), cm = cdMul(S);
    switch (row.fam) {
      case "orbit": {                               // units circle the hero and hit what they touch (0.5 s per-monster re-hit)
        st.a += dt * 2.2 * L.spd;
        var n = L.n + plenty(S), R = 2.0 * L.rad * am, ur = 0.45 * L.size * am;
        if (L.special) {                            // level 10: one wheel - the whole ring hits
          near(S, h.x, h.y, R + ur, function (m, dx, dy) { var d = Math.sqrt(dx * dx + dy * dy); if (Math.abs(d - R) <= ur + m.r && !(m._hitBy && m._hitBy[key] > S.t)) { (m._hitBy || (m._hitBy = {}))[key] = S.t + 0.35; hit(S, m, heroDmg(S, L.dmg), fk, 1.5); } });
          break;
        }
        for (var i = 0; i < n; i++) {
          var a = st.a + i * Math.PI * 2 / n, ox = h.x + Math.cos(a) * R, oy = h.y + Math.sin(a) * R;
          near(S, ox, oy, ur, function (m) { if (!(m._hitBy && m._hitBy[key] > S.t)) { (m._hitBy || (m._hitBy = {}))[key] = S.t + 0.5; hit(S, m, heroDmg(S, L.dmg), fk, 1); } });
        }
        break;
      }
      case "pulse": {
        st.t -= dt; if (st.t > 0) break; st.t = L.cd * cm;
        for (var k = 0; k < L.rings; k++) S.zones.push({ kind: "ring", key: key, x: h.x, y: h.y, r0: 0.3, r1: L.rad * am * (1 + k * 0.35), t: 0, life: 0.45 + k * 0.15, delay: k * 0.2, dmg: heroDmg(S, L.dmg), fk: fk, fp: L.fx || 1, hit: {} });
        break;
      }
      case "trail": {
        st.t -= dt; if (st.t > 0) break; st.t = 0.25;
        if (h.mvx || h.mvy) {
          S.zones.push({ kind: "puddle", key: key, x: h.x, y: h.y, r: L.w * am, t: 0, life: L.life, tick: 0, dmg: heroDmg(S, L.dmg), fk: L.fx ? fk : "none", fp: L.fx || 1, ang: Math.atan2(h.diry, h.dirx) });
          if (L.split) S.zones.push({ kind: "puddle", key: key, x: h.x - h.diry * 1.2, y: h.y + h.dirx * 1.2, r: L.w * am, t: 0, life: L.life, tick: 0, dmg: heroDmg(S, L.dmg), fk: L.fx ? fk : "none", fp: L.fx || 1, ang: Math.atan2(h.diry, h.dirx) });
        }
        break;
      }
      case "rain": {
        st.t -= dt; if (st.t > 0) break; st.t = L.cd * cm;
        var nr = L.n + plenty(S);
        for (var j = 0; j < nr; j++) {
          var tgt = S.monsters.length ? S.monsters[(S.rng() * S.monsters.length) | 0] : null;
          var tx = tgt ? tgt.x : h.x + (S.rng() - 0.5) * 10, ty = tgt ? tgt.y : h.y + (S.rng() - 0.5) * 10;
          S.zones.push({ kind: "drop", key: key, x: tx, y: ty, r1: L.rad * am, t: 0, life: 0.15, delay: 0.5 + j * 0.08, dmg: heroDmg(S, L.dmg), fk: fk, fp: 1, hit: {} });
        }
        break;
      }
      case "shot": {
        st.t -= dt; if (st.t > 0) break; st.t = L.cd * cm;
        var ns = L.n + plenty(S), spread = 0.22;
        for (var q = 0; q < ns; q++) {
          var off = (q - (ns - 1) / 2) * spread, ca = Math.cos(off), sa = Math.sin(off);
          var vx = (h.dirx * ca - h.diry * sa) * L.spd, vy = (h.dirx * sa + h.diry * ca) * L.spd;
          S.shots.push({ key: key, x: h.x, y: h.y, vx: vx, vy: vy, r: 0.3 * L.size * am, life: 1.6, pierce: L.pierce, dmg: heroDmg(S, L.dmg), fk: fk, hit: {}, bounce: /bounce|chain/.test(row.fx) ? 2 : 0 });
        }
        break;
      }
      case "buddy": {                               // companions orbit loosely and strike the nearest enemy in range
        st.t -= dt; if (st.t > 0) break; st.t = L.cd * cm;
        for (var b = 0; b < L.n; b++) { var bt = nearest(S, h.x, h.y, L.range * am); if (bt) hit(S, bt, heroDmg(S, L.dmg), L.fx ? fk : "none", L.fx || 1); }
        break;
      }
      case "zone": {
        st.t -= dt; if (st.t > 0) break; st.t = L.tick;
        var zr = L.rad * am, zd = heroDmg(S, L.dmg);
        near(S, h.x, h.y, zr, function (m) { hit(S, m, zd, L.fx ? fk : "none", L.fx || 1); });
        if (fk === "heal") h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.002 * (L.fx || 1));
        break;
      }
      case "trigger": {                             // a small set of rules; the aura's fx word picks which
        st.t -= dt;
        var often = L.often || 1, P = L.p;
        if (fk === "guard") { if (st.t <= 0) { h.guard = Math.max(h.guard || 0, Math.round(P)); st.t = 8 / often; } }
        else if (fk === "heal" || fk === "speed") { if (!h._onKill) h._onKill = function () { h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.004 * P); h.haste = Math.max(h.haste || 0, 1.0 * (L.dur || 1)); }; }
        else if (fk === "vuln") { if (st.t <= 0) { var mk = nearest(S, h.x, h.y, 9 * (L.area || 1)); if (mk) mk.vuln = 3 * (L.dur || 1) * (L.special ? 2 : 1); st.t = 3 / often; } }
        else if (fk === "dot" || fk === "knock") { h.thorns = 0.5 * P; }
        else if (st.t <= 0) { near(S, h.x, h.y, 3 * (L.area || 1), function (m) { hit(S, m, heroDmg(S, 0.4 * P), fk, P); }); st.t = 4 / often; }
        break;
      }
    }
  }

  /* ---- the ultimate: one press, a cone the way you move (the hero's own ult art comes later) ------------------------------------ */
  function ult(S) {
    var h = S.hero; if (h.ult < h.ultMax) return false;
    h.ult = 0;
    if (h.ultImmune > 0) {
      h.iframes = Math.max(h.iframes, h.ultImmune);
      S.fx.push({ kind: "ult", x: h.x, y: h.y, t: 0, life: h.ultImmune, immune: h.ultImmune, seq: S.fxN = (S.fxN | 0) + 1 });
      return true;
    }
    if (h.ultHive) {
      launchHive(S, h.ultHive);
      S.fx.push({ kind: "ult", x: h.x, y: h.y, t: 0, life: 0.6, healed: true, hive: true, seq: S.fxN = (S.fxN | 0) + 1 });
      return true;
    }
    if (h.ultRewind > 0) {
      var oldHp = h.hpHistory && h.hpHistory[0];
      if (oldHp > h.hp) h.hp = Math.min(h.maxHp, oldHp);
      S.fx.push({ kind: "ult", x: h.x, y: h.y, t: 0, life: 0.6, healed: true, seq: S.fxN = (S.fxN | 0) + 1 });
      return true;
    }
    if (h.ultChoir) {
      var choir = h.ultChoir, center = nearest(S, h.x, h.y, Math.hypot(VIEW.w, VIEW.h) / 2) || h;
      S.zones.push({ kind: "choir", x: center.x, y: center.y, r: choir.radius, t: 0, life: choir.dur,
        nextPulse: S.t, remaining: Math.ceil(choir.dur / choir.interval), interval: choir.interval, silence: choir.silence, healScale: choir.healScale });
      S.fx.push({ kind: "ult", x: center.x, y: center.y, sx: h.x, sy: h.y, target: { x: center.x, y: center.y },
        t: 0, life: choir.dur, choir: choir.dur, healed: true, artExtent: choir.radius * 2, seq: S.fxN = (S.fxN | 0) + 1 });
      return true;
    }
    if (h.ultSupport) {
      var support = h.ultSupport;
      SKILL_KINDS.heal(S, { power: (support.healPct || 0) + h.atk * (support.healScale || 0) / h.maxHp }, h);
      if (support.energy) h.ult = Math.min(h.ultMax, h.ult + support.energy);
      if (support.attackRate) {
        SKILL_KINDS.attackRate(S, { power: support.attackRate, dur: support.dur }, h);
        if (support.castHaste) {
          h.castRateUntil = S.t + support.dur;
          h.castRateMul = support.attackRate;
        }
      }
      if (support.damageRate) SKILL_KINDS.damageBuff(S, { power: support.damageRate, dur: support.dur }, h);
      if (support.shieldPct) {
        h.supportShield = h.maxHp * support.shieldPct;
        h.supportShieldUntil = S.t + support.dur;
      }
      if (support.weakenPct || support.sleep) S.monsters.forEach(function (m) {
        if (m.hp <= 0) return;
        if (support.weakenPct) { m.weakenedPct = support.weakenPct; m.weakenedUntil = S.t + support.dur; }
        if (support.sleep && m.type !== "boss") {
          m.sleepT = Math.max(m.sleepT || 0, support.sleep);
          m.slowT = Math.max(m.slowT || 0, support.slow);
        }
      });
      if (support.globalDamageScale) {
        var damage = h.atk * support.globalDamageScale;
        S.monsters.forEach(function (m) { hit(S, m, damage, "none", 1, "ult"); });
      }
      S.fx.push({ kind: "ult", x: h.x, y: h.y, t: 0, life: 0.6, healed: true, seq: S.fxN = (S.fxN | 0) + 1 });
      return true;
    }
    if (h.ultLastStand) {
      var stand = h.ultLastStand, missing = 1 - clamp(h.hp / h.maxHp, 0, 1);
      var band = Math.min(19, Math.floor(missing * 20 + 1e-9));
      SKILL_KINDS.heal(S, { power: stand.healing[band] }, h);
      SKILL_KINDS.mitigate(S, { power: stand.taken, dur: stand.dur }, h);
      SKILL_KINDS.lifeSteal(S, { power: stand.lifeSteal, dur: stand.dur }, h);
      S.fx.push({ kind: "ult", x: h.x, y: h.y, t: 0, life: 0.6, healed: true, seq: S.fxN = (S.fxN | 0) + 1 });
      return true;
    }
    if (h.ultHeal) {
      startHealingPulses(S, h.ultHeal.initial, h.ultHeal.pulse, h.ultHeal.seconds);
      S.fx.push({ kind: "ult", x: h.x, y: h.y, t: 0, life: 0.6, healed: true, seq: S.fxN = (S.fxN | 0) + 1 });
      return true;
    }
    if (h.ultSummon) { SKILL_KINDS.summon(S, h.ultSummon, h); S.fx.push({ kind: "ult", x: h.x, y: h.y, dx: h.dirx, dy: h.diry, t: 0, life: 0.6, seq: S.fxN = (S.fxN | 0) + 1, summon: 1 }); return true; }
    var R = ULT_REACH * areaMul(S), cosHalf = Math.cos(Math.PI / 3), d = heroDmg(S, 6), target = null;
    near(S, h.x, h.y, R, function (m, dx, dy) { var l = Math.sqrt(dx * dx + dy * dy) || 1; if ((dx * h.dirx + dy * h.diry) / l >= cosHalf) {
      target = nearerContact(target, m, h.x, h.y);
      hit(S, m, d, "knock", 2, "ult");
    } });
    S.fx.push({ kind: "ult", x: h.x, y: h.y, dx: h.dirx, dy: h.diry, target: target, artExtent: R, t: 0, life: 0.6, seq: S.fxN = (S.fxN | 0) + 1 });
    echo(S, function () { var dd = heroDmg(S, 6); near(S, h.x, h.y, R, function (m, dx, dy) { var l = Math.sqrt(dx * dx + dy * dy) || 1; if ((dx * h.dirx + dy * h.diry) / l >= cosHalf) hit(S, m, dd, "knock", 2); });
      S.fx.push({ kind: "ult", x: h.x, y: h.y, dx: h.dirx, dy: h.diry, t: 0, life: 0.6, echo: 1 }); });
    return true;
  }

  /* ---- the hero's own skills: buttons, each on its own cooldown ----------------------------------------------------------------
   * kit row: { key, name, kind, cd (s), power, dur (s) }. The kind says what the press does; the hero's own spell art plays on top.
   *   heal  - restore power x max HP          (Linnet: Mending Stitch)
   *   mitigate - multiply incoming damage by power for dur s.
   *   ward  - for dur s her HP cannot drop below 1   (Linnet: Reinforced Seam - "can't drop below 1 HP")
   *   nova  - power x attack to everything within 4 m, knocked back
   *   bolt  - a piercing bolt the way you move, power x attack
   *   dash  - power metres the way you move, untouchable for 0.3 s, then a 2.5x strike within 2.2 m of where you land (31 Oct)
   *   chain - (26 Oct, Fritz's Chain Lightning) strikes the nearest enemy within 10 m, then jumps `jumps` times to the next nearest
   *           within 5 m, 20% less each jump
   *   summon- (26 Oct, Hurne / Aldren / Zahri) `n` allies (`unit` = their sheet) for dur s: they chase the nearest enemy and strike it
   *           for power x attack every 0.8 s, and follow you when nothing is near
   * fk / fp: what each hit does besides damage (the spell's own effect from the game: stun, slow, pull, dot, vuln, knock) and how hard */
  var FKS = { none: 1, knock: 1, pull: 1, stun: 1, slow: 1, dot: 1, vuln: 1 };
  function nearerContact(target, monster, x, y) {
    var distance = (monster.x - x) ** 2 + (monster.y - y) ** 2;
    if (target && (distance > target.distance || (distance === target.distance && monster.id >= target.id))) return target;
    return { id: monster.id, x: monster.x, y: monster.y, r: monster.r, distance: distance };
  }
  function launchHive(S, config) {
    var h = S.hero, pool = h.hiveBees || (h.hiveBees = []);
    var targets = [null].concat(S.monsters.filter(function (m) { return m.hp > 0; }));
    for (var i = 0; i < config.count; i++) {
      var target = targets[i % targets.length], point = target || h;
      var launch = S.t + config.hold + i * (0.9 / config.count);
      pool.push({ target: target, slot: i, sx: h.x, sy: h.y, launch: launch, start: S.t,
        land: launch + Math.max(0.35, Math.hypot(point.x - h.x, point.y - h.y) / 11),
        damage: h.atk * config.damage, heal: h.atk * config.heal / h.maxHp + config.healPct });
    }
  }
  function hiveStep(S) {
    var h = S.hero, pool = h.hiveBees;
    if (!pool || !pool.length) return;
    for (var i = pool.length - 1; i >= 0; i--) {
      var bee = pool[i];
      if (S.t + 1e-9 < bee.land) continue;
      if (!bee.target) SKILL_KINDS.heal(S, { power: bee.heal }, h);
      else if (bee.target.hp > 0 && S.monsters.includes(bee.target)) hit(S, bee.target, bee.damage, "none", 1, "ult");
      pool.splice(i, 1);
    }
  }
  function startHealingPulses(S, initial, pulse, seconds) {
    SKILL_KINDS.heal(S, { power: initial }, S.hero);
    S.hero.healingPulses = { pulseAt: S.t + 1, remaining: seconds, power: pulse };
  }
  function monsterDamage(S, monster) {
    return monster.dmg * (S.t + 1e-9 < monster.weakenedUntil ? 1 - monster.weakenedPct : 1);
  }
  function counterStrike(S, stance, source) {
    if (!source || source.hp <= 0) return;
    var h = S.hero;
    if (stance.blink) {
      var dir = source.x >= h.x ? 1 : -1, oldX = h.x, oldY = h.y;
      h.x = source.x + dir * ((source.r || 0.6) + 0.45); h.y = source.y;
      h.dirx = -dir; h.diry = 0;
      S.fx.push({ kind: "dash", key: stance.key, x: oldX, y: oldY, tx: h.x, ty: h.y, t: 0, life: 0.35 });
    }
    hit(S, source, heroDmg(S, stance.power), stance.frost ? "slow" : "none", 1.2, stance.key);
  }
  function consumeCounter(S, source) {
    var stance = S.hero.counter;
    if (!stance || S.t + 1e-9 >= stance.until) return false;
    S.hero.counter = null;
    counterStrike(S, stance, source);
    return true;
  }
  var SKILL_KINDS = {
    heal: function (S, k, h) { h.hp = Math.min(h.maxHp, h.hp + h.maxHp * k.power); },
    ward: function (S, k, h) { h.wardT = Math.max(h.wardT, k.dur || 4); },
    mitigate: function (S, k, h) { h.mitigationUntil = S.t + k.dur; h.mitigationMul = clamp(k.power, 0, 1); },
    attackRate: function (S, k, h) { h.attackRateUntil = S.t + k.dur; h.attackRateMul = Math.max(1, k.power); },
    damageBuff: function (S, k, h) { h.damageBuffUntil = S.t + k.dur; h.damageBuffMul = Math.max(1, k.power); },
    taunt: function (S, k, h) {
      // Spire enemies already focus the hero. Keep the protection and on-hit recovery from the kit.
      SKILL_KINDS.mitigate(S, k, h);
      h.tauntHealUntil = S.t + k.dur;
      h.tauntHeal = k.hitHeal;
    },
    rally: function (S, k, h) {
      SKILL_KINDS.mitigate(S, k, h);
      SKILL_KINDS.attackRate(S, { power: k.attackRate, dur: k.dur }, h);
    },
    energyGift: function (S, k, h) {
      h.ult = Math.min(h.ultMax, h.ult + k.power);
      SKILL_KINDS.damageBuff(S, { power: k.damageRate, dur: k.dur }, h);
    },
    nectar: function (S, k, h) {
      // Spire uses one normalized power budget for attack and ability effects.
      startHealingPulses(S, k.power + 2 * h.atk / h.maxHp, k.regenPct + 0.4 * h.atk / h.maxHp, k.dur);
    },
    incense: function (S, k, h) {
      near(S, h.x, h.y, k.radius, function (m) {
        m.weakenedPct = k.power;
        m.weakenedUntil = S.t + k.dur;
      });
      SKILL_KINDS.heal(S, { power: h.atk * k.healScale / h.maxHp }, h);
    },
    counter: function (S, k, h) {
      SKILL_KINDS.mitigate(S, { power: k.guardRate, dur: k.dur }, h);
      h.counter = { until: S.t + k.dur, power: k.power, key: k.key, frost: k.frostCounter, blink: k.blinkCounter };
    },
    lifeSteal: function (S, k, h) {
      h.lifeStealUntil = S.t + k.dur;
      h.lifeStealBuff = k.power;
      if (k.attackRate > 1) SKILL_KINDS.attackRate(S, { power: k.attackRate, dur: k.dur }, h);
      if (k.critBonus > 0) { h.critBuffUntil = S.t + k.dur; h.critBuff = k.critBonus; }
    },
    nova: function (S, k, h) {
      var d = heroDmg(S, k.power), target = null;
      near(S, h.x, h.y, NOVA_RADIUS * areaMul(S), function (m) {
        target = nearerContact(target, m, h.x, h.y);
        hit(S, m, d, k.fk || "knock", k.fp || 1.5, k.key);
      });
      return target;
    },
    bolt: function (S, k, h) {
      var shot = { key: k.key, x: h.x, y: h.y, vx: h.dirx * 18, vy: h.diry * 18, r: 0.6 * areaMul(S), life: 1.0, pierce: 99, dmg: heroDmg(S, k.power), fk: k.fk || "none", fp: k.fp || 1, hit: {}, bounce: 0 };
      S.shots.push(shot);
      return shot;
    },
    // Preserve the original dash and landing strike. Record a target from the same hits for spell art.
    dash: function (S, k, h) {
      var sx = h.x, sy = h.y, target = null;
      h.x += h.dirx * k.power; h.y += h.diry * k.power; h.iframes = Math.max(h.iframes, 0.3);
      var d = heroDmg(S, 2.5);
      near(S, h.x, h.y, DASH_STRIKE_RADIUS * areaMul(S), function (m) {
        target = nearerContact(target, m, sx, sy);
        hit(S, m, d, k.fk || "knock", k.fp || 1, k.key);
      });
      return target;
    },
    chain: function (S, k, h) {
      var d = heroDmg(S, k.power), fx = h.x, fy = h.y, m = nearest(S, h.x, h.y, 10), seen = {};
      for (var j = 0; m && j <= (k.jumps || 4); j++) {
        seen[m.id] = 1; hit(S, m, d, k.fk || "stun", k.fp || 0.8, k.key);
        S.fx.push({ kind: "bolt2", key: k.key, x: fx, y: fy, tx: m.x, ty: m.y, t: 0, life: 0.25 });
        fx = m.x; fy = m.y; d *= 0.8; var nx = null, bd = 1e18;
        near(S, m.x, m.y, 5 * areaMul(S), function (q, dx, dy) { if (seen[q.id]) return; var dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; nx = q; } });
        m = nx;
      }
    },
    summon: function (S, k, h) {
      S.allies = S.allies || []; var n = k.n || 1, L = k.dur || 12;
      for (var i = 0; i < n; i++) { var a = i * 2 * Math.PI / n + 0.4;
        S.allies.push({ id: S.allyN = (S.allyN | 0) + 1, unit: k.unit, x: h.x + Math.cos(a) * 1.4, y: h.y + Math.sin(a) * 1.4, life: L, max: L, rise: 0.5, atkT: 0.6, hitT: 0, mul: k.power, vx: 0 }); }
      while (S.allies.length > 8) S.allies.shift();
    },
  };
  // summoned allies (see summon above): rise, then chase + strike, or follow the hero
  function allyStep(S, dt) {
    var A = S.allies, h = S.hero; if (!A || !A.length) return;
    for (var i = A.length - 1; i >= 0; i--) { var al = A[i]; al.life -= dt; if (al.life <= 0) { A.splice(i, 1); continue; }
      if (al.rise > 0) { al.rise -= dt; continue; }
      al.atkT -= dt; if (al.hitT > 0) al.hitT -= dt;
      var hx = h.x - al.x, hy = h.y - al.y, hd = Math.sqrt(hx * hx + hy * hy) || 1;
      if (hd > 20) { al.x = h.x - h.dirx * 1.4; al.y = h.y - h.diry * 1.4; continue; }       // left far behind: back at your side
      var tg = nearest(S, al.x, al.y, 12);
      if (!tg) { if (hd > 2.5) { al.x += hx / hd * 5 * dt; al.y += hy / hd * 5 * dt; al.vx = hx; } else al.vx = 0; continue; }
      var ex = tg.x - al.x, ey = tg.y - al.y, ed = Math.sqrt(ex * ex + ey * ey) || 1, reach = (tg.r || 0.5) + 0.9;
      if (ed > reach) { al.x += ex / ed * 5.5 * dt; al.y += ey / ed * 5.5 * dt; al.vx = ex; }
      else { al.vx = 0; al.face = ex; if (al.atkT <= 0) { al.atkT = 0.8; al.hitT = 0.4; hit(S, tg, heroDmg(S, al.mul), "none", 1, "ally"); } }
    }
  }
  function useSkill(S, i) {
    var h = S.hero, k = h.kit[i | 0]; if (!k || k.cdLeft > 0) return false;
    var sx = h.x, sy = h.y, dx = h.dirx, dy = h.diry, seq = S.fxN = (S.fxN | 0) + 1;
    var target = SKILL_KINDS[k.kind](S, k, h); k.cdLeft = k.cd * cdMul(S);
    if (k.kind === "bolt") { target.castSeq = seq; target = null; }
    // a leap/jump (dash): each clone leaps to the enemy nearest IT and lands a strike there (Phil 24 Oct)
    if (k.kind === "dash") echo(S, function (c) { var m = nearest(S, c.x, c.y, 10); if (!m) return; S.fx.push({ kind: "dash", key: "shadow-clone", x: c.x, y: c.y, tx: m.x, ty: m.y, t: 0, life: 0.3, echo: 1 });
      c.x = m.x; c.y = m.y; var d = heroDmg(S, 2); near(S, c.x, c.y, 1.8 * areaMul(S), function (q) { hit(S, q, d, "knock", 1); }); });
    if (k.kind === "nova" || k.kind === "bolt") echo(S, function () { SKILL_KINDS[k.kind](S, k, h); S.fx.push({ kind: "cast", key: k.key, slot: i | 0, x: h.x, y: h.y, t: 0, life: 0.5, echo: 1 }); });
    var artExtent = k.kind === "nova" ? NOVA_RADIUS * 2 * areaMul(S) : k.kind === "dash" ? DASH_STRIKE_RADIUS * 2 * areaMul(S) : null;
    S.fx.push({ kind: "cast", key: k.key, slot: i | 0, x: h.x, y: h.y, sx: sx, sy: sy, dx: dx, dy: dy, t: 0, life: 0.5, seq: seq, target: target, artExtent: artExtent });
    return true;
  }

  /* ---- level-ups: 3 picks from what can still grow --------------------------------------------------------------------------- */
  function offers(S) {
    var h = S.hero, pool = [];
    var nA = Object.keys(h.auras).length, nP = Object.keys(h.passives).length;
    S.aurasTable.forEach(function (a) { var l = h.auras[a.key] | 0; if (l > 0 && l < AURA_MAX) pool.push({ t: "aura", key: a.key, to: l + 1, w: 3 }); else if (!l && nA < SLOTS.aura) pool.push({ t: "aura", key: a.key, to: 1, w: 2 }); });
    Object.keys(PASSIVES).forEach(function (k) { var l = h.passives[k] | 0; if (l > 0 && l < PASSIVE_MAX) pool.push({ t: "passive", key: k, to: l + 1, w: 2 }); else if (!l && nP < SLOTS.passive) pool.push({ t: "passive", key: k, to: 1, w: 1 }); });
    var out = [];
    while (out.length < 3 && pool.length) {
      var tw = 0; for (var i = 0; i < pool.length; i++) tw += pool[i].w;
      var r = S.rng() * tw, j = 0; for (; j < pool.length; j++) { r -= pool[j].w; if (r <= 0) break; }
      out.push(pool.splice(Math.min(j, pool.length - 1), 1)[0]);
    }
    if (!out.length) out.push({ t: "heal", key: "heal", to: 0 });
    return out.map(function (o) { return { t: o.t, key: o.key, to: o.to }; });
  }
  function choose(S, idx) {
    if (!S.choice) return false;
    var o = S.choice[clamp(idx | 0, 0, S.choice.length - 1)], h = S.hero;
    if (o.t === "aura") h.auras[o.key] = o.to;
    else if (o.t === "passive") { h.passives[o.key] = o.to; h.maxHp = h.baseHp * (1 + pas(S, "vigor")); }
    else h.hp = h.maxHp;
    S.choice = null;
    return true;
  }

  /* ---- spawning ------------------------------------------------------------------------------------------------------------------ */
  function spawn(S, type, o) {
    o = o || {};
    if (S.monsters.length >= HARD_MAX && type !== "boss") return null;
    var base = MONSTERS[type], sc = stageScale(S.stage) * (type === "boss" ? 1 : clockScale(S.t)) * (o.hpMul || 1);
    // a point on a frame 1-4 m outside the view, edges picked by length so the horde comes evenly from all round
    var hx = VIEW.w / 2 + 1 + S.rng() * 3, hy = VIEW.h / 2 + 1 + S.rng() * 3, u = S.rng() * 2 * (hx + hy), ox, oy;
    if (u < hx) { ox = -hx + 2 * u; oy = -hy; } else if (u < 2 * hx) { ox = -hx + 2 * (u - hx); oy = hy; }
    else if (u < 2 * hx + hy) { ox = -hx; oy = -hy + 2 * (u - 2 * hx); } else { ox = hx; oy = -hy + 2 * (u - 2 * hx - hy); }
    // AHEAD: while the hero moves, 2 in 3 spawns come from the side it is heading to, so the horde meets it instead of trailing
    var h = S.hero; if ((h.mvx || h.mvy) && S.rng() < 0.67 && ox * h.dirx + oy * h.diry < 0) { ox = -ox; oy = -oy; }
    if (o.x != null) { ox = o.x - S.hero.x; oy = o.y - S.hero.y; }
    var ro = roster(S.stage), pool = ro[o.big ? "big" : type] || ro.swarmer;
    var m = { id: S.nextId++, type: type, x: S.hero.x + ox, y: S.hero.y + oy, hp: base.hp * sc, maxHp: base.hp * sc,
              dmg: base.dmg * Math.sqrt(sc), spd: base.spd, r: base.r * (o.rMul || 1), skin: pool[Math.floor(S.rng() * pool.length)] };
    if (o.vx != null) { m.vx = o.vx; m.vy = o.vy; m.life = o.life; }      // a swarm member: flies straight, then leaves
    else if (o.life != null) m.life = o.life;                          // a wall member: chases, then fades when the event ends
    if (o.ev) m.ev = 1;
    if (o.wb) m.wb = 1;
    if (type === "caster" || type === "boss") m.cdT = 1.5 + S.rng() * 2;
    S.monsters.push(m);
    if (type === "boss") S.boss = m;
    return m;
  }
  // map events (outside the wave count, may go past 300)
  function swarm(S) {        // a tight pack of 14 runners that sweeps straight across the screen, aimed at where the hero is now
    var h = S.hero, a = S.rng() * Math.PI * 2, R = VIEW.w / 2 + 3, sx = h.x + Math.cos(a) * R, sy = h.y + Math.sin(a) * R * VIEW.h / VIEW.w;
    var dx = h.x - sx, dy = h.y - sy, dl = Math.sqrt(dx * dx + dy * dy) || 1, px = -dy / dl, py = dx / dl;
    for (var i = 0; i < 14; i++) { var k = (i % 7) - 3, row = Math.floor(i / 7);
      spawn(S, "runner", { x: sx + px * k * 0.9 - dx / dl * row * 0.9, y: sy + py * k * 0.9 - dy / dl * row * 0.9, vx: dx / dl * 7, vy: dy / dl * 7, life: (2 * R) / 7 + 1, ev: 1 }); }
  }
  function wallRing(S, dur) {  // a ring of 36 walls round the hero, on screen, closing in; gone when the event ends
    var h = S.hero, R = VIEW.h / 2 - 2;
    for (var i = 0; i < 36; i++) { var a = i / 36 * Math.PI * 2; spawn(S, "wall", { x: h.x + Math.cos(a) * R, y: h.y + Math.sin(a) * R, life: dur, ev: 1 }); }
  }
  function spawnStep(S, dt) {
    if (S.noSpawn) return;                                                                    // tests: a quiet field
    var wi = waveIndex(S.t), W = WAVES[wi], w0 = Math.floor(S.t / 60) * 60;
    if (wi !== S._wave || w0 !== S._waveAt) {                                                  // a new minute: its boss, its events
      S._wave = wi; S._waveAt = w0; S._evDone = 0; S._waveT = 0;
      if (S.t < TICK) {                                   // the opening batch ON screen (the genre spawns one on entry): no dead first 12 s
        for (var ib = 0; ib < W.min; ib++) { var ab = ib / W.min * Math.PI * 2 + S.rng() * 0.3; spawn(S, W.ty[ib % W.ty.length], { x: S.hero.x + Math.cos(ab) * 12, y: S.hero.y + Math.sin(ab) * 12 * 0.8 }); }
        S._waveT = W.iv;                                  // the batch IS this interval's top-up
      }
      if (W.boss === "elite") spawn(S, "elite", { wb: 1 });                                     // wave bosses sit outside the 300
      else if (W.boss === "big") spawn(S, "elite", { hpMul: 3, rMul: 1.35, wb: 1, big: 1 });
    }
    // the wave: every iv seconds, top up to min, or add one of each type
    S._waveT -= dt;
    if (S._waveT <= 0) {
      S._waveT += W.iv;
      var min = Math.min(MAX_MONSTERS, Math.round(W.min * (1 + (S.stage - 1) * 0.05))), alive = 0;
      for (var i = 0; i < S.monsters.length; i++) if (!S.monsters[i].ev && !S.monsters[i].wb && S.monsters[i].type !== "boss") alive++;
      if (alive < MAX_MONSTERS) {
        if (alive < min) for (var n = alive; n < min; n++) spawn(S, W.ty[n % W.ty.length]);
        else for (var j = 0; j < W.ty.length && alive + j < MAX_MONSTERS; j++) spawn(S, W.ty[j]);
      }
    }
    // map events: n repeats spread over the minute (from :05), each with chance p
    if (W.ev) { var due = 5 + S._evDone * (50 / W.ev.n);
      if (S._evDone < W.ev.n && S.t - w0 >= due) { S._evDone++; if (S.rng() < W.ev.p) { if (W.ev.k === "swarm") swarm(S); else wallRing(S, W.ev.dur || 20); } } }
    if (S.mode === "story" && !S.bossSpawned && S.t >= STORY_SECONDS) { S.bossSpawned = true; spawn(S, "boss"); }
  }

  /* ---- one fixed tick -------------------------------------------------------------------------------------------------------------
   * input: { mx, my } joystick (-1..1), ult: true on the tick it is pressed, skill: kit slot pressed this tick,
   * pick: index when a level-up is open.
   * Every call is recorded in S.inputs as compact changes, so a replay feeds the same values on the same ticks. */
  function record(S, input) {
    var last = S._lastIn || { mx: 0, my: 0 };
    var qx = Math.round(clamp(+input.mx || 0, -1, 1) * 100), qy = Math.round(clamp(+input.my || 0, -1, 1) * 100);
    if (qx !== last.mx || qy !== last.my) { S.inputs.push([S.tick, "m", qx, qy]); S._lastIn = { mx: qx, my: qy }; }
    if (input.ult) S.inputs.push([S.tick, "u"]);
    if (input.skill != null && !S.choice) S.inputs.push([S.tick, "s", input.skill | 0]);
    if (input.pick != null && S.choice) S.inputs.push([S.tick, "c", input.pick | 0]);
    if (input.reroll && S.choice && (S.rerolls | 0) > 0) S.inputs.push([S.tick, "r"]);
    return { mx: qx / 100, my: qy / 100 };
  }
  // Windups are simulation state, not animation timers. The aim locks when
  // its projected lane appears, and neither a frozen nor a stunned enemy
  // can finish an attack after its tell vanished.
  function cancelCast(m) {
    if (!m.cast) return;
    m.cast = null;
    m.cdT = Math.max(m.cdT || 0, 0.3);
  }
  function brukkCastStep(S, m, h, dt, taken) {
    if (m.strike) return;
    var cast = m.cast;
    if (cast && !cast.kind) { cancelCast(m); return; }
    if (!cast) {
      if (m.cdT > 0 || m.castRecovery > 0) return;
      var dx = h.x - m.x, dy = h.y - m.y, distance = Math.hypot(dx, dy);
      var anvilReady = S.t >= (m.anvilReady || 0), chainReady = S.t >= (m.chainReady || 0);
      var kind = anvilReady && distance <= 6 ? "anvil" : chainReady && distance > 4 && distance <= BRUKK.chainRange ? "chain" : null;
      if (!kind) return;
      var wind = kind === "anvil" ? BRUKK.anvilWind : BRUKK.chainWind;
      m.cast = { kind: kind, x: h.x, y: h.y, fromX: m.x, fromY: m.y, angle: Math.atan2(dy, dx), left: wind, wind: wind };
      return;
    }
    cast.left = Math.max(0, cast.left - dt);
    if (cast.left > 1e-9) return;
    m.cast = null;
    m.facingCast = cast.angle;
    m.castRecovery = m.castRecoveryMax = cast.kind === "anvil" ? BRUKK.anvilLife : BRUKK.chainTime;
    m.cdT = 2;
    if (cast.kind === "anvil") {
      m.anvilReady = S.t + BRUKK.anvilCd;
      S.fx.push({ kind: "brukk-anvil", x: cast.x, y: cast.y, t: 0, life: BRUKK.anvilLife });
      if (Math.hypot(h.x - cast.x, h.y - cast.y) > BRUKK.anvilRadius || h.iframes > 0 || consumeCounter(S, m)) return;
      if (h.guard > 0) { h.guard--; h.iframes = 0.4; return; }
      var damage = absorb(S, monsterDamage(S, m) * 2 * taken * (1 - (h.domeDR || 0)));
      h.hp -= damage;
      if (h.wardT > 0 && h.hp < 1) h.hp = 1;
      h.iframes = 0.5;
      S.taken += damage;
      S._hurt.push(m);
      h.brukkStunUntil = S.t + BRUKK.anvilStun;
      h.swing = null;
      return;
    }
    m.chainReady = S.t + BRUKK.chainCd;
    var ux = Math.cos(cast.angle), uy = Math.sin(cast.angle);
    var caught = segDist(h.x, h.y, cast.fromX, cast.fromY, cast.angle, BRUKK.chainRange) <= BRUKK.chainWidth;
    S.fx.push({ kind: "brukk-chain", ownerId: m.id, x: cast.fromX, y: cast.fromY,
      tx: caught ? h.x : cast.fromX + ux * BRUKK.chainRange,
      ty: caught ? h.y : cast.fromY + uy * BRUKK.chainRange, caught: caught, t: 0, life: caught ? BRUKK.chainTime : 0.35 });
    if (caught) {
      h.brukkPull = { ownerId: m.id, x: m.x + ux * (m.r + 0.55), y: m.y + uy * (m.r + 0.55), end: S.t + BRUKK.chainTime };
      h.swing = null;
    }
  }
  function enemyCastStep(S, m, h, dt, taken) {
    if (m.cdT == null) return;
    var boss = m.type === "boss", wind = boss ? CAST.bossWindup : CAST.windup;
    m.cdT -= dt;
    if (S.t + 1e-9 < m.silencedUntil) { if (m.cast) cancelCast(m); return; }
    if (boss && m.skin === "brukk") return brukkCastStep(S, m, h, dt, taken);
    if (m.cast) {
      m.cast.left = Math.max(0, m.cast.left - dt);
      if (m.cast.left > 1e-9) return;
      var aim = m.cast.angle, n = boss ? 5 : 1;
      for (var q = 0; q < n && S.eshots.length < CAST.maxShots; q++) {
        var aq = aim + (q - (n - 1) / 2) * CAST.fanAngle;
        S.eshots.push({ x: m.x, y: m.y, vx: Math.cos(aq) * CAST.speed, vy: Math.sin(aq) * CAST.speed,
          r: CAST.r * (boss ? 1.6 : 1), life: CAST.life * (boss ? 1.6 : 1),
          dmg: monsterDamage(S, m) * CAST.dmgMul, ownerId: m.id, skin: m.skin, boss: boss });
      }
      m.facingCast = aim; m.cast = null; m.castRecovery = CAST.recovery;
      m.cdT = boss ? 4 : CAST.cd + S.rng() * CAST.cdRand;
      return;
    }
    var dx = h.x - m.x, dy = h.y - m.y, range = boss ? 16 : CAST.range + 1.5;
    if (m.cdT <= wind && S.eshots.length < CAST.maxShots && dx * dx + dy * dy <= range * range) {
      m.cast = { angle: Math.atan2(dy, dx), left: wind, wind: wind };
    }
  }

  function step(S, input) {
    if (S.ended) return S;
    input = input || {};
    var mv = record(S, input), h = S.hero, dt = TICK;
    if (!S.choice && (S.picksDue | 0) > 0) { S.picksDue--; S.choice = offers(S); }            // v1533 Head Start: the starting levels' picks
    if (S.choice) { if (input.reroll && (S.rerolls | 0) > 0) { S.rerolls--; S.choice = offers(S); } else if (input.pick != null) choose(S, input.pick); S.tick++; return S; }     // the run pauses while a pick is open (v1533: a Run Upgrade re-roll redraws it)
    // move + facing (aim = the way you move; standing still keeps the last facing)
    var ml = Math.sqrt(mv.mx * mv.mx + mv.my * mv.my);
    h.mvx = 0; h.mvy = 0;
    var pull = h.brukkPull;
    if (pull && !S.monsters.some(function (m) { return m.id === pull.ownerId && m.hp > 0; })) h.brukkPull = pull = null;
    var held = !!pull || S.t + 1e-9 < h.brukkStunUntil;
    if (pull) {
      var part = Math.min(1, dt / Math.max(dt, pull.end - S.t));
      h.x += (pull.x - h.x) * part;
      h.y += (pull.y - h.y) * part;
      if (part === 1) h.brukkPull = null;
    }
    if (!held && ml > 0.05) {
      var nx = mv.mx / Math.max(1, ml), ny = mv.my / Math.max(1, ml), sp = h.speed * (1 + pas(S, "swift")) * (1 + up(S, "swiftness")) * (h.haste > 0 ? 1.25 : 1);
      h.x += nx * sp * dt; h.y += ny * sp * dt; h.mvx = nx; h.mvy = ny; h.dirx = nx / (Math.min(1, ml) || 1); h.diry = ny / (Math.min(1, ml) || 1);
      var dl = Math.sqrt(h.dirx * h.dirx + h.diry * h.diry) || 1; h.dirx /= dl; h.diry /= dl;
    }
    if (h.haste > 0) h.haste -= dt;
    if (h.ultRewind > 0 && (h.nextHealthSample == null || S.t + 1e-9 >= h.nextHealthSample)) {
      var history = h.hpHistory || (h.hpHistory = []);
      history.push(h.hp);
      if (history.length > Math.ceil(h.ultRewind / 0.5)) history.shift();
      h.nextHealthSample = S.t + 0.5;
    }
    if (!held && input.ult) ult(S);
    var castRate = S.t + 1e-9 < h.castRateUntil ? h.castRateMul : 1;
    for (var ki = 0; ki < h.kit.length; ki++) if (h.kit[ki].cdLeft > 0) h.kit[ki].cdLeft = Math.max(0, h.kit[ki].cdLeft - dt * castRate);
    if (!held && input.skill != null) useSkill(S, input.skill);
    if (h.wardT > 0) h.wardT -= dt;
    spawnStep(S, dt);
    buildGrid(S);
    allyStep(S, dt);
    hiveStep(S);
    // auras
    var keys = Object.keys(h.auras).sort();
    S._hurtPrev = S._hurt || []; S._hurt = []; S._killsPrev = S._kills || []; S._kills = [];                // who hit the hero last tick (Thorn Hide lashes them)
    for (var i = 0; i < keys.length; i++) runAura(S, keys[i], h.auras[keys[i]], dt);
    // song notes (Song Notes): along a wavy line (or a spiral), each monster charmed once
    for (var ni = S.notes.length - 1; ni >= 0; ni--) { var nt = S.notes[ni]; nt.t += dt; if (nt.t >= nt.life) { S.notes.splice(ni, 1); continue; }
      var ds = nt.sp * nt.t, na = nt.ang + (nt.spiral ? nt.t * 1.6 : 0), wv = Math.sin(nt.t * nt.fq) * nt.amp;
      nt.x = nt.x0 + Math.cos(na) * ds - Math.sin(na) * wv; nt.y = nt.y0 + Math.sin(na) * ds + Math.cos(na) * wv;
      near(S, nt.x, nt.y, 0.6, function (m) { if (nt.hit[m.id] || m.type === "boss") return; nt.hit[m.id] = 1; hit(S, m, nt.dmg, "none"); m.charmT = Math.max(m.charmT || 0, nt.charm); }); }
    // rolling things (Boulder Roll): roll, grow, flatten each monster once, crumble at the end
    for (var ri = S.rollers.length - 1; ri >= 0; ri--) { var ro = S.rollers[ri]; ro.x += ro.vx * dt; ro.y += ro.vy * dt; ro.life -= dt; ro.r = Math.min(ro.rmax, ro.r + ro.grow * dt);
      near(S, ro.x, ro.y, ro.r, function (m) { if (ro.hit[m.id]) return; ro.hit[m.id] = 1; hit(S, m, ro.dmg, "none"); var vl = Math.sqrt(ro.vx * ro.vx + ro.vy * ro.vy) || 1; m.x += ro.vx / vl * 2.2; m.y += ro.vy / vl * 2.2; m.stunT = Math.max(m.stunT || 0, 0.3); });
      if (ro.life <= 0) { S.fx.push({ kind: "crumble", key: ro.key, x: ro.x, y: ro.y, r: ro.r, t: 0, life: 0.5 }); S.rollers.splice(ri, 1); } }
    // a base attack so a fresh hero is never helpless: a shot the way you move every 1.1 s
    var attackRate = S.t + 1e-9 < h.attackRateUntil ? h.attackRateMul : 1;
    S._baseT = (S._baseT || 0) - dt * attackRate;
    // a melee hero (the game's range under 60) swings instead (Phil 26 Oct: "Melee heroes in game should swing their weapon, punch, or stab"):
    // it waits for a monster inside its reach, faces it, and the blow lands 0.45 s into the 1.0 s swing (the Attack clip's contact) on every
    // monster in a 120-degree arc in front - 1.3x a shot's damage, as it has to stand in the horde to land it
    if (!held && h.melee) {
      var sw = h.swing; if (sw) { sw.t += dt * (sw.rate || 1);
        if (!sw.done && sw.t >= 0.45) { sw.done = true; var R = h.reach * areaMul(S), ca = Math.cos(sw.a), sa = Math.sin(sw.a);
          near(S, h.x, h.y, R + 0.5, function (m, dx, dy) { var d = Math.sqrt(dx * dx + dy * dy) || 1; if (d > 0.9 && (dx * ca + dy * sa) / d < 0.5) return; hit(S, m, heroDmg(S, 1.3), "none"); }); }
        if (sw.t >= 1.0) h.swing = null; }
      if (S._baseT <= 0 && !h.swing) { var tg = nearest(S, h.x, h.y, h.reach * areaMul(S) + 0.6);
        if (!tg) S._baseT = 0.1; else { S._baseT = 1.1 * cdMul(S); var ga = Math.atan2(tg.y - h.y, tg.x - h.x); h.swing = { a: ga, t: 0, done: false, rate: attackRate };
          S.fx.push({ kind: "swing", key: "_swing", x: h.x, y: h.y, dx: Math.cos(ga), dy: Math.sin(ga), t: 0, life: 1.0 / attackRate }); } }
    } else
    if (!held && !h.melee && S._baseT <= 0) { S._baseT = 1.1 * cdMul(S); var base = function () { S.shots.push({ key: "_base", x: h.x, y: h.y, vx: h.dirx * 13, vy: h.diry * 13, r: 0.3 * areaMul(S), life: 1.2, pierce: 0, dmg: heroDmg(S, 1.0), fk: "none", hit: {}, bounce: 0 }); };
      base(); echo(S, base); }
    // A fast shot cannot skip through a target, and the first target is
    // chosen by contact time rather than spatial-grid iteration order.
    shotStep(S, dt);
    // zones (rings, drops, puddles)
    for (var z = S.zones.length - 1; z >= 0; z--) {
      var zn = S.zones[z];
      if (zn.delay > 0) { zn.delay -= dt; continue; }
      zn.t += dt;
      if (zn.kind === "ripple") { var rq = zn.r0 + (zn.r1 - zn.r0) * Math.min(1, zn.t / zn.life); near(S, zn.x, zn.y, rq + 0.9, function (m, dx, dy) { if (!zn.hit[m.id] && Math.abs(Math.sqrt(dx * dx + dy * dy) - rq) <= m.r + 0.8) { zn.hit[m.id] = 1; hit(S, m, zn.dmg, zn.fk, zn.fp); } }); }
      else if (zn.kind === "crack") { var cl = zn.len * Math.min(1, zn.t / zn.grow); zn.tick -= dt; if (zn.tick <= 0 && zn.life > 1.5) { zn.tick = 0.5; zn.hit = {}; }
        near(S, zn.x + Math.cos(zn.ang) * cl / 2, zn.y + Math.sin(zn.ang) * cl / 2, cl / 2 + zn.w, function (m) { if (!zn.hit[m.id] && segDist(m.x, m.y, zn.x, zn.y, zn.ang, cl) <= zn.w + m.r) { zn.hit[m.id] = 1; hit(S, m, zn.dmg, zn.fk, 1.5); } }); }
      else if (zn.kind === "choir" && zn.remaining > 0 && S.t + 1e-9 >= zn.nextPulse) {
        zn.nextPulse += zn.interval; zn.remaining--;
        near(S, zn.x, zn.y, zn.r, function (m) {
          if (m.type !== "boss") m.silencedUntil = Math.max(m.silencedUntil || 0, S.t + zn.silence);
          SKILL_KINDS.heal(S, { power: Math.max(0, m.dmg) * zn.healScale / h.maxHp }, h);
        });
      }
      else if (zn.kind === "roar") { }
      else if (zn.kind === "ring") { var rr = zn.r0 + (zn.r1 - zn.r0) * Math.min(1, zn.t / zn.life); near(S, zn.x, zn.y, rr, function (m) { if (!zn.hit[m.id]) { zn.hit[m.id] = 1; hit(S, m, zn.dmg, zn.fk, zn.fp); } }); }
      else if (zn.kind === "drop") { if (!zn.done) { zn.done = true; near(S, zn.x, zn.y, zn.r1, function (m) { hit(S, m, zn.dmg, zn.fk, zn.fp); }); } }
      else if (zn.kind === "puddle") { zn.tick -= dt; if (zn.tick <= 0) { zn.tick = 0.5; near(S, zn.x, zn.y, zn.r, function (m) { hit(S, m, zn.dmg, zn.fk, zn.fp); }); } }
      if (zn.t >= zn.life) S.zones.splice(z, 1);
    }
    // monsters: chase, contact damage, status timers
    var armorDR = h.armor / (h.armor + 600), taken = Math.max(0.2, 1 - armorDR - pas(S, "plating"));
    if (S.t + 1e-9 < h.mitigationUntil) taken *= h.mitigationMul;
    for (var mi = S.monsters.length - 1; mi >= 0; mi--) {
      var m = S.monsters[mi];
      if (m.hp <= 0) { S.monsters.splice(mi, 1); continue; }
      if (m.dotT > 0) { m.dotT -= dt; m.hp -= m.dot * dt; S.dealt += m.dot * dt; if (m.hp <= 0) { kill(S, m); S.monsters.splice(mi, 1); continue; } }
      if (m.vuln > 0) m.vuln -= dt;
      if (m.strikeRecovery > 0) m.strikeRecovery = Math.max(0, m.strikeRecovery - dt);
      if (m.strike && (m.pullT > 0 || m.stunT > 0 || m.sleepT > 0 || m.frozenT > 0 || m.charmT > 0 || m.blindT > 0 || h.hidden > 0)) m.strike = null;
      if (m.castRecovery > 0) m.castRecovery = Math.max(0, m.castRecovery - dt);
      if (m.cast && (m.pullT > 0 || m.stunT > 0 || m.sleepT > 0 || m.frozenT > 0 || m.charmT > 0 || m.blindT > 0 || (h.hidden > 0 && m.type !== "boss"))) cancelCast(m);
      if (m.pullT > 0) { m.pullT -= dt; var px0 = h.x - m.x, py0 = h.y - m.y, pd = Math.sqrt(px0 * px0 + py0 * py0) || 1;
        if (pd > 1.4 + m.r) { var pv = Math.min(pd - 1.4 - m.r, 16 * dt); m.x += px0 / pd * pv; m.y += py0 / pd * pv; }
        if (m.pullT <= 0) { m.stunT = m.pullStun || 1; hit(S, m, m.pullDmg || 0, "none"); }
        continue; }
      if (m.stunT > 0) { m.stunT -= dt; continue; }
      if (m.frozenT > 0) { m.frozenT -= dt; continue; }                                                  // frozen solid: no move, no bite
      if (m.sleepT > 0) { m.sleepT -= dt; continue; }
      if (m.charmT > 0) { m.charmT -= dt; var foe = null, fd = 49;                                       // CHARMED: turns on the horde
        near(S, m.x, m.y, 7, function (o, ox, oy) { if (o !== m && !(o.charmT > 0)) { var od = ox * ox + oy * oy; if (od < fd) { fd = od; foe = o; } } });
        if (foe) { var fx2 = foe.x - m.x, fy2 = foe.y - m.y, fl2 = Math.sqrt(fx2 * fx2 + fy2 * fy2) || 1; if (fl2 > m.r + foe.r) { m.x += fx2 / fl2 * m.spd * dt; m.y += fy2 / fl2 * m.spd * dt; }
          else { m.biteT = (m.biteT || 0) - dt; if (m.biteT <= 0) { m.biteT = 0.5; hit(S, foe, m.dmg * 3, "none"); } } }
        continue; }
      if (m.blindT > 0) { m.blindT -= dt; var wa = m.id * 1.7 + S.t * 0.6; m.x += Math.cos(wa) * m.spd * 0.4 * dt; m.y += Math.sin(wa) * m.spd * 0.4 * dt; continue; }   // BLIND: wanders
      if (m.life != null) { m.life -= dt; if (m.life <= 0) { S.monsters.splice(mi, 1); continue; } }   // an event member leaves
      var dx = h.x - m.x, dy = h.y - m.y, d = Math.sqrt(dx * dx + dy * dy) || 1, sp3 = m.spd * (m.slowT > 0 ? 0.5 : 1);
      if (h.hidden > 0 && m.type !== "boss") { var qx = h.decoyX - m.x, qy = h.decoyY - m.y, qd = Math.sqrt(qx * qx + qy * qy) || 1;   // Smoke Veil: they lost you
        if (Math.abs(dx) > VIEW.w / 2 + 8 || Math.abs(dy) > VIEW.h / 2 + 8) { if (!m.ev && !m.wb) { S.monsters.splice(mi, 1); continue; } }
        if (qd > 0.8) { m.x += qx / qd * sp3 * dt; m.y += qy / qd * sp3 * dt; } continue; }
      if (m.slowT > 0) m.slowT -= dt;
      // left behind: a wave monster 8 m past the view's edge is recycled (the wave refills near the hero). Bosses and wave elites never are.
      if (!m.ev && !m.wb && m.type !== "boss" && (Math.abs(dx) > VIEW.w / 2 + 8 || Math.abs(dy) > VIEW.h / 2 + 8)) { S.monsters.splice(mi, 1); continue; }
      // The boss holds the fan origin; ranged mobs keep their normal pursuit
      // and spacing so cast poses do not strand the horde around the hero.
      var plantedBossCast = m.type === "boss" && (!!m.cast || m.castRecovery > 0);
      var plantedAttack = plantedBossCast || !!m.strike || m.strikeRecovery > 0;
      if (plantedAttack) { /* hold the telegraphed attack origin */ }
      else if (m.vx != null) { m.x += m.vx * (m.slowT > 0 ? 0.5 : 1) * dt; m.y += m.vy * (m.slowT > 0 ? 0.5 : 1) * dt; }   // swarm: straight on
      else if (m.type === "caster") {                      // hold the range: close in, back off, or drift sideways
        var dir = d > CAST.range ? 1 : d < CAST.range - 2.5 ? -0.6 : 0, side = (m.id & 1) ? 0.35 : -0.35;
        m.x += (dx / d * dir - dy / d * side) * sp3 * dt; m.y += (dy / d * dir + dx / d * side) * sp3 * dt;
      }
      else { m.x += dx / d * sp3 * dt; m.y += dy / d * sp3 * dt; }
      if (!plantedAttack && (mi & 1) === (S.tick & 1)) { // half the horde separates each tick
        var px = 0, py = 0; near(S, m.x, m.y, m.r * 2, function (o, ex, ey) { if (o === m) return; var dd = ex * ex + ey * ey, rr = m.r + o.r;
          if (dd > 1e-6 && dd < rr * rr) { var l = Math.sqrt(dd), f = (rr - l) / rr; px -= ex / l * f; py -= ey / l * f; } });
        m.x += clamp(px, -1, 1) * 6 * dt * 2; m.y += clamp(py, -1, 1) * 6 * dt * 2;            // strong enough to beat the chase
      }
      enemyCastStep(S, m, h, dt, taken);
      var brukk = m.type === "boss" && m.skin === "brukk";
      if (brukk && (m.cast || m.castRecovery > 0)) continue;
      // Movement and neighbour separation above can cross either side of
      // the contact radius this tick. Do not reuse the steering distance.
      var skarrn = m.skin === "skarrn", lunge = skarrn ? STRIKE.skarrnLunge : 0;
      var chx = h.x - m.x, chy = h.y - m.y, cr = m.r + 0.45 + lunge;
      var inContact = chx * chx + chy * chy <= cr * cr;
      if (brukk || m.type === "brute" || m.type === "elite") {
        if (m.strike) {
          var strike = m.strike;
          strike.left = Math.max(0, strike.left - dt);
          if (strike.left > 1e-9) continue;
          m.strike = null;
          m.strikeFacing = strike.angle;
          m.strikeRecovery = STRIKE.recovery;
          var targetDist = Math.hypot(chx, chy);
          var forward = chx * Math.cos(strike.angle) + chy * Math.sin(strike.angle);
          inContact = inContact && forward >= targetDist * Math.cos(STRIKE.halfAngle);
          if (skarrn) {
            var advance = clamp(forward - m.r, 0, lunge);
            m.x += Math.cos(strike.angle) * advance;
            m.y += Math.sin(strike.angle) * advance;
          }
        } else {
          if (inContact && !(m.strikeRecovery > 0)) {
            var warning = m.type === "elite" ? STRIKE.eliteWindup : STRIKE.bruteWindup;
            m.strike = { angle: Math.atan2(chy, chx), left: warning, wind: warning };
          }
          continue;
        }
      }
      if (inContact && h.iframes <= 0) {
        if (CONTACT_SHEETS[m.skin]) {
          m.contactAngle = Math.atan2(chy, chx);
          m.contactUntil = S.t + STRIKE.recovery;
        }
        if (consumeCounter(S, m)) continue;
        if (h.guard > 0) { h.guard--; h.iframes = 0.4; }
        else { var dmg = absorb(S, monsterDamage(S, m) * taken * (1 - (h.domeDR || 0))); h.hp -= dmg; S.taken += dmg; h.iframes = 0.5; S._hurt.push(m); if (h.wardT > 0 && h.hp < 1) h.hp = 1; if (h.hp > 0 && S.t + 1e-9 < h.tauntHealUntil && h.tauntHeal > 0) SKILL_KINDS.heal(S, { power: h.tauntHeal }, h); if (h.thorns) hit(S, m, h.atk * h.thorns, "dot", 1); }
      }
    }
    for (var ei = S.eshots.length - 1; ei >= 0; ei--) {
      var es = S.eshots[ei], lifeStep = Math.min(es.life, dt);
      if (lifeStep <= 0) { S.eshots.splice(ei, 1); continue; }
      var evx = es.vx * lifeStep, evy = es.vy * lifeStep;
      var contact = sweepTouch(es.x, es.y, evx, evy, h.x, h.y, es.r + 0.45);
      es.x += evx; es.y += evy; es.life -= dt;
      if (contact >= 0) {
        if (h.iframes <= 0 && h.counter && S.t + 1e-9 < h.counter.until) {
          consumeCounter(S, S.monsters.find(function (m) { return m.id === es.ownerId; }));
        } else if (h.iframes <= 0) { if (h.guard > 0) { h.guard--; h.iframes = 0.4; }
          else { var ed = absorb(S, es.dmg * taken * (1 - (h.domeDR || 0))); h.hp -= ed; S.taken += ed; S.shotTaken = (S.shotTaken || 0) + ed; h.iframes = 0.3; if (h.wardT > 0 && h.hp < 1) h.hp = 1; } }
        S.eshots.splice(ei, 1); continue;
      }
      if (es.life <= 0) S.eshots.splice(ei, 1);
    }
    if (h.counter && S.t + 1e-9 >= h.counter.until) {
      var stance = h.counter;
      h.counter = null;
      if (stance.blink && h.hp > 0) counterStrike(S, stance, nearest(S, h.x, h.y, Math.hypot(VIEW.w, VIEW.h) / 2));
    }
    if (h.iframes > 0) h.iframes -= dt;
    var recovery = h.healingPulses || h.ultHealing;
    if (recovery && S.t + 1e-9 >= recovery.pulseAt && h.hp > 0) {
      SKILL_KINDS.heal(S, recovery, h);
      recovery.pulseAt++;
      if (--recovery.remaining <= 0) { h.healingPulses = null; h.ultHealing = null; }
    }
    if (pas(S, "renewal")) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * pas(S, "renewal") * dt);
    // gems -> XP -> level-up
    var pick = 1.6 * (1 + pas(S, "magnet")) * (1 + up(S, "magnet"));
    for (var gi = S.gems.length - 1; gi >= 0; gi--) {
      var gm = S.gems[gi], gx = h.x - gm.x, gy = h.y - gm.y, gd = Math.sqrt(gx * gx + gy * gy);
      if (gd <= pick) { h.xp += gm.v * (1 + pas(S, "growth")) * (1 + up(S, "insight")); if (gm.heal) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * gm.heal); S.gems.splice(gi, 1); }
      else if (gd <= pick * 2.2) { gm.x += gx / gd * 9 * dt; gm.y += gy / gd * 9 * dt; }
    }
    if (h.xp >= h.xpNext) { h.xp -= h.xpNext; h.level++; h.xpNext = Math.round(5 + h.level * 4 + h.level * h.level * 0.35); S.choice = offers(S); }
    // fx life
    for (var fi = S.fx.length - 1; fi >= 0; fi--) { S.fx[fi].t += dt; if (S.fx[fi].t >= S.fx[fi].life) S.fx.splice(fi, 1); }
    S.tick++; S.t += dt;                          // sim time only moves outside a pick (a paused tick is an input tick, not game time)
    if (h.hp <= 0 && (S.wind | 0) > 0) { S.wind--; S.windUsed = (S.windUsed | 0) + 1; h.hp = h.maxHp * 0.5; h.iframes = Math.max(h.iframes, 2); S.fx.push({ kind: "secondwind", x: h.x, y: h.y, t: 0, life: 1.2 }); }   // v1533 Second Wind
    if (h.hp <= 0) { h.hp = 0; S.ended = true; S.won = false; }
    if (S.mode === "survive") S.score = Math.floor(S.t) * 10 + S.kills;
    return S;
  }

  /* ---- replay: the same seed + the recorded inputs -> the same end state --------------------------------------------------------- */
  function replay(hero, opts, inputs, maxTicks) {
    var S = create(hero, opts), byTick = {};
    (inputs || []).forEach(function (e) { (byTick[e[0]] || (byTick[e[0]] = [])).push(e); });
    var cur = { mx: 0, my: 0 }, limit = maxTicks || Math.ceil((STORY_SECONDS + 600) / TICK);
    while (!S.ended && S.tick < limit) {
      var evs = byTick[S.tick], inp = { mx: cur.mx, my: cur.my };
      if (evs) evs.forEach(function (e) { if (e[1] === "m") { cur = { mx: e[2] / 100, my: e[3] / 100 }; inp.mx = cur.mx; inp.my = cur.my; } else if (e[1] === "u") inp.ult = true; else if (e[1] === "s") inp.skill = e[2]; else if (e[1] === "c") inp.pick = e[2]; else if (e[1] === "r") inp.reroll = true; });
      if (S.choice && inp.pick == null && !evs) break;                                              // a log that stops at an open pick ends there
      step(S, inp);
    }
    return S;
  }
  /* ---- save / continue (Phil 24 Oct: "save their game and return them to their exact spot on demand") ------------------------------
   * snapshot(S): the whole run as text - hero, monsters, spells, shots, timers, picks. A monster held by anything other than the monster list
   * (the boss, a buried sickle, a hunted target) is written as its id and joined back to the same monster on restore; one already gone is
   * written as a dead stub. The random rolls are not saved: a restored run rolls fresh (it is a 1-player mode). restore(text, auras) gives a
   * run that steps on from the same spot. */
  function snapshot(S) {
    var live = {}; S.monsters.forEach(function (m) { live[m.id] = m; });
    return JSON.stringify(S, function (k, v) {
      if (k === "rng" || k === "_grid" || k === "aurasTable") return undefined;
      if (v && typeof v === "object" && !Array.isArray(v) && typeof v.id === "number" && typeof v.type === "string" && "hp" in v && this !== S.monsters)
        return live[v.id] === v ? { $mon: v.id } : { $dead: 1, x: v.x, y: v.y };       // held elsewhere: by id (or a dead stub)
      return v;
    });
  }
  function restore(text, auras) {
    var S = JSON.parse(text);
    var byId = {}; (S.monsters || []).forEach(function (m) { byId[m.id] = m; });
    (function join(o) {
      for (var k in o) { var v = o[k]; if (!v || typeof v !== "object") continue;
        if (v.$mon != null) o[k] = byId[v.$mon] || { id: -1, type: "brute", hp: 0, x: 0, y: 0, r: 0.5 };
        else if (v.$dead) o[k] = { id: -1, type: "brute", hp: 0, x: v.x || 0, y: v.y || 0, r: 0.5 };
        else join(v); }
    })(S);
    S.monsters = (S.monsters || []).map(function (m) {
      var mob = byId[m.id];
      if (mob.skin === "skarrn" && mob.type === "caster") {
        mob.type = "brute";
        mob.cdT = null;
        mob.cast = null;
        mob.castRecovery = 0;
      }
      return mob;
    });
    S.aurasTable = (auras || []).filter(function (a) { return a && a.cls === S.hero.cls; });
    S.rng = mulberry32(((Date.now() ^ (S.tick * 2654435761)) >>> 0) || 1);
    S.restored = (S.restored | 0) + 1;
    buildGrid(S);
    return S;
  }
  function digest(S) {
    var h = S.hero;
    return JSON.stringify({ t: r4(S.t), tick: S.tick, won: S.won, ended: S.ended, kills: S.kills, level: h.level, hp: Math.round(h.hp),
      dealt: Math.round(S.dealt), cds: h.kit.map(function (k) { return r4(k.cdLeft); }), x: r4(h.x), y: r4(h.y), auras: h.auras, passives: h.passives, mode: S.mode, stage: S.stage });
  }

  global.SurvivorsCore = {
    TICK: TICK, VIEW: VIEW, WAVES: WAVES, CAST: CAST, BRUKK: BRUKK, STRIKE: STRIKE, ROSTERS: ROSTERS, roster: roster, MAX_MONSTERS: MAX_MONSTERS, HARD_MAX: HARD_MAX, waveIndex: waveIndex, STORY_SECONDS: STORY_SECONDS, STAGES: STAGES, SLOTS: SLOTS, AURA_MAX: AURA_MAX, PASSIVE_MAX: PASSIVE_MAX,
    PASSIVES: PASSIVES, LADDER: LADDER, MONSTERS: MONSTERS, fxKind: fxKind,
    SKILL_KINDS: Object.keys(SKILL_KINDS), useSkill: useSkill,
    create: create, step: step, choose: choose, offers: offers, applyUps: applyUps, upsNorm: upsNorm, UP_MAX: UP_MAX, UP_PER: UP_PER, replay: replay, digest: digest, stageScale: stageScale, snapshot: snapshot, restore: restore,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = global.SurvivorsCore;
})(typeof window !== "undefined" ? window : globalThis);
