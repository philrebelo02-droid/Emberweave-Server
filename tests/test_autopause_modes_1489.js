'use strict';
// v1489 lockdown line "Auto-pause - leaving the app pauses campaign, Vault, arena and similar fights" (audit player-controls.md section 12).
// Real fights in the shipped page, headless Chromium on this checkout's server (tests/helpers/screens-1450.js rig, temp DB, free port).
// For each mode the auto-pause handler names (campaign, dungeon, Vault, Arena, Training Province, Starless Well) the fight is started the
// way the page starts it, the app is "left" (document.visibilityState -> hidden + visibilitychange) and:
//   - the pause menu opens and battleTime stays frozen while hidden (the frame loop keeps running in headless, so this is the freeze itself)
//   - Restart Stage is shown only where startBattle() rebuilds the same fight (campaign, dungeon, Vault, Province, Well), never in Arena
//   - Resume lets the clock run again
//   - Restart Stage replays the same fight (same foes, same mode; the legacy dungeon opens with its own RAID banner both times)
//   - Quit lands where CONTINUE lands for that mode (Arena -> Arena screen, Vault/dungeon -> Vault screen, campaign -> map) and
//     quitting an Arena fight spends no attempt (the server keeps the fixed fight open, v1450)
// A mode whose real start is refused on this seed is reported as SKIPPED with the server's reason (never a silent pass).
const H = require('./helpers/screens-1450.js');
const C = H.checker('test_autopause_modes_1489.js');
const HEROES = { vael: 60, sylthaine: 60, vireo: 60, tick: 60, fritz: 60 };

async function startMode(pg, mode) {
  return pg.evaluate(async (mode) => {
    const until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { try { if (f()) return true; } catch (e) {} await new Promise(r => setTimeout(r, 100)); } return false; };
    try { if (state === 'battle') { ended = true; clearBattle(); } } catch (e) {}
    paused = false; document.getElementById('pauseModal').classList.remove('active');
    show('home'); await new Promise(r => setTimeout(r, 200));
    const team = ['vael', 'sylthaine', 'vireo', 'tick', 'fritz'];
    G.team = team.slice(); G.squads = G.squads || {}; for (const k of ['campaign', 'vault', 'arenaAtk', 'dungeon', 'province', 'well']) G.squads[k] = team.slice();
    let why = '';
    if (mode === 'campaign') { CUR = { mode: 'campaign', node: 1, portal: 'normal' }; teamCtx = 'campaign'; show('menu'); await _startBtnGo(_startCtx()); }
    else if (mode === 'dungeon') { startDungeon(); }
    else if (mode === 'vault') { CUR = { mode: 'vault' }; await vaultLaunch(); }
    else if (mode === 'arena') { const r = await api('/api/arena/opponents'); const o = r && r.opponents && r.opponents[0];
      if (!o) why = 'no arena opponent: ' + JSON.stringify(r).slice(0, 120); else { CUR = { mode: 'arena' }; teamCtx = 'arenaAtk'; show('menu'); startArena(o); } }
    else if (mode === 'province') { CUR = { mode: 'province', prov: { t: 'gold', stage: 1 } }; teamCtx = 'campaign'; show('menu'); await provLaunch(_startCtx()); }
    else if (mode === 'well') { const s = await api('/api/well/state'); let hit = null;
      for (let col = 0; col < 8 && !hit; col++) for (let row = 0; row < 8 && !hit; row++) {
        const r = await api('/api/well/start', 'POST', { col, row, heroIds: team, requestId: uid8() }); if (r && r.ok) hit = { col, row }; else why = (r && r.error) || why; }
      if (hit) { CUR = { mode: 'well', well: { col: hit.col, row: hit.row, map: 1 } }; teamCtx = 'campaign'; show('menu'); await wellLaunch(_startCtx()); } }
    const ok = await until(() => state === 'battle' && !ended && CUR.mode === mode && units.some(u => u.team === 'enemy'), 30000);
    const bn = document.getElementById('banner'); return { ok, why: ok ? '' : (why || (bn && bn.textContent) || 'state ' + state + ' mode ' + (CUR && CUR.mode)) };
  }, mode);
}
const hide = (pg, hidden) => pg.evaluate(h => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => h ? 'hidden' : 'visible' });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
const menu = pg => pg.evaluate(() => { const v = id => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none' && e.offsetParent !== null; };
  return { open: document.getElementById('pauseModal').classList.contains('active'), paused, t: battleTime, restart: v('restartBtn'), quit: v('exitBtn'), resume: v('resumeBtn') }; });
const clock = pg => pg.evaluate(() => battleTime);
const screen = pg => pg.evaluate(() => (document.querySelector('.screen.active') || {}).id || state);
const arenaUsed = async srv => { const r = await srv.api('/api/arena/opponents'); return r.body && r.body.arena ? (r.body.arena.used != null ? r.body.arena.used : r.body.arena.attemptsLeft) : null; };

