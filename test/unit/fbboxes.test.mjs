// fbboxes.test.mjs – Infokästen vor und hinter Aufgaben im Feibeitsblatt (Wunsch der Lehrkraft vom 01.12.2026): Texte der Lehrkraft zwischen den
// Aufgaben mit Titel (groß und fett), Text (**fett**, Links) und zartem Hintergrund. Unterricks nimmt sie von der planenden KI (propose_feibeitsblatt:
// infokaesten_davor an einer Aufgabe, infokaesten_ende) und im Entwurf (before je Aufgabe, after) entgegen, legt sie im Feibeitsblatt an (before/after
// mit Läufen) und übernimmt sie aus einem vorhandenen Blatt (sheetToDraft). Das Notfall-Feibeitsblatt zeichnet sie (fbanalog.js, Block BOX).
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { inflateSync } from "node:zlib";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const S = await import("../../public/shared.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");
const { FbClient, boxesOut, boxesLost, FB_BOX_LOST } = await import("../../public/fbclient.js");
const P = await import("../../public/planning.js");
const F = await import("./stop-fixtures.mjs");
const { claudeSelbstlernPrompt } = await import("../../public/selbstlern.js");
const { sheetToDraft } = await import("../../public/sessionfile.js");
const A = await import("../../public/fbanalog.js");

const msg = (fn) => { try { fn(); } catch (e) { return e.message; } assert.fail("kein Fehler"); };

test("Infokästen: Grenzen und Farben wie im Feibeitsblatt; Farben deutsch (rot … blau) oder wie gespeichert (red … blue)", () => {
  assert.deepEqual(S.FB_BOX, { perSheet: 20, title: 120, text: 4000 });
  assert.deepEqual(S.FB_BOX_COLORS.map((c) => c[0]), ["red", "orange", "yellow", "green", "blue"]);
  assert.equal(S.fbBoxColor("gruen"), "green");
  assert.equal(S.fbBoxColor("Grün"), "green");
  assert.equal(S.fbBoxColor("blue"), "blue");
  assert.equal(S.fbBoxColor("pink"), "");
  assert.equal(S.fbBox({ titel: " ", text: "" }), null);
  assert.deepEqual(S.fbBox({ titel: "Teil\nA", text: " **x** ", farbe: "rot", extra: 1 }), { title: "Teil A", text: "**x**", color: "red" });
});

