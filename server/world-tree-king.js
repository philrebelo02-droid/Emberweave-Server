'use strict';
/* v1547 THE WORLD TREE KING OR QUEEN (Phil 16 Dec 2026 ~12:30 ET, "WORLD TREE KING 16DEC2026.md" in Open Projects):
     "winning guild leader assigns a King or Queen (one of his guild members)"
     "this king or queen can assign 10 roles, these 10 roles get certain buffs each"
     "The king or queen can also assign 3 other guilds as their "ally" ... These allies can be assigned a title as well as obviouslly their
      own guild ... Their own guild or ally also can be given rewards"
     "The world tree leader gets the chance to hand out 5 mythical / 10 legendary / 15 epic / 20 rare / 30 uncommon / 40 commom Gifts"
     "The world leader can also set 5 server rules. Be creative with these, they can choose amongst 20 things and can choose 5"
   Phil's later rulings (16 Dec 12:4x / 12:5x): "Gifts can be given to the same person, as long as it isn't the same gift type" (one gift
   of EACH tier per player per reign); "A guild can choose to be selffish and monopolize the gifts or give their allies some" (the King
   decides the split). Mythic heroes and mythic fragments are never in a gift (Phil's standing rule: mythic heroes are never free).

   This file is PURE: the reign record, its rules and its numbers. server.js (the "WORLD TREE KING" section) reads the guilds and the
   accounts, saves DB.worldTreeReigns, and puts the buffs into the real combat / march / mine / Academy / Forge / Hut / shop code.

   DB.worldTreeReigns = {version:1, byId:{[eventId]: reign}}   one reign per World Tree event that had a winner (the newest few kept)
   reign = {version:1, id:eventId, serverId, guildId, guildName, leaderId, startsAt, nameBy, endsAt|null, endedAt|null,
            sovereign:{playerId,title,at,auto}|null, roles:{[roleId]:{playerId,at}}, roleCooldown:{[roleId]:untilMs},
            roleLog:[{roleId,playerId,from,to|null}], allies:[guildId], titles:{[guildId]:titleId},
            rules:[ruleId], rulesAt, ruleLog:[{ruleId,from,to|null}],
            gifts:{remaining:{[tier]:n}, received:{[playerId]:{[tier]:giftId}}, log:[{id,tier,fromId,fromName,toId,toName,toGuildId,toGuildName,sentAt}]},
            applied:{[requestKey]:true} (actions already done, so a replay changes nothing) }
   A reign runs from the moment its event was settled until the end of the NEXT World Tree event (when that event's winner is known), or
   until a newer reign starts, whichever is first. Every buff is judged by the time it is used: a role or rule counts only while its log
   window is open AND the reign is running - so it stops the moment the role is taken away or the reign ends. */
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const NAME_WINDOW_MS = 24 * HOUR;          // the leader has 24 h to name a King or Queen, else the leader is crowned
const ROLE_COOLDOWN_MS = 10 * MIN;         // a role slot can be given to someone else 10 minutes after its last change
const RULES_COOLDOWN_MS = DAY;             // "can be changed once per day"
const MAX_ALLIES = 3, RULES_PICK = 5, KEEP_REIGNS = 4, LOG_KEEP = 400;
const CROWN_TITLES = ['king', 'queen'];

/* The 10 roles. buffKey = the client's English content template (ChatGPT's World Tree tab, chatgpt/guild-wt-tab-1216: langTpl of its text),
   buffValue = the number in it. Roles 1-6 are Phil's, 7-10 Claude's proposals (spec file). */
