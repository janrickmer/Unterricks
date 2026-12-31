// db.js – D1-Schema (beim ersten Request je Isolate per CREATE TABLE IF NOT EXISTS; Änderungen nur additiv).
// freigegebene Wippen (Paket 4.H4, E57): gültig, solange die Sitzung (ohne Datum: die Freigabe) höchstens 14 Tage her ist; ?1 = shareSince(now)
export const shareSince = (now) => new Date(now - 14 * 86400e3).toISOString().slice(0, 10);
export const SHARE_VALID = "COALESCE((SELECT NULLIF(l.lesson_date,'') FROM lessons l WHERE l.id = wippe_shares.lesson_id), date(wippe_shares.at/1000,'unixepoch')) >= ?";
export const SCHEMA = [
  // qk = Schlüssel der Beurteilungsfrage, k = Folie (Präsentation:Seite), voter = Prüfwert aus Sitzung und Gerät – nie die Kennung des Geräts
  "CREATE TABLE IF NOT EXISTS wippe_shares (id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL, qk TEXT NOT NULL, q TEXT NOT NULL, k TEXT NOT NULL, num INTEGER NOT NULL, " +
    "code TEXT NOT NULL, items TEXT NOT NULL, at INTEGER NOT NULL, voter TEXT NOT NULL, UNIQUE(lesson_id, qk, voter), UNIQUE(lesson_id, qk, num))",
  "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  // genau eine Lehrkraft (id = 1); auth_hash = SHA-256 des im Browser per PBKDF2 abgeleiteten Schlüssels
  "CREATE TABLE IF NOT EXISTS teacher (id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL, salt TEXT NOT NULL, iterations INTEGER NOT NULL, auth_hash TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS teacher_tokens (token_hash TEXT PRIMARY KEY, device_hash TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, last_used INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS trusted_devices (device_hash TEXT PRIMARY KEY, label TEXT, created_at INTEGER NOT NULL, last_login INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS locks (k TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, window_start INTEGER NOT NULL, locked_until INTEGER NOT NULL DEFAULT 0)",
  // Unterrichtssitzungen
  "CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY, subject TEXT NOT NULL, klass TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', topic TEXT NOT NULL DEFAULT '', " +
    "duration_min INTEGER, lesson_date TEXT, ideas TEXT NOT NULL DEFAULT '', code TEXT NOT NULL UNIQUE, portal TEXT NOT NULL DEFAULT '', portal_version INTEGER NOT NULL DEFAULT 0, " +
    "portal_updated_at INTEGER, portal_source TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS lessons_sk ON lessons(subject, klass, created_at)",
  "CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, lesson_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, model TEXT, mode TEXT, created_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS chat_lesson ON chat(lesson_id, id)",
  // Dateien: area = student | teacher | presentation; kind = file (R2) | text (Markdown in D1, Download als PDF im Browser)
  "CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL, area TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL DEFAULT '', " +
    "size INTEGER NOT NULL DEFAULT 0, text TEXT, pages INTEGER, status TEXT NOT NULL DEFAULT 'ready', source TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS files_lesson ON files(lesson_id, area, created_at)",
  "CREATE TABLE IF NOT EXISTS slides (file_id TEXT NOT NULL, n INTEGER NOT NULL, size INTEGER NOT NULL, w INTEGER, h INTEGER, PRIMARY KEY (file_id, n))",
  // Schüler-Geräte (ohne Personendaten) und freigeschaltete Sitzungen (joined_at = erstes Betreten, Grundlage der 90-Minuten-Frist)
  "CREATE TABLE IF NOT EXISTS student_devices (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, klass TEXT, subject TEXT, created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS student_access (device_id TEXT NOT NULL, lesson_id TEXT NOT NULL, joined_at INTEGER NOT NULL, PRIMARY KEY (device_id, lesson_id))",
  "CREATE INDEX IF NOT EXISTS access_lesson ON student_access(lesson_id)",
  // Feibeitsblätter einer Sitzung und Entwürfe (aus dem Chat oder von Claude über den Connector)
  "CREATE TABLE IF NOT EXISTS fb_sheets (lesson_id TEXT NOT NULL, code TEXT NOT NULL, title TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (lesson_id, code))",
  "CREATE TABLE IF NOT EXISTS fb_drafts (id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL, data TEXT NOT NULL, source TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft', sheet_code TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS drafts_lesson ON fb_drafts(lesson_id, created_at)",
  // Überarbeitungen von Checkliste und Lösungsteil eines bestehenden Feibeitsblatts mit Claude (Nachtrag 67): Schnappschuss des Blattes, Ergebnis von Claude
  "CREATE TABLE IF NOT EXISTS fb_revisions (id TEXT PRIMARY KEY, code TEXT NOT NULL, data TEXT NOT NULL, result TEXT, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS fb_revisions_code ON fb_revisions(code, created_at)",
  // Planungsgrundlagen (Schulcurriculum, KCGO, E-Phasen-Curriculum, Abiturerlass …): Text je Seite, im Browser aus der PDF gezogen
  "CREATE TABLE IF NOT EXISTS bases (id TEXT PRIMARY KEY, subject TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, scope TEXT NOT NULL DEFAULT '[]', " +
    "note TEXT NOT NULL DEFAULT '', file_name TEXT, pages INTEGER NOT NULL DEFAULT 0, sections TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS bases_subject ON bases(subject, kind)",
  "CREATE TABLE IF NOT EXISTS base_pages (base_id TEXT NOT NULL, n INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (base_id, n))",
  // Unterrichtseinheiten: Rahmendaten, Plan (Leupold-Schema) und Zeilen des Ablaufs (Stundenfrage, Ablauf, Lernschritt, Datum)
  "CREATE TABLE IF NOT EXISTS units (id TEXT PRIMARY KEY, subject TEXT NOT NULL, klass TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'entwurf', " +
    "params TEXT NOT NULL DEFAULT '{}', plan TEXT NOT NULL DEFAULT '{}', rows TEXT NOT NULL DEFAULT '[]', version INTEGER NOT NULL DEFAULT 0, source TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS units_sk ON units(subject, klass, created_at)",
  // Krankheitsvertretung: Vorschlag (von Claude über den Connector), nach Bestätigung aktiv; archive = ursprüngliche Planung
  "CREATE TABLE IF NOT EXISTS substitutes (lesson_id TEXT PRIMARY KEY, status TEXT NOT NULL, proposal TEXT NOT NULL, archive TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, confirmed_at INTEGER)",
  // Zurücksetzen (reset.js): Kennungen gelöschter Sitzungen, deren Dateien in R2 und Live-Zustand noch zu löschen sind
  "CREATE TABLE IF NOT EXISTS reset_queue (lesson_id TEXT PRIMARY KEY, queued_at INTEGER NOT NULL)",
  // PDF-Druck von Claudes Gestaltung (render.js): k = 'slot' (nächster freier Auftrag – Cloudflare erlaubt kostenlos 1 je 10 s) bzw.
  // 'quota' (Tageskontingent aufgebraucht bis …); Verbrauch je UTC-Tag (Browserzeit in ms, Zahl der PDFs)
  "CREATE TABLE IF NOT EXISTS render_gate (k TEXT PRIMARY KEY, until INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS render_usage (day TEXT PRIMARY KEY, ms INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0)",
  // Kurseinstellungen aller Kurse (Gymnasium: Fach|Klasse/Kurs, z. B. powi|8A, evrel|8-K, powi|Q2-GK; Grundschule: gs|<Kurs-ID>):
  // Stundenplan [{day 1–5, minutes, time "HH:MM"|null}] und Schülerzahl (1–60, NULL = nicht eingetragen)
  "CREATE TABLE IF NOT EXISTS course_settings (subject TEXT NOT NULL, klass TEXT NOT NULL, weekdays TEXT NOT NULL DEFAULT '[]', " +
    "class_size INTEGER, updated_at INTEGER NOT NULL, PRIMARY KEY (subject, klass))",
  // Grundschulkurse: id = "gs" + 8 Hex = lessons.klass = units.klass = bases.subject der kurseigenen Planungsgrundlagen; classes = ["a","b"…]
  // (1–3, sortiert); religion 1 = Religion (Planungsgrundlage Ev. Religion Jg. 1–4), 0 = anderes Fach (subject_name); description nur für Claude
  "CREATE TABLE IF NOT EXISTS gs_courses (id TEXT PRIMARY KEY, grade INTEGER NOT NULL, classes TEXT NOT NULL DEFAULT '[]', " +
    "religion INTEGER NOT NULL DEFAULT 1, subject_name TEXT NOT NULL DEFAULT 'Religion', description TEXT NOT NULL DEFAULT '', " +
    "school_year TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  // Beamer über ein zweites Gerät (Nachtrag 15): Beamer-Code (6 Ziffern, 10 Minuten gültig) des Geräts am Beamer; key_hash = SHA-256 seines
  // geheimen pairKey (nur er holt die Kopplung ab). Gibt die Lehrkraft den Code ein, stehen hier Sitzung und Generation (beamerGen im Durable
  // Object); das Gerät holt sie einmal ab (die Zeile wird dabei gelöscht) und bekommt dann seinen signierten Beamer-Schlüssel (6 h).
  "CREATE TABLE IF NOT EXISTS beamer_pairs (code TEXT PRIMARY KEY, key_hash TEXT NOT NULL, created_at INTEGER NOT NULL, lesson_id TEXT, beamer_gen INTEGER, paired_at INTEGER)",
  // Podcast für den kommenden Unterricht (Nachtrag 22, nur Lehrkraft): eine Audiodatei aus Gemini Notebook je Unterrichtstag (day), in R2 unter
  // podcast/<id> (außerhalb der Sitzungen – nicht in Sicherung und Sitzungsdateien); delete_after = Beginn des zweiten Tages nach dem Unterrichtstag
  // (Berliner Zeit) – ab dann gelöscht (worker/podcast.js, cleanupPodcasts). Wenige Zeilen, deshalb ohne Index.
  "CREATE TABLE IF NOT EXISTS podcasts (id TEXT PRIMARY KEY, day TEXT NOT NULL, r2_key TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL, delete_after INTEGER NOT NULL)",
  // Freigabe-Links für Kolleg:innen (Nachtrag 51, worker/colleagues.js): je Zeile ein Link für eine Person (name) zu einer Sitzung oder Einheit (scope, target);
  // token_hash zum Nachschlagen (eindeutig), sealed = mit SETTINGS_SECRET verschlüsseltes Token (Link erneut kopieren). Deaktivieren löscht die Zeile.
  "CREATE TABLE IF NOT EXISTS colleague_links (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, sealed TEXT NOT NULL, scope TEXT NOT NULL, target TEXT NOT NULL, " +
    "name TEXT NOT NULL, created_at INTEGER NOT NULL, last_used INTEGER)",
  "CREATE INDEX IF NOT EXISTS idx_colleague_links_target ON colleague_links(scope, target)",
  // Unterrichtsfreie Tage (Einstellungen, Nachtrag 24): Zeitraum (Kalendertage in Berlin, JJJJ-MM-TT), Bezeichnung und Schule (gs = Grundschule, gym =
  // Gymnasium, both = beide). Höchstens 200 Zeilen (worker/freedays.js) – jede Abfrage liest alle, deshalb ohne Index (spart beim Anlegen des Schemas
  // eine Anweisung). An diesen Tagen hat die Schule keine Termine (params.schoolBreaks beim Rechnen, nie in units.params gespeichert).
  "CREATE TABLE IF NOT EXISTS free_days (id TEXT PRIMARY KEY, date_from TEXT NOT NULL, date_to TEXT NOT NULL, label TEXT NOT NULL, " +
    "scope TEXT NOT NULL CHECK (scope IN ('gs','gym','both')), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  // Papierkorb (Nachtrag 74, worker/trash.js): was Claude über den Konnektor gelöscht hat – kind material | fb_draft | fb_link | lesson | unit; der
  // Schnappschuss aller Zeilen liegt in R2 unter trash/<id>.json, die Dateien bleiben unter l/<Sitzung>/ liegen (lesson_ids = deren Sitzungen, r2_keys =
  // Dateien eines Materials, bytes = ihr Platz samt Schnappschuss – zählt zum belegten Speicher). place/info: Anzeige (Titel, Kurs, Datum, Zahlen).
  // Nach 30 Tagen endgültig gelöscht. Wenige Zeilen, deshalb ohne Index (spart beim Anlegen des Schemas eine Anweisung).
  "CREATE TABLE IF NOT EXISTS trash (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, lesson_id TEXT, unit_id TEXT, lesson_ids TEXT NOT NULL DEFAULT '[]', " +
    "r2_keys TEXT NOT NULL DEFAULT '[]', bytes INTEGER NOT NULL DEFAULT 0, place TEXT NOT NULL DEFAULT '{}', info TEXT NOT NULL DEFAULT '{}', actor TEXT NOT NULL DEFAULT 'claude', " +
    "deleted_at INTEGER NOT NULL)",
  // Klassen und Kurse beider Schulen (Umbau 3.H2, docs/umbau/DATENMODELL.md 3): ein Eintrag = eine Lerngruppe in einem Fach und einem Schuljahr („2026/27“).
  // id = Kurskennung aus gs_courses (Grundschule) bzw. "gy" + 8 Hex; group_key = Lerngruppe (groupKeyOf in public/shared.js: Q1 und Q2 sind ein Kurs);
  // members = Klassen eines gemischten Kurses (…-K) als JSON, sonst NULL; members_mirror = die Klassen in den Fach-Einstellungen, wie sie zuletzt gesehen wurden (nur beim Eintrag von heute);
  // class_size 1–60 oder NULL. Lesen und Schreiben: worker/classes.js
  "CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY, subject TEXT NOT NULL, group_key TEXT NOT NULL, school_year TEXT NOT NULL, members TEXT, " +
    "members_mirror TEXT, class_size INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (subject, group_key, school_year))",
  // Stundenplan einer Klasse ab einem Tag (DATENMODELL 4.1): weekdays = [{day 1–5, minutes 20–240, time "HH:MM"|null, week? "A"|"B"}] als JSON; an einem Tag gilt
  // die Zeile mit dem spätesten valid_from, das nicht danach liegt. Die erste gilt ab dem 1. August des Schuljahres (leer = noch keiner eingetragen)
  "CREATE TABLE IF NOT EXISTS course_times (course_id TEXT NOT NULL, valid_from TEXT NOT NULL, weekdays TEXT NOT NULL DEFAULT '[]', " +
    "created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (course_id, valid_from))",
  // Welche Woche eine A-Woche ist, je Schule (DATENMODELL 4.2): die Woche ab diesem Montag ist diese Woche, danach wechselt es jede Kalenderwoche
  // (weekLetter in public/planning.js). Wenige Zeilen
  "CREATE TABLE IF NOT EXISTS school_weeks (school TEXT NOT NULL CHECK (school IN ('gs','gym')), monday TEXT NOT NULL, week TEXT NOT NULL CHECK (week IN ('A','B')), " +
    "created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (school, monday))",
  // Kompetenzbereiche eines Fachs (DATENMODELL 8.2; gefüllt ab Paket 3.H3): level = sek1 | ob, names = Namen als JSON-Liste, source = claude | lehrkraft,
  // previous = die Liste davor mit ihrer Herkunft
  "CREATE TABLE IF NOT EXISTS competences (subject TEXT NOT NULL, level TEXT NOT NULL CHECK (level IN ('sek1','ob')), names TEXT NOT NULL DEFAULT '[]', " +
    "source TEXT, previous TEXT, updated_at INTEGER NOT NULL, PRIMARY KEY (subject, level))",
];

