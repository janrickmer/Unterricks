// Stundenplan ab einem Datum über die Routen (Umbau 3.H4 Teil A; docs/umbau/DATENMODELL.md 4, 6, 9 und 12): Vorschau und Speichern, „Nur speichern“ und „Sitzungen jetzt verschieben“, eine
// Klasse herausnehmen und zurückholen, neue Klassen, A-/B-Wochen tauschen. Alles läuft über worker/index.js; die Uhr steht (Date.now). Die reinen Funktionen prüft timetable-change.test.mjs,
// den Hinweis und Claudes Wege timetable-hint.test.mjs. Alle Klassen, Termine und Titel sind erfunden.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import * as P from "../../public/planning.js";
import { berlinTime } from "../../public/shared.js";
import { ctx, at, api, ok, rejects, breaks, between, rows, dump, T, L, P as pairs, show, make, get, gym, gs, unit, lesson, file, plan, stored, times, preview, save, change, swap, mcp, outside } from "./timetable-world.mjs";

after(() => assert.equal(outside(), 0, "Kein Aufruf nach außen (keine KI) beim Ändern des Stundenplans"));

const JAN = ["2027-01-04 08:00", "2027-01-05 08:00", "2027-01-11 08:00", "2027-01-12 08:00", "2027-01-18 08:00", "2027-01-19 08:00", "2027-01-25 08:00", "2027-01-26 08:00"];
const MODI = "Mo 08:00, Di 08:00", FROM = "2027-01-13", AFTER = "01-04 08:00, 01-05 08:00, 01-11 08:00, 01-12 08:00, 01-14 08:00, 01-19 08:00, 01-21 08:00, 01-26 08:00";
const BEFORE = "01-04 08:00, 01-05 08:00, 01-11 08:00, 01-12 08:00, 01-18 08:00, 01-19 08:00, 01-25 08:00, 01-26 08:00";
const one = (c, k, o = {}) => unit(c, k, { start: "2027-01-04", end: "2027-01-31", dates: JAN, ...o });
const moves = (u) => u.moves.map((m) => m.n + ": " + (m.from.date ? m.from.date.slice(5) + " " + m.from.time : "–") + " → " + (m.to ? m.to.date.slice(5) + " " + m.to.time : "–"));

/* ---------- Schutz der Routen (DM 12, Kriterium 20) ---------- */
test("Ohne Anmeldung 401: Vorschau, Speichern und A-/B-Wochen; geändert wird nichts", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), body = { ...change(FROM, [[k, pairs("Mo 08:00>Do 08:00, Di 08:00")]]), check: "x", shift: true };
  one(c, k);
  for (const token of [null, "falsches-token"]) await rejects(c, 401, "unauthorized", [["POST", "/timetable/preview", body], ["POST", "/timetable", body], ["PUT", "/school-weeks", { school: "gym", monday: "2027-01-11", week: "A", check: "x", shift: true }],
    ["POST", "/timetable", { ...body, x: "x".repeat(200000) }]], token);
});
test("Rumpf mit Grenze (413) und geprüfte Eingaben (400/404); geändert wird nichts", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), next = await make(c, gym("9A", "Mo 08:00", { schoolYear: "2027/28" })), u = one(c, k), big = { x: "x".repeat(110000) };
  await rejects(c, 413, "too_large", [["POST", "/timetable/preview", big], ["POST", "/timetable", big], ["PUT", "/school-weeks", { x: "x".repeat(21000) }]]);
  const good = pairs("Mo 08:00>Do 08:00, Di 08:00"), raw = (terms, more = {}) => ({ from: FROM, classes: [{ id: k.id, terms, ...more }] });
  const bad = [[], "x", ...["2027-02-30", "2027-01-06", "2028-08-01", 5, {}].map((from) => ({ ...change(FROM, [[k, good]]), from })), { from: FROM, classes: {} }, { from: FROM, classes: [null] }, { from: FROM, classes: [{ id: "x", terms: [] }] },
    { from: FROM, classes: [{ id: k.id, terms: good }, { id: k.id, terms: good }] }, raw(undefined), raw({}), raw([null]), raw(Array(31).fill({ from: null, to: T("Do 08:00") })),
    ...[{ day: 6, minutes: 45, time: "08:00" }, { day: 4, minutes: 10, time: "08:00" }, { day: 4, minutes: 45, time: "8 Uhr" }, { day: 4, minutes: 45, time: null }, "Do"].map((to) => raw([...pairs("Mo 08:00, Di 08:00"), { from: null, to }])),
    raw([...pairs("Mo 08:00, Di 08:00"), ...Array(9).fill({ from: null, to: T("Do 08:00") })]), change(FROM, [[next, pairs("Mo 08:00>Do 08:00")]]), { ...change(FROM, [[k, good]]), extend: "x" }, { ...change(FROM, [[k, good]]), extend: ["x"] },
    { ...change(FROM, []), fresh: {} }, { ...change(FROM, []), fresh: [null] }, { ...change(FROM, []), fresh: [gym("9B", "")] }, { ...change(FROM, []), fresh: [gym("9B", "Do 08:00"), gym("9B", "Fr 08:00")] }, { ...change(FROM, []), fresh: [gym("99", "Do 08:00")] },
    { ...change(FROM, []), fresh: [{ ...gym("9B", "Do 08:00"), classSize: 300 }] },
    // ein unbrauchbarer Termin fällt nie still weg, auch nicht bei einem neuen Grundschulkurs
    ...[gym("9B", "Do 08:00"), gs("Do 08:00")].flatMap((x) => [{ day: 6, minutes: 45, time: "08:00" }, null, { day: 5, minutes: 500, time: "08:00" }].map((w) => ({ ...change(FROM, []), fresh: [{ ...x, weekdays: [...x.weekdays, w] }] })))];
  await rejects(c, 400, "bad_request", bad.flatMap((b) => (typeof b !== "object" || Array.isArray(b) ? [["POST", "/timetable/preview", b]] : [["POST", "/timetable/preview", b], ["POST", "/timetable", { ...b, check: "x", shift: true }]])));
  await rejects(c, 404, "not_found", [["POST", "/timetable/preview", { from: FROM, classes: [{ id: "gy00000000", terms: [] }] }], ["POST", "/timetable/preview", { unitId: "0".repeat(16), baseVersion: 1 }], ["POST", "/timetable/preview", { unitId: 5, baseVersion: 1 }]]);
  await rejects(c, 409, "unit_conflict", [["POST", "/timetable/preview", change(FROM, [[k, pairs("Mo 08:00>Do 08:00")]])], ["POST", "/timetable/preview", change(FROM, [[k, pairs("Mo 09:00>Do 08:00, Di 08:00")]])], ["POST", "/timetable/preview", { unitId: u, baseVersion: 2 }]]);
  const p = await preview(c, change(FROM, [[k, good]]));
  await rejects(c, 400, "bad_request", [["POST", "/timetable", change(FROM, [[k, good]])], ["POST", "/timetable", { ...change(FROM, [[k, good]]), check: p.check }], ["POST", "/timetable", { ...change(FROM, [[k, good]]), check: p.check, shift: "ja" }],
    ...["x", 5, "", "A".repeat(16)].map((key) => ["POST", "/timetable", { ...change(FROM, [[k, good]]), check: p.check, shift: true, key }]), ["PUT", "/school-weeks", { school: "gym", monday: "2027-01-11", week: "A", check: "x", shift: true, key: "x" }],
    ["POST", "/timetable/preview", { unitId: u, baseVersion: 3 }], ["POST", "/timetable", { school: "gym", monday: "2027-01-11", week: "A", check: "x", shift: true }],
    ...[{ school: "uni" }, { week: "C" }, { monday: "2027-13-01" }, { monday: "2027-01-03" }, { monday: "2028-08-07" }, { extend: 5 }].flatMap((x) => [["POST", "/timetable/preview", { school: "gym", monday: "2027-01-11", week: "A", ...x }],
      ["PUT", "/school-weeks", { school: "gym", monday: "2027-01-11", week: "A", check: "x", shift: true, ...x }]]), ["PUT", "/school-weeks", { monday: "2027-01-11", week: "A", check: "x", shift: true }], ["PUT", "/school-weeks", { school: "gym", monday: "2027-01-11", week: "A", shift: true }]]);
  // nichts geändert: Die Vorschau zeigt es, das Speichern lehnt es ab
  const same = change(FROM, [[k, pairs(MODI)]]), q = await preview(c, same);
  assert.deepEqual([q.preview.classes, q.preview.units], [[], []]);
  await rejects(c, 400, "bad_request", [["POST", "/timetable", { ...same, check: q.check, shift: true }]]);
});

