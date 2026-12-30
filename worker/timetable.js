// timetable.js – Stundenplan ab einem Datum ändern (Umbau 3.H4, docs/umbau/DATENMODELL.md 6): je Klasse „bleibt“, „wird zu“, „entfällt“ und neue Termine ab einem gemeinsamen Tag. Die
// Einheiten folgen ihrer Klasse Termin für Termin, ihre kommenden Stunden verteilen sich nach der Nummer auf die neuen Termine (gerechnet wird in public/planning.js, ohne KI). Dieselbe
// Rechnung nutzen „Ab einer Woche tauschen“ (A-/B-Wochen einer Schule) und „Sitzungen jetzt verschieben“ (eine Einheit, nach „Nur speichern“).
// Ganz oder gar nicht: Alles steht in EINEM Batch, dessen erste Anweisung (guardStmt) ihn abbricht, wenn eine Einheit, eine Klasse oder die A-/B-Wochen nicht mehr die gelesenen sind. Die
// Vorschau speichert nichts; sie trägt eine Prüfsumme ihres Ergebnisses, und rechnet der Server beim Speichern etwas anderes aus (eine Sitzung hat begonnen, ein freier Tag kam dazu):
// 409 unit_conflict, und die Seite lädt sie neu. Protokolliert wird hier nichts; Meldungen an die Lehrkraft nennen Klasse und Zeit.
import { HttpError, bad, json, readJson, randomId, isId, isObj, sha256Hex } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { ENTRIES, KEY, COURSE_GONE, entriesOf, isCourseId, blankEntry, checkTimes, newGymEntry, memberStmts, saveStmts, createStmts, weekStmts, withWeekAnswer, spanOf, yearLabel } from "./classes.js";
import { newGsCourse, gsCourseOut } from "./gs.js";
import { calendarStmt, calendarOf, whoOf } from "./freedays.js";
import { paramsOf, reviseData, planRevise, settleRevise, pendingPlan, isDraft, lastDay, fromLessons, mirrorStmt, splitCompetences, rowsForTrash, trashFailed } from "./units.js";
import { liveNow, trashForCancel } from "./trash.js";
import { howFrom, planTrash, selbstlernChanges } from "./ausfall.js";
import { getSetting, setSettingStmt } from "./db.js";
import { GS_SUBJECT, berlinToday, addDays, mondayOf, isIsoDate, fmtDay, schoolYearOf, schoolYearInfo, groupKeyOf, courseGroupLabel, subjectName } from "../public/shared.js";
import { normalizeParams, normalizeWeekdays, storeParams, withCalendar, timesOf, timesToParams, timesAt, timesUntil, setTimesFrom, sameTimes, sameStates, sameTerm, usesWeeks, weekdaysOn, schoolOf, lessonBegun, pairsNew, pairsCrossed, followClass, continueTimes,
  setWeekFrom, endOf, unitPeriod, endLimit, besideOn, planTimesChange, longerEnd, keptUids, keepLeft, keptOf, TIMES_MAX } from "../public/planning.js";

const parseJ = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
const X = (k) => "json_extract(x.value,'$." + k + "')";
const BODY_MAX = 100000, UNITS_MAX = 200;
const conflict = (msg = "Inzwischen hat sich etwas geändert – die Vorschau wird neu geladen.", extra = {}) => new HttpError(409, "unit_conflict", msg, extra);

/* ---------- Lesen ----------
 * Alles in EINEM Batch. which = Unterabfrage mit den Kennungen der Klassen: ihr Stundenplan, ihre Einheiten und Sitzungen (auch die anderen Einheiten einer Klasse – ihr Beginn begrenzt
 * das Verteilen), dazu der Kalender beider Schulen, die Grundschulkurse und die Fach-Einstellungen. Ob schon die Live-Präsentation läuft, wird nur bei Sitzungen von heute mit einer PDF
 * gefragt, die noch nicht begonnen haben; eine Probe an einem früheren Tag hält keine Sitzung fest (liveNow) */
async function load(c, which, args) {
  const IDS = "(" + which + ")";
  const [cr, es, us, ls, gc, set] = await c.db.batch([
    calendarStmt(c.db),
    c.db.prepare(ENTRIES + " WHERE c.id IN " + IDS + " ORDER BY c.subject, c.group_key").bind(...args),
    c.db.prepare("SELECT id, subject, klass, course_id, title, params, times_before, rows, competences, version, revise FROM units WHERE course_id IN " + IDS + " ORDER BY created_at, id").bind(...args),
    c.db.prepare("SELECT l.id, l.course_id, l.unit_id, l.unit_row, l.title, l.lesson_date, l.start_time, l.duration_min, l.cancelled, l.created_at, (SELECT s.status FROM substitutes s WHERE s.lesson_id=l.id) AS sub, " +
      "EXISTS(SELECT 1 FROM files f WHERE f.lesson_id=l.id AND f.kind='file' AND f.mime='application/pdf') AS pdf FROM lessons l WHERE l.course_id IN " + IDS +
      " OR l.unit_id IN (SELECT u.id FROM units u WHERE u.course_id IN " + IDS + ") ORDER BY l.lesson_date, l.created_at, l.id").bind(...args),
    c.db.prepare("SELECT * FROM gs_courses"),
    c.db.prepare("SELECT value FROM settings WHERE key='subjects'"),
  ]);
  const today = berlinToday(c.now), lessons = (ls.results || []).map((l) => ({ id: l.id, courseId: l.course_id, unitId: l.unit_id || null, row: l.unit_row || null, title: l.title || "", date: l.lesson_date || null, time: l.start_time || null,
    minutes: l.duration_min ?? null, cancelled: !!l.cancelled, created: l.created_at || 0, selbstlern: l.sub === "selbstlern" || l.sub === "aktiv", pdf: !!l.pdf }));
  await Promise.all(lessons.filter((l) => l.pdf && !l.cancelled && l.date === today && !lessonBegun(l, c.now)).map(async (l) => { l.live = await liveNow(c, l.id, today); }));
  const units = (us.results || []).map((u) => {
    const own = lessons.filter((l) => l.unitId === u.id), params = normalizeParams(paramsOf(u)), stored = parseJ(u.rows, []).filter(Boolean), rows = fromLessons(stored, stored, own), rev = reviseData(u.revise);
    // keep: Stunden, die nach einem Ausfall ohne Termin bleiben sollen (DATENMODELL 7) – kein neuer Stundenplan gibt ihnen einen
    return { u, klass: u.klass, courseId: u.course_id, params, times: timesOf(params), rows, lessons: own, rev, keep: keepLeft(keptUids(rev), rows) };
  });
  // A-/B-Wochen so, wie sie in der Tabelle stehen (für guardStmt)
  const weekRows = JSON.stringify((cr.results || []).filter((x) => x.kind === "week").map((x) => x.id + x.date_from + x.label).sort());
  return { today, cal: calendarOf(cr), weekRows, entries: entriesOf(es), units, lessons, gs: new Map((gc.results || []).map((x) => [x.id, gsCourseOut(x)])), subjects: parseJ(((set.results || [])[0] || {}).value, {}) };
}

