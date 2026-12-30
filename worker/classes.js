// classes.js – Klassen und Kurse beider Schulen mit ihrem Stundenplan (Umbau 3.H2, docs/umbau/DATENMODELL.md 3, 4.1, 10 bis 12).
// courses: ein Eintrag je Lerngruppe, Fach und Schuljahr (Grundschule: Kennung des Kurses aus gs_courses, Gymnasium: gy + 8 Hex). course_times: sein Stundenplan, je Zeile „gültig
// ab“; die erste gilt ab dem 1. August. Einheiten und Sitzungen zeigen mit course_id auf ihren Eintrag und behalten daneben klass (in der Q-Phase das Halbjahr).
// Hier liegt alles, was Einträge schreibt: das Zuordnen der alten Daten (assignCourses), die Anweisungen zum Anlegen und Ändern samt Spiegel und die Routen.
// Der Spiegel (course_settings und die Klassen gemischter Kurse in den Fach-Einstellungen) ist nur für das Zurückrollen auf den vorigen Stand da: Jede Änderung schreibt ihn für den
// Eintrag von heute mit; gelesen wird er nur in dieser Datei (ein Test durchsucht worker/ danach). Meldungen im Protokoll nennen nie eine Klasse, eine Zeit oder eine Kennung.
import { HttpError, bad, json, readJson, randomId } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { getSetting } from "./db.js";
import { assignYears, yearInfo } from "./schoolyear.js";
import { gsCourseOut, gsCourseStmt, createGsCourse, gsCoursePatch, deleteGsCourse } from "./gs.js";
import { calendarStmt, calendarOf } from "./freedays.js";
import { SUBJECTS, GS_SUBJECT, Q_COURSES, COURSE_GRADES, courseKey, isCourseSubject, isCourseClass, isValidSubject, isValidClass, isGsCourseId, classAllowed, subjectConfig, subjectName, classShort,
  courseMembers, courseMembersClean, gradeKey, groupKeyOf, courseGroupClasses, courseGroupLabel, klassPeriod, schoolYearOf, schoolYearInfo, todayEntry as entryToday, berlinToday, addDays, mondayOf, isIsoDate } from "../public/shared.js";
import { normalizeWeekdays, normalizeCourseSettings, sameTimes, timesAt, timesUntil, timesToParams, usesWeeks, schoolOf, WEEKS_MISSING, CLASS_SIZE_MAX, TIMES_MAX } from "../public/planning.js";

const parseJ = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
export const COURSE_GONE = "Diese Klasse bzw. diesen Kurs gibt es nicht (mehr).";
export const isCourseId = (id) => typeof id === "string" && /^(gs|gy)[a-f0-9]{8}$/.test(id);
const newId = () => "gy" + randomId(4);
export const yearLabel = (now) => schoolYearOf(berlinToday(now)).label;
const nextYear = (year) => schoolYearOf(addDays(schoolYearInfo(year).to, 1)).label;
/* Schuljahr zu seinem Startjahr; ein vertipptes Jahr (0026, 2206) sagt nichts über die Klasse: null (dieselben Grenzen wie yearOfKey in schoolyear.js) */
const yearFrom = (y) => (Number.isInteger(y) && y >= 2000 && y <= 2199 ? yearInfo(y).label : null);
const yearOfDay = (iso) => (isIsoDate(iso) ? yearFrom(Number(schoolYearOf(iso).from.split("-")[0])) : null);
const sizeOk = (n) => (Number.isInteger(n) && n >= 1 && n <= CLASS_SIZE_MAX ? n : null);
const isMixed = (subject, group) => isCourseSubject(subject) && isCourseClass(group);

/* ---------- Lesen ---------- */
// Lerngruppe einer Spalte klass, wie groupKeyOf (public/shared.js) – ein Test vergleicht beide
export function groupSql(col) { return "CASE " + col + Q_COURSES.map((k) => " WHEN '" + k + "' THEN '" + groupKeyOf(k) + "'").join("") + " ELSE " + col + " END"; }
/* Unterabfrage: Kennung des „Eintrags von heute“ (DATENMODELL 3.3) – der des laufenden Schuljahres, sonst der nächste kommende, sonst der jüngste vergangene.
   subject, group und y (laufendes Schuljahr) sind Ausdrücke in SQL */
export const todayIdSql = (subject, group, y) => "(SELECT tc.id FROM courses tc WHERE tc.subject=" + subject + " AND tc.group_key=" + group + " ORDER BY CASE WHEN tc.school_year=" + y +
  " THEN 0 WHEN tc.school_year>" + y + " THEN 1 ELSE 2 END, CASE WHEN tc.school_year>" + y + " THEN tc.school_year END, tc.school_year DESC LIMIT 1)";
/* … dasselbe für eine Liste von Einträgen einer Lerngruppe */
export const todayEntry = (list, y) => entryToday(list, y, (e) => e.year);
// Spalten eines Eintrags (Tabelle courses als c), sein Stundenplan als eine JSON-Spalte – so lesen auch Listen beides in einer Anweisung
const TIMES = "(SELECT json_group_array(json_array(t.valid_from, t.weekdays)) FROM course_times t WHERE t.course_id=c.id)";
export const ENTRIES = "SELECT c.id, c.subject, c.group_key, c.school_year, c.members, c.members_mirror, c.class_size, c.updated_at, " + TIMES + " AS times FROM courses c";
/* Zeile aus ENTRIES → {id, subject, group, year, members: [Klassen]|null, mirror, size, updatedAt, times: [{from, weekdays}]} (nach from), ohne Eintrag null */
function toEntry(r) {
  if (!r || !r.id) return null;
  const m = parseJ(r.members, null), times = parseJ(r.times, []).map(([from, w]) => ({ from, weekdays: normalizeWeekdays(parseJ(w, [])) })).sort((a, b) => (a.from < b.from ? -1 : 1));
  return { id: r.id, subject: r.subject, group: r.group_key, year: r.school_year, members: Array.isArray(m) && m.length ? m : null, mirror: parseJ(r.members_mirror, null), size: sizeOk(r.class_size), updatedAt: r.updated_at, times };
}
export const entriesOf = (res) => ((res && res.results) || []).map(toEntry).filter(Boolean);
export const entryOf = (res) => entriesOf(res)[0] || null;
/* Eintrag einer Einheit bzw. Sitzung {subject, klass, courseId}: ihr eigener, ohne ihn (oder zeigt er ins Leere) der von heute */
export const entryStmt = (db, { subject, klass, courseId = null }, now) => db.prepare(ENTRIES + " WHERE c.id=COALESCE((SELECT id FROM courses WHERE id=?1 AND subject=?2), " + todayIdSql("?2", "?3", "?4") + ")")
  .bind(courseId || null, subject, groupKeyOf(klass), yearLabel(now));
export const entryById = async (db, id) => (isCourseId(id) ? entryOf(await db.prepare(ENTRIES + " WHERE c.id=?1").bind(id).all()) : null);
export async function getCourse(db, id) {
  const e = await entryById(db, id);
  if (!e) throw new HttpError(404, "not_found", COURSE_GONE);
  return e;
}
const entryByKey = async (db, k) => entryOf(await db.prepare(ENTRIES + " WHERE c.subject=?1 AND c.group_key=?2 AND c.school_year=?3").bind(k.subject, k.group, k.year).all());
/* Kurse der Grundschule mit ihrem Eintrag in einer Anweisung (Liste, einzelner Kurs, Konnektor): je Zeile gs_courses.*; gsSettings(Zeile, now) → Kurseinstellungen */
export const gsCoursesWith = (db, id = null) => db.prepare("SELECT g.*, c.id AS c_id, c.school_year AS c_year, c.class_size AS c_size, c.updated_at AS c_updated, " + TIMES + " AS c_times FROM gs_courses g LEFT JOIN courses c ON c.id=g.id " +
  "WHERE (?1 IS NULL OR g.id=?1) ORDER BY g.school_year DESC, g.grade, g.created_at LIMIT 500").bind(id);
export const gsSettings = (r, now) => settingsOut(toEntry({ id: r.c_id, subject: GS_SUBJECT, group_key: r.id, school_year: r.c_year, class_size: r.c_size, updated_at: r.c_updated, times: r.c_times }), r.id, now, { empty: true });

