// units.js – Unterrichtseinheiten: Rahmendaten (Stundenplan, Zeitraum, Klausur, Ferien) → Termine, Plan (Leupold-Schema) und Ablauf
// (Zeilen: Stundenfrage, grober Ablauf, Lernschritt, Datum). Die Planung macht Claude in claude.ai über den Connector; die Lehrkraft prüft
// und bearbeitet hier. Erst eine festgelegte Einheit erzeugt die Sitzungen (je Zeile eine Sitzung mit Datum).
import { HttpError, bad, json, readJson, randomId, generateCode, cleanLine, isId, isObj } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { createLessonsBulk, lessonOut } from "./lessons.js";
import { loadSubjectConfigs } from "./bases.js";
import { loadCompetences } from "./competences.js";
import { courseRef } from "./courses.js";
import { getCourse, entryById, entryForNew, ensureStmts, courseIdSql, courseEntry, timesForUnit, spanOf, blankEntry, yearLabel, weekStmts, withWeekAnswer, ENTRIES, entriesOf } from "./classes.js";
import { gsCourseOut } from "./gs.js";
import { isPlannedText, shareTextOf } from "../public/sharelib.js";
import { isValidSubject, isValidClass, classAllowed, subjectName, classShort, GS_SUBJECT, greetingText, fmtDay, isIsoDate, berlinToday, addDays, groupKeyOf, courseGroupClasses, klassForNewUnit, schoolYearOf, schoolYearInfo, courseGroupLabel } from "../public/shared.js";
import { normalizeParams, computeSlots, normalizePlan, normalizeRows, normalizeCompetence, assignDates, keepStarts, slotLeft, redistribute, withStarts, lessonSlots, repackFuture, slotsAfterEnd, occupy, storeParams, withCalendar, hasTimes,
  timesOf, timesUntil, timesToParams, setTimesFrom, sameTimes, freeDateError, normalizeWeekdays, continueTimes, endOf, unitPeriod, besideOn, rowChanges, reviseItems, revisePending, undatedOf, usesWeeks, schoolOf, TIMES_MAX, CANCEL_HOW, keptUids, keepLeft, keepAfter } from "../public/planning.js";
import { applicableList, cleanKompetenz, upperListApplies, NO_LIST_TEACHER } from "../public/competences.js";
import { loadCalendar, calendarStmt, calendarOf, whoOf } from "./freedays.js";
import { howFrom, breakHits, datesOfLessons, breakPlans, answersOf, askHow, cancelItems, keepWith } from "./ausfall.js";
import { trashForCancel, unitGuard } from "./trash.js";

const newUid = () => randomId(4);
const parseJ = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
/* units.revise, Hinweis „Einheit überarbeiten“ (docs/umbau/DATENMODELL.md 9): {v, open, items: [{id, date, time, minutes, lessonId, placeholderId, title, at, lengths}], undated: [uid],
   undo: {id, version, rows, lessons, lessonId, placeholderId, slot (Termin laut Stundenplan wie in params.cancelled), prevOpen} | null, keep?: [uid]}. Einträge ohne kind sind Ausfälle mit der Antwort
   der Lehrkraft (how: shift | undated | trash, lost: verschoben, aber ohne freien Termin; am Gymnasium ohne placeholderId), "free"
   unterrichtsfreie Tage (freedays.js), "plan" ein neuer Stundenplan (timetable.js): {id, kind, date: gültig ab, moved, pending, trashed?, at, lengths}. done = erledigt, zählt nicht mehr mit.
   keep = Stunden, die nach einem Ausfall ohne Termin bleiben sollen (DATENMODELL 7) – der Schlüssel nur, wenn es welche gibt; er gilt auch, wenn der Hinweis geschlossen ist.
   Nach außen nie der Schnappschuss – nur, ob er noch gilt. */
export const reviseData = (raw) => {
  const r = parseJ(raw, null);
  if (!r || typeof r !== "object") return null;
  return { v: 1, open: !!r.open, items: Array.isArray(r.items) ? r.items.slice(-30) : [], undated: Array.isArray(r.undated) ? r.undated.filter((x) => typeof x === "string") : [],
    undo: r.undo && typeof r.undo === "object" ? r.undo : null, ...(Array.isArray(r.keep) && r.keep.some((x) => typeof x === "string") ? { keep: r.keep.filter((x) => typeof x === "string") } : {}) };
};
/* ---------- Der Hinweis ändert sich nur hier (rein; r = reviseData(…) oder null) ----------
 * Erledigtes kehrt nicht zurück: Beim Schließen wird ein Eintrag, dessen Verschieben noch ausstand, erledigt; kommt nach dem Schließen ein neuer dazu, sind es alle vorhandenen */
const NO_REVISE = { v: 1, open: false, items: [], undated: [], undo: null };
const doneItem = ({ pending, ...x }) => ({ ...x, done: true });
export const closeRevise = (r, undated = r.undated) => ({ ...r, open: false, items: r.items.map((x) => (x.pending ? doneItem(x) : x)), undated, undo: null });
export const addRevise = (r, item, undated, undo = null) => { const b = r || NO_REVISE; return { ...b, open: true, items: [...(b.open ? b.items : b.items.map(doneItem)), ...[item].flat()].slice(-30), undated, undo }; };   // item: einer oder mehrere
export const setKeep = (r, list) => { const { keep, ...b } = r || NO_REVISE; return list.length ? { ...b, keep: list } : b; };
/* … nachdem sich die Zeilen geändert haben: Eine Stunde aus keep, die wieder ein Datum hat oder nicht mehr da ist, fällt heraus. before = Zeilen davor, wenn die Lehrkraft sie in der Tabelle geändert
   hat (ein Tausch gibt den Platz ohne Termin weiter, keepAfter). raw = Spalte revise → neue Spalte oder undefined (nichts zu ändern) */
export function reviseRows(raw, rows, before = null) {
  const rev = reviseData(raw), keep = keptUids(rev), next = !keep.length ? keep : before ? keepAfter(keep, before, rows) : keepLeft(keep, rows);
  return next.join() === keep.join() ? undefined : JSON.stringify(setKeep(rev, next));
}
/* dasselbe für die Felder, die gleich gespeichert werden (fields.revise, wenn sich der Hinweis ohnehin ändert) → fields */
function keepFields(u, fields, rows, before = null) {
  const revise = reviseRows(fields.revise !== undefined ? fields.revise : u.revise, rows, before);
  return revise === undefined ? fields : Object.assign(fields, { revise });
}
/* Neuer Stundenplan ab from: item = sein Eintrag; er ersetzt die mit demselben oder einem späteren Tag. Ohne item (die Sitzungen liegen richtig) entfallen von diesen nur die, deren
   Verschieben noch aussteht; bleibt keiner übrig, der nicht erledigt ist, schließt sich der Hinweis */
export function planRevise(r, from, item, undated) {
  const b = r || NO_REVISE, items = b.items.filter((x) => !(x.kind === "plan" && x.date >= from && (item || x.pending)));
  if (item) return addRevise({ ...b, items }, item, undated);
  return b.open && !items.some((x) => !x.done) ? closeRevise({ ...b, items }, undated) : { ...b, items, undated, undo: null };
}
/* „Sitzungen jetzt verschieben“ bzw. „Termine neu verteilen“: Von den Einträgen, deren Verschieben noch aussteht, bleibt der älteste, jetzt mit dem Ergebnis */
export const pendingPlan = (r) => reviseItems(r, "plan").filter((x) => x.pending).reduce((a, b) => (!a || b.date < a.date ? b : a), null);
export function settleRevise(r, { moved, lengthChanges }, undated) {
  const first = pendingPlan(r), lengths = lengthChanges.map(({ uid, n, from, to }) => ({ uid, n, from, to }));
  return { ...r, items: r.items.filter((x) => x === first || !(x.kind === "plan" && x.pending)).map((x) => { if (x !== first) return x; const { pending, ...y } = x; return { ...y, moved, lengths }; }), undated, undo: null };
}
const undatedUids = (rows) => rows.filter((r) => !r.date).map((r) => r.uid);
export const reviseOut = (u) => {
  const r = reviseData(u.revise);
  if (!r) return null;
  // Nummern der Stunden mit anderer Länge, wie sie jetzt heißen: Nach „In den Papierkorb“ rücken die folgenden auf; eine, die es nicht mehr gibt, fällt weg
  const nr = typeof u.rows === "string" ? new Map(parseJ(u.rows, []).map((x, i) => [x && x.uid, i + 1])) : null;
  const sized = (list) => (!Array.isArray(list) ? [] : nr ? list.filter((g) => !g.uid || nr.has(g.uid)).map((g) => (g.uid ? { ...g, n: nr.get(g.uid) } : g)) : list);
  // kind "free": verschoben wegen unterrichtsfreier Tage (Nachtrag 24) – mit Bezeichnung, Zeitraum und Schule; "plan": neuer Stundenplan; sonst ein Ausfall mit der Antwort der Lehrkraft (how)
  return { open: r.open, items: r.items.map((x) => ({ id: x.id, date: x.date || null, time: x.time || null, minutes: x.minutes ?? null, lessonId: x.lessonId || null, placeholderId: x.placeholderId || null,
    title: x.title || "", at: x.at ?? null, lengths: sized(x.lengths),
    ...(x.kind === "free" ? { kind: "free", label: String(x.label || ""), from: x.from || null, to: x.to || null, scope: x.scope || null } : x.kind === "plan" ? { kind: "plan", moved: Number(x.moved) || 0, pending: !!x.pending, ...(x.trashed ? { trashed: Number(x.trashed) || 0 } : {}) }
      : { ...(CANCEL_HOW.includes(x.how) ? { how: x.how } : {}), ...(x.lost ? { lost: true } : {}) }),
    ...(x.done ? { done: true } : {}) })),
    undated: r.undated, undoId: r.undo ? r.undo.id : null, canUndo: !!r.undo && r.undo.version === u.version, ...keptOut(r, u) };
};
const keptOut = (r, u) => { const keep = keptUids(r), list = typeof u.rows === "string" ? keepLeft(keep, parseJ(u.rows, [])) : keep; return list.length ? { keep: list } : {}; };
/* Rahmendaten einer Zeile aus units zum Rechnen und Ausliefern: die gespeicherten, dazu als before die früheren Stände
   ihres Stundenplans (units.times_before, Umbau 3.H2). before steht nie in params (storeParams beim Speichern). Ein Stand, der erst nach dem Ende und nach der letzten Stunde beginnt, gehört
   nicht dazu (DATENMODELL 4.3): Gespeichert kann er noch sein, wenn die letzte Stunde dahinter ihren Termin auf einem anderen Weg verlor (unterrichtsfrei, krank, Datum der Sitzung).
   days = Tage, die Stunden gerade bekommen: Bis dorthin zählen die Stände schon mit */
export function paramsOf(u, days = []) {
  const own = storeParams(typeof u.params === "string" ? parseJ(u.params, {}) : u.params || {}), before = parseJ(u.times_before, null), end = endOf(own);
  if (!Array.isArray(before) || !before.length) return own;
  if (!end || typeof u.rows !== "string") return { ...own, before };   // ohne Ende bleiben alle; Abfragen ohne rows rechnen nur im Zeitraum der Einheit
  const t = timesToParams(timesUntil(timesOf({ ...own, before }), lastDay(null, u.klass, end, [...parseJ(u.rows, []), ...days.map((date) => ({ date }))])));
  return { ...own, weekdays: t.weekdays, ...(t.before.length ? { before: t.before } : {}) };
}
/* … und mit dem Kalender ihrer Schule (loadCalendar in freedays.js: unterrichtsfreie Tage, A-/B-Wochen) – zum Rechnen */
export const paramsCal = (u, cal, days = []) => withCalendar(paramsOf(u, days), cal, u.subject);
/* Kompetenz je Stunde (units.competences: {uid: {bereich, text}}, Umbau 3.H2, docs/umbau/DATENMODELL.md 8.1). Nur diese beiden Funktionen kennen die Spalte: withCompetences legt sie als
   kompetenz an die Zeilen, splitCompetences trennt sie wieder ab → {rows, competences}. Nennt eine Zeile keine, bleibt die gespeicherte (ein noch offener Tab löscht nichts), null löscht
   sie; Einträge zu Zeilen, die es nicht mehr gibt, fallen weg. In der Grundschule gibt es keine */
