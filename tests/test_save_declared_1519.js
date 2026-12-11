'use strict';
// v1519 SAVES THAT NAME NO SHARED PIECE (World Tree 24 h test on the CT 210 copy, 2,000 players, 10 Dec 2026, v1516 profile: the save
// step was 27% of the game thread; 12.7% was pieceLines comparing EVERY undeclared shared piece - ~1.6 MB stringified - on each save,
// because almost every save carried one change that named no pieces). Campaign start and every durable idem action (campaign resolve,
// town actions) now say "no shared piece" (server.js _NOP): their saves stringify the player and the receipt, not the shared world.
//  (a) a real server, 8 campaign fights on a world with ~1 MB of extra shared pieces: the main thread compares almost no piece bytes
//      per save, and save-stats lists the code sites whose saves still compare everything (store.piecesAllBy)
//  (b) DB_STORE_VERIFY=1: no shared piece changed without being declared or marked (0 undeclared)
//  (c) after a hard kill every fight's reward and receipt are on disk, and the extra pieces are unchanged
//  (d) DB_STORE_DECLARED=0 (the off switch): the same fights compare every piece again (the v1516 cost)
// Usage: node tests/test_save_declared_1519.js   (starts real servers: run on the cluster)
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const R = require('./helpers/split-rig.cjs');
const WS = require('../server/world-store.js');
const root = path.join(__dirname, '..');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const SQUAD = ['vael', 'sylthaine', 'vireo'];
const WON = JSON.stringify({ t: 60, won: true, stars: 3, wave: 2, u: SQUAD.map(k => [k, 'ally', 1, 500, 0, 100, 100]) });
const page = fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8');
const BUILD = (/const\s+BUILD_ID\s*=\s*'(\d+)'/.exec(page) || [])[1];

async function fights(S, p, n, tag) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const st = await S.req('POST', '/api/campaign/start', { mode: 'normal', node: 1, heroIds: SQUAD, requestId: tag + i + '-s' }, p.token, p.ip);
    if (st.status !== 200) { if (/stamina/i.test(JSON.stringify(st.body))) break; assert.fail('start ' + JSON.stringify(st.body).slice(0, 200)); }
    const body = { attemptId: st.body.attemptId, requestId: tag + i + '-r', inputLog: [[1, 'auto', -1, 1]], digest: WON, won: true, stars: 3, build: BUILD };
    const rs = await S.req('POST', '/api/campaign/resolve', body, p.token, p.ip);
    assert.equal(rs.status, 200, JSON.stringify(rs.body).slice(0, 200));
    out.push({ key: p.id + ':cresolve:' + body.requestId, ok: !!rs.body.ok });
  }
  return out;
}

async function run(tag, env) {
  env = Object.assign({ SIM_RESOLVE_WAIT_MS: '10000', DB_STORE_SWEEP_MS: '600000', DB_STORE_PIECES_ALL_SAMPLE: '1' }, env);
  const S = await R.server({ env });
  try {
    const B = await R.boot(S, tag, 2);
    await S.kill();
    const w = WS.readWorld(S.db);   // ~1 MB of shared pieces no fight touches (World Tree / guild sized)
    w.worldTreeControl = { nodes: Array.from({ length: 2600 }, (_, k) => ({ id: 'n' + k, owner: 'g' + (k % 100), hp: 1000, garrison: Array.from({ length: 5 }, (_, j) => ({ uid: 'u' + j, power: 1000 + j })) })) };
    w.byGid = w.byGid || {}; for (let i = 0; i < 11500; i++) w.byGid['gid-' + tag + i.toString(36) + '-qqqqqqqqqqqq'] = 'nobody' + i;
    const extra = JSON.stringify([w.worldTreeControl, w.byGid]);
    WS.writeWorld(S.db, w);
    await S.start(B.adminId, env); await R.sleep(1500);
    const p = B.players[0], st0 = (await B.stat()).store;
    const fs1 = await fights(S, p, 8, tag);
    await R.sleep(600);
    const st1 = (await B.stat()).store, saves = st1.partial - st0.partial, kb = (st1.pieceBytesLooked - st0.pieceBytesLooked) / 1024;
    await S.kill();
    const back = WS.readWorld(S.db);
    return { fights: fs1, saves, kbPerSave: saves ? kb / saves : 0, st1, back, extra, p };
  } finally { await S.kill(); }
}

(async () => {
  let failed = false;
  try {
    console.log('== v1519 on (default)');
    const on = await run('dc', {});
    ok(on.fights.length >= 4 && on.fights.every(f => f.ok), '(a) ' + on.fights.length + ' campaign fights won (start + resolve each)');
    ok(on.saves >= on.fights.length && on.kbPerSave < 64, '(a) ' + on.saves + ' saves compared ' + on.kbPerSave.toFixed(1) + ' KB of shared pieces each on the main thread (the world holds ~' + (on.extra.length >> 10) + ' KB more; slices ' + (on.st1.slices - 0) + ', still comparing all: ' + JSON.stringify(on.st1.piecesAllBy).slice(0, 300) + ')');
    ok(on.st1.declared === true && on.st1.piecesAllBy && typeof on.st1.piecesAllBy === 'object', '(a) save-stats says declared and lists the sites that still compare every piece (' + JSON.stringify(on.st1.piecesAllBy).slice(0, 160) + ')');
    console.log('== v1519 on, DB_STORE_VERIFY=1');
    const ver = await run('dv', { DB_STORE_VERIFY: '1' });
    ok(ver.fights.length >= 4 && ver.st1.undeclaredPieces === 0 && ver.st1.pieceMissed === 0, '(b) DB_STORE_VERIFY=1: ' + ver.fights.length + ' fights, no shared piece changed without being declared or marked (verify ' + ver.st1.undeclaredPieces + ' ' + (ver.st1.undeclaredPieceNames || []).join(',') + ', audit ' + ver.st1.pieceMissed + ')');
    const u = on.back.users[on.p.id];
    ok(on.fights.every(f => on.back.idem[f.key]) && u && JSON.stringify([on.back.worldTreeControl, on.back.byGid]) === on.extra,
      '(c) after a hard kill: every fight receipt is on disk with its player, the extra shared pieces are as they were');
    console.log('== DB_STORE_DECLARED=0 (off switch)');
    const off = await run('do', { DB_STORE_DECLARED: '0' });
    ok(off.st1.declared === false && off.kbPerSave > on.kbPerSave * 4 && off.kbPerSave > 500, '(d) off: the same fights compare every piece again - ' + off.kbPerSave.toFixed(0) + ' KB a save vs ' + on.kbPerSave.toFixed(1) + ' KB');
  } catch (e) { failed = true; console.error('FAIL ' + (e && e.stack || e)); }
  console.log('test_save_declared_1519.js: ' + pass + ' checks passed, ' + (failed ? 1 : 0) + ' failed');
  process.exit(failed ? 1 : 0);
})();
