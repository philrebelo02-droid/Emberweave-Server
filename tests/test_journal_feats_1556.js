// v1556 ACHIEVEMENT JOURNAL REWORK (Phil 17 Dec 2026, approved 11:5x; spec 5 Crew/Claude/ACHIEVEMENT JOURNAL REWORK PROPOSAL 17DEC2026.md).
// 1. the table: 58 achievements, 7 Bronze / 21 Silver / 25 Gold / 5 Ember, 179 units, 4,690 diamonds, the stat totals; every achievement has
//    its name and "what to do" line in all 16 language packs; no text names another game;
// 2. every feat's condition (server/journal-feats.js, the functions the route hooks call): earned only under its condition, with the
//    boundary on each side - campaign, Vault, Arena, Trials, Emberdraft, Raid, Starless Well, World Map siege line chain (Phil's example,
//    run through the real siegeLineChain with a scripted battle host), and the route hooks call them only on the server's own result;
// 3. diamonds once: a second earn pays nothing, the receipt holds the amount, the ledger log line is written, the spike window is exempt;
// 4. the ship-day backfill credits what the server's data proves and pays once - a second boot pays nothing; raid / Skyfall shared credit;
// 5. stats in fights: with vs without the Journal, the server unit (snapshotHeroFromServer), the campaign spec (campaignHeroSpec) and the
//    page's own unit (makeUnit) each gain exactly the stats, and a mirror fight swings to the side with the Journal;
// 6. card power: the card unit leaves the stats out (noJournalStats / the page's _powerNoGlyph) and the card gains only the flat term,
//    5000 x units / 179 - nothing counted twice; page heroPower = server;
// 7. the Journal board counts achievements (ties to the higher tiers); a dev-unlocked Journal shows all 58, pays nothing and is off the board.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), Module = require('module');
const ROOT = path.join(__dirname, '..');
let PASS = 0, FAIL = 0;
const ck = (n, c, x) => { if (c) { PASS++; console.log('  ok   ' + n); } else { FAIL++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 600) : '')); } };
const dirs = []; process.on('exit', () => { for (const d of dirs) try { for (const f of fs.readdirSync(d)) fs.unlinkSync(path.join(d, f)); fs.rmdirSync(d); } catch (e) {} });
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/* ---- server.js in-process (no port, no timers, a throwaway world) ---- */
function loadServer() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-jf1556-')); dirs.push(tmp);
  process.env.DB_FILE = path.join(tmp, 'db.json'); process.env.PORT = '0'; process.env.DATABASE_URL = '';
  const http = require('http'), fakeHttp = Object.assign({}, http, { createServer: () => ({ listen() {}, on() {}, prependListener() {}, close() {}, address() { return { port: 0 }; } }) });
  const req = Module.createRequire(path.join(ROOT, 'server.js')), myReq = n => (n === 'http' ? fakeHttp : req(n)), noop = () => ({ unref() {}, ref() {} });
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const log = console.log, err = console.error; console.log = () => {}; console.error = () => {};
  try {
    const wrap = vm.runInThisContext('(function(exports,require,module,__filename,__dirname,setInterval,setTimeout){' + src +
      '\n;return {JF,achSweep,achExisting,achBackfillIds,migrateJournal1556,achView,achEarn,achFlats,bbRankEntry,bbJournalEarned,BB_JOURNAL_TOTAL,snapshotHeroFromServer,' +
      'campaignHeroSpec,heroCardPower,heroGatePower,ensureLedger,getDB:()=>DB,journalPowerFlat,JOURNAL_POWER_FULL,ledgerView,SIM,D_TROOP_CUM,D_HERO_CUM,warChampMarchers,siegeLineChain,' +
      'RESOURCE_WINDOW_EXEMPT,nyDayKey};})', { filename: 'server.js' });
    const m = { exports: {} }; return wrap(m.exports, myReq, m, path.join(ROOT, 'server.js'), ROOT, noop, noop);
  } finally { console.log = log; console.error = err; }
}
const S = loadServer(), JF = S.JF, DB = S.getDB();
let nU = 0;
function mkUser(keys, o) {
  o = o || {}; const u = { id: 'jf1556-' + (++nU), name: 'JF' + nU, guest: true, created: Date.now(), roster: {} }; DB.users[u.id] = u; S.ensureLedger(u);
  const led = u.led; led.px = S.D_TROOP_CUM[o.cmd || 60];
  for (const k of keys) { led.unlocked[k] = true; led.hero[k] = { xp: S.D_HERO_CUM[o.lv || 60], stars: o.stars || 5, pips: 0, ref: 0 }; }
  return u; }
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), html = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8');

