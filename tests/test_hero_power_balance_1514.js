// Hero power guardrails: real server and page, isolated account state.\n'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), Module = require('module');
const ROOT = path.join(__dirname, '..');
let PASS = 0, FAIL = 0;
const ck = (n, c, x) => { if (c) { PASS++; console.log('  ok   ' + n); } else { FAIL++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const dirs = []; process.on('exit', () => { for (const d of dirs) try { for(const f of fs.readdirSync(d)) fs.unlinkSync(path.join(d,f)); fs.rmdirSync(d); } catch (e) {} });

/* ---- server.js in-process (no port, no timers, a throwaway world). The Journal term gets an off switch for the share measurement only. ---- */
function loadServer() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-pb1511-')); dirs.push(tmp);
  process.env.DB_FILE = path.join(tmp, 'db.json'); process.env.PORT = '0'; process.env.DATABASE_URL = '';
  const http = require('http'), fakeHttp = Object.assign({}, http, { createServer: () => ({ listen() {}, on() {}, prependListener() {}, close() {}, address() { return { port: 0 }; } }) });
  const req = Module.createRequire(path.join(ROOT, 'server.js'));
  const myReq = n => { if (n === 'http') return fakeHttp; const m = req(n); if (n === './talents.js') { const c = Object.assign({}, m); c.invalid = function () { return global.__TAL_SKIP1511 ? null : m.invalid.apply(m, arguments); }; return c; } return m; };
  const noop = () => ({ unref() {}, ref() {} });
  let src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const J = 'const journal=opt?.noTalents?0:journalPowerFlat(u);'; if (src.split(J).length !== 2) throw Error('journal anchor');
  src = src.replace(J, 'const journal=opt?.noTalents||global.__NOJ1511?0:journalPowerFlat(u);');
  const log = console.log, err = console.error; console.log = () => {}; console.error = () => {};
  try {
    const wrap = vm.runInThisContext('(function(exports,require,module,__filename,__dirname,setInterval,setTimeout){' + src +
      '\n;return {heroCardPower,heroGatePower,gearHeroFlats,gearItemGrowth,gearTemperFlat,gearResonanceFlat,gearResonanceRank,gearTemperCost,gearTemperBar,ensureLedger,D_HERO_CUM,D_TROOP_CUM,getDB:()=>DB,' +
      'GEARCAT,HERO_GEAR_LIST,TEMPLE,templeState,templeHeroInfo,TALENT_POWER,TALENTS,SIM,bbJournalEarned,BB_JOURNAL_TOTAL,journalPowerFlat,JOURNAL_POWER_FULL,SKILL_CARD_POWER,GLYPH_POWER_TOTAL,TECH_BASE_SRV};})', { filename: 'server.js' });
    const m = { exports: {} }; return wrap(m.exports, myReq, m, path.join(ROOT, 'server.js'), ROOT, noop, noop);
  } finally { console.log = log; console.error = err; }
}
const S = loadServer();
const SIM = S.SIM, CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'gear-catalog.json'), 'utf8'));
const Q = CAT.meta.qualities, byId = Object.fromEntries(CAT.items.map(d => [d.id, d]));
const html = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8');

const T=CAT.meta.temper, RS=CAT.meta.resonance;
{
 const weapon=CAT.items.find(d=>d.slot==='Weapon');
 const armor=CAT.items.find(d=>d.slot==='Armor');
 const base=T.flat.perLevel.offence*T.flat.qualityStep[weapon.quality]*30;
 ck('new late Mage weapon AP is capped without changing the Marksman bonus',
  near(S.gearTemperFlat(weapon,30,'vulmar').apow-(S.gearItemGrowth(CAT.meta,weapon,30,0).apow||0),base*0.05,1e-8)&&
  near(S.gearTemperFlat(weapon,30,'meridian').atk-(S.gearItemGrowth(CAT.meta,weapon,30,0).atk||0),base,1e-8));
 const protect=S.gearTemperFlat(armor,30,'vulmar');
 ck('Vulmar has no new Temper HP and only the revised protective Defense amount',
  near(protect.hp||0,S.gearItemGrowth(CAT.meta,armor,30,0).hp||0,1e-8)&&
  near(protect.defense-(S.gearItemGrowth(CAT.meta,armor,30,0).defense||0),T.flat.qualityStep[armor.quality]*30*0.25,1e-8));
}