export function withCompetences(u) {
  const rows = parseJ(u.rows, []), all = u.subject === GS_SUBJECT ? null : parseJ(u.competences, null);
  return isObj(all) ? rows.map((r) => { const k = normalizeCompetence(all[r && r.uid]); return k ? { ...r, kompetenz: k } : r; }) : rows;
}
export function splitCompetences(u, rows) {
  const old = parseJ(u.competences, null) || {}, next = {};
  const out = rows.map(({ kompetenz, ...r }) => { const k = normalizeCompetence(kompetenz === undefined ? old[r.uid] : kompetenz); if (k && u.subject !== GS_SUBJECT) next[r.uid] = k; return r; });
  return { rows: out, competences: Object.keys(next).length ? JSON.stringify(next) : null };
}
/* Felder zum Speichern der Zeilen einer Einheit (saveUnit) */
function rowFields(u, rows) {
  const x = splitCompetences(u, rows);
  return { rows: JSON.stringify(x.rows), ...(x.competences === (u.competences ?? null) ? {} : { competences: x.competences }) };
}
/* Die für eine Einheit geltenden Kompetenzbereiche (E40; Grundschule: keine) */
export async function unitCompetences(db, u) {
  return u.subject === GS_SUBJECT ? [] : applicableList((await loadCompetences(db, u.subject)).lists, u.klass);
}
const storedCompetences = (u) => parseJ(u.competences, null) || {};
/* Eine genannte Kompetenz prüfen (3.H3 C): raw wie gesendet, names = geltende Liste, before = an dieser Zeile gespeichert. → {bereich, text} | null | undefined; sonst Meldung mit tag.
   page = true: Die Lehrkraft liest die Meldung auf der Seite. competence an der Meldung: Der Konnektor sagt dazu, dass nichts gespeichert wurde */
function checkedCompetence(raw, names, before, tag = "", page = false) {
  const r = cleanKompetenz(raw, names, before);
  if (r.error) throw Object.assign(bad(tag + (page && r.noList ? NO_LIST_TEACHER : r.error)), { competence: true });
  return r.value;
}
/* cal = Kalender (loadCalendar): dann stehen die unterrichtsfreien Tage der Schule in params.schoolBreaks und, wenn nötig, ihre A-/B-Wochen in params.abWeeks
   (nur ausgeliefert, nie gespeichert) */
export const unitOut = (u, extra = {}, cal = null) => ({
  id: u.id, subject: u.subject, klass: u.klass, courseId: u.course_id || null, title: u.title, status: u.status, params: cal ? paramsCal(u, cal) : paramsOf(u), plan: parseJ(u.plan, {}), rows: withCompetences(u),
  version: u.version, source: u.source || null, createdAt: u.created_at, updatedAt: u.updated_at, ...(u.revise != null && reviseOut(u) ? { revise: reviseOut(u) } : {}), ...extra,
});
/* withLessons: dazu ihre Sitzungen ohne Ausfall-Einträge, für das kompakte Schema der Sitzungsseite (unitSessions) – in derselben Anweisung */
export async function getUnit(db, id, withLessons = false) {
  if (!isId(id)) throw new HttpError(404, "not_found", "Diese Unterrichtseinheit gibt es nicht (mehr).");
  const u = await db.prepare("SELECT *" + (withLessons ? ", (SELECT json_group_array(json_object('id', l.id, 'row', l.unit_row, 'title', l.title, 'date', l.lesson_date, 'time', l.start_time, 'minutes', l.duration_min)) " +
    "FROM lessons l WHERE l.unit_id=units.id AND l.cancelled=0) AS sessions" : "") + " FROM units WHERE id=?1").bind(id).first();
  if (!u) throw new HttpError(404, "not_found", "Diese Unterrichtseinheit gibt es nicht (mehr).");
  return u;
}
export const unitSessions = (u) => ({ sessions: parseJ(u.sessions, []) });
/* Sitzungen der Einheit. gs: zusätzlich Ausfall-Eintrag und was schon geplant ist (Verlaufsplan, PDFs, Bildkarten) und ob die Sitzung
   überhaupt Inhalte hat (hasContent = nicht leer im Sinne von EMPTY_LESSON: dann darf ihre Stunde beim Überarbeiten nicht wegfallen – Abschlussprüfung F21)
   – nur in der Grundschule, damit die Ausgabe am Gymnasium gleich bleibt */
export async function linkedLessons(db, unitId, gs = false) {
  const r = await db.prepare("SELECT id, title, lesson_date, start_time, duration_min, unit_row, code" + (gs ? ", cancelled, length(portal) > 0 AS has_plan, " +
    "(SELECT COUNT(*) FROM files f WHERE f.lesson_id=lessons.id AND f.kind='file' AND f.mime='application/pdf' AND f.area NOT IN ('archive','presentation') AND f.cards IS NULL) AS pdfs, " +
    "(SELECT COUNT(*) FROM files f WHERE f.lesson_id=lessons.id AND f.cards IS NOT NULL) AS cardsets, COALESCE(" + EMPTY_LESSON + ", 0) = 0 AS has_content" : "") + " FROM lessons WHERE unit_id=?1").bind(unitId).all();
  return (r.results || []).map((l) => ({ id: l.id, title: l.title, date: l.lesson_date, time: l.start_time || null, minutes: l.duration_min ?? null, row: l.unit_row, code: l.code,
    ...(gs ? { cancelled: !!l.cancelled, hasPlan: !!l.has_plan, pdfs: l.pdfs || 0, cards: l.cardsets || 0, hasContent: !!l.has_content } : {}) }));
}
export async function unitFull(db, u, calendar = null, now = Date.now()) {
  const [lessons, cal] = await Promise.all([linkedLessons(db, u.id, u.subject === GS_SUBJECT), calendar || loadCalendar(db)]), params = paramsCal(u, cal);
  const { info, entry } = await courseEntry(db, u.subject, u.klass, { courseId: u.course_id, unit: { end: endOf(params) }, now });
  return withLater(db, unitOut(u, { slots: computeSlots(params), lessons, course: info }, cal), entry, cal);
}
/* Was sich nach dem Ende einer Einheit am Stundenplan ihrer Klasse ändert und was sie beim Verlängern mitbekäme → out.later (fürs neue Ende in den Prompts, nextEndOf); haben erst diese
   Stände A- und B-Wochen, kommen auch die dazu. out = unitOut mit Kalender, entry = Eintrag der Klasse (fehlt er, wird er gelesen) */
export async function withLater(db, out, entry = null, cal = null) {
  const { params } = out, end = endOf(params), e = end ? entry || (await entryById(db, out.courseId)) : null, last = e ? lastDay(e, out.klass, end, out.rows) : null;
  if (!last) return out;
  const own = timesOf(params), later = (await continued(db, out, own, e, last)).filter((x) => x.from > last && !own.includes(x));
  if (!later.length) return out;
  const weeks = !params.abWeeks && later.some((x) => usesWeeks(x.weekdays)) ? (cal || (await loadCalendar(db))).weeks[schoolOf(out.subject)] : null;
  return { ...out, later, ...(weeks ? { params: { ...params, abWeeks: weeks } } : {}) };
}
/* letzter Tag, dessen Stundenplan für eine Einheit zählt (DATENMODELL 4.3): ihr Ende, ohne Ende in der Q-Phase das ihres Halbjahres – oder ihre letzte Stunde, wenn die später liegt.
   e = Eintrag ihrer Klasse; null = ohne Ende: alle Stände bleiben */
export function lastDay(e, klass, end, rows) {
  const day = end || (e && groupKeyOf(klass) !== klass ? spanOf(e, klass).period.to : null);
  return day && rows.reduce((a, r) => (r && r.date && r.date > a ? r.date : a), day);
}
/* Stände einer Einheit, die über ihren bisherigen letzten Tag last hinaus läuft: Was sich danach am Stundenplan ihrer Klasse ändert (bis until), kommt dazu, soweit es fehlt */
async function continued(db, u, times, e, last, until = null) {
  if (!e || !last || !e.times.some((x) => x.from > last && (!until || x.from <= until))) return times;
  const others = await siblings(db, u, e.id);
  const read = (v, d) => (typeof v === "string" ? parseJ(v, d) : v || d);   // u = Zeile der Datenbank oder unitOut
  return continueTimes(times, e.times, last, until, besideOn({ params: read(u.params, {}), rows: read(u.rows, []) }, others, (o) => spanOf(e, o.klass)));
}
// die anderen Einheiten der Klasse (courseId = ihr Eintrag)
async function siblings(db, u, courseId) {
  const r = await db.prepare("SELECT klass, params, times_before, rows FROM units WHERE course_id=?1 AND id<>?2").bind(courseId, u.id).all();
  return (r.results || []).map((o) => ({ klass: o.klass, params: parseJ(o.params, {}), rows: parseJ(o.rows, []) }));
}
/* Entwurf (DATENMODELL 6 Nr. 6): Beginn oder Ende fehlt (ein Ende vor dem Beginn ist keines: endOf), und noch keine Stunde hatte je einen Termin. rev = reviseData */
export const isDraft = ({ params, rows, lessons, rev }) => (!params.start || !endOf(params)) && !rows.some((r) => r.date) && !lessons.some((l) => !l.cancelled) && !(rev && rev.items.some((i) => i.kind === "plan"));
/* Rahmendaten zum Neuverteilen, mit Kalender: Fehlt der Einheit Beginn oder Ende, gilt dafür DATENMODELL 6 Nr. 3 (unitPeriod; gespeichert wird davon nichts) – ohne diese Tage gäbe es keine
   Termine, und ihre Stunden verlören still die, die sie haben. Ein Entwurf bekommt so keine. params = mit Stundenplan und früheren Ständen, rows und lessons = bisherige Stunden und Sitzungen */
export async function spreadParams(db, u, params, rows, lessons, cal, now) {
  const p = normalizeParams(params);
  if ((p.start && endOf(p)) || isDraft({ params: p, rows, lessons, rev: reviseData(u.revise) })) return withCalendar(params, cal, u.subject);
  const today = berlinToday(now), e = (await entryById(db, u.course_id)) || blankEntry(u.subject, groupKeyOf(u.klass), yearLabel(now)), { period, half } = spanOf(e, u.klass);
  return withCalendar({ ...params, ...unitPeriod({ params: p, rows }, await siblings(db, u, e.id), today, period, half) }, cal, u.subject);
}
/* Neue Daten in Zeilen (Lehrkraft in der Tabelle, Claude mit save_unit_plan): Ein Tag, der für die Schule unterrichtsfrei ist, wird abgelehnt – nur, wenn er in den Zeilen öfter vorkommt
   als vorher. Bestehende Zeilen auf einem freien Tag (z. B. nach „Nur speichern“) bleiben speicherbar, auch wenn zwei Stunden den Platz getauscht haben: Das Datum bleibt am Platz */
export function assertRowDates(rows, oldRows, cal, subject) {
  const old = new Map((oldRows || []).filter(Boolean).map((r) => [r.uid, r.date])), left = new Map(), same = (r) => old.get(r.uid) === r.date;
  for (const d of old.values()) left.set(d, (left.get(d) || 0) + 1);
  for (const r of rows) if (r.date && same(r)) left.set(r.date, left.get(r.date) - 1);
  rows.forEach((r, i) => {
    if (!r.date || same(r)) return;
    if (left.get(r.date) > 0) { left.set(r.date, left.get(r.date) - 1); return; }
    const msg = freeDateError(r.date, cal.freeDays, subject);
    if (msg) throw new HttpError(400, "free_day", "Stunde " + (i + 1) + ": " + msg);
  });
}
/* Maßgeblich ist die Zeile (mirrorStmt). Bis 3.H2 folgten die Sitzungen am Gymnasium ihr aber nicht immer: Stand eine Zeile schon vorher ohne Datum da und hat ihre Sitzung eines, war
   das nie „ohne Termin“ gemeint. Dann bekommt die Zeile den Termin der Sitzung, statt dass die Sitzung ihn beim nächsten Speichern verliert; ebenso einen Beginn und eine Dauer, die nur in
   der Sitzung stehen. placed = Kennungen der Stunden, die beim Tauschen auf einen Platz ohne Beginn gekommen sind (DM 5.4): Sie bringen den ihrer Sitzung nicht mit */