/* ===================== 1. the table ===================== */
console.log('== 1. the table ==');
{ const t = JF.tierCounts({ devJournal: 1 }), s = JF.stats({ devJournal: 1 });
  ck('58 achievements: 7 Bronze, 21 Silver, 25 Gold, 5 Ember; 179 units; 4,690 diamonds', JF.TOTAL === 58 && t.B === 7 && t.S === 21 && t.G === 25 && t.E === 5 && JF.UNITS_TOTAL === 179 && JF.GEMS_TOTAL === 4690, [t, JF.UNITS_TOTAL, JF.GEMS_TOTAL]);
  ck('full Journal on every hero: +2,220 Health, +150 Armor, +204 MR, +276 AD, +222 AP', JSON.stringify(s) === JSON.stringify({ hp: 2220, armor: 150, mr: 204, atk: 276, apow: 222 }), s);
  ck('tier amounts: Bronze/Silver/Gold/Ember = 60/120/240/360 Health or 6/12/24/36, diamonds 20/50/100/200',
    JF.amount('first_ember') === 60 && JF.amount('star_missed') === 6 && JF.amount('long_way') === 120 && JF.amount('three_gate') === 12 && JF.amount('island_mastered') === 240 &&
    JF.amount('untouched') === 24 && JF.amount('last_page') === 360 && JF.amount('crown_sand') === 36 && JF.gemsOf('first_ember') === 20 && JF.gemsOf('long_way') === 50 && JF.gemsOf('untouched') === 100 && JF.gemsOf('last_page') === 200);
  ck('only the five base stats; 12 categories; ids unique', JF.LIST.every(r => JF.STATS.includes(r[3]) && JF.CATS.includes(r[1])) && new Set(JF.LIST.map(r => r[0])).size === 58);
  const codes = ['en', 'es', 'pt-BR', 'fr', 'de', 'it', 'nl', 'ru', 'tr', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'th', 'id', 'hi'], miss = [];
  for (const c of codes) { const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'lang', c + '.json'), 'utf8'));
    for (const [id] of JF.LIST) for (const k of ['ach.' + id, 'ach.' + id + '_how']) if (!L[k]) miss.push(c + ':' + k);
    for (const c2 of JF.CATS) if (!L['ach.cat_' + c2]) miss.push(c + ':ach.cat_' + c2); }
  ck('every achievement name, "what to do" line and category is in all 16 language packs', miss.length === 0, miss.slice(0, 8));
  const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'lang', 'en.json'), 'utf8')), txt = Object.entries(en).filter(([k]) => /^ach\./.test(k)).map(([, v]) => v).join(' | ');
  ck('the Journal text names no other game', !/(league|legends|dota|hearthstone|clash|runescape|warcraft|afk arena|raid shadow|genshin|diablo)/i.test(txt));
  ck('no reward is a mythic hero or fragment: every reward is diamonds + one base stat', !/frag|mythic|hero_?unlock/i.test(fs.readFileSync(path.join(ROOT, 'server', 'journal-feats.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')));
}

