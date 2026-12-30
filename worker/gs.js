// gs.js – Grundschule: Kurse der Jahrgänge 1–4 (Wunsch der Lehrkraft vom 12.11.2026). Ein Kurs hat einen Jahrgang, eine bis drei Klassen
// (a–c), ein Fach (Religion oder ein frei benanntes Fach mit optionaler Beschreibung für Claude) und ein Schuljahr. Einheiten und Sitzungen
// des Kurses haben das Fach „gs“ und als „Klasse“ die Kennung des Kurses (gs + 8 Hex); kurseigene Planungsgrundlagen haben sie als Fach.
// Planungsgrundlage eines Religionskurses: das Schulcurriculum Ev. Religion (Grundschule) des Jahrgangs; sonst die Grundlagen des Kurses.
import { HttpError, bad, json, readJson, randomId, generateCode } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { basisText, basePdfKey, rangeText } from "./bases.js";
import { gsCoursesWith, gsSettings, entryById, blankEntry, createStmts, saveStmts, dropEntryStmts, movedTo, weekStmts, yearLabel } from "./classes.js";
import { GS_SUBJECT, isGsCourseId, normalizeGsCourse, gsCourseShort, gsCourseLabel, gsGradeText, berlinToday, fmtDay } from "../public/shared.js";
import { normalizeCourseSettings, cancelBase, planCancellation, planUndated, keptUids, keepLeft, normalizeParams, storeParams, freeDayOn, freeScopeText, lessonBegun } from "../public/planning.js";
import { loadCalendar } from "./freedays.js";
import { getLesson } from "./lessons.js";
import { getUnit, linkedLessons, reviseData, addRevise, setKeep, splitCompetences, unitFull, paramsOf, spreadParams, fromLessons, rowsForTrash, trashFailed } from "./units.js";
import { howFrom, markLive, answersOf, planTrash, cancelItems, keepWith, askHow } from "./ausfall.js";
import { liveNow, trashForCancel, unitGuard } from "./trash.js";
import { wantedGsSections, missingForGs } from "../public/bases-detect.js";

const parseJ = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
const GS_GONE = "Diesen Grundschulkurs gibt es nicht (mehr).";

/* Zeile aus gs_courses → Kurs für Oberfläche, Prompts und Connector (Klassen geprüft, Bezeichnungen fertig) */
export function gsCourseOut(row) {
  if (!row) return null;
  const classes = [...new Set((Array.isArray(parseJ(row.classes, [])) ? parseJ(row.classes, []) : []).map(String).filter((x) => /^[abc]$/.test(x)))].sort();
  const c = { id: row.id, grade: Number(row.grade), classes: classes.length ? classes : ["a"], religion: !!row.religion,
    subjectName: row.religion ? "Religion" : String(row.subject_name || "Fach"), description: String(row.description || ""), schoolYear: row.school_year || null };
  return { ...c, label: gsCourseLabel(c), short: gsCourseShort(c), gradeText: gsGradeText(c) };
}
export const gsCourseStmt = (db, id) => db.prepare("SELECT * FROM gs_courses WHERE id=?1").bind(id);
export async function getGsCourse(db, id) {
  const r = isGsCourseId(id) ? await gsCourseStmt(db, id).first() : null;
  if (!r) throw new HttpError(404, "not_found", GS_GONE);
  return r;
}
/* alle Kurse: Map Kennung → gsCourseOut (Wochenkalender, Listen des Connectors, Sicherung) */
export async function gsCourseMap(db) {
  const r = await db.prepare("SELECT * FROM gs_courses").all();
  return new Map((r.results || []).map((x) => [x.id, gsCourseOut(x)]));
}

