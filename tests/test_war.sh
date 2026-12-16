#!/bin/bash
# Skyfall tournament lifecycle test (uses dev time-warp)
B=http://localhost:${PORT:-8871}
PASS=0; FAIL=0
ck(){ if [[ "$3" == *"$2"* ]]; then PASS=$((PASS+1)); echo "  ✓ $1"; else FAIL=$((FAIL+1)); echo "  ✗ $1 — wanted '$2' in: ${3:0:200}"; fi }
jv(){ python3 -c "import sys,json;d=json.load(sys.stdin);print(d$1)" 2>/dev/null; }

# users: dev1 (admin, for warp), u1 leader guild Alpha, u2 leader guild Beta
DV=$(curl -s -X POST $B/api/register -H 'content-type: application/json' -d '{"name":"dev1","pass":"password1"}'); TD=$(echo "$DV"|jv "['token']")
[ -z "$TD" ] && { DV=$(curl -s -X POST $B/api/login -H 'content-type: application/json' -d '{"name":"dev1","pass":"password1"}'); TD=$(echo "$DV"|jv "['token']"); }
U1=$(curl -s -X POST $B/api/register -H 'content-type: application/json' -d '{"name":"wu1","pass":"password1"}'); T1=$(echo "$U1"|jv "['token']")
[ -z "$T1" ] && { U1=$(curl -s -X POST $B/api/login -H 'content-type: application/json' -d '{"name":"wu1","pass":"password1"}'); T1=$(echo "$U1"|jv "['token']"); }
U2=$(curl -s -X POST $B/api/register -H 'content-type: application/json' -d '{"name":"wu2","pass":"password1"}'); T2=$(echo "$U2"|jv "['token']")
[ -z "$T2" ] && { U2=$(curl -s -X POST $B/api/login -H 'content-type: application/json' -d '{"name":"wu2","pass":"password1"}'); T2=$(echo "$U2"|jv "['token']"); }
HD="x-token: $TD"; H1="x-token: $T1"; H2="x-token: $T2"
# u1 gets a stronger save so Alpha should win fights
python3 - << 'PY' > wsave.json
import json
save={"playerXP":900000,"heroXP":{k:150000 for k in ["vael","vex","umbris","bloatus","oakmir","fritz"]},"starLevel":{"vael":5,"vex":5},"starPip":{}}
print(json.dumps({"roster":{"__save":json.dumps(save)}}))
PY
curl -s -X POST $B/api/save -H "$H1" -H 'content-type: application/json' -d @wsave.json >/dev/null
# v229 P0: the save above no longer feeds progression (starter ledger) — build wu1's strength the
# legitimate way, through the admin ledger grant (dev1 must be ADMIN_IDS, per the runner contract).
ID1=$(echo "$U1"|jv "['profile']['id']")
WSIX='["vael","vex","umbris","bloatus","oakmir","fritz"]'
curl -s -X POST $B/api/admin/led-grant -H "$HD" -H 'content-type: application/json' -d '{"userId":"'"$ID1"'","unlock":'"$WSIX"',"heroKeys":'"$WSIX"',"heroXp":150000,"px":900000,"stars":5}' >/dev/null
# v1009: Skyfall registers members with heroes; wu2 had no five-hero line ("No eligible members."), so Beta never entered and no bracket formed.
ID2=$(echo "$U2"|jv "['profile']['id']")
curl -s -X POST $B/api/admin/led-grant -H "$HD" -H 'content-type: application/json' -d '{"userId":"'"$ID2"'","unlock":["sylthaine","vireo","gruel","vael","vex"],"heroKeys":["sylthaine","vireo","gruel","vael","vex"],"heroXp":2000,"px":900000}' >/dev/null
curl -s -X POST $B/api/guild/create -H "$H1" -H 'content-type: application/json' -d '{"name":"Alpha"}' >/dev/null
curl -s -X POST $B/api/guild/create -H "$H2" -H 'content-type: application/json' -d '{"name":"Beta"}' >/dev/null

