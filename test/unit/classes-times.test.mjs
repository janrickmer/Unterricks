// Umbau 3.H2 Teil A (docs/umbau/pakete/3-H2.md, Abnahme 9, 10 und 13; docs/umbau/DATENMODELL.md 4): Kalender, Druckaufträge und „Unterrichtsfreie Tage“ rechnen mit
// früheren Ständen des Stundenplans und mit A-/B-Wochen. Ohne beides bleiben Termine, Texte und die Zahl der Datenbank-Anweisungen wie vorher (die festen Werte unten
// stammen aus dem Stand davor, 7433e54). Der Konnektor nennt und filtert das Schuljahr. Klassen, Zeiten und Titel sind erfunden, die Uhr steht fest.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs"), P = await import("../../public/planning.js"), w = (f) => import("../../worker/" + f + ".js");
const { default: worker } = await w("index"), { routeMcp } = await w("mcp"), { sha256Hex } = await w("lib"), { setSetting } = await w("db");
const [U, L, PJ, PC, CS, FD] = await Promise.all(["units", "lessons", "printjobs", "podcast", "courses", "freedays"].map(w));

const TOKEN = "lehrkraft-token-zeiten", AUTH = { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, J = JSON.stringify, hex = (s) => s.padEnd(16, "0");
const at = (day) => Date.parse(day + "T07:00:00+01:00");   // 7 Uhr in Berlin (Winterzeit)
const run = (c, sql, ...a) => c.db.prepare(sql).bind(...a).run(), rowsOf = (c, sql, ...a) => c.db.raw.prepare(sql).all(...a).map((x) => ({ ...x }));
/* Anfrage über den Einstieg des Servers (worker/index.js) zur festen Uhrzeit c.now – ein Fehler kommt hier so an wie im Browser (500 statt Ausnahme). path: nach /api/teacher/ oder mit / vorn */
const realNow = Date.now, busy = { n: 0 };   // zwei Anfragen gleichzeitig: Die Uhr läuft erst nach der letzten wieder
async function call(c, method, path, body) {
  busy.n++; Date.now = () => c.now;
  try {
    const res = await worker.fetch(new Request("https://unterricks.test" + (path[0] === "/" ? "" : "/api/teacher/") + path, { method, headers: AUTH, body: body === undefined ? undefined : J(body) }), c.env, { waitUntil() {} });
    return { status: res.status, data: await res.json() };
  } finally { if (!--busy.n) Date.now = realNow; }
}
/* Werkzeug bzw. Methode des Konnektors → Antwort (direkt, damit sich die Anweisungen zählen lassen) */
const rpc = (method, params) => ({ jsonrpc: "2.0", id: 1, method, params });
async function mcp(c, method, params) {
  const request = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: J(rpc(method, params)) });
  return (await (await routeMcp({ ...c, request, ip: "1.2.3.4", waitUntil() {} }, "geheim")).json()).result;
}
const toolOut = (r) => ({ text: r.content[0].text, isError: !!r.isError, data: r.structuredContent });
const tool = async (c, name, args) => toolOut(await mcp(c, "tools/call", { name, arguments: args }));

/* Stundenplan mit zwei Ständen: bis So, 17.01.2027 dienstags 8 Uhr, seither montags 9 Uhr und – nur in B-Wochen – donnerstags 11 Uhr. Gymnasium: A ist die Woche ab 17.08.2026,
   also (über KW 53 hinweg) auch die ab 04.01.2027; Grundschule umgekehrt */
const OLD = [{ day: 2, minutes: 45, time: "08:00" }], NEW = [{ day: 1, minutes: 90, time: "09:00" }, { day: 4, minutes: 45, time: "11:00", week: "B" }], before = [{ until: "2027-01-17", weekdays: OLD }];
const TIME = { start: "2027-01-04", end: "2027-02-12", weekdays: NEW }, K8A = "gy00000001", K9B = "gy00000002", K8K = "gy00000003", KQ = "gy00000004", GS = "gs0a1b2c3d";
const course = async (c, id, subject, group, { year = "2026/27", members = null, size = null, times = [["2026-08-01", []]] } = {}) => {
  await run(c, "INSERT INTO courses(id, subject, group_key, school_year, members, class_size, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, 1, 1)", id, subject, group, year, members && J(members), size);
  for (const [from, w] of times) await run(c, "INSERT INTO course_times(course_id, valid_from, weekdays, created_at, updated_at) VALUES(?1, ?2, ?3, 1, 1)", id, from, J(w));
};
async function base({ day = "2027-01-04", weeks = true, gsTimes, qTimes } = {}) {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = at(day);
  await run(c, "INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)", await sha256Hex(TOKEN), c.now, c.now + 90 * 864e5);
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  await setSetting(c.db, "subjects", { evrel: { courses: { 8: ["8A", "8B"] } } });
  await run(c, "INSERT INTO gs_courses(id, grade, classes, religion, subject_name, description, school_year, created_at, updated_at) VALUES(?1, 2, '[\"a\",\"b\"]', 1, '', '', '2026/27', 5, 5)", GS);
  await course(c, K8A, "powi", "8A"); await course(c, K9B, "powi", "9B"); await course(c, K8K, "evrel", "8-K", { members: ["8A", "8B"] });
  await course(c, KQ, "powi", "Q12-GK", { times: qTimes }); await course(c, GS, "gs", GS, { size: 17, times: gsTimes });
  if (weeks) await run(c, "INSERT INTO school_weeks(school, monday, week, created_at, updated_at) VALUES('gym', '2026-08-17', 'A', 1, 1), ('gs', '2026-08-17', 'B', 1, 1)");
  return c;
}
/* Einheit mit Stunden (days = [[Datum, Beginn, Dauer]]) und je Stunde einer Sitzung */
async function unit(c, id, subject, klass, home, params, { before: b = null, days = [], title = "Einheit " + klass, t = 10 } = {}) {
  const rows = days.map(([date, time, minutes], i) => ({ uid: "0000000" + i, stundenfrage: "Stunde " + (i + 1), ablauf: ["x"], schritt: null, date, minutes, time }));
  await run(c, "INSERT INTO units(id, subject, klass, course_id, title, params, times_before, rows, version, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9, ?9)",
    hex(id), subject, klass, home, title, J({ exam: null, breaks: [], notes: "", ...params }), b && J(b), J(rows), t);
  for (const [i, r] of rows.entries()) await lesson(c, id + "0" + i, subject, klass, home, r.date, { unitId: hex(id), row: r.uid, time: r.time, minutes: r.minutes, title: title + " " + (i + 1), t: t + i });
}
const lesson = (c, id, subject, klass, home, date, { unitId = null, row = null, time = "08:00", minutes = 45, title = "Sitzung", t = 10 } = {}) =>
  run(c, "INSERT INTO lessons(id, subject, klass, course_id, title, topic, code, lesson_date, start_time, duration_min, unit_id, unit_row, created_at, updated_at) " +
    "VALUES(?1, ?2, ?3, ?4, ?5, '', ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)", hex(id), subject, klass, home, title, "C" + id, date, time, minutes, unitId, row, t);
