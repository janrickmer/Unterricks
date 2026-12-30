// Umbau 4.H3: „Schüleransicht ausprobieren“ – gedachte Zeit je Stand, Route nur für die Lehrkraft, gesendet wird nichts
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { stubs } = await import("./fake-dom.mjs");
register(stubs);
const { fakeCtx } = await import("./fake-d1.mjs");
const ST = await import("../../worker/student.js");
const LS = await import("../../worker/lessons.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { lessonTimes, lessonStartAt } = await import("../../public/shared.js");
const { previewSince, previewIo, PREVIEW_NOT_SENT } = await import("../../public/studentpreview.js");
const previewTimes = ST.previewTimes;

const L = { lesson_date: "2027-03-02", start_time: "09:45", duration_min: 90 }, NEXT = { date: "2027-03-09", startTime: "11:30" };
const real = lessonTimes({ date: L.lesson_date, startTime: L.start_time, durationMin: 90 }), now = Date.parse("2027-01-15T12:00:00Z");

test("gedachte Zeit je Stand: Beginn, 10 Minuten nach dem Ende, Beginn der nächsten Sitzung", () => {
  assert.equal(previewTimes(L, NEXT, "beginn", now).now, real.start);
  assert.deepEqual([previewTimes(L, NEXT, "danach", now).now, previewTimes(L, NEXT, "danach", now).from], [real.end + 10 * 60e3, real.presentationAt]);
  const n = previewTimes(L, NEXT, "naechste", now), at = lessonStartAt(NEXT.date, NEXT.startTime);
  assert.deepEqual([n.now, n.from], [at + 60e3, at]);
});

test("Ersatzwerte: heute, 8:00 Uhr, 45 Minuten, der Tag danach – ohne die Sitzung zu ändern", () => {
  const l = { lesson_date: null, start_time: null, duration_min: null };
  const t = previewTimes(l, null, "danach", now);
  assert.deepEqual([t.timed.lesson_date, t.timed.start_time, t.timed.duration_min, t.from], ["2027-01-15", "08:00", 45, null]);
  assert.equal(t.now, lessonStartAt("2027-01-15", "08:00") + 55 * 60e3);
  const n = previewTimes(l, null, "naechste", now);
  assert.deepEqual([n.now, n.from], [lessonStartAt("2027-01-16", "08:00") + 60e3, null]);
  assert.equal(l.lesson_date, null);
});

test("Vorschau: liest über die Routen der Lehrkraft, sendet nichts, speichert nur im Arbeitsspeicher", async () => {
  const io = previewIo("a".repeat(16), "beginn");
  for (const what of ["ask", "explain", "poll", "collect", "plenum", "live-ticket"])
    await assert.rejects(io.sapi("POST", "/api/student/lessons/" + "a".repeat(16) + "/" + what), { message: PREVIEW_NOT_SENT }, what);
  io.store.set("u.wippe.x", "1");
  assert.equal(io.store.get("u.wippe.x"), "1");
  assert.equal(previewIo("a".repeat(16), "beginn").store.get("u.wippe.x"), null);
  assert.equal(io.lessonHref("b".repeat(16)), "#/lk/schueler/" + "b".repeat(16));
  assert.match(previewSince("danach", null), /erst, wenn/);
});

const TOKEN = "lehrkraft-token-123";
const view = async (c, id, stand, auth = TOKEN) => {
  const request = new Request("https://unterricks.test/x?stand=" + stand, { headers: auth ? { Authorization: "Bearer " + auth } : {} });
  try { return { status: 200, data: await (await ST.routeTeacherStudentView({ ...c, request, waitUntil: () => {} }, id)).json() }; }
  catch (e) { return { status: e.status || 500, error: e.message }; }
};

test("Route: 401 ohne Anmeldung; je Stand nur, was Schüler:innen bekommen; nichts wird geschrieben", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = now;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, now + 1e10).run();
  const l = await LS.createLesson(c.db, { subject: "powi", klass: "8B", title: "Gewaltenteilung", date: L.lesson_date, startTime: L.start_time, durationMin: 90 }, c.now);
  await LS.savePortal(c.db, l.id, "**1) Einstieg**", null, "claude", c.now);
  c.db.raw.prepare("UPDATE lessons SET homework='Lies S. 4.', teacher_knowledge='Fachwissen geheim' WHERE id=?").run(l.id);
  const add = (id, area, name) => c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, created_at, updated_at) VALUES(?, ?, ?, 'file', ?, 'application/pdf', 1, 'ready', ?, ?)").run(id, l.id, area, name, now, now);
  add("1".repeat(16), "student", "Arbeitsblatt.pdf"); add("2".repeat(16), "teacher", "Loesung geheim.pdf"); add("3".repeat(16), "print", "Druckgeheim.pdf");
  assert.equal((await view(c, l.id, "beginn", null)).status, 401);
  const dump = () => JSON.stringify(["lessons", "files", "student_devices", "student_access", "locks"].map((t) => { try { return c.db.raw.prepare("SELECT * FROM " + t).all(); } catch { return t; } }));
  const before = dump(), out = {};
  for (const [stand] of [["beginn"], ["danach"], ["naechste"]]) {
    const r = await view(c, l.id, stand);
    assert.equal(r.status, 200, r.error);
    assert.ok(!/geheim/.test(JSON.stringify(r.data)), stand);
    assert.deepEqual(r.data.files.map((f) => f.name), ["Arbeitsblatt.pdf"]);
    out[stand] = r.data;
  }
  assert.equal(out.beginn.homework, null);
  assert.equal(out.danach.homework.text, "Lies S. 4.");
  assert.deepEqual([out.beginn.preview.from, out.danach.preview.from, out.danach.lesson.date], [null, real.presentationAt, L.lesson_date]);
  const link = async (id) => {
    const request = new Request("https://unterricks.test/x", { method: "POST", headers: { Authorization: "Bearer " + TOKEN }, body: "{}" });
    try { return (await (await ST.routeTeacherStudentFileLink({ ...c, request }, id)).json()).url.startsWith("/api/dl/" + id); } catch (e) { return e.status; }
  };
  assert.deepEqual([await link("1".repeat(16)), await link("2".repeat(16)), await link("3".repeat(16))], [true, 404, 404]);
  assert.equal(dump(), before);
  assert.equal((await view(c, l.id, "quatsch")).status, 400);
});

