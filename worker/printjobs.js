// printjobs.js – „Druckaufträge“ (Anforderung 14, Feld auf der Startseite der Lehrkraft): der nächste Tag mit Unterricht
// (Europe/Berlin; Mo–Do der folgende Tag, Fr/Sa/So der Montag; ist dort laut Stundenplan kein Unterricht – Ferien, Feiertag, ausgefallener
// Termin –, der nächste Tag mit Unterricht) und – seit Nachtrag 33 – daneben die Sitzungen von heute, deren geplantes Ende (Beginn + Dauer)
// noch nicht erreicht ist; je Sitzung die Dateien ihrer Druckliste „Von der Lehrkraft auszudrucken“ – beide Schulformen, dieselbe Auswahl wie
// printFiles() in public/materialbox.js (Grundschule samt Bildkarten, Nachtrag 31).
import { json, bad } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { fileOut, PRINT_COURSE_COL } from "./lessons.js";
import { loadSubjectConfigs } from "./bases.js";
import { scheduleUnit } from "./units.js";
import { gsCourseOut } from "./gs.js";
import { berlinToday, berlinTime, addDays, daysBetween, isIsoDate, lessonTimes, subjectName, subjectShort, classShort, printCourse, printFileName, cardPrintsOf, refCardsOf, printPacks, GS_SUBJECT } from "../public/shared.js";
import { nextWorkday, printTargetDay, PRINT_AHEAD_DAYS, withCalendar } from "../public/planning.js";
import { calendarStmt, calendarOf } from "./freedays.js";
import { bringRead, packList } from "../public/bring.js";

/* Spalten wie FILE_COLS (lessons.js) für fileOut – ohne den Text von Textmaterial (holt der Browser bei Bedarf über die Sitzung) und ohne
   Claudes Gestaltung (nur das Kennzeichen „gestaltet“); mit dem Kurs der Sitzung für den Druck-Namen (Nachtrag 32, Spalte in derselben Anweisung) */
const PRINT_COLS = "id, lesson_id, area, kind, name, mime, size, pages, status, source, created_at, fb_code, fb_sig, print_copies, print_duplex, print_color, " +
  "html_at, pdf_at, render_error, CASE WHEN html IS NULL THEN NULL ELSE '' END AS html, '' AS design_text, cards, card_pages, card_img_at, " + PRINT_COURSE_COL;
/* Druckliste der Sitzungen zweier Tage (?1 = Tag der Druckaufträge, ?2 = heute – Nachtrag 33, dieselbe Anweisung; ein Tag allein: ?2 frei = NULL;
   Ausfall-Einträge der Grundschule zählen nie): alles im Bereich „print“, in der Grundschule
   zusätzlich PDFs der Kinder mit „Auch ausdrucken“ (print_copies) und – seit Nachtrag 31 – Bildkarten mit Druckangaben (Dateien der Lehrkraft mit cards
   und print_copies; heruntergenommene und ältere ohne print_copies nicht), wie in der Sitzung; Reihenfolge wie dort (created_at). Ohne html (PRINT_COLS). */
const DAY_LESSONS = "SELECT id FROM lessons WHERE lesson_date IN (?1, ?2) AND cancelled=0";
/* Nachtrag 31b: in derselben Anweisung (UNION ALL, ref_card = 1) die Bildkarten aller Sitzungen der Grundschulkurse, die an diesen Tagen Unterricht haben – ob der
   Verlaufsplan einer Sitzung auf sie verweist, entscheidet routePrintNext (refCardsOf in public/shared.js); owner_klass = Kurs der Sitzung, der sie gehören */
export const PRINT_FILES_SQL = "SELECT " + PRINT_COLS + ", 0 AS ref_card, NULL AS owner_klass FROM files WHERE lesson_id IN (" + DAY_LESSONS + ") AND (area='print' OR (print_copies IS NOT NULL " +
  "AND ((area='student' AND cards IS NULL) OR (area='teacher' AND cards IS NOT NULL)) AND lesson_id IN (" + DAY_LESSONS + " AND subject='" + GS_SUBJECT + "'))) " +
  "UNION ALL SELECT " + PRINT_COLS + ", 1 AS ref_card, (SELECT klass FROM lessons WHERE id=files.lesson_id) AS owner_klass FROM files WHERE cards IS NOT NULL AND area='teacher' " +
  "AND lesson_id IN (SELECT id FROM lessons WHERE subject='" + GS_SUBJECT + "' AND klass IN (SELECT klass FROM lessons WHERE lesson_date IN (?1, ?2) AND cancelled=0 AND subject='" + GS_SUBJECT + "')) " +
  "ORDER BY created_at";
