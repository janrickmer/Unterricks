# Landkarte: wo liegt was

Stand 11.12.2026 (Commit `de7c2f1`, Nachtrag 75), stichprobenhaft am Code geprüft. Zeilenangaben sind Einstiegspunkte und
verschieben sich – im Zweifel sucht der Agent `sucher`. Wer einen Bereich umbaut, aktualisiert hier seinen Abschnitt.
Einzelheiten stehen in `docs/ARCHITEKTUR.md` (rund 5 300 Zeilen – nie ganz lesen, gezielt über den Agenten `leser`).

## 1 Überblick

| Ordner | Umfang | Inhalt |
|---|---|---|
| `public/` | 132 Dateien (123 Text), rund 40 000 Zeilen | Oberfläche ohne Framework: ES-Module, eine `styles.css`, `fonts/` |
| `worker/` | 35 Dateien, rund 13 200 Zeilen | Server (Cloudflare Worker): Routen, Datenbank, Live-Raum, KI, Konnektor |
| `server/` | `start.mjs` + `laufzeit/` (11 Dateien, rund 1 850 Zeilen) | Node-Laufzeit für den eigenen Server (seit 1.H2/1.H3, Abschnitt 16) |
| `test/unit/` | 153 Testdateien + 3 Hilfsdateien, rund 49 100 Zeilen | `node --test`, rund 1 880 Tests |
| `test/e2e/` | `run.mjs` (rund 5 100 Zeilen) + Module, `schritte.mjs`, `filter.mjs`, rund 14 100 Zeilen | Playwright gegen `wrangler dev --local`, etwa 30 Minuten |
| `scripts/`, `docs/` | `build.mjs`, `fbanalog-sync.mjs`; `ARCHITEKTUR.md`, `umbau/` | dazu `README.md` (rund 1 600 Zeilen), `DESIGN.md` (rund 980), `PRODUCT.md` |

Befehle: `npm run build` · `npm test` (Unit) · `npm run test:e2e` · `npm run dev` (lokal mit wrangler) · `npm run start` (Node-Laufzeit,
Abschnitt 16). Node ab 22.
`wrangler` ist auf 4.145.0 festgelegt. Playwright steht seit Paket 0.H2 mit `1.63.0` in `package.json`.

## 2 Bindungen und Umgebungswerte (`wrangler.jsonc`)

| Name | Art | Benutzt in | Benutzte Methoden |
|---|---|---|---|
| `ASSETS` | statische Dateien aus `dist/` | `index.js:360`, `render.js:106` (Schriften) | `fetch` |
| `DB` | D1 `unterricks-db` | überall über `c.db`; direkt in `index.js`, `live.js` | `prepare`/`bind`/`first`/`all`/`run`/`batch`, `meta.changes`, `meta.size_after` (`files.js:57–65`); kein `exec`, kein `last_row_id` |
| `FILES` | R2 `unterricks-files` (EU) | `files`, `podcast`, `trash`, `substitute`, `bases`, `cards`, `reset`, `lessons`, `gs` | `put` (immer mit `httpMetadata.contentType`), `get` (auch mit `range`), `delete` (auch Listen bis 1 000), `list` (`prefix`, `cursor`, `limit`); kein `head`, kein `customMetadata` |
| `LIVE` | Durable Object `LiveRoom` (SQLite-Klasse) | `live.js:757` (`stub`), dazu `files`, `lessons`, `reset`, `student`, `trash`, `beamer` | `idFromName(lessonId)` → `get` → `fetch("https://live/…")` |
| `AI` | Workers AI | `ai.js:198–204` | `run(model, inputs, {signal})` |
| `BROWSER` | Cloudflare Browser Run | `render.js:191`, `:288` | `quickAction("pdf", body)` |

Variablen: `FEIBEITSBLATT_API` (`index.js:274`; nur für `/api/config` und CSP), `FEIBEITSBLATT_URL` (`index.js:41`,
`student.js:282`, `substitute.js:576`), `PAGES_ORIGINS` (`lib.js:211`, CORS für GitHub Pages). Secrets: `SETTINGS_SECRET`
(`lib.js:103`, Pflicht: signiert Links, versiegelt KI-Schlüssel und Eltern-/Kollegiums-Token; nicht auslesbar),
`SETUP_CODE` (optional). Tests/Feinsteuerung: `RENDER_MOCK_URL`, `RENDER_GAP_MS`, `STORAGE_LIMIT_BYTES`, `DB_LIMIT_BYTES`, `DEV_*`.

## 3 Server: Einstieg und Routen (`worker/index.js`)

- `export default { scheduled, fetch }` (`:333–363`); `LiveRoom` wird aus `live.js` re-exportiert (`:30`).
- `fetch`: `/mcp` und `/mcp/<token>` → `mcp.js` · `/api/*` → CORS, dann `handleApi` (`:289–311`) · alles andere →
  `env.ASSETS.fetch` plus Sicherheits-Kopfzeilen samt CSP (ab `:386`).
- **Eine zentrale Tabelle `ROUTES`** (`:42–285`, rund 225 Einträge `[Methode, Regex, Handler, {noDb}]`), linear
  durchsucht; Pfad passt, Methode nicht → 405, sonst 404. Vor jeder Route mit Datenbank laufen `ensureSchema` und
  `coursesReady` (`classes.js`: Klassen für ältere Einheiten und Sitzungen, einmal je Prozess) und `rowsReady`
  (`units.js`: Termine, die nur in der Sitzung stehen, in die Zeile der Einheit), ebenso vor `/mcp`.
- `scheduled`: `cleanupStatements` (`db.js`), `cleanupRound` (`reset.js`), `cleanupPodcasts`, `purgeTrash`,
  `assignCourses` (`classes.js`, 3.H2), `fillRows` (`units.js`) – auf dem eigenen Server einmal je Nacht (Abschnitt 16), bei Cloudflare nie. Dazu räumt
  jede hundertste `/api`-Anfrage auf (ohne `cleanupRound`). Protokolle bei Cloudflare sind aus (Adressen enthalten signierte Links).

Routen → Modul (alle unter `/api`, Lehrkraft-Routen unter `/api/teacher`):

- `auth.js`: `teacher/{status,salt,setup,login,logout,me,password,verify-password,devices/forget,fb-link}`,
  `student/{login,profile}` · `student.js`: übrige `student/*` · `index.js`: `health`, `config`
- `lessons.js`: `teacher/lessons*` (Kern, Chat, Schulportal, `fb-drafts`, `sheets`, `reveal`, Import) · `units.js`:
  `teacher/units*`, `teacher/schedule` · `gs.js`: `teacher/gs/courses*`, Ausfall einer Sitzung beider Schulen (`…/cancel`, gemeinsame Teile in `ausfall.js`) · `courses.js`:
  `teacher/course-settings` (der Eintrag von heute) · `classes.js` (3.H2): `teacher/courses*` · `competences.js` (3.H3): `teacher/competences/<fach>` ·
  `timetable.js` (3.H4): `teacher/timetable/preview` (speichert nichts), `teacher/timetable`, `teacher/school-weeks` ·
  `freedays.js`: `teacher/free-days*` · `schoolyear.js`: `teacher/schoolyears*`
- `files.js`: `teacher/files/*`, `…/{files,texts,links,print,designs,presentation,tafel}`, `render`, `storage`, öffentlich
  `dl`, `slide`, `tafel` · `cards.js`: `…/cards*`, `card/…` · `bases.js`: `subjects`, `teacher/subjects*`, `bases*`,
  `base/<id>` · `printjobs.js`: `teacher/print-next`, `teacher/print-days`, `teacher/print-day` · `podcast.js`: `teacher/podcast*`, `podcast/<id>`
- `live.js`: `…/{live-ticket,live,polls*,collects*}`, `live/<id>` · `beamer.js`: `…/beamer*`, `beamer/*` ·
  `substitute.js`: `…/substitute/*`, `…/selbstlern/*`, `…/escape` (Regeln und Texte: `public/selbstlern.js`; Folien je Station `slidesByStation`, `moveFolien`, Fallbeispiele `casesOf`; Schüleransicht `public/selbstlernview.js`)
- `parents.js`: `…/parent-link`, `…/parents*`, `eltern/*` · `colleagues.js`: `teacher/colleague-links*`, `kollegium/*`
- `ai.js`: `teacher/ai*` · `mcp.js`: `teacher/mcp` · `fbrevise.js`: `teacher/fb-revisions*` · `trash.js`:
  `teacher/trash*` · `reset.js`: `teacher/reset*`, `backup` · `render.js`: `health/pdf` · `sicherung.js` (1.H6): `teacher/sicherung*`,
  `sicherung/download` – nur mit `env.SICHERUNG` der Laufzeit, sonst 404 · `umzug.js` (1.H7): `umzug/*` – Methode `*`, `noDb`; ohne gültige Signatur
  wie eine unbekannte Route (Abschnitt 18)

Ohne eigene Route (Hilfsmodule): `lib.js` (Antworten, Signieren, Versiegeln, CORS), `db.js`, `contents.js` (Phasentexte),
`fbedit.js`, `gssteps.js`, `livestate.js`.

## 4 Datenbank (`worker/db.js`)

- `SCHEMA` (`:2 ff.`, `CREATE TABLE/INDEX IF NOT EXISTS`), `COLUMNS` (`:104 ff.`, nachträgliche Spalten), `INDEXES`
  (`:260 ff.`), `ensureSchema` (`:280–312`, einmal je Laufzeit-Instanz). Keine Migrationsdateien: fehlende Spalten ergänzt
  ein Batch `ALTER TABLE … ADD COLUMN` nach `PRAGMA table_info` – Schemaänderungen nur additiv.
- **Klassen, Stundenplan, Kompetenzen (3.H2):** `courses` (ein Eintrag je Lerngruppe, Fach und Schuljahr, beide Schulen),
  `course_times` (sein Stundenplan, je Zeile „gültig ab“), `school_weeks` (welche Woche eine A-Woche ist),
  `competences` (Kompetenzbereiche je Fach und Stufe, `worker/competences.js`, reine Regeln `public/competences.js`, seit 3.H3). Einheit und Sitzung zeigen mit `course_id` auf ihren Eintrag und behalten `klass`. Das
  gemeinsame Modell steht in `docs/umbau/DATENMODELL.md`; geschrieben und gelesen wird es in `worker/classes.js`.
- 32 Tabellen. Zugang: `settings`, `teacher`, `teacher_tokens`, `trusted_devices`, `locks` · Unterricht: `lessons`, `chat`,
  `files`, `slides`, `units`, `substitutes`, `courses`, `course_times`, `school_weeks`, `competences`, `gs_courses`,
  `free_days`, `course_settings` (nur noch Spiegel für das Zurückrollen; liest nur `classes.js`) · Schüler:innen:
  `student_devices`, `student_access` · altes Feibeitsblatt: `fb_sheets`, `fb_drafts`, `fb_revisions` · Grundlagen:
  `bases`, `base_pages` · Betrieb: `reset_queue`, `render_gate`, `render_usage`, `beamer_pairs`, `podcasts`,
  `colleague_links`, `trash`.