const free = (c, day, scope) => run(c, "INSERT INTO free_days(id, date_from, date_to, label, scope, created_at, updated_at) VALUES('f1f1f1f1f1f1f1f1', ?1, ?1, 'Brückentag', ?2, 1, 1)", day, scope);
const term = (x) => [x.date.slice(5), x.time, x.minutes].join(" ");
const MONDAYS = ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25", "2027-02-01", "2027-02-08", "2027-02-15"];
/* Wochenkalender wie auf der Startseite (public/weekcal.js) → Termine einer Klasse in diesen Wochen („off“: unter „Entfällt“) */
const calendar = (d, label, key = "timed") => MONDAYS.flatMap((m) => P.weekSchedule(d.units, m, { freeDays: d.freeDays, weeks: d.weeks, lessons: d.lessons }).days)
  .flatMap((x) => x[key].filter((e) => e.label === label).map((e) => x.date.slice(5) + (e.time ? " " + e.time : "")));

/* ---------- Abnahme 9: Kalender, Druckaufträge, „Unterrichtsfreie Tage“ ---------- */
test("Kalender: GET /api/teacher/schedule liefert je Einheit frühere Stände und ihre Klasse, dazu die A-/B-Wochen beider Schulen – jede Woche zeigt den Stand ihrer Tage", async () => {
  const c = await base();
  await unit(c, "a1", "powi", "8A", K8A, TIME, { before });
  await unit(c, "a2", "powi", "9B", K9B, TIME);   // derselbe jüngste Stand, kein früherer
  await unit(c, "a3", "gs", GS, GS, TIME, { before });
  await unit(c, "a4", "evrel", "8-K", K8K, { ...TIME, breaks: [{ from: "2027-01-11", to: "2027-01-29", label: "Projekt" }] }, { before });
  const { status, data } = await call(c, "GET", "schedule");
  assert.equal(status, 200, J(data));
  assert.deepEqual(data.weeks, { gym: [{ monday: "2026-08-17", week: "A" }], gs: [{ monday: "2026-08-17", week: "B" }] });
  assert.deepEqual(Object.fromEntries(data.units.map((u) => [u.klass, [u.courseId, u.params.before, u.params.weekdays]])),
    { "8A": [K8A, before, NEW], "9B": [K9B, undefined, NEW], [GS]: [GS, before, NEW], "8-K": [K8K, before, NEW] });
  assert.deepEqual(calendar(data, "8A"), ["01-05 08:00", "01-12 08:00", "01-18 09:00", "01-25 09:00", "01-28 11:00", "02-01 09:00", "02-08 09:00", "02-11 11:00"]);
  assert.deepEqual(calendar(data, "9B").slice(0, 4), ["01-04 09:00", "01-11 09:00", "01-14 11:00", "01-18 09:00"], "ohne früheren Stand gilt der jüngste von Anfang an");
  assert.deepEqual(calendar(data, "Religion 2ab"), ["01-05 08:00", "01-12 08:00", "01-18 09:00", "01-21 11:00", "01-25 09:00", "02-01 09:00", "02-04 11:00", "02-08 09:00"], "Grundschule: ihre eigenen A- und B-Wochen");
  assert.deepEqual(calendar(data, "Kurs Jg. 8"), ["01-05 08:00", "02-01 09:00", "02-08 09:00", "02-11 11:00"]);
  assert.deepEqual(calendar(data, "Kurs Jg. 8", "off"), ["01-12", "01-18", "01-25", "01-28"], "„Entfällt“ nur an Tagen mit Unterricht: Di im früheren Stand, Do nur in der B-Woche");
});
test("Kalender und Druckaufträge: Ein leerer neuer Stand löscht die Vergangenheit nicht; ohne Termine im Zeitraum der Einheit steht sie nicht im Kalender", async () => {
  const c = await base({ day: "2027-01-11", weeks: false }), next = async () => (await call(c, "GET", "print-next")).data.date;
  const none = (await call(c, "GET", "schedule")).data;
  assert.deepEqual([none.units, none.freeDays, none.lessons, none.weeks, await next()], [[], [], [], { gym: [], gs: [] }, null], "noch nichts eingetragen");
  await unit(c, "a1", "powi", "8A", K8A, { ...TIME, weekdays: [] }, { before: [{ until: "2027-01-12", weekdays: OLD }] });   // der letzte Tag zählt noch dazu
  await unit(c, "a2", "powi", "9B", K9B, { ...TIME, start: "2027-01-18", weekdays: [] }, { before });   // der frühere Stand endet vor ihrem Beginn
  const { data } = await call(c, "GET", "schedule");
  assert.deepEqual([data.units.map((u) => u.klass), calendar(data, "8A"), await next()], [["8A"], ["01-05 08:00", "01-12 08:00"], "2027-01-12"]);
  c.now = at("2027-01-12");
  assert.equal(await next(), null, "nach dem letzten Tag des früheren Standes ist kein Unterricht mehr");
});
test("Q-Phase am 1. Februar: Eine neue Q2-Einheit hat den Stundenplan beider Halbjahre, eine Q1-Einheit nur den ersten; Kalender und Druckaufträge wechseln an diesem Tag", async () => {
  const first = [{ day: 1, minutes: 90, time: "08:00", week: "B" }], second = [{ day: 3, minutes: 90, time: "10:00" }];   // A-/B-Termine nur im früheren Stand
  const c = await base({ day: "2027-01-15", qTimes: [["2026-08-01", first], ["2027-02-01", second]] });
  for (const [klass, start, end] of [["Q1-GK", "2026-12-14", "2027-01-31"], ["Q2-GK", "2027-01-25", "2027-02-26"]])
    assert.equal((await call(c, "POST", "units", { courseId: KQ, klass, title: klass, params: { start, end } })).status, 200);
  const { data } = await call(c, "GET", "schedule"), next = async (day) => { c.now = at(day); const p = (await call(c, "GET", "print-next")).data; return [p.candidate, p.date]; };
  assert.deepEqual(Object.fromEntries(data.units.map((u) => [u.klass, [u.params.weekdays, u.params.before]])), { "Q1-GK": [first, undefined], "Q2-GK": [second, [{ until: "2027-01-31", weekdays: first }]] });
  assert.deepEqual([calendar(data, "Q1 GK"), calendar(data, "Q2 GK")], [["01-11 08:00", "01-25 08:00"], ["01-25 08:00", "02-03 10:00", "02-10 10:00", "02-17 10:00"]]);
  assert.deepEqual(await next("2027-01-15"), ["2027-01-18", "2027-01-25"], "die Woche ab 18.01. ist eine A-Woche");
  assert.deepEqual(await next("2027-01-29"), ["2027-02-01", "2027-02-03"], "am Montag, 01.02. gilt der erste Stundenplan nicht mehr");
});
test("Druckaufträge: GET /api/teacher/print-next nimmt den nächsten Tag mit Unterricht nach dem Stand dieses Tages, einen A-/B-Termin nur in seiner Woche – der Podcast ebenso", async () => {
  const days = async (...args) => {
    const c = await base(), out = [];
    await unit(c, "a1", ...args);
    for (const d of ["2027-01-04", "2027-01-12", "2027-01-19", "2027-01-26"]) {
      c.now = at(d);
      const r = await call(c, "GET", "print-next"), p = await call(c, "GET", "podcast/plan");
      assert.deepEqual([r.status, p.data.days.find((x) => x.date > d).date], [200, r.data.date], d);
      out.push(r.data.date);
    }
    return { c, out };
  };
  const { c, out } = await days("powi", "8A", K8A, TIME, { before });
  assert.deepEqual(out, ["2027-01-05", "2027-01-18", "2027-01-25", "2027-01-28"], "Di (früherer Stand), Mo, Mo (Do, 21.01. ist A-Woche), Do in der B-Woche");
  assert.deepEqual((await days("powi", "9B", K9B, TIME)).out, ["2027-01-11", "2027-01-14", "2027-01-25", "2027-01-28"], "ohne früheren Stand: andere Tage");
  assert.deepEqual((await days("gs", GS, GS, TIME, { before })).out, ["2027-01-05", "2027-01-18", "2027-01-21", "2027-02-01"], "Grundschule: ihre eigenen A- und B-Wochen");
  // mit unterrichtsfreiem Tag und einer Sitzung am Tag der Druckaufträge
  await free(c, "2027-01-18", "gym"); await lesson(c, "b1", "powi", "8A", K8A, "2027-01-25");
  c.now = at("2027-01-12");
  const r = (await call(c, "GET", "print-next")).data;
  assert.deepEqual([r.date, r.sessions.map((s) => s.id), r.freeDays.map((f) => f.label)], ["2027-01-25", [hex("b1")], ["Brückentag"]]);
});
test("„Unterrichtsfreie Tage“ mit Verschieben: Stunden und Sitzungen rücken auf die Termine des Standes, der dann gilt, nur in der richtigen A-/B-Woche; Rahmendaten und frühere Stände bleiben", async () => {
  const c = await base(), day = { label: "Schulfest", from: "2027-01-12", scope: "both" };
  const days = [["2027-01-05", "08:00", 45], ["2027-01-12", "08:00", 45], ["2027-01-18", "09:00", 90], ["2027-01-25", "09:00", 90]];
  await unit(c, "a1", "powi", "8A", K8A, TIME, { before, days }); await unit(c, "a2", "powi", "9B", K9B, TIME, { days }); await unit(c, "a3", "gs", GS, GS, TIME, { before, days });
  const stored = () => rowsOf(c, "SELECT id, params, times_before FROM units ORDER BY id"), was = stored();
  const pre = await call(c, "POST", "free-days/preview", day);
  assert.deepEqual(pre.data.items.map((x) => [x.label, x.date, x.unitId]), [["8A", "2027-01-12", hex("a1")], ["9B", "2027-01-12", hex("a2")], ["Religion 2ab", "2027-01-12", hex("a3")]]);
  const r = await call(c, "POST", "free-days", { ...day, shift: true });
  assert.deepEqual([r.status, r.data.shifted.map((x) => [x.label, x.moved, x.undated]).sort(), r.data.failed], [200, [["8A", 3, []], ["9B", 1, []], ["Religion 2ab", 2, []]], []]);
  const want = { a1: ["01-05 08:00 45", "01-18 09:00 90", "01-25 09:00 90", "01-28 11:00 45"], a2: ["01-05 08:00 45", "01-14 11:00 45", "01-18 09:00 90", "01-25 09:00 90"],
    a3: ["01-05 08:00 45", "01-18 09:00 90", "01-21 11:00 45", "01-25 09:00 90"] };
  const check = async (id, version) => {
    const u = (await call(c, "GET", "units/" + hex(id))).data.unit;
    assert.deepEqual([u.rows.map(term), u.version], [want[id], version], id);
    assert.deepEqual(rowsOf(c, "SELECT lesson_date AS date, start_time AS time, duration_min AS minutes FROM lessons WHERE unit_id=? ORDER BY unit_row", hex(id)).map(term), want[id], "Sitzungen wie die Zeilen: " + id);
    return u.slots.map((s) => s.date.slice(5));
  };
  assert.deepEqual(await check("a1", 2), ["01-05", "01-18", "01-25", "01-28", "02-01", "02-08", "02-11"], "Termine der Einheit ohne den 12.01.");
  assert.deepEqual(await check("a3", 2), ["01-05", "01-18", "01-21", "01-25", "02-01", "02-04", "02-08"]);
  await check("a2", 2);
  assert.deepEqual(stored(), was, "gespeichert wird weder am Stundenplan noch an seinen früheren Ständen etwas");
  // derselbe Eintrag noch einmal: nichts rückt weiter
  const again = await call(c, "PUT", "free-days/" + r.data.freeDay.id, { ...day, shift: true });
  assert.deepEqual([again.status, again.data.shifted, again.data.kept, (await check("a1", 2)).length], [200, [], 0, 7]);
});
test("Fehlt die Angabe der Schule, lehnt der Server A-/B-Termine auf jedem Weg verständlich ab und speichert nichts; mit der Antwort im selben Aufruf entsteht ihre erste Zeile", async () => {
  const weekdays = [{ day: 1, minutes: 45, time: "08:00", week: "A" }], params = { ...TIME, weekdays }, kurs = { grade: 4, classes: ["c"], religion: true, weekdays };
  assert.throws(() => P.computeSlots(params), /noch nicht eingetragen, welche Woche eine A-Woche ist/, "auch die Berechnung rechnet nicht still falsch");
  const ways = [["gym", "POST", "units", { subject: "powi", klass: "8A", params }], ["gs", "POST", "units", { subject: "gs", klass: GS, params }], ["gym", "POST", "units", { courseId: K8K, params }],
    ["gym", "PATCH", "units/" + hex("a1"), { params }], ["gym", "PATCH", "units/" + hex("a1"), { params, timesFrom: "2027-01-18" }], ["gs", "PATCH", "units/" + hex("a3"), { params }],
    ["gym", "PUT", "course-settings", { subject: "powi", klass: "8A", weekdays }], ["gs", "PUT", "course-settings", { subject: "gs", klass: GS, weekdays }],
    ["gym", "PATCH", "courses/" + KQ, { weekdays }], ["gs", "PATCH", "courses/" + GS, { weekdays }], ["gs", "POST", "gs/courses", kurs], ["gs", "POST", "courses", { school: "gs", ...kurs }],
    ["gym", "POST", "courses", { school: "gym", subject: "ethik", groupKey: "Q34-LK", schoolYear: "2026/27", weekdays }]];
  for (const [school, method, path, body] of ways) {
    const c = await base({ weeks: false }), name = [method, path, school].join(" "), other = { school: school === "gym" ? "gs" : "gym", monday: "2026-08-17", week: "A" };
    await run(c, "INSERT INTO school_weeks(school, monday, week, created_at, updated_at) VALUES(?1, ?2, ?3, 1, 1)", ...Object.values(other));   // die Angabe der anderen Schule zählt nicht
    await unit(c, "a1", "powi", "8A", K8A, { ...TIME, weekdays: OLD }); await unit(c, "a3", "gs", GS, GS, { ...TIME, weekdays: OLD });
    await call(c, "GET", "schedule");
    const dump = () => J(["units", "courses", "course_times", "course_settings", "gs_courses", "school_weeks"].map((x) => rowsOf(c, "SELECT * FROM " + x + " ORDER BY 1, 2"))), was = dump();
    for (const schoolWeek of [undefined, { monday: "2027-01-04" }, { monday: "x", week: "A" }]) {
      const r = await call(c, method, path, { ...body, schoolWeek });
      assert.deepEqual([r.status, r.data.code], [400, "weeks_missing"], name + " " + J(r.data));
      assert.match(r.data.error, /noch nicht eingetragen, welche Woche eine A-Woche ist.*Bitte geben Sie/, name);
      assert.equal(dump(), was, name + ": nichts gespeichert");
    }
    for (const [week, groupKey] of [["B", body.groupKey], ["A", body.groupKey && "9A"]]) assert.equal((await call(c, method, path, { ...body, groupKey, schoolWeek: { monday: "2027-01-04", week } })).status, 200, name);
    assert.deepEqual(rowsOf(c, "SELECT school, monday, week FROM school_weeks WHERE school=?", school), [{ school, monday: "2027-01-04", week: "B" }], name + ": die erste Antwort zählt, eine zweite ändert nichts");
  }
  // zwei Fenster antworten gleichzeitig verschieden: eine Zeile, beide Stundenpläne gespeichert
  const c = await base({ weeks: false }), put = (klass, monday, week) => call(c, "PUT", "course-settings", { subject: "powi", klass, weekdays, schoolWeek: { monday, week } });
  assert.deepEqual((await Promise.all([put("8A", "2027-01-04", "A"), put("9B", "2027-01-11", "A")])).map((r) => r.status), [200, 200]);
  assert.equal(rowsOf(c, "SELECT * FROM school_weeks").length, 1);
  for (const klass of ["8A", "9B"]) assert.deepEqual((await call(c, "GET", "course-settings?subject=powi&klass=" + klass)).data.settings.weekdays, weekdays, klass);
});
test("Die Antwort auf die Frage nach der A-Woche gilt sofort – auch wenn derselbe Aufruf die Stunden der Einheit mitspeichert oder ihre Termine neu verteilt (nie 500)", async () => {
  for (const assignDates of [false, true]) {
    const c = await base({ weeks: false });
    await unit(c, "a1", "powi", "8A", K8A, { ...TIME, weekdays: OLD });
    const params = { ...TIME, weekdays: [{ day: 1, minutes: 45, time: "08:00", week: "A" }] }, rows = [{ stundenfrage: "Wer darf wählen?", ablauf: ["x"] }];
    const r = await call(c, "PATCH", "units/" + hex("a1"), { params, rows, assignDates, schoolWeek: { monday: "2027-01-04", week: "A" } });
    assert.equal(r.status, 200, "assignDates " + assignDates + ": " + J(r.data));
    assert.deepEqual([r.data.unit.slots.map((s) => s.date), r.data.unit.rows[0].date], [["2027-01-04", "2027-01-18", "2027-02-01"], assignDates ? "2027-01-04" : null]);
  }
});