export function fromLessons(rows, oldRows, lessons, placed = new Set()) {
  const old = new Map(oldRows.filter(Boolean).map((r) => [r.uid, r])), by = new Map(lessons.filter((l) => l.row && !l.cancelled).map((l) => [l.row, l]));
  return rows.map((r) => {
    const o = old.get(r.uid), l = by.get(r.uid);
    if (!o || !l) return r;
    const next = { ...(!r.date && !o.date && l.date ? { date: l.date, time: l.time || null } : r.date && !r.time && l.time && !placed.has(r.uid) ? { time: l.time } : {}), ...(r.minutes == null && o.minutes == null && l.minutes != null ? { minutes: l.minutes } : {}) };
    return Object.keys(next).length ? { ...r, ...next } : r;
  });
}
/* Zeilen, denen Termin, Beginn oder Dauer fehlen, obwohl ihre Sitzung sie hat (ältere Einheiten am Gymnasium): einmal beim Start und jede Nacht nachtragen (worker/index.js) – sonst
   stünde an der Einheit „ohne Termin“ oder „ohne Beginn“, bis sie jemand speichert. Gebunden an die gelesene Version; „zuletzt geändert“ bleibt. Den vorigen Stand stört es nicht: Er liest dieselben Felder */
export async function fillRows(db) {
  const x = (k) => "json_extract(x.value,'$." + k + "')";
  const { results = [] } = await db.prepare("SELECT DISTINCT u.id, u.subject, u.rows, u.revise, u.version FROM units u, json_each(CASE WHEN json_valid(u.rows) THEN u.rows ELSE '[]' END) x " +
    "JOIN lessons l ON l.unit_id=u.id AND l.unit_row=" + x("uid") + " AND l.cancelled=0 WHERE x.type='object' AND ((" + x("date") + " IS NULL AND l.lesson_date IS NOT NULL) OR (" +
    x("date") + " IS NOT NULL AND " + x("time") + " IS NULL AND l.start_time IS NOT NULL) OR (" + x("minutes") + " IS NULL AND l.duration_min IS NOT NULL))").all();
  for (const u of results) {
    const stored = parseJ(u.rows, []), rows = fromLessons(stored, stored, await linkedLessons(db, u.id, u.subject === GS_SUBJECT));
    if (JSON.stringify(rows) !== JSON.stringify(stored)) await db.prepare("UPDATE units SET rows=?2, revise=COALESCE(?4, revise), version=version+1 WHERE id=?1 AND version=?3").bind(u.id, JSON.stringify(rows), u.version, reviseRows(u.revise, rows) ?? null).run();
  }
}
const FILLED = new WeakSet();
export async function rowsReady(db) {   // je Prozess einmal; scheitert es, holt es die Nacht nach
  if (FILLED.has(db)) return;
  FILLED.add(db);
  try { await fillRows(db); } catch { console.error("Termine der Stunden nachtragen: gescheitert"); }
}

/* Stunden ohne Datum bekommen der Reihe nach die noch freien Termine (nicht die aus keep: Sie bleiben nach einem Ausfall ohne); hat ein Termin keine Uhrzeit, gilt der Beginn, der an diesem Tag schon stand (was = gespeicherte Zeilen, keepStarts) */
const fillDates = (rows, params, was, lessons, now, keep = []) => keepStarts(assignDates(rows, computeSlots(params), slotLeft(lessons, now), keep), was, new Set(rows.filter((r) => r.date).map((r) => r.uid)));

/* Speichern mit Versionsprüfung (Claude über den Connector und die Lehrkraft im Browser schreiben dieselbe Einheit). before: Anweisungen, die im
   selben Batch davor laufen (sie prüfen die Version selbst – z. B. die Termine der Sitzungen in der Grundschule) */
export async function saveUnit(db, id, fields, baseVersion, source, now, before = []) {
  const sets = [], args = [];
  for (const [k, v] of Object.entries(fields)) { args.push(v); sets.push(k + "=?" + (args.length + 1)); }
  args.push(now); sets.push("updated_at=?" + (args.length + 1));
  args.push(source); sets.push("source=?" + (args.length + 1));
  const cond = baseVersion == null ? "" : " AND version=?" + (args.length + 2);
  const st = db.prepare("UPDATE units SET " + sets.join(", ") + ", version=version+1 WHERE id=?1" + cond + " RETURNING version")
    .bind(id, ...args, ...(baseVersion == null ? [] : [Number(baseVersion)]));
  let r, broken = null;
  try { r = before.length ? ((await db.batch([...before, st])).pop().results || [])[0] : await st.first(); }
  catch (e) { broken = e; }   // eine der Anweisungen davor hat den Batch abgebrochen, oder etwas ging schief: Lag es an der Version, sagt es die Meldung dafür
  if (broken) { const cur = baseVersion == null ? null : await db.prepare("SELECT version FROM units WHERE id=?1").bind(id).first(); if (!cur || cur.version === Number(baseVersion)) throw broken; }
  if (!r) {
    const cur = await db.prepare("SELECT version FROM units WHERE id=?1").bind(id).first();
    if (!cur) throw new HttpError(404, "not_found", "Diese Unterrichtseinheit gibt es nicht (mehr).");
    throw new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.", { version: cur.version });
  }
  return r.version;
}
/* Plan (z. B. von Claude) übernehmen: Zeilen bekommen der Reihe nach die Termine der Einheit. Mit uid (aus get_unit) bleiben Stunden samt
   Sitzung erhalten (Überarbeitung nach Ausfällen); ohne uid wie bisher nach Position. → {version, uid, moves, undated, deleted}
   Grundschule: get_unit nennt die uid jeder Stunde – jede uid-Angabe wählt den Weg über die uid; hat die Einheit schon Sitzungen, lehnt die
   Plattform einen Plan ganz ohne uid ab (nach Position kämen Sitzungen samt Verlaufsplan an fremde Stunden; Abschlussprüfung F17).
   Gymnasium (get_unit ohne uid): nur die echte uid einer gespeicherten Zeile wählt diesen Weg; eine leere oder erfundene uid bleibt beim Weg nach
   Position wie vor der Grundschul-Erweiterung – dort wird nie eine Sitzung gelöscht (Abschlussprüfung F08). */
export async function applyPlan(db, u, planRaw, rowsRaw, baseVersion, source, now) {
  const gs = u.subject === GS_SUBJECT, list = Array.isArray(rowsRaw) ? rowsRaw : [];
  const known = new Set(parseJ(u.rows, []).map((r) => r && r.uid));
  const byUid = gs ? list.some((r) => r && typeof r.uid === "string") : list.some((r) => r && typeof r.uid === "string" && /^[a-f0-9]{8}$/.test(r.uid) && known.has(r.uid));
  if (byUid) return applyPlanByUid(db, u, planRaw, rowsRaw, baseVersion, source, now);
  if (gs && (await db.prepare("SELECT 1 AS x FROM lessons WHERE unit_id=?1 AND cancelled=0 LIMIT 1").bind(u.id).first()))
    throw new HttpError(409, "uid_required", "Diese Einheit hat schon Sitzungen: Gib bei jeder Stunde, die bleibt, ihre uid aus get_unit an (Stunden ohne uid sind dann neu). " +
      "Ohne uid kämen Sitzungen samt Verlaufsplan und Material an andere Stunden – der Plan wurde nicht gespeichert.");
  return { ...(await applyPlanByPosition(db, u, planRaw, rowsRaw, baseVersion, source, now)), uid: false };
}
/* Der Plan ist neu gespeichert: Damit ist der Hinweis erledigt. Nur wenn die Sitzungen nach „Nur speichern“ noch nicht auf den neuen Terminen liegen, bleibt er am Gymnasium stehen; in der
   Grundschule verteilt save_unit_plan sie selbst neu (repackFuture) → {revise?: Spalte, closed, pending: bleibt deshalb stehen} */
function planSaved(u, rev, rows, gs) {
  if (!rev) return { closed: false, pending: false };
  const undated = undatedUids(rows), stays = rev.open && !gs && revisePending(rev);
  return { ...(rev.open || gs ? { revise: JSON.stringify(stays ? { ...rev, undated, undo: null } : closeRevise(rev, undated)) } : {}), closed: rev.open && !stays, pending: stays };
}
/* Die Angaben eines Plans, so wie sie kamen, in derselben Reihenfolge wie die Zeilen von normalizeRows (leere fallen dort weg) */
const sentRows = (rowsRaw) => (Array.isArray(rowsRaw) ? rowsRaw : []).slice(0, 150).filter((x) => normalizeRows([x], () => "0").length);
/* Kompetenzen eines Plans (save_unit_plan) prüfen und an die Zeilen legen (3.H3 C): Eine Angabe gilt, null leert; fehlt sie, bleibt die gespeicherte – außer keep(i, Zeile) verneint
   es (am Gymnasium ohne uid nach Platz, wenn die Stundenfrage eine andere ist). Grundschule: keine */
async function planCompetences(db, u, rows, sent, keep = () => true) {
  if (u.subject === GS_SUBJECT) return rows.map(({ kompetenz, ...r }) => r);
  const stored = storedCompetences(u), names = sent.some((x) => x && x.kompetenz !== undefined) ? await unitCompetences(db, u) : [];
  return rows.map((r, i) => {
    const raw = sent[i] ? sent[i].kompetenz : undefined, { kompetenz, ...rest } = r;
    if (raw !== undefined) return { ...rest, kompetenz: checkedCompetence(raw, names, stored[r.uid], "Stunde " + (i + 1) + ": ") };
    return keep(i, r) ? rest : { ...rest, kompetenz: null };
  });
}
async function applyPlanByPosition(db, u, planRaw, rowsRaw, baseVersion, source, now) {
  const plan = normalizePlan(planRaw), oldRows = parseJ(u.rows, []), [cal, lessons] = await Promise.all([loadCalendar(db), linkedLessons(db, u.id, u.subject === GS_SUBJECT)]);
  let rows = normalizeRows(rowsRaw, newUid);
  const kept = keepLeft(keptUids(reviseData(u.revise)), oldRows);   // nach einem Ausfall ohne Termin behalten: Einen Termin gibt Claude diesen Stunden auch hier nicht
  // bestehende Zeilen mit Sitzung behalten ihre Kennung (gleiche Position), damit die Verknüpfung erhalten bleibt
  rows = rows.map((r, i) => {
    const o = oldRows[i], date = o && kept.includes(rowsRaw[i]?.uid || o.uid) ? null : r.date || (o && o.date) || null;
    return o && !rowsRaw[i]?.uid ? { ...r, uid: o.uid, date, minutes: r.minutes || o.minutes || null, time: date ? r.time || o.time || null : null } : kept.includes(r.uid) ? { ...r, date: null, time: null } : r;
  });
  const sent = sentRows(rowsRaw);
  rows = await planCompetences(db, u, rows, sent, (i, r) => !!(sent[i] && sent[i].uid) || !oldRows[i] || oldRows[i].stundenfrage === r.stundenfrage);
  assertRowDates(rows, oldRows, cal, u.subject);
  // Zeilen ohne Termin bekommen nie einen vor der letzten begonnenen Sitzung (Umbau 3.H2)
  const calc = paramsCal(u, cal, rows.map((r) => r.date));
  const was = fromLessons(oldRows, oldRows, lessons), gs = u.subject === GS_SUBJECT, rev = reviseData(u.revise);
  rows = withStarts(fromLessons(rows, oldRows, lessons), was, calc);
  // Grundschule nach „Nur speichern“: Die Stunden liegen noch auf den Terminen des alten Stundenplans – hier (ohne Sitzungen) verteilt sie der neue Plan gleich mit
  rows = gs && revisePending(rev) ? repackFuture({ params: await spreadParams(db, u, paramsOf(u), was, lessons, cal, now), rows, lessons, before: was, now, keep: kept }) : fillDates(rows, calc, was, lessons, now, kept);
  const fields = { plan: JSON.stringify(plan), ...rowFields(u, rows) };
  if (plan.titel && !u.title) fields.title = plan.titel;
  const ver = baseVersion == null ? u.version : Number(baseVersion), { revise, closed, pending } = planSaved(u, rev, rows, gs);
  if (revise && rev.open) fields.revise = revise;
  keepFields(u, fields, rows);
  return { version: await saveUnit(db, u.id, fields, ver, source, now, lessons.length ? [mirrorStmt(db, rows, lessons, now, u.id, ver)] : []), reviseClosed: closed, pending };
}

/* leere Sitzung (darf beim Überarbeiten mit ihrer Zeile wegfallen): nichts geplant, kein Material, kein Chat außer der Begrüßung, kein Elternlink – auch keine
   Zusammenfassung, kein Fachwissen für die Lehrkraft, kein Kurzplan für die Lehrkraft und kein „Ablauf Schritt für Schritt“ (Nachtrag 21/66/42/61) */
