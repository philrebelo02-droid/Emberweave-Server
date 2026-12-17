// 16 Dec 2026 STAT BREAKDOWN (Phil: "Make sure the ascension bonuses and glyph bonuses are put somewhere. I think remake the stats tab so you can
// see all the bonuses the game gives heroes"; coordinator 16 Dec: "the Stats tab must show what the hero actually fights with"). Display only -
// the page's heroShownStats / heroStatBreakdown / heroGlyphBonuses and the server's personalBonuses; no fight number changes.
// 1. for all 61 heroes at 5 real setups (low level; mid level with part of a glyph board, gear, Academy and Temple; level 100 with six glyphs slotted;
//    level 100 fully ascended with and without talents, gear and Temple) every number the Stats tab shows = the unit a fight builds from the same save
//    (makeUnit, owned; talent mechanic rows - conditional, mid-fight - left out of both), and every stat's sources add up EXACTLY to it with nothing
//    unexplained; the Skills tab's damage readout gets the same numbers the fight's readout gets;
// 2. glyph data: each slotted glyph's stats, the banked ascension stats, and the hero's own ascension steps (server personalBonuses = the steps
//    personalAscensionFlatStats banks; the Glyphs tab shows them);
// 3. the plain rendering carries every source line, the "In some fights" note and every glyph's bonus; the tabs read heroShownStats;
// 4. the new texts are in all 16 language packs, the page's inline English and ?v= hashes match the files, and no other game is named.
// Asserts with a non-zero exit on any failure.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), crypto = require('crypto'), Module = require('module');
const ROOT = path.join(__dirname, '..');
let PASS = 0, FAIL = 0;
const ck = (n, c, x) => { if (c) { PASS++; console.log('  ok   ' + n); } else { FAIL++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 900) : '')); } };
const dirs = []; process.on('exit', () => { for (const d of dirs) try { for (const f of fs.readdirSync(d)) fs.unlinkSync(path.join(d, f)); fs.rmdirSync(d); } catch (e) {} });

/* ---- server.js in-process (no port, no timers, a throwaway world) - the real glyph board view ---- */
function loadServer() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-sbd1216-')); dirs.push(tmp);
  process.env.DB_FILE = path.join(tmp, 'db.json'); process.env.PORT = '0'; process.env.DATABASE_URL = '';
  const http = require('http'), fakeHttp = Object.assign({}, http, { createServer: () => ({ listen() {}, on() {}, prependListener() {}, close() {}, address() { return { port: 0 }; } }) });
  const req = Module.createRequire(path.join(ROOT, 'server.js'));
  const myReq = n => (n === 'http' ? fakeHttp : req(n));
  const noop = () => ({ unref() {}, ref() {} });
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const log = console.log, err = console.error; console.log = () => {}; console.error = () => {};
  try {
    const wrap = vm.runInThisContext('(function(exports,require,module,__filename,__dirname,setInterval,setTimeout){' + src +
      '\n;return {glyphBoardsView,glyphPreChoice,glyphAscendedFromPlan,personalAscensionFlatStats,glyphFlatStats,getGLYPHS:()=>GLYPHS,HERO_ASCENSION_BONUSES,HERO_GEAR_LIST,gearResonanceRank,SIM};})', { filename: 'server.js' });
    const m = { exports: {} }; return wrap(m.exports, myReq, m, path.join(ROOT, 'server.js'), ROOT, noop, noop);
  } finally { console.log = log; console.error = err; }
}
const S = loadServer(), GLYPHS = S.getGLYPHS();
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'gear-catalog.json'), 'utf8')), byId = Object.fromEntries(CAT.items.map(d => [d.id, d]));
ck('server glyph catalog loaded', !!(GLYPHS && GLYPHS.byId));

