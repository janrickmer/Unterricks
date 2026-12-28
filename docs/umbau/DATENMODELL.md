# Datenmodell: Klassen, Stundenplan, Einheiten, Kompetenzen

> **Entwurf aus der Klärungsrunde 3.H1 (28.12.2026).** Ein Modell für die Wünsche 2, 8, 4 und 1; gebaut wird es in den
> Paketen 3.H2 bis 3.H5. Stellen mit „(F20)“ bis „(F30)“ hängen an einer offenen Frage in `ENTSCHEIDUNGEN.md` – hier steht
> die empfohlene Fassung. Später bauen darauf auf: 4.H6 (Podcast), 5.H1 (Startseite), 6.H3 (Schülerkonten), 7.H*
> (Feibeitsblatt).

## 1 Auf einen Blick

| Angabe | steht in | neu? | Paket |
|---|---|---|---|
| Klasse bzw. Kurs (Fach, Lerngruppe, Schuljahr, Schülerzahl) | Tabelle `courses`, eine für beide Schulen | neu | 3.H2 |
| Zu welcher Klasse Einheit und Sitzung gehören | `units.course_id`, `lessons.course_id` | neu | 3.H2 |
| Stundenplan der Klasse, gültig ab Datum | Tabelle `course_times` | neu | 3.H2, Oberfläche 3.H4 |
| Stundenplan einer Einheit, auch der frühere | `units.params.weekdays` und `units.params.before` | `before` neu | 3.H2 |
| Sitzung einer Einheit: Kennung, Datum, Beginn, Dauer, Stundenfrage, Ablauf | `units.rows[]`, gespiegelt in `lessons` | bleibt | – |
| Laufende Nummer der Sitzung | Platz in `units.rows[]`, wird nicht gespeichert (F22) | Regel neu | 3.H2 |
| Kompetenz der Sitzung (Jahrgänge 5–13) | `units.rows[].kompetenz` | neu | Feld 3.H2, Rest 3.H3 |
| Kompetenzbereiche des Fachs | Einstellung `subjects`, je Fach `kompetenzen` | neu | 3.H3 |
| Hinweis „Einheit überarbeiten“ nach einem neuen Stundenplan | `units.revise`, neue Art `plan` | Art neu | 3.H4 |

## 2 Grundsätze

1. **Nur ergänzen.** Neue Tabellen und Spalten kommen dazu, nichts wird umbenannt oder gelöscht (`worker/db.js`). Der
   vorige Stand muss mit der neuen Datenbank laufen, sonst scheitert das Zurückrollen (ZIELBILD 8, R13).
2. **`klass` bleibt.** An den festen Namen („8A“, „8-K“, „Q1-GK“, `gs…`) hängen Jahrgang, Regeln, Planungsgrundlagen,
   Schülerzugang und Konnektor. Die neue Kennung kommt daneben, sie ersetzt `klass` nicht.
3. **Eine Quelle je Angabe.** Was zusätzlich an der alten Stelle steht, ist ein Spiegel für das Zurückrollen; gelesen wird
   er im neuen Code nicht.
4. **Nichts Persönliches.** Keine Namen von Schüler:innen, nirgends in diesen Tabellen.

## 3 Klassen und Kurse: `courses`

Ein Eintrag ist **eine Lerngruppe in einem Fach und einem Schuljahr** (F20). Die Grundschulkurse sind heute schon so
gebaut (`gs_courses.school_year`); das Gymnasium zieht nach.

| Spalte | Inhalt |
|---|---|
| `id` | Grundschule: die bisherige Kurskennung `gs` + 8 Hex-Zeichen; Gymnasium: `gy` + 8 Hex-Zeichen |
| `subject` | `powi`, `evrel`, `ethik` oder `gs` |
| `group_key` | Lerngruppe: „8A“, „8-K“, „E-K“; Q-Phase „Q12-GK“, „Q12-LK“, „Q34-GK“, „Q34-LK“ (F21); Grundschule: gleich `id` |
| `school_year` | „2026/27“ wie `schoolYearOf` in `public/shared.js` (1. August bis 31. Juli) |
| `members` | nur Kurse über mehrere Klassen: Liste der Klassen, sonst `NULL` |
| `class_size` | Schülerzahl 1–60 oder `NULL` |
| `created_at`, `updated_at` | Zeitstempel |

- Eindeutig ist (`subject`, `group_key`, `school_year`). Zwei Kurse mit gleichem Fach und gleicher Bezeichnung im selben
  Jahr gibt es weiterhin nicht.
- **Q-Phase (F21):** Ein Kurs läuft das ganze Schuljahr. Jede Einheit und jede Sitzung behält ihr `klass` („Q1-GK“ oder
  „Q2-GK“), weil KCGO und Abiturerlass am Halbjahr hängen. Beim Anlegen einer Einheit wählt die Lehrkraft das Halbjahr;
  vorausgewählt ist bis zum 31. Januar das erste, danach das zweite. Angezeigt wird „Q1/Q2 GK“.
