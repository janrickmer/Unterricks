// Nachtrag 51 (Wunsch der Lehrkraft vom 29.11.2026): Freigabe-Links für Kolleg:innen – Server (worker/colleagues.js), Dialog der Lehrkraft
// (public/colleaguelink.js) und Ansicht nur zum Lesen (public/colleague.js). Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk" });
const S = await import("../../public/shared.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const KL = await import("../../worker/colleagues.js");
const L = await import("../../worker/lessons.js");
const { sha256Hex } = await import("../../worker/lib.js");
const CL = await import("../../public/colleaguelink.js");
const CV = await import("../../public/colleague.js");

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const TOKEN = "lehrkraft-token-123", NOW = Date.parse("2026-11-29T10:00:00Z");
const callAs = (tok) => async (c, fn, method, path, body, ...args) => {
  const req = new Request("https://unterricks.test" + path, { method, headers: { ...(tok ? { Authorization: "Bearer " + tok } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const waits = [];
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: (p) => waits.push(p) }, ...args); await Promise.all(waits); return { status: res.status, data: await res.json(), headers: res.headers }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code } }; }
};
const call = callAs(TOKEN), pub = callAs(null);
async function base() {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = NOW;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
  return c;
}
const UNIT = "a".repeat(16);
async function fixture(c) {
  c.db.raw.prepare("INSERT INTO units(id, subject, klass, title, plan, rows, created_at, updated_at) VALUES(?, 'powi', '8B', 'Gewaltenteilung', ?, ?, 1, 1)")
    .run(UNIT, JSON.stringify({ thema: "Wer hat die Macht?", lernaufgabe: "Ein Schaubild erklären", schritte: [{ titel: "Einstieg", beschreibung: "Karikatur" }] }), JSON.stringify([{ uid: "r1", stundenfrage: "Wer macht die Gesetze?", ablauf: [] }]));
  const l1 = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Wer macht die Gesetze?", date: "2026-11-30", startTime: "08:00", durationMin: 45, ideas: "GEHEIME IDEE" }, c.now);
  const l2 = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Wer kontrolliert?", date: "2026-12-02", startTime: "08:00", durationMin: 45 }, c.now);
  c.db.raw.prepare("UPDATE lessons SET unit_id=?, portal=?, homework=?, teacher_summary=? WHERE id=?").run(UNIT, "**1) Einstieg**\n- Feibeitsblatt ~~Gewalten~~ mit dem Code ~~K7Q-M4X~~\n" + S.STOP_LINE + "\n**2) Sicherung**", "Lies M2 (Code K7QM4X).", "Zu Beginn eine Karikatur.", l1.id);
  c.db.raw.prepare("UPDATE lessons SET unit_id=? WHERE id=?").run(UNIT, l2.id);
  c.db.raw.prepare("INSERT INTO chat(lesson_id, role, content, created_at) VALUES(?, 'user', 'GEHEIMER CHAT', 1)").run(l1.id);
  c.db.raw.prepare("INSERT INTO fb_sheets(lesson_id, code, title, created_at) VALUES(?, 'K7QM4X', 'Die drei Gewalten', 1)").run(l1.id);
  const file = (id, lid, area, kind, name, extra = {}) => c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, text, status, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, 10, ?, ?, 1, 1)")
    .run(id, lid, area, kind, name, kind === "file" ? "application/pdf" : "", extra.text || null, extra.status || "ready");
  file("1".repeat(16), l1.id, "teacher", "file", "Lösung.pdf");
  file("2".repeat(16), l1.id, "student", "text", "Tafelbild", { text: "# Tafelbild\n\nLegislative" });
  file("3".repeat(16), l1.id, "archive", "file", "Alt.pdf");
  file("4".repeat(16), l1.id, "presentation", "file", "Präsentation.pdf");
  file("5".repeat(16), l2.id, "student", "link", "Video", { text: "https://example.org/v" });
  file("6".repeat(16), l1.id, "student", "file", "Lädt.pdf", { status: "processing" });
  return { l1, l2 };
}
const tokenOf = (url) => url.split("#/kollegium/")[1];

