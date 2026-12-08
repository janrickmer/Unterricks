// fbwippe.test.mjs – Argumentationswippe im Feibeitsblatt-Entwurf (Nachtrag 71, Wunsch der Lehrkraft vom 07.12.2026): Grenzen und vorausgefüllte Texte aus dem
// Block WIPPE des Feibeitsblatts (public/fbwippe.js über scripts/fbanalog-sync.mjs), Bewertungsaufgabe direkt dahinter (Infokasten „bewerten“, Waage,
// Bestandteile einer Bewertung als Checkliste), Anlegen, Checklisten-Editor, Überarbeitung mit Claude, Connector und Notfall-Feibeitsblatt
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const S = await import("../../public/shared.js");
const W = await import("../../public/fbwippe.js");
const M = await import("../../public/fbmedia.js");
const R = await import("../../public/fbrevise-lib.js");
const { FbClient } = await import("../../public/fbclient.js");
const { sheetToDraft } = await import("../../public/sessionfile.js");
const { makeAnalogPdf } = await import("../../public/fbanalog.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");
const L = await import("../../worker/lessons.js");
const { readFileSync, existsSync } = await import("node:fs");

const Q = "Sollte das Wahlalter bei Bundestagswahlen auf 16 Jahre gesenkt werden?";
const NO_TT = /Tippzeit|misst|Messung|gemessen|Zeitmess|Schreibprozess|widersprech|Widerspruch|Schalter|Haken/i;

test("fbwippe.js ist der Block WIPPE des Feibeitsblatts (Sync) – Grenzen wie im Feibeitsblatt, Texte ohne Wörter zur Tippzeit-Messung", () => {
  assert.deepEqual([W.WIPPE_LIMITS.question, W.WIPPE_LIMITS.tasks, W.WIPPE_LIMITS.ownPoints], [240, 3, 5]);
  assert.deepEqual(S.FB_WIPPE, { question: 240, tasks: 3, ownPoints: 5, args: W.WIPPE_LIMITS.args });
  assert.equal(W.WIPPE_FIXED.length, 3);
  assert.deepEqual(S.FB_WIPPE_FIXED, W.WIPPE_FIXED);
  const fb = "../Feibeitsblatt/index.html";
  if (existsSync(fb)) {   // im Arbeitsverzeichnis mit beiden Repositorys: wörtlich derselbe Block
    const html = readFileSync(fb, "utf8"), js = readFileSync("public/fbwippe.js", "utf8");
    const block = html.slice(html.indexOf("/* WIPPE:BEGIN"), html.indexOf("/* WIPPE:END */"));
    assert.ok(block.length > 1000 && js.includes(block.trim().split("\n").slice(1, 40).join("\n")), "Block WIPPE stimmt mit dem Feibeitsblatt überein");
  }
  for (const t of [W.WIPPE_TASK_TEXT(Q), W.WIPPE_JUDGE_TEXT(Q), W.WIPPE_JUDGE_SOL, ...W.WIPPE_JUDGE_POINTS, S.FB_WIPPE_PLAN, S.FB_WIPPE_HINT, S.fbWippeBox().text, S.fbWippeBox().title])
    assert.doesNotMatch(t, NO_TT, t.slice(0, 60));
  assert.match(S.fbWippeBox().title, /bewerten/);
  assert.match(S.fbWippeBox().text, /beurteilen/);   // der Infokasten sagt, was bei „beurteilen“ anders wäre
  assert.match(S.fbWippeBox().text, /Sachurteil/);
  assert.match(S.fbWippeBox().text, /Werturteil/);
});