echo "-- guild economy (v241): contributions SPEND ledger gold; raid rewards are CREDITED server-side"
# v1508 (Phil 7 Dec): three random offers (gold / minerals / diamonds), pick one by slot + round. Pick the gold or diamond offer and check that wallet.
PICK=$(curl -s $B/api/guild/mine -H "$H1" | python3 -c "import sys,json;c=json.load(sys.stdin).get('contrib') or [];o=next((x for x in c if x['kind'] in ('gold','gems')),None);o=o or (c[0] if c else None);k='gold' if o and o['kind']=='res' else (o['kind'] if o else 'gold');print('%d %d %s %d'%(o['slot'],o['round'],k,o['cost'] if o['kind']!='res' else 0) if o else '0 0 gold 0')")
read PS PR PK PC <<< "$PICK"
G0=$(curl -s $B/api/ledger -H "$H1" | jv "['$PK']")
CB=$(curl -s -X POST $B/api/guild/contribute -H "$H1" -H 'content-type: application/json' -d '{"slot":'"$PS"',"round":'"$PR"'}')
G1=$(curl -s $B/api/ledger -H "$H1" | jv "['$PK']")
ck "contribution debited $PC ledger $PK ($G0 -> $G1)" "$((G0-PC))" "$G1"
# v825 retired the rolled raid assault (the raid is a real battle; its reward is tested in test_raid_durable.js). v1009: this
# block still expected the retired route to pay, so it failed unseen behind the runner's tail -3.
RA=$(curl -s -X POST $B/api/guild/raid/assault -H "$H1" -H 'content-type: application/json' -d '{}')
ck "the retired rolled raid assault pays nothing" 'real battle now' "$RA"
# drain the wallet and confirm a broke account is refused (no free XP from nothing)
python3 - "$G1" > /dev/null <<'PY'
PY
# v1508: 10 contributions a day - keep taking offer 0 until the server refuses (daily cap or an empty wallet); no free guild XP after that
BROKE=""
for i in $(seq 1 30); do
  O=$(curl -s $B/api/guild/mine -H "$H1" | python3 -c "import sys,json;c=json.load(sys.stdin).get('contrib') or [];print('%d %d'%(c[0]['slot'],c[0]['round']) if c else '0 0')")
  read OS OR <<< "$O"
  R=$(curl -s -X POST $B/api/guild/contribute -H "$H1" -H 'content-type: application/json' -d '{"slot":'"$OS"',"round":'"$OR"'}')
  case "$R" in *'"ok":true'*) ;; *) BROKE="$R"; break;; esac
done
case "$BROKE" in *capped*|*"Contributing costs"*|*"max level"*) ck "broke/capped contribution refused (no free guild XP)" ok ok;; *) ck "broke/capped contribution refused (no free guild XP)" refused "$BROKE";; esac

# v1009: the war runs on a 14-day cycle (registration Sat 02:00 ET, every other week). The old 'next Saturday 01:00' landed in a
# finished week, so 25 checks below failed unseen. Warp to one minute after the server's own next registration opening.
# v1302: anchored on the REAL registration opening (negative while it is already open - the warp takes negatives). The old max(..,now)
# re-anchored on 'now' inside a live Saturday window, so 'Tue 19:31' missed the 18:00-20:00 match (the 7 Nov 06:55 ET suite).
OFF=$(curl -s $B/api/guild-war/status -H "$H1" | python3 -c "import sys,json,time;t=json.load(sys.stdin)['tournament'];o=t['registrationOpensAt'] if time.time()*1000<t['registrationLocksAt'] else t['nextRegistrationOpensAt'];print(int(o+60000-time.time()*1000))")
W=$(curl -s -X POST $B/api/guild-war/debug-warp -H "$HD" -H 'content-type: application/json' -d "{\"offsetMs\":$OFF}")
ck "warp to Saturday: registration" '"state":"registration"' "$W"

REG_NONMEM=$(curl -s -X POST $B/api/guild-war/register -H "$HD" -H 'content-type: application/json' -d '{}')
ck "non-guild register rejected" 'not in a guild' "$REG_NONMEM"
R1=$(curl -s -X POST $B/api/guild-war/register -H "$H1" -H 'content-type: application/json' -d '{}')
ck "Alpha registers, server-computed power" '"powerPool"' "$R1"
R2=$(curl -s -X POST $B/api/guild-war/register -H "$H2" -H 'content-type: application/json' -d '{}')
ck "Beta registers" '"powerPool"' "$R2"
RDUP=$(curl -s -X POST $B/api/guild-war/register -H "$H1" -H 'content-type: application/json' -d '{}')
ck "double register rejected" 'Already registered' "$RDUP"

