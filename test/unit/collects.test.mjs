// Nachtrag 54 (29.11.2026): Wortwolke und Textbündel in der Live-Präsentation – Sammelfolie erkennen und Einträge prüfen (public/collects.js), Zustand der
// Präsentation (worker/livestate.js), Sammeln im Durable Object (worker/live.js: nur bei offener Folie, je Gerät höchstens die festgelegte Zahl, Ende beim
// Folienwechsel, bei „Präsentation für alle beenden“ und 15 Minuten nach dem Ende der letzten Verbindung der Lehrkraft, Ergebnis nach D1), Wege der Schüler:innen
// (worker/student.js) und der Lehrkraft (worker/live.js, worker/files.js), get_lesson (worker/mcp.js). Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript," + encodeURIComponent("export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"), shortCircuit: true } : n(s, c); }'));

class FakeWs {
  constructor() { this.sent = []; this.closed = null; this.att = null; }
  serializeAttachment(v) { this.att = structuredClone(v); }
  deserializeAttachment() { return this.att === null ? null : structuredClone(this.att); }
  send(m) { if (this.closed) throw new Error("geschlossen"); this.sent.push(m); }
  close(code, reason) { if (!this.closed) this.closed = { code, reason }; }
  msgs() { return this.sent.filter((x) => x !== "pong").map((x) => JSON.parse(x)); }
  last() { const m = this.msgs(); return m[m.length - 1]; }
}
globalThis.WebSocketPair = class { constructor() { this[0] = new FakeWs(); this[1] = new FakeWs(); } };
globalThis.WebSocketRequestResponsePair = class { constructor(a, b) { this.a = a; this.b = b; } };
const NativeResponse = globalThis.Response;
globalThis.Response = class extends NativeResponse {
  constructor(body, init) {
    if (init && init.status === 101) { super(null, { status: 200 }); Object.defineProperty(this, "status", { value: 101 }); this.webSocket = init.webSocket; }
    else super(body, init);
  }
};
// die Uhr des Durable Objects (Date.now) lässt sich stellen
const realNow = Date.now;
let CLOCK = 1_800_000_000_000;
Date.now = () => CLOCK;
test.after(() => { Date.now = realNow; });

