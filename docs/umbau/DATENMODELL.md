# Datenmodell: Klassen, Stundenplan, Sitzungen, Kompetenzen

> **Klärungsrunde 3.H1 (28.12.2026).** Ein gemeinsames Modell für die Wünsche 2, 8, 4 und 1, nach den Entscheidungen E35
> bis E47. Gebaut wird es in den Paketen 3.H2 bis 3.H5; die Paketdateien verweisen mit „DM 4.2“ auf die Abschnitte hier.
> Baut ein Paket etwas anders, steht das in seinem Ergebnis, und derselbe Pull Request zieht diese Datei nach.

## 1 Auf einen Blick

| Angabe | steht in | gebaut in |
|---|---|---|
| Klasse oder Kurs: Fach, Lerngruppe, Schuljahr, Schülerzahl, Klassen eines gemischten Kurses | neue Tabelle `courses`, eine für beide Schulen | 3.H2 |
| Zu welcher Klasse Einheit und Sitzung gehören | neue Spalten `units.course_id` und `lessons.course_id` | 3.H2 |
| Stundenplan der Klasse, gültig ab Datum; je Termin „jede Woche“, „nur A-Woche“ oder „nur B-Woche“ | neue Tabelle `course_times` | 3.H2, Änderung ab Datum 3.H4 |
| Welche Woche eine A-Woche ist, je Schule | neue Tabelle `school_weeks` | 3.H2, Berichtigung 3.H4 |
| Stundenplan einer Einheit | jüngster Stand `units.params.weekdays`, frühere in der neuen Spalte `units.times_before` | 3.H2 |
| Sitzung einer Einheit: Kennung, Datum, Beginn, Dauer, Stundenfrage, Ablauf | `units.rows[]`, der Termin gespiegelt in `lessons` | bleibt |
| Laufende Nummer der Sitzung | Platz in `units.rows[]`, wird nicht gespeichert | Regel 3.H2 |
| Kompetenz der Sitzung (Jahrgänge 5–13) | neue Spalte `units.competences` | Spalte 3.H2, Rest 3.H3 |
| Kompetenzbereiche des Fachs | neue Tabelle `competences` | Tabelle 3.H2, Rest 3.H3 |
| Ausgefallene Termine einer Einheit | `units.params.cancelled`, künftig für beide Schulen | 3.H4 |
| Hinweis „Einheit überarbeiten“ nach einem neuen Stundenplan | `units.revise`, neue Art `plan` | 3.H4 |

Alle neuen Tabellen und Spalten legt 3.H2 in einem Zug an, auch die, die erst spätere Pakete füllen.

## 2 Grundsätze

1. **Nur ergänzen.** Neue Tabellen und Spalten kommen dazu, nichts wird umbenannt oder gelöscht (`worker/db.js`). Nach dem
   Zurückrollen läuft der vorige Stand mit der neuen Datenbank und schreibt auch hinein; danach muss der neue Stand wieder
   richtig weiterrechnen (Abschnitt 11, ZIELBILD 8).
2. **`klass` bleibt.** An den festen Namen („8A“, „8-K“, „Q1-GK“, `gs…`) hängen Jahrgang, Regeln, Planungsgrundlagen,
   Schülerzugang und Konnektor. Die Kennung der Klasse kommt daneben, sie ersetzt `klass` nicht.
3. **Eigene Spalten statt neuer Schlüssel.** Der vorige Stand wirft beim Speichern jeden Schlüssel weg, den er in `params`
   oder `rows` nicht kennt; Spalten, die er nicht kennt, lässt er stehen. Darum liegen frühere Stundenpläne und
   Kompetenzen in eigenen Spalten.
4. **Zusammengeführt wird nur beim Lesen.** Zum Rechnen und Anzeigen bekommt `params` die Schlüssel `before` (aus
   `times_before`), `schoolBreaks` und `abWeeks`, und jede Zeile bekommt `kompetenz` (aus `competences`). `storeParams`
   entfernt die drei Schlüssel vor jedem Speichern. Aus einer Anfrage werden sie nie übernommen.
5. **Eine Quelle je Angabe.** Was zusätzlich an der alten Stelle steht (`course_settings`, `subjects.courses`), ist ein
   Spiegel für das Zurückrollen. Der neue Code liest ihn nur in `worker/classes.js` (Abschnitte 3.5, 10 und 11).
6. **Der Server rechnet selbst.** Eine Vorschau zeigt, was geschieht; gespeichert wird immer, was der Server beim
   Speichern neu berechnet, gebunden an die gelesene Version.
7. **Nichts Persönliches.** In diesen Tabellen stehen keine Namen von Schüler:innen. Protokolle nennen keine Klassen,
   Zeiten oder Kennungen von Klassen; Antworten an die angemeldete Lehrkraft dürfen das.

## 3 Klassen und Kurse

### 3.1 Tabelle `courses`

Ein Eintrag ist **eine Lerngruppe in einem Fach und einem Schuljahr** (E35). Die Kurse der Grundschule sind heute schon so
gebaut (`gs_courses.school_year`); das Gymnasium zieht nach.

| Spalte | Inhalt |
|---|---|
| `id` | Grundschule: die Kurskennung aus `gs_courses` (`gs` + 8 Hex-Zeichen); Gymnasium: `gy` + 8 Hex-Zeichen, zufällig |
| `subject` | `powi`, `evrel`, `ethik` oder `gs` |
| `group_key` | Lerngruppe nach 3.2; Grundschule: gleich `id` |
| `school_year` | „2026/27“ wie `schoolYearOf(…).label` (1. August bis 31. Juli) |
| `members` | nur gemischte Kurse (`…-K`): JSON-Liste der Klassen, sonst `NULL` |
| `members_mirror` | nur beim Eintrag von heute: die Klassen in `subjects.courses`, wie der neue Code sie zuletzt gespiegelt oder gesehen hat, sonst `NULL` (Abschnitt 11) |
| `class_size` | Schülerzahl 1–60 oder `NULL` |
| `created_at`, `updated_at` | Zeitstempel |

- Eindeutig ist (`subject`, `group_key`, `school_year`) – als `UNIQUE` in `CREATE TABLE`. Keine Fremdschlüssel. Angelegt
  wird mit `INSERT OR IGNORE`; die Kennung liest eine Unterabfrage, damit zwei gleichzeitige Wege denselben Eintrag
  treffen.
- `gs_courses` behält Jahrgang, Klassen, Fachname und Beschreibung. Anlegen, Ändern (auch des Schuljahres) und Löschen
  eines Grundschulkurses schreiben `courses` und `course_times` im selben Batch mit.
- Jahrgang, Schule und Name werden abgeleitet, nicht gespeichert: Jahrgang 1–4 ist Grundschule, ab 5 Gymnasium.

### 3.2 Lerngruppe und `klass`

| `klass` von Einheit und Sitzung | `group_key` | Anzeige |
|---|---|---|
| 5A–10H, EA–EH | gleich | „8A“, „EA“ |
| 5-K bis 10-K, E-K | gleich | „Kurs Jg. 8“, „Kurs E-Phase“ |
| Q1-GK, Q2-GK · Q1-LK, Q2-LK | `Q12-GK` · `Q12-LK` | „Q1/Q2 GK“ · „Q1/Q2 LK“ |
| Q3-GK, Q4-GK · Q3-LK, Q4-LK | `Q34-GK` · `Q34-LK` | „Q3/Q4 GK“ · „Q3/Q4 LK“ |
| `gs…` | gleich | Kursname aus `gsCourseOut` |

- Drei reine Funktionen in `public/shared.js`: `groupKeyOf(klass)`, `courseGroupClasses(groupKey)` (die zugehörigen
  `klass`-Werte) und `courseGroupLabel(groupKey)`. Die kürzeren Namen `groupLabel` und `groupShort` gibt es dort und in
  anderen Dateien schon mit anderer Bedeutung.
- `group_key` geht nie in Funktionen, die ein `klass` erwarten (Jahrgang, Regeln, Grundlagen). Dafür nimmt man den ersten
  Wert aus `courseGroupClasses`.
- **Q-Phase (E36):** Ein Kurs läuft das ganze Schuljahr. Einheit und Sitzung behalten ihr Halbjahr in `klass`, weil KCGO
  und Abiturerlass daran hängen. Beim Anlegen einer Einheit wählt die Lehrkraft das Halbjahr. Vorausgewählt ist in einem
  kommenden Schuljahr das erste, in einem vergangenen das zweite, im laufenden bis zum 31. Januar das erste, danach das
  zweite.

