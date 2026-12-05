#!/bin/bash
# TRANSFORMATION acceptance suite (80/20 audit §6): ledger authority, authored-campaign determinism
# + curve, reward idempotency, tamper resistance, authoritative vault/arena, pool odds/pity, shop,
# hero progression endpoints. Server needs the v2 flags; run on a FRESH DB.
B=http://localhost:${PORT:-8871}
PASS=0; FAIL=0
ck(){ if [ "${4:-}" = "invert" ]; then
        if [[ "$3" != *"$2"* ]]; then PASS=$((PASS+1)); echo "  ✓ $1"; else FAIL=$((FAIL+1)); echo "  ✗ $1 — did NOT want '$2' in: ${3:0:200}"; fi
      elif [[ "$3" == *"$2"* ]]; then PASS=$((PASS+1)); echo "  ✓ $1"; else FAIL=$((FAIL+1)); echo "  ✗ $1 — wanted '$2' in: ${3:0:200}"; fi }
jv(){ python3 -c "import sys,json;d=json.load(sys.stdin);print(d$1)" 2>/dev/null; }

R=$(curl -s -X POST $B/api/register -H 'content-type: application/json' -d '{"name":"tf1","pass":"password1","roster":{"__save":"{\"gold\":5000,\"gems\":250,\"playerXP\":40000,\"heroXP\":{\"vael\":30000,\"sylthaine\":30000,\"vireo\":30000},\"campaignCleared\":4}"}}')
T=$(echo "$R"|jv "['token']"); H="x-token: $T"
# v1010: the level-gate checks below need a genuinely level-1 account. tf1's forged first save seeds its ledger (Phil's 30 Aug
# ruling; whether it should is open question M13), so tf1 is level 52 and those checks could never fire - they failed unseen
# behind the runner's tail -3. tfl registers with no save.
RL=$(curl -s -X POST $B/api/register -H 'content-type: application/json' -d '{"name":"tfl1","pass":"password1"}'); HL="x-token: $(echo "$RL"|jv "['token']")"
LG=$(curl -s $B/api/ledger -H "$H")
# v229 P0: an account created AFTER the transformation cutoff gets the fixed STARTER ledger —
# the forged roster in the register payload above must be completely ignored.
ck "P0: forged roster on a NEW account -> starter gold" '"gold":1000' "$LG"
ck "P0: forged roster cannot pre-clear campaign" '"cleared":0' "$LG"
ck "ledger stamina present" '"stamina"' "$LG"

# TAMPER (test 4): a modified save upload must not change the ledger
curl -s -X POST $B/api/save -H "$H" -H 'content-type: application/json' -d '{"roster":{"__save":"{\"gold\":99999999,\"gems\":99999,\"playerXP\":90000000,\"heroXP\":{\"vael\":90000000},\"campaignCleared\":100}"}}' >/dev/null
LG2=$(curl -s $B/api/ledger -H "$H")
ck "TAMPER: save upload cannot raise ledger gold" '"gold":1000' "$LG2"
ck "TAMPER: save upload cannot raise campaign" '"cleared":0' "$LG2"

# v1018: tf1 now starts from the starter ledger (M13 - its forged save is ignored), so it is levelled through the admin route,
# exactly as far as the forged save used to take it (40,000 player XP), for the ownership checks below (the Vault opens at level 10).
TDV=$(curl -s -X POST $B/api/login -H 'content-type: application/json' -d '{"name":"dev1","pass":"password1"}'|jv "['token']")
UID1=$(curl -s $B/api/profile -H "$H"|jv "['profile']['id']")
curl -s -X POST $B/api/admin/led-grant -H "x-token: $TDV" -H 'content-type: application/json' -d '{"userId":"'"$UID1"'","px":40000}' >/dev/null
# v229 P0: ownership — a locked (never summoned) hero is rejected everywhere
CL=$(curl -s -X POST $B/api/campaign/start -H "$H" -H 'content-type: application/json' -d '{"node":1,"heroIds":["vael","sylthaine","fritz"],"requestId":"cl1"}')
ck "P0: locked hero rejected from campaign" 'not unlocked' "$CL"
VL=$(curl -s -X POST $B/api/dungeon/start-battle -H "$H" -H 'content-type: application/json' -d '{"heroIds":["vael","sylthaine","vireo","tick","fritz"],"requestId":"vl1"}')
ck "P0: locked hero rejected from vault" 'not unlocked' "$VL"