const C = await import("../../public/collects.js");
const P = await import("../../public/polls.js");
const { LIVE_IDLE, liveReduce, liveCollect, collectSlideOf, collectReduce, livePoll } = await import("../../worker/livestate.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const { LiveRoom, TEACHER_GRACE_MS, routeTeacherCollects, routeTeacherCollectHide, routeTeacherCollectReset, byVoter, resultHide } = await import("../../worker/live.js");
const { routeStudentLesson, routeStudentCollect } = await import("../../worker/student.js");
const F = await import("../../worker/files.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { setSetting, COLUMNS } = await import("../../worker/db.js");
const { sha256Hex } = await import("../../worker/lib.js");
const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");

const FILE = "0123456789abcdef", FILE2 = "fedcba9876543210", LESSON = "aaaaaaaaaaaaaaaa", SECRET = "nur-test-geheimnis-sammlung", TT = "lehrkraft-token-sammlung";
const Q1 = "Was fällt dir zum Begriff Demokratie ein?", Q2 = "Was nimmst du aus der heutigen Stunde mit?";
const SLIDES = [{ n: 2, kind: "cloud", q: Q1, max: 2 }, { n: 4, kind: "texts", q: Q2, max: 1 }];
const K2 = C.collectKey(FILE, 2), K4 = C.collectKey(FILE, 4), K5 = C.collectKey(FILE, 5);
const V1 = "pruefwert-geraet-eins-xxxxxxxx", V2 = "pruefwert-geraet-zwei-xxxxxxxx", V3 = "pruefwert-geraet-drei-xxxxxxxx";

/* ---------- Sammelfolie erkennen ---------- */
test("Unsichtbare Zeile: Wortwolke bzw. Textbündel mit Fragestellung und Höchstzahl – in vielen Schreibweisen, umbrochen und in Textstücken", () => {
  assert.equal(C.collectMarkLine({ kind: "cloud", q: Q1, max: 3 }), "Unterricks-Wortwolke: " + Q1 + " | 3");
  assert.equal(C.collectMarkLine({ kind: "texts", q: Q2, max: 1 }), "Unterricks-Textbündel: " + Q2 + " | 1");
  for (const kind of C.COLLECT_KINDS) for (const max of [1, 3, 10]) {
    assert.deepEqual(C.parseCollectMark(C.collectMarkLine({ kind, q: Q1, max })), { kind, q: Q1, max, given: true }, kind + " " + max);
  }
  const ok = (line, kind, max = 3, q = "Frage?") => assert.deepEqual(C.parseCollectMark(line), { kind, q, max, given: true }, line);
  ok("Unterricks-Wortwolke: Frage? | 3", "cloud");
  ok("Unterricks Wortwolke Frage? | 3", "cloud");                       // ohne Bindestrich und Doppelpunkt
  ok("Unterricks - Wortwolke : Frage? | 3", "cloud");
  ok("U n t e r r i c k s - W o r t w o l k e : Frage? | 3", "cloud");   // gesperrt gesetzt
  ok("UNTERRICKS–WORTWOLKE： Frage? ｜ 3", "cloud");                       // Gedankenstrich, Doppelpunkt und Strich in voller Breite
  ok("unterricks—wortwolke: „Frage?“ ¦ 3 Begriffe", "cloud");             // Anführungszeichen, Strich ¦, Zahl mit Wort
  ok("Unterricks-Textbündel: Frage? | 1", "texts", 1);
  ok("Unterricks-Textbündel: Frage? | 2", "texts", 2);              // „ü“ zerlegt (u + Trema)
  ok("Unterricks-Textbuendel: Frage? | 2", "texts", 2);
  ok("Unterricks-Textbundel: Frage? | 2", "texts", 2);
  ok("UNTERRICKS-TEXTBÜNDEL: Frage? | 2", "texts", 2);
  ok("Unterricks-Textbündel Frage? | 10", "texts", 10);
  // ohne bzw. mit ungültiger Höchstzahl: die Vorgabe der Art (Wortwolke 3, Textbündel 1) – given zeigt, dass die Zeile sie nicht nennt
  assert.deepEqual(C.parseCollectMark("Unterricks-Wortwolke: Frage?"), { kind: "cloud", q: "Frage?", max: 3, given: false });
  assert.deepEqual(C.parseCollectMark("Unterricks-Textbündel: Frage?"), { kind: "texts", q: "Frage?", max: 1, given: false });
  assert.deepEqual(C.parseCollectMark("Unterricks-Wortwolke: Frage? | 11"), { kind: "cloud", q: "Frage?", max: 3, given: false }, "über 10");
  assert.deepEqual(C.parseCollectMark("Unterricks-Wortwolke: Frage? | 0"), { kind: "cloud", q: "Frage?", max: 3, given: false }, "unter 1");
  assert.equal(C.parseCollectMark("Unterricks-Wortwolke: | 3"), null, "ohne Fragestellung");
  assert.equal(C.parseCollectMark("Wortwolke: Frage? | 3"), null, "ohne die Marke");
  assert.equal(C.parseCollectMark("Unterricks-Umfrage: Frage? | Ja | Nein"), null, "eine Umfrage ist keine Sammelfolie");
  assert.equal(C.parseCollectMark("Unterricks-Wortwolke: " + "x".repeat(C.COLLECT_LIMITS.question + 1) + " | 3").q.length, C.COLLECT_LIMITS.question, "die Fragestellung wird gekürzt");
  // beide Marken in einer Zeile: die erste gilt
  assert.equal(C.parseCollectMark("Unterricks-Textbündel: A? | 1 Unterricks-Wortwolke: B? | 3").kind, "texts");
  // umbrochen: die Zeile endet mit „|“ bzw. die nächste beginnt damit – eine folgende andere unsichtbare Zeile gehört nie dazu
  assert.deepEqual(C.collectMarkOf(["Demokratie", "Unterricks-Wortwolke: " + Q1 + " |", "4", "Unterricks-Phase: 2"]), { kind: "cloud", q: Q1, max: 4 });
  assert.deepEqual(C.collectMarkOf([{ text: "Unterricks-Textbündel: " + Q2 }, { text: "| 2" }]), { kind: "texts", q: Q2, max: 2 });
  assert.deepEqual(C.collectMarkOf(["Unterricks-Wortwolke: " + Q1 + " |", "Unterricks-Phase: 2"]), { kind: "cloud", q: Q1, max: 3 }, "die Phase ist keine Höchstzahl");
  // Textstücke (PDF.js) tragen die ganze Zeile, die Zeilen nur einen Teil: es gilt der Kandidat, der die Höchstzahl nennt
  assert.deepEqual(C.collectMarkOf(["Unterricks-Wortwolke: " + Q1], [{ str: "Unterricks-Wortwolke: " + Q1 + " | 5" }]), { kind: "cloud", q: Q1, max: 5 });
  assert.deepEqual(C.collectMarkOf(["Schicke in Unterricks bis zu 3 Begriffe.", "Demokratie"]), null, "eine Folie ohne Marke ist keine Sammelfolie");
  assert.equal(C.collectMarkOf(null), null);
});

test("Sammelfolien einer Präsentation: geprüft, je Folie eine, sortiert; von der Lehrkraft streng; hand gilt vor der PDF; eine Umfrage auf derselben Folie gewinnt", () => {
  assert.deepEqual(C.cleanCollectSlides([{ n: 4, kind: "texts", q: " B? ", max: 1 }, { n: 2, kind: "cloud", q: Q1, max: 2 }, { n: 2, kind: "texts", q: "doppelt", max: 1 },
    { n: 9, kind: "cloud", q: "zu weit", max: 3 }, { n: 3, kind: "bild", q: "falsche Art", max: 3 }, { n: 1, kind: "cloud", q: "ohne gültige Zahl", max: 99 }, null], 5),
  [{ n: 1, kind: "cloud", q: "ohne gültige Zahl", max: 3 }, { n: 2, kind: "cloud", q: Q1, max: 2 }, { n: 4, kind: "texts", q: "B?", max: 1 }]);
  assert.equal(C.cleanCollectSlides([{ n: 2, kind: "cloud", q: Q1, max: 11 }], 5, true), undefined, "streng: Höchstzahl über 10 → ungültig");
  assert.equal(C.cleanCollectSlides([{ n: 2, kind: "cloud", q: Q1 }], 5, true), undefined, "streng: ohne Höchstzahl → ungültig");
  assert.equal(C.cleanCollectSlides([{ n: 2, kind: "cloud", q: "", max: 3 }], 5, true), undefined, "streng: leere Fragestellung");
  assert.equal(C.cleanCollectSlides([{ n: 2, kind: "cloud", q: "x".repeat(241), max: 3 }], 5, true), undefined, "streng: zu lange Fragestellung");
  assert.equal(C.cleanCollectSlides([{ n: 7, kind: "cloud", q: Q1, max: 3 }], 5, true), undefined);
  assert.equal(C.cleanCollectSlides("kaputt", 5, true), undefined);
  assert.deepEqual(C.cleanCollectSlides(null, 5, true), [], "null = keine Angabe");
  assert.deepEqual(C.cleanCollectSlides([], 5, true), [], "bewusst keine");
  assert.equal(C.cleanCollectSlides(Array.from({ length: C.COLLECT_LIMITS.slides + 1 }, (_, i) => ({ n: i + 1, kind: "cloud", q: "F?", max: 3 })), 50, true), undefined, "zu viele");
  const d = C.collectSlidesData(JSON.stringify({ v: 1, pdf: SLIDES, hand: [] }), 5);
  assert.deepEqual(d, { pdf: SLIDES, hand: [] });
  assert.deepEqual(C.collectSlidesOf({ collects: d }), [], "[] der Lehrkraft = bewusst keine");
  assert.deepEqual(C.collectSlidesOf({ collects: { pdf: SLIDES, hand: null } }), SLIDES);
  assert.deepEqual(C.collectSlidesOf({}), []);
  assert.equal(C.collectSlidesStore({ pdf: null, hand: null }), null);
  assert.deepEqual(C.collectSlidesData("kaputt", 5), { pdf: null, hand: null });
  assert.deepEqual(C.collectSlideAt(SLIDES, 4), SLIDES[1]);
  assert.deepEqual(C.withoutPollSlides(SLIDES, [{ n: 4, q: "Umfrage?", options: ["a", "b"] }]), [SLIDES[0]]);
  assert.deepEqual(C.withoutPollSlides(SLIDES, null), SLIDES);
});

/* ---------- Einträge ---------- */
test("Begriff und Kurztext prüfen: Satzzeichen am Rand und Steuerzeichen weg, gleiche Begriffe zählen zusammen; Grenzen 40 bzw. 300 Zeichen und 6 Zeilen", () => {
  assert.deepEqual(C.cleanTerm("  „Demokratie!“ "), { t: "Demokratie" });
  assert.deepEqual(C.cleanTerm("(Freie Wahlen)…"), { t: "Freie Wahlen" });
  assert.deepEqual(C.cleanTerm("Menschen​rechte"), { t: "Menschen rechte" }, "unsichtbare Zeichen werden zu Leerraum");
  assert.deepEqual(C.cleanTerm("Volks-\nherrschaft"), { t: "Volks- herrschaft" }, "einzeilig");
  assert.deepEqual(C.cleanTerm(" ?! "), { error: "empty" });
  assert.deepEqual(C.cleanTerm(42), { error: "empty" });
  assert.deepEqual(C.cleanTerm("x".repeat(40)), { t: "x".repeat(40) });
  assert.deepEqual(C.cleanTerm("x".repeat(41)), { error: "too_long" });
  assert.deepEqual(C.cleanTerm("😀".repeat(40)), { t: "😀".repeat(40) }, "gezählt werden Zeichen, nicht UTF-16-Einheiten");
  assert.equal(C.termKey("Demokratie"), C.termKey("DEMOKRATIE"));
  assert.equal(C.termKey(C.cleanTerm("demokratie!").t), C.termKey(C.cleanTerm("„Demokratie“").t));
  assert.deepEqual(C.cleanShortText("Zeile 1\r\n\r\n\r\n  Zeile   2 \n\n"), { t: "Zeile 1\n\nZeile 2" }, "Zeilenumbrüche bleiben, Leerzeilen zusammengefasst");
  assert.deepEqual(C.cleanShortText("a\nb\nc\nd\ne\nf"), { t: "a\nb\nc\nd\ne\nf" });
  assert.deepEqual(C.cleanShortText("a\nb\nc\nd\ne\nf\ng"), { error: "too_long" }, "höchstens 6 Zeilen");
  assert.deepEqual(C.cleanShortText("x".repeat(300)), { t: "x".repeat(300) });
  assert.deepEqual(C.cleanShortText("x".repeat(301)), { error: "too_long" });
  assert.deepEqual(C.cleanShortText(" \n \n"), { error: "empty" });
  assert.deepEqual(C.cleanEntryText("cloud", "a\nb"), { t: "a b" });
  assert.deepEqual(C.cleanEntryText("texts", "a\nb"), { t: "a\nb" });
});

test("Einen Eintrag aufnehmen: je Gerät höchstens die Höchstzahl, nicht nach dem Ende und nicht gesperrt; Grenzen je Sammlung; die Sammlung kennt keine Geräte", () => {
  const e = C.newCollect(K2, { n: 2, kind: "cloud", q: Q1, max: 2 }, LESSON, 1000), dev = {};
  assert.deepEqual(C.collectAdd(e, dev, "geraet-a", "Demokratie", null), { ok: true, used: 1, item: { t: "Demokratie" } });
  assert.deepEqual(C.collectAdd(e, dev, "geraet-b", "demokratie!", null), { ok: true, used: 1, item: { t: "demokratie" } });
  assert.deepEqual(C.collectAdd(e, dev, "geraet-c", "DEMOKRATIE", null), { ok: true, used: 1, item: { t: "DEMOKRATIE" } });
  assert.deepEqual(C.collectAdd(e, dev, "geraet-d", "demokratie", null).used, 1);
  assert.deepEqual(e.items.map((x) => [x.key, x.t, x.c]), [["demokratie", "demokratie", 4]], "gleiche Begriffe zählen zusammen; angezeigt wird die häufigste Schreibweise");
  assert.deepEqual(C.collectAdd(e, dev, "geraet-a", "Freiheit", null), { ok: true, used: 2, item: { t: "Freiheit" } });
  assert.deepEqual(C.collectAdd(e, dev, "geraet-a", "Wahlen", null), { error: "full" }, "Höchstzahl je Gerät");
  assert.deepEqual(C.collectAdd(e, dev, "geraet-b", "  ", null), { error: "empty" });
  assert.deepEqual(C.collectAdd(e, dev, "geraet-b", "x".repeat(41), null), { error: "too_long" });
  assert.deepEqual(dev, { "geraet-a": 2, "geraet-b": 1, "geraet-c": 1, "geraet-d": 1 }, "je Gerät nur die Zahl");
  assert.equal(e.total, 5);
  assert.ok(!JSON.stringify(e).includes("geraet"), "die Sammlung kennt keine Geräte");
  assert.equal(C.collectLock(e, true), true);
  assert.equal(C.collectLock(e, true), false, "unverändert");
  assert.deepEqual(C.collectAdd(e, dev, "geraet-e", "Wahlen", null), { error: "locked" });
  assert.equal(C.collectOpen(e), false);
  C.collectLock(e, false);
  assert.equal(C.collectEnd(e, 5000), true);
  assert.equal(C.collectEnd(e, 6000), false, "schon beendet");
  assert.equal(e.endedAt, 5000);
  assert.equal(C.collectLock(e, true), false, "nach dem Ende nicht sperrbar");
  assert.deepEqual(C.collectAdd(e, dev, "geraet-e", "Wahlen", null), { error: "closed" });
  assert.equal(C.collectReopen(e), true);
  assert.equal(C.collectReopen(e), false, "schon offen");
  assert.deepEqual(C.collectAdd(e, dev, "geraet-a", "Wahlen", null), { error: "full" }, "nach „Wieder öffnen“ behält jedes Gerät seine Zahl");
  assert.equal(C.collectAdd(e, dev, "geraet-e", "Wahlen", null).ok, true);
  // Grenzen: höchstens 600 Geräte, 800 Begriffe, 300 verschiedene Begriffe
  const many = Object.fromEntries(Array.from({ length: C.COLLECT_LIMITS.devices }, (_, i) => ["g" + i, 1]));
  const e2 = C.newCollect(K2, { n: 2, kind: "cloud", q: Q1, max: 3 }, null, 1);
  assert.deepEqual(C.collectAdd(e2, many, "neu", "Wahlen", null), { error: "many" }, "ein weiteres Gerät");
  assert.equal(C.collectAdd(e2, many, "g1", "Wahlen", null).ok, true, "ein schon bekanntes Gerät darf weiter");
  const e3 = { ...C.newCollect(K2, { n: 2, kind: "cloud", q: Q1, max: 3 }, null, 1), total: C.COLLECT_LIMITS.cloudSubmissions };
  assert.deepEqual(C.collectAdd(e3, {}, "a", "Wahlen", null), { error: "many" });
  const e4 = C.newCollect(K2, { n: 2, kind: "cloud", q: Q1, max: 3 }, null, 1);
  e4.items = Array.from({ length: C.COLLECT_LIMITS.cloudTerms }, (_, i) => ({ key: "b" + i, t: "b" + i, c: 1, forms: { ["b" + i]: 1 }, hidden: false }));
  assert.deepEqual(C.collectAdd(e4, {}, "a", "neu", null), { error: "many" }, "ein weiterer verschiedener Begriff");
  assert.equal(C.collectAdd(e4, {}, "a", "B7", null).ok, true, "ein schon genannter zählt weiter");
  // Textbündel: jeder Text mit eigener Kennung (8 Hex, vom Server)
  const t = C.newCollect(K4, { n: 4, kind: "texts", q: Q2, max: 1 }, LESSON, 1), td = {};
  assert.deepEqual(C.collectAdd(t, td, "a", "Ich nehme mit,\ndass Wahlen wichtig sind.", "0a1b2c3d"), { ok: true, used: 1, item: { t: "Ich nehme mit,\ndass Wahlen wichtig sind." } });
  assert.deepEqual(C.collectAdd(t, td, "b", "Gleiche Kennung", "0a1b2c3d"), { error: "many" });
  assert.deepEqual(C.collectAdd(t, td, "b", "Ohne Kennung", "kaputt"), { error: "many" });
  assert.deepEqual(C.collectAdd(t, td, "a", "Noch einer", "11111111"), { error: "full" });
  assert.deepEqual(C.collectAdd(t, td, "b", "x".repeat(301), "22222222"), { error: "too_long" });
  t.items = Array.from({ length: C.COLLECT_LIMITS.texts }, (_, i) => ({ id: i.toString(16).padStart(8, "0"), t: "x", hidden: false }));
  assert.deepEqual(C.collectAdd(t, td, "c", "Zu viele", "ffffffff"), { error: "many" });
});

test("Ausblenden, Nachrichten je Rolle: Schüler:innen nie Einträge, der Beamer nur sichtbare und nur nach „Am Beamer zeigen“, die Lehrkraft alle samt ausgeblendeten", () => {
  const spec = { k: K2, n: 2, kind: "cloud", q: Q1, max: 2 }, e = C.newCollect(K2, spec, LESSON, 1), dev = {};
  C.collectAdd(e, dev, "a", "Demokratie", null); C.collectAdd(e, dev, "b", "Demokratie", null); C.collectAdd(e, dev, "c", "Freiheit", null); C.collectAdd(e, dev, "c", "Quatsch", null);
  assert.equal(C.collectHide(e, "quatsch", true), true);
  assert.equal(C.collectHide(e, "quatsch", true), false, "unverändert");
  assert.equal(C.collectHide(e, "gibtsnicht", true), false);
  assert.equal(e.saved, false);
  const base = { k: K2, n: 2, kind: "cloud", q: Q1, max: 2, open: true, locked: false, ended: false };
  assert.deepEqual(C.collectMessage("student", spec, e, true, 0, 3), base, "auch nicht, wenn die Einträge am Beamer stehen");
  assert.deepEqual(C.collectMessage("student", spec, e, false, 777, 3), { ...base, r: 777 }, "r = zuletzt gelöscht");
  assert.deepEqual(C.collectMessage("beamer", spec, e, false, 0, 3), { ...base, total: 3, shown: false });
  assert.deepEqual(C.collectMessage("beamer", spec, e, true, 0, 3).items, [{ t: "Demokratie", c: 2 }, { t: "Freiheit", c: 1 }], "ohne ausgeblendete");
  const tm = C.collectMessage("teacher", spec, e, false, 0, 3);
  assert.deepEqual([tm.total, tm.all, tm.devices], [3, 4, 3]);
  assert.deepEqual(tm.items.map((x) => [x.key, x.c, x.hidden]), [["demokratie", 2, false], ["freiheit", 1, false], ["quatsch", 1, true]]);
  assert.deepEqual(C.collectMessage("teacher", spec, null, false), { ...base, total: 0, shown: false, all: 0, devices: 0, items: [] }, "noch kein Eintrag");
  C.collectLock(e, true);
  assert.deepEqual(C.collectMessage("student", spec, e, false), { ...base, open: false, locked: true });
  C.collectEnd(e, 10);
  assert.deepEqual(C.collectMessage("student", spec, e, false), { ...base, open: false, locked: false, ended: true }, "nach dem Ende nicht mehr „gesperrt“");
  assert.equal(C.collectHide(e, "quatsch", false), true);
  assert.equal(e.saved, false, "nach dem Ende: Ergebnis neu in D1");
  // Textbündel am Beamer: die neuesten, höchstens 200
  const t = C.newCollect(K4, { n: 4, kind: "texts", q: Q2, max: 1 }, LESSON, 1);
  t.items = Array.from({ length: 250 }, (_, i) => ({ id: i.toString(16).padStart(8, "0"), t: "Text " + i, hidden: i === 249 }));
  const bt = C.collectMessage("beamer", { k: K4, n: 4, kind: "texts", q: Q2, max: 1 }, t, true).items;
  assert.equal(bt.length, C.COLLECT_LIMITS.beamerTexts); assert.equal(bt[bt.length - 1].t, "Text 248");
  // fremde Nachricht (Browser) geprüft
  assert.equal(C.cleanCollectState({ ...base, k: "kaputt" }), null);
  assert.deepEqual(C.cleanCollectState({ ...tm, items: [...tm.items, { t: "", c: 1 }, { t: "x", c: 0 }] }).items.length, 3);
});

test("Wortwolke zeichnen: gleich häufige Begriffe gleich groß, häufigere größer (monoton), Reihenfolge fest", () => {
  const items = [{ t: "Wahlen", c: 3 }, { t: "Freiheit", c: 3 }, { t: "Volk", c: 1 }, { t: "Parteien", c: 2 }, { t: "Rechte", c: 7 }, { t: "Gericht", c: 1 }];
  const s = C.cloudSizes(items), size = (t) => s.find((x) => x.t === t).size;
  assert.equal(size("Wahlen"), size("Freiheit")); assert.equal(size("Volk"), size("Gericht"));
  assert.equal(size("Volk"), 1); assert.equal(size("Rechte"), 3.2, "Grenzen min und max");
  for (const a of s) for (const b of s) if (a.c < b.c) assert.ok(a.size < b.size, a.t + " < " + b.t);
  assert.deepEqual(C.cloudSizes([{ t: "a", c: 2 }, { t: "b", c: 2 }]).map((x) => x.size), [2.1, 2.1], "nur eine Häufigkeit: die Mitte");
  assert.deepEqual(C.cloudSizes([{ t: "a", c: 1 }, { t: "b", c: 9 }], { min: 1, max: 2 }).map((x) => x.size), [1, 2]);
  assert.deepEqual(C.cloudSizes([{ t: "a", c: 0 }, null, { t: 3, c: 1 }]), []);
  const o = C.cloudOrder(s);
  assert.equal(o.length, s.length);
  assert.equal(o[Math.floor((o.length - 1) / 2) + (o.length % 2 ? 0 : 1)].t, "Rechte", "der größte Begriff in der Mitte");
  assert.deepEqual(C.cloudOrder(s.slice().reverse()).map((x) => x.t), o.map((x) => x.t), "dieselben Einträge stehen immer gleich");
});

test("Ergebnisse in D1: eintragen bzw. ersetzen, entfernen; die Schüler:innen bekommen keine Kennung der Datei und keine ausgeblendeten Einträge", () => {
  const e = C.newCollect(K2, { n: 2, kind: "cloud", q: Q1, max: 2 }, LESSON, 1000), dev = {};
  C.collectAdd(e, dev, "a", "Demokratie", null); C.collectAdd(e, dev, "b", "Quatsch", null); C.collectAdd(e, dev, "b", "Wahlen", null); C.collectAdd(e, dev, "c", "wahlen", null);
  C.collectHide(e, "quatsch", true); C.collectEnd(e, 5000);
  const t = C.newCollect(K4, { n: 4, kind: "texts", q: Q2, max: 1 }, LESSON, 6000);
  C.collectAdd(t, {}, "a", "Mein Text", "0a0a0a0a"); C.collectEnd(t, 9000);
  const empty = C.newCollect(C.collectKey(FILE, 3), { n: 3, kind: "texts", q: "Leer?", max: 1 }, LESSON, 1); C.collectEnd(empty, 9500);
  let raw = C.collectResultsPut(null, C.collectResultOf(e, 1));
  raw = C.collectResultsPut(raw, C.collectResultOf(t, 1));
  raw = C.collectResultsPut(raw, C.collectResultOf(empty, 1));
  assert.deepEqual(C.collectResultOf(e, 1).items.find((x) => x.key === "quatsch"), { key: "quatsch", t: "Quatsch", c: 1, hidden: true }, "D1 behält ausgeblendete (wieder einblendbar)");
  assert.deepEqual(C.collectResultsData(raw).map((x) => [x.k, x.at, x.total]), [[K2, 5000, 4], [K4, 9000, 1], [C.collectKey(FILE, 3), 9500, 0]]);
  // ersetzen (dieselbe Kennung): nach dem Ausblenden schreibt das Durable Object das Ergebnis neu
  C.collectHide(e, "wahlen", true);
  raw = C.collectResultsPut(raw, C.collectResultOf(e, 1));
  assert.equal(C.collectResultsData(raw).length, 3);
  const forS = C.collectResultsForStudents(raw);
  assert.deepEqual(forS, [{ id: "2-5000", kind: "cloud", q: Q1, items: [{ t: "Demokratie", c: 1 }] }, { id: "4-9000", kind: "texts", q: Q2, items: [{ t: "Mein Text" }] }], "ohne leere Sammlungen");
  assert.ok(!JSON.stringify(forS).includes(FILE) && !JSON.stringify(forS).includes("Quatsch"));
  assert.deepEqual(C.collectResultsData(C.collectResultsDrop(raw, { k: K2 })).map((x) => x.k), [K4, C.collectKey(FILE, 3)]);
  assert.equal(C.collectResultsDrop(raw, { fileId: FILE }), null);
  assert.equal(C.collectResultsData(C.collectResultsDrop(raw, { fileId: FILE2 })).length, 3);
  assert.deepEqual(C.collectResultsData("kaputt"), []);
  // höchstens 40 Ergebnisse: die ältesten fallen weg
  let big = null;
  for (let i = 0; i < C.COLLECT_LIMITS.results + 5; i++) big = C.collectResultsPut(big, { ...C.collectResultOf(t, 1), k: C.collectKey(FILE, 100 + i), n: 100 + i, at: 1000 + i });
  const bl = C.collectResultsData(big);
  assert.equal(bl.length, C.COLLECT_LIMITS.results); assert.equal(bl[0].n, 105);
  // Fehlertexte
  assert.equal(C.collectErrorText("too_long", "cloud"), "Ein Begriff darf höchstens 40 Zeichen lang sein.");
  assert.equal(C.collectErrorText("too_long", "texts"), "Ein Text darf höchstens 300 Zeichen (und 6 Zeilen) lang sein.");
  assert.equal(C.collectErrorText("full", "cloud"), C.COLLECT_ERRORS.full);
  assert.equal(C.collectErrorText("kaputt", "cloud"), C.COLLECT_ERRORS.not_open);
});

/* ---------- Zustand der Präsentation ---------- */
const POLL = { n: 5, q: "Soll das Wahlalter sinken?", options: ["Ja", "Nein"] };
const start = (extra = {}) => ({ t: "start", fileId: FILE, pages: 5, slide: 1, code: "K7QM4X", title: "Demokratie", codeSlides: [{ n: 3, lines: ["Bearbeitet das Material."] }],
  pollSlides: [POLL], collectSlides: [...SLIDES, { n: 5, kind: "cloud", q: "Auch eine Umfrage?", max: 3 }, { n: 3, kind: "cloud", q: "Auf der Codefolie?", max: 3 }], ...extra });
test("Live-Zustand: die Sammlung der aktuellen Folie – nicht auf einer Codefolie, auch unter „Sitzungscode zeigen“ (Nachtrag 73), nie neben einer Umfrage", () => {
  const st = { ...LIVE_IDLE };
  assert.deepEqual([st.collectSlides, st.collectShown, st.collectAt], [[], null, 0]);
  assert.equal(liveCollect(st), null);
  liveReduce(st, start(), 1);
  assert.equal(liveCollect(st), null, "Folie 1 hat keine Sammlung");
  assert.equal(st.collectSlides.length, 4);
  liveReduce(st, { t: "goto", slide: 2 }, 2);
  assert.deepEqual(liveCollect(st), { k: K2, n: 2, kind: "cloud", q: Q1, max: 2 });
  liveReduce(st, { t: "code", on: true }, 3);
  assert.deepEqual(liveCollect(st), { k: K2, n: 2, kind: "cloud", q: Q1, max: 2 }, "Nachtrag 73: auch unter „Sitzungscode zeigen“ wird weiter angenommen");
  assert.deepEqual(collectSlideOf(st), { k: K2, n: 2, kind: "cloud", q: Q1, max: 2 }, "… und die Sammlung endet dadurch nicht");
  liveReduce(st, { t: "code", on: false }, 4);
  // „Am Beamer zeigen“: jederzeit auf einer Sammelfolie; v bleibt; der Folienwechsel blendet es aus – „Sitzungscode zeigen“ nicht (Nachtrag 73)
  const v = st.v;
  assert.equal(liveReduce(st, { t: "collect", op: "show", on: true }, 5), true);
  assert.equal(st.collectShown, 2); assert.equal(st.v, v, "v bleibt – das Folienbild lädt nicht neu");
  assert.equal(liveReduce(st, { t: "collect", op: "show", on: true }, 6), false, "unverändert");
  assert.equal(liveReduce(st, { t: "collect", op: "show", on: "ja" }, 6), false);
  assert.equal(liveReduce(st, { t: "collect", op: "lock", on: true }, 6), false, "sperren ändert den Zustand nicht");
  liveReduce(st, { t: "goto", slide: 2 }, 7);
  assert.equal(st.collectShown, 2, "dieselbe Folie: bleibt");
  liveReduce(st, { t: "code", on: true }, 7);
  assert.equal(st.collectShown, 2, "Nachtrag 73: „Sitzungscode zeigen“ lässt es stehen (am Beamer wieder nach „Zurück zu Folie n“)");
  assert.equal(liveReduce(st, { t: "collect", op: "show", on: true }, 7), false, "unverändert");
  liveReduce(st, { t: "code", on: false }, 7);
  assert.equal(liveReduce(st, { t: "collect", op: "show", on: false }, 8), true);
  assert.equal(st.collectShown, null);
  liveReduce(st, { t: "collect", op: "show", on: true }, 8);
  liveReduce(st, { t: "goto", slide: 4 }, 9);
  assert.equal(st.collectShown, null);
  assert.equal(liveCollect(st).kind, "texts");
  // eine Umfrage auf derselben Folie gewinnt, eine Sammlung auf einer Platzhalterfolie gilt nicht
  liveReduce(st, { t: "goto", slide: 5 }, 10);
  assert.ok(livePoll(st)); assert.equal(liveCollect(st), null); assert.equal(collectSlideOf(st), null);
  assert.equal(collectReduce(st, { op: "show", on: true }), false);
  liveReduce(st, { t: "goto", slide: 3 }, 11);
  assert.equal(liveCollect(st), null); assert.equal(collectSlideOf(st), null);
  // dieselbe Präsentation, neu gestartet auf derselben Folie: „Am Beamer zeigen“ bleibt; eine andere Folie oder Präsentation: nicht
  liveReduce(st, start({ slide: 2 }), 12);
  liveReduce(st, { t: "collect", op: "show", on: true }, 12);
  liveReduce(st, { ...start({ slide: 2 }), resume: true }, 13);
  assert.equal(st.collectShown, 2);
  liveReduce(st, start({ slide: 2, fileId: FILE2 }), 14);
  assert.equal(st.collectShown, null);
  // erneuter Start ohne collectSlides (ältere, gecachte Seite der Lehrkraft): die der laufenden Präsentation bleiben
  const st2 = { ...LIVE_IDLE };
  liveReduce(st2, start({ slide: 2 }), 1);
  const older = start({ slide: 2 }); delete older.collectSlides;
  liveReduce(st2, older, 2);
  assert.equal(st2.collectSlides.length, 4);
  // ohne Code: keine Platzhalterfolien – Folie 3 ist dann eine echte Sammelfolie
  const st3 = { ...LIVE_IDLE };
  liveReduce(st3, start({ slide: 3, code: null }), 1);
  assert.equal(liveCollect(st3).q, "Auf der Codefolie?");
  // stop: collectAt bleibt (wie pollAt)
  st2.collectAt = 77;
  liveReduce(st2, { t: "stop" }, 3);
  assert.deepEqual([st2.collectSlides, st2.collectShown, st2.collectAt], [[], null, 77]);
  assert.equal(liveCollect(st2), null);
});

/* ---------- Durable Object ---------- */
function roomCtx() {
  const data = new Map(), socks = [], alarms = [];
  const put = async (k, v) => { if (k && typeof k === "object") { for (const [a, b] of Object.entries(k)) data.set(a, structuredClone(b)); } else data.set(k, structuredClone(v)); };
  return { socks, data, alarms,
    storage: { get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined), put, delete: async (k) => { for (const x of Array.isArray(k) ? k : [k]) data.delete(x); }, setAlarm: async (at) => { alarms.push(at); } },
    acceptWebSocket(ws, tags) { socks.push({ ws, tags, gone: false }); },
    getWebSockets(tag) { return socks.filter((s) => !s.gone && (!tag || s.tags.includes(tag))).map((s) => s.ws); },
    getTags(ws) { const s = socks.find((x) => x.ws === ws); return s ? s.tags : []; },
    setWebSocketAutoResponse() {} };
}
const UP = { headers: { Upgrade: "websocket" } };
async function join(room, role, extra = "") {
  const res = await room.fetch(new Request("https://live/ws?role=" + role + extra, UP));
  assert.equal(res.status, 101);
  return room.ctx.socks[room.ctx.socks.length - 1].ws;
}
const BEAMER = "&gen=0&exp=4000000000000";
let ids = 0;
const nextId = () => (++ids).toString(16).padStart(8, "0");
const addAt = async (room, k, text, voter, lid = LESSON, id = nextId()) => (await room.fetch(new Request("https://live/collect-add?lid=" + lid, { method: "POST", body: JSON.stringify({ k, text, voter, id }) }))).json();
const send = (room, ws, m) => room.webSocketMessage(ws, JSON.stringify(m));
const DEV = "dev00001", TOKEN = "schueler-token-sammlung";
async function setup({ now = CLOCK } = {}) {
  const c = fakeCtx({ SETTINGS_SECRET: SECRET }), db = c.db.raw;
  db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?, 'd', ?, ?, ?)").run(await sha256Hex(TT), now, now + 3600e3, now);
  db.prepare("INSERT INTO lessons(id, subject, klass, title, duration_min, lesson_date, start_time, code, student_ai, created_at, updated_at) VALUES(?, 'powi', 'Q2-GK', 'Demokratie', 90, '2026-11-29', '08:00', 'K7QM4X', 0, 1, 1)").run(LESSON);
  for (const [id, tok] of [[DEV, TOKEN], ["dev00002", TOKEN + "-2"]]) {
    db.prepare("INSERT INTO student_devices(id, token_hash, klass, subject, created_at, last_seen, auth_until) VALUES(?, ?, 'Q2-GK', 'powi', ?, ?, ?)").run(id, await sha256Hex(tok), now, now, now + 3600e3);
    db.prepare("INSERT INTO student_access(device_id, lesson_id, joined_at) VALUES(?, ?, ?)").run(id, LESSON, now - 60e3);
  }
  db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, pages, status, created_at, updated_at) VALUES(?, ?, 'presentation', 'file', 'Demokratie.pdf', 'application/pdf', 1000, 5, 'ready', 1, 1)").run(FILE, LESSON);
  const rooms = new Map();
  c.env.LIVE = { idFromName: (n) => n, get: (id) => {
    if (!rooms.has(id)) rooms.set(id, new LiveRoom(roomCtx(), c.env));
    const room = rooms.get(id);
    return { fetch: (u, init) => room.fetch(typeof u === "string" ? new Request(u, init) : u) };
  } };
  c.env.FILES = { delete: async () => {}, put: async () => {} };
  const ctx = { ...c, now, ip: "1.2.3.4", waitUntil: () => {} };
  ctx.room = () => c.env.LIVE.get(LESSON) && rooms.get(LESSON);
  return ctx;
}
const colRow = (c) => c.db.raw.prepare("SELECT collects FROM lessons WHERE id=?").get(LESSON).collects;
const results = (c) => C.collectResultsData(colRow(c));