/* ---------- Abnahme 10: ohne A-/B-Termine und ohne frühere Stände wie vorher (Werte aus 7433e54) ---------- */
const GYM = { start: "2026-11-02", end: "2026-12-11", exam: "2026-12-08", notes: "Vor Weihnachten fertig",
  weekdays: [{ day: 1, minutes: 45, time: "08:00" }, { day: 2, minutes: 90, time: "10:00" }, { day: 4, minutes: 45 }], breaks: [{ from: "2026-11-16", to: "2026-11-20", label: "Praktikum" }, { from: "2026-12-10" }] };
const KURS = { start: "2026-12-14", end: "2027-01-15", weekdays: [{ day: 2, minutes: 45, time: "08:00" }, { day: 2, minutes: 45, time: "10:00" }, { day: 4, minutes: 45, time: "09:00" }],
  cancelled: [{ date: "2026-12-15", time: "08:00" }, { date: "2027-01-14" }], schoolBreaks: [{ from: "2026-12-21", to: "2027-01-08", label: "Weihnachtsferien" }] };
test("Ohne A-/B-Termine und ohne frühere Stände: computeSlots, paramsText und die gespeicherten Rahmendaten wie vorher, Zeichen für Zeichen", () => {
  const slots = (p) => P.computeSlots(p).map((s) => term({ ...s, time: s.time || "–" }) + (s.kind === "klausur" ? " Klausur" : ""));
  assert.deepEqual(slots(GYM), ["11-02 08:00 45", "11-03 10:00 90", "11-05 – 45", "11-09 08:00 45", "11-10 10:00 90", "11-12 – 45", "11-23 08:00 45", "11-24 10:00 90", "11-26 – 45",
    "11-30 08:00 45", "12-01 10:00 90", "12-03 – 45", "12-07 08:00 45", "12-08 10:00 90 Klausur"]);
  assert.deepEqual(slots(KURS), ["12-15 10:00 45", "12-17 09:00 45", "01-12 08:00 45", "01-12 10:00 45"]);
  for (const p of [{}, null, { ...GYM, end: null }, { ...GYM, end: "2026-11-01" }, { ...GYM, weekdays: [] }]) assert.deepEqual(slots(p), []);
  assert.equal(P.paramsText(GYM), "Stundenplan: Montag ab 08:00 Uhr (45 Minuten), Dienstag ab 10:00 Uhr (90 Minuten), Donnerstag (45 Minuten)\n" +
    "Zeitraum der Einheit: Mo, 02.11.2026 bis Fr, 11.12.2026 (bis dahin soll die Einheit abgeschlossen sein)\nKlausurtermin: Di, 08.12.2026\n" +
    "Ferien/Ausfälle: Praktikum Mo, 16.11.2026–Fr, 20.11.2026; Do, 10.12.2026\nHinweise der Lehrkraft: Vor Weihnachten fertig");
  assert.equal(P.paramsText(KURS, { exam: false }), "Stundenplan: Dienstag ab 08:00 Uhr (45 Minuten), Dienstag ab 10:00 Uhr (45 Minuten), Donnerstag ab 09:00 Uhr (45 Minuten)\n" +
    "Zeitraum der Einheit: Mo, 14.12.2026 bis Fr, 15.01.2027 (bis dahin soll die Einheit abgeschlossen sein)\n" +
    "Unterrichtsfreie Tage: Weihnachtsferien Mo, 21.12.2026–Fr, 08.01.2027 (aus den Einstellungen; ohne Termine)\nAusgefallene Termine: Di, 15.12.2026 08:00; Do, 14.01.2027");
  assert.equal(P.paramsText({}), "Klausurtermin: keiner angegeben");
  assert.equal(J(P.storeParams(P.normalizeParams(KURS))), '{"start":"2026-12-14","end":"2027-01-15","exam":null,"weekdays":[{"day":2,"minutes":45,"time":"08:00"},{"day":2,"minutes":45,"time":"10:00"},' +
    '{"day":4,"minutes":45,"time":"09:00"}],"breaks":[],"notes":"","cancelled":[{"date":"2026-12-15","time":"08:00"},{"date":"2027-01-14","time":null}]}');
});
test("Ohne A-/B-Termine und ohne frühere Stände: weekSchedule und printTargetDay wie vorher – auch wenn die Schule ihre A-/B-Wochen eingetragen hat", () => {
  const course = { id: GS, short: "Religion 2ab", label: "Religion · Jahrgang 2" }, weeks = { gym: [{ monday: "2026-08-17", week: "B" }], gs: [{ monday: "2026-08-17", week: "A" }] };
  const units = [{ id: "a", subject: "powi", klass: "8A", title: "Wahlen", params: GYM },
    { id: "b", subject: "gs", klass: GS, title: "Josef", course, params: { ...KURS, start: "2026-11-02", cancelled: [{ date: "2026-11-17", time: "08:00" }], schoolBreaks: [] } },
    { id: "c", subject: "ethik", klass: "Q1-LK", title: "Glück", params: { start: "2026-11-09", end: "2026-11-30", weekdays: [{ day: 3, minutes: 90, time: "13:15" }] } }];
  const freeDays = [{ id: hex("f"), from: "2026-11-18", to: "2026-11-19", label: "Pädagogischer Tag", scope: "gym" }];
  const lessons = [{ id: "l1", subject: "ethik", klass: "Q1-LK", title: "Aristoteles", date: "2026-11-18", time: "13:15", minutes: 90 }];
  const timed = (e) => e.time + "–" + e.endTime + " " + e.label + (e.onFree ? " (" + e.onFree + ")" : "") + (e.kind === "klausur" ? " Klausur" : "");
  const week = (monday, opt) => P.weekSchedule(units, monday, opt).days.map((d) => [...d.timed.map(timed), ...d.untimed.map((e) => "ohne Uhrzeit " + e.label),
    ...d.off.map((o) => "entfällt " + o.label + ": " + o.reason), ...d.free.map((f) => "frei " + f.scope)].join(" | "));
  for (const w of [undefined, weeks]) {
    assert.deepEqual(week("2026-11-09", { weeks: w }), ["08:00–08:45 8A", "08:00–08:45 Religion 2ab | 10:00–10:45 Religion 2ab | 10:00–11:30 8A", "13:15–14:45 Q1 LK", "09:00–09:45 Religion 2ab | ohne Uhrzeit 8A", ""]);
    assert.deepEqual(week("2026-11-16", { weeks: w, freeDays, lessons }), ["entfällt 8A: Praktikum", "10:00–10:45 Religion 2ab | entfällt Religion 2ab: Unterricht ausgefallen | entfällt 8A: Praktikum",
      "13:15–14:45 Q1 LK (Pädagogischer Tag) | frei gym", "09:00–09:45 Religion 2ab | frei gym", ""]);
    assert.deepEqual(week("2026-12-07", { weeks: w }), ["08:00–08:45 8A", "08:00–08:45 Religion 2ab | 10:00–10:45 Religion 2ab | 10:00–11:30 8A Klausur", "", "09:00–09:45 Religion 2ab | entfällt 8A: ", ""]);
  }
  const target = [["2026-11-05"], ["2026-11-13"], ["2026-11-06", ["2026-11-06"]], ["2026-12-12"], ["2027-01-16"], ["2026-09-01"], ["2026-08-20"], ["2026-11-06", [], 0], ["kein Datum"]];
  assert.deepEqual(target.map(([d, l, a]) => P.printTargetDay(d, units, l, a)), ["2026-11-05", "2026-11-17", "2026-11-06", "2026-12-15", null, "2026-11-02", null, null, null]);
});

