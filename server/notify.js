'use strict';
/* vNEXT NOTIFICATIONS (Phil 12 Dec 2026): "we need to add a notification system that can be toggled on and off, and put it in settings -
   attacked by a player (world map) - dropped in rank (arena) - guild started a monster rally (world map) - a player whispered you"
   + (same day) "a new day has started".
   One place decides who hears about what:
     - each player's choices live on the account (u.notify: on + one switch per kind, all ON by default) and are checked HERE, at send
       time, so a switch turned off is never sent to;
     - a player with the game open and on screen gets an in-game toast over the socket ({t:'notify'}); otherwise a phone notification
       (Web Push, server/web-push.js) to every device the player turned phone notifications on for;
     - bursts are folded: attacks inside a minute -> "3 attacks on your castle"; Arena drops -> the latest rank, at most one per 10 min;
       a Group Attack once per 2 min; whispers inside a minute -> one. The first of a burst goes out at once, the rest as one summary;
     - a notification only names the event: never a whisper's words, never a report's numbers.
   NOTIFY=0 in the env turns all of it off (no toast, no push, the Settings tab says so) without a deploy. */
const WEBPUSH=require('./web-push.js');

const KINDS=Object.freeze(['attack','rank','rally','whisper','newday']);
const DEFAULT_WINDOWS={attack:60000,rank:600000,rally:120000,whisper:60000,newday:0};
const TTL={attack:3600,rank:3600,rally:1800,whisper:21600,newday:21600};
const URGENCY={attack:'high',rank:'normal',rally:'high',whisper:'high',newday:'normal'};
const MAX_SUBS=5;

function prefsOf(u){ const n=(u&&u.notify&&typeof u.notify==='object')?u.notify:{}; const o={on:n.on!==false};
  for(const k of KINDS) o[k]=n[k]!==false; return o; }
/* only known switches, only booleans; anything else is ignored (a crafted body cannot add fields) */
function prefsClean(cur,body){ const o=Object.assign({},cur); if(!body||typeof body!=='object') return o;
  for(const k of ['on'].concat(KINDS)) if(Object.prototype.hasOwnProperty.call(body,k)&&typeof body[k]==='boolean') o[k]=body[k];
  return o; }
const LANG_OK=/^(en|es|pt-BR|fr|de|it|nl|ru|tr|ja|ko|zh-Hans|zh-Hant|th|id|hi)$/;
function subClean(s,lang,extraHosts){ if(!s||typeof s!=='object') return null; const k=s.keys||{};
  const endpoint=String(s.endpoint||''), p256dh=String(k.p256dh||''), auth=String(k.auth||'');
  if(!WEBPUSH.endpointOk(endpoint,extraHosts)) return null;
  if(!/^[A-Za-z0-9_-]{80,100}$/.test(p256dh)||!/^[A-Za-z0-9_-]{16,32}$/.test(auth)) return null;
  const pk=WEBPUSH.unb64u(p256dh); if(pk.length!==65||pk[0]!==4) return null;
  return {endpoint,keys:{p256dh,auth},lang:LANG_OK.test(String(lang||''))?String(lang):'en',t:Date.now()}; }

