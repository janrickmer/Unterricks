// Nachtrag 74 (09.12.2026): Claude löscht über den Konnektor – Material, Feibeitsblatt-Entwürfe und -Verknüpfungen, Sitzungen und Einheiten landen im
// Papierkorb (30 Tage), die Lehrkraft stellt sie in Unterricks wieder her. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const F = await import("../../worker/files.js");
const TR = await import("../../worker/trash.js");
const TL = await import("../../public/trashlib.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");
import { readFileSync } from "node:fs";

const TOKEN = "lehrkraft-token-papierkorb";
const call = async (c, fn, method, path, body, ...args) => {
  const req = new Request("https://unterricks.test" + path, { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code } }; }
};
async function mcp(c, method, params) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: (p) => c.later.push(p) }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent }; };
const NOW = Date.UTC(2026, 11, 9, 9, 0);   // Mittwoch, 09.12.2026, 10:00 Berlin
const live = (active = false) => ({ idFromName: (n) => n, get: () => ({ fetch: async (u) => { live.calls.push(String(u)); return new Response(JSON.stringify({ active })); } }) });
live.calls = [];

async function base({ liveActive = false } = {}) {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234", LIVE: live(liveActive) });
  c.now = NOW; c.later = [];
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  return c;
}
const count = async (c, sql, ...a) => (await c.db.prepare(sql).bind(...a).first()).n;
const rowLesson = async (c, unitId, row) => (await c.db.prepare("SELECT id FROM lessons WHERE unit_id=?1 AND unit_row=?2").bind(unitId, row).first()).id;
// Anmeldung der Lehrkraft zum aktuellen c.now (Tests, die die Uhr vorstellen)
const relogin = async (c) => c.db.prepare("INSERT OR REPLACE INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)")
  .bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
/* hochgeladene PDF mit zwei Folienbildern in R2 */
async function upload(c, lessonId, name = "Karikatur.pdf", area = "student") {
  const id = "f".repeat(15) + String(Math.floor(Math.random() * 10));
  await c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, created_at, updated_at) VALUES(?1, ?2, ?3, 'file', ?4, 'application/pdf', 1000, 'ready', ?5, ?5)")
    .bind(id, lessonId, area, name, c.now).run();
  await c.db.prepare("INSERT INTO slides(file_id, n, size) VALUES(?1, 1, 300), (?1, 2, 200)").bind(id).run();
  await c.env.FILES.put(F.fileKey(lessonId, id), new Uint8Array(1000));
  await c.env.FILES.put(F.slideKey(lessonId, id, 1), new Uint8Array(300));
  await c.env.FILES.put(F.slideKey(lessonId, id, 2), new Uint8Array(200));
  return id;
}

