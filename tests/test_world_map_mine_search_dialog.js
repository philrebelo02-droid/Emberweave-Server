'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_MINE_DIALOG_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
let focused,active,attached=false,opens=0,closes=0,signedIn=false,status='unavailable';
const requests=[];
const focusable=id=>({id,isConnected:true,focus(){focused=id;active=this;}});
const res=focusable('resource'),lv=focusable('level'),cancel=focusable('cancel'),opener=focusable('mapMineFind');
const list={querySelectorAll:()=>[]};
const retry=focusable('retry');
const elements={'#msRes':res,'#msLv':lv,'#msClose':cancel,'#msList':list,'#msRetry':retry};
const ov={get isConnected(){return attached;},events:{},style:{},querySelector:id=>elements[id],addEventListener(k,fn){this.events[k]=fn;},remove(){attached=false;closes++;}};
const ctx={
  closeCityMenu(){},LANG:{cur:'en'},RES:[],worldMines:()=>[],_mineSearchF:{res:'',lv:0},
  ewT:k=>k,uiIcon:()=>'',mineSignedIn:()=>signedIn,mineSearchRows:()=>[],worldMineFieldState:()=>({status}),
  worldMineFieldCache:()=>({sync:()=>new Promise(resolve=>requests.push(resolve))}),
  document:{get activeElement(){return active;},createElement:()=>ov,getElementById:id=>id===opener.id?opener:id===ov.id&&attached?ov:null,
    body:{appendChild(){attached=true;opens++;}}}
};
vm.createContext(ctx);
vm.runInContext(page.slice(page.indexOf('function openMineSearch('),page.indexOf('function openCoordSearch(')),ctx);
ctx.openMineSearch({detail:0,currentTarget:opener});
assert.equal(focused,'resource');
assert.equal(typeof ov.events.keydown,'function','Find Mines must handle modal keys locally');
ctx.openMineSearch({detail:0,currentTarget:opener});
assert.equal(opens,1,'Find Mines does not stack duplicate dialogs');
assert.match(ov.innerHTML,/role="dialog" aria-modal="true" aria-labelledby="mapMineSearchTitle"/);
function key(k,target,shiftKey=false,extras={}){
  let prevented=false,stopped=false;
  ov.events.keydown({key:k,target,shiftKey,preventDefault(){prevented=true;},stopPropagation(){stopped=true;},...extras});
  return [prevented,stopped];
}
assert.deepEqual(key('Tab',res,true),[true,false]);
assert.equal(focused,'cancel');
assert.deepEqual(key('Tab',cancel),[true,false]);
assert.equal(focused,'resource');
assert.deepEqual(key('Tab',lv),[false,false],'normal filter and result tab order is untouched');
assert.deepEqual(key('Escape',lv,false,{isComposing:true}),[false,false]);
assert.deepEqual(key('Escape',lv),[true,true]);
assert.equal(focused,'mapMineFind');
assert.equal(closes,1,'Escape only closes the Mine Search');
ctx.openMineSearch({detail:1,currentTarget:opener});
assert.equal(focused,'resource','pointer launch also moves focus inside');
cancel.onclick();
assert.equal(focused,'mapMineFind');
(async()=>{
  signedIn=true;
  ctx.openMineSearch({detail:0,currentTarget:opener});
  assert.equal(requests.length,1);
  requests[0]();
  await new Promise(setImmediate);
  assert.equal(retry.hidden,false,'failed initial read offers Retry');
  retry.focus();
  const fail=retry.onclick();
  assert.equal(focused,'cancel','focus stays inside when Retry disappears');
  assert.equal(retry.hidden,true);
  await retry.onclick();
  assert.equal(requests.length,2,'Retry does not start duplicate reads');
  requests[1]();
  await fail;
  assert.equal(focused,'retry','failed retry is immediately usable again');
  const success=retry.onclick();
  status='ready';
  requests[2]();
  await success;
  assert.equal(focused,'resource','successful retry moves focus back to the search filters');
  assert.equal(retry.hidden,true);
  console.log('Find Mines keeps focus inside on Escape and through failed or successful Retry');
})().catch(e=>{console.error(e);process.exitCode=1;});