/* ---------- Kriterium 1 und 5: Beispiel aus Wunsch 4 ---------- */
test("Wunsch 4: Do statt Mo ab Mi, 13.01.2027 – die Stunden behalten Nummer, Inhalt, Material und Kompetenz, ihre Sitzungen ziehen mit; Vorschau und Speichern stimmen überein", async () => {
  for (const klasse of [gym("8A", MODI), gs(MODI)]) {
    const c = await ctx(), k = await make(c, klasse), other = await make(c, klasse.school === "gs" ? gs(MODI, { grade: 3 }) : gym("9B", MODI)), u = one(c, k, { competences: JSON.stringify({ x: { bereich: "Urteilen", text: "Satz" } }) }), v = one(c, other);
    const parts = () => rows(c, "SELECT id, plan, competences, title, status FROM units").concat(rows(c, "SELECT id, title, topic, ideas, homework, portal, code, unit_row, unit_id, klass, course_id FROM lessons ORDER BY id"), rows(c, "SELECT * FROM files"));
    const contents = () => JSON.parse(rows(c, "SELECT rows FROM units WHERE id=?", u)[0].rows).map(({ date, time, minutes, ...r }) => r);
    file(c, rows(c, "SELECT id FROM lessons WHERE unit_id=? ORDER BY lesson_date", u)[4].id);
    const was = JSON.stringify(parts()), text = JSON.stringify(contents()), untouched = JSON.stringify([rows(c, "SELECT * FROM units WHERE id=?", v), rows(c, "SELECT * FROM lessons WHERE unit_id=?", v)]);
    const body = change(FROM, [[k, pairs("Mo 08:00>Do 08:00, Di 08:00")]]), before = dump(c), p = (await preview(c, body)).preview;
    assert.equal(dump(c), before, "die Vorschau speichert nichts");
    assert.deepEqual([p.kind, p.from, p.classes.length, show(p.classes[0].old), show(p.classes[0].next), p.classes[0].out], ["plan", FROM, 1, MODI, "Di 08:00, Do 08:00", false]);
    assert.deepEqual([p.units.length, p.units[0].id, p.units[0].touched, moves(p.units[0])], [1, u, true, ["5: 01-18 08:00 → 01-14 08:00", "7: 01-25 08:00 → 01-21 08:00"]]);
    assert.deepEqual([p.units[0].undated, p.units[0].lengths, p.units[0].offer, p.units[0].exam, p.selbstlern, p.loose], [[], [], null, null, [], []]);
    const r = await save(c, body);
    assert.deepEqual(r.saved.units, [{ id: u, moved: 2, lost: 0, sized: 0, pending: false }]);
    assert.equal(plan(c, u), AFTER);
    assert.equal(JSON.stringify(parts()), was, "Inhalte, Material, Codes und Kompetenz bleiben");
    assert.equal(JSON.stringify(contents()), text, "Nummer, Kennung, Stundenfrage und Ablauf bleiben");
    assert.equal(JSON.stringify([rows(c, "SELECT * FROM units WHERE id=?", v), rows(c, "SELECT * FROM lessons WHERE unit_id=?", v)]), untouched, "eine andere Klasse bleibt unberührt, auch version und updated_at");
    assert.deepEqual(times(await get(c, k.id)), ["2026-08-01: " + MODI, FROM + ": Di 08:00, Do 08:00"]);
    assert.deepEqual([stored(c, u).version, stored(c, u).now, stored(c, u).before, stored(c, u).source], [4, "Di 08:00, Do 08:00", "bis 2027-01-12: " + MODI, "lehrkraft"]);
    assert.deepEqual(stored(c, u).revise.items.map(({ id, at: t, ...x }) => x), [{ kind: "plan", date: FROM, moved: 2, lengths: [] }]);
  }
});
test("Zwei Termine einer Klasse tauschen: Ihr Stundenplan bleibt gleich, aber eine Einheit mit nur einem davon wechselt – allein und neben einer anderen Änderung, sofort oder später", async () => {
  const SWAP = pairs("Mo 08:00>Di 10:00, Di 10:00>Mo 08:00"), MO = ["2027-01-11 08:00", "2027-01-18 08:00", "2027-01-25 08:00"], DI = ["2027-01-12 10:00", "2027-01-19 10:00", "2027-01-26 10:00"], span = { start: "2027-01-11", end: "2027-01-31" };
  const world = async () => {
    const c = await ctx(), k = await make(c, gym("8A", "Mo 08:00, Di 10:00")), m = await make(c, gym("9B", MODI));
    return { c, k, m, a: unit(c, k, { ...span, weekdays: "Mo 08:00", dates: MO }), b: unit(c, k, { ...span, weekdays: "Di 10:00", dates: DI, title: "Dienstags" }), both: unit(c, k, { ...span, dates: [MO[0], DI[0], MO[1], DI[1]], title: "Beide" }), v: one(c, m) };
  };
  const swapped = ["01-11 08:00, 01-19 10:00, 01-26 10:00", "01-12 10:00, 01-18 08:00, 01-25 08:00", "01-11 08:00, 01-12 10:00, 01-18 08:00, 01-19 10:00"], show2 = (x) => show([x.from]) + " > " + show([x.to]);
  for (const other of [false, true]) {
    const { c, k, m, a, b, both, v } = await world(), body = change(FROM, [[k, SWAP], ...(other ? [[m, pairs(THU)]] : [])]), since = (await get(c, k.id)).updatedAt;
    at("2027-01-07", "10:01");
    const p = await save(c, body), x = p.classes.find((y) => y.id === k.id);
    assert.deepEqual([p.classes.length, show(x.old), show(x.next), x.crossed.map(show2), x.replaced], [other ? 2 : 1, "Mo 08:00, Di 10:00", "Mo 08:00, Di 10:00", ["Mo 08:00 > Di 10:00", "Di 10:00 > Mo 08:00"], []]);
    assert.deepEqual([plan(c, a), plan(c, b), plan(c, both)], swapped);
    assert.deepEqual([a, b, both].map((id) => [stored(c, id).now, stored(c, id).before]), [["Di 10:00", "bis 2027-01-12: Mo 08:00"], ["Mo 08:00", "bis 2027-01-12: Di 10:00"], ["Mo 08:00, Di 10:00", ""]]);
    assert.deepEqual([times(await get(c, k.id)), (await get(c, k.id)).updatedAt > since, plan(c, v)], [["2026-08-01: Mo 08:00, Di 10:00"], true, other ? AFTER : BEFORE], "die Klasse gilt als gespeichert (daran erkennt es die Seite), ihre Termine sind dieselben");
    assert.deepEqual(p.classes.filter((y) => y.id !== k.id).map((y) => y.crossed), other ? [[]] : []);
  }
  // „Nur speichern“, danach „Sitzungen jetzt verschieben“
  const { c, k, a } = await world();
  await save(c, change(FROM, [[k, SWAP]]), false);
  assert.deepEqual([plan(c, a), stored(c, a).now], [MO.map((d) => d.slice(5)).join(", "), "Di 10:00"]);
  await catchUp(c, a);
  assert.equal(plan(c, a), swapped[0]);
  // derselbe Termin entfällt und kommt neu dazu: An der Klasse ändert sich nichts
  await rejects(c, 400, "bad_request", [["POST", "/timetable", { ...change(FROM, [[k, pairs("Mo 08:00>, Di 10:00, >Mo 08:00")]]), check: (await preview(c, change(FROM, [[k, pairs("Mo 08:00>, Di 10:00, >Mo 08:00")]]))).check, shift: true }]]);
});
test("Entwürfe, Klausurtag, unterrichtsfreie Tage, A-/B-Termine und Längen: gespeichert ist genau, was die Vorschau zeigt", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), u = one(c, k, { end: "2027-02-14", exam: "2027-01-19" });
  await ok(c, "POST", "/free-days", { label: "Studientag", from: "2027-01-21", scope: "gym", shift: true });
  const p = await save(c, change(FROM, [[k, pairs("Mo 08:00>Do 08:00 90 A, Di 08:00")]], { schoolWeek: { gym: { monday: "2027-01-11", week: "A" } } }));
  // Do nur in A-Wochen (11.01., 25.01., 08.02.); Di, 19.01. ist Klausurtag
  assert.equal(plan(c, u), "01-04 08:00, 01-05 08:00, 01-11 08:00, 01-12 08:00, 01-14 08:00, 01-26 08:00, 01-28 08:00, 02-02 08:00");
  assert.deepEqual(p.units[0].lengths.map((x) => [x.n, x.from, x.to]), [[5, 40, 90], [7, 40, 90]]);
  assert.deepEqual(stored(c, u).revise.items.map((x) => [x.kind, x.moved, x.lengths.map((g) => [g.n, g.from, g.to])]), [["plan", 4, [[5, 40, 90], [7, 40, 90]]]]);
  assert.deepEqual(p.units[0].moves.map((m) => m.n), [5, 6, 7, 8]);
});
test("Fehlt die Antwort, welche Woche eine A-Woche ist, wird nichts gespeichert (weeks_missing); später gilt die gespeicherte", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), u = one(c, k), terms = pairs("Mo 08:00>Do 08:00 B, Di 08:00");
  await rejects(c, 400, "weeks_missing", [["POST", "/timetable/preview", change(FROM, [[k, terms]])], ["POST", "/timetable/preview", change(FROM, [[k, terms]], { schoolWeek: { gs: { monday: "2027-01-11", week: "A" } } })]]);
  await save(c, change(FROM, [[k, terms]], { schoolWeek: { gym: { monday: "2027-01-13", week: "A" } } }));
  assert.deepEqual(rows(c, "SELECT school, monday, week FROM school_weeks"), [{ school: "gym", monday: "2027-01-11", week: "A" }]);
  assert.equal(plan(c, u), "01-04 08:00, 01-05 08:00, 01-11 08:00, 01-12 08:00, 01-19 08:00, 01-21 08:00, 01-26 08:00, –", "Do nur in B-Wochen (18.01.)");
  await save(c, change(FROM, [[k, pairs("Do 08:00 B>Do 08:00 A, Di 08:00")]], { schoolWeek: { gym: { monday: "2027-01-11", week: "B" } } }));
  assert.deepEqual(rows(c, "SELECT monday, week FROM school_weeks"), [{ monday: "2027-01-11", week: "A" }], "die erste Antwort gilt; getauscht wird sie in der Karte „Stundenplan“");
  assert.equal(plan(c, u), "01-04 08:00, 01-05 08:00, 01-11 08:00, 01-12 08:00, 01-14 08:00, 01-19 08:00, 01-26 08:00, 01-28 08:00");
});