const EMPTY_LESSON = "(lessons.portal='' AND lessons.parent_summary='' AND lessons.parent_note='' AND lessons.homework='' AND lessons.ideas='' AND lessons.teacher_summary='' AND lessons.teacher_knowledge='' AND lessons.teacher_plan IS NULL AND lessons.gs_steps IS NULL AND lessons.parent_hash IS NULL AND lessons.cancelled=0 " +
  // Fachbegriffe dieser Sitzung (Nachtrag 44, Teil 3): eine Sitzung nur mit Begriffen ist nicht leer
  "AND COALESCE(json_array_length(CASE WHEN json_valid(lessons.terms) THEN lessons.terms END, '$.items'), 0)=0 " +
  "AND NOT EXISTS(SELECT 1 FROM files f WHERE f.lesson_id=lessons.id) AND NOT EXISTS(SELECT 1 FROM chat ch WHERE ch.lesson_id=lessons.id AND COALESCE(ch.model,'')<>'begruessung') " +
  "AND NOT EXISTS(SELECT 1 FROM fb_sheets x WHERE x.lesson_id=lessons.id) AND NOT EXISTS(SELECT 1 FROM fb_drafts x WHERE x.lesson_id=lessons.id) AND NOT EXISTS(SELECT 1 FROM substitutes x WHERE x.lesson_id=lessons.id))";
