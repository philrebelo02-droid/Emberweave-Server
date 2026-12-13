#!/bin/bash
# helper_phase.sh - the cluster's battle-helper layout (v1490, 4 Dec 2026). REPLACES the 7 Oct phase table (phases 1-6) of
# "Operating procedure/tools/helper_phase.sh": servers no longer open on a date, they open on their own when the open one is full
# (FRONT_CAP players online, held 60 s, server/front-door.js), so the helper layout can no longer wait for a person to run a phase switch.
# ONE layout, written once, that stays right at every opening:
#
# Phil, 4 Dec 2026 (today's orders):
#   - "1 server open, and when the game reaches 2000 it opens server 2, when server 2 reaches 2000 it opens the next"
#   - the helper nodes and the S10 help Servers 1 AND 2 (the opening-screen side: campaign, Vault, raids, checks - role async)
#   - PC 2, PC 1 (Phil's PC) and Servers 3-5 help with world map battles and Skyfall (role live)
#
# Each live game server's list (/etc/emberweave-helpers.json, re-read every 5 s, sim-pool.js), lower tier asked first:
#   | helper                         | role  | tier | in the lists of        | its own config                                   |
#   | PC 2 helper-pc .238            | live  | 1    | every server           | dedicated, serve any, 8 at once (12 major)       |
#   | PC 1 (Phil's PC) .166          | live  | 1    | every server           | its own file on the PC (not written here)        |
#   | the other servers' CTs         | live  | 2    | every OTHER server     | S1 shared; S2-5 dedicated until open, then shared|
#   | node helpers .226 .227 .228    | async | 2    | Servers 1 and 2 only   | dedicated, serve ["1","2"]                       |
#   | S10 phone .168                 | async | 3    | Servers 1 and 2 only   | its own Termux file (not written here)           |
#   13 Dec 2026 Phil (the live lists, "Operating procedure/tools/helper_phase.sh"): "Pc2+ my pc should be primarily supporting with world
#   map and skyfall computing" (PC 1 tier 1, was 3) / "Servers are back up if they are calm" (every other server live tier 2) / "Nodes +
#   s10 aren't meant to do world map+ skyfall" / "They do only things that dont rely on speed" (nodes async tier 2, S10 async tier 3).
#   live entries carry reserve 0: while world map / Skyfall / World Tree battles are coming in they keep every slot for them; they
#   still take campaign work when no live battle came in for 2 s. Async helpers take live battles only when EVERY live helper is down.
# A game-server CT helper of a server that has not opened yet gives all of its machine (dedicated, nice 0). Its config carries
# openUrl + whenOpen: once its own server opens (front/status open >= its id) the helper turns itself shared (50% of the CPUs, only
# while its own game uses under 50% and is not strained, nice 10, serve any) - no restart, no person (server/sim-helper.js v1490).
# Lists for Servers 3-5 are written now too; a server that is not open has no players and asks for nothing.
#
# Usage:  bash helper_phase.sh apply [--copies]    (--copies = the load-test copies .231-.235; a copy that is not there is skipped)
#         bash helper_phase.sh print [--copies]    (v1526f: prints every config and list it would write - no ssh, no key, no change)
# v1526f SIGN-IN HASHES KEPT: the helper-only machines' configs carry "hash" (PC 2: PC2_HASH, default 8; node helpers: NODE_HASH,
# default 2 - the 5 Dec 2026 live setting, blueprint 26). Before v1526f this script wrote them without it, so running it on launch day
# (launch step 3) switched every helper's sign-in hashing off. PC2_HASH=0 / NODE_HASH=0 = no hashing there (as before).
# Needs: ~/.ssh/ew_cluster, the shared helper key file (never stored in the Archive). No game restart: lists are re-read every 5 s,
# helpers restart (2-3 s). A server whose env lacks SIM_HELPERS_FILE / SERVER_ID / SIM_HELPER_KEY needs one game restart (printed).
# NOT RUN LIVE by the branch that added it: live is still the 7 Oct phase 5 (every server shared). Run it on launch prep, after the
# v1490 build is live on every box (the openUrl switch needs the v1490 sim-helper.js and /api/front/status).
set -euo pipefail
MODE="${1:-}"; [ "$MODE" = "apply" ] || [ "$MODE" = "print" ] || { echo "usage: helper_phase.sh apply|print [--copies]"; exit 2; }
KEY_FILE="${EW_KEY:-$HOME/.ssh/ew_cluster}"; SSH="ssh -i $KEY_FILE -o BatchMode=yes -o ConnectTimeout=15"
if [ "${2:-}" = "--copies" ]; then IP=([1]=192.168.1.231 [2]=192.168.1.232 [3]=192.168.1.233 [4]=192.168.1.234 [5]=192.168.1.235); WHAT="load-test copies"
else IP=([1]=192.168.1.220 [2]=192.168.1.222 [3]=192.168.1.223 [4]=192.168.1.224 [5]=192.168.1.225); WHAT="LIVE servers"; fi
PC="http://192.168.1.166:8890"      # Phil's PC (PC 1)
PHONE="http://192.168.1.168:8890"   # Galaxy S10+ in Termux
PC2="192.168.1.238"                 # helper-pc (PC 2), bare Ubuntu
NODES=(192.168.1.226 192.168.1.227 192.168.1.228)   # CT 206 ew-helper-node2, CT 207 ew-helper-node3, CT 208 ew-helper-node1
[ "${2:-}" = "--copies" ] && { NODES=(); PC2=""; }
OPENING=(1 2)   # the servers the nodes and the S10 help (Phil 4 Dec: "help Servers 1 and 2")
if [ "$MODE" = "print" ]; then HKEY="KEY-NOT-PRINTED"; else HKEY=$(node -p "require('E:/Emberweave Archive/5 Crew/Ember/Runtime/secrets/sim-helper.json').key"); fi
PC2_HASH="${PC2_HASH:-8}"; NODE_HASH="${NODE_HASH:-2}"   # v1526f: sign-in hash slots on the helper-only machines (0 = none)
[[ "$PC2_HASH" =~ ^[0-9]+$ ]] && [[ "$NODE_HASH" =~ ^[0-9]+$ ]] || { echo "PC2_HASH / NODE_HASH must be whole numbers"; exit 2; }
STRAIN='http://127.0.0.1:8080/internal/strain'; OPENURL='http://127.0.0.1:8080/api/front/status'

