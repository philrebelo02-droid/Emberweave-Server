/* THE STARLESS WELL v2 - branching path inside the black hole (blueprint 22). Claude, 25 Sep 2026.
   Phil: "I want the well to be almost like [the reference]" / "You clear one map, then at the end there is portals/ hard and normal · hard and
   normal has 2 maps to push each" / "you choose 1 lane to choose the difficulty" / "energy levels is kept each fight, used for ultimates
   the same as other modes" / "tent heroes are loaned maxed for your level" / "resurrect is free for the first res, 50 diamonds per res
   after that" / "If you clear it once you can sweep after that for minimum rewards, or you can not sweep and possible get different
   rewards (10-15% more diamonds, gold, or exp pots)".

   A RUN (one per 72 h cycle): Map 1 Standard -> portal Normal | Hard (the pick is the difficulty) -> 2 maps on that path.
   A MAP: 7 columns x 3 rows of squares. Column 0 = where you stand; you step to a square in the NEXT column whose row is within 1 of yours;
   the rest of that column is gone. Column 6 = the boss (map 1: the Gatekeeper); when it falls the portals APPEAR (map 1: blue Normal + purple Hard; map 2: one). Every column keeps its middle square,
   so a path always exists. Generated from a server seed per player per cycle - fixed until the reset.
   SQUARES: fight | chest | tent (a LOANED hero, maxed for your level, joins the run) | spring (surviving heroes +50% HP) | boss.
   FIGHTS: real battles (Training Province flow: frozen snapshots + seed, transcript replayed on the server). Each is ONE wave of 5 enemy
   heroes (server/starless-well-heroes.json: k per mode per level band 61/65/72/75/79/86/93/100 x ramp per fight). Each hero's HP and energy CARRY: read
   from the server's own replay after every fight; the next fight starts from them. Dead heroes stay dead until resurrected.
   BUFFS: after each fight won, pick 1 of 3; run-only. RESURRECT: first free, then 50 diamonds. REWARDS: each fight's shown prize; the run's
   end pays 2% (Normal) / 4% (Hard) of the XP the current level needs. SWEEP: once a path has been cleared, a later cycle can be swept for
   the minimum (end XP only); a played run on a cleared path rolls +10-15% on one prize kind (diamonds, gold or XP potions). */
'use strict';
const WELL_EPOCH = Date.UTC(2026, 8, 25, 6, 0, 0), CYCLE_MS = 72 * 3600 * 1000;
const COLS = 7, ROWS = 3, RES_COST = 50;
const OPEN = { normal: 61, hard: 75 }, PCT = { normal: 0.02, hard: 0.04 };
const SESSION_MS = 24 * 3600 * 1000, MIN_BATTLE_MS = +(process.env.WELL_MIN_BATTLE_MS || 8000);
let TABLE = null; try { TABLE = require('./starless-well-heroes.json'); } catch (e) { console.error('starless-well-heroes.json missing - The Starless Well is OFF (' + e.message + ')'); }
let HERO_BASE = {}; try { HERO_BASE = require('./sim.js').HERO_BASE; } catch (e) {}

/* ---- buffs: 1 of 3 after every win (class = the hero's role family) ---- */
/* v1228 (Phil 30 Oct 2026: "in starless well, there is warrior buffs but we dont have warriors, thats meant to be bruisers"): the classes are the
   game's own six roles - Bruisers had shared the Tank buffs and Assassins sat under 'Warrior'. 'Warrior:*' ids saved in a running Well
   read as the Bruiser buffs (BUFF alias below). */
const CLASS_OF = { Tank: 'Tank', Bruiser: 'Bruiser', Brute: 'Bruiser', Warrior: 'Bruiser', Assassin: 'Assassin', Marksman: 'Marksman', Mage: 'Mage', Support: 'Support' };
const BUFFS = [];
for (const c of ['Tank', 'Bruiser', 'Assassin', 'Marksman', 'Mage', 'Support']) {
  BUFFS.push({ id: c + ':hp', cls: c, hp: 0.06, label: c + ' heroes +6% HP' });
  BUFFS.push({ id: c + ':atk', cls: c, atk: 0.05, label: c + ' heroes +5% attack' });
  BUFFS.push({ id: c + ':def', cls: c, def: 0.08, label: c + ' heroes +8% armor and magic resist' });
}
BUFFS.push({ id: 'All:hp', cls: 'All', hp: 0.03, label: 'All heroes +3% HP' }, { id: 'All:atk', cls: 'All', atk: 0.025, label: 'All heroes +2.5% attack' },
  { id: 'All:def', cls: 'All', def: 0.04, label: 'All heroes +4% armor and magic resist' });
const BUFF = Object.fromEntries(BUFFS.map(b => [b.id, b]));
for (const k of ['hp', 'atk', 'def']) BUFF['Warrior:' + k] = BUFF['Bruiser:' + k];   // v1228: buffs picked before the rename keep working, as Bruiser buffs

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function cycleOf(t) { return Math.max(0, Math.floor(((t || Date.now()) - WELL_EPOCH) / CYCLE_MS)); }
function cycleEnds(c) { return WELL_EPOCH + (c + 1) * CYCLE_MS; }
function band(level) { const A = TABLE.anchors; let i = 0; for (let k = 0; k < A.length; k++) if (level >= A[k]) i = k; return i; }