const ROLES = [
  { id: 'guardian', pct: 15, buffKey: '+{0}% to all five stats when reinforcing another player' },
  { id: 'berserker', pct: 15, buffKey: '+{0}% Attack Damage and Ability Power when attacking' },
  { id: 'pacifist', pct: 15, buffKey: '+{0}% Attack Damage and Ability Power when defending yourself' },
  { id: 'pathfinder', pct: 15, buffKey: '+{0}% march speed' },
  { id: 'harvester', pct: 15, buffKey: '+{0}% farm speed' },
  { id: 'architect', pct: 10, buffKey: '−{0}% gold and resources for building upgrades' },
  { id: 'scholar', pct: 15, buffKey: '+{0}% Academy research speed' },
  { id: 'smith', pct: 10, buffKey: '−{0}% Forge and Tempering costs' },
  { id: 'healer', pct: 15, buffKey: 'Wounded heroes recover {0}% faster' },
  /* Treasurer was "+15% gold from mines": mines pay the four Academy resources, never gold, so the honest version is +15% of the mine haul */
  { id: 'treasurer', pct: 15, buffKey: '+{0}% resources from mines' },
];
const ROLE_BY_ID = Object.freeze(Object.fromEntries(ROLES.map(r => [r.id, r])));

/* The 20 server rules (Claude's proposals, spec file). selectable:false = left OUT of the list, with the reason (never faked). */
const RULES = [
  { id: 'golden_fields', pct: 10, selectable: true },          // +10% mine haul ("farm output": farming = gathering at the World Map mines)
  { id: 'open_roads', pct: 10, selectable: true },             // +10% march speed, every player
  { id: 'crown_market', pct: 10, selectable: true },           // -10% diamond price of the gold buys in the shop
  { id: 'scholars_decree', pct: 10, selectable: true },        // +10% Academy research speed
  { id: 'forge_fires', pct: 10, selectable: true },            // -10% Forge fragments and Temper dust
  { id: 'mercy_of_the_crown', pct: 20, selectable: true },     // the Witches Hut brew refills 20% faster
  { id: 'rich_veins', pct: 15, selectable: false, why: 'Mines pay the four Academy resources, never gold - there is no mine gold to raise. (Golden Fields already raises the mine haul.)' },
  { id: 'war_spoils', pct: 10, selectable: true },             // +10% plunder from a won castle attack
  { id: 'shelter_law', days: 7, selectable: true },            // accounts younger than 7 days cannot be attacked (castle, Group Attack, siege lines, Embassy guards)
  { id: 'night_watch', pct: 5, selectable: true },             // defenders +5% to all five stats on the World Map
  { id: 'raiders_right', pct: 5, selectable: true },           // attackers +5% to all five stats on the World Map
  { id: 'swift_aid', pct: 20, selectable: true },              // reinforcement marches (Defend, guild site / Embassy garrisons) +20% speed
  { id: 'bounty_on_the_mighty', pct: 20, selectable: true },   // +20% plunder when the castle you beat has more power than you (PLACEHOLDER amount)
  { id: 'ember_blessing', pct: 10, selectable: true },         // +10% hero XP from Campaign clears and sweeps
  { id: 'pilgrims_grace', pct: 10, selectable: true },         // -10% Temple of Ash prayer cost (gold and diamonds)
  { id: 'builders_week', pct: 10, selectable: true },          // -10% Academy building upgrade time
  { id: 'feast_days', selectable: false, why: 'There is no free stamina refill in the game to add one to - meals are bought with diamonds. A free refill is a new feature that needs Phil.' },
  { id: 'training_grounds', pct: 10, selectable: true },       // +10% Training (gold) and Drill (fragment) province rewards
  { id: 'guild_spirit', pct: 10, selectable: true },           // +10% Guild Raid damage
  { id: 'calm_seas', ms: HOUR, selectable: true },             // the Wild Teleport cooldown is 1 h shorter (since v1543 the free one is every 24 h, so 24 h -> 23 h; the 6 h scroll cooldown is unchanged). The targeted teleport has no cooldown.
];
const RULE_BY_ID = Object.freeze(Object.fromEntries(RULES.map(r => [r.id, r])));
const SELECTABLE_RULES = RULES.filter(r => r.selectable).map(r => r.id);