test("Entwurf von der KI: infokaesten_davor an der Aufgabe, infokaesten_ende am Blatt; Infokästen einer leeren Aufgabe rücken vor die nächste; klare Meldungen", () => {
  const d = S.normalizeFbDraft({ titel: "Wasser", aufgaben: [
    { text: "Erkläre A.", ki_auftrag: "Achte auf A.", infokaesten_davor: [{ titel: "Teil A", text: "Lies **M1**.", farbe: "blau" }] },
    { text: " ", infokaesten_davor: [{ text: "Zwischenhinweis" }] },
    { text: "Erkläre B.", ki_auftrag: "Achte auf B." }],
    infokaesten_ende: [{ titel: "Geschafft!", farbe: "gruen" }] }, { fromAi: true });
  assert.equal(d.tasks.length, 2);
  assert.deepEqual(d.tasks[0].before, [{ title: "Teil A", text: "Lies **M1**.", color: "blue" }]);
  assert.deepEqual(d.tasks[1].before, [{ title: "", text: "Zwischenhinweis", color: "" }]);
  assert.deepEqual(d.after, [{ title: "Geschafft!", text: "", color: "green" }]);
  assert.equal(S.fbBoxCount(d), 3);
  // die ersten Namen textfelder_davor / textfelder_ende gelten weiter
  const old = S.normalizeFbDraft({ titel: "T", aufgaben: [{ text: "A", textfelder_davor: [{ titel: "Alt" }] }], textfelder_ende: [{ text: "Ende" }] }, { fromAi: true });
  assert.deepEqual([old.tasks[0].before[0].title, old.after[0].text], ["Alt", "Ende"]);
  // ohne Infokästen: keine Felder (Entwürfe wie bisher)
  const plain = S.normalizeFbDraft({ titel: "T", aufgaben: [{ text: "A", ki_auftrag: "x" }] }, { fromAi: true });
  assert.equal("before" in plain.tasks[0] || "after" in plain, false);
  // Meldungen an die planende KI
  assert.equal(msg(() => S.normalizeFbDraft({ aufgaben: [{ text: "A", infokaesten_davor: [{ titel: "x".repeat(121) }] }] }, { fromAi: true })), "Infokasten vor Aufgabe 1: Der Titel ist zu lang (höchstens 120 Zeichen).");
  assert.equal(msg(() => S.normalizeFbDraft({ aufgaben: [{ text: "A" }], infokaesten_ende: [{ text: "y".repeat(4001) }] }, { fromAi: true })), "Infokasten nach der letzten Aufgabe: Der Text ist zu lang (höchstens 4000 Zeichen).");
  assert.match(msg(() => S.normalizeFbDraft({ aufgaben: [{ text: "A", infokaesten_davor: [{ titel: "x", farbe: "pink" }] }] }, { fromAi: true })), /^Infokasten vor Aufgabe 1: Die Farbe ist ungültig/);
  const many = (k) => Array.from({ length: k }, (_, j) => ({ titel: "T" + j }));
  assert.equal(msg(() => S.normalizeFbDraft({ aufgaben: [{ text: "A", infokaesten_davor: many(15) }], infokaesten_ende: many(6) }, { fromAi: true })), "Höchstens 20 Infokästen je Feibeitsblatt.");
  // im Editor gespeichert (before/after): ohne Meldung, höchstens 20, die späteren entfallen
  const ed = S.normalizeFbDraft({ title: "T", tasks: [{ text: "A", before: many(15).map((b) => ({ title: b.titel })) }], after: many(9).map((b) => ({ title: b.titel, color: "yellow" })) });
  assert.equal(ed.tasks[0].before.length, 15);
  assert.equal(ed.after.length, 5);
  assert.equal(ed.after[0].color, "yellow");
});

test("propose_feibeitsblatt: infokaesten_davor je Aufgabe und infokaesten_ende (titel, text, farbe rot … blau); die Beschreibung erklärt sie", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  const tools = (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result.tools;
  const pf = tools.find((x) => x.name === "propose_feibeitsblatt"), props = pf.inputSchema.properties;
  assert.ok(pf.description.includes(S.FB_BOX_HINT));
  const box = props.aufgaben.items.properties.infokaesten_davor;
  assert.equal(box.maxItems, 20);
  assert.deepEqual(Object.keys(box.items.properties), ["titel", "text", "farbe"]);
  assert.deepEqual(box.items.properties.farbe.enum, ["rot", "orange", "gelb", "gruen", "blau"]);
  assert.equal(box.items.properties.titel.maxLength, 120);
  assert.equal(box.items.properties.text.maxLength, 4000);
  assert.deepEqual(props.infokaesten_ende.items, box.items);
  assert.ok(!props.aufgaben.items.required.includes("infokaesten_davor"));
  assert.ok(!pf.inputSchema.required.includes("infokaesten_ende"));
  for (const w of ["infokaesten_davor", "infokaesten_ende", "titel", "gruen", "höchstens 20"]) assert.ok(S.FB_BOX_HINT.includes(w), w);
  // auch der Entwurf aus der Plattform („Feibeitsblatt mit KI entwerfen“) kennt sie
  const [sys] = S.feibeitsblattMessages({ subject: "powi", klass: "8A", lesson: { title: "T" } }, "", "");
  assert.ok(sys.content.includes("\"infokaesten_davor\": [{\"titel\": \"…\", \"text\": \"…\", \"farbe\": \"blau\"}]") && sys.content.includes(S.FB_BOX_HINT));
});

