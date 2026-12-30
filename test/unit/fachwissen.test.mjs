// Nachtrag 68 (06.12.2026), Änderung 2 und 3. Frei erfundene Inhalte.
// Änderung 2: Im Fenster nach „Bis hier gezeigt“ (public/session.js, markedDialog) kopiert der Knopf mit Zwischenstopp nur den Teil davor (portalDoneForCopy).
// Änderung 3: „Fachwissen für die Lehrkraft“ – Gymnasium Jg. 5 bis Q4: Spalte, Connector (update_lesson fachwissen_lehrkraft, get_lesson, Erinnerung), Prompts, Karte der
// Sitzungsseite, zugeklappt in „Ich bin jetzt im Unterricht“, Sitzungsdatei, „Alle Unterlagen“ (Verlaufsplan-PDF), Freigabe-Link für Kolleg:innen, Podcast-Quelltext und
// Steueranweisung – nie für Schüler:innen und Eltern, nie in der Grundschule.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk/s/x" });
const S = await import("../../public/shared.js");
const KN = await import("../../public/knowledge.js");
const KC = await import("../../public/knowledgecard.js");
const P = await import("../../public/planning.js");
const G = await import("../../public/gsplanning.js");
const PT = await import("../../public/phasetexts.js");
const SF = await import("../../public/sessionfile.js");
const SH = await import("../../public/sharelib.js");
const PL = await import("../../public/podcastlib.js");
const IC = await import("../../public/inclass.js");
const CV = await import("../../public/colleague.js");
const { ApiError } = await import("../../public/ui.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const ST = await import("../../worker/student.js");
const GS = await import("../../worker/gs.js");
const U = await import("../../worker/units.js");
const W = await import("../../worker/podcast.js");
const KL = await import("../../worker/colleagues.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting, COLUMNS } = await import("../../worker/db.js");

const STOP = S.STOP_LINE;
const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const KNOW = "Gewaltenteilung heißt: Die Staatsgewalt ist auf Gesetzgebung (Legislative), Regierung und Verwaltung (Exekutive) und Rechtsprechung (Judikative) verteilt.\n\n" +
  "Im Grundgesetz steht sie in Artikel 20 Absatz 2. Die Gewalten kontrollieren sich gegenseitig – etwa prüft das Bundesverfassungsgericht Gesetze des Bundestages.";

/* ======================= Änderung 2: Verlaufsplan bis zum Zwischenstopp kopieren ======================= */
test("portalDoneForCopy: nur der Teil vor dem Zwischenstopp, ohne Markierungen und ohne „--> Nächste Stunde“; ohne Zwischenstopp wie portalForCopy", () => {
  const plan = "**1) TOP 10**\n\n**2) Blitzlicht ohne iPad**\n- Einstieg: ~~Wie kann man sich helfen?~~\n\n**3) Partnerarbeit**\n- Feibeitsblatt ~~Die wehrhafte Demokratie~~ mit dem Code ~~AEH-4VY~~\n- Aufgabe 4 besprechen\n\n" +
    "**4) Video**\n- Video: https://www.youtube.com/watch?v=x\n\n--> Nächste Stunde\n\n**5) Diskussionsrunde**\n- Argumente finden";
  // Zwischenstopp vor Phase 3 (wie „Bis hier gezeigt“ ihn setzt): nur Phase 1 und 2
  const s3 = S.insertStop(plan, plan.split("\n").indexOf("**3) Partnerarbeit**")).text;
  assert.equal(S.portalDoneForCopy(s3), "**1) TOP 10**\n\n**2) Blitzlicht ohne iPad**\n- Einstieg: ~~Wie kann man sich helfen?~~");
  assert.ok(!S.portalDoneForCopy(s3).includes("Partnerarbeit") && !S.portalDoneForCopy(s3).includes("⏸"));
  // mit Vermerk (Nachtrag 61) ebenso
  assert.equal(S.portalDoneForCopy(S.insertStop(plan, 2, "weiter bei Bildkarte 4").text), "**1) TOP 10**");
  // Zwischenstopp direkt vor Phase 5 (alles vor „--> Nächste Stunde“ geschafft): die Markierung stünde sonst ohne Inhalt am Ende – sie fällt weg
  const s5 = S.insertStop(plan, plan.split("\n").indexOf("**5) Diskussionsrunde**")).text;
  assert.equal(S.portalDoneForCopy(s5), S.portalForCopy(plan).split("\n\n--> Nächste Stunde")[0]);
  assert.ok(S.portalDoneForCopy(s5).endsWith("- Video: https://www.youtube.com/watch?v=x"));
  // mitten in Phase 5 (schneller als geplant): was davor steht, wurde in dieser Stunde gemacht – ohne „--> Nächste Stunde“, keine doppelten Leerzeilen
  const s5b = S.insertStop(plan + "\n- noch offen", (plan + "\n- noch offen").split("\n").length - 1).text;
  assert.equal(S.portalDoneForCopy(s5b), "**1) TOP 10**\n\n**2) Blitzlicht ohne iPad**\n- Einstieg: ~~Wie kann man sich helfen?~~\n\n**3) Partnerarbeit**\n- Feibeitsblatt ~~Die wehrhafte Demokratie~~ mit dem Code ~~AEH-4VY~~\n- Aufgabe 4 besprechen\n\n" +
    "**4) Video**\n- Video: https://www.youtube.com/watch?v=x\n\n**5) Diskussionsrunde**\n- Argumente finden");
  // auch fett geschrieben und am Anfang
  assert.equal(S.portalDoneForCopy("**--> Nächste Stunde**\n**1) A**\n" + STOP + "\n**2) B**"), "**1) A**");
  // ohne Zwischenstopp: wie bisher alles (auch „--> Nächste Stunde“)
  assert.equal(S.portalDoneForCopy(plan), S.portalForCopy(plan));
  assert.ok(S.portalDoneForCopy(plan).includes("--> Nächste Stunde"));
  // Zwischenstopp ganz am Anfang: nichts
  assert.equal(S.portalDoneForCopy(STOP + "\n**1) A**"), "");
  assert.equal(S.portalDoneForCopy(""), "");
  // Texte
  assert.equal(S.MD_COPY_LABEL, "Eintrag bis zum Zwischenstopp kopieren");
  assert.equal(S.MD_COPY_DONE, "Eintrag bis zum Zwischenstopp kopiert – im Schulportal einfügen.");
  assert.equal(S.MD_COPY_HINT, "Kopiert wird nur der Teil vor dem Zwischenstopp – das, was in dieser Stunde geschafft wurde (ohne „--> Nächste Stunde“).");
  assert.equal(S.MD_COPY_NOTHING, "Vor dem Zwischenstopp steht noch nichts – es wurde nichts kopiert.");
});

test("Fenster nach „Bis hier gezeigt“: nur dieser Knopf kopiert bis zum Zwischenstopp – der Kopierknopf der Sitzungsseite bleibt; die Grundschule hat kein solches Fenster", () => {
  const s = src("public/session.js");
  const md = s.slice(s.indexOf("function markedDialog("), s.indexOf("function paintHwTexts("));
  assert.ok(md.includes("v = markedPlanView(now)") && md.includes("copyText(v.text)") && md.includes("view.stop ? MD_COPY_LABEL : \"Eintrag kopieren\""));
  assert.ok(md.includes("copyState.textContent = ok ? (v.stop ? MD_COPY_DONE : \"Eintrag kopiert – im Schulportal einfügen.\")") && md.includes("MD_COPY_NOTHING"));
  assert.ok(md.includes("\"aria-describedby\": \"md-copy-hint\"") && md.includes("text: MD_COPY_HINT"));
  // normale Sitzungsseite: unverändert der ganze Eintrag ohne Markierungen
  assert.ok(s.includes("const ok = await copyText(portalForCopy(portalTA.value));") && s.includes("toast(ok ? \"Eintrag kopiert\" + (hasStop(portalTA.value) ? \" (ohne Zwischenstopp)\" : \"\") + \" – im Schulportal einfügen.\""));
  assert.equal(s.split("markedPlanView(").length, md.split("markedPlanView(").length, "nur im Fenster nach „Bis hier gezeigt“");
  for (const f of ["public/gssession.js", "public/grundschule.js", "public/gsplanning.js", "public/stepper.js"]) assert.ok(!/markedDialog|onMark|portalDoneForCopy/.test(src(f)), f);
});

/* ======================= Änderung 3: Fachwissen für die Lehrkraft ======================= */
test("Texte: Regeln, Speicherschritt (sachlich, für die Lehrkraft, Grundzüge, 150–300 Wörter, bei Überarbeitung aktualisieren), Rückfall, Überarbeitung", () => {
  assert.equal(KN.KNOWLEDGE_TITLE, "Fachwissen für die Lehrkraft");
  assert.equal(KN.KNOWLEDGE_ARG, "fachwissen_lehrkraft");
  const step = KN.knowledgeSaveStep();
  for (const x of ["„Fachwissen für die Lehrkraft“ → `update_lesson` mit `fachwissen_lehrkraft`", "sachlich und fachlich korrekt, für mich – nicht für die Schüler:innen",
    "die Grundzüge des Fachwissens, das ich brauche, um die Inhalte dieser Stunde den Schüler:innen zu erklären", "Etwa 150 bis 300 Wörter", "ohne eigene Rückfrage",
    "Unterricks zeigt es mir in der Sitzung und nimmt es in den Podcast zu meinem Unterrichtstag auf.", "Überarbeiten wir die Planung später (z. B. nach einem Zwischenstopp), aktualisiere auch das Fachwissen.",
    "kein Markdown, keine Schulportal-Zeichen", "Nenne nie Namen von Schüler:innen."]) assert.ok(step.includes(x), x);
  assert.ok(KN.knowledgeRules(false).includes("für die Lehrkraft – nicht für die Schüler:innen") && KN.knowledgeRules(false).includes("das sie braucht"));
  assert.equal(KN.KNOWLEDGE_FALLBACK, " Gib mir außerdem das „Fachwissen für die Lehrkraft“ (sachlich, etwa 150 bis 300 Wörter) zum Kopieren aus – ich trage es in Unterricks selbst ein.");
  assert.equal(KN.KNOWLEDGE_REVISION, "   Ändern sich dabei die Inhalte einer Sitzung, passe auch ihr „Fachwissen für die Lehrkraft“ an (`update_lesson` mit `fachwissen_lehrkraft`).");
  for (const k of ["5A", "6B", "8-K", "10H", "EA", "E-K", "Q1-GK", "Q4-LK"]) assert.equal(KN.hasKnowledge(k), true, k);
  for (const k of ["gs12345678", "", null]) assert.equal(KN.hasKnowledge(k), false, String(k));
  assert.equal(KN.knowledgeBadge(""), "noch leer"); assert.equal(KN.knowledgeBadge("ein Wort"), "2 Wörter"); assert.equal(KN.knowledgeBadge("eins"), "1 Wort");
});

test("Prompts: „Stunde mit Claude planen“ bzw. „… ändern“ am Gymnasium (Jg. 5/6 und Oberstufe) genau einmal mit Schritt und Rückfall, nie in der Grundschule; Überarbeitung der Einheit", () => {
  const sek = (klass, replan = false) => P.claudeLessonPrompt({ lessonId: "a".repeat(16), subject: "powi", klass, lesson: { title: "Gewaltenteilung", topic: "Gewaltenteilung", durationMin: 45, date: "2026-12-07", startTime: "08:00" },
    materials: [], sheets: [], messages: [], replan, portal: replan ? "**1) Einstieg**" : "" });
  for (const p of [sek("8B"), sek("6B"), sek("Q3-LK"), sek("EA"), sek("8B", true)]) {
    const step = "\n" + KN.knowledgeSaveStep();
    assert.equal(p.split(step).length - 1, 1);
    assert.ok(p.indexOf(step) > p.indexOf("`" + PT.PHASE_TEXTS_TOOL + "`") && p.indexOf(step) < p.indexOf("Sage mir zum Schluss kurz"));
    assert.equal(p.split(KN.KNOWLEDGE_FALLBACK).length - 1, 1);
  }
  const gs = G.claudeGsLessonPrompt({ lessonId: "b".repeat(16), subject: "gs", klass: "gs12345678", course: { short: "Religion 2ab", label: "Religion · Jahrgang 2 (Klassen 2a, 2b)", subjectName: "Religion", grade: 2, classes: ["a", "b"] }, lesson: { title: "Josef", durationMin: 45 }, materials: [] });
  assert.ok(!gs.includes(KN.KNOWLEDGE_TITLE) && !gs.includes(KN.KNOWLEDGE_ARG));
  const rev = P.claudeGymRevisionPrompt({ unit: { id: "u".repeat(16), subject: "powi", klass: "8B", rows: [], plan: {}, params: {}, revise: { items: [] }, lessons: [] }, now: Date.parse("2026-11-02T10:00:00Z") });
  assert.ok(rev.includes(PT.PHASE_TEXTS_REVISION + "\n" + KN.KNOWLEDGE_REVISION + "\n"), "direkt nach der Zeile zu den Phasentexten");
});

/* ---------- Worker, Connector ---------- */
const TOKEN = "lehrkraft-token-66", STOKEN = "schueler-token-66", DEV = "eeeeeeeeeeeeeeee", NOW = Date.parse("2026-12-06T10:00:00Z");
const callAs = (tok) => async (c, fn, method, path, body, ...args) => {
  const req = new Request("https://unterricks.test" + path, { method, headers: { ...(tok ? { Authorization: "Bearer " + tok } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code, ...(e.extra || {}) } }; }
};
const call = callAs(TOKEN), scall = callAs(STOKEN), pub = callAs(null);
async function mcp(c, method, params) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent }; };
async function base() {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-66" });
  c.now = NOW;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3 * 86400e3).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  return c;
}
const row = (c, id) => ({ ...c.db.raw.prepare("SELECT teacher_knowledge AS t, teacher_knowledge_at AS at, teacher_knowledge_plan AS fp FROM lessons WHERE id=?").get(id) });
const PORTAL = "**1) Einstieg**\n- Karikatur\n**2) Partnerarbeit**\n- ~~M1~~ lesen";

