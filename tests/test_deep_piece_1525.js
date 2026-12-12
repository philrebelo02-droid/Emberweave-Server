'use strict';
/* v1525 DEEP PIECES (server/store-diff.js): a deep piece patch, applied to the piece as last written, gives exactly the piece now - for random
   changes at every depth (set, delete, array grow / shrink, a node turned leaf and back, undefined values), with the stamp and frozen
   shortcuts on, and the audit walk finds (and counts) a change made inside a node whose stamp did not move. Then the world store end to end:
   a journal world with the Skyfall spec reloads equal after many partial saves, its manifest says journal-v3, and an unchanged match
   writes nothing. Pure functions + a small temp world - runs in seconds. */
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const root = path.join(__dirname, '..'), D = require(path.join(root, 'server', 'store-diff.js'));
let P = 0; const ok = (c, m) => { assert.ok(c, m); P++; console.log('  ok   ' + m); };
const clone = x => JSON.parse(JSON.stringify(x));
const M = ['v', 'current', 'matches', '*'], S = M.concat(['sides', '*']), C = S.concat(['citadels', '*']);
const spec = { rec: [['v'], ['v', 'current'], ['v', 'current', 'matches'], M, M.concat(['sides']), S, S.concat(['citadels']), C, C.concat(['defenders']), C.concat(['defenders', '*']), M.concat(['fights']), M.concat(['eventLog']), M.concat(['receipts'])],
  stamp: (pa, v) => (pa.length === 4 && pa[2] === 'matches') ? String(v.version | 0) : null, frozen: new Set(['lineSnapshot']) };
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const snap = i => [1, 2, 3, 4, 5].map(k => ({ key: 'h' + k + '_' + i, maxHp: 1000 + i, atk: 50 + k, stats: { a: i, b: 'x'.repeat(40) } }));
function world() {
  const matches = {};
  for (let mi = 0; mi < 3; mi++) { const sides = {};
    for (const g of ['a' + mi, 'b' + mi]) sides[g] = { guildId: g, name: 'G' + g, citadels: [0, 1, 2, 3, 4].map(l => ({ lane: l, destroyed: false, defenders: Array.from({ length: 4 }, (_, j) => ({ memberId: g + 'm' + j, line: j, alive: true, kills: 0, hpState: [1, 2, 3, 4, 5].map(() => ({ hp: 1000, energy: 0 })), lineSnapshot: snap(mi * 100 + l * 10 + j) })) })) };
    matches['m' + mi] = { id: 'm' + mi, version: 1, state: 'live', sides, fights: [], eventLog: [{ t: 1, e: 'WAR_LOCKED' }], receipts: {} }; }
  return { current: { id: 't1', state: 'bracket', version: 3, matches, entrants: [{ guildId: 'a0', lines: [{ memberId: 'x', heroes: snap(9) }] }] }, history: { w1: { champion: 'a0' } } };
}
// 1. random changes, each followed by a diff + apply on the last written copy
{ const W = world(); let disk = clone(W); const s0 = D.deepSeed(W, spec); ok(s0.text === JSON.stringify(W), 'deepSeed text is exactly JSON.stringify of the piece');
  const sig = s0.sig; let patches = 0, bytes = 0;
  for (let step = 0; step < 400; step++) {
    const mid = 'm' + rnd(3), m = W.current.matches[mid], side = m.sides[Object.keys(m.sides)[rnd(2)]], cit = side.citadels[rnd(5)];
    switch (rnd(10)) {
      case 0: { const d = cit.defenders[rnd(cit.defenders.length) || 0]; if (d) { d.hpState = d.hpState.map(h => ({ hp: Math.max(0, h.hp - rnd(400)), energy: rnd(100) })); d.kills++; d.alive = d.kills < 3; } break; }
      case 1: m.fights.push({ n: m.fights.length + 1, t: step, won: !!rnd(2), lane: rnd(5), note: 'z'.repeat(rnd(200)) }); break;
      case 2: m.eventLog.push({ t: step, e: 'ASSAULT', lane: rnd(5) }); break;
      case 3: m.receipts['u' + step] = { ok: true, won: !!rnd(2) }; break;
      case 4: if (cit.defenders.length) { const d = cit.defenders.pop(); side.citadels[rnd(5)].defenders.push(d); } break;   // a placement move
      case 5: cit.destroyed = !cit.destroyed; break;
      case 6: if (m.fights.length > 3) m.fights = m.fights.slice(2); break;   // a new array (shift)
      case 7: if (Object.keys(m.receipts).length) delete m.receipts[Object.keys(m.receipts)[0]]; break;
      case 8: { const d = cit.defenders[0]; if (d) d.lineSnapshot = snap(5000 + step); break; }   // replaced, never changed in place
      case 9: if (rnd(4) === 0) { W.current.matches['n' + step] = clone(m); W.current.matches['n' + step].id = 'n' + step; } else { const ks = Object.keys(W.current.matches).filter(k => k[0] === 'n'); if (ks.length) delete W.current.matches[ks[0]]; } W.current.version++; break;
    }
    if (rnd(30) === 0) cit.note = rnd(2) ? undefined : { deep: [1, 2, { x: step }] };   // undefined / a leaf object appears
    m.version++;   // every change bumps the match version (the stamp)
    const r = D.deepDiff(W, sig, spec, { audit: rnd(7) === 0 });
    if (r.patch !== null) { const p = JSON.parse(r.patch); const u = D.apply({ v: disk }, p); disk = u.v; patches++; bytes += r.patch.length; }
    assert.equal(JSON.stringify(disk), JSON.stringify(W), 'step ' + step + ': applied patches give the piece');
    assert.equal(r.stats.missed, 0, 'no misses when every change bumps the stamp (step ' + step + ')');
  }
  ok(true, '400 random changes: every patch applied to the last written copy gives exactly the piece (' + patches + ' patches, ' + bytes + ' bytes; whole piece ' + JSON.stringify(W).length + ')');
  const quiet = D.deepDiff(W, sig, spec, {}); ok(quiet.patch === null && quiet.stats.walked <= 3, 'nothing changed: no patch, matches not walked (walked ' + quiet.stats.walked + ', skipped ' + quiet.stats.skipped + ')');
  // one march-like change: small patch
  const m0 = W.current.matches.m0, d0 = m0.sides.a0.citadels[1].defenders[0] || m0.sides.a0.citadels[2].defenders[0];
  d0.hpState = d0.hpState.map(h => ({ hp: h.hp - 1, energy: 3 })); m0.fights.push({ n: 999, won: true }); m0.receipts.k999 = { ok: true }; m0.version++;
  const one = D.deepDiff(W, sig, spec, {}); disk = D.apply({ v: disk }, JSON.parse(one.patch)).v;
  ok(one.patch.length < 600 && JSON.stringify(disk) === JSON.stringify(W), 'one march = one defender + one fight + one receipt: ' + one.patch.length + ' bytes (the piece is ' + JSON.stringify(W).length + ')');
  // a change the stamp hides: no patch without the audit, found and counted by it
  m0.sides.b0.name = 'renamed without a version bump';
  const hidden = D.deepDiff(W, sig, spec, {}); ok(hidden.patch === null, 'a change inside a match whose stamp did not move is skipped by a normal save');
  const au = D.deepDiff(W, sig, spec, { audit: true }); disk = D.apply({ v: disk }, JSON.parse(au.patch)).v;
  ok(au.stats.missed === 1 && JSON.stringify(disk) === JSON.stringify(W), 'the audit walk writes it and counts it as missed (' + au.stats.missed + ')');
  // a frozen snapshot changed IN PLACE: skipped by identity, caught by the audit
  const d1 = m0.sides.a0.citadels[0].defenders[0] || m0.sides.a0.citadels[3].defenders[0]; d1.lineSnapshot[0].atk = 12345; m0.version++;
  const fz = D.deepDiff(W, sig, spec, {}); ok(!fz.patch || !fz.patch.includes('12345'), 'a snapshot changed in place is not re-read by a normal save (identity shortcut)');
  if (fz.patch) disk = D.apply({ v: disk }, JSON.parse(fz.patch)).v;
  const fa = D.deepDiff(W, sig, spec, { audit: true }); disk = D.apply({ v: disk }, JSON.parse(fa.patch)).v;
  ok(fa.stats.missed >= 1 && JSON.stringify(disk) === JSON.stringify(W), 'the audit finds it (missed ' + fa.stats.missed + ') and the copy is exact again');
}
// 2. the world store end to end (journal layout, sync io)
{ const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-deep-')), file = path.join(tmp, 'db.json');
  const WS = require(path.join(root, 'server', 'world-store.js'));
  const mk = () => WS.create(file, { split: true, journal: true, deep: { tournaments: spec } });
  const users = {}; for (let i = 0; i < 20; i++) users['u' + i] = { id: 'u' + i, name: 'P' + i, gold: i };
  const db = { users, idem: {}, guilds: { g: { id: 'g' } }, tournaments: world(), seeded: true };
  let st = mk(); st.write(db, null);
  for (let i = 0; i < 60; i++) { const m = db.tournaments.current.matches['m' + (i % 3)]; m.fights.push({ n: i, won: !!(i % 2) }); m.version++;
    const d = m.sides[Object.keys(m.sides)[0]].citadels[i % 5].defenders[0]; if (d) { d.kills++; d.hpState = d.hpState.map(h => ({ hp: h.hp - 7, energy: 1 })); }
    db.users['u' + (i % 20)].gold++; st.write(db, ['u' + (i % 20)], null, i % 16 === 0 ? { slice: 0, of: 16 } : null); }
  const deep = st.stats.deep;
  ok(deep && deep.saves >= 60 && deep.missed === 0, 'the store saved the tournament as a deep piece (' + deep.saves + ' saves, ' + deep.audits + ' audits, missed ' + deep.missed + ', ' + deep.bytes + ' bytes in all, largest ' + deep.maxBytes + ')');
  ok(deep.maxBytes < 2000, 'each save wrote a small patch (largest ' + deep.maxBytes + ' bytes; the piece is ' + JSON.stringify(db.tournaments).length + ')');
  const man = JSON.parse(fs.readFileSync(file, 'utf8')); ok(man.layout === 'journal-v3', 'the manifest says journal-v3 once a deep patch is in the journal');
  const back = mk().load();
  const firstDiff = (a, b, p) => { if (JSON.stringify(a) === JSON.stringify(b)) return null; if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return p + ': ' + String(JSON.stringify(a)).slice(0, 160) + ' != ' + String(JSON.stringify(b)).slice(0, 160);
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = firstDiff(a[k], b[k], p + '.' + k); if (d) return d; } return p + ': key order'; };
  { const d = firstDiff(back.tournaments, db.tournaments, 'tournaments') || Object.keys(db.users).map(id => firstDiff(back.users[id], db.users[id], 'users.' + id)).find(Boolean); if (d) console.log('  DIFF ' + d + ' | journal files: ' + fs.readdirSync(file + '.d').join(',')); }
  ok(JSON.stringify(back.tournaments) === JSON.stringify(db.tournaments) && Object.keys(db.users).every(id => JSON.stringify(back.users[id]) === JSON.stringify(db.users[id])) && Object.keys(back.users).length === Object.keys(db.users).length, 'the world reloads exactly (tournaments byte for byte; every player - the store keeps players in shard order)');
  const off = WS.create(file, { split: true, journal: true }).load(); ok(JSON.stringify(off.tournaments) === JSON.stringify(db.tournaments), 'a store with deep pieces OFF (SKY_DEEP_SAVE=0) reads the same world');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
}
console.log('PASS test_deep_piece_1525 (' + P + ' checks)');