test("Durable Object: Einträge nur bei offener Sammelfolie und je Gerät höchstens die Höchstzahl; Lehrkraft und Beamer bekommen jeden Eintrag, die Schüler:innen nicht; anonym gespeichert", async () => {
  CLOCK = 1_800_000_000_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student"), b = await join(room, "beamer", BEAMER);
  await send(room, t, start());
  assert.equal(s.last().collect, undefined, "Folie 1: keine Sammlung");
  assert.deepEqual(await addAt(room, K2, "Demokratie", V1), { ok: false, code: "not_open", kind: null }, "die Sammelfolie ist nicht offen");
  assert.equal(room.ctx.data.has("collects"), false, "Folie 1: noch nichts angelegt");
  await send(room, t, { t: "goto", slide: 2 });
  const base = { k: K2, n: 2, kind: "cloud", q: Q1, max: 2, open: true, locked: false, ended: false };
  assert.deepEqual(s.last().collect, base, "Schüler:innen: Fragestellung und Höchstzahl, keine Einträge");
  assert.deepEqual(b.last().collect, { ...base, total: 0, shown: false });
  assert.deepEqual(t.last().collect, { ...base, total: 0, shown: false, all: 0, devices: 0, items: [] });
  assert.equal(room.ctx.data.get("collects")[K2].openedAt, CLOCK, "die Sammlung beginnt mit ihrer Folie");
  const ns = s.msgs().length, nt = t.msgs().length, nb = b.msgs().length;
  assert.deepEqual(await addAt(room, K4, "Demokratie", V1), { ok: false, code: "not_open", kind: null }, "eine andere Sammlung als die der gezeigten Folie");
  assert.deepEqual(await addAt(room, K2, "Demokratie", "kurz"), { ok: false, code: "not_open", kind: "cloud" }, "ohne brauchbaren Prüfwert");
  assert.deepEqual(await addAt(room, K2, "Demokratie", V1), { ok: true, used: 1, max: 2, kind: "cloud" });
  assert.equal(s.msgs().length, ns, "die Schüler:innen bekommen keine Nachricht je Eintrag");
  assert.equal(t.msgs().length, nt + 1); assert.equal(b.msgs().length, nb + 1);
  assert.deepEqual(t.last().collect.items, [{ key: "demokratie", t: "Demokratie", c: 1, hidden: false }]);
  assert.equal(t.last().collect.devices, 1);
  assert.equal(b.last().collect.total, 1); assert.equal(b.last().collect.items, undefined, "der Beamer nur die Zahl der Einträge");
  assert.deepEqual(await addAt(room, K2, " demokratie! ", V2), { ok: true, used: 1, max: 2, kind: "cloud" });
  assert.deepEqual(await addAt(room, K2, "Freiheit", V1), { ok: true, used: 2, max: 2, kind: "cloud" });
  assert.deepEqual(await addAt(room, K2, "Wahlen", V1), { ok: false, code: "full", kind: "cloud" }, "Höchstzahl je Gerät erreicht");
  assert.deepEqual(await addAt(room, K2, "  ", V3), { ok: false, code: "empty", kind: "cloud" });
  assert.deepEqual(await addAt(room, K2, "x".repeat(41), V3), { ok: false, code: "too_long", kind: "cloud" });
  assert.deepEqual(t.last().collect.items.map((x) => [x.t, x.c]), [["Demokratie", 2], ["Freiheit", 1]]);
  assert.deepEqual([t.last().collect.all, t.last().collect.devices], [3, 2]);
  // Speicher: Einträge und Zahlen je Gerät getrennt; nirgends, welches Gerät was geschickt hat
  assert.deepEqual(room.ctx.data.get("cv:" + K2), { [V1]: 2, [V2]: 1 });
  assert.ok(!JSON.stringify(room.ctx.data.get("collects")).includes("pruefwert"));
  // „Am Beamer zeigen“: jederzeit (auch während gesammelt wird) – nur Lehrkraft und Beamer bekommen den Stand
  const ns2 = s.msgs().length;
  await send(room, t, { t: "collect", op: "show", on: true });
  assert.equal(b.last().collect.shown, true);
  assert.deepEqual(b.last().collect.items, [{ t: "Demokratie", c: 2 }, { t: "Freiheit", c: 1 }]);
  assert.equal(t.last().collect.shown, true);
  assert.equal(s.msgs().length, ns2);
  // ausblenden (vor dem Ende): nur Lehrkraft und Beamer
  await send(room, t, { t: "collect", op: "hide", k: K2, item: "freiheit", on: true });
  assert.deepEqual(b.last().collect.items, [{ t: "Demokratie", c: 2 }]);
  assert.equal(b.last().collect.total, 2, "ausgeblendete zählen am Beamer nicht");
  assert.deepEqual(t.last().collect.items.map((x) => [x.key, x.hidden]), [["demokratie", false], ["freiheit", true]]);
  assert.equal(s.msgs().length, ns2);
  await send(room, t, { t: "collect", op: "hide", k: K2, item: "freiheit", on: false });
  await addAt(room, K2, "Wahlen", V3);
  assert.equal(b.last().collect.items.length, 3, "die Wolke wächst live");
  await send(room, t, { t: "collect", op: "show", on: false });
  assert.equal(b.last().collect.items, undefined);
  // „Eingabe sperren“: alle bekommen den Stand
  await send(room, t, { t: "collect", op: "lock", on: true });
  assert.deepEqual(s.last().collect, { ...base, open: false, locked: true });
  assert.deepEqual(await addAt(room, K2, "Wahlen", V2), { ok: false, code: "locked", kind: "cloud" });
  await send(room, t, { t: "collect", op: "lock", on: false });
  assert.equal(s.last().collect.open, true);
  // „Sitzungscode zeigen“ (Nachtrag 73): nur Lehrkraft und Beamer sehen die Codefolie, der Beamer nichts darüber – die Schüler:innen schreiben weiter
  const ns3 = s.msgs().length;
  await send(room, t, { t: "code", on: true });
  assert.equal(s.msgs().length, ns3, "die Schüler:innen bekommen keinen neuen Stand – ihre Folie bleibt");
  assert.deepEqual([b.last().view, b.last().codeShown, b.last().collect], ["code", true, undefined], "am Beamer nur die Codefolie");
  assert.deepEqual([t.last().view, t.last().codeShown, t.last().collect.k], ["code", true, K2], "die Lehrkraft sieht die Sammlung weiter");
  const sm = await room.message("student");
  assert.deepEqual([sm.view, sm.collect && sm.collect.k], [undefined, K2], "neu verbundene Schüler:innen: die Folie mit dem Eingabefeld");
  assert.deepEqual(await addAt(room, K2, "Wahlen", V2), { ok: true, used: 2, max: 2, kind: "cloud" });
  assert.equal(t.last().collect.items.length, 3, "die Lehrkraft bekommt den neuen Eintrag");
  assert.equal(b.last().collect, undefined, "… der Beamer weiter nichts über der Codefolie");
  assert.equal(room.ctx.data.get("collects")[K2].endedAt, 0);
  await send(room, t, { t: "code", on: false });
  assert.equal(b.last().collect.k, K2, "zurück zur Folie: der Beamer zeigt die Sammlung wieder");
  // dieselbe Folie erneut (goto) bzw. Neustart mit resume: beendet nicht
  await send(room, t, { t: "goto", slide: 2 });
  await send(room, t, { ...start({ slide: 2 }), resume: true });
  await send(room, t, start({ slide: 2 }));
  assert.equal(room.ctx.data.get("collects")[K2].endedAt, 0);
  assert.equal(colRow(c), null, "vor dem Ende steht nichts in D1");
  // Folie mit Umfrage und Sammlung: die Umfrage gilt
  await send(room, t, { t: "goto", slide: 5 });
  assert.equal(s.last().collect, undefined); assert.ok(s.last().poll);
  assert.deepEqual(await addAt(room, K5, "Wahlen", V3), { ok: false, code: "not_open", kind: null });
  assert.equal(room.ctx.data.get("collects")[K5], undefined, "für die Umfragefolie wird keine Sammlung angelegt");
});