- **Abgeleitet, nicht gespeichert:** Jahrgang, Schule (Jahrgang 1–4 Grundschule, ab 5 Gymnasium) und Name. Dafür stehen
  drei reine Funktionen in `public/shared.js`: `groupKeyOf(klass)`, `groupClasses(groupKey)` (die zugehörigen
  `klass`-Werte) und `groupLabel(groupKey)`.
- **Grundschule:** `gs_courses` behält Jahrgang, Klassen, Fachname und Beschreibung. Der Eintrag in `courses` entsteht im
  selben Batch und trägt dieselbe Kennung.
- **Klassen eines gemischten Kurses** gelten je Eintrag (`members`). Die Prüfung beim Sitzungscode nimmt die Klassen des
  Kurses, zu dem die Sitzung gehört. Die Einstellung `subjects.courses` bleibt der Spiegel für das laufende Schuljahr.
- **Der Eintrag „von heute“** zu (`subject`, `klass`) ist der des laufenden Schuljahres, sonst der nächste kommende, sonst
  der jüngste. Ihn nehmen alle Wege, die nur Fach und Klasse kennen (Konnektor, alte Adressen, ältere Dateien).
- **Löschen** geht nur, solange der Eintrag weder Einheiten noch Sitzungen hat (wie heute in der Grundschule).

## 4 Stundenplan

### 4.1 Je Klasse: `course_times`

Schlüssel (`course_id`, `valid_from`), dazu `weekdays` als Liste `[{day 1–5, minutes, time}]` wie heute, `created_at`,
`updated_at`.

- An einem Tag gilt die Zeile mit dem spätesten `valid_from`, das nicht nach diesem Tag liegt. Davor gibt es keinen
  Unterricht.
- Eine leere Liste heißt: ab diesem Tag kein Unterricht mehr (Klasse aus dem Stundenplan genommen).
- Der erste Stundenplan eines Eintrags gilt ab Beginn seines Schuljahres, außer die Lehrkraft nennt ein späteres Datum.
- Nur wöchentliche Termine, keine A-/B-Wochen.
- Spiegel: `course_settings` (Stundenplan und Schülerzahl) des Eintrags von heute, in der Q-Phase für beide Halbjahre.

### 4.2 Je Einheit: `params.weekdays` und `params.before`

Die Einheit behält ihre eigene Kopie, denn sie darf von der Klasse abweichen (zum Beispiel nur die Dienstagsstunde).

- `weekdays` ist immer der **neueste** Stand. `before` hält die früheren: `[{until, weekdays}]`, nach `until` sortiert,
  höchstens zehn; ohne frühere Stände fehlt der Schlüssel. An einem Tag gilt der erste Eintrag mit `until` ab diesem Tag,
  sonst `weekdays`.
- So rechnet auch der vorige Stand des Codes ab dem Tag der Änderung richtig, denn er liest nur `weekdays`.
- `computeSlots` in `public/planning.js` bleibt die einzige Stelle, die Termine berechnet. Alle anderen Stellen, die heute
  direkt `p.weekdays` lesen, gehen über eine gemeinsame Funktion `weekdaysOn(params, tag)`.
- `before` verwaltet nur der Server. Fehlt es in einer Anfrage, bleibt der gespeicherte Wert (wie bei `cancelled`).
- Eine neue Einheit übernimmt den Stundenplan ihrer Klasse samt schon geplanter Änderung.

### 4.3 Eine Änderung ab Datum (3.H4)

Die Lehrkraft sagt je altem Termin, ob er bleibt, wandert oder entfällt; neue kommen dazu. Gespeichert wird für alle
betroffenen Klassen mit einem gemeinsamen Datum: je Klasse eine Zeile in `course_times`, je betroffener Einheit der neue
Stand in `weekdays` und der alte in `before`. Für eine Einheit mit abweichenden Terminen gilt die Zuordnung Termin für
Termin; ändert sie sich dadurch nicht, bleibt sie unberührt.

## 5 Sitzungen einer Einheit

- **Wo die Wahrheit liegt:** Die Zeile in `units.rows[]` ist maßgeblich, `lessons` trägt Datum, Beginn und Dauer als
  Spiegel. Das bleibt so. Sitzungen ohne Einheit (ältere) haben nur ihr Datum, keine Nummer und keine Kompetenz.
- **Nummer (F22):** Platz in der inhaltlichen Reihenfolge der Einheit, also Stelle in `rows` plus eins. Sie hängt nicht am
  Datum und ändert sich deshalb durch kein Verschieben (Stundenplan, freie Tage, Krankmeldung). Wird eine Stunde eingefügt
  oder gestrichen, rücken die folgenden Nummern nach; Lücken gibt es nie. Überall zeigt sie dieselbe Funktion
  `rowNumber(rows, uid)`, `rows` wird nie nach Datum sortiert. Die Kennung `uid` bleibt die feste Verknüpfung zur Sitzung.
- **Kompetenz:** `kompetenz: {bereich, text}`. `bereich` ist ein Name aus der Liste des Fachs, `text` ein kurzer Satz, was
  die Lerngruppe danach kann (höchstens 240 Zeichen, darf fehlen). Die Grundschule hat das Feld nicht.
