// v1508 (Kimi QA of Phil 7 Dec "Attacking player castles should be only giving resources"): with no gold from a player castle the
// result card no longer says "Daily loot cap reached" (only a bot castle can hit a gold cap) and shows the minerals taken; the attack
// mail no longer says "brought home 0 gold".
const fs=require('fs'), path=require('path');
const src=fs.readFileSync(path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
let P=0,F=0; const ck=(n,c,x)=>{ if(c){P++;console.log('  ok   '+n);} else {F++;console.log('  FAIL '+n+(x?' - '+x:''));} };
// the mail body, run as written
const a=src.indexOf('function pvpReportMail(r){'), b=src.indexOf("  if(r.kind==='war-declared')",a);
const head=src.slice(a,b)+'}';
const T={'march.broke_wall_gold':'GOLD {gold}','march.broke_wall_coins':'COINS {gold} {coins}','march.broke_their_wall':'BROKE+LOOT','march.no_loot':'NOLOOT {name}',
  'march.defenders_held':'HELD','march.victory_vs':'V {name}','march.defeat_vs':'D {name}','bld.witches_hut':'Hut','march.plunder_gained':'Plundered: {items}'};
const ewT=(k,o)=>String(T[k]||k).replace(/\{(\w+)\}/g,(m,n)=>o&&o[n]!=null?o[n]:m);
const mk=new Function('ewT','LANG','pvpPlunderLine','skyfallSeasonMail','rallyLootText','rallyPowerText',head+'\nreturn pvpReportMail;');
const mail=mk(ewT,{cur:'en'},(p)=>p&&Object.values(p).some(n=>n>0)?'\nPLUNDER':'',()=>null,()=>'',()=>'');
const m1=mail({kind:'attack-report',won:true,to:'Rival',loot:{gold:0,guildCoins:0,plunder:{iron:40,crystal:0,silver:0,coal:10}}});
ck('player castle win with minerals: no gold line, the plunder line', !/GOLD/.test(m1.body)&&/BROKE\+LOOT/.test(m1.body)&&/PLUNDER/.test(m1.body), m1.body);
const m2=mail({kind:'attack-report',won:true,to:'Rival',loot:{gold:0,guildCoins:0}});
ck('player castle win with nothing to take: "no loot", never "0 gold"', /NOLOOT Rival/.test(m2.body)&&!/GOLD/.test(m2.body), m2.body);
const m3=mail({kind:'attack-report',won:true,to:'Bot',loot:{gold:350,guildCoins:0}});
ck('CONTROL: a bot castle gold win keeps its gold line', /GOLD \{i:h:gold\} 350/.test(m3.body), m3.body);
// the result card
ck('result card: the cap line only for a bot castle', src.includes("(V&&String(CUR.tId||'').startsWith('bot_')?`<div style=\"color:#8b98a9\">${ewT('result.loot_cap_reached')}</div>`:'')"));
ck('result card: the minerals taken are shown with their translated names', src.includes("RES.filter(([k])=>V.loot.plunder[k]>0).map(([k])=>`<span class=\"coins\" title=\"${escapeHTML(ewT('res.'+k))}\">${resIconHtml(k,18)} +${V.loot.plunder[k]}</span>`)"));
console.log(`\ntest_castle_loot_text_1508: ${P} passed, ${F} failed`); process.exit(F?1:0);
