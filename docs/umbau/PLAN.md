# Fahrplan des Umbaus

Die Abschnitte bauen aufeinander auf. **Alles in einem Abschnitt muss erledigt sein, bevor der nächste beginnt**; jeder
Abschnitt endet mit einem Tor. In eckigen Klammern steht das Modell der Hauptsitzung. Den Stand eines Pakets zeigt der Kopf
seiner Paketdatei (`pakete/<Abschnitt>-<Kennung>.md`, z. B. `pakete/1-H2.md`) – diese Datei hier nennt nur die Reihenfolge.

Kennungen: `H` = Sitzung mit Claude Code (läuft im Hintergrund, vom Handy anstoßbar) · `P` = Schritt am PC (Chrome mit
Claude-Erweiterung) · `F` = Freigabe-Sitzung nach der Abnahme der Lehrkraft · „nur ich“ = erledigt die Lehrkraft allein.

Die Tore der Abschnitte 0–2 unten sind Vorschläge aus 0.H1; die Klärungsrunde 1.H1 legt sie fest. Ab Abschnitt 3 ist das
Tor immer die Abnahme der Lehrkraft am Testserver mit anschließender Freigabe-Sitzung (`<n>.F`).

Zeitfenster (E2): Abschnitt 0 ab 11.12.2026 · Hauptphase ab 18.12.2026 · Umschalten zwischen Unterrichtsschluss am
22.12.2026 und dem 06.01.2027 · Ziel 10.01.2027 · Unterricht wieder ab 13.01.2027.

## 0 Vorab und Fundament (darf vor dem 18.12. laufen)

| Kennung | Inhalt | Modell |
|---|---|---|
| 0.H0 | Probelauf vom Handy (erledigt: `create_session` und `request_credential` sind vorhanden) | sonnet |
| 0.H1 | Fundament: Branch `umbau`, CLAUDE.md, `docs/umbau/`, Agenten, Paketdatei 0-H2, Gerüste für Abschnitt 1 | fable |
| 0.H2 | Test-Werkzeug: E2E-Schrittfilter, knappe Testausgabe, CI mit Unit und E2E bei jedem PR gegen `umbau`, Cloud-Umgebung mit Setup-Skript | sonnet |
| 0.H3 | Einseiter für die Schule (Datenschutz-Klärung) | sonnet |
| 0.H4 | KI-Recherche und Modellvorschlag für Wunsch 13; schreibt danach die Pakete 5-H1 und 5-H2 | opus |
| 0.H5 | Entscheidung nachtragen (E11): KI-Dienst statt IONOS AI Model Hub, Favorit OVHcloud AI Endpoints; nur Dokumente | sonnet |

Am PC (`0.P…`): 0.P1 Standard-Branch auf `umbau` · 0.P2 IONOS-Steckbrief (Tarif, Kerne, RAM, Platte, Image) · 0.P3 KI-Verbrauch der
Vergangenheit ablesen · 0.P4 DNS-Einträge für unterricks.de · 0.P5 Zugang zum KI-Dienst (OVHcloud AI Endpoints) · 0.P6 Absender-Postfach
noreply@unterricks.de.
Nur ich: Geräte einrichten · Datenschutz-Klärung mit der Schule anstoßen · KI-Schlüssel bereitlegen.

**Tor 0:** `umbau` ist Standard-Branch, CI läuft bei PRs gegen `umbau`, der IONOS-Steckbrief liegt vor.

## 1 Neuer Server

| Kennung | Inhalt | Modell |
|---|---|---|
| 1.H1 | Klärung und Zielbild (prüft die Leitplanken L1–L7, beantwortet F1–F6, füllt die Paketdateien 1-H2 … 1-H8) | fable |
| 1.H2 | Laufzeit I: Datenbank, Dateien, statische Auslieferung, Serverstart | opus |
| 1.H3 | Laufzeit II: Live-Raum, Zeitgeber | opus |
| 1.H4 | PDF-Druck und KI-Anbieter ohne Cloudflare-Bindungen, Auftragsliste sofort/nachts | sonnet |
| 1.H5 | Komplette E2E-Suite auf der neuen Laufzeit grün | sonnet |
| 1.H6 | Server-Einrichtung, Ausrollen, Statusseite, Sicherung | opus |
| 1.H7 | Daten-Umzug: Export, Import, Prüfbericht | opus |
| 1.H8 | Probe-Umzug und Drehbuch fürs Umschalten | opus |

**Tor 1:** test.unterricks.de läuft mit einer Probe-Kopie der Daten, der Prüfbericht ist ohne Abweichung, das Drehbuch steht.

## 2 Umschalten

| Kennung | Inhalt | Modell |
|---|---|---|
| 2.H1 | Umschalten nach Drehbuch (nur mit ausdrücklicher Freigabe im Prompt) | opus |
| 2.H2 | Altes Feibeitsblatt: neue Adresse erlauben – nur wenn F4 so entschieden ist | sonnet |

**Tor 2:** unterricks.de ist das laufende System, alte Adressen leiten um, der Konnektor ist neu verbunden.

## 3 Klassen, Einheiten, Startseite

| Kennung | Inhalt | Modell |
|---|---|---|
| 3.H1 | Klärung | opus |
| 3.H2 | Wunsch 2 samt gemeinsamem Datenmodell (Klassen/Kurse, Sitzungsdatum, laufende Nummer, Kompetenzfeld, Stundenplan mit Gültigkeit) | opus |
| 3.H3 | Wunsch 8 (Kompetenz je Sitzung) | sonnet |
| 3.H4 | Wunsch 4 (Stundenplan ab Datum ändern) | opus |
| 3.H5 | Wunsch 1 (Startseite, Kalender, Druck- und Rucksack-Knopf) | sonnet |
| 3.F | Abnahme am Testserver, danach Freigabe-Sitzung | – |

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
| 4.F | Abnahme am Testserver, danach Freigabe-Sitzung | – |

Die KI-Entscheidung der Lehrkraft aus 0.H4 steht schon fest (E12–E17).

## 5 KI über OVHcloud (Wunsch 13, E11–E17)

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

1 → 3.H5 · 2 → 3.H2 · 3 → 4.H6 · 4 → 3.H4 · 5 → 4.H5 · 6 → 4.H2 · 7 → 4.H3 · 8 → 3.H3 · 9 → 4.H7 · 10 → 6.H1–6.H4 und
8.H1–8.H4 · 11 → 7.H1–7.H7 · 12 → 4.H4 · 13 → 0.H4, 5.H1, 5.H2 · 14 → Abschnitte 1 und 2.
