// Nachtrag 66 (Wunsch der Lehrkraft vom 02.12.2026): Das KI-Feedback des Feibeitsblatts gleicht die Antworten nur noch mit der bestätigten Checkliste ab – ohne sie
// gibt es zu Text- und Tabellenaufgaben keines; nach der Abgabe gibt es statt einer finalen KI-Rückmeldung eine Lösungs-PDF mit Checkliste, Musterlösung je Aufgabe,
// „Informationen zur Sachlage“ und Fachbegriffen. Unterricks plant beides mit (propose_feibeitsblatt: checkliste, musterloesung, sachlage, fachbegriffe), übernimmt es in
// den Entwurf (normalizeFbDraft), überträgt es beim Anlegen (PUT …/checklist und …/solution) und bietet Fehlendes nach dem Anlegen und an verknüpften Blättern an.
// Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const { installDom } = await import("./fake-dom.mjs");
const D = installDom({ hash: "#/lk/s/x" });
const S = await import("../../public/shared.js");
const P = await import("../../public/planning.js");
const SL = await import("../../public/selbstlern.js");
const C = await import("../../public/fbcheck.js");
const { FbClient } = await import("../../public/fbclient.js");
const { sheetToDraft } = await import("../../public/sessionfile.js");
const E = await import("../../public/escape-data.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");
const L = await import("../../worker/lessons.js");
const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");

/* ---------- Entwurf ---------- */
test("Entwurf: checkliste/musterloesung je Aufgabe und sachlage/fachbegriffe am Blatt (Konnektor) → checklist/modelSolution/sachlage/terms (Plattform); bereinigt wie im Feibeitsblatt", () => {
  const d = S.normalizeFbDraft({ titel: "Wahlen", aufgaben: [
    { text: "Nenne zwei Wahlrechtsgrundsätze.", ki_auftrag: "Achte auf …", checkliste: ["Du nennst zwei Grundsätze.", "  du nennst ZWEI Grundsätze. ", "", "Du erklärst\tbeide​ kurz.", 7] ,
      musterloesung: "Allgemein und geheim.\r\n\r\n\r\n\r\nAllgemein heißt: alle dürfen wählen.  " },
    { text: "Fülle die Tabelle.", antwort: { tabelle: ["Grundsatz", "Bedeutung"], zeilen: 2 }, checkliste: ["Du ordnest jedem Grundsatz eine Bedeutung zu."] },
    { text: "Lückentext", antwort: { lueckentext: "Die Wahl ist [geheim].", variante: "frei" }, checkliste: ["wird verworfen"], musterloesung: "wird verworfen" },
    { text: "Zeichne ein Plakat.", antwort: "foto", checkliste: ["Auf dem Plakat steht der Grundsatz groß."], musterloesung: "Ein gelungenes Plakat zeigt …" }],
    sachlage: "Wahlen sind …", fachbegriffe: [{ begriff: "Wahlrecht", erklaerung: "Das Recht, zu wählen." }, { begriff: "wahlrecht", erklaerung: "doppelt" }, { begriff: " ", erklaerung: "" }] }, { fromAi: true });
  const [a, b, g, f] = d.tasks;
  assert.deepEqual(a.checklist, ["Du nennst zwei Grundsätze.", "Du erklärst beide kurz."], "leere, doppelte (ohne Groß-/Kleinschreibung) und Nicht-Texte entfallen; einzeilig, Formatzeichen weg");
  assert.equal(a.modelSolution, "Allgemein und geheim.\n\nAllgemein heißt: alle dürfen wählen.", "mehrzeilig, höchstens eine Leerzeile");
  assert.deepEqual(b.checklist, ["Du ordnest jedem Grundsatz eine Bedeutung zu."]);
  assert.ok(!("modelSolution" in b));
  assert.ok(!("checklist" in g) && !("modelSolution" in g), "Lückentext: keine Checkliste und keine Musterlösung (dort prüft das Feibeitsblatt je Lücke)");
  assert.deepEqual([f.answer, f.solution, f.checklist, f.modelSolution], [{ type: "photo" }, "", ["Auf dem Plakat steht der Grundsatz groß."], "Ein gelungenes Plakat zeigt …"], "Foto: Checkliste und Musterlösung (Lösungs-PDF)");
  assert.equal(d.sachlage, "Wahlen sind …");
  assert.deepEqual(d.terms, [{ t: "Wahlrecht", d: "Das Recht, zu wählen." }]);
  // Plattform-Format: unverändert wieder lesbar (Speichern im Editor, Sitzungsdatei)
  assert.deepEqual(S.normalizeFbDraft(JSON.parse(JSON.stringify(d))), d);
  // ohne die Felder: keine neuen Schlüssel (alte Entwürfe bleiben byte-gleich)
  const plain = S.normalizeFbDraft({ tasks: [{ text: "x" }] });
  assert.deepEqual(Object.keys(plain), ["title", "tasks"]);
  assert.deepEqual(Object.keys(plain.tasks[0]), ["text", "material", "solution", "answer"]);
});