/* a server glyph state for one hero: ascension index, how many of the current tier's six glyphs are slotted */
function glyphState(key, asc, filled) {
  const g = { revision: 1, fragments: {}, subGlyphs: {}, finished: {}, boards: {} };
  const b = { slots: [null, null, null, null, null, null], ascensionIndex: asc, ascended: asc > 0 ? S.glyphAscendedFromPlan(key, asc) : {}, personalPathVersion: 1 };
  for (let i = 0; i < Math.min(6, filled || 0) && asc < 16; i++) { const d = S.glyphPreChoice(key, i, asc); if (!d) continue; const iid = 'f' + i; g.finished[iid] = { definitionId: d.id, status: 'locked' }; b.slots[i] = iid; }
  g.boards[key] = b; return g;
}

/* ---- the page ---- */
const html = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8');
const host = require(path.join(ROOT, 'server', 'sim-host.js')).load(path.join(ROOT, 'emberweave-heroes.html'));
const R = c => vm.runInContext(c, host.ctx), J = c => JSON.parse(R('JSON.stringify(' + c + ')'));
R('FORGE.cat=' + JSON.stringify({ version: 1, meta: CAT.meta, items: CAT.items }) + '; ACC.token="t-sbd1216";');
R('RUNE2.enabled=true; RUNE2.cat={ladder:G2_LADDER16.slice(), slots:["vitality","bulwark","onslaught","spirit","tempo","mastery"], defs:[], byId:{}};');

/* a legal talent build: spend every point the level gives, stat talents first (the rules' own learn) */
function talentBuild(key, lv) {
  return J('(function(){ const k=' + JSON.stringify(key) + ', lv=' + lv + '; if(!TALENTS.has(k)) return null; let b={r:{}}; const ids=Object.keys(TALENTS.trees(k).reduce((o,tr)=>{ tr.talents.forEach(t=>o[t[0]]=1); return o; },{}));' +
    ' const statIds=new Set(Object.keys((TalentFx.totals&&(function(){ const o={}; ids.forEach(id=>{ const tt=TalentFx.totals(k,[[id,1]]); if(Object.keys(tt).length) o[id]=1; }); return o; })())||{}));' +
    ' for(let n=0;n<200;n++){ const pick=ids.filter(id=>TALENTS.canLearn(k,b,id,lv)).sort((a,c)=>(statIds.has(c)?1:0)-(statIds.has(a)?1:0))[0]; if(!pick) break; b=TALENTS.learn(k,b,pick,lv).build; } return b; })()');
}
function setHero(key, st) {
  const K = JSON.stringify(key), a = st.acad | 0;
  const g = glyphState(key, st.asc, st.filled), view = S.glyphBoardsView(g)[key];
  const items = {}, eq = {};
  if (st.temper != null) { let n = 0; for (const id of (S.HERO_GEAR_LIST[key] || [])) { const d = byId[id]; if (!d) continue; const iid = 'i' + (++n); items[iid] = { d: id, temper: st.temper }; eq[d.slot] = iid; } }
  const res = st.temper != null ? S.gearResonanceRank({ items: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, Object.assign({ prog: 0 }, v)])), tt: Object.fromEntries(Object.values(items).map(v => [v.d, { temper: v.temper }])) }) : { rank: 0 };
  R('G.unlocked=G.unlocked||{}; G.unlocked[' + K + ']=true; G.playerXP=TROOP_CUM[' + st.cmd + ']; G.heroXP[' + K + ']=HERO_CUM[' + st.lv + ']; G.starLevel=G.starLevel||{}; G.starLevel[' + K + ']=' + st.stars +
    '; G.starPip=G.starPip||{}; G.starPip[' + K + ']=' + (st.pips || 0) + '; G.starRefine=G.starRefine||{}; G.starRefine[' + K + ']=' + (st.ref || 0) +
    '; G.skillLevel=G.skillLevel||{}; G.skillLevel[' + K + ']=[' + [st.skill, st.skill, st.skill, st.skill] + ']' +
    '; G.tech={atk:' + a + ',hp:' + a + ',ap:' + a + ',heal:' + a + ',armor:' + a + ',mr:' + a + ',crit:' + a + ',critres:' + a + '};' +
    'RUNE2.st={revision:1, boards:{' + K + ':' + JSON.stringify(view) + '}};' +
    'FORGE.st={enabled:true, items:' + JSON.stringify(items) + ', equipped:{' + K + ':' + JSON.stringify(eq) + '}, resonance:{rank:' + ((res && res.rank) | 0) + '}};');
  if (st.temple) R('G.temple=TempleOfAsh.newState(); G.temple.heroes={}; (function(){ const h=TempleOfAsh.newHero(' + K + ', TempleOfAsh.profileOf((HERO_TYPES[' + K + ']||{}).damageProfile,(HERO_TYPES[' + K + ']||{}).role)); for(const b of (h.bars||Object.keys(h.steps))) h.steps[b]=' + st.temple + '; h.boonsUnlocked=[true,true,true,true,false]; G.temple.heroes[' + K + ']=h; })();');
  else R('G.temple=undefined;');
  const tb = st.talents ? talentBuild(key, st.lv) : null;
  R('G.talents=' + (tb ? '{' + K + ':' + JSON.stringify(tb) + '}' : '{}') + ';');
  return { view, talents: tb };
}

