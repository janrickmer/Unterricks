// Nachtrag 65, Teil 2 (02.12.2026): Phasentexte und PDF „Inhalte dieser Sitzung“ (Gymnasium Jg. 5 bis Q4). Reine Funktionen (public/phasetexts.js, public/phaseanchor.js),
// Prompt „Stunde mit Claude planen“ und Überarbeitung, Connector (save_phasentexte, get_lesson, Erinnerung in save_schulportal_entry), Abgleich auf dem Server
// (worker/contents.js: Zwischenstopp gesetzt/verschoben/entfernt, Ende ohne Zwischenstopp, entprellt, Druck gescheitert, nie zwei Dateien), Schüleransicht (eigenes Feld,
// nie in der Materialliste), Sitzungsdatei, Karte der Lehrkraft (public/contentscard.js) im Browser-Ersatz. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk" });
const S = await import("../../public/shared.js");
const PA = await import("../../public/phaseanchor.js");
const PT = await import("../../public/phasetexts.js");
const P = await import("../../public/planning.js");
const G = await import("../../public/gsplanning.js");
const SL = await import("../../public/selbstlern.js");
const SF = await import("../../public/sessionfile.js");
const IO = await import("../../public/sessionio.js");
const CC = await import("../../public/contentscard.js");
const { ApiError } = await import("../../public/ui.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const ST = await import("../../worker/student.js");
const CT = await import("../../worker/contents.js");
const FI = await import("../../worker/files.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting, COLUMNS } = await import("../../worker/db.js");

const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const STOP = S.STOP_LINE;
// Schulportal-Eintrag: 1) ohne Stichpunkte, 2) und 3) mit, 4) nach „--> Nächste Stunde“
const PORTAL = "**1) TOP 10**\n\n**2) Einstieg**\n- Karikatur ~~Wer hat die Macht?~~ beschreiben\n\n**3) Partnerarbeit**\n- Feibeitsblatt ~~Gewaltenteilung~~ bearbeiten\n- Ergebnisse im Plenum besprechen\n\n--> Nächste Stunde\n\n**4) Diskussion**\n- Ist das Gericht zu mächtig?";
const withStop = (before) => { const ls = PORTAL.split("\n"), i = ls.findIndex((l) => l.startsWith(before)); return S.insertStop(PORTAL, i).text; };
const ARGS = [{ phase: 1, text: "Wir haben kurz besprochen, was heute ansteht." },
  { phase: 2, ueberschrift: "Wer hat die Macht im Staat?", text: "Du hast an einer Karikatur gesehen, dass Macht kontrolliert werden muss.\n\nIn einer Demokratie teilt man die Macht deshalb auf." },
  { phase: 3, text: "Du weißt jetzt: Gesetzgebung, Regierung und Gerichte kontrollieren sich gegenseitig – das heißt Gewaltenteilung." },
  { phase: 4, text: "Wir diskutieren, ob das Bundesverfassungsgericht zu mächtig ist." }];

/* ---------- reine Funktionen ---------- */
test("phaseanchor: Stelle erreicht (vor dem Zwischenstopp), offen, gibt es nicht; abgeschlossene Phasen – Zwischenstopp mitten in einer Phase, vor einer Überschrift, ohne", () => {
  const t = withStop("- Ergebnisse");   // mitten in Phase 3
  assert.deepEqual([PA.anchorState(t, 2, 1), PA.anchorState(t, 3, 0), PA.anchorState(t, 3, 1), PA.anchorState(t, 3, 2), PA.anchorState(t, 4, 0), PA.anchorState(t, 7, 0), PA.anchorState(t, 2, 4)],
    ["reached", "reached", "reached", "open", "open", "stale", "stale"]);
  assert.deepEqual(PA.completePhases(t), [1, 2], "Phase 3 angefangen, nicht abgeschlossen");
  assert.deepEqual(PA.completePhases(withStop("**3)")), [1, 2], "vor der Überschrift: von Phase 3 nichts");
  assert.deepEqual(PA.completePhases(withStop("**2)")), [1], "Phase ohne Stichpunkte ist abgeschlossen, sobald ihre Überschrift davor steht");
  assert.deepEqual(PA.completePhases(withStop("**1)")), [], "Zwischenstopp am Anfang: nichts");
  assert.deepEqual(PA.completePhases(withStop("--> Nächste")), [1, 2, 3]);
  assert.deepEqual(PA.completePhases(PORTAL), [1, 2, 3, 4], "ohne Zwischenstopp alle (auch nach „--> Nächste Stunde“)");
  assert.equal(PA.anchorState(PORTAL, 4, 1), "reached");
  // ein Zwischenstopp verschiebt keinen Anker (Leer- und Stopp-Zeilen zählen nicht)
  assert.deepEqual([PA.anchorExcerpt(t, 3, 2), PA.anchorExcerpt(PORTAL, 3, 2), PA.anchorExcerpt(t, 3, 0)], ["Ergebnisse im Plenum besprechen", "Ergebnisse im Plenum besprechen", "3) Partnerarbeit"]);
  assert.deepEqual(PA.anchorChoices(PORTAL).map((p) => [p.n, p.points.length]), [[1, 0], [2, 1], [3, 2], [4, 1]]);
  assert.equal(PA.anchorChoices(PORTAL)[1].points[0].text, "Karikatur Wer hat die Macht? beschreiben", "ohne Schulportal-Zeichen");
  assert.equal(PA.anchorName(3, 2), "Phase 3 · Stichpunkt 2"); assert.equal(PA.anchorName(3, 0), "Phase 3");
});

test("phaseTextsFromArgs: streng – Phase, Text, Überschrift, Grenzen, Zeichen, Doppelte; Speicherform mit Titel und Fingerabdruck; tolerant gelesen", () => {
  const ok = PT.phaseTextsFromArgs(ARGS);
  assert.deepEqual(ok[1], { n: 2, h: "Wer hat die Macht im Staat?", t: "Du hast an einer Karikatur gesehen, dass Macht kontrolliert werden muss.\n\nIn einer Demokratie teilt man die Macht deshalb auf." });
  assert.deepEqual(PT.phaseTextsFromArgs([]), []);
  const err = (a, re) => assert.throws(() => PT.phaseTextsFromArgs(a), re);
  err("x", /^Error: phasen ist eine Liste/);
  err([{ phase: 0, text: "x" }], /Eintrag 1: phase ist die Nummer einer Phase/);
  err([{ phase: 2, text: "a" }, { phase: 2, text: "b" }], /Eintrag 2: Phase 2 steht doppelt/);
  err([{ phase: 2, text: "  " }], /text ist leer/);
  err([{ phase: 2, text: "x".repeat(1501) }], /zu lang \(1501 Zeichen, höchstens 1500\)/);
  err([{ phase: 2, text: "Das ist **wichtig**." }], /ohne Schulportal-Zeichen/);
  err([{ phase: 2, text: "x", ueberschrift: "y".repeat(81) }], /ueberschrift ist zu lang/);
  err([{ phase: 2, text: "x", farbe: "rot" }], /unbekanntes Feld „farbe“/);
  err(Array.from({ length: 31 }, (_, i) => ({ phase: i + 1, text: "x" })), /Zu viele Phasen/);
  err(Array.from({ length: 20 }, (_, i) => ({ phase: i + 1, text: "x".repeat(1100) })), /zusammen zu lang/);
  const raw = PT.phaseTextsStore(ok, PORTAL, 1234);
  assert.deepEqual(JSON.parse(raw), { v: 1, plan: S.planFingerprint(PORTAL), at: 1234, items: [{ n: 1, l: "TOP 10", t: ARGS[0].text }, { n: 2, h: "Wer hat die Macht im Staat?", l: "Einstieg", t: ok[1].t },
    { n: 3, l: "Partnerarbeit", t: ARGS[2].text }, { n: 4, l: "Diskussion", t: ARGS[3].text }] });
  assert.equal(PT.phaseTextsStore([], PORTAL, 1), null);
  assert.equal(PT.phaseTextsOf("kaputt"), null);
  assert.deepEqual(PT.phaseTextsOf('{"items":[{"n":2,"t":"  A  "},{"n":2,"t":"doppelt"},{"n":0,"t":"x"},"y"]}').items, [{ n: 2, t: "A" }]);
  // passt der Eintrag noch? Ein Zwischenstopp zählt nicht
  const st = PT.phaseTextsOf(raw);
  assert.deepEqual(PT.phaseTextsFits(st, withStop("**3)")), { changed: false, unknown: [], missing: [] });
  const f = PT.phaseTextsFits(st, PORTAL.replace("**4) Diskussion**", "**5) Diskussion**") + "\n**6) Abschluss**");
  assert.deepEqual([f.changed, f.unknown, f.missing.map((x) => x.n)], [true, [4], [5, 6]]);
  assert.equal(PT.phaseLabels(f.missing), "Phase 5 (Diskussion), Phase 6 (Abschluss)");
  assert.ok(COLUMNS.some(([t, col, d]) => t === "lessons" && col === "phase_texts" && d === "TEXT") && COLUMNS.some(([t, col, d]) => t === "lessons" && col === "contents" && d === "TEXT"), "Spalten additiv");
});

const base = { subject: "powi", klass: "8B", title: "Wer kontrolliert die Macht?", topic: "Gewaltenteilung", date: "2026-11-17", startTime: "10:00", durationMin: 90 };
const END = Date.UTC(2026, 10, 17, 10, 30);   // 11:30 Uhr Berlin
test("contentsWanted: am Zwischenstopp die abgeschlossenen Phasen mit Text, ohne Zwischenstopp erst nach dem Ende alle; Selbstlern-Phase und Grundschule nie; Schlüssel stabil", () => {
  const pt = PT.phaseTextsStore(PT.phaseTextsFromArgs(ARGS), PORTAL, 1);
  const w = (portal, now = END - 3600e3, extra = {}) => PT.contentsWanted({ ...base, portal, phaseTexts: pt, ...extra }, now);
  assert.equal(w(PORTAL), undefined, "ohne Zwischenstopp vor dem Ende: nichts ändern");
  assert.deepEqual(w(PORTAL, END).phases, [1, 2, 3, 4], "ohne Zwischenstopp ab dem Ende: alle");
  assert.equal(w(PORTAL, END - 1), undefined);
  assert.deepEqual([w(withStop("- Ergebnisse")).phases, w(withStop("- Ergebnisse")).stop], [[1, 2], true]);
  assert.deepEqual(w(withStop("- Ergebnisse"), END + 864e5).phases, [1, 2], "mit Zwischenstopp zählt er auch nach dem Ende");
  assert.equal(w(withStop("**1)")), null, "noch keine Phase abgeschlossen");
  assert.equal(PT.contentsWanted({ ...base, portal: PORTAL, phaseTexts: null }, END), null, "ohne Texte keine PDF");
  assert.equal(w(withStop("**3)"), END, { absent: true }), undefined, "Selbstlern-Phase: nichts");
  assert.equal(w(withStop("**3)"), END, { subject: "gs", klass: "gs12345678" }), undefined, "Grundschule: nichts");
  // entprellt: ein Zwischenstopp, der innerhalb einer Phase wandert, ändert die Seite nicht
  assert.equal(w(withStop("**3)")).key, w(withStop("- Ergebnisse")).key);
  assert.notEqual(w(withStop("**3)")).key, w(withStop("--> Nächste")).key);
  assert.equal(w(withStop("**3)")).key, PT.contentsKey(w(withStop("**3)")).html));
  // nur Phasen mit Text
  const pt2 = PT.phaseTextsStore(PT.phaseTextsFromArgs([ARGS[2]]), PORTAL, 1);
  assert.equal(PT.contentsWanted({ ...base, portal: withStop("**3)"), phaseTexts: pt2 }, END), null);
});

test("contentsHtml: Titel, Stunde, Kopf, je Phase Überschrift (eigene, sonst Titel der Phase) und Absätze – alles escaped", () => {
  const evil = { ...base, title: "Macht <script>alert(1)</script>", topic: "A & B \"C\"" };
  const h = PT.contentsHtml(evil, [{ n: 2, h: "<b>fett</b>", t: "Zeile <i>1</i>\nZeile 2\n\nAbsatz 's'" }, { n: 3, l: "Partnerarbeit", t: "x" }], true);
  assert.ok(h.startsWith("<!doctype html><html lang=\"de\"><head><meta charset=\"utf-8\"><title>Inhalte dieser Sitzung</title>"));
  assert.ok(!h.includes("<script>") && h.includes("Macht &lt;script&gt;alert(1)&lt;/script&gt;") && h.includes("Thema: A &amp; B &quot;C&quot;"));
  assert.ok(h.includes("<h2>&lt;b&gt;fett&lt;/b&gt;</h2><p>Zeile &lt;i&gt;1&lt;/i&gt;<br>Zeile 2</p><p>Absatz &#39;s&#39;</p>") && h.includes("<h2>Partnerarbeit</h2><p>x</p>"));
  assert.ok(h.includes("<h1>Inhalte dieser Sitzung</h1>") && h.includes("Politik und Wirtschaft · Jahrgang 8 (Klasse 8b) · Dienstag, 17.11.2026, 10:00 Uhr"));
  assert.ok(h.includes("Die übrigen Inhalte dieser Stunde folgen in der nächsten Sitzung.") && !PT.contentsHtml(base, [], false).includes("übrigen Inhalte"));
});

test("contentsDue: neuer Schlüssel, gelöscht, gescheitert nach 2 Minuten erneut, abgelehnt nie automatisch", () => {
  const want = { key: "c1:1", phases: [1] };
  assert.equal(PT.contentsDue(undefined, null, 0), false);
  assert.equal(PT.contentsDue(null, null, 0), false); assert.equal(PT.contentsDue(null, { key: "c1:1" }, 0), true);
  assert.equal(PT.contentsDue(want, null, 0), true); assert.equal(PT.contentsDue(want, { key: "c1:2", ok: true }, 0), true);
  assert.equal(PT.contentsDue(want, { key: "c1:1", ok: true }, 0), false);
  assert.equal(PT.contentsDue(want, { key: "c1:1", ok: false, tried: 1000 }, 1000 + PT.CONTENTS_RETRY_MS - 1), false);
  assert.equal(PT.contentsDue(want, { key: "c1:1", ok: false, tried: 1000 }, 1000 + PT.CONTENTS_RETRY_MS), true);
  assert.equal(PT.contentsDue(want, { key: "c1:1", ok: false, perm: true, tried: 1000 }, 1e12), false);
  assert.deepEqual(PT.contentsState('{"v":1,"key":"c1:1","phases":[1,"x"],"ok":true}'), { key: "c1:1", phases: [1], ok: true, tried: 0, err: null, perm: false, printed: [], at: null });
});

test("Prompt „Stunde mit Claude planen“: genau ein Speicherschritt direkt nach den Fachbegriffen (Sprache nach Jahrgang); nie Grundschule, Selbstlern-, Präsentations-Prompt; Überarbeitung", () => {
  const b = { lessonId: "a".repeat(16), subject: "powi", lesson: { title: "Gewaltenteilung", topic: "Gewaltenteilung", durationMin: 90 }, materials: [], sheets: [], messages: [] };
  for (const klass of ["5A", "6B", "8B", "10H", "EA", "Q2-GK"]) {
    const p = P.claudeLessonPrompt({ ...b, klass }), step = PT.phaseTextsSaveStep(klass);
    assert.equal(p.split("`" + PT.PHASE_TEXTS_TOOL + "`").length - 1, 1, klass);
    assert.ok(p.includes(P.claudeLessonPrompt({ ...b, klass }).match(/   - „Fachbegriffe dieser Sitzung“[^\n]*/)[0] + "\n" + step), "direkt nach den Fachbegriffen: " + klass);
  }
  const s6 = PT.phaseTextsSaveStep("6B"), q = PT.phaseTextsSaveStep("Q2-GK");
  for (const x of ["   - „Inhalte dieser Sitzung“ → `save_phasentexte`, nachdem der Schulportal-Eintrag gespeichert ist", "Zu jeder Phase ein Text für die Schüler:innen (du-Form): Er erklärt genau, was sie in dieser Phase an Fachwissen lernen",
    "ohne sie steht dort der Titel der Phase). Sprache – Jahrgang 6: kurze, einfache Sätze, wie für 11- bis 12-Jährige; Fachbegriffe kurz erklären, ein Beispiel aus dem Alltag hilft. Am Zwischenstopp", "Am Zwischenstopp – ohne Zwischenstopp nach dem Ende der Sitzung – fügt Unterricks die Texte der abgeschlossenen Phasen zur PDF „Inhalte dieser Sitzung“ zusammen",
    "direkt unter der Präsentation", "Ändern wir die Planung später, schreibe auch die Phasentexte neu."]) assert.ok(s6.includes(x), x);
  assert.ok(q.includes(". Sprache – Qualifikationsphase: fachsprachlich präzise, auf dem Niveau der gymnasialen Oberstufe. "));
  const gl = G.claudeGsLessonPrompt({ lessonId: "b".repeat(16), subject: "gs", klass: "gs12345678", course: { short: "Religion 2ab", label: "Religion · Jahrgang 2 (Klassen 2a, 2b)", subjectName: "Religion", grade: 2, classes: ["a", "b"] }, lesson: { title: "Josef", durationMin: 45 }, materials: [] });
  assert.ok(!gl.includes(PT.PHASE_TEXTS_TOOL) && !gl.includes(PT.CONTENTS_TITLE));
  assert.ok(!SL.claudeSelbstlernPrompt({ ...b, klass: "Q2-GK", row: null }).includes(PT.PHASE_TEXTS_TOOL));
  assert.ok(!S.claudePresentationPrompt({ ...b, klass: "Q2-GK", code: "ABC123" }, "**1) Einstieg**", []).includes(PT.PHASE_TEXTS_TOOL), "Präsentations-Prompt unverändert");
  const u = { id: "u".repeat(16), subject: "powi", klass: "8B", rows: [], plan: {}, params: {}, revise: { items: [] }, lessons: [] };
  const rev = P.claudeGymRevisionPrompt({ unit: u, now: Date.parse("2026-11-02T10:00:00Z") });
  assert.ok(rev.includes("\n" + PT.PHASE_TEXTS_REVISION + "\n") && rev.indexOf(PT.PHASE_TEXTS_REVISION) > rev.indexOf("Planst du dabei eine Stunde neu"));
  assert.ok(PT.PHASE_TEXTS_REVISION.includes("`save_phasentexte`") && PT.PHASE_TEXTS_REVISION.includes("`phase` und `stichpunkt`"));
});

/* ---------- Worker und Connector ---------- */
const TOKEN = "lehrkraft-token-inhalte", STOKEN = "schueler-token-inhalte", DEV = "efefefefefefefef";
const NOW = Date.UTC(2026, 10, 17, 9, 30);   // 10:30 Uhr Berlin – die Sitzung läuft
const PDF = (pages = 1) => new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count " + pages + " /Kids [] >> endobj\n%%EOF");
// Drucker-Attrappe (RENDER_MOCK_URL): antwortet nach answers, merkt sich die Aufträge
function printer(answers = [() => new Response(PDF(1))]) {
  const calls = [], orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("http://127.0.0.1:9/")) return orig(url, init);
    calls.push(JSON.parse(init.body).html);
    const a = answers.length > 1 ? answers.shift() : answers[0];
    return a();
  };
  return { calls, restore: () => { globalThis.fetch = orig; } };
}
const pending = [];
const settle = async () => { while (pending.length) await Promise.all(pending.splice(0)); };
const callAs = (tok) => async (c, fn, method, path, body, ...args) => {
  const req = new Request("https://unterricks.test" + path, { method, headers: { ...(tok ? { Authorization: "Bearer " + tok } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: (p) => pending.push(p) }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code, ...(e.extra || {}) } }; }
};
const call = callAs(TOKEN), scall = callAs(STOKEN);
async function mcp(c, method, params) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: (p) => pending.push(p) }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent }; };
async function setup(klass = "8B") {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234", RENDER_MOCK_URL: "http://127.0.0.1:9/pdf", RENDER_GAP_MS: "0" });
  c.now = NOW;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3 * 24 * 30).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  const l = await L.createLesson(c.db, { ...base, klass }, c.now);
  await L.savePortal(c.db, l.id, PORTAL, null, "claude", c.now, true);
  c.db.raw.prepare("INSERT INTO student_devices(id, token_hash, klass, subject, created_at, last_seen, auth_until) VALUES(?, ?, ?, 'powi', ?, ?, ?)").run(DEV, await sha256Hex(STOKEN), klass, c.now, c.now, c.now + 3600e3 * 24 * 90);
  assert.equal((await scall(c, ST.routeStudentJoin, "POST", "/api/student/join", { code: l.code })).status, 200);
  return { c, l };
}
const portalNow = (c, id) => c.db.raw.prepare("SELECT portal, portal_version FROM lessons WHERE id=?").get(id);
const putPortal = async (c, id, text) => { const r = await call(c, L.routePortalPut, "PUT", "/x", { text, baseVersion: portalNow(c, id).portal_version }, id); assert.equal(r.status, 200, JSON.stringify(r.data)); await settle(); return r; };
const inhalte = (c, id) => c.db.raw.prepare("SELECT * FROM files WHERE lesson_id=? AND source='inhalte'").all(id);
const stateOf = (c, id) => PT.contentsState(c.db.raw.prepare("SELECT contents FROM lessons WHERE id=?").get(id).contents);
const view = async (c, id) => (await scall(c, ST.routeStudentLesson, "GET", "/x", undefined, id)).data;

