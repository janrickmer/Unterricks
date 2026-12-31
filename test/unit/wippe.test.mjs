// Nachtrag 70 (07.12.2026): Argumentationswippe und Plenums-Argumente – reine Funktionen (public/wippe.js): Folien erkennen, Listen der Präsentation, freigeschaltete
// Wippen, Wippe auf dem Gerät, Geometrie (Zonen, Größe, Neigung, Textanpassung), Plenum (Befehle, Bewertungen, Summen, Nachrichten, Gruppenergebnis), Prompt.
// Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import * as W from "../../public/wippe.js";

const Q = "Ist das Bundesverfassungsgericht zu mächtig?", TASK = "Sammle Argumente und gewichte sie auf deiner Wippe.";
const FID = "0123456789abcdef";

test("Marke: Wippe mit Frage und Aufgabe, Plenum mit Frage – auch gesperrt, mit Gedankenstrich, ohne Doppelpunkt", () => {
  assert.deepEqual(W.parseWippeMark("Unterricks-Argumentationswippe: " + Q + " | " + TASK), { kind: "wippe", q: Q, task: TASK, given: true });
  assert.deepEqual(W.parseWippeMark("Unterricks-Plenums-Argumente: " + Q), { kind: "plenum", q: Q, given: false });
  assert.equal(W.parseWippeMark("U n t e r r i c k s – Argumentations-Wippe „" + Q + "“").q, Q);
  assert.equal(W.parseWippeMark("Unterricks Plenums Argumente " + Q).kind, "plenum");
  assert.equal(W.parseWippeMark("Unterricks-Argumentationswippe:"), null);   // ohne Frage
  assert.equal(W.parseWippeMark("Argumentationswippe: " + Q), null);         // ohne „Unterricks“
  // eine andere unsichtbare Zeile dahinter gehört nicht dazu
  assert.deepEqual(W.parseWippeMark("Unterricks-Argumentationswippe: " + Q + " | " + TASK + " Unterricks-Phase: 3"), { kind: "wippe", q: Q, task: TASK, given: true });
  // ohne Aufgabe: Vorgabe beim Anzeigen
  const s = W.parseWippeMark("Unterricks-Argumentationswippe: " + Q);
  assert.equal(s.task, ""); assert.equal(W.wippeTaskOf(s), W.WIPPE_TASK_DEFAULT);
  // die Zeile, wie sie der Prompt beschreibt, wird wieder erkannt
  for (const x of [{ kind: "wippe", q: Q, task: TASK }, { kind: "plenum", q: Q }]) {
    const { given, ...y } = W.parseWippeMark(W.wippeMarkLine(x));
    assert.deepEqual(y, x);
  }
});

test("wippeMarkOf: Textstücke, umbrochene Zeile, Vorrang der Zeile mit Aufgabe", () => {
  assert.deepEqual(W.wippeMarkOf(["Ist das BVerfG zu mächtig?", "Unterricks-Argumentationswippe: " + Q + " |", TASK]), { kind: "wippe", q: Q, task: TASK });
  assert.deepEqual(W.wippeMarkOf([{ text: "Plenums-Argumente" }], [{ str: "Unterricks-Plenums-Argumente: " + Q }]), { kind: "plenum", q: Q });
  assert.deepEqual(W.wippeMarkOf(["Unterricks-Argumentationswippe: " + Q, "Unterricks-Phase: 2"]), { kind: "wippe", q: Q, task: "" });
  assert.equal(W.wippeMarkOf(["Nur eine Folie", "ohne Marke"]), null);
  assert.equal(W.wippeMarkOf(null), null);
});