### 3.3 Der „Eintrag von heute“

Wo nur Fach und Klasse bekannt sind (Konnektor, alte Adressen, ältere Dateien), gilt der Eintrag des laufenden
Schuljahres, sonst der nächste kommende, sonst der jüngste vergangene. Das dient dem Anlegen und den Kursangaben. Listen
werden damit nie gefiltert, sonst verschwänden ältere Einheiten.

### 3.4 Wohin Einheit und Sitzung gehören

- Eine Sitzung mit Einheit trägt immer `klass` und `course_id` ihrer Einheit, geschrieben in derselben Anweisung. In der
  Grundschule ist `course_id` immer gleich `klass`.
- `course_id` ändert sich nie von selbst. Nur die Lehrkraft verschiebt eine Einheit (in den Rahmendaten) in ein anderes
  Schuljahr derselben Lerngruppe oder in das andere Halbjahr desselben Q-Kurses: Einheit und alle ihre Sitzungen in einem
  Batch.
- Liegt der Beginn einer Einheit außerhalb des Schuljahres ihrer Klasse oder außerhalb ihres Halbjahres, zeigen ihre
  Rahmendaten einen Hinweis. Verhindert wird es nicht.
- Eine Einheit entsteht mit `course_id`. Kommen nur Fach und Klasse, gilt der Eintrag von heute, am Gymnasium aber nie ein
  vergangener; fehlt einer, entsteht der des laufenden Schuljahres im selben Batch. Eine Sitzung ohne Einheit bekommt
  ebenso den Eintrag des Schuljahres, in dem ihr Datum liegt.

### 3.5 Gemischte Kurse (Ev. Religion und Ethik)

- `members` gilt je Eintrag und nennt mindestens eine Klasse; vorausgewählt sind die des Vorjahres. `NULL` heißt: Es
  gelten die Klassen aus den Fach-Einstellungen.
- **Beitritt mit dem Sitzungscode:** gleiches Fach und dazu gleiches `klass`, gleiche Lerngruppe oder eine Klasse aus
  `members` des Eintrags, zu dem die Sitzung gehört. Fehlt der Eintrag oder `members`, gilt `subjects.courses` wie heute.
  Die Regel für andere Sitzungen derselben Einheit bleibt, wie sie ist.
- **Klassen in einen Kurs zusammenlegen** verschiebt heute alle Einheiten und Sitzungen dieser Klassen, auch die früherer
  Schuljahre. Künftig gilt es nur für das Schuljahr des bearbeiteten Eintrags. Alles läuft in einem Batch: Kurseintrag
  suchen oder anlegen, `klass` und `course_id` setzen, Stundenplan und Schülerzahl übernehmen, wenn der Kurs keine hat,
  danach leere Klasseneinträge samt `course_times` entfernen. Der Text im Fenster sagt, dass nur dieses Schuljahr umzieht.
  Übernommen wird der Stundenplan der ersten Klasse, die einen hat, und mit ihm ihre Schülerzahl, wenn der Kurs keine hat.
  Hat keine Klasse einen Stundenplan, zählt die erste Schülerzahl. Ein Kurs mit eigenem Stundenplan bleibt, wie er ist.
  Ein Stundenplan, der beim Zuordnen alter Daten nur aus einer Einheit stammt (10 Nr. 5), ist kein eigener.

### 3.6 Anlegen und Löschen

- Jeder neue Eintrag bekommt genau eine erste Zeile in `course_times`, auch wenn noch kein Stundenplan bekannt ist (leere
  Liste). Sie gilt ab dem 1. August seines Schuljahres. Kommt eine Klasse erst ab einem späteren Tag in den Stundenplan
  (3.H4), bleibt die erste Zeile leer, und eine zweite gilt ab diesem Tag.
- Gibt es den Eintrag schon, antwortet der Server mit 409 `exists` und der Kennung; die Seite führt dorthin.
- `classAllowed` prüft beim Anlegen und wie heute bei der Auswahl der Klasse durch Schüler:innen (`saveProfile`), in den
  alten Routen (`courseRef`) und in `scheduleUnit` (Kalender nach Einheiten, Zieltag der Druckaufträge). Übersicht und
  Klassenseite prüfen es nicht: Ein vorhandener Eintrag lässt sich immer öffnen, auch wenn der Jahrgang in den
  Fach-Einstellungen nicht mehr steht. Ab 3.H5 zeigt der Kalender jede Sitzung mit Datum; der Filter gilt dort nur noch
  für Termine ohne Sitzung.
- Löschen geht nur ohne Einheiten und Sitzungen (E47), sonst 409 `has_content`. Mit dem Eintrag gehen seine Zeilen in
  `course_times` und sein Spiegel; gibt es einen anderen Eintrag derselben Lerngruppe, wird der Spiegel aus diesem neu
  geschrieben.

## 4 Stundenplan

### 4.1 Der Klasse: `course_times`

Schlüssel (`course_id`, `valid_from`), dazu `weekdays`, `created_at`, `updated_at`. `weekdays` ist die heutige Liste mit
einem Zusatz: `[{day 1–5, minutes 20–240, time „HH:MM“ oder null, week? „A“ | „B“}]`, höchstens zehn Termine.

- An einem Tag gilt die Zeile mit dem spätesten `valid_from`, das nicht nach diesem Tag liegt. Der Stundenplan gilt nur im
  Schuljahr seines Eintrags. Liegt heute davor oder danach, zählt für Anzeige und Änderung statt heute dessen 1. August
  bzw. 31. Juli.
- Eine leere erste Zeile heißt „noch kein Stundenplan eingetragen“. Eine spätere leere Zeile heißt „ab diesem Tag nicht
  mehr im Stundenplan“.
- In der Grundschule hat jeder Termin eine Uhrzeit. Wer einen Termin neu anlegt oder verschiebt, gibt an beiden Schulen
  eine an; das prüfen die Seiten und die Routen aus Abschnitt 12. Ein Termin, der am Gymnasium schon ohne Beginn dasteht,
  lässt sich so weiter speichern, und die älteren Routen nehmen ihn dort weiter an.
- Geschrieben wird an allen Stellen mit derselben Funktion (Zeile und Spiegel in einem Batch). „Kurseinstellungen“ ändert
  die heute gültige Zeile, am Gymnasium nie die eines vergangenen Schuljahres: Gibt es nur solche, entsteht der Eintrag des
  laufenden; eine Änderung ab einem Datum legt eine neue an (Abschnitt 6). Ab 3.H4 geht das Erste nur noch,
  solange keine Zeile der Klasse je Termine hatte; sonst gäbe es zwei Wege mit verschiedener Wirkung auf die Sitzungen.
  Danach lehnt der Server geänderte Termine auf diesem Weg ab, auch über die alte Route.

### 4.2 A- und B-Wochen (E46)

- **Je Klasse:** Die Seite fragt „Es gibt A- und B-Wochen“. Erst dann zeigt sie je Termin die Wahl „jede Woche“, „nur
  A-Woche“, „nur B-Woche“. Gespeichert wird nur `week` am Termin; ohne `week` findet er jede Woche statt. Ein eigenes Feld
  „A/B ja oder nein“ gibt es nicht.
- **Je Schule:** Welche Woche eine A-Woche ist, steht in `school_weeks`: (`school` „gym“ oder „gs“, `monday`) als
  Schlüssel, dazu `week` „A“ oder „B“, `created_at`, `updated_at`. Eine Zeile heißt: Die Woche ab diesem Montag ist diese
  Woche, danach wechselt es jede Kalenderwoche, auch über Ferien hinweg.
- `weekLetter(tag, zeilen)` nimmt die letzte Zeile, deren Montag nicht nach dem Montag des Tages liegt, und zählt die
  Wochen. Vor der ersten Zeile zählt es rückwärts. Die Nummer der Kalenderwoche taugt nicht: 2026 hat 53 Wochen, danach
  kämen zwei ungerade hintereinander.
- Beginnt die Schule nach den Ferien anders, tauscht die Lehrkraft ab einem Montag („Ab einer Woche tauschen“, 3.H4),
  frühestens ab dem dieser Woche. Die Anfrage nennt Schule, Montag und neuen Buchstaben; zweimal geschickt ändert sie
  nichts mehr. `setWeekFrom(zeilen, montag, week)` entfernt die Zeilen ab diesem Montag und setzt dort den neuen
  Buchstaben. Bliebe davor keine Zeile stehen, kommt eine für den Montag davor dazu, mit dem Buchstaben, der dort bisher
  galt. So bleibt die Vergangenheit richtig, auch wenn der Tausch auf die erste Zeile fällt oder vor ihr liegt.
