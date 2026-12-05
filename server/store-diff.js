'use strict';
/* v1128 PLAYER DIFFS FOR THE SAVE JOURNAL (server/store-journal.js). Bench 12 Oct 2026: a whole player per save was 38 KB for a war
   player (13 settled marches of 2.5 KB each) and 12 KB for a campaign player (the ledger), rewritten with every action.

   diff(player, prev) compares a player with the signature kept from its last write and returns the patch that turns the last
   written player into this one:
     {"w": player}                                   no signature yet (first write since boot / a full save): the whole player
     {"f":{field:value}, "x":[field],                fields set / removed
      "o":{field:{"s":{key:value},"x":[key]}},       a big plain-object field (> BIG chars): only its changed keys
      "a":{field:{"n":length,"s":{index:value}}}}    a big array field: its new length and the changed elements
   apply(player, patch) applies one patch (patches of a player are applied in the order they were written).
   A signature stores each small part as its JSON text and each big one as an md5 - the memory is a few KB per player.

   v1490 ROLLING LOGS (S1 copy soak 4 Dec 2026, 2,000 players): 87% of every journal line was two capped logs inside the ledger,
   rewritten whole whenever one entry was added - led.txs (the last 300 ledger entries, ~33 KB: 36 KB a line) and led.battleReceipts
   (the last 40, ~2 KB a player: 18 KB a line). The journal (62 KB a line, ~1.7 MB/s) filled its 128 MB every 60 s and every
   checkpoint rewrote ~500 shard files (~190 MB) - the 2.5-8 s freezes once a minute. A big array inside a big object that only
   lost entries at its front and gained entries at its end is now written as
      "o":{field:{"q":{key:{"d":dropped from the front,"t":[the new entries]}}}}
   The signature keeps, per such array, its first HEAD characters, its last entry's text and its length; the shift is proven
   before it is used: the old array's text rebuilt from that head + the new array's own text must hash to the old signature
   (the same md5 the plain compare trusts), else the whole value is written as before. Journal lines with "q" are layout
   'journal-v2' (server/store-journal.js): older code refuses such a world instead of skipping the shift. */
const crypto = require('crypto');
const BIG = 1024, SMALL = 128, HEAD = 1024;   // v1490: SMALL 48 -> 128 - a part up to 128 chars is kept as its text, not hashed (S1 copy soak: ~185 md5 calls a save were ~30% of the save diff; +~1.8 KB a player)
const own = s => JSON.parse(JSON.stringify(s));   // a copy of its own: a slice would keep the whole ~33 KB log text alive in the signature (V8 sliced strings)
/* the shift that turns the old array (its signature `oldSig`, its head/last/length in `t`) into the new array text S:
   {d, add} (add = the new entries' JSON text without brackets, '' = none) or null (not a proven drop-front + append) */
function shiftOf(S, t, oldSig) {
  if (!t || typeof t.l !== 'string' || typeof oldSig !== 'string' || oldSig[0] !== '#') return null;
  let pos = S.length;
  for (let tries = 0; tries < 4; tries++) {
    pos = S.lastIndexOf(t.l, pos - 1); if (pos < 1) return null;
    const end = pos + t.l.length, nx = S.charCodeAt(end), pv = S.charCodeAt(pos - 1);
    if ((nx !== 44 && nx !== 93) || (pv !== 44 && pv !== 91)) continue;   // ',' or ']' after, ',' or '[' before
    const overlap = S.slice(1, end), hl = t.n - 3 - overlap.length;   // old = '[' + head + ',' + overlap + ']'  (or '[' + overlap + ']')
    let old, d = 0;
    if (t.n === overlap.length + 2) old = '[' + overlap + ']';
    else {
      if (hl < 1 || hl + 2 > t.h.length || t.h.charCodeAt(1 + hl) !== 44) continue;
      const head = t.h.slice(1, 1 + hl); try { d = JSON.parse('[' + head + ']').length; } catch (e) { continue; }
      old = '[' + head + ',' + overlap + ']';
    }
    if ('#' + md5(old) !== oldSig) continue;
    const add = nx === 44 ? S.slice(end + 1, -1) : '';
    if (!d && !add) return null;
    return { d, add };
  }
  return null;
}
const md5 = typeof crypto.hash === 'function' ? s => crypto.hash('md5', s, 'base64') : s => crypto.createHash('md5').update(s).digest('base64');   // v1490: the one-shot hash (Node 20.12+) - the same digest, ~2x faster on small parts
const sig = s => s.length <= SMALL ? s : '#' + md5(s);
const J = x => { const s = JSON.stringify(x); return s === undefined ? undefined : s; };
const put = (o, k, v) => { if (k === '__proto__') Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); else o[k] = v; };   // as JSON.parse would
const plain = v => v && typeof v === 'object' && !Array.isArray(v) && typeof v.toJSON !== 'function';