/* ---------- Kriterium 2: Was fest bleibt (was der Aufrufer dazu liefert) ---------- */
test("ab sofort mitten am Schultag: Begonnenes bleibt, und es geht morgen los; der neue Stand gilt trotzdem ab heute", async () => {
  const c = await ctx("2027-01-12", "08:10"), k = await make(c, gym("8A", "Mo 08:00, Di 08:00, Di 12:00")), u = unit(c, k, { start: "2027-01-04", end: "2027-01-31", dates: ["2027-01-11 08:00", "2027-01-12 08:00", "2027-01-12 12:00", "2027-01-18 08:00"] });
  await save(c, change(null, [[k, pairs("Mo 08:00, Di 08:00, Di 12:00>Do 12:00")]]));
  assert.equal(plan(c, u), "01-11 08:00, 01-12 08:00, 01-12 12:00, 01-14 12:00");
  assert.deepEqual(times(await get(c, k.id)), ["2026-08-01: Mo 08:00, Di 08:00, Di 12:00", "2027-01-12: Mo 08:00, Di 08:00, Do 12:00"]);
});
test("Läuft in einer Sitzung von heute schon die Live-Präsentation, bleibt sie; eine Probe an einem früheren Tag oder für einen späteren hält keine fest. Gefragt wird nur bei Sitzungen von heute mit einer PDF", async () => {
  const c = await ctx("2027-01-12", "07:55"), k = await make(c, gym("8A", MODI)), u = one(c, k), ids = rows(c, "SELECT id FROM lessons WHERE unit_id=? ORDER BY lesson_date", u).map((l) => l.id);
  const body = change(null, [[k, pairs("Mo 08:00, Di 08:00>Do 08:00")]]), all = ["4: 01-12 08:00 → 01-14 08:00", "6: 01-19 08:00 → 01-21 08:00", "8: 01-26 08:00 → 01-28 08:00"];
  const seen = async (what, list) => assert.deepEqual(moves((await preview(c, body)).preview.units[0]), list, what);
  c.live.set(ids[3], Date.now());
  await seen("ohne PDF fragt niemand", all);
  assert.equal(c.asked.size, 0);
  for (const i of [2, 3, 4, 5]) file(c, ids[i]);
  c.live.set(ids[3], berlinTime("2027-01-11", "16:00")); c.live.set(ids[4], berlinTime("2027-01-11", "16:10")); c.live.set(ids[5], Date.now());   // nur geprobt und mit „Schließen“ verlassen
  await seen("geprobt ist nicht gehalten", all);
  c.live.set(ids[3], Date.now());   // Di, 12.01. läuft schon vor dem Beginn
  await seen("sie läuft", ["5: 01-18 08:00 → 01-14 08:00", "6: 01-19 08:00 → 01-18 08:00", "7: 01-25 08:00 → 01-21 08:00", "8: 01-26 08:00 → 01-25 08:00"]);
  assert.deepEqual([...c.asked], [ids[3]]);
  c.live.delete(ids[3]);
  await save(c, body);
  assert.equal(plan(c, u), "01-04 08:00, 01-05 08:00, 01-11 08:00, 01-14 08:00, 01-18 08:00, 01-21 08:00, 01-25 08:00, 01-28 08:00", "läuft sie nicht, ist sie noch beweglich");
});
test("Verliert die letzte Stunde hinter dem Ende einer Einheit ihren Termin, hat die Einheit auch keinen Stand von dort: Die Rahmendaten zeigen weiter ihren Stundenplan", async () => {
  const O = { start: "2026-12-01", end: "2026-12-20", dates: ["2026-12-15 08:00", "2027-01-15 08:00"] }, state = (c, u) => [plan(c, u), stored(c, u).before, stored(c, u).now];
  for (const klasse of [gym("8A", MODI), gs(MODI)]) {
    const c = await ctx(), k = await make(c, klasse), u = unit(c, k, O);
    await save(c, change(FROM, [[k, "out"]]), false);
    assert.deepEqual(state(c, u), ["12-15 08:00, –", "", MODI], "herausgenommen");
    const d = await ctx(), m = await make(d, klasse), v = unit(d, m, O), change2 = change(FROM, [[m, pairs(THU)]]);
    await save(d, change2, false);
    assert.deepEqual(state(d, v), ["12-15 08:00, 01-15 08:00", "bis 2027-01-12: " + MODI, "Di 08:00, Do 08:00"], "nur gespeichert: Die Stunde liegt noch dort");
    await catchUp(d, v);
    assert.deepEqual(state(d, v), ["12-15 08:00, 01-14 08:00", "bis 2027-01-12: " + MODI, "Di 08:00, Do 08:00"]);
    // verliert sie ihn danach auf einem anderen Weg, hier durch einen unterrichtsfreien Tag, zählt der Stand von dort ebenso wenig: Was die Lehrkraft in den Rahmendaten ändert, gilt
    await ok(d, "POST", "/free-days", { label: "Studientag", from: "2027-01-14", scope: m.subject === "gs" ? "gs" : "gym", shift: true });
    const { params, version } = (await ok(d, "GET", "/units/" + v)).unit;
    assert.deepEqual([plan(d, v), show(params.weekdays), params.before, rows(d, "SELECT revise FROM units WHERE id=?", v)[0].revise !== null], ["12-15 08:00, –", MODI, undefined, true]);
    await ok(d, "PATCH", "/units/" + v, { params: { ...params, weekdays: L("Mo 08:00, Mi 09:00") }, baseVersion: version });
    assert.deepEqual(state(d, v).slice(1), ["", "Mo 08:00, Mi 09:00"]);
  }
});
test("Bekommt sie von Hand wieder ein Datum hinter dem Ende, gilt dort auch der Stand von dort: Sie hat ihren Beginn, und er bleibt gespeichert – in der Sitzung, in der Tabelle der Einheit, im Plan von Claude und nach einer Krankmeldung dazwischen", async () => {
  const O = { start: "2026-12-01", end: "2026-12-20", dates: ["2026-12-15 08:00", "2027-01-15 08:00"] }, DAY = "2027-01-21", state = (c, u) => [plan(c, u), stored(c, u).before, stored(c, u).now], THERE = ["bis 2027-01-12: " + MODI, "Di 08:00, Do 08:00"];
  const lessonOf = (c, u, n) => rows(c, "SELECT id FROM lessons WHERE unit_id=? AND cancelled=0 AND title=?", u, "Stunde " + n)[0].id;
  const ways = { Sitzung: (c, u) => ok(c, "PATCH", "/lessons/" + lessonOf(c, u, 2), { date: DAY }),
    Tabelle: async (c, u) => { const x = (await ok(c, "GET", "/units/" + u)).unit; await ok(c, "PATCH", "/units/" + u, { rows: x.rows.map((r, i) => (i === 1 ? { ...r, date: DAY } : r)), baseVersion: x.version }); },
    // nur am Gymnasium (nach Position): Mit uid bleibt der Termin der gespeicherten Zeile
    Plan: async (c, u) => { const r = await mcp(c, "save_unit_plan", { unit_id: u, plan: { lernaufgabe: "Ziel", schritte: [{ titel: "A", beschreibung: "B" }] }, stunden: [1, 2].map((n) => ({ stundenfrage: "Stunde " + n, ablauf: ["neu"], ...(n === 2 ? { date: DAY } : {}) })) }); assert.ok(!r.isError, r.text); } };
  for (const klasse of [gym("8A", MODI), gs(MODI)]) for (const [way, act] of Object.entries(ways)) for (const sick of klasse.school === "gs" ? (way === "Plan" ? [] : [false, true]) : [false]) {
    const c = await ctx(), k = await make(c, klasse), u = unit(c, k, O), what = klasse.school + ", " + way + (sick ? ", krank" : "");
    await save(c, change(FROM, [[k, pairs(THU)]]));
    await ok(c, "POST", "/free-days", { label: "Studientag", from: "2027-01-14", scope: klasse.school, shift: true });
    assert.deepEqual(state(c, u), ["12-15 08:00, –", ...THERE], what);
    if (sick) {   // die Krankmeldung ändert nur die Ausfälle in den Rahmendaten, nie den Stundenplan
      const x = lessonOf(c, u, 1), { version } = await ok(c, "POST", "/lessons/" + x + "/cancel", { dryRun: true });
      await ok(c, "POST", "/lessons/" + x + "/cancel", { version, how: "shift" });
      assert.deepEqual([...state(c, u), stored(c, u).params.cancelled], ["–, –", ...THERE, [{ date: "2026-12-15", time: "08:00" }]], what);
    }
    await act(c, u);
    assert.deepEqual(state(c, u), [(sick ? "–" : "12-15 08:00") + ", 01-21 08:00", ...THERE], what);
  }
});
test("Entwurf: Er bekommt nur den neuen Stand – keine Termine, keinen Hinweis; mit Beginn und Ende verteilt ihn danach die Seite wie immer", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), a = unit(c, k, { dates: [null, null], lessons: false, status: "entwurf" }), b = unit(c, k, { start: "2027-02-01", dates: [null, null], lessons: false, status: "entwurf" });
  const p = await save(c, change(FROM, [[k, pairs("Mo 08:00>Do 08:00, Di 08:00")]]));
  assert.deepEqual(p.units.map((x) => [x.id, x.draft, x.touched, x.moves, x.undated]), [[a, true, true, [], []], [b, true, true, [], []]]);
  for (const id of [a, b]) assert.deepEqual([plan(c, id), stored(c, id).now, stored(c, id).before, stored(c, id).revise, stored(c, id).version], ["–, –", "Di 08:00, Do 08:00", "bis 2027-01-12: " + MODI, null, 4]);
});
test("Einheit ohne Beginn und ohne Ende: Ihre erste Stunde zählt als Beginn, das Schuljahr als Ende; ein unterrichtsfreier Tag dazwischen bleibt frei", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI));
  await ok(c, "POST", "/free-days", { label: "Studientag", from: "2027-01-14", scope: "gym", shift: true });
  for (const o of [{ start: null, end: null }, { start: "2027-01-04", end: null }, { start: null, end: "2027-01-31" }]) {
    const u = unit(c, k, { ...o, dates: JAN.slice(3) }), body = change(FROM, [[k, pairs("Mo 08:00>Do 08:00, Di 08:00")]]);
    const p = (await preview(c, body)).preview.units.find((x) => x.id === u);
    assert.deepEqual(moves(p), ["2: 01-18 08:00 → 01-19 08:00", "3: 01-19 08:00 → 01-21 08:00", "4: 01-25 08:00 → 01-26 08:00", "5: 01-26 08:00 → 01-28 08:00"], JSON.stringify(o));
    c.db.raw.prepare("DELETE FROM lessons WHERE unit_id=?").run(u); c.db.raw.prepare("DELETE FROM units WHERE id=?").run(u);
  }
});