test("Entwurf: Grenzen wie im Feibeitsblatt – von KI und Konnektor eine klare Meldung, sonst gekürzt", () => {
  const P1 = (x) => ({ tasks: [{ text: "A", ...x }] });
  const cases = [
    [P1({ checkliste: Array.from({ length: 9 }, (_, i) => "Du nennst " + i + ".") }), "Aufgabe 1: Die Checkliste hat 9 Punkte – höchstens 8."],
    [P1({ checkliste: ["x".repeat(161)] }), "Aufgabe 1: Punkt 1 der Checkliste ist zu lang (161 Zeichen, höchstens 160)."],
    [P1({ musterloesung: "y".repeat(4001) }), "Aufgabe 1: Die Musterlösung ist zu lang (4001 Zeichen, höchstens 4000)."],
    [{ ...P1({}), sachlage: "z".repeat(3001) }, "Die Informationen zur Sachlage sind zu lang (3001 Zeichen, höchstens 3000)."],
    [{ ...P1({}), fachbegriffe: Array.from({ length: 9 }, (_, i) => ({ begriff: "B" + i, erklaerung: "E" })) }, "Höchstens 8 Fachbegriffe (es sind 9)."],
    [{ ...P1({}), fachbegriffe: [{ begriff: "b".repeat(81), erklaerung: "E" }] }, "Fachbegriff 1 „" + "b".repeat(40) + "“: Der Begriff ist zu lang (höchstens 80 Zeichen)."],
    [{ ...P1({}), fachbegriffe: [{ begriff: "B", erklaerung: "e".repeat(601) }] }, "Fachbegriff 1 „B“: Die Erklärung ist zu lang (601 Zeichen, höchstens 600)."],
    [{ ...P1({}), fachbegriffe: [{ begriff: "", erklaerung: "ohne Begriff" }] }, "Fachbegriff 1: Zu jeder Erklärung gehört ein Fachbegriff."],
  ];
  for (const [raw, msg] of cases) assert.throws(() => S.normalizeFbDraft(raw, { fromAi: true }), (e) => e.message === msg, msg);
  // von der Lehrkraft (Editor, Sitzungsdatei): still in die Grenzen
  const cut = S.normalizeFbDraft({ tasks: [{ text: "A", checklist: Array.from({ length: 9 }, (_, i) => "P" + i + "x".repeat(170)), modelSolution: "y".repeat(5000) }], sachlage: "z".repeat(3500),
    terms: Array.from({ length: 10 }, (_, i) => ({ t: "T" + i, d: "d".repeat(700) })) });
  assert.equal(cut.tasks[0].checklist.length, 8);
  assert.ok(cut.tasks[0].checklist.every((p) => p.length <= 160) && cut.tasks[0].modelSolution.length === 4000 && cut.sachlage.length === 3000);
  assert.ok(cut.terms.length === 8 && cut.terms.every((x) => x.d.length === 600));
  assert.deepEqual(S.FB_CHECK, { points: 8, point: 160, solution: 4000, sachlage: 3000, terms: 8, term: 80, termText: 600, gradeMin: 1, gradeMax: 13 }, "= LIMITS des Feibeitsblatts");
});

test("Entwurf: offene Aufgaben, Körper für das Feibeitsblatt und Meldungen für den Editor", () => {
  const d = S.normalizeFbDraft({ tasks: [{ text: "A", checklist: ["Du nennst A."], modelSolution: "A." }, { text: "B", answer: { type: "table", columns: ["x"], rows: 1 } },
    { text: "L", answer: { type: "gap", mode: "free", text: "[x]" } }, { text: "F", answer: { type: "photo" } }], sachlage: "S", terms: [{ t: "T", d: "D" }] });
  assert.deepEqual(S.fbCheckOpen(d), [2], "nur Text- und Tabellenaufgaben ohne Punkt (Lückentext und Foto haben kein Checklisten-Feedback)");
  assert.ok(S.fbHasChecklist(d) && S.fbHasSolution(d));
  assert.deepEqual(S.fbChecklistTasks(d), [{ n: 1, points: ["Du nennst A."] }, { n: 2, points: [] }, { n: 3, points: [] }, { n: 4, points: [] }], "je Aufgabe des Blattes ein Eintrag");
  assert.deepEqual(S.fbSolutionBody(d), { tasks: [{ n: 1, text: "A." }, { n: 2, text: "" }, { n: 3, text: "" }, { n: 4, text: "" }], sachlage: "S", terms: [{ t: "T", d: "D" }] });
  assert.ok(!S.fbHasSolution({ tasks: [{ text: "x", answer: { type: "text" } }] }) && !S.fbHasChecklist({ tasks: [] }));
  // Editor: rohe Zeilen (beim Tippen) → Meldungen
  assert.deepEqual(S.fbCheckIssues({ tasks: [{ text: "A", answer: { type: "text" }, checklist: ["", "x".repeat(170)] }, { text: "L", answer: { type: "gap" }, checklist: Array(20).fill("y") }], sachlage: "", terms: [{ t: "", d: "D" }] }),
    ["Aufgabe 1: Punkt 1 der Checkliste ist zu lang (170 Zeichen, höchstens 160).", "Fachbegriff 1: Zu jeder Erklärung gehört ein Fachbegriff."]);
  assert.deepEqual([S.fbGrade(8), S.fbGrade(13), S.fbGrade(0), S.fbGrade(14), S.fbGrade("8"), S.fbGrade(null)], [8, 13, null, null, null, null]);
});

test("Sitzungsdatei: bestätigte Checkliste und bestätigter Lösungsteil eines vorhandenen Blattes kommen in den Entwurf", () => {
  const sheet = { title: "T", tasks: [{ text: "A", solution: "", answer: { type: "text" } }, { text: "L", solution: "", answer: { type: "gap", mode: "bank", parts: ["", "."], gaps: [{ a: "x" }] } }] };
  const { draft } = sheetToDraft(sheet, { checklist: { tasks: [{ n: 1, points: ["Du nennst A."] }, { n: 2, points: [] }] }, solution: { tasks: [{ n: 1, text: "A ist …" }, { n: 2, text: "" }], sachlage: "S", terms: [{ t: "T", d: "D" }] } });
  assert.deepEqual([draft.tasks[0].checklist, draft.tasks[0].modelSolution, draft.sachlage, draft.terms], [["Du nennst A."], "A ist …", "S", [{ t: "T", d: "D" }]]);
  assert.ok(!("checklist" in draft.tasks[1]));
  const old = sheetToDraft(sheet).draft;   // ohne (älteres Feibeitsblatt oder nicht geladen)
  assert.ok(!("checklist" in old.tasks[0]) && !("sachlage" in old));
  assert.ok(src("public/sessionio.js").includes("sheetToDraft(sh.sheet, { checklist: ck && ck.checklist && ck.checklist.final, solution: so && so.solution && so.solution.final })"));
});

