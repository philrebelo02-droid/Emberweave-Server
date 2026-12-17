'use strict';
/* War Shrine (v1509, Phil 7-8 Dec 2026): a personal World Map talent tree bought with Tears of Blood.
   Phil: "It's like the talent tree but its world map specifically" / "Farming, War, Utility are 3 different ones" / "It should be like
   talents but 3 columns and the rows need to go really far like reaching the bottom should be a year out thing. Reaching multiple bottoms
   is multiple years" / "at the middle and the very end of every tree there is one really big upgrade that makes it worth aiming" /
   "For the war tab, pair up tanks and bruisers, mages and support, assasins and marksman" / "They should give attack damage+ ability power".
   v5c (Phil 8 Dec ~07:12 "This is better", after "The wall repair ones need a nerf"): HUB-AND-LANE trees, every upgrade different.
   - 24 rows a tree. 9 rows are HUBS (one gold diamond, middle): rows 1 4 7 10 12 15 18 21 24; rows 12 and 24 are the BIG ones.
   - The other 15 rows are LANES: three upgrades, one per column, 5 levels each. A column keeps its own story down the tree.
   - A lane upgrade opens when the upgrade above it in the same column is level 2+ (or, right under a hub, when that hub is owned).
     A hub opens when all three lane upgrades above it are level 2+.
   - War columns are class pairs (Tank + Bruiser | Mage + Support | Assassin + Marksman); Farming and Utility count for everyone.
   Pure data + rules here; server.js owns storage (led.shrine, led.tears) and wires the effects. Values in the table are AT MAX LEVEL
   (a lane upgrade gives a fifth of it a level). Every number is a v1 proposal; pricing is in ROW_COST below. */

const CLASSES = Object.freeze(['Tank', 'Bruiser', 'Assassin', 'Mage', 'Marksman', 'Support']);
const PATHS = Object.freeze(['farming', 'war', 'utility']);
const ROWS = 24, COLS = 3, LANE_LEVELS = 5, OPEN_AT = 2;
const HUB_ROWS = Object.freeze([1, 4, 7, 10, 12, 15, 18, 21, 24]), BIG_ROWS = Object.freeze([12, 24]);
const UNLOCK_LEVEL = 65;   // Phil 7 Dec 22:35: "this war sanctuary doesn't open until commander 65"
const TB = ['Tank', 'Bruiser'], MS = ['Mage', 'Support'], AM = ['Assassin', 'Marksman'];
const PAIRS = Object.freeze({ war: [TB, MS, AM], farming: [null, null, null], utility: [null, null, null] });

/* Pricing (Phil 7 Dec 22:40: "how do you intend on making each of these lanes take about 1 year for the average person at war once a
   week"): the cheapest way to the BOTTOM of one tree (every lane upgrade at level 2 + every hub) costs ~700k Tears = about a year of
   an active player's Tears (fights + the Shrine's trickle); all three bottoms about three years. Every upgrade at max ~1.3M a tree. A lane level on row r costs ROW_COST[r]; a hub HUB_MUL of that, a big hub BIG_MUL. */
const RANK_BASE = 1080, RANK_GROWTH = 1.11, HUB_MUL = 4, BIG_MUL = 12, REPICK_COST = 1000;
function tidy(x) { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(x)) - 1)); return Math.round(x / p) * p; }
const ROW_COST = Object.freeze(Array.from({ length: ROWS + 1 }, (_, r) => r ? tidy(RANK_BASE * Math.pow(RANK_GROWTH, r - 1)) : 0));

/* Effect keys. Fight keys (fightAdd) may carry a context: 'pvp:' only against players, 'mine:' only in mine fights, 'group:' only for
   Group Attack heroes, 'def:' only for your castle's defenders; none = every World Map fight. crit / dodge / block / lifesteal /
   ccRes / haste / aspd / critDmg / energyRegen / dmgTaken / ability / enemyCrit are percents; hp / atkAp / armorMr / pierce /
   startEnergy are flat. Everything else is read with pct(s, key). WIRED lists the keys server.js reads today (the rest are stage 2:
   new game rules still to build; they are stored and shown but do nothing until wired). */
