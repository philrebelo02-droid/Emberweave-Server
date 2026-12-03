'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const h=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8'), code=h.match(/const EW_LANG_V=(\{[^\r\n]+\});/)[1];
const versions=JSON.parse(code), inline=JSON.parse(h.match(/const EW_LANG_EN=(\{[^\r\n]+\});/)[1]);
assert.match(h,/openRallyPicker\('start',\{id:c.id,name:c.name,x:c.x,y:c.y,type:'castle'\}\)/);
assert.match(h,/openRallyPicker\('start',\{id:site.id,name:site.name,x:site.x,y:site.y,type:'city'\}\)/);
assert.match(h,/openRallyPicker\('join',r.target,r.id\)/);
assert.match(h,/for\(const n of \[5,10,30\]\)s\.add\(new Option/);
assert.match(h,/rally\.travel_time.*fmtDur\(r\.travelMs\)/);
const keys='travel_time lobby rules empty join leave wait minutes departs arrives resolving cancelled victory defeat report failed guild too_far tries full closed unavailable'.split(' ').map(k=>'rally.'+k);
for(const lang of Object.keys(versions)){
  const json=JSON.parse(fs.readFileSync('lang/'+lang+'.json','utf8'));
  for(const k of keys){
    assert.equal(typeof json[k],'string',lang+' '+k);
    assert.deepEqual(json[k].match(/\{[^}]+\}/g),inline[k].match(/\{[^}]+\}/g),lang+' '+k);
  }
}
assert.equal(Object.keys(versions).length,16);
assert.match(h,/en-XA/);
for(const m of h.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(m[1].trim())new vm.Script(m[1]);
console.log('Rally entry points, wait choices and 16 locale packs, with en-XA fallback; all inline game scripts parse.');
