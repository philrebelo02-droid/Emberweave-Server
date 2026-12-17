// v1553 SHOP TEXT FIX (17 Dec 2026, zero-bugs order; Ember's SHOP TEXT FIXES 17DEC2026). Three player texts described old rules:
//  1. err.the_arena_shop_sells_only_grosk said "only Grosk fragments" - the Arena shop sells Grosk AND Zahri (ARENA_SHOP_SRV f1/f2,
//     ARENA_ONLY_HEROES); the server's own refusal (/api/tx/earn, reason arena) tests both heroes
//  2. shops.spire_sub named only the Swarm Spire runs - the Shady Market also sells Spire Coins (SHADY_POOL spirecoins)
//  3. err.your_guild_is_at_max_level read as a stop - since v1513 a level-10 guild keeps taking points for research (addGuildPoints)
// Static: reads server.js / server/*.js for the live rule, then the 16 language packs, server/error-codes.js, the page's EW_LANG_EN /
// EW_LANG_V and the lang sources (tools/lang/specs, tools/lang/src/C.en.json, tools/lang/tr). Asserts (non-zero exit).
'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=path.join(__dirname,'..');
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+(typeof x==='string'?x:JSON.stringify(x)).slice(0,400):'')); pass++; console.log('  ok   '+m); };
const rd=f=>fs.readFileSync(path.join(root,f),'utf8');
const srv=rd('server.js'), shops=rd('server/daily-shops.js'), gb=rd('server/guild-buildings.js'), html=rd('emberweave-heroes.html');
const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
const A='err.the_arena_shop_sells_only_grosk', S='shops.spire_sub', G='err.your_guild_is_at_max_level', KEYS=[A,S,G];
const EN_A='The arena shop sells only Grosk and Zahri fragments.';
const EN_S='Spire Coins come from Swarm Spire Story & Survive runs and the Shady Market.';
const EN_G='Your guild is at max level. Points still build up for research.';
const OLD={[A]:'The arena shop sells only Grosk fragments.',[S]:'Spire Coins come from Swarm Spire runs: Story stage clears and Survive minutes.',[G]:'Your guild is at max level.'};

console.log('== 1. the live rules the texts describe ==');
ok(/const ARENA_ONLY_HEROES=\['grosk','zahri'\];/.test(srv),'server: Grosk and Zahri are the arena-only heroes');
ok(/groskfrag:\{cost:500,frag:'grosk'[^}]*slot:'f1'\}, zahrifrag:\{cost:500,frag:'zahri'[^}]*slot:'f2'\}/.test(srv),'server: the Arena shop has a Grosk slot and a Zahri slot');
ok(/reason==='arena' && !ARENA_ONLY_HEROES\.includes\(String\(b\.heroKey\|\|''\)\)\) return \{ok:false,error:'The arena shop sells only Grosk and Zahri fragments\.'\}/.test(srv),'server: the arena refusal says Grosk and Zahri');
ok(!srv.includes(OLD[A]),'server: the old Grosk-only text is gone');
ok(/id: 'spirecoins', price: \d+, day: 1, kind: 'spirecoins'/.test(shops.slice(shops.indexOf('const SHADY_POOL'),shops.indexOf('const SHADY_ROTATING'))),'Shady Market: Spire Coins are one of its offers');
ok(/'Shady Market \(when rolled\)'\], sinks:\['Swarm Spire shop/.test(srv),'server economy map: the Shady Market is a Spire Coin source');
ok(/const GUILD_MAX_LEVEL = 10\b/.test(gb)&&/const add = max \? Math\.max\(0, Math\.min\(pts, max - have\)\) : pts;/.test(gb),'guild: max level 10, and a level-10 guild keeps taking points up to its pool max');
ok(!/Your guild is at max level/.test(srv),'server: no max-level refusal is sent');

console.log('== 2. English says the true rule ==');
const EN=JSON.parse(rd('lang/en.json'));
ok(EN[A]===EN_A,A,EN[A]); ok(EN[S]===EN_S,S,EN[S]); ok(EN[G]===EN_G,G,EN[G]);
ok(EN_S.length<=OLD[S].length,'spire_sub is no longer than before ('+EN_S.length+' <= '+OLD[S].length+')');
const EC=rd('server/error-codes.js');
ok(EC.includes('["the_arena_shop_sells_only_grosk","'+EN_A+'"]')&&EC.includes('["your_guild_is_at_max_level","'+EN_G+'"]'),'error-codes.js carries the new English');
const CS=JSON.parse(rd('tools/lang/specs/C_server.json')).keys, CE=JSON.parse(rd('tools/lang/src/C.en.json')), VS=JSON.parse(rd('tools/lang/specs/V1533_daily_shops.json')).keys;
ok(CS[A]===EN_A&&CS[G]===EN_G&&CE[A]===EN_A&&CE[G]===EN_G&&VS[S]===EN_S,'English sources (C_server, C.en, V1533_daily_shops) match');

console.log('== 3. every language: changed, names right ==');
for(const c of CODES){ const L=JSON.parse(rd('lang/'+c+'.json'));
  for(const k of KEYS) ok(typeof L[k]==='string'&&L[k].trim()&&(c==='en'||L[k]!==EN[k])&&!Object.values(OLD).includes(L[k]),c+' '+k+' is there and translated');
  ok(/Grosk/.test(L[A])&&/Zahri/.test(L[A]),c+': arena text names Grosk and Zahri',L[A]);
  ok(L[S].includes(L['bld.shady_market']),c+': spire text names the Shady Market as the pack calls it ('+L['bld.shady_market']+')',L[S]);
  for(const k of KEYS){ const f=c==='en'?null:'tools/lang/tr/'+c+'/'+(k===S?'V1533_daily_shops.json':'S2.json');
    if(f) ok(JSON.parse(rd(f))[k]===L[k],c+' '+k+': the lang source matches the pack'); } }

console.log('== 4. the page carries the new packs ==');
ok(html.includes('const EW_LANG_EN='+rd('lang/en.json')+';'),'EW_LANG_EN = lang/en.json');
const V=JSON.parse(html.match(/\nconst EW_LANG_V=(\{[^}]*\});/)[1]);
for(const c of CODES) ok(V[c]===crypto.createHash('sha1').update(fs.readFileSync(path.join(root,'lang',c+'.json'))).digest('hex').slice(0,8),'EW_LANG_V '+c+' = the pack hash');
const CV=JSON.parse(html.match(/\nconst EW_LANG_CV=(\{[^}]*\});/)[1]);
for(const c of Object.keys(CV)) ok(CV[c]===crypto.createHash('sha1').update(fs.readFileSync(path.join(root,'lang',(c==='qps'?'en-XA':c)+'.content.json'))).digest('hex').slice(0,8),'EW_LANG_CV '+c+' = the content pack hash');

console.log('\n'+pass+' passed');