const H = (k, name, fx, big, side) => ({ hub: true, big: !!big, k, name, fx, side: side || null });   /* v1513: side = a 5-level upgrade beside the hub (column 3) */
const L = (a, b, c) => ({ lane: [a, b, c] });
const N = (k, name, fx) => ({ k, name, fx });
const TREES = {
  war: [
    H('bloodoath', 'Blood Oath', [['hp', 500]]),
    L(N('stonehide', 'Stonehide', [['hp', 1500]]), N('lifebloom', 'Lifebloom', [['hp', 1000]]), N('fleetfoot', 'Fleetfoot', [['hp', 1000]])),
    L(N('warbrand', 'Warbrand', [['atkAp', 120]]), N('spellfire', 'Spellfire', [['atkAp', 150]]), N('keenedge', 'Keen Edge', [['atkAp', 150]])),
    H('battlehymn', 'Battle Hymn', [['tearsPct', 10]]),
    L(N('ironwill', 'Iron Will', [['armorMr', 80]]), N('runeweave', 'Runeweave', [['armorMr', 60]]), N('smokeveil', 'Smoke Veil', [['armorMr', 60]])),
    L(N('sunder', 'Sunder', [['pierce', 40]]), N('hex', 'Hex', [['pierce', 50]]), N('pierce', 'Pierce', [['pierce', 50]])),
    H('irondiscipline', 'Iron Discipline', [['enemyCrit', 5]]),
    L(N('bloodthirst', 'Bloodthirst', [['lifesteal', 5]]), N('spellecho', 'Spell Echo', [['ability', 10]]), N('deadeye', 'Deadeye', [['crit', 6]])),
    L(N('bulwarkstance', 'Bulwark Stance', [['block', 8]]), N('wellspring', 'Wellspring', [['startEnergy', 20]]), N('executioner', 'Executioner', [['critDmg', 20]])),
    H('rallycry', 'Rally Cry', [['group:atkApPct', 5]]),
    L(N('unbreakable', 'Unbreakable', [['ccRes', 15]]), N('quickmind', 'Quick Mind', [['haste', 15]]), N('quickdraw', 'Quickdraw', [['aspd', 10]])),
    H('warlord', 'WARLORD', [['atkApPct', 10], ['hpPct', 10]], true),
    L(N('mountainheart', 'Mountain Heart', [['hp', 3000], ['armor', 60]]), N('starlitrobe', 'Starlit Robe', [['hp', 2000], ['mr', 60]]), N('nightcloak', 'Nightcloak', [['hp', 2000], ['dodge', 8]])),
    L(N('cleave', 'Cleave', [['atkAp', 250]]), N('arcanesurge', 'Arcane Surge', [['atkAp', 300]]), N('deathmark', 'Death Mark', [['atkAp', 300]])),
    H('garrisondrill', 'Garrison Drill', [['def:hpPct', 10]]),
    L(N('juggernaut', 'Juggernaut', [['dmgTaken', 6]]), N('sagecalm', 'Sage Calm', [['energyRegen', 10]]), N('bloodscent', 'Bloodscent', [['lifesteal', 5]])),
    L(N('shieldwall', 'Shieldwall', [['armorMr', 120]]), N('spellguard', 'Spellguard', [['armorMr', 120]]), N('shadowguard', 'Shadowguard', [['armorMr', 120]])),
    H('warbanner', 'War Banner', [['startEnergy', 10]]),
    L(N('titangrip', 'Titan Grip', [['pierce', 80]]), N('voidcall', 'Voidcall', [['pierce', 100]]), N('armorbreaker', 'Armorbreaker', [['pierce', 100]])),
    L(N('ironfortress', 'Iron Fortress', [['block', 10]]), N('overflow', 'Overflow', [['ability', 20]]), N('killingspree', 'Killing Spree', [['critDmg', 40]])),
    H('veteranscars', 'Veteran Scars', [['pvp:dmgTaken', 5]]),
    L(N('colossus', 'Colossus', [['hp', 5000]]), N('archmage', 'Archmage', [['atkAp', 500]]), N('reaper', 'Reaper', [['crit', 10]])),
    L(N('undying', 'Undying', [['ccRes', 10], ['dmgTaken', 8]]), N('ascendant', 'Ascendant', [['startEnergy', 20], ['energyRegen', 15]]), N('phantom', 'Phantom', [['dodge', 12], ['aspd', 15]])),
    H('conqueror', 'CONQUEROR', [['atkApPct', 20], ['hpPct', 20], ['armorMr', 100]], true)
  ],
  farming: [
    H('prospector', 'Prospector', [['haulPct', 5]]),
    L(N('deepveins', 'Deep Veins', [['haulPct', 10]]), N('tearwell', 'Tear Well', [['trickleAdd', 100]]), N('quarryworks', 'Quarry Works', [['gatherPct', 5]])),
    L(N('steadyhands', 'Steady Hands', [['gatherPct', 5]]), N('tearharvest', 'Tear Harvest', [['tearsPct', 5]]), N('vaultguard', 'Vault Guard', [['vaultPct', 10]])),
    H('goldenvein', 'Golden Vein', [['doubleHaulPct', 5]]),
    L(N('longhaul', 'Long Haul', [['mineMarchPct', 5]]), N('weepingstones', 'Weeping Stones', [['mineTears', 1]]), N('masonguild', 'Mason Guild', [['repairCostPct', 15]])),
    L(N('minergrit', 'Miner Grit', [['mine:hpPct', 15]]), N('tearlantern', 'Tear Lantern', [['trickleDays', 3]]), N('treasury', 'Treasury', [['vaultPct', 10]])),
    H('monsterbounty', 'Monster Bounty', [['mine:atkApPct', 10]]),
    L(N('pickbreaker', 'Pickbreaker', [['mine:atkAp', 100]]), N('sorrowspring', 'Sorrow Spring', [['trickleAdd', 150]]), N('scholar', 'Scholar', [['credPct', 10]])),
    L(N('richseams', 'Rich Seams', [['rich5Pct', 15]]), N('teartoll', 'Tear Toll', [['tearsDefPct', 10]]), N('ironvault', 'Iron Vault', [['vaultPct', 10]])),
    H('foreman', 'Foreman', [['gatherPct', 10]]),
    L(N('oresense', 'Ore Sense', [['rich8Pct', 10]]), N('griefharvest', 'Grief Harvest', [['tearsGroupPct', 10]]), N('freemason', 'Free Mason', [['freeRepairMin', 15]])),
    H('motherlode', 'MOTHER LODE', [['haulPct', 25], ['doubleHaulPct', 10]], true),
    L(N('deepshafts', 'Deep Shafts', [['haulPct', 15]]), N('tearcistern', 'Tear Cistern', [['trickleAdd', 250]]), N('overseer', 'Overseer', [['gatherPct', 10]])),
    L(N('ironcladcarts', 'Ironclad Carts', [['mine:hpPct', 15]]), N('mourningbell', 'Mourning Bell', [['tearsDefPct', 15]]), N('strongroom', 'Strongroom', [['vaultPct', 10]])),
    H('caravanmaster', 'Caravan Master', [['mineMarches', 1]]),
    L(N('swiftpicks', 'Swift Picks', [['gatherPct', 10]]), N('bitterrain', 'Bitter Rain', [['tearsPct', 10]]), N('archive', 'Archive', [['credPct', 15]])),
    L(N('gemseeker', 'Gem Seeker', [['doubleHaulPct', 5]]), N('tearvault', 'Tear Vault', [['tearsVaultPct', 15]]), N('royalmint', 'Royal Mint', [['haulPct', 15]])),
    H('bountyhunter', 'Bounty Hunter', [['mine:atkApPct', 20]]),
    L(N('motherlodemap', 'Motherlode Map', [['rich8Pct', 20]]), N('weepingcrown', 'Weeping Crown', [['trickleAdd', 350]]), N('citadelstores', 'Citadel Stores', [['vaultPct', 15]])),
    L(N('tireless', 'Tireless', [['gatherPct', 15]]), N('sorrowtithe', 'Sorrow Tithe', [['tearsPct', 15]]), N('grandacademy', 'Grand Academy', [['credPct', 20]])),
    H('harvestmoon', 'Harvest Moon', [['harvestMoon', 1]]),
    L(N('earthshaker', 'Earthshaker', [['mine:atkAp', 200]]), N('riveroftears', 'River of Tears', [['trickleAdd', 500]]), N('goldenage', 'Golden Age', [['haulPct', 25]])),
    L(N('veinlord', 'Veinlord', [['mine:hpPct', 20]]), N('tearwarden', 'Tearwarden', [['tearsPct', 10], ['trickleMulPct', 10]]), N('unbreakablevault', 'Unbreakable Vault', [['vaultPct', 15]])),
    H('midas', 'MIDAS', [['haulPct', 50], ['vaultPct', 50], ['mineMarches', 1]], true)
  ],
  utility: [
    H('galemarch', 'Gale March', [['marchPct', 1.5]]),
    L(N('forcedmarch', 'Forced March', [['marchPct', 1.5]]), N('irongates', 'Iron Gates', [['wallTakenPct', 5]]), N('siegecraft', 'Siegecraft', [['wallDmgPct', 10]])),
    L(N('vanguard', 'Vanguard', [['firstMarchPct', 5]]), N('mason', 'Mason', [['regenPct', 5]]), N('wallbreaker', 'Wallbreaker', [['wallPct', 1]])),
    H('peacepact', 'Peace Pact', [['peaceCdH', 2]]),
    L(N('roadnetwork', 'Road Network', [['returnMarchPct', 2]]), N('stoneskin', 'Stone Skin', [['wallTakenPct', 5]]), N('batteringram', 'Battering Ram', [['wallDmgPct', 10]])),
    L(N('quickmuster', 'Quick Muster', [['groupGatherPct', 20]]), N('garrisonhall', 'Garrison Hall', [['guardBuildPct', 15]]), N('plunderer', 'Plunderer', [['plunderPct', 10]])),
    H('extraassault', 'Extra Assault', [['attacks', 1]]),
    L(N('pathfinder', 'Pathfinder', [['marchPct', 1.5]]), N('spikedwalls', 'Spiked Walls', [['spikedPct', 5]]), N('sapper', 'Sapper', [['wallDmgPct', 15]])),
    L(N('supplywagons', 'Supply Wagons', [['group:hpPct', 5]]), N('rebuild', 'Rebuild', [['regenPct', 8]]), N('looter', 'Looter', [['plunderPct', 10]])),
    H('siegecamp', 'Siege Camp', [['groupSlots', 1]]),
    L(N('swiftbanners', 'Swift Banners', [['marchPct', 3]]), N('bastion', 'Bastion', [['wallTakenPct', 10]]), N('catapult', 'Catapult', [['wallPct', 2]])),
    H('wardrums', 'WAR DRUMS', [['marchPct', 4]], true, N('flamethief', 'Flame Thief', [['flameSteal', 25]])),   /* v1513 (Phil 9 Dec): halfway down Utility, beside WAR DRUMS; +5 % flame steal chance a level (5 % base -> 30 % at max) */
    L(N('nightmarch', 'Night March', [['marchPct', 1.5]]), N('moat', 'Moat', [['moat', 1]]), N('firebrand', 'Firebrand', [['wallDmgPct', 15]])),
    L(N('relayposts', 'Relay Posts', [['guildMarchPct', 5]]), N('guardtowers', 'Guard Towers', [['def:hpPct', 10]]), N('raider', 'Raider', [['plunderPct', 15]])),
    H('secondassault', 'Second Assault', [['attacks', 1]]),
    L(N('horselines', 'Horse Lines', [['returnMarchPct', 4]]), N('stonewright', 'Stonewright', [['regenPct', 10]]), N('siegeengineer', 'Siege Engineer', [['wallDmgPct', 20]])),
    L(N('rallyhorn', 'Rally Horn', [['groupGatherPct', 40]]), N('lastgate', 'Last Gate', [['lastGate', 10]]), N('torchbearer', 'Torchbearer', [['wallPct', 3]])),
    H('shrineward', 'Shrine Ward', [['shrineWard', 1]]),
    L(N('windrider', 'Windrider', [['marchPct', 3]]), N('fortress', 'Fortress', [['wallTakenPct', 15]]), N('trebuchet', 'Trebuchet', [['wallDmgPct', 25]])),
    L(N('ghostroad', 'Ghost Road', [['returnMarchPct', 4]]), N('counterstrike', 'Counterstrike', [['counterPct', 10]]), N('pillager', 'Pillager', [['plunderPct', 20]])),
    H('thirdassault', 'Third Assault', [['attacks', 1]]),
    L(N('lightningmarch', 'Lightning March', [['marchPct', 4]]), N('unbreakablewall', 'Unbreakable Wall', [['regenPct', 12]]), N('doombringer', 'Doombringer', [['wallDmgPct', 30]])),
    L(N('warpath', 'Warpath', [['groupMarchPct', 5]]), N('citadel', 'Citadel', [['wallTakenPct', 20]]), N('wreckingball', 'Wrecking Ball', [['wallPct', 5]])),
    H('breach', 'BREACH', [['breach', 1], ['wallDmgPct', 25]], true)
  ]
};
/* Keys server.js already reads (stage 1). Fight keys: hp atkAp armor mr armorMr crit atkApPct hpPct (+ their contexts).
   Stage 2 (Ember 8 Dec): 'repairCostPct' (Mason Guild - wall repair costs less: wallRepairCost in server.js) and
   'returnMarchPct' (Road Network + Horse Lines - the trip home takes less time: siegeLineHome + the Defend recall). */