test("Spalten additiv; Connector: Schema und Beschreibung, speichern (Zeitpunkt, Fingerabdruck), Rückmeldung, leer löscht, zu lang und Grundschule abgelehnt; Anweisungen unverändert", async () => {
  for (const [col, def] of [["teacher_knowledge", "TEXT NOT NULL DEFAULT ''"], ["teacher_knowledge_at", "INTEGER"], ["teacher_knowledge_plan", "TEXT"]])
    assert.ok(COLUMNS.some(([t, c, d]) => t === "lessons" && c === col && d === def), col);
  const c = await base();
  const tools = (await mcp(c, "tools/list", {})).tools, ul = tools.find((t) => t.name === "update_lesson");
  const p = ul.inputSchema.properties.fachwissen_lehrkraft;
  assert.deepEqual([p.type, p.maxLength], ["string", KN.KNOWLEDGE_MAX]);
  for (const x of ["Nur Gymnasium (Jahrgang 5 bis Q4, nicht Grundschule)", "nie für Schüler:innen sichtbar", "Etwa 150 bis 300 Wörter", "Podcast", "Leer = löschen."]) assert.ok(p.description.includes(x), x);
  assert.ok(ul.description.includes("Mit fachwissen_lehrkraft speicherst du – nur in Sitzungen am Gymnasium (Jahrgang 5 bis Q4) – das „Fachwissen für die Lehrkraft“"));
  const init = await mcp(c, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.ok(!init.instructions.includes("Fachwissen") && init.instructions.length === 5638, "Server-Anweisungen byte-gleich");
  const l = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Gewaltenteilung", date: "2026-12-08", startTime: "08:00", durationMin: 45 }, c.now);
  await L.savePortal(c.db, l.id, PORTAL, null, "claude", c.now);
  let r = await tool(c, "update_lesson", { lesson_id: l.id, zusammenfassung_lehrkraft: "Zu Beginn eine Karikatur.", fachwissen_lehrkraft: "  " + KNOW + "  " });
  assert.ok(!r.isError, r.text);
  assert.ok(r.text.includes(" Fachwissen für die Lehrkraft gespeichert (" + KN.knowledgeWords(KNOW) + " Wörter, beginnt mit „" + KNOW.slice(0, 77).trimEnd() + " …“). " +
    "Unterricks zeigt es der Lehrkraft in der Sitzung und nimmt es in den Podcast zu ihrem Unterrichtstag auf."), r.text);
  assert.ok(r.text.includes("Es ist kürzer als vorgesehen"), "unter 100 Wörtern: Hinweis");
  assert.deepEqual(row(c, l.id), { t: KNOW, at: NOW, fp: S.planFingerprint(PORTAL) });
  assert.equal(r.data.lesson.teacherKnowledge, KNOW);
  // Form und Länge
  r = await tool(c, "update_lesson", { lesson_id: l.id, fachwissen_lehrkraft: "**Gewaltenteilung**\n- Legislative\n- Exekutive" });
  assert.ok(r.text.includes("Achtung: Das Fachwissen erscheint als schlichter Text – schreibe es ohne Markdown, Schulportal-Zeichen, Verweise [[pdf:…]], Aufzählungszeichen und Tabellen."));
  r = await tool(c, "update_lesson", { lesson_id: l.id, fachwissen_lehrkraft: "Wort ".repeat(400) });
  assert.ok(r.text.includes("Es ist länger als vorgesehen (etwa 150 bis 300 Wörter) – kürze es, wenn möglich."));
  r = await tool(c, "update_lesson", { lesson_id: l.id, fachwissen_lehrkraft: "x".repeat(KN.KNOWLEDGE_MAX + 1) });
  assert.deepEqual([r.isError, r.text], [true, "Das „Fachwissen für die Lehrkraft“ ist zu lang (3001 Zeichen, höchstens 3000) – bitte kürzen."]);
  r = await tool(c, "update_lesson", { lesson_id: l.id, fachwissen_lehrkraft: "   " });
  assert.deepEqual([r.isError, r.text], [false, "Gespeichert. Fachwissen für die Lehrkraft gelöscht."]);
  assert.deepEqual(row(c, l.id), { t: "", at: null, fp: null });
  assert.equal((await tool(c, "update_lesson", { lesson_id: l.id, fachwissen_lehrkraft: 5 })).isError, true);
  // ohne das Feld: Rückmeldung wie bisher
  assert.equal((await tool(c, "update_lesson", { lesson_id: l.id, thema: "Gewalten" })).text, "Gespeichert.");
  // Grundschule: klare Meldung, nichts gespeichert
  const course = (await call(c, GS.routeGsCourseCreate, "POST", "/x", { grade: 2, classes: ["a"], religion: true, weekdays: [{ day: 1, minutes: 45, time: "09:50" }] })).data.course;
  const g = await L.createLesson(c.db, { subject: "gs", klass: course.id, title: "Josef", date: "2026-12-07", startTime: "09:50" }, c.now);
  r = await tool(c, "update_lesson", { lesson_id: g.id, fachwissen_lehrkraft: KNOW, zusammenfassung_lehrkraft: "Sitzkreis." });
  assert.deepEqual([r.isError, r.text], [true, KN.KNOWLEDGE_ONLY_GYM + " Lass fachwissen_lehrkraft bei dieser Sitzung weg."]);
  assert.equal(row(c, g.id).t, "");
  assert.equal((await call(c, L.routeLessonPatch, "PATCH", "/x", { teacherKnowledge: "x" }, g.id)).status, 400);
  const gd = (await call(c, L.routeLessonGet, "GET", "/x", undefined, g.id)).data.lesson;
  assert.ok(!("teacherKnowledge" in gd), "Grundschule: kein Feld");
  assert.ok(!(await tool(c, "get_lesson", { lesson_id: g.id })).text.includes(KN.KNOWLEDGE_TITLE));
});

test("get_lesson: Abschnitt direkt nach der Zusammenfassung (leer mit Aufforderung, Text mit Stand, Hinweis bei geändertem Eintrag – nicht beim Zwischenstopp)", async () => {
  const c = await base();
  const l = await L.createLesson(c.db, { subject: "ethik", klass: "Q2-GK", title: "Glück", date: "2026-12-08", startTime: "08:00" }, c.now);
  let g = await tool(c, "get_lesson", { lesson_id: l.id });
  assert.ok(g.text.includes("\n## Fachwissen für die Lehrkraft\n(noch leer – schreibe es mit update_lesson und fachwissen_lehrkraft, etwa 150 bis 300 Wörter, sobald du Unterrichtsinhalte dieser Sitzung ablegst)\n"));
  assert.ok(g.text.indexOf("## " + S.TEACHER_SUMMARY_TITLE) < g.text.indexOf("## Fachwissen für die Lehrkraft") && g.text.indexOf("## Fachwissen für die Lehrkraft") < g.text.indexOf("## Kurzplan für die Lehrkraft"));
  await L.savePortal(c.db, l.id, PORTAL, null, "claude", c.now);
  await tool(c, "update_lesson", { lesson_id: l.id, fachwissen_lehrkraft: KNOW });
  g = await tool(c, "get_lesson", { lesson_id: l.id });
  assert.ok(g.text.includes("\n## Fachwissen für die Lehrkraft\n" + KNOW + "\n(Stand: 06.12.2026, 11:00 Uhr)\n"), g.text.slice(g.text.indexOf("## Fachwissen"), g.text.indexOf("## Fachwissen") + 600));
  await L.savePortal(c.db, l.id, S.insertStop(PORTAL, 2).text, null, "lehrkraft", c.now);
  assert.ok(!(await tool(c, "get_lesson", { lesson_id: l.id })).text.includes("passe das Fachwissen"), "Zwischenstopp ändert nichts");
  await L.savePortal(c.db, l.id, PORTAL + "\n**3) Diskussion**", null, "lehrkraft", c.now);
  assert.ok((await tool(c, "get_lesson", { lesson_id: l.id })).text.includes("Achtung: Der Schulportal-Eintrag wurde danach geändert – passe das Fachwissen mit update_lesson (fachwissen_lehrkraft) an, wenn sich die Inhalte der Stunde geändert haben."));
});

test("Erinnerung in save_schulportal_entry: fehlt bzw. passt nicht mehr – nicht bei passendem, nicht während einer Vertretung, nie in der Grundschule (save_verlaufsplan)", async () => {
  const c = await base();
  const l = await L.createLesson(c.db, { subject: "powi", klass: "9C", title: "Macht", date: "2026-12-08", startTime: "08:00" }, c.now);
  await tool(c, "update_lesson", { lesson_id: l.id, zusammenfassung_lehrkraft: "Kurz." });
  let r = await tool(c, "save_schulportal_entry", { lesson_id: l.id, text: PORTAL });
  assert.ok(r.text.endsWith(KN.KNOWLEDGE_MISSING), r.text);
  assert.equal(KN.KNOWLEDGE_MISSING, " Schreibe zum Schluss auch das „Fachwissen für die Lehrkraft“ mit update_lesson (fachwissen_lehrkraft) – es fehlt in dieser Sitzung noch.");
  await tool(c, "update_lesson", { lesson_id: l.id, fachwissen_lehrkraft: KNOW });
  r = await tool(c, "save_schulportal_entry", { lesson_id: l.id, text: S.insertStop(PORTAL, 2).text });
  assert.ok(!r.text.includes("Fachwissen"), r.text);
  r = await tool(c, "save_schulportal_entry", { lesson_id: l.id, text: PORTAL + "\n**3) Sicherung**" });
  assert.ok(r.text.includes(KN.KNOWLEDGE_OLD), r.text);
  c.db.raw.prepare("INSERT INTO substitutes(lesson_id, status, proposal, archive, created_at, updated_at) VALUES(?, 'aktiv', '{}', '{}', ?, ?)").run(l.id, c.now, c.now);
  r = await tool(c, "save_schulportal_entry", { lesson_id: l.id, text: "**1) Vertretung**" });
  assert.ok(!r.text.includes("Fachwissen"), r.text);
  const course = (await call(c, GS.routeGsCourseCreate, "POST", "/x", { grade: 3, classes: ["b"], religion: true, weekdays: [{ day: 2, minutes: 45, time: "08:00" }] })).data.course;
  const g = await L.createLesson(c.db, { subject: "gs", klass: course.id, title: "Mose", date: "2026-12-08", startTime: "08:00" }, c.now);
  r = await tool(c, "save_verlaufsplan", { lesson_id: g.id, text: "**1) Sitzkreis (10 Min.)**\n- Lied" });
  assert.ok(!r.isError && !r.text.includes("Fachwissen"), r.text);
});

test("Sitzungsseite (PATCH): Stand und Fingerabdruck, 409 bei inzwischen anders gespeicherter Fassung, „Meine Fassung“ ohne Stand; GET nur am Gymnasium; die Liste der Sitzungen ohne", async () => {
  const c = await base();
  const l = await L.createLesson(c.db, { subject: "evrel", klass: "8-K", title: "Psalmen", date: "2026-12-08", startTime: "08:00" }, c.now);
  await L.savePortal(c.db, l.id, "**1) Einstieg**", null, "lehrkraft", c.now);
  const patch = (body) => call(c, L.routeLessonPatch, "PATCH", "/x", body, l.id);
  let r = await patch({ teacherKnowledge: "Erste Fassung.", teacherKnowledgeBase: null });
  assert.deepEqual([r.status, r.data.lesson.teacherKnowledge, r.data.lesson.teacherKnowledgeAt, r.data.lesson.teacherKnowledgePlan], [200, "Erste Fassung.", NOW, S.planFingerprint("**1) Einstieg**")]);
  c.now = NOW + 60e3;
  await tool(c, "update_lesson", { lesson_id: l.id, fachwissen_lehrkraft: "Fassung von Claude." });
  r = await patch({ teacherKnowledge: "Meine Fassung.", teacherKnowledgeBase: NOW });
  assert.deepEqual([r.status, r.data.code, r.data.current], [409, "knowledge_conflict", { text: "Fassung von Claude.", at: NOW + 60e3, plan: S.planFingerprint("**1) Einstieg**") }]);
  assert.equal(row(c, l.id).t, "Fassung von Claude.");
  r = await patch({ teacherKnowledge: "Meine Fassung.", teacherKnowledgeBase: NOW + 60e3 });
  assert.equal(r.status, 200);
  r = await patch({ teacherKnowledge: "Doch meine." });
  assert.deepEqual([r.status, row(c, l.id).t], [200, "Doch meine."]);
  assert.equal((await patch({ teacherKnowledge: "x", teacherKnowledgeBase: "gestern" })).status, 400);
  assert.equal((await patch({ teacherKnowledge: "y".repeat(KN.KNOWLEDGE_MAX + 1) })).status, 400);
  // gleichzeitig die Zusammenfassung mit ihrem Stand: beide Wächter, die Zusammenfassung meldet sich wie bisher
  r = await patch({ teacherSummary: "Z.", teacherSummaryBase: 1 });
  assert.equal(r.data.code, "summary_conflict");
  const d = await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id);
  assert.equal(d.data.lesson.teacherKnowledge, "Doch meine.");
  const list = await call(c, L.routeLessonsList, "GET", "/api/teacher/lessons?subject=evrel&klass=8-K");
  assert.ok(!JSON.stringify(list.data).includes("Doch meine."));
});

