'use strict';
// v1537 PANEL STACK AUDIT (Phil 14 Dec 2026: on the World Map, Group Attack inside the Marches panel opened the Group Attack panel BEHIND
// the Marches panel - "figure out how many panels have this issue and solve it").
// A real server (one-file world, WORLD_RALLY_ENABLED=1), a signed-in test account per screen size (level 13+, a guild of its own, heroes),
// Chromium at phone landscape (844x390) and desktop (1280x720), both at once. For every panel A in the list below:
//   - open A the way the game does (its own open function / screen change), find A's new layer(s) on the page
//   - press every button inside A (a fresh A each time; Close / Back / Leave / Delete-style buttons are skipped)
//   - every NEW panel B that appears must be the topmost thing at its own centre (document.elementFromPoint at the centre of B's card)
// Each failure prints: size, A, the button, B, and what sits on top instead (with z-index). PANEL_STACK_ONLY=<regex> limits the A list.
// Starts servers + browsers: run on the cluster (cluster_suite --only test_panel_stack_1537 --browser-on-cluster test_panel_stack_1537.js).
// Exits non-zero when any B ends up under something.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
let chromium = null;
for (const p of ['playwright', 'C:\\Users\\Home\\Downloads\\ew-realm-suite\\node_modules\\playwright']) { try { chromium = require(p).chromium; if (chromium) break; } catch (e) {} }
const root = path.join(__dirname, '..');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ONLY = process.env.PANEL_STACK_ONLY ? new RegExp(process.env.PANEL_STACK_ONLY, 'i') : null;
// The whole list takes ~33 min in one go, so the suite runs it as test_panel_stack_1537_1.js .. _6.js side by side: PANEL_STACK_PART="2/6" = every 6th
// panel from the 2nd. Together the parts open every panel. Without it this file runs the whole list.
const PART = /^(\d+)\/(\d+)$/.exec(process.env.PANEL_STACK_PART || '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

async function server() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pstack-1537-')), db = path.join(temp, 'db.json'), port = await freePort(), base = 'http://127.0.0.1:' + port;
  let child = null, log = '';
  const req = async (method, route, data, token, ip) => { const r = await fetch(base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'content-type': 'application/json' } : {}), 'x-forwarded-for': ip || '10.73.0.1' }, body: data ? JSON.stringify(data) : undefined });
    const t = await r.text(); let b = {}; try { b = JSON.parse(t); } catch (_) {} return { status: r.status, body: b }; };
  const start = async admin => { child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, PORT: String(port), DB_FILE: db, ADMIN_IDS: admin || '', DB_STORE: '',
      NODE_ENV: 'test', SIM_WORKERS: '0', DATABASE_URL: '', REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', SERVER_SECRET: 'v1537-test', WORLD_RALLY_ENABLED: '1' } });
    const c = child; c.stderr.on('data', d => { log = (log + d).slice(-4000); });
    for (const t0 = Date.now(); Date.now() - t0 < 60000; ) { if (c.exitCode !== null) throw Error('server exited: ' + log); try { if ((await fetch(base + '/health')).ok) return; } catch (_) {} await sleep(100); } throw Error('server not ready: ' + log); };
  const stop = async () => { if (!child) return; const c = child; child = null; const gone = () => c.exitCode !== null || c.signalCode !== null; const ex = new Promise(r => { if (gone()) r(); else c.once('exit', r); });
    c.kill('SIGTERM'); await Promise.race([ex, sleep(10000)]); if (!gone()) { try { c.kill('SIGKILL'); } catch (_) {} await Promise.race([ex, sleep(10000)]); } };
  return { base, db, temp, req, start, stop, log: () => log };
}
async function player(S, A, name, ip) {
  const r = await S.req('POST', '/api/register', { name, pass: 'password1' }, null, ip); assert.ok(r.body.token, JSON.stringify(r.body).slice(0, 160));
  const keys = ['vael', 'sylthaine', 'vireo', 'brannus', 'mirelle'];
  const g = await S.req('POST', '/api/admin/led-grant', { userId: r.body.profile.id, unlock: keys, heroKeys: keys, px: 900000, heroXp: 900000, gems: 50000 }, A); assert.equal(g.body.ok, true, JSON.stringify(g.body).slice(0, 160));
  const w = await S.req('GET', '/api/world/state', null, r.body.token, ip); assert.ok(w.body && w.body.locked === false, 'castle placed: ' + JSON.stringify(w.body).slice(0, 160));
  const gc = await S.req('POST', '/api/guild/create', { name: name + ' Hold' }, r.body.token, ip); assert.ok(gc.body && (gc.body.ok || gc.body.guild), 'guild: ' + JSON.stringify(gc.body).slice(0, 160));
  return { id: r.body.profile.id, token: r.body.token, name, ip, keys };
}