/* Zeitraum, in dem ein Eintrag bzw. in der Q-Phase ein Halbjahr davon gilt; der Tag darin, der für Anzeige und Änderung statt heute zählt (DATENMODELL 4.1) */
const periodOf = (e, klass) => (klass && groupKeyOf(klass) === e.group && klassPeriod(klass, e.year)) || schoolYearInfo(e.year) || { from: "0000-01-01", to: "9999-12-31" };
/* Zeitraum einer Einheit im Eintrag ihrer Klasse → {period: {from, to}, half: ein Halbjahr der Q-Phase} (unitPeriod in public/planning.js) */
export const spanOf = (e, klass) => ({ period: periodOf(e, klass), half: e.group !== klass });
const clampDay = (day, p) => (day < p.from ? p.from : day > p.to ? p.to : day);
const NO_PLAN = { from: null, weekdays: [] };
const planAt = (e, day, klass = null) => timesAt(e.times, clampDay(day, periodOf(e, klass))) || NO_PLAN;
// letzter Tag, dessen Stundenplan für eine Einheit zählt: ihr Ende, ohne Ende in der Q-Phase das des Halbjahres, sonst keiner (null: alle Stände)
const lastDay = (e, klass, end) => end || (e.group !== klass ? periodOf(e, klass).to : null);
const planAtEnd = (e, klass, end) => timesAt(e.times, lastDay(e, klass, end)) || NO_PLAN;
const hasPlan = (e) => e.times.some((x) => x.weekdays.length), isEmpty = (e) => e.size == null && !hasPlan(e);
/* Was ein gemischter Kurs beim Zusammenlegen von seinen Klassen übernimmt (3.5) → {times?, size?} oder null: ohne Stundenplan den der ersten Klasse, die einen hat, und mit ihm ihre
   Schülerzahl, wenn er keine hat. Hat keine Klasse einen Stundenplan, bekommt er nur die erste Schülerzahl. Hat er selbst einen Stundenplan, bleibt er, wie er ist */
function fromClasses(e, list) {
  const giver = hasPlan(e) ? null : list.find(hasPlan) || (e.size == null ? list.find((x) => x.size != null) : null);
  return giver ? { ...(hasPlan(giver) ? { times: giver.times } : {}), ...(e.size == null ? { size: giver.size } : {}) } : null;
}

/* Kurseinstellungen wie bisher: {weekdays, classSize, updatedAt}. Ohne Stundenplan und Schülerzahl null (empty: true = dann eine leere Liste) */
export function settingsOut(e, klass, now, { empty = false } = {}) {
  if (!e || (!empty && isEmpty(e))) return null;
  return { weekdays: planAt(e, berlinToday(now), klass).weekdays, classSize: e.size, updatedAt: e.updatedAt };
}
export async function getCourseSettings(db, subject, klass, now = Date.now()) {
  return settingsOut(entryOf(await entryStmt(db, { subject, klass }, now).all()), klass, now);
}
/* Kurs-Angaben für Einheit und Sitzung → {weekdays, classSize, gs} oder null (nichts eingetragen und kein Grundschulkurs); gs = Grundschulkurs (gsCourseOut) oder null.
   courseId = Eintrag der Einheit bzw. Sitzung, ohne ihn gilt der von heute. weekdays: der heute gültige Stundenplan; mit unit = {end} der am Ende der Einheit gültige (ohne Ende in der
   Q-Phase der am Ende ihres Halbjahres, sonst der jüngste) und dazu validFrom, sein erster Tag (null = von Anfang an). 1 Anweisung, Grundschule 2 in einem Batch */
export const courseInfo = async (db, subject, klass, opt) => (await courseEntry(db, subject, klass, opt)).info;
/* … zusammen mit dem gelesenen Eintrag (oder null) → {info, entry}: wer auch die Klassen des Kurses braucht (lessonMembers), liest ihn nicht noch einmal */
export async function courseEntry(db, subject, klass, { courseId = null, unit = null, now = Date.now() } = {}) {
  const gs = subject === GS_SUBJECT && isGsCourseId(klass);
  const res = await db.batch([entryStmt(db, { subject, klass, courseId }, now), ...(gs ? [gsCourseStmt(db, klass)] : [])]);
  const e = entryOf(res[0]), course = gs ? gsCourseOut((res[1].results || [])[0]) : null;
  if (!course && (!e || isEmpty(e))) return { info: null, entry: e };
  const plan = !e ? NO_PLAN : unit ? planAtEnd(e, klass, unit.end) : planAt(e, berlinToday(now), klass);
  return { info: { weekdays: plan.weekdays, classSize: e ? e.size : null, gs: course, ...(unit ? { validFrom: e && plan !== e.times[0] ? plan.from : null } : {}) }, entry: e };
}
/* Schülerzahl der Klasse einer Sitzung (Standard für die Zahl der Ausdrucke) – eine Abfrage */
export async function courseClassSize(db, lessonId, now = Date.now()) {
  const r = await db.prepare("SELECT c.class_size AS n FROM lessons l JOIN courses c ON c.id=COALESCE((SELECT id FROM courses WHERE id=l.course_id AND subject=l.subject), " +
    todayIdSql("l.subject", "(" + groupSql("l.klass") + ")", "?2") + ") WHERE l.id=?1").bind(lessonId, yearLabel(now)).first();
  return sizeOk(r && r.n);
}
/* Klassen des gemischten Kurses, zu dem eine Sitzung gehört (Beitritt mit dem Sitzungscode, DATENMODELL 3.5): aus ihrem Eintrag; fehlt er oder nennt er keine, aus den Fach-Einstellungen.
   entry = Eintrag, der schon gelesen ist (courseEntry) */
export async function lessonMembers(db, l, entry = null) {
  if (!isCourseClass(l.klass)) return [];
  if (entry && entry.members && entry.id === l.course_id) return entry.members;
  const r = await db.prepare("SELECT (SELECT members FROM courses WHERE id=?1 AND subject=?2) AS members, (SELECT value FROM settings WHERE key='subjects') AS subjects").bind(l.course_id || null, l.subject).first();
  const own = parseJ(r && r.members, null);
  return Array.isArray(own) && own.length ? own : courseMembers(subjectConfig(parseJ(r && r.subjects, {}), l.subject), l.klass);
}

/* ---------- Nachbarsitzungen (DATENMODELL 12) ----------
 * Die eine Bedingung für alle Abfragen nach der vorigen oder nächsten Sitzung derselben Lerngruppe: gleicher Eintrag; hat nur die andere keinen, zählen Fach und Lerngruppe; hat die
 * eigene keinen, wie bisher gleiches Fach und gleiche Klasse. p = Alias der anderen Sitzung, s, k und c = Fach, Klasse und course_id der eigenen (Platzhalter oder Spalten). Drei
 * einzelne Zweige, damit SQLite für jeden einen Index nimmt (lessons_course bzw. lessons_date). Beides sind Funktionen (keine Konstanten): andere Dateien bauen damit schon beim Laden SQL */
export function neighbourSql(p, s, k, c) {
  return "(" + p + ".course_id=" + c + " OR (" + p + ".course_id IS NULL AND " + c + " IS NOT NULL AND " + p + ".subject=" + s + " AND " + groupSql(p + ".klass") + "=" + groupSql(k) + ")" +
    " OR (" + c + " IS NULL AND " + p + ".subject=" + s + " AND " + p + ".klass=" + k + "))";
}
/* course_id der eigenen Sitzung dafür. Hat die Abfrage die Spalte gar nicht mitgelesen, fällt das hier auf, statt still falsche Nachbarn zu liefern */
export function courseIdOf(l) {
  if (l.course_id === undefined) throw new Error("course_id der Sitzung fehlt in der Abfrage");
  return l.course_id;
}

/* ---------- Stundenplan ändern (rein) ---------- */
const merged = (list) => list.filter((x, i) => !i || !sameTimes(list[i - 1].weekdays, x.weekdays));   // gleiche Nachbarn zusammenfassen
/* Termine für [from, to] setzen; davor und danach bleibt der Stundenplan, wie er war. Die erste Zeile gilt immer ab dem 1. August */
function timesBetween(times, from, to, weekdays, sy) {
  const next = addDays(to, 1), after = next <= sy.to ? timesAt(times, next) : null;
  const list = [...times.filter((x) => x.from < from), { from, weekdays }, ...(after ? [{ from: next, weekdays: after.weekdays }] : []), ...times.filter((x) => x.from > next)];
  return merged(list[0].from > sy.from ? [{ from: sy.from, weekdays: [] }, ...list] : list);
}
/* „Kurseinstellungen“: die heute gültige Zeile ändern (DATENMODELL 4.1). In der Q-Phase nennt klass das Halbjahr der alten Seiten: Das zweite bekommt eine eigene Zeile ab dem
   1. Februar, wenn die gültige früher beginnt; eine Änderung am ersten, das schon vorbei ist, lässt das zweite unberührt */
export function timesNow(e, klass, today, weekdays) {
  const sy = periodOf(e, null), p = periodOf(e, klass), i = e.times.findLastIndex((x) => x.from <= clampDay(today, p)), row = e.times[i];
  if (!row) return timesBetween(e.times, sy.from, sy.to, weekdays, sy);
  const until = i + 1 < e.times.length ? addDays(e.times[i + 1].from, -1) : sy.to;
  return timesBetween(e.times, row.from < p.from ? p.from : row.from, today > p.to && until > p.to ? p.to : until, weekdays, sy);
}
/* Kurseinstellung des vorigen Standes ab dem Tag ihrer Änderung übernehmen (DATENMODELL 11): in der Q-Phase nur für ihr Halbjahr. Gleiche Termine ändern nichts (so bleibt eine
   geplante Änderung stehen, wenn er nur die Schülerzahl geändert hat) */
