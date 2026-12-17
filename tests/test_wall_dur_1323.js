// v1323 (Phil 9 Nov 2026): "If you see city wall (change to defense), cauldron, make a third tab called city wall. The city wall will have durability,
// when the durability hits zero percent the castle is destroyed and randomly teleported to another location in the region. The city wall will
// regenerate about 4% city wall health per hour, on this same tab there will be an option to repair wall (200 diamonds per 25% wall heal) to speed
// it up, and a buy attacks option". The server's wall functions run here in a sandbox; the routes and tab are checked in the source.
// CONTROL: live v1322 (git show 4eccf066) has none of it.
const fs = require('fs'), path = require('path'), cp = require('child_process'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let P = 0, F = 0;
const ck = (n, c, x) => { if (c) { P++; console.log('  ok   ' + n); } else { F++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), html = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8');
const oldSrv = cp.execSync('git show 4eccf066:server.js', { cwd: ROOT, maxBuffer: 64 << 20 }).toString();
const grab = name => { const i = srv.indexOf(name); const j = srv.indexOf('\nfunction ', i + 10), k = srv.indexOf('\nconst PATRON_COSTS', i); return srv.slice(i, Math.min(...[j, k].filter(x => x > 0))); };
const src = srv.slice(srv.indexOf('const WALL_DUR='), srv.indexOf('const PATRON_COSTS='));
const moved = [];
const ctx = vm.createContext({guildInfirmarySettle(){},   /* v1513: wallRelocate settles the guild Infirmary first (test_infirmary_move_1513.js) */  Math, Number, Object, Set, Date,
  ensureAcad: u => ({ lv: { academy: u.acadLv | 0 } }), WORLD_LOCATION: { REGIONS: { r1: 1 }, footKeys: (x, y) => [x + ',' + y], openInRegion: (reg, blocked) => { moved.push([reg, blocked.size]); return { region: reg, x: 77, y: 88 }; } },
  worldBlockedKeys: () => new Set(['a', 'b']),
  /* v1509 War Shrine: wallHit / wallView read the castle owner's shrine (no ranks here = no change) */
  WAR_SHRINE: require(path.join(ROOT, 'server', 'war-shrine.js')), ensureLedger: u => (u.led = u.led || {}), shrineOf: u => ((u.led = u.led || {}).shrine = (u.led.shrine || { r: {}, dimUntil: 0, day: '' })), nyDayKey: t => new Date(t || Date.now()).toISOString().slice(0, 10) });
vm.runInContext(src + '\nthis.wallDur=wallDur; this.wallView=wallView; this.wallHit=wallHit; this.WALL_DUR=WALL_DUR; this.wallHitPct=wallHitPct; this.cityLevel=cityLevel;', ctx);
const H = 3600000, t0 = 1e12;
ck('the numbers are Phil\'s: full natural repair in 30 hours, paid repair +25 % for 200 diamonds', ctx.WALL_DUR.regenPerHour === 100 / 30 && ctx.WALL_DUR.repairPct === 25 && ctx.WALL_DUR.repairCost === 200);
const u = { worldLocation: { region: 'r1', x: 5, y: 6 } };
ck('a new wall stands at 100 %', ctx.wallDur(u, t0).pct === 100);
u.wallDur = { pct: 50, t: t0 }; ck('it regenerates 100/30 % an hour (50 % -> 60 % after 3 h)', Math.abs(ctx.wallDur(u, t0 + 3 * H).pct - 60) < 1e-9);
u.wallDur = { pct: 98, t: t0 }; ck('and never past 100 %', ctx.wallDur(u, t0 + 10 * H).pct === 100);
u.wallDur = { pct: 50, t: t0 }; const v = ctx.wallView(u, t0); ck('the view says when it is full (50 % -> 15 h)', v.fullInMs === 15 * H && v.pct === 50);
ck('a won attack takes Phil damage by line size ("Attacks do 10%"): 5 heroes 10 %, 4 8 %, 3 6 %, 2 4 %, 1 2 %', [5, 4, 3, 2, 1].map(n => ctx.wallHitPct(n)).join() === '10,8,6,4,2');
u.wallDur = { pct: 45, t: t0 }; const r1 = ctx.wallHit(u, 5, t0); ck('a 5-hero line takes 10 % (45 -> 35) and the castle stays', r1 === null && u.wallDur.pct === 35 && u.worldLocation.x === 5);
u.wallDur = { pct: 45, t: t0 }; ctx.wallHit(u, 3, t0); ck('a 3-hero line takes 6 % (45 -> 39)', u.wallDur.pct === 39);
ck('Academy 44 vs a level-40 attacker: 4 levels ahead x 3 % = 12 % off (10 % -> 8.8 %) (v1560 Phil 17 Dec: "Both ways, 5% a level" / "Make is 3%"; was 5 %)', Math.abs(ctx.wallHitPct(5, 44, 40) - 8.8) < 1e-9);
ck('3 % off per level ahead: 10 % -> 9.1 % at 3 ahead, 7 % at 10 ahead, and 18 / 30 / 90 ahead count as 10 (7 %) - v1560 Phil 17 Dec "Actually make it max 10 levels"; +3 % a level when the defender is BELOW, up to 10 levels (4 below 11.2 %, 5 below 11.5 %, 12 below 13 %)', Math.abs(ctx.wallHitPct(5, 13, 10) - 9.1) < 1e-9 && Math.abs(ctx.wallHitPct(5, 20, 10) - 7) < 1e-9 && Math.abs(ctx.wallHitPct(5, 28, 10) - 7) < 1e-9 && Math.abs(ctx.wallHitPct(5, 40, 10) - 7) < 1e-9 && Math.abs(ctx.wallHitPct(5, 100, 10) - 7) < 1e-9 && Math.abs(ctx.wallHitPct(5, 5, 9) - 11.2) < 1e-9 && Math.abs(ctx.wallHitPct(5, 4, 9) - 11.5) < 1e-9 && Math.abs(ctx.wallHitPct(5, 0, 12) - 13) < 1e-9);
{ const d = { acadLv: 12, wallDur: { pct: 50, t: t0 }, worldLocation: { region: 'r1', x: 1, y: 1 } }; ctx.wallHit(d, 5, t0, 10); ck('a defender 2 Academy levels ahead loses 9.4 % to a 5-hero line (50 -> 40.6; 3 % a level, v1560)', Math.abs(d.wallDur.pct - 40.6) < 1e-9, d.wallDur.pct); }
u.lastSeen=t0; u.wallDur = { pct: 6, t: t0 }; const actual={}; const r2 = ctx.wallHit(u, 5, t0, 0, 0, '', null, actual);
ck('at 0 % the castle is destroyed and moved to a random open square of its OWN region, its old square refused', r2 && u.worldLocation.region === 'r1' && u.worldLocation.x === 77 && moved.length === 1 && moved[0][1] === 3, [r2, moved]);
ck('and the wall is rebuilt at 100 %, the fall recorded', u.wallDur.pct === 100 && u.wallFellAt === t0);
ck('an arena bot (no castle) is never hit', ctx.wallHit({ isNpc: true }, 5, t0) === null);
ck('plunder sees the actual 6-point drop even when relocation rebuilds to 100%', actual.drop===6 && u.wallDur.pct===100);
const skipped={}; ctx.wallHit({wallGraceUntil:t0+H},5,t0,0,0,'',null,skipped);
ck('an active zero-wall grace gives no damage to plunder',skipped.drop===0);
ck('a won city attack hits the defender\'s wall; the report carries wallPct / wallFell / newLoc', /if\(won&&!d\.isNpc\)\{ (?:hit\.mult=shrineBreach\(me,battleAt\); )?wallFell=wallHit\(d,ids\.length,battleAt[^\n]+march\.depart,hit\); \}/.test(srv) && /wallPct, wallFell:!!wallFell, newLoc:/.test(srv));
ck('POST /api/wall/repair: 200 diamonds, +25 %, refused at 100 % or without the diamonds, one requestId per repair', /p==='\/api\/wall\/repair'/.test(srv) && /if\(w\.pct>=100\) return \{ok:false,error:'Your wall is at full strength\.'\}/.test(srv) && /led\.gems-=c; w\.pct=Math\.min\(100,w\.pct\+WALL_DUR\.repairPct\)/.test(srv));
ck('the ledger carries the wall (wall:wallView)', /temple:templeClientState\(led\), wall:wallView\(u\),/.test(srv) && /function wallView\(u,now=Date\.now\(\)\)\{ const (rr=wallRegenRate\(u\), )?s=u&&u\.wallDur/.test(srv));
ck('the wall screen tabs: Defense · Cauldron · City Wall', /data-wall-tab="wall">(?:<span class="hutRimLabel">)?\$\{t\('wall\.tab_defense'\)\}(?:<\/span>)?<\/button>.*data-wall-tab="cauldron">.*data-wall-tab="dur">(?:<span class="hutRimLabel">)?\$\{t\('bld\.city_wall'\)\}/.test(html) && /"wall\.tab_defense":"Defense"/.test(html));
ck('the City Wall tab: durability and repair; no diamond attack buy on the tab (v1552 Hut locked master - Phil 14 Dec: "Attacks are not buyable with diamonds"; Phil 17 Dec approved City Wall picture has no such button)', /function renderWallDur\(body\)/.test(html) && /id="wdRepair"/.test(html) && !/id="wdBuyAtk"/.test(html));
ck('v1558 (Phil 14 Dec: "Attacks are not buyable with diamonds"): the page never calls /api/patron/buy-attacks, the Patron screen has no Attack buys row, and the server route refuses with a code', !/\/api\/patron\/buy-attacks/.test(html) && !/t\('patron\.attack_buys'\)/.test(html) && /if\(p==='\/api\/patron\/buy-attacks'\)\{ if\(!me\)return send\(res,401,\{error:'auth'\}\);\s*return send\(res,400,\{ok:false,error:'Attacks cannot be bought with diamonds\. Use an attack card\.',code:'no_diamond_attacks'\}\); \}/.test(srv));
ck('CONTROL: v1322 had no wall durability', !/WALL_DUR/.test(oldSrv));
console.log('test_wall_dur_1323.js: ' + P + ' passed, ' + F + ' failed');
process.exit(F ? 1 : 0);
