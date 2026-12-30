// planning.js – Unterrichtseinheiten (Leupold-Schema + Ablaufplan), Terminberechnung, Claude-Prompts (Selbstlern-Phase: public/selbstlern.js).
// Gemeinsam für Browser und Worker (keine DOM-Zugriffe).
import { subjectName, gradeInfo, classShort, classPath, isAnalogClass, ANALOG_RULE, fmtDay, addDays, isIsoDate, isClockTime, PORTAL_RULES, PORTAL_EXAMPLE, PORTAL_TEACHER_RULE, FEIBEITSBLATT_INFO, FB_IMAGE_PLAN, FB_BOX_PLAN, fbCheckPlan, materialDesignText,
  SYSTEM_PROMPT_ROLE, UNIT_RULE_BASE, STOP_LINE, lessonContext, teacherWishes, groupShort, subjectShort, isValidSubject, isValidClass, clockMinutes, minutesClock, mondayOf, isWeekend,
  GS_SUBJECT, isGsCourseId, klassForNewUnit, parentOpensAt, berlinToday, rowNumber, lessonPast, lessonStarted, schoolYearInfo, stopParts, stopNoteOf, stopNoteText, cleanStopNote, STOP_CHOICE_TEXT, STOP_CHOICES, stopDecidedOn, summarySaveStep, SUMMARY_FALLBACK, daysBetween, hasTermCards, plenumRule } from "./shared.js";
import { bringSaveStep } from "./bring.js";
import { shareSaveStep } from "./sharelib.js";
import { teacherPlanSaveStep } from "./teacherplan.js";
import { termsSaveStep, termsOpenText } from "./terms.js";
import { phaseTextsSaveStep, PHASE_TEXTS_REVISION } from "./phasetexts.js";
import { knowledgeSaveStep, KNOWLEDGE_FALLBACK, KNOWLEDGE_REVISION, hasKnowledge } from "./knowledge.js";
import { collectPlanningRule } from "./collects.js";
import { wippePlanningRule } from "./wippe.js";
import { isSek1Class } from "./bases-detect.js";
export { UNIT_RULE } from "./shared.js";

export const WEEKDAYS = [{ d: 1, n: "Montag" }, { d: 2, n: "Dienstag" }, { d: 3, n: "Mittwoch" }, { d: 4, n: "Donnerstag" }, { d: 5, n: "Freitag" }];
const wdName = (d) => (WEEKDAYS.find((w) => w.d === d) || {}).n || "";
const str = (v, max) => { const s = typeof v === "string" ? v : v == null ? "" : String(v); return max && s.length > max ? s.slice(0, max) : s; };
const clip = (s, n) => { s = str(s); return s.length > n ? s.slice(0, n) + " […gekürzt]" : s; };

/* ---------- Rahmendaten und Termine ---------- */
// params = { start, end, exam, weekdays: [{day 1–5, minutes, time? „HH:MM“, week? „A“|„B“}], breaks: [{from, to, label}], notes, cancelled?: [{date, time}] }
// Nur zum Rechnen und Ausliefern kommen dazu (nie gespeichert: storeParams; nie aus einer Anfrage übernommen):
//            before?: [{until, weekdays}] – frühere Stände des Stundenplans (units.times_before), schoolBreaks?: [{from, to, label}] – unterrichtsfreie Tage der
//            Schule aus den Einstellungen, abWeeks?: [{monday, week}] – welche Woche dieser Schule eine A-Woche ist (nur, wenn ein Termin „week“ hat)
export const CANCEL_MAX = 60;   // höchstens so viele Ausfälle je Einheit
const breakList = (raw, max) => (Array.isArray(raw) ? raw : []).slice(0, max)
  .map((b) => ({ from: isIsoDate(b && b.from) ? b.from : null, to: isIsoDate(b && (b.to || b.from)) ? b.to || b.from : null, label: str(b && b.label, 80) }))
  .filter((b) => b.from && b.to && b.to >= b.from);
/* Termine pro Woche: week „A“ bzw. „B“ = nur in dieser Woche (Umbau 3.H2) – der Schlüssel nur dann, sonst findet der Termin jede Woche statt */
export const TIMES_MAX = 10, TIMES_BEFORE_MAX = 10;
const isWeekLetter = (w) => w === "A" || w === "B";
export function normalizeWeekdays(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, TIMES_MAX)
    .map((w) => ({ day: Number(w && w.day), minutes: Number(w && w.minutes), time: isClockTime(w && w.time) ? w.time : null, ...(isWeekLetter(w && w.week) ? { week: w.week } : {}) }))
    .filter((w) => Number.isInteger(w.day) && w.day >= 1 && w.day <= 5 && Number.isInteger(w.minutes) && w.minutes >= 20 && w.minutes <= 240);
}
const byKeyAsc = (k) => (a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0);
/* Zeilen aus school_weeks einer Schule: gültige, nach Montag aufsteigend */
export const cleanWeeks = (raw) => (Array.isArray(raw) ? raw : []).filter((x) => x && isIsoDate(x.monday) && isWeekLetter(x.week)).map((x) => ({ monday: mondayOf(x.monday), week: x.week })).sort(byKeyAsc("monday"));
export function normalizeParams(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const date = (v) => (isIsoDate(v) ? v : null);
  const weekdays = normalizeWeekdays(p.weekdays);
  const breaks = breakList(p.breaks, 30);
  // ausgefallene Termine (nur von der Plattform gesetzt; seit dem Umbau 3.H4 beide Schulen) – der Schlüssel nur, wenn es welche gibt
  const cancelled = (Array.isArray(p.cancelled) ? p.cancelled : []).slice(0, CANCEL_MAX)
    .map((x) => ({ date: date(x && x.date), time: isClockTime(x && x.time) ? x.time : null })).filter((x) => x.date);
  // unterrichtsfreie Tage der Schule (Nachtrag 24) – der Schlüssel nur, wenn es welche gibt; gespeichert wird er nie (storeParams)
  const schoolBreaks = breakList(p.schoolBreaks, FREE_DAYS_MAX);
  // frühere Stände des Stundenplans und A-/B-Wochen der Schule (Umbau 3.H2) – ebenso nur, wenn es sie gibt, und nie gespeichert
  const before = (Array.isArray(p.before) ? p.before : []).map((x) => ({ until: date(x && x.until), weekdays: normalizeWeekdays(x && x.weekdays) })).filter((x) => x.until).sort(byKeyAsc("until")).slice(-TIMES_BEFORE_MAX);
  const abWeeks = cleanWeeks(p.abWeeks);
  return { start: date(p.start), end: date(p.end), exam: date(p.exam), weekdays, breaks, notes: str(p.notes, 2000), ...(cancelled.length ? { cancelled } : {}),
    ...(before.length ? { before } : {}), ...(schoolBreaks.length ? { schoolBreaks } : {}), ...(abWeeks.length ? { abWeeks } : {}) };
}
/* Kurseinstellungen (course_settings; beide Schulformen): Stundenplan wie units.params.weekdays und Schülerzahl (1–60, null = nicht eingetragen).
 * requireTime (Grundschule): jeder Termin braucht eine Uhrzeit – daraus ergibt sich, ab wann Eltern eine Sitzung sehen. Wirft deutsche Meldungen. */
export const CLASS_SIZE_MAX = 60;
export function normalizeCourseSettings(raw, { requireTime = false } = {}) {
  const r = raw && typeof raw === "object" ? raw : {};
  const weekdays = normalizeParams({ weekdays: r.weekdays }).weekdays;
  const v = r.classSize;
  let classSize = null;
  if (v !== null && v !== undefined && v !== "") {
    const n = typeof v === "number" ? v : typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > CLASS_SIZE_MAX) throw new Error("Die Schülerzahl muss zwischen 1 und 60 liegen.");
    classSize = n;
  }
  if (requireTime && weekdays.some((w) => !w.time)) throw new Error("Bitte bei jedem Termin die Uhrzeit eintragen – daraus ergibt sich, ab wann Eltern eine Sitzung sehen können.");
  return { weekdays, classSize };
}
/* ---------- A-/B-Wochen und Stände des Stundenplans (Umbau 3.H2, docs/umbau/DATENMODELL.md 4) ----------
 * Ein Termin mit week „A“ oder „B“ findet nur in dieser Woche statt. Welche Woche eine A-Woche ist, steht je Schule in school_weeks: Die Woche ab einem Montag
 * ist diese Woche, danach wechselt es jede Kalenderwoche, auch über Ferien hinweg (die Nummer der Kalenderwoche taugt dafür nicht: Auf KW 53 folgt KW 1).
 * Ein Stundenplan kann sich im Schuljahr ändern: Der jüngste Stand steht in params.weekdays, die früheren in params.before mit dem letzten Tag, an dem sie
 * gelten. In der Klasse sind es Zeilen mit „gültig ab“ (course_times). Beides lässt sich als Liste [{from, weekdays}] lesen (from = null: von Anfang an). */
export const WEEK_TEXT = { A: "nur A-Woche", B: "nur B-Woche" };
export const usesWeeks = (weekdays) => (Array.isArray(weekdays) ? weekdays : []).some((w) => !!w && isWeekLetter(w.week));
const paramsUseWeeks = (p) => usesWeeks(p.weekdays) || (Array.isArray(p.before) ? p.before : []).some((x) => !!x && usesWeeks(x.weekdays));
/* A- oder B-Woche an einem Tag: die letzte Zeile, deren Montag nicht nach dem Montag des Tages liegt; vor der ersten zählt es rückwärts. Ohne Zeilen null */
export function weekLetter(day, weeks) { return isIsoDate(day) ? letterOn(day, cleanWeeks(weeks)) : null; }
function letterOn(day, list) {
  if (!list.length) return null;
  const m = mondayOf(day);
  let r = list[0];
  for (const x of list) if (x.monday <= m) r = x;
  return Math.round(daysBetween(r.monday, m) / 7) % 2 === 0 ? r.week : r.week === "A" ? "B" : "A";
}
export const WEEKS_MISSING = "Für diese Schule ist noch nicht eingetragen, welche Woche eine A-Woche ist.";
/* Tag → Termine, die an ihm gelten (p ist schon normalisiert). Wirft, wenn ein Termin nur in A- oder B-Wochen stattfindet und die Angabe der Schule fehlt: So
   fällt eine Aufrufstelle ohne withCalendar auf, statt still falsche Termine zu liefern */
function timesOn(p) {
  const before = p.before || [], weeks = p.abWeeks || [];
  if (!weeks.length && paramsUseWeeks(p)) throw Object.assign(new Error(WEEKS_MISSING), { code: "weeks_missing" });
  return (day) => {
    const b = before.find((x) => x.until >= day), list = b ? b.weekdays : p.weekdays;
    if (!usesWeeks(list)) return list;
    const letter = letterOn(day, weeks);
    return list.filter((w) => !w.week || w.week === letter);
  };
}
/* Termine, die an diesem Tag gelten: der richtige Stand, dann nur die dieser A- oder B-Woche (alle Wochentage – der Aufrufer nimmt den des Tages) */
export function weekdaysOn(params, day) { return timesOn(normalizeParams(params))(day); }
/* Stundenplan einer Einheit als Liste seiner Stände und zurück → {weekdays, before} (before leer, wenn es keine früheren gibt; höchstens zehn, der älteste fällt weg) */
export const timesOf = (params) => statesOf(normalizeParams(params));
function statesOf(p) {   // p ist schon normalisiert (ebenso statesIn, hasStates: computeSlots prüft bis zu 200 freie Tage sonst mehrfach)
  const before = p.before || [];
  return [...before.map((x) => x.weekdays), p.weekdays].map((weekdays, i) => ({ from: i ? addDays(before[i - 1].until, 1) : null, weekdays }));
}
export function timesToParams(times) {
  const list = Array.isArray(times) && times.length ? times : [{ from: null, weekdays: [] }];
  return { weekdays: list[list.length - 1].weekdays, before: list.slice(0, -1).map((x, i) => ({ until: addDays(list[i + 1].from, -1), weekdays: x.weekdays })).slice(-TIMES_BEFORE_MAX) };
}
/* dieselben Termine, unabhängig von der Reihenfolge */
const timesKey = (weekdays) => JSON.stringify(normalizeWeekdays(weekdays).map((w) => [w.day, w.time || "", w.week || "", w.minutes].join("|")).sort());
export const sameTimes = (a, b) => timesKey(a) === timesKey(b);
/* der Stand, der an einem Tag gilt (vor dem ersten: der erste); ohne Tag der jüngste. Leere Liste: null */
export function timesAt(times, day) {
  const list = Array.isArray(times) ? times : [];
  return (day ? list.filter((x, i) => !i || x.from == null || x.from <= day) : list).slice(-1)[0] || null;
}
/* ab einem Tag einen neuen Stand setzen: schneidet alles Spätere ab, hängt an, fasst gleiche Nachbarn zusammen. Ohne Tag gilt er von Anfang an */
export function setTimesFrom(times, day, weekdays) {
  const list = Array.isArray(times) ? times : [], next = normalizeWeekdays(weekdays);
  const keep = day ? list.filter((x) => x.from == null || x.from < day) : [];
  const all = [...keep, { from: day || (list[0] ? list[0].from : null), weekdays: next }];
  return all.filter((x, i) => !i || !sameTimes(all[i - 1].weekdays, x.weekdays));
}
/* ohne die Stände, die erst nach diesem Tag beginnen (der erste bleibt immer) */
export const timesUntil = (times, day) => (day ? times.filter((x, i) => !i || x.from == null || x.from <= day) : times);
/* Stände aus einem Zeitraum (null = offen) → [{from, until, weekdays}] (from null: von Anfang an, until null: bis auf Weiteres) */
export const timesIn = (params, from, to) => statesIn(normalizeParams(params), from, to);
function statesIn(p, from, to) {
  const list = statesOf(p);
  return list.map((x, i) => ({ from: x.from, until: i + 1 < list.length ? addDays(list[i + 1].from, -1) : null, weekdays: x.weekdays }))
    .filter((x) => (!to || !x.from || x.from <= to) && (!from || !x.until || x.until >= from));
}
/* Hat ein Stand aus dem Zeitraum der Einheit Termine? (ein leerer neuer Stand löscht die Vergangenheit nicht) */
export const hasTimes = (params) => hasStates(normalizeParams(params));
const hasStates = (p) => statesIn(p, p.start, endOf(p)).some((x) => x.weekdays.length > 0);

/* Alle Unterrichtstermine im Zeitraum nach Stundenplan, ohne Ferien/Ausfälle der Einheit und ohne die unterrichtsfreien Tage der Schule
   (schoolBreaks); der Klausurtag wird markiert */
export function computeSlots(raw) {
  const p = normalizeParams(raw), out = [];
  if (!p.start || !p.end || p.end < p.start || !hasStates(p)) return out;
  const sb = (p.schoolBreaks || []).filter((b) => b.to >= p.start && b.from <= p.end), on = timesOn(p);   // nur die im Zeitraum (wenig Arbeit je Tag)
  for (let d = p.start, i = 0; d <= p.end && i < 400; d = addDays(d, 1), i++) {
    const wd = new Date(d + "T12:00:00Z").getUTCDay();
    const hits = on(d).filter((w) => w.day === wd);
    if (!hits.length || p.breaks.some((b) => d >= b.from && d <= b.to) || sb.some((b) => d >= b.from && d <= b.to)) continue;
    for (const w of hits) if (!isCancelled(p, d, w.time, hits.length === 1)) out.push({ date: d, minutes: w.minutes, time: w.time || null, kind: d === p.exam ? "klausur" : "stunde" });
  }
  return out;
}
export const lessonSlots = (slots) => slots.filter((s) => s.kind === "stunde");
// ausgefallen (Krankmeldung): derselbe Tag und – wenn beim Ausfall eine Uhrzeit stand – dieselbe Uhrzeit. Hat der Wochentag nur einen Termin
// (single), genügt der Tag: Eine später geänderte Uhrzeit im Stundenplan holt den ausgefallenen Termin nicht zurück (Abschlussprüfung F04).
const isCancelled = (p, date, time, single = false) => (p.cancelled || []).some((c) => c.date === date && (c.time == null || single || c.time === (time || null)));

/* ---------- Unterrichtsfreie Tage (Einstellungen, Nachtrag 24 vom 13.11.2026) ----------
 * Die Lehrkraft trägt Zeiträume mit Bezeichnung ein (Ferien, Pädagogischer Tag, Brückentag …) und wählt je Eintrag die Schule: Grundschule
 * (Fach „gs“), Gymnasium (alle anderen Fächer, Sek I und II) oder beide. An diesen Tagen gibt es für die Schule keine Termine: computeSlots lässt
 * sie über params.schoolBreaks aus (withCalendar beim Ausliefern, storeParams beim Speichern). Keine automatischen Feiertage, nur ganze Tage.
 * Einträge: {id?, from, to, label, scope "gs"|"gym"|"both"} (Kalendertage in Berlin, JJJJ-MM-TT). Gemeinsam für Worker und Browser. */
export const FREE_DAYS_MAX = 200, FREE_DAY_SPAN_MAX = 366, FREE_DAY_LABEL_MAX = 80;
export const FREE_DAY_SCOPES = { gs: "Grundschule", gym: "Gymnasium", both: "Beide Schulen" };
// „(Herbstferien, Gymnasium)“ – im Satz klein: „beide Schulen“
export const freeScopeText = (scope) => (scope === "both" ? "beide Schulen" : FREE_DAY_SCOPES[scope] || "");
export const schoolOf = (subject) => (subject === GS_SUBJECT ? "gs" : "gym");
export const freeDayCovers = (f, school) => !!f && (f.scope === "both" || f.scope === school);
const freeErr = (field, message) => Object.assign(new Error(message), { status: 400, code: "bad_request", field });
/* Eingabe prüfen (Formular der Einstellungen und Server) → {from, to, label, scope}; „Bis“ leer = ein Tag. Wirft Fehler mit field ("label" |
   "from" | "to" | "scope") und deutscher Meldung. */
export function normalizeFreeDay(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const label = str(r.label).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  if (!label) throw freeErr("label", "Bitte eine Bezeichnung eintragen, z. B. „Herbstferien“ oder „Pädagogischer Tag“.");
  if (label.length > FREE_DAY_LABEL_MAX) throw freeErr("label", "Die Bezeichnung ist zu lang (höchstens " + FREE_DAY_LABEL_MAX + " Zeichen).");
  const from = r.from, to = r.to === undefined || r.to === null || r.to === "" ? r.from : r.to;
  const inRange = (d) => d >= "2000-01-01" && d <= "2099-12-31";
  if (!isIsoDate(from)) throw freeErr("from", "Bitte den ersten unterrichtsfreien Tag bei „Von“ eintragen.");
  if (!inRange(from)) throw freeErr("from", "Bitte ein Datum zwischen 2000 und 2099 eintragen.");
  if (!isIsoDate(to)) throw freeErr("to", "Bitte den letzten unterrichtsfreien Tag bei „Bis“ eintragen.");
  if (!inRange(to)) throw freeErr("to", "Bitte ein Datum zwischen 2000 und 2099 eintragen.");
  if (to < from) throw freeErr("to", "„Bis“ darf nicht vor „Von“ liegen.");
  if (daysBetween(from, to) + 1 > FREE_DAY_SPAN_MAX) throw freeErr("to", "Ein Eintrag umfasst höchstens " + FREE_DAY_SPAN_MAX + " Tage – bitte längere Zeiträume aufteilen.");
  if (!Object.prototype.hasOwnProperty.call(FREE_DAY_SCOPES, r.scope)) throw freeErr("scope", "Bitte wählen, ob der Eintrag die Grundschule, das Gymnasium oder beide Schulen betrifft.");
  return { from, to, label, scope: r.scope };
}
/* Liste säubern (vom Server bzw. aus der Datenbank): nur gültige Einträge, sortiert nach Beginn, Ende und Bezeichnung. Das Ergebnis ist eingefroren und
   wird wiedererkannt: Eine schon gesäuberte Liste kommt ohne neue Prüfung zurück – sonst prüfte jede Datumsprüfung (je Zeile einer Einheit, je Einheit
   der Vorschau) alle bis zu 200 Einträge erneut (Free-Plan: 10 ms CPU je Anfrage). */
const CLEAN_FREE = new WeakSet();
export function cleanFreeDays(list) {
  if (list && typeof list === "object" && CLEAN_FREE.has(list)) return list;
  const out = [];
  for (const x of (Array.isArray(list) ? list : []).slice(0, FREE_DAYS_MAX)) {
    try { const f = normalizeFreeDay(x); out.push(Object.freeze(typeof (x && x.id) === "string" ? { id: x.id, ...f } : f)); } catch {}
  }
  const res = Object.freeze(out.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : a.label.localeCompare(b.label, "de"))));
  CLEAN_FREE.add(res);
  return res;
}
/* Die für eine Schule wirksamen Unterbrechungen [{from, to, label}] (sortiert). from: nur Einträge, die nicht vor diesem Tag enden. */
export function schoolBreaks(freeDays, school, { from = null } = {}) {
  return cleanFreeDays(freeDays).filter((f) => freeDayCovers(f, school) && (!from || f.to >= from)).map((f) => ({ from: f.from, to: f.to, label: f.label }));
}
/* Rahmendaten einer Einheit mit dem Kalender ihrer Schule (nur zum Rechnen und Anzeigen – storeParams entfernt ihn vor dem Speichern). calendar = {freeDays:
   Einträge der Einstellungen, weeks: {gym: [{monday, week}], gs: […]}} (loadCalendar in worker/freedays.js, GET /api/teacher/schedule).
   Unterrichtsfreie Tage (schoolBreaks): nur Einträge, die nicht vor dem Beginn enden (ohne Beginn: nicht vor dem Ende – extend_unit); ohne Beginn und Ende
   rechnet nichts mit den Tagen (computeSlots braucht beide) – dann keine (CPU und Größe der Antwort bei bis zu 200 Einträgen). A-/B-Wochen (abWeeks): nur,
   wenn ein Termin nur in A- oder B-Wochen stattfindet. Frühere Stände (before) bleiben. Kommt nichts dazu, bleibt das Objekt, wie es ist. */
export function withCalendar(params, calendar, subject) {
  const p = params && typeof params === "object" ? params : {}, cal = calendar && typeof calendar === "object" ? calendar : {}, school = schoolOf(subject);
  const from = isIsoDate(p.start) ? p.start : isIsoDate(p.end) ? p.end : null;
  const sb = from ? schoolBreaks(cal.freeDays, school, { from }) : [], ab = paramsUseWeeks(p) ? cleanWeeks(cal.weeks && cal.weeks[school]) : [];
  const base = without(p, ["schoolBreaks", "abWeeks"]);
  return sb.length || ab.length ? { ...base, ...(sb.length ? { schoolBreaks: sb } : {}), ...(ab.length ? { abWeeks: ab } : {}) } : base;
}
const without = (p, keys) => (keys.some((k) => k in p) ? Object.fromEntries(Object.entries(p).filter(([k]) => !keys.includes(k))) : p);
/* was gespeichert werden darf: ohne die Schlüssel, die nur beim Lesen dazukommen */
export const storeParams = (p) => (p && typeof p === "object" ? without(p, ["before", "schoolBreaks", "abWeeks"]) : p);
/* Termine einer Klasse im Zeitraum (Umbau 3.H2; für „noch nicht geplant“): course = {subject, schoolYear, times: [{from, weekdays}]} (Zeilen aus course_times),
   mit unterrichtsfreien Tagen und A-/B-Wochen ihrer Schule, nie außerhalb ihres Schuljahres → wie computeSlots */