/* Umbau 3.H5: dieselben Anweisungen für einen Zeitraum (?1 bis ?2) statt zweier Tage */
const inRange = (sql) => sql.replaceAll("lesson_date IN (?1, ?2)", "lesson_date BETWEEN ?1 AND ?2");

// erster Tag mit einer (nicht ausgefallenen) Sitzung im Suchfenster und die Sitzungen des Zieltags – beide über den Index lessons_day
export const FIRST_DAY_SQL = "SELECT MIN(lesson_date) AS d FROM lessons WHERE lesson_date >= ?1 AND lesson_date <= ?2 AND cancelled=0";
// … samt den Gegenständen, die die Lehrkraft mitbringen muss (Nachtrag 28: roter Kasten „Für den nächsten Arbeitstag einpacken“ – dieselbe Anweisung) und
// ob eine Krankheitsvertretung bzw. Selbstlern-Phase aktiv ist (Gymnasium: dann kommt die Lehrkraft nicht und packt nichts ein – Prüfbefund; Suche über den Schlüssel von substitutes);
// ?1 und ?2 wie bei PRINT_FILES_SQL (Tag der Druckaufträge und heute)
// … in der Grundschule samt Verlaufsplan und den Druckangaben für wiederverwendete Bildkarten (Nachtrag 31b – die Verweise darin bestimmen sie); seit Nachtrag 42
// in beiden Schulformen samt Verlaufsplan bzw. Schulportal-Eintrag (portal): danach ordnen die Sitzungspakete ihre Materialien (dieselbe Anweisung)
export const DAY_SESSIONS_SQL = "SELECT id, subject, klass, title, lesson_date, start_time, duration_min, bring, (SELECT status FROM substitutes WHERE lesson_id=lessons.id) AS sub, " +
  "portal AS plan, CASE WHEN subject='" + GS_SUBJECT + "' THEN card_prints END AS card_prints " +
  "FROM lessons WHERE lesson_date IN (?1, ?2) AND cancelled=0";

/* Sitzungen nach Beginn (ohne Uhrzeit zuletzt), dann Kurs bzw. Klasse, dann Titel (auch für den Podcast, worker/podcast.js) */
export const sessionOrder = (a, b) => (a.startTime || "99:99").localeCompare(b.startTime || "99:99") || a.label.localeCompare(b.label, "de", { numeric: true }) || a.title.localeCompare(b.title, "de");

/* GET /api/teacher/print-next → {today, candidate (nomineller nächster Arbeitstag), date (Tag der Druckaufträge oder null), sessions: [{id, subject,
   klass, title, date, startTime, durationMin, school "gym"|"gs", label (wie im Wochenkalender), subtitle (Unterzeile einer Text-PDF wie in der Sitzung),
   printCourse (Kurs im Druck-Namen, Nachtrag 32: „PoWi8“, „Reli4“ – den Namen selbst trägt jede Datei als printName), course? {id, short, label}, files: [fileOut ohne Text], bring? [{item, note}] (Gegenstände zum Mitbringen, Nachtrag 28 – nur wenn es welche gibt und keine Krankheitsvertretung aktiv ist)}], freeDays? [{from, to, label, scope}] (unterrichtsfreie Einträge im übersprungenen Zeitraum,
   nur wenn es welche gibt – Nachtrag 24),
   seit Nachtrag 33 zusätzlich (eine ältere offene Seite liest nur die Felder davor und zeigt weiter den nächsten Arbeitstag):
   todaySessions: [wie sessions, dazu endsAt (geplantes Ende in ms = Beginn + Dauer, Europe/Berlin; null ohne Uhrzeit oder Dauer)] – die Sitzungen von heute,
   die noch nicht beendet sind (endsAt > now; ohne endsAt bis zum Ende des Tages), now (Uhr des Servers, ms) und refreshAt (ms: nächstes geplantes Ende einer
   dieser Sitzungen, spätestens Mitternacht in Berlin – dann ändert sich, was das Feld zeigt; der Browser lädt dann neu)} – auch Sitzungen ohne Druckaufträge
   (files leer). 8 D1-Anweisungen, auch ohne Tag der Druckaufträge (heute kann es trotzdem Sitzungen geben). */