test("Nie für Schüler:innen: Code einlösen, Schüleransicht; nur bestimmte Module kennen das Fachwissen; eine Sitzung nur mit Fachwissen ist nicht „leer“", async () => {
  const c = await base();
  const secret = "FACHWISSENGEHEIM Artikel 20";
  const day = new Date(c.now - 864e5).toISOString().slice(0, 10);
  const l = await L.createLesson(c.db, { subject: "powi", klass: "Q2-GK", title: "Gewaltenteilung", date: day, startTime: "08:00", durationMin: 90 }, c.now - 864e5);
  await call(c, L.routeLessonPatch, "PATCH", "/x", { teacherKnowledge: secret, homework: "Lies M3." }, l.id);
  c.db.raw.prepare("INSERT INTO student_devices(id, token_hash, klass, subject, created_at, last_seen, auth_until) VALUES(?, ?, 'Q2-GK', 'powi', ?, ?, ?)").run(DEV, await sha256Hex(STOKEN), c.now, c.now, c.now + 3600e3);
  const join = await scall(c, ST.routeStudentJoin, "POST", "/api/student/join", { code: l.code });
  const me = await scall(c, ST.routeStudentMe, "GET", "/api/student/me");
  const sv = await scall(c, ST.routeStudentLesson, "GET", "/api/student/lessons/" + l.id, undefined, l.id);
  assert.deepEqual([join.status, me.status, sv.status], [200, 200, 200]);
  for (const x of [join.data, me.data, sv.data]) assert.ok(!JSON.stringify(x).includes("FACHWISSENGEHEIM") && !JSON.stringify(x).includes("teacherKnowledge"));
  const root = new URL("../../", import.meta.url), uses = [];
  for (const dir of ["worker", "public"]) for (const f of readdirSync(new URL(dir + "/", root)).filter((x) => x.endsWith(".js")).sort())
    if (/teacher_knowledge|teacherKnowledge|fachwissen_lehrkraft|KNOWLEDGE_ARG|knowledgeCard/.test(readFileSync(new URL(dir + "/" + f, root), "utf8"))) uses.push(dir + "/" + f);
  assert.deepEqual(uses, ["worker/colleagues.js", "worker/db.js", "worker/lessons.js", "worker/mcp.js", "worker/podcast.js", "worker/units.js",
    "public/knowledge.js", "public/knowledgecard.js", "public/lessonzip.js", "public/session.js", "public/sessionfile.js", "public/sessionio.js", "public/sharelib.js"]);
  for (const f of ["worker/student.js", "worker/parents.js", "worker/beamer.js", "worker/live.js", "public/beamer.js", "public/presenter.js", "public/parents.js", "public/app.js"])
    assert.ok(!/knowledge|KNOWLEDGE|Fachwissen für die Lehrkraft/.test(src(f)), f);
  // EMPTY_LESSON (gemeinsamer Ausdruck, beim Überarbeiten einer Einheit): die Spalte wird direkt gesetzt
  const course = (await call(c, GS.routeGsCourseCreate, "POST", "/x", { grade: 2, classes: ["a"], religion: true, weekdays: [{ day: 2, minutes: 45, time: "08:00" }] })).data.course;
  const unitId = (await call(c, U.routeUnitCreate, "POST", "/x", { subject: "gs", klass: course.id, title: "Josef", params: { start: "2026-12-08", end: "2026-12-08", weekdays: [{ day: 2, minutes: 45, time: "08:00" }] } })).data.unit.id;
  const e = await L.createLesson(c.db, { subject: "gs", klass: course.id, title: "Leer", date: "2026-12-08", unitId, unitRow: "aaaaaaaa" }, c.now);
  c.db.raw.prepare("DELETE FROM chat WHERE lesson_id=?").run(e.id);
  assert.equal((await U.linkedLessons(c.db, unitId, true))[0].hasContent, false);
  c.db.raw.prepare("UPDATE lessons SET teacher_knowledge='Etwas.' WHERE id=?").run(e.id);
  assert.equal((await U.linkedLessons(c.db, unitId, true))[0].hasContent, true);
});