export function timesTaken(e, klass, day, weekdays) {
  const sy = periodOf(e, null), p = periodOf(e, klass), cur = timesAt(e.times, clampDay(day, p));
  if (cur && sameTimes(cur.weekdays, weekdays)) return e.times;
  const from = day > p.to ? (cur && cur.from > p.from ? cur.from : p.from) : clampDay(day, p);
  return timesBetween(e.times, from, p.to, weekdays, sy);
}
/* Ein Grundschulkurs wechselt das Schuljahr: Er behält den Stundenplan, der zuletzt (nach vorn verlegt: der heute) galt; Änderungen außerhalb des neuen Schuljahres fallen weg */
export function timesMoved(e, year, today) {
  const a = periodOf(e, null), b = schoolYearInfo(year), cur = timesAt(e.times, b.from >= a.from ? b.from : clampDay(today, a));
  return merged([{ from: b.from, weekdays: cur ? cur.weekdays : [] }, ...e.times.filter((x) => x.from > b.from && x.from <= b.to)]);
}
/* Stundenplan einer neuen Einheit: alle Stände ihrer Klasse außer denen, die erst nach ihrem Ende beginnen (DATENMODELL 4.3) → {weekdays, before} */
export const timesForUnit = (e, klass, end) => timesToParams(timesUntil(e.times, lastDay(e, klass, end)).map((x, i) => (i ? x : { ...x, from: null })));

/* ---------- Schreiben ----------
 * Ein Eintrag, seine Zeilen und der Spiegel entstehen und ändern sich nur über diese Anweisungen, immer in EINEM Batch. k = {subject, group, year}: Damit zwei gleichzeitige Wege
 * denselben Eintrag treffen, legt INSERT OR IGNORE ihn an, und die Kennung liest danach eine Unterabfrage (courseIdSql). */
const X = (k) => "json_extract(x.value,'$." + k + "')";
export const KEY = "c.subject=" + X("s") + " AND c.group_key=" + X("g") + " AND c.school_year=" + X("y");
export const courseIdSql = (subject, group, year) => "(SELECT id FROM courses WHERE subject=" + subject + " AND group_key=" + group + " AND school_year=" + year + ")";
const memJson = (m) => (Array.isArray(m) && m.length ? JSON.stringify(m) : null);
const firstRow = (year, weekdays = []) => [{ from: schoolYearInfo(year).from, weekdays }];
/* Einträge anlegen, die es noch nicht gibt (die erste Anweisung liefert die Kennungen der wirklich neuen); vorhandene bleiben unverändert */
export function ensureStmts(db, list, now) {
  if (!list.length) return [];
  const e = list.map((k) => ({ id: k.id || newId(), s: k.subject, g: k.group, y: k.year, m: memJson(k.members), n: k.size ?? null, u: k.updatedAt ?? now, times: k.times && k.times.length ? k.times : firstRow(k.year) }));
  const rows = e.flatMap(({ s, g, y, times }) => times.map((t) => ({ s, g, y, f: t.from, w: JSON.stringify(t.weekdays) })));
  return [
    db.prepare("INSERT OR IGNORE INTO courses(id, subject, group_key, school_year, members, class_size, created_at, updated_at) SELECT " + ["id", "s", "g", "y", "m", "n"].map(X).join(", ") + ", ?2, " + X("u") + " FROM json_each(?1) x RETURNING id")
      .bind(JSON.stringify(e.map(({ times, ...r }) => r)), now),
    db.prepare("INSERT OR IGNORE INTO course_times(course_id, valid_from, weekdays, created_at, updated_at) SELECT c.id, " + X("f") + ", " + X("w") + ", ?2, ?2 FROM json_each(?1) x JOIN courses c ON " + KEY +
      " WHERE NOT EXISTS(SELECT 1 FROM course_times t WHERE t.course_id=c.id)").bind(JSON.stringify(rows), now),
  ];
}
/* vorhandene Einträge ändern (Schuljahr, Klassen, Schülerzahl, Stundenplan) – ohne Spiegel */
function updateStmts(db, list, now) {
  if (!list.length) return [];
  const ids = JSON.stringify(list.map((e) => e.id)), rows = JSON.stringify(list.flatMap((e) => e.times.map((t) => ({ id: e.id, f: t.from, w: JSON.stringify(t.weekdays) }))));
  return [
    db.prepare("UPDATE courses SET school_year=" + X("y") + ", members=" + X("m") + ", class_size=" + X("n") + ", updated_at=" + X("u") + " FROM json_each(?1) x WHERE courses.id=" + X("id"))
      .bind(JSON.stringify(list.map((e) => ({ id: e.id, y: e.year, m: memJson(e.members), n: e.size ?? null, u: e.updatedAt ?? now })))),
    db.prepare("DELETE FROM course_times WHERE course_id IN (SELECT value FROM json_each(?1)) AND NOT EXISTS(SELECT 1 FROM json_each(?2) x WHERE " + X("id") + "=course_times.course_id AND " + X("f") + "=course_times.valid_from)").bind(ids, rows),
    db.prepare("INSERT INTO course_times(course_id, valid_from, weekdays, created_at, updated_at) SELECT " + X("id") + ", " + X("f") + ", " + X("w") + ", ?2, ?2 FROM json_each(?1) x WHERE EXISTS(SELECT 1 FROM courses WHERE id=" + X("id") + ") " +
      "ON CONFLICT(course_id, valid_from) DO UPDATE SET weekdays=excluded.weekdays, updated_at=excluded.updated_at WHERE course_times.weekdays IS NOT excluded.weekdays").bind(rows, now),
  ];
}
/* Einträge samt Stundenplan entfernen (geprüft hat der Aufrufer; cond = zusätzliche Bedingung auf courses) */
const dropStmts = (db, ids, cond = "") => (ids.length ? [
  db.prepare("DELETE FROM courses WHERE id IN (SELECT value FROM json_each(?1))" + cond + " RETURNING id").bind(JSON.stringify(ids)),
  db.prepare("DELETE FROM course_times WHERE course_id IN (SELECT value FROM json_each(?1)) AND NOT EXISTS(SELECT 1 FROM courses WHERE id=course_times.course_id)").bind(JSON.stringify(ids)),
] : []);
/* einen geprüft leeren Eintrag mit Stundenplan und Spiegel löschen */
export const dropEntryStmts = (db, e, now) => [...dropStmts(db, [e.id]), ...mirrorStmts(db, [e], now)];
// Grenzen eines Schuljahres bzw. Halbjahres als Abstand zum ersten Kalenderjahr und „-MM-TT“ (für den Spiegel, dort kennt erst SQL das Schuljahr des Eintrags)
const boundsOf = (klass) => { const p = klassPeriod(klass, "2000/01"); return { fo: Number(p.from.slice(0, 4)) - 2000, f: p.from.slice(4), to: Number(p.to.slice(0, 4)) - 2000, t: p.to.slice(4) }; };
/* Spiegel der Lerngruppen groups = [{subject, group}] aus ihrem Eintrag von heute, nach allen Änderungen desselben Batches (DATENMODELL 11): Stundenplan und Schülerzahl (in der
   Q-Phase je Halbjahr) und bei gemischten Kursen ihre Klassen in den Fach-Einstellungen. updated_at = mirror_at heißt „vom neuen Stand“; Unverändertes bleibt unberührt (updated_at
   auch dann, wenn nur der Vermerk fehlte), außer seit dem letzten Spiegeln kam ein jüngerer Eintrag dazu. Gibt es zur Lerngruppe keinen Eintrag mehr, verschwindet ihr Spiegel */
