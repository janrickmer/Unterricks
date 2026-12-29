// Klassen und Kurse beider Schulen über die Routen (Umbau 3.H2 Teil A; docs/umbau/DATENMODELL.md 3.3, 3.5, 3.6, 4.1, 4.2, 12): anlegen, ändern, zusammenlegen,
// löschen, die Listen mit ?course= und die bisherigen Routen auf dem Eintrag von heute. Alles läuft über worker/index.js; die Uhr steht (Date.now). Daten erfunden.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const NO_LIVE = 'export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }';
register("data:text/javascript," + encodeURIComponent(NO_LIVE));
const { fakeCtx } = await import("./fake-d1.mjs");
const worker = (await import("../../worker/index.js")).default;
const { sha256Hex } = await import("../../worker/lib.js");
const { getSetting, setSetting } = await import("../../worker/db.js");
const { berlinTime } = await import("../../public/shared.js");

const TOKEN = "lehrkraft-token-klassen", realNow = Date.now;
let clock = 0, seq = 0;
Date.now = () => clock;
after(() => { Date.now = realNow; });
const at = (day, time = "10:00") => { clock = berlinTime(day, time); };
async function ctx(day = "2026-11-10") {   // leere Datenbank mit angemeldeter Lehrkraft; ohne Angabe Schuljahr 2026/27, erstes Halbjahr
  at(day);
  const c = fakeCtx();
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', 1, 4e12, 4e12)").bind(await sha256Hex(TOKEN)).run();
  return c;
}
async function api(c, method, path, body, token = TOKEN) {
  const headers = { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, raw = body === undefined || typeof body === "string" ? body : JSON.stringify(body);
  const res = await worker.fetch(new Request("https://unterricks.test/api/teacher" + path, { method, headers, body: raw }), c.env, { waitUntil: () => {} });
  return { status: res.status, ...(await res.json()) };
}
const ok = async (c, method, path, body) => { const r = await api(c, method, path, body); assert.equal(r.status, 200, method + " " + path + ": " + r.error); return r; };
const nightly = async (c, day) => { at(day, "03:00"); await worker.scheduled(null, c.env); };
const rows = (c, sql, ...a) => c.db.raw.prepare(sql).all(...a).map((x) => ({ ...x }));
const TABLES = "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'teacher_tokens' ORDER BY name";
const dump = (c) => JSON.stringify(rows(c, TABLES).map(({ name }) => [name, rows(c, "SELECT * FROM " + name)]));   // vollständiger Abzug
async function rejects(c, status, code, calls, token) {   // jede Anfrage [Methode, Pfad, Rumpf] wird so abgelehnt, mit lesbarem Satz, und in der Datenbank ändert sich nichts → letzte Antwort
  await api(c, "GET", "/courses");
  const before = dump(c);
  let r;
  for (const [method, path, body] of calls) {
    const what = method + " " + path + " " + String(JSON.stringify(body)).slice(0, 150);
    r = await api(c, method, path, body, token);
    assert.deepEqual([r.status, r.code], [status, code], what);
    assert.ok(r.error.length > 10 && !/undefined|null|\[object/.test(r.error), what + ": " + r.error);
  }
  assert.ok(dump(c) === before, "Abgelehntes darf nichts ändern");
  return r;
}
async function breaks(c, event, method, path, body) {   // scheitert der Batch an dieser Stelle, meldet der Server einen Fehler, und alles steht wie vorher
  const before = dump(c), log = console.error, what = method + " " + path + " bei " + event;
  c.db.raw.exec("CREATE TRIGGER probe BEFORE " + event + " BEGIN SELECT RAISE(ABORT, 'Probe'); END");
  console.error = () => {};
  try { assert.ok((await api(c, method, path, body)).status >= 500, what); } finally { console.error = log; c.db.raw.exec("DROP TRIGGER probe"); }
  assert.ok(dump(c) === before, what + ": nur ein Teil gespeichert");
}
async function race(c, first, second) {   // zwei Wege zugleich: zwischen Prüfen und Anlegen des ersten läuft der zweite ganz durch → [Antwort des ersten, des zweiten]
  let ready = false, now = false, other = null;
  const db = c.db, prepare = (sql) => { now ||= ready && sql.startsWith("INSERT OR IGNORE INTO courses"); return db.prepare(sql); };
  const slow = { ...c, env: { ...c.env, DB: { ...db, prepare, batch: async (list) => { if (now && !other) other = await api(c, ...second); return db.batch(list); } } } };
  await api(slow, "GET", "/courses"); ready = true;
  return [await api(slow, ...first), other];
}
const W = [{ day: 1, minutes: 45, time: "08:00" }], W2 = [{ day: 3, minutes: 90, time: "09:50" }], W3 = [{ day: 5, minutes: 45, time: "11:35" }], BIG = JSON.stringify({ classSize: 3, x: "x".repeat(60000) });
const AB = [{ day: 2, minutes: 45, time: "10:00", week: "A" }, { day: 4, minutes: 45, time: "10:00", week: "B" }];
const gym = (subject, groupKey, more = {}) => ({ school: "gym", subject, groupKey, weekdays: W, classSize: 24, ...more }), kurs = (members, more = {}) => gym("evrel", "8-K", { members, ...more });
const gs = (more = {}) => ({ school: "gs", grade: 2, classes: ["b", "a"], religion: true, weekdays: W, classSize: 18, ...more });
/* jede Route, die einen Stundenplan speichert, mit diesen Angaben; k = Kennung der 8A, g = Kennung eines Grundschulkurses */
const saving = (k, g, more) => [["POST", "/courses", gym("powi", "9A", more)], ["POST", "/courses", kurs(["8A"], more)], ["PATCH", "/courses/" + k, more], ["PUT", "/course-settings", { subject: "powi", klass: "8A", ...more }],
  ["POST", "/courses", gs(more)], ["PATCH", "/courses/" + g, { grade: 3, ...more }], ["POST", "/gs/courses", gs(more)], ["PUT", "/course-settings", { subject: "gs", klass: g, ...more }]];
const make = async (c, body) => (await ok(c, "POST", "/courses", body)).course, patch = (c, id, body) => ok(c, "PATCH", "/courses/" + id, body);
const get = async (c, id) => (await ok(c, "GET", "/courses/" + id)).course, key = (x) => [x.subject, x.groupKey.replace(/^gs.*/, "gs"), x.schoolYear].join(" ");
const all = async (c) => (await ok(c, "GET", "/courses")).courses.sort((a, b) => (key(a) < key(b) ? -1 : 1)), keys = async (c) => (await all(c)).map(key);
const read = async (c, klass) => (await ok(c, "GET", "/course-settings?subject=powi&klass=" + klass)).settings;
const setClasses = (c, members, more = {}) => ok(c, "PUT", "/subjects/evrel", { courses: { 8: members }, ...more }), listed = async (c, s = "evrel") => (await getSetting(c.db, "subjects"))[s].courses;
const plan = (list) => list.map((w) => w.day + "/" + w.time).join("+"), times = (k) => k.times.map((t) => t.from + " " + plan(t.weekdays));
const mirror = (c) => Object.fromEntries(rows(c, "SELECT * FROM course_settings ORDER BY subject, klass").map((r) => [r.subject + " " + r.klass, plan(JSON.parse(r.weekdays)) + " " + r.class_size]));
const addRow = (c, id, from, w) => c.db.raw.prepare("INSERT INTO course_times(course_id, valid_from, weekdays, created_at, updated_at) VALUES(?, ?, ?, 7, 7)").run(id, from, JSON.stringify(w));
function insert(c, table, o) {   // Einheit oder Sitzung, wie sie in der Datenbank steht; ohne course_id bekommt sie ihren Eintrag bei der ersten Anfrage
  const r = { id: (++seq).toString(16).padStart(16, "0"), subject: "evrel", title: "T", created_at: 5, updated_at: 5, ...o };
  c.db.raw.prepare("INSERT INTO " + table + "(" + Object.keys(r) + ") VALUES(" + Object.keys(r).map(() => "?") + ")").run(...Object.values(r));
  return r.id;
}
const unit = (c, date, o, weekdays = []) => insert(c, "units", { params: JSON.stringify({ start: date, weekdays }), ...o }), lesson = (c, date, o) => insert(c, "lessons", { lesson_date: date, code: "C" + seq, ...o });
const add = (c, date, o, weekdays) => { lesson(c, date, { ...o, unit_id: unit(c, date, o, weekdays) }); lesson(c, date, o); };   // Einheit mit Sitzung und eine lose Sitzung
async function threeYears() {   // 8A und 8B in Ev. Religion in drei Schuljahren, dazu dieselbe 8A in Ethik
  const c = await ctx();
  for (const day of ["2025-10-06", "2026-10-05", "2027-10-04"]) { add(c, day, { klass: "8A" }, W); add(c, day, { klass: "8B" }, W2); }
  add(c, "2026-10-05", { subject: "ethik", klass: "8A" }, W3);
  await all(c);
  return c;
}

/* ---------- Schutz der Routen (DM 12, Kriterium 13) ---------- */
test("Ohne Anmeldung 401: jede Route der Klassen und jede Methode, die Listen mit ?course= und die bisherigen Routen; geändert wird nichts", async () => {
  const c = await ctx(), k = "/courses/" + (await make(c, gym("powi", "8A"))).id, g = (await make(c, gs())).id;
  for (const token of [null, "falsches-token"]) await rejects(c, 401, "unauthorized", [["GET", "/courses"], ["POST", "/courses", gym("powi", "9A")], ["POST", "/courses", BIG], ["GET", k], ["PATCH", k, { classSize: 3 }],
    ["DELETE", k], ["GET", "/courses/gy00000000"], ["DELETE", "/courses/" + g], ["GET", "/units?course=" + g], ["GET", "/lessons?course=" + g], ["GET", "/units?course=x"], ["GET", "/gs/courses"], ["POST", "/gs/courses", gs()],
    ["PATCH", "/gs/courses/" + g, {}], ["DELETE", "/gs/courses/" + g], ["GET", "/course-settings?subject=powi&klass=8A"], ["PUT", "/course-settings", { subject: "powi", klass: "8A" }], ["PUT", "/subjects/evrel", {}]], token);
});
test("Unbekannte oder falsch geformte Kennung 404 not_found, auch bei ?course= (leer eingeschlossen); falsche Methode 405; zu großer Rumpf 413, kein JSON 400", async () => {
  const c = await ctx(), id = (await make(c, gym("powi", "8A"))).id, k = "/courses/" + id;
  for (const x of ["gy00000000", "gs00000000", "gy123", "gx12345678", id.toUpperCase(), id + "a", "gy1234567g", "%27"])
    await rejects(c, 404, "not_found", [["GET", "/courses/" + x], ["PATCH", "/courses/" + x, {}], ["DELETE", "/courses/" + x]]);
  for (const x of ["gy00000000", "gs00000000", "gy123", "", "8A", id + "'"]) await rejects(c, 404, "not_found", ["/units", "/lessons"].map((l) => ["GET", l + "?subject=powi&klass=8A&course=" + x]));
  await rejects(c, 405, "method_not_allowed", [["PUT", "/courses", {}], ["PATCH", "/courses", {}], ["DELETE", "/courses"], ["PUT", k, {}], ["POST", k, {}]]);
  await rejects(c, 413, "too_large", [["POST", "/courses", BIG], ["PATCH", k, BIG]]);
  await rejects(c, 400, "bad_request", [["POST", "/courses", "{\"school\":"], ["PATCH", k, "{\"classSize\": 3"]]);
});
test("Eingaben werden geprüft, bevor etwas gespeichert wird: 400 mit Meldung – eine falsche Angabe verwirft auch die richtigen", async () => {
  const c = await ctx(), p = (await make(c, gym("powi", "8A"))).id, m = (await make(c, kurs(["8A"]))).id, g = (await make(c, gs())).id, noTime = [{ day: 1, minutes: 45 }], sizes = [0, 61, 20.5, "viele", {}];
  const wrong = (field, list, base = gym("powi", "9A")) => list.map((v) => ({ ...base, [field]: v })), post = (list) => rejects(c, 400, "bad_request", list.map((body) => ["POST", "/courses", body]));
  await post([{}, null, [], ...wrong("school", [undefined, "uni"]), ...wrong("subject", [undefined, "mathe", "gs", {}]), ...wrong("groupKey", [undefined, "9Z", "11A", "Q12-XX", "gs12345678", 9]), ...wrong("classSize", sizes)]);
  const plans = ["x", null, {}, [{ ...W[0], day: 6 }], [...W2, { ...W[0], minutes: 5 }], [null], Array(11).fill(W[0])];   // nie still leeren oder kürzen
  await post([...wrong("weekdays", [noTime, [{ ...W[0], time: "25:00" }], ...plans]), ...wrong("weekdays", plans, gs()), gym("powi", "9-K", { members: ["9A"] }), ...wrong("members", [undefined, [], "9A", ["8A", "EA", "9-K", 9]], gym("ethik", "9-K"))]);
  await post([gs({ weekdays: noTime }), gs({ grade: 5 }), gs({ classes: [] }), gs({ classes: ["d"] }), gs({ religion: false }), gs({ classSize: 61 })]);
  await rejects(c, 400, "bad_request", [...sizes.map((classSize) => [p, { classSize, weekdays: W2 }]), ...[p, m, g].flatMap((id) => plans.map((weekdays) => [id, { weekdays, classSize: 3 }])), [p, { members: ["8A"], classSize: 3 }], ...[[], ["9A"]].map((members) => [m, { members, weekdays: W2, classSize: 3 }]),
    ...[{ members: ["8A"] }, { grade: 7 }, { classes: [] }, { weekdays: noTime }].map((x) => [g, { ...x, classSize: 3 }]), [g, { classSize: 61, grade: 3 }]].map(([id, body]) => ["PATCH", "/courses/" + id, body]));
});

/* ---------- Anlegen (DM 3.6) ---------- */
test("Anlegen: Klasse, Q-Kurs, gemischter Kurs und Grundschulkurs bekommen genau eine erste Zeile im Stundenplan ab dem 1. August ihres Schuljahres, auch ohne Termine", async () => {
  const c = await ctx(), next = gym("powi", "9B", { schoolYear: "2027/28", weekdays: undefined, classSize: undefined });
  for (const [body, want] of [[gym("powi", "8A"), ["8A", ["8A"], "8A", null]], [next, ["9B", ["9B"], "9B", null]], [gym("powi", "Q2-GK"), ["Q12-GK", ["Q1-GK", "Q2-GK"], "Q1/Q2 GK", null]],
    [gym("ethik", "E-K", { members: ["EC", "EA", "EC"] }), ["E-K", ["E-K"], "Kurs E-Phase", ["EA", "EC"]]], [gs(), ["ID", ["ID"], "Religion · Jahrgang 2 (Klassen 2a, 2b)", null]]]) {
    const k = await make(c, body), id = (x) => (x === k.id ? "ID" : x), y = body.schoolYear || "2026/27", w = body.weekdays || [];
    assert.match(k.id, body.school === "gs" ? /^gs[0-9a-f]{8}$/ : /^gy[0-9a-f]{8}$/);
    assert.deepEqual([k.school, id(k.groupKey), k.klasses.map(id), k.label, k.members], [body.school, ...want]);
    assert.deepEqual([k.schoolYear, k.classSize, k.weekdays, k.times, k.counts, k.hasContent], [y, body.classSize ?? null, w, [{ from: y.slice(0, 4) + "-08-01", weekdays: w }], { units: 0, lessons: 0 }, false]);
    assert.deepEqual([await get(c, k.id), rows(c, "SELECT valid_from FROM course_times WHERE course_id=?", k.id).length], [k, 1]);
    if (k.gs) assert.equal((await ok(c, "GET", "/gs/courses/" + k.id)).course.id, k.id);   // derselbe Kurs auf der bisherigen Route
  }
  assert.deepEqual(await keys(c), ["ethik E-K 2026/27", "gs gs 2026/27", "powi 8A 2026/27", "powi 9B 2027/28", "powi Q12-GK 2026/27"]);
});
test("Gibt es den Eintrag schon: 409 exists mit der Kennung, der vorhandene bleibt; Q1 und Q2 sind ein Kurs; auch wer zugleich anlegt, trifft denselben Eintrag", async () => {
  const c = await ctx(), k = await make(c, gym("powi", "8A")), q = await make(c, gym("powi", "Q12-GK")), m = await make(c, kurs(["8A"]));
  for (const [body, id] of [[gym("powi", "8A"), k.id], ...["Q12-GK", "Q1-GK", "Q2-GK"].map((g) => [gym("powi", g), q.id]), [kurs(["8B"]), m.id]])
    assert.equal((await rejects(c, 409, "exists", [["POST", "/courses", { ...body, weekdays: W2, classSize: 3 }]])).courseId, id);
  for (const body of [gym("ethik", "8A"), gym("powi", "8A", { schoolYear: "2027/28" }), gym("powi", "Q12-LK"), gym("powi", "Q34-GK")]) await make(c, body);   // anderes Fach, Schuljahr oder anderer Kurs
  const [late, first] = await race(c, ["POST", "/courses", gym("powi", "9A", { weekdays: W2 })], ["POST", "/courses", gym("powi", "9A")]);
  assert.deepEqual([first.status, late.status, late.code, late.courseId, (await get(c, first.course.id)).weekdays], [200, 409, "exists", first.course.id, W]);
  // die alte Route ändert dann den eben angelegten – außer er hat schon Termine: Dann ändert sie nur „Stundenplan ändern“ (Umbau 3.H4, A7)
  for (const [klass, weekdays, status, want] of [["9B", [], 200, "2026-08-01 3/09:50"], ["9C", W, 409, "2026-08-01 1/08:00"]]) {
    const both = await race(c, ["PUT", "/course-settings", { subject: "powi", klass, weekdays: W2 }], ["POST", "/courses", gym("powi", klass, { weekdays })]);
    assert.deepEqual([both.map((r) => r.status), times(await get(c, both[1].course.id))], [[status, 200], [want]], klass);
  }
  assert.equal((await all(c)).length, 10);
});
test("Gemischter Kurs fürs neue Schuljahr: Er entsteht am 1. August nicht von selbst, und der des Vorjahres steht dem Anlegen nicht im Weg", async () => {
  const c = await ctx("2026-05-18"), old = await make(c, kurs(["8A", "8B"]));
  await nightly(c, "2026-08-01"); at("2026-11-10");
  assert.deepEqual(await keys(c), ["evrel 8-K 2025/26"]);
  const k = await make(c, kurs(["8C", "8D"], { weekdays: W2 }));
  assert.deepEqual([k.members, times(k), (await get(c, old.id)).members], [["8C", "8D"], ["2026-08-01 3/09:50"], ["8A", "8B"]]);
});
test("Anlegen nur im laufenden oder nächsten Schuljahr, an beiden Schulen; das neue beginnt am 1. August um 0 Uhr", async () => {
  const c = await ctx();
  for (const [day, time, g, now, next, wrong] of [["2027-07-31", "23:59", "9A", "2026/27", "2027/28", ["2025/26", "2028/29", "2026/28", "2026", "quatsch", {}]],
    ["2027-08-01", "00:00", "9B", "2027/28", "2028/29", ["2026/27", "2029/30"]]]) for (const body of [gym("powi", g), gs()]) {
    at(day, time);
    await rejects(c, 400, "bad_request", wrong.map((schoolYear) => ["POST", "/courses", { ...body, schoolYear }]));
    const made = [await make(c, body), await make(c, { ...body, schoolYear: next })].map((k) => k.schoolYear);
    assert.deepEqual([(await ok(c, "GET", "/courses")).schoolYear, ...made], [now, now, next], body.school + " " + day);
  }
});
test("Ob der Jahrgang unterrichtet wird, prüfen nur das Anlegen und die alten Routen: Vorhandene Einträge bleiben les-, änder- und löschbar", async () => {
  const c = await ctx(), list = [await make(c, kurs(["8A"], { weekdays: [] })), await make(c, gym("powi", "8A", { weekdays: [] }))];
  for (const s of ["powi", "evrel"]) await ok(c, "PUT", "/subjects/" + s, { grades: ["9", "Q"] });
  assert.deepEqual(await all(c), list);
  for (const k of list) {
    const { course } = await patch(c, k.id, { weekdays: W2, classSize: 20, ...(k.members ? { members: ["8A", "8B"] } : {}) });
    assert.deepEqual([course.weekdays, course.classSize, course.members, await get(c, k.id)], [W2, 20, k.members && ["8A", "8B"], course]);
    for (const l of ["/units", "/lessons"]) await ok(c, "GET", l + "?course=" + k.id);
    await rejects(c, 400, "bad_request", [["PUT", "/course-settings", { subject: k.subject, klass: k.groupKey, weekdays: W }], ["POST", "/courses", gym(k.subject, k.groupKey, { members: ["8A"], schoolYear: "2027/28" })]]);
    await ok(c, "DELETE", "/courses/" + k.id);
  }
});

/* ---------- Ändern (DM 4.1, 4.2) ---------- */
test("PATCH ändert nur die genannten Felder – Klasse, gemischter Kurs und Grundschulkurs (samt Schuljahr: Eintrag und Stundenplan ziehen mit)", async () => {
  const c = await ctx(), [m, m2] = [(await make(c, kurs(["8A"], { weekdays: [] }))).id, (await make(c, gym("powi", "8A", { weekdays: [] }))).id], g = (await make(c, gs({ weekdays: [] }))).id, plans = ["times", "weekdays"];
  for (const [id, body, want] of [[m, { classSize: 21 }, ["classSize"]], [m, { classSize: null }, ["classSize"]], [m, { weekdays: [] }, []], [m, { weekdays: W2 }, plans], [m, { members: ["8C", "8B"] }, ["members"]], [m, { weekdays: W2, classSize: 4 }, ["classSize"]],
    [m2, { classSize: 5, weekdays: W3 }, ["classSize", ...plans]], [m, {}, []], [g, { classSize: 7 }, ["classSize"]], [g, { weekdays: W2 }, plans], [g, { description: "Neu" }, ["gs"]], [g, { grade: 3 }, ["gs", "label"]],
    [g, { schoolYear: "2027/28" }, ["gs", "schoolYear", "times"]], [g, {}, []]]) {
    const old = await get(c, id), { course } = await patch(c, id, body);
    assert.deepEqual(Object.keys(course).filter((f) => f !== "updatedAt" && JSON.stringify(course[f]) !== JSON.stringify(old[f])).sort(), want, JSON.stringify(body));
    for (const f of ["classSize", "weekdays"]) if (f in body) assert.deepEqual(course[f], body[f]);
    assert.deepEqual(await get(c, id), course);
  }
  const k = await get(c, g);
  assert.deepEqual([(await get(c, m)).members, k.gs.schoolYear, k.gs.grade, k.gs.classes, k.gs.description, times(k)], [["8B", "8C"], "2027/28", 3, ["a", "b"], "Neu", ["2027-08-01 3/09:50"]]);
});
test("Eintrag, Stundenplan, Spiegel und die Angabe der Schule stehen in einem Batch: Scheitert eines davon, ist nichts angelegt, geändert oder gelöscht", async () => {
  const c = await ctx(), k = (await make(c, gym("powi", "8A", { weekdays: [] }))).id, g = (await make(c, gs({ weekdays: [] }))).id, paths = ["/courses/" + k, "/courses/" + g, "/gs/courses/" + g];
  for (const t of ["course_times", "course_settings", "school_weeks"]) for (const call of saving(k, g, { weekdays: AB, classSize: 3, schoolWeek: { monday: "2026-11-09", week: "A" } })) await breaks(c, "INSERT ON " + t, ...call);
  for (const path of paths.slice(1)) await breaks(c, "UPDATE OF school_year ON courses", "PATCH", path, { schoolYear: "2027/28" });
  for (const t of ["course_times", "course_settings"]) for (const path of paths) await breaks(c, "DELETE ON " + t, "DELETE", path);
});
test("Hatte eine Klasse je Termine, ändert sie nur noch „Stundenplan ändern“ (3.H4, A7): 409 timetable auf beiden Wegen, auch für eine geplante Zeile; Unverändertes und die Schülerzahl gehen durch", async () => {
  for (const [g, day, eve] of [["8A", "2027-01-13", "2027-01-12"], ["Q12-LK", "2027-02-01", "2027-01-31"]]) {
    const c = await ctx(), id = (await make(c, gym("powi", g))).id, one = (await make(c, gym("ethik", g, { weekdays: [] }))).id, half = (date) => (g === "8A" ? g : date < "2027-02-01" ? "Q1-LK" : "Q2-LK"), want = ["2026-08-01 1/08:00", day + " 3/09:50"];
    addRow(c, id, day, W2);
    let size = 10;
    for (const [date, time, now, later] of [[eve, "23:59", W, W2], [day, "00:00", W2, W]]) {
      at(date, time);
      assert.deepEqual((await get(c, id)).weekdays, now, g + " " + date);
      const old = (weekdays) => ["PUT", "/course-settings", { subject: "powi", klass: half(date), weekdays, classSize: 3 }];
      const r = await rejects(c, 409, "timetable", [W3, later, []].flatMap((weekdays) => [["PATCH", "/courses/" + id, { weekdays, classSize: 3 }], old(weekdays)]));
      assert.match(r.error, /in den Einstellungen mit „Stundenplan ändern“/);
      const k = (await patch(c, id, { weekdays: now, classSize: ++size })).course;
      assert.deepEqual([times(k), k.weekdays, k.classSize, k.updatedAt], [want, now, size, clock], g + " " + date);
      await ok(c, "PUT", "/course-settings", { ...old(now)[2], classSize: ++size });
      assert.deepEqual([times(await get(c, id)), (await get(c, id)).classSize], [want, size], g + " " + date + ", alte Route");
    }
    assert.deepEqual(times((await patch(c, one, { weekdays: W3 })).course), ["2026-08-01 5/11:35"], g + ": Wer noch nie Termine hatte, bekommt sie hier weiter direkt");
    await rejects(c, 409, "timetable", [["PATCH", "/courses/" + one, { weekdays: W }]]);
    // herausgenommen (spätere leere Zeile) heißt: Sie hatte welche – der Rückweg ist „Stundenplan ändern“
    addRow(c, one, day, []);
    await rejects(c, 409, "timetable", [["PATCH", "/courses/" + one, { weekdays: W }]]);
    assert.equal((await patch(c, one, { weekdays: [], classSize: 9 })).course.classSize, 9);
  }
});
test("Am Gymnasium braucht ein neuer oder geänderter Termin seinen Beginn (DM 4.1); ein älterer ohne lässt sich weiter speichern, und die bisherige Route nimmt ihn weiter an", async () => {
  const c = await ctx(), id = (await make(c, gym("powi", "8A", { weekdays: [] }))).id, none = (await make(c, gym("powi", "9A", { weekdays: [] }))).id, old = { day: 2, minutes: 45, time: null }, no = (k, ...weekdays) => ["PATCH", "/courses/" + k, { weekdays, classSize: 3 }];
  await ok(c, "PUT", "/course-settings", { subject: "powi", klass: "8A", weekdays: [old, ...W2], classSize: 24 });
  assert.deepEqual((await patch(c, id, { weekdays: [old, ...W2], classSize: 25 })).course.weekdays, [old, ...W2]);
  for (const [n, call] of [[2, no(id, old, { ...old, day: 5 })], [1, no(id, { ...old, minutes: 90 }, ...W2)], [2, no(id, old, { day: 3, minutes: 90 })], [3, no(id, old, ...W2, { ...old, day: 1 })], [1, no(none, old)], [2, no(none, ...W2, old)]])
    assert.match((await rejects(c, 400, "bad_request", [call])).error, new RegExp("^Termin " + n + ": Bitte den Beginn eintragen"), JSON.stringify(call[2]));
  assert.deepEqual((await patch(c, id, { classSize: 26 })).course.weekdays, [old, ...W2]);   // ohne Stundenplan in der Anfrage wird nichts geprüft
  await rejects(c, 400, "bad_request", [["POST", "/courses", gym("powi", "8B", { weekdays: [old] })]]);
});
test("Vergangenes und kommendes Schuljahr: Statt heute zählt der 31. Juli bzw. der 1. August des Eintrags; am Gymnasium bleibt ein vergangener Stundenplan, wie er war", async () => {
  const c = await ctx("2026-05-18"), next = (await make(c, gym("powi", "8A", { schoolYear: "2026/27", weekdays: W2 }))).id, old = (await make(c, gym("powi", "8A"))).id, oldGs = (await make(c, gs())).id;
  const [next2, old2, oldGs2] = [(await make(c, gym("powi", "9A", { schoolYear: "2026/27", weekdays: [] }))).id, (await make(c, gym("powi", "9A", { weekdays: [] }))).id, (await make(c, gs({ grade: 3, weekdays: [] }))).id];
  addRow(c, next, "2027-02-02", W3); addRow(c, old, "2026-02-02", W3); addRow(c, oldGs, "2026-02-02", W3);
  assert.deepEqual([(await get(c, next)).weekdays, times((await patch(c, next2, { weekdays: W })).course)], [W2, ["2026-08-01 1/08:00"]]);
  await rejects(c, 409, "timetable", [["PATCH", "/courses/" + next, { weekdays: W3 }]]);
  at("2026-11-10");
  assert.deepEqual([(await get(c, old)).weekdays, (await get(c, oldGs)).weekdays], [W3, W3]);
  await rejects(c, 400, "bad_request", [old, old2].map((id) => ["PATCH", "/courses/" + id, { weekdays: W2, classSize: 3 }]));
  await rejects(c, 409, "timetable", [["PATCH", "/courses/" + oldGs, { weekdays: W2, classSize: 3 }]]);
  assert.deepEqual(times((await patch(c, oldGs2, { weekdays: W2 })).course), ["2025-08-01 3/09:50"]);
});
test("A-/B-Termine ohne Angabe der Schule: Jede Route, die einen Stundenplan speichert, lehnt mit verständlicher Meldung ab und speichert nichts", async () => {
  const c = await ctx(), ids = [(await make(c, gym("powi", "8A"))).id, (await make(c, gs())).id], wrong = { monday: "2026-11-09", week: "C" };
  const r = await rejects(c, 400, "weeks_missing", [...saving(...ids, { weekdays: AB, classSize: 3 }), ...saving(...ids, { weekdays: AB, schoolWeek: wrong })]);
  assert.match(r.error, /welche Woche eine A-Woche ist/);
});
test("A-/B-Termine mit der Angabe in derselben Anfrage: angenommen, je Schule einmal; eine zweite Angabe ändert die erste nicht", async () => {
  const c = await ctx(), week = (monday, w) => ({ weekdays: AB, schoolWeek: { monday, week: w } }), first = { monday: "2026-11-09", week: "A" };
  const r = await ok(c, "POST", "/courses", gym("powi", "8A", week("2026-11-11", "A")));   // ein Mittwoch: gemeint ist seine Woche
  assert.deepEqual([r.course.weekdays, r.weeks], [AB, { gym: [first], gs: [] }]);
  assert.deepEqual((await patch(c, r.course.id, week("2026-11-09", "B"))).weeks.gym, [first]);
  await make(c, gym("powi", "9A", { weekdays: AB }));   // am Gymnasium ist es jetzt bekannt, an der Grundschule nicht
  await rejects(c, 400, "weeks_missing", [["POST", "/courses", gs({ weekdays: AB })]]);
  await make(c, gs(week("2026-11-16", "B"))); await ok(c, "PUT", "/course-settings", { subject: "powi", klass: "9B", ...week("2026-11-16", "B") });
  assert.deepEqual((await ok(c, "GET", "/courses")).weeks, { gym: [first], gs: [{ monday: "2026-11-16", week: "B" }] });
});

/* ---------- Listen und bisherige Routen (DM 3.3, 12) ---------- */
test("?course= liefert Einheiten und Sitzungen genau dieses Eintrags, in der Q-Phase beider Halbjahre; Fach und Klasse allein filtern nie nach dem Schuljahr", async () => {
  const c = await ctx();
  for (const [klass, day] of [["Q1-GK", "2025-10-06"], ["Q1-GK", "2026-10-05"], ["Q2-GK", "2027-03-01"], ["Q1-LK", "2026-10-06"]]) add(c, day, { subject: "powi", klass });
  const g = (await make(c, gs())).id, empty = (await make(c, gym("powi", "8A"))).id, list = await all(c), q = (y) => list.find((x) => x.groupKey === "Q12-GK" && x.schoolYear === y).id;
  lesson(c, "2026-11-16", { subject: "gs", klass: g, course_id: g });
  const found = async (x) => [(await ok(c, "GET", "/units?" + x)).units.map((u) => u.klass + " " + u.params.start).sort(), (await ok(c, "GET", "/lessons?" + x)).lessons.map((l) => l.klass + " " + l.date).sort()];
  assert.deepEqual(await found("course=" + q("2026/27")), [["Q1-GK 2026-10-05", "Q2-GK 2027-03-01"], ["Q1-GK 2026-10-05", "Q1-GK 2026-10-05", "Q2-GK 2027-03-01", "Q2-GK 2027-03-01"]]);
  assert.deepEqual(await found("course=" + q("2025/26")), [["Q1-GK 2025-10-06"], ["Q1-GK 2025-10-06", "Q1-GK 2025-10-06"]]);
  assert.deepEqual([await found("course=" + g), await found("course=" + empty)], [[[], [g + " 2026-11-16"]], [[], []]]);
  assert.deepEqual((await found("subject=powi&klass=Q1-GK")).map((x) => x.length), [2, 4]);
});
test("Sind nur Fach und Klasse bekannt, gilt der Eintrag des laufenden Schuljahres, sonst der nächste kommende, sonst der jüngste vergangene", async () => {
  const c = await ctx();
  for (const [day, w] of [["2023-11-10", W], ["2024-11-10", W2], ["2028-11-10", W3], ["2027-11-10", W], ["2026-11-10", W2]]) {   // am 10.11.2026 geht jeder neue den vorigen vor
    at(day); await make(c, gym("powi", "8A", { weekdays: w })); at("2026-11-10");
    assert.deepEqual((await read(c, "8A")).weekdays, w, day);
  }
});
test("Alte Route /course-settings schreibt in den Eintrag von heute, am Gymnasium nie in einen vergangenen; Q1 und Q2 behalten in ihrem gemeinsamen Eintrag je ihren Stundenplan", async () => {
  const c = await ctx("2025-05-12"), save = (klass, weekdays) => ok(c, "PUT", "/course-settings", { subject: "powi", klass, weekdays, classSize: 20 });
  await save("8A", [{ ...W[0], time: null }]);   // ohne Beginn nimmt sie Termine am Gymnasium weiter an
  at("2026-11-10");
  const [old] = await all(c), next = await make(c, gym("powi", "9A", { schoolYear: "2027/28", weekdays: [], classSize: null }));
  assert.deepEqual([old.schoolYear, old.weekdays[0].time, await read(c, "8B"), await read(c, "9A")], ["2024/25", null, null, null]);   // ohne Eintrag wie ohne Stundenplan und Schülerzahl: nichts
  await save("8A", W2); await save("9A", W3);
  assert.deepEqual([await keys(c), await get(c, old.id), times(await get(c, next.id))], [["powi 8A 2024/25", "powi 8A 2026/27", "powi 9A 2027/28"], old, ["2027-08-01 5/11:35"]]);
  const now = async (first, second) => [first, second, first.replace("1", "12").replace("3", "34")].map(async (x, i) => (i < 2 ? ((await read(c, x)) || {}).weekdays : (await keys(c)).filter((k) => k.includes(x))));
  // Das zweite Halbjahr bekommt eine eigene Zeile, das erste gilt weiter, außer es ist schon vorbei – je Kurs, der noch keine Termine hatte
  for (const [day, first, second, klass, w, want] of [["2026-11-10", "Q1-GK", "Q2-GK", "Q2-GK", W2, [[], W2]], ["2026-11-10", "Q1-LK", "Q2-LK", "Q1-LK", W3, [W3, W3]], ["2027-02-10", "Q3-GK", "Q4-GK", "Q3-GK", W3, [W3, []]], ["2027-02-10", "Q3-LK", "Q4-LK", "Q4-LK", W, [[], W]]]) {
    at(day); await save(klass, w);
    const entry = ["powi " + first.replace("1", "12").replace("3", "34") + " 2026/27"], same = async (what) => assert.deepEqual(await Promise.all(await now(first, second)), [...want, entry], day + " " + klass + what);
    await same("");
    for (const later of [day, "2027-02-10"]) {   // danach ändert ihn nur noch „Stundenplan ändern“ (Umbau 3.H4, A7); was heute im Halbjahr gilt, lässt sich weiter mitschicken
      at(later);
      await rejects(c, 409, "timetable", [first, second].map((k) => ["PUT", "/course-settings", { subject: "powi", klass: k, weekdays: [...W, ...W2], classSize: 3 }]));
      await save(first, want[0]); await save(second, want[1]);
      await same(", noch einmal am " + later);
    }
  }
});
test("Alte Routen der Grundschule schreiben Eintrag und Stundenplan mit: Anlegen, Schuljahr ändern, Löschen; ohne Stundenplan eine leere Liste", async () => {
  const c = await ctx(), settings = async () => (await ok(c, "GET", "/gs/courses")).courses[0].settings;
  const id = (await ok(c, "POST", "/gs/courses", gs({ weekdays: [], classSize: null, schoolYear: "2025/26" }))).course.id;
  assert.deepEqual([await keys(c), (await settings()).weekdays, (await settings()).classSize], [["gs gs 2025/26"], [], null]);
  await ok(c, "PUT", "/course-settings", { subject: "gs", klass: id, weekdays: W2, classSize: 12 });   // in der Grundschule auch im vergangenen Schuljahr
  assert.deepEqual([(await settings()).weekdays, times(await get(c, id))], [W2, ["2025-08-01 3/09:50"]]);
  await ok(c, "PATCH", "/gs/courses/" + id, { schoolYear: "2026/27" });
  assert.deepEqual([await keys(c), times(await get(c, id)), (await get(c, id)).classSize], [["gs gs 2026/27"], ["2026-08-01 3/09:50"], 12]);
  await ok(c, "DELETE", "/gs/courses/" + id);
  assert.deepEqual([await all(c), rows(c, "SELECT * FROM course_times"), mirror(c)], [[], [], {}]);
});

/* ---------- Klassen in einen Kurs zusammenlegen (DM 3.5, Kriterien 4 und 8) ---------- */
/* wo Einheiten und Sitzungen liegen, z. B. {"evrel 8A in 8A 2025/26": 3} */
const where = (c) => Object.fromEntries(rows(c, "SELECT x.subject || ' ' || x.klass || ' in ' || c.group_key || ' ' || c.school_year AS k, COUNT(*) AS n FROM (SELECT subject, klass, course_id FROM units " +
  "UNION ALL SELECT subject, klass, course_id FROM lessons) x LEFT JOIN courses c ON c.id=x.course_id GROUP BY 1 ORDER BY 1").map((r) => [r.k, r.n]));
/* Einheiten, Sitzungen, Einträge und Stundenpläne, die das Zusammenlegen im Schuljahr y nicht anfassen darf */
const others = (c, y) => JSON.stringify(["SELECT * FROM units", "SELECT * FROM lessons", "SELECT id AS course_id, * FROM courses", "SELECT * FROM course_times"].map((sql) => rows(c, "SELECT x.* FROM (" + sql +
  ") x JOIN courses c ON c.id=x.course_id WHERE (c.school_year<>? OR c.subject<>'evrel') AND c.group_key<>'8-K' ORDER BY 1, 2", y)));
test("Zusammenlegen ändert nur das Schuljahr des Eintrags: Einheiten und (auch lose) Sitzungen ziehen um, leere Klasseneinträge samt Stundenplan verschwinden", async () => {
  for (const way of ["PATCH", "PUT", "POST"]) {
    const c = await threeYears(), members = ["8B", "8A"], id = way === "PATCH" ? (await make(c, kurs(["8C"]))).id : null, rest = others(c, "2026/27");
    lesson(c, "2026-12-07", { klass: "8A" });   // hat noch keinen Eintrag und zieht trotzdem mit
    const { moved } = way === "PATCH" ? await patch(c, id, { members }) : way === "PUT" ? await setClasses(c, members) : await ok(c, "POST", "/courses", kurs(members)), k = (await all(c)).find((x) => x.groupKey === "8-K");
    assert.deepEqual([moved, k.members, k.counts, k.schoolYear, await listed(c)], [{ lessons: 5, units: 2 }, ["8A", "8B"], { units: 2, lessons: 5 }, "2026/27", { 8: ["8A", "8B"] }], way);
    const want = { "ethik 8A in 8A 2026/27": 3, "evrel 8-K in 8-K 2026/27": 7, "evrel 8A in 8A 2025/26": 3, "evrel 8A in 8A 2027/28": 3, "evrel 8B in 8B 2025/26": 3, "evrel 8B in 8B 2027/28": 3 };
    assert.deepEqual([where(c), others(c, "2026/27") === rest, (await keys(c)).map((x) => x.replace(/(\S+) (\S+) /, "$1 $2 in $2 ")), rows(c, "SELECT * FROM course_times").length], [want, true, Object.keys(want), 6], way);
    assert.deepEqual([(await patch(c, k.id, { members })).moved, where(c)], [{ lessons: 0, units: 0 }, want], way + ": ein zweites Mal zieht nichts um");
  }
});
test("Zusammenlegen in einem vergangenen oder kommenden Schuljahr lässt das laufende in Ruhe: Nichts zieht dort um, und kein anderer Eintrag entsteht", async () => {
  for (const [year, day] of [["2025/26", "2026-05-18"], ["2027/28", "2026-11-10"]]) {
    const c = await threeYears(), courses = async () => (await keys(c)).filter((x) => x.includes("8-K"));
    at(day);
    const { id } = await make(c, kurs(["8C"], { schoolYear: year, weekdays: W3 })), rest = others(c, year);
    at("2026-11-10");
    assert.deepEqual((await patch(c, id, { members: ["8A", "8B"] })).moved, { lessons: 4, units: 2 }, year);
    assert.deepEqual([where(c)["evrel 8-K in 8-K " + year], where(c)["evrel 8A in 8A 2026/27"], others(c, year) === rest, await courses()], [6, 3, true, ["evrel 8-K " + year]], year);
    if (year === "2025/26") continue;
    await setClasses(c, ["8A", "8B", "8D"]);   // auch für die alte Route ist der kommende der Eintrag von heute, solange es keinen des laufenden gibt
    assert.deepEqual([await courses(), (await get(c, id)).members], [["evrel 8-K 2027/28"], ["8A", "8B", "8D"]]);
  }
});
test("Alte Route, Kurs nur aus dem Vorjahr: Es entsteht der Eintrag des laufenden Schuljahres, der vergangene behält Klassen und Einheiten; ein falscher Jahrgang verwirft alles", async () => {
  const c = await ctx("2026-05-18"), old = await make(c, kurs(["8A", "8B"]));
  unit(c, "2026-05-04", { klass: "8-K", course_id: old.id });
  at("2026-11-10");
  await setClasses(c, ["8C"], { rules: "Regel" });
  assert.deepEqual((await all(c)).map((x) => [x.schoolYear, x.members, x.counts.units]), [["2025/26", ["8A", "8B"], 1], ["2026/27", ["8C"], 0]]);
  await rejects(c, 400, "bad_request", [{ 8: ["8A"], 9: [] }, { 8: ["8A"], Q: ["8A"] }, { 8: "8A" }].map((courses) => ["PUT", "/subjects/evrel", { rules: "neu", courses }]));
});
test("Alte Route am 1. August, noch vor dem nächtlichen Lauf: Gespeichert wird nur der genannte Kurs – die anderen stehen danach mit den Klassen des neuen Schuljahres in den Fach-Einstellungen, und ihr Eintrag bleibt", async () => {
  const c = await ctx("2027-06-15"), nine = async () => Object.fromEntries((await all(c)).filter((x) => x.groupKey === "9-K").map((x) => [x.schoolYear, x.members]));
  for (const [groupKey, schoolYear, members] of [["8-K", "2026/27", ["8A", "8B"]], ["9-K", "2026/27", ["9A", "9B"]], ["9-K", "2027/28", ["9C", "9D"]]]) await make(c, gym("evrel", groupKey, { schoolYear, members }));
  assert.deepEqual(await listed(c), { 8: ["8A", "8B"], 9: ["9A", "9B"] });
  at("2027-08-01", "00:30");
  await setClasses(c, ["8C"]);
  assert.deepEqual(await listed(c), { 8: ["8C"], 9: ["9C", "9D"] });
  await nightly(c, "2027-08-02");
  assert.deepEqual(await nine(), { "2026/27": ["9A", "9B"], "2027/28": ["9C", "9D"] });
});
test("Ohne eigenen Stundenplan übernimmt der Kurs den der ersten Klasse, die einen hat, samt ihrer Schülerzahl, wenn er keine hat; mit eigenem bleibt er, wie er ist (DM 3.5)", async () => {
  for (const [weekdays, classSize, want] of [[[], null, "3/09:50 21"], [W3, null, "5/11:35 null"], [[], 9, "3/09:50 9"]]) for (const way of ["PATCH", "PUT", "POST"]) {
    const c = await ctx(), members = ["8C", "8B", "8A"];
    for (const [g, w, n] of [["8A", [], null], ["8B", W2, 21], ["8C", W, 22]]) await make(c, gym("evrel", g, { weekdays: w, classSize: n }));   // die 8A hat selbst noch nichts
    const id = way === "POST" ? null : (await make(c, kurs(["8D"], { weekdays, classSize }))).id;
    if (way === "PATCH") await patch(c, id, { members }); else if (way === "PUT") await setClasses(c, members); else await make(c, kurs(members, { weekdays, classSize }));
    assert.deepEqual([(await all(c)).map((k) => plan(k.weekdays) + " " + k.classSize), rows(c, "SELECT * FROM course_times").length, mirror(c)], [[want], 1, { "evrel 8-K": want }], way);
  }
  // die erste Klasse hat nur eine Schülerzahl: Der Stundenplan der zweiten zählt mit deren Zahl; hat keine einen Stundenplan, die erste Schülerzahl
  for (const [b, want] of [[W2, "3/09:50 21"], [[], " 20"]]) {
    const c = await ctx(); for (const [g, w, n] of [["8A", [], 20], ["8B", b, 21]]) await make(c, gym("evrel", g, { weekdays: w, classSize: n }));
    await make(c, kurs(["8A", "8B"], { weekdays: [], classSize: null })); assert.deepEqual((await all(c)).map((k) => plan(k.weekdays) + " " + k.classSize), [want]);
  }
});
test("Zusammenlegen ist ganz oder gar nicht gespeichert: Scheitert der Batch an irgendeiner Stelle, steht alles wie vorher – auch bei zwei Kursen in einer Anfrage", async () => {
  const spots = ["UPDATE OF klass ON units", "UPDATE OF klass ON lessons", "DELETE ON courses", "DELETE ON course_times", "INSERT ON course_settings"];
  for (const way of ["PATCH", "PUT", "POST"]) for (const event of way === "PUT" ? [...spots, "INSERT ON courses WHEN NEW.group_key='E-K'"] : spots) {
    const c = await threeYears(), members = ["8A", "8B"], path = way === "PATCH" ? "/courses/" + (await make(c, kurs(["8C"], { weekdays: [], classSize: null }))).id : way === "PUT" ? "/subjects/evrel" : "/courses";
    await breaks(c, event, way, path, { PATCH: { members, classSize: 3 }, PUT: { rules: "neu", courses: { 8: members, E: ["EA"] } }, POST: kurs(members) }[way]);
  }
});
test("Die Klassen eines gemischten Kurses kommen aus seinem Eintrag: Zwei Schuljahre haben verschiedene; nennt er keine, gelten die Fach-Einstellungen", async () => {
  const c = await ctx("2026-05-18"), old = (await make(c, kurs(["8A", "8B"]))).id, next = (await make(c, kurs(["8C"], { schoolYear: "2026/27" }))).id;
  const l1 = lesson(c, "2026-05-11", { klass: "8-K", course_id: old }), l2 = lesson(c, "2026-11-09", { klass: "8-K", course_id: next });
  const seen = async () => [(await get(c, old)).members, (await get(c, next)).members, (await ok(c, "GET", "/lessons/" + l1)).courseMembers, (await ok(c, "GET", "/lessons/" + l2)).courseMembers];
  for (const day of ["2026-05-18", "2026-11-10"]) { at(day); assert.deepEqual(await seen(), [["8A", "8B"], ["8C"], ["8A", "8B"], ["8C"]], day); }
  await patch(c, next, { members: ["8D"] });
  assert.deepEqual([await seen(), await listed(c)], [[["8A", "8B"], ["8D"], ["8A", "8B"], ["8D"]], { 8: ["8D"] }]);
  await patch(c, old, { members: ["8A"] });   // in den Fach-Einstellungen stehen weiter die Klassen des Eintrags von heute
  assert.deepEqual([await seen(), await listed(c)], [[["8A"], ["8D"], ["8A"], ["8D"]], { 8: ["8D"] }]);
  c.db.raw.prepare("UPDATE courses SET members=NULL WHERE id=?").run(old);
  assert.deepEqual(await seen(), [["8D"], ["8D"], ["8D"], ["8D"]]);
});

/* ---------- Löschen (DM 3.6, E47, Kriterium 27) ---------- */
const KINDS = { Klasse: [gym("powi", "8A"), "8A"], "Q-Kurs": [gym("powi", "Q34-LK"), "Q4-LK"], "gemischter Kurs": [gym("ethik", "E-K", { members: ["EA", "EB"] }), "E-K"], Grundschulkurs: [gs(), null] };
test("Löschen nur ohne Einheiten und Sitzungen, sonst 409 has_content: Eine Einheit, eine lose Sitzung oder ein Ausfall-Eintrag genügt", async () => {
  for (const [name, [body, klass]] of Object.entries(KINDS)) for (const [what, put] of [["Einheit", unit], ["lose Sitzung", lesson], ["Ausfall-Eintrag", (c, day, o) => lesson(c, day, { ...o, cancelled: 1 })]]) {
    const c = await ctx(), k = await make(c, body), path = "/courses/" + k.id;
    put(c, "2026-11-16", { subject: k.subject, klass: klass || k.id, course_id: k.id });
    await rejects(c, 409, "has_content", [["DELETE", path]]);
    assert.equal((await get(c, k.id)).hasContent, true, name + ": " + what);
    c.db.raw.exec("DELETE FROM units; DELETE FROM lessons");
    assert.deepEqual([(await get(c, k.id)).hasContent, (await api(c, "DELETE", path)).status, (await api(c, "DELETE", path)).status], [false, 200, 404], name + ": " + what);
  }
});
test("Mit dem Eintrag gehen Stundenplan und Spiegel; gibt es einen anderen derselben Lerngruppe, folgt der Spiegel diesem – seine Einheiten hindern nicht", async () => {
  for (const [name, [body, klass]] of Object.entries(KINDS).filter(([k]) => k !== "Grundschulkurs")) {
    const c = await ctx("2026-05-18"), old = await make(c, { ...body, classSize: 11 }), k = await make(c, { ...body, schoolYear: "2026/27", weekdays: W2, classSize: 22, ...(body.members ? { members: ["EC"] } : {}) });
    unit(c, "2026-03-02", { subject: body.subject, klass, course_id: old.id }); addRow(c, k.id, "2027-03-01", W3);
    at("2026-11-10");
    await ok(c, "DELETE", "/courses/" + k.id);
    assert.deepEqual([(await all(c)).map((x) => x.id), rows(c, "SELECT course_id FROM course_times")], [[old.id], [{ course_id: old.id }]], name);
    assert.deepEqual([mirror(c), body.members && (await listed(c, "ethik"))], [Object.fromEntries(old.klasses.map((x) => [body.subject + " " + x, "1/08:00 11"])), body.members && { E: ["EA", "EB"] }], name);
  }
});
test("Nach dem Löschen taucht die Klasse nicht wieder auf: nicht nach dem nächtlichen Lauf am nächsten Tag, nicht am 1. August, nicht nach einem Neustart", async () => {
  for (const [name, [body]] of Object.entries(KINDS)) for (const old of [false, true]) {
    const c = await ctx(), restart = () => { c.env.DB = { ...c.db }; };   // neuer Prozess: Die Zuordnung alter Daten läuft bei der ersten Anfrage noch einmal
    await make(c, body);
    if (old) { c.db.raw.exec("DELETE FROM courses; DELETE FROM course_times; UPDATE course_settings SET mirror_at=NULL"); restart(); }   // Bestand vor dem Umbau: Kurseinstellungen ohne Eintrag
    const [k] = await all(c);
    assert.deepEqual([k.groupKey === body.groupKey || k.school === "gs", k.weekdays, k.classSize], [true, W, body.classSize], name);
    await nightly(c, "2026-11-11");
    await ok(c, "DELETE", "/courses/" + k.id);
    for (const day of ["2026-11-12", "2026-11-13", "2027-08-01"]) { await nightly(c, day); assert.deepEqual([await all(c), mirror(c)], [[], {}], name + " " + day); }
    restart();
    assert.deepEqual([await all(c), rows(c, "SELECT * FROM course_times")], [[], []], name);
  }
});
test("Ein gelöschter gemischter Kurs kommt nachts auch dann nicht wieder, wenn es ihn im Vorjahr gab", async () => {
  const c = await ctx("2026-05-18"), rest = ["evrel 8-K 2025/26"];
  await make(c, kurs(["8A", "8B"]));
  const k = await make(c, kurs(["8C"], { schoolYear: "2026/27" }));
  at("2026-11-10");
  await ok(c, "DELETE", "/courses/" + k.id);
  assert.deepEqual(await keys(c), rest);
  await nightly(c, "2026-11-11");
  assert.deepEqual(await keys(c), rest);
});
test("Eine Klasse, die einen gemischten Kurs verlassen hat, taucht nicht von selbst wieder auf – auch nicht mit Kurseinstellungen von früher oder nach dem Löschen des Kurses", async () => {
  for (const [way, old] of [["PATCH", true], ["PATCH", false], ["PUT", true], ["PUT", false], ["DELETE", true]]) {
    const c = old ? await ctx() : await threeYears(), sql = "INSERT INTO course_settings(subject, klass, weekdays, class_size, updated_at) VALUES('evrel', ?, ?, 20, ?)";
    if (old) {   // Bestand vor dem Umbau: Kurs und Klassen haben Kurseinstellungen, aber keinen Eintrag
      await setSetting(c.db, "subjects", { evrel: { courses: { 8: ["8A", "8B"] } } });
      for (const klass of ["8A", "8B", "8-K"]) c.db.raw.prepare(sql).run(klass, JSON.stringify(W), clock - 864e5);
    } else await setClasses(c, ["8A", "8B"]);
    const now = async () => (await all(c)).filter((x) => x.subject === "evrel" && x.schoolYear === "2026/27").map((x) => [x.groupKey, x.members, x.counts]);
    const [[, , counts]] = await now(), { id } = (await all(c)).find((x) => x.members);
    assert.deepEqual(await now(), [["8-K", ["8A", "8B"], counts]], way);
    if (way === "PUT") await setClasses(c, ["8A"]); else await ok(c, way, "/courses/" + id, way === "PATCH" ? { members: ["8A"] } : undefined);
    lesson(c, "2026-12-01", { subject: "powi", klass: "10A" });   // daran zeigt sich, dass der nächtliche Lauf zugeordnet hat
    for (const day of ["2026-11-11", "2026-11-12"]) {
      await nightly(c, day);
      assert.deepEqual([rows(c, "SELECT id FROM lessons WHERE course_id IS NULL"), await now()], [[], way === "DELETE" ? [] : [["8-K", ["8A"], counts]]], way + " " + day);
    }
  }
});