function create(o){
  const env=o.env||process.env;
  const enabled=()=>String(env.NOTIFY==null?'1':env.NOTIFY)!=='0';
  const vapid=WEBPUSH.vapidFromEnv(env);
  const extraHosts=String(env.NOTIFY_PUSH_HOSTS||'');
  const deferMs=Math.max(0,env.NOTIFY_DEFER_MS==null?1500:(+env.NOTIFY_DEFER_MS||0));
  const win=k=>{ const e=env['NOTIFY_'+k.toUpperCase()+'_MS']; return e==null?DEFAULT_WINDOWS[k]:Math.max(0,+e||0); };
  const now=o.now||Date.now;
  const coal=new Map(), outbox=[], stats={events:0,suppressed:0,ws:0,push:0,pushFail:0,pushGone:0,none:0,folded:0};
  let inflight=0; const queue=[];
  const log=(rec)=>{ outbox.push(rec); if(outbox.length>300) outbox.splice(0,outbox.length-300); };

  function text(lang,kind,vars){ return o.langText(lang,'notify.'+kind,vars); }
  function pump(){ while(inflight<8&&queue.length){ const job=queue.shift(); inflight++;
    WEBPUSH.send(job.sub,job.payload,vapid,job.opts).then(r=>{ inflight--; if(r.status>=200&&r.status<300) stats.push++; else stats.pushFail++;
      if(r.gone){ stats.pushGone++; const u=o.getUser(job.uid); if(u&&Array.isArray(u.pushSubs)){ const n=u.pushSubs.length; u.pushSubs=u.pushSubs.filter(s=>s.endpoint!==job.sub.endpoint); if(u.pushSubs.length!==n&&o.save) o.save(u.id); } }
      pump(); }); } }

  /* one notification to one player, now: toast if they are in the game, else phone. `key` picks the text (attack / attack_many ...). */
  function deliver(uid,kind,key,vars,data,opt){ opt=opt||{};
    const u=o.getUser(uid); if(!u||u.isNpc) return 'nouser';
    const p=prefsOf(u); if(!enabled()||!p.on||!p[kind]){ stats.suppressed++; log({uid,kind,via:'off',t:now()}); return 'off'; }
    const en=text('en',key,vars);
    if(o.inApp(uid)){ if(opt.noWs){ log({uid,kind,via:'ingame',text:en,t:now()}); return 'ingame'; }
      o.sendWs(uid,{t:'notify',kind,key,vars:vars||{},data:data||{}}); stats.ws++; log({uid,kind,via:'ws',text:en,t:now()}); return 'ws'; }
    const subs=Array.isArray(u.pushSubs)?u.pushSubs:[];
    if(!vapid||!subs.length){ stats.none++; log({uid,kind,via:'none',text:en,t:now()}); return 'none'; }
    for(const sub of subs){ const payload=JSON.stringify({title:'Emberweave Heroes',body:text(sub.lang||'en',key,vars),tag:kind,data:Object.assign({kind},data||{})});
      queue.push({uid,sub,payload,opts:{ttl:TTL[kind],urgency:URGENCY[kind],topic:kind}}); }
    pump(); log({uid,kind,via:'push',text:en,n:subs.length,t:now()}); return 'push'; }

  /* a burst of the same kind for the same player: the first goes now, the rest are folded into one at the end of the window */
  function fold(uid,kind,ev){ const w=win(kind), k=uid+'|'+kind, t=now(); let st=coal.get(k);
    if(!st||(t>=st.until&&!st.timer)){ st={until:t+w,total:1,names:new Set(ev.name?[ev.name]:[]),pending:0,last:ev,sentRank:ev.rank,timer:null}; coal.set(k,st);
      send1(uid,kind,st,ev,false); return; }
    st.total++; st.pending++; st.last=ev; if(ev.name) st.names.add(ev.name); stats.folded++;
    if(!st.timer){ st.timer=setTimeout(()=>flush(uid,kind,k),Math.max(0,st.until-t)); if(st.timer.unref) st.timer.unref(); } }
  function flush(uid,kind,k){ const st=coal.get(k); if(!st) return; st.timer=null;
    if(st.pending>0){ st.pending=0; if(send1(uid,kind,st,st.last,true)===false){ /* nothing new to say */ } st.until=now()+win(kind); st.timer=setTimeout(()=>flush(uid,kind,k),win(kind)); if(st.timer.unref) st.timer.unref(); }
    else coal.delete(k); }
  function send1(uid,kind,st,ev,summary){
    if(kind==='attack'){ return deliver(uid,kind,st.total>1?'attack_many':'attack',st.total>1?{n:st.total}:{name:ev.name},{}); }
    if(kind==='rank'){ const u=o.getUser(uid); const r=u?(u.rank|0):0; if(!r) return false;
      if(summary&&!(r>(st.sentRank|0))) return false;   // climbed back (or no worse than last told): nothing to say
      st.sentRank=r; return deliver(uid,kind,'rank',{rank:r},{}); }
    /* the 'rally' switch covers both readings of Phil's "monster rally": a Group Attack start, and the guild Raid boss opened for the day */
    if(kind==='rally'){ if(ev&&ev.boss) return deliver(uid,kind,'raid',{boss:String(ev.boss).slice(0,40)},{sub:'raid'}); return deliver(uid,kind,'rally',{},{}); }
    if(kind==='whisper'){ if(summary&&st.names.size!==1) return deliver(uid,kind,'whisper_many',{n:st.total},{},{noWs:true});
      const nm=summary?[...st.names][0]:ev.name; return deliver(uid,kind,'whisper',{name:nm},{name:nm},{noWs:true}); }
    return deliver(uid,kind,kind,{},{}); }

  /* the public entry: something happened to `uid`. `verify` (optional) runs after a short wait so a save that rolled back is never announced. */
  function event(uid,kind,ev,verify){ if(!KINDS.includes(kind)) return 'kind'; stats.events++;
    if(!enabled()) return 'disabled';
    const u=o.getUser(uid); if(!u||u.isNpc) return 'nouser';
    const p=prefsOf(u); if(!p.on||!p[kind]){ stats.suppressed++; log({uid,kind,via:'off',t:now()}); return 'off'; }
    ev=ev||{};
    const go=()=>{ try{ if(verify&&!verify()) { log({uid,kind,via:'rolledback',t:now()}); return; } if(kind==='newday') send1(uid,kind,null,ev,false); else fold(uid,kind,ev); }catch(e){ console.error('notify: '+(e&&e.message)); } };
    if(deferMs&&kind!=='newday'){ const tm=setTimeout(go,deferMs); if(tm.unref) tm.unref(); } else go();
    return 'queued'; }

  /* would a whisper to this offline player reach a phone? (then the server keeps the line for their return) */
  function wouldPush(uid,kind){ if(!enabled()||!vapid) return false; const u=o.getUser(uid); if(!u||u.isNpc) return false;
    const p=prefsOf(u); return !!(p.on&&p[kind]&&Array.isArray(u.pushSubs)&&u.pushSubs.length); }

  /* the daily reset (09:00 New York, nyDayKey): once per game day, every player with the game open or a phone subscribed hears it */
  function newDayTick(dayKey,stored,setStored,candidates){ if(!dayKey||stored===dayKey) return 0;
    setStored(dayKey); if(!stored||!enabled()) return 0;   // the first boot only records the day
    let n=0; for(const uid of candidates()){ if(event(uid,'newday',{})==='queued') n++; } return n; }

  return {KINDS,enabled,vapidPublic:()=>vapid?vapid.publicKey:null,prefsOf,prefsClean,subClean:(s,l)=>subClean(s,l,extraHosts),MAX_SUBS,
    event,deliver,wouldPush,newDayTick,stats,outbox,_coal:coal}; }

module.exports={create,KINDS,prefsOf,prefsClean,subClean,DEFAULT_WINDOWS};
