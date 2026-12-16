#!/usr/bin/env bash
# Probe-Bau (Wegwerf): bash /root/diag/bau.sh [ab|a|b|abc]
set -uo pipefail
N=""
for k in /opt/unterricks/node/*/bin/node; do [ -x "$k" ] && N="$k"; done
[ -n "$N" ] || { echo "kein Node gefunden"; exit 1; }
LOG=/root/diag/befehle.log
: > "$LOG"; chmod 600 "$LOG"
clear
NODE_OPTIONS="--import=/root/diag/shim.mjs" "$N" /root/diag/bau.mjs "${1:-ab}" 2>&1 | tee /root/diag/kurz.txt
echo "--- fehlgeschlagene Befehle (die letzten) ---"
awk '/^#/{zeig = ($2 != "code=0")} zeig' "$LOG" | tail -n 30 | cut -c1-470
