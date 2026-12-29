// Statusseite und Aufträge (Paket 1.H6): nur Felder der festen Liste; die Ausgabe enthält keine Geheimnisse, Adressen mit Schlüssel, IPs oder
// Pfade – auch wenn der Zustand sie enthält; ein Auftrag läuft genau einmal; unbekannte Art → Fehler auf der Statusseite; fremde
// Installationskennung oder abgelaufenes Datum → nicht ausgeführt (auch auf einem frisch eingerichteten Server mit allen alten Dateien);
// Lasttest unter vorübergehendem Benutzer ohne Netz; Messwerte nur als Zahlen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { erzeugeStatus, statusHtml, verboteneFunde, FELDER } from "../../server/status/felder.mjs";
import { schreibeStatus, sammle, startzeit, schreibeAtomar } from "../../server/status/schreiben.mjs";
import { fuehreAus, pruefeAuftrag, ortsdatum } from "../../server/auftraege/auftraege.mjs";
import { erzeugeArten, lasttestBericht } from "../../server/auftraege/arten.mjs";
import { pfade } from "../../server/system/pfade.mjs";

const JETZT = Date.parse("2027-01-15T08:00:00Z");
const STAND = "e".repeat(40);

test("Statusseite: nur Felder der festen Liste – Fremdes, Freitext, Schlüssel, IPs und Pfade im Zustand erscheinen nicht", () => {
  const roh = {
    erzeugt: JETZT, geheim: "SETTINGS_SECRET=abc",
    installation: { kennung: "abcd-efgh-2345", stand: STAND, eingerichtet: JETZT, einrichtung: "gescheitert", fehlschritt: { nummer: 60, klasse: "node", ausgabe: "curl: (6) /etc/unterricks/live.env 203.0.113.5" } },
    freigabe: { passwort: "festgelegt", fehlversuche: 3, freigegeben: STAND, wartend: { stand: STAND, systemebene: true, auftraege: [{ nummer: 2, art: "lasttest", text: "/mcp/geheim" }] } },
    instanzen: { live: { stand: STAND, zeit: JETZT, zustand: "zurückgerollt", fehlschritt: { nummer: 50, klasse: "Bitte /mcp/k3y0123456789 öffnen" } }, test: { zustand: "irgendwas" }, dritte: { stand: STAND } },
    sicherung: { letzte: { zeit: JETZT, ok: false, klasse: "platte_voll" }, probe: { zeit: JETZT, ok: true, zaehlungen: { objekte: 3, bytes: 10, tabellen: 4, zeilen: 99 }, pruefsumme: "f".repeat(64) } },
    platte: { prozent: 81 }, zertifikate: [{ name: "unterricks.de", ablauf: JETZT }, { name: "boese.example", ablauf: JETZT }],
    auftraege: { liste: [{ nummer: 1, art: "lasttest", ergebnis: "erledigt", zeit: JETZT, bericht: { speicherMiB: 812, antwortMs: 340, fehler: 0, notiz: "Lehrkraft Erika Mustermann" } }] },
    umzug: { schluessel: [{ zweck: "signatur", oeffentlich: "A".repeat(43) + "=", fingerabdruck: "abcd ef01 2345 6789" }] },
  };
  const s = erzeugeStatus(roh);
  const text = JSON.stringify(s), html = statusHtml(s);
  for (const t of [text, html]) {
    assert.deepEqual(verboteneFunde(t), [], "verbotene Funde");
    for (const x of ["SETTINGS_SECRET", "203.0.113.5", "/mcp/", "k3y0123", "Mustermann", "boese.example", "irgendwas", "dritte", "ausgabe", "/etc/"]) assert.ok(!t.includes(x), x);
  }
  assert.equal(s.installation.fehlschritt.nummer, 60); assert.equal(s.installation.fehlschritt.klasse, "node");
  assert.equal(s.instanzen.live.fehlschritt.klasse, undefined, "Freitext als Klasse verworfen");
  assert.equal(s.instanzen.live.zustand, "zurückgerollt");
  assert.deepEqual(Object.keys(s).filter((k) => !(k in FELDER)), []);
  assert.match(html, /zurückgerollt/); assert.match(html, /abcd-efgh-2345/);
  assert.ok(!/<script/i.test(html));
  // verboteneFunde findet, was es finden soll
  for (const x of ["https://test.unterricks.de/mcp/abc123", "?key=abc", "10.0.0.1", "2001:db8::1", "/var/lib/unterricks/live", "SETTINGS_SECRET=x"]) assert.notDeepEqual(verboteneFunde(x), [], x);
});