const WIRED = Object.freeze(new Set(['hp', 'atkAp', 'armor', 'mr', 'armorMr', 'crit', 'atkApPct', 'hpPct', 'mine:hpPct', 'mine:atkAp',
  'tearsPct', 'haulPct', 'gatherPct', 'doubleHaulPct', 'vaultPct', 'trickleAdd', 'marchPct', 'wallTakenPct', 'wallDmgPct', 'regenPct',
  'plunderPct', 'attacks', 'breach', 'repairCostPct', 'returnMarchPct',   /* v1560: 'wallPct' (added wall points) is gone - see WALL_FX_1560 */
  /* stage 2b (8 Dec): marches, Group Attacks, walls, defence, Tears */
  'mineMarchPct', 'guildMarchPct', 'groupMarchPct', 'firstMarchPct', 'mineMarches', 'groupGatherPct', 'groupSlots', 'freeRepairMin', 'moat',
  'lastGate', 'tearsDefPct', 'shrineWard', 'tearsVaultPct', 'spikedPct', 'counterPct', 'tearsGroupPct', 'peaceCdH', 'trickleDays', 'trickleMulPct', 'rich5Pct', 'rich8Pct', 'harvestMoon', 'mineTears',
  /* stage 2 (8 Dec): fight keys - server.js campaignHeroSpec adds them through fightRatings; group: / def: through shrineCtx */
  'pierce', 'lifesteal', 'block', 'dodge', 'ccRes', 'haste', 'aspd', 'critDmg', 'startEnergy', 'energyRegen', 'dmgTaken', 'ability',
  'enemyCrit', 'pvp:dmgTaken', 'group:atkApPct', 'group:hpPct', 'def:hpPct',
  /* v1510 (Phil 8 Dec 22:00 "war shrine and embassy system needs to be implemented and working"): the 15 upgrades that had nothing on the
     World Map to act on now use World Map effects - PROPOSALS for Phil. credPct = Diplomatic Credentials from guild mines (server.js mine haul),
     guardBuildPct = your Embassy guard teams' build points (guild-buildings lineRate via the line's boost), mine:atkApPct = mine fights. */
  'credPct', 'guardBuildPct', 'mine:atkApPct',
  /* v1513 Shrine Flame stealing: Flame Thief - read by flameChance (server.js shrineFlameHit) */
  'flameSteal']));