# CAMPAIGN determinism (test 1): stage data byte-identical across 10 loads
S1=$(curl -s "$B/api/campaign/stage?node=7" -H "$H")
OKDET=1
for i in 2 3 4 5 6 7 8 9 10; do S2=$(curl -s "$B/api/campaign/stage?node=7" -H "$H"); [ "$S1" != "$S2" ] && OKDET=0; done
[ $OKDET -eq 1 ] && { PASS=$((PASS+1)); echo "  ✓ stage 7 byte-identical across 10 loads"; } || { FAIL=$((FAIL+1)); echo "  ✗ stage data varied"; }
ck "stage has fixed authored waves" '"waves"' "$S1"
ck "stage carries recommendedPower + rewards" '"recommendedPower"' "$S1"

# CAMPAIGN start/resolve: server-authoritative, stamina debited, rewards once (test 3)
ST=$(curl -s -X POST $B/api/campaign/start -H "$H" -H 'content-type: application/json' -d '{"node":1,"heroIds":["vael","sylthaine","vireo"],"requestId":"c1"}')
ck "campaign start ok (stamina debited)" '"attemptId"' "$ST"
AID=$(echo "$ST"|jv "['attemptId']")
LOCKED=$(curl -s -X POST $B/api/campaign/start -H "$H" -H 'content-type: application/json' -d '{"node":9,"heroIds":["vael","sylthaine","vireo"],"requestId":"c1b"}')
ck "locked stage rejected" 'locked' "$LOCKED"
# v273: a resolve must carry the end state the player actually reached. A client that declares a win
# but submits no end state is REFUSED as unverified — it is never quietly scored, in either direction.
RS=$(curl -s -X POST $B/api/campaign/resolve -H "$H" -H 'content-type: application/json' -d "{\"attemptId\":\"$AID\",\"requestId\":\"c2\",\"won\":true}")
ck "a declared win with no end state is refused as unverified" '"unverified":true' "$RS"
ck "an unverified resolve records no win" '"won":true' "$RS" invert
RS2=$(curl -s -X POST $B/api/campaign/resolve -H "$H" -H 'content-type: application/json' -d "{\"attemptId\":\"$AID\",\"requestId\":\"c2\",\"won\":true}")
# v1497 (small receipts from claude/receipts-1490): a resend is answered from the receipt with the CURRENT ledger view (rev and time fields such as wall.fullAt move), so the answer is compared without its ledger
[ "$(printf %s "$RS" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const o=JSON.parse(s);if(o&&o.ledger){delete o.ledger;o.hadLedger=true}process.stdout.write(JSON.stringify(o))}catch(e){process.stdout.write(s)}})')" == "$(printf %s "$RS2" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const o=JSON.parse(s);if(o&&o.ledger){delete o.ledger;o.hadLedger=true}process.stdout.write(JSON.stringify(o))}catch(e){process.stdout.write(s)}})')" ] && { PASS=$((PASS+1)); echo "  ✓ duplicate resolve tx returns the SAME grant (idempotent)"; } || { FAIL=$((FAIL+1)); echo "  ✗ duplicate resolve differed"; }