/* Nächster Tag mit Unterricht nach heute (today, Europe/Berlin): nominell nextWorkday, dann der früheste Tag mit Sitzung oder Termin laut Stundenplan
   (printTargetDay; unterrichtsfreie Tage der Einstellungen zählen für ihre Schule nicht – Nachtrag 24) → {candidate, date (null = nichts in Sicht),
   gs (Grundschulkurse: Map id → gsCourseOut), freeDays}. 5 D1-Anweisungen (Fach-Einstellungen, ein Batch mit Einheiten, Kursen, frühester Sitzung und
   dem Kalender der Schulen: unterrichtsfreie Tage, A-/B-Wochen). Auch für den Podcast (worker/podcast.js). */
export async function nextTeachingDay(c, today) {
  const candidate = nextWorkday(today), last = addDays(candidate, PRINT_AHEAD_DAYS);
  const cfgs = await loadSubjectConfigs(c.db);
  const [ur, gr, lr, fr] = await c.db.batch([
    // nur Einheiten, deren Zeitraum das Suchfenster berührt (gespeichert sind die Rahmendaten normalisiert: ISO-Daten)
    c.db.prepare("SELECT id, subject, klass, title, params, times_before FROM units WHERE json_valid(params) AND json_extract(params, '$.end') >= ?1 AND json_extract(params, '$.start') <= ?2 " +
      "ORDER BY created_at DESC LIMIT 2000").bind(candidate, last),
    c.db.prepare("SELECT * FROM gs_courses"),
    c.db.prepare(FIRST_DAY_SQL).bind(candidate, last),
    calendarStmt(c.db),
  ]);
  const gs = new Map((gr.results || []).map((x) => [x.id, gsCourseOut(x)])), cal = calendarOf(fr), { freeDays } = cal;
  const units = (ur.results || []).map((x) => scheduleUnit(x, gs, cfgs)).filter(Boolean).map((u) => ({ ...u, params: withCalendar(u.params, cal, u.subject) }));
  const first = ((lr.results || [])[0] || {}).d || null;
  return { candidate, date: printTargetDay(candidate, units, first ? [first] : []), gs, freeDays };
}
/* Unterrichtsfreie Einträge (Einstellungen) im übersprungenen Zeitraum vom nominellen Arbeitstag bis vor den Tag der Druckaufträge – damit das Feld
   den Grund nennen kann („Herbstferien, beide Schulen“) statt nur „laut Stundenplan kein Unterricht“; ohne solche Einträge kein Feld (wie bisher) */
export function skippedFreeDays(freeDays, candidate, date) {
  if (!candidate || !date || date <= candidate) return [];
  const until = addDays(date, -1);
  return (freeDays || []).filter((f) => f.to >= candidate && f.from <= until).slice(0, 10).map((f) => ({ from: f.from, to: f.to, label: f.label, scope: f.scope }));
}
/* Geplantes Ende einer Sitzung (ms) wie überall in Unterricks (lessonTimes: lessons.start_time = „Startzeit der Sitzung“ – aus dem Stundenplan ihrer
   Einheit bzw. von Hand – plus Dauer, Europe/Berlin); null ohne Uhrzeit oder Dauer */
export const lessonEnd = (l) => { const t = lessonTimes({ date: l.lesson_date, startTime: l.start_time, durationMin: l.duration_min }); return t ? t.end : null; };
/* Sitzungen von heute, die noch nicht beendet sind (Nachtrag 33): Ende nach now; ohne geplantes Ende bis zum Ende des Tages (gefragt wird nur nach
   Sitzungen des heutigen Datums – nach Mitternacht gehört keine mehr dazu, auch eine späte von 23:30 mit 45 Minuten nicht) → {keep, refreshAt}:
   refreshAt = das früheste dieser Enden, spätestens Mitternacht in Berlin (Beginn des nächsten Tages) */
export function todayOpen(rows, today, now) {
  const midnight = berlinTime(addDays(today, 1), "00:00");
  let refreshAt = midnight;
  const keep = [];
  for (const l of rows) {
    if (l.lesson_date !== today) continue;
    const end = lessonEnd(l);
    if (end !== null && end <= now) continue;   // vorbei: genau zum geplanten Ende
    keep.push({ l, end });
    if (end !== null && end < refreshAt) refreshAt = end;
  }
  return { keep, refreshAt };
}
/* Beginn (ms) der frühesten Sitzung von heute mit Uhrzeit, in der die Lehrkraft da ist; null ohne solche Sitzung */
export function firstStartOf(rows, today) {
  let first = null;
  for (const l of rows || []) {
    if (l.lesson_date !== today || l.sub === "aktiv" || l.sub === "selbstlern") continue;
    const t = berlinTime(l.lesson_date, l.start_time);
    if (t !== null && (first === null || t < first)) first = t;
  }
  return first;
}
/* Sitzungen (Zeilen aus sessionsSql) so, wie das Feld, das Fenster je Tag und die Zählung der Knöpfe sie zeigen (Umbau 3.H5: eine Funktion für alle, damit sie
   nie Verschiedenes sagen): fileRows = Ergebnis von filesSql, gs = Grundschulkurse (Map id → gsCourseOut) → Funktion Zeile → Sitzung */
