'use strict';
/* v1520 SLIM SETTLED MARCHES - the record shapes (server.js "v1520 SLIM SETTLED MARCHES" block uses these; tests and the bench too).
   holderLite(h)      a siege site holder's own small fields (type / id / name / since / protectedUntil ...) - not its garrison lines
   storeReceipt(rc)   the receipt a settled march keeps: no Witches Hut copy (witchLive: a resend adds the current one), a small holder
   slimOld(m, kinds)  an old settled march made small in place (snaps of a report march, a fat holder, a Witches Hut copy); true = changed */
function holderLite(h) { if (!h || typeof h !== 'object') return h; const o = {}; for (const k of Object.keys(h)) { const v = h[k]; if (v === null || typeof v !== 'object') o[k] = v; } return o; }
const fatHolder = h => !!(h && typeof h === 'object' && Object.keys(h).some(k => h[k] !== null && typeof h[k] === 'object'));
function storeReceipt(rc) { if (!rc || typeof rc !== 'object') return rc; const r = Object.assign({}, rc);
  if (r.witch !== undefined) { delete r.witch; r.witchLive = true; }
  if (r.holder && typeof r.holder === 'object') r.holder = holderLite(r.holder);
  return r; }
function slimOld(m, kinds) { if (!m || !m.resolved) return false; let ch = false;
  if (m.snaps !== undefined && (!kinds || kinds.has(m.kind))) { delete m.snaps; ch = true; }
  const r = m.receipt; if (r && typeof r === 'object') {
    if (fatHolder(r.holder)) { r.holder = holderLite(r.holder); ch = true; }
    if (r.witch !== undefined) { delete r.witch; r.witchLive = true; ch = true; } }
  return ch; }
module.exports = { holderLite, storeReceipt, slimOld };
