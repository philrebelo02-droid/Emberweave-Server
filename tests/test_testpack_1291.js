// v1291 (Phil 6 Nov: "setup a $1 pack in the shop that isnt free name it TEST PACK (REAL PURCHASE DONT CLICK), make it legit and
// not free so I can buy it myself and see if it goes to my bank"): the 'testpack' offer is real money only. It is listed at $1.00
// with real:true, the free pre-beta claim and the dev/test grant both refuse it, and Google Play refuses it while no Play key is
// configured. Every other pack stays free. Control: AUD_SERVER=<the v1290 server.js copied into the repo root> must FAIL.
// v1461: the TEST PACK is a dev-only offer - a dev account (ADMIN_IDS) sees and tests it; a player is never shown it and cannot claim it.
// v1475 (Phil 30 Nov: "And remove the test pack"): the TEST PACK is removed for everyone; packs are paid (FREE_PACKS false). Control: AUD_SERVER=<the v1474 server.js> must FAIL.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), { spawn } = require('child_process');
const root = path.join(__dirname, '..'), srvFile = process.env.AUD_SERVER || 'server.js', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-testpack-'));
let port, base, child, token, admin = '', pass = 0, missed = [];
const ok = (c, m) => { if (process.env.AUD_SERVER && !c) { missed.push(m); return; } assert(c, m); pass++; };
const delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function start() { const env = { ...process.env, ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', PORT: String(port), DB_FILE: path.join(dir, 'db.json'), SHOP_TEST_PURCHASES: '1', ADMIN_IDS: admin };
  delete env.GOOGLE_PLAY_SA_KEY; delete env.SHOP_FREE_PACKS;
  child = spawn(process.execPath, [srvFile], { cwd: root, env, stdio: 'ignore', windowsHide: true });
  for(const _t0=Date.now();Date.now()-_t0<60000&&!(child&&child.exitCode!==null);) { try { if ((await fetch(base + '/health')).ok) return; } catch (_) {} await delay(100); }   /* 11 Nov: a 60 s deadline, not an iteration count */ throw Error('no start'); }
async function stop() { if (!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); }   /* 11 Nov: until it has exited (the port is free) */ child = null; }
async function call(route, data) { const r = await fetch(base + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'x-token': token }, body: data ? JSON.stringify(data) : undefined });
  let j = {}; try { j = await r.json(); } catch (_) {} return { status: r.status, data: j }; }
(async () => { try {
  port = await freePort(); base = 'http://127.0.0.1:' + port; await start();
  const dev = (await call('/api/register', { name: 'tpDev' + (Date.now() % 100000), pass: 'password1' })).data; admin = dev.profile.id;
  await stop(); await start();   // the dev account is in ADMIN_IDS from here on
  /* v1475 (Phil 30 Nov 2026: "And remove the test pack"; "make all my packs in game cost real money"): the TEST PACK is gone from the
     server and the client, for players and dev accounts alike, and no pack is free any more. */
  const g = await call('/api/guest', { deviceId: 'testpack-' + Date.now() }); token = g.data.token; await call('/api/ledger');
  const pOffers = (await call('/api/shop/offers')).data;
  ok(pOffers.ok && !(pOffers.offers || []).some(o => o.id === 'testpack' || o.real), 'a player is not shown the TEST PACK');
  const pFree = await call('/api/shop/purchase', { offerId: 'testpack', provider: 'prebeta', requestId: 'tpp1' });
  ok(pFree.status === 400 && /unknown offer/i.test(pFree.data.error || ''), 'a player claiming it is told the offer does not exist (' + JSON.stringify(pFree.data).slice(0, 90) + ')');
  token = (await call('/api/login', { name: dev.profile.name, pass: 'password1' })).data.token; await call('/api/ledger');
  const offers = (await call('/api/shop/offers')).data;
  ok(offers.ok && !(offers.offers || []).some(o => o.id === 'testpack' || o.real), 'v1475: a dev account is not shown the TEST PACK either (' + (offers.offers || []).map(o => o.id).join() + ')');
  ok(offers.freePacks === false && offers.playBillingReal === false, 'v1475: free packs are off; real billing reports off with no Play key');
  const gems0 = ((await call('/api/ledger')).data.ledger || {}).gems | 0;
  const free = await call('/api/shop/purchase', { offerId: 'testpack', provider: 'prebeta', requestId: 'tp1' });
  ok(free.status === 400 && /unknown offer/i.test(free.data.error || ''), 'v1475: a dev claiming it is told the offer does not exist (' + JSON.stringify(free.data).slice(0, 90) + ')');
  const test = await call('/api/shop/purchase', { offerId: 'testpack', provider: 'test', requestId: 'tp2' });
  ok(test.status === 400, 'the test/dev grant has no TEST PACK to give even with SHOP_TEST_PURCHASES=1 (' + test.status + ')');
  const play = await call('/api/shop/buy', { provider: 'play', sku: 'testpack', purchaseToken: 'fake-token-123', requestId: 'tp3' });
  ok(play.status === 400 && /unknown offer/i.test(play.data.error || ''), 'Google Play has no testpack product to credit (' + (play.data.error || '') + ')');
  const gems1 = ((await call('/api/ledger')).data.ledger || {}).gems | 0;
  ok(gems1 === gems0, 'no diamonds were granted by any refused route (' + gems0 + ' -> ' + gems1 + ')');
  const other = await call('/api/shop/purchase', { offerId: 'd500', provider: 'prebeta', requestId: 'tp4' });
  ok(other.status === 403 && /coming soon/i.test(other.data.error || ''), 'v1475: no pack is free any more (600 Diamonds free claim refused: ' + JSON.stringify(other.data).slice(0, 90) + ')');
  const src = fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8');
  ok(!/id:'testpack'/.test(src) && !/name:'TEST PACK/.test(src) && /if\(!freePacksOn\(\)&&playBilling\.available\(\)\)/.test(src),
     'the client shop lists no TEST PACK and paid packs buy through Google Play');
  if (process.env.AUD_SERVER) { console.log('CONTROL: ' + missed.length + ' check(s) failed as expected on the old server'); process.exit(missed.length ? 0 : 1); }
  console.log('test_testpack_1291.js: ' + pass + ' checks passed');
} catch (e) { console.error(e); process.exitCode = 1; } finally { await stop(); } })();
