'use strict';
/* v1575 (Phil 18 Dec 2026: all heroes properly anchored in battle). FILMED IN THE GAME: this checkout's server, a real versus fight in headless
   Chromium (SwiftShader) at 1920x1080, once on the v1574 page (BEFORE, git show EW_BASE, default 175de3240) and once on this page (AFTER).
   The filmed hero stands alone mid-field (the others are moved off the field, everyone frozen), the clip is forced the way the Aldren film does
   (tests/test_aldren_anchor_1306.js) and stepped 1/60 s at a time; at each wanted cell (read off the UV window the renderer drew) a crop
   around the hero is shot with a red line through his ground point (the spot the game puts him on) and a cyan line on the ground.
   Clips: Vex ult, Lysara hit, Rivet hit, Seyla green, Vesper ult; Tick and Vulmar idle -> attack (the idle frame first, then the attack).
   Shots come back as SHOT64 lines (the cluster slot is wiped). Checks: every clip filmed on both pages; no page errors. The look itself
   (feet on the red line) is judged by eye on the before / after strips; the numbers are tests/test_anchor_1575.js.
   Run: node tests/screen_anchor_1575.js */
const fs = require('fs'), path = require('path'), cp = require('child_process');
const H = require('./helpers/screens-lockdown.js');
const TEST = 'screen_anchor_1575.js', C = H.checker(TEST), shot = H.shooter(TEST);
const BASE_SHA = process.env.EW_BASE || '175de3240';
const ALLY = ['vex', 'lysara', 'rivet', 'seyla', 'vesper'], FOE = ['tick', 'vulmar'];
const F48 = [0, 5, 8, 12, 16, 20, 24, 30, 36, 42, 47];
const FILM = [['vex', 'ult', [0, 4, 5, 6, 7, 9, 13, 20, 30, 40, 47]], ['lysara', 'hit', null], ['rivet', 'hit', null], ['seyla', 'green', null],
  ['vesper', 'ult', [0, 12, 24, 28, 29, 30, 31, 32, 36, 42, 47]], ['tick', 'attack', null, true], ['vulmar', 'attack', null, true]];
