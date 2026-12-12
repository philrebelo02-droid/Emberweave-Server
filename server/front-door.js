'use strict';
/* v1490 ONE SERVER OPEN AT A TIME (Phil, 4 Dec 2026: "I dont want 5 servers open. I want 1 server open, and when the game reaches
   2000 it opens server 2, when server 2 reaches 2000 it opens the next." / "I need to know the actual fail number then raise the cap
   to that"). Replaces the v1130 rule (new players went to the first server under 1,500 ACTIVE players, every server listed).

   - The servers are an ORDERED list (S1, S2, S3 ...). Exactly ONE of them is OPEN to new players at a time.
   - A server is full when CAP players are ONLINE on it at the same time, held for the whole hold window (env FRONT_CAP, default
     2000 - the one setting; the load test sets the real number. FRONT_HOLD_MS, default 60 s). Phil, 4 Dec 2026 (later the same day):
     "I'm thinking 1500 online players, actively online not signed up" / "I want 2000 per server". Online = the server's own "online"
     (a player whose signed-in requests reached it in the last 5 minutes - the dev panel's Online now), bots, test accounts, admins and
     LT- load-test accounts left out. HELD = the lowest online count seen over the last FRONT_HOLD_MS (holdTracker below), so one
     spike never opens a server. Player ACCOUNTS are still counted and shown (status, admin), but no longer open anything.
   - When the open server's count reaches the cap, the NEXT server opens on its own. It never goes back: a server that has opened
     stays opened (the "open" mark only moves forward), so a few deleted accounts never reopen a full server and new players never
     flip back and forth.
   - Every game server runs this decider and polls the others' /api/front/status (online, held, accounts + the open mark each holds). The open
     mark is the furthest any server has seen, so Server 1 being down never loses it and every server agrees within one poll.
   - Placement for a NEW player (a fresh install): the open server. If it does not answer, the newest server before it that does
     (a full server takes a few more rather than a later server opening early); nothing answers -> null (the client keeps
     Server 1 and the net gate, and asks again on the next launch).
   - Servers AFTER the open one are CLOSED: they do not show in a new player's server list and refuse to start a new player
     (server.js newPlayerRefusal). Servers BEFORE it are FULL: hidden from new players; their own players keep playing there.
   Pure functions below are what tests/test_one_server_open_1490.js checks; createDecider adds the poller and the saved mark. */

const DEFAULT_CAP = 2000, DEFAULT_STALE_MS = 10000, DEFAULT_POLL_MS = 3000;
const DEFAULT_URLS = { 1: 'http://192.168.1.220:8080', 2: 'http://192.168.1.222:8080', 3: 'http://192.168.1.223:8080',
  4: 'http://192.168.1.224:8080', 5: 'http://192.168.1.225:8080' };

/* v1527 (Phil 12 Dec 2026: "I want low in green, for when its under 1000 online, when its 1000-1500 its orange saying Medium, when its
   1500-2000 it says High in red, and when its 2000+ it says full" / "Obviously they dont need to see how many are online"): the population
   band the Servers list shows, from a server's online count. /api/front/assign sends players only this word, never the count. */
const LOAD_MEDIUM = 1000, LOAD_HIGH = 1500, LOAD_FULL = 2000;
function loadBand(n) { if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null;
  return n >= LOAD_FULL ? 'full' : n >= LOAD_HIGH ? 'high' : n >= LOAD_MEDIUM ? 'medium' : 'low'; }
function num(v, d) { const n = +v; return Number.isFinite(n) && n > 0 ? Math.floor(n) : d; }
/* "id|url|cap, ..." in list order; cap optional (default env FRONT_CAP). */
function parseServers(spec, defCap) {
  const cap0 = num(defCap, DEFAULT_CAP);
  const out = [], seen = new Set();
  for (const part of String(spec || '').split(',').map(s => s.trim()).filter(Boolean)) {
    const [id, url, c] = part.split('|').map(s => (s || '').trim());
    if (!id || seen.has(id)) continue; seen.add(id);
    out.push({ id: String(id), url: (url || '').replace(/\/+$/, ''), cap: num(c, cap0) });
  }
  return out;
}
function defaultServers(defCap) {
  return parseServers(Object.keys(DEFAULT_URLS).map(id => id + '|' + DEFAULT_URLS[id]).join(','), defCap);
}
/* a count is known when it answered ok, its held online count is a number, and it is fresh (read within staleMs and the server says
   it is fresh) */
function known(st, now, staleMs) {
  return !!st && st.ok === true && typeof st.held === 'number' && Number.isFinite(st.held) && st.held >= 0
    && typeof st.gotAt === 'number' && now - st.gotAt <= staleMs && (+st.ageMs || 0) <= staleMs;
}
function indexOf(list, id) { return id === undefined || id === null ? -1 : list.findIndex(s => s.id === String(id)); }
/* The open mark: the furthest of (the saved mark, every open mark a peer has reported), then forward while the open server is at
   its cap and a next server exists. Returns the index of the open server (0 = the first). */
