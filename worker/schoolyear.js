// schoolyear.js – „Bisheriges Schuljahr sichern und löschen“ (Einstellungen, Nachtrag 55, Wunsch der Lehrkraft vom 29.11.2026): welche Schuljahre
// Einheiten bzw. Sitzungen haben, die Übersicht für die Sicherung eines Schuljahres (wie /api/teacher/backup, nur dieses Schuljahr) und das Löschen
// genau dieser Einheiten und Sitzungen mit allem, was an ihnen hängt – wie „Unterricks zurücksetzen“ (reset.js), aber nur für ein Schuljahr:
// Materialien und Präsentationen (Dateien in R2 über die Warteschlange reset_queue), Planungsverlauf und Freischaltungen (in den Aufräumrunden),
// Schulportal-Einträge und Ergebnisse von Umfragen/Wortwolken (an der Sitzung), Feibeitsblatt-Verknüpfungen und -Entwürfe, Vertretungen,
// Freigabe-Links für Kolleg:innen dieser Sitzungen und Einheiten und die Podcasts der Unterrichtstage dieser Sitzungen, an denen danach keine Sitzung mehr liegt.
// Zuordnung (Schuljahr = 1. August bis 31. Juli, schoolYearOf in public/shared.js): Eine Einheit gehört zum Schuljahr ihrer ersten Sitzung mit Termin
// (auch ein Ausfall-Eintrag der Grundschule ist ein Termin), ohne Sitzung mit Termin zu dem ihrer Rahmendaten (params.start); ihre Sitzungen gehen mit
// ihr, auch wenn einzelne ins nächste Schuljahr fallen. Sitzungen ohne (noch vorhandene) Einheit gehören zum Schuljahr ihres Termins. Ganz ohne
// Termin gehören Einheiten und Sitzungen zu keinem Schuljahr (sie bleiben; die Übersicht nennt ihre Zahl).
// Es bleiben: alles außerhalb des Schuljahres, Konto, Kurse und Stundenpläne (auch die Grundschulkurse), Planungsgrundlagen, unterrichtsfreie Tage,
// KI-, Connector- und Feibeitsblatt-Einstellungen; die Feibeitsblätter selbst bleiben im Feibeitsblatt.
// Gelöscht wird nur unter Kennungen, die der Server selbst aus dem Schuljahr bildet (nie Kennungen vom Browser), nach dem Passwort und nur, wenn
// sich an diesen Einheiten und Sitzungen seit der Sicherung nichts geändert hat (Stand mark).
import { HttpError, bad, json, readJson, sha256Hex } from "./lib.js";
import { requireTeacher, checkTeacherPassword } from "./auth.js";
import { freeDaysStmt, freeDaysOf } from "./freedays.js";
import { afterDelete, UNIT_INDEX_COLS, UNIT_INDEX_ORDER, LESSON_INDEX_COLS, LESSON_INDEX_ORDER, unitIndexOut, lessonIndexOut, gsCoursesStmt, gsCoursesOf } from "./reset.js";
import { schoolYearOf, isIsoDate, berlinToday } from "../public/shared.js";

// erste Aufräumrunde nach dem Löschen: etwas kleiner als beim Zurücksetzen – diese Anfrage braucht vorher mehr D1-Anweisungen (höchstens 50 je Aufruf)
const FIRST_ROUND_CALLS = 12;