test("Anlegen: before je Aufgabe und after an der letzten, Text als Läufe (**fett**, Links), Farbe nur wenn gewählt; zu lang → Meldung statt Kürzen", async () => {
  const d = S.normalizeFbDraft({ title: "Wasser", tasks: [
    { text: "Erkläre A.", solution: "Achte auf A.", before: [{ title: "Teil A", text: "Lies **M1** und [die Karte](https://example.org/karte).", color: "blue" }] },
    { text: "Erkläre B.", solution: "", before: [{ title: "", text: "Jetzt Teil B." }] }], after: [{ title: "Geschafft!", color: "green" }] });
  const real = globalThis.fetch; let sent = null;
  globalThis.fetch = async (url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ ok: true, code: "ABC234", boxCount: 3 }), { status: 200 }); };
  const c = new FbClient("https://fb.example"); c.authKey = "k"; c.priv = {};
  try { await c.createSheet(d); } finally { globalThis.fetch = real; }
  assert.deepEqual(sent.tasks[0].before, [{ title: "Teil A", body: [[{ t: "Lies " }, { t: "M1", f: "b" }, { t: " und " }, { t: "die Karte", h: "https://example.org/karte" }, { t: "." }]], color: "blue" }]);
  assert.deepEqual(sent.tasks[1].before, [{ body: [[{ t: "Jetzt Teil B." }]] }]);
  assert.deepEqual(sent.tasks[1].after, [{ title: "Geschafft!", color: "green" }]);
  assert.equal("after" in sent.tasks[0], false);
  assert.throws(() => boxesOut([{ title: "Lang", text: "z".repeat(4001) }], "vor Aufgabe 1"), /Infokasten vor Aufgabe 1 „Lang“: Der Text ist zu lang \(höchstens 4000 Zeichen\)\./);
});

test("Vorhandenes Blatt → Entwurf (sheetToDraft): Infokästen mit **fett** und Links zurück, after der letzten Aufgabe ans Ende", () => {
  const { draft } = sheetToDraft({ title: "T", tasks: [
    { text: "A", before: [{ title: "Teil A", body: [[{ t: "Lies " }, { t: "M1", f: "b" }, { t: " – Karte", h: "https://example.org/k" }]], color: "blue" }] },
    { text: "B", after: [{ title: "Ende", color: "green" }] }] });
  assert.deepEqual(draft.tasks[0].before, [{ title: "Teil A", text: "Lies **M1**[ – Karte](https://example.org/k)", color: "blue" }]);
  assert.equal("before" in draft.tasks[1], false);
  assert.deepEqual(draft.after, [{ title: "Ende", text: "", color: "green" }]);
});

test("Notfall-Feibeitsblatt (fbanalog.js aus dem Feibeitsblatt): Infokästen als Fläche in ihrer Farbe an ihrer Stelle, Titel fett", async () => {
  const tasks = [{ text: "Erkläre A.", before: [{ title: "Teil A", body: [[{ t: "Lies " }, { t: "M1", f: "b" }]], color: "blue" }], answer: { type: "text" } },
    { text: "Erkläre B.", answer: { type: "text" }, after: [{ title: "Geschafft!", color: "green" }] }];
  const pdf = await A.makeAnalogPdf({ code: "ABC234", title: "T", tasks, shows: new Map(), aiNote: false, checkUrl: "" });
  const s = Buffer.from(pdf).toString("latin1"), content = [];
  for (const m of s.matchAll(/<<([^>]*?\/Length (\d+)[^>]*?)>>\nstream\n/g)) {
    const start = m.index + m[0].length, raw = Buffer.from(pdf).subarray(start, start + Number(m[2]));
    content.push((/FlateDecode/.test(m[1]) ? inflateSync(raw) : raw).toString("latin1"));
  }
  const all = content.join("\n");
  assert.match(all, /0\.886 0\.929 0\.973 rg [\d.]+ [\d.]+ [\d.]+ [\d.]+ re f/, "blaue Fläche");
  assert.match(all, /0\.894 0\.945 0\.875 rg [\d.]+ [\d.]+ [\d.]+ [\d.]+ re f/, "grüne Fläche");
  assert.match(all, /\/F2 14 Tf [\d.]+ [\d.]+ Td \(Teil A\) Tj/, "Titel fett, 14 pt");
  assert.ok(all.indexOf("(Teil A)") < all.indexOf("(Aufgabe 1)") && all.indexOf("(Geschafft!)") > all.indexOf("(Aufgabe 2)"));
});

