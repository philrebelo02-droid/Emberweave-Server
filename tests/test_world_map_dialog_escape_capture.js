'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_DIALOG_ESC_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const begin=page.indexOf('const KB={ steps:0 };'),end=page.indexOf("wireTap(document.getElementById('profileBtn')",begin);
assert(begin>=0&&end>begin);
let capture, closed, stepped, prevented, stopped;
const ctx=vm.createContext({
  ACC:{token:'signed-in'},state:'world',_popout:null,authGateOpen:()=>false,kbTyping:()=>false,kbOverlays:()=>[],
  document:{body:{childElementCount:1}},
  window:{addEventListener(name,fn,options){assert.equal(name,'keydown');assert(options.capture);capture=fn;}},
  kbBackTarget(){return closed<2?{fn:()=>closed++}:null;},
  kbStep(){stepped++;return {fn(){}};}
});
vm.runInContext(page.slice(begin,end),ctx);
function press(key,dialog){
  closed=stepped=prevented=stopped=0;
  const target={closest(selector){
    if(dialog.startsWith('hero-')&&selector==='#heroList .ewDD') return {querySelector:()=>dialog==='hero-open'?{}:null};
    return dialog&&selector.includes('#'+dialog)?{id:dialog}:null;
  }};
  capture({key,target,preventDefault(){prevented++;},stopPropagation(){stopped++;}});
  return [closed,stepped,prevented,stopped];
}
for(const dialog of ['mapMineSearch','mapCoordSearch']){
  assert.deepEqual(press('Escape',dialog),[0,0,0,0],
    'global capture must leave Escape to the focused map dialog instead of leaving the map');
  assert.deepEqual(press('Backspace',dialog),[0,1,1,1],'Backspace keeps its existing global single-step behavior');
}
assert.deepEqual(press('Escape',''),[2,0,1,1],'Escape outside the dialogs still backs out to the hub');
assert.deepEqual(press('Escape','hero-open'),[0,0,0,0],'open Heroes filter handles Escape first');
assert.deepEqual(press('Escape','hero-closed'),[2,0,1,1],'closed Heroes filter leaves global Escape alone');
assert.deepEqual(press('Backspace','hero-open'),[0,1,1,1],'Heroes filter does not intercept global Backspace');
console.log('Map search Escape reaches its own dialog before global Back acts');