// ---------- the panels (A) ----------
// open: page-side code that opens A. screen: the screen A lives on. root: a selector for A when it is not a new fixed layer (map pop-ups).
// tabs: a selector for A's own tabs (each tab is crawled as its own A). prep: page-side code run after the screen is up, before open.
const W = 'world';
const GUILD_TABS = ['chat', 'ranks', 'requests', 'contribute', 'embassy', 'war', 'raid', 'level', 'shop', 'rally', 'duel'];
const PANELS = [
  // World Map
  { n: 'World Map HUD', screen: W, open: '0', root: '.wmhud-top,.wmhud-bot,#mapCtl' },
  { n: 'Marches', screen: W, open: 'openMarchInfo()', wait: '[data-ps-rally],button', settle: 1800 },
  { n: 'Group Attack lobby', screen: W, open: 'openRallyPanel()', settle: 1500 },
  { n: 'Find mines', screen: W, open: 'openMineSearch()', settle: 1500 },
  { n: 'Coordinates', screen: W, open: 'openCoordSearch()' },
  { n: 'Bookmarks', screen: W, open: 'openMapBookmarks()' },
  { n: 'Shield', screen: W, open: 'openShield()' },
  { n: 'Map Embassy', screen: W, open: 'openMapEmbassy()' },
  { n: 'Teleport', screen: W, open: 'openTelePopout()' },
  { n: 'City siege panel', screen: W, open: "openSiegePanel(EmberweaveWorldSiege.sites().find(s=>s.kind==='city').id)", settle: 900 },
  { n: 'World Tree panel', screen: W, open: "openSiegePanel('tree')", settle: 1500 },
  { n: 'Mine pop-up', screen: W, open: "(document.querySelector('#wzoneInner .wnode.mine')||{click(){}}).click()", root: '.citymenu' },
  { n: 'Mine send', screen: W, open: "openMineSelect({id:'t1',res:'silver',level:3,x:10,y:10,name:'Test'})" },
  { n: 'March select (city)', screen: W, open: "(s=>openMarchSelect('siege',{id:s.id,siteId:s.id,name:s.name,x:s.x,y:s.y}))(EmberweaveWorldSiege.sites().find(s=>s.kind==='city'))" },
  { n: 'Group Attack picker', screen: W, open: "(s=>openRallyPicker('start',{id:s.id,name:s.name,x:s.x,y:s.y,type:'city'}))(EmberweaveWorldSiege.sites().find(s=>s.kind==='city'))" },
  { n: 'Chat', screen: W, open: "(document.querySelector('#chatWidget .cw-head,#chatWidget button')||{click(){}}).click()", root: '#chatWidget' },
  // hero screens
  { n: 'Heroes', screen: 'heroesPanel', open: '0', root: '#heroesPanel' },
  { n: 'Hero window', screen: 'heroesPanel', open: "detailHero=G.team[0]||HERO_KEYS.find(k=>G.unlocked[k]);heroTab='stats';show('heroDetail')", root: '#heroDetail', tabs: '.hd-tab' },
  { n: 'Stars', screen: 'heroesPanel', open: "detailHero=G.team[0];openStarsPanel(G.team[0])" },
  { n: 'Affinities', screen: 'campaign', open: 'openAffinities()' },
  { n: 'Well', screen: 'home', open: 'openWell()', settle: 1500 },
  { n: 'Shrine', screen: 'home', open: 'openShrine()', settle: 1500 },
  // guild
  ...GUILD_TABS.map(k => ({ n: 'Guild: ' + k, screen: 'guild', prep: "guildTab='" + k + "';renderGuild()", open: '0', root: '#guild', settle: 1200 })),
  { n: 'Guild manage', screen: 'guild', open: 'openGuildManage()' },
  { n: 'Guild banner', screen: 'guild', open: 'openGuildBanner()' },
  { n: 'Guild shop', screen: 'guild', open: 'openGuildShop()' },
  // shops, settings, other screens
  ...['market', 'shadymarket', 'arena', 'arenaShop', 'forge', 'wishing', 'mail', 'bag', 'quest', 'temple', 'watchtower', 'tech', 'wall', 'dungeon', 'elite', 'skyfall', 'signin', 'online', 'account', 'rankings', 'menu']
    .map(s => ({ n: 'Screen: ' + s, screen: s, open: '0', root: '#' + s, settle: 900 })),
  { n: 'Settings', screen: 'settings', open: '0', root: '#settings', tabs: '[data-settab]' },
  { n: 'Glossary', screen: 'glossary', open: '0', root: '#glossary', tabs: '.glTab' },
  { n: 'Glossary card', screen: 'glossary', open: "glTab='monsters';renderGlossary();(document.querySelector('#glGrid [data-id],#glGrid .glCard')||{click(){}}).click()", root: '#glModal' },
  { n: 'Profile', screen: 'home', open: 'openProfile()', root: '#profileModal' },
  { n: 'Patron', screen: 'home', open: 'openPatron()' },
  { n: 'Arena rankings', screen: 'arena', open: 'openRankings()', settle: 1200 },
  { n: 'Arena rules', screen: 'arena', open: 'arenaRules()' },
  { n: 'Patch notes', screen: 'settings', open: 'openPatchNotes()' },
];