/* v1560 WALL DAMAGE RESCALE (Phil 17 Dec 2026 13:0x, shown that a maxed Shrine made a 5-hero castle hit 52.5 % of a wall: "No" / "That
   50% should be 50% of that 10%"): every War Shrine wall bonus is a percent OF the base hit, never points added to it. The four
   'wallPct' upgrades (+1/+2/+3/+5 points) and the eight 'wallDmgPct' ones (+10..+30 %) are now ONE key, wallDmgPct = % of the base hit,
   scaled so the whole tree at max is +50 % (each upgrade keeps its share of the old total: a point was +10 % of a full line's 10 %;
   260 -> 50, largest-remainder rounding). Castle protection (wallTakenPct, was 55 % in all) is scaled the same way to 30 % in all.
   Breach keeps its +50 % on the first won castle hit of the day in server.js (shrineBreach / wallBonusMul), no longer a double.
   The values here replace the table above for these 17 upgrades only (kept apart so the march-speed rows above merge untouched). */
const WALL_ATK_MAX_PCT = 50, WALL_TAKEN_MAX_PCT = 30;
const WALL_FX_1560 = Object.freeze({
  siegecraft: [['wallDmgPct', 2]], wallbreaker: [['wallDmgPct', 2]], batteringram: [['wallDmgPct', 2]], sapper: [['wallDmgPct', 3]],
  catapult: [['wallDmgPct', 4]], firebrand: [['wallDmgPct', 3]], siegeengineer: [['wallDmgPct', 4]], torchbearer: [['wallDmgPct', 5]],
  trebuchet: [['wallDmgPct', 5]], doombringer: [['wallDmgPct', 6]], wreckingball: [['wallDmgPct', 9]], breach: [['breach', 1], ['wallDmgPct', 5]],
  irongates: [['wallTakenPct', 3]], stoneskin: [['wallTakenPct', 3]], bastion: [['wallTakenPct', 5]], fortress: [['wallTakenPct', 8]], citadel: [['wallTakenPct', 11]]
});
{ const seen = new Set(), sum = { wallDmgPct: 0, wallTakenPct: 0, wallPct: 0 };
  for (const row of TREES.utility) for (const n of row.hub ? [row].concat(row.side ? [row.side] : []) : row.lane) {
    if (WALL_FX_1560[n.k]) { n.fx = WALL_FX_1560[n.k].map(e => e.slice()); seen.add(n.k); }
    for (const [k, v] of n.fx) if (k in sum) sum[k] += v; }
  if (seen.size !== Object.keys(WALL_FX_1560).length) throw Error('war-shrine: a v1560 wall upgrade is missing from the Utility tree');
  if (sum.wallDmgPct !== WALL_ATK_MAX_PCT || sum.wallTakenPct !== WALL_TAKEN_MAX_PCT || sum.wallPct) throw Error('war-shrine: v1560 wall totals ' + JSON.stringify(sum)); }

