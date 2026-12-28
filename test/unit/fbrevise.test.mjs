// Nachtrag 67 (Wunsch der Lehrkraft vom 03.12.2026): Checkliste und Musterlösungen eines bestehenden Feibeitsblatts mit Claude schreiben – Schnappschuss aus dem
// Feibeitsblatt (public/fbrevise-lib.js), Überarbeitungen in Unterricks (worker/fbrevise.js, Tabelle fb_revisions), Connector-Werkzeuge get_/save_feibeitsblatt_revision,
// Übertragen ins Feibeitsblatt mit by: "claude" (fbclient.js), Vorschläge für die Checkliste statt Auftrag an die KI (fbSuggestions). Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const R = await import("../../public/fbrevise-lib.js");
const S = await import("../../public/shared.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const { routeMcp } = await import("../../worker/mcp.js");
const RV = await import("../../worker/fbrevise.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting, cleanupStatements } = await import("../../worker/db.js");
const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");

/* ---------- ein Blatt, wie es die Lehrkraft-Schnittstelle des Feibeitsblatts liefert ---------- */
const SHEET = { code: "K7QM4X", title: "Wahlen in Deutschland", tasks: [
  { text: "Nenne zwei Wahlrechtsgrundsätze.", textFmt: [], material: [[{ t: "Art. 38 GG – " }, { t: "bpb", h: "https://www.bpb.de/x" }], [{ t: "https://x.de/y", h: "https://x.de/y" }]],
    solution: "- Grundsätze aus Art. 38 GG\n- mit Erklärung", answer: { type: "text" }, before: [{ title: "Worum es geht", body: [[{ t: "Lies " }, { t: "M1", f: "b" }, { t: "." }]], color: "blue" }] },
  { text: "Fülle die Tabelle.", textFmt: [[{ t: "Fülle die " }, { t: "Tabelle", f: "b" }, { t: "." }]], solution: "", answer: { type: "table", columns: ["Grundsatz", "Bedeutung"], rows: 3, cells: [["allgemein", ""], ["", ""]] } },
  { text: "Ergänze.", solution: "", answer: { type: "gap", mode: "free", parts: ["Wählen darf man ab ", " Jahren."], gaps: [{ a: "18", alts: ["achtzehn"] }] } },
  { text: "Ordne zu.", solution: "wird nie übernommen", answer: { type: "map", map: "world", items: [] } },
  { text: "Gestalte ein Plakat.", solution: "Plakat mit Überschrift", answer: { type: "photo" }, after: [{ title: "Geschafft", body: [[{ t: "Gib ab." }]] }] }] };
const CK = { draft: null, final: { v: 1, ai: true, by: "claude", grade: 8, tasks: [{ n: 1, points: ["Du nennst allgemein und geheim."] }, { n: 3, points: ["fällt weg (Lückentext)"] }] } };
const SOL = { draft: { v: 1, ai: true, tasks: [] }, final: { v: 1, ai: false, tasks: [{ n: 1, text: "Allgemein und geheim." }, { n: 4, text: "weg" }], sachlage: "Wahlen …", terms: [{ t: "Wahlrecht", d: "Das Recht, zu wählen." }] } };
const ID = "0123456789abcdef";

test("Schnappschuss: Aufgaben, Material als Text (Links mit Adresse), Vorschläge, Tabelle, Lückentext mit Lösungen, Infokästen, bisheriger Stand mit Herkunft", () => {
  const d = R.revSnapshot(SHEET, CK, SOL);
  assert.equal(d.code, "K7QM4X"); assert.equal(d.title, "Wahlen in Deutschland"); assert.equal(d.grade, 8, "Jahrgangsstufe aus der bestätigten Checkliste"); assert.equal(d.wish, "");
  assert.deepEqual(d.tasks.map((t) => t.type), ["text", "table", "gap", "map", "photo"]);
  // seit Nachtrag 72: Aufgabenstellung, Material und Infokästen mit **fett** und [Linktext](Adresse), feste Kennungen (ältere Blätter ohne: n1 …), Farbe der Infokästen
  assert.deepEqual(d.tasks[0], { n: 1, tid: "n1", type: "text", text: "Nenne zwei Wahlrechtsgrundsätze.", material: "Art. 38 GG – [bpb](https://www.bpb.de/x)\nhttps://x.de/y",
    sugg: "- Grundsätze aus Art. 38 GG\n- mit Erklärung", before: [{ title: "Worum es geht", text: "Lies **M1**.", color: "blue" }] });
  assert.deepEqual(d.tasks[1], { n: 2, tid: "n2", type: "table", text: "Fülle die **Tabelle**.", material: "", sugg: "", columns: ["Grundsatz", "Bedeutung"], rows: 3, cells: [["allgemein", ""], ["", ""]] }, "formatierte Aufgabenstellung mit fett");
  assert.deepEqual([d.mode, d.sv, d.subs], ["check", null, 0], "Art, Stand und Abgaben (aus der Lehrkraft-Schnittstelle)");
  assert.equal(d.tasks[2].gap, "Wählen darf man ab [18|achtzehn] Jahren.");
  assert.equal(d.tasks[3].sugg, "", "Weltkarte ohne Vorschläge");
  assert.deepEqual(d.after, [{ title: "Geschafft", text: "Gib ab." }], "Infokasten nach der letzten Aufgabe");
  assert.deepEqual(d.current.checklist, [{ n: 1, points: ["Du nennst allgemein und geheim."] }, { n: 2, points: [] }, { n: 3, points: [] }, { n: 4, points: [] }, { n: 5, points: [] }], "Lückentext ohne Punkte");
  assert.equal(d.current.ckBy, "claude");
  assert.deepEqual(d.current.solution.tasks.map((t) => t.text), ["Allgemein und geheim.", "", "", "", ""], "Weltkarte ohne Musterlösung");
  assert.equal(d.current.solBy, "teacher", "ohne ai: von der Lehrkraft");
  assert.deepEqual([d.current.solution.sachlage, d.current.solution.terms], ["Wahlen …", [{ t: "Wahlrecht", d: "Das Recht, zu wählen." }]]);
  // ohne bestätigte Fassungen; die Jahrgangsstufe der Lerngruppe geht vor; ein Vorschlag der KI des Feibeitsblatts heißt „ai“
  const d2 = R.revSnapshot(SHEET, { draft: { grade: 10 }, final: null }, null, 11);
  assert.deepEqual([d2.grade, d2.current.checklist, d2.current.ckBy, d2.current.solution, d2.current.solBy], [11, null, "", null, ""]);
  assert.equal(R.revSnapshot(SHEET, { draft: { grade: 10 }, final: null }, null).grade, 10, "sonst aus dem Entwurf");
  assert.equal(R.revSnapshot(SHEET, { final: { ai: true, tasks: [] } }, null).current.ckBy, "ai");
  assert.equal(R.revSnapshot({ ...SHEET, code: "nope" }, null, null), null);
});

test("Schnappschuss (fremde Daten): bereinigt, gekappt, ungültig → null", () => {
  assert.equal(R.cleanRevisionData(null), null); assert.equal(R.cleanRevisionData({ code: "K7QM4X", tasks: [] }), null); assert.equal(R.cleanRevisionData({ code: "123456", tasks: [{}] }), null);
  const many = R.cleanRevisionData({ code: "k7q-m4x", title: "", grade: 99, wish: "  Bitte strenger.\u0000 ", tasks: Array.from({ length: 35 }, (_, i) => ({ type: i ? "quatsch" : "map", text: "x".repeat(13000), sugg: "s",
    before: [{ title: "T", text: "" }, { title: "", text: "" }, { title: "a\nb", text: "y" }] })), after: [{ title: "Ende" }],
    current: { checklist: [{ n: 1, points: ["weg"] }, { n: 2, points: ["Du nennst A.", "du nennst a."] }], ckBy: "hacker", solution: { tasks: "x", sachlage: 5, terms: null }, solBy: "claude" } });
  assert.equal(many.code, "K7QM4X"); assert.equal(many.title, "Feibeitsblatt"); assert.equal(many.grade, null); assert.equal(many.wish, "Bitte strenger.");
  assert.equal(many.tasks.length, R.REV.tasks);
  assert.deepEqual([many.tasks[0].type, many.tasks[0].sugg, many.tasks[1].type, many.tasks[1].text.length], ["map", "", "text", R.REV.text]);
  assert.equal(many.tasks.reduce((x, t) => x + (t.before || []).length, 0), R.REV.boxes, "höchstens 20 Infokästen");
  assert.equal(many.tasks[0].before[1].title, "a b", "Titel einzeilig");
  assert.equal(many.after, undefined, "kein Platz mehr für Infokästen am Ende");
  assert.deepEqual(many.current.checklist.slice(0, 2), [{ n: 1, points: [] }, { n: 2, points: ["Du nennst A."] }], "Weltkarte ohne, Doppeltes einmal");
  assert.deepEqual([many.current.ckBy, many.current.solBy, many.current.solution.sachlage, many.current.solution.terms], ["", "claude", "", []]);
});

test("Text für Claude: Lerngruppe, Wunsch, Aufgaben mit Material und Vorschlägen, bisheriger Stand mit Herkunft, Regeln für KONKRETE Punkte, Pflicht-Aufgaben", () => {
  const d = { ...R.revSnapshot(SHEET, CK, SOL), wish: "Bitte die Punkte strenger." };
  const t = R.revText(ID, d);
  for (const s of ["# Feibeitsblatt „Wahlen in Deutschland“ (Code K7Q-M4X) – Überarbeitung " + ID, "Lerngruppe: Jahrgangsstufe 8", "Wunsch der Lehrkraft: \n<<<\nBitte die Punkte strenger.\n>>>",
    "## Infokasten vor Aufgabe 1: Worum es geht\nLies **M1**.", "## Aufgabe 1 (Textfeld)\nAufgabenstellung:\n<<<\nNenne zwei Wahlrechtsgrundsätze.\n>>>", "Material:\n<<<\nArt. 38 GG – [bpb](https://www.bpb.de/x)",
    "Vorschläge der Lehrkraft für die Checkliste (alle übernehmen, konkret machen, ergänzen):\n<<<\n- Grundsätze aus Art. 38 GG", "Bisher bestätigte Checkliste (aus einem Vorschlag von Claude):\n1. Du nennst allgemein und geheim.",
    "Bisherige Musterlösung (von der Lehrkraft):\n<<<\nAllgemein und geheim.\n>>>", "## Aufgabe 2 (Tabelle)", "Antwort als Tabelle mit den Spalten: Grundsatz | Bedeutung", "allgemein | (offen)\n(offen) | (offen)",
    "Vorschläge der Lehrkraft für die Checkliste: keine – leite die Punkte aus Aufgabenstellung und Material ab.", "Lückentext (Lösungen in eckigen Klammern) – keine Checkliste und keine Musterlösung:\n<<<\nWählen darf man ab [18|achtzehn] Jahren.",
    "Weltkarten-Zuordnung – keine Checkliste und keine Musterlösung.", "## Aufgabe 5 (Foto oder Zeichnung)", "## Infokasten nach der letzten Aufgabe: Geschafft", "## Bisheriger Lösungsteil des Blattes (von der Lehrkraft)",
    "- Wahlrecht: Das Recht, zu wählen.", R.REV_RULES, "Pflicht: eine Checkliste zu den Aufgaben 1 und 2.", "Zu Aufgabe 5 (Foto oder Zeichnung) sind Checkliste und Musterlösung möglich.",
    "save_feibeitsblatt_revision (revision_id \"" + ID + "\")"]) assert.ok(t.includes(s), s);
  assert.ok(!t.includes("wird nie übernommen") && !t.includes("Hinweis: Zu dieser Überarbeitung ist schon ein Vorschlag gespeichert"));
  assert.ok(R.revText(ID, d, "proposed").includes("Hinweis: Zu dieser Überarbeitung ist schon ein Vorschlag gespeichert"));
  for (const s of ["KONKRET", "statt „Du nennst zwei Folgen.“", "Übernimm alle Vorschläge der Lehrkraft", "Lückentext und Weltkarte bekommen keine Checkliste", "altersgemäß"]) assert.ok(R.REV_RULES.includes(s), s);
  const g = R.revText(ID, { ...d, grade: null, wish: "" });
  assert.ok(g.includes("Lerngruppe: Jahrgangsstufe nicht angegeben") && g.includes("Wunsch der Lehrkraft: keiner"));
  assert.deepEqual([11, 12, 13, 7, 0].map(R.revGradeLabel), ["Jahrgangsstufe 11 (Einführungsphase)", "Jahrgangsstufe 12 (Q1/Q2)", "Jahrgangsstufe 13 (Q3/Q4)", "Jahrgangsstufe 7", ""]);
  // Prompt für claude.ai: kurz, mit beiden Werkzeugen und der Kennung
  const p = R.revPrompt(ID, d);
  assert.ok(p.startsWith("Checkliste und Musterlösungen für mein Feibeitsblatt „Wahlen in Deutschland“ (K7Q-M4X)\n"));
  for (const s of ["get_feibeitsblatt_revision des Connectors „Unterricks“ (revision_id: \"" + ID + "\")", "save_feibeitsblatt_revision (revision_id: \"" + ID + "\")", "konkret, mit den erwarteten Inhalten",
    "Mein Wunsch dazu steht ebenfalls dort.", "erst dann gilt es im Feibeitsblatt"]) assert.ok(p.includes(s), s);
  assert.ok(!R.revPrompt(ID, { ...d, wish: "" }).includes("Mein Wunsch"));
});

test("Ergebnis von Claude: geprüft gegen das Blatt – Pflicht-Checklisten, Grenzen, Lückentext/Weltkarte weggelassen, Hinweise auf Fehlendes und allgemeine Punkte", () => {
  const d = R.revSnapshot(SHEET, CK, SOL);
  const ok = { aufgaben: [{ nr: 1, checkliste: ["Du nennst die allgemeine Wahl.", "Du nennst die geheime Wahl."], musterloesung: "Allgemein: alle dürfen wählen. Geheim: niemand sieht es." },
    { nr: 2, checkliste: ["Du erklärst „allgemein“: alle Deutschen ab 18 dürfen wählen."], musterloesung: "allgemein | alle ab 18" }, { nr: 3, checkliste: ["x"] }, { nr: 5, checkliste: ["Das Plakat zeigt die Grundsätze allgemein, frei und geheim."] }],
    sachlage: "Bundestagswahlen …", fachbegriffe: [{ begriff: "Wahlrecht", erklaerung: "Das Recht, zu wählen." }] };
  const r = R.revResult(ok, d);
  assert.deepEqual(r.result.tasks, [{ n: 1, points: ["Du nennst die allgemeine Wahl.", "Du nennst die geheime Wahl."], text: "Allgemein: alle dürfen wählen. Geheim: niemand sieht es." },
    { n: 2, points: ["Du erklärst „allgemein“: alle Deutschen ab 18 dürfen wählen."], text: "allgemein | alle ab 18" }, { n: 3, points: [], text: "" }, { n: 4, points: [], text: "" },
    { n: 5, points: ["Das Plakat zeigt die Grundsätze allgemein, frei und geheim."], text: "" }]);
  assert.deepEqual([r.result.sachlage, r.result.terms], ["Bundestagswahlen …", [{ t: "Wahlrecht", d: "Das Recht, zu wählen." }]]);
  assert.deepEqual(r.notes, ["Zu Aufgabe 3 (Lückentext bzw. Weltkarte) gibt es keine Checkliste und keine Musterlösung – das habe ich weggelassen.", "Zu Aufgabe 5 fehlt noch eine Musterlösung."]);
  // Fehler: Nummer, doppelt, fehlende Checkliste (Text/Tabelle), zu lang
  assert.match(R.revResult({ aufgaben: [{ nr: 6 }] }, d).error, /^Aufgabe 6: Das Blatt hat 5 Aufgaben – nr muss zwischen 1 und 5 liegen\.$/);
  assert.match(R.revResult({ aufgaben: [{ nr: 1, checkliste: ["a"] }, { nr: 1, checkliste: ["b"] }] }, d).error, /Aufgabe 1 steht zweimal/);
  assert.equal(R.revResult({ aufgaben: [{ nr: 1, checkliste: ["Du nennst A."] }] }, d).error, "Aufgabe 2: Die Checkliste fehlt – zu jeder Text- und Tabellenaufgabe gehören 1 bis 6 konkrete Punkte (ohne sie gibt es dort kein KI-Feedback).");
  assert.match(R.revResult({ ...ok, aufgaben: [{ nr: 1, checkliste: ["x".repeat(161)] }, ok.aufgaben[1]] }, d).error, /^Aufgabe 1: Punkt 1 der Checkliste ist zu lang/);
  assert.match(R.revResult({ ...ok, sachlage: "s".repeat(3001) }, d).error, /Sachlage sind zu lang/);
  // allgemeine Punkte: nur ein Hinweis (gespeichert wird trotzdem), fehlende Sachlage
  const vague = R.revResult({ aufgaben: [{ nr: 1, checkliste: ["Du nennst zwei Grundsätze.", "Du beantwortest die Frage vollständig."] }, { nr: 2, checkliste: ["Du nennst ein Beispiel."] }] }, d);
  assert.ok(vague.result && vague.notes.some((x) => x.startsWith("Diese Punkte klingen allgemein: „Du nennst zwei Grundsätze.“ (Aufgabe 1), „Du beantwortest die Frage vollständig.“ (Aufgabe 1), „Du nennst ein Beispiel.“ (Aufgabe 2)")));
  assert.ok(vague.notes.includes("Die Informationen zur Sachlage fehlen noch.") && vague.notes.includes("Zu den Aufgaben 1, 2 und 5 fehlt noch eine Musterlösung."));
  for (const p of ["Du nennst den Anstieg der Mieten als Folge.", "Du nennst die Gewaltenteilung als Schutz vor Machtmissbrauch.", "Du begründest dein Urteil mit dem Wahlalter 16."]) assert.equal(R.revVague(p), false, p);
  for (const p of ["Du nennst drei Ursachen.", "Du schreibst ausführlich.", "Du antwortest in eigenen Worten.", "Du nennst mehrere Argumente", "Du nennst eine Folge.", "Das Plakat zeigt fünf Grundsätze."]) assert.equal(R.revVague(p), true, p);
  // gespeichertes Ergebnis: passend zum Schnappschuss
  assert.deepEqual(R.cleanRevisionResult({ ...r.result, at: 5, tasks: [...r.result.tasks, { n: 9, points: ["weg"] }] }, d), { ...r.result, at: 5 });
  assert.equal(R.cleanRevisionResult({ tasks: "x" }, d), null);
});

/* ---------- Server: Routen und Connector ---------- */
const TT = "lehrkraft-token-ueberarbeitung";
async function setup() {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" }), db = c.db.raw;
  c.now = Date.UTC(2026, 11, 3, 9, 0); c.waitUntil = () => {};
  db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?, 'd', ?, ?, ?)").run(await sha256Hex(TT), c.now, c.now + 3600e3, c.now);
  db.prepare("INSERT INTO lessons(id, subject, klass, title, duration_min, lesson_date, start_time, code, student_ai, created_at, updated_at) VALUES(?, 'powi', '8B', 'Wahlen', 90, '2026-12-03', '08:00', 'L7QM4X', 0, 1, 1)").run("a".repeat(16));
  db.prepare("INSERT INTO fb_sheets(lesson_id, code, title, created_at) VALUES(?, 'K7QM4X', 'Wahlen (Sitzung)', 1)").run("a".repeat(16));
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  return c;
}
const req = (c, path, method = "GET", body, token = TT) => ({ ...c, request: new Request("https://x" + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body) }) });
const run = async (fn) => { try { const r = await fn(); return { status: r.status, data: await r.json() }; } catch (e) { if (!e.status) throw e; return { status: e.status, error: e.message }; } };
async function mcp(c, method, params) {
  const r = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: r, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent }; };