// ---------- page-side probe ----------
function probeInit() {
  const HUD = '#mapCtl,.wmhud-top,.wmhud-bot,#chatWidget,#muteBtn,#ftutBar,#ewNotify,#banner,#rotateGate,#splash,.splashStatus,#netGate,#tutFx,.gw-ghost,#tlTreeTip,.tl-tip';
  const vis = e => { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; const r = e.getBoundingClientRect(); return r.width > 30 && r.height > 24 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const area = e => { const r = e.getBoundingClientRect(); return Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); };
  const VA = () => innerWidth * innerHeight;
  // every visible fixed layer (any depth) that covers >= 4% of the screen
  const layers = () => { const out = []; for (const e of document.body.querySelectorAll('*')) { if (e.tagName === 'SCRIPT' || e.tagName === 'STYLE') continue; const cs = getComputedStyle(e); if (cs.position !== 'fixed') continue; if (!vis(e) || area(e) < VA() * 0.04) continue; if (e.closest(HUD)) continue; out.push(e); } return out; };
  const desc = e => { if (!e) return 'nothing'; let s = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''); const z = getComputedStyle(e).zIndex; if (z && z !== 'auto') s += '[z' + z + ']'; const tx = (e.querySelector && e.querySelector('h1,h2,h3,strong,b,[id$=Title]'))?.textContent?.trim().slice(0, 30); if (tx) s += ' "' + tx + '"'; return s; };
  const layerOf = e => { let top = null; for (let x = e; x && x !== document.body; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.position === 'fixed' || (cs.zIndex !== 'auto' && cs.position !== 'static')) top = x; } return top || e; };
  const card = rootEl => { let c = rootEl; for (let d = 0; d < 5; d++) { if (area(c) < VA() * 0.85) break; let best = null, ba = 0; for (const k of c.children) { if (!vis(k)) continue; const a = area(k); if (a > ba) { ba = a; best = k; } } if (!best) break; c = best; } return c; };
  const SKIP = /^(×|✕|x|close|back|cancel|leave|log ?out|sign ?out|delete|disband|kick|remove|demote|transfer|switch|reset|clear|download|quit|exit)\b|leave guild|delete|disband|sign out|log out|switch account|clear data/i;
  const clickables = (roots, tabSel) => { const seen = new Set(), out = []; for (const r of roots) for (const e of r.querySelectorAll('button,[role=button],a[href],.cm-b,[data-a],[data-nav],[onclick],.wnode,.mc-hero,[data-id],[data-gl]')) {
      if (seen.has(e) || e.disabled || !vis(e)) continue; if (tabSel && e.matches(tabSel)) continue; seen.add(e);
      const lab = (e.getAttribute('aria-label') || e.textContent || e.id || e.className || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (SKIP.test(lab) || /close|back/i.test(e.getAttribute('aria-label') || '') || e.classList.contains('glClose') || e.classList.contains('backbtn')) continue;
      out.push({ e, lab }); } return out.slice(0, 28); };
  window.__PS = {
    base: null, A: [], btns: [], tabs: [],
    snap() { this.before = new Set(layers()); },
    fresh() { const L = layers().filter(e => !this.before.has(e)); return L.filter(e => !L.some(o => o !== e && o.contains(e))); },
    rootsFor(sel) { if (!sel) return this.fresh(); return [...document.querySelectorAll(sel)].filter(vis); },
    setA(sel) { this.A = this.rootsFor(sel); return this.A.map(desc); },
    listTabs(sel) { this.tabs = []; for (const r of this.A) this.tabs.push(...[...r.querySelectorAll(sel)].filter(vis)); return this.tabs.map(t => t.textContent.replace(/\s+/g, ' ').trim().slice(0, 30)); },
    clickTab(i) { const t = this.tabs[i]; if (t) t.click(); },
    listBtns(tabSel) { this.btns = clickables(this.A, tabSel); return this.btns.map(b => b.lab); },
    press(i) { const b = this.btns[i]; if (!b || !b.e.isConnected) return false; this.snap(); b.e.click(); return true; },
    check() { const res = []; for (const n of this.fresh()) { const c = card(n), r = c.getBoundingClientRect();
        const x = Math.max(1, Math.min(innerWidth - 2, r.left + r.width / 2)), y = Math.max(1, Math.min(innerHeight - 2, r.top + r.height / 2));
        const hit = document.elementFromPoint(x, y); const okk = !!hit && (n.contains(hit) || hit === n);
        let why = '';
        if (!okk) {   // tell "drawn under another layer" apart from "drawn on top but taps fall through" (pointer-events / hit-testing)
          const st = document.createElement('style'); st.textContent = '*{pointer-events:auto!important}'; document.head.append(st);
          const vhit = document.elementFromPoint(x, y); st.remove();
          const pe = []; for (let a = c; a && a !== document.documentElement; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.pointerEvents === 'none' || cs.visibility !== 'visible' || cs.display === 'none' || +cs.opacity < 0.05) pe.push(desc(a) + '{pe:' + cs.pointerEvents + ',vis:' + cs.visibility + ',op:' + cs.opacity + '}'); }
          why = ' | drawn-top: ' + (vhit && (n.contains(vhit) || vhit === n) ? 'B' : desc(layerOf(vhit))) + ' | stack: ' + document.elementsFromPoint(x, y).slice(0, 4).map(desc).join(' > ') + (pe.length ? ' | blocked by: ' + pe.slice(0, 3).join(', ') : '') + ' | rect ' + [r.left, r.top, r.width, r.height].map(Math.round).join(',') + ' vp ' + innerWidth + 'x' + innerHeight;
        }
        res.push({ ok: okk, b: desc(n), card: desc(c), at: Math.round(x) + ',' + Math.round(y), top: okk ? '' : desc(layerOf(hit)) + ' (hit ' + desc(hit) + ')' + why }); }
      return res; },
    reset() {
      for (const f of ['closeGlossaryCard', 'mcardClose', 'closePatron', 'svrClose', 'closeTelePopout', 'closeCityMenu']) { try { if (typeof window[f] === 'function') window[f](); } catch (e) {} }
      try { const bi = document.getElementById('bagItemDialog'); if (bi && bi.open) bi.close(); } catch (e) {}   // a modal window: a player must close it before anything behind it can be tapped
      try { document.getElementById('statChartModal')?.classList.remove('open'); } catch (e) {}
      try { const pm = document.getElementById('profileModal'); if (pm) pm.style.display = ''; } catch (e) {}
      try { if (document.querySelector('.popout') && typeof closePopout === 'function') closePopout(); } catch (e) {}
      for (const e of [...document.body.children]) { if (this.base.has(e) || /^(SCRIPT|STYLE|LINK)$/.test(e.tagName)) continue; const cs = getComputedStyle(e); if (cs.position === 'fixed' && !e.closest(HUD)) e.remove(); }
      try { if (window.FTUT && FTUT.cur && typeof ftutEnd === 'function') ftutEnd(true); } catch (e) {}
    },
  };
  window.__PS.base = new Set(document.body.children);
}