/* Phil 25 Sep ~16:00: "Well fights should be 1 fight not waves" / "And it should be 5 heroes against 5 heroes".
   A Well fight = ONE wave of 5 enemy HEROES: a front-liner, a bruiser, a marksman/assassin, a mage
   and a support, picked by the map seed (fixed for the cycle, shown on the square). They fight at the band start level, quality
   tier 3, stats x d where d = k[mode][band] x ramp[mode][idx] (the table: server/starless-well-heroes.json, whole-run tuned). */
const FOE_CUT = 0.70;   // v1300: Well enemy heroes 30% weaker (health and damage)
const FOE_SLOTS = [['Tank'], ['Bruiser'], ['Marksman', 'Assassin'], ['Mage'], ['Support']];
function foesFor(r) { const out = [];
  for (const roles of FOE_SLOTS) { const pool = Object.keys(HERO_BASE).filter(k => roles.indexOf(HERO_BASE[k].role) >= 0 && out.indexOf(k) < 0).sort();
    if (pool.length) out.push(pool[Math.floor(r() * pool.length)]); }
  return out; }
function fightWaves(mode, idx, level, foes) {
  if (!TABLE || !TABLE.k[mode] || !Array.isArray(foes) || !foes.length) return null;
  const bi = band(level), L = TABLE.anchors[bi], i = Math.max(0, Math.min(TABLE.ramp[mode].length - 1, idx));
  /* v1300 (Phil 6 Nov: "starless well is siginificantly too hard, all heroes need like a 30% total stats cut"): every Well enemy hero's
     health and damage x0.70 (FOE_CUT), on top of the table - one step, stats only. */
  const d = TABLE.k[mode][bi] * TABLE.ramp[mode][i] * FOE_CUT, dd = Math.pow(TABLE.k[mode][bi] * TABLE.ramp[mode][i], 0.7) * FOE_CUT;
  return [foes.map(key => ({ key, lvl: L, hpMul: +d.toFixed(4), dmgMul: +dd.toFixed(4), isHero: true, rank: TABLE.rank }))];
}
/* which pool fight a square uses: map 1 = normal 0..4 (by column), Normal path maps 2/3 = normal 5..9 / 10..14 (boss = the last),
   Hard path maps 2/3 = hard 0..5 + boss 6 / 7..11 + boss 14 (a boss index is never reused by a column) */
function poolFor(map, path, col) {
  if (map === 1) return { mode: 'normal', idx: col >= 6 ? 4 : Math.min(3, col - 1) };   // col 6 = the Gatekeeper
  if (path === 'normal') return { mode: 'normal', idx: map === 2 ? (col >= 6 ? 9 : 4 + Math.min(4, col)) : (col >= 6 ? 14 : 9 + Math.min(4, col)) };   // map 2: 5-8 + boss 9; map 3: 10-13 + boss 14
  return { mode: 'hard', idx: map === 2 ? (col >= 6 ? 6 : Math.min(5, col - 1)) : (col >= 6 ? 14 : 6 + col) };   // Hard: 0-5 + boss 6; 7-11 + boss 14
}

/* ---- the map ---- */
function genMap(seed, map, path, heroKeys) {
  const r = rng(seed), grid = [];
  for (let c = 0; c < COLS; c++) {
    const col = [null, null, null];
    if (c === 0) { col[1] = { type: 'start' }; grid.push(col); continue; }
    if (c === COLS - 1) {
      col[1] = { type: 'boss' };   // Phil 25 Sep: portals are not squares - they APPEAR when the map's last square falls (POST /api/well/portal)
      grid.push(col); continue;
    }
    const rows = [1]; for (const x of [0, 2]) if (r() < 0.75) rows.push(x);   // the middle always exists -> always a path
    for (const row of rows) {
      const fightCol = (c % 2 === 1);                                             // columns 1, 3, 5: fights on every square
      const roll = r();
      col[row] = fightCol || roll < 0.40 ? { type: 'fight' }
        : roll < 0.62 ? { type: 'chest', big: r() < 0.25 }
        : roll < 0.82 ? tentSquare(seed, c, row, heroKeys[Math.floor(r() * heroKeys.length)], heroKeys)
        : { type: 'spring' };
    }
    grid.push(col);
  }
  for (let c = 1; c < COLS; c++) for (let row = 0; row < ROWS; row++) { const s = grid[c][row];
    if (s && (s.type === 'fight' || s.type === 'boss')) { const p = poolFor(map, path, c); s.mode = p.mode; s.idx = p.idx; s.foes = foesFor(r); } }
  return grid;
}

/* v1457 (Phil 26 Nov 2026, lockdown answer 3: "it should offer always a highly buffed hero, often to the next quality upgraded so yes it can
   give a 2nd of the hero you have, borrow tent should have 3 options"). A tent offers TENT_OPTIONS heroes; the player borrows one.
   - Every loan is the hero maxed for your level (as before: your level, 5 stars, skills at your level, your strongest hero's board and gear -
     or the hero's own, if yours is stronger) and then BUFFED for the run: +LOAN_BUFF.hp health, +LOAN_BUFF.atk attack damage and ability power.
   - An UPGRADED loan (each option LOAN_UP_CHANCE, at least one per tent) is also one glyph quality step above that board (the next quality:
     a Blue +2 board lends as Purple, which opens the hero's Purple skill) and gets LOAN_UP_BUFF instead.
   - A hero you own can be on offer: borrowing it fields the buffed copy for this run in place of yours (one copy per squad - the same hero
     cannot fight twice); your own hero is untouched and the loan is gone when the run ends, like every loan.
   The first option is the hero the map seed always picked (r() is drawn exactly as before, so the map layout never moves); the other two and
   the upgrade marks come from a second stream seeded by the square, so the tent is fixed for the cycle. */