- Solange für die Schule keine Zeile steht, lehnt der Server Termine mit `week` ab. Das Formular fragt sie deshalb gleich
  mit ab; jede Route, die einen Stundenplan speichert, nimmt die Antwort mit und legt die erste Zeile im selben Batch an.

### 4.3 Der Einheit: `params.weekdays` und `times_before`

Die Einheit behält ihre eigene Kopie, denn sie darf von der Klasse abweichen (zum Beispiel nur die Dienstagsstunde).

- `params.weekdays` ist immer der **jüngste** Stand, auch wenn er erst in der Zukunft gilt. `times_before` hält die
  früheren: `[{until, weekdays}]`, nach `until` aufsteigend, höchstens zehn (beim elften fällt der älteste weg); ohne
  frühere Stände `NULL`.
- An einem Tag gilt der erste frühere Stand, dessen `until` nicht vor diesem Tag liegt, sonst `weekdays`.
- `times_before` verwaltet nur der Server. Die Datei einer Einheit enthält es nicht, `week` am Termin dagegen schon.
- Eine neue Einheit übernimmt **alle** Stände ihrer Klasse, auch die vor ihrem Beginn. Sonst folgte sie einer Änderung
  nicht, die schon vorher gilt, und ein vorgezogener Beginn rechnete mit dem falschen Plan. Nur Stände, die nach ihrem
  Ende und nach ihrer letzten Stunde beginnen, hat sie nie, auch nicht, wenn das Ende später nach vorn rückt. Steht das
  Ende noch nicht fest, zählt in der Q-Phase das Ende des Halbjahres; sonst bleiben alle späteren Stände, bis es
  eingetragen ist. Ein Ende vor dem Beginn (vertippt) zählt überall wie ein fehlendes (`endOf`); nur die Rahmendaten zeigen
  es noch und sagen, dass es nicht zählt.
- Verliert die letzte Stunde hinter dem Ende ihren Termin auf einem anderen Weg (unterrichtsfreier Tag, Krankmeldung,
  Datum der Sitzung), kann ein solcher Stand noch gespeichert sein. Er zählt trotzdem nicht mehr: `paramsOf` lässt ihn beim
  Lesen weg, und das nächste Speichern der Einheit auf ihrer Seite (Rahmendaten oder Tabelle) entfernt ihn. Bekommt
  spätestens dabei wieder eine Stunde dahinter ein Datum, gilt er bis zu diesem Tag wieder, schon für ihren Beginn. Danach
  kennt die Einheit den Plan von dort nicht mehr, und den Beginn trägt die Lehrkraft selbst ein. Eine Krankmeldung lässt
  den Stundenplan der Einheit, wie er ist.
- **Rückt das Ende nach hinten oder entfällt es** (Rahmendaten, `extend_unit`, der Vorschlag „neues Ende“ in den Prompts),
  zählt für die neue Zeit der Stundenplan der Klasse: Deren Änderungen aus dieser Zeit kommen dazu, soweit sie fehlen,
  nach der Zuordnung aus Abschnitt 6 (3.H4). War bisher kein Ende eingetragen, gilt in der Q-Phase das des Halbjahres als
  bisheriges, auch wenn die Einheit in das zweite Halbjahr umzieht.
- Rahmendaten und `paramsText` nennen jeden Stand aus dem Zeitraum der Einheit („bis 12.01.: … · ab 13.01.: …“), andere
  nicht. Fehlt der Beginn, beginnt der Zeitraum dafür heute; fehlt das Ende, ist er offen; liegt eine Stunde hinter dem
  Ende, reicht er in den Rahmendaten bis zu ihr. In 3.H2 ändern die Rahmendaten nur den jüngsten, ab 3.H4 jeden davon, der
  heute oder später gilt, für sich; sein Datum bleibt.

### 4.4 Eine Stelle rechnet

`computeSlots` in `public/planning.js` bleibt die einzige Stelle, die Termine berechnet. Dazu kommen reine Funktionen in
derselben Datei:

| Funktion | Aufgabe |
|---|---|
| `weekdaysOn(params, tag)` | Termine, die an diesem Tag gelten: richtiger Stand nach 4.3, dann Filter nach A- oder B-Woche. Alle Stellen, die heute `p.weekdays` für einen Tag lesen, gehen darüber |
| `hasTimes(params)` | Hat ein Stand aus dem Zeitraum der Einheit Termine? Ersetzt jede Prüfung auf `weekdays.length`; sonst löscht ein leerer neuer Stand die Vergangenheit aus dem Kalender |
| `withCalendar(params, kalender, subject)` | legt unterrichtsfreie Tage (`schoolBreaks`) und die Zeilen der Schule (`abWeeks`) in `params`; ersetzt `withSchoolBreaks` an allen Aufrufstellen. `abWeeks` kommt nur dazu, wenn ein Termin `week` hat |
| `courseSlots(klasse, von, bis, kalender)` | Termine einer Klasse (Schule, Schuljahr, ihre Zeilen aus `course_times`), mit denselben Filtern und nie außerhalb ihres Schuljahres – für „noch nicht geplant“ |
| `setTimesFrom(stände, tag, weekdays)` | setzt ab einem Tag einen neuen Stand: schneidet alles Spätere ab, hängt an, fasst gleiche Nachbarn zusammen |

Stände sind dabei an beiden Stellen dieselbe Liste `[{from, weekdays}]` (`from` null: von Anfang an). `timesOf` und
`timesToParams` übersetzen sie aus und nach `weekdays` und `times_before` einer Einheit; `timesAt` und `timesUntil` suchen den
Stand eines Tages und schneiden nach einem Tag ab. Der Kalender ist `{freeDays, weeks: {gym, gs}}`.

- Der Server lädt freie Tage und A-/B-Zeilen mit einer gemeinsamen Funktion `loadCalendar(db)`, und zwar in **einer**
  Anweisung (`UNION ALL`). Die Tests begrenzen die Zahl der Anweisungen je Seite, und diese Grenzen sind heute
  ausgeschöpft.
- Hat ein Termin `week` und fehlen die Zeilen der Schule, wirft `computeSlots` einen Fehler. So fällt eine vergessene
  Aufrufstelle im Test auf, statt still falsche Termine zu liefern.
- Ohne A-/B-Termine und ohne frühere Stände liefert alles dieselben Ergebnisse wie heute, Zeichen für Zeichen.

## 5 Sitzungen einer Einheit

### 5.1 Maßgeblich ist die Zeile

Die Zeile in `units.rows[]` ist maßgeblich; `lessons` trägt Datum, Beginn und Dauer als Spiegel. An **beiden** Schulen
schreibt jede Änderung der Zeilen den Spiegel im selben Batch wie die Einheit, gebunden an deren Version: eine Anweisung
für alle geänderten Sitzungen, auch für „ohne Termin“ und mit der Dauer. Verliert eine Sitzung ihr Datum, verliert sie
auch den Beginn. Hat nur die Zeile keinen Beginn, übernimmt sie den ihrer Sitzung. Rückt eine Stunde auf einen Termin ohne
Uhrzeit, gilt der Beginn, der an diesem Tag schon gespeichert war; gab es keinen, hat auch die Sitzung keinen. Das gilt auf
jedem Weg: „Termine neu verteilen“, unterrichtsfreie Tage, Krankmeldung und Überarbeiten durch Claude. Der Beginn einer
ausgefallenen Stunde bleibt beim Ausfall-Eintrag. Sitzungen ohne Einheit (ältere) haben nur ihr eigenes Datum, keine
Nummer und keine Kompetenz.

Ohne Beginn öffnet sich eine Sitzung für Schüler:innen nie. Bekommt eine Stunde ohne Beginn von Hand ein neues Datum, in der
Tabelle oder in der Sitzung, bekommt sie deshalb Beginn und eine fehlende Dauer des Termins, der an diesem Tag laut
Stundenplan der Einheit noch frei ist (`withStarts`). Gibt es keinen, bleibt sie ohne Beginn.

Vor 3.H2 folgten die Sitzungen am Gymnasium ihrer Zeile nicht immer. Steht eine Zeile schon gespeichert ohne Datum da und hat
ihre Sitzung eines, war das nie „ohne Termin“ gemeint: Beim nächsten Speichern bekommt die Zeile den Termin der Sitzung,
auch wenn sich sonst nur Inhalte ändern; ebenso einen Beginn und eine Dauer, die nur in der Sitzung stehen. Dasselbe trägt
der Server beim Start und jede Nacht nach (`fillRows`), damit die Einheit nicht „ohne Termin“ zeigt, was in der Sitzung steht.

