// Auftrag „vordertuer“ (Paket 2.H1): unterricks.de auf die Instanz „live“ und zurück – Felder der Auftragsdatei, Schutz vor einer leeren Instanz, dauerhafter
// Zustand über Durchgänge und neue Systemebenen hinweg, Rückfall bei gescheitertem Caddy, Anzeige auf Freigabe- und Statusseite. Erfundene Werte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pfade, NAMEN } from "../../server/system/pfade.mjs";
import { caddyfile, aktiveNamen, namenAus, MERKZEILE } from "../../server/system/caddy.mjs";
import { caddyAktualisieren, leseVordertuer, schalteVordertuer, umzugBelegt, vordertuerOffen } from "../../server/system/vordertuer.mjs";
import { erzeugeArten } from "../../server/auftraege/arten.mjs";
import { fuehreAus, pruefeAuftrag } from "../../server/auftraege/auftraege.mjs";
import { schreibeStatus } from "../../server/status/schreiben.mjs";
import { freigabeSeite } from "../../server/freigabe/seiten.mjs";

const KENNUNG = "abcd-efgh-2345", ALLE = new Set(Object.values(NAMEN));
function umgebung({ caddyLaeuft = () => true } = {}) {
  const w = mkdtempSync(join(tmpdir(), "uk-tuer-")), P = pfade(w), aufrufe = [];
  for (const d of [P.zustand, P.status, P.systemDienst, P.daten, dirname(P.caddyfile)]) mkdirSync(d, { recursive: true });
  writeFileSync(P.caddyfile, caddyfile({ namen: ALLE, P }));
  const sys = { systemctl: (...a) => { aufrufe.push(a.join(" ")); return a[0] === "is-active" && !caddyLaeuft() ? 3 : 0; }, befehl: () => ({ code: 0, stdout: "", stderr: "" }), chown: () => 0 };
  const namen = async () => ALLE;
  return { w, P, sys, aufrufe, namen, lies: () => readFileSync(P.caddyfile, "utf8"), ende: () => rmSync(w, { recursive: true, force: true }),
    bericht: (x) => writeFileSync(join(P.zustand, "umzug-bericht.json"), typeof x === "string" ? x : JSON.stringify(x)),
    auftraege: (x) => writeFileSync(join(P.zustand, "auftraege.json"), JSON.stringify({ erledigt: x })) };
}
const datei = (nummer, x = {}) => JSON.stringify({ nummer, art: "vordertuer", installation: KENNUNG, ablauf: "2099-01-01", ...x });

test("Auftragsdatei: „richtung“ ist Pflicht und nur „hin“ oder „zurueck“; andere Zusatzfelder werden abgewiesen", () => {
  const arten = erzeugeArten({ sys: {}, P: pfade("/erfunden"), node: "node" }), p = (x) => pruefeAuftrag("7-vordertuer.json", datei(7, x), { arten, kennung: KENNUNG });
  for (const richtung of ["hin", "zurueck"]) assert.equal(p({ richtung }).ergebnis, "ausfuehren");
  for (const richtung of [undefined, "", "zurück", true, "HIN"]) assert.deepEqual([p({ richtung }).ergebnis, p({ richtung }).klasse], ["abgelehnt", "richtung"]);
  assert.equal(p({ richtung: "hin", avv: "2026-12-16" }).klasse, "unbekanntes_feld");
});