test("Entwurf vom Konnektor: {argumentationswippe, bewertung} → Wippe-Aufgabe und dahinter die Bewertungsaufgabe (Infokasten, Waage, Checkliste); gespeichert nie doppelt", () => {
  const d = S.normalizeFbDraft({ titel: "Wahlalter", aufgaben: [
    { text: "Lies M1.", checkliste: ["Du nennst die Wahlbeteiligung junger Menschen."], musterloesung: "M1 zeigt …" },
    { text: "", antwort: { argumentationswippe: "  " + Q + "\n" }, checkliste: ["Du nennst das Argument der politischen Bildung."] },
    { text: "Fasse zusammen.", checkliste: ["Du nennst dein Ergebnis."], musterloesung: "…" }] }, { fromAi: true });
  assert.equal(d.tasks.length, 4);
  const [, wp, jd, last] = d.tasks;
  assert.deepEqual(wp.answer, { type: "wippe", q: Q });
  assert.equal(wp.text, W.WIPPE_TASK_TEXT(Q), "ohne Text der Standardtext");
  assert.deepEqual(wp.checklist, ["Du nennst das Argument der politischen Bildung."]);
  assert.ok(!wp.modelSolution, "keine Musterlösung zur Wippe");
  assert.equal(jd.text, W.WIPPE_JUDGE_TEXT(Q));
  assert.deepEqual(jd.answer, { type: "text" });
  assert.equal(jd.waage, true);
  assert.deepEqual(jd.checklist, W.WIPPE_JUDGE_POINTS, "ohne bewertung.checkliste: die Bestandteile einer Bewertung");
  assert.equal(jd.solution, W.WIPPE_JUDGE_SOL);
  assert.equal(jd.before.length, 1);
  assert.equal(jd.before[0].title, W.WIPPE_BOX.title);
  assert.equal(jd.before[0].color, "blue");
  // Erklärvideo der Lehrkraft zum Operator „bewerten“ (08.12.2026): vorausgefüllt in der Bewertungsaufgabe, nie bei der Wippe selbst
  assert.deepEqual(jd.videos, [{ id: "ET63ODfFmPo", title: "Operatoren in der Sekundarstufe II: Bewerten" }]);
  assert.deepEqual(W.WIPPE_JUDGE_VIDEO, { id: "ET63ODfFmPo", title: "Operatoren in der Sekundarstufe II: Bewerten" });
  assert.ok(!wp.videos, "die Wippe selbst ohne Video");
  assert.equal(last.text, "Fasse zusammen.");
  // gespeicherter Entwurf (Editor, Datenbank): die Wippe bleibt, keine zweite Bewertungsaufgabe
  const again = S.normalizeFbDraft(JSON.parse(JSON.stringify(d)));
  assert.equal(again.tasks.length, 4);
  assert.deepEqual(again.tasks.map((t) => t.answer.type), ["text", "wippe", "text", "text"]);
  assert.equal(again.tasks[2].waage, true);
  assert.deepEqual(again.tasks[2].videos, jd.videos, "das Video bleibt genau einmal");
  // entfernt die Lehrkraft das Video im Editor, kommt es beim Speichern nicht wieder
  const noVid = JSON.parse(JSON.stringify(d)); delete noVid.tasks[2].videos;
  assert.ok(!S.normalizeFbDraft(noVid).tasks[2].videos);
  // eigene Checkliste und Musterlösung der Bewertungsaufgabe
  const own = S.normalizeFbDraft({ titel: "T", aufgaben: [{ antwort: { argumentationswippe: Q, bewertung: { checkliste: ["Du wägst die Senkung des Wahlalters ab."], musterloesung: "Ich bewerte …" } } }] }, { fromAi: true });
  assert.deepEqual(own.tasks[1].checklist, ["Du wägst die Senkung des Wahlalters ab."]);
  assert.equal(own.tasks[1].modelSolution, "Ich bewerte …");
  // Fehler für die planende KI
  assert.throws(() => S.normalizeFbDraft({ titel: "T", aufgaben: [{ antwort: { argumentationswippe: " " } }] }, { fromAi: true }), /Aufgabe 1: Bei der Argumentationswippe fehlt die Urteilsfrage/);
  assert.throws(() => S.normalizeFbDraft({ titel: "T", aufgaben: [{ antwort: { argumentationswippe: "x".repeat(241) } }] }, { fromAi: true }), /Urteilsfrage der Argumentationswippe ist zu lang/);
  assert.throws(() => S.normalizeFbDraft({ titel: "T", aufgaben: Array.from({ length: 4 }, () => ({ antwort: { argumentationswippe: Q } })) }, { fromAi: true }), /Höchstens 3 Argumentationswippen/);
  assert.throws(() => S.normalizeFbDraft({ titel: "T", aufgaben: [{ antwort: { argumentationswippe: Q }, checkliste: ["a", "b", "c", "d", "e", "f"] }] }, { fromAi: true }), /höchstens 5 eigene Punkte/);
  assert.throws(() => S.normalizeFbDraft({ titel: "T", aufgaben: Array.from({ length: 11 }, () => ({ antwort: { argumentationswippe: Q } })).slice(0, 3).concat(Array.from({ length: 15 }, (_, i) => ({ text: "A" + i }))) }, { fromAi: true }), /Höchstens 20 Aufgaben je Feibeitsblatt – die Bewertungsaufgaben/);
  // die Waage nur an einer Textaufgabe
  assert.ok(!S.normalizeFbDraft({ tasks: [{ text: "x", answer: { type: "photo" }, waage: true }] }).tasks[0].waage);
});