async function fight(pg) {
  await pg.evaluate(([A, F]) => { A.concat(F).forEach(k => G.unlocked[k] = true); G.team = A.slice(); CUR = { mode: 'arena', seed: 7 };
    startVersus(F.map(k => ({ key: k, level: 30 })), true, A.slice()); }, [ALLY, FOE]);
  for (let i = 0; i < 400; i++) { if (await pg.evaluate(n => state === 'battle' && units.length >= n && units.every(u => u.mesh || u.sprite), ALLY.length + FOE.length)) break; await H.wait(250); }
  await pg.evaluate(() => { window.requestAnimationFrame = () => 0; window.__t = performance.now(); last = window.__t;
    units.forEach(u => { u.greenCd = u.blueCd = 999; u.energy = 0; u.maxHp = u.hp = 1e7; u.speed = 0; u.atkCd = 99; u._home = [u.x, u.y]; });
    units.forEach(u => { for (const k in u.anim) if (k[0] !== '_') try { _loadClip(u.anim[k]); } catch (e) {} }); });
  for (let i = 0; i < 120; i++) { const n = await pg.evaluate(() => units.every(u => ['idle', 'attack', 'hit', 'green', 'ult'].every(s => !u.anim[s] || (u.anim[s].tex && u.anim[s].tex.image)))); if (n) break; await H.wait(500); }
  await H.wait(1500);
}
// steps the clip until the renderer draws cell `want` (or later); returns the drawn feet's world x / y and the ground point on screen
const STEP = ([hero, clip, want, idle]) => {
  const u = units.find(x => x.key === hero), A = u.anim[clip];
  if (!window.__solo || window.__solo !== hero) { window.__solo = hero;
    units.forEach(o => { if (o !== u) { o.x = o._ax = -4000; o.y = o._ay = -4000; } }); u.x = u._ax = 950; u.y = u._ay = 640; u._faceDir = 1; }
  const cols = A._lay ? A._lay.c : A.cols, rws = A._lay ? A._lay.r : A.rows; let cell = -1, s = null;
  for (let i = 0; i < 600; i++) {
    if (idle) { u._abilAnim = null; u._abilHold = 0; u._hitHold = 0; }
    else if (clip === 'hit') u._hitHold = 5; else { u._abilAnim = clip; u._abilHold = 5; u._abilPri = 9; u._castSlot = clip; }
    window.__t += 1000 / 60; loop(window.__t); s = u.sprite || u.mesh;
    if (idle) { cell = 0; break; }
    if (!s || s.material.map !== A.tex || !s._uv) continue;
    const v = s._uv, x0 = Math.min(v[2], v[2] + v[0]); cell = Math.round(rws * (1 - v[3]) - 1) * cols + Math.round(x0 * cols - 0.0001 * cols);
    if (cell >= want) break; }
  const cv = renderer.domElement.getBoundingClientRect(), P = new TH.Vector3(wx(u.x), 0, wz(u.y)).project(camera);
  const sx = cv.left + (P.x + 1) / 2 * cv.width, sy = cv.top + (1 - P.y) / 2 * cv.height;
  const top = new TH.Vector3(wx(u.x), u.sprH || 3.5, wz(u.y)).project(camera), hpx = sy - (cv.top + (1 - top.y) / 2 * cv.height);
  let ov = document.getElementById('__anc'); if (!ov) { ov = document.createElement('div'); ov.id = '__anc'; ov.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2147483647'; document.body.appendChild(ov); }
  ov.innerHTML = '<div style="position:fixed;left:' + (sx - 0.5) + 'px;top:' + (sy - hpx * 1.7) + 'px;width:1px;height:' + (hpx * 1.85) + 'px;background:#ff3030"></div>' +
    '<div style="position:fixed;left:' + (sx - hpx * 1.6) + 'px;top:' + sy + 'px;width:' + (hpx * 3.2) + 'px;height:1px;background:#30e0ff"></div>';
  // drawn feet: the quad's bottom-centre band in world x (anchor + scale; the cell's own foot pixels are not read here - see test_aldren_anchor_1306 for that)
  const fx = s ? s.position.x + (0.5 - s.center.x) * s.scale.x * (s._uv && s._uv[0] < 0 ? -1 : 1) : null, fy = s ? s.position.y - s.center.y * s.scale.y : null;
  return { cell, sx, sy, hpx, fx, fy };
};
async function filmAll(pg, tag) {
  const out = {};
  for (const [hero, clip, frames, idleFirst] of FILM) {
    const rows = []; const want = frames || F48;
    if (idleFirst) { const r = await pg.evaluate(STEP, [hero, 'idle', 0, true]);
      const w = r.hpx * 1.7; await shot(pg, tag + '_' + hero + '_' + clip + '_idle', { clip: { x: Math.max(0, r.sx - w), y: Math.max(0, r.sy - r.hpx * 1.75), width: 2 * w, height: r.hpx * 1.95 } }); rows.push(Object.assign({ f: 'idle' }, r)); }
    for (const f of want) { const r = await pg.evaluate(STEP, [hero, clip, f, false]); if (r.cell < 0) { rows.push({ f, err: 'not drawn' }); continue; }
      const w = r.hpx * 1.7; await shot(pg, tag + '_' + hero + '_' + clip + '_f' + String(f).padStart(2, '0'), { clip: { x: Math.max(0, r.sx - w), y: Math.max(0, r.sy - r.hpx * 1.75), width: 2 * w, height: r.hpx * 1.95 } });
      rows.push(Object.assign({ f }, r)); }
    out[hero + '.' + clip] = rows; await pg.evaluate(() => { window.__solo = null; units.forEach(u => { if (u._home) { u.x = u._ax = u._home[0]; u.y = u._ay = u._home[1]; } }); });
  }
  return out;
}
(async () => {
  const db = H.seedDB(Object.fromEntries(ALLY.concat(FOE).map(k => [k, 30]))); const srv = await H.server(db.file);
  try {
    const basePage = cp.execSync('git show ' + BASE_SHA + ':emberweave-heroes.html', { cwd: H.ROOT, maxBuffer: 64 << 20 }).toString('utf8');
    const res = {};
    for (const [tag, opt] of [['BEFORE_v1574', { playHTML: basePage }], ['AFTER_v1575', {}]]) {
      const pg = await H.game(srv.port, Object.assign({ w: 1920, h: 1080, ctxOpt: { serviceWorkers: 'block' } }, opt));
      await H.clean(pg); await fight(pg); res[tag] = await filmAll(pg, tag);
      C.ok(pg._errs.length === 0, tag + ': no page errors', pg._errs.slice(0, 3).join(' | ')); await pg._ctx.close(); }
    for (const [hero, clip] of FILM) { const id = hero + '.' + clip, b = res.BEFORE_v1574[id], a = res.AFTER_v1575[id];
      const okN = r => r.filter(x => x.cell >= 0).length;
      C.ok(okN(b) >= b.length - 1 && okN(a) >= a.length - 1, id + ': filmed on both pages (' + okN(b) + ' / ' + okN(a) + ' shots)');
      const sp = (r, k) => { const v = r.filter(x => x.cell >= 0 && x[k] != null).map(x => x[k]); return v.length ? Math.max(...v) - Math.min(...v) : 0; };
      console.log('  ' + id + ' quad centre x spread (world units, the anchor the game sets) before ' + sp(b, 'fx').toFixed(3) + ' after ' + sp(a, 'fx').toFixed(3) + ' | quad bottom y spread before ' + sp(b, 'fy').toFixed(3) + ' after ' + sp(a, 'fy').toFixed(3)); }
  } catch (e) { C.ok(false, 'run: ' + (e.stack || e)); }
  finally { await H.closeBrowser(); await srv.stop(); }
  C.done(); process.exit(process.exitCode || 0);
})();
