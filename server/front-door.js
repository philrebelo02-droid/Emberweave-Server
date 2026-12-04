'use strict';
/* v1490 ONE SERVER OPEN AT A TIME (Phil, 4 Dec 2026: "I dont want 5 servers open. I want 1 server open, and when the game reaches
   2000 it opens server 2, when server 2 reaches 2000 it opens the next." / "I need to know the actual fail number then raise the cap
   to that"). Replaces the v1130 rule (new players went to the first server under 1,500 ACTIVE players, every server listed).

   - The servers are an ORDERED list (S1, S2, S3 ...). Exactly ONE of them is OPEN to new players at a time.
   - A server is full when it holds CAP player accounts (env FRONT_CAP, default 2000 - the one setting; the load test sets the real
     number). Counted: accounts that play on that server (bots, test accounts, admins, LT- load-test accounts and guests linked to an
     account are left out). Online players never count.
   - When the open server's count reaches the cap, the NEXT server opens on its own. It never goes back: a server that has opened
     stays opened (the "open" mark only moves forward), so a few deleted accounts never reopen a full server and new players never
     flip back and forth.
   - Every game server runs this decider and polls the others' /api/front/status (accounts + the open mark each one holds). The open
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
/* a count is known when it answered ok, is a number, and is fresh (read within staleMs and the server says it is fresh) */
function known(st, now, staleMs) {
  return !!st && st.ok === true && typeof st.accounts === 'number' && Number.isFinite(st.accounts) && st.accounts >= 0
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
    if (known(st, now, staleMs) && st.accounts >= list[i].cap) i++; else break; }
  return i;
}
function pick(list, statuses, saved, now, staleMs) {
  staleMs = num(staleMs, DEFAULT_STALE_MS);
  const oi = openIndex(list, statuses, saved, now, staleMs);
  const rows = list.map((s, i) => { const st = statuses.get(s.id), k = known(st, now, staleMs);
    return { id: s.id, state: i < oi ? 'full' : i === oi ? 'open' : 'closed', up: k, accounts: k ? st.accounts : null, cap: s.cap }; });
  const open = oi >= 0 ? list[oi].id : null;
  let server = null, reason = 'no server';
  if (oi >= 0 && rows[oi].up) { server = open; reason = 'the open server'; }
  else { for (let i = oi - 1; i >= 0; i--) if (rows[i].up) { server = rows[i].id; reason = 'open server not answering - the newest full server that answers'; break; }
    if (!server && oi >= 0) reason = 'open server not answering and no full server answers'; }
  return { server, open, reason, rows };
}

/* The live decider. opts: servers, selfId, selfCount() -> {accounts, ageMs}, loadOpen() -> saved id, saveOpen(id, from) (called when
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
    if (c && typeof c.accounts === 'number') statuses.set(selfId, { ok: true, accounts: c.accounts, open: saved, ageMs: Math.max(0, +c.ageMs || 0), gotAt: now() });
    else statuses.set(selfId, { ok: false, gotAt: now() }); }
  async function pollOne(s) {
    if (s.id === selfId) return readSelf();
    if (!s.url) return;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    try { const r = await fetchImpl(s.url + '/api/front/status', { signal: ctl.signal, headers: { accept: 'application/json' } });
      const j = r && r.ok ? await r.json() : null;
      if (j && j.ok && typeof j.accounts === 'number' && (j.id === undefined || j.id === '' || String(j.id) === s.id))
        statuses.set(s.id, { ok: true, accounts: j.accounts, open: j.open === undefined || j.open === null ? null : String(j.open), ageMs: Math.max(0, +j.ageMs || 0), gotAt: now() });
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

module.exports = { parseServers, defaultServers, known, openIndex, pick, createDecider,
  DEFAULT_CAP, DEFAULT_STALE_MS, DEFAULT_POLL_MS, DEFAULT_URLS };