// Nachträglich ergänzte Spalten (bestehende Datenbanken bekommen sie per ALTER TABLE, nur additiv)
export const COLUMNS = [
  ["lessons", "homework", "TEXT NOT NULL DEFAULT ''"],
  ["lessons", "unit_id", "TEXT"],
  ["lessons", "unit_row", "TEXT"],
  ["fb_sheets", "kind", "TEXT NOT NULL DEFAULT ''"],   // 'escape' = Finale eines Escape-Rooms (Schüler:innen erreichen es über den Tunnel)
  ["files", "fb_code", "TEXT"],   // Notfall-Feibeitsblatt: Code des Feibeitsblatts, dessen analoges Arbeitsblatt diese PDF ist
  ["files", "fb_sig", "TEXT"],    // … und ihr Stand (mit/ohne QR-Code zur Checkliste, mit/ohne KI-Satz) – ändert er sich, wird sie erneuert
  ["lessons", "start_time", "TEXT"],   // Beginn der Sitzung „HH:MM“ (Ortszeit): Hausaufgabe ab 15 min vor dem Ende, Präsentation ab 5 min nach dem Ende
  ["files", "shown_until", "INTEGER"], // Präsentation: letzte im Unterricht gezeigte Folie (Schüler:innen bekommen nur Folie 1 bis hier)
  ["files", "cut_size", "INTEGER"],    // … Größe der gekürzten PDF (in R2 unter fileKey + "-bis"), NULL = keine
  ["files", "code_slides", "TEXT"],  // Präsentation: Platzhalterfolien für die Codefolie [{n, lines}] als JSON (cleanCodeSlides), NULL = keine
  ["lessons", "student_ai", "INTEGER NOT NULL DEFAULT 1"],   // KI-Begriffshilfe für Schüler:innen während der Stunde (1 = angeboten)
  // Druckliste „Von der Lehrkraft auszudrucken“ (area = 'print'): Anzahl, beidseitig (1) / einseitig (0), Farbe (1) / schwarz-weiß (0)
  ["files", "print_copies", "INTEGER"],
  ["files", "print_duplex", "INTEGER"],
  ["files", "print_color", "INTEGER"],
  ["student_devices", "auth_until", "INTEGER"],   // Anmeldung gilt bis hier (90 min nach der Passworteingabe); NULL = Passwort nötig
  // Von Claude gestaltetes Material (kind 'file', PDF in R2): html = Claudes Gestaltung, html_at = ihr Stand, pdf_at = Stand der gedruckten
  // PDF (fehlt oder älter = noch nicht bzw. veraltet gedruckt), render_error = letzte Meldung des Druckers
  ["files", "html", "TEXT"],
  ["files", "html_at", "INTEGER"],
  ["files", "pdf_at", "INTEGER"],
  ["files", "render_error", "TEXT"],
  // Grundschule: „Inhalt der Unterrichtsstunde“ und „Hinweis der Lehrkraft“ für die Elternansicht; Elternlink (nur SHA-256 von
  // "eltern|v1|" + Token zum Nachschlagen und eine mit SETTINGS_SECRET versiegelte Kopie zum erneuten Kopieren); 1 = Ausfall-Eintrag
  ["lessons", "parent_summary", "TEXT NOT NULL DEFAULT ''"],
  ["lessons", "parent_note", "TEXT NOT NULL DEFAULT ''"],
  ["lessons", "parent_hash", "TEXT"],
  ["lessons", "parent_sealed", "TEXT"],
  ["lessons", "cancelled", "INTEGER NOT NULL DEFAULT 0"],
  ["units", "revise", "TEXT"],         // Grundschule: Ausfälle (Krankmeldung) und Überarbeitungshinweis als JSON; NULL = nie ausgefallen
  // Bildkarten (Grundschule): {v:1, texts, share, rev} als JSON, NULL = keine Bildkarten; Zahl der Kartenbilder in slides und der Stand der
  // PDF, aus dem sie erstellt wurden
  ["files", "cards", "TEXT"],
  ["files", "card_pages", "INTEGER"],
  ["files", "card_img_at", "INTEGER"],
  // Planungsgrundlagen: Original-PDF in R2 unter b/<id>.pdf (NULL = nur Text) und wann sie gespeichert wurde
  ["bases", "pdf_size", "INTEGER"],
  ["bases", "pdf_at", "INTEGER"],
  // Entscheidung der Lehrkraft (mit Claude) zum offenen Teil der vorigen Sitzung nach einem Zwischenstopp: {v:1, choice "uebernehmen"|"verzichten",
  // prevId, prevVersion, at} als JSON; gilt nur, solange die vorige Sitzung dieselbe ist und ihr Eintrag dieselbe Version hat (stopDecision)
  ["lessons", "stop_decision", "TEXT"],
  // Notizen der Lehrkraft zu den Folien (Nachtrag 20, nur Lehrkraft): {v:1, rev, slides:[{n, items}]} als JSON an der Präsentation (rev = Versionsschutz);
  // clean_size: NULL = Schüler:innen bekommen die PDF wie hochgeladen; sonst trägt sie Anhänge/Notizen – Schüler:innen bekommen nur die bereinigte
  // Fassung (R2 fileKey + "-ohne-notizen"), 0 = die fehlt noch; notes_of: Anmerkungs-PDF („Material nur für die Lehrkraft“) = Kennung ihrer Präsentation
  ["files", "notes", "TEXT"],
  ["files", "clean_size", "INTEGER"],
  ["files", "notes_of", "TEXT"],
  // Zusammenfassung der Sitzung für die Lehrkraft (Nachtrag 21, nur Lehrkraft; schreibt Claude mit update_lesson bzw. die Lehrkraft): Text, Zeitpunkt
  // (NULL = nie bzw. gelöscht) und Fingerabdruck der Planung zu diesem Zeitpunkt (planFingerprint, NULL = unbekannt) für den Hinweis „danach geändert“
  ["lessons", "teacher_summary", "TEXT NOT NULL DEFAULT ''"],
  ["lessons", "teacher_summary_at", "INTEGER"],
  ["lessons", "share_text", "TEXT"],   // Absatz für die Weitergabe (Nachtrag 39): JSON {v:1, passiert, kompetenz, ziel, at}
  ["lessons", "teacher_summary_plan", "TEXT"],
  // Zeitpunkt, zu dem die Planung dieser Sitzung zuletzt wirklich gespeichert wurde (Nachtrag 26): Schulportal-Eintrag bzw. Verlaufsplan von der
  // Lehrkraft auf der Sitzungsseite, „Mit KI neu erstellen“, save_schulportal_entry, save_verlaufsplan – nicht beim Laden einer Sitzungsdatei und nicht
  // durch die Vertretung (portal_updated_at zählt jede Änderung). NULL = nie (bzw. vor dieser Spalte, siehe planSavedAt in worker/lessons.js)
  ["lessons", "plan_saved_at", "INTEGER"],
  // Gegenstände, die die Lehrkraft für diese Sitzung mitbringen muss (Nachtrag 28, beide Schulformen): {v:1, rev, items:[{t, w}]} als JSON (public/bring.js) –
  // t = Gegenstand, w = Hinweis (höchstens zwei Sätze: wo in der Stunde und in welcher Lerngruppe); rev zählt jede Speicherung (Schutz vor Überschreiben).
  // NULL = nie gesetzt. Die Startseite liest sie mit den Sitzungen des nächsten Arbeitstags (printjobs.js, keine zusätzliche Abfrage)
  ["lessons", "bring", "TEXT"],
  // Phasen der Folien einer Präsentation (Nachtrag 34): {v:1, pdf, hand, auto} als JSON (slidePhasesData in public/shared.js) – pdf = je Folie die Phase aus der
  // unsichtbaren Zeile „Unterricks-Phase: n“ (1–99 bzw. null), hand = von der Lehrkraft zugeordnet (gilt vor pdf), auto = wo Unterricks zuletzt selbst einen
  // Zwischenstopp in den Schulportal-Eintrag geschrieben hat ({phase, until}). NULL = nie gesetzt (ältere Präsentation: keine Phasen)
  ["files", "slide_phases", "TEXT"],
  // Grundschule (Nachtrag 31b): Druckangaben dieser Sitzung für Bildkarten ANDERER Sitzungen des Kurses, auf die ihr Verlaufsplan verweist – {"<file_id>":
  // {copies, duplex, color} | {off: true}} als JSON (cardPrintsOf in public/shared.js); ohne Eintrag 1x, einseitig, farbig (CARD_PRINT). NULL = nie geändert
  ["lessons", "card_prints", "TEXT"],
  // Videofolien einer Präsentation (Nachtrag 38): {v:1, pdf, hand} als JSON (videoSlidesData in public/videoslides.js) – je Eintrag {n, id, start?, end?, title?}
  // (Folie, YouTube-Kennung, Ausschnitt in Sekunden, Titel; nie eine Adresse); pdf = aus der unsichtbaren Zeile „Unterricks-Video: …“ erkannt, hand = von der
  // Lehrkraft festgelegt (gilt vor pdf, [] = bewusst keine). NULL = keine
  ["files", "video_slides", "TEXT"],
  // Kurzplan für die Lehrkraft (Nachtrag 42, nur Lehrkraft; schreibt Claude mit update_lesson kurzplan_lehrkraft): {v:1, phases:[{n, steps}], plan, at} als JSON
  // (public/teacherplan.js) – je Phase des Verlaufsplans 1–3 Anweisungen, plan = Fingerabdruck der Planung beim Speichern (passt er nicht mehr, kürzt
  // „Ich bin jetzt im Unterricht“ selbst). NULL = keiner
  ["lessons", "teacher_plan", "TEXT"],
  // „Ablauf Schritt für Schritt“ (Nachtrag 61, nur Grundschule und nur Lehrkraft; schreibt Claude mit save_unterrichtsablauf): {v:1, plan, at, steps:[{k, n, p, t,
  // card?, file?}]} als JSON (public/gssteps.js) – die Stunde als Folge kurzer Schritte für „Unterricht starten“ in „Ich bin jetzt im Unterricht“; je Schritt
  // Art (do | read | handout), Anker im Verlaufsplan (Phase n, ihre p-te Inhaltszeile, 0 = Überschrift), Text, Bildkarte {f, i} und Datei; plan = Fingerabdruck des
  // Verlaufsplans beim Speichern (passt er nicht mehr, zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt). NULL = keiner. Nicht in Sitzungsdatei,
  // Sicherung und Einheitsdatei
  ["lessons", "gs_steps", "TEXT"],
  // Material erscheint live mit seiner Materialfolie (Nachtrag 44, Teil 1): {v:1, seen:[{k, at}], refs:[{r, at}]} als JSON (public/reveal.js) – seen = Überschriften
  // der Codefolien, die live gezeigt wurden (schreibt das Durable Object, worker/live.js), refs = von der Lehrkraft freigegebenes Material („f:<Datei>“,
  // „s:<Code>“). Nur wachsend, nie zurückgesetzt; gelöscht mit der Sitzung. Laufzeitstand – nicht in Sitzungsdatei, Sicherung und Einheitsdatei. NULL = nichts
  ["lessons", "reveals", "TEXT"],
  // Fachbegriffe dieser Sitzung (Nachtrag 44/47; Gymnasium ab Jg. 5, Karteikarten für die Schüler:innen ab 2 Minuten vor dem Ende): {v:1, rev, items:[{t, d}]}
  // als JSON (public/terms.js) – t = Begriff, d = Definition; rev zählt jede Speicherung (Schutz vor Überschreiben). NULL = nie gesetzt
  ["lessons", "terms", "TEXT"],
  // Umfragefolien einer Präsentation (Nachtrag 46): {v:1, pdf, hand} als JSON (pollSlidesData in public/polls.js) – je Eintrag {n, q, options} (Folie, Frage,
  // 2–6 Antworten); pdf = aus der unsichtbaren Zeile „Unterricks-Umfrage: …“ erkannt, hand = von der Lehrkraft festgelegt (gilt vor pdf, [] = bewusst keine). NULL = keine
  ["files", "poll_slides", "TEXT"],
  // Ergebnisse beendeter Umfragen dieser Sitzung (Nachtrag 46): {v:1, list:[{k, n, q, options, counts, total, at}]} als JSON (public/polls.js) – schreibt das
  // Durable Object 2 Minuten nach der ersten Antwort (worker/live.js); nur Zahlen je Antwort, nie Geräte. Laufzeitstand – nicht in Sitzungsdatei, Sicherung
  // und Einheitsdatei; gelöscht mit der Sitzung bzw. mit der Präsentation, zu der die Umfrage gehört. NULL = keine
  ["lessons", "polls", "TEXT"],
  // Wortwolken- und Textbündelfolien einer Präsentation (Nachtrag 54): {v:1, pdf, hand} als JSON (collectSlidesData in public/collects.js) – je Eintrag {n, kind, q, max}
  // (Folie, „cloud“ bzw. „texts“, Fragestellung, Höchstzahl je Gerät 1–10); pdf = aus der unsichtbaren Zeile „Unterricks-Wortwolke: …“ bzw. „Unterricks-Textbündel: …“
  // erkannt, hand = von der Lehrkraft festgelegt (gilt vor pdf, [] = bewusst keine). NULL = keine
  ["files", "collect_slides", "TEXT"],
  // Ergebnisse beendeter Wortwolken und Textbündel dieser Sitzung (Nachtrag 54): {v:1, list:[{k, n, kind, q, max, total, at, items}]} als JSON (public/collects.js) –
  // schreibt das Durable Object, sobald eine Sammlung endet bzw. die Lehrkraft danach einen Eintrag aus- oder einblendet (worker/live.js); nur die Einträge, nie Geräte.
  // Laufzeitstand – nicht in Sitzungsdatei, Sicherung und Einheitsdatei; gelöscht mit der Sitzung bzw. mit der Präsentation, zu der die Sammlung gehört. NULL = keine
  ["lessons", "collects", "TEXT"],
  // Wippe- und Plenums-Folien einer Präsentation (Nachtrag 70): {v:1, pdf, hand} als JSON (wippeSlidesData in public/wippe.js) – je Eintrag {n, kind "wippe" | "plenum", q, task?}
  // (Folie, Beurteilungsfrage, Aufgabe der Wippe); pdf = aus der unsichtbaren Zeile „Unterricks-Argumentationswippe: …“ bzw. „Unterricks-Plenums-Argumente: …“ erkannt,
  // hand = von der Lehrkraft festgelegt (gilt vor pdf, [] = bewusst keine). NULL = keine
  ["files", "wippe_slides", "TEXT"],
  // Freigeschaltete Argumentationswippen dieser Sitzung (Nachtrag 70): {v:1, list:[{k, n, q, task, at}]} als JSON (public/wippe.js) – schreibt das Durable Object, sobald eine
  // Wippe-Folie live gezeigt wird; nur Folie, Frage und Aufgabe (die Argumente liegen nur auf den Geräten der Schüler:innen). Laufzeitstand – nicht in Sitzungsdatei,
  // Sicherung und Einheitsdatei; gelöscht mit der Sitzung bzw. mit der Präsentation, zu der die Wippe gehört. NULL = keine
  ["lessons", "wippes", "TEXT"],
  // Zuletzt in die Zwischenablage kopierter Stand des Schulportal-Eintrags (Nachtrag 53): SHA-256 (hex) des kopierten Textes – das Fenster „Schulportal-Eintrag
  // und Hausaufgabe“ ist aufgeklappt, solange der aktuelle Stand noch nie kopiert wurde. Laufzeitstand – nicht in Sitzungsdatei, Sicherung und Einheitsdatei. NULL = nie
  ["lessons", "portal_copied", "TEXT"],
  // Musterlösung einer Selbstlern-Phase (Nachtrag 63; add_material_pdf mit musterloesung: true): release_after = 'next' – für die Schüler:innen erst ab dem Beginn der
  // nächsten Sitzung derselben Lerngruppe (beim Abruf berechnet: nextSession in worker/lessons.js, solutionRelease in public/selbstlern.js; NULL = wie jedes Material);
  // released_at = von der Lehrkraft mit „Jetzt freigeben“ sofort freigegeben (ms; NULL = nicht). Beides wird beim Ablegen gesetzt bzw. nur von der Lehrkraft geändert
  ["files", "release_after", "TEXT"],
  ["files", "released_at", "INTEGER"],
  // Phasentexte (Nachtrag 65; Gymnasium ab Jg. 5, schreibt Claude mit save_phasentexte): {v:1, plan, at, items:[{n, h?, l, t}]} als JSON (public/phasetexts.js) – je Phase
  // des Schulportal-Eintrags ein Text für die Schüler:innen (n = Phase, h = eigene Überschrift, l = Titel der Phase beim Speichern, t = Text); plan = Fingerabdruck des
  // Eintrags beim Speichern. NULL = keine. Reisen mit der Sitzungsdatei
  ["lessons", "phase_texts", "TEXT"],
  // Stand der PDF „Inhalte dieser Sitzung“ (Nachtrag 65; worker/contents.js): {v:1, key, phases, ok, tried, err, perm, printed, at} als JSON (contentsState) – welche
  // Seite zuletzt abgelegt und ob sie gedruckt ist (die Datei selbst: files.source = 'inhalte'). Laufzeitstand – nicht in Sitzungsdatei, Sicherung und Einheitsdatei
  ["lessons", "contents", "TEXT"],
  // Foto vom Tafelbild in der Sicherungsfolie (Nachtrag 64, public/tafellib.js): tafel_slides = Sicherungsfolien der Präsentation {v:1, list:[{n, box, std?, title?}]} aus der
  // unsichtbaren Zeile „Unterricks-Sicherung: Foto x y b h“ (…/ready); tafel_photos = je Sicherungsfolie höchstens ein Foto {v:1, list:[{n, v, w, h, size, at}]} (JPEG in R2
  // unter l/<Sitzung>/t/<Präsentation>/<n>-<v>.jpg); tafel_size = ihre Summe in Byte (Speichergrenze). NULL = keine. Laufzeitstand der Sitzung – nicht in Sitzungsdatei und
  // Sicherung (dort liegen die Fotos nur als Material für die Lehrkraft, siehe public/sessionio.js)
  ["files", "tafel_slides", "TEXT"],
  ["files", "tafel_photos", "TEXT"],
  ["files", "tafel_size", "INTEGER"],
  // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3; Gymnasium Jg. 5 bis Q4, nur Lehrkraft – schreibt Claude mit update_lesson fachwissen_lehrkraft bzw. die
  // Lehrkraft, public/knowledge.js): Text, Zeitpunkt (NULL = nie bzw. gelöscht) und Fingerabdruck der Planung beim Speichern (planFingerprint, wie bei der
  // Zusammenfassung) für den Hinweis „danach geändert“. Reist mit der Sitzungsdatei; im Podcast zum Unterrichtstag
  ["lessons", "teacher_knowledge", "TEXT NOT NULL DEFAULT ''"],
  ["lessons", "teacher_knowledge_at", "INTEGER"],
  ["lessons", "teacher_knowledge_plan", "TEXT"],
  // Klasse bzw. Kurs (courses.id) der Einheit und der Sitzung (Umbau 3.H2, DATENMODELL 3.4) – neben klass, das bleibt; eine Sitzung mit Einheit trägt immer
  // dieselbe wie ihre Einheit. NULL = noch nicht zugeordnet (assignCourses in worker/classes.js). Geht nie an Schüler:innen, Eltern oder Kolleg:innen
  ["units", "course_id", "TEXT"],
  ["lessons", "course_id", "TEXT"],
  // Frühere Stände des Stundenplans dieser Einheit (DATENMODELL 4.3): [{until, weekdays}] als JSON, nach until aufsteigend, höchstens zehn; der jüngste steht in
  // params.weekdays. NULL = keine. Verwaltet nur der Server; beim Rechnen liegen sie als params.before in den Rahmendaten
  ["units", "times_before", "TEXT"],
  // Kompetenz je Stunde (DATENMODELL 8.1): {uid: {bereich, text}} als JSON, NULL = keine. Beim Lesen liegt sie als „kompetenz“ an der Zeile (withCompetences)
  ["units", "competences", "TEXT"],
  // Kurseinstellungen sind seit 3.H2 nur noch ein Spiegel für das Zurückrollen (DATENMODELL 11): mirror_at = updated_at heißt „vom neuen Stand geschrieben bzw.
  // gesehen“; verschieden = der vorige Stand hat sie danach geändert; NULL = noch nie gesehen
  ["course_settings", "mirror_at", "INTEGER"],
];

