# Fahrplan des Umbaus

Die Abschnitte bauen aufeinander auf. **Alles in einem Abschnitt muss erledigt sein, bevor der nächste beginnt**; jeder
Abschnitt endet mit einem Tor. In eckigen Klammern steht das Modell der Hauptsitzung. Den Stand eines Pakets zeigt der Kopf
seiner Paketdatei (`pakete/<Abschnitt>-<Kennung>.md`, z. B. `pakete/1-H2.md`) – diese Datei hier nennt nur die Reihenfolge.

Kennungen: `H` = Sitzung mit Claude Code (läuft im Hintergrund, vom Handy anstoßbar) · `P` = Schritt am PC (Chrome mit
Claude-Erweiterung) · `F` = Freigabe-Sitzung nach der Abnahme der Lehrkraft · „nur ich“ = erledigt die Lehrkraft allein.

Die Tore der Abschnitte 0–2 hat die Klärungsrunde 1.H1 am 12.12.2026 festgelegt. Ab Abschnitt 3 ist das Tor immer die
Abnahme der Lehrkraft am Testserver mit anschließender Freigabe-Sitzung (`<n>.F`); was über den Konnektor läuft, prüft sie
erst danach auf unterricks.de (ZIELBILD 6). Die Freigabe-Sitzung bringt den Stand nach
`live`; ausgerollt wird er erst, wenn die Lehrkraft ihn auf `https://system.unterricks.de/freigabe/` mit ihrem
Freigabe-Passwort bestätigt (E21, E29). Wie der Server gebaut ist, steht in
`ZIELBILD.md`. Später sollen auf dem Server weitere Anwendungen der Lehrkraft in einer von Unterricks getrennten
Umgebung laufen; der Umbau berücksichtigt das, baut dafür aber nichts (E32).

Zeitfenster (E2, E30): Abschnitt 0 ab 11.12.2026 · Hauptphase ab 18.12.2026 · Umschalten zwischen Unterrichtsschluss am
18.12.2026 und dem 06.01.2027 · Ziel 10.01.2027 · Unterricht wieder ab 13.01.2027.

**Stand:** Seit dem 28.12.2026 ist unterricks.de das laufende System (2.H1; Abnahme 2 am selben Tag bestanden, der Punkt
zum alten Feibeitsblatt nach 2.H2 ebenfalls). Der Branch des Altsystems (`ccr-a0b9567a-04ain7`) bleibt eingefroren und
leitet nur noch um.

Abschnitt 3 ist seit dem 30.12.2026 abgeschlossen. Teil A der Abnahme (`abnahme/3.md`, Punkte 1 bis 31) hat die Lehrkraft
an diesem Tag auf test.unterricks.de bestanden. Nur Punkt 27 („Während einer Sitzung“) ist „unklar“, weil er sich in den
Ferien nicht prüfen lässt; sie sieht ihn am 13.01.2027 im Unterricht nach. Seit demselben Tag läuft der Stand
`5add8707a0f2` auf unterricks.de, Teil B (Punkte 32 bis 38) ist dort bestanden und Tor 3 erreicht.

## 0 Vorab und Fundament (darf vor dem 18.12. laufen)

| Kennung | Inhalt | Modell |
|---|---|---|
| 0.H0 | Probelauf vom Handy (erledigt: `create_session` und `request_credential` sind vorhanden) | sonnet |
| 0.H1 | Fundament: Branch `umbau`, CLAUDE.md, `docs/umbau/`, Agenten, Paketdatei 0-H2, Gerüste für Abschnitt 1 | fable |
| 0.H2 | Test-Werkzeug: E2E-Schrittfilter, knappe Testausgabe, CI mit Unit und E2E bei jedem PR gegen `umbau`, Cloud-Umgebung mit Setup-Skript | sonnet |
| 0.H3 | Einseiter für die Schule (Datenschutz-Klärung) | sonnet |
| 0.H4 | KI-Recherche und Modellvorschlag für Wunsch 13; schreibt danach die Pakete 5-H1 und 5-H2 | opus |
| 0.H5 | Entscheidung nachtragen (E11): KI-Dienst statt IONOS AI Model Hub, Favorit OVHcloud AI Endpoints; nur Dokumente | sonnet |