export function mirrorStmts(db, groups, now) {
  const seen = new Set(), list = groups.filter((x) => { const k = x.subject + "|" + x.group; return seen.has(k) ? false : !!seen.add(k); });
  if (!list.length) return [];
  const y = yearLabel(now), rows = JSON.stringify(list.flatMap(({ subject, group }) => courseGroupClasses(group).map((klass) => ({ s: subject, g: group, k: klass, ...boundsOf(klass) }))));
  const day = (o, s) => "((CAST(substr(c.school_year,1,4) AS INTEGER)+" + X(o) + ")||" + X(s) + ")", same = "(course_settings.weekdays IS excluded.weekdays AND course_settings.class_size IS excluded.class_size)";
  // … auch dann neu, wenn seit dem letzten Spiegeln ein Eintrag der Lerngruppe entstanden ist oder sich geändert hat: planAssign sucht zu diesem Zeitpunkt den gespiegelten (mirroredAt)
  const newer = "EXISTS(SELECT 1 FROM courses n WHERE n.subject=course_settings.subject AND n.group_key=" + groupSql("course_settings.klass") + " AND MAX(n.created_at, n.updated_at)>course_settings.updated_at)";
  const at = "CASE WHEN " + same + " AND NOT " + newer + " THEN course_settings.updated_at ELSE excluded.updated_at END";
  const out = [
    db.prepare("INSERT INTO course_settings(subject, klass, weekdays, class_size, updated_at, mirror_at) SELECT s, k, w, n, ?4, ?4 FROM (SELECT " + X("s") + " AS s, " + X("k") + " AS k, c.class_size AS n, " +
      "COALESCE((SELECT ct.weekdays FROM course_times ct WHERE ct.course_id=c.id AND ct.valid_from<=MIN(MAX(?3, " + day("fo", "f") + "), " + day("to", "t") + ") ORDER BY ct.valid_from DESC LIMIT 1), '[]') AS w " +
      "FROM json_each(?1) x JOIN courses c ON c.id=" + todayIdSql(X("s"), X("g"), "?2") + ") WHERE w<>'[]' OR n IS NOT NULL OR EXISTS(SELECT 1 FROM course_settings o WHERE o.subject=s AND o.klass=k) " +
      "ON CONFLICT(subject, klass) DO UPDATE SET weekdays=excluded.weekdays, class_size=excluded.class_size, updated_at=" + at + ", mirror_at=" + at + " WHERE NOT (" + same + " AND course_settings.mirror_at IS course_settings.updated_at AND NOT " + newer + ")")
      .bind(rows, y, berlinToday(now), now),
    db.prepare("DELETE FROM course_settings WHERE EXISTS(SELECT 1 FROM json_each(?1) x WHERE " + X("s") + "=course_settings.subject AND " + X("k") + "=course_settings.klass AND NOT EXISTS(SELECT 1 FROM courses c WHERE c.subject=" + X("s") + " AND c.group_key=" + X("g") + "))").bind(rows),
  ];
  for (const { subject, group } of list.filter((x) => isMixed(x.subject, x.group))) {
    const id = todayIdSql("?1", "?2", "?3"), members = "(SELECT json(c.members) FROM courses c WHERE c.id=" + id + " AND json_valid(c.members))", path = "'$.\"" + subject + "\".courses.\"" + gradeKey(group) + "\"'";
    const value = "CASE WHEN json_valid(value) THEN value ELSE '{}' END", none = "NOT EXISTS(SELECT 1 FROM courses WHERE subject=?1 AND group_key=?2)";
    const mark = "CASE WHEN id=" + id + " THEN COALESCE(members, (SELECT json_extract(value, " + path + ") FROM settings WHERE key='subjects' AND json_valid(value))) END";
    out.push(
      db.prepare("INSERT OR IGNORE INTO settings(key, value) SELECT 'subjects', '{}' WHERE " + members + " IS NOT NULL").bind(subject, group, y),
      db.prepare("UPDATE settings SET value=json_set(" + value + ", " + path + ", json(" + members + ")) WHERE key='subjects' AND " + members + " IS NOT NULL AND json_extract(" + value + ", " + path + ") IS NOT " + members).bind(subject, group, y),
      db.prepare("UPDATE settings SET value=json_remove(value, " + path + ") WHERE key='subjects' AND json_valid(value) AND json_type(value, " + path + ") IS NOT NULL AND " + none).bind(subject, group),
      // gespiegelt ist immer nur ein Eintrag der Lerngruppe: Stellt der vorige Stand die Liste eines anderen Schuljahres wieder her, ist das eine Änderung. Hat der Eintrag keine eigenen
      // Klassen, ist die Liste, die gerade gilt, damit gesehen – sonst hielte planAssign die eines gelöschten Kurses für eine Änderung und legte ihn wieder an
      db.prepare("UPDATE courses SET members_mirror=" + mark + " WHERE subject=?1 AND group_key=?2 AND members_mirror IS NOT " + mark).bind(subject, group, y));
  }
  return out;
}
/* Die eine Schreibfunktion (DATENMODELL 4.1): Eintrag, Zeilen im Stundenplan und Spiegel zusammen → Anweisungen für einen Batch. saveStmts ändert vorhandene, createStmts legt neue an */
export const saveStmts = (db, entries, now) => [...updateStmts(db, entries.map((e) => ({ ...e, updatedAt: now })), now), ...mirrorStmts(db, entries, now)];
export const createStmts = (db, entries, now) => [...ensureStmts(db, entries, now), ...mirrorStmts(db, entries, now)];
/* Ein Weg für den Stundenplan (Umbau 3.H4, A7): Hatte eine Klasse je Termine, ändert sie nur noch „Stundenplan ändern“ in den Einstellungen – ab einem Datum, damit die geplanten Sitzungen
   mitziehen. Unverändert mitgeschickte Termine sind erlaubt (die Schülerzahl steht im selben Formular). → Zeilen des Stundenplans nach dem Speichern */
function timesFor(e, klass, today, weekdays) {
  if (!hasPlan(e)) return timesNow(e, klass, today, weekdays);
  if (sameTimes(planAt(e, today, klass).weekdays, weekdays)) return e.times;
  throw new HttpError(409, "timetable", "Den Stundenplan dieser Klasse ändern Sie in den Einstellungen mit „Stundenplan ändern“. Dort gilt er ab einem Datum, und die geplanten Sitzungen ziehen mit um.");
}
/* neuer, noch nicht gespeicherter Eintrag */
export const blankEntry = (subject, group, year, id = null) => ({ id: id || newId(), subject, group, year, members: null, mirror: null, size: null, times: firstRow(year) });
/* Ein Grundschulkurs in einem anderen Schuljahr */
export const movedTo = (e, year, now) => (year === e.year ? e : { ...e, year, times: timesMoved(e, year, berlinToday(now)) });
/* Stundenplan und Schülerzahl speichern (bisherige Route, Fach und Klasse genannt): im Eintrag von heute, am Gymnasium nie in einem vergangenen; fehlt er, entsteht der des laufenden
   Schuljahres bzw. der des Grundschulkurses (year). s = normalizeCourseSettings(…), answer = Angabe zur A-Woche (weekStmts) */
export async function saveSettings(db, { subject, klass, year = null }, s, answer, now) {
  const weeks = await weekStmts(db, subject, [s.weekdays], answer, now), gs = subject === GS_SUBJECT, Y = yearLabel(now);
  for (let i = 0; i < 3; i++) {
    const cur = entryOf(await entryStmt(db, { subject, klass }, now).all()), found = cur && (gs || cur.year >= Y);
    const e = found ? cur : blankEntry(subject, groupKeyOf(klass), gs && schoolYearInfo(year) ? year : Y, gs ? klass : null);
    const next = { ...e, times: timesFor(e, klass, berlinToday(now), s.weekdays), size: s.classSize };
    const [first] = await db.batch([...(found ? saveStmts : createStmts)(db, [next], now), ...weeks]);
    if (found || (first.results || []).length) return;   // sonst hat ihn gerade ein anderer Weg angelegt: noch einmal, jetzt als Änderung
  }
  throw new Error("Eintrag nicht gespeichert");
}

/* ---------- A- und B-Wochen je Schule (DATENMODELL 4.2) ----------
 * Solange für die Schule nicht eingetragen ist, welche Woche eine A-Woche ist, nimmt der Server keine Termine mit week an. Das Formular schickt die Antwort im selben Aufruf mit:
 * answer = {monday, week „A“|„B“} → Anweisung, die die erste Zeile anlegt (nur, wenn es noch keine gibt) */
export async function weekStmts(db, subject, lists, answer, now) {
  const school = schoolOf(subject), a = weekAnswer(answer);
  if (!a && lists.some(usesWeeks) && !(await db.prepare("SELECT 1 AS x FROM school_weeks WHERE school=?1 LIMIT 1").bind(school).first()))
    throw new HttpError(400, "weeks_missing", WEEKS_MISSING + " Bitte geben Sie beim Stundenplan einer Klasse an, ob diese Woche eine A- oder eine B-Woche ist – vorher lassen sich Termine nur für A- oder B-Wochen nicht speichern.");
  return a ? [db.prepare("INSERT INTO school_weeks(school, monday, week, created_at, updated_at) SELECT ?1, ?2, ?3, ?4, ?4 WHERE NOT EXISTS(SELECT 1 FROM school_weeks WHERE school=?1)").bind(school, a.monday, a.week, now)] : [];
}
const weekAnswer = (x) => (x && typeof x === "object" && isIsoDate(x.monday) && (x.week === "A" || x.week === "B") ? { monday: mondayOf(x.monday), week: x.week } : null);
/* Kalender der Schulen (loadCalendar), wie er nach diesem Speichern aussieht: Wer im selben Aufruf schon mit den Terminen rechnet, kennt die Antwort, bevor sie gespeichert ist */
export function withWeekAnswer(cal, subject, answer) {
  const school = schoolOf(subject), a = weekAnswer(answer);
  return !a || cal.weeks[school].length ? cal : { ...cal, weeks: { ...cal.weeks, [school]: [a] } };
}