test("Folienlisten: prüfen, pdf/hand, Vorrang anderer Folien, Wippe ohne Plenum", () => {
  const raw = [{ n: 4, kind: "plenum", q: Q }, { n: 3, kind: "wippe", q: Q, task: TASK }, { n: 3, kind: "plenum", q: "doppelt" }, { n: 99, kind: "wippe", q: "x" }, { n: 5, kind: "quiz", q: "x" }];
  assert.deepEqual(W.cleanWippeSlides(raw, 10), [{ n: 3, kind: "wippe", q: Q, task: TASK }, { n: 4, kind: "plenum", q: Q }]);
  assert.equal(W.cleanWippeSlides(raw, 10, true), undefined);
  assert.deepEqual(W.cleanWippeSlides([], 10, true), []);
  assert.deepEqual(W.cleanWippeSlides([{ n: 2, kind: "wippe", q: "  viel   Leerraum ", task: "" }], 10, true), [{ n: 2, kind: "wippe", q: "viel Leerraum", task: "" }]);
  assert.equal(W.cleanWippeSlides([{ n: 2, kind: "wippe", q: "Frage", task: "x".repeat(401) }], 10, true), undefined);
  assert.equal(W.cleanWippeSlides([{ n: 2, kind: "wippe", q: "x".repeat(241), task: "" }], 10, true), undefined);
  const store = W.wippeSlidesStore({ pdf: [{ n: 3, kind: "wippe", q: Q, task: TASK }], hand: null });
  const d = W.wippeSlidesData(store, 10);
  assert.deepEqual(d, { pdf: [{ n: 3, kind: "wippe", q: Q, task: TASK }], hand: null });
  assert.deepEqual(W.wippeSlidesOf({ wippes: d }), d.pdf);
  assert.deepEqual(W.wippeSlidesOf({ wippes: { pdf: d.pdf, hand: [] } }), []);   // bewusst keine
  assert.equal(W.wippeSlidesStore({ pdf: null, hand: null }), null);
  assert.deepEqual(W.wippeSlidesData("kaputt", 10), { pdf: null, hand: null });
  assert.deepEqual(W.withoutOtherSlides([{ n: 1 }, { n: 2 }, { n: 3 }], [{ n: 2 }], [{ n: 3 }]), [{ n: 1 }]);
  assert.deepEqual(W.wippesWithoutPlenum([{ n: 2, kind: "wippe" }, { n: 3, kind: "plenum" }, { n: 5, kind: "wippe" }, { n: 7, kind: "wippe" }, { n: 9, kind: "plenum" }]), [5]);
  assert.deepEqual(W.wippesWithoutPlenum([{ n: 2, kind: "wippe" }]), [2]);
});

test("freigeschaltete Wippen (D1): eintragen, angleichen, je Frage einmal für die Schüler:innen, Präsentation entfernen", () => {
  let raw = W.unlockedPut(null, { k: FID + ":3", n: 3, q: Q, task: TASK }, 100);
  assert.equal(W.unlockedPut(raw, { k: FID + ":3", n: 3, q: Q, task: TASK }, 200), undefined);   // schon so
  raw = W.unlockedPut(raw, { k: FID + ":3", n: 3, q: Q, task: "Neue Aufgabe" }, 200);
  assert.deepEqual(W.unlockedData(raw), [{ k: FID + ":3", n: 3, q: Q, task: "Neue Aufgabe", at: 100 }]);
  raw = W.unlockedPut(raw, { k: "fedcba9876543210:8", n: 8, q: Q.toUpperCase(), task: "" }, 300);   // neue Präsentation, gleiche Frage
  const st = W.unlockedForStudents(raw);
  assert.equal(st.length, 1); assert.equal(st[0].n, 8); assert.deepEqual(Object.keys(st[0]).sort(), ["at", "n", "q", "task"]);
  assert.equal(W.unlockedPut(raw, { k: "kaputt", n: 1, q: Q }, 1), undefined);
  raw = W.unlockedDrop(raw, FID);
  assert.equal(W.unlockedData(raw).length, 1);
  assert.equal(W.unlockedDrop(raw, FID), undefined);
  assert.equal(W.unlockedDrop(raw, "fedcba9876543210"), null);
  // höchstens 40 gemerkt
  let r2 = null;
  for (let i = 1; i <= 45; i++) r2 = W.unlockedPut(r2, { k: FID + ":" + i, n: i, q: "Frage " + i, task: "" }, i);
  assert.equal(W.unlockedData(r2).length, 40);
  assert.equal(W.unlockedData(r2)[0].n, 6);
});