### 5.2 Laufende Nummer (E37)

- Die Nummer ist der Platz in der inhaltlichen Reihenfolge der Einheit: Stelle in `rows` plus eins. Überall liefert sie
  `rowNumber(rows, uid)`.
- Sie hängt nicht am Datum. Neuer Stundenplan, freie Tage und Ausfälle ändern nur Termine, nie die Nummer. Wird eine
  Stunde eingefügt oder gestrichen, rücken die folgenden nach; Lücken gibt es nie.
- `rows` wird nie nach Datum sortiert. Die feste Verknüpfung zur Sitzung bleibt `uid`. Ausfall-Einträge (`cancelled=1`)
  haben keine Nummer.

### 5.3 Ohne Termin

Eine Zeile ohne Datum ist an beiden Schulen ein gültiger Zustand. Sie behält Platz, Nummer, Inhalt, Kompetenz und Sitzung.
Überall steht dann „ohne Termin“; der Kalender zeigt sie nicht. Dorthin führen nur Ablauf-Tabelle, Verteilen, Ausfall und
Papierkorb. In der Sitzung selbst lässt sich das Datum weiterhin nicht leeren (Vorgabe der Lehrkraft), und einen Beginn
bekommt sie dort erst mit einem Datum.

### 5.4 Von Hand verschieben

Tauscht die Lehrkraft den Platz zweier Zeilen, bleiben Datum, Beginn und Dauer am Platz; nur der Inhalt wandert. Hat ein
Platz ein Datum, aber keinen Beginn, bleibt er auch danach ohne: Die Seite nennt diese Stunden beim Speichern (`platz`
an der Zeile, wird nicht gespeichert). Ändert die Lehrkraft im selben Zug das Datum von Hand, gilt 5.1. Das geht
nur unter Sitzungen, die noch nicht begonnen haben, und keine Sitzung kommt an einen Platz, dessen Termin schon begonnen
hat. Eine leere Stunde mit Termin wird nicht gespeichert, sondern gemeldet; wird eine neue wieder gelöscht, haben alle
anderen ihre Termine zurück. Laufen die Daten danach nicht aufsteigend, steht ein Hinweis in der Tabelle. „Termine neu verteilen“ lässt begonnene Sitzungen stehen und übernimmt Beginn und Dauer des neuen Termins. Gibt es
schon Sitzungen, kommen dafür nur Termine infrage, die noch nicht vorbei sind und nach der letzten begonnenen liegen: Keine
Sitzung rückt in die Vergangenheit. Ohne Sitzungen sind es alle aus dem Zeitraum; so lässt sich eine Einheit auch
nachträglich planen. Eine Sitzung ohne Beginn gilt ab 0 Uhr ihres Tages als begonnen. Speichert Claude den Plan am
Gymnasium, gilt dasselbe für Zeilen ohne Termin. Fehlt der Einheit dabei Beginn oder Ende, zählt zum Rechnen, was in
Abschnitt 6 unter „Verteilen“ Nr. 3 steht, in der Grundschule auch, wenn Claude den Plan speichert (3.H4); ein Entwurf
(dort Nr. 6) bleibt ohne Termine.

Beim Verteilen ist ein Termin belegt, wenn eine bleibende Stunde zu seiner Zeit beginnt, sonst der nächstgelegene ihres Tages,
dazu jeder, in den sie hineinreicht (`takenSlots`). Ein zweiter Termin am selben Tag bleibt damit vergebbar. Krankmeldung,
Überarbeitung durch Claude in der Grundschule, `extend_unit` und „Noch freie Termine“ zählen weiter wie vorher (`occupy`).

### 5.5 Abgeschlossen

- Eine **Sitzung** ist abgeschlossen, wenn sie vorbei ist (`lessonPast`).
- Eine **Einheit** ist abgeschlossen, wenn sie mindestens ein Datum hat, jede nicht ausgefallene Sitzung vorbei ist und
  keine Zeile ohne Datum oder ohne Sitzung bleibt – oder wenn das Schuljahr ihrer Klasse vorbei ist. Zeilen, die nach
  einem Ausfall ohne Termin bleiben sollen (Abschnitt 7, ab 3.H4), zählen dabei samt ihrer Sitzung nicht mit.
- Sonst ist sie „aktuell“, sobald ihr Beginn oder ihre erste Sitzung erreicht ist, davor „geplant“. Das liefert die reine
  Funktion `unitState(unit, lessons, now)`; `unit` trägt dafür das Schuljahr aus dem Eintrag der Klasse.

## 6 Stundenplan ab einem Datum ändern (E38)

**Was die Lehrkraft eingibt:** ein gemeinsames Datum (auch „ab sofort“; frühestens heute, spätestens das Ende des nächsten
Schuljahres) und für jede Klasse je alten Termin „bleibt“, „wird zu …“ oder „entfällt“, dazu neue Termine und neue
Klassen. Gespeichert werden alle betroffenen Klassen in einem Batch, ganz oder gar nicht: je Klasse eine Zeile in
`course_times`, je betroffener Einheit der neue Stand (`setTimesFrom`), ihre Zeilen, ihre Sitzungen und ihr Hinweis. Die
erste Anweisung des Batches prüft alles auf einmal und bricht ihn sonst ab: Jede betroffene Einheit hat noch die gelesene
Version, jede betroffene Klasse noch das gelesene `courses.updated_at` und keine Einheit, die die Vorschau nicht kannte,
eine neue Klasse gibt es noch nicht (entsteht ein Grundschulkurs, der keinen eindeutigen Schlüssel hat: es gibt noch so
viele Kurse wie gelesen), und die A-/B-Wochen sind die gelesenen; die Einheiten kommen zuletzt. Jede Änderung an
`course_times` setzt deshalb auch `courses.updated_at`. Passt die Bedingung nicht, wird nichts gespeichert, und die
Vorschau lädt neu. Dasselbe gilt, wenn der Server beim Speichern andere Termine ausrechnet als in der Vorschau, etwa weil
inzwischen eine Sitzung begonnen hat oder freie Tage dazukamen: Die Vorschau trägt dafür eine Prüfsumme ihres Ergebnisses
(für beide Knöpfe dieselbe), die das Speichern mitschickt.

**Geht nur die Antwort verloren**, darf der nächste Versuch nicht doppelt speichern und keine fremde Änderung melden. Jedes
Speichern trägt deshalb eine zufällige Kennung (`key`); unter ihr steht die Antwort einen Tag lang in `settings`
(`timetable:<key>`, im selben Batch geschrieben: Kennungen der Einheiten und Zahlen, keine Titel; Älteres räumt das nächste
Speichern weg). Dieselbe Anfrage mit derselben Kennung bekommt diese Antwort noch einmal und speichert nichts, auch wenn der
erste Versuch da noch läuft.

**Neue Klassen** entstehen erst mit dem Stundenplan (erste Zeile leer, 3.6). Einen neuen gemischten Kurs, zu dessen
Klassen es in diesem Schuljahr schon Einheiten, Sitzungen oder Termine gibt (auch im selben Zug eingetragene), lehnt der
Server hier ab: Er übernähme die Einheiten, und der Stundenplan der Klassen fiele weg (3.5). Er wird zuerst unter „Klassen
& Unterrichtseinheiten“ angelegt.

**Zweimal derselbe Beginn:** Zwei Termine einer Klasse am selben Tag zur selben Uhrzeit nimmt die Seite nicht an, außer
einer gilt nur in A-, der andere nur in B-Wochen (wie das Formular der Klasse). Überschneiden sich Termine sonst, auch mit
anderen Klassen, steht nur ein Hinweis da.

**Zuordnung der Termine:** Eine Einheit folgt ihrer Klasse Termin für Termin. Verglichen wird auf beiden Seiten der Stand,
der bisher am Stichtag gilt.

- Zugeordnet wird eins zu eins, genaue Treffer zuerst (Tag, Uhrzeit und A-/B-Angabe gleich). Fehlt eine Uhrzeit oder
  bleibt an dem Tag auf beiden Seiten nur einer übrig, genügt der Tag.
- Neue Termine bekommt nur eine Einheit, die alle Termine der Klasse hat; hat die Klasse keine, nur eine Einheit, die
  selbst keine hat.