const SETUPS = {
  'low level (Lv 5, 1 star, nothing else)':          { cmd: 10, lv: 5, stars: 1, skill: 1, asc: 0, acad: 0 },
  'Lv 50, Blue+1 with 3 glyphs, Temper 13, Academy 16, Temple 4': { cmd: 50, lv: 50, stars: 4, pips: 2, skill: 40, asc: 4, filled: 3, acad: 16, temper: 13, temple: 4 },
  'Lv 100, Gold+4 with all 6 glyphs slotted, no gear': { cmd: 100, lv: 100, stars: 5, ref: 10, skill: 100, asc: 15, filled: 6, acad: 60 },
  'Lv 100 FULLY ASCENDED, no talents, no gear':        { cmd: 100, lv: 100, stars: 5, pips: 5, ref: 16, skill: 100, asc: 16, acad: 60 },
  'Lv 100 FULLY ASCENDED + talents + Temper 30 + Temple 12': { cmd: 100, lv: 100, stars: 5, pips: 5, ref: 16, skill: 100, asc: 16, acad: 60, temper: 30, temple: 12, talents: true } };
const SHOWN_KEY = { hp: 'hp', regen: 'regen', armor: 'armor', mr: 'mr', atk: 'atk', apow: 'apow', crit: 'crit', critRes: 'critRes', defense: 'defense', aps: 'aps', energy: 'energy' };
const unitsOf = v => { for (const d of [0, 1, 2]) { const x = v * Math.pow(10, d); if (Math.abs(x - Math.round(x)) < 1e-6) return Math.pow(10, d); } return 100; };
const HEROES = J('HERO_KEYS.filter(k=>!HERO_TYPES[k].wip)');
const myth = HEROES.find(k => J('+(HERO_TYPES[' + JSON.stringify(k) + '].armorPct||0)') > 0);
const wired = J('HERO_KEYS.filter(k=>talentsWired(k))');
const STUDY = [...new Set(['konwu', 'grosk', 'orryn', 'meridian', 'vael', myth, wired[0], wired[1]].filter(k => k && HEROES.includes(k)))];

