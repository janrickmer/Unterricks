# Entscheidungen zum Umbau

Hier steht, was die Lehrkraft entschieden hat. Wo eine Entscheidung der Wunschliste (`WUENSCHE.md`) widerspricht oder sie
genauer fasst, **gilt die Entscheidung**. Neue Entscheidungen tragen nur Klärungsrunden ein (Kennung `<n>.H1`) – mit Datum,
fortlaufender Nummer und der Kennung der Sitzung. Bau-Sitzungen lesen hier, schreiben hier aber nicht.

## Feststehend

| Nr. | Datum | Entscheidung |
|---|---|---|
| E1 | 11.12.2026 | **Reihenfolge:** erst der Umzug auf den IONOS VPS Linux S+ (Domain unterricks.de), danach alle neuen Funktionen. Neue Funktionen werden nur noch auf dem neuen Server gebaut. |
| E2 | 11.12.2026 | **Zeitfenster:** Die Vorarbeit (Abschnitt 0) darf ab dem 11.12.2026 laufen; die Hauptphase beginnt am 18.12.2026, Ziel ist der 10.01.2027. Unterricht ist bis einschließlich 22.12.2026 und wieder ab 13.01.2027 – bis zum Umschalten bleibt das heutige System ungestört. Umschalten frühestens nach Unterrichtsschluss am 22.12.2026, spätestens am 06.01.2027. |
| E3 | 11.12.2026 | **Altes Feibeitsblatt:** Das eigenständige Feibeitsblatt (eigenes Repository, Cloudflare) bleibt unverändert bestehen und wird nicht abgeschaltet; ob es später umzieht, ist offen. Unterricks behandelt es als Auslaufmodell: Sobald Unterricks-Feibeitsblatt abgenommen ist, speichert Unterricks dort nichts Neues mehr. Bis dahin muss die heutige Anbindung weiter funktionieren. |
| E4 | 11.12.2026 | **Arbeitsplatz der Lehrkraft:** am PC nur Chrome mit der Claude-Erweiterung – kein Terminal, keine Desktop-App. Alles Serverseitige muss ohne SSH vom Rechner der Lehrkraft auskommen. |
| E5 | 11.12.2026 | **KI:** Die Planung von Einheiten und Sitzungen bleibt bei Claude über den Konnektor. Andere KI-Aufgaben sollen später über den IONOS AI Model Hub laufen (Wunsch 13) – erst nach der Modellentscheidung der Lehrkraft. *Der Teil zum IONOS AI Model Hub ist überholt durch E11; der Rest gilt weiter.* |
| E6 | 11.12.2026 | **Schülerkonten** sind freiwillig und kommen ohne Klarnamen aus (Wunsch 10). Gebaut wird hinter einem Schalter; eingeschaltet wird erst nach der Datenschutz-Klärung mit der Schule. |
| E7 | 11.12.2026 | **Sprachregelung:** „Feibeitsblatt“ meint in diesem Umbau immer Unterricks-Feibeitsblatt, außer es steht „altes Feibeitsblatt“ da. |
| E8 | 11.12.2026 | **Konto-ID (Wunsch 10):** Sie wird aus Kürzel und Geburtstag berechnet. Nur wenn für zwei verschiedene Konten dieselbe ID herauskäme, wird eine zufällige Zahl ergänzt. Die ID ist damit vorhersagbar: Sie ist nie ein Geheimnis und nie allein der Zugang. |
| E9 | 11.12.2026 | **Quiz (Wunsch 10):** 30 Sekunden je Frage (nicht 20). Eine Runde endet sofort, wenn alle noch mitspielenden Spieler:innen geantwortet haben, spätestens nach 30 Sekunden. |
| E10 | 11.12.2026 | **Stufen 1–4 der Abgaben (Wunsch 11):** Sie werden ohne KI aus den gespeicherten Schritten berechnet (bearbeitet, KI-Feedback angefordert, danach überarbeitet). Zeigt das Konzept in 7.H1, dass das nicht reicht, entscheidet die Lehrkraft neu. |
| E11 | 11.12.2026 (0.H5) | **KI-Dienst (Wunsch 13):** Der IONOS AI Model Hub scheidet aus, weil sich das Angebot der IONOS Cloud nur an Gewerbetreibende richtet und die Lehrkraft Privatperson ist. Die KI-Aufgaben außer der Planung (siehe E5) laufen später über einen europäischen KI-Dienst mit OpenAI-kompatibler Schnittstelle, der Privatpersonen annimmt. Favorit ist OVHcloud AI Endpoints; endgültig wählt die Lehrkraft nach der Recherche 0.H4. Der Rest von Wunsch 13 bleibt: Vorschläge und Kostentabelle zuerst, Kostenzähler in Euro, 20-Euro-Sperre, Ausweich-KI. Der IONOS VPS (E1) ist davon nicht berührt. |