- Einen eigenen Termin, den die Klasse nicht kennt, behält die Einheit, und die Vorschau nennt ihn.
- Kein Termin steht doppelt da: Fällt ein neuer oder geänderter Termin der Klasse auf Tag und Uhrzeit eines Termins, den
  die Einheit sonst behielte (also keines, der durch dieselbe Änderung wandert oder entfällt), ersetzt er ihn in den
  gemeinsamen Wochen, auch bei einer Einheit, die ihn sonst nicht bekäme; für sie gilt er nur in diesen Wochen. Hat ein
  eigener keine Uhrzeit, genügt der Tag. Ist ein Termin ohne Uhrzeit einem der Klasse zugeordnet, zählt er mit deren
  Uhrzeit.
- Tauscht die Lehrkraft Termine einer Klasse gegeneinander („Mo wird zu Di“, „Di wird zu Mo“), bleiben deren Stand und
  `course_times` gleich. Eine Einheit, die nur einen davon hat, wechselt trotzdem; die Vorschau nennt den Tausch in einem
  Satz (`pairsCrossed`). Eine Einheit, die vor dem Stichtag endete und erst später verlängert wird, behält ihren alten
  Termin: Den Tausch hält `course_times` nicht fest.
- Kämen für eine Einheit mehr als zehn Termine zusammen, wird die Änderung mit ihrem Namen abgelehnt.
- Nimmt die Lehrkraft die Klasse ganz heraus, hat die Einheit ab dem Stichtag keine Termine mehr, auch keine eigenen.
  Dasselbe gilt, wenn alle Termine der Klasse entfallen und keiner dazukommt.
- **Ohne Angabe der Lehrkraft:** Wird eine Einheit verlängert (4.3) oder kehrt eine herausgenommene Klasse zurück, hat
  niemand „bleibt“, „wird zu“ oder „entfällt“ gewählt. Unterricks leitet es dann ab: Es ordnet den letzten Stand der
  Klasse mit Terminen dem neuen ebenso zu; bleibt danach auf beiden Seiten genau einer übrig, ist es derselbe. Gleiche
  Paare bleiben, andere werden zum neuen Termin, auch wenn sich nur Beginn, Länge oder Woche unterscheiden; was übrig ist,
  entfällt oder ist neu. Damit gelten die Punkte oben, ausgehend vom Stand der Einheit aus derselben Zeit samt ihren
  eigenen Terminen. Hatte sie damals Termine und bliebe ihr keiner, bekommt sie alle, außer eine andere Einheit der Klasse
  läuft neben ihr.
- **Einheit, die erst später beginnt:** Gilt an ihrem Beginn (fehlt er: an ihrer ersten Stunde mit Datum) bei der Klasse
  bisher ein späterer Stand mit Terminen als am Stichtag (etwa ab 1. Februar), werden die Stände an diesem Tag verglichen
  und die Antworten ebenso abgeleitet.

**Betroffen** ist eine Einheit nur, wenn sich ihr Stundenplan ändert (beim Tausch der A-/B-Woche: wenn sie Termine hat,
die nur in A- oder nur in B-Wochen stattfinden) und sie am Stichtag noch läuft oder erst beginnt: Ihr Ende fehlt oder
liegt nicht davor (in der Q-Phase zählt statt eines fehlenden das des Halbjahres), oder eine ihrer Stunden hat ein Datum
ab dem Stichtag. Alle anderen bleiben unberührt. Kehrt eine Klasse zurück, bietet die Vorschau auch für jede Einheit mit
Stunden ohne Termin, deren Ende in die Zeit ohne Stundenplan fällt, an, es zu verlängern. Den Hinweis bekommt eine Einheit
nur, wenn eine Stunde durch diese Änderung einen anderen Termin oder eine andere Länge bekommt, ihren Termin verliert oder
eines davon nach „Nur speichern“ noch aussteht.

**Verteilen:** `planTimesChange({params, rows, lessons, from, now, keep})` ist rein und rechnet mit dem neuen Stand.
`live` an einer Sitzung sagt, ob ihre Live-Präsentation läuft. Beginn und Ende nach Nr. 3 setzt der Aufrufer ein, bevor er
`withCalendar` aufruft (ohne Beginn ließe es die unterrichtsfreien Tage vor dem Ende weg); er kennt die anderen Einheiten
der Klasse.

1. **Fest** sind begonnene Sitzungen (Beginn erreicht; heute ohne Uhrzeit; Live-Präsentation läuft) und Zeilen mit einem
   Datum vor dem Stichtag oder vor heute. Als laufend gilt eine Live-Präsentation nur bei einer Sitzung von heute und nur,
   wenn sie heute begonnen oder weitergeschaltet wurde: Sie meldet sich auch nach dem Schließen noch als aktiv, und eine
   Probe am Vortag soll keine Sitzung festhalten. Liegt der Stichtag nicht in der Zukunft und hat eine Einheit heute eine
   feste Sitzung, beginnt das Verteilen für sie erst morgen, und alle ihre Sitzungen von heute bleiben; ihr neuer Stand
   gilt trotzdem ab dem Stichtag.
2. **Beweglich** sind alle übrigen Zeilen, auch die ohne Termin, in der Reihenfolge der Einheit – außer denen, die nach
   einem Ausfall ohne Termin bleiben sollen (`keep`, Abschnitt 7).
3. **Frei** sind die Termine nach neuem Stundenplan ab dem Stichtag, deren Beginn noch bevorsteht (ohne Uhrzeit: ab
   morgen), ohne Klausurtag und ohne die von festen Zeilen belegten, auch wenn deren Beginn von Hand geändert ist
   (`slotOfLesson`). Sie liegen zwischen Beginn und Ende der Einheit. Dafür gilt, nur zum Rechnen und ohne etwas davon zu
   speichern:
   - Fehlt der Beginn, zählt dafür ihre erste Stunde mit Datum, sonst der Stichtag (in der Q-Phase frühestens der erste
     Tag ihres Halbjahres).
   - Fehlt das Ende, zählt der frühere von zwei Tagen: das Ende des Schuljahres (Q-Phase: des Halbjahres) und der Tag vor
     der nächsten Einheit derselben Klasse. Das ist die erste, die nach dem Beginn dieser Einheit und nach ihrer letzten
     Stunde mit Datum anfängt. Ein Ende vor dem Beginn zählt wie ein fehlendes.
   - Liegt eine Stunde hinter dem Ende, zählt ihr Datum als Ende, außer nach dem Ende und bis zu diesem Tag beginnt eine
     andere Einheit der Klasse.
   - Fehlt einer anderen Einheit der Klasse der Beginn, zählt auch für sie ihre erste Stunde mit Datum; hat sie keine,
     zählt sie nicht mit.
4. Die beweglichen Zeilen bekommen der Reihe nach die freien Termine mit deren Beginn und Dauer. Ein Termin darf auch
   früher liegen als der bisherige.
5. Reichen die Termine nicht, bleiben die letzten Zeilen ohne Termin (E47).
6. Fehlt einer Einheit Beginn oder Ende (eines genügt), hat noch keine ihrer Stunden ein Datum oder eine Sitzung und sie
   selbst keinen Eintrag `plan` (Abschnitt 9, auch keinen erledigten; sonst hatten ihre Stunden schon Termine), ist sie
   ein Entwurf: Sie bekommt nur den neuen Stand, keine Termine und keinen Hinweis. Das prüft der Aufrufer vor Nr. 3.

**Beispiel aus Wunsch 4** (erfundene Termine): Montag und Dienstag 08:00–08:40, ab Mittwoch, 13.01.2027, wird der Montag
zum Donnerstag. Vorher liegen die Stunden 5 bis 8 am Mo 18., Di 19., Mo 25. und Di 26.01.; danach am Do 14., Di 19., Do
21. und Di 26.01.

**Was die Vorschau außerdem nennt:** einen Klausurtermin, der nicht mehr auf einem Unterrichtstag liegt, auch bei einem
Entwurf (er wird nie verschoben und nie belegt) · Selbstlern-Phasen, deren Termin oder deren folgende Sitzung sich ändert,
mit altem und neuem Datum (daran hängen Stationen, Musterlösung und die Zeit der KI-Hilfen), auch schon vergangene; ändert
sich nur die nächste Sitzung mit der Lehrkraft, nennt sie diese · Sitzungen ohne Einheit (sie bleiben, wo sie sind) ·
Stunden, die nach einem Ausfall ohne Termin bleiben, mit dem Weg zu einem neuen („Termine neu verteilen“ in der
Einheit) · Einheiten, die nur einen Teil der Termine ihrer Klasse haben, mit alten und neuen Terminen, auch wenn sich an
ihnen nichts ändert · geänderte Längen. Reichen die Termine nicht, bietet sie an, das Ende der Einheit zu verlängern,
höchstens bis vor den Beginn der nächsten Einheit derselben Klasse und bis zum Ende des Schuljahres (in der Q-Phase des
Halbjahres).

