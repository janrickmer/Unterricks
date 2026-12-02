// Nachtrag 63, Teil B (Wunsch der Lehrkraft vom 02.12.2026): Musterlösung einer Selbstlern-Phase – „sobald die danach folgende Sitzung startet“. Claude legt sie mit
// add_material_pdf (selbstlern: true, musterloesung: true, bereich "schueler") an; die Schüler:innen sehen sie erst ab dem Beginn der nächsten Sitzung der Lerngruppe
// (beim Abruf berechnet, ausgefallene übersprungen, auch eine Selbstlern-Phase) bzw. nach „Jetzt freigeben“ – vorher auf keinem Weg. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { stubs } = await import("./fake-dom.mjs");
register(stubs);
const SL = await import("../../public/selbstlern.js");
const S = await import("../../public/shared.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const F = await import("../../worker/files.js");
const SUB = await import("../../worker/substitute.js");
const ST = await import("../../worker/student.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting, COLUMNS } = await import("../../worker/db.js");

const TOKEN = "lehrkraft-token-123", STOKEN = "schueler-token-123", DEV = "dddddddddddddddd", NOW = Date.parse("2026-11-16T10:00:00Z");
const callAs = (tok) => async (c, fn, method, path, body, ...args) => {
  const req = new Request("https://unterricks.test" + path, { method, headers: { ...(tok ? { Authorization: "Bearer " + tok } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code, ...(e.extra || {}) } }; }
};
const call = callAs(TOKEN), scallAt = (c, at, ...a) => callAs(STOKEN)({ ...c, now: at }, ...a);
async function mcp(c, method, params) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent }; };
const HTML = "<!doctype html><html><head><style>body{font-family:sans-serif}</style></head><body><h1>Musterlösung</h1><p>Station 1: Legislative, Exekutive, Judikative.</p></body></html>";
// Zeitpunkte (Europe/Berlin = UTC+1 im November): Selbstlern-Sitzung Di 17.11. 8:00, nächste Sitzung Do 19.11. 8:00, übernächste Di 24.11. 8:00
const T = (s) => Date.parse(s);
const DURING = T("2026-11-17T07:30:00Z"), NEXT_AT = T("2026-11-19T07:00:00Z");

async function base() {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234", RENDER_GAP_MS: "0" });   // ohne Drucker: kein Warten zwischen zwei Druckaufträgen
  c.now = NOW;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, T("2027-12-31T00:00:00Z")).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  return c;
}
// Sitzung samt nächster und übernächster Sitzung derselben Klasse, eine Sitzung einer anderen Klasse (zählt nie), Schüler:in mit Zugang
async function setup(klass = "8B") {
  const c = await base();
  const l = await L.createLesson(c.db, { subject: "powi", klass, title: "Gewaltenteilung", date: "2026-11-17", startTime: "08:00", durationMin: 45 }, c.now);
  const next = await L.createLesson(c.db, { subject: "powi", klass, title: "Nächste", date: "2026-11-19", startTime: "08:00", durationMin: 45 }, c.now);
  const later = await L.createLesson(c.db, { subject: "powi", klass, title: "Übernächste", date: "2026-11-24", startTime: "08:00", durationMin: 45 }, c.now);
  await L.createLesson(c.db, { subject: "powi", klass: klass === "8B" ? "8C" : "6C", title: "Andere Klasse", date: "2026-11-18", startTime: "08:00", durationMin: 45 }, c.now);
  await L.savePortal(c.db, l.id, "**1) Einstieg**\n- ~~M1~~ lesen", null, "claude", c.now);
  c.db.raw.prepare("INSERT INTO student_devices(id, token_hash, klass, subject, created_at, last_seen, auth_until) VALUES(?, ?, ?, 'powi', ?, ?, ?)").run(DEV, await sha256Hex(STOKEN), klass, c.now, c.now, T("2027-12-31T00:00:00Z"));
  assert.equal((await scallAt(c, DURING, ST.routeStudentJoin, "POST", "/x", { code: l.code })).status, 200);
  return { c, l, next, later };
}
// Selbstlern-Material und Musterlösung anlegen (Claude), drucken (hier: als fertig markiert), umstellen (save_selbstlern)
async function selbstlern(c, l, { analog = false } = {}) {
  const st = (await tool(c, "add_material_pdf", { lesson_id: l.id, bereich: analog ? "druck" : "schueler", titel: "Arbeitsblatt", html: HTML, selbstlern: true, ...(analog ? { anzahl: 24 } : {}) })).data.file_id;
  const r = await tool(c, "add_material_pdf", { lesson_id: l.id, bereich: "schueler", titel: "Musterlösung – Gewaltenteilung", html: HTML, selbstlern: true, musterloesung: true });
  const sol = r.data.file_id;
  c.db.raw.prepare("UPDATE files SET status='ready', size=1234 WHERE lesson_id=?").run(l.id);
  const s = await tool(c, "save_selbstlern", { lesson_id: l.id, schulportal: "**1) Selbstlern-Phase**\n- Stationen bearbeiten", stationen: [{ titel: "Arbeitsblatt", typ: "material", anleitung: "Bearbeite das Arbeitsblatt.", minuten: 30, file_id: st }] });
  assert.ok(!s.isError, s.text);
  return { st, sol, added: r, saved: s };
}
const lessonAt = (c, l, at) => scallAt(c, at, ST.routeStudentLesson, "GET", "/x", undefined, l.id);
const linkAt = (c, id, at) => scallAt(c, at, ST.routeStudentFileLink, "POST", "/x", {}, id);

