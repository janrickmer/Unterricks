// Einheit speichern (Umbau 3.H2 Teil A: A4, A6, A8; Abnahmekriterien 9, 11, 12): Zeilen und Sitzungen in einem Batch, gebunden an die Version der Einheit; „Termine neu verteilen“; was nie
// gespeichert wird; Kompetenz; Stundenplan einer neuen Einheit; Halbjahr und Schuljahr wechseln. Erwartungen aus docs/umbau/pakete/3-H2.md und docs/umbau/DATENMODELL.md (hier „DM“).
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs"), { addDays } = await import("../../public/shared.js"), { withStarts, keepStarts, swapRows } = await import("../../public/planning.js"), { sha256Hex } = await import("../../worker/lib.js"), { setSetting } = await import("../../worker/db.js");
const U = await import("../../worker/units.js"), L = await import("../../worker/lessons.js"), FD = await import("../../worker/freedays.js"), G = await import("../../worker/gs.js"), { routeMcp } = await import("../../worker/mcp.js");

const TOKEN = "lehrkraft-token-123", GS = "gs1a2b3c4d", NEXT = "gy00000099", PLAN = { lernaufgabe: "Ein Streitgespräch führen", schritte: [] };
const MO = { day: 1, minutes: 45, time: "08:00" }, DI = { day: 2, minutes: 45, time: "09:00" }, MI = { day: 3, minutes: 90, time: "10:00" }, DO = { day: 4, minutes: 60, time: "12:00" };
const TIME = { start: "2026-11-02", end: "2026-11-25", weekdays: [MO, MI] };   // Mo 02.11. bis Mi 25.11.2026: acht Termine
const FOUR = ["11-02 08:00 45", "11-04 10:00 90", "11-09 08:00 45", "11-11 10:00 90"], [A, B, C, D] = FOUR;   // die ersten vier: So stehen die Stunden A bis D
const K1 = { bereich: "Bereich Eins", text: "Sie erklären den Konflikt." }, K2 = { bereich: "Bereich Zwei", text: "" };

