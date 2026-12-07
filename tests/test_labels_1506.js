// v1506 smoothness batch (Phil 7 Dec: "even more smooth").
// 1) Kimi TWO-WAY LABEL first 25: a battle word and its title/list twin now read the same in every language.
//    Every decided row is checked in the shipped pack AND in its source file (so a pack rebuild keeps it).
//    Focus stays two words on purpose (equip slot vs Gauntlet boon) - it is checked to be NOT unified.
// 2) Ember LANGUAGE SWITCH: the Skyfall hub rebuilds its title, Close and tabs after a language change or when the battle ends.
const fs=require('fs'), path=require('path');
const ROOT=path.join(__dirname,'..'), src=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8');
let P=0,F=0; const ck=(n,c,x)=>{ if(c){P++;console.log('  ok   '+n);} else {F++;console.log('  FAIL '+n+(x?' - '+x:''));} };
const J=p=>JSON.parse(fs.readFileSync(path.join(ROOT,p),'utf8'));
const srcHas=(dir,k,v)=>{ const d=path.join(ROOT,dir); return fs.existsSync(d)&&fs.readdirSync(d).filter(f=>f.endsWith('.json')).some(f=>{ try{ return J(path.join(dir,f))[k]===v; }catch(e){ return false; } }); };
// [lang, side, key (ui key or content template), new]
const ROWS=[
 ['es','c','ABSORB','ABSORBE'],['fr','c','ABSORB','ABSORBE'],['pt-BR','c','ABSORB','ABSORVE'],['id','c','ABSORB','SERAP'],
 ['pt-BR','c','ASLEEP','DORMINDO'],['zh-Hans','c','ASLEEP','睡眠'],['de','c','BLOCK','BLOCK'],['nl','c','BLOCK','BLOK'],
 ['es','u','fx2.bone_chant','CANTO DE HUESOS'],['fr','u','fx2.bone_chant','CHANT DES OS'],['ko','u','fx2.bone_chant','뼈의 주문'],
 ['nl','u','fx2.bone_chant','BEENDERENZANG'],['zh-Hans','u','fx2.bone_chant','骨灵吟唱'],['zh-Hant','u','fx2.bone_chant','骨靈吟唱'],
 ['ja','u','fx2.encased','封じ込め'],['tr','u','fx2.errata','DÜZELTMELER'],['ja','u','fx2.feed_them','餌をやれ'],
 ['tr','u','swarm.aura_frost_nova_name','Don Novası'],['tr','c','CRESCENDO','KREŞENDO'],['de','c','DEBT CALLED IN','SCHULD EINGEFORDERT'],
 ['es','c','FINAL EXPEDITION','ÚLTIMA EXPEDICIÓN'],['ja','c','First Blood','初陣'],['ru','c','Frost Nova','Морозная волна'],['tr','c','GONE','YOK OLDU']];
for(const [c,side,k,v] of ROWS){
  const pack=side==='u'?J('lang/'+c+'.json'):J('lang/'+c+'.content.json');
  const ok=pack[k]===v, so=srcHas(side==='u'?'tools/lang/tr/'+c:'tools/lang/content/'+c,k,v);
  ck(c+' '+k+' reads "'+v+'" in the pack and its source', ok&&so, 'pack='+pack[k]+' src='+so);
}
// each changed ui twin now matches its content twin
for(const [c,k,eng] of [['es','fx2.bone_chant','BONE CHANT'],['ja','fx2.encased','ENCASED'],['tr','fx2.errata','ERRATA'],['es','fx2.absorb','ABSORB'],['de','fx2.block','BLOCK']]){
  const u=J('lang/'+c+'.json')[k], co=J('lang/'+c+'.content.json')[eng];
  ck(c+' '+eng+': battle word and title word agree', u&&u===co, u+' vs '+co);
}
{ const u=J('lang/fr.json')['gear.slot_focus'], co=J('lang/fr.content.json')['Focus'];
  ck('Focus keeps two words (equip slot vs Gauntlet boon) - not unified', u&&co&&u!==co, u+' / '+co); }
// the pack hashes the page asks for match the files (a stale hash serves an old cached pack)
{ const crypto=require('crypto'), h=s=>crypto.createHash('sha1').update(s).digest('hex').slice(0,8);
  const V=JSON.parse(src.match(/const EW_LANG_V=(\{[^}]*\});/)[1]), CV=JSON.parse(src.match(/const EW_LANG_CV=(\{[^}]*\});/)[1]);
  const bad=[];
  for(const c of Object.keys(V)) if(c!=='en'&&h(fs.readFileSync(path.join(ROOT,'lang',c+'.json')))!==V[c]) bad.push(c);
  for(const c of Object.keys(CV)){ const f=path.join(ROOT,'lang',(c==='qps'?'en-XA':c)+'.content.json'); if(h(fs.readFileSync(f))!==CV[c]) bad.push(c+'.content'); }
  ck('every pack hash in the page matches its file', !bad.length, bad.join(',')); }
ck('Skyfall hub shell key includes the language and the battle state', src.includes("const shellKey=(LANE===null?'all':LANE)+'|'+tab+'|'+LANG.cur+'|'+(live?1:0);"));
console.log('test_labels_1506.js: '+P+' passed, '+F+' failed'); process.exit(F?1:0);
