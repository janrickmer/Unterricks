// Schülerzugang ohne Passwort (Nachtrag 50, Wunsch der Lehrkraft vom 29.11.2026): ein Gerät legt sich selbst an, ein Sitzungscode bzw. Schüler-Link schaltet
// eine Sitzung frei – erst ab ihrem Beginn laut Kalender (ohne Termin bleibt sie gesperrt); nach dem Code Fach und Klasse (einmal, dann gemerkt); über eine
// Sitzung der Einheit erreicht das Gerät die schon begonnenen Sitzungen derselben Einheit in derselben Lerngruppe („Bisherige Unterrichtssitzungen …“).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
const { stubs } = await import("./fake-dom.mjs");
register(stubs);
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const ST = await import("../../worker/student.js");
const A = await import("../../worker/auth.js");
const S = await import("../../public/shared.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");

const STOKEN = "schueler-token-auth", DEV = "aaaaaaaaaaaaaaaa";
// Di, 17.11.2026, 8:00 Uhr in Berlin = 07:00 UTC
const START = Date.parse("2026-11-17T07:00:00Z");
const call = async (c, fn, method, body, ...args) => {
  const req = new Request("https://unterricks.test/x", { method, headers: { Authorization: "Bearer " + STOKEN, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code, ...(e.extra || {}) } }; }
};
const anon = async (c, fn, body) => {
  const req = new Request("https://unterricks.test/api/student/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code } }; }
};
const lesson = (c, o) => L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Sitzung", date: "2026-11-17", startTime: "08:00", durationMin: 45, ...o }, c.now);
const device = async (c, klass = null, subject = null) => c.db.raw.prepare("INSERT INTO student_devices(id, token_hash, klass, subject, created_at, last_seen, auth_until) VALUES(?, ?, ?, ?, ?, ?, NULL)")
  .run(DEV, await sha256Hex(STOKEN), klass, subject, c.now, c.now);
const access = (c, l) => !!c.db.raw.prepare("SELECT 1 FROM student_access WHERE device_id=? AND lesson_id=?").get(DEV, l.id);

test("Gerät ohne Passwort: neu angelegt bzw. weiterverwendet, ein mitgeschicktes Passwort (ältere Seiten) wird ignoriert; keine Frist mehr", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = START;
  const r = await anon(c, A.routeStudentLogin, { deviceId: "d".repeat(22) });
  assert.equal(r.status, 200); assert.match(r.data.token, /^[A-Za-z0-9_-]{30,}$/); assert.deepEqual(r.data.profile, { klass: null, subject: null });
  assert.equal(r.data.authLeftMs, undefined, "keine Abmeldung nach 90 Minuten mehr");
  const again = await anon(c, A.routeStudentLogin, { deviceId: "d".repeat(22), token: r.data.token, password: "irgendwas" });
  assert.deepEqual([again.status, again.data.token], [200, r.data.token], "dasselbe Gerät");
  assert.equal(c.db.raw.prepare("SELECT COUNT(*) AS n FROM student_devices").get().n, 1);
  assert.equal((await anon(c, A.routeStudentLogin, { deviceId: "kurz" })).status, 400);
  // requireStudent: unbekanntes Gerät 401, sonst ohne Frist – auch Tage später
  await device(c, "8B", "powi");
  const ctx = (now, tok = STOKEN) => ({ ...c, now, request: new Request("https://x", { headers: { Authorization: "Bearer " + tok } }), waitUntil: () => {} });
  assert.equal((await A.requireStudent(ctx(START + 30 * 86400e3))).id, DEV);
  await assert.rejects(A.requireStudent(ctx(START, "falsch")), (e) => e.status === 401 && e.code === "unauthorized");
  // keine Routen und kein Text mehr zum Schülerpasswort
  assert.equal(A.DEFAULT_STUDENT_PASSWORD, undefined); assert.equal(A.routeStudentSettingsGet, undefined);
  const idx = readFileSync(new URL("../../worker/index.js", import.meta.url), "utf8");
  assert.ok(!idx.includes("student-settings") && idx.includes('["POST", "/api/student/open", S.routeStudentOpen]'));
});

