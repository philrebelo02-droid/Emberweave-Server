'use strict';
/* v1527 GUILD DUEL (Phil 12 Dec 2026: "Make another tab on the far right of guild tabs. Here its called 'Duel'. You can place a defensing
   line at the bottom of the pop out. You will also see every guild member, next to the guild members name you will see their line power,
   when you click their name it pops out their line on the right of the line it says 'duel' and you can fight your guild members duel line
   an infinite amount of times ..."). Guild members only (Phil: "instead of war you will just have people testing lines").
   The routes live in server.js (guild block); this file holds the pure rules so tests can read them without a server:
   - lineKeys: a duel line = up to 5 different heroes the player owns, in the order picked;
   - seenHours / seenBucket: the roster's "last online" (Phil 12 Dec: "Now - means last seen now, 1 hour - last online 1 hour ago,
     2 hours, 1 day, 1 week"). The server sends whole HOURS only (never a timestamp), so the roster is not a tracking feed;
   - REPORTS_MAX: the duel reports a player keeps (Phil 12 Dec: "The player can see his last 5 reports"). */
const LINE_MAX=5, REPORTS_MAX=5, ONLINE_MS=5*60000, HOUR_MS=3600000;
function lineKeys(arr,owns){ const out=[], seen=new Set();
  for(const h of (Array.isArray(arr)?arr.slice(0,10):[])){
    const k=(h&&typeof h==='object')?String(h.key||''):String(h==null?'':h);
    if(!k||k.length>40||seen.has(k)||!owns(k)) continue;
    seen.add(k); out.push(k); if(out.length>=LINE_MAX) break; }
  return out; }
/* 0 = online now (connected - the roster's online dot). Phil 12 Dec: "players online it should just say now" - so only a connected player
   is "Now"; anyone offline shows whole hours since last seen, at least 1 ("1 hour" for offline under an hour); null = never seen */
function seenHours(lastSeen,now,online){ if(online) return 0; const t=+lastSeen||0; if(!t) return null; const d=Math.max(0,(+now||Date.now())-t);
  return Math.max(1,Math.floor(d/HOUR_MS)); }
/* hours -> the label's unit and count: now; 1-23 hours; 1-6 days; 1-4 weeks; then months (30 days). The page has the same function. */
function seenBucket(h){ if(h==null||!(h>=0)) return null; h=Math.floor(h);
  if(h<=0) return {u:'now',n:0}; if(h<24) return {u:'h',n:h};
  const d=Math.floor(h/24); if(d<7) return {u:'d',n:d}; if(d<30) return {u:'w',n:Math.floor(d/7)};
  return {u:'mo',n:Math.floor(d/30)}; }
module.exports={LINE_MAX,REPORTS_MAX,ONLINE_MS,lineKeys,seenHours,seenBucket};
