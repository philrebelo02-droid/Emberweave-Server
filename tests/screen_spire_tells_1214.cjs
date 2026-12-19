// Cluster-only controlled before/after capture for the Swarm Spire combat pass.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const vm = require("node:vm");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");

if (process.env.SUITE_SIDE !== "cluster") {
  console.log("SKIP Spire capture: requires the approved cluster.");
  process.exit(0);
}
const root = path.resolve(process.env.EW_ROOT || process.env.SUITE_ROOT);
const { chromium } = require(require.resolve("playwright", { paths: [root] }));
const outputParent = path.resolve(process.env.SPIRE_SHOTS_DIR || "/var/tmp/ew-spire-1214");
const baseline = "7eaa44b6dd760250c00ae71c5fcc95cb4bb5a9ce";
const viewport = { width: 1100, height: 620 };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const game = require(path.join(root, "server", "sim-host.js")).load(path.join(root, "emberweave-heroes.html"));
function rosterHero(key) {
  return JSON.parse(vm.runInContext('JSON.stringify(survivorsRoster().find(hero => hero.key === ' + JSON.stringify(key) + '))', game.ctx));
}
const hero = rosterHero("astra");
const hurne = rosterHero("hurne");
assert.ok(hurne?.art2d?.idle && hurne.kit.skills.every(skill => skill.unit && skill.unitArt?.walk),
  "The main game roster supplies Hurne and his original summon art.");
assert.ok(hero?.art2d?.green && hero.art2d.blue && hero.art2d.ult && hero.kit?.skills.length === 2,
  "The main game roster supplies Astra's three damage action sheets and her kit.");

