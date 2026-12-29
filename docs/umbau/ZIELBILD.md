# Zielbild: Unterricks auf dem eigenen Server

Geschrieben von der Klärungsrunde 1.H1 am 12.12.2026. Grundlage: der IONOS-Steckbrief aus 0.P2, die Prüfung der
Leitplanken L1–L7 am Code (Agenten `sucher` und `leser`, Stand `umbau` = Commit `9363935`) und die Antworten der
Lehrkraft (E19–E29 in `ENTSCHEIDUNGEN.md`). Gegengelesen vom Agenten `sicherheit` (Abschnitt 15).

Dieses Dokument sagt, **wie** der Umzug gebaut wird. Was die Lehrkraft entschieden hat, steht in `ENTSCHEIDUNGEN.md` und
geht vor. Die Pakete 1.H2–1.H8, 2.H1 und 2.H2 verweisen hierher; wo ein Paket von diesem Zielbild abweichen muss, hält
es das unter „Abweichungen“ fest. „Festlegung“ heißt hier: von der Klärungsrunde im Sinn der Entscheidungen gewählt –
die Lehrkraft kann sie ändern, ohne dass eine Entscheidung fällt.

## 1 Ausgangslage

**Heute (Altsystem, Branch `ccr-a0b9567a-04ain7`):** Cloudflare Worker mit Datenbank (D1), Dateiablage (R2), einem
Durable Object je Sitzung (Live-Raum), Workers AI und Browser Run für den PDF-Druck; die Oberfläche liegt zusätzlich auf
GitHub Pages. Adressen: unterricks.janrickmer.de (Pages) und unterricks.feindt.workers.dev (Worker, Konnektor).

**Der neue Server (Steckbrief 0.P2):** IONOS „VPS 1-2-60“ – 1 vCore, 2 GB RAM, 60 GB NVMe, Rechenzentrum Berlin,
Ubuntu 26.04, eine IPv4-Adresse (87.106.167.184), **keine IPv6-Adresse**. Im Panel gibt es „Remotekonsole öffnen“ (statt
„KVM-Konsole“) und unter „Image neu installieren“ das Feld „Benutzerdaten“ (Cloud Config oder Shell-Skript). Der Vertrag
zur Auftragsverarbeitung ist noch nicht abgeschlossen (Schritt 1.P1).

**Was die Prüfung am Code ergeben hat** (Einzelheiten in der LANDKARTE, Abschnitt 15):

- Die Cloudflare-Fläche im Worker ist klein: ein Import (`cloudflare:workers` in `live.js`), `WebSocketPair` und die
  Antwort 101 mit `webSocket`, `waitUntil` an 16 Stellen in acht Dateien, die IP des Aufrufers nur aus der Kopfzeile
  `CF-Connecting-IP`. Kein `request.cf`, kein `caches`, kein `HTMLRewriter`. Zur Laufzeit braucht der Server heute kein
  einziges npm-Paket.
- Die Datenbank-Attrappe der Tests (`fake-d1.mjs`) führt einen Stapel (`batch`) **nicht** als Transaktion aus; der
  Worker verlässt sich aber darauf („alles oder nichts“). Der echte Adapter muss das können.
- Die öffentliche Adresse steht fest im Code (`PUBLIC_URL` in `public/shared.js`, benutzt von Browser **und** Worker für
  Schüler-Links, Code-Folie, Kollegiums-Link, Tafel-Link).
- Im Speicher der Live-Räume liegen Daten, die nirgends sonst stehen (Tafelbild-Stände samt Fotos, offene Umfragen und
  Sammlungen, Plenum, Timer). Von außen auslesen lässt sich dieser Speicher heute nicht.
- Kein gespeicherter Hash hängt am Server-Geheimnis `SETTINGS_SECRET`. Versiegelt sind damit nur die KI-Schlüssel und
  die Anzeige-Kopien der Eltern- und Kollegiums-Links. Signierte Links sind kurzlebig und werden nie gespeichert.
- Der PDF-Druck läuft synchron hinter einer klaren Schnittstelle; das gedruckte HTML ist **nicht vertrauenswürdig**
  (kommt von Claude über den Konnektor) und wird nur von Skripten gereinigt – gegen `@import` und `url(http…)` schützt
  allein, dass der Drucker keine Netzzugriffe zulässt.
- Mit `RENDER_MOCK_URL` spricht `render.js` schon heute einen Drucker unter `http://127.0.0.1:<port>` an. Der lokale
  Drucker kann genau dort stehen – ohne Änderung an der Schnittstelle.
- Der Anbieter „eigener Dienst“ (`custom`) nimmt einen OpenAI-kompatiblen Dienst mit Basis-Adresse, Schlüssel und Modell
  je Aufgabe auf – OVHcloud lässt sich ohne neuen Code eintragen (E24).

## 2 Leitplanken – Ergebnis der Prüfung (E27)