ck('nine quality-specific Temper dust bases and +8% per level', T.dustGrowth===0.08 &&
 JSON.stringify(CAT.meta.qualities.map(q=>T.baseDust[q]))==='[77,201,309,541,850,1236,1777,2549,3553]');
ck('there are no percentage keys in the gear catalog', !('legacyRatings' in CAT.meta) && !('passivePerTemper' in T) && !('perRank' in RS));
ck('the catalog grant is flat and independent of item magnitude in both lanes', CAT.items.every(d=>{
 const stronger={...d,stats:Object.fromEntries(Object.entries(d.stats).map(([k,v])=>[k,v*10]))};
 return [0,1].every(lane=>[1,10,30].every(n=>JSON.stringify(S.gearItemGrowth(CAT.meta,d,n,lane))===JSON.stringify(S.gearItemGrowth(CAT.meta,stronger,n,lane))&&
  Object.entries(S.gearItemGrowth(CAT.meta,d,n,lane)).every(([k,v])=>near(v,n*S.gearItemGrowth(CAT.meta,d,1,lane)[k],1e-8))));
}));
ck('flat stats only on eligible slots', CAT.items.every(d=>Object.keys(S.gearTemperFlat(d,0,'konwu')).length===0 &&
 Object.keys(S.gearTemperFlat(d,30,'konwu')).length>0));
ck('preexisting Glyph, Skill and Talent budgets are preserved',S.GLYPH_POWER_TOTAL===25000&&S.SKILL_CARD_POWER===20&&S.TALENT_POWER.UNIT===236);
const tags=fs.readdirSync(path.join(ROOT,'lang')).filter(k=>/^(en|de|es|fr|hi|id|it|ja|ko|nl|pt-BR|ru|th|tr|zh-Hans|zh-Hant)\.json$/.test(k));
ck('all 16 UI packs describe the actual Journal reward, not fictional Vault percentages',tags.length===16&&tags.every(n=>{
 const pack=JSON.parse(fs.readFileSync(path.join(ROOT,'lang',n),'utf8'));return String(pack['bb.journal_summary']).includes('{power}')&&String(pack['forge.level_cost']).includes('{d}');}));
/* ---- a test account on the server ---- */
let uid = 0;
function serverUser(key, st) {
  const u = { id: 'pb1511-' + (++uid), name: 'PB' + uid, guest: true, created: Date.now(), roster: {} }; S.getDB().users[u.id] = u; S.ensureLedger(u);
  const led = u.led; led.px = S.D_TROOP_CUM[st.cmd]; led.unlocked = led.unlocked || {}; led.unlocked[key] = true;
  led.hero[key] = { xp: S.D_HERO_CUM[st.lv], stars: st.stars, pips: st.pips || 0, ref: st.ref || 0 };
  led.skill = led.skill || {}; led.skill[key] = [st.skill, st.skill, st.skill, st.skill];
  const a = st.acad; led.acad = { lv: { academy: a ? Math.max(a, 60) : 0, atk: a, hp: a, ap: a, heal: a, armor: a, mr: a, crit: a, critres: a }, learn: {}, res: { iron: 0, crystal: 0, silver: 0, coal: 0 } };
  u.glyphs = { revision: 1, fragments: {}, subGlyphs: {}, finished: {}, boards: { [key]: { slots: [null, null, null, null, null, null], ascensionIndex: st.asc, ascended: {}, personalPathVersion: 1 } } };
  if (st.journal) led.devJournal = Date.now();
  if (st.temper != null) { const items = {}, equipped = { [key]: {} }, tt = {}; let n = 0;
    for (const id of S.HERO_GEAR_LIST[key]) { const d = byId[id]; if (!d) continue; const iid = 'i' + (++n);
      items[iid] = { d: id, temper: st.temper, prog: 0, bound: true, hero: key }; equipped[key][d.slot] = iid; tt[id] = { temper: st.temper, prog: 0, dustSpent: 0 }; }
    // extra worn-elsewhere types at the same Temper raise the Resonance total like a real team does
    for (let i = 0; i < (st.extraTypes || 0); i++) { const d = CAT.items[i]; if (tt[d.id]) continue; tt[d.id] = { temper: st.temper, prog: 0, dustSpent: 0 }; const iid = 'x' + i; items[iid] = { d: d.id, temper: st.temper, prog: 0 }; }
    u.gear = { revision: 1, fragments: {}, subs: {}, items, equipped, active: {}, seq: n + 1, heroGearV: 1, tt }; }
  return u;
}