test("save_phasentexte: Schema und Beschreibung nach save_schulportal_entry; Fehler speichern nichts (kein Eintrag, unbekannte Phase, Grundschule, Selbstlern-Phase); [] löscht", async () => {
  const { c, l } = await setup();
  const tools = (await mcp(c, "tools/list", {})).tools, names = tools.map((t) => t.name), t = tools.find((x) => x.name === "save_phasentexte");
  assert.equal(names.indexOf("save_phasentexte"), names.indexOf("save_schulportal_entry") + 1);
  assert.equal(names.indexOf("save_unterrichtsablauf"), names.indexOf("save_verlaufsplan") + 1, "Nachtrag 61 unverändert");
  const it = t.inputSchema.properties.phasen.items;
  assert.deepEqual([t.annotations.destructiveHint, t.inputSchema.required, t.inputSchema.properties.phasen.maxItems, it.required, it.additionalProperties, it.properties.phase.maximum, it.properties.text.maxLength, it.properties.ueberschrift.maxLength],
    [true, ["lesson_id", "phasen"], 30, ["phase", "text"], false, 99, 1500, 80]);
  for (const x of ["Nur für Sitzungen am Gymnasium (Jahrgang 5 bis Q4)", "direkt unter der Präsentation", PT.phaseTextsRules(), "Nicht in einer Selbstlern-Phase."]) assert.ok(t.description.includes(x), x);
  const init = await mcp(c, "initialize", { protocolVersion: "2025-06-18" });
  assert.ok(!init.instructions.includes("phasentexte") && !init.instructions.includes("Inhalte dieser Sitzung") && init.instructions.length === 5638, "Server-Anweisungen byte-gleich");
  // Fehler
  let r = await tool(c, "save_phasentexte", { lesson_id: l.id, phasen: [{ phase: 7, text: "x" }] });
  assert.ok(r.isError && r.text === "Phase 7 gibt es im gespeicherten Schulportal-Eintrag nicht (dort: 1, 2, 3, 4) – nichts gespeichert. phase ist die Nummer der Phase („**3) …**“ → 3).", r.text);
  r = await tool(c, "save_phasentexte", { lesson_id: l.id, phasen: [{ phase: 2, text: "**fett**" }] });
  assert.ok(r.isError && r.text.startsWith("phasen: Eintrag 1 (Phase 2): text erscheint als schlichter Text"), r.text);
  const empty = await L.createLesson(c.db, { ...base }, c.now);
  r = await tool(c, "save_phasentexte", { lesson_id: empty.id, phasen: ARGS.slice(0, 1) });
  assert.ok(r.isError && r.text.startsWith("Der Schulportal-Eintrag hat noch keine nummerierten Phasen"), r.text);
  const course = (await call(c, (await import("../../worker/gs.js")).routeGsCourseCreate, "POST", "/x", { grade: 2, classes: ["a"], religion: true, weekdays: [{ day: 2, minutes: 45, time: "08:00" }] })).data.course;
  const gsl = await L.createLesson(c.db, { subject: "gs", klass: course.id, title: "Josef", date: "2026-11-17", startTime: "10:00", durationMin: 45 }, c.now);
  r = await tool(c, "save_phasentexte", { lesson_id: gsl.id, phasen: ARGS.slice(0, 1) });
  assert.ok(r.isError && r.text.includes("nur in Sitzungen am Gymnasium"), r.text);
  assert.equal(c.db.raw.prepare("SELECT phase_texts FROM lessons WHERE id=?").get(l.id).phase_texts, null, "nichts gespeichert");
  // Erfolg vor dem Ende ohne Zwischenstopp: gespeichert, keine PDF
  const p = printer();
  try {
    r = await tool(c, "save_phasentexte", { lesson_id: l.id, phasen: ARGS.slice(1) });
    assert.equal(r.text, "Phasentexte gespeichert: 3 Phasen (2, 3, 4). Ohne Text: Phase 1 (TOP 10). Die PDF „Inhalte dieser Sitzung“ entsteht am Zwischenstopp – ohne Zwischenstopp nach dem Ende der Sitzung (dann mit allen Phasen).");
    assert.deepEqual(r.data, { antwort: r.text, phasen: 3, ohne_text: [1], pdf: "skip" });
    assert.equal(p.calls.length, 0, "nichts gedruckt");
    // Selbstlern-Phase: abgelehnt
    c.db.raw.prepare("INSERT INTO substitutes(lesson_id, status, proposal, archive, created_at, updated_at) VALUES(?, 'selbstlern', '{}', '{}', ?, ?)").run(l.id, c.now, c.now);
    r = await tool(c, "save_phasentexte", { lesson_id: l.id, phasen: [] });
    assert.ok(r.isError && r.text.startsWith("Für diese Sitzung gilt die Selbstlern-Phase"), r.text);
    c.db.raw.prepare("DELETE FROM substitutes WHERE lesson_id=?").run(l.id);
    r = await tool(c, "save_phasentexte", { lesson_id: l.id, phasen: [] });
    assert.equal(r.text, "Phasentexte gelöscht – die PDF „Inhalte dieser Sitzung“ gibt es für diese Sitzung nicht (mehr).");
    assert.equal(c.db.raw.prepare("SELECT phase_texts FROM lessons WHERE id=?").get(l.id).phase_texts, null);
  } finally { p.restore(); }
});