/* ---------- Kriterium 4 und 5: ganz oder gar nicht ---------- */
const THU = "Mo 08:00>Do 08:00, Di 08:00", PRE = JAN.slice(0, 4).map((d) => d.slice(5)).join(", ");
async function three() {   // drei Klassen mit je einer Einheit, dazu eine neue Klasse mit A-Woche
  const c = await ctx(), k = await make(c, gym("8A", MODI)), m = await make(c, gym("9B", MODI)), g = await make(c, gs(MODI));
  return { c, k, m, g, u: one(c, k), v: one(c, m), w: one(c, g), body: change(FROM, [k, m, g].map((x) => [x, pairs(THU)]), { fresh: [gym("10C", "Fr 08:00 A")], schoolWeek: { gym: { monday: "2027-01-11", week: "A" } } }) };
}
test("Alles oder nichts: Ändert sich zwischen Lesen und Speichern eine Einheit, eine Klasse oder die A-/B-Woche, ist nichts gespeichert, weder Stundenplan noch neue Klasse", async () => {
  const run = (c, sql, ...a) => c.db.raw.prepare(sql).run(...a);
  const cases = { "abweichende Version unter mehreren Einheiten": ({ c, v }) => run(c, "UPDATE units SET version=version+1 WHERE id=?", v), "Einheit gelöscht": ({ c, w }) => { run(c, "DELETE FROM lessons WHERE unit_id=?", w); run(c, "DELETE FROM units WHERE id=?", w); },
    "Klasse geändert": ({ c, m }) => run(c, "UPDATE courses SET updated_at=updated_at+1 WHERE id=?", m.id), "weitere Einheit einer Klasse": ({ c, k }) => one(c, k), "die neue Klasse gibt es inzwischen": ({ c }) => make(c, gym("10C", "Fr 10:00")),
    "A-/B-Woche inzwischen anders beantwortet": ({ c }) => run(c, "INSERT INTO school_weeks(school, monday, week, created_at, updated_at) VALUES('gym', '2027-01-11', 'B', 1, 1)") };
  for (const [what, act] of Object.entries(cases)) {
    const x = await three(), p = await preview(x.c, x.body), r = await between(x.c, () => act(x), "POST", "/timetable", { ...x.body, check: p.check, shift: true });
    assert.deepEqual([r.status, r.code, r.same], [409, "unit_conflict", true], what);
    assert.equal(r.error, "Inzwischen hat sich etwas geändert – die Vorschau wird neu geladen.");
    if (!what.startsWith("die neue Klasse")) assert.equal((await save(x.c, x.body)).saved.ok, true, what + ": mit der neuen Vorschau geht es");
  }
});
test("Zwei Anfragen mit demselben neuen Grundschulkurs zur selben Zeit (zweimal getippt, zwei Geräte): Er entsteht einmal, die zweite wird abgelehnt", async () => {
  const c = await ctx(), body = change(FROM, [], { fresh: [gs("Do 08:00")] }), { check } = await preview(c, body), data = { ...body, check, shift: true };
  const r = await between(c, () => ok(c, "POST", "/timetable", data), "POST", "/timetable", data), list = (await ok(c, "GET", "/courses")).courses;
  assert.deepEqual([r.status, r.code, r.same, list.length, times(list[0])], [409, "unit_conflict", true, 1, ["2026-08-01: ", FROM + ": Do 08:00"]]);
  await rejects(c, 409, "exists", [["POST", "/timetable", data]]);
});
test("Alles oder nichts: Scheitert eine Anweisung, steht alles wie vorher – an jeder Tabelle", async () => {
  const { c, u, v, w, k, body } = await three(), p = await preview(c, body), data = { ...body, check: p.check, shift: true };
  for (const event of ["INSERT ON courses", "INSERT ON course_times", "UPDATE ON courses", "INSERT ON school_weeks", "UPDATE ON lessons", "UPDATE ON units"]) await breaks(c, event, "POST", "/timetable", data);
  await ok(c, "POST", "/timetable", data);
  for (const id of [u, v, w]) assert.equal(plan(c, id), AFTER);
  const list = (await ok(c, "GET", "/courses")).courses, fresh = list.find((x) => x.groupKey === "10C");
  assert.deepEqual([times(fresh), times(list.find((x) => x.id === k.id)), rows(c, "SELECT school, monday, week FROM school_weeks")], [["2026-08-01: ", FROM + ": Fr 08:00 A"], ["2026-08-01: " + MODI, FROM + ": Di 08:00, Do 08:00"], [{ school: "gym", monday: "2027-01-11", week: "A" }]]);
  // dieselbe Anfrage noch einmal (Antwort verloren): Die neue Klasse gibt es schon, und der Stand der anderen passt nicht mehr
  await rejects(c, 409, "exists", [["POST", "/timetable", data]]);
  await rejects(c, 409, "unit_conflict", [["POST", "/timetable", { ...data, fresh: undefined }]]);
});
/* Kennung eines Speicherns (key): Ging nur die Antwort verloren, liefert derselbe Auftrag sie noch einmal */
const ONE = "a1".repeat(8), TWO = "b2".repeat(8), THREE = "c3".repeat(8), keysIn = (c) => rows(c, "SELECT key FROM settings WHERE key GLOB 'timetable:*' ORDER BY key").map((x) => x.key.slice(10));
test("Ging nur die Antwort verloren, liefert derselbe Auftrag mit derselben Kennung sie noch einmal, und gespeichert wird nichts mehr – beim Stundenplan (auch beim Tausch zweier Termine), in einer Einheit und bei A- und B-Wochen", async () => {
  const c = await ctx(), k = await make(c, gym("8A", "Mo 08:00, Di 10:00")), u = unit(c, k, { start: "2027-01-04", end: "2027-01-31", weekdays: "Mo 08:00", dates: ["2027-01-04 08:00", "2027-01-18 08:00", "2027-01-25 08:00"] });
  const twice = async (method, path, data, key) => {
    const { check } = await preview(c, data), body = { ...data, check, ...(data.unitId ? {} : { shift: false }), key }, first = await ok(c, method, path, body), was = dump(c);
    assert.deepEqual([await ok(c, method, path, body), dump(c) === was], [first, true], path);
    assert.deepEqual([(await api(c, method, path, { ...body, key: THREE })).status, dump(c) === was], [409, true], "mit einer anderen Kennung ist es ein neuer Auftrag, und der passt nicht mehr");
    return first;
  };
  const a = await twice("POST", "/timetable", change(FROM, [[k, pairs("Mo 08:00>Di 10:00, Di 10:00>Mo 08:00")]]), ONE);
  assert.deepEqual([a.from, a.units, plan(c, u), stored(c, u).now], [FROM, [{ id: u, moved: 0, lost: 0, sized: 0, pending: true }], "01-04 08:00, 01-18 08:00, 01-25 08:00", "Di 10:00"]);
  const b = await twice("POST", "/timetable", { unitId: u, baseVersion: stored(c, u).version }, TWO);
  assert.deepEqual([b.units, plan(c, u)], [[{ id: u, moved: 2, lost: 0, sized: 0, pending: false }], "01-04 08:00, 01-19 10:00, 01-26 10:00"]);
  const { c: w, u: x, v: y } = await weeksWorld(), data = { school: "gym", monday: "2027-01-18", week: "A" }, { check } = await preview(w, data), body = { ...data, check, shift: true, key: ONE }, first = await ok(w, "PUT", "/school-weeks", body), was = dump(w);
  assert.deepEqual(first.units.map((z) => [z.id, z.moved]).sort(), [[x, 2], [y, 2]].sort());
  assert.deepEqual([await ok(w, "PUT", "/school-weeks", body), dump(w) === was], [first, true], "nicht „An den Terminen der Sitzungen hat sich nichts geändert“");
});
test("War der erste Versuch noch unterwegs, als der zweite mit derselben Kennung ankam, bekommen beide dieselbe Antwort, und gespeichert ist es einmal; ein anderer Auftrag wird abgelehnt", async () => {
  for (const [key, status] of [[ONE, 200], [TWO, 409]]) {
    const { c, u, v, w, body } = await three(), { check } = await preview(c, body), data = { ...body, check, shift: true, key: ONE };
    let first = null;
    const r = await between(c, async () => { first = await ok(c, "POST", "/timetable", data); }, "POST", "/timetable", { ...data, key });
    assert.deepEqual([r.status, r.same, r.units, [u, v, w].map((id) => plan(c, id))], [status, true, status === 200 ? first.units : undefined, [AFTER, AFTER, AFTER]]);
    assert.equal((await ok(c, "GET", "/courses")).courses.filter((k) => k.groupKey === "10C").length, 1);
  }
  // A- und B-Wochen: Kam der erste Versuch zwischen Nachsehen und Lesen an, ist an der Woche nichts mehr zu ändern – auch dann zählt seine Antwort
  const { c } = await weeksWorld(), data = { school: "gym", monday: "2027-01-18", week: "A" }, body = { ...data, check: (await preview(c, data)).check, shift: true, key: ONE }, db = c.db;
  let asked = false, first = null;
  const prepare = (sql) => { asked ||= sql === "SELECT value FROM settings WHERE key=?1"; return db.prepare(sql); }, batch = async (list) => { if (asked) first ||= await ok(c, "PUT", "/school-weeks", body); return db.batch(list); };
  const late = await api({ ...c, env: { ...c.env, DB: { ...db, prepare, batch } } }, "PUT", "/school-weeks", body);
  assert.deepEqual([late.status, late.units, first.units.map((x) => x.moved)], [200, first.units, [2, 2]]);
});
test("Aufgehoben wird die Antwort einen Tag lang, ohne Titel und Namen; ohne Kennung gar nicht, und scheitert das Speichern, gibt es auch keine", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), u = one(c, k, { title: "Demokratie" }), day = (d) => change(d, [[k, pairs(THU)]]), send = async (body, more) => ok(c, "POST", "/timetable", { ...body, check: (await preview(c, body)).check, shift: true, ...more });
  await breaks(c, "UPDATE ON units", "POST", "/timetable", { ...day(FROM), check: (await preview(c, day(FROM))).check, shift: true, key: ONE });
  assert.deepEqual(keysIn(c), []);
  const first = await send(day(FROM), { key: ONE }), [{ value }] = rows(c, "SELECT value FROM settings WHERE key=?", "timetable:" + ONE);
  assert.deepEqual([JSON.parse(value), /Demokratie|8A|Stunde/.test(value)], [{ at: Date.now(), answer: { from: FROM, units: [{ id: u, moved: 2, lost: 0, sized: 0, pending: false }] } }, false]);
  at("2027-01-08", "09:59");
  await send(change("2027-02-01", [[k, pairs("Do 08:00>Fr 08:00, Di 08:00")]]), { key: TWO });
  assert.deepEqual([keysIn(c), (await ok(c, "POST", "/timetable", { ...day(FROM), check: "egal", shift: true, key: ONE })).units], [[ONE, TWO], first.units]);
  at("2027-01-08", "10:01");
  await send(change("2027-02-01", [[k, pairs("Fr 08:00>Mi 08:00, Di 08:00")]]));
  assert.deepEqual(keysIn(c), [ONE, TWO], "ohne Kennung bleibt es dabei");
  rows(c, "INSERT INTO settings(key, value) VALUES('kaputt', '{') RETURNING key");   // eine unlesbare Einstellung hält das Aufräumen nicht auf
  await send(change("2027-02-01", [[k, pairs("Mi 08:00>Fr 08:00, Di 08:00")]]), { key: THREE });
  assert.deepEqual(keysIn(c), [TWO, THREE]);
});
test("Beginnt zwischen Vorschau und Speichern eine Sitzung, kommt ein freier Tag dazu oder startet die Live-Präsentation: 409, nichts gespeichert; mit der neuen Vorschau geht es", async () => {
  const c = await ctx("2027-01-12", "07:50"), k = await make(c, gym("8A", MODI)), u = one(c, k), body = change(null, [[k, pairs("Mo 08:00, Di 08:00>Do 08:00")]]);
  const stale = async (act) => { const { check } = await preview(c, body); await act(); await rejects(c, 409, "unit_conflict", [true, false].map((shift) => ["POST", "/timetable", { ...body, check, shift }])); };
  const id = rows(c, "SELECT id FROM lessons WHERE unit_id=? ORDER BY lesson_date", u)[3].id;
  await stale(() => { file(c, id); c.live.set(id, Date.now()); });   // Di, 12.01. läuft schon vor dem Beginn
  c.live.clear();
  await stale(() => at("2027-01-12", "08:01"));
  await stale(() => ok(c, "POST", "/free-days", { label: "Studientag", from: "2027-01-14", scope: "gym", shift: false }));
  await save(c, body);
  assert.equal(plan(c, u), PRE + ", 01-18 08:00, 01-21 08:00, 01-25 08:00, 01-28 08:00", "Di, 12.01. hat begonnen und bleibt; Do, 14.01. ist frei");
});

