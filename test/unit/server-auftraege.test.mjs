// Auftragsliste der Laufzeit (Paket 1.H4 C): nachts nur im Nachtfenster, höchstens drei Versuche, ein Auftrag zur Zeit, übersteht den Neustart.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { erzeugeAuftraege, imNachtfenster, VERSUCHE, PAUSE_MS } from "../../server/laufzeit/auftraege.mjs";

const stumm = () => {};
const tag = (h, m = 0, d = 14) => Date.UTC(2026, 11, d, h - 1, m);   // Dezember: deutsche Ortszeit = UTC + 1

test("Nachtfenster: 01:00–05:00 deutsche Ortszeit, unabhängig von der Zeitzone des Prozesses", () => {
  assert.equal(imNachtfenster(tag(0, 59)), false);
  assert.equal(imNachtfenster(tag(1, 0)), true);
  assert.equal(imNachtfenster(tag(4, 59)), true);
  assert.equal(imNachtfenster(tag(5, 0)), false);
  assert.equal(imNachtfenster(Date.UTC(2026, 6, 14, 23, 30)), true, "Sommerzeit: 23:30 UTC = 01:30 Uhr");
});

test("Auftrag „nachts“ läuft nicht vor dem Nachtfenster, „sofort“ sofort; nie zwei zugleich", async () => {
  const db = new DatabaseSync(":memory:"), ran = [];
  let nun = tag(22, 0), frei;
  const sperre = new Promise((ok) => { frei = ok; });
  const a = erzeugeAuftraege({ db, log: stumm, starten: false, jetzt: () => nun, arten: {
    n: { wann: "nachts", lauf: async () => { ran.push("n"); } },
    s: { wann: "sofort", lauf: async () => { ran.push("s"); await sperre; } } } });
  a.einreihen("n"); a.einreihen("s");
  const lauf = a.pruefe();
  assert.equal(a.laeuft, true);
  assert.equal(await a.pruefe(), null, "während ein Auftrag läuft, startet keiner");
  frei(); assert.deepEqual(await lauf, { art: "s", ergebnis: "fertig" });
  assert.equal(await a.pruefe(), null, "abends: „nachts“ wartet");
  nun = tag(0, 30); assert.equal(await a.pruefe(), null);
  nun = tag(1, 5); assert.deepEqual(await a.pruefe(), { art: "n", ergebnis: "fertig" });
  assert.deepEqual(ran, ["s", "n"]);
});

test("gescheiterter Auftrag: höchstens dreimal versucht, mit Pause, blockiert die Liste nicht; nur die Fehlerklasse wird gespeichert", async () => {
  const db = new DatabaseSync(":memory:"), logs = [];
  let nun = tag(12, 0), ok = 0;
  const a = erzeugeAuftraege({ db, log: (...x) => logs.push(x.join(" ")), starten: false, jetzt: () => nun, arten: {
    kaputt: { wann: "sofort", lauf: async () => { throw Object.assign(new Error("Inhalt: Max Mustermann"), { code: "E_DRUCK" }); } },
    gut: { wann: "sofort", lauf: async () => { ok++; } } } });
  a.einreihen("kaputt"); a.einreihen("gut");
  assert.deepEqual(await a.pruefe(), { art: "kaputt", ergebnis: "nochmal" });
  assert.deepEqual(await a.pruefe(), { art: "gut", ergebnis: "fertig" }, "der zweite Auftrag wartet nicht auf die Pause des ersten");
  assert.equal(await a.pruefe(), null, "Pause läuft");
  nun += PAUSE_MS.sofort; assert.deepEqual(await a.pruefe(), { art: "kaputt", ergebnis: "nochmal" });
  nun += PAUSE_MS.sofort; assert.deepEqual(await a.pruefe(), { art: "kaputt", ergebnis: "fehler" });
  nun += 10 * PAUSE_MS.nachts; assert.equal(await a.pruefe(), null, "nach VERSUCHE Versuchen nie wieder");
  const z = a.liste().find((r) => r.art === "kaputt");
  assert.equal(z.zustand, "fehler"); assert.equal(z.versuche, VERSUCHE); assert.equal(z.fehlerklasse, "E_DRUCK");
  assert.ok(!logs.join("\n").includes("Mustermann") && !JSON.stringify(a.liste()).includes("Mustermann"), "keine Inhalte im Protokoll und in der Liste");
  assert.equal(ok, 1);
});