/* ---------- Angaben prüfen ---------- */
const lastOf = (today) => schoolYearOf(addDays(schoolYearOf(today).to, 1)).to;   // Ende des nächsten Schuljahres
/* „ab sofort“ (null) oder ein Tag ab heute: Vergangenes bleibt, wie es war */
function dayFrom(v, today) {
  if (v === null || v === undefined) return today;
  if (!isIsoDate(v)) throw bad("Bitte ein gültiges Datum eingeben.");
  if (v < today) throw bad("Bitte heute oder einen späteren Tag wählen. Was vorher war, bleibt, wie es ist.");
  if (v > lastOf(today)) throw bad("Bitte einen Tag bis zum Ende des nächsten Schuljahres (" + fmtDay(lastOf(today)) + ") wählen.");
  return v;
}
const termFrom = (t, label) => {
  if (t === null || t === undefined) return null;
  const [w] = normalizeWeekdays([t]);
  if (!w) throw bad(label + ": Ein Termin ist ungültig (Montag bis Freitag, 20 bis 240 Minuten).");
  return w;
};
/* terms = [{from, to}]: alter Termin → neuer (gleich: „bleibt“, null: „entfällt“; ohne alten: „+ Termin“). Die alten müssen genau die sein, die am Stichtag gelten */
function pairsFrom(terms, old, label) {
  if (!Array.isArray(terms) || terms.length > 3 * TIMES_MAX || !terms.every(isObj)) throw bad(label + ": Die Termine sind unvollständig.");
  const pairs = terms.map((p) => ({ from: termFrom(p.from, label), to: termFrom(p.to, label) })).filter((p) => p.from || p.to), was = pairs.filter((p) => p.from).map((p) => p.from);
  if (was.length !== old.length || !sameTimes(was, old)) throw conflict("Der Stundenplan von " + label + " hat sich inzwischen geändert – bitte neu laden.");
  if (pairs.some((p) => p.to && !p.to.time && !sameTerm(p.from, p.to))) throw bad(label + ": Bitte bei jedem neuen oder geänderten Termin den Beginn eintragen.");
  if (pairsNew(pairs).length > TIMES_MAX) throw bad(label + ": Höchstens " + TIMES_MAX + " Termine pro Woche.");
  return pairs;
}
const idList = (v, max) => { if (v === undefined) return new Set(); if (!Array.isArray(v) || v.length > max || !v.every(isId)) throw bad("Ungültige Angabe zu den Einheiten."); return new Set(v); };
const labelOf = (d, e) => (e.subject === GS_SUBJECT ? (d.gs.get(e.id) || {}).label || "Grundschule" : courseGroupLabel(e.group) + " (" + subjectName(e.subject) + ")");
/* Neue Klassen und Kurse: geprüft wie beim Anlegen auf ihrer Seite. Ihr Stundenplan gilt ab dem Stichtag, davor haben sie keinen. Ein gemischter Kurs übernähme die Einheiten seiner Klassen,
   und ihre leeren Einträge fielen samt Stundenplan weg (DATENMODELL 3.5): Haben sie schon Einheiten, Sitzungen oder je Termine, oder ändert diese Eingabe ihren Stundenplan, legt die Lehrkraft
   ihn zuerst auf der Seite der Klassen an */