test("Escape-Room: das Finale nimmt checkliste/musterloesung je Aufgabe und sachlage/fachbegriffe an – sie gehen in den Entwurf", () => {
  assert.ok(src("worker/substitute.js").includes("sachlage: room.feibeitsblatt.sachlage, fachbegriffe: room.feibeitsblatt.fachbegriffe"), "substitute.js reicht Sachlage und Fachbegriffe weiter");
  const hint = src("public/escape-data.js");
  assert.ok(hint.includes("aufgaben:[{text, checkliste, musterloesung}], sachlage, fachbegriffe:[{begriff, erklaerung}]") && hint.includes("KONKRETE Punkte") && !hint.includes("{text, ki_auftrag"), "Nachtrag 67: kein Auftrag an die KI mehr, konkrete Checkliste");
  assert.ok(!hint.includes("(Transfer-/Urteilsaufgaben mit KI-Rückmeldung)"));
  const sec = (k) => ({ ueberschrift: "Thema " + k, text: "Text " + k });
  const ew = { typ: "einfachwahl", frage: "F?", optionen: [{ text: "ja", richtig: true }, { text: "nein" }], abschnitt: 2, anfang: "j" };
  const st = (i, teile) => ({ titel: "S" + i, ort: "Ort", bibliothek: { abschnitte: [sec(1), sec(2)] }, raetsel: { auftrag: "A", teile, erfolg: "Gut" }, erlaeuterung: "E" + i });
  const raw = (fb) => ({ name: "Raum", loesungswort: "Gerich", rahmen: { sprecher: "S", auftrag: "A" }, stationen: [1, 2, 3, 4, 5].map((i) => st(i, [ew])).concat(st(6, [{ typ: "schlussstein", frage: "Wort?", loesungen: ["GERICH"] }])),
    finale: { rueckblick: ["a"] }, feibeitsblatt: fb });
  const r = E.normalizeEscapeRoom(raw({ titel: "Finale", aufgaben: [{ text: "Beurteile …", ki_auftrag: "K", checkliste: ["Du beurteilst.", ""], musterloesung: "Ein Urteil …" }],
    sachlage: "Die Gewaltenteilung …", fachbegriffe: [{ begriff: "Gewaltenteilung", erklaerung: "Aufteilung der Macht." }, { erklaerung: "ohne Begriff" }] }), { id: "unterricks-abc" });
  assert.deepEqual(r.feibeitsblatt, { titel: "Finale", aufgaben: [{ text: "Beurteile …", ki_auftrag: "K", checkliste: ["Du beurteilst."], musterloesung: "Ein Urteil …" }],
    sachlage: "Die Gewaltenteilung …", fachbegriffe: [{ begriff: "Gewaltenteilung", erklaerung: "Aufteilung der Macht." }] });
  const plain = E.normalizeEscapeRoom(raw({ titel: "Finale", aufgaben: [{ text: "Beurteile …", ki_auftrag: "K" }] }), { id: "unterricks-abc" });
  assert.deepEqual(plain.feibeitsblatt, { titel: "Finale", aufgaben: [{ text: "Beurteile …", ki_auftrag: "K" }] }, "ohne die Felder unverändert");
  const d = S.normalizeFbDraft({ title: r.feibeitsblatt.titel, tasks: r.feibeitsblatt.aufgaben, sachlage: r.feibeitsblatt.sachlage, fachbegriffe: r.feibeitsblatt.fachbegriffe, escape: { id: r.id, name: r.name } }, { fromAi: true });
  assert.deepEqual([d.tasks[0].checklist, d.tasks[0].modelSolution, d.sachlage, d.terms], [["Du beurteilst."], "Ein Urteil …", "Die Gewaltenteilung …", [{ t: "Gewaltenteilung", d: "Aufteilung der Macht." }]]);
});