test("Neue Geräte je IP begrenzt (Datenbank schützen) – über der Grenze 429 mit Wartezeit", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = START;
  for (let i = 0; i < A.NEW_DEVICE_RULE.max; i++) assert.equal((await anon(c, A.routeStudentLogin, { deviceId: "e".repeat(22) })).status, 200);
  const r = await anon(c, A.routeStudentLogin, { deviceId: "e".repeat(22) });
  assert.equal(r.status, 429); assert.match(r.data.error, /^Gerade haben sich sehr viele Geräte angemeldet/);
});

test("Sitzungscode: erst der Code, dann Fach und Klasse (409 need_profile nur bei gültigem Code), danach gemerkt; falsche Klasse; vor dem Beginn pending ohne Freischaltung", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = START - 3600e3;
  const l = await lesson(c, { title: "GEHEIMER Titel" });
  await device(c);
  // unbekannter Code: 404, zählt als Fehlversuch
  assert.equal((await call(c, ST.routeStudentJoin, "POST", { code: "ZZZ999" })).data.code, "unknown_code");
  // gültiger Code, das Gerät kennt Fach und Klasse noch nicht
  let r = await call(c, ST.routeStudentJoin, "POST", { code: S.formatCode(l.code) });
  assert.deepEqual([r.status, r.data.code], [409, "need_profile"]);
  // mit Fach und Klasse – noch vor dem Beginn: pending, nichts freigeschaltet, nichts über die Sitzung
  r = await call(c, ST.routeStudentJoin, "POST", { code: l.code, klass: "8B", subject: "powi" });
  assert.equal(r.status, 200); assert.equal(r.data.state, "pending"); assert.equal(r.data.startsAt, START);
  assert.equal(r.data.message, ST.NOT_STARTED_TEXT);
  assert.ok(!JSON.stringify(r.data).includes("GEHEIM") && !JSON.stringify(r.data).includes(l.id), "weder Titel noch Kennung");
  assert.equal(access(c, l), false);
  assert.deepEqual({ ...c.db.raw.prepare("SELECT klass, subject FROM student_devices WHERE id=?").get(DEV) }, { klass: "8B", subject: "powi" }, "Auswahl gemerkt");
  // ab dem Beginn: freigeschaltet, ohne erneute Auswahl
  c.now = START;
  r = await call(c, ST.routeStudentJoin, "POST", { code: l.code });
  assert.deepEqual([r.status, r.data.state, r.data.lesson.id], [200, "open", l.id]);
  assert.equal(access(c, l), true);
  // falsche Klasse bzw. ungültige Auswahl
  const other = await lesson(c, { klass: "9A" });
  assert.equal((await call(c, ST.routeStudentJoin, "POST", { code: other.code })).data.code, "wrong_class");
  assert.equal((await call(c, ST.routeStudentJoin, "POST", { code: other.code, klass: "9Z", subject: "powi" })).status, 400);
  // ohne Termin bleibt die Sitzung gesperrt (Entscheidung der Lehrkraft)
  const noTime = await lesson(c, { startTime: null });
  r = await call(c, ST.routeStudentJoin, "POST", { code: noTime.code });
  assert.deepEqual([r.data.state, r.data.startsAt], ["pending", null]);
  // Grundschul-Code: wie unbekannt
  c.db.raw.prepare("UPDATE lessons SET subject='gs' WHERE id=?").run(other.id);
  assert.equal((await call(c, ST.routeStudentJoin, "POST", { code: other.code })).data.code, "unknown_code");
});