test("Zwischenstopp → PDF der abgeschlossenen Phasen (ohne die offenen), unter der Präsentation statt in der Materialliste; verschoben → ersetzt (nie zwei), innerhalb einer Phase entprellt, nach vorn → ausgeblendet bis neu gedruckt", async () => {
  const { c, l } = await setup();
  const p = printer();
  try {
    let r = await tool(c, "save_phasentexte", { lesson_id: l.id, phasen: ARGS });
    assert.equal(p.calls.length, 0);
    // Zwischenstopp mitten in Phase 3 (z. B. aus der Präsentation) → PDF mit Phase 1 und 2
    await putPortal(c, l.id, withStop("- Ergebnisse"));
    assert.equal(p.calls.length, 1, "gedruckt");
    let fs = inhalte(c, l.id);
    assert.equal(fs.length, 1);
    const f = fs[0];
    assert.deepEqual([f.area, f.kind, f.name, f.status, f.mime, f.id], ["student", "file", "Inhalte dieser Sitzung.pdf", "ready", "application/pdf", await CT.contentsFileId(l.id)]);
    assert.ok(p.calls[0].includes("Wer hat die Macht im Staat?") && p.calls[0].includes("<h2>TOP 10</h2>") && !p.calls[0].includes("gegenseitig") && !p.calls[0].includes("Diskussion</h2>"),
      "nur die abgeschlossenen Phasen 1 und 2 (eigene Überschrift, sonst Titel)");
    assert.ok(c.env.FILES.m.has("l/" + l.id + "/f/" + f.id), "PDF in R2");
    assert.deepEqual([stateOf(c, l.id).ok, stateOf(c, l.id).printed], [true, [1, 2]]);
    // Schüleransicht: eigenes Feld, nicht in der Liste des Materials, Link geht
    const v = await view(c, l.id);
    assert.deepEqual(v.contents, { id: f.id, name: "Inhalte dieser Sitzung.pdf", size: f.size, createdAt: f.created_at });
    assert.ok(!v.files.some((x) => x.id === f.id), "nie in der Materialliste");
    assert.equal((await scall(c, ST.routeStudentFileLink, "POST", "/x", {}, f.id)).status, 200);
    // innerhalb der Phase verschoben: keine neue PDF (entprellt)
    await putPortal(c, l.id, withStop("**3)"));
    assert.equal(p.calls.length, 1, "entprellt");
    // weiter: Phase 3 abgeschlossen → neue Fassung derselben Datei
    await putPortal(c, l.id, withStop("--> Nächste"));
    assert.equal(p.calls.length, 2);
    fs = inhalte(c, l.id);
    assert.equal(fs.length, 1, "nie zwei");
    assert.ok(p.calls[1].includes("gegenseitig") && !p.calls[1].includes("Diskussion</h2>"));
    // nach vorn (weniger Phasen): bis zum neuen Druck ausgeblendet
    const p2 = printer([() => new Response("busy", { status: 503 })]);
    try { await putPortal(c, l.id, withStop("**2)")); } finally { p2.restore(); }
    fs = inhalte(c, l.id);
    assert.deepEqual([fs.length, fs[0].status], [1, "pending"], "die bisherige PDF zeigte offene Phasen – ausgeblendet");
    assert.ok(!("contents" in (await view(c, l.id))), "Schüler:innen sehen bis zum Druck keine");
    const st = stateOf(c, l.id);
    assert.ok(!st.ok && st.err && st.err.includes("nicht geantwortet"), JSON.stringify(st));
    // Zwischenstopp ganz vorn: keine Phase abgeschlossen → Datei weg
    await putPortal(c, l.id, withStop("**1)"));
    assert.deepEqual([inhalte(c, l.id).length, stateOf(c, l.id)], [0, null]);
    assert.ok(![...c.env.FILES.m.keys()].some((k) => k.includes(f.id)), "auch aus R2");
  } finally { p.restore(); }
});