test("„hin“ nur mit belegtem endgültigen Umzug – auch in den beiden Fällen ohne lesbaren Vermerk (Drehbuch, Schritt 6)", () => {
  const faelle = [
    ["nichts gelaufen", false, () => {}],
    ["nur eine Probe", false, (u) => { u.bericht({ bericht: { art: "umzug-probe", ergebnis: "getauscht" } }); u.auftraege({ 4: { art: "umzug-probe", ergebnis: "erledigt" } }); }],
    ["abgebrochen mitten im Tausch", false, (u) => { u.bericht({ bericht: { art: "umzug-endgueltig", ergebnis: "abgebrochen" }, endgueltig: { begonnen: 1, nummer: 7 } }); u.auftraege({ 7: { art: "umzug-endgueltig", ergebnis: "fehler" } }); }],
    ["abgelehnt", false, (u) => { u.bericht({ bericht: { art: "umzug-endgueltig", ergebnis: "abgelehnt" } }); u.auftraege({ 7: { art: "umzug-endgueltig", ergebnis: "abgelehnt" } }); }],
    ["Bericht unlesbar, Auftrag nicht erledigt", false, (u) => { u.bericht("{kaputt"); u.auftraege({ 7: { art: "umzug-endgueltig", ergebnis: "fehler" } }); }],
    ["Ernstfall abgelehnt", false, (u) => writeFileSync(join(u.P.zustand, "ausrollen.json"), JSON.stringify({ ernstfall: { ergebnis: "abgelehnt" } }))],
    ["neu aufgesetzter Server, Sicherung eingespielt, danach ein zweiter Versuch abgelehnt", true, (u) => writeFileSync(join(u.P.zustand, "ausrollen.json"), JSON.stringify({ eingespielt: 1_800_000_000_000, ernstfall: { ergebnis: "abgelehnt" } }))],
    ["getauscht", true, (u) => u.bericht({ endgueltig: { getauscht: 1_800_000_000_000, nummer: 7 } })],
    ["Bericht unlesbar, Auftrag erledigt", true, (u) => { u.bericht("{kaputt"); u.auftraege({ 7: { art: "umzug-endgueltig", ergebnis: "erledigt" } }); }],
    ["nur „begonnen am …“, aber Daten übernommen", true, (u) => { u.bericht({ bericht: { art: "umzug-endgueltig", ergebnis: "getauscht", fehler: "bericht_unlesbar" }, endgueltig: { begonnen: 1, nummer: 7 } }); u.auftraege({ 7: { art: "umzug-endgueltig", ergebnis: "abgelehnt" } }); }],
  ];
  for (const [name, soll, stelle] of faelle) { const u = umgebung(); try { stelle(u); assert.equal(umzugBelegt(u.P), soll, name); } finally { u.ende(); } }
});

test("Auftrag hin und zurück: das Caddyfile wechselt, bleibt über weitere Durchgänge so und ist nach „zurueck“ wieder das alte", async () => {
  const u = umgebung(), { P, sys } = u;
  try {
    const vorher = u.lies(), ordner = join(P.zustand, "auftraege"), zustand = { erledigt: {} };
    mkdirSync(ordner);
    // Caddy-Teil mit festen Namen (der Auftrag selbst fragt den Namensdienst)
    const arten = erzeugeArten({ sys, P, node: "node" });
    const echt = arten.vordertuer.lauf;
    arten.vordertuer.lauf = (k) => echt({ ...k, namen: u.namen });
    const laeuft = async (nummer, x) => { writeFileSync(join(ordner, nummer + "-vordertuer.json"), datei(nummer, x)); await fuehreAus({ ordner, zustand, speichern: () => u.auftraege(zustand.erledigt), arten, kennung: KENNUNG }); return zustand.erledigt[nummer]; };
    // zu früh: abgelehnt, nichts geändert
    let r = await laeuft(8, { richtung: "hin" });
    assert.deepEqual([r.ergebnis, r.klasse], ["abgelehnt", "kein_umzug"]); assert.equal(u.lies(), vorher); assert.equal(leseVordertuer(P), null); assert.deepEqual(u.aufrufe, []);
    // „zurueck“ lehnt nie ab – auch ohne Umzug
    r = await laeuft(9, { richtung: "zurueck" });
    assert.equal(r.ergebnis, "erledigt"); assert.equal(u.lies(), vorher);
    u.bericht({ endgueltig: { getauscht: 1_800_000_000_000, nummer: 7 } });
    r = await laeuft(10, { richtung: "hin" });
    assert.equal(r.ergebnis, "erledigt"); assert.equal(vordertuerOffen(P), true);
    const offen = u.lies(), block = offen.split(/\n(?=\S)/).find((b) => b.startsWith(NAMEN.live + " {"));
    assert.match(block, /import instanz unix\/\S*\/live\/live\.sock/); assert.match(block, /import grund/); assert.ok(!block.includes("redir"), "keine Umleitung mehr");
    assert.ok(u.aufrufe.includes("restart unterricks-caddy.service"));
    // alle anderen Blöcke unverändert
    const andere = (t) => t.split(/\n(?=\S)/).filter((b) => !b.startsWith(NAMEN.live + " {") && !b.startsWith("#"));
    assert.deepEqual(andere(offen), andere(vorher));
    // nächster Durchgang und neue Systemebene (einrichten.mjs, Schritt 140): unverändert, kein Neustart
    assert.equal(await caddyAktualisieren({ sys, P, namen: u.namen }), false);
    assert.equal(caddyfile({ namen: ALLE, P, vordertuer: vordertuerOffen(P) }), offen);
    assert.match(readFileSync(new URL("../../server/system/einrichten.mjs", import.meta.url), "utf8"), /caddyfile\(\{ namen: aktiv, P, vordertuer: vordertuerOffen\(P\) \}\)/);
    r = await laeuft(11, { richtung: "zurueck" });
    assert.equal(r.ergebnis, "erledigt"); assert.equal(u.lies(), vorher); assert.equal(vordertuerOffen(P), false);
    assert.equal(await caddyAktualisieren({ sys, P, namen: u.namen }), false);
  } finally { u.ende(); }
});

