// Sicherung (Paket 1.H6): Format und Verschlüsselung, Download aus der Instanz (ganz, nur Neues, Abbruch, Datenstrom), Wiederherstellung einer
// Kette, nächtliche Sicherung (Stimmigkeit beim Schreiben, Aufbewahrung, Probe mit beschädigtem Stand). Alles gegen Wegwerf-Verzeichnisse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, createWriteStream, writeFileSync, readFileSync, existsSync, readdirSync, mkdirSync, statSync, openSync, writeSync, closeSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { spawn, spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { erzeugeSchluessel, leseSchluessel, verschluessele, entschluessele, schreibeArchiv, leseArchiv, pruefeName, fingerabdruck, SicherungsFehler } from "../../server/sicherung/format.mjs";
import { erzeugeSicherung } from "../../server/sicherung/instanz.mjs";
import { stelleKetteWieder, zaehle, ordneKette } from "../../server/sicherung/wiederherstellen.mjs";
import { sichere, aufbewahren, behalten, staende, probe } from "../../server/sicherung/nacht.mjs";
import { oeffneDateien } from "../../server/laufzeit/dateien.mjs";
import { nachtlauf } from "../../server/sicherung/lauf.mjs";
import { pfade } from "../../server/system/pfade.mjs";
import { createRequire, syncBuiltinESMExports } from "node:module";

const wegwerf = () => mkdtempSync(join(tmpdir(), "uk-sich-"));
const sammle = async (it) => { const t = []; for await (const b of it) t.push(Buffer.from(b)); return Buffer.concat(t); };
async function* aus(buf) { for (let i = 0; i < buf.length; i += 7777) yield buf.subarray(i, i + 7777); }
const fehlerCode = async (p) => { try { await p; } catch (e) { return e.code; } return "kein Fehler"; };

function instanzDaten() {
  const d = wegwerf();
  const db = new DatabaseSync(join(d, "db.sqlite"));
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE einheiten(id INTEGER PRIMARY KEY, titel TEXT); CREATE TABLE locks(k TEXT PRIMARY KEY, fails INT, window_start INT, locked_until INT);" +
    "INSERT INTO einheiten(titel) VALUES ('Erfundene Einheit A'),('Erfundene Einheit B'); INSERT INTO locks VALUES('ip:203.0.113.9', 3, 0, 0)");
  const files = oeffneDateien(join(d, "dateien"), { log() {} });
  return { d, db, files };
}

test("Schlüssel: Text mit Prüfsumme, Tippfehler und fremdes Format werden erkannt", () => {
  const k = erzeugeSchluessel();
  assert.match(k.schluessel, /^UKS1(-[A-Z2-9]{1,4}){14}$/);
  const l = leseSchluessel(k.schluessel.toLowerCase().replace(/-/g, " "));
  assert.equal(l.oeffentlich.toString("base64"), k.oeffentlich);
  assert.equal(fingerabdruck(k.oeffentlich), k.fingerabdruck);
  const kaputt = k.schluessel.slice(0, 10) + (k.schluessel[10] === "A" ? "B" : "A") + k.schluessel.slice(11);
  assert.throws(() => leseSchluessel(kaputt), (e) => e.code === "schluessel_ungueltig");
  assert.throws(() => leseSchluessel("hallo"), (e) => e.code === "schluessel_ungueltig");
});

test("Verschlüsselung: nur der richtige Schlüssel öffnet; abgeschnitten, verändert, verlängert → Fehler", async () => {
  const k = erzeugeSchluessel(), fremd = erzeugeSchluessel();
  const klar = Buffer.alloc(2.5 * 1024 * 1024 + 17, 3);
  const enc = await sammle(verschluessele(aus(klar), k.oeffentlich));
  assert.ok(!enc.includes(Buffer.alloc(64, 3)), "Klartext steht nicht im Chiffrat");
  assert.deepEqual(await sammle(entschluessele(aus(enc), k.schluessel)), klar);
  assert.equal(await fehlerCode(sammle(entschluessele(aus(enc), fremd.schluessel))), "falscher_schluessel");
  assert.equal(await fehlerCode(sammle(entschluessele(aus(enc.subarray(0, enc.length - 1000)), k.schluessel))), "unvollstaendig");
  // genau an einer Blockgrenze abgeschnitten (vor dem letzten Block): fällt auch auf
  const ersterBlock = 64 + 4 + 1024 * 1024 + 16;
  assert.equal(await fehlerCode(sammle(entschluessele(aus(enc.subarray(0, ersterBlock)), k.schluessel))), "unvollstaendig");
  const veraendert = Buffer.from(enc); veraendert[200] ^= 1;
  assert.equal(await fehlerCode(sammle(entschluessele(aus(veraendert), k.schluessel))), "beschaedigt");
  assert.equal(await fehlerCode(sammle(entschluessele(aus(Buffer.concat([enc, Buffer.from("x")])), k.schluessel))), "beschaedigt");
  assert.equal(await fehlerCode(sammle(entschluessele(aus(Buffer.from("kein Format, nur Text ............................................................")), k.schluessel))), "kein_format");
});