test("Ende ohne Zwischenstopp: erster Abruf (Schüler:in bzw. Lehrkraft) nach dem Ende erstellt die PDF mit allen Phasen; Zwischenstopp vor dem Ende entfernt → bleibt stehen; Druck gescheitert → erneut nach 2 Minuten", async () => {
  const { c, l } = await setup();
  const p = printer([() => new Response("kaputt", { status: 503 })]);
  try {
    await tool(c, "save_phasentexte", { lesson_id: l.id, phasen: ARGS });
    let v = await view(c, l.id);
    await settle();
    assert.equal(p.calls.length, 0, "vor dem Ende nichts");
    assert.ok(!("contents" in v));
    c.now = END + 1000;
    v = await view(c, l.id);
    await settle();
    const n = p.calls.length;
    assert.ok(n >= 1, "Abruf nach dem Ende: gedruckt (gescheitert)");
    assert.ok(v.changesAt.includes(END + 1000 + PT.CONTENTS_POLL_MS), "die offene Seite fragt gleich noch einmal");
    assert.ok(!("contents" in v));
    // gleich danach kein neuer Versuch (die Seite fragt weiter nach)
    v = await view(c, l.id); await settle();
    assert.equal(p.calls.length, n);
    assert.ok(v.changesAt.includes(END + 1000 + PT.CONTENTS_POLL_MS));
    // nach 2 Minuten: die Lehrkraft öffnet die Sitzung → neuer Versuch, gelingt
    c.now = END + 1000 + PT.CONTENTS_RETRY_MS;
  } finally { p.restore(); }
  const p2 = printer();
  try {
    const d = (await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data;
    await settle();
    assert.equal(p2.calls.length, 1);
    assert.ok(p2.calls[0].includes("Diskussion</h2>") && p2.calls[0].includes("TOP 10"), "alle Phasen");
    assert.ok(!p2.calls[0].includes("übrigen Inhalte"), "ohne den Satz zum Zwischenstopp");
    assert.deepEqual(d.lesson.phaseTexts.items.map((x) => x.n), [1, 2, 3, 4]);
    assert.ok(d.lesson.contents && d.lesson.contents.key, "Stand für die Lehrkraft");
    const v = await view(c, l.id);
    assert.equal(v.contents.name, "Inhalte dieser Sitzung.pdf");
    assert.deepEqual(stateOf(c, l.id).printed, [1, 2, 3, 4]);
    // nichts mehr zu tun: kein weiterer Druck
    await view(c, l.id); await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id); await settle();
    assert.equal(p2.calls.length, 1);
  } finally { p2.restore(); }
});