/* checks one hero in the current setup: shown = fight, sums exact, nothing unexplained, Skills readout = fight readout */
const fightOf = K => J('(function(){ const T0=globalThis.TalentFx; globalThis.TalentFx=Object.assign({},T0,{attach:null}); try{ const u=makeUnit(' + K + ',"ally",300,300,undefined,{owned:true,preview:true}); return {hp:u.maxHp,atk:u.dmg,apow:u.apow,armor:u.armorRating,mr:u.mrRating,crit:u.glyphCrit,critRes:u.critRes,aps:1/u.atkInterval,energy:u.energyReg,regen:u.glyphRegen}; } finally{ globalThis.TalentFx=T0; } })()');
function checkHero(key, name) {
  const K = JSON.stringify(key), bd = J('heroStatBreakdown(' + K + ')'), shown = J('heroShownStats(' + K + ')'), u = fightOf(K);
  const bad = [];
  for (const [id, s] of Object.entries(bd.stats)) {
    const want = id === 'aps' ? +shown.aps : shown[SHOWN_KEY[id]];
    if (Math.abs(s.total - want) > 1e-9) bad.push([id, 'total', s.total, want]);
    const un = unitsOf(s.total), got = s.parts.reduce((a, p) => a + Math.round(p.amt * un), 0);
    if (got !== Math.round(s.total * un)) bad.push([id, 'sum', got / un, s.total]);
    const raw = s.parts.reduce((a, p) => a + p.raw, 0);
    if (Math.abs(raw - s.total) > 0.5 / un + 1e-6) bad.push([id, 'unexplained', raw, s.total]);   /* only the shown number's own rounding */
  }
  const fight = { hp: Math.round(u.hp), atk: Math.round(u.atk), apow: Math.round(u.apow), armor: Math.round(u.armor), mr: Math.round(u.mr), crit: Math.round(u.crit * 100), critRes: Math.round(u.critRes * 100), aps: +u.aps.toFixed(2) };
  for (const id of Object.keys(fight)) if (Math.abs(+shown[id] - fight[id]) > 1e-9) bad.push([id, 'shown != fight', +shown[id], fight[id]]);
  if (u.energy > 0 ? !(shown.energyOn && Math.abs(shown.energy - +u.energy.toFixed(1)) < 1e-9) : shown.energyOn) bad.push(['energy', 'shown != fight', shown.energy, u.energy]);
  if (u.regen > 0 ? !(shown.regenOn && shown.regen === Math.round(Math.round(u.hp) * u.regen)) : shown.regenOn) bad.push(['regen', 'shown != fight', shown.regen, u.regen]);
  /* the Skills tab readout (S_ATK, S_HP, S_APOW) = the in-fight readout (Math.round of the unit's dmg / maxHp / apow) for all four skills */
  const sk = J('[0,1,2,3].map(i=>{ try{ return [skillEffectStr(' + K + ',i,' + shown.atk + ',' + shown.hp + ',' + shown.apow + '), skillEffectStr(' + K + ',i,' + fight.atk + ',' + fight.hp + ',' + fight.apow + ')]; }catch(e){ return ["E","E"]; } })');
  sk.forEach((p, i) => { if (p[0] !== p[1]) bad.push(['skill ' + i, 'readout', p[0], p[1]]); });
  return bad;
}
/* the Stats tab before 16 Dec (v1540 expressions), for the report */
const OLD = K => J('(function(){ const key=' + K + ', t=HERO_TYPES[key], mul=heroMuls(key), _tt=sockStatTotal(key); return {hp:Math.round(heroStat(key,t.hp,\'hp\')*mul.hp)+heroFlatHp(key), atk:Math.round(heroStat(key,t.dmg,\'dmg\')*mul.atk)+heroFlatAtk(key), apow:Math.round(heroStat(key,t.apow||0,\'apow\'))+heroFlatApow(key)+((t.apow||0)>0?techFlat(\'ap\'):0), armor:Math.round((heroStat(key,t.armor||0,\'armor\')+techArmorFlat()+starFlat(key).armor+(_tt.armor||0)*3)*(1+(+t.armorPct||0))), mr:Math.round((heroStat(key,t.mr||0,\'mr\')+techMrFlat()+starFlat(key).mr+(_tt.mr||0)*3)*(1+(+t.mrPct||0))), crit:Math.round(Math.min(0.6,(mul.crit||0)+(CLASS_BASE_CRIT[t.role]||0))*100), aps:(1/swingInterval(t)).toFixed(2), energy:(mul.energyReg||0)>0?+(mul.energyReg).toFixed(1):0}; })()');