# warp to Monday 01:00 ET (+2 days): lock → bracket, Alpha (higher power) = seed 1
OFF2=$((OFF+2*86400000))
W2=$(curl -s -X POST $B/api/guild-war/debug-warp -H "$HD" -H 'content-type: application/json' -d "{\"offsetMs\":$OFF2}")
ck "Monday: bracket state" '"state":"bracket"' "$W2"
S1=$(curl -s $B/api/guild-war/status -H "$H1")
ck "match created in planning" '"state":"planning"' "$S1"
ck "Alpha is seed 1" '"seed":1' "$S1"
ck "opponent HIDDEN before Tuesday reveal" '"preReveal":true' "$S1"
ASEARLY=$(curl -s -X POST $B/api/guild-war/assign -H "$H1" -H 'content-type: application/json' -d "{\"memberId\":\"$(echo "$U1"|jv "['profile']['id']")\",\"lane\":0}")
ck "assign before reveal rejected" 'Placement for this round opens' "$ASEARLY"

# warp to Tuesday 01:00 ET: opponent revealed, planning open, officer roster present
OFF2B=$((OFF+3*86400000+3600000))
curl -s -X POST $B/api/guild-war/debug-warp -H "$HD" -H 'content-type: application/json' -d "{\"offsetMs\":$OFF2B}" >/dev/null
S1B=$(curl -s $B/api/guild-war/status -H "$H1")
ck "opponent revealed Tuesday" '"preReveal":false' "$S1B"
ck "officer placement roster present" '"roster"' "$S1B"

# planning: leader assigns own line to lane 0; non-leader forbidden; assault before live rejected
AS=$(curl -s -X POST $B/api/guild-war/assign -H "$H1" -H 'content-type: application/json' -d "{\"memberId\":\"$(echo "$U1"|jv "['profile']['id']")\",\"lane\":0}")
ck "leader assigns to Iron Gate" '"ok":true' "$AS"
# v1009: since v778 a line not placed before the lock is MISSED (no auto-placement) - Beta places its own line, as a player does
BP=$(curl -s -X POST $B/api/guild-war/place -H "$H2" -H 'content-type: application/json' -d '{"lane":0}')
ck "Beta places its line at Iron Gate" '"ok":true' "$BP"
EARLY=$(curl -s -X POST $B/api/guild-war/assault -H "$H1" -H 'content-type: application/json' -d '{"fromLane":0}')
ck "assault during planning rejected" 'No live match' "$EARLY"

# warp to Tuesday 18:30 ET → locked+live
OFF3=$((OFF+3*86400000+3600000*17+1800000))   # Tue 19:31 ET (live 18:00-20:00)
W3=$(curl -s -X POST $B/api/guild-war/debug-warp -H "$HD" -H 'content-type: application/json' -d "{\"offsetMs\":$OFF3}")
M=$(curl -s $B/api/guild-war/match -H "$H1")
ck "match is live after 6PM lock" '"state":"live"' "$M"
ck "lock timestamp recorded (fresh 6PM snapshot ran)" '"lockedAt":17' "$M"
ck "Beta's placed line holds Iron Gate after the lock" 'wu2' "$M"
ASLOCK=$(curl -s -X POST $B/api/guild-war/assign -H "$H1" -H 'content-type: application/json' -d "{\"memberId\":\"$(echo "$U1"|jv "['profile']['id']")\",\"lane\":2}")
ck "placement rejected AFTER lock" 'lines locked' "$ASLOCK"

# Alpha assaults lane 0 (Beta's only defender) — strong save should win
A1=$(curl -s -X POST $B/api/guild-war/assault -H "$H1" -H 'content-type: application/json' -d '{"fromLane":0,"requestId":"wa-1"}')
ck "assault resolves server-side" '"won":' "$A1"
# v1009 (re-audit Guild #3): the same requestId answers its receipt - a lost reply and a retap no longer march twice
A1R=$(curl -s -X POST $B/api/guild-war/assault -H "$H1" -H 'content-type: application/json' -d '{"fromLane":0,"requestId":"wa-1"}')
ck "a repeated assault requestId answers its receipt" '"replayed":true' "$A1R"
WON=$(echo "$A1"|jv "['won']")
if [ "$WON" = "True" ]; then
  ck "lane 0 citadel fell (last defender beaten)" '"citadelFell":true' "$A1"
  # bridge rule: a line may only assault across its OWN lane — wu1 is deployed in lane 0 only
  A2=$(curl -s -X POST $B/api/guild-war/assault -H "$H1" -H 'content-type: application/json' -d '{"fromLane":1}')
  ck "cross-lane assault rejected (bridge rule)" 'not deployed' "$A2"
  A3=$(curl -s -X POST $B/api/guild-war/assault -H "$H1" -H 'content-type: application/json' -d '{"fromLane":0}')
  ck "assault on destroyed citadel rejected" 'already destroyed' "$A3"