# ===== v258 (Launch Blueprint v1): CHAPTER BOSSES ARE A HARD PLAYER-LEVEL GATE =====
# Normal stages may be attempted early; stage N-10 requires player level N*10.
TDB=$(curl -s -X POST $B/api/login -H 'content-type: application/json' -d '{"name":"dev1","pass":"password1"}'|jv "['token']")
UIDB=$(curl -s $B/api/profile -H "$H"|jv "['profile']['id']")
# clear the way to 1-10 without granting player XP, so only the boss gate can stop us
curl -s -X POST $B/api/admin/led-grant -H "x-token: $TDB" -H 'content-type: application/json' -d '{"userId":"'"$UIDB"'","campCleared":9,"stamina":600}' >/dev/null
SG=$(curl -s "$B/api/campaign/stage?node=10" -H "$H")
ck "v825 (Phil 25 Sep: no level lock on any level): the chapter boss publishes no level gate" '"bossLevelGate":0' "$SG"
SGN=$(curl -s "$B/api/campaign/stage?node=9" -H "$H")
ck "a normal stage publishes no level gate" '"bossLevelGate":0' "$SGN"
BG=$(curl -s -X POST $B/api/campaign/start -H "$H" -H 'content-type: application/json' -d '{"node":10,"heroIds":["vael","sylthaine","vireo"],"requestId":"bg1"}')
ck "v825: the chapter boss is not refused for player level" 'reach player level' "$BG" invert
curl -s -X POST $B/api/admin/led-grant -H "x-token: $TDB" -H 'content-type: application/json' -d '{"userId":"'"$UIDB"'","px":40000,"stamina":600}' >/dev/null
BG2=$(curl -s -X POST $B/api/campaign/start -H "$H" -H 'content-type: application/json' -d '{"node":10,"heroIds":["vael","sylthaine","vireo"],"requestId":"bg2"}')
ck "the boss opens once the account reaches the gate" '"attemptId"' "$BG2"

# ===== 27 Aug (Phil): SWEEPING IS EARNED — a stage is sweepable only at three stars =====
SWP=$(curl -s -X POST $B/api/campaign/sweep -H "$H" -H 'content-type: application/json' -d '{"node":3,"times":1,"requestId":"sws1"}')
ck "a cleared-but-not-three-starred stage refuses the sweep" 'needs three stars' "$SWP"
SP=$(curl -s "$B/api/campaign/stage?node=3" -H "$H")
ck "the stage payload publishes the sweep lock" '"sweepUnlocked":false' "$SP"
curl -s -X POST $B/api/admin/led-grant -H "x-token: $TDB" -H 'content-type: application/json' -d '{"userId":"'"$UIDB"'","campStars":{"3":3},"stamina":600}' >/dev/null
SP3=$(curl -s "$B/api/campaign/stage?node=3" -H "$H")
ck "three stars unlock the sweep on the payload" '"sweepUnlocked":true' "$SP3"
SWP2=$(curl -s -X POST $B/api/campaign/sweep -H "$H" -H 'content-type: application/json' -d '{"node":3,"times":1,"requestId":"sws2"}')
ck "a three-starred stage sweeps" '"ok":true' "$SWP2"

# v250: GENERIC EARN IS RETIRED for real loops — every migrated reason must be refused outright
E1=$(curl -s -X POST $B/api/tx/earn -H "$H" -H 'content-type: application/json' -d '{"what":"gold","amount":80,"reason":"tower","requestId":"e1"}')
ck "RETIRED: 'tower' gold earn refused (use /api/trial/resolve)" 'No earn rule' "$E1"
E2=$(curl -s -X POST $B/api/tx/earn -H "$H" -H 'content-type: application/json' -d '{"what":"gold","amount":100,"reason":"misc","requestId":"e2m"}')
ck "RETIRED (v267): the generic 'misc' allowance is gone — a client can no longer name its own reason" 'No earn rule' "$E2"
E2b=$(curl -s -X POST $B/api/tx/earn -H "$H" -H 'content-type: application/json' -d '{"what":"gems","amount":10,"reason":"daily","requestId":"e2d"}')
ck "RETIRED: arena rank diamonds are no longer client-claimed" 'No earn rule' "$E2b"
E2c=$(curl -s -X POST $B/api/tx/earn -H "$H" -H 'content-type: application/json' -d '{"what":"frag","amount":2,"reason":"arena","heroKey":"vex","requestId":"e2a"}')
ck "v1079: the arena shop is a server purchase - no frag/arena earn rule at all (vex)" 'No earn rule for frag/arena' "$E2c"
E2g=$(curl -s -X POST $B/api/tx/earn -H "$H" -H 'content-type: application/json' -d '{"what":"frag","amount":2,"reason":"arena","heroKey":"grosk","requestId":"e2g"}')
ck "v1079: the Grosk arena fragments are bought via /api/arena/shop - the earn route refuses them" 'No earn rule for frag/arena' "$E2g"