/* returns {patch: JSON text | null (nothing changed), sig: the new signature, whole: the player's JSON text (only when asked)} */
function diff(u, prev, wantWhole) {
  const next = new Map(), f = [], o = [], a = [], wholeParts = wantWhole || !prev ? [] : null;
  for (const k of Object.keys(u)) {
    const v = u[k];
    if (Array.isArray(v)) {
      const parts = v.map(e => { const s = J(e); return s === undefined ? 'null' : s; });
      let total = 2; for (const s of parts) total += s.length + 1;
      if (total > BIG) {
        const sigs = parts.map(sig); next.set(k, { k: 'a', n: parts.length, m: sigs });
        const whole = wholeParts || null, p = prev && prev.get(k);
        if (whole) whole.push(JSON.stringify(k) + ':[' + parts.join(',') + ']');
        if (p && p.k === 'a') {
          const set = []; for (let i = 0; i < parts.length; i++) if (p.m[i] !== sigs[i]) set.push(i);
          if (!set.length && p.n === parts.length) continue;
          if (set.length * 2 > parts.length) f.push([k, '[' + parts.join(',') + ']']);   // most of it moved (a shift): the whole array
          else a.push([k, parts.length, set.map(i => [i, parts[i]])]);
        } else f.push([k, '[' + parts.join(',') + ']']);
        continue;
      }
      const s = '[' + parts.join(',') + ']'; if (wholeParts) wholeParts.push(JSON.stringify(k) + ':' + s);
      const g = sig(s); next.set(k, { k: 'v', s: g }); const p = prev && prev.get(k); if (!p || p.k !== 'v' || p.s !== g) f.push([k, s]);
      continue;
    }
    if (plain(v)) {
      const keys = [], parts = []; let total = 2;
      for (const sk of Object.keys(v)) { const s = J(v[sk]); if (s === undefined) continue; keys.push(sk); parts.push(s); total += sk.length + s.length + 4; }
      const body = () => keys.map((sk, i) => JSON.stringify(sk) + ':' + parts[i]).join(',');
      if (total > BIG) {
        const m = new Map(), p = prev && prev.get(k), pr = p && p.k === 'o' && p.r ? p.r : null; let r = null;
        for (let i = 0; i < keys.length; i++) { const g = sig(parts[i]); m.set(keys[i], g);
          const av = v[keys[i]]; if (Array.isArray(av) && av.length && parts[i].length > BIG) {   // v1490: a big array - kept for the shift proof
            const same = pr && pr.has(keys[i]) && p.m.get(keys[i]) === g;   // unchanged since the last write: the same head / last entry / length
            let t; if (same) t = pr.get(keys[i]); else { const l = J(av[av.length - 1]); t = { h: own(parts[i].slice(0, HEAD)), l: l === undefined ? 'null' : l, n: parts[i].length }; }
            (r || (r = new Map())).set(keys[i], t); } }
        next.set(k, r ? { k: 'o', m, r } : { k: 'o', m });
        let b = null; if (wholeParts) { b = body(); wholeParts.push(JSON.stringify(k) + ':{' + b + '}'); }
        if (p && p.k === 'o') {
          const sets = [], q = [];
          for (let i = 0; i < keys.length; i++) { const was = p.m.get(keys[i]); if (was === m.get(keys[i])) continue;
            const sh = p.r && r && r.has(keys[i]) ? shiftOf(parts[i], p.r.get(keys[i]), was) : null;
            if (sh) q.push([keys[i], sh.d, sh.add]); else sets.push([keys[i], parts[i]]); }
          const dels = []; for (const sk of p.m.keys()) if (!m.has(sk)) dels.push(sk);
          if (sets.length || dels.length || q.length) o.push([k, sets, dels, q]);
        } else f.push([k, '{' + (b === null ? body() : b) + '}']);
        continue;
      }
      const s = '{' + body() + '}'; if (wholeParts) wholeParts.push(JSON.stringify(k) + ':' + s);
      const g = sig(s); next.set(k, { k: 'v', s: g }); const p = prev && prev.get(k); if (!p || p.k !== 'v' || p.s !== g) f.push([k, s]);
      continue;
    }
    const s = J(v); if (s === undefined) continue;   // undefined / functions are not in JSON
    if (wholeParts) wholeParts.push(JSON.stringify(k) + ':' + s);
    const g = sig(s); next.set(k, { k: 'v', s: g }); const p = prev && prev.get(k); if (!p || p.k !== 'v' || p.s !== g) f.push([k, s]);
  }
  const whole = wholeParts ? '{' + wholeParts.join(',') + '}' : undefined;
  if (!prev) return { patch: '{"w":' + whole + '}', sig: next, whole };
  const x = []; for (const k of prev.keys()) if (!next.has(k)) x.push(k);
  if (!f.length && !x.length && !o.length && !a.length) return { patch: null, sig: next, whole };
  let p = '{';
  const sep = () => (p.length > 1 ? ',' : '');
  if (f.length) p += sep() + '"f":{' + f.map(([k, s]) => JSON.stringify(k) + ':' + s).join(',') + '}';
  if (x.length) p += sep() + '"x":' + JSON.stringify(x);
  if (o.length) p += sep() + '"o":{' + o.map(([k, sets, dels, q]) => JSON.stringify(k) + ':{"s":{' + sets.map(([sk, s]) => JSON.stringify(sk) + ':' + s).join(',') + '}' + (dels.length ? ',"x":' + JSON.stringify(dels) : '') +
    (q && q.length ? ',"q":{' + q.map(([sk, d, add]) => JSON.stringify(sk) + ':{"d":' + d + ',"t":[' + add + ']}').join(',') + '}' : '') + '}').join(',') + '}';
  if (a.length) p += sep() + '"a":{' + a.map(([k, n, sets]) => JSON.stringify(k) + ':{"n":' + n + ',"s":{' + sets.map(([i, s]) => '"' + i + '":' + s).join(',') + '}}').join(',') + '}';
  return { patch: p + '}', sig: next, whole };
}

