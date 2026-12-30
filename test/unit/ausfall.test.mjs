// Ausfall einer Sitzung: Es wird immer gefragt (Umbau 3.H4 Teil B, docs/umbau/DATENMODELL.md 7): drei Antworten je Stelle und Schule, 409 ask_how ohne Antwort, Papierkorb und Wiederherstellen,
// Elternlink, „Ohne Termin behalten“ hält, „Rückgängig“. Alles läuft über worker/index.js; das Fenster prüft ausfall-page.test.mjs. Alle Angaben sind erfunden.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import * as P from "../../public/planning.js";
import { claudeUnitRevisionPrompt } from "../../public/gsplanning.js";
import { ctx, at, api, ok, rows, dump, rejects, make, gym, gs, unit, lesson, file, plan, stored, save, preview, change, mcp, outside, P as pairs } from "./timetable-world.mjs";
const TR = await import("../../worker/trash.js");

after(() => assert.equal(outside(), 0, "Kein Aufruf nach außen"));

const MODI = "Mo 08:00, Di 08:00", SCHOOLS = [["gym", gym("8A", MODI)], ["gs", gs(MODI)]];
const JAN = ["2027-01-11 08:00", "2027-01-12 08:00", "2027-01-18 08:00", "2027-01-19 08:00", "2027-01-25 08:00"], OLD = "01-11 08:00, 01-12 08:00, 01-18 08:00, 01-19 08:00, 01-25 08:00";
/* Klasse mit einer Einheit aus fünf Stunden (Mo, Di), ein Termin bleibt am Ende frei (Di, 26.01.); heute ist Do, 07.01.2027 → {c, k, u, ids: Sitzungen, uids: Stunden} */
async function world(klasse, o = {}, day) {
  const c = await ctx(day);
  c.env.SETTINGS_SECRET = "nur-test-geheimnis-1234";   // für die Elternlinks
  const k = await make(c, klasse), u = unit(c, k, { start: "2027-01-11", end: "2027-01-31", dates: JAN, title: "Wahlen", ...o });
  return { c, k, u, ids: lessonsOf(c, u).map((l) => l.id), uids: rowsOf(c, u).map((r) => r.uid) };
}
const rowsOf = (c, u) => JSON.parse(rows(c, "SELECT rows FROM units WHERE id=?", u)[0].rows);
const lessonsOf = (c, u) => { const by = new Map(rows(c, "SELECT * FROM lessons WHERE unit_id=? AND cancelled=0", u).map((l) => [l.unit_row, l])); return rowsOf(c, u).map((r) => by.get(r.uid)).filter(Boolean); };
const dry = (c, id) => ok(c, "POST", "/lessons/" + id + "/cancel", { dryRun: true });
const cancel = async (c, id, how) => ok(c, "POST", "/lessons/" + id + "/cancel", { version: (await dry(c, id)).version, how });
const full = async (c, u) => (await ok(c, "GET", "/units/" + u)).unit;
const hint = (x) => (x.revise && x.revise.open ? P.reviseTexts({ items: P.reviseItems(x.revise), undated: P.undatedOf(x.rows), end: P.endOf(x.params) }) : null);
const trash = (c) => rows(c, "SELECT * FROM trash ORDER BY deleted_at, id"), snaps = (c) => [...c.env.FILES.m.keys()].filter((k) => k.startsWith("trash/"));
const restore = (c, id) => ok(c, "POST", "/trash/" + id + "/restore", {});
const breaks = (x, list, more = {}) => ({ params: { ...x.params, breaks: list.map(([from, to = from, label = "Projekttag"]) => ({ from, to, label })) }, baseVersion: x.version, ...more });
const link = async (c, id, renew = false) => (await ok(c, "POST", "/lessons/" + id + "/parent-link", renew ? { renew: true } : {})).token;
const parents = async (c, token) => { const { default: worker } = await import("../../worker/index.js"), r = await worker.fetch(new Request("https://unterricks.test/api/eltern/sitzung", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }), c.env, { waitUntil: () => {} }); return { status: r.status, ...(await r.json()) }; };

/* ---------- Kriterium 12: ohne Antwort wird nichts gespeichert ---------- */
test("Ohne Antwort (how) speichert keiner der vier Wege: 409 ask_how mit den betroffenen Sitzungen, in der Datenbank ändert sich nichts", async () => {
  for (const [school, klasse] of SCHOOLS) {
    const { c, k, u, ids } = await world(klasse), x = await full(c, u), CANCEL = "/lessons/" + ids[1] + "/cancel";
    const a = await rejects(c, 409, "ask_how", [["POST", CANCEL, {}], ["POST", CANCEL, { version: x.version }]]);
    assert.deepEqual([a.lessons.map((l) => [l.lessonId, l.n, l.title, l.date, l.time]), a.version, Object.keys(a.answers)], [[[ids[1], 2, "Stunde 2", "2027-01-12", "08:00"]], x.version, ["shift", "undated", "trash"]], school);
    // Rahmendaten: neuer Eintrag, dann ein vorhandener, der nur länger wird
    const b = await rejects(c, 409, "ask_how", [["PATCH", "/units/" + u, breaks(x, [["2027-01-18", "2027-01-19"]])]]);
    assert.deepEqual([b.lessons.map((l) => l.n), b.version], [[3, 4], x.version], school);
    const y = (await ok(c, "PATCH", "/units/" + u, breaks(x, [["2027-01-13", "2027-01-15"]]))).unit;
    assert.equal(plan(c, u), OLD, "kein Tag mit einer Sitzung: gespeichert wie bisher");
    await rejects(c, 409, "ask_how", [["PATCH", "/units/" + u, breaks(y, [["2027-01-13", "2027-01-18"]])]]);
    // Stundenplan: Klasse herausgenommen – mit dem Knopf oder weil alle Termine entfallen, bei beiden Knöpfen zum Speichern
    for (const terms of ["out", pairs("Mo 08:00>, Di 08:00>")]) {
      const body = change("2027-01-18", [[k, terms]]), p = await preview(c, body);
      assert.equal(p.preview.classes[0].ask, 3, school);
      const r = await rejects(c, 409, "ask_how", [true, false].map((shift) => ["POST", "/timetable", { ...body, check: p.check, shift }]));
      assert.equal(r.courseId, k.id);
    }
  }
});
test("Eine Antwort, die es nicht gibt, lehnt der Server ab; nur angemeldet; Umbenennen und Verkürzen eines Ausfalls fragt nicht", async () => {
  const { c, k, u, ids } = await world(SCHOOLS[0][1]), CANCEL = "/lessons/" + ids[1] + "/cancel", x = await full(c, u), body = change("2027-01-18", [[k, "out"]]), { check } = await preview(c, body);
  await rejects(c, 400, "bad_request", [["POST", CANCEL, { version: x.version, how: "weg" }], ["PATCH", "/units/" + u, breaks(x, [["2027-01-18"]], { how: 1 })], ["POST", "/timetable", { ...body, check, shift: true, how: { [k.id]: "shift" } }], ["POST", "/timetable", { ...body, check, shift: true, how: "trash" }]]);
  await rejects(c, 401, "unauthorized", [["POST", CANCEL, { version: x.version, how: "trash" }], ["PATCH", "/units/" + u, breaks(x, [["2027-01-18"]], { how: "trash" })], ["POST", "/units/" + u + "/cancel/undo", { undoId: "x" }]], "falsch");
  const y = (await ok(c, "PATCH", "/units/" + u, breaks(x, [["2027-01-18", "2027-01-19"]], { how: "undated" }))).unit;
  const z = (await ok(c, "PATCH", "/units/" + u, breaks(y, [["2027-01-18", "2027-01-19", "Klassenfahrt"]]))).unit;
  await ok(c, "PATCH", "/units/" + u, breaks(z, [["2027-01-19", "2027-01-19", "Klassenfahrt"]]));
});
test("how ist an die gelesene Version gebunden: Hat sich die Einheit geändert, wird nichts gespeichert und nichts gelöscht", async () => {
  for (const [, klasse] of SCHOOLS) for (const how of ["shift", "undated", "trash"]) {
    const { c, u, ids } = await world(klasse), x = await full(c, u);
    await rejects(c, 409, "unit_conflict", [["POST", "/lessons/" + ids[1] + "/cancel", { version: x.version - 1, how }], ["PATCH", "/units/" + u, breaks({ ...x, version: x.version - 1 }, [["2027-01-18"]], { how })], ["PATCH", "/units/" + u, { ...breaks(x, [["2027-01-18"]], { how }), baseVersion: undefined }]]);
    // … und auch, wenn es erst zwischen dem Lesen und dem Speichern geschieht: Der Schnappschuss ist dann wieder weg
    for (const [method, path, body] of [["POST", "/lessons/" + ids[1] + "/cancel", { version: x.version, how }], ["PATCH", "/units/" + u, breaks(x, [["2027-01-18"]], { how })]]) {
      const batch = c.db.batch; let state = null;
      c.db.batch = async (list) => { if (list.length > 2 && !state && list.some((s) => /^UPDATE units SET/.test(s.sql || "")) || (!state && c.armed)) { c.db.batch = batch; c.db.raw.prepare("UPDATE units SET version=version+1 WHERE id=?").run(u); state = dump(c); } return batch(list); };
      const prepare = c.db.prepare; c.armed = false; c.db.prepare = (sql) => { if (/^UPDATE units SET/.test(sql)) c.armed = true; return prepare(sql); };
      const r = await api(c, method, path, body);
      c.db.batch = batch; c.db.prepare = prepare; c.armed = false;
      assert.ok(state, how + " " + path + ": es kam etwas dazwischen");
      assert.deepEqual([r.status, r.code, dump(c) === state, snaps(c)], [409, "unit_conflict", true, []], how + " " + path);
      c.db.raw.prepare("UPDATE units SET version=? WHERE id=?").run(x.version, u);
    }
  }
});