- SQL, das ein Ersatz für D1 können muss: `RETURNING`, `ON CONFLICT … DO UPDATE/NOTHING`, `INSERT OR IGNORE`,
  `json_each`/`json_extract`/`json_valid`/`json_object`, ein partieller Index. Nicht benutzt: Fensterfunktionen, FTS, Trigger.
- `settings` (`getSetting`/`setSetting`, `db.js:314–321`, Wert als JSON): `ai` (`ai.js:60`, `:297`), `subjects`
  (`bases.js`), `mcp` (`mcp.js:1784 ff.`), `fb_link` (`auth.js:182 ff.`), `storage_used` (`files.js:63–73`),
  `timetable:<Kennung>` (`timetable.js`, 3.H4: Antwort eines Speicherns, einen Tag lang).
- Für die Wünsche wichtig: `units.rows` ist JSON (je Zeile u. a. `uid`, `date`, `minutes`, `time`) und maßgeblich; Datum,
  Beginn und Dauer der Sitzungen folgen ihr an beiden Schulen im selben Batch (`mirrorStmt` in `units.js`, umgekehrt
  `updateLesson` in `lessons.js`). Wochentage stehen je Klasse in `course_times` und als Kopie der Einheit in
  `units.params.weekdays` (jüngster Stand), `units.times_before` hält frühere. Wer `params` liest und daraus Termine rechnet,
  liest `times_before` mit (`paramsOf`, `paramsCal`). Einen neuen Stundenplan ab einem Tag schreibt nur `worker/timetable.js` (3.H4):
  Klasse, Einheiten, Sitzungen und Hinweis in einem Batch, ganz oder gar nicht – seine erste Anweisung prüft alle Versionen und bricht
  sonst ab, und was gespeichert wird, muss die Prüfsumme der Vorschau haben. Gerechnet wird in `planning.js` (`planTimesChange`,
  `followTimes`, `setTimesFrom`). Hatte eine Klasse je Termine, ändert kein anderer Weg sie mehr. Ein Ausfall (3.H4, DATENMODELL 7) verlangt immer
  eine Antwort (`how`; sonst 409 `ask_how`): `routeLessonCancel` (`gs.js`), `breakHits`/`breakPlans` für die Rahmendaten (`ausfall.js`, gerufen in
  `routeUnitPatch`), `answersFrom` für eine herausgenommene Klasse (`timetable.js`). Stunden, die danach ohne Termin bleiben sollen, stehen in
  `units.revise.keep`: Wer Termine verteilt, gibt sie als `keep` mit; wer Zeilen speichert, zieht die Liste nach (`reviseRows`, `keepFields` in `units.js`).
  In den Papierkorb kommen sie mit `trashForCancel` (`trash.js`), im selben Batch und an die Version der Einheit gebunden (`unitGuard`). Die laufende Nummer liefert `rowNumber` (`planning.js`), gespeichert
  ist sie nicht. Die Kompetenz je Stunde steht in `units.competences`, an den Zeilen als `kompetenz` nur beim Lesen.
- Vorige und nächste Sitzung suchen alle Abfragen mit **einer** Bedingung: `neighbourSql` und `courseIdOf` (`classes.js`).

## 5 Dateien (R2, `worker/files.js`)

Schlüssel: `l/<sitzung>/f/<datei>` (Varianten `-bis`, `-ohne-notizen`), `l/<sitzung>/p/<datei>/<n>.img` (Folien,
Bildkarten), `l/<sitzung>/t/<datei>/<n>-<v>.jpg` (Tafelfoto) – alle `files.js:37–42` · `b/<id>.pdf` (Planungsgrundlagen,
`bases.js:78`) · `podcast/<id>` (`podcast.js:14`) · `trash/<id>.json` (`trash.js:28`). Ausgeliefert wird über signierte
Links (`/api/dl`, `/api/slide`, `/api/tafel`; `signLink`/`checkLink` in `lib.js:110–114`). Speichergrenze und Zähler:
`files.js:44–73`.

## 6 Anmeldung

- **Lehrkraft** (`auth.js`): PBKDF2 im Browser (600 000 Iterationen); der Server speichert nur den SHA-256 des
  abgeleiteten Schlüssels. Sitzungstoken 30 Tage als Hash in `teacher_tokens`, nur als `Authorization: Bearer` (keine
  Cookies). Sperre nach Fehlversuchen je Gerät (`:80–96`).
- **Schüler:innen** (`auth.js:207–233`, `student.js:96–177`): ohne Passwort; Geräte-Token (`student_devices`), Zugang zu
  einer Sitzung über Sitzungscode oder Schüler-Link (`student_access`). Startsperre: frei erst ab Beginn der Stunde
  (`started()`, `student.js:99`; 403 `not_started`, `:174`).
- **Eltern** (Grundschule, `parents.js`) und **Kollegium** (`colleagues.js`): geheimes Token, gespeichert als Hash plus
  versiegelte Kopie. Elternvorschau der Lehrkraft: `routeTeacherParentPreview` (`parents.js:211`), `#/lk/eltern/<id>`.

## 7 Live-Raum (`worker/live.js`, `worker/livestate.js`, `worker/beamer.js`)

- `class LiveRoom extends DurableObject` (`live.js:52`), **ein Raum je Sitzung** (`idFromName(lessonId)`, `:757`).
  `livestate.js` enthält die reinen Zustandsfunktionen (`liveReduce`, `timerReduce`, `videoReduce`, `pollReduce`,
  `collectReduce`, `plenumReduce`) – ohne Cloudflare-Bezug.
- Benutzte Durable-Object-Schnittstellen: `storage.get`/`put`/`delete` (einzeln und als Objekt bzw. Liste),
  `storage.list({prefix})`, `setAlarm` und `alarm()` (`:158`, `:188`), schlafende WebSockets mit
  `acceptWebSocket(server, [rolle])` (Tags `teacher`/`student`/`beamer`, `:431`), `getWebSockets(tag)`, `getTags`,
  `serializeAttachment`/`deserializeAttachment`, `setWebSocketAutoResponse` (`:55`), `webSocketMessage`/`Close`/`Error`.
  Nicht benutzt: `storage.sql`, `deleteAll`, `getAlarm`, `deleteAlarm`, `blockConcurrencyWhile`.
- Interne Pfade (`stub.fetch("https://live/…")`): `/ws`, `/state`, `/reset`, `/reveal`, `/beamer-gen`, `/beamer-reset`,
  `/polls`, `/poll-vote`, `/poll-reset`, `/collects`, `/collect-add`, `/collect-hide`, `/collect-reset`, `/plenum-rate`,
  `/tafel`.
- Der Raum schreibt selbst in die Datenbank (`this.env.DB`: Umfragen, Sammlungen, Wippe-Freischaltungen, „gesehen“), aber
  nicht in die Dateiablage.
- Auf dem eigenen Server (seit 1.H3) stellt `server/laufzeit/raeume.mjs` `env.LIVE` bereit (Abschnitt 16); `live.js` bleibt unverändert.
- Browser: `public/presenter.js` (Präsentation zeigen, „Bis hier gezeigt“ `:355`), `public/beamer.js`, `public/inclass.js`,
  `public/collects.js`, `public/wippe.js` (Schüler-Wippen liegen bisher nur im Browser der Schüler:innen).

## 8 KI-Schicht (`worker/ai.js`)

- Anbieter (`PROVIDERS`, `:9–22`): `gemini`, `groq`, `cerebras`, `openrouter`, `custom` – alle OpenAI-kompatibel über
  `fetch(base + "/chat/completions")` (`:213`) – und `cloudflare` (Bindung `env.AI`, ohne Schlüssel). Claude ist hier
  nicht angebunden; Claude arbeitet über den Konnektor.
- Aufgaben (`TASKS`, `:35–42`): `planning`, `ideas`, `material`, `portal`, `feibeitsblatt`, `erklaeren` (erbt von
  `planning`). Aufrufer von `callTask` (`:235`): `lessons.js:950` (Schulportal), `:983` (Chat), `:1038` (Feibeitsblatt-
  Entwurf), `student.js:420`, `:463` (Begriffshilfe).
- Einstellungen: `settings.ai` = `{keys, custom, tasks, fallbacks}`; Schlüssel versiegelt mit `sealSecret`/`openSecret`
  (`lib.js:92–97`, AES-GCM aus `SETTINGS_SECRET`). **Kein Verbrauchs- oder Kostenzähler.**

## 9 PDF-Druck (`worker/render.js`) und Druckaufträge

- `renderPdf(c, html, {waitMs})` (`render.js:196`): Kontingent, Zeitfenster (`render_gate`, rund 10 s Abstand), Verbrauch
  (`render_usage`). Drucker: `callPrinter` (`:185`) – mit `RENDER_MOCK_URL` die Attrappe, sonst `env.BROWSER.quickAction`.
- Einziger Aufrufer: `renderDesign` (`files.js:310`), benutzt von `POST /api/teacher/files/<id>/render`, den Phasentexten
  (`contents.js:80`) und dem Konnektor (`mcp.js`, `add_material_pdf`). Selbsttest: `GET /api/health/pdf`.
- `GET /api/teacher/print-next` (`printjobs.js:113`): `{today, candidate, date, sessions, todaySessions, now, refreshAt}`,
  je Sitzung Druckliste (`files`) und Mitbringliste (`bring`). Browser: `public/printnext.js`.
- `GET /api/teacher/print-days?from&to` (höchstens 62 Tage, nur Zahlen je Tag) und `print-day?date` (wie print-next für einen Tag): Knöpfe
  je Tag im Kalender (3.H5, `public/daywindow.js`). Eine Funktion `sessionBuilder` für alle drei.

## 10 Konnektor (`worker/mcp.js`)

- Kein OAuth: Schlüssel in der Adresse (`/mcp/<token>`) oder als Bearer; geprüft als `sha256("mcp|" + token)` gegen
  `settings.mcp.hash` (`checkToken`, `:1781`), mit IP-Sperre. Verwaltung: `/api/teacher/mcp`.
- Werkzeuge (`TOOLS`, `:146 ff.`, 36 Stück) – Sitzungen: `list_lessons`, `list_gs_courses`, `get_lesson`,
  `update_lesson`, `save_weitergabe`, `save_planning_result`, `save_schulportal_entry`, `save_verlaufsplan`,
  `save_phasentexte`, `save_unterrichtsablauf` (Namen als Konstanten in `public/`), `delete_lesson` · Material: `add_material_pdf`, `add_picture_cards`,
  `set_picture_card_texts`, `get_material`, `add_text_material`, `add_print_material`, `delete_material` · Einheiten:
  `list_units`, `get_unit`, `get_planning_basis`, `save_unit_plan`, `update_unit_row`, `extend_unit`, `delete_unit`, `save_kompetenzbereiche` (3.H3) ·
  Selbstlern: `save_selbstlern` · Papierkorb: `list_trash`, `restore_from_trash` · altes Feibeitsblatt (7):
  `propose_feibeitsblatt`, `link_feibeitsblatt`, `get_feibeitsblatt_revision`, `save_feibeitsblatt_revision`,
  `request_feibeitsblatt_edit`, `save_feibeitsblatt_edit`, `delete_feibeitsblatt`.