async function freshFrom(c, d, list, year, from, ids) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > 30 || !list.every(isObj)) throw bad("Die neuen Klassen sind unvollständig.");
  const first = schoolYearInfo(year).from, out = [], seen = new Set();
  for (const x of list) {
    if (x.school === "gs") checkTimes(x.weekdays);   // am Gymnasium prüft newGymEntry
    const gs = x.school === "gs", made = gs ? newGsCourse(c.db, { ...x, schoolYear: year }, c.now) : newGymEntry(x, d.subjects, year), weekdays = gs ? made.settings.weekdays : made.weekdays;
    const entry = { ...made.entry, times: from === first ? [{ from, weekdays }] : [{ from: first, weekdays: [] }, { from, weekdays }] }, key = entry.subject + "|" + entry.group;
    const label = gs ? gsCourseOut({ ...made.course, id: entry.id, classes: JSON.stringify(made.course.classes), religion: made.course.religion ? 1 : 0, subject_name: made.course.subjectName, school_year: year }).label : courseGroupLabel(entry.group) + " (" + subjectName(entry.subject) + ")";
    if (!weekdays.length) throw bad(label + ": Bitte mindestens einen Termin eintragen.");
    if (seen.has(key)) throw bad(label + " steht doppelt in der Liste.");
    seen.add(key);
    out.push({ entry, course: made.course || null, members: made.members || null, stmt: made.stmt || null, label, weekdays, key: gs ? JSON.stringify(made.course) : key });
  }
  const keys = JSON.stringify(out.filter((x) => !x.stmt).map(({ entry: e }) => ({ s: e.subject, g: e.group, y: e.year }))), mixed = out.filter((x) => x.members);
  const [there, used] = await c.db.batch([
    c.db.prepare("SELECT c.id, c.subject, c.group_key FROM courses c WHERE EXISTS(SELECT 1 FROM json_each(?1) x WHERE " + KEY + ")").bind(keys),
    c.db.prepare("SELECT c.id, c.subject, c.group_key FROM courses c WHERE c.school_year=?1 AND (c.id IN (SELECT value FROM json_each(?2)) OR EXISTS(SELECT 1 FROM units u WHERE u.course_id=c.id) OR EXISTS(SELECT 1 FROM lessons l WHERE l.course_id=c.id)" +
      " OR EXISTS(SELECT 1 FROM course_times t WHERE t.course_id=c.id AND t.weekdays<>'[]'))")
      .bind(year, JSON.stringify([...ids])),
  ]);
  // derselbe Grundschulkurs noch einmal (etwa nach einer verlorenen Antwort): Auch ihn gibt es dann schon
  const same = out.find((x) => x.stmt && [...d.gs.values()].some((g) => g.schoolYear === year && g.label === x.label && g.description === x.course.description));
  if (same) throw new HttpError(409, "exists", same.label + " gibt es im Schuljahr " + year + " schon. Bitte wählen Sie den Kurs aus der Liste.");
  const old = (there.results || [])[0];
  if (old) throw new HttpError(409, "exists", courseGroupLabel(old.group_key) + " (" + subjectName(old.subject) + ") gibt es im Schuljahr " + year + " schon. Bitte wählen Sie die Klasse aus der Liste.", { courseId: old.id });
  for (const x of mixed) if ((used.results || []).some((r) => r.subject === x.entry.subject && x.members.includes(r.group_key)))
    throw bad(x.label + ": Zu einer Klasse dieses Kurses gibt es schon Einheiten, Sitzungen oder Termine. Bitte legen Sie den Kurs zuerst unter „Klassen & Unterrichtseinheiten“ an – danach können Sie hier seinen Stundenplan ändern.");
  return out;
}

/* ---------- Rechnen ---------- */
/* Die kommenden Stunden einer Einheit nach ihrem Stand times verteilen. Beginn und Ende zum Rechnen nach DATENMODELL 6 Nr. 3. Reichen die Termine nicht, bietet offer an, das Ende zu
   verlängern: {end, rest: so viele Stunden bleiben auch dann ohne Termin}; mit extend ist es verlängert (end). longer = Stände, die dann auch nach dem bisherigen Ende gelten */
function spread(c, cal, x, e, others, times, from, extend, longer = times) {
  const { period, half } = spanOf(e, x.klass), { start, end } = unitPeriod(x, others, from, period, half), lessons = x.lessons, base = storeParams(x.params);
  const calc = (list, to) => { const t = timesToParams(list); return withCalendar({ ...base, weekdays: t.weekdays, before: t.before, start, end: to }, cal, x.u.subject); };
  const run = (list, to) => planTimesChange({ params: calc(list, to), rows: x.rows, lessons, from, now: c.now, keep: x.keep }), open = (p) => p.undated.filter((uid) => !x.keep.includes(uid)).length;
  const plan = run(times, end), missing = open(plan), to = missing ? longerEnd(calc(longer, end), missing, endLimit(x, others, from, period, half), { from, now: c.now }) : null;
  if (!to) return { plan, times, params: calc(times, end), end: null, offer: null };
  const more = run(longer, to), offer = { end: to, rest: open(more) };
  return extend ? { plan: more, times: timesUntil(longer, to), params: calc(longer, to), end: to, offer } : { plan, times, params: calc(times, end), end: null, offer };
}
/* läuft die Einheit an diesem Tag noch, oder beginnt sie erst? */
function runsFrom(x, e, day) {
  const { period, half } = spanOf(e, x.klass), end = endOf(x.params) || (half ? period.to : null);
  return !end || end >= day || x.rows.some((r) => r.date && r.date >= day);
}
const firstDay = (x) => x.params.start || x.rows.map((r) => r.date).filter(Boolean).sort()[0] || null;

/* Änderung am Stundenplan → {kind, from, classes: [{e, label, old, next, times, replaced}], fresh, units: [{x, e, old, next, own, part, touched, draft, plan, times, end, offer, always}], weeks,
   loose: Klassen, deren Sitzungen ohne Einheit die Vorschau nennt} */