test("Routen: Überarbeitung anlegen (nur angemeldet, geprüfter Schnappschuss), nach Code finden (mit Lerngruppe der Sitzung), erledigt, verwerfen", async () => {
  const c = await setup(), snap = R.revSnapshot(SHEET, CK, SOL);
  assert.equal((await run(() => RV.routeRevisionCreate(req(c, "/api/teacher/fb-revisions", "POST", { data: snap }, "")))).status, 401);
  assert.equal((await run(() => RV.routeRevisionCreate(req(c, "/api/teacher/fb-revisions", "POST", { data: { code: "K7QM4X", tasks: [] } })))).status, 400);
  const cr = await run(() => RV.routeRevisionCreate(req(c, "/api/teacher/fb-revisions", "POST", { data: { ...snap, wish: "Strenger, bitte." } })));
  assert.equal(cr.status, 200);
  const rev = cr.data.revision;
  assert.ok(R.isRevId(rev.id));
  assert.deepEqual([rev.code, rev.status, rev.result, rev.data.wish, rev.data.tasks.length, rev.createdAt], ["K7QM4X", "open", null, "Strenger, bitte.", 5, c.now]);
  assert.deepEqual(rev.data, R.cleanRevisionData({ ...snap, wish: "Strenger, bitte." }));
  // nach Code (wie im Link des Feibeitsblatts: K7Q-M4X) – mit Lerngruppe und Titel der verknüpften Sitzung
  const fc = await run(() => RV.routeRevisionForCode(req(c, "/api/teacher/fb-revisions/code/K7Q-M4X"), "K7Q-M4X"));
  assert.deepEqual([fc.data.revision.id, fc.data.klass, fc.data.grade, fc.data.title], [rev.id, "8B", 8, "Wahlen (Sitzung)"]);
  const other = await run(() => RV.routeRevisionForCode(req(c, "/api/teacher/fb-revisions/code/A2B3C4"), "A2B3C4"));
  assert.deepEqual([other.data.revision, other.data.klass, other.data.grade], [null, null, null]);
  assert.equal((await run(() => RV.routeRevisionForCode(req(c, "/api/teacher/fb-revisions/code/xx"), "xx"))).status, 400);
  assert.equal((await run(() => RV.routeRevisionGet(req(c, "/api/teacher/fb-revisions/" + "f".repeat(16)), "f".repeat(16)))).status, 404);
  assert.equal((await run(() => RV.routeRevisionGet(req(c, "/api/teacher/fb-revisions/" + rev.id, "GET", undefined, "falsch"), rev.id))).status, 401);
  // erledigt → nicht mehr „offen“; unbekannt → 404; verwerfen löscht
  assert.equal((await run(() => RV.routeRevisionDone(req(c, "/x", "POST"), "f".repeat(16)))).status, 404);
  assert.equal((await run(() => RV.routeRevisionDone(req(c, "/x", "POST"), rev.id))).status, 200);
  assert.equal((await run(() => RV.routeRevisionGet(req(c, "/x"), rev.id))).data.revision.status, "done");
  assert.equal((await run(() => RV.routeRevisionForCode(req(c, "/x"), "K7QM4X"))).data.revision, null);
  assert.equal((await run(() => RV.routeRevisionDelete(req(c, "/x", "DELETE"), rev.id))).status, 200);
  assert.equal((await run(() => RV.routeRevisionGet(req(c, "/x"), rev.id))).status, 404);
  // Routen im Worker, Zurücksetzen und Aufräumen nach 30 Tagen
  const ix = src("worker/index.js");
  for (const s of ['["POST", "/api/teacher/fb-revisions", RV.routeRevisionCreate]', '["GET", "/api/teacher/fb-revisions/code/([A-Za-z0-9%-]{1,20})", RV.routeRevisionForCode]',
    '["DELETE", "/api/teacher/fb-revisions/" + ID, RV.routeRevisionDelete]']) assert.ok(ix.includes(s), s);
  assert.ok(src("worker/reset.js").includes('db.prepare("DELETE FROM fb_revisions")'));
  const db = c.db.raw;
  db.prepare("INSERT INTO fb_revisions(id, code, data, status, created_at, updated_at) VALUES('1111111111111111', 'K7QM4X', '{}', 'open', 1, ?)").run(c.now - 31 * 86400e3);
  db.prepare("INSERT INTO fb_revisions(id, code, data, status, created_at, updated_at) VALUES('2222222222222222', 'K7QM4X', '{}', 'open', 1, ?)").run(c.now - 29 * 86400e3);
  await c.db.batch(cleanupStatements(c.db, c.now));
  assert.deepEqual(db.prepare("SELECT id FROM fb_revisions ORDER BY id").all().map((x) => x.id), ["2222222222222222"]);
});

