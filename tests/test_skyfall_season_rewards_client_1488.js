'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const h=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
for(const hook of [/function adoptSkyfallAcademy\(/,/function skyfallBoostCaption\(/,/pfSkyfallTitle/,/function .*Skyfall.*\(/,/'skyfall-season'/,/skyreward\.summary/,/en-XA/])assert.match(h,hook);
const packs=JSON.parse(h.match(/const EW_LANG_V=(\{[^\r\n]+\});/)[1]);
const inline=JSON.parse(h.match(/const EW_LANG_EN=(\{[^\r\n]+\});/)[1]);
const keys='source subject summary champion finalist semi quarter round16 boost minerals title'.split(' ').map(x=>'skyreward.'+x);
const slots=s=>(s.match(/\{[^}]+\}/g)||[]).sort();
assert.equal(Object.keys(packs).length,16);
for(const pack of Object.keys(packs)){
  const bytes=fs.readFileSync('lang/'+pack+'.json'),locale=JSON.parse(bytes);
  for(const k of keys){
    assert.equal(typeof locale[k],'string',pack+' '+k);
    assert.ok(locale[k].trim(),pack+' '+k);
    assert.deepEqual(slots(locale[k]),slots(inline[k]),pack+' '+k);
    if(pack==='en')assert.equal(locale[k],inline[k]);
  }
}
for(const m of h.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(m[1].trim())new vm.Script(m[1]);
console.log('Skyfall localization, mail, title, boost and inline syntax verified.');