/* ---------- Alte Daten zuordnen (DATENMODELL 10 und 11) ----------
 * assignCourses gibt Einheiten, Sitzungen und Kurseinstellungen ohne Eintrag einen, übernimmt, was der vorige Stand nach einem Zurückrollen geändert hat, und gleicht den Spiegel ab. Es
 * läuft nach ensureSchema (je Prozess einmal, coursesReady), nach dem Wiederherstellen aus dem Papierkorb und beim nächtlichen Aufräumen; mehrfach ausgeführt ändert es nichts. Ein
 * Batch liest, planAssign rechnet (ohne Datenbank), ein Batch schreibt. An Einheiten und Sitzungen ändert es nur course_id, nie updated_at, version oder source – sonst hielten
 * „Schuljahr löschen“ und „Zurücksetzen“ die Inhalte für geändert. Es wirft nie: Scheitert es, startet Unterricks trotzdem. */
const START = "CASE WHEN json_valid(u.params) THEN json_extract(u.params, '$.start') END AS start", UNIT_TIMES = "CASE WHEN json_valid(u.params) THEN json_extract(u.params, '$.weekdays') END AS weekdays";
const NEEDS = (a) => "(CASE WHEN " + a + ".subject='" + GS_SUBJECT + "' THEN " + a + ".course_id IS NOT " + a + ".klass OR NOT EXISTS(SELECT 1 FROM courses c WHERE c.id=" + a + ".klass) " +
  "ELSE NOT EXISTS(SELECT 1 FROM courses c WHERE c.id=" + a + ".course_id AND c.subject=" + a + ".subject AND c.group_key=" + groupSql(a + ".klass") + ") END)";
async function readAssign(db) {
  const r = await db.batch([
    db.prepare(ENTRIES),
    db.prepare("SELECT id, school_year FROM gs_courses"),
    db.prepare("SELECT klass FROM units WHERE subject='" + GS_SUBJECT + "' UNION SELECT klass FROM lessons WHERE subject='" + GS_SUBJECT + "'"),
    db.prepare("SELECT u.id, u.subject, u.klass, u.course_id, u.created_at, " + NEEDS("u") + " AS needs, " + START + ", " + UNIT_TIMES + " FROM units u WHERE " + NEEDS("u") + " OR NOT EXISTS(SELECT 1 FROM course_times t WHERE t.course_id=u.course_id)"),
    db.prepare("SELECT l.id, l.unit_id, l.lesson_date FROM lessons l JOIN units u ON u.id=l.unit_id WHERE l.lesson_date IS NOT NULL AND " + NEEDS("u")),
    db.prepare("SELECT l.id, l.subject, l.klass, l.course_id, l.lesson_date FROM lessons l WHERE NOT EXISTS(SELECT 1 FROM units u WHERE u.id=l.unit_id) AND " + NEEDS("l")),
    db.prepare("SELECT subject, klass, weekdays, class_size, updated_at, mirror_at FROM course_settings"),
    db.prepare("SELECT value FROM settings WHERE key='subjects'"),
  ]);
  const [entries, gs, gsUsed, units, unitLessons, loose, settings, subjects] = r.map((x) => x.results || []);
  return { entries: entries.map(toEntry).filter(Boolean), gs, gsUsed: new Set(gsUsed.map((x) => x.klass)), units: units.map((u) => ({ ...u, needs: !!u.needs, weekdays: normalizeWeekdays(parseJ(u.weekdays, [])) })), unitLessons, loose,
    settings: settings.map((s) => ({ ...s, weekdays: normalizeWeekdays(parseJ(s.weekdays, [])), size: sizeOk(s.class_size) })), subjects: parseJ((subjects[0] || {}).value, {}) };
}
/* rein: Bestand → {fresh: neue Einträge, changed: geänderte, drop: [Kennung], empty: [Kennung, nur wenn wirklich leer], units und lessons: [{id, o: bisherige course_id, s, g, y}],
   marks: [{s, k, u}], groups: [{subject, group}]} */