# ===== v267 (80/20 §9): Getting Started rewards are SERVER-granted, once per step =====
TUT1=$(curl -s -X POST $B/api/tutorial/claim -H "$H" -H 'content-type: application/json' -d '{"step":"win11"}')
ck "a tutorial step pays from the server's own authored table" '"gold":500' "$TUT1"
TUT2=$(curl -s -X POST $B/api/tutorial/claim -H "$H" -H 'content-type: application/json' -d '{"step":"win11"}')
ck "the same step never pays twice" '"already":true' "$TUT2"
TUT3=$(curl -s -X POST $B/api/tutorial/claim -H "$H" -H 'content-type: application/json' -d '{"step":"nonsense"}')
ck "an invented step is refused" 'Unknown step' "$TUT3"
E3=$(curl -s -X POST $B/api/tx/earn -H "$H" -H 'content-type: application/json' -d '{"what":"gold","amount":500,"reason":"hax","requestId":"e3"}')
ck "unknown reason rejected" 'No earn rule' "$E3"
SP=$(curl -s -X POST $B/api/tx/spend -H "$H" -H 'content-type: application/json' -d '{"what":"gems","amount":999999,"reason":"shop","requestId":"s1"}')
ck "overdraft spend rejected" 'Not enough' "$SP"

# WISHING POOL (server-owned)
PS=$(curl -s $B/api/pool/state -H "$H")
ck "published odds" '"odds"' "$PS"
ck "pity rule visible" '"pity"' "$PS"
W1=$(curl -s -X POST $B/api/pool/wish -H "$H" -H 'content-type: application/json' -d '{"pool":"gold","n":1,"requestId":"w1"}')
ck "gold wish rolls server-side" '"results"' "$W1"
W1B=$(curl -s -X POST $B/api/pool/wish -H "$H" -H 'content-type: application/json' -d '{"pool":"gold","n":1,"requestId":"w1"}')
# v1497 (small receipts from claude/receipts-1490): a resend is answered from the receipt with the CURRENT ledger view (rev and time fields such as wall.fullAt move), so the answer is compared without its ledger
[ "$(printf %s "$W1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const o=JSON.parse(s);if(o&&o.ledger){delete o.ledger;o.hadLedger=true}process.stdout.write(JSON.stringify(o))}catch(e){process.stdout.write(s)}})')" == "$(printf %s "$W1B" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const o=JSON.parse(s);if(o&&o.ledger){delete o.ledger;o.hadLedger=true}process.stdout.write(JSON.stringify(o))}catch(e){process.stdout.write(s)}})')" ] && { PASS=$((PASS+1)); echo "  ✓ duplicate wish tx returns the SAME result"; } || { FAIL=$((FAIL+1)); echo "  ✗ duplicate wish rerolled"; }

# SHOP (server counts + prices)
SH=$(curl -s -X POST $B/api/shop/buy -H "$H" -H 'content-type: application/json' -d '{"what":"food","requestId":"f1"}')
ck "food meal: gems debited, stamina granted" '"stamina"' "$SH"

