// Paket 4.H7 C: Prüfwerte je Gerät werden 6 Stunden nach der letzten Eingabe gelöscht – die Anzeigen der Lehrkraft bleiben gleich
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";

const { ladeWorker } = await import("../../server/laufzeit/laufzeit.mjs");
const { erzeugeRaeume } = await import("../../server/laufzeit/raeume.mjs");
const { LiveRoom } = await ladeWorker("");
const PL = await import("../../public/wippe.js");

const H = 3600e3, K = "aaaaaaaaaaaaaaaa:2";
const alt = (t) => ({
  polls: { [K]: { k: K, n: 2, q: "Frage?", options: ["Ja", "Nein"], counts: [2, 0], firstAt: t, saved: true } },
  ["pv:" + K]: ["x".repeat(20), "y".repeat(20)],
  collects: { [K]: { k: K, n: 2, kind: "texts", q: "Was bleibt?", max: 2, openedAt: t, total: 2, saved: true, endedAt: 0,
    items: [{ id: "ffffffff", t: "zweiter" }, { id: "11111111", t: "erster" }] } },
  ["cv:" + K]: { ["x".repeat(20)]: 1, ["y".repeat(20)]: 1 },
  plenums: { [K]: { k: K, n: 2, q: "Frage?", phase: "rate", at: t, args: [{ id: "0000000a", side: "pro", t: "A" }, { id: "0000000b", side: "contra", t: "B" }] } },
  ["pr:" + K]: { ["x".repeat(20)]: { "0000000a": 3, "0000000b": -1 }, ["y".repeat(20)]: { "0000000a": 2 } },
});

test("Prüfwerte: erst nach 6 Stunden gelöscht (auch in alten Räumen ohne „lastAt“), Zahlen bleiben, Bewerten abgeschlossen, neu nur mit Ja", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  const T = Date.now(), ns = erzeugeRaeume({ Klasse: LiveRoom, env: {}, log: () => {} });
  t.after(() => ns.beenden());
  const id = ns.idFromName("raum"), raum = () => ns.get(id);
  await raum().fetch("https://live/beamer-gen");
  const put = ns.db.prepare("INSERT INTO werte(raum, schluessel, wert) VALUES(?, ?, ?)");
  const { serialize, deserialize } = await import("node:v8");
  for (const [k, v] of Object.entries(alt(T))) put.run(String(id), k, serialize(v));
  const lies = (k) => { const r = ns.db.prepare("SELECT wert FROM werte WHERE raum=? AND schluessel=?").get(String(id), k); return r && deserialize(r.wert); };
  const plenen = async () => (await (await raum().fetch("https://live/plenums")).json()).plenums[0];

  t.mock.timers.tick(6 * H - 1);
  await raum().fetch("https://live/pruefwerte", { method: "POST" });
  assert.ok(lies("pv:" + K) && lies("cv:" + K) && lies("pr:" + K), "eine laufende Runde bleibt");
  const vorher = { p: await plenen(), s: PL.plenumSums(lies("plenums")[K], lies("pr:" + K)) };

  t.mock.timers.tick(1);
  await raum().fetch("https://live/pruefwerte", { method: "POST" });
  for (const p of ["pv:", "cv:", "pr:"]) assert.equal(lies(p + K), undefined, p);
  const c = lies("collects")[K];
  assert.equal(c.devices, 2);
  assert.ok(c.endedAt > 0, "offene Sammlung beendet");
  assert.deepEqual(c.items.map((x) => x.t), ["erster", "zweiter"]);
  assert.deepEqual(await plenen(), vorher.p);
  const e = PL.cleanPlenumEntry(lies("plenums")[K]);
  assert.deepEqual(PL.plenumSums(e, {}), vorher.s);
  assert.deepEqual(PL.plenumRate(e, {}, "z".repeat(20), "0000000a", 1), { error: "done" });

  assert.deepEqual(PL.plenumCommand(e, {}, { op: "del", id: "0000000b" }), { changed: true });
  assert.deepEqual(Object.keys(PL.plenumSums(e, {}).sums), ["0000000a"]);
  assert.deepEqual(e.kept.sums, { "0000000a": { s: 5, c: 2 } }, "die Summe des entfernten Arguments geht mit");
  PL.plenumCommand(e, {}, { op: "phase", phase: "collect" });
  assert.deepEqual(PL.plenumCommand(e, {}, { op: "phase", phase: "rate" }), { changed: false }, "ohne Ja bleibt alles");
  assert.deepEqual(PL.plenumCommand(e, {}, { op: "phase", phase: "rate", fresh: true }), { changed: true });
  assert.equal(e.kept, undefined);
});

test("Plenum ohne Bewertung wird nie abgeschlossen; der stündliche Auftrag findet den Raum selbst", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  const ns = erzeugeRaeume({ Klasse: LiveRoom, env: {}, log: () => {} });
  t.after(() => ns.beenden());
  const id = ns.idFromName("leer");
  await ns.get(id).fetch("https://live/beamer-gen");
  const { serialize, deserialize } = await import("node:v8"), put = ns.db.prepare("INSERT INTO werte(raum, schluessel, wert) VALUES(?, ?, ?)");
  put.run(String(id), "plenums", serialize(alt(Date.now() - 7 * H).plenums));
  put.run(String(id), "pr:" + K, serialize({}));
  const worker = (await import("../../worker/index.js")).default;
  assert.equal(await worker.pruefwerte({ LIVE: ns }), 1);
  const lies = (k) => ns.db.prepare("SELECT wert FROM werte WHERE raum=? AND schluessel=?").get(String(id), k);
  assert.equal(lies("pr:" + K), undefined);
  assert.equal(deserialize(lies("plenums").wert)[K].kept, undefined);
});

test("Nach dem Abschluss: Ergebnis auch in „collect“ zeigbar; „neu bewerten“ blendet es aus", () => {
  const state = { k: K, n: 2, q: "F", phase: "collect", done: true, args: [{ id: "0000000a", side: "pro", t: "A" }], shown: false, res: [], voters: 1 };
  assert.equal(PL.applyPlenum(state, [{ op: "show", on: true }]).shown, true);
  assert.equal(PL.applyPlenum({ ...state, shown: true }, [{ op: "phase", phase: "rate", fresh: true }]).shown, false);
});