export function planAssign(d, now) {
  const today = berlinToday(now), Y = yearLabel(now), entries = d.entries.map((e) => ({ ...e })), byId = new Map(entries.map((e) => [e.id, e])), groups = new Map();
  const gk = (s, g) => s + "|" + g, inGroup = (s, g) => groups.get(gk(s, g)) || [], fresh = new Set(), changed = new Set(), drop = [], marks = [];
  const put = (e) => { const k = gk(e.subject, e.group); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); byId.set(e.id, e); return e; };
  // Klassen des gemischten Kurses eines Jahrgangs laut Fach-Einstellungen
  const cfg = Object.fromEntries(SUBJECTS.map((s) => [s.id, subjectConfig(d.subjects, s.id)]));
  const listed = (s, group) => (isMixed(s, group) ? courseMembers(cfg[s], group) : []);
  const create = (s, group, year, id = null) => { const e = put({ id: id || newId(), subject: s, group, year, members: listed(s, group).length ? listed(s, group) : null, mirror: null, size: null, updatedAt: now, times: [] }); fresh.add(e); return e; };
  const need = (s, group, year) => inGroup(s, group).find((e) => e.year === year) || create(s, group, year);
  // 1. Grundschulkurse: Eintrag mit derselben Kennung, Schuljahr wie im Kurs (auch, wenn der vorige Stand es geändert hat); ohne Kurs, Einheit und Sitzung fällt er weg
  const gsIds = new Set(d.gs.map((x) => x.id));
  for (const e of entries) if (e.subject === GS_SUBJECT && !gsIds.has(e.id) && !d.gsUsed.has(e.id)) drop.push(e.id); else put(e);
  for (const g of d.gs) {
    const year = schoolYearInfo(g.school_year) ? g.school_year : Y, e = byId.get(g.id);
    if (!e) create(GS_SUBJECT, g.id, year, g.id);
    else if (e.year !== year) { Object.assign(e, { times: timesMoved(e, year, today), year, updatedAt: now }); changed.add(e); }
  }
  // 2. und 3. Einheiten nach ihrem Schuljahr (assignYears), lose Sitzungen nach ihrem eigenen Datum; Sitzungen mit Einheit folgen ihr beim Schreiben
  const years = assignYears(d.units.filter((u) => u.needs), [...d.unitLessons, ...d.loose]), label = (y) => yearFrom(y) || Y, plans = new Map(entries.map((e) => [e.id, []]));
  const place = (x, y) => {
    if (x.subject === GS_SUBJECT) return isGsCourseId(x.klass) ? byId.get(x.klass) || create(GS_SUBJECT, x.klass, label(y), x.klass) : null;
    return isValidSubject(x.subject) && x.klass ? need(x.subject, groupKeyOf(x.klass), label(y)) : null;
  };
  const target = (x, e) => ({ id: x.id, o: x.course_id ?? null, s: e.subject, g: e.group, y: e.year }), units = [], lessons = [];
  for (const u of d.units) {
    const e = u.needs ? place(u, years.units.get(u.id)) : byId.get(u.course_id);
    if (!e) continue;
    if (u.needs) units.push([u, e]);
    if (!plans.has(e.id)) plans.set(e.id, []);
    plans.get(e.id).push(u);
  }
  for (const l of d.loose) { const e = place(l, years.lessons.get(l.id)); if (e) lessons.push([l, e]); }
  // 4. Kurseinstellungen und gemischte Kurse, zu denen es in keinem Schuljahr einen Eintrag gibt: einer im laufenden. Leere Einstellungen und Klassen eines gemischten Kurses gelten
  //    nur als gesehen; eine so vermerkte Zeile legt nie einen Eintrag an. Hat der vorige Stand eine Klasse geändert, die nur vergangene Einträge hat, entsteht der des Schuljahres dieser Änderung
  const rowOf = new Map(d.settings.map((r) => [gk(r.subject, r.klass), r])), seen = (r) => r.mirror_at != null && r.mirror_at === r.updated_at;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), bare = (weekdays) => weekdays.map(({ week, ...w }) => w), yearOf = (r) => schoolYearOf(berlinToday(r.updated_at)).label;
  // was hier zuletzt gespiegelt war (A- und B-Wochen kennt der vorige Stand nicht)
  const mirroredAt = (r) => {
    if (r.mirror_at == null) return null;   // die Zeile kennt der neue Stand noch nicht
    const day = berlinToday(r.mirror_at), group = groupKeyOf(r.klass), e = todayEntry(d.entries.filter((x) => x.subject === r.subject && x.group === group), schoolYearOf(day).label);
    return e && { weekdays: (timesAt(e.times, clampDay(day, periodOf(e, r.klass))) || { weekdays: [] }).weekdays, size: e.size };
  };
  // was der vorige Stand an seiner Zeile wirklich geändert hat: Er speichert Stundenplan und Schülerzahl immer zusammen. Ist unbekannt, was gespiegelt war, zählt, was dasteht – Leeres nie
  const news = (r) => { const was = mirroredAt(r); return was ? { plan: !sameTimes(bare(was.weekdays), bare(r.weekdays)), size: was.size !== r.size } : { plan: r.weekdays.length > 0, size: r.size != null }; };
  // … und der Eintrag, zu dem das gehört: der des Tages seiner Änderung, am Gymnasium nie einer, dessen Schuljahr damals schon vorbei war (dann null)
  const changeOf = (r) => { const y = yearOf(r), e = todayEntry(inGroup(r.subject, groupKeyOf(r.klass)), y); return e && (r.subject === GS_SUBJECT || e.year >= y) ? e : null; };
  // Klassen eines gemischten Kurses nach diesem Lauf: die der Fach-Einstellungen, wenn er noch keine hat oder der vorige Stand sie geändert hat. Verglichen wird auch der Eintrag, der zuletzt
  // gespiegelt war (mirror): Seitdem kann einer für ein neues Schuljahr dazugekommen sein
  const membersNow = (e) => { const cur = e.mirror || todayEntry(inGroup(e.subject, e.group), Y) === e ? listed(e.subject, e.group) : []; return cur.length && (!e.members || (e.mirror && !same(e.mirror, cur))) ? cur : e.members || []; };
  // gehört die Klasse in diesem Schuljahr zum gemischten Kurs ihres Jahrgangs?
  const inMixed = (r, year) => {
    const g = gradeKey(r.klass), course = courseKey(g);
    if (!COURSE_GRADES.includes(g) || isCourseClass(r.klass) || !isCourseSubject(r.subject)) return false;
    const e = todayEntry(inGroup(r.subject, course), year);
    return (e ? membersNow(e) : listed(r.subject, course)).includes(r.klass);
  };
  for (const r of d.settings) {
    if (r.subject === GS_SUBJECT || seen(r) || changeOf(r)) continue;
    const group = groupKeyOf(r.klass), list = inGroup(r.subject, group), n = news(r), year = list.length ? yearOf(r) : Y;
    // … gehörte sie bei der Änderung zu einem gemischten Kurs oder gehört sie in dem Schuljahr dazu, in dem ihr Eintrag stünde, bekommt sie keinen eigenen
    if (((n.plan && r.weekdays.length) || (n.size && r.size != null)) && isValidSubject(r.subject) && isValidClass(r.klass) && ![yearOf(r), year].some((y) => inMixed(r, y))) create(r.subject, group, year);
    else if (!list.length) marks.push(r);
  }
  for (const s of SUBJECTS) for (const g of COURSE_GRADES) {
    const group = courseKey(g), cur = listed(s.id, group), e = todayEntry(inGroup(s.id, group), Y);
    // … ebenso, wenn er die Klassen eines Kurses geändert hat, den es nur in vergangenen Schuljahren gibt (wann, steht nirgends)
    if (cur.length && (!e || (e.year < Y && !same(e.members, cur) && (e.mirror ? !same(e.mirror, cur) : !e.members)))) create(s.id, group, Y);
  }
  // 5. Erster Stundenplan, Schülerzahl: beim Eintrag von heute die Kurseinstellungen, sonst der Plan der jüngsten Einheit. In der Q-Phase gilt der des zweiten Halbjahres ab dem
  //    1. Februar, wenn er nicht leer und ein anderer ist; als Schülerzahl die des Halbjahres, das gerade läuft, sonst der letzte bekannte Wert. Hat die Lerngruppe schon einen anderen
  //    Eintrag, zeigt die Zeile dessen Schuljahr: Dann gilt aus ihr nur, was der vorige Stand geändert hat, und nur im Eintrag, zu dem das gehört
  const lent = new Set();   // neue Einträge, zu denen in den Kurseinstellungen kein Stundenplan stand: Er kommt höchstens aus einer Einheit
  for (const list of groups.values()) for (const e of list) {
    if (e.times.length) continue;
    const isToday = todayEntry(list, Y) === e, other = list.some((x) => x !== e && !fresh.has(x)), classes = courseGroupClasses(e.group), used = [];
    const rows = classes.map((k) => rowOf.get(gk(e.subject, k))).filter((r) => r && (!other || (!seen(r) && changeOf(r) === e)));
    let own = false;
    const planOf = (klass) => {
      const r = rows.find((x) => x.klass === klass);
      if (r && r.weekdays.length && (other ? news(r).plan : isToday)) { own = true; used.push(r.updated_at); return r.weekdays; }
      const u = (plans.get(e.id) || []).filter((x) => x.klass === klass && x.weekdays.length).sort((a, b) => b.created_at - a.created_at)[0];
      return u ? u.weekdays : [];
    };
    const first = planOf(classes[0]), second = classes[1] ? planOf(classes[1]) : [];
    e.times = [...firstRow(e.year, first), ...(second.length && !sameTimes(first, second) ? [{ from: klassPeriod(classes[1], e.year).from, weekdays: second }] : [])];
    if (!fresh.has(e)) { e.updatedAt = now; changed.add(e); continue; }
    const sizes = rows.filter((r) => r.size != null && (!other || news(r).size)).sort((a, b) => b.updated_at - a.updated_at), runs = (r) => { const p = klassPeriod(r.klass, e.year); return !!p && p.from <= today && today <= p.to; };
    const sized = (!other && sizes.find(runs)) || sizes[0];
    if (sized) { e.size = sized.size; if (isToday || other) used.push(sized.updated_at); }
    if (used.length) e.updatedAt = Math.max(...used);
    if (!own) lent.add(e);
  }
  // Zurückrollen und wieder vorwärts (11): was der vorige Stand an Kurseinstellungen geändert hat (news), gilt ab dem Tag seiner Änderung im Eintrag dieses Tages (changeOf) – in ihrer
  // Reihenfolge. Alles andere sind alte Werte – sie kämen sonst zurück, sobald eine geplante Änderung oder ein neues Schuljahr begonnen hat. In einem neuen Eintrag stehen sie schon (5.)
  for (const r of d.settings.filter((x) => !seen(x)).sort((a, b) => a.updated_at - b.updated_at)) {
    const e = changeOf(r), n = news(r);
    if (!e || fresh.has(e)) continue;
    const times = n.plan ? timesTaken(e, r.klass, berlinToday(r.updated_at), r.weekdays) : e.times, size = n.size ? r.size : e.size;
    if (times === e.times && size === e.size) continue;
    Object.assign(e, { times, size, updatedAt: r.updated_at });
    changed.add(e);
  }
  // … und an den Klassen gemischter Kurse: verglichen mit dem, was zu diesem Eintrag zuletzt gespiegelt wurde. Steht dort nichts und hat er eigene Klassen, wird nur gespiegelt. Hat er
  // sie selbst zusammengelegt (dann sind sie so nirgends gespiegelt), gilt dasselbe wie in saveMembers: Was dem Kurs fehlt, übernimmt er von
  // ihnen (fromClasses); danach fallen ihre leeren Einträge dieses Schuljahres weg
  const empty = [];
  for (const list of groups.values()) {
    const e = isMixed(list[0].subject, list[0].group) ? todayEntry(list, Y) : null, cur = e ? listed(e.subject, e.group) : [];
    if (!cur.length) continue;
    const take = (x) => { Object.assign(e, x); if (!fresh.has(e)) { e.updatedAt = now; changed.add(e); } };
    if (e.year >= Y && !same(e.members, cur) && same(membersNow(e), cur)) take({ members: cur });   // ein vergangener bekommt sie nicht nachträglich
    if (!same(e.members, cur) || list.some((x) => x.mirror && same(x.mirror, cur))) continue;
    const from = cur.flatMap((k) => inGroup(e.subject, k).filter((x) => x.year === e.year && !fresh.has(x))), given = fromClasses(lent.has(e) ? { ...e, times: [] } : e, from);
    if (given) take(given);
    empty.push(...from.map((x) => x.id));
  }
  return { fresh: [...fresh], changed: [...changed].filter((e) => !fresh.has(e)), drop, empty, units: units.map(([u, e]) => target(u, e)), lessons: lessons.map(([l, e]) => target(l, e)),
    marks: marks.map((r) => ({ s: r.subject, k: r.klass, u: r.updated_at })), groups: [...groups.values()].map((list) => ({ subject: list[0].subject, group: list[0].group })) };
}
function assignStmts(db, p, now) {
  const link = (table) => "UPDATE " + table + " SET course_id=c.id FROM json_each(?1) x JOIN courses c ON " + KEY + " WHERE " + table + ".id=" + X("id") + " AND " + table + ".course_id IS " + X("o");
  return [
    ...dropStmts(db, p.drop), db.prepare("DELETE FROM course_times WHERE NOT EXISTS(SELECT 1 FROM courses WHERE id=course_times.course_id)"),
    ...ensureStmts(db, p.fresh, now), ...updateStmts(db, p.changed, now),
    ...(p.units.length ? [db.prepare(link("units")).bind(JSON.stringify(p.units))] : []),
    db.prepare("UPDATE lessons SET course_id=u.course_id FROM units u WHERE u.id=lessons.unit_id AND u.course_id IS NOT NULL AND lessons.course_id IS NOT u.course_id"),
    ...(p.lessons.length ? [db.prepare(link("lessons")).bind(JSON.stringify(p.lessons))] : []),
    ...dropStmts(db, p.empty, EMPTY),   // erst jetzt steht fest, wohin alle Einheiten und Sitzungen gehören
    ...(p.marks.length ? [db.prepare("UPDATE course_settings SET mirror_at=updated_at FROM json_each(?1) x WHERE course_settings.subject=" + X("s") + " AND course_settings.klass=" + X("k") + " AND course_settings.updated_at=" + X("u")).bind(JSON.stringify(p.marks))] : []),
    ...mirrorStmts(db, p.groups, now),
  ];
}
/* → true, wenn es gelungen ist */
export async function assignCourses(db, now = Date.now()) {
  let step = "Lesen";
  try {
    const d = await readAssign(db);
    step = "Rechnen";
    const stmts = assignStmts(db, planAssign(d, now), now);
    step = "Schreiben";
    await db.batch(stmts);
    return true;
  } catch (e) {
    // nur der Schritt und die Art des Fehlers – nie eine Klasse, eine Zeit oder eine Kennung
    console.error("Klassen zuordnen: beim " + step + " gescheitert (" + ((/SQLITE_[A-Z]+/.exec(String(e && e.message)) || [])[0] || (e && e.name) || "Fehler") + ")");
    return false;
  }
}
/* nach ensureSchema: je Prozess und Datenbank einmal (ein gemerktes Versprechen). Nach einem Fehler neu, aber höchstens alle zehn Sekunden: Jede Anfrage kommt hier vorbei, auch eine ohne
   Anmeldung – bliebe der Fehler, läse sonst jede von ihnen alle Einheiten und Sitzungen */