/* ---------- Nachtrag 62: Claude setzt Infokästen von sich aus ein; der Entwurf-Editor ändert auch ihre Stelle; Hinweis bei einem älteren Feibeitsblatt ---------- */
test("Nachtrag 62: Baustein FB_BOX_PLAN – von sich aus, wo sie helfen, nicht bei jedem Blatt, nicht statt Material, selbst anlegen, Farbe sparsam", () => {
  for (const w of ["Infokästen", "Setze sie von dir aus ein, wo sie helfen", "Einleitung oder Situation vor Aufgabe 1", "Hinweis oder Tipp", "Überleitung", "Schlusswort",
    "nicht bei jedem Blatt und nicht statt Material", "`infokaesten_davor`", "`infokaesten_ende`", "`propose_feibeitsblatt`", "statt mich zu bitten, sie anzulegen,",
    "in eine Aufgabenstellung zu schreiben", "Farbe sparsam: meist keine", "gelb für einen Tipp"]) assert.ok(S.FB_BOX_PLAN.includes(w), w);
  assert.equal(S.FB_BOX_PLAN.replace(/z\. B\./g, "zB").split(/\. (?=[A-ZÄÖÜ])/).length, 3, "drei Sätze");
  // die Werkzeugbeschreibung sagt dasselbe kurz: einsetzen, wo sie helfen – nicht mehr „Sparsam einsetzen“ (Farbe nur für besondere Hinweise)
  assert.ok(S.FB_BOX_HINT.includes("Einsetzen, wo sie helfen (nicht bei jedem Blatt), farbe nur für besondere Hinweise") && !S.FB_BOX_HINT.includes("Sparsam einsetzen"));
});

test("Nachtrag 62: „Stunde mit Claude planen“ und Selbstlern-Phase nennen die Infokästen genau einmal (Gymnasium mit iPads) – Jg. 5/6 nie", () => {
  const s = F.sekCtx(P.unitContext), plan = P.claudeLessonPrompt(s);
  assert.equal(plan.split(S.FB_BOX_PLAN).length - 1, 1);
  assert.ok(plan.includes(S.FB_IMAGE_PLAN + " " + S.FB_BOX_PLAN), "direkt nach dem Satz zur Antwortart „foto“");
  assert.ok(!P.claudeLessonPrompt({ ...s, klass: "6B", unit: null, row: null, unitText: "", messages: [] }).includes("Infok"));
  const sl = claudeSelbstlernPrompt({ lessonId: "a".repeat(16), subject: "powi", klass: "8B", lesson: { title: "x" } });
  assert.equal(sl.split(S.FB_BOX_PLAN).length - 1, 1);
  assert.ok(sl.includes("(" + S.FB_IMAGE_HINT + "). " + S.FB_BOX_PLAN), "in der Station Feibeitsblatt, nach dem Satz zur Antwortart „foto“");
  assert.ok(!claudeSelbstlernPrompt({ lessonId: "a".repeat(16), subject: "powi", klass: "6B", lesson: { title: "x" } }).includes("Infok"), "Jg. 5/6: kein Feibeitsblatt");
});

// Entwurf mit Infokästen als kurze Zeichenkette: „[a] 1 [b c] 2 [d]“ = a vor Aufgabe 1, b und c vor Aufgabe 2, d nach der letzten
const draftOf = (spec) => {
  const d = { tasks: [] };
  let pending = [];
  for (const tok of spec.match(/\[[^\]]*\]|\d+/g)) {
    if (tok.startsWith("[")) { pending = tok.slice(1, -1).split(" ").filter(Boolean).map((title) => ({ title, text: "", color: "" })); continue; }
    d.tasks.push({ text: "A" + tok, ...(pending.length ? { before: pending } : {}) }); pending = [];
  }
  if (pending.length) d.after = pending;
  return d;
};
const specOf = (d) => d.tasks.map((t) => (t.before ? "[" + t.before.map((b) => b.title).join(" ") + "] " : "") + t.text.slice(1)).join(" ") + (d.after ? " [" + d.after.map((b) => b.title).join(" ") + "]" : "");
const boxNamed = (d, name) => S.fbBoxOrder(d).find((x) => x.box.title === name).box;