else
  echo "  (Alpha lost the fight — checking order accounting instead)"
  ck "order spent on loss" '"ok":true' "$A1"
fi

# order cap: wu1 already spent 3? spent 3 if captured twice + fight → assaultsLeft 0 check via match view
MV=$(curl -s $B/api/guild-war/match -H "$H1")
ck "match view has event log" 'ASSAULT' "$MV"

# tournament completes (single round of 2 → champion) after round end
OFF4=$((OFF+3*86400000+3600000*20))   # Tue 22:01 ET
W4=$(curl -s -X POST $B/api/guild-war/debug-warp -H "$HD" -H 'content-type: application/json' -d "{\"offsetMs\":$OFF4}")
ck "tournament finished with champion" '"state":"finished"' "$W4"
ST=$(curl -s $B/api/guild-war/status -H "$H1")
CH=$(echo "$ST"|jv "['tournament']['championGuildId']")
[ -n "$CH" ] && [ "$CH" != "None" ] && { PASS=$((PASS+1)); echo "  ✓ champion recorded"; } || { FAIL=$((FAIL+1)); echo "  ✗ no champion"; }

# rewards: v1546 (Phil 16 Dec 2026: "Good, remove the guild exp and arena coins") - a bracket that ends now escrows NO weekly arena coins
# (was 2000 / 1000 / 300 by tier). Coins escrowed BEFORE v1546 still pay once with requestId receipts; that path needs a seeded
# pendingWarRewards and is checked in tests/test_event_rewards_1216.js (+2000 once, the same requestId answers its receipt).
AC1=$(curl -s $B/api/ledger -H "$H1" | jv "['arenaCoins']"); AC2=$(curl -s $B/api/ledger -H "$H2" | jv "['arenaCoins']")
ck "the finished bracket shows no weekly coins waiting (winner)" '"pendingWarReward":0' "$(curl -s $B/api/guild-war/status -H "$H1")"
ck "the finished bracket shows no weekly coins waiting (other guild)" '"pendingWarReward":0' "$(curl -s $B/api/guild-war/status -H "$H2")"
C1=$(curl -s -X POST $B/api/guild-war/claim-reward -H "$H1" -H 'content-type: application/json' -d '{"requestId":"wc-1"}')
[[ "$C1" != *'"ok":true'* && "$C1" == *'"error"'* ]] && { PASS=$((PASS+1)); echo "  ✓ winner has no weekly coins to claim (${C1:0:90})"; } || { FAIL=$((FAIL+1)); echo "  ✗ winner has no weekly coins to claim — got ${C1:0:200}"; }
C1R=$(curl -s -X POST $B/api/guild-war/claim-reward -H "$H1" -H 'content-type: application/json' -d '{"requestId":"wc-1"}')
[ "$C1R" = "$C1" ] && [[ "$C1R" != *'"ok":true'* ]] && { PASS=$((PASS+1)); echo "  ✓ a repeated claim requestId pays nothing either"; } || { FAIL=$((FAIL+1)); echo "  ✗ a repeated claim requestId pays nothing either — got ${C1R:0:200}"; }
C2=$(curl -s -X POST $B/api/guild-war/claim-reward -H "$H2" -H 'content-type: application/json' -d '{"requestId":"wc-2"}')
[[ "$C2" != *'"ok":true'* && "$C2" == *'"error"'* ]] && { PASS=$((PASS+1)); echo "  ✓ other guild has no weekly coins to claim"; } || { FAIL=$((FAIL+1)); echo "  ✗ other guild has no weekly coins to claim — got ${C2:0:200}"; }
AC1B=$(curl -s $B/api/ledger -H "$H1" | jv "['arenaCoins']"); AC2B=$(curl -s $B/api/ledger -H "$H2" | jv "['arenaCoins']")
[ -n "$AC1" ] && [ "$AC1B" = "$AC1" ] && [ "$AC2B" = "$AC2" ] && { PASS=$((PASS+1)); echo "  ✓ no arena coins paid for the bracket ($AC1 / $AC2 unchanged)"; } || { FAIL=$((FAIL+1)); echo "  ✗ no arena coins paid for the bracket — $AC1->$AC1B, $AC2->$AC2B"; }

# reset warp
curl -s -X POST $B/api/guild-war/debug-warp -H "$HD" -H 'content-type: application/json' -d '{"offsetMs":0}' >/dev/null
echo ""; echo "PASS: $PASS  FAIL: $FAIL"
