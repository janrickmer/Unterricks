#!/usr/bin/env bash
# Überblick (Wegwerf, nur lesen): bash /root/diag/zeig.sh
clear
echo "== installation.json"; cat /var/lib/unterricks/installation.json 2>&1
echo "== zustand"; ls -la /var/lib/unterricks/zustand/ 2>&1 | tail -n +2
echo "== einrichtung.json"; cat /var/lib/unterricks/zustand/einrichtung.json 2>&1
echo "== /opt/unterricks/system"; ls -la /opt/unterricks/system/ 2>&1 | tail -n +2
echo "== /srv/unterricks"; ls -la /srv/unterricks/ 2>&1 | tail -n +2
echo "== Kopie"; git -C /opt/unterricks/erst log -1 --format='%H %s' | cut -c1-120
echo "== Dienste"; systemctl list-units 'unterricks-*' --all --no-legend --no-pager 2>&1 | cut -c1-110 | head -n 14
