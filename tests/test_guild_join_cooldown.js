'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const source=fs.readFileSync(process.argv[2]||'server.js','utf8');
const H=3600000; let now=50*H;
const member={id:'p',name:'Player'},leader={id:'l',guildId:'g'},g={id:'g',members:['l'],reqs:[],log:[],memberRank:{}};
const c=vm.createContext({Date:{now:()=>now},DB:{users:{p:member}},send:(_r,status,r)=>({status,...r}),gCap:()=>30,
  guildView:()=>({}),guildRanksEnsure(){},warPoolForget(){},writeDB(){},ensureLedger:()=>({}),ledPlayerLevel:()=>20,findGuild:()=>g});
function cut(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+1);assert(i>=0&&j>i);return source.slice(i,j);}
const helpers=source.includes('function guildJoinTimes(')?cut('function guildJoinTimes(','function _adoptUser('):'';
const approval=cut("    if(p==='/api/guild/approve'){ const tid", "    if(p==='/api/guild/deny')");
const request=cut("    if(p==='/api/guild/request'){ if", "    if(p==='/api/guild/cancelRequest'){ const g");
vm.runInContext(helpers+`\nfunction route(p,b,me,g){ const res={}; const myGuild=()=>me.guildId; ${request}${approval}}`,c);
const req=()=>c.route('/api/guild/request',{guildId:'g'},member,g);
const approve=()=>c.route('/api/guild/approve',{id:'p'},leader,g);
const leave=()=>{delete member.guildId;g.members=g.members.filter(id=>id!=='p');};
for(let i=0;i<8;i++){
  assert.equal(req().status,200); assert.equal(approve().status,200); leave(); now+=H;
}
const stop=req(); assert.equal(stop.status,429,'ninth join request must be blocked');
assert.equal(stop.code,'guild_join_cooldown'); assert.equal(stop.retryAt,74*H); assert.equal(stop.retryInMs,16*H);
g.reqs.push({id:'p'}); assert.equal(approve().status,429,'a pending request cannot bypass the cap');
assert.equal(member.guildId,undefined); assert.equal(g.reqs.length,1);
now=74*H-1; assert.equal(approve().status,429);
now++; assert.equal(approve().status,200,'allowed exactly at oldest join + 24h');
assert.equal(member.guildJoinTimes.length,8,'expired history is pruned on successful join');
console.log('Guild join cap counts only successful joins and reopens at the rolling boundary');