/* v1510: what each effect does, in player words ({v} = the value). The client shows it on every upgrade; a test checks every key has one. */
const FX_TEXT = Object.freeze({
  hp: '+{v} health', atkAp: '+{v} attack damage and ability power', armor: '+{v} armor', mr: '+{v} magic resistance', armorMr: '+{v} armor and magic resistance',
  crit: '+{v}% critical chance', atkApPct: '+{v}% attack damage and ability power', hpPct: '+{v}% health', pierce: '+{v} armor and magic penetration',
  lifesteal: '+{v}% life steal', block: '+{v}% block chance', dodge: '+{v}% dodge', ccRes: '+{v}% control resistance', haste: '+{v}% ability haste',
  aspd: '+{v}% attack speed', critDmg: '+{v}% critical damage', startEnergy: '+{v} starting energy', energyRegen: '+{v}% energy gain',
  dmgTaken: '-{v}% damage taken', ability: '+{v}% ability damage', enemyCrit: '-{v}% enemy critical chance',
  'pvp:dmgTaken': '-{v}% damage taken from players', 'group:atkApPct': '+{v}% attack damage and ability power in Group Attacks',
  'group:hpPct': '+{v}% health in Group Attacks', 'def:hpPct': '+{v}% health for your castle defenders',
  'mine:hpPct': '+{v}% health in mine fights', 'mine:atkAp': '+{v} attack damage and ability power in mine fights',
  'mine:atkApPct': '+{v}% attack damage and ability power in mine fights',
  haulPct: '+{v}% minerals from each mine haul', gatherPct: '-{v}% mining time', doubleHaulPct: '{v}% chance a mine haul pays double',
  vaultPct: '+{v}% of your minerals safe from plunder', tearsPct: "+{v}% Tears of Blood from fights", trickleAdd: "+{v} Tears of Blood a day from the Shrine",
  trickleDays: '+{v} days of Shrine Tears of Blood kept while away', trickleMulPct: "+{v}% Tears of Blood a day from the Shrine",
  mineMarchPct: '-{v}% march time to mines', mineTears: "Mine fights pay Tears of Blood", repairCostPct: '-{v}% wall repair cost',
  rich5Pct: '+{v}% haul from level 5+ mines', rich8Pct: '+{v}% haul from level 8+ mines', tearsDefPct: "+{v}% Tears of Blood when your castle defends",
  tearsGroupPct: "+{v}% Tears of Blood from Group Attacks", freeRepairMin: '-{v} min free wall repair wait', mineMarches: '+{v} mine march at a time',
  tearsVaultPct: "+{v}% of your Tears of Blood safe from plunder", harvestMoon: 'Once a day, a won mine march pays double',
  credPct: '+{v}% Diplomatic Credentials from guild mines', guardBuildPct: '+{v}% build points from your Embassy guards',
  marchPct: '-{v}% march time', wallTakenPct: '-{v}% wall damage taken', wallDmgPct: '+{v}% wall damage per castle hit',
  firstMarchPct: '-{v}% march time on your first march each day', regenPct: '+{v}% wall repair speed', wallPct: '+{v} wall damage on each castle hit',
  peaceCdH: '+{v} h on every peace shield', returnMarchPct: '-{v}% march time home', groupGatherPct: '-{v}% Group Attack gathering time',
  plunderPct: '+{v}% minerals plundered', attacks: '+{v} castle attack a day', spikedPct: 'Attackers start fights at your castle with {v}% less health',
  groupSlots: '+{v} army in your Group Attacks', moat: 'The first hit on your wall each day does up to half damage', guildMarchPct: '-{v}% march time to guild sites',
  lastGate: 'One hit never takes your wall below {v}%', shrineWard: 'Your Shrine Flame cannot dim twice in 3 days',
  counterPct: 'Attackers who fail at your castle lose {v}% more health', flameSteal: '+{v}% chance to take a Shrine Flame on each wall hit', groupMarchPct: '-{v}% Group Attack march time', breach: 'Your first won castle hit each day does +50% wall damage'
});
function fxText(key, v) { const t = FX_TEXT[key]; return t ? t.replace('{v}', String(Math.round(v * 100) / 100)) : ''; }
const NODES = Object.freeze((() => {
  const out = [];
  for (const path of PATHS) {
    const rows = TREES[path]; if (rows.length !== ROWS) throw Error('war-shrine: ' + path + ' has ' + rows.length + ' rows');
    rows.forEach((row, i) => {
      const r = i + 1;
      if (!!row.hub !== HUB_ROWS.includes(r)) throw Error('war-shrine: ' + path + ' row ' + r + ' hub/lane mismatch');
      const list = row.hub ? [[row, 1]].concat(row.side ? [[row.side, 2]] : []) : row.lane.map((n, c) => [n, c]);
      for (const [n, c] of list) { const hub = n === row; out.push(Object.freeze({
        id: path[0] + '_' + n.k, path, k: n.k, name: n.name, row: r, col: c, hub, big: hub && !!row.big, side: !!row.hub && !hub,
        ranks: hub ? 1 : LANE_LEVELS, for: hub ? null : (PAIRS[path][c] ? Object.freeze(PAIRS[path][c].slice()) : null),
        fx: Object.freeze(n.fx.map(e => Object.freeze(e.slice()))),
        wired: n.fx.every(([k]) => WIRED.has(k))
      })); }
    });
  }
  return out;
})());
const BY_ID = Object.freeze(Object.fromEntries(NODES.map(n => [n.id, n])));
if (Object.keys(BY_ID).length !== NODES.length) throw Error('war-shrine: duplicate upgrade id');
const AT = Object.freeze(Object.fromEntries(NODES.map(n => [n.path + ':' + n.row + ':' + n.col, n])));
const nodeAt = (path, row, col) => AT[path + ':' + row + ':' + col] || null;
/* What must be owned before n opens: [[id, level], ...] */
function needs(n) {
  if (n.side) return [[nodeAt(n.path, n.row, 1).id, 1]];   /* v1513: a side upgrade opens with the hub beside it; nothing below needs it */
  if (n.row === 1) return [];
  const above = n.row - 1;
  if (HUB_ROWS.includes(above)) { const h = nodeAt(n.path, above, 1); return [[h.id, 1]]; }
  if (n.hub) return [0, 1, 2].map(c => [nodeAt(n.path, above, c).id, OPEN_AT]);
  return [[nodeAt(n.path, above, n.col).id, OPEN_AT]];
}
const NEEDS = Object.freeze(Object.fromEntries(NODES.map(n => [n.id, Object.freeze(needs(n))])));

/* Shrine Flame (the risk): a lost castle defence that ends with the wall under 70 % dims the flame for 24 h - every Shrine bonus at
   half; the attacker gets +50 % Tears from that fight; winning any World Map player fight relights it. */
const DIM_WALL_PCT = 70, DIM_MS = 24 * 3600 * 1000, DIM_ATTACKER_BONUS = 0.5;
/* Daily trickle from the Shrine itself: 250 a game day (+ Tear Well and the other springs), banked up to 7 missed days. */
const TRICKLE_BASE = 250, TRICKLE_MAX_DAYS = 7;
const TEARS_HP_PCT = 5;

/* v1513 SHRINE FLAME STEALING (Phil 9 Dec 2026): "When someone breaks your wall they have a 5% chance to take your shrine flame. When
   someone has your shrine flame everything you get from war shrine is deactivated until you get your flame back. Each player can hold 10
   enemy flames." / "While you are holding someone flame, you earn their blood per hour upgrade perks from their farming upgrades" /
   "The flame is either automatically sent back after 5 days, with a 24 hour protection when returned, the player can send it back ...
   Or anyone can hit their wall, any damage done to their wall sends back all flames they are holding. If you receive your flame back
   early, you receive protection on the flame for every hour you had it lost" (1 day 4 h, 2 days 8.5 h, 3 days 13 h, 4 days 19.5 h,
   5 days 24 h). The one config for every flame number: */