test("Server: Link anlegen (Name nötig), Liste mit URL zum erneuten Kopieren, höchstens 30 je Ziel, deaktivieren löscht", async () => {
  const c = await base(); const { l1 } = await fixture(c);
  const path = "/api/teacher/colleague-links";
  assert.equal((await pub(c, KL.routeColleagueLinkCreate, "POST", path, { scope: "lesson", id: l1.id, name: "Frau Beispiel" })).status, 401);
  assert.equal((await call(c, KL.routeColleagueLinkCreate, "POST", path, { scope: "lesson", id: l1.id, name: "  " })).status, 400, "ohne Name");
  assert.equal((await call(c, KL.routeColleagueLinkCreate, "POST", path, { scope: "lesson", id: l1.id, name: "x".repeat(81) })).status, 400, "zu langer Name");
  assert.equal((await call(c, KL.routeColleagueLinkCreate, "POST", path, { scope: "kurs", id: l1.id, name: "A" })).status, 400);
  assert.equal((await call(c, KL.routeColleagueLinkCreate, "POST", path, { scope: "lesson", id: "f".repeat(16), name: "A" })).status, 404);
  const r = await call(c, KL.routeColleagueLinkCreate, "POST", path, { scope: "lesson", id: l1.id, name: "Frau Beispiel" });
  assert.equal(r.status, 200);
  assert.match(r.data.link.url, /^https:\/\/unterricks\.janrickmer\.de\/#\/kollegium\/[A-Za-z0-9_-]{32}$/);
  const row = c.db.raw.prepare("SELECT * FROM colleague_links").get();
  assert.ok(!JSON.stringify(row).includes(tokenOf(r.data.link.url)), "das Token steht nie im Klartext in der Datenbank");
  const list = await call(c, KL.routeColleagueLinks, "GET", path + "?scope=lesson&id=" + l1.id);
  assert.deepEqual(list.data.links.map((x) => [x.name, x.url]), [["Frau Beispiel", r.data.link.url]], "derselbe Link lässt sich erneut kopieren");
  assert.equal((await call(c, KL.routeColleagueLinks, "GET", path + "?scope=unit&id=" + UNIT)).data.links.length, 0, "Links gelten je Ziel");
  for (let i = 1; i < 30; i++) await call(c, KL.routeColleagueLinkCreate, "POST", path, { scope: "lesson", id: l1.id, name: "K" + i });
  const over = await call(c, KL.routeColleagueLinkCreate, "POST", path, { scope: "lesson", id: l1.id, name: "Zu viel" });
  assert.deepEqual([over.status, over.data.code], [409, "too_many_links"]);
  const del = await call(c, KL.routeColleagueLinkDelete, "DELETE", path + "/" + r.data.link.id, undefined, r.data.link.id);
  assert.equal(del.status, 200);
  assert.equal((await call(c, KL.routeColleagueLinkDelete, "DELETE", path + "/" + r.data.link.id, undefined, r.data.link.id)).status, 404);
  const v = await pub(c, KL.routeColleagueView, "POST", "/api/kollegium/ansicht", { token: tokenOf(r.data.link.url) });
  assert.deepEqual([v.status, v.data.code], [404, "invalid_link"], "deaktiviert = ungültig");
});

test("Ansicht einer Sitzung: Planung, Zusammenfassung, Hausaufgabe, Dateien – nie Ideen, Chat, Codes, Archiv; Zwischenstopp entfernt", async () => {
  const c = await base(); const { l1 } = await fixture(c);
  const r = await call(c, KL.routeColleagueLinkCreate, "POST", "/api/teacher/colleague-links", { scope: "lesson", id: l1.id, name: "Herr Muster" });
  const token = tokenOf(r.data.link.url);
  const v = await pub(c, KL.routeColleagueView, "POST", "/api/kollegium/ansicht", { token });
  assert.equal(v.status, 200);
  assert.equal(v.headers.get("Cache-Control"), "no-store");
  const d = v.data, all = JSON.stringify(d);
  assert.deepEqual([d.scope, d.name, d.school, d.lessons.length], ["lesson", "Herr Muster", "gym", 1]);
  for (const bad of ["GEHEIME IDEE", "GEHEIMER CHAT", "K7Q-M4X", "K7QM4X", "Zwischenstopp", l1.code, "Alt.pdf"]) assert.ok(!all.includes(bad), bad);
  const ls = d.lessons[0];
  assert.ok(ls.portal.includes("mit dem Code ~~" + S.CODE_HIDDEN + "~~") && ls.portal.includes("**2) Sicherung**"));
  assert.equal(ls.homework, "Lies M2 (Code " + S.CODE_HIDDEN + ").");
  assert.equal(ls.summary, "Zu Beginn eine Karikatur.");
  assert.deepEqual(ls.sheets, ["Die drei Gewalten"]);
  assert.deepEqual(ls.files.map((f) => [f.name, f.area, f.ready]).sort(), [["Lädt.pdf", "student", false], ["Lösung.pdf", "teacher", true], ["Präsentation.pdf", "presentation", true], ["Tafelbild", "student", true]]);
  // Dateien: signierter Link, Text als Text; Archiv, fremde und unfertige Dateien nicht
  const file = (fileId, t = token) => pub(c, KL.routeColleagueFile, "POST", "/api/kollegium/datei", { token: t, fileId });
  let f = await file("1".repeat(16));
  assert.equal(f.data.kind, "file"); assert.match(f.data.url, /^\/api\/dl\/1{16}\?d=a&e=\d+&s=/);
  f = await file("2".repeat(16));
  assert.deepEqual([f.data.kind, f.data.text], ["text", "# Tafelbild\n\nLegislative"]);
  for (const id of ["3".repeat(16), "5".repeat(16), "6".repeat(16), "f".repeat(16), "kaputt"]) assert.equal((await file(id)).status, 404, id);
  // zuletzt geöffnet steht in der Liste der Lehrkraft
  assert.equal((await call(c, KL.routeColleagueLinks, "GET", "/x?scope=lesson&id=" + l1.id)).data.links[0].lastUsed, NOW);
});

test("Ansicht einer Einheit: Leupold-Schema und alle Sitzungen – auch später angelegte; Dateien aller Sitzungen der Einheit", async () => {
  const c = await base(); const { l1, l2 } = await fixture(c);
  const r = await call(c, KL.routeColleagueLinkCreate, "POST", "/api/teacher/colleague-links", { scope: "unit", id: UNIT, name: "Frau Beispiel" });
  const token = tokenOf(r.data.link.url);
  let d = (await pub(c, KL.routeColleagueView, "POST", "/api/kollegium/ansicht", { token })).data;
  assert.equal(d.unit.title, "Gewaltenteilung");
  assert.equal(d.unit.lernaufgabe, "Ein Schaubild erklären");
  assert.deepEqual(d.unit.stunden.map((s) => s.frage), ["Wer macht die Gesetze?"]);
  assert.deepEqual(d.lessons.map((l) => l.id), [l1.id, l2.id], "nach Datum");
  // später geplante Sitzung erscheint ohne neuen Link
  const l3 = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Wer urteilt?", date: "2026-12-07", startTime: "08:00", durationMin: 45 }, c.now);
  c.db.raw.prepare("UPDATE lessons SET unit_id=? WHERE id=?").run(UNIT, l3.id);
  d = (await pub(c, KL.routeColleagueView, "POST", "/api/kollegium/ansicht", { token })).data;
  assert.deepEqual(d.lessons.map((l) => l.title), ["Wer macht die Gesetze?", "Wer kontrolliert?", "Wer urteilt?"]);
  const f = await pub(c, KL.routeColleagueFile, "POST", "/api/kollegium/datei", { token, fileId: "5".repeat(16) });
  assert.deepEqual([f.data.kind, f.data.url], ["link", "https://example.org/v"], "Link-Material einer anderen Sitzung der Einheit");
  // ungültige Tokens zählen je IP
  for (let i = 0; i < 30; i++) await pub(c, KL.routeColleagueView, "POST", "/api/kollegium/ansicht", { token: "x".repeat(32) });
  const lock = await pub(c, KL.routeColleagueView, "POST", "/api/kollegium/ansicht", { token });
  assert.deepEqual([lock.status, lock.data.code], [429, "locked"], "nach zu vielen ungültigen Links gesperrt – auch für einen gültigen");
});

/* ---------- Oberfläche ---------- */
test("Dialog der Lehrkraft: Name abfragen, Link erstellen und kopieren, Liste, deaktivieren", async () => {
  let links = [], copied = [];
  globalThis.__tapi = async (method, path, o = {}) => {
    if (method === "GET") return { ok: true, links };
    if (method === "POST") { const l = { id: "9".repeat(16), name: o.body.name, createdAt: NOW, lastUsed: null, url: "https://unterricks.janrickmer.de/#/kollegium/" + "t".repeat(32) }; links = [...links, l]; return { ok: true, link: l }; }
    if (method === "DELETE") { links = []; return { ok: true }; }
    throw new Error(method + " " + path);
  };
  const UI = await import("../../public/ui.js");
  const origCopy = navigator.clipboard;
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { copied.push(t); } } });
  const btn = CL.colleagueLinkButton({ scope: "lesson", id: "b".repeat(16) });
  document.getElementById("app").append(btn);
  assert.equal(btn.textContent, CL.COLLEAGUE_BUTTON);
  D.userClick(btn); await D.sleep(20);
  const dlg = $(".modal");
  assert.ok(dlg && dlg.textContent.includes(CL.COLLEAGUE_WHAT.lesson) && dlg.textContent.includes(CL.COLLEAGUE_NEVER));
  assert.ok(dlg.textContent.includes("Noch keine Links."));
  D.userClick($("#kl-create", dlg)); await D.sleep(80);
  assert.match($(".kl-status", dlg).textContent, /Namen/, "ohne Namen nichts");
  $("#kl-name", dlg).value = "Frau Beispiel";
  D.userClick($("#kl-create", dlg)); await D.sleep(120);
  assert.deepEqual($$(".kl-who", dlg).map((x) => x.textContent), ["Frau Beispiel"]);
  assert.ok(copied.includes(links[0].url) || /kopiert|Kopieren/.test($(".kl-status", dlg).textContent));
  assert.equal($(".kl-url", dlg).value, links[0].url);
  // deaktivieren mit Rückfrage
  D.userClick($('[data-k="off:' + "9".repeat(16) + '"]', dlg)); await D.sleep(20);
  const confirm = $$(".modal").pop();
  D.userClick([...confirm.querySelectorAll("footer button")].find((b) => b.textContent === "Deaktivieren")); await D.sleep(60);
  assert.ok($(".modal").textContent.includes("Noch keine Links."));
  for (const m of $$(".modal-back")) m.remove();
  btn.remove();
  if (origCopy) Object.defineProperty(navigator, "clipboard", { configurable: true, value: origCopy });
  void UI;
});