async function planChange(c, body) {
  const today = berlinToday(c.now), from = dayFrom(body.from, today), year = schoolYearOf(from).label, first = schoolYearInfo(year).from, list = body.classes === undefined ? [] : body.classes, extend = idList(body.extend, UNITS_MAX);
  if (!Array.isArray(list) || list.length > 100 || !list.every((k) => isObj(k) && isCourseId(k.id)) || new Set(list.map((k) => k.id)).size !== list.length) throw bad("Die Angaben zu den Klassen sind unvollständig.");
  const ids = list.map((k) => k.id), d = await load(c, "SELECT value FROM json_each(?1)", [JSON.stringify(ids)]), byId = new Map(d.entries.map((e) => [e.id, e])), classes = [], units = [];
  const fresh = await freshFrom(c, d, body.fresh, year, from, ids);
  for (const k of list) {
    const e = byId.get(k.id);
    if (!e) throw new HttpError(404, "not_found", COURSE_GONE);
    const label = labelOf(d, e), now = timesAt(e.times, from), old = now ? now.weekdays : [];
    if (e.year !== year) throw bad(label + " gehört nicht zum Schuljahr " + year + ", in dem der Stundenplan gelten soll.");
    const pairs = k.out === true ? old.map((w) => ({ from: w, to: null })) : pairsFrom(k.terms, old, label), next = pairsNew(pairs), set = setTimesFrom(e.times, from, next), times = set[0].from > first ? [{ from: first, weekdays: [] }, ...set] : set;
    if (sameStates(times, e.times) && !pairsCrossed(pairs).length) continue;   // nichts geändert
    classes.push({ e, label, old, next, times, pairs, now, replaced: e.times.filter((t) => t.from > from || (t.from === from && from > first && !sameTimes(t.weekdays, next))) });
  }
  // A-/B-Wochen: erste Antwort je Schule, wie beim Anlegen einer Klasse
  let cal = d.cal;
  const weekSql = [], answers = isObj(body.schoolWeek) ? body.schoolWeek : {};
  for (const [school, subject] of [["gym", ""], ["gs", GS_SUBJECT]]) {
    const lists = [...classes.filter((k) => schoolOf(k.e.subject) === school).map((k) => k.next), ...fresh.filter((k) => schoolOf(k.entry.subject) === school).map((k) => k.weekdays)];
    if (!lists.some(usesWeeks)) continue;
    weekSql.push(...(await weekStmts(c.db, subject, lists, answers[school], c.now)));
    cal = withWeekAnswer(cal, subject, answers[school]);
  }
  for (const k of classes) {
    const all = d.units.filter((x) => x.courseId === k.e.id), back = !k.old.length && k.now && k.e.times.some((t) => t.from < k.now.from && t.weekdays.length) ? k.now.from : null;
    for (const x of all) {
      const others = all.filter((o) => o !== x), start = firstDay(x), day = start && start > from ? start : from;
      const r = followClass({ times: x.times, course: k.e.times, from, weekdays: k.next, pairs: k.pairs, start, beside: besideOn(x, others, (o) => spanOf(k.e, o.klass))(day) });
      if (r.weekdays.length > TIMES_MAX) throw bad(k.label + ", Einheit „" + (x.u.title || "ohne Titel") + "“: Mit ihren eigenen Terminen wären es mehr als " + TIMES_MAX + " pro Woche. Bitte zuerst in den Rahmendaten der Einheit einen Termin entfernen.");
      const times = setTimesFrom(x.times, from, r.weekdays), runs = runsFrom(x, k.e, from), changed = !sameStates(times, x.times), draft = isDraft(x);
      // Die Klasse kehrt zurück, und das Ende der Einheit fiel in die Zeit ohne Stundenplan: Sie bekommt nur dann Termine, wenn die Lehrkraft sie verlängert
      const ended = !runs && !!back && !!endOf(x.params) && endOf(x.params) >= back && r.weekdays.length > 0 && x.rows.some((w) => !w.date && !x.keep.includes(w.uid)), info = { x, e: k.e, old: r.base, next: r.weekdays, own: r.own, part: r.part, always: !k.next.length };
      if (draft && runs && changed) units.push({ ...info, touched: true, draft: true, times, params: withCalendar({ ...storeParams(x.params), ...timesToParams(times) }, cal, x.u.subject), plan: null, end: null, offer: null });
      else if ((runs && changed) || ended) {
        const s = spread(c, cal, x, k.e, others, times, from, extend.has(x.u.id));
        if (!ended || s.offer) units.push({ ...info, touched: !ended || !!s.end, draft: false, ...s });
      } else if (runs && r.part) units.push({ ...info, touched: false, draft: false, times: x.times, plan: null, end: null, offer: null });
    }
  }
  return { kind: "plan", d, cal, from, classes, fresh, loose: classes.map((k) => k.e), units, weeks: null, weekSql };
}
/* „Sitzungen jetzt verschieben“: nur diese Einheit, nach ihrem gespeicherten Stand, ab dem älteren der ausstehenden Einträge, frühestens ab heute */
async function planUnit(c, body) {
  if (!isId(body.unitId)) throw new HttpError(404, "not_found", "Diese Unterrichtseinheit gibt es nicht (mehr).");
  const d = await load(c, "SELECT course_id FROM units WHERE id=?1", [body.unitId]), x = d.units.find((y) => y.u.id === body.unitId), extend = idList(body.extend, 1);
  if (!x) throw new HttpError(404, "not_found", "Diese Unterrichtseinheit gibt es nicht (mehr).");
  if (body.baseVersion !== x.u.version) throw conflict("Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.", { version: x.u.version });
  const due = x.rev && x.rev.open ? pendingPlan(x.rev) : null;
  if (!due) throw bad("Die Sitzungen dieser Einheit liegen schon auf den Terminen ihres Stundenplans.");
  const from = due.date > d.today ? due.date : d.today, e = d.entries[0] || blankEntry(x.u.subject, groupKeyOf(x.klass), schoolYearOf(from).label), others = d.units.filter((o) => o !== x);
  return { kind: "unit", d, cal: d.cal, from, classes: [], fresh: [], loose: [], weeks: null, weekSql: [], units: [again(c, d, d.cal, x, e, others, from, extend)] };
}
/* eine Einheit, deren Stand bleibt, neu verteilen; verlängert bekommt sie auch, was sich danach am Stundenplan ihrer Klasse ändert */
function again(c, d, cal, x, e, others, from, extend) {
  const { period, half } = spanOf(e, x.klass), last = unitPeriod(x, others, from, period, half).end, now = (timesAt(x.times, from) || { weekdays: [] }).weekdays;
  const s = spread(c, cal, x, e, others, x.times, from, extend.has(x.u.id), continueTimes(x.times, e.times, last, null, besideOn(x, others, (o) => spanOf(e, o.klass))));
  return { x, e, old: now, next: now, own: [], part: false, always: false, touched: true, draft: false, ...s };
}
/* A- und B-Wochen einer Schule ab einem Montag (DATENMODELL 4.2): Es ändert sich nur school_weeks; neu verteilt werden die Einheiten mit Terminen, die nur in A- oder B-Wochen stattfinden */
async function planWeek(c, body) {
  const today = berlinToday(c.now), { school, week } = body, extend = idList(body.extend, UNITS_MAX);
  if (school !== "gym" && school !== "gs") throw bad("Bitte die Schule wählen.");
  if (week !== "A" && week !== "B") throw bad("Bitte angeben, ob es eine A- oder eine B-Woche ist.");
  if (!isIsoDate(body.monday)) throw bad("Bitte ein gültiges Datum eingeben.");
  const from = mondayOf(body.monday);
  if (from < mondayOf(today)) throw bad("Bitte diese oder eine spätere Woche wählen. Was vorher war, bleibt, wie es ist.");
  if (from > lastOf(today)) throw bad("Bitte eine Woche bis zum Ende des nächsten Schuljahres (" + fmtDay(lastOf(today)) + ") wählen.");
  const has = (col) => "instr(COALESCE(" + col + ",''), '\"week\"')>0", mine = (a) => "(" + a + ".subject='" + GS_SUBJECT + "')=" + (school === "gs" ? 1 : 0);
  const d = await load(c, "SELECT t.course_id FROM course_times t JOIN courses k ON k.id=t.course_id WHERE " + mine("k") + " AND k.school_year>=?1 AND " + has("t.weekdays") + " UNION SELECT v.course_id FROM units v WHERE " + mine("v") + " AND (" + has("v.params") + " OR " + has("v.times_before") + ")", [yearLabel(c.now)]);
  const old = d.cal.weeks[school], rows = setWeekFrom(old, from, week), cal = { ...d.cal, weeks: { ...d.cal.weeks, [school]: rows } }, units = [], changed = JSON.stringify(rows) !== JSON.stringify(old);
  const usesOn = (times) => times.some((t, i) => usesWeeks(t.weekdays) && !(times[i + 1] && times[i + 1].from <= from)), entries = changed ? d.entries.filter((e) => schoolYearInfo(e.year).to >= from) : [];
  for (const e of entries) {
    const all = d.units.filter((x) => x.courseId === e.id);
    for (const x of all) if (usesOn(x.times) && runsFrom(x, e, from) && !isDraft(x)) units.push(again(c, d, cal, x, e, all.filter((o) => o !== x), from, extend));
  }
  return { kind: "week", d, cal, from, classes: [], fresh: [], loose: entries.filter((e) => usesOn(e.times)), units, weekSql: [], weeks: { school, monday: from, week, rows, changed, replaced: old.filter((w) => w.monday > from) } };
}
const planFor = (c, body) => (body.unitId !== undefined ? planUnit(c, body) : body.school !== undefined ? planWeek(c, body) : planChange(c, body));