- Neuer Stundenplan (3.H4): `get_unit` und `get_lesson` nennen ihn (`planLines`), `update_unit_row` schließt den Hinweis mit `ueberarbeitet: true` (nur mit
  `base_version`, auch ohne `stunden`), nicht solange die Sitzungen noch auf den alten Terminen liegen.
- `list_lessons` und `list_units` nennen je Eintrag das Schuljahr und nehmen `schuljahr` als freiwilliges Argument (3.H2).
- **Antworten** (`toolText`): Schickt ein Werkzeug neben dem Text auch `structuredContent`, liest Claude nur noch diese
  Daten. Deshalb steht der volle Text dort als `antwort` noch einmal; die langen Lese-Werkzeuge (`get_lesson`,
  `get_unit`, `get_planning_basis`, `get_material`, `get_feibeitsblatt_revision`) schicken nur Text. Neue Werkzeuge
  immer über `toolText` antworten lassen (2.H1, Stand K).

## 11 Anbindung des alten Feibeitsblatts

- **Der Worker ruft das alte Feibeitsblatt nie auf – nur der Browser.** (`FEIBEITSBLATT_API`: nur `/api/config`, CSP.)
- Browser (11 Module): `fbclient.js` (Lehrkraft-API des Feibeitsblatts, PBKDF2 im Browser), `fblink.js` (Verbindung
  verschlüsselt speichern), `fbcheck.js`, `fbrevise.js` + `fbrevise-lib.js` (Checkliste und Musterlösungen mit Claude),
  `fbedit.js` + `fbedit-lib.js` (veröffentlichtes Blatt ändern), `fbmedia.js`, `fbagain.js` (Zwischenstand übergeben,
  `#von-unterricks`), `fbanalog.js` und `fbwippe.js` (**erzeugt** von `scripts/fbanalog-sync.mjs` – nicht von Hand ändern).
- Server: `fbedit.js`, `fbrevise.js`, Tabellen `fb_sheets`, `fb_drafts`, `fb_revisions`, die 7 Konnektor-Werkzeuge.
- Das alte Feibeitsblatt akzeptiert Unterricks nur von festen Adressen (`UNTERRICKS_ORIGINS` in dessen `index.html`:
  unterricks.de, unterricks.janrickmer.de und unterricks.feindt.workers.dev; seit 2.H2, E25). Der erste Eintrag ist zugleich
  das Ziel seiner Claude-Knöpfe (`claudeUrlOf`). test.unterricks.de steht nicht darin: Vom Testsystem aus kommt keine
  Übergabe an (Unterricks zeigt nach 10 s die Anleitung zum eigenen Hochladen).

## 12 Oberfläche (`public/`)

- Einstieg `index.html` → `app.js` (Router `ROUTES`, `:830–844`; Schüleransicht). Lehrkraft: `teacher.js` (`route()`,
  ab `:763`). Server-Adresse: `ui.js:44–49` (gleiche Herkunft; auf GitHub Pages aus `<meta name="unterricks-api">`).
- Routen: `#/`, `#/schueler…` → `app.js` · `#/schueler/escape/<id>` → `escape.js` · `#/eltern/<32>` → `parents.js` ·
  `#/kollegium/<32>` → `colleague.js` · `#/beamer` → `beamer.js` · `#/lk`, `#/lk/einstellungen` → `teacher.js` ·
  `#/lk/klassen`, `…/neu`, `…/<gy…|gs…>` → `classes.js` · `#/lk/stundenplan`, `…/<gy…|gs…>` → `stundenplan.js` · `#/lk/s/<id>` → `session.js` · `#/lk/u/<id>` → `units.js` · `#/lk/eltern/<id>` → `grundschule.js` · `#/lk/grundlagen…` → `bases.js` · `#/lk/papierkorb`,
  `#/lk/feibeitsblatt/<Code>` (`fbrevise.js`), `#/lk/tafel/…` (`tafelbild.js`). Alte Adressen (`#/lk/gymnasium`, `#/lk/grundschule…`, `#/lk/f/…`) leiten
  mit `location.replace` weiter. Links auf eine Klasse baut `classPath()` (`shared.js`).
- Klassen (3.H2): `classes.js` (Übersicht `classesPage`, Formular `newClassPage`, Seite `classPage`), `coursecard.js` (`timetable` = Stundenplan mit A-/B-Wochen,
  `courseSettingsCard`), `unitgroup.js` (`unitsByState`, `openUnitId`, `unitCard`), `grundschule.js` (`courseFields`, `gsCourseCard`, `gsBasesCard`, `reviseBox`).
- Stundenplan ab einem Datum (3.H4): `stundenplan.js` (Karte `timetableCard` der Einstellungen, Seite `timetablePage`), `planpreview.js` (Vorschau und Knöpfe
  `previewPane`; Fenster `shiftDialog` = „Sitzungen jetzt verschieben“, `weekDialog` = A- und B-Wochen tauschen), `planhints.js` (offene Hinweise aus
  `GET /api/teacher/schedule`, auf der Startseite und in den Einstellungen; Text überall aus `reviseTexts` in `planning.js`). Ausfall (3.H4): `ausfall.js`
  (Fenster `ausfallDialog`; `cancelLesson` für `gssession.js` und `session.js`, `askBreak` in `units.js`); was mit der Stunde geschah, sagt überall `CANCEL_SAID` (`planning.js`). Ungespeichertes beim Verlassen: `guardLeave`, vor dem Abmelden `mayLeave` (`app.js`).
- Große Module: `shared.js` (2 699 Zeilen, Logik für Browser **und** Worker), `session.js` (2 195; `markedDialog` `:441`),
  `presenter.js` (1 501), `planning.js` (1 146: Stundenplan, Termine, Nummern `rowNumber`, Schema `stepGroups`, Claude-Prompts), `selbstlern.js` (707),
  `units.js` (`leupoldView` `:27`, `unitPage`).
- Kompetenz je Stunde (3.H3, nur Jahrgänge 5–13): `competences.js` (Listen, `cleanKompetenz`, Stand je Stufe); in `planning.js` die Reihenfolge `kompetenzFolge` und alle
  Sätze für Claude (`kompetenz…`, `KOMPETENZ_…`), im Chat der Plattform `UNIT_KOMPETENZ_RULE`/`chatKompetenzRule` (`shared.js`), für die Weitergabe `SHARE_KOMPETENZ…` (`sharelib.js`).
- Startseite: `hometop.js` ordnet Kalender, Kasten für Hinweise, Druckaufträge, Einpacken, Podcast. Kalender (3.H5): `weekcal.js` (`weekCard`,
  Raster und Umschalten), `daylist.js` (Liste), `daywindow.js` (Knöpfe und Fenster je Tag); Einträge aus `daysSchedule` (`planning.js`) über
  `GET /api/teacher/schedule` (`?year=JJJJ/JJ` holt ältere Schuljahre nach). Farbe nach Schule. Podcast: `podcast.js`, `podcastlib.js` (Ende `podcastEnd`: mit
  der letzten Stunde des Tages, beim Lesen aus dem Zeitplan gerechnet; `podcastDeleteAfter` nur noch als Netz) und
  `worker/podcast.js` (`cleanupPodcasts`; in der Laufzeit der Auftrag `podcasts`, alle fünf Minuten). Kerncurriculum erkennen: `bases-detect.js`.
- Build (`scripts/build.mjs`): Stand = 12 Hex-Zeichen (SHA-256 über `public/` und Bibliotheken); Module unter
  `/v/<Stand>/`, in der Wurzel `boot.js`, `app.js`, Platzhalter, `version.json`. `dist/` (Worker); mit `PAGES_API` `dist-pages/`.

## 13 Tests

- **Unit:** `npm test` = `node --test "test/unit/*.test.mjs"`; knapp: `npm run test:kurz` (`test/kurz-reporter.mjs`, bei Erfolg eine Zeile). Hilfen:
  `fake-d1.mjs` (`fakeD1()` = Datenbank-Adapter der Node-Laufzeit im Arbeitsspeicher, `batch` als Transaktion – eine Umsetzung seit 1.H2; `fakeR2()`
  mit R2-Verhalten, Vertrags-Test gemeinsam mit dem Datei-Adapter), `fake-dom.mjs`.
  Klassen und Stundenplan (3.H2): `classes` (alte Daten zuordnen), `classes-rollback` (Zurückrollen), `classes-neighbours` (Nachbarsitzungen,
  Beitritt, Kennungen), `classes-times` (Kalender, Druck, freie Tage), `classes-routes`, `unitsave` (Zeilen und Sitzungen, Verteilen), `abweeks`
  (A-/B-Wochen, Stände, Nummer, Stand einer Einheit; reine Funktionen). Über den Einstieg `worker/index.js` samt Routentabelle laufen
  `classes-routes`, `classes-neighbours` und `classes-times`; `unitsave`, `classes` und `classes-rollback` rufen Funktionen meist direkt auf. Uhr meist fest.
  Die Seiten dazu: `planlogic` (Nummern, Tauschen, Lernschritte mitrechnen; reine Funktionen), `timetable` (Eingabe von Terminen und A-/B-Wochen),
  `classpages` (Übersicht, Formular, Klassenseite), `unitpage` (Einheit: Reihenfolge der Karten, Schema, Tabelle, was gespeichert wird), `gspages` (Grundschule).
  Stundenplan ab einem Datum (3.H4), alle über `worker/index.js` mit der kleinen Schule aus `timetable-world.mjs`: `timetable-change` (reine Funktionen: Zuordnen, Verteilen, Texte),
  `timetable-routes` (Vorschau und Speichern, alles oder nichts), `timetable-hint` (Hinweis, Konnektor, Rahmendaten), `timetable-page` (Seite, Karte und Fenster gegen die echten Routen).
  Ausfall (3.H4), ebenso: `ausfall` (drei Antworten je Stelle und Schule, `ask_how`, Papierkorb, `keep`), `ausfall-page` (Fenster, Rahmendaten, Papierkorb).