/* ---------- reine Funktionen ---------- */
test("Freigabe: ab dem Beginn der nächsten Sitzung (ohne Uhrzeit ab 0 Uhr ihres Tages), sofort nach „Jetzt freigeben“, ohne folgende Sitzung nie von selbst; Texte für Lehrkraft und Claude", () => {
  const next = { date: "2026-11-19", startTime: "08:00" };
  assert.deepEqual(SL.solutionRelease(next, null, NEXT_AT - 1), { released: false, at: NEXT_AT, manual: false });
  assert.deepEqual(SL.solutionRelease(next, null, NEXT_AT), { released: true, at: NEXT_AT, manual: false }, "genau zum Beginn");
  assert.deepEqual(SL.solutionRelease(next, 5, NOW), { released: true, at: NEXT_AT, manual: true });
  assert.deepEqual(SL.solutionRelease(null, null, T("2030-01-01T00:00:00Z")), { released: false, at: null, manual: false }, "ohne folgende Sitzung nie von selbst");
  assert.equal(SL.solutionRelease({ date: "2026-11-19", startTime: null }, null, 0).at, T("2026-11-18T23:00:00Z"), "ohne Uhrzeit: 0 Uhr (Berlin)");
  assert.equal(SL.solutionRelease({ date: "2026-07-02", startTime: "08:00" }, null, 0).at, T("2026-07-02T06:00:00Z"), "Sommerzeit");
  assert.equal(SL.SOLUTION_RELEASE, "next");
  assert.ok(COLUMNS.some(([t, c, d]) => t === "files" && c === "release_after" && d === "TEXT") && COLUMNS.some(([t, c, d]) => t === "files" && c === "released_at" && d === "INTEGER"), "Spalten additiv (ALTER TABLE … ADD COLUMN)");
  assert.equal(SL.solutionWhen(next), "Do, 19.11.2026, 08:00 Uhr");
  assert.equal(SL.solutionWhen({ date: "2026-11-19" }), "Do, 19.11.2026");
  assert.equal(SL.solutionStateText(next, null, NOW), "für die Schüler:innen ab Do, 19.11.2026, 08:00 Uhr (Beginn der nächsten Sitzung)");
  assert.equal(SL.solutionStateText(next, null, NEXT_AT), "für die Schüler:innen sichtbar (seit dem Beginn der nächsten Sitzung am Do, 19.11.2026, 08:00 Uhr)");
  assert.equal(SL.solutionStateText(next, NOW, NOW), "für die Schüler:innen sichtbar (von Ihnen freigegeben)");
  assert.equal(SL.solutionStateText(null, null, NOW), "noch keine folgende Sitzung – wird freigegeben, sobald die nächste Sitzung dieser Lerngruppe beginnt");
  assert.equal(SL.solutionBadgeText(next, null, NOW), "Musterlösung – für die Schüler:innen ab Do, 19.11.2026, 08:00 Uhr");
  assert.equal(SL.solutionBadgeText(null, null, NOW), "Musterlösung – noch keine folgende Sitzung");
  assert.equal(SL.solutionBadgeText(null, NOW, NOW), "Musterlösung – für die Schüler:innen sichtbar");
  assert.equal(SL.solutionClaudeText(next, null, NOW), "für die Schüler:innen erst ab Do, 19.11.2026, 08:00 Uhr (Beginn der nächsten Sitzung)");
  assert.ok(SL.solutionClaudeText(null, null, NOW).startsWith("noch keine folgende Sitzung angelegt – Unterricks gibt sie frei, sobald die nächste Sitzung dieser Lerngruppe beginnt"));
  assert.ok(SL.SOLUTION_ANALOG_HINT.startsWith("Jahrgang 5/6 (keine iPads): Die Schüler:innen sehen die Musterlösung in Unterricks nur zu Hause."));
  // Schülerdaten: welche frei sind, wie viele warten
  const sv = ST.solutionView([{ id: "a", released_at: null }, { id: "b", released_at: 7 }], next, NOW);
  assert.deepEqual([sv.open.map((f) => f.id), sv.pending, sv.at], [["b"], 1, NEXT_AT]);
  assert.equal(ST.solutionView([], next, NOW), null);
});