async function ctx(now = "2026-10-26T07:00:00Z") {
  const c = { ...fakeCtx(), now: Date.parse(now) };
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, 4102444800000, ?2)").bind(await sha256Hex(TOKEN), c.now).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  // seit 3.H3 muss ein neu gewählter Bereich in der geltenden Liste stehen
  c.db.raw.prepare("INSERT INTO competences(subject, level, names, source, updated_at) VALUES('powi', 'sek1', ?, 'lehrkraft', 1)").run(JSON.stringify([K1.bereich, K2.bereich, "Ä".repeat(80)]));
  return c;
}
/* Route aufrufen → {…Antwort, status} bzw. {status, code, error}; Werkzeug des Konnektors → {content, isError?}; done: muss geklappt haben. u ist überall die Einheit, mindestens {id} */
const send = async (c, fn, body, ...args) => {
  const request = new Request("https://unterricks.test/x", { method: body === undefined ? "GET" : "POST", headers: { Authorization: "Bearer " + TOKEN }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const r = await fn({ ...c, request, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { ...(await r.json()), status: r.status }; } catch (e) { return { status: e.status || 500, code: e.code, error: e.message }; }
};
const mcp = async (c, name, args) => {
  const r = await send(c, routeMcp, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, "geheim");
  return r.result || { isError: true, content: [{ text: JSON.stringify(r) }] };
};
const done = (r, msg = "") => { assert.ok(r.content ? !r.isError : r.status === 200, msg + " " + JSON.stringify(r).slice(0, 300)); return r; };
const create = (c, body) => send(c, U.routeUnitCreate, { title: "Demokratie", params: TIME, ...body }), get = async (c, u) => (await send(c, U.routeUnitGet, undefined, u.id)).unit;
const patch = (c, u, body) => send(c, U.routeUnitPatch, body, u.id), sessions = (c, u) => send(c, U.routeUnitSessions, undefined, u.id);
const patchLesson = (c, id, body) => send(c, L.routeLessonPatch, body, id), lid = (u, i) => u.lessons.find((l) => l.row === u.rows[i].uid).id;
/* „Änderungen speichern“ in der Tabelle: change = {Stelle: geänderte Angaben}. Claude speichert den Plan: titles = "ABCD", nach Position oder mit uid */
const save = (c, u, change = {}, more = {}) => patch(c, u, { rows: u.rows.map((r, i) => ({ ...r, ...change[i] })), baseVersion: u.version, ...more });
const hours = (titles) => [...titles].map((x) => ({ stundenfrage: x, ablauf: ["Einstieg"] }));
const claude = (c, u, titles, uid, v = u.version) => mcp(c, "save_unit_plan", { unit_id: u.id, base_version: v, plan: PLAN, stunden: hours(titles).map((x, i) => ({ ...x, ...(uid && u.rows[i] ? { uid: u.rows[i].uid } : {}) })) });
/* was in der Datenbank steht */
const sql = (c, q, ...a) => c.db.raw.prepare(q).all(...a).map((x) => ({ ...x })), dump = (c) => ["units", "lessons", "chat", "courses", "course_times"].map((t) => sql(c, "SELECT * FROM " + t));
const unit = (c, u) => sql(c, "SELECT * FROM units WHERE id=?", u.id)[0], rowsOf = (c, u) => JSON.parse(unit(c, u).rows), lessons = (c, u) => sql(c, "SELECT * FROM lessons WHERE unit_id=?", u.id);
const setRows = (c, u, change) => c.db.raw.prepare("UPDATE units SET rows=?, version=version+1 WHERE id=?").run(JSON.stringify(rowsOf(c, u).map((r, i) => ({ ...r, ...change[i] }))), u.id);
/* Zeilen bzw. ihre Sitzungen als „MM-TT HH:MM Minuten“ (– = leer, null = keine Sitzung); gleich: Einheit und Sitzungen stehen beide so da */
const text = (d, t, m) => [d ? d.slice(5) : "–", t || "–", m ?? "–"].join(" "), inRows = (c, u) => rowsOf(c, u).map((r) => text(r.date, r.time, r.minutes));
const perRow = (c, u, fn) => { const by = new Map(lessons(c, u).map((l) => [l.unit_row, l])); return rowsOf(c, u).map((r) => (by.has(r.uid) ? fn(by.get(r.uid)) : null)); };
const inLessons = (c, u) => perRow(c, u, (l) => text(l.lesson_date, l.start_time, l.duration_min)), stamps = (c, u) => perRow(c, u, (l) => l.updated_at);
const gleich = (c, u, want, msg) => assert.deepEqual({ zeilen: inRows(c, u), sitzungen: inLessons(c, u) }, { zeilen: want, sitzungen: want }, msg);
/* Klasse bzw. Kurs mit den Ständen ihres Stundenplans [[gültig ab, Termine]]; Stände einer Einheit als „bis JJJJ-MM-TT: Wochentage“, zuletzt der jüngste */
const insert = (c, table, cols, ...v) => c.db.raw.prepare("INSERT INTO " + table + "(" + cols + ", created_at, updated_at) VALUES(" + v.map(() => "?, ").join("") + "1, 1)").run(...v);
const times = (c, id, list) => { for (const [from, w] of list) insert(c, "course_times", "course_id, valid_from, weekdays", id, from, JSON.stringify(w)); return id; };
const course = (c, id, subject, group, year, list = []) => { insert(c, "courses", "id, subject, group_key, school_year", id, subject, group, year); return times(c, id, list); };
const gsCourse = (c, list) => { insert(c, "gs_courses", "id, grade, school_year", GS, 2, "2026/27"); course(c, GS, "gs", GS, "2026/27", list); return { subject: "gs", klass: GS }; };
const days = (w) => w.map((x) => x.day).join("+");
const states = (c, u) => { const x = unit(c, u); return [...(JSON.parse(x.times_before) || []).map((s) => "bis " + s.until + ": " + days(s.weekdays)), days(JSON.parse(x.params).weekdays)]; };
/* festgelegte Einheit samt Sitzungen, wie sie die Seite bekommt; both: dasselbe an beiden Schulen */
async function planned(c, { titles = "ABCD", ...body } = {}) {
  const { unit: u } = await create(c, { subject: "powi", klass: "8A", ...body });
  await patch(c, u, { plan: PLAN, rows: hours(titles), assignDates: true });
  return (await sessions(c, u)).unit;
}
const both = async (fn) => { for (const school of ["Gymnasium", "Grundschule"]) { const c = await ctx(); await fn(c, await planned(c, school === "Grundschule" ? gsCourse(c) : {}), school); } };

/* ---------- Einheit und Sitzungen stehen gleich (DM 5.1, Kriterium 11) ---------- */
test("Tabelle speichern (DM 5.1, beide Schulen): Datum, Beginn und Dauer der Sitzungen folgen der Zeile, auch „ohne Termin“; nur geänderte Sitzungen bekommen ein neues updated_at", () => both(async (c, u, school) => {
  gleich(c, u, FOUR, school);
  const t0 = c.now, want = [A, "– – 90", "11-17 11:35 60", D], now = c.now += 1000;
  const r = await save(c, u, { 1: { date: null, time: null }, 2: { date: "2026-11-17", time: "11:35", minutes: 60 }, 3: { time: null } });
  // Hat nur die Zeile keinen Beginn (Stunde D), behält die Sitzung ihren, und die Zeile übernimmt ihn
  assert.deepEqual([r.status, inRows(c, u), inLessons(c, u), stamps(c, u)], [200, want, want, [t0, now, now, t0]], school);
  const before = lessons(c, u);
  c.now += 1000; done(await save(c, r.unit));
  assert.deepEqual(lessons(c, u), before, school + ": Ein zweiter Lauf mit denselben Zeilen fasst keine Sitzung an");
}));
test("Verliert eine Sitzung ihr Datum, verliert sie auch den Beginn – auch in der Zeile, deren alten Beginn die Tabelle noch mitschickt", () => both(async (c, u, school) => {
  done(await save(c, u, { 2: { date: null } }));   // so schickt es public/units.js, wenn die Lehrkraft in der Tabelle das Datum leert
  gleich(c, u, [A, B, "– – 45", D], school);
}));
test("Der Spiegel trägt auch die Dauer: In der Zeile geleert, ist sie auch in der Sitzung leer", async () => {
  const c = await ctx(), u = await planned(c);
  done(await save(c, u, { 1: { minutes: null } }));
  gleich(c, u, [A, "11-04 10:00 –", C, D]);
});
test("Eine Dauer aus der Sitzung (dort sind 5 bis 600 Minuten erlaubt) übersteht das Speichern der Tabelle", async () => {
  const c = await ctx(), u = await planned(c), want = ["11-02 08:00 15", B, C, "11-11 10:00 270"];
  for (const [i, durationMin] of [[0, 15], [3, 270]]) done(await patchLesson(c, lid(u, i), { durationMin }));
  gleich(c, u, want, "nach der Änderung in den Sitzungen");
  done(await save(c, await get(c, u)));
  gleich(c, u, want, "nach „Änderungen speichern“ in der Einheit, ohne dass dort etwas geändert wurde");
});
test("Mehr als 40 Sitzungen: Alle folgen, mit einer Anweisung für alle (so viele Datenbank-Anweisungen wie bei einer) – in der Tabelle und bei „Termine neu verteilen“", async () => {
  const c = await ctx(), u = await planned(c, { titles: "ABCDEFGHIJKLMNOPQRSTUVWXYZ".repeat(3).slice(0, 60), params: { ...TIME, end: "2027-07-28" } });
  const change = u.rows.map((r, i) => (i % 5 ? { date: addDays(r.date, 1), time: "12:00", minutes: 60 } : { date: null, time: null, minutes: r.minutes }));
  const count = async (...args) => { const n = c.db.counter.n; done(await save(c, await get(c, u), ...args)); return c.db.counter.n - n; }, one = await count(change.slice(0, 1));
  assert.equal(await count(change), one);
  gleich(c, u, change.map((r) => text(r.date, r.time, r.minutes)));
  assert.equal(await count({}, { assignDates: true }), one);
  gleich(c, u, u.slots.slice(0, 60).map((s) => text(s.date, s.time, s.minutes)));
});
test("Datum, Beginn oder Dauer in der Sitzung geändert (beide Schulen): Die Zeile folgt, auch geleert; ohne Termin bekommt auch sie das Datum; leeren lässt es sich dort nicht", () => both(async (c, u, school) => {
  const b = lid(u, 1);
  for (const [body, want] of [[{ date: "2026-11-06", startTime: "09:40", durationMin: 60 }, "11-06 09:40 60"], [{ durationMin: null }, "11-06 09:40 –"], [{ startTime: null }, "11-06 – –"],
    [{ date: "2026-11-13", durationMin: 30 }, "11-13 – 30"]]) {
    done(await patchLesson(c, b, body));
    gleich(c, u, [A, want, C, D], school + " " + JSON.stringify(body));
  }
  const before = dump(c);
  for (const date of [null, "", "2026-02-30"]) assert.equal((await patchLesson(c, b, { date, durationMin: 60 })).status, 400, school + " " + date);
  assert.deepEqual(dump(c), before);
  done(await save(c, await get(c, u), { 2: { date: null, time: null } }));
  // ohne Termin kein Beginn (DM 5.1): Er wird abgelehnt statt gespeichert und beim nächsten Speichern der Einheit verworfen; leeren und die Dauer ändern geht
  const undated = dump(c);
  for (const r of [await patchLesson(c, lid(u, 2), { startTime: "09:40", title: "Neu" }), await mcp(c, "update_lesson", { lesson_id: lid(u, 2), beginn: "09:40" })])
    assert.match(r.error || r.content[0].text, /noch keinen Termin.*zuerst das Datum/, school);
  assert.deepEqual(dump(c), undated);
  done(await patchLesson(c, lid(u, 2), { startTime: null, durationMin: 50 }));
  gleich(c, u, [A, "11-13 – 30", "– – 50", D], school);
  done(await patchLesson(c, lid(u, 2), { date: "2026-11-20", startTime: "07:50", durationMin: 45 }));
  gleich(c, u, [A, "11-13 – 30", "11-20 07:50 45", D], school);
}));
/* Eine Stunde ohne Termin bekommt von Hand nur ein Datum. Der Stundenplan hat montags 08:00 (45 Minuten) und mittwochs 10:00 (90 Minuten) einen Termin, sonst keinen */
test("Bekommt eine Stunde einen Termin ohne Uhrzeit (Verteilen, unterrichtsfreier Tag), hat auch ihre Sitzung keinen Beginn; das nächste Speichern trägt keinen alten ein (DM 5.1, 5.4)", async () => {
  const start = async () => { const c = await ctx(); return [c, await planned(c, { titles: "AB", params: { ...TIME, weekdays: [MI, { day: 1, minutes: 45, time: null }] } })]; };
  const [c, u] = await start(); done(await save(c, u, { 0: { date: "2026-11-04", time: "10:00" } }));   // A von Hand auf den Mittwoch
  done(await patch(c, u, { rows: (await get(c, u)).rows, assignDates: true })); gleich(c, u, ["11-02 – 45", "11-04 10:00 90"]);
  done(await save(c, await get(c, u))); gleich(c, u, ["11-02 – 45", "11-04 10:00 90"]);
  const [d, v] = await start(); done(await send(d, FD.routeFreeDayCreate, { from: "2026-11-02", to: "2026-11-02", label: "Pädagogischer Tag", scope: "gym", shift: true }));
  assert.deepEqual(inLessons(d, v), inRows(d, v)); assert.deepEqual(inRows(d, v), ["11-04 10:00 90", "11-09 – 45"]);
});
test("Steht eine Stunde schon auf einem unterrichtsfreien Tag, dürfen zwei Stunden den Platz tauschen; ein weiterer freier Tag wird weiter abgelehnt, mit der Nummer der Stunde (DM 5.4)", async () => {
  await both(async (c, u, school) => {
    done(await send(c, FD.routeFreeDayCreate, { from: "2026-11-09", to: "2026-11-09", label: "Studientag", scope: "both", shift: false }));
    const [a, b, x, d] = (await get(c, u)).rows, at = (r, p) => ({ ...r, date: p.date, time: p.time, minutes: p.minutes }), now = await get(c, u);
    done(await patch(c, u, { rows: [a, at(x, b), at(b, x), d], baseVersion: now.version }), school); gleich(c, u, FOUR, school);
    const v = await get(c, u), r = await save(c, v, { 3: { date: "2026-11-09" } });
    assert.deepEqual([r.status, /^Stunde 4: /.test(r.error)], [400, true], school + " " + r.error); gleich(c, u, FOUR, school);
  });
});
test("Ältere Zeilen ohne Termin, Beginn oder Dauer bekommen sie beim Start und in der Nacht von ihrer Sitzung – einmal, gebunden an die Version, ohne „zuletzt geändert“ zu ändern", async () => {
  const c = await ctx(), u = await planned(c), stand = unit(c, u).updated_at;
  setRows(c, u, { 0: { date: null, time: null, minutes: null }, 1: { time: null }, 2: { minutes: null } });
  const v = unit(c, u).version, saetze = JSON.stringify(sql(c, "SELECT * FROM lessons"));
  await U.fillRows(c.db); gleich(c, u, FOUR); assert.deepEqual([unit(c, u).version, unit(c, u).updated_at, JSON.stringify(sql(c, "SELECT * FROM lessons"))], [v + 1, stand, saetze]);
  await U.fillRows(c.db); assert.equal(unit(c, u).version, v + 1, "ein zweiter Lauf ändert nichts");
  // wirklich ohne Termin (auch in der Sitzung) bleibt so; kaputte Zeilen stören nicht; je Prozess einmal
  done(await save(c, await get(c, u), { 3: { date: null } })); c.db.raw.prepare("INSERT INTO units(id, subject, klass, title, params, plan, rows, status, version, created_at, updated_at) VALUES('kaputt', 'powi', '8A', 't', '{}', '{}', 'x', 'entwurf', 1, 1, 1)").run();
  const w = unit(c, u).version; await U.rowsReady(c.db); assert.deepEqual([inRows(c, u)[3], unit(c, u).version], ["– – 90", w]);
  setRows(c, u, { 0: { date: null, time: null } }); await U.rowsReady(c.db); assert.equal(inRows(c, u)[0], "– – 45"); await U.fillRows(c.db); gleich(c, u, [A, B, C, "– – 90"]);
});
test("„Termine neu verteilen“ lässt bei Terminen ohne Uhrzeit den Beginn stehen, der für den Tag von Hand eingetragen ist – ob er in der Zeile oder nur in der Sitzung steht (DM 4.1, 5.1)", async () => {
  const OHNE = [{ day: 1, minutes: 45, time: null }], tage = ["11-02", "11-09", "11-16", "11-23"], mit = ["08:00", "09:00", null, "10:00"];
  for (const nurSitzung of [false, true]) {
    const c = await ctx(), u = await planned(c, { params: { ...TIME, end: "2026-12-16", weekdays: OHNE } });
    for (const [i, t] of mit.entries()) if (t) done(await patchLesson(c, lid(u, i), { startTime: t }));
    if (nurSitzung) setRows(c, u, Object.fromEntries(mit.map((_, i) => [i, { time: null }])));
    const soll = tage.map((d, i) => d + " " + (mit[i] || "–") + " 45"), verteilen = async (rows) => done(await patch(c, u, { rows, assignDates: true }));
    await verteilen((await get(c, u)).rows); gleich(c, u, soll);
    // eine Stunde fällt weg: Der Beginn gehört zum Tag, nicht zur Stunde
    const rest = (await get(c, u)).rows; await verteilen([rest[0], rest[2], rest[3]]);
    assert.deepEqual(inRows(c, u), soll.slice(0, 3)); assert.deepEqual(inLessons(c, u), soll.slice(0, 3));
  }
});
/* Termine ohne Uhrzeit, der Beginn von Hand eingetragen (starts je Stunde, null = keiner) – in der Zeile und der Sitzung oder (ältere Einheiten) nur in der Sitzung */
const OHNE = [{ day: 1, minutes: 45, time: null }];
const vonHand = async (fn, starts = ["08:00", "09:00", null, "10:00"], more = () => ({})) => {
  for (const nurSitzung of [false, true]) {
    const c = await ctx(), u = await planned(c, { titles: "ABCD".slice(0, starts.length), params: { ...TIME, end: "2026-12-16", weekdays: OHNE }, ...more(c) });
    for (const [i, t] of starts.entries()) if (t) done(await patchLesson(c, lid(u, i), { startTime: t }));
    if (nurSitzung) setRows(c, u, Object.fromEntries(starts.map((_, i) => [i, { time: null }])));
    await fn(c, u, nurSitzung ? "Beginn nur in der Sitzung" : "Beginn in Zeile und Sitzung");
  }
};
test("… ebenso beim Verschieben wegen unterrichtsfreier Tage und bei einer Krankmeldung (Grundschule): Jede Stunde bekommt den Beginn, der an ihrem neuen Tag stand", async () => {
  await vonHand(async (c, u, wie) => {
    done(await send(c, FD.routeFreeDayCreate, { from: "2026-11-02", to: "2026-11-02", label: "Pädagogischer Tag", scope: "gym", shift: true }));
    gleich(c, u, ["11-09 09:00 45", "11-16 – 45", "11-23 10:00 45", "11-30 – 45"], wie);
  });
  // die ausgefallene Stunde nimmt ihren Beginn nicht mit: Er bleibt beim Ausfall-Eintrag
  await vonHand(async (c, u, wie) => {
    const { version } = done(await send(c, G.routeLessonCancel, { dryRun: true }, lid(u, 1)));
    done(await send(c, G.routeLessonCancel, { version, how: "shift" }, lid(u, 1)));
    // die Zeile vor dem Ausfall fasst die Krankmeldung nicht an: Steht ihr Beginn nur in der Sitzung, übernimmt sie ihn beim nächsten Speichern der Einheit
    const want = ["11-02 08:00 45", "11-16 – 45", "11-23 10:00 45", "11-30 – 45"];
    assert.deepEqual([inLessons(c, u), inRows(c, u).slice(1)], [want, want.slice(1)], wie);
    done(await save(c, await get(c, u))); gleich(c, u, want, wie + ", danach gespeichert");
    assert.deepEqual(lessons(c, u).filter((l) => l.cancelled).map((l) => text(l.lesson_date, l.start_time, l.duration_min)), ["11-09 09:00 45"], wie);
  }, undefined, gsCourse);
});
test("… und „rückgängig“ stellt nach der Krankmeldung Zeilen und Sitzungen samt den Beginnen genau so wieder her", () => vonHand(async (c, u, wie) => {
  const before = [inRows(c, u), inLessons(c, u)], { version } = done(await send(c, G.routeLessonCancel, { dryRun: true }, lid(u, 1)));
  done(await send(c, G.routeLessonCancel, { version, how: "shift" }, lid(u, 1)));
  assert.notDeepEqual([inRows(c, u), inLessons(c, u)], before);
  done(await send(c, G.routeCancelUndo, { undoId: JSON.parse(unit(c, u).revise).undo.id }, u.id));
  assert.deepEqual([inRows(c, u), inLessons(c, u)], before, wie);
}, undefined, gsCourse));
test("… und wenn Claude eine Stunde weglässt (save_unit_plan mit uid, beide Schulen): Die nächste bekommt ihren Tag samt Beginn", async () => {
  for (const more of [() => ({}), gsCourse]) await vonHand(async (c, u, wie) => {
    const stunden = [0, 2, 3].map((i) => ({ uid: u.rows[i].uid, stundenfrage: "ABCD"[i], ablauf: ["Einstieg"] }));
    done(await mcp(c, "save_unit_plan", { unit_id: u.id, base_version: unit(c, u).version, plan: PLAN, stunden: [...stunden, { stundenfrage: "E", ablauf: ["Einstieg"] }] }));
    const gs = more === gsCourse, want = gs ? ["11-02 08:00 45", "11-09 09:00 45", "11-16 – 45", "11-23 10:00 45"] : ["11-02 08:00 45", "11-16 – 45", "11-23 10:00 45", "11-09 09:00 45"];
    assert.deepEqual([inRows(c, u), inLessons(c, u)], [want, [...want.slice(0, 3), null]], (gs ? "Grundschule, " : "Gymnasium, ") + wie);
  }, undefined, more);
});
test("Es zählt, was gespeichert ist: Ein Datum, das in der Tabelle noch nicht gespeichert ist, nimmt seinen Beginn nicht auf einen anderen Tag mit", async () => {
  const c = await ctx(), u = await planned(c, { titles: "ABC", params: { ...TIME, weekdays: OHNE } });
  done(await patchLesson(c, lid(u, 1), { startTime: "09:00" }));
  const { rows } = await get(c, u);
  done(await patch(c, u, { rows: rows.map((r, i) => (i === 1 ? { ...r, date: "2026-11-16" } : r)), assignDates: true }));
  gleich(c, u, ["11-02 – 45", "11-09 09:00 45", "11-16 – 45"]);
});
test("keepStarts: Der Beginn gehört zum Tag – zuerst der Stunde, die ihn hatte, sonst der nächsten; mehrere an einem Tag folgen der Reihenfolge der Einheit; keiner wird doppelt vergeben, Unberührtes bleibt", () => {
  const r = (uid, date, time = null) => ({ uid, date, time }), T = "2026-11-02", V = "2026-11-09";
  const run = (next, had, fest) => { const input = JSON.stringify([next, had]), out = keepStarts(next, had, new Set(fest)); assert.equal(JSON.stringify([next, had]), input, "die Eingabe bleibt"); return out.map((x) => x.uid + " " + (x.time || "–")); };
  assert.deepEqual(run([r("b", T), r("c", T)], [r("a", T, "08:00"), r("b", T, "10:00"), r("c", V)]), ["b 08:00", "c 10:00"], "a ist weg, c rückt nach");
  assert.deepEqual(run([r("a", T), r("b", T)], [r("a", T), r("b", T, "10:00")]), ["a –", "b 10:00"], "b behält ihren, auch wenn a vorher steht");
  assert.deepEqual(run([r("a", T, "08:00"), r("b", T)], [r("x", T, "08:00"), r("b", V, "09:00")]), ["a 08:00", "b –"], "08:00 ist vergeben, 09:00 gehört zu einem anderen Tag");
  assert.deepEqual(run([r("a", T), r("b", T), r("c", null)], [r("x", T, "08:00")], ["a"]), ["a –", "b 08:00", "c –"], "a bleibt unberührt, c hat keinen Termin");
  assert.deepEqual(run([r("a", T), r("b", T)], [r("a", T, "10:00"), r("b", T, "08:00")]), ["a 08:00", "b 10:00"], "der Reihe nach");
  assert.deepEqual(run([r("a", T), r("b", T)], [r("a", T, "08:00"), r("b", V)], ["a"]), ["a –", "b –"], "08:00 steht nur in der Sitzung der unberührten Stunde und bleibt ihr");
});
/* Tausch, wie ihn die Seite schickt: platz an jeder Stunde, die auf dem Platz einer anderen steht, der keinen Beginn hat (unitpage.test.mjs) */
const tausch = (rows, i, j) => swapRows(rows, i, j).map((r, k) => (r.date && !r.time && r.uid !== rows[k].uid ? { ...r, platz: true } : r));
const namen = (c, u) => rowsOf(c, u).map((r) => r.stundenfrage);
test("Zwei Stunden tauschen den Platz, einer der Plätze hat keinen Beginn: Er hat auch nach dem Speichern keinen, in Zeile und Sitzung; zurückgetauscht steht alles wie vorher (DM 5.4, Kriterium 22)", () =>
  vonHand(async (c, u, wie) => {
    await U.fillRows(c.db);   // Beginne, die nur in der Sitzung stehen, trägt der Server beim Start nach
    const soll = inLessons(c, u), [a, b, x, d] = namen(c, u), los = async (i, j) => { const now = await get(c, u); done(await patch(c, u, { rows: tausch(now.rows, i, j), baseVersion: now.version }), wie); };
    await los(1, 2); gleich(c, u, soll, wie); assert.deepEqual(namen(c, u), [a, x, b, d], wie);
    assert.ok(!unit(c, u).rows.includes("platz"), "nicht gespeichert");
    await los(1, 2); gleich(c, u, soll, wie); assert.deepEqual(namen(c, u), [a, b, x, d], wie);
  }));
test("… ebenso bei zwei Stunden am selben Tag, und wenn die andere danach gelöscht wird", async () => {
  const start = async (change) => { const c = await ctx(), u = await planned(c, { params: { ...TIME, end: "2026-12-16", weekdays: OHNE } }); done(await save(c, u, change)); return [c, u, await get(c, u)]; };
  const [c, u, now] = await start({ 0: { date: "2026-11-09", time: "08:00" }, 1: { date: "2026-11-09", time: null } }), soll = inRows(c, u);
  assert.deepEqual(soll.slice(0, 2).map((x) => x.slice(0, 11)), ["11-09 08:00", "11-09 – 45"].map((x) => x.slice(0, 11)));
  done(await patch(c, u, { rows: tausch(now.rows, 0, 1), baseVersion: now.version })); gleich(c, u, soll);
  const [d, v, then] = await start({ 0: { date: "2026-11-09", time: "08:00" }, 1: { date: "2026-11-16", time: null } }), platz = inRows(d, v)[1];
  d.db.raw.prepare("DELETE FROM lessons WHERE id=?").run(lid(v, 1));   // löschen lässt sich nur eine Stunde ohne Sitzung
  done(await patch(d, v, { rows: tausch(then.rows, 0, 1).slice(1), baseVersion: then.version }));
  assert.deepEqual([inRows(d, v)[0], inLessons(d, v)[0]], [platz, platz]);
});
test("… auch wenn der Stundenplan an diesem Tag einen Beginn hätte: Ein Tausch trägt keinen ein, ein von Hand gesetztes Datum schon (DM 5.1, 5.4)", async () => {
  for (const neu of [false, true]) {   // auch, wenn eine neue Stunde ohne Kennung auf dem Platz steht
    const c = await ctx(), u = await planned(c);
    setRows(c, u, { 1: { time: null } }); c.db.raw.prepare("UPDATE lessons SET start_time=NULL WHERE id=?").run(lid(u, 1));
    const soll = inRows(c, u), now = await get(c, u), rows = tausch(now.rows, 1, 2);
    if (neu) rows[1] = { ...rows[1], uid: undefined };
    if (!neu) { done(await patch(c, u, { rows, baseVersion: now.version })); gleich(c, u, soll); }
    else { c.db.raw.prepare("DELETE FROM lessons WHERE id=?").run(lid(u, 2)); done(await patch(c, u, { rows, baseVersion: now.version })); assert.deepEqual(inRows(c, u), soll); }
  }
  const c = await ctx(), u = await planned(c), now = await get(c, u);
  setRows(c, u, { 1: { time: null } }); c.db.raw.prepare("UPDATE lessons SET start_time=NULL WHERE id=?").run(lid(u, 1));
  const v = await get(c, u); done(await patch(c, u, { rows: v.rows.map((r, i) => (i === 1 ? { ...r, date: "2026-11-23", time: null } : r)), baseVersion: v.version }));
  assert.match(inRows(c, u)[1], /^11-23 08:00/, now.title);
});
const BY_HAND = [[{ date: "2026-11-16" }, "11-16 08:00 45", "freier Termin"], [{ date: "2026-11-18", minutes: null }, "11-18 10:00 90", "samt fehlender Dauer"], [{ date: "2026-11-18" }, "11-18 10:00 45", "eine eigene Dauer bleibt"],
  [{ date: "2026-11-11" }, "11-11 – 45", "der Termin dieses Tages ist schon belegt (Stunde D)"], [{ date: "2026-11-13" }, "11-13 – 45", "kein Termin an diesem Tag"], [{ date: "2027-01-11" }, "01-11 08:00 45", "nach dem Ende der Einheit"]];
test("Datum in der Tabelle von Hand gesetzt, ohne Beginn (beide Schulen): Stunde und Sitzung bekommen Beginn und fehlende Dauer des freien Termins an diesem Tag (DM 5.1) – sonst öffnete sich die Sitzung nie", () => both(async (c, u, school) => {
  done(await save(c, u, { 2: { date: null, time: null } }));
  for (const [change, want, why] of BY_HAND) {
    done(await save(c, await get(c, u), { 2: { time: null, minutes: 45, ...change } })); gleich(c, u, [A, B, want, D], school + ": " + why);
    done(await save(c, await get(c, u), { 2: { date: null, time: null, minutes: 45 } }));
  }
  // zwei Stunden an einem Tag mit nur einem Termin: Ihn bekommt die erste. Wer schon einen Beginn hat, behält ihn – auch wenn die Tabelle das Datum erst leert und dann neu setzt
  done(await save(c, await get(c, u), { 1: { date: null, time: null } }));
  done(await save(c, await get(c, u), { 1: { date: "2026-11-23" }, 2: { date: "2026-11-23" } })); gleich(c, u, [A, "11-23 08:00 90", "11-23 – 45", D], school);
  done(await save(c, await get(c, u), { 1: { date: "2026-11-24" }, 3: { date: "2026-11-30", time: null } })); gleich(c, u, [A, "11-24 08:00 90", "11-23 – 45", "11-30 10:00 90"], school);
}));
test("… ebenso in der Sitzung und über update_lesson (beide Schulen); ausdrücklich ohne Beginn bleibt sie ohne", () => both(async (c, u, school) => {
  const l = lid(u, 2), clear = async () => done(await save(c, await get(c, u), { 2: { date: null, time: null, minutes: 45 } }));
  await clear();
  for (const [{ minutes, ...change }, want, why] of BY_HAND) {
    if (minutes === null) done(await patchLesson(c, l, { durationMin: null }));
    done(await patchLesson(c, l, change)); gleich(c, u, [A, B, want, D], school + ": " + why); await clear();
  }
  done(await mcp(c, "update_lesson", { lesson_id: l, datum: "2026-11-16" })); gleich(c, u, [A, B, "11-16 08:00 45", D], school + ": update_lesson");
  done(await patchLesson(c, l, { date: "2026-11-13" })); gleich(c, u, [A, B, "11-13 08:00 45", D], school + ": Wer schon einen Beginn hat, behält ihn"); await clear();
  done(await patchLesson(c, l, { date: "2026-11-16", startTime: null })); gleich(c, u, [A, B, "11-16 – 45", D], school + ": ausdrücklich ohne");
  done(await patchLesson(c, l, { date: "2026-11-18", durationMin: 30 })); gleich(c, u, [A, B, "11-18 10:00 30", D], school + ": erst mit dem nächsten Datum, mit eigener Dauer");
  // steht der Beginn nur in der Zeile (von vor 3.H2), gilt er: Die Sitzung liegt wieder an ihrem Termin
  c.db.raw.prepare("UPDATE lessons SET lesson_date='2026-11-13', start_time=NULL WHERE id=?").run(l); setRows(c, u, { 2: { date: "2026-11-18", time: "10:15" } });
  done(await patchLesson(c, l, { date: "2026-11-18" })); gleich(c, u, [A, B, "11-18 10:15 30", D], school + ": aus der Zeile");
}));
test("withStarts rechnet rein: nur Stunden mit neuem Datum und ohne Beginn, zwei Termine am selben Tag der Reihe nach, A-/B-Wochen und frühere Stände des Stundenplans zählen, Ferien und Klausur nicht", () => {
  const r = (uid, date, time = null, minutes = null) => ({ uid, date, time, minutes }), old = [r("a", null), r("b", null), r("c", "2026-11-17")], early = { day: 2, minutes: 45, time: "07:50" };
  const params = { ...TIME, weekdays: [DI, early, { ...DO, week: "A" }], exam: { date: "2026-11-10", minutes: 90 }, breaks: [{ from: "2026-11-09", to: "2026-11-13" }], abWeeks: [{ monday: "2026-11-02", week: "A" }], before: [{ until: "2026-11-08", weekdays: [MO] }] };
  const run = (rows) => { const input = JSON.stringify(rows), out = withStarts(rows, old, params); assert.equal(JSON.stringify(rows), input, "die Eingabe bleibt"); return out.map((x) => text(x.date, x.time, x.minutes)); };
  assert.deepEqual(run([r("b", "2026-11-10"), r("neu", "2026-11-10", null, 30), r("a", "2026-11-10")]), ["11-10 07:50 45", "11-10 09:00 30", "11-10 – –"]);   // auch in den Ferien und am Tag der Klausur
  assert.deepEqual(run([r("a", "2026-11-19"), r("b", "2026-11-12"), r("c", "2026-11-17")]), ["11-19 12:00 60", "11-12 – –", "11-17 – –"]);   // Do nur in der A-Woche; c hat kein neues Datum
  assert.deepEqual(run([r("a", "2026-11-02"), r("b", "2026-11-03")]), ["11-02 08:00 45", "11-03 – –"]);   // bis 08.11. galt der frühere Stundenplan
  assert.deepEqual(withStarts([r("a", "2026-11-10")], null, { weekdays: [] }), [r("a", "2026-11-10")]);
});
test("extend_unit: Die Stunde ohne Termin und die neue bekommen Datum, Beginn und Dauer des Termins, ihre Sitzungen ebenso; die übrigen bleiben unberührt", async () => {
  const c = await ctx(), u = await base(c), [a, b, , d] = stamps(c, u), now = c.now += 1000;
  done(await PATHS.extend_unit(c, u, u.version));
  gleich(c, u, [A, B, "11-30 08:00 45", D, "12-02 10:00 90"]);
  assert.deepEqual([stamps(c, u), JSON.parse(unit(c, u).params).end], [[a, b, now, d, now], "2026-12-02"]);
});
/* Zeile B steht (von vor 3.H2) schon ohne Datum, Beginn und Dauer in der Datenbank, ihre Sitzung hat alle drei (an einem Tag, den der Stundenplan nicht kennt). ways = {Weg: Aufruf} */
const healed = async (ways, minutes = 60) => {
  const got = {}, want = "11-06 09:40 " + minutes;
  for (const [name, go] of Object.entries(ways)) {
    const c = await ctx(), u = await planned(c);
    await patchLesson(c, lid(u, 1), { date: "2026-11-06", startTime: "09:40", durationMin: 60 });
    setRows(c, u, { 1: { date: null, time: null, minutes: null } });
    done(await go(c, await get(c, u)), name);
    got[name] = [inRows(c, u)[1], inLessons(c, u)[1]];
  }
  assert.deepEqual(got, Object.fromEntries(Object.keys(ways).map((name) => [name, [want, want]])));
};
test("Zeile schon gespeichert ohne Datum, Sitzung mit (Stand von vor 3.H2): Beim nächsten Speichern bekommt die Zeile den Termin der Sitzung (DM 5.1) – Tabelle und save_unit_plan", () => healed({
  Tabelle: save, "save_unit_plan nach Position": (c, u) => claude(c, u, "ABCD"), "save_unit_plan mit uid": (c, u) => claude(c, u, "ABCD", true) }));
test("… auch bei extend_unit und bei einer Änderung in der Sitzung", async () => {
  await healed({ extend_unit: (c, u) => mcp(c, "extend_unit", { unit_id: u.id, base_version: u.version, termine: 1, stunden: hours("E") }) });
  await healed({ "Dauer in der Sitzung geändert": (c, u) => patchLesson(c, lid(u, 1), { durationMin: 75 }) }, 75);
});
test("… und wenn sich nur der Inhalt einer anderen Stunde ändert", () => healed({ ...ONE_ROW, "update_unit_row mit stunden": (c, u) => PATHS["update_unit_row mit stunden"](c, u, u.version) }));
test("Eine Sitzung mit eigenem Termin anlegen (POST /api/teacher/lessons, beide Schulen): Die Zeile der Einheit folgt; ohne eigene Angaben bleibt die Einheit unberührt", async () => {
  for (const school of ["Gymnasium", "Grundschule"]) {
    const c = await ctx(), { unit: u } = await create(c, { subject: "powi", klass: "8A", ...(school === "Grundschule" ? gsCourse(c) : {}) });
    done(await patch(c, u, { plan: PLAN, rows: hours("ABCD"), assignDates: true }));
    const { version, rows } = await get(c, u), single = (i, own = {}) => send(c, L.routeLessonCreate, { unitId: u.id, unitRow: rows[i].uid, ...own });
    done(await single(0)); assert.equal(unit(c, u).version, version, school);
    done(await single(1, { date: "2026-11-05", startTime: "11:00", durationMin: 60 }));
    assert.deepEqual([inRows(c, u), inLessons(c, u), unit(c, u).version], [[A, "11-05 11:00 60", C, D], [A, "11-05 11:00 60", null, null], version + 1], school);
  }
});

test("… und nie weicht die neue Sitzung von ihr ab: Ändert ein anderer Weg gerade die Einheit, geht es mit dem neuen Stand noch einmal; kommt jedes Mal einer dazwischen, entsteht keine; Unbrauchbares ändert nichts", async () => {
  const c = await ctx(), { unit: u } = await create(c, { subject: "powi", klass: "8A" }), own = { date: "2026-11-05", startTime: "11:00", durationMin: 60 };
  done(await patch(c, u, { plan: PLAN, rows: hours("ABCD"), assignDates: true })); u.rows = rowsOf(c, u);
  const single = (i, body = own) => send(c, L.routeLessonCreate, { unitId: u.id, unitRow: u.rows[i].uid, ...body });
  let end = between(c, () => setRows(c, u, { 0: { stundenfrage: "Neu von Claude" } })), r = await single(1);
  assert.deepEqual([r.status, end(), rowsOf(c, u)[0].stundenfrage, inRows(c, u)[1], inLessons(c, u)[1]], [200, 1, "Neu von Claude", "11-05 11:00 60", "11-05 11:00 60"]);
  end = between(c, () => setRows(c, u, {}), Infinity); r = await single(2); end();
  assert.deepEqual([r.status, r.code, inRows(c, u)[2], inLessons(c, u)[2]], [409, "unit_conflict", C, null]);
  insert(c, "free_days", "id, date_from, date_to, label, scope", "f1f1f1f1f1f1f1f1", "2026-11-05", "2026-11-05", "Studientag", "gym"); const before = dump(c);
  for (const body of [own, { ...own, date: "2026-02-30" }, { ...own, date: "2026-11-06", startTime: "25:00" }, { ...own, date: "2026-11-06", durationMin: 3 }]) assert.equal((await single(3, body)).status, 400, JSON.stringify(body));
  assert.equal((await single(1)).code, "exists"); assert.deepEqual(dump(c), before);
});

/* ---------- Versionskonflikt: ganz oder gar nicht (Kriterium 11) ---------- */
/* festgelegte Einheit der 8A: A, B und D mit Termin, C ohne; A und C mit Kompetenz; die 8A gibt es auch im nächsten Schuljahr */
async function base(c) {
  const u = await planned(c);
  course(c, NEXT, "powi", "8A", "2027/28");   // erst danach: Gäbe es nur ihn, gehörte die Einheit schon dorthin
  return (await save(c, u, { 0: { kompetenz: K1 }, 2: { date: null, time: null, kompetenz: K2 } })).unit;
}
/* Wege, auf denen die Seite und Claude eine Einheit speichern: u = wie gelesen, v = mitgeschickte Version (null: keine); dazu die Wege über eine einzelne Stunde und über die Sitzung */
const PATHS = {
  "Tabelle speichern": (c, u, v) => save(c, u, { 0: { date: "2026-11-03", time: "09:00" }, 3: { date: null, time: null } }, { baseVersion: v }),
  "Termine neu verteilen": (c, u, v) => save(c, u, {}, { params: { ...u.params, weekdays: [DI, DO] }, assignDates: true, baseVersion: v }),
  "anderes Schuljahr": (c, u, v) => patch(c, u, { courseId: NEXT, baseVersion: v }),
  "save_unit_plan nach Position": (c, u, v) => claude(c, u, "ABCD", false, v),
  "save_unit_plan mit uid": (c, u, v) => claude(c, u, "ABC", true, v),   // D fällt weg, samt leerer Sitzung
  extend_unit: (c, u, v) => mcp(c, "extend_unit", { unit_id: u.id, base_version: v, termine: 2, stunden: hours("E") }),
  "update_unit_row mit stunden": (c, u, v) => mcp(c, "update_unit_row", { unit_id: u.id, base_version: v, stunden: [{ nr: 1, stundenfrage: "Neu" }] }),
};
const ONE_ROW = { "PUT der Zeile": (c, u) => send(c, U.routeUnitRowPut, { stundenfrage: "Neu" }, u.id, u.rows[0].uid), update_unit_row: (c, u) => mcp(c, "update_unit_row", { unit_id: u.id, uid: u.rows[0].uid, stundenfrage: "Neu" }) };
const LESSON = { "Sitzung ändern": (c, u) => patchLesson(c, lid(u, 1), { date: "2026-11-19", durationMin: 60 }) };
const each = async (paths, fn) => { for (const [name, go] of Object.entries(paths)) { const c = await ctx(); await fn(c, await base(c), go, name); } };
const conflict = (r) => (r.content ? !!r.isError && /inzwischen geändert/.test(r.content[0].text) : r.status === 409 && r.code === "unit_conflict");
/* Kurz bevor der Weg zum ersten Mal (bzw. n-mal) an Einheit oder Sitzungen schreibt, kommt ein anderer dazwischen → beendet das und liefert, wie oft */
function between(c, fn, n = 1) {
  const prepare = c.db.prepare; let k = 0;
  c.db.prepare = (q) => { if (k < n && /^UPDATE (units|lessons) SET/.test(q)) { k++; fn(); } return prepare(q); };
  return () => { c.db.prepare = prepare; return k; };
}
/* der andere Weg: Stunde B liegt jetzt am 18.11., in Zeile und Sitzung */
const moveB = (c, u) => { setRows(c, u, { 1: { date: "2026-11-18" } }); c.db.raw.prepare("UPDATE lessons SET lesson_date='2026-11-18' WHERE unit_id=? AND unit_row=?").run(u.id, u.rows[1].uid); };

test("Bei einem Versionskonflikt ändert sich keine von beiden (veraltete Seite, veraltetes base_version); mit der richtigen Version ändert jeder Weg beide, und sie stehen gleich", () => each(PATHS, async (c, u, go, name) => {
  const before = dump(c);
  assert.ok(conflict(await go(c, u, u.version - 1)), name);
  assert.deepEqual(dump(c), before, name);
  done(await go(c, u, u.version), name);
  assert.equal(unit(c, u).version, u.version + 1, name);
  gleich(c, u, inRows(c, u), name);
  if (name !== "update_unit_row mit stunden") assert.notDeepEqual(dump(c)[1], before[1], name);
}));
test("… auch wenn ein anderer Weg die Einheit zwischen Lesen und Schreiben ändert, mit und ohne mitgeschickte Version", async () => {
  for (const none of [false, true]) await each(PATHS, async (c, u, go, name) => {
    if (none && /^(extend|update)/.test(name)) return;   // dort ist base_version Pflicht
    let now;
    const end = between(c, () => { moveB(c, u); now = dump(c); }), r = await go(c, u, none ? null : u.version);
    assert.deepEqual([end(), conflict(r), dump(c)], [1, true, now], name + (none ? " ohne Version" : ""));
  });
});
test("Einheit und Sitzungen ändern sich in EINEM Batch: Scheitert das Speichern der Einheit, bleiben auch die Sitzungen, wie sie waren", () => each({ ...PATHS, ...LESSON }, async (c, u, go, name) => {
  const before = dump(c);
  c.db.raw.exec("CREATE TRIGGER voll BEFORE UPDATE ON units BEGIN SELECT RAISE(ABORT, 'voll'); END");
  const r = await go(c, u, u.version);
  assert.deepEqual([r.isError || r.status === 500, dump(c)], [true, before], name);
}));
test("Jede Änderung der Zeilen ist an die Version gebunden (DM 5.1): Wer nur den Inhalt einer Stunde ändert, setzt keinen Termin zurück, den ein anderer Weg gerade geändert hat", () => each(ONE_ROW, async (c, u, go, name) => {
  const end = between(c, () => moveB(c, u));
  done(await go(c, u), name);
  assert.deepEqual([end(), rowsOf(c, u).map((r) => r.stundenfrage)], [1, ["Neu", "B", "C", "D"]], name + ": Die Änderung geht mit dem neuen Stand noch einmal");
  gleich(c, u, [A, "11-18 10:00 90", "– – 45", D], name);
}));
test("Sitzung ändern, während ein anderer Weg die Einheit ändert: Beides bleibt erhalten; kommt jedes Mal einer dazwischen, ändert sich nichts, und es steht eine Meldung da", async () => {
  const c = await ctx(), u = await planned(c), want = [A, "11-18 10:00 60", C, D];
  let end = between(c, () => { setRows(c, u, { 0: { stundenfrage: "Neu von Claude" } }); moveB(c, u); }), r = await patchLesson(c, lid(u, 1), { durationMin: 60 });
  assert.deepEqual([r.status, end(), rowsOf(c, u)[0].stundenfrage], [200, 1, "Neu von Claude"]);
  gleich(c, u, want);
  const before = lessons(c, u);
  end = between(c, () => setRows(c, u, {}), Infinity); r = await patchLesson(c, lid(u, 1), { date: "2026-11-20", title: "Neuer Titel" }); end();
  assert.deepEqual([r.status, r.code, lessons(c, u)], [409, "unit_conflict", before]);
  gleich(c, u, want);
});

/* ---------- Termine verteilen (DM 5.4) ---------- */
test("„Termine neu verteilen“ (beide Schulen): begonnene Sitzungen bleiben stehen, alle anderen bekommen Beginn und Dauer des neuen Termins; was nicht mehr passt, steht ohne Termin da", () => both(async (c, u, school) => {
  const t0 = c.now, now = c.now = Date.parse("2026-11-04T09:30:00Z");   // Mi 04.11., 10:30 Uhr: A ist vorbei, B hat begonnen
  const again = { params: { ...TIME, end: "2026-11-09", weekdays: [DI, DO] }, assignDates: true }, want = [A, B, "11-05 12:00 60", "– – 90"], r = await save(c, u, {}, again);
  gleich(c, u, want, school); assert.deepEqual(stamps(c, u), [t0, t0, now, now], school);
  done(await save(c, r.unit, {}, again), school + ": zweiter Lauf");
  gleich(c, u, want, school + ": zweiter Lauf");
  // ohne Sitzungen zählen alle Termine aus dem Zeitraum, auch vergangene: So lässt sich eine Einheit nachträglich planen
  const { unit: e } = await create(c, { subject: u.subject, klass: u.klass });
  await patch(c, e, { rows: hours("ABCD"), assignDates: true });
  assert.deepEqual(inRows(c, e), FOUR, school);
}));
test("Gibt es Sitzungen, hat aber noch keine begonnen, rückt keine in die Vergangenheit: „Termine neu verteilen“ (beide Schulen) und save_unit_plan (nach Position und mit uid) vergeben nur kommende Termine", () => both(async (c, u, school) => {
  const [e, f, g, h] = ["11-16 08:00 45", "11-18 10:00 90", "11-23 08:00 45", "11-25 10:00 90"], on = (x) => ({ date: "2026-" + x.slice(0, 5), time: x.slice(6, 11), minutes: +x.slice(12) });
  // Die Einheit ist nach hinten gerückt; D steht ohne Termin da. Die ersten vier Termine sind wieder frei, am Donnerstag, 12.11., aber vorbei
  const r = done(await save(c, u, { 0: on(e), 1: on(f), 2: on(g), 3: { date: null, time: null } }));
  c.now = Date.parse("2026-11-12T07:00:00Z");
  if (school === "Gymnasium") for (const uid of [false, true]) {
    const v = await get(c, u);
    done(await claude(c, v, "ABCD", uid));
    gleich(c, u, [e, f, g, h], uid ? "mit uid" : "nach Position");
    done(await save(c, await get(c, u), { 3: { date: null, time: null } }));
  }
  done(await save(c, await get(c, r.unit), {}, { assignDates: true }));
  gleich(c, u, [e, f, g, h], school);
}));
test("Eine Sitzung ohne Beginn gilt ab 0 Uhr ihres Tages als begonnen; mit von Hand geändertem Beginn belegt eine begonnene Sitzung weiter ihren Termin", async () => {
  // in Berlin Di 03.11., 23:59 Uhr, Mi 04.11., 0:00 Uhr und Mi 04.11., 10:20 Uhr
  for (const [now, startTime, b] of [["2026-11-03T22:59:00Z", null, B], ["2026-11-03T23:00:00Z", null, "11-04 – 90"], ["2026-11-04T09:20:00Z", "09:50", "11-04 09:50 90"]]) {
    const c = await ctx(), u = await planned(c);
    await patchLesson(c, lid(u, 1), { startTime });
    c.now = Date.parse(now); await save(c, await get(c, u), {}, { assignDates: true });
    gleich(c, u, [A, b, C, D], now);
  }
});
test("Infrage kommen die Termine nach der letzten begonnenen Sitzung, die noch nicht vorbei sind – auch ein zweiter am selben Tag", async () => {
  const want = ["11-02 08:00 45", "11-02 11:00 45", "11-09 08:00 45", "11-09 11:00 45"], got = {}, weekdays = [MO, { ...MO, time: "11:00" }];
  const ways = { "Termine neu verteilen": (c, u) => save(c, u, {}, { assignDates: true }), "save_unit_plan nach Position": (c, u) => claude(c, u, "ABCD"), "save_unit_plan mit uid": (c, u) => claude(c, u, "ABCD", true) };
  for (const [name, go] of Object.entries(ways)) {
    const c = await ctx(), u = await planned(c, { params: { ...TIME, weekdays } });
    gleich(c, u, want);
    c.now = Date.parse("2026-11-02T08:30:00Z");   // Mo 02.11., 09:30 Uhr: zwischen den beiden Stunden dieses Tages, die zweite steht gerade ohne Termin da
    done(await go(c, (await save(c, u, { 1: { date: null, time: null } })).unit), name);
    got[name] = inRows(c, u);
  }
  assert.deepEqual(got, Object.fromEntries(Object.keys(ways).map((name) => [name, want])));
});
test("Grundschule: Überarbeitet Claude den Plan (save_unit_plan) zwischen zwei Stunden desselben Tages, behält die zweite ihren Termin – alle Ergebnisse wie vorher (Kriterium 10)", async () => {
  const c = await ctx(), u = await planned(c, { ...gsCourse(c), params: { ...TIME, weekdays: [MO, { ...MO, time: "11:00" }] } });
  c.now = Date.parse("2026-11-02T08:30:00Z"); done(await claude(c, u, "ABCD", true));   // Mo 02.11., 09:30 Uhr
  gleich(c, u, ["11-02 08:00 45", "11-02 11:00 45", "11-09 08:00 45", "11-09 11:00 45"]);
});
test("„Termine neu verteilen“ scheitert nicht an einem eingetippten unterrichtsfreien Tag, den es gleich ersetzt; steht er an einer begonnenen Sitzung, die stehen bleibt, kommt die Meldung", async () => {
  const c = await ctx(), u = await planned(c), free = { date: "2026-11-16" }, no = async (r) => { assert.deepEqual([(await r).status, /unterrichtsfrei/.test((await r).error)], [400, true]); gleich(c, u, FOUR); };
  done(await send(c, FD.routeFreeDayCreate, { from: free.date, to: free.date, label: "Pädagogischer Tag", scope: "gym" }));
  await no(save(c, u, { 2: free }));
  done(await save(c, u, { 2: free }, { assignDates: true })); gleich(c, u, FOUR);
  c.now = Date.parse("2026-11-02T07:30:00Z");   // Mo 02.11., 8:30 Uhr: A hat begonnen
  await no(save(c, await get(c, u), { 0: free }, { assignDates: true }));
});
test("save_unit_plan (nach Position und mit uid): Zeilen ohne Termin bekommen nur Termine nach der letzten begonnenen Sitzung, nie einen vergangenen; hat noch keine begonnen, den ersten freien", async () => {
  for (const [now, c3, e5] of [["2026-10-26T07:00:00Z", "11-09 08:00 45", "11-16 08:00 45"], ["2026-11-12T07:00:00Z", "11-16 08:00 45", "11-18 10:00 90"], ["2026-11-18T11:00:00Z", "11-23 08:00 45", "11-25 10:00 90"]])
    for (const uid of [false, true]) {
      const c = await ctx(), u = await base(c), msg = now + (uid ? " mit uid" : " nach Position");   // C steht ohne Termin da, der 09.11. ist frei; E ist neu und noch ohne Sitzung
      c.now = Date.parse(now); done(await claude(c, u, "ABCDE", uid), msg);
      assert.deepEqual([inRows(c, u), inLessons(c, u)], [[A, B, c3, D, e5], [A, B, c3, D, null]], msg);
    }
});
test("… und sie bekommen wie bei „Termine neu verteilen“ Beginn und Dauer des neuen Termins", async () => {
  for (const uid of [false, true]) {
    const c = await ctx(), u = await planned(c);   // C (Mo, 45 Minuten) steht ohne Termin da, D hat ihren übernommen: Frei ist Mi 11.11., 10:00 Uhr, 90 Minuten
    const r = await save(c, u, { 2: { date: null, time: null }, 3: { date: "2026-11-09", time: "08:00", minutes: 45 } });
    done(await claude(c, r.unit, "ABCD", uid));
    gleich(c, u, [A, B, "11-11 10:00 90", "11-09 08:00 45"], uid ? "mit uid" : "nach Position");
  }
});
test("„Sitzungen anlegen“ überspringt am Gymnasium Zeilen ohne Termin und meldet sie, statt alles abzulehnen; klass und course_id kommen aus der Einheit", async () => {
  const c = await ctx(), { unit: u } = await create(c, { subject: "powi", klass: "8A" }), run = async () => { const r = await sessions(c, u); return [r.status, r.created, r.skipped, inLessons(c, u)]; };
  await patch(c, u, { plan: PLAN, rows: hours("ABC").map((x, i) => ({ ...x, minutes: 45, ...(i === 1 ? {} : { date: i ? "2026-11-09" : "2026-11-02", time: "08:00" }) })) });
  assert.deepEqual(await run(), [200, 2, 1, [A, null, C]]);
  assert.deepEqual(await run(), [200, 0, 1, [A, null, C]], "zweiter Lauf");
  await save(c, await get(c, u), { 1: { date: "2026-11-04", time: "10:00", minutes: 90 } });
  assert.deepEqual(await run(), [200, 1, undefined, [A, B, C]], "B hat jetzt einen Termin");
  assert.deepEqual([unit(c, u).status, ...lessons(c, u).map((l) => l.klass + " " + l.course_id)], ["geplant", ...Array(3).fill("8A " + u.courseId)]);
});

/* ---------- Was nie gespeichert wird (Kriterium 12) und Kompetenz je Stunde (DM 8.1) ---------- */
const FORGED = { before: [{ until: "2026-11-10", weekdays: [DI] }], schoolBreaks: [{ from: "2026-11-02", to: "2026-11-20", label: "erfunden" }], abWeeks: [{ monday: "2026-11-02", week: "B" }] };
const clean = (c, u, msg) => { const x = unit(c, u); assert.deepEqual([Object.keys(JSON.parse(x.params)).filter((k) => k in FORGED), x.rows.includes("kompetenz")], [[], false], msg); };
test("before, schoolBreaks und abWeeks werden aus keiner Anfrage übernommen: anlegen, Rahmendaten ändern, Termine neu verteilen", async () => {
  const c = await ctx(), params = { ...TIME, ...FORGED };
  let r = await create(c, { subject: "powi", klass: "8A", params });
  for (const body of [null, { params }, { params, rows: hours("ABCD"), assignDates: true }]) {
    if (body) r = await patch(c, r.unit, body);
    clean(c, r.unit);
    assert.deepEqual([r.status, unit(c, r.unit).times_before, Object.keys(r.unit.params).filter((k) => k in FORGED), r.unit.slots.map((s) => s.date.slice(8)).join(" ")], [200, null, [], "02 04 09 11 16 18 23 25"]);
  }
  assert.deepEqual(inRows(c, r.unit), FOUR);
});
test("Auf jedem Schreibweg: before, schoolBreaks und abWeeks stehen nie in params, kompetenz nie in rows; Kompetenz und frühere Stände bleiben, Einheit und Sitzungen stehen gleich", () => each({ ...PATHS, ...ONE_ROW, ...LESSON,
  "Sitzungen anlegen": sessions, "Zeilen unverändert zurück": (c, u) => save(c, u, {}, { params: u.params }), "nur Rahmendaten": (c, u) => patch(c, u, { params: { ...u.params, notes: "Hinweis" } }),
  "Zeilen ohne Angabe (alter, noch offener Tab)": (c, u) => patch(c, u, { rows: u.rows.map(({ kompetenz, ...r }) => r), baseVersion: u.version }),
  "unterrichtsfreie Tage verschieben": (c) => send(c, FD.routeFreeDayCreate, { from: "2026-11-04", to: "2026-11-04", label: "Pädagogischer Tag", scope: "gym", shift: true }),
}, async (c, { id }, go, name) => {
  // früherer Stand, A-Woche und unterrichtsfreier Tag: Die Einheit liefert alle drei Angaben aus
  c.db.raw.exec("INSERT INTO school_weeks VALUES('gym', '2026-11-02', 'A', 1, 1); INSERT INTO free_days VALUES('00000000000000ff', '2026-12-24', '2026-12-31', 'Ferien', 'gym', 1, 1)");
  c.db.raw.prepare("UPDATE units SET times_before=?, params=json_set(params, '$.weekdays', json(?))").run(JSON.stringify([{ until: "2026-10-30", weekdays: [DO] }]), JSON.stringify([MO, MI, { ...DO, week: "A" }]));
  const u = await get(c, { id });
  assert.deepEqual([Object.keys(FORGED).filter((k) => u.params[k]), u.rows.map((r) => r.kompetenz)], [Object.keys(FORGED), [K1, undefined, K2, undefined]], "ausgeliefert");
  done(await go(c, u, u.version), name);
  clean(c, u, name); gleich(c, u, inRows(c, u), name);
  assert.deepEqual([JSON.parse(unit(c, u).competences), states(c, u)[0]], [{ [u.rows[0].uid]: K1, [u.rows[2].uid]: K2 }, "bis 2026-10-30: 4"], name);
}));
test("Kompetenz (DM 8.1): null leert sie, Einträge verschwundener Zeilen fallen beim Speichern weg, ohne Einträge steht NULL da", async () => {
  const c = await ctx(), u = await base(c), stored = () => JSON.parse(unit(c, u).competences), [a, b, k] = u.rows.map((r) => r.uid);
  let r = await save(c, u, { 0: { kompetenz: null } });
  assert.deepEqual([stored(), r.unit.rows.map((x) => x.kompetenz)], [{ [k]: K2 }, [undefined, undefined, K2, undefined]]);
  r = await save(c, r.unit, { 0: { kompetenz: K2 } });
  assert.deepEqual(stored(), { [a]: K2, [k]: K2 });
  done(await patch(c, u, { rows: r.unit.rows.filter((x) => x.uid !== k), baseVersion: r.unit.version }));   // C in der Tabelle gestrichen
  assert.deepEqual(stored(), { [a]: K2 });
  done(await mcp(c, "save_unit_plan", { unit_id: u.id, plan: PLAN, stunden: [{ ...hours("B")[0], uid: b }] }));   // in Claudes neuem Plan fehlt auch A
  assert.deepEqual([unit(c, u).competences, (await get(c, u)).rows.map((x) => "kompetenz" in x)], [null, [false]]);
});
test("Kompetenz: text einzeilig, ohne Steuerzeichen, höchstens 240 Zeichen, darf fehlen; bereich höchstens 80; ohne Bereich keine; die Grundschule hat keine", async () => {
  const c = await ctx(), { unit: u } = await create(c, { subject: "powi", klass: "8A" });
  const given = [{ bereich: "Ä".repeat(90), text: " Sie können\n\tdas\u0000 erklären. \u2028" + "x".repeat(300) }, { bereich: " Bereich Zwei " }, { bereich: " ", text: "ohne Bereich" }, "Bereich Zwei"];
  const got = (await patch(c, u, { rows: hours("ABCD").map((x, i) => ({ ...x, kompetenz: given[i] })) })).unit.rows.map((x) => x.kompetenz);
  assert.deepEqual(got, [{ bereich: "Ä".repeat(80), text: "Sie können das erklären. ".padEnd(240, "x") }, K2, undefined, undefined]);
  const { unit: g } = await create(c, gsCourse(c)), rows = hours("A").map((x) => ({ ...x, kompetenz: K1 }));
  for (const go of [() => patch(c, g, { rows }), () => mcp(c, "save_unit_plan", { unit_id: g.id, plan: PLAN, stunden: rows })]) {
    done(await go());
    clean(c, g); assert.deepEqual([unit(c, g).competences, (await get(c, g)).rows.map((x) => "kompetenz" in x)], [null, [false]]);
  }
});

/* ---------- Stundenplan der Einheit (DM 4.3, Kriterium 9; A4) ---------- */
const THREE = [["2026-08-01", [MO]], ["2026-11-16", [DI]], ["2027-03-01", [MI]]], S1 = "bis 2026-11-15: 1", S2 = "bis 2027-02-28: 2";   // die 8A: Mo, ab 16.11. Di, ab 01.03. Mi
test("Eine neue Einheit hat auch die Stände vor ihrem Beginn und keinen nach ihrem Ende; ohne Ende bleiben alle; ein eigener Stundenplan gewinnt", async () => {
  const c = await ctx(), id = course(c, "gy00000001", "powi", "8A", "2026/27", THREE), all = [S1, S2, "3"];
  for (const [start, end, want, weekdays] of [["2026-12-01", "2027-02-28", [S1, "2"]], ["2026-12-01", "2027-03-01", all], ["2027-04-01", "2027-06-01", all], ["2026-09-01", "2026-11-15", ["1"]],
    ["2026-12-01", null, all], [null, null, all], ["2026-12-01", null, ["4"], [DO]]]) for (const home of [{ courseId: id }, { subject: "powi", klass: "8A" }]) {
    const { status, unit: u } = await create(c, { ...home, params: { start, end, weekdays } });
    assert.deepEqual([status, u.courseId, states(c, u), unit(c, u).times_before === null], [200, id, want, want.length === 1], start + " bis " + end);   // ohne frühere Stände NULL
  }
  assert.deepEqual(states(c, (await create(c, { ...gsCourse(c, THREE), params: { end: "2027-01-29" } })).unit), [S1, "2"], "Grundschule");
  const { unit: u } = await create(c, { subject: "powi", klass: "8B", params: {} });
  assert.deepEqual([states(c, u), u.course], [[""], null], "Klasse ohne Stundenplan und ohne Schülerzahl: course wie bisher null");
  // für unit.course zählt der eigene Eintrag, ohne course_id der von heute
  const { unit: n } = await create(c, { courseId: course(c, "gy00000002", "powi", "8A", "2027/28", [["2027-08-01", [DO]]]), params: {} });
  c.db.raw.prepare("UPDATE units SET course_id=NULL WHERE id=?").run(n.id);
  assert.deepEqual([n.course.weekdays, (await get(c, n)).course.weekdays], [[DO], [MI]]);
});
test("Q-Phase: Steht das Ende noch nicht fest, zählt das des Halbjahres; unit.course ist der Stand am Ende der Einheit mit „gültig ab“; beim Wechsel ins erste Halbjahr fällt der Plan des zweiten weg", async () => {
  const c = await ctx(), id = course(c, "gy00000012", "powi", "Q12-LK", "2026/27", [["2026-08-01", [MO]], ["2027-02-01", [DI]], ["2027-04-05", [MI]]]);
  const H1 = "bis 2027-01-31: 1", from = { 1: null, 2: "2027-02-01", 3: "2027-04-05" };
  for (const [klass, end, want] of [["Q1-LK", null, ["1"]], ["Q1-LK", "2027-01-31", ["1"]], ["Q1-LK", "2027-02-05", [H1, "2"]], ["Q2-LK", "2027-03-19", [H1, "2"]], ["Q2-LK", null, [H1, "bis 2027-04-04: 2", "3"]]]) {
    const { unit: u } = await create(c, { courseId: id, klass, params: { end } });
    assert.deepEqual([states(c, u), days(u.course.weekdays), u.course.validFrom], [want, want.at(-1), from[want.at(-1)]], klass + " bis " + end);
    done(await patch(c, u, { klass: "Q1-LK" }));
    assert.deepEqual(states(c, u), end ? want : ["1"], klass + " bis " + end + ", jetzt Q1");
  }
});
test("„Stundenplan aus den Kurseinstellungen übernehmen“: Die Anfrage nennt den Tag, ab dem er gilt; frühere Termine bleiben; null = von Anfang an; ohne Tag ändert sich nur der jüngste Stand", async () => {
  const c = await ctx(), id = course(c, "gy00000001", "powi", "8A", "2026/27", [["2026-08-01", [MO]]]), P = { start: "2026-11-02", end: "2026-12-04" }, { unit: u } = await create(c, { courseId: id, params: P });
  times(c, id, [["2026-11-18", [DI, DO]]]);
  const { course: now } = await get(c, u), take = (more, weekdays = [DI, DO]) => patch(c, u, { params: { ...P, weekdays }, ...more });
  assert.deepEqual([u.course.validFrom, now.weekdays, now.validFrom, states(c, u)], [null, [DI, DO], "2026-11-18", ["1"]], "Der Knopf bietet ihn an, die Einheit folgt nicht von selbst");
  for (const run of [1, 2]) {
    done(await take({ timesFrom: "2026-11-18", rows: hours("ABCDE"), assignDates: true }));
    assert.deepEqual([states(c, u), inRows(c, u)], [["bis 2026-11-17: 1", "2+4"], ["11-02 08:00 45", "11-09 08:00 45", "11-16 08:00 45", "11-19 12:00 60", "11-24 09:00 45"]], "Lauf " + run);
  }
  await take({}, [MI]);
  assert.deepEqual(states(c, u), ["bis 2026-11-17: 1", "3"]);
  const before = dump(c);
  for (const timesFrom of ["2026-02-30", "18.11.2026", "", 5, true]) assert.equal((await take({ timesFrom })).status, 400, String(timesFrom));
  assert.deepEqual(dump(c), before);
  const r = await take({ timesFrom: null });
  assert.deepEqual([states(c, u), unit(c, u).times_before, r.unit.slots[0].date], [["2+4"], null, "2026-11-03"]);
});
test("Rückt das Ende nach vorn, hat die Einheit auch dann keinen Stand, der nach ihrem Ende und nach ihrer letzten Stunde beginnt", async () => {
  const c = await ctx(), id = course(c, "gy00000001", "powi", "8A", "2026/27", THREE), P = { start: "2026-11-02", end: "2027-03-19" }, { unit: u } = await create(c, { courseId: id, params: P });
  // die letzte Stunde liegt noch hinter dem neuen Ende: Ihr Stand bleibt; fällt sie weg, geht er mit
  await patch(c, u, { params: { ...P, end: "2027-02-26", weekdays: [MI] }, rows: hours("AB").map((x, i) => ({ ...x, date: i ? "2027-03-03" : "2026-11-02" })) });
  assert.deepEqual(states(c, u), [S1, S2, "3"]);
  await patch(c, u, { rows: rowsOf(c, u).slice(0, 1) });
  assert.deepEqual(states(c, u), [S1, "2"]);
  const r = await patch(c, u, { params: { ...P, end: "2026-11-13", weekdays: [DI] } });
  assert.deepEqual([states(c, u), unit(c, u).times_before, r.unit.slots.map((s) => s.date), r.unit.course.validFrom], [["1"], null, ["2026-11-02", "2026-11-09"], null]);
});

/* ---------- Wohin Einheit und Sitzung gehören (DM 3.2, 3.4; A4) ---------- */
/* PoWi- und Ethik-Kurse der Q-Phase, gemischte Kurse in Jg. 8 und 9; die Kennung ist 12, 13, … */
const COURSES = [[12, "powi", "Q12-GK", "2026/27"], [13, "powi", "Q12-GK", "2027/28"], [14, "powi", "Q12-LK", "2026/27"], [15, "powi", "Q34-GK", "2026/27"], [16, "ethik", "Q12-GK", "2026/27"],
  [81, "evrel", "8-K", "2026/27"], [82, "evrel", "8-K", "2027/28"], [83, "ethik", "8-K", "2026/27"], [84, "evrel", "9-K", "2026/27"]];
const gy = (n) => "gy000000" + n, withCourses = async () => { const c = await ctx(); for (const [n, ...x] of COURSES) course(c, gy(n), ...x); return c; };
test("PATCH wechselt Halbjahr und Schuljahr innerhalb derselben Lerngruppe; alle Sitzungen ziehen mit – auch zusammen mit geänderten Zeilen; alles andere ist abgelehnt", async () => {
  const c = await withCourses(), home = (u) => [unit(c, u), ...lessons(c, u)].map((x) => x.klass + " " + x.course_id);
  const u = await planned(c, { courseId: gy(12), klass: "Q1-GK" }), other = await planned(c, { courseId: gy(14), klass: "Q1-LK" });
  const k = await planned(c, { subject: "evrel", courseId: gy(81), klass: "8-K" }), g = await planned(c, gsCourse(c));
  const rows = u.rows.map((r, i) => (i ? r : { ...r, date: "2026-11-03", time: "09:00" }));
  for (const [x, body, want] of [[u, { klass: "Q2-GK" }, "Q2-GK " + gy(12)], [u, { courseId: gy(13) }, "Q2-GK " + gy(13)], [u, { klass: "Q1-GK", courseId: gy(12), rows }, "Q1-GK " + gy(12)],
    [k, { courseId: gy(82) }, "8-K " + gy(82)]]) {
    c.now += 1000;
    const r = await patch(c, x, body);
    assert.deepEqual([r.status, r.unit.klass + " " + r.unit.courseId, home(x), stamps(c, x)], [200, want, Array(5).fill(want), Array(4).fill(c.now)], JSON.stringify(body));
  }
  gleich(c, u, ["11-03 09:00 45", B, C, D]); assert.deepEqual(home(other), Array(5).fill("Q1-LK " + gy(14)), "andere Einheiten bleiben");
  const before = dump(c);
  for (const [x, status, ...bodies] of [[u, 400, { klass: "Q1-LK" }, { klass: "Q3-GK" }, { klass: "Q12-GK" }, { klass: "8A" }, { klass: null }, { courseId: gy(14) }, { courseId: gy(15) }, { courseId: gy(16) },
    { klass: "Q2-GK", courseId: gy(14) }], [u, 404, { courseId: gy(99) }, { courseId: "8A" }, { courseId: null }],
    [k, 400, { courseId: gy(83) }, { courseId: gy(84) }, { klass: "8A" }], [g, 400, { klass: "gs99999999" }, { klass: "8A" }, { courseId: gy(12) }]])
    for (const body of bodies) assert.equal((await patch(c, x, { title: "Neu", rows: hours("X"), ...body })).status, status, JSON.stringify(body));
  assert.deepEqual(dump(c), before);
});
test("POST mit courseId: Vorausgewählt ist das Halbjahr nach DM 3.2 (kommendes Schuljahr: das erste, vergangenes: das zweite, laufendes: bis 31. Januar das erste); klass muss zur Lerngruppe passen", async () => {
  const c = await withCourses(), make = async (body) => { const r = await create(c, { courseId: gy(12), ...body }); return r.unit ? [r.unit.subject, r.unit.klass, r.unit.courseId].join(" ") : r.status; };
  // die Grenzen liegen in Berliner Zeit
  for (const [now, klass] of [["2026-07-31T21:59:00Z", "Q1-GK"], ["2026-08-01T10:00:00Z", "Q1-GK"], ["2027-01-31T22:59:00Z", "Q1-GK"], ["2027-01-31T23:00:00Z", "Q2-GK"], ["2027-07-31T21:59:00Z", "Q2-GK"],
    ["2027-07-31T22:00:00Z", "Q2-GK"]]) {
    c.now = Date.parse(now);
    assert.equal(await make(), "powi " + klass + " " + gy(12), now);
  }
  c.now = Date.parse("2026-11-02T10:00:00Z");
  for (const [body, want] of [[{ klass: "Q2-GK" }, "powi Q2-GK " + gy(12)], [{ subject: "powi", klass: "Q1-GK" }, "powi Q1-GK " + gy(12)], [{ courseId: gy(15) }, "powi Q3-GK " + gy(15)], [{ courseId: gy(81) }, "evrel 8-K " + gy(81)],
    [{ courseId: gsCourse(c).klass }, "gs " + GS + " " + GS]]) assert.equal(await make(body), want);
  const before = dump(c);
  for (const [status, ...bodies] of [[400, { klass: "Q3-GK" }, { klass: "Q1-LK" }, { klass: "Q12-GK" }, { klass: "8A" }, { klass: null }, { subject: "ethik" }, { courseId: gy(81), klass: "8A" }],
    [404, { courseId: gy(99) }, { courseId: null }, { courseId: "" }]])
    for (const body of bodies) assert.equal(await make(body), status, JSON.stringify(body));
  assert.deepEqual(dump(c), before);
});
test("POST mit Fach und Klasse allein: der Eintrag von heute, am Gymnasium nie ein vergangener; fehlt einer, entsteht der des laufenden Schuljahres im selben Batch", async () => {
  const c = await ctx("2027-07-31T21:59:00Z"), make = async (klass, subject = "powi") => (await create(c, { subject, klass, params: {} })).unit;
  const year = (u) => sql(c, "SELECT school_year FROM courses WHERE id=?", u.courseId)[0].school_year;
  course(c, gy(11), "powi", "8A", "2026/27", [["2026-08-01", [MO]]]); course(c, gy(12), "powi", "8B", "2028/29"); course(c, gy(13), "powi", "8C", "2026/27"); course(c, gy(14), "powi", "8C", "2027/28");
  let u = await make("8A");
  assert.deepEqual([u.courseId, states(c, u), (await make("8C")).courseId], [gy(11), ["1"], gy(13)], "am 31.07. noch das laufende");
  c.now = Date.parse("2027-07-31T22:00:00Z"); u = await make("8A");   // 1. August, 0:00 Uhr
  assert.deepEqual([year(u), states(c, u), (await make("8A")).courseId], ["2027/28", [""], u.courseId], "neuer Eintrag, noch ohne Stundenplan; beim zweiten Mal derselbe");
  assert.deepEqual([(await make("8B")).courseId, (await make("8C")).courseId, year(await make("8-K", "evrel"))], [gy(12), gy(14), "2027/28"], "nur ein kommender: der nächste kommende");
  assert.equal((await create(c, gsCourse(c))).unit.courseId, GS, "Grundschule: der Kurs selbst, auch aus einem vergangenen Schuljahr");
  // ganz oder gar nicht: Scheitert das Anlegen der Einheit, entsteht auch kein Eintrag
  c.db.raw.exec("CREATE TRIGGER voll BEFORE INSERT ON units BEGIN SELECT RAISE(ABORT, 'voll'); END");
  const before = dump(c);
  assert.deepEqual([(await create(c, { subject: "powi", klass: "9A" })).status, dump(c)], [500, before]);
});