const TENT_OPTIONS = 3, LOAN_UP_CHANCE = 0.6;
const LOAN_BUFF = { hp: 0.30, atk: 0.20 }, LOAN_UP_BUFF = { hp: 0.45, atk: 0.30 };
function tentSquare(seed, c, row, first, heroKeys) {
  const tr = rng((seed ^ Math.imul(c * 3 + row + 1, 0x9E3779B1)) >>> 0), heroes = first ? [first] : [];
  for (let guard = 0; heroes.length < Math.min(TENT_OPTIONS, heroKeys.length) && guard < 200; guard++) { const k = heroKeys[Math.floor(tr() * heroKeys.length)]; if (heroes.indexOf(k) < 0) heroes.push(k); }
  const up = heroes.map(() => tr() < LOAN_UP_CHANCE); if (heroes.length && !up.some(Boolean)) up[Math.floor(tr() * heroes.length)] = true;
  return { type: 'tent', hero: first, heroes, up }; }
function tentOptions(sq) { return Array.isArray(sq && sq.heroes) && sq.heroes.length ? sq.heroes : (sq && sq.hero ? [sq.hero] : []); }
function loanBuffOf(up) { return up ? LOAN_UP_BUFF : LOAN_BUFF; }
/* ---- state ---- */
function fresh(cyc) { return { cycle: cyc, level: 0, map: 1, path: null, pos: { col: 0, row: 1 }, heroes: {}, loans: [], loanUp: {}, buffs: [], offer: null,
  resUsed: 0, done: false, att: null, prizes: [], started: false, jv: 1, fell: false, unproven: false, usedLoan: false, maxSquad: 0 }; }   /* v1556 Journal: jv = a run that keeps the Journal's record from its first step (fell / unproven / usedLoan / maxSquad) */
function well(led) { const c = cycleOf(); const W = led.well2 = led.well2 || {};
  if (!W.run || W.run.cycle !== c) W.run = fresh(c);
  W.cleared = W.cleared || {}; return W; }
function mapOf(ctx, W) { const R = W.run;
  return genMap(ctx.srvSeed('well2map', ctx.me.id, R.cycle, R.map, R.path || '-'), R.map, R.path, ctx.loanPool()); }

/* prizes (what a fight shows before you fight it; paid on the win) */
function prizeFor(ctx, W, sq, col) { const R = W.run, lvl = R.level || ctx.playerLevel();
  const hard = sq.mode === 'hard', boss = sq.type === 'boss';
  const gold = Math.round((600 + lvl * 90) * (hard ? 1.5 : 1) * (boss ? 2 : 1));
  const gems = boss ? (hard ? 30 : 15) : (col === 5 ? 5 : 0);
  return { gold, gems, potions: boss ? 2 : 1 }; }   // v1110 (Phil 10 Oct: "every battle you win its meant to reward gold and exp pots"): columns 1-2 paid none
/* v1110: what a sweep pays = 80% of a STANDARD run on that path: every map's fights (columns 1, 3, 5) and its boss, at the path's
   mode (map 1 is always the Normal standard map), plus one small chest per map; no bonus roll. End XP is paid separately, in full. */
const SWEEP_SHARE = 0.80;   // Phil 10 Oct: "I think actually change it to 20% not 15%"
function sweepPrize(ctx, W, path) { const t = { gold: 0, gems: 0, potions: 0 }, lvl = ctx.playerLevel();
  const sub = Object.assign({}, W, { run: Object.assign({}, W.run, { level: lvl }) });
  for (let map = 1; map <= 3; map++) {
    for (const col of [1, 3, 5, COLS - 1]) { const boss = col === COLS - 1, p = poolFor(map, path, col);
      const pr = prizeFor(ctx, sub, { type: boss ? 'boss' : 'fight', mode: p.mode }, col); t.gold += pr.gold; t.gems += pr.gems; t.potions += pr.potions; }
    t.gold += 400 + lvl * 60; t.gems += 5; t.potions += 1; }
  return { gold: Math.round(t.gold * SWEEP_SHARE), gems: Math.round(t.gems * SWEEP_SHARE), potions: Math.round(t.potions * SWEEP_SHARE) }; }
function creditWellPrize(ctx, prize, reason) {
  const led = ctx.led;
  if (prize.gold) prize.gold = ctx.creditGold(ctx.me, led, prize.gold, reason);
  if (prize.gems) prize.gems = ctx.creditGems(ctx.me, led, prize.gems, reason);
  if (prize.potions) {
    led.xpPotions = led.xpPotions || {};
    const before = led.xpPotions.superior | 0;
    prize.potions = Math.min(prize.potions, Math.max(0, 999999 - before));
    led.xpPotions.superior = before + prize.potions;
  }
}
function payPrize(ctx, W, pr, tag) { const out = Object.assign({}, pr);
  const bonus = W.cleared[W.run.path || 'normal'] && W.run.path ? ['gems', 'gold', 'potions'][Math.floor(rng(ctx.srvSeed('well2bonus', ctx.me.id, tag))() * 3)] : null;
  if (bonus && out[bonus] > 0) { const pct = 0.10 + rng(ctx.srvSeed('well2pct', ctx.me.id, tag))() * 0.05; out[bonus] = Math.round(out[bonus] * (1 + pct) + (bonus === 'potions' ? 0.5 : 0)); out.bonus = bonus; }
  creditWellPrize(ctx, out, 'well:prize');
  ctx.ledTx(ctx.me, 'well2:prize:' + tag, { gold: out.gold, gems: out.gems || 0, xpPotions: out.potions || 0 });
  W.run.prizes.push(out); return out; }