test("Wippe auf dem Gerät: freischalten, Argumente hinzufügen/ändern/entfernen, zuklappen – nichts geht verloren", () => {
  let { data, added } = W.localUnlock(null, { n: 3, q: Q, task: TASK }, 1000);
  assert.equal(added, true);
  const id = W.questionKey(Q);
  assert.equal(data.list[0].id, id);
  // dieselbe Frage (andere Schreibweise) aus einer neuen Präsentation: keine zweite Wippe, Folie angeglichen
  const again = W.localUnlock(data, { n: 5, q: "  " + Q.toUpperCase(), task: TASK }, 2000);
  assert.equal(again.added, false); assert.equal(again.data.list.length, 1); assert.equal(again.data.list[0].n, 5);
  let r = W.localArg(data, id, "add", { id: "aaaaaaaa", t: "  Schützt   die Grundrechte  ", w: 3 });
  assert.deepEqual(r.data.list[0].items, [{ id: "aaaaaaaa", t: "Schützt die Grundrechte", w: 3 }]);
  data = r.data;
  assert.equal(W.localArg(data, id, "add", { id: "bbbbbbbb", t: "", w: 1 }).error, "empty");
  assert.equal(W.localArg(data, id, "add", { id: "bbbbbbbb", t: "Text", w: 0 }).error, "weight");
  assert.equal(W.localArg(data, id, "add", { id: "bbbbbbbb", t: "x".repeat(301), w: 1 }).error, "too_long");
  assert.equal(W.localArg(data, id, "add", { id: "aaaaaaaa", t: "doppelt", w: 1 }).error, "gone");
  data = W.localArg(data, id, "add", { id: "bbbbbbbb", t: "Nicht gewählt", w: -2 }).data;
  data = W.localArg(data, id, "edit", { id: "bbbbbbbb", t: "Richter:innen nicht gewählt", w: -1 }).data;
  assert.deepEqual(data.list[0].items[1], { id: "bbbbbbbb", t: "Richter:innen nicht gewählt", w: -1 });
  data = W.localArg(data, id, "fold", { closed: true }).data;
  assert.equal(data.list[0].closed, true);
  data = W.localArg(data, id, "fold", { closed: false }).data;
  assert.equal(data.list[0].closed, undefined);
  data = W.localArg(data, id, "del", { id: "aaaaaaaa" }).data;
  assert.equal(data.list[0].items.length, 1);
  assert.equal(W.localArg(data, "unbekannt", "add", { id: "cccccccc", t: "x", w: 1 }).error, "gone");
  // über JSON hin und zurück unverändert; Kaputtes fällt still weg
  assert.deepEqual(W.cleanLocalWippes(JSON.stringify(data)), data);
  const broken = { v: 1, list: [{ q: Q, items: [{ id: "x", t: "a", w: 1 }, { id: "dddddddd", t: "b", w: 4 }, { id: "eeeeeeee", t: "ok", w: -3 }] }, { q: "" }, "kaputt"] };
  assert.deepEqual(W.cleanLocalWippes(broken).list[0].items, [{ id: "eeeeeeee", t: "ok", w: -3 }]);
  assert.deepEqual(W.cleanLocalWippes("{kaputt"), { v: 1, list: [] });
});

test("Geometrie: Zonen außen ±3 bis innen ±1, Größe ±3 = dreimal ±1, Stapel, drei Neigungen (Gewicht = Summe)", () => {
  const L = W.wippeLayout([{ id: "a", t: "A", w: 3 }, { id: "b", t: "B", w: 1 }, { id: "c", t: "C", w: -1 }, { id: "d", t: "D", w: -3 }, { id: "e", t: "E", w: 3 }]);
  const by = Object.fromEntries(L.blocks.map((b) => [b.id, b]));
  assert.ok(by.a.x < by.b.x && by.b.x < L.pivot.x && L.pivot.x < by.c.x && by.c.x < by.d.x);   // +3 außen links, −3 außen rechts
  assert.equal(by.a.height, 3 * by.b.height); assert.equal(by.d.height, 3 * by.c.height); assert.equal(by.b.height, by.c.height);
  assert.equal(by.a.width, by.b.width);
  assert.equal(by.e.x, by.a.x); assert.ok(by.e.y < by.a.y);   // gestapelt nach oben
  assert.equal(L.tilt, "pro"); assert.equal(L.sum, 3); assert.ok(L.angle < 0);
  // +3 gegen −2 und −1: ausgeglichen (Beispiel der Lehrkraft)
  assert.equal(W.wippeTilt([{ w: 3 }, { w: -2 }, { w: -1 }]), "even");
  assert.equal(W.wippeLayout([{ id: "a", t: "x", w: 3 }, { id: "b", t: "y", w: -2 }, { id: "c", t: "z", w: -1 }]).angle, 0);
  assert.equal(W.wippeTilt([{ w: 1 }, { w: -2 }]), "contra");
  assert.equal(W.wippeLayout([]).tilt, "even");
  // jeder Baustein liegt über dem Balken und in der Zeichenfläche
  for (const b of L.blocks) { assert.ok(b.y + b.height <= L.beamY); assert.ok(b.y >= 0); assert.ok(b.x >= 0 && b.x + b.width <= L.width); }
  assert.equal(W.tiltText("pro", 3), "Die Wippe neigt sich zur Pro-Seite (Überhang +3).");
  assert.equal(W.tiltText("contra", -2), "Die Wippe neigt sich zur Contra-Seite (Überhang −2).");
  assert.equal(W.tiltText("even", 0), "Die Wippe ist ausgeglichen.");
});

