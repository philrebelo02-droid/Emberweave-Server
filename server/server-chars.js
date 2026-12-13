'use strict';
/* v1527 CHARACTER NAMES ON EVERY SERVER (Phil 12 Dec 2026: "make a 4th one that says 'character name' and below their commander name will
   be next to the servers they are on or any server that person has a character on").
   A signed-up account is ONE account game-wide (Server 1 holds it: its id is the game-wide id, "gid"); each server keeps its own player
   for it, made on the account's first sign-in there (server.js linkedUser - Servers 2-5 file it under DB.byGid[gid]). So "which servers
   has this account a character on, and what is it called there" is a question for every server:
   - the player asks the server they are on (GET /api/servers/mine, their own token);
   - that server asks every other server in its list (the same list the one-open-server rule polls, server/front-door.js) on the LAN:
     GET /api/internal/character with the shared link secret (x-link-secret) and the gid (x-gid header, never in the URL). The other
     server answers only { has, name } for that one gid - never anyone else's data; a call through Cloudflare (cf-connecting-ip) or without
     the secret is a 404 (server.js peerSecretOk);
   - the answers are kept per gid for cacheMs (15 s - the popup re-asks every 15 s while open; 5 s when a server did not answer) and two opens at once share one round of calls,
     so a player opening the list again and again costs the other servers nothing. A server that does not answer within timeoutMs
     (1.5 s) is listed as unknown (the page then keeps what this device already knows).
   Guests have no game-wide account: they exist on one server only, so only that server is answered (server.js). */
const DEFAULT_CACHE_MS = 15000, MISS_CACHE_MS = 5000, DEFAULT_TIMEOUT_MS = 1500, MAX_CACHE = 5000;

function createCharLookup(opts) {
  opts = opts || {};
  const fetchImpl = opts.fetch || globalThis.fetch, now = opts.now || Date.now;
  const cacheMs = Math.max(0, +opts.cacheMs || DEFAULT_CACHE_MS), timeoutMs = Math.max(100, +opts.timeoutMs || DEFAULT_TIMEOUT_MS);
  const secret = typeof opts.secret === 'function' ? opts.secret : () => String(opts.secret || '');
  const cache = new Map(), pending = new Map();
  let calls = 0;
  async function askPeer(s, gid) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    try { calls++;
      const r = await fetchImpl(String(s.url).replace(/\/+$/, '') + '/api/internal/character', { signal: ctl.signal,
        headers: { accept: 'application/json', 'x-link-secret': secret(), 'x-gid': String(gid) } });
      const j = r && r.ok ? await r.json() : null;
      if (!j || j.ok !== true || typeof j.has !== 'boolean') return null;
      return { has: j.has, name: j.has && typeof j.name === 'string' ? j.name.slice(0, 40) : '' };
    } catch (e) { return null; } finally { clearTimeout(t); } }
  /* peers: [{id, url}] (not this server). Resolves { chars: {id: name}, unknown: [id] }. */
  function lookup(gid, peers) {
    gid = String(gid || ''); peers = (peers || []).filter(s => s && s.id && s.url);
    if (!gid || !peers.length) return Promise.resolve({ chars: {}, unknown: [] });
    const key = gid + '|' + peers.map(s => s.id + '=' + s.url).join(',');
    const c = cache.get(key); if (c && now() - c.t < c.ttl) return Promise.resolve(c.v);
    if (pending.has(key)) return pending.get(key);
    const p = Promise.all(peers.map(async s => [s.id, await askPeer(s, gid)])).then(rs => {
      const v = { chars: {}, unknown: [] };
      for (const [id, a] of rs) { if (!a) v.unknown.push(String(id)); else if (a.has && a.name) v.chars[String(id)] = a.name; }
      v.unknown.sort();
      cache.delete(key); cache.set(key, { t: now(), ttl: v.unknown.length ? Math.min(cacheMs, MISS_CACHE_MS) : cacheMs, v });
      while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
      return v; }).finally(() => pending.delete(key));
    pending.set(key, p); return p; }
  return { lookup, cache, get calls() { return calls; } };
}

module.exports = { createCharLookup, DEFAULT_CACHE_MS, MISS_CACHE_MS, DEFAULT_TIMEOUT_MS };