function openIndex(list, statuses, saved, now, staleMs) {
  if (!list.length) return -1;
  let i = Math.max(0, indexOf(list, saved));
  for (const st of statuses.values()) if (st && st.ok === true) i = Math.max(i, indexOf(list, st.open));
  while (i < list.length - 1) { const st = statuses.get(list[i].id);
    if (known(st, now, staleMs) && st.held >= list[i].cap) i++; else break; }
  return i;
}
function pick(list, statuses, saved, now, staleMs) {
  staleMs = num(staleMs, DEFAULT_STALE_MS);
  const oi = openIndex(list, statuses, saved, now, staleMs);
  const rows = list.map((s, i) => { const st = statuses.get(s.id), k = known(st, now, staleMs);
    return { id: s.id, state: i < oi ? 'full' : i === oi ? 'open' : 'closed', up: k, online: k ? (st.online == null ? st.held : st.online) : null,
      held: k ? st.held : null, accounts: k && typeof st.accounts === 'number' ? st.accounts : null, cap: s.cap }; });
  const open = oi >= 0 ? list[oi].id : null;
  let server = null, reason = 'no server';
  if (oi >= 0 && rows[oi].up) { server = open; reason = 'the open server'; }
  else { for (let i = oi - 1; i >= 0; i--) if (rows[i].up) { server = rows[i].id; reason = 'open server not answering - the newest full server that answers'; break; }
    if (!server && oi >= 0) reason = 'open server not answering and no full server answers'; }
  return { server, open, reason, rows };
}

/* "Held for the whole window": samples (time, online) go in; held(t) is the LOWEST online count seen from t - holdMs to t (the
   sample in force at the window's start included), or 0 until the server has watched a whole window (a just-started server never
   opens the next one on its first reading). */
function holdTracker(holdMs) {
  holdMs = num(holdMs, 60000);
  const xs = [];
  function add(t, n) { xs.push({ t, n: Math.max(0, +n || 0) });
    while (xs.length > 1 && xs[1].t <= t - holdMs) xs.shift(); }   // keep one sample at or before the window's start
  function held(t) { if (!xs.length || xs[0].t > t - holdMs) return 0;
    let m = Infinity; for (const x of xs) if (x.t <= t) m = Math.min(m, x.n); return m === Infinity ? 0 : m; }
  return { add, held, holdMs, get samples() { return xs.length; } };
}

/* The live decider. opts: servers, selfId, selfCount() -> {online, held, accounts, ageMs}, loadOpen() -> saved id, saveOpen(id, from) (called when
   the mark moves forward), fetch, now, staleMs, pollMs, timeoutMs. */
function createDecider(opts) {
  const list = opts.servers || [], selfId = opts.selfId ? String(opts.selfId) : '', selfCount = opts.selfCount || (() => null);
  const staleMs = num(opts.staleMs, DEFAULT_STALE_MS), pollMs = num(opts.pollMs, DEFAULT_POLL_MS), timeoutMs = num(opts.timeoutMs, 1500);
  const fetchImpl = opts.fetch || globalThis.fetch, now = opts.now || Date.now;
  const saveOpen = opts.saveOpen || (() => {});
  let saved = null; try { saved = opts.loadOpen ? opts.loadOpen() : null; } catch (e) { saved = null; }
  if (indexOf(list, saved) < 0) saved = list.length ? list[0].id : null;
  const statuses = new Map(); let timer = null, busy = null, ready = null;
  function readSelf() { if (!selfId || indexOf(list, selfId) < 0) return;
    let c = null; try { c = selfCount(); } catch (e) { c = null; }
    if (c && typeof c.held === 'number') statuses.set(selfId, { ok: true, online: c.online, held: c.held, accounts: c.accounts, open: saved, ageMs: Math.max(0, +c.ageMs || 0), gotAt: now() });
    else statuses.set(selfId, { ok: false, gotAt: now() }); }
  async function pollOne(s) {
    if (s.id === selfId) return readSelf();
    if (!s.url) return;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    try { const r = await fetchImpl(s.url + '/api/front/status', { signal: ctl.signal, headers: Object.assign({ accept: 'application/json' }, opts.headers || {}) });   // v1527: the link secret (counts are not public)
      const j = r && r.ok ? await r.json() : null;
      if (j && j.ok && typeof j.held === 'number' && (j.id === undefined || j.id === '' || String(j.id) === s.id))
        statuses.set(s.id, { ok: true, online: j.online, held: j.held, accounts: j.accounts, open: j.open === undefined || j.open === null ? null : String(j.open), ageMs: Math.max(0, +j.ageMs || 0), gotAt: now() });
      else statuses.set(s.id, { ok: false, gotAt: now() });
    } catch (e) { statuses.set(s.id, { ok: false, gotAt: now() }); }
    finally { clearTimeout(t); } }
  function advance() { readSelf();
    const oi = openIndex(list, statuses, saved, now(), staleMs);
    if (oi >= 0 && list[oi].id !== saved) { const from = saved; saved = list[oi].id; readSelf();
      try { saveOpen(saved, from); } catch (e) {} }
    return saved; }
  function poll() { if (busy) return busy;
    busy = Promise.all(list.map(pollOne)).then(() => { advance(); }).finally(() => { busy = null; });
    return busy; }
  function decide() { advance(); return pick(list, statuses, saved, now(), staleMs); }
  /* has this server opened to new players (it is the open server or one before it)? */
  function opened(id) { advance(); const i = indexOf(list, id); return i >= 0 && i <= indexOf(list, saved); }
  function openId() { advance(); return saved; }
  function start() { if (timer || !list.length) return ready; ready = poll(); timer = setInterval(poll, pollMs); if (timer.unref) timer.unref(); return ready; }
  function stop() { if (timer) clearInterval(timer); timer = null; }
  return { list, statuses, poll, decide, opened, openId, start, stop, staleMs, pollMs, get ready() { return ready || Promise.resolve(); } };
}

module.exports = { loadBand, LOAD_MEDIUM, LOAD_HIGH, LOAD_FULL, parseServers, defaultServers, known, openIndex, pick, createDecider, holdTracker,
  DEFAULT_CAP, DEFAULT_STALE_MS, DEFAULT_POLL_MS, DEFAULT_URLS };