test("Connector: get_feibeitsblatt_revision liefert das Blatt mit den Regeln, save_feibeitsblatt_revision prüft und speichert den Vorschlag (nichts im Feibeitsblatt)", async () => {
  const c = await setup();
  const tools = (await mcp(c, "tools/list", {})).tools;
  const g = tools.find((t) => t.name === "get_feibeitsblatt_revision"), sv = tools.find((t) => t.name === "save_feibeitsblatt_revision");
  assert.ok(g.annotations.readOnlyHint === true && sv.annotations.readOnlyHint === false);
  assert.equal(g.inputSchema.properties.revision_id.pattern, "^[a-f0-9]{16}$");
  const props = sv.inputSchema.properties;
  assert.deepEqual(Object.keys(props.aufgaben.items.properties).sort(), ["checkliste", "musterloesung", "nr"]);
  assert.ok(sv.description.includes("Die Lehrkraft prüft ihn in Unterricks"));
  const { data } = await run(() => RV.routeRevisionCreate(req(c, "/x", "POST", { data: R.revSnapshot(SHEET, CK, SOL) })));
  const id = data.revision.id;
  const bad = await tool(c, "get_feibeitsblatt_revision", { revision_id: "f".repeat(16) });
  assert.ok(bad.isError && bad.text.includes("Diese Überarbeitung gibt es nicht (mehr)"));
  const got = await tool(c, "get_feibeitsblatt_revision", { revision_id: id });
  assert.ok(!got.isError && got.text === R.revText(id, data.revision.data, "open"));
  assert.ok(got.data === undefined && got.text.startsWith("# Feibeitsblatt „Wahlen in Deutschland“ (Code K7Q-M4X) – Überarbeitung " + id), "nur Text, Kennung und Code stehen darin");
  // unvollständig → Fehler, nichts gespeichert
  const no = await tool(c, "save_feibeitsblatt_revision", { revision_id: id, aufgaben: [{ nr: 1, checkliste: ["Du nennst A."] }] });
  assert.ok(no.isError && no.text.startsWith("Aufgabe 2: Die Checkliste fehlt"));
  assert.equal((await run(() => RV.routeRevisionGet(req(c, "/x"), id))).data.revision.result, null);
  // vollständig
  const args = { revision_id: id, aufgaben: [{ nr: 1, checkliste: ["Du nennst die allgemeine Wahl."], musterloesung: "Allgemein: alle dürfen wählen." },
    { nr: 2, checkliste: ["Du erklärst „allgemein“: alle ab 18 dürfen wählen."], musterloesung: "allgemein | alle ab 18" }, { nr: 5, checkliste: ["Das Plakat zeigt die Grundsätze."], musterloesung: "Ein Plakat mit …" }],
    sachlage: "Bundestagswahlen …", fachbegriffe: [{ begriff: "Wahlrecht", erklaerung: "Das Recht, zu wählen." }, { begriff: "Wahlgeheimnis", erklaerung: "Niemand sieht, wie du wählst." }] };
  const saved = await tool(c, "save_feibeitsblatt_revision", args);
  assert.ok(!saved.isError);
  assert.equal(saved.text, "Gespeichert: Checkliste zu 3 Aufgaben, Musterlösung zu 3 Aufgaben, Informationen zur Sachlage, 2 Fachbegriffe. Die Lehrkraft prüft alles in Unterricks („Checkliste und " +
    "Musterlösungen mit Claude“) und bestätigt es – erst dann gilt es im Feibeitsblatt.");
  assert.deepEqual(saved.data, { antwort: saved.text, revision_id: id, status: "proposed" });
  const rv = (await run(() => RV.routeRevisionGet(req(c, "/x"), id))).data.revision;
  assert.equal(rv.status, "proposed"); assert.equal(rv.result.at, c.now);
  assert.deepEqual(rv.result.tasks.map((t) => t.points.length), [1, 1, 0, 0, 1]);
  assert.ok((await tool(c, "get_feibeitsblatt_revision", { revision_id: id })).text.includes("Hinweis: Zu dieser Überarbeitung ist schon ein Vorschlag gespeichert"));
  assert.equal((await run(() => RV.routeRevisionForCode(req(c, "/x"), "K7QM4X"))).data.revision.status, "proposed");
  // nach dem Übertragen ins Feibeitsblatt: weder lesen noch speichern
  await run(() => RV.routeRevisionDone(req(c, "/x", "POST"), id));
  const late = await tool(c, "save_feibeitsblatt_revision", args);
  assert.ok(late.isError && late.text.includes("schon ins Feibeitsblatt übertragen"));
  assert.ok((await tool(c, "get_feibeitsblatt_revision", { revision_id: id })).isError);
});