/* ---------- Kriterium 6: ab einem späteren Datum ---------- */
test("Änderung ab einem späteren Datum: Kalender, Druckaufträge und neue Einheiten rechnen vorher wie bisher und danach nach dem neuen Plan", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), u = one(c, k, { end: "2027-02-14" });
  await save(c, change("2027-02-01", [[k, pairs(THU)]]));
  assert.equal(plan(c, u), BEFORE, "alle Stunden liegen vor dem Stichtag");
  const week = async (monday) => { const d = await ok(c, "GET", "/schedule"); return P.weekSchedule(d.units, monday, { freeDays: d.freeDays, weeks: d.weeks }).days.flatMap((x) => x.timed.map((e) => x.date.slice(5) + " " + e.time)).join(", "); };
  assert.deepEqual([await week("2027-01-25"), await week("2027-02-01")], ["01-25 08:00, 01-26 08:00", "02-02 08:00, 02-04 08:00"]);
  const made = (await ok(c, "POST", "/units", { courseId: k.id, title: "Neu", params: { start: "2027-01-25", end: "2027-02-07" } })).unit;
  assert.equal(made.slots.map((s) => s.date.slice(5) + " " + s.time).join(", "), "01-25 08:00, 01-26 08:00, 02-02 08:00, 02-04 08:00");
  assert.equal((await ok(c, "POST", "/units", { courseId: k.id, title: "Danach", params: { start: "2027-02-08", end: "2027-02-14" } })).unit.slots.map((s) => s.date.slice(5)).join(", "), "02-09, 02-11");
  for (const [friday, next] of [["2027-01-22", "2027-01-25"], ["2027-01-29", "2027-02-02"]]) { at(friday, "15:00"); assert.equal((await ok(c, "GET", "/print-next")).date, next, "Druckaufträge am " + friday); }
});
test("Eine neue Änderung ab einem früheren oder demselben Tag ersetzt die spätere – auch bei einer Einheit, die erst danach beginnt; die Vorschau sagt es", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), u = one(c, k), v = unit(c, k, { title: "Februar", start: "2027-02-08", end: "2027-02-28", dates: ["2027-02-08 08:00", "2027-02-09 08:00", "2027-02-15 08:00"] });
  await save(c, change("2027-02-01", [[k, pairs("Mo 08:00>Mi 08:00, Di 08:00")]]));
  assert.deepEqual([plan(c, u), plan(c, v)], [BEFORE, "02-09 08:00, 02-10 08:00, 02-16 08:00"]);
  const p = await save(c, change(FROM, [[k, pairs(THU)]]));
  assert.deepEqual(p.classes[0].replaced.map((x) => [x.from, show(x.weekdays)]), [["2027-02-01", "Di 08:00, Mi 08:00"]]);
  assert.deepEqual(times(await get(c, k.id)), ["2026-08-01: " + MODI, FROM + ": Di 08:00, Do 08:00"]);
  assert.deepEqual([plan(c, u), plan(c, v)], [AFTER, "02-09 08:00, 02-11 08:00, 02-16 08:00"]);
  assert.deepEqual([stored(c, v).before, stored(c, v).revise.items.map((x) => x.date)], ["bis 2027-01-12: " + MODI, [FROM]], "der Eintrag zum späteren Tag ist ersetzt");
  const q = await save(c, change(FROM, [[k, pairs("Do 08:00>Fr 08:00, Di 08:00")]]));   // am selben Tag noch einmal
  assert.deepEqual(q.classes[0].replaced.map((x) => [x.from, show(x.weekdays)]), [[FROM, "Di 08:00, Do 08:00"]]);
  assert.deepEqual([plan(c, u), plan(c, v)], [PRE + ", 01-15 08:00, 01-19 08:00, 01-22 08:00, 01-26 08:00", "02-09 08:00, 02-12 08:00, 02-16 08:00"]);
  assert.deepEqual([times(await get(c, k.id)), stored(c, u).revise.items.map((x) => [x.date, x.moved])], [["2026-08-01: " + MODI, FROM + ": Di 08:00, Fr 08:00"], [[FROM, 2]]]);
  await save(c, change(FROM, [[k, pairs("Fr 08:00>Mo 08:00, Di 08:00")]]));   // zurück auf den alten Stundenplan: Der zweite Stand fällt weg
  assert.deepEqual([plan(c, u), times(await get(c, k.id)), stored(c, u).before, stored(c, u).now], [BEFORE, ["2026-08-01: " + MODI], "", MODI]);
});
test("Eine Einheit, die vor dem Stichtag endet, bleibt unberührt; wird sie danach verlängert, bekommt sie die neuen Termine (Rahmendaten, extend_unit), und die Seite kennt das neue Ende", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), o = { start: "2027-01-04", end: "2027-01-12", dates: [...JAN.slice(0, 4), null] }, u = unit(c, k, o), v = unit(c, k, o), all = () => JSON.stringify(rows(c, "SELECT * FROM units ORDER BY id").concat(rows(c, "SELECT * FROM lessons ORDER BY id"))), was = all();
  await save(c, change(FROM, [[k, pairs("Mo 08:00>Do 08:00 A, Di 08:00")]], { schoolWeek: { gym: { monday: "2027-01-11", week: "A" } } }));
  assert.equal(all(), was, "auch version und updated_at");
  const full = (await ok(c, "GET", "/units/" + u)).unit;
  assert.deepEqual(full.later.map((x) => [x.from, show(x.weekdays)]), [[FROM, "Di 08:00, Do 08:00 A"]]);
  assert.deepEqual(P.slotsAfterEnd(full.params, 3, Date.now(), full.later).map((s) => s.date), ["2027-01-14", "2027-01-19", "2027-01-26"], "Do nur in A-Wochen");
  const longer = (await ok(c, "PATCH", "/units/" + u, { params: { ...full.params, end: "2027-01-31" }, baseVersion: full.version })).unit;
  assert.deepEqual([stored(c, u).before, stored(c, u).now, longer.later], ["bis 2027-01-12: " + MODI, "Di 08:00, Do 08:00 A", undefined]);
  await ok(c, "PATCH", "/units/" + u, { rows: longer.rows, assignDates: true, baseVersion: longer.version });
  assert.equal(plan(c, u), PRE + ", 01-14 08:00");
  const { extendUnit, getUnit } = await import("../../worker/units.js"), r = await extendUnit(c.db, await getUnit(c.db, v), { baseVersion: 3, termine: 2 }, "claude", Date.now());
  assert.deepEqual([r.end, plan(c, v), stored(c, v).before, stored(c, v).now, r.free.map((s) => s.date)], ["2027-01-19", PRE + ", 01-14 08:00", "bis 2027-01-12: " + MODI, "Di 08:00, Do 08:00 A", ["2027-01-19"]]);
});

/* ---------- Kriterium 7: „Nur speichern“ und „Sitzungen jetzt verschieben“ ---------- */
const hints = (c, id) => ((stored(c, id).revise || {}).items || []).map((x) => x.date.slice(5) + " " + x.moved + (x.pending ? " steht aus" : "") + (x.done ? " erledigt" : ""));
const catchUp = (c, id) => save(c, { unitId: id, baseVersion: stored(c, id).version });
test("„Nur speichern“ bewegt keine Sitzung; „Sitzungen jetzt verschieben“ holt es nach – ab dem Tag des ältesten Eintrags, und nur der bleibt, jetzt mit dem Ergebnis", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), u = one(c, k), sessions = () => JSON.stringify(rows(c, "SELECT * FROM lessons ORDER BY id")), was = sessions();
  const r = await save(c, change(FROM, [[k, pairs(THU)]]), false);
  assert.deepEqual([r.saved.units, sessions(), plan(c, u)], [[{ id: u, moved: 0, lost: 0, sized: 0, pending: true }], was, BEFORE]);
  assert.deepEqual([times(await get(c, k.id)), stored(c, u).now, stored(c, u).before, hints(c, u)], [["2026-08-01: " + MODI, FROM + ": Di 08:00, Do 08:00"], "Di 08:00, Do 08:00", "bis 2027-01-12: " + MODI, ["01-13 0 steht aus"]]);
  await save(c, change("2027-01-25", [[k, pairs("Do 08:00>Fr 08:00 90, Di 08:00")]]), false);
  assert.deepEqual([hints(c, u), plan(c, u)], [["01-13 0 steht aus", "01-25 0 steht aus"], BEFORE]);
  await rejects(c, 409, "unit_conflict", [["POST", "/timetable/preview", { unitId: u, baseVersion: 3 }]]);
  const before = dump(c), p = await preview(c, { unitId: u, baseVersion: 5 });
  assert.deepEqual([dump(c), p.preview.kind, p.preview.from, moves(p.preview.units[0]), p.preview.units[0].lengths.map((x) => [x.n, x.to])], [before, "unit", FROM, ["5: 01-18 08:00 → 01-14 08:00", "7: 01-25 08:00 → 01-21 08:00"], []]);
  const done = await catchUp(c, u);
  assert.deepEqual([done.saved.units, plan(c, u), hints(c, u), stored(c, u).version], [[{ id: u, moved: 2, lost: 0, sized: 0, pending: false }], AFTER, ["01-13 2"], 6]);
  await rejects(c, 400, "bad_request", [["POST", "/timetable/preview", { unitId: u, baseVersion: 6 }]]);
  // eine Änderung, durch die alles wieder richtig liegt: Der ausstehende Eintrag fällt weg, und der Hinweis schließt sich
  const v = one(c, await make(c, gym("9B", MODI))), m = (await ok(c, "GET", "/courses")).courses.find((x) => x.groupKey === "9B");
  await save(c, change(FROM, [[m, pairs(THU)]]), false);
  await save(c, change(FROM, [[m, pairs("Do 08:00>Mo 08:00, Di 08:00")]]), false);
  assert.deepEqual([plan(c, v), hints(c, v), stored(c, v).revise.open], [BEFORE, [], false]);
});
test("„Sitzungen jetzt verschieben“ später: Es beginnt frühestens heute; auch „Termine neu verteilen“ holt das Verschieben nach", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), u = one(c, k), v = one(c, k, { title: "Zweite" });
  await save(c, change(FROM, [[k, pairs(THU)]]), false);
  at("2027-01-19", "12:00");   // Mo, 18.01. (Stunde 5) und Di, 19.01. (Stunde 6) sind gehalten
  const p = await catchUp(c, u);
  assert.deepEqual([p.from, plan(c, u), hints(c, u)], ["2027-01-19", PRE + ", 01-18 08:00, 01-19 08:00, 01-21 08:00, 01-26 08:00", ["01-13 1"]]);
  const w = (await ok(c, "GET", "/units/" + v)).unit;
  await ok(c, "PATCH", "/units/" + v, { rows: w.rows, assignDates: true, baseVersion: w.version });
  assert.deepEqual([plan(c, v), hints(c, v), stored(c, v).revise.open], [PRE + ", 01-18 08:00, 01-19 08:00, 01-21 08:00, 01-26 08:00", ["01-13 1"], true]);
});

