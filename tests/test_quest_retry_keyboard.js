'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.QUEST_RETRY_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const start=page.indexOf('function loadQuestEntries('),end=page.indexOf('function renderQuests()',start);
assert(start>=0&&end>start,'quest retry must own its pending view');
const requests=[], status={textContent:''};
let retry, bodyReads=0, panelFocus=0;
const document={body:{},activeElement:null,getElementById:()=>panel};
const panel={
  tabIndex:undefined,
  set innerHTML(s){
    retry=s.includes('id="questRetry"')?{attrs:{},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];}}:null;
    if(retry) status.textContent='net.connection_lost';
  },
  querySelector:s=>s==='#questRetry'?retry:status,
  focus(o){assert.equal(o.preventScroll,true);assert.equal(this.tabIndex,-1);panelFocus++;document.activeElement=this;}
};
const ctx=vm.createContext({
  ACC:{token:'account-a'},document,state:'quest',_questStateReady:false,t:k=>k,
  questStateSync(force){assert(force);return new Promise(resolve=>requests.push(resolve));},
  renderQuests(){bodyReads++; retry=null; document.activeElement=document.body;}
});
vm.runInContext(page.slice(start,end),ctx);
const flush=()=>new Promise(setImmediate);
(async()=>{
  ctx.loadQuestEntries(panel);
  assert.equal(requests.length,1);
  requests[0](); await flush();
  assert.equal(typeof retry.onclick,'function');
  const same=retry; document.activeElement=retry;
  retry.onclick(); retry.onclick();
  assert.equal(requests.length,2);
  assert.equal(same.attrs['aria-disabled'],'true');
  assert.equal(status.textContent,'quest2.syncing');
  requests[1](); await flush();
  assert.equal(document.activeElement,same,'failure keeps the focused Retry control mounted');
  assert.equal(retry,same);
  assert(!('aria-disabled' in retry.attrs));
  assert.equal(status.textContent,'net.connection_lost');
  retry.onclick(); ctx._questStateReady=true; requests[2](); await flush();
  assert.equal(bodyReads,1); assert.equal(panelFocus,1);
  assert.equal(document.activeElement,panel);
  ctx._questStateReady=false;
  ctx.loadQuestEntries(panel);
  ctx.ACC.token='account-b'; ctx._questStateReady=true;
  requests[3](); await flush();
  assert.equal(bodyReads,1,'late earlier-account read does not redraw the quest view');
  console.log('Quest load retries keep keyboard focus and block duplicate or stale callbacks');
})().catch(e=>{console.error(e);process.exitCode=1;});