export function sessionBuilder(fileRows, gs) {
  const byLesson = new Map(), courseCards = [];
  for (const f of fileRows || []) {
    if (f.ref_card) { courseCards.push(f); continue; }
    if (!byLesson.has(f.lesson_id)) byLesson.set(f.lesson_id, []); byLesson.get(f.lesson_id).push(fileOut(f, false));
  }
  // Nachtrag 31b: Bildkarten einer anderen Sitzung desselben Kurses, auf die der Verlaufsplan verweist – hinten an die Liste der Sitzung, mit ihren Druckangaben
  // (lessons.card_prints; ohne Eintrag 1x, einseitig, farbig) und ihrem Kurs im Druck-Namen; hier abgewählte nicht
  const refCards = (l, course) => refCardsOf(l.plan, courseCards.filter((f) => f.owner_klass === l.klass).map((f) => ({ ...f, lessonId: f.lesson_id })), l.id, cardPrintsOf(l.card_prints))
    .filter((x) => x.print).map(({ card, print }) => {
      const o = fileOut(card, false);
      return { ...o, print, printName: printFileName({ name: card.name, ...print, course: printCourse(l.subject, l.klass, course) }), refFrom: { lessonId: card.lesson_id } };
    });
  const out = (l) => {
    // Selbstlern-Phase (Nachtrag 29) wie eine aktive Vertretung: die Lehrkraft kommt nicht, packt also nichts ein – ihre Ausdrucke (z. B. analoge Stationen
    // in Jg. 5/6) bleiben auf der Liste und tragen den Hinweis „Selbstlern-Phase“ (für die Aufsicht); für heute genauso
    const isGs = l.subject === GS_SUBJECT, course = isGs ? gs.get(l.klass) || null : null, bring = l.sub === "aktiv" || l.sub === "selbstlern" ? [] : bringRead(l.bring).items;
    const pc = printCourse(l.subject, l.klass, course), files = [...(byLesson.get(l.id) || []), ...(isGs ? refCards(l, course) : [])];
    // Sitzungspakete (Nachtrag 42): gleiche Anzahl, Farbe und Druckart → eine PDF; ids in der Reihenfolge des Verlaufsplans bzw. Schulportal-Eintrags (der Browser
    // fügt die Dateien zusammen – der Worker hat keine PDF-Bibliothek); nur wenn es welche gibt (eine ältere offene Seite liest das Feld nicht)
    const packs = printPacks(files, { plan: l.plan || "", gs: isGs, course: pc }).packs.map((p) => ({ key: p.key, name: p.name, print: p.print, planned: p.planned, ids: p.files.map((f) => f.id) }));
    return { id: l.id, subject: l.subject, klass: l.klass, title: l.title || "", date: l.lesson_date, startTime: l.start_time || null, durationMin: l.duration_min ?? null,
      school: isGs ? "gs" : "gym", label: isGs ? (course ? course.short : "Grundschule") : subjectShort(l.subject) + " " + classShort(l.klass),
      subtitle: isGs ? (course ? course.label : "Grundschule") : subjectName(l.subject) + " · " + classShort(l.klass),
      printCourse: pc,
      ...(course ? { course: { id: course.id, short: course.short, label: course.label } } : {}), files, ...(packs.length ? { packs } : {}), ...(bring.length ? { bring } : {}),
      ...(l.sub === "selbstlern" ? { selbstlern: true } : {}), ...(l.sub === "aktiv" ? { substitute: true } : {}) };
  };
  return out;
}
export async function routePrintNext(c) {
  await requireTeacher(c);
  const today = berlinToday(c.now);
  const { candidate, date, gs, freeDays } = await nextTeachingDay(c, today);
  const skipped = date ? skippedFreeDays(freeDays, candidate, date) : [];
  // ein Batch für beide Tage (Nachtrag 33: heute dazu – dieselben zwei Anweisungen, nur ein zweites Datum)
  const [ls, fs] = await c.db.batch([
    c.db.prepare(DAY_SESSIONS_SQL).bind(date || today, today),
    c.db.prepare(PRINT_FILES_SQL).bind(date || today, today),
  ]);
  const out = sessionBuilder(fs.results, gs);
  const rows = ls.results || [];
  const sessions = date ? rows.filter((l) => l.lesson_date === date).map(out).sort(sessionOrder) : [];
  const { keep, refreshAt } = todayOpen(rows, today, c.now);
  const todaySessions = keep.map(({ l, end }) => ({ ...out(l), endsAt: end })).sort(sessionOrder);
  // Nachtrag 53: Beginn der ersten Stunde des Tages, in der die Lehrkraft selbst unterrichtet (ohne Selbstlern-Phase und aktive Vertretung) – auch wenn sie
  // schon vorbei ist; in den 90 Minuten davor ordnet die Startseite um (hometop.js)
  const firstStart = firstStartOf(rows, today);
  return json({ ok: true, today, candidate, date: date || null, sessions, ...(skipped.length ? { freeDays: skipped } : {}), now: c.now, refreshAt, todaySessions, firstStart });
}