/* ---------- Routen ---------- */
// GET /api/teacher/gs/courses – zwei Anweisungen: Kurse mit Kurseinstellungen (ihr Eintrag, worker/classes.js), Zahl der Einheiten/Sitzungen je Kurs
export async function routeGsCourses(c) {
  await requireTeacher(c);
  const [cs, n] = await c.db.batch([
    gsCoursesWith(c.db),
    c.db.prepare("SELECT klass, SUM(u) AS units, SUM(l) AS lessons, SUM(r) AS revise FROM (" +
      "SELECT klass, 1 AS u, 0 AS l, CASE WHEN json_valid(revise) THEN COALESCE(json_extract(revise, '$.open'), 0) ELSE 0 END AS r FROM units WHERE subject='gs' " +
      "UNION ALL SELECT klass, 0, 1, 0 FROM lessons WHERE subject='gs' AND cancelled=0) GROUP BY klass"),
  ]);
  const counts = new Map((n.results || []).map((x) => [x.klass, x]));
  const courses = (cs.results || []).map((x) => {
    const k = counts.get(x.id) || {};
    return { ...gsCourseOut(x), settings: gsSettings(x, c.now), counts: { units: k.units || 0, lessons: k.lessons || 0 }, revise: k.revise || 0 };
  });
  return json({ ok: true, courses });
}
/* Kurs mit Eintrag, Stundenplan und Spiegel in einem Batch anlegen (auch für POST /api/teacher/courses) → {id, settings}. Ist die Kennung schon vergeben, bleibt der vorhandene Kurs
   samt Eintrag unverändert, und es gibt einen neuen Versuch */
export async function createGsCourse(c, body) {
  const s = newGsCourse(c.db, body, c.now).settings, weeks = await weekStmts(c.db, GS_SUBJECT, [s.weekdays], body.schoolWeek, c.now);
  for (let i = 0; i < 3; i++) {
    const { id, entry, stmt } = newGsCourse(c.db, body, c.now);
    entry.times[0].weekdays = s.weekdays;
    const [ins] = await c.db.batch([stmt, ...createStmts(c.db, [entry], c.now), ...weeks]);
    if ((ins.results || []).length) return { id, settings: { ...s, updatedAt: c.now } };
  }
  throw new Error("Keine freie Kurskennung gefunden");
}
/* Neuer Kurs mit seinem noch leeren Eintrag, geprüft, aber nicht gespeichert (auch für „Stundenplan ändern“, timetable.js) → {id, course, settings: {weekdays, classSize}, entry, stmt} */
export function newGsCourse(db, body, now) {
  let course, settings;
  try { course = normalizeGsCourse(body); settings = normalizeCourseSettings(body, { requireTime: true }); } catch (e) { throw bad(e.message); }
  const year = course.schoolYear || yearLabel(now), id = "gs" + randomId(4);
  return { id, course, settings, entry: { ...blankEntry(GS_SUBJECT, id, year, id), size: settings.classSize },
    stmt: db.prepare("INSERT INTO gs_courses(id, grade, classes, religion, subject_name, description, school_year, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8) ON CONFLICT(id) DO NOTHING RETURNING id")
      .bind(id, course.grade, JSON.stringify(course.classes), course.religion ? 1 : 0, course.subjectName, course.description, year, now) };
}
export async function routeGsCourseCreate(c) {
  await requireTeacher(c);
  const { id, settings } = await createGsCourse(c, await readJson(c.request, 40000));
  return json({ ok: true, course: gsCourseOut(await getGsCourse(c.db, id)), settings });
}
export async function routeGsCourseGet(c, id) {
  await requireTeacher(c);
  const row = await gsCoursesWith(c.db, id).first();
  if (!row) throw new HttpError(404, "not_found", GS_GONE);
  return json({ ok: true, course: gsCourseOut(row), settings: gsSettings(row, c.now) });
}
/* Felder des Kurses ändern (Jahrgang, Klassen, Fach, Beschreibung, Schuljahr) – nur die übergebenen; ohne eines davon keine Anweisung → {stmts, year}. Wechselt das Schuljahr, zieht der
   Aufrufer den Eintrag im selben Batch mit (movedTo) */