function endXP(ctx, mode) { const L = ctx.playerLevel(); if (L >= 100) return 0; return Math.round(PCT[mode] * (ctx.D_TROOP_INC[L - 1] || 0)); }
function creditEndXP(ctx, mode) {
  const xp = endXP(ctx, mode);
  if (xp <= 0) return 0;
  const before = ctx.led.px || 0;
  ctx.ledAddPlayerXP(ctx.led, xp, ctx.me);
  return Math.max(0, (ctx.led.px || 0) - before);
}

/* ---- the squad: own heroes + loans, with carried HP/energy and the run's buffs ---- */
function bestOwnedSpec(ctx) { let best = null;   // the strongest board the account owns (the loan template)
  for (const k of Object.keys(ctx.led.unlocked || {})) { if (!ctx.led.unlocked[k]) continue; const s = ctx.campaignHeroSpec(ctx.me, k); if (s && (!best || (s.tt.hp + s.tt.atk * 6) > (best.tt.hp + best.tt.atk * 6))) best = s; }
  return best; }
function ownsKey(ctx, key) { return !!(ctx.led.unlocked && Object.prototype.hasOwnProperty.call(ctx.led.unlocked, key) && ctx.led.unlocked[key]); }
function loanSpec(ctx, key, up, bestIn) {   // "tent heroes are loaned maxed for your level": your level, 5 stars, the strongest board/gear totals, full skills
  const lvl = ctx.playerLevel(), best = bestIn || bestOwnedSpec(ctx);
  const own = ownsKey(ctx, key) ? ctx.campaignHeroSpec(ctx.me, key) : null;
  const base = ctx.SIM.HERO_BASE[key]; if (!base || !(best || own)) return null;
  const sc = s => (s.fHp || 0) + 6 * ((s.fAtk || 0) + (s.fApow || 0));
  const src = (own && (!best || sc(own) >= sc(best))) ? own : best;   /* v1457: a hero you own lends from its own copy when that one is the stronger - a loan is never below your own */
  const rank = Math.max(src.glyphRank | 0, own ? own.glyphRank | 0 : 0);
  const loan = Object.assign({}, src, { key, level: lvl, stars: 5, pips: 0, skillLv: [lvl, lvl, lvl, lvl], gearSkill: src === own ? own.gearSkill : null,
    glyphRank: Math.min(16, rank + (up ? 1 : 0)) });   /* v1457: an upgraded loan is one glyph quality step above */
  if (src !== own) delete loan.talents;   /* 14 Nov 2026 talents: `best` is ANOTHER hero's spec - its learned talents are that hero's ids and are not lent (tests/talents-line.test.js); v1457: your own hero's copy keeps its own */
  return loan; }
/* v1457: the loan's run buff on the fight snapshot (before the run's boons and carried HP) - the server builds it, the page plays the same snapshot */
function applyLoanBuff(R, snaps) {
  for (const s of snaps) { if (!s || R.loans.indexOf(s.key) < 0) continue; const b = loanBuffOf(!!(R.loanUp && R.loanUp[s.key]));
    s.maxHp = Math.round(s.maxHp * (1 + b.hp)); s.dmg = Math.round(s.dmg * (1 + b.atk)); if (s.apow) s.apow = Math.round(s.apow * (1 + b.atk));
    if (s.atk) s.atk = Math.round(s.atk * (1 + b.atk)); if (s.atkP) s.atkP = Math.round(s.atkP * (1 + b.atk)); if (s.atkM) s.atkM = Math.round(s.atkM * (1 + b.atk)); }
  return snaps; }
/* v1457: what a tent option / a loan shows - its glyph quality and its power (the stronger of your copy and your strongest hero, times the buff) */
function loanCard(ctx, key, up, memo) {
  if (!memo.best) memo.best = bestOwnedSpec(ctx) || {};
  const sp = loanSpec(ctx, key, up, memo.best.tt ? memo.best : null); if (!sp) return null;
  const pw = k => { if (!(k in memo.pw)) { let p = 0; try { p = typeof ctx.heroCardPower === 'function' ? (ctx.heroCardPower(ctx.me, k) | 0) : 0; } catch (e) { p = 0; } memo.pw[k] = p; } return memo.pw[k]; };
  const owned = ownsKey(ctx, key), b = loanBuffOf(up), mine = owned ? pw(key) : 0, top = memo.best.key ? pw(memo.best.key) : 0;
  return { key, up: !!up, quality: sp.glyphRank | 0, level: sp.level | 0, owned, ownPower: mine, power: Math.round(Math.max(mine, top) * (1 + (b.hp + b.atk) / 2)), hp: b.hp, atk: b.atk }; }