/* ---------- Vorschau ---------- */
const place = (l) => ({ date: l.date, time: l.time || null });
/* Selbstlern-Phasen einer Klasse, deren Termin oder deren folgende Sitzung sich ändert (selbstlernChanges in ausfall.js) */
function selbstlernOf(r, courseId) {
  const moved = new Map(r.units.filter((u) => u.touched && u.plan).flatMap((u) => u.plan.moves.filter((m) => m.lessonId).map((m) => [m.lessonId, m.to || { date: null, time: null }])));
  return selbstlernChanges(r.d.lessons.filter((l) => l.courseId === courseId), moved);
}
/* Klasse aus dem Stundenplan genommen (DATENMODELL 7): kommende Sitzungen ihrer Einheiten, die dadurch ihren Termin verlieren. Gibt es welche, fragt die Vorschau, was mit ihnen geschehen soll */
const lostOf = (u) => (u.always && u.touched && u.plan ? u.plan.moves.filter((m) => !m.to && m.lessonId) : []);
const asksOf = (r, e) => r.units.filter((u) => u.e === e).reduce((n, u) => n + lostOf(u).length, 0);
/* how = {<Kennung der Klasse>: „undated“ | „trash“} aus der Anfrage; fehlt eine Antwort: 409 ask_how */
function answersFrom(r, how) {
  if (how !== undefined && !isObj(how)) throw bad("Die Antworten zu den Klassen sind unvollständig.");
  const out = new Map();
  for (const k of r.classes) {
    const n = k.next.length ? 0 : asksOf(r, k.e), a = howFrom((how || {})[k.e.id], ["undated", "trash"]);
    if (n && !a) throw new HttpError(409, "ask_how", k.label + " steht dann nicht mehr im Stundenplan. " + ASK_OUT, { courseId: k.e.id });
    if (n) out.set(k.e.id, a);
  }
  return out;
}
const ASK_OUT = "Bitte wählen Sie in der Vorschau, was mit den kommenden Sitzungen geschehen soll. Gespeichert ist noch nichts.";
/* Klausurtermin ab heute, der bisher auf einem Unterrichtstag lag und jetzt nicht mehr – auch bei einem Entwurf (ein Tausch der laufenden Woche gilt schon ab Montag) */
const teachesOn = (params, day) => weekdaysOn(params, day).some((w) => addDays(mondayOf(day), w.day - 1) === day);
function examOf(r, u) {
  const day = u.x.params.exam;
  return day && day >= r.from && day >= r.d.today && u.params && teachesOn(withCalendar(paramsOf(u.x.u), r.d.cal, u.x.u.subject), day) && !teachesOn(u.params, day) ? day : null;
}
function view(r) {
  const loose = new Map(r.loose.map((e) => [e.id, labelOf(r.d, e)])), linked = new Set(r.d.units.flatMap((x) => x.rows.map((w) => x.u.id + w.uid)));
  return {
    kind: r.kind, from: r.from, today: r.d.today, weeks: r.weeks && { school: r.weeks.school, monday: r.weeks.monday, week: r.weeks.week, changed: r.weeks.changed, replaced: r.weeks.replaced },
    classes: [...r.classes.map((k) => ({ id: k.e.id, label: k.label, old: k.old, next: k.next, out: !k.next.length, fresh: false, crossed: pairsCrossed(k.pairs), replaced: k.replaced, ask: k.next.length ? 0 : asksOf(r, k.e) })),
      ...r.fresh.map((k) => ({ id: null, label: k.label, old: [], next: k.weekdays, out: false, fresh: true, crossed: [], replaced: [], ask: 0 }))],
    units: r.units.map((u) => {
      const w = whoOf(u.x.u.subject, u.x.klass, r.d.gs), p = u.plan;
      return { id: u.x.u.id, courseId: u.x.courseId || null, title: u.x.u.title || "", school: w.school, label: w.label, fach: w.subject, version: u.x.u.version, old: u.old, next: u.next, own: u.own, part: u.part, touched: u.touched, draft: u.draft,
        moves: p && u.touched ? p.moves.map(({ n, title, lessonId, from, to }) => ({ n, title, lessonId, from, to })) : [], undated: p ? p.undatedRows.filter((w) => !u.x.keep.includes(w.uid)).map(({ n, title }) => ({ n, title })) : [], kept: keptOf(p ? p.rows : u.x.rows, u.x), lengths: p && u.touched ? p.lengthChanges.map(({ n, title, from, to }) => ({ n, title, from, to })) : [],
        exam: u.touched ? examOf(r, u) : null, end: endOf(u.x.params), offer: u.offer, extended: !!u.end };
    }),
    selbstlern: [...new Set(r.units.map((u) => u.x.courseId))].flatMap((id) => selbstlernOf(r, id)),
    // Sitzungen ohne Einheit bleiben, wo sie sind
    loose: r.d.lessons.filter((l) => loose.has(l.courseId) && !l.cancelled && l.date && l.date >= r.from && !(l.unitId && l.row && linked.has(l.unitId + l.row)))
      .map((l) => ({ lessonId: l.id, label: loose.get(l.courseId), title: l.title, ...place(l) })),
  };
}
/* Prüfsumme des Ergebnisses: gelesene Versionen und alles, was gespeichert würde – ohne zufällige Kennungen, für beide Knöpfe dieselbe */
const checkOf = (r) => sha256Hex(JSON.stringify([r.kind, r.from, r.d.weekRows, r.weeks && r.weeks.rows, r.classes.map((k) => [k.e.id, k.e.updatedAt, k.times]), r.fresh.map((k) => [k.key, k.entry.size, k.members, k.entry.times]),
  r.units.map((u) => [u.x.u.id, u.x.u.version, u.touched, u.times, u.end, u.offer, u.plan && u.plan.rows.map((w) => [w.uid, w.date, w.time, w.minutes])])]));

