// 22 Oct 2026 (ChatGPT's second-pass audit, confirmed by Claude and Grok; Phil: "Embassy shouldnt raise stamina" / "Yes make it"):
// the Embassy advertised perks the server never gave. Envoy's Favor (+5% contribution exp per guild level) is now real on the
// server; Rallying Call (+2 max stamina per level) is gone, so the client's max stamina is the server's own.
// Runs the real formulas from server.js and emberweave-heroes.html side by side.
// Usage: node test_embassy_perks_22oct.js [server.js] [emberweave-heroes.html]
const fs = require('fs'), path = require('path');
const srv = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'server.js'), 'utf8');
const html = fs.readFileSync(process.argv[3] || path.join(__dirname, '..', 'emberweave-heroes.html'), 'utf8');
let fail = 0, n = 0;
const check = (ok, what) => { n++; if (!ok) { fail++; console.log('FAIL: ' + what); } };

// 1) contribution exp: the server pays what the Embassy and the Contribute button promise, at every guild level
// v1508: the exp is the offer's (gold 100 / minerals 150 / diamonds 250) x (1 + 0.05 x guild level), dealt by guildOffers and added as o.exp
const line = srv.split('\n').find(l => /exp:Math\.round\(GUILD_OFFER\[kind\]\.exp\*\(1\+L\*[\d.]+\)\)/.test(l));
check(!!line, 'server guildOffers exp formula not found');
check(/GUILD_BLD\.addGuildPoints\(gg,o\.exp,/.test(srv), 'the contribution does not add the offer exp');   // v1513: through addGuildPoints (level-ups, level-10 max)
const srvMul = line ? line.match(/exp:Math\.round\(GUILD_OFFER\[kind\]\.exp\*\((1\+L\*[\d.]+)\)\)/)[1] : null;
const clientMul = (html.match(/function embassyContribMul\(\)\{ return G\.guild \? (1\+guildLevel\(\)\*[\d.]+) : 1; \}/) || [])[1];
check(!!clientMul, 'client embassyContribMul not found');
let worst = null;
for (let L = 1; L <= 20 && clientMul && srvMul; L++) for (const base of [100, 150, 250]) {
  const got = Math.round(base * Function('L', 'return ' + srvMul)(L));
  const promised = Math.round(base * Function('guildLevel', 'return ' + clientMul)(() => L));
  if (got !== promised && !worst) worst = 'guild level ' + L + ' base ' + base + ': server adds ' + got + ', the Embassy promises ' + promised;
}
check(!worst, 'contribution exp mismatch - ' + worst);
const EN = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'lang', 'en.json'), 'utf8'));
check(/t\('guild\.plus_exp',\{n:o\.exp\}\)/.test(html) && EN['guild.plus_exp'] === '+{n} guild exp', 'the Contribute rows do not show the server offer exp');

// 2) max stamina: the client shows the server's own max (59 + player level) for a guild member at every level
check(!/embassyStamBonus/.test(html), 'embassyStamBonus still in the client');
check(!/Rallying Call/.test(html), 'the Embassy still lists the stamina perk');
const base = +(srv.match(/STAM_MAX_BASE=(\d+)/) || [])[1];
const clientMax = (html.match(/function maxStamina\(\)\{ return ([^;]+); \}/) || [])[1];
check(!!clientMax && base === 59, 'stamina max formulas not found');
for (let P = 1; P <= 120 && clientMax; P++) {
  const c = Function('playerLevel', 'embassyStamBonus', 'return ' + clientMax)(() => P, () => 2 * 10);
  if (c !== base + P) { check(false, 'player level ' + P + ': client max ' + c + ' vs server ' + (base + P)); break; }
}
// 3) mines (Phil 22 Oct: "Remove the cap"): a won haul pays the designed yield x Miner's Charter, exactly what the client shows
const sMul=(srv.match(/function mineMinerMul\(me,mineLv,now\)\{[^\n]*\n\s*return ([^;]+);/)||srv.match(/const minerMul=([^;]+);/)||[])[1];   /* v1571: the multiplier moved into mineMinerMul (same sum) */
const sGrant=(srv.match(/granted=(?:partial\?Math\.floor\(take\*minerMul\):)?(?:\(take>=mineHaulBase\(mineLv\)\)\?)?(Math\.round\(mineHaulBase\(mineLv\)\*minerMul\))[;:]/)||[])[1];   /* v1535: the haul table (server/mine-haul.js) */
const HAULS=require('../server/mine-haul.js'), mineHaulBase=HAULS.haul, cTable=JSON.parse((html.match(/const MINE_HAUL_TABLE=(\[[^\]]+\]);/)||[0,'null'])[1]);
check(JSON.stringify(cTable)===JSON.stringify(HAULS.HAUL),'client MINE_HAUL_TABLE = server/mine-haul.js HAUL');
const cYield=(html.match(/function mineYield\(res,level\)\{ return (Math\.round\([^;]+\)); \}/)||[])[1];
const cCity=(html.match(/function mineCityMul\(\)\{([^\r\n]+)\}/)||[])[1];
const cMul=(html.match(/function embassyMineMul\(\)\{ return G\.guild \? (1\+guildLevel\(\)\*[\d.]+) : 1; \}/)||[])[1];
check(!!sMul&&!!sGrant,'full haul pays the authoritative Embassy and City Pay multiplier');
check(!!cYield&&!!cCity&&!!cMul,'client mine yield, City Pay and Miners Charter are wired');
check(!/MINE_SRV_MAX/.test(html),'the client still clamps the shown haul to MINE_SRV_MAX');
if(sMul&&sGrant&&cYield&&cCity&&cMul){
  let bad=null;
  for(let L=1;L<=10;L++)for(const G of [0,1,5,10])for(const pct of (G?[0,3,4,6]:[0])){
    const minerMul=Function('mineGuild','cityGuildBonus','me','WAR_SHRINE','ensureLedger','mineLv','now','kingHaulPct','return '+sMul)(G?{level:G}:null,()=>({pct}),{guildId:G?'g':null},{pct:()=>0},()=>({}),L,0,()=>0);   /* v1547: no World Tree reign here */   /* v1509: Rich Seams / Motherlode read the mine level */   /* v1509: War Shrine haul adds 0 here */
    const server=Function('mineLv','minerMul','mineHaulBase','return '+sGrant)(L,minerMul,mineHaulBase);
    const embassyMineMul=()=>G?Function('guildLevel','return '+cMul)(()=>G):1;
    const mineCityMul=()=>Function('_siegeState','ACC','embassyMineMul','wtPreviewPct',cCity)({token:'mine',cityBonus:{pct}},{token:'mine'},embassyMineMul,()=>0);   /* v1562: no World Tree reign here (wtPreviewPct) */
    const client=Function('level','mineCityMul','MINE_HAUL_TABLE','return '+cYield)(L,mineCityMul,cTable);
    const expected=Math.round(HAULS.HAUL[L-1]*(1+G*.03+pct/100));
    if((server!==client||server!==expected)&&!bad)bad='mine level '+L+', guild level '+G+', city bonus '+pct+'%: server '+server+', client '+client+', expected '+expected;
  }
  check(!bad, 'mine haul mismatch - ' + bad);
}
console.log(fail ? 'FAIL ' + fail + ' of ' + n : 'PASS ' + n + ' checks (Embassy perks match the server)');
process.exit(fail ? 1 : 0);