test("Prompt der Selbstlern-Phase: Musterlösung ist Pflicht bei Aufgaben mit Lösungen (musterloesung: true, bereich schueler), erst ab der nächsten Sitzung; nicht in material", () => {
  const ctx = { lessonId: "0123456789abcdef", code: "K7QM4X", subject: "powi", klass: "8B", lesson: { title: "Gewaltenteilung", durationMin: 45, date: "2026-11-17", startTime: "08:00" }, classSize: 26, teacherNextDate: "2026-11-19" };
  const p = SL.claudeSelbstlernPrompt(ctx), a = SL.claudeSelbstlernPrompt({ ...ctx, klass: "6B" });
  for (const q of [p, a]) for (const s of ["Lege außerdem eine Musterlösung an – Pflicht, wenn die Stationen Aufgaben mit Lösungen haben: `add_material_pdf` mit selbstlern: true, musterloesung: true und bereich \"schueler\"",
    "leicht gekürzt und teilweise exemplarisch", "nichts über einzelne Schüler:innen", "Sie steht in keiner Station und nicht in `material`", "erst ab dem Beginn der nächsten Sitzung dieser Lerngruppe (vorher weder in der Liste noch über einen Link)",
    "ich kann sie in der Sitzung auch früher freigeben", "- Die Musterlösung (Schritt 6) sehen die Schüler:innen erst ab dem Beginn der nächsten Sitzung dieser Lerngruppe", " – nicht die Musterlösung) und `hinweis_aufsicht`"])
    assert.ok(q.includes(s), s);
  assert.ok(p.includes("bei einem Feibeitsblatt die erwarteten Inhalte je Aufgabe") && !a.includes("Feibeitsblatt die erwarteten"), "Feibeitsblätter nur ab Jg. 7");
  assert.ok(a.includes("(auch in Jahrgang 5/6 – nicht auf die Druckliste)") && a.includes("in der Schüleransicht für zu Hause; ich nutze sie für die Besprechung in der nächsten Stunde"));
  assert.ok(p.indexOf("Lege außerdem eine Musterlösung an") > p.indexOf("6. Lege dann das Material an") && p.indexOf("Lege außerdem eine Musterlösung an") < p.indexOf("7. Schreibe den Schulportal-Eintrag"), "in Schritt 6");
  assert.ok(!p.includes("z. B. Lösungen)"), "keine Lösungen mehr als Beispiel für material (die sähen die Schüler:innen sofort)");
});