test("Durable Object: eine Sammlung ohne einen einzigen Eintrag hinterlässt beim Ende nichts – nach einem Probelauf bzw. versehentlichen Weiterblättern beginnt sie beim nächsten Zeigen neu", async () => {
  CLOCK = 1_800_000_050_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student");
  await send(room, t, start({ slide: 2 }));
  await send(room, t, { t: "collect", op: "lock", on: true });
  await send(room, t, { t: "goto", slide: 3 });
  await send(room, t, { t: "goto", slide: 4 });
  await send(room, t, { t: "stop" });
  assert.deepEqual(room.ctx.data.get("collects"), {}, "nichts gespeichert");
  assert.equal(colRow(c), null); assert.equal(s.last().collectAt, undefined, "kein Ergebnis zum Laden");
  await send(room, t, start({ slide: 2 }));
  assert.deepEqual(s.last().collect, { k: K2, n: 2, kind: "cloud", q: Q1, max: 2, open: true, locked: false, ended: false }, "offen und nicht mehr gesperrt");
  assert.deepEqual(await addAt(room, K2, "Demokratie", V1), { ok: true, used: 1, max: 2, kind: "cloud" });
  await send(room, t, { t: "goto", slide: 1 });
  await send(room, t, { t: "goto", slide: 2 });
  assert.equal(s.last().collect.ended, true, "mit einem Eintrag: bleibt beendet");
});

test("Durable Object: mit der nächsten Folie endet die Sammlung – Ergebnis nach D1, alle bekommen den Stand mit collectAt; zurückgeblättert bleibt sie beendet; „Wieder öffnen“", async () => {
  CLOCK = 1_800_000_100_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student"), b = await join(room, "beamer", BEAMER);
  await send(room, t, start({ slide: 2 }));
  const opened = CLOCK;
  await addAt(room, K2, "Demokratie", V1); await addAt(room, K2, "Wahlen", V1); await addAt(room, K2, "Quatsch", V2);
  await send(room, t, { t: "collect", op: "hide", k: K2, item: "quatsch", on: true });
  CLOCK += 60e3;
  const ns = s.msgs().length;
  await send(room, t, { t: "goto", slide: 3 });   // auch eine Codefolie ist „die nächste Folie“
  const ended = CLOCK;
  const news = s.msgs().slice(ns);
  assert.equal(news[0].slide, 3); assert.equal(news[0].collectAt, undefined, "erst die Folie, dann (nach D1) der Stand mit collectAt");
  assert.ok(s.last().collectAt >= ended); assert.equal(s.last().collect, undefined);
  assert.equal(t.last().collectAt, s.last().collectAt);
  const e = room.ctx.data.get("collects")[K2];
  assert.deepEqual([e.endedAt, e.saved, e.openedAt], [ended, true, opened]);
  assert.deepEqual(results(c), [{ k: K2, n: 2, kind: "cloud", q: Q1, max: 2, total: 3, at: ended, items: [
    { key: "demokratie", t: "Demokratie", c: 1 }, { key: "wahlen", t: "Wahlen", c: 1 }, { key: "quatsch", t: "Quatsch", c: 1, hidden: true }] }]);
  assert.ok(!colRow(c).includes("pruefwert"), "in D1 stehen nur die Einträge");
  // zurückgeblättert: bleibt beendet (Rückfrage 2) – das Ergebnis lässt sich am Beamer zeigen
  await send(room, t, { t: "goto", slide: 2 });
  assert.deepEqual(s.last().collect, { k: K2, n: 2, kind: "cloud", q: Q1, max: 2, open: false, locked: false, ended: true });
  assert.deepEqual(await addAt(room, K2, "Freiheit", V3), { ok: false, code: "closed", kind: "cloud" });
  await send(room, t, { t: "collect", op: "lock", on: true });
  assert.equal(room.ctx.data.get("collects")[K2].locked, false, "nach dem Ende nicht sperrbar");
  await send(room, t, { t: "collect", op: "show", on: true });
  assert.deepEqual(b.last().collect.items, [{ t: "Demokratie", c: 1 }, { t: "Wahlen", c: 1 }]);
  // ausblenden nach dem Ende: das Ergebnis in D1 wird neu geschrieben, collectAt rückt vor, alle bekommen den Stand
  const at1 = s.last().collectAt, ns2 = s.msgs().length;
  CLOCK += 1000;
  await send(room, t, { t: "collect", op: "hide", k: K2, item: "wahlen", on: true });
  assert.equal(s.msgs().length, ns2 + 1);
  assert.ok(s.last().collectAt > at1);
  assert.deepEqual(results(c)[0].items.filter((x) => x.hidden).map((x) => x.key), ["wahlen", "quatsch"]);
  assert.deepEqual(C.collectResultsForStudents(colRow(c)), [{ id: "2-" + ended, kind: "cloud", q: Q1, items: [{ t: "Demokratie", c: 1 }] }]);
  assert.deepEqual(b.last().collect.items, [{ t: "Demokratie", c: 1 }]);
  // „Wieder öffnen“: weiter sammeln – jedes Gerät behält seine Zahl; mit der nächsten Folie endet sie erneut und das Ergebnis wird ersetzt
  await send(room, t, { t: "collect", op: "reopen" });
  assert.equal(s.last().collect.open, true);
  assert.deepEqual(await addAt(room, K2, "Freiheit", V1), { ok: false, code: "full", kind: "cloud" });
  assert.deepEqual(await addAt(room, K2, "Freiheit", V3), { ok: true, used: 1, max: 2, kind: "cloud" });
  CLOCK += 1000;
  await send(room, t, { t: "goto", slide: 4 });
  assert.equal(results(c).length, 1);
  assert.deepEqual(results(c)[0].items.map((x) => x.t), ["Demokratie", "Wahlen", "Quatsch", "Freiheit"]);
  assert.equal(results(c)[0].at, CLOCK);
  // Textbündel auf Folie 4 hat begonnen; „Präsentation für alle beenden“ (stop) beendet es
  assert.deepEqual(s.last().collect, { k: K4, n: 4, kind: "texts", q: Q2, max: 1, open: true, locked: false, ended: false });
  assert.deepEqual(await addAt(room, K4, "Ich nehme mit,\ndass jede Stimme zählt.", V1, LESSON, "0a1b2c3d"), { ok: true, used: 1, max: 1, kind: "texts" });
  assert.deepEqual(await addAt(room, K4, "Noch ein Text", V1), { ok: false, code: "full", kind: "texts" });
  assert.deepEqual(t.last().collect.items, [{ id: "0a1b2c3d", t: "Ich nehme mit,\ndass jede Stimme zählt.", hidden: false }]);
  await send(room, t, { t: "stop" });
  assert.ok(room.ctx.data.get("collects")[K4].endedAt > 0);
  assert.deepEqual(results(c).map((x) => x.k), [K2, K4]);
  assert.deepEqual(C.collectResultsForStudents(colRow(c))[1], { id: "4-" + CLOCK, kind: "texts", q: Q2, items: [{ t: "Ich nehme mit,\ndass jede Stimme zählt." }] });
  // collectAt bleibt über stop und reset (wie pollAt); das Ergebnis bleibt nach „Präsentation für alle beenden“
  const at = (await room.state()).collectAt;
  await room.fetch(new Request("https://live/reset", { method: "POST" }));
  assert.equal((await (await room.fetch(new Request("https://live/state?role=student"))).json()).collectAt, at);
  assert.equal(results(c).length, 2);
  // erneut gestartet: beendete Sammlungen bleiben beendet
  await send(room, t, start({ slide: 4 }));
  assert.equal(s.last().collect.ended, true);
});

test("Durable Object: „Präsentation für alle beenden“ über HTTP beendet eine offene Sammlung; Präsentation ersetzt bzw. Sitzung gelöscht: ihre Sammlungen verschwinden", async () => {
  CLOCK = 1_800_000_200_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student");
  await send(room, t, start({ slide: 2 }));
  await addAt(room, K2, "Demokratie", V1);
  await room.fetch(new Request("https://live/reset", { method: "POST" }));
  assert.ok(room.ctx.data.get("collects")[K2].endedAt > 0 && room.ctx.data.get("collects")[K2].saved);
  assert.equal(results(c).length, 1);
  assert.ok(s.last().collectAt > 0);
  // eine andere Präsentation: ihre Sammlungen bleiben; die der ersetzten verschwinden samt den Zahlen der Geräte (collectAt rückt vor)
  await send(room, t, start({ slide: 2, fileId: FILE2 }));
  const K2b = C.collectKey(FILE2, 2);
  await addAt(room, K2b, "Wahlen", V1);
  const at = (await room.state()).collectAt;
  CLOCK += 1000;
  await room.fetch(new Request("https://live/reset?pollsFile=" + FILE, { method: "POST" }));
  assert.deepEqual(Object.keys(room.ctx.data.get("collects")), [K2b]);
  assert.equal(room.ctx.data.has("cv:" + K2), false);
  assert.ok((await room.state()).collectAt > at);
  assert.equal(results(c).length, 1, "das Durable Object räumt auch D1 (falls ein Abschließen dazwischenkam)");
  assert.deepEqual(results(c).map((x) => x.k), [K2b], "… die offene Sammlung der anderen Präsentation endete mit „Präsentation für alle beenden“");
  await room.fetch(new Request("https://live/reset?beamers=1", { method: "POST" }));
  assert.deepEqual(room.ctx.data.get("collects"), {});
  assert.equal(room.ctx.data.has("cv:" + K2b), false);
});