test("Musterlösung erst „Ab der nächsten Stunde“; Folien nur bis „Bis hier gezeigt“", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = now;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, now + 1e10).run();
  const l = await LS.createLesson(c.db, { subject: "powi", klass: "8B", title: "Ohne Datum", date: "2027-03-02" }, c.now);
  c.db.raw.prepare("UPDATE lessons SET lesson_date=NULL WHERE id=?").run(l.id);
  c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, created_at, updated_at, release_after) VALUES(?, ?, 'student', 'file', 'Lösung.pdf', 'application/pdf', 1, 'ready', ?, ?, 'next')").run("4".repeat(16), l.id, now, now);
  c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, created_at, updated_at, pages, shown_until) VALUES(?, ?, 'presentation', 'file', 'P.pdf', 'application/pdf', 1, 'ready', ?, ?, 5, 2)").run("5".repeat(16), l.id, now, now);
  const a = (await view(c, l.id, "beginn")).data, b = (await view(c, l.id, "naechste")).data;
  assert.deepEqual([a.solution.files.length, a.solution.pending, b.solution.files.length, b.lesson.date, b.presentation.upTo], [0, 1, 1, null, 2]);
  const slides = async (from) => {
    const request = new Request("https://unterricks.test/x", { method: "POST", headers: { Authorization: "Bearer " + TOKEN }, body: JSON.stringify({ from, to: 5 }) });
    try { return (await (await ST.routeTeacherStudentPresentationSlides({ ...c, request }, l.id)).json()).total; } catch (e) { return e.code; }
  };
  assert.deepEqual([await slides(1), await slides(3)], [2, "not_shown"]);
});

test("Selbstlern-Phase ohne nächste Sitzung: „Ab der nächsten Stunde“ sind die KI-Chatbots vorbei; „Jetzt freigeben“ zählt erst ab seinem Zeitpunkt", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = now;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, now + 1e11).run();
  const l = await LS.createLesson(c.db, { subject: "powi", klass: "8B", title: "Allein", date: L.lesson_date, startTime: L.start_time, durationMin: 90 }, c.now);
  c.db.raw.prepare("INSERT INTO substitutes(lesson_id, status, proposal, created_at, updated_at) VALUES(?, 'selbstlern', '{}', ?, ?)").run(l.id, now, now);
  c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, created_at, updated_at, release_after, released_at) VALUES(?, ?, 'student', 'file', 'Lösung.pdf', 'application/pdf', 1, 'ready', ?, ?, 'next', ?)").run("6".repeat(16), l.id, now, now, real.end + 3 * 864e5);
  const get = async (stand) => (await view(c, l.id, stand)).data;
  const a = await get("beginn"), b = await get("danach"), n = await get("naechste");
  assert.ok(a.aiHelp && b.aiHelp, "Begriffshilfe bis zur nächsten Stunde");
  assert.equal(n.aiHelp, null);
  assert.deepEqual([a.solution.files.length, b.solution.files.length, n.solution.files.length], [0, 0, 1]);
});