test("Editor: fbWippePair legt dieselben zwei Aufgaben an wie der Konnektor ohne bewertung", () => {
  const pair = S.fbWippePair(Q);
  const viaAi = S.normalizeFbDraft({ titel: "T", aufgaben: [{ antwort: { argumentationswippe: Q } }] }, { fromAi: true }).tasks;
  const viaEd = S.normalizeFbDraft({ title: "T", tasks: pair }).tasks;
  assert.deepEqual(viaEd, viaAi);
  assert.deepEqual(viaEd[1].videos, [S.fbWippeVideo()], "mit dem Erklärvideo");
  assert.notEqual(S.fbWippePair(Q)[1].videos[0], S.fbWippePair(Q)[1].videos[0], "je Paar eine eigene Kopie");
});

test("Checkliste und Lösungsteil: zur Wippe bis zu 5 eigene Punkte, keine Musterlösung; KI-Feedback auch ohne eigene Punkte", () => {
  const d = S.normalizeFbDraft({ titel: "T", aufgaben: [{ antwort: { argumentationswippe: Q } }] }, { fromAi: true });
  assert.deepEqual(S.fbCheckOpen(d), [], "die Wippe hat ihre drei festen Punkte, die Bewertung ihre Checkliste");
  d.tasks[0].checklist = ["a", "b", "c", "d", "e", "f"];
  d.tasks[0].modelSolution = "gibt es nicht";
  assert.match(S.fbCheckIssues(d).join(" "), /Aufgabe 1: Zur Argumentationswippe höchstens 5 eigene Punkte/);
  assert.equal(S.fbChecklistTasks(d)[0].points.length, 5);
  assert.equal(S.fbSolutionBody(d).tasks[0].text, "", "nie eine Musterlösung zur Wippe");
  const noCk = S.normalizeFbDraft({ title: "T", tasks: [{ text: "Wäge ab.", answer: { type: "wippe", q: Q } }] });
  assert.deepEqual(S.fbCheckOpen(noCk), []);
});