test("Text im Baustein: der ganze Text passt – mehr Text, kleinere Schrift", () => {
  const G = W.WIPPE_GEO, short = W.wippeLayout([{ id: "a", t: "Kurz", w: 1 }]).blocks[0], long = W.wippeLayout([{ id: "a", t: "Ein sehr langes Argument ".repeat(10).trim(), w: 1 }]).blocks[0];
  assert.ok(long.size < short.size);
  for (const b of [short, long]) {
    assert.equal(b.lines.join(" ").replace(/\s+/g, ""), b.t.replace(/\s+/g, ""));   // kein Wort fehlt
    assert.ok(b.lines.length * b.size * G.LINE <= b.height - 2 * G.PAD + 1e-9 || b.size === G.FONT_MIN);
    for (const l of b.lines) assert.ok(W.approxMeasure(l, b.size) <= b.width - 2 * G.PAD + 1e-9);
  }
  // ein überlanges Wort wird hart getrennt
  const lines = W.wrapText("Donaudampfschifffahrtsgesellschaftskapitän", 20, 100);
  assert.ok(lines.length > 1); assert.equal(lines.join(""), "Donaudampfschifffahrtsgesellschaftskapitän");
  // 300 Zeichen auf ±1 passen noch (kleinste Schrift)
  const max = W.wippeLayout([{ id: "a", t: "Wort ".repeat(60).trim(), w: -1 }]).blocks[0];
  assert.ok(max.lines.length * max.size * G.LINE <= max.height - 2 * G.PAD + 1e-9);
});

test("Dateiname des Bildes: nur ASCII", () => {
  assert.equal(W.wippeFileName(Q), "Argumentationswippe-Ist-das-Bundesverfassungsgericht-zu-machtig.png");
  assert.equal(W.wippeFileName("Größe & Maß?"), "Argumentationswippe-Grosse-Mass.png");
  assert.equal(W.wippeFileName(""), "Argumentationswippe.png");
});