/* ---------- Speichern ---------- */
/* Bedingung für alles zusammen: jede betroffene Einheit hat noch die gelesene Version, jede Klasse noch den gelesenen Stand und keine weitere Einheit (sie hätte noch den alten Stundenplan),
   jede neue Klasse gibt es noch nicht (ein Grundschulkurs hat keinen Schlüssel: Soll einer entstehen, sind es noch so viele wie gelesen), und die A-/B-Wochen sind dieselben. guardStmt bricht den Batch sonst mit einem Fehler ab (json('-')): Dann gilt keine seiner Anweisungen */
const HOLDS = "(NOT EXISTS(SELECT 1 FROM json_each(?1) x LEFT JOIN units u ON u.id=" + X("id") + " WHERE u.version IS NOT " + X("v") + ") AND NOT EXISTS(SELECT 1 FROM json_each(?2) x LEFT JOIN courses c ON c.id=" + X("id") + " WHERE c.updated_at IS NOT " + X("u") + ") " +
  "AND NOT EXISTS(SELECT 1 FROM json_each(?2) x JOIN units u ON u.course_id=" + X("id") + " WHERE u.id NOT IN (SELECT value FROM json_each(?5))) AND (?6 IS NULL OR (SELECT COUNT(*) FROM gs_courses)=?6) " +
  "AND NOT EXISTS(SELECT 1 FROM json_each(?3) x JOIN courses c ON " + KEY + ") AND (SELECT json_group_array(w) FROM (SELECT school||monday||week AS w FROM school_weeks ORDER BY w)) IS ?4)";
