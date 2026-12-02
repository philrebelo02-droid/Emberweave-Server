'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(process.argv[2]||path.join(root,'emberweave-heroes.html'),'utf8');
const start=html.indexOf('function renderSettings(){');
const form=html.slice(start,html.indexOf('  const rpSend=',start));
assert(start>=0&&form.length>0);
const labels={acRCode:'auth2.code6',acgName:'set.username',acDelConf:'set2.type_delete',fgName:'set.username',fgCode:'auth2.code6',acUser:'set.username'};
for(const [id,key] of Object.entries(labels)){
  const inputs=form.match(new RegExp('<input id="'+id+'"[^>]*>','g'))||[];
  assert.equal(inputs.length,1,id+' should refer to one Settings field');
  assert(inputs[0].includes('aria-label="${escapeHTML(t(\''+key+'\'))}"'),id+' needs a translated accessible name');
}
const codes=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
for(const lang of codes){
  const pack=JSON.parse(fs.readFileSync(path.join(root,'lang',lang+'.json'),'utf8'));
  for(const key of new Set(Object.values(labels)))
    assert(typeof pack[key]==='string'&&pack[key].trim(),lang+' needs non-empty '+key);
}
console.log('Six Settings account fields have accessible names in all 16 language packs');