(async () => {
  const db = H.seedDB(HEROES, u => { u.rank = 2; });
  { const fs = require('fs'), d = JSON.parse(fs.readFileSync(db.file, 'utf8')), me = d.users[H.UID], foe = JSON.parse(JSON.stringify(me));   // one Arena defender at rank 1
    Object.assign(foe, { id: 'autopause-foe', name: 'Pause Foe', rank: 1, team: ['vael', 'vireo', 'tick'], wall: ['vael', 'vireo', 'tick'], arenaDef: ['vael', 'vireo', 'tick'] });
    d.users[foe.id] = foe; d.byName['pause foe'] = foe.id; fs.writeFileSync(db.file, JSON.stringify(d)); }
  const srv = await H.server(db.file); let pg;
  try {
    pg = await H.game(srv.port, { w: 1280, h: 720 });
    const RESTART = { campaign: true, dungeon: true, vault: true, province: true, well: true, arena: false };
    const QUIT_TO = { campaign: 'campaign', dungeon: 'dungeon', vault: 'dungeon', arena: 'arena' };
    for (const mode of ['campaign', 'dungeon', 'vault', 'arena', 'province', 'well']) {
      const st = await startMode(pg, mode);
      if (!st.ok) { console.log('  SKIPPED ' + mode + ' - the fight did not start on this seed: ' + String(st.why).slice(0, 160)); continue; }
      await pg.waitForFunction(() => battleTime > 0.3 || ended, null, { timeout: 20000 }).catch(() => {});   // the wave-enter walk-on holds the clock at 0
      const t0 = await clock(pg); C.ok(t0 > 0, mode + ': the fight clock is running before the app is left', t0);
      await hide(pg, true); await H.wait(150); const m = await menu(pg); const t1 = m.t; await H.wait(1500); const t2 = await clock(pg);
      C.ok(m.open && m.paused, mode + ': leaving the app opens the pause menu', m);
      C.ok(t2 === t1, mode + ': battleTime is frozen while the app is away', { t1, t2 });
      C.ok(m.restart === RESTART[mode] && m.quit && m.resume, mode + ': pause menu shows Resume + Quit' + (RESTART[mode] ? ' + Restart Stage' : ' and NO Restart Stage'), m);
      await hide(pg, false); await H.wait(800);
      C.ok((await clock(pg)) === t2, mode + ': coming back alone does not resume (the menu waits for Resume)');
      await pg.evaluate(() => document.getElementById('resumeBtn').click()); await H.wait(1200);
      const t3 = await clock(pg), st2 = await pg.evaluate(() => ({ paused, ended, state }));
      C.ok(t3 > t2 || st2.ended, mode + ': Resume runs the clock again', { t2, t3, st2 });
      const foes = () => pg.evaluate(() => units.filter(u => u.team === 'enemy').map(u => u.key + '@' + u.level).sort().join(','));
      if (RESTART[mode] && await pg.evaluate(() => state === 'battle' && !ended)) {   // Restart Stage rebuilds the SAME fight (same foes, same mode)
        const f0 = await foes(); await hide(pg, true); await H.wait(150); await pg.evaluate(() => document.getElementById('restartBtn').click()); await hide(pg, false);
        await pg.waitForFunction(() => state === 'battle' && !ended && !paused && units.some(u => u.team === 'enemy'), null, { timeout: 20000 }).catch(() => {});
        const f1 = await foes(), md = await pg.evaluate(() => CUR.mode), bn = await pg.evaluate(() => (document.getElementById('banner') || {}).textContent || '');
        C.ok(f1 === f0 && md === mode && (mode === 'dungeon' || !/RAID/i.test(bn)), mode + ': Restart Stage replays the same fight (same foes, same mode' + (mode === 'dungeon' ? '; the legacy dungeon's own opening banner is the RAID line)' : ', no RAID banner)'), { f0: f0.slice(0, 80), f1: f1.slice(0, 80), md, bn: bn.slice(0, 60) }); }
      if (mode === 'arena') {
        const u0 = await arenaUsed(srv);
        await hide(pg, true); await H.wait(150); await pg.evaluate(() => document.getElementById('exitBtn').click()); await hide(pg, false); await H.wait(600);
        C.ok((await screen(pg)) === 'arena', 'arena: Quit from the auto-pause menu lands on the Arena screen', await screen(pg));
        const u1 = await arenaUsed(srv); C.ok(u0 === u1, 'arena: Quit spends no attempt (the fixed fight stays open)', { before: u0, after: u1 });
      } else if (QUIT_TO[mode]) {
        if (!(await pg.evaluate(() => state === 'battle' && !ended))) { console.log('  SKIPPED ' + mode + ' Quit - the fight ended before Quit could be tested'); continue; }
        await hide(pg, true); await H.wait(150); await pg.evaluate(() => document.getElementById('exitBtn').click()); await hide(pg, false); await H.wait(600);
        const s = await screen(pg); C.ok(s === QUIT_TO[mode], mode + ': Quit lands on the ' + QUIT_TO[mode] + ' screen (where CONTINUE goes)', s);
      }
    }
    C.ok(!pg._errs.length, 'no page errors', pg._errs.slice(0, 3));
  } catch (e) { C.ok(false, 'run: ' + (e && e.stack || e)); }
  finally { try { if (pg) await pg._ctx.close(); } catch (_) {} await H.closeBrowser(); await srv.stop(); C.done(); }
})();