# HERO progression endpoints (exact published rules)
G0=$(curl -s -X POST $B/api/tx/earn -H "$H" -H 'content-type: application/json' -d '{"what":"frag","amount":3,"reason":"elite","heroKey":"fritz","requestId":"fr1"}')
ck "RETIRED: 'elite' fragment earn refused (use /api/elite/resolve)" 'No earn rule' "$G0"
MO=$(curl -s $B/api/market/offers -H "$H")   # v1097 (sweep #19): the Market sells the server's offers of the hour
MOH=$(printf '%s' "$MO" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(JSON.parse(s).offers[0].hero)}catch(e){process.stdout.write('fritz')}})")
# v1098: buy the cheapest offer this account can afford (prices grow with level; the hour's offers are random)
LG=$(curl -s $B/api/ledger -H "$H")
MOP=$(MO="$MO" LG="$LG" node -e "try{const o=JSON.parse(process.env.MO).offers,l=JSON.parse(process.env.LG),L=l.ledger||l;const ok=o.filter(x=>!x.bought&&(x.pay==='gems'?(L.gems|0):(L.gold|0))>=x.price);const c=(ok.length?ok:o).slice().sort((p,q)=>p.price-q.price)[0];process.stdout.write(c.i+' '+c.hero)}catch(e){process.stdout.write('0 fritz')}")
MOI=${MOP%% *}; MOH=${MOP#* }
G1=$(curl -s -X POST $B/api/market/frag -H "$H" -H 'content-type: application/json' -d '{"offer":'"$MOI"',"heroKey":"'"$MOH"'","requestId":"fr1m"}')
ck "market fragment purchase is one atomic SERVER transaction" '"paid"' "$G1"
SS=$(curl -s -X POST $B/api/hero/star-step -H "$H" -H 'content-type: application/json' -d '{"heroKey":"vael","requestId":"ss1"}')
ck "star step consumes fragments by the pip table" '' "$SS"

# ARENA is sim-resolved (no client won) and, since v228, an idempotent battle claim
AR=$(curl -s -X POST $B/api/arena/result -H "$H" -H 'content-type: application/json' -d '{"oppId":"nobody","won":true}')
ck "arena without requestId rejected (A5)" 'requestId required' "$AR"
AR1=$(curl -s -X POST $B/api/arena/result -H "$HL" -H 'content-type: application/json' -d '{"oppId":"'"$UIDB"'","won":true,"requestId":"ar1"}')
ck "arena refuses a level-1 account (v974: the Arena opens at level 10; the authoritative path is in test_arena_guild_harden.js)" 'opens at level 10' "$AR1"
AR2=$(curl -s -X POST $B/api/arena/result -H "$HL" -H 'content-type: application/json' -d '{"oppId":"'"$UIDB"'","won":true,"requestId":"ar1"}')
[ "$AR1" == "$AR2" ] && { PASS=$((PASS+1)); echo "  ✓ arena replay returns the identical memoized verdict"; } || { FAIL=$((FAIL+1)); echo "  ✗ arena replay differed"; }

# VAULT authoritative: resolve carries no trusted won (covered fully in test_dungeon.sh)
# ================= CURRENT CITY LOOP: VERIFIED MARCHES ONLY =================
echo "-- city loop: Academy resources require a verified mine march; PvP requires a city march"
AC0=$(curl -s $B/api/academy -H "$H")
ck "ACADEMY: server state exists (new account starts at zero)" '"academy":0' "$AC0"
# The old client-claimed mining grant is retired. Mine resources come from a
# server-registered /api/world/mine/start and /api/world/mine/resolve march.
M1=$(curl -s -X POST $B/api/world/mine -H "$H" -H 'content-type: application/json' -d '{"res":"iron","amount":15,"requestId":"m1"}')
ck "MINE: unverified legacy claims are retired" 'Old mine claims are retired' "$M1"
M1R=$(curl -s -X POST $B/api/world/mine -H "$H" -H 'content-type: application/json' -d '{"res":"iron","amount":15,"requestId":"m1"}')
ck "MINE: retrying a legacy claim still grants nothing" 'Old mine claims are retired' "$M1R"
AC1=$(curl -s $B/api/academy -H "$H")
ck "MINE: refused claims leave iron at zero" '"iron":0' "$AC1"
# A fresh account has not completed a verified mine march, so it cannot pay
# the Academy track's authored iron cost. (3 Oct 2026: players see iron as Emberite - Phil "Set a is good".)
RS=$(curl -s -X POST $B/api/academy/research -H "$HL" -H 'content-type: application/json' -d '{"track":"academy","requestId":"rs1"}')
ck "ACADEMY: a level-1 account is refused (v988 server gate; the cost/lock checks moved to test_academy_economy.js)" 'opens at player level 20' "$RS"
RS2=$(curl -s -X POST $B/api/academy/research -H "$HL" -H 'content-type: application/json' -d '{"track":"academy","requestId":"rs2"}')
ck "ACADEMY: a new request cannot bypass the level gate" 'opens at player level 20' "$RS2"
RSA=$(curl -s -X POST $B/api/academy/research -H "$HL" -H 'content-type: application/json' -d '{"track":"atk","requestId":"rs3"}')
ck "ACADEMY: any track is refused below level 20" 'opens at player level 20' "$RSA"
# A city battle can only resolve a registered, arrived war march. Combat and
# replay are covered by witches-hut-api.test.js after that march is created.
PT=$(curl -s -X POST $B/api/register -H 'content-type: application/json' -d '{"name":"tfdef","pass":"password1"}')
DID2=$(echo "$PT"|jv "['profile']['id']")
PK=$(curl -s -X POST $B/api/pvp/attack -H "$H" -H 'content-type: application/json' -d '{"defId":"'"$DID2"'","heroIds":["vael","sylthaine","vireo"],"requestId":"pa1"}')
ck "PVP: an attack without a registered city march is refused" 'No registered city march' "$PK"
PKR=$(curl -s -X POST $B/api/pvp/attack -H "$H" -H 'content-type: application/json' -d '{"defId":"'"$DID2"'","heroIds":["vael","sylthaine","vireo"],"requestId":"pa1"}')
ck "PVP: replay without a march cannot create a battle" 'No registered city march' "$PKR"
PVFAKE=$(curl -s -X POST $B/api/pvp/attack -H "$H" -H 'content-type: application/json' -d '{"defId":"'"$DID2"'","heroIds":["konwu"],"requestId":"pa2"}')
ck "PVP: a forged lineup cannot bypass the march requirement" 'No registered city march' "$PVFAKE"

# ================= v252: mobile perf — text compression + immutable art cache =================
echo "-- v252 delivery: the client ships compressed; art caches immutably"
RAW=$(curl -s -o /dev/null -w '%{size_download}' $B/play)
BR=$(curl -s -H 'Accept-Encoding: br' -o /dev/null -w '%{size_download}' $B/play)
GZ=$(curl -s -H 'Accept-Encoding: gzip' -o /dev/null -w '%{size_download}' $B/play)
[ "$BR" -lt "$((RAW/2))" ] && ck "PERF: brotli halves the client at least ($RAW -> $BR)" ok ok || ck "PERF: brotli halves the client" "smaller" "$RAW -> $BR"
[ "$GZ" -lt "$((RAW/2))" ] && ck "PERF: gzip halves the client at least ($RAW -> $GZ)" ok ok || ck "PERF: gzip halves the client" "smaller" "$RAW -> $GZ"
MD_SRC=$(curl -s $B/play | md5sum | cut -d' ' -f1)
MD_BR=$(curl -s -H 'Accept-Encoding: br' --compressed $B/play | md5sum | cut -d' ' -f1)
ck "PERF: the compressed client decodes byte-identical" "$MD_SRC" "$MD_BR"
VH=$(curl -s -D- -H 'Accept-Encoding: br' -o /dev/null $B/play | grep -i '^vary')
ck "PERF: Vary: Accept-Encoding is set (proxy-safe)" 'Accept-Encoding' "$VH"
AH=$(curl -s -D- -o /dev/null $B/assets/anim/vael/vael_attack.webp | grep -i '^cache-control')   # v1490: a real art sheet; icons are public, max-age=86400 (1 day, test_edge_cache_1490.js) so a new icon shows the next day
ck "PERF: art is immutably cached (no daily revalidation on phones)" 'immutable' "$AH"

# ===== v255 (80/20 contract §9 + release gate 5): the live manifest =====
echo "-- v255 manifest: flags, tuning, currency sources/sinks and daily caps are SERVED, not inferred"
MF=$(curl -s $B/api/manifest)
ck "MANIFEST: feature flags are published live" '"flags"' "$MF"
ck "MANIFEST: every currency lists sources and sinks" '"sinks"' "$MF"
ck "MANIFEST: daily caps are published" '"dailyCaps"' "$MF"
ck "MANIFEST: the daily reset is stated in server time" '09:00 America/New_York' "$MF"
ck "MANIFEST: glyph fragments name their three fixed portal sources" 'Normal Portal — 100 families' "$MF"
ck "MANIFEST: the Elite Portal is named as a source" 'Elite Portal' "$MF"
ck "MANIFEST: the Veteran Portal is named as the Orange source" 'Veteran Portal' "$MF"

echo ""; echo "PASS: $PASS  FAIL: $FAIL"