const holdArgs = (r) => [JSON.stringify(r.units.map((u) => ({ id: u.x.u.id, v: u.x.u.version }))), JSON.stringify(r.classes.map((k) => ({ id: k.e.id, u: k.e.updatedAt }))),
  JSON.stringify(r.fresh.map(({ entry: e }) => ({ s: e.subject, g: e.group, y: e.year }))), r.d.weekRows, JSON.stringify(r.d.units.map((x) => x.u.id)), r.fresh.some((k) => k.course) ? r.d.gs.size : null];
const guardStmt = (db, args) => db.prepare("SELECT json(CASE WHEN " + HOLDS + " THEN '1' ELSE '-' END) AS ok").bind(...args);
/* Was an einer Einheit gespeichert wird → Felder oder null (nichts). shift = verteilen; sonst bleiben ihre Stunden stehen, und der Eintrag sagt, dass das noch aussteht */
function unitFields(c, r, u, shift, how) {
  // Klasse herausgenommen, Antwort „In den Papierkorb“: Die Stunden mit Sitzung verschwinden aus der Einheit (out), solche ohne bleiben ohne Termin
  const { x, plan } = u, byRow = new Map(x.lessons.filter((l) => l.row && !l.cancelled).map((l) => [l.row, l])), out = how === "trash" ? planTrash(plan.rows, lostOf(u).map((m) => m.uid), byRow) : null;
  const old = parseJ(x.u.params, {}), moves = !!plan && (shift || u.always), rows = out ? out.rows : moves ? plan.rows : null, undated = (rows || x.rows).filter((w) => !w.date).map((w) => w.uid);
  // liegt danach keine Stunde mehr hinter dem Ende der Einheit, hat sie auch keinen Stand von dort (DATENMODELL 4.3)
  const times = timesUntil(u.times, lastDay(u.e, x.klass, u.end || endOf(x.params), rows || x.rows)), t = timesToParams(times);
  const item = plan && plan.moves.length ? { id: randomId(4), kind: "plan", date: r.from, moved: moves ? plan.moved : 0, ...(out && out.gone.length ? { trashed: out.gone.length } : {}), ...(moves ? {} : { pending: true }), at: c.now, lengths: moves && !out ? plan.lengthChanges.map(({ uid, n, from, to }) => ({ uid, n, from, to })) : [] } : null;
  const rev = r.kind === "unit" ? settleRevise(x.rev, plan, undated) : x.rev || item ? planRevise(x.rev, r.from, item, undated) : null;
  const cols = out ? splitCompetences(x.u, rows) : null, next = { params: JSON.stringify({ ...storeParams(old), weekdays: t.weekdays, ...(u.end ? { end: u.end } : {}) }), before: t.before.length ? JSON.stringify(t.before) : null, rows: rows ? JSON.stringify(cols ? cols.rows : rows) : x.u.rows, competences: cols ? cols.competences : x.u.competences ?? null, revise: rev ? JSON.stringify(rev) : null };
  // nichts zu speichern: Stand, Stunden, Ende und Hinweis bleiben (Tausch der A-/B-Woche, der an den Terminen dieser Einheit nichts ändert)
  const same = r.kind !== "unit" && sameStates(times, x.times) && !u.end && !item && (!rev || (rev.open === x.rev.open && rev.items.length === x.rev.items.length));
  return same ? null : { id: x.u.id, v: x.u.version, ...next, moved: rows, item, gone: out ? rowsForTrash(x.u, x.rows, out.gone, byRow, item && item.id) : [] };
}
/* key = Kennung dieses Speicherns (oder null) → Antwort {from, units}. Derselbe Batch hebt sie einen Tag lang in settings auf (saved); was älter ist, räumt er weg */
const SAVED = "timetable:", KEEP_MS = 24 * 3600e3;
async function store(c, r, shift, key, how) {
  const args = holdArgs(r), stmts = [guardStmt(c.db, args)], list = r.units.filter((u) => u.touched).map((u) => ({ u, f: unitFields(c, r, u, shift, lostOf(u).length ? how.get(u.e.id) : null) })).filter((y) => y.f), gone = list.flatMap(({ f }) => f.gone);
  // je Einheit: Stunden mit neuem Tag oder Beginn (moved), ohne Termin (lost), im Papierkorb (trashed, nur dann) und mit anderer Länge (sized); nichts davon, wenn die Sitzungen liegen geblieben sind
  const answer = { from: r.from, units: list.map(({ u: { plan }, f }) => ({ id: f.id, ...(f.moved ? { moved: plan.moved, lost: plan.moves.filter((m) => !m.to).length - f.gone.length, ...(f.gone.length ? { trashed: f.gone.length } : {}), sized: plan.lengthChanges.length } : { moved: 0, lost: 0, sized: 0 }), pending: !!(f.item && f.item.pending) })) };
  if (key) stmts.push(c.db.prepare("DELETE FROM settings WHERE key GLOB ?1 AND CASE WHEN json_valid(value) THEN json_extract(value,'$.at')<?2 ELSE 1 END").bind(SAVED + "*", c.now - KEEP_MS), setSettingStmt(c.db, SAVED + key, { at: c.now, answer }));
  for (const k of r.fresh) {
    if (k.stmt) stmts.push(k.stmt);
    if (k.members) { const m = await memberStmts(c.db, [{ entry: k.entry, isNew: true, members: k.members }], c.now); stmts.push(...m.before, ...m.move, ...m.after); }
    else stmts.push(...createStmts(c.db, [k.entry], c.now));
  }
  if (r.classes.length) stmts.push(...saveStmts(c.db, r.classes.map((k) => ({ ...k.e, times: k.times })), c.now));
  stmts.push(...r.weekSql);
  if (r.weeks) {
    const rows = JSON.stringify(r.weeks.rows.map((w) => ({ m: w.monday, w: w.week })));
    stmts.push(c.db.prepare("DELETE FROM school_weeks WHERE school=?1 AND monday NOT IN (SELECT " + X("m") + " FROM json_each(?2) x)").bind(r.weeks.school, rows),
      c.db.prepare("INSERT INTO school_weeks(school, monday, week, created_at, updated_at) SELECT ?1, " + X("m") + ", " + X("w") + ", ?3, ?3 FROM json_each(?2) x WHERE true ON CONFLICT(school, monday) DO UPDATE SET week=excluded.week, updated_at=excluded.updated_at " +
        "WHERE school_weeks.week IS NOT excluded.week").bind(r.weeks.school, rows, c.now));
  }
  const trash = gone.length ? await trashForCancel(c, gone) : null;
  if (trash) { stmts.splice(1, 0, trash.guard); stmts.push(...trash.stmts); }
  // Datum, Beginn und Dauer der Sitzungen folgen den Zeilen; die Einheiten kommen zuletzt (mirrorStmt gilt nur für ihre gelesene Version)
  for (const { u, f } of list) if (f.moved && u.x.lessons.length) stmts.push(mirrorStmt(c.db, f.moved, u.x.lessons, c.now, f.id, f.v));
  if (list.length) stmts.push(c.db.prepare("UPDATE units SET params=" + X("params") + ", times_before=" + X("before") + ", rows=" + X("rows") + ", competences=" + X("competences") + ", revise=" + X("revise") + ", version=version+1, updated_at=?2, source='lehrkraft' FROM json_each(?1) x WHERE units.id=" + X("id") +
    " AND units.version=" + X("v")).bind(JSON.stringify(list.map(({ f: { moved, item, gone: _, ...y } }) => y)), c.now));
  try { await c.db.batch(stmts); }
  catch (e) {
    const now = await c.db.prepare("SELECT " + HOLDS + " AS ok").bind(...args).first(), err = trash ? await trashFailed(trash, e) : e;
    throw now && now.ok ? err : conflict();
  }
  return answer;
}