// Indizes über nachträglich ergänzte Spalten (nach den Spalten angelegt; ein Fehler – z. B. alte Doppelungen – hält den Betrieb nicht auf)
export const INDEXES = [
  "CREATE UNIQUE INDEX IF NOT EXISTS lessons_unit_row ON lessons(unit_id, unit_row) WHERE unit_id IS NOT NULL AND unit_row IS NOT NULL",
  "CREATE UNIQUE INDEX IF NOT EXISTS lessons_parent_hash ON lessons(parent_hash) WHERE parent_hash IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS lessons_date ON lessons(subject, klass, lesson_date)",
  "CREATE INDEX IF NOT EXISTS files_cards ON files(updated_at) WHERE cards IS NOT NULL",   // Bildkarten, deren Bilder noch fehlen (cards/pending)
  // Druckaufträge für den nächsten Arbeitstag (printjobs.js, bei jedem Aufruf einer Startseite): Sitzungen eines Tages ohne Durchsuchen aller Sitzungen
  "CREATE INDEX IF NOT EXISTS lessons_day ON lessons(lesson_date)",
  // Feibeitsblatt aus einer früheren Sitzung wieder gebraucht (Nachtrag 45): dasselbe Blatt in anderen Sitzungen ohne Durchsuchen aller Verknüpfungen
  "CREATE INDEX IF NOT EXISTS fb_sheets_code ON fb_sheets(code)",
  // Sitzungen und Einheiten einer Klasse bzw. eines Kurses (Umbau 3.H2)
  "CREATE INDEX IF NOT EXISTS lessons_course ON lessons(course_id, lesson_date)",
  "CREATE INDEX IF NOT EXISTS units_course ON units(course_id)",
  // freigegebene Wippen (Paket 4.H4) gehen mit ihrer Sitzung und sobald sie ausfällt – an jeder Stelle, die das tut (nach den Spalten: cancelled)
  "CREATE TRIGGER IF NOT EXISTS wippe_shares_gone AFTER DELETE ON lessons BEGIN DELETE FROM wippe_shares WHERE lesson_id = OLD.id; END",
  "CREATE TRIGGER IF NOT EXISTS wippe_shares_cancelled AFTER UPDATE OF cancelled ON lessons WHEN NEW.cancelled = 1 BEGIN DELETE FROM wippe_shares WHERE lesson_id = NEW.id; END",
];
const UNIQUE_INDEX = /^CREATE UNIQUE /;

