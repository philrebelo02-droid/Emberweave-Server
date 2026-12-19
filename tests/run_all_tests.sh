#!/bin/bash
# ONE-COMMAND test runner (v232: genuinely green from a clean checkout).
#   npm ci && npx playwright install chromium && bash tests/run_all_tests.sh
# Works from a repo checkout (server.js at repo root) or a flat bundle dir.
# Fresh temp DB, two-phase ADMIN_IDS admin boot, every endpoint suite + probes + the ws and
# browser parity harnesses. `ws` and the Playwright browser are MANDATORY (set
# SKIP_BROWSER_PARITY=1 only for environments that genuinely cannot run a browser).
# Register caps are raised via env for fixtures only (REG_PER_MIN/REG_ACCOUNTS_PER_IP) — the
# production defaults are untouched. Cleanup signals ONLY the PID this runner started.
set -u
# Windows: the WindowsApps python3 is a Store stub (prints "Python was not found", exits non-zero), so the phase-1 admin bootstrap and every
# child test_*.sh that calls python3 fail. Put a working python3 shim first on PATH (a shell function would not reach the child scripts).
if ! python3 -c 1 >/dev/null 2>&1; then
  PYREAL=""; for c in python "py -3"; do if $c -c 1 >/dev/null 2>&1; then PYREAL="$c"; break; fi; done
  [ -z "$PYREAL" ] && { echo "FATAL: no working python3/python/py on PATH"; exit 1; }
  PYSHIM=$(mktemp -d); { echo "#!/bin/sh"; echo "exec $PYREAL \"\$@\""; } > "$PYSHIM/python3"; chmod +x "$PYSHIM/python3"; export PATH="$PYSHIM:$PATH"
fi
cd "$(dirname "$0")/.."   # v559: the runner cd-ed INTO tests/ and then called tests/... so every path resolved to tests/tests/... and the suite never ran
SRV=../server.js; [ -f ./server.js ] && SRV=./server.js
PORT=${PORT:-8871}; export PORT   # v1183: every suite follows PORT (the shell suites hard-coded 8871 - two suites on one PC collided)
DBDIR=$(mktemp -d); DB="$DBDIR/db.json"
# v1462: SIM_RESOLVE_WAIT_MS=10000 - the suite server waits up to 10 s for a campaign replay on the battle workers (live: 1.2 s, then checked later).
#   On a loaded suite host the replay took over 1.2 s and test_live_campaign / test_temple_replay saw the deferred answer (digestMatch null)
#   in 3 of 3 v1462 runs; the same tests pass 9/9 when the host is not loaded. The game is unchanged.
FLAGS="SIM_RESOLVE_WAIT_MS=10000 CAMP_RESOLVE_WAIT_MS=10000 ALLOW_NEW_GUESTS=1 VAULT_MIN_BATTLE_MS=0 DUNGEON_V2_ENABLED=true GEAR_V2_ENABLED=true GUILD_WAR_V2_ENABLED=true REG_PER_MIN=200 REG_ACCOUNTS_PER_IP=200 GLYPH_RL_PER_MIN=1000"
FAILED=0; SRV_PID=""
cleanup(){ if [ -n "$SRV_PID" ] && kill -0 "$SRV_PID" 2>/dev/null; then
  kill "$SRV_PID" 2>/dev/null
  for i in 1 2 3 4 5; do kill -0 "$SRV_PID" 2>/dev/null || break; sleep 0.4; done
  kill -0 "$SRV_PID" 2>/dev/null && kill -9 "$SRV_PID" 2>/dev/null; fi; SRV_PID=""; }
trap cleanup EXIT
note(){ echo; echo "== $1 =="; }

note "dependency check (npm ci covers these)"
if node -e "require('ws')" 2>/dev/null; then echo "  ws ✓"; else
  echo "  ✗ 'ws' is missing — run: npm ci"; exit 1; fi
BROWSER_OK=0
if node -e "const p=require('playwright');if(!require('fs').existsSync(p.chromium.executablePath()))process.exit(1)" 2>/dev/null; then BROWSER_OK=1; echo "  playwright chromium ✓"; else
  if [ "${SKIP_BROWSER_PARITY:-0}" = "1" ]; then echo "  (browser parity skipped by SKIP_BROWSER_PARITY=1)"; else
    echo "  ✗ Playwright Chromium missing — run: npm ci && npx playwright install chromium (or set SKIP_BROWSER_PARITY=1)"; exit 1; fi; fi