test("Plenum: Befehle der Lehrkraft, Bewertungen nur passende Seite, Summen, Nachricht je Rolle", () => {
  const spec = { k: FID + ":4", n: 4, q: Q };
  const e = W.newPlenum(spec.k, spec, "l1", 1), votes = {};
  assert.deepEqual(W.plenumCommand(e, votes, { op: "add", side: "pro", text: " Schützt  Minderheiten ", id: "11111111" }), { changed: true });
  W.plenumCommand(e, votes, { op: "add", side: "contra", text: "Nicht gewählt", id: "22222222" });
  W.plenumCommand(e, votes, { op: "add", side: "pro", text: "Kontrolliert die Regierung", id: "33333333" });
  assert.equal(W.plenumCommand(e, votes, { op: "add", side: "mitte", text: "x", id: "44444444" }).error, "bad");
  assert.equal(W.plenumCommand(e, votes, { op: "add", side: "pro", text: "", id: "44444444" }).error, "empty");
  assert.equal(W.plenumCommand(e, votes, { op: "add", side: "pro", text: "x", id: "11111111" }).error, "bad");
  assert.equal(e.args[0].t, "Schützt Minderheiten");
  // vor der Freigabe: keine Bewertung
  assert.equal(W.plenumRate(e, votes, "v1", "11111111", 3).error, "closed");
  W.plenumCommand(e, votes, { op: "phase", phase: "rate" });
  assert.deepEqual(W.plenumRate(e, votes, "v1", "11111111", 3), { ok: true, changed: true });
  assert.equal(W.plenumRate(e, votes, "v1", "11111111", -1).error, "weight");   // Pro nur +1…+3
  assert.equal(W.plenumRate(e, votes, "v1", "22222222", 2).error, "weight");    // Contra nur −1…−3
  W.plenumRate(e, votes, "v1", "22222222", -2);
  W.plenumRate(e, votes, "v2", "11111111", 1);
  W.plenumRate(e, votes, "v2", "11111111", 2);   // geändert
  W.plenumRate(e, votes, "v2", "33333333", 3);
  assert.deepEqual(W.plenumRate(e, votes, "v2", "33333333", 3), { ok: true, changed: false });
  assert.equal(W.plenumRate(e, votes, "v2", "99999999", 1).error, "gone");
  let s = W.plenumSums(e, votes);
  assert.deepEqual(s, { sums: { 11111111: { s: 5, c: 2 }, 22222222: { s: -2, c: 1 }, 33333333: { s: 3, c: 1 } }, voters: 2 });
  // zurücknehmen
  W.plenumRate(e, votes, "v2", "33333333", 0);
  assert.equal(W.plenumSums(e, votes).sums["33333333"].c, 0);
  // Seitenwechsel bzw. Entfernen: die Bewertungen dieses Arguments fallen weg
  W.plenumCommand(e, votes, { op: "edit", id: "11111111", text: "Schützt Minderheiten", side: "contra" });
  assert.equal(W.plenumSums(e, votes).sums["11111111"].c, 0);
  assert.equal(votes.v1["11111111"], undefined);
  W.plenumCommand(e, votes, { op: "del", id: "22222222" });
  assert.equal(votes.v1, undefined);   // Gerät ohne Bewertung
  assert.equal(W.plenumCommand(e, votes, { op: "del", id: "22222222" }).error, "gone");
  // Nachrichten: Summen die Lehrkraft immer, Schüler:innen und Beamer nur sichtbar
  W.plenumRate(e, votes, "v3", "33333333", 2);
  s = W.plenumSums(e, votes);
  const forStudent = W.plenumMessage("student", spec, e, s, false), forTeacher = W.plenumMessage("teacher", spec, e, s, false);
  assert.equal(forStudent.res, undefined); assert.equal(forStudent.args.length, 2); assert.equal(forStudent.phase, "rate");
  assert.deepEqual(forTeacher.res, [{ id: "11111111", s: 0, c: 0 }, { id: "33333333", s: 2, c: 1 }]); assert.equal(forTeacher.voters, 1);
  assert.deepEqual(W.plenumMessage("beamer", spec, e, s, true).res, forTeacher.res);
  assert.equal(JSON.stringify(W.plenumMessage("teacher", spec, e, s, true)).includes("v3"), false);   // nie Prüfwerte
  // geprüft im Browser
  assert.deepEqual(W.cleanPlenumState(forTeacher), { ...forTeacher });
  assert.equal(W.cleanPlenumState({ ...forTeacher, res: [{ id: "33333333", s: 9, c: 1 }] }).res.length, 0);
  assert.equal(W.cleanPlenumState({ k: "x" }), null);
  // leeren
  W.plenumCommand(e, votes, { op: "clear" });
  assert.deepEqual([e.args.length, e.phase, Object.keys(votes).length], [0, "collect", 0]);
  // über JSON (Speicher) hin und zurück
  assert.deepEqual(W.cleanPlenumEntry(JSON.parse(JSON.stringify(e))), e);
});