// one patch onto the player as last written (null = the player is gone)
function apply(u, p) {
  if (p === null || p === undefined) return null;
  if (p.w !== undefined) return p.w;
  if (!u || typeof u !== 'object') u = {};
  if (p.f) for (const k of Object.keys(p.f)) put(u, k, p.f[k]);
  if (p.x) for (const k of p.x) delete u[k];
  if (p.o) for (const k of Object.keys(p.o)) { let t = u[k]; if (!plain(t)) { t = {}; put(u, k, t); } const q = p.o[k];
    if (q.s) for (const sk of Object.keys(q.s)) put(t, sk, q.s[sk]); if (q.x) for (const sk of q.x) delete t[sk];
    if (q.q) for (const sk of Object.keys(q.q)) { const z = q.q[sk]; let arr = t[sk]; if (!Array.isArray(arr)) { arr = []; put(t, sk, arr); }   // v1490: drop-front + append
      if (z.d > 0) arr.splice(0, z.d); if (Array.isArray(z.t)) for (const e of z.t) arr.push(e); } }
  if (p.a) for (const k of Object.keys(p.a)) { let t = u[k]; if (!Array.isArray(t)) { t = []; put(u, k, t); } const q = p.a[k];
    t.length = q.n; if (q.s) for (const i of Object.keys(q.s)) t[+i] = q.s[i]; }
  return u;
}

module.exports = { diff, apply, BIG, SMALL, HEAD, sig, J, plain, shiftOf };   // v1134: sig / J / plain for the world store's per-key piece patches