| | Ergebnis | Begründung und Änderung |
|---|---|---|
| L1 Verträglichkeits-Schicht | **übernommen**, ergänzt | Trägt: Die Fläche ist klein. Ergänzt: Stapel als Transaktion, eine Warteschlange je Live-Raum (ersetzt die Cloudflare-Garantie „eins nach dem anderen“), die IP setzt die Laufzeit selbst, die öffentliche Adresse wird je Instanz einstellbar. Abschnitt 3. |
| L2 Ausrollen ohne SSH | **geändert** | Der Server holt sich den Stand selbst – aber alles mit Systemrechten kommt **nur** vom Branch `live`, nie automatisch aus `umbau` (sonst wäre jeder Merge nach `umbau` ein Root-Zugang). Wirksam wird ein Stand von `live` erst, wenn die Lehrkraft ihn auf dem Server mit ihrem Freigabe-Passwort bestätigt (E21, E29). Abschnitt 5. |
| L3 Ersteinrichtung | **übernommen**, genauer | „Image neu installieren“ mit Cloud Config im Feld „Benutzerdaten“; Rückfall „Remotekonsole“. Nur die Ports 80 und 443 sind offen, SSH ist abgeschaltet (E19, E20). Abschnitt 4. |
| L4 Daten-Umzug | **geändert** | Der Export braucht keine Verschlüsselung der ganzen Antwort: Er nimmt nur Abfragen an, die der neue Server **signiert** hat, und liefert über TLS. Zusätzlich verschlüsselt werden nur die wenigen geöffneten Geheimnisse. Grund: Der Worker hat im kostenlosen Tarif 10 ms Rechenzeit je Anfrage – große Dateien lassen sich dort nicht verschlüsseln. KI-Schlüssel ziehen nicht um (E24). Abschnitt 9. |
| L5 Alte Adressen | **übernommen**, genauer | Der alte Worker leitet selbst um (echte Umleitung samt Pfad; den #-Teil behält der Browser); GitHub Pages bekommt eine Umleitungs-Seite. Kein Eingriff in die DNS-Einträge von janrickmer.de. Abschnitt 10. |
| L6 „Nachts in Ruhe“ | **übernommen**, klein gehalten | Auftragsliste mit „sofort“ und „nachts“ in der Laufzeit; erste Nutzer: nächtliches Aufräumen (`scheduled`) und Nachdrucken ausstehender PDF-Dateien. Sicherungen und Ausrollen laufen als eigene Zeitgeber des Systems, nicht über die Liste. Abschnitt 11. |
| L7 Sicherung | **geändert** | Täglich auf dem Server; **kein externer Dienst** – die Lehrkraft lädt die verschlüsselte Sicherung selbst herunter, Unterricks erinnert wöchentlich (E23). Dazu eine monatliche Probe-Wiederherstellung. Folge: Fällt der Server aus, fehlt alles seit dem letzten Download (Risiko R7, Vormerkung V2). Abschnitt 8. |

## 3 Laufzeit (L1)

Ein Node-Prozess je Instanz lädt `worker/index.js` unverändert und ruft dessen `fetch(request, env, ctx)` und
`scheduled()` auf. Neu entsteht der Ordner `server/` (Laufzeit, Drucker, Einrichtung, Umzug); `worker/` und `public/`
bleiben, bis auf die in Abschnitt 13 genannten Stellen, wie sie sind.

| Heute (Cloudflare) | Auf dem Server | Worauf es ankommt |
|---|---|---|
| `fetch`-Einstieg | `node:http` ↔ Fetch-`Request`/`Response` | Körper als Datenstrom in beide Richtungen, `content-length` bleibt erhalten (Uploads ohne Länge lehnt der Worker mit 411 ab), `HEAD`, Abbruch durch den Aufrufer, Obergrenze für Anfragen (etwas über den 100 MiB von `MAX_FILE`). |
| `env.DB` (D1) | `node:sqlite`, eine Datei je Instanz | `prepare`/`bind`/`first`/`all`/`run`/`batch` mit den Rückgabeformen von D1; **`batch` = eine Transaktion** (Fehler → alles zurück); `meta.changes` auch im Stapel; `meta.size_after` (Seitenzahl × Seitengröße) – daran hängen Speicheranzeige und Sperre; WAL, `busy_timeout`, Fremdschlüssel wie bei D1; Fehlertexte „UNIQUE constraint failed“ und „duplicate column name“ bleiben erkennbar. `node:sqlite` arbeitet synchron: Ein Stapel läuft am Stück, ohne dass eine zweite Anfrage dazwischenkommt. |
| `env.FILES` (R2) | Verzeichnis je Instanz | `put` (Datenstrom, `httpMetadata.contentType`), `get` (auch `range`, Körper als Datenstrom, `size`, `text()`, `arrayBuffer()`, `httpMetadata`), `delete` (einzeln und Listen), `list` (`prefix`, `cursor`, `limit`, `truncated`, je Objekt `key`/`size`/`uploaded`). Schreiben über Zwischendatei und Umbenennen; ein abgebrochener Upload hinterlässt nichts; Schlüssel werden sicher auf Pfade abgebildet (kein `..`). |
| `env.ASSETS` | Dateien aus `dist/` | `/` → `index.html`; unbekannter Pfad → `index.html` mit 200 (wie `not_found_handling: single-page-application`, auch für `/v/<alter Stand>/…`); `/api/*` und `/mcp*` gehen nie an Dateien; die Kopfzeilen aus `dist/_headers`; unter `/v/<Stand>/` unveränderlich zwischenspeicherbar; `version.json` nie zwischenspeichern. Die Schriften für den Druck holt `render.js` weiter über `env.ASSETS.fetch`. |
| `env.LIVE` (Durable Object) | Räume im selben Prozess | `idFromName` → `get` → `fetch("https://live/…")`. Je Sitzung höchstens eine Instanz von `LiveRoom`; **alles, was einen Raum betrifft (Anfragen, WebSocket-Nachrichten, Schließen, Wecker), läuft nacheinander** durch eine Warteschlange je Raum. Speicher (`get`/`put`/`delete`/`list` mit Präfix; ein `put` mit Objekt ist unteilbar) in einer eigenen SQLite-Datei; Wecker dort mitgespeichert und beim Start neu gestellt; Räume ohne Verbindung werden aus dem Arbeitsspeicher entlassen (der Code erwartet das: Zustand nur aus Speicher und Anhängen). WebSockets über das Paket `ws`: `acceptWebSocket` mit Rollen-Marken, `getWebSockets(tag)`, `getTags`, Anhänge, die automatische Antwort „ping“ → „pong“ ohne den Raum zu wecken. `cloudflare:workers`, `WebSocketPair` und `WebSocketRequestResponsePair` stellt die Laufzeit bereit (Lade-Haken wie in den Unit-Tests). |
| `ctx.waitUntil` | Liste laufender Nacharbeiten | Fehler werden protokolliert, nicht verschluckt; beim Beenden wartet der Prozess kurz auf sie. |
| `scheduled` (lief nie) | Zeitgeber in der Laufzeit | Einmal je Nacht; das gelegentliche Aufräumen bei Anfragen bleibt. |
| `env.BROWSER` (Browser Run) | entfällt; `RENDER_MOCK_URL` zeigt auf den lokalen Drucker | Abschnitt 3.2. |
| `env.AI` (Workers AI) | entfällt | Der Anbieter `cloudflare` verschwindet aus Vorgaben, Rückfallkette und Oberfläche; gespeicherte Einträge mit `cloudflare` werden still übergangen (Paket 1.H4). |
| `CF-Connecting-IP` | setzt die Laufzeit | Die Laufzeit **überschreibt** die Kopfzeile immer: mit der Adresse, die der Proxy meldet – und der glaubt sie nur am Unix-Socket des Proxys; an einem Port zählt die Adresse der Verbindung selbst. Ein von außen mitgeschickter Wert zählt nie (sonst ließen sich die Sperren je IP umgehen). Die Instanz nimmt Anfragen **nur über einen Unix-Socket** an, den allein der Proxy öffnen darf – „kommt vom Proxy“ ist damit eine Dateiberechtigung und keine Annahme über 127.0.0.1 (dort könnte auch der Benutzer der Testinstanz anklopfen). |
| Variablen, Secrets | Umgebungsdatei je Instanz | `SETTINGS_SECRET` (neu erzeugt, je Instanz ein eigenes), **`SETUP_CODE` (auf dem Server Pflicht, je Instanz ein eigener Einrichtungscode; ohne ihn startet die Laufzeit dort nicht, sonst könnte auf einer leeren Instanz jede:r den Lehrkraft-Zugang anlegen)**, `FEIBEITSBLATT_API`, `FEIBEITSBLATT_URL`, die öffentliche Adresse; `PAGES_ORIGINS` leer (alles liegt unter einer Herkunft). |

**Ein Prozess, ein Kern.** Je Instanz genau ein Node-Prozess (Datenbank und Live-Räume gehören zusammen in einen
Prozess). Bei dieser Größe – eine Lehrkraft, eine Klasse gleichzeitig – reicht das; lange Abfragen blockieren kurz,
das ist hingenommen.

**Node-Version.** Dieselbe Hauptversion wie in CI und Cloud-Sitzungen (heute 22), als genau festgelegte Version mit
Prüfsumme aus dem Repository installiert – ein Versionswechsel ist ein Commit. `node:sqlite` gilt in Node 22 noch als
experimentell (Risiko R1); die Pflege von Node 22 endet im April 2027 (Risiko R14).

**Abhängigkeiten zur Laufzeit:** `ws` (WebSockets) und das, was der Drucker braucht (Abschnitt 3.2) – genau festgelegt,
mit `package-lock.json`. Auf dem Server werden weder `wrangler` noch die Test-Abhängigkeiten installiert
(`npm ci --omit=dev --ignore-scripts`); der Build braucht `pdf-lib` und `pdfjs-dist`, die dafür in die Abhängigkeiten
der Laufzeit wandern.

### 3.1 Öffentliche Adresse

`PUBLIC_URL` wird je Instanz einstellbar (unterricks.de, test.unterricks.de). Vorgabe bleibt die heutige Adresse, damit
Tests und Altsystem sich nicht ändern. Die Einstellung muss Browser **und** Worker erreichen (beide lesen
`public/shared.js`); `public/qr-unterricks.svg` wird geprüft. Paket 1.H2.

### 3.2 PDF-Druck

Ein eigener kleiner Dienst (`server/druck/`), **je Instanz einer** – so kann die Testinstanz den Druck der
Live-Instanz weder ausbremsen noch mitlesen –, nur über `127.0.0.1` erreichbar und per Regel je Benutzer nur für
„seine“ Instanz. Er nimmt genau den Auftrag an, den `render.js` heute schickt (`html`,
`setJavaScriptEnabled:false`, `rejectRequestPattern`, `gotoOptions`, `pdfOptions`), und antwortet wie Browser Run
(PDF-Bytes, `x-browser-ms-used`, Fehler als 429/5xx/4xx).

Weil das HTML nicht vertrauenswürdig ist, gilt **doppelte Abschottung**:

1. Im Browser: JavaScript ist **immer** aus und jede Anfrage an `http:`, `https:`, `ws:`, `wss:`, `ftp:`, `file:`
   wird abgewiesen – der Drucker erzwingt beides selbst, gleich was im Auftrag steht (`render.js` schickt nach einer
   Ablehnung denselben Auftrag ohne das Feld `setJavaScriptEnabled`; das darf nichts lockern). Je Auftrag ein eigener
   Chromium-Prozess; die Sandbox von Chromium bleibt an.
2. Im System: eigener Benutzer; Chromium selbst bekommt **gar kein Netz**, auch nicht zum eigenen Rechner (der
   Drucker steuert ihn über eine Leitung, nicht über einen Port); keine Schreibrechte außerhalb eines
   Wegwerf-Ordners, Speichergrenze, **ein Auftrag zur Zeit**, harte Zeitgrenze je Auftrag.

Chromium startet bei Bedarf und endet nach kurzer Ruhe (2 GB RAM). Lässt sich die Chromium-Sandbox auf Ubuntu 26.04
nicht einschalten, wird **nicht** ohne sie gedruckt: Status „blockiert“ (Risiko R4).

Die Cloudflare-Grenzen entfallen: Der Abstand zwischen Aufträgen sinkt von 10,5 s auf rund 1 s (`RENDER_GAP_MS`), das
Tageskontingent von 10 Minuten und der Hinweistext dazu entfallen (Paket 1.H4). Die Grenzen je PDF (20 MB, 40 Seiten)
bleiben.

## 4 Der Server

### 4.1 Aufbau

- **Ubuntu 26.04** ohne Docker. Automatische Sicherheits-Updates; Neustarts dafür nur nachts (Abschnitt 11).
- **Vorne Caddy** (TLS mit Let's Encrypt, automatische Erneuerung): unterricks.de → Instanz „live“,
  www.unterricks.de → Umleitung auf unterricks.de, test.unterricks.de → Instanz „test“, **system.unterricks.de** →
  die Systemseiten `/freigabe/` und `/wiederherstellung/` (eigener Name, also eigene Herkunft im Browser: Eine
  Skript-Lücke in der Anwendung auf unterricks.de kann diese Seiten weder fernsteuern noch mitlesen). Die Statusseite liefert Caddy
  selbst aus (`/status/` auf unterricks.de und test.unterricks.de, nicht auf system.unterricks.de), damit sie auch antwortet, wenn eine Instanz steht. **Kein
  Zugriffsprotokoll** – Adressen enthalten signierte Links und den Konnektor-Schlüssel (wie heute bei Cloudflare);
  auch das Fehlerprotokoll schreibt weder Adresse noch IP (bei jedem Neustart einer Instanz entstünden sonst
  Einträge mit `/mcp/<Schlüssel>`). Die Verwaltungsschnittstelle von Caddy ist abgeschaltet.
- **Dienste**, jeder unter einem eigenen Benutzer ohne Anmeldung: `unterricks-live`, `unterricks-test`, je Instanz
  ein Drucker, der Dienst der Systemseiten, dazu Caddy. Jede Instanz darf nur ihr eigenes Datenverzeichnis
  schreiben und das der anderen nicht lesen; **kein Dienst, der Anfragen aus dem Netz annimmt, läuft mit
  Systemrechten**. Der Dienst der Systemseiten prüft Passwort und Codes und legt dann nur einen Vermerk ab („Stand
  X freigegeben“, „Ernstfall mit Datei Y“); ausgeführt wird er vom Zeitgeber des Systems, der den Vermerk gegen eine
  feste Form prüft. Hochgeladene Sicherungen öffnet ein weiterer Benutzer ohne Zugriff auf Daten, Schlüssel und
  Sicherungen von „live“ (Abschnitt 8).
- **Der eigene Rechner ist keine Vertrauensgrenze:** Die Instanzen lauschen nur auf Unix-Sockets, die allein Caddy
  öffnen darf. Regeln je Benutzer sorgen dafür, dass der Benutzer der Testinstanz weder die Live-Instanz noch deren
  Drucker erreicht.
- **Zeitgeber des Systems** (mit Systemrechten, Code nur von `live`): Ausrollen (alle zwei Minuten nachsehen),
  Sicherung (täglich), Probe-Wiederherstellung (monatlich), Statusseite.
- **Zugänge:** In der IONOS-Firewall und auf dem Server selbst sind nur 80 und 443 offen; der SSH-Dienst ist
  abgeschaltet (E20). Notzugang: „Remotekonsole öffnen“ im IONOS-Panel mit dem Root-Passwort aus dem Panel.
- **Zeit:** Der Server läuft in UTC; der Code rechnet Schulzeiten selbst in „Europe/Berlin“ (`Intl`).

Verzeichnisse (Festlegung; 1.H6 darf Namen anpassen und hält sie in der LANDKARTE fest):

| Ort | Inhalt | Wer schreibt |
|---|---|---|
| `/opt/unterricks/system/` | Stand von `live`: Einrichtung, Zeitgeber, Caddy-Vorlage | Systemebene |
| `/srv/unterricks/<instanz>/staende/<commit>/` und `aktuell` (Verweis) | gebaute Stände der Anwendung; die letzten drei bleiben | Ausrollen |
| `/var/lib/unterricks/<instanz>/` | `db.sqlite`, `raeume.sqlite`, `dateien/` | nur die Instanz |
| `/var/backups/unterricks/` | tägliche Sicherungen der Instanz „live“ | nur die Sicherung |
| `/etc/unterricks/` | Umgebungsdateien mit Geheimnissen (nur für Root und den jeweiligen Dienst lesbar) | Einrichtung |
| `/var/lib/unterricks/status/` | Statusseite, Prüfberichte (ohne Inhalte) | Systemebene |

### 4.2 Was auf den kleinen Server passt

| Verbraucher | Arbeitsspeicher | Grenze |
|---|---|---|
| Betriebssystem, Caddy, Zeitgeber | 350 MB (Schätzung) | – |
| Instanz „live“ und ein Drucker unter Last | zusammen 450–860 MB (oberer Wert gemessen, siehe unten) | zusammen 1 300 MB: „live“ 500 MB, die Drucker 800 MB |
| Instanz „test“ | 100–200 MB (Schätzung) | 350 MB, niedrigere Priorität |
| Ausrollen (`npm ci`, Build) und Daten-Umzug | bis 400 MB, kurz (Schätzung; der Import allein gemessen 157 MiB) | niedrige Priorität |

Ein Drucker (Chromium) läuft nur während eines Auftrags, je Instanz einer und je Drucker ein Auftrag zur Zeit, „test“ mit
niedriger Priorität. Dazu 2 GB Auslagerungsdatei. Wird es eng, verliert zuerst die Instanz „test“.

**Gemessen in 1.H8** (Auftrag `lasttest`: eigene kurzlebige Instanz mit erfundenen Daten auf dem Server, 30 Verbindungen, fünf
PDF-Drucke): Laufzeit und Drucker zusammen höchstens 822 MiB (rund 860 MB) samt Lastgenerator am 21.12.2026, 730 MiB am
17.12.2026 (1.H6). Das ist mehr als die frühere Schätzung (450–750 MB), aber deutlich unter den Grenzen, und kein Dienst wurde
beendet; an den Grenzen ändert sich deshalb nichts (Risiko R5). Nicht gemessen ist die Instanz „test“ mit der Kopie der echten
Daten unter Last; ihre Grenze von 350 MB setzt systemd durch.

Platte (60 GB): System rund 6 GB · Daten „live“ höchstens rund 10 GB (9 GiB Dateigrenze plus Datenbank) · Kopie „test“
ebenso · Sicherungen rund 10 GB (unveränderte Dateien zählen nur einmal) · Stände und Chromium rund 3 GB. Ab 80 %
Belegung warnen Statusseite und Lehrkraft-Ansicht.

### 4.3 Ersteinrichtung (L3, E19)

1. Die Lehrkraft wählt im IONOS-Panel „Image neu installieren“ → Ubuntu 26.04 (ohne Docker) → „Benutzerdaten“,
   Skripttyp „Cloud Config“, und fügt den Inhalt von `server/benutzerdaten.yaml` ein (Schritt 1.P2). Die Datei ist
   öffentlich und enthält **kein Geheimnis**: Sie holt das Repository an **genau dem Stand, den die Datei nennt** (der volle Hash eines früheren Commits steht
   fest in der Datei – was bei der Installation mit Systemrechten läuft, steht damit fest; die Datei selbst liegt in
   einem späteren Commit, der nur diese Zeile nachzieht), und startet `server/einrichten.sh`.
2. `einrichten.sh` ist wiederholbar: Pakete, Benutzer, Node und Caddy (festgelegte Versionen mit Prüfsumme),
   Chromium samt Bibliotheken, Verzeichnisse, Dienste, Zeitgeber, Firewall, SSH aus, Auslagerungsdatei.
   **Geheimnisse entstehen dabei auf dem Server** (Abschnitt 7) und werden nie ausgegeben – mit einer Ausnahme:
   Drei Codes erscheinen auf dem Bildschirm der Remotekonsole (Abschnitt 7).
3. Danach hält sich der Server selbst aktuell (Abschnitt 5). Die Statusseite zeigt, wie weit die Einrichtung ist –
   und eine **Installationskennung** (zufällig, je Neuinstallation neu; kein Geheimnis).
4. **Freigabe-Passwort festlegen** (gleich nach der Einrichtung, Schritt 1.P2): Auf
   `https://system.unterricks.de/freigabe/` gibt die Lehrkraft den Systemcode aus der Remotekonsole ein und legt ihr
   Freigabe-Passwort fest. Ab der ersten Minute übernimmt der Server nichts Neues ohne dieses Passwort
   (Abschnitt 5) – eine zweite Neuinstallation ist deshalb nicht nötig.

Rückfall, falls „Benutzerdaten“ nicht greift: „Remotekonsole öffnen“, als Root anmelden, eine Zeile eintippen
(steht in `docs/umbau/abnahme/1.md`). Dieselben Schritte bauen den Server nach einem Totalausfall neu auf; die Daten
kommen dann aus der heruntergeladenen Sicherung (Abschnitt 8).

## 5 Ausrollen ohne SSH (L2, E21)

Der Server liest das öffentliche Repository anonym über HTTPS; auf dem Server liegt **kein** Zugang zu GitHub.

| Was | Quelle | Wer löst es aus |
|---|---|---|
| Anwendung auf test.unterricks.de | Branch `umbau` | jeder Merge nach `umbau` |
| Anwendung auf unterricks.de | Branch `live` | die Lehrkraft: **Freigabe auf dem Server** (unten) |
| **Systemebene** (Einrichtung, Zeitgeber, Caddy, Drucker-Dienst, Sicherung, Umzugs-Werkzeug, Seiten zur Freigabe und Wiederherstellung) | Branch `live` | die Lehrkraft, wie oben |
| Aufträge an die Systemebene (Probe-Umzug, endgültiger Import, Vordertür umschalten, Testdaten auffrischen, Lasttest) | Dateien `server/auftraege/<nummer>-<art>.json` auf `live` | die Lehrkraft, wie oben |

**Warum die Systemebene nur von `live` kommt:** Sitzungen dürfen nach `umbau` mergen. Kämen Skripte mit Systemrechten
automatisch aus `umbau`, wäre jeder dieser Merges ein Root-Zugang zum Server mit den echten Daten. So erreicht Code aus
`umbau` nur den Benutzer der Instanz „test“.

**Freigabe auf dem Server (E29):** Der Branch `live` ist nur ein **Vorschlag**. Der Server holt ihn, übernimmt aber
nichts davon, bevor die Lehrkraft den Stand auf `https://system.unterricks.de/freigabe/` mit ihrem **Freigabe-Passwort**
bestätigt hat. Die Seite gehört zur Systemebene (Code aus dem zuletzt freigegebenen Stand) und zeigt: die Kennung
des wartenden Stands (zwölf Zeichen), ob er die Systemebene ändert, welche Aufträge er enthält (Art und Nummer) und
einen Link zum Vergleich auf GitHub. Die Lehrkraft vergleicht die Kennung mit der aus der Abschlussnachricht der
Sitzung und tippt das Passwort ein. Fehlversuche werden gebremst: je IP wenige je Viertelstunde, dazu eine Obergrenze für alle zusammen. Ist die
Obergrenze erreicht (jemand probiert von vielen Adressen), geht die Freigabe weiter mit Passwort **und** Systemcode
zusammen – niemand kann die Lehrkraft aussperren.

- **Warum nicht eine GitHub-Regel** (so war E21 zuerst gedacht): Sitzungen handeln auf GitHub unter dem Konto der
  Lehrkraft – ein Merge durch eine Sitzung sieht dort aus wie ihrer (am 12.12.2026 an den bisherigen Pull Requests
  geprüft). Eine Regel „nur die Inhaberin“ könnte beide nicht verlässlich unterscheiden. Das Freigabe-Passwort kennt
  nur die Lehrkraft; es steht nirgends im Repository und kommt in keiner Sitzung vor.
- **Wer `live` bewegt:** eine Sitzung, deren Prompt die ausdrückliche Freigabe der Lehrkraft enthält (wie bisher in
  `ARBEITSWEISE.md`). Wirksam wird der Stand erst mit dem Passwort.
- **Nur auf system.unterricks.de:** Die Seiten `/freigabe/` und `/wiederherstellung/` gibt es weder auf
  test.unterricks.de (dort läuft nicht abgenommener Code, der eine täuschend ähnliche Seite zeigen könnte) noch auf
  unterricks.de (dort läuft die Anwendung, die auch Schüler:innen öffnen). Das
  Freigabe-Passwort wird nur auf `https://system.unterricks.de/freigabe/` eingegeben, nirgends sonst.
- **Vergessen:** Mit dem Systemcode lässt sich ein neues Freigabe-Passwort festlegen. Der Systemcode steht nach
  jedem Neustart wieder auf dem Bildschirm der Remotekonsole – dauerhaft, er lässt sich dort nicht abschalten.

**Aufträge:** Ein Auftrag ist eine kleine Datei mit fester Art aus einer festen Liste; der Server führt jede Nummer
genau einmal aus und schreibt das Ergebnis (ohne Inhalte) auf die Statusseite. Freie Befehle gibt es nicht. Jeder
Auftrag nennt die **Installationskennung**, für die er gilt, und ein **Ablaufdatum** – ein neu aufgesetzter Server
führt alte Aufträge also nicht noch einmal aus (sonst überschriebe „endgültiger Import“ nach einer Wiederherstellung
die Daten mit dem alten Stand). Ein Import weigert sich außerdem, ein nicht leeres Ziel zu ersetzen, wenn der Auftrag
das nicht ausdrücklich sagt, und jeder Import-Auftrag nennt das Datum des Vertrags zur Auftragsverarbeitung (R15).

**Ablauf je Instanz:** neuen Stand in ein eigenes Verzeichnis holen → `npm ci --omit=dev --ignore-scripts` → Build mit
der öffentlichen Adresse der Instanz (beides unter einem **eigenen Bau-Benutzer** ohne Zugriff auf Geheimnisse, Daten
und Sicherungen – der Zeitgeber hat Systemrechte, der Code aus `umbau` bekommt sie nie; welche Node-Version läuft,
bestimmt allein `live`) → Probestart unter dem Benutzer der Instanz an einem eigenen Socket und mit einem **leeren Wegwerf-Datenverzeichnis** –
nie mit den Daten der Instanz, es läuft also nie ein zweiter Prozess auf derselben Datenbank (`/api/health`,
Startseite, `version.json`) →
vor dem Umschalten der Instanz „live“ eine Sicherung der Datenbank → Verweis `aktuell` umlegen, Dienst neu starten
(Unterbrechung im Sekundenbereich; offene Live-Verbindungen bauen sich neu auf) → Nachprüfung → bei Fehlschlag zurück
auf den vorigen Stand. Schemaänderungen sind nur additiv (`ensureSchema`), deshalb verträgt der vorige Stand die neue
Datenbank. Die Oberfläche bemerkt den neuen Stand über `version.json` und lädt in einem sicheren Moment neu
(`public/update.js`, unverändert).

**Statusseite** (`/status/`, öffentlich): je Instanz Stand (Commit), Zeitpunkt, „läuft“ oder „zurückgerollt“; letzte
Sicherung und letzter Download (nur Zeitpunkte); letzte Probe-Wiederherstellung; Belegung der Platte in Prozent;
Ablauf des Zertifikats; der Stand, der auf Freigabe wartet;
Ergebnis des letzten Auftrags und Prüfberichte (Zählungen und **eine** Gesamt-Prüfsumme – keine Prüfwerte einzelner
Dateien, mit denen sich nachweisen ließe, dass eine bestimmte Datei gespeichert ist); die Installationskennung; die
öffentlichen Umzugs-Schlüssel mit Fingerabdruck. **Nie:** Inhalte, Namen, Adressen mit Schlüsseln, IP-Adressen, Ausgaben von
Befehlen. Der Inhalt entsteht aus einer festen Liste von Feldern, nicht aus Protokollen.

**Wächter:** Ein zeitgesteuerter Workflow in GitHub Actions ruft alle 30 Minuten `/api/health` und die Statusseite ab –
bis zum Umschalten nur für test.unterricks.de, danach für beide Namen. Bei Ausfall öffnet er ein Issue (ohne Inhalte), bei Erholung schließt er es. Die Lehrkraft stellt das
Repository auf „Issues beobachten“ und bekommt dann eine E-Mail von GitHub (Schritt 1.P1).

## 6 Test- und Live-Instanz (E22)

Beide Instanzen laufen auf demselben Server, getrennt nach Benutzer, Datenverzeichnis, Geheimnissen und Socket.

- **test.unterricks.de** läuft immer mit dem neuesten Stand von `umbau` – auch mit noch nicht abgenommenem Code. Dort
  liegt eine **entschärfte Kopie** der echten Daten (E22, E28). Beim Import nach „test“
  - wird der **Zugang der Lehrkraft nicht übernommen**: Die Testinstanz hat einen eigenen Testzugang mit eigenem
    Passwort, den die Lehrkraft einmal mit dem Einrichtungscode der Testinstanz anlegt und der Auffrischungen übersteht. Grund: Code
    auf „test“ sieht das Passwort, das dort eingetippt wird – mit dem echten käme man auf unterricks.de hinein und an
    die Verbindung zum alten Feibeitsblatt;
  - werden gelöscht: die gespeicherte Verbindung zum alten Feibeitsblatt (`fb_link`), Eltern- und Kollegiums-Zugänge,
    Geräte und Zugänge der Schüler:innen, Sitzungen und vertraute Geräte der Lehrkraft, der Konnektor-Schlüssel,
    Beamer-Kopplungen, KI-Einstellungen samt Schlüsseln, die Sperrliste (`locks`), Podcasts und Papierkorb samt ihren
    Dateien;
  - bekommen alle Sitzungen **neue Sitzungscodes** (mit einem alten Code käme sonst eine Schülerin ohne Passwort
    hinein).

  Suchmaschinen sind ausgesperrt (`X-Robots-Tag`, `robots.txt`). Die Oberfläche zeigt deutlich „Testserver“. Auf dem
  Testserver verbindet die Lehrkraft weder das alte Feibeitsblatt noch den Konnektor ihres echten Claude-Kontos mit
  echten Schlüsseln; auch den OVHcloud-Schlüssel trägt sie dort erst ein, wenn Zähler und Sperre aus Paket 5.H1 gebaut sind (vorher
  wäre der Schaden nicht begrenzt).
- **Maßstab:** Die Kopie auf „test“ ist für jeden lesbar, der Code nach `umbau` bringen kann – eine Sperre für
  ausgehende Verbindungen hülfe nicht, weil solcher Code auch eine Route ergänzen könnte. Deshalb enthält die Kopie
  nur, was für Probe-Umzug und Abnahmen nötig ist, und sie **verfällt**: 30 Tage nach dem Import löscht der Server sie
  (ein neuer Auftrag frischt sie auf).
- **unterricks.de** läuft nur mit dem, was die Lehrkraft auf dem Server freigegeben hat (Abschnitt 5).
- **Auffrischen der Testdaten:** vor dem Umschalten aus dem Altsystem (Auftrag `umzug-probe`), danach als Kopie der
  Instanz „live“ (Auftrag `testdaten-auffrischen`, gebaut in 1.H7) – jeweils als Auftrag über `live`, also nur mit
  Freigabe der Lehrkraft, und immer entschärft.
- **Grenze dieser Trennung:** Wer nach `umbau` schreiben kann, kann Code auf die entschärfte Kopie loslassen (Risiko
  R9). Ab Abschnitt 6 (Schülerkonten) und 7 (Abgaben) entscheidet die jeweilige Klärungsrunde neu, welche Tabellen die
  Kopie noch enthalten darf.

Bis zum Umschalten antwortet unterricks.de mit einer vorläufigen Umleitung auf die heutige Adresse (kein dauerhafter
Statuscode, damit Browser sie sich nicht merken).

## 7 Geheimnisse

| Geheimnis | Entsteht | Liegt | Verlässt den Server? |
|---|---|---|---|
| `SETTINGS_SECRET` (je Instanz eines) | bei der Einrichtung, zufällig | `/etc/unterricks/` | nur in der verschlüsselten Sicherung |
| Zwei Umzugs-Schlüsselpaare (eines signiert die Abfragen an das Altsystem, eines öffnet die wenigen verschlüsselten Werte) | bei der Einrichtung | privater Teil nur auf dem Server; öffentlicher Teil auf der Statusseite und im Altsystem | nein; wird mit Paket 9.H3 gelöscht |
| Wiederherstellungsschlüssel der Sicherung | auf Anforderung der angemeldeten Lehrkraft (nach erneuter Passwort-Eingabe) | der Server behält nur den öffentlichen Teil | **einmalig angezeigt** – die Lehrkraft verwahrt ihn (Passwort-Manager oder Ausdruck) |
| **Freigabe-Passwort** (E29; bestätigt jeden neuen Stand von `live` und die „Probe“ einer Sicherung) | die Lehrkraft legt es auf `https://system.unterricks.de/freigabe/` fest | auf dem Server nur als langsamer Hash, lesbar allein für den Dienst der Freigabe-Seite | nein – nur die Lehrkraft kennt es |
| **Systemcode** (lang; legt das Freigabe-Passwort fest oder neu fest und erlaubt den „Ernstfall“ der Wiederherstellung) | bei der Einrichtung | im Klartext in einer Datei, die nur Root lesen kann (sonst ließe er sich nicht wieder anzeigen); der Dienst der Systemseiten kennt nur den Hash. **Angezeigt nur auf dem Bildschirm der Remotekonsole**, nach jedem Neustart wieder (ein Dienst der Systemebene schreibt ihn dorthin) | nein |
| **Einrichtungscode je Instanz** (`SETUP_CODE`; zwei verschiedene; schützt das Anlegen des Lehrkraft-Zugangs auf einer leeren Instanz) | bei der Einrichtung | in der Umgebungsdatei der jeweiligen Instanz; angezeigt wie der Systemcode | nein. Die Testinstanz kennt nur ihren eigenen Code – er öffnet weder „live“ noch eine Systemseite |
| TLS-Schlüssel | Caddy | Caddy | nein |
| OVHcloud-Schlüssel (E24) | bei OVHcloud | versiegelt in der Datenbank | die Lehrkraft tippt ihn in die Einstellungen von Unterricks |
| Passwort der Lehrkraft | – | nur als Hash (zieht nach „live“ mit um, nie nach „test“ – E28) | – |
| Root-Passwort | IONOS | IONOS-Panel | nur für die Remotekonsole |
| Konnektor-Schlüssel | in den Einstellungen von Unterricks | nur als Hash | einmalig angezeigt |

Nichts davon steht je im Chat, im Repository oder in Actions-Protokollen. Die Einrichtung gibt Geheimnisse nicht aus;
Protokolle des Systems enthalten keine Adressen mit Schlüsseln. Auf dem Server liegt kein Zugang zu GitHub, Cloudflare
oder IONOS.

**Warum ein neues `SETTINGS_SECRET`:** Das alte lässt sich bei Cloudflare nicht auslesen, und kein Hash in der
Datenbank hängt daran. (Im Speicher der Live-Räume schon: Die Kennung, mit der eine offene Umfrage, Sammlung oder
Plenumsrunde ein Gerät wiedererkennt, ist mit dem Geheimnis gebildet – `worker/student.js:480/497/512`. In Runden,
die beim Umschalten noch offen sind, könnte ein Gerät danach ein zweites Mal abstimmen. Deshalb zählt der
Prüfbericht offene Runden, und das Drehbuch lässt die Lehrkraft sie vorher schließen.)
Versiegelt sind nur KI-Schlüssel (ziehen nicht um, E24) und die Anzeige-Kopien der Eltern- und Kollegiums-Links: Diese
öffnet der Export im Altsystem, verschlüsselt sie für den neuen Server, und der Import versiegelt sie neu. Die Links
selbst bleiben gültig (geprüft wird der Hash).

## 8 Sicherung und Wiederherstellung (L7, E23)

- **Täglich nachts** sichert der Server die Instanz „live“ auf die eigene Platte: einen in sich stimmigen Abzug beider
  Datenbanken (Unterricht und Live-Räume) und die Dateien (unveränderte Dateien belegen keinen neuen Platz).
  Aufbewahrung (Festlegung): 14 tägliche und 8 wöchentliche Stände. Zusätzlich vor jedem Ausrollen nach „live“ und vor
  jedem Import.
- **Herunterladen:** In den Einstellungen (nur Lehrkraft) gibt es „Sicherung herunterladen“: eine Datei, auf dem
  Server für den Wiederherstellungsschlüssel verschlüsselt – der Server selbst kann sie danach nicht mehr öffnen. Sie
  enthält Datenbanken, Dateien und das `SETTINGS_SECRET`. Dazu „nur Neues seit dem letzten Download“, damit die Datei
  klein bleibt. Die Datei gehört an einen Ort außerhalb des Servers, den nur die Lehrkraft erreicht.
- **Übungssicherung auf „test“:** Damit sich Herunterladen und Wiederherstellen schon vor dem Umschalten üben
  lassen, gibt es denselben Abschnitt auf test.unterricks.de – mit eigenem Schlüssel, nur auf Knopfdruck (keine
  nächtliche Sicherung, keine Aufbewahrung) und nur mit dem, was auf „test“ ohnehin liegt (entschärfte Kopie). Ein
  Schlüssel der Testinstanz öffnet nie eine Sicherung von „live“.
- **Erinnerung:** Liegt der letzte Download länger als sieben Tage zurück, erinnert die Lehrkraft-Ansicht; ebenso bei
  einer gescheiterten Sicherung.
- **Wiederherstellen** läuft in der Systemebene (Code nur von `live`), **nie** im Prozess einer Instanz und nie über
  die Testinstanz – eine Sicherung enthält unentschärfte Daten und das `SETTINGS_SECRET` von „live“. Eine eigene
  kleine Seite (`https://system.unterricks.de/wiederherstellung/`; „Schlüssel prüfen“ und „Probe“ mit dem
  Freigabe-Passwort, der „Ernstfall“ auf einem frisch eingerichteten Server mit dem Systemcode aus der
  Remotekonsole) bietet: „Schlüssel prüfen“
  (passt der eingegebene Schlüssel zum hinterlegten?), „Probe“ (Datei hochladen, in einen Wegwerf-Bereich
  zurückspielen, Zählungen und Prüfsumme vergleichen, wieder löschen) und „Ernstfall“ (in die leere Instanz „live“).
  Eine hochgeladene Datei gilt als fremde Eingabe – eine Übungssicherung stammt von nicht abgenommenem Code: Sie
  wird unter einem eigenen Benutzer ohne Zugriff auf „live“ geöffnet, Pfade und Größen werden geprüft, die Datenbank
  nur lesend und nach einer Unversehrtheitsprüfung benutzt.
  In die Instanz „test“ wird nie etwas eingespielt.
- **Geübt wird dreifach:** (1) Monatlich spielt der Server die jüngste Sicherung in einen Wegwerf-Bereich zurück;
  das Ergebnis steht auf der Statusseite. (2) In Abnahme 1 und 2 macht die Lehrkraft die „Probe“ mit einer
  heruntergeladenen Datei – einmal auch mit der Kette aus ganzer Sicherung und „nur Neues“. (3) „Schlüssel prüfen“
  zeigt jederzeit, ob der verwahrte Schlüssel noch der richtige ist – sonst fiele ein verlorener Schlüssel erst im
  Ernstfall auf.
- Als „zuletzt heruntergeladen“ zählt ein Download erst, wenn er vollständig übertragen ist.
- Die Sicherungen auf dem Server sind nicht zusätzlich verschlüsselt: Sie liegen auf derselben Platte wie die Daten
  selbst, lesbar nur für die Systemebene. Verschlüsselt wird, was den Server verlässt.
- **Grenzen:** Geht der Server oder seine Platte verloren, fehlt alles seit dem letzten Download (R7). Gelöschte Daten
  leben in den Sicherungen bis zu rund zwei Monate weiter, in heruntergeladenen Dateien so lange, wie die Lehrkraft sie
  aufbewahrt – das gehört in den Datenschutzhinweis (Wunsch 9, Paket 4.H7).

## 9 Daten-Umzug (L4, E26)

**Export im Altsystem** (neue Routen unter `/api/umzug/`, gebaut auf dem Branch des Altsystems – nur mit ausdrücklicher
Freigabe im Prompt von 1.H7 – und nach `umbau` übertragen):

- Nur lesend. Jede Abfrage trägt Zeitstempel und Signatur des neuen Servers (Methode, Pfad und Abfrage-Teil sind
  mitsigniert; wenige Minuten gültig). Der öffentliche Schlüssel dazu steht als Konstante im Code des Altsystems – er
  ist öffentlich. Ohne gültige Signatur gibt es nichts, auch keinen Hinweis, ob es die Route gibt. Die Signatur wird
  **vor jedem Zugriff auf die Datenbank** geprüft; Fehlversuche werden nicht gezählt (eine Signatur lässt sich nicht
  erraten, und jeder gezählte Fremdaufruf wäre ein Schreibvorgang am laufenden System). Die Route trägt ein
  **Ablaufdatum im Code** und antwortet danach nicht mehr – auch wenn 9.H3 sich verzögert.
- `stand`: Zählungen je Tabelle, Zahl und Größe der Dateien, ob das Altsystem eingefroren ist.
- `tabelle/<name>`: seitenweise alle Zeilen aller Tabellen. Ausnahmen: KI-Schlüssel und die Sperrliste (`locks`,
  enthält umkehrbare Prüfwerte von IP-Adressen) werden nicht geliefert; die versiegelten Kopien der Eltern- und Kollegiums-Links werden geöffnet und für den Schlüssel des neuen Servers
  verschlüsselt.
- `dateien` und `datei`: die Liste der Dateiablage (Schlüssel, Größe, Zeit, Prüfwert) und die Dateien selbst als
  unveränderter Datenstrom.
- `raum/<sitzung>`: der ganze Speicher eines Live-Raums (neuer interner Pfad im Raum).
- Rechenzeit: höchstens 10 ms je Anfrage im kostenlosen Tarif – deshalb kleine Seiten und keine Verschlüsselung großer
  Mengen.

**Import auf dem Server** (`server/umzug/`): baut eine neue Datenbank neben der laufenden und tauscht sie erst nach
bestandener Prüfung; lädt Dateien nur, wenn Schlüssel, Größe und Prüfwert nicht schon stimmen (ein zweiter Lauf ist
schnell); lässt sich nach einer Unterbrechung fortsetzen (Tagesgrenze der Anfragen bei Cloudflare, Risiko R6);
versiegelt die geöffneten Werte mit dem neuen `SETTINGS_SECRET`; übernimmt `storage_used` nicht (wird neu berechnet);
entschärft die Kopie, wenn das Ziel „test“ ist (Abschnitt 6); setzt für „live“ die KI-Einstellung auf OVHcloud ohne
Schlüssel (E24) und übernimmt den Konnektor-Schlüssel nicht (er stand in Adressen des Altsystems; die Lehrkraft
erzeugt beim Neuverbinden ohnehin einen neuen).

**Prüfbericht** (auf der Statusseite, ohne Inhalte): je Tabelle Zeilen alt und neu; Dateien nach Zahl, Gesamtgröße und
einer Gesamt-Prüfsumme (geprüft wird jede Datei einzeln, veröffentlicht nur die Summe); Zahl der Live-Räume mit Inhalt; Zahl der Vorkommen der alten Adressen in gespeicherten Texten (nur gezählt –
umgeschrieben wird nichts, die Umleitungen fangen sie auf); Dauer und Zahl der Anfragen. „Ohne Abweichung“ heißt: alle
Zählungen gleich, alle Dateien geprüft, kein Fehler.

Beliebig oft probbar; jeder Lauf ist ein Auftrag über `live`. Während eines Probe-Laufs läuft das Altsystem weiter –
kleine Abweichungen durch gleichzeitige Änderungen zeigt der Bericht als solche. Der endgültige Lauf geschieht bei
eingefrorenem Altsystem.

**Was nicht umzieht**, weil es im Browser liegt (je Herkunft): die Anmeldung der Lehrkraft und „vertrautes Gerät“
(neu anmelden), Geräte der Schüler:innen (Sitzungscode neu eingeben), Argumente der Schüler-Wippen, Zwischenstände von
Selbstlern-Phasen und Umfragen im Browser, der Schlüssel zur Verbindung mit dem alten Feibeitsblatt (die Lehrkraft
richtet die Verbindung einmal neu ein) und noch nicht gesicherte Einheiten im Browser (`unterricks-einheiten`). Das
Drehbuch nennt, was davor zu tun ist. Das Umschalten liegt in den Ferien.

## 10 Umschalten und alte Adressen (L5, E25, E26)

Das genaue Drehbuch schreibt Paket 1.H8 (`docs/umbau/DREHBUCH.md`); der Termin steht noch nicht fest (F5). Gerüst:

1. Vorher: Abnahme 1 bestanden, jüngster Probe-Umzug ohne Abweichung, offene Umfragen, Sammlungen und
   Plenumsrunden im Altsystem geschlossen (Abschnitt 7, letzter Absatz).
2. **Altsystem einfrieren** (Änderung am Altsystem, nur mit Freigabe im Prompt von 2.H1): `/api/*` antwortet mit einer
   klaren Meldung „Unterricks ist umgezogen“, nur `/api/umzug/*` bleibt; `/mcp*` meldet dem Konnektor die neue Adresse.
3. **Endgültiger Import** nach „live“ (Auftrag über `live`, Freigabe der Lehrkraft), Prüfbericht ohne Abweichung.
4. **Vordertür umschalten** (Auftrag über `live`, Freigabe der Lehrkraft): unterricks.de liefert die Instanz „live“ aus.
5. **Alte Adressen leiten um:** Der alte Worker antwortet auf alles außer `/api/umzug/*`, `/api/*` und `/mcp*` mit
   einer Umleitung auf `https://unterricks.de` samt Pfad und Abfrage-Teil – **vorläufig** (Browser merken sie sich
   nicht), solange der Rückweg offen ist, und erst nach bestandener Abnahme 2 **dauerhaft**. `/mcp/<Schlüssel>` wird
   nie umgeleitet (kein Geheimnis in eine Umleitung). Den #-Teil (Eltern- und Kollegiums-Links,
   Schüler-Links) behält der Browser von selbst. GitHub Pages liefert eine kleine Seite, die samt Pfad und #-Teil
   weiterleitet (mit sichtbarem Link für Browser ohne JavaScript – der #-Teil geht dort verloren, das sagt die Seite).
6. **Am PC:** Konnektor in claude.ai entfernen und mit einem neuen Schlüssel von unterricks.de neu verbinden;
   OVHcloud-Schlüssel eintragen (E24); Verbindung zum alten Feibeitsblatt neu einrichten; Abnahme 2.
7. **2.H2:** Im alten Feibeitsblatt kommt `https://unterricks.de` an die erste Stelle der erlaubten Adressen; die
   beiden alten bleiben (E25).

**Rückweg** (Festlegung): Bis zum Abschluss von Abnahme 2 lässt sich zurückschalten – Vordertür zurück auf die
Umleitung zur alten Adresse, Altsystem auf den Stand vor dem Einfrieren. Was bis dahin auf unterricks.de neu
entstanden ist, ginge dabei verloren; deshalb entscheidet die Lehrkraft am Umschalttag. Danach gilt: Fehler werden auf
dem neuen Server behoben. Das Altsystem bleibt eingefroren stehen, bis Paket 9.H3 es frühestens vier Wochen später
stilllegt.

**DNS** (Schritt 0.P4): A-Einträge für `@`, `www`, `test` und `system` auf 87.106.167.184. Die **AAAA-Einträge müssen weg** –
der Server hat keine IPv6-Adresse, und der heutige AAAA-Eintrag zeigt auf eine IONOS-Platzhalterseite; damit schlüge
die Ausstellung der Zertifikate fehl und Geräte mit IPv6 landeten auf der falschen Seite. Die MX-Einträge bleiben.
`system` ist der eigene Name der Systemseiten (Abschnitte 4.1 und 5); weitere Namen braucht der Umzug nicht.

**HSTS:** zunächst kurz (ein Tag), nach Abnahme 2 lang; ohne `includeSubDomains` und ohne Vorab-Liste.

## 11 Betrieb

- **Nachtfenster** (Festlegung): 01:00–05:00 Uhr Ortszeit. Darin laufen Sicherung, nächtliche Aufträge der Liste,
  Aufräumen, Probe-Wiederherstellung und Neustarts nach Sicherheits-Updates.
- **Auftragsliste (L6):** eine Tabelle der Laufzeit mit Art, Zeitpunkt („sofort“ oder „nachts“), Zustand und
  Versuchen; ein Auftrag zur Zeit; übersteht einen Neustart. Erste Aufträge: `scheduled` (nachts) und das Nachdrucken
  ausstehender PDF-Dateien. Spätere Pakete hängen sich ein (Wochen-Auswertung, Wunsch 11).
- **Meldungen an die Lehrkraft:** Hinweis in der Lehrkraft-Ansicht bei gescheiterter Sicherung, Download älter als
  sieben Tage, Platte über 80 %, zurückgerolltem Stand; dazu Statusseite und Wächter (Abschnitt 5). E-Mail vom Server
  gibt es vorerst nicht.
- **Protokolle:** nur die des Systems, 14 Tage, ohne Adressen und ohne Inhalte.
- **Regelmäßig am PC:** einmal in der Woche „Sicherung herunterladen“; bei einer E-Mail des Wächters die Statusseite
  ansehen.
- **Wenn nichts mehr geht:** Remotekonsole → Neustart; sonst „Image neu installieren“ (Abschnitt 4.3) und die
  Sicherung wiederherstellen (Abschnitt 8).

## 12 Risiken – und wie wir sie prüfen

| Nr. | Risiko | Wie wir es prüfen oder begrenzen | Paket |
|---|---|---|---|
| R1 | `node:sqlite` ist in Node 22 experimentell | Node-Version genau festgelegt; aller Zugriff hinter dem Adapter; Adapter-Tests und volle E2E-Suite | 1.H2, 1.H5 |
| R2 | D1 verhält sich anders als SQLite hinter dem Adapter (Stapel, Fehlertexte, Zahlen) | Vertrags-Tests des Adapters, darunter „Stapel scheitert → nichts geschrieben“; `fake-d1` bekommt dasselbe Verhalten | 1.H2 |
| R3 | Live-Raum ohne die Garantien von Cloudflare (Reihenfolge, Schlafen, Wecker) | Warteschlange je Raum; Tests mit gleichzeitigen Stimmen; Neustart mitten in einer offenen Umfrage; die Live-Schritte der E2E-Suite | 1.H3 |
| R4 | Chromium auf Ubuntu 26.04: Start, Sandbox, 2 GB RAM | `GET /api/health/pdf` auf dem Server; fünf Drucke hintereinander während einer Live-Präsentation; ohne Sandbox wird nicht gedruckt | 1.H4, 1.H6, 1.H8 |
| R5 | Ein Kern: Ausrollen oder Druck bremst den Unterricht | niedrige Priorität für Ausrollen und „test“; Messung beim Probe-Umzug; nach „live“ rollt nur die Freigabe der Lehrkraft aus | 1.H6, 1.H8 |
| R6 | Grenzen des kostenlosen Workers beim Export (10 ms Rechenzeit, 100 000 Anfragen am Tag) | kleine Seiten, fortsetzbarer und sparsamer Import; `stand` nennt vorab die Zahl der Dateien; Messung im ersten Probe-Lauf | 1.H7, 1.H8 |
| R7 | Datenverlust zwischen zwei Downloads der Sicherung | wöchentliche Erinnerung, Zeitpunkt auf der Statusseite; Vormerkung V2 (vor Schülerkonten neu entscheiden) | 1.H6 |
| R8 | Gekaperter GitHub-Zugang oder fehlgeleitete Sitzung bringt Code auf den Server | Freigabe-Passwort auf dem Server (E29): ohne es wird kein Stand von `live` wirksam; Systemebene nur von `live`; Zwei-Faktor-Anmeldung bei GitHub (1.P1); festgelegte Abhängigkeiten ohne Installations-Skripte. Test: ein bewegter `live` ohne Freigabe ändert nichts | 1.H6 |
| R9 | Nicht abgenommener Code läuft auf „test“ mit einer Kopie echter Daten – lesbar für jeden, der Code nach `umbau` bringen kann | Kopie entschärft und verfällt nach 30 Tagen; eigener Testzugang statt des echten Passworts (E28); eigener Benutzer, der „live“ weder lesen noch erreichen kann; ab Abschnitt 6 neu entscheiden | 1.H6, 1.H7 |
| R10 | DNS und Zertifikate (AAAA-Eintrag, Reihenfolge, Grenzen von Let's Encrypt) | Statusseite zeigt Zertifikate; Einrichtung fordert Zertifikate erst an, wenn der Name auf den Server zeigt | 1.H6 |
| R11 | Wechsel der Herkunft: Browser-Daten weg, Übergabe ans alte Feibeitsblatt | Liste im Drehbuch; Umschalten in den Ferien; Abnahme 2 prüft Eltern-Link, Schüler-Zugang, Feibeitsblatt | 1.H8, 2.H1, 2.H2 |
| R12 | Statusseite oder Protokolle verraten etwas | feste Feldliste statt Protokoll-Auszug; Test: kein Schlüssel, keine Adresse mit Schlüssel, keine IP in der Ausgabe | 1.H6 |
| R13 | Zurückrollen nach einer Schemaänderung | Schema nur additiv; Sicherung vor jedem Ausrollen nach „live“ | 1.H6 |
| R14 | Node 22 wird ab April 2027 nicht mehr gepflegt | Wechsel auf die nächste LTS-Version spätestens in 9.H2 | 9.H2 |
| R15 | Echte Daten auf dem Server ohne Vertrag zur Auftragsverarbeitung (gilt schon für den Probe-Umzug) | Schritt 1.P1 vor dem ersten Import; jeder Import-Auftrag nennt das Datum des Vertrags | 1.P1, 1.H7 |
| R16 | Zeit: Termin offen (F5), Bau ab 18.12., Unterricht ab 13.01. | Tor 1 als Haltepunkt; das Altsystem bleibt bis zum Umschalten unberührt; ohne Tor 1 kein Umschalten | PLAN |
| R17 | Platte läuft voll (zwei Kopien, Sicherungen) | Budget in 4.2, Warnung ab 80 %, „test“ weicht zuerst | 1.H6 |
| R18 | Gefälschte IP-Kopfzeile hebelt die Sperren aus | Laufzeit überschreibt die Kopfzeile immer; Test mit gefälschtem Wert | 1.H2 |
| R19 | Einrichtung schlägt fehl, und niemand sieht warum (kein SSH) | Statusseite nennt den Schritt der Einrichtung; `einrichten.sh` wird vorab in einem Ubuntu-26.04-Container geprüft; Rückfall Remotekonsole | 1.H6 |
| R20 | Bösartiges HTML im Druck liest Dateien oder ruft Adressen auf | doppelte Abschottung (3.2); Test mit `@import`, `url(http…)`, `file:`-Verweisen | 1.H4 |
| R21 | Der Export im Altsystem öffnet eine neue Tür zu allen Daten | nur signierte Abfragen, nur lesend, Signatur vor jedem Datenbankzugriff, Ablaufdatum im Code; der Fingerabdruck im Diff muss dem auf der Statusseite gleichen; `sicherheit` liest den Diff | 1.H7 |
| R22 | Dienste auf demselben Rechner erreichen einander (Testinstanz → Live-Instanz, Drucker, Caddy-Verwaltung) | Unix-Sockets mit Dateirechten, Regeln je Benutzer, Caddy-Verwaltung aus; Test: als Benutzer der Testinstanz scheitert jede dieser Verbindungen | 1.H6 |
| R23 | Die erste Installation läuft mit Systemrechten, bevor es ein Freigabe-Passwort gibt; das Passwort wird abgefischt | die Datei „Benutzerdaten“ nennt den Stand fest; die Statusseite zeigt ihn; ab dann gilt die Freigabe. Die Systemseiten haben einen eigenen Namen (weder Anwendung noch Testinstanz können sie mitlesen); die Lehrkraft tippt die Adresse selbst | 1.H6, 1.P2 |
| R24 | Ein neu aufgesetzter Server führt alte Aufträge erneut aus | Installationskennung und Ablaufdatum je Auftrag; Import ersetzt kein nicht leeres Ziel ohne ausdrückliches Feld | 1.H6, 1.H7 |
| R25 | Konten bei IONOS und GitHub sind die Wurzel des Vertrauens (Remotekonsole, Neuinstallation, `live`) | Zwei-Faktor-Anmeldung bei beiden (1.P1) | 1.P1 |
| R26 | Mehrfache Neuinstallation stößt an die Grenze von Let’s Encrypt (höchstens fünf gleiche Zertifikate je Woche) | Neuinstallationen zählen (1.H6 nennt die Zahl); Caddy weicht von selbst auf einen zweiten Aussteller aus; notfalls eine Woche warten | 1.H6 |

## 13 Was sich am Produktcode ändert – und was nicht

Unverändert bleiben alle Routen, das Datenbankschema, die Oberfläche und ihre Wortlaute, die Anmeldung, der Konnektor
und die Anbindung des alten Feibeitsblatts. Geändert wird nur:

| Stelle | Änderung | Paket |
|---|---|---|
| `public/shared.js` (`PUBLIC_URL`), Build | öffentliche Adresse je Instanz einstellbar | 1.H2 |
| `test/unit/fake-d1.mjs` | Stapel als Transaktion, wie der echte Adapter | 1.H2 |
| `worker/ai.js`, Einstellungsseite KI | Anbieter `cloudflare` entfällt | 1.H4 |
| `worker/render.js`, Anzeige des Druck-Verbrauchs, Speicher-Erklärung (`public/storagefoot.js`) | Tageskontingent und Cloudflare-Hinweise entfallen | 1.H4 |
| `worker/index.js` (Fehlertext „Tageskontingent“ bei Datenbankfehlern) | Text passt zum eigenen Server | 1.H2 |
| Einstellungen der Lehrkraft | Abschnitt „Sicherung“ (Schlüssel erzeugen, herunterladen), Hinweise, Kennzeichnung „Testserver“ | 1.H6 |
| Altsystem: `/api/umzug/*`, interner Pfad im Live-Raum | Export | 1.H7 |
| Altsystem: Einfrieren und Umleiten; Umleitungs-Seite für GitHub Pages | Umschalten | 2.H1 |
| altes Feibeitsblatt: `UNTERRICKS_ORIGINS` und der zugehörige Test | eine Adresse mehr | 2.H2 |

Nach Paket 1.H5 läuft die E2E-Suite gegen die Node-Laufzeit; `wrangler` bleibt bis zum Aufräumen (9.H2) im Repository,
wird auf `umbau` aber nicht mehr geprüft.

## 14 Offen

- **F5 – Termin des Umschaltens:** von der Lehrkraft vertagt. Das Fenster aus E2 in der Fassung von E30 gilt (nach
  Unterrichtsschluss am 18.12.2026 bis spätestens 06.01.2027); den Termin nennt sie im Prompt
  von 2.H1. Kein Paket von Abschnitt 1 wartet darauf.
- **Datenschutzhinweis:** Unterricks hat heute keinen eigenen Datenschutzhinweis; er entsteht mit Wunsch 9 (Paket
  4.H7) und muss dann IONOS, OVHcloud, die Sicherungen, die Testkopie und – bis 9.H3 – den Altbestand bei Cloudflare
  nennen. Wer datenschutzrechtlich verantwortlich ist, gehört zur Klärung mit der Schule (E6, E18). Bis dahin ändert
  der Umzug an dieser Lage nichts; die Lehrkraft entscheidet, ob ihr das für das Umschalten genügt (Frage im Drehbuch).
- **Zugriff der Sitzungen auf die Statusseite:** Sitzungen, die den Server in Betrieb nehmen (1.H6 Teil B, 1.H8,
  2.H1), müssen `test.unterricks.de` und `unterricks.de` abrufen dürfen; die Sitzung schlägt die Freigabe der beiden
  Namen in ihrer Umgebung vor.

## 15 Gegenlesen durch den Agenten `sicherheit`

Der Agent hat die erste Fassung dieses Zielbilds am 12.12.2026 gelesen (Konzept, kein Code). Die Grundlinie –
Systemebene nur von `live`, Geheimnisse entstehen auf dem Server, kein Zugriffsprotokoll – hielt er für tragfähig. Alle
„Muss“-Befunde sind eingearbeitet:

| Befund | Wo behoben |
|---|---|
| Auf „test“ sähe nicht abgenommener Code das echte Passwort; damit ließen sich unterricks.de und die Verbindung zum alten Feibeitsblatt öffnen | eigener Testzugang, `fb_link` gelöscht – Entscheidung der Lehrkraft E28; Abschnitt 6 |
| 127.0.0.1 ist keine Grenze: Testinstanz erreichte Live-Instanz, Drucker und Caddy-Verwaltung, könnte die IP-Kopfzeile fälschen | Unix-Sockets, Regeln je Benutzer, Verwaltung aus; Abschnitte 3 und 4.1, R22 |
| Build und Probestart mit Systemrechten wären ein Root-Zugang für jeden Merge nach `umbau` | eigener Bau-Benutzer; Abschnitt 5 |
| Was vor dem Schutz von `live` als Root lief, bliebe bestehen | hinfällig: Von der ersten Minute an gilt die Freigabe auf dem Server (E29); die Installation nimmt einen fest genannten Stand; Abschnitte 4.3 und 5, R23 |
| Ein neu aufgesetzter Server führte „endgültiger Import“ erneut aus | Installationskennung und Ablaufdatum; Abschnitt 5, R24 |
| Wiederherstellung auf „test“ brächte Schlüssel, `SETTINGS_SECRET` und unentschärfte Daten in nicht abgenommenen Code | Wiederherstellung nur in der Systemebene, „Probe“ in einen Wegwerf-Bereich; Abschnitt 8 |
| Ohne `SETUP_CODE` könnte jede:r auf einer leeren Instanz den Lehrkraft-Zugang anlegen | Pflicht; Abschnitt 3 |
| Dauerhafte Umleitung vor Abnahme 2 verträgt sich nicht mit dem Rückweg | erst vorläufig, dann dauerhaft; `/mcp` nie; Abschnitt 10 |

Von den „Sollte“-Befunden übernommen: Der Drucker erzwingt „JavaScript aus“ und die Anfragesperre selbst, Chromium
ohne jedes Netz, je Instanz ein Drucker (3.2) · Sperrliste, Podcasts, Papierkorb und alte Sitzungscodes nicht in der
Testkopie, Verfall nach 30 Tagen, der Maßstab „lesbar für alle mit Schreibrecht auf `umbau`“ (6) · zwei
Umzugs-Schlüsselpaare, Signatur vor dem Datenbankzugriff, kein Zählen von Fehlversuchen im Altsystem, Ablaufdatum der
Route, Vergleich des Fingerabdrucks (9, R21) · Fehlerprotokoll von Caddy ohne Adresse und IP (4.1) · „zuletzt
heruntergeladen“ erst nach vollständiger Übertragung, Kette „nur Neues“ in der Abnahme, „Schlüssel prüfen“ (8) ·
öffentlich nur eine Gesamt-Prüfsumme (5, 9) · Datum des Vertrags zur Auftragsverarbeitung in jedem Import-Auftrag
(5, R15) · Zwei-Faktor-Anmeldung auch bei IONOS (R25).

Bewusst **nicht** übernommen: Der Speicher der Live-Räume bleibt in der Testkopie (sonst ließe sich der Umzug der
Tafelbilder dort nicht abnehmen); der Einwand ist mit dem Maßstab und dem Verfall in Abschnitt 6 beantwortet.

Offen geblieben (nicht Sache des Zielbilds): der Datenschutzhinweis vor dem Umschalten und die Frage der
Verantwortlichkeit – Abschnitt 14.

**Nachtrag nach dem Gegenlesen durch `pruefer`** (12.12.2026): (1) Der Einrichtungscode war zugleich `SETUP_CODE`
der Testinstanz und Schlüssel zur Wiederherstellung – nicht abgenommener Code hätte ihn lesen können. Jetzt gibt es
getrennte Codes (Abschnitt 7). (2) Sitzungen handeln auf GitHub unter dem Konto der Lehrkraft; die geplante
GitHub-Regel für `live` hätte sie nicht verlässlich ausgesperrt. Die Lehrkraft hat sich für das Freigabe-Passwort auf
dem Server entschieden (E29, Abschnitt 5). (3) Die Aussage „kein Hash hängt am `SETTINGS_SECRET`“ galt nicht für den
Speicher der Live-Räume (Abschnitt 7). `sicherheit` liest die geänderte Fassung mit dem Diff von 1.H6 erneut.

Der Agent hat nicht geprüft: die GitHub-Einstellungen selbst, das Verhalten des IONOS-Panels, den Inhalt des
Raum-Speichers und das Verhalten von Caddy auf dem Server. Jeder Diff der Pakete 1.H6, 1.H7 und 2.H1 geht erneut an ihn.