Aus dem Auftrag vom 11.12.2026 folgen außerdem diese festen Rahmenbedingungen (Einzelheiten in `ARBEITSWEISE.md`):

- Bis zum Umschalten ändert sich am laufenden System nichts. Jeder Push auf `ccr-a0b9567a-04ain7` veröffentlicht sofort –
  dorthin wird nur nach ausdrücklicher Freigabe im Prompt gepusht.
- Das Repository ist öffentlich: keine Geheimnisse, keine echten Namen, keine Schülerdaten in Dateien, Commits oder
  Actions-Protokollen.
- Den Zeiger `live` (→ unterricks.de) bewegt nur eine Sitzung, deren Prompt die ausdrückliche Freigabe der Lehrkraft enthält.

## Leitplanken für den Umzug (Vorschlag der Vorarbeit – noch keine Entscheidung)

Die Klärungsrunde **1.H1** prüft diese Punkte im Zielbild und trägt das Ergebnis oben als Entscheidung ein; bis dahin sind
sie Arbeitsannahmen, nicht mehr.

- **L1 Verträglichkeits-Schicht statt Neuschreiben:** Der Worker-Code bleibt; eine Node-Laufzeit stellt die Bindungen bereit
  (D1 → `node:sqlite`, R2 → Dateisystem, LiveRoom/Durable Object → WebSockets, Speicher und Wecker im Prozess, ASSETS →
  statische Dateien samt `/v/<build>/`, `scheduled` → Zeitgeber, BROWSER → lokales Chromium hinter der vorhandenen
  Render-Schnittstelle; die Workers-AI-Bindung entfällt). Abnahme: alle Unit-Tests und die komplette E2E-Suite laufen grün
  gegen die neue Laufzeit.
- **L2 Ausrollen ohne SSH:** Der Server holt sich den Stand selbst aus dem öffentlichen Repository. Branch `umbau` →
  test.unterricks.de; ein Zeiger `live` → unterricks.de, den nur eine ausdrückliche Freigabe bewegt. Gesundheitsprüfung,
  automatisches Zurückrollen, öffentliche Statusseite ohne sensible Inhalte.
- **L3 Ersteinrichtung** über IONOS „Image neu installieren“ mit Startskript (Feld „User Data“); Rückfall: KVM-Konsole mit
  einer einzigen Befehlszeile. Geheimnisse entstehen auf dem Server. Nichts Geheimes im Chat, im Repository oder in
  Actions-Protokollen (die sind öffentlich).
- **L4 Daten-Umzug:** signierter Nur-Lese-Export aus dem alten Worker (Tabellen, R2-Dateien, LiveRoom-Zustände,
  Einstellungen), den nur der neue Server abholen kann; beliebig oft probbar; Prüfbericht mit Zählungen und Prüfsummen.
  KI-Schlüssel trägt die Lehrkraft im Zweifel neu ein.
- **L5 Alte Adressen** (unterricks.janrickmer.de, unterricks.feindt.workers.dev) leiten nach dem Umschalten samt Pfad und
  #-Teil auf unterricks.de um. Der Konnektor wird neu verbunden.
