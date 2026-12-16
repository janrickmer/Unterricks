#!/usr/bin/env bash
# Überblick (Wegwerf, nur lesen): bash /root/diag/zeig.sh
D=/var/lib/unterricks
{
  echo "== $(date +%H:%M:%S) installation: $(cat $D/installation.json 2>&1 | cut -c1-150)"
  echo "== einrichtung: $(cat $D/zustand/einrichtung.json 2>&1 | cut -c1-150)"
  echo "== ausrollen:"; jq -c '{freigegeben, system, instanzen, wartend}' $D/zustand/ausrollen.json 2>&1 | cut -c1-780
  echo "== Kopie: $(git -C /opt/unterricks/erst log -1 --format='%H %s' | cut -c1-110)"
  echo "== system: $(ls /opt/unterricks/system/ 2>&1 | tr '\n' ' ' | cut -c1-200) | aktuell -> $(readlink /opt/unterricks/system/aktuell 2>&1 | cut -c1-12)"
  for i in live test; do echo "== $i: aktuell -> $(readlink /srv/unterricks/$i/aktuell 2>&1 | cut -c1-20) | $(curl -s -m 5 --unix-socket /run/unterricks/$i/$i.sock http://x/api/health 2>&1 | cut -c1-90)"; done
  echo "== Dienste:"
  systemctl list-units 'unterricks-*' --all --no-legend --plain --no-pager 2>&1 | awk '{printf "   %-36s %-10s %-10s\n", $1, $3, $4}' | head -n 16
  echo "== Namen im Caddyfile: $(grep -cE '^[a-z.]*unterricks\.de' /etc/unterricks/Caddyfile 2>/dev/null) | Namensauflösung: test $(getent hosts test.unterricks.de | cut -d' ' -f1) system $(getent hosts system.unterricks.de | cut -d' ' -f1) live $(getent hosts unterricks.de | cut -d' ' -f1)"
  echo "== Caddy-Speicher: $(ls /var/lib/unterricks-caddy/ 2>&1 | tr '\n' ' ') | Zertifikate: $(ls -d /var/lib/unterricks-caddy/certificates/*/*/ 2>/dev/null | sed 's#/var/lib/unterricks-caddy/certificates/##' | tr '\n' ' ' | cut -c1-200)"
  echo "== von außen: test/status $(curl -s -o /dev/null -m 8 -w '%{http_code}' https://test.unterricks.de/status/ 2>&1) | test/health $(curl -s -m 8 https://test.unterricks.de/api/health 2>&1 | cut -c1-60)"
} > /root/diag/kurz.txt 2>&1
clear
cat /root/diag/kurz.txt