**„Nur speichern“** ändert Stundenplan und Stand der Einheit, aber keine Sitzung. Einzige Ausnahme sind die kommenden
Sitzungen einer herausgenommenen Klasse: Für sie gilt die Antwort aus Abschnitt 7 bei beiden Knöpfen. Der Hinweis entsteht
trotzdem und bietet „Sitzungen jetzt verschieben“ an (`pending`), außer bei einer herausgenommenen Klasse: Ihre Stunden
sind schon ohne Termin.

**Berichtigen:** Eine neue Änderung ab demselben oder einem früheren Tag ersetzt die spätere; die Vorschau sagt es. Das
gilt auch für die A-/B-Woche (4.2): Beim Tausch ändert sich nur `school_weeks`, die Sitzungen verteilt dieselbe Funktion,
`course_times` und die Stände der Einheiten bleiben. Ein eigenes „Rückgängig“ gibt es nicht.

## 7 Ausfall: Es wird immer gefragt (E39)

Trägt die Lehrkraft ein, dass eine Sitzung ausfällt, fragt Unterricks vor dem Speichern „Wie soll der Ausfall gespeichert
werden?“. Ohne Antwort wird nichts gespeichert.

| Antwort | `how` | Was geschieht |
|---|---|---|
| Verschieben | `shift` | Diese und alle folgenden Sitzungen rücken der Reihe nach auf die nächsten freien Termine, deren Beginn noch bevorsteht. Fehlt der Einheit Beginn oder Ende, gilt Abschnitt 6, Nr. 3. Hat eine folgende schon begonnen (Abschnitt 6, Nr. 1), geht nur diese Antwort nicht |
| Ohne Termin behalten | `undated` | Nur diese Sitzung verliert Datum und Beginn, alle anderen bleiben |
| In den Papierkorb | `trash` | Die Sitzung mit Material und ihrer Zeile kommt für 30 Tage in den Papierkorb, die folgenden Nummern rücken auf |

- **Der Server verlangt die Antwort.** Fehlt `how`, antwortet er mit 409 `ask_how` und der Liste der betroffenen
  Sitzungen. So speichert auch eine noch offene alte Seite nichts still.
- **Der ausgefallene Termin** steht danach in `params.cancelled`, jetzt auch am Gymnasium. Kam der Ausfall über die
  Rahmendaten, sperrt ihn der Eintrag dort. In beiden Fällen wird er weder neu belegt noch im Kalender als frei gezeigt.
- **„Ohne Termin behalten“ hält,** bis die Lehrkraft etwas anderes will. Die `uid` solcher Zeilen steht in
  `units.revise.keep`. Neuer Stundenplan, A-/B-Tausch, „Unterrichtsfreie Tage“, weitere Ausfälle und `save_unit_plan`
  lassen sie ohne Termin und verteilen die übrigen so, als gäbe es sie nicht. Einen Termin bekommen sie nur ausdrücklich:
  von Hand in Tabelle oder Sitzung, mit „Termine neu verteilen“ oder mit `extend_unit`. Hat die Zeile wieder ein Datum
  oder gibt es sie nicht mehr, fällt sie aus der Liste. Tauscht sie den Platz mit einer anderen (5.4), steht danach die in
  der Liste, die jetzt ohne Termin ist. Das Herausnehmen einer Klasse trägt nichts ein: Kommt sie zurück in den
  Stundenplan, werden die dadurch entfallenen Stunden wieder verteilt.

| Wo ein Ausfall eingetragen wird | Was heute geschieht | Künftig |
|---|---|---|
| Grundschule, „Diese Stunde fällt aus“ | verschiebt nach einer Vorschau immer | drei Antworten. Ausfall-Eintrag, Elternlink und `cancelled` entstehen in jedem Fall |
| Gymnasium, Sitzung | kein Weg | neuer Knopf „Diese Sitzung fällt aus …“, drei Antworten, ohne Ausfall-Eintrag. Die Selbstlern-Phase bleibt der Weg, wenn die Klasse trotzdem arbeiten soll |
| Einheit, „Ferien und bekannte Ausfälle“ in den Rahmendaten | speichert, ohne zu fragen; Sitzungen bleiben auf dem freien Tag stehen | drei Antworten für alle Sitzungen gemeinsam, deren Tag durch einen neuen oder geänderten Eintrag neu ausfällt. Ohne Ausfall-Eintrag; der Elternlink bleibt bei der Sitzung |
| Stundenplan, Klasse herausgenommen | – | „Ohne Termin behalten“ (empfohlen) oder „In den Papierkorb“; Termine zum Verschieben gibt es dann keine |
| Stundenplan, einzelner Termin entfällt | – | die Vorschau aus Abschnitt 6 ist die Rückfrage |
| Einstellungen, „Unterrichtsfreie Tage“ | fragt schon („Nur speichern – Sitzungen bleiben“ oder verschieben) | bleibt |

- **Papierkorb:** Einträge der Lehrkraft tragen `actor` „lehrkraft“ (heute steht dort immer „claude“). Der Schnappschuss
  enthält zusätzlich Zeile, Platz und Kompetenz. Beim Wiederherstellen kommt die Zeile ohne Termin an ihren alten Platz
  zurück, höchstens ans Ende, und gilt dann wie „Ohne Termin behalten“. Alter Platz heißt: hinter der nächsten noch
  vorhandenen Stunde, die damals davor stand (der Schnappschuss kennt die Reihenfolge); so stimmt er auch, wenn mehrere
  Stunden fehlen. Ihr Ausfall steht im Hinweis danach als „ohne Termin behalten“. Alles steht in einem Batch, der abbricht, wenn sich die Einheit oder etwas an der Sitzung geändert hat. Die Sitzung folgt ihrer Zeile auch im Leeren: Hat
  die Zeile kein Datum, verliert sie Datum und Beginn aus dem Schnappschuss (`fitLessonIntoUnit` übernimmt heute nur ein
  gesetztes Datum). Sonst gälte sie als gehalten und öffnete sich für Schüler:innen oder Eltern. Zeilen, zu denen es noch
  keine Sitzung gibt, wandern nie in den Papierkorb; sie bleiben ohne Termin in der Einheit.
- **Rückgängig** gibt es wie heute nur für die Krankmeldung der Grundschule, solange sich die Einheit nicht geändert hat,
  und nicht nach „In den Papierkorb“.
- **Andere Löschungen der Lehrkraft** („Sitzung löschen“, „Einheit löschen“) bleiben wie heute sofort endgültig.

## 8 Kompetenz

### 8.1 Je Sitzung: `units.competences`

`{uid: {bereich, text}}` als JSON, `NULL` ohne Einträge. `bereich` ist ein Name aus der Liste des Fachs, `text` ein kurzer
Satz, was die Lerngruppe danach kann (einzeilig, ohne Steuerzeichen, höchstens 240 Zeichen, darf fehlen). In Texten für
Claude steht beides in Anführungszeichen; Ansichten setzen es als Text, nie als HTML. Die Grundschule hat keine Kompetenz.

- Eine Lesefunktion legt sie als `kompetenz` in die Zeilen, eine Schreibfunktion trennt sie wieder ab. Kein anderer Code
  fasst die Spalte an; Verschieben und Verteilen berühren sie nicht.
- Fehlt `kompetenz` in einer Anfrage, bleibt der gespeicherte Wert (ein alter, noch offener Browser-Tab löscht nichts);
  `null` leert ihn. Einträge zu nicht mehr vorhandenen Zeilen fallen beim Speichern weg.
- Maßgeblich ist die Angabe an der Zeile. Weitergabe, PDF, Einheit als Datei und Ansicht für Kolleg:innen zeigen dieselbe.
- Bestehende Einheiten bekommen nichts von selbst (E47).

### 8.2 Je Fach: Tabelle `competences`

Schlüssel (`subject`, `level` „sek1“ oder „ob“), dazu `names` (JSON-Liste), `source` („claude“ oder „lehrkraft“),
`previous` (die Liste davor mit ihrer Herkunft), `updated_at`. Nicht in der Einstellung `subjects`: Die wird bei jedem
Speichern der Fach-Einstellungen ganz neu geschrieben.