- **E2E:** `test/e2e/run.mjs` baut die Seite, startet Attrappen (KI 8790, altes Feibeitsblatt 8788, Drucker 8794, Pages 8792), die **Node-Laufzeit** (`server/start.mjs`, Port 8787,
  Abschnitt 16) und – als Vorgabe seit 1.H5 – den echten Drucker-Dienst (`server/druck/dienst.mjs`, Port 8796; die Attrappe auf 8794 reicht jeden Druckauftrag
  weiter und bedient selbst nur die Fehler-Modi `busy`, `rate`, `fail`, `quota`), dann Chromium. `E2E_LAUFZEIT=wrangler` startet statt der Laufzeit `wrangler dev --local` (nur für
  Vergleichsläufe; die CI fährt es nicht), `E2E_DRUCKER=attrappe` druckt mit der Attrappe selbst. Jeder Schritt beginnt mit `if (await gate("name", "Überschrift")) {`; Name, Art und `braucht`
  stehen in `schritte.mjs`, die Auswahl in `filter.mjs` (Unit-Test `e2efilter.test.mjs`). `-- --liste` zeigt alle Schritte; `-- --nur polls,wippes`
  führt Grundlauf (`dienste`, `zugang`, `ki-connector`), Auswahl und ihr `braucht` in der alten Reihenfolge aus (unbekannter Name → Exit 2, kein
  Server); „braucht: alles davor“ = nicht einzeln geprüft. Neuer Schritt: `gate` **und** Tabelle (gleiche Reihenfolge). Zustand für spätere Schritte
  steht als `let` oben im `try`. Schritt `klassen` (`klassen.mjs`) fährt Klasse, Einheit, Schema, Kalender und alte Adressen einmal durch und räumt hinter sich auf (bis auf die Angabe zur A-Woche des Gymnasiums), Schritt `stundenplan` (`stundenplan.mjs`, 3.H4) ebenso
  das Beispiel aus Wunsch 4 (`STUNDENPLAN_SHOTS=1`: Bilder aller Ansichten in `test-results/stundenplan/`), Schritt `ausfall` (`ausfall.mjs`, 3.H4) die drei Antworten an beiden Schulen (`AUSFALL_SHOTS=1`). `--kurz` (oder `E2E_KURZ=1`): nur Fehlschläge, eine Zeile je Schritt, am Ende `E2E: n Prüfungen, f
  fehlgeschlagen, mm:ss`; Protokoll immer in `test-results/e2e.log`, Ausgabe des Servers in `test-results/laufzeit.log`. Gekapselt in `run.mjs`: `startServer`, `dbQuery`,
  `fileExists`; `update.mjs` Teil 6 startet seine eigene Laufzeit auf 8795 (`UPDATE_PORT`).
  `E2E_CHROMIUM` = anderer Chromium-Pfad (nur falls der vorinstallierte nicht passt).
- **Dauerlauf (`test/last/last.mjs`, `npm run test:last`, nicht in der CI; seit 1.H5):** ohne Entwicklungs-Abhängigkeiten (nur Node und `ws`). Ohne Parameter startet er Laufzeit und
  Drucker-Dienst selbst (Wegwerf-Ordner, freie Ports, vorher `npm run build`), sonst `--adresse http://127.0.0.1:<Port>` oder `--socket <Pfad>` – nur mit `--wegwerf-instanz`, weil er Konto, Einheit und Sitzung anlegt und nicht aufräumt (+ `--pid-laufzeit`/`--pid-drucker`
  oder `--cgroup-laufzeit`/`--cgroup-drucker` für den Arbeitsspeicher; am Socket setzt er je Teilnehmer ein eigenes `X-Forwarded-For`). Legt Konto, Einheit (heute 00:00), Sitzung selbst an;
  30 Schüler-Verbindungen, 60 Folienwechsel, drei Umfragen mit 30 Stimmen, fünf PDF-Drucke nacheinander, nebenläufig zu den Folienwechseln; meldet höchsten Speicher (PSS samt Unterprozessen) und längste Antwort;
  Rückgabe 1 bei Fehler oder gerissener Grenze (1,2 GB = 1 144 MiB, 2 s). `--json` gibt nur die Zahlen aus.
- **Umzug (`test/umzug/umzug.mjs`, `npm run test:umzug`, nicht in der CI – dort gibt es kein `wrangler`; seit 1.H7):** startet eine Kopie des Altsystems
  unter `wrangler dev --local` (Port 8797; nur die zwei Schlüssel-Konstanten durch Testschlüssel ersetzt), füllt es mit erfundenen Daten und zieht es mit den
  Auftragsarten aus `server/umzug/arten.mjs` in zwei echte Node-Instanzen um (8796 „live“, 8795 „test“; `systemctl` und `alsBenutzer` sind Attrappen, die
  `server/start.mjs` starten). Abschnitt 18. `UMZUG_BEHALTEN=1` lässt den Arbeitsordner stehen, `UMZUG_TMP` legt fest, wo er entsteht. Rund eine Minute.
- **CI:** (installiert nur `dependencies` – `npm ci --omit=dev`; Test-Pakete gehören dorthin, `wrangler` nicht mehr) `ci.yml` bei jedem PR gegen `umbau`: Job `unit` und Job `e2e` (volle Suite, `--kurz`). `playwright` `1.63.0` in `package.json` (= Cloud-Sitzungen).

## 14 Laufendes System und Altsystem

**Laufendes System ist seit dem 28.12.2026 `https://unterricks.de`** (eigener Server, Instanz „live“, Branch `live`; nichts
wird wirksam ohne die Freigabe der Lehrkraft, Abschnitt 17). `umbau` läuft auf test.unterricks.de.

Das **Altsystem** (Branch `ccr-a0b9567a-04ain7`) bleibt eingefroren, bis 9.H3 es stilllegt: `/api/*` und `/mcp` antworten 503
„umgezogen“ (nur der signierte Export `/api/umzug/*` arbeitet noch, bis 28.02.2027), alles andere leitet dauerhaft (301/308) auf
unterricks.de um; GitHub Pages (unterricks.janrickmer.de) liefert nur die Umleitungs-Seite. Zwei Schalter in **dessen**
`wrangler.jsonc` bewirken das: `UMZUG_EINGEFROREN` und `UMZUG_UMLEITUNG` (`worker/umgezogen.js`, `scripts/build.mjs`), dazu
`"run_worker_first": true` – ohne das lieferte Cloudflare vorhandene Dateien ohne Umleitung aus (wichtig für 9.H3). Auf
`umbau` liegt derselbe Code, die Schalter sind dort bewusst **nicht** gesetzt. Ein Push auf den Branch des Altsystems
veröffentlicht weiterhin sofort (`.github/workflows/deploy.yml`, nur dort).

## 15 Befunde für den Umzug (1.H1, 12.12.2026)

Was die Klärungsrunde am Code geprüft hat; Zielbild: `ZIELBILD.md`. Zeilennummern Stand `9363935`.

- **Cloudflare-Fläche im Worker ist klein:** `worker/live.js:36` (`import { DurableObject } from "cloudflare:workers"`),
  `:55` (`WebSocketRequestResponsePair`), `:430` (`WebSocketPair`), `:440` (Antwort 101 mit `webSocket`); `waitUntil` an
  16 Stellen in acht Dateien (`index.js`, `auth.js`, `lessons.js`, `colleagues.js`, `contents.js`, `mcp.js`,
  `podcast.js`, `render.js`); die IP des Aufrufers **nur** aus `CF-Connecting-IP` (`lib.js:131`, Rückfall `"local"`) – die Laufzeit
  muss den Kopf immer selbst setzen.
- **D1** (erledigt in 1.H2 – `fake-d1` nutzt jetzt den Adapter mit Transaktion): `test/unit/fake-d1.mjs:25` führte einen `batch` Anweisung für Anweisung aus (keine Transaktion); der Worker
  verlässt sich an mehreren Stellen darauf, dass ein Stapel ganz oder gar nicht gilt. Genutzt werden außerdem
  `meta.changes`, `meta.size_after`, `RETURNING`, `ON CONFLICT`, `json_each`, ein partieller Index und
  `PRAGMA table_info` über `all()`.
- **Öffentliche Adresse fest im Code** (seit 1.H2 je Instanz einstellbar, Abschnitt 16): `public/shared.js:1077` (`PUBLIC_URL`), benutzt in `shared.js:155`
  (`sessionLink`), `codeslide.js:28`, `presenter.js:300`, `session.js:1764`, außerdem `colleagues.js` und
  `tafellib.js`. Der Konnektor baut seine Adresse aus der Herkunft der Anfrage (`mcp.js`, bei `:1813`).
- **Live-Raum:** Speicher-Schlüssel `state`, `polls`, `pv:<k>`, `pollr`, `collects`, `cv:<k>`, `collectr`, `plenums`,
  `pr:<k>`, `tafel:<fileId>`, `tgone`, `bgen`; heute kein Weg, sie roh auszulesen. Zwischen Lesen und Schreiben liegen
  `await`s (u. a. Umfrage-Stimme, Sammlung, Plenum, `webSocketMessage`) – auf dem Server braucht jeder Raum eine
  Warteschlange (seit 1.H3: `raeume.mjs`, Abschnitt 16). Die Raum-Attrappe der Unit-Tests heißt `roomCtx()` (acht Testdateien; in `beamer`,
  `reveal` und `videoslides` mit dem Speicher-Nachbau `raumSpeicher`, in den übrigen – sie lesen den Speicher direkt als `Map` – unverändert).
- **`SETTINGS_SECRET`** (`lib.js:104`, mindestens 16 Zeichen) versiegelt nur `settings.ai.keys`,
  `lessons.parent_sealed` (`db.js:110`) und `colleague_links.sealed` (`db.js:67`). Kein Hash in der Datenbank hängt davon
  ab – ein neues Geheimnis je Instanz ist möglich, wenn der Import diese drei Stellen übersetzt. **Aber:** Im
  Raum-Speicher ist die Kennung `voter` offener Umfragen, Sammlungen und Plenumsrunden ein HMAC mit dem Geheimnis
  (`student.js:480/497/512`) – mit neuem Geheimnis erkennt eine offene Runde ein Gerät nicht wieder. Die Signaturen
  der Begriffshilfe (`student.js:412–466`) liegen nur im Browser und verfallen mit dem Gespräch. Der Konnektor-Schlüssel
  liegt nur als `sha256("mcp|" + Token)` vor (`mcp.js:1785`).
- **GitHub:** Sitzungen handeln unter dem Konto der Inhaberin (Pull Requests und Merges erscheinen als ihre) – eine
  GitHub-Regel kann beide nicht verlässlich trennen; deshalb die Freigabe auf dem Server (E29).
- **Anmeldung:** `SETUP_CODE` ist heute freiwillig (`auth.js:48`); die Tabelle `locks` enthält ungesalzene Prüfwerte
  von IP-Adressen.
- **Druck:** Auftrag an den Drucker in `render.js:73–81` (`html`, `setJavaScriptEnabled:false`,
  `rejectRequestPattern`, `gotoOptions`, `pdfOptions`); `RENDER_MOCK_URL` muss auf den eigenen Rechner zeigen
  (`render.js:188`); nach einem 400 wiederholt `render.js` den Auftrag ohne das JavaScript-Feld (bei `:249`);
  `RENDER_GAP_MS` 10 500 (`:160`). `cleanDesignHtml` hält CSS-`@import` und `url(http…)` nicht auf – die Sperre muss
  der Drucker leisten.
- **KI:** Anbieter `cloudflare` in `ai.js` als Vorgabe und letzter Rückfall; Sätze dazu in `public/teacher.js` und
  `public/session.js`; `custom` („eigener Dienst“) reicht für OVHcloud ohne neuen Code. `public/storagefoot.js:51`
  nennt das „kostenlose Angebot von Cloudflare“.
- **Nur im Browser** (gehen beim Wechsel der Adresse verloren): `localStorage`-Schlüssel `u.*`, IndexedDB `unterricks`
  (Schlüssel der Feibeitsblatt-Verbindung) und `unterricks-einheiten` (Wartendes).
