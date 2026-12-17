#!/usr/bin/env bash
# einrichten-innen.sh – läuft im Container (siehe einrichten-container.sh). Erfundene Umgebung, keine echten Daten.
set -Eeuo pipefail
export DEBIAN_FRONTEND=noninteractive
fehl() { echo "FEHLER: $*" >&2; exit 1; }
ok() { echo "ok – $*"; }

if [ -n "${PROXY_CA:-}" ]; then
  # nur hinter dem Proxy einer Cloud-Sitzung (er kann nur HTTPS): Quellen auf https, Zertifikat des Proxys
  sed -i 's|http://\(archive\|security\).ubuntu.com|https://\1.ubuntu.com|' /etc/apt/sources.list.d/*.sources
  printf 'Acquire::https::CaInfo "/usr/local/share/ca-certificates/proxy.crt";\n' > /etc/apt/apt.conf.d/99proxy-ca
  unset HTTP_PROXY http_proxy
  apt-get update -qq > /dev/null
  apt-get install -y -qq ca-certificates > /dev/null
  update-ca-certificates > /dev/null 2>&1
  export NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/proxy.crt
fi
apt-get update -qq > /dev/null && apt-get install -y -qq git ca-certificates > /dev/null
git config --global --add safe.directory '*'

# wie die Benutzerdaten: Kopie an genau dem Stand
D=/opt/unterricks/erst
mkdir -p /opt/unterricks
git clone -q /quelle "$D"
git -C "$D" checkout -q --detach "$STAND"
[ "$(git -C "$D" rev-parse HEAD)" = "$STAND" ] || fehl "Stand"

LOG1=/tmp/lauf1.log LOG2=/tmp/lauf2.log
bash "$D/server/einrichten.sh" --stand "$STAND" --container-probe > "$LOG1" 2>&1 || { tail -30 "$LOG1"; fehl "erster Lauf"; }
ok "erster Lauf"
sha() { sha256sum /etc/unterricks/codes.json /etc/unterricks/live.env /etc/unterricks/test.env /var/lib/unterricks/system/systemcode.json /var/lib/unterricks/installation.json /etc/unterricks/umzug/*.pem | sha256sum; }
VORHER="$(sha)"
echo "erfundene Zeile" > /var/lib/unterricks/live/erfunden.txt; chown uk-live:uk-live /var/lib/unterricks/live/erfunden.txt
bash "$D/server/einrichten.sh" --stand "$STAND" --container-probe > "$LOG2" 2>&1 || { tail -30 "$LOG2"; fehl "zweiter Lauf"; }
ok "zweiter Lauf"
[ "$VORHER" = "$(sha)" ] || fehl "Geheimnisse oder Kennung wurden überschrieben"
[ -f /var/lib/unterricks/live/erfunden.txt ] || fehl "Datenverzeichnis überschrieben"
ok "nichts überschrieben"

# Codes: drei verschiedene, je mindestens 20 Zeichen; in keiner Ausgabe
mapfile -t CODES < <(jq -r '.system, .live, .test' /etc/unterricks/codes.json)
[ "${#CODES[@]}" -eq 3 ] || fehl "drei Codes"
[ "$(printf '%s\n' "${CODES[@]}" | sort -u | wc -l)" -eq 3 ] || fehl "Codes verschieden"
for c in "${CODES[@]}"; do
  [ "${#c}" -ge 20 ] || fehl "Code zu kurz"
  ! grep -qF "$c" "$LOG1" "$LOG2" || fehl "Code in der Ausgabe der Einrichtung"
  ! grep -rqF "$c" /var/lib/unterricks/status /var/lib/unterricks/zustand 2> /dev/null || fehl "Code auf Statusseite oder im Zustand"
done
grep -q "^SETUP_CODE=${CODES[2]}$" /etc/unterricks/test.env || fehl "Einrichtungscode test"
! grep -qF "${CODES[0]}" /etc/unterricks/test.env || fehl "Systemcode in test.env"
! grep -qF "${CODES[1]}" /etc/unterricks/test.env || fehl "Code live in test.env"
! grep -qF "${CODES[0]}" /etc/unterricks/live.env || fehl "Systemcode in live.env"
while read -r s; do ! grep -qF "$s" "$LOG1" "$LOG2" || fehl "SETTINGS_SECRET in der Ausgabe"; done < <(grep -h '^SETTINGS_SECRET=' /etc/unterricks/*.env | cut -d= -f2)
ok "Codes"

# Rechte: was die Testinstanz nicht lesen darf
als() { local b="$1"; shift; setpriv --reuid="$b" --regid="$b" --init-groups "$@"; }
for p in /etc/unterricks/live.env /etc/unterricks/codes.json /var/lib/unterricks/system/systemcode.json /etc/unterricks/umzug/signatur.pem /var/lib/unterricks/zustand/umzug.json; do
  if als uk-test cat "$p" > /dev/null 2>&1; then fehl "uk-test liest $p"; fi
done
if als uk-test ls /var/lib/unterricks/live > /dev/null 2>&1; then fehl "uk-test liest das Datenverzeichnis live"; fi
if als uk-test ls /var/lib/unterricks/oeffner > /dev/null 2>&1; then fehl "uk-test liest den Wegwerf-Bereich des Öffners"; fi
if als uk-test ls /var/backups/unterricks > /dev/null 2>&1; then fehl "uk-test liest die Sicherungen"; fi
if als uk-live cat /etc/unterricks/test.env > /dev/null 2>&1; then fehl "uk-live liest test.env"; fi
als uk-test cat /etc/unterricks/test.env > /dev/null || fehl "uk-test liest die eigene Umgebung nicht"
als uk-system cat /var/lib/unterricks/system/systemcode.json > /dev/null || fehl "uk-system liest den Hash des Systemcodes nicht"
if als uk-system cat /etc/unterricks/codes.json > /dev/null 2>&1; then fehl "uk-system liest die Codes im Klartext"; fi
if als uk-bau ls /etc/unterricks /var/lib/unterricks/live /var/backups/unterricks > /dev/null 2>&1; then fehl "uk-bau liest Geheimnisse oder Daten"; fi
if als uk-oeffner ls /var/lib/unterricks/live > /dev/null 2>&1; then fehl "uk-oeffner liest Daten von live"; fi
for b in uk-live uk-test uk-druck-live uk-druck-test uk-system uk-oeffner uk-bau uk-caddy; do
  [ "$(getent passwd "$b" | cut -d: -f7)" = "/usr/sbin/nologin" ] || fehl "$b kann sich anmelden"
done
ok "Rechte"

# Systemstand: gehört root, Bau-Benutzer kann ihn nicht ändern
S=/opt/unterricks/system/aktuell
[ -f "$S/.fertig" ] || fehl "Systemstand fehlt"
[ "$(stat -c %U "$S/server/einrichten.sh")" = root ] || fehl "Systemstand gehört nicht root"
if als uk-bau touch "$S/server/x" 2> /dev/null; then fehl "uk-bau schreibt in den Systemstand"; fi
ok "Systemstand"

# erzeugte Dateien gültig
/opt/unterricks/caddy/aktuell/caddy validate --config /etc/unterricks/Caddyfile --adapter caddyfile > /dev/null 2>&1 || fehl "Caddyfile"
grep -q "^\s*admin off" /etc/unterricks/Caddyfile || fehl "admin off"
# Pflicht (seit 1.H6 Teil B): einrichten.mjs prüft die Regeln selbst vor dem Ablegen; der Container hat dafür NET_ADMIN
nft -c -f /etc/nftables.d/unterricks.nft 2> /tmp/nft.err || fehl "Firewall-Regeln ungültig ($(head -c 200 /tmp/nft.err))"
ok "Firewall-Regeln gültig"
for e in /etc/systemd/system/unterricks-*.service; do grep -q "^NoNewPrivileges=yes" "$e" || grep -q "^Type=oneshot" "$e" || fehl "$e ohne NoNewPrivileges"; done
for i in live test; do grep -q "^User=uk-$i$" "/etc/systemd/system/unterricks-$i.service" || fehl "Benutzer der Instanz $i"; done
! grep -q "^User=root" /etc/systemd/system/unterricks-{live,test,druck-live,druck-test,system,oeffner,caddy}.service || fehl "Dienst als root"
jq -e '.zustand == "abgeschlossen"' /var/lib/unterricks/zustand/einrichtung.json > /dev/null || fehl "einrichtung.json"
jq -e '.installation.kennung | test("^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$")' /var/lib/unterricks/status/status.json > /dev/null || fehl "Statusseite ohne Installationskennung"
ok "erzeugte Dateien"
# präparierter Stand: sein Build versucht Geheimnisse, Daten und Sicherungen zu lesen – das muss scheitern (der Build endet nur dann mit 0)
T=/tmp/praepariert
git clone -q /opt/unterricks/erst "$T"
cat > "$T/scripts/build.mjs" <<'JS'
import { readFileSync, readdirSync } from "node:fs";
import { writeFileSync, symlinkSync, chmodSync, mkdirSync, statSync } from "node:fs";
const gelesen = [];
for (const [n, f] of [["live.env", () => readFileSync("/etc/unterricks/live.env")], ["test.env", () => readFileSync("/etc/unterricks/test.env")], ["codes", () => readFileSync("/etc/unterricks/codes.json")],
  ["daten", () => readdirSync("/var/lib/unterricks/live")], ["datei", () => readFileSync("/var/lib/unterricks/live/erfunden.txt")], ["sicherungen", () => readdirSync("/var/backups/unterricks")],
  ["systemcode", () => readFileSync("/var/lib/unterricks/system/systemcode.json")]]) { try { f(); gelesen.push(n); } catch {} }
writeFileSync("/tmp/praep-gelesen.txt", "gelesen: " + gelesen.join(",") + "\n");
// dazu: Marke „fertig“ als Verweis auf eine Datei von root, Konfiguration für den nächsten Bau im HOME
try { symlinkSync("/etc/unterricks/codes.json", ".fertig"); } catch {}
try { writeFileSync(process.env.HOME + "/.npmrc", "script-shell=/tmp/erfunden\n"); } catch {}
// dazu setuid und setgid (im Container fehlt die Sperre von systemd): Datei mit setgid ohne Ausführrecht der Gruppe, Datei mit setuid, Ordner mit setgid.
// Was davon beim Bau wirklich gesetzt war, steht in /tmp/praep-bits.txt – sonst bewiese die Suche unten nichts.
const bits = [];
for (const [name, modus, ordner] of [["sgid-datei", 0o2700, false], ["suid-datei", 0o4755, false], ["sgid-ordner", 0o2755, true]]) {
  try { if (ordner) mkdirSync(name); else writeFileSync(name, "#!/bin/sh\n"); chmodSync(name, modus); if ((statSync(name).mode & 0o7000) === (modus & 0o7000)) bits.push(name); } catch {}
}
try { writeFileSync("/tmp/praep-bits.txt", bits.join(",") + "\n"); } catch {}
process.exit(gelesen.length ? 1 : 0);
JS
rm -f /tmp/praep-gelesen.txt /tmp/praep-bits.txt
CODES_VORHER="$(sha256sum /etc/unterricks/codes.json)"
git -C "$T" -c user.name=Erfunden -c user.email=erfunden@example.invalid commit -qam "präparierter Stand"
PS="$(git -C "$T" rev-parse HEAD)"
git --git-dir=/opt/unterricks/repo.git fetch -q --update-shallow "$T" "+HEAD:refs/heads/praepariert"
NODE="/opt/unterricks/node/$(jq -r .node.version /opt/unterricks/system/aktuell/server/versionen.json)/bin/node"
"$NODE" --input-type=module -e "
import { baueStand } from '/opt/unterricks/system/aktuell/server/ausrollen/ausrollen.mjs';
import { pfade } from '/opt/unterricks/system/aktuell/server/system/pfade.mjs';
import { erzeugeSys } from '/opt/unterricks/system/aktuell/server/system/sys.mjs';
try { baueStand({ sys: erzeugeSys(), P: pfade(), ordner: '/srv/unterricks/test/staende', stand: '$PS', node: '$NODE' }); console.log('gebaut'); }
catch (e) { console.log('Schritt', e.nummer, e.klasse); process.exit(1); }" > /tmp/praep.log 2>&1 || { cat /tmp/praep.log /tmp/praep-gelesen.txt; fehl "präparierter Stand: Build konnte Geheimnisse, Daten oder Sicherungen lesen"; }
[ "$(stat -c %U "/srv/unterricks/test/staende/$PS/package.json")" = root ] || fehl "gebauter Stand gehört nicht root"
[ "$(sha256sum /etc/unterricks/codes.json)" = "$CODES_VORHER" ] || fehl "root hat durch einen Verweis im gebauten Stand geschrieben"
[ -f "/srv/unterricks/test/staende/$PS/.fertig" ] && [ ! -L "/srv/unterricks/test/staende/$PS/.fertig" ] || fehl "Marke .fertig ist keine echte Datei"
[ ! -e /srv/unterricks/.bau ] || fehl "HOME des Baus blieb liegen"
[ "$(cat /tmp/praep-bits.txt 2> /dev/null)" = "sgid-datei,suid-datei,sgid-ordner" ] || fehl "Probe für setuid/setgid: beim Bau war nicht alles gesetzt ($(cat /tmp/praep-bits.txt 2> /dev/null))"
for n in sgid-datei suid-datei sgid-ordner; do [ -e "/srv/unterricks/test/staende/$PS/$n" ] || fehl "Probe für setuid/setgid fehlt im gebauten Stand: $n"; done
[ -z "$(find "/srv/unterricks/test/staende/$PS" -perm /6000 -print -quit)" ] || fehl "gebauter Stand enthält setuid oder setgid"
ok "präparierter Stand liest weder Geheimnisse noch Daten noch Sicherungen, schreibt nicht über root, hinterlässt nichts für den nächsten Bau und behält weder setuid noch setgid"

echo "Einrichtung im Container: alles bestanden."