/* ---------- Schuljahre ---------- */
/* Schuljahr, das am 1. August des Jahres y beginnt → {label "2026/27", key "2026-27" (für die Adresse), from, to} */
export function yearInfo(y) {
  const sy = schoolYearOf(y + "-08-01");
  return { label: sy.label, key: sy.label.replace("/", "-"), from: sy.from, to: sy.to };
}
/* Schuljahr aus der Adresse: „2026-27“ (auch „2026/27“ bzw. „2026%2F27“) → yearInfo, sonst null */
export function yearOfKey(s) {
  const m = /^(\d{4})(?:-|\/|%2[Ff])(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const y = Number(m[1]);
  if (y < 2000 || y > 2199 || String((y + 1) % 100).padStart(2, "0") !== m[2]) return null;
  return yearInfo(y);
}
const startYear = (iso) => { const sy = schoolYearOf(iso), y = sy ? Number(sy.from.slice(0, 4)) : NaN; return Number.isInteger(y) ? y : null; };   // ein vertipptes Jahr wie 0026 zählt als ohne Termin

/* Zuordnung zu Schuljahren (rein, ohne Datenbank; Regeln oben): units [{id, start}] (start = params.start), lessons [{id, unit_id, lesson_date}]
   → {units: Map(id → Startjahr | null), lessons: Map(id → Startjahr | null)}; Startjahr = Jahr des 1. August, null = ohne Termin */
export function assignYears(units, lessons) {
  const first = new Map(), known = new Set(units.map((u) => u.id));
  for (const l of lessons) {
    if (!l.unit_id || !known.has(l.unit_id) || !isIsoDate(l.lesson_date)) continue;
    const f = first.get(l.unit_id);
    if (!f || l.lesson_date < f) first.set(l.unit_id, l.lesson_date);
  }
  const uy = new Map(units.map((u) => [u.id, startYear(first.get(u.id) || u.start)]));
  const ly = new Map(lessons.map((l) => [l.id, l.unit_id && uy.has(l.unit_id) ? uy.get(l.unit_id) : startYear(l.lesson_date)]));
  return { units: uy, lessons: ly };
}

/* Alle Einheiten und Sitzungen lesen (für die Zuordnung nötig: ohne LIMIT – eine fehlende erste Sitzung ordnete eine Einheit falsch zu);
   full = mit den Spalten der Übersicht für die Sicherung. start nur als Text aus gültigem JSON (sonst null) – in beiden Fällen gleich */
const UNIT_START = "CASE WHEN json_valid(params) THEN json_extract(params, '$.start') END AS start";
async function loadAll(db, full) {
  const [u, l] = await db.batch([
    db.prepare("SELECT " + (full ? UNIT_INDEX_COLS : "id") + ", " + UNIT_START + " FROM units ORDER BY " + UNIT_INDEX_ORDER),
    db.prepare("SELECT " + (full ? LESSON_INDEX_COLS : "id, unit_id, lesson_date") + ", cancelled FROM lessons ORDER BY " + LESSON_INDEX_ORDER),
  ]);
  return { units: u.results || [], lessons: l.results || [] };
}
/* Einheiten und Sitzungen eines Schuljahres (y = Startjahr) */
async function selection(db, y, full) {
  const all = await loadAll(db, full), a = assignYears(all.units, all.lessons);
  return { units: all.units.filter((u) => a.units.get(u.id) === y), lessons: all.lessons.filter((l) => a.lessons.get(l.id) === y) };
}

/* Stand eines Schuljahres (Sicherung ↔ Löschen): welche Einheiten und Sitzungen dazugehören (Prüfwert über die Kennungen), ihre Zahl und letzte
   Änderung, Schulportal-Einträge, Dateien (ohne Notfall-Feibeitsblätter, die im Hintergrund entstehen – wie contentMark), Planungsverlauf,
   Feibeitsblätter, Entwürfe und Vertretungen dieser Sitzungen. Ändert sich etwas davon (z. B. über Claude oder ein anderes Gerät) – auch eine neue
   Sitzung in diesem Schuljahr oder eine, die hinein- bzw. hinausverschoben wurde –, passt der Stand der Sicherung nicht mehr. */
const IN1 = "(SELECT value FROM json_each(?1))", IN2 = "(SELECT value FROM json_each(?2))";   // Liste als JSON im 1. bzw. 2. Parameter
const IN_U = IN1, IN_L = IN2;   // im Stand: ?1 = Einheiten, ?2 = Sitzungen
const MARK_SQL = "SELECT (SELECT COUNT(*) FROM units WHERE id IN " + IN_U + ") AS u, (SELECT COALESCE(MAX(updated_at),0) FROM units WHERE id IN " + IN_U + ") AS ut, " +
  "(SELECT COUNT(*) FROM lessons WHERE id IN " + IN_L + ") AS l, (SELECT COALESCE(MAX(updated_at),0) FROM lessons WHERE id IN " + IN_L + ") AS lt, " +
  "(SELECT COALESCE(MAX(portal_updated_at),0) FROM lessons WHERE id IN " + IN_L + ") AS pt, " +
  "(SELECT COUNT(*) FROM files WHERE lesson_id IN " + IN_L + " AND source IS NOT 'notfall') AS f, " +
  "(SELECT COALESCE(MAX(updated_at),0) FROM files WHERE lesson_id IN " + IN_L + " AND source IS NOT 'notfall') AS ft, " +
  "(SELECT COALESCE(MAX(id),0) FROM chat WHERE lesson_id IN " + IN_L + ") AS ch, (SELECT COUNT(*) FROM chat WHERE lesson_id IN " + IN_L + ") AS cn, " +
  "(SELECT COUNT(*) FROM fb_sheets WHERE lesson_id IN " + IN_L + ") AS fs, (SELECT COUNT(*) FROM fb_drafts WHERE lesson_id IN " + IN_L + ") AS fd, " +
  "(SELECT COALESCE(MAX(updated_at),0) FROM fb_drafts WHERE lesson_id IN " + IN_L + ") AS dt, (SELECT COUNT(*) FROM substitutes WHERE lesson_id IN " + IN_L + ") AS sn, " +
  "(SELECT COALESCE(MAX(updated_at),0) FROM substitutes WHERE lesson_id IN " + IN_L + ") AS st";
const MARK_KEYS = ["u", "ut", "l", "lt", "pt", "f", "ft", "ch", "cn", "fs", "fd", "dt", "sn", "st"];
const idsOf = (sel) => ({ units: JSON.stringify(sel.units.map((u) => u.id)), lessons: JSON.stringify(sel.lessons.map((l) => l.id)) });
const markStmt = (db, ids) => db.prepare(MARK_SQL).bind(ids.units, ids.lessons);
async function markOf(year, sel, row) {
  const sig = (await sha256Hex([...sel.units.map((u) => u.id)].sort().join(",") + "|" + [...sel.lessons.map((l) => l.id)].sort().join(","))).slice(0, 16);
  return ["y" + year.key, sig, ...MARK_KEYS.map((k) => (row && row[k]) || 0)].join(".");
}
const firstRow = (r) => (r && r.results && r.results[0]) || null;

function yearParam(raw) {
  const y = yearOfKey(raw);
  if (!y) throw new HttpError(404, "not_found", "Dieses Schuljahr gibt es nicht.");
  return y;
}
const startOf = (year) => Number(year.from.slice(0, 4));

/* ---------- Routen ---------- */
/* GET /api/teacher/schoolyears → {today, current (Schlüssel des laufenden Schuljahres), suggested (vorausgewählt: das zuletzt begonnene Schuljahr mit
   Einträgen, null = keins), years: [{label, key, from, to, units, lessons, later}] (nur Schuljahre mit Einheiten bzw. Sitzungen, ältestes zuerst),
   undated: {units, lessons} (ohne Termin – gehören zu keinem Schuljahr)}. lessons zählt alle Sitzungen, die mit dem Schuljahr gesichert und gelöscht
   würden (auch Ausfall-Einträge der Grundschule); later = wie viele davon nach dem 31. Juli liegen (Sitzungen einer Einheit, die ins nächste
   Schuljahr reichen – für den Hinweis im Dialog). */
export async function routeSchoolYears(c) {
  await requireTeacher(c);
  const all = await loadAll(c.db, false), a = assignYears(all.units, all.lessons);
  const years = new Map(), undated = { units: 0, lessons: 0 };
  const entry = (y) => { if (!years.has(y)) years.set(y, { ...yearInfo(y), units: 0, lessons: 0, later: 0 }); return years.get(y); };
  for (const y of a.units.values()) { if (y == null) undated.units++; else entry(y).units++; }
  for (const l of all.lessons) {
    const y = a.lessons.get(l.id);
    if (y == null) { undated.lessons++; continue; }
    const e = entry(y);
    e.lessons++;
    if (isIsoDate(l.lesson_date) && l.lesson_date > e.to) e.later++;
  }
  const today = berlinToday(c.now), list = [...years.values()].sort((x, y) => x.from.localeCompare(y.from));
  const started = list.filter((y) => y.from <= today);
  return json({ ok: true, today, current: yearInfo(startYear(today)).key, suggested: started.length ? started[started.length - 1].key : null, years: list, undated });
}

/* GET /api/teacher/schoolyears/<2026-27>/index – wie /api/teacher/backup, aber nur die Einheiten (Kopfdaten) und Sitzungen dieses Schuljahres;
   totals = ihre Zahl (die Listen sind vollständig), mark = Stand nur dieser Einheiten und Sitzungen (für das Löschen danach) */
export async function routeSchoolYearIndex(c, raw) {
  await requireTeacher(c);
  const year = yearParam(raw);
  const sel = await selection(c.db, startOf(year), true);
  const [m, g, f] = await c.db.batch([markStmt(c.db, idsOf(sel)), gsCoursesStmt(c.db), freeDaysStmt(c.db)]);
  return json({ ok: true, year, units: sel.units.map(unitIndexOut), lessons: sel.lessons.map(lessonIndexOut),
    totals: { units: sel.units.length, lessons: sel.lessons.length }, mark: await markOf(year, sel, firstRow(m)), gsCourses: gsCoursesOf(g), freeDays: freeDaysOf(f) });
}

/* POST /api/teacher/schoolyears/<2026-27>/delete {authKey, mark} – Passwort prüfen (Sperren wie bei der Anmeldung), Einheiten und Sitzungen des
   Schuljahres erneut bilden und ihren Stand mit dem der Sicherung vergleichen (409 changed – nichts gelöscht), dann in EINEM Batch nur sie samt
   Anhängen löschen; Dateien in R2, Live-Zustand, Planungsverlauf und Freischaltungen folgen über reset_queue (erste Runde hier, weitere über
   POST /api/teacher/reset/cleanup). → {year, deleted: {units, lessons}, pending} */
export async function routeSchoolYearDelete(c, raw) {
  await requireTeacher(c);
  const year = yearParam(raw);
  const body = await readJson(c.request, 4000);
  await checkTeacherPassword(c, body.authKey);
  if (typeof body.mark !== "string" || !body.mark) throw bad("Bitte zuerst die Sicherung dieses Schuljahres erstellen – erst danach lässt es sich löschen.");
  const db = c.db, sel = await selection(db, startOf(year), false), ids = idsOf(sel);
  if (body.mark !== (await markOf(year, sel, await markStmt(db, ids).first())))
    throw new HttpError(409, "changed", "Seit der Sicherung hat sich an den Einheiten oder Sitzungen des Schuljahres " + year.label + " etwas geändert (z. B. über Claude oder ein anderes Gerät). Es wurde nichts gelöscht – bitte die Sicherung neu erstellen.");
  // Podcasts der Unterrichtstage dieser Sitzungen (ohne Ausfall-Einträge – sie kommen im Podcast nicht vor)
  const days = JSON.stringify([...new Set(sel.lessons.filter((l) => !l.cancelled && isIsoDate(l.lesson_date)).map((l) => l.lesson_date))]);
  // ?1 = die Liste der jeweiligen Anweisung; bei zwei Listen wie im Stand ?1 = Einheiten, ?2 = Sitzungen
  const byLesson = (sql) => db.prepare(sql + IN1).bind(ids.lessons);
  const res = await db.batch([
    db.prepare("SELECT (SELECT COUNT(*) FROM units WHERE id IN " + IN_U + ") AS u, (SELECT COUNT(*) FROM lessons WHERE id IN " + IN_L + ") AS l").bind(ids.units, ids.lessons),
    db.prepare("INSERT OR IGNORE INTO reset_queue(lesson_id, queued_at) SELECT value, ?2 FROM json_each(?1)").bind(ids.lessons, c.now),
    db.prepare("DELETE FROM slides WHERE file_id IN (SELECT id FROM files WHERE lesson_id IN " + IN1 + ")").bind(ids.lessons),
    byLesson("DELETE FROM files WHERE lesson_id IN "),
    byLesson("DELETE FROM fb_sheets WHERE lesson_id IN "),
    byLesson("DELETE FROM fb_drafts WHERE lesson_id IN "),
    byLesson("DELETE FROM substitutes WHERE lesson_id IN "),
    // Freigabe-Links für Kolleg:innen (Nachtrag 51) zu diesen Einheiten und Sitzungen
    db.prepare("DELETE FROM colleague_links WHERE (scope='unit' AND target IN " + IN_U + ") OR (scope='lesson' AND target IN " + IN_L + ")").bind(ids.units, ids.lessons),
    // ein Podcast gilt für den ganzen Unterrichtstag aller Lerngruppen: er geht nur, wenn an seinem Tag danach keine Sitzung mehr liegt (z. B. bleibt der Podcast
    // für morgen, wenn eine Einheit aus 2025/26 nach den Sommerferien weiterläuft und morgen auch Sitzungen aus 2026/27 anderer Klassen liegen) – die Anweisung
    // steht vor dem Löschen der Sitzungen, „bleibt“ heißt also: nicht unter den Kennungen dieses Schuljahres (?2)
    db.prepare("DELETE FROM podcasts WHERE day IN " + IN1 + " AND NOT EXISTS (SELECT 1 FROM lessons x WHERE x.lesson_date=podcasts.day AND x.cancelled=0 AND x.id NOT IN " + IN2 + ") RETURNING r2_key")
      .bind(days, ids.lessons),
    byLesson("DELETE FROM lessons WHERE id IN "),
    db.prepare("DELETE FROM units WHERE id IN " + IN1).bind(ids.units),
  ]);
  const n = firstRow(res[0]) || {};
  const pending = await afterDelete(c, (res[8].results || []).map((x) => x.r2_key), FIRST_ROUND_CALLS);
  return json({ ok: true, year, deleted: { units: n.u || 0, lessons: n.l || 0 }, pending });
}