async function crawl(page, tag, fails, info) {
  const ev = (code) => page.evaluate(code);
  const goScreen = async (P) => {
    await ev('__PS.reset()'); await sleep(150);
    if (P.screen === W) { const st = await ev('state'); if (st !== W) { await ev("show('world')"); await page.waitForFunction(() => _worldServerAccount === ACC.token && document.getElementById('wzoneInner'), null, { timeout: 20000 }).catch(() => {}); await sleep(900); } }
    else { await ev('show(' + JSON.stringify(P.screen) + ')'); await sleep(500); }
    await ev('__PS.reset()');   // a screen change can bring its own guide / pop-up
    if (P.prep) { await ev('try{' + P.prep + '}catch(e){}'); await sleep(P.settle || 600); }
    await ev('__PS.snap()');
    const err = await ev('(()=>{try{' + P.open + ';return ""}catch(e){return String(e&&e.message||e)}})()');
    await sleep(P.settle || 700);
    const A = await ev('__PS.setA(' + JSON.stringify(P.root || '') + ')');
    return { err, A };
  };
  for (const P of PANELS) {
    if (ONLY && !ONLY.test(P.n)) continue;
    if (PART && PANELS.indexOf(P) % +PART[2] !== +PART[1] - 1) continue;
    let o = await goScreen(P).catch(e => ({ err: String(e.message || e), A: [] }));
    if (!o.A.length) { console.log('  info ' + tag + ' | ' + P.n + ': could not open (' + (o.err || 'no new layer') + ')'); info.push(tag + ' | ' + P.n + ': not opened'); continue; }
    const tabNames = P.tabs ? await ev('__PS.listTabs(' + JSON.stringify(P.tabs) + ')') : [null];
    for (let ti = 0; ti < tabNames.length; ti++) {
      const label = P.n + (tabNames[ti] != null ? ' [' + tabNames[ti] + ']' : '');
      if (ti > 0 || P.tabs) { o = await goScreen(P); if (P.tabs) { await ev('__PS.listTabs(' + JSON.stringify(P.tabs) + ')'); await ev('__PS.clickTab(' + ti + ')'); await sleep(600); await ev('__PS.setA(' + JSON.stringify(P.root || '') + ')'); } }
      const btns = await ev('__PS.listBtns(' + JSON.stringify(P.tabs || '') + ')');
      console.log('  ' + tag + ' | ' + label + ': A = ' + o.A.join(' + ') + ', ' + btns.length + ' buttons');
      for (let i = 0; i < btns.length; i++) {
        if (i > 0) { o = await goScreen(P); if (P.tabs) { await ev('__PS.listTabs(' + JSON.stringify(P.tabs) + ')'); await ev('__PS.clickTab(' + ti + ')'); await sleep(500); await ev('__PS.setA(' + JSON.stringify(P.root || '') + ')'); } await ev('__PS.listBtns(' + JSON.stringify(P.tabs || '') + ')'); }
        const pressed = await ev('__PS.press(' + i + ')').catch(() => false); if (!pressed) continue;
        let res = [];
        for (let t = 0; t < 8 && !res.length; t++) { await sleep(250); res = await ev('__PS.check()').catch(() => []); }
        if (res.length) { await sleep(300); res = await ev('__PS.check()').catch(() => res); }
        for (const r of res) {
          const line = tag + ' | ' + label + ' -> "' + btns[i] + '" opened ' + r.b + (r.card !== r.b ? ' (card ' + r.card + ')' : '');
          if (r.ok) console.log('  ok   ' + line + ' - on top');
          else { console.log('  FAIL ' + line + ' - UNDER ' + r.top + ' at ' + r.at); fails.push({ tag, A: label, btn: btns[i], B: r.b, top: r.top }); }
        }
      }
    }
  }
}