/* ===================== 2. every feat's condition ===================== */
console.log('== 2. feat conditions ==');
const dig = (t, rows) => JSON.stringify({ t, won: true, u: rows });
const ally = (keys, downN) => keys.map((k, i) => [k, 'ally', i < downN ? 0 : 1, i < downN ? 0 : 500, 0, 0, 0]);
const FIVE = ['konwu', 'grosk', 'orryn', 'meridian', 'vael'];
const clsOf = k => ({ a1: 'Mage', a2: 'Mage', a3: 'Mage', a4: 'Mage', a5: 'Mage', b1: 'Tank' })[k] || 'X' + k;
const elOf = k => ({ a1: 'Fire', a2: 'Fire', a3: 'Fire', a4: 'Fire', a5: 'Fire', n1: 'Neutral', n2: 'Neutral', n3: 'Neutral', n4: 'Neutral', n5: 'Neutral' })[k] || 'E' + k;
{ const C = o => JF.campaignFeats(Object.assign({ won: true, classOf: clsOf, elementOf: elOf }, o));
  const k3 = FIVE.slice(0, 3);
  ck('Three Against the Gate: Elite boss stage (node 20) with 3 heroes - yes; node 21, Normal, or 4 heroes - no',
    C({ mode: 'elite', node: 20, heroIds: k3, digest: dig(40, ally(k3, 0)) }).includes('three_gate') && !C({ mode: 'elite', node: 21, heroIds: k3, digest: dig(40, ally(k3, 0)) }).includes('three_gate') &&
    !C({ mode: 'normal', node: 20, heroIds: k3, digest: dig(40, ally(k3, 0)) }).includes('three_gate') && !C({ mode: 'elite', node: 20, heroIds: FIVE.slice(0, 4), digest: dig(40, ally(FIVE.slice(0, 4), 0)) }).includes('three_gate'));
  ck('The Long Way Back: 3 heroes down in the server replay - yes; 2 down - no',
    C({ mode: 'normal', node: 5, heroIds: FIVE, digest: dig(40, ally(FIVE, 3)) }).includes('long_way') && !C({ mode: 'normal', node: 5, heroIds: FIVE, digest: dig(40, ally(FIVE, 2)) }).includes('long_way'));
  ck('...a hero missing from the end summary counts as fallen (the Well\'s rule)', C({ mode: 'normal', node: 5, heroIds: FIVE, digest: dig(40, ally(FIVE.slice(3), 0)) }).includes('long_way'));
  ck('Untouched: Veteran with 5 standing - yes; one down or Elite - no',
    C({ mode: 'veteran', node: 3, heroIds: FIVE, digest: dig(40, ally(FIVE, 0)) }).includes('untouched') && !C({ mode: 'veteran', node: 3, heroIds: FIVE, digest: dig(40, ally(FIVE, 1)) }).includes('untouched') &&
    !C({ mode: 'elite', node: 3, heroIds: FIVE, digest: dig(40, ally(FIVE, 0)) }).includes('untouched'));
  ck('Lone Flame: Normal node 41+ with 1 hero - yes; node 40 - no', C({ mode: 'normal', node: 41, heroIds: ['orryn'], digest: dig(40, ally(['orryn'], 0)) }).includes('lone_flame') &&
    !C({ mode: 'normal', node: 40, heroIds: ['orryn'], digest: dig(40, ally(['orryn'], 0)) }).includes('lone_flame'));
  const fire = ['a1', 'a2', 'a3', 'a4', 'a5'], neu = ['n1', 'n2', 'n3', 'n4', 'n5'];
  ck('One Banner: Veteran with 5 of one element - yes; 5 Neutral or mixed - no', C({ mode: 'veteran', node: 3, heroIds: fire, digest: dig(40, ally(fire, 2)) }).includes('one_banner') &&
    !C({ mode: 'veteran', node: 3, heroIds: neu, digest: dig(40, ally(neu, 0)) }).includes('one_banner') && !C({ mode: 'veteran', node: 3, heroIds: ['a1', 'a2', 'a3', 'a4', 'b1'], digest: dig(40, ally(fire, 0)) }).includes('one_banner'));
  ck('One Calling: Elite boss with 5 of one class - yes; not a boss stage - no', C({ mode: 'elite', node: 30, heroIds: fire, digest: dig(40, ally(fire, 0)) }).includes('one_calling') &&
    !C({ mode: 'elite', node: 31, heroIds: fire, digest: dig(40, ally(fire, 0)) }).includes('one_calling'));
  ck('Swift Verdict: Veteran boss in 29.9 s of battle - yes; 30 s - no', C({ mode: 'veteran', node: 50, heroIds: FIVE, digest: dig(29.9, ally(FIVE, 0)) }).includes('swift_verdict') &&
    !C({ mode: 'veteran', node: 50, heroIds: FIVE, digest: dig(30, ally(FIVE, 0)) }).includes('swift_verdict'));
  ck('a campaign loss, or a replay that says lost, earns nothing', C({ won: false, mode: 'veteran', node: 50, heroIds: FIVE, digest: dig(10, ally(FIVE, 0)) }).length === 0 &&
    C({ mode: 'veteran', node: 50, heroIds: FIVE, digest: JSON.stringify({ t: 10, won: false, u: ally(FIVE, 0) }) }).length === 0);
}
{ const V = o => JF.vaultFeats(Object.assign({ won: true, fighters: FIVE, backups: [], classOf: clsOf, elementOf: elOf }, o));
  ck('First Boss Below / Small Company / No Reserves: a boss floor of 20 / 50 / 90+ with no backups',
    same(V({ floor: 20 }).filter(x => /below|company|reserves/.test(x)), ['first_boss_below']) && same(V({ floor: 50 }).filter(x => /below|company|reserves/.test(x)), ['first_boss_below', 'small_company']) &&
    same(V({ floor: 90 }).filter(x => /below|company|reserves/.test(x)), ['first_boss_below', 'small_company', 'no_reserves']));
  ck('...not on a floor that is not a boss floor, nor with a backup', V({ floor: 51 }).length === 0 && V({ floor: 50, backups: ['x'] }).length === 0);
  ck('Outmatched: floor 50+ under 90% of the recommended power - yes; at 90% - no', V({ floor: 51, squad: 8999, rec: 10000 }).includes('outmatched') && !V({ floor: 51, squad: 9000, rec: 10000 }).includes('outmatched') && !V({ floor: 49, squad: 1, rec: 10000 }).includes('outmatched'));
  ck('Against the Odds: floor 80+ under 85% - yes; 85% or floor 79 - no', V({ floor: 81, squad: 8499, rec: 10000 }).includes('against_odds') && !V({ floor: 81, squad: 8500, rec: 10000 }).includes('against_odds') && !V({ floor: 79, squad: 1, rec: 10000 }).includes('against_odds'));
  ck('Kindred Descent: floor 60+ with 5 fighters of one element (not Neutral); One Calling Below: floor 70+ with 5 of one class',
    V({ floor: 61, fighters: ['a1', 'a2', 'a3', 'a4', 'a5'] }).includes('kindred_descent') && !V({ floor: 59, fighters: ['a1', 'a2', 'a3', 'a4', 'a5'] }).includes('kindred_descent') &&
    !V({ floor: 61, fighters: ['n1', 'n2', 'n3', 'n4', 'n5'] }).includes('kindred_descent') && V({ floor: 71, fighters: ['a1', 'a2', 'a3', 'a4', 'a5'] }).includes('calling_below') && !V({ floor: 69, fighters: ['a1', 'a2', 'a3', 'a4', 'a5'] }).includes('calling_below'));
  ck('a floor that was not cleared earns nothing', JF.vaultFeats({ won: false, floor: 100, fighters: FIVE, backups: [] }).length === 0);
}
{ const A = o => JF.arenaFeats(Object.assign({ won: true, myKeys: FIVE, foeKeys: FIVE, myPow: 10000, foePow: 10000, digest: dig(20, ally(FIVE, 1)) }, o));
  ck('Sand in the Teeth on any Arena win; nothing on a loss', A({}).includes('sand_teeth') && JF.arenaFeats({ won: false, myKeys: FIVE, foeKeys: FIVE }).length === 0);
  ck('Flawless Bout: all 5 standing in the server\'s fight - yes; one down - no', A({ digest: dig(20, ally(FIVE, 0)) }).includes('flawless_bout') && !A({}).includes('flawless_bout'));
  ck('Underdog at 20% more power, Giant Killer at 50% (and not just under)', A({ foePow: 12000 }).includes('underdog') && !A({ foePow: 11999 }).includes('underdog') &&
    A({ foePow: 15000 }).includes('giant_killer') && !A({ foePow: 14999 }).includes('giant_killer'));
  ck('Three Against Five: 3 heroes vs a full 5 - yes; 3 vs 4 - no', A({ myKeys: FIVE.slice(0, 3), digest: dig(20, ally(FIVE.slice(0, 3), 0)) }).includes('three_v_five') && !A({ myKeys: FIVE.slice(0, 3), foeKeys: FIVE.slice(0, 4) }).includes('three_v_five'));
  ck('Crown of the Sand at rank 1 only', A({ rank: 1 }).includes('crown_sand') && !A({ rank: 2 }).includes('crown_sand'));
}
{ const T = o => JF.trialFeats(Object.assign({ won: true, type: 'gold' }, o));
  ck('Trial by Few: stage 6+ with 3 or fewer - yes; stage 5 or 4 heroes - no', T({ stage: 6, heroIds: FIVE.slice(0, 3), digest: dig(30, ally(FIVE.slice(0, 3), 1)) }).includes('trial_few') &&
    !T({ stage: 5, heroIds: FIVE.slice(0, 3), digest: dig(30, ally(FIVE.slice(0, 3), 0)) }).includes('trial_few') && !T({ stage: 6, heroIds: FIVE.slice(0, 4), digest: dig(30, ally(FIVE.slice(0, 4), 0)) }).includes('trial_few'));
  ck('Clean Trial: stage 9+ with no hero fallen - yes; one fallen - no', T({ stage: 9, heroIds: FIVE, digest: dig(30, ally(FIVE, 0)) }).includes('clean_trial') && !T({ stage: 9, heroIds: FIVE, digest: dig(30, ally(FIVE, 1)) }).includes('clean_trial'));
  ck('Trial by One: a Drill (rune) stage 6+ with one hero - yes; Gold Province - no', T({ type: 'rune', stage: 6, heroIds: ['orryn'], digest: dig(30, ally(['orryn'], 0)) }).includes('trial_one') &&
    !T({ type: 'gold', stage: 6, heroIds: ['orryn'], digest: dig(30, ally(['orryn'], 0)) }).includes('trial_one'));
}
{ const E = o => JF.emberdraftFeats(Object.assign({ place: 1, recorded: true, flagged: false, god: false, hp: 40, day: '2026-12-17' }, o));
  ck('Drafted Victor on a recorded 1st place; nothing for 2nd, an unrecorded claim, a flagged one or God Mode', E({}).includes('drafted_victor') && E({ place: 2 }).length === 0 &&
    E({ recorded: false }).length === 0 && E({ flagged: true }).length === 0 && E({ god: true }).length === 0);
  ck('Barely Scratched at 50+ health in the server\'s round record; 49 - no', E({ hp: 50 }).includes('barely_scratched') && !E({ hp: 49 }).includes('barely_scratched'));
  ck('Twice Crowned: 1st place on two game days in a row; a gap day - no', E({ prevDay: '2026-12-16' }).includes('twice_crowned') && !E({ prevDay: '2026-12-15' }).includes('twice_crowned') && JF.nextDay('2026-12-31') === '2027-01-01');
}
{ ck('Killing Blow on the fight that felled the boss; Heavy Hand at 25% of its full health in one fight',
    same(JF.raidFeats({ killed: true, dmg: 10, max: 1000 }), ['killing_blow']) && same(JF.raidFeats({ killed: false, dmg: 250, max: 1000 }), ['heavy_hand']) && JF.raidFeats({ killed: false, dmg: 249, max: 1000 }).length === 0);
  const fell = { lv: 20, contrib: { a: 500, b: 900, c: 0 }, top: 'b' };
  ck('a boss of Tier 20 that fell: Elite Hunt for each member who hit it, Lone Champion for the top one only, nothing for one who did not hit',
    same(JF.raidFellFeats(fell, 'a'), ['elite_hunt']) && same(JF.raidFellFeats(fell, 'b'), ['elite_hunt', 'lone_champion']) && JF.raidFellFeats(fell, 'c').length === 0 &&
    same(JF.raidFellFeats(Object.assign({}, fell, { lv: 19 }), 'b'), ['lone_champion']) && JF.raidTop(fell.contrib) === 'b');
}
{ const W = o => JF.wellFeats(Object.assign({ jv: 1, path: 'hard', fell: false, unproven: false, usedLoan: false, maxSquad: 3 }, o));
  ck('Starless Well: a Hard run with no fall, no loan, 3 heroes a fight earns all three', same(W({}), ['none_behind', 'no_borrowed', 'light_pack']));
  ck('...a fall, a fought loan or a 4-hero fight each take away only their own one', same(W({ fell: true }), ['no_borrowed', 'light_pack']) && same(W({ usedLoan: true }), ['none_behind', 'light_pack']) && same(W({ maxSquad: 4 }), ['none_behind', 'no_borrowed']));
  ck('...Normal path: only None Left Behind; a run begun before v1556 (no record) or with an unconfirmed win: nothing', same(W({ path: 'normal' }), ['none_behind']) && W({ jv: 0 }).length === 0 && W({ unproven: true }).length === 0);
}