Am PC (`0.P…`): 0.P1 Standard-Branch auf `umbau` · 0.P2 IONOS-Steckbrief (erledigt, E19) · 0.P3 KI-Verbrauch der
Vergangenheit ablesen · 0.P4 DNS-Einträge für unterricks.de: A-Einträge für `@`, `www`, `test` und `system` auf 87.106.167.184, **die
AAAA-Einträge löschen** (der Server hat keine IPv6-Adresse), MX-Einträge lassen · 0.P5 Zugang zum KI-Dienst (OVHcloud AI
Endpoints) · 0.P6 Absender-Postfach noreply@unterricks.de.
Nur ich: Geräte einrichten · Datenschutz-Klärung mit der Schule anstoßen · KI-Schlüssel bereitlegen.

**Tor 0:** `umbau` ist Standard-Branch, CI läuft bei PRs gegen `umbau`, der IONOS-Steckbrief liegt vor (E19), die
DNS-Einträge aus 0.P4 zeigen auf den Server.

## 1 Neuer Server

| Kennung | Inhalt | Modell |
|---|---|---|
| 1.H1 | Klärung und Zielbild (prüft die Leitplanken L1–L7, beantwortet F1–F6, füllt die Paketdateien 1-H2 … 1-H8) | fable |
| 1.H2 | Laufzeit I: Datenbank, Dateien, statische Auslieferung, Serverstart | opus |
| 1.H3 | Laufzeit II: Live-Raum, Zeitgeber | opus |
| 1.H4 | PDF-Druck und KI-Anbieter ohne Cloudflare-Bindungen, Auftragsliste sofort/nachts | sonnet |
| 1.H5 | Komplette E2E-Suite auf der neuen Laufzeit grün | sonnet |
| 1.H6 | Server-Einrichtung, Ausrollen, Statusseite, Wächter, Sicherung – Teil A baut, Teil B nimmt nach 1.P2 in Betrieb | opus |
| 1.H6C | Sockets der Instanzen von systemd (Socket-Aktivierung, Ordner gehört root; E31) – vor den echten Daten, damit test nie über Caddy oder das Ausrollen an „live“ gelangt | opus |
| 1.H7 | Daten-Umzug: Export, Import, Prüfbericht | opus |
| 1.H8 | Probe-Umzug und Drehbuch fürs Umschalten | opus |
| 1.H8B | Korrekturen vor dem Umschalten: Anzeigen der Status- und Freigabe-Seite, Aufräumen im Umzug, Spiegel des Altsystems 28 statt 14 Tage (E34) | opus |

Am PC (`1.P…`), Anleitung je Schritt in `abnahme/1.md`:

| Kennung | Inhalt | Wann |
|---|---|---|
| 1.P1 | IONOS: Vertrag zur Auftragsverarbeitung abschließen; Firewall-Richtlinie auf die Ports 80 und 443 beschränken (E20). IONOS und GitHub: Zwei-Faktor-Anmeldung prüfen bzw. einschalten; GitHub-Repository auf „Issues beobachten“ stellen (Wächter) | jederzeit, spätestens vor 1.P2 |
| 1.P2 | IONOS „Image neu installieren“: Ubuntu 26.04, „Benutzerdaten“ aus `server/benutzerdaten.yaml` (E19). Gleich danach auf `https://system.unterricks.de/freigabe/` mit dem Systemcode aus der Remotekonsole das **Freigabe-Passwort** festlegen (E29) | nach 1.H6 Teil A |
| 1.P3 | Stände freigeben, die 1.H6 Teil B, 1.H6C und 1.H8B vorlegen: Kennung auf `https://system.unterricks.de/freigabe/` mit der aus der Abschlussnachricht vergleichen, Freigabe-Passwort eintippen | immer wenn eine Sitzung darum bittet |
| 1.P4 | Probe-Umzug freigeben (wie 1.P3; der Stand enthält den Auftrag „Probe-Umzug“) | in 1.H8 |
| 1.P5 | Abnahme 1 am Testserver (`abnahme/1.md`) – dabei einmal den Testzugang anlegen (E28) | nach 1.H8 |