async function session(browser, S, p, vp, fails, info) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, serviceWorkers: 'block' }), page = await ctx.newPage();
  page.on('dialog', d => d.dismiss().catch(() => {}));
  await page.addInitScript(() => { try { window.AudioContext = undefined; window.webkitAudioContext = undefined; } catch (e) {} });
  await page.goto(S.base + '/play', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => typeof show === 'function' && typeof ACC !== 'undefined', null, { timeout: 120000 });
  await page.evaluate(t => { ACC.token = t; G.playerXP = 900000; }, p.token);
  if (await page.locator('#tutSkip').isVisible().catch(() => false)) await page.locator('#tutSkip').click();
  if (await page.locator('#splashPlay').isVisible().catch(() => false)) await page.locator('#splashPlay').click();
  await page.waitForFunction(() => document.getElementById('rotateGate')?.style.display === 'none', null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(t => { ACC.token = t; G.tutSkipped = true; try { window.ftutCheck = () => {}; } catch (e) {} document.querySelectorAll('#tutOffer').forEach(n => n.remove()); show('world'); }, p.token);
  await page.waitForFunction(() => _worldServerAccount === ACC.token && document.getElementById('wzoneInner'), null, { timeout: 30000 });
  await page.waitForFunction(() => worldMarchCache()?.state()?.loaded === true, null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(probeInit);
  const tag = vp.n;
  // the reported case first, by name: Marches -> Group Attack
  await page.evaluate(() => { __PS.reset(); openMarchInfo(); });
  await page.waitForFunction(() => [...document.querySelectorAll('.gmodal-ov button')].some(b => b.textContent.trim() === ewT('rally.tab')), null, { timeout: 15000 }).catch(() => {});
  const rep = await page.evaluate(() => { const b = [...document.querySelectorAll('.gmodal-ov button')].find(x => x.textContent.trim() === ewT('rally.tab')); if (!b) return null; __PS.snap(); b.click(); return true; });
  if (!rep) { console.log('  FAIL ' + tag + ' | Marches: no Group Attack button (rally state not loaded)'); fails.push({ tag, A: 'Marches', btn: 'Group Attack', B: '-', top: 'button missing' }); }
  else { await sleep(900); const r = await page.evaluate(() => __PS.check()); const g = r.find(x => /rallyLobby/.test(x.b));
    if (g && g.ok) console.log('  ok   ' + tag + ' | Marches -> Group Attack: the Group Attack panel is on top');
    else { console.log('  FAIL ' + tag + ' | Marches -> Group Attack: ' + (g ? 'UNDER ' + g.top : 'no Group Attack panel (' + JSON.stringify(r) + ')')); fails.push({ tag, A: 'Marches', btn: 'Group Attack', B: g ? g.b : '-', top: g ? g.top : 'not opened' }); } }
  await crawl(page, tag, fails, info);
  const errs = [];
  await ctx.close();
  return errs;
}

(async () => {
  assert.ok(chromium, 'playwright is installed');
  const S = await server(); const fails = [], info = [];
  let browser;
  try {
    await S.start(''); const adm = await S.req('POST', '/api/register', { name: 'psAdm', pass: 'password1' }); await S.stop(); await S.start(adm.body.profile.id);
    const A = (await S.req('POST', '/api/login', { name: 'psAdm', pass: 'password1' })).body.token;
    const pL = await player(S, A, 'psPhone', '10.73.1.1'), pD = await player(S, A, 'psDesk', '10.73.1.2');
    browser = await chromium.launch({ ignoreDefaultArgs: ['--mute-audio'], args: ['--disable-audio-output'], headless: true, executablePath: (process.platform === 'win32' && fs.existsSync(CHROME)) ? CHROME : undefined });
    await Promise.all([
      session(browser, S, pL, { w: 844, h: 390, n: 'phone-landscape' }, fails, info),
      session(browser, S, pD, { w: 1280, h: 720, n: 'desktop' }, fails, info),
    ]);
  } finally { try { await browser?.close(); } catch (e) {} await S.stop(); }
  console.log('\n==== PANEL STACK SUMMARY ====');
  // one line per panel pair (A without its tab, B by its element id/class): many buttons of one list (every glossary card) are one pair
  const bKey = b => b.replace(/\s*".*$/, '').replace(/\.open|\.active/g, '');
  const pairs = new Map(); for (const f of fails) { const k = f.A.replace(/ \[.*\]$/, '') + ' -> ' + bKey(f.B); const v = pairs.get(k) || { sizes: new Set(), btns: new Set(), top: f.top }; v.sizes.add(f.tag); v.btns.add(f.btn); pairs.set(k, v); }
  console.log('panel pairs where the new panel is not on top: ' + pairs.size + ' (' + fails.length + ' failing presses across sizes)');
  for (const [k, v] of pairs) console.log('  - ' + k + ' [' + [...v.sizes].join(', ') + '; ' + v.btns.size + ' button(s), e.g. "' + [...v.btns][0] + '"] UNDER ' + v.top);
  if (info.length) console.log('not opened (account / data): ' + info.length + '\n  ' + info.join('\n  '));
  console.log(fails.length ? 'FAIL: ' + fails.length : 'PASS');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