test("Abgelehnt vom Drucker: kein automatischer neuer Versuch; Lehrkraft sieht den Zustand; Datei lässt sich weder löschen noch umgestalten; get_lesson, Erinnerung, Sitzungsdatei", async () => {
  const { c, l } = await setup();
  const p = printer([() => new Response("nein", { status: 400 })]);
  try {
    await tool(c, "save_phasentexte", { lesson_id: l.id, phasen: ARGS });
    await putPortal(c, l.id, withStop("**3)"));
    assert.ok(p.calls.length >= 1);
    const st = stateOf(c, l.id), n = p.calls.length;
    assert.ok(st.perm && !st.ok);
    c.now = END + 3600e3;
    await view(c, l.id); await settle();
    assert.equal(p.calls.length, n, "kein automatischer neuer Versuch");
  } finally { p.restore(); }
  const f = inhalte(c, l.id)[0];
  assert.ok(f.render_error);
  // die Datei erstellt Unterricks selbst
  let r = await call(c, FI.routeFileDelete, "DELETE", "/x", undefined, f.id);
  assert.deepEqual([r.status, r.data.error], [400, PT.CONTENTS_OWN]);
  r = await call(c, FI.routeFilePatch, "PATCH", "/x", { name: "Anders.pdf" }, f.id);
  assert.equal(r.status, 400);
  r = await tool(c, "add_material_pdf", { lesson_id: l.id, file_id: f.id, html: "<p>x</p>" });
  assert.ok(r.isError && r.text === PT.CONTENTS_OWN);
  // get_lesson: Abschnitt mit Texten und Stand; die Datei nicht unter „Gestaltete Materialien“
  const g = (await tool(c, "get_lesson", { lesson_id: l.id })).text;
  const sec = g.slice(g.indexOf("## Inhalte dieser Sitzung"), g.indexOf("## Planungsverlauf"));
  for (const x of ["## Inhalte dieser Sitzung (Phasentexte für die Schüler:innen – Unterricks fügt die Texte der abgeschlossenen Phasen am Zwischenstopp bzw. nach dem Ende der Sitzung zur PDF zusammen)",
    "- Phase 2 („Wer hat die Macht im Staat?“): Du hast an einer Karikatur gesehen, dass Macht kontrolliert werden muss. / In einer Demokratie teilt man die Macht deshalb auf.",
    "- Phase 1 (1) TOP 10): Wir haben kurz besprochen", "Die PDF „Inhalte dieser Sitzung“ ließ sich nicht drucken: Der PDF-Drucker hat das Material abgelehnt", "(Ändern mit save_phasentexte"]) assert.ok(sec.includes(x), x + "\n" + sec);
  assert.ok(g.indexOf("## Fachbegriffe dieser Sitzung") < g.indexOf("## Inhalte dieser Sitzung"));
  assert.ok(!g.includes("file_id " + f.id), "nicht als gestaltetes Material");
  // Erinnerung: Eintrag geändert → Phasentexte passen nicht mehr (Zwischenstopp allein nicht)
  r = await tool(c, "save_schulportal_entry", { lesson_id: l.id, text: withStop("**3)") });
  assert.ok(!r.text.includes("Phasentexte"), "nur ein Zwischenstopp: keine Erinnerung");
  r = await tool(c, "save_schulportal_entry", { lesson_id: l.id, text: PORTAL + "\n- neu" });
  assert.ok(r.text.endsWith(" Die Phasentexte („Inhalte dieser Sitzung“) passen nicht mehr zum neuen Schulportal-Eintrag – schreibe sie zum Schluss mit save_phasentexte neu."), r.text);
  await settle();
  // Sitzungsdatei: Texte ja, die PDF nie
  const det = (await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data;
  await settle();
  const data = SF.cleanSessionFile({ kind: "unterricks-sitzung", v: 1, source: { subject: "powi", klass: "8B" }, lesson: { portal: PORTAL, phaseTexts: det.lesson.phaseTexts.items }, files: [] });
  assert.deepEqual(data.lesson.phaseTexts.map((x) => x.n), [1, 2, 3, 4]);
  assert.equal(data.lesson.phaseTexts[1].h, "Wer hat die Macht im Staat?");
  const plan = IO.planSessionImport({ ...data, source: { ...data.source, date: "2026-11-17" } }, { subject: "powi", klass: "8C", date: "2026-11-24", nextDate: null });
  assert.deepEqual(plan.lesson.phaseTexts.map((x) => x.n), [1, 2, 3, 4]);
  assert.ok(src("public/sessionio.js").includes('if (f.source === CONTENTS_SOURCE) continue;'), "die PDF reist nicht mit");
  const target = await L.createLesson(c.db, { ...base, klass: "8C", date: "2026-11-24" }, c.now);
  r = await call(c, L.routeLessonImport, "POST", "/x", { from: "gym", lesson: plan.lesson, chat: [] }, target.id);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const tp = PT.phaseTextsOf(c.db.raw.prepare("SELECT phase_texts FROM lessons WHERE id=?").get(target.id).phase_texts);
  assert.deepEqual([tp.items.length, tp.plan], [4, S.planFingerprint(PORTAL)]);
  await settle();
});

test("Wiederherstellen einer Selbstlern-Phase und „Übernehmen“: die PDF bleibt bei ihrer Sitzung; Selbstlern-Phase zeigt keine", async () => {
  const s = src("worker/substitute.js");
  assert.ok(s.includes("x.f.source !== CONTENTS_SOURCE") && (s.match(/contentsAfterPortal\(c, /g) || []).length === 3);
  const st = src("worker/student.js");
  assert.ok(st.includes("...(inh && !absent && hasTermCards(lesson.klass) ? { contents:"));
  assert.ok(src("worker/lessons.js").includes("contentsAfterPortal(c, id, p);") && src("worker/mcp.js").includes("contentsAfterPortal(c, a.lesson_id, p);"));
  assert.ok(src("worker/lessons.js").includes("source IS NOT '\" + CONTENTS_SOURCE + \"' ORDER BY created_at\").bind(lesson.id)"), "nicht im Präsentations-Prompt (lessonCtx)");
  assert.ok(src("public/session.js").includes("f.source !== CONTENTS_SOURCE).map((f) =>"), "nicht in den Materialien des Präsentations-Prompts der Seite");
});

/* ---------- Schüleransicht und Karte der Lehrkraft ---------- */
test("Schüleransicht (Quelltext): eigene Karte direkt unter der Präsentation, beim Neuladen nachgezogen", () => {
  const a = src("public/app.js");
  assert.ok(a.includes("if (presRow.parentNode) presRow.after(contentsRow);") && a.includes("paintContents(r.contents);"));
  assert.ok(a.includes('h("section", { class: "card contentsbox", "aria-labelledby": "contents-sh" }, h("h2", { id: "contents-sh", text: CONTENTS_TITLE })'));
});

test("Karte der Lehrkraft: ohne Texte, Texte mit fehlender Phase und geändertem Eintrag, PDF entsteht noch, gedruckt mit Herunterladen, gescheitert, Selbstlern-Phase", async () => {
  const calls = [];
  globalThis.__tapi = async (method, path, o = {}) => { calls.push({ method, path, body: o.body }); if (/\/link$/.test(path)) return { ok: true, url: "/api/dl/x" }; throw new ApiError("nicht nachgebildet", 404, {}); };
  const lesson = { id: "l1", subject: "powi", klass: "8B", date: "2026-11-17", startTime: "10:00", durationMin: 90, portal: PORTAL, phaseTexts: null, contents: null };
  let files = [], absent = false, plan = PORTAL;
  const card = CC.contentsCard({ id: "l1", L: () => lesson, files: () => files, plan: () => plan, absent: () => absent });
  const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(card.el);
  const q = (s) => card.el.querySelector(s);
  assert.equal(q("#contents-h").textContent, "Inhalte dieser Sitzung");
  assert.equal(q("#contents-texts").textContent, CC.CONTENTS_NONE);
  assert.equal(q("#contents-pdf").textContent, "");
  assert.ok(q(".contents-more").hidden);
  const raw = JSON.parse(PT.phaseTextsStore(PT.phaseTextsFromArgs(ARGS.slice(1)), PORTAL, Date.UTC(2026, 10, 16, 13, 5)));
  card.update({ phaseTexts: { items: raw.items, plan: raw.plan, at: raw.at }, contents: null });
  assert.equal(q("#contents-texts").textContent, "Phasentexte zu Phasen 2, 3 und 4 (von Claude, 16.11.2026, 14:05 Uhr). Ohne Text: Phase 1 (TOP 10).");
  assert.equal(q("#contents-pdf").textContent, "Die PDF entsteht am Zwischenstopp – ohne Zwischenstopp nach dem Ende der Sitzung (Di., 17.11.2026, 11:30 Uhr).");
  // Zwischenstopp gesetzt (noch keine Datei)
  plan = withStop("- Ergebnisse"); card.paint();
  assert.ok(q("#contents-pdf").textContent.endsWith("Sie wird gerade erstellt …"));
  const items = [...card.el.querySelectorAll(".contents-item")];
  assert.deepEqual(items.map((x) => x.querySelector("dt span").textContent), ["Phase 2 – Wer hat die Macht im Staat?", "Phase 3 – Partnerarbeit", "Phase 4 – Diskussion"]);
  assert.deepEqual(items.map((x) => !!x.querySelector(".contents-open")), [false, true, true], "offene Phasen markiert");
  // gedruckt
  files = [{ id: "f1", area: "student", source: "inhalte", kind: "file", name: "Inhalte dieser Sitzung.pdf", status: "ready", design: { outdated: false, error: null } }];
  lesson.contents = { key: "c1:1", ok: true, printed: [2], at: Date.UTC(2026, 10, 17, 9, 40) };
  card.paint();
  assert.equal(q("#contents-pdf").textContent, "Für die Schüler:innen sichtbar mit Phase 2 – erstellt am 17.11.2026, 10:40 Uhr.");
  const dl = q("#contents-dl");
  assert.equal(dl.textContent, "„Inhalte dieser Sitzung.pdf“ herunterladen");
  D.userClick(dl); await D.sleep(10);
  assert.deepEqual([calls[0].method, calls[0].path], ["POST", "/api/teacher/files/f1/link"]);
  // gescheitert
  files[0].design = { outdated: true, error: "Der PDF-Drucker hat das Material abgelehnt." };
  card.paint();
  assert.equal(q("#contents-pdf").textContent, "Der Druck ist gescheitert – die Schüler:innen sehen noch die bisherige Fassung mit Phase 2. Meldung des Druckers: Der PDF-Drucker hat das Material abgelehnt.");
  // Eintrag danach geändert
  lesson.phaseTexts = { ...lesson.phaseTexts, plan: "p1:anders" }; card.paint();
  assert.ok(q("#contents-texts .warnc").textContent.includes("Der Schulportal-Eintrag wurde danach geändert"));
  absent = true; card.paint();
  assert.equal(q("#contents-pdf").textContent, "Für diese Sitzung gilt die Selbstlern-Phase – die PDF „Inhalte dieser Sitzung“ entsteht dort nicht.");
  // Sitzungsseite (Quelltext): zugeklappt nach den Fachbegriffen, nicht in der Materialliste
  const s = src("public/session.js");
  for (const x of ["unitFold, termsFold, contentsFold, chatFold),", "exclude: (f) => f.source === CONTENTS_SOURCE", "if (contents) contents.update(r.lesson);"]) assert.ok(s.includes(x), x);
});