- **Mitnehmen:** Jede Stelle, die Zeilen kopiert, prüft oder ausgibt, kennt `kompetenz`: `normalizeRows`, Speichern nach
  Position und nach `uid`, Einheit als Datei, Weitergabe, Sicherung des Schuljahres.

## 6 Kompetenzbereiche je Fach (3.H3)

- Einstellung `subjects`, je Fach `kompetenzen: {sek1: […], ob: […]}`; je Liste höchstens zwölf Namen mit höchstens 80
  Zeichen.
- **Welche Liste gilt (F25):** Jahrgänge 5–10 `sek1`; E- und Q-Phase `ob`, ist sie leer, `sek1`.
- **Herkunft:** Claude liest die Bereiche aus dem Kerncurriculum in den Planungsgrundlagen, die Lehrkraft bestätigt sie,
  Unterricks merkt sie sich. Fehlt das Dokument, bittet Claude im Chat um den Upload oder um eine Liste von Hand. Ändern
  lässt sich die Liste auf der Seite „Planungsgrundlagen“.
- **Keine Namen im Code.** Die Bereiche unterscheiden sich je Fach und Stufe; fest hinterlegt würden sie falsch oder
  veralten.
- **Politik und Wirtschaft:** Die Reihenfolge Analyse → Urteil → Handlung erkennt Unterricks an den Wortanfängen
  „Analyse“, „Urteil“ und „Handlung“; andere Bereiche stehen außerhalb der Kette. Ein Verstoß wird gemeldet, nicht
  verhindert (F26).

## 7 Hinweis „Einheit überarbeiten“ (3.H4)

`units.revise.items[]` bekommt neben `free` (unterrichtsfreie Tage) und der Krankmeldung die Art `plan`: Kennung,
Zeitpunkt, Datum der Änderung, Zahl der verschobenen Sitzungen, geänderte Längen. Alle Stellen, die heute „`free`, sonst
Krankmeldung“ unterscheiden, müssen die dritte Art kennen; sonst zeigen sie einen neuen Stundenplan als Krankmeldung an.
Erledigt ist der Hinweis wie heute: durch „Erledigt“ oder wenn Claude die Einheit überarbeitet hat.

## 8 Alte Daten zuordnen

`assignCourses(db)` läuft nach `ensureSchema`, nach dem Wiederherstellen aus dem Papierkorb und beim nächtlichen
Aufräumen. Mehrfach ausgeführt ändert es nichts; gibt es nichts zu tun, kostet es eine Abfrage. Scheitert es, startet
Unterricks trotzdem.

1. Jeder Grundschulkurs bekommt seinen Eintrag mit derselben Kennung.
2. Einheiten und Sitzungen ohne `course_id`: Schuljahr nach den Regeln von `assignYears` in `worker/schoolyear.js` (erste
   Sitzung mit Termin, sonst Beginn der Einheit), ganz ohne Datum das laufende. Fehlt der passende Eintrag, entsteht er.
3. Kurseinstellungen ohne Einheit und Sitzung bekommen einen Eintrag im laufenden Schuljahr.
4. Stundenplan eines Eintrags ohne Zeile in `course_times`: aus den Kurseinstellungen, sonst aus der laufenden bzw.
   jüngsten Einheit. Hatten beide Halbjahre der Q-Phase verschiedene Pläne, gilt der zweite ab 1. Februar.
5. Schülerzahl aus den Kurseinstellungen, Klassen gemischter Kurse aus `subjects.courses`.

Danach stehen in „Klassen & Unterrichtseinheiten“ genau die Klassen und Kurse, zu denen es Einheiten, Sitzungen oder
Kurseinstellungen gibt.

## 9 Adressen und Abfragen

- Übersicht `#/lk/klassen`, Klassenseite `#/lk/klassen/<course_id>`, für beide Schulen gleich. Die alten Adressen
  (`#/lk/gymnasium`, `#/lk/grundschule`, `#/lk/f/…`, `#/lk/grundschule/k/…`) leiten weiter; Lesezeichen und Verweise in
  Chats bleiben gültig.
- Nachbarsitzungen (vorige, nächste, Fälligkeit der Hausaufgabe) vergleichen `course_id`; nur ohne `course_id` wie bisher
  Fach und Klasse. So wird die alte 8A nie zur vorigen Stunde der neuen, und ein Zwischenstopp Ende Januar kommt in der
  ersten Q2-Stunde an.
- Index `lessons(course_id, lesson_date)`.

## 10 Umzug, Papierkorb, Schuljahr löschen

- **Kopie für „test“:** `courses`, `course_times` und beide `course_id` sind Inhalt
  (`test/unit/server-umzug-schema.test.mjs`).
- **Papierkorb:** Gibt es den Eintrag nicht mehr, legt `assignCourses` ihn beim Wiederherstellen neu an (Gymnasium). In
  der Grundschule bleibt die heutige Meldung.
- **„Unterricks zurücksetzen“ und „Schuljahr löschen“** lassen Klassen und Stundenpläne stehen, wie es dort heute schon
  steht.