/* Bestand für die Zahl der Anweisungen – mit früheren Ständen und A-/B-Terminen; die Obergrenzen sind am Stand davor mit demselben Bestand (ohne beides) gezählt */
async function stock() {
  const c = await base({ gsTimes: [["2026-08-01", OLD], ["2027-01-18", NEW]] }), days = [["2027-01-05", "08:00", 45], ["2027-01-12", "08:00", 45], ["2027-01-18", "09:00", 90]];
  for (const [id, subject, klass, home] of [["a1", "powi", "8A", K8A], ["a3", "gs", GS, GS], ["a4", "evrel", "8-K", K8K], ["a5", "powi", "Q2-GK", KQ]])
    await unit(c, id, subject, klass, home, TIME, { before, days });
  await lesson(c, "b1", "powi", "9B", K9B, "2027-01-07"); await lesson(c, "b2", "powi", "9B", K9B, "2027-01-14");   // ohne Einheit
  await free(c, "2027-02-08", "both");
  await run(c, "INSERT INTO podcasts(id, day, r2_key, mime, size, created_at, delete_after) VALUES('c1c1c1c1c1c1c1c1', '2027-01-05', 'podcast/x', 'audio/mpeg', 10, ?1, ?2)", c.now, c.now + 5 * 864e5);
  const count = async (f) => { c.db.counter.n = 0; await f(); return c.db.counter.n; };
  // Route direkt aufgerufen (der Einstieg räumt bei jeder hundertsten Anfrage nebenbei auf), samt dem, was sie nebenbei erledigt
  const route = (fn, ...args) => count(async () => {
    const later = [], request = new Request("https://unterricks.test/x", { headers: AUTH });
    assert.equal((await fn({ ...c, ip: "1.2.3.4", request, waitUntil: (p) => later.push(p) }, ...args)).status, 200);
    await Promise.all(later);
  });
  return { c, count, route };
}
test("Zahl der Datenbank-Anweisungen: courseInfo 1 (Grundschule 2), courseClassSize 1, loadCalendar 1; Kalender, Einheit, Sitzung, Druckliste, Podcastliste und Konnektor-Listen nicht mehr als vorher", async () => {
  const { c, count, route } = await stock(), info = (...a) => count(() => CS.courseInfo(c.db, ...a));
  assert.deepEqual([await info("powi", "8A"), await info("powi", "Q2-GK", { courseId: KQ, unit: { end: "2027-02-12" }, now: c.now }), await info("evrel", "8-K"), await info("gs", GS)], [1, 1, 1, 2]);
  assert.deepEqual([await count(() => CS.courseClassSize(c.db, hex("a300"))), await count(() => FD.loadCalendar(c.db))], [1, 1]);
  const max = [["Kalender", 6, U.routeSchedule], ["Einheit 8A", 5, U.routeUnitGet, "a1"], ["Einheit Grundschule", 6, U.routeUnitGet, "a3"], ["Einheit 8-K", 5, U.routeUnitGet, "a4"], ["Einheit Q2", 5, U.routeUnitGet, "a5"],
    ["Sitzung 8A", 16, L.routeLessonGet, "a101"], ["Sitzung Grundschule", 17, L.routeLessonGet, "a301"], ["Sitzung Q2", 16, L.routeLessonGet, "a501"], ["Sitzung ohne Einheit", 15, L.routeLessonGet, "b2"],
    ["Druckliste", 8, PJ.routePrintNext], ["Podcastliste", 9, PC.routePodcastList], ["Podcast-Plan", 10, PC.routePodcastPlan]];
  for (const [name, limit, fn, id] of max) { const n = await route(fn, ...(id ? [hex(id)] : [])); assert.ok(n <= limit, name + ": " + n + " statt höchstens " + limit); }
  for (const [name, limit] of [["list_units", 4], ["list_lessons", 4], ["list_gs_courses", 3]]) { const n = await count(() => tool(c, name, {})); assert.ok(n <= limit, name + ": " + n + " statt höchstens " + limit); }
});
test("Zahl der Datenbank-Anweisungen: auch eine Sitzung des gemischten Kurses (Ev. Religion, 8-K) braucht nicht mehr als vorher", async () => {
  const { route } = await stock(), n = await route(L.routeLessonGet, hex("a401"));
  assert.ok(n <= 16, n + " statt höchstens 16");
});

