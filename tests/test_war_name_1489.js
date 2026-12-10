'use strict';
// v1489 (Phil 3 Dec: "When i declare war on someone their name should turn red and the timer countdown on declare war should appear until
// their name"). Headless Chromium on this checkout's server (tests/helpers/screens-1450.js rig, temp DB, free port), phone 844x390 (touch)
// and desktop 1280x720. Three castles next to yours: a real player you declare war on, a bot you declare war on, and a real player who
// declared war on YOU (seeded in the DB). For each state, at both sizes:
//   1. countdown: the three names are red (#ff5b5b) with "War in mm:ss" under the name, the same small font as the Lv line, not over the
//      Lv line or the castle; the countdown goes down; a page reload mid-countdown still shows it (read from the server's war list);
//      zoomed all the way in the label is still clear; zoomed out no castle names are drawn at all (only the small target markers);
//   2. war started (server stopped, readyAt moved into the past in the temp DB, server restarted): names still red, the countdown gone;
//   3. war ended (expireAt moved into the past the same way): names back to the normal blue, no countdown.
// A castle you are not at war with stays blue the whole time. WAR_NAME_SHOTS=<dir> also copies the screenshots there.
const fs = require('fs'), path = require('path');
const H = require('./helpers/screens-1450.js');
const C = H.checker('test_war_name_1489.js');
const WL = require('../server/world-location.js');
const TERRAIN = new Set(require('../server/world-terrain-blocked.json').cells);
const HEROES = { vael: 60, sylthaine: 60, vireo: 60, tick: 60, fritz: 60 };
const SHOT_DIR = process.env.WAR_NAME_SHOTS || fs.mkdtempSync(path.join(require('os').tmpdir(), 'ew-war-name-1489-'));
fs.mkdirSync(SHOT_DIR, { recursive: true });
const RED = 'rgb(255, 91, 91)', BLUE = 'rgb(125, 180, 255)';
const SIZES = [{ w: 1280, h: 720, touch: false, tag: 'desktop' }, { w: 844, h: 390, touch: true, tag: 'phone' }];
const FOE = 'warname-foe', RAIDER = 'warname-raider', CALM = 'warname-calm';

function seed() {
  const db = H.seedDB(HEROES, u => { u.rank = 3; });
  const d = JSON.parse(fs.readFileSync(db.file, 'utf8')), me = d.users[H.UID];
  const occ = new Set(TERRAIN), take = loc => { for (const k of WL.footKeys(loc.x, loc.y)) occ.add(k); return loc; };
  const home = take(WL.openInRegion('alumron', occ, undefined, 4000));
  const ax = WL.anchorX(home.x), ay = WL.anchorY(home.y), F = WL.FOOT;
  const near = (dx, dy) => take(WL.nearestInRegion('alumron', WL.cornerX(ax + dx * F), WL.cornerY(ay + dy * F), occ));
  me.worldLocation = home;
  const mk = (id, name, loc) => { const u = JSON.parse(JSON.stringify(me)); Object.assign(u, { id, name, rank: 10 + Object.keys(d.users).length, worldLocation: loc, worldWars: {}, created: Date.now() - 30 * 86400000 });
    d.users[id] = u; d.byName[name.toLowerCase()] = id; return u; };
  mk(FOE, 'Odo Ashwood', near(4, 0)); mk(CALM, 'Calm Neighbour', near(0, 4));
  const raider = mk(RAIDER, 'Raid Lord', near(0, -5));
  raider.worldWars[H.UID] = { readyAt: Date.now() + 25 * 60000, expireAt: Date.now() + 72 * 3600000 };   // a real player declared war on you
  fs.writeFileSync(db.file, JSON.stringify(d));
  return { db, home };
}
function editWars(file, fn) { const d = JSON.parse(fs.readFileSync(file, 'utf8')); fn(d.users[H.UID].worldWars || {}, d.users[RAIDER].worldWars); fs.writeFileSync(file, JSON.stringify(d)); }

let shotN = 0;
async function shot(pg, name) { shotN++; const f = path.join(SHOT_DIR, String(shotN).padStart(2, '0') + '-' + name.replace(/[^A-Za-z0-9._-]+/g, '_') + '.png');
  await pg.screenshot({ path: f, scale: 'css' }).catch(e => console.log('  (screenshot failed: ' + e.message + ')'));
  try { console.log('SHOT64 test_war_name_1489/' + path.basename(f) + ' ' + fs.readFileSync(f).toString('base64')); } catch (_) {} return f; }