test("Startet Caddy nach dem Umschalten nicht, gilt wieder der vorige Zustand und der Auftrag meldet „caddy“", async () => {
  let ok = true;
  const u = umgebung({ caddyLaeuft: () => ok }), { P, sys } = u;
  try {
    const vorher = u.lies();
    ok = false;
    assert.equal(await schalteVordertuer({ P, sys, richtung: "hin", nummer: 8, namen: u.namen }), "caddy");
    assert.equal(u.lies(), vorher); assert.equal(leseVordertuer(P), null, "wie vorher: nie geschaltet");
    assert.equal(u.aufrufe.filter((x) => x.startsWith("restart")).length, 2, "mit dem alten Caddyfile neu gestartet");
    ok = true;
    assert.equal(await schalteVordertuer({ P, sys, richtung: "hin", nummer: 9, namen: u.namen }), true);
    const offen = u.lies(); ok = false;
    assert.equal(await schalteVordertuer({ P, sys, richtung: "zurueck", nummer: 10, namen: u.namen }), "caddy");
    assert.equal(u.lies(), offen); assert.equal(vordertuerOffen(P), true);
  } finally { u.ende(); }
});

test("Beim Umschalten verliert kein Name seinen Block; hat unterricks.de gar keinen, scheitert der Auftrag („name“) und die Statusseite sagt es", async () => {
  const u = umgebung(), { P, sys } = u, niemand = async () => new Set(), seite = () => { schreibeStatus(P, { jetzt: 1 }); return readFileSync(join(P.status, "index.html"), "utf8"); };
  try {
    for (const richtung of ["hin", "zurueck"]) {
      assert.equal(await schalteVordertuer({ P, sys, richtung, nummer: 8, namen: niemand }), true);
      assert.deepEqual(namenAus(u.lies()), namenAus(caddyfile({ namen: ALLE, P }))); assert.equal(u.lies().includes(MERKZEILE), richtung === "hin");
    }
    rmSync(join(P.zustand, "vordertuer.json"));
    const ohne = caddyfile({ namen: new Set([NAMEN.test]), P });
    writeFileSync(P.caddyfile, ohne);
    assert.equal(await schalteVordertuer({ P, sys, richtung: "hin", nummer: 9, namen: niemand }), "name");
    assert.equal(u.lies(), ohne); assert.equal(leseVordertuer(P), null);
    assert.match(seite(), /Vordertür \(unterricks\.de\)<\/th><td><strong>kein Eintrag für unterricks\.de<\/strong><\/td>/);
    rmSync(P.caddyfile); assert.match(seite(), /kein Eintrag für unterricks\.de/);
  } finally { u.ende(); }
});