/* ---------- Abnahme 13, erster Satz: Konnektor ---------- */
/* dieselbe 8A in zwei Schuljahren, Grundschule, gemischter Kurs, Q-Phase und eine Einheit ohne Eintrag; die zuerst genannte ist zuletzt geändert */
async function lists() {
  const c = await base({ gsTimes: [["2026-08-01", OLD], ["2027-01-18", NEW]] });
  await course(c, "gy00000005", "powi", "8A", { year: "2025/26" });
  const all = [["powi", "8A", K8A, "Wahlen"], ["powi", "8A", "gy00000005", "Medien"], ["gs", GS, GS, "Josef"], ["evrel", "8-K", K8K, "Schöpfung"], ["powi", "Q2-GK", KQ, "Europa"], ["powi", "9B", null, "Recht"]];
  for (const [i, [subject, klass, home, title]] of all.entries())
    await unit(c, "a" + (i + 1), subject, klass, home, TIME, { title, days: [["2027-01-0" + (i + 4), "08:00", 45]], t: 100 - i });
  return c;
}
const YEARS = ["2026/27", "2025/26", "2026/27", "2026/27", "2026/27", null], without = (list) => list.map(({ schuljahr, ...x }) => x);
const plain = (text) => text.replace(/, Schuljahr \d{4}\/\d\d/g, ""), lines = (...list) => list.map((x, i) => "- " + hex("a" + (i + 1)) + ": " + x).join("\n");
test("Konnektor: list_units und list_lessons antworten ohne Argument wie vorher (alle Schuljahre, dieselbe Schreibweise der Klasse), ergänzt um das Schuljahr", async () => {
  const c = await lists(), u = await tool(c, "list_units", {}), l = await tool(c, "list_lessons", {}), same = { thema: "", dauer_minuten: 45 };
  assert.equal(plain(u.text), lines("Wahlen (Politik und Wirtschaft, 8A, entwurf, 1 Stunden)", "Medien (Politik und Wirtschaft, 8A, entwurf, 1 Stunden)", "Josef (Grundschule: Religion 2ab, entwurf, 1 Stunden)",
    "Schöpfung (Evangelische Religion, Kurs Jg. 8, entwurf, 1 Stunden)", "Europa (Politik und Wirtschaft, Q2 GK, entwurf, 1 Stunden)", "Recht (Politik und Wirtschaft, 9B, entwurf, 1 Stunden)"));
  assert.match(u.text, /^- a200000000000000: Medien \(Politik und Wirtschaft, 8A, Schuljahr 2025\/26, entwurf, 1 Stunden\)$/m);
  assert.deepEqual([u.data.units.map((x) => x.schuljahr), l.data.lessons.map((x) => x.schuljahr), u.data.antwort], [YEARS, YEARS, u.text]);
  assert.deepEqual(without(u.data.units).slice(1, 3), [{ id: hex("a2"), fach: "Politik und Wirtschaft", klasse: "8A", titel: "Medien", status: "entwurf", stunden: 1 },
    { id: hex("a3"), fach: "Grundschule", klasse: "Religion 2ab", kurs: GS, titel: "Josef", status: "entwurf", stunden: 1 }]);
  assert.equal(plain(l.text), lines("Wahlen 1 (Politik und Wirtschaft, 8A, 2027-01-04)", "Medien 1 (Politik und Wirtschaft, 8A, 2027-01-05)", "Josef 1 (Grundschule: Religion 2ab, 2027-01-06)",
    "Schöpfung 1 (Evangelische Religion, 8-K, 2027-01-07)", "Europa 1 (Politik und Wirtschaft, Q2-GK, 2027-01-08)", "Recht 1 (Politik und Wirtschaft, 9B, 2027-01-09)"));
  assert.deepEqual(without(l.data.lessons).slice(1, 3), [{ id: hex("a2"), fach: "Politik und Wirtschaft", klasse: "8A", jahrgang: "Jahrgangsstufe 8 (Sekundarstufe I)", titel: "Medien 1", datum: "2027-01-05", ...same },
    { id: hex("a3"), fach: "Grundschule", klasse: "Religion 2ab", kurs: GS, jahrgang: "Jahrgangsstufe 2 der Grundschule, Kurs mit Kindern aus den Klassen 2a und 2b", titel: "Josef 1", datum: "2027-01-06",
      ...same, ausgefallen: false }]);
  // list_gs_courses: der heute gültige Stundenplan aus dem Eintrag des Kurses
  const kurse = async () => (await tool(c, "list_gs_courses", {})).text;
  assert.equal(await kurse(), "- gs0a1b2c3d: Religion · Jahrgang 2 (Klassen 2a, 2b), Schuljahr 2026/27; Di 08:00 (45 Min.); 17 Kinder");
  c.now = at("2027-01-18");
  assert.match(await kurse(), /Schuljahr 2026\/27; Mo 09:00 \(90 Min\.\), Do 11:00 \(45 Min\..*\); 17 Kinder$/);
});
test("Konnektor: schuljahr filtert list_units und list_lessons, auch zusammen mit Fach, Klasse und Kurs; ein ungültiges Schuljahr liefert nichts statt alles und bricht nicht ab", async () => {
  const c = await lists();
  for (const [name, key] of [["list_units", "units"], ["list_lessons", "lessons"]]) {
    const titles = async (args) => { const r = await tool(c, name, args); assert.equal(r.isError, false, name + " " + J(args)); return r.data[key].map((x) => x.titel.split(" ")[0]); };
    assert.deepEqual(await titles({ schuljahr: "2026/27" }), ["Wahlen", "Josef", "Schöpfung", "Europa"], name);
    assert.deepEqual(await titles({ schuljahr: "2025/26" }), ["Medien"]);
    assert.deepEqual([await titles({ fach: "powi", klasse: "8A" }), await titles({ fach: "powi", klasse: "8A", schuljahr: "2026/27" })], [["Wahlen", "Medien"], ["Wahlen"]]);
    assert.deepEqual([await titles({ klasse: "Q2-GK", schuljahr: "2026/27" }), await titles({ kurs: GS, schuljahr: "2026/27" }), await titles({ kurs: GS, schuljahr: "2025/26" })], [["Europa"], ["Josef"], []]);
    for (const schuljahr of ["2027/28", "2026", "2026/28", "2026/2027", "26/27", "' OR 1=1 --", 2026]) assert.deepEqual(await titles({ schuljahr }), [], name + " " + schuljahr);
    assert.match((await tool(c, name, { schuljahr: "2027/28" })).text, /^Keine (Einheiten|Sitzungen) gefunden\.$/);
  }
});
test("Konnektor: Außer dem Schuljahr kommt nichts dazu (Kriterium 13) – die interne Kennung der Klasse steht in keiner Antwort, auch nicht in der ganzen Sitzung, die update_lesson zurückgibt", async () => {
  const c = await lists(), id = hex("a1"), out = {};
  const keys = (await c.db.prepare("SELECT course_id AS k FROM units UNION SELECT course_id FROM lessons").all()).results.map((x) => x.k).filter((k) => k && k !== GS);
  assert.ok(keys.length >= 4 && keys.every((k) => /^gy[a-f0-9]{8}$/.test(k)), J(keys));
  for (const [name, args] of [["list_units", {}], ["list_lessons", {}], ["get_unit", { unit_id: id }], ["get_lesson", { lesson_id: id }], ["update_lesson", { lesson_id: id, thema: "Wahlrecht" }]]) {
    const r = await tool(c, name, args), all = J(r);
    assert.equal(r.isError, false, name + ": " + r.text);
    assert.deepEqual([keys.filter((k) => all.includes(k)), /courseId|course_id/.test(all)], [[], false], name);
    out[name] = r.data;
  }
  assert.deepEqual([out.update_lesson.lesson.id, out.update_lesson.lesson.topic, out.update_lesson.lesson.klass], [id, "Wahlrecht", "8A"], "alles andere bleibt in der Antwort");
});
test("Konnektor über den Einstieg: Ältere Einheiten ohne Eintrag haben schon beim ersten Aufruf nach dem Umbau ihr Schuljahr – es wechselt am 1. August", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = at("2027-01-04");
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  for (const [i, [title, klass, start, date]] of [["Juli", "9B", "2026-07-27", "2026-07-28"], ["August", "9B", "2026-08-01", "2026-08-04"], ["Februar", "Q2-GK", "2027-02-01", "2027-02-02"]].entries())
    await unit(c, "a" + (i + 1), "powi", klass, null, { start, end: date, weekdays: OLD }, { title, days: [[date, "08:00", 45]], t: 100 - i });
  const list = async (name, key, args) => toolOut((await call(c, "POST", "/mcp/geheim", rpc("tools/call", { name, arguments: args }))).data.result).data[key].map((x) => x.titel.split(" ")[0] + " " + x.schuljahr);
  assert.deepEqual([await list("list_units", "units", { schuljahr: "2026/27" }), await list("list_units", "units", { schuljahr: "2025/26" })], [["August 2026/27", "Februar 2026/27"], ["Juli 2025/26"]]);
  assert.deepEqual(await list("list_lessons", "lessons", {}), ["Juli 2025/26", "August 2026/27", "Februar 2026/27"]);
});
const TOOLS = "list_lessons list_gs_courses get_lesson update_lesson save_weitergabe save_planning_result save_schulportal_entry save_phasentexte save_verlaufsplan save_unterrichtsablauf " +
  "add_material_pdf add_picture_cards set_picture_card_texts get_material add_text_material add_print_material propose_feibeitsblatt link_feibeitsblatt get_feibeitsblatt_revision " +
  "save_feibeitsblatt_revision request_feibeitsblatt_edit save_feibeitsblatt_edit list_units get_unit get_planning_basis save_unit_plan update_unit_row extend_unit save_kompetenzbereiche save_selbstlern " +
  "delete_material delete_feibeitsblatt delete_lesson delete_unit list_trash restore_from_trash";