test("Archiv: Namen nur aus der festen Liste; „..“, absolute Pfade, doppelte Namen, zu große Einträge werden abgewiesen", async () => {
  for (const n of ["db.sqlite", "manifest.json", "dateien/objekte/ab/ab0123456789abcdef0123456789abcd"]) assert.ok(pruefeName(n), n);
  for (const n of ["../db.sqlite", "/etc/passwd", "dateien/objekte/ab/../../x", "dateien/objekte/cd/ab0123456789abcdef0123456789abcd", "db.sqlite/", "x"]) assert.ok(!pruefeName(n), n);
  // von Hand gebautes Archiv mit „..“
  const name = Buffer.from("../../etc/cron.d/x");
  const roh = Buffer.concat([Buffer.from("UKARCH01"), Buffer.from([1, 0, name.length]), name, Buffer.alloc(8), Buffer.alloc(32), Buffer.from([0])]);
  const gesehen = [];
  assert.equal(await fehlerCode(leseArchiv(aus(roh), async (e) => gesehen.push(e.name))), "name_ungueltig");
  assert.deepEqual(gesehen, []);
  // Größe über der Grenze
  const gross = await sammle(schreibeArchiv([{ name: "db.sqlite", groesse: 5000, quelle: async function* () { yield Buffer.alloc(5000); } }]));
  assert.equal(await fehlerCode(leseArchiv(aus(gross), async ({ inhalt }) => { for await (const b of inhalt) void b; }, { maxEintrag: 4000 })), "zu_gross");
  assert.equal(await fehlerCode(leseArchiv(aus(gross), async ({ inhalt }) => { for await (const b of inhalt) void b; }, { maxGesamt: 4000 })), "zu_gross");
  // Inhalt verändert → Prüfsumme
  const v = Buffer.from(gross); v[40] ^= 1;
  assert.equal(await fehlerCode(leseArchiv(aus(v), async ({ inhalt }) => { for await (const b of inhalt) void b; })), "beschaedigt");
});

async function lade(s, art, pfad, { abbrechenNach = null } = {}) {
  const r = await s.download({ art });
  if (abbrechenNach === null) { await pipeline(Readable.fromWeb(r.strom), createWriteStream(pfad)); return r; }
  const reader = r.strom.getReader(); let n = 0;
  while (n < abbrechenNach) { const { value, done } = await reader.read(); if (done) break; n += value.length; }
  await reader.cancel();
  return r;
}