/* Guild titles: a fixed list (no free text), translated as content templates. */
const GUILD_TITLES = [
  { id: 'royal_house', text: 'Royal House' }, { id: 'royal_guard', text: 'Royal Guard' }, { id: 'shield_of_the_crown', text: 'Shield of the Crown' },
  { id: 'first_banner', text: 'First Banner' }, { id: 'keepers_of_the_tree', text: 'Keepers of the Tree' }, { id: 'ember_wardens', text: 'Ember Wardens' },
  { id: 'iron_pact', text: 'Iron Pact' }, { id: 'high_council', text: 'High Council' }, { id: 'royal_treasury', text: 'Royal Treasury' },
  { id: 'vanguard_of_the_realm', text: 'Vanguard of the Realm' }, { id: 'sworn_allies', text: 'Sworn Allies' }, { id: 'friends_of_the_crown', text: 'Friends of the Crown' },
];
const TITLE_BY_ID = Object.freeze(Object.fromEntries(GUILD_TITLES.map(t => [t.id, t])));

/* Gifts. 120 a reign (Phil's counts 5+10+15+20+30+40 - the spec file's "130" was a sum slip); one of EACH tier per player per reign (Phil 16 Dec 12:4x). */
const GIFT_TIERS = ['mythical', 'legendary', 'epic', 'rare', 'uncommon', 'common'];
const GIFT_COUNTS = Object.freeze({ mythical: 5, legendary: 10, epic: 15, rare: 20, uncommon: 30, common: 40 });
const GIFT_LIMIT_PER_TIER = 1;
/* !!! PLACEHOLDER - FOR PHIL TO TUNE !!! What each gift holds. Scaled against the Skyfall season champion prize (1050 diamonds, 7 resource
   packs, 7 gold packs, 34 Academy Scrolls, 3500 guild coins, 1 teleport scroll, 2 shields - server/skyfall-season-rewards.js). A "pack" =
   the shop's own amount at the player's level (resShopAmount = each of the four resources, goldShopAmount = gold). Diamonds here are free
   (granted) diamonds, like every reward. NEVER a mythic hero, NEVER mythic fragments, NEVER any hero or hero fragment (tests check). */
const GIFT_CONTENTS = Object.freeze({
  mythical: Object.freeze({ diamonds: 1000, resPacks: 6, goldPacks: 6, scrolls: 30, guildCoins: 3000, teleport: 2, shields: 2 }),
  legendary: Object.freeze({ diamonds: 600, resPacks: 4, goldPacks: 4, scrolls: 20, guildCoins: 2000, teleport: 1, shields: 1 }),
  epic: Object.freeze({ diamonds: 300, resPacks: 3, goldPacks: 3, scrolls: 12, guildCoins: 1200, teleport: 1, shields: 0 }),
  rare: Object.freeze({ diamonds: 150, resPacks: 2, goldPacks: 2, scrolls: 6, guildCoins: 600, teleport: 0, shields: 0 }),
  uncommon: Object.freeze({ diamonds: 80, resPacks: 1, goldPacks: 1, scrolls: 3, guildCoins: 300, teleport: 0, shields: 0 }),
  common: Object.freeze({ diamonds: 40, resPacks: 1, goldPacks: 0, scrolls: 1, guildCoins: 150, teleport: 0, shields: 0 }),
});
const GIFT_FIELDS = ['diamonds', 'resPacks', 'goldPacks', 'scrolls', 'guildCoins', 'teleport', 'shields'];

const isId = v => typeof v === 'string' && v.length > 0 && v.length <= 200 && !['__proto__', 'constructor', 'prototype'].includes(v);
const fin = v => Number.isFinite(+v) && v !== null && v !== '' ? +v : null;

