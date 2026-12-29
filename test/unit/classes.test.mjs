// Umbau 3.H2, Teil A (docs/umbau/pakete/3-H2.md: A3, A4, Kriterien 2 und 4; docs/umbau/DATENMODELL.md 3.2, 3.3 und 10): Alte Einheiten, Sitzungen und Kurseinstellungen
// bekommen ihre Klasse je Schuljahr – Regel für Regel, mehrfach und gleichzeitig ausgeführt, mit über 3 000 Sitzungen und bei einem Fehler. Dazu die SQL-Fassungen von
// Lerngruppe und „Eintrag von heute“ gegen ihre JavaScript-Gegenstücke. Klassen, Zeiten und Titel sind erfunden.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs"), { SCHEMA, COLUMNS } = await import("../../worker/db.js"), { sha256Hex } = await import("../../worker/lib.js");
const K = await import("../../worker/classes.js"), S = await import("../../public/shared.js"), TR = await import("../../worker/trash.js"), worker = (await import("../../worker/index.js")).default;

// feste Uhr: Dienstag, 29.12.2026, 10:00 in Berlin – Schuljahr 2026/27, erstes Halbjahr
const T = (iso) => Date.parse(iso), NOW = T("2026-12-29T09:00:00Z"), HERBST = T("2026-09-10T10:00:00Z"), MAERZ = T("2026-03-02T10:00:00Z"), H = 3600e3, echteUhr = Date.now;
Date.now = () => NOW;
test.after(() => { Date.now = echteUhr; });

/* ---------- Testdaten: Zeilen, wie sie der vorige Stand hinterlässt (ohne course_id und mirror_at) ---------- */
let nr = 0;
const neu = () => fakeCtx().db, hex = () => (++nr).toString(16).padStart(16, "0"), zeilen = (db, sql, ...a) => db.raw.prepare(sql).all(...a).map((r) => ({ ...r }));
const ein = (db, t, o) => { const k = Object.keys(o); db.raw.prepare("INSERT INTO " + t + "(" + k + ") VALUES(" + k.map(() => "?") + ")").run(...Object.values(o)); return o.id; };
const einheit = (db, subject, klass, { start = null, weekdays = [], ...rest } = {}) => ein(db, "units", { id: hex(), subject, klass, title: "Wahl im Dorf",
  params: JSON.stringify({ start, weekdays }), version: 3, source: "claude", created_at: ++nr, updated_at: 7, ...rest });
const sitzung = (db, subject, klass, lesson_date, rest = {}) => ein(db, "lessons", { id: hex(), subject, klass, title: "Wahl im Dorf", lesson_date, code: "C" + nr,
  portal_source: "claude", created_at: 1, updated_at: 8, ...rest });
const gsKurs = (db, id, school_year) => ein(db, "gs_courses", { id, grade: 2, classes: '["a"]', school_year, created_at: 1, updated_at: 1 });
const einst = (db, subject, klass, weekdays, class_size = null, updated_at = HERBST, mirror_at = null) =>
  ein(db, "course_settings", { subject, klass, weekdays: JSON.stringify(weekdays), class_size, updated_at, mirror_at });
const faecher = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).map(([s, courses]) => [s, { courses }]))), kursklassen = (db, o) => ein(db, "settings", { key: "subjects", value: faecher(o) });
const eintrag = (db, id, subject, group_key, school_year, weekdays = [], class_size = null) => {
  if (weekdays) ein(db, "course_times", { course_id: id, valid_from: school_year.slice(0, 4) + "-08-01", weekdays: JSON.stringify(weekdays), created_at: 1, updated_at: 1 });
  return ein(db, "courses", { id, subject, group_key, school_year, class_size, created_at: 1, updated_at: 1 });
};
const termin = (day, time = "08:00", minutes = 45) => ({ day, minutes, time }), mo = termin(1), di = termin(2, "09:50", 90), mi = termin(3), don = termin(4, "11:35"), fr = termin(5);

/* ---------- Lesen und vergleichen ---------- */
const NAME = "subject || ' ' || group_key || ' ' || school_year", ALLE = "(SELECT id, course_id, subject, klass FROM units UNION ALL SELECT id, course_id, subject, klass FROM lessons)";
/* Einträge lesbar: {"powi 8A 2026/27": {"2026-08-01": [Termine]}} · spalte: ein Wert aus courses je Eintrag · von: Eintrag einer Einheit oder Sitzung */
const plaene = (db) => Object.fromEntries(zeilen(db, "SELECT id, " + NAME + " AS k FROM courses ORDER BY 2").map((c) => [c.k,
  Object.fromEntries(zeilen(db, "SELECT valid_from, weekdays FROM course_times WHERE course_id=? ORDER BY 1", c.id).map((t) => [t.valid_from, JSON.parse(t.weekdays)]))]));
