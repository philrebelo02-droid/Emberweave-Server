'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('async function raidLaunch('),b=html.indexOf('/* The damage this fight',a);assert(a>=0&&b>a);
let starts=0,adopted=0;const calls=[];
const c=vm.createContext({ACC:{id:'one',token:'old'},G:{guild:{id:'guild-one'}},state:'menu',CUR:{mode:'graid'},TEAM_SIZE:5,
  _startCtx:()=> 'graid:line',squadFor:()=>['hero'],apiOnce:(...q)=>new Promise(resolve=>calls.push({q,resolve})),
  startBattle(){starts++;},graidAdopt(){adopted++;},bannerMsg(){},t:k=>k,langMsg:s=>s,escapeHTML:s=>s});
vm.runInContext(html.slice(a,b),c);
const fixture={ok:true,raid:{attemptsLeft:1},attemptId:'a',boss:{key:'boss',hp:100},seed:4};
(async()=>{
  const old=c.raidLaunch(); c.ACC.id='two'; c.ACC.token='new'; c.G.guild={id:'guild-two'};
  calls[0].resolve(fixture);await old;
  assert.equal(starts,0,'old raid start must not enter the switched account fight');assert.equal(adopted,0);
  const left=c.raidLaunch();c.state='guild';calls[1].resolve(fixture);await left;assert.equal(starts,0);
  c.state='menu';const paid=c.raidLaunch();assert.equal(typeof calls[2].q[3],'function');calls[2].resolve(fixture);await paid;
  assert.equal(starts,1);assert.equal(c.CUR.attemptId,'a');assert.equal(adopted,1);
  console.log('Guild Raid start and guarded retries stay with the initiating player, guild and squad screen');
})().catch(e=>{console.error(e);process.exitCode=1;});