/* ---------- Knöpfe je Tag (Umbau 3.H5): Zahlen und Inhalt ---------- */
export const PRINT_DAYS_MAX = 62;
const gsMap = async (c) => new Map(((await c.db.prepare("SELECT * FROM gs_courses").all()).results || []).map((x) => [x.id, gsCourseOut(x)]));
const readDay = (c, name) => {
  const d = new URL(c.request.url).searchParams.get(name);
  if (!isIsoDate(d)) throw bad("Das Datum ist ungültig.");
  return d;
};
/* Sitzungen eines Zeitraums, fertig gebaut, ab heute; von heute nur, was noch nicht beendet ist (todayOpen) → {rows: [Sitzung, heute mit endsAt], refreshAt} */
async function sessionsBetween(c, from, to) {
  const today = berlinToday(c.now), a = from > today ? from : today;
  if (to < a) return { today, sessions: [], refreshAt: todayOpen([], today, c.now).refreshAt };
  const [ls, fs] = await c.db.batch([c.db.prepare(inRange(DAY_SESSIONS_SQL)).bind(a, to), c.db.prepare(inRange(PRINT_FILES_SQL)).bind(a, to)]);
  const out = sessionBuilder(fs.results, await gsMap(c)), rows = ls.results || [];
  const { keep, refreshAt } = todayOpen(rows, today, c.now);
  const sessions = [...keep.map(({ l, end }) => ({ ...out(l), endsAt: end })), ...rows.filter((l) => l.lesson_date !== today).map(out)].sort(sessionOrder);
  return { today, sessions, refreshAt };
}
/* GET /api/teacher/print-days?from=…&to=… → {today, days: [{date, files, items}] (nur Tage, an denen das Fenster etwas zeigt; höchstens 62 Tage je Anfrage),
   now, refreshAt}. items zählt wie packList (derselbe Gegenstand in mehreren Sitzungen eines Tages einmal). */
export async function routePrintDays(c) {
  await requireTeacher(c);
  const from = readDay(c, "from"), to = readDay(c, "to");
  if (to < from || daysBetween(from, to) >= PRINT_DAYS_MAX) throw bad("Der Zeitraum ist ungültig (höchstens " + PRINT_DAYS_MAX + " Tage).");
  const { today, sessions, refreshAt } = await sessionsBetween(c, from, to);
  const byDay = new Map();
  for (const s of sessions) { if (!byDay.has(s.date)) byDay.set(s.date, []); byDay.get(s.date).push(s); }
  const days = [...byDay].map(([date, ss]) => ({ date, files: ss.reduce((n, s) => n + s.files.length, 0), items: packList(ss).length }))
    .filter((x) => x.files || x.items).sort((a, b) => (a.date < b.date ? -1 : 1));
  return json({ ok: true, today, days, now: c.now, refreshAt });
}
/* GET /api/teacher/print-day?date=… → wie print-next für genau diesen Tag: {today, candidate (= date), date, sessions, todaySessions: [], now, refreshAt} */
export async function routePrintDay(c) {
  await requireTeacher(c);
  const date = readDay(c, "date");
  const { today, sessions, refreshAt } = await sessionsBetween(c, date, date);
  return json({ ok: true, today, candidate: date, date, sessions: sessions.map((s) => ({ ...s, files: s.files.map(slim) })), todaySessions: [], now: c.now, refreshAt });
}
/* Datensparsamkeit im Fenster je Tag (Umbau 3.H5): ohne Feibeitsblatt-Code und -Signatur und ohne die Texte der Bildkarten – das Fenster braucht nur zu wissen,
   dass eine Datei Bildkarten sind */
const slim = ({ fbCode, fbSig, cards, ...f }) => ({ ...f, ...(cards ? { cards: true } : {}) });