/* ---------- Prompts ---------- */
const sek = { lessonId: "a".repeat(16), subject: "powi", klass: "8B", lesson: { title: "Wahlen", topic: "Wahlen", durationMin: 90 }, materials: [], sheets: [], messages: [] };
test("Prompts: FEIBEITSBLATT_INFO beschreibt den Abgleich mit der Checkliste und die Lösungs-PDF; Claude legt Checkliste und Lösungsteil gleich mit an", () => {
  const I = S.FEIBEITSBLATT_INFO;
  for (const s of ["Grundlage des KI-Feedbacks", "ohne bestätigte Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback", "bis zu fünfmal", "ausführlicheren Hinweisen",
    "beim Lückentext dreimal, danach wird das richtige Wort vorgesagt", "Nach der Abgabe gibt es keine KI-Rückmeldung mehr", "Musterlösung je Aufgabe", "„Informationen zur Sachlage“", "bis zu 8 Fachbegriffen",
    "KONKRET", "statt „Du nennst zwei Folgen.“", "Claude Checkliste und Musterlösungen schreibt", "Jahrgang 7 und 8"]) assert.ok(I.includes(s), s);
  for (const s of ["KEINE Musterlösung", "Auftrag an die KI", "ki_auftrag"]) assert.ok(!I.includes(s), "Nachtrag 67: " + s);
  for (const s of ["einmal freiwillig", "finale", "Zeichnung"]) assert.ok(!I.includes(s), s);
  assert.ok(I.endsWith(" " + S.FB_LINK_RULE));
  const lp = P.claudeLessonPrompt(sek);
  assert.ok(lp.includes(S.FB_BOX_PLAN + " " + S.fbCheckPlan(true)) && lp.split("`musterloesung`").length - 1 === 1, "„Stunde mit Claude planen“: direkt nach den Infokästen");
  assert.ok(S.fbCheckPlan(true).includes("getrennt von den Karteikarten der Sitzung") && !S.FB_CHECK_PLAN.includes("Karteikarten"));
  assert.ok(SL.claudeSelbstlernPrompt({ ...sek, row: null }).includes(S.FB_BOX_PLAN + " " + S.FB_CHECK_PLAN), "Selbstlern-Phase: Station Feibeitsblatt");
  for (const k of ["6B"]) assert.ok(!P.claudeLessonPrompt({ ...sek, klass: k }).includes("`checkliste`"), "Jg. 5/6 ohne Feibeitsblatt");
  const chat = S.planningSystemPrompt({ ...sek, lesson: sek.lesson });
  assert.ok(chat.includes("samt konkreter Checkliste und Musterlösung (dazu die Informationen zur Sachlage und Fachbegriffe)") && !chat.includes("Auftrag an die KI"));
  const fbm = S.feibeitsblattMessages({ ...sek }, "", "")[0].content;
  for (const s of ["\"checkliste\": [\"Du nennst … (konkreter Inhalt)\"", "\"musterloesung\":", "\"sachlage\":", "\"fachbegriffe\": [{\"begriff\":", S.FB_CHECK_HINT]) assert.ok(fbm.includes(s), s);
  assert.ok(!fbm.includes("damit ihre Rückmeldung zeigt"));
  // Begleitdokument für Kolleg:innen: das neue Verhalten, keine abschließende KI-Rückmeldung
  const share = src("public/sharelib.js");
  assert.ok(share.includes("bis zu fünfmal mit der Checkliste abgleichen") && !share.includes("abschließende KI-Rückmeldung") && !share.includes("Einmal können sie freiwillig"));
});

/* ---------- Konnektor ---------- */
async function mcp(c, method, params) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent }; };
async function base() {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = Date.UTC(2026, 11, 2, 9, 0);
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  return c;
}
test("Konnektor: Schema von propose_feibeitsblatt (checkliste, musterloesung, sachlage, fachbegriffe) und des Escape-Finales; Beschreibungen", async () => {
  const c = await base();
  const tools = (await mcp(c, "tools/list", {})).tools, pf = tools.find((t) => t.name === "propose_feibeitsblatt");
  const props = pf.inputSchema.properties, task = props.aufgaben.items.properties;
  assert.deepEqual([task.checkliste.type, task.checkliste.maxItems, task.checkliste.items.maxLength], ["array", 8, 160]);
  assert.deepEqual([task.musterloesung.type, task.musterloesung.maxLength, props.sachlage.maxLength], ["string", 4000, 3000]);
  assert.deepEqual([props.fachbegriffe.maxItems, props.fachbegriffe.items.properties.begriff.maxLength, props.fachbegriffe.items.properties.erklaerung.maxLength, props.fachbegriffe.items.required], [8, 80, 600, ["begriff", "erklaerung"]]);
  for (const s of ["Grundlage des KI-Feedbacks", "ohne Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback", "Du-Form", "öffentlich", "beim Lückentext weglassen"]) assert.ok(task.checkliste.description.includes(s), s);
  for (const s of ["alle Punkte der checkliste", "altersgemäß", "erst nach der Abgabe"]) assert.ok(task.musterloesung.description.includes(s), s);
  assert.ok(props.fachbegriffe.description.includes("höchstens vier Sätze") && props.sachlage.description.includes("Sachanalyse"));
  assert.ok(pf.description.includes(S.FB_CHECK_HINT) && pf.description.includes(S.FEIBEITSBLATT_INFO));
  assert.equal(task.ki_auftrag, undefined, "Nachtrag 67: kein Auftrag an die KI mehr");
  for (const s of ["KONKRET", "statt „Du nennst zwei Folgen.“", "Wünsche der Lehrkraft"]) assert.ok(task.checkliste.description.includes(s), s);
  const esc = tools.find((t) => t.name === "save_selbstlern");
  const escFb = JSON.stringify(esc.inputSchema);
  assert.ok(escFb.includes("\"checkliste\"") && escFb.includes("\"musterloesung\"") && escFb.includes("\"fachbegriffe\""), "Finale eines Escape-Rooms");
});
test("Konnektor: propose_feibeitsblatt speichert Checkliste und Lösungsteil im Entwurf; zu viel → Meldung, nichts gespeichert", async () => {
  const c = await base();
  const l = await L.createLesson(c.db, { subject: "powi", klass: "8A", title: "Wahlen", date: "2026-12-03", startTime: "07:50" }, c.now);
  const r = await tool(c, "propose_feibeitsblatt", { lesson_id: l.id, titel: "Wahlen", aufgaben: [
    { text: "Nenne zwei Grundsätze.", ki_auftrag: "Achte auf …", checkliste: ["Du nennst zwei Grundsätze."], musterloesung: "Allgemein und geheim." },
    { text: "Ergänze.", antwort: { lueckentext: "Die Wahl ist [geheim].", variante: "frei" } }],
    sachlage: "Wahlen sind …", fachbegriffe: [{ begriff: "Wahlrecht", erklaerung: "Das Recht, zu wählen." }] });
  assert.ok(!r.isError && r.text.endsWith(" Checkliste: zu jeder Text- und Tabellenaufgabe vorhanden."), r.text);
  const rows = ((await c.db.prepare("SELECT data FROM fb_drafts WHERE lesson_id=?1").bind(l.id).all()).results || []).map((x) => JSON.parse(x.data));
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].tasks[0].checklist, rows[0].tasks[0].modelSolution, rows[0].sachlage, rows[0].terms], [["Du nennst zwei Grundsätze."], "Allgemein und geheim.", "Wahlen sind …", [{ t: "Wahlrecht", d: "Das Recht, zu wählen." }]]);
  const bad = await tool(c, "propose_feibeitsblatt", { lesson_id: l.id, titel: "X", aufgaben: [{ text: "A", checkliste: Array.from({ length: 9 }, (_, i) => "P" + i) }] });
  assert.ok(bad.isError && bad.text === "Aufgabe 1: Die Checkliste hat 9 Punkte – höchstens 8.", bad.text);
  const half = await tool(c, "propose_feibeitsblatt", { lesson_id: l.id, titel: "Y", aufgaben: [{ text: "A", checkliste: ["Du nennst A."] }, { text: "B" }, { text: "C" }] });
  assert.ok(half.text.includes(" Zu den Aufgaben 2 und 3 fehlt die checkliste – ohne sie gibt es dort im Feibeitsblatt kein KI-Feedback.") && half.text.includes("Ein Lösungsteil (musterloesung, sachlage, fachbegriffe) fehlt noch"), half.text);
  assert.equal(((await c.db.prepare("SELECT COUNT(*) AS n FROM fb_drafts WHERE lesson_id=?1").bind(l.id).first()).n), 2, "der zu große Entwurf wurde nicht gespeichert");
});