/* ---------- Connector ---------- */
test("add_material_pdf musterloesung: nur mit selbstlern: true, nur bereich schueler, nur Gymnasium; Kennzeichnung beim Anlegen, beim Überarbeiten unverändert", async () => {
  const { c, l, next } = await setup();
  const n0 = () => c.db.raw.prepare("SELECT COUNT(*) AS n FROM files").get().n, before = n0();
  let r = await tool(c, "add_material_pdf", { lesson_id: l.id, bereich: "schueler", titel: "M", html: HTML, musterloesung: true });
  assert.ok(r.isError && r.text.startsWith("musterloesung gehört zum Material einer Selbstlern-Phase: Setze dazu selbstlern: true"), r.text);
  for (const bereich of ["lehrkraft", "druck"]) {
    r = await tool(c, "add_material_pdf", { lesson_id: l.id, bereich, titel: "M", html: HTML, selbstlern: true, musterloesung: true });
    assert.ok(r.isError && r.text.startsWith("Die Musterlösung ist für die Schüler:innen: bereich \"schueler\" (auch in Jahrgang 5/6"), bereich + ": " + r.text);
  }
  const GS = await import("../../worker/gs.js");
  const k = (await call(c, GS.routeGsCourseCreate, "POST", "/x", { grade: 2, classes: ["a"], religion: true, weekdays: [{ day: 2, minutes: 45, time: "08:00" }], classSize: 22 })).data.course;
  const gs = await L.createLesson(c.db, { subject: S.GS_SUBJECT, klass: k.id, title: "Josef", date: "2026-11-17" }, c.now);
  r = await tool(c, "add_material_pdf", { lesson_id: gs.id, bereich: "schueler", titel: "M", html: HTML, selbstlern: true, musterloesung: true });
  assert.ok(r.isError && r.text.includes("nur in einer Selbstlern-Phase am Gymnasium"), r.text);
  assert.equal(n0(), before, "nichts angelegt");
  // angelegt: Kennzeichnung in derselben Anweisung, Herkunft Selbstlern-Phase; die Antwort nennt, ab wann die Schüler:innen sie sehen
  r = await tool(c, "add_material_pdf", { lesson_id: l.id, bereich: "schueler", titel: "Musterlösung", html: HTML, selbstlern: true, musterloesung: true });
  const id = r.data.file_id, row = () => c.db.raw.prepare("SELECT area, source, release_after, released_at FROM files WHERE id=?").get(id);
  assert.deepEqual({ ...row() }, { area: "student", source: "selbstlern", release_after: "next", released_at: null });
  assert.ok(r.text.includes("als Musterlösung der Selbstlern-Phase – für die Schüler:innen erst ab Do, 19.11.2026, 08:00 Uhr (Beginn der nächsten Sitzung)"), r.text);
  // überarbeiten: bleibt Musterlösung (auch ohne Angabe), wandert nicht zur Lehrkraft; ein Material wird nicht zur Musterlösung
  r = await tool(c, "add_material_pdf", { lesson_id: l.id, titel: "Musterlösung", html: HTML + " ", file_id: id });
  assert.ok(!r.isError && row().release_after === "next", r.text);
  r = await tool(c, "add_material_pdf", { lesson_id: l.id, titel: "Musterlösung", html: HTML, file_id: id, musterloesung: false });
  assert.ok(r.isError && r.text.startsWith("Dieses Material ist die Musterlösung der Selbstlern-Phase und bleibt es"));
  r = await tool(c, "add_material_pdf", { lesson_id: l.id, bereich: "lehrkraft", titel: "Musterlösung", html: HTML, file_id: id });
  assert.ok(r.isError && r.text.startsWith("Die Musterlösung bleibt beim Material für die Schüler:innen") && row().area === "student");
  const other = (await tool(c, "add_material_pdf", { lesson_id: l.id, bereich: "schueler", titel: "Arbeitsblatt", html: HTML, selbstlern: true })).data.file_id;
  r = await tool(c, "add_material_pdf", { lesson_id: l.id, titel: "Arbeitsblatt", html: HTML, file_id: other, musterloesung: true });
  assert.ok(r.isError && r.text.startsWith("Ein vorhandenes Material wird beim Überarbeiten nicht zur Musterlösung"));
  assert.equal(c.db.raw.prepare("SELECT release_after FROM files WHERE id=?").get(other).release_after, null);
  // ohne folgende Sitzung: die Antwort sagt es
  c.db.raw.prepare("UPDATE lessons SET cancelled=1 WHERE subject='powi' AND klass='8B' AND id<>?").run(l.id);
  r = await tool(c, "add_material_pdf", { lesson_id: l.id, bereich: "schueler", titel: "Musterlösung 2", html: HTML, selbstlern: true, musterloesung: true });
  assert.ok(r.text.includes("als Musterlösung der Selbstlern-Phase – noch keine folgende Sitzung angelegt"), r.text);
  assert.ok(next);
  // Schema: optionales Feld, Beschreibung nennt die Regeln
  const tl = (await mcp(c, "tools/list", {})).tools, add = tl.find((t) => t.name === "add_material_pdf").inputSchema, sv = tl.find((t) => t.name === "save_selbstlern");
  assert.equal(add.properties.musterloesung.type, "boolean");
  assert.ok(!add.required.includes("musterloesung") && add.properties.musterloesung.description.includes("erst ab dem Beginn der nächsten Sitzung der Lerngruppe"));
  assert.ok(sv.description.includes("Die Musterlösung (add_material_pdf mit selbstlern: true und musterloesung: true) gehört in keine Station und nicht in material") && sv.inputSchema.properties.material.description.includes("nicht die Musterlösung"));
});

