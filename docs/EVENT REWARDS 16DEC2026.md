# EVENT REWARDS - 16 Dec 2026 (v1546, branch claude/event-rewards-1216, not deployed)

Phil, 16 Dec 2026: "All reward pay outs for events should be switched on".
Phil, 16 Dec ~13:00 (Skyfall): "Good, remove the guild exp and arena coins".
Phil, 16 Dec 12:3x (World Tree): the winning guild leader names a King or Queen. A separate branch builds this on the hook below, so this branch adds no World Tree reward table.

Cut from live 30b5ff949 (v1540). Line numbers marked "live" are at 30b5ff949. Line numbers marked "branch" are at the branch head.

## Inventory - every timed or recurring event

| Event | Reward table | Was (live 30b5ff949) | Now (this branch) |
|---|---|---|---|
| **World Tree** (24 h, every 14 days) | world-tree-ranking.js:20 `rewards:{status:'awaiting-Phil-approval',paid:false,table:[]}` | **SWITCHED OFF + PLACEHOLDER.** Scoring was built on the old 1 Oct routes behind `WORLD_TREE_CONTROL_ENABLED` (test-only, server.js live ~8146). The live sieges kept no score, picked no winner and paid nothing. | **Scored on the live sieges.** Points, tie-break, winner guild + leader stored once per event in `DB.worldTreeResults[eventId]`. **Winner hook** `onWorldTreeWinner` (server.js:7937, branch) is called once per event and is durable. It pays nothing: Phil's King/Queen design goes here. No placeholder table. |
| **Skyfall season placement** (100/90/75/50 by sent power) | server/skyfall-season-rewards.js:4-10 | **SWITCHED OFF by default.** `SKYFALL_SEASON_REWARDS_ENABLED==='1'` was required. The five live servers set it to 1 (v1489), so live paid, but a new or rebuilt server did not. Paid guild exp 2100/1400/840/560/280. | **ON by default** (set it to `0` to turn it off). Pays once per player per tournament (`u.skyfallSeasonPaid` + `DB.skyfallSeason.done`). The **guild exp column is removed**. Every other amount is unchanged. |
| **Skyfall weekly arena coins** | `warTierAmount` server.js live ~3603: 2000/1000/300 | **PAID** through escrow + claim | **Ended** (Phil ~13:00). New brackets escrow nothing. Coins already escrowed stay claimable once, with the same requestId receipts. The Claim button only shows while coins are pending. `SKYFALL_WEEKLY_COINS=1` turns it back on. |
| **City garrison pay** (hourly 20/50/80) | server/world-city-pay.js:3-8 | **SWITCHED OFF by default.** `WORLD_CITY_PAY_ENABLED==='1'` was required (live servers set 1). | **ON by default** (set it to `0` to turn it off). |
| Arena daily rank | `ARENA_DAILY_BANDS` server.js live 2612 | PAID (`/api/arena/daily-claim`, once per day) | unchanged |
| Arena season / league | none exists | - | nothing to switch on |
| Tower of Trials | `towerFloorPay` / `towerTribPay` live 8754-8756 | PAID | unchanged |
| Swarm Spire | daily-shops.js:77 | PAID per run (`/api/spire/run/end`) | unchanged |
| Emberdraft | `creditStamina` live 13738 | PAID per match (there is no season board) | unchanged |
| Vault | vault-encounters.json; `grantDungeonReward` live ~3436 | PAID | unchanged |
| Guild Raid | server.js live ~15770 | PAID | unchanged |
| Harvest Moon (War Shrine perk) | server.js live 12201 | PAID | unchanged |
| World Rally (Group Attack) | - | a feature gated by an env flag; plunder only, no event payout | unchanged (a feature, not a payout) |
| World mines | - | PAID | unchanged |
| Sign-in calendar | `SIGNIN_DAILY` live 2705 | PAID | unchanged |
| Starless Well | - | PAID | unchanged |
| War Shrine flames | - | PAID | unchanged |
| Witches Hut | - | no reward by design | unchanged |
| Guild Duel | - | no reward by design | unchanged |
| **Achievement Journal** | server.js live 8620: "The Journal has no claim and pays nothing (its rewards are labels)" | **CLIENT-ONLY labels** | **Not changed. For Phil:** the Journal shows rewards that are never paid. He needs to say whether to pay them (and what) or remove the labels. |
| Daily shop plans | - | PAID | unchanged |