test("Gruppenergebnis: je Seite nach Punkten, das stärkste am größten, Größe relativ, Punkte-Text", () => {
  const st = { args: [{ id: "a", side: "pro", t: "A" }, { id: "b", side: "pro", t: "B" }, { id: "c", side: "contra", t: "C" }, { id: "d", side: "contra", t: "D" }, { id: "e", side: "pro", t: "E" }],
    res: [{ id: "a", s: 4, c: 2 }, { id: "b", s: 8, c: 3 }, { id: "c", s: -3, c: 1 }, { id: "d", s: 0, c: 0 }, { id: "e", s: 0, c: 0 }] };
  const r = W.plenumResult(st);
  assert.deepEqual(r.pro.map((x) => x.id), ["b", "a", "e"]);
  assert.deepEqual(r.contra.map((x) => x.id), ["c", "d"]);
  assert.equal(r.pro[0].size, 2.6); assert.equal(r.pro[0].top, true); assert.equal(r.pro[1].size, 1.8); assert.equal(r.pro[2].size, 1);
  assert.equal(r.contra[0].size, 2.6); assert.equal(r.contra[0].top, true); assert.equal(r.contra[1].top, false);
  assert.deepEqual(W.plenumResult({ args: [{ id: "a", side: "pro", t: "A" }] }).pro[0].size, 1);
  assert.equal(W.pointsText(8, 3), "+8 Gewichtungspunkte · 3 Bewertungen");
  assert.equal(W.pointsText(-1, 1), "−1 Gewichtungspunkt · 1 Bewertung");
  assert.equal(W.pointsText(0, 0), "0 Gewichtungspunkte · 0 Bewertungen");
});

test("Prompt und Planung: nur mit iPads, Marken wie erkannt, keine externe Seite", () => {
  assert.equal(W.wippePromptSection({ analog: true }), "");
  assert.equal(W.wippePlanningRule({ analog: true }), null);
  const p = W.wippePromptSection();
  assert.match(p, /## Argumentationswippe und Plenums-Argumente/);
  const lines = p.split("\n").flatMap((l) => l.split(/z\. B\.: /).slice(1));
  assert.equal(lines.length, 2);
  assert.equal(W.parseWippeMark(lines[0]).kind, "wippe");
  assert.equal(W.parseWippeMark(lines[1]).kind, "plenum");
  assert.doesNotMatch(p + W.wippePlanningRule(), /argumentationswippe\.de/);
  assert.match(W.wippePlanningRule(), /auf der Argumentationswippe in der Live-Präsentation festhalten/);
});

test("applyPlenum: Stand des Servers plus unquittierte Befehle – schon Angewendetes ändert nichts, der Stand bleibt unverändert (Paket 4.H4 A)", () => {
  const st = { k: "0123456789abcdef:3", n: 3, q: "Frage?", phase: "rate", shown: false, args: [{ id: "11111111", side: "pro", t: "Alt" }], res: [{ id: "11111111", s: 4, c: 2 }], voters: 2 };
  const add = { op: "add", side: "contra", text: "Neu", id: "22222222" };
  const out = W.applyPlenum(st, [add, add, { op: "edit", id: "11111111", text: "Geändert" }, { op: "show", on: true }]);
  assert.deepEqual(out.args.map((a) => a.t), ["Geändert", "Neu"]);
  assert.deepEqual(out.res, [{ id: "11111111", s: 4, c: 2 }, { id: "22222222", s: 0, c: 0 }]);
  assert.equal(out.shown, true);
  assert.equal(st.args[0].t, "Alt");
  const leer = W.applyPlenum(out, [{ op: "clear" }, { op: "del", id: "11111111" }]);
  assert.deepEqual([leer.args, leer.res, leer.voters, leer.phase, leer.shown], [[], [], 0, "collect", false]);
});

test("showSpots: direkt vor der Plenums-Folie derselben Frage, sonst nach der Wippe; ein Plenum davor zählt nicht (Paket 4.H4 D)", () => {
  const s = (xs) => [...W.showSpots(xs)];
  assert.deepEqual(s([{ n: 2, kind: "wippe", q: "A?" }, { n: 5, kind: "plenum", q: "a?" }]), [[4, "A?"]]);
  assert.deepEqual(s([{ n: 2, kind: "wippe", q: "A?" }, { n: 6, kind: "wippe", q: "B?" }]), [[2, "A?"], [6, "B?"]]);
  assert.deepEqual(s([{ n: 2, kind: "plenum", q: "A?" }, { n: 4, kind: "wippe", q: "A?" }]), [[4, "A?"]]);
});