- **Welche Liste gilt (E40):** Jahrgänge 5–10 „sek1“; E- und Q-Phase „ob“, ist sie leer, „sek1“. Quelle in der Oberstufe
  ist das KCGO, sonst das Kerncurriculum Sek I.
- Speichern hebt die Liste davor in `previous` auf. Ersetzt Claude eine Liste von Claude, bleibt eine Liste der Lehrkraft
  in `previous` stehen; so geht sie auch nach mehreren Versuchen nicht verloren. Eine unveränderte Liste ändert nichts.
- Je Liste 1 bis 12 Namen, je einzeilig und höchstens 80 Zeichen, ohne Doppelte und Steuerzeichen. Was nicht passt, wird
  abgelehnt, nicht gekürzt.
- Im Code und in den Texten für Claude stehen keine Namen von Kompetenzbereichen. Einzige Ausnahme ist die Reihenfolge
  nach 8.3.
- Ein gespeicherter Name wird nie gelöscht oder abgelehnt, weil sich die Liste ändert; er heißt dann „nicht in der Liste“.

### 8.3 Reihenfolge in Politik und Wirtschaft (E41)

`kompetenzFolge(rows, liste)` ist rein. Es erkennt die drei Glieder an „analys“, „urteil“ und „handlung“ irgendwo im
Namen, auch mitten im Wort, Groß- und Kleinschreibung egal; andere Bereiche stehen außerhalb der Kette. Kommt ein Glied,
bevor das vorige einmal dran war, meldet es das, je Glied nur bei der ersten Stunde. Ein Name mit zwei Gliedern zählt für
beide. Hat ein Glied keinen passenden Namen in der Liste, entfällt es, und das davor zählt als voriges. Zurückgehen ist
erlaubt. Fehlt vorher bei einer Sitzung die Kompetenz, meldet es nichts. Gespeichert wird in jedem Fall.

## 9 Hinweis „Einheit überarbeiten“

`units.revise.items[]` kennt heute `free` (unterrichtsfreie Tage) und, ohne `kind`, die Krankmeldung. Aus ihr wird der
Ausfall an beiden Schulen: Er bekommt `how` nach Abschnitt 7 (ältere ohne `how` gelten als „shift“), dazu `lost`, wenn beim
Verschieben für die ausgefallene Stunde selbst kein Termin mehr frei war (dann nennt sie kein Text „verschoben“); fallen
über die Rahmendaten mehrere zugleich aus, entsteht je Stunde einer. Am Gymnasium hat er
keine `placeholderId`, und kein Text nennt dort eine Krankheit. Neu ist `plan`: `{id, kind: "plan", date (gültig ab),
moved, pending (noch nicht verschoben), at, lengths}`, dazu `trashed` (so viele Stunden einer herausgenommenen Klasse kamen in den Papierkorb). `moved` zählt die Stunden mit neuem Tag oder Beginn, nicht die ohne
Termin und nicht die nur mit neuer Länge; welche Zeilen ohne Termin sind, steht wie heute in `undated`. Ein neuer Eintrag
`plan` ersetzt die mit gleichem oder späterem Datum. Entsteht bei einer betroffenen Einheit keiner, entfallen von diesen
nur die mit `pending`: Die Sitzungen liegen dann wieder auf den geltenden Terminen.

- Jede Stelle, die heute „`free`, sonst Krankmeldung“ unterscheidet, muss die dritte Art kennen; sonst zeigt sie den neuen
  Stundenplan als Krankmeldung. Was mit der Stunde geschah („verschoben“, „ohne Termin“, „im Papierkorb“), sagt überall
  dieselbe Funktion; heute behaupten alle Stellen „verschoben“.
- Nach „Ohne Termin behalten“ und nach Ausfällen am Gymnasium entsteht der Hinweis nach denselben Regeln.
- Er erscheint an drei Stellen (Wunsch 4): in der Einheit, unter dem Kalender und in den Einstellungen. Alle drei lesen
  dieselbe Liste, die der Server aus `units.revise` bildet; „Erledigt“ entfernt ihn überall. Erledigt ist er auch, wenn
  Claude die Einheit überarbeitet hat: mit `save_unit_plan` wie heute, künftig auch mit `update_unit_row` und der Angabe
  `ueberarbeitet: true`. Steht das Verschieben noch aus (`pending`, nach „Nur speichern“), bleibt er stehen (Ausnahme in
  der Grundschule: 3.H4, A5).
- **Erledigtes kehrt nicht zurück:** Wird der Hinweis geschlossen (`open` falsch), bekommen seine Einträge mit `pending`
  stattdessen `done`; kommt danach ein neuer dazu, bekommen es alle vorhandenen. Hinweis, Liste, Prompts, `get_unit` und
  `get_lesson` lassen solche weg, und `reviseSeen` vergleicht nur die übrigen; heute kehren sie zurück. Gespeichert und an
  die Seiten ausgeliefert werden sie weiter, denn die Seite des Ausfall-Eintrags liest sie. Bleibt kein Eintrag ohne
  `done` übrig (etwa beim Berichtigen), wird der Hinweis geschlossen.

## 10 Alte Daten zuordnen

`assignCourses(db)` gibt Einheiten, Sitzungen und Kurseinstellungen, die es schon gibt, einen Eintrag. Es läuft nach
`ensureSchema`, nach dem Wiederherstellen aus dem Papierkorb und beim nächtlichen Aufräumen. Mehrfach ausgeführt ändert
es nichts. Es rechnet mit wenigen Anweisungen für alle Zeilen auf einmal. Nach `ensureSchema` läuft es je Prozess einmal
(ein gemerktes Versprechen, nach einem Fehler neu, höchstens alle zehn Sekunden), nach dem Wiederherstellen und nachts
jedes Mal. Es wirft nie: Scheitert es, startet Unterricks trotzdem.

1. Jeder Grundschulkurs bekommt seinen Eintrag mit derselben Kennung. Einträge der Grundschule ohne Kurs, Einheit und
   Sitzung fallen weg.
2. **Einheiten**, deren `course_id` fehlt, auf keinen Eintrag zeigt oder nicht zu Fach und Lerngruppe passt: Schuljahr
   nach `assignYears` in `worker/schoolyear.js` (erste Sitzung mit Termin, sonst Beginn der Einheit, sonst das laufende).
   Ein vertipptes Jahr (vor 2000 oder nach 2199) zählt als das laufende. Fehlt der Eintrag, entsteht er.
3. **Sitzungen** übernehmen `course_id` von ihrer Einheit. Nur lose Sitzungen gehen nach ihrem eigenen Datum.
4. **Kurseinstellungen und gemischte Kurse** (Klassen in `subjects.courses`), zu denen es für Fach und Lerngruppe in
   keinem Schuljahr einen Eintrag gibt, bekommen einen im laufenden. Leere Einstellungen und Klassen, die zu einem
   gemischten Kurs gehören, werden übergangen und als gesehen vermerkt (`mirror_at` gleich `updated_at`, Abschnitt 11).
   Eine so vermerkte Zeile legt nie einen Eintrag an; sonst entstünde eine Klasse von selbst, sobald sie den gemischten
   Kurs verlässt. Hat der vorige Stand eine Klasse geändert, die nur vergangene Einträge hat, entsteht der Eintrag des
   Schuljahres, in dem er sie geändert hat, mit genau dem Geänderten (Abschnitt 11). Hat er sie unverändert gespeichert
   oder nur geleert, entsteht keiner; ebenso, wenn die Klasse damals oder im Schuljahr des neuen Eintrags zu einem
   gemischten Kurs gehört. Hat er auch dessen Klassen geändert, zählen für damals ebenfalls die neuen. Wann er das tat,
   steht nirgends, und eine Klasse, die er aus dem Kurs genommen hat, soll ihren Stundenplan nicht verlieren. Hat er die
   Klassen eines Kurses geändert, den es nur in vergangenen Schuljahren gibt, entsteht der Eintrag des laufenden; der
   vergangene behält seine.
5. **Erster Stundenplan** eines Eintrags ohne Zeile in `course_times`: beim Eintrag von heute die Kurseinstellungen, sonst
   der Plan der jüngsten Einheit. Eine leere Liste in den Kurseinstellungen heißt „nicht eingetragen“, dann gilt die
   nächste Quelle. In der Q-Phase gilt der Plan des zweiten Halbjahres ab dem 1. Februar, wenn er nicht leer und ein
   anderer ist. Schülerzahl: die des Halbjahres, das gerade läuft, sonst der letzte bekannte Wert. Hat die Lerngruppe
   schon einen anderen Eintrag, zeigt die Zeile dessen Schuljahr. Dann zählt nur, was der vorige Stand geändert hat, und
   nur für den Eintrag, zu dem die Änderung gehört (Abschnitt 11).