test("Schüler:innen: vorher weder in der Liste noch über den Link (nur der Hinweis ohne Titel), ab dem Beginn der nächsten Sitzung sichtbar – als eigene „Musterlösung“; changesAt", async () => {
  const { c, l } = await setup();
  const { st, sol, saved } = await selbstlern(c, l);
  assert.ok(saved.text.includes("Musterlösung: „Musterlösung – Gewaltenteilung.pdf“ (file_id " + sol + ") – für die Schüler:innen erst ab Do, 19.11.2026, 08:00 Uhr (Beginn der nächsten Sitzung)."), saved.text);
  assert.ok(!/Achtung: Diese Selbstlern-Materialien gehören zu keiner Station[^.]*Musterlösung/.test(saved.text), "die Musterlösung ist kein „Material ohne Station“");
  // während der Selbstlern-Phase und kurz vor der nächsten Sitzung: nichts von ihr außer dem Hinweis
  for (const at of [DURING, NEXT_AT - 60e3, NEXT_AT - 1]) {
    const sv = (await lessonAt(c, l, at)).data;
    assert.deepEqual(sv.files.map((f) => f.id), [st], "nur das Arbeitsblatt in der Liste");
    assert.deepEqual(sv.solution, { files: [], pending: 1, next: { date: "2026-11-19", startTime: "08:00" } });
    assert.ok(!JSON.stringify(sv).includes(sol) && !JSON.stringify(sv).includes("Musterlösung – Gewaltenteilung"), "weder Kennung noch Titel");
    assert.ok(sv.changesAt.includes(NEXT_AT), "die Seite lädt zum Beginn der nächsten Sitzung neu");
    assert.equal((await linkAt(c, sol, at)).status, 404, "auch nicht über einen Link");
  }
  // ab dem Beginn der nächsten Sitzung
  for (const at of [NEXT_AT, T("2026-12-20T10:00:00Z")]) {
    const sv = (await lessonAt(c, l, at)).data;
    assert.deepEqual(sv.files.map((f) => f.id), [st], "nie in der Liste des Materials");
    assert.deepEqual([sv.solution.files.map((f) => [f.id, f.name, f.kind]), sv.solution.pending, sv.solution.next], [[[sol, "Musterlösung – Gewaltenteilung.pdf", "file"]], 0, null]);
    assert.ok(!sv.changesAt.includes(NEXT_AT));
    const link = await linkAt(c, sol, at);
    assert.ok(link.status === 200 && link.data.url.startsWith("/api/dl/" + sol + "?"), JSON.stringify(link));
  }
  // eine Sitzung ohne Musterlösung: kein Feld
  const { c: c2, l: l2 } = await setup();
  await tool(c2, "save_selbstlern", { lesson_id: l2.id, schulportal: "x", stationen: [{ titel: "A", typ: "aufgabe", anleitung: "x" }] });
  assert.ok(!("solution" in (await lessonAt(c2, l2, DURING)).data));
});