/* ---------- Kriterium 13: jede Antwort tut, was sie sagt ---------- */
const SHIFTED = "01-11 08:00, 01-18 08:00, 01-19 08:00, 01-25 08:00, 01-26 08:00";
test("Eine Sitzung fällt aus: verschieben, ohne Termin behalten, Papierkorb – je Schule; der ausgefallene Termin ist nie wieder frei, und kein Text behauptet „verschoben“, wenn es nicht stimmt", async () => {
  for (const [school, klasse] of SCHOOLS) for (const how of ["shift", "undated", "trash"]) {
    const { c, u, ids, uids } = await world(klasse), what = school + " " + how, r = await cancel(c, ids[1], how), x = await full(c, u);
    assert.equal(plan(c, u), { shift: SHIFTED, undated: "01-11 08:00, –, 01-18 08:00, 01-19 08:00, 01-25 08:00", trash: "01-11 08:00, 01-18 08:00, 01-19 08:00, 01-25 08:00" }[how], what);
    assert.deepEqual([r.how, r.lost, x.params.cancelled, stored(c, u).revise.keep], [how, false, [{ date: "2027-01-12", time: "08:00" }], how === "undated" ? [uids[1]] : undefined], what);
    assert.ok(!x.slots.some((s) => s.date === "2027-01-12") && !P.freeSlots(x.params, x.rows, at("2027-01-07")).some((s) => s.date === "2027-01-12"), what + ": Termin nicht wieder frei");
    // Hinweis in der Einheit und in der Liste (Startseite, Einstellungen)
    const said = { shift: ["Ausgefallen: Di, 12.01.2027. Unterricks hat diese und alle folgenden Stunden um je einen Termin verschoben."],
      undated: ["Ausgefallen: Di, 12.01.2027. Unterricks hat diese Stunde ohne Termin in der Einheit behalten.", "Ohne Termin: „Stunde 2“."],
      trash: ["Ausgefallen: Di, 12.01.2027. Diese Stunde kam mit ihrem Material in den Papierkorb; die folgenden haben ihre Termine behalten."] }[how];
    assert.deepEqual([hint(x), P.reviseTexts((await ok(c, "GET", "/schedule")).hints[0])], [said, said], what);
    // Claude: get_unit, get_lesson, Prompt
    const gu = (await mcp(c, "get_unit", { unit_id: u })).text, gl = (await mcp(c, "get_lesson", { lesson_id: ids[3] })).text, prompt = school === "gs" ? claudeUnitRevisionPrompt({ unit: x, now: at("2027-01-07") }) : P.claudeGymRevisionPrompt({ unit: x, now: at("2027-01-07") });
    assert.ok(gu.includes("## Ausfälle\n- Di, 12.01.2027 08:00: Unterricht ausgefallen – ") && gu.includes("Ausgefallene Termine: Di, 12.01.2027 08:00") && gu.includes("Muss überarbeitet werden: ja") && gl.includes("Ausgefallen: Di, 12.01.2027 08:00 – ") && prompt.includes("Wegen Ausfällen (Di, 12.01.2027 08:00) "), what + "\n" + gu + "\n" + gl);
    for (const t of [gu, gl, prompt, ...said]) { assert.ok(!/krank/i.test(t), what); if (how !== "shift") assert.ok(!/verschoben|nach hinten gerückt/.test(t), what + ": " + t.slice(0, 3000)); }
    assert.equal(/bewusst ohne Termin: Stunde 2 „Stunde 2“/.test(gu) && /bewusst ohne Termin: Stunde 2 „Stunde 2“/.test(prompt), how === "undated", what);
    // Ausfall-Eintrag und „Rückgängig“ nur in der Grundschule, nach dem Papierkorb kein „Rückgängig“ (Kriterium 16)
    const ph = rows(c, "SELECT lesson_date, start_time, unit_id FROM lessons WHERE cancelled=1");
    assert.deepEqual([ph, x.revise.canUndo], school === "gs" ? [[{ lesson_date: "2027-01-12", start_time: "08:00", unit_id: u }], how !== "trash"] : [[], false], what);
  }
});
test("Reichen die Termine nicht: Die ausgefallene letzte Stunde bleibt ohne Termin, und kein Text nennt sie verschoben; ein neuer Termin steht ihr trotzdem wieder offen (kein keep)", async () => {
  for (const [, klasse] of SCHOOLS) {
    const { c, k, u, ids } = await world(klasse, { end: "2027-01-25" }), r = await cancel(c, ids[4], "shift"), x = await full(c, u);
    assert.deepEqual([r.lost, plan(c, u).endsWith("–"), stored(c, u).revise.keep], [true, true, undefined]);
    assert.deepEqual(hint(x), ["Ausgefallen: Mo, 25.01.2027. Für diese Stunde war kein Termin mehr frei; sie ist ohne Termin in der Einheit geblieben.", "Ohne Termin: „Stunde 5“ (Ende der Einheit: Mo, 25.01.2027)."]);
    assert.ok(!/verschoben|nach hinten/.test((await mcp(c, "get_unit", { unit_id: u })).text));
    await save(c, change("2027-01-13", [[k, pairs("Mo 08:00, Di 08:00, >Fr 08:00")]]));
    assert.ok(!plan(c, u).includes("–"), plan(c, u));
  }
});
test("Verschieben ohne Ende und ohne Beginn: Es zählen Schuljahr und nächste Einheit, unterrichtsfreie Tage dazwischen bleiben frei; gespeichert wird davon nichts", async () => {
  for (const [, klasse] of SCHOOLS) {
    const a = await world(klasse, { end: null });
    await cancel(a.c, a.ids[1], "shift");
    assert.deepEqual([plan(a.c, a.u), stored(a.c, a.u).end], [SHIFTED, null]);
    const b = await world(klasse, { start: null });
    await ok(b.c, "POST", "/free-days", { label: "Studientag", from: "2027-01-26", scope: "both" });
    await ok(b.c, "PATCH", "/units/" + b.u, { params: { ...(await full(b.c, b.u)).params, end: "2027-02-05" } });
    await cancel(b.c, b.ids[1], "shift");
    assert.deepEqual([plan(b.c, b.u), stored(b.c, b.u).start], ["01-11 08:00, 01-18 08:00, 01-19 08:00, 01-25 08:00, 02-01 08:00", null]);
  }
});
test("Hat eine folgende Stunde schon begonnen (auch: ihre Live-Präsentation läuft), geht nur „Verschieben“ nicht – bei einer Sitzung und bei Ausfällen in den Rahmendaten", async () => {
  // Di, 12.01., 08:20: Stunde 2 läuft; Stunde 1 (gestern) fällt im Nachhinein aus
  const RUNS = "Die Stunde „Stunde 2“ am Di, 12.01.2027 hat schon begonnen – verschieben lässt sich nur, solange die folgenden Stunden noch ausstehen.";
  for (const [, klasse] of SCHOOLS) {
    for (const how of ["shift", "undated", "trash"]) {
      const { c, u, ids } = await world(klasse); at("2027-01-12", "08:20");
      const d = await dry(c, ids[0]);
      assert.deepEqual([d.plan, d.answers.shift.blocked, d.answers.undated.moves.length, d.answers.trash.gone.length], [null, RUNS, 1, 1]);
      if (how === "shift") { const r = await rejects(c, 409, "already_held", [["POST", "/lessons/" + ids[0] + "/cancel", { version: d.version, how }], ["POST", "/lessons/" + ids[0] + "/cancel", { dryRun: true, how }]]); assert.equal(r.error, RUNS); }
      else { await cancel(c, ids[0], how); assert.equal(plan(c, u), (how === "undated" ? "–, " : "") + OLD.split(", ").slice(1).join(", ")); }
    }
    // Rahmendaten: Stunde 4 steht in der Reihenfolge vor Stunde 3, die gerade läuft
    const { c, u } = await world(klasse, { dates: [JAN[0], JAN[1], JAN[3], JAN[2]] }); at("2027-01-18", "08:20");
    const x = await full(c, u), r = await rejects(c, 409, "ask_how", [["PATCH", "/units/" + u, breaks(x, [["2027-01-18", "2027-01-19"]])]]);
    assert.deepEqual([r.lessons.map((l) => l.n), /„Stunde 4“ am Mo, 18\.01\.2027 hat schon begonnen/.test(r.answers.shift.blocked)], [[3], true], "die laufende Stunde ist nicht betroffen");
    await rejects(c, 409, "already_held", [["PATCH", "/units/" + u, breaks(x, [["2027-01-18", "2027-01-19"]], { how: "shift" })]]);
    await ok(c, "PATCH", "/units/" + u, breaks(x, [["2027-01-18", "2027-01-19"]], { how: "undated" }));
    assert.equal(plan(c, u), "01-11 08:00, 01-12 08:00, –, 01-18 08:00");
  }
  // Live-Präsentation der folgenden Sitzung läuft schon vor ihrem Beginn
  const { c, ids } = await world(SCHOOLS[0][1], { dates: ["2027-01-12 07:00", "2027-01-12 08:00", "2027-01-18 08:00"] }); at("2027-01-12", "07:50");
  assert.equal((await dry(c, ids[0])).answers.shift.blocked, null);
  c.live.set(ids[1], Date.now());
  assert.match((await dry(c, ids[0])).answers.shift.blocked, /^Die Stunde „Stunde 2“ am Di, 12\.01\.2027 hat schon begonnen/);
});
test("Verschoben wird nur auf Termine, deren Beginn noch bevorsteht: Eine laufende Doppelstunde bekommt niemand mehr", async () => {
  const { c, u, ids } = await world(gym("8A", "Mo 08:00, Mo 09:00"), { dates: ["2027-01-11 08:00"], end: "2027-01-18" }); at("2027-01-11", "09:10");
  await cancel(c, ids[0], "shift");
  assert.equal(plan(c, u), "01-18 08:00");
});
test("Gymnasium: Läuft die Live-Präsentation der Sitzung, lehnt der Server jede Antwort ab; ohne Einheit oder Termin ebenso; Ergebnisse der Schüler:innen nennt er", async () => {
  const { c, k, ids } = await world(SCHOOLS[0][1]), loose = lesson(c, k, { lesson_date: "2027-01-14" }), CANCEL = (id) => "/lessons/" + id + "/cancel";
  await rejects(c, 400, "no_unit", [["POST", CANCEL(loose), { dryRun: true }]]);
  c.live.set(ids[0], Date.now());
  await rejects(c, 409, "live", [{ dryRun: true }, { version: 3, how: "undated" }, { version: 3, how: "trash" }].map((b) => ["POST", CANCEL(ids[0]), b]));
  c.live.clear();
  const POLL = JSON.stringify({ v: 1, list: [{ k: "a", n: 1, q: "Frage", options: ["A"], counts: [3], total: 3, at: 5 }] });
  c.db.raw.prepare("UPDATE lessons SET polls=? WHERE id=?").run(POLL, ids[0]);
  assert.equal((await dry(c, ids[0])).results, false, "noch nicht begonnen");
  at("2027-01-11", "12:00");
  assert.equal((await dry(c, ids[0])).results, true);
  await cancel(c, ids[0], "trash");
  const [t] = trash(c); await restore(c, t.id);
  assert.equal(rows(c, "SELECT polls FROM lessons WHERE id=?", ids[0])[0].polls, POLL, "kommen mit zurück");
  await cancel(c, ids[1], "undated");
  await rejects(c, 400, "no_date", [["POST", CANCEL(ids[1]), { dryRun: true }]]);
});
test("Selbstlern-Phasen: Jede Antwort nennt, was sich an ihrem Termin oder an der Sitzung danach ändert, mit altem und neuem Datum", async () => {
  const { c, ids } = await world(SCHOOLS[0][1]);
  c.db.raw.prepare("INSERT INTO substitutes(lesson_id, status, proposal, created_at, updated_at) VALUES(?, 'selbstlern', '{}', 1, 1)").run(ids[0]);
  const { answers } = await dry(c, ids[1]), line = (a) => a.selbstlern.map((s) => [s.lessonId, s.from.date, s.to.date, s.nextFrom && s.nextFrom.date, s.nextTo && s.nextTo.date]);
  for (const how of ["shift", "undated", "trash"]) assert.deepEqual(line(answers[how]), [[ids[0], "2027-01-11", "2027-01-11", "2027-01-12", "2027-01-18"]], how);
  assert.deepEqual(line((await dry(c, ids[0])).answers.trash), [], "kommt sie selbst in den Papierkorb, gibt es nichts zu prüfen");
});