test("Anlegen: createSheet schickt {type:\"wippe\", q}; ohne Urteilsfrage bzw. mit mehr als 3 Wippen eine Meldung", async () => {
  const real = globalThis.fetch; let sent = null;
  globalThis.fetch = async (url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ ok: true, code: "ABC234" }), { status: 200 }); };
  const c = new FbClient("https://fb.example"); c.authKey = "k"; c.priv = {};
  try {
    const d = S.normalizeFbDraft({ titel: "Wahlalter", aufgaben: [{ antwort: { argumentationswippe: Q } }] }, { fromAi: true });
    await c.createSheet(d);
    await assert.rejects(c.createSheet({ title: "T", tasks: [{ text: "x", solution: "", answer: { type: "wippe", q: " " } }] }), /Aufgabe 1: Bitte tragen Sie bei der Argumentationswippe die Urteilsfrage ein/);
    await assert.rejects(c.createSheet({ title: "T", tasks: Array.from({ length: 4 }, () => ({ text: "x", solution: "", answer: { type: "wippe", q: Q } })) }), /Höchstens 3 Argumentationswippen/);
  } finally { globalThis.fetch = real; }
  assert.deepEqual(sent.tasks[0].answer, { type: "wippe", q: Q });
  assert.equal(sent.tasks[0].text, W.WIPPE_TASK_TEXT(Q));
  assert.equal(sent.tasks[1].text, W.WIPPE_JUDGE_TEXT(Q));
  assert.ok(!sent.tasks[1].answer, "Textfeld ohne answer");
  assert.equal(sent.tasks[1].before.length, 1);
  assert.equal(sent.tasks[1].before[0].title, W.WIPPE_BOX.title);
  assert.equal(sent.tasks[1].before[0].color, "blue");
  // der Infokasten kommt mit seiner Formatierung (fett) im Feibeitsblatt an
  assert.ok(sent.tasks[1].before[0].body.some((p) => p.some((r) => r.f === "b")));
  assert.equal(sent.tasks[1].solution, W.WIPPE_JUDGE_SOL);
});

test("Waage: eingebautes Bild (kein Bild der Sitzung) als Miniatur neben der Bewertungsaufgabe – zuerst, mit Beschreibung; nicht, wenn die Aufgabe schon 5 Bilder hat", async () => {
  const d = S.normalizeFbDraft({ titel: "T", aufgaben: [{ antwort: { argumentationswippe: Q } }] }, { fromAi: true });
  const items = M.mediaItems(d.tasks, []);
  assert.equal(items.length, 1);
  assert.deepEqual({ task: items[0].task, kind: items[0].kind, ref: items[0].ref, problem: items[0].problem, builtin: items[0].file.builtin }, { task: 2, kind: "image", ref: { mode: "thumb", alt: W.WAAGE_ALT }, problem: "", builtin: true });
  assert.equal(await M.uploadIdOf("ABC234", 2, "image", "waage"), await M.uploadIdOf("ABC234", 2, "image", items[0].file.id), "feste Kennung – „Erneut versuchen“ legt nichts doppelt an");
  const blob = M.waageBlob();
  assert.equal(blob.type, "image/svg+xml");
  assert.match(await blob.text(), /^<svg [^>]*width="400" height="300"/);
  const full = { text: "x", waage: true, images: Array.from({ length: 5 }, (_, i) => ({ file: String(i).padStart(16, "a") })) };
  assert.equal(M.mediaItems([full], []).filter((x) => x.file === M.WAAGE_FILE).length, 0);
});

test("Vorhandenes Feibeitsblatt als Entwurf: Wippe bleibt {type:\"wippe\", q} (keine zweite Bewertungsaufgabe), die Waage wird an ihrer Beschreibung erkannt", () => {
  const { draft, notes } = sheetToDraft({ title: "T", tasks: [
    { text: W.WIPPE_TASK_TEXT(Q), solution: "", answer: { type: "wippe", q: Q } },
    { text: W.WIPPE_JUDGE_TEXT(Q), solution: W.WIPPE_JUDGE_SOL, answer: { type: "text" }, images: [{ id: "a", mode: "thumb", alt: W.WAAGE_ALT }] },
    { text: "Andere", solution: "", answer: { type: "text" }, images: [{ id: "b", mode: "inline", alt: "Karikatur" }] }] },
    { checklist: { tasks: [{ n: 1, points: ["Du nennst X."] }, { n: 2, points: W.WIPPE_JUDGE_POINTS }] } });
  assert.equal(draft.tasks.length, 3);
  assert.deepEqual(draft.tasks[0].answer, { type: "wippe", q: Q });
  assert.deepEqual(draft.tasks[0].checklist, ["Du nennst X."]);
  assert.equal(draft.tasks[1].waage, true);
  assert.ok(!draft.tasks[2].waage);
  assert.deepEqual(notes, ["Aufgabe 3: Bilder werden nicht übernommen."]);
});