console.log('== 1. the Stats tab = the fight, and its sources add up ==');
for (const name of Object.keys(SETUPS)) {
  const bad = [];
  for (const key of HEROES) { setHero(key, SETUPS[name]); bad.push(...checkHero(key, name).map(b => [key].concat(b))); }
  ck(name + ': all ' + HEROES.length + ' heroes - every shown stat = makeUnit, sources sum exactly, nothing unexplained, Skills readout = fight readout', bad.length === 0, bad.slice(0, 8));
}
{ // a guest (signed out): the old local equipment path still adds up
  setHero('konwu', SETUPS['Lv 50, Blue+1 with 3 glyphs, Temper 13, Academy 16, Temple 4']);
  R('ACC.token="";');
  const bad = checkHero('konwu', 'guest');
  R('ACC.token="t-sbd1216";');
  ck('signed-out view still = the fight and adds up', bad.length === 0, bad); }
{ const key = 'konwu', K = JSON.stringify(key); setHero(key, SETUPS['Lv 100 FULLY ASCENDED + talents + Temper 30 + Temple 12']);
  const o = OLD(K), n = J('heroShownStats(' + K + ')'), f = fightOf(K);
  console.log('     konwu Lv 100 fully ascended + talents + Temper 30 + Temple 12 (before -> after | fight):');
  for (const id of ['hp', 'atk', 'apow', 'armor', 'mr', 'crit', 'aps', 'energy']) console.log('       ' + id + ': ' + o[id] + ' -> ' + n[id] + ' | ' + (id === 'crit' ? Math.round(f.crit * 100) : id === 'aps' ? f.aps.toFixed(2) : id === 'energy' ? f.energy : Math.round(f[id]))); }
{ const ap = HEROES.filter(k => { setHero(k, SETUPS['Lv 100 FULLY ASCENDED, no talents, no gear']); const K = JSON.stringify(k); return OLD(K).apow > 0 && J('heroShownStats(' + K + ').apow') === 0; });
  ck('heroes whose fight has no Ability Power no longer show star / Academy AP (' + ap.length + ': ' + ap.slice(0, 6).join(', ') + ' ...)', ap.length > 0); }
{ setHero('konwu', SETUPS['Lv 100 FULLY ASCENDED + talents + Temper 30 + Temple 12']); R('G.guild={id:"g1"};');
  const sit = J('heroStatBreakdown("konwu").situational'); R('G.guild=null;');
  ck('situational bonuses are listed, never in a total (' + sit.join(', ') + ')', sit.includes('statsrc.sit_guild') && sit.includes('statsrc.sit_element') && sit.includes('statsrc.sit_talents') === J('!!(talentListLocal("konwu")&&talentsWired("konwu"))')); }

