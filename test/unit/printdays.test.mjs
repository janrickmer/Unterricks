// Knöpfe je Tag im Kalender (Umbau 3.H5): GET /api/teacher/print-days zählt dasselbe, was das Fenster (GET /api/teacher/print-day) zeigt – mit wiederverwendeten
// Bildkarten, Ausfällen und Selbstlern-Phasen; Gegenstände ohne Doppelte; Anmeldung, Datum und Zeitraum geprüft; keine Inhalte in der Zählung. Alles erfunden.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs");
const PJ = await import("../../worker/printjobs.js");
const UN = await import("../../worker/units.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { bringStore, packList } = await import("../../public/bring.js");

const TOKEN = "lehrkraft-token-tage";
const berlin = (day, hh = 10, mm = 0) => Date.UTC(2026, 10, day, hh - 1, mm);   // November 2026, MEZ
async function ctx(now) {
  const c = fakeCtx();
  c.now = now;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), now, now + 30 * 86400e3).run();
  return c;
}
const call = async (c, fn, path, auth = true) => {
  const req = new Request("https://unterricks.test" + path, { headers: auth ? { Authorization: "Bearer " + TOKEN } : {} });
  try {
    const res = await fn({ ...c, request: req, waitUntil: () => {} });
    return { status: res.status, data: await res.json(), text: "" };
  } catch (e) { return { status: e.status || 500, data: { error: e.message } }; }
};
const days = (c, from, to, auth) => call(c, PJ.routePrintDays, "/api/teacher/print-days?from=" + from + "&to=" + to, auth);
const day = (c, date, auth) => call(c, PJ.routePrintDay, "/api/teacher/print-day?date=" + date, auth);
let seq = 0;
const hex = (n) => (++seq).toString(16).padStart(n, "0");
async function lesson(c, { subject = "powi", klass = "8A", date, time = "08:00", title = "Stunde", cancelled = 0, bring = null, plan = null }) {
  const id = hex(16);
  await c.db.prepare("INSERT INTO lessons(id, subject, klass, title, lesson_date, start_time, duration_min, code, cancelled, bring, portal, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, 45, ?7, ?8, ?9, ?10, 1, 1)")
    .bind(id, subject, klass, title, date, time, "GEHEIM" + seq, cancelled, bring && bringStore(bring), plan || "").run();
  return id;
}
async function file(c, lessonId, { name, area = "print", copies = 1, cards = null, color = 0 }) {
  const id = hex(16);
  await c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, created_at, updated_at, print_copies, print_duplex, print_color, cards) VALUES(?1, ?2, ?3, 'file', ?4, 'application/pdf', 1, 'ready', 'upload', ?5, ?5, ?6, 1, ?7, ?8)")
    .bind(id, lessonId, area, name, ++seq, copies, color, cards).run();
  return id;
}
const substitute = (c, lessonId, status) => c.db.prepare("INSERT INTO substitutes(lesson_id, status, proposal, created_at, updated_at) VALUES(?1, ?2, '{}', 1, 1)").bind(lessonId, status).run();

async function school(c) {
  await c.db.prepare("INSERT INTO gs_courses(id, grade, classes, religion, subject_name, description, school_year, created_at, updated_at) VALUES('gs1a2b3c4d', 2, '[\"a\"]', 1, 'Religion', '', '2026/27', 1, 1)").run();
  const bibel = [{ item: "Bibel", note: "" }], kerze = [{ item: "bibel", note: "Regal" }, { item: "Kerze", note: "" }];
  const a = await lesson(c, { date: "2026-11-18", time: "08:00", bring: bibel });
  const b = await lesson(c, { date: "2026-11-18", time: "10:00", subject: "evrel", klass: "9B", bring: kerze });
  await file(c, a, { name: "Geheimblatt.pdf", copies: 28 });
  // Grundschule: Bildkarten einer früheren Sitzung, auf die der Verlaufsplan dieser Sitzung verweist (Nachtrag 31b)
  const old = await lesson(c, { subject: "gs", klass: "gs1a2b3c4d", date: "2026-11-11" });
  const karten = await file(c, old, { name: "Bildkarten.pdf", area: "teacher", cards: '{"v":1}', color: 1 });
  const g = await lesson(c, { subject: "gs", klass: "gs1a2b3c4d", date: "2026-11-19", plan: "- Gespräch mit den Bildkarten [[pdf:" + karten + "]]" });
  // ausgefallene Stunde: weder Dateien noch Gegenstände
  const off = await lesson(c, { date: "2026-11-20", cancelled: 1, bring: bibel });
  await file(c, off, { name: "Ausfall.pdf" });
  // Selbstlern-Phase: nichts mitzubringen (die Lehrkraft kommt nicht)
  const self = await lesson(c, { date: "2026-11-23", bring: bibel });
  await substitute(c, self, "selbstlern");
  return { a, b, g, self };
}