function applyRun(ctx, R, snaps) {
  for (const s of snaps) { const cls = CLASS_OF[(ctx.SIM.HERO_BASE[s.key] || {}).role] || 'Bruiser';
    let hp = 0, atk = 0, def = 0;
    for (const id of R.buffs) { const b = BUFF[id]; if (b && (b.cls === 'All' || b.cls === cls)) { hp += b.hp || 0; atk += b.atk || 0; def += b.def || 0; } }
    if (hp) s.maxHp = Math.round(s.maxHp * (1 + hp));
    if (atk) { s.dmg = Math.round(s.dmg * (1 + atk)); if (s.atk) s.atk = Math.round(s.atk * (1 + atk)); if (s.atkP) s.atkP = Math.round(s.atkP * (1 + atk)); if (s.atkM) s.atkM = Math.round(s.atkM * (1 + atk)); }
    if (def) { s.armorRating = Math.round((s.armorRating || 0) * (1 + def)); s.mrRating = Math.round((s.mrRating || 0) * (1 + def)); }
    const h = R.heroes[s.key]; if (h) { s.hp = Math.max(1, Math.round(s.maxHp * h.hpFrac)); s.energy = h.energy | 0; } }
  return snaps; }

/* ---- the view the client draws ---- */
function view(ctx, W) { const R = W.run, lvl = ctx.playerLevel(), dev = ctx.isDev(ctx.me), grid = mapOf(ctx, W), memo = { pw: {} };
  const g = grid.map((col, c) => col.map(s => s && Object.assign({}, s, (s.type === 'fight' || s.type === 'boss') ? { prize: prizeFor(ctx, W, s, c) }
    : (s.type === 'tent' && c > R.pos.col) ? { options: tentOptions(s).map((k, i) => loanCard(ctx, k, !!(s.up && s.up[i]), memo)).filter(Boolean) } : {})));   /* v1457: a tent still ahead shows its 3 loans */
  const loanInfo = {}; for (const k of R.loans) { const lc = loanCard(ctx, k, !!(R.loanUp && R.loanUp[k]), memo); if (lc) loanInfo[k] = lc; }
  return { ok: true, cycle: R.cycle, endsAt: cycleEnds(R.cycle), serverNow: Date.now(), playerLevel: lvl, open: dev || lvl >= OPEN.normal, hardOpen: dev || lvl >= OPEN.hard,
    opensAt: OPEN, map: R.map, path: R.path, pos: R.pos, grid: g, heroes: R.heroes, loans: R.loans, loanInfo, buffs: R.buffs.map(id => BUFF[id]).filter(Boolean),
    offer: R.offer ? R.offer.map(id => BUFF[id]) : null, portals: portalsOf(R), resUsed: R.resUsed, resCost: R.resUsed ? RES_COST : 0, done: R.done,
    canSweep: !R.started && !R.done && Object.keys(W.cleared).length > 0, cleared: W.cleared, endXP: { normal: endXP(ctx, 'normal'), hard: endXP(ctx, 'hard') },
    prizes: R.prizes }; }

function reach(R, col, row) { return col === R.pos.col + 1 && Math.abs(row - R.pos.row) <= 1; }
/* the portals open once the map's boss (col 6) has fallen: map 1 offers both paths, map 2 the one you took */
function portalsOf(R) { if (R.done || R.pos.col !== COLS - 1) return null; return R.map === 1 ? ['normal', 'hard'] : R.map === 2 ? [R.path] : null; }

