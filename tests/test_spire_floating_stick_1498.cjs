// v1498 (tester + Phil, 5 Dec 2026): Swarm Spire phone controls.
//  1. FLOATING STICK: the stick appears where a finger first lands on the LEFT half of the field (below the HUD, never on Pause / ULT / a skill),
//     centred on that touch, follows that finger, and fades back to a faint resting spot bottom-left on release.
//  2. MOVE AND CAST: the stick owns only its own finger (pointerId). A second finger on a skill or the ULT fires it while the hero keeps moving.
// Real Chromium with real multi-touch (CDP Input.dispatchTouchEvent, two touch ids) on the dev Spire page (/survivors?lab=Tank: no level-ups,
// no death, no 3D). Plus a desktop control: WASD moves, a mouse press on the field never makes a stick, a mouse click on ULT still fires it.
// NEEDS A REAL BROWSER (Playwright Chromium): run on the cluster, not on PC 1.
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
const { spawn } = require('child_process');
const ROOT = process.env.EW_ROOT ? path.resolve(process.env.EW_ROOT) : path.join(__dirname, '..');
const { chromium } = require(require.resolve('playwright', { paths: [ROOT, __dirname] }));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-stick1498-'));
const delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
let child, browser, fails = 0, checks = 0;
const ok = (c, msg, x) => { checks++; if (c) console.log('  ok   ' + msg); else { fails++; console.log('  FAIL ' + msg + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };

async function launch() {
  try { return await chromium.launch({ ignoreDefaultArgs: ['--mute-audio'], args: ['--disable-audio-output', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); }
  catch (_) { return await chromium.launch({ ignoreDefaultArgs: ['--mute-audio'], channel: 'chrome', args: ['--disable-audio-output'] }); }
}
async function startRun(ctx, base) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e.message || e)));
  await page.addInitScript(() => { try { window.AudioContext = undefined; window.webkitAudioContext = undefined; } catch (e) {} });
  await page.goto(base + '/survivors?lab=Tank', { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#go', { state: 'attached' });
  await page.waitForFunction(() => document.querySelectorAll('#stage option').length > 0, null, { timeout: 60000 });
  await page.evaluate(() => { document.getElementById('use3d').checked = false; document.getElementById('cls').value = 'Tank'; document.getElementById('go').click(); });
  await page.waitForFunction(() => window._S && window._S.t > 0.5 && document.querySelectorAll('#skills .sk').length >= 2, null, { timeout: 30000 });
  await page.evaluate(() => { document.getElementById('quit').hidden = false; });   // the Pause button (in the game it shows; the dev page hides it)
  return { page, errs };
}
const st = page => page.evaluate(() => { const s = document.getElementById('stick'), r = s.getBoundingClientRect(), h = window._S.hero;
  return { live: s.classList.contains('live'), cx: r.left + r.width / 2, cy: r.top + r.height / 2, inline: s.style.left, x: h.x, y: h.y, ult: h.ult, ultMax: h.ultMax, cd: h.kit.map(k => k.cdLeft) }; });
const centre = (page, sel) => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);

(async () => {
  try {
    const port = await freePort(), base = 'http://127.0.0.1:' + port;
    child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), DB_FILE: path.join(temp, 'db.json'), ALLOW_NEW_GUESTS: '1' }, stdio: 'ignore', windowsHide: true });
    for (let i = 0; i < 200; i++) { try { if ((await fetch(base + '/api/health')).ok) break; } catch (_) {} await delay(150); }
    browser = await launch();

    // ---------- PHONE (landscape, touch) ----------
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
    const { page, errs } = await startRun(ctx, base);
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(p => ({ x: p.x, y: p.y, id: p.id, radiusX: 4, radiusY: 4, force: 1 })) });
    const rest = await st(page);
    ok(!rest.live && rest.cx < 140 && rest.cy > 260, 'at rest the stick is a faint hint bottom-left', rest);

    // (a) a press at a non-default left-side point: the stick appears THERE and the hero moves
    const A = { x: 230, y: 230, id: 1 };
    await touch('touchStart', [A]); await delay(80);
    let s = await st(page);
    ok(s.live && Math.abs(s.cx - A.x) < 3 && Math.abs(s.cy - A.y) < 3, '(a) the stick appears centred on the touch (230,230), not at its resting spot', s);
    const x0 = s.x;
    await touch('touchMove', [{ ...A, x: A.x + 45 }]); await delay(450);
    s = await st(page);
    ok(s.x - x0 > 0.3, '(a) dragging right moves the hero right', { from: x0, to: s.x });
    // the stick follows its finger: a drag far past the rim pulls the base along
    await touch('touchMove', [{ ...A, x: A.x + 160 }]); await delay(60);
    const fol = await st(page);
    ok(fol.live && fol.cx > A.x + 60, 'the stick follows its finger past the rim', fol);

    // (b) finger 1 held + moving; finger 2 taps a skill: the skill fires AND the hero keeps moving
    const sk = await centre(page, '#sk0'); const B = { x: sk.x, y: sk.y, id: 2 }; const F1 = { ...A, x: A.x + 160 };
    const before = await st(page);
    ok(before.cd[0] === 0, '(b) skill 1 is ready before the second finger', before.cd);
    await touch('touchStart', [F1, B]); await delay(200);
    const mid = await st(page);
    ok(mid.cd[0] > 0, '(b) a second finger on skill 1 fires it while the stick finger is held', mid.cd);
    ok(mid.live, '(b) the stick keeps its finger (still live) after the second touch', mid);
    await delay(400);
    const after = await st(page);
    ok(after.x - mid.x > 0.3, '(b) the hero keeps moving after the skill fired', { atSkill: mid.x, later: after.x });
    await touch('touchEnd', []); await delay(60);
    // the ULT with a second finger (a phone sends no 'click' for it)
    await touch('touchStart', [A]); await delay(50); await touch('touchMove', [{ ...A, x: A.x + 45 }]); await delay(100);
    await page.evaluate(() => { window._S.hero.ult = window._S.hero.ultMax; });
    const ub = await centre(page, '#ult'); const xu = (await st(page)).x;
    await touch('touchStart', [{ ...A, x: A.x + 45 }, { x: ub.x, y: ub.y, id: 3 }]); await delay(200);
    const u = await st(page);
    ok(u.ult < u.ultMax, '(b) a second finger on ULT fires the ult while moving', u);
    await delay(300); const u2 = await st(page);
    ok(u2.live && u2.x - xu > 0.3, '(b) and the hero keeps moving through the ult', { before: xu, after: u2.x });
    await touch('touchEnd', []); await delay(80);

    // release: the stick lets go, the hero stops, the stick goes back to its resting spot
    const r1 = await st(page); await delay(300); const r2 = await st(page);
    ok(!r1.live && Math.abs(r2.x - r1.x) < 0.05, 'on release the hero stops', { a: r1.x, b: r2.x });
    ok(!r2.live && !r2.inline && r2.cx < 140 && r2.cy > 260, 'on release the stick fades back to the resting spot bottom-left', r2);

    // (c) no stick on the right half, on Pause, on the HUD bar, on a skill button
    const noStick = async (pt, what) => { const s0 = await st(page); await touch('touchStart', [{ ...pt, id: 9 }]); await delay(60);
      await touch('touchMove', [{ ...pt, x: pt.x + 30, id: 9 }]); await delay(250); const s1 = await st(page); await touch('touchEnd', []); await delay(220);
      ok(!s1.live && Math.abs(s1.x - s0.x) < 0.05, '(c) a touch ' + what + ' does not make a stick or move the hero', { live: s1.live, dx: s1.x - s0.x }); return s1; };
    await noStick({ x: 640, y: 230 }, 'on the right half');
    const pz = await centre(page, '#quit');
    ok(pz.x > 0, 'the Pause button is on screen for the check', pz);
    await noStick(pz, 'on Pause');
    await page.evaluate(() => { const p = document.getElementById('pause'); if (!p.hidden) document.getElementById('pzResume').click(); });
    await noStick({ x: 120, y: 8 }, 'on the HUD bar (left)');
    await page.evaluate(() => { window._S.hero.kit.forEach(k => k.cdLeft = 0); });
    const sk1 = await centre(page, '#sk1');
    const c1 = await noStick(sk1, 'on a skill button');
    ok(c1.cd[1] > 0, '(c) that skill-button touch still fires the skill', c1.cd);
    ok(!errs.length, 'phone: no page errors', errs);
    await ctx.close();

    // ---------- DESKTOP control (mouse + keyboard, no touch): unchanged ----------
    const dctx = await browser.newContext({ viewport: { width: 1440, height: 800 }, serviceWorkers: 'block' });
    const d = await startRun(dctx, base);
    ok(await d.page.evaluate(() => getComputedStyle(document.getElementById('stick')).display === 'none'), 'desktop: no stick on screen (WASD / arrows move)');
    const dx0 = (await st(d.page)).x;
    await d.page.keyboard.down('d'); await delay(450); await d.page.keyboard.up('d'); await delay(50);
    const dx1 = (await st(d.page)).x;
    ok(dx1 - dx0 > 0.3, 'desktop: D moves the hero right', { from: dx0, to: dx1 });
    await d.page.mouse.move(300, 500); await d.page.mouse.down(); await d.page.mouse.move(380, 500); await delay(300);
    const dm = await st(d.page); await d.page.mouse.up(); await delay(250); const dm2 = await st(d.page);
    ok(!dm.live && Math.abs(dm2.x - dm.x) < 0.05, 'desktop: a mouse drag on the field makes no stick and no movement', { live: dm.live, a: dm.x, b: dm2.x });
    await d.page.evaluate(() => { window._S.hero.ult = window._S.hero.ultMax; }); await d.page.click('#ult'); await delay(200);
    const du = await st(d.page);
    ok(du.ult < du.ultMax, 'desktop: a mouse click on ULT fires the ult', du);
    await d.page.keyboard.press('1'); await delay(200);
    ok((await st(d.page)).cd[0] > 0, 'desktop: key 1 fires skill 1');
    ok(!d.errs.length, 'desktop: no page errors', d.errs);
    await dctx.close();
  } catch (error) { console.error(error); fails++; }
  finally { if (browser) await browser.close(); if (child) child.kill(); try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) {}
    console.log('test_spire_floating_stick_1498: ' + (checks - fails) + '/' + checks + ' checks passed'); process.exitCode = fails ? 1 : 0; }
})();