/* open the World Map the way a player does (City Wall -> World) and zoom in on your castle until castles are drawn */
async function openMap(pg, S, home) {
  await pg.evaluate(() => { try { closePopout(); } catch (e) {} WALL_TAB = 'wall'; show('wall'); });
  await pg.waitForSelector('#wall>[data-nav="world"]', { timeout: 30000 });
  await pg.evaluate(() => document.querySelector('#wall>[data-nav="world"]').click());
  await pg.waitForFunction(() => state === 'world' && document.getElementById('wzone') && document.getElementById('wzoneInner'), null, { timeout: 60000 });
  await H.wait(1200);
  await pg.evaluate(() => { document.querySelectorAll('#tutOffer,.ftutOv,#ftutOv').forEach(n => n.remove()); const p = myCastlePos(); mapZoomCloseAt(p.x, p.y); });
  await pg.waitForFunction(() => mapDetailsOn(), null, { timeout: 20000 }).catch(() => {});
  await pg.evaluate(() => fetchRealCities(true));
  await pg.waitForFunction(() => [...document.querySelectorAll('#wzoneInner .wnode.city')].some(e => e._wmCity && e._wmCity.name === 'Raid Lord'), null, { timeout: 30000 });
  // in to where the map writes castle names (the label gate: at most WM_LABEL_MAX_SQ squares across), centred on your castle
  await pg.evaluate(() => { const zone = document.getElementById('wzone'), b = worldZoomBounds(zone); worldZoomTo(Math.min(b.max, zone.clientWidth / (WM_LABEL_MAX_SQ * 0.8 * WORLD_W / GRID_COLS))); });
  await H.wait(600);
  await pg.evaluate(() => { const zone = document.getElementById('wzone');
    const p = myCastlePos(); zone.scrollLeft = p.x / 100 * WORLD_W * worldZoom - zone.clientWidth / 2; wzSetTop(zone, p.y / 100 * WORLD_H - zone.clientHeight / 2 / worldZoom); zone.dispatchEvent(new Event('scroll')); });
  await H.wait(1500);
  await pg.evaluate(() => document.querySelectorAll('#tutOffer,.ftutOv,#ftutOv').forEach(n => n.remove()));
  await pg.waitForFunction(() => !document.getElementById('wzoneInner').classList.contains('wm-nolab'), null, { timeout: 10000 }).catch(() => {});
}

/* the label of each castle by name: colour, countdown text, font sizes and whether it overlaps the Lv line or the castle */
const labels = (pg, names) => pg.evaluate(names => {
  const out = {}; const box = e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const hit = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
  for (const n of names) { const el = [...document.querySelectorAll('#wzoneInner .wnode.city')].find(e => e._wmCity && e._wmCity.name === n); if (!el) { out[n] = null; continue; }
    const nm = el.querySelector('.wmName'), tm = el.querySelector('.wmWarT'), lv = el.querySelector('.wlab > .nl:not(.wmWarT):not(.wmName)') || el.querySelector('.wmName')   /* v1513 (Phil 9 Dec 19:3x): a player castle has no Lv line any more - its name row stands in */, art = el.querySelector('img.castle-spr') || el.querySelector('.ic');
    const shown = tm && !tm.hidden && getComputedStyle(tm).display !== 'none' && tm.textContent.trim() !== '';
    const T = shown ? box(tm) : null, L = box(lv), A = art ? box(art) : null, N = box(nm);
    out[n] = { seen: N.w > 0 && N.h > 0, color: getComputedStyle(nm).color, timer: shown ? tm.textContent.trim() : '', timerColor: shown ? getComputedStyle(tm).color : null,
      timerFont: shown ? getComputedStyle(tm).fontSize : null, lvFont: getComputedStyle(lv).fontSize, lvText: lv.textContent.trim(), nameFont: getComputedStyle(nm).fontFamily === getComputedStyle(lv).fontFamily,
      timerOverLv: shown ? hit(T, L) : false, timerOverCastle: shown && A ? hit(T, A) : false, timerOverName: shown ? hit(T, N) : false, timerAboveName: shown ? T.b <= N.y + 1 : null, nameAtBase: Math.abs(N.y - box(el.querySelector('.wlab')).y) <= 3,
      shadow: shown ? getComputedStyle(tm).textShadow !== 'none' : null, onScreen: N.x >= 0 && N.r <= innerWidth && N.y >= 0 && N.b <= innerHeight, bot: !!el._wmCity.bot, real: !!el._wmCity.real }; }
  return out; }, names);
const secs = s => { const m = /(\d+):(\d\d)/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : NaN; };

