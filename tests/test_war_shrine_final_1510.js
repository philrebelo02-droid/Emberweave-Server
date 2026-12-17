'use strict';
// v1510 War Shrine finished (Phil 8 Dec 22:00: "war shrin and embassy system needs to be implemented and working"):
// every one of the 162 upgrades does something on the World Map; the 15 that had nothing to act on use World Map effects
// (PROPOSALS for Phil); every effect has player text the screen shows; the two new effects (Diplomatic Credentials from guild
// mines, Embassy guard build points) are read by the server; the town has a War Shrine button and screen.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const W=require(path.join(root,'server','war-shrine.js')), GB=require(path.join(root,'server','guild-buildings.js'));
let P=0; const ok=(c,n)=>{assert.ok(c,n);P++;console.log('  ok   '+n);};
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8'), html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
// 1. every upgrade works and says what it does
ok(W.NODES.length===163&&W.NODES.every(n=>n.wired),'all 163 War Shrine upgrades use effects the game runs ('+W.NODES.filter(n=>n.wired).length+' wired)');
{ const miss=[]; for(const n of W.NODES) for(const [k] of n.fx) if(!W.FX_TEXT[k]) miss.push(n.name+':'+k);
  ok(miss.length===0,'every effect has player text'+(miss.length?' (missing '+miss.join(', ')+')':'')); }
{ const t=W.TREE.nodes; ok(t.length===163&&t.every(n=>n.text&&n.cost>0&&Array.isArray(n.needs)),'the tree sent to the game carries each upgrade\'s text, cost and needs');
  ok(W.fxText('credPct',10)==='+10% Diplomatic Credentials from guild mines'&&W.fxText('guardBuildPct',15)==='+15% build points from your Embassy guards','the two new effects read plainly');
  ok(!t.some(n=>/academy|research|monster/i.test(n.text)),'no upgrade promises Academy, research or monster effects (World Map only)'); }
// 2. the replacement table (old -> new); names and places kept
const NEW={f_quarryworks:['gatherPct',5],f_treasury:['vaultPct',10],f_monsterbounty:['mine:atkApPct',10],f_scholar:['credPct',10],f_oresense:['rich8Pct',10],
  f_overseer:['gatherPct',10],f_ironcladcarts:['mine:hpPct',15],f_mourningbell:['tearsDefPct',15],f_archive:['credPct',15],f_royalmint:['haulPct',15],
  f_bountyhunter:['mine:atkApPct',20],f_grandacademy:['credPct',20],f_goldenage:['haulPct',25],u_garrisonhall:['guardBuildPct',15],u_ghostroad:['returnMarchPct',4]};
for(const [id,[k,v]] of Object.entries(NEW)){ const n=W.BY_ID[id]; ok(n&&n.fx.length===1&&n.fx[0][0]===k&&n.fx[0][1]===v&&n.wired,n.name+' -> '+W.fxText(k,v)); }
// 3. they count in the game
{ const s=W.fresh(); s.r.f_monsterbounty=1; s.r.f_ironcladcarts=5;
  const mine=W.fightAdd(s,'Mage','mine'), pvp=W.fightAdd(s,'Mage','pvp');
  ok(mine.atkPct===10&&mine.hpPct===15&&pvp.atkPct===0&&pvp.hpPct===0,'Monster Bounty / Ironclad Carts count in mine fights only (+10% AD/AP, +15% health)'); }
{ const s=W.fresh(); s.r.f_scholar=5; s.r.f_archive=5; s.r.f_grandacademy=5; s.r.u_garrisonhall=5; s.r.u_ghostroad=5;
  ok(W.pct(s,'credPct')===45&&W.pct(s,'guardBuildPct')===15&&W.pct(s,'returnMarchPct')===4,'credentials +45%, guard build points +15%, trip home -4% at max (v1559: Ghost Road 20 -> 4)');
  s.dimUntil=Date.now()+60000; ok(W.pct(s,'credPct')===22.5,'a dimmed Shrine Flame halves them too'); }
ok(GB.lineRate({power:100000})===GB.lineRate({power:100000,boost:0})&&GB.lineRate({power:100000,boost:15})===Math.floor(GB.lineRate({power:100000})*1.15+1e-9)||GB.lineRate({power:100000,boost:15})===Math.floor(100000*GB.BUILD_PER_POWER_HOUR*1.15),
  'a guard team sent with Garrison Hall earns +15% build points an hour ('+GB.lineRate({power:100000})+' -> '+GB.lineRate({power:100000,boost:15})+')');
ok(/boost:WAR_SHRINE\.pct\(shrineOf\(me\),'guardBuildPct'\)/.test(srv),'server: a guard team stores its sender\'s Garrison Hall boost');
ok(/WAR_SHRINE\.pct\(shrineOf\(me\),'credPct',now\)/.test(srv)&&/L\.credFrac=/.test(srv),'server: a guild mine haul adds the Shrine\'s credential bonus (the part under 1 carries over)');
{ // the carry: 5 hauls of a level-1 guild mine (1 credential each) with +45% pay 7 (1.45 x 5 = 7.25)
  let frac=0, tot=0; for(let i=0;i<5;i++){ let cr=GB.credentialsFor(1); const x=cr*45/100+frac, w=Math.floor(x+1e-9); frac=Math.round((x-w)*1000)/1000; cr+=w; tot+=cr; }
  ok(tot===7,'with +45%, five 1-credential hauls pay 7 credentials, not 5'); }
// 4. the town has the War Shrine button and the screen
ok(/\{nav:'shrine',\s+label:t\('shrine\.title'\)[^}]*shrine:true, \.\.\.lk\(65\)\}/.test(html)&&JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8'))['shrine.title']==='War Shrine','the town has a War Shrine plate (locked until commander 65; v1511: named in the player\'s language)');
ok(/else if\(h\.shrine&&clickable\)\{ hit\.onclick=\(\)=>openShrine\(\); \}/.test(html)&&/async function openShrine\(\)\{/.test(html),'tapping it opens the War Shrine screen');
ok(/api\('\/api\/shrine','GET'\)/.test(html)&&/api\('\/api\/shrine\/learn','POST',\{node:id,requestId:uid8\(\)\}\)/.test(html),'the screen reads the Shrine and buys through the server');
ok(fs.existsSync(path.join(root,'assets','img','ui','enemies-tears-64.png')),'the Tears of Blood icon ships with the game');
// 5. players see what the Shrine paid them
ok(/tears:march\.tears\|\|0,goldenHaul:!!march\.goldenHaul,harvestMoon:!!march\.harvestMoon/.test(srv),'a mine haul reply says the Tears, Golden Haul and Harvest Moon it paid');
ok((html.match(/\+wsHaulExtras\(r\)\)/g)||[]).length===2,'both mine reports show the Shrine extras (Tears, credentials, double hauls)');
ok(/\+tearsL\+(flameL\+)?recap\+atks/.test(html)&&/Tears of Blood for the War Shrine/.test(html),'a castle fight result shows the Tears of Blood it paid');
console.log(P+' checks passed');