**Tor 1:** test.unterricks.de läuft mit einer entschärften Probe-Kopie der Daten (E22), der Prüfbericht ist ohne
Abweichung, eine heruntergeladene Übungssicherung hat die „Probe“ auf der Seite zur Wiederherstellung bestanden, das
Freigabe-Passwort ist festgelegt,
das Drehbuch steht, und die Lehrkraft hat Abnahme 1 bestanden gemeldet.

## 2 Umschalten

| Kennung | Inhalt | Modell |
|---|---|---|
| 2.H1 | Umschalten nach Drehbuch (nur mit ausdrücklicher Freigabe im Prompt) | opus |
| 2.H2 | Altes Feibeitsblatt: unterricks.de als Unterricks-Adresse erlauben (E25; nur mit ausdrücklicher Freigabe im Prompt) | sonnet |

Am PC (`2.P…`), Anleitung in `DREHBUCH.md` (schreibt 1.H8) und `abnahme/2.md`:

| Kennung | Inhalt | Wann |
|---|---|---|
| 2.P1 | Termin nennen (F5 ist vertagt) und 2.H1 mit der ausdrücklichen Freigabe starten | nach Tor 1 |
| 2.P2 | Am Umschalttag die vorgelegten Stände auf `https://system.unterricks.de/freigabe/` bestätigen (endgültiger Import, Vordertür) | in 2.H1 |
| 2.P3 | Konnektor in claude.ai neu verbinden; OVHcloud-Schlüssel eintragen (E24); Verbindung zum alten Feibeitsblatt neu einrichten; Wiederherstellungsschlüssel erzeugen und erste Sicherung herunterladen (E23) | in 2.H1 |
| 2.P4 | Abnahme 2 auf unterricks.de (`abnahme/2.md`) | nach 2.H1 und 2.H2 |

**Tor 2:** unterricks.de ist das laufende System, die alten Adressen leiten samt Pfad und #-Teil um, der Konnektor ist
neu verbunden, die erste Sicherung ist heruntergeladen, und die Lehrkraft hat Abnahme 2 bestanden gemeldet.

## 3 Klassen, Einheiten, Startseite

Alle vier Pakete bauen auf einem gemeinsamen Datenmodell auf (`DATENMODELL.md`); daher die Reihenfolge der Wünsche 2, 8, 4
und 1.

| Kennung | Inhalt | Modell |
|---|---|---|
| 3.H1 | Klärung und Datenmodell | opus |
| 3.H2 | Wunsch 2 samt gemeinsamem Datenmodell (Klassen/Kurse, Sitzungsdatum, laufende Nummer, Kompetenzfeld, Stundenplan mit Gültigkeit und A-/B-Wochen) – Teil A Datenmodell, Teil B Seiten; dazu zwei Wartestellen im E2E-Schritt `timer` (E45) | opus |
| 3.H3 | Wunsch 8 (Kompetenz je Sitzung); vorab als eigener kleiner Pull Request: liegen gebliebene Ordner auf der Statusseite melden (E45) | sonnet |
| 3.H4 | Wunsch 4 (Stundenplan ab Datum ändern) – Teil A; bei jedem Ausfall nachfragen (E39) – Teil B | opus |
| 3.H5 | Wunsch 1 (Startseite: Kalender, Liste, Druck- und Rucksack-Knopf) | sonnet |
| 3.F | Abnahme am Testserver (`abnahme/3.md`, Teil A), danach Freigabe-Sitzung, danach Teil B auf unterricks.de | – |

**Tor 3:** Die Lehrkraft hat Teil A bestanden gemeldet, der Stand läuft auf unterricks.de, und dort ist auch Teil B
bestanden: Eine Probe-Einheit über den Konnektor hat in jeder Sitzung Datum, Nummer und Kompetenz.

## 4 Unterricht

| Kennung | Inhalt | Modell |
|---|---|---|
| 4.H1 | Klärung | opus |
| 4.H2 | Wunsch 6 (Fenster nach „Bis hier gezeigt“) | sonnet |
| 4.H3 | Wunsch 7 (Schüler- und Elternansicht ausprobieren) | sonnet |
| 4.H4 | Wunsch 12 (Argumentationswippe im Plenum zeigen) | sonnet |
| 4.H5 | Wunsch 5 (Selbstlern-Unterricht) | opus |
| 4.H6 | Wunsch 3 (Podcast) | sonnet |
| 4.H7 | Wunsch 9 (Datenschutz und Impressum) | sonnet |
| 4.F | Abnahme am Testserver (`abnahme/4.md`, Teil A), danach Freigabe-Sitzung, danach Teil B auf unterricks.de | – |