const RETRY_MS = 10000, READY = new WeakMap();
export function coursesReady(db, now = Date.now()) {
  const r = READY.get(db);
  if (r && !(r.failed && now - r.at >= RETRY_MS)) return r.done;
  const x = { at: now, failed: false };
  x.done = assignCourses(db).then((ok) => { x.failed = !ok; });
  READY.set(db, x);
  return x.done;
}

/* ---------- Wohin eine neue Einheit bzw. eine Sitzung ohne Einheit gehört (DATENMODELL 3.4) ----------
 * Bekannt sind nur Fach und Klasse: Es gilt der Eintrag von heute, am Gymnasium nie ein vergangener; mit date (lose Sitzung) der des Schuljahres dieses Tages. Fehlt er (oder
 * wird er gerade gelöscht), entsteht er im selben Batch (stmts) – in der Grundschule im Schuljahr des Kurses (year). → {entry, isNew, key, stmts}; das INSERT liest die Kennung mit courseIdSql nach (Fach und key =
 * [Lerngruppe, Schuljahr]), damit zwei gleichzeitige Wege denselben Eintrag treffen */
export async function entryForNew(db, { subject, klass, date = null, year = null }, now) {
  const gs = subject === GS_SUBJECT, group = groupKeyOf(klass), Y = yearLabel(now), day = gs ? null : yearOfDay(date);
  let e;
  if (day) e = await entryByKey(db, { subject, group, year: day });
  else { e = entryOf(await entryStmt(db, { subject, klass, courseId: gs ? klass : null }, now).all()); if (e && !gs && e.year < Y) e = null; }
  const entry = e || blankEntry(subject, group, day || (gs && schoolYearInfo(year) ? year : Y), gs ? klass : null);
  return { entry, isNew: !e, key: [entry.group, entry.year], stmts: e ? ensureStmts(db, [entry], now) : createStmts(db, [entry], now) };
}

/* ---------- Klassen eines gemischten Kurses (DATENMODELL 3.5) ----------
 * list = [{entry, isNew, members}]. Einheiten und Sitzungen, die in diesem Schuljahr in einer der Klassen liegen, ziehen in den Kurs um; was ihm an Stundenplan und Schülerzahl fehlt,
 * übernimmt er von den Klassen (fromClasses); danach fallen ihre leeren Einträge weg. Andere Schuljahre bleiben unberührt. Alles in EINEM Batch, auch extra (steht
 * davor). → {lessons, units}: wie viele umgezogen sind */
const EMPTY = " AND NOT EXISTS(SELECT 1 FROM units WHERE course_id=courses.id) AND NOT EXISTS(SELECT 1 FROM lessons WHERE course_id=courses.id)";
async function saveMembers(db, list, now, extra = []) {
  const { before, move, after } = await memberStmts(db, list, now, extra);
  const res = await db.batch([...before, ...move, ...after]), moved = { lessons: 0, units: 0 };
  move.forEach((_, i) => { moved[i % 2 ? "units" : "lessons"] += (res[before.length + i].meta || {}).changes || 0; });
  return moved;
}
/* … nur die Anweisungen, in dieser Reihenfolge für EINEN Batch (auch für „Stundenplan ändern“, timetable.js) */
export async function memberStmts(db, list, now, extra = []) {
  const before = [...extra], move = [], after = [], groups = [];
  for (const { entry: e, isNew, members } of list) {
    const from = entriesOf(await db.prepare(ENTRIES + " WHERE c.subject=?1 AND c.school_year=?2 AND c.group_key IN (SELECT value FROM json_each(?3)) ORDER BY c.group_key").bind(e.subject, e.year, JSON.stringify(members)).all());
    const ids = from.map((x) => x.id);
    before.push(...(isNew ? ensureStmts : updateStmts)(db, [{ ...e, members, ...fromClasses(e, from), updatedAt: now }], now));
    move.push(...["lessons", "units"].map((t) => db.prepare("UPDATE " + t + " SET klass=?2, course_id=" + courseIdSql("?1", "?2", "?3") + ", updated_at=?4 WHERE subject=?1 AND course_id IN (SELECT value FROM json_each(?5))")
      .bind(e.subject, e.group, e.year, now, JSON.stringify(ids))));
    after.push(...dropStmts(db, ids, EMPTY));
    groups.push(e, ...from);
  }
  return { before, move, after: [...after, ...mirrorStmts(db, groups, now)] };
}
/* … aus den Fach-Einstellungen (bisherige Route, nur Fach und Jahrgang genannt): courses = [[Jahrgang, Klassen]]; es gilt der Eintrag von heute, nie ein vergangener. assignCourses läuft
   vorher in der Route, noch bevor sie die Fach-Einstellungen liest */
export async function saveCourseClasses(db, subject, courses, now, extra) {
  const list = [];
  for (const [g, members] of courses) {
    const { entry, isNew } = await entryForNew(db, { subject, klass: courseKey(g) }, now);
    list.push({ entry, isNew, members });
  }
  return saveMembers(db, list, now, extra);
}