console.log('== 5. ONE POWER: page == server ==');
const host = require(path.join(ROOT, 'server', 'sim-host.js')).load(path.join(ROOT, 'emberweave-heroes.html'));
const R = c => vm.runInContext(c, host.ctx);
ck('item previews show core and secondary flat numbers without a percentage',
 R('gearFlatText({hp:22,crit:7,regen:3,offence:4})').includes('+7 '+R("gearStatText('crit')"))&&
 !R('gearFlatText({hp:22,crit:7,regen:3,offence:4})').includes('%'));
ck('Forge flat amounts include Defense on equipped and generic item rows',
  R('gearFlatText({defense:13})').includes(R("gearStatText('defense')")) &&
  R('gearFlatText({defense:13})').includes('+13') &&
  R('gearFlatText({offence:5,defense:13})').includes('+13 '+R("gearStatText('defense')")));
R('FORGE.cat=' + JSON.stringify({ version: 1, meta: CAT.meta, items: CAT.items }) + ';');
function clientSet(key, st, u) {
  const K = JSON.stringify(key), items = {}, eq = {};
  if (u.gear) for (const iid in u.gear.items) { const it = u.gear.items[iid]; items[iid] = { d: it.d, temper: it.temper }; }
  if (u.gear) Object.assign(eq, u.gear.equipped[key]);
  const res = u.gear ? S.gearResonanceRank(u.gear) : { rank: 0 };
  const a = st.acad;
  R('G.playerXP=TROOP_CUM[' + st.cmd + ']; G.heroXP[' + K + ']=HERO_CUM[' + st.lv + ']; G.starLevel[' + K + ']=' + st.stars + '; G.starPip=G.starPip||{}; G.starPip[' + K + ']=' + (st.pips || 0) +
    '; G.starRefine=G.starRefine||{}; G.starRefine[' + K + ']=' + (st.ref || 0) + '; G.skillLevel=G.skillLevel||{}; G.skillLevel[' + K + ']=[' + [st.skill, st.skill, st.skill, st.skill] + ']' +
    '; G.glyphRank=G.glyphRank||{}; G.glyphRank[' + K + ']=' + st.asc + '; G.tech={atk:' + a + ',hp:' + a + ',ap:' + a + ',heal:' + a + ',armor:' + a + ',mr:' + a + ',crit:' + a + ',critres:' + a + '}; G.temple=undefined;' +
    'FORGE.st={enabled:true, items:' + JSON.stringify(items) + ', equipped:{' + K + ':' + JSON.stringify(eq) + '}, resonance:{rank:' + res.rank + '}};' +
    'LED.st=Object.assign({},LED.st||{},{journalEarned:' + S.bbJournalEarned(u) + ',journalTotal:' + S.BB_JOURNAL_TOTAL + '});');
}
const STUDY = { konwu: 'Bruiser', grosk: 'Tank', orryn: 'Mage', meridian: 'Marksman' };
const PSTATES = {
  'Cmd 30, Temper 6': { cmd: 30, lv: 30, stars: 4, skill: 30, asc: 6, acad: 2, temper: 6 },
  'Cmd 50, Temper 13': { cmd: 50, lv: 50, stars: 5, skill: 50, asc: 9, acad: 16, temper: 13, extraTypes: 10 },
  'Max, Temper 30 + Journal': { cmd: 100, lv: 100, stars: 5, pips: 5, ref: 16, skill: 100, asc: 16, acad: 60, temper: 30, extraTypes: 40, journal: true },
  'no gear': { cmd: 80, lv: 80, stars: 5, ref: 8, skill: 80, asc: 13, acad: 50 } };
{ const badG = [], badP = [], rows = [];
  for (const key of Object.keys(STUDY)) for (const name in PSTATES) { const st = PSTATES[name], u = serverUser(key, st); clientSet(key, st, u);
    if (u.gear) { const s = S.gearHeroFlats(u, key), c = JSON.parse(R('JSON.stringify(gearSockMul(' + JSON.stringify(key) + '))'));
      for (const k of Object.keys(c)) { const sk=k==='regen'?'regenRating':k; if ((c[k]||0)!==(s[sk]||0)) badG.push([key,name,k,c[k],s[sk]]); } }
    const sp = S.heroCardPower(u, key), cp = R('heroPower(' + JSON.stringify(key) + ')'), sg = S.heroGatePower(u, key), cg = R('heroGatePower(' + JSON.stringify(key) + ')');
    rows.push(key + ' ' + name + ': ' + sp + (u.gear ? ' (Resonance ' + S.gearResonanceRank(u.gear).rank + ')' : ''));
    if (sp !== cp || sg !== cg) badP.push([key, name, 'card', cp, sp, 'gate', cg, sg]); }
  ck('page gearSockMul == server gearHeroFlats (flat Temper + flat Resonance), 4 heroes x 3 gear states', badG.length === 0, badG.slice(0, 5));
  ck('page heroPower == server heroCardPower and heroGatePower match too, 4 heroes x 4 states', badP.length === 0, badP.slice(0, 5));
  for (const r of rows) console.log('     ' + r); }for(const key of Object.keys(STUDY)){
 const st=PSTATES['Max, Temper 30 + Journal'], u=serverUser(key,st);
 const rank=S.gearResonanceRank(u.gear).rank, gear=S.gearHeroFlats(u,key), want={};
 for(const iid of Object.values(u.gear.equipped[key])){
  const it=u.gear.items[iid];
  for(const [stat,val] of Object.entries(byId[it.d].stats)){

   const k=stat==='regen'?'regenRating':stat;
   const flat=S.gearItemGrowth(CAT.meta,byId[it.d],it.temper,0), rf=S.gearItemGrowth(CAT.meta,byId[it.d],rank,1);
   want[k]=(want[k]||0)+val+(flat[stat]||0)+(rf[stat]||0);
  }
 }
 ck('earned item stats stay intact ('+key+')',
  Object.entries(want).every(([k,v])=>(gear[k]||0)>=Math.round(v)), {want,gear});
 if(T.flat.offenceAfterTemper){
   const weapon=CAT.items.find(d=>d.slot==='Weapon');
   ck('new offensive flats start after the earned-item floor ('+key+')',
      [T.flat.offenceAfterTemper,30].every((lv,i)=>{
        const v=S.gearTemperFlat(weapon,lv,key), base=S.gearItemGrowth(CAT.meta,weapon,lv,0);
        const extra=(v.atk||0)+(v.apow||0)-(base.atk||0)-(base.apow||0);
        return i?extra>0:near(extra,0,1e-8);
      }));
 }

 const L=48, state=S.templeState(u.led), TP=S.TEMPLE;
 let pts=0; for(const row of TP.FLAMEKEEPER_TRACK){if(row.lv>L)break;pts+=row.exp|0;}
 state.keeperPoints=pts;
 const base=S.SIM.HERO_BASE[key], h=state.heroes[key]=TP.newHero(key,base.damageProfile), bars=TP.heroBars(key,base.damageProfile), steps=TP.alignSteps(h,bars);
 const cap=TP.capSteps(TP.keeperLevel(pts,state.playerLevel)); for(const bar of bars)steps[bar]=cap;
 h.steps=steps;h.bars=bars;h.key=key;TP.earnBlessings(state,key,S.templeHeroInfo(u.led,key));
 const withJournal=S.heroCardPower(u,key), gate=S.heroGatePower(u,key);
 global.__NOJ1511=true;
 try{ ck('Journal is a flat +5000 with Prayer, never a gate modifier ('+key+')',
  withJournal-S.heroCardPower(u,key)===5000&&gate===S.heroGatePower(u,key)); }
 finally{global.__NOJ1511=false;}
}
console.log(PASS+' passed, '+FAIL+' failed'); if(FAIL) process.exitCode=1;