test("Werkzeuge: vier Lösch-Werkzeuge mit destructiveHint, list_trash nur lesend; die Regeln stehen in den Beschreibungen – die Anleitung des Konnektors bleibt gleich (gekürzte Clients)", async () => {
  const c = await base();
  const r = await mcp(c, "tools/list", {});
  const by = Object.fromEntries(r.tools.map((t) => [t.name, t]));
  for (const n of ["delete_material", "delete_feibeitsblatt", "delete_lesson", "delete_unit"]) {
    assert.equal(by[n].annotations.destructiveHint, true, n);
    assert.equal(by[n].annotations.readOnlyHint, false, n);
    assert.match(by[n].description, /Nur, wenn die Lehrkraft es ausdrücklich möchte/);
    assert.match(by[n].description, /30 Tage im Papierkorb/);
  }
  assert.equal(by.list_trash.annotations.readOnlyHint, true);
  assert.equal(by.restore_from_trash.annotations.destructiveHint, false);
  const init = await mcp(c, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.doesNotMatch(init.instructions, /delete_|Papierkorb/);
});

test("Material: in den Papierkorb (Zeilen weg, Dateien bleiben in R2, Speicher zählt weiter), Wiederherstellen mit derselben Kennung; Präsentation nicht", async () => {
  const c = await base();
  const l = await L.createLesson(c.db, { subject: "powi", klass: "8A", title: "Wahlen", date: "2026-12-10" }, c.now);
  const fid = await upload(c, l.id);
  const d = await tool(c, "delete_material", { lesson_id: l.id, file_id: fid });
  assert.equal(d.isError, false, d.text);
  assert.match(d.text, /^Material „Karikatur\.pdf“ – Sitzung „Wahlen“ \(Politik und Wirtschaft 8A, 10\.12\.2026\) \(für Schüler:innen\) liegt jetzt im Papierkorb von Unterricks \(eintrag_id [a-f0-9]{16}\)\./);
  assert.match(d.text, /bis 08\.01\.2027 unter „Papierkorb“ mit einem Klick wiederherstellen/);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM files WHERE id=?1", fid), 0);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM slides WHERE file_id=?1", fid), 0);
  assert.ok(c.env.FILES.m.has(F.fileKey(l.id, fid)) && c.env.FILES.m.has(F.slideKey(l.id, fid, 2)), "Dateien bleiben bis zum endgültigen Löschen");
  const t = await c.db.prepare("SELECT * FROM trash").first();
  assert.equal(t.kind, "material"); assert.equal(t.lesson_id, l.id); assert.equal(t.actor, "claude");
  assert.ok(t.bytes >= 1500, "Dateien + Schnappschuss zählen zum belegten Speicher");
  assert.deepEqual(JSON.parse(t.r2_keys).sort(), [F.fileKey(l.id, fid), F.slideKey(l.id, fid, 1), F.slideKey(l.id, fid, 2)].sort());
  assert.ok(c.env.FILES.m.has(TR.trashSnapKey(t.id)));
  // Liste in der Sitzung
  const g = await call(c, L.routeLessonGet, "GET", "/api/teacher/lessons/" + l.id, undefined, l.id);
  assert.deepEqual(g.data.trash.map((x) => [x.kind, x.title]), [["material", "Karikatur.pdf"]]);
  assert.ok(!g.data.files.some((f) => f.id === fid));
  // Wiederherstellen über die Route der Lehrkraft
  const r = await call(c, TR.routeTrashRestore, "POST", "/api/teacher/trash/" + t.id + "/restore", {}, t.id);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.target, { lessonId: l.id });
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM files WHERE id=?1 AND name='Karikatur.pdf' AND size=1000", fid), 1);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM slides WHERE file_id=?1", fid), 2);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM trash"), 0);
  assert.ok(!c.env.FILES.m.has(TR.trashSnapKey(t.id)), "Schnappschuss weg");
  // Präsentation, Notfall-Feibeitsblatt, Inhalte dieser Sitzung: nicht
  await c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, status, created_at, updated_at) VALUES('aaaaaaaaaaaaaaa1', ?1, 'presentation', 'file', 'P.pdf', 'ready', 1, 1)").bind(l.id).run();
  const p = await tool(c, "delete_material", { lesson_id: l.id, file_id: "aaaaaaaaaaaaaaa1" });
  assert.equal(p.isError, true); assert.match(p.text, /Präsentation einer Sitzung löscht nur die Lehrkraft selbst/);
  assert.equal((await tool(c, "delete_material", { lesson_id: l.id, file_id: "bbbbbbbbbbbbbbbb" })).isError, true);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM trash"), 0);
});

