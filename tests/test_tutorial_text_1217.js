// v1551 TUTORIAL TEXT FIX (17 Dec 2026, zero-bugs order; Ember's TUTORIAL TEXT FIX LIST 17DEC2026). Three guide lines taught old rules:
//  1. ftut.veteran.1 said clearing Elite 1-10 opens Veteran - since v1543 Veteran chapter c needs 3 stars on all ten Elite c stages
//  2. ftut.guild.2 said "200 gold ... up to 20 times a day" - since v1508 the player picks one of 3 random offers (gold only at guild
//     level 1-3, else minerals / diamonds), and the cap is 10 a day
//  3. ftut.market.1 promised "one surprise" - the v3 Market is 6 fixed slots: 2 glyph fragment, 2 completed glyph, 2 hero fragment
// Static: reads server.js / server/daily-shops.js for the live rule, then the 16 language packs, the page's EW_LANG_EN / EW_LANG_V and
// the lang sources (tools/lang/specs + tools/lang/tr H1377.json). Asserts (non-zero exit).
'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=path.join(__dirname,'..');
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+(typeof x==='string'?x:JSON.stringify(x)).slice(0,400):'')); pass++; console.log('  ok   '+m); };
const rd=f=>fs.readFileSync(path.join(root,f),'utf8');
const srv=rd('server.js'), shops=rd('server/daily-shops.js'), html=rd('emberweave-heroes.html');
const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
const KEYS=['ftut.veteran.1','ftut.guild.2','ftut.market.1'];

console.log('== 1. the live rules the lines describe ==');
ok(/veteran:\{[^}]*stars3:true/.test(srv),'server: the Veteran gate is the 3-star rule (stars3)');
ok(/GUILD_CONTRIB_DAILY=10\b/.test(srv),'server: 10 contributions a day');
ok(/function guildOffers\(/.test(srv)&&/kinds=L<=3\?\['gold','res','gems'\]:\['res','gems'\]/.test(srv),'server: 3 random offers, gold only at guild level 1-3');
ok(/const MARKET_IDS = Object\.freeze\(\['g1', 'g2', 'fg', 'fn', 'h1', 'h3'\]\)/.test(shops),'Market: 6 fixed slots, no wildcard');

console.log('== 2. English says the true rule ==');
const EN=JSON.parse(rd('lang/en.json'));
ok(EN['ftut.veteran.1']==='Veteran is open. You cleared all ten Elite stages with 3 stars.','ftut.veteran.1',EN['ftut.veteran.1']);
ok(EN['ftut.guild.2']==='Contribute: pick one of three offers for guild exp, up to 10 times a day. A guild is only as strong as what you give it.','ftut.guild.2',EN['ftut.guild.2']);
ok(EN['ftut.market.1']==='Ooh, fresh stock! The Market restocks once a day: hero fragments, glyph fragments and two completed glyphs.','ftut.market.1',EN['ftut.market.1']);

console.log('== 3. every language: changed, no old numbers ==');
for(const c of CODES){ const L=JSON.parse(rd('lang/'+c+'.json'));
  for(const k of KEYS) ok(typeof L[k]==='string'&&L[k].trim()&&(c==='en'||L[k]!==EN[k]),c+' '+k+' is there and translated');
  ok(!/1-10/.test(L['ftut.veteran.1']),c+': Veteran line no longer says Elite 1-10',L['ftut.veteran.1']);
  ok(/10/.test(L['ftut.guild.2'])&&!/20|200/.test(L['ftut.guild.2']),c+': guild line says 10 a day, no 20 / 200 gold',L['ftut.guild.2']);
  const src=JSON.parse(rd(c==='en'?'tools/lang/specs/H1377.json':'tools/lang/tr/'+c+'/H1377.json')), S=src.keys||src;
  for(const k of KEYS) ok(S[k]===L[k],c+' '+k+': the lang source matches the pack'); }

console.log('== 4. the page carries the new packs ==');
ok(html.includes('const EW_LANG_EN='+rd('lang/en.json')+';'),'EW_LANG_EN = lang/en.json');
const V=JSON.parse(html.match(/\nconst EW_LANG_V=(\{[^}]*\});/)[1]);
for(const c of CODES) ok(V[c]===crypto.createHash('sha1').update(fs.readFileSync(path.join(root,'lang',c+'.json'))).digest('hex').slice(0,8),'EW_LANG_V '+c+' = the pack hash');

console.log('\n'+pass+' passed');