- **Datenschutz und Impressum** (4.H7): Seite `#/datenschutz` mit dem Wortlaut in `public/datenschutz.js`; Angaben zum Betreiber in den
  Einstellungen (`worker/impressum.js`); „Meine Daten auf diesem Gerät“ in `public/meinedaten.js`.
- **Altes Feibeitsblatt:** `index.html:6279` (`UNTERRICKS_ORIGINS`), `:14406` (`claudeUrlOf` nimmt den ersten Eintrag),
  Test `test/unit/unterricks.test.mjs:13`.

## 16 Laufzeit auf dem Server (`server/`, seit 1.H2)

Startet den **unveränderten** Worker (`worker/index.js`) in Node 22 und stellt die Bindungen selbst bereit (ZIELBILD 3). Kein npm-Paket zur Laufzeit.

- **Start:** `node server/start.mjs` bzw. `npm run start -- …`. Parameter (oder Umgebungswerte): `--daten` (`UNTERRICKS_DATEN`, Pflicht),
  `--port` (`UNTERRICKS_PORT`, Vorgabe 8787, nur an 127.0.0.1), `--oberflaeche` (`UNTERRICKS_OBERFLAECHE`, Vorgabe `dist/`), `--umgebung`
  (`UNTERRICKS_UMGEBUNG`, Datei mit `NAME=Wert`), `--serverbetrieb` (`UNTERRICKS_SERVERBETRIEB=1`) + `--socket` (`UNTERRICKS_SOCKET`) oder
  `--systemd-socket` (nur Befehlszeile; so auf dem Server, seit 1.H6C).
  Werte für den Worker (`WORKER_WERTE` in `laufzeit/einstellungen.mjs`): erst aus der Umgebung des Prozesses, dann aus der Umgebungsdatei; andere
  Namen in der Datei → Hinweis, `UNTERRICKS_…` (gleich welche Schreibweise) in der Datei → kein Start (wirkten dort nicht). Ohne `SETTINGS_SECRET` (≥ 16 Zeichen) kein Start (Code 2, Meldung ohne Wert).
- **Server-Betrieb** (Schalter; `UNTERRICKS_SERVERBETRIEB` nur `1/ja/true` bzw. `0/nein/false`, sonst kein Start): nur Unix-Socket – entweder
  von systemd übergeben (`--systemd-socket`, 1.H6C/E31: Deskriptor 3 nur bei `LISTEN_FDS=1`, `LISTEN_PID` = eigene Prozessnummer und einem
  Unix-Socket – ein TCP-Socket → kein Start; `LISTEN_*` danach aus der Umgebung; am Socket wird nichts angelegt, geändert oder gelöscht) oder
  selbst angelegt (`--socket <Pfad>`, für Tests und den Übergang: Rechte 0660; ein alter Socket wird nur ersetzt, wenn dort niemand lauscht –
  antwortet ein Prozess oder lässt sich das nicht sicher prüfen (Rechte, 2 s ohne Antwort) → kein Start; nicht beides), ein Port → kein Start; `SETUP_CODE` Pflicht
  (≥ 12 Zeichen); keine `DEV_*`-Werte; Umgebungsdatei und Datenverzeichnis dürfen für „andere“ (Verzeichnis: auch Gruppe) nicht zugänglich
  sein; nicht als root. **Ohne Schalter** (Tests, Entwicklung): nur Port an 127.0.0.1, `SETUP_CODE` freiwillig wie bei wrangler. Immer:
  `umask 077`, Sperrdatei `laeuft.pid` im Datenverzeichnis mit Prozessnummer und Startzeit des Prozesses (`/proc/<pid>/stat`; ein zweiter
  Prozess auf denselben Daten startet nicht; die eines abgebrochenen Prozesses – auch bei inzwischen wiederverwendeter Prozessnummer – wird
  übernommen – erst beiseitegezogen, dann geprüft; angelegt in einem Schritt per `link`).
- **Dateien** in `laufzeit/`: `einstellungen.mjs` (Parameter, Umgebungsdatei, Prüfungen), `laufzeit.mjs` (lädt den Worker – über `haken.mjs` wird
  `cloudflare:workers` auf `cloudflare-workers.mjs` umgelenkt –, baut `env`, lauscht, `beenden`), `einstieg.mjs` (HTTP ↔ Fetch, Upgrade), `datenbank.mjs`
  (`env.DB`), `dateien.mjs` (`env.FILES`), `statisch.mjs` (`env.ASSETS`), `raeume.mjs` (`env.LIVE`), `ws.mjs` (WebSockets), `auftraege.mjs` (`scheduled`, Nachdrucken).
- **Datenverzeichnis:** `db.sqlite` (+ `-wal`, `-shm`; WAL, `synchronous=FULL`), `raeume.sqlite` (Speicher und Wecker der Live-Räume, ebenso) und `dateien/` mit `verzeichnis.sqlite` (Schlüssel → Blob-Name,
  Größe, Typ, ETag), `objekte/<ab>/<32 Hex>` (Inhalte unter Zufallsnamen – ein Schlüssel wird nie zum Pfad), `tmp/` (halbe Uploads, beim Start
  gelöscht) und `verwaist/` (Inhalte ohne Indexeintrag nach einem harten Abbruch, Name `<Zeitpunkt>-<Blob>`; nach `VERWAIST_MS` = 14 Tagen
  gelöscht – geprüft beim Start und täglich; von Hand Abgelegtes nie). Mehr als `VERWAIST_START_MAX` (20) solcher Inhalte auf einmal → kein
  Start (eher eine unvollständige Wiederherstellung). Der Index trägt die Markierung „angelegt“ (Tabelle `meta`): Inhalte, aber kein Index oder ein unmarkierter leerer → kein
  Start (halbe Wiederherstellung). Ersetzte und gelöschte Fassungen werden im selben Schritt wie das Austragen in der Tabelle `entsorgen`
  vorgemerkt und bleiben `NACHLAUF_MS` (60 s) liegen, damit ein gerade beginnender Download sie noch ganz bekommt (höchstens
  `NACHLAUF_MAX_BYTES` = 512 MiB, sonst die ältesten sofort); nach einem harten Abbruch löscht sie der nächste Start. Sicherung (1.H6): erst beide SQLite-Dateien (Online-Backup), dann `objekte/`.
- **`env.DB`:** D1-Verhalten auf `node:sqlite`: `prepare/bind/first/all/run/raw`, `batch` = **eine Transaktion** (`BEGIN IMMEDIATE`, bei
  Fehler `ROLLBACK`), `meta.changes` (auch im Stapel), `meta.size_after`, Zeilen als einfache Objekte, Fehler `D1_ERROR: … SQLITE_…`
  (→ `errorResponse` 503 `db_unavailable`), `undefined` wird `NULL`.
- **`env.FILES`:** `put` (Datenstrom, `httpMetadata.contentType`; erst `tmp/`, `fsync`, dann umbenennen und eintragen – ein Abbruch hinterlässt
  nichts), `get` (ganz oder `range`, Körper als Datenstrom, `size` = ganze Datei), `head`, `delete` (auch Listen bis 1 000), `list` (`prefix`,
  `limit` ≤ 1 000, `cursor`, `truncated`, Reihenfolge nach UTF-8-Bytes; `delimiter` nicht – der Worker nutzt ihn nicht).
- **`env.ASSETS`:** aus `--oberflaeche`; Kopfzeilen aus `_headers` wie Cloudflare (zusammengeführt, `! Name` entfernt), ETag + Last-Modified,
  304; `/v/<12 Hex>/…` (vorhandene Dateien) dauerhaft zwischenspeicherbar, sonst `max-age=0, must-revalidate`; unbekannte Pfade →
  `index.html` (200); `/api`, `/mcp`, versteckte Dateien, `_headers`, Verweise (auch als Verzeichnis im Pfad) → nie eine Datei. Mit `PUBLIC_URL` bekommt `index.html`
  `<meta name="unterricks-public-url">`.
- **Einstieg:** Körper als Datenstrom in beide Richtungen, `content-length` bleibt, `HEAD`, Abbruch des Aufrufers bricht Signal und Antwort ab,
  Anfrage > `MAX_ANFRAGE` (100 MiB + 1 MiB) → 413, Fehler im Worker → 500 `server_error` ohne Stapelspur; protokolliert wird nie eine Adresse.
  **`CF-Connecting-IP` setzt immer die Laufzeit** (mitgeschickte `cf-*`-Kopfzeilen fallen weg): am Port die Adresse der Verbindung (auch von
  127.0.0.1 wird keiner Proxy-Kopfzeile geglaubt), am Socket der letzte Eintrag von `X-Forwarded-For` (vom Proxy angehängt; fehlt er → 400).
  IPv6 wird dabei ausgeschrieben (acht Gruppen) – `clientIp` bündelt sonst bei verkürzter Schreibweise nicht auf /64; IPv4 in IPv6 wird in
  jeder Schreibweise (`::ffff:1.2.3.4`, `::ffff:102:304` …) zur IPv4-Adresse. Liest der Worker einen
  Anfragekörper nicht (z. B. 401 beim Upload), verwirft die Laufzeit den Rest; angefangen und liegen gelassen → nach der Antwort getrennt.
  `ctx.waitUntil` → Nacharbeiten, beim Beenden kurz abgewartet.
- **Öffentliche Adresse:** Umgebungswert `PUBLIC_URL` (https, ohne Pfad); die Laufzeit setzt `globalThis.UNTERRICKS_PUBLIC_URL` vor dem Laden
  des Workers und das `<meta>` in `index.html` – `public/shared.js` (`configuredPublicUrl`) liest einen der beiden, sonst die Vorgabe
  `https://unterricks.janrickmer.de`. `public/qr-unterricks.svg` ist fest zur Vorgabe erzeugt und wird von keiner Seite benutzt.
- **`env.LIVE` (seit 1.H3, `raeume.mjs`):** der unveränderte `LiveRoom` im selben Prozess. `idFromName` → Kennung = SHA-256 von
  `"unterricks-live|" + Name` (64 Hex, Name bleibt in `raeume.raeume` stehen – für den Umzug 1.H7); `get(id).fetch(...)`. **Eine Instanz je Raum**,
  **Warteschlange je Raum**: `fetch`, `webSocketMessage`, `webSocketClose`, `webSocketError`, `alarm` laufen strikt nacheinander, auch über
  `await` (verschiedene Räume parallel; ein Fehler beendet nur sein Ereignis – bei `fetch` geht er an den Aufrufer, sonst ins Protokoll).
  `ctx.storage`: `get/put/delete` (einzeln, Objekt bzw. Liste), `list({prefix, start, startAfter, end, limit, reverse})`, `setAlarm/getAlarm/deleteAlarm`,
  `deleteAll`; Werte per `node:v8` kopiert (nie geteilt), sofort in `raeume.sqlite` (Tabellen `raeume`, `werte`, `wecker`, `meta`); `put`/`delete`
  mit mehreren Schlüsseln = eine Transaktion; Schlüssel ≤ 2 048 Bytes, `undefined` abgelehnt. **Wecker:** einer je Raum, gespeichert, beim Start
  (`starte()`) neu gestellt, überfällig → sofort; scheitert `alarm()`: neuer Versuch nach 2, 4, 8 … s (`retryCount`), nach 6 Wiederholungen
  verworfen; einzelne Wartezeit höchstens 6 h (dann neu gerechnet). **Schlafen:** ohne laufende oder wartende Arbeit wird die Instanz nach
  `schlafNachMs` (10 s) entlassen; Verbindungen, Marken, Anhänge, Wecker und die automatische Antwort bleiben, beim nächsten Ereignis läuft der
  Konstruktor neu (`schlafen()` erzwingt es, für Tests). Protokolliert werden nie Raum-Namen oder Inhalte.