/* ---------- Routen (DATENMODELL 12) ---------- */
/* Einträge mit allem, was Übersicht, Formular und Klassenseite brauchen, in einem Batch (mit id nur dieser) → {courses, freeDays, weeks: {gym, gs}} (Kalender beider Schulen wie loadCalendar) */
async function loadCourses(db, now, id = null) {
  const only = (col) => (id ? " WHERE " + col + "=?1" : ""), q = (sql) => (id ? db.prepare(sql).bind(id) : db.prepare(sql));
  const [es, n, gs, subj, cal] = await db.batch([
    q(ENTRIES + only("c.id") + " ORDER BY c.school_year DESC, c.subject, c.group_key"),
    q("SELECT course_id, SUM(u) AS units, SUM(l) AS lessons, SUM(r) AS revise, COUNT(*) AS n FROM (SELECT course_id, 1 AS u, 0 AS l, CASE WHEN json_valid(revise) THEN COALESCE(json_extract(revise, '$.open'), 0) ELSE 0 END AS r FROM units" +
      only("course_id") + " UNION ALL SELECT course_id, 0, CASE WHEN cancelled=0 THEN 1 ELSE 0 END, 0 FROM lessons" + only("course_id") + ") GROUP BY course_id"),
    q("SELECT * FROM gs_courses" + only("id")),
    db.prepare("SELECT value FROM settings WHERE key='subjects'"),
    calendarStmt(db),
  ]);
  const counts = new Map((n.results || []).map((x) => [x.course_id, x])), kurse = new Map((gs.results || []).map((x) => [x.id, gsCourseOut(x)])), all = parseJ(((subj.results || [])[0] || {}).value, {}), today = berlinToday(now);
  const courses = entriesOf(es).map((e) => {
    const k = counts.get(e.id) || {}, g = kurse.get(e.id) || null, plan = planAt(e, today);
    return { id: e.id, school: schoolOf(e.subject), subject: e.subject, groupKey: e.group, klasses: courseGroupClasses(e.group), schoolYear: e.year,
      label: g ? g.label : e.subject === GS_SUBJECT ? "Gelöschter Kurs" : courseGroupLabel(e.group), members: isMixed(e.subject, e.group) ? e.members || courseMembers(subjectConfig(all, e.subject), e.group) : null,
      classSize: e.size, weekdays: plan.weekdays, times: e.times, updatedAt: e.updatedAt, gs: g, counts: { units: k.units || 0, lessons: k.lessons || 0 }, hasContent: !!k.n, revise: k.revise || 0 };
  });
  return { courses, ...calendarOf(cal) };
}
async function answer(c, id, extra = {}) {
  const { courses, ...calendar } = await loadCourses(c.db, c.now, id);
  if (!courses.length) throw new HttpError(404, "not_found", COURSE_GONE);
  return json({ ok: true, course: courses[0], ...calendar, ...extra });
}
// GET /api/teacher/courses – Klassen und Kurse beider Schulen aus allen Schuljahren
export async function routeCourses(c) {
  await requireTeacher(c);
  return json({ ok: true, schoolYear: yearLabel(c.now), ...(await loadCourses(c.db, c.now)) });
}
export async function routeCourseGet(c, id) {
  await requireTeacher(c);
  return answer(c, id);
}
// Ein unbrauchbarer Termin wird gemeldet, nicht still weggelassen – sonst leerte eine fehlerhafte Anfrage den Stundenplan
export const checkTimes = (w) => { if (w !== undefined && !(Array.isArray(w) && normalizeWeekdays(w).length === w.length)) throw bad("Ein Termin pro Woche ist ungültig (Montag bis Freitag, 20 bis 240 Minuten, höchstens " + TIMES_MAX + " Termine)."); };
const settingsFrom = (body, requireTime) => { checkTimes(body.weekdays); try { return normalizeCourseSettings(body, { requireTime }); } catch (e) { throw bad(e.message); } };
function membersFrom(e, list) {
  const g = gradeKey(e.group), members = courseMembersClean(g, list);
  if (!members.length) throw bad("Bitte mindestens eine Klasse für den " + classShort(e.group) + " wählen.");
  return members;
}
/* Neue Klasse bzw. neuer Kurs am Gymnasium aus dem Formular, geprüft, aber nicht gespeichert (auch für „Stundenplan ändern“, timetable.js) → {entry (mit Schülerzahl), weekdays, members|null} */
export function newGymEntry(body, subjects, year, wrong = null) {
  if (body.school !== "gym") throw bad("Bitte zuerst die Schule wählen.");
  const { subject } = body, group = groupKeyOf(String(body.groupKey || "")), klass = courseGroupClasses(group)[0];
  if (!isValidSubject(subject)) throw bad("Bitte ein Fach wählen.");
  if (!isValidClass(klass)) throw bad("Bitte eine Klasse oder einen Kurs wählen.");
  if (!classAllowed(subjectConfig(subjects, subject), klass)) throw bad(subjectName(subject) + " wird in " + courseGroupLabel(group) + " laut Fach-Einstellungen nicht unterrichtet.");
  if (wrong) throw wrong;
  const s = settingsFrom(body, false), entry = { ...blankEntry(subject, group, year), size: s.classSize };
  if (s.weekdays.some((w) => !w.time)) throw bad("Bitte bei jedem Termin den Beginn eintragen.");
  return { entry, weekdays: s.weekdays, members: isMixed(subject, group) ? membersFrom(entry, body.members) : null };
}
/* POST /api/teacher/courses – {school: "gym", subject, groupKey, schoolYear, members?, weekdays, classSize, schoolWeek?} bzw. {school: "gs", …Felder des Kurses, weekdays, classSize,
   schoolWeek?}. Gibt es den Eintrag schon: 409 exists mit courseId */
export async function routeCourseCreate(c) {
  await requireTeacher(c);
  const body = await readJson(c.request, 40000), Y = yearLabel(c.now), year = body.schoolYear === undefined ? Y : body.schoolYear, wrong = year !== Y && year !== nextYear(Y) ? bad("Bitte das laufende oder das nächste Schuljahr wählen.") : null;
  if (body.school === "gs") { if (wrong) throw wrong; checkTimes(body.weekdays); return answer(c, (await createGsCourse(c, { ...body, schoolYear: year })).id); }
  const { entry, weekdays, members } = newGymEntry(body, await getSetting(c.db, "subjects"), year, wrong), { subject, group } = entry;
  entry.times[0].weekdays = weekdays;
  if (members) await assignCourses(c.db, c.now);   // was noch keinen Eintrag hätte, zöge nicht mit um
  const exists = (id) => new HttpError(409, "exists", courseGroupLabel(group) + " in " + subjectName(subject) + " gibt es im Schuljahr " + year + " schon.", { courseId: id });
  const weeks = await weekStmts(c.db, subject, [weekdays], body.schoolWeek, c.now), old = await entryByKey(c.db, entry);
  if (old) throw exists(old.id);
  let moved = null;
  if (members) moved = await saveMembers(c.db, [{ entry, isNew: true, members }], c.now, weeks);
  else await c.db.batch([...createStmts(c.db, [entry], c.now), ...weeks]);
  const made = await entryByKey(c.db, entry);
  if (!made || made.id !== entry.id) throw exists(made && made.id);   // im selben Augenblick ein zweites Mal angelegt
  return answer(c, entry.id, moved ? { moved } : {});
}
/* PATCH – nur die übergebenen Felder: weekdays (nur, solange die Klasse noch nie Termine hatte, timesFor; schoolWeek wie oben), classSize, members (gemischter Kurs: Einheiten und Sitzungen dieses
   Schuljahres ziehen um) und in der Grundschule der Kurs selbst (Jahrgang, Klassen, Fach, Beschreibung, Schuljahr) */
export async function routeCoursePatch(c, id) {
  await requireTeacher(c);
  const body = await readJson(c.request, 40000);
  if (body.members !== undefined) await assignCourses(c.db, c.now);
  let e = await getCourse(c.db, id);
  const extra = [], gs = e.subject === GS_SUBJECT, s = settingsFrom({ weekdays: body.weekdays, classSize: body.classSize }, gs && body.weekdays !== undefined);
  if (gs) { const p = await gsCoursePatch(c.db, id, body, c.now); extra.push(...p.stmts); e = movedTo(e, p.year, c.now); }
  if (body.members !== undefined && !isMixed(e.subject, e.group)) throw bad("Mehrere Klassen gibt es nur in den Kursen in Ev. Religion und Ethik.");
  const members = body.members === undefined ? null : membersFrom(e, body.members);
  if (body.weekdays !== undefined && !gs && e.year < yearLabel(c.now)) throw bad("Das Schuljahr " + e.year + " ist vorbei – sein Stundenplan bleibt, wie er ist. Für das laufende Schuljahr legen Sie die Klasse neu an.");
  // ein neuer oder geänderter Termin braucht seinen Beginn (DATENMODELL 4.1); ältere ohne Beginn lassen sich weiter speichern (in der Grundschule hat jeder einen)
  if (body.weekdays !== undefined && !gs) {
    const key = (w) => JSON.stringify([w.day, w.minutes, w.week || null]), old = planAt(e, berlinToday(c.now)).weekdays.filter((w) => !w.time).map(key), i = s.weekdays.findIndex((w) => !w.time && !old.includes(key(w)));
    if (i >= 0) throw bad("Termin " + (i + 1) + ": Bitte den Beginn eintragen.");
  }
  if (body.weekdays !== undefined) { extra.push(...(await weekStmts(c.db, e.subject, [s.weekdays], body.schoolWeek, c.now))); e = { ...e, times: timesFor(e, null, berlinToday(c.now), s.weekdays) }; }
  if (body.classSize !== undefined) e = { ...e, size: s.classSize };
  if (!members) { await c.db.batch([...extra, ...saveStmts(c.db, [e], c.now)]); return answer(c, id); }
  return answer(c, id, { moved: await saveMembers(c.db, [{ entry: e, isNew: false, members }], c.now, extra) });
}
// DELETE – nur ohne Einheiten und Sitzungen (E47); der Stundenplan geht mit, der Spiegel folgt einem anderen Eintrag derselben Lerngruppe oder verschwindet
export async function routeCourseDelete(c, id) {
  await requireTeacher(c);
  const e = await getCourse(c.db, id);
  if (e.subject === GS_SUBJECT) { await deleteGsCourse(c, id); return json({ ok: true }); }
  const [gone] = await c.db.batch([...dropStmts(c.db, [id], EMPTY), ...mirrorStmts(c.db, [e], c.now)]);
  if (!(gone.results || []).length) throw new HttpError(409, "has_content", "Zu dieser Klasse gibt es noch Unterrichtseinheiten oder Sitzungen. Bitte zuerst diese löschen.");
  return json({ ok: true });
}