(async () => {
  const { db, home } = seed();
  let srv = await H.server(db.file), pg, botName = null;
  try {
    // ---------- 1. countdown ----------
    for (const S of SIZES) {
      pg = await H.game(srv.port, { w: S.w, h: S.h, touch: S.touch });
      await openMap(pg, S, home);
      if (!botName) {   // a bot castle in view near you, declared on through the same city menu action as the real player
        const before = await labels(pg, ['Odo Ashwood', 'Calm Neighbour']);
        C.ok(before['Odo Ashwood'] && before['Odo Ashwood'].color === BLUE && !before['Odo Ashwood'].timer, S.tag + ': before any declaration Odo Ashwood is the normal blue, no countdown', before['Odo Ashwood']);
        botName = await pg.evaluate(() => { const p = myCastlePos(), els = [...document.querySelectorAll('#wzoneInner .wnode.city')].filter(e => e._wmCity && e._wmCity.bot && e.getBoundingClientRect().left > 40 && e.getBoundingClientRect().right < innerWidth - 120 && e.getBoundingClientRect().top > 60 && e.getBoundingClientRect().bottom < innerHeight - 120);
          els.sort((a, b) => Math.hypot(a._wmCity.x - p.x, a._wmCity.y - p.y) - Math.hypot(b._wmCity.x - p.x, b._wmCity.y - p.y)); return els[0] ? els[0]._wmCity.name : null; });
        C.ok(!!botName, S.tag + ': a bot castle is in view to declare war on', botName);
        for (const n of ['Odo Ashwood', botName]) {
          const r = await pg.evaluate(async n => { const c = worldCities().find(x => x.name === n); cityAction('war', c, null); for (let i = 0; i < 60 && !SERVER_WARS?.byId.get(String(c.id))?.some(w => !w.incoming); i++) await new Promise(r => setTimeout(r, 100)); return !!SERVER_WARS?.byId.get(String(c.id))?.some(w => !w.incoming); }, n);
          C.ok(r, S.tag + ': war declared on ' + n + ' through the city menu action (server answered)'); }
        await H.wait(1200);
      }
      const names = ['Odo Ashwood', botName, 'Raid Lord', 'Calm Neighbour'];
      const a = await labels(pg, names); await H.wait(2600); const b = await labels(pg, names);
      for (const n of ['Odo Ashwood', botName, 'Raid Lord']) {
        const x = a[n], y = b[n], who = n === 'Raid Lord' ? 'declared war on you' : (x && x.bot ? 'bot you declared on' : 'player you declared on');
        C.ok(x && x.seen && x.onScreen && x.color === RED, S.tag + ': ' + n + ' (' + who + ') - name is red', x && x.color);
        C.ok(x && /^War in \d+:\d\d$/.test(x.timer) && x.timerColor === RED && x.timerFont === '9px' && x.nameFont && x.shadow, S.tag + ': ' + n + ' - "War in mm:ss" in red, the Lv line\'s font and size, outlined', x && { timer: x.timer, color: x.timerColor, font: x.timerFont, lv: x.lvFont });
        C.ok(x && !x.timerOverLv && !x.timerOverName && x.timerAboveName && x.nameAtBase, S.tag + ': ' + n + ' - the countdown sits over the name (Phil 8 Dec), the name stays at the castle base (Phil: do not move the name)', x && { lv: x.timerOverLv, base: x.nameAtBase, name: x.timerOverName, above: x.timerAboveName });
        C.ok(y && secs(y.timer) < secs(x.timer) && secs(x.timer) - secs(y.timer) <= 4, S.tag + ': ' + n + ' - the countdown goes down (' + x.timer + ' -> ' + y.timer + ')'); }
      C.ok(a['Calm Neighbour'] && a['Calm Neighbour'].color === BLUE && !a['Calm Neighbour'].timer, S.tag + ': Calm Neighbour (no war) stays blue with no countdown', a['Calm Neighbour']);
      C.ok(a['Raid Lord'] && secs(a['Raid Lord'].timer) > 20 * 60 && secs(a['Odo Ashwood'].timer) > 25 * 60 && secs(a['Odo Ashwood'].timer) <= 30 * 60, S.tag + ': the countdowns are the server\'s (30 min from your declaration; ~25 min left on the seeded one)', { odo: a['Odo Ashwood'].timer, raid: a['Raid Lord'].timer });
      console.log('  shot ' + await shot(pg, S.tag + '-1-countdown'));
      // reload mid-countdown
      await pg.reload({ waitUntil: 'domcontentloaded' });
      await pg.waitForFunction(() => typeof api === 'function' && typeof LANG === 'object' && typeof ledgerSync === 'function', null, { timeout: 180000 });
      await H.wait(1500); await pg.evaluate(() => { const p = document.querySelector('.splashPlay'); if (p) p.click(); }); await H.wait(800);
      await pg.evaluate(async () => { G.tutSkipped = true; G.tutDone = true; G.ftutOff = true; await ledgerSync(); });
      await pg.evaluate(() => { G.wars = []; });   // the save's own copy is gone too: only the server's list can bring the red names back
      await openMap(pg, S, home);
      const c = await labels(pg, names);
      for (const n of ['Odo Ashwood', botName, 'Raid Lord'])
        C.ok(c[n] && c[n].seen && c[n].color === RED && /^War in \d+:\d\d$/.test(c[n].timer) && secs(c[n].timer) <= secs(b[n].timer) && !c[n].timerOverLv, S.tag + ': after a page reload (save copy cleared) ' + n + ' is still red with the countdown (' + (c[n] && c[n].timer) + ')');
      console.log('  shot ' + await shot(pg, S.tag + '-2-after-reload'));
      // zoomed all the way in: the same label, still clear
      await pg.evaluate(() => { worldZoomTo(worldZoomBounds(document.getElementById('wzone')).max); const zone = document.getElementById('wzone'), p = myCastlePos(); zone.scrollLeft = p.x / 100 * WORLD_W * worldZoom - zone.clientWidth / 2; wzSetTop(zone, p.y / 100 * WORLD_H - zone.clientHeight / 2 / worldZoom); zone.dispatchEvent(new Event('scroll')); });
      await H.wait(1500);
      const z = await labels(pg, ['Raid Lord']);
      C.ok(z['Raid Lord'] && z['Raid Lord'].seen && z['Raid Lord'].color === RED && /^War in/.test(z['Raid Lord'].timer) && !z['Raid Lord'].timerOverLv, S.tag + ': zoomed all the way in, Raid Lord is red with the countdown, still clear of the Lv line, name not moved', z['Raid Lord']);
      console.log('  shot ' + await shot(pg, S.tag + '-3-max-zoom'));
      // zoomed out: no castle names at all (the map shows small markers there), so nothing to colour
      await pg.evaluate(() => { worldZoomTo(worldZoomBounds(document.getElementById('wzone')).min); });
      await H.wait(1500);
      const far = await pg.evaluate(() => ({ names: [...document.querySelectorAll('#wzoneInner .wnode.city:not(.me) .wmName')].length, marks: document.querySelectorAll('#wFarMarks .wfarMark.tgt').length }));
      C.ok(far.names === 0, S.tag + ': zoomed out, no castle names are drawn (nothing to colour there)', far);
      C.ok(!pg._errs.length, S.tag + ': no page errors', pg._errs.slice(0, 3));
      await pg._ctx.close(); pg = null;
    }
    // ---------- 2. the war has started ----------
    await srv.stop();
    editWars(db.file, (mine, raider) => { for (const w of Object.values(mine)) w.readyAt = Date.now() - 1000; raider[H.UID].readyAt = Date.now() - 1000; });
    srv = await H.server(db.file);
    for (const S of SIZES) {
      pg = await H.game(srv.port, { w: S.w, h: S.h, touch: S.touch }); await openMap(pg, S, home);
      const l = await labels(pg, ['Odo Ashwood', botName, 'Raid Lord', 'Calm Neighbour']);
      for (const n of ['Odo Ashwood', botName, 'Raid Lord']) C.ok(l[n] && l[n].seen && l[n].color === RED && l[n].timer === '', S.tag + ': war started - ' + n + ' stays red, the countdown is gone', l[n] && { color: l[n].color, timer: l[n].timer });
      C.ok(l['Calm Neighbour'] && l['Calm Neighbour'].color === BLUE, S.tag + ': war started - Calm Neighbour still blue');
      console.log('  shot ' + await shot(pg, S.tag + '-4-war-started'));
      C.ok(!pg._errs.length, S.tag + ': no page errors (war started)', pg._errs.slice(0, 3));
      await pg._ctx.close(); pg = null;
    }
    // ---------- 3. the war has ended ----------
    await srv.stop();
    editWars(db.file, (mine, raider) => { for (const w of Object.values(mine)) w.expireAt = Date.now() - 1000; raider[H.UID].expireAt = Date.now() - 1000; });
    srv = await H.server(db.file);
    for (const S of SIZES) {
      pg = await H.game(srv.port, { w: S.w, h: S.h, touch: S.touch }); await openMap(pg, S, home);
      const l = await labels(pg, ['Odo Ashwood', botName, 'Raid Lord']);
      for (const n of ['Odo Ashwood', botName, 'Raid Lord']) C.ok(l[n] && l[n].seen && l[n].color === BLUE && l[n].timer === '', S.tag + ': war ended - ' + n + ' is back to the normal blue, no countdown', l[n] && { color: l[n].color, timer: l[n].timer });
      console.log('  shot ' + await shot(pg, S.tag + '-5-war-ended'));
      C.ok(!pg._errs.length, S.tag + ': no page errors (war ended)', pg._errs.slice(0, 3));
      await pg._ctx.close(); pg = null;
    }
  } catch (e) { C.ok(false, 'run: ' + (e && e.stack || e)); }
  finally { try { if (pg) { await shot(pg, 'failure'); await pg._ctx.close(); } } catch (_) {} await H.closeBrowser(); await srv.stop(); console.log('  screenshots: ' + SHOT_DIR); C.done(); }
})();