test("Durable Object: 15 Minuten nach dem Ende der letzten Verbindung der Lehrkraft endet eine offene Sammlung von selbst – nicht, wenn sie wieder verbunden ist", async () => {
  CLOCK = 1_800_000_300_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student");
  await send(room, t, start({ slide: 2 }));
  await addAt(room, K2, "Demokratie", V1);
  // die Verbindung der Lehrkraft endet (Präsentationsfenster zu): der Wecker steht auf das Ende
  const na = room.ctx.alarms.length;
  room.ctx.socks.find((x) => x.ws === t).gone = true;
  await room.webSocketClose(t, 1000, "");
  const gone = CLOCK;
  assert.equal(room.ctx.alarms.length, na + 1); assert.equal(room.ctx.alarms[na], gone + C.COLLECT_IDLE_MS);
  CLOCK += 60e3;
  assert.deepEqual(await addAt(room, K2, "Wahlen", V2), { ok: true, used: 1, max: 2, kind: "cloud" }, "kurzer Verbindungsabbruch: zählt");
  CLOCK = gone + TEACHER_GRACE_MS + 1;
  assert.deepEqual(await addAt(room, K2, "Wahlen", V3), { ok: false, code: "not_open", kind: "cloud" }, "90 s ohne Lehrkraft: nichts mehr angenommen");
  // der Wecker kommt zu früh: nichts geschieht – er wird neu gestellt
  CLOCK = gone + 10 * 60e3;
  await room.alarm();
  assert.equal(room.ctx.data.get("collects")[K2].endedAt, 0);
  assert.equal(room.ctx.alarms[room.ctx.alarms.length - 1], gone + C.COLLECT_IDLE_MS);
  CLOCK = gone + C.COLLECT_IDLE_MS;
  await room.alarm();
  assert.equal(room.ctx.data.get("collects")[K2].endedAt, CLOCK);
  assert.equal(results(c)[0].total, 2);
  assert.ok(s.last().collectAt >= CLOCK);
  // wieder verbunden, bevor die 15 Minuten um sind: der Wecker beendet nichts (und stellt sich nicht in einer Schleife neu)
  const c2 = await setup(), room2 = c2.room();
  const t2 = await join(room2, "teacher", "&lid=" + LESSON);
  await send(room2, t2, start({ slide: 2 }));
  await addAt(room2, K2, "Demokratie", V1);
  const added2 = CLOCK;
  room2.ctx.socks.find((x) => x.ws === t2).gone = true;
  await room2.webSocketClose(t2, 1001, "");
  CLOCK += 5 * 60e3;
  await join(room2, "teacher", "&lid=" + LESSON);
  CLOCK += C.COLLECT_IDLE_MS;
  const na2 = room2.ctx.alarms.length;
  await room2.alarm();
  assert.equal(room2.ctx.data.get("collects")[K2].endedAt, 0);
  assert.deepEqual(room2.ctx.alarms.slice(na2).filter((x) => x !== added2 + 6 * 3600e3), [], "kein Wecker für das Ende der Sammlung, solange die Lehrkraft verbunden ist – nur der für die Prüfwerte (4.H7)");
  // nie eine Lehrkraft (z. B. nach einem Neustart des Objekts): der Abruf der Sitzungsseite schließt ab
  const room3 = new LiveRoom(roomCtx(), c2.env);
  await room3.ctx.storage.put("state", await room2.state());
  await room3.ctx.storage.put("collects", room2.ctx.data.get("collects"));
  const l = await (await room3.fetch(new Request("https://live/collects"))).json();
  assert.equal(l.collects[0].ended, true);
});

test("Durable Object: scheitert D1, ist die Sammlung trotzdem beendet und der Wecker versucht es in 20 s erneut; ohne Datenbank bzw. Sitzung wird nichts gespeichert", async () => {
  CLOCK = 1_800_000_400_000;
  const c = await setup();
  let fail = true;
  const env = { ...c.env, DB: { prepare: (sql) => { if (fail) throw new Error("D1 nicht erreichbar"); return c.env.DB.prepare(sql); } } };
  const room = new LiveRoom(roomCtx(), env);
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student");
  await send(room, t, start({ slide: 2 }));
  await addAt(room, K2, "Demokratie", V1);
  await send(room, t, { t: "goto", slide: 2 + 2 });
  const e = room.ctx.data.get("collects")[K2];
  assert.ok(e.endedAt > 0, "beendet – auch ohne gespeichertes Ergebnis");
  assert.equal(e.saved, false);
  assert.equal(s.last().collectAt, undefined, "noch kein Ergebnis zum Laden");
  assert.equal(room.ctx.alarms[room.ctx.alarms.length - 1], CLOCK + 20000, "neuer Versuch in 20 s");
  // ein Eintrag zum Textbündel, während D1 noch fehlt: der Wecker bleibt auf dem neuen Versuch (kein Dauerfeuer)
  await addAt(room, K4, "Text", V1);
  CLOCK += 5000;
  await send(room, t, { t: "goto", slide: 1 });
  assert.equal(room.ctx.alarms[room.ctx.alarms.length - 1], CLOCK + 20000);
  fail = false; CLOCK += 20000;
  await room.alarm();
  assert.ok(s.last().collectAt > 0);
  assert.deepEqual(results(c).map((x) => x.k), [K2, K4]);
  assert.equal(room.ctx.data.get("collects")[K2].saved, true);
  // ohne Datenbank: beendet und abgeschlossen, nichts zu speichern
  const room2 = new LiveRoom(roomCtx(), { SETTINGS_SECRET: SECRET });
  const t2 = await join(room2, "teacher");
  await send(room2, t2, start({ slide: 2 }));
  await addAt(room2, K2, "Demokratie", V1, "");
  await send(room2, t2, { t: "goto", slide: 1 });
  assert.equal(room2.ctx.data.get("collects")[K2].saved, true);
});

