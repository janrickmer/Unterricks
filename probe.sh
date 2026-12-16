#!/usr/bin/env bash
# Proben am laufenden Server (Wegwerf): nur lesen – bis auf den Start der Drucker von "live" und "test" über ihren Socket.   bash /root/diag/probe.sh
K="$(nft list chain inet unterricks ausgang 2>&1)"
{
  echo "== $(date +%H:%M:%S) Firewall: Regeln zur Namensaufloesung: $(echo "$K" | grep -c 'dport 53 accept') | Zaehler der Sperren: $(echo "$K" | grep -o 'packets [0-9]*' | tr '\n' ' ')"
  echo "== Start des Servers: $(uptime -s) | nftables: $(systemctl is-active nftables 2>&1) | Tabelle unterricks: $(nft list tables 2>/dev/null | grep -c 'inet unterricks') | ssh: $(systemctl is-active ssh 2>&1) $(systemctl is-active ssh.socket 2>&1)"
  echo "== Staende: system $(basename "$(readlink /opt/unterricks/system/aktuell)" | cut -c1-12) | live $(basename "$(readlink /srv/unterricks/live/aktuell)" | cut -c1-12) | test $(basename "$(readlink /srv/unterricks/test/aktuell)" | cut -c1-12)"
  for u in https://test.unterricks.de/ https://test.unterricks.de/status/ https://test.unterricks.de/api/health https://unterricks.de/ https://unterricks.de/api/health https://www.unterricks.de/ https://system.unterricks.de/freigabe/ http://test.unterricks.de/; do
    echo "== $u -> $(curl -s -o /dev/null -m 10 -w '%{http_code} %{redirect_url}' "$u" 2>&1)"
  done
  echo "== Zertifikate: $(ls /var/lib/unterricks-caddy/certificates/*/ 2>/dev/null | tr '\n' ' ' | cut -c1-220)"
  echo "== Systemseiten ueber den Socket: $(curl -s -o /dev/null -m 5 -w '%{http_code}' --unix-socket /run/unterricks/system/system.sock -H 'x-forwarded-for: 192.0.2.1' -H 'host: system.unterricks.de' http://x/freigabe/ 2>&1)"
  echo "== Drucker live (startet Chromium mit Sandbox): $(curl -s -m 120 http://127.0.0.1:8801/health 2>&1 | cut -c1-220)"
  echo "== Drucker-Dienst live: $(systemctl show -p ActiveState,SubState,NRestarts,Result --value unterricks-druck-live.service | tr '\n' ' ')"
  echo "== Drucker test (startet Chromium mit Sandbox): $(curl -s -m 120 http://127.0.0.1:8802/health 2>&1 | cut -c1-220)"
  echo "== Drucker-Dienst test: $(systemctl show -p ActiveState,SubState,NRestarts,Result --value unterricks-druck-test.service | tr '\n' ' ')"
  journalctl -u unterricks-druck-test.service -n 3 --no-pager -o cat 2>&1 | cut -c1-220
  echo "== Kernel (AppArmor/Seccomp, ohne das Profil who):"
  journalctl -k -b --no-pager -o cat -n 400 | grep -E 'DENIED|type=1326' | grep -v 'profile="who"' | tail -n 5 | cut -c1-300
  echo "== Speicher: $(free -m | awk '/^Mem/{print $3 " von " $2 " MB belegt"} /^Swap/{print ", Auslagerung " $3 " von " $2 " MB"}' | tr -d '\n')"
} > /root/diag/kurz.txt 2>&1
clear
cat /root/diag/kurz.txt