test("Nachtrag 62: Stelle eines Infokastens – ↑/↓ ein Schritt (an einer Aufgabe vorbei an die Stelle davor bzw. danach), „Stelle“ ans Ende der gewählten Stelle", () => {
  assert.equal(specOf(draftOf("[a] 1 [b c] 2 [d]")), "[a] 1 [b c] 2 [d]");
  assert.deepEqual([S.fbBoxWhere(0, 2), S.fbBoxWhere(1, 2), S.fbBoxWhere(2, 2)], ["vor Aufgabe 1", "vor Aufgabe 2", "nach der letzten Aufgabe"]);
  let d = draftOf("[a] 1 [b c] 2 [d]");
  assert.deepEqual(S.fbBoxOrder(d).map((x) => x.box.title + x.j + x.k), ["a00", "b10", "c11", "d20"]);
  assert.ok(S.fbBoxFirst(d, boxNamed(d, "a")) && !S.fbBoxFirst(d, boxNamed(d, "b")) && S.fbBoxLast(d, boxNamed(d, "d")) && !S.fbBoxLast(d, boxNamed(d, "c")));
  const step = (spec, name, dir) => { const x = draftOf(spec), ok = S.fbBoxStep(x, boxNamed(x, name), dir); return (ok ? "" : "nein: ") + specOf(x); };
  assert.equal(step("[a] 1 [b c] 2 [d]", "c", -1), "[a] 1 [c b] 2 [d]", "an derselben Stelle getauscht");
  assert.equal(step("[a] 1 [b c] 2 [d]", "b", -1), "[a b] 1 [c] 2 [d]", "an Aufgabe 1 vorbei: ans Ende der Stelle davor");
  assert.equal(step("[a] 1 [b c] 2 [d]", "c", 1), "[a] 1 [b] 2 [c d]", "an Aufgabe 2 vorbei: an den Anfang der Stelle danach");
  assert.equal(step("[a] 1 2", "a", 1), "1 [a] 2");
  assert.equal(step("1 [a] 2", "a", 1), "1 2 [a]", "als letzter Infokasten vor der letzten Aufgabe geht ↓ noch ans Ende");
  assert.equal(step("[a] 1 2", "a", -1), "nein: [a] 1 2", "ganz oben");
  assert.equal(step("1 2 [a]", "a", 1), "nein: 1 2 [a]", "ganz unten");
  // „Stelle“: ans Ende der gewählten Stelle; dieselbe Stelle oder ungültig → nichts
  const place = (spec, name, to) => { const x = draftOf(spec), ok = S.fbBoxPlace(x, boxNamed(x, name), to); return (ok ? "" : "nein: ") + specOf(x); };
  assert.equal(place("[a] 1 [b c] 2 [d]", "d", 1), "[a] 1 [b c d] 2");
  assert.equal(place("[a] 1 [b c] 2 [d]", "a", 2), "1 [b c] 2 [d a]");
  assert.equal(place("[a] 1 [b c] 2 [d]", "b", 0), "[a b] 1 [c] 2 [d]");
  assert.equal(place("[a] 1 2", "a", 0), "nein: [a] 1 2");
  assert.equal(place("[a] 1 2", "a", 3), "nein: [a] 1 2");
  // leere Listen entfallen, das Objekt bleibt dasselbe
  d = draftOf("[a] 1 2"); const a = boxNamed(d, "a");
  S.fbBoxPlace(d, a, 2);
  assert.ok(!("before" in d.tasks[0]) && d.after[0] === a);
  S.fbBoxStep(d, a, -1);
  assert.ok(!("after" in d) && d.tasks[1].before[0] === a);
});