test("Freigabe beim Abruf berechnet: verschobene nächste Sitzung, ausgefallene übersprungen, nächste Sitzung selbst eine Selbstlern-Phase, anderer Kurs zählt nicht, gleicher Tag nur mit späterem Beginn", async () => {
  const { c, l, next, later } = await setup();
  const { sol } = await selbstlern(c, l);
  const pending = async (at) => (await lessonAt(c, l, at)).data.solution.pending === 1 && (await linkAt(c, sol, at)).status === 404;
  // verschoben auf Fr 20.11. 10:00: am Do noch nicht, ab Fr 10:00
  c.db.raw.prepare("UPDATE lessons SET lesson_date='2026-11-20', start_time='10:00' WHERE id=?").run(next.id);
  assert.ok(await pending(NEXT_AT + 3600e3));
  assert.deepEqual((await lessonAt(c, l, NEXT_AT)).data.solution.next, { date: "2026-11-20", startTime: "10:00" });
  assert.ok(!(await pending(T("2026-11-20T09:00:00Z"))));
  // ausgefallen: zählt nicht – dann die übernächste (Di 24.11. 8:00)
  c.db.raw.prepare("UPDATE lessons SET cancelled=1 WHERE id=?").run(next.id);
  assert.ok(await pending(T("2026-11-23T10:00:00Z")) && !(await pending(T("2026-11-24T07:00:00Z"))));
  // die nächste Sitzung ist selbst eine Selbstlern-Phase: sie zählt trotzdem („sobald die danach folgende Sitzung startet“)
  c.db.raw.prepare("UPDATE lessons SET cancelled=0, lesson_date='2026-11-19', start_time='08:00' WHERE id=?").run(next.id);
  c.db.raw.prepare("INSERT INTO substitutes(lesson_id, status, proposal, created_at, updated_at) VALUES(?, 'selbstlern', '{}', ?, ?)").run(next.id, c.now, c.now);
  assert.ok(await pending(NEXT_AT - 1) && !(await pending(NEXT_AT)));
  // ohne Uhrzeit: ab 0 Uhr ihres Tages
  c.db.raw.prepare("UPDATE lessons SET start_time=NULL WHERE id=?").run(next.id);
  assert.ok(await pending(T("2026-11-18T22:59:00Z")) && !(await pending(T("2026-11-18T23:00:00Z"))));
  // derselbe Tag: nur mit späterem Beginn (beide mit Uhrzeit) – früher am Tag zählt nicht
  c.db.raw.prepare("UPDATE lessons SET lesson_date='2026-11-17', start_time='07:00' WHERE id=?").run(next.id);
  c.db.raw.prepare("UPDATE lessons SET lesson_date='2026-11-17', start_time='11:00' WHERE id=?").run(later.id);
  assert.ok(await pending(T("2026-11-17T09:59:00Z")) && !(await pending(T("2026-11-17T10:00:00Z"))), "11:00 Uhr am selben Tag (nicht 7:00)");
  // die Sitzung einer anderen Klasse (8C, 18.11.) zählt nie
  c.db.raw.prepare("DELETE FROM lessons WHERE id IN (?, ?)").run(next.id, later.id);
  assert.ok(await pending(T("2027-06-01T10:00:00Z")), "ohne folgende Sitzung der Lerngruppe: nie von selbst");
  assert.deepEqual((await lessonAt(c, l, DURING)).data.solution, { files: [], pending: 1, next: null });
});