// D1, dessen Anweisungen (sql passt zu re) erst weiterlaufen, wenn der Test sie freigibt – so lassen sich Nachrichten mitten in eine D1-Anfrage legen
function gatedDb(db) {
  const g = { re: null, hits: 0 };
  g.hold = (re) => { g.re = re; g.hits = 0; let go; g.wait = new Promise((r) => { go = r; }); g.open = () => { g.re = null; go(); }; };
  const held = (st, w) => ({ first: async (col) => { g.hits++; await w; return st.first(col); }, run: async () => { g.hits++; await w; return st.run(); }, all: () => st.all() });
  return { g, DB: { prepare: (sql) => { const st = db.prepare(sql); if (!g.re || !g.re.test(sql)) return st; const w = g.wait; return { bind: (...a) => held(st.bind(...a), w) }; }, batch: (l) => db.batch(l) } };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
// warten, bis f() gilt (Signaturen der Folienlinks laufen über WebCrypto – nicht nur Mikroaufgaben)
const until = async (f) => { for (let i = 0; i < 1000 && !f(); i++) await tick(); assert.ok(f(), "Bedingung nicht erreicht"); };

test("Durable Object: Wettläufe mit D1 – kommt während des Abschließens ein Ausblenden, gilt erst das neue Ergebnis als gespeichert; schreibt jemand anderes gleichzeitig in die Spalte, geht nichts verloren", async () => {
  CLOCK = 1_800_000_450_000;
  const c = await setup(), gd = gatedDb(c.env.DB);
  const room = new LiveRoom(roomCtx(), { ...c.env, DB: gd.DB });
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student");
  await send(room, t, start({ slide: 2 }));
  await addAt(room, K2, "Demokratie", V1); await addAt(room, K2, "Quatsch", V2);
  // die nächste Folie: das Abschließen hängt an der ersten D1-Anfrage
  gd.g.hold(/^SELECT collects FROM lessons/);
  const p1 = send(room, t, { t: "goto", slide: 1 });
  await until(() => gd.g.hits === 1);   // das Abschließen wartet auf D1
  assert.equal(room.ctx.data.get("collects")[K2].saved, false);
  // währenddessen blendet die Lehrkraft einen Eintrag aus (das Ergebnis ist schon unterwegs – ohne „Quatsch“ wäre es veraltet)
  const p2 = send(room, t, { t: "collect", op: "hide", k: K2, item: "quatsch", on: true });
  await until(() => room.ctx.data.get("collects")[K2].items[1].hidden === true);
  for (let i = 0; i < 20; i++) await tick();
  assert.equal(gd.g.hits, 1, "das zweite Abschließen wartet, bis das erste fertig ist");
  gd.g.open();
  await p1; await p2;
  const e = room.ctx.data.get("collects")[K2];
  assert.equal(e.saved, true);
  assert.equal(e.items[1].hidden, true, "das Ausblenden ist nicht überschrieben");
  assert.deepEqual(results(c)[0].items.map((x) => [x.key, !!x.hidden]), [["demokratie", false], ["quatsch", true]], "in D1 steht das neue Ergebnis");
  assert.ok(s.last().collectAt > 0);
  // ein anderer Schreiber (z. B. „Ergebnis löschen“ einer anderen Sammlung) ändert die Spalte zwischen Lesen und Schreiben: das Objekt liest neu
  await send(room, t, { t: "goto", slide: 4 });
  await addAt(room, K4, "Mein Text", V1);
  gd.g.hold(/^UPDATE lessons SET collects=\?2 WHERE id=\?1 AND collects IS/);
  const p3 = send(room, t, { t: "goto", slide: 1 });
  await until(() => gd.g.hits === 1);
  const other = { k: C.collectKey(FILE2, 1), n: 1, kind: "cloud", q: "Andere?", max: 3, total: 1, at: 1, items: [{ key: "x", t: "x", c: 1 }] };
  c.db.raw.prepare("UPDATE lessons SET collects=? WHERE id=?").run(C.collectResultsPut(colRow(c), other), LESSON);
  gd.g.open();
  await p3;
  assert.deepEqual(results(c).map((x) => x.k).sort(), [K2, K4, other.k].sort(), "alle drei Ergebnisse stehen in D1");
  assert.equal(room.ctx.data.get("collects")[K4].saved, true);
});

test("Durable Object: anonym – die Zahlen je Gerät stehen nach dem Prüfwert geordnet, nie in der Reihenfolge des Eingangs (sonst gehörte der i-te Prüfwert zum i-ten Text)", async () => {
  CLOCK = 1_800_000_470_000;
  assert.deepEqual(Object.keys(byVoter({ b: 1, c: 2, a: 3 })), ["a", "b", "c"]);
  assert.deepEqual(byVoter({ b: 1, a: 3 }), { a: 3, b: 1 }, "dieselben Zahlen");
  const vs = ["zz-pruefwert-geraet-xxxxxxxx", "aa-pruefwert-geraet-xxxxxxxx", "mm-pruefwert-geraet-xxxxxxxx"];
  const run = async (order) => {
    const c = await setup(), room = c.room(), t = await join(room, "teacher", "&lid=" + LESSON);
    await send(room, t, start({ slide: 4 }));   // Textbündel, höchstens 1 Text je Gerät
    for (const v of order) assert.equal((await addAt(room, K4, "Text von " + v.slice(0, 2), v)).ok, true);
    const before = room.ctx.data.get("cv:" + K4);
    await send(room, t, { t: "goto", slide: 1 });
    return { room, before, after: room.ctx.data.get("cv:" + K4) };
  };
  const a = await run(vs), b = await run([...vs].reverse());
  assert.deepEqual(a.room.ctx.data.get("collects")[K4].items.map((x) => x.t), ["Text von zz", "Text von aa", "Text von mm"], "die Texte stehen in der Reihenfolge des Eingangs");
  assert.deepEqual(Object.keys(a.before), [...vs].sort(), "die Prüfwerte geordnet – nicht zz, aa, mm");
  assert.deepEqual(Object.keys(a.after), [...vs].sort(), "auch nach dem Ende");
  assert.equal(JSON.stringify(a.before), JSON.stringify(b.before), "derselbe Speicherstand, gleich in welcher Reihenfolge die Geräte geschickt haben");
});

test("Durable Object: wieder geöffnet – Aus- und Einblenden erreicht auch das schon veröffentlichte Ergebnis (D1, collectAt); neue Einträge erst mit dem nächsten Ende", async () => {
  CLOCK = 1_800_000_480_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student"), b = await join(room, "beamer", BEAMER);
  await send(room, t, start({ slide: 2 }));
  await addAt(room, K2, "Demokratie", V1); await addAt(room, K2, "Schimpfwort", V2);
  await send(room, t, { t: "goto", slide: 1 });
  await send(room, t, { t: "goto", slide: 2 });
  await send(room, t, { t: "collect", op: "reopen" });
  assert.equal(s.last().collect.open, true);
  assert.deepEqual(C.collectResultsForStudents(colRow(c))[0].items.map((x) => x.t), ["Demokratie", "Schimpfwort"], "das frühere Ergebnis steht ganz unten");
  await addAt(room, K2, "Freiheit", V3);   // neu – noch nicht veröffentlicht
  const at = s.last().collectAt, ns = s.msgs().length;
  CLOCK += 1000;
  await send(room, t, { t: "collect", op: "hide", k: K2, item: "schimpfwort", on: true });
  assert.deepEqual(C.collectResultsForStudents(colRow(c))[0].items, [{ t: "Demokratie", c: 1 }], "ganz unten bei den Schüler:innen gleich weg");
  assert.deepEqual(results(c)[0].items.map((x) => x.t), ["Demokratie", "Schimpfwort"], "neue Einträge (Freiheit) kommen erst mit dem nächsten Ende dazu");
  assert.equal(s.msgs().length, ns + 1); assert.ok(s.last().collectAt > at, "die Schüler:innen-Seiten laden neu");
  assert.equal(s.last().collect.open, true, "die Sammlung bleibt offen");
  assert.equal(room.ctx.data.get("collects")[K2].endedAt, 0);
  assert.equal(b.last().collect.total, 2, "am Beamer ohne den ausgeblendeten");
  // ein Eintrag, der noch nicht veröffentlicht ist: D1 bleibt, nur Lehrkraft und Beamer bekommen den Stand
  const row = colRow(c), ns2 = s.msgs().length;
  await send(room, t, { t: "collect", op: "hide", k: K2, item: "freiheit", on: true });
  assert.equal(colRow(c), row); assert.equal(s.msgs().length, ns2);
  assert.equal(t.last().collect.items.find((x) => x.key === "freiheit").hidden, true);
  // über die Sitzungsseite wieder einblenden: ebenso
  assert.equal((await tryRoute(() => routeTeacherCollectHide(treq(c, "/api/teacher/lessons/" + LESSON + "/collects/hide", "POST", { k: K2, item: "schimpfwort", on: false }), LESSON))).status, 200);
  assert.deepEqual(C.collectResultsForStudents(colRow(c))[0].items.map((x) => x.t), ["Demokratie", "Schimpfwort"]);
  // mit der nächsten Folie: das ganze Ergebnis (Freiheit ausgeblendet)
  await send(room, t, { t: "goto", slide: 1 });
  assert.deepEqual(results(c)[0].items.map((x) => [x.t, !!x.hidden]), [["Demokratie", false], ["Schimpfwort", false], ["Freiheit", true]]);
  // reine Hilfe: nur das eine Merkmal; ohne passenden Eintrag nichts
  const raw = colRow(c);
  assert.equal(resultHide(raw, K2, "cloud", "gibtsnicht", true), undefined);
  assert.equal(resultHide(raw, K2, "cloud", "freiheit", true), undefined, "schon ausgeblendet");
  assert.equal(resultHide(raw, K4, "texts", "0a1b2c3d", true), undefined, "kein Ergebnis dieser Sammlung");
  assert.deepEqual(C.collectResultsData(resultHide(raw, K2, "cloud", "freiheit", false))[0].items.map((x) => !!x.hidden), [false, false, false]);
});

test("Lehrkraft: „Ergebnis löschen“ und das Löschen einer Präsentation schreiben D1 bedingt – ein gleichzeitig eingetragenes Ergebnis einer anderen Sammlung bleibt stehen", async () => {
  CLOCK = 1_800_000_490_000;
  const c = await setup(), gd = gatedDb(c.db);
  const res = (k, n, word) => ({ k, n, kind: "cloud", q: "Frage " + n + "?", max: 3, total: 1, at: n, items: [{ key: word.toLowerCase(), t: word, c: 1 }] });
  const putRaw = (r) => c.db.raw.prepare("UPDATE lessons SET collects=? WHERE id=?").run(C.collectResultsPut(colRow(c), r), LESSON);
  putRaw(res(K2, 2, "Alt"));
  // „Ergebnis löschen“: das Schreiben hängt – währenddessen trägt das Durable Object das Ergebnis einer anderen Sammlung ein
  gd.g.hold(/^UPDATE lessons SET collects=\?2 WHERE id=\?1 AND collects IS/);
  const p = tryRoute(() => routeTeacherCollectReset(treq({ ...c, db: gd.DB }, "/api/teacher/lessons/" + LESSON + "/collects/reset", "POST", { k: K2 }), LESSON));
  await until(() => gd.g.hits === 1);
  putRaw(res(K4, 4, "Neu"));
  gd.g.open();
  assert.deepEqual(await p, { status: 200, data: { ok: true } });
  assert.deepEqual(results(c).map((x) => x.k), [K4], "gelöscht ist nur die eine Sammlung – die andere bleibt");
  // Präsentation gelöscht: ebenso (worker/files.js)
  const OTHER = C.collectKey(FILE2, 1);
  gd.g.hold(/^UPDATE lessons SET collects=\?2 WHERE id=\?1 AND collects IS/);
  const q = tryRoute(() => F.routeFileDelete(treq({ ...c, db: gd.DB }, "/api/teacher/files/" + FILE, "DELETE"), FILE));
  await until(() => gd.g.hits === 1);
  putRaw(res(OTHER, 1, "Andere"));
  gd.g.open();
  assert.equal((await q).status, 200);
  assert.deepEqual(results(c).map((x) => x.k), [OTHER], "die Ergebnisse der gelöschten Präsentation sind weg, das gleichzeitig eingetragene bleibt");
});

test("Durable Object: Umfragen bleiben, wie sie sind – ein Wecker für beides; die Umfrage endet zu ihrer Zeit, auch wenn eine Sammlung noch auf D1 wartet", async () => {
  CLOCK = 1_800_000_500_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student");
  await send(room, t, start({ slide: 5 }));
  const first = CLOCK;
  const vote = await (await room.fetch(new Request("https://live/poll-vote?lid=" + LESSON, { method: "POST", body: JSON.stringify({ k: P.pollKey(FILE, 5), choice: 0, voter: V1 }) }))).json();
  assert.deepEqual(vote, { ok: true });
  assert.deepEqual(room.ctx.alarms, [first + P.POLL_RESULT_MS], "Wecker auf das Ende der Umfrage");
  assert.equal(s.last().poll.open, true); assert.equal(s.last().collect, undefined);
  CLOCK += 10e3;
  await send(room, t, { t: "goto", slide: 2 });
  await addAt(room, K2, "Demokratie", V1);
  // die Lehrkraft geht: der Wecker bleibt auf dem früheren Ende (der Umfrage)
  room.ctx.socks.find((x) => x.ws === t).gone = true;
  await room.webSocketClose(t, 1000, "");
  assert.equal(room.ctx.alarms[room.ctx.alarms.length - 1], first + P.POLL_RESULT_MS);
  CLOCK = first + P.POLL_RESULT_MS;
  await room.alarm();
  assert.deepEqual(P.pollResultsData(c.db.raw.prepare("SELECT polls FROM lessons WHERE id=?").get(LESSON).polls).map((x) => x.total), [1]);
  assert.equal(room.ctx.data.get("collects")[K2].endedAt, 0, "die Sammlung läuft weiter");
  assert.equal(room.ctx.alarms[room.ctx.alarms.length - 1], CLOCK - P.POLL_RESULT_MS + 10e3 + C.COLLECT_IDLE_MS, "… und danach auf ihr Ende");
  assert.ok(s.last().pollAt > 0);
});

/* ---------- Wege der Schüler:innen und der Lehrkraft ---------- */
const sreq = (c, path, body, token = TOKEN) => ({ ...c, request: new Request("https://x" + path, { method: body === undefined ? "GET" : "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }) });
const treq = (c, path, method, body) => ({ ...c, request: new Request("https://x" + path, { method, headers: { Authorization: "Bearer " + TT, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }) });
const tryRoute = async (fn) => { try { const r = await fn(); return { status: r.status, data: await r.json() }; } catch (e) { if (!e.status) throw e; return { status: e.status, code: e.code, error: e.message }; } };
const sadd = (c, k, text, token = TOKEN) => tryRoute(() => routeStudentCollect(sreq(c, "/api/student/lessons/" + LESSON + "/collect", { k, text }, token), LESSON));
const sdata = async (c) => (await routeStudentLesson(sreq(c, "/api/student/lessons/" + LESSON), LESSON)).json();

test("Schüler:in: Einträge über den Server – der Prüfwert des Geräts ist ein HMAC (nie die Gerätekennung); Fehler mit verständlichen Texten; das Ergebnis steht erst nach dem Ende in den Daten der Sitzung", async () => {
  CLOCK = 1_800_000_600_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON);
  assert.deepEqual(await sadd(c, K2, "Demokratie"), { status: 409, code: "collect_not_open", error: C.COLLECT_ERRORS.not_open }, "ohne laufende Präsentation");
  await send(room, t, start({ slide: 2 }));
  assert.deepEqual(await sadd(c, K2, "Demokratie"), { status: 200, data: { ok: true, used: 1, max: 2 } });
  assert.deepEqual(await sadd(c, K2, "Freiheit"), { status: 200, data: { ok: true, used: 2, max: 2 } });
  const full = await sadd(c, K2, "Wahlen");
  assert.deepEqual([full.status, full.code, full.error], [409, "collect_full", C.COLLECT_ERRORS.full]);
  assert.equal((await sadd(c, K2, "Wahlen", TOKEN + "-2")).status, 200, "ein anderes Gerät");
  assert.deepEqual(await sadd(c, K2, "x".repeat(50), TOKEN + "-2"), { status: 409, code: "collect_too_long", error: "Ein Begriff darf höchstens 40 Zeichen lang sein." });
  assert.deepEqual(await sadd(c, K2, " … ", TOKEN + "-2"), { status: 409, code: "collect_empty", error: C.COLLECT_ERRORS.empty });
  assert.equal((await sadd(c, "kaputt", "Wahlen")).status, 400);
  assert.equal((await sadd(c, K2, 42)).status, 400, "Text kein String");
  assert.equal((await sadd(c, K2, "x".repeat(2001))).status, 400, "über 2000 Zeichen");
  assert.equal((await sadd(c, K2, "Wahlen", "unbekannt")).status, 401, "nur angemeldete Geräte mit Zugang zur Sitzung");
  // das Durable Object antwortet nicht bzw. mit einem unbekannten Fehler
  const live = c.env.LIVE;
  c.env.LIVE = { idFromName: (n) => n, get: () => ({ fetch: async () => { throw new Error("nicht erreichbar"); } }) };
  assert.deepEqual(await sadd(c, K2, "Wahlen", TOKEN + "-2"), { status: 503, code: "collect_failed", error: "Dein Eintrag konnte gerade nicht gesendet werden. Bitte versuch es gleich noch einmal." });
  c.env.LIVE = { idFromName: (n) => n, get: () => ({ fetch: async () => Response.json({ ok: false, code: "__proto__" }) }) };
  assert.deepEqual(await sadd(c, K2, "Wahlen", TOKEN + "-2"), { status: 409, code: "collect_not_open", error: C.COLLECT_ERRORS.not_open });
  c.env.LIVE = live;
  const cv = room.ctx.data.get("cv:" + K2);
  assert.equal(Object.keys(cv).length, 2);
  assert.ok(Object.keys(cv).every((x) => x.length >= 40 && !x.includes("dev0000")), "nur Prüfwerte, keine Gerätekennung");
  assert.deepEqual(Object.values(cv).sort(), [1, 2]);
  let d = await sdata(c);
  assert.deepEqual(d.collects, []); assert.equal(d.collectAt, undefined);
  assert.ok(!JSON.stringify(d).includes(Q1), "vor dem Ende steht die Sammlung nicht in den Daten der Sitzung");
  // Textbündel: Text mit Zeilenumbruch, Kennung vom Server
  await send(room, t, { t: "goto", slide: 4 });
  assert.deepEqual(await sadd(c, K4, "Erste Zeile\nzweite Zeile"), { status: 200, data: { ok: true, used: 1, max: 1 } });
  assert.deepEqual(await sadd(c, K4, "x".repeat(400), TOKEN + "-2"), { status: 409, code: "collect_too_long", error: "Ein Text darf höchstens 300 Zeichen (und 6 Zeilen) lang sein." });
  assert.ok(C.ITEM_ID_RE.test(room.ctx.data.get("collects")[K4].items[0].id));
  await send(room, t, { t: "goto", slide: 1 });
  d = await sdata(c);
  assert.deepEqual(d.collects.map((x) => [x.kind, x.q, x.items]), [["cloud", Q1, [{ t: "Demokratie", c: 1 }, { t: "Freiheit", c: 1 }, { t: "Wahlen", c: 1 }]], ["texts", Q2, [{ t: "Erste Zeile\nzweite Zeile" }]]]);
  assert.ok(!JSON.stringify(d.collects).includes(FILE));
  assert.ok((await room.state()).collectAt > 0 && typeof d.now === "number");
});

test("Lehrkraft: Stand der Sammlungen, Eintrag aus- und einblenden, „Ergebnis löschen“ (Einträge, Zahlen und Ergebnis weg; danach darf jedes Gerät wieder)", async () => {
  CLOCK = 1_800_000_700_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student");
  await send(room, t, start({ slide: 2 }));
  await sadd(c, K2, "Demokratie"); await sadd(c, K2, "Quatsch", TOKEN + "-2");
  const get = () => tryRoute(() => routeTeacherCollects(treq(c, "/api/teacher/lessons/" + LESSON + "/collects", "GET"), LESSON));
  let st = await get();
  assert.equal(st.status, 200);
  assert.equal(st.data.current, K2); assert.equal(st.data.fileId, FILE); assert.equal(st.data.now, c.now);
  assert.deepEqual(st.data.collects.map((x) => [x.k, x.kind, x.total, x.devices, x.open, x.locked, x.ended, x.endedAt]), [[K2, "cloud", 2, 2, true, false, false, null]]);
  assert.deepEqual(st.data.collects[0].items, [{ key: "demokratie", t: "Demokratie", c: 1, hidden: false }, { key: "quatsch", t: "Quatsch", c: 1, hidden: false }]);
  const hide = (body) => tryRoute(() => routeTeacherCollectHide(treq(c, "/api/teacher/lessons/" + LESSON + "/collects/hide", "POST", body), LESSON));
  assert.deepEqual(await hide({ k: K2, item: "quatsch", on: true }), { status: 200, data: { ok: true } });
  assert.equal(t.last().collect.items[1].hidden, true, "die Präsentationsansicht bekommt den Stand");
  assert.equal((await hide({ k: "kaputt", item: "quatsch", on: true })).status, 400);
  assert.equal((await hide({ k: K2, item: "quatsch", on: "ja" })).status, 400);
  assert.equal((await hide({ k: K4, item: "quatsch", on: true })).status, 404, "diese Sammlung gibt es (noch) nicht");
  await send(room, t, { t: "goto", slide: 1 });
  st = await get();
  assert.deepEqual([st.data.current, st.data.collects[0].ended, st.data.collects[0].visible], [null, true, 1]);
  assert.deepEqual(C.collectResultsForStudents(colRow(c))[0].items, [{ t: "Demokratie", c: 1 }]);
  // nach dem Ende wieder einblenden: D1 neu
  assert.equal((await hide({ k: K2, item: "quatsch", on: false })).status, 200);
  assert.deepEqual(C.collectResultsForStudents(colRow(c))[0].items.map((x) => x.t), ["Demokratie", "Quatsch"]);
  // „Ergebnis löschen“
  const at = s.last().collectAt;
  CLOCK += 1000;
  const rs = await tryRoute(() => routeTeacherCollectReset(treq(c, "/api/teacher/lessons/" + LESSON + "/collects/reset", "POST", { k: K2 }), LESSON));
  assert.deepEqual(rs, { status: 200, data: { ok: true } });
  assert.equal(colRow(c), null, "das Ergebnis ist aus D1 weg");
  assert.deepEqual(room.ctx.data.get("collects"), {}); assert.equal(room.ctx.data.has("cv:" + K2), false);
  assert.ok(s.last().collectAt > at, "die Schüler:innen-Seiten laden neu");
  assert.equal(room.ctx.data.get("collectr")[K2], CLOCK);
  // zurück auf die Folie: die Sammlung beginnt neu – mit dem Zeitpunkt des Löschens (die Seiten der Schüler:innen vergessen ihre Einträge)
  await send(room, t, { t: "goto", slide: 2 });
  assert.equal(s.last().collect.open, true); assert.equal(s.last().collect.r, CLOCK);
  assert.equal((await sadd(c, K2, "Demokratie")).status, 200, "dasselbe Gerät darf wieder");
  // gelöscht, während die Folie gezeigt wird: sie beginnt gleich neu (und endet mit der nächsten Folie wie sonst)
  await tryRoute(() => routeTeacherCollectReset(treq(c, "/api/teacher/lessons/" + LESSON + "/collects/reset", "POST", { k: K2 }), LESSON));
  assert.deepEqual(Object.keys(room.ctx.data.get("collects")), [K2]);
  assert.equal(room.ctx.data.get("collects")[K2].total, 0);
  await sadd(c, K2, "Wahlen");
  await send(room, t, { t: "goto", slide: 1 });
  await send(room, t, { t: "goto", slide: 2 });
  assert.equal(s.last().collect.ended, true, "bleibt beendet");
  assert.equal((await tryRoute(() => routeTeacherCollectReset(treq(c, "/api/teacher/lessons/" + LESSON + "/collects/reset", "POST", { k: "kaputt" }), LESSON))).status, 400);
  const noAuth = { ...c, request: new Request("https://x/api/teacher/lessons/" + LESSON + "/collects") };
  assert.equal((await tryRoute(() => routeTeacherCollects(noAuth, LESSON))).status, 401);
});

test("Lehrkraft: Sammelfolien speichern (aus der PDF nachsichtig, von Hand streng), in fileOut und …/slides; Präsentation löschen entfernt Einträge und Ergebnisse", async () => {
  CLOCK = 1_800_000_800_000;
  const c = await setup(), db = c.db.raw;
  for (let n = 1; n <= 5; n++) db.prepare("INSERT INTO slides(file_id, n, w, h, size) VALUES(?, ?, 1920, 1080, 10)").run(FILE, n);
  db.prepare("UPDATE files SET status='processing' WHERE id=?").run(FILE);
  const ready = (body) => tryRoute(() => F.routePresentationReady(treq(c, "/api/teacher/files/" + FILE + "/ready", "POST", body), FILE));
  const put = (body) => tryRoute(() => F.routeCollectsPut(treq(c, "/api/teacher/files/" + FILE + "/collects", "PUT", body), FILE));
  let r = await ready({ pages: 5, collects: [...SLIDES, { n: 5, kind: "cloud", q: "", max: 3 }] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.file.collects, { pdf: SLIDES, hand: null }, "Ungültiges aus der PDF entfällt");
  const HAND = [{ n: 3, kind: "texts", q: "Von Hand?", max: 2 }];
  db.prepare("UPDATE files SET status='processing' WHERE id=?").run(FILE);
  r = await ready({ pages: 5, collects: SLIDES, collectsHand: HAND });
  assert.deepEqual(r.data.file.collects, { pdf: SLIDES, hand: HAND }, "aus einer Sitzungsdatei: die Liste der Lehrkraft");
  db.prepare("UPDATE files SET status='processing' WHERE id=?").run(FILE);
  r = await ready({ pages: 5, collects: SLIDES, collectsHand: [{ n: 3, kind: "texts", q: "Von Hand?", max: 20 }] });
  assert.equal(r.status, 400, "von der Lehrkraft streng"); assert.match(r.error, /Ungültige Wortwolken- bzw. Textbündelfolien/);
  r = await ready({ pages: 5, collects: SLIDES, collectsHand: null });
  assert.deepEqual(r.data.file.collects, { pdf: SLIDES, hand: null }, "null = keine Angabe der Lehrkraft");
  r = await put({ hand: HAND });
  assert.deepEqual(r.data.file.collects, { pdf: SLIDES, hand: HAND });
  r = await put({ hand: [{ n: 3, kind: "cloud", q: "Ohne Zahl?" }] });
  assert.equal(r.status, 400);
  assert.equal((await put({})).status, 400);
  r = await put({ hand: [{ n: 2, kind: "cloud", q: "Auch eine Umfrage auf dieser Folie?", max: 3 }] });
  assert.equal(r.status, 200, "eine Folie mit Umfrage ist erlaubt (beim Zeigen gilt die Umfrage)");
  r = await put({ hand: [] });
  assert.deepEqual(r.data.file.collects, { pdf: SLIDES, hand: [] }, "[] = bewusst keine");
  r = await put({ hand: null });
  assert.deepEqual(r.data.file.collects, { pdf: SLIDES, hand: null });
  // ein erneutes …/ready ohne collects (ältere, gecachte Seite) lässt die Spalte, wie sie ist
  db.prepare("UPDATE files SET status='processing' WHERE id=?").run(FILE);
  r = await ready({ pages: 5 });
  assert.deepEqual(r.data.file.collects, { pdf: SLIDES, hand: null });
  r = await tryRoute(() => F.routeTeacherSlides(treq(c, "/api/teacher/files/" + FILE + "/slides", "GET"), FILE));
  assert.deepEqual(r.data.collects, { pdf: SLIDES, hand: null });
  // Sammlung gelaufen und beendet, dann Präsentation gelöscht
  const room = c.room(), t = await join(room, "teacher", "&lid=" + LESSON);
  await send(room, t, start({ slide: 2 }));
  await sadd(c, K2, "Demokratie");
  await send(room, t, { t: "goto", slide: 1 });
  assert.equal(results(c).length, 1);
  r = await tryRoute(() => F.routeFileDelete(treq(c, "/api/teacher/files/" + FILE, "DELETE"), FILE));
  assert.equal(r.status, 200);
  assert.equal(colRow(c), null, "mit der Präsentation verschwinden ihre Ergebnisse");
  assert.deepEqual(room.ctx.data.get("collects"), {});
  assert.deepEqual((await sdata(c)).collects, []);
  assert.ok(COLUMNS.some(([tb, col, def]) => tb === "files" && col === "collect_slides" && def === "TEXT") && COLUMNS.some(([tb, col, def]) => tb === "lessons" && col === "collects" && def === "TEXT"));
});

/* ---------- get_lesson und Quelltext ---------- */
async function mcp(c, method, params) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError }; };
test("get_lesson: Abschnitt „Wortwolken- und Textbündelfolien der Präsentation“ (ohne Folien mit Umfrage) und die Ergebnisse beendeter Sammlungen – nur sichtbare Einträge", async () => {
  CLOCK = 1_800_000_900_000;
  const c = await setup();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  let g = await tool(c, "get_lesson", { lesson_id: LESSON });
  assert.ok(!g.isError, g.text);
  assert.ok(!g.text.includes("Wortwolke") && !g.text.includes("Textbündel"), "ohne Sammelfolien und Ergebnisse: kein Abschnitt");
  c.db.raw.prepare("UPDATE files SET collect_slides=?, poll_slides=? WHERE id=?").run(JSON.stringify({ v: 1, pdf: [...SLIDES, { n: 5, kind: "cloud", q: "Neben der Umfrage?", max: 3 }], hand: null }),
    JSON.stringify({ v: 1, pdf: [POLL], hand: null }), FILE);
  const e = C.newCollect(K2, SLIDES[0], LESSON, 1000), dev = {};
  C.collectAdd(e, dev, "a", "Demokratie", null); C.collectAdd(e, dev, "b", "Demokratie", null); C.collectAdd(e, dev, "b", "Quatsch", null); C.collectAdd(e, dev, "c", "Wahlen", null);
  C.collectHide(e, "quatsch", true); C.collectEnd(e, 5000);
  const tb = C.newCollect(K4, SLIDES[1], LESSON, 6000);
  for (let i = 0; i < 45; i++) C.collectAdd(tb, {}, "g" + i, i === 0 ? "Erste Zeile\nzweite Zeile" : "Text " + i, (i + 1).toString(16).padStart(8, "0"));
  C.collectEnd(tb, 9000);
  c.db.raw.prepare("UPDATE lessons SET collects=? WHERE id=?").run(C.collectResultsPut(C.collectResultsPut(null, C.collectResultOf(e, 1)), C.collectResultOf(tb, 1)), LESSON);
  g = await tool(c, "get_lesson", { lesson_id: LESSON });
  const sec = g.text.slice(g.text.indexOf("## Wortwolken- und Textbündelfolien der Präsentation"));
  assert.ok(g.text.includes("## Wortwolken- und Textbündelfolien der Präsentation\nAuf diesen Folien sammelt Unterricks"));
  assert.ok(sec.includes("- Folie 2: Wortwolke – „" + Q1 + "“ (höchstens 2 Begriffe je Schüler:in)\n- Folie 4: Textbündel – „" + Q2 + "“ (höchstens 1 Text je Schüler:in)\nEine neue PDF"));
  assert.ok(!sec.includes("Neben der Umfrage?"), "eine Folie mit Umfrage ist keine Sammelfolie");
  assert.ok(sec.includes("z. B. Unterricks-Wortwolke: " + Q1 + " | 2 (Aufbau wie im Präsentations-Prompt). Fragestellung und Höchstzahl legt die Lehrkraft fest – erfinde keine."));
  assert.ok(sec.includes("## Ergebnisse der Wortwolken und Textbündel dieser Sitzung (anonym)\n- Wortwolke „" + Q1 + "“ (3 Begriffe): Demokratie (2) · Wahlen (1)\n- Textbündel „" + Q2 + "“ (45 Texte): „Erste Zeile / zweite Zeile“ · „Text 1“"));
  assert.ok(sec.includes("„Text 39“ … und 5 weitere") && !sec.includes("„Text 40“"), "höchstens 40 Texte");
  assert.ok(!sec.includes("Quatsch"), "ausgeblendete nicht");
  assert.ok(g.text.indexOf("## Umfragefolien der Präsentation") < g.text.indexOf("## Wortwolken- und Textbündelfolien"));
  // Jg. 5/6 (ohne iPads): keine Sammelfolien – die Präsentation sammelt dort nicht, auch wenn die PDF die unsichtbare Zeile trägt (presenter.js, collects: false)
  c.db.raw.prepare("UPDATE lessons SET klass='6B' WHERE id=?").run(LESSON);
  g = await tool(c, "get_lesson", { lesson_id: LESSON });
  assert.ok(!g.isError, g.text);
  assert.ok(!g.text.includes("## Wortwolken- und Textbündelfolien der Präsentation"), "Jg. 5/6: kein Abschnitt zu den Sammelfolien");
});

test("Quelltext: Einträge und Ergebnisse nur über die vorgesehenen Wege – Schüler:innen bekommen live nie Einträge, Eltern- und Sitzungslisten kennen die Sammlungen nicht", () => {
  const live = src("worker/live.js");
  assert.ok(live.includes("out.collect = collectMessage(role, cs, e, st.collectShown === cs.n, r, devices, st.collectForAll === cs.n);"));
  assert.ok(live.includes('students: (m.t !== "video" && m.t !== "poll" && m.t !== "collect" && m.t !== "code") || forAllKey(st) !== forAll0'), "„Am Beamer zeigen“ nur an Lehrkraft und Beamer – „für alle sichtbar“ (Nachtrag 68) auch an die Schüler:innen");
  assert.ok(live.includes("await this.broadcast(st, { students: st.collectForAll === spec.n });"), "ein Eintrag geht an die Schüler:innen nur bei „für alle sichtbar“ (Nachtrag 68)");
  assert.ok(/async alarm\(\) \{[^}]*(?:\{[^}]*\}[^}]*)?await this\.expire\(Date\.now\(\)\); await this\.settlePolls\(\); await this\.settleCollects\(\);\s*\}/.test(live), "ein Wecker für Umfragen und Sammlungen");
  const st = src("worker/student.js");
  assert.ok(st.includes('const voter = await hmac(requireSecret(c.env), "collect|" + lessonId + "|" + body.k + "|" + student.id);'));
  assert.ok(st.includes("collects: selbst ? [] : collectResultsForStudents(lesson.collects),"));
  assert.ok(!/LESSON_COLS = [^\n]*collects/.test(st), "nicht in der Sitzungsliste");
  for (const f of ["worker/parents.js", "public/parents.js", "worker/podcast.js", "worker/printjobs.js", "worker/beamer.js"]) assert.ok(!/collectResults|\.collects\b|collect_slides/.test(src(f)), f);
  const files = src("worker/files.js");
  assert.ok(files.indexOf("await dropFileCollectResults(c.db, lessonId, fileId)") < files.indexOf('fetch("https://live/reset" + (fileId'), "Präsentation gelöscht: erst D1, dann die Nachricht des Durable Objects");
  assert.ok(files.includes("await dropFileCollectResults(c.db, lessonId, f.id)"), "… auch bei weiteren ersetzten Präsentationen");
  const idx = src("worker/index.js");
  for (const r of ['["POST", "/api/student/lessons/" + ID + "/collect", S.routeStudentCollect]', '["GET", "/api/teacher/lessons/" + ID + "/collects", LV.routeTeacherCollects]',
    '["POST", "/api/teacher/lessons/" + ID + "/collects/hide", LV.routeTeacherCollectHide]', '["POST", "/api/teacher/lessons/" + ID + "/collects/reset", LV.routeTeacherCollectReset]',
    '["PUT", "/api/teacher/files/" + ID + "/collects", F.routeCollectsPut]']) assert.ok(idx.includes(r), r);
  assert.ok(!/\.innerHTML\b/.test(src("public/collects.js")), "nur textContent");
});

/* ---------- Nachtrag 68, Änderung 1: Einträge für alle sichtbar ----------
   Wunsch der Lehrkraft (06.12.2026): Ein Knopf zeigt die Einträge sofort am Beamer UND auf allen Schülergeräten, live weiter wachsend; ausgeblendete bleiben überall
   unsichtbar. „Auf den Schülergeräten verbergen“ nimmt sie dort wieder weg (am Beamer bleiben sie, bis die Lehrkraft sie dort ausblendet). */
test("Nachtrag 68 – Live-Zustand: {t:\"collect\", op:\"all\"} zeigt die Einträge für alle (samt Beamer); „aus“ nur auf den Schülergeräten; am Beamer ausblenden nimmt beides zurück", () => {
  const st = { ...LIVE_IDLE };
  assert.equal(st.collectForAll, null);
  liveReduce(st, start({ slide: 2 }), 1);
  const v = st.v;
  assert.equal(liveReduce(st, { t: "collect", op: "all", on: true }, 2), true);
  assert.deepEqual([st.collectShown, st.collectForAll, st.v], [2, 2, v], "für alle heißt auch am Beamer; v bleibt");
  assert.equal(liveReduce(st, { t: "collect", op: "all", on: true }, 3), false, "unverändert");
  assert.equal(liveReduce(st, { t: "collect", op: "all", on: 1 }, 3), false);
  assert.equal(liveReduce(st, { t: "collect", op: "all", on: false }, 4), true);
  assert.deepEqual([st.collectShown, st.collectForAll], [2, null], "verborgen nur auf den Schülergeräten – am Beamer bleiben die Einträge");
  liveReduce(st, { t: "collect", op: "all", on: true }, 5);
  assert.equal(liveReduce(st, { t: "collect", op: "show", on: false }, 6), true);
  assert.deepEqual([st.collectShown, st.collectForAll], [null, null], "am Beamer ausblenden: auch nicht mehr für alle");
  assert.equal(liveReduce(st, { t: "collect", op: "all", on: false }, 7), false, "schon aus");
  liveReduce(st, { t: "collect", op: "all", on: true }, 8);
  liveReduce(st, { t: "goto", slide: 2 }, 9);
  assert.deepEqual([st.collectShown, st.collectForAll], [2, 2], "dieselbe Folie: bleibt");
  liveReduce(st, { ...start({ slide: 2 }), resume: true }, 10);
  assert.deepEqual([st.collectShown, st.collectForAll], [2, 2], "Wiederverbindung der Lehrkraft: bleibt");
  liveReduce(st, { t: "code", on: true }, 11);
  assert.deepEqual([st.collectShown, st.collectForAll], [2, 2], "Nachtrag 73: „Sitzungscode zeigen“ – bleibt (auf den Geräten der Schüler:innen die ganze Zeit)");
  liveReduce(st, { t: "code", on: false }, 12);
  assert.deepEqual([st.collectShown, st.collectForAll], [2, 2]);
  liveReduce(st, { t: "collect", op: "all", on: true }, 13);
  liveReduce(st, { t: "goto", slide: 4 }, 14);
  assert.deepEqual([st.collectShown, st.collectForAll], [null, null], "eine andere Folie: endet");
  liveReduce(st, { t: "goto", slide: 5 }, 15);
  assert.equal(collectReduce(st, { op: "all", on: true }), false, "auf einer Umfragefolie nicht");
  liveReduce(st, { t: "goto", slide: 2 }, 16);
  liveReduce(st, { t: "collect", op: "all", on: true }, 17);
  liveReduce(st, start({ slide: 2, fileId: FILE2 }), 18);
  assert.equal(st.collectForAll, null, "eine andere Präsentation: endet");
  liveReduce(st, { t: "stop" }, 19);
  assert.equal(st.collectForAll, null);
});

test("Nachtrag 68 – was jede Rolle bekommt: mit „für alle“ auch die Schüler:innen die sichtbaren Einträge (nie ausgeblendete, nie von wem); ohne bleibt jede Nachricht wie bisher", () => {
  const spec = { k: K2, n: 2, kind: "cloud", q: Q1, max: 2 }, e = C.newCollect(K2, spec, LESSON, 1), dev = {};
  C.collectAdd(e, dev, "a", "Demokratie", null); C.collectAdd(e, dev, "b", "Demokratie", null); C.collectAdd(e, dev, "c", "Freiheit", null); C.collectAdd(e, dev, "c", "Quatsch", null);
  C.collectHide(e, "quatsch", true);
  const base = { k: K2, n: 2, kind: "cloud", q: Q1, max: 2, open: true, locked: false, ended: false };
  assert.deepEqual(C.collectMessage("student", spec, e, true, 0, 3, false), base, "ohne „für alle“: wie bisher, nie Einträge");
  assert.deepEqual(C.collectMessage("student", spec, e, true, 0, 3, true), { ...base, forAll: true, total: 3, items: [{ t: "Demokratie", c: 2 }, { t: "Freiheit", c: 1 }] }, "ohne den ausgeblendeten Begriff");
  assert.deepEqual(C.collectMessage("student", spec, null, true, 0, 0, true), { ...base, forAll: true, total: 0, items: [] }, "noch kein Eintrag");
  assert.deepEqual(C.collectMessage("beamer", spec, e, true, 0, 3, true), { ...base, total: 3, shown: true, forAll: true, items: [{ t: "Demokratie", c: 2 }, { t: "Freiheit", c: 1 }] });
  assert.deepEqual(C.collectMessage("beamer", spec, e, false, 0, 3), { ...base, total: 3, shown: false }, "unverändert ohne „für alle“");
  const tm = C.collectMessage("teacher", spec, e, true, 0, 3, true);
  assert.deepEqual([tm.forAll, tm.shown, tm.all, tm.items.length], [true, true, 4, 3], "die Lehrkraft weiter alle samt ausgeblendeten");
  assert.ok(!JSON.stringify(C.collectMessage("student", spec, e, true, 0, 3, true)).includes("quatsch") && !JSON.stringify(C.collectMessage("student", spec, e, true, 0, 3, true)).includes("key"),
    "keine Schlüssel und keine ausgeblendeten Einträge");
  // Textbündel: die neuesten, höchstens wie am Beamer
  const t = C.newCollect(K4, { n: 4, kind: "texts", q: Q2, max: 1 }, LESSON, 1);
  t.items = Array.from({ length: 250 }, (_, i) => ({ id: i.toString(16).padStart(8, "0"), t: "Text " + i, hidden: i === 249 }));
  const st = C.collectMessage("student", { k: K4, n: 4, kind: "texts", q: Q2, max: 1 }, t, true, 0, 0, true);
  assert.equal(st.items.length, C.COLLECT_LIMITS.beamerTexts); assert.equal(st.items.at(-1).t, "Text 248"); assert.equal(st.total, 249);
  // fremde Nachricht (Browser): forAll nur als true übernommen
  assert.equal(C.cleanCollectState({ ...base, forAll: true, items: [] }).forAll, true);
  assert.equal(C.cleanCollectState({ ...base, forAll: "ja" }).forAll, undefined);
  // Texte
  assert.equal(C.COLLECT_ALL_ON, "Einträge für alle sichtbar machen"); assert.equal(C.COLLECT_ALL_OFF, "Einträge auf den Schülergeräten verbergen");
  assert.equal(C.collectAllText(true), "Die Einträge sind jetzt für alle sichtbar – am Beamer und auf den Geräten der Schüler:innen; neue kommen live dazu, ausgeblendete erscheinen nirgends.");
  assert.ok(C.COLLECT_STUDENT.allNote.includes("Wer was geschickt hat, sieht niemand."));
});

test("Nachtrag 68 – Durable Object: „Einträge für alle sichtbar machen“ – Schüler:innen und Beamer bekommen die sichtbaren Einträge, jeder neue Eintrag wächst live; ausgeblendete nirgends; wieder verbergen", async () => {
  CLOCK = 1_800_000_900_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student"), b = await join(room, "beamer", BEAMER);
  const { routeStudentLiveState } = await import("../../worker/student.js");
  const slive = async () => (await routeStudentLiveState(sreq(c, "/api/student/lessons/" + LESSON + "/live"), LESSON)).json();
  await send(room, t, start({ slide: 2 }));
  await addAt(room, K2, "Demokratie", V1); await addAt(room, K2, "Freiheit", V2);
  assert.equal(s.last().collect.items, undefined, "vorher: keine Einträge bei den Schüler:innen");
  assert.equal((await slive()).live.collect.items, undefined, "… auch nicht über die Schnittstelle (Rückfall ohne WebSocket)");
  const ns = s.msgs().length;
  await send(room, t, { t: "collect", op: "all", on: true });
  assert.equal(s.msgs().length, ns + 1, "die Schüler:innen bekommen den Stand");
  assert.deepEqual(s.last().collect, { k: K2, n: 2, kind: "cloud", q: Q1, max: 2, open: true, locked: false, ended: false, forAll: true, total: 2, items: [{ t: "Demokratie", c: 1 }, { t: "Freiheit", c: 1 }] });
  assert.deepEqual([b.last().collect.shown, b.last().collect.forAll, b.last().collect.items.length], [true, true, 2], "auch am Beamer");
  assert.deepEqual((await slive()).live.collect.items, [{ t: "Demokratie", c: 1 }, { t: "Freiheit", c: 1 }], "über die Schnittstelle ebenso");
  // ein neuer Eintrag: live auch bei den Schüler:innen
  assert.deepEqual(await addAt(room, K2, "demokratie", V3), { ok: true, used: 1, max: 2, kind: "cloud" });
  assert.equal(s.msgs().length, ns + 2);
  assert.deepEqual(s.last().collect.items, [{ t: "Demokratie", c: 2 }, { t: "Freiheit", c: 1 }]);
  // ausblenden: verschwindet auch bei den Schüler:innen
  await send(room, t, { t: "collect", op: "hide", k: K2, item: "freiheit", on: true });
  assert.equal(s.msgs().length, ns + 3);
  assert.deepEqual(s.last().collect.items, [{ t: "Demokratie", c: 2 }]); assert.equal(s.last().collect.total, 2);
  assert.ok(!JSON.stringify(s.last()).includes("Freiheit"));
  // gesperrt: weiter sichtbar (nur keine neuen Einträge)
  await send(room, t, { t: "collect", op: "lock", on: true });
  assert.deepEqual([s.last().collect.locked, s.last().collect.forAll], [true, true]);
  await send(room, t, { t: "collect", op: "lock", on: false });
  // das Ergebnis steht erst nach dem Ende in den Daten der Sitzung
  assert.deepEqual((await sdata(c)).collects, []);
  // auf den Schülergeräten verbergen: am Beamer bleibt es; ein weiterer Eintrag erreicht die Schüler:innen nicht mehr
  await send(room, t, { t: "collect", op: "all", on: false });
  assert.equal(s.last().collect.items, undefined); assert.equal(s.last().collect.forAll, undefined);
  assert.deepEqual([b.last().collect.shown, b.last().collect.forAll, b.last().collect.items.length], [true, undefined, 1]);
  const ns2 = s.msgs().length;
  await addAt(room, K2, "Wahlen", V3);
  assert.equal(s.msgs().length, ns2, "verborgen: keine Nachricht je Eintrag");
  assert.equal(b.last().collect.items.length, 2);
  // wieder für alle; am Beamer ausblenden nimmt es zurück – alle bekommen den Stand
  await send(room, t, { t: "collect", op: "all", on: true });
  assert.equal(s.last().collect.items.length, 2);
  await send(room, t, { t: "collect", op: "show", on: false });
  assert.equal(s.last().collect.items, undefined); assert.equal(b.last().collect.items, undefined);
  // „Ergebnis löschen“ der laufenden Sammlung beendet „für alle“
  await send(room, t, { t: "collect", op: "all", on: true });
  await room.fetch(new Request("https://live/collect-reset?k=" + encodeURIComponent(K2) + "&lid=" + LESSON, { method: "POST" }));
  assert.deepEqual([(await room.state()).collectShown, (await room.state()).collectForAll], [null, null]);
  assert.equal(s.last().collect.items, undefined);
  // die nächste Folie beendet die Sammlung und „für alle“; das Ergebnis kommt wie bisher ganz unten
  await addAt(room, K2, "Gewaltenteilung", V1);
  await send(room, t, { t: "collect", op: "all", on: true });
  await send(room, t, { t: "goto", slide: 1 });
  assert.equal((await room.state()).collectForAll, null);
  assert.deepEqual((await sdata(c)).collects.map((x) => x.items), [[{ t: "Gewaltenteilung", c: 1 }]]);
  assert.ok(!JSON.stringify(s.msgs()).includes("pruefwert") && !JSON.stringify(s.msgs()).includes(DEV), "die Schüler:innen bekommen nie Prüfwerte oder Geräte");
});

test("Nachtrag 68 – Durable Object: Textbündel für alle sichtbar – wieder geöffnete Sammlung mit veröffentlichtem Ergebnis: Ausblenden erreicht die Schüler:innen live und unten", async () => {
  CLOCK = 1_800_000_950_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student");
  await send(room, t, start({ slide: 4 }));
  await addAt(room, K4, "Erster Text", V1, LESSON, "aaaa0001");
  await send(room, t, { t: "goto", slide: 1 });
  await send(room, t, { t: "goto", slide: 4 });
  await send(room, t, { t: "collect", op: "reopen" });
  await addAt(room, K4, "Zweiter Text", V2, LESSON, "aaaa0002");
  await send(room, t, { t: "collect", op: "all", on: true });
  assert.deepEqual(s.last().collect.items, [{ id: "aaaa0001", t: "Erster Text" }, { id: "aaaa0002", t: "Zweiter Text" }]);
  const ns = s.msgs().length;
  await send(room, t, { t: "collect", op: "hide", k: K4, item: "aaaa0001", on: true });
  assert.ok(s.msgs().length > ns);
  assert.deepEqual(s.last().collect.items, [{ id: "aaaa0002", t: "Zweiter Text" }], "live ohne den ausgeblendeten Text");
});