test("je Tag zählt print-days genau das, was print-day zeigt", async () => {
  const c = await ctx(berlin(17));
  const ids = await school(c);
  c.db.counter.n = 0;
  const r = await days(c, "2026-11-17", "2026-11-30");
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(c.db.counter.n <= 8, "D1-Anweisungen: " + c.db.counter.n);
  const want = [];
  for (let d = 17; d <= 30; d++) {
    const date = "2026-11-" + d, x = (await day(c, date)).data;
    assert.deepEqual([x.date, x.candidate, x.todaySessions], [date, date, []]);
    const files = x.sessions.reduce((n, s) => n + s.files.length, 0), items = packList(x.sessions).length;
    if (files || items) want.push({ date, files, items });
  }
  assert.deepEqual(r.data.days, want);
  assert.deepEqual(r.data.days.find((d) => d.date === "2026-11-18"), { date: "2026-11-18", files: 1, items: 2 }, "„Bibel“ und „bibel“ zählen einmal");
  assert.equal(r.data.days.some((d) => d.date === "2026-11-20"), false, "Ausfall-Eintrag");
  assert.equal(r.data.days.some((d) => d.date === "2026-11-23"), false, "Selbstlern-Phase ohne Ausdrucke");
  const gs = (await day(c, "2026-11-19")).data.sessions.find((s) => s.id === ids.g);
  assert.ok(gs.files.some((f) => f.name === "Bildkarten.pdf"), "die wiederverwendeten Bildkarten stehen im Fenster");
  assert.equal(r.data.days.find((d) => d.date === "2026-11-19").files, gs.files.length);
  // Datensparsamkeit: keine Codes, Signaturen und Kartentexte im Fenster je Tag
  assert.equal(gs.files.find((f) => f.name === "Bildkarten.pdf").cards, true);
  for (const f of gs.files) assert.ok(!("fbCode" in f) && !("fbSig" in f), JSON.stringify(f));
});

test("heute nur bis zum Ende der jeweiligen Sitzung, vergangene Tage nie", async () => {
  const c = await ctx(berlin(18, 9, 0));   // die erste Sitzung (8:00–8:45) ist vorbei, die um 10:00 kommt noch
  await school(c);
  const r = (await days(c, "2026-11-11", "2026-11-18")).data;
  assert.deepEqual(r.days, [{ date: "2026-11-18", files: 0, items: 2 }]);
  assert.equal(r.refreshAt, berlin(18, 10, 45), "neu laden zum nächsten Sitzungsende");
  assert.deepEqual((await day(c, "2026-11-11")).data.sessions, []);
});

test("Anmeldung, Datum und Zeitraum werden geprüft; die Zählung enthält keine Inhalte, Codes oder Namen", async () => {
  const c = await ctx(berlin(17));
  await school(c);
  assert.equal((await days(c, "2026-11-17", "2026-11-18", false)).status, 401);
  assert.equal((await day(c, "2026-11-18", false)).status, 401);
  for (const [from, to] of [["x", "2026-11-18"], ["2026-11-17", "2026-02-30"], ["2026-11-17", ""], ["2026-11-18", "2026-11-17"], ["2026-11-17", "2027-01-18"]]) assert.equal((await days(c, from, to)).status, 400, from + " " + to);
  assert.equal((await days(c, "2026-11-17", "2027-01-17")).status, 200, "62 Tage gehen");
  for (const date of ["", "morgen", "2026-13-01"]) assert.equal((await day(c, date)).status, 400, date);
  const body = JSON.stringify((await days(c, "2026-11-17", "2026-11-30")).data);
  assert.ok(!/GEHEIM|Geheimblatt|Bibel|Kerze|Religion|8A/.test(body), body);
});

test("schedule liefert von den Sitzungen und Klassen nur Kopfdaten; Anmeldung und Schuljahr werden geprüft", async () => {
  const c = await ctx(berlin(17));
  await school(c);
  const sched = (q = "", auth = true) => call(c, UN.routeSchedule, "/api/teacher/schedule" + q, auth);
  const r = await sched();
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.lessons.length >= 5);
  for (const l of r.data.lessons) for (const k of ["code", "portal", "bring", "plan", "card_prints"]) assert.ok(!(k in l), k);
  for (const x of r.data.courses) assert.ok(!("members" in x) && !("class_size" in x), JSON.stringify(x));
  assert.ok(!/GEHEIM|Bibel|Kerze|Bildkarten/.test(JSON.stringify([r.data.lessons, r.data.courses])));
  // Einheit ohne Ende: kommt als frames mit ihrem Ausfall, sonst käme der Termin als „noch nicht geplant“ zurück
  await c.db.prepare("INSERT INTO units(id, subject, klass, title, params, created_at, updated_at) VALUES('u0000000000000f1', 'powi', '8A', 'Offen', ?1, 1, 1)")
    .bind(JSON.stringify({ start: "2026-11-02", weekdays: [{ day: 1, minutes: 45, time: "08:00" }], cancelled: [{ date: "2026-11-23", time: "08:00" }] })).run();
  const f = (await sched()).data;
  assert.equal(f.units.length, 0);
  assert.deepEqual([f.frames.length, f.frames[0].id, f.frames[0].params.cancelled.length, f.frames[0].params.end || null], [1, "u0000000000000f1", 1, null]);
  assert.equal((await sched("", false)).status, 401);
  assert.equal((await sched("?year=2025/26", false)).status, 401);
  assert.equal((await sched("?year=morgen")).status, 400);
});