test("Neustart: offene Aufträge sind noch da; ein beim Absturz laufender zählt als Versuch und kommt wieder dran", async () => {
  const d = mkdtempSync(join(tmpdir(), "auftraege-")), pfad = join(d, "r.sqlite"), ran = [];
  try {
    let db = new DatabaseSync(pfad);
    let nun = tag(12, 0);
    const arten = { x: { wann: "sofort", lauf: async () => { ran.push("x"); } }, y: { wann: "nachts", lauf: async () => { ran.push("y"); } } };
    let a = erzeugeAuftraege({ db, log: stumm, starten: false, jetzt: () => nun, arten });
    a.einreihen("x"); a.einreihen("y");
    // Absturz mitten im Lauf von x: Zustand „laeuft“ von Hand setzen
    db.prepare("UPDATE auftraege SET zustand='laeuft', versuche=1 WHERE art='x'").run();
    db.close();
    db = new DatabaseSync(pfad);
    a = erzeugeAuftraege({ db, log: stumm, starten: false, jetzt: () => nun, arten });
    const l = a.liste();
    assert.deepEqual(l.map((r) => [r.art, r.zustand, r.versuche]).sort(), [["x", "offen", 1], ["y", "offen", 0]]);
    assert.deepEqual(await a.pruefe(), { art: "x", ergebnis: "fertig" });
    assert.equal(a.liste().find((r) => r.art === "x").versuche, 2);
    // war es der letzte Versuch, ist der Auftrag nach dem Absturz erledigt („fehler“)
    db.prepare("UPDATE auftraege SET zustand='laeuft', versuche=? WHERE art='y'").run(VERSUCHE);
    db.close(); db = new DatabaseSync(pfad);
    a = erzeugeAuftraege({ db, log: stumm, starten: false, jetzt: () => nun, arten });
    assert.equal(a.liste().find((r) => r.art === "y").zustand, "fehler");
    db.close();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Arten, die sich selbst einreihen: alleMs (nur wenn keiner offen ist) und taeglich (einer je Ortstag)", async () => {
  const db = new DatabaseSync(":memory:"), ran = [];
  let nun = tag(1, 10);
  const a = erzeugeAuftraege({ db, log: stumm, starten: false, jetzt: () => nun, arten: {
    nacht: { wann: "nachts", taeglich: true, lauf: async () => { ran.push("nacht"); } },
    druck: { wann: "sofort", alleMs: 180e3, lauf: async () => { ran.push("druck"); } } } });
  assert.deepEqual(await a.pruefe(), { art: "nacht", ergebnis: "fertig" });
  assert.deepEqual(await a.pruefe(), { art: "druck", ergebnis: "fertig" });
  assert.equal(await a.pruefe(), null);
  nun += 60e3; assert.equal(await a.pruefe(), null, "alleMs noch nicht um");
  nun += 200e3; assert.deepEqual(await a.pruefe(), { art: "druck", ergebnis: "fertig" });
  assert.equal(ran.filter((x) => x === "nacht").length, 1, "höchstens einmal je Nacht, auch nach einem Neustart im Fenster");
  nun = tag(1, 20, 15); assert.deepEqual(await a.pruefe(), { art: "nacht", ergebnis: "fertig" }, "nächster Tag, nächster Lauf");
  assert.throws(() => a.einreihen("gibtsnicht"), /Unbekannte Auftragsart/);
});

test("beenden wartet auf den laufenden Auftrag", async () => {
  const db = new DatabaseSync(":memory:");
  let frei; const w = new Promise((ok) => { frei = ok; });
  const a = erzeugeAuftraege({ db, log: stumm, starten: false, arten: { s: { wann: "sofort", lauf: () => w } } });
  a.einreihen("s"); const l = a.pruefe();
  const b = a.beenden(2000); frei(); assert.equal(await b, true); await l;
  assert.equal(await a.pruefe(), null, "nach dem Beenden startet nichts mehr");
});

test("ein hängender Auftrag blockiert die Liste nicht: Zeitgrenze je Auftrag, danach gilt er als gescheitert (Klasse „Zeitgrenze“)", async () => {
  const db = new DatabaseSync(":memory:");
  const a = erzeugeAuftraege({ db, log: stumm, starten: false, grenzeMs: 30, arten: { haengt: { wann: "sofort", lauf: () => new Promise(() => {}) }, gut: { wann: "sofort", lauf: async () => {} } } });
  a.einreihen("haengt"); a.einreihen("gut");
  assert.deepEqual(await a.pruefe(), { art: "haengt", ergebnis: "nochmal" });
  assert.deepEqual(await a.pruefe(), { art: "gut", ergebnis: "fertig" });
  assert.equal(a.liste().find((r) => r.art === "haengt").fehlerklasse, "Zeitgrenze");
});