const FLAME = Object.freeze({
  basePct: 5, maxPct: 30,          // steal chance on each hit that damages the wall; Flame Thief (Utility row 12) adds +5 % a level
  holdMax: 10,                     // enemy flames one player can hold
  awayMs: 5 * 864e5,               // a flame goes home by itself after 5 days
  guardTable: Object.freeze([[0, 0], [24, 4], [48, 8.5], [72, 13], [96, 19.5], [120, 24]])   // [hours lost, hours of protection]; linear per whole hour between
});
/* Hours of protection for a flame that was away lostMs: counted in whole hours lost, straight line between Phil's points (0 h -> 0). */
function flameGuardMs(lostMs) {
  const T = FLAME.guardTable, h = Math.max(0, Math.min(T[T.length - 1][0], Math.floor((+lostMs || 0) / 3600000 + 1e-9)));
  for (let i = 1; i < T.length; i++) if (h <= T[i][0]) { const [h0, g0] = T[i - 1], [h1, g1] = T[i]; return Math.round((g0 + (g1 - g0) * (h - h0) / (h1 - h0)) * 3600000); }
  return Math.round(T[T.length - 1][1] * 3600000);
}
function fresh() { return { r: {}, dimUntil: 0, day: '', fl: null, guard: 0, held: [] }; }
function norm(s) {
  const o = (s && typeof s === 'object') ? s : fresh();
  if (!o.r || typeof o.r !== 'object') o.r = {};
  for (const k of Object.keys(o.r)) { const n = BY_ID[k]; if (!n) { delete o.r[k]; continue; } o.r[k] = Math.max(0, Math.min(n.ranks, o.r[k] | 0)); if (!o.r[k]) delete o.r[k]; }
  delete o.cls;   // v5c: no class picks (War columns are fixed class pairs)
  o.dimUntil = +o.dimUntil || 0; o.day = typeof o.day === 'string' ? o.day : '';
  /* v1513 Shrine Flame: fl = your flame while an enemy holds it {by, name, at}; guard = protected until; held = enemy flames you hold */
  o.fl = (o.fl && typeof o.fl === 'object' && typeof o.fl.by === 'string' && Number.isFinite(+o.fl.at)) ? { by: o.fl.by, name: String(o.fl.name || '').slice(0, 40), at: +o.fl.at } : null;
  o.guard = +o.guard || 0;
  o.held = (Array.isArray(o.held) ? o.held : []).filter(e => e && typeof e.id === 'string' && Number.isFinite(+e.at)).slice(0, FLAME.holdMax)
    .map(e => ({ id: e.id, name: String(e.name || '').slice(0, 40), at: +e.at, tph: Math.max(0, +e.tph || 0), paid: Number.isFinite(+e.paid) ? +e.paid : +e.at, frac: Math.max(0, +e.frac || 0) }));
  return o;
}
const rank = (s, id) => (s && s.r && s.r[id]) | 0;
function pathSpent(s, path) { let t = 0; for (const n of NODES) if (n.path === path) t += rank(s, n.id); return t; }
function totalRanks(s) { let t = 0; for (const n of NODES) t += rank(s, n.id); return t; }
function nextCost(n) { return ROW_COST[n.row] * (n.big ? BIG_MUL : n.hub ? HUB_MUL : 1); }
const treeCost = path => NODES.filter(n => n.path === path).reduce((t, n) => t + nextCost(n) * n.ranks, 0);

/* '' = can buy one more rank. */
function whyNot(s, id, _cls, tears) {
  const n = BY_ID[id]; if (!n) return 'No such Shrine upgrade.';
  if (rank(s, id) >= n.ranks) return 'Already at max rank.';
  for (const [rid, lv] of NEEDS[id]) if (rank(s, rid) < lv) {
    const m = BY_ID[rid];
    return lv === 1 ? 'Unlock ' + m.name + ' first.' : n.hub ? 'Raise all three upgrades above to level ' + lv + ' first.' : 'Raise ' + m.name + ' to level ' + lv + ' first.';
  }
  if ((tears | 0) < nextCost(n)) return 'Not enough Tears of Blood.';
  return '';
}
function learn(s, id) { const n = BY_ID[id]; s.r[id] = rank(s, id) + 1; return nextCost(n); }

const dimmed = (s, now) => !!(s && s.dimUntil > (now || Date.now()));
/* v1513: your flame is away (an enemy holds it) - every War Shrine bonus is off until it is back; this beats the 24 h dim */
const flameAway = (s, now) => !!(s && s.fl && (now || Date.now()) < s.fl.at + FLAME.awayMs);
/* protected (cannot be taken) until: the saved guard, or 24 h after a 5-day return the server has not written yet */
function flameGuardUntil(s, now) { if (!s) return 0; let g = +s.guard || 0; const t = now || Date.now();
  if (s.fl && t >= s.fl.at + FLAME.awayMs) g = Math.max(g, s.fl.at + FLAME.awayMs + flameGuardMs(FLAME.awayMs)); return g > t ? g : 0; }
const mul = (s, now) => flameAway(s, now) ? 0 : dimmed(s, now) ? 0.5 : 1;
const share = (n, r) => n.hub ? 1 : r / LANE_LEVELS;   // a lane upgrade gives a fifth of its max value a level

/* Fight additions for one hero of class `role`. kind: 'pvp' (any World Map player fight) or 'mine'. ctx: { group, def } flags for
   Group Attack heroes and castle defenders. crit is returned as a crit RATING (20 rating = 1 % crit, = Academy crit rating). */
const FIGHT = ['hp', 'atk', 'ap', 'armor', 'mr', 'crit', 'hpPct', 'atkPct', 'pierce', 'lifesteal', 'block', 'dodge', 'ccRes', 'haste',
  'aspd', 'critDmg', 'startEnergy', 'energyRegen', 'dmgTaken', 'ability', 'enemyCrit'];