test("Mit Claude überarbeiten: Schnappschuss mit Urteilsfrage, feste Punkte im Text, höchstens 5 eigene Punkte, keine Musterlösung", () => {
  const sheet = { code: "K7QM4X", title: "Wahlalter", tasks: [
    { text: W.WIPPE_TASK_TEXT(Q), solution: "", answer: { type: "wippe", q: Q } },
    { text: W.WIPPE_JUDGE_TEXT(Q), solution: W.WIPPE_JUDGE_SOL, answer: { type: "text" } }] };
  const d = R.revSnapshot(sheet, { final: { ai: false, tasks: [{ n: 1, points: ["a", "b", "c", "d", "e", "f"] }, { n: 2, points: ["Du bewertest."] }] } }, null, 10);
  assert.equal(d.tasks[0].type, "wippe");
  assert.equal(d.tasks[0].q, Q);
  assert.equal(d.current.checklist[0].points.length, 5);
  const t = R.revText("0123456789abcdef", d);
  assert.ok(t.includes("## Aufgabe 1 (Argumentationswippe)") && t.includes(Q) && W.WIPPE_FIXED.every((p) => t.includes(p)), t);
  assert.ok(R.REV_RULES.includes("Bewertungsaufgabe zu einer Argumentationswippe (Operator „bewerten“)"));
  const ok = R.revResult({ aufgaben: [{ nr: 1, checkliste: ["Du nennst das Argument der politischen Bildung."], musterloesung: "gibt es nicht" }, { nr: 2, checkliste: ["Du bewertest die Senkung."], musterloesung: "Ich …" }], sachlage: "S" }, d);
  assert.deepEqual(ok.result.tasks[0], { n: 1, points: ["Du nennst das Argument der politischen Bildung."], text: "" });
  assert.ok(ok.notes.some((n) => n.includes("(Argumentationswippe) gibt es keine Musterlösung")));
  assert.ok(!ok.notes.some((n) => n.includes("Zu Aufgabe 1 fehlt noch eine Musterlösung")));
  const none = R.revResult({ aufgaben: [{ nr: 2, checkliste: ["Du bewertest."], musterloesung: "…" }], sachlage: "S" }, d);
  assert.deepEqual(none.result.tasks[0].points, [], "zur Wippe sind eigene Punkte freiwillig");
  assert.match(R.revResult({ aufgaben: [{ nr: 1, checkliste: ["a1", "b1", "c1", "d1", "e1", "f1"] }, { nr: 2, checkliste: ["x"] }] }, d).error, /Zur Argumentationswippe höchstens 5 eigene Punkte/);
  assert.equal(R.cleanRevisionResult({ tasks: [{ n: 1, points: ["a", "b", "c", "d", "e", "f"], text: "x" }, { n: 2, points: ["y"], text: "z" }] }, d).tasks[0].points.length, 5);
});

test("Planung: Hinweise zur Feibeitsblatt-Wippe in jedem Prompt, der Feibeitsblätter kennt; die Präsentations-Wippe nennt sie", async () => {
  assert.ok(S.FEIBEITSBLATT_INFO.includes(S.FB_WIPPE_PLAN));
  assert.match(S.FB_WIPPE_PLAN, /Operator „bewerten“/);
  assert.match(S.FB_WIPPE_PLAN, /nie die persönliche Gewichtung/);
  const WI = await import("../../public/wippe.js");
  assert.match(WI.wippePlanningRule(), /Feibeitsblatt mit Argumentationswippe und Bewertungsaufgabe/);
  assert.match(S.WIPPE_CHAT_RULE, /Feibeitsblatt mit Argumentationswippe und Bewertungsaufgabe/);
});

/* ---------- Connector ---------- */
async function mcp(c, method, params) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent }; };

