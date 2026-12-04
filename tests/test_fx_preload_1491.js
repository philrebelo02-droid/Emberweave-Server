/* v1491 FX PRELOAD PROBE (step 1 of option 1: preload only the spell sheets someone in the fight can cast). Needs playwright, cluster only.
   Loads the real page and prints, for every hero and monster, the spell-sheet list the battle loader builds for a fight with that fighter
   alone (fxSheetKeys core + full), the list every fight gets whoever fights (a fighter-less key), each sheet's file, and the effect-code map
   (fxCodeSheets) - "FXDUMP <json>". No asserts beyond the page booting. */
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
const { spawn } = require('child_process');
const ROOT = process.env.EW_ROOT ? path.resolve(process.env.EW_ROOT) : path.join(__dirname, '..');
const { chromium } = require(require.resolve('playwright', { paths: [ROOT, __dirname] }));
const delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
let child, browser, fails = 0;
(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-fxp1491-'));
  try {
    const port = await freePort(), base = 'http://127.0.0.1:' + port;
    child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), DB_FILE: path.join(temp, 'db.json'), DATABASE_URL: '', DB_STORE: '', SIM_WORKERS: '0' }, stdio: 'ignore', windowsHide: true });
    for (let i = 0; i < 600; i++) { try { if ((await fetch(base + '/api/health')).ok) break; } catch (_) {} await delay(150); }
    try { browser = await chromium.launch({ args: ['--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); } catch (_) { browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] }); }
    const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' })).newPage();
    await page.goto(base + '/play', { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => typeof fxSheetKeys === 'function' && typeof FX2_DEF !== 'undefined' && typeof HERO_TYPES !== 'undefined', null, { timeout: 120000 });
    await delay(1500);
    const d = await page.evaluate(() => {
      const F = FX2_DEF, P = (typeof FX_PLATE_DEF !== 'undefined') ? FX_PLATE_DEF : {};
      const keys = Object.keys(HERO_TYPES).concat(Object.keys((typeof MONSTER_TYPES !== 'undefined') ? MONSTER_TYPES : {}));
      const per = {}; for (const k of keys) { try { per[k] = { core: fxSheetKeys([k], 1), full: fxSheetKeys([k]) }; } catch (e) { per[k] = { err: String(e) }; } }
      const none = fxSheetKeys(['__nobody__']);
      const files = {}; for (const n in F) files[n] = F[n] && F[n].u; for (const n in P) files[n] = P[n] && P[n].u;
      const CI = fxCodeSheets(); const ci = { type: CI.type, own: CI.own };
      return { heroes: Object.keys(HERO_TYPES), per, none, files, ci };
    });
    console.log('FXDUMP ' + JSON.stringify(d));
    console.log('  ok   dumped ' + Object.keys(d.per).length + ' fighters, ' + Object.keys(d.files).length + ' sheets');
  } catch (e) { fails++; console.log('  FAIL ' + (e && e.stack || e)); }
  finally { try { if (browser) await browser.close(); } catch (_) {} try { child.kill(); } catch (_) {} }
  process.exit(fails ? 1 : 0);
})();