note "phase 1: boot + create admin account"
env $FLAGS DB_FILE="$DB" PORT=$PORT node "$SRV" > "$DBDIR/srv1.log" 2>&1 & SRV_PID=$!
sleep 1.5
DID=$(curl -s -X POST localhost:$PORT/api/register -H 'content-type: application/json' -d '{"name":"dev1","pass":"password1"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['profile']['id'])")
sleep 1.2; cleanup
[ -z "$DID" ] && { echo "FATAL: admin bootstrap failed (see $DBDIR/srv1.log)"; exit 1; }

note "phase 2: restart with ADMIN_IDS and run the endpoint suites"
env $FLAGS ADMIN_IDS=$DID DB_FILE="$DB" PORT=$PORT node "$SRV" > "$DBDIR/srv2.log" 2>&1 & SRV_PID=$!
sleep 1.5
for T in test_transform.sh test_glyphs.sh test_dungeon.sh test_gear.sh test_war.sh; do
  note "$T"; bash "tests/$T" | tee "$DBDIR/$T.out" | grep -E "✗|PASS:"   # v1009: every failing check is printed (tail -3 hid 25 test_war failures for weeks)
  grep -q "FAIL: 0" "$DBDIR/$T.out" || FAILED=1
done
note "test_ws_revoke.js"
node tests/test_ws_revoke.js || FAILED=1
if [ "$BROWSER_OK" = "1" ]; then
  note "test_parity_harness.js (real client/server field comparison in Chromium)"
  node tests/test_parity_harness.js || FAILED=1
  note "test_determinism.js (the real battle sim, same seed → same fight)"
  node tests/test_determinism.js || FAILED=1
  note "test_live_campaign.js (v270: the fight the player played IS the fight the server recorded)"
  node tests/test_live_campaign.js || FAILED=1
  note "test_temple_ui.js (the Temple panel boots in a real browser; card power parity) - v995, Temple audit #12"
  node tests/test_temple_ui.js || FAILED=1
  note "test_temple_replay.js (a campaign replay with server-owned Temple progress) - v995, Temple audit #12"
  node tests/test_temple_replay.js || FAILED=1
fi
note "test_temple_of_ash.js (every Phil ruling in server/temple-of-ash.js) - v995, Temple audit #12"
node tests/test_temple_of_ash.js || FAILED=1
note "test_wall_routes.js (4 Oct City Wall audit #14: xp potion, refine, summon, skill up, quest claim, ladder - refusals and one effect per requestId)"
node tests/test_wall_routes.js || FAILED=1
note "test_wallet_quest_claim.js (a signed-in quest is paid once by the server, never by a local earn)"
node tests/test_wallet_quest_claim.js || FAILED=1
note "test_account_world.js (4 Oct Account + World audits: balance reports, save shape/size, attack-report retired)"
node tests/test_account_world.js || FAILED=1
note "test_world_account_p2.js (4 Oct World + Account P2s: legacy routes retired, cities limited, guests send no email codes)"
node tests/test_world_account_p2.js || FAILED=1
note "test_gear_epoch.js (3 Oct Pool+Forge audit #8: after a reset the same gear packet crafts again)"
node tests/test_gear_epoch.js || FAILED=1
note "test_device_keys.js (4 Oct Account audit #11: device ids stored as hashes; raw keys migrated at boot; guests still resume)"
node tests/test_device_keys.js || FAILED=1
note "test_account_v1007.js (4 Oct Account re-audit N2/N6: the guest daily cap survives the sweeper; the save is one string)"
node tests/test_account_v1007.js || FAILED=1
note "test_gear_plan_run.js (4 Oct Forge re-audit #1: a Quick Build that stops partway equips nothing)"
node tests/test_gear_plan_run.js || FAILED=1
note "test_v1010.js (4 Oct re-audit: backup token header-only, feedback inbox cap, one tx-spend requestId per offer, Emberdraft claim kept on a failed save)"
node tests/test_v1010.js || FAILED=1
note "test_v1011.js (4 Oct re-audit: heavy reads throttled per account; Tower refusals 400; Province reads write only on change)"
node tests/test_v1011.js || FAILED=1
note "test_admin_delete_guild.js (4 Oct re-audit Guild #5: a deleted account leaves its guild; leadership passes on; an emptied guild disbands)"
node tests/test_admin_delete_guild.js || FAILED=1
note "test_save_lost_1372.js (v1372 SAVE LOST: a failed debounced save, or a failed group save that cancelled its timer, schedules a full retry - an acked writeDB() change reaches disk; dd1808c0 control fails both)"
node tests/test_save_lost_1372.js || FAILED=1
note "test_v1013.js (4 Oct re-audit Account N12 N16: replay chip shape; world chat only to signed-in chat sockets; no switch code while suspended)"
node tests/test_v1013.js || FAILED=1
note "test_feedback_api.js (player reports, dev-only feed, durable acknowledgment; wired v1013 - re-audit Arena N16)"
node tests/test_feedback_api.js || FAILED=1
note "test_banner_offline.js (4 Oct re-audit Guild #8: the raw word offline never reaches a player)"
node tests/test_banner_offline.js || FAILED=1
note "test_v1015.js (4 Oct re-audit Arena N7: rewarded runs left come from the server)"
node tests/test_v1015.js || FAILED=1
note "test_reset_recovery.js (4 Oct re-audit Account N7: a stranger cannot use up an account's password-recovery codes or guesses)"
node tests/test_reset_recovery.js || FAILED=1
note "test_arena_atomic.js (4 Oct release review #8: an arena win never reaches the disk without its receipt)"
node tests/test_arena_atomic.js || FAILED=1
note "test_net_gate.js (Phil 4 Oct: no play without the server - net gate; new accounts start from the starter ledger, M13)"
node tests/test_net_gate.js || FAILED=1
note "test_tank_hp.js (Phil 4 Oct: magic tanks ~18k, melee tanks ~22k at max from glyphs + base stats; old Bastion boards recomputed)"
NODE_PATH=${NODE_PATH:-} node tests/test_tank_hp.js || FAILED=1
note "test_auto_ult.js (Phil 4 Oct: a full-auto fight casts the player side's ultimates too - bot-city marches never did)"
node tests/test_auto_ult.js || FAILED=1
note "test_hero_keys_1023.js (Phil 4 Oct: real names - 20 hero keys renamed; saved data renamed once at boot)"
NODE_PATH=${NODE_PATH:-} node tests/test_hero_keys_1023.js || FAILED=1
note "test_glyph_paths_1022.js (Phil 4 Oct balance layer 1: boards banked under the old glyph paths are recomputed once at boot)"
NODE_PATH=${NODE_PATH:-} node tests/test_glyph_paths_1022.js || FAILED=1
note "test_player_truth.js (v270: the campaign result is the player's own transcript, replayed)"
node tests/test_player_truth.js || FAILED=1
note "test_campaign_player_truth.js (28 Sep fight rule: the witnessed win is paid on a replay mismatch, once; a malformed verdict is refused)"
PORT=$PORT node tests/test_campaign_player_truth.js || FAILED=1
note "test_authority_hardening.js (v272: a forged line-up cannot buy power)"
node tests/test_authority_hardening.js || FAILED=1
note "test_audit_response.js (v273: unverified-on-mismatch, resume, server-owned grants, blob stripped)"
node tests/test_audit_response.js || FAILED=1
note "test_action_stream.js (v274: live action receipts — the server owns the sequence and the tick)"
node tests/test_action_stream.js || FAILED=1
note "test_forged_state.js (v274: forged local gear/wallet/progression cannot reach a battle)"
node tests/test_forged_state.js || FAILED=1
cleanup
note "Witches Hut and world-map mechanics (server-side checks)"
node tests/mine-no-daily-cap-http.cjs || FAILED=1
node --test tests/mine-no-daily-cap.test.js tests/durability-compatibility.test.js tests/durable-commit.test.js tests/durable-routes.test.js tests/pool-wish-durable.test.js tests/watch-report-durable.test.js tests/quest-chain-durable.test.js tests/witches-hut.test.js tests/witches-hut-api.test.js tests/world-location.test.js tests/world-mines.test.js tests/world-mine-realtime.test.js tests/world-pvp-realtime.test.js tests/world-war-current.test.js tests/world-bot-roster.test.js tests/world-tree-control.test.js tests/world-realm.test.js tests/world-tree-steps.test.js tests/world-tree-art.test.js tests/world-tree-calendar.test.js tests/world-tree-realm-event.test.js || FAILED=1
note "test_crash_idempotency.sh (v273: a reward cannot be paid twice across a crash)"
bash tests/test_crash_idempotency.sh || FAILED=1

note "probes (no server needed)"
node tests/test_hero_profiles.js || FAILED=1
node tests/test_hero_id_rename.js || FAILED=1
node tests/test_sim_parity.js || FAILED=1
node tests/test_glyph_flow.js || FAILED=1
node tests/test_vault_gate.js || FAILED=1
node tests/test_war_bracket.js || FAILED=1
node tests/test_campaign_curve.js || FAILED=1
note "test_stage_curve_1489.js (lockdown v1489 Smooth stage curve, Phil 29 Nov Bosses may jump more: every Normal / Elite / Veteran card never drops and no non-boss stage rises over 20%; only the cards of 1-1..1-3, 1-5..1-9, 10-1..10-3 moved; Elite x1.5 / Veteran x2; CONTROL: 04516018d jumps at exactly 1-4, 1-7, 10-1)"
node tests/test_stage_curve_1489.js || FAILED=1
note "test_passive_swing_1489.js (Phil 3 Dec Fix passives too: no basic-attack blow lands under a timed passive clip; engine tick-for-tick identical with and without the renderer fix; CONTROL: the v1473 renderer lands some)"
node tests/test_passive_swing_1489.js || FAILED=1
note "test_early_ultimates_1489.js (Phil 3 Dec Make 1-3 and 1-4 need one: starter trio at the new-player level (from first-clear XP) on 1-1..1-5 with / without ultimates on the real engine; 1-1/1-2 easy, 1-3/1-4 won with ultimates and lost without, 1-5 unchanged; only 1-3/1-4 enemies tuned, all portals; CONTROL: 04516018d 1-3/1-4 won without)"
node tests/test_early_ultimates_1489.js || FAILED=1
note "test_talent_era_1216.js (v1216 Phil 16 Dec Need a seriously rebalance of the campaign and vault since we added talents: Normal 1-6..16-10 and Vault 1-100 enemies x their measured d for a 30% win at 85% of a fully built account of the required level (spec 24 Nov, boss 1-10 = 9 .. 16-10 = 86, Vault 10 .. 86); card = required level + power, 20% rule kept; tutorial 1-1..1-5, Bonus, Elite, Veteran, Province, rewards unchanged; CONTROLs)"
node tests/test_talent_era_1216.js || FAILED=1
node tests/test_farm_map.js || FAILED=1
node tests/test_flags_default.js || FAILED=1
node tests/test_power_sources.js || FAILED=1
node tests/test_prayer_authority.js || FAILED=1
node tests/test_world_mine_durable.js || FAILED=1
node tests/test_watch_privacy.js || FAILED=1
note "test_watch_eta_1216.js (v1543 Watch Tower: a reported march stays until it arrives and its ETA counts down; arrived marches go; a reported eta is capped at 24 h)"
node tests/test_watch_eta_1216.js || FAILED=1
note "test_tutorial_text_1217.js (v1551: three guide lines say the live rules - Veteran needs 3 stars on all ten Elite stages, guild Contribute = pick 1 of 3 offers up to 10 a day, Market = hero fragments + glyph fragments + two completed glyphs; 16 languages, sources, EW_LANG_EN / EW_LANG_V)"
node tests/test_tutorial_text_1217.js || FAILED=1
note "test_shop_text_1217.js (v1553: three shop / guild texts say the live rules - the Arena shop sells Grosk and Zahri fragments, Spire Coins also come from the Shady Market, a max-level guild keeps building points for research; 16 languages, sources, error-codes.js, EW_LANG_EN / EW_LANG_V / EW_LANG_CV)"
node tests/test_shop_text_1217.js || FAILED=1
note "test_spire_board_1555.js (v1555: the Bulletin Board Spire rankings go by the highest Swarm Spire Story stage cleared (led.spire.first), not the old tower floor; Stage {n} in 16 languages; patch note 1.9.99 (v1562) in 15 languages + en-XA)"
node tests/test_spire_board_1555.js || FAILED=1
note "test_talent_rank_totals_1557.js (v1557 Phil 17 Dec: talent tooltips show the total at the rank - Close the Ranks 1.5 m at 3/3; every per-rank amount of every talent of every hero equals the fight's own number, in a straight line, at ranks 0 / middle / max; CONTROL)"
node tests/test_talent_rank_totals_1557.js || FAILED=1
note "test_skill_hold_1567.js (v1567 Phil 17 Dec: hold the Skills + - first buy at 1 s, then gaps 0.5/0.4/0.3/0.2/0.1 s on a fake clock, stops at no gold / cap / error / release, never two requests open; contextmenu stop + touch-callout; /api/skill/upgrade own 900-a-minute limit, 600 a minute never refused)"
node tests/test_skill_hold_1567.js || FAILED=1
node tests/test_world_city_recall.js || FAILED=1
note "test_world_march_picker_stability_1488.js (stable rally actions and visible refusal without losing the selection)"
node tests/test_world_march_picker_stability_1488.js || FAILED=1
note "test_tower_server.js (3 Oct audit P0: the Tower of Trials is server-owned; v948 numbers floor by floor)"
node tests/test_tower_server.js || FAILED=1
note "test_durable_buildings.js (3 Oct audit: Vault/Hut/Emberdraft/trial/Well answer 503 on a failed save, nothing moves)"
node tests/test_durable_buildings.js || FAILED=1
note "test_well_audit.js (3 Oct audit: Starless Well held-fight double pay + forged sweep path)"
node tests/test_well_audit.js || FAILED=1
note "test_witch_client_rid.js (3 Oct audit: Witches Hut keeps one requestId until a definite answer)"
node tests/test_witch_client_rid.js || FAILED=1
note "test_ed_buy_rid.js (3 Oct audit: Emberdraft buy keeps one requestId until a definite answer)"
node tests/test_ed_buy_rid.js || FAILED=1
note "test_well_pending_resend.js (3 Oct audit: a lost Well result is re-sent with the same requestId on the next Well load)"
node tests/test_well_pending_resend.js || FAILED=1
note "test_vault_pending_resend.js (3 Oct audit: a lost Vault floor result is re-sent with the same requestId before any new floor)"
node tests/test_vault_pending_resend.js || FAILED=1
note "test_pending_ownership.js (3 Oct: saved results keyed by the real ACC.id, account-fenced, kept on uncertain replies)"
node tests/test_pending_ownership.js || FAILED=1
note "test_ed_prev_attempt.js (3 Oct audit: a match started on another device does not strand the first match claim)"
node tests/test_ed_prev_attempt.js || FAILED=1
note "test_audit_small_fixes.js (3 Oct audit: Vault paid sweep floor check first; Emberdraft buy level 25; Emberdraft state by GET)"
node tests/test_audit_small_fixes.js || FAILED=1
note "test_well_state_read.js (3 Oct audit: a Well state read saves only when it changed the run)"
node tests/test_well_state_read.js || FAILED=1
note "test_well_sweep_1110.js (v1110: a Well sweep pays 80% of a played run; every fight a potion; every chest diamonds)"
node tests/test_well_sweep_1110.js || FAILED=1
note "test_well_balance_1561.js (v1561 Phil 17 Dec It needs a similar balance: Starless Well enemies at the player level, one row per level 61..100, Normal last boss = 24 Nov spec point measured with talents, smooth over levels, bosses 20-35% over the fights before them, live in-run ramp kept, Hard same k; CONTROL)"
node tests/test_well_balance_1561.js || FAILED=1
note "test_engine_fixes_1114.js (v1114: chantzone/hornetswarm level once, Magic counters off AP, airborne counts down)"
node tests/test_engine_fixes_1114.js || FAILED=1
note "test_battle_load_1120.js (v1120: spell plates share one sheet, auto-attack balls / Fritz bolt / void zone on the loading list, stall-based load gate with 45 s ceiling; control: v1119 fails all)"
node tests/test_battle_load_1120.js || FAILED=1
note "test_server_down_1120.js (v1120: connection-lost screen names the server, DOWN on serverDown, lists other servers, Retry feedback + reconnect, socket drop checks at once; control v1119)"
node tests/test_server_down_1120.js || FAILED=1
note "test_vault_status_client.js (3 Oct audit: an unreachable Vault no longer renders the legacy Challenge Dungeon)"
node tests/test_vault_status_client.js || FAILED=1
note "test_witch_state_rate.js (3 Oct audit: Witches Hut state reads limited to 60 a minute)"
node tests/test_witch_state_rate.js || FAILED=1
note "test_vault_underpower_review.js (Phil 3 Oct: a Vault win below 80% of recommended power files a review case for Ember)"
node tests/test_vault_underpower_review.js || FAILED=1
note "test_resource_names_costs.js (Phil 3 Oct: Emberite/Voidglass/Starsilver/Cinderwood; every skill costs 2 equal materials)"
node tests/test_resource_names_costs.js || FAILED=1
note "test_academy_economy.js (Phil 3 Oct: Academy to 120, all-four costs, hourly income; Witches Hut upgrade = half Academy + 75% brew)"
node tests/test_academy_economy.js || FAILED=1
note "test_academy_read_durable.js (3 Oct release review: a read that pays Academy income commits durably; refused save -> 503, nothing moves)"
node tests/test_academy_read_durable.js || FAILED=1
note "test_mine_levels_ten.js (Phil 3 Oct: region mines 1-6, level 6 at the edge; wild 7-10; nodes keep place/id)"
node tests/test_mine_levels_ten.js || FAILED=1
note "test_world_mine_sync_levels.js (v1131: the signed-in map client accepts every level the server deals, 1-10; live field + levels 1-10 all kept; 0/11 refused; control: v1130 sync file drops the field)"
node tests/test_world_mine_sync_levels.js || FAILED=1
note "test_market_harden.js (3 Oct Market audit: never-sold hero fragments refused; meal at full stamina refused; spend/earn durable)"
node tests/test_market_harden.js || FAILED=1
note "test_earn_closed_1216.js (v1216, Ember sweep 24: /api/tx/earn pays nothing for any reason - EARN_RULES empty; 119 reason x currency pairs refused, wallet unchanged)"
node tests/test_earn_closed_1216.js || FAILED=1
note "test_pool_forge_harden.js (3 Oct Pool/Forge audit: gear only on owned heroes; free diamond wish countdown = New York midnight)"
node tests/test_pool_forge_harden.js || FAILED=1
note "test_star_track.js (3 Oct Market audit #1: the campaign star track is server-owned; tx/earn stars removed)"
node tests/test_star_track.js || FAILED=1
note "test_signin.js (3 Oct Market audit #1: the daily sign-in is server-owned; tx/earn signin removed)"
node tests/test_signin.js || FAILED=1
note "test_guild_shop.js (3 Oct Market audit #1: guild shop currency items are server purchases; tx/earn guildshop removed)"
node tests/test_guild_shop.js || FAILED=1
note "test_arena_guild_harden.js (3 Oct Arena+Guild audits: elite route retired, sweep dedupe, raid replay-or-nothing, contribute at max, arena level 10)"
node tests/test_arena_guild_harden.js || FAILED=1
note "test_proto_keys.js (4 Oct City Wall audit #1/#3: prototype-named request values refused before any route; /api/daily retired)"
node tests/test_proto_keys.js || FAILED=1
note "test_glyph_durable.js (4 Oct City Wall audit #4: a glyph build is saved before it is acknowledged; 503 on a failed save)"
node tests/test_glyph_durable.js || FAILED=1
note "test_guild_durable.js (4 Oct Guild audit #5: contribute and raid start are durable commits with the guild)"
node tests/test_guild_durable.js || FAILED=1
note "test_pool_forge_p2.js (3 Oct Pool+Forge audit #5 #18: legacy eq/craft retired; pool wishes rate-limited)"
node tests/test_pool_forge_p2.js || FAILED=1
note "test_account_lockout.js (4 Oct Account audit #5 #10 #17: per-IP lockout, server logout, in-game NPC names)"
node tests/test_account_lockout.js || FAILED=1
note "test_watch_report_rate.js (3 Oct Guild audit #7: an unchanged watch report does not save; 12 changed a minute)"
node tests/test_watch_report_rate.js || FAILED=1
note "test_raid_durable.js (3 Oct Guild audit #2: the raid result saves the reward and the guild together, 503 on a failed save)"
node tests/test_raid_durable.js || FAILED=1
note "test_skyfall_ghost.js (3 Oct Guild audit #6: a deleted guild leaves Skyfall registration; the lock drops ghosts)"
node tests/test_skyfall_ghost.js || FAILED=1
note "test_guild_p2.js (3 Oct Guild audit #11 #12 #13: guild name rules, no literal entities, no banners in browse)"
node tests/test_guild_p2.js || FAILED=1
note "test_wall_guards.js (4 Oct City Wall audit #6: a skill the hero's quality has not unlocked cannot be upgraded)"
node tests/test_wall_guards.js || FAILED=1
note "test_temple_acad_p2.js (4 Oct Temple+Academy audit #6 #7 #13 #14)"
node tests/test_temple_acad_p2.js || FAILED=1
note "test_atkspd_clip_1024.js (v1024: every attack-speed source speeds the attack/crit clip and the blow lands on its contact frame; Bloodthirst)"
node tests/test_atkspd_clip_1024.js || FAILED=1
note "test_account_wide_1035.js (v1035: a ban and a password reset on the account server follow the account to Servers 2-4; two real servers)"
node tests/test_account_wide_1035.js || FAILED=1
note "test_signup_gate_1184.js (v1184: password hashing off the main thread, each server hashes its own players, look-alike name index = the old scan, lockout, three real servers)"
node tests/test_signup_gate_1184.js || FAILED=1
note "test_signin_hash_helpers_1491.js (v1491 sign-in hashes on the helpers: sealed wire, real server + helper - every stored hash = pbkdf2Sync 210k, wrong passwords refused, no password on the wire or in logs, wrong key / no-hash helper fall back to local, a lying helper is caught by the spot check, main thread answers during a burst)"
node tests/test_signin_hash_helpers_1491.js || FAILED=1
note "test_group_save_1036.js (v1036: 60 durable actions at once share a few whole-world saves; a failed save answers 503, reaches no disk and is undone)"
node tests/test_group_save_1036.js || FAILED=1
note "test_battle_workers_1036.js (v1036: city battles run on a worker thread and replay to the same winner on the ordinary engine; SIM_WORKERS=0 control)"
node tests/test_battle_workers_1036.js || FAILED=1
note "test_small_receipts_1490.js (v1490: a request receipt keeps the answer without its ledger + an outcome hash; campaign resolve receipts last 30 min >= the client retry window read from the page, the rest 1 h; a resend with the SAME requestId pays once on a real split-store server; ~0.7 KB per fight on disk vs ~6.4 KB; an old world with whole receipts loads small; heap vs MemoryHigh check; control f0fb8b6fb saves whole answers)"
node tests/test_small_receipts_1490.js || FAILED=1
note "test_rolling_log_1490.js (v1490: capped logs in the ledger - led.txs, led.battleReceipts - go to the save journal as drop-front + append (~0.2 KB, was ~26 KB a fight); 3,000 random edits give back the player; a middle edit is written whole; journal-v2 manifest before the first such line; a v1 world loads; v1489 refuses a v2 world; control: an apply ignoring the shift is caught)"
node tests/test_rolling_log_1490.js || FAILED=1
note "test_backup_child_1490.js (v1490: the hourly backup is written by a child process from the committed store files - equal to the world, journal included; the pinned backup is a hard link; the pin rule is unchanged; the off-site push sends the newest backup file and skips a world over 100 MB; checkpoint shards fsynced one by one, no whole-filesystem flush at the commit)"
node tests/test_backup_child_1490.js || FAILED=1
note "test_save_fast_1516.js (v1516: at 2,000 players a save stringifies only the players it names on the main thread, the io worker makes the patch; presence and pruned receipts stringify nobody; a save naming no players is a scan in <100 ms steps that writes only what changed; a full save runs in steps too; a player deleted before its first write since boot leaves the disk; saves asked during a scan land after it; backups paced, older ones gzipped with their mtime, recover reads .gz; control 6a4566862: the id-less save is one long step)"
node tests/test_save_fast_1516.js || FAILED=1
note "test_save_declared_1519.js (v1519: campaign start and every durable idem action declare no shared piece - their saves stop stringifying the whole shared world; verifier finds nothing undeclared; rewards and receipts on disk after a hard kill; DB_STORE_DECLARED=0 compares every piece again)"
node tests/test_save_declared_1519.js || FAILED=1
note "test_store_memory_1519.js (v1519: under non-stop saves the io worker heap is back to the same low after every checkpoint and holds about the journal's bytes between them - not slices of whole player arrays; DB_STORE_DETACH=0 control holds far more)"
node tests/test_store_memory_1519.js || FAILED=1
note "test_timer_saves_1521.js (v1521: the City Wall grace timer settles castles through the group save - no whole-world save on the game thread, nothing waits on the io worker; on disk after a hard kill; DB_TIMER_BATCH=0 control saves the whole world each time)"
node tests/test_timer_saves_1521.js || FAILED=1
note "test_speed_1522.js (v1522: card power by stamp + castle rows rebuilt only on change - every cached row and card byte-identical to a fresh build after 1,000 random route changes, at shield/title/boost/wall time crossings and after a restart; off switches DB_POWER_STAMP=0 CITY_ROWS_DIRTY=0)"
node tests/test_speed_1522.js || FAILED=1
note "test_rank_stale_1524.js (v1524: a rankings reader past the minute is answered at once from the last finished list while the new one builds; BB_RANK_STALE=0 off)"
node tests/test_rank_stale_1524.js || FAILED=1
note "test_bb_accuracy_1217.js (v1556 candidate, Phil 17 Dec: every Bulletin Board board accurate - sorted, top 100, no bot/banned/deleting/test rows, Your rank = its row - and real time: progress made through the real game routes shows at once for the player and within a few seconds for others; the open board re-reads its tab)"
node tests/test_bb_accuracy_1217.js || FAILED=1
note "test_hunt_bulletin_rankings.js (v1376: every Bulletin Board board from the server records, bots/banned/deleting left out, top 100; joined the suite with v1556)"
node tests/test_hunt_bulletin_rankings.js || FAILED=1
note "test_bulletin_board_retry_scope.js (v1484: a failed tab read is fetched again; a reply is drawn only on the same account and tab; joined the suite with v1556)"
node tests/test_bulletin_board_retry_scope.js || FAILED=1
note "test_bulletin_journal_progress.js (v1484: the personal Journal uses the server counts; joined the suite with v1556)"
node tests/test_bulletin_journal_progress.js || FAILED=1
note "test_reply_wait_1524.js (v1524: save-stats speed.replyWait splits a reply that waited for its save into handler / queued / trip; speed.ckpt wall vs work and save log MB)"
node tests/test_reply_wait_1524.js || FAILED=1
note "test_group_commit_1490.js (v1490: the io worker appends every waiting save and makes them durable with ONE journal fsync before answering any; a failed group fsync fails them all and breaks the journal until a full save; 60 saves at once read back)"
node tests/test_group_commit_1490.js || FAILED=1
note "test_ckpt_saves_first_1490.js (v1490: while saves keep coming, the io worker runs a checkpoint step at most every 100 ms - saves first; checkpoints still finish; slow steps in save-stats)"
node tests/test_ckpt_saves_first_1490.js || FAILED=1
note "test_ckpt_offload_1522.js (v1522: checkpoint shards and pieces run on their own thread - saves never wait behind a slow step (max < 400 ms against 400 ms steps; DB_CKPT_OFFLOAD=0 control waits); the same world on disk; the same file bytes as the io worker step)"
node tests/test_ckpt_offload_1522.js || FAILED=1
note "test_ckpt_ahead_1524.js (v1524: checkpoint shards handed to the checkpoint thread up to 4 ahead - a checkpoint takes about its work, not 1.7x; the save log peaks lower; same world; DB_CKPT_AHEAD=1 off)"
node tests/test_ckpt_ahead_1524.js || FAILED=1
note "test_group_budget_1522.js (v1522 Ember SAVE WORKER 7S: a save group stops taking saves after DB_GROUP_BUDGET_MS of work - smaller groups, shorter answer waits, the same world on disk; manifest flush / rename and full-save write timings in save-stats)"
node tests/test_group_budget_1522.js || FAILED=1
note "test_world_store_1037.js (v1037: per-player storage - partial saves, all-or-nothing commits, hard-kill survival, split <-> one-file conversion; one-file control)"
node tests/test_world_store_1037.js || FAILED=1
note "test_world_load_guard_1183.js (v1183: a world that will not load never becomes an empty world; durable saves; pinned backup; push guard; recover tool; live-code control fails)"
node tests/test_world_load_guard_1183.js || FAILED=1
note "test_world_guard_layouts_1185.js (v1185: the v1183 guard in the pieces / journal layouts - flush before every manifest swap, journal lines fsynced, one .m copy, recover from .m and from the files alone with a folded journal left over; pre-guard control)"
node tests/test_world_guard_layouts_1185.js || FAILED=1
note "test_ledger_partial_1185.js (v1185: a new account's first ledger saves that player, not the whole world - 0 full saves for ten new accounts, all on disk after a hard kill; 18bdade2 control makes one full save each)"
node tests/test_ledger_partial_1185.js || FAILED=1
note "test_save_partial.js (v1124: campaign start+resolve and the other per-player routes save only their player's shard; an id-less writeDB stays full; two players + the shared world survive a hard kill; restart keeps progress; v1123 control)"
node tests/test_save_partial.js || FAILED=1
note "test_map_delta.js (v1124: world map deltas - no teams in the list, only changed castles since the client's rev, gone list, team on tap, new epoch after a restart; v1127: the whole-map list is refused, 59eaefba control)"
node tests/test_map_delta.js || FAILED=1
note "test_overload_1124.js (v1124: one battle worker, 400 players - resolves answer from the player's result and are checked later or shed, no main-thread replays, quiet within seconds after; 103eb989 control stalls)"
node tests/test_overload_1124.js || FAILED=1
note "test_check_helpers_1124.js (v1124: fight checks go to the helpers only - none on the server's own worker, refused at once when every helper slot is taken, per-helper numbers published; no-helper control checks locally)"
node tests/test_check_helpers_1124.js || FAILED=1
note "test_map_zoom_gate.js (v1127 zoom gate: no castle/mine request or element above the close picture level, your castle + targets as small markers, the server refuses the whole-map list and views over 6 x 6 tiles; 59eaefba control fails)"
node tests/test_map_zoom_gate.js || FAILED=1
note "test_chat_cap.js (v1127 chat cap: every channel keeps its last 100 lines on the server, on disk and on the device; reported lines stay in the report store through the cap, a save and a hard kill; 59eaefba control fails)"
node tests/test_chat_cap.js || FAILED=1
note "test_world_pieces.js (v1127 shared-world pieces: a chat line writes only the chat piece + a small manifest, undeclared saves write only changed pieces, failures at any file keep the committed world, hard kills lose no acknowledged action, old layouts migrate, DB_STORE_PIECES=0 / downgrade roll back and 59eaefba refuses the pieces layout; 59eaefba control rewrites the whole shared world)"
node tests/test_world_pieces.js || FAILED=1
note "test_attack_copy.js (v1127 per-attack copy on first touch: 8 attack pairs x 2 rounds give replies and accounts identical to 59eaefba's whole copies, fewer bytes copied; a copy that hides the hero ledger is caught)"
node tests/test_attack_copy.js || FAILED=1
note "test_war_watch_1491.js (v1491 faster map landings: the New York offset kept per UTC hour = v1490 at 100k+ times; the war watch copied entry by entry acts like a whole copy (400 random runs); real attacks with a 1,500-entry watch give replies, accounts and watch identical to v1490, one entry copied per landing)"
node tests/test_war_watch_1491.js || FAILED=1
note "test_helper_roles.js (v1127 helper roles: the mode table, a war spike never puts live battles on the async node while the campaign backlog drains at the reserved rate, live gets every slot when nothing waits, the nodes are borrowed only when every live helper is down, the PC leans async on a long backlog, event-driven dispatch; 59eaefba pool control)"
node tests/test_helper_roles.js || FAILED=1
note "test_check_backlog.js (v1127 check recordings in <DB_FILE>.checks, not the player shards: receipts carry a marker only, a hard kill loses no waiting check, orphans dropped, a helper drains them, flagged fights keep their recording; 59eaefba control)"
node tests/test_check_backlog.js || FAILED=1
note "test_save_io.js (v1128 save file work on the store io worker: on a slow disk the event loop keeps answering and makes no world-file call, hard kills with saves queued lose no acknowledged action, a failed worker save answers 503 and is undone, DB_STORE_IO=sync still saves; c9f40cd8 control blocks)"
node tests/test_save_io.js || FAILED=1
note "test_store_diff.js (v1128 player / piece patches: 5,000 random edits applied in order give back the player; a broken apply is caught)"
node tests/test_store_diff.js || FAILED=1
note "test_save_journal.js (v1128 journal layout: a save appends only what changed - 0.8 KB and no file per war declaration on a 3,000-player world; checkpoints, torn lines, orphans; hard kills with checkpoints lose nothing acknowledged; pieces world migrates, DB_STORE_JOURNAL=0 / downgrade roll back, c9f40cd8 refuses the journal; c9f40cd8 control rewrites a shard per declaration)"
node tests/test_save_journal.js || FAILED=1
note "test_save_dirty.js (v1128 dirty tracking: a sweep writes exactly the players marked dirty and stringifies no clean one - journal and pieces layouts; presence reaches disk within ~2 s even when nothing else saves; the verifier still counts undeclared changes; c9f40cd8 control: presence never saved while idle, sweeps stringify whole slices)"
node tests/test_save_dirty.js || FAILED=1
note "test_chat_fanout.js (v1128 chat fan-out: 119 listeners get 30 lines in one order as text, long lines whole, block list and whispers kept, replies after queued lines; 0.04 socket writes per line per listener; c9f40cd8 control: 2.08)"
node tests/test_chat_fanout.js || FAILED=1
note "test_live_helpers.js (v1129 live battles: Skyfall and World Tree fights on a real live helper, 0 on the main thread; no helper -> 503 busy + retry, the same requestId fights later; a pool peak drains FIFO with a bounded queue and wait; results byte-identical to the main-thread functions; the client retries busy fights; 6bfeb24d control)"
node tests/test_live_helpers.js || FAILED=1
note "test_piece_flags.js (v1134 piece dirty flags + receipt index: a save on 32,000 receipts walks none of them, an unnoted receipt is picked up by the slice-0 walk; a save that names no pieces stringifies none of the big flagged ones (tokens, feedback, reports, watch, byName, ipAccounts, devices, guestByDevice) - journal + pieces layouts; whole and per-key marks reach disk (a key mark = a patch of that key); an unmarked change is found by the sweep audit and counted; real server: sign-in/logout/guest/report/watch on disk after a hard kill, verify 0, 0.7 vs 10 ms per cloud save; f2043269 control)"
node tests/test_piece_flags.js || FAILED=1
note "test_busy_shed.js (v1134 early busy: main thread ~95% busy -> polls answered 503 busy + Retry-After at once, actions less often, health/dev never, a refused save changed nothing, idle = 0 refused, off on NODE_ENV=test unless BUSY_SHED=1; f2043269 control refuses none)"
node tests/test_busy_shed.js || FAILED=1
note "test_internal_save_stats_1183.js (v1183: loopback-only save counters for the deploy's on-box check - layout, io.failed; 404 through the tunnel; no player data; v1182 control has none)"
node tests/test_internal_save_stats_1183.js || FAILED=1
note "test_march_retention_1038.js (v1038: settled city/mine marches are held 2 days, then let go - for every player; unfinished kept; v1037 control)"
node tests/test_march_retention_1038.js || FAILED=1
note "test_march_slim_1520.js (v1520: settled marches are small - a siege keeps its holder's own fields, not the live site + garrison; no Witches Hut copy (a resend gets the current one); no squad snapshots after a fight; old fat records slimmed on next use; march list + reports identical; 100 War reports kept; DB_MARCH_SLIM=0 control; World Tree anchor warning once)"
node tests/test_march_slim_1520.js || FAILED=1
note "test_sim_helper_1039.js (v1039: battle helpers - a backed-up pool shares battles with server/sim-helper.js; identical results, spot checks; wrong key / other engine / busy / dead helper fall back locally; no-helper control)"
node tests/test_sim_helper_1039.js || FAILED=1
note "test_major_war_1040.js (v1040: battle helper major-war mode - below-normal priority and more battles at once on World Tree day or unbroken strain; real server on/off World Tree day)"
node tests/test_major_war_1040.js || FAILED=1
note "test_cluster_help_1041.js (v1041: the cluster helps itself - tier 1 cluster before tier 2 PC, dedicated serve lists, shared half-machine share, a strained home server refuses help, phase file live, loopback-only strain endpoint)"
node tests/test_cluster_help_1041.js || FAILED=1
note "test_war_reports_1042.js (v1042: receipts 1 h; both players get the city attack report with the fight in war mail; war tab keeps 100 (v1515); one report per march)"
node tests/test_war_reports_1042.js || FAILED=1
note "test_reports_client_1515.js (v1515 Phil 10 Dec: battle reports live on the device - the server keeps a report until the device has collected it AND it is an hour old (59 min kept, 61 min gone), an offline defender's report stays until fetched, settled marches keep a small receipt so a retry never pays twice, Skyfall fights 4 h after the round's last fight with results + history kept, Arena top picks + defence records untouched, the device keeps 50 War reports in IndexedDB and acks after storing, gain log 200)"
node tests/test_reports_client_1515.js || FAILED=1
note "test_share_rule_1043.js (v1043: one slow second is not strain - 3 of 5 seconds is; helpers count battles per server)"
node tests/test_share_rule_1043.js || FAILED=1
note "test_konwu_1044.js (v1044: KonWu Phantom Step dropkick - 8 m knockback, stun, 1.5x chase; 5 m Cleaving Arc; the eight new sheets)"
node tests/test_konwu_1044.js || FAILED=1
note "test_grok_fx_1044.js (v1044: Grok's fifteen spell plates - sheet sizes, display time = sheet length, Perfect Pitch / Deep Reserves hooks)"
node tests/test_grok_fx_1044.js || FAILED=1
note "test_toxic_breath_1045.js (v1045: Bloatus Toxic Breath - plume from the mouth on the exhale, cast 0.9 s, no swing during the breath)"
node tests/test_toxic_breath_1045.js || FAILED=1
note "test_walk_loops_1047.js (v1047: each walk plays a measured stride loop - no wrap to the start pose, no still frames, no 1,0 tail)"
node tests/test_walk_loops_1047.js || FAILED=1
note "test_sound_1048.js (v1048: the sound system - silent on the server and in replays, never touches a fight; v1124: random ult line)"
node tests/test_sound_1048.js || FAILED=1
note "test_hero_voices_1124.js (v1124: Vael's voice - 3 ult lines + lore read, approved bytes, no orphans, not in the startup download)"
node tests/test_hero_voices_1124.js || FAILED=1
note "test_shop_1050.js (v1050: the diamond shop is server-side - purchases credited by the server, plans paid from purchased days, the old pack earn closed)"
node tests/test_shop_1050.js || FAILED=1
note "test_free_packs_1135.js (v1135: pre-beta free packs - every player takes any shop pack free via provider prebeta, server-credited, and since v1139 counted toward EGP/Patron like the paid pack (free:true); SHOP_FREE_PACKS=0 turns it off; control: BASE refuses the free claim)"
node tests/test_free_packs_1135.js || FAILED=1
note "test_veyr_undertow_1136.js (v1136: Veyr's Abyssal Undertow slows 2 s (ccDur) instead of silencing, same damage as BASE; Absalie's Event Horizon unchanged; fights without Veyr tick-identical to BASE; control: BASE fails the slow check)"
node tests/test_veyr_undertow_1136.js || FAILED=1
note "test_servers_1051.js (v1051: the in-game server list holds Servers 1-5; /switch forwards server 5)"
node tests/test_servers_1051.js || FAILED=1
note "test_temper_type_1054.js (v1054: Temper belongs to the item type - every copy, on every hero, one Temper; Resonance counts a type once)"
node tests/test_temper_type_1054.js || FAILED=1
note "test_sloe_volley_1069.js (v1069: Sloe ult arrow volley, staggered per target)"
node tests/test_sloe_volley_1069.js || FAILED=1
note "test_zahri_solar_1070.js (v1070: Solar Impalement burst rides the lance tip)"
node tests/test_zahri_solar_1070.js || FAILED=1
note "test_oakmir_roots_fx_1071.js (v1071: Deep Roots cage grows on the rooted ally)"
node tests/test_oakmir_roots_fx_1071.js || FAILED=1
note "test_zahri_stampede_trail_1072.js (v1072: Noonday Stampede flame trail)"
node tests/test_zahri_stampede_trail_1072.js || FAILED=1
note "test_oakmir_ult_badge_1073.js (v1073: Oakmir ult badge 0.45; the single-target badge path passes badgeSize)"
node tests/test_oakmir_ult_badge_1073.js || FAILED=1
note "test_linnet_rewind_1074.js (v1074: Rewrite the Pattern swirl over every ally the rewind touches, the revived too)"
node tests/test_linnet_rewind_1074.js || FAILED=1
note "test_rafe_fortune_1075.js (v1075: Dead Man's Fortune tracer per shot, spark on the chest when it lands)"
node tests/test_rafe_fortune_1075.js || FAILED=1
note "test_sealing_wax_1076.js (v1076: Sealing Wax eruption then the wax pool for the coat)"
node tests/test_sealing_wax_1076.js || FAILED=1
note "test_final_candle_1077.js (v1077: Court of the Final Candle - wax spreads to 7 m, each hero encased when the edge reaches it)"
node tests/test_final_candle_1077.js || FAILED=1
note "test_exploits_1078.js (v1078 exploit scan: arena opponent must be offered, defender report = real squads, bot-castle loot no longer throws)"
node tests/test_exploits_1078.js || FAILED=1
note "test_arena_coins_1079.js (v1079 exploit scan #2: arena coins are the server's - the arena shop and coin packs are server purchases, tx/earn arenashop closed)"
node tests/test_arena_coins_1079.js || FAILED=1
note "test_scan2_1080.js (v1080 scan round 2: look-alike names refused, rename through the server, no castle for bots, no loot from an undefended castle)"
node tests/test_scan2_1080.js || FAILED=1
note "test_shields_1081.js (v1081 scan 2 #1: protection shields are the server's - bought, activated and checked on war/attack)"
node tests/test_shields_1081.js || FAILED=1
note "test_caps_1082.js (v1082 scan 3: no full charge for a clipped grant; guest rename; local guild diamonds)"
node tests/test_caps_1082.js || FAILED=1
note "test_abuse_1083.js (v1083 scan 5 batch A: reads save only on change, per-account limits, chat history/saves throttled, 1.2 MB saves, guild log caps)"
node tests/test_abuse_1083.js || FAILED=1
note "test_login_limit_1526.js (v1526: only failed sign-ins count toward the 15-a-minute address limit - 16 good sign-ins from one address all succeed, 16 wrong passwords get limited, a success takes back only its own hit, the per-account lockout unchanged; LOGIN_FAILS_ONLY=0 control)"
node tests/test_login_limit_1526.js || FAILED=1
note "test_store_plan_steps_1526.js (v1526: a whole-world scan on a busy event loop sizes its steps to the turn - done much sooner, saves behind it wait less, no long step, quiet = small steps, same world; DB_STORE_PLAN_TARGET_MS=0 control)"
node tests/test_store_plan_steps_1526.js || FAILED=1
note "test_store_scan_ends_1526.js (v1526b: a scan's receipt walk and its shared pieces go in turn-sized steps; changes between steps are kept; DB_STORE_SPLIT_ENDS=0 = v1526)"
node tests/test_store_scan_ends_1526.js || FAILED=1
note "test_save_routes_named_1526.js (v1526b: the gain / cheat-signal / report helpers name their player instead of a whole-world save; SAVE_ROUTES_NAMED=0 = v1526)"
node tests/test_save_routes_named_1526.js || FAILED=1
note "test_http_timeouts_1526.js (v1526: a call that never finishes its headers is closed within the headers timeout; HTTP_TIMEOUTS=0 = Node defaults)"
node tests/test_http_timeouts_1526.js || FAILED=1
note "test_skyfall_season_rewards_1488.js (season rewards queue + pay; v1526 the queue saves the named skyfallSeason piece)"
node tests/test_skyfall_season_rewards_1488.js || FAILED=1
note "test_skyfall_season_rewards_http_1488.js (season rewards over HTTP)"
node tests/test_skyfall_season_rewards_http_1488.js || FAILED=1
note "test_skyfall_season_rewards_client_1488.js (season rewards client view)"
node tests/test_skyfall_season_rewards_client_1488.js || FAILED=1
note "test_abuse_1084.js (v1084 scan 5 batch B: one replay per attempt in flight, pvp attack limit, report day cap)"
node tests/test_abuse_1084.js || FAILED=1
note "test_daykeys_1086.js (v1086 scan 7: the Temple module default day, the Vault rotation and reset time follow the 09:00 ET game day)"
node tests/test_daykeys_1086.js || FAILED=1
note "test_gates_1087.js (v1087 scan 8: Guild Hall level 13, Tower 40 / Vault 10 on trial resolve, Gauntlet retired, arena shop level 10, market shield per clock hour)"
node tests/test_gates_1087.js || FAILED=1
note "test_scan9_1088.js (v1088 scan 9: an arena win never pays less than a loss; replay chips keep only replay fields, units capped at 2,000 bytes)"
node tests/test_scan9_1088.js || FAILED=1
note "test_await_ledger_1089.js (v1089 scan 10: handlers take the ledger after their last await - bonus pot, bonus first clear, province, Emberdraft, Well, quests, academy)"
node tests/test_await_ledger_1089.js || FAILED=1
note "test_acct_sync_1090.js (v1090 scan 11: satellites re-check accounts holding a local password copy, so a reset on Server 1 retires the old password everywhere)"
node tests/test_acct_sync_1090.js || FAILED=1
note "test_bad_target_1091.js (v1091 scan 12 P0: an unparseable request target answers 400 instead of crashing the process)"
node tests/test_bad_target_1091.js || FAILED=1
note "test_patron_1092.js (v1092 EGP/EDP: paid base diamonds, levels, rebate, daily attacks, buy attacks, prestige, EGP rows)"
node tests/test_patron_1092.js || FAILED=1
note "test_mythic_pool_1092.js (v1092 Mythical Pool at EGP 11, 400 diamonds, Phil's odds; KonWu out of the Diamond Pool; attack buys from EGP 3; attack card)"
node tests/test_mythic_pool_1092.js || FAILED=1
note "test_patron_1093.js (v1093 Phil's benefit chart as the standard: purchases from 1, Elite/Arena resets, double gold, Shady discount, armies out, chat tags)"
node tests/test_patron_1093.js || FAILED=1
note "test_account_delete_1097.js (v1097 sweep #16 #17: delete your own account - typed confirmation + password + requestId, personal data and sessions gone, records anonymised; a guest makes an account keeping its id and ledger)"
node tests/test_account_delete_1097.js || FAILED=1
note "test_account_delete_wide_1097.js (v1097 sweep #17: a delete on Server 2-5 deletes the game-wide account on Server 1; other satellites drop their player)"
node tests/test_account_delete_wide_1097.js || FAILED=1
note "test_chat_safety_1097.js (v1097 sweep #18 + Phil 9 Oct: chat unmasked (18+), slurs refused in names, server-side block, report reasons: racism / harassment to the moderation queue with context, other to feedback)"
node tests/test_chat_safety_1097.js || FAILED=1
note "test_admin_ban_1097.js (v1097 Phil 9 Oct: admin Delete became Ban - 1/7/14/28 days or permanent, unban, 403 with the date on sign-in and every route, sockets closed, expired ban lifts itself)"
node tests/test_admin_ban_1097.js || FAILED=1
note "test_terms_1232.js (v1232 Google Play Terms + Privacy: /terms + /privacy served, TOS_UPDATED October 2026, account deletion = 7-day grace (locked, hidden, cancelled by signing in) then the server wipes it; Server 1 + satellite)"
node tests/test_terms_1232.js || FAILED=1
note "test_temple_v2_1094.js (v1094 Temple of Ash v2: four flat bars in steps, cap by Temple level, all four roll, cancel never refunds, power = 10 x steps, blessings, auto pray, discounts, migration, client/server unit parity)"
node tests/test_temple_v2_1094.js || FAILED=1
note "test_temple_blessings_1096.js (v1096 personal Temple blessings: 60 heroes x 4 own rewards, Oakmir = Phil's example, labels, class fallback, 5th dot +15% on blessings only, server applyCore = client applyClient)"
node tests/test_temple_blessings_1096.js || FAILED=1
note "test_temple_bars_1098.js (v1098 hero-specific Temple bars: 60 heroes x their own 4 bars, step per kind, Power = 10 x steps, thresholds on bar slots, v1096 -> own bars migration (positional, idempotent, dots kept), server = client battle unit for all 60 + a broken-client control, r1098 script tags)"
node tests/test_temple_bars_1098.js || FAILED=1
note "test_academy_flat_1098.js (v1099 Academy is flat numbers: client = server tables, server unit = client unit for all 60 heroes at tracks 30 and 60, no % on the Academy screen, castle art follows the Academy level, /api/world/cities carries the owner academy level, controls)"
node tests/test_academy_flat_1098.js || FAILED=1
node tests/test_hero_power_balance_1514.js || FAILED=1
note "test_mythic_edge_1525.js (v1525 Phil 9 Dec: hidden Mythical edge in each Mythical's own stat line - melee + support Armor / MR x1.10 and +5% Crit Resist, casters ignore 15% MR, marksmen 15% Armor; server = page, hero screen shows it, no text / comment / card power shows it)"
node tests/test_mythic_edge_1525.js || FAILED=1
note "test_mythic_edge_balance_1525.js (v1525 Phil 9 Dec: edge per Mythical added at equal card power > 0, a blind 5-Mythical stack does not beat a good synergy team, tank kill time +<20% and no more round-cap fights)"
node tests/test_mythic_edge_balance_1525.js || FAILED=1
note "test_academy_v2.js (Academy v2 11 Oct: tracks atk hp ap heal armor mr crit critres, crit/critres/heal 200 = 10% at 60, atk = ap, heal -> healPow + shieldStr server = client, crit resist subtracts from crit damage, Defense rating off crit chance, old def saves harmless, control on v1122)"
node tests/test_academy_v2.js || FAILED=1
note "test_defense_sources.js (Academy v2: Defense from glyphs 300 + equipment 300 + prayer 200 = 800 = 40% on a fully built tank, server = client, non-tank glyphs/gear unchanged, control on v1122)"
node tests/test_defense_sources.js || FAILED=1
note "test_temple_screen_1094.js (v1094 the Temple screen copies the reference: grid, hero bust, bars with green / red change and %, Power, Blessings + 5th dot, Flame Keeper, Save / Cancel, Auto pray)"
node tests/test_temple_screen_1094.js || FAILED=1
note "test_arena_sweep_1097.js (v1097 sweep 9 Oct: Arena daily claim pays its coins, attempts + buy button, Patron reset returns only free attempts)"
node tests/test_arena_sweep_1097.js || FAILED=1
note "test_world_sweep_1097.js (v1097 sweep 9 Oct: a shield stops a march on arrival; Scout and Defend reach the server)"
node tests/test_world_sweep_1097.js || FAILED=1
note "test_well_fallen_1097.js (v1097 sweep 9 Oct: a Well hero missing from the final summary has fallen)"
node tests/test_well_fallen_1097.js || FAILED=1
note "test_shop_sweep_1097.js (v1097 sweep 9 Oct: Market sells the server's hourly offers only; summon table; bonus claim; Wish Again Mythical)"
node tests/test_shop_sweep_1097.js || FAILED=1
note "test_emoji_ratchet.js (Phil 9 Oct: no more emojis - the count may only go down)"
node tests/test_emoji_ratchet.js || FAILED=1
note "test_sweep_temple_1097.js (v1097 sweep P0: a reused requestId never replays Temple rolls; a held prayer above the Temple level is refused before it is spent)"
node tests/test_sweep_temple_1097.js || FAILED=1
note "test_sweep_trials_1097.js (v1097 sweep P0: the hidden Tower ladder on /api/trial/resolve is retired; the dungeon kind stops at the last built floor)"
node tests/test_sweep_trials_1097.js || FAILED=1
note "test_sweep_emberdraft_1097.js (v1097 sweep P0: Emberdraft always pays the claimed place; a claim the round record does not show files an Ember review case with the stake)"
node tests/test_sweep_emberdraft_1097.js || FAILED=1
note "test_sweep_veteran_cap_1097.js (v1097 sweep P0: Veteran x-3/6/9 sweeps count toward and respect the 3-a-day run cap the fights use)"
node tests/test_sweep_veteran_cap_1097.js || FAILED=1
note "test_veteran_1148.js (v1148: Veteran 1-16 = Normal x2 on all 160 stages, rewards above Elite, Elite-chapter gates, every stage capped like Elite)"
node tests/test_veteran_1148.js || FAILED=1
note "test_veteran_gate_1543.js (v1543, Phil 16 Dec 2026: Veteran chapter c opens only when all 10 Elite chapter c stages have 3 stars; entered chapters stay open)"
node tests/test_veteran_gate_1543.js || FAILED=1
note "test_icons_1098.js (v1098: every icon the page asks for exists; Wishing Pool is the stage-fit layout; control: a missing icon is caught)"
node tests/test_icons_1098.js || FAILED=1
note "test_icons_1100.js (v1100: hero fragments are the hero card; the 20 approved icons on disk and used; control: old mine mail still routes)"
node tests/test_icons_1100.js || FAILED=1
note "test_forge_retry_1101.js (v1101: a failed Forge load offers Retry, not 'being built'; control: server enabled:false)"
node tests/test_forge_retry_1101.js || FAILED=1
note "test_living_tallow_1102.js (v1102: Living Tallow encase 1 s + 0.015 s per level, fight and card agree)"
node tests/test_living_tallow_1102.js || FAILED=1
note "test_skill_levels_1112.js (v1112: skill levels - bug fixes, per-level gains, level-100 nerfs; fight, card and hover agree at 1/50/100; controls: old wrong-way DR, uncapped shred)"
node tests/test_skill_levels_1112.js || FAILED=1
note "test_dandra_tooltip_1490.js (Queen's Call tooltip and compact readout match the cast at levels 1, 50 and 100)"
node tests/test_dandra_tooltip_1490.js || FAILED=1
note "test_rivet_tooltip_1493.js (Smoke Bomb description matches the applied slow and keeps its translation template)"
node tests/test_rivet_tooltip_1493.js || FAILED=1
note "test_vaelora_tooltip_1494.js (Featherfang description and all 16 content packs agree)"
node tests/test_vaelora_tooltip_1494.js || FAILED=1
note "test_swampcall_tooltip_1497.js (Swampcall tooltip and all 16 content packs agree)"
node tests/test_swampcall_tooltip_1497.js || FAILED=1
note "test_fritz_range_tooltip_1497.js (Fritz initial cast reach differs from jump distance)"
node tests/test_fritz_range_tooltip_1497.js || FAILED=1
note "test_rim_breaker_tooltip_1498.js (Rim Breaker shows its wheel throw range)"
node tests/test_rim_breaker_tooltip_1498.js || FAILED=1
note "test_nox_lock_tooltip.js (Nox reads the applied lock duration)"
node tests/test_nox_lock_tooltip.js || FAILED=1
note "test_tooltips_1500.js (v1500 hero cards print the numbers the fight applies: KonWu, Grimsby, Grosk, Mellan, Orryn, Nox, Maren, Meridian, Mirelle, Nerisse, Oakmir, Pellucid, Pyroclast, Hurne, Aldren, Lysara, Kharos, Iver, Joss, monster slow by level; new templates in every pack)"
node tests/test_tooltips_1500.js || FAILED=1
note "test_gruel_anim_nine.js (v1103: Gruel's nine approved animations - sheets on disk, grids fit, timing, kit unchanged; control: a broken copy fails)"
node tests/test_gruel_anim_nine.js || FAILED=1
note "test_grosk_anim_eight.js (v1112: Grosk's eight approved animations - sheets, grids, Hammer Fists punches at full extension 1.083/2.0/2.833 s, Croc Drop slam on the landing 2.833 s; controls: the instant flurry and a broken grid fail)"
node tests/test_grosk_anim_eight.js || FAILED=1
note "test_umbris_anim_eight.js (v1115: Umbris's eight approved animations - sheets, grids, release cells: Creeping Rot cell 13, Shadeburst cell 17, Cataclysm orb cell 26, bolt cell 18 on the 0.6724 fight clock; controls: the v1114 casts/fuses miss and a broken grid fails)"
node tests/test_umbris_anim_eight.js || FAILED=1
note "test_pellucid_attack_crit_1115.js (v1115: Pellucid's approved haymaker ATTACK + front-kick CRIT - sheets, grids, same ground line, blow on cell 13 / kick on cell 10, damage unchanged, other states untouched; controls: the c2354ddd entries and a broken grid fail)"
node tests/test_pellucid_attack_crit_1115.js || FAILED=1
note "test_pellucid_redo1.js (Pellucid redo1: approved GREEN Meteor Knuckle / BLUE Infernal Clinch / ULT Worldbreaker Fists sheets - grids, ground line, the game event lands on the contact cell (green 17, blue 9, ult 14/26/39), root stays 2.0 s, fights tick-identical old vs new; controls: old entries miss the cells, no root:2 diverges)"
node tests/test_pellucid_redo1.js || FAILED=1
note "test_vex_ceraline_fx_1115.js (v1115: Grok spell FX 22-24 - Mourning Bell ring + wax shatter, Hookline reel (Vex pulled on the rope retract, clip 0.458-0.958 s) + slash, Bleed Them Dry wound; controls: v1114 teleport/instant strike fail, art touches no fight state)"
node tests/test_vex_ceraline_fx_1115.js || FAILED=1
note "test_spell_fx_1125.js (v1125: Grok spell FX s07 Astra Event Horizon flat on the aimed 8 m circle, the planet lands on the damage; s08 Korvux Ember Cleave riding his axe swing, flash on his impact frame 28; parity with main for both casts and the five held-back v1123 spells; controls: main has none of the art, the art code touches no fight state, none of the five spells' art ships)"
node tests/test_spell_fx_1125.js || FAILED=1
note "test_hollow_anim_ten.js (v1126: Hollow's ten approved animations - sheets, grids, measured anchors; the art cut to land on the v1123 engine moments: blow drawn on attack cell 28 / crit cell 25 (rig-measured), Fan of Knives cell 8, Lacerate cell 17, drop touchdown cell 16, Vanishing Point phases, passive on the miss he causes; control: the same fights on v1123 land on the same ticks, a broken grid fails)"
node tests/test_hollow_anim_ten.js || FAILED=1
note "test_skill_anim_hold.js (v1127 skill hold: a swing replaces a green/blue clip only after the clip has drawn past its contact cell (clipContactCell: contact/release/apex/relFrac, else halfway), then starts caught up; 5 whole fights through the real engine + syncMesh tick-identical new/old/no renderer incl. RNG draws; controls: v1126 renderer cuts early, a hold leaking into atkCd moves the trace; v1131 passive hold: no timed passive over a green/blue before contact or an unfinished ult, no passive filler under CC/silence, 9 fights tick-identical, control: v1130 passive renderer)"
node tests/test_skill_anim_hold.js || FAILED=1
note "test_askel_vesper_vex.js (v1128: Askel five - attack/crit/green/blue/ult sheets, grids, standing-pose anchors; timing data = v1127 (attack/crit clipDur x relFrac 1.0, ult root 2.0 s, kit/ult numbers); control: the same scripted actions and whole fights (Askel/Vesper/Vex both sides) on v1127 land on the same ticks; art on the engine moments: blow drawn on attack cell 23-24 / crit 27, Standard Crash green cell 25, Rallying Ground blue cell 15, ult charge phases (launch 14, stride loop, lift ends on arrival, slam cell 28); Vesper Puncture tear closes as the effect ends, Vex Razor Tempest standing; FX helpers draw only; controls: root removed + swing moved diverges, a broken grid fails)"
node tests/test_askel_vesper_vex.js || FAILED=1
note "test_tessit_hourglass.js (v1189, built as v1134, re-cut to the 2048 phone cap: Grok s11 Tessit Hourglass - the hourglass shatters on the land tick, the sand frozen for the stun the case left (ccDur 1.4 s), then falls, alpha fade; standing on the 4.3 m stun circle centre; scripted ults + whole fights identical to live 551eebd8; controls: main fails the art checks, a cut stun diverges, the art code writes no fight state)"
node tests/test_tessit_hourglass.js || FAILED=1
note "test_hurne_attack_crit.js (v1132: Hurne swapped ATTACK haymaker / CRIT punch - new sheets, grids, standing-pose anchors (figH 541); timing data = BASE (clipDur 2.0, x relFrac = 1.0 clip s), kit numbers; control: scripted swings, forced crit, summons, Feed Them and whole fights (heroes carry BATTLE_ANIM as the server replay) on BASE land on the same ticks with his crit at 0, and at his real 3% equal BASE + the v532 crit-clip rule; blow drawn on attack cell 26 / crit cell 22 (natural-speed swing, rig-measured 31 ticks); controls: swing moved + crit slowed diverges, the rule control differs, a broken grid fails)"
node tests/test_hurne_attack_crit.js || FAILED=1
note "test_summon_level_1145.js (v1145: a summon is built at its owner's FIGHT level, never from the device save - three real tester fights replay identically with a blank save and with the player's save; summons made; control repeat identical)"
node tests/test_summon_level_1145.js || FAILED=1
note "test_maren_orryn_anim.js (Maren attack/Tide Pool/Tsunami/Maelstrom + Orryn attack/Pressure Sphere/Spiral Current - new ?v=1135 sheets from the CLEAN NO WATERMARK exports, grids under 4096, frame-0 standing-pose anchors, flips as each hero; timing data = BASE (clipDur 2.0, relFrac 0.5), kits identical; control: scripted swings, casts (cast tick, skill hold, every unit 6 s) and whole fights (both heroes both sides, heroes carry BATTLE_ANIM as the server replay) on BASE land on the same ticks; release drawn on the rig-measured cells (Maren attack 17, green 11, blue 13, ult 20; Orryn green/blue 16, attack 27-28 fitted); controls: moved timing diverges, a longer clip changes the skill hold, a broken grid fails)"
node tests/test_maren_orryn_anim.js || FAILED=1
note "test_rivet_weapons.js (v1137 Rivet's ten weapons - gameplay change: ranged 5-cycle gatling/revolver/saw/bolt/cannon beyond 3 m of ground, melee 4-cycle blade/hammer/upper spike/lower spike within 3 m (3 m exactly = melee), re-evaluated every attack, own counter per group; every weapon effect at Phil's numbers (gatling 9x15%, revolver 120% +15% crit, saw 70% + 50% bleed 4 s, bolt 100% ignores 50% armour, cannon 75% in a 45-degree 20 m cone, blade 160%, hammer 100% + stun, upper spike 80% + silence, lower spike 130% + armour -20% 5 s; CC through ccApply); automatic chain hook on a dash/teleport out of 3 m (50% + stun, pulled back); fights WITHOUT Rivet tick-identical to BASE; the swing fuse unchanged (ranged rounds on BASE's hit tick, melee on the fuse); new ?v=1137 sheets; controls: Rivet fights differ from BASE, knock-back/stunned/never-near do not hook, bolt crit 0, a wrong number fails)"
node tests/test_rivet_weapons.js || FAILED=1
note "test_spell_fx_1123.js (v1123: Grok spell FX - Sorrel Marked Deal cards + sparks, Carn Crimson Reap crescent, Tharl Scale Ram quake, Kon-Wu Ruyi slam (art starts at the press, slam on the 1 s release), Rhukk Dig In roar + shell; parity with v1121 on every tick; controls: v1121 has none of the art, the art code touches no fight state)"
node tests/test_spell_fx_1123.js || FAILED=1
note "test_auto_ult_healer_1103.js (v1103: healer ults that also hit enemies fire when full; heal-only ones still wait)"
node tests/test_auto_ult_healer_1103.js || FAILED=1
note "test_combat_sfx_1138.js (v1138 combat sound: every Phil pick -> assets/audio/sfx (227 files, new ?v=1138), manifest = page SFX_DATA, every hero an attack sound; loudness re-measured within +-2 LU of -16 LUFS-M + Phil's offsets (control: +8 dB fails); 11 whole fights with the sound path LIVE tick-identical to BASE and to sound off (controls: a moved swing and a hook touching a unit diverge); every sound PEAK within one 33 ms frame of the frame its blow / release / arrival is drawn on an uneven phone clock at speed 1 and 2 (control: a 0.1 s wrong peak fails); Vex 3 cuts / 3 files on the tempest slash cells, Croc Drop lift-off + landing, Hammer Fists x3, Ceraline wax reuse, Tick once; every hero every slot sounds)"
node tests/test_combat_sfx_1138.js || FAILED=1
note "test_one_server_open_1490.js (Phil 4 Dec: 1 server open, the next opens at the cap: only S1 open at start, a closed server refuses a new player, the account that reaches the cap (FRONT_CAP=2) opens S2, players already on a closed server still sign in, S1 down before/after S2 opened, the open mark survives a restart; the page list + placement in node; the battle helper beside a closed server turns shared when it opens; controls)"
node tests/test_one_server_open_1490.js || FAILED=1
note "test_front_fill_1526.js (v1526d FULL MEANS FULL: a server is full the moment online + placed-not-yet-signed-up reaches the cap - a simulated 30/s launch rush stops Server 1 at the cap, Server 2 and 3 open in turn, nobody refused; a real Server 1 opens Server 2 at once; FRONT_FAST_OPEN=0 control overfills)"
node tests/test_front_fill_1526.js || FAILED=1
note "test_signup_rate_1526.js (v1526e HASH_WIDE: 30 sign-ups at once then 40/s (or 80% of this machine) - every sign-up under 1 s, the server answers throughout, the hash unchanged; HASH_WIDE=0 control)"
node tests/test_signup_rate_1526.js || FAILED=1
note "test_camp_resolve_wait_1526.js (v1526e CAMP_RESOLVE_WAIT_MS: 100 first campaign fights on one battle worker - every resolve under 1 s, paid the same, checks finish later, none lost; CAMP_RESOLVE_FAST=0 control waits 1.2 s)"
node tests/test_camp_resolve_wait_1526.js || FAILED=1
note "test_helper_phase_hash_1526.js (v1526f: helper_phase.sh keeps sign-in hashing - PC 2 hash 8, node helpers hash 2 each, in the configs launch step 3 writes; print mode, no ssh; PC2_HASH=0 NODE_HASH=0 = the old configs)"
node tests/test_helper_phase_hash_1526.js || FAILED=1
note "test_scan_step_cap_1526.js (v1526f: every step of a save scan is cut at DB_STORE_STEP_CAP_MS 25 ms under a busy loop - a named save still lands under 1 s, the same world; DB_STORE_STEP_CAP_MS=0 = 40-150 ms steps)"
node tests/test_scan_step_cap_1526.js || FAILED=1
note "test_routes_scoped_1526.js (v1526f: pool/wish, signin/claim, skill/upgrade, comp/claim name their player - no whole-world save from them, changes on disk after a restart; SAVE_ROUTES_SCOPED=0 control)"
node tests/test_routes_scoped_1526.js || FAILED=1
note "test_signup_after_1526.js (v1526f: a placed sign-up stays counted while it waits in the hash line, taken back once its account exists - FRONT_SIGNUP_AFTER=0 control; a taken name is refused before the hash - REG_NAME_FIRST=0 control)"
node tests/test_signup_after_1526.js || FAILED=1
note "test_camp_start_early_1526.js (v1526g: on a slow disk a campaign start answers at once, the resolve still waits for its save, nothing acked is lost after a hard kill - CAMP_START_EARLY=0 control)"
node tests/test_camp_start_early_1526.js || FAILED=1
note "test_acct_sync_named_1526.js (v1526g: Server 2's account status sync names its players - no whole-world save, on disk after a hard kill - ACCT_SYNC_NAMED=0 control; LONG TURNS names a blocked main-thread turn - LONG_TURN_TRACE=0 control)"
node tests/test_acct_sync_named_1526.js || FAILED=1
note "test_receipt_slice_1526.js (v1526i RECEIPT_SLICE: 80,000 receipts expiring at once - the receipt seed is sorted 8,000 a call and a prune stops at its step cap, no call holds the thread 50 ms, the same receipts go; RECEIPT_SLICE=0 control)"
node tests/test_receipt_slice_1526.js || FAILED=1
note "test_backlog_compact_1526.js (v1526j BACKLOG_COMPACT_SLICED: compacting 70,000 waiting check recordings while checks arrive - no main-thread stop of 50 ms, the same waiting set after a restart, a quiet compaction byte for byte the old one; BACKLOG_COMPACT_SLICED=0 control)"
node tests/test_backlog_compact_1526.js || FAILED=1
note "test_idle_pump_1527.js (v1527 CHECK_IDLE_PUMP_MS: with no fight for 2 s the check dispatcher re-asks every 250 ms instead of 2 s - a quiet backlog behind a often-full helper empties sooner; save-stats checks names the dispatcher wakes and the helpers; CHECK_IDLE_PUMP_MS=0 control)"
node tests/test_idle_pump_1527.js || FAILED=1
note "test_map_fight_fast_1528.js (v1528 MAP_FIGHT_FAST: a World Map landing's battle takes a free worker here first, a helper hedged by this server's queue front after 150 ms, and goes ahead of async work - slow helper and busy helper: >1 s with MAP_FIGHT_FAST=0, <1 s on; same fight as the engine)"
node tests/test_map_fight_fast_1528.js || FAILED=1
note "test_fast_replies_1530.js (v1530: a World Map fight goes to a free live helper FIRST, hedged here after 150 ms - helper refuses / hangs / none free = fought here, same fight as the engine; MAP_FIGHT_HELPER_FIRST=0 = v1528. /api/funnel saves without holding its reply on a slow disk and is still on disk after a hard kill - SAVE_NOHOLD=0 control)"
node tests/test_fast_replies_1530.js || FAILED=1
note "test_instant_windows_1531.js (v1531 INSTANT WINDOWS, needs playwright: every main window opened in the real page with 150 ms added to every request - first and second open, tap -> window up, tap -> its real content, tap -> its requests answered; no window content waits for the network; CONTROL IW_ROOT=<v1530 checkout> fails)"
node tests/test_instant_windows_1531.js || FAILED=1
note "test_helper_thermal_1528.js (v1528 helper thermal guard on fake sensors: hottest zone, 60 C close, 66 C kill + workers back at 55 C, no readable sensor = hot, thermal false / SIM_HELPER_THERMAL=0 off)"
node tests/test_helper_thermal_1528.js || FAILED=1
note "test_cht0018_admin_grant_1528.js (v1528 CHT-0018: dev-panel admin:* grants never count toward the 60 s / today gain windows - normal gains after a dev grant file no cheat case; the grant keeps its TEST case; control: the old detector flags them)"
node tests/test_cht0018_admin_grant_1528.js || FAILED=1
note "test_cheat_resource_gain.js (detector files cases without touching the wallet; v1528: purchased = the receipt-verified real-money part of the window total (Play pack EGP rebate), 0 for unverified / free / test packs; wired v1528)"
node tests/test_cheat_resource_gain.js || FAILED=1
note "test_small_fixes_1528.js (v1528 small fixes: chat box title / placeholder / Send re-translate, name boxes 10 letters for new names, the 5 new refusal codes in 16 languages, Auto Pray comment, 1.9.72 marked shipped)"
node tests/test_small_fixes_1528.js || FAILED=1
note "test_lang_server_errors.js (v1271/v1443: every server refusal has a code + err.<code> in all 16 language files; no new uncoded refusal; wired v1528)"
node tests/test_lang_server_errors.js || FAILED=1
note "test_launch_reset_1490.js (Phil 4 Dec: at launch every non-dev account goes back to a new player; on a temp copy of a world: dry run changes nothing, refuses while the game runs or for another server, the backup holds the old world, the dev is unchanged, a reset player equals a new sign-up and still signs in, LT- removed, 5,000 bots, guilds keep only devs)"
node tests/test_launch_reset_1490.js || FAILED=1
note "test_won_never_defeat_1145.js (v1145: a campaign fight the PLAYER WON never shows DEFEAT - a reply of No matching campaign battle / 429 / 500 / 413 / auth / empty body is NOT COUNTED; 500 or empty then the receipt -> VICTORY with the SAME requestId; controls: a real win VICTORY, a real loss DEFEAT, a front-door 503 NOT COUNTED)"
EW_PART=1/3 node tests/test_won_never_defeat_1145.js || FAILED=1
EW_PART=2/3 node tests/test_won_never_defeat_1145.js || FAILED=1
EW_PART=3/3 node tests/test_won_never_defeat_1145.js || FAILED=1
note "test_results_retry_1151.js (v1151: Trials (Training Province, Tower), the legacy dungeon trial, the Elite screen, the Vault and the Gauntlet are safe against a lost reply - live server: the SAME requestId pays once per mode (Gauntlet /api/bonus/resolve now takes one; an old client without one still resolves); real page: a lost first reply then the receipt shows the mode's win title with ONE requestId, an error on a win is NOT COUNTED in plain words (never DEFEAT, never 'offline'), a Vault win whose reply is lost says 'Victory saved', a real loss is DEFEAT; control: the same test against v1150 fails)"
node tests/test_results_retry_1151.js || FAILED=1
note "test_sylthaine_ult_passive.js (v1137 Sylthaine ULT Blizzard contained snow + PASSIVE Cold Snap - new ?v=1137 sheets from the clean H3 exports, 48 @24 on an 8 x 6 grid under 4096, frame-0 plate-pose anchors, flip:false; timing data = BASE (clipDur 2.0 = the sim-side ult root, apex 31), kit identical; control: scripted swings, Blizzard/green/blue casts (cast tick, root, hold, every unit 7 s), a timed-passive lock and whole fights (Sylthaine both sides, heroes carry BATTLE_ANIM as the server replay) on BASE land on the same ticks; Blizzard starts on cast cell 20 (rig), hold apex 31, Cold Snap contact 9; controls: a 40-cell ult moves the root, a moved swing diverges the fights, a slower passive changes its lock, a broken grid fails)"
node tests/test_sylthaine_ult_passive.js || FAILED=1
note "test_debuff_feet_1141.js (v1141 DEBUFFS UNDER THE FEET, Phil 15 Oct: every DoT colour the engine pushes has a feet kind (burn/bleed/poison/curse, curse = the void zone flat; Umbris curse + Grimsby debt = curse, Hollow grey = bleed; control: BASE gives them none); debuff words (WAX, SEALED, IN DEBT, MARKED, bleed x2, OVERDUE x3, -resist ...) stack under the feet, buff/control words stay over the head (control: BASE puts WAX up); 6 whole fights with every debuffer both sides tick-identical to BASE (control: a 1% stronger DoT diverges); real page, muted 844x390 phone, real fights: Grimsby/Pyroclast/Absalie debuff badges at the victim's feet (renderOrder -4, riding it), buff badges over the bar, curse/debt void zone flat, Living Tallow wax pool, a new fight tears every feet mark down; control: the BASE page draws them over the bar)"
node tests/test_debuff_feet_1141.js || FAILED=1
note "test_wish_odds_1142.js (v1142 Diamond wish table + Ember Roast)"
node tests/test_wish_odds_1142.js || FAILED=1
note "test_gold_wish_1142.js (v1142 Gold wish glyph fragments follow the player glyph level, 2-4 below / 1-2 highest)"
node tests/test_gold_wish_1142.js || FAILED=1
note "test_gold_wish_no_diamonds_1525.js (v1525 Phil 11 Dec: the Gold Pool pays no diamonds, hero fragments 19.8%, other odds unchanged; no Gold Pool text in 16 languages mentions diamonds)"
node tests/test_gold_wish_no_diamonds_1525.js || FAILED=1
note "test_guild_duel_1527.js (v1527 Phil 12 Dec: Guild Duel - same guild only, duel line save, N duels change nothing for either side, last 5 reports own only, verdict = engine, same squads as the Arena, view-only hero routes, last-online buckets, replies < 1 s, 16 languages)"
node tests/test_guild_duel_1527.js || FAILED=1
note "test_memory_budget_1140.js (v1140 MEMORY BUDGET - the Aw-Snap hotfix: battle sheet files <= 2048 px / 4 MB outside the frozen pre-v1140 ratchet list (control: a 2100 px sheet fails); phone loader uploads every sheet within 2048 px per side (figure floor 160 px, hard 4096), desktop k = 1; heaviest possible 5v5 <= 2048 MB GPU (static + a real 5-fight phone rig), decoded bitmaps <= 400 MB, heaviest-sound 5v5 <= 48 MB decoded; after EVERY fight the hub holds no battle sheet, no bitmap, no hero sound (only the 12 weapon sounds), no growth over 5 fights; CONTROL: BASE v1139 breaks the budget and keeps its bitmaps)"
node tests/test_memory_budget_1140.js || FAILED=1
note "test_carn_anim_eight.js (v1142 Carn eight - idle/walk/attack/CRIT (his first)/hit/green Reckless Blow/blue Vein Burst/ult Crimson Reap from the Phil PASS clean H3 exports: new ?v=1142 sheets within 2048 px / 4 MB, frame-0 pose anchors, flip:false, passive untouched; timing data = BASE (clipDur 2.0, relFrac 0.5), kit/FX identical; control: swings, forced crit, green/blue/ult casts (cast tick, landing ticks, hold, every unit 6 s) and whole fights (Carn both sides) on BASE land on the same ticks - at crit 0, and at his real crit = BASE + the v532 crit-clip rule; contact cells re-derived from the engine (attack/crit 30 at attack speed x1-x1.25, green 18, blue 30, ult 37); Crimson Reap sound on the landing; controls: moved timing diverges, a longer green changes the hold, the rule control differs, a broken grid fails)"
node tests/test_carn_anim_eight.js || FAILED=1
note "test_aureth_anim_eleven.js (v1153 Aureth eleven - idle/walk/attackLight/attackDark/crit X slice/hit/green Sunburst/blue Duality/ult Eclipse/passive bright + dark crown from the Phil PASS clean H3 exports: new ?v=1153 sheets within 2048 px / 4 MB, figures 160-240 px, frame-0 anchors, attack = the light swing object; the crowns follow his Twin Fonts stance (render only); timing data = BASE (clipDur 2.0, relFrac 0.5, hit hold 0.6), kit/FX identical; control: swings, forced crit, casts and whole fights (Aureth both sides) on BASE v1152 land on the same ticks - at crit 0, and at his real crit = BASE + the v532 crit-clip rule; contact cells re-derived from the engine at attack speed x1 and x1.25; sound rows land/release)"
node tests/test_aureth_anim_eleven.js || FAILED=1
note "test_aureth_1150.js (v1150 Aureth autos: 70% physical / 30% magic split - Armor / MR / Block each on its own part, one number, one lifesteal; every auto a split hit of the v1149 amount; swing 1.8 s = 66 ticks; arms alternate L/D/L/D, crit = the X slice, fallback to attack with no arm sheets; every other hero (59) tick-identical to v1149 + the v1150 summon-level fix (v1161 re-baseline; control: plain v1149 differs only in the summoner fights); controls: v1149 fails split / interval / alternation)"
node tests/test_aureth_1150.js || FAILED=1
note "test_signin_first_1144.js (v1144 SIGN-IN FIRST, live incident 15 Oct: no session = the sign-in gate, no /api/guest call, nothing behind it reachable; Create account lands on the game; an old guest token gets the one-time keep-your-progress step and keeps its id + ledger; GUEST marker on the hub + result screen, a device that was on a real account says so; a lost real token goes to Sign in; /api/guest refuses new guests (403) but resumes existing ones, Servers 2-5 the same; inline scripts parse; CONTROL: AUD_ROOT=255d7b72 fails)"
node tests/test_signin_first_1144.js || FAILED=1
note "test_condense_1141.js (v1141 CONDENSE - size tiers + trim + compression: tiers_1141.json files lossless, exact size/grid, phone <= 2048 px / 4 MB / original bytes / v1140 memory and >= v1140 figure px, high = smaller crop of a lossless frozen original; every cell pixel-identical to the untrimmed cell at its tier (control: a nudged pixel fails); clip data identical to BASE; tier pick phone/desktop/tablet/deviceMemory/override; phone + desktop fights load their tier files at exact size, only the fighters' sheets, freed on the hub; trimmed quad = logical cell; same fight tick-identical on both tiers (control: another seed diverges); /play brotli + ETag + 304, gzip, identity, q11 in the background, compressed API JSON, sw.js revalidates)"
node tests/test_condense_1141.js || FAILED=1
note "test_edge_cache_1490.js (v1490 EDGE CACHE, node only: /play = a ~40 KB shell, its big blocks at /b/<BUILD_ID>/<sha256>.js|.css immutable; shell + chunks = the page byte for byte; a new BUILD_ID changes every versioned URL; stale eb / unknown chunk -> 404 + the shell guard; lang/glb/m4a/json at .bin; per-type Cache-Control; every /api/ no-store; sw.js .bin + /b/ cache-first; tools/cluster/edge_warm.js)"
node tests/test_edge_cache_1490.js || FAILED=1
note "test_first_download_1491.js (v1491 FIRST DOWNLOAD, needs playwright, ~4 min: a brand new player from /play to the first fight (splash, sign-in, home, campaign, 1-1) through a recording proxy; every file, its phase, time and wire size (br as Cloudflare stores it); MB per phase + seconds at 20 Mbit/s, live one-file page vs page shell)"
node tests/test_first_download_1491.js || FAILED=1
note "test_download_1491.js (v1491 SMALLER FIRST DOWNLOAD, node only: .glb 3D models brotli/gzip as model/gltf-binary, unpacked = the file exactly, also at .glb.bin, Cache-Control unchanged, 304; art/sound/video untouched; the big page chunk is kept by Cloudflare only as its q11 copy (no-store before); a 1 MB compression cache still answers every file exactly)"
node tests/test_download_1491.js || FAILED=1
note "test_fx_preload_1491.js (v1491 SPELL SHEETS PER FIGHT, node only: walks every hero and monster kit - skills, ultimates, passives, own FX, autos, talents - all still preloaded; the only sheets dropped vs v1490 are Ceraline's wax art for fighters that never lay wax; 1-1 carries no wax art)"
node tests/test_fx_preload_1491.js || FAILED=1
note "test_offline_art_1154.js (v1154 OFFLINE ART LIST - Settings Update all features saves what THIS device loads: phone = phone tier files, desktop = trimmed files, originals only where a screen paints them (idle/walk, Skills previews); every listed URL 200, no v1154-retired file; card = N of N files and the list's MB (/api/asset-sizes), equal to the bytes really cached after a download; a device holding the old v1153 set fetches only the tier files, clears the replaced originals within the quarter cap and fights Carn + Aureth with no 404; CONTROL: the v1153 page lists no tier file)"
node tests/test_offline_art_1154.js || FAILED=1
note "test_q95_1158.js (v1158 q95: every lossless sheet the page / tier table names re-encoded WebP q95 or kept when bigger; lossy sheets untouched; files lossy+alpha, same size, smaller, fixture sha; alpha bit-exact vs v1157; composited >= 29 dB; Kon-Wu hidden green gone; every q95 URL ?v=1158; page = v1157 with the URLs put back; CONTROLS)"
EW_PART=meta node tests/test_q95_1158.js || FAILED=1
EW_PART=px:1/3 node tests/test_q95_1158.js || FAILED=1
EW_PART=px:2/3 node tests/test_q95_1158.js || FAILED=1
EW_PART=px:3/3 node tests/test_q95_1158.js || FAILED=1
note "test_mute_music_1159.js (v1159 MASTER MUTE + MUSIC: the button on every screen/window incl. the sign-in gate, battle and result, on top, covering no control, left of the hub portrait; a tap mutes the master output only (Settings untouched), reaches no game listener or battle input, persists over a reload; city/map/battle/skyfall playlists; the city song never pauses or restarts through buildings and resumes after the map and a fight; battle cycle + loop seam + fade on end; rate 1 at 2x; 2-song crossfade; no AudioBuffer > 10 MB; seeded fight tick-identical with music + mute toggles; silent rig; CONTROL: AUD_ROOT=v1158 fails)"
node tests/test_mute_music_1159.js || FAILED=1
note "test_veyr_deepcleft_1160.js (v1160 Veyr + Deepcleft eight each - idle/walk/attack/CRIT (their first)/hit/green/blue/ult from the Phil PASS clean H3 exports, NO passive: new ?v=1160 q95 sheets within 2048 px / 4 MB, frame-0 anchors, flip:false, walk 36, Deepcleft idle 24 (Veyr keeps 62 @12), hit 15 @25 = the 0.6 s hold; timing data = BASE (clipDur 2.0, relFrac 0.5), kits identical but for 3 ownFx display tags, every BASE FX2_DEF entry identical; control: swings, forced crit, casts and whole fights on BASE v1158 land on the same ticks - crit held at 0, and at their real crit = BASE + the v532 crit-clip rule; contact cells re-derived from the engine at x1/x1.25/x0.8; Veyr's Grok FX (crescent life = the 1.2 s status, mantle = the 2.4 s evade, undertow crash on the engine's own collapse timer) run and end on their own touching no unit; sound rows on release/land)"
node tests/test_veyr_deepcleft_1160.js || FAILED=1
note "test_korvux_anim_eight.js (v1162 Korvux eight - idle/walk/attack/CRIT (his first)/hit/green Comet Dash/blue Ember Cleave/ult Falling Star from the Phil PASS clean H3 exports, NO passive: new q95 sheets within 2048 px / 4 MB; the two reference framings measured and normalised - every state drawn at the same size on the same spot as idle (CONTROL: assuming the framings match fails); timing data = BASE, kits/FX plates identical; swings, forced crit, casts and whole fights on BASE land on the same ticks - crit at 0, and at his real crit = BASE + the v532 crit-clip rule; contact cells re-derived at x1/x1.25/x0.8; the Ember Cleave crescent re-synced to the new axe head (tip within 12 px, flash on the contact; CONTROL: the v1125 fit misses); S0172/S0174 on land)"
node tests/test_korvux_anim_eight.js || FAILED=1
note "test_nox_grimsby_anims.js (v1169 Nox eight - idle/walk/attack/hit/green Lockpick Soul/blue Forbidden Key/ult Open Every Door/passive Skeleton-Key Savant - and Grimsby seven - idle/walk/ranged notice attack/hit/green Overdue/blue Ledger Slam/ult Foreclosure - from the Phil PASS clean H3 exports, no crit, no Grimsby passive: new q95 sheets within 2048 px / 4 MB; the new standing art fitted onto every clip frame 0 (one framing, x1.41) and every state drawn at idle's size and spot (CONTROL: another framing fails); timing data = BASE; Grimsby swings / casts / whole fights tick-identical to BASE (CONTROL: timing moved diverges); Nox casts on BASE's ticks; contact cells re-derived at x1/x1.25/x0.8; the fifth key plays Nox's passive clip (CONTROL: none on BASE); sound rows on release/land)"
node tests/test_nox_grimsby_anims.js || FAILED=1
note "test_nox_ranged_1166.js (v1169 Phil: Nox mid-row magic assassin, ranged, 10 m - hero-profiles.js Magic / Ability Power, range 282 = 10 x METER, holds at his own range (CONTROL: Vesper keeps the 13 m row hold), shadow ball on the release, MR mitigates it (BASE: armor), caster whoosh; server sim.js / replay host = client; fights WITHOUT Nox tick-identical to BASE, with him different (CONTROL), his old line put back = BASE; before/after table over 10 seeded fights)"
node tests/test_nox_ranged_1166.js || FAILED=1
note "test_vael_deepcleft_fx_1171.js (v1171 Vael's three Grok spell FX in place of vael_green / vael_blue / vael_ult: q95 sheets within 2048 px / 4 MB, green key with no fringe - visible green 0, olive <= 0.01% (CONTROL: plate mixed back reads olive); shown on his drawn clip cell (green 7 / blue 16 / ult 8) before the release, Bloodthirst / Last Stand end with their buff, Warcry flat at 5 m in real time; no badge; interrupt fades; mirrored with facing; skill previews; kits / clips / other FX2_DEF = BASE; casts and whole fights tick-identical to BASE, CONTROL: halved fear differs)"
node tests/test_vael_deepcleft_fx_1171.js || FAILED=1
note "test_meridian_rafe_1173.js (v1173 Meridian seven - no crit - and Rafe Marrow ten - gun / sword attack and crit apart, picked per swing by range and crit - from the Phil PASS corrected H3 exports: q95 sheets within 2048 px / 4 MB, the wide references fitted on every frame 0, same size + spot (CONTROL), timing data = BASE; Meridian swings / casts / fights tick-identical; Rafe casts identical, his blow on its fuse with the same amounts (CONTROL: old line back = BASE), fights without them = BASE; contact cells re-derived; S0138 / S0510 on release)"
node tests/test_meridian_rafe_1173.js || FAILED=1
note "test_mirelle_fx_1174.js (v1174 Mirelle's three Grok spell FX in place of mirelle_green / mirelle_blue / mirelle_ult: q95 sheets, no fringe (green plates: visible green 0 + olive; the magenta-plate ult: visible magenta 0; CONTROLS: the plate mixed back); Scent of Courage on the ally the heal lands on from the heal, Soporific Bouquet over the enemy the shot sleeps from the landing, drifting away from her (mirrored on her left), nothing flies; Imperial Plumage keeps the fieldWide both draw and plays once (hold); previews; kits / clips / other FX2_DEF = BASE; casts and whole fights tick-identical, CONTROL: halved heal differs)"
node tests/test_mirelle_fx_1174.js || FAILED=1
note "test_hobb_kharos_1175.js (v1175 Hobb eight - his first crit - and Kharos ten - attack A / B alternating every 1.8 s swing, his first crit, the camouflage passive kept see-through - from the Phil PASS final H3 exports: q95 sheets, the references fitted on every frame 0 (attack B on its own start frame), same size + spot (CONTROL), timing data = BASE, casts identical, swings on BASE ticks, whole fights at crit 0 = BASE and at real crit = BASE + the v532 rule (CONTROL: timing moved diverges), contact cells re-derived, S0245 / S0298 / S0300 on release, S0246 on land)"
node tests/test_hobb_kharos_1175.js || FAILED=1
note "test_admin_player_info_1176.js (v1176 GET /api/admin/player: dev only - no token / a non-dev token 403, POST 405; the dev gets identity, progress, currencies, roster, account, reports, integrity from the server ledger; no hash / salt / token / email / ip / device in the body; the read writes nothing; CONTROL AUD_SERVER=<pre-v1176 server> fails)"
node tests/test_admin_player_info_1176.js || FAILED=1
note "test_devinfo_keys_1176.js (v1177: + Esc from the campaign stage popup (no X) and six other overlay types lands on the hub with nothing on top, Backspace on the stage popup = Back to Map; control = the v1176 page fails on the stage popup. v1176 real page 844x390: the dev panel player popup - seven sections, fixture numbers, buttons kept, mute docked under its X overlapping nothing, screenshot; Esc to the hub from nested windows, Backspace one level at a time, typing in chat / the report box untouched, Esc mid-battle never ends the fight (Pause / Resume), result Esc = Continue, nothing on the sign-in gate; CONTROL KEYS_ROOT=<pre-v1176 checkout> fails)"
node tests/test_devinfo_keys_1176.js || FAILED=1
note "test_char_names_1176.js (v1176 character names: digits and the safe symbols accepted; each blocked character - angle brackets, ampersand, both quotes, backtick, backslash, slash, pipe, semicolon, braces - refused with a reason; emoji, hidden, stacked accents, only-symbols, Guest, look-alikes refused; rename too; legacy names with markup render as text on rankings / arena / guild / chat / dev panel; CONTROL NAMES_ROOT=<pre-v1176 checkout> fails)"
node tests/test_char_names_1176.js || FAILED=1
note "test_brannus_quorrel_1178.js (v1178 Brannus eight and Quorrel eight - their first crits - from the Phil PASS final H3 exports, and Brannus's three Grok spell FX: q95 sheets, the references fitted on every frame 0, same size + spot (CONTROL), timing data = BASE, casts identical, swings on BASE ticks, whole fights at crit 0 = BASE and at real crit = BASE + the v532 rule (CONTROL: slower swings diverge), contact cells re-derived; FX: no fringe (CONTROL: the plate mixed back), shown on green 18 / blue 7 / ult 29, real time once, pinned where he stood, mirrored with his facing, Arena Lock 3 m, nothing else flies, previews; S0274 release, S0162 / S0165 land)"
node tests/test_brannus_quorrel_1178.js || FAILED=1
note "test_rim_breaker_1180.js (v1180 Rim Breaker: thrown at the furthest enemy within 10 m, every enemy whose body the line passes through struck and stunned once when the wheel reaches it, the far one last; nobody in range = the target it had; CONTROLS: off the line not hit, BASE line hits one, fights without Brannus = BASE, the pierce taken off = BASE; the wheel glides from his hand to the chest on the shot's flight time, opaque, spinning, mirrored; browser run = server replay)"
node tests/test_rim_breaker_1180.js || FAILED=1
note "test_fx_facing_plumage_1181.js (v1181 directional spell FX flip with the hero: Fault Claws / Bloodthirst / Last Stand / Soporific Bouquet drawn facing right and left - UV x sign, anchor and ends mirrored (CONTROL: a painter that ignores facing fails); Warcry is a symmetric disc; Imperial Plumage bursts small - badgeH 0.45 x unit height, overlapping pairs shrunk by fxBadgeSpread; other FX2_DEF = BASE; casts and whole fights tick-identical, CONTROL: halved heal differs)"
node tests/test_fx_facing_plumage_1181.js || FAILED=1
note "test_death_state.js (v1182 the new DEATH animation type - Vael, Sylthaine, Vex, Vireo: the Phil PASS 96-frame files (sha256), every 2nd frame = 48 cells over 6 s, full size (idle figH) on tight sheets <= 2048 px, lazy under 30% hp with the phone GPU gate, plays once then hidden and released, never loops / idles / revives, an enemy body outlives its 0.9 s removal on screen only, fight end / wave turn mid-death, the old fade as the fallback, replays and rendered fights tick-identical, the phone peak with four deaths at once, with controls)"
EW_PART=headless node tests/test_death_state.js || FAILED=1
EW_PART=browser node tests/test_death_state.js || FAILED=1
note "test_kharos_fx_1186.js (v1186 Kharos's three Grok spell FX in place of kharos_green / blue / ult: q95 sheets, no fringe (CONTROL: the plate mixed back), the magenta kept; Petal Sever on the enemy from green cell 18, Bloomstep on him from blue cell 9, Orchid Execution on the target from ult cell 23, real time once, mirrored by side; previews; kits / clips / other FX2_DEF = BASE; casts and whole fights tick-identical, CONTROL: halved damage differs)"
node tests/test_kharos_fx_1186.js || FAILED=1
note "test_kharos_bloom_browser_1186.js (v1186 Bloomstep in the real client, needs playwright: whole Kharos fights drawn every tick = the server replay tick for tick; staged right and left: the petals in front of him, his sprite fades to 0 when the figure forms and is back on the jump behind the enemy, HP bar untouched, the figure pinned where he stood and fading, his blue clip on arrival; CONTROL: the jump off never brings him back)"
node tests/test_kharos_bloom_browser_1186.js || FAILED=1
note "test_hollow_fx_1191.js (v1191 Hollow: his green clip = the Phil-approved natural draw (sha256 61d90da2; draw retimed into the 0.5 fight-s cast, the throw at natural speed, release cell 18 = source f88 on the cast end); Grok's Fan of Knives from that cell at his empty hand, the fan the size he held; Lacerate on the target from blue2 cell 16; Vanishing Point on each enemy struck; all mirrored with his facing (CONTROLS: facing-blind painters fail); no fringe (CONTROLS); casts and whole fights tick-identical, CONTROL: halved Lacerate differs)"
node tests/test_hollow_fx_1191.js || FAILED=1
note "test_screen_close_1198.js (v1198 the Fold tester freeze: the tutorial Go -> Heroes (full screen) -> Vael -> Skills / Glyphs -> Back -> X or the dark backdrop leaves a screen up that takes taps, at the Fold inner landscape / portrait and cover sizes; a screen render, a close step and the layout step throwing still leave a screen up; CONTROL FOLD_ROOT=<pre-v1198 checkout> fails with the black page)"
node tests/test_screen_close_1198.js || FAILED=1
note "test_tolley_fx_1197.js (v1197 Tolley: Grok's Forge Strike / Chain Quench chain + explosion / Living Forge in place of tolley_green / blue / ult (sources md5, q95 sheets within 2048 px, no fringe - CONTROL: the plate mixed back); the hammer from the press, its impact cell (source f61) on the cleave case tick, held through a stun, faded on a cancel; one chain per enemy the case hits, base on Tolley, aimed + stretched, mirrored on his left (painter), the explosion 1.8 s in under him; the ring under his feet from the release, whole clip, following him; previews; kits / clips / other FX2_DEF = BASE; casts and whole fights tick-identical, CONTROL: halved Chain Quench differs)"
node tests/test_tolley_fx_1197.js || FAILED=1
note "test_splash_silent_1197.js (v1197 Phil: no mute button and no sound on the first splash: hidden button, no music lane, sndPlay / sfxPlay refused after the unlocking tap, settings untouched; the next screen has the button and the music; CONTROL: splashOn forced false plays and shows on the same held splash)"
node tests/test_splash_silent_1197.js || FAILED=1
note "test_death_before_result_1197.js (v1197 Phil: the result screen waits for the last death clip - win and loss; a unit with no clip does not hold it; capped; the verdict set before the wait; CONTROL: the wait off shows the result mid-death)"
node tests/test_death_before_result_1197.js || FAILED=1
note "test_switch_no_false_kick_1197.js (v1197 Phil: no false logged-out notice on a server switch: S1->S2->S1 with stray auth replies stays signed in; a stray reply with no switch too; a real login elsewhere still kicks; CONTROL: v1196 rule shows the false notice)"
node tests/test_switch_no_false_kick_1197.js || FAILED=1
note "test_nerisse_half_1197.js (v1197 Phil: Drifting Constellation at half size - plate and orb 0.5 x in the real renderer and the preview; hops, heals tick-identical to BASE; CONTROL: halved heal differs)"
node tests/test_nerisse_half_1197.js || FAILED=1
note "test_fold_sweep_1200.js (v1200 Fold device sweep + request timeout, needs playwright, Fold inner 841x632 dpr 2.625: the World Map message screens have a Base button and a reply that never comes ends in unavailable + Try again (20 s read timeout); stalled Glyphs tab and stage popup reads end in could-not-be-loaded + Try again without re-asking; a sign-in claim held 50 s is given up at 45 s, not re-sent, and the second tap is paid from the receipt once; two campaign fights: no sprite keeps a freed death sheet, no failed texture upload; CONTROL SWEEP_ROOT=<pre-v1200 checkout> fails)"
node tests/test_fold_sweep_1200.js || FAILED=1
note "test_iver_art_18oct.js (18 Oct art, ChatGPT: Iver's approved remake - 8 states, fresh files within 2048 px, Phil PASS source hashes, per-cell source maps, timing kept, kit/stats unchanged, his death unchanged; fights tick-identical with crit zero and with the v532 crit-clip rule; CONTROL: a moved strike differs)"
node tests/test_iver_art_18oct.js || FAILED=1
note "test_joss_art_18oct.js (18 Oct art, ChatGPT: Joss's approved remake - 9 states incl. the triggered Unbroken passive clip, re-cut at ~92% for the phone memory gate; the same checks as Iver's)"
node tests/test_joss_art_18oct.js || FAILED=1
note "test_ambrel_art_18oct.js (18 Oct art, ChatGPT: Ambrel's approved remake - 9 states and her new death; the same checks)"
node tests/test_ambrel_art_18oct.js || FAILED=1
note "test_spell_fx_18oct.js (18 Oct art: Grok's seven FX for Aldren, Aureth and Joss - receipts, sheets, routing; Joss's Sanctuary Guard at half size behind the heroes (Phil); fights unchanged)"
node tests/test_spell_fx_18oct.js || FAILED=1
note "test_grosk_fritz_fx_1217.js (v1217: Grosk's Hammer Fists burst on his fist at each punch tick, mirrored with his facing; Fritz's Storm Surge strike per bolt (land cell on its damage tick), Chain Lightning bolt per jump (base on the unit it leaves, stretched to the one it hits), Thunder Shower from the press (first bolts on the first tick), faded on a cancel; sources md5, q95 sheets within 2048 px, no fringe - CONTROL: the plate mixed back; kits / clips / other FX2_DEF = BASE; casts and whole fights tick-identical, CONTROL: halved Chain Lightning differs)"
node tests/test_grosk_fritz_fx_1217.js || FAILED=1
note "test_gravemaw_fx_1218.js (v1218: Grosk's Gravemaw Pull air pull from the press, the streams' point on him, reaching the 5 m pull radius on the side he faces (mirrored when he faces right), once, faded on a cancel; source md5, q95 sheet, no magenta / green fringe - CONTROL: the plate mixed back; kit / clips / other FX2_DEF = BASE; casts and whole fights tick-identical, CONTROL: halved pull radius differs)"
node tests/test_gravemaw_fx_1218.js || FAILED=1
note "test_fold_coordinates_18oct.js (Fold portrait layout: inverse pointer mapping and native controls at phone and Fold sizes)"
node tests/test_fold_coordinates_18oct.js || FAILED=1
note "test_fold_replay_18oct.js (Fold layout integration: gameplay tables and three full fights match pinned v1206 BASE)"
node tests/test_fold_replay_18oct.js || FAILED=1
note "test_integrate_tool.js (tools/integrate_hero.py + integrate_fx.py: frame maps = the v1162 / v1175 maps, the Korvux scale fit, BATTLE_ANIM line format, the page patch, fringe, FX key + placement - each with a CONTROL)"
node tests/test_integrate_tool.js || FAILED=1
note "test_skill_previews_1164.js (v1164 SKILL PREVIEWS read from the fight: every slot of all 60 heroes - the clip startAbilityClip / real swings / crit / passive play (same BATTLE_ANIM object, the engine hold and cell clock; stand-ins show nothing), every FX sheet the cast draws recorded live at its moment, the fight's SFX rows with peaks on the contact cell; CONTROLS: an old Korvux sheet, a sound a cell off, a dropped FX fail; phone browser: silent on open, a tap plays through sfxPlay (swing 0.85), one at a time, FX off / master mute, only the open hero's tier sheets held and released; fights tick-identical to BASE)"
node tests/test_skill_previews_1164.js || FAILED=1
note "test_tutorial_authority_22oct.js (v1209: tutorial lesson rewards need the lesson done; signin/name closed to new claims)"
node tests/test_tutorial_authority_22oct.js || FAILED=1
note "test_embassy_perks_22oct.js (v1210: Embassy perks match the server; no stamina perk; mine haul uncapped)"
node tests/test_embassy_perks_22oct.js || FAILED=1
note "test_display_fixes_22oct.js (v1211: Watchtower hides own defenders, Campaign mode stars, no unpaid +80 gold)"
node tests/test_display_fixes_22oct.js || FAILED=1
note "test_skyfall_kills_shield_22oct.js (v1212: Skyfall line kills out of 5, Peace Shield price = server charge)"
node tests/test_skyfall_kills_shield_22oct.js || FAILED=1
note "test_arena_defense_team_22oct.js (v1213: the Arena defense team is saved, stored and used to defend)"
node tests/test_arena_defense_team_22oct.js || FAILED=1
note "test_mail_ack_after_save_22oct.js (v1213: war mail saved before the ack, once per report)"
node tests/test_mail_ack_after_save_22oct.js || FAILED=1
note "test_well_carry_bounds_22oct.js (v1214: Starless Well carried HP is a finite 0.01..1 fraction, energy 0..100)"
node tests/test_well_carry_bounds_22oct.js || FAILED=1
note "test_survivors_core.js (v1221 Swarm Spire core: determinism, replay, the 60 auras at L1/L10, 30-min Story run, skill buttons)"
node tests/test_survivors_core.js || FAILED=1
note "test_spire_contact_1214.js (Spire swept hits and committed heavy strikes)"
node tests/test_spire_contact_1214.js || FAILED=1
note "test_spire_cast_tells_1214.js (Spire cast warning, aim locking and interruptions)"
node tests/test_spire_cast_tells_1214.js || FAILED=1
note "test_survivors_kinds_26oct.js (Spire spells work mechanically: own effect per hit, chain jumps, summons rise/chase/strike/expire; control nova)"
node tests/test_survivors_kinds_26oct.js || FAILED=1
note "test_survivors_melee_26oct.js (Phil 26 Oct: melee heroes swing in a front arc at 0.45 s - no shots; ranged still shoot; level-up passives are the hero class)"
node tests/test_survivors_melee_26oct.js || FAILED=1
note "test_camp_chapter_sync_26oct.js (Kimi A1: a ledger repaint keeps the chapter the player turned to; an untouched map still follows the ledger)"
node tests/test_camp_chapter_sync_26oct.js || FAILED=1
# 31 Oct 2026 (Claude): today's new feature tests were never registered here, so no suite ran them
note "test_realm_1231.js (v1231 realm: 16 cities, water cities blocked, detail2x level)"
node tests/test_realm_1231.js || FAILED=1
note "test_map_no_jump.js (v1231 the world map view never jumps)"
node tests/test_map_no_jump.js || FAILED=1
note "test_vael_enemy_heal_1232.js (v1232 campaign-enemy Vael: Last Stand heal + stats)"
node tests/test_vael_enemy_heal_1232.js || FAILED=1
note "test_map_zoom_smooth_1234.js (v1234 smooth map zoom: old level kept until the new tiles load, generation guard)"
node tests/test_map_zoom_smooth_1234.js || FAILED=1
note "test_spire_abilities_all.js (v1233 every Swarm Spire ability has its effect (55 heroes))"
node tests/test_spire_abilities_all.js || FAILED=1
note "test_city_siege_1235.js (v1235 city siege: hover sword, panel, 20-square gate, march to centre, guild seize)"
node tests/test_city_siege_1235.js || FAILED=1
note "test_city_garrison_1237.js (v1237 city garrison: stays after a win, N/8 or N/10, Defense / View Garrison, guild-only)"
node tests/test_city_garrison_1237.js || FAILED=1
note "test_assetlinks_android.js (v1238 Google Play: /.well-known/assetlinks.json served as JSON for com.emberweave.heroes)"
node tests/test_assetlinks_android.js || FAILED=1
note "test_guild_sites_1240.js (v1240 guild-only holders: leave / kick / disband send lines home, a guildless holder loses the site)"
node tests/test_guild_sites_1240.js || FAILED=1
note "test_fullscreen_bars_1243.js (v1243 app: system bars shown by a swipe never shrink the game)"
node tests/test_fullscreen_bars_1243.js || FAILED=1
note "test_siege_speed_1248.js (v1248 city/oasis/World Tree attacks march at 2x speed)"
node tests/test_siege_speed_1248.js || FAILED=1
note "test_worldtree_check_1216.js (16 Dec, Phil: a legitimate check that the World Tree event works the way he intended - v1546: the ACCEPTANCE test of the World Tree on the live sieges)"
node tests/test_worldtree_check_1216.js || FAILED=1
note "test_event_rewards_1216.js (v1546, Phil 16 Dec: 'All reward pay outs for events should be switched on' - Skyfall season prizes, the weekly coins' last claim, the World Tree winner, city pay; once each, replay-safe)"
node tests/test_event_rewards_1216.js || FAILED=1
note "test_wt_king_1216.js (v1547, Phil 16 Dec: the World Tree King or Queen - one reign per winner, crowning, 10 roles measured in the real paths, 3 allies, fixed titles, 130 gifts one per tier, 5 server rules; all stop at the reign's end)"
node tests/test_wt_king_1216.js || FAILED=1
note "test_battle_offline_1249.js (v1249 a fight is never covered by the down screen; its result waits for the server)"
node tests/test_battle_offline_1249.js || FAILED=1
note "test_mine_stock_1249.js (v1249 mine stock: left shown, retreat takes nothing, mine stays until empty)"
node tests/test_mine_stock_1249.js || FAILED=1
note "test_feedback_order_1251.js (v1251: players' reports reach Ember before the sim-bot cheat flags)"
node tests/test_feedback_order_1251.js || FAILED=1
note "test_report_kind_1252.js (v1252: the report form has Bug / Suggestion)"
node tests/test_report_kind_1252.js || FAILED=1
note "test_username_1253.js (v1253: username fixed, nickname separate, dev role from Server 1)"
node tests/test_username_1253.js || FAILED=1
note "test_onboarding_1254.js (v1254: first fight never waits, START HERE button on screen, framed sign-in/terms/start, funnel)"
node tests/test_onboarding_1254.js || FAILED=1
note "test_intro_1255.js (v1255: scripted stage 1-1 - Vael alone, Vireo and Sylthaine join, 2/3/4 waves, server replay)"
node tests/test_intro_1255.js || FAILED=1
note "test_speed_auto_1256.js (v1256: x2 from 1-3, x0.5 only in replays, AUTO at EGP 1 or level 30)"
node tests/test_speed_auto_1256.js || FAILED=1
note "test_stamina_uncapped_1257.js (v1257: no 999 stamina cap)"
node tests/test_stamina_uncapped_1257.js || FAILED=1
note "test_size_1258.js (v1258: every fighter 15% bigger, every battle distance x1.15)"
node tests/test_size_1258.js || FAILED=1
note "test_bubble_walkin_1260.js (v1260: bubble tail on the head above the HUD; everyone stands on their spot before a wave)"
node tests/test_bubble_walkin_1260.js || FAILED=1
note "test_energy_bars_1261.js (v1261: portrait energy bars follow the real energy after a rebuild; 1-1 ults fill steadily)"
node tests/test_energy_bars_1261.js || FAILED=1
note "test_site_v2_1262.js (v1262: website v2 - featured heroes, framed cards, dividers, closing call to play, embers canvas)"
node tests/test_site_v2_1262.js || FAILED=1
note "test_hero61.js (Hero61 real combat and six-stat progression)"
node tests/test_hero61.js || FAILED=1
node tests/test_hero61_art.js || FAILED=1
node tests/test_hero61_fx.js || FAILED=1
note "test_battle_limit_1399.js (v1399, Phil 17 Nov: \"all battles should be 3 minutes to time out now\" / \"every single battle mode\" - every mode's limit is 180 s, page and server)"
node tests/test_battle_limit_1399.js || FAILED=1
note "test_battle_rules_1464.js (v1464 lockdown: 12 Battle Engine checklist lines proved or disproved in real headless fights, each with a control; FAIL/WORDING findings print, BR_STRICT=1 fails on them)"
node tests/test_battle_rules_1464.js || FAILED=1
note "test_raid_spells_1453.js (v1453, Phil 25 Nov: \"just raise its spell power\" / \"magical beasts should do their damage with spells\" / \"2 attacks a day\" / \"lessen\" the armour)"
node tests/test_raid_spells_1453.js || FAILED=1
note "test_campaign_retune_1414.js (registered 25 Nov 2026 - it existed but never ran in the suite)"
node tests/test_campaign_retune_1414.js || FAILED=1
note "test_controls_fix_1451.js (registered 25 Nov 2026 - it existed but never ran in the suite)"
node tests/test_controls_fix_1451.js || FAILED=1
note "test_arena_one_fight_1450.js (registered 25 Nov 2026 - it existed but never ran in the suite)"
node tests/test_arena_one_fight_1450.js || FAILED=1
note "test_engine_fixes_1452.js (v1452 lockdown audit engine fixes 1-30: crit / lifesteal / sleep / control rolls and Control Resist / slows / immovable / summons / wind-ups / range / skills / talents caps / glyph re-read / spell sheets within the phone memory budget / drop tables)"
node tests/test_engine_fixes_1452.js || FAILED=1
note "test_heroes_fixes_1455.js (v1455 lockdown audit Heroes Panel fixes: caster readouts on the real Ability Power with its icon, no emoji skill lines in 15 languages, crit row base crit, SUMMON NOW stars, 9,999 fragment cap on the Wishing Pool and quest heroes, Morvayne's lore title)"
node tests/test_heroes_fixes_1455.js || FAILED=1
note "test_heroes_fixes_1455_screen.js (v1455: prev / next hero arrows show and work in the hero window pop-out, phone / tablet / desktop and the short Talents layout - browser)"
node tests/test_heroes_fixes_1455_screen.js || FAILED=1
note "test_heroes_panel_1463.js (v1463 lockdown audit Heroes Panel: the page's fragment mirror keeps the 9,999 cap)"
node tests/test_heroes_panel_1463.js || FAILED=1
note "test_lockdown_campaign_1455.js (v1455 lockdown audit Campaign + Bonus fixes: the server run count redraws the CHANCES box, First clear! on the reward pop, gold feet ring on the firebreak pick, no presets on the Bonus 1-3 teaching run)"
node tests/test_lockdown_campaign_1455.js || FAILED=1
note "test_lockdown_guild_1455.js (v1455 lockdown audit Guild fixes: Skyfall result summary from the whole war, missed-lock line, reward claim capped + ledger row, unclaimed line says arena coins in 16 languages)"
node tests/test_lockdown_guild_1455.js || FAILED=1
note "test_lockdown_wall_watch_1455.js (v1455 lockdown audit City Wall / Watch Tower / Well / Arena fixes: RESET on the wall line editor, Voidglass not crystal, siege site names, tent loans in the Well Heroes window, arena coins + glyph fragments on the result line)"
node tests/test_lockdown_wall_watch_1455.js || FAILED=1
note "test_phil_answers_1457.js (v1457 Phil's lockdown answers 26 Nov: the 17 orphan glyph fragments drop again with the stage drop split evenly + a real boot check, no Arena hero XP, a 3-hero buffed Well tent, red/green teleport tint, no guild raid Skip)"
node tests/test_phil_answers_1457.js || FAILED=1
note "test_lockdown_forge_pool_market_1455.js (v1455 lockdown audit Forge / Wishing Pool / Market fixes: Forge routes need level 25, a hero wears only its own nine items, Diamond card odds from the server table in 16 languages, the Market restock countdown ticks and restocks)"
node tests/test_lockdown_forge_pool_market_1455.js || FAILED=1
note "test_lockdown_mail_feedback_1455.js (v1455 lockdown audit Mail / Quests / Feedback fixes: flags never evict player reports, satellite report outbox with retry + chat reports, 200 war reports kept, Make a Name needs a rename, replay disagreements filed as desync, claim notices, already-claimed compensation, X-Forwarded-For only from our proxy, empty Inbox text in 16 languages)"
node tests/test_lockdown_mail_feedback_1455.js || FAILED=1
note "test_lockdown_account_hud_1455.js (v1455 lockdown audit Account / HUD fixes: look-alike staff names reserved, undelivered whispers answered, patch note times in ET, 51 creature names in every pack, Kharos lore, no panel blur, 44x40 back buttons)"
node tests/test_lockdown_account_hud_1455.js || FAILED=1
note "test_patchnotes_translated.js (v1413 / v1455: every title and item of the latest 10 patch notes is in all 15 content packs; control: an untranslated line is caught)"
node tests/test_patchnotes_translated.js || FAILED=1
note "test_whats_new_1295.js (v1295 What's New: newest unseen notes once, never in the tutorial; no note names an AI or another game)"
node tests/test_whats_new_1295.js || FAILED=1
note "test_umbris_scaling_1456.js (v1456, Phil 26 Nov: \"make sure all of umbris's abilities scale properly\": every Umbris damage number vs Ability Power / skill level / hero level / stars / gear / damage buff, card = fight; Creeping Rot's rot takes the damage buff)"
node tests/test_umbris_scaling_1456.js || FAILED=1
note "test_irix_wall_cauldron_1429.js (v1429, tester Soul Eater 21 Nov: 16-10 Irix +20% health and damage in that fight only; City Wall art in view; Cauldron \"Full in\")"
node tests/test_irix_wall_cauldron_1429.js || FAILED=1
note "test_irix_final_boss_1430.js (v1430, tester Soul Eater 22 Nov: 16-10 Irix +50% health and damage over his original strength; the hero at his side becomes the tank Rhukk, the stage still pays its reward hero)"
node tests/test_irix_final_boss_1430.js || FAILED=1
note "test_screens_affinities_1450.js (lockdown 25 Nov, needs playwright: class + element icons on the Heroes card and the campaign/Vault enemy cards, Affinities button left of Glossary, the art chart, rule cards with their numbers on hover and tap, the chart in de/ja/th)"
node tests/test_screens_affinities_1450.js || FAILED=1
note "test_screens_talents_1450.js (lockdown 25 Nov, needs playwright: Talents board one size for every hero, tree colours, fixed header, tap selects / Learn learns, tooltips, red dot, refit on resize, Reset 1000 diamonds / free after a data correction / refused reset shows cost and balance)"
node tests/test_screens_talents_1450.js || FAILED=1
note "test_screens_glyphs_1450.js (lockdown 25 Nov, needs playwright: six-slot glyph board per hero on phone and desktop, recipe tree have/need + sources + an inner node, Quick Build, ASCEND shows the next bonus; known glyph bugs reported)"
node tests/test_screens_glyphs_1450.js || FAILED=1
note "test_screens_energy_1450.js (lockdown 25 Nov, needs playwright: portrait energy bars = real energy every few ticks of a real 1-1 fight, Vireo and Sylthaine joining mid-fight)"
node tests/test_screens_energy_1450.js || FAILED=1
note "test_autopause_modes_1489.js (lockdown v1489 Auto-pause, needs playwright: real campaign / dungeon / Vault / Arena / Province / Well fights; leaving the app pauses, battleTime frozen while away, Resume runs it again; Restart Stage only where it rebuilds the same fight (never Arena); Quit -> Arena screen / Vault screen / map; Arena Quit spends no attempt)"
node tests/test_autopause_modes_1489.js || FAILED=1
note "test_war_name_1489.js (Phil 3 Dec, needs playwright: declare war -> the castle's map name is red with 'War in mm:ss' under it (same font as Lv, over neither the Lv line nor the castle), ticking down; a player, a bot and one who declared war on you; reload keeps it (server war list); war started -> still red, countdown gone; war ended -> normal blue; 1280x720 + 844x390)"
node tests/test_war_name_1489.js || FAILED=1
note "test_tap_to_learn_1489.js (Phil 3 Dec, v1510 8 Dec: a tap selects + shows, Learn spends one point; was: one tap learns a talent and shows its cost on the talent; locked / no-points taps say why; phone 844x390 and desktop 1280x720; temp DB, never live)"
node tests/test_tap_to_learn_1489.js || FAILED=1
note "test_affinity_tutorial_copy_1490.js (Light and Dark tutorial copy and locale cache versions)"
node tests/test_affinity_tutorial_copy_1490.js || FAILED=1
note "test_bonus13_forced_voice_1499.js (v1499 Phil 6 Dec: the guided tutorial carries on into Bonus 1-3 and is not done until it is cleared; old finished/skipped saves are not forced; Skip/Resume/server-cleared/lost-run cases; the 14 Bonus talk lines are voiced in English - each key has its .m4a, mute/Voices off/other languages play nothing; headless)"
node tests/test_bonus13_forced_voice_1499.js || FAILED=1
note "test_screens_herolist_1454.js (lockdown 25 Nov, needs playwright: Heroes list dropdowns fit and sit above the cards, 5-a-row centred grid, tabs keep their place, phone short Talents layout hides when closed, star track colours from the screen pixels)"
node tests/test_screens_herolist_1454.js || FAILED=1
note "test_screens_heroboards_1454.js (lockdown 25 Nov, needs playwright: six-slot glyph board + current rank, painted talent board select / Learn / tooltip at 1280x720 and 844x390)"
node tests/test_screens_heroboards_1454.js || FAILED=1
note "test_screens_skillstage_1454.js (lockdown 25 Nov, needs playwright: skill preview stage pixels - one hero, the fight clip; spell art at the fight cast time, never touching the edge)"
node tests/test_screens_skillstage_1454.js || FAILED=1
note "test_screens_livepower_1454.js (lockdown 25 Nov, needs playwright: a skill upgrade changes the hero power on every screen without a reload, Skyfall included)"
node tests/test_screens_livepower_1454.js || FAILED=1
note "screen_lockdown_watchtower.js (lockdown 25 Nov round 2, needs playwright: Watch Tower painted title art and gold frame at every size)"
node tests/screen_lockdown_watchtower.js || FAILED=1
note "screen_lockdown_campaign.js (lockdown 25 Nov round 2, needs playwright: Campaign footer tabs, top bar, painted map on all 16 chapters, no-wide-art fallback, opens on your stage, Guardian and boss plates, 44 px tap boxes, stage panel buttons, Restart screenshot)"
node tests/screen_lockdown_campaign.js || FAILED=1
note "test_restart_teardown_1165.js (v1165, needs playwright: Pause > Restart Stage stops the old fight at once - no tick, unit, FX or sound of it while the new one loads)"
node tests/test_restart_teardown_1165.js || FAILED=1
note "screen_lockdown_bonus.js (lockdown 25 Nov round 2, needs playwright: Bonus stages labels + roof taps, plates never cover stages, phone place screen, small-scale battle bars/numbers/Blizzard, big ults as badges, fallen road burns)"
node tests/screen_lockdown_bonus.js || FAILED=1
note "screen_lockdown_guild.js (lockdown 25 Nov round 2, needs playwright: Guild Hall title art + one gold frame, raid team screen, live Skyfall board, fallen/burning towers, 16-guild bracket, banner picture import crop)"
node tests/screen_lockdown_guild.js || FAILED=1
note "screen_lockdown_citywall.js (lockdown 25 Nov round 2, needs playwright: City Wall gatehouse art beside the panels at every size, painted realm zoomed out, smooth zoom on a slow network, z0 detail tiles, a worked mine stays until empty)"
node tests/screen_lockdown_citywall.js || FAILED=1
note "screen_lockdown_island.js (lockdown 25 Nov round 2, needs playwright: Island of Trials title + gold-framed labels, Training Province art at 844x390 / 390x844, Drill 1 reward text, Swarm Spire hero select lobby)"
node tests/screen_lockdown_island.js || FAILED=1
note "test_province_back_1496.js (tester 5 Dec via Phil, needs playwright: a province stage screen has a Back; its Back, X and tap outside go one step back to the Training Province list; back from a province fight lands on the stage screen; Backspace steps back; the list X returns to the island - desktop, phone, phone portrait)"
node tests/test_province_back_1496.js || FAILED=1
note "screen_lockdown_island_emberdraft.js (lockdown 25 Nov round 2, needs playwright: Emberdraft title screen, players panel, drag to buy, drag a hero + second finger, hero info panel, your avatar, rank insignia, rival avatar)"
node tests/screen_lockdown_island_emberdraft.js || FAILED=1
note "screen_lockdown_forge.js (lockdown 25 Nov round 2, needs playwright: Forge painted hall, title art, Dust + Resonance banner at 5 sizes)"
node tests/screen_lockdown_forge.js || FAILED=1
note "screen_lockdown_academy.js (lockdown 25 Nov round 2, needs playwright: Academy hall, title, 8 labelled cards + centre, nothing overlapping; compact layout on short screens)"
node tests/screen_lockdown_academy.js || FAILED=1
note "screen_lockdown_pool.js (lockdown 25 Nov round 2, needs playwright: Wishing Pool stage fits, painted title, framed cards, floating orbs; cards, buttons, single and x10 results fit small screens)"
node tests/screen_lockdown_pool.js || FAILED=1
note "screen_lockdown_market.js (lockdown 25 Nov round 2, needs playwright: Market painted hall, title, subtitle, framed offers, wallet across the holder; cards inside frames at 6 sizes; painted store window tabs + cards + sideways scroll)"
node tests/screen_lockdown_market.js || FAILED=1
note "screen_lockdown_shady.js (lockdown 25 Nov round 2, needs playwright: Shady Market hall, title, subtitle, Base; Teleport card art; framed cards at 6 sizes)"
node tests/screen_lockdown_shady.js || FAILED=1
note "screen_lockdown_hut.js (lockdown 25 Nov round 2, needs playwright: Witches Hut: march / mine / attack pickers grey a 0% hero (HP 0%) and show Lv + HP % for a wounded one)"
node tests/screen_lockdown_hut.js || FAILED=1
note "screen_lockdown_egp.js (lockdown 25 Nov round 2, needs playwright: EGP: all 31 patron levels same card size, sticky header; gold phoenix on EGP, diamond phoenix on EDP)"
node tests/screen_lockdown_egp.js || FAILED=1
note "screen_lockdown_vault.js (lockdown 25 Nov round 2, needs playwright: Vault painted title in the title spot, enemy cards on hover / double tap with the floor numbers, one-screen landscape layout at every size, power on the Select Heroes cards)"
node tests/screen_lockdown_vault.js || FAILED=1
note "screen_lockdown_heroes_1463.js (lockdown 25 Nov Heroes Panel fixes on screen, needs playwright: caster numbers = the fight's Ability Power with its icon, no emoji skill lines, crit row with the class base crit, SUMMON NOW stars = the server grant, first Quick Slot / ASCEND tap after a real Campaign fight, Morvayne's lore title; phone and desktop)"
node tests/screen_lockdown_heroes_1463.js || FAILED=1
note "screen_lockdown_arena.js (lockdown 25 Nov round 2, needs playwright: Arena painted title beside Base, one-screen board at every size, Arena Shop painted title / framed items / price buttons / coin balance)"
node tests/screen_lockdown_arena.js || FAILED=1
note "screen_lockdown_well.js (lockdown 25 Nov round 2, needs playwright: Starless Well plaque title, painted back button, gold buttons; phone and Fold: every next square on screen and tappable, the title bar does nothing)"
node tests/screen_lockdown_well.js || FAILED=1
note "screen_lockdown_hud.js (lockdown 26 Nov round 4, needs playwright: Hub HUD - Commander group top-left, currency row left of MENU, 17 building tap boxes probed + tapped, chat bar snug bottom-left, MENU fits short phones, Heroes / hero pop-outs centred with a 4-side frame, Floating Isle fills the screen, hero loading cards (campaign + versus), Fold / tablet fit of town, map, pop-out and battle)"
node tests/screen_lockdown_hud.js || FAILED=1
note "screen_ult_card_press_1501.js (v1501 tester A P4, needs playwright: the whole battle hero card takes the ult press - phone, Fold, desktop; control with no energy)"
node tests/probe_world_churn_1504.js || FAILED=1
node tests/test_friction_1505.js || FAILED=1
node tests/test_labels_1506.js || FAILED=1
node tests/test_timers_1507.js || FAILED=1
node tests/test_march_speed_1508.js || FAILED=1
node tests/test_bot_castles_off_1508.js || FAILED=1
node tests/test_castle_loot_text_1508.js || FAILED=1
node tests/test_guild_contrib_1508.js || FAILED=1
node tests/test_guild_panel_fast_1517.js || FAILED=1
node tests/test_tech_sum_1518.js || FAILED=1
node tests/test_war_shrine_1509.js || FAILED=1
node tests/test_shrine_world_1509.js || FAILED=1
note "test_shrine_march_cap_1559.js"
node tests/test_shrine_march_cap_1559.js || FAILED=1
node tests/test_shrine_fight_1509.js || FAILED=1
node tests/test_war_shrine_final_1510.js || FAILED=1
note "test_shrine_flame_steal_1513.js (v1513 Phil 9 Dec: Shrine Flame stealing - 5 % a wall-damaging hit, Flame Thief to 30 %, hold 10, all Shrine bonuses off while stolen, holder Tears an hour, 5-day return + 24 h, send back, wall damage frees all, protection table, Group Attack leader)"
node tests/test_shrine_flame_steal_1513.js || FAILED=1
note "test_shrine_wall_1560.js (v1560 Phil 17 Dec: \"That 50% should be 50% of that 10%\" - War Shrine wall damage +50 % of the base hit at most, Breach +50 % on the first won hit of the day, EDP +10 % of the hit, castle protection -30 % at most; every combination, both castle-hit paths, texts in 16 languages + patch note; CONTROL live 6052c7f2b)"
node tests/test_shrine_wall_1560.js || FAILED=1
node tests/test_guild_buildings_1510.js || FAILED=1
node tests/test_embassy_garrison_1510.js || FAILED=1
node tests/test_embassy_attack_1513.js || FAILED=1
node tests/test_guild_research_1510.js || FAILED=1
node tests/test_guild_buildings_full_1510.js || FAILED=1
note "test_guild_points_1513.js (Phil 9 Dec: guild levels -30 %, level 10 keeps earning to 12,600, 1 guild point per 100 build points on every building, pace model)"
node tests/test_guild_points_1513.js || FAILED=1
note "screen_embassy_1510.js (v1510, needs playwright: Embassy + 5 guild buildings + guild area + ring of castles on the World Map, one placed live from the map; desktop + phone)"
node tests/screen_embassy_1510.js || FAILED=1
note "screen_embassy_levels_1510.js (v1510, needs playwright: the 10 Embassy levels side by side on the World Map, 3x3 each, their own art)"
node tests/screen_embassy_levels_1510.js || FAILED=1
note "screen_castles_academy_1510.js (v1510, needs playwright: 21 castles side by side by Academy level + a guild's Embassy and 5 small buildings, max zoom)"
node tests/screen_castles_academy_1510.js || FAILED=1
note "screen_embassy_tab_1510.js (v1510, needs playwright: Guild Hall > Embassy tab - level, guards, build points, upgrade, buildings)"
node tests/screen_embassy_tab_1510.js || FAILED=1
note "screen_embassy_red_1513.js (v1513, needs playwright: Embassy tab + map card with red damage, burning art)"
node tests/screen_embassy_red_1513.js || FAILED=1
note "screen_wm_guild_banner_1513.js (v1513, needs playwright: World Map - castle label is one row [guild banner][Name] (NPC: name only) centred on the tile line under the castle at 2 zooms, no level, no YOU, none for a guildless castle, uploaded picture fetched once; shield, fire, war timer; phone + full screen)"
node tests/screen_wm_guild_banner_1513.js || FAILED=1
note "screen_guild_banner_art_1514.js (v1514, needs playwright: painted guild banners - World Map + small banners composed from the painted pieces at screen size (never upscaled), guild screen, banner picker 20 shapes + 20 emblems painted, uploaded picture inside the frame on every shape, 20x20 at 128 px and screen size, vector fallback when the pieces are blocked; phone + full screen)"
node tests/screen_guild_banner_art_1514.js || FAILED=1
note "screen_banner_map_shots_1514.js (v1514, needs playwright: shots for Phil - small painted guild banners on the World Map, phone DPR 3 + labels crop, full screen DPR 1, contact sheet 20 colours x 10 shapes at DPR 1/2/3; checks every banner finished drawing)"
node tests/screen_banner_map_shots_1514.js || FAILED=1
note "test_banner_centre_1527.js (v1527 Phil 12 Dec: banner emblems centred by default, guilds can move them - move table, centred placement table, POST /api/guild/banner save/round/clamp/refuse, picture drops the move, World Map row carries it)"
node tests/test_banner_centre_1527.js || FAILED=1
note "screen_banner_centre_1527.js (v1527, needs playwright: all 400 shape x emblem centred + on the cloth at 128 px and map size, largest moves on the cloth, vector spot, contrast rim, map labels centred vs moved, editor Move emblem pad - arrows/limit/Centre/drag/save, before|after proof shots)"
node tests/screen_banner_centre_1527.js || FAILED=1
note "test_embassy_group_attack_1513.js (v1513 Phil 12:3x: enemy Embassy = Attack + Group Attack on the World Map only; Group Attack resolves with the Embassy rules)"
node tests/test_embassy_group_attack_1513.js || FAILED=1
note "test_defend_cap_1513.js (v1513 Phil 9 Dec ~15:05: 10 defender lines per guild mate's castle, the 11th to arrive is turned away)"
node tests/test_defend_cap_1513.js || FAILED=1
note "screen_embassy_choice_1513.js (v1513, needs playwright: tapping an enemy Embassy shows Attack + Group Attack; each opens the normal screen)"
node tests/screen_embassy_choice_1513.js || FAILED=1
note "screen_glyphs_maxed_1510.js (v1510, needs playwright: a fully ascended hero's Glyphs tab shows the six filled-in glyphs, not a completed prompt)"
node tests/screen_glyphs_maxed_1510.js || FAILED=1
note "screen_war_shrine_1510.js (v1510, needs playwright: town War Shrine plate -> War Shrine screen, Farming / War / Utility tabs, buy one level)"
node tests/screen_war_shrine_1510.js || FAILED=1
note "screen_shrine_flame_1513.js (v1513, needs playwright: Shrine Flame button -> flame panel holding 3 flames, Send back flame, stolen view with the holder in red, Flame Thief beside WAR DRUMS)"
node tests/screen_shrine_flame_1513.js || FAILED=1
note "screen_war_shrine_full_1523.js (v1523, needs playwright: the War Shrine full screen - art loads, everything on screen at 9 window sizes, one-line plates, tiles tap, Upgrade + Shrine Flame pop-ups; PNG of the War tab 1920x1080 + 844x390)"
node tests/screen_war_shrine_full_1523.js || FAILED=1
note "screen_guild_duel_1527.js (v1527, needs playwright: guild tab row fits with Duel at the far right, roster last online, Duel list / line pop-out / view-only hero panel / your duel line + builder / a duel + reports; phone + full screen + German)"
node tests/screen_guild_duel_1527.js || FAILED=1
note "screen_guild_world_tree_1216.js (ChatGPT Guild Hall + World Tree reign view, needs playwright: larger Guild frame than before, chat composer in view, tabs fit, World Tree 2nd-to-last (v1562), every tab shot, 10 roles / 6 gift tiers, crown + rule + gift permissions; desktop + 2 phones + German)"
node tests/screen_guild_world_tree_1216.js || FAILED=1
note "test_cred_mine_fx_1513.js (v1513: credential guild mines sparkle - strip config, cred flag reaches the map, inline scripts parse)"
node tests/test_cred_mine_fx_1513.js || FAILED=1
note "screen_cred_mine_fx_1513.js (v1513, needs playwright: a credential guild mine animates on the World Map, a normal one does not; card icon; desktop + phone)"
node tests/screen_cred_mine_fx_1513.js || FAILED=1

note "screen_mine_foes_preview_1215.js (needs playwright: mine guardian formation and usable send controls at phone sizes)"
node tests/screen_mine_foes_preview_1215.js || FAILED=1
note "test_infirmary_move_1513.js (v1513: a castle move settles the guild Infirmary clock - moving in heals nothing for the hours outside, moving out heals the hours inside only)"
node tests/test_infirmary_move_1513.js || FAILED=1
note "test_mine_commit_fail_1513.js (v1513: a mine resolve whose save fails puts the shared mine stock + guild credentials back; the retry takes / pays exactly once)"
node tests/test_mine_commit_fail_1513.js || FAILED=1
note "test_arrival_order_1514.js (v1514 Phil 9 Dec: every World Map attack settled by the server in landing-ms order; a Group Attack fights every garrison line first; a defeated line is home at once)"
node tests/test_arrival_order_1514.js || FAILED=1
note "test_siege_batch_1522.js (v1522 test 1e 08:15: a site's sieges planned back to back on one group save, the next first fights fetched ahead, each player answered once its own result is on disk - 24 sieges on two cities settled byte-identical to the old one-at-a-time way, also with a save failing in the middle; WORLD_ARRIVAL_PIPE=0 off; fetching ahead WORLD_ARRIVAL_SPEC=1, off by default)"
node tests/test_siege_batch_1522.js || FAILED=1
note "test_embassy_save_fail_1524.js (v1524: an Embassy attack whose save fails - its guild change is undone (exactly 1 credential moves, same red), pipelined and WORLD_ARRIVAL_PIPE=0; never sent home with no fight)"
node tests/test_embassy_save_fail_1524.js || FAILED=1
note "test_deep_piece_1525.js (v1525: the Skyfall tournament saved node by node - patches rebuild the piece exactly, a quiet match is not walked, the audit counts what a shortcut hid, journal-v3, reload equal; SKY_DEEP_SAVE=0 off)"
node tests/test_deep_piece_1525.js || FAILED=1
note "test_skyfall_lock_speed_1525.js (v1525: a 16 x 65 Skyfall run OFF (v1524) and ON from the same world - the Monday and 18:00 locks never stall the game thread 1 s, same boards, save bytes per march, reload exact; SKY_LOCK_SLICE=0 / SKY_DEEP_SAVE=0 / SKY_VIEW_CACHE=0 off)"
node tests/test_skyfall_lock_speed_1525.js || FAILED=1
note "test_listen_backlog_1526.js (v1526c: the accept queue is LISTEN_BACKLOG 4096 (capped by somaxconn), not 511 - 900 new connections while the game thread is busy wait for no 1 s handshake resend; LISTEN_BACKLOG=0 off)"
node tests/test_listen_backlog_1526.js || FAILED=1
note "test_named_past_scan_1526.js (v1526c: a save naming its players lands in under 1 s while a whole-world scan is held open 20 s; on disk before the scan commits; the world read back equals memory; SAVE_NAMED_BYPASS=0 off)"
node tests/test_named_past_scan_1526.js || FAILED=1
note "test_named_past_scan_http_1526.js (v1526c: through the server - a named route replies in under 1 s while a 20 s scan is open; SAVE_NAMED_BYPASS=0 waits)"
node tests/test_named_past_scan_http_1526.js || FAILED=1
note "test_skyfall_lane_carry_1525.js (v1525: a tower picked before sign-up is refused; a pick carried on the member from an earlier tournament, or made in the sign-up window, stands at the 18:00 lock through two restarts; ON = OFF)"
node tests/test_skyfall_lane_carry_1525.js || FAILED=1
node tests/test_city_plunder_math.js || FAILED=1
node tests/test_city_plunder_http.js || FAILED=1
node tests/test_quest_dot_count_1509.js || FAILED=1
node tests/test_guide_clear_1377.js || FAILED=1
node tests/screen_ult_card_press_1501.js || FAILED=1
note "screen_lockdown_account_hud.js (lockdown 26 Nov round 4, needs playwright: painted theme + header boxes on every menu screen, pop-out and building, framed hero/quest/mail/diamond/sign-in cards, quest/mail/sign-in state glows, building main screens + Temple stage, sign-in gate + Terms centred and gold-framed at 5 sizes, Settings Account Google/Facebook panels, Glossary all creatures face crop + card backgrounds)"
node tests/screen_lockdown_account_hud.js || FAILED=1
note "screen_lockdown_mail.js (lockdown 26 Nov round 4, needs playwright: Start Here tutorial - gold glow + halo + bobbing arrow in town and Campaign, MENU then entry glows, Vael-only hero glow, Base during the tutorial, reopens at top + scrolls to the step, framed list at 3 sizes; real 1-1 first clear - coach holds per hero, gold ring drag / re-prompt, Tap to continue, Vael ready at ~90% HP)"
node tests/screen_lockdown_mail.js || FAILED=1
note "screen_lockdown_sound.js (lockdown 26 Nov round 4, needs playwright: Sound - real-page fights on a silent real audio context: every sound peak within 33 ms of its blow/release/arrival frame and the right file per hero/spell at 1x, 2x and across a Pause mid-cast; all 10 battle songs loop twice on their seam within 50 ms of loopEnd with no heal; every sfx file within 2 LU of -16 LUFS-M + offset)"
node tests/screen_lockdown_sound.js || FAILED=1
note "screen_lockdown_picker_1468.js (lockdown 26 Nov v1468, needs playwright: shared squad picker - mode titles from 7 entry points, owned heroes by power, class filter, Well loan hero, marching / on Line tags, pick 5 / 10, battle button states incl. NEED STAMINA, Reset Comp, empty slots inert, squad saved per mode + reload; result screen fits win + loss at 844x390 / 740x360 / Fold; summon cost 10/30/80 vs server table; 9,999 fragment cap after a Wishing Pool duplicate; lore narration play / stop / Voice off; HD glyph icons at DPR 2; no fight art after battle start, frame gaps, phone art tier, Download all art sizes + cache)"
node tests/screen_lockdown_picker_1468.js || FAILED=1
note "screen_lockdown_skyfall_1469.js (lockdown v1469, needs playwright, ~8 min: Skyfall on a REAL war - missed members/lines line = the server, five lanes side by side with no early result, fight duration = skyFightMs (shortest at x1, longest at x20), marching lead heroes, lane report from swords and from a spent tower after the bell, Records rows yours-left with Watch, live fight view with clock + two waiting columns, Watch plays the stored fight with Leave and no Skip while the war runs; bracket drawing printed for Phil)"
node tests/screen_lockdown_skyfall_1469.js || FAILED=1
note "screen_lockdown_well_tent_1469.js (lockdown v1469, needs playwright, ~4 min: Starless Well tent - 3 different loans = the server's options with their +30/+20 or +45/+30 buffs, an owned hero on offer, the picked loan joins the run's squad)"
node tests/screen_lockdown_well_tent_1469.js || FAILED=1
note "screen_lockdown_wall_tint_1469.js (lockdown v1469, needs playwright, ~3 min: teleport tap mode - #teleVeil green on own land, red on another region, on screen too; a tap on red drops the refusal pin and teleports nothing)"
node tests/screen_lockdown_wall_tint_1469.js || FAILED=1
note "screen_lockdown_avatar_1469.js (lockdown v1469, needs playwright, ~5 min: Emberdraft lobby 10 3D avatars, a drag turns the model, a pick sticks across reopen and reload, rivals all different and not yours)"
node tests/screen_lockdown_avatar_1469.js || FAILED=1
note "test_skyfall_real_fights_1458.js (v1458 Phil 26 Nov 'fix that': a real Skyfall war records every march on the match - result, seed, entry health - sends it with the match view, Watch serves the stored fight, it survives a restart, capped per war and dropped when the reports come down; the board plays it through the simulator lane player)"
node tests/test_skyfall_real_fights_1458.js || FAILED=1
note "test_vault_enrage_1458.js (v1458 Phil 26 Nov 'they all need their own enrage type that fits their abilities': one enrage per Vault boss, 20 ids and 20 effect types, the server's bossRule is the boss's own enrage, each effect checked on a live board, real Vault fights enrage at their line, only in the Vault, all 15 packs + en-XA re-hashed)"
node tests/test_vault_enrage_1458.js || FAILED=1
note "test_damage_done_1388.js (v1388 Damage Done, needs playwright: the panel after every fight, damage = health lost, healing counted, four sizes; v1471 every row keeps heal + taken)"
node tests/test_damage_done_1388.js || FAILED=1
note "test_spire_floating_stick_1498.cjs (v1498 Swarm Spire phone controls, needs playwright: the stick appears where the left-half finger lands and follows it, a second finger fires a skill / the ULT while the hero keeps moving, no stick on the right half / Pause / HUD / a skill; desktop WASD + mouse unchanged)"
node tests/test_spire_floating_stick_1498.cjs || FAILED=1
note "screen_spire_tells_1214.cjs (Spire before and after combat capture, approved cluster only)"
node tests/screen_spire_tells_1214.cjs || FAILED=1

note "screen_spire_followups_1218.cjs (Vex and Nerisse phone proof, approved cluster only)"
node tests/screen_spire_followups_1218.cjs || FAILED=1
note "test_server_table_1527.js (v1527 Servers table: Low/Medium/High/Full at 999/1000/1499/1500/1999/2000, the server-chars lookup (headers, cache, unknown), real Server 1 + 2: character names on both, a new character appears, guests and other accounts see only their own, the LAN route refuses no secret / wrong secret / Cloudflare)"
node tests/test_server_table_1527.js || FAILED=1
note "screen_server_table_1527.js (v1527 Servers table, needs playwright: 4 titles in Phil's order over their columns, 5 rows, colours, names, who can be tapped, phone/desktop/full screen + German/Russian; LIVE with the popup open: a server goes Offline and back, counts cross the lines, the open server moves; SHOTPNG shots)"
node tests/screen_server_table_1527.js || FAILED=1
note "test_lang_coverage.js (player-facing localization browser crawler)"
node tests/test_lang_coverage.js || FAILED=1
note "test_notify_server.js (vNEXT notifications, Phil 12 Dec 2026: switches saved per account, others cannot read/change them; attack / Arena drop / Group Attack / whisper / new day each ON = a VAPID-signed encrypted phone notification with the right text, OFF = nothing; bursts folded; whisper words never sent; away whispers kept; NOTIFY=0 = nothing)"
node tests/test_notify_server.js || FAILED=1
note "screen_notify_settings.js (vNEXT notifications, needs playwright: Settings > Notifications on phone 844x390, full screen 1920x1080 and German phone - 6 switches all on, saved on tap, master greys the rest; the server new-day line arrives as a toast at the top and taps to Daily Sign-in; attack / rank / whisper toasts tap through; a switched-off kind never shows)"
node tests/screen_notify_settings.js || FAILED=1
note "test_arena_fresh_1529.js (v1529 Phil 13 Dec 'Soul eater isn't updating': the Arena opponent card = the defender's CURRENT ledger levels + the sum of their hero cards (RULE 26), the ladder shows the same number, ?ids= re-reads the same board with no new pick)"
node tests/test_arena_fresh_1529.js || FAILED=1
note "test_war_chest_level_1529.js (v1529 Phil 13 Dec 'gold from those chests should change per level like gold purchase': a War Chest pays 12.5 Market gold buys at the player's level - 14,750 / 96,913 / 688,750 at levels 1 / 50 / 100 - and the client shows the same number)"
node tests/test_war_chest_level_1529.js || FAILED=1
note "test_mines_rate_1535.js (v1535 Phil 14 Dec: a mine trip pays by the MINE level - 8 trips at mine ceil(L/10) = the full day of 8 top-bar buys at L10..L100, never below it; Phil 15 Dec: no level or power lock - a recommended power per mine, a server-seeded roll -5% ~21% / even 50% / +5% ~78% and the watchable fight agrees with it; top-bar buy, city pay and shop crates unchanged; CONTROL v1533 haul)"
node tests/test_mines_rate_1535.js || FAILED=1
note "test_acad_buy_1565.js (v1565 Phil 17 Dec: one Buy Resources purchase = 1% of levelCost(commander level) of each resource, round 10, min 10; resShopAmount, mine hauls and Skyfall season rewards unchanged; client shows the server quote)"
node tests/test_acad_buy_1565.js || FAILED=1
note "test_shop_heroes_1532.js (v1532 Phil 14 Dec: Grosk, Zahri, Meridian, Oakmir out of the Diamond wish and campaign rewards - 2000 Diamond rolls + pity with every other hero owned pay none of them; every hero stage of Normal/Elite/Veteran swept pays its named hero, never a shop hero; the old Oakmir stages pay and fight Mirelle and stay about as hard (real engine); owned fragments kept)"
node tests/test_shop_heroes_1532.js || FAILED=1
note "test_daily_shops_unit_1533.js (v1533 daily shops rules: Market 6/7/8 slots, Arena/Spire 2/3/4 rotating, 10 a day shop heroes, re-roll 1x..5x gold / 50..250 coins, Spire pay, deterministic roll)"
node tests/test_daily_shops_unit_1533.js || FAILED=1
note "test_shops_1533.js (v1533 daily shops on a real server with a moved clock: per player + per day stock, SOLD one-time buys, level scaling L1/30/70/100, 10 a day caps, re-rolls, Spire Coin earn + cap + cheat rejects, old ledger migration, idempotent replays, no mythical, old routes refused, 16 languages)"
node tests/test_shops_1533.js || FAILED=1
note "test_shop_only_heroes_1533.js (v1533 Phil 14 Dec: Grosk, Zahri, Meridian, Oakmir only from their shops - star chest, quest fragments, sign-in Saturday hero, daily shops, client random picks; owned fragments kept)"
node tests/test_shop_only_heroes_1533.js || FAILED=1
note "test_shop_pools_1533.js (v1533 v5 Phil 14 Dec: one random shop list per commander-level bracket in server/shop-pools.json - generator == file, every bracket valid, L5 vs L75 lists differ)"
node tests/test_shop_pools_1533.js || FAILED=1
note "test_shop_value_1533.js (v1533 Phil 14 Dec 12:3x: every Market / Shady / Arena / Spire buy at L10-100 costs at least 0.03 days of free play, earn model in the test)"
node tests/test_shop_value_1533.js || FAILED=1
note "test_spire_upgrades_1533.js (v1533 v4 Phil 14 Dec: Spire Run Upgrades - the run numbers, buy to max / refusals / idempotent / tx, token carries the levels, run checks hold, old ledgers, 16 languages)"
node tests/test_spire_upgrades_1533.js || FAILED=1
note "test_shop_deals_1215.js (Phil 15 Dec: Market + Shady deals - 10% of rolled items, d6 = 10-60% off, never Arena/Spire, deal price charged, re-roll re-rolls the deal, Patron once; Teleport Scrolls 300 each)"
node tests/test_shop_deals_1215.js || FAILED=1
note "test_shop_stepdown_1215.js (coordinator 15 Dec: no shop amount ever steps down at a level edge - Market glyph + hero slots, every Arena / Spire / Shady item; Diamond Pool limit kept)"
node tests/test_shop_stepdown_1215.js || FAILED=1
note "test_stat_breakdown_1216.js (Phil 16 Dec + coordinator: Stats tab shows what the hero fights with - shown == makeUnit for all 61 heroes at 5 setups, breakdown sums exactly, Skills text follows, AP only where the fight uses it, glyph + ascension bonuses as data, In some fights note, 16 languages)"
node tests/test_stat_breakdown_1216.js || FAILED=1
note "test_journal_feats_1556.js (Phil 17 Dec: Achievement Journal rework - 58 achievements, every feat only under its condition, diamonds once, ship-day backfill once, stats in fights server = page, card power without double count, Journal board count)"
node tests/test_journal_feats_1556.js || FAILED=1
note "screen_stat_source_tabs_1216.js (needs playwright: compact Stats sources and original geometry)"
node tests/screen_stat_source_tabs_1216.js || FAILED=1
note "screen_journal_feats_1556.js (v1556 Achievement Journal, needs playwright: mid-progress + new account, phone 857x396 / 2340x1080 / PC 1280x720 / pop-out 960x540 / full screen 1920x1080, hero stat breakdown Journal lines - shots for Phil)"
node tests/screen_journal_feats_1556.js || FAILED=1
note "test_shop_screens_1533.js (v1533 shop screens in the real page, needs playwright: Market, Shady, Arena, Spire Items + Run Upgrades, Diamond shop at L5/35/75 (+ L75 German) x phone portrait / phone landscape / tablet / desktop - text inside cards, no cut text, no overlapping or covered tap targets, icons, prices, SOLD after a real buy, restock timer, re-roll, MAX; screenshots + a contact sheet per shop)"
node tests/test_shop_screens_1533.js || FAILED=1
note "test_gem_packs_1297.js (v1297 + v1533: every Diamond shop pack shows exactly what the server credits - client GEM_OFFERS run against server SHOP_OFFERS)"
node tests/test_gem_packs_1297.js || FAILED=1
note "test_skip_dialogue_1216.js (Phil 16 Dec, needs playwright: Settings > Feature guides \"Skip all future dialogue\" - off by default; on = no guide talk on 8 screens, tutorial flags/rewards unchanged, Bonus 1-3 talks hand back exactly like Skip, a talk on screen closes on its next Next as Skip; off again = unseen guides return; cloud save + reload + fresh device; row look + before/after Settings shots at 857x396, 780x360, 960x540, 1280x720)"
node tests/test_skip_dialogue_1216.js || FAILED=1
note "test_voice_chain_1554.js (Phil 17 Dec, needs playwright: the voice chain - every line has its clip + words, no line before its unlock at levels 1-80, base map plate glows after the line, tap opens the screen and plays the next line, tab glows chain, Next past a missing target, Skip; phone + PC video proof)"
node tests/test_voice_chain_1554.js || FAILED=1
note "test_vo_reset_1562.js (Phil 17 Dec: every current player hears the guide talks + voice chain again - old account with all lines heard hears line 1 again; runs once per account; no reward paid again; Skip all future dialogue kept)"
node tests/test_vo_reset_1562.js || FAILED=1
note "test_mine_rules_1216.js (v1548 Phil 16 Dec: an empty mine spends no daily attack; a mine another player holds spends 1 at send (replay spends nothing more, recall before landing gives it back, none left = refused); a race lost to another player = a fight on arrival, no attack spent; a guild member's mine refused; a race lost to a guild member = sent home, no fight, a notice; restart while marches are in flight)"
node tests/test_mine_rules_1216.js || FAILED=1
note "test_rally_attack_refund_1567.js (v1567 Ember audit 18 Dec 3.2: no fight, no attack used - a Group Attack blocked at landing (shield) or rolled back by the server gives the leader's daily attack back once (r.atk.back, saved), same game day only (r.atk.k); a real fight keeps it spent; restarts and retries never refund twice; report line in 16 languages; CONTROL live 7d3a4b47a)"
node tests/test_rally_attack_refund_1567.js || FAILED=1
note "test_mine_capture_1571.js (v1571 Phil 1 Oct rule, OK 18 Dec: beat a mine's holder and take what they mined - holder home with 0 (lost N, by), the base ore leaves the mine once and rides with the winner, paid once at its settlement; loss = no transfer; guild member's mine refused; empty mine = no attack; restarts / retries / two settles at once never pay twice; mails +N captured / Lost N to name; CONTROL live cdf1e21f8)"
node tests/test_mine_capture_1571.js || FAILED=1
note "test_patron_chart_no_attack_buys_1568.js (v1568, Phil 14 Dec \"Attacks are not buyable with diamonds\"; v1570 attack-card USE lines at EGP 0/3/5/9/13/15 + EDP 3/6/9/12/15: the Patron chart has no attack-buy line in any language, no 400-diamond attack pack, egp/edp 16 levels each (stray 17th EDP string gone), every other chart line + translation unchanged vs live v1567, page content-pack hashes match, buy-attacks still refuses)"
node tests/test_patron_chart_no_attack_buys_1568.js || FAILED=1
note "test_gshop_attack_card_price_1569.js (v1569 Phil 18 Dec: \"Should take 4 days to get a attack card about to make it 2500 coins\" / \"Teleport cards 1000\": Guild Shop Attack Card 2500 (2499 refused, nothing taken; weekly limit holds), Teleport Scroll 1000 (999 refused; 72 h cooldown holds), Wild Teleport 600; client = server)"
node tests/test_gshop_attack_card_price_1569.js || FAILED=1
note "test_guild_help_cd_1569.js (v1569 Phil 18 Dec: guild research Help - each player's own cooldown, (25 - building level) h: 24 h at level 1, 15 h at level 10; level at the click; no today wording, the button counts down from helpReadyAt; real server)"
node tests/test_guild_help_cd_1569.js || FAILED=1
note "test_manifest_caps_1572.js (v1572, Ember STALE HELP TEXT 18 Dec item 1: the Economy panel daily limits = the numbers the routes enforce - guild contributions 10, base city attacks 15, Vault free sweeps, training plays, guardian/boss runs, Spire coins read from each enforcement line; no mining cap advertised (none since v1210); real server /api/manifest)"
node tests/test_manifest_caps_1572.js || FAILED=1
note "test_mine_haul_total_1565.js (v1565 Phil 17 Dec: with per-second mining a full hold of every mine level 1-10 pays exactly the haul table - levels 2-10 cut; a retreat pays what was mined; three holds empty the mine exactly)"
node tests/test_mine_haul_total_1565.js || FAILED=1
note "shots_mines_1565.js (v1565 release shots for Phil, needs playwright: a held mine ticking (card + Marches), the retreat mail, the guild-mate send-home notice + mail at phone 2340x1080 / 857x396 / PC 1280x720)"
node tests/shots_mines_1565.js || FAILED=1
note "shots_mine_capture_1571.js (v1571 release shots for Phil, needs playwright: the attacker's Mines mail (+N captured, captured from name) after a won fight for a held mine + Retreat, and the beaten holder's notice + Mines mail (Lost N to name) at phone 2340x1080 / PC 1280x720, pop-out + full screen, row + opened)"
node tests/shots_mine_capture_1571.js || FAILED=1
note "screen_mail_1538.js (v1538 Mail remake + MENU, needs playwright: MENU shows every entry with no scroll; Mail at the dev panel size, solid header + X, fixed tabs, only the list scrolls, compact rows (5+ on a phone), tap opens the full mail, Watch/Share, 4 tabs, empty state, full screen; 8 sizes)"
node tests/screen_mail_1538.js || FAILED=1
note "screen_hut_tabs_1536.js (v1552 Hut locked master, needs playwright: Defense / Cauldron / City Wall - one panel box, fits with no scroll at every size, no diamond attack buy on the City Wall tab, guide bar off the buttons)"
node tests/screen_hut_tabs_1536.js || FAILED=1
note "screen_defense_tabs_1563.js (v1563 Phil 17 Dec 'They jump in size' / 'edit button keeps bouncing', needs playwright: Defense / Cauldron / City Wall switched in every order fast + slow, every painted frame - one box + frame, Edit fixed, title steady, no stale / stacked tab, late Cauldron reply, timers)"
node tests/screen_defense_tabs_1563.js || FAILED=1
note "screen_hut_locked_paint_1216.js (v1552 Hut locked master, needs playwright: locked 857x396 Witches Hut geometry at every size, Edit beside each Line title, backdrop to the viewport edges)"
node tests/screen_hut_locked_paint_1216.js || FAILED=1
note "test_wild_tp_1216.js (v1543 Phil 16 Dec 2026: \"6 for cooldown on scroll, you get 1 free every 24 hours, free doesn't stack\" - real server, moved clock: free first, then a scroll; a 2nd scroll inside 6 h refused, after 6 h works; free back 24 h after the last FREE use; no stacking after 48 h idle; requestId idempotent; old saves keep the free use the 6 h rule promised; 16 languages + patch note 1.9.85)"
node tests/test_wild_tp_1216.js || FAILED=1
note "test_launch_welcome_1216.js (v1544 launch welcome gift, Phil 16 Dec: 1,000 diamonds once per account to every account signed in 1-8 Jan 2027 ET - two real servers with a moved clock: before / inside / after the week, second read + sign-in, reads at once, tester / NPC / admin / guest left out, free not paid, reset + restart keep the flag, once across Server 1 and 2)"
node tests/test_launch_welcome_1216.js || FAILED=1
note "screen_talent_totals_1557.js (v1557 Phil 17 Dec, needs playwright: Askel's Close the Ranks tooltip at 1/3 and 3/3 on the phone 857x396 and PC 1280x720, pop-out and full screen: total beside the rank, per-rank sentence kept, text fits the same plate)"
node tests/screen_talent_totals_1557.js || FAILED=1
note "screen_talents_3rows_1218.js (three full Talent rows for every hero, cluster browser)"
node tests/screen_talents_3rows_1218.js || FAILED=1

note "screen_hero_tab_frame_1218.js (hero detail tab geometry and visual proof, cluster browser)"
node tests/screen_hero_tab_frame_1218.js || FAILED=1
note "test_bag_discard_1216.js (Phil 16 Dec: POST /api/bag/discard - XP potion tiers, Ember Roast, glyph fragment stacks; new count in the reply, over-count / bad count / unknown item refused with codes, idempotent requestId, counts persist across a restart, bag:discard ledger rows, replies under 1 s, 16 languages)"
node tests/test_bag_discard_1216.js || FAILED=1
note "screen_hero_guide_1566.js (Phil 17 Dec, needs playwright: a guide talk over the hero window - nothing of the window under the strip for every hero on Stats and every tab, the end of the content scrolls above the strip, frame size unchanged, the < > hero arrows fully inside the window and on top; 780x360@3 phone, 857x396, 1280x720, pop-out + show())"
node tests/screen_hero_guide_1566.js || FAILED=1
note "screen_skill_hold_1567.js (v1567 Phil 17 Dec, needs playwright: a real hold on the Skills + at phone 2340x1080, phone 857x396, PC 1280x720 - tap = 1, 0.9 s = 1, 3.2 s hold speeds up, level / price / gold bar / server agree, never two requests open, leaving the + stops it, no browser long-press / right-click menu; videos)"
node tests/screen_skill_hold_1567.js || FAILED=1
note "screen_patron_chart_1568.js (v1568, needs playwright: the Patron screen at phone 2340x1080, PC 1280x720 and PC 1280x720 in German - own EGP 2 page + browsed EGP 3/5/15 and EDP 3/15 - no line offers buying attacks or 10 attacks for 400 diamonds, every adds list = the chart lines for that level, no page errors)"
node tests/screen_patron_chart_1568.js || FAILED=1
note "shots_release_1563.js (v1563 release shots for Phil, needs playwright: the Bag tiles + item pop-up + discard question, a skill + held, at phone 2340x1080 / 857x396 / PC 1280x720 in the pop-out and full screen; Defense / Cauldron / City Wall switching incl. PC full screen 1920x1080 - SHOT64 lines carry the shots)"
node tests/shots_release_1563.js || FAILED=1
note "test_mine_per_second_1536.js (v1536 Phil 14 Dec: mines are mined per second - left counts the squads on it, a retreat at the mine brings home what was mined so far, a retreat mails the Mines tab, a mine at 15% or less moves when its last squad leaves)"
node tests/test_mine_per_second_1536.js || FAILED=1
note "test_attack_cards_day_1570.js (v1570 Phil 15 + 18 Dec: attack cards USABLE a day by Patron level - EGP 0-2 = 0, EGP 3 = 1 (20 cards: 1 today, 19 kept), EGP 5 = 2, EGP 15 = 5, EDP 15 = 10; refused uses take nothing; per game day (09:00 ET reset); a restart does not reset; two devices at once cannot pass the limit; badge over the World Map attack button only; no diamond buy; 16 languages)"
node tests/test_attack_cards_day_1570.js || FAILED=1
note "screen_attack_cards_day_1570.js (v1570, needs playwright: World Map attack screen (pop-out + full screen) at phone 2340x1080, PC 1280x720 and PC German - Attack cards left today 1/1 then 0/1 over the attack button, a 2nd card refused and kept, Patron screen EGP 3 / EDP 15 shows Attack cards a day 1 / 10 with no uses-left counter)"
node tests/screen_attack_cards_day_1570.js || FAILED=1
note "screen_refusal_popup_1573.js (v1573 Phil 18 Dec: \"Make is a mid screen pop up, they have to hit ok\" - refusals (attack-card daily limit, Prestige before EGP 15, not enough diamonds) open the centred OK pop-up over the open panel at phone 2340x1080, PC 1280x720 and PC German; no flying banner; OK / Enter / Escape close it; two in a row = one pop-up; a success keeps the banner)"
node tests/screen_refusal_popup_1573.js || FAILED=1
note "test_skyfall_lines_patron_1574.js (v1574 Phil 18 Dec: Skyfall lines by Patron level - EGP 0-4 = 3, EGP 5 = 4, EGP 11 = 5, EDP 1 = 6, EDP 8 = 7; save refused over the cap with the Patron reason; a saved line-up over the cap fields its first N, kept on the account; roster counts use the cap; a tournament made before v1574 keeps 7; the next one uses the caps)"
node tests/test_skyfall_lines_patron_1574.js || FAILED=1
note "screen_arena_reset_1574.js (shared Arena Reset and Buy slot, all 16 languages, three viewport sizes, and server reset flow)"
node tests/screen_arena_reset_1574.js || FAILED=1
note "screen_patron_skyfall_1574.js (v1574 Phil 18 Dec: Skyfall Edit Team at EGP 0 (3/3, lock 4 lines at EGP 5) and EDP 8 (7/7), full screen + pop-out; Patron pages own EGP 0 / EDP 8 and browsed EGP 4/5/11, EDP 1/8 show the Skyfall lines number; no Arena instant reset / 5 heroes on a guild war line)"
node tests/screen_patron_skyfall_1574.js || FAILED=1
note "test_anchor_1575.js (v1575 Phil 18 Dec: heroes anchored in battle - 23 clips with new anchor numbers (stale / sign-flipped ax, Tick idle cx, Vulmar feet); everything else in BATTLE_ANIM = v1574; the measured body stays within the audit figure; Vulmar hovers at idle height, Tick starts where his idle stands; controls)"
node tests/test_anchor_1575.js || FAILED=1
note "screen_anchor_1575.js (v1575, needs playwright: Vex ult, Lysara hit, Rivet hit, Seyla green, Vesper ult, Tick / Vulmar idle -> attack filmed in a real fight at 1920x1080 on the v1574 page and this one; before / after shots with the ground point marked)"
node tests/screen_anchor_1575.js || FAILED=1
note "test_spire_attempts_1576.js (v1576 Phil 18 Dec: 3 Swarm Spire attempts a game day - a new run (run/start, Story or Survive) uses one, a retried start none; Save and quit + Continue stays one attempt; Quit run closes the run, pays 0; a 4th start refused (spire_no_attempts_left, also with a made-up resume flag); a run saved at 0 still finishes and pays; 3/3 again at 09:00 ET; new run over a saved one = new attempt; 4 texts in 16 languages, patch note 1.9.125 in 15 + en-XA)"
node tests/test_spire_attempts_1576.js || FAILED=1
note "screen_spire_attempts_1576.js (v1576, needs playwright: the Spire lobby at 3/3, 1/3, 0/3 and 0/3 with a saved run, phone 2340x1080, 857x396 + PC 1280x720 - Attempts today line on screen, fits, covers no button, row keeps its height; Play greyed at 0 (a tap sends nothing), Continue usable; Play at 1/3 starts a run and the server says 0 left)"
node tests/screen_spire_attempts_1576.js || FAILED=1
note "test_daily_features_1577.js (v1577 Phil 18 Dec: daily features batch 1 - Hearth fill / 24 h stop, Wheel slices + one a day, Daily Crown x3, free wish state, reset on clock-change nights, replays, parallel claims)"
node tests/test_daily_features_1577.js || FAILED=1
note "test_daily_world_1578.js (v1578 Phil 18 Dec: daily features batch 2 - Hero Shrine pledges, Guild Fire tiers + Inbox, Wandering Merchant route / view gate / chase / stall, replays, parallel claims, 09:00 reset)"
node tests/test_daily_world_1578.js || FAILED=1
note "screen_daily_features_1577.js (v1577, needs playwright: daily icons and see-through panels, 4 sizes, 16 languages)"
node tests/screen_daily_features_1577.js || FAILED=1
note "screen_daily_world_1578.js (v1578, needs playwright: Guild Fire, Hero Shrine and Wandering Merchant icons, panels, map wagon, scouts and guild card, 5 sizes, 16 languages)"
node tests/screen_daily_world_1578.js || FAILED=1
note "test_panel_stack_rule_1577.js (Phil 14 Dec: a window opened from a panel never lands behind it - the shared top-layer rule, stub elements)"
node tests/test_panel_stack_rule_1577.js || FAILED=1
note "test_wall_auto_pick_1536.js (Phil 14 Dec: attack + mine send panels pre-fill Wall Line 1, else 2, else 3, else the 5 strongest free heroes; picking a hero keeps the mine panel's scroll)"
node tests/test_wall_auto_pick_1536.js || FAILED=1
note "test_world_map_airship_countdown.js (World Map clocks under the ships at the three closest zooms; Phil 14 Dec: the mining clock is the countdown alone, red, first line of its mine's own label)"
node tests/test_world_map_airship_countdown.js || FAILED=1
note "test_world_map_note_1577.js (Phil 14 Dec: World Map actions show the small note at the top, not the big centred text; failures keep the OK pop-up)"
node tests/test_world_map_note_1577.js || FAILED=1
note "screen_wm_1536.js (Phil 14 Dec, needs playwright: World Map - no big banner on actions, wall-line pre-pick, scroll kept, red mining countdown above the mine name, panels open on top; phone and PC sizes)"
node tests/screen_wm_1536.js || FAILED=1
note "test_panel_stack_1537_1.js (panel stack audit, needs playwright: a real server + Chromium, phone landscape + desktop - every panel opened from a button inside another panel is the topmost thing at its own centre; World Map Marches -> Group Attack first)"
node tests/test_panel_stack_1537_1.js || FAILED=1
note "test_panel_stack_1537_2.js (panel stack audit, needs playwright: a real server + Chromium, phone landscape + desktop - every panel opened from a button inside another panel is the topmost thing at its own centre; World Map Marches -> Group Attack first)"
node tests/test_panel_stack_1537_2.js || FAILED=1
note "test_panel_stack_1537_3.js (panel stack audit, needs playwright: a real server + Chromium, phone landscape + desktop - every panel opened from a button inside another panel is the topmost thing at its own centre; World Map Marches -> Group Attack first)"
node tests/test_panel_stack_1537_3.js || FAILED=1
note "test_panel_stack_1537_4.js (panel stack audit, needs playwright: a real server + Chromium, phone landscape + desktop - every panel opened from a button inside another panel is the topmost thing at its own centre; World Map Marches -> Group Attack first)"
node tests/test_panel_stack_1537_4.js || FAILED=1
note "test_panel_stack_1537_5.js (panel stack audit, needs playwright: a real server + Chromium, phone landscape + desktop - every panel opened from a button inside another panel is the topmost thing at its own centre; World Map Marches -> Group Attack first)"
node tests/test_panel_stack_1537_5.js || FAILED=1
note "test_panel_stack_1537_6.js (panel stack audit, needs playwright: a real server + Chromium, phone landscape + desktop - every panel opened from a button inside another panel is the topmost thing at its own centre; World Map Marches -> Group Attack first)"
node tests/test_panel_stack_1537_6.js || FAILED=1
note "balance-dr-ceiling.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/balance-dr-ceiling.test.js || FAILED=1
note "passive-fx.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/passive-fx.test.js || FAILED=1
note "talents-lang.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-lang.test.js || FAILED=1
note "talents-line.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-line.test.js || FAILED=1
note "talents-mech-absalie.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-absalie.test.js || FAILED=1
note "talents-mech-aldren.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-aldren.test.js || FAILED=1
note "talents-mech-ambrel.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-ambrel.test.js || FAILED=1
note "talents-mech-askel.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-askel.test.js || FAILED=1
note "talents-mech-astra.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-astra.test.js || FAILED=1
note "talents-mech-aureth.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-aureth.test.js || FAILED=1
note "talents-mech-bloatus.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-bloatus.test.js || FAILED=1
note "talents-mech-calypsa.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-calypsa.test.js || FAILED=1
note "talents-mech-ceraline.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-ceraline.test.js || FAILED=1
note "talents-mech-dandra.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-dandra.test.js || FAILED=1
note "talents-mech-deepcleft.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-deepcleft.test.js || FAILED=1
note "talents-mech-grimsby.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-grimsby.test.js || FAILED=1
note "talents-mech-grosk.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-grosk.test.js || FAILED=1
note "talents-mech-gruel.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-gruel.test.js || FAILED=1
note "talents-mech-hobb.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-hobb.test.js || FAILED=1
note "talents-mech-hollow.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-hollow.test.js || FAILED=1
note "talents-mech-hurne.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-hurne.test.js || FAILED=1
note "talents-mech-iver.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-iver.test.js || FAILED=1
note "talents-mech-kharos.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-kharos.test.js || FAILED=1
note "talents-mech-konwu.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-konwu.test.js || FAILED=1
note "talents-mech-linnet.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-linnet.test.js || FAILED=1
note "talents-mech-lumi.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-lumi.test.js || FAILED=1
note "talents-mech-lysara.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-lysara.test.js || FAILED=1
note "talents-mech-maren.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-maren.test.js || FAILED=1
note "talents-mech-mellan.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-mellan.test.js || FAILED=1
note "talents-mech-meridian.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-meridian.test.js || FAILED=1
note "talents-mech-mirelle.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-mirelle.test.js || FAILED=1
note "talents-mech-nerisse.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-nerisse.test.js || FAILED=1
note "talents-mech-nox.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-nox.test.js || FAILED=1
note "talents-mech-oakmir.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-oakmir.test.js || FAILED=1
note "talents-mech-rafe.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-rafe.test.js || FAILED=1
note "talents-mech-seyla.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-seyla.test.js || FAILED=1
note "talents-mech-sloe.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-sloe.test.js || FAILED=1
note "talents-mech-sorrel.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-sorrel.test.js || FAILED=1
note "talents-mech-sylthaine.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-sylthaine.test.js || FAILED=1
note "talents-mech-tessit.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-tessit.test.js || FAILED=1
note "talents-mech-vesper.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-vesper.test.js || FAILED=1
note "talents-mech-vex.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-vex.test.js || FAILED=1
note "talents-mech-vireo.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-mech-vireo.test.js || FAILED=1
note "talents-powergates.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-powergates.test.js || FAILED=1
note "talents-rules.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-rules.test.js || FAILED=1
note "talents-waveclock.test.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/talents-waveclock.test.js || FAILED=1
note "test_academy_scrolls_1425.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_academy_scrolls_1425.js || FAILED=1
note "test_academy_speed_target.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_academy_speed_target.js || FAILED=1
note "test_action_cap_1443.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_action_cap_1443.js || FAILED=1
note "test_admiral_dots_1343.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_admiral_dots_1343.js || FAILED=1
note "test_affinity_parity_1372.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_affinity_parity_1372.js || FAILED=1
note "test_arena_daily_claim_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_arena_daily_claim_scope.js || FAILED=1
note "test_arena_desktop_1359.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_arena_desktop_1359.js || FAILED=1
note "test_arena_opps_1341.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_arena_opps_1341.js || FAILED=1
note "test_arena_report_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_arena_report_scope.js || FAILED=1
note "test_arena_retry_1387.cjs (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_arena_retry_1387.cjs || FAILED=1
note "test_arena_start_view_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_arena_start_view_scope.js || FAILED=1
note "test_arena_top_1342.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_arena_top_1342.js || FAILED=1
note "test_arena_ui_rafe_1342.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_arena_ui_rafe_1342.js || FAILED=1
note "test_art_icons_1344.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_art_icons_1344.js || FAILED=1
note "test_auto_ack_tick_1441.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_auto_ack_tick_1441.js || FAILED=1
note "test_battle_start_lag_1437.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_battle_start_lag_1437.js || FAILED=1
note "test_bonus_fixes_1442.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_bonus_fixes_1442.js || FAILED=1
note "test_bound_gear_1356.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_bound_gear_1356.js || FAILED=1
note "test_camp_return_1367.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_camp_return_1367.js || FAILED=1
note "test_campaign_retune_1315.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_campaign_retune_1315.js || FAILED=1
note "test_campaign_rewards_1320.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_campaign_rewards_1320.js || FAILED=1
note "test_campaign_stage_visit.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_campaign_stage_visit.js || FAILED=1
note "test_castle_receipt_banner.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_castle_receipt_banner.js || FAILED=1
note "test_chapter_banner_1331.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_chapter_banner_1331.js || FAILED=1
note "test_cht0017_meal_alarm_1391.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_cht0017_meal_alarm_1391.js || FAILED=1
note "test_city_pay_expiry_receipt_1488.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_city_pay_expiry_receipt_1488.js || FAILED=1
note "test_city_plunder_mail.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_city_plunder_mail.js || FAILED=1
note "test_craft_plan_1367.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_craft_plan_1367.js || FAILED=1
note "test_dandra_ult_1317.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_dandra_ult_1317.js || FAILED=1
note "test_dev_glyphs_tolevel_1312.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_dev_glyphs_tolevel_1312.js || FAILED=1
note "test_device_fit_1339.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_device_fit_1339.js || FAILED=1
note "test_double_gain_1311.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_double_gain_1311.js || FAILED=1
note "test_ed_save_exit_1369.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_ed_save_exit_1369.js || FAILED=1
note "test_ed_save_exit_client_1369.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_ed_save_exit_client_1369.js || FAILED=1
note "test_ember_feedback_ack_1384.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_ember_feedback_ack_1384.js || FAILED=1
note "test_facebook_signin.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_facebook_signin.js || FAILED=1
note "test_fb_switch_1298.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_fb_switch_1298.js || FAILED=1
note "test_forge_ingredient_keyboard.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_forge_ingredient_keyboard.js || FAILED=1
note "test_fritz_aim_1294.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_fritz_aim_1294.js || FAILED=1
note "test_gear_active_all_1366.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_gear_active_all_1366.js || FAILED=1
note "test_gear_auto_1296.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_gear_auto_1296.js || FAILED=1
note "test_gear_convert_1336.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_gear_convert_1336.js || FAILED=1
note "test_gear_snapshot_1441.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_gear_snapshot_1441.js || FAILED=1
note "test_glyph_attack_paths_1369.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_glyph_attack_paths_1369.js || FAILED=1
note "test_glyph_dot_backoff_1364.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_glyph_dot_backoff_1364.js || FAILED=1
note "test_google_signin.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_google_signin.js || FAILED=1
note "test_grosk_ult_1421.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_grosk_ult_1421.js || FAILED=1
note "test_gsplit_freeze_1364.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_gsplit_freeze_1364.js || FAILED=1
note "test_guild_banner_save_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_guild_banner_save_scope.js || FAILED=1
note "test_guild_raid_bar_1445.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_guild_raid_bar_1445.js || FAILED=1
note "test_guild_raid_launch_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_guild_raid_launch_scope.js || FAILED=1
note "test_guild_raid_stale_tier_1446.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_guild_raid_stale_tier_1446.js || FAILED=1
note "test_guild_rallies_ui_1488.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_guild_rallies_ui_1488.js || FAILED=1
note "test_guild_ranks_1372.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_guild_ranks_1372.js || FAILED=1
note "test_guild_shop_week_caps_1391.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_guild_shop_week_caps_1391.js || FAILED=1
note "test_hero_base_parity_1311.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_hero_base_parity_1311.js || FAILED=1
note "test_hero_usage_1427.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_hero_usage_1427.js || FAILED=1
note "test_herodetail_hidden_1421b.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_herodetail_hidden_1421b.js || FAILED=1
note "test_heroes_roster_dropdown_keyboard.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_heroes_roster_dropdown_keyboard.js || FAILED=1
note "test_hub_lock_tip_gesture.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_hub_lock_tip_gesture.js || FAILED=1
note "test_hub_menu_keyboard.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_hub_menu_keyboard.js || FAILED=1
note "test_hunt_full_team_stars.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_hunt_full_team_stars.js || FAILED=1
note "test_hunt_skyfall_ranks_war.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_hunt_skyfall_ranks_war.js || FAILED=1
note "test_konwu_lore_1324.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_konwu_lore_1324.js || FAILED=1
note "test_letterbox_black_20oct.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_letterbox_black_20oct.js || FAILED=1
note "test_mail_tabs_keyboard.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_mail_tabs_keyboard.js || FAILED=1
note "test_market_stock_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_market_stock_scope.js || FAILED=1
note "test_mem_audit_1368.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_mem_audit_1368.js || FAILED=1
note "test_oakmir_deeproots_1067.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_oakmir_deeproots_1067.js || FAILED=1
note "test_ol_release_1367.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_ol_release_1367.js || FAILED=1
note "test_orryx_kit_1303.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_orryx_kit_1303.js || FAILED=1
note "test_play_billing_shell.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_play_billing_shell.js || FAILED=1
note "test_play_recover_1434.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_play_recover_1434.js || FAILED=1
note "test_port_clash_1371.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_port_clash_1371.js || FAILED=1
note "test_power_gear_terms_1316.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_power_gear_terms_1316.js || FAILED=1
note "test_power_terms_1311.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_power_terms_1311.js || FAILED=1
note "test_quest_retry_keyboard.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_quest_retry_keyboard.js || FAILED=1
note "test_replay_aim_1441.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_replay_aim_1441.js || FAILED=1
note "test_replay_words_1441.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_replay_words_1441.js || FAILED=1
note "test_reset_clock_1219.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_reset_clock_1219.js || FAILED=1
note "test_reward_art_1337.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_reward_art_1337.js || FAILED=1
note "test_rhukk_ult_1311.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_rhukk_ult_1311.js || FAILED=1
note "test_save_clamp_flag_1368.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_save_clamp_flag_1368.js || FAILED=1
note "test_settings_account_input_labels.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_settings_account_input_labels.js || FAILED=1
note "test_settings_tabs_keyboard.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_settings_tabs_keyboard.js || FAILED=1
note "test_shop_resource_quotes.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_shop_resource_quotes.js || FAILED=1
note "test_shop_resource_ui.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_shop_resource_ui.js || FAILED=1
note "test_shop_spire_1323.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_shop_spire_1323.js || FAILED=1
note "test_siege_academy_fight_entry.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_siege_academy_fight_entry.js || FAILED=1
note "test_signin_claim_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_signin_claim_scope.js || FAILED=1
note "test_signin_display_1387.cjs (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_signin_display_1387.cjs || FAILED=1
note "test_skill_reach_1391.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_skill_reach_1391.js || FAILED=1
note "test_skyfall_claim_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_skyfall_claim_scope.js || FAILED=1
note "test_skyfall_line_editor_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_skyfall_line_editor_scope.js || FAILED=1
note "test_skyfall_registration_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_skyfall_registration_scope.js || FAILED=1
note "test_spire_2d_1319.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_spire_2d_1319.js || FAILED=1
note "test_spire_morvayne_1324.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_spire_morvayne_1324.js || FAILED=1
note "test_stage_curve_1372.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_stage_curve_1372.js || FAILED=1
note "test_temple_success_1353.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_temple_success_1353.js || FAILED=1
note "test_testpack_1291.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_testpack_1291.js || FAILED=1
note "test_total_users_restart.cjs (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_total_users_restart.cjs || FAILED=1
note "test_town_lock_hold.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_town_lock_hold.js || FAILED=1
note "test_vault_dev_jump.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_vault_dev_jump.js || FAILED=1
note "test_vault_fit_1338.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_vault_fit_1338.js || FAILED=1
note "test_vault_info_1340.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_vault_info_1340.js || FAILED=1
note "test_vault_rewards_1332.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_vault_rewards_1332.js || FAILED=1
note "test_vault_sweep_confirm_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_vault_sweep_confirm_scope.js || FAILED=1
note "test_vault_won_boolean.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_vault_won_boolean.js || FAILED=1
note "test_wall_dur_1323.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_wall_dur_1323.js || FAILED=1
note "test_wall_zero_grace.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_wall_zero_grace.js || FAILED=1
note "test_wallet_gauntlet_bank.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_wallet_gauntlet_bank.js || FAILED=1
note "test_wallet_star_milestone.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_wallet_star_milestone.js || FAILED=1
note "test_well_classes_1228.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_well_classes_1228.js || FAILED=1
note "test_well_foe_cut_1300.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_well_foe_cut_1300.js || FAILED=1
note "test_whats_new_three_1296.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_whats_new_three_1296.js || FAILED=1
note "test_wish_history_1364.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_wish_history_1364.js || FAILED=1
note "test_wish_history_request_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_wish_history_request_scope.js || FAILED=1
note "test_world_academy_wall_arrival.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_academy_wall_arrival.js || FAILED=1
note "test_world_city_pay_1488.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_city_pay_1488.js || FAILED=1
note "test_world_city_pay_client_1488.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_city_pay_client_1488.js || FAILED=1
note "test_world_city_pay_http_1488.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_city_pay_http_1488.js || FAILED=1
note "test_world_map_bookmarks_routes.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_bookmarks_routes.js || FAILED=1
note "test_world_map_bookmarks_ui.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_bookmarks_ui.js || FAILED=1
note "test_world_map_castle_fire.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_castle_fire.js || FAILED=1
note "test_world_map_controls_account.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_controls_account.js || FAILED=1
note "test_world_map_coord_pin_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_coord_pin_scope.js || FAILED=1
note "test_world_map_coord_search.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_coord_search.js || FAILED=1
note "test_world_map_declare_war_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_declare_war_scope.js || FAILED=1
note "test_world_map_drag_release.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_drag_release.js || FAILED=1
note "test_world_map_grid_toggle.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_grid_toggle.js || FAILED=1
note "test_world_map_guild_exit.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_guild_exit.js || FAILED=1
note "test_world_map_horizontal_wheel.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_horizontal_wheel.js || FAILED=1
note "test_world_map_hud_focus.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_hud_focus.js || FAILED=1
note "test_world_map_keyboard_back.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_keyboard_back.js || FAILED=1
note "test_world_map_location_retry.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_location_retry.js || FAILED=1
note "test_world_map_mine_search_dialog.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_mine_search_dialog.js || FAILED=1
note "test_world_map_mine_search_jump.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_mine_search_jump.js || FAILED=1
note "test_world_map_mine_squad_selection.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_mine_squad_selection.js || FAILED=1
note "test_world_map_overview_keyboard.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_overview_keyboard.js || FAILED=1
note "test_world_map_paid_wall_repair.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_paid_wall_repair.js || FAILED=1
note "test_world_map_region_label_zoom.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_region_label_zoom.js || FAILED=1
note "test_world_map_region_transfer_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_region_transfer_scope.js || FAILED=1
note "test_world_map_scout_report_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_scout_report_scope.js || FAILED=1
note "test_world_map_server_live_clock.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_server_live_clock.js || FAILED=1
note "test_world_map_server_march_membership.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_server_march_membership.js || FAILED=1
note "test_world_map_server_stationed.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_server_stationed.js || FAILED=1
note "test_world_map_shield_activation_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_shield_activation_scope.js || FAILED=1
note "test_world_map_shield_buy_cancel.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_shield_buy_cancel.js || FAILED=1
note "test_world_map_shield_countdown.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_shield_countdown.js || FAILED=1
note "test_world_map_siege_loading.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_siege_loading.js || FAILED=1
note "test_world_map_targeted_teleport_scope.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_targeted_teleport_scope.js || FAILED=1
note "test_world_map_teleport_exit.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_teleport_exit.js || FAILED=1
note "test_world_map_teleport_mine_cells.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_teleport_mine_cells.js || FAILED=1
note "test_world_map_view_account.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_map_view_account.js || FAILED=1
note "test_world_rally_1488.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_rally_1488.js || FAILED=1
note "test_world_rally_academy_1488.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_rally_academy_1488.js || FAILED=1
note "test_world_rally_client_1488.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_rally_client_1488.js || FAILED=1
note "test_world_tree_labels_1228.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_world_tree_labels_1228.js || FAILED=1
note "test_xp_potion_qty_1290.js (passed on v1579 but was never in this list; added 19 Dec)"
node tests/test_xp_potion_qty_1290.js || FAILED=1
rm -f probe-db-*.json
echo
if [ $FAILED -eq 0 ]; then echo "ALL SUITES GREEN ✅"; else echo "FAILURES — see $DBDIR"; fi
exit $FAILED