test("Nachtrag 62: ↑/↓ einer Aufgabe lassen die Infokästen an ihrer Stelle; beim Entfernen rücken sie vor die nächste Aufgabe (nach der letzten: vor die dortigen)", () => {
  const move = (spec, i, dir) => { const x = draftOf(spec), ok = S.fbTaskMove(x, i, dir); return (ok ? "" : "nein: ") + specOf(x); };
  assert.equal(move("[a] 1 [b] 2 3 [c]", 0, 1), "[a] 2 [b] 1 3 [c]", "die Einleitung bleibt oben, „vor Aufgabe 2“ bleibt vor der zweiten Aufgabe");
  assert.equal(move("[a] 1 [b] 2 3 [c]", 2, -1), "[a] 1 [b] 3 2 [c]");
  assert.equal(move("[a] 1 2", 0, -1), "nein: [a] 1 2");
  assert.equal(move("[a] 1 2", 1, 1), "nein: [a] 1 2");
  const rm = (spec, i) => { const x = draftOf(spec); S.fbTaskRemove(x, i); return specOf(x); };
  assert.equal(rm("[a] 1 [b] 2 3", 0), "[a b] 2 3", "vor die nächste Aufgabe (vor deren Infokästen)");
  assert.equal(rm("1 [a] 2 [b]", 1), "1 [a b]", "letzte Aufgabe entfernt: vor die Infokästen nach der letzten Aufgabe");
  assert.equal(rm("[a] 1 2", 1), "[a] 1");
  // gespeichert wie bisher (normalizeFbDraft): before je Aufgabe, after am Blatt
  const d = draftOf("[a] 1 [b] 2 [c]"); S.fbTaskMove(d, 0, 1);
  const n = S.normalizeFbDraft(d);
  assert.deepEqual([n.tasks[0].text, n.tasks[0].before.map((b) => b.title), n.tasks[1].before.map((b) => b.title), n.after.map((b) => b.title)], ["A2", ["a"], ["b"], ["c"]]);
});

test("Nachtrag 62: Hinweis nach dem Anlegen – das Feibeitsblatt meldet weniger Infokästen (boxCount) als gesendet oder kennt sie nicht (ohne boxCount)", async () => {
  assert.equal(FB_BOX_LOST, "Ihr Feibeitsblatt hat die Infokästen nicht übernommen – vermutlich eine ältere Version des Feibeitsblatts. Die Infokästen fehlen im Blatt.");
  assert.equal(boxesLost({ boxesSent: 3, boxCount: 3 }), false);
  assert.equal(boxesLost({ boxesSent: 3, boxCount: 2 }), true);
  assert.equal(boxesLost({ boxesSent: 3 }), true, "älteres Feibeitsblatt: kein boxCount");
  assert.equal(boxesLost({ boxesSent: 0 }), false, "ohne Infokästen nie");
  assert.equal(boxesLost({ code: "ABC234" }), false);
  assert.equal(boxesLost(null), false);
  // createSheet merkt sich, wie viele Infokästen mitgingen (leere entfallen schon vorher)
  const d = S.normalizeFbDraft({ title: "T", tasks: [{ text: "A", before: [{ title: "x" }, { title: " ", text: "" }] }, { text: "B" }], after: [{ text: "Ende" }] });
  const real = globalThis.fetch; const replies = [{ ok: true, code: "ABC234" }, { ok: true, code: "ABC235", boxCount: 2 }];
  globalThis.fetch = async () => new Response(JSON.stringify(replies.shift()), { status: 200 });
  const c = new FbClient("https://fb.example"); c.authKey = "k"; c.priv = {};
  try {
    const r1 = await c.createSheet(d), r2 = await c.createSheet(d);
    assert.deepEqual([r1.boxesSent, boxesLost(r1), r2.boxesSent, boxesLost(r2)], [2, true, 2, false]);
    const r3 = await (globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, code: "ABC236" }), { status: 200 }), c.createSheet({ title: "T", tasks: [{ text: "A" }] }));
    assert.deepEqual([r3.boxesSent, boxesLost(r3)], [0, false]);
  } finally { globalThis.fetch = real; }
});

test("Nachtrag 62: Entwurf-Editor (session.js) – Stelle als Auswahl, ↑/↓ je Infokasten, Hinweis FB_BOX_LOST in der Bestätigung, Infokästen in der Entwurfsliste", async () => {
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../../public/session.js", import.meta.url), "utf8");
  for (const w of ['"Stelle – " + label', 'label + " nach oben"', 'label + " nach unten"', "fbBoxPlace(data, b, Number(e.target.value))", "fbBoxStep(data, b, dir)", "fbTaskMove(data, i, dir)",
    "fbTaskRemove(data, i)", "boxesLost(r) ? h(\"div\", { class: \"notice warn fbbox-lost\", role: \"status\", text: FB_BOX_LOST })", '" Infokasten" : " Infokästen"'])
    assert.ok(src.includes(w), w);
  assert.ok(!src.includes("data.tasks.splice(i - 1, 0, data.tasks.splice(i, 1)[0])"), "↑/↓ einer Aufgabe nimmt die Infokästen nicht mehr mit");
});
