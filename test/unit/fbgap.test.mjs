// fbgap.test.mjs – Lückentext im Feibeitsblatt-Entwurf (Wunsch der Lehrkraft vom 29.11.2026): Schreibweise wie im Feibeitsblatt (Block GAP, über
// public/fbanalog.js übernommen), Normalisierung des Entwurfs, Anlegen und Notfall-Feibeitsblatt
import test from "node:test";
import assert from "node:assert/strict";
import { fbGapParse, fbGapExtras, FB_GAP, FB_GAP_HINT, FB_GAP_PLAN, FEIBEITSBLATT_INFO, normalizeFbDraft } from "../../public/shared.js";
import { gapParse, gapExtras, GAP_LIMITS, makeAnalogPdf } from "../../public/fbanalog.js";
import { FbClient } from "../../public/fbclient.js";

test("Lückentext: fbGapParse wie gapParse im Feibeitsblatt (gleiche Grenzen, gleiche Ergebnisse und Meldungen)", () => {
  assert.deepEqual(FB_GAP, GAP_LIMITS);
  const inputs = ["Die Hauptstadt ist [Paris|Lutetia| paris ].\nDer Fluss heißt [ Seine ].", "[a] und [b]", "Kein Wort fehlt.", "Ein [Wort", "Ein Wort]", "[a] und [b [c]]",
    "[a] und [ | ]", "[rot|blau]", "[a|b|c|d|e|f|g]", "[" + "x".repeat(81) + "]", Array(41).fill("[x]").join(" "), "y".repeat(4000) + " [x]", "A [x|y] B"];
  for (const src of inputs) for (const bank of [false, true]) assert.deepEqual(fbGapParse(src, bank), gapParse(src, bank), JSON.stringify(src).slice(0, 40) + " " + bank);
  assert.deepEqual(fbGapExtras("London, Rom;Rom\n Berlin"), gapExtras("London, Rom;Rom\n Berlin"));
});

test("Lückentext: Entwurf vom Konnektor – Variante Pflicht, Schreibweise geprüft (klare Meldung für die planende KI); die Lehrkraft darf Halbfertiges speichern", () => {
  const d = normalizeFbDraft({ titel: "T", aufgaben: [
    { text: "Setze ein.", antwort: { lueckentext: "Die [Seine] fließt durch [Paris].", variante: "bausteine", ablenker: ["Loire", "Loire", " Rhein "] } },
    { text: "Ergänze.", ki_auftrag: "Achte auf die Rechtschreibung.", antwort: { lueckentext: "Paris ist eine [Großstadt|Metropole].", variante: "frei", ablenker: ["x"] } }] }, { fromAi: true });
  assert.deepEqual(d.tasks[0].answer, { type: "gap", mode: "bank", text: "Die [Seine] fließt durch [Paris].", extra: ["Loire", "Rhein"] });
  assert.deepEqual(d.tasks[1].answer, { type: "gap", mode: "free", text: "Paris ist eine [Großstadt|Metropole]." });   // Ablenker nur mit Bausteinen
  assert.equal(d.tasks[1].solution, "Achte auf die Rechtschreibung.");
  assert.throws(() => normalizeFbDraft({ titel: "T", aufgaben: [{ text: "x", antwort: { lueckentext: "Die [Seine].", variante: "?" } }] }, { fromAi: true }), /Aufgabe 1: Beim Lückentext fehlt die variante/);
  assert.throws(() => normalizeFbDraft({ titel: "T", aufgaben: [{ text: "x", antwort: { lueckentext: "Ohne Lücke.", variante: "frei" } }] }, { fromAi: true }), /Aufgabe 1: Lückentext: Der Lückentext braucht mindestens eine Lücke/);
  assert.throws(() => normalizeFbDraft({ titel: "T", aufgaben: [{ text: "x", antwort: { lueckentext: "[a|b]", variante: "bausteine" } }] }, { fromAi: true }), /Mit Bausteinen gibt es je Lücke genau ein richtiges Wort/);
  // gespeicherter Entwurf aus dem Editor (kein fromAi): halbfertig erlaubt
  assert.deepEqual(normalizeFbDraft({ title: "T", tasks: [{ text: "x", answer: { type: "gap", mode: "", text: "noch ohne Lücke" } }] }).tasks[0].answer, { type: "gap", mode: "", text: "noch ohne Lücke" });
  assert.match(FB_GAP_HINT, /nach der Schwierigkeit, wie mit der Lehrkraft abgewogen/);
  assert.match(FB_GAP_HINT, /Synonyme/);
  // die Abwägung steht in jedem Planungs-Prompt, der Feibeitsblätter kennt
  assert.ok(FEIBEITSBLATT_INFO.includes(FB_GAP_PLAN) && /mit der Lehrkraft nach der Schwierigkeit abwägst/.test(FB_GAP_PLAN) && /Synonyme/.test(FB_GAP_PLAN));
});