/* ---------- Kriterium 9: A- und B-Wochen tauschen ---------- */
async function weeksWorld() {   // 11.01. = A-Woche am Gymnasium, 11.01. = B-Woche an der Grundschule
  const c = await ctx(), k = await make(c, gym("8A", "Mo 08:00 A, Di 08:00", { schoolWeek: { monday: "2027-01-11", week: "A" } })), m = await make(c, gym("9B", "Do 10:00 B")), o = await make(c, gym("10C", "Fr 08:00")), g = await make(c, gs("Mo 09:00 B", { schoolWeek: { monday: "2027-01-11", week: "B" } }));
  const span = { start: "2027-01-11", end: "2027-02-14" };
  return { c, k, m, o, g, u: unit(c, k, { ...span, dates: ["2027-01-11 08:00", "2027-01-12 08:00", "2027-01-19 08:00", "2027-01-25 08:00", "2027-01-26 08:00"] }), v: unit(c, m, { ...span, dates: ["2027-01-21 10:00", "2027-02-04 10:00"] }),
    x: unit(c, o, { ...span, dates: ["2027-01-15 08:00", "2027-01-22 08:00"] }), y: unit(c, g, { ...span, dates: ["2027-01-11 09:00", "2027-01-25 09:00"] }) };
}
const letters = (c, school = "gym") => rows(c, "SELECT monday, week FROM school_weeks WHERE school=? ORDER BY monday", school).map((w) => w.monday.slice(5) + " " + w.week).join(", ");
test("A-/B-Woche tauschen: Es gilt für alle Klassen der Schule ab der gewählten Woche, vorher bleibt alles; nur Einheiten mit A-/B-Terminen ändern sich, und dieselbe Anfrage noch einmal ändert nichts mehr", async () => {
  const { c, k, m, u, v, x, y } = await weeksWorld(), rest = () => JSON.stringify([x, y].flatMap((id) => rows(c, "SELECT * FROM units WHERE id=?", id).concat(rows(c, "SELECT * FROM lessons WHERE unit_id=?", id))).concat(rows(c, "SELECT * FROM courses"), rows(c, "SELECT * FROM course_times"))), was = rest();
  const p = await swap(c, "gym", "2027-01-20", "A");   // ein Mittwoch: Es gilt seine Woche
  assert.deepEqual([p.kind, p.from, p.weeks, p.classes], ["week", "2027-01-18", { school: "gym", monday: "2027-01-18", week: "A", changed: true, replaced: [] }, []]);
  assert.deepEqual([letters(c), letters(c, "gs")], ["01-11 A, 01-18 A", "01-11 B"]);
  assert.equal(plan(c, u), "01-11 08:00, 01-12 08:00, 01-18 08:00, 01-19 08:00, 01-26 08:00", "Mo, 18.01. ist jetzt eine A-Woche, Mo, 25.01. nicht mehr");
  assert.deepEqual([plan(c, v), rest()], ["01-28 10:00, 02-11 10:00", was], "andere Schule, Klassen ohne A-/B-Termine, course_times und courses bleiben unberührt");
  assert.deepEqual([stored(c, u).now, stored(c, u).before, hints(c, u), hints(c, v)], ["Mo 08:00 A, Di 08:00", "", ["01-18 2"], ["01-18 2"]]);
  const again = dump(c), q = await swap(c, "gym", "2027-01-18", "A");
  assert.deepEqual([q.weeks.changed, q.units, q.saved.units, dump(c)], [false, [], [], again]);
  assert.deepEqual([times(await get(c, k.id)), times(await get(c, m.id))], [["2026-08-01: Mo 08:00 A, Di 08:00"], ["2026-08-01: Do 10:00 B"]]);
});
test("A-/B-Woche tauschen auf und vor dem Montag der ersten Zeile: Die Wochen davor behalten ihren Buchstaben; ein späterer Tausch fällt weg, und die Vorschau sagt es", async () => {
  const swapped = ["01-12 08:00, 01-18 08:00, 01-19 08:00, 01-26 08:00, 02-01 08:00", "01-14 10:00, 01-28 10:00"];
  for (const [monday, week, want] of [["2027-01-11", "B", "01-04 B, 01-11 B"], ["2027-01-04", "A", "12-28 A, 01-04 A"]]) {
    const { c, u, v } = await weeksWorld();
    await swap(c, "gym", monday, week);
    assert.deepEqual([letters(c), plan(c, u), plan(c, v)], [want, ...swapped], monday);
  }
  const { c, u, v } = await weeksWorld();
  await swap(c, "gym", "2027-01-18", "A");
  const p = await swap(c, "gym", "2027-01-11", "B");
  assert.deepEqual([p.weeks.replaced, letters(c), plan(c, u), plan(c, v)], [[{ monday: "2027-01-18", week: "A" }], "01-04 B, 01-11 B", ...swapped]);
});
test("A-/B-Woche der laufenden Woche tauschen: Einen Klausurtermin, der schon vorbei ist, nennt die Vorschau nicht mehr", async () => {
  const { c, k } = await weeksWorld(), of = (exam) => unit(c, k, { start: "2027-01-11", end: "2027-02-14", exam, title: exam, dates: ["2027-01-19 08:00"] }), past = of("2027-01-11"), due = of("2027-01-25");
  at("2027-01-13");   // Mittwoch: Der Tausch gilt ab Montag, 11.01.
  const p = (await preview(c, { school: "gym", monday: "2027-01-11", week: "B" })).preview;
  assert.deepEqual([p.from, ...[past, due].map((id) => p.units.find((x) => x.id === id).exam)], ["2027-01-11", null, "2027-01-25"]);
});
test("A-/B-Woche tauschen mit „Nur speichern“: Die Wochen gelten, die Sitzungen bleiben, und der Hinweis bietet das Verschieben an; ein zweiter Tausch zurück räumt ihn wieder ab", async () => {
  const { c, u, v } = await weeksWorld(), before = [plan(c, u), plan(c, v)];
  const p = await swap(c, "gym", "2027-01-18", "A", false);
  assert.deepEqual([p.saved.units.map((x) => x.pending), letters(c), plan(c, u), plan(c, v), hints(c, u)], [[true, true], "01-11 A, 01-18 A", ...before, ["01-18 0 steht aus"]]);
  await catchUp(c, v);
  assert.deepEqual([plan(c, v), hints(c, v)], ["01-28 10:00, 02-11 10:00", ["01-18 2"]]);
  await swap(c, "gym", "2027-01-18", "B", false);
  assert.deepEqual([letters(c), hints(c, u), stored(c, u).revise.open, hints(c, v), stored(c, v).revise.open], ["01-11 A, 01-18 B", [], false, ["01-18 0 steht aus"], true]);
  await rejects(c, 409, "unit_conflict", [["PUT", "/school-weeks", { school: "gym", monday: "2027-01-25", week: "B", check: "veraltet", shift: true }]]);
});

/* ---------- Kriterium 10: herausnehmen, zurückkehren, neue Klassen ---------- */
test("Klasse herausnehmen: Bei beiden Knöpfen verlieren ihre kommenden Sitzungen nur den Termin, gelöscht wird nichts; kehrt sie zurück, werden sie wieder verteilt", async () => {
  for (const shift of [true, false]) for (const out of ["out", pairs("Mo 08:00>, Di 08:00>")]) {
    const c = await ctx(), k = await make(c, gym("8A", MODI)), u = one(c, k), count = () => rows(c, "SELECT (SELECT COUNT(*) FROM lessons) AS l, (SELECT COUNT(*) FROM units) AS u, (SELECT COUNT(*) FROM courses) AS k")[0], was = count();
    const p = await save(c, change(FROM, [[k, out]]), shift);
    assert.deepEqual([p.classes[0].out, p.units[0].undated.map((x) => x.n), moves(p.units[0])[0], p.units[0].offer], [true, [5, 6, 7, 8], "5: 01-18 08:00 → –", null]);
    assert.deepEqual([plan(c, u), count(), times(await get(c, k.id))], [PRE + ", –, –, –, –", was, ["2026-08-01: " + MODI, FROM + ": "]]);
    assert.deepEqual([p.saved.units[0].pending, hints(c, u), stored(c, u).revise.undated.length, stored(c, u).now], [false, ["01-13 0"], 4, ""], "nichts steht aus: Die Stunden sind schon ohne Termin");
    await save(c, change("2027-01-18", [[k, pairs(">Mo 08:00, >Do 08:00")]]));
    assert.deepEqual([plan(c, u), hints(c, u), count()], [PRE + ", 01-18 08:00, 01-21 08:00, 01-25 08:00, 01-28 08:00", ["01-13 0", "01-18 4"], was]);
  }
});
test("Klasse kehrt zurück: auch eine Einheit ohne Ende und ohne Sitzungen; endete eine in der Zwischenzeit, bietet die Vorschau an, sie zu verlängern", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), open = unit(c, k, { start: "2027-01-04", dates: JAN.slice(0, 6), lessons: false, title: "Offen" }), m = await make(c, gym("9B", MODI)), ended = one(c, m, { end: "2027-01-26", title: "Zu Ende" }), full = one(c, m, { end: "2027-01-12", dates: JAN.slice(0, 4), title: "Fertig" });
  await save(c, change(FROM, [[k, "out"], [m, "out"]]));
  assert.deepEqual([plan(c, open), plan(c, ended)], [PRE + ", –, –", PRE + ", –, –, –, –"]);
  const body = change("2027-02-01", [k, m].map((x) => [x, pairs(">Mo 08:00, >Do 08:00")])), p = (await preview(c, body)).preview, x = p.units.find((y) => y.id === ended);
  assert.deepEqual([x.touched, x.moves, x.undated.length, x.offer, p.units.some((y) => y.id === full)], [false, [], 4, { end: "2027-02-11", rest: 0 }, false], "ohne Stunden ohne Termin gibt es nichts anzubieten");
  const r = await save(c, { ...body, extend: [ended] });
  assert.deepEqual([plan(c, open), plan(c, ended), stored(c, ended).end, stored(c, open).end], [PRE + ", 02-01 08:00, 02-04 08:00", PRE + ", 02-01 08:00, 02-04 08:00, 02-08 08:00, 02-11 08:00", "2027-02-11", null]);
  assert.deepEqual(r.units.find((y) => y.id === ended).extended, true);
  assert.equal(plan(c, full), PRE);
});
test("„+ Klasse oder Kurs“: Die neue Klasse entsteht mit dem Stundenplan ab dem gewählten Tag, davor hat sie keinen – Gymnasium, gemischter Kurs, Grundschule; am 1. August ohne leeren Stand", async () => {
  const c = await ctx(), kurs = { school: "gym", subject: "evrel", groupKey: "8-K", members: ["8A", "8B"], weekdays: L("Mi 09:50 45"), classSize: 20 };
  const body = change(FROM, [], { fresh: [gym("9A", "Fr 08:00"), kurs, gs("Do 08:00 45", { grade: 4, classes: ["b"] })] }), before = dump(c), p = await preview(c, body);
  assert.deepEqual([dump(c), p.preview.classes.map((x) => [x.id, x.label, show(x.next), x.fresh])], [before, [[null, "9A (Politik und Wirtschaft)", "Fr 08:00", true], [null, "Kurs Jg. 8 (Evangelische Religion)", "Mi 09:50 45", true], [null, "Religion · Jahrgang 4 (Klasse 4b)", "Do 08:00 45", true]]]);
  await ok(c, "POST", "/timetable", { ...body, check: p.check, shift: true });
  const list = (await ok(c, "GET", "/courses")).courses;
  assert.deepEqual(list.map((x) => [x.school, x.groupKey.slice(0, 3), x.schoolYear, x.classSize, times(x).join(" | ")]).sort(), [["gs", list.find((x) => x.school === "gs").id.slice(0, 3), "2026/27", 18, "2026-08-01:  | " + FROM + ": Do 08:00 45"], ["gym", "8-K", "2026/27", 20, "2026-08-01:  | " + FROM + ": Mi 09:50 45"], ["gym", "9A", "2026/27", 24, "2026-08-01:  | " + FROM + ": Fr 08:00"]].sort());
  assert.deepEqual(list.find((x) => x.groupKey === "8-K").members, ["8A", "8B"]);
  await rejects(c, 409, "exists", [["POST", "/timetable/preview", change(FROM, [], { fresh: [gym("9A", "Mo 08:00")] })], ["POST", "/timetable/preview", change(FROM, [], { fresh: [gs("Mo 08:00", { grade: 4, classes: ["b"] })] })]]);
  await save(c, change("2027-08-01", [], { fresh: [gym("10A", "Fr 08:00")] }));
  assert.deepEqual(times((await ok(c, "GET", "/courses")).courses.find((x) => x.groupKey === "10A" && x.schoolYear === "2027/28")), ["2027-08-01: Fr 08:00"]);
  // eine vorhandene Klasse ohne Termine kommt mit „+ Termin“ dazu
  const e = await make(c, gym("8C", ""));
  await save(c, change(FROM, [[e, pairs(">Fr 10:00")]]));
  assert.deepEqual(times(await get(c, e.id)), ["2026-08-01: ", FROM + ": Fr 10:00"]);
});
test("Ein gemischter Kurs, dessen Klassen schon Einheiten, Sitzungen oder Termine haben oder in derselben Eingabe welche bekommen, entsteht zuerst auf der Seite der Klassen – hier fiele sonst ihr Stundenplan still weg; ein leerer Eintrag stört nicht", async () => {
  const kurs = { school: "gym", subject: "evrel", groupKey: "8-K", members: ["8A"], weekdays: L("Mi 09:50"), classSize: 20 }, world = async (w) => { const c = await ctx(); return { c, a: await make(c, { ...gym("8A", w), subject: "evrel" }) }; };
  const no = async (c, list = []) => { const r = await rejects(c, 400, "bad_request", [["POST", "/timetable/preview", change(FROM, list, { fresh: [kurs] })]]); assert.ok(r.error.includes("„Klassen & Unterrichtseinheiten“"), r.error); };
  for (const [w, act] of [["", ({ a }) => [[a, pairs(">Do 08:00")]]], [MODI, () => []], ["", ({ c, a }) => { unit(c, a); return []; }], ["", ({ c, a }) => { lesson(c, a); return []; }], [MODI, async ({ c, a }) => { await save(c, change(null, [[a, "out"]])); return []; }]]) {
    const x = await world(w);
    await no(x.c, await act(x));
  }
  const { c } = await world("");
  await save(c, change(FROM, [], { fresh: [kurs] }));
  assert.deepEqual((await ok(c, "GET", "/courses")).courses.map((k) => [k.groupKey, k.members, times(k)]), [["8-K", ["8A"], ["2026-08-01: ", FROM + ": Mi 09:50"]]]);
});