/* World Map siege (Phil's example): the real siegeLineChain with a battle host that wins the first N fights */
{ const mkHost = winN => { let n = 0; return { buildVersion: 'jf', mineGarrison: () => [1, 2, 3, 4, 5].map(i => ({ key: 'g' + i, hp: 100, maxHp: 100 })),
    auto(alive, foe) { const won = n++ < winN; return { won, digest: JSON.stringify({ t: 20, won, u: alive.map(s => [s.key, 'ally', won ? 1 : 0, won ? s.hp : 0, 0, 0, 0]).concat(foe.map(s => [s.key, 'enemy', won ? 0 : 1, won ? 0 : s.hp, 0, 0, 0])) }) }; } }; };
  const chain = (lines, winN) => { const site = { id: 'jfsite' }, sieges = { sites: { jfsite: { type: 'guild', id: 'gX', garrison: lines } } };
    return S.siegeLineChain(sieges, site, Date.now(), Date.now(), FIVE.map(k => ({ key: k, hp: 1000, maxHp: 1000 })), 7, mkHost(winN), () => null); };
  const line = (i, dead) => ({ uid: 'owner' + i, marchId: 'm' + i, arriveAt: Date.now() - 1000 * (20 - i), snaps: [{ key: 'h' + i, hp: dead ? 0 : 50, maxHp: 50 }] });
  const fifteen = Array.from({ length: 15 }, (_, i) => line(i));
  const c15 = chain(fifteen, 99);
  ck('one siege march beats 15 player lines in a row: beat 15 -> Line Breaker, II and III', c15.won && c15.beat === 15 && same(JF.lineFeats(c15.beat), ['line_breaker', 'line_breaker2', 'line_breaker3']), [c15.won, c15.beat]);
  const c7 = chain(Array.from({ length: 9 }, (_, i) => line(i)), 7);
  ck('beats 7 then loses to the 8th: beat 7 (Line Breaker only), the site holds, the 8th line\'s owner stopped it', !c7.won && c7.beat === 7 && same(JF.lineFeats(7), ['line_breaker']) && c7.holder === c7.fought[7].uid && c7.fought.length === 8, [c7.beat, c7.holder]);
  const cDead = chain([line(1, true), line(2, true), line(3, true), line(4, true), line(5, true), line(6)], 99);
  ck('lines with no hero standing are cleared without a fight and do not count (only real fights count)', cDead.won && cDead.beat === 1, [cDead.beat, cDead.fights]);
  ck('4 lines in a row is not Line Breaker', JF.lineFeats(4).length === 0);
}
/* the route hooks call the conditions only on the server's own result */
{ const seg = (a, b) => { const i = src.indexOf(a); return i < 0 ? '' : src.slice(i, src.indexOf(b, i + 1)); };
  ck('campaign: feats only when the server replay matched (digestMatch), or when the late check passes (campCheckDone match)',
    /if\(digestMatch\) reward\.journal=achEarn\(me,JF\.campaignFeats\(/.test(src) && /if\(match\)\{ delete rc\.transcript;[^\n]*\n\s*if\(rc\.won&&Array\.isArray\(rc\.heroes\)\) achEarn\(u,JF\.campaignFeats/.test(src));
  ck('Trials: feats only on a matched replay', /if\(won\)\{ if\(digestMatch\) achEarn\(me,JF\.trialFeats\(/.test(src));
  ck('Arena: from the server\'s own fight (fight.digest) and the powers fixed at /api/arena/start', /JF\.arenaFeats\(\{won:true,digest:fight&&fight\.digest/.test(src) && /pend\.myPow,foePow:pend\.foePow/.test(src) && /myPow, foePow \};/.test(src));
  ck('Vault: squad / backups / talent-less power fixed at the start, against the authored recommendation', /JF\.vaultFeats\(\{won:true,floor:a\.floor,fighters:\(a\.heroIds\|\|\[\]\)\.slice\(0,5\),backups:\(a\.heroIds\|\|\[\]\)\.slice\(5\),squad:vaultReviewSquadPower\(a\.power\),rec:vaultRecommendedGatePower\(a\.floor\)/.test(src));
  ck('Emberdraft: a 1st place the server\'s round record supports, not flagged, not God Mode', /JF\.emberdraftFeats\(\{place:1,recorded,flagged:flags\.length>0,god:!!att\.god,hp:last\?last\.hp:null/.test(src));
  ck('Guild Raid / Skyfall / siege / rally / Embassy / castle / mine / Well / Spire hooks are wired',
    /JF\.raidFeats\(\{killed,dmg,max:_jMax\}\)/.test(src) && /achEarn\(me,citadelFell\?\['first_march','citadel_breaker'\]:\['first_march'\],'skyfall'\)/.test(src) &&
    /ids\.push\(\.\.\.JF\.lineFeats\(chain\.beat\)\)/.test(src) && /'rally_captain'/.test(src) && /achEarn\(me,\['embassy_stormer'\],'embassy'\)/.test(src) && /'stone_answer'/.test(src) &&
    /achEarn\(me,\['clean_haul'\],'mine'\)/.test(src) && /journalWellDone:info=>achEarn\(me,JF\.wellFeats\(info\),'well'\)/.test(src) && /JF\.best\(led,'spireBest',run\.stage\)/.test(src));
  const well = fs.readFileSync(path.join(ROOT, 'server', 'starless-well.js'), 'utf8');
  ck('Starless Well keeps the run\'s record from its first step (fell / unproven / loan / squad size) and reports it at the end', /jv: 1, fell: false, unproven: false, usedLoan: false, maxSquad: 0/.test(well) &&
    /if \(witnessed\.won && !match\) R\.unproven = true;/.test(well) && /ctx\.journalWellDone\(\{ path: R\.path, jv: R\.jv \| 0/.test(well));
  ck('Arena defence and castle streaks: +1 a beaten attack, 0 a lost one', /B\.c\.arenaWall=won\?0:\(B\.c\.arenaWall\|0\)\+1/.test(src) && /A\.c\.castleRun=won\?0:\(A\.c\.castleRun\|0\)\+1/.test(src) && /A\.c\.arenaRun=won\?\(A\.c\.arenaRun\|0\)\+1:0/.test(src));
}

/* ===================== 3. diamonds once ===================== */
console.log('== 3. diamonds once ==');
{ const u = mkUser(['orryn']), led = u.led, g0 = led.gems | 0;
  const got1 = S.achEarn(u, ['first_march', 'last_page'], 'test'), g1 = led.gems | 0;
  const got2 = S.achEarn(u, ['first_march', 'last_page'], 'test'), g2 = led.gems | 0;
  ck('an earn pays its tier\'s diamonds (Bronze 20 + Ember 200)', same(got1, ['first_march', 'last_page']) && g1 - g0 === 220, [g0, g1]);
  ck('earning the same ones again pays nothing (a replayed request, a retried resolve)', got2.length === 0 && g2 === g1, [got2, g2]);
  ck('the receipt is in the ledger: led.ach.paid[id] = {t, gems}, and a ledger log line journal:<id>', led.ach.paid.first_march.gems === 20 && led.ach.paid.last_page.gems === 200 &&
    (led.txs || []).filter(x => x.src === 'journal:first_march').length === 1);
  ck('Journal diamonds are exempt from the 60 s spike window (the day alarm still counts them)', S.RESOURCE_WINDOW_EXEMPT.gems && S.RESOURCE_WINDOW_EXEMPT.gems.has('journal'));
  const v = S.ledgerView(u);
  ck('the ledger view sends 58 rows, the stats total and the unit share (the page never adds anything up)', v.journal && v.journal.rows.length === 58 && v.journal.earned === 2 &&
    JSON.stringify(v.journal.stats) === JSON.stringify({ hp: 360, armor: 0, mr: 0, atk: 6, apow: 0 }) && v.journalUnits === 7 && v.journalUnitsTotal === 179 && v.journalEarned === 2 && v.journalTotal === 58, v.journal && v.journal.stats);
  const r = v.journal.rows.find(x => x.id === 'unbroken_run');
  ck('a counted row carries its progress and goal', r && r.goal === 10 && r.p === 0 && r.done === false && r.tier === 'G' && r.stat === 'atk' && r.amt === 24 && r.gems === 100);
}

/* ===================== 4. ship-day backfill ===================== */
console.log('== 4. backfill ==');
{ const u = mkUser(['orryn']), led = u.led, now = Date.now(), d = 86400000;
  led.camp.cleared = 12;                                       // First Ember
  led.prov = { gold: { stage: 12 }, rune: { stage: 12 } };     // Island Mastered
  led.txs = (led.txs || []).concat([
    { id: 'a1', t: now - 9 * d, src: 'arena:win', d: { gold: 100 } },                                  // Sand in the Teeth
    { id: 'e0', t: now - 5 * d + 1000, src: 'emberdraft:flag', d: { paid: 1 } }, { id: 'e1', t: now - 5 * d + 2000, src: 'emberdraft:place1', d: { stamina: 20 } },   // flagged: left out
    { id: 'e2', t: now - 3 * d, src: 'emberdraft:place1', d: { stamina: 20 } }, { id: 'e3', t: now - 2 * d, src: 'emberdraft:place1', d: { stamina: 20 } },        // Drafted Victor + Twice Crowned
    { id: 'r1', t: now - d, src: 'guild-raid', d: { guildCoins: 100, gold: 800, gems: 18, tier: 1 } } ]);                                                       // Killing Blow
  u.worldCityMarches = [{ id: 's1', kind: 'siege', resolved: true, receipt: { won: true, seized: true, defenders: 'garrison', fights: 6 } },                    // Seize a City + Line Breaker (6)
    { id: 'e1', kind: 'embattack', resolved: true, receipt: { won: true, fights: 3 } }];                                                                       // Embassy Stormer
  const bare = mkUser(['grosk']);
  const want = ['first_ember', 'island_mastered', 'sand_teeth', 'drafted_victor', 'twice_crowned', 'killing_blow', 'seize_city', 'line_breaker', 'embassy_stormer'];
  ck('the backfill reads what the server already keeps (milestones, ledger log, kept march receipts)', same(S.achBackfillIds(u), want), S.achBackfillIds(u));
  const flagOnly = mkUser(['vael']); flagOnly.led.txs = [{ id: 'f0', t: now - 1000, src: 'emberdraft:flag', d: { paid: 1 } }, { id: 'f1', t: now - 500, src: 'emberdraft:place1', d: { stamina: 20 } }];
  ck('...a 1st place a review flag filed just before it is not credited', !S.achBackfillIds(flagOnly).includes('drafted_victor'));
  const fresh = mkUser(['vael']); fresh.led.camp.cleared = 12;
  ck('a ledger made by this build is born seeded (nothing to backfill - the boot leaves it alone)', fresh.led.ach && fresh.led.ach.seededAt > 0 && JF.earnedCount(fresh.led) === 0);
  for (const x of [u, bare, flagOnly]) delete x.led.ach;   // these stand for accounts made before v1556 (no Journal on the ledger yet)
  const g0 = led.gems | 0, gb = bare.led.gems | 0, wantGems = want.reduce((s, id) => s + JF.gemsOf(id), 0);
  const r1 = S.migrateJournal1556();
  ck('boot backfill pays every credited achievement its diamonds (' + wantGems + ')', (led.gems | 0) - g0 === wantGems && led.ach.seededAt > 0 && r1.n >= 2, [(led.gems | 0) - g0, r1]);
  ck('...a ledger born seeded is skipped by the boot (camp 12 is not paid here; the next ledger read credits it)', JF.earnedCount(fresh.led) === 0);
  ck('...an account with nothing provable gets nothing (but is marked done)', (bare.led.gems | 0) === gb && JF.earnedCount(bare.led) === 0 && bare.led.ach.seededAt > 0);
  const g1 = led.gems | 0; const r2 = S.migrateJournal1556();
  ck('a second boot pays nothing', (led.gems | 0) === g1 && r2.n === 0, r2);
  delete led.ach.seededAt; S.migrateJournal1556();
  ck('...even with the done-mark lost, every receipt holds: still nothing paid twice', (led.gems | 0) === g1 && JF.earnedCount(led) === want.length);
  ck('the best line chain from the receipts is kept as progress (6 of 10 for Line Breaker II)', S.achView(u).rows.find(r => r.id === 'line_breaker2').p === 6);
}
{ const u = mkUser(['orryn']); u.led.ach = { v: 1, at: {}, paid: {}, c: {}, seededAt: Date.now() };
  u.led.spire = { first: { 5: 1 } }; const ids = S.achSweep(u, 'test');
  ck('the ledger sweep credits a milestone the player reached since (Spire Story stage 5)', same(ids, ['spire_climber']) && S.achSweep(u, 'test').length === 0);
  const B = (u.glyphs = { boards: { orryn: { ascensionIndex: 16 } } }); void B;
  ck('...and a fully ascended hero (Orange Flame)', same(S.achSweep(u, 'test'), ['orange_flame']));
}
{ const a = mkUser(['orryn']), b = mkUser(['orryn']), c = mkUser(['orryn']);
  for (const x of [a, b, c]) { x.led.ach = { v: 1, at: {}, paid: {}, c: {}, seededAt: Date.now() }; x.guildId = 'gJF'; }
  DB.guilds = DB.guilds || {}; DB.guilds.gJF = { id: 'gJF', name: 'JF', members: [a.id, b.id, c.id], raid: { level: 22, fells: [{ lv: 21, t: Date.now(), contrib: { [a.id]: 900, [b.id]: 100 }, top: a.id }] } };
  ck('a Tier 21 raid boss that fell: the top hitter gets Elite Hunt + Lone Champion, another hitter Elite Hunt, a member who did not hit nothing',
    same(S.achSweep(a), ['elite_hunt', 'lone_champion']) && same(S.achSweep(b), ['elite_hunt']) && S.achSweep(c).length === 0);
  DB.tournaments = DB.tournaments || {}; DB.tournaments.history = DB.tournaments.history || {}; DB.tournaments.history['2026-W50'] = { weekKey: '2026-W50', championGuildId: 'gJF', champMarchers: [b.id] };
  ck('a Skyfall season won: only the champion guild\'s members who marched get Champions of the Sky', same(S.achSweep(b), ['sky_champions']) && !S.achSweep(c).includes('sky_champions'));
  const t = { id: 't1', championGuildId: 'gW', entrants: [{ guildId: 'gW', lines: [{ memberId: 'p1' }, { memberId: 'p2' }, { memberId: 'p3' }] }],
    matches: { m1: { aGuildId: 'gW', bGuildId: 'gZ', assaults: { p1: 2, p2: 0, z9: 4 } }, m2: { aGuildId: 'gY', bGuildId: 'gZ', assaults: { p3: 1 } } } };
  ck('...the marchers are the champion\'s members with an assault in a match it played', JSON.stringify(S.warChampMarchers(t)) === JSON.stringify(['p1']));
}

/* ===================== 5. stats in fights ===================== */
console.log('== 5. stats in fights ==');
const host = require(path.join(ROOT, 'server', 'sim-host.js')).load(path.join(ROOT, 'emberweave-heroes.html'));
{ const u = mkUser(FIVE), KEYS = ['maxHp', 'atkP', 'atkM', 'armor', 'mr'];
  const without = Object.fromEntries(FIVE.map(k => [k, S.snapshotHeroFromServer(u, k)])), specW = FIVE.map(k => S.campaignHeroSpec(u, k));
  u.led.devJournal = Date.now();   // all 58: +2220 / +150 / +204 / +276 / +222
  const withJ = Object.fromEntries(FIVE.map(k => [k, S.snapshotHeroFromServer(u, k)])), specJ = FIVE.map(k => S.campaignHeroSpec(u, k));
  const o = without.orryn, w = withJ.orryn;
  ck('server unit (snapshotHeroFromServer): +2,220 Health, +276 attack, +222 ability power, +150 Armor, +204 MR - exactly', w.maxHp - o.maxHp === 2220 && w.atkP - o.atkP === 276 && w.atkM - o.atkM === 222 && w.armor - o.armor === 150 && w.mr - o.mr === 204,
    KEYS.map(k => w[k] - o[k]));
  const bad = []; FIVE.forEach((k, i) => { const a = specW[i], b = specJ[i], ap = S.SIM.hasAbilityLine(k, a.level) ? 222 : 0;
    if (b.fHp - a.fHp !== 2220 || b.fAtk - a.fAtk !== 276 || b.fApow - a.fApow !== ap || b.techArmor - a.techArmor !== 150 || b.techMr - a.techMr !== 204) bad.push([k, b.fHp - a.fHp, b.fAtk - a.fAtk, b.fApow - a.fApow]); });
  ck('campaign / Well / World Map spec (campaignHeroSpec): the same stats beside the star flats (AP only where the hero has an ability line)', bad.length === 0, bad);
  const snW = host.snapFromSpecs(specW), snJ = host.snapFromSpecs(specJ);
  ck('the spec path unit (snapFromSpecs) = the core unit: Health +2,220 on every hero', snJ.every((s, i) => Math.round(s.maxHp - snW[i].maxHp) === 2220), snJ.map((s, i) => s.maxHp - snW[i].maxHp));
  /* a mirror fight: the same five heroes, with vs without the Journal, five seeds each way round */
  let wins = 0, losses = 0; const strip = a => a.map(s => JSON.parse(JSON.stringify(s)));
  for (let seed = 1; seed <= 5; seed++) { const r = host.auto(strip(snJ), strip(snW), seed); if (r.won) wins++; const q = host.auto(strip(snW), strip(snJ), seed); if (!q.won) losses++; }
  ck('a mirror fight swings to the side with the full Journal (wins as attacker ' + wins + '/5, as defender ' + losses + '/5)', wins >= 4 && losses >= 4, [wins, losses]);
  /* the page's own unit (makeUnit, owned) gains the same: LED.st.journal.stats from the ledger view */
  const R = c => vm.runInContext(c, host.ctx);
  R('G.unlocked=G.unlocked||{}; G.unlocked.orryn=true; G.heroXP.orryn=HERO_CUM[60]; G.playerXP=TROOP_CUM[60]; G.starLevel=G.starLevel||{}; G.starLevel.orryn=5;');
  const P = () => JSON.parse(R('(function(){ const T0=globalThis.TalentFx; globalThis.TalentFx=Object.assign({},T0,{attach:null}); try{ const u=makeUnit("orryn","ally",300,300,undefined,{owned:true,preview:true});' +
    ' const bd=heroStatBreakdown("orryn"), j=x=>(((bd.stats||{})[x]||{}).parts||[]).filter(p=>p.src==="journal").reduce((s,p)=>s+p.raw,0);' +
    ' return JSON.stringify({hp:u.maxHp,atk:u.dmg,apow:u.apow,ar:u.armorRating,mr:u.mrRating,pw:heroPower("orryn"),bhp:j("hp"),bar:j("armor")}); } finally{ globalThis.TalentFx=T0; } })()'));
  const p0 = P(); R('LED.st=Object.assign({},LED.st||{},{journal:{stats:{hp:2220,armor:150,mr:204,atk:276,apow:222}}})'); const p1 = P();
  ck('page unit (makeUnit owned) gains exactly the same as the server unit', Math.round(p1.hp - p0.hp) === 2220 && Math.round((p1.atk - p0.atk) * 10) / 10 === 276 && p1.apow - p0.apow === 222 && p1.ar - p0.ar === 150 && p1.mr - p0.mr === 204, [p1.hp - p0.hp, p1.atk - p0.atk, p1.apow - p0.apow, p1.ar - p0.ar, p1.mr - p0.mr]);
  ck('the Stats tab lists the Journal as its own source (+2,220 Health, +150 Armor)', p1.bhp === 2220 && p1.bar === 150 && p0.bhp === 0, [p0.bhp, p1.bhp, p1.bar]);

  /* ===================== 6. card power ===================== */
  console.log('== 6. card power ==');
  ck('page card (heroPower) does not price the stats: the same with and without them (the card unit is built without, _powerNoGlyph)', p1.pw === p0.pw, [p0.pw, p1.pw]);
  R('LED.st=Object.assign({},LED.st||{},{journalUnits:89,journalUnitsTotal:179})'); const p2 = P();
  ck('...the page card gains only the flat term by units: 5000 x 89 / 179 = ' + Math.round(5000 * 89 / 179), Math.abs((p2.pw - p1.pw) - 5000 * 89 / 179) <= 1, p2.pw - p1.pw);
  const v = mkUser(['orryn']), c0 = S.heroCardPower(v, 'orryn'), gt0 = S.heroGatePower(v, 'orryn');
  S.achEarn(v, ['last_page', 'island_mastered', 'crown_sand'], 'test');   // Ember 6 + Gold 4 + Ember 6 = 16 units: +360 Health, +240 Health, +36 AP
  const c1 = S.heroCardPower(v, 'orryn');
  ck('server card gains only 5000 x 16 / 179 (the stats are not priced on top - no double count)', Math.abs((c1 - c0) - 5000 * 16 / 179) <= 1, [c0, c1, c1 - c0]);
  ck('...and the talent-less decision number (heroGatePower) ignores the Journal, as before', S.heroGatePower(v, 'orryn') === gt0);
  ck('full Journal = exactly +5,000 on the card (JOURNAL_POWER_FULL)', S.journalPowerFlat({ led: { devJournal: 1 } }) === 5000 && S.JOURNAL_POWER_FULL === 5000);
}

/* ===================== 7. the Journal board ===================== */
console.log('== 7. the Journal board ==');
{ const a = mkUser(['orryn']), b = mkUser(['orryn']), c = mkUser(['orryn']), dv = mkUser(['orryn']);
  for (const x of [a, b, c, dv]) x.led.ach = { v: 1, at: {}, paid: {}, c: {}, seededAt: Date.now() };
  S.achEarn(a, ['first_ember', 'last_page'], 't'); S.achEarn(b, ['first_ember', 'star_missed'], 't'); S.achEarn(c, ['first_ember'], 't');
  const ea = S.bbRankEntry('journal', a), eb = S.bbRankEntry('journal', b), ec = S.bbRankEntry('journal', c);
  ck('the board value is achievements earned, of 58', ea.value === 2 && eb.value === 2 && ec.value === 1 && ea.of === 58);
  ck('a tie goes to the higher tiers (an Ember beats a Bronze at 2 each)', ea.s > eb.s && eb.s > ec.s, [ea.s, eb.s, ec.s]);
  const g = dv.led.gems | 0; dv.led.devJournal = Date.now();
  ck('a dev-unlocked Journal shows all 58 and their stats, pays nothing and stays off the board', JF.earnedCount(dv.led) === 58 && (dv.led.gems | 0) === g && S.bbRankEntry('journal', dv) === null &&
    S.achView(dv).rows.every(r => r.done) && S.achView(dv).stats.hp === 2220);
}
/* the page: no count tracks left; the Journal frame keeps its size (one heading rule added, no size change) */
{ ck('the page has no old count tracks and renders the server rows', html.indexOf('const BB_TRACKS=') < 0 && /function bbOpenJournal\(\)\{[\s\S]{0,400}\(LED\.st\|\|\{\}\)\.journal/.test(html));
  const live = require('child_process').execFileSync('git', ['show', '6052c7f2b:emberweave-heroes.html'], { cwd: ROOT, maxBuffer: 64 << 20 }).toString('utf8');
  const css = h => (h.match(/^#bbJournal[^\n]*$/gm) || []).join('\n').replace(/\r/g, '');
  const added = css(html).split('\n').filter(l => !css(live).split('\n').includes(l));
  ck('the Journal panel\'s CSS is unchanged except one category-heading rule (Phil: no panel / box / frame size changes)', added.length === 1 && /^#bbJournal \.bb-cat\{grid-column:1\/-1;margin:4px 2px 0\}/.test(added[0]) && css(live).split('\n').every(l => css(html).split('\n').includes(l)), added);
}

console.log('test_journal_feats_1556.js: ' + PASS + ' passed, ' + FAIL + ' failed'); if (FAIL) process.exitCode = 1;