test("Connector: propose_feibeitsblatt kennt die Argumentationswippe (Schema, Beschreibung) und meldet die eingefügte Bewertungsaufgabe", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = Date.UTC(2026, 11, 7, 9, 0);
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  const pf = (await mcp(c, "tools/list", {})).tools.find((t) => t.name === "propose_feibeitsblatt");
  const ans = pf.inputSchema.properties.aufgaben.items.properties.antwort;
  const br = ans.oneOf.find((o) => o.properties && o.properties.argumentationswippe);
  assert.ok(br, "eigener Zweig im Schema");
  assert.deepEqual(br.required, ["argumentationswippe"]);
  assert.equal(br.properties.argumentationswippe.maxLength, 240);
  assert.deepEqual(Object.keys(br.properties.bewertung.properties), ["checkliste", "musterloesung"]);
  assert.ok(ans.description.includes(S.FB_WIPPE_HINT));
  assert.ok(pf.description.includes(S.FB_WIPPE_PLAN), "über FEIBEITSBLATT_INFO");
  const l = await L.createLesson(c.db, { subject: "powi", klass: "9A", title: "Wahlalter", date: "2026-12-08", startTime: "07:50" }, c.now);
  const r = await tool(c, "propose_feibeitsblatt", { lesson_id: l.id, titel: "Wahlalter ab 16?", aufgaben: [
    { text: "Lies M1.", checkliste: ["Du nennst die Wahlbeteiligung junger Menschen."], musterloesung: "…" },
    { text: "", antwort: { argumentationswippe: Q, bewertung: { checkliste: ["Du nennst ein Kriterium wie Reife."], musterloesung: "Ich bewerte …" } } }], sachlage: "S" });
  assert.equal(r.isError, false, r.text);
  assert.match(r.text, /^Entwurf gespeichert \(3 Aufgaben, /);
  assert.ok(r.text.includes("Hinter der Argumentationswippe (Aufgabe 2) steht die Bewertungsaufgabe (Aufgabe 3) mit dem Infokasten „So bewertest du eine Frage“, einer Waage und dem Video „Operatoren in der Sekundarstufe II: Bewerten“."), r.text);
  const row = await c.db.prepare("SELECT data FROM fb_drafts WHERE lesson_id=?1").bind(l.id).first();
  const d = JSON.parse(row.data);
  assert.deepEqual(d.tasks.map((t) => t.answer.type), ["text", "wippe", "text"]);
  assert.equal(d.tasks[2].waage, true);
  assert.deepEqual(d.tasks[2].videos, [{ id: "ET63ODfFmPo", title: "Operatoren in der Sekundarstufe II: Bewerten" }]);
  const bad = await tool(c, "propose_feibeitsblatt", { lesson_id: l.id, titel: "X", aufgaben: [{ antwort: { argumentationswippe: " " } }] });
  assert.ok(bad.isError && bad.text.includes("Bei der Argumentationswippe fehlt die Urteilsfrage"), bad.text);
});

test("Notfall-Feibeitsblatt: Wippe als leere Pro/Contra-Tabelle, die Urteilsfrage steht darüber", async () => {
  const { inflateSync } = await import("node:zlib");
  const pdf = Buffer.from(await makeAnalogPdf({ code: "K457A4", title: "Wahlalter", tasks: [{ text: W.WIPPE_TASK_TEXT(Q), answer: { type: "wippe", q: Q } }], shows: new Map(), aiNote: false, checkUrl: "" }));
  const s = pdf.toString("latin1"), shown = [];
  for (const m of s.matchAll(/<<([^>]*?\/FlateDecode[^>]*?)>>\nstream\n/g)) {
    const len = Number(/\/Length (\d+)/.exec(m[1])[1]), start = m.index + m[0].length;
    try { shown.push(inflateSync(pdf.subarray(start, start + len)).toString("latin1")); } catch { /* kein Inhalt */ }
  }
  const content = shown.join("\n");
  assert.match(content, /Pro-Argumente/);
  assert.match(content, /Contra-Argumente/);
  assert.match(content, /Wahlalter/);
});