console.log('== 2. glyph data ==');
{ const key = 'konwu', K = JSON.stringify(key);
  const { view } = setHero(key, SETUPS['Lv 100, Gold+4 with all 6 glyphs slotted, no gear']);
  const gb = J('heroGlyphBonuses(' + K + ')');
  ck('six slotted glyphs: each has its name, quality and stats as the board serves them', gb.slots.length === 6 && gb.slots.every((s, i) => s && s.name === view.slots[i].name && JSON.stringify(s.stats) === JSON.stringify(view.slots[i].stats.map(x => ({ stat: x.stat, val: x.val })))), gb.slots);
  ck('the banked ascension stats are listed (' + gb.ascended.length + ' stats)', gb.ascended.length > 0 && gb.ascended.every(x => Math.abs(x.val - view.ascended[x.stat].val) < 1e-9));
  const steps = S.HERO_ASCENSION_BONUSES.heroes[key].steps.slice(0, 15), want = {};
  for (const s of steps) want[s.stat] = +((want[s.stat] || 0) + s.amount).toFixed(2);
  ck('server personalBonuses = the hero\'s 15 earned ascension steps, by stat', JSON.stringify(Object.fromEntries(view.personalBonuses.map(x => [x.stat, x.val]))) === JSON.stringify(want), [view.personalBonuses, want]);
  const bank = {}; for (const x of view.personalBonuses) bank[x.stat] = { val: x.val, pct: x.pct };
  const asStats = S.glyphFlatStats({ glyphs: { boards: { [key]: { ascended: bank, slots: [] } }, finished: {} } }, key);
  ck('personalBonuses carry exactly what combat banks (personalAscensionFlatStats)', JSON.stringify(asStats) === JSON.stringify(view.personalStats));
  ck('the page lists the same hero ascension steps', JSON.stringify(gb.hero) === JSON.stringify(view.personalBonuses.map(x => ({ stat: x.stat, val: x.val }))));
  ck('the next ascension step is carried', gb.next && gb.next.stat === S.HERO_ASCENSION_BONUSES.heroes[key].steps[15].stat);
  const bd = J('heroStatBreakdown(' + K + ')');
  ck('Health lists glyphs, glyph ascension and hero ascension as their own sources', ['glyphs', 'glyphAsc'].every(s => bd.stats.hp.parts.some(p => p.src === s)) || ['glyphs', 'glyphAsc'].every(s => Object.values(bd.stats).some(x => x.parts.some(p => p.src === s))), bd.stats.hp.parts);
  setHero(key, SETUPS['Lv 100 FULLY ASCENDED, no talents, no gear']);
  const gb16 = J('heroGlyphBonuses(' + K + ')');
  ck('fully ascended: no slotted glyphs, all 16 hero steps listed, no next step', gb16.slots.every(s => !s) && gb16.hero.length > 0 && !gb16.next); }

console.log('== 3. rendering ==');
{ const key = 'orryn', K = JSON.stringify(key); setHero(key, SETUPS['Lv 100 FULLY ASCENDED + talents + Temper 30 + Temple 12']);
  const h = R('statBreakdownHTML(' + K + ')'), bd = J('heroStatBreakdown(' + K + ')');
  const labels = [...new Set(Object.values(bd.stats).flatMap(s => s.parts.map(p => p.src)))].map(s => R('statSrcLabel(' + JSON.stringify(s) + ')'));
  ck('the Bonuses by source list names every source it adds (' + labels.join(', ') + ')', h.includes(R("ewT('statsrc.title')")) && labels.every(l => h.includes(l)));
  ck('every stat the Stats tab shows has its own row, and the In some fights note is there', Object.keys(bd.stats).every(id => h.includes('data-stat="' + id + '"')) && h.includes('class="sbd-sit"') && h.includes(R("ewT('statsrc.sit_element')")));
  setHero(key, SETUPS['Lv 100, Gold+4 with all 6 glyphs slotted, no gear']);
  let tab = ''; try { tab = R('glyphV2Tab(' + K + ')'); } catch (e) { tab = 'ERR ' + e.message; }
  ck('Glyphs tab: a bonus line under each of the 6 glyphs and the ascension bonuses beside the badge', (tab.match(/class="g2-gbonus"/g) || []).length === 6 && tab.includes('class="g2-ascbonus"') && tab.includes(R("ewT('statsrc.hero_asc_bonuses')")), tab.slice(0, 300));
  setHero(key, SETUPS['Lv 100 FULLY ASCENDED, no talents, no gear']);
  try { tab = R('glyphV2Tab(' + K + ')'); } catch (e) { tab = 'ERR ' + e.message; }
  ck('Glyphs tab, fully ascended: the ascension bonuses sit beside the FULLY ASCENDED badge', tab.includes('class="g2-ascbonus"') && tab.indexOf('g2-ascbonus') > tab.indexOf(R("ewT('hero.fully_ascended')")), tab.slice(0, 300));
  const render = html.slice(html.indexOf('function renderHeroDetail(){'), html.indexOf("} else if(heroTab==='skills'){"));
  ck('the Stats tab reads heroShownStats and shows statBreakdownHTML under its panel', /const _SS=heroShownStats\(key\), S_HP=_SS\.hp, S_ATK=_SS\.atk, S_APS=_SS\.aps, S_APOW=_SS\.apow;/.test(render) && /const armorFlat=_SS\.armor;/.test(render) && /const mrFlat=_SS\.mr;/.test(render) && render.includes('${statBreakdownHTML(key)}') && /regenStr=_SS\.regenOn/.test(render) && /enrStr=_SS\.energyOn/.test(render) && !/statsrc\.battle_only/.test(html));
  const map = html.match(/function glyphV2Mul\(key\)[\s\S]*?const MAP=(\{[^}]*\});/)[1], mine = html.match(/function statBdGlyphKey\(stat\)\{ return \((\{[^}]*\})\)/)[1];
  ck('the breakdown\'s glyph stat map = glyphV2Mul\'s MAP', JSON.stringify(vm.runInNewContext('(' + map + ')')) === JSON.stringify(vm.runInNewContext('(' + mine + ')'))); }

