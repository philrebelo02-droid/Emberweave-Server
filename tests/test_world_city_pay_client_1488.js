'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const h=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
assert.match(h,/id='spPay'/);
assert.match(h,/className='sgPay'/);
assert.match(h,/r\.kind==='city-garrison-expired'/);
assert.match(h,/g\.cityBonus\?\.pct/);
assert.match(h,/function mineCityMul\(\)/);
assert.match(h,/function acadShownRate\(lvl\)/);
const packs=JSON.parse(h.match(/const EW_LANG_V=(\{[^\r\n]+\});/)[1]);
const inline=JSON.parse(h.match(/const EW_LANG_EN=(\{[^\r\n]+\});/)[1]);
const keys='hour next returns capital_level academy guild_bonus return_mail return_body'.split(' ').map(x=>'citypay.'+x);
for(const pack of Object.keys(packs)){
  const locale=JSON.parse(fs.readFileSync('lang/'+pack+'.json','utf8'));
  for(const k of keys){
    assert.equal(typeof locale[k],'string',pack+' '+k);
    assert.deepEqual(locale[k].match(/\{[^}]+\}/g),inline[k].match(/\{[^}]+\}/g),pack+' '+k);
  }
}
assert.equal(Object.keys(packs).length,16);
assert.match(h,/en-XA/);
for(const m of h.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(m[1].trim())new vm.Script(m[1]);
console.log('City Pay garrison, Academy, guild, mine and expiry-mail wiring and 16 language packs verified.');