/* ---------- Routen ---------- */
/* POST /api/teacher/timetable/preview – {from: Tag|null (ab sofort), classes: [{id, terms: [{from, to}], out?}], fresh?: [neue Klasse wie POST /api/teacher/courses], schoolWeek?: {gym?, gs?: {monday,
   week}}, extend?: [unitId]} oder {unitId, baseVersion, extend?} oder {school, monday, week, extend?} → {preview, check} (view). Speichert nichts */
export async function routeTimetablePreview(c) {
  await requireTeacher(c);
  const r = await planFor(c, bodyOf(await readJson(c.request, BODY_MAX)));
  return json({ ok: true, preview: view(r), check: await checkOf(r) });
}
/* POST /api/teacher/timetable – dieselben Angaben, dazu check aus der Vorschau, shift (true: Sitzungen verteilen, false: nur speichern), how ({<Kennung>: „undated“|„trash“} je
   herausgenommener Klasse mit kommenden Sitzungen, sonst 409 ask_how; gilt bei beiden) und key (16 Hex-Zeichen, die Kennung dieses Speicherns)
   → {from, units: [{id, moved, lost, trashed?, sized, pending}]} */
export async function routeTimetableSave(c) {
  await requireTeacher(c);
  const body = bodyOf(await readJson(c.request, BODY_MAX));
  if (body.school !== undefined) throw bad("Die Angaben zum Stundenplan sind unvollständig.");
  return save(c, body);
}
/* PUT /api/teacher/school-weeks – {school: "gym"|"gs", monday, week: „A“|„B“, check, shift, extend?, key?}: A- und B-Wochen ab dieser Woche. Zweimal dasselbe ändert nichts mehr */
export async function routeSchoolWeeksPut(c) {
  await requireTeacher(c);
  const { school = null, monday, week, check, shift, extend, key } = bodyOf(await readJson(c.request, 20000));
  return save(c, { school, monday, week, check, shift, extend, key });
}
const bodyOf = (body) => { if (!isObj(body)) throw bad("Die Anfrage ist leer."); return body; };
/* Ging die Antwort verloren, schickt die Seite dasselbe mit derselben Kennung noch einmal: Dann kommt die Antwort von damals, und gespeichert wird nichts mehr. War der erste Versuch da noch
   unterwegs, passt danach nichts mehr zur Vorschau – auch dann zählt seine Antwort */
async function save(c, body) {
  const unit = body.unitId !== undefined, { key = null } = body;
  if (typeof body.check !== "string" || (!unit && typeof body.shift !== "boolean")) throw bad("Bitte zuerst die Vorschau anzeigen.");
  if (key !== null && !isId(key)) throw bad("Die Kennung des Speicherns ist ungültig.");
  const saved = async () => { const x = key ? await getSetting(c.db, SAVED + key) : null; return x && x.answer ? json({ ok: true, ...x.answer }) : null; }, before = await saved();
  if (before) return before;
  try {
    const r = await planFor(c, body);
    if (r.weeks && !r.weeks.changed) return (await saved()) || json({ ok: true, from: r.from, units: [] });
    if (body.check !== (await checkOf(r))) throw conflict();
    if (r.kind === "plan" && !r.classes.length && !r.fresh.length) throw bad("Mit Ihren Eingaben ändert sich am Stundenplan nichts.");
    return json({ ok: true, ...(await store(c, r, unit || body.shift, key, answersFrom(r, body.how))) });
  } catch (e) {
    const late = await saved();
    if (late) return late;
    throw e;
  }
}