/* ---------- Q-Phase: ein Eintrag für beide Halbjahre ---------- */
test("Q-Phase: Eine Einheit des ersten Halbjahres endet ohne eigenes Ende mit ihm; eine des zweiten beginnt frühestens danach", async () => {
  const c = await ctx(), q = await make(c, gym("Q12-LK", MODI)), a = unit(c, q, { klass: "Q1-LK", start: "2027-01-04", dates: [...JAN, null, null] }), b = unit(c, q, { klass: "Q2-LK", start: "2027-02-01", dates: ["2027-02-01 08:00", "2027-02-02 08:00", "2027-02-08 08:00"] });
  const p = await save(c, change(FROM, [[q, pairs(THU)]]));
  assert.deepEqual([plan(c, a), plan(c, b)], [AFTER + ", 01-28 08:00, –", "02-02 08:00, 02-04 08:00, 02-09 08:00"]);
  assert.deepEqual([p.units.length, p.units.find((x) => x.id === a).undated.map((x) => x.n)], [2, [10]]);
  await save(c, change("2027-02-01", [[q, "out"]]));
  assert.deepEqual([plan(c, a), plan(c, b), stored(c, a).now], [AFTER + ", 01-28 08:00, –", "–, –, –", "Di 08:00, Do 08:00"], "das erste Halbjahr ist am 1. Februar vorbei");
});

test("Q-Phase: Zieht eine Einheit ohne Ende in das zweite Halbjahr um, bekommt sie auch, was sich dort am Stundenplan ihrer Klasse ändert; mit eigenem Ende bleibt sie, wie sie ist", async () => {
  const c = await ctx(), q = await make(c, gym("Q12-LK", MODI)), move = (u, params) => ok(c, "PATCH", "/units/" + u, { klass: "Q2-LK", ...(params ? { params: stored(c, u).params } : {}), baseVersion: stored(c, u).version });
  await save(c, change("2027-02-15", [[q, pairs(THU)]]));
  const NEXT = ["Di 08:00, Do 08:00", "bis 2027-02-14: " + MODI], of = (u) => { const s = stored(c, u); return s.before ? [s.now, s.before] : [s.now]; };
  for (const params of [true, false]) {
    const made = (await ok(c, "POST", "/units", { courseId: q.id, klass: "Q1-LK", title: "Ohne Ende", params: {} })).unit.id, fixed = unit(c, q, { klass: "Q1-LK", start: "2027-01-11", end: "2027-01-31", title: "Mit Ende" });
    assert.deepEqual([of(made), of(fixed)], [[MODI], [MODI]], "im ersten Halbjahr gilt die Änderung ab dem 15. Februar nicht");
    await move(made, params); await move(fixed, params);
    assert.deepEqual([of(made), of(fixed)], [NEXT, [MODI]], params ? "Rahmendaten und Halbjahr zusammen, wie die Seite sie schickt" : "nur das Halbjahr");
  }
});
test("Klasse kehrt mit ganz anderen Terminen zurück: Eine frühere Einheit ohne Ende läuft nicht neben der jetzigen – sie bekommt alle", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), old = unit(c, k, { start: "2026-09-01", dates: ["2026-09-01 08:00", "2026-09-07 08:00"], title: "Davor" }), u = one(c, k);
  await save(c, change("2027-01-13", [[k, "out"]]));
  await save(c, change("2027-01-18", [[k, pairs(">Mi 10:00, >Do 08:00, >Fr 08:00")]]));
  assert.deepEqual([stored(c, u).now, plan(c, u), plan(c, old)], ["Mi 10:00, Do 08:00, Fr 08:00", PRE + ", 01-20 10:00, 01-21 08:00, 01-22 08:00, 01-27 10:00", "09-01 08:00, 09-07 08:00"]);
});

/* ---------- Was die Vorschau außerdem nennt (DM 6) ---------- */
test("Die Vorschau nennt Selbstlern-Phasen, Klausurtermin, Sitzungen ohne Einheit, eigene und fehlende Termine, geänderte Längen und das Verlängern", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), u = one(c, k, { end: "2027-01-26", exam: "2027-01-25", weekdays: MODI + ", Fr 12:00", title: "Eigener Termin" }), v = unit(c, k, { start: "2027-02-01", end: "2027-02-28", weekdays: "Di 08:00", dates: ["2027-02-02 08:00"], title: "Nur dienstags" });
  const ids = rows(c, "SELECT id FROM lessons WHERE unit_id=? ORDER BY lesson_date", u).map((l) => l.id), free = lesson(c, k, { title: "Lose Sitzung", lesson_date: "2027-01-20", start_time: "08:00" });
  lesson(c, k, { title: "Früher", lesson_date: "2027-01-08" }); lesson(c, k, { title: "Ausfall", lesson_date: "2027-01-20", cancelled: 1 });
  c.db.raw.prepare("INSERT INTO substitutes(lesson_id, status, proposal, created_at, updated_at) VALUES(?, 'selbstlern', '{}', 1, 1), (?, 'vorschlag', '{}', 1, 1)").run(ids[3], ids[5]);
  const p = (await preview(c, change(FROM, [[k, pairs("Mo 08:00>Do 08:00 90, Di 08:00")]]))).preview, x = p.units.find((y) => y.id === u), y = p.units.find((z) => z.id === v);
  assert.deepEqual([show(x.own), x.part, x.exam, x.touched], ["Fr 12:00", false, "2027-01-25", true]);
  assert.deepEqual(moves(x), ["5: 01-18 08:00 → 01-14 08:00", "6: 01-19 08:00 → 01-15 12:00", "7: 01-25 08:00 → 01-19 08:00", "8: 01-26 08:00 → 01-21 08:00"]);
  assert.deepEqual(x.lengths.map((g) => [g.n, g.to]), [[5, 90], [8, 90]]);
  assert.deepEqual([y.touched, y.part, show(y.old), show(y.next), y.moves], [false, true, "Di 08:00", "Di 08:00", []], "sie bekommt den neuen Donnerstag nicht, die Vorschau nennt sie trotzdem");
  // Di, 12.01. ist eine Selbstlern-Phase: Ihr Termin bleibt, die folgende Sitzung liegt jetzt am 14. statt am 18.01.
  assert.deepEqual(p.selbstlern.map((s) => [s.lessonId, s.from.date, s.to.date, s.nextFrom.date, s.nextTo.date]), [[ids[3], "2027-01-12", "2027-01-12", "2027-01-18", "2027-01-14"]]);
  assert.deepEqual(p.loose.map((l) => [l.lessonId, l.label, l.title, l.date]), [[free, "8A (Politik und Wirtschaft)", "Lose Sitzung", "2027-01-20"]]);
  // zu wenige Termine: höchstens bis vor die nächste Einheit
  const w = change(FROM, [[k, pairs("Mo 08:00>, Di 08:00")]]), q = (await preview(c, w)).preview.units.find((z) => z.id === u);
  assert.deepEqual([q.undated.map((z) => z.n), q.offer, q.extended], [[], null, false], "mit dem eigenen Freitag reichen die Termine");
});
test("Selbstlern-Phasen in der Vorschau: auch eine vergangene, wenn sich ihre folgende Sitzung ändert; am selben Tag zählt der Beginn; folgt noch eine Phase, zählt auch die nächste Sitzung mit der Lehrkraft", async () => {
  const c = await ctx("2027-01-13", "07:00"), k = await make(c, gym("8A", MODI)), noon = lesson(c, k, { title: "Mittags", lesson_date: "2027-01-11", start_time: "12:00" }), u = one(c, k);
  const ids = rows(c, "SELECT id FROM lessons WHERE unit_id=? ORDER BY lesson_date", u).map((l) => l.id), phase = (id) => c.db.raw.prepare("INSERT INTO substitutes(lesson_id, status, proposal, created_at, updated_at) VALUES(?, 'selbstlern', '{}', 1, 1)").run(id);
  const seen = async () => (await preview(c, change(null, [[k, pairs(THU)]]))).preview.selbstlern.map((s) => [ids.indexOf(s.lessonId) + 1, s.from.date.slice(5), s.to.date.slice(5), s.nextFrom.date.slice(5), s.nextTo.date.slice(5), s.own]);
  phase(ids[3]); phase(ids[1]);
  assert.deepEqual(await seen(), [[4, "01-12", "01-12", "01-18", "01-14", false]], "Di, 12.01. ist vorbei; nach Di, 05.01. ändert sich nichts");
  phase(ids[2]);   // Mo, 11.01. um 8 Uhr: Es folgt die Sitzung um 12 Uhr, obwohl sie früher angelegt ist; ihr Termin bleibt
  assert.deepEqual(await seen(), [[4, "01-12", "01-12", "01-18", "01-14", false]].concat([[3, "01-11", "01-11", "01-18", "01-14", true]]).sort((a, b) => a[0] - b[0]), "die nächste mit der Lehrkraft liegt nach der Phase vom 12.");
  assert.ok(noon);
});
test("Reichen die Termine nicht, bietet die Vorschau an, das Ende zu verlängern – höchstens bis vor die nächste Einheit der Klasse; gewählt gilt es, sonst bleiben die letzten Stunden ohne Termin", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), u = one(c, k, { end: "2027-01-26" }), body = change(FROM, [[k, pairs("Mo 08:00>, Di 08:00")]]), v = unit(c, k, { start: "2027-02-08", end: "2027-02-28", dates: ["2027-02-08 08:00", "2027-02-09 08:00"], title: "Danach" });
  let x = (await preview(c, body)).preview.units.find((y) => y.id === u);
  assert.deepEqual([x.undated.map((y) => y.n), x.offer, x.end, x.extended], [[7, 8], { end: "2027-02-02", rest: 1 }, "2027-01-26", false]);
  const more = { ...body, extend: [u] }, p = await preview(c, more);
  x = p.preview.units.find((y) => y.id === u);
  assert.deepEqual([x.undated.map((y) => y.n), x.offer, x.extended], [[8], { end: "2027-02-02", rest: 1 }, true]);
  await rejects(c, 409, "unit_conflict", [["POST", "/timetable", { ...body, check: p.check, shift: true }]]);   // ohne das Häkchen ist es ein anderes Ergebnis
  await ok(c, "POST", "/timetable", { ...more, check: p.check, shift: true });
  assert.deepEqual([plan(c, u), stored(c, u).end, plan(c, v), stored(c, v).end], [PRE + ", 01-19 08:00, 01-26 08:00, 02-02 08:00, –", "2027-02-02", "02-09 08:00, 02-16 08:00", "2027-02-28"]);
});