/* ---------- „Ohne Termin behalten“ hält ---------- */
test("Nach „Ohne Termin behalten“ bleibt die Stunde ohne Termin: neuer Stundenplan, unterrichtsfreie Tage, weiterer Ausfall und save_unit_plan verteilen die übrigen, als gäbe es sie nicht", async () => {
  for (const [school, klasse] of SCHOOLS) {
    const start = async () => { const w = await world(klasse); await cancel(w.c, w.ids[1], "undated"); return w; }, second = (c, u) => plan(c, u).split(", ")[1], kept = (c, u) => (stored(c, u).revise || {}).keep;
    const a = await start(), p = await save(a.c, change("2027-01-13", [[a.k, pairs("Mo 08:00>Do 08:00, Di 08:00")]]));
    assert.deepEqual([plan(a.c, a.u), p.units[0].kept, p.units[0].undated], ["01-11 08:00, –, 01-14 08:00, 01-19 08:00, 01-21 08:00", [{ n: 2, title: "Stunde 2" }], []], school);
    const b = await start();
    await ok(b.c, "POST", "/free-days", { label: "Studientag", from: "2027-01-18", scope: "both", shift: true });
    assert.equal(plan(b.c, b.u), "01-11 08:00, –, 01-19 08:00, 01-25 08:00, 01-26 08:00", school);
    const d = await start();
    await cancel(d.c, d.ids[2], "shift");
    assert.equal(plan(d.c, d.u), "01-11 08:00, –, 01-19 08:00, 01-25 08:00, 01-26 08:00", school);
    const e = await start(), y = await full(e.c, e.u);
    await ok(e.c, "PATCH", "/units/" + e.u, breaks(y, [["2027-01-18"]], { how: "shift" }));
    assert.equal(plan(e.c, e.u), "01-11 08:00, –, 01-19 08:00, 01-25 08:00, 01-26 08:00", school + ": Rahmendaten");
    const f = await start(), x = await full(f.c, f.u), stunden = (uid) => x.rows.map((r) => ({ ...(uid ? { uid: r.uid } : {}), stundenfrage: r.stundenfrage, ablauf: ["neu"], schritt: 1 }));
    for (const uid of school === "gs" ? [true] : [true, false]) {
      const r = await mcp(f.c, "save_unit_plan", { unit_id: f.u, base_version: stored(f.c, f.u).version, plan: x.plan, stunden: stunden(uid) });
      assert.ok(!r.isError, r.text);
      assert.deepEqual([plan(f.c, f.u), stored(f.c, f.u).revise.open], ["01-11 08:00, –, 01-18 08:00, 01-19 08:00, 01-25 08:00", false], school + (uid ? " mit uid" : " nach Platz"));
    }
    for (const w of [a, b, d, e, f]) assert.deepEqual([second(w.c, w.u), kept(w.c, w.u)], ["–", [w.uids[1]]], school);
    // „Erledigt“ schließt nur den Hinweis
    await ok(a.c, "PATCH", "/units/" + a.u, { reviseDone: true });
    assert.deepEqual(kept(a.c, a.u), [a.uids[1]]);
  }
});
test("Einen Termin bekommt sie nur ausdrücklich – danach zählt sie wieder wie jede andere: Datum in Tabelle oder Sitzung, „Termine neu verteilen“, extend_unit; beim Tausch geht der Platz ohne Termin auf die andere Stunde über", async () => {
  for (const [school, klasse] of SCHOOLS) {
    const ways = {
      Tabelle: async ({ c, u }) => { const x = await full(c, u); await ok(c, "PATCH", "/units/" + u, { rows: x.rows.map((r, i) => (i === 1 ? { ...r, date: "2027-01-14" } : r)), baseVersion: x.version }); },
      Sitzung: ({ c, ids }) => ok(c, "PATCH", "/lessons/" + ids[1], { date: "2027-01-14" }),
      "neu verteilen": async ({ c, u }) => { const x = await full(c, u); await ok(c, "PATCH", "/units/" + u, { rows: x.rows, assignDates: true, baseVersion: x.version }); },
      extend_unit: async ({ c, u }) => { const r = await mcp(c, "extend_unit", { unit_id: u, base_version: stored(c, u).version, termine: 1 }); assert.ok(!r.isError, r.text); },
    };
    for (const [name, act] of Object.entries(ways)) {
      const w = await world(klasse); await cancel(w.c, w.ids[1], "undated"); await act(w);
      assert.deepEqual([plan(w.c, w.u).includes("–"), stored(w.c, w.u).revise.keep], [false, undefined], school + ": " + name);
    }
    const w = await world(klasse); await cancel(w.c, w.ids[1], "undated");
    const x = await full(w.c, w.u), swapped = P.swapRows(x.rows, 1, 2);
    await ok(w.c, "PATCH", "/units/" + w.u, { rows: swapped, baseVersion: x.version });
    assert.deepEqual([rowsOf(w.c, w.u).map((r) => [r.uid, r.date]).slice(1, 3), stored(w.c, w.u).revise.keep], [[[w.uids[2], null], [w.uids[1], "2027-01-18"]], [w.uids[2]]], school + ": Tausch");
  }
});
test("keepAfter: getippte Daten sind kein Tausch; über mehrere Plätze bleibt es der Platz ohne Termin; gestrichene Stunden fallen heraus", () => {
  const R = (s) => s.split(" ").map((x) => { const [uid, date] = x.split(":"); return { uid, date: date || null }; }), before = R("a:1 b c:3 d:4");
  assert.deepEqual(P.keepAfter(["b"], before, R("a:1 b:9 c d:4")), [], "neues Datum, dazu eine andere geleert");
  assert.deepEqual(P.keepAfter(["b"], before, R("a:1 b:4 c d:4")), [], "ihr Tag kommt jetzt zweimal vor");
  assert.deepEqual(P.keepAfter(["b"], before, R("a:1 c d:3 b:4")), ["c"], "zweimal getauscht");
  assert.deepEqual(P.keepAfter(["b"], before, R("a:1 c:3 d:4")), []);
  assert.deepEqual(P.keepAfter(["b"], before, before), ["b"]);
});
test("Eine Einheit mit einer Stunde, die ohne Termin bleiben soll, ist abgeschlossen, wenn alle anderen vorbei sind (DATENMODELL 5.5)", async () => {
  const { c, k, u, ids } = await world(SCHOOLS[0][1], { end: "2027-01-25" }); await cancel(c, ids[1], "undated");
  const state = async () => { const x = await full(c, u); return P.unitState({ ...x, schoolYear: k.schoolYear }, x.lessons, Date.now()); };
  assert.equal(await state(), "geplant"); at("2027-01-26"); assert.equal(await state(), "abgeschlossen");
  c.db.raw.prepare("UPDATE units SET revise=NULL WHERE id=?").run(u);
  assert.equal(await state(), "aktuell", "ohne diese Angabe zählt sie mit");
});