test("Lückentext: createSheet schickt {type:\"gap\", mode, parts, gaps, extra?} ans Feibeitsblatt; ohne Variante oder mit Fehler in der Schreibweise eine Meldung", async () => {
  const real = globalThis.fetch; let sent = null;
  globalThis.fetch = async (url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ ok: true, code: "ABC234" }), { status: 200 }); };
  const c = new FbClient("https://fb.example"); c.authKey = "k"; c.priv = {};
  try {
    await c.createSheet({ title: "T", tasks: [
      { text: "Setze ein.", solution: "", answer: { type: "gap", mode: "bank", text: "Die [Seine] fließt.", extra: ["Loire"] } },
      { text: "Ergänze.", solution: "", answer: { type: "gap", mode: "free", text: "Eine [Großstadt|Metropole]." } }] });
    await assert.rejects(c.createSheet({ title: "T", tasks: [{ text: "x", solution: "", answer: { type: "gap", mode: "", text: "[a]" } }] }), /Aufgabe 1: Bitte wählen Sie beim Lückentext die Variante/);
    await assert.rejects(c.createSheet({ title: "T", tasks: [{ text: "x", solution: "", answer: { type: "gap", mode: "free", text: "[a" } }] }), /Aufgabe 1: Lückentext: Lücke 1 ist nicht geschlossen/);
  } finally { globalThis.fetch = real; }
  assert.deepEqual(sent.tasks[0].answer, { type: "gap", mode: "bank", parts: ["Die ", " fließt."], gaps: [{ a: "Seine" }], extra: ["Loire"] });
  assert.deepEqual(sent.tasks[1].answer, { type: "gap", mode: "free", parts: ["Eine ", "."], gaps: [{ a: "Großstadt", alts: ["Metropole"] }] });
  assert.equal(sent.tasks[0].solution, "");
});

test("Notfall-Feibeitsblatt: Lückentext mit nummerierten Schreiblinien, Bausteine alphabetisch – ohne Vorgaben nie die Lösungen", async () => {
  const { inflateSync } = await import("node:zlib");
  const t = [{ text: "Setze ein.", answer: { type: "gap", mode: "bank", parts: ["Die ", " fließt."], gaps: [{ a: "Seine" }], extra: ["Loire"] } },
    { text: "Ergänze.", answer: { type: "gap", mode: "free", parts: ["Eine ", "."], gaps: [{ a: "Großstadt", alts: ["Metropole"] }] } }];
  const pdf = Buffer.from(await makeAnalogPdf({ code: "K457A4", title: "Lücken", tasks: t, shows: new Map(), aiNote: false, checkUrl: "" }));
  const s = pdf.toString("latin1"), shown = [];
  for (const m of s.matchAll(/<<([^>]*?\/FlateDecode[^>]*?)>>\nstream\n/g)) {
    const len = Number(/\/Length (\d+)/.exec(m[1])[1]), start = m.index + m[0].length;
    try { shown.push(inflateSync(pdf.subarray(start, start + len)).toString("latin1")); } catch { /* kein Inhalt */ }
  }
  const content = shown.join("\n");
  assert.match(content, /\(Bausteine: ?\) Tj/);
  assert.match(content, /\( Loire \\267 Seine\) Tj/);
  assert.match(content, /\\\(1\\\) _{16}/);
  assert.doesNotMatch(content, /Gro\\337stadt|Metropole/);
});

test("Lückentext: „Vorhandenes Feibeitsblatt“ als Entwurf – zurück in die Klammer-Schreibweise samt Synonymen und Ablenkern", async () => {
  const { sheetToDraft } = await import("../../public/sessionfile.js");
  const { draft } = sheetToDraft({ title: "T", tasks: [
    { text: "Setze ein.", solution: "", answer: { type: "gap", mode: "bank", parts: ["Die ", " fließt."], gaps: [{ a: "Seine" }], extra: ["Loire"] } },
    { text: "Ergänze.", solution: "Achte auf …", answer: { type: "gap", mode: "free", parts: ["Eine ", "."], gaps: [{ a: "Großstadt", alts: ["Metropole"] }] } }] });
  assert.deepEqual(draft.tasks[0].answer, { type: "gap", mode: "bank", text: "Die [Seine] fließt.", extra: ["Loire"] });
  assert.deepEqual(draft.tasks[1].answer, { type: "gap", mode: "free", text: "Eine [Großstadt|Metropole]." });
});