## World Tree on the live sieges

These are Phil's 1 Oct design points, built here. The old `/api/world-tree/march/*` routes stay off.

- **Points:** each oasis held scores 1 point per full 5 min. The Tree scores 1 point per full 10 min. The module is `server/world-tree-siege.js`; it reuses `world-tree-score.js` and `world-tree-ranking.js`.
- **Winner:** the guild with the most points wins. On a tie, the guild that reached that score first wins.
- **Hook:**
  - `onWorldTreeWinner(serverId, eventId, winnerGuildId, record)` is at **server.js:7937** (branch claude/event-rewards-1216).
  - `worldTreeHookRun` saves the status `calling` before the call and `done` after it.
  - A crash between the two calls the hook again, so the hook must key its work by eventId.
  - On a throw it retries up to 5 times.
  - The record carries `winner {guildId, guildName, guildTag, points, leaderId, leaderName}`.
- **Tree buff:** lines in an oasis held by the Tree's guild get +10% damage in the fight. They also heal 1% of max HP every 30 s while stationed. **Note:** the heal happens between fights, counted up to each landing, because the fight engine caps HP at the entry value. Both effects stop the moment the Tree changes hands.
- **Line stay:** lines go home by themselves after 8 h in an oasis and 12 h in the Tree. An expired line stops defending at once.
- **Oasis cap:** an oasis holds 10 lines (it had the city cap of 8). The Tree stays at 15.
- **Late armies:** an army that lands after the event has ended captures nothing.
- **PC boost:** the sites now report `enabled:true` during the event, so simWarLevel asks for major-war mode on World Tree day again. This is trivial and safe now that the event is real and no sims are running.
- **DST:** the 23 h and 25 h event nights are accepted.
- `/api/world-tree/score` and `/final` serve the live event.
- **Not built:** a player-facing scoreboard. The old one stays hidden. If wanted, it is a ChatGPT UI job.

## PLACEHOLDER amounts written

**None.** World Tree payouts are left to the hook for Phil's King/Queen design. Every other event already had amounts in code.

## Tests

- `tests/test_event_rewards_1216.js` (new, registered in run_all_tests.sh):
  - **Pure part:** World Tree points, tie-break, buff, regen, stay, caps, and one identical result per event. The Skyfall table has no guild exp and the same amounts. The flags default ON.
  - **Server part (no env flags):**
    - Skyfall season mails pay once at the table amounts, and a restart pays nothing twice.
    - Guild level and exp are unchanged.
    - A new bracket escrows no weekly coins.
    - An old escrow pays 2000 once. The same requestId returns its receipt, and a new requestId pays nothing.
    - The ended World Tree event is settled once with the right points, winner and leader. The hook runs once, also after a restart.
    - City pay is on.
- `tests/test_worldtree_check_1216.js`: the acceptance test, brought over from claude/worldtree-check-1216 db00807ec. Only the rig changed (a 300 ms tick, and holds moved 40 min back on disk in Phase D). I19 checks the winner record and that the hook ran once.
- Updated tests: test_skyfall_season_rewards_1488 / _http_1488, test_guild_points_1513, test_major_war_1040 and test_city_garrison_1237 (oasis cap 10).

Cluster results (never main1, no tests on PC 1):

- cc3ba061e: 43 tests run (event_rewards, worldtree, siege, skyfall, arena, spire, world_city, city_pay, city_garrison, major_war, guild_points, lockdown_guild, arrival_order, live_helpers, guild_sites, timers_1507, patchnotes). 41 passed and 2 failed:
  - test_siege_batch_1522 failed because city pay ledger lines have random ids. Fixed in the test by normalising the ids, the same way the test already handles mail ids.
  - test_event_rewards_1216 failed because no city on the map pays the 50 rate. Fixed by checking only the rates that exist.
- ae44aa55f: the 6 tests involved were rerun and ALL SUITES GREEN. This includes WORLD TREE CHECK (31 pass, 0 fail) and EVENT REWARDS 1216 (36 pass, 0 fail).
- test_city_garrison_1237 is a browser test and is skipped on the cluster. Its oasis cap line now expects 10.