/* ---------- Kriterien 14, 15: Elternlink, Papierkorb ---------- */
test("Grundschule: Der alte Elternlink zeigt nach jeder Antwort den Ausfall; Papierkorb, Link am Ausfall-Eintrag erneuern, wiederherstellen – der alte bleibt ungültig, die Sitzung hat keinen", async () => {
  for (const how of ["shift", "undated", "trash"]) {
    const { c, ids } = await world(SCHOOLS[1][1]), old = await link(c, ids[1]), { placeholderId } = await cancel(c, ids[1], how); at("2027-01-12", "12:00");
    const r = await parents(c, old);
    assert.deepEqual([r.status, r.state, r.lesson.id, rows(c, "SELECT parent_hash FROM lessons WHERE id=?", ids[1])], [200, "cancelled", placeholderId, how === "trash" ? [] : [{ parent_hash: null }]], how);
    if (how !== "trash") continue;
    const fresh = await link(c, placeholderId, true), [t] = trash(c);
    await restore(c, t.id);
    const [l] = rows(c, "SELECT parent_hash, parent_sealed, lesson_date, start_time FROM lessons WHERE id=?", ids[1]);
    assert.deepEqual([l, (await parents(c, old)).status, (await parents(c, fresh)).state], [{ parent_hash: null, parent_sealed: null, lesson_date: null, start_time: null }, 404, "cancelled"]);
  }
});
test("Grundschule, Papierkorb: Ist der Sitzungscode des Ausfall-Eintrags zufällig vergeben, gilt der ganze Batch nicht und läuft mit einem neuen noch einmal – der Elternlink geht nicht verloren", async () => {
  const { c, ids } = await world(SCHOOLS[1][1]), old = await link(c, ids[1]), taken = rows(c, "SELECT code FROM lessons WHERE id=?", ids[0])[0].code, prepare = c.db.prepare; let forced = false;
  c.db.prepare = (sql) => { const st = prepare(sql); if (forced || !sql.startsWith("INSERT INTO lessons(id, subject, klass, title, topic")) return st; forced = true; return { ...st, bind: (...a) => st.bind(...a.map((x, i) => (i === 6 ? taken : x))) }; };
  const { placeholderId } = await cancel(c, ids[1], "trash"); c.db.prepare = prepare; at("2027-01-12", "12:00");
  assert.deepEqual([forced, (await parents(c, old)).lesson.id, trash(c).length, snaps(c).length], [true, placeholderId, 1, 1]);
});
test("Wiederherstellen: Sitzung, Material, Stunde und Kompetenz kommen ohne Termin an den alten Platz zurück und bleiben ohne; im Papierkorb steht, dass die Lehrkraft gelöscht hat", async () => {
  for (const [school, klasse] of SCHOOLS) {
    const { c, k, u, ids, uids } = await world(klasse), fid = file(c, ids[1]), K = { [uids[1]]: { bereich: "Urteilen", text: "bewerten" }, [uids[3]]: { bereich: "Handeln", text: "" } };
    if (school === "gym") c.db.raw.prepare("UPDATE units SET competences=? WHERE id=?").run(JSON.stringify(K), u);
    const before = rowsOf(c, u), comp = () => JSON.parse(rows(c, "SELECT competences FROM units WHERE id=?", u)[0].competences || "{}");
    await cancel(c, ids[1], "trash");
    const [t] = trash(c), list = (await ok(c, "GET", "/trash")).items;
    assert.deepEqual([t.kind, t.actor, t.lesson_id, list[0].by, rows(c, "SELECT id FROM files").length, Object.keys(comp())], ["lesson", "lehrkraft", ids[1], "lehrkraft", 0, school === "gym" ? [uids[3]] : []], school);
    assert.ok((await mcp(c, "list_trash", {})).text.includes(" von der Lehrkraft (Ausfall), wiederherstellbar bis "));
    const r = await restore(c, t.id), [l] = rows(c, "SELECT * FROM lessons WHERE id=?", ids[1]);
    assert.deepEqual(rowsOf(c, u), before.map((y, i) => (i === 1 ? { ...y, date: null, time: null } : y)), school);
    assert.deepEqual([l.lesson_date, l.start_time, l.unit_row, rows(c, "SELECT id FROM files").map((f) => f.id), comp(), stored(c, u).revise.keep, trash(c), snaps(c)], [null, null, uids[1], [fid], school === "gym" ? K : {}, [uids[1]], [], []], school);
    assert.deepEqual(r.notes, ["Die Stunde steht in der Einheit ohne Termin – die Sitzung hat deshalb kein Datum (vorher 12.01.2027)."]);
    assert.equal(P.undatedOf((await full(c, u)).rows).length, 1);
    await save(c, change("2027-01-13", [[k, pairs("Mo 08:00>Do 08:00, Di 08:00")]]));
    assert.equal(plan(c, u).split(", ")[1], "–", "wie „Ohne Termin behalten“");
  }
});
test("Wiederhergestellt ohne Termin bleibt die Sitzung für Schüler:innen und Eltern gesperrt, und eine Musterlösung davor öffnet sich nicht", async () => {
  const { lessonTimes, parentOpensAt } = await import("../../public/shared.js"), { nextSession } = await import("../../worker/lessons.js");
  const { c, ids } = await world(SCHOOLS[0][1], { dates: JAN.slice(0, 2) });
  await cancel(c, ids[1], "trash"); await restore(c, trash(c)[0].id);
  at("2027-01-20");
  const [a, b] = ids.map((id) => rows(c, "SELECT * FROM lessons WHERE id=?", id)[0]);
  assert.deepEqual([lessonTimes({ date: b.lesson_date, startTime: b.start_time, durationMin: b.duration_min }), parentOpensAt({ date: b.lesson_date, startTime: b.start_time, durationMin: b.duration_min }), await nextSession(c.db, a), await nextSession(c.db, b)], [null, null, null, null]);
  const g = await world(SCHOOLS[1][1]); await cancel(g.c, g.ids[1], "trash"); await restore(g.c, trash(g.c)[0].id); at("2027-01-29");
  assert.equal((await parents(g.c, await link(g.c, g.ids[1]))).state, "pending");
});
test("Mehrere im Papierkorb kommen in jeder Reihenfolge an ihre Plätze zurück, auch wenn dazwischen Stunden fehlen; fehlt die Einheit, kommt die Sitzung am Gymnasium ohne Einheit und ohne Termin", async () => {
  for (const order of [[0, 1, 2], [2, 1, 0], [1, 2, 0]]) {
    const { c, u, uids } = await world(SCHOOLS[0][1]), x = await full(c, u);
    await ok(c, "PATCH", "/units/" + u, breaks(x, [["2027-01-12", "2027-01-19"]], { how: "trash" }));
    assert.equal(plan(c, u), "01-11 08:00, 01-25 08:00");
    const list = trash(c).sort((a, b) => a.title.localeCompare(b.title));
    assert.deepEqual(list.map((t) => t.title), ["Stunde 2", "Stunde 3", "Stunde 4"]);
    for (const i of order) await restore(c, list[i].id);
    assert.deepEqual([rowsOf(c, u).map((r) => r.uid), plan(c, u)], [uids, "01-11 08:00, –, –, –, 01-25 08:00"], order.join());
  }
  const { c, u, ids } = await world(SCHOOLS[0][1], { dates: JAN.slice(0, 1) }); await cancel(c, ids[0], "trash"); await ok(c, "DELETE", "/units/" + u);
  await restore(c, trash(c)[0].id);
  assert.deepEqual(rows(c, "SELECT unit_id, lesson_date FROM lessons WHERE id=?", ids[0]), [{ unit_id: null, lesson_date: null }]);
});
test("Hat sich an der Sitzung nach dem Schnappschuss noch etwas geändert (neues Material), wird nichts gelöscht; ändert sich die Einheit beim Wiederherstellen, bleibt der Eintrag im Papierkorb", async () => {
  const { c, u, ids } = await world(SCHOOLS[0][1]), version = (await dry(c, ids[1])).version, put = c.env.FILES.put; let state = null;
  c.env.FILES.put = async (...a) => { const r = await put.apply(c.env.FILES, a); if (!state) { file(c, ids[1]); state = dump(c); } return r; };
  const r = await api(c, "POST", "/lessons/" + ids[1] + "/cancel", { version, how: "trash" }); c.env.FILES.put = put;
  assert.deepEqual([r.status, r.code, dump(c) === state, snaps(c)], [409, "unit_conflict", true, []]);
  await cancel(c, ids[1], "trash");
  const [t] = trash(c), get = c.env.FILES.get;
  const batch = c.db.batch; c.db.batch = async (list) => { c.db.batch = batch; c.db.raw.prepare("UPDATE units SET version=version+1 WHERE id=?").run(u); return batch(list); };
  await rejectsOnce(c, t.id); c.env.FILES.get = get;
  assert.deepEqual([trash(c).length, snaps(c).length, rows(c, "SELECT id FROM lessons WHERE id=?", ids[1])], [1, 1, []]);
  await restore(c, t.id);
});
async function rejectsOnce(c, id) { const r = await api(c, "POST", "/trash/" + id + "/restore", {}); assert.deepEqual([r.status, r.code], [409, "unit_conflict"]); }
test("Claudes Löschungen bleiben Einträge von Claude und stellen die Sitzung wie bisher her; nach 30 Tagen ist auch ein Ausfall endgültig weg", async () => {
  const { c, u, ids } = await world(SCHOOLS[0][1]);
  assert.ok(!(await mcp(c, "delete_lesson", { lesson_id: ids[0] })).isError);
  await cancel(c, ids[1], "trash");
  assert.deepEqual(trash(c).map((t) => t.actor).sort(), ["claude", "lehrkraft"]);
  await restore(c, trash(c).find((t) => t.actor === "claude").id);
  assert.equal(plan(c, u), "01-11 08:00, 01-18 08:00, 01-19 08:00, 01-25 08:00");
  at("2027-03-01"); await TR.purgeTrash({ ...c, now: Date.now() });
  assert.deepEqual([trash(c), snaps(c)], [[], []]);
});