async function applyPlanByUid(db, u, planRaw, rowsRaw, baseVersion, source, now) {
  const gs = u.subject === GS_SUBJECT, plan = normalizePlan(planRaw), oldRows = parseJ(u.rows, []);
  const ver = baseVersion == null ? u.version : Number(baseVersion);
  if (ver !== u.version) throw new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.", { version: u.version });
  const oldBy = new Map(oldRows.map((r) => [r.uid, r])), seen = new Set();
  // bekannte uid: Termin und Länge aus der gespeicherten Zeile; unbekannte bzw. doppelte uid: neue Stunde
  let rows = normalizeRows(rowsRaw, newUid).map((r) => {
    const o = oldBy.get(r.uid);
    if (!o || seen.has(r.uid)) return { ...r, uid: newUid(), date: null, time: null };
    seen.add(r.uid);
    return { ...r, date: o.date || null, time: o.time || null, minutes: o.minutes ?? r.minutes };
  });
  rows = await planCompetences(db, u, rows, sentRows(rowsRaw));
  const lessons = await linkedLessons(db, u.id, true);
  const dropped = new Set(oldRows.filter((r) => !seen.has(r.uid)).map((r) => r.uid));
  const dropLessons = lessons.filter((l) => !l.cancelled && l.row && dropped.has(l.row));
  if (dropLessons.length) {
    const r = await db.prepare("SELECT id, " + EMPTY_LESSON + " AS empty FROM lessons WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(dropLessons.map((l) => l.id))).all();
    const full = new Set((r.results || []).filter((x) => !x.empty).map((x) => x.id));
    const keep = dropLessons.filter((l) => full.has(l.id));
    if (keep.length) throw new HttpError(409, "rows_with_lessons", "Diese Stunden haben schon geplante Sitzungen und müssen mit ihrer uid erhalten bleiben (Inhalt darfst du ändern): " +
      keep.map((l) => "„" + (oldBy.get(l.row) || {}).stundenfrage + "“ (uid " + l.row + ", Sitzung " + l.id + ")").join(", "), { uids: keep.map((l) => l.row) });
  }
  rows = fromLessons(rows, oldRows, lessons);
  const before = new Map(rows.map((r) => [r.uid, r])), cal = await loadCalendar(db), was = fromLessons(oldRows, oldRows, lessons), kept = keepLeft(keptUids(reviseData(u.revise)), oldRows);
  rows = gs ? repackFuture({ params: await spreadParams(db, u, paramsOf(u), was, lessons, cal, now), rows, lessons, before: was, now, keep: kept }) : fillDates(rows, paramsCal(u, cal), was, lessons, now, kept);
  const byRow = new Map(lessons.filter((l) => l.row && !l.cancelled).map((l) => [l.row, l]));
  const moves = [];
  rows.forEach((r, i) => {
    const l = byRow.get(r.uid), b = before.get(r.uid);
    if (l && b && (b.date !== r.date || (b.time || null) !== (r.time || null) || (b.minutes ?? null) !== (r.minutes ?? null))) moves.push({ n: i + 1, uid: r.uid, title: r.stundenfrage, lessonId: l.id, from: b.date || null, to: r.date || null, time: r.time || null });
  });
  const undated = rows.map((r, i) => ({ n: i + 1, uid: r.uid, title: r.stundenfrage, date: r.date })).filter((r) => !r.date);
  const fields = { plan: JSON.stringify(plan), ...rowFields(u, rows) };
  if (plan.titel && !u.title) fields.title = plan.titel;
  const { revise, closed, pending } = planSaved(u, reviseData(u.revise), rows, gs);
  if (revise) fields.revise = revise;
  keepFields(u, fields, rows);
  // ein Batch: leere Sitzungen weggefallener Stunden löschen, Termine der Sitzungen mitführen, Einheit mit Versionsprüfung zuletzt
  const GD = "EXISTS(SELECT 1 FROM units WHERE id=?2 AND version=?3)", dropIds = JSON.stringify(dropLessons.map((l) => l.id));
  const stmts = [];
  if (dropLessons.length) {
    stmts.push(db.prepare("DELETE FROM chat WHERE lesson_id IN (SELECT id FROM lessons WHERE id IN (SELECT value FROM json_each(?1)) AND " + EMPTY_LESSON + ") AND " + GD).bind(dropIds, u.id, ver));
    stmts.push(db.prepare("DELETE FROM student_access WHERE lesson_id IN (SELECT id FROM lessons WHERE id IN (SELECT value FROM json_each(?1)) AND " + EMPTY_LESSON + ") AND " + GD).bind(dropIds, u.id, ver));
    stmts.push(db.prepare("DELETE FROM lessons WHERE id IN (SELECT value FROM json_each(?1)) AND " + EMPTY_LESSON + " AND " + GD).bind(dropIds, u.id, ver));
  }
  if (lessons.length) stmts.push(mirrorStmt(db, rows, lessons, now, u.id, ver));
  const sets = Object.keys(fields).map((k, i) => k + "=?" + (i + 4));
  stmts.push(db.prepare("UPDATE units SET " + sets.join(", ") + ", updated_at=?2, source=?3, version=version+1 WHERE id=?1 AND version=?" + (Object.keys(fields).length + 4) + " RETURNING version")
    .bind(u.id, now, source, ...Object.values(fields), ver));
  const res = await db.batch(stmts);
  const last = (res[res.length - 1].results || [])[0];
  if (!last) {
    const cur = await db.prepare("SELECT version FROM units WHERE id=?1").bind(u.id).first();
    throw new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.", { version: cur ? cur.version : null });
  }
  return { version: last.version, uid: true, moves, undated, deleted: dropLessons.length, reviseClosed: closed, pending };
}
/* Maßgeblich ist die Zeile (docs/umbau/DATENMODELL.md 5.1, beide Schulen): Datum, Beginn und Dauer der Sitzungen folgen ihr – eine Anweisung für alle, deren Angaben abweichen, auch „ohne
   Termin“ und mit einer geleerten Dauer, nie für Ausfall-Einträge. Ohne Datum verliert die Sitzung auch den Beginn. Stand er vorher nur in der Sitzung, hat fromLessons ihn schon in die Zeile
   übernommen; ein Termin ohne Uhrzeit, den eine Stunde neu bekommt, gilt dagegen auch für ihre Sitzung. Sie steht
   im selben Batch vor dem Speichern der Einheit und gilt nur für deren gelesene Version: Eine veraltete Seite schreibt nie alte Termine in die Sitzungen */
export function mirrorStmt(db, rows, lessons, now, unitId, ver) {
  const byRow = new Map(rows.map((r) => [r.uid, r])), x = (k) => "json_extract(x.value,'$." + k + "')";
  const list = lessons.filter((l) => !l.cancelled && l.row && byRow.has(l.row)).map((l) => { const r = byRow.get(l.row); return { id: l.id, d: r.date || null, t: r.time || null, m: r.minutes ?? null }; });
  const start = "CASE WHEN " + x("d") + " IS NULL THEN NULL ELSE " + x("t") + " END", min = x("m");
  return db.prepare("UPDATE lessons SET lesson_date=" + x("d") + ", start_time=" + start + ", duration_min=" + min + ", updated_at=?2 FROM json_each(?1) x WHERE lessons.id=" + x("id") + " AND lessons.cancelled=0 " +
    "AND (lesson_date IS NOT " + x("d") + " OR start_time IS NOT " + start + " OR duration_min IS NOT " + min + ") AND EXISTS(SELECT 1 FROM units WHERE units.id=?3 AND units.version=?4)").bind(JSON.stringify(list), now, unitId, ver);
}

export async function routeUnitsList(c) {
  await requireTeacher(c);
  const u = new URL(c.request.url), subject = u.searchParams.get("subject"), klass = u.searchParams.get("klass"), course = u.searchParams.get("course");
  if (course !== null) await getCourse(c.db, course);   // Klasse bzw. Kurs in ihrem Schuljahr
  else if (subject === GS_SUBJECT) await courseRef(c.db, subject, klass);   // Grundschule: der Kurs muss existieren
  else if (!isValidSubject(subject) || !isValidClass(klass)) throw bad("Fach oder Klasse ungültig.");
  const [r, f] = await c.db.batch([c.db.prepare("SELECT u.*, (SELECT COUNT(*) FROM lessons l WHERE l.unit_id=u.id) AS n FROM units u WHERE " + (course !== null ? "course_id=?1" : "subject=?1 AND klass=?2") + " ORDER BY created_at DESC")
    .bind(...(course !== null ? [course] : [subject, klass])), calendarStmt(c.db)]);
  const cal = calendarOf(f);
  return json({ ok: true, units: (r.results || []).map((x) => { const o = unitOut(x, { lessonCount: x.n || 0 }, cal); return { ...o, slotCount: lessonSlots(computeSlots(o.params)).length }; }) });
}
/* Wochenkalender der Startseite (beider Schulformen): alle Einheiten mit Stundenplan und Zeitraum (nur Rahmendaten – nie Plan, Ablauf oder
   Notizen), am Gymnasium nur Klassen, die laut Fach-Einstellungen unterrichtet werden, in der Grundschule nur vorhandene Kurse (mit ihrem
   Namen in course). Die Tage rechnet der Browser (daysSchedule in public/planning.js). */
/* Einheit (Zeile aus units) für den Wochenkalender und die Druckaufträge (printjobs.js): nur Klassen, die laut Fach-Einstellungen unterrichtet
   werden, bzw. bestehende Grundschulkurse (gs = Map Kennung → gsCourseOut), mit Zeitraum und Stundenplan – sonst null */
export function scheduleUnit(x, gs, cfgs) {
  const course = x.subject === GS_SUBJECT ? gs.get(x.klass) : null;
  if (course === undefined) return null;
  if (!course && (!isValidSubject(x.subject) || !classAllowed(cfgs[x.subject], x.klass))) return null;
  const p = normalizeParams(paramsOf(x));
  if (!p.start || !p.end || p.end < p.start || !hasTimes(p)) return null;
  return { id: x.id, subject: x.subject, klass: x.klass, title: x.title, params: { start: p.start, end: p.end, exam: p.exam, weekdays: p.weekdays, ...(p.before ? { before: p.before } : {}), breaks: p.breaks, ...(p.cancelled ? { cancelled: p.cancelled } : {}) },
    ...(course ? { course: { id: course.id, short: course.short, label: course.label } } : {}) };
}
/* Einheit, die nicht in den Kalender kommt, weil ihr Beginn, Ende oder Stundenplan fehlt (Umbau 3.H5): Die Termine ihrer Klasse laut Stundenplan stehen trotzdem da –
   deshalb braucht der Browser ihre Ausfälle, Ferien und den Klausurtag (sonst käme ein ausgefallener Termin als „noch nicht geplant“ zurück); sonst null */
function frameUnit(x, gs, cfgs) {
  const course = x.subject === GS_SUBJECT ? gs.get(x.klass) : null;
  if (course === undefined || (!course && (!isValidSubject(x.subject) || !classAllowed(cfgs[x.subject], x.klass)))) return null;
  const p = normalizeParams(paramsOf(x)), cancelled = p.cancelled || [];
  if (!cancelled.length && !p.breaks.length && !p.exam) return null;
  return { id: x.id, subject: x.subject, klass: x.klass, title: x.title, params: { start: p.start, end: p.end, exam: p.exam, breaks: p.breaks, ...(cancelled.length ? { cancelled } : {}) },
    ...(course ? { course: { short: course.short } } : {}) };
}
/* Sitzungen für Kalender und Liste der Startseite (Umbau 3.H5): nur Kopfdaten, nie Plan, Ablauf, Notizen, Codes oder Namen; ohne Ausfall-Einträge.
   ?1 = erster Tag, ?2 = letzter Tag (NULL = offen) – über den Index lessons_day */
const HEAD_LESSONS_SQL = "SELECT id, subject, klass, course_id, unit_id, title, lesson_date, start_time, duration_min FROM lessons WHERE cancelled=0 AND lesson_date >= ?1 " +
  "AND (?2 IS NULL OR lesson_date <= ?2) ORDER BY lesson_date, start_time LIMIT 5000";
/* Die Klassen (courses samt Stundenplan) und die Grundschulkurse in einer Anweisung (auch ein Kurs ohne Eintrag kommt vor, dann ist id NULL) */
const entriesWithGsSql = () => "SELECT e.*, g.id AS g_id, g.grade, g.classes, g.religion, g.subject_name, g.description, g.school_year AS g_year FROM (" + ENTRIES + ") e LEFT JOIN gs_courses g ON g.id=e.id " +
  "UNION ALL SELECT NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, g.id, g.grade, g.classes, g.religion, g.subject_name, g.description, g.school_year FROM gs_courses g " +
  "WHERE NOT EXISTS(SELECT 1 FROM courses WHERE id=g.id)";
/* Kennung der Klasse einer Sitzung bzw. Einheit: die eigene, sonst (ältere Daten) der Eintrag ihrer Lerngruppe im Schuljahr des Datums */
function classIds(entries) {
  const ids = new Set(entries.map((e) => e.id)), byKey = new Map(entries.map((e) => [e.subject + "|" + e.group + "|" + e.year, e.id]));
  return (x, day) => {
    if (x.course_id && ids.has(x.course_id)) return x.course_id;
    const sy = day ? schoolYearOf(day) : null;
    return (sy && byKey.get(x.subject + "|" + (groupKeyOf(x.klass) || x.klass) + "|" + sy.label)) || x.course_id || null;
  };
}
const headLesson = (l, gs, idOf) => {
  const k = l.subject === GS_SUBJECT ? gs.get(l.klass) : null;
  return { id: l.id, subject: l.subject, klass: l.klass, courseId: idOf(l, l.lesson_date), unitId: l.unit_id || null, title: l.title || "", date: l.lesson_date,
    time: l.start_time || null, minutes: l.duration_min ?? null, ...(k ? { course: { short: k.short } } : {}) };
};
/* Offener Hinweis einer Einheit für die Liste unter dem Kalender und in den Einstellungen (Umbau 3.H4) – mit allem, was seine Sätze brauchen (reviseTexts), sonst null.
   u = Zeile mit id, subject, klass, course_id, title, end, revise und rows; gs = Map Kennung → gsCourseOut */
export function hintOf(u, gs) {
  const rv = reviseOut(u), items = rv && rv.open ? reviseItems(rv) : [], w = items.length ? whoOf(u.subject, u.klass, gs) : null;
  return w && { unitId: u.id, title: u.title || "", school: w.school, subject: u.subject, klass: u.klass, courseId: u.course_id || null, label: w.label, fach: w.subject, end: u.end || null, items, undated: undatedOf(parseJ(u.rows, [])) };
}
const OPEN_ONLY = (col) => "CASE WHEN json_valid(revise) AND json_extract(revise, '$.open') THEN " + col + " END";
/* → {units, frames: [frameUnit], courses: [{id, school, subject, schoolYear, group, short, active, times: [{from, weekdays}]}] (ab dem vorigen Schuljahr), lessons: [{id, subject, klass, courseId,
   unitId, title, date, time, minutes, course?}] (alle Sitzungen mit Datum ab dem 1. August des vorigen Schuljahres), from (dieser Tag), freeDays:
   [{id, from, to, label, scope}], weeks: {gym: [{monday, week}], gs: […]} (A-/B-Wochen je Schule), hints: [hintOf]} – die Tage rechnet der Browser
   (daysSchedule in public/planning.js). ?year=2024/25 holt ein älteres Schuljahr nach: nur {year, from, to, lessons}. */
export async function routeSchedule(c) {
  await requireTeacher(c);
  const year = new URL(c.request.url).searchParams.get("year"), older = year === null ? null : schoolYearInfo(year);
  if (year !== null && !older) throw bad("Das Schuljahr ist ungültig.");
  return json({ ok: true, ...(await scheduleData(c, older)) });
}
/* Die Daten, aus denen daysSchedule die Tage rechnet (Route oben und der Podcast, worker/podcast.js). older = ein älteres Schuljahr (nur seine Sitzungen);
   since = sonst Sitzungen erst ab diesem Tag */
export async function scheduleData(c, older = null, since = null) {
  const today = berlinToday(c.now), current = schoolYearOf(today), previous = schoolYearOf(addDays(current.from, -1));
  const from = older ? older.from : since || previous.from;
  const cfgs = await loadSubjectConfigs(c.db);
  const [r, f, ls, cs] = await c.db.batch([
    c.db.prepare("SELECT id, subject, klass, title, params, times_before, course_id, version, " + OPEN_ONLY("revise") + " AS revise, " + OPEN_ONLY("rows") + " AS rows FROM units ORDER BY created_at DESC LIMIT 2000"),   // die neuesten zuerst
    calendarStmt(c.db),
    c.db.prepare(HEAD_LESSONS_SQL).bind(from, older ? older.to : null),
    c.db.prepare(entriesWithGsSql()),
  ]);
  const rows = cs.results || [], entries = entriesOf({ results: rows.filter((x) => x.id) });
  const gs = new Map(rows.filter((x) => x.g_id).map((x) => [x.g_id, gsCourseOut({ id: x.g_id, grade: x.grade, classes: x.classes, religion: x.religion, subject_name: x.subject_name, description: x.description, school_year: x.g_year })]));
  const idOf = classIds(entries);
  const lessons = (ls.results || []).map((l) => headLesson(l, gs, idOf));
  if (older) return { year: older.label, from: older.from, to: older.to, lessons };
  const units = [], frames = [], hints = [];
  for (const x of r.results || []) {
    const u = scheduleUnit(x, gs, cfgs), hint = x.revise ? hintOf({ ...x, end: endOf(parseJ(x.params, {})) }, gs) : null;
    if (u) units.push({ ...u, courseId: idOf(x, u.params.start) });
    else { const fr = frameUnit(x, gs, cfgs); if (fr) frames.push({ ...fr, courseId: idOf(x, fr.params.start || fr.params.end || fr.params.exam || today) }); }
    if (hint) hints.push(hint);
  }
  hints.sort((a, b) => a.label.localeCompare(b.label, "de", { numeric: true }) || a.title.localeCompare(b.title, "de"));
  const courses = entries.filter((e) => e.year >= previous.label).map((e) => {
    const k = e.subject === GS_SUBJECT ? gs.get(e.id) : null, klass = courseGroupClasses(e.group)[0];
    if (e.subject === GS_SUBJECT && !k) return null;
    return { id: e.id, school: k ? "gs" : "gym", subject: e.subject, schoolYear: e.year, group: e.group, short: k ? k.short : courseGroupLabel(e.group),
      active: k ? true : isValidSubject(e.subject) && classAllowed(cfgs[e.subject], klass), times: e.times };
  }).filter(Boolean);
  const cal = calendarOf(f);
  return { units, frames, courses, lessons, from, freeDays: cal.freeDays, weeks: cal.weeks, hints };
}
/* Neue Einheit: {courseId, klass? (Q-Phase: das Halbjahr), title, params} von der Seite einer Klasse, sonst {subject, klass, …} – dann im Eintrag von heute (DATENMODELL 3.4). Ohne eigenen
   Stundenplan übernimmt sie den der Klasse mit allen Ständen (in der Einheit änderbar) */
export async function routeUnitCreate(c) {
  await requireTeacher(c);
  const body = await readJson(c.request, 50000), home = body.courseId === undefined ? null : await getCourse(c.db, body.courseId);
  const subject = home ? home.subject : body.subject, klass = home && body.klass === undefined ? klassForNewUnit(home.group, home.year, berlinToday(c.now)) : body.klass, gs = subject === GS_SUBJECT;
  if (home && ((body.subject !== undefined && body.subject !== subject) || !courseGroupClasses(home.group).includes(klass))) throw bad("Fach und Klasse passen nicht zusammen.");
  let course = null;
  if (gs) ({ course } = await courseRef(c.db, subject, klass));   // Grundschulkurs muss existieren
  else {
    if (!isValidSubject(subject)) throw bad("Bitte eines der drei Fächer wählen.");
    const cfg = (await loadSubjectConfigs(c.db))[subject];
    if (!classAllowed(cfg, klass)) throw bad(subjectName(subject) + " wird in " + classShort(klass) + " laut Fach-Einstellungen nicht unterrichtet.");
  }
  const id = randomId(8), params = storeParams(normalizeParams(body.params)), to = home ? { entry: home, key: [home.group, home.year], stmts: ensureStmts(c.db, [home], c.now) } : await entryForNew(c.db, { subject, klass, year: course && course.schoolYear }, c.now);
  if (gs) params.exam = null;   // in der Grundschule gibt es keine Klausuren
  let earlier = [];
  if (!params.weekdays.length) { const t = timesForUnit(to.entry, klass, endOf(params)); params.weekdays = t.weekdays; earlier = t.before; }
  await c.db.batch([...to.stmts, ...(await weekStmts(c.db, subject, [params.weekdays], body.schoolWeek, c.now)),
    c.db.prepare("INSERT INTO units(id, subject, klass, course_id, title, params, times_before, created_at, updated_at) VALUES(?1, ?2, ?3, " + (gs ? "?3" : courseIdSql("?2", "?8", "?9")) + ", ?4, ?5, ?7, ?6, ?6)")
      .bind(id, subject, klass, cleanLine(body.title, 200), JSON.stringify(params), c.now, earlier.length ? JSON.stringify(earlier) : null, ...(gs ? [] : to.key))]);
  return json({ ok: true, unit: await unitFull(c.db, await getUnit(c.db, id), null, c.now) });
}
export async function routeUnitGet(c, id) {
  await requireTeacher(c);
  return json({ ok: true, unit: await unitFull(c.db, await getUnit(c.db, id), null, c.now) });
}
/* Teilen mit Kolleg:innen (Nachtrag 39): je Sitzung der Einheit, ob sie geplant ist (Verlaufsplan bzw. Schulportal-Eintrag mit Inhalt) und ihr Absatz für
   die Weitergabe – für die Karte „Unterrichtseinheit mit KollegInnen teilen“ (den ZIP-Ordner baut der Browser) */
export async function shareLessons(db, unitId) {
  const r = await db.prepare("SELECT id, title, lesson_date, unit_row, cancelled, portal, share_text FROM lessons WHERE unit_id=?1").bind(unitId).all();
  return (r.results || []).map((l) => ({ id: l.id, title: l.title, date: l.lesson_date || null, row: l.unit_row || null, cancelled: !!l.cancelled,
    planned: isPlannedText(l.portal), shareText: shareTextOf(l.share_text) }));
}
export async function routeUnitShare(c, id) {
  await requireTeacher(c);
  const u = await getUnit(c.db, id);
  // upperList: Es gilt die Kompetenzliste der Oberstufe – nur dann steht in der Weitergabe „(KCGO)“ bei der Kompetenz einer Stunde (3.H3)
  const upperList = u.subject !== GS_SUBJECT && upperListApplies((await loadCompetences(c.db, u.subject)).lists, u.klass);
  return json({ ok: true, lessons: await shareLessons(c.db, u.id), upperList });
}
/* Schuljahr und Halbjahr einer Einheit wechseln (DATENMODELL 3.4): nur innerhalb derselben Lerngruppe und nur zu einem Schuljahr, für das es die Klasse gibt. → {klass, courseId} oder
   null (bleibt) */
async function newHome(db, u, body) {
  const klass = body.klass === undefined ? u.klass : body.klass, group = groupKeyOf(u.klass), old = u.course_id || null;
  const stay = () => bad("Eine Unterrichtseinheit bleibt bei ihrer Klasse bzw. ihrem Kurs. Ändern lassen sich nur das Schuljahr und in der Q-Phase das Halbjahr.");
  if (!courseGroupClasses(group).includes(klass)) throw stay();
  let courseId = old;
  if (body.courseId !== undefined && body.courseId !== old) {
    const e = await getCourse(db, body.courseId);
    if (e.subject !== u.subject || e.group !== group) throw stay();
    courseId = e.id;
  }
  return klass === u.klass && courseId === old ? null : { klass, courseId };
}
/* Frühere Stände in den Rahmendaten (Umbau 3.H4, A7): list = [{until, weekdays}] nennt einen Stand mit seinem letzten Tag. Geändert werden nur seine Termine, nie das Datum, und nur, solange
   er heute oder später gilt */
function editTimes(times, list, today) {
  const ok = (w) => Array.isArray(w) && normalizeWeekdays(w).length === w.length;
  if (!Array.isArray(list) || list.length > 20 || !list.every((x) => isObj(x) && isIsoDate(x.until) && ok(x.weekdays))) throw bad("Ein früherer Stundenplan der Einheit ist ungültig (je Stand höchstens " + TIMES_MAX + " Termine).");
  const next = [...times];
  for (const x of list) {
    const i = times.findIndex((t, k) => k + 1 < times.length && addDays(times[k + 1].from, -1) === x.until);
    if (i < 0) throw new HttpError(409, "unit_conflict", "Der Stundenplan der Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.");
    if (sameTimes(next[i].weekdays, x.weekdays)) continue;
    if (x.until < today) throw bad("Der Stundenplan bis " + fmtDay(x.until) + " ist vorbei – er bleibt, wie er war.");
    next[i] = { ...next[i], weekdays: normalizeWeekdays(x.weekdays) };
  }
  return next;
}
/* Ändern: title, params, plan, rows (assignDates = „Termine neu verteilen“), reviseDone, klass und courseId (Halbjahr, Schuljahr). Vom Stundenplan ändert params.weekdays nur den jüngsten Stand;
   mit timesFrom (Tag, null = von Anfang an) gilt er ab diesem Tag, frühere Termine bleiben („Stundenplan aus den Kurseinstellungen übernehmen“); times = Termine früherer Stände (editTimes).
   Rückt das Ende nach hinten, kommen Änderungen am Stundenplan der Klasse aus der neuen Zeit dazu. Einheit und Sitzungen ändern sich in EINEM Batch, gebunden an die Version der Einheit */
export async function routeUnitPatch(c, id) {
  await requireTeacher(c);
  const u = await getUnit(c.db, id);
  const body = await readJson(c.request, 400000);
  const fields = {}, gs = u.subject === GS_SUBJECT, before = [];
  // nur die Tabelle gesendet (die Seite schickt Rahmendaten nie zugleich): Auch bis zu ihren neuen Tagen gelten die Stände
  const days = body.params === undefined && Array.isArray(body.rows) ? body.rows.map((r) => r && r.date).filter(isIsoDate) : [];
  let params = null, times = timesOf(paramsOf(u, days));
  if (body.title !== undefined) fields.title = cleanLine(body.title, 200);
  if (body.params !== undefined) {
    params = gs ? { ...normalizeParams(body.params), exam: null } : normalizeParams(body.params);
    // ausgefallene Termine verwaltet nur die Plattform: fehlen sie im Rumpf, bleiben die gespeicherten
    const old = normalizeParams(parseJ(u.params, {}));
    if (!(body.params && typeof body.params === "object" && "cancelled" in body.params) && old.cancelled) params.cancelled = old.cancelled;
    params = storeParams(params);   // frühere Stände, unterrichtsfreie Tage und A-/B-Wochen stehen nie in den Rahmendaten der Einheit
    if (body.timesFrom !== undefined && body.timesFrom !== null && !isIsoDate(body.timesFrom)) throw bad("Ungültiger Tag, ab dem der Stundenplan gilt.");
    if (body.times !== undefined) times = editTimes(times, body.times, berlinToday(c.now));
    times = setTimesFrom(times, body.timesFrom === undefined ? times[times.length - 1].from : body.timesFrom, params.weekdays);
    before.push(...(await weekStmts(c.db, u.subject, [params.weekdays, ...(body.times || []).map((x) => x.weekdays)], body.schoolWeek, c.now)));
  }
  // Das Ende rückt nach hinten oder fällt weg; ohne Ende gilt in der Q-Phase das des Halbjahres – auch, wenn die Einheit in das zweite umzieht
  if ((params || body.klass !== undefined) && (body.courseId === undefined || body.courseId === u.course_id)) {
    const was = endOf(normalizeParams(parseJ(u.params, {}))), end = params ? endOf(params) : was, klass = typeof body.klass === "string" ? body.klass : u.klass;
    if (was ? !end || end > was : groupKeyOf(u.klass) !== u.klass && (!!end || klass !== u.klass)) {
      const e = await entryById(c.db, u.course_id);
      times = await continued(c.db, params ? { ...u, params } : u, times, e, lastDay(e, u.klass, was, parseJ(u.rows, [])), end || lastDay(e, klass, null, []));
    }
  }
  if (body.times !== undefined && !params) throw bad("Frühere Stundenpläne der Einheit werden nur zusammen mit ihren Rahmendaten geändert.");
  if (body.plan !== undefined) fields.plan = JSON.stringify(normalizePlan(body.plan));
  let ver = Number.isInteger(body.baseVersion) ? body.baseVersion : null;
  // Grundschule: „Erledigt – Hinweis entfernen“ (roter Kasten nach Ausfällen). reviseSeen = Kennungen der Ausfälle, die der Kasten zeigte: ist
  // inzwischen ein weiterer Ausfall dazugekommen, bleibt der Hinweis (samt ihrem „rückgängig“); geprüft an der gelesenen Version (F07)
  if (body.reviseDone === true && u.revise != null) {
    const r = reviseData(u.revise);
    if (r && Array.isArray(body.reviseSeen)) {
      const seen = new Set(body.reviseSeen.filter((x) => typeof x === "string"));
      const fresh = r.items.filter((x) => !x.done && !seen.has(x.id)), only = (k) => fresh.every((x) => (x.kind || null) === k);
      if (fresh.length) throw new HttpError(409, "revise_changed", only("free") ? "Inzwischen wurden wegen unterrichtsfreier Tage weitere Stunden verschoben – der Hinweis bleibt. Bitte neu laden."
        : only("plan") ? "Inzwischen hat sich der Stundenplan noch einmal geändert – der Hinweis bleibt. Bitte neu laden."
        : only(null) ? "Inzwischen ist ein weiterer Ausfall dazugekommen – der Hinweis bleibt. Bitte neu laden." : "Inzwischen haben sich weitere Termine geändert – der Hinweis bleibt. Bitte neu laden.", { version: u.version });
      if (ver == null) ver = u.version;
    }
    if (r) fields.revise = JSON.stringify(closeRevise(r));
  }
  let cal = null, rows = null, gone = null, trash = null;   // Kalender der Schulen – einmal gelesen, auch für die Antwort
  const how = howFrom(body.how);
  if (how && body.baseVersion !== u.version) throw new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.", { version: u.version });
  /* „Ferien und bekannte Ausfälle“: Fällt dadurch der Tag einer kommenden Sitzung neu aus, fragt der Server, was mit ihr geschehen soll (docs/umbau/DATENMODELL.md 7) */
  const wasFree = params ? normalizeParams(parseJ(u.params, {})).breaks : [];
  if (params && JSON.stringify(params.breaks) !== JSON.stringify(wasFree)) {
    const stored = parseJ(u.rows, []), lessons = await linkedLessons(c.db, id, gs), old = datesOfLessons(fromLessons(stored, stored, lessons), lessons), hit = await breakHits(c, u, { was: wasFree, now: params.breaks, rows: old, lessons });
    if (hit) {
      if (body.baseVersion !== undefined && body.baseVersion !== u.version) throw new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.", { version: u.version });
      if (body.rows !== undefined) throw bad("Durch die neuen Ferien oder Ausfälle fallen Sitzungen aus. Bitte Rahmendaten und Tabelle nacheinander speichern.");
      cal = withWeekAnswer(await loadCalendar(c.db), u.subject, body.schoolWeek);
      const t = timesToParams(times), rev = reviseData(u.revise), keep = keepLeft(keptUids(rev), old);
      const plans = breakPlans(c, hit, { params: await spreadParams(c.db, typeof body.klass === "string" ? { ...u, klass: body.klass } : u, { ...params, weekdays: t.weekdays, before: t.before }, old, lessons, cal, c.now), rows: old, lessons, keep });
      if (!how) throw askHow(await answersOf(c, u, { rows: old, byRow: hit.byRow, hits: hit.hits, plans, keep }));
      if (how === "shift" && !plans.shift) throw new HttpError(409, "already_held", plans.held);
      const p = plans[how], items = cancelItems({ c, how, hits: hit.hits, rows: old, next: p.rows, byRow: hit.byRow, lengths: p.lengthChanges || [] });
      if (how === "trash") gone = rowsForTrash(u, old, p.gone, hit.byRow);
      rows = p.rows;
      Object.assign(fields, rowFields(u, rows), { revise: JSON.stringify(setKeep(addRevise(fields.revise ? reviseData(fields.revise) : rev, items, undatedUids(rows)), keepWith(keep, how, how === "trash" ? p.undated : hit.hits, rows))) });
      ver = u.version;
      before.push(mirrorStmt(c.db, rows, lessons, c.now, id, ver));
    }
  }
  if (body.rows !== undefined) {
    const oldRows = parseJ(u.rows, []), lessons = await linkedLessons(c.db, id, gs);
    cal = await loadCalendar(c.db);
    if (params) cal = withWeekAnswer(cal, u.subject, body.schoolWeek);
    // platz: Die Stunde steht nach einem Tausch auf dem Platz einer anderen, und der hat keinen Beginn. Das weiß nur die Seite – für den Server sähe es aus wie ein von Hand gesetztes Datum
    // Kompetenz je Stunde (3.H3): neu gewählte Namen nur aus der geltenden Liste, ein schon an der Zeile stehender bleibt; fehlt die Angabe, bleibt der gespeicherte Wert
    const sent = Array.isArray(body.rows) ? body.rows.slice(0, 150) : [], stored = storedCompetences(u);
    const names = !gs && sent.some((x) => x && x.kompetenz) ? await unitCompetences(c.db, { ...u, klass: typeof body.klass === "string" ? body.klass : u.klass }) : [];
    let n = 0;
    const placed = new Set(), typed = sent.flatMap((x) => {
      const [r] = normalizeRows([x], newUid);
      if (!r) return [];
      n++;
      if (x.platz === true) placed.add(r.uid);
      // geprüft wird die gelesene Angabe (normalizeRows): Eine, die keine ist, bleibt wie bisher unbeachtet
      if (!gs && r.kompetenz) r.kompetenz = checkedCompetence(r.kompetenz, names, stored[r.uid], "Stunde " + n + ": ", true);
      return [r];
    });
    const { weekdays, before: earlier } = timesToParams(times), frame = { ...(params || paramsOf(u)), weekdays, before: earlier };
    rows = fromLessons(typed, oldRows, lessons, placed);
    // „Termine neu verteilen“; sonst bekommt eine Stunde mit neuem Datum und ohne Beginn den ihres Termins an diesem Tag
    const was = fromLessons(oldRows, oldRows, lessons);
    rows = body.assignDates ? redistribute({ params: await spreadParams(c.db, u, frame, rows, lessons, cal, c.now), rows, lessons, before: was, now: c.now }) : withStarts(rows, was, withCalendar(frame, cal, u.subject), placed);
    // ein neues Datum auf einem unterrichtsfreien Tag: Meldung statt Speichern (nicht für eines, das „Termine neu verteilen“ gerade ersetzt hat)
    assertRowDates(typed.map((r, i) => (rows[i].date === r.date ? r : { ...r, date: null })), oldRows, cal, u.subject);
    Object.assign(fields, rowFields(u, rows));
    // „Termine neu verteilen“ holt auch nach, was nach „Nur speichern“ noch ausstand (Umbau 3.H4)
    const rev = body.assignDates && !fields.revise ? reviseData(u.revise) : null;
    if (rev && rev.open && pendingPlan(rev)) fields.revise = JSON.stringify(settleRevise(rev, rowChanges(was, rows), undatedUids(rows)));
    keepFields(u, fields, rows, body.assignDates ? null : was);
    // Datum, Beginn und Dauer der Sitzungen folgen den Zeilen (mirrorStmt)
    if (lessons.length) { ver = ver ?? u.version; before.push(mirrorStmt(c.db, rows, lessons, c.now, id, ver)); }
  }
  const home = body.klass !== undefined || body.courseId !== undefined ? await newHome(c.db, u, body) : null, klass = home ? home.klass : u.klass, courseId = home ? home.courseId : u.course_id;
  if (home) {
    Object.assign(fields, { klass, course_id: courseId });
    ver = ver ?? u.version;
    before.push(c.db.prepare("UPDATE lessons SET klass=?2, course_id=?3, updated_at=?4 WHERE unit_id=?1 AND EXISTS(SELECT 1 FROM units WHERE id=?1 AND version=?5)").bind(id, klass, courseId, c.now, ver));
  }
  // Stundenplan mit seinen Ständen; einen, der erst nach dem Ende und nach der letzten Stunde beginnt, hat die Einheit nie (auch nicht, wenn das Ende nach vorn rückt)
  if (params || rows || home) {
    const own = params || storeParams(parseJ(u.params, {})), end = endOf(own);
    if (times.length > 1) times = timesUntil(times, lastDay(end || groupKeyOf(klass) === klass ? null : await entryById(c.db, courseId), klass, end, rows || parseJ(u.rows, [])));
    const t = timesToParams(times), earlier = t.before.length ? JSON.stringify(t.before) : null;
    if (params || !sameTimes(t.weekdays, normalizeParams(own).weekdays)) fields.params = JSON.stringify({ ...own, weekdays: t.weekdays });
    if (earlier !== (u.times_before ?? null)) fields.times_before = earlier;
  }
  if (!Object.keys(fields).length) return json({ ok: true, unit: await unitFull(c.db, u, cal, c.now) });
  // erst jetzt, wenn alles geprüft ist: Bis zum Batch kommt nichts mehr dazwischen, das die Schnappschüsse liegen ließe
  if (gone) { trash = await trashForCancel(c, gone); before.unshift(unitGuard(c.db, id, ver), trash.guard, ...trash.stmts); }
  try { await saveUnit(c.db, id, fields, ver, "lehrkraft", c.now, before); }
  catch (e) { throw trash ? await trashFailed(trash, e) : e; }
  return json({ ok: true, unit: await unitFull(c.db, await getUnit(c.db, id), cal, c.now) });
}
/* Stunden mit Sitzung für den Papierkorb (trashForCancel): Platz, Reihenfolge und Kompetenz, wie sie jetzt gespeichert sind; item = Kennung des Eintrags im Hinweis, der
   sie nur zählt (neuer Stundenplan) */
export function rowsForTrash(u, rows, uids, byRow, item = null) {
  const all = storedCompetences(u), order = rows.map((r) => r.uid);
  return uids.map((uid) => { const index = order.indexOf(uid); return { lessonId: byRow.get(uid).id, unitId: u.id, uid, index, order, row: rows[index], kompetenz: all[uid] || null, item }; });
}
/* Der Batch mit trashForCancel kam nicht zustande: Schnappschüsse weg; lag es an einer Sitzung, die sich inzwischen geändert hat, sagt es die Meldung → Fehler */
export async function trashFailed(trash, e) {
  await trash.drop();
  return e instanceof HttpError || (await trash.holds()) ? e : new HttpError(409, "unit_conflict", "An einer der Sitzungen hat sich inzwischen etwas geändert – gelöscht wurde nichts. Bitte noch einmal versuchen.");
}
export async function routeUnitDelete(c, id) {
  await requireTeacher(c);
  const u = await getUnit(c.db, id);
  const n = await c.db.prepare("SELECT COUNT(*) AS n FROM lessons WHERE unit_id=?1 AND cancelled=0").bind(id).first();
  if ((n || {}).n) throw new HttpError(409, "has_lessons", "Zu dieser Einheit gibt es schon Sitzungen. Bitte zuerst die Sitzungen löschen.");
  // Ausfall-Einträge (Grundschule) gehen mit der Einheit – samt einem etwaigen Planungsverlauf (F22)
  await c.db.batch([...(u.subject === GS_SUBJECT ? [c.db.prepare("DELETE FROM chat WHERE lesson_id IN (SELECT id FROM lessons WHERE unit_id=?1 AND cancelled=1)").bind(id)] : []),
    c.db.prepare("DELETE FROM lessons WHERE unit_id=?1 AND cancelled=1").bind(id), c.db.prepare("DELETE FROM units WHERE id=?1").bind(id)]);
  return json({ ok: true });
}
/* Einheit festlegen: je Zeile ohne Sitzung eine Sitzung mit Datum, Dauer, Stundenfrage als Titel */
export async function routeUnitSessions(c, id) {
  await requireTeacher(c);
  const u = await getUnit(c.db, id), rows = parseJ(u.rows, []), plan = parseJ(u.plan, {});
  if (!rows.length) throw bad("Die Einheit hat noch keinen Ablauf. Bitte zuerst den Plan erstellen (mit Claude oder von Hand).");
  if (!plan.lernaufgabe) throw bad("Bitte zuerst eine zentrale Lernaufgabe festlegen – sie ist das Ziel der Einheit.");
  const have = new Set((await linkedLessons(c.db, id)).map((l) => l.row));
  const missingDate = rows.filter((r) => !have.has(r.uid) && !r.date);
  // keine neue Sitzung an einem unterrichtsfreien Tag der Schule (z. B. Zeilen von vor dem Eintrag, „Nur speichern“)
  const cal = await loadCalendar(c.db);
  rows.forEach((r, i) => { if (!have.has(r.uid) && r.date) { const msg = freeDateError(r.date, cal.freeDays, u.subject);
    if (msg) throw new HttpError(400, "free_day", "Stunde " + (i + 1) + ": " + msg.replace(" Bitte einen anderen Tag wählen.", "") + " Bitte „Termine neu verteilen“ oder in der Tabelle ein anderes Datum eintragen."); } });
  // Stunden ohne Termin (z. B. nach einer Krankmeldung) bekommen noch keine Sitzung – gemeldet wird, wie viele es sind
  const skipped = missingDate.length;
  const todo = rows.filter((r) => !have.has(r.uid) && r.date).slice(0, 150);
  // Gymnasium: Steht noch gar kein Termin fest, gibt es nichts festzulegen
  if (u.subject !== GS_SUBJECT && skipped && !todo.length && !have.size) throw bad(skipped + " Zeile(n) haben noch kein Datum. Bitte Termine berechnen oder Datum eintragen.");
  const created = await createLessonsBulk(c.db, { subject: u.subject, klass: u.klass, topic: u.title || plan.titel || "", unitId: u.id },
    todo.map((r) => ({ title: r.stundenfrage || plan.titel || u.title, date: r.date, durationMin: r.minutes, startTime: r.time || null, unitRow: r.uid })), c.now);
  if (u.status !== "geplant") await c.db.prepare("UPDATE units SET status='geplant', updated_at=?2 WHERE id=?1").bind(id, c.now).run();
  return json({ ok: true, created, ...(skipped ? { skipped } : {}), unit: await unitFull(c.db, await getUnit(c.db, id), cal, c.now) });
}
/* Zeile einer Stunde ändern (Abweichung im Stunden-Chat übernommen; auch per Connector) */
function rowChange(row, change) {
  const next = { ...row };
  if (typeof change.stundenfrage === "string" && change.stundenfrage.trim()) next.stundenfrage = change.stundenfrage.trim().slice(0, 400);
  if (Array.isArray(change.ablauf) && change.ablauf.length) next.ablauf = change.ablauf.map((x) => String(x).trim().slice(0, 400)).filter(Boolean).slice(0, 15);
  // schon geprüft (checkedCompetence); null leert, undefined = die gespeicherte bleibt (splitCompetences)
  if (change.kompetenz !== undefined) next.kompetenz = change.kompetenz;
  return next;
}
/* Zeilen, deren Inhalt sich gleich ändert – alte ohne Datum bekommen dabei den Termin ihrer Sitzung (docs/umbau/DATENMODELL.md 5.1) */
async function rowsToChange(db, u) { const rows = parseJ(u.rows, []); return fromLessons(rows, rows, await linkedLessons(db, u.id, u.subject === GS_SUBJECT)); }
/* gebunden an die gelesene Version der Einheit (sonst schriebe sie einen Termin zurück, den ein anderer Weg gerade geändert hat); kommt einer dazwischen, geht es mit ihrem neuen Stand noch einmal */
export async function updateRow(db, unitId, rowUid, change, source, now) {
  for (let i = 1; ; i++) {
    const u = await getUnit(db, unitId), rows = await rowsToChange(db, u), k = rows.findIndex((r) => r.uid === rowUid);
    if (k < 0) throw new HttpError(404, "not_found", "Diese Stunde steht nicht (mehr) in der Einheit.");
    const gs = u.subject === GS_SUBJECT, raw = gs ? undefined : change.kompetenz;
    rows[k] = rowChange(rows[k], { ...change, kompetenz: raw === undefined ? undefined : checkedCompetence(raw, await unitCompetences(db, u), storedCompetences(u)[rowUid], "", source === "lehrkraft") });
    const fields = keepFields(u, rowFields(u, rows), rows);
    try { await saveUnit(db, unitId, fields, u.version, source, now); return withCompetences({ ...u, rows: fields.rows, competences: "competences" in fields ? fields.competences : u.competences })[k]; }
    catch (e) { if (e.code !== "unit_conflict" || i === 3) throw e; }
  }
}
/* Mehrere Stunden in EINER versionsgeprüften Speicherung (Inhalte rücken nach einem Zwischenstopp nach; update_unit_row mit stunden). changes =
   [{uid | nr (Nummer der Stunde, 1-basiert), stundenfrage?, ablauf?, kompetenz?}] (1–30). Ohne baseVersion gilt die gerade gelesene Version; wer Nummern nennt,
   muss die Version angeben, zu der sie gehören. done (Umbau 3.H4, „ueberarbeitet“): Die Einheit ist fertig überarbeitet, der Hinweis schließt sich – auch ohne geänderte Stunde, nur mit
   baseVersion und nicht, solange die Sitzungen noch nicht auf den neuen Terminen liegen (pending). → {version, rows: [{n, uid, stundenfrage, ablauf, date}], check: Nummern mit neuer
   Stundenfrage, alter Kompetenz, reviseClosed, pending} */
export const ROWS_MAX = 30;
export async function updateRows(db, unitId, changes, baseVersion, source, now, { done = false } = {}) {
  const u = await getUnit(db, unitId), rows = await rowsToChange(db, u), list = Array.isArray(changes) ? changes : [], rev = done ? reviseData(u.revise) : null, pending = !!rev && rev.open && revisePending(rev);
  if (done && baseVersion == null) throw bad("ueberarbeitet geht nur zusammen mit base_version aus get_unit.");
  if ((!list.length && !done) || list.length > ROWS_MAX) throw bad("Bitte 1 bis " + ROWS_MAX + " Stunden angeben.");
  if (baseVersion == null && list.some((c) => c && c.uid === undefined && c.nr !== undefined))
    throw bad("Wer Stunden mit ihrer Nummer (nr) angibt, übergibt base_version aus get_unit – die Nummern gelten für diese Version.");
  const ver = baseVersion == null ? u.version : Number(baseVersion);
  if (ver !== u.version) throw new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.", { version: u.version });
  const gs = u.subject === GS_SUBJECT, stored = storedCompetences(u), names = !gs && list.some((c) => c && c.kompetenz !== undefined) ? await unitCompetences(db, u) : [];
  const seen = new Set(), out = [], check = [];
  list.forEach((c, k) => {
    const x = c && typeof c === "object" ? c : {}, tag = "Eintrag " + (k + 1) + " von stunden";
    let i = -1;
    if (typeof x.uid === "string" && /^[a-f0-9]{8}$/.test(x.uid)) i = rows.findIndex((r) => r.uid === x.uid);
    else if (x.uid === undefined && Number.isInteger(x.nr) && x.nr >= 1 && x.nr <= rows.length) i = x.nr - 1;
    else if (x.uid === undefined && x.nr === undefined) throw bad(tag + ": Bitte uid oder nr der Stunde (aus get_unit) angeben.");
    if (i < 0) throw new HttpError(404, "not_found", tag + ": Diese Stunde steht nicht (mehr) in der Einheit (" + (x.uid !== undefined ? "uid " + String(x.uid).slice(0, 20) : "nr " + String(x.nr).slice(0, 10)) + ").");
    if (seen.has(i)) throw bad(tag + ": Stunde " + (i + 1) + " steht doppelt in der Liste.");
    seen.add(i);
    const hasQ = typeof x.stundenfrage === "string" && x.stundenfrage.trim(), hasA = Array.isArray(x.ablauf) && x.ablauf.some((y) => String(y).trim());
    if (!hasQ && !hasA && x.kompetenz === undefined) throw bad(tag + " (Stunde " + (i + 1) + "): Bitte stundenfrage und/oder ablauf (oder kompetenz) angeben.");
    const raw = gs ? undefined : x.kompetenz, before = stored[rows[i].uid], oldQuestion = rows[i].stundenfrage;
    rows[i] = rowChange(rows[i], { ...x, kompetenz: raw === undefined ? undefined : checkedCompetence(raw, names, before, tag + " (Stunde " + (i + 1) + "): ") });
    if (before && raw === undefined && hasQ && rows[i].stundenfrage !== oldQuestion) check.push(i + 1);
    out.push({ n: i + 1, uid: rows[i].uid, stundenfrage: rows[i].stundenfrage, ablauf: rows[i].ablauf, date: rows[i].date || null });
  });
  const reviseClosed = !!rev && rev.open && !pending, fields = { ...(list.length ? rowFields(u, rows) : {}), ...(reviseClosed ? { revise: JSON.stringify(closeRevise(rev, undatedUids(rows))) } : {}) };
  if (list.length) keepFields(u, fields, rows);
  const version = Object.keys(fields).length ? await saveUnit(db, unitId, fields, ver, source, now) : u.version;
  return { version, rows: out.sort((a, b) => a.n - b.n), check: check.sort((a, b) => a - b), reviseClosed, pending };
}

/* ---------- Einheit verlängern (Anforderung 13 c; extend_unit, nur nach Zustimmung der Lehrkraft) ----------
 * Die nächsten `termine` (1–3) Termine laut Stundenplan nach dem bisherigen Ende (Ferien, Ausfälle, Klausurtag wie computeSlots; nur Termine, die noch
 * nicht vorbei sind): das Ende rückt auf den letzten davon; zuerst bekommen Zeilen ohne Termin (Grundschule nach einer Krankmeldung; am Gymnasium nur
 * Zeilen ohne Sitzung) diese Termine, dann die neuen Stunden. Übrige Termine bleiben frei; bestehende Sitzungen behalten ihre Termine. Hat die Einheit
 * schon Sitzungen (Status „geplant“), entstehen sie für die neuen bzw. jetzt datierten Zeilen gleich mit (Grundschule: Sitzungen ohne Termin bekommen
 * Datum, Beginn und Dauer). Ein Batch, an die Version gebunden. → {version, oldEnd, end, rows: [{n, uid, stundenfrage, date, time, minutes, lessonId,
 * created, fresh}], free: [Termin], pending (Sitzungen, die noch fehlen)} */
export const EXTEND_MAX = 3;
export async function extendUnit(db, u, opts, source, now) {
  const gs = u.subject === GS_SUBJECT, ver = Number(opts.baseVersion), n = Number(opts.termine);
  if (!Number.isInteger(ver)) throw bad("Bitte base_version aus get_unit angeben.");
  if (ver !== u.version) throw new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.", { version: u.version });
  if (!Number.isInteger(n) || n < 1 || n > EXTEND_MAX) throw bad("termine muss 1, 2 oder 3 sein (so viele Termine laut Stundenplan kommen nach dem bisherigen Ende dazu).");
  const own = normalizeParams(paramsOf(u)), cal = await loadCalendar(db), oldEnd = endOf(own), entry = oldEnd ? await entryById(db, u.course_id) : null;
  // Änderungen am Stundenplan der Klasse nach dem bisherigen Ende kommen dazu (DATENMODELL 4.3)
  const times = await continued(db, u, timesOf(own), entry, oldEnd ? lastDay(entry, u.klass, oldEnd, parseJ(u.rows, [])) : null), params = { ...own, ...timesToParams(times) };
  if (own.end && !oldEnd) throw bad("Das Ende der Einheit liegt in den Rahmendaten vor ihrem Beginn – das berichtigt die Lehrkraft in der Plattform.");
  if (!oldEnd || !(hasTimes(own) || times.some((x) => x.weekdays.length))) throw bad("Die Einheit hat in den Rahmendaten noch kein Ende oder keinen Stundenplan – das trägt die Lehrkraft in der Plattform ein.");
  const raw = Array.isArray(opts.stunden) ? opts.stunden : [];
  if (raw.length > n) throw bad("Mehr neue Stunden (" + raw.length + ") als Termine (" + n + "): Jede neue Stunde braucht einen Termin – erhöhe termine (höchstens " + EXTEND_MAX + ") oder schicke weniger Stunden.");
  const names = !gs && raw.some((r) => r && r.kompetenz !== undefined) ? await unitCompetences(db, u) : [];
  const fresh = raw.map((r, k) => {
    const x = normalizeRows([r && typeof r === "object" ? { stundenfrage: r.stundenfrage, ablauf: r.ablauf, schritt: r.schritt } : {}], newUid)[0];
    if (!x || !x.stundenfrage) throw bad("Neue Stunde " + (k + 1) + ": Bitte stundenfrage und ablauf angeben.");
    if (!gs && r.kompetenz !== undefined) x.kompetenz = checkedCompetence(r.kompetenz, names, null, "Neue Stunde " + (k + 1) + ": ");
    return x;
  });
  const lessons = await linkedLessons(db, u.id, gs), stored = parseJ(u.rows, []), rows = fromLessons(stored, stored, lessons);
  // Termine nach dem Ende, die keine Zeile schon belegt (z. B. von Hand dahinter eingetragen)
  const after = slotsAfterEnd(withCalendar(params, cal, u.subject), n + rows.length, now), used = occupy(after, rows), slots = after.filter((s, i) => !used.has(i)).slice(0, n);
  if (slots.length < n) throw bad("Nach dem Ende der Einheit (" + fmtDay(params.end) + ") gibt es laut Stundenplan " + (slots.length ? "nur " + slots.length + (slots.length === 1 ? " weiteren Termin" : " weitere Termine") : "keinen weiteren Termin") + ".");
  const byRow = new Map(lessons.filter((l) => l.row && !l.cancelled).map((l) => [l.row, l]));
  // Zeilen ohne Termin (hat nur ihre Sitzung einen, steht er seit fromLessons auch in der Zeile)
  const undated = rows.map((r, i) => ({ r, i })).filter((x) => !x.r.date);
  const room = n - Math.min(undated.length, n);
  if (fresh.length > room) throw bad("Für " + fresh.length + (fresh.length === 1 ? " neue Stunde" : " neue Stunden") + " reichen die Termine nicht: " + Math.min(undated.length, n) + " von " + n +
    (n === 1 ? " Termin geht" : " Terminen gehen") + " zuerst an Stunden ohne Termin (" + undated.slice(0, n).map((x) => "Stunde " + (x.i + 1) + " „" + x.r.stundenfrage + "“").join(", ") + "). Erhöhe termine (höchstens " + EXTEND_MAX + ") oder schicke weniger Stunden.");
  let k = 0;
  const changed = [];
  for (const x of undated) {
    if (k >= n) break;
    const s = slots[k++];
    rows[x.i] = { ...x.r, date: s.date, time: s.time || null, minutes: s.minutes };
    changed.push({ i: x.i, fresh: false });
  }
  for (const r of fresh) { const s = slots[k++]; rows.push({ ...r, date: s.date, time: s.time || null, minutes: s.minutes }); changed.push({ i: rows.length - 1, fresh: true }); }
  const free = slots.slice(k), end = slots[n - 1].date, uids = new Set(changed.map((c) => rows[c.i].uid));
  const kept = timesToParams(timesUntil(times, lastDay(entry, u.klass, end, rows))), earlier = kept.before.length ? JSON.stringify(kept.before) : null;
  const fields = { params: JSON.stringify(storeParams({ ...params, weekdays: kept.weekdays, end })), ...(earlier !== (u.times_before ?? null) ? { times_before: earlier } : {}), ...rowFields(u, rows) };
  const rev = reviseData(u.revise);
  if (rev) fields.revise = JSON.stringify({ ...rev, undated: undatedUids(rows), undo: null });
  keepFields(u, fields, rows);   // extend_unit gibt auch Stunden einen Termin, die nach einem Ausfall ohne bleiben sollten
  // Sitzungen: nur, wenn die Einheit schon festgelegt ist
  const planned = u.status === "geplant";
  const toCreate = planned ? changed.map((c) => rows[c.i]).filter((r) => !byRow.has(r.uid)) : [];
  const newLessons = toCreate.map((r) => ({ id: randomId(8), code: generateCode(), title: cleanLine(r.stundenfrage, 200) || u.title || "Sitzung", date: r.date, min: r.minutes ?? null, row: r.uid, time: r.time || null }));
  const stmts = [], dated = lessons.filter((l) => !l.cancelled && l.row && uids.has(l.row));
  if (dated.length) stmts.push(mirrorStmt(db, rows, dated, now, u.id, ver));
  if (newLessons.length) {
    // Klasse und Eintrag aus der Einheit, in derselben Anweisung (Grundschule: course_id ist der Kurs)
    stmts.push(db.prepare("INSERT INTO lessons(id, subject, klass, course_id, title, topic, duration_min, lesson_date, ideas, homework, code, unit_id, unit_row, created_at, updated_at, start_time) " +
      "SELECT json_extract(x.value,'$.id'), u.subject, u.klass, CASE WHEN u.subject='" + GS_SUBJECT + "' THEN u.klass ELSE u.course_id END, json_extract(x.value,'$.title'), ?3, json_extract(x.value,'$.min'), json_extract(x.value,'$.date'), '', '', " +
      "json_extract(x.value,'$.code'), u.id, json_extract(x.value,'$.row'), ?4, ?4, json_extract(x.value,'$.time') FROM json_each(?5) x JOIN units u ON u.id=?1 AND u.version=?2 WHERE true ON CONFLICT DO NOTHING")
      .bind(u.id, ver, cleanLine(u.title || parseJ(u.plan, {}).titel || "", 500), now, JSON.stringify(newLessons)));
    // Begrüßung des Planungschats wie createLessonsBulk – in der Grundschule gibt es keinen Planungschat
    if (!gs) stmts.push(db.prepare("INSERT INTO chat(lesson_id, role, content, model, created_at) SELECT json_extract(value,'$.id'), 'assistant', json_extract(value,'$.g'), 'begruessung', ?2 FROM json_each(?1) " +
      "WHERE EXISTS(SELECT 1 FROM lessons l WHERE l.id=json_extract(value,'$.id'))")
      .bind(JSON.stringify(newLessons.map((x) => ({ id: x.id, g: greetingText({ subject: u.subject, klass: u.klass, durationMin: x.min }) }))), now));
  }
  const sets = Object.keys(fields).map((f, i) => f + "=?" + (i + 4));
  stmts.push(db.prepare("UPDATE units SET " + sets.join(", ") + ", updated_at=?2, source=?3, version=version+1 WHERE id=?1 AND version=?" + (Object.keys(fields).length + 4) + " RETURNING version")
    .bind(u.id, now, source, ...Object.values(fields), ver));
  stmts.push(db.prepare("SELECT id, unit_row FROM lessons WHERE unit_id=?1 AND cancelled=0").bind(u.id));
  const res = await db.batch(stmts);
  const last = (res[res.length - 2].results || [])[0];
  if (!last) {
    const cur = await db.prepare("SELECT version FROM units WHERE id=?1").bind(u.id).first();
    throw new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.", { version: cur ? cur.version : null });
  }
  const lessonOf = new Map((res[res.length - 1].results || []).map((x) => [x.unit_row, x.id]));
  const made = new Set(newLessons.filter((x) => lessonOf.get(x.row) === x.id).map((x) => x.row));
  const out = changed.map((c) => { const r = rows[c.i]; return { n: c.i + 1, uid: r.uid, stundenfrage: r.stundenfrage, date: r.date, time: r.time || null, minutes: r.minutes ?? null,
    lessonId: lessonOf.get(r.uid) || null, created: made.has(r.uid), fresh: c.fresh }; });
  return { version: last.version, oldEnd, end, rows: out, free, pending: planned ? out.filter((r) => !r.lessonId).length : 0 };
}
export async function routeUnitRowPut(c, id, uid) {
  await requireTeacher(c);
  const body = await readJson(c.request, 50000);
  if (!/^[a-f0-9]{8}$/.test(uid)) throw bad("Ungültige Zeile.");
  const row = await updateRow(c.db, id, uid, body, "lehrkraft", c.now);
  return json({ ok: true, row, unit: await unitFull(c.db, await getUnit(c.db, id)) });
}
export { lessonOut, isObj };