**Tor 4:** Die Lehrkraft hat Teil A bestanden gemeldet, der Stand läuft auf unterricks.de, und dort ist auch Teil B
bestanden (Punkt 34 folgt in der ersten Unterrichtsstunde): Eine Probe-Sitzung ist über den Konnektor zum
Selbstlern-Unterricht mit Folien an jeder Station geworden, und im Impressum stehen die Angaben der Lehrkraft.

Die KI-Entscheidung der Lehrkraft aus 0.H4 steht schon fest (E12–E18).

## 5 KI über OVHcloud (Wunsch 13, E11–E18)

| Kennung | Inhalt | Modell |
|---|---|---|
| 5.H1 | Anbindung OVHcloud, Zuteilung je Aufgabe, Kostenzähler in Euro, 20-€-Sperre, Ausweich-KI | opus |
| 5.H2 | Qualitätsvergleich an festen Beispielen | sonnet |
| 5.F | Abnahme am Testserver, danach Freigabe-Sitzung | – |

## 6 Schülerkonten (Wunsch 10, Kern)

| Kennung | Inhalt | Modell |
|---|---|---|
| 6.H1 | Klärung und Sicherheitskonzept | fable |
| 6.H2 | Konto-Kern | opus |
| 6.H3 | „Unterricks-Sitzungen“, Menü, Kurs-Zuordnung | sonnet |
| 6.H4 | Datenschutztexte, Löschfristen | sonnet |
| 6.F | Abnahme am Testserver, danach Freigabe-Sitzung (der Schalter bleibt aus bis zur Datenschutz-Klärung, E6) | – |

## 7 Unterricks-Feibeitsblatt (Wunsch 11)

| Kennung | Inhalt | Modell |
|---|---|---|
| 7.H1 | Klärung und Architektur | fable |
| 7.H2 | Kern I: Server und Datenmodell | opus |
| 7.H3 | Kern II: Bearbeiten, automatisch speichern, abgeben | opus |
| 7.H4 | Kern III: Lehrkraft – anlegen, freigeben, Kursübersicht, live bearbeiten | opus |
| 7.H5 | KI-Feedback, Checkliste, Musterlösungen, Lösungsdatei mit Abwahl (KI-Aufgaben `fb_*` aus 5.H1; Vergleich aus 5.H2 erneut laufen lassen) | opus |
| 7.H6 | Aufgaben-Datenbank, Wochen-Auswertung, „Abgaben der Schüler“, Zuordnen | sonnet |
| 7.H7 | Planung und Konnektor auf Unterricks-Feibeitsblatt umstellen, altes Feibeitsblatt nur noch lesen | opus |
| 7.F | Abnahme am Testserver, danach Freigabe-Sitzung | – |

## 8 Fachbegriffe und Spiele (Wunsch 10, Rest)

| Kennung | Inhalt | Modell |
|---|---|---|
| 8.H1 | Klärung | opus |
| 8.H2 | Liste, Karteikarten, „kann ich schon“ | sonnet |
| 8.H3 | Memory wie in Feibitur | sonnet |
| 8.H4 | Quiz | opus |
| 8.F | Abnahme am Testserver, danach Freigabe-Sitzung | – |

## 9 Abschluss

| Kennung | Inhalt | Modell |
|---|---|---|
| 9.H1 | Gesamtprüfung Sicherheit und Datenschutz | fable |
| 9.H2 | Aufräumen und Doku | sonnet |
| 9.H3 | Altsystem stilllegen – frühestens vier Wochen nach dem Umschalten | opus |

## Zuordnung Wunsch → Paket

1 → 3.H5 (Menü: 3.H2) · 2 → 3.H2 · 3 → 4.H6 · 4 → 3.H4 · 5 → 4.H5 · 6 → 4.H2 · 7 → 4.H3 · 8 → 3.H3 · 9 → 4.H7 ·
10 → 6.H1–6.H4 und 8.H1–8.H4 · 11 → 7.H1–7.H7 · 12 → 4.H4 · 13 → 0.H4, 5.H1, 5.H2 · 14 → Abschnitte 1 und 2.