export function courseSlots(course, from, to, calendar) {
  const sy = schoolYearInfo(course && course.schoolYear), times = (course && Array.isArray(course.times) ? course.times : []).filter((x) => x && isIsoDate(x.from)).sort(byKeyAsc("from"));
  if (!sy || !isIsoDate(from) || !isIsoDate(to)) return [];
  const a = from > sy.from ? from : sy.from, b = to < sy.to ? to : sy.to;
  return times.flatMap((x, i) => {
    const until = i + 1 < times.length ? addDays(times[i + 1].from, -1) : b;
    return computeSlots(withCalendar({ start: x.from > a ? x.from : a, end: until < b ? until : b, weekdays: x.weekdays }, calendar, course.subject));
  });
}
/* der (erste) unterrichtsfreie Eintrag, in den ein Tag für die Schule fällt – oder null */
export function freeDayOn(date, freeDays, school) {
  if (!isIsoDate(date)) return null;
  return cleanFreeDays(freeDays).find((f) => freeDayCovers(f, school) && date >= f.from && date <= f.to) || null;
}
/* Montage der nächsten n Wochen, in denen die Schule noch einen Schultag hat (Montag bis Freitag, nicht unterrichtsfrei; in der laufenden Woche nur ab heute) – für die Frage, welche
   Woche eine A-Woche ist (Umbau 3.H2, docs/umbau/DATENMODELL.md 4.2). Gesucht wird ein Jahr weit (bei mehr als 53
   Wochen entsprechend weiter); ohne solche Woche: die laufende */
export function schoolWeeks(freeDays, school, today, n = 8) {
  const free = cleanFreeDays(freeDays).filter((f) => freeDayCovers(f, school)), out = [];
  for (let m = mondayOf(today), k = 0; k < Math.max(53, n) && out.length < n; m = addDays(m, 7), k++) {
    if (WEEKDAYS.some((w) => { const d = addDays(m, w.d - 1); return d >= today && !free.some((f) => d >= f.from && d <= f.to); })) out.push(m);
  }
  return out.length ? out : [mondayOf(today)];
}
/* Nachschlagen in den Rahmendaten einer Einheit (params.schoolBreaks vom Server): freeBreakOf(params)(date) → der unterrichtsfreie Eintrag der Schule,
   in den der Tag fällt, sonst null – z. B. für Stunden, die nach „Nur speichern – Sitzungen bleiben“ an einem solchen Tag liegen */
export function freeBreakOf(params) {
  const sb = normalizeParams(params).schoolBreaks || [];
  return (date) => (sb.length && isIsoDate(date) ? sb.find((b) => date >= b.from && date <= b.to) || null : null);
}
/* Zusatz für Prompts und den Connector: „ – liegt auf einem unterrichtsfreien Tag (Herbstferien)“ – nur für Tage heute oder später (sonst "") */
export const freeRowNote = (onFree, date, today) => { const b = date && date >= today ? onFree(date) : null; return b ? " – liegt auf einem unterrichtsfreien Tag (" + b.label + ")" : ""; };
/* „Mo, 05.10.2026 – Fr, 16.10.2026“ bzw. ein Tag „Mo, 05.10.2026“ */
export const freeRangeText = (f) => (f.from === f.to ? fmtDay(f.from) : fmtDay(f.from) + " – " + fmtDay(f.to));
/* Meldung, wenn ein Datum auf einen unterrichtsfreien Tag fällt (Sitzung, Tabelle der Einheit) – sonst null */
export function freeDateError(date, freeDays, subject) {
  const f = freeDayOn(date, freeDays, schoolOf(subject));
  return f ? "Am " + fmtDay(date) + " ist unterrichtsfrei (" + f.label + ", " + freeScopeText(f.scope) + "). Bitte einen anderen Tag wählen." : null;
}
/* Hat diese Stunde schon begonnen? Es zählt ihre Sitzung (auch: ihre Live-Präsentation läuft); eine Stunde ohne Sitzung nach ihrem eigenen Termin */
export const rowBegun = (r, byRow, now = Date.now()) => { const l = byRow.get(r.uid); return !!l && l.live === true ? true : lessonBegun(l || { date: r.date, time: r.time }, now); };
/* Verschieben nach einem neuen unterrichtsfreien Zeitraum (Entscheidung der Lehrkraft vom 13.11.2026: „nachfragen und verschieben“) – dieselbe
   Packlogik wie die Krankmeldung, aber ohne Ausfall-Eintrag: Die erste betroffene Stunde (hit(date) – Datum ihrer Sitzung bzw. der Zeile, heute
   oder später) und alle folgenden Stunden der Einheit bekommen der Reihe nach die freien Termine nach ihrem bisherigen Tag; was hinter das Ende
   rutscht, bleibt ohne Termin. params mit den neuen schoolBreaks; lessons wie bei planCancellation. → null (nichts betroffen) bzw. {rows, s, moves,
   undated, undatedRows, lengthChanges, first: {date, title}}. Wirft already_held wie planCancellation.
   begin (Ausfall in den Rahmendaten einer Einheit, Umbau 3.H4 B5): Der Beginn zählt statt des Endes – was schon begonnen hat, ist nicht betroffen, und kein Termin, der schon begonnen
   hat, wird vergeben. „Unterrichtsfreie Tage“ gibt es nicht mit. keep wie in packFrom */
export function planFreeShift({ params, rows, lessons, hit, now = Date.now(), begin = false, keep = [] }) {
  const p = normalizeParams(params), list = Array.isArray(lessons) ? lessons : [], today = berlinToday(now);
  const byRow = new Map(list.filter((l) => l.row && !l.cancelled).map((l) => [l.row, l]));
  const dateOf = (r) => { const l = byRow.get(r.uid); return l ? l.date || null : r.date || null; };
  const s = rows.findIndex((r) => { const d = dateOf(r); return !!d && d >= today && hit(d) && !(begin && rowBegun(r, byRow, now)); });
  if (s < 0) return null;
  const held = begin ? heldReason(rows.slice(s + 1), byRow, now) : null;
  if (held) throw cancelErr(409, "already_held", held);
  if (!begin) for (const r of rows.slice(s + 1)) {
    const l = byRow.get(r.uid), open = l ? parentOpensAt({ date: l.date, startTime: l.time, durationMin: l.minutes }) : null;
    if (open != null && open <= now) throw cancelErr(409, "already_held", "Die Stunde „" + (l.title || r.stundenfrage || "") + "“ am " + fmtDay(l.date) + " hat schon stattgefunden – verschieben lässt sich nur, solange die folgenden Stunden noch ausstehen.");
  }
  // Datum und Beginn, wie sie bisher galten – auch, wenn sie nur in der Sitzung stehen (ältere Zeilen)
  const had = rows.map((r) => ({ uid: r.uid, date: dateOf(r), time: (byRow.get(r.uid) || {}).time || r.time || null }));
  const next = keepStarts(packFrom(rows, (begin ? ahead : upcoming)(sortSlots(lessonSlots(computeSlots(p))), now), s, { date: dateOf(rows[s]), time: null }, keep), had, new Set(rows.slice(0, s).map((r) => r.uid)));
  const title = (r) => r.stundenfrage || (byRow.get(r.uid) || {}).title || "";
  const moves = [], lengthChanges = [];
  next.forEach((r, i) => {
    const o = rows[i];
    if (i < s || (o.date === r.date && (o.time || null) === (r.time || null) && (o.minutes ?? null) === (r.minutes ?? null))) return;
    const l = byRow.get(r.uid);
    moves.push({ uid: r.uid, n: i + 1, title: title(r), lessonId: l ? l.id : null, from: { date: (l ? l.date : o.date) || null, time: (l ? l.time : o.time) || null, minutes: o.minutes ?? null },
      to: r.date ? { date: r.date, time: r.time || null, minutes: r.minutes ?? null } : null });
    if (r.date && o.minutes && r.minutes && o.minutes !== r.minutes) lengthChanges.push({ uid: r.uid, n: i + 1, title: title(r), from: o.minutes, to: r.minutes });
  });
  const undatedRows = next.map((r, i) => ({ uid: r.uid, n: i + 1, title: title(r), date: r.date })).filter((r) => !r.date).map(({ uid, n, title }) => ({ uid, n, title }));
  return { rows: next, s, moves, undated: undatedRows.map((r) => r.uid), undatedRows, lengthChanges, first: { date: dateOf(rows[s]), title: title(rows[s]) } };
}

/* ---------- Wochenkalender der Lehrkraft (Startseite) ----------
 * units = [{id, subject, klass, title, params}] (GET /api/teacher/schedule), monday = Montag der Woche. Eine Einheit gilt an einem Tag, wenn er
 * in ihrem Zeitraum liegt (Beginn und Ende einschließlich), sein Wochentag in ihrem Stundenplan steht und er in keinen ihrer Ferien/Ausfälle
 * fällt – wie computeSlots. Dieselbe Klasse zur selben Zeit (überlappende Einheiten) erscheint einmal. Je Tag: timed (mit Uhrzeit, nach Beginn),
 * untimed (ohne Uhrzeit), off (Unterricht, der laut Einheit an diesem Tag entfällt, mit dem Grund), free (unterrichtsfreie Einträge der
 * Einstellungen an diesem Tag [{label, scope}]) und freeFor ({gs, gym}: Bezeichnung bzw. null). opt.freeDays = Einträge der Einstellungen (an
 * diesen Tagen hat die betroffene Schule keine Termine, ihre Klassen erscheinen nicht unter „Entfällt“); opt.weeks = A-/B-Wochen je Schule
 * ({gym: [{monday, week}], gs: […]}); opt.lessons = Sitzungen, die trotzdem
 * an einem unterrichtsfreien Tag ihrer Schule liegen ([{id, subject, klass, title, date, time, minutes, course?}], GET /api/teacher/schedule) –
 * sie erscheinen an ihrem Tag mit onFree (Bezeichnung) und führen zur Sitzung. */
export function weekSchedule(units, monday, opt = {}) {
  const fd = cleanFreeDays(opt && opt.freeDays), days = WEEKDAYS.map((w, i) => dayShell(addDays(monday, i), fd));
  addUnitDays(days, units, opt);
  // Sitzungen auf einem unterrichtsfreien Tag ihrer Schule (z. B. nach „Nur speichern – Sitzungen bleiben“): mit Markierung, Klick öffnet die Sitzung
  for (const l of Array.isArray(opt && opt.lessons) ? opt.lessons : []) {
    const day = l && days.find((d) => d.date === l.date);
    const gs = !!day && l.subject === GS_SUBJECT && isGsCourseId(l.klass);
    if (!day || (!gs && (!isValidSubject(l.subject) || !isValidClass(l.klass))) || typeof l.id !== "string") continue;
    const onFree = day.freeFor[schoolOf(l.subject)];
    if (!onFree) continue;
    const minutes = Number.isInteger(l.minutes) && l.minutes > 0 ? l.minutes : 45, time = isClockTime(l.time) ? l.time : null;
    const start = clockMinutes(time), end = start == null ? null : Math.min(24 * 60, start + minutes);
    const who = gs ? { subjectShort: "Grundschule", label: str(l.course && l.course.short, 60) || "Kurs", gs: true } : { subjectShort: subjectShort(l.subject), label: classShort(l.klass) };
    const e = { key: "lesson|" + l.id, date: day.date, day: day.day, time, endTime: end == null ? null : minutesClock(end), start, end, minutes, kind: "stunde",
      subject: l.subject, ...who, klass: l.klass, title: str(l.title, 200), unitIds: [], href: "#/lk/s/" + l.id, onFree };
    (e.time ? day.timed : day.untimed).push(e);
  }
  for (const d of days) {
    d.timed.sort((a, b) => a.start - b.start || entryOrder(a, b)); d.untimed.sort(entryOrder);
    // findet die Klasse an dem Tag doch statt (eine zweite Einheit ohne diesen Ausfall), ist sie nicht „entfallen“
    // (ein ausgefallener Termin bleibt sichtbar, auch wenn am selben Tag eine zweite Stunde stattfindet)
    d.off = d.off.filter((o) => o.cancelled || ![...d.timed, ...d.untimed].some((e) => classKey(e) === classKey(o))).sort(entryOrder);
  }
  return { monday, friday: addDays(monday, 4), days };
}
/* Schlüssel einer Klasse: ihre Kennung (courses.id), ohne sie Fach und Klasse (Umbau 3.H5: zwei Klassen gleichen Namens aus zwei Schuljahren bleiben getrennt) */
export const classKey = (x) => x.courseId || x.subject + "|" + x.klass;
const entryOrder = (a, b) => (a.subjectShort < b.subjectShort ? -1 : a.subjectShort > b.subjectShort ? 1 : a.label.localeCompare(b.label, "de", { numeric: true }));
const DAY_NAMES = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
/* ein leerer Tag (day = 0 So … 6 Sa) mit seinen unterrichtsfreien Einträgen */
function dayShell(date, fd) {
  const day = new Date(date + "T12:00:00Z").getUTCDay(), free = fd.filter((f) => date >= f.from && date <= f.to).map((f) => ({ label: f.label, scope: f.scope }));
  const on = (school) => { const f = free.find((x) => x.scope === "both" || x.scope === school); return f ? f.label : null; };
  return { date, day, name: DAY_NAMES[day], timed: [], untimed: [], off: [], free, freeFor: { gs: on("gs"), gym: on("gym") } };
}
/* Die Termine laut Stundenplan der Einheiten in die Tage (zusammenhängend, aufsteigend) eintragen, samt „Entfällt“ – gemeinsam für weekSchedule und daysSchedule */
function addUnitDays(days, units, opt, keyOf = (u) => u.subject + "|" + u.klass) {
  const fd = cleanFreeDays(opt && opt.freeDays), weeks = (opt && opt.weeks) || null, byKey = new Map();
  if (!days.length) return;
  const first = days[0].date, last = days[days.length - 1].date;
  for (const u of Array.isArray(units) ? units : []) {
    // Grundschule: Kurs „gs…“ mit Namen aus der Übersicht (u.course.short); beschriftet mit „Grundschule“, Klick öffnet den Kurs
    const gs = !!u && u.subject === GS_SUBJECT && isGsCourseId(u.klass) && !!u.course && typeof u.course.short === "string";
    if (!u || (!gs && (!isValidSubject(u.subject) || !isValidClass(u.klass)))) continue;
    const who = gs ? { subjectShort: "Grundschule", label: str(u.course.short, 60), gs: true } : { subjectShort: subjectShort(u.subject), label: classShort(u.klass) };
    const p = normalizeParams(fd.length || weeks ? withCalendar(u.params, { freeDays: fd, weeks }, u.subject) : u.params), school = schoolOf(u.subject);
    if (!p.start || !p.end || p.end < p.start || !hasStates(p) || p.end < first || p.start > last) continue;
    const from = p.start > first ? p.start : first, to = p.end < last ? p.end : last;
    const nth = new Map();   // zwei Stunden derselben Einheit am selben Tag (auch ohne Uhrzeit) bleiben zwei Einträge
    for (const s of computeSlots({ ...p, start: from, end: to })) {
      const day = days.find((d) => d.date === s.date);
      if (!day) continue;
      const base = keyOf(u) + "|" + s.date + "|" + (s.time || ""), k = (nth.get(base) || 0) + 1;
      nth.set(base, k);
      const key = base + "#" + k;   // die k-te Stunde dieser Klasse zu dieser Zeit – gleich in überlappenden Einheiten
      const old = byKey.get(key);
      if (old) {   // dieselbe Klasse zur selben Zeit aus einer zweiten Einheit
        if (!old.unitIds.includes(u.id)) old.unitIds.push(u.id);
        // der Klausurtag führt zu der Einheit, die die Klausur schreibt
        if (s.kind === "klausur" && old.kind !== "klausur") { old.kind = "klausur"; old.title = str(u.title, 200); old.unitIds = [u.id, ...old.unitIds.filter((x) => x !== u.id)]; old.href = classPath(u); }
        if (s.minutes > old.minutes) { old.minutes = s.minutes; if (old.start != null) { old.end = Math.min(24 * 60, old.start + s.minutes); old.endTime = minutesClock(old.end); } }
        continue;
      }
      const start = clockMinutes(s.time), end = start == null ? null : Math.min(24 * 60, start + s.minutes);
      const e = { key, date: s.date, day: day.day, time: s.time || null, endTime: end == null ? null : minutesClock(end), start, end, minutes: s.minutes, kind: s.kind,
        subject: u.subject, ...who, klass: u.klass, ...(u.courseId ? { courseId: u.courseId } : {}), title: str(u.title, 200), unitIds: [u.id],
        href: classPath(u) };
      byKey.set(key, e);
      (e.time ? day.timed : day.untimed).push(e);
    }
    // Ausfall laut Einheit (Ferien, Exkursion …): an Tagen im Zeitraum mit Unterricht nach Stundenplan, die in einen Ausfall fallen
    const on = timesOn(p);
    for (const day of days) {
      // unterrichtsfrei für die ganze Schule: steht einmal am Tag (free), nicht je Klasse unter „Entfällt“
      if (day.date < from || day.date > to || day.freeFor[school]) continue;
      const hits = on(day.date).filter((w) => w.day === day.day);
      if (!hits.length) continue;
      const b = p.breaks.find((x) => day.date >= x.from && day.date <= x.to);
      if (b && !day.off.some((o) => classKey(o) === classKey(u)))
        day.off.push({ subject: u.subject, subjectShort: who.subjectShort, klass: u.klass, ...(u.courseId ? { courseId: u.courseId } : {}), label: who.label, reason: b.label || "" });
      // Krankmeldung (Grundschule): der ausgefallene Termin – nur, wenn er sonst nach Stundenplan stattgefunden hätte
      else if (!b && hits.some((w) => isCancelled(p, day.date, w.time, hits.length === 1)) && !day.off.some((o) => classKey(o) === classKey(u)))
        day.off.push({ subject: u.subject, subjectShort: who.subjectShort, klass: u.klass, ...(u.courseId ? { courseId: u.courseId } : {}), label: who.label, reason: "Unterricht ausgefallen", cancelled: true });
    }
  }
}

/* ---------- Beliebiger Zeitraum für Kalender und Liste der Startseite (Umbau 3.H5) ----------
 * data = Antwort von GET /api/teacher/schedule: {units, courses: [{id, subject, schoolYear, group, short, active, times}], lessons: [{id, subject, klass, courseId,
 * unitId, title, date, time, minutes, course?}], freeDays, weeks}; from/to einschließlich (höchstens 400 Tage), now in ms. Je Tag wie weekSchedule
 * (timed, untimed, off, free, freeFor), aber die Einträge sind zuerst die Sitzungen selbst (planned: true, href zur Sitzung); was an Terminen übrig
 * bleibt, ist planned: false („noch nicht geplant“, nur solange der Beginn bevorsteht), der Klausurtag kind "klausur". Eine Sitzung verbraucht höchstens
 * einen Termin ihrer Klasse an ihrem Tag, jeder Termin wird höchstens einmal verbraucht. */
export function daysSchedule(data, from, to, now = Date.now()) {
  const d = data || {}, fd = cleanFreeDays(d.freeDays), weeks = d.weeks || null, today = berlinToday(now);
  const days = [];
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) return { from, to, days };
  for (let x = from, i = 0; x <= to && i < 400; x = addDays(x, 1), i++) days.push(dayShell(x, fd));
  const last = days[days.length - 1].date;
  const units = (Array.isArray(d.units) ? d.units : []).filter(Boolean);
  addUnitDays(days, units, { freeDays: fd, weeks }, classKey);
  const courses = new Map((Array.isArray(d.courses) ? d.courses : []).filter((c) => c && c.id).map((c) => [c.id, c]));
  // Termine der Klassen (einmal über den ganzen Zeitraum), je Klasse und Tag
  const slots = new Map();
  for (const c of courses.values()) {
    if (c.active === false) continue;
    let list = [];
    try { list = courseSlots(c, from, last, { freeDays: fd, weeks }); } catch (e) { console.warn(e); }   // A-/B-Termine ohne Angabe der Schule
    for (const s of list) {
      const k = c.id + "|" + s.date;
      if (!slots.has(k)) slots.set(k, []);
      slots.get(k).push(s);
    }
  }
  const unitsByClass = new Map();
  const frames = (Array.isArray(d.frames) ? d.frames : []).filter(Boolean);   // Einheiten ohne Zeitraum oder Stundenplan: nur Ausfälle, Ferien, Klausurtag
  for (const u of [...units, ...frames]) { const k = classKey(u); if (!unitsByClass.has(k)) unitsByClass.set(k, []); unitsByClass.get(k).push({ u, p: normalizeParams(fd.length || weeks ? withCalendar(u.params, { freeDays: fd, weeks }, u.subject) : u.params) }); }
  const lessonsByDay = new Map();
  for (const l of Array.isArray(d.lessons) ? d.lessons : []) {
    if (!l || typeof l.id !== "string" || !isIsoDate(l.date) || l.date < from || l.date > last) continue;
    if (!lessonsByDay.has(l.date)) lessonsByDay.set(l.date, []);
    lessonsByDay.get(l.date).push(l);
  }
  const whoOfClass = (subject, klass, c, date) => (subject === GS_SUBJECT
    ? { subjectShort: "Grundschule", label: str((c && c.short) || "", 60) || "Kurs", gs: true }
    : { subjectShort: subjectShort(subject), label: classShort(klass || (c && klassForNewUnit(c.group, c.schoolYear, date))) });
  const active = (c) => !c || c.active !== false;
  const inYear = (c, date) => { const sy = c && schoolYearInfo(c.schoolYear); return !sy || (date >= sy.from && date <= sy.to); };
  const unstarted = (date, time) => (time ? date > today || (date === today && !lessonStarted(date, time, now)) : date >= today);
  const entry = (day, o) => {
    const start = clockMinutes(o.time), end = start == null ? null : Math.min(24 * 60, start + o.minutes);
    return { date: day.date, day: day.day, time: o.time || null, start, end, endTime: end == null ? null : minutesClock(end), ...o };
  };
  for (const day of days) {
    const date = day.date, wd = day.day, planned = [...day.timed, ...day.untimed], lessons = lessonsByDay.get(date) || [];
    day.timed = []; day.untimed = [];
    const keys = new Set([...planned.map(classKey), ...lessons.map(classKey)]);
    for (const k of slots.keys()) if (k.endsWith("|" + date)) keys.add(k.slice(0, -date.length - 1));
    for (const [k, list] of unitsByClass) if (list.some((x) => x.p.exam === date)) keys.add(k);
    const out = [];
    for (const key of keys) {
      const c = courses.get(key) || null, mine = unitsByClass.get(key) || [];
      // Termine der Einheiten (nur im Schuljahr ihrer Klasse), dann die der Klasse, die keine Einheit kennt
      let cand = planned.filter((e) => classKey(e) === key && (inYear(c, date) || e.kind === "klausur")).map((e) => ({ ...e, planned: false }));
      const cs = slots.get(key + "|" + date) || [];
      if (cs.length) {
        const known = matchTerms(cs.map((s) => ({ day: wd, time: s.time, minutes: s.minutes })), cand.map((e) => ({ day: wd, time: e.time, minutes: e.minutes })));
        cs.forEach((s, i) => {
          if (known.has(i)) return;
          // ausgefallen oder in den Ferien einer Einheit dieser Klasse: kein Eintrag (die Zeile „Entfällt“ steht schon am Tag)
          // Ein Ausfall gilt für seinen Tag auch ohne Beginn und Ende der Einheit, Ferien nur innerhalb des Zeitraums, soweit er bekannt ist
          let out1 = null;
          for (const { p } of mine) {
            const b = (!p.start || date >= p.start) && (!p.end || date <= p.end) ? p.breaks.find((x) => date >= x.from && date <= x.to) : null;
            if (b) out1 = { reason: b.label || "" };
            else if (isCancelled(p, date, s.time, cs.length === 1)) out1 = { reason: "Unterricht ausgefallen", cancelled: true };
            if (out1) break;
          }
          if (out1) {
            if (!day.freeFor[schoolOf(c.subject)] && !day.off.some((o) => classKey(o) === key))
              day.off.push({ subject: c.subject, ...whoOfClass(c.subject, c.subject === GS_SUBJECT ? c.id : null, c, date), klass: c.subject === GS_SUBJECT ? c.id : klassForNewUnit(c.group, c.schoolYear, date), courseId: c.id, ...out1 });
            return;
          }
          const cover = mine.find(({ p }) => p.start && p.end && date >= p.start && date <= p.end);
          const who = whoOfClass(c.subject, c.subject === GS_SUBJECT ? c.id : null, c, date), klass = c.subject === GS_SUBJECT ? c.id : klassForNewUnit(c.group, c.schoolYear, date);
          cand.push(entry(day, { key: "slot|" + key + "|" + date + "|" + (s.time || "") + "|" + i, time: s.time, minutes: s.minutes, kind: "stunde", subject: c.subject, ...who, klass, courseId: c.id, title: "",
            unitIds: cover ? [cover.u.id] : [], href: cover ? "#/lk/u/" + cover.u.id : classPath({ subject: c.subject, klass, courseId: c.id }), planned: false }));
        });
      }
      // Klausurtag ohne Termin der Einheit an diesem Wochentag
      for (const { u, p } of mine) {
        if (p.exam !== date || cand.some((e) => e.kind === "klausur") || day.freeFor[schoolOf(u.subject)]) continue;
        const gs = u.subject === GS_SUBJECT;
        if (cand.length) { const e = cand[0]; e.kind = "klausur"; e.title = str(u.title, 200); e.unitIds = [u.id]; e.href = "#/lk/u/" + u.id; }
        else cand.push(entry(day, { key: "exam|" + u.id + "|" + date, time: null, minutes: 45, kind: "klausur", subject: u.subject, ...(gs ? whoOfClass(u.subject, u.klass, c || (u.course && { short: u.course.short }), date) : whoOfClass(u.subject, u.klass, c, date)),
          klass: u.klass, ...(u.courseId ? { courseId: u.courseId } : {}), title: str(u.title, 200), unitIds: [u.id], href: "#/lk/u/" + u.id, planned: false }));
      }
      // Die Sitzungen verbrauchen die Termine (gleicher Beginn zuerst, dann der einzige bzw. nächstgelegene, wie beim Ausfall – slotOfLesson)
      const ls = lessons.filter((l) => classKey(l) === key).sort((a, b) => String(a.time || "99").localeCompare(String(b.time || "99")));
      const takeOut = (hit) => { cand = cand.filter((e) => e !== hit); };
      const rest = [];
      for (const l of ls) {
        const hit = cand.find((e) => (e.time || null) === (l.time || null));
        if (hit) takeOut(hit); else rest.push(l);
      }
      for (const l of rest) {
        const hit = slotOfLesson(cand, [], 0, { date, time: l.time });
        if (hit) takeOut(hit);
      }
      for (const l of ls) {
        const gs = l.subject === GS_SUBJECT, minutes = Number.isInteger(l.minutes) && l.minutes > 0 ? l.minutes : 45;
        out.push(entry(day, { key: "lesson|" + l.id, lessonId: l.id, time: isClockTime(l.time) ? l.time : null, minutes, kind: "stunde", subject: l.subject,
          ...whoOfClass(l.subject, l.klass, c || (gs && l.course ? { short: l.course.short } : null), date), klass: l.klass, courseId: l.courseId || null,
          title: str(l.title, 200), unitIds: l.unitId ? [l.unitId] : [], href: "#/lk/s/" + l.id, planned: true,
          ...(day.freeFor[schoolOf(l.subject)] ? { onFree: day.freeFor[schoolOf(l.subject)] } : {}) }));
      }
      // Übrige Termine: die Klausur immer, sonst nur bevorstehende Termine einer noch unterrichteten Klasse
      for (const e of cand) if (e.kind === "klausur" || (active(c) && unstarted(date, e.time))) {
        const own = e.kind === "klausur" && mine.find((x) => x.u.id === e.unitIds[0]);
        out.push({ ...e, href: e.unitIds[0] ? "#/lk/u/" + e.unitIds[0] : classPath({ subject: e.subject, klass: e.klass, courseId: e.courseId }),
          title: e.kind === "klausur" ? str((own && own.u.title) || e.title, 200) : "" });
      }
    }
    for (const e of out) (e.time ? day.timed : day.untimed).push(e);
    day.timed.sort((a, b) => a.start - b.start || entryOrder(a, b)); day.untimed.sort(entryOrder);
    day.off = day.off.filter((o) => o.cancelled || !out.some((e) => classKey(e) === classKey(o))).sort(entryOrder);
  }
  return { from, to: last, days };
}
/* Welche Woche zeigt der Kalender zuerst? Die laufende – am Wochenende die kommende (Montag bis Freitag). */
export const calendarWeek = (today) => { const m = mondayOf(today); return isWeekend(today) ? addDays(m, 7) : m; };