export async function gsCoursePatch(db, id, body, now) {
  const cur = gsCourseOut(await getGsCourse(db, id));
  if (!["grade", "classes", "religion", "subjectName", "description", "schoolYear"].some((k) => body && body[k] !== undefined)) return { stmts: [], year: cur.schoolYear };
  let n;
  try { n = normalizeGsCourse(body, { partial: true, current: cur }); } catch (e) { throw bad(e.message); }
  const year = n.schoolYear || cur.schoolYear;
  return { year, stmts: [db.prepare("UPDATE gs_courses SET grade=?2, classes=?3, religion=?4, subject_name=?5, description=?6, school_year=?7, updated_at=?8 WHERE id=?1")
    .bind(id, n.grade, JSON.stringify(n.classes), n.religion ? 1 : 0, n.subjectName, n.description, year, now)] };
}
export async function routeGsCoursePatch(c, id) {
  await requireTeacher(c);
  const { stmts, year } = await gsCoursePatch(c.db, id, await readJson(c.request, 20000), c.now), e = await entryById(c.db, id);
  if (e && e.year !== year) stmts.push(...saveStmts(c.db, [movedTo(e, year, c.now)], c.now));
  if (stmts.length) await c.db.batch(stmts);
  return json({ ok: true, course: gsCourseOut(await getGsCourse(c.db, id)) });
}
// DELETE: nur ohne Einheiten und Sitzungen; mit dem Kurs gehen sein Eintrag samt Stundenplan und seine eigenen Planungsgrundlagen (samt PDF)
export async function routeGsCourseDelete(c, id) {
  await requireTeacher(c);
  await deleteGsCourse(c, id);
  return json({ ok: true });
}
export async function deleteGsCourse(c, id) {
  await getGsCourse(c.db, id);
  const [n, b] = await c.db.batch([
    c.db.prepare("SELECT (SELECT COUNT(*) FROM units WHERE subject='gs' AND klass=?1) + (SELECT COUNT(*) FROM lessons WHERE subject='gs' AND klass=?1) AS n").bind(id),
    c.db.prepare("SELECT id FROM bases WHERE subject=?1").bind(id),
  ]);
  if (((n.results || [])[0] || {}).n) throw new HttpError(409, "has_content", "Zu diesem Kurs gibt es noch Unterrichtseinheiten oder Sitzungen. Bitte zuerst diese löschen.");
  const baseIds = (b.results || []).map((x) => x.id);
  await c.db.batch([
    c.db.prepare("DELETE FROM base_pages WHERE base_id IN (SELECT id FROM bases WHERE subject=?1)").bind(id),
    c.db.prepare("DELETE FROM bases WHERE subject=?1").bind(id),
    c.db.prepare("DELETE FROM gs_courses WHERE id=?1").bind(id),
    ...dropEntryStmts(c.db, { subject: GS_SUBJECT, group: id, id }, c.now),
  ]);
  if (baseIds.length) await c.env.FILES.delete(baseIds.map(basePdfKey));
}

/* ---------- Planungsgrundlagen eines Grundschulkurses ----------
 * Religion: das Schulcurriculum Ev. Religion (Grundschule) mit den Seiten des Jahrgangs, dazu die kurseigenen Grundlagen; anderes Fach: nur die
 * kurseigenen (Curriculum nach Jahrgang, sonst das ganze Dokument). course = gsCourseOut. Form wie planningBasis (rules/gradeNote leer). */
export async function planningBasisGs(db, course, maxChars = 180000) {
  const r = course.religion
    ? await db.prepare("SELECT * FROM bases WHERE (subject='evrel' AND kind='gs-curriculum') OR subject=?1 ORDER BY kind, created_at").bind(course.id).all()
    : await db.prepare("SELECT * FROM bases WHERE subject=?1 ORDER BY kind, created_at").bind(course.id).all();
  const bases = r.results || [], grade = String(course.grade), docs = [];
  for (const b of bases) {
    const want = b.kind === "gs-curriculum" ? wantedGsSections(b, grade)
      : Array.from({ length: b.pages || 0 }, (_, i) => ({ n: i + 1, part: "alle" }));
    if (want.length) docs.push({ base: b, want });
  }
  const { truncated, text } = await basisText(db, docs, maxChars);
  return {
    rules: "", gradeNote: "", complete: null,
    docs: docs.map((d) => ({ id: d.base.id, title: d.base.title, kind: d.base.kind, pages: rangeText([...new Set(d.want.map((w) => w.n))]), pdf: !!d.base.pdf_size })),
    missing: missingForGs(bases, course), truncated, text, description: course.description || "",
  };
}
/* ---------- Eine Sitzung fällt aus (Grundschule: Anforderung 9 der Lehrkraft; seit dem Umbau 3.H4 beide Schulen und immer mit Rückfrage, docs/umbau/DATENMODELL.md 7) ----------
 * how = Antwort der Lehrkraft: „shift“ – sie und alle folgenden Stunden rücken auf die nächsten freien Termine (was hinter das Ende rutscht, bleibt ohne Datum in der Einheit); „undated“ –
 * nur sie verliert ihren Termin; „trash“ – sie kommt mit Material und Zeile in den Papierkorb. Verschobene Sitzungen behalten Kennung, Material, Verlaufsplan und Zeile – nur Datum, Beginn
 * und Dauer wandern. Den ausgefallenen Termin hält params.cancelled fest. Nur in der Grundschule entsteht dazu – bei jeder Antwort – ein Ausfall-Eintrag (cancelled=1); er bekommt den Elternlink
 * der Sitzung, damit Eltern mit dem schon verteilten Link sehen, dass der Unterricht nicht stattfinden konnte. */