- **L6 „Nachts in Ruhe“:** eine Auftragsliste mit „sofort“ und „nachts“ (PDF-Druck, Aufräumen, Sicherungen, später die
  Wochen-Auswertung). Der Server ist klein (laut Tarif 1–2 Kerne, 2 GB RAM – im Steckbrief prüfen): sparsam planen.
- **L7 Sicherung:** täglich, verschlüsselt, mit geübter Wiederherstellung.

## Offene Fragen

Jede Frage gehört zu der Klärungsrunde, die sie stellt (gesammelt, mit Empfehlung). Beantwortete Fragen wandern mit Datum
und neuer Nummer nach oben; hier bleibt dann nur ein Verweis.

### Abschnitt 1 und 2 (Klärungsrunde 1.H1)

- **F1** Sicherungsziel außerhalb des Servers: wohin gehen die täglichen verschlüsselten Sicherungen?
- **F2** Testserver mit echter Datenkopie (test.unterricks.de): braucht er zusätzlichen Schutz?
- **F3** Welcher KI-Anbieter gilt direkt nach dem Umschalten (Workers AI entfällt)?
- **F4** Soll im alten Feibeitsblatt eine Zeile geändert werden, damit es unterricks.de als Absender akzeptiert
  (`UNTERRICKS_ORIGINS` in dessen `index.html`)? Davon hängt Paket 2.H2 ab.
- **F5** Zeitpunkt des Umschaltens (Fenster laut E2: nach Unterrichtsschluss am 22.12.2026 bis spätestens 06.01.2027).
- **F6** Leitplanken L1–L7: übernehmen, ändern oder verwerfen (je Punkt).

### Wunsch 10 – Schülerkonten, Fachbegriffe, Spiele (Klärungsrunden 6.H1 und 8.H1)

- **F7** Rechenweg der Konto-ID: Sollen Kürzel und Geburtstag aus der ID ablesbar sein oder nicht?
- **F8** Womit meldet man sich an (ID, Kürzel + Geburtstag, etwas anderes) – zusammen mit dem Passwort?
- **F9** „Passwort eingeben und 2× bestätigen“: wirklich drei Eingaben oder Eingabe + eine Bestätigung?
- **F10** Quiz-Punkte: „zwei Nachkommastellen“ sind Hundertstelsekunden, nicht Millisekunden – so umsetzen?
  (Die Punkteformel richtet sich nach E9: 30 Sekunden je Frage.)

### Wunsch 11 – Unterricks-Feibeitsblatt (Klärungsrunde 7.H1)

- **F11** Ab wann gilt eine Aufgabe als „bearbeitet“ und ab wann als „überarbeitet“ (Regeln für die Berechnung ohne KI, E10)?
- **F12** Auswertung jederzeit aktuell statt nur einmal pro Woche?
- **F13** Abgaben müssen für Lehrkraft-Ansicht, Auswertung und Konto serverseitig lesbar sein (das alte Feibeitsblatt
  verschlüsselt Ende-zu-Ende): Wie werden sie stattdessen geschützt, und was sagt der Datenschutzhinweis dazu?
- **F14** Löschfristen für Abgaben, Zwischenstände und Auswertung.
- **F15** Farbe bei genau 2,0 und genau 3,0 („über 3“ grün, „zwischen 2 und 3“ hellgrün, „unter 2“ rot).
- **F16** Hellgrün als Schriftfarbe und Lesbarkeit (WCAG AA, auch im Dunkelmodus).

### Wunsch 13 – KI-Dienst aus der EU (Recherche 0.H4, Bau 5.H1; E11)

- **F17** Gilt die 20-Euro-Grenze pro Monat?
- **F18** Deckt das OVH-Konto für Privatpersonen („für ihren privaten Bedarf“) meine unentgeltliche Unterrichtsplattform ab? In welchem Land laufen die Modelle? Auftragsverarbeitung mit dem KI-Dienst.
- **F19** Modellentscheidung der Lehrkraft nach dem Vorschlag aus 0.H4 (spätestens in Abschnitt 4).