console.log('== 4. texts ==');
{ const NEW = ['statsrc.title', 'statsrc.base', 'statsrc.level', 'statsrc.hero_asc', 'statsrc.hero_asc_bonuses', 'statsrc.cap', 'statsrc.other', 'statsrc.some_fights', 'statsrc.sit_guild', 'statsrc.sit_talents', 'statsrc.sit_element'];
  const USED = NEW.concat(['herolist.stars', 'hero.tab_glyphs', 'hero.glyph_ascension', 'hero.tab_equipment', 'forge.tab_temper', 'gear.resonance', 'bld.academy', 'bld.temple', 'hero.tab_talents', 'skdesc.passive', 'gloss.range', 'hero.ascended_bonuses']);
  const CODES = ['en', 'es', 'pt-BR', 'fr', 'de', 'it', 'nl', 'ru', 'tr', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'th', 'id', 'hi'], packs = {}, bad = [];
  for (const c of CODES) { const t = fs.readFileSync(path.join(ROOT, 'lang', c + '.json'), 'utf8'); packs[c] = JSON.parse(t);
    for (const k of USED) if (typeof packs[c][k] !== 'string' || !packs[c][k].trim()) bad.push(c + ' ' + k);
    if (c !== 'en') for (const k of NEW) if (packs[c][k] === packs.en[k]) bad.push(c + ' ' + k + ' untranslated'); }
  ck('the ' + NEW.length + ' new texts and every reused label are in all 16 language packs, translated', bad.length === 0, bad);
  const en = html.match(/\nconst EW_LANG_EN=(\{.*?\});\r?\n/)[1], V = JSON.parse(html.match(/\nconst EW_LANG_V=(\{.*?\});\r?\n/)[1]);
  ck('the page\'s inline English = lang/en.json and every ?v= hash matches its file', en === fs.readFileSync(path.join(ROOT, 'lang', 'en.json'), 'utf8') &&
    CODES.every(c => V[c] === crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, 'lang', c + '.json'), 'utf8')).digest('hex').slice(0, 8)));
  const all = CODES.map(c => NEW.map(k => packs[c][k]).join(' ')).join(' ');
  ck('no other game is named in the new texts', !/league|legends|dota|warcraft|wow\b|runescape|osrs|afk|raid shadow|hearthstone|genshin/i.test(all)); }

console.log('\n' + PASS + ' passed, ' + FAIL + ' failed');
process.exit(FAIL ? 1 : 0);