async function cancelContext(c, id) {
  const X = await getLesson(c.db, id), gs = X.subject === GS_SUBJECT;
  if (X.cancelled) throw new HttpError(400, "already_cancelled", "Diese Sitzung ist bereits ausgefallen.");
  if (!X.unit_id || !X.unit_row) throw new HttpError(400, "no_unit", "Diese Sitzung gehört zu keiner Einheit – bitte das Datum von Hand ändern.");
  if (!X.lesson_date) throw new HttpError(400, "no_date", "Diese Sitzung hat keinen Termin.");
  if (!gs && (await liveNow(c, X.id, berlinToday(c.now)))) throw new HttpError(409, "live", "In dieser Sitzung läuft gerade die Live-Präsentation. Bitte beenden Sie sie zuerst.");
  const u = await getUnit(c.db, X.unit_id), stored = parseJ(u.rows, []);
  const [lessons, cal] = await Promise.all([linkedLessons(c.db, u.id, true), loadCalendar(c.db)]), rows = gs ? stored : fromLessons(stored, stored, lessons), rev = reviseData(u.revise), keep = keepLeft(keptUids(rev), rows);
  await markLive(c, u.subject, lessons.filter((l) => l.id !== X.id));
  // die Stunden rücken nur auf Tage, die für die Schule nicht unterrichtsfrei sind (Nachtrag 24); fehlt der Einheit Beginn oder Ende, gilt DATENMODELL 6 Nr. 3. Gespeichert wird beides nicht
  const args = { params: await spreadParams(c.db, u, paramsOf(u), rows, lessons, cal, c.now), rows, lessons, lessonId: X.id };
  try {
    const base = cancelBase(args), hits = [X.unit_row];
    let shift = null, held = null;
    try { shift = planCancellation({ ...args, now: c.now, keep }); } catch (e) { if (e && e.code === "already_held") held = e.message; else throw e; }
    return { X, gs, u, rev, keep, lessons, rows, hits, base, plans: { shift, held, undated: planUndated(rows, hits, base.byRow), trash: planTrash(rows, hits, base.byRow) } };
  } catch (e) { if (e && e.code) throw new HttpError(e.status || 400, e.code, e.message); throw e; }
}
/* Gibt es zu einer begonnenen Sitzung Ergebnisse der Schüler:innen (Umfragen, Sammlungen, Plenum einer Argumentationswippe)? Eine bloß freigeschaltete Wippe zählt nicht. Beendete stehen an der Sitzung, laufende in ihrem Live-Zustand. Sagt das Fenster vor der Wahl;
   mit „In den Papierkorb“ gehen sie mit und kommen beim Wiederherstellen zurück (trash.js) */
const filled = (raw) => { const v = parseJ(raw, null); return Array.isArray(v) ? v.length > 0 : !!v && typeof v === "object" && Object.values(v).some((x) => (Array.isArray(x) ? x.length > 0 : !!x && typeof x === "object" && Object.keys(x).length > 0)); };
async function hasResults(c, X) {
  if (X.subject === GS_SUBJECT || !lessonBegun({ date: X.lesson_date, time: X.start_time || null }, c.now)) return false;
  if ([X.polls, X.collects].some(filled)) return true;
  const ask = async (path) => { try { const r = await c.env.LIVE.get(c.env.LIVE.idFromName(X.id)).fetch("https://live/" + path); return r.ok ? await r.json() : {}; } catch { return {}; } };
  const [p, k, w] = await Promise.all([ask("polls"), ask("collects"), ask("plenums")]);
  if ((Array.isArray(w.plenums) ? w.plenums : []).some((x) => x && (x.args > 0 || x.voters > 0))) return true;
  return [...(Array.isArray(p.polls) ? p.polls : []), ...(Array.isArray(k.collects) ? k.collects : [])].some((x) => Number(x && x.total) > 0);
}
/* POST /api/teacher/lessons/<id>/cancel – {dryRun: true} → {plan: Vorschau zum Verschieben (null, wenn das nicht geht), version, lessons, answers: {shift, undated, trash}, results} (answersOf);
   {version, how} → ausführen (ein Batch, an die Version gebunden). Ohne how: 409 ask_how mit denselben Angaben, nichts gespeichert */