/* ---------- Feibeitsblatt-Client ---------- */
async function captured(fn) {
  const real = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, init) => { sent.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined }); return new Response(JSON.stringify({ ok: true }), { status: 200 }); };
  try { await fn(); } finally { globalThis.fetch = real; }
  return sent;
}
test("Client: Checkliste und Lösungsteil – Pfade und Körper (Jahrgangsstufe nur, wenn gültig)", async () => {
  const c = new FbClient("https://fb.example/"); c.authKey = "k"; c.priv = {};
  const sent = await captured(async () => {
    await c.checklistSave("K7QM4X", "ja", [{ n: 1, points: ["A"] }], 8);
    await c.checklistSave("K7QM4X", false, [], 14);
    await c.checklistPropose("K7QM4X", true, 13);
    await c.checklistPropose("K7QM4X");
    await c.solutionGet("K7QM4X");
    await c.solutionPropose("K7QM4X", false, 11);
    await c.solutionSave("K7QM4X", true, { tasks: [{ n: 1, text: "M" }], sachlage: "S", terms: [{ t: "T", d: "D" }] });
    await c.listSheets();
  });
  const P0 = "https://fb.example/api/teacher/sheets/K7QM4X/";
  assert.deepEqual(sent.map((x) => [x.method, x.url]), [["PUT", P0 + "checklist"], ["PUT", P0 + "checklist"], ["POST", P0 + "checklist"], ["POST", P0 + "checklist"], ["GET", P0 + "solution"],
    ["POST", P0 + "solution"], ["PUT", P0 + "solution"], ["GET", "https://fb.example/api/teacher/sheets"]]);
  assert.deepEqual(sent.map((x) => x.body), [{ ai: true, grade: 8, tasks: [{ n: 1, points: ["A"] }] }, { ai: false, tasks: [] }, { force: true, grade: 13 }, {}, undefined, { grade: 11 },
    { ai: true, tasks: [{ n: 1, text: "M" }], sachlage: "S", terms: [{ t: "T", d: "D" }] }, undefined]);
});

test("Anlegen: Checkliste und Lösungsteil übertragen (mit dem Anlegen bestätigt) – Fehler ruhig zurückgemeldet, nie geworfen; KI-Entwürfe mit ai", async () => {
  const d = S.normalizeFbDraft({ tasks: [{ text: "A", checklist: ["Du nennst A."], modelSolution: "A." }, { text: "B" }], sachlage: "S" });
  const calls = [];
  const fb = { checklistSave: async (...a) => { calls.push(["ck", ...a]); }, solutionSave: async (...a) => { calls.push(["sol", ...a]); } };
  assert.deepEqual(await C.fbTransferChecks(fb, "K7QM4X", d, { ai: C.fbDraftAi("claude"), grade: 9, by: C.fbDraftBy("claude") }), { ck: "ok", sol: "ok", open: [2] });
  assert.deepEqual(calls, [["ck", "K7QM4X", true, [{ n: 1, points: ["Du nennst A."] }, { n: 2, points: [] }], 9, "claude"], ["sol", "K7QM4X", true, { tasks: [{ n: 1, text: "A." }, { n: 2, text: "" }], sachlage: "S", terms: [] }, "claude"]]);
  assert.deepEqual(["claude", "chat", "selbstlern", "vertretung", "uebernommen", ""].map(C.fbDraftAi), [true, true, true, true, false, false]);
  // Nachtrag 67: Entwürfe aus Claude (Connector, auch die Selbstlern-Phase) gehen als „von Claude“ ins Feibeitsblatt, die KI der Plattform (Chat) nicht
  assert.deepEqual(["claude", "selbstlern", "chat", "vertretung", "uebernommen", "", null].map(C.fbDraftBy), ["claude", "claude", "", "", "", "", ""]);
  calls.length = 0;
  await C.fbTransferChecks(fb, "K7QM4X", d, { ai: true, grade: 9, by: C.fbDraftBy("chat") });
  assert.deepEqual(calls.map((x) => x[x.length - 1]), ["", ""]);
  const old = { checklistSave: async () => { throw Object.assign(new Error("Feibeitsblatt ist nicht erreichbar."), { status: 0 }); }, solutionSave: async () => { throw Object.assign(new Error("Nicht gefunden"), { status: 404 }); } };
  assert.deepEqual(await C.fbTransferChecks(old, "K7QM4X", d), { ck: "error", ckError: "Feibeitsblatt ist nicht erreichbar.", sol: "error", solError: C.FB_SOL_OLD, open: [2] });
  assert.deepEqual(await C.fbTransferChecks(fb, "K7QM4X", S.normalizeFbDraft({ tasks: [{ text: "A" }] })), { ck: "none", sol: "none", open: [1] });
});

