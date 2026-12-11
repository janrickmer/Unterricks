// Auswahl-Logik des E2E-Schrittfilters (test/e2e/filter.mjs) und Abgleich der Schritt-Tabelle mit run.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { selectSteps, parseNur, listLines } from "../../test/e2e/filter.mjs";
import { SCHRITTE } from "../../test/e2e/schritte.mjs";

const S = [
  { name: "start", art: "basis", braucht: [] },
  { name: "a", art: "wählbar", braucht: [] },
  { name: "b", art: "wählbar", braucht: ["a"] },
  { name: "c", art: "wählbar", braucht: ["b"] },
  { name: "d", art: "wählbar", braucht: [] },
  { name: "e", art: "wählbar", braucht: "davor" },
];

test("leere Auswahl = alles", () => {
  assert.deepEqual(selectSteps(S, []), S.map((s) => s.name));
  assert.deepEqual(selectSteps(S), S.map((s) => s.name));
  assert.deepEqual(selectSteps(S, [""]), S.map((s) => s.name));
});

test("Grundlauf läuft immer, Reihenfolge bleibt wie in der Tabelle", () => {
  assert.deepEqual(selectSteps(S, ["d"]), ["start", "d"]);
  assert.deepEqual(selectSteps(S, ["d", "a"]), ["start", "a", "d"]);
});

test("braucht wird über mehrere Stufen aufgelöst", () => {
  assert.deepEqual(selectSteps(S, ["c"]), ["start", "a", "b", "c"]);
});

test("„davor“ nimmt alle wählbaren Schritte davor mit", () => {
  assert.deepEqual(selectSteps(S, ["e"]), ["start", "a", "b", "c", "d", "e"]);
});

test("mehrere Namen: Komma, mehrere Argumente, Leerraum", () => {
  assert.deepEqual(parseNur(["a, b", "c"]), ["a", "b", "c"]);
  assert.deepEqual(selectSteps(S, "a,d"), ["start", "a", "d"]);
});

test("unbekannter Name → Fehler mit den gültigen Namen", () => {
  assert.throws(() => selectSteps(S, ["x"]), (e) => /Unbekannter Schritt „x“/.test(e.message) && /start, a, b, c, d, e/.test(e.message));
});

test("doppelte Namen, unbekannte oder spätere Voraussetzungen sind Fehler", () => {
  assert.throws(() => selectSteps([...S, { name: "a", art: "wählbar", braucht: [] }], []), /nicht eindeutig/);
  assert.throws(() => selectSteps([{ name: "x", art: "wählbar", braucht: ["y"] }], ["x"]), /unbekannten Schritt/);
  assert.throws(() => selectSteps([{ name: "x", art: "wählbar", braucht: ["y"] }, { name: "y", art: "wählbar", braucht: [] }], ["x"]), /erst danach/);
});

test("listLines nennt Name, Art und braucht", () => {
  const l = listLines(S, { a: "Titel A" }).join("\n");
  assert.match(l, /^start\s+basis\s+braucht: –/);
  assert.match(l, /b\s+wählbar\s+braucht: a/);
  assert.match(l, /Titel A/);
});

test("Schritt-Tabelle von run.mjs: eindeutige Namen, jeder gate()-Name steht genau einmal darin, Reihenfolge wie im Quelltext", () => {
  const names = SCHRITTE.map((s) => s.name);
  assert.equal(new Set(names).size, names.length);
  const src = readFileSync(new URL("../e2e/run.mjs", import.meta.url), "utf8");
  const used = [...src.matchAll(/\bgate\("([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(used, names);
  for (const s of SCHRITTE.filter((x) => x.art !== "basis")) assert.match(src, new RegExp('if \\(await gate\\("' + s.name + '"'), s.name + " muss in einer if-Hülle stehen");
  assert.doesNotMatch(src, /\bstep\("/, "Schritte laufen über gate(), nicht über step()");
  // die Tabelle selbst ist als Auswahl gültig (Voraussetzungen existieren und stehen davor)
  assert.deepEqual(selectSteps(SCHRITTE, []), names);
  for (const n of names) selectSteps(SCHRITTE, [n]);
});