- **WebSockets (`ws.mjs`, Paket `ws` 8.21.0, einzige Laufzeit-Abhängigkeit neben `pdf-lib`/`pdfjs-dist`):** `installiereGlobale()` (vor dem Laden des
  Workers) setzt `WebSocketPair`, `WebSocketRequestResponsePair` und eine Unterklasse von `Response`, die Status 101 mit `webSocket` erlaubt
  (`instanceof` erkennt weiter alle Antworten). Ablauf: `server.on("upgrade")` → `erzeugeUpgrade` (dieselbe Aufbereitung wie eine Anfrage, samt
  `CF-Connecting-IP`; „Upgrade: websocket“ bleibt) → Worker → Raum `/ws` → 101 mit Kunde → `ws` schließt den Handschlag ab; jede andere Antwort
  (403 bei falschem Ticket …) geht als HTTP-Antwort zurück. Was der Raum vor dem Handschlag sendet, wartet im Puffer. Raum-Seite: `send`, `close`
  (1000–4999 außer 1004/1005/1006/1015 wie workerd), `serializeAttachment` (≤ 2 048 Bytes, Kopie). „ping“ → „pong“ beantwortet die Leitung selbst, ohne
  den Raum zu wecken. Schließt der Browser oder bricht die Verbindung ab (Herzschlag: Protokoll-Ping alle 30 s, ohne Antwort getrennt) →
  `webSocketClose` (die Verbindung fehlt dabei schon in `getWebSockets`); schließt der Raum selbst, kein `webSocketClose`. Nachrichten ≤ 1 MiB.
  Grenzen (über Cloudflare hinaus, gegen Überlast): ≤ 300 WebSockets je Raum und ≤ 2 000 insgesamt (sonst 503), > 200 Nachrichten in 10 s oder
  > 4 MiB ungelesener Sendepuffer → getrennt (für den Raum ein Abbruch 1006), ≤ 1 000 wartende Ereignisse je Raum (weitere Nachrichten verworfen),
  ohne Handschlag nach 30 s abgebrochen; eine gewöhnliche Antwort auf eine Upgrade-Anfrage über 64 KiB → 426.
- **Auftragsliste (`auftraege.mjs`, seit 1.H4; ersetzt den Zeitgeber – `zeitgeber.mjs` wird nur noch für `ortszeit`/`ZEITZONE` gebraucht; `erzeugeZeitgeber`/`merkenIn` darin sind ungenutzt):** Tabelle `auftraege`
  in `raeume.sqlite` (Art, `sofort`/`nachts`, Zustand `offen|laeuft|fertig|fehler`, Versuche, Fehlerklasse – nie der Fehlertext). Ein Auftrag zur Zeit,
  übersteht den Neustart (ein beim Absturz laufender zählt als Versuch), höchstens 3 Versuche mit Pause (sofort 2 min, nachts 30 min), danach `fehler`;
  „nachts“ nur 01:00–05:00 deutscher Ortszeit. Arten registriert `laufzeit.mjs` (`arten`): `aufraeumen` (nachts, `taeglich`: einer je Ortstag → `worker.scheduled`) und
  `nachdrucken` (sofort, alle 3 min neu eingereiht → `worker.nachdrucken` = `printPendingDesigns` in `worker/files.js`, gleiche Auswahl wie `routeRenderUsage`).
  Neue Art = Eintrag in `arten`. `lauf.auftraege.pruefe()` führt in Tests den nächsten fälligen Auftrag aus.
- **Instanz (seit 1.H6):** `--instanz live|test` (`UNTERRICKS_INSTANZ`) schaltet `env.SICHERUNG` ein (`server/sicherung/instanz.mjs`: Schlüssel,
  Download als Datenstrom, Zustand aus `--status`, Vorgabe `/var/lib/unterricks/status/status.json`); `test` setzt `<meta name="unterricks-instanz" content="test">`
  (Band „Testserver“). Der Drucker nimmt mit `--systemd-socket` statt `--port` den Socket von systemd (Dienst ohne Netz).
- **Drucker-Dienst (`server/druck/dienst.mjs`, `npm run druck -- --port <P> --ordner <Wegwerf-Ordner>`):** eigener Prozess, nur `127.0.0.1`, nimmt den Auftrag von
  `pdfRequest` an (POST; `GET /health`). `RENDER_MOCK_URL` der Laufzeit zeigt auf ihn. JavaScript immer aus, jede Anfrage an http(s)/ws(s)/ftp/file abgewiesen
  (Kopf `x-druck-abgewiesen`), je Auftrag ein eigener Chromium (Leitung, Sandbox immer an; ohne Sandbox 503 – nie ohne drucken), ein Auftrag zur Zeit + ein Wartender, sonst 429.
  Als root startet Chromium nicht mit Sandbox: Tests und E2E starten den Dienst dann als Benutzer 65534. E2E (unter Node Vorgabe seit 1.H5, `E2E_DRUCKER=attrappe` schaltet es ab): die Attrappe reicht die Aufträge an ihn weiter.
- **Ohne Cloudflare-Bindungen:** ohne `env.BROWSER` kein Tageskontingent (`renderUsage(db, now, false)`: `limitMs`/`quotaUntil` null, keine Sperre bis 0:00 UTC);
  `/api/teacher/storage` meldet `cloudflare: false` (Fußzeile ohne Cloudflare-Satz). Ohne `env.AI` (`loadAiConfig(db, env)`: `cf = false`) gibt es den Anbieter `cloudflare` nicht
  (nicht in `publicConfig`, nicht als Vorgabe oder Rückfall); ganz ohne Anbieter wirft `callTask` 503 `ai_not_configured`.
- **Beenden (SIGTERM/SIGINT):** keine neuen Verbindungen (Upgrade → 503), offene WebSockets mit **1012 „Neustart“** schließen (der Browser verbindet
  sich neu; nicht 4001 = Beamer getrennt), laufende Anfragen, Raum-Arbeit und die Auftragsliste kurz abwarten, dann alles schließen.
- Kein `env.AI` und kein `env.BROWSER` (der Druck geht über `RENDER_MOCK_URL` an den Drucker-Dienst; KI nur über „eigenen Dienst“).
- **Tests:** `test/unit/server-*.test.mjs` (Adapter-Verträge, Einstieg, statische Auslieferung, Einstellungen, Start als Kindprozess,
  öffentliche Adresse; `server-raum` = Warteschlange, Speicher, Wecker, Schlafen, Leitung, Zeitgeber; `server-raum-live` = der echte `LiveRoom` über
  `env.LIVE` und echte WebSockets, Gleichheit mit der Attrappe, 30 gleichzeitige Stimmen/Beiträge, Neustart in offener Umfrage, SIGTERM);
  E2E mit `E2E_LAUFZEIT=node`. Mehrere Laufzeiten in einem Testprozess: `worker/db.js` merkt sich das angelegte Schema je Prozess – Tests legen es
  dann vorab an.

## 17 Server und Betrieb (seit 1.H6)

Einrichtung, Ausrollen, Statusseite, Wächter, Sicherung und Systemseiten des eigenen Servers (ZIELBILD 4–8, 11). Orte und Benutzer stehen
an einer Stelle: `server/system/pfade.mjs` (Tests reichen `pfade(<Wegwerf-Wurzel>)` herein).

- **Orte:** `/opt/unterricks/` (`repo.git` Spiegel, `system/<hash>` + `aktuell` = freigegebene Stände der Systemebene, `node/<version>`,
  `caddy/<version>` + `aktuell`, `chromium/`, `erst/` Kopie der Benutzerdaten) · `/srv/unterricks/<instanz>/staende/<hash>`, `aktuell` (die
  letzten drei bleiben), `.bau/` (Bau-Benutzer) · `/var/lib/unterricks/<instanz>/` Daten (0700) · `…/zustand/` (root: `ausrollen.json`,
  `einrichtung.json`, `auftraege.json`, `sicherung.json`, `umzug.json` (öffentliche Umzugs-Schlüssel), `umzug-bericht.json` (1.H7)) · `…/umzug/` (root 0700,
  1.H7: Spiegel des Altsystems und Arbeitsdateien, Abschnitt 18) · `…/status/` (Statusseite, Caddy liest) · `…/system/` (root:uk-system:
  `wartend.json`, `schluessel.json`, `systemcode.json`; darin `dienst/` und `vermerke/` von uk-system) · `…/oeffner/` · `installation.json` ·
  `/var/backups/unterricks/` (nächtliche Stände) · `/etc/unterricks/` (`live.env`, `test.env` je root:<Dienst> 0640, `codes.json` 0600,
  `umzug/*.pem`, `Caddyfile`) · `/run/unterricks/{live,test}/` (Sockets von systemd; Ordner root:uk-caddy 0750, Socket root:uk-caddy 0660 –
  die Instanz hat dort keine Rechte, 1.H6C/E31) · `/run/unterricks/{system,oeffner}/` (Sockets der Dienste selbst, setgid auf die Gruppe des
  Lesenden) · beim Probestart `/run/unterricks/probe-<i>/` (root 0700, Socket von systemd) und `/var/lib/unterricks/probe-<i>{/,.env}`.
- **Benutzer:** `uk-live`, `uk-test`, `uk-druck-live`, `uk-druck-test`, `uk-system` (Systemseiten), `uk-oeffner` (hochgeladene Sicherungen),
  `uk-bau` (npm ci und Build, ohne Zugriff auf Geheimnisse, Daten, Sicherungen), `uk-caddy`; alle ohne Anmeldung.
- **Einrichtung:** `server/benutzerdaten.yaml` (Cloud Config, ein voller Hash, Rückfall-Zeile im Kopf) → `server/einrichten.sh --stand <hash>`
  (Schritte 10–80: Pakete, Auslagerung, Benutzer, Node und Caddy aus `server/versionen.json` mit Prüfsumme, Repository) →
  `server/system/einrichten.mjs` (100 Verzeichnisse und Installationskennung, 110 Geheimnisse – nur was fehlt –, 120 Systemstand, 130
  Systemdateien aus `einheiten.mjs`, 140 Caddyfile aus `caddy.mjs`, 150 Chromium, 160 laden (Firewall `nftables.d/unterricks.nft`, AppArmor
  `unterricks-chromium`, SSH maskiert), 170 starten). Fehler: `zustand/einrichtung.json` `{zustand, fehlschritt: {nummer, klasse}}`.
  `--container-probe` (CI-Job `einrichtung`, `test/system/einrichten-container.sh`): ohne systemd; `sys.alsBenutzer` nimmt dann `setpriv`.