test("schreibeStatus: liest Zustand und Fehlversuche, schreibt status.json und index.html (öffentlich lesbar)", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-stat-"));
  try {
    const P = pfade(w);
    for (const d of [P.zustand, P.status, P.systemEigen]) mkdirSync(d, { recursive: true });
    writeFileSync(P.installation, JSON.stringify({ kennung: "abcd-efgh-2345", stand: STAND, eingerichtet: JETZT }));
    writeFileSync(join(P.zustand, "einrichtung.json"), JSON.stringify({ zustand: "abgeschlossen" }));
    const minute = Math.floor(JETZT / 60e3);
    writeFileSync(join(P.systemEigen, "fehlversuche.json"), JSON.stringify({ minuten: [[minute - 61, 4], [minute - 30, 5], [minute, 2]] }));   // 4 davon vor über einer Stunde
    schreibeStatus(P, { jetzt: JETZT, platte: 12, gestartet: JETZT - 3600e3 });
    const s = JSON.parse(readFileSync(join(P.status, "status.json"), "utf8"));
    // letzter Systemstart (1.H6 Teil B, Kriterium 22: ein Neustart lässt sich so von außen belegen)
    assert.equal(s.server.gestartet, JETZT - 3600e3);
    assert.match(readFileSync(join(P.status, "index.html"), "utf8"), /Zuletzt gestartet<\/th><td>15\.01\.2027, 08:00 Uhr/);
    assert.equal(s.installation.einrichtung, "abgeschlossen"); assert.equal(s.freigabe.fehlversuche, 7); assert.equal(s.freigabe.passwort, "fehlt");
    assert.equal(sammle(P, { jetzt: JETZT, platte: 12 }).platte.prozent, 12);
    assert.match(readFileSync(join(P.status, "index.html"), "utf8"), /Einrichtung/);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

// 1.H8B: Bei einem unlesbaren Prüfbericht lehnt der Server jeden Umzug ab („bericht_unlesbar“) – auf der Statusseite stand trotzdem „Noch kein Umzug
// gelaufen.“, der Grund war nur unter „Aufträge“ zu sehen
test("Prüfbericht des Umzugs vorhanden, aber nicht lesbar: Die Statusseite sagt es, statt „Noch kein Umzug gelaufen.“ zu melden", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-bericht-")), fs = createRequire(import.meta.url)("node:fs"), echt = fs.readFileSync;
  try {
    const P = pfade(w), datei = join(P.zustand, "umzug-bericht.json");
    mkdirSync(P.zustand, { recursive: true });
    const seite = () => {
      const s = schreibeStatus(P, { jetzt: JETZT, platte: 12, gestartet: JETZT }), html = readFileSync(join(P.status, "index.html"), "utf8");
      assert.deepEqual(verboteneFunde(html + JSON.stringify(s)), []); assert.equal(s.platte.prozent, 12, "volle Seite, nicht das Minimum");
      return { s, html };
    };
    const NOCH_KEINER = /<h2>Umzug – Prüfbericht<\/h2><p>Noch kein Umzug gelaufen\.<\/p>/, MERKER = /<h2>Umzug – Prüfbericht<\/h2><p><strong>Prüfbericht nicht lesbar\.<\/strong> /;
    const nichtLesbar = (was) => { const { s, html } = seite(); assert.deepEqual(s.umzug, { unlesbar: true }, was); assert.match(html, MERKER, was); assert.doesNotMatch(html, NOCH_KEINER, was); };
    // ohne Datei und mit leerem Bericht ist noch keiner gelaufen
    for (const inhalt of [null, "{}"]) {
      if (inhalt !== null) writeFileSync(datei, inhalt);
      const { s, html } = seite();
      assert.equal(s.umzug, undefined); assert.match(html, NOCH_KEINER); assert.doesNotMatch(html, /nicht lesbar/);
    }
    // kein JSON, kein Objekt
    for (const inhalt of ["", "{kaputt", '{"bericht":{"art":"umzug-probe"', "[]", "null", "7", '"x"']) { writeFileSync(datei, inhalt); nichtLesbar(inhalt); }
    // Lesefehler: ein Ordner an ihrer Stelle (auch für root nicht lesbar), ein einmaliger Fehler der Platte bei einem heilen Bericht
    rmSync(datei); mkdirSync(datei); nichtLesbar("Ordner");
    rmSync(datei, { recursive: true });
    writeFileSync(datei, JSON.stringify({ bericht: { art: "umzug-probe", nummer: 4, zeit: JETZT, ergebnis: "getauscht" } }));
    fs.readFileSync = function (p, ...rest) { if (p === datei) throw Object.assign(new Error("EIO: i/o error, read (erfunden)"), { code: "EIO" }); return echt.call(fs, p, ...rest); };
    syncBuiltinESMExports();
    try { nichtLesbar("EIO"); } finally { fs.readFileSync = echt; syncBuiltinESMExports(); }
    // wieder lesbar: der Bericht wie bisher
    const { s, html } = seite();
    assert.equal(s.umzug.unlesbar, undefined); assert.equal(s.umzug.bericht.nummer, 4); assert.match(html, /Auftrag Nr\. 4/); assert.doesNotMatch(html, /nicht lesbar/);
    // die Schlüssel des Servers stehen auch bei unlesbarem Bericht da (eigene Datei)
    writeFileSync(datei, "{kaputt"); writeFileSync(join(P.zustand, "umzug.json"), JSON.stringify({ schluessel: [{ zweck: "signatur", oeffentlich: "A".repeat(43) + "=", fingerabdruck: "abcd ef01 2345 6789" }] }));
    const k = seite();
    assert.match(k.html, MERKER); assert.match(k.html, /abcd ef01 2345 6789/); assert.equal(k.s.umzug.unlesbar, true);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

const KENNUNG = "abcd-efgh-2345";
const auftrag = (nummer, art, o = {}) => JSON.stringify({ nummer, art, installation: KENNUNG, ablauf: "2027-02-01", ...o });

test("Aufträge: jede Nummer genau einmal; unbekannte Art abgelehnt; keine freien Befehle; fremde Kennung und Ablauf → verfallen", async () => {
  const w = mkdtempSync(join(tmpdir(), "uk-auf-"));
  try {
    const ordner = join(w, "auftraege"); mkdirSync(ordner);
    writeFileSync(join(ordner, "1-lasttest.json"), auftrag(1, "lasttest"));
    writeFileSync(join(ordner, "2-befehl.json"), JSON.stringify({ nummer: 2, art: "befehl", installation: KENNUNG, ablauf: "2027-02-01", befehl: "rm -rf /" }));
    writeFileSync(join(ordner, "3-lasttest.json"), auftrag(3, "lasttest", { befehl: "curl …" }));
    writeFileSync(join(ordner, "4-lasttest.json"), auftrag(4, "lasttest", { installation: "zzzz-zzzz-zzzz" }));
    writeFileSync(join(ordner, "5-lasttest.json"), auftrag(5, "lasttest", { ablauf: "2027-01-14" }));
    writeFileSync(join(ordner, "6-testdaten-loeschen.json"), auftrag(6, "lasttest"));
    let laeufe = 0;
    const arten = { lasttest: { async lauf() { laeufe++; return { speicherMiB: 700, antwortMs: 120, fehler: 0 }; } }, "testdaten-loeschen": { async lauf() { throw new Error("nein"); } } };
    const zustand = { erledigt: {} };
    for (let i = 0; i < 3; i++) await fuehreAus({ ordner, zustand, speichern() {}, arten, kennung: KENNUNG, jetzt: () => JETZT });
    assert.equal(laeufe, 1, "genau einmal");
    const e = zustand.erledigt;
    assert.equal(e[1].ergebnis, "erledigt");
    assert.deepEqual([e[2].ergebnis, e[2].klasse], ["abgelehnt", "unbekannte_art"]);
    assert.deepEqual([e[3].ergebnis, e[3].klasse], ["abgelehnt", "unbekanntes_feld"]);
    assert.deepEqual([e[4].ergebnis, e[4].klasse], ["verfallen", "andere_installation"]);
    assert.deepEqual([e[5].ergebnis, e[5].klasse], ["verfallen", "abgelaufen"]);
    assert.deepEqual([e[6].ergebnis, e[6].klasse], ["abgelehnt", "passt_nicht_zum_namen"]);
    // frisch eingerichteter Server (neue Kennung, leerer Zustand) findet alle alten Dateien vor: keiner läuft
    const neu = { erledigt: {} };
    await fuehreAus({ ordner, zustand: neu, speichern() {}, arten, kennung: "nnnn-nnnn-2222", jetzt: () => JETZT });
    assert.equal(laeufe, 1);
    assert.ok(Object.values(neu.erledigt).every((x) => x.ergebnis !== "erledigt"));
    // ein abgebrochener Lauf („läuft“ beim Start) wird als Fehler gemeldet, nicht wiederholt
    const halb = { erledigt: { 1: { art: "lasttest", ergebnis: "läuft", zeit: JETZT } } };
    await fuehreAus({ ordner, zustand: halb, speichern() {}, arten, kennung: KENNUNG, jetzt: () => JETZT });
    assert.deepEqual([halb.erledigt[1].ergebnis, halb.erledigt[1].klasse], ["fehler", "abgebrochen"]); assert.equal(laeufe, 1);
    // auf der Statusseite: unbekannte Art als abgelehnt, ohne Inhalt der Datei
    const s = erzeugeStatus({ auftraege: { liste: Object.entries(e).map(([n, x]) => ({ nummer: Number(n), ...x })) } });
    const html = statusHtml(s);
    assert.match(html, /abgelehnt/); assert.ok(!html.includes("rm -rf")); assert.ok(!html.includes("curl"));
    assert.equal(ortsdatum(Date.parse("2027-01-14T23:30:00Z")), "2027-01-15", "Ablauf nach Ortszeit");
    assert.equal(pruefeAuftrag("1-lasttest.json", "x".repeat(5000), { arten, kennung: KENNUNG, jetzt: JETZT }).klasse, "zu_gross");
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("Lasttest: vorübergehender Benutzer, kein Netz, keine Daten; Bericht nur aus Zahlen", async () => {
  const w = mkdtempSync(join(tmpdir(), "uk-last-"));
  try {
    const P = pfade(w);
    mkdirSync(join(P.srv, "live", "aktuell", "test", "last"), { recursive: true });
    writeFileSync(join(P.srv, "live", "aktuell", "test", "last", "last.mjs"), "");
    const aufrufe = [];
    const sys = { befehl: (cmd, args) => {
      aufrufe.push([cmd, ...args]);
      if (cmd === "systemd-run") return { code: 0, stdout: "Fortschritt …\n" + JSON.stringify({ ok: true, schueler: 30, drucke: 5, dauerSekunden: 140, laengsteAntwortMs: { folie: 210, druck: 4100 }, speicherSpitzeMiB: { zusammenZurGleichenZeit: 640 } }) + "\n", stderr: "Memory peak: 702.4M\n" };
      return { code: 0, stdout: "success\n", stderr: "" };
    } };
    const b = await erzeugeArten({ sys, P, node: "/opt/node" }).lasttest.lauf({ nummer: 9 });
    assert.deepEqual(b, { speicherMiB: 702, antwortMs: 4100, fehler: 0, drucke: 5, verbindungen: 30, dauerS: 140, beendet: 0 });
    const run = aufrufe.find((x) => x[0] === "systemd-run");
    for (const p of ["DynamicUser=yes", "PrivateNetwork=yes", "PrivateTmp=yes", "NoNewPrivileges=yes"]) assert.ok(run.includes(p), p);
    assert.ok(run.includes("--collect"), "nichts bleibt zurück");
    assert.ok(run.find((x) => x.startsWith("InaccessiblePaths=")).includes(join(P.daten)), "keine Daten von live und test");
    assert.equal(lasttestBericht("kein json"), null);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("startzeit: btime aus /proc/stat (Sekunden) → ms; ohne Zeile oder Datei: null", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-start-"));
  try {
    writeFileSync(join(w, "stat"), "cpu  1 2 3\nbtime 1797505637\nprocesses 9\n");
    assert.equal(startzeit(join(w, "stat")), 1797505637000);
    writeFileSync(join(w, "stat"), "cpu 1\nbtime x\n");
    assert.equal(startzeit(join(w, "stat")), null);
    assert.equal(startzeit(join(w, "fehlt")), null);
    const echt = startzeit();
    if (echt !== null) assert.ok(echt > 1.6e12 && echt <= Date.now());
    // auf der Statusseite nur als Zeitpunkt; ein Unsinnswert fällt weg
    assert.equal(erzeugeStatus({ server: { gestartet: "gestern" } }).server, undefined);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

// Die Auftragsdateien im Repository (Teil B von 1.H6 und später): jede gültig in ihrer Form, jede Nummer genau einmal, keine Art außerhalb der Liste.
// Ob die Installationskennung zum Server passt, entscheidet erst der Server (R24) – hier zählt nur die Form.
test("Auftragsdateien im Repository: feste Form, bekannte Art, jede Nummer einmal", async () => {
  const { readdirSync } = await import("node:fs");
  const ordner = new URL("../../server/auftraege/", import.meta.url).pathname;
  const arten = erzeugeArten({ sys: {}, P: pfade("/x"), node: "/x" });
  const nummern = new Set();
  for (const f of readdirSync(ordner).filter((x) => x.endsWith(".json"))) {
    const text = readFileSync(join(ordner, f), "utf8");
    const a = JSON.parse(text);
    const p = pruefeAuftrag(f, text, { arten, kennung: a.installation, jetzt: Date.parse(a.ablauf + "T00:00:00Z") - 86400e3 });
    assert.equal(p.ergebnis, "ausfuehren", f + ": " + p.klasse);
    assert.ok(!nummern.has(p.nummer), f + ": Nummer doppelt"); nummern.add(p.nummer);
  }
});

// Kriterium 22 (1.H6 Teil B): „läuft“ hieß nur „zuletzt gelungen ausgerollt“. Jetzt sieht das Ausrollen bei jedem Lauf nach, ob die Dienste aktiv
// sind und die Instanzen über ihren Socket antworten – nach einem Neustart oder Absturz zeigt die Statusseite das.
test("Statusseite: Dienste und Antwort der Instanzen – nur bekannte Namen, ja/nein je Instanz", () => {
  const s = erzeugeStatus({ dienste: { zeit: JETZT, inaktiv: ["unterricks-test.service", "fremd.service", "/etc/unterricks/live.env"], antwort: { live: true, test: false, dritte: true } },
    instanzen: { live: { stand: STAND, zustand: "läuft" }, test: { stand: STAND, zustand: "läuft" } } });
  assert.deepEqual(s.dienste, { zeit: JETZT, inaktiv: ["unterricks-test.service"], antwort: { live: true, test: false } });
  const html = statusHtml(s);
  assert.match(html, /Dienste<\/th><td><strong>nicht aktiv:<\/strong> unterricks-test\.service \(geprüft 15\.01\.2027, 09:00 Uhr\)/);
  assert.match(html, /Instanz „live“<\/h2><table><tr><th scope="row">Zustand<\/th><td>läuft<\/td><\/tr><tr><th scope="row">Antwortet gerade<\/th><td>ja</);
  assert.match(html, /Instanz „test“<\/h2><table><tr><th scope="row">Zustand<\/th><td>läuft<\/td><\/tr><tr><th scope="row">Antwortet gerade<\/th><td><strong>nein<\/strong>/);
  assert.match(statusHtml(erzeugeStatus({ dienste: { zeit: JETZT, inaktiv: [], antwort: { live: true, test: true } } })), /Dienste<\/th><td>alle 12 aktiv \(geprüft/);
  // 1.H6C: die Sockets der Instanzen (von systemd) zählen mit
  const mitSocket = erzeugeStatus({ dienste: { zeit: JETZT, inaktiv: ["unterricks-test.socket"], antwort: { live: true, test: false } } });
  assert.deepEqual(mitSocket.dienste.inaktiv, ["unterricks-test.socket"]);
  assert.deepEqual(verboteneFunde(JSON.stringify(s) + html), []);
});

// 1.H6C, Kriterium 7: Socket und Dienst gemeinsam anhalten – sonst startete eine Anfrage über den Socket von systemd den Dienst mitten im Leeren
test("Auftrag „testdaten-loeschen“: Socket und Dienst von test gemeinsam anhalten, Daten leeren, beide wieder starten", async () => {
  const w = mkdtempSync(join(tmpdir(), "uk-td-"));
  try {
    const P = pfade(w);
    mkdirSync(join(P.daten, "test", "dateien"), { recursive: true }); writeFileSync(join(P.daten, "test", "db.sqlite"), "erfunden");
    mkdirSync(join(P.daten, "live"), { recursive: true }); writeFileSync(join(P.daten, "live", "db.sqlite"), "erfunden");
    // beiseite gelegter bisheriger Stand von „test“ (Umzug, 1.H7) geht mit, sein Eintrag im Umzugsbericht ebenso
    mkdirSync(join(P.daten, "beiseite", "test.vor-umzug-123"), { recursive: true }); writeFileSync(join(P.daten, "beiseite", "test.vor-umzug-123", "db.sqlite"), "erfunden");
    mkdirSync(P.zustand, { recursive: true });
    writeFileSync(join(P.zustand, "umzug-bericht.json"), JSON.stringify({ test: { importiert: 1, verfall: 2 }, testBeiseite: { ordner: "test.vor-umzug-123", loeschen: 3 } }));
    const aufrufe = [];
    const sys = { befehl: (c, a) => { aufrufe.push([c, ...a]); return { code: 0, stdout: "", stderr: "" }; } };
    const r = await erzeugeArten({ sys, P, node: "/x" })["testdaten-loeschen"].lauf();
    assert.equal(r.geloescht, 2);
    assert.deepEqual(readdirSync(join(P.daten, "beiseite")), []);
    const ub = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8"));
    assert.deepEqual(Object.keys(ub), ["test"], "kein beiseite gelegter Stand mehr");
    assert.equal(ub.test.importiert, 1); assert.equal(ub.test.verfall, undefined, "kein zweites Leeren zum alten Verfallsdatum");
    assert.ok(Math.abs(ub.test.geloescht - Date.now()) < 60e3);
    assert.deepEqual(aufrufe, [["systemctl", "stop", "unterricks-test.socket", "unterricks-test.service"], ["systemctl", "start", "unterricks-test.socket", "unterricks-test.service"]]);
    assert.deepEqual(readdirSync(join(P.daten, "test")), []);
    assert.deepEqual(readdirSync(join(P.daten, "live")), ["db.sqlite"], "live unberührt");
    // scheitert das Löschen, startet test trotzdem wieder; der Auftrag endet mit „loeschen“
    rmSync(join(P.daten, "beiseite"), { recursive: true }); writeFileSync(join(P.daten, "beiseite"), "kein Ordner");
    aufrufe.length = 0;
    await assert.rejects(erzeugeArten({ sys, P, node: "/x" })["testdaten-loeschen"].lauf(), (e) => e.klasse === "loeschen");
    assert.deepEqual(aufrufe.map((a) => a[1]), ["stop", "start"]);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

// Zweite Prüfrunde von PR #40: Auch bei unlesbarem Umzugsbericht entfernt „testdaten-loeschen“ die Testkopie samt beiseite gelegtem Stand – ohne
// SSH – und lässt die Datei, wie sie ist (sie kann den Vermerk über den endgültigen Umzug tragen; Drehbuch O8)
test("Auftrag „testdaten-loeschen“ bei unlesbarem Umzugsbericht: Testdaten weg, die Datei bleibt, wie sie ist", async () => {
  for (const kaputt of ["{kaputt", "[]"]) {
    const w = mkdtempSync(join(tmpdir(), "uk-td-"));
    try {
      const P = pfade(w);
      mkdirSync(join(P.daten, "test"), { recursive: true }); writeFileSync(join(P.daten, "test", "db.sqlite"), "erfunden");
      mkdirSync(join(P.daten, "beiseite", "test.vor-umzug-123"), { recursive: true });
      mkdirSync(P.zustand, { recursive: true }); writeFileSync(join(P.zustand, "umzug-bericht.json"), kaputt);
      const sys = { befehl: () => ({ code: 0, stdout: "", stderr: "" }) };
      assert.equal((await erzeugeArten({ sys, P, node: "/x" })["testdaten-loeschen"].lauf()).geloescht, 1, kaputt);
      assert.deepEqual(readdirSync(join(P.daten, "test")), []);
      assert.deepEqual(readdirSync(join(P.daten, "beiseite")), []);
      assert.equal(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8"), kaputt);
    } finally { rmSync(w, { recursive: true, force: true }); }
  }
});

// Zweite Prüfrunde von PR #40: der Umzugsbericht wird mit „sync“ geschrieben (Vermerk über den Tausch übersteht einen Stromausfall)
test("schreibeAtomar mit sync: Inhalt und Rechte wie ohne, keine Zwischendatei – auch nicht, wenn es scheitert", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-atomar-"));
  try {
    const p = join(w, "zustand.json");
    schreibeAtomar(p, "{\"a\":1}\n", 0o600, { sync: true });
    schreibeAtomar(p, "{\"a\":2}\n", 0o600, { sync: true });
    assert.equal(readFileSync(p, "utf8"), "{\"a\":2}\n");
    assert.equal(statSync(p).mode & 0o777, 0o600);
    assert.deepEqual(readdirSync(w), ["zustand.json"]);
    // Umbenennen scheitert (Ziel ist ein Ordner): Fehler nach außen, die Zwischendatei ist wieder weg
    mkdirSync(join(w, "ordner")); writeFileSync(join(w, "ordner", "x"), "");
    assert.throws(() => schreibeAtomar(join(w, "ordner"), "x", 0o600, { sync: true }), { code: "EISDIR" });
    assert.throws(() => schreibeAtomar(join(w, "fehlt", "x.json"), "x", 0o600, { sync: true }), { code: "ENOENT" });
    assert.deepEqual(readdirSync(w).sort(), ["ordner", "zustand.json"]);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

// Dritte Prüfrunde von PR #40: dass „sync“ wirklich auf die Platte schreibt (Inhalt, dann Ordner), und was gilt, wenn das scheitert
test("schreibeAtomar mit sync: erst der Inhalt, dann der Ordner auf die Platte; scheitert nur der Ordner, gilt das Schreiben", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-atomar-"));
  const fs = createRequire(import.meta.url)("node:fs"), echt = fs.fsyncSync;
  let aufrufe = 0, scheitern = 0;
  fs.fsyncSync = function (fd) {
    aufrufe++;
    if (aufrufe === scheitern) throw Object.assign(new Error("EIO: i/o error, fsync (erfunden)"), { code: "EIO" });
    return echt.call(fs, fd);
  };
  syncBuiltinESMExports();
  try {
    const p = join(w, "zustand.json");
    schreibeAtomar(p, "1\n", 0o600, { sync: true });
    assert.equal(aufrufe, 2, "Inhalt und Ordner");
    schreibeAtomar(p, "2\n", 0o600);
    assert.equal(aufrufe, 2, "ohne sync kein fsync");
    // der Inhalt lässt sich nicht sichern: Fehler nach außen, das Ziel bleibt, keine Zwischendatei
    aufrufe = 0; scheitern = 1;
    assert.throws(() => schreibeAtomar(p, "3\n", 0o600, { sync: true }), { code: "EIO" });
    assert.equal(readFileSync(p, "utf8"), "2\n");
    assert.deepEqual(readdirSync(w), ["zustand.json"]);
    // nur der Ordner lässt sich nicht sichern: die Datei ist ersetzt, kein Fehler
    aufrufe = 0; scheitern = 2;
    schreibeAtomar(p, "4\n", 0o600, { sync: true });
    assert.equal(readFileSync(p, "utf8"), "4\n");
    assert.deepEqual(readdirSync(w), ["zustand.json"]);
  } finally { fs.fsyncSync = echt; syncBuiltinESMExports(); rmSync(w, { recursive: true, force: true }); }
});

// Vierte Prüfrunde von PR #40: aufgeräumt wird nur die eigene Zwischendatei – liegt unter ihrem Namen schon etwas, bleibt es stehen
test("schreibeAtomar mit sync: liegt unter dem Namen der Zwischendatei schon eine Datei, scheitert das Schreiben und lässt sie stehen", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-atomar-"));
  const crypto = createRequire(import.meta.url)("node:crypto"), echt = crypto.randomBytes;
  crypto.randomBytes = (n) => Buffer.alloc(n, 0xab);   // fester „Zufall“: der Name der Zwischendatei ist bekannt
  syncBuiltinESMExports();
  try {
    const p = join(w, "zustand.json"), fremd = p + "." + "ab".repeat(6);
    writeFileSync(p, "alt\n");
    writeFileSync(fremd, "fremd\n");
    assert.throws(() => schreibeAtomar(p, "neu\n", 0o600, { sync: true }), { code: "EEXIST" });
    assert.equal(readFileSync(fremd, "utf8"), "fremd\n", "die fremde Datei bleibt");
    assert.equal(readFileSync(p, "utf8"), "alt\n", "das Ziel bleibt");
    assert.deepEqual(readdirSync(w).sort(), ["zustand.json", "zustand.json." + "ab".repeat(6)]);
  } finally { crypto.randomBytes = echt; syncBuiltinESMExports(); rmSync(w, { recursive: true, force: true }); }
});

// 3.H3 (E45): Zeile „Liegen gebliebene Ordner“ in der Tabelle „Server“ – nur feste Kurznamen, auch bei unlesbarem Prüfbericht des Umzugs
test("Statusseite: liegen gebliebene Ordner – keine, Anzahl mit Kurznamen, nicht geprüft oder „–“; Fremdes erscheint nie", () => {
  const zeile = (roh) => /<h2>Server<\/h2><table>.*?Liegen gebliebene Ordner<\/th><td>(.*?)<\/td>/s.exec(statusHtml(erzeugeStatus(roh)))[1];
  assert.equal(zeile({}), "–");
  assert.match(zeile({ reste: { zeit: JETZT, geprueft: true, ordner: [] } }), /^keine \(geprüft 15\.01\.2027, 09:00 Uhr\)$/);
  assert.equal(zeile({ reste: { zeit: JETZT, geprueft: true, ordner: ["test-alt"] } }), "<strong>1 ließ sich nicht löschen:</strong> test-alt – wird weiter versucht");
  const alle = ["abzug-live", "live-neu", "test-neu", "test-alt", "vergleich-live", "live-alt"];
  assert.equal(zeile({ reste: { zeit: JETZT, geprueft: true, ordner: alle } }), "<strong>6 ließen sich nicht löschen:</strong> " + alle.join(", ") + " – wird weiter versucht");
  assert.equal(zeile({ reste: { zeit: JETZT, geprueft: false, ordner: [] } }), "<strong>nicht geprüft</strong>");
  // nur Kurznamen der festen Liste: kein Pfad, kein Freitext
  const s = erzeugeStatus({ reste: { zeit: JETZT, geprueft: true, ordner: ["/var/lib/unterricks/umzug/abzug-live", "live-neu", "EIO: i/o error"], fehler: "/etc/x", groesse: 5 } });
  assert.deepEqual(s.reste, { zeit: JETZT, geprueft: true, ordner: ["live-neu"] });
  const html = statusHtml(erzeugeStatus({ reste: { zeit: JETZT, geprueft: true, ordner: alle }, umzug: { unlesbar: true } }));
  assert.match(html, /Liegen gebliebene Ordner<\/th><td><strong>6 ließen/);
  assert.match(html, /Prüfbericht nicht lesbar/);
  assert.deepEqual(verboteneFunde(html), []);
});