test("Feibeitsblatt: genau entwurf_id oder code; Verknüpfung lösen und zurück; Entwurf löschen und zurück; Escape-Finale nicht", async () => {
  const c = await base();
  const l = await L.createLesson(c.db, { subject: "powi", klass: "9C", title: "Grundrechte", date: "2026-12-11" }, c.now);
  await L.linkSheet(c.db, l.id, "AEH4VY", "Die wehrhafte Demokratie", c.now);
  const d = await L.insertDraft(c.db, l.id, { titel: "Grundrechte im Alltag", tasks: [{ text: "Nenne ein Grundrecht." }] }, "claude", c.now);
  assert.match((await tool(c, "delete_feibeitsblatt", { lesson_id: l.id })).text, /Gib genau eines an/);
  assert.match((await tool(c, "delete_feibeitsblatt", { lesson_id: l.id, entwurf_id: d.id, code: "AEH-4VY" })).text, /Gib genau eines an/);
  const a = await tool(c, "delete_feibeitsblatt", { lesson_id: l.id, code: "aeh-4vy" });
  assert.equal(a.isError, false, a.text);
  assert.match(a.text, /^Verknüpfung eines Feibeitsblatts „Die wehrhafte Demokratie“ .*Code AEH-4VY – das Feibeitsblatt selbst und seine Abgaben sind im Feibeitsblatt geblieben/);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM fb_sheets WHERE lesson_id=?1", l.id), 0);
  const b = await tool(c, "delete_feibeitsblatt", { lesson_id: l.id, entwurf_id: d.id });
  assert.equal(b.isError, false, b.text);
  assert.match(b.text, /^Feibeitsblatt-Entwurf „Grundrechte im Alltag“/);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM fb_drafts WHERE lesson_id=?1", l.id), 0);
  // list_trash
  const lt = await tool(c, "list_trash", {});
  assert.equal(lt.data.eintraege.length, 2);
  assert.match(lt.text, /eintrag_id [a-f0-9]{16}: Feibeitsblatt-Entwurf „Grundrechte im Alltag“ – Sitzung „Grundrechte“ \(Politik und Wirtschaft 9C, 11\.12\.2026\) – gelöscht am 09\.12\.2026, wiederherstellbar bis 08\.01\.2027/);
  // zurück über den Konnektor
  for (const e of lt.data.eintraege) {
    const r = await tool(c, "restore_from_trash", { eintrag_id: e.eintrag_id });
    assert.equal(r.isError, false, r.text); assert.match(r.text, /ist wiederhergestellt\. Sitzung: [a-f0-9]{16} \(get_lesson\)\./);
  }
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM fb_sheets WHERE lesson_id=?1 AND code='AEH4VY'", l.id), 1);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM fb_drafts WHERE id=?1", d.id), 1);
  assert.equal((await tool(c, "list_trash", {})).text, "Der Papierkorb ist leer.");
  // Escape-Finale
  await c.db.prepare("UPDATE fb_sheets SET kind='escape' WHERE lesson_id=?1").bind(l.id).run();
  const e = await tool(c, "delete_feibeitsblatt", { lesson_id: l.id, code: "AEH-4VY" });
  assert.equal(e.isError, true); assert.match(e.text, /Finale des Escape-Rooms/);
});