test("Auch bei einem Entwurf nennt die Vorschau einen Klausurtermin, der nicht mehr auf einem Unterrichtstag liegt", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), of = (exam) => unit(c, k, { exam, title: "Entwurf " + exam }), a = of("2027-01-25"), b = of("2027-01-26"), d = of("2027-01-11");
  const p = (await preview(c, change(FROM, [[k, pairs(THU)]]))).preview, x = (id) => { const u = p.units.find((y) => y.id === id); return [u.draft, u.exam]; };
  assert.deepEqual([x(a), x(b), x(d)], [[true, "2027-01-25"], [true, null], [true, null]], "Montag fällt weg, Dienstag bleibt, der 11.01. liegt vor dem Stichtag");
});
test("Ein Ende vor dem Beginn ist keines: Die Einheit bekommt den neuen Stundenplan und ihre Stunden Termine wie ohne Ende; „Termine neu verteilen“ und die Rahmendaten lassen beides stehen", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), WRONG = "2026-01-31", u = unit(c, k, { start: "2027-01-11", end: WRONG, dates: [null, null, null] }), draft = unit(c, k, { start: "2027-01-11", end: WRONG, dates: [null], lessons: false, status: "entwurf" });
  const p = await save(c, change(FROM, [[k, pairs(THU)]])), state = (id) => { const x = stored(c, id); return [x.before, x.now, x.end]; }, BOTH = ["bis 2027-01-12: Mo 08:00, Di 08:00", "Di 08:00, Do 08:00", WRONG];
  const patch = async (more) => { const x = (await ok(c, "GET", "/units/" + u)).unit; await ok(c, "PATCH", "/units/" + u, { baseVersion: x.version, ...more(x) }); };
  assert.deepEqual([p.units.map((x) => [x.id, x.draft, x.end, x.offer]), plan(c, u), state(u)], [[[u, false, null, null], [draft, true, null, null]], "01-14 08:00, 01-19 08:00, 01-21 08:00", BOTH]);
  assert.deepEqual([plan(c, draft), state(draft)], ["–", BOTH], "der Entwurf bekommt nur den neuen Stand");
  await patch((x) => ({ rows: x.rows, assignDates: true }));
  assert.deepEqual([plan(c, u), state(u)], ["01-11 08:00, 01-12 08:00, 01-14 08:00", BOTH]);
  // beide Stände stehen auch in den Angaben für Claude; Speichern der Rahmendaten kappt keinen, auch ohne eine Stunde mit Datum
  assert.match((await mcp(c, "get_unit", { unit_id: u })).text, /Stundenplan: bis 12\.01\.: .*ab 13\.01\.: /);
  await patch((x) => ({ rows: x.rows.map((r) => ({ ...r, date: null, time: null })), params: { ...stored(c, u).params, notes: "Notiz" } }));
  assert.deepEqual([plan(c, u), state(u)], ["–, –, –", BOTH]);
  // verlängern lässt sich nur ein richtiges Ende
  const r = await mcp(c, "extend_unit", { unit_id: u, base_version: stored(c, u).version, termine: 1 });
  assert.ok(r.isError && r.text.includes("Das Ende der Einheit liegt in den Rahmendaten vor ihrem Beginn"), r.text);
  // eine neue Einheit übernimmt auch so alle Stände ihrer Klasse
  const n = (await ok(c, "POST", "/units", { subject: "powi", klass: "8A", courseId: k.id, title: "Neu", params: { start: "2027-01-11", end: WRONG } })).unit;
  assert.deepEqual(state(n.id), BOTH);
});
test("Ein Ende vor dem Beginn zählt auch in den Angaben für Claude und in der Einheit wie ein fehlendes: kein falscher Zeitraum, keine unterrichtsfreien Tage dazu", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), of = (end) => unit(c, k, { start: "2027-01-11", end, dates: [null] });
  for (const [from, label] of [["2026-06-15", "Hitzefrei"], ["2027-01-19", "Pädagogischer Tag"]]) await ok(c, "POST", "/free-days", { from, to: from, label, scope: "gym", shift: false });
  const seen = async (id) => {
    const { params } = (await ok(c, "GET", "/units/" + id)).unit, texts = [(await mcp(c, "get_unit", { unit_id: id })).text, P.paramsText(params)];   // Claude über den Konnektor und im Prompt
    return [...texts.map((t) => [t.match(/Zeitraum der Einheit: (.*?) \(/)[1], ["Hitzefrei", "Pädagogischer Tag"].filter((x) => t.includes(x))]), P.freeDaysInRange(params).map((x) => x.label)];
  };
  const OPEN = ["Mo, 11.01.2027 bis ?", []], RIGHT = ["Mo, 11.01.2027 bis So, 31.01.2027", ["Pädagogischer Tag"]];
  assert.deepEqual([await seen(of("2026-02-01")), await seen(of(null)), await seen(of("2027-01-31"))], [[OPEN, OPEN, []], [OPEN, OPEN, []], [RIGHT, RIGHT, ["Pädagogischer Tag"]]]);
});

/* ---------- Rahmendaten einer Einheit (A7) und Verlängern (DM 4.3) ---------- */
test("Rahmendaten: Ein früherer Stand der Einheit lässt sich mit seinem „bis“ ändern, nie sein Datum; Vergangenes und Unbekanntes wird abgelehnt", async () => {
  const c = await ctx(), k = await make(c, gym("8A", MODI)), u = unit(c, k, { start: "2026-09-01", end: "2027-03-31", weekdays: "Do 08:00", before: [{ until: "2026-12-31", weekdays: L("Fr 08:00") }, { until: "2027-01-31", weekdays: L("Di 08:00") }], dates: ["2027-01-12 08:00", "2027-02-04 08:00"] });
  const patch = (times, more = {}) => ["PATCH", "/units/" + u, { times, params: stored(c, u).params, baseVersion: stored(c, u).version, ...more }], was = "bis 2026-12-31: Fr 08:00 | bis 2027-01-31: ";
  await rejects(c, 400, "bad_request", [patch({}), patch([null]), patch([{ until: "x", weekdays: [] }]), patch([{ until: "2027-01-31", weekdays: [{ day: 9 }] }]), patch([{ until: "2026-12-31", weekdays: L("Mo 08:00") }]), patch([{ until: "2027-01-31", weekdays: L("Mi 08:00") }], { params: undefined })]);
  await rejects(c, 409, "unit_conflict", [patch([{ until: "2027-01-30", weekdays: L("Mi 08:00") }]), patch([{ until: "2027-01-31", weekdays: L("Mi 08:00") }], { baseVersion: 2 })]);
  await ok(c, ...patch([{ until: "2026-12-31", weekdays: L("Fr 08:00") }, { until: "2027-01-31", weekdays: L("Mi 08:00") }]));   // der vergangene unverändert
  assert.deepEqual([stored(c, u).before, stored(c, u).now, plan(c, u)], [was + "Mi 08:00", "Do 08:00", "01-12 08:00, 02-04 08:00"], "die Sitzungen bleiben, bis „Termine neu verteilen“ gewählt wird");
  // zusammen mit dem jüngsten Stand; „Termine neu verteilen“ rechnet mit beiden
  await ok(c, "PATCH", "/units/" + u, { times: [{ until: "2027-01-31", weekdays: L("Mo 08:00") }], params: { ...stored(c, u).params, weekdays: L("Fr 08:00") }, assignDates: true, baseVersion: stored(c, u).version });
  assert.deepEqual([stored(c, u).before, stored(c, u).now], [was + "Mo 08:00", "Fr 08:00"]);
});
test("Verlängern nach einem Zwischenstopp: get_lesson nennt das neue Ende nach dem Stundenplan, der nach dem Ende der Einheit gilt", async () => {
  for (const klasse of [gym("8A", MODI), gs(MODI)]) {
    const c = await ctx(), k = await make(c, klasse), u = one(c, k, { end: "2027-01-12", dates: JAN.slice(0, 4) }), [a, b] = rows(c, "SELECT id FROM lessons WHERE unit_id=? ORDER BY lesson_date DESC LIMIT 2", u).map((l) => l.id);
    c.db.raw.prepare("UPDATE lessons SET portal='**1) A**\n⏸ Zwischenstopp\n**2) B**' WHERE id=?").run(b);
    const text = async () => (await mcp(c, "get_lesson", { lesson_id: a })).text;
    assert.match(await text(), /18\.01\.2027/, "bisher: der nächste Montag");
    await save(c, change(FROM, [[k, pairs("Mo 08:00>Do 08:00, Di 08:00")]]));
    assert.deepEqual([stored(c, u).version, (await ok(c, "GET", "/units/" + u)).unit.later.map((x) => [x.from, show(x.weekdays)])], [3, [[FROM, "Di 08:00, Do 08:00"]]], "die beendete Einheit bleibt unverändert");
    const t = await text();
    assert.ok(/14\.01\.2027/.test(t) && !/18\.01\.2027/.test(t), t.slice(0, 3000));
    const r = await mcp(c, "extend_unit", { unit_id: u, base_version: 3, termine: 1 });
    assert.deepEqual([r.isError, stored(c, u).end], [false, "2027-01-14"], "so verlängert der Konnektor dann auch");
  }
});