helper_cfg(){ local n=$1
  if [ "$n" = 1 ]; then
    printf '{"key":"%s","port":8890,"host":"0.0.0.0","role":"shared","share":0.5,"busyCpu":0.5,"nice":10,"serve":"any","strainUrl":"%s"}' "$HKEY" "$STRAIN"
  else
    printf '{"key":"%s","port":8890,"host":"0.0.0.0","role":"dedicated","share":1,"busyCpu":1.01,"nice":0,"serve":"any","openUrl":"%s","whenOpen":{"role":"shared","share":0.5,"busyCpu":0.5,"nice":10,"serve":"any","strainUrl":"%s"}}' "$HKEY" "$OPENURL" "$STRAIN"
  fi; }
in_opening(){ local x; for x in "${OPENING[@]}"; do [ "$x" = "$1" ] && return 0; done; return 1; }
helpers_list(){ local n=$1 out="" m
  [ -n "$PC2" ] && out="$out{\"url\":\"http://$PC2:8890\",\"tier\":1,\"role\":\"live\",\"reserve\":0},"
  out="$out{\"url\":\"$PC\",\"tier\":1,\"role\":\"live\",\"reserve\":0},"   # 13 Dec 2026 Phil: PC 1 tier 1 beside PC 2 (world map + Skyfall)
  for m in 1 2 3 4 5; do [ "$m" = "$n" ] && continue; out="$out{\"url\":\"http://${IP[$m]}:8890\",\"tier\":2,\"role\":\"live\",\"reserve\":0},"; done   # 13 Dec: servers back up, tier 2
  if in_opening "$n"; then local h; for h in "${NODES[@]+"${NODES[@]}"}"; do out="$out{\"url\":\"http://$h:8890\",\"tier\":2,\"role\":\"async\"},"; done   # 13 Dec: nodes never world map / Skyfall
    [ "${2:-}" = "--copies" ] || out="$out{\"url\":\"$PHONE\",\"tier\":3,\"role\":\"async\"},"; fi
  echo "[${out%,}]"; }
# helper-only machines (PC 2 and the node helpers): dedicated, never busy (no game beside them). v1526f: with "hash" when its count > 0.
hash_key(){ [ "$1" -gt 0 ] && printf ',"hash":%s' "$1" || true; }
helper_only_cfg(){ local h=$1
  if [ "$h" = "$PC2" ]; then printf '{"key":"%s","port":8890,"host":"0.0.0.0","role":"dedicated","share":1,"busyCpu":1.01,"nice":0,"serve":"any","workers":8,"majorWorkers":12%s}' "$HKEY" "$(hash_key "$PC2_HASH")"
  else printf '{"key":"%s","port":8890,"host":"0.0.0.0","role":"dedicated","share":1,"busyCpu":1.01,"nice":0,"serve":["1","2"]%s}' "$HKEY" "$(hash_key "$NODE_HASH")"; fi; }

