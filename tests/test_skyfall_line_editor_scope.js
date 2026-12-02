'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const slice=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const calls=[];let panel=null,draws=0;
const c=vm.createContext({ACC:{id:1,token:'a'},G:{guild:{id:3}},
  api:(...args)=>new Promise(done=>calls.push({args,done})),skyPanelFrame:()=>panel={},
  document:{querySelector:()=>panel},skyTeamRender(){draws++;},t:k=>k,langMsg:x=>x,EW_LANG_EN:{}});
vm.runInContext(slice('function skyViewer()', 'async function skyStatus()')+
  slice('const SKYTEAM=', '/* ------------------------------------------------------------------ drawing */')+
  slice('function skyEditTeamOpen()', '/* ============================ v769'),c);
const buf=vm.runInContext('SKYTEAM',c);
const payload=key=>({ok:true,editable:true,lines:[{heroes:[{key}]}]});
const settle=()=>new Promise(setImmediate);
(async()=>{
  c.skyEditTeamOpen(); const old=calls.shift();
  c.skyEditTeamOpen(); calls.shift().done(payload('current')); await settle();
  assert.equal(buf.lines[0][0],'current');
  const before=draws; old.done(payload('stale')); await settle();
  assert.equal(buf.lines[0][0],'current','closing and reopening must discard the original editor read');
  assert.equal(draws,before);
  buf.dirty=true;
  const save=c.skyTeamSave();const oldSave=calls.shift();
  c.skyEditTeamOpen();calls.shift().done(payload('reopened'));await settle();
  oldSave.done(payload('old save'));await save;
  assert.equal(buf.lines[0][0],'reopened','an earlier save must not replace a reopened editor');
  c.ACC={id:2,token:'b'};buf.dirty=true; await c.skyTeamSave();
  assert.equal(calls.length,0,'the previous account editor must not save to a different account');
  c.skyEditTeamOpen(); calls.shift().done(payload('new owner')); await settle();
  buf.dirty=true;const live=c.skyTeamSave();calls.shift().done(payload('saved'));await live;
  assert.equal(buf.lines[0][0],'saved');assert.equal(buf.dirty,false);assert.equal(buf.saving,false);
  console.log('Skyfall lines only load, save and redraw for the active editor and account');
})().catch(e=>{console.error(e);process.exitCode=1;});