test("Konnektor: Werkzeugnamen und Anleitung (INSTRUCTIONS) bleiben gleich; schuljahr ist ein freiwilliges Argument von list_units und list_lessons", async () => {
  const c = await base(), { tools } = await mcp(c, "tools/list", {}), by = Object.fromEntries(tools.map((t) => [t.name, t.inputSchema]));
  assert.equal(tools.map((t) => t.name).join(" "), TOOLS);
  const { instructions } = await mcp(c, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(createHash("sha256").update(instructions).digest("hex"), "4debb28a9dcc2b17397c65268710930f5f7d9cd640c6243e368b344a49be1c46");
  for (const n of ["list_units", "list_lessons"]) {
    assert.deepEqual([Object.keys(by[n].properties), (by[n].required || []).length], [["fach", "klasse", "kurs", "schuljahr"], 0], n);
    assert.deepEqual(["2026/27", "2026", "2026/2027"].map((x) => new RegExp(by[n].properties.schuljahr.pattern).test(x)), [true, false, false], n);
  }
});

/* ---------- Quelltext ---------- */
const files = (dir) => readdirSync(new URL("../../" + dir, import.meta.url), { recursive: true }).filter((f) => /\.(m?js|html)$/.test(f))
  .map((f) => [dir + f, readFileSync(new URL("../../" + dir + f, import.meta.url), "utf8")]);
/* Abfragen auf units mit ihrer Spaltenliste: vom SELECT derselben Klammerebene bis FROM bzw. JOIN units (zusammengesetzte Zeichenketten verbunden, Kommentare entfernt) */
function unitQueries(src) {
  const s = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/"\s*\+\s*"/g, ""), out = [];
  for (const m of s.matchAll(/\b(FROM|JOIN) units\b/g)) for (let i = m.index - 1, depth = 0; i >= 0; i--) {
    if (s[i] === ")") depth++; else if (s[i] === "(" && --depth < 0) break;
    if (depth === 0 && s.startsWith("SELECT ", i)) { out.push(s.slice(i + 7, m.index)); break; }
  }
  return out;
}
test("Quelltext: Jede Abfrage in worker/, die params aus units liest und daraus Termine rechnet, liest times_before mit; der alte Name der Kalender-Funktion kommt nirgends mehr vor", () => {
  const readers = [];
  for (const [f, src] of files("worker/")) for (const cols of unitQueries(src)) if (/(^|[\s,])(u\.)?params\b/.test(cols)) { readers.push(f); assert.match(cols, /\btimes_before\b/, f + ": SELECT " + cols); }
  for (const f of ["worker/freedays.js", "worker/printjobs.js", "worker/units.js"]) assert.ok(readers.includes(f), f + ": Abfrage nicht gefunden (sonst sucht dieser Test am Code vorbei)");
  // die Liste für die Sicherung (UNIT_INDEX_COLS) nennt params ohne die früheren Stände: Wer sie benutzt, rechnet keine Termine
  for (const [f, src] of files("worker/").filter(([, x]) => /\bUNIT_INDEX_COLS\b/.test(x))) assert.doesNotMatch(src, /\b(computeSlots|paramsOf|paramsCal|withCalendar|hasTimes|scheduleUnit|paramsText)\b/, f);
  const old = "withSchool" + "Breaks";
  assert.deepEqual(["worker/", "public/", "test/"].flatMap(files).filter(([, src]) => src.includes(old)).map(([f]) => f), []);
});