let ready = null, warm = false;
/* true, sobald das Schema in diesem Isolate angelegt ist – vor ensureSchema abgefragt: false heißt, diese Anfrage legt es gerade an (1 Batch, je Tabelle mit
   nachträglichen Spalten ein PRAGMA und höchstens ein Batch – seit Nachtrag 39 je Tabelle gebündelt –, eindeutige Indizes einzeln, die übrigen zusammen), lange
   Abfragen (Beamer-Code) halten dann nicht (höchstens 50 D1-Anweisungen je Aufruf im Free-Plan) */
export const schemaWarm = () => warm;
export function ensureSchema(db) {
  if (!ready) ready = (async () => {
    await db.batch(SCHEMA.map((s) => db.prepare(s)));
    // je Tabelle: Spalten nachsehen, fehlende in EINEM Batch anlegen – eine frische Datenbank braucht so 1 + 7 PRAGMA + 7 Batches + 2 eindeutige Indizes + 1 Batch
    // = 18 Aufrufe statt einer je Spalte (mit Nachtrag 39 wären es 51 gewesen – über der Grenze von 50 je Aufruf, die Indizes wären still nicht angelegt worden)
    const missingOf = async (table) => {
      const info = await db.prepare("PRAGMA table_info(" + table + ")").all();
      const have = new Set((info.results || []).map((r) => r.name));
      return COLUMNS.filter(([t, col]) => t === table && !have.has(col));
    };
    const alter = ([t, col, def]) => db.prepare("ALTER TABLE " + t + " ADD COLUMN " + col + " " + def);
    for (const table of [...new Set(COLUMNS.map((c) => c[0]))]) {
      const miss = await missingOf(table);
      if (!miss.length) continue;
      try { await db.batch(miss.map(alter)); }
      catch (e) {
        if (!/duplicate column/i.test(String(e && e.message))) throw e;
        // gleichzeitig von einer anderen Instanz angelegt (der Batch ist eine Transaktion – nichts davon gilt): neu nachsehen, einzeln ergänzen
        for (const c of await missingOf(table)) {
          try { await alter(c).run(); } catch (e2) { if (!/duplicate column/i.test(String(e2 && e2.message))) throw e2; }
        }
      }
    }
    // eindeutige Indizes einzeln: ein Batch ist eine Transaktion – scheiterte einer an alten Doppelungen, fehlten sonst auch alle übrigen. Die anderen können daran
    // nicht scheitern und gehen in einem Batch (sonst einzeln)
    const single = async (list) => { for (const s of list) { try { await db.prepare(s).run(); } catch (e) { console.warn("Index nicht angelegt:", e && e.message); } } };
    const plain = INDEXES.filter((s) => !UNIQUE_INDEX.test(s));
    await single(INDEXES.filter((s) => UNIQUE_INDEX.test(s)));
    try { await db.batch(plain.map((s) => db.prepare(s))); } catch { await single(plain); }
    warm = true;
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

export async function getSetting(db, key) {
  const r = await db.prepare("SELECT value FROM settings WHERE key=?1").bind(key).first();
  if (!r) return null;
  try { return JSON.parse(r.value); } catch { return null; }
}
export const setSettingStmt = (db, key, value) =>
  db.prepare("INSERT INTO settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(key, JSON.stringify(value));
export const setSetting = (db, key, value) => setSettingStmt(db, key, value).run();

/* Beamer-Codes gelten 10 Minuten; eine Kopplung kurz vor dem Ablauf kann das Gerät noch bis 12 Minuten nach dem Erzeugen abholen */
export const BEAMER_PAIR_TTL_MS = 10 * 60e3, BEAMER_PAIR_KEEP_MS = 12 * 60e3;
/* Geräte der Schüler:innen: 12 Monate nach der letzten Nutzung gelöscht (Paket 4.H7, E54), samt ihren Zugängen */
export const DEVICE_KEEP_MS = 365 * 86400e3;
export const ORPHAN_ACCESS_SQL = "DELETE FROM student_access WHERE device_id NOT IN (SELECT id FROM student_devices)";
/* Aufräumen: abgelaufene Anmeldungen, alte Sperr-Zähler und Beamer-Codes */
export function cleanupStatements(db, now) {
  return [
    db.prepare("DELETE FROM teacher_tokens WHERE expires_at < ?1").bind(now),
    db.prepare("DELETE FROM student_devices WHERE last_seen < ?1").bind(now - DEVICE_KEEP_MS),
    db.prepare(ORPHAN_ACCESS_SQL),
    db.prepare("DELETE FROM locks WHERE locked_until < ?1 AND window_start < ?2").bind(now, now - 2 * 86400e3),
    db.prepare("DELETE FROM render_usage WHERE day < ?1").bind(new Date(now - 30 * 86400e3).toISOString().slice(0, 10)),
    db.prepare("DELETE FROM beamer_pairs WHERE created_at < ?1").bind(now - BEAMER_PAIR_KEEP_MS),   // abgelaufene Beamer-Codes
    db.prepare("DELETE FROM fb_revisions WHERE updated_at < ?1").bind(now - 30 * 86400e3),   // Überarbeitungen mit Claude (Nachtrag 67): nach 30 Tagen
    db.prepare("DELETE FROM wippe_shares WHERE NOT (" + SHARE_VALID + "1)").bind(shareSince(now)),   // freigegebene Wippen: 14 Tage nach der Sitzung (E57)
  ];
}
