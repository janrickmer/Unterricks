#!/usr/bin/env bash
# einrichten-container.sh – Prüfung der Einrichtung ohne Server (Paket 1.H6, Auftrag Punkt 12): startet einen Container mit Ubuntu 26.04,
# richtet darin zweimal hintereinander ein (server/einrichten.sh --container-probe) und prüft danach Rechte und Geheimnisse
# (test/system/einrichten-innen.sh). Ohne systemd im Container: Dienste werden geschrieben und geprüft, aber nicht gestartet.
#
#   bash test/system/einrichten-container.sh            (Bild: ubuntu:26.04, sonst UBUNTU_BILD=…)
set -Eeuo pipefail
cd "$(dirname "$0")/../.."
BILD="${UBUNTU_BILD:-ubuntu:26.04}"
STAND="$(git rev-parse HEAD)"
ZUSATZ=()
# hinter einem Proxy (Cloud-Sitzung): Proxy und Zertifikate durchreichen
if [ -n "${HTTPS_PROXY:-}" ]; then
  ZUSATZ+=(--network host -e "HTTPS_PROXY=$HTTPS_PROXY" -e "HTTP_PROXY=${HTTP_PROXY:-$HTTPS_PROXY}" -e "https_proxy=$HTTPS_PROXY" -e "http_proxy=${HTTP_PROXY:-$HTTPS_PROXY}" -e "NO_PROXY=${NO_PROXY:-}")
  if [ -n "${PROXY_CA:-}" ]; then ZUSATZ+=(-v "$PROXY_CA:/usr/local/share/ca-certificates/proxy.crt:ro" -e "PROXY_CA=1"); fi
fi
docker run --rm --cap-add NET_ADMIN "${ZUSATZ[@]}" -v "$PWD:/quelle:ro" -e "STAND=$STAND" "$BILD" bash /quelle/test/system/einrichten-innen.sh
