'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('emberweave-heroes.html','utf8');
const start=html.indexOf('function renderGuildLobby('),end=html.indexOf('function escapeHTML(',start);
assert(start>=0&&end>start);
const list={isConnected:true,contains:()=>true,querySelectorAll:()=>[button]}, label={};
const button={dataset:{req:'guild',full:'false'},classList:{add(){}}}, els={'#gJoinCooldown':label,'#gJoinList':list};
let now=10000, nextTick, cleared=0, posts=0;
const c=vm.createContext({ACC:{token:'a'},Date:{now:()=>now},t:k=>k,ewT:(k,v)=>k+' '+v.t,fmtDur:n=>Math.ceil(n/1000),
  escapeHTML:s=>s,api:async(url,method)=>method==='GET'?{guilds:[{id:'guild',name:'Guild',leaderName:'Head',count:1,cap:30}],joinCooldown:{retryInMs:2500}}:(posts++,{ok:true}),
  setInterval:fn=>{nextTick=fn;return 1;},clearInterval:()=>cleared++,uiIcon:()=>''});
const root={querySelector:k=>(els[k]??={value:''})};
vm.runInContext(html.slice(start,end),c);
(async()=>{
  c.renderGuildLobby(root);await new Promise(setImmediate);
  assert.equal(label.hidden,false);assert.match(label.textContent,/guild.join_cooldown 3/);assert.equal(button.disabled,true);
  await button.onclick();assert.equal(posts,0);
  now+=1500;nextTick();assert.match(label.textContent,/guild.join_cooldown 1/);
  now+=1000;nextTick();assert.equal(label.hidden,true);assert.equal(button.disabled,false);assert.equal(cleared,1);
  await button.onclick();assert.equal(posts,1);
  const languages=Object.keys(JSON.parse(html.match(/const EW_LANG_V=(\{[^\r\n]+\});/)[1]));
  for(const l of languages){const d=JSON.parse(fs.readFileSync(`lang/${l}.json`)); for(const k of ['guild.join_cooldown','guild.applicant_join_cooldown'])assert.match(d[k],/\{t\}/);}
  console.log('Guild join countdown ticks, blocks requests, re-enables at expiry, and is translated');
})().catch(e=>{console.error(e);process.exitCode=1;});