test("Sitzung: ganz in den Papierkorb (samt Verlauf, Material, Feibeitsblättern), nicht während der Live-Präsentation; zurück mit Code und Inhalt; besetzte Stunde → 409", async () => {
  const c = await base();
  const l = await L.createLesson(c.db, { subject: "evrel", klass: "8-K", title: "Schöpfung", date: "2026-12-14" }, c.now);
  await c.db.prepare("INSERT INTO chat(lesson_id, role, content, created_at) VALUES(?1, 'user', 'Idee: Psalm 104', 1), (?1, 'assistant', 'Gern.', 2)").bind(l.id).run();
  await F.insertTextMaterial(c.db, l.id, "student", "Psalm 104", "Lobe den Herrn, meine Seele …", null, c.now);
  const fid = await upload(c, l.id, "Bild.pdf");
  await L.linkSheet(c.db, l.id, "K7QM4X", "Schöpfungsberichte", c.now);
  const busy = await base({ liveActive: true });
  const lb = await L.createLesson(busy.db, { subject: "evrel", klass: "8-K", title: "Live", date: "2026-12-09" }, busy.now);
  const lr = await tool(busy, "delete_lesson", { lesson_id: lb.id });
  assert.equal(lr.isError, true); assert.match(lr.text, /läuft gerade die Live-Präsentation/);
  const chats = await count(c, "SELECT COUNT(*) AS n FROM chat WHERE lesson_id=?1", l.id);
  assert.ok(chats >= 2);
  const d = await tool(c, "delete_lesson", { lesson_id: l.id });
  assert.equal(d.isError, false, d.text);
  assert.match(d.text, /^Sitzung „Schöpfung“ – Evangelische Religion 8-K, 14\.12\.2026 \(mit 2 Materialien, Planungsverlauf und einem Feibeitsblatt\) liegt jetzt im Papierkorb/);
  for (const t of ["lessons WHERE id", "files WHERE lesson_id", "chat WHERE lesson_id", "fb_sheets WHERE lesson_id"])
    assert.equal(await count(c, "SELECT COUNT(*) AS n FROM " + t + "=?1", l.id), 0, t);
  assert.ok(c.env.FILES.m.has(F.fileKey(l.id, fid)));
  const t = await c.db.prepare("SELECT * FROM trash").first();
  assert.deepEqual(JSON.parse(t.lesson_ids), [l.id]);
  // Wiederherstellen
  const r = await tool(c, "restore_from_trash", { eintrag_id: t.id });
  assert.equal(r.isError, false, r.text);
  const back = await c.db.prepare("SELECT * FROM lessons WHERE id=?1").bind(l.id).first();
  assert.equal(back.code, l.code); assert.equal(back.title, "Schöpfung");
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM chat WHERE lesson_id=?1", l.id), chats);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM files WHERE lesson_id=?1", l.id), 2);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM slides WHERE file_id=?1", fid), 2);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM fb_sheets WHERE lesson_id=?1", l.id), 1);
  // Material in einer Sitzung, die selbst im Papierkorb liegt: erst die Sitzung
  const m = await tool(c, "delete_material", { lesson_id: l.id, file_id: fid });
  const ml = await tool(c, "delete_lesson", { lesson_id: l.id });
  assert.equal(ml.isError, false);
  const rm = await tool(c, "restore_from_trash", { eintrag_id: m.data.eintrag_id });
  assert.equal(rm.isError, true); assert.match(rm.text, /Die Sitzung „Schöpfung“ liegt ebenfalls im Papierkorb – bitte zuerst die Sitzung wiederherstellen/);
});

test("Sitzung einer Einheit: Stunde bleibt; ist sie inzwischen neu besetzt, lässt sich die alte nicht zurückholen", async () => {
  const c = await base();
  await c.db.prepare("INSERT INTO units(id, subject, klass, title, rows, created_at, updated_at) VALUES('a1a1a1a1a1a1a1a1', 'powi', '7B', 'Kinderrechte', ?1, 1, 1)")
    .bind(JSON.stringify([{ uid: "r1", date: "2026-12-15", minutes: 45, stundenfrage: "Welche Rechte?" }])).run();
  await L.createLessonsBulk(c.db, { subject: "powi", klass: "7B", topic: "Kinderrechte", unitId: "a1a1a1a1a1a1a1a1" }, [{ title: "Welche Rechte?", date: "2026-12-15", durationMin: 45, unitRow: "r1" }], c.now);
  const lid = await rowLesson(c, "a1a1a1a1a1a1a1a1", "r1");
  const d = await tool(c, "delete_lesson", { lesson_id: lid });
  assert.match(d.text, /Ihre Stunde in der Unterrichtseinheit bleibt ohne Sitzung stehen\./);
  await L.createLessonsBulk(c.db, { subject: "powi", klass: "7B", topic: "Kinderrechte", unitId: "a1a1a1a1a1a1a1a1" }, [{ title: "Neu", date: "2026-12-15", durationMin: 45, unitRow: "r1" }], c.now);
  const r = await tool(c, "restore_from_trash", { eintrag_id: d.data.eintrag_id });
  assert.equal(r.isError, true); assert.match(r.text, /Zur Stunde 1 der Einheit „Kinderrechte“ gibt es inzwischen die Sitzung „Neu“/);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM trash"), 1, "bleibt im Papierkorb");
});