if [ "$MODE" = "print" ]; then
  echo "v1490 helper layout on the $WHAT (print only - nothing written)"
  for n in 1 2 3 4 5; do echo "server $n helper ${IP[$n]}: $(helper_cfg $n)"; echo "server $n list: $(helpers_list $n "${2:-}")"; done
  for h in "${NODES[@]+"${NODES[@]}"}" ${PC2:+$PC2}; do echo "helper-only $h: $(helper_only_cfg "$h")"; done
  exit 0
fi

UNIT='[Unit]
Description=Emberweave battle helper (v1041) - fights battles for the other game servers
After=network-online.target
[Service]
User=emberweave
WorkingDirectory=/opt/emberweave
Environment=SIM_HELPER_CONFIG=/etc/emberweave-helper.json
ExecStart=/usr/bin/node /opt/emberweave/server/sim-helper.js
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target'

echo "v1490 helper layout on the $WHAT"
for n in 1 2 3 4 5; do
  if ! $SSH root@${IP[$n]} true 2>/dev/null; then echo "  server $n: ${IP[$n]} not reachable - skipped"; continue; fi
  cfg=$(helper_cfg $n); list=$(helpers_list $n "${2:-}")
  $SSH root@${IP[$n]} "set -e
    printf '%s\n' '$UNIT' > /etc/systemd/system/emberweave-helper.service
    printf '%s' '$cfg' > /etc/emberweave-helper.json; chown root:emberweave /etc/emberweave-helper.json; chmod 640 /etc/emberweave-helper.json
    printf '%s' '$list' > /etc/emberweave-helpers.json.tmp; chmod 644 /etc/emberweave-helpers.json.tmp; mv /etc/emberweave-helpers.json.tmp /etc/emberweave-helpers.json
    grep -q '^SIM_HELPERS_FILE=' /etc/emberweave.env || { sed -i '/^SIM_HELPERS=/d' /etc/emberweave.env; echo 'SIM_HELPERS_FILE=/etc/emberweave-helpers.json' >> /etc/emberweave.env; echo NEEDS_GAME_RESTART; }
    grep -q '^SERVER_ID=' /etc/emberweave.env || { echo 'SERVER_ID=$n' >> /etc/emberweave.env; echo NEEDS_GAME_RESTART; }
    grep -q '^SIM_HELPER_KEY=$HKEY\$' /etc/emberweave.env || { sed -i '/^SIM_HELPER_KEY=/d' /etc/emberweave.env; echo 'SIM_HELPER_KEY=$HKEY' >> /etc/emberweave.env; echo NEEDS_GAME_RESTART; }
    systemctl daemon-reload; systemctl enable -q emberweave-helper; systemctl restart emberweave-helper" | sort -u | sed "s/^/  [server $n] /"
  echo "  server $n: helper $( [ "$n" = 1 ] && echo shared || echo 'dedicated until Server '$n' opens, then shared') | uses $(echo "$list" | grep -o '"url":"[^"]*","tier":[0-9],"role":"[a-z]*"' | sed 's/"url":"http:\/\///;s/:8890","tier":/ t/;s/,"role":"/ /;s/"$//' | tr '\n' ' ')"
done
# helper-only machines: dedicated, never busy (no game beside them); the game service there stays masked
for h in "${NODES[@]+"${NODES[@]}"}" ${PC2:+$PC2}; do
  HCFG=$(helper_only_cfg "$h"); if [ "$h" = "$PC2" ]; then who="any server, $PC2_HASH sign-in hashes"; else who="Servers 1 and 2, $NODE_HASH sign-in hashes"; fi
  if ! $SSH root@$h true 2>/dev/null; then echo "  helper $h not reachable - skipped"; continue; fi
  $SSH root@$h "set -e
    printf '%s\n' '$UNIT' > /etc/systemd/system/emberweave-helper.service
    printf '%s' '$HCFG' > /etc/emberweave-helper.json; chown root:emberweave /etc/emberweave-helper.json; chmod 640 /etc/emberweave-helper.json
    [ \"\$(systemctl is-enabled emberweave 2>/dev/null || true)\" = masked ] || echo 'WARNING: emberweave.service is not masked on this helper-only machine'
    systemctl daemon-reload; systemctl enable -q emberweave-helper; systemctl restart emberweave-helper" | sed "s/^/  [helper $h] /"
  echo "  helper $h: dedicated, serves $who"
done
echo "Done. PC 1 and the S10 keep their own helper files; they are reached through the lists above."