test("Download: ganz und „nur Neues“ (genau die neuen Dateien und immer die Datenbanken), Kette wiederherstellbar, Sperrliste nicht enthalten", async () => {
  const { d, db, files } = instanzDaten();
  try {
    await files.put("material/a.txt", "erfundener Text A");
    await files.put("material/b.bin", new Uint8Array(300_000).fill(9));
    const s = erzeugeSicherung({ instanz: "live", daten: d, geheimnis: "g".repeat(40), statusDatei: join(d, "fehlt.json") });
    assert.equal(await fehlerCode(s.download({ art: "ganz" })), "kein_schluessel");
    const k = await s.schluesselErzeugen();
    assert.equal(await fehlerCode(s.download({ art: "neues" })), "kein_download");
    // der Server speichert den privaten Teil nicht: in keiner Datei des Datenverzeichnisses steht er
    const roh = leseSchluessel(k.schluessel);
    const alleDateien = (p) => readdirSync(p, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? alleDateien(join(p, e.name)) : [join(p, e.name)]));
    for (const f of alleDateien(d)) assert.ok(!readFileSync(f, "latin1").includes(k.schluessel.slice(5, 24)), "privater Schlüssel nicht in " + f);
    void roh;
    const g = join(d, "ganz.uksich"), n = join(d, "neues.uksich");
    await lade(s, "ganz", g);
    const z1 = await s.zustand();
    assert.equal(z1.letzterDownload.art, "ganz");
    db.exec("INSERT INTO einheiten(titel) VALUES ('Erfundene Einheit C')");
    await files.put("material/c.txt", "neu dazu");
    await files.delete("material/a.txt");
    await lade(s, "neues", n);
    // „nur Neues“ enthält genau die eine neue Datei und alle Datenbanken
    const namen = [];
    await leseArchiv(entschluessele(aus(readFileSync(n)), k.schluessel), async ({ name, inhalt }) => { namen.push(name); for await (const b of inhalt) void b; });
    assert.deepEqual(namen.filter((x) => x.startsWith("dateien/objekte/")).length, 1);
    for (const x of ["manifest.json", "umgebung.json", "db.sqlite", "dateien/verzeichnis.sqlite"]) assert.ok(namen.includes(x), x);
    files.close(); db.close();
    const quelle = await zaehle(d);
    const ziel = join(d, "..", "ziel-" + Date.now());
    const r = await stelleKetteWieder({ dateien: [n, g], schluessel: k.schluessel, ziel });
    assert.deepEqual(r.zaehlungen, quelle.zaehlungen);
    assert.equal(r.pruefsumme, quelle.pruefsumme);
    assert.equal(r.zaehlungen["db.einheiten"], 3);
    assert.equal(r.umgebung.SETTINGS_SECRET, "g".repeat(40));
    const w = new DatabaseSync(join(ziel, "db.sqlite"), { readOnly: true });
    assert.equal(w.prepare("SELECT COUNT(*) AS n FROM locks").get().n, 0, "Sperrliste nicht in der Sicherung");
    w.close();
    // nur „nur Neues“ ohne die ganze → Kettenfehler; falscher Schlüssel → Fehler; Ziel bleibt leer
    const ziel2 = join(d, "..", "ziel2-" + Date.now());
    assert.equal(await fehlerCode(stelleKetteWieder({ dateien: [n], schluessel: k.schluessel, ziel: ziel2 })), "kette");
    assert.equal(await fehlerCode(stelleKetteWieder({ dateien: [g], schluessel: erzeugeSchluessel().schluessel, ziel: ziel2 })), "falscher_schluessel");
    assert.deepEqual(readdirSync(ziel2), []);
    rmSync(ziel, { recursive: true, force: true }); rmSync(ziel2, { recursive: true, force: true });
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Download: ein abgebrochener Download ändert „zuletzt heruntergeladen“ nicht; zwei gleichzeitig → „laeuft“", async () => {
  const { d, db, files } = instanzDaten();
  try {
    await files.put("x.bin", new Uint8Array(3_000_000).fill(1));
    const s = erzeugeSicherung({ instanz: "test", daten: d, geheimnis: "g".repeat(40), statusDatei: join(d, "fehlt.json") });
    await s.schluesselErzeugen();
    const erster = await s.download({ art: "ganz" });
    assert.equal(await fehlerCode(s.download({ art: "ganz" })), "laeuft");
    await erster.strom.cancel();
    assert.equal((await s.zustand()).letzterDownload, null);
    await lade(s, "ganz", join(d, "abbruch"), { abbrechenNach: 100_000 });
    assert.equal((await s.zustand()).letzterDownload, null, "abgebrochen zählt nicht");
    assert.ok(!existsSync(join(d, "sicherung", "arbeit")) || readdirSync(join(d, "sicherung", "arbeit")).length === 0, "Wegwerf-Ordner aufgeräumt");
    await lade(s, "ganz", join(d, "voll"));
    assert.equal((await s.zustand()).letzterDownload.art, "ganz");
    assert.equal((await s.zustand()).uebung, true);
    files.close(); db.close();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Download: der Schlüssel der Testinstanz öffnet keine Sicherung von „live“", async () => {
  const a = instanzDaten(), b = instanzDaten();
  try {
    const live = erzeugeSicherung({ instanz: "live", daten: a.d, geheimnis: "l".repeat(40), statusDatei: "/x" });
    const testI = erzeugeSicherung({ instanz: "test", daten: b.d, geheimnis: "t".repeat(40), statusDatei: "/x" });
    await live.schluesselErzeugen();
    const kt = await testI.schluesselErzeugen();
    await lade(live, "ganz", join(a.d, "l.uksich"));
    assert.equal(await fehlerCode(stelleKetteWieder({ dateien: [join(a.d, "l.uksich")], schluessel: kt.schluessel, ziel: join(b.d, "z") })), "falscher_schluessel");
  } finally { for (const x of [a, b]) { x.files.close(); x.db.close(); rmSync(x.d, { recursive: true, force: true }); } }
});

test("Download von 300 MB läuft als Datenstrom (Prozess mit Speichergrenze)", { timeout: 180e3 }, async () => {
  const { d, db, files } = instanzDaten();
  try {
    // 300 MB in zehn Dateien – direkt in die Ablage (über put als Strom)
    for (let i = 0; i < 10; i++) {
      const block = new Uint8Array(1024 * 1024).fill(i);
      await files.put("gross/" + i + ".bin", new ReadableStream({ start(c) { for (let j = 0; j < 30; j++) c.enqueue(block); c.close(); } }));
    }
    files.close(); db.close();
    const kind = `
      const { erzeugeSicherung } = await import(${JSON.stringify(new URL("../../server/sicherung/instanz.mjs", import.meta.url).href)});
      const s = erzeugeSicherung({ instanz: "live", daten: ${JSON.stringify(d)}, geheimnis: "g".repeat(40), statusDatei: "/x" });
      await s.schluesselErzeugen();
      const r = await s.download({ art: "ganz" });
      let n = 0, spitze = 0;
      for await (const b of r.strom) { n += b.length; spitze = Math.max(spitze, process.memoryUsage().rss); }
      console.log(JSON.stringify({ n, spitze }));`;
    const out = await new Promise((ok, nein) => {
      const p = spawn(process.execPath, ["--max-old-space-size=64", "--no-warnings", "--input-type=module", "-e", kind], { stdio: ["ignore", "pipe", "pipe"] });
      let o = "", e = ""; p.stdout.on("data", (b) => (o += b)); p.stderr.on("data", (b) => (e += b));
      p.on("close", (c) => (c === 0 ? ok(JSON.parse(o.trim().split("\n").pop())) : nein(new Error("Kind endete mit " + c + ": " + e.slice(-500)))));
    });
    assert.ok(out.n > 300 * 1024 * 1024, "alles übertragen");
    assert.ok(out.spitze < 200 * 1024 * 1024, "Arbeitsspeicher bleibt klein: " + Math.round(out.spitze / 1048576) + " MiB");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Nacht: Abzug ist stimmig, auch während ein anderer Prozess schreibt", { timeout: 60e3 }, async () => {
  const { d, db, files } = instanzDaten();
  const z = wegwerf();
  try {
    db.exec("CREATE TABLE paare(n INTEGER, seite TEXT)");
    files.close(); db.close();
    // Schreiber: je Transaktion zwei Zeilen (n, 'a') und (n, 'b') – ein stimmiger Abzug enthält nie nur eine Hälfte
    const schreiber = spawn(process.execPath, ["--no-warnings", "--input-type=module", "-e", `
      import { DatabaseSync } from "node:sqlite";
      const db = new DatabaseSync(${JSON.stringify(join(d, "db.sqlite"))}); db.exec("PRAGMA busy_timeout=5000");
      const a = db.prepare("INSERT INTO paare VALUES (?, 'a')"), b = db.prepare("INSERT INTO paare VALUES (?, 'b')");
      for (let n = 0; ; n++) { db.exec("BEGIN IMMEDIATE"); a.run(n); for (let i = 0; i < 2000; i++); b.run(n); db.exec("COMMIT"); if (n === 50) console.log("los"); }`], { stdio: ["ignore", "pipe", "inherit"] });
    await new Promise((ok) => schreiber.stdout.once("data", ok));
    try {
      for (let i = 0; i < 3; i++) {
        const r = await sichere({ daten: d, ziel: z, jetzt: Date.UTC(2026, 11, 1 + i, 2) });
        const s = new DatabaseSync(join(z, r.name, "db.sqlite"), { readOnly: true });
        const a = s.prepare("SELECT COUNT(*) AS n FROM paare WHERE seite='a'").get().n, b = s.prepare("SELECT COUNT(*) AS n FROM paare WHERE seite='b'").get().n;
        s.close();
        assert.ok(a > 0 && a === b, "stimmig: " + a + " / " + b);
      }
    } finally { schreiber.kill(); }
  } finally { rmSync(d, { recursive: true, force: true }); rmSync(z, { recursive: true, force: true }); }
});

test("Nacht: unveränderte Dateien nur einmal (harte Verweise), Probe erkennt einen beschädigten Stand", async () => {
  const { d, db, files } = instanzDaten();
  const z = wegwerf();
  try {
    await files.put("a.bin", new Uint8Array(50_000).fill(5));
    await files.put("b.bin", new Uint8Array(70_000).fill(6));
    const r1 = await sichere({ daten: d, ziel: z, jetzt: Date.UTC(2026, 11, 1, 2) });
    await files.put("c.bin", new Uint8Array(10).fill(7));
    const r2 = await sichere({ daten: d, ziel: z, jetzt: Date.UTC(2026, 11, 2, 2) });
    assert.equal(r1.neu, 2); assert.equal(r2.neu, 1);
    const m2 = JSON.parse(readFileSync(join(z, r2.name, "manifest.json"), "utf8"));
    const datei = m2.dateien.find((x) => x.groesse === 50_000).name;
    assert.equal(statSync(join(z, r1.name, datei)).ino, statSync(join(z, r2.name, datei)).ino, "harter Verweis");
    assert.ok(m2.zaehlungen["db.einheiten"] === 2 && m2.zaehlungen["db.locks"] === undefined);
    const ok = await probe({ ziel: z, arbeit: join(z, ".probe") });
    assert.equal(ok.ok, true); assert.equal(ok.stand, r2.name);
    assert.ok(!existsSync(join(z, ".probe")), "Wegwerf-Bereich gelöscht");
    // absichtlich beschädigen: ein Byte in einer Datei der Ablage, dann in der Datenbank
    const c = m2.dateien.find((x) => x.groesse === 10).name;
    const fd = openSync(join(z, r2.name, c), "r+"); writeSync(fd, Buffer.from([0]), 0, 1, 3); closeSync(fd);
    const kaputt = await probe({ ziel: z, arbeit: join(z, ".probe") });
    assert.equal(kaputt.ok, false); assert.equal(kaputt.fehlerklasse, "pruefsumme");
    writeFileSync(join(z, r1.name, "db.sqlite"), Buffer.alloc(4096, 0x41));
    const kaputt2 = await probe({ ziel: z, arbeit: join(z, ".probe"), name: r1.name });
    assert.equal(kaputt2.ok, false);
    files.close(); db.close();
  } finally { rmSync(d, { recursive: true, force: true }); rmSync(z, { recursive: true, force: true }); }
});

test("Nacht: Dateinamen aus der Datenbank der Instanz werden geprüft, Verweise in der Ablage nicht verfolgt", async () => {
  const { d, db, files } = instanzDaten();
  const z = wegwerf(), aussen = wegwerf();
  const klasse = async (p) => { try { await p; } catch (e) { return e.klasse; } return "kein Fehler"; };
  try {
    await files.put("a.bin", new Uint8Array(100).fill(5));
    writeFileSync(join(aussen, "geheim.txt"), "erfundenes Geheimnis");
    const v = new DatabaseSync(join(d, "dateien", "verzeichnis.sqlite"));
    const { datei } = v.prepare("SELECT datei FROM objekte").get();
    // 1. Verweis statt Datei
    rmSync(join(d, "dateien", "objekte", datei)); symlinkSync(join(aussen, "geheim.txt"), join(d, "dateien", "objekte", datei));
    assert.equal(await klasse(sichere({ daten: d, ziel: z, jetzt: Date.UTC(2026, 11, 1, 2) })), "geaendert");
    // 2. Name zeigt hinaus
    v.prepare("UPDATE objekte SET datei = ?").run("../../../" + aussen.slice(1) + "/geheim.txt"); v.close();
    assert.equal(await klasse(sichere({ daten: d, ziel: z, jetzt: Date.UTC(2026, 11, 1, 2) })), "geaendert");
    assert.deepEqual(readdirSync(z).filter((n) => !n.startsWith(".")), [], "kein Stand angelegt");
    const gefunden = spawnSync("grep", ["-r", "-l", "erfundenes Geheimnis", z], { encoding: "utf8" }).stdout;
    assert.equal(gefunden, "", "nichts von außen kopiert");
  } finally { db.close(); rmSync(d, { recursive: true, force: true }); rmSync(z, { recursive: true, force: true }); rmSync(aussen, { recursive: true, force: true }); }
});

test("Nacht: nach 30 gestellten Tagen höchstens 14 tägliche und 8 wöchentliche Stände", async () => {
  const liste = [];
  const start = Date.UTC(2026, 0, 1, 2);
  for (let t = 0; t < 30 * 7; t++) {   // 30 Wochen täglich – die Regel muss auch lange Läufe begrenzen
    liste.push({ name: "taeglich-" + new Date(start + t * 864e5).toISOString().slice(0, 10), art: "taeglich", zeit: start + t * 864e5 });
    const jetzt = start + t * 864e5;
    const b = behalten(liste, jetzt);
    for (let i = liste.length - 1; i >= 0; i--) if (!b.has(liste[i].name)) liste.splice(i, 1);
  }
  assert.ok(liste.length <= 14 + 8, "höchstens 22 Stände: " + liste.length);
  // nach genau 30 Tagen: die 14 jüngsten Tage plus ältere Wochenstände
  const z = wegwerf();
  try {
    const { d, db, files } = instanzDaten(); files.close(); db.close();
    for (let t = 0; t < 30; t++) {
      const jetzt = Date.UTC(2026, 10, 1, 2) + t * 864e5;
      await sichere({ daten: d, ziel: z, jetzt });
      aufbewahren(z, jetzt);
    }
    const s = staende(z);
    assert.ok(s.length <= 22 && s.length >= 14, "Stände: " + s.length);
    const tage = s.map((x) => x.name).sort();
    assert.equal(tage.at(-1), "taeglich-2026-11-30");
    for (let t = 17; t < 30; t++) assert.ok(tage.includes("taeglich-2026-11-" + String(t + 1).padStart(2, "0")), "Tag " + (t + 1));
    rmSync(d, { recursive: true, force: true });
  } finally { rmSync(z, { recursive: true, force: true }); }
});

test("Kette: Reihenfolge aus den Manifesten, Lücke erkannt", () => {
  const g = { manifest: { art: "ganz", id: "a".repeat(24), instanz: "live" } }, n1 = { manifest: { art: "neues", id: "b".repeat(24), basis: "a".repeat(24), instanz: "live" } },
    n2 = { manifest: { art: "neues", id: "c".repeat(24), basis: "b".repeat(24), instanz: "live" } };
  assert.deepEqual(ordneKette([n2, g, n1]), [g, n1, n2]);
  assert.throws(() => ordneKette([g, n2]), (e) => e instanceof SicherungsFehler && e.code === "kette");
  assert.throws(() => ordneKette([n1, n2]), (e) => e.code === "kette");
});

void mkdirSync;

// 3.H3 (E45): Die Nachtsicherung vermerkt den Erfolg, bevor sie alte Bestände löscht – ein Fehler beim Löschen macht sie nicht „fehlend“
test("Nacht: Ein alter Bestand lässt sich nicht löschen – die gelungene Sicherung ist trotzdem vermerkt, die übrigen gehen", async () => {
  const wurzel = wegwerf(), P = pfade(wurzel), fs = createRequire(import.meta.url)("node:fs"), echt = fs.rmSync;
  try {
    for (const d of [P.zustand, P.status, P.systemEigen, P.sicherungen, join(P.daten, "live")]) mkdirSync(d, { recursive: true });
    const q = instanzDaten();
    fs.cpSync(q.d, join(P.daten, "live"), { recursive: true });
    q.db.close(); q.files.close?.(); echt(q.d, { recursive: true, force: true });
    const haengt = join(P.daten, "live.leer-1000"), geht = join(P.daten, "live.vor-umzug-2000");
    mkdirSync(haengt); mkdirSync(geht);
    fs.rmSync = (p, ...rest) => { if (String(p) === haengt) throw Object.assign(new Error("EIO (erfunden)"), { code: "EIO" }); return echt.call(fs, p, ...rest); };
    syncBuiltinESMExports();
    try { await nachtlauf({ P, jetzt: () => Date.parse("2027-01-15T02:00:00Z") }); } finally { fs.rmSync = echt; syncBuiltinESMExports(); }
    const s = JSON.parse(readFileSync(join(P.zustand, "sicherung.json"), "utf8"));
    assert.deepEqual(s.letzte, { zeit: Date.parse("2027-01-15T02:00:00Z"), ok: true });
    assert.equal(existsSync(haengt), true);
    assert.equal(existsSync(geht), false, "die anderen gehen trotz des Fehlers beim ersten");
  } finally { rmSync(wurzel, { recursive: true, force: true }); }
});