test("Einheit: mit Sitzungen nur mit mit_sitzungen; alles zusammen zurück; Material daraus erst nach der Einheit", async () => {
  const c = await base();
  await c.db.prepare("INSERT INTO units(id, subject, klass, title, rows, created_at, updated_at) VALUES('a2a2a2a2a2a2a2a2', 'ethik', 'EA', 'Gerechtigkeit', ?1, 1, 1)")
    .bind(JSON.stringify([{ uid: "a", date: "2026-12-16" }, { uid: "b", date: "2026-12-17" }])).run();
  await L.createLessonsBulk(c.db, { subject: "ethik", klass: "EA", topic: "Gerechtigkeit", unitId: "a2a2a2a2a2a2a2a2" },
    [{ title: "Rawls", date: "2026-12-16", durationMin: 90, unitRow: "a" }, { title: "Nozick", date: "2026-12-17", durationMin: 90, unitRow: "b" }], c.now);
  const ids = [await rowLesson(c, "a2a2a2a2a2a2a2a2", "a"), await rowLesson(c, "a2a2a2a2a2a2a2a2", "b")];
  const fid = await upload(c, ids[0], "Schleier.pdf");
  const no = await tool(c, "delete_unit", { unit_id: "a2a2a2a2a2a2a2a2" });
  assert.equal(no.isError, true); assert.match(no.text, /Zu dieser Einheit gibt es 2 Sitzungen\. Sie gehen nur mit, wenn die Lehrkraft das ausdrücklich möchte – dann mit mit_sitzungen: true/);
  const m = await tool(c, "delete_material", { lesson_id: ids[0], file_id: fid });
  const d = await tool(c, "delete_unit", { unit_id: "a2a2a2a2a2a2a2a2", mit_sitzungen: true });
  assert.equal(d.isError, false, d.text);
  assert.match(d.text, /^Unterrichtseinheit „Gerechtigkeit“ – Ethik EA \(samt 2 Sitzungen\) liegt jetzt im Papierkorb/);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM units"), 0);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM lessons"), 0);
  // Material gehört zu einer Sitzung der Einheit im Papierkorb
  const rm = await tool(c, "restore_from_trash", { eintrag_id: m.data.eintrag_id });
  assert.match(rm.text, /Einheit „Gerechtigkeit“, die ebenfalls im Papierkorb liegt – bitte zuerst die Einheit wiederherstellen/);
  // Abgelaufenes geht beim Löschen nicht mit: die Einträge zu Sitzungen im Papierkorb sind keine Waisen
  await TR.purgeTrash(c);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM trash"), 2);
  const r = await call(c, TR.routeTrashRestore, "POST", "/x", {}, d.data.eintrag_id);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.target, { unitId: "a2a2a2a2a2a2a2a2", subject: "ethik", klass: "EA" });
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM lessons WHERE unit_id='a2a2a2a2a2a2a2a2'"), 2);
  assert.equal((await tool(c, "restore_from_trash", { eintrag_id: m.data.eintrag_id })).isError, false);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM files WHERE id=?1", fid), 1);
});