function freePort() {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const port = socket.address().port;
      socket.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function revisionFile(file, reference) {
  if (reference) return execFileSync("git", ["show", reference + ":" + file], { cwd: root, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  return fs.readFileSync(path.join(root, file), "utf8");
}

function capturePage(reference) {
  const page = revisionFile("survivors-dev.html", reference);
  const anchor = "function frame(now) {";
  assert.ok(page.includes(anchor), "Find the shared animation loop on both revisions.");
  return page.replace(anchor, [
    "window.spireCaptureDraw = draw;",
    "window.spireCaptureHeroReady = () => !!(H2 && sheetIm(H2.art.idle));",
    "window.spireCaptureArt = () => ART_NOW;",
    "window.spireCaptureReset = () => { ART_NOW.length = 0; if (typeof SKILL_CONTACTS !== 'undefined') SKILL_CONTACTS.length = 0; };",
    anchor + " if (window.spireManualClock) return;"
  ].join("\n"));
}

function captureAssetsFor(hero) {
  const sheets = [...["idle", "walk", "green", "blue", "ult"].map(state => hero.art2d[state]),
    ...hero.kit.skills.flatMap(skill => skill.fx.map(effect => effect.d)),
    ...hero.kit.ult.fx.map(effect => effect.d)];
  return new Map(sheets.map(sheet => {
    const pathname = new URL(sheet.u, "https://capture.invalid").pathname;
    assert.match(pathname, /^\/assets\/(?:anim|survivors\/spellfx)\/[\w/-]+\.webp$/);
    const file = path.join(root, pathname.slice(1));
    assert.ok(fs.statSync(file).isFile(), "Campaign asset exists in the staged revision: " + pathname);
    return [pathname, file];
  }));
}

async function pageReady(page, base, reference, selected = hero, preload) {
  const captureAssets = captureAssetsFor(selected);
  const preloadPaths = preload ? preload.map(sheet => new URL(sheet.u, "https://capture.invalid").pathname) : [...captureAssets.keys()];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  if (reference) {
    const core = revisionFile("server/survivors-core.js", reference);
    await page.route(/\/server\/survivors-core\.js\?/, route => route.fulfill({ contentType: "application/javascript", body: core }));
  }
  const html = capturePage(reference);
  await page.route(/\/survivors\?lab=Tank$/, route => route.fulfill({ contentType: "text/html", body: html }));
  await page.route(url => captureAssets.has(url.pathname), route =>
    route.fulfill({ path: captureAssets.get(new URL(route.request().url()).pathname), contentType: "image/webp" }));
  await page.addInitScript(() => { window.spireManualClock = true; Math.random = () => 0.1426; });
  await page.goto(base + "/survivors?lab=Tank", { waitUntil: "load", timeout: 120000 });
  await page.waitForFunction(() => document.querySelectorAll("#stage option").length > 0);
  await page.evaluate(async ({ art2d, kit, cls, img, urls }) => {
    // Decode one sheet at a time. The software-rendered browser can reject
    // several full campaign sheets decoded at once.
    for (const url of urls) {
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
      } catch (error) {
        throw new Error("Cannot decode campaign capture sheet " + url + ": " + error.message);
      } finally {
        image.removeAttribute("src");
      }
    }
    window._heroArt2d = art2d;
    window._heroKit = kit;
    window._heroCls = cls;
    window._heroPortrait = img;
    document.getElementById("use3d").checked = false;
    document.getElementById("go").click();
  }, { ...selected, urls: preloadPaths });
  await page.waitForFunction(() => window._S && window.spireCaptureDraw);
  return errors;
}

async function fixture(page, role) {
  await page.evaluate(type => {
    const state = window._S;
    const core = window.SurvivorsCore;
    const abilityScene = type.startsWith("skills-");
    window.spireCaptureReset();
    const isCindertusk = type === "cindertusk";
    const stats = core.MONSTERS[abilityScene ? "brute" : isCindertusk ? "elite" : type];
    state.noSpawn = true;
    state._baseT = 1e9;
    state.t = type === "boss" ? 1790 : abilityScene ? 125 : 65;
    state.tick = 0;
    state.dealt = 0;
    state.hero.hp = state.hero.maxHp;
    state.hero.x = 0;
    state.hero.y = 0;
    state.hero.auras = {};
    state.hero.iframes = 0;
    state.shots = [];
    state.eshots = [];
    state.fx = [];
    if (abilityScene) {
      state.hero.ult = state.hero.ultMax;
      state.hero.dirx = -1;
      state.hero.diry = 0;
      for (const skill of state.hero.kit) skill.cdLeft = 0;
      state.monsters = [-2.6, 0, 2.6].map((y, index) => ({
        ...stats, id: 60 + index, type: "brute", skin: "grushak",
        x: -3.1, y, spd: 0, hp: stats.hp * 80, maxHp: stats.hp * 80
      }));
      return window.spireCaptureDraw();
    }
    state.monsters = [{
      ...stats, id: 50, type: isCindertusk ? "elite" : type, maxHp: stats.hp,
      skin: type === "boss" ? "brukk" : isCindertusk ? "cindertusk" : "grushak",
      x: type === "boss" ? -8.5 : -2.6, y: 0,
      ...(type === "boss" ? { cdT: 0.92 } : {})
    }];
    window.spireCaptureDraw();
  }, role);
}

async function advance(page, count, direction) {
  return page.evaluate(({ count, direction }) => {
    const core = window.SurvivorsCore;
    const state = window._S;
    for (let tick = 0; tick < count; tick++) core.step(state, direction);
    window.spireCaptureDraw();
    const enemy = state.monsters[0];
    return { dealt: state.dealt, strike: !!enemy?.strike, strikeRecovery: enemy?.strikeRecovery || 0,
      cast: !!enemy?.cast, castProgress: enemy?.cast ? 1 - enemy.cast.left / enemy.cast.wind : 0,
      bolts: state.eshots.length, chainReleased: state.fx.some(fx => fx.kind === "brukk-chain"),
      boltAge: state.eshots[0] ? core.CAST.life * 1.6 - state.eshots[0].life : -1,
      green: state.fx.find(fx => fx.kind === "cast" && fx.slot === 0)?.t ?? -1,
      blue: state.fx.find(fx => fx.kind === "cast" && fx.slot === 1)?.t ?? -1,
      ultimate: state.fx.find(fx => fx.kind === "ult")?.t ?? -1 };
  }, { count, direction });
}

async function capture(browser, base, output, label, reference) {
  const context = await browser.newContext({ viewport, recordVideo: { dir: output, size: viewport }, serviceWorkers: "block" });
  const page = await context.newPage();
  const clip = page.video();
  try {
    const errors = await pageReady(page, base, reference);
    if (!reference) {
      await page.waitForFunction(() => {
        window.spireCaptureDraw();
        const ult = document.querySelector("#ult.art canvas.abilityArt:not([hidden])");
        return !!ult?.dataset.source && document.querySelectorAll("#skills .sk.art canvas.abilityArt:not([hidden])").length === 2;
      }, null, { timeout: 10000 });
      assert.equal(await page.locator("#ult").getAttribute("aria-label"), "Collapsing Star");
      assert.equal(await page.locator("#sk0").getAttribute("aria-label"), "Starfire");
      assert.equal(await page.locator("#sk1").getAttribute("aria-label"), "Nebula");
    }
    if (!reference) {
      const pickup = await page.evaluate(() => {
        const run = window._S, core = window.SurvivorsCore;
        const before = run.hero.xp;
        run.gems.push({ x: run.hero.x, y: run.hero.y, v: 1 });
        core.step(run, {});
        window.spireCaptureDraw();
        return { before, after: run.hero.xp, remaining: run.gems.length };
      });
      assert.ok(pickup.after > pickup.before && pickup.remaining === 0, "Real gem collection adds XP.");
      await page.screenshot({ path: path.join(output, "after-xp-pickup.png") });
    }
    const tick = await page.evaluate(() => window.SurvivorsCore.TICK);
    const scenes = ["elite", "boss", "skills-green", "skills-blue", "skills-ultimate"];
    if (!reference) scenes.splice(1, 0, "cindertusk");
    for (const role of scenes) {
      await fixture(page, role);
      if (!reference && role === "boss") {
        assert.equal(await page.locator("#bossName").textContent(), "Brukk, Master of the Black Kiln");
        assert.equal(await page.locator("#bossHealth").getAttribute("aria-valuenow"), "100");
      } else if (!reference) {
        assert.ok(await page.locator("#bossHud").isHidden(), "The boss HUD only tracks the live boss.");
      }
      const melee = role === "elite" || role === "cindertusk";
      await delay(250);
      const skill = role.startsWith("skills-") ? role.slice("skills-".length) : null;
      const duration = melee ? 2.2 : role === "boss" ? 2.3 : 1.3;
      const frameTicks = 2;
      const count = Math.ceil(duration / (tick * frameTicks));
      let warned = false, released = false, peakSaved = false;
      let windupAt = null;
      const actionStills = new Set();
      let hitTarget = false;
      for (let frame = 0; frame < count; frame++) {
        const elapsed = frame * frameTicks * tick;
        const moving = melee ? windupAt !== null && elapsed < windupAt + 0.42
          : role === "boss" && elapsed >= 0.48 && elapsed < 1.3;
        const input = moving ? { mx: 0, my: 1 } : {};
        if (skill && frame === 3) {
          if (skill === "ultimate") input.ult = true;
          else input.skill = skill === "green" ? 0 : 1;
        }
        const now = await advance(page, frameTicks, input);
        hitTarget ||= now.dealt > 0;
        if (now.strike && windupAt === null) windupAt = elapsed;
        warned ||= now.strike || now.cast;
        released ||= reference ? now.bolts > 0 : now.chainReleased;
        const referenceTime = melee ? 0.23 : 0.67;
        const warningVisible = melee ? now.strike : reference ? elapsed >= referenceTime : now.castProgress > 0;
        if (!skill && !peakSaved && warningVisible) {
          if (!reference && role === "boss") {
            const castBar = page.locator("#bossCast");
            assert.ok(await castBar.isVisible(), "The charge bar shows during Brukk wind-up.");
            const scale = await castBar.locator("i").evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a);
            assert.ok(scale > 0 && scale < 1, "The charge bar is partially filled before release.");
          }
          await page.screenshot({ type: "jpeg", quality: 84, path: path.join(output, label + "-" + role + ".jpg") });
          peakSaved = true;
        }
        const actionFrame = role === "boss" && (reference ? now.boltAge >= 0.46 : now.chainReleased) ? "boss-release"
          : !reference && melee && now.strikeRecovery > 0 ? role + "-impact"
          : skill && now[skill] >= 0.17 && hitTarget ? role : null;
        if (actionFrame && !actionStills.has(actionFrame)) {
          if (!reference && actionFrame === "boss-release") {
            assert.ok(await page.locator("#bossCast").isHidden(), "The charge bar clears when Brukk releases Quench Chain.");
          }
          await page.screenshot({
            type: "jpeg", quality: 92, path: path.join(output, label + "-" + actionFrame + ".jpg")
          });
          actionStills.add(actionFrame);
        }
        await delay(Math.round(frameTicks * tick * 1000));
      }
      if (skill) assert.ok(hitTarget && actionStills.has(role), label + " captured the actual " + skill + " hit");
      else assert.ok(warned, label + " " + role + " warning");
      if (!reference && melee) assert.ok(actionStills.has(role + "-impact"), label + " captured " + role + " strike recovery");
      if (role === "boss") assert.ok(released && actionStills.has("boss-release"), label + (reference ? " captured the boss projectile release" : " captured Quench Chain releasing"));
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
  const destination = path.join(output, label + ".webm");
  await clip.saveAs(destination);
  const recordedPath = await clip.path();
  if (recordedPath !== destination) fs.unlinkSync(recordedPath);
}

async function captureFollowups(browser, base, output) {
  // v1576 release review: Phil's phone (857x396) and a PC window beside the original phone proof.
  const views = [{ width: 844, height: 390, tag: "phone" }, { width: 857, height: 396, tag: "phone-857x396" }, { width: 1280, height: 720, tag: "pc-1280x720" }];
  for (const view of views) for (const key of ["vex", "nerisse"]) {
    const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      const selected = rosterHero(key);
      // This capture shows idle and Hookline only. Other actions are routed
      // normally and do not need to decode before these screenshots.
      const preload = key === "vex"
        ? [selected.art2d.idle, selected.art2d.green, ...selected.kit.skills[0].fx.map(effect => effect.d)]
        : [selected.art2d.idle];
      const errors = await pageReady(page, base, null, selected, preload);
      await page.waitForFunction(() => {
        window.spireCaptureDraw();
        return window.spireCaptureHeroReady() &&
          document.querySelectorAll("#skills .sk.art canvas.abilityArt:not([hidden])").length === 2;
      });
      // ?lab=Tank starts with five Tank spells (Ember Orbit, Spike Ring, Iron Bulwark ...). They are not this hero's: take them off, as fixture() does.
      await page.evaluate(() => { window._S.hero.auras = {}; window.spireCaptureReset(); window.spireCaptureDraw(); });
      let filename;
      if (key === "vex") {
        const result = await page.evaluate(() => {
          const run = window._S, core = window.SurvivorsCore;
          run.noSpawn = true;
          run.monsters.length = 0;
          run.hero.dirx = -1;
          run.hero.diry = 0;
          core.step(run, { skill: 0 });
          for (let i = 0; i < 5; i++) core.step(run, {});
          window.spireCaptureDraw();
          const cast = window.spireCaptureArt().find(art => art.e.kind === "hook");
          return { hook: cast?.hook, slash: window.spireCaptureArt().some(art => art.e.kind === "slash"),
            dealt: run.dealt, x: run.hero.x, y: run.hero.y };
        });
        assert.ok(result.hook.tx < result.hook.sx - 3 && result.hook.ty === result.hook.sy, "A missed Hookline travels along its cast direction.");
        assert.ok(!result.slash && result.dealt === 0 && result.x === result.hook.lx && result.y === result.hook.ly,
          "A miss has no strike and leaves the real dash endpoint intact.");
        filename = "vex-hookline-miss-" + view.tag + ".jpg";
      } else {
        const label = await page.locator("#sk1 .skillName").evaluate(el => {
          const rect = el.closest("button").getBoundingClientRect();
          return { size: parseFloat(getComputedStyle(el).fontSize), lines: [...el.children].map(span => ({
            text: span.textContent, fits: span.getBoundingClientRect().left >= rect.left + 2 && span.getBoundingClientRect().right <= rect.right - 2
          })) };
        });
        assert.deepEqual(label.lines, [{ text: "Drifting", fits: true }, { text: "Constellation", fits: true }]);
        assert.ok(label.size >= 10, "The mobile label preserves its normal font size.");
        filename = "nerisse-constellation-" + view.tag + ".jpg";
      }
      const buffer = await page.screenshot({ type: "jpeg", quality: 92, path: path.join(output, filename) });
      console.log("SHOT64 screen_spire_tells_1214/" + filename + " " + buffer.toString("base64"));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
}

async function captureNormalRun(browser, base, output) {
  const phone = { width: 857, height: 396 };
  const context = await browser.newContext({ viewport: phone, recordVideo: { dir: output, size: phone }, serviceWorkers: "block" });
  const page = await context.newPage();
  const clip = page.video();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const unitSheets = hurne.kit.skills.flatMap(skill => Object.values(skill.unitArt));
  const filenames = unitSheets.map(sheet => new URL(sheet.u, "https://capture.invalid").pathname);
  const sheets = [...Object.values(hurne.art2d), ...unitSheets].filter(sheet => sheet?.u);
  const assets = new Map(sheets.map(sheet => {
    const url = new URL(sheet.u, "https://capture.invalid").pathname;
    assert.match(url, /^\/assets\/anim\/[\w/-]+\.webp$/);
    const file = path.join(root, url.slice(1));
    assert.ok(fs.statSync(file).isFile(), "Campaign sheet exists: " + url);
    return [url, file];
  }));
  try {
    await page.route(url => assets.has(url.pathname), route =>
      route.fulfill({ path: assets.get(new URL(route.request().url()).pathname), contentType: "image/webp" }));
    await page.addInitScript(({ filenames }) => {
      // Instrument only rendering. All inputs and game time use the normal UI.
      const seen = new Set();
      const allySheets = new Set(filenames);
      const drawImage = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
        if (source instanceof HTMLImageElement) {
          const url = new URL(source.currentSrc || source.src, location.href).pathname;
          if (allySheets.has(url)) seen.add(url);
        }
        return drawImage.call(this, source, ...args);
      };
      window.spireSeenAllySheets = seen;
      const frameTimes = [];
      window.spireFrameTimes = frameTimes;
      let previous = null;
      function measureFrame(now) {
        const run = window._S;
        if (run && !run.choice && !run.ended && run.t >= 1) {
          if (previous !== null) frameTimes.push(now - previous);
          previous = now;
        } else {
          previous = null;
        }
        requestAnimationFrame(measureFrame);
      }
      requestAnimationFrame(measureFrame);
      Math.random = () => 0.1426;
    }, { filenames });
    await page.goto(base + "/survivors?game=1", { waitUntil: "load", timeout: 120000 });
    await page.locator("#lobby").waitFor({ state: "visible" });
    await page.evaluate(hero => window.postMessage({ type: "survivors-roster", heroes: [hero] }, location.origin), hurne);
    await page.locator(".lbT[data-k=hurne]").click();
    await page.locator("#lbPlay").click();
    await page.waitForFunction(() => window._S?.mode === "story" && window._S.t < 2);
    await page.waitForFunction(() => document.querySelectorAll("#skills .sk.summonArt canvas:not([hidden])").length === 2);
    assert.equal(await page.locator("#skills .sk.summonArt").count(), 2, "Both Hurne summons use their native unit art.");
    let capturedChoice = false;
    let lastMovement = -1;
    let lastCast = -1;
    const movement = ["s", "d", "w", "a"];
    const normalStarted = Date.now();
    for (;;) {
      const state = await page.evaluate(() => ({
        t: window._S.t,
        ended: window._S.ended,
        choice: !!window._S.choice,
        ult: window._S.hero.ult >= window._S.hero.ultMax
      }));
      assert.ok(!state.ended, "The normal Story run survives through the recorded minute.");
      const wallSeconds = (Date.now() - normalStarted) / 1000;
      if (state.t >= 65) break;
      assert.ok(wallSeconds < 100, "Normal Story at " + state.t.toFixed(2) + " s after " + wallSeconds.toFixed(2) + " wall seconds.");
      if (state.choice) {
        if (!capturedChoice) {
          const choices = page.locator(".pickChoices > button");
          await choices.first().waitFor({ state: "visible" });
          assert.ok(await choices.count() > 1, "The normal level-up offers multiple visible cards.");
          assert.equal(await choices.locator(".pickArt").count(), await choices.count());
          await page.waitForFunction(() => [...document.querySelectorAll(".pickChoices > button")].every(card => {
            const rect = card.getBoundingClientRect();
            return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
          }));
          await page.waitForFunction(() => [...document.querySelectorAll(".pickArt img")].some(img => img.complete && img.naturalWidth > 0));
          await page.screenshot({ path: path.join(output, "spire-level-up-phone.png") });
          capturedChoice = true;
        }
        await page.locator("#pick button:not(.reroll)").first().click();
        continue;
      }
      const move = Math.floor(state.t / 4);
      if (move !== lastMovement) {
        lastMovement = move;
        const key = movement[move % movement.length];
        await page.keyboard.down(key);
        await delay(380);
        await page.keyboard.up(key);
      }
      const cast = Math.floor(state.t);
      if (cast !== lastCast) {
        lastCast = cast;
        if (state.ult) await page.keyboard.press("Space");
        await page.keyboard.press(cast % 2 ? "2" : "1");
      }
      await delay(120);
    }
    const result = await page.evaluate(() => ({
      kills: window._S.kills,
      mode: window._S.mode,
      elapsed: window._S.t,
      alliesDrawn: [...window.spireSeenAllySheets],
      frameTimingMs: (() => {
        const sorted = window.spireFrameTimes.slice().sort((a, b) => a - b);
        const at = q => Math.round(sorted[Math.floor((sorted.length - 1) * q)] * 10) / 10;
        return { samples: sorted.length, median: at(0.5), p95: at(0.95), p99: at(0.99) };
      })()
    }));
    assert.ok(result.kills > 0 && result.alliesDrawn.length >= 2, JSON.stringify(result));
    assert.ok(capturedChoice, "The normal run reached the illustrated level-up.");
    result.wallSeconds = (Date.now() - normalStarted) / 1000;
    const pendingChoice = page.locator("#pick:not([hidden]) .pickChoices > button");
    if (await pendingChoice.count()) {
      await pendingChoice.first().click();
      await page.locator("#pick").waitFor({ state: "hidden" });
    }
    await page.screenshot({ path: path.join(output, "spire-gameplay-phone.png") });
    assert.deepEqual(errors, []);
    console.log("Normal Spire one-minute proof: " + JSON.stringify(result));
    // End the run on the next real game tick after recording untouched gameplay.
    await page.evaluate(() => { window._S.hero.hp = -window._S.hero.maxHp; });
    await page.locator("#end").waitFor({ state: "visible" });
    assert.equal(await page.locator("#endS span").count(), 3);
    assert.ok(await page.locator("#end .endActions button").first().isVisible());
    await page.screenshot({ path: path.join(output, "spire-run-recap-phone.png") });
    await delay(750);
  } finally {
    await context.close();
  }
  const destination = path.join(output, "hurne-story-first-minute.webm");
  await clip.saveAs(destination);
  const recordedPath = await clip.path();
  if (recordedPath !== destination) fs.unlinkSync(recordedPath);
}

(async () => {
  fs.mkdirSync(outputParent, { recursive: true });
  const output = fs.mkdtempSync(path.join(outputParent, "capture-"));
  const database = fs.mkdtempSync(path.join(os.tmpdir(), "spire-capture-db-"));
  console.log("Spire capture host: " + os.hostname() + ". Media path: " + output);
  const port = await freePort(), base = "http://127.0.0.1:" + port;
  const server = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: { ...process.env, PORT: String(port), DB_FILE: path.join(database, "test-db.json"), ALLOW_NEW_GUESTS: "1" },
    stdio: "ignore"
  });
  let browser;
  try {
    for (let i = 0; i < 180; i++) {
      try { if ((await fetch(base + "/api/health")).ok) break; } catch {}
      if (i === 179) throw new Error("The cluster capture server did not become healthy.");
      await delay(200);
    }
    browser = await chromium.launch({ args: ["--disable-audio-output", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
    if (process.argv.includes("--followups-only")) {
      await captureFollowups(browser, base, output);
    } else {
      await capture(browser, base, output, "before", baseline);
      await capture(browser, base, output, "after");
      await captureFollowups(browser, base, output);
      await captureNormalRun(browser, base, output);
    }
    console.log("PASS Spire capture. Media saved at " + output);
  } finally {
    try { await browser?.close(); } finally { server.kill(); }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});