/* ---------- Druckaufträge für den nächsten Arbeitstag (Startseite der Lehrkraft, Anforderung 14) ----------
 * Nomineller nächster Arbeitstag nach today (Datum an der Schule, Europe/Berlin): Montag bis Donnerstag der folgende Tag, Freitag, Samstag
 * und Sonntag der Montag. */
export function nextWorkday(today) {
  if (!isIsoDate(today)) return null;
  const wd = new Date(today + "T12:00:00Z").getUTCDay();   // 0 = Sonntag … 6 = Samstag
  return addDays(today, wd === 5 ? 3 : wd === 6 ? 2 : 1);
}
export const PRINT_AHEAD_DAYS = 70;   // so weit sucht das Feld nach dem nächsten Tag mit Unterricht (Sommerferien: sechs Wochen)
/* Tag, für den das Feld die Druckaufträge zeigt: der früheste Tag ab candidate (höchstens ahead Tage weiter), an dem Unterricht ist – eine
   nicht ausgefallene Sitzung (lessonDates) oder ein Termin laut Stundenplan einer Einheit (units wie GET /api/teacher/schedule; computeSlots:
   Ferien, Feiertage und ausgefallene Termine der Einheit zählen nicht). Ohne solchen Tag: null (z. B. nach dem Ende aller Einheiten). */
export function printTargetDay(candidate, units, lessonDates = [], ahead = PRINT_AHEAD_DAYS) {
  if (!isIsoDate(candidate)) return null;
  const last = addDays(candidate, ahead);
  let best = null;
  for (const d of Array.isArray(lessonDates) ? lessonDates : []) if (isIsoDate(d) && d >= candidate && d <= last && (!best || d < best)) best = d;
  for (const u of Array.isArray(units) ? units : []) {
    const p = normalizeParams(u && u.params), until = best || last;
    if (!p.start || !p.end || p.end < p.start || !hasStates(p) || p.end < candidate || p.start > until) continue;
    const s = computeSlots({ ...p, start: p.start > candidate ? p.start : candidate, end: p.end < until ? p.end : until });
    if (s.length && (!best || s[0].date < best)) best = s[0].date;
  }
  return best;
}
const MONTHS =["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const dmy = (iso) => [Number(iso.slice(8, 10)), Number(iso.slice(5, 7)) - 1, iso.slice(0, 4)];
/* „9.–13. November 2026“, „30. November – 4. Dezember 2026“, „28. Dezember 2026 – 1. Januar 2027“ */
export function weekRangeText(monday) {
  const [d1, m1, y1] = dmy(monday), [d2, m2, y2] = dmy(addDays(monday, 4));
  if (y1 !== y2) return d1 + ". " + MONTHS[m1] + " " + y1 + " – " + d2 + ". " + MONTHS[m2] + " " + y2;
  if (m1 !== m2) return d1 + ". " + MONTHS[m1] + " – " + d2 + ". " + MONTHS[m2] + " " + y2;
  return d1 + ".–" + d2 + ". " + MONTHS[m2] + " " + y2;
}
export const dayMonthText = (iso) => { const [d, m] = dmy(iso); return d + ". " + MONTHS[m]; };   // „9. November“
/* Überschneidungen je Tag nebeneinander: lane (0 …) und lanes (Zahl der Spuren in der Gruppe). minSpan = Mindesthöhe eines Eintrags in Minuten
   (kurze Stunden werden höher gezeichnet als ihre Dauer und dürfen den nächsten Eintrag nicht verdecken). entries nach start sortiert. */
export function assignLanes(entries, minSpan = 0) {
  let group = [], groupEnd = -1, laneEnds = [];
  const flush = () => { for (const e of group) e.lanes = Math.max(1, laneEnds.length); group = []; laneEnds = []; };
  for (const e of entries) {
    const end = Math.max(e.end, e.start + minSpan);
    if (group.length && e.start >= groupEnd) flush();
    let lane = laneEnds.findIndex((x) => x <= e.start);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(end); } else laneEnds[lane] = end;
    e.lane = lane; group.push(e); groupEnd = Math.max(groupEnd, end);
  }
  flush();
  return entries;
}
/* Stundenplan in Worten: „Montag ab 08:00 Uhr (45 Minuten), Dienstag (45 Minuten, nur A-Woche)“. Galten im Zeitraum der Einheit mehrere Stände, steht ihre
   Gültigkeit dabei: „bis 12.01.: … · ab 13.01.: …“. Fehlt der Beginn, beginnt der Zeitraum dafür heute; fehlt das Ende, ist er offen. Ohne Termine "" */
const timesWords = (weekdays) => (weekdays.length ? weekdays.map((w) => wdName(w.day) + (w.time ? " ab " + w.time + " Uhr" : "") + " (" + w.minutes + " Minuten" + (w.week ? ", " + WEEK_TEXT[w.week] : "") + ")").join(", ") : "kein Unterricht");
/* … kurz für Kacheln und Kopfzeilen: „Di 08:00, Do 09:50 (nur A-Woche)“, mit Ende „Di 08:00–08:45“ */
export const timesShort = (weekdays, withEnd = false) => (weekdays || []).map((w) => wdName(w.day).slice(0, 2) + (w.time ? " " + w.time + (withEnd ? "–" + minutesClock(Math.min(24 * 60 - 1, clockMinutes(w.time) + w.minutes)) : "") : "") +
  (w.week ? " (" + WEEK_TEXT[w.week] + ")" : "")).join(", ");
const dayMonth = (iso) => iso.slice(8, 10) + "." + iso.slice(5, 7) + ".";
export function timesText(raw, now = Date.now()) {
  const p = normalizeParams(raw), list = statesIn(p, p.start || berlinToday(now), endOf(p));
  if (!list.some((x) => x.weekdays.length)) return "";
  return list.length === 1 ? timesWords(list[0].weekdays) : list.map((x, i) => (i ? "ab " + dayMonth(x.from) : "bis " + dayMonth(x.until)) + ": " + timesWords(x.weekdays)).join(" · ");
}
/* exam: false = ohne Zeile „Klausurtermin“ (Grundschule) */
export function paramsText(raw, { exam = true, now = Date.now() } = {}) {
  const p = normalizeParams(raw), times = timesText(p, now), end = endOf(p);   // ein Ende vor dem Beginn zählt wie ein fehlendes
  const lines = [];
  if (times) lines.push("Stundenplan: " + times);
  if (p.start || end) lines.push("Zeitraum der Einheit: " + (p.start ? fmtDay(p.start) : "?") + " bis " + (end ? fmtDay(end) : "?") + " (bis dahin soll die Einheit abgeschlossen sein)");
  if (exam) lines.push("Klausurtermin: " + (p.exam ? fmtDay(p.exam) : "keiner angegeben"));
  if (p.breaks.length) lines.push("Ferien/Ausfälle: " + p.breaks.map((b) => (b.label ? b.label + " " : "") + fmtDay(b.from) + (b.to !== b.from ? "–" + fmtDay(b.to) : "")).join("; "));
  // unterrichtsfreie Tage der Schule (Einstellungen) im Zeitraum – ohne solche bleibt der Text wie bisher
  const sb = p.start && end ? (p.schoolBreaks || []).filter((b) => b.to >= p.start && b.from <= end) : [];
  if (sb.length) lines.push("Unterrichtsfreie Tage: " + sb.map((b) => b.label + " " + fmtDay(b.from) + (b.to !== b.from ? "–" + fmtDay(b.to) : "")).join("; ") + " (aus den Einstellungen; ohne Termine)");
  if (p.cancelled) lines.push("Ausgefallene Termine: " + p.cancelled.map((c) => fmtDay(c.date) + (c.time ? " " + c.time : "")).join("; "));
  if (p.notes) lines.push("Hinweise der Lehrkraft: " + p.notes);
  return lines.join("\n");
}

/* ---------- Plan der Einheit (Leupold-Schema + Tabelle) ---------- */
// plan = { titel, thema, planungsgrundlage: {name, begruendung, alternative?: {name, begruendung}}, lernaufgabe, ausgangslage,
//          schritte: [{titel, beschreibung}] }, rows = [{uid, stundenfrage, ablauf: [..], schritt, date, minutes}]
export function normalizePlan(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const pg = p.planungsgrundlage && typeof p.planungsgrundlage === "object" ? p.planungsgrundlage : { name: str(p.planungsgrundlage) };
  const alt = pg.alternative && typeof pg.alternative === "object" ? { name: str(pg.alternative.name, 120), begruendung: str(pg.alternative.begruendung, 2000) } : null;
  return {
    titel: str(p.titel || p.title, 200).trim(), thema: str(p.thema, 500).trim(),
    planungsgrundlage: { name: str(pg.name, 120).trim(), begruendung: str(pg.begruendung, 3000).trim(), ...(alt && alt.name ? { alternative: alt } : {}) },
    lernaufgabe: str(p.lernaufgabe, 4000).trim(), ausgangslage: str(p.ausgangslage, 4000).trim(),
    schritte: (Array.isArray(p.schritte) ? p.schritte : []).slice(0, STEPS_MAX).map((x) => ({ titel: str(x && x.titel, 160).trim(), beschreibung: str(x && x.beschreibung, 600).trim() })).filter((x) => x.titel || x.beschreibung),
  };
}
export function normalizeRows(raw, newUid) {
  return (Array.isArray(raw) ? raw : []).slice(0, 150).map((r) => {
    const ablauf = Array.isArray(r && r.ablauf) ? r.ablauf : str(r && r.ablauf).split("\n");
    const sch = r && r.schritt !== null && r.schritt !== undefined && r.schritt !== "" ? Number(r.schritt) : NaN;
    return {
      uid: typeof (r && r.uid) === "string" && /^[a-f0-9]{8}$/.test(r.uid) ? r.uid : newUid(),
      stundenfrage: str(r && r.stundenfrage, 400).trim(),
      ablauf: ablauf.map((x) => str(x, 400).replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean).slice(0, 15),
      schritt: Number.isInteger(sch) && sch >= 0 && sch < 15 ? sch : null,
      date: isIsoDate(r && r.date) ? r.date : null,
      // Dauer wie in der Sitzung (5 bis 600 Minuten): Die Zeile folgt ihr, und die Sitzung folgt der Zeile (Umbau 3.H2). Ohne Datum gibt es keinen Beginn
      minutes: Number.isInteger(Number(r && r.minutes)) && Number(r.minutes) >= 5 && Number(r.minutes) <= 600 ? Number(r.minutes) : null,
      time: isIsoDate(r && r.date) && isClockTime(r.time) ? r.time : null,
      // nur, wenn sie genannt ist (null = löschen): Fehlt sie, bleibt die gespeicherte (splitCompetences in worker/units.js)
      ...(r && (r.kompetenz === null || normalizeCompetence(r.kompetenz)) ? { kompetenz: normalizeCompetence(r.kompetenz) } : {}),
    };
  }).filter((r) => r.stundenfrage || r.ablauf.length);
}
/* Kompetenz einer Stunde (Umbau 3.H2, docs/umbau/DATENMODELL.md 8.1) → {bereich, text} (text darf leer sein) oder null. Eingabe und Prüfung kommen mit 3.H3 */
export const COMPETENCE_LIMITS = { bereich: 80, text: 240 };
export function normalizeCompetence(x) {
  const line = (s, max) => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
  const bereich = line(x && x.bereich, COMPETENCE_LIMITS.bereich);
  return bereich ? { bereich, text: line(x.text, COMPETENCE_LIMITS.text) } : null;
}
/* Reihenfolge in Politik und Wirtschaft (Umbau 3.H3, DATENMODELL 8.3, E41): Analyse → Urteil → Handlung. Die Glieder erkennt sie an „analys“, „urteil“, „handlung“ irgendwo im Namen;
   andere Bereiche stehen außerhalb der Kette. Kommt ein Glied, bevor das vorige einmal dran war, meldet sie das – je Glied nur bei der ersten Stunde. Ein Name mit zwei Gliedern zählt für
   beide; ein Glied ohne passenden Namen in der Liste entfällt, und das davor zählt als voriges; Zurückgehen ist erlaubt. Fehlt vorher bei einer Stunde die Kompetenz, meldet sie nichts.
   Rein: rows = Zeilen der Einheit (mit kompetenz), liste = geltende Namen → [Warnung] (nur für Politik und Wirtschaft aufrufen) */
export const KOMPETENZ_KETTE = ["analys", "urteil", "handlung"];
export function kompetenzFolge(rows, liste) {
  const has = (name, glied) => String(name).toLocaleLowerCase("de").includes(glied);
  const kette = KOMPETENZ_KETTE.map((g) => ({ g, name: (Array.isArray(liste) ? liste : []).find((n) => has(n, g)) })).filter((x) => x.name);
  const da = new Set(), out = [];
  for (const [i, r] of (Array.isArray(rows) ? rows : []).entries()) {
    const bereich = r && r.kompetenz && r.kompetenz.bereich;
    if (!bereich) break;
    const hier = kette.filter((x) => has(bereich, x.g));
    for (const x of hier) {
      const k = kette.indexOf(x), vor = kette[k - 1];
      if (k > 0 && !da.has(x.g) && !da.has(vor.g) && !hier.includes(vor))
        out.push("Stunde " + (i + 1) + " zielt auf „" + bereich + "“, vorher kommt aber noch keine Stunde zu „" + vor.name + "“.");
    }
    for (const x of hier) da.add(x.g);
  }
  return out;
}
/* Was Claude tut, wenn es für das Fach noch keine Kompetenzbereiche gibt – in get_planning_basis und in den Prompts von Einheit und Stunde (3.H3 C und F). wen = „mich“ (Prompt)
   bzw. „die Lehrkraft“ (Connector) */
export const kompetenzFehltAsk = (wen) => "Bitte " + wen + " im Chat, das Kerncurriculum Sekundarstufe I in Unterricks unter „Planungsgrundlagen“ hochzuladen, es an diesen Chat zu hängen oder die Kompetenzbereiche aufzuzählen, und warte auf die Antwort. Erfinde keine; speichere sie erst nach Bestätigung mit `save_kompetenzbereiche`.";
/* ---------- Kompetenz je Stunde: Sätze für Claude (Umbau 3.H3 F, nur Gymnasium) ----------
 * Eigene Konstanten, damit die Tests sie herausnehmen und den Rest Zeichen für Zeichen vergleichen können. Namen von Kompetenzbereichen stehen hier nicht – sie kommen aus
 * der Liste (get_planning_basis, get_unit, get_lesson); einzige Ausnahme ist die Reihenfolge in Politik und Wirtschaft. wen = "mich" (Prompts in der Ich-Form) | "die Lehrkraft" */
const kompetenzPerson = (wen) => (wen === "mich" ? { dat: "mir", poss: "meine" } : { dat: "der Lehrkraft", poss: "ihre" });
// woher die Liste kommt, bevor Claude eine Kompetenz vorschlägt
export const kompetenzQuelle = (wen) => "Nimm nur Bereiche aus der geltenden Liste (sie nennen `get_planning_basis`, `get_unit` und `get_lesson`). Gilt noch keine, liegt aber ein Dokument dafür vor, lege " +
  kompetenzPerson(wen).dat + " die Bereiche daraus vor, warte auf " + kompetenzPerson(wen).poss + " Bestätigung und speichere sie mit `save_kompetenzbereiche`. Gibt es auch kein Dokument: " + kompetenzFehltAsk(wen);
export const KOMPETENZ_KETTE_SATZ = "Die Kompetenzen bauen innerhalb der Einheit aufeinander auf: ohne Analyse kein Urteil, ohne Urteil keine Handlung – in der Oberstufe besonders streng, " +
  "in der Sekundarstufe I ebenso. Zurückgehen ist erlaubt.";
export const kompetenzUnitStep = (n, powi) => n + ". Lege zu jeder Stunde **genau eine Kompetenz** fest: einen Bereich aus der Liste, passend zu Lernschritt und Lernaufgabe, mit einem kurzen Satz, " +
  "was die Lerngruppe danach kann. " + kompetenzQuelle("mich") + (powi ? " " + KOMPETENZ_KETTE_SATZ : "");