test("Übersicht des Feibeitsblatts: Stand je Blatt (ckOpen, solution) – ein älteres Feibeitsblatt ohne die Felder zeigt nichts", () => {
  assert.equal(C.fbSheetState({ code: "K7QM4X", title: "T" }), null);
  assert.deepEqual(C.fbSheetState({ ckOpen: 2, solution: false }), { ckOpen: 2, solMissing: true });
  assert.deepEqual(C.fbSheetStateLines(C.fbSheetState({ ckOpen: 0, solution: true })), []);
  assert.deepEqual(C.fbSheetStateLines(C.fbSheetState({ ckOpen: 1, solution: false })), ["Checkliste fehlt bei 1 Aufgabe – dort gibt es kein KI-Feedback.",
    "Lösungsteil fehlt – die Lösungs-PDF enthält dann keine Musterlösung, keine Informationen zur Sachlage und keine Fachbegriffe."]);
  assert.deepEqual(C.fbSheetStateLines({ ckOpen: 3, solMissing: false }), ["Checkliste fehlt bei 3 Aufgaben – dort gibt es kein KI-Feedback."]);
  assert.equal(C.fbTaskList([2]), "Aufgabe 2"); assert.equal(C.fbTaskList([1, 3, 4]), "den Aufgaben 1, 3 und 4");
});

/* ---------- Schritte „Checkliste bestätigen“ und „Lösungsteil bestätigen“ (fake-dom) ---------- */
const SHEET = { sheet: { code: "K7QM4X", title: "Wahlen", tasks: [{ text: "Nenne zwei Grundsätze.", answer: { type: "text" } }, { text: "Ergänze.", answer: { type: "gap" } },
  { text: "Fülle die Tabelle.", answer: { type: "table" } }] } };
function fakeFb(over = {}) {
  const calls = [];
  const fb = { calls,
    getSheet: async (code) => { calls.push(["getSheet", code]); return SHEET; },
    checklistGet: async () => { calls.push(["checklistGet"]); return { checklist: null, aiFeedback: false, aiReady: true }; },
    checklistPropose: async (code, force, grade) => { calls.push(["checklistPropose", force, grade]); return { draft: { v: 1, ai: true, tasks: [{ n: 1, points: ["Du nennst zwei Grundsätze."] }, { n: 2, points: [] }, { n: 3, points: ["Du füllst jede Zeile."] }] }, final: null, generated: true }; },
    checklistSave: async (code, ai, tasks, grade, by) => { calls.push(["checklistSave", ai, tasks, grade, by]); return { ok: true }; },
    solutionGet: async () => { calls.push(["solutionGet"]); return { solution: null, aiReady: true, checklist: { final: true, grade: 8 } }; },
    solutionPropose: async (code, force, grade) => { calls.push(["solutionPropose", force, grade]); return { draft: { v: 1, ai: true, tasks: [{ n: 1, text: "Allgemein und geheim." }, { n: 2, text: "" }, { n: 3, text: "" }], sachlage: "Wahlen …", terms: [{ t: "Wahlrecht", d: "Das Recht, zu wählen." }] }, final: null, generated: true }; },
    solutionSave: async (code, ai, part, by) => { calls.push(["solutionSave", ai, part, by]); return { ok: true }; },
    ...over };
  return fb;
}
const mountSteps = (fb, opt) => { const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); const el = C.fbCheckSteps(fb, "K7QM4X", opt); app.append(el); return el; };
const btn = (el, t) => [...el.querySelectorAll("button")].find((b) => b.textContent === t);
// Nachtrag 67: Claude schreibt (Link auf die Seite der Überarbeitung), die KI des Feibeitsblatts nur als Notlösung – je Schritt derselbe Knopftext
const PROPOSE = "Notlösung: von der KI des Feibeitsblatts vorschlagen lassen";
const sec = (el, label) => el.querySelector('section[aria-label="' + label + '"]');
const ckPropose = (el) => btn(sec(el, "Checkliste"), PROPOSE), solPropose = (el) => btn(sec(el, "Lösungsteil"), PROPOSE);
const until = async (fn) => { for (let i = 0; i < 100; i++) { if (fn()) return true; await D.sleep(5); } return false; };