/* ---------- Kriterium 16: „Rückgängig“ ---------- */
test("Grundschule: „Rückgängig“ stellt nach „Verschieben“ und „Ohne Termin behalten“ alles wie vorher her; eine früher ohne Termin behaltene Stunde bleibt es", async () => {
  for (const how of ["shift", "undated"]) {
    const { c, u, ids, uids } = await world(SCHOOLS[1][1]), tok = await link(c, ids[2]);
    await cancel(c, ids[1], "undated"); await ok(c, "PATCH", "/units/" + u, { reviseDone: true });
    const before = plan(c, u), r = await cancel(c, ids[2], how);
    await ok(c, "POST", "/units/" + u + "/cancel/undo", { undoId: r.unit.revise.undoId });
    const s = stored(c, u); at("2027-01-18", "07:00");
    assert.deepEqual([plan(c, u), s.revise.keep, s.revise.open, s.params.cancelled, (await parents(c, tok)).lesson.id], [before, [uids[1]], false, [{ date: "2027-01-12", time: "08:00" }], ids[2]], how);
  }
});

/* ---------- B5: „Ferien und bekannte Ausfälle“ ---------- */
test("Rahmendaten: eine Antwort für alle getroffenen Sitzungen zusammen – kein Ausfall-Eintrag, auch nicht in der Grundschule, und der Elternlink bleibt bei der Sitzung", async () => {
  for (const [school, klasse] of SCHOOLS) for (const how of ["shift", "undated", "trash"]) {
    const { c, u, ids, uids } = await world(klasse), tok = school === "gs" ? await link(c, ids[2]) : null, x = await full(c, u), what = school + " " + how;
    const { unit: y } = await ok(c, "PATCH", "/units/" + u, breaks(x, [["2027-01-18", "2027-01-19", "Klassenfahrt"]], { how }));
    assert.equal(plan(c, u), { shift: "01-11 08:00, 01-12 08:00, 01-25 08:00, 01-26 08:00, –", undated: "01-11 08:00, 01-12 08:00, –, –, 01-25 08:00", trash: "01-11 08:00, 01-12 08:00, 01-25 08:00" }[how], what);
    assert.deepEqual([rows(c, "SELECT id FROM lessons WHERE cancelled=1"), y.params.cancelled, y.params.breaks.length, stored(c, u).revise.keep, y.revise.canUndo], [[], undefined, 1, how === "undated" ? [uids[2], uids[3]] : undefined, false], what);
    assert.equal(hint(y)[0], "Ausgefallen: Mo, 18.01.2027 und Di, 19.01.2027. " + { shift: "Unterricks hat jeweils die ausgefallene und alle folgenden Stunden um je einen Termin verschoben.", undated: "Unterricks hat diese Stunden ohne Termin in der Einheit behalten.",
      trash: "Diese Stunden kamen mit ihrem Material in den Papierkorb; die folgenden haben ihre Termine behalten." }[how], what);
    if (how === "trash") { assert.equal(trash(c).length, 2); await restore(c, trash(c).find((t) => t.lesson_id === ids[2]).id); }
    if (tok) assert.equal((await parents(c, tok)).lesson.id, ids[2], what + ": derselbe Link");
  }
});
test("Rahmendaten: Stunden ohne Sitzung kommen nie in den Papierkorb und lösen allein keine Frage aus; was heute schon begonnen hat, bleibt stehen", async () => {
  for (const [school, klasse] of SCHOOLS) {
    const { c, u, ids, uids } = await world(klasse);
    c.db.raw.prepare("DELETE FROM lessons WHERE id=?").run(ids[3]);
    const x = await full(c, u), one = (await ok(c, "PATCH", "/units/" + u, breaks(x, [["2027-01-19"]]))).unit;
    assert.equal(plan(c, u), OLD, school + ": nur eine Stunde ohne Sitzung – gespeichert wie bisher");
    const y = (await ok(c, "PATCH", "/units/" + u, breaks(one, []))).unit;
    await ok(c, "PATCH", "/units/" + u, breaks(y, [["2027-01-18", "2027-01-19"]], { how: "trash" }));
    assert.deepEqual([plan(c, u), trash(c).length, stored(c, u).revise.keep], ["01-11 08:00, 01-12 08:00, –, 01-25 08:00", 1, [uids[3]]], school);
    const w = await world(klasse); at("2027-01-11", "08:10");
    const z = await full(w.c, w.u);
    await ok(w.c, "PATCH", "/units/" + w.u, breaks(z, [["2027-01-11"]]));
    assert.equal(plan(w.c, w.u), OLD, school + ": die laufende Sitzung");
  }
});
test("Rahmendaten: Zugleich geänderter Stundenplan und fehlendes Ende zählen beim Verschieben schon mit", async () => {
  const { c, u } = await world(SCHOOLS[0][1], { end: null }), x = await full(c, u), b = breaks(x, [["2027-01-18"]], { how: "shift" });
  await ok(c, "PATCH", "/units/" + u, { ...b, params: { ...b.params, weekdays: [{ day: 1, minutes: 40, time: "08:00" }, { day: 3, minutes: 40, time: "10:00" }] } });
  assert.deepEqual([plan(c, u), stored(c, u).end], ["01-11 08:00, 01-12 08:00, 01-20 10:00, 01-25 08:00, 01-27 10:00", null]);
});

