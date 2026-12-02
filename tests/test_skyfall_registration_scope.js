'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=src.includes('function skyViewer(')?src.indexOf('function skyViewer('):src.indexOf('async function skyStatus('),b=src.indexOf('/* v802 - MOVE THE WHOLE TOWER',a);
assert(a>=0&&b>a);
const calls=[],messages=[];let draws=0;
const c=vm.createContext({ACC:{id:1,token:'a'},G:{guild:{id:10}},state:'guild',guildTab:'war',SKY:{st:null},
  api:(...args)=>new Promise(done=>calls.push({args,done})),renderGuild(){draws++;},
  t:k=>k,ewT:k=>k,escapeHTML:x=>x,langMsg:x=>x,statusIcon:()=>'',bannerMsg:m=>messages.push(m)});
vm.runInContext(src.slice(a,b),c);
(async()=>{
  const old=c.skyRegister();
  const repeated=c.skyRegister();
  assert.equal(calls.length,1,'a duplicate click must not send a second registration');
  c.G.guild={id:11}; calls.shift().done({ok:true,powerPool:500}); await old; await repeated;
  assert.equal(messages.length,0); assert.equal(calls.length,0); assert.equal(draws,0);
  const lost=c.skyRegister(); calls.shift().done(null); await lost;
  assert.deepEqual(messages,['net.connection_lost']); assert.equal(draws,0);
  const late=c.skyRegister(); calls.shift().done({ok:true,powerPool:300}); await new Promise(setImmediate);
  c.ACC={id:2,token:'b'}; const marker={enabled:true,member:'new'};c.SKY.st=marker;
  calls.shift().done({enabled:true,member:'old'}); await late;
  assert.equal(c.SKY.st,marker); assert.equal(draws,0);
  const active=c.skyRegister(); calls.shift().done({ok:true,powerPool:100}); await new Promise(setImmediate);
  const status={enabled:true,registered:true};calls.shift().done(status); await active;
  assert.equal(c.SKY.st,status);assert.equal(draws,1);
  console.log('Skyfall sign-up guards repeated clicks, transport loss and stale guild/account results');
})().catch(e=>{console.error(e);process.exitCode=1;});