function fightAdd(s, role, kind, now, ctx) {
  const out = Object.fromEntries(FIGHT.map(k => [k, 0])); if (!s) return out;
  const c = ctx || {};
  for (const n of NODES) {
    const r = rank(s, n.id); if (!r) continue;
    if (n.for && !n.for.includes(role)) continue;
    const f = share(n, r);
    for (const [key, max] of n.fx) {
      const [where, stat] = key.includes(':') ? key.split(':') : ['', key];
      if (where === 'pvp' && kind !== 'pvp') continue;
      if (where === 'mine' && kind !== 'mine') continue;
      if (where === 'group' && !c.group) continue;
      if (where === 'def' && !c.def) continue;
      const v = max * f;
      if (stat === 'atkAp') { out.atk += v; out.ap += v; }
      else if (stat === 'armorMr') { out.armor += v; out.mr += v; }
      else if (stat === 'atkApPct') out.atkPct += v;
      else if (stat === 'crit') out.crit += v * 20;
      else if (stat in out) out[stat] += v;
    }
  }
  const m = mul(s, now);
  for (const k of FIGHT) out[k] = (k === 'hpPct' || k === 'atkPct') ? out[k] * m : Math.round(out[k] * m * 100) / 100;
  for (const k of ['hp', 'atk', 'ap', 'armor', 'mr', 'crit', 'pierce', 'startEnergy']) out[k] = Math.round(out[k]);
  return out;
}
/* v1509 stage 2: the fight-only keys as the fight's own RATINGS (spec.tt, read by makeUnit / mulsFromTotals: 20 points = 1 %).
   Percent keys x20; start energy in energy points (the fight gives 0.35 energy a point); energy regen x10 (100 = +1 energy/s);
   pierce = flat armor AND magic penetration. */
function fightRatings(sa) {
  const o = {}; if (!sa) return o;
  const P = { lifesteal: 'lifesteal', block: 'block', dodge: 'eva', critDmg: 'critDmg', aspd: 'atkSpd', haste: 'haste', ccRes: 'ctrlRes',
    dmgTaken: 'dmgRed', enemyCrit: 'defense' };
  for (const k of Object.keys(P)) if (sa[k]) o[P[k]] = (o[P[k]] || 0) + Math.round(sa[k] * 20);
  if (sa.startEnergy) o.startEnergy = Math.round(sa.startEnergy / 0.35);
  if (sa.energyRegen) o.energy = Math.round(sa.energyRegen * 10);
  if (sa.pierce) { o.armorPen = Math.round(sa.pierce); o.magicPen = Math.round(sa.pierce); }
  return o;
}
/* A total for a non-fight key (see the table): haulPct, gatherPct, vaultPct, tearsPct, trickleAdd, marchPct, wallPct, wallDmgPct, ... */
function pct(s, stat, now) {
  if (!s) return 0; let t = 0;
  for (const n of NODES) { const r = rank(s, n.id); if (r) for (const [st, max] of n.fx) if (st === stat) t += max * share(n, r); }
  return Math.round(t * mul(s, now) * 100) / 100;
}
/* v1559 (Phil 17 Dec 2026 12:4x: War Shrine march speed is "way too fast"): every War Shrine march bonus on one march, multiplied
   together (marchPct + the trip's own key + Vanguard out; the trip home also keeps what the march out had), never takes more than
   MARCH_CAP_PCT off the march time - a time factor of 0.70 at the least (1.4x speed). Not War Shrine (outside the cap): the Hut
   Patron's EDP march speed and the guild's March Speed research. Every War Shrine march path in server.js goes through these two. */
const MARCH_CAP_PCT = 30, MARCH_MIN_F = 1 - MARCH_CAP_PCT / 100;
/* the time factor (0.70-1) of the War Shrine keys on one trip out, multiplied together and capped */
function marchFactor(s, keys, now) { let f = 1; for (const k of keys || []) if (k) f *= 1 - pct(s, k, now) / 100; return Math.min(1, Math.max(MARCH_MIN_F, f)); }
/* the time factor for the trip home on top of outF (the War Shrine factor the march out already had - the trip home is measured from
   it): Road Network + Horse Lines + Ghost Road, cut back so outF x this is never under 0.70 */
function homeFactor(s, outF, now) { const o = +outF > 0 && +outF <= 1 ? +outF : 1;
  return Math.min(1, Math.max(marchFactor(s, ['returnMarchPct'], now), MARCH_MIN_F / o)); }
const hasBreach = (s, now) => rank(s, 'u_breach') > 0 && !flameAway(s, now);   /* v1513: off while your flame is away */
/* v1513: the steal chance (in %) on each hit that damages an enemy wall: 5 % + Flame Thief, at most 30 % (your own Shrine rules apply) */
function flameChance(s, now) { return Math.min(FLAME.maxPct, FLAME.basePct + pct(s, 'flameSteal', now)); }
/* the server's seeded roll (a uint) as 0.00-99.99; a steal happens when it is under flameChance */
const flameRoll = seed => ((seed >>> 0) % 10000) / 100;
/* The Tears of Blood an hour a flame's holder earns: the victim's Farming upgrades' part of the Shrine's daily Tears (Tear Well, Sorrow
   Spring, Tear Cistern, Weeping Crown, River of Tears, Tearwarden), at the victim's ranks, not the Shrine's own 250 a day. */
function rawPct(s, stat) { let t = 0; if (s) for (const n of NODES) { const r = rank(s, n.id); if (r) for (const [st, max] of n.fx) if (st === stat) t += max * share(n, r); } return t; }
function flameTph(s) { const day = (TRICKLE_BASE + rawPct(s, 'trickleAdd')) * (1 + rawPct(s, 'trickleMulPct') / 100) - TRICKLE_BASE; return Math.max(0, Math.round(day / 24 * 100) / 100); }
/* Pays the holder every held flame's Tears up to now (or its 5-day end), once: each flame keeps the time it was paid to + the part under 1. */
function flamePay(s, now) { let t = 0;
  for (const e of (s && s.held) || []) { const end = Math.min(now, e.at + FLAME.awayMs); if (!(end > e.paid)) continue;
    const x = e.tph * (end - e.paid) / 3600000 + (e.frac || 0), w = Math.floor(x + 1e-9); e.frac = Math.round((x - w) * 1000) / 1000; e.paid = end; t += w; }
  return t; }
/* Held flames whose 5 days are over: removed and returned (call flamePay first). */
function flameExpire(s, now) { const gone = (s.held || []).filter(e => now >= e.at + FLAME.awayMs); if (gone.length) s.held = s.held.filter(e => !gone.includes(e)); return gone; }
/* The victim side of a 5-day return: writes the 24 h protection. Returns {by,name,at,back,guardMs} or null. */
function flameHomeByTime(s, now) { if (!s || !s.fl || now < s.fl.at + FLAME.awayMs) return null;
  const f = s.fl, back = f.at + FLAME.awayMs, guardMs = flameGuardMs(FLAME.awayMs); s.guard = Math.max(+s.guard || 0, back + guardMs); s.last = { at: f.at, back }; s.fl = null;
  return { by: f.by, name: f.name, at: f.at, back, guardMs }; }