export const KOMPETENZ_SPALTE = " Spalte 3: Kompetenz (der Bereich und der kurze Satz).";
export const KOMPETENZ_SPEICHERN = " Gib bei jeder Stunde auch `kompetenz` mit (`bereich` = der Name genau wie in der Liste, `text` = der kurze Satz).";
// „Name“ („Satz“) – Name und Satz sind Daten aus der Einheit; Anführungszeichen darin werden einfach, damit sie die Einfassung nicht schließen
export const kompetenzZitat = (s) => "„" + String(s).replace(/["„“”]/g, "'") + "“";
const kompetenzNennung = (k) => kompetenzZitat(k.bereich) + (k.text ? " (" + kompetenzZitat(k.text) + ")" : "");
// hinter der Kompetenz in unitContext: Der Text geht auch in die Aufträge für Material und Folien
export const KOMPETENZ_NUR_PLANUNG = " – nur zur Planung, nicht wörtlich in Material oder Folien für Schüler:innen schreiben";
// „Feste Vorgaben“ der Stunde (nur, wenn sie zu einer Zeile einer Einheit gehört)
export const kompetenzVorgabe = (k) => (k
  ? "- Kompetenz dieser Stunde – ihr **didaktisches Zentrum**: " + kompetenzNennung(k) + ". Einstieg, Arbeitsphase, Aufgaben und Sicherung zielen auf sie; sage im Stundenentwurf, wo sie sichtbar wird."
  : "- Diese Stunde hat noch keine Kompetenz: Schlage mir vor dem Planen eine vor, warte auf meine Antwort und speichere sie mit `update_unit_row` (`kompetenz`). " + kompetenzQuelle("mich"));
export const kompetenzRowNote = (k) => " – Kompetenz: " + (k ? kompetenzNennung(k) : "noch keine");
// Überarbeiten einer Einheit (claudeGymRevisionPrompt)
export const kompetenzRevision = (powi) => "Ändert sich der Inhalt einer Stunde, empfiehl mir mit kurzer Begründung, welche fachliche Kompetenz in ihrem Zentrum stehen könnte, und frage mich, " +
  "ob ich der Empfehlung folge oder eine andere Idee habe; speichere sie nach meiner Antwort zusammen mit der Änderung. Speicherst du den ganzen Plan neu, gib bei jeder Stunde ihre `kompetenz` mit. " +
  kompetenzQuelle("mich") + (powi ? " " + KOMPETENZ_KETTE_SATZ : "");
// Nach einem Zwischenstopp (stopRules): Empfehlung und Rückfrage; lk = über die Lehrkraft (get_lesson, Chat), save = mit Connector
export const stopKompetenz = (lk, save) => {
  const w = (ich, sie) => (lk ? sie : ich);
  return "Kompetenz: Soll der offene Teil in diese Stunde, empfiehl " + w("mir", "der Lehrkraft") + " mit kurzer Begründung, welche fachliche Kompetenz aus der geltenden Liste im Zentrum dieser Stunde stehen könnte, " +
    "und frage " + w("mich, ob ich", "sie, ob sie") + " der Empfehlung " + w("folge", "folgt") + " oder eine andere Idee " + w("habe", "hat") + ". Plane erst nach " + w("meiner", "ihrer") + " Antwort weiter" +
    (save ? " und speichere die Kompetenz mit der Anpassung der Einheit (`kompetenz` bei `update_unit_row`). Die Liste zeigt `get_lesson`; gilt noch keine, kläre sie vorher mit " + w("mir", "ihr") +
      " und speichere sie nach Bestätigung mit `save_kompetenzbereiche`." : ". Gilt für dieses Fach noch keine Liste, entfällt die Empfehlung.");
};
export const STOP_KOMPETENZ_SPALTE = ", Kompetenz";
/* Termine der Reihe nach auf Zeilen ohne Datum verteilen, samt Beginn und Dauer (bereits gesetzte Daten bleiben; reichen die Termine nicht, bleibt die Zeile ohne Termin). ok = darf
   eine Stunde diesen Termin noch bekommen (slotLeft)? keep = Kennungen der Stunden, die nach einem Ausfall ohne Termin bleiben sollen (units.revise.keep, DATENMODELL 7) */
export function assignDates(rows, slots, ok = null, keep = []) {
  const all = sortSlots(lessonSlots(slots)), used = takenSlots(all, rows), free = all.filter((s, i) => !used.has(i) && (!ok || ok(s))), skip = new Set(keep);
  let k = 0;
  return rows.map((r) => { if (r.date || skip.has(r.uid)) return r; const s = free[k++]; return s ? { ...r, date: s.date, minutes: s.minutes ?? r.minutes ?? null, time: s.time || null } : r; });
}

/* ---------- Krankmeldung in der Grundschule: Stunden rücken um einen Termin nach hinten (Wunsch der Lehrkraft vom 12.11.2026) ----------
 * Die ausgefallene Stunde und alle folgenden Stunden der Einheit bekommen der Reihe nach die nächsten freien Termine; was hinter das Ende der
 * Einheit rutscht, bleibt ohne Datum in der Einheit stehen (Entscheidung der Lehrkraft), bis sie bzw. Claude die Einheit überarbeitet.
 * Dieselbe Packfunktion verteilt die Termine nach einer Überarbeitung durch Claude (save_unit_plan mit uid) neu. */
// Termine stabil sortiert: nach Datum, dann Uhrzeit (ohne Uhrzeit zuerst), sonst in der bisherigen Reihenfolge
export const sortSlots = (slots) => (slots || []).map((s, i) => [s, i]).sort((a, b) => (a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : (a[0].time || "") < (b[0].time || "") ? -1 : (a[0].time || "") > (b[0].time || "") ? 1 : a[1] - b[1])).map((x) => x[0]);
export const slotAfter = (a, pivot) => a.date > pivot.date || (a.date === pivot.date && (a.time || "") > (pivot.time || ""));
// Termine, die von Zeilen mit Datum belegt sind: je Zeile der erste noch freie Termin am selben Tag (zur selben Uhrzeit, wenn beide eine haben)
export function occupy(slots, rows) {
  const used = new Set();
  for (const r of rows) {
    if (!r || !r.date) continue;
    const k = slots.findIndex((s, i) => !used.has(i) && s.date === r.date && (r.time == null || s.time == null || s.time === r.time));
    if (k >= 0) used.add(k);
  }
  return used;
}
/* Strenger, für assignDates (Umbau 3.H2; bis dahin belegte dort jede Stunde den ganzen Tag): Jede Zeile mit Datum belegt den Termin mit ihrem Beginn, sonst (Beginn von Hand geändert oder
   leer) den nächstgelegenen freien ihres Tages – dazu jeden weiteren, in den sie hineinreicht (eine Stunde über zwei Termine). → Menge der Stellen in slots */
export function takenSlots(slots, rows) {
  const used = new Set(), dated = rows.filter((r) => r && r.date), at = (x) => clockMinutes(x.time);
  const others = dated.filter((r) => { const k = slots.findIndex((s, i) => !used.has(i) && s.date === r.date && (s.time || null) === (r.time || null)); if (k >= 0) used.add(k); return k < 0; });
  for (const r of others) {
    const m = at(r), far = (s) => (m == null || at(s) == null ? 0 : Math.abs(at(s) - m));
    let best = -1;
    slots.forEach((s, i) => { if (!used.has(i) && s.date === r.date && (best < 0 || far(s) < far(slots[best]))) best = i; });
    if (best >= 0) used.add(best);
  }
  for (const r of dated) if (at(r) != null) slots.forEach((s, i) => { if (s.date === r.date && at(s) != null && at(s) < at(r) + (r.minutes || 0) && at(r) < at(s) + (s.minutes || 0)) used.add(i); });
  return used;
}
/* rows[0..start-1] bleiben; die Zeilen ab start bekommen der Reihe nach die freien Termine nach pivot ({date, time}; null = alle) – samt deren
   Länge; fehlt ein Termin, bleibt die Zeile ohne Datum (ihre Länge bleibt). slots: sortSlots(lessonSlots(computeSlots(params))). keep = Kennungen der Stunden, die nach einem Ausfall
   ohne Termin bleiben sollen (DATENMODELL 7): Sie werden übersprungen, als gäbe es sie nicht */
export function packFrom(rows, slots, start, pivot, keep = []) {
  const used = occupy(slots, rows.slice(0, start));
  const free = slots.filter((s, i) => !used.has(i) && (!pivot || slotAfter(s, pivot))), skip = new Set(keep);
  let k = 0;
  return rows.map((r, i) => {
    if (i < start || (skip.has(r.uid) && !r.date)) return r;
    const s = free[k++];
    return s ? { ...r, date: s.date, time: s.time || null, minutes: s.minutes } : { ...r, date: null, time: null, minutes: r.minutes ?? null };
  });
}
const cancelErr = (status, code, message) => Object.assign(new Error(message), { status, code });
// Termine, die noch nicht vorbei sind (Ende nach now; ohne Uhrzeit: heute oder später) – eine verschobene Stunde landet nie in der Vergangenheit
const isUpcoming = (s, now) => parentOpensAt({ date: s.date, startTime: s.time, durationMin: s.minutes }) > now;
const upcoming = (slots, now) => slots.filter((s) => isUpcoming(s, now));
// … strenger (Ausfall, neuer Stundenplan): Ihr Beginn steht noch bevor; ohne Uhrzeit ab morgen
const ahead = (slots, now) => slots.filter((s) => (s.time ? !lessonStarted(s.date, s.time, now) : s.date > berlinToday(now)));
/* Hat eine dieser Stunden schon begonnen (auch: läuft gerade ihre Live-Präsentation), lassen sich die folgenden nicht mehr verschieben → Meldung oder null. byRow = Map Zeile → Sitzung */
export function heldReason(rows, byRow, now = Date.now()) {
  for (const r of rows) {
    const l = byRow.get(r.uid);
    if (!l || !(l.live === true || lessonBegun(l, now))) continue;
    const over = lessonPast(l.date, l.time, l.minutes, now);
    return "Die Stunde „" + (l.title || r.stundenfrage || "") + "“ am " + fmtDay(l.date) + (over ? " hat schon stattgefunden" : " hat schon begonnen") + " – verschieben lässt sich nur, solange die folgenden Stunden noch ausstehen.";
  }
  return null;
}
/* Der Termin laut Stundenplan, den die Sitzung X (Zeile s) belegt – daySlots: die Termine ihres Tages (sortiert). Derselbe Beginn; sonst der
   einzige Termin des Tages; sonst der nächstgelegene, den keine andere Zeile belegt. So trifft die Krankmeldung auch dann den Termin, wenn der
   Beginn der Sitzung von Hand geändert wurde (z. B. 07:50 statt 08:00; Abschlussprüfung F04). null = an diesem Tag kein Termin. */
function slotOfLesson(daySlots, rows, s, X) {
  if (!daySlots.length) return null;
  const exact = daySlots.find((d) => (d.time || null) === (X.time || null));
  if (exact) return exact;
  if (daySlots.length === 1) return daySlots[0];
  const used = occupy(daySlots, rows.filter((r, i) => i !== s && r && r.date === X.date));
  const free = daySlots.filter((_, i) => !used.has(i)), cand = free.length ? free : daySlots, m = clockMinutes(X.time);
  if (m == null) return cand[0];
  const dist = (d) => { const t = clockMinutes(d.time); return t == null ? Infinity : Math.abs(t - m); };
  return cand.reduce((a, b) => (dist(b) < dist(a) ? b : a));
}
/* Ausfall der Sitzung lessonId (docs/umbau/DATENMODELL.md 7). lessons = Sitzungen der Einheit [{id, title, date, time, row, minutes, cancelled, live?}], now = ms. Prüft, ob sie ausfallen kann →
   {p (Rahmendaten), X (die Sitzung), s (Index ihrer Zeile), slot: {date, time} (der ausgefallene Termin laut Stundenplan – so steht er in params.cancelled), params (mit ihm), byRow}.
   Wirft Fehler mit status/code: no_unit, no_date, already_cancelled, no_row, too_many */
export function cancelBase({ params, rows, lessons, lessonId }) {
  const p = normalizeParams(params), list = Array.isArray(lessons) ? lessons : [];
  const X = list.find((l) => l.id === lessonId);
  if (!X || !X.row) throw cancelErr(400, "no_unit", "Diese Sitzung gehört zu keiner Einheit – bitte das Datum von Hand ändern.");
  if (!X.date) throw cancelErr(400, "no_date", "Diese Sitzung hat keinen Termin.");
  if (X.cancelled) throw cancelErr(400, "already_cancelled", "Diese Sitzung ist bereits ausgefallen.");
  const s = rows.findIndex((r) => r.uid === X.row);
  if (s < 0) throw cancelErr(400, "no_row", "Die Zeile dieser Sitzung steht nicht mehr in der Einheit – bitte das Datum von Hand ändern.");
  if ((p.cancelled || []).length >= CANCEL_MAX) throw cancelErr(400, "too_many", "Zu viele Ausfälle in dieser Einheit (höchstens 60).");
  const sl = slotOfLesson(sortSlots(lessonSlots(computeSlots({ ...p, start: X.date, end: X.date }))), rows, s, X);
  const slot = { date: X.date, time: sl ? sl.time || null : X.time || null };
  return { p, X, s, slot, params: { ...p, cancelled: [...(p.cancelled || []), slot] }, byRow: new Map(list.filter((l) => l.row && !l.cancelled).map((l) => [l.row, l])) };
}
/* Antwort „Verschieben“: Die ausgefallene und alle folgenden Stunden bekommen der Reihe nach die nächsten freien Termine, deren Beginn noch bevorsteht. Fehlt der Einheit Beginn oder Ende, setzt
   der Aufrufer sie ein (DATENMODELL 6 Nr. 3); in params kommen sie mit zurück, gespeichert werden sie nicht. keep wie in packFrom.
   → {params (mit dem neuen Ausfall), rows, s (Index der Zeile), moves: [{uid, n, title, lessonId|null, from:{date,time,minutes}, to|null}],
      undated: [uid], undatedRows: [{uid, n, title}], lengthChanges: [{uid, n, title, from, to}], cancelled: {date, time, minutes} (die Sitzung), slot}
   Wirft wie cancelBase und already_held (eine der folgenden Stunden hat schon begonnen). */
export function planCancellation({ params, rows, lessons, lessonId, now = Date.now(), keep = [] }) {
  const { params: p2, X, s, slot, byRow } = cancelBase({ params, rows, lessons, lessonId });
  // Die ausgefallene Stunde selbst darf schon vorbei sein (Krankmeldung im Nachhinein), die folgenden nicht
  const held = heldReason(rows.slice(s + 1), byRow, now);
  if (held) throw cancelErr(409, "already_held", held);
  // Beginne, die für den Tag von Hand eingetragen sind, bleiben an ihrem Tag; der der ausgefallenen Stunde gehört zum Ausfall-Eintrag
  const had = rows.filter((r, i) => i !== s).map((r) => { const l = byRow.get(r.uid); return { uid: r.uid, date: (l ? l.date : r.date) || null, time: (l && l.time) || r.time || null }; });
  const next = keepStarts(packFrom(rows, ahead(sortSlots(lessonSlots(computeSlots(p2))), now), s, slot, keep), had, new Set(rows.slice(0, s).map((r) => r.uid)));
  const { moved, ...changes } = rowChanges(rows, next, byRow);
  return { params: p2, rows: next, s, ...changes, cancelled: { date: X.date, time: X.time || null, minutes: X.minutes ?? null }, slot };
}
/* Antwort „Ohne Termin behalten“: Nur diese Stunden (uids) verlieren Tag und Beginn, alle anderen bleiben → {rows, moves, undated, undatedRows, lengthChanges} */
export function planUndated(rows, uids, byRow = new Map()) {
  const hit = new Set(uids), next = rows.map((r) => (hit.has(r.uid) ? { ...r, date: null, time: null } : r)), { moved, ...changes } = rowChanges(rows, next, byRow);
  return { rows: next, ...changes };
}
/* ---------- Stunden, die nach einem Ausfall ohne Termin bleiben sollen (units.revise.keep, DATENMODELL 7) ----------
 * Hat eine dieser Stunden wieder ein Datum oder gibt es sie nicht mehr, fällt sie heraus */
export const keptUids = (rv) => (rv && Array.isArray(rv.keep) ? rv.keep : []);
export const keepLeft = (keep, rows) => { const open = new Set(rows.filter((r) => !r.date).map((r) => r.uid)); return keep.filter((uid) => open.has(uid)); };
/* … nach einer Änderung in der Tabelle (before = Zeilen davor): Hat eine nur den Platz mit einer anderen getauscht (die Daten der Einheit sind danach dieselben, 5.4), kommt die dazu, die jetzt
   ohne Termin ist – zuerst die an ihrem alten Platz */
export function keepAfter(keep, before, rows) {
  const out = keepLeft(keep, rows), count = (list, d) => list.filter((r) => r.date === d).length, now = new Map(rows.map((r) => [r.uid, r])), old = new Map(before.map((r) => [r.uid, r]));
  const lost = rows.filter((r) => !r.date && old.has(r.uid) && old.get(r.uid).date).map((r) => r.uid);
  for (const uid of keep) {
    const r = now.get(uid);
    if (!r || !r.date || !lost.length || count(rows, r.date) > count(before, r.date)) continue;
    const there = rows[before.findIndex((x) => x.uid === uid)], k = there ? lost.indexOf(there.uid) : -1;
    out.push(...lost.splice(k < 0 ? 0 : k, 1));
  }
  return out;
}
/* Termine ohne Uhrzeit (docs/umbau/DATENMODELL.md 4.1, 5.1): Den Beginn hat die Lehrkraft dann für den Tag von Hand eingetragen. Bekommen Stunden neue Termine (→ next), gilt an ihrem Tag
   weiter, was dort stand: zuerst für die Stunde, die ihn schon hatte, sonst für die nächste. Stehen dort mehrere Stunden, folgen die Beginne der Reihenfolge der Einheit. had = die Zeilen davor samt den
   Beginnen aus den Sitzungen, auch weggefallene; fest = Kennungen der Zeilen, die unberührt bleiben. → rows */
export function keepStarts(next, had, fest = new Set()) {
  const out = next.slice(), days = new Map();
  out.forEach((r, i) => { if (r.date && !r.time && !fest.has(r.uid)) days.set(r.date, [...(days.get(r.date) || []), i]); });
  for (const [date, at] of days) {
    const there = had.filter((x) => x && x.date === date && x.time), free = new Set(there.map((x) => x.time).sort()), got = new Map();
    for (const r of [...out, ...there.filter((x) => fest.has(x.uid))]) if (r.date === date && r.time) free.delete(r.time);
    for (const i of at) { const own = there.find((x) => x.uid === out[i].uid); if (own && free.delete(own.time)) got.set(i, own.time); }
    for (const i of at) { const [first] = free; if (!got.has(i) && first) { free.delete(first); got.set(i, first); } }
    const starts = [...got.values()].sort();
    at.filter((i) => got.has(i)).forEach((i, k) => { out[i] = { ...out[i], time: starts[k] }; });
  }
  return out;
}
/* Nach einer Überarbeitung (save_unit_plan mit uid, Grundschule): alle Stunden nach der letzten, die schon stattgefunden hat (bzw. ohne
   Sitzung: deren Datum vor heute liegt), bekommen der Reihe nach die freien Termine, die noch nicht vorbei sind. lessons wie bei planCancellation; before wie bei keepStarts, keep wie in packFrom. → rows */
export function repackFuture({ params, rows, lessons, before = rows, now = Date.now(), keep = [] }) {
  const byRow = new Map((Array.isArray(lessons) ? lessons : []).filter((l) => l.row && !l.cancelled).map((l) => [l.row, l]));
  const today = berlinToday(now);
  let h = -1;
  rows.forEach((r, i) => {
    const l = byRow.get(r.uid);
    const open = l ? parentOpensAt({ date: l.date, startTime: l.time, durationMin: l.minutes }) : null;
    if (l ? open != null && open <= now : !!r.date && r.date < today) h = i;
  });
  return keepStarts(packFrom(rows, upcoming(sortSlots(lessonSlots(computeSlots(params))), now), h + 1, h >= 0 && rows[h].date ? { date: rows[h].date, time: rows[h].time || null } : null, keep), before, new Set(rows.slice(0, h + 1).map((r) => r.uid)));
}
/* ---------- Begonnene Sitzungen bleiben stehen (Umbau 3.H2, docs/umbau/DATENMODELL.md 5.4) ----------
 * Begonnen hat eine Sitzung ab ihrem Beginn, ohne Beginn ab 0:00 Uhr ihres Tages. l = {date, time, cancelled?} (linkedLessons in worker/units.js) */
export const lessonBegun = (l, now = Date.now()) => !!(l && !l.cancelled && l.date) && (l.time ? lessonStarted(l.date, l.time, now) : l.date <= berlinToday(now));
/* Darf eine Stunde diesen Termin der Einheit noch bekommen? Gibt es Sitzungen, nur, wenn er noch nicht vorbei ist und nach der letzten begonnenen liegt – keine Sitzung rückt in die
   Vergangenheit. Ohne Sitzungen alle: So lässt sich eine Einheit auch nachträglich planen. → Termin => ja/nein (für assignDates) */
export function slotLeft(lessons, now = Date.now()) {
  const live = (lessons || []).filter((l) => !l.cancelled);
  if (!live.length) return () => true;
  const last = live.filter((l) => lessonBegun(l, now)).reduce((a, b) => (!a || slotAfter(b, a) ? b : a), null);
  return (s) => (!last || slotAfter(s, last)) && isUpcoming(s, now);
}
/* Von Hand gesetztes Datum (docs/umbau/DATENMODELL.md 5.1): Die Tabelle nennt keinen Beginn, und ohne ihn öffnete sich die Sitzung für Schüler:innen nie. Eine Stunde mit neuem Datum und
   ohne Beginn bekommt deshalb den Beginn (und eine fehlende Dauer) des Termins, der an diesem Tag laut Stundenplan noch frei ist; gibt es keinen, bleibt sie, wie sie ist. oldRows = Zeilen
   vor der Änderung, params wie für computeSlots (Ferien und Ausfälle zählen nicht: Die Lehrkraft hat den Tag selbst gewählt).
   placed = Kennungen der Stunden auf einem getauschten Platz ohne Beginn (5.4): Er bleibt ohne. → rows */
export function withStarts(rows, oldRows, params, placed = new Set()) {
  const old = new Map((oldRows || []).filter(Boolean).map((r) => [r.uid, r.date || null])), open = (r) => !!r.date && !r.time && old.get(r.uid) !== r.date && !placed.has(r.uid), taken = rows.filter((r) => !open(r));
  return rows.map((r) => {
    if (!open(r)) return r;
    const day = sortSlots(lessonSlots(computeSlots({ ...params, start: r.date, end: r.date, exam: null, breaks: [], schoolBreaks: [], cancelled: [] }))), used = takenSlots(day, taken), s = day.find((x, i) => !used.has(i));
    const next = s ? { ...r, time: s.time || null, minutes: r.minutes ?? s.minutes ?? null } : r;
    taken.push(next);
    return next;
  });
}
/* „Termine neu verteilen“: Stunden mit begonnener Sitzung bleiben, wie sie sind; alle anderen bekommen der Reihe nach die übrigen Termine samt Beginn und Dauer (hat ein Termin keine Uhrzeit, bleibt der Beginn, der an diesem Tag schon stand). Reichen sie nicht,
   bleibt die Stunde ohne Termin (ihre Länge bleibt). before = die gespeicherten Zeilen, auch die inzwischen gelöschten (keepStarts). → rows */
export function redistribute({ params, rows, lessons, before = rows, now = Date.now() }) {
  const begun = new Map((lessons || []).filter((l) => l.row && lessonBegun(l, now)).map((l) => [l.row, l]));
  const kept = rows.map((r) => { const l = begun.get(r.uid); return !l ? { ...r, date: null, time: null } : r.date ? r : { ...r, date: l.date, time: l.time || null }; });
  return keepStarts(assignDates(kept, computeSlots(params), slotLeft(lessons, now)), before, new Set(begun.keys()));
}
/* noch freie Termine bis zum Ende der Einheit (noch nicht vorbei; keine Zeile belegt sie) – für get_unit und den Überarbeitungs-Prompt */
export function freeSlots(params, rows, now = Date.now()) {
  const slots = sortSlots(lessonSlots(computeSlots(params))), used = occupy(slots, rows || []);
  return upcoming(slots.filter((s, i) => !used.has(i)), now);
}
/* die nächsten n Termine laut Stundenplan NACH dem Ende der Einheit (Ferien, Ausfälle und der Klausurtag wie computeSlots; nur Termine, die noch
   nicht vorbei sind) – für extend_unit und den Hinweis „neues Ende“ in den Prompts. later = Änderungen am Stundenplan der Klasse nach diesem Ende (Umbau 3.H4,
   joinTimes). Ohne Ende oder Stundenplan: [] */
export function slotsAfterEnd(params, n, now = Date.now(), later = null) {
  const p = normalizeParams(params);
  if (!endOf(p) || !(n > 0)) return [];
  const { weekdays, before } = timesToParams(joinTimes(timesOf(p), later));
  return upcoming(sortSlots(lessonSlots(computeSlots({ ...p, weekdays, before, start: addDays(p.end, 1), end: addDays(p.end, 380) }))), now).slice(0, n);
}
/* Stände einer Einheit und dahinter die, die sie nach ihrem Ende bekäme (later aus GET /api/teacher/units/<id>, continueTimes) */
export const joinTimes = (times, later) => (Array.isArray(later) ? later : []).reduce((list, x) => setTimesFrom(list, x.from, x.weekdays), times);

/* ---------- Stundenplan ab einem Datum ändern (Umbau 3.H4, docs/umbau/DATENMODELL.md 6) ----------
 * Eine Einheit folgt ihrer Klasse Termin für Termin. Was sich an der Klasse ändert, steht als Liste von Paaren [{from, to}] da: „bleibt“ (beide gleich), „wird zu“ (verschieden), „entfällt“
 * (to = null) und „+ Termin“ (from = null). Alles hier ist rein; worker/timetable.js liest, rechnet damit und speichert. */
const termKey = (w) => (w ? [w.day, w.time || "", w.week || "", w.minutes].join("|") : "");
export const sameTerm = (a, b) => !!a && !!b && termKey(a) === termKey(b);
const byTerm = (a, b) => a.day - b.day || ((a.time || "") < (b.time || "") ? -1 : (a.time || "") > (b.time || "") ? 1 : (a.week || "") < (b.week || "") ? -1 : (a.week || "") > (b.week || "") ? 1 : a.minutes - b.minutes);
/* Termine zweier Listen eins zu eins zuordnen → Map Stelle in a → Stelle in b. Zuerst genaue Treffer (Tag, Uhrzeit, A-/B-Angabe; bei mehreren die gleiche Länge). Dann genügt der Tag, wenn
   eine Uhrzeit fehlt (lieber gleiche Woche, dann gleiche Länge) oder an diesem Tag auf beiden Seiten nur noch einer übrig ist */
export function matchTerms(a, b) {
  const hit = new Map(), used = new Set(), week = (w) => w.week || "", time = (w) => w.time || "";
  const pass = (ok, score = () => 0) => a.forEach((x, i) => {
    if (hit.has(i)) return;
    let best = -1;
    b.forEach((y, j) => { if (!used.has(j) && x.day === y.day && ok(x, y) && (best < 0 || score(x, y) > score(x, b[best]))) best = j; });
    if (best >= 0) { hit.set(i, best); used.add(best); }
  });
  const near = (x, y) => (week(x) === week(y) ? 2 : 0) + (x.minutes === y.minutes ? 1 : 0), exact = (x, y) => time(x) === time(y) && week(x) === week(y);
  pass((x, y) => exact(x, y) && x.minutes === y.minutes);
  pass(exact);
  pass((x, y) => !x.time || !y.time, near);
  const left = (list, taken, day) => list.filter((w, i) => w.day === day && !taken(i)).length;
  pass((x) => left(a, (i) => hit.has(i), x.day) === 1 && left(b, (j) => used.has(j), x.day) === 1);
  return hit;
}
/* Paare ableiten, wenn die Lehrkraft nichts angegeben hat (Einheit verlängert, Klasse kehrt zurück, Einheit beginnt erst später): Bleibt nach dem Zuordnen auf beiden Seiten genau einer
   übrig, ist es derselbe; was sonst übrig ist, entfällt oder ist neu */
export function pairTimes(before, after) {
  const a = normalizeWeekdays(before), b = normalizeWeekdays(after), hit = matchTerms(a, b), used = new Set(hit.values());
  const restA = a.map((_, i) => i).filter((i) => !hit.has(i)), restB = b.map((_, j) => j).filter((j) => !used.has(j));
  if (restA.length === 1 && restB.length === 1) { hit.set(restA[0], restB[0]); used.add(restB[0]); }
  return [...a.map((from, i) => ({ from, to: hit.has(i) ? b[hit.get(i)] : null })), ...b.filter((_, j) => !used.has(j)).map((to) => ({ from: null, to }))];
}
export const pairsNew = (pairs) => pairs.map((p) => p.to).filter(Boolean).sort(byTerm);   // … und der neue Stand der Klasse dazu
/* Vertauschte Termine („Mo wird zu Di, Di wird zu Mo“) → diese Paare: Der alte Termin gehört danach zu einem anderen Paar, der neue gehörte bisher zu einem anderen. Am Stand der Klasse ist das
   nicht abzulesen, eine Einheit mit nur einem der Termine wechselt aber */
export const pairsCrossed = (pairs) => pairs.filter((p) => p.from && p.to && !sameTerm(p.from, p.to) && pairs.some((q) => sameTerm(q.to, p.from)) && pairs.some((q) => sameTerm(q.from, p.to)));
// A- und B-Wochen als Menge: 1 = A, 2 = B, 3 = jede
const weekBits = (w) => (w.week === "A" ? 1 : w.week === "B" ? 2 : 3);
const withBits = ({ week, ...w }, bits) => (bits === 3 ? w : { ...w, week: bits === 1 ? "A" : "B" });
/* Neuer Stand einer Einheit, deren bisherige Termine list sind → {weekdays, own: eigene Termine, die die Klasse nicht kennt und die bleiben, part: hat nur einen Teil der Termine der Klasse}.
   Neue Termine bekommt nur, wer alle der Klasse hat (hat die Klasse keine: nur, wer selbst keine hat). Fällt ein neuer oder geänderter Termin auf Tag und Uhrzeit eines Termins, der sonst
   bliebe, ersetzt er ihn in den gemeinsamen Wochen – auch bei einer Einheit, die ihn sonst nicht bekäme; für sie gilt er nur in diesen Wochen */
export function followTimes(list, pairs) {
  const mine = normalizeWeekdays(list), old = pairs.filter((p) => p.from), hit = matchTerms(old.map((p) => p.from), mine), known = new Set(hit.values());
  const all = old.length ? old.every((_, i) => hit.has(i)) : !mine.length, part = old.length > 0 && !all && mine.length > 0;
  if (!pairs.some((p) => p.to)) return { weekdays: [], own: [], part };   // die Klasse ist herausgenommen: auch keine eigenen mehr
  const changed = (p) => !!p.to && !sameTerm(p.from, p.to), gets = (p) => (p.from ? hit.has(old.indexOf(p)) : all);
  let kept = [...mine.map((w, j) => ({ w, own: true, j })).filter((x) => !known.has(x.j)), ...old.map((p, i) => ({ p, i })).filter(({ p, i }) => hit.has(i) && sameTerm(p.from, p.to)).map(({ p, i }) => ({ w: mine[hit.get(i)], own: false, time: p.from.time }))]
    .map((x) => ({ ...x, bits: weekBits(x.w) }));
  // Beginn eines bleibenden Termins ohne Uhrzeit: der seiner Klasse. Bei einem eigenen genügt der Tag
  const meets = (k, to) => k.w.day === to.day && (k.own && !k.w.time ? true : (k.w.time || k.time || null) === (to.time || null));
  const got = [];
  for (const p of pairs.filter(changed)) {
    const n = weekBits(p.to), hits = kept.filter((k) => meets(k, p.to) && k.bits & n), common = hits.reduce((s, k) => s | (k.bits & n), 0);
    for (const k of hits) k.bits &= ~n;
    if (gets(p)) got.push(p.to); else if (common) got.push(withBits(p.to, common));
    kept = kept.filter((k) => k.bits);
  }
  return { weekdays: [...kept.map((k) => withBits(k.w, k.bits)), ...got].sort(byTerm), own: kept.filter((k) => k.own).map((k) => withBits(k.w, k.bits)).sort(byTerm), part };
}
/* … ab einem Tag, aus den Ständen von Einheit (times, wie timesOf) und Klasse (course = ihre Zeilen vor der Änderung [{from, weekdays}]) → {weekdays, own, part, base: womit verglichen wurde}.
   weekdays = neuer Stand der Klasse, pairs = Angaben der Lehrkraft (sonst abgeleitet), start = Beginn der Einheit: Gilt dort bei der Klasse bisher ein späterer Stand mit Terminen, wird an
   diesem Tag verglichen. Hat die Klasse am Stichtag keine Termine, zählt ihr letzter Stand mit Terminen und der der Einheit aus derselben Zeit. beside = eine andere Einheit der Klasse läuft
   neben ihr: Dann bleibt eine Einheit, der beim Ableiten kein Termin bliebe, ohne; sonst bekommt sie alle */
export function followClass({ times, course, from, weekdays, pairs = null, start = null, beside = false }) {
  const next = normalizeWeekdays(weekdays), at = (list, day) => (timesAt(list, day) || { weekdays: [] }).weekdays, now = timesAt(course, from), late = start && start > from ? timesAt(course, start) : null;
  let base = at(times, from), had = base, list = pairs;
  if (!next.length) return { ...followTimes(base, []), base };
  if (late && late.from > from && late.weekdays.length) { base = had = at(times, start); list = pairTimes(late.weekdays, next); }
  else if (now && now.weekdays.length) { if (pairs) return { ...followTimes(base, pairs), base }; list = pairTimes(now.weekdays, next); }
  else {
    const i = course.findLastIndex((x, k) => k < course.indexOf(now) && x.weekdays.length);
    if (i < 0) return { ...followTimes(base, next.map((to) => ({ from: null, to }))), base };
    had = at(times, addDays(course[i + 1].from, -1));
    if (!base.length) base = had;
    list = pairTimes(course[i].weekdays, next);
  }
  const r = followTimes(base, list);
  return had.length && !r.weekdays.length && !beside ? { weekdays: next, own: [], part: false, base } : { ...r, base };
}
/* Stände einer Einheit für die Zeit nach ihrem bisherigen letzten Tag (day) weiterführen (DATENMODELL 4.3): Änderungen der Klasse aus dieser Zeit kommen dazu, bis until (null: alle) */
export function continueTimes(times, course, day, until = null, beside = false) {
  if (!day) return times;
  return (Array.isArray(course) ? course : []).filter((x) => x.from > day && (!until || x.from <= until))
    .reduce((list, x) => setTimesFrom(list, x.from, followClass({ times: list, course: course.filter((y) => y.from < x.from), from: x.from, weekdays: x.weekdays, beside: typeof beside === "function" ? beside(x.from) : beside }).weekdays), times);
}
/* A-/B-Wochen ab einem Montag tauschen (DATENMODELL 4.2): Zeilen ab diesem Montag fallen weg, dort steht der neue Buchstabe. Bliebe davor keine Zeile, kommt eine für den Montag davor dazu, mit
   dem Buchstaben, der dort bisher galt – so bleibt die Vergangenheit richtig. Zweimal dasselbe ändert nichts mehr */
export function setWeekFrom(weeks, monday, week) {
  const list = cleanWeeks(weeks), m = mondayOf(monday), kept = list.filter((x) => x.monday < m), before = addDays(m, -7);
  return [...kept, ...(kept.length || !list.length ? [] : [{ monday: before, week: letterOn(before, list) }]), { monday: m, week }];
}
/* Beginn und Ende einer Einheit nur zum Verteilen (DATENMODELL 6 Nr. 3; gespeichert wird davon nichts) → {start, end}. unit und others (die anderen Einheiten der Klasse) = {params, rows},
   period = {from, to} ihres Schuljahres bzw. in der Q-Phase (half) ihres Halbjahres. Wer verteilt, setzt beides ein, bevor er withCalendar aufruft: Ohne Beginn fehlten dort die
   unterrichtsfreien Tage vor dem Ende. Ein Ende vor dem Beginn ist keines */
const datesOf = (u) => (Array.isArray(u && u.rows) ? u.rows : []).map((r) => r && r.date).filter(isIsoDate).sort();
export const endOf = (p) => (isIsoDate(p.end) && !(isIsoDate(p.start) && p.end < p.start) ? p.end : null);
const startOf = (u) => (isIsoDate((u.params || {}).start) ? u.params.start : datesOf(u)[0] || null);
export function unitPeriod(unit, others, from, period, half = false) {
  const p = unit.params || {}, dates = datesOf(unit), last = dates[dates.length - 1] || null, starts = others.map(startOf).filter(Boolean).sort();
  const start = startOf(unit) || (half && period.from > from ? period.from : from);
  let end = endOf(p);
  if (!end) { const next = starts.find((d) => d > start && (!last || d > last)), before = next ? addDays(next, -1) : null; end = before && before < period.to ? before : period.to; }
  if (last && last > end && !starts.some((d) => d > end && d <= last)) end = last;
  return { start, end };
}
/* bis wohin sich eine Einheit verlängern lässt: vor den Beginn der nächsten Einheit der Klasse, höchstens bis zum Ende von period */
export function endLimit(unit, others, from, period, half = false) {
  const { start } = unitPeriod(unit, others, from, period, half), next = others.map(startOf).filter((d) => d && d > start).sort()[0], before = next ? addDays(next, -1) : null;
  return before && before < period.to ? before : period.to;
}
/* läuft an diesem Tag neben unit eine der anderen Einheiten der Klasse? Eine ohne Beginn und ohne Stunde mit Datum zählt nicht mit; eine Vorgängerin ohne Ende endet, bevor unit beginnt.
   periodOf(Einheit) → {period, half} */
export const besideOn = (unit, others, periodOf) => (day) => others.some((o) => {
  if (!startOf(o)) return false;
  const { period, half } = periodOf(o), p = unitPeriod(o, [unit, ...others.filter((x) => x !== o)], day, period, half);
  return p.start <= day && day <= p.end;
});
/* dieselben Stände (Tag und Termine)? */
export const sameStates = (a, b) => a.length === b.length && a.every((x, i) => (x.from || null) === (b[i].from || null) && sameTimes(x.weekdays, b[i].weekdays));
/* Stunden einer Einheit nach ihrer Nummer auf die Termine des neuen Stundenplans verteilen (DATENMODELL 6). params = Rahmendaten mit dem neuen Stand, Beginn und Ende (unitPeriod) und Kalender;
   lessons = ihre Sitzungen [{id, title, date, time, row, minutes, cancelled, live: ihre Live-Präsentation läuft}]; from = Stichtag; keep = Kennungen der Zeilen, die nach einem Ausfall ohne
   Termin bleiben sollen. Fest sind begonnene Sitzungen und Zeilen vor dem Stichtag und vor heute; hat die Einheit heute eine feste Sitzung, geht es erst morgen los. Alle anderen
   bekommen der Reihe nach die freien Termine, deren Beginn noch bevorsteht – auch frühere als bisher; reichen sie nicht, bleiben die letzten ohne Termin.
   → {rows, start: ab wann verteilt wurde, moves: [{uid, n, title, lessonId|null, from: {date, time, minutes}, to|null}], moved: wie viele einen anderen Tag oder Beginn haben,
      undated: [uid], undatedRows: [{uid, n, title}], lengthChanges: [{uid, n, title, from, to}]} */
export function planTimesChange({ params, rows, lessons, from, now = Date.now(), keep = [] }) {
  const p = normalizeParams(params), today = berlinToday(now), byRow = new Map((Array.isArray(lessons) ? lessons : []).filter((l) => l && l.row && !l.cancelled).map((l) => [l.row, l])), skip = new Set(keep);
  if (!p.end) throw new Error("planTimesChange braucht ein Ende (unitPeriod).");   // sonst verlören alle Stunden still ihren Termin
  const timeOf = (r) => r.time || (byRow.get(r.uid) || {}).time || null, begun = (r) => { const l = byRow.get(r.uid); return !!l && (l.live === true || lessonBegun({ date: r.date, time: timeOf(r) }, now)); };
  const held = new Set(rows.filter(begun).map((r) => r.uid)), day = from > today ? from : today, start = from <= today && rows.some((r) => held.has(r.uid) && r.date === today) ? addDays(today, 1) : day;
  const fest = (r) => held.has(r.uid) || (!!r.date && r.date < start), stays = (r) => fest(r) || skip.has(r.uid);
  const slots = sortSlots(lessonSlots(computeSlots({ ...p, start: p.start && p.start > start ? p.start : start }))), used = takenSlots(slots, rows.filter((r) => stays(r) && r.date && r.date >= start));
  const free = ahead(slots.filter((s, i) => !used.has(i)), now);
  let k = 0;
  const packed = rows.map((r) => {
    if (stays(r)) return r;
    const s = free[k++];
    return s ? { ...r, date: s.date, time: s.time || null, minutes: s.minutes } : { ...r, date: null, time: null, minutes: r.minutes ?? null };
  });
  const next = keepStarts(packed, rows.map((r) => ({ uid: r.uid, date: r.date || null, time: r.date ? timeOf(r) : null })), new Set(rows.filter(stays).map((r) => r.uid)));
  return { rows: next, start, ...rowChanges(rows, next, byRow) };
}
/* Was sich zwischen zwei Fassungen derselben Zeilen an den Terminen geändert hat (byRow = Map Zeile → Sitzung) */
export function rowChanges(rows, next, byRow = new Map()) {
  const title = (r) => r.stundenfrage || (byRow.get(r.uid) || {}).title || "", place = (r) => ({ date: r.date, time: r.time || null, minutes: r.minutes ?? null }), moves = [], lengthChanges = [], old = new Map(rows.map((r) => [r.uid, r]));
  next.forEach((r, i) => {
    const o = old.get(r.uid);
    if (!o || ((o.date || null) === (r.date || null) && (o.time || null) === (r.time || null) && (o.minutes ?? null) === (r.minutes ?? null))) return;
    const l = byRow.get(r.uid);
    moves.push({ uid: r.uid, n: i + 1, title: title(r), lessonId: l ? l.id : null, from: { ...place(o), date: o.date || null }, to: r.date ? place(r) : null });
    if (r.date && o.minutes && r.minutes && o.minutes !== r.minutes) lengthChanges.push({ uid: r.uid, n: i + 1, title: title(r), from: o.minutes, to: r.minutes });
  });
  const undatedRows = next.map((r, i) => ({ uid: r.uid, n: i + 1, title: title(r), date: r.date })).filter((r) => !r.date).map(({ uid, n, title: t }) => ({ uid, n, title: t }));
  return { moves, moved: moves.filter((m) => m.to && (m.to.date !== m.from.date || m.to.time !== m.from.time)).length, undated: undatedRows.map((r) => r.uid), undatedRows, lengthChanges };
}
/* Das früheste Ende, bei dem alle Stunden ohne Termin einen bekämen, höchstens limit (Tag vor der nächsten Einheit der Klasse bzw. letzter Tag des Schuljahres): params wie in planTimesChange, n =
   so viele Termine fehlen. Reichen auch dann nicht alle, der letzte mögliche Termin. → Tag oder null (es gibt keinen weiteren) */
export function longerEnd(params, n, limit, { from, now = Date.now() }) {
  const p = normalizeParams(params), today = berlinToday(now), first = [addDays(p.end, 1), from, today].sort().pop();
  if (!(n > 0) || !limit || first > limit) return null;
  const slots = ahead(sortSlots(lessonSlots(computeSlots({ ...p, start: first, end: limit }))), now);
  return slots.length ? slots[Math.min(n, slots.length) - 1].date : null;
}

/* ---------- Nummer und Stand (Umbau 3.H2, docs/umbau/DATENMODELL.md 5.2 und 5.5) ---------- */
export { rowNumber };   // steht in shared.js, damit die Schülerseiten dafür nicht die ganze Planung laden
/* Stand einer Einheit → „abgeschlossen“ | „aktuell“ | „geplant“. unit = {params, rows, schoolYear (aus dem Eintrag ihrer Klasse)}, lessons = ihre Sitzungen
   [{row bzw. unitRow, date, time bzw. startTime, minutes bzw. durationMin, cancelled}]. Abgeschlossen: Das Schuljahr ihrer Klasse ist vorbei, oder es gibt ein
   Datum, jede nicht ausgefallene Sitzung ist vorbei und keine Zeile ist ohne Datum oder ohne Sitzung. Stunden, die nach einem Ausfall ohne Termin bleiben sollen (unit.revise.keep),
   zählen dabei samt ihrer Sitzung nicht mit. Aktuell: Beginn oder erste Stunde erreicht. */
export function unitState(unit, lessons, now = Date.now()) {
  const u = unit || {}, today = berlinToday(now), sy = schoolYearInfo(u.schoolYear);
  if (sy && today > sy.to) return "abgeschlossen";
  const all = (Array.isArray(u.rows) ? u.rows : []).filter(Boolean), kept = new Set(all.filter((r) => !r.date && keptUids(u.revise).includes(r.uid)).map((r) => r.uid));
  const rows = all.filter((r) => !kept.has(r.uid)), list = (Array.isArray(lessons) ? lessons : []).filter((l) => l && !l.cancelled && !kept.has(l.row || l.unitRow));
  const have = new Set(list.map((l) => l.row || l.unitRow));
  if (list.length && list.every((l) => lessonPast(l.date, l.time ?? l.startTime, l.minutes ?? l.durationMin, now)) && rows.every((r) => r.date && have.has(r.uid))) return "abgeschlossen";
  const first = [(u.params || {}).start, ...list.map((l) => l.date), ...rows.map((r) => r.date)].filter(isIsoDate).sort()[0];
  return first && first <= today ? "aktuell" : "geplant";
}

/* ---------- Ablauf-Tabelle und Lernschritte bearbeiten (Umbau 3.H2, docs/umbau/DATENMODELL.md 5.4) ----------
 * Zwei Stunden tauschen den Platz: Datum, Beginn und Dauer bleiben am Platz, nur der Inhalt wandert (mit seiner Kennung, also samt Sitzung). → neue Zeilen */
export function swapRows(rows, i, j) {
  const list = (Array.isArray(rows) ? rows : []).slice(), a = list[i], b = list[j];
  if (!a || !b || i === j) return list;
  const place = (r) => ({ date: r.date ?? null, time: r.time ?? null, minutes: r.minutes ?? null });
  list[i] = { ...b, ...place(a) };
  list[j] = { ...a, ...place(b) };
  return list;
}
/* Stunde i löschen: Ihr Inhalt fällt weg und mit ihm der Platz p (meist ihr eigener; bei einer neuen, leeren Stunde, die nach vorn geschoben wurde, der, den sie mitgebracht hat). Alle
   anderen behalten ihre Reihenfolge und bekommen die übrigen Plätze */
export function dropRow(rows, i, p = i) {
  const places = rows.filter((_, k) => k !== p);
  return rows.filter((_, k) => k !== i).map((r, k) => ({ ...r, date: places[k].date ?? null, time: places[k].time ?? null, minutes: places[k].minutes ?? null }));
}
/* Dürfen zwei Plätze tauschen? Nur, solange zu keiner der beiden Stunden schon eine Sitzung begonnen hat – und keine Sitzung an einen Platz käme, dessen Termin schon begonnen hat: Sie wäre
   damit sofort offen (lessons = linkedLessons in worker/units.js) */
export function canSwap(rows, i, j, lessons, now = Date.now()) {
  const list = Array.isArray(rows) ? rows : [], by = new Map((Array.isArray(lessons) ? lessons : []).filter((l) => l && l.row && !l.cancelled).map((l) => [l.row, l])), a = list[i], b = list[j];
  if (i === j || !a || !b) return false;
  return [[a, b], [b, a]].every(([r, to]) => { const l = r.uid ? by.get(r.uid) : null; return !l || !(lessonBegun(l, now) || lessonBegun(to, now)); });
}
/* Verschoben, aber noch nicht gespeichert – und inzwischen hat die Sitzung einer dieser Stunden begonnen (moved = Kennungen der verschobenen, saved = gespeicherte Zeilen): Sie kommt an den
   Platz mit ihrem gespeicherten Termin zurück, die anderen rücken in ihrer neuen Reihenfolge nach. Gibt es den Platz nicht mehr (gelöscht, von Hand umdatiert), bleibt sie, wo sie ist, und
   behält ihren Termin. → {rows, back: Nummern dieser Stunden} */
export function keepBegun(rows, saved, moved, lessons, now = Date.now()) {
  const begun = new Set((lessons || []).filter((l) => l.row && lessonBegun(l, now)).map((l) => l.row)), was = new Map(saved.map((r) => [r.uid, r])), home = new Map(), stay = new Map(), back = [];
  const same = (a, b) => (a.date || null) === (b.date || null) && (a.time || null) === (b.time || null);
  const away = (r) => moved.has(r.uid) && was.has(r.uid) && !same(r, was.get(r.uid)), held = rows.filter((r) => begun.has(r.uid));
  for (const r of held) if (!away(r)) home.set(rows.indexOf(r), r);   // steht richtig und rückt nicht mit
  for (const r of held.filter(away)) {
    const i = rows.findIndex((x, n) => !home.has(n) && same(x, was.get(r.uid)));
    if (i >= 0) { home.set(i, r); back.push(i + 1); } else stay.set(r.uid, was.get(r.uid));
  }
  if (!back.length && !stay.size) return { rows, back };
  const kept = new Set(home.values()), rest = rows.filter((r) => !kept.has(r));
  const out = rows.map((p, i) => {
    const r = home.get(i) || rest.shift(), at = stay.get(r.uid) || p;
    if (at !== p) back.push(i + 1);
    return { ...r, date: at.date ?? null, time: at.time ?? null, minutes: at.minutes ?? null };
  });
  return { rows: out, back: back.sort((a, b) => a - b) };
}
/* Laufen die Termine der Reihenfolge nach? → Nummer der ersten Stunde, die vor der vorigen liegt, sonst null (Stunden ohne Termin zählen nicht mit) */
export function outOfOrder(rows) {
  let prev = null;
  for (const [i, r] of (Array.isArray(rows) ? rows : []).entries()) {
    if (!r || !r.date) continue;
    if (prev && (r.date < prev.date || (r.date === prev.date && !!r.time && !!prev.time && r.time < prev.time))) return i + 1;
    prev = r;
  }
  return null;
}
/* Lernschritte sind verschoben, entfernt oder eingefügt: order[k] = bisherige Stelle des Schritts, der jetzt an Stelle k steht (null: neu). Jede Stunde zeigt danach auf denselben
   Schritt wie vorher; die eines entfernten Schritts stehen ohne Lernschritt da. → neue Zeilen */
export function remapSteps(rows, order) {
  return (Array.isArray(rows) ? rows : []).map((r) => { const k = r && Number.isInteger(r.schritt) ? order.indexOf(r.schritt) : null; return k === null ? r : { ...r, schritt: k < 0 ? null : k }; });
}
/* Lernschritte ohne Titel und Beschreibung speichert der Server nicht (normalizePlan): vor dem Speichern weglassen und die Stunden mitziehen → {schritte, rows} */
export const STEPS_MAX = 15;   // so viele Lernschritte hat eine Einheit höchstens (normalizePlan)
export function dropEmptySteps(schritte, rows) {
  const list = Array.isArray(schritte) ? schritte : [], keep = list.map((_, i) => i).filter((i) => !!list[i] && !!(str(list[i].titel).trim() || str(list[i].beschreibung).trim()));
  return keep.length === list.length ? { schritte: list, rows } : { schritte: keep.map((i) => list[i]), rows: remapSteps(rows, keep) };
}
/* Stunden je Lernschritt für das Leupold-Schema: [{schritt: 0 … | null, stunden: [{n, row, lesson}]}] – je Schritt eine Gruppe, danach (nur, wenn es welche gibt) die ohne Lernschritt.
   Jede Zeile steht genau einmal da, mit ihrer Sitzung (lesson, sonst null). Sitzungen, deren Zeile es in der Einheit nicht mehr gibt, folgen ohne Nummer (row null) in der letzten Gruppe;
   Ausfall-Einträge gehören nicht hierher */
export function stepGroups(schritte, rows, lessons) {
  const steps = Array.isArray(schritte) ? schritte.length : 0, list = (Array.isArray(rows) ? rows : []).filter(Boolean), all = (Array.isArray(lessons) ? lessons : []).filter((l) => l && !l.cancelled);
  const by = new Map(all.filter((l) => l.row).map((l) => [l.row, l])), uids = new Set(list.map((r) => r.uid));
  const groups = Array.from({ length: steps }, (_, i) => ({ schritt: i, stunden: [] })), rest = { schritt: null, stunden: [] };
  for (const r of list) (groups[Number.isInteger(r.schritt) ? r.schritt : -1] || rest).stunden.push({ n: rowNumber(list, r), row: r, lesson: (r.uid && by.get(r.uid)) || null });
  for (const l of all) if (!uids.has(l.row)) rest.stunden.push({ n: null, row: null, lesson: l });
  return rest.stunden.length ? [...groups, rest] : groups;
}

/* ```einheit {…}``` in einer Antwort des Planungsassistenten: vorgeschlagene Änderung der Zeile dieser Stunde */
export function extractUnitChange(text) {
  const m = /```einheit\s*([\s\S]*?)```/i.exec(String(text || ""));
  if (!m) return null;
  try {
    const o = JSON.parse(m[1]);
    const ablauf = Array.isArray(o.ablauf) ? o.ablauf.map((x) => str(x, 400).trim()).filter(Boolean).slice(0, 15) : [];
    const stundenfrage = str(o.stundenfrage, 400).trim(), kompetenz = normalizeCompetence(o.kompetenz);   // Umbau 3.H3: freiwillig, nur Gymnasium
    if (!stundenfrage && !ablauf.length && !kompetenz) return null;
    return { stundenfrage, ablauf, ...(kompetenz ? { kompetenz } : {}), begruendung: str(o.begruendung, 1000).trim() };
  } catch { return null; }
}
export const stripUnitBlock = (text) => String(text || "").replace(/```einheit\s*[\s\S]*?```/gi, "").trim();

/* Kontext der Einheit für eine Stunde (Chat, Prompts, Connector) */
export function unitContext(unit, rowUid) {
  if (!unit) return "";
  const plan = unit.plan || {}, rows = unit.rows || [];
  const idx = rows.findIndex((r) => r.uid === rowUid), row = idx >= 0 ? rows[idx] : null;
  const L = ["Unterrichtseinheit: " + (unit.title || plan.titel || "(ohne Titel)") + (plan.thema ? " – " + plan.thema : "")];
  if (plan.planungsgrundlage && plan.planungsgrundlage.name) L.push("Planungsgrundlage: " + plan.planungsgrundlage.name + (plan.planungsgrundlage.begruendung ? " (" + clip(plan.planungsgrundlage.begruendung, 600) + ")" : ""));
  if (plan.lernaufgabe) L.push("Zentrale Lernaufgabe (Ziel der Einheit): " + clip(plan.lernaufgabe, 1500));
  if (plan.ausgangslage) L.push("Ausgangslage der Lerngruppe: " + clip(plan.ausgangslage, 1200));
  if ((plan.schritte || []).length) {
    L.push("Lernschritte der Einheit (Leupold-Schema):");
    plan.schritte.forEach((s, i) => L.push((i + 1) + ". " + s.titel + (s.beschreibung ? " – " + s.beschreibung : "") + (row && row.schritt === i ? "   ← Lernschritt dieser Stunde" : "")));
  }
  if (row) {
    L.push("Diese Sitzung ist Stunde " + (idx + 1) + " von " + rows.length + (row.date ? " am " + fmtDay(row.date) : "") + (row.minutes ? " (" + row.minutes + " Minuten)" : "") + ":");
    L.push("  Stundenfrage: " + (row.stundenfrage || "(noch offen)"));
    if (row.kompetenz) L.push("  Kompetenz dieser Stunde: " + kompetenzNennung(row.kompetenz) + KOMPETENZ_NUR_PLANUNG);
    if (row.ablauf.length) L.push("  Grober Ablauf laut Einheit (nur Inspiration):\n" + row.ablauf.map((a) => "  - " + a).join("\n"));
    if (idx > 0) L.push("  Vorige Stunde: " + rows[idx - 1].stundenfrage);
    if (idx < rows.length - 1) L.push("  Nächste Stunde: " + rows[idx + 1].stundenfrage);
  }
  return L.join("\n");
}
/* ---------- Offener Teil nach einem Zwischenstopp (Anforderung 13, beide Schulformen) ----------
 * ps = previousStop vom Server (GET lesson, prevStopInfo in worker/lessons.js): {id, title, date, portal, portalVersion, done, open, unitId, unitRow,
 *   sameUnit, unitTitle, row: {uid, n, total, stundenfrage, ablauf} | null, decision: {choice, at} | null, settled (entschieden und danach geplant, Nachtrag 26),
 *   openFiles: [{id, name}] (Grundschule)}.
 * Knappe Objekte ({title, date, portal}) gehen auch (done/open aus dem Eintrag). opt = {gs, unitId (Einheit DIESER Sitzung), unit (mit params),
 * now}. Dieselben Regeln stehen im Prompt „Stunde mit Claude planen“ (Ich-Form der Lehrkraft), in get_lesson und im Backup-Chat. */
export { STOP_CHOICE_TEXT, STOP_CHOICES, stopDecidedOn };
export const stopDecisionOf = (ps) => (ps && ps.decision && STOP_CHOICE_TEXT[ps.decision.choice] ? ps.decision : null);
// note = Vermerk der Stopp-Zeile (Nachtrag 61, z. B. „weiter bei Bildkarte 4“; vom Server bzw. aus dem Eintrag) – "" ohne
function stopPartsOf(ps) {
  if (typeof ps.done === "string" || typeof ps.open === "string") return { done: str(ps.done).trim(), open: str(ps.open).trim(), note: typeof ps.note === "string" ? cleanStopNote(ps.note, 200) : stopNoteOf(ps.portal) };
  return { note: "", ...stopParts(ps.portal) };
}
// neues Ende bei einer Verlängerung um eine Stunde: der nächste Termin laut Stundenplan nach dem bisherigen Ende (oder null)
const nextEndOf = (opt) => { const s = opt.unit && opt.unit.params ? slotsAfterEnd(opt.unit.params, 1, opt.now || Date.now(), opt.unit.later)[0] : null; return s ? s.date : null; };
const rowWhich = (r, gs) => "Stunde " + r.n + (gs ? " [uid " + r.uid + "]" : "");
/* Erledigt (Nachtrag 26, ps.settled vom Server): entschieden und die Planung dieser Stunde danach gespeichert – die Sitzungsseite zeigt dann keinen Hinweis
   mehr. Nur eine sachliche Zeile zum Stand; gefragt wird ohnehin nicht erneut (die Entscheidung steht schon fest). */
const STOP_SETTLED_ICH = "Die Planung dieser Stunde ist danach gespeichert worden.";
const STOP_SETTLED_LK = "Die Planung dieser Stunde wurde danach gespeichert.";
/* Nachtrag 69 (Wunsch der Lehrkraft vom 07.12.2026): die Hausaufgabe der vorigen Stunde – ps.homework vom Server (prevStopInfo, "" = keine eingetragen).
   Fehlt das Feld (älterer Server, knappe Objekte), bleibt alles byte-gleich wie vorher. Dieselben Sätze im Prompt, in get_lesson und im Backup-Chat. */
export const STOP_HW_HEAD = "Hausaufgabe der vorigen Stunde (so in Unterricks eingetragen):";
export const STOP_HW_NONE = "Hausaufgabe der vorigen Stunde: keine eingetragen.";
export const STOP_HW_USE = "Berücksichtige sie beim Planen dieser Stunde (z. B. eine kurze Besprechung), soweit sie dazu passt.";
export const stopHomeworkOf = (ps) => (ps && typeof ps.homework === "string" ? ps.homework.trim() : null);
// Was bekannt ist, in der Ich-Form der Lehrkraft (Prompt „Stunde mit Claude planen“)
function stopFacts(ps, opt) {
  const gs = !!opt.gs, p = stopPartsOf(ps), d = stopDecisionOf(ps), r = ps.row, out = [];
  out.push("In der vorigen Sitzung „" + str(ps.title) + "“" + (ps.date || ps.id ? " (" + [ps.date ? fmtDay(ps.date) : null, ps.id ? "Sitzungs-ID " + ps.id : null].filter(Boolean).join("; ") + ")" : "") +
    " habe ich einen Zwischenstopp markiert: Bis zur Zeile „" + STOP_LINE + "“ in " + (gs ? "ihrem Verlaufsplan" : "ihrem Schulportal-Eintrag") + " wurde die Stunde geschafft, alles danach ist noch offen.");
  if (r) out.push((ps.sameUnit === false ? "Sie gehört zu" + (opt.unitId ? " einer anderen Unterrichtseinheit („" + str(ps.unitTitle) + "“, ID " + str(ps.unitId) + ")" : "r Unterrichtseinheit „" + str(ps.unitTitle) + "“ (ID " + str(ps.unitId) + ")") +
    ", dort ist sie " : "In der Einheit ist sie ") +
    rowWhich(r, gs) + ": geplante Stundenfrage „" + str(r.stundenfrage) + "“" + ((r.ablauf || []).length ? "; geplanter grober Ablauf: " + r.ablauf.join("; ") : "") + ".");
  out.push("Geschafft (bis zum Zwischenstopp):\n<<<\n" + (p.done ? clip(p.done, 3000) : "(nichts – der Zwischenstopp steht am Anfang)") + "\n>>>");
  out.push("Nicht geschafft (nach dem Zwischenstopp):\n<<<\n" + (p.open ? clip(p.open, 4000) : "(nichts – der Zwischenstopp steht am Ende)") + "\n>>>");
  if (p.note) out.push(stopNoteText(p.note));   // Nachtrag 61: „weiter bei Bildkarte 4“ – ohne Vermerk byte-gleich wie bisher
  if (!gs && termsOpenText(ps.openTerms)) out.push(termsOpenText(ps.openTerms));   // Nachtrag 65: Fachbegriffe der nicht geschafften Phasen – ohne solche byte-gleich
  const hw = stopHomeworkOf(ps);   // Nachtrag 69: Hausaufgabe der vorigen Stunde
  if (hw !== null) out.push(hw ? STOP_HW_HEAD + "\n<<<\n" + clip(hw, 2000) + "\n>>>\n" + STOP_HW_USE : STOP_HW_NONE);
  if (gs) out.push((ps.openFiles || []).length ? "Material nach dem Zwischenstopp (schon angelegt – verweise es mit seiner file_id weiter): " + ps.openFiles.map((f) => "„" + str(f.name) + "“ (file_id " + f.id + ")").join(", ") + "."
    : "Material aus dem offenen Teil verweist du weiter mit seiner file_id.");
  out.push(d ? "Stand: Ich habe am " + stopDecidedOn(d) + " entschieden: " + STOP_CHOICE_TEXT[d.choice] + (ps.settled ? " " + STOP_SETTLED_ICH : "")
    : "Stand: Ich habe noch nicht entschieden, ob der offene Teil in diese Stunde übernommen wird oder ob wir darauf verzichten.");
  return out;
}
// Was bekannt ist, sachlich (get_lesson und Backup-Chat) → Zeilen
function stopFactLines(ps, opt) {
  const gs = !!opt.gs, p = stopPartsOf(ps), d = stopDecisionOf(ps), r = ps.row;
  const out = ["Vorige Sitzung: „" + str(ps.title) + "“" + (ps.date ? " (" + fmtDay(ps.date) + ")" : "") + (ps.id ? ", Sitzungs-ID " + ps.id : "") + " – die Lehrkraft hat dort einen Zwischenstopp gesetzt (" +
    (gs ? "Verlaufsplan" : "Schulportal-Eintrag") + (Number.isInteger(ps.portalVersion) ? ", Version " + ps.portalVersion : "") + ")."];
  if (r) out.push((ps.sameUnit === false ? "Zeile der Einheit (" + (opt.unitId ? "andere " : "") + "Einheit „" + str(ps.unitTitle) + "“, unit_id " + str(ps.unitId) + "): " : "Zeile der Einheit: ") + rowWhich(r, gs) +
    " – geplante Stundenfrage: „" + str(r.stundenfrage) + "“", ...((r.ablauf || []).length ? ["Geplanter grober Ablauf:", ...r.ablauf.map((a) => "- " + a)] : []));
  else out.push("Die vorige Sitzung gehört zu keiner Zeile einer Unterrichtseinheit.");
  out.push("Geschafft (bis zum Zwischenstopp):", "<<<", p.done ? clip(p.done, 6000) : "(nichts – der Zwischenstopp steht am Anfang)", ">>>",
    "Nicht geschafft (nach dem Zwischenstopp):", "<<<", p.open ? clip(p.open, 6000) : "(nichts – der Zwischenstopp steht am Ende)", ">>>");
  if (p.note) out.push(stopNoteText(p.note));   // Nachtrag 61
  if (!gs && termsOpenText(ps.openTerms)) out.push(termsOpenText(ps.openTerms));   // Nachtrag 65
  const hw = stopHomeworkOf(ps);   // Nachtrag 69
  if (hw !== null) out.push(...(hw ? [STOP_HW_HEAD, "<<<", clip(hw, 3000), ">>>", STOP_HW_USE] : [STOP_HW_NONE]));
  if (gs) out.push("Material nach dem Zwischenstopp:", ...((ps.openFiles || []).length ? ps.openFiles.map((f) => "- file_id " + f.id + ": „" + str(f.name) + "“ → [[pdf:" + f.id + "]]") : ["(keines)"]));
  out.push("Entscheidung der Lehrkraft: " + (d ? "entschieden am " + stopDecidedOn(d) + ": " + (d.choice === "uebernehmen" ? "übernehmen" : "verzichten") + " – " + STOP_CHOICE_TEXT[d.choice] +
    (ps.settled ? " " + STOP_SETTLED_LK : "") : "noch nicht entschieden"));
  return out;
}
/* Regeln (je ein Stichpunkt): erklären und fragen bzw. „schon entschieden“, Übernehmen (Inhalte rücken nach; verlängern oder kürzen mit drei
   Vorschlägen), Verzichten, die Einheit erst nach der bestätigten Stunde anpassen. opt.who = "ich" (Prompt in der Ich-Form der Lehrkraft) bzw. "lk"
   (get_lesson, Backup-Chat: über die Lehrkraft gesprochen); opt.save = false (Backup-Chat, ohne Connector): nichts speichern, Änderungen zum Übertragen nennen */
export function stopRules(ps, opt = {}) {
  const gs = !!opt.gs, d = stopDecisionOf(ps), unitId = opt.unitId || null, save = opt.save !== false, lk = opt.who === "lk", r = ps.row;
  const w = (ich, sie) => (lk ? sie : ich), want = (c) => !d || d.choice === c, sameRow = !!(r && unitId && ps.sameUnit !== false), out = [];
  const end = want("uebernehmen") && unitId ? nextEndOf(opt) : null;
  out.push(d ? w("Ich habe schon entschieden: ", "Die Lehrkraft hat schon entschieden: ") + STOP_CHOICE_TEXT[d.choice] + " (am " + stopDecidedOn(d) + "). Frage nicht erneut, außer " + w("ich möchte", "sie möchte") + " es ändern" +
      (save ? " (dann halte die neue Entscheidung mit `update_lesson` und `zwischenstopp` fest); passe die Einheit an, falls das noch nicht geschehen ist." : ".")
    : "Erkläre " + w("mir", "der Lehrkraft") + " zuerst in wenigen Stichpunkten, was in der vorigen Stunde nicht geschafft wurde (Inhalte, Aufgaben, Material nach dem Zwischenstopp). Frage " + w("mich", "sie") +
      ", ob du es in diese Stunde einbauen sollst oder ob " + w("wir darauf verzichten", "darauf verzichtet wird") + ". Warte auf " + w("meine", "ihre") + " Antwort" +
      (save ? " und halte sie mit `update_lesson` fest (`zwischenstopp`: \"uebernehmen\" oder \"verzichten\")." : "."));
  if (want("uebernehmen")) out.push(unitId ? "Übernehmen: Plane den offenen Teil in diese Stunde ein. Was dadurch in dieser Stunde keinen Platz mehr hat, rückt in die nächste Stunde der Einheit, deren Überhang in die übernächste usw. – " +
      "die Termine bleiben (keine Stunde einschieben, keine Sitzung verschieben). Zeige " + w("mir", "ihr") + ", welche Stunden der Einheit sich wie ändern. Am Ende der Einheit bleibt so ein Überhang: Frage " + w("mich", "sie") +
      ", ob die Einheit um eine Stunde verlängert werden kann" + (end ? " (neues Ende laut Stundenplan: " + fmtDay(end) + ")" : "") + " oder ob an einer Stelle gekürzt werden soll. Soll gekürzt werden: Mache " + w("mir", "ihr") + " genau drei Vorschläge, an welcher Stelle der Einheit gekürzt werden kann " +
      "(je mit den Folgen für die zentrale Lernaufgabe), nenne einen davon als Favoriten mit Begründung und warte auf " + w("meine", "ihre") + " Wahl. " +
      // Abschlussprüfung: schon geplante spätere Sitzungen folgen der Einheit nicht von selbst (Druckaufträge, Nr. 14, zeigen sonst das alte Material)
      (save ? "Ist eine der Stunden, in die Inhalte nachrücken, schon geplant (" + (gs ? "Verlaufsplan, PDFs – siehe `get_unit`" : "Schulportal-Eintrag, Material – siehe `get_lesson` ihrer Sitzung") +
        "), sage " + w("es mir", "es ihr") + ": Die Sitzung dieser Stunde passt sich samt Material und Druckliste nicht von selbst an – "
        : "Weise " + w("mich", "sie") + " darauf hin: Ist eine der Stunden, in die Inhalte nachrücken, schon geplant, passt sich ihre Sitzung samt Material und Druckliste nicht von selbst an – ") +
      w("ich plane", "die Lehrkraft plant") + " sie dort mit „Stunde mit Claude planen“ neu."
    : "Übernehmen: Plane den offenen Teil in diese Stunde ein (diese Sitzung gehört zu keiner Unterrichtseinheit – es rückt nichts nach).");
  if (want("uebernehmen") && unitId && !gs) out.push(stopKompetenz(lk, save));   // Umbau 3.H3 F
  // Nachtrag 45 (nur Gymnasium): ein Feibeitsblatt aus dem offenen Teil wieder brauchen – verknüpft, sehen es die Schüler:innen als „wieder gebraucht“
  // (Nachtrag 59: mit zwei Wegen – mit Zwischenstand-PDF weiterarbeiten oder ohne Zwischenstand mit dem Code öffnen)
  if (want("uebernehmen") && !gs) out.push(save
    ? "Feibeitsblatt im offenen Teil: Arbeiten die Schüler:innen dabei mit einem Feibeitsblatt der vorigen Stunde weiter, verknüpfe es mit `link_feibeitsblatt` mit dieser Sitzung " +
      "(den Code nennt `get_lesson` unter „Feibeitsblätter früherer Sitzungen dieses Kurses“) – die Schüler:innen sehen es dann unter „Material“ als „wieder gebraucht“ und arbeiten mit ihrer Zwischenstand-PDF weiter; " +
      "wer noch keinen Zwischenstand hat (z. B. gefehlt hat), öffnet es dort mit dem Code."
    : "Feibeitsblatt im offenen Teil: Arbeiten die Schüler:innen dabei mit einem Feibeitsblatt der vorigen Stunde weiter, weise " + w("mich", "die Lehrkraft") + " darauf hin, es in dieser Sitzung unter " +
      "„Vorhandenes Feibeitsblatt verknüpfen“ zu verknüpfen – die Schüler:innen sehen es dann unter „Material“ als „wieder gebraucht“ und arbeiten mit ihrer Zwischenstand-PDF weiter; " +
      "wer noch keinen Zwischenstand hat (z. B. gefehlt hat), öffnet es dort mit dem Code.");
  if (want("verzichten")) out.push("Verzichten: Plane die Stunde ohne den offenen Teil.");
  const adj = [];
  if (want("uebernehmen") && unitId) adj.push(!save
    ? "Übernehmen → die geänderten Stunden der Einheit" + (sameRow ? " (auch die Zeile der vorigen Stunde: was tatsächlich behandelt wurde)" : "") + "."
    : "Übernehmen → bei einer Verlängerung zuerst `extend_unit` (Einheit " + unitId + ", `base_version` aus `get_unit`, mit der zusätzlichen Stunde samt Stundenfrage und Ablauf), dann `update_unit_row` mit `unit_id` " + unitId +
      ", `base_version` (aus `get_unit` bzw. der Antwort von `extend_unit`) und `stunden` – in einer Speicherung " + (sameRow ? "die Zeile der vorigen Stunde (Ablauf = was tatsächlich behandelt wurde), " : "") +
      "diese Stunde und jede weitere geänderte Stunde, auch die gewählte Kürzung; je Stunde " + (gs ? "ihre `uid`" : "ihre Nummer `nr`") + " aus `get_unit`." +
      (r && !sameRow ? " Die Zeile der vorigen Stunde (andere Einheit) passt du mit `update_unit_row` und `lesson_id` " + ps.id + " an: Ablauf = was tatsächlich behandelt wurde." : ""));
  else if (want("uebernehmen") && r) adj.push((save ? "Übernehmen → `update_unit_row` mit `lesson_id` " + ps.id + " (Zeile der vorigen Stunde)" : "Übernehmen → die Zeile der vorigen Stunde") +
    ": Ablauf = was tatsächlich behandelt wurde (der offene Teil steht dann in dieser Sitzung).");
  if (want("verzichten") && r) adj.push((save ? "Verzichten → `update_unit_row` mit `lesson_id` " + ps.id + " (Zeile der vorigen Stunde)" : "Verzichten → die Zeile der vorigen Stunde") +
    ": Ablauf = was tatsächlich behandelt wurde, dazu ein Stichpunkt „Verzichtet: …“; die folgenden Stunden bleiben unverändert.");
  if (adj.length) out.push(!save
    ? "Du kannst in der Plattform nichts speichern: Nenne " + w("mir", "der Lehrkraft") + " am Ende, was " + w("ich", "sie") + " in der Einheit ändern muss, als Tabelle zum Übertragen (Stunde, Stundenfrage, grober Ablauf): " + adj.join(" ") +
      (want("uebernehmen") && unitId ? " Bei einer Verlängerung nenne " + w("mir", "ihr") + " auch das neue Ende für die Rahmendaten" + (end ? " (laut Stundenplan der nächste Termin nach dem bisherigen Ende: " + fmtDay(end) + ")" : "") + "." : "")
    : "Erst wenn " + w("ich die Planung dieser Stunde bestätigt habe", "die Lehrkraft die Planung dieser Stunde bestätigt hat") + " und du sie gespeichert hast, passt du die Einheit an: " + adj.join(" ") +
      " Sage " + w("mir", "ihr") + " danach, was sich in der Einheit geändert hat.");
  return out;
}
// Abschnitt des Prompts „Stunde mit Claude planen“ (Gymnasium: Schulportal-Eintrag; Grundschule: Verlaufsplan)
export const stopCarrySection = (ps, opt = {}) => "\n## Vorige Stunde nicht vollständig beendet\n" + stopFacts(ps, opt).join("\n");
// Schritt im Vorgehen (direkt nach dem Lesen mit get_lesson, vor der Frage nach Dauer und Wünschen)
export const stopCarryStep = (ps, n, opt = {}) => n + ". Zur vorigen Stunde (Zwischenstopp, siehe oben) – bevor du nach Dauer und Wünschen fragst:\n" + stopRules(ps, opt).map((x) => "   - " + x).join("\n");
// Satz für den Rückfall ohne Connector (andere KI): Änderungen der Einheit als Tabelle zum Übertragen, bei einer Verlängerung das neue Ende
export function stopFallbackText(ps, opt = {}) {
  const d = stopDecisionOf(ps), want = (c) => !d || d.choice === c, ext = want("uebernehmen") && !!opt.unitId;
  const spalte = ext && !opt.gs ? STOP_KOMPETENZ_SPALTE : "";   // Umbau 3.H3 F
  if (!ext && !ps.row) return "";   // sonst ändert sich die Zeile der vorigen Stunde (verzichten bzw. übernehmen ohne Einheit dieser Sitzung)
  const end = ext ? nextEndOf(opt) : null;
  return " Ändert sich wegen des offenen Teils der vorigen Stunde die Einheit, gib mir die geänderten Zeilen als Tabelle (Stunde, Stundenfrage, grober Ablauf" + spalte + ") zum Übertragen aus" +
    (ext ? " und sage mir bei einer Verlängerung, welches neue Ende ich in den Rahmendaten eintrage" + (end ? " (laut Stundenplan der nächste Termin nach dem bisherigen Ende: " + fmtDay(end) + ")" : "") : "") + ".";
}
/* Abschnitt von get_lesson (Connector, beide Schulformen): die Fakten im Wortlaut und kurz die Regeln – auch für einen Prompt, der kopiert
   wurde, bevor die Lehrkraft den Zwischenstopp gesetzt hat. → Zeilen */
export const stopLessonLines = (ps, opt = {}) => ["", "## Vorige Stunde nicht vollständig beendet", ...stopFactLines(ps, opt),
  "So gehst du vor (auch wenn dein Prompt diesen Abschnitt nicht enthält):", ...stopRules(ps, { ...opt, who: "lk", save: true }).map((x) => "- " + x)];
/* Backup-Chat (kostenlose KI, kann nichts speichern): Abschnitt für den System-Prompt */
export const stopChatSection = (ps, opt = {}) => "\n\nVorige Stunde nicht vollständig beendet (automatisch übermittelt):\n" + stopFactLines(ps, opt).join("\n") +
  "\nSo gehst du damit um, sobald die Lehrkraft diese Stunde plant:\n" + stopRules(ps, { ...opt, who: "lk", save: false }).map((x) => "- " + x).join("\n");

/* ---------- Prompt für Claude: Unterrichtseinheit planen (claude.ai + Connector) ---------- */
export function claudeUnitPrompt(ctx) {
  const g = gradeInfo(ctx.klass), slots = lessonSlots(ctx.slots || []), powi = ctx.subject === "powi";
  const list = slots.map((s, i) => (i + 1) + ". " + fmtDay(s.date) + " (" + s.minutes + " min)").join("\n");
  const exams = (ctx.slots || []).filter((s) => s.kind === "klausur").map((s) => fmtDay(s.date)).join(", ");
  const steps = [];
  let n = 1;
  steps.push(n++ + ". Rufe zuerst mit dem Connector „Unterricks“ `get_planning_basis` für die Einheit " + ctx.unitId + " auf und lies die Planungsgrundlagen gründlich. Beziehe dich bei allen Vorschlägen auf die fachdidaktischen Prinzipien und didaktischen Vorgaben dieses Schuljahres und vor allem auf die Vorgaben zu den Unterrichtsinhalten.");
  if (powi) steps.push(n++ + ". Frage mich, mit welcher Planungsgrundlage ich an die Einheit herangehen möchte (z. B. Konfliktanalyse, Problemstudie, Fallanalyse/Fallbeispiel, Systemanalyse, Zukunftswerkstatt, Planspiel). Mache unter Berücksichtigung des Alters der Schüler:innen und des Themas einen **priorisierten** und einen **sekundären** Vorschlag und begründe zu jedem kurz, wie man sich die Einheit damit vorstellen kann. Warte auf meine Entscheidung.");
  else steps.push(n++ + ". Kläre mit mir kurz Thema und Schwerpunkt der Einheit im Rahmen der Vorgaben und warte auf meine Entscheidung.");
  steps.push(n++ + ". Schlage mir **drei** zentrale Lernaufgaben vor (kompetenzorientiert, mit Lernprodukt, passend zur Jahrgangsstufe). Die zentrale Lernaufgabe ist das Ziel der Unterrichtseinheit. Warte, bis ich eine festlege – ohne festgelegte Lernaufgabe entwickelst du noch keinen Ablauf.");
  steps.push(n++ + ". Entwickle dann das **Leupold-Schema**: links die Ausgangslage der Lerngruppe (Lernvoraussetzungen und angestrebter Kompetenzschwerpunkt), in der Mitte die Lernschritte der Einheit als Abfolge von Paaren aus Tätigkeitsbeschreibung mit Operatoren (z. B. „Sachtext auswerten, Kategorien strukturieren und im Austausch erweitern“) und knappem Schritt-Titel (z. B. „Problemstudie: Akteure und Interessen“), rechts die festgelegte Lernaufgabe. Die Lernschritte führen folgerichtig von der Ausgangslage zur Lernaufgabe.");
  steps.push(kompetenzUnitStep(n++, powi));   // Umbau 3.H3 F
  steps.push(n++ + ". Stelle darauf aufbauend den Ablauf der Unterrichtseinheit **tabellarisch** dar: genau " + slots.length + " Zeilen, eine je verfügbarer Sitzung in zeitlicher Reihenfolge. Spalte 1: Stundenfrage, Spalte 2: grober Stundenablauf in Stichpunkten." + KOMPETENZ_SPALTE + " Ordne jede Stunde einem Lernschritt zu; die letzten Stunden münden in die zentrale Lernaufgabe." + (exams ? " Berücksichtige die Klausur am " + exams + "." : ""));
  steps.push(n++ + ". Wenn ich zufrieden bin, speichere das Ergebnis mit `save_unit_plan` in der Einheit " + ctx.unitId + " (Planungsgrundlage, Lernaufgabe, Ausgangslage, Lernschritte und die Stunden mit Stundenfrage, Ablauf und Nummer des Lernschritts)." + KOMPETENZ_SPEICHERN + " Ich prüfe und bearbeite den Plan danach in der Plattform; die Sitzungen legt die Plattform mit den Terminen an.");
  return [
    "Du bist eine erfahrene Fachdidaktikerin bzw. ein erfahrener Fachdidaktiker für " + subjectName(ctx.subject) + " an einem Gymnasium in Hessen und planst mit mir eine Unterrichtseinheit. Arbeite gründlich, fachlich korrekt und dialogisch: Gehe Schritt für Schritt vor und warte an den markierten Stellen auf meine Entscheidung.",
    "",
    "## Rahmendaten (von der Plattform erfasst)",
    "- Fach: " + subjectName(ctx.subject),
    "- Klasse/Kurs: " + classShort(ctx.klass) + " – " + g.text,
    Number.isInteger(ctx.classSize) ? "- Schülerzahl: " + ctx.classSize + " (laut Kurseinstellungen)" : "",
    ctx.title ? "- Thema/Arbeitstitel der Einheit: " + ctx.title : "- Thema: noch offen (aus den Vorgaben ableiten und mit mir abstimmen)",
    paramsText(ctx.params).split("\n").map((l) => "- " + l).join("\n"),
    "- Verfügbare Sitzungen bis zum Ende der Einheit: " + slots.length + (slots.length ? "\n" + list : ""),
    "",
    "## Vorgaben",
    ctx.rules ? ctx.rules.split("\n").map((l) => "- " + l).join("\n") : "- (keine fachspezifischen Hinweise hinterlegt)",
    ctx.gradeNote ? "- " + ctx.gradeNote : "",
    isAnalogClass(ctx.klass) ? "- " + ANALOG_RULE : "",
    ctx.bases && ctx.bases.length ? "- Hinterlegte Planungsgrundlagen: " + ctx.bases.join("; ") : "- Es sind noch keine Planungsgrundlagen hinterlegt – sage mir, welche Dateien fehlen, und plane bis dahin nur mit ausdrücklich gekennzeichneten Annahmen.",
    ctx.missing && ctx.missing.length ? "- Es fehlen noch: " + ctx.missing.join("; ") + " – kennzeichne, wo du deshalb ohne Vorgabe planst." : "",
    "",
    "## Vorgehen",
    ...steps,
    "",
    "Falls der Connector „Unterricks“ in diesem Chat nicht verfügbar ist, sage es mir sofort (er muss in claude.ai unter „Connectors“ eingerichtet und im Chat aktiviert sein).",
  ].filter((l) => l !== "").join("\n").replace(/\n{3,}/g, "\n\n");
}

/* ---------- Prompt für Claude: eine Stunde planen (Hauptweg der Lehrkraft; claude.ai + Connector) ----------
 * ctx wie in der Sitzungsansicht (lessonId, subject, klass, lesson, materials, sheets, portal, unit, row, unitText, gradeNote)
 * + messages (Planungsverlauf der Plattform) + previousStop ({title, date, portal} der vorigen Stunde mit Zwischenstopp) */
/* Name des Chats in claude.ai, z. B. „Jg. 8 - PoWi - Sitzung 1 - Das Bundesverfassungsgericht“: Lerngruppe, Fach, Stunde in der
 * Unterrichtseinheit (ohne Einheit entfällt sie), Titel der Sitzung */
export function lessonChatName(ctx) {
  const L = (ctx && ctx.lesson) || {}, rows = (ctx && ctx.unit && ctx.unit.rows) || [];
  const n = rowNumber(rows, ctx && ctx.row ? ctx.row.uid : null);
  const title = str(L.title).replace(/\s+/g, " ").trim().slice(0, 90);
  return [groupShort(ctx && ctx.klass), subjectShort(ctx && ctx.subject), n ? "Sitzung " + n : null, title || null].filter(Boolean).join(" - ");
}

/* Planungsgrundlagen, die der Prompt einer Stunde nennt (Nachtrag 56): in den Jahrgängen 5–10 Schulcurriculum und Kerncurriculum Sekundarstufe I,
 * sonst wie bisher */
export const basisKindsText = (klass) => (isSek1Class(klass) ? "Schulcurriculum und Kerncurriculum Sekundarstufe I" : "Schulcurriculum, KCGO, Abiturerlass");
export function claudeLessonPrompt(ctx) {
  const L = ctx.lesson || {}, analog = isAnalogClass(ctx.klass), unit = !!ctx.unitText, id = ctx.lessonId, chatName = lessonChatName(ctx);
  const minutes = L.durationMin || (ctx.row && ctx.row.minutes) || null;
  const chat = (ctx.messages || []).filter((m) => (m.role === "user" || m.role === "assistant") && m.model !== "begruessung");
  const lastAnswers = chat.filter((m) => m.role === "assistant").slice(-2).map((m) => str(m.content).trim()).join("\n\n---\n\n");
  const ps = ctx.previousStop, stopOpt = { gs: false, unitId: ctx.unit && ctx.unit.id ? ctx.unit.id : null, unit: ctx.unit, now: ctx.now };
  const replan = ctx.replan === true && str(ctx.portal).trim() !== "";
  // mit Zwischenstopp der vorigen Stunde: ein eigener Schritt direkt nach get_lesson – die folgenden rücken eine Nummer weiter (ohne bleibt alles gleich)
  const k = (n) => (ps && n >= 2 ? n + 1 : n) + ". ";
  const saves = [
    "   - Stundenverlauf → `save_schulportal_entry` (Schulportal-Zeichen: " + PORTAL_RULES.join("; ") + "; Aufbau genau wie in der Vorlage unten; " + PORTAL_TEACHER_RULE + " übergib `base_version` aus `get_lesson` – meldet die Plattform eine neuere Fassung, rufe `get_lesson` erneut auf und berücksichtige meine Änderungen).",
    "   - Ausgearbeiteter Stundenentwurf (Verlauf mit Minuten, Begründung, Erwartungen) → `save_planning_result` (erscheint im Planungsverlauf der Sitzung; darauf bauen der Präsentations-Prompt und spätere Planungen auf).",
    "   - Arbeitsblätter und alle anderen Materialien als Datei gestaltest du selbst als HTML-Seite (Gestaltungsregeln unten) und legst sie mit `add_material_pdf` ab – Unterricks druckt sie unverändert als A4-PDF und meldet dir die Seitenzahl. `bereich` \"schueler\": für die Schüler:innen" + (analog ? " (in dieser Jahrgangsstufe nur, wenn ich es ausdrücklich möchte – sonst \"druck\")" : ", z. B. für GoodNotes") + "; \"lehrkraft\": nur für mich, z. B. Erwartungshorizont, Lösungen oder Tafelbild.",
    "   - Alles, was ich vor der Stunde ausdrucken muss (z. B. Arbeitsblätter" + (analog ? " – in dieser Jahrgangsstufe alles Material für die Schüler:innen" : "") + ", Karten, Schaubilder oder Kärtchen für die Tafel) → `add_material_pdf` mit `bereich` \"druck\", " + (Number.isInteger(ctx.classSize) ? "`anzahl` (laut Kurseinstellungen " + ctx.classSize + " Schüler:innen)" : "`anzahl` (frag mich nach der Klassengröße, wenn du sie nicht kennst)") + ", `beidseitig` (false, wenn geschnitten wird) und `farbe` (nur, wenn Farbe unbedingt nötig ist – an der Schule wird fast immer schwarz-weiß gedruckt). Gedruckt wird nur A4.",
    "   - Meldet `add_material_pdf` einen Druckfehler, korrigiere die Gestaltung und sende sie mit `file_id` erneut. Nur wenn der PDF-Druck gar nicht funktioniert, nimm als Rückfall `add_text_material` bzw. `add_print_material` (Markdown, ohne eigene Gestaltung).",
    analog ? null : "   - Feibeitsblatt → `propose_feibeitsblatt` (nur ein Entwurf: Ich prüfe ihn in der Plattform und lege das Blatt dort an).",
    "   - Hausaufgabe bis zur nächsten Sitzung → `update_lesson` mit `hausaufgabe` (für die Schüler:innen sichtbar; Schulportal-Zeichen erlaubt). Geänderte Sitzungsdaten (Titel, Thema, Dauer) ebenfalls mit `update_lesson`.",
    hasTermCards(ctx.klass) ? termsSaveStep(ctx.klass) : null,   // Nachtrag 44/47: Fachbegriffe als Karteikarten (Gymnasium ab Jg. 5, Sprache nach Jahrgang)
    hasTermCards(ctx.klass) ? phaseTextsSaveStep(ctx.klass) : null,   // Nachtrag 65: Phasentexte → PDF „Inhalte dieser Sitzung“ (direkt nach den Fachbegriffen)
    hasKnowledge(ctx.klass) ? knowledgeSaveStep() : null,   // Nachtrag 68, Änderung 3: Fachwissen für die Lehrkraft (Gymnasium Jg. 5 bis Q4; direkt nach den Phasentexten)
    bringSaveStep(false),   // Nachtrag 28: Gegenstände, die ich mitbringen muss
    unit ? "   - Abgestimmte Abweichung von der Einheit (Stundenfrage, grober Ablauf) → `update_unit_row`." : null,
    summarySaveStep(false, analog),
    shareSaveStep(ctx.subject, ctx.klass),   // Nachtrag 39: Absatz für die Weitergabe an Kolleg:innen
    teacherPlanSaveStep(false),   // Nachtrag 42: Kurzplan für die Lehrkraft („Ich bin jetzt im Unterricht“)
  ];
  return [
    "Chat-Name: " + chatName,
    "",
    SYSTEM_PROMPT_ROLE,
    "",
    "Die Lehrkraft bin ich. Wir planen zusammen die folgende Unterrichtssitzung meiner Unterrichtsplattform „Unterricks“. Über den Connector „Unterricks“ liest du sie und speicherst Ergebnisse auf meinen Wunsch direkt dort. Arbeite gründlich und fachlich korrekt.",
    "",
    "## Die Sitzung (von der Plattform übermittelt)",
    "Sitzungs-ID: " + id,
    lessonContext(ctx, { materialText: false }),
    ps ? stopCarrySection(ps, stopOpt) : null,
    // Nachtrag 53: „Stunde mit Claude ändern“ (die Sitzung ist schon geplant) – die bisherige Planung steht im Prompt, Claude fragt zuerst, was sich ändern soll
    replan ? "\n## Bisherige Planung dieser Sitzung (Schulportal-Eintrag)\nDiese Sitzung ist schon geplant. So sieht ihr Schulportal-Eintrag gerade aus:\n<<<\n" + clip(str(ctx.portal).trim(), 12000) + "\n>>>" +
      (str(ctx.teacherSummary).trim() ? "\nZusammenfassung der Sitzung für die Lehrkraft:\n<<<\n" + clip(str(ctx.teacherSummary).trim(), 4000) + "\n>>>" : "") : null,
    chat.length ? "\n## Bisheriger Planungsverlauf in der Plattform (Auszug; vollständig über `get_lesson`)" +
      (chat.some((m) => m.role === "user") ? "\nWünsche, die ich dort geäußert habe:\n" + teacherWishes(chat, 4000) : "") +
      (lastAnswers ? "\nLetzter Stand:\n<<<\n" + clip(lastAnswers, 12000) + "\n>>>" : "") : null,
    "",
    "## Feste Vorgaben",
    "- Plane mit Minutenangaben je Phase, die zusammen die Dauer der Sitzung ergeben, und nenne Methode und Sozialform.",
    "- Formuliere Materialien (Arbeitsaufträge mit Operatoren, Texte, Tafelbild bzw. Ergebnissicherung, Erwartungshorizont) vollständig aus, wenn ich das möchte, damit ich sie direkt übernehmen kann.",
    "- " + plenumRule(analog),   // Nachtrag 63: Besprechung im Plenum nach jeder Arbeitsphase (Gymnasium, Jahrgänge 5–13; Jg. 5/6 ohne den Satz zum Feibeitsblatt)
    unit ? "- " + UNIT_RULE_BASE + " Stimme ich einer geänderten Stundenfrage oder einem geänderten groben Ablauf zu, halte das mit `update_unit_row` in der Einheit fest." : null,
    unit && ctx.row ? kompetenzVorgabe(ctx.row.kompetenz) : null,   // Umbau 3.H3 F
    analog ? "- " + ANALOG_RULE
      : "- Schlage bewusst auch vor, statt eines klassischen Arbeitsblatts ein Feibeitsblatt zu erstellen, wenn es didaktisch passt. " + FEIBEITSBLATT_INFO +
        " " + FB_IMAGE_PLAN + " " + FB_BOX_PLAN +   // Infokästen (Nachtrag 62): Claude setzt sie von sich aus ein, wo sie helfen
        " " + fbCheckPlan(true),   // Nachtrag 66: Checkliste (Grundlage des KI-Feedbacks) und Lösungsteil gleich mit dem Entwurf
    // Nachtrag 54: Wortwolke bzw. Textbündel in der Live-Präsentation – Claude fragt beim Planen, wie viele Begriffe bzw. Texte jede:r Schüler:in höchstens
    // abschicken darf (Wunsch der Lehrkraft); nicht in Jg. 5/6 (ohne iPads; collectPlanningRule liefert dann null)
    collectPlanningRule({ analog }),
    // Nachtrag 70: Argumente zu einer Beurteilungsfrage abwägen → Argumentationswippe in der Live-Präsentation (statt einer externen Seite); nicht in Jg. 5/6
    wippePlanningRule({ analog }),
    "- Erfinde keine Quellen, Links oder Videos; kennzeichne Vorschläge, die ich prüfen sollte.",
    "",
    "## Gestaltungsregeln für Materialien (add_material_pdf)",
    materialDesignText(),
    analog ? "- Diese Lerngruppe ist " + gradeInfo(ctx.klass).text + ": Grundschrift mindestens 13 pt, große Schreiblinien (10–11 mm), viel Weißraum, kurze Sätze." : null,
    "",
    "## Vorgehen",
    "0. Dieser Chat soll „" + chatName + "“ heißen. Beginne deine erste Antwort mit der Zeile „Chat-Name: " + chatName + "“ (umbenennen kann ich den Chat in claude.ai nur selbst).",
    "1. Rufe zuerst mit dem Connector „Unterricks“ `get_lesson` mit der Sitzungs-ID " + id + " auf: Dort stehen die aktuellen Daten, alle Materialien im Wortlaut, der bisherige Planungsverlauf und der Schulportal-Eintrag mit seiner Version." +
      (ctx.unit && ctx.unit.id ? " Die ganze Unterrichtseinheit (Leupold-Schema, alle Stunden) liefert `get_unit` mit der ID " + ctx.unit.id + "." : "") +
      " Brauchst du die Vorgaben im Wortlaut (" + basisKindsText(ctx.klass) + "), liefert sie `get_planning_basis` mit der Sitzungs-ID.",
    ps ? stopCarryStep(ps, 2, stopOpt) : null,
    replan ? k(2) + "Frage mich dann zuerst, was genau an dieser Planung umgeplant werden soll (was bleibt, was sich ändert und warum), und warte auf meine Antwort. Ändere nichts, was ich nicht nenne." :
    k(2) + "Frage mich dann nach der Dauer (" + (minutes ? "laut Plattform " + minutes + " Minuten – stimmt das?" : "in der Plattform noch nicht eingetragen") + ") und nach Ideen, Themen, Materialien oder didaktischen Wünschen. Warte auf meine Antwort.",
    k(3) + "Plane mit mir dialogisch, bis ich zufrieden bin.",
    k(4) + "Speichere nur, was ich freigebe, direkt in der Plattform:",
    ...saves,
    k(5) + "Sage mir zum Schluss kurz, was du gespeichert hast. Die Präsentation erstelle ich danach in der Plattform mit „Präsentation mit Claude erstellen“ – deren Prompt baut auf dem gespeicherten Schulportal-Eintrag auf.",
    "",
    "Vorlage für den Schulportal-Eintrag (so sieht der fertige Eintrag aus):",
    PORTAL_EXAMPLE,
    "",
    "Falls der Connector „Unterricks“ in diesem Chat nicht verfügbar ist, sage es mir sofort (beim ersten Mal muss er im Chat verbunden und sein Zugriff erlaubt werden). Plane dann mit den Angaben oben und gib mir den Schulportal-Eintrag am Ende zum Kopieren aus" + SUMMARY_FALLBACK + "." +
      (hasKnowledge(ctx.klass) ? KNOWLEDGE_FALLBACK : "") + (ps ? stopFallbackText(ps, stopOpt) : ""),   // Nachtrag 68: das Fachwissen zum Kopieren (vor dem Satz zur Einheit)
  ].filter((l) => l !== null).join("\n").replace(/\n{3,}/g, "\n\n");
}

/* ---------- Hinweis „Einheit überarbeiten“ (Umbau 3.H4, docs/umbau/DATENMODELL.md 9) ----------
 * Eine Stelle sagt, was mit einer Einheit geschehen ist: für den Kasten in der Einheit, die Liste unter dem Kalender und in den Einstellungen, die Prompts und get_unit. Einträge aus
 * units.revise: kind "plan" = neuer Stundenplan, "free" = unterrichtsfreie Tage, sonst ein Ausfall. Erledigte (done) zählen nirgends mehr mit; gelesen werden sie nur noch vom Ausfall-Eintrag */
export const reviseKind = (x) => (x && (x.kind === "plan" || x.kind === "free") ? x.kind : "ausfall");
export const reviseItems = (rv, kind = null) => (rv && Array.isArray(rv.items) ? rv.items : []).filter((x) => x && !x.done && (!kind || reviseKind(x) === kind));
/* ---------- Ausfall (DATENMODELL 7): Was mit der Stunde geschehen ist, sagt überall diese Stelle ----------
 * how = Antwort der Lehrkraft; ältere Einträge ohne how gelten als „verschoben“. „lost“: verschieben gewählt, aber für die ausgefallene Stunde war kein Termin mehr frei – dann behauptet kein
 * Text, sie sei verschoben. hint = Kasten der Einheit und Listen, unit = get_unit, lesson = get_lesson, done = Meldung nach dem Speichern, ask = Prompts (n Stunden, of = „der Einheit …“) */
export const CANCEL_HOW = ["shift", "undated", "trash"];
export const cancelHow = (x) => { const how = x && CANCEL_HOW.includes(x.how) ? x.how : "shift"; return how === "shift" && x && x.lost ? "lost" : how; };
const CANCEL_SAID = {
  shift: { hint: ["Unterricks hat diese und alle folgenden Stunden um je einen Termin verschoben.", "Unterricks hat jeweils die ausgefallene und alle folgenden Stunden um je einen Termin verschoben."],
    unit: (t) => t + " und alle folgenden Stunden sind um einen Termin nach hinten gerückt", lesson: ["die Stunden sind um je einen Termin nach hinten gerückt", "die Stunden sind um je einen Termin nach hinten gerückt"],
    done: ["Die Stunden sind verschoben.", "Die Stunden sind verschoben."], ask: (n, of) => "hat Unterricks die ausgefallene und alle folgenden Stunden" + of + " um je einen Termin verschoben" },
  lost: { hint: ["Für diese Stunde war kein Termin mehr frei; sie ist ohne Termin in der Einheit geblieben.", "Für diese Stunden war kein Termin mehr frei; sie sind ohne Termin in der Einheit geblieben."],
    unit: (t) => "für " + t + " war bis zum Ende der Einheit kein Termin mehr frei; die Stunde blieb ohne Termin in der Einheit", lesson: ["für diese Stunde war kein Termin mehr frei", "für diese Stunden war kein Termin mehr frei"],
    done: ["Kein Termin war mehr frei: Die Stunde bleibt ohne Termin in der Einheit.", "Kein Termin war mehr frei: Die Stunden bleiben ohne Termin in der Einheit."],
    ask: (n, of) => "ist die ausgefallene Stunde" + of + " ohne Termin geblieben, weil bis zum Ende der Einheit keiner mehr frei war" },
  undated: { hint: ["Unterricks hat diese Stunde ohne Termin in der Einheit behalten.", "Unterricks hat diese Stunden ohne Termin in der Einheit behalten."],
    unit: (t) => t + " blieb ohne Termin in der Einheit (so hat es die Lehrkraft gewählt); alle anderen Stunden behielten ihre Termine", lesson: ["diese Stunde blieb ohne Termin in der Einheit", "diese Stunden blieben ohne Termin in der Einheit"],
    done: ["Die Stunde bleibt ohne Termin in der Einheit.", "Die Stunden bleiben ohne Termin in der Einheit."],
    ask: (n, of) => (n === 1 ? "bleibt die ausgefallene Stunde" : "bleiben die ausgefallenen Stunden") + of + " ohne Termin; die anderen haben ihre Termine behalten" },
  trash: { hint: ["Diese Stunde kam mit ihrem Material in den Papierkorb; die folgenden haben ihre Termine behalten.", "Diese Stunden kamen mit ihrem Material in den Papierkorb; die folgenden haben ihre Termine behalten."],
    unit: (t) => t + " kam mit dem Material in den Papierkorb (so hat es die Lehrkraft gewählt); die folgenden Stunden rückten eine Nummer auf und behielten ihre Termine", lesson: ["diese Stunde kam in den Papierkorb", "diese Stunden kamen in den Papierkorb"],
    done: ["Die Stunde liegt mit ihrem Material im Papierkorb.", "Die Stunden liegen mit ihrem Material im Papierkorb."],
    ask: (n, of) => (n === 1 ? "liegt die ausgefallene Stunde" : "liegen die ausgefallenen Stunden") + of + " mit dem Material im Papierkorb; die folgenden Stunden sind eine Nummer aufgerückt und haben ihre Termine behalten" },
};
const cancelSaid = (how, key, n = 1) => CANCEL_SAID[how][key][n === 1 ? 0 : 1];
export const cancelDone = (x, n = 1) => cancelSaid(cancelHow(x), "done", n);
/* … nach einem Ausfall, der mehrere Stunden traf (Rahmendaten): was mit ihnen wirklich geschah, je Antwort ein Satz. items = die neuen Einträge des Hinweises */
export const cancelDoneAll = (items) => cancelGroups(items).map((g) => cancelSaid(g.how, "done", g.items.length)).join(" ");
/* Ausfälle nach dem, was mit ihnen geschah → [{how, items}] in der Reihenfolge von CANCEL_SAID */
const cancelGroups = (items) => Object.keys(CANCEL_SAID).map((how) => ({ how, items: items.filter((x) => cancelHow(x) === how) })).filter((g) => g.items.length);
/* get_unit: eine Zeile je Ausfall; get_lesson: ein Satz je Antwort (ohne Punkt) */
export const cancelUnitText = (x) => "Unterricht ausgefallen – " + CANCEL_SAID[cancelHow(x)].unit("„" + (x.title || "Stunde ohne Titel") + "“");
export const cancelLessonTexts = (items) => cancelGroups(items).map((g) => "Ausgefallen: " + g.items.map((x) => fmtDay(x.date) + (x.time ? " " + x.time : "")).join("; ") + " – " + cancelSaid(g.how, "lesson", g.items.length));
/* Stunden, die nach einem Ausfall ohne Termin bleiben sollen (keep) → [{n, title}] und der Satz dazu für Prompts (lk false) und get_unit (lk true) */
export const keptOf = (rows, rv) => { const keep = new Set(keptUids(rv)); return (rows || []).map((r, i) => ({ uid: r.uid, n: i + 1, title: r.stundenfrage || "", date: r.date })).filter((r) => !r.date && keep.has(r.uid)).map(({ n, title }) => ({ n, title })); };
export const keptAsk = (list, lk) => "Nach einem Ausfall bewusst ohne Termin: " + list.map((r) => "Stunde " + r.n + " „" + r.title + "“").join(", ") + ". Das " + (lk ? "hat die Lehrkraft" : "habe ich") + " so gewählt. " +
  "`save_unit_plan` lässt " + (list.length === 1 ? "sie" : "diese Stunden") + " ohne Termin; einen bekommt " + (list.length === 1 ? "sie" : "eine davon") + " nur mit `extend_unit` oder von " + (lk ? "der Lehrkraft" : "mir") + " in Unterricks.";
/* „Nur speichern“: Der neue Stundenplan gilt, die Sitzungen liegen aber noch auf den alten Terminen */
export const revisePending = (rv) => reviseItems(rv, "plan").some((x) => x.pending);
export const listAnd = (xs) => (xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + " und " + xs[xs.length - 1]);
export const planItemText = (x) => "Neuer Stundenplan ab " + fmtDay(x.date) + (x.pending ? ": Die Sitzungen sind noch nicht auf die neuen Termine verteilt." :
  x.moved > 0 ? ": " + (x.moved === 1 ? "1 Stunde hat" : x.moved + " Stunden haben") + " einen neuen Termin." : ".") +
  (x.trashed > 0 ? " " + (x.trashed === 1 ? "1 Stunde kam" : x.trashed + " Stunden kamen") + " in den Papierkorb." : "");   // Klasse herausgenommen, Antwort „In den Papierkorb“
export const undatedText = (list) => (list.length === 1 ? "1 Stunde ist" : list.length + " Stunden sind") + " ohne Termin: " + list.map((r) => "Stunde " + r.n + " „" + (r.title || "Stunde ohne Titel") + "“").join(", ") + ".";
export const undatedOf = (rows) => (rows || []).map((r, i) => ({ n: i + 1, title: r.stundenfrage || "", date: r.date })).filter((r) => !r.date).map(({ n, title }) => ({ n, title }));
/* Weshalb überarbeitet werden muss: „der Ausfälle“, „unterrichtsfreier Tage“, „des neuen Stundenplans“ */
export const reviseCause = (items) => listAnd([["ausfall", "der Ausfälle"], ["free", "unterrichtsfreier Tage"], ["plan", "des neuen Stundenplans"]].filter(([k]) => items.some((x) => reviseKind(x) === k)).map(([, t]) => t)) || "der Ausfälle";
/* Die Sätze des Hinweises, überall dieselben: items = offene Einträge (reviseItems), undated = [{n, title}] (undatedOf), end = Ende der Einheit → [Satz] */
export function reviseTexts({ items, undated = [], end = null }) {
  const of = (k) => items.filter((x) => reviseKind(x) === k), sick = of("ausfall"), free = of("free"), plan = of("plan"), day = (x) => fmtDay(x.date);
  const range = (x) => fmtDay(x.from || x.date) + ((x.to || x.date) !== (x.from || x.date) ? " – " + fmtDay(x.to || x.date) : "");
  return [
    ...cancelGroups(sick).map((g) => "Ausgefallen: " + listAnd(g.items.map(day)) + ". " + cancelSaid(g.how, "hint", g.items.length)),
    items.length ? null : "Ausgefallen: –.",
    free.length ? "Unterrichtsfrei: " + listAnd(free.map((x) => x.label + " (" + range(x) + ")")) + ". Unterricks hat die betroffenen und alle folgenden Stunden auf die nächsten freien Termine verschoben." : null,
    ...plan.map(planItemText),
    !undated.length ? null : plan.length ? undatedText(undated) : "Ohne Termin: " + undated.map((r) => "„" + (r.title || "Stunde ohne Titel") + "“").join(", ") + (end && (!sick.length || free.length || sick.some((x) => ["shift", "lost"].includes(cancelHow(x)))) ? " (Ende der Einheit: " + fmtDay(end) + ")" : "") + ".",
    ...items.flatMap((x) => x.lengths || []).map((g) => "Achtung: Stunde " + g.n + " dauert am neuen Termin " + g.to + " statt " + g.from + " Minuten."),
    plan.length ? "Bitte überarbeiten Sie die Einheit." : null,
  ].filter(Boolean);
}

/* ---------- Nach dem Verschieben wegen unterrichtsfreier Tage (Nachtrag 24): Texte und Prompt fürs Gymnasium ----------
 * Einträge aus unit.revise.items mit kind "free" ({label, from, to, …}). Die Grundschule nutzt den roten Kasten und ihren Prompt (gsplanning.js). */
const freeItemText = (x) => x.label + ": " + fmtDay(x.from || x.date) + ((x.to || x.date) !== (x.from || x.date) ? "–" + fmtDay(x.to || x.date) : "");
export function freeShiftText(items, unitId, title) {
  return "Wegen unterrichtsfreier Tage (" + items.map(freeItemText).join("; ") + ") hat Unterricks die betroffenen und alle folgenden Stunden" +
    (unitId ? " der Einheit " + unitId + " („" + title + "“)" : "") + " auf die nächsten freien Termine laut Stundenplan verschoben";
}
/* Neuer Stundenplan (Umbau 3.H4, DATENMODELL 9): Unterricks hat die Stunden schon nach ihrer Nummer verteilt – oder noch nicht („Nur speichern“). Claude ändert in keinem Fall Termine */
export const planShiftText = (items, unitId, title) => items.map(planItemText).join(" ") + (items.some((x) => x.pending) ? " Die Stunden" : " Unterricks hat die Stunden") +
  (unitId ? " der Einheit " + unitId + " („" + title + "“)" : "") + (items.some((x) => x.pending) ? " liegen noch auf den alten Terminen" : " schon nach ihrer Nummer auf die neuen Termine verteilt");
export const planDueText = (lk) => "Die Sitzungen liegen noch auf den alten Terminen: Bitte " + (lk ? "die Lehrkraft" : "mich") + ", zuerst in der Einheit „Sitzungen jetzt verschieben“ zu wählen, und speichere vorher nichts.";
export const planCheckText = (lk, gs = false) => "Die Termine stehen fest: Ändere keine und plane die Einheit nicht neu. Prüfe nur, ob die Inhalte an den neuen Terminen passen (Länge der Stunde, Abstand zur vorigen und zur nächsten" + (gs ? "" : ", Klausur") + ") " +
  "und was mit Stunden ohne Termin geschehen soll (mit einer anderen zusammenlegen, kürzen oder die Einheit verlängern). " + (lk ? "Schlage der Lehrkraft nur dort etwas vor, wo etwas nicht passt." : "Sage mir kurz, was passt, und schlage nur dort etwas vor, wo etwas nicht passt.");
/* Abschnitt „Was passiert ist“ der Prompts zum Überarbeiten: Ausfälle, unterrichtsfreie Tage, neuer Stundenplan (items = reviseItems); die Einheit nennt der erste Satz */
export function revisionFacts(unit, items, gs) {
  const of = (k) => items.filter((x) => reviseKind(x) === k), sick = of("ausfall"), free = of("free"), plan = of("plan"), end = endOf(normalizeParams(unit.params)), undated = undatedOf(unit.rows), kept = keptOf(unit.rows, unit.revise), lengths = items.flatMap((x) => x.lengths || []);
  const title = unit.title || (unit.plan || {}).titel || "ohne Titel", parts = [], name = () => (parts.length ? [null, null] : [unit.id, title]);
  const which = () => { const [id, t] = name(); return id ? " der Einheit " + id + " („" + t + "“)" : ""; };
  for (const g of cancelGroups(sick)) parts.push("Wegen Ausfällen (" + g.items.map((x) => fmtDay(x.date) + (x.time ? " " + x.time : "")).join("; ") + ") " + CANCEL_SAID[g.how].ask(g.items.length, which()));
  if (gs && !items.length) parts.push("Es gab Ausfälle in der Einheit " + unit.id + " („" + title + "“)");
  if (free.length || (!gs && !items.length)) parts.push(freeShiftText(free, ...name()));
  if (plan.length) parts.push(planShiftText(plan, ...name()));
  return parts.join(". ") + (undated.length ? "; ohne Termin: " + undated.map((x) => "Stunde " + x.n + " „" + x.title + "“").join(", ") + (end ? " (Ende der Einheit am " + fmtDay(end) + ")" : "") : "") + "." +
    (lengths.length ? " Geänderte Längen: " + lengths.map((g) => "Stunde " + g.n + " (" + g.from + " → " + g.to + " Min.)").join(", ") + "." : "") + (kept.length ? " " + keptAsk(kept, false) : "");
}
/* Der Hinweis verschwindet erst mit dieser Angabe (oder mit save_unit_plan) */
export const REVISED_ASK = "Habe ich der Überarbeitung zugestimmt, setze dabei `ueberarbeitet: true` – ist keine Stunde zu ändern, ohne `stunden`, nur mit `unit_id` und `base_version`: Dann verschwindet der Hinweis in der Einheit.";
/* „Vorgehen“ der Prompts: nummeriert; steht das Verschieben noch aus, kommt es zuerst */
export const revisionSteps = (items, steps) => [...(items.some((x) => x.pending) ? [planDueText(false) + " Erst wenn ich dir sage, dass das erledigt ist, geht es weiter."] : []), ...steps].map((x, i) => (i + 1) + ". " + x);
/* unterrichtsfreie Tage der Schule im Zeitraum der Einheit (params.schoolBreaks vom Server) */
export function freeDaysInRange(params) {
  const p = normalizeParams(params), end = endOf(p);
  return p.start && end ? (p.schoolBreaks || []).filter((b) => b.to >= p.start && b.from <= end) : [];
}
/* Prompt für Claude: Einheit des Gymnasiums nach unterrichtsfreien Tagen oder einem neuen Stundenplan überarbeiten (Hinweis in der Einheit). ctx = {unit (wie GET
   /api/teacher/units/<id>: rows, plan, params, revise, lessons, course), now} */
export function claudeGymRevisionPrompt(ctx) {
  const u = ctx.unit || {}, rows = u.rows || [], plan = u.plan || {}, rv = u.revise || { items: [] }, now = ctx.now || Date.now();
  const n = u.course && Number.isInteger(u.course.classSize) ? u.course.classSize : null, p = normalizeParams(u.params);
  const items = reviseItems(rv), planNew = items.some((x) => x.kind === "plan"), free = freeSlots(u.params, rows, now), sb = freeDaysInRange(u.params);
  const byRow = new Map((u.lessons || []).filter((l) => l.row).map((l) => [l.row, l]));
  const steps = (plan.schritte || []).map((x, i) => (i + 1) + ". " + x.titel + (x.beschreibung ? " – " + x.beschreibung : ""));
  const onFree = freeBreakOf(u.params), today = berlinToday(now);   // Stunden, die trotzdem an einem unterrichtsfreien Tag liegen („Nur speichern“)
  const rowLines = rows.map((r, i) => (i + 1) + ". " + (r.date ? fmtDay(r.date) + (r.time ? " " + r.time : "") : "ohne Termin") + (r.minutes ? " (" + r.minutes + " Min.)" : "") + ": „" + r.stundenfrage + "“" +
    (r.schritt != null && (plan.schritte || [])[r.schritt] ? " [Lernschritt " + (r.schritt + 1) + "]" : "") + " – " + (byRow.get(r.uid) ? "Sitzung " + byRow.get(r.uid).id : "noch keine Sitzung") + freeRowNote(onFree, r.date, today) + kompetenzRowNote(r.kompetenz));
  return [
    "Du bist eine erfahrene Fachdidaktikerin bzw. ein erfahrener Fachdidaktiker für " + subjectName(u.subject) + " an einem Gymnasium in Hessen und überarbeitest mit mir eine Unterrichtseinheit meiner Unterrichtsplattform „Unterricks“. Arbeite gründlich, fachlich korrekt und dialogisch: Warte an den markierten Stellen auf meine Entscheidung.",
    "",
    "## Was passiert ist",
    revisionFacts(u, items, false),
    "",
    "## Die Einheit jetzt",
    "- Klasse/Kurs: " + classShort(u.klass) + " – " + gradeInfo(u.klass).text + (n ? ", " + n + " Schüler:innen (laut Kurseinstellungen)" : ""),
    plan.lernaufgabe ? "- Zentrale Lernaufgabe (Ziel der Einheit): " + plan.lernaufgabe : null,
    steps.length ? "- Lernschritte:\n" + steps.map((x) => "  " + x).join("\n") : null,
    "- Stunden:",
    ...rowLines.map((x) => "  " + x),
    "- Noch freie Termine bis zum Ende der Einheit: " + (free.length ? free.map((x) => fmtDay(x.date) + (x.time ? " " + x.time : "") + " (" + x.minutes + " Min.)").join("; ") : "keine"),
    sb.length ? "- Unterrichtsfreie Tage des Gymnasiums im Zeitraum (aus meinen Einstellungen, ohne Termine): " + sb.map((b) => b.label + " " + fmtDay(b.from) + (b.to !== b.from ? "–" + fmtDay(b.to) : "")).join("; ") : null,
    p.exam ? "- Klausurtermin: " + fmtDay(p.exam) : null,
    "",
    "## Vorgehen",
    ...revisionSteps(items, [
      "Rufe mit dem Connector „Unterricks“ `get_unit` mit der ID " + u.id + " auf (Stunden ohne Termin, freie Termine, unterrichtsfreie Tage). Für einzelne Sitzungen liefert `get_lesson` Schulportal-Eintrag und Material.",
      planNew ? planCheckText(false) : "Schlage mir zwei oder drei Möglichkeiten vor, wie die Einheit trotz der wegfallenden Termine ihre zentrale Lernaufgabe erreicht – z. B. Stunden zusammenlegen oder kürzen, eine Stunde ohne Termin mit einer anderen zusammenführen, oder die Einheit verlängern (stimme ich zu, trägst du das mit `extend_unit` ein: Die Plattform setzt das Ende auf den nächsten Termin laut Stundenplan, gibt zuerst den Stunden ohne Termin einen Termin – auch ihren Sitzungen – und legt fehlende Sitzungen an). Nenne zu jeder Möglichkeit kurz Vor- und Nachteile.",
      "Warte auf meine Entscheidung.",
      "Soll verlängert werden, rufe zuerst `extend_unit` auf (mit `base_version` aus `get_unit` und `termine` – so viele Termine, wie gebraucht werden, höchstens 3). Inhalte und Stundenfragen änderst du mit `update_unit_row` (`unit_id`, `base_version` und `stunden` mit der Nummer `nr` jeder geänderten Stunde aus `get_unit`) – in einer Speicherung. " +
        REVISED_ASK + " Willst du den ganzen Plan neu speichern (`save_unit_plan`): Am Gymnasium ordnet die Plattform die Stunden nach ihrer Position den bestehenden Sitzungen zu – behalte deshalb Anzahl und Reihenfolge der Stunden mit Sitzung bei (Inhalt und Stundenfrage darfst du ändern) und streiche höchstens Stunden ohne Sitzung am Ende. Stunden ohne Termin bekommen die freien Termine" + (keptOf(rows, rv).length ? " – außer denen, die nach einem Ausfall bewusst ohne bleiben (siehe oben)" : "") + ".",
      "Passe betroffene Sitzungen nur nach meiner Zustimmung an (`save_schulportal_entry`, danach mit `update_lesson` auch die „Zusammenfassung der Sitzung für die Lehrkraft“, den „Absatz für die Weitergabe“ (`weitergabe`) und den „Kurzplan für die Lehrkraft“ (`kurzplan_lehrkraft`, je Phase 1–3 kurze Anweisungen, was ich tue)).",
    ]),
    // Nachtrag 63: auch eine dabei neu geplante Stunde bekommt nach jeder Arbeitsphase die Besprechung im Plenum
    "   Planst du dabei eine Stunde neu, gilt: " + plenumRule(isAnalogClass(u.klass)),
    "   " + kompetenzRevision(u.subject === "powi"),   // Umbau 3.H3 F
    // Nachtrag 65: Phasentexte und Stellen der Fachbegriffe hängen am Schulportal-Eintrag
    PHASE_TEXTS_REVISION,
    // Nachtrag 68, Änderung 3: das Fachwissen für die Lehrkraft folgt den Inhalten der Stunde
    KNOWLEDGE_REVISION,
    "",
    "Falls der Connector „Unterricks“ in diesem Chat nicht verfügbar ist, sage es mir sofort (er muss in claude.ai unter „Connectors“ eingerichtet und im Chat aktiviert sein).",
  ].filter((l) => l !== null).join("\n").replace(/\n{3,}/g, "\n\n");
}

/* Die Krankheitsvertretung (claudeSubstitutePrompt, normalizeSubstitute) ersetzt seit Nachtrag 29 die Selbstlern-Phase: public/selbstlern.js */
