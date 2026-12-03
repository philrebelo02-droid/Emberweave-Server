'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'),crypto=require('node:crypto');
const h=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8'), code=h.match(/const EW_LANG_V=(\{[^\r\n]+\});/)[1];
const versions=JSON.parse(code), inline=JSON.parse(h.match(/const EW_LANG_EN=(\{[^\r\n]+\});/)[1]);
assert.match(h,/openRallyPicker\('start',\{id:c.id,name:c.name,x:c.x,y:c.y,type:'castle'\}\)/);
assert.match(h,/openRallyPicker\('start',\{id:site.id,name:site.name,x:site.x,y:site.y,type:'city'\}\)/);
assert.match(h,/openRallyPicker\('join',r.target,r.id,r.travelMs\)/);
assert.match(h,/for\(const n of \[5,10,30\]\)s\.add\(new Option/);
assert.match(h,/rally\.travel_time.*fmtDur\(r\.travelMs\)/);
assert.match(h,/function renderGuildRallies/);
assert.match(h,/data-rally-building/);
assert.match(h,/data-rally-tab/);
assert.match(h,/function rallyOpenReport/);
const keys='tab castle started_by power go_target start_hint recent city_taken travel_time lobby rules empty join leave wait minutes departs arrives resolving cancelled victory defeat report failed guild too_far tries full closed unavailable'.split(' ').map(k=>'rally.'+k);
for(const lang of Object.keys(versions)){
  const raw=fs.readFileSync('lang/'+lang+'.json');
  assert.equal(versions[lang],crypto.createHash('sha1').update(raw).digest('hex').slice(0,8),lang+' locale cache hash');
  const json=JSON.parse(raw);
  for(const k of keys){
    assert.equal(typeof json[k],'string',lang+' '+k);
    assert.deepEqual(json[k].match(/\{[^}]+\}/g)?.sort(),inline[k].match(/\{[^}]+\}/g)?.sort(),lang+' '+k);
  }
}
assert.equal(Object.keys(versions).length,16);
assert.match(h,/en-XA/);
for(const m of h.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(m[1].trim())new vm.Script(m[1]);
console.log('Rally entry points, wait choices and 16 locale packs, with en-XA fallback; all inline game scripts parse.');