`assignCourses` schreibt an Einheiten und Sitzungen nur `course_id`, nie `updated_at`, `version` oder `source`; sonst
hielten „Schuljahr löschen“ und „Zurücksetzen“ die Inhalte für geändert. In einer leeren Datenbank legt es nichts an.

## 11 Zurückrollen und wieder vorwärts

- **Spiegel:** Mit jeder Änderung an `courses` und `course_times` schreibt der neue Code im selben Batch `course_settings`
  (in der Q-Phase für beide Halbjahre) und die Klassen gemischter Kurse in `subjects.courses`, jeweils für den Eintrag von
  heute. Beim nächtlichen Aufräumen schreibt er sie neu, wenn eine geplante Änderung gültig wird oder das Schuljahr
  wechselt.
- **Hat der vorige Stand etwas geändert?** `course_settings` bekommt die Spalte `mirror_at`; der neue Code setzt sie
  gleich `updated_at`, der alte lässt sie stehen. Wo beide verschieden sind, übernimmt `assignCourses` die Einstellungen
  ab dem Tag dieser Änderung. Ist `mirror_at` leer, kennt der neue Code die Zeile noch nicht: Entsteht ihr Eintrag in
  diesem Lauf (beim allerersten immer), gilt nur Abschnitt 10; gab es ihn schon, wird sie übernommen, wobei Leeres
  nichts löscht. Danach ist `mirror_at` gesetzt. Übernommen wird nur, was von dem abweicht, was am Tag des letzten
  Spiegelns galt, Stundenplan (ohne A-/B-Angabe) und Schülerzahl je für sich: Der vorige Stand speichert immer beides
  zusammen. In der Q-Phase gilt eine übernommene Zeile nur für ihr Halbjahr. Für gemischte Kurse vergleicht es
  `subjects.courses` mit `members_mirror`, das nur der Eintrag von heute trägt: Steht dort nichts und hat der Eintrag
  eigene Klassen, wird nur gespiegelt, nicht übernommen; sonst wanderten nach dem 1. August die Klassen des Vorjahres in
  den neuen Eintrag. Hat der Eintrag von heute keine eigenen, trägt er dort die Liste, die gerade gilt: Sie ist damit
  gesehen und legt keinen Eintrag an, sonst entstünde ein gelöschter Kurs wieder. Hat der vorige Stand Klassen
  zusammengelegt, gilt Abschnitt 3.5: Was dem Kurs an Stundenplan und Schülerzahl fehlt, übernimmt er von ihnen, danach
  fallen ihre leeren Einträge dieses Schuljahres weg.
- **Was dabei verloren gehen darf:** Der vorige Stand kennt keine A-/B-Wochen und rechnet solche Termine wöchentlich;
  speichert er eine Einheit oder Kurseinstellung, fällt die Angabe weg. Eine Änderung, die erst in der Zukunft gilt,
  rechnet er sofort. Den Hinweis `plan` zeigt er als Krankmeldung; speichert er ihn, geht `keep` (Abschnitt 7) verloren.
  Einheiten, Sitzungen und Kompetenzen bleiben.

## 12 Adressen, Routen, Abfragen

- **Seiten:** Übersicht `#/lk/klassen`, Klassenseite `#/lk/klassen/<Kennung>`, für beide Schulen gleich. Die alten
  Adressen (`#/lk/gymnasium`, `#/lk/grundschule`, `#/lk/f/…`, `#/lk/grundschule/k/…`) leiten mit `location.replace`
  weiter: Fach allein zur Übersicht, Fach und Klasse zum Eintrag von heute. Lesezeichen und Verweise in Chats bleiben
  gültig.
- **Routen:** Jede neue Route der vier Pakete beginnt mit `requireTeacher` (einen gemeinsamen Schutz davor gibt es nicht),
  prüft Fach und Kennung gegen ein festes Muster und liest den Rumpf mit Grenze. Ein Test je Route belegt 401 ohne
  Anmeldung.
- **Routen der Klassen:** `GET` und `POST /api/teacher/courses`, `GET`, `PATCH` und `DELETE
  /api/teacher/courses/<Kennung>`; die Listen der Einheiten und Sitzungen nehmen zusätzlich `?course=<Kennung>`.
  Unbekannte Kennung: 404 `not_found`.
- **Routen des Stundenplans (3.H4):** `POST /api/teacher/timetable/preview` (speichert nichts), `POST
  /api/teacher/timetable` und `PUT /api/teacher/school-weeks`; die Vorschau dient allen drei Wegen (Änderung ab einem Datum,
  eine Einheit nachträglich verschieben, A-/B-Wochen tauschen). Die offenen Hinweise liefert `GET /api/teacher/schedule`.
- **Konnektor:** Die Listen nennen zusätzlich das Schuljahr und nehmen es als freiwilliges Argument. `klasse` bleibt in
  der bisherigen Schreibweise („Q1-GK“).
- **Nachbarsitzungen** (vorige, nächste, Fälligkeit der Hausaufgabe, Zwischenstopp) suchen alle mit derselben Bedingung:
  gleiche `course_id`, oder die andere Sitzung hat keine und Fach und Klasse gehören zur selben Lerngruppe. So wird die 8A
  des Vorjahres nie zur vorigen Stunde der neuen, und ein Zwischenstopp Ende Januar kommt in der ersten Q2-Stunde an. Hat
  die eigene Sitzung keine `course_id`, gilt für sie die heutige Bedingung (gleiches Fach, gleiches `klass`). Hat die
  Abfrage die Spalte gar nicht mitgelesen (`undefined`), wirft die Funktion einen Fehler. Die Bedingung steht als drei
  einzelne Zweige da (`neighbourSql`), damit SQLite für jeden einen Index nimmt. An Schüler:innen geht `course_id` nie.
- **Indizes:** `lessons(course_id, lesson_date)` und `units(course_id)`.

## 13 Umzug, Papierkorb, Schuljahr

- **Kopie für „test“:** Die neuen Tabellen und Spalten sind Inhalt (`test/unit/server-umzug-schema.test.mjs`). Der
  Prüfbericht zeigt ihre Zeilenzahl öffentlich; das ist unbedenklich.
- **Papierkorb:** Ein Schnappschuss kommt mit allen Spalten zurück, auch mit einer `course_id`, die es nicht mehr gibt.
  Eine einzelne Sitzung übernimmt `klass` und `course_id` von ihrer Einheit; danach läuft `assignCourses`. Entsteht dabei
  die Klasse neu, weil sie inzwischen gelöscht ist, sagt es ein Hinweis: Ihre Schülerzahl kennt niemand mehr, bei einem
  gemischten Kurs auch seine Klassen nicht. Bis sie eingetragen sind, tritt dort niemand mit dem Sitzungscode bei. In der
  Grundschule bleibt die heutige Meldung, wenn der Kurs fehlt.
- **„Schuljahr löschen“ und „Zurücksetzen“** lassen Klassen und Stundenpläne stehen, wie es dort heute steht. Leere
  Klassen löscht die Lehrkraft von Hand.

## 14 Was spätere Pakete hier finden

| Paket | braucht |
|---|---|
| 4.H6 Podcast | Tage und das Ende der letzten Stunde „laut Zeitplan“: Sitzungen mit Datum, dazu Termine ohne Sitzung aus `daysSchedule` (`courseSlots` allein kennt Ausfälle der Einheiten nicht) |
| 5.H1 KI-Dienst | Warnzeile auf der Startseite: im selben Kasten wie die Hinweise zur Sicherung |
| 6.H3 Schülerkonten | Klasse in den Jahrgängen 5–11, in der Q-Phase nur „Q1/Q2“ oder „Q3/Q4“ – das ergibt sich aus `group_key` (`Q12-…`, `Q34-…`). Das Konto merkt sich die Klasse mit ihrem Schuljahr |
| 7.H* Feibeitsblatt | Kursbezeichnung und Auswahl des Kurses: `courses.id` |
| 4.H7 Datenschutz | Stundenplan, Klassenliste und Schülerzahl gehen heute schon über den Konnektor an Claude; ob der Hinweis das nennt, klärt 4.H1 |