/* ---------- B6: Klasse aus dem Stundenplan genommen ---------- */
test("Klasse herausgenommen: „Ohne Termin behalten“ trägt nichts ein, „In den Papierkorb“ nimmt die kommenden Sitzungen mit – bei beiden Knöpfen; kehrt die Klasse zurück, werden nur entfallene Termine neu verteilt", async () => {
  for (const [school, klasse] of SCHOOLS) for (const shift of [true, false]) {
    const what = school + (shift ? "" : ", nur speichern"), a = await world(klasse), p = await save(a.c, change("2027-01-18", [[a.k, "out"]]), shift, "undated");
    assert.deepEqual([plan(a.c, a.u), stored(a.c, a.u).revise.keep, trash(a.c), p.saved.units.map((y) => [y.lost, y.trashed, y.pending])], ["01-11 08:00, 01-12 08:00, –, –, –", undefined, [], [[3, undefined, false]]], what);
    await save(a.c, change("2027-01-20", [[a.k, pairs(">Mo 08:00, >Di 08:00")]], { extend: [a.u] }));
    assert.equal(plan(a.c, a.u), "01-11 08:00, 01-12 08:00, 01-25 08:00, 01-26 08:00, 02-01 08:00", what);
    const b = await world(klasse), q = await save(b.c, change("2027-01-18", [[b.k, "out"]]), shift, "trash");
    assert.deepEqual([plan(b.c, b.u), trash(b.c).map((t) => t.actor), q.saved.units.map((y) => [y.lost, y.trashed, y.pending]), hint(await full(b.c, b.u))],
      ["01-11 08:00, 01-12 08:00", ["lehrkraft", "lehrkraft", "lehrkraft"], [[0, 3, false]], ["Neuer Stundenplan ab Mo, 18.01.2027. 3 Stunden kamen in den Papierkorb.", "Bitte überarbeiten Sie die Einheit."]], what);
    for (const t of trash(b.c)) await restore(b.c, t.id);
    assert.deepEqual([rowsOf(b.c, b.u).map((r) => r.uid), plan(b.c, b.u)], [b.uids, "01-11 08:00, 01-12 08:00, –, –, –"], what);
  }
});
test("Klasse herausgenommen: Kommt beim Speichern etwas dazwischen, ist weder etwas gelöscht noch ein Eintrag entstanden", async () => {
  const { c, k, u, ids } = await world(SCHOOLS[0][1]), body = change("2027-01-18", [[k, "out"]]), { check } = await preview(c, body), send = () => api(c, "POST", "/timetable", { ...body, check, shift: true, how: { [k.id]: "trash" } }), put = c.env.FILES.put;
  for (const act of [() => c.db.raw.prepare("UPDATE units SET version=version+1 WHERE id=?").run(u), () => file(c, ids[3])]) {
    let state = null; const version = stored(c, u).version;
    c.env.FILES.put = async (...a) => { const r = await put.apply(c.env.FILES, a); if (!state) { act(); state = dump(c); } return r; };
    const r = await send(); c.env.FILES.put = put;
    assert.deepEqual([r.status, r.code, dump(c) === state, snaps(c)], [409, "unit_conflict", true, []]);
    c.db.raw.prepare("UPDATE units SET version=? WHERE id=?").run(version, u);
  }
  assert.equal((await send()).status, 200);
});