- **Dienste** (`einheiten.mjs`): `unterricks-live|test.socket` (`/run/unterricks/<i>/<i>.sock`, nur mit Stand) + `.service` (`--systemd-socket`,
  hängt an der Socket-Einheit, `/run/unterricks` unzugänglich; wer die Instanz anhält – Ernstfall, Auftrag „testdaten-loeschen“ –, hält beide an,
  sonst weckte eine Anfrage den Dienst wieder), `unterricks-druck-<i>.socket` (127.0.0.1:8801/8802)
  + `.service` (`PrivateNetwork`), `unterricks-system` (`server/freigabe/dienst.mjs`), `unterricks-oeffner` (`server/freigabe/oeffner.mjs`),
  `unterricks-caddy`, Zeitgeber `unterricks-ausrollen` (2 min, `server/ausrollen/lauf.mjs`), `unterricks-sicherung` (01:30 Europe/Berlin,
  `server/sicherung/lauf.mjs`), `unterricks-codes` (`server/system/konsole.mjs`, nur `/dev/tty1`). Schritt 170 (`instanzSockets`): Ordner der
  Instanzen auf root; Socket und Dienst anhalten (sonst Fehlschritt „anhalten“), Ordner mit `rm -rf --one-file-system` entfernen und neu
  anlegen – für „test“ bei jeder Einrichtung, für „live“ nur, wenn ihre Socket-Einheit nicht läuft oder im Ordner mehr oder anderes liegt als ihr
  Socket von systemd; „live“ mit einem Stand vor 1.H6C (`kenntSystemdSocket`) läuft am alten Socket weiter, bis das Ausrollen sie umstellt.
- **Caddy** (`caddy.mjs`): Blöcke nur für Namen, deren A-Eintrag auf den Server zeigt (`aktiveNamen`; das Ausrollen erzeugt die Datei bei jedem
  Lauf neu und startet Caddy bei einer Änderung neu); `admin off`, kein Zugriffsprotokoll, `http.log.error` aus, Felder mit Anfrage/IP gelöscht;
  unterricks.de → 302 auf `https://unterricks.janrickmer.de/` außer `/status/`, bis
  der Auftrag `vordertuer` (2.H1) auf die Instanz „live“ schaltet (`system/vordertuer.mjs`: Richtung in `zustand/vordertuer.json`, gelesen vom Ausrollen
  und von der Einrichtung; ist sie nicht lesbar, bleibt es beim vorhandenen Caddyfile). Antwortet der Namensdienst nicht, behält ein Name seinen Block; `/freigabe*` und `/wiederherstellung*` nur im Block
  von system.unterricks.de. Test mit echtem Caddy: `test/unit/server-caddy.test.mjs` (`CADDY=<Pfad>`; die CI lädt ihn mit Prüfsumme).
- **Ausrollen** (`server/ausrollen/`): `lauf.mjs` holen → Vermerke (ein bestätigter Stand wartet ab hier nicht mehr, seit 1.H8B) → Systemebene (`aktualisiereSystem`:
  Stand ohne Build, dann dessen `einrichten.sh --aktualisieren`; vorher nimmt `zeigeWartenden` den bestätigten Stand von der Freigabe-Seite – ein Fehler dabei hält den
  Lauf nie an; nach der Umstellung Statusseite und Ende des Laufs) → Aufträge (`server/auftraege/`) → Ernstfall → live (nur freigegeben, vorher Sicherung) → test
  (`umbau`) → wartender Stand → `teileMitDienst` → Caddy → Statusseite. `ausrollen.mjs`: `baueStand` (git archive, Entpacken, `npm ci --omit=dev --ignore-scripts`, Build
  als `uk-bau` über `systemd-run`), `probestart` (leeres Wegwerf-Verzeichnis, Socket von systemd über `systemd-run --socket-property` in einem Ordner von root, Umgebung
  root:<Instanz> 0640; gelöscht wird nur, wenn beide Einheiten stillstehen), `umlegen`, `rolleAus` (Fehlschritte 10–13, 20, 30, 50, 60; zurück nur auf einen Stand, der
  `--systemd-socket` kennt), `leseVermerke` (nur feste Form, `lstat`).
- **Systemseiten** (`server/freigabe/`): `dienst.mjs` (GET/POST `/freigabe/…`, `/wiederherstellung/…`; Origin-Prüfung, Bremse aus
  `geheim.mjs` (scrypt, 5 je IP/15 min, 30/h gesamt; mit Systemcode immer), Vermerke `<13 Ziffern>-<12 hex>.json`), `fehlversuche.mjs` (seit 1.H8B:
  `dienst/fehlversuche.json` nennt je Minute eine Anzahl, keine Adressen; die Statusseite zählt daraus die letzte Stunde), `seiten.mjs` (HTML ohne
  Skript), `multipart.mjs` (Datenstrom), `oeffner.mjs` (`/manifest`, `/einspielen`, `/abschluss`, `/verwerfen`; entschlüsselt wird im Dienst,
  der Öffner sieht nur Klartext-Archive und nie den Schlüssel).
- **Statusseite** (`server/status/`): `felder.mjs` (feste Feldliste `FELDER`, `statusHtml`, `verboteneFunde`), `schreiben.mjs` (`sammle`,
  `schreibeStatus`, `leseFremd` für Dateien anderer Benutzer). Seit 1.H7 Abschnitt „Umzug – Prüfbericht“ (Feld `umzug`, aus `zustand/umzug-bericht.json`);
  ist die Datei da, aber unlesbar, steht dort seit 1.H8B „Prüfbericht nicht lesbar.“ (`umzug.unlesbar`; `leseUmzugsbericht` gilt auch für die Aufträge).
  **Liegen gebliebene Ordner** (3.H3, E45): Zeile in der Tabelle „Server“ (Feld `reste` = `{zeit, geprueft, ordner}`, Kurznamen nur aus `REST_ORDNER`:
  `abzug-live`, `live-neu`, `test-neu`, `test-alt`, `vergleich-live`, `live-alt`; „keine (geprüft …)“, „… ließen sich nicht löschen“, „nicht geprüft“, „–“).
- **Sicherung** (`server/sicherung/`): `format.mjs` (Schlüssel `UKS1-…`, X25519 + AES-256-GCM in 1-MiB-Blöcken, Archiv `UKARCH01`), `abzug.mjs`
  (stimmiger Abzug ohne `locks`), `instanz.mjs` (`env.SICHERUNG`), `wiederherstellen.mjs` (Kette, `pruefeZiel`), `nacht.mjs` (Stände mit
  Hardlinks, 14 täglich + 8 wöchentlich, Probe), `lauf.mjs` (Zeitgeber). Oberfläche: `public/sicherung.js`, Routen `worker/sicherung.js`.
- **Wächter:** `.github/workflows/waechter.yml` + `server/waechter/waechter.mjs`; eingeschaltet über `server/waechter/ziele.json` (`aktiv`, seit 1.H6
  Teil B). **Ports prüfen:** `.github/workflows/ports.yml`, nur von Hand (alle TCP-Ports, bekannte UDP-Ports; erlaubt sind 80 und 443).
- **Dienste:** am Ende jedes vollständigen Laufs (nicht nach einer Aktualisierung der Systemebene; vor „nein“ ein zweiter Versuch nach 5 s) `pruefeDienste` (`ausrollen/lauf.mjs`): die Einheiten aus `DIENSTE` (`system/pfade.mjs`) aktiv? `live`/`test`
  antworten über ihren Socket auf `/api/health`? → Statusseite „Dienste“ und „Antwortet gerade“ (`dienste`).
- **Freigabe:** nur Nachfahren des freigegebenen Stands werden als „wartend“ angeboten (`istNachfahre` in `ausrollen/lauf.mjs`); ein anderer Kopf
  von `live` steht auf der Statusseite unter „Nicht freigebbar“ (`freigabe.verworfen`).
- **Aufträge** (`server/auftraege/`): Auftragsdateien `server/auftraege/<n>-<art>.json` im freigegebenen Stand von `live`, ausgeführt im Ausrollen (Schritt 3,
  `auftraege.mjs`), Ergebnis in `zustand/auftraege.json`; Arten in `arten.mjs` (`testdaten-loeschen`, `wiederherstellung-proben`, `lasttest` und seit 1.H7 die
  drei Umzugsarten). Eine Art kann `felder` (Prüfer je zusätzlichem Feld der Auftragsdatei) und `fortsetzbar` haben: Wirft der Lauf einen Fehler mit `weiter`
  (Zeitpunkt), steht der Auftrag auf „wartet“ und läuft ab dann in einem späteren Ausrollen weiter (Datei wird neu geprüft; fehlt sie, „zurückgezogen“);
  ein Absturz mitten im Lauf („läuft“ beim nächsten Start) wird höchstens dreimal fortgesetzt (`MAX_ABBRUECHE`); `ergebnis: "abgelehnt"` → „abgelehnt“.
- **Tests:** `test/unit/server-{sicherung,sicherung-ui,freigabe,caddy,ausrollen,status-auftraege,einrichtung,waechter,umzug}.test.mjs`, E2E-Schritt `sicherung`
  (`test/e2e/sicherung.mjs`), Container-Lauf `test/system/einrichten-container.sh` (ohne systemd) und `test/system/einrichten-systemd.sh` (CI-Job `einrichtung-systemd`:
  Ubuntu 26.04 mit echtem systemd im privilegierten Container – Einrichtung, Ausrollen beider Instanzen, zweite Einrichtung mit `--aktualisieren`, zwei Freigaben über die
  echte Freigabe-Seite (seit 1.H8B), Firewall je Benutzer, PDF mit Chromium-Sandbox, Sicherung samt Probe, Neustart; lokal mit Docker, in einer Cloud-Sitzung über deren
  Proxy: `PROXY_CA=<CA-Datei>`).

## 18 Umzug: Export, Import, Prüfbericht (seit 1.H7)

Ablauf und Entscheidungen: ZIELBILD Abschnitt 9, E22, E24, E28, R15, R21; Paket `pakete/1-H7.md` (Ergebnis). Entfernt wird der Export mit 9.H3.
Ablauf des Umschaltens Schritt für Schritt (Uhrzeiten, Freigaben, Abbruch und Rückweg): `DREHBUCH.md` (1.H8, mit den Messwerten der Probe-Läufe).