test("Ansicht für Kolleg:innen: Kopf, Schulportal-Eintrag, Dateien zum Herunterladen, Einheit mit aufklappbaren Sitzungen", async () => {
  const lesson = { id: "c".repeat(16), title: "Wer macht die Gesetze?", date: "2026-11-30", startTime: "08:00", durationMin: 45, cancelled: false, portal: "**1) Einstieg**\n- Karikatur", homework: "Lies M2.", summary: "Kurz.", teacherPlan: [], sheets: ["Die drei Gewalten"],
    files: [{ id: "1".repeat(16), name: "Lösung.pdf", area: "teacher", kind: "file", size: 2048, ready: true }, { id: "2".repeat(16), name: "Tafelbild", area: "student", kind: "text", ready: true }] };
  assert.equal(CV.lessonHead(lesson), S.fmtDay("2026-11-30") + " · 08:00 Uhr · 45 Minuten");
  const el = CV.lessonDom("t".repeat(32), lesson, false);
  assert.ok(el.textContent.includes("Schulportal-Eintrag (Verlaufsplan)") && el.textContent.includes("Einstieg") && el.textContent.includes("Lies M2.") && el.textContent.includes("Die drei Gewalten"));
  assert.deepEqual($$("button.kl-dl", el).map((b) => b.getAttribute("aria-label")), ["Herunterladen – Lösung.pdf", "Herunterladen – Tafelbild"]);
  assert.ok(!el.textContent.includes("Ideen"));
  const fold = CV.lessonDom("t".repeat(32), lesson, false, { fold: true, n: 2 });
  assert.equal(fold.tagName, "DETAILS");
  assert.equal($("summary h3", fold).textContent, "Sitzung 2: Wer macht die Gesetze?");
});