/* ---------- Befunde aus dem Gegenlesen ---------- */
test("In den Papierkorb: Ändert sich nach dem Schnappschuss etwas, das die Sitzung nicht als geändert zeigt (Entwurf, Feibeitsblatt, Selbstlern-Phase, Umfrage, Sammlung, Inhalte, Freischaltung, Elternlink), geht nichts verloren", async () => {
  const later = { fb_drafts: (d, l) => d.prepare("INSERT INTO fb_drafts(id, lesson_id, data, source, created_at, updated_at) VALUES('d1', ?, '{}', 'claude', 5, 5)").run(l),
    fb_sheets: (d, l) => d.prepare("INSERT INTO fb_sheets(lesson_id, code, title, created_at) VALUES(?, 'AEH4VY', 'Blatt', 5)").run(l),
    substitutes: (d, l) => d.prepare("INSERT INTO substitutes(lesson_id, status, proposal, created_at, updated_at) VALUES(?, 'vorschlag', '{}', 5, 5)").run(l),
    polls: (d, l) => d.prepare("UPDATE lessons SET polls='[1]' WHERE id=?").run(l), collects: (d, l) => d.prepare("UPDATE lessons SET collects='[1]' WHERE id=?").run(l),
    contents: (d, l) => d.prepare("UPDATE lessons SET contents='[1]' WHERE id=?").run(l), parent_hash: (d, l) => d.prepare("UPDATE lessons SET parent_hash='neu' WHERE id=?").run(l) };
  for (const [what, act] of Object.entries(later)) {
    const { c, u, ids } = await world(SCHOOLS[what === "parent_hash" ? 1 : 0][1]), x = await full(c, u), put = c.env.FILES.put; let state = null;
    c.env.FILES.put = async (...a) => { const r = await put.apply(c.env.FILES, a); if (!state) { act(c.db.raw, ids[2]); state = dump(c); } return r; };
    const r = await api(c, "PATCH", "/units/" + u, breaks(x, [["2027-01-18"]], { how: "trash" })); c.env.FILES.put = put;
    assert.deepEqual([r.status, r.code, dump(c) === state, snaps(c)], [409, "unit_conflict", true, []], what);
    await ok(c, "PATCH", "/units/" + u, breaks(x, [["2027-01-18"]], { how: "trash" }));
    assert.equal(trash(c).length, 1, what + ": danach geht es");
  }
});
test("Rahmendaten, Papierkorb: Scheitert die Anfrage an einer anderen Angabe (Klasse gibt es nicht mehr), bleibt kein Schnappschuss liegen", async () => {
  const { c, u } = await world(SCHOOLS[0][1]), x = await full(c, u), state = dump(c), r = await api(c, "PATCH", "/units/" + u, breaks(x, [["2027-01-18"]], { how: "trash", courseId: "k0000000000000000" }));
  assert.ok(r.status >= 400 && r.status < 500, r.error);
  assert.deepEqual([dump(c) === state, snaps(c)], [true, []]);
});
test("Nach dem Wiederherstellen sagt der Hinweis nicht mehr „im Papierkorb“, auch nicht nach einem neuen Stundenplan; stellt Claude sie wieder her, steht das an der Einheit", async () => {
  const { c, u, ids } = await world(SCHOOLS[0][1]);
  await cancel(c, ids[1], "trash");
  assert.match(hint(await full(c, u))[0], /in den Papierkorb/);
  await mcp(c, "restore_from_trash", { eintrag_id: trash(c)[0].id });
  const x = await full(c, u);
  assert.deepEqual([hint(x), rows(c, "SELECT source FROM units WHERE id=?", u)[0].source], [["Ausgefallen: Di, 12.01.2027. Unterricks hat diese Stunde ohne Termin in der Einheit behalten.", "Ohne Termin: „Stunde 2“."], "claude"]);
  assert.ok(!P.revisionFacts(x, P.reviseItems(x.revise), false).includes("Papierkorb"));
  const b = await world(SCHOOLS[0][1]), said = async () => hint(await full(b.c, b.u))[0];
  await save(b.c, change("2027-01-18", [[b.k, "out"]]), true, "trash");
  const list = trash(b.c), seen = [];
  for (const t of list) { await restore(b.c, t.id); seen.push(await said()); }
  assert.deepEqual(seen, ["Neuer Stundenplan ab Mo, 18.01.2027. 2 Stunden kamen in den Papierkorb.", "Neuer Stundenplan ab Mo, 18.01.2027. 1 Stunde kam in den Papierkorb.", "Neuer Stundenplan ab Mo, 18.01.2027."]);
});
test("„Achtung: Stunde n dauert …“ nennt die Nummer von heute: Nach dem Papierkorb rücken die folgenden auf", async () => {
  const { c, u, ids, uids } = await world(SCHOOLS[0][1]), rev = { open: true, items: [{ id: "a1", how: "shift", date: "2027-01-05", lessonId: "x", title: "", at: 1, lengths: [uids[2], uids[4]].map((uid, i) => ({ uid, n: i ? 5 : 3, from: 45, to: 90 })) }], undated: [], undo: null };
  c.db.raw.prepare("UPDATE units SET revise=? WHERE id=?").run(JSON.stringify(rev), u);
  await cancel(c, ids[2], "trash");
  const said = hint(await full(c, u)).filter((t) => t.startsWith("Achtung"));
  assert.deepEqual(said, ["Achtung: Stunde 4 dauert am neuen Termin 90 statt 45 Minuten."]);
});
test("Rahmendaten: Weicht das Datum einer Sitzung von ihrer Zeile ab (alter Bestand), zählt in Frage, Verschieben und Speichern das der Sitzung", async () => {
  const start = async () => { const w = await world(SCHOOLS[0][1]); w.c.db.raw.prepare("UPDATE lessons SET lesson_date='2027-01-20', start_time='10:00' WHERE id=?").run(w.ids[2]); return { ...w, x: await full(w.c, w.u) }; };   // Zeile 3: Mo, 18.01.
  const a = await start();
  await ok(a.c, "PATCH", "/units/" + a.u, breaks(a.x, [["2027-01-18"]]));   // an diesem Tag liegt keine Sitzung
  const b = await start(), r = await api(b.c, "PATCH", "/units/" + b.u, breaks(b.x, [["2027-01-20"]]));
  assert.deepEqual([r.status, r.code, r.lessons.map((l) => [l.n, l.date, l.time]), r.answers.shift.blocked], [409, "ask_how", [[3, "2027-01-20", "10:00"]], null]);
  await ok(b.c, "PATCH", "/units/" + b.u, breaks(b.x, [["2027-01-20"]], { how: "undated" }));
  assert.deepEqual(rows(b.c, "SELECT lesson_date FROM lessons WHERE id=?", b.ids[2]), [{ lesson_date: null }]);
  assert.equal(plan(b.c, b.u), "01-11 08:00, 01-12 08:00, –, 01-19 08:00, 01-25 08:00");
});
test("Papierkorb über Rahmendaten und Stundenplan: nicht, während in einer dieser Sitzungen die Live-Präsentation läuft – auch als Probe für einen späteren Tag", async () => {
  const { c, k, u, ids } = await world(SCHOOLS[0][1]), x = await full(c, u), state = dump(c);
  c.live.set(ids[2], Date.now());
  await rejects(c, 409, "live", [["PATCH", "/units/" + u, breaks(x, [["2027-01-18"]], { how: "trash" })]]);
  const body = change("2027-01-18", [[k, "out"]]), { check } = await preview(c, body), r = await api(c, "POST", "/timetable", { ...body, check, shift: true, how: { [k.id]: "trash" } });
  assert.deepEqual([r.status, r.code, dump(c) === state, snaps(c)], [409, "live", true, []]);
  c.live.clear();
  await ok(c, "PATCH", "/units/" + u, breaks(x, [["2027-01-18"]], { how: "trash" }));
});
test("Unterrichtsfreie Tage: „ohne Termin“ meldet nur Stunden, die das Verschieben verdrängt hat, nicht die, die ohnehin ohne bleiben sollen", async () => {
  const { c, ids } = await world(SCHOOLS[0][1]);
  await cancel(c, ids[1], "undated");
  const r = await ok(c, "POST", "/free-days", { label: "Studientag", from: "2027-01-18", to: "2027-01-19", scope: "gym", shift: true });
  assert.deepEqual(r.shifted.map((y) => y.undated.map((z) => z.n)), [[5]]);
});
test("Zu den Ergebnissen der Schüler:innen zählen Umfragen, Sammlungen und das Plenum einer Argumentationswippe, nicht die bloß freigeschaltete Wippe", async () => {
  const { c, ids } = await world(SCHOOLS[0][1]);
  c.db.raw.prepare("UPDATE lessons SET wippes='[{\"f\":1}]' WHERE id=?").run(ids[0]); at("2027-01-11", "12:00");
  let list = [];
  const live = c.env.LIVE; c.env.LIVE = { ...live, get: (id) => ({ fetch: async (url) => (url === "https://live/plenums" ? Response.json({ plenums: list }) : live.get(id).fetch(url)) }) };
  for (const [x, want] of [[[], false], [[{ k: "a", args: 0, voters: 0 }], false], [[{ k: "a", args: 2, voters: 0 }], true]]) { list = x; assert.equal((await dry(c, ids[0])).results, want); }
});
test("selfSaving: settle wartet auf ein laufendes Speichern, holt ein vorgemerktes oder gescheitertes nach und sagt, ob alles gespeichert ist", async () => {
  const { selfSaving } = await import("../../public/shared.js");
  let runs = 0, timer = false, free = null, next = true;
  const s = selfSaving(() => { runs++; timer = false; const good = next; return new Promise((done) => { free = () => done(good); }); }, () => timer), ticks = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }, go = async (p) => { await ticks(); free(); return p; };
  assert.deepEqual([await s.settle(), runs], [true, 0], "nichts zu speichern");
  next = false; s.save();                                          // läuft noch und scheitert gleich
  const a = s.settle(); free(); await ticks();
  assert.deepEqual([await go(a), runs], [false, 2], "ein zweiter Versuch, auch der scheitert");
  next = true;
  assert.deepEqual([await go(s.settle()), runs, await s.settle(), runs], [true, 3, true, 3]);
  timer = true;
  assert.deepEqual([await go(s.settle()), runs], [true, 4], "vorgemerkt");
  s.save(); const one = free; let said = null; s.settle().then((x) => { said = x; });
  next = false; s.save(); one(); await ticks();                    // während des Wartens beginnt ein neues: Auch das zählt
  assert.deepEqual([said, runs], [null, 6]);
  free(); await ticks(); assert.equal(runs, 7); free(); await ticks(); assert.equal(said, false);
});