test("„Jetzt freigeben“: nur die Lehrkraft, nur eine Musterlösung, sofort sichtbar, einmal; GET …/lessons/:id liefert solution und solutionNext; Stand ändert sich", async () => {
  const { c, l, next, later } = await setup();
  const { st, sol } = await selbstlern(c, l);
  c.db.raw.prepare("DELETE FROM lessons WHERE id IN (?, ?)").run(next.id, later.id);
  let g = (await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data;
  assert.deepEqual([g.solutionNext, g.files.find((f) => f.id === sol).solution, "solution" in g.files.find((f) => f.id === st)], [null, { releasedAt: null }, false]);
  const stamp0 = g.stamp;
  assert.equal((await callAs(STOKEN)(c, F.routeFileRelease, "POST", "/x", {}, sol)).status, 401, "Schüler:innen dürfen nicht freigeben");
  assert.equal((await call(c, F.routeFileRelease, "POST", "/x", {}, st)).status, 400, "nur eine Musterlösung");
  assert.ok((await lessonAt(c, l, DURING)).data.solution.pending === 1 && (await linkAt(c, sol, DURING)).status === 404);
  c.now = T("2026-11-17T08:00:00Z");
  const r = await call(c, F.routeFileRelease, "POST", "/x", {}, sol);
  assert.ok(r.status === 200 && r.data.file.solution.releasedAt === c.now, JSON.stringify(r.data));
  c.now += 60e3;
  assert.equal((await call(c, F.routeFileRelease, "POST", "/x", {}, sol)).data.file.solution.releasedAt, c.now - 60e3, "einmal freigegeben bleibt der Zeitpunkt");
  const sv = (await lessonAt(c, l, DURING + 60e3)).data;
  assert.deepEqual([sv.solution.files.map((f) => f.id), sv.solution.pending], [[sol], 0]);
  assert.equal((await linkAt(c, sol, DURING + 60e3)).status, 200);
  g = (await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data;
  assert.ok(g.stamp !== stamp0, "die offene Sitzungsseite merkt die Freigabe (Stand)");
  // mit folgender Sitzung: solutionNext
  const n2 = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Neu", date: "2026-11-26", startTime: "09:50", durationMin: 45 }, c.now);
  assert.deepEqual((await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data.solutionNext, { date: "2026-11-26", startTime: "09:50" });
  assert.ok(n2 && !("solutionNext" in (await call(c, L.routeLessonGet, "GET", "/x", undefined, n2.id)).data), "ohne Musterlösung keine Abfrage und kein Feld");
});

test("save_selbstlern: Musterlösung nie als Station oder in material; ohne Musterlösung der Hinweis; Wiederherstellen löscht sie, Übernehmen kopiert sie nicht", async () => {
  const { c, l, next } = await setup();
  const sol = (await tool(c, "add_material_pdf", { lesson_id: l.id, bereich: "schueler", titel: "Musterlösung", html: HTML, selbstlern: true, musterloesung: true })).data.file_id;
  const r = await tool(c, "save_selbstlern", { lesson_id: l.id, schulportal: "x", material: [sol], stationen: [{ titel: "Lösung", typ: "material", anleitung: "x", file_id: sol }] });
  assert.ok(r.isError && r.text.includes("Station 1 („Lösung“): „Musterlösung.pdf“ ist die Musterlösung – sie gehört in keine Station und nicht in material") &&
    r.text.includes("material: „Musterlösung.pdf“ ist die Musterlösung"), r.text);
  assert.equal(c.db.raw.prepare("SELECT COUNT(*) AS n FROM substitutes").get().n, 0, "nichts gespeichert");
  // ohne Musterlösung: die Antwort erinnert daran
  const { c: c2, l: l2 } = await setup();
  const r2 = await tool(c2, "save_selbstlern", { lesson_id: l2.id, schulportal: "x", stationen: [{ titel: "A", typ: "aufgabe", anleitung: "x" }] });
  assert.ok(r2.text.includes("Musterlösung: noch keine – Pflicht, wenn die Stationen Aufgaben mit Lösungen haben: add_material_pdf mit selbstlern: true, musterloesung: true"), r2.text);
  // umstellen (≤ 50 Anweisungen), übernehmen, wiederherstellen
  c.db.counter.n = 0;
  assert.ok(!(await tool(c, "save_selbstlern", { lesson_id: l.id, schulportal: "x", stationen: [{ titel: "A", typ: "aufgabe", anleitung: "x" }] })).isError);
  assert.ok(c.db.counter.n <= 50, "höchstens 50 D1-Anweisungen (" + c.db.counter.n + ")");
  c.env.FILES.m.set("l/" + l.id + "/f/" + sol, new Uint8Array([37, 80, 68, 70]));
  assert.equal((await call(c, SUB.routeSubstituteTransfer, "POST", "/x", { targetLessonId: next.id, portal: false }, l.id)).status, 200);
  assert.ok(!c.db.raw.prepare("SELECT name FROM files WHERE lesson_id=?").all(next.id).some((f) => f.name === "Musterlösung.pdf"), "nicht in die andere Sitzung übernommen (nur die ursprüngliche Planung)");
  assert.equal((await call(c, SUB.routeSubstituteRestore, "POST", "/x", {}, l.id)).status, 200);
  assert.ok(!c.db.raw.prepare("SELECT 1 FROM files WHERE id=?").get(sol) && !c.env.FILES.m.has("l/" + l.id + "/f/" + sol), "„Wiederherstellen“ löscht sie (samt PDF)");
});

test("get_lesson: Selbstlern-Phase nennt die Musterlösung mit Zustand; die nächste Sitzung (mit der Lehrkraft) nennt sie für die Besprechung – Jg. 5/6 mit dem Weg auf die Druckliste", async () => {
  const { c, l, next } = await setup();
  const { sol } = await selbstlern(c, l);
  let g = (await tool(c, "get_lesson", { lesson_id: l.id })).text;
  assert.ok(g.includes("Musterlösung: „Musterlösung – Gewaltenteilung.pdf“ (file_id " + sol + ") – für die Schüler:innen erst ab Do, 19.11.2026, 08:00 Uhr (Beginn der nächsten Sitzung)."), g);
  assert.ok(g.includes("„Musterlösung – Gewaltenteilung.pdf“ (für Schüler:innen; ") && g.includes("; Musterlösung – die Schüler:innen sehen sie erst ab dem Beginn der nächsten Sitzung, siehe Abschnitt „Selbstlern-Phase“)"), "Gestaltete Materialien");
  c.db.raw.prepare("UPDATE files SET released_at=? WHERE id=?").run(c.now, sol);
  g = (await tool(c, "get_lesson", { lesson_id: l.id })).text;
  assert.ok(g.includes("(file_id " + sol + ") – von der Lehrkraft freigegeben – für die Schüler:innen sichtbar."));
  const n = (await tool(c, "get_lesson", { lesson_id: next.id })).text;
  assert.ok(n.includes("## Vorher ohne Lehrkraft: Selbstlern-Phase") && n.includes("  Musterlösung dazu: „Musterlösung – Gewaltenteilung.pdf“ (file_id " + sol + ") – die Schüler:innen sehen sie in der Selbstlern-Sitzung ab dem Beginn der folgenden Sitzung."), n);
  assert.ok(!n.includes("get_material und lege sie"), "ab Jg. 7 kein Ausdruck nötig");
  // Jahrgang 6: Musterlösung im Bereich der Schüler:innen (nicht auf der Druckliste); die nächste Sitzung nennt den Weg auf ihre Druckliste
  const a = await setup("6B");
  const as = await selbstlern(a.c, a.l, { analog: true });
  assert.equal(a.c.db.raw.prepare("SELECT area FROM files WHERE id=?").get(as.sol).area, "student");
  const an = (await tool(a.c, "get_lesson", { lesson_id: a.next.id })).text;
  assert.ok(an.includes("In Jahrgang 5/6 (keine iPads) lies sie bei Bedarf mit get_material und lege sie für die Besprechung mit add_material_pdf (bereich \"druck\") auf die Druckliste dieser Sitzung."), an);
  // Jg. 6: die Schüleransicht für zu Hause zeigt sie ebenso erst ab der nächsten Sitzung
  assert.equal((await lessonAt(a.c, a.l, DURING)).data.solution.pending, 1);
  assert.equal((await lessonAt(a.c, a.l, NEXT_AT)).data.solution.files[0].id, as.sol);
});

test("Auslieferung an Schüler:innen: jede Route, die Material ausliefert, prüft die Freigabe (Quelltext) – Liste, Link; Druckaufträge und Elternansicht sehen sie nie", async () => {
  const { readFileSync } = await import("node:fs");
  const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");
  const st = src("worker/student.js");
  // alle Stellen, an denen Schüler:innen ein signierter Link ausgestellt wird: Material (geprüft) und Präsentation (nie eine Musterlösung: area 'presentation')
  assert.equal(st.split("downloadUrl(").length - 1, 2);
  assert.ok(/if \(f\.release_after && !solutionRelease\(nextSessionOf\(await nextSessionStmt\(c\.db, lesson\)\.first\(\)\), f\.released_at, c\.now\)\.released\) throw new HttpError\(404/.test(st), "Link: Freigabe geprüft");
  assert.ok(st.includes("const files = { results: (files0.results || []).filter((f) => !f.release_after) };"), "Liste: nie mit der Musterlösung");
  // Druckaufträge lesen nur area 'print' bzw. in der Grundschule – die Musterlösung liegt immer bei den Schüler:innen am Gymnasium; Eltern nur Grundschule
  assert.ok(src("worker/parents.js").includes("l.subject='gs'"));
  const { c, l } = await setup();
  const { sol } = await selbstlern(c, l);
  const PJ = await import("../../worker/printjobs.js");
  assert.ok(!(await c.db.prepare(PJ.PRINT_FILES_SQL).bind("2026-11-17", "2026-11-19").all()).results.some((f) => f.id === sol), "nie auf den Druckaufträgen");
});