test("Sitzungsdatei: Fachwissen reist mit (veraltet bleibt veraltet), ohne in der Datei geleert, nur am Gymnasium; ältere Dateien bleiben gleich", async () => {
  const IO = await import("../../public/sessionio.js");
  const detail = (lesson) => ({ lesson: { id: "l1", subject: "powi", klass: "8B", title: "Macht", topic: "Macht", date: "2026-12-08", portal: PORTAL, ...lesson }, files: [], drafts: [], sheets: [], messages: [] });
  const read = async (lesson) => (await IO.readSessionZip((await IO.buildSessionZip(detail(lesson), { fb: null })).bytes)).data;
  let data = await read({ teacherKnowledge: KNOW, teacherKnowledgePlan: S.planFingerprint(PORTAL) });
  assert.equal(data.lesson.teacherKnowledge, KNOW);
  assert.ok(!("teacherKnowledgeOutdated" in data.lesson));
  data = await read({});
  assert.ok(!("teacherKnowledge" in data.lesson), "ohne Fachwissen: die Datei bleibt, wie sie war");
  data = await read({ teacherKnowledge: "Altes Wissen am 08.12.2026.", teacherKnowledgePlan: S.planFingerprint("**1) Früher**") });
  assert.equal(data.lesson.teacherKnowledgeOutdated, true);
  assert.equal(SF.cleanSessionFile({ kind: SF.SESSION_FILE.kind, v: SF.SESSION_FILE.v, source: {}, lesson: { teacherKnowledge: "z".repeat(5000) } }).lesson.teacherKnowledge.length, KN.KNOWLEDGE_MAX);
  const c = await base();
  const l = await L.createLesson(c.db, { subject: "powi", klass: "9C", title: "Wahlen", date: "2026-12-15" }, c.now);
  const cur = (await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data.lesson;
  let p = IO.planSessionImport(data, cur);
  assert.deepEqual([p.lesson.teacherKnowledge, p.lesson.teacherKnowledgeOutdated], ["Altes Wissen am 15.12.2026.", true], "Datumsangaben angepasst");
  await call(c, L.routeLessonImport, "POST", "/x", { lesson: p.lesson, chat: [] }, l.id);
  let imp = (await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data.lesson;
  assert.deepEqual([imp.teacherKnowledge, imp.teacherKnowledgePlan], ["Altes Wissen am 15.12.2026.", S.PLAN_FINGERPRINT_STALE]);
  p = IO.planSessionImport(await read({ teacherKnowledge: KNOW, teacherKnowledgePlan: S.planFingerprint(PORTAL) }), cur);
  await call(c, L.routeLessonImport, "POST", "/x", { lesson: p.lesson, chat: [] }, l.id);
  assert.deepEqual(row(c, l.id), { t: KNOW, at: NOW, fp: S.planFingerprint(PORTAL) });
  p = IO.planSessionImport(await read({}), cur);
  assert.equal(p.lesson.teacherKnowledge, "");
  await call(c, L.routeLessonImport, "POST", "/x", { lesson: p.lesson, chat: [] }, l.id);
  assert.deepEqual(row(c, l.id), { t: "", at: null, fp: null }, "ohne Fachwissen in der Datei: geleert (beschriebe die alte Planung)");
});

test("„Alle Unterlagen“ und Teilen-Ordner (planBlocks): Fachwissen direkt nach der Zusammenfassung; Freigabe-Link für Kolleg:innen zeigt es (nur Gymnasium)", async () => {
  const b = SH.planBlocks({ L: { title: "Macht", portal: PORTAL, homework: "", teacherSummary: "Kurz.", teacherKnowledge: KNOW, durationMin: 45 }, n: 1 });
  const i = b.findIndex((x) => x.t === "h" && x.text === "Zusammenfassung der Sitzung für die Lehrkraft"), k = b.findIndex((x) => x.t === "h" && x.text === KN.KNOWLEDGE_TITLE);
  assert.ok(i > 0 && k === i + 2, "direkt nach der Zusammenfassung (ein Absatz)");
  assert.deepEqual(b.slice(k + 1).map((x) => x.runs[0].text), KNOW.split("\n\n"));
  assert.deepEqual(SH.planBlocks({ L: { title: "Macht", portal: PORTAL, teacherSummary: "Kurz." }, n: 1 }), SH.planBlocks({ L: { title: "Macht", portal: PORTAL, teacherSummary: "Kurz.", teacherKnowledge: "  " }, n: 1 }));
  const lz = src("public/lessonzip.js");
  assert.ok(lz.includes("teacherKnowledge: away ? L.teacherKnowledge || \"\" : \"\"") && lz.includes("{ ...L, teacherSummary: \"\", teacherKnowledge: \"\" }") && lz.includes("KNOWLEDGE_STALE"));
  // Freigabe-Link (Nachtrag 51): Ansicht der Sitzung mit Fachwissen; die Seite zeigt es unter der Zusammenfassung
  const out = KL.colleagueLessonOut({ id: "a".repeat(16), subject: "powi", klass: "8B", portal: PORTAL, homework: "", teacher_summary: "Kurz.", teacher_knowledge: KNOW, teacher_plan: null }, [], []);
  assert.equal(out.knowledge, KNOW);
  assert.ok(!("knowledge" in KL.colleagueLessonOut({ id: "a".repeat(16), subject: "powi", klass: "8B", portal: "", teacher_summary: "", teacher_knowledge: "", teacher_plan: null }, [], [])));
  assert.ok(!("knowledge" in KL.colleagueLessonOut({ id: "a".repeat(16), subject: "gs", klass: "gs12345678", portal: "", teacher_summary: "", teacher_knowledge: "X", teacher_plan: null }, [], [])));
  const el = CV.lessonDom("t".repeat(32), { ...out, files: [], sheets: [], teacherPlan: [] }, false);
  const hs = [...el.querySelectorAll("h4")].map((x) => x.textContent);
  assert.deepEqual(hs.slice(0, 2), ["Zusammenfassung der Sitzung für die Lehrkraft", KN.KNOWLEDGE_TITLE]);
  assert.equal([...el.querySelectorAll(".kl-sec")][1].querySelector("p").textContent, KNOW);
});

test("Podcast: Grundlage mit Fachwissen (nur Gymnasium, nicht bei Vertretung), Quelltext mit Abschnitt je Sitzung, Steueranweisung ≤ 500 Zeichen; ohne Fachwissen byte-gleich", async () => {
  const c = await base();
  c.now = Date.UTC(2026, 11, 7, 6, 0);   // Montag, 07.12.2026, 7:00 Uhr
  const mk = async (o) => { const l = await L.createLesson(c.db, { subject: "powi", klass: "8A", title: "Stunde", date: "2026-12-07", durationMin: 45, ...o }, c.now); return l; };
  const a = await mk({ startTime: "08:00" }), b = await mk({ klass: "9B", startTime: "09:40" }), s = await mk({ klass: "10C", startTime: "11:30" });
  await call(c, L.routeLessonPatch, "PATCH", "/x", { teacherSummary: "Blitzlicht zur Wahl.", teacherKnowledge: KNOW }, a.id);
  await call(c, L.routeLessonPatch, "PATCH", "/x", { teacherSummary: "Ohne Fachwissen." }, b.id);
  await call(c, L.routeLessonPatch, "PATCH", "/x", { teacherSummary: "Vertretung.", teacherKnowledge: "NICHT IM PODCAST" }, s.id);
  c.db.raw.prepare("INSERT INTO substitutes(lesson_id, status, proposal, created_at, updated_at) VALUES(?, 'aktiv', '{}', 1, 1)").run(s.id);
  const reqP = new Request("https://unterricks.test/api/teacher/podcast/plan", { headers: { Authorization: "Bearer " + TOKEN } });
  const r = await (await W.routePodcastPlan({ ...c, request: reqP, waitUntil: () => {} })).json();
  const plan = r.plans.find((x) => x.date === "2026-12-07");
  assert.deepEqual(plan.sessions.map((x) => [x.klass, x.knowledge || null]), [["8A", KNOW], ["9B", null], ["10C", null]]);
  assert.ok(!JSON.stringify(r).includes("NICHT IM PODCAST"));
  const source = PL.podcastSource(plan);
  assert.ok(source.text.includes("Blitzlicht zur Wahl.\n" + PL.PODCAST_KNOWLEDGE_HEAD + "\n" + KNOW + "\n\nStunde 2 von 2: "), source.text);
  assert.equal(PL.PODCAST_KNOWLEDGE_HEAD, "Fachwissen für die Lehrkraft zu dieser Stunde (Grundzüge des Fachwissens, das sie braucht, um die Inhalte zu erklären):");
  assert.deepEqual(source.used.map((u) => !!u.knowledge), [true, false]);
  // ohne Fachwissen: Quelltext byte-gleich (wie ohne das Feld)
  const noK = { ...plan, sessions: plan.sessions.map(({ knowledge, ...x }) => x) };
  assert.equal(PL.podcastSource(noK).text, source.text.replace("\n" + PL.PODCAST_KNOWLEDGE_HEAD + "\n" + KNOW, ""));
  // Steueranweisung
  assert.equal(PL.podcastSteer(source), PL.PODCAST_STEER_KNOWLEDGE);
  assert.equal(PL.podcastSteer(PL.podcastSource(noK)), PL.PODCAST_STEER);
  assert.ok(PL.PODCAST_STEER_KNOWLEDGE.length <= PL.PODCAST_STEER_MAX, PL.PODCAST_STEER_KNOWLEDGE.length + " Zeichen");
  assert.equal(PL.PODCAST_STEER_KNOWLEDGE, PL.PODCAST_STEER.replace("Halte die Folge kurz", "Erkläre außerdem zu jeder Stunde mit „Fachwissen für die Lehrkraft“ in Grundzügen das Fachwissen, das sie zum Erklären braucht. Halte die Folge kurz"));
  assert.ok(PL.PODCAST_STEER_KNOWLEDGE.includes("höchstens 12 bis 15 Minuten") && PL.PODCAST_STEER_KNOWLEDGE.includes("Namen"));
  const task = PL.podcastTask("2026-12-07", source.text, PL.podcastSteer(source));
  assert.ok(task.includes("genau diesen Text ein: „" + PL.PODCAST_STEER_KNOWLEDGE + "“") && task.includes(KNOW.split("\n\n")[0]));
  assert.equal(PL.podcastTask("2026-12-07", source.text), PL.podcastTask("2026-12-07", source.text, PL.PODCAST_STEER), "ohne Angabe wie bisher");
  // Grenzen: 8 Sitzungen mit langer Zusammenfassung und langem Fachwissen → höchstens 20 000 Zeichen; eine Sitzung: beides ganz
  const long = "Wort ".repeat(S.TEACHER_SUMMARY_MAX / 5).trim(), longK = "Fach ".repeat(KN.KNOWLEDGE_MAX / 5).trim();
  const sess = (o) => ({ id: "x", head: "Kopf", summary: long, knowledge: longK, ...o });
  const big = PL.podcastSource({ date: "2026-12-07", sessions: Array.from({ length: 8 }, () => sess()) });
  assert.ok(big.text.length <= PL.PODCAST_SOURCE_MAX, big.text.length + " Zeichen");
  assert.ok(big.used.every((u) => u.cut && u.knowledge));
  const one = PL.podcastSource({ date: "2026-12-07", sessions: [sess({ summary: "Kurz." })] });
  assert.ok(!one.used[0].cut && one.text.includes(longK), "eine Sitzung: ganzes Fachwissen (3000 Zeichen)");
  const two = PL.podcastSource({ date: "2026-12-07", sessions: [sess(), sess()] });
  assert.ok(!two.used.some((u) => u.cut), "zwei Sitzungen: beides ganz");
  const five = PL.podcastSource({ date: "2026-12-07", sessions: Array.from({ length: 5 }, () => sess({ summary: "Satz. ".repeat(250).trim(), knowledge: "Fach ".repeat(300).trim() })) });
  assert.ok(!five.used.some((u) => u.cut) && five.text.length <= PL.PODCAST_SOURCE_MAX, "fünf Stunden mit üblichen Längen: nichts gekürzt (" + five.text.length + ")");
});

/* ---------- Oberfläche (public/knowledgecard.js, public/inclass.js) im Browser-Ersatz ---------- */
const $ = (s, root = document) => root.querySelector(s);
function mount({ lesson = {}, plan = PORTAL, routes = [] } = {}) {
  const calls = [];
  globalThis.__tapi = async (method, path, o = {}) => {
    calls.push({ method, path, body: o.body });
    for (const [re, fn] of routes) { const m = re.exec(method + " " + path); if (m) return fn(m, o.body || {}); }
    throw new ApiError("nicht nachgebildet: " + method + " " + path, 404, { code: "not_found" });
  };
  const st = { lesson: { id: "l1", subject: "powi", klass: "8B", date: "2026-12-08", startTime: "08:00", portal: plan, teacherKnowledge: "", teacherKnowledgeAt: null, teacherKnowledgePlan: null, ...lesson } };
  const state = { plan, changes: 0 };
  const card = KC.knowledgeCard({ id: "l1", L: () => st.lesson, planText: () => state.plan, onChange: () => state.changes++ });
  const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(card.el);
  const visible = (el) => !!el && !el.classList.contains("hidden");
  const btn = (t) => [...card.el.querySelectorAll("button")].find((b) => b.textContent === t && visible(b));
  return { card, st, state, calls, visible, btn };
}

test("Karte: aufklappbar (zugeklappt), Kopf mit Wortzahl, Absätze nur als Text, Stand, leer mit Hinweis, Hinweis bei geändertem Eintrag (nicht beim Zwischenstopp)", () => {
  const m = mount({ lesson: { teacherKnowledge: KNOW + "\n<b>kein HTML</b>", teacherKnowledgeAt: Date.parse("2026-12-06T13:05:00Z"), teacherKnowledgePlan: S.planFingerprint(PORTAL) } });
  const el = m.card.el;
  assert.deepEqual([el.tagName, el.id, el.classList.contains("fold"), el.open === true], ["DETAILS", "knowfold", true, false]);
  assert.equal($("summary h2", el).textContent, "Fachwissen für die Lehrkraft");
  assert.equal($("#know-badge").textContent, KN.knowledgeWords(KNOW + "\n<b>kein HTML</b>") + " Wörter");
  assert.deepEqual([...$("#know-text").querySelectorAll("p")].map((p) => p.textContent), [KNOW.split("\n\n")[0], KNOW.split("\n\n")[1] + "\n<b>kein HTML</b>"]);
  assert.equal($("#know-text").querySelectorAll("b").length, 0);
  assert.match(el.querySelector(".know-meta").textContent, /^Stand: 06\.12\.2026, 14:05 Uhr · \d+ Wörter$/);
  assert.equal(el.querySelector(".know-intro").textContent, KN.KNOWLEDGE_INTRO);
  assert.ok(!m.visible(el.querySelector(".know-note")));
  m.state.plan = S.insertStop(PORTAL, 2).text; m.card.paintNote();
  assert.ok(!m.visible(el.querySelector(".know-note")), "Zwischenstopp ändert nichts");
  m.state.plan = PORTAL + "\n**3) Neu**"; m.card.paintNote();
  assert.ok(m.visible(el.querySelector(".know-note")) && el.querySelector(".know-note").textContent === KN.KNOWLEDGE_STALE);
  assert.ok($("#know-badge").textContent.endsWith(" · Planung danach geändert"));
  const e = mount();
  assert.ok(e.visible(e.card.el.querySelector(".know-empty")) && !e.visible($("#know-text")));
  assert.equal(e.card.el.querySelector(".know-empty").textContent, "Noch kein Fachwissen. Claude schreibt es, wenn Sie die Planung im Chat ablegen lassen – oder Sie tragen es selbst ein.");
  assert.equal($("#know-badge").textContent, "noch leer");
});

test("Karte: Bearbeiten → Textfeld mit Fokus, Speichern mit Stand, Fokus zurück; 409 → Rückfrage, „Meine Fassung speichern“ ohne Stand; von außen nie in die Bearbeitung", async () => {
  let saved = null, conflictOnce = true;
  const m = mount({ lesson: { teacherKnowledge: "Alt.", teacherKnowledgeAt: 1000, teacherKnowledgePlan: S.planFingerprint(PORTAL) }, routes: [[/^PATCH \/api\/teacher\/lessons\/l1$/, (_, b) => {
    if (b.teacherKnowledgeBase !== undefined && conflictOnce) { conflictOnce = false; throw new ApiError("geändert", 409, { code: "knowledge_conflict", current: { text: "Von Claude.", at: 2000, plan: "p1:00000000" } }); }
    saved = b; return { ok: true, lesson: { teacherKnowledge: String(b.teacherKnowledge).trim(), teacherKnowledgeAt: 3000, teacherKnowledgePlan: S.planFingerprint(PORTAL) } };
  }]] });
  m.card.el.open = true;
  const edit = $("#know-edit-btn");
  D.userClick(edit);
  assert.ok(m.visible($("#know-edit")) && document.activeElement === $("#know-ta") && $("#know-ta").value === "Alt.");
  assert.equal($("#know-count").textContent, "4 von 3.000 Zeichen · 1 Wörter");
  $("#know-ta").value = "Neu von mir."; D.fire($("#know-ta"), "input");
  D.userClick(m.btn("Speichern"));
  await D.sleep(10);
  const modal = document.querySelector(".modal");
  assert.ok(modal && modal.textContent.includes("Das Fachwissen wurde inzwischen geändert") && modal.textContent.includes("Von Claude."));
  assert.equal(m.calls.filter((x) => x.method === "PATCH")[0].body.teacherKnowledgeBase, 1000);
  [...modal.querySelectorAll("button")].find((b) => b.textContent === "Meine Fassung speichern").click();
  await D.sleep(10);
  assert.deepEqual(saved, { teacherKnowledge: "Neu von mir." });
  assert.deepEqual([...$("#know-text").querySelectorAll("p")].map((p) => p.textContent), ["Neu von mir."]);
  assert.equal(document.activeElement, edit);
  assert.ok(m.state.changes > 0, "„Ich bin jetzt im Unterricht“ erfährt davon");
  // von außen während der Bearbeitung: erst nach dem Schließen
  D.userClick(edit);
  $("#know-ta").value = "Entwurf"; D.fire($("#know-ta"), "input");
  assert.equal(m.card.dirty(), true);
  m.card.update({ teacherKnowledge: "Neu von Claude.", teacherKnowledgeAt: 4000, teacherKnowledgePlan: null });
  assert.equal($("#know-ta").value, "Entwurf");
  D.userClick(m.btn("Abbrechen")); await D.sleep(5);
  [...document.querySelector(".modal").querySelectorAll("button")].find((b) => b.textContent === "Verwerfen").click();
  await D.sleep(5);
  assert.deepEqual([...$("#know-text").querySelectorAll("p")].map((p) => p.textContent), ["Neu von Claude."]);
  assert.equal(globalThis.__domErrors.length, 0, globalThis.__domErrors.join("\n"));
});

test("„Ich bin jetzt im Unterricht“ (Gymnasium): Fachwissen zugeklappt unter dem Verlaufsplan, nur mit Text; folgt Änderungen; ohne api.knowledge (Grundschule) nichts", async () => {
  if (globalThis.__leave) globalThis.__leave();
  globalThis.__tapi = async (method, path) => { if (method === "GET" && /\/live$/.test(path)) return { live: { t: "state", active: false } }; throw new ApiError("nicht nachgebildet", 404, { code: "not_found" }); };
  let know = "";
  const on = { plan: new Set(), files: new Set(), knowledge: new Set() };
  const api = (o = {}) => ({ kind: "gym", id: "0123456789abcdef", st: { files: [], sheets: [] }, selbstlern: () => false, on: (k, fn) => { on[k].add(fn); return () => on[k].delete(fn); },
    planText: () => PORTAL, paintPlan: () => {}, planState: null, teacherPlan: () => null, stopMenu: () => {}, insertStop: () => {}, dropStop: () => {}, stopNext: () => null,
    openActs: () => ({ acts: [], meta: "" }), homework: document.createElement("section"), annotated: () => null, pres: () => null, startLive: () => {}, knowledge: () => know, ...o });
  const v = IC.inClassView(api());
  const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(v.el);
  try {
    const box = $("#ic-know");
    assert.ok(box && box.tagName === "DETAILS" && box.classList.contains("hidden") && !box.hasAttribute("open"), "ohne Text verborgen");
    assert.ok($("#ic-plancard").nextSibling === box && box.nextSibling === $("#ic-material"), "zwischen Verlaufsplan und Material");
    know = KNOW;
    for (const f of on.knowledge) f();
    assert.ok(!box.classList.contains("hidden") && !box.hasAttribute("open"));
    assert.equal($("summary h2", box).textContent, KN.KNOWLEDGE_TITLE);
    assert.deepEqual([...$("#ic-know-text").querySelectorAll("p")].map((p) => p.textContent), KNOW.split("\n\n"));
    assert.equal($("#ic-know-badge").textContent, KN.knowledgeWords(KNOW) + " Wörter");
  } finally { v.destroy(); }
  const g = IC.inClassView(api({ knowledge: undefined }));
  assert.equal(g.el.querySelector("#ic-know"), null);
  g.destroy();
  const s = src("public/session.js");
  assert.ok(s.includes("knowledge: know ? () => L().teacherKnowledge || \"\" : null") && s.includes("onChange: () => icEmit(\"knowledge\")"));
  assert.ok(s.includes("planCard, know ? know.el : null, portalHw"), "Sitzungsseite: unter „Stunde mit Claude planen“, vor Schulportal-Eintrag und Hausaufgabe");
});