function newReign({ eventId, serverId = null, guildId, guildName = 'Guild', leaderId = null, startsAt, endsAt = null }) {
  if (!isId(eventId) || !isId(guildId) || !Number.isFinite(+startsAt)) throw Error('Invalid reign');
  const remaining = {}; for (const t of GIFT_TIERS) remaining[t] = GIFT_COUNTS[t];
  return { version: 1, id: eventId, serverId, guildId, guildName: String(guildName || 'Guild').slice(0, 100), leaderId: leaderId ? String(leaderId) : null,
    startsAt: +startsAt, nameBy: +startsAt + NAME_WINDOW_MS, endsAt: fin(endsAt), endedAt: null,
    sovereign: null, roles: {}, roleCooldown: {}, roleLog: [], allies: [], titles: {}, rules: [], rulesAt: 0, ruleLog: [],
    gifts: { remaining, received: {}, log: [] }, applied: {} };
}
// the moment the reign stops (Infinity = open until a newer reign or the next event's end is known)
function endOf(r) { return Math.min(fin(r && r.endsAt) ?? Infinity, fin(r && r.endedAt) ?? Infinity); }
function activeAt(r, t) { return !!r && t >= r.startsAt && t < endOf(r); }
function table(t) { return t && t.version === 1 && t.byId && typeof t.byId === 'object' ? t : { version: 1, byId: {} }; }
// the reign running at t (newest first)
function reignAt(tbl, t) {
  let best = null;
  for (const r of Object.values(table(tbl).byId)) if (activeAt(r, t) && (!best || r.startsAt > best.startsAt)) best = r;
  return best;
}
function latest(tbl) { let best = null; for (const r of Object.values(table(tbl).byId)) if (r && (!best || r.startsAt > best.startsAt)) best = r; return best; }
/* add a reign (a replayed event id changes nothing): an older running reign ends where the new one starts; a reign older than one already
   stored starts ended. Keeps the newest KEEP_REIGNS. */
function addReign(tbl, r) {
  const t = table(tbl), byId = { ...t.byId };
  if (byId[r.id]) return { version: 1, byId };
  for (const [id, o] of Object.entries(byId)) {
    if (o.startsAt < r.startsAt && endOf(o) > r.startsAt) byId[id] = { ...o, endedAt: r.startsAt };
    if (o.startsAt > r.startsAt && endOf(r) > o.startsAt) r = { ...r, endedAt: o.startsAt };
  }
  byId[r.id] = r;
  const keep = Object.values(byId).sort((a, b) => b.startsAt - a.startsAt).slice(0, KEEP_REIGNS).map(x => x.id);
  return { version: 1, byId: Object.fromEntries(keep.map(id => [id, byId[id]])) };
}
function closeLogs(r, at) {
  for (const l of r.roleLog) if (l.to == null) l.to = at;
  for (const l of r.ruleLog) if (l.to == null) l.to = at;
}
/* time-driven changes: the leader is crowned when 24 h pass with no King or Queen; a reign past its end is closed (gifts not sent expire,
   logs shut). Returns true when the reign changed. */
function settle(r, now) {
  if (!r) return false; let changed = false;
  if (!r.sovereign && now >= r.nameBy && r.nameBy < endOf(r) && r.leaderId) { r.sovereign = { playerId: r.leaderId, title: 'king', at: r.nameBy, auto: true }; changed = true; }
  const end = endOf(r);
  if (now >= end && !r.closedAt) {
    closeLogs(r, end);
    const expired = {}; for (const t of GIFT_TIERS) { expired[t] = r.gifts.remaining[t] | 0; r.gifts.remaining[t] = 0; }
    r.gifts.expired = expired; r.closedAt = end; changed = true;
  }
  return changed;
}
function windowOpen(l, t, end) { return l.from <= t && t < Math.min(l.to == null ? Infinity : l.to, end); }
function roleHolderAt(r, roleId, t) {
  if (!activeAt(r, t)) return null; const end = endOf(r);
  for (let i = r.roleLog.length - 1; i >= 0; i--) { const l = r.roleLog[i]; if (l.roleId === roleId && windowOpen(l, t, end)) return l.playerId; }
  return null;
}
function rolesOfAt(r, playerId, t) {
  if (!activeAt(r, t)) return []; const end = endOf(r), out = [];
  for (const l of r.roleLog) if (l.playerId === playerId && windowOpen(l, t, end) && roleHolderAt(r, l.roleId, t) === playerId) out.push(l.roleId);
  return out;
}
function ruleOnAt(r, ruleId, t) {
  if (!activeAt(r, t) || !RULE_BY_ID[ruleId] || !RULE_BY_ID[ruleId].selectable) return false; const end = endOf(r);
  return r.ruleLog.some(l => l.ruleId === ruleId && windowOpen(l, t, end));
}
// ms of [t0,t1) in which the player held the role (the Healer's brew, settled lazily)
function roleMsBetween(r, roleId, playerId, t0, t1) {
  if (!r || !(t1 > t0)) return 0; const end = endOf(r); let ms = 0;
  for (const l of r.roleLog) if (l.roleId === roleId && l.playerId === playerId) {
    const a = Math.max(t0, l.from, r.startsAt), b = Math.min(t1, l.to == null ? Infinity : l.to, end); if (b > a) ms += b - a; }
  return ms;
}
function ruleMsBetween(r, ruleId, t0, t1) {
  if (!r || !(t1 > t0) || !RULE_BY_ID[ruleId] || !RULE_BY_ID[ruleId].selectable) return 0; const end = endOf(r); let ms = 0;
  for (const l of r.ruleLog) if (l.ruleId === ruleId) { const a = Math.max(t0, l.from, r.startsAt), b = Math.min(t1, l.to == null ? Infinity : l.to, end); if (b > a) ms += b - a; }
  return ms;
}