test("Übertragen: Checkliste und Lösungsteil von Claude mit ai und by: \"claude\" – nur mit ai; Vorschläge für die Checkliste statt Auftrag an die KI", async () => {
  const { FbClient } = await import("../../public/fbclient.js");
  const c = new FbClient("https://fb.example/"); c.authKey = "k"; c.priv = {};
  const sent = [], real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } }); };
  try {
    await c.checklistSave("K7QM4X", true, [], 9, "claude");
    await c.checklistSave("K7QM4X", false, [], 9, "claude");
    await c.checklistSave("K7QM4X", true, [], 9, "chat");
    await c.solutionSave("K7QM4X", true, { tasks: [] }, "claude");
    await c.solutionSave("K7QM4X", true, { tasks: [] });
  } finally { globalThis.fetch = real; }
  assert.deepEqual(sent.map((b) => b.by), ["claude", undefined, undefined, "claude", undefined]);
  // „Vorschläge für die Checkliste“: was die Lehrkraft schrieb (ohne den früheren automatischen Absatz), sonst die Punkte der Checkliste; Weltkarte nie
  const age = S.ageExpectation("7B");
  assert.equal(S.fbSuggestions({ solution: "Achte auf A.\n\n" + age, checklist: ["Du nennst A."] }), "Achte auf A.");
  assert.equal(S.fbSuggestions({ solution: age, checklist: ["Du nennst A.", " ", "Du nennst B."] }), "- Du nennst A.\n- Du nennst B.");
  assert.equal(S.fbSuggestions({ solution: "x", answer: { type: "map" } }), "");
  assert.equal(S.fbSuggestions({}), "");
  assert.equal(S.withoutAgeExpectation("Eigener Text.\n\n" + age), "Eigener Text.");
  assert.equal(S.withoutAgeExpectation(age), "");
  // die Seite in Unterricks: Route, Rückkehr nach der Anmeldung, Übertragen mit „claude“, erledigt
  const t = src("public/teacher.js"), p = src("public/fbrevise.js");
  assert.ok(t.includes('(await lazy(import("./fbrevise.js"))).fbRevisePage(m[1], m[2] ? "edit" : "check")'), "Nachtrag 72: …/aendern öffnet die Seite zum Ändern des Blattes");
  for (const s of ['checklistSave(code, true,', 'solutionSave(code, true,', '"claude")', '"/done"', "claudeHandoff(", "revPrompt(", "revSnapshot("]) assert.ok(p.includes(s), s);
  assert.ok(!/\.innerHTML\b|insertAdjacentHTML|outerHTML/.test(p), "nur DOM-APIs");
});