test("Ist der gespeicherte Zustand nicht lesbar, bleibt unterricks.de, wie es ist – offen wie geschlossen", async () => {
  const u = umgebung(), { P, sys } = u;
  try {
    for (const vordertuer of [false, true]) for (const kaputt of ["{halb", "[]", "null", JSON.stringify({ richtung: "irgendwohin" })]) {
      writeFileSync(P.caddyfile, caddyfile({ namen: ALLE, P, vordertuer }));
      writeFileSync(join(P.zustand, "vordertuer.json"), kaputt);
      assert.equal(leseVordertuer(P), undefined);
      assert.equal(vordertuerOffen(P), vordertuer);
      assert.equal(await caddyAktualisieren({ sys, P, namen: u.namen }), false);
    }
  } finally { u.ende(); }
});

test("Namensdienst gestört: ein Name mit Block behält ihn; „gibt es nicht“ und eine fremde Adresse entfernen ihn", async () => {
  const P = pfade("/erfunden"), bisher = namenAus(caddyfile({ namen: new Set([NAMEN.live, NAMEN.test]), P }));
  assert.deepEqual([...bisher].sort(), [NAMEN.live, NAMEN.test].sort());
  assert.deepEqual([...namenAus(null)], []);
  const mit = async (code, b = bisher) => [...await aktiveNamen({ adressen: new Set(["192.0.2.10"]), bisher: b, aufloesen: async () => { throw Object.assign(new Error(code), { code }); } })].sort();
  for (const c of ["ESERVFAIL", "ETIMEOUT", "ECONNREFUSED", "EREFUSED"]) assert.deepEqual(await mit(c), [NAMEN.live, NAMEN.test].sort(), c);
  assert.deepEqual(await mit("ESERVFAIL", new Set()), [], "ohne Block bekommt er keinen");
  for (const c of ["ENOTFOUND", "ENODATA"]) assert.deepEqual(await mit(c), []);
  assert.deepEqual([...await aktiveNamen({ adressen: new Set(["192.0.2.10"]), bisher, aufloesen: async () => ["198.51.100.1"] })], []);
});

test("Anzeige: Freigabe-Seite nennt die Richtung in Worten, die Statusseite, wohin unterricks.de wirklich zeigt", async () => {
  const seite = (richtung) => freigabeSeite({ passwortGesetzt: true, wartend: { stand: "a".repeat(40), systemebene: true, freigegeben: "b".repeat(40), auftraege: [{ art: "vordertuer", nummer: 8, richtung }] } });
  assert.match(seite("hin"), /<li>vordertuer, Nummer 8 – unterricks\.de zeigt danach dieses System<\/li>/);
  assert.match(seite("zurueck"), /<li>vordertuer, Nummer 8 – unterricks\.de leitet danach wieder auf die alte Adresse um<\/li>/);
  const u = umgebung(), { P, sys } = u, html = () => { schreibeStatus(P, { jetzt: 1_800_000_100_000 }); return readFileSync(join(P.status, "index.html"), "utf8"); };
  try {
    u.auftraege({ 8: { art: "vordertuer", ergebnis: "erledigt", zeit: 1_800_000_000_000 } });
    assert.match(html(), /Vordertür \(unterricks\.de\)<\/th><td>leitet vorläufig auf die alte Adresse um<\/td>/);
    assert.match(html(), /<td>8<\/td><td>vordertuer<\/td><td>erledigt<\/td>/);
    await schalteVordertuer({ P, sys, richtung: "hin", nummer: 8, jetzt: () => 1_800_000_000_000, namen: u.namen });
    assert.match(html(), /Vordertür \(unterricks\.de\)<\/th><td>zeigt die Instanz „live“, seit [^<]+ Uhr<\/td>/);
    assert.deepEqual(JSON.parse(readFileSync(join(P.status, "status.json"), "utf8")).vordertuer, { offen: true, zeit: 1_800_000_000_000 });
    assert.ok(u.lies().includes(MERKZEILE));
    assert.ok(existsSync(join(P.zustand, "vordertuer.json")));
  } finally { u.ende(); }
});