export async function routeLessonCancel(c, id) {
  await requireTeacher(c);
  const body = await readJson(c.request, 4000), how = howFrom(body.how);
  const x = await cancelContext(c, id), { X, gs, u, rev, keep, lessons, rows: oldRows, base, plans } = x;
  if (how === "shift" && !plans.shift) throw new HttpError(409, "already_held", plans.held);
  if (body.dryRun || !how) {
    const view = { ...(await answersOf(c, u, { ...x, byRow: base.byRow, cancelled: { date: X.lesson_date, time: X.start_time || null, minutes: X.duration_min ?? null } })), results: await hasResults(c, X) };
    if (!body.dryRun) throw askHow(view);
    return json({ ok: true, ...view });
  }
  if (body.version !== u.version) throw new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen geändert – die Vorschau wird neu geladen.", { version: u.version });
  const plan = plans[how], v = u.version, cid = randomId(4), P = gs ? randomId(8) : null, byRow = base.byRow, s = base.s;
  // Zeilen, deren Termin sich ändern kann: beim Verschieben sie und alle folgenden, sonst nur ihre
  const touched = how === "shift" ? plan.rows.slice(s) : how === "undated" ? [plan.rows[s]] : [];
  const moved = touched.map((r) => ({ r, l: byRow.get(r.uid) })).filter((y) => y.l).map(({ r, l }) => ({ id: l.id, d: r.date || null, t: r.time || null, m: r.minutes ?? null }));
  const [item] = cancelItems({ c, how, hits: x.hits, rows: oldRows, next: plan.rows, byRow, lengths: plan.lengthChanges, extra: { id: cid, date: X.lesson_date, time: X.start_time || null, minutes: X.duration_min ?? null, lessonId: X.id, placeholderId: P } });
  // slot: der ausgefallene Termin laut Stundenplan (wie in params.cancelled); prevOpen: war der rote Kasten vorher offen? (rückgängig stellt ihn so her). Rückgängig gibt es nur in der Grundschule
  // und nicht nach „In den Papierkorb“
  const undo = !gs || how === "trash" ? null : { id: cid, version: v + 1, rows: touched.map(({ uid }) => { const r = oldRows.find((y) => y.uid === uid); return { uid, date: r.date || null, time: r.time || null, minutes: r.minutes ?? null }; }),
    lessons: moved.map((m) => { const l = lessons.find((y) => y.id === m.id); return { id: l.id, d: l.date || null, t: l.time || null, m: l.minutes ?? null }; }),
    lessonId: X.id, placeholderId: P, slot: base.slot, prevOpen: !!(rev && rev.open) };
  const revise = setKeep(addRevise(rev, item, plan.rows.filter((r) => !r.date).map((r) => r.uid), undo), keepWith(keep, how, how === "undated" ? x.hits : [], plan.rows)), cols = how === "trash" ? splitCompetences(u, plan.rows) : { rows: plan.rows, competences: u.competences ?? null };
  /* Elternlink: Hash und versiegelter Link wandern innerhalb des Batches von der Sitzung zum Ausfall-Eintrag – gelesen in der Datenbank, nie vorab
     gebunden, damit ein gleichzeitiges „Link erneuern“ nicht verloren geht und ein widerrufener Link nicht wieder gilt (Abschlussprüfung F02).
     Der eindeutige Index auf parent_hash lässt denselben Hash nie zweimal zu: erst „~“ davor (markX), dann in den Ausfall-Eintrag kopieren,
     dann bei der Sitzung leeren – bzw. zurücksetzen, falls der Ausfall-Eintrag nicht angelegt wurde (settleX). */
  const markX = (ver) => c.db.prepare("UPDATE lessons SET parent_hash='~'||parent_hash WHERE id=?1 AND parent_hash IS NOT NULL AND EXISTS(SELECT 1 FROM units WHERE id=?2 AND version=?3)").bind(X.id, u.id, ver);
  const G = "EXISTS(SELECT 1 FROM units WHERE id=?8 AND version=?9)", FROM_X = " FROM lessons x WHERE x.id=?10 AND substr(x.parent_hash,1,1)='~')";
  const insertP = (code, guardVer) => c.db.prepare("INSERT INTO lessons(id, subject, klass, title, topic, duration_min, lesson_date, start_time, ideas, homework, code, unit_id, unit_row, cancelled, parent_hash, parent_sealed, created_at, updated_at, course_id) " +
    "SELECT ?1, 'gs', ?2, 'Unterricht ausgefallen', ?3, ?4, ?5, ?6, '', '', ?7, ?8, NULL, 1, (SELECT substr(x.parent_hash,2)" + FROM_X + ", (SELECT x.parent_sealed" + FROM_X + ", ?11, ?11, ?2 WHERE " + G + " ON CONFLICT(code) DO NOTHING RETURNING id")
    .bind(P, X.klass, X.topic || "", X.duration_min ?? null, X.lesson_date, X.start_time || null, code, u.id, guardVer, X.id, c.now);
  const settleX = () => c.db.prepare("UPDATE lessons SET parent_hash=CASE WHEN EXISTS(SELECT 1 FROM lessons p WHERE p.id=?2) THEN NULL ELSE substr(parent_hash,2) END, " +
    "parent_sealed=CASE WHEN EXISTS(SELECT 1 FROM lessons p WHERE p.id=?2) THEN NULL ELSE parent_sealed END WHERE id=?1 AND substr(parent_hash,1,1)='~'").bind(X.id, P);
  const place = (ver) => (gs ? [markX(ver), insertP(generateCode(), ver), settleX()] : []);
  const store = c.db.prepare("UPDATE units SET params=?3, rows=?4, revise=?5, version=version+1, updated_at=?6, source='lehrkraft', competences=?7 WHERE id=?1 AND version=?2 RETURNING version")
    // in den Rahmendaten ändern sich nur die Ausfälle: base.params enthält auch den Kalender und den Stundenplan, wie er gerade zählt (paramsOf)
    .bind(u.id, v, JSON.stringify({ ...storeParams(parseJ(u.params, {})), cancelled: base.params.cancelled }), JSON.stringify(cols.rows), JSON.stringify(revise), c.now, cols.competences);
  const conflict = () => new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen geändert – die Vorschau wird neu geladen.");
  if (how === "trash") await intoTrash(c, { x, place: () => place(v), P, store, conflict });
  else {
    const res = await c.db.batch([...place(v),
      c.db.prepare("UPDATE lessons SET lesson_date=(SELECT json_extract(value,'$.d') FROM json_each(?1) WHERE json_extract(value,'$.id')=lessons.id), " +
        "start_time=(SELECT json_extract(value,'$.t') FROM json_each(?1) WHERE json_extract(value,'$.id')=lessons.id), " +
        "duration_min=COALESCE((SELECT json_extract(value,'$.m') FROM json_each(?1) WHERE json_extract(value,'$.id')=lessons.id), duration_min), updated_at=?2 " +
        "WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(?1)) AND cancelled=0 AND EXISTS(SELECT 1 FROM units WHERE id=?3 AND version=?4)").bind(JSON.stringify(moved), c.now, u.id, v), store]);
    if (!(res[res.length - 1].results || []).length) throw conflict();
    // Sitzungscode zufällig schon vergeben (praktisch nie): Ausfall-Eintrag mit neuem Code nachtragen – an die neue Version gebunden
    for (let i = 0; gs && i < 6 && !(res[1].results || []).length; i++) res[1] = (await c.db.batch(place(v + 1)))[1];
  }
  return json({ ok: true, how, lost: !!item.lost, placeholderId: P, moves: plan.moves || [], undated: revise.undated, unit: await unitFull(c.db, await getUnit(c.db, u.id), null, c.now) });
}
/* „In den Papierkorb“: alles in EINEM Batch, ganz oder gar nicht. Zuerst die Bedingung (Version der Einheit; an der Sitzung ist nichts anders als im Schnappschuss), dann wandert der Elternlink
   zum Ausfall-Eintrag (Grundschule), danach geht die Sitzung in den Papierkorb. Kommt kein Ausfall-Eintrag zustande (Sitzungscode vergeben), gilt nichts davon, und es geht noch einmal los */