- **Export im Altsystem** (`worker/umzug.js`, auf `ccr-a0b9567a-04ain7` und gleich auf `umbau`): `GET /api/umzug/stand` (Zeilen, höchste rowid, Bytes und
  Prüfwert `fp` je Tabelle, `sqlite_sequence`, Dateien, `eingefroren` = Umgebungswert `UMZUG_EINGEFROREN=ja`, Fingerabdrücke der eingebauten Schlüssel) ·
  `tabelle/<name>?nach=<rowid>` (Seiten bis 192 KiB, je Größenabfrage höchstens 500 Zeilen, in `lessons`/`colleague_links` 25) · `dateien?nach=<Cursor>`
  (1 000 je Seite) · `datei?schluessel=<R2-Schlüssel>&ab=<Byte>` (unveränderter Datenstrom) · `raum/<Sitzung>?nach=<Schlüssel>` (Raum-Speicher samt
  Wecker; das Durable Object liest selbst über den internen Pfad `/umzug-speicher` in `worker/live.js`). Jede Abfrage: Kopfzeilen `X-Umzug-Zeit` (Sekunden)
  und `X-Umzug-Signatur` (Ed25519, base64url) über `["unterricks-umzug/v1", Methode, Host, Pfad, Abfrage, Zeit].join("\n")`, ±5 min; sonst, mit anderer
  Methode als GET und ab 01.03.2027 dieselbe Antwort wie eine unbekannte Route – geprüft vor jedem Zugriff auf D1, R2 oder Raum. Nie geliefert: `locks`;
  von `settings.ai` nur Dienst und Modell je Aufgabe (`ohneSchluessel`). Geöffnet und für den Verschlüsselungs-Schlüssel des neuen Servers verpackt:
  `lessons.parent_sealed`, `colleague_links.sealed` (`u1.<eph>.<iv>.<ct>`, X25519 + HKDF-SHA256 + AES-256-GCM, Zusatzdaten `unterricks-umzug/v1|Tabelle|Spalte|rowid`).
  Genau zwei Schlüssel-Konstanten (Unit-Test prüft die Fingerabdrücke der Statusseite).
- **Import** (`server/umzug/`, root, im Ausrollen als Auftrag): `protokoll.mjs` (Altsystem-Adresse fest, Schlüssel aus `/etc/unterricks/umzug/*.pem`,
  Signieren, Umschlag öffnen) · `abruf.mjs` (Wiederholen, Tagesgrenze 40 000 Anfragen, 429 → nächster UTC-Tag; Fehlerklassen `UmzugFehler` mit `weiter`) ·
  `spiegel.mjs` (Spiegel in `/var/lib/unterricks/umzug/altsystem/`: Tabellen, Dateiliste, Inhalte, Räume; ein zweiter Lauf holt nur Geändertes – „endgültig“
  holt jede Tabelle und jeden Raum neu; eine abweichende Tabelle wird einmal von vorn geholt; zählt `stand` nicht alle Dateien (`vollstaendig: false`, mehr
  als 5 000), vergleicht `dateienGeaendert` genauso viele vom Anfang der vollständigen Liste) · `aufbau.mjs` (baut `P.daten/<ziel>.umzug-neu` im Format der Laufzeit; Dateien kopiert mit MD5-Prüfung, nie
  verknüpft) · `pruefung.mjs` (Tabellen und Räume gegen die Quelle, Prüfbericht, alte Adressen, Vergleich zweier Läufe) · `tausch.mjs` (Instanz anhalten,
  umbenennen, starten, prüfen, sonst zurück; „live“ vorher Sicherung „vor-ausrollen“, das alte Verzeichnis `live.vor-umzug-<Zeit>` bleibt bis zur nächsten
  gelungenen Nachtsicherung; „test“: `P.daten/beiseite/test.vor-umzug-<Zeit>` (Ordner root, 0700) bleibt 7 Tage, höchstens bis zum Verfall der Kopie darin, nur der jüngste – Feld
  `testBeiseite` im Bericht, Zeile auf der Statusseite; `testdaten-loeschen` löscht ihn mit, `loescheTestBeiseite`; lässt sich ein älterer nach dem
  Tausch nicht löschen, gilt der Tausch trotzdem, und Schritt 3a holt es nach, 1.H8B) · `zielstand.mjs` (liest als Benutzer der Instanz, ob das Ziel leer ist und den
  Testzugang) · `arten.mjs` (Auftragsarten).
- **Auftragsart `vordertuer`** (2.H1, `server/auftraege/arten.mjs`): Pflichtfeld `richtung` („hin“/„zurueck“); „hin“ nur mit belegtem endgültigen Umzug
  (`umzugBelegt`; nach einer Neuinstallation zählt die eingespielte Sicherung des Ernstfalls, `eingespielt` in `ausrollen.json`; sonst „abgelehnt (kein_umzug)“), „zurueck“ immer; startet Caddy nicht, gilt wieder der vorige Zustand („fehler (caddy)“).
  **Nach einer Neuinstallation** beginnt unterricks.de wieder mit der Umleitung auf die alte Adresse, und die leitet seit dem Umschalten zurück (Schleife): Nach
  dem Ernstfall gehört deshalb ein neuer Auftrag `vordertuer` „hin“ mit der neuen Installationskennung dazu (Stand für `live`, Freigabe).
- **Auftragsarten:** `umzug-probe` (Altsystem → test, entschärft) · `umzug-endgueltig` (→ live; nur wenn `stand.eingefroren`) · `testdaten-auffrischen` (stimmiger Abzug
  von live → test, entschärft). Felder der Auftragsdatei: `avv` (Datum des Vertrags zur Auftragsverarbeitung, Pflicht, R15) und `ersetzen` (nur damit wird ein nicht
  leeres Ziel ersetzt); die Freigabe-Seite zeigt beide beim wartenden Stand. Ein Lauf holt höchstens 30 min, dann „wartet“ der Auftrag bis zum nächsten Ausrollen; ebenso
  bei Netzausfall, 5xx und Tagesgrenze (auch schon beim ersten `stand`). Vor dem Bauen muss Platz für die zweite Kopie samt 2 GiB Reserve frei sein (sonst `platte`). Nach
  einem getauschten endgültigen Umzug lehnt jeder weitere ab, seit 1.H8 auch `umzug-probe` (`bereits_umgezogen`; vermerkt schon vor dem Tausch als „begonnen“,
  zurückgenommen nur bei geordnet gescheitertem Tausch; geprüft, bevor der Spiegel geöffnet wird). Ist der Bericht unlesbar, lehnen alle drei Arten ab
  (`bericht_unlesbar`), und nichts ersetzt die Datei – sie könnte den Vermerk tragen; zurück nur mit Systemrechten. Nur eine fehlende Datei gilt als leerer Bericht; jeder
  andere Lesefehler, auch ein einmaliger, ergibt den Merker `UNLESBAR` (`leseBericht`; auf der Statusseite „Prüfbericht nicht lesbar.“), mit dem `schreibeZustand` nie
  schreibt und `vormerken` vor dem Tausch ablehnt. Geschrieben wird der Bericht mit `schreibeAtomar(…, { sync: true })`. Schritt 3a in `ausrollen/lauf.mjs`
  (`aufraeumen`): Reste abgebrochener Läufe und abgelaufene beiseite gelegte Stände von test weg; die entschärfte Kopie auf test verfällt nach 30 Tagen (der Testzugang
  bleibt; der beiseite gelegte Stand und `vergleich-live.sqlite` gehen mit); eine während einer Probe überschriebene Datei → „wartet“, Liste neu (höchstens 3 Läufe); der
  Spiegel samt `vergleich-altsystem.sqlite` (beide Vergleichsdatenbanken jeweils mit `-wal`/`-shm`) wird 28 Tage nach dem endgültigen Umzug gelöscht (E34,
  `SPIEGEL_NACH_MS`; vor 1.H8B 14), spätestens am 01.03.2027 (scheitert das Löschen, zeigt die Statusseite „Löschen gescheitert am …“ – Felder `spiegel.versuch`/`klasse`
  –, neuer Versuch in jedem Durchgang; seit 1.H8). Zwischenordner löscht jeder Lauf am Ende selbst (`raeumeWeg`); scheitert das, bleibt der Ausgang des Laufs, wie er ist,
  und Schritt 3a holt es nach (1.H8B). Zuletzt prüft `aufraeumen` mit `lstat` (nur `ENOENT` heißt „weg“), was trotzdem noch da ist → `reste.ordner`;
  Schritt 3a speichert es gleich in `ausrollen.json` (`reste`, bei gescheiterter Prüfung `geprueft: false`), 3.H3. Die Löschregeln sind dieselben Funktionen
  fürs Löschen und Prüfen. `live-alt` prüft gegen `zustand/sicherung.json`: Die Nachtsicherung (`sicherung/lauf.mjs`) vermerkt zuerst den Erfolg und
  löscht dann `live.leer-…`/`live.vor-umzug-…` einzeln abgesichert.
- **Entschärfen (Ziel „test“, `ENTSCHAERFEN` in `aufbau.mjs`):** geleert `teacher` (der Testzugang der Instanz kommt beim Tausch hinein), `teacher_tokens`,
  `trusted_devices`, `beamer_pairs`, `student_devices`, `student_access`, `colleague_links`, `trash`, `podcasts`, `locks`; Spalten `lessons.parent_hash`,
  `lessons.parent_sealed`, `units.revise` auf NULL; von settings nur die Schlüssel aus `settingsErlaubt` (heute `subjects`); Dateien unter `trash/`,
  `podcast/`, der Sitzungen im Papierkorb und gelöschter Materialien weg; jede Sitzung bekommt einen neuen Code. Jede Tabelle und Spalte ist in
  `test/unit/server-umzug-schema.test.mjs` als Inhalt, Zugang oder neu eingeordnet – eine neue Spalte in `worker/db.js` lässt ihn scheitern, bis entschieden
  ist. Signierte Links (Downloads, Folien, Live-Tickets, Beamer) hängen am `SETTINGS_SECRET` der Instanz und gelten dort ohnehin nicht.
- **Immer:** `locks` leer, settings `mcp` und `storage_used` nicht übernommen; „live“: Links mit dem `SETTINGS_SECRET` aus `/etc/unterricks/live.env` neu
  versiegelt, settings `ai` = eigener Dienst bei OVHcloud ohne Schlüssel (`KI_LIVE`). Die Kennung `voter` offener Runden im Raum-Speicher ist ein HMAC mit dem
  alten Geheimnis (Abschnitt 15) – darum nennt der Prüfbericht offene Umfragen, Sammlungen und Plenumsrunden.
- **Prüfbericht** (`zustand/umzug-bericht.json` → Statusseite): erste Zeile „Schlüssel im Altsystem gehören zu diesem Server: ja / nein / nicht feststellbar“,
  offene Runden, je Tabelle Zeilen alt/neu und HMAC-Prüfsumme (Schlüssel in `umzug/`, nie der Prüfwert `fp`), Dateien (Zahl, Bytes, eine Prüfsumme), Räume
  mit Inhalt, alte Adressen, Dauer, Anfragen, Änderungen seit dem letzten Lauf (HMAC je Zeile in `vergleich-*.sqlite`), Abweichungen (nur Klassen; eine Probe
  übernimmt trotz Änderungen im laufenden Altsystem – „mit Abweichungen“), Zeitpunkt des endgültigen Umzugs, Löschfrist des Spiegels – nie Inhalte, Namen
  oder Adressen mit Schlüsseln.
- **Tests:** `test/unit/umzug.test.mjs` (Export), `test/unit/server-umzug.test.mjs` (Import mit Altsystem im Arbeitsspeicher), `server-umzug-schema.test.mjs`
  (Einordnung des Schemas), `npm run test:umzug` (Abschnitt 13).