/* ---- actions (pure; the caller has checked who is asking and gives eligible(playerId) / guilds) ---- */
const err = code => ({ ok: false, error: code, code });
function crown(r, { playerId, title, now, inWinningGuild }) {
  if (r.sovereign) return err('wt_crown_named');
  if (!CROWN_TITLES.includes(title)) return err('wt_bad_title');
  if (!isId(playerId) || !inWinningGuild(playerId)) return err('wt_not_in_guild');
  r.sovereign = { playerId, title, at: now, auto: false };
  return { ok: true };
}
function crownTitle(r, { title }) {
  if (!r.sovereign) return err('wt_no_sovereign');
  if (!CROWN_TITLES.includes(title)) return err('wt_bad_title');
  r.sovereign = { ...r.sovereign, title };
  return { ok: true };
}
// playerId null = take the role away
function assignRole(r, { roleId, playerId, now, eligible, cooldownMs = ROLE_COOLDOWN_MS }) {
  if (!ROLE_BY_ID[roleId]) return err('wt_bad_role');
  const cur = r.roles[roleId] || null;
  if ((+r.roleCooldown[roleId] || 0) > now) return { ...err('wt_role_cooldown'), retryAt: +r.roleCooldown[roleId] };
  if (playerId != null) {
    if (!isId(playerId) || !eligible(playerId)) return err('wt_not_eligible');
    if (cur && cur.playerId === playerId) return { ok: true, same: true };
    if (Object.entries(r.roles).some(([k, v]) => k !== roleId && v && v.playerId === playerId)) return err('wt_has_role');
  } else if (!cur) return { ok: true, same: true };
  for (const l of r.roleLog) if (l.roleId === roleId && l.to == null) l.to = now;
  if (playerId != null) { r.roles[roleId] = { playerId, at: now }; r.roleLog.push({ roleId, playerId, from: now, to: null }); }
  else delete r.roles[roleId];
  r.roleCooldown[roleId] = now + cooldownMs;
  r.roleLog = r.roleLog.slice(-LOG_KEEP);
  return { ok: true };
}
// add an ally (replacesGuildId = swap one out); the King's guild can never be its own ally
function setAlly(r, { guildId, replacesGuildId = null, guildExists }) {
  if (!isId(guildId) || guildId === r.guildId || !guildExists(guildId)) return err('wt_bad_ally');
  if (r.allies.includes(guildId)) return replacesGuildId && replacesGuildId !== guildId ? err('wt_bad_ally') : { ok: true, same: true };
  let allies = r.allies.slice();
  if (replacesGuildId != null) { if (!allies.includes(replacesGuildId)) return err('wt_bad_ally'); allies = allies.filter(g => g !== replacesGuildId); delete r.titles[replacesGuildId]; }
  if (allies.length >= MAX_ALLIES) return err('wt_allies_full');
  allies.push(guildId); r.allies = allies;
  return { ok: true };
}
function removeAlly(r, { guildId }) {
  if (!r.allies.includes(guildId)) return { ok: true, same: true };
  r.allies = r.allies.filter(g => g !== guildId); delete r.titles[guildId];
  return { ok: true };
}
function setTitle(r, { guildId, title }) {
  if (guildId !== r.guildId && !r.allies.includes(guildId)) return err('wt_bad_ally');
  if (title === null || title === '') { delete r.titles[guildId]; return { ok: true }; }
  if (!TITLE_BY_ID[title]) return err('wt_bad_title');
  r.titles[guildId] = title; return { ok: true };
}
function setRules(r, { ruleIds, now }) {
  if (!Array.isArray(ruleIds) || ruleIds.length !== RULES_PICK || new Set(ruleIds).size !== RULES_PICK || ruleIds.some(id => !SELECTABLE_RULES.includes(id))) return err('wt_bad_rules');
  const next = SELECTABLE_RULES.filter(id => ruleIds.includes(id));
  if (r.rules.length && next.join() === r.rules.slice().sort((a, b) => SELECTABLE_RULES.indexOf(a) - SELECTABLE_RULES.indexOf(b)).join()) return { ok: true, same: true };
  if (r.rulesAt && now < r.rulesAt + RULES_COOLDOWN_MS) return { ...err('wt_rules_cooldown'), retryAt: r.rulesAt + RULES_COOLDOWN_MS };
  for (const l of r.ruleLog) if (l.to == null && !next.includes(l.ruleId)) l.to = now;
  for (const id of next) if (!r.ruleLog.some(l => l.ruleId === id && l.to == null)) r.ruleLog.push({ ruleId: id, from: now, to: null });
  r.rules = next; r.rulesAt = now; r.ruleLog = r.ruleLog.slice(-LOG_KEEP);
  return { ok: true };
}
// check a gift can go (does not change anything)
function giftCheck(r, { tier, playerId, eligible }) {
  if (!GIFT_TIERS.includes(tier)) return err('wt_bad_tier');
  if ((r.gifts.remaining[tier] | 0) <= 0) return err('wt_no_gifts');
  if (!isId(playerId) || !eligible(playerId)) return err('wt_not_eligible');
  if ((r.gifts.received[playerId] || {})[tier]) return err('wt_gift_taken');
  return { ok: true };
}
function giftRecord(r, { id, tier, fromId, fromName, toId, toName, toGuildId, toGuildName, now }) {
  r.gifts.remaining[tier] = (r.gifts.remaining[tier] | 0) - 1;
  r.gifts.received[toId] = { ...(r.gifts.received[toId] || {}), [tier]: id };
  r.gifts.log = r.gifts.log.concat([{ id, tier, fromId, fromName: String(fromName || '').slice(0, 40), toId, toName: String(toName || '').slice(0, 40),
    toGuildId, toGuildName: String(toGuildName || '').slice(0, 100), sentAt: now }]).slice(-200);
}
function giftContents(tier) { return GIFT_CONTENTS[tier] || null; }

module.exports = { MIN, HOUR, DAY, NAME_WINDOW_MS, ROLE_COOLDOWN_MS, RULES_COOLDOWN_MS, MAX_ALLIES, RULES_PICK, CROWN_TITLES,
  ROLES, ROLE_BY_ID, RULES, RULE_BY_ID, SELECTABLE_RULES, GUILD_TITLES, TITLE_BY_ID, GIFT_TIERS, GIFT_COUNTS, GIFT_LIMIT_PER_TIER, GIFT_CONTENTS, GIFT_FIELDS,
  newReign, endOf, activeAt, table, reignAt, latest, addReign, settle, roleHolderAt, rolesOfAt, ruleOnAt, roleMsBetween, ruleMsBetween,
  crown, crownTitle, assignRole, setAlly, removeAlly, setTitle, setRules, giftCheck, giftRecord, giftContents };