test("Endgültig: nach 30 Tagen (Dateien, Live-Zustand, Schnappschuss weg), einzeln, ganz leeren; die Lehrkraft löscht eine Sitzung → Einträge dazu gehen mit", async () => {
  const c = await base();
  const l = await L.createLesson(c.db, { subject: "powi", klass: "10D", title: "EU", date: "2026-12-18" }, c.now);
  const fid = await upload(c, l.id, "EU.pdf");
  const d = await tool(c, "delete_lesson", { lesson_id: l.id });
  const id = d.data.eintrag_id;
  // innerhalb der Frist bleibt alles
  c.now = NOW + 29 * 86400e3; await TR.purgeTrash(c);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM trash"), 1);
  live.calls.length = 0;
  c.now = NOW + 30 * 86400e3 + 1;
  await relogin(c);
  const list = await call(c, TR.routeTrashList, "GET", "/api/teacher/trash");
  assert.equal(list.data.items.length, 0, "beim Öffnen des Papierkorbs endgültig gelöscht");
  assert.ok(![...c.env.FILES.m.keys()].some((k) => k.startsWith("l/" + l.id + "/")), "Dateien der Sitzung weg");
  assert.ok(!c.env.FILES.m.has(TR.trashSnapKey(id)));
  assert.ok(live.calls.some((u) => /reset/.test(u)), "Live-Zustand zurückgesetzt");
  void fid;
  // einzeln und alles
  c.now = NOW; await relogin(c);
  const a = await L.createLesson(c.db, { subject: "powi", klass: "10D", title: "A", date: "2026-12-18" }, c.now);
  const b = await L.createLesson(c.db, { subject: "powi", klass: "10D", title: "B", date: "2026-12-18" }, c.now);
  const fa = await upload(c, a.id, "A.pdf");
  const ta = await tool(c, "delete_material", { lesson_id: a.id, file_id: fa });
  await tool(c, "delete_lesson", { lesson_id: b.id });
  const one = await call(c, TR.routeTrashDelete, "DELETE", "/x", undefined, ta.data.eintrag_id);
  assert.deepEqual(one.data, { ok: true, pending: 0 });
  assert.ok(!c.env.FILES.m.has(F.fileKey(a.id, fa)), "Datei des Materials weg");
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM trash"), 1);
  const all = await call(c, TR.routeTrashEmpty, "DELETE", "/x");
  assert.deepEqual(all.data, { ok: true, pending: 0 });
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM trash"), 0);
  // die Lehrkraft löscht eine Sitzung selbst: Einträge dazu sind nicht mehr wiederherstellbar
  const x = await L.createLesson(c.db, { subject: "powi", klass: "10D", title: "X", date: "2026-12-18" }, c.now);
  const fx = await upload(c, x.id, "X.pdf");
  const tx = await tool(c, "delete_material", { lesson_id: x.id, file_id: fx });
  await call(c, L.routeLessonDelete, "DELETE", "/x", undefined, x.id);
  assert.equal(await count(c, "SELECT COUNT(*) AS n FROM trash"), 0);
  assert.ok(!c.env.FILES.m.has(TR.trashSnapKey(tx.data.eintrag_id)));
});

test("Speicher, Aufräumen und Zurücksetzen kennen den Papierkorb", () => {
  const files = readFileSync(new URL("../../worker/files.js", import.meta.url), "utf8");
  assert.match(files, /\(SELECT COALESCE\(SUM\(bytes\),0\) FROM trash\)/);
  const reset = readFileSync(new URL("../../worker/reset.js", import.meta.url), "utf8");
  assert.match(reset, /DELETE FROM trash/);
  assert.match(reset, /FROM trash t, json_each\(t\.lesson_ids\)/, "Dateien von Sitzungen im Papierkorb gehen beim Zurücksetzen mit");
  const index = readFileSync(new URL("../../worker/index.js", import.meta.url), "utf8");
  assert.match(index, /TR\.purgeTrash\(c, \{ budget: 8 \}\)/);
  assert.match(index, /\["GET", "\/api\/teacher\/trash", TR\.routeTrashList\]/);
});

test("trashlib: Bezeichnungen", () => {
  assert.equal(TL.TRASH_DAYS, 30);
  assert.equal(TR.TRASH_DAYS, 30);
  assert.equal(TL.trashDetails({ kind: "lesson", info: { materials: 1, chat: 3, sheets: 2 } }), "mit einem Material, Planungsverlauf und 2 Feibeitsblättern");
  assert.equal(TL.trashDetails({ kind: "unit", info: { lessons: 0 } }), "ohne Sitzungen");
  assert.equal(TL.trashWhere({ kind: "lesson", place: { subject: "gs", klass: "gs12345678", date: "2026-12-01", cancelled: true } }, () => "Reli 2a"), "Reli 2a, 01.12.2026 – Ausfall");
  assert.equal(TL.trashLine({ kind: "material", title: "AB", place: { subject: "ethik", klass: "Q1-GK", lessonTitle: "Kant" }, info: { cards: true } }),
    "Material „AB“ – Sitzung „Kant“ (Ethik Q1-GK) (Bildkarten)");
});