async function handle(p, method, ctx) {
  if (p.indexOf('/api/well/') !== 0) return null;
  if (!TABLE) return { status: 503, body: { ok: false, error: 'The Starless Well is unavailable.' } };
  const wellBefore = JSON.stringify(ctx.led.well2 === undefined ? null : ctx.led.well2);   // 3 Oct audit (Well F11): a read saves only when it changed the run
  const W = well(ctx.led), R = W.run, lvl = ctx.playerLevel(), dev = ctx.isDev(ctx.me);
  const ok = () => ({ status: 200, body: view(ctx, W) }), no = (e, s) => ({ status: s || 400, body: { ok: false, error: e } });
  if (p === '/api/well/state' && method === 'GET') { if (JSON.stringify(ctx.led.well2 === undefined ? null : ctx.led.well2) !== wellBefore) ctx.writeDB(); return ok(); }
  if (method !== 'POST') return no('well', 404);
  if (!dev && lvl < OPEN.normal) return no('The Starless Well opens at account level ' + OPEN.normal + ' (you are ' + lvl + ').');
  const b = await ctx.body(); const reqId = String(b.requestId || '').slice(0, 48); if (!reqId) return no('requestId required');
  return ctx.idem(ctx.me.id + ':well2:' + p + ':' + reqId, () => {
    if (R.done && p !== '/api/well/state') return no('This run is complete - the Well resets in ' + Math.ceil((cycleEnds(R.cycle) - Date.now()) / 3600000) + ' h.');
    const grid = mapOf(ctx, W);
    if (!R.level) R.level = lvl;
    /* STEP to a non-fight square (fights go through start/resolve) */
    if (p === '/api/well/move') {
      if (R.offer) return no('Pick your buff first.');
      const col = b.col | 0, row = b.row | 0, sq = grid[col] && grid[col][row];
      if (!sq || !reach(R, col, row)) return no('You can only step to a square next to you in the next column.');
      if (sq.type === 'fight' || sq.type === 'boss') return no('That square is guarded - fight it.');
      /* v1457: a tent is 3 heroes to choose from - the pick is checked before anything moves (an old page that sends none borrows the first) */
      const tentPick = sq.type === 'tent' ? (b.hero != null ? String(b.hero) : tentOptions(sq)[0]) : null;
      if (sq.type === 'tent' && tentOptions(sq).indexOf(tentPick) < 0) return no('Unknown hero.');
      /* 3 Oct audit F2: a fight held open while stepping on the chest/tent/spring beside it paid BOTH squares of the column.
         Stepping away abandons the held fight (nothing was spent), so its result can never pay afterwards. */
      R.att = null;
      R.started = true; R.pos = { col, row };
      let got = null;
      // v1110 (Phil 10 Oct: "there should also be chests that offer some diamonds"): a small chest 5 diamonds (was 0), a big one 15 (was 10)
      if (sq.type === 'chest') { const pr = { gold: Math.round((400 + R.level * 60) * (sq.big ? 2 : 1)), gems: sq.big ? 15 : 5, potions: sq.big ? 2 : 1 }; got = payPrize(ctx, W, pr, R.cycle + ':' + R.map + ':' + col + ':' + row); }
      else if (sq.type === 'tent') { const up = !!(sq.up && sq.up[tentOptions(sq).indexOf(tentPick)]);
        /* v1457: a hero you own may be borrowed too (the buffed copy fights for this run); borrowing it again from a later tent can only upgrade it */
        if (R.loans.indexOf(tentPick) < 0) R.loans.push(tentPick);
        R.loanUp = R.loanUp || {}; if (up) R.loanUp[tentPick] = 1;
        got = { loan: tentPick, up: !!R.loanUp[tentPick], card: loanCard(ctx, tentPick, !!R.loanUp[tentPick], { pw: {} }) }; }
      else if (sq.type === 'spring') { for (const k of Object.keys(R.heroes)) { const h = R.heroes[k]; if (!h.dead) h.hpFrac = Math.min(1, h.hpFrac + 0.5); } got = { healed: 0.5 }; }
      ctx.ledTx(ctx.me, 'well2:move:' + sq.type, {}); ctx.writeDB();
      return { status: 200, body: Object.assign(view(ctx, W), { got }) };
    }
    if (p === '/api/well/portal') {
      const P = portalsOf(R), to = String(b.to || '');
      if (!P) return no('No portal is open - clear this map first.');
      if (R.offer) return no('Pick your buff first.');
      if (P.indexOf(to) < 0) return no('That portal is not open.');
      if (to === 'hard' && !dev && lvl < OPEN.hard) return no('The Hard path opens at account level ' + OPEN.hard + '.');
      if (R.map === 1) R.path = to;
      R.att = null;   /* 3 Oct audit F2: a held fight does not travel through a portal */
      R.map++; R.pos = { col: 0, row: 1 };
      ctx.ledTx(ctx.me, 'well2:portal:' + R.path + ':' + R.map, {}); ctx.writeDB();
      return { status: 200, body: Object.assign(view(ctx, W), { got: { path: R.path, map: R.map } }) };
    }
    if (p === '/api/well/buff') {
      if (!R.offer || R.offer.indexOf(String(b.id)) < 0) return no('That buff is not on offer.');
      R.buffs.push(String(b.id)); R.offer = null; ctx.writeDB(); return ok();
    }
    if (p === '/api/well/resurrect') {
      const k = String(b.hero || ''), h = Object.prototype.hasOwnProperty.call(R.heroes, k) ? R.heroes[k] : null; if (!h || !h.dead) return no('That hero is not fallen.');
      const cost = R.resUsed ? RES_COST : 0; if ((ctx.led.gems | 0) < cost) return no('Not enough diamonds (' + cost + ').');
      if (cost) ctx.led.gems -= cost; R.resUsed++; h.dead = false; h.hpFrac = 1; h.energy = 0;
      ctx.ledTx(ctx.me, 'well2:resurrect', { gems: -cost }); ctx.writeDB(); return ok();
    }
    if (p === '/api/well/sweep') {
      const path = String(b.path || '');   /* 3 Oct audit F3: 'constructor' read as cleared and ended the run */
      if (path !== 'normal' && path !== 'hard') return no('Unknown path.');
      if (!Object.prototype.hasOwnProperty.call(W.cleared, path) || !W.cleared[path]) return no('Clear the ' + path + ' path once before sweeping it.');
      if (R.started) return no('This run has already started - finish it instead.');
      if (path === 'hard' && !dev && lvl < OPEN.hard) return no('The Hard path opens at account level ' + OPEN.hard + '.');
      const xp = creditEndXP(ctx, path);
      // v1110 (Phil 10 Oct: "sweeping gives about 15% less raw rewards than doing it flat out, like diamonds gold and exp pots. Exp is the
      // same" / "Thats good for starless"): a sweep used to pay the end XP only. It now also pays 80% of a standard run's gold, diamonds
      // and XP potions (sweepPrize) - the same end XP; a played run keeps every prize plus its +10-15% roll.
      const sp = sweepPrize(ctx, W, path);
      creditWellPrize(ctx, sp, 'well:sweep');
      R.done = true; R.path = path; ctx.ledTx(ctx.me, 'well2:sweep:' + path, { px: xp, gold: sp.gold, gems: sp.gems, xpPotions: sp.potions }); ctx.writeDB();
      return { status: 200, body: Object.assign(view(ctx, W), { reward: { xp, gold: sp.gold, gems: sp.gems, potions: sp.potions, swept: true } }) };
    }
    if (p === '/api/well/start') {
      if (R.offer) return no('Pick your buff first.');
      const col = b.col | 0, row = b.row | 0, sq = grid[col] && grid[col][row];
      if (!sq || !reach(R, col, row) || (sq.type !== 'fight' && sq.type !== 'boss')) return no('Pick a guarded square next to you.');
      const ids = Array.isArray(b.heroIds) ? [...new Set(b.heroIds.map(String))].slice(0, 5) : [];
      if (!ids.length) return no('Pick your squad (no duplicates).');
      /* v1012 (re-audit): own-property checks (HERO_BASE / unlocked / heroes are plain objects - a prototype name read as truthy) and hero names, not keys */
      const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k), owns = k => own(ctx.led.unlocked, k) && !!ctx.led.unlocked[k], nm = k => (ctx.heroDisplayName ? ctx.heroDisplayName(k) : k);
      for (const k of ids) { if (!own(ctx.SIM.HERO_BASE, k) || !(owns(k) || R.loans.indexOf(k) >= 0)) return no('You do not have ' + nm(k) + ' in this run.');
        if (own(R.heroes, k) && R.heroes[k].dead) return no(nm(k) + ' has fallen - resurrect them first.'); }
      const _best = ids.some(k => R.loans.indexOf(k) >= 0) ? bestOwnedSpec(ctx) : null;
      const specs = ids.map(k => R.loans.indexOf(k) >= 0 ? loanSpec(ctx, k, !!(R.loanUp && R.loanUp[k]), _best) : ctx.campaignHeroSpec(ctx.me, k));   /* v1457: a borrowed hero fights as the loan, owned or not */
      if (specs.some(x => !x)) return no('Unknown hero.');
      const host = ctx.simHost(); let snaps = null;
      if (host) { try { snaps = applyRun(ctx, R, applyLoanBuff(R, host.snapFromSpecs(specs))); } catch (e) { console.error('sim-host snapFromSpecs failed (well2):', e.message); } }
      const waves = fightWaves(sq.mode, sq.idx, R.level, sq.foes), seed = (ctx.crypto.randomBytes(4).readUInt32BE(0)) >>> 0;
      R.att = { id: ctx.uid(), col, row, heroIds: ids, snaps, seed, waves, engine: (host && host.buildVersion) || null, startedAt: Date.now(), reqId };
      R.maxSquad = Math.max(R.maxSquad | 0, ids.length); if (ids.some(k => R.loans.indexOf(k) >= 0)) R.usedLoan = true;   /* v1556 Journal */
      R.started = true; ctx.writeDB();
      return { status: 200, body: { ok: true, attemptId: R.att.id, seed, snaps, waves, engine: R.att.engine, square: sq, prize: prizeFor(ctx, W, sq, col) } };
    }
    if (p === '/api/well/resolve') {
      const a = R.att; if (!a || a.id !== String(b.attemptId || '')) return no('No matching Well battle (the Well may have reset).');
      R.att = null;
      if (Date.now() - a.startedAt > SESSION_MS) { ctx.writeDB(); return no('That battle expired - nothing was spent.'); }
      const clientEnd = (typeof b.digest === 'string') ? b.digest : ''; let witnessed = null;
      try { const d = JSON.parse(clientEnd), cs = Number(b.stars);
        if (d && typeof d.won === 'boolean' && d.won === b.won && Number.isFinite(d.t) && Array.isArray(d.u) && d.u.length >= a.heroIds.length
          && ((d.won && Number.isInteger(cs) && cs >= 1 && cs <= 3) || (!d.won && cs === 0))) witnessed = { won: d.won, stars: cs };
      } catch (e) {}
      if (!witnessed) { ctx.writeDB(); return no('Battle result was incomplete - nothing was spent.'); }
      const inputLog = ctx.sanitizeInputLog(b.inputLog), host = ctx.simHost(); let rep = null;
      try { if (host && a.snaps && a.snaps.length) rep = host.campaign(a.snaps, a.waves, a.seed >>> 0, inputLog, 'well'); } catch (e) { console.error('sim-host replay failed (well2):', e.message); }
      const srv = rep ? String(rep.digest || '') : '', match = !!srv && ctx.sha256hex(clientEnd) === ctx.sha256hex(srv), led = ctx.led;
       /* A replay difference is an incident for review; the witnessed result remains the payout truth. */
      /* v1391: a fight played on another build (server.js fightOtherBuild) files nothing */
      const otherBuild = !match && !!rep && !!srv && typeof ctx.fightOtherBuild === 'function' && ctx.fightOtherBuild(a.engine, (typeof b.build === 'string') ? b.build : null);
      if (otherBuild && ctx.OTHER_BUILD_STATS) ctx.OTHER_BUILD_STATS.unfiled++;
      if (!match && !otherBuild) { led.battleIncidents = (led.battleIncidents || []).concat([{ t: Date.now(), stage: 'well-' + R.map + '-' + a.col, mode: 'well:' + (R.path || 'standard'),
           why: rep ? 'digest-mismatch' : 'replay-unavailable', source: 'submitted-log', playerTruth: true, engine: a.engine, seed: a.seed >>> 0, inputs: inputLog.length,
          server: srv ? ctx.sha256hex(srv) : null, client: ctx.sha256hex(clientEnd), serverWon: rep ? !!rep.won : null, witnessedWon: witnessed.won,
           witnessedStars: witnessed.stars, transcript: inputLog }]).slice(-20); console.warn('well replay incident - map ' + R.map + ' col ' + a.col);
         if (rep && srv) (ctx.feedbackDesyncSignal || ctx.feedbackCheatSignal)(ctx.me, 'well-replay:' + a.id,   // v1455 lockdown: a desync diagnostic, not a cheat
           'Well replay disagreement (desync diagnostic, not cheating) at map ' + R.map + ' column ' + a.col + ': serverWon ' + !!rep.won +
             ', serverStars ' + (rep.stars | 0) + ', witnessedWon ' + witnessed.won +
             ', witnessedStars ' + witnessed.stars + ', seed ' + (a.seed >>> 0) +
             ', serverDigest ' + ctx.sha256hex(srv) + ', clientDigest ' + ctx.sha256hex(clientEnd) + '.',
           'battle integrity'); }
      const battleMs=Date.now()-a.startedAt;
      if (witnessed.won && battleMs < MIN_BATTLE_MS) ctx.feedbackCheatSignal(ctx.me, 'well-fast:' + a.id,
        'Well fast win at map ' + R.map + ' column ' + a.col + ': ' + battleMs + ' ms against ' + MIN_BATTLE_MS + ' ms minimum.',
        'battle timing');
      led.battleReceipts = (led.battleReceipts || []).concat([{ t: Date.now(), stage: 'well-' + R.map + '-' + a.col, mode: 'well:' + (R.path || 'standard'), node: a.col,
        seed: a.seed >>> 0, engine: a.engine, source: 'submitted-log', heroes: a.heroIds.slice(), inputs: inputLog.length, won: witnessed.won, stars: witnessed.stars,
        digest: srv ? ctx.sha256hex(srv) : null, transcript: inputLog, clientDigest: ctx.sha256hex(clientEnd), match, otherBuild: otherBuild || undefined }]).slice(-40);
      /* HP and energy carry: from the server's replay when it saw the same result the player did, else from what the player watched */
      let endU = []; try { endU = JSON.parse(rep && !!rep.won === witnessed.won ? srv : clientEnd).u || []; } catch (e) {}
      const maxOf = Object.fromEntries((a.snaps || []).map(s => [s.key, s.maxHp || 1]));
      for (const k of a.heroIds) { const e = endU.find(x => x[0] === k && x[1] === 'ally');
        if (!e) { if (endU.length) R.heroes[k] = { hpFrac: 0, energy: 0, dead: true }; continue; }   /* v1097 (sweep 9 Oct #13): a hero who entered the fight and is missing from the final summary has fallen (the mine code already reads a missing hero as 0 HP) - skipping it left a death unrecorded */
        /* v1214 (ChatGPT numeric audit 22 Oct): the carry may come from the player's witnessed digest, so its numbers are normalised -
           a non-finite HP fraction (a non-number in the summary) is a scratch 1%, not NaN, and energy is held to the 0..100 bar */
        const hf = +e[3] / (maxOf[k] || 1);
        R.heroes[k] = { hpFrac: e[2] ? (Number.isFinite(hf) ? Math.max(0.01, Math.min(1, hf)) : 0.01) : 0, energy: Math.max(0, Math.min(100, e[4] | 0)), dead: !e[2] }; }
      if (a.heroIds.some(k => R.heroes[k] && R.heroes[k].dead)) R.fell = true;   /* v1556 Journal: a hero fell in this run (a loss counts too) */
      if (witnessed.won && !match) R.unproven = true;   /* v1556 Journal: a win the server's replay did not confirm - this run's feats are not counted */
      let reward = null, sq = grid[a.col] && grid[a.col][a.row];
      if (witnessed.won && sq && a.col !== R.pos.col + 1) { ctx.writeDB(); return no('That battle no longer matches your position - nothing was paid.'); }   /* 3 Oct audit F2, defence in depth */
      if (witnessed.won && sq) {
        R.pos = { col: a.col, row: a.row };
        reward = payPrize(ctx, W, prizeFor(ctx, W, sq, a.col), R.cycle + ':' + R.map + ':' + a.col + ':' + a.row);
        const r = rng(ctx.srvSeed('well2buff', ctx.me.id, R.cycle, R.map, a.col, a.row)), pool = BUFFS.map(x => x.id), pick = [];
        while (pick.length < 3) { const id = pool[Math.floor(r() * pool.length)]; if (pick.indexOf(id) < 0) pick.push(id); }
        R.offer = pick;
        if (sq.type === 'boss') { if (R.map === 3) { R.done = true; W.cleared[R.path] = (W.cleared[R.path] | 0) + 1; const xp = creditEndXP(ctx, R.path);
            reward.endXP = xp; ctx.ledTx(ctx.me, 'well2:complete:' + R.path, { px: xp }); R.offer = null;
            if (typeof ctx.journalWellDone === 'function') { try { reward.journal = ctx.journalWellDone({ path: R.path, jv: R.jv | 0, fell: !!R.fell, unproven: !!R.unproven, usedLoan: !!R.usedLoan, maxSquad: R.maxSquad | 0 }); } catch (e) {} } }   /* v1556 Journal */
        }
      }
      if (ctx.heroUsageNote) ctx.heroUsageNote(ctx.me, 'well', a.heroIds, witnessed.won);   // v1428: hero usage (inside the module's idem - a retry is not counted twice)
      ctx.ledTx(ctx.me, 'well2:' + (witnessed.won ? 'win' : 'loss'), { match });
      ctx.writeDB();
      return { status: 200, body: Object.assign(view(ctx, W), { won: witnessed.won, stars: witnessed.stars, reward, digestMatch: match, serverWon: rep ? !!rep.won : null }) };
    }
    return no('well', 404);
  });
}

module.exports = { handle, genMap, poolFor, sweepPrize, fightWaves, foesFor, rng, BUFFS, cycleOf, OPEN, PCT, RES_COST, loanSpec, applyLoanBuff, loanCard, tentOptions,
  TENT_OPTIONS, LOAN_BUFF, LOAN_UP_BUFF, LOAN_UP_CHANCE };
