#!/bin/bash
# launch_reset.sh - the LAUNCH RESET of one game server (v1490, Phil 4 Dec 2026: "First when the server opens all accounts that isnt a
# dev gets wiped to zero egp and level 1, complete progress reset"). Run BY HAND, once per server, on launch day - never by a deploy.
#
#   bash launch_reset.sh <N>            N = 1..5 (the live servers .220 .222 .223 .224 .225)
#
# What it does on Server N (server/launch-reset.js holds the rules):
#   1. stops the game (systemctl stop emberweave) - the reset refuses to run while anything answers on the game port
#   2. DRY RUN as the game's own user with its own env: prints accounts to reset, the dev accounts kept BY NAME, load-test accounts
#      removed, guilds kept / removed. Nothing is written.
#   3. asks you to type  RESET SERVER N  - anything else starts the game again unchanged
#   4. --apply: writes a full backup first (<world folder>/backups/pre-launch-reset-<time>.json, read back and checked) and only then
#      resets and saves; prints the backup path
#   5. starts the game and waits for /api/health
# Dev accounts (role admin, or ADMIN_IDS) are untouched. Every other account keeps its name / email / password and is a new player.
# Undo: stop the game; as user emberweave in /opt/emberweave: node server/world-store.js import <DB_FILE> <the printed backup>; start.
# Launch-day order: deploy v1490 -> launch_reset.sh 1..5 -> helper_phase.sh apply -> FRONT_CAP in /etc/emberweave.env + restart.
set -euo pipefail
N="${1:-}"; case "$N" in 1|2|3|4|5) ;; *) echo "usage: launch_reset.sh <1-5>"; exit 2;; esac
IP=([1]=192.168.1.220 [2]=192.168.1.222 [3]=192.168.1.223 [4]=192.168.1.224 [5]=192.168.1.225); H="root@${IP[$N]}"
SSH="ssh -i ${EW_KEY:-$HOME/.ssh/ew_cluster} -o BatchMode=yes -o ConnectTimeout=15"
# the game's own user, folder and env (the same as the emberweave service)
RUN='cd /opt/emberweave && set -a && . /etc/emberweave.env && set +a && runuser -u emberweave -- env "PATH=$PATH" node server.js --launch-reset'
start_game() { echo "starting the game on Server $N ..."; $SSH "$H" 'systemctl start emberweave'
  for i in $(seq 1 60); do if $SSH "$H" 'curl -fsS -m 3 http://127.0.0.1:8080/api/health >/dev/null'; then echo "Server $N is up."; return 0; fi; sleep 2; done
  echo "WARNING: Server $N did not answer /api/health within 2 minutes - check journalctl -u emberweave"; return 1; }

echo "== Server $N (${IP[$N]}): stopping the game"
$SSH "$H" 'systemctl stop emberweave'
trap 'echo "stopped early - starting the game again"; start_game || true' ERR INT
echo "== dry run (nothing is written)"
$SSH "$H" "$RUN"
echo
read -r -p "Type  RESET SERVER $N  to reset it (anything else = no change): " ans
if [ "$ans" != "RESET SERVER $N" ]; then echo "not confirmed - nothing changed"; trap - ERR INT; start_game; exit 0; fi
echo "== applying (backup first)"
$SSH "$H" "$RUN --apply --server $N"
trap - ERR INT
start_game