/* Is anything owed (Tears to pay, a 5-day return to write)? Read-only. */
function flameOwed(s, now) { if (!s) return false; if (s.fl && now >= s.fl.at + FLAME.awayMs) return true;
  for (const e of s.held || []) { if (now >= e.at + FLAME.awayMs) return true; if (e.tph * (now - e.paid) / 3600000 + (e.frac || 0) >= 1) return true; } return false; }
/* Game days (of [from, to)) the flame was away - the Shrine's daily Tears are not made on them */
function flameAwayDays(s, fromMs, toMs, now) { let ms = 0; const w = [];
  if (s && s.fl) w.push([s.fl.at, Math.min(now || Date.now(), s.fl.at + FLAME.awayMs)]); if (s && s.last) w.push([s.last.at, s.last.back]);
  for (const [a, b] of w) ms += Math.max(0, Math.min(b, toMs) - Math.max(a, fromMs)); return Math.round(ms / 864e5); }

/* Phil: "5% of all the heroes defeated hp added up" - the full (max) HP of every enemy hero you defeated. */
/* Phil 7 Dec 22:35: "a player the same level of you gives 100% of the amount. For every level below you lose 5% of the rewards,
   but every level above you gain 10% more" - commander levels; 20+ levels below pays nothing. */
const LEVEL_BELOW_PCT = 5, LEVEL_ABOVE_PCT = 10;
function levelMul(myLv, foeLv) {
  if (!Number.isFinite(+myLv) || !Number.isFinite(+foeLv)) return 1;
  const d = Math.round(+foeLv) - Math.round(+myLv);
  return Math.max(0, 1 + (d > 0 ? d * LEVEL_ABOVE_PCT : d * LEVEL_BELOW_PCT) / 100);
}
function tearsForHp(sumMaxHp, myLv, foeLv) { return Math.max(0, Math.round((+sumMaxHp || 0) * TEARS_HP_PCT / 100 * levelMul(myLv, foeLv))); }
/* Days of trickle owed since s.day (YYYY-MM-DD game days), banked up to TRICKLE_MAX_DAYS. Returns tears and moves s.day. */
function trickle(s, today, now) {
  if (!s.day) { s.day = today; return 0; }
  if (s.day >= today) return 0;
  const days = Math.min(TRICKLE_MAX_DAYS + Math.floor(pct(s, 'trickleDays') + 1e-9), Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(s.day + 'T00:00:00Z')) / 864e5));
  const away = flameAwayDays(s, Date.parse(s.day + 'T00:00:00Z'), Date.parse(today + 'T00:00:00Z'), now);   /* v1513: no Shrine Tears on days your flame was away */
  s.day = today;
  const P = k => flameAway(s, now) ? rawPct(s, k) : pct(s, k);   /* v1513: the days before a steal keep their upgrades */
  return Math.max(0, days - away) * Math.round((TRICKLE_BASE + P('trickleAdd')) * (1 + P('trickleMulPct') / 100));   /* Tear Lantern banks more days; Tearwarden +10 % */
}
function view(s, now) { const t = now || Date.now();
  return { r: { ...s.r }, dimUntil: s.dimUntil > t ? s.dimUntil : 0, total: totalRanks(s),
    spent: Object.fromEntries(PATHS.map(p => [p, pathSpent(s, p)])),
    flame: { away: flameAway(s, t) ? { by: s.fl.by, name: s.fl.name, at: s.fl.at, back: s.fl.at + FLAME.awayMs } : null, guardUntil: flameGuardUntil(s, t),
      held: (s.held || []).filter(e => t < e.at + FLAME.awayMs).map(e => ({ id: e.id, name: e.name, at: e.at, back: e.at + FLAME.awayMs, tph: e.tph })),
      max: FLAME.holdMax, chance: flameChance(s, t) } };
}
const TREE = Object.freeze({ version: 'v5c', unlockLevel: UNLOCK_LEVEL, classes: CLASSES, paths: PATHS, rows: ROWS, cols: COLS,
  laneLevels: LANE_LEVELS, openAt: OPEN_AT, hubRows: HUB_ROWS, bigRows: BIG_ROWS, rowCost: ROW_COST, hubMul: HUB_MUL, bigMul: BIG_MUL,
  nodes: NODES.map(n => ({ ...n, needs: NEEDS[n.id], cost: nextCost(n), text: n.fx.map(([k, v]) => fxText(k, v)).join(', ') })), fxText: FX_TEXT, dimWallPct: DIM_WALL_PCT, dimHours: DIM_MS / 3600000,
  marchCapPct: MARCH_CAP_PCT, trickleBase: TRICKLE_BASE, tearsHpPct: TEARS_HP_PCT, levelBelowPct: LEVEL_BELOW_PCT, levelAbovePct: LEVEL_ABOVE_PCT, flame: FLAME });

module.exports = { UNLOCK_LEVEL, CLASSES, NODES, BY_ID, NEEDS, PATHS, TREE, ROWS, COLS, LANE_LEVELS, OPEN_AT, HUB_ROWS, BIG_ROWS, ROW_COST,
  HUB_MUL, BIG_MUL, REPICK_COST, WIRED, DIM_WALL_PCT, DIM_MS, DIM_ATTACKER_BONUS, fresh, norm, rank, pathSpent, totalRanks, nextCost,
  treeCost, whyNot, learn, dimmed, fightAdd, fightRatings, pct, hasBreach, tearsForHp, levelMul, LEVEL_BELOW_PCT, LEVEL_ABOVE_PCT, TEARS_HP_PCT,
  trickle, view, nodeAt, FX_TEXT, fxText, MARCH_CAP_PCT, MARCH_MIN_F, marchFactor, homeFactor,
  FLAME, flameGuardMs, flameAway, flameGuardUntil, flameChance, flameRoll, flameTph, flamePay, flameExpire, flameHomeByTime, flameOwed, flameAwayDays };
