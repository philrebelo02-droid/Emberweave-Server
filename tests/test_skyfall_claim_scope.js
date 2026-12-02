'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('async function skyClaim('),b=html.indexOf('/* v267 (80/20',a);assert(a>=0&&b>a);
const calls=[],messages=[];let draws=0,reads=0,saves=0;
const c=vm.createContext({ACC:{id:'one',token:'old',coins:20},G:{arenaCoins:20},state:'guild',guildTab:'war',
  apiOnce:(...r)=>new Promise(resolve=>calls.push({r,resolve})),skyStatus:async()=>{reads++;},renderGuild(){draws++;},
  saveGLocalOnly(){saves++;},updateHubChrome(){},uiIcon:()=>'',t:k=>k,escapeHTML:x=>x,langMsg:x=>x,bannerMsg:m=>messages.push(m)});
vm.runInContext(html.slice(a,b),c);
(async()=>{
  const old=c.skyClaim();c.ACC.id='two';c.ACC.token='new';calls[0].resolve({ok:true,amount:50,coins:70});await old;
  assert.equal(messages.length,0,'a claim from another account cannot appear here');assert.equal(draws,0);
  const claim=c.skyClaim();c.state='home';calls[1].resolve({ok:true,amount:3,coins:23});await claim;
  assert.equal(c.G.arenaCoins,23,'credit the actual wallet reported by the server');assert.equal(saves,1);assert.equal(reads,0);assert.equal(draws,0);
  assert.equal(typeof calls[1].r[3],'function');
  c.state='guild';const live=c.skyClaim();calls[2].resolve({ok:false,error:'Already claimed.'});await live;
  assert.equal(reads,1);assert.equal(draws,1);
  console.log('Skyfall reward receipts update only the claiming wallet and never reopen a departed screen');
})().catch(e=>{console.error(e);process.exitCode=1;});