test("Schüler-Link: öffnet direkt (ohne Fach und Klasse), erst ab dem Beginn; vorher pending; danach liest das Gerät die Sitzung", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = START - 60e3;
  const l = await lesson(c, { klass: "8-K", subject: "evrel" });
  await device(c);
  let r = await call(c, ST.routeStudentOpen, "POST", { code: l.code });
  assert.deepEqual([r.status, r.data.state, r.data.startsAt], [200, "pending", START]);
  // die Sitzung selbst: 403 not_started mit Beginn
  r = await call(c, ST.routeStudentLesson, "GET", undefined, l.id);
  assert.deepEqual([r.status, r.data.code], [403, "no_access"], "nicht freigeschaltet");
  c.now = START;
  r = await call(c, ST.routeStudentOpen, "POST", { code: l.code.toLowerCase() });
  assert.deepEqual([r.data.state, r.data.lesson.id], ["open", l.id]);
  assert.equal((await call(c, ST.routeStudentLesson, "GET", undefined, l.id)).status, 200);
  // Termin nachträglich in die Zukunft verschoben: wieder gesperrt (403 not_started)
  c.db.raw.prepare("UPDATE lessons SET lesson_date='2026-11-24' WHERE id=?").run(l.id);
  r = await call(c, ST.routeStudentLesson, "GET", undefined, l.id);
  assert.deepEqual([r.status, r.data.code, r.data.startsAt], [403, "not_started", Date.parse("2026-11-24T07:00:00Z")]);
  // Link-Adresse: Sitzungscode im Hash, ohne Bindestrich
  assert.equal(S.sessionLink("K7Q-M4X"), "https://unterricks.janrickmer.de/#/schueler/code/K7QM4X");
});

test("Einheit: die schon begonnenen Sitzungen derselben Einheit und Lerngruppe – Liste in der Sitzung, Zugriff über eine geöffnete Sitzung; nie andere Lerngruppen oder spätere Sitzungen", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = START;
  const unit = "u".repeat(0) + "1234567890abcdef";
  c.db.raw.prepare("INSERT INTO units(id, subject, klass, title, status, plan, rows, params, version, created_at, updated_at) VALUES(?, 'powi', '8B', 'Einheit', 'geplant', '{}', '[]', '{}', 1, ?, ?)").run(unit, c.now, c.now);
  const mk = async (title, date, time, klass = "8B", min = 45) => { const l = await lesson(c, { title, date, startTime: time, klass, durationMin: min }); c.db.raw.prepare("UPDATE lessons SET unit_id=? WHERE id=?").run(unit, l.id); return l; };
  const a = await mk("Was ist Macht?", "2026-11-10", "08:00", "8B", 90);
  const b = await mk("Wer kontrolliert?", "2026-11-12", "09:45");
  const cur = await mk("Gewaltenteilung", "2026-11-17", "08:00");
  const later = await mk("Später", "2026-11-24", "08:00");
  const otherGroup = await mk("Andere Klasse", "2026-11-11", "08:00", "8C");
  await device(c, "8B", "powi");
  assert.equal((await call(c, ST.routeStudentJoin, "POST", { code: cur.code })).data.state, "open");
  let v = (await call(c, ST.routeStudentLesson, "GET", undefined, cur.id)).data;
  assert.deepEqual(v.unit, [
    { id: a.id, title: "Was ist Macht?", date: "2026-11-10", durationMin: 90, current: false },
    { id: b.id, title: "Wer kontrolliert?", date: "2026-11-12", durationMin: 45, current: false },
    { id: cur.id, title: "Gewaltenteilung", date: "2026-11-17", durationMin: 45, current: true }], "nur begonnene, nur dieselbe Lerngruppe, chronologisch");
  // ältere Sitzung öffnen: über die geöffnete freigeschaltet, die Liste zeigt auch die neueren (schon begonnenen)
  assert.equal(access(c, a), false);
  v = (await call(c, ST.routeStudentLesson, "GET", undefined, a.id)).data;
  assert.equal(v.lesson.id, a.id); assert.equal(access(c, a), true);
  assert.deepEqual(v.unit.map((x) => [x.title, x.current]), [["Was ist Macht?", true], ["Wer kontrolliert?", false], ["Gewaltenteilung", false]]);
  // spätere (noch nicht begonnen) und andere Lerngruppe: nicht erreichbar
  assert.equal((await call(c, ST.routeStudentLesson, "GET", undefined, later.id)).data.code, "not_started");
  assert.equal(access(c, later), false);
  assert.equal((await call(c, ST.routeStudentLesson, "GET", undefined, otherGroup.id)).data.code, "no_access");
  // ohne Einheit: keine Liste
  const loose = await lesson(c, { title: "Ohne Einheit" });
  await call(c, ST.routeStudentJoin, "POST", { code: loose.code });
  assert.equal((await call(c, ST.routeStudentLesson, "GET", undefined, loose.id)).data.unit, undefined);
});