test("Schritte nach dem Anlegen: KI-Vorschlag holen, prüfen, Checkliste bestätigen (mit Jahrgangsstufe), danach Lösungsteil – Fokus und Meldungen", async () => {
  const fb = fakeFb(), confirmed = [];
  const el = mountSteps(fb, { grade: 8, ck: "none", sol: "none", onChecklist: () => confirmed.push("ck"), onSolution: () => confirmed.push("sol") });
  assert.ok(el.textContent.includes("Checkliste bestätigen") && el.textContent.includes(C.FB_CK_WHY) && !solPropose(el), "zuerst die Checkliste, der Lösungsteil danach");
  // zuerst (und hervorgehoben) Claude: Link auf die Seite der Überarbeitung in einem neuen Tab
  const cl = sec(el, "Checkliste").querySelector("a.fbck-claude");
  assert.ok(cl && cl.classList.contains("primary") && cl.textContent === C.FB_CLAUDE_BTN && cl.getAttribute("href") === "#/lk/feibeitsblatt/K7QM4X" && cl.getAttribute("target") === "_blank");
  assert.equal(cl.parentElement.firstChild, cl, "Claude zuerst");
  assert.ok(el.textContent.includes(C.FB_CLAUDE_WHY) && ckPropose(el).classList.contains("ghost"));
  ckPropose(el).click();
  assert.ok(await until(() => btn(el, "Checkliste bestätigen")));
  assert.deepEqual(fb.calls.slice(0, 3), [["checklistGet"], ["checklistPropose", false, 8], ["getSheet", "K7QM4X"]]);
  const tas = [...el.querySelectorAll("textarea.fbck-points")];
  assert.equal(tas.length, 2, "Lückentext ohne Feld (das Feibeitsblatt prüft je Lücke)");
  assert.equal(document.activeElement, tas[0], "Fokus im ersten Feld");
  assert.ok(el.textContent.includes("Aufgabe 2 (Lückentext): keine Checkliste nötig"));
  assert.equal(tas[0].value, "Du nennst zwei Grundsätze.");
  // zu langer Punkt → Meldung am Feld, nichts gespeichert
  tas[1].value = "x".repeat(161);
  btn(el, "Checkliste bestätigen").click();
  assert.ok(await until(() => el.textContent.includes("Bitte prüfen: Aufgabe 3: Punkt 1 der Checkliste ist zu lang")));
  assert.equal(tas[1].getAttribute("aria-invalid"), "true");
  assert.ok(!fb.calls.some((x) => x[0] === "checklistSave"));
  tas[1].value = "Du füllst jede Zeile.\nDu nennst ein Beispiel.";
  btn(el, "Checkliste bestätigen").click();
  assert.ok(await until(() => fb.calls.some((x) => x[0] === "checklistSave")));
  assert.deepEqual(fb.calls.find((x) => x[0] === "checklistSave"), ["checklistSave", true, [{ n: 1, points: ["Du nennst zwei Grundsätze."] }, { n: 2, points: [] }, { n: 3, points: ["Du füllst jede Zeile.", "Du nennst ein Beispiel."] }], 8, ""], "Vorschlag der KI des Feibeitsblatts: nicht „von Claude“");
  assert.ok(await until(() => solPropose(el)));
  assert.deepEqual(confirmed, ["ck"]);
  assert.ok(document.activeElement && document.activeElement.className === "fbck-done" && document.activeElement.textContent.startsWith("Checkliste bestätigt"));
  // Lösungsteil
  assert.equal(sec(el, "Lösungsteil").querySelector("a.fbck-claude").getAttribute("href"), "#/lk/feibeitsblatt/K7QM4X");
  solPropose(el).click();
  assert.ok(await until(() => btn(el, "Lösungsteil bestätigen")));
  assert.ok(fb.calls.some((x) => x[0] === "solutionPropose" && x[1] === false && x[2] === 8));
  const ms = [...el.querySelectorAll("textarea.fbsol-text")];
  assert.equal(ms.length, 2, "Musterlösung zu Aufgabe 1 und 3, nicht zum Lückentext");
  assert.equal(ms[0].value, "Allgemein und geheim.");
  assert.equal(el.querySelector("textarea.fbpart-sachlage").value, "Wahlen …");
  assert.equal(el.querySelectorAll("input.fbterm-t").length, 8);
  assert.equal(el.querySelector("input.fbterm-t").value, "Wahlrecht");
  ms[1].value = "Grundsatz | Bedeutung";
  btn(el, "Lösungsteil bestätigen").click();
  assert.ok(await until(() => fb.calls.some((x) => x[0] === "solutionSave")));
  assert.deepEqual(fb.calls.find((x) => x[0] === "solutionSave"), ["solutionSave", true, { tasks: [{ n: 1, text: "Allgemein und geheim." }, { n: 2, text: "" }, { n: 3, text: "Grundsatz | Bedeutung" }], sachlage: "Wahlen …", terms: [{ t: "Wahlrecht", d: "Das Recht, zu wählen." }] }, ""]);
  assert.ok(await until(() => el.textContent.includes("Lösungsteil bestätigt – er steht nach der Abgabe in der Lösungs-PDF.")));
  assert.deepEqual(confirmed, ["ck", "sol"]);
});

