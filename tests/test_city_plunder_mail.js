'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const start=html.indexOf('function pvpPlunderLine('),end=html.indexOf('function addOutgoingRaidMail(',start);
assert(start>=0&&end>start,'localized plunder must render from the structured report');
const RES=[['iron','','Emberite'],['crystal','','Voidglass'],['silver','','Starsilver'],['coal','','Cinderwood']];
const variants=JSON.parse(html.match(/const EW_LANG_V=(\{[^\r\n]+\});/)[1]), lang={};
for(const [id,hash] of Object.entries(variants)){
  const bytes=fs.readFileSync('lang/'+id+'.json'), dictionary=JSON.parse(bytes);
  assert.equal(crypto.createHash('sha1').update(bytes).digest('hex').slice(0,8),hash,id);
  for(const k of ['march.plunder_gained','march.plunder_lost']) assert(dictionary[k]?.includes('{items}'),id+' '+k);
  lang[id]=dictionary;
}
const c=vm.createContext({RES,LANG:{cur:'en'},ewT:(k,v)=>lang[c.LANG.cur]?.[k]?.replace(/\{(\w+)\}/g,(_,x)=>v?.[x]??'')||k});
vm.runInContext(html.slice(start,end),c);
const stock={iron:120,crystal:40,silver:0,coal:8}, a={kind:'attack-report',to:'B',won:true,loot:{gold:400,guildCoins:40,plunder:stock}}, d={from:'A',won:true,plunder:stock};
assert.match(c.pvpReportMail(a).body,/Plundered: 120 Emberite, 40 Voidglass, and 8 Cinderwood/);
assert.match(c.pvpReportMail(d).body,/Lost to plunder: 120 Emberite/);
assert(!c.pvpReportMail({...a,loot:{gold:0}}).body.includes('Plundered'));
assert.deepEqual(c.pvpReportTextSource(a).loot.plunder,stock);
assert.deepEqual(c.pvpReportTextSource(d).plunder,stock);
c.LANG.cur='es';
assert.match(c.pvpReportMail(c.pvpReportTextSource(a)).body,/Saqueado: 120 Emberite, 40 Voidglass y 8 Cinderwood/);
assert.match(c.pvpReportMail(c.pvpReportTextSource(d)).body,/Perdido en el saqueo/);
console.log('Plunder gained and lost render for both sides and old reopen data survives a language switch');