const klassen = (db) => Object.keys(plaene(db)), spalte = (db, col) => Object.fromEntries(zeilen(db, "SELECT " + NAME + " AS k, " + col + " AS v FROM courses ORDER BY 1").map((x) => [x.k, x.v]));
const kennung = (db, id) => zeilen(db, "SELECT course_id FROM " + ALLE + " WHERE id=?", id)[0].course_id, von = (db, id) => (zeilen(db, "SELECT " + NAME + " AS k FROM courses WHERE id=?", kennung(db, id))[0] || {}).k;
/* vollständiger Abzug aller Tabellen; inhalt: ohne alles, was assignCourses schreiben darf (Klassen, Kurseinstellungen, Klassen gemischter Kurse, course_id) */
const DARF = new Set(["courses", "course_times", "course_settings"]);
const abzug = (db, inhalt = false) => new Set(zeilen(db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").filter(({ name }) => !inhalt || !DARF.has(name))
  .flatMap(({ name }) => zeilen(db, "SELECT * FROM " + name).filter((r) => !inhalt || r.key !== "subjects").map(({ course_id, ...r }) => name + " " + JSON.stringify(inhalt ? r : { course_id, ...r }))));
const unterschied = (a, b) => [...[...a].filter((x) => !b.has(x)).map((x) => "- " + x), ...[...b].filter((x) => !a.has(x)).map((x) => "+ " + x)].slice(0, 6);
/* Einheiten und Sitzungen ohne passenden Eintrag: gleiches Fach, gleiche Lerngruppe (Grundschule: Kennung des Kurses); eine Sitzung mit Einheit trägt deren Eintrag */
function unpassend(db) {
  const c = new Map(zeilen(db, "SELECT * FROM courses").map((x) => [x.id, x])), units = zeilen(db, "SELECT id, subject, klass, course_id FROM units"), u = new Map(units.map((x) => [x.id, x]));
  const passt = (x, e) => !!e && e.subject === x.subject && e.group_key === S.groupKeyOf(x.klass) && (x.subject !== "gs" || e.id === x.klass);
  const folgt = (l) => { const x = u.get(l.unit_id); return x ? !!x.course_id && l.course_id === x.course_id : passt(l, c.get(l.course_id)); };
  return [...units.filter((x) => !passt(x, c.get(x.course_id))), ...zeilen(db, "SELECT subject, klass, course_id, unit_id FROM lessons").filter((l) => !folgt(l))]
    .map((x) => x.subject + " " + x.klass + " " + x.course_id).slice(0, 6);
}
/* fn ausführen → Zeilen, die dabei ins Protokoll gehen */
async function protokoll(fn) {
  const { error, warn, log } = console, out = [], merke = (...a) => { out.push(a.join(" ")); };
  Object.assign(console, { error: merke, warn: merke, log: merke });
  try { await fn(); } finally { Object.assign(console, { error, warn, log }); }
  return out;
}
/* Zuordnen und alles prüfen, was danach immer gilt (Kriterium 2). Weitere Läufe – sofort, am selben Tag, im zweiten Halbjahr – ändern keine Zeile in keiner Tabelle. → {n: Anweisungen, ms} */
async function zuordnen(db, now = NOW) {
  const vorher = abzug(db, true), n0 = db.counter.n, t0 = performance.now(), ok = [];
  const meldung = await protokoll(async () => { ok.push(await K.assignCourses(db, now)); }), lauf = { n: db.counter.n - n0, ms: performance.now() - t0 }, danach = abzug(db);
  assert.deepEqual([...ok, ...meldung], [true], "gelungen, ohne Meldung im Protokoll");
  assert.deepEqual(unpassend(db), [], "jede Einheit und Sitzung hat einen passenden Eintrag");
  assert.deepEqual(unterschied(vorher, abzug(db, true)), [], "an Einheiten und Sitzungen ändert sich nur course_id – nicht updated_at, version, source –, andere Tabellen bleiben");
  for (const e of zeilen(db, "SELECT c.*, (SELECT MIN(valid_from) FROM course_times WHERE course_id=c.id) AS ab FROM courses c"))
    assert.deepEqual([e.ab, e.subject === "gs" ? e.id === e.group_key : /^gy[0-9a-f]{8}$/.test(e.id)], [e.school_year.slice(0, 4) + "-08-01", true], "erste Zeile ab 1. August, Kennung: " + e.subject + " " + e.group_key);
  assert.deepEqual(zeilen(db, "SELECT subject, klass FROM course_settings WHERE mirror_at IS NOT updated_at"), [], "jede Kurseinstellung gilt als gesehen");
  for (const h of [0, 5, 42 * 24]) if (K.yearLabel(now + h * H) === K.yearLabel(now)) {
    assert.equal(await K.assignCourses(db, now + h * H), true);
    assert.deepEqual(unterschied(danach, abzug(db)), [], "ein weiterer Lauf " + h + " Stunden später ändert nichts");
  }
  return lauf;
}

/* ---------- Lerngruppe und „Eintrag von heute“: SQL gegen JavaScript ---------- */
test("Lerngruppe (DM 3.2): groupSql bildet jede Klasse ab wie groupKeyOf – Q1 und Q2 sind ein Kurs, Q3 und Q4 auch, alles andere bleibt", () => {
  const db = neu(), sql = (k) => zeilen(db, "SELECT " + K.groupSql("x.k") + " AS g FROM (SELECT ? AS k) x", k)[0].g;
  for (const [k, g] of [["Q1-GK", "Q12-GK"], ["Q2-GK", "Q12-GK"], ["Q1-LK", "Q12-LK"], ["Q2-LK", "Q12-LK"], ["Q3-GK", "Q34-GK"], ["Q4-GK", "Q34-GK"], ["Q3-LK", "Q34-LK"], ["Q4-LK", "Q34-LK"],
    ["5A", "5A"], ["10H", "10H"], ["EH", "EH"], ["8-K", "8-K"], ["10-K", "10-K"], ["E-K", "E-K"], ["gs1a2b3c4d", "gs1a2b3c4d"]]) assert.deepEqual([sql(k), S.groupKeyOf(k)], [g, g], k);
  for (const k of [...S.ALL_CLASSES, "Q12-GK", "Q34-LK", "Q5-GK", "Q1", "q1-GK", "XQ1-GK", "Q1-GK ", ""]) assert.equal(sql(k), S.groupKeyOf(k), "„" + k + "“");
});

test("Eintrag von heute (DM 3.3): der des laufenden Schuljahres, sonst der nächste kommende, sonst der jüngste vergangene – todayIdSql und todayEntry treffen denselben", () => {
  const db = neu(), Y = "2026/27", jahre = ["2028/29", "2024/25", "2026/27", "2025/26", "2027/28"];   // absichtlich ungeordnet
  const sql = (group) => zeilen(db, "SELECT " + K.todayIdSql("?1", "?2", "?3") + " AS id", "powi", group, Y)[0].id;
  for (let m = 0; m < 32; m++) {
    const list = jahre.filter((_, i) => (m >> i) & 1).map((year, i) => ({ year, id: eintrag(db, "gy" + String(m * 10 + i).padStart(8, "0"), "powi", "G" + m, year) })), da = list.map((e) => e.year).sort();
    eintrag(db, "gy9" + String(m).padStart(7, "0"), "evrel", "G" + m, Y);   // dieselbe Lerngruppe in einem anderen Fach zählt nicht
    const soll = da.includes(Y) ? Y : da.find((y) => y > Y) || da.filter((y) => y < Y).pop(), id = soll ? list.find((e) => e.year === soll).id : null;
    assert.deepEqual([sql("G" + m), (K.todayEntry(list, Y) || { id: null }).id], [id, id], "[SQL, JavaScript]: " + da);
  }
  assert.deepEqual([K.todayEntry([], Y), K.todayEntry(null, Y), sql("8A")], [null, null, null]);
});

/* ---------- Kriterium 2 und DM 10 ---------- */
test("In einer leeren Datenbank entsteht nichts – auch nicht aus Fach-Einstellungen ohne Klassen in einem gemischten Kurs", async () => {
  for (const o of [null, { evrel: { 8: [] }, ethik: {} }]) {
    const db = neu(), a = (o && kursklassen(db, o), abzug(db));
    await zuordnen(db); await K.coursesReady(db);
    assert.deepEqual(unterschied(a, abzug(db)), []);
  }
});

test("DM 10 Nr. 1: Jeder Grundschulkurs bekommt seinen Eintrag mit derselben Kennung im Schuljahr des Kurses, mit Stundenplan und Schülerzahl", async () => {
  const db = neu(), [a, b, c, weg] = ["gs0000000a", "gs0000000b", "gs0000000c", "gs0000000d"];
  gsKurs(db, a, "2026/27"); gsKurs(db, b, "2025/26"); gsKurs(db, c, "2027/28"); einst(db, "gs", a, [di, don], 22); einst(db, "gs", b, [], 19);
  const u = einheit(db, "gs", b, { start: "2026-09-01", weekdays: [mi] });   // anderes Schuljahr als der Kurs: Es zählt der Kurs
  sitzung(db, "gs", b, "2026-09-02", { unit_id: u }); sitzung(db, "gs", a, "2025-03-03"); sitzung(db, "gs", a, null, { cancelled: 1 });
  einheit(db, "gs", weg, { start: "2025-10-01", weekdays: [fr] });   // den Kurs gibt es nicht mehr, seine Einheit schon
  await zuordnen(db);
  assert.deepEqual(plaene(db), { ["gs " + a + " 2026/27"]: { "2026-08-01": [di, don] }, ["gs " + b + " 2025/26"]: { "2025-08-01": [mi] }, ["gs " + c + " 2027/28"]: { "2027-08-01": [] },
    ["gs " + weg + " 2025/26"]: { "2025-08-01": [fr] } });
  assert.deepEqual(Object.values(spalte(db, "class_size")), [22, 19, null, null]);
});

test("DM 10 Nr. 1: Einträge der Grundschule ohne Kurs, Einheit und Sitzung fallen samt Stundenplan weg – mit einem davon bleiben sie, am Gymnasium auch ohne", async () => {
  const db = neu(), G = ["gs0000000a", "gs0000000b", "gs0000000c", "gs0000000d"];
  for (const id of G) eintrag(db, id, "gs", id, "2026/27", [mo]);
  gsKurs(db, G[1], "2026/27"); einheit(db, "gs", G[2]); sitzung(db, "gs", G[3], "2026-10-01"); eintrag(db, "gy0000000a", "powi", "9B", "2026/27", [di]);
  await zuordnen(db);
  assert.deepEqual(klassen(db), [...G.slice(1).map((id) => "gs " + id + " 2026/27"), "powi 9B 2026/27"]);
  assert.deepEqual(zeilen(db, "SELECT course_id FROM course_times ORDER BY 1").map((x) => x.course_id), [G[1], G[2], G[3], "gy0000000a"]);
});

test("DM 3.4: In der Grundschule ist course_id immer gleich klass – auch, wenn der Kurs gelöscht ist, sein Eintrag noch steht und die Sitzung in einem anderen Schuljahr liegt", async () => {
  const db = neu(), id = eintrag(db, "gs0000000a", "gs", "gs0000000a", "2026/27", [mo]);
  const ids = [einheit(db, "gs", id, { start: "2025-09-01" }), sitzung(db, "gs", id, "2025-03-03"), sitzung(db, "gs", id, "2027-09-01", { course_id: "gsffffffff" })];
  await zuordnen(db);
  assert.deepEqual([ids.map((x) => kennung(db, x)), plaene(db)], [[id, id, id], { "gs gs0000000a 2026/27": { "2026-08-01": [mo] } }]);
});

test("DM 10 Nr. 2: Eine Einheit gehört in das Schuljahr ihrer ersten Sitzung mit Termin, sonst in das ihres Beginns, sonst in das laufende (Wechsel um Mitternacht in Berlin)", async () => {
  const db = neu(), faelle = [   // Beginn laut Rahmendaten, Termine der Sitzungen, Schuljahr
    ["2026-08-31", ["2026-09-07", "2026-09-14"], "2026/27"], ["2026-08-31", ["2026-09-07", "2026-07-20", "2026-09-14"], "2025/26"],   // die früheste, nicht die zuerst angelegte
    ["2025-06-01", ["2027-08-02"], "2027/28"], ["2025-10-01", [null, null], "2025/26"], ["2026-10-01", ["2026-07-31"], "2025/26"], ["2026-07-01", ["2026-08-01"], "2026/27"],
    ["2025-07-31", [], "2024/25"], ["2025-08-01", [], "2025/26"], [null, [], "2026/27"], [null, [null], "2026/27"], ["kein Datum", ["auch keins"], "2026/27"]];
  const ids = faelle.map(([start, dates], i) => { const k = S.ALL_CLASSES[i], u = einheit(db, "ethik", k, { start }); for (const d of dates) sitzung(db, "ethik", k, d, { unit_id: u }); return u; });
  const kaputt = einheit(db, "ethik", "EH", { params: "kein JSON" });
  await zuordnen(db);
  faelle.forEach(([start, dates, year], i) => assert.equal(von(db, ids[i]), "ethik " + S.ALL_CLASSES[i] + " " + year, start + " mit " + dates));
  assert.equal(von(db, kaputt), "ethik EH 2026/27");
  for (const [now, year] of [["2026-07-31T21:59:59Z", "2025/26"], ["2026-07-31T22:00:00Z", "2026/27"]]) {
    const d = neu();
    einheit(d, "powi", "8A"); sitzung(d, "powi", "8B", null); einst(d, "powi", "8C", [mo], null, 5); kursklassen(d, { evrel: { 8: ["8A"] } });
    await zuordnen(d, T(now));
    assert.deepEqual(klassen(d), ["evrel 8-K", "powi 8A", "powi 8B", "powi 8C"].map((k) => k + " " + year), now);
  }
});

test("DM 10 Nr. 2: Zugeordnet wird nur, wessen course_id fehlt, ins Leere zeigt oder nicht zu Fach und Lerngruppe passt – eine passende bleibt, auch aus einem anderen Schuljahr", async () => {
  const db = neu(), alt = eintrag(db, "gy0000000a", "powi", "8A", "2025/26"), jetzt = eintrag(db, "gy0000000b", "powi", "8A", "2026/27", [mo]);
  const q = eintrag(db, "gy0000000c", "powi", "Q12-GK", "2026/27"), ev = eintrag(db, "gy0000000d", "evrel", "8A", "2026/27");
  const faelle = [["8A", null, jetzt], ["8A", "gyffffffff", jetzt], ["8A", ev, jetzt], ["8A", q, jetzt], ["8A", alt, alt], ["8A", jetzt, jetzt], ["Q1-GK", null, q], ["Q2-GK", q, q], ["Q2-GK", alt, q]];
  const ids = faelle.map(([k, course_id]) => [einheit(db, "powi", k, { start: "2026-09-01", course_id }), sitzung(db, "powi", k, "2026-09-01", { course_id })]);
  ids.push([einheit(db, "powi", "Q3-GK", { start: "2026-09-01", course_id: q })]);
  await zuordnen(db);
  faelle.forEach(([k, war, soll], i) => assert.deepEqual(ids[i].map((id) => kennung(db, id)), [soll, soll], k + " mit " + war));
  assert.equal(von(db, ids.at(-1)[0]), "powi Q34-GK 2026/27");
  assert.deepEqual(klassen(db), ["evrel 8A 2026/27", "powi 8A 2025/26", "powi 8A 2026/27", "powi Q12-GK 2026/27", "powi Q34-GK 2026/27"], "vorhandene Einträge werden genutzt");
  assert.deepEqual(plaene(db)["powi 8A 2026/27"], { "2026-08-01": [mo] }, "… und behalten ihren Stundenplan");
});

test("DM 10 Nr. 3: Sitzungen übernehmen course_id von ihrer Einheit, was auch immer sie tragen und wann sie liegen; nur lose gehen nach ihrem eigenen Datum", async () => {
  const db = neu(), alt = eintrag(db, "gy0000000a", "powi", "8A", "2025/26"), u = einheit(db, "powi", "8A", { start: "2025-09-01", course_id: alt }), v = einheit(db, "powi", "8A");
  const mit = [[u, "2026-09-07", null], [u, null, null], [u, "2025-09-08", "gyffffffff"], [v, "2026-07-24", null], [v, "2026-09-07", alt]]
    .map(([unit_id, d, course_id]) => sitzung(db, "powi", "8A", d, { unit_id, course_id }));
  const lose = [["2026-07-31", null], ["2026-08-01", null], ["2027-08-01", "weg"], ["2025-01-10", "weg"], [null, null]].map(([d, unit_id]) => sitzung(db, "powi", "8A", d, { unit_id }));
  await zuordnen(db);
  assert.deepEqual(mit.map((id) => von(db, id)), Array(5).fill("powi 8A 2025/26"));
  assert.deepEqual(lose.map((id) => von(db, id)), ["2025/26", "2026/27", "2027/28", "2024/25", "2026/27"].map((y) => "powi 8A " + y));
});

test("DM 10 Nr. 4: Kurseinstellungen und gemischte Kurse, zu denen es in keinem Schuljahr einen Eintrag gibt, bekommen einen im laufenden – sonst entsteht keiner, auch später nicht", async () => {
  const db = neu(), mit = { "evrel 5-K 2025/26": '["5A"]', "evrel 8-K 2026/27": '["8A","8B"]', "ethik E-K 2026/27": '["EA","EC"]' };   // Klassen der gemischten Kurse
  einst(db, "powi", "9B", [mo], 25); einst(db, "powi", "6A", [], 30, MAERZ); einst(db, "powi", "Q4-LK", [], 12); einst(db, "ethik", "9-K", [di], 21, MAERZ);
  kursklassen(db, { evrel: { 5: ["5A"], 8: ["8B", "8A"] }, ethik: { E: ["EA", "EC"] } });
  // nur im Vorjahr unterrichtet: der gemischte Kurs 5-K und die 10C, deren Einstellungen damals zuletzt geändert wurden
  einheit(db, "evrel", "5-K", { start: "2025-09-01", weekdays: [mi] }); einheit(db, "powi", "10C", { start: "2025-09-01" }); einst(db, "powi", "10C", [don], 20, MAERZ);
  await zuordnen(db);
  const a = plaene(db);
  assert.deepEqual(a, { "ethik 9-K 2026/27": { "2026-08-01": [di] }, "ethik E-K 2026/27": { "2026-08-01": [] }, "evrel 5-K 2025/26": { "2025-08-01": [mi] }, "evrel 8-K 2026/27": { "2026-08-01": [] },
    "powi 10C 2025/26": { "2025-08-01": [don] }, "powi 6A 2026/27": { "2026-08-01": [] }, "powi 9B 2026/27": { "2026-08-01": [mo] }, "powi Q34-LK 2026/27": { "2026-08-01": [] } });
  assert.deepEqual(Object.values(spalte(db, "class_size")), [21, null, null, null, 20, 30, 25, 12]);
  for (const [k, v] of Object.entries(spalte(db, "members"))) assert.ok(v === null || v === mit[k], k + ": " + v);   // NULL: Es gelten die aus den Fach-Einstellungen (DM 3.5)
  await zuordnen(db, T("2027-08-02T02:00:00Z"));   // nachts im nächsten Schuljahr: Es entsteht von selbst keine Klasse, die alten bleiben
  assert.deepEqual(plaene(db), a);
});

test("DM 10 Nr. 4: Leere Einstellungen und Klassen eines gemischten Kurses werden nur als gesehen vermerkt; verlässt die Klasse den Kurs, legt eine so vermerkte Zeile keinen Eintrag an", async () => {
  const db = neu(), sql = "SELECT * FROM course_settings WHERE klass IN ('7C', 'EA', '9C') AND subject<>'evrel' ORDER BY klass";
  kursklassen(db, { ethik: { 7: ["7A", "7C"], E: ["EA"] } });
  einst(db, "ethik", "7C", [mo], 18); einst(db, "ethik", "EA", [di], 20); einst(db, "powi", "9C", []); einst(db, "powi", "9D", [mo], 24, 5, 5);
  einst(db, "evrel", "7C", [fr], 11);   // in diesem Fach gibt es in Jahrgang 7 keinen gemischten Kurs
  const vorher = zeilen(db, sql), soll = ["ethik 7-K 2026/27", "ethik E-K 2026/27", "evrel 7C 2026/27"];
  await zuordnen(db);
  assert.deepEqual(klassen(db), soll);
  assert.deepEqual(zeilen(db, sql), vorher.map((r) => ({ ...r, mirror_at: r.updated_at })), "nur der Vermerk kommt dazu");
  db.raw.prepare("UPDATE settings SET value=? WHERE key='subjects'").run(faecher({ ethik: { 7: ["7A"] } }));
  await zuordnen(db, NOW + 24 * H);
  assert.deepEqual(klassen(db), soll);
});

test("DM 10 Nr. 4: Hat der vorige Stand eine Klasse geändert, die nur vergangene Einträge hat, entsteht der Eintrag des Schuljahres dieser Änderung; der alte bleibt, wie er war", async () => {
  const db = neu();
  eintrag(db, "gy0000000a", "powi", "8A", "2025/26", [mo], 24); einst(db, "powi", "8A", [don], 27, HERBST, MAERZ);
  eintrag(db, "gy0000000b", "powi", "9A", "2024/25", [di], 23); einst(db, "powi", "9A", [fr], 26, MAERZ, T("2025-03-03T10:00:00Z"));
  einheit(db, "powi", "7B", { start: "2025-09-01", weekdays: [mi] }); einst(db, "powi", "7B", [mo, fr], 25);   // im allerersten Lauf: im Vorjahr unterrichtet, für dieses Jahr eingestellt
  await zuordnen(db);
  assert.deepEqual(plaene(db), { "powi 7B 2025/26": { "2025-08-01": [mi] }, "powi 7B 2026/27": { "2026-08-01": [mo, fr] }, "powi 8A 2025/26": { "2025-08-01": [mo] }, "powi 8A 2026/27": { "2026-08-01": [don] },
    "powi 9A 2024/25": { "2024-08-01": [di] }, "powi 9A 2025/26": { "2025-08-01": [fr] } });
  assert.deepEqual(["7B 2026/27", "8A 2025/26", "8A 2026/27", "9A 2024/25", "9A 2025/26"].map((k) => spalte(db, "class_size")["powi " + k]), [25, 24, 27, 23, 26], "Schülerzahl");
});

test("DM 10 Nr. 5: Erster Stundenplan – beim Eintrag von heute die Kurseinstellungen, sonst der Plan der jüngsten Einheit; eine leere Liste heißt „nicht eingetragen“", async () => {
  const db = neu(), plan = (klass, start, weekdays) => einheit(db, "powi", klass, { start, weekdays });
  einst(db, "powi", "8A", [mo], 26); plan("8A", "2026-09-01", [di]); plan("8A", "2027-09-01", [fr]); plan("8A", "2025-09-01", [don]); plan("8A", "2026-02-01", [mi]);
  einst(db, "powi", "8B", [], 24); plan("8B", "2026-09-01", [di]); plan("8B", "2026-11-01", [fr]); plan("8B", "2026-12-01", []);
  plan("8C", "2026-09-01", [don]); sitzung(db, "powi", "8F", "2026-09-01");
  einst(db, "powi", "8D", [mo, mi], null, MAERZ); plan("8D", "2025-09-01", [di]);   // nur im Vorjahr: Das ist dann der Eintrag von heute
  einst(db, "powi", "8E", [fr]); plan("8E", "2027-09-01", [di]);   // … ebenso, wenn es nur den kommenden gibt
  // Einträge ohne Zeile: Die Einheit gehört ihnen schon oder wird in diesem Lauf zugeordnet
  einheit(db, "powi", "8G", { start: "2026-09-01", weekdays: [di, don], course_id: eintrag(db, "gy0000000a", "powi", "8G", "2026/27", null) });
  eintrag(db, "gy0000000b", "powi", "8H", "2026/27", null); plan("8H", "2026-09-01", [mi]);
  await zuordnen(db);
  assert.deepEqual(plaene(db), { "powi 8A 2025/26": { "2025-08-01": [mi] }, "powi 8A 2026/27": { "2026-08-01": [mo] }, "powi 8A 2027/28": { "2027-08-01": [fr] }, "powi 8B 2026/27": { "2026-08-01": [fr] },
    "powi 8C 2026/27": { "2026-08-01": [don] }, "powi 8D 2025/26": { "2025-08-01": [mo, mi] }, "powi 8E 2027/28": { "2027-08-01": [fr] }, "powi 8F 2026/27": { "2026-08-01": [] },
    "powi 8G 2026/27": { "2026-08-01": [di, don] }, "powi 8H 2026/27": { "2026-08-01": [mi] } });
  assert.deepEqual(["8A", "8B", "8C"].map((k) => spalte(db, "class_size")["powi " + k + " 2026/27"]), [26, 24, null], "Schülerzahl");
});

test("DM 10 Nr. 5: In der Q-Phase gilt der Plan des zweiten Halbjahres ab dem 1. Februar, wenn er nicht leer und ein anderer ist; Schülerzahl: die des laufenden Halbjahres, sonst der letzte bekannte Wert", async () => {
  const A = [mo, don], B = [di];
  for (const [now, zahlen] of [[NOW, [15, null, 20, 19, 18, null]], [T("2027-03-01T09:00:00Z"), [15, null, 22, 21, 18, null]]]) {
    const db = neu();
    for (const [k, w, n, t] of [["Q1-GK", A, 20, 100], ["Q2-GK", B, 22, 200], ["Q1-LK", A, 19, 300], ["Q2-LK", [], 21, 100], ["Q3-GK", [], 18, 100], ["Q4-GK", B, null, 900], ["Q3-LK", A, null, 100],
      ["Q4-LK", [don, mo], null, 200]]) einst(db, "powi", k, w, n, t);
    // aus den Einheiten im Vorjahr; für das erste Halbjahr aus den Einstellungen, für das zweite aus einer Einheit
    einheit(db, "evrel", "Q1-GK", { start: "2025-09-01", weekdays: A }); einheit(db, "evrel", "Q2-GK", { start: "2026-02-10", weekdays: B });
    einst(db, "ethik", "Q3-GK", [fr], 15); einheit(db, "ethik", "Q3-GK", { start: "2026-09-01", weekdays: A }); einheit(db, "ethik", "Q4-GK", { start: "2027-02-08", weekdays: B });
    await zuordnen(db, now);
    assert.deepEqual(plaene(db), { "ethik Q34-GK 2026/27": { "2026-08-01": [fr], "2027-02-01": B }, "evrel Q12-GK 2025/26": { "2025-08-01": A, "2026-02-01": B }, "powi Q12-GK 2026/27": { "2026-08-01": A, "2027-02-01": B },
      "powi Q12-LK 2026/27": { "2026-08-01": A }, "powi Q34-GK 2026/27": { "2026-08-01": [], "2027-02-01": B }, "powi Q34-LK 2026/27": { "2026-08-01": A } });
    assert.deepEqual(Object.values(spalte(db, "class_size")), zahlen);
  }
});

/* Bestand aus drei Schuljahren: je Runde eine Einheit mit zehn Sitzungen für jede Klasse, dazu lose Sitzungen → {db, soll: Kennung → Schuljahr} */
function bestand(runden) {
  const db = neu(), G = ["gs0000000a", "gs0000000b", "gs0000000c"], soll = new Map(), jahr = (y) => y + "/" + ((y + 1) % 100);
  const paare = Object.entries({ powi: "6A 8A 9C EB Q1-GK Q2-GK Q1-LK Q3-GK Q4-LK", evrel: "5-K 8-K E-K 10B Q1-GK Q2-GK", ethik: "7C 8-K Q3-LK Q4-LK", gs: G.join(" ") }).flatMap(([s, l]) => l.split(" ").map((k) => [s, k]));
  db.raw.exec("BEGIN");
  gsKurs(db, G[0], "2026/27"); gsKurs(db, G[1], "2025/26");   // den dritten Kurs gibt es nicht mehr
  kursklassen(db, { evrel: { 5: ["5A", "5B"], 8: ["8A"], E: ["EA"], 9: ["9A"] }, ethik: { 8: ["8B", "8C"] } }); ein(db, "settings", { key: "anderes", value: "bleibt" });
  paare.forEach(([s, k], i) => { if (i % 3) einst(db, s, k, i % 4 ? [termin(1 + (i % 5))] : [], i % 5 ? 15 + i : null, HERBST + i * H); });
  for (let i = 0; i < runden * paare.length; i++) {
    const [s, k] = paare[i % paare.length], y = 2024 + (Math.floor(i / paare.length) % 3), tag = S.addDays(y + "-08-20", i % 120), art = i % 16;   // art 0: ganz ohne Termin, 1: nur mit Beginn
    const u = einheit(db, s, k, { start: art ? tag : null, weekdays: i % 6 ? [termin(1 + (i % 5), "10:00")] : [], course_id: i % 7 ? null : "gyffffffff" });
    soll.set(u, art ? jahr(y) : "2026/27");
    for (let j = 9; j >= 0; j--)   // die früheste zuletzt; eine liegt schon im nächsten Schuljahr, eine ist ohne Termin
      soll.set(sitzung(db, s, k, art < 2 || j === 4 ? null : S.addDays(tag, j === 9 ? 360 : j * 7), { unit_id: u, course_id: j === 3 ? "gyffffffff" : null, cancelled: +(s === "gs" && j === 5) }), soll.get(u));
    const d = i % 11 ? S.addDays("2024-08-01", (i * 6) % 1200) : null;
    if (i % 2) soll.set(sitzung(db, s, k, d, { unit_id: i % 4 === 1 ? "weg" : null }), d ? S.schoolYearOf(d).label : "2026/27");
  }
  db.raw.exec("COMMIT");
  return { db, soll };
}
test("Kriterium 2: über 300 Einheiten und 3 000 Sitzungen aus drei Schuljahren – jede bekommt ihren Eintrag, mit wenigen Anweisungen; ein zweiter Lauf ändert nichts", async () => {
  const { db, soll } = bestand(16), zahl = (t) => zeilen(db, "SELECT COUNT(*) AS n FROM " + t)[0].n;
  assert.ok(zahl("units") >= 300 && zahl("lessons") >= 3000, zahl("units") + " Einheiten, " + zahl("lessons") + " Sitzungen");
  const { n } = await zuordnen(db);
  const falsch = zeilen(db, "SELECT x.id, x.klass, c.school_year AS y FROM " + ALLE + " x JOIN courses c ON c.id=x.course_id WHERE x.subject<>'gs'").filter((x) => x.y !== soll.get(x.id));
  assert.deepEqual(falsch.slice(0, 5).map((x) => [x.klass, x.y, soll.get(x.id)]), [], "Schuljahr");
  assert.ok(n <= 40, n + " Anweisungen");
  assert.equal(n, (await zuordnen(bestand(3).db)).n, "ein Fünftel der Zeilen braucht gleich viele Anweisungen");
});

test("Kriterium 2: Eine Sitzung oder Einheit mit vertipptem Jahr („0026“) hält die Zuordnung der übrigen nicht auf", async () => {
  for (const wo of ["Beginn einer Einheit", "Sitzung einer Einheit", "lose Sitzung"]) {
    const db = neu(), gut = einheit(db, "powi", "8A", { start: "2026-09-01" });
    einst(db, "powi", "9B", [mo], 25);
    if (wo === "Beginn einer Einheit") einheit(db, "powi", "8B", { start: "0026-09-14" });
    else sitzung(db, "powi", "8B", "0026-09-14", { unit_id: wo === "lose Sitzung" ? null : einheit(db, "powi", "8B", { start: "2026-09-01" }) });
    await zuordnen(db);
    assert.deepEqual([wo, von(db, gut), klassen(db).includes("powi 9B 2026/27")], [wo, "powi 8A 2026/27", true]);
  }
});

/* ---------- gleichzeitig, Fehler, Einstieg ---------- */
test("DM 3.1 und 3.4: Gleichzeitige Wege treffen denselben Eintrag – mehrere Läufe zugleich, eine Klasse, die zwischen Lesen und Schreiben entsteht; was dabei schon zugeordnet wurde, bleibt", async () => {
  const db = neu();
  einheit(db, "powi", "8A", { start: "2026-09-01", weekdays: [mo] }); sitzung(db, "evrel", "Q2-GK", "2026-09-01"); einst(db, "powi", "Q1-GK", [di], 20); kursklassen(db, { ethik: { 7: ["7A"] } });
  assert.deepEqual(await Promise.all([K.assignCourses(db, NOW), K.assignCourses(db, NOW), K.assignCourses(db, NOW)]), [true, true, true]);
  await zuordnen(db);
  assert.deepEqual(plaene(db), { "ethik 7-K 2026/27": { "2026-08-01": [] }, "evrel Q12-GK 2026/27": { "2026-08-01": [] }, "powi 8A 2026/27": { "2026-08-01": [mo] }, "powi Q12-GK 2026/27": { "2026-08-01": [di] } });
  const b = neu(), [u, v] = [1, 2].map(() => einheit(b, "powi", "8A", { start: "2026-09-01", weekdays: [mo] })), batch = b.batch;
  const dazwischen = () => { eintrag(b, "gy0000000a", "powi", "8A", "2026/27", [fr], 28); b.raw.prepare("UPDATE units SET course_id=? WHERE id=?").run(eintrag(b, "gy0000000b", "powi", "8A", "2025/26", [mi]), v); };
  b.batch = async (l) => { const r = await batch(l); b.batch = batch; dazwischen(); return r; };   // gleich nach dem Lesen: Die Klasse entsteht, und eine der Einheiten kommt in das Vorjahr
  assert.equal(await K.assignCourses(b, NOW), true);
  assert.deepEqual([kennung(b, u), kennung(b, v)], ["gy0000000a", "gy0000000b"]);
  await zuordnen(b);
  assert.deepEqual([plaene(b), spalte(b, "class_size")], [{ "powi 8A 2025/26": { "2025-08-01": [mi] }, "powi 8A 2026/27": { "2026-08-01": [fr] } }, { "powi 8A 2025/26": null, "powi 8A 2026/27": 28 }]);
});

// Störung beim Schreiben, deren Fehlertext Klasse, Zeit und Kennung nennt; VERRAET findet sie im Protokoll
const stoerung = (wo) => "CREATE TRIGGER stoerung BEFORE " + wo + " BEGIN SELECT RAISE(ABORT, 'powi 8A, Mo 08:00, gy1a2b3c4d, 2026-09-01'); END", WEG = "DROP TRIGGER stoerung";
const VERRAET = /\b(\d{1,2}|E)-?[A-HK]\b|\bQ\d|\d{1,2}:\d\d|\d{4}-\d\d|\d{4}\/\d\d|\bg[sy][0-9a-f]{8}|[0-9a-f]{12,}|powi|Wahl/;
function alterBestand() {
  const c = fakeCtx(), db = c.db, u = einheit(db, "powi", "8A", { start: "2026-09-01", weekdays: [mo] });
  sitzung(db, "powi", "8A", "2026-09-07", { unit_id: u }); einst(db, "powi", "8A", [mo], 24); c.now = NOW;
  return { c, db, u };
}
test("coursesReady: ein gemerktes Versprechen je Prozess; es wirft nie, ändert bei einem Fehler nichts und versucht es neu, aber höchstens alle zehn Sekunden – das Protokoll nennt keine Klasse, Zeit oder Kennung", async () => {
  for (const [stoeren, heilen] of [[stoerung("INSERT ON courses"), WEG], [stoerung("UPDATE ON lessons"), WEG], ["ALTER TABLE course_times RENAME TO beiseite", "ALTER TABLE beiseite RENAME TO course_times"]]) {
    const { db, u } = alterBestand(), a = abzug(db), t = Date.now(), zugleich = (s = 0) => protokoll(() => Promise.all([K.coursesReady(db, t + s * 1000), K.coursesReady(db, t + s * 1000)]));
    db.raw.exec(stoeren);
    for (const p of [await zugleich(), await zugleich(10)]) { assert.equal(p.length, 1, "ein Versuch, eine Meldung: " + p); assert.doesNotMatch(p[0], VERRAET); }
    const nach = db.counter.n;
    assert.deepEqual([await zugleich(11), await zugleich(19.9), db.counter.n], [[], [], nach], "kurz nach einem Fehler läuft keine Anweisung");   // auch Anfragen ohne Anmeldung kommen hier vorbei
    db.raw.exec(heilen);
    assert.deepEqual(unterschied(a, abzug(db)), [], "ganz oder gar nicht");
    db.counter.n = 0;
    assert.deepEqual([await zugleich(20), von(db, u)], [[], "powi 8A 2026/27"]);
    const n = db.counter.n;
    await K.coursesReady(db); await K.coursesReady(db, t + 1e6);
    assert.equal(db.counter.n, n, "danach keine Anweisung mehr");
    assert.equal(n, (await zuordnen(alterBestand().db)).n, "zwei gleichzeitige Aufrufe teilen sich einen Lauf");
  }
});

test("Einstieg: Zugeordnet wird vor der ersten Anfrage an /api und an /mcp; scheitert es, antwortet Unterricks trotzdem, und auch das nächtliche Aufräumen endet ohne Fehler", async () => {
  const hole = async (c, path, init) => { const r = await worker.fetch(new Request("https://unterricks.test" + path, init), c.env, { waitUntil: () => {} }); return { status: r.status, text: await r.text() }; };
  for (const [path, init] of [["/api/teacher/units?subject=powi&klass=8A", {}], ["/mcp/falsch", { method: "POST", body: "{}" }]]) {
    const { c, db, u } = alterBestand();
    assert.ok((await hole(c, path, init)).status < 500);
    assert.equal(von(db, u), "powi 8A 2026/27", path);
  }
  const { c, db, u } = alterBestand(), token = "lehrkraft-token-klassen";
  ein(db, "teacher_tokens", { token_hash: await sha256Hex(token), device_hash: "d", created_at: NOW, expires_at: NOW + H, last_used: NOW });
  db.raw.exec(stoerung("INSERT ON courses"));
  let r;
  const p = await protokoll(async () => { r = await hole(c, "/api/teacher/units?subject=powi&klass=8A", { headers: { Authorization: "Bearer " + token } }); await worker.scheduled({}, c.env); });
  assert.deepEqual([r.status, JSON.parse(r.text).units.map((x) => x.id)], [200, [u]], "die Einheit ist auch ohne Eintrag da");
  assert.ok(p.length, "der Fehlschlag steht im Protokoll");
  for (const m of p) assert.doesNotMatch(m, VERRAET);
});

test("DM 10: Nach dem Wiederherstellen aus dem Papierkorb und nachts wird jedes Mal zugeordnet, nicht nur einmal je Prozess", async () => {
  const { c, db, u } = alterBestand(), { id } = await TR.trashUnit(c, u, { withLessons: true }), weitere = [];   // der Schnappschuss kennt noch keine course_id
  await K.coursesReady(db);
  assert.deepEqual([klassen(db), zeilen(db, "SELECT id FROM " + ALLE)], [["powi 8A 2026/27"], []]);
  await TR.restoreTrash(c, id);
  assert.deepEqual([von(db, u), unpassend(db)], ["powi 8A 2026/27", []]);
  for (const k of ["8B", "8C"]) { weitere.push(einheit(db, "powi", k)); await worker.scheduled({}, c.env); }
  assert.deepEqual(weitere.map((x) => von(db, x)), ["powi 8B 2026/27", "powi 8C 2026/27"]);
});

test("planAssign rechnet ohne Datenbank und lässt seine Eingabe unverändert; ein leerer Bestand ergibt einen leeren Plan", () => {
  const leer = { entries: [], gs: [], gsUsed: new Set(), units: [], unitLessons: [], loose: [], settings: [], subjects: {} };
  assert.deepEqual(K.planAssign(leer, NOW), { fresh: [], changed: [], drop: [], empty: [], units: [], lessons: [], marks: [], groups: [] });
  const fest = (x) => { if (x && typeof x === "object" && !(x instanceof Set)) { Object.values(x).forEach(fest); Object.freeze(x); } return x; };
  const p = K.planAssign(fest({ ...leer, entries: [{ id: "gy0000000a", subject: "powi", group: "8A", year: "2026/27", members: null, mirror: null, size: null, updatedAt: 1, times: [] }],
    units: [{ id: "u", subject: "powi", klass: "8A", course_id: null, created_at: 1, needs: true, start: null, weekdays: [mo] }], subjects: { evrel: { courses: { 8: ["8A"] } } } }), NOW);
  assert.deepEqual([p.fresh.map((e) => [e.subject, e.group, e.year]), p.changed.map((e) => [e.id, e.times])], [[["evrel", "8-K", "2026/27"]], [["gy0000000a", [{ from: "2026-08-01", weekdays: [mo] }]]]]);
  assert.deepEqual(p.units, [{ id: "u", o: null, s: "powi", g: "8A", y: "2026/27" }]);
});

/* ---------- Kriterium 4 ---------- */
test("Kriterium 4: Außerhalb von worker/classes.js liest kein Code die Tabelle course_settings; in worker/db.js steht sie nur im Schema (Kommentare zählen nicht)", () => {
  const ordner = new URL("../../worker/", import.meta.url), teile = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;   // Zeichenketten und Kommentare
  const zahl = (s) => (s.replace(teile, (m) => (m[0] === "/" ? " " : m)).match(/course_settings/g) || []).length;
  assert.equal(zahl('// course_settings\nq("SELECT * FROM course_settings", "image/*", `//x`, course_settings); // course_settings\n/* course_settings\n course_settings */ f("*/*");'), 2, "Probe der Suche");
  const treffer = Object.fromEntries(readdirSync(ordner, { recursive: true }).filter((f) => /\.m?js$/.test(f)).map((f) => [f, zahl(readFileSync(new URL(f, ordner), "utf8"))]).filter(([, n]) => n));
  assert.deepEqual(Object.keys(treffer).sort(), ["classes.js", "db.js"]);
  assert.equal(treffer["db.js"], SCHEMA.filter((q) => q.includes("course_settings")).length + COLUMNS.filter(([t]) => t === "course_settings").length);
});