test("Schritte: KI nicht verfügbar → ruhige Meldung, Punkte selbst schreiben; gescheitertes Übertragen → Punkte aus dem Entwurf gleich zum Bestätigen; älteres Feibeitsblatt ohne Lösungsteil", async () => {
  const quota = Object.assign(new Error("Das KI-Kontingent für heute ist aufgebraucht."), { status: 503 });
  let fb = fakeFb({ checklistPropose: async () => { throw quota; } });
  let el = mountSteps(fb, { ck: "none", sol: "none" });
  ckPropose(el).click();
  assert.ok(await until(() => btn(el, "Checkliste bestätigen")));
  assert.ok(el.textContent.includes("Die KI konnte gerade keine Checkliste vorschlagen: Das KI-Kontingent für heute ist aufgebraucht. Sie können die Punkte selbst schreiben"), el.textContent);
  // gescheitertes Übertragen: Punkte aus dem Entwurf, ai aus dem Entwurf
  fb = fakeFb();
  el = mountSteps(fb, { ck: "error", ckError: "Feibeitsblatt ist nicht erreichbar.", ai: true, grade: 10, points: new Map([[1, ["Du nennst A."]], [3, ["Du füllst B."]]]), sol: "none" });
  assert.ok(el.textContent.includes("Die Checkliste aus dem Entwurf ließ sich nicht ins Feibeitsblatt übertragen: Feibeitsblatt ist nicht erreichbar."));
  assert.ok(await until(() => btn(el, "Checkliste bestätigen")));
  assert.equal(el.querySelector("textarea.fbck-points").value, "Du nennst A.");
  btn(el, "Checkliste bestätigen").click();
  assert.ok(await until(() => fb.calls.some((x) => x[0] === "checklistSave")));
  assert.deepEqual(fb.calls.find((x) => x[0] === "checklistSave").slice(1), [true, [{ n: 1, points: ["Du nennst A."] }, { n: 2, points: [] }, { n: 3, points: ["Du füllst B."] }], 10, ""]);
  // dasselbe mit einem Entwurf von Claude: die Punkte aus dem Entwurf bleiben „von Claude“
  fb = fakeFb();
  el = mountSteps(fb, { ck: "error", ckError: "x.", ai: true, by: "claude", grade: 10, points: new Map([[1, ["Du nennst A."]]]), sol: "none" });
  assert.ok(await until(() => btn(el, "Checkliste bestätigen")));
  btn(el, "Checkliste bestätigen").click();
  assert.ok(await until(() => fb.calls.some((x) => x[0] === "checklistSave")));
  assert.equal(fb.calls.find((x) => x[0] === "checklistSave")[4], "claude");
  // schon bestätigt, Lösungsteil fehlt; älteres Feibeitsblatt ohne /solution
  const nf = Object.assign(new Error("Nicht gefunden"), { status: 404 });
  fb = fakeFb({ solutionGet: async () => { throw nf; } });
  el = mountSteps(fb, { ck: "ok", ckDoneText: "Checkliste aus dem Entwurf bestätigt und übertragen – die Grundlage des KI-Feedbacks.", sol: "none" });
  assert.ok(el.textContent.includes("Checkliste aus dem Entwurf bestätigt und übertragen"));
  solPropose(el).click();
  assert.ok(await until(() => el.textContent.includes(C.FB_SOL_OLD)));
  assert.ok(!fb.calls.some((x) => x[0] === "solutionPropose"));
  // offen aus der Übersicht (nur die Zahl bekannt)
  el = mountSteps(fakeFb(), { ck: "open", ckOpen: 2, sol: "ok" });
  assert.ok(el.textContent.includes("Zu 2 Text- bzw. Tabellenaufgaben fehlt noch die Checkliste") && el.textContent.includes("Lösungsteil bestätigt"));
});

test("Felder des Lösungsteils (auch im Entwurfs-Editor): beschriftet, Grenzen, Meldungen je Zeile", () => {
  const seen = [];
  const f = C.fbPartFields({ sachlage: "S", terms: [{ t: "Wahlrecht", d: "D" }] }, (p) => seen.push(p));
  const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(f.el);
  const ta = f.el.querySelector("textarea.fbpart-sachlage"), ts = [...f.el.querySelectorAll("input.fbterm-t")], ds = [...f.el.querySelectorAll("textarea.fbterm-d")];
  assert.ok(ta.id && f.el.querySelector('label[for="' + ta.id + '"]').textContent === "Informationen zur Sachlage" && ta.getAttribute("maxlength") === "3000");
  assert.deepEqual([ts.length, ts[7].getAttribute("aria-label"), ds[7].getAttribute("aria-label"), ts[0].getAttribute("maxlength"), ds[0].getAttribute("maxlength")], [8, "Fachbegriff 8", "Erklärung zu Fachbegriff 8", "80", "600"]);
  ds[2].value = "Erklärung ohne Begriff";
  D.fire(ds[2], "input");
  assert.deepEqual(seen.pop(), { sachlage: "S", terms: [{ t: "Wahlrecht", d: "D" }, { t: "", d: "Erklärung ohne Begriff" }] });
  const r = f.read();
  assert.deepEqual(r.errors, ["Fachbegriff 3: Zu jeder Erklärung gehört ein Fachbegriff."]);
  assert.equal(r.bad, ts[2]);
  assert.equal(ts[2].getAttribute("aria-invalid"), "true");
});

/* ---------- Sitzungsseite (Quelltext – session.js lässt sich ohne Router nicht laden; im Browser prüft es der E2E-Lauf) ---------- */
test("Sitzungsseite: Editor mit Checkliste und Musterlösung je Aufgabe und Abschnitt „Lösungsteil“; Anlegen überträgt; Hinweise an verknüpften Blättern", () => {
  const s = src("public/session.js");
  for (const x of ['"Checkliste (eine Zeile je Punkt)"', '"Musterlösung"', '"Lösungsteil"', "fbPartFields({ sachlage: data.sachlage || \"\", terms: data.terms || [] }",
    "fbTransferChecks(fb, r.code, d2.data, { ai, grade: gradeInfo(L().klass).stufe, by: fbDraftBy(dr.source) })", "{ checks, data: d2.data, ai, by: fbDraftBy(dr.source) }", "by: (chk && chk.by) || \"\"",
    "Checkliste und Musterlösungen mit Claude", "fbReviseHref(s.code)", "const ai = fbDraftAi(dr.source);", "fbCheckSteps(fb, r.code, {",
    "fbStateLine(s)", "fb.listSheets().then(", "fbSheetState(x)", '"Checkliste und Lösungsteil ergänzen"', "ckBox.classList.toggle(\"hidden\", typ.value === \"gap\")",
    "Ob es KI-Feedback gibt, entscheidet die Checkliste darunter."]) assert.ok(s.includes(x), x);
  for (const x of ["Optional: Checkliste bestätigen", "Leer (oder nur dieser Absatz) = kein KI-Feedback", "die KI soll beraten, nicht abgleichen"]) assert.ok(!s.includes(x), x);
  // Checkliste und Lösungsteil werden VOR dem Notfall-Feibeitsblatt übertragen (mit Checkliste bekommt es den QR-Code)
  assert.ok(s.indexOf("fbTransferChecks(fb, r.code") < s.indexOf("ensureNotfall([r.code]);   // nach dem Übertragen"));
  // die Wartezeit auf die finale KI-Rückmeldung nur noch bei einem älteren Feibeitsblatt
  assert.ok(s.includes('typeof ai.finalWaitSec === "number" ? h("select"'));
});
