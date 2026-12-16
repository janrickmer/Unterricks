#!/usr/bin/env bash
# Diagnose (Wegwerf): bash /root/diag/diag.sh [a|b|c|e|f]
set -uo pipefail
N=""
for k in /opt/unterricks/node/*/bin/node; do [ -x "$k" ] && N="$k"; done
[ -n "$N" ] || { echo "kein Node gefunden"; exit 1; }
clear
"$N" /root/diag/entpacken.mjs "${1:-}" 2>&1 | tee /root/diag/kurz.txt