async function intoTrash(c, { x: { u, gs, rows, hits, base }, place, P, store, conflict }) {
  const trash = await trashForCancel(c, rowsForTrash(u, rows, hits, base.byRow), { noLink: gs });
  const entry = () => c.db.prepare("SELECT json(CASE WHEN EXISTS(SELECT 1 FROM lessons WHERE id=?1) THEN '1' ELSE '-' END) AS ok").bind(P);
  for (let i = 0; ; i++) {
    try { await c.db.batch([unitGuard(c.db, u.id, u.version), trash.guard, ...place(), ...(gs ? [entry()] : []), ...trash.stmts, store]); return; }
    catch (e) {
      const same = !!(await c.db.prepare("SELECT 1 AS x FROM units WHERE id=?1 AND version=?2").bind(u.id, u.version).first());
      if (gs && same && i < 6 && (await trash.holds()) && /malformed JSON/i.test(String(e && e.message))) continue;
      const err = await trashFailed(trash, e);
      throw same ? err : conflict();
    }
  }
}
// POST /api/teacher/units/<id>/cancel/undo – {undoId}: nur, solange die Einheit seit der Krankmeldung nicht geändert wurde
export async function routeCancelUndo(c, id) {
  await requireTeacher(c);
  const body = await readJson(c.request, 2000);
  const u = await getUnit(c.db, id), rev = reviseData(u.revise), undo = rev && rev.undo;
  const STALE = "Seit der Krankmeldung wurde die Einheit geändert – bitte die Termine von Hand anpassen.";
  if (!undo || undo.id !== body.undoId || undo.version !== u.version) throw new HttpError(409, "undo_stale", STALE);
  const [lessons, { freeDays }] = await Promise.all([linkedLessons(c.db, u.id, true), loadCalendar(c.db)]);
  const params = normalizeParams(parseJ(u.params, {})), list = params.cancelled || [], slot = undo.slot || {};
  // der ausgefallene Termin: genau dieser (Tag und Uhrzeit), sonst der letzte Ausfall desselben Tages
  let k = list.findIndex((x) => x.date === slot.date && (x.time || null) === (slot.time || null));
  if (k < 0) k = list.map((x) => x.date).lastIndexOf(slot.date);
  const cancelled = list.filter((_, i) => i !== k);
  const p2 = { ...params }; delete p2.cancelled; if (cancelled.length) p2.cancelled = cancelled;
  const snap = new Map((undo.rows || []).map((r) => [r.uid, r]));
  const rows = parseJ(u.rows, []).map((r) => (snap.has(r.uid) ? { ...r, date: snap.get(r.uid).date, time: snap.get(r.uid).time, minutes: snap.get(r.uid).minutes } : r));
  const items = rev.items.filter((x) => x.id !== undo.id);
  // der rote Kasten wie vor dieser Krankmeldung (ältere Schnappschüsse ohne prevOpen: offen)
  const keep = keepLeft(keptUids(rev), rows), undated = rows.filter((r) => !r.date).map((r) => r.uid);   // Stunden, die nach früheren Ausfällen ohne Termin bleiben sollen, bleiben es
  const revise = items.length || keep.length ? setKeep({ ...rev, open: !!items.length && (typeof undo.prevOpen === "boolean" ? undo.prevOpen : true), items, undated, undo: null }, keep) : null;
  const G = "EXISTS(SELECT 1 FROM units WHERE id=?2 AND version=?3)";
  /* Termine der Sitzungen wie vor der Krankmeldung: die damals verschobenen genau aus ihrem Schnappschuss (wie bisher), Sitzungen, die erst danach
     für eine der verschobenen Zeilen angelegt wurden, aus ihrer Zeile (Abschlussprüfung F05); Sitzungen früherer Stunden bleiben unberührt */
  const snapL = new Map((undo.lessons || []).map((x) => [x.id, x]));
  const back = lessons.filter((l) => !l.cancelled && l.row && snap.has(l.row)).map((l) => {
    const r = snap.get(l.row);
    return snapL.get(l.id) || { id: l.id, d: r.date || null, t: r.time || null, m: r.minutes ?? null };
  });
  /* unterrichtsfreie Tage (Nachtrag 24): Ist ein Tag, auf den eine Stunde zurückkäme (heute oder später), seit der Krankmeldung für die Grundschule
     unterrichtsfrei geworden (z. B. ohne Rückfrage eingetragen, weil dort gerade keine Stunde lag), legt „rückgängig“ nichts dorthin zurück */
  const today = berlinToday(c.now);
  const freeHit = [...back.map((x) => x.d), ...rows.filter((r) => snap.has(r.uid)).map((r) => r.date)].filter((d) => d && d >= today).sort().find((d) => freeDayOn(d, freeDays, "gs"));
  if (freeHit) {
    const f = freeDayOn(freeHit, freeDays, "gs");
    throw new HttpError(409, "free_day", "Am " + fmtDay(freeHit) + " ist inzwischen unterrichtsfrei (" + f.label + ", " + freeScopeText(f.scope) + ") – die Krankmeldung lässt sich deshalb nicht mehr " +
      "rückgängig machen. Bitte die Termine von Hand anpassen.");
  }
  // Elternlink zurück zur Sitzung wie bei der Krankmeldung: der jetzige Hash des Ausfall-Eintrags (auch nach „Link erneuern“), in der Datenbank gelesen
  const res = await c.db.batch([
    c.db.prepare("UPDATE lessons SET parent_hash='~'||parent_hash WHERE id=?1 AND cancelled=1 AND parent_hash IS NOT NULL AND " + G).bind(undo.placeholderId, u.id, u.version),
    c.db.prepare("UPDATE lessons SET parent_hash=(SELECT substr(p.parent_hash,2) FROM lessons p WHERE p.id=?4), parent_sealed=(SELECT p.parent_sealed FROM lessons p WHERE p.id=?4) " +
      "WHERE id=?1 AND cancelled=0 AND EXISTS(SELECT 1 FROM lessons p WHERE p.id=?4 AND substr(p.parent_hash,1,1)='~') AND " + G).bind(undo.lessonId, u.id, u.version, undo.placeholderId),
    // Planungsverlauf eines Ausfall-Eintrags geht mit ihm (der Connector schreibt dort nichts mehr – ältere Zeilen blieben sonst verwaist, F22)
    c.db.prepare("DELETE FROM chat WHERE lesson_id=?1 AND EXISTS(SELECT 1 FROM lessons p WHERE p.id=?1 AND p.cancelled=1) AND " + G).bind(undo.placeholderId, u.id, u.version),
    c.db.prepare("DELETE FROM lessons WHERE id=?1 AND cancelled=1 AND " + G).bind(undo.placeholderId, u.id, u.version),
    c.db.prepare("UPDATE lessons SET lesson_date=(SELECT json_extract(value,'$.d') FROM json_each(?1) WHERE json_extract(value,'$.id')=lessons.id), " +
      "start_time=(SELECT json_extract(value,'$.t') FROM json_each(?1) WHERE json_extract(value,'$.id')=lessons.id), " +
      "duration_min=COALESCE((SELECT json_extract(value,'$.m') FROM json_each(?1) WHERE json_extract(value,'$.id')=lessons.id), duration_min), updated_at=?4 " +
      "WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(?1)) AND cancelled=0 AND " + G).bind(JSON.stringify(back), u.id, u.version, c.now),
    c.db.prepare("UPDATE units SET params=?3, rows=?4, revise=?5, version=version+1, updated_at=?6, source='lehrkraft' WHERE id=?1 AND version=?2 RETURNING version")
      .bind(u.id, u.version, JSON.stringify(storeParams(p2)), JSON.stringify(rows), revise ? JSON.stringify(revise) : null, c.now),
  ]);
  if (!(res[res.length - 1].results || []).length) throw new HttpError(409, "undo_stale", STALE);
  return json({ ok: true, unit: await unitFull(c.db, await getUnit(c.db, u.id)) });
}
export { GS_SUBJECT };
