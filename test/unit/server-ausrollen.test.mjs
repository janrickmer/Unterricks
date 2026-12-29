// Ausrollen (Paket 1.H6, ZIELBILD 5, E29): zwei Branches in einem Wegwerf-Repository; Systemebene nie aus `umbau`; ein neuer Stand an `live`
// wartet auf Freigabe (mehrere Läufe, nichts übernommen); Vermerke nur mit Passwort und nur für den angezeigten Stand; Probestart scheitert →
// alter Stand bleibt; Nachprüfung scheitert → zurückgerollt (Statusseite); Bau unter dem Bau-Benutzer ohne Installations-Skripte und ohne Zugriff
// auf Geheimnisse; Ernstfall nur in eine leere Instanz „live“. Befehle des Systems (systemctl, chown, systemd-run) sind Attrappen, git ist echt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, readlinkSync, readdirSync, symlinkSync, lstatSync, chmodSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { createRequire, syncBuiltinESMExports } from "node:module";
import net from "node:net";
import { lauf, ernstfall, instanzLeer, versuchen, istNachfahre, pruefeDienste, WIEDERHOLEN_MS, VERSUCHE } from "../../server/ausrollen/lauf.mjs";
import { erzeugeDienst } from "../../server/freigabe/dienst.mjs";
import { leseFremd, schreibeStatus } from "../../server/status/schreiben.mjs";
import { rolleAus, baueStand, leseVermerke, Schritt, holeUeberSocket, probestart } from "../../server/ausrollen/ausrollen.mjs";
import { erzeugeSys } from "../../server/system/sys.mjs";
import { umzugBelegt } from "../../server/system/vordertuer.mjs";
import { pfade, BENUTZER, DIENSTE } from "../../server/system/pfade.mjs";

const git = (dir, ...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "Erfunden", GIT_AUTHOR_EMAIL: "erfunden@example.invalid", GIT_COMMITTER_NAME: "Erfunden", GIT_COMMITTER_EMAIL: "erfunden@example.invalid" } }).trim();

function fakeSys() {
  const echt = erzeugeSys();
  const aufrufe = [];
  return {
    ...echt, aufrufe,
    systemctl: (...a) => { aufrufe.push(["systemctl", ...a]); return 0; },
    chown: (...a) => { aufrufe.push(["chown", ...a]); return 0; },
    alsBenutzer: (o) => {
      aufrufe.push(["alsBenutzer", o.benutzer, o.befehl, ...o.args, "|", ...o.eigenschaften]);
      if (o.befehl === "/usr/bin/tar") return echt.befehl("tar", o.args.filter((x) => x !== "--no-same-owner" && x !== "--no-same-permissions"));
      return { code: 0, stdout: "", stderr: "" };
    },
    starteEinheit: (o) => { aufrufe.push(["starteEinheit", o.benutzer, o.einheit]); return 0; },
  };
}

const umlegenAuf = (P, s) => { rmSync(join(P.srv, "live", "aktuell"), { force: true }); symlinkSync(join("staende", s), join(P.srv, "live", "aktuell")); };

function umgebung() {
  const w = mkdtempSync(join(tmpdir(), "uk-aus-"));
  const P = pfade(w);
  const quelle = join(w, "quelle");
  mkdirSync(join(quelle, "server", "auftraege"), { recursive: true });
  git(w, "init", "-q", "-b", "live", quelle);
  writeFileSync(join(quelle, "server", "einrichten.sh"), "echo erfunden\n");
  writeFileSync(join(quelle, "README.md"), "erfunden\n");
  git(quelle, "add", "-A"); git(quelle, "commit", "-q", "-m", "c1");
  const c1 = git(quelle, "rev-parse", "HEAD");
  git(quelle, "checkout", "-q", "-b", "umbau");
  writeFileSync(join(quelle, "server", "einrichten.sh"), "echo NEU aus umbau\n");
  git(quelle, "commit", "-q", "-am", "c2 (umbau ändert die Systemebene)");
  const c2 = git(quelle, "rev-parse", "HEAD");
  git(quelle, "checkout", "-q", "live");
  mkdirSync(P.zustand, { recursive: true }); mkdirSync(P.systemDienst, { recursive: true }); mkdirSync(P.status, { recursive: true });
  execFileSync("git", ["init", "-q", "--bare", P.repo]);
  writeFileSync(P.installation, JSON.stringify({ kennung: "abcd-efgh-2345", stand: c1, eingerichtet: 1_800_000_000_000 }));
  return { w, P, quelle, c1, c2 };
}

test("zwei Branches: Systemebene nur vom freigegebenen Stand, nie aus `umbau`; neuer Stand an `live` wartet auf Freigabe", async () => {
  const { w, P, quelle, c1, c2 } = umgebung();
  try {
    const sys = fakeSys();
    const system = [], rollen = [];
    let t = 1_800_000_000_000;
    const o = { P, sys, url: quelle, jetzt: () => (t += 1000), caddy: null, arten: {}, dienstPauseMs: 0,
      systemAktualisieren: async ({ stand }) => { system.push(stand); return { ok: true }; },
      rolle: async ({ instanz, stand }) => { rollen.push([instanz, stand]); return { stand, zeit: t, zustand: "läuft" }; } };
    let z = await lauf(o);   // 1. Lauf: Systemebene auf den Stand der Einrichtung
    assert.deepEqual(system, [c1]);
    z = await lauf(o);
    assert.deepEqual(rollen, [["live", c1], ["test", c2]]);
    assert.equal(z.wartend, undefined);
    assert.deepEqual(system, [c1], "nie aus umbau");

    // live bewegen: neuer Stand ändert die Systemebene – ohne Freigabe geschieht nichts
    writeFileSync(join(quelle, "server", "einrichten.sh"), "echo neu an live\n");
    writeFileSync(join(quelle, "server", "auftraege", "7-lasttest.json"), JSON.stringify({ nummer: 7, art: "lasttest", installation: "abcd-efgh-2345", ablauf: "2099-01-01" }));
    // Umzug (1.H7): die Freigabe-Seite zeigt „avv“ und „ersetzen“ – nur in geprüfter Form, sonst nichts aus der Datei
    writeFileSync(join(quelle, "server", "auftraege", "8-umzug-endgueltig.json"), JSON.stringify({ nummer: 8, art: "umzug-endgueltig", installation: "abcd-efgh-2345", ablauf: "2099-01-01", avv: "2026-12-01", ersetzen: true, hinweis: "<b>x</b>" }));
    writeFileSync(join(quelle, "server", "auftraege", "9-umzug-probe.json"), JSON.stringify({ nummer: 9, art: "umzug-probe", installation: "abcd-efgh-2345", ablauf: "2099-01-01", avv: "1.12.2026", ersetzen: "ja" }));
    // Vordertür (2.H1): die Richtung, ebenso nur in geprüfter Form
    for (const [n, richtung] of [[10, "hin"], [11, "zurueck"], [12, "<b>hin</b>"]]) writeFileSync(join(quelle, "server", "auftraege", n + "-vordertuer.json"), JSON.stringify({ nummer: n, art: "vordertuer", installation: "abcd-efgh-2345", ablauf: "2099-01-01", richtung }));
    git(quelle, "add", "-A"); git(quelle, "commit", "-q", "-m", "c3");
    const c3 = git(quelle, "rev-parse", "HEAD");
    for (let i = 0; i < 3; i++) z = await lauf({ ...o, arten: { lasttest: async () => { throw new Error("darf nicht laufen"); } } });
    assert.deepEqual(system, [c1]); assert.deepEqual(rollen.filter(([i]) => i === "live"), [["live", c1]]);
    assert.equal(z.wartend.stand, c3); assert.equal(z.wartend.systemebene, true);
    assert.deepEqual(z.wartend.auftraege, [{ nummer: 10, art: null, richtung: "hin" }, { nummer: 11, art: null, richtung: "zurueck" }, { nummer: 12, art: null },
      { nummer: 7, art: "lasttest" }, { nummer: 8, art: null, avv: "2026-12-01", ersetzen: true }, { nummer: 9, art: null }]);
    const status = JSON.parse(readFileSync(join(P.status, "status.json"), "utf8"));
    assert.equal(status.freigabe.wartend.stand, c3); assert.equal(status.freigabe.passwort, "fehlt");
    assert.match(readFileSync(join(P.status, "index.html"), "utf8"), /wartet auf Freigabe/i);
    const wartend = JSON.parse(readFileSync(join(P.systemDienst, "wartend.json"), "utf8"));
    assert.equal(wartend.stand, c3);

    // Vermerk ohne festgelegtes Passwort → nichts
    mkdirSync(P.vermerke, { recursive: true });
    const vermerk = (inhalt) => writeFileSync(join(P.vermerke, String(t).padStart(13, "0") + "-" + "0123456789ab" + ".json"), JSON.stringify(inhalt));
    vermerk({ art: "freigabe", stand: c3, zeit: t });
    z = await lauf(o);
    assert.notEqual(z.freigegeben, c3); assert.deepEqual(readdirSync(P.vermerke), [], "Vermerk verbraucht");
    // mit Passwort, aber für einen anderen Stand → nichts
    mkdirSync(P.systemEigen, { recursive: true });
    writeFileSync(join(P.systemEigen, "passwort.json"), JSON.stringify({ v: 1 }));
    vermerk({ art: "freigabe", stand: c2, zeit: t });
    z = await lauf(o);
    assert.notEqual(z.freigegeben, c3);
    // falsche Form (Zusatzfeld) → nichts
    vermerk({ art: "freigabe", stand: c3, zeit: t, befehl: "x" });
    z = await lauf(o);
    assert.notEqual(z.freigegeben, c3);
    // richtig → Systemebene, danach live
    vermerk({ art: "freigabe", stand: c3, zeit: t });
    z = await lauf(o);
    assert.equal(z.freigegeben, c3); assert.deepEqual(system, [c1, c3]);
    z = await lauf(o);
    assert.deepEqual(rollen.filter(([i]) => i === "live").at(-1), ["live", c3]);
    assert.ok(!system.includes(c2), "nie aus umbau");
  } finally { rmSync(w, { recursive: true, force: true }); }
});

// Sicherheitsprüfung zu #25: Ein Stand an `live`, der nicht auf dem freigegebenen aufbaut (älter oder fremde Linie), wird nicht zur Freigabe
// angeboten – sonst baute eine Bestätigung die Systemebene zurück (bis zu einer Freigabe-Seite, die nicht mehr funktioniert).
test("live nicht als Nachfahre des freigegebenen Stands: nicht freigebbar, kein Vermerk wirkt; ein Nachfahre wartet wieder", async () => {
  const { w, P, quelle, c1, c2 } = umgebung();
  try {
    const sys = fakeSys();
    const system = [];
    let t = 1_800_000_000_000;
    const o = { P, sys, url: quelle, jetzt: () => (t += 1000), caddy: null, arten: {}, dienstPauseMs: 0,
      systemAktualisieren: async ({ stand }) => { system.push(stand); return { ok: true }; },
      rolle: async ({ stand }) => ({ stand, zeit: t, zustand: "läuft" }) };
    mkdirSync(P.systemEigen, { recursive: true });
    writeFileSync(join(P.systemEigen, "passwort.json"), JSON.stringify({ v: 1 }));
    // c3 auf live, freigegeben
    writeFileSync(join(quelle, "README.md"), "c3\n"); git(quelle, "commit", "-q", "-am", "c3");
    const c3 = git(quelle, "rev-parse", "HEAD");
    let z = await lauf(o); z = await lauf(o);
    assert.equal(z.wartend.stand, c3);
    mkdirSync(P.vermerke, { recursive: true });
    const vermerk = (stand) => writeFileSync(join(P.vermerke, String(t).padStart(13, "0") + "-0123456789ab.json"), JSON.stringify({ art: "freigabe", stand, zeit: t }));
    vermerk(c3); z = await lauf(o); z = await lauf(o);
    assert.equal(z.freigegeben, c3); assert.equal(z.wartend, undefined);
    assert.equal(istNachfahre(sys, P, c1, c3), true); assert.equal(istNachfahre(sys, P, c3, c1), false); assert.equal(istNachfahre(sys, P, c3, c3), true);
    assert.equal(istNachfahre(sys, P, c3, "e".repeat(40)), false, "unbekannter Stand: nein"); assert.equal(istNachfahre(sys, P, "kein hash", c3), false);
    // live zurück auf c1 (älter) – nicht freigebbar, auch nicht mit Vermerk
    git(quelle, "branch", "-f", "live-alt", c1); git(quelle, "update-ref", "refs/heads/live", c1); git(quelle, "checkout", "-q", "-f", "live");
    z = await lauf(o);
    assert.equal(z.wartend, undefined); assert.deepEqual(z.verworfen, { stand: c1, klasse: "kein_nachfahre" });
    vermerk(c1); z = await lauf(o);
    assert.equal(z.freigegeben, c3); assert.deepEqual(system, [c1, c3], "Systemebene nicht zurückgebaut");
    let status = JSON.parse(readFileSync(join(P.status, "status.json"), "utf8"));
    // jeder Lauf sieht nach Diensten und Instanzen (hier gibt es keine Sockets: beide antworten nicht)
    assert.deepEqual(z.dienste.antwort, { live: false, test: false }); assert.deepEqual(status.dienste.antwort, { live: false, test: false });
    assert.deepEqual(status.freigabe.verworfen, { stand: c1, klasse: "kein_nachfahre" }); assert.equal(status.freigabe.wartend, undefined);
    assert.match(readFileSync(join(P.status, "index.html"), "utf8"), /Nicht freigebbar.*baut nicht auf dem freigegebenen Stand auf/);
    const wj = JSON.parse(readFileSync(join(P.systemDienst, "wartend.json"), "utf8"));
    assert.equal(wj.stand, null, "die Freigabe-Seite bietet nichts an"); assert.deepEqual(wj.verworfen, { stand: c1 }, "… nennt aber den Grund");
    // fremde Linie (umbau, c2 – kein Nachfahre von c3) ebenso
    git(quelle, "update-ref", "refs/heads/live", c2);
    z = await lauf(o);
    assert.deepEqual(z.verworfen, { stand: c2, klasse: "kein_nachfahre" });
    // ein Nachfahre von c3 (Rückgängig-Commit) wartet wieder, „nicht freigebbar“ verschwindet
    git(quelle, "update-ref", "refs/heads/live", c3); git(quelle, "checkout", "-q", "-f", "live");
    git(quelle, "revert", "--no-edit", "HEAD");
    const c4 = git(quelle, "rev-parse", "HEAD");
    z = await lauf(o);
    assert.equal(z.wartend.stand, c4); assert.equal(z.verworfen, undefined);
    status = JSON.parse(readFileSync(join(P.status, "status.json"), "utf8"));
    assert.equal(status.freigabe.verworfen, undefined); assert.equal(status.freigabe.wartend.stand, c4);
    assert.equal(JSON.parse(readFileSync(join(P.systemDienst, "wartend.json"), "utf8")).verworfen, undefined);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

/**
 * Umgebung, in der ein neuer Stand c3 an `live` auf Freigabe wartet (Passwort festgelegt). Wie die echte Einrichtung schreibt auch die Attrappe für
 * Schritt 2 am Ende selbst eine Statusseite (dann noch mit der alten Systemebene) – festgehalten in waehrend, dazu wartend.json zu diesem Zeitpunkt.
 */
async function mitWartendem() {
  const u = umgebung(), { P, quelle } = u, sys = fakeSys(), system = [], live = [], waehrend = [];
  let t = 1_800_000_000_000;
  const lies = (...pfad) => JSON.parse(readFileSync(join(...pfad), "utf8"));
  const status = () => lies(P.status, "status.json"), zustand = () => lies(P.zustand, "ausrollen.json");
  const wartend = () => { try { return lies(P.systemDienst, "wartend.json"); } catch { return null; } };   // null: fehlt oder unlesbar
  const o = { P, sys, url: quelle, jetzt: () => (t += 1000), caddy: null, arten: {}, dienstPauseMs: 0,
    systemAktualisieren: async ({ stand }) => { system.push(stand); schreibeStatus(P, { jetzt: t }); waehrend.push({ status: status(), wartend: wartend() }); return { ok: true }; },
    rolle: async ({ instanz, stand }) => { if (instanz === "live") live.push(stand); return { stand, zeit: t, zustand: "läuft" }; } };
  const commit = (text) => { writeFileSync(join(quelle, "README.md"), text + "\n"); git(quelle, "commit", "-q", "-am", text); return git(quelle, "rev-parse", "HEAD"); };
  const bestaetige = (stand) => writeFileSync(join(P.vermerke, String(t).padStart(13, "0") + "-0123456789ab.json"), JSON.stringify({ art: "freigabe", stand, zeit: t }));
  // die Freigabe-Seite, wie ihr Dienst sie aus wartend.json baut
  const seite = async () => {
    const server = createServer(erzeugeDienst({ P, jetzt: () => t, log() {} }));
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    try { return await (await fetch("http://127.0.0.1:" + server.address().port + "/freigabe/")).text(); } finally { server.closeAllConnections(); server.close(); }
  };
  await lauf(o); await lauf(o);   // Systemebene, „live“ und „test“ stehen
  mkdirSync(P.vermerke, { recursive: true }); mkdirSync(P.systemEigen, { recursive: true });
  writeFileSync(join(P.systemEigen, "passwort.json"), JSON.stringify({ v: 1 }));
  const c3 = commit("c3");
  await lauf(o);
  assert.equal(status().freigabe.wartend.stand, c3); assert.equal(wartend().stand, c3);
  const html = await seite();
  assert.match(html, /<h2>Wartender Stand<\/h2>/); assert.match(html, /Diesen Stand freigeben/);
  return { ...u, c3, o, system, live, waehrend, status, wartend, zustand, commit, bestaetige, seite, spring: (ms) => { t += ms; } };
}

// 1.H8B: Nach der Bestätigung stand derselbe Stand bis zum Ende des nächsten Durchgangs weiter als „wartet“ da – auf der Statusseite und samt
// Knopf auf der Freigabe-Seite, am Umschalttag während des ganzen Imports.
test("Bestätigt: Schon der Durchgang, der die Systemebene umstellt, zeigt nichts Wartendes mehr – Statusseite und Freigabe-Seite", async () => {
  const { w, P, c1, c3, o, system, live, waehrend, status, wartend, bestaetige, seite } = await mitWartendem();
  try {
    bestaetige(c3);
    await lauf(o);
    assert.deepEqual(system, [c1, c3]); assert.deepEqual(live, [c1], "„live“ kommt erst im nächsten Durchgang");
    // erste Fassung, in der „Systemebene“ den neuen Stand zeigt
    const s = status();
    assert.equal(s.system.stand, c3); assert.equal(s.freigabe.freigegeben, c3); assert.equal(s.instanzen.live.stand, c1);
    assert.equal(s.freigabe.wartend, undefined);
    assert.match(readFileSync(join(P.status, "index.html"), "utf8"), /Wartet auf Freigabe<\/th><td>nichts<\/td>/);
    // … und schon die Fassung davor, die die Einrichtung selbst schreibt (noch mit der alten Systemebene)
    const e = waehrend.at(-1);
    assert.equal(e.status.freigabe.freigegeben, c3); assert.equal(e.status.system.stand, c1); assert.equal(e.status.freigabe.wartend, undefined);
    assert.deepEqual(e.wartend, { stand: null, freigegeben: c3 }, "die Freigabe-Seite bietet ihn schon während der Umstellung nicht mehr an");
    // Freigabe-Seite: kein Stand, kein Knopf
    assert.deepEqual(wartend(), { stand: null, freigegeben: c3 });
    const html = await seite();
    assert.match(html, /<h2>Kein wartender Stand<\/h2>/); assert.match(html, new RegExp("Zuletzt freigegeben: <span class=\"kennung\">" + c3.slice(0, 12)));
    assert.doesNotMatch(html, /Wartender Stand|Diesen Stand freigeben/);
    await lauf(o);
    assert.deepEqual(live, [c1, c3]); assert.equal(status().freigabe.wartend, undefined); assert.equal(wartend().stand, null);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

// Hielte ein Fehler an dieser Stelle den Durchgang an, käme nie wieder ein Stand auf den Server – auch nicht die Korrektur (zurück ginge es nur
// mit einer Neuinstallation). Jedes Hindernis trifft nur die Datei der Freigabe-Seite und bleibt über den nächsten Durchgang hinweg bestehen.
test("Bestätigt, aber die Anzeige lässt sich nicht löschen: Das Ausrollen läuft trotzdem durch", async () => {
  const fs = createRequire(import.meta.url)("node:fs");
  const hindernisse = {
    // an der Stelle der Datei liegt ein voller Ordner: Das Umbenennen scheitert (auch als root)
    "Umbenennen": ({ P }) => { const p = join(P.systemDienst, "wartend.json"); rmSync(p); mkdirSync(join(p, "belegt"), { recursive: true }); return () => rmSync(p, { recursive: true }); },
    "Schreiben": ({ P }) => {
      const echt = fs.writeFileSync, anfang = join(P.systemDienst, "wartend.json");
      fs.writeFileSync = function (p, ...rest) { if (String(p).startsWith(anfang)) throw Object.assign(new Error("ENOSPC: no space left on device (erfunden)"), { code: "ENOSPC" }); return echt.call(fs, p, ...rest); };
      syncBuiltinESMExports();
      return () => { fs.writeFileSync = echt; syncBuiltinESMExports(); };
    },
    "Besitzer setzen": ({ o }) => { const echt = o.sys.chown; o.sys.chown = (p, ...rest) => { if (p.endsWith("wartend.json")) throw new Error("erfunden"); return echt(p, ...rest); }; return () => { o.sys.chown = echt; }; },
  };
  for (const [name, stelle] of Object.entries(hindernisse)) {
    const u = await mitWartendem(), { w, c1, c3, o, system, live, status, wartend, zustand, bestaetige, seite } = u;
    let weg = null;
    try {
      weg = stelle(u);
      bestaetige(c3);
      await lauf(o);   // endet ohne Fehler
      assert.deepEqual(system, [c1, c3], name);
      assert.equal(zustand().system.stand, c3, name + ": Die neue Systemebene ist vermerkt"); assert.equal(zustand().wartend, undefined, name);
      assert.equal(status().system.stand, c3, name + ": Die Statusseite ist geschrieben"); assert.equal(status().freigabe.wartend, undefined, name);
      // Das Hindernis bleibt: „live“ bekommt den Stand trotzdem. (Schritt 7 schreibt dieselbe Datei nach allem Ausrollen noch einmal und beendet den
      // Durchgang wie bisher mit einem Fehler – so fällt ein dauerhafter Fehler an der stehen bleibenden Statusseite auf.)
      await lauf(o).catch(() => {});
      assert.deepEqual(live, [c1, c3], name); assert.equal(zustand().instanzen.live.stand, c3, name);
      assert.deepEqual(system, [c1, c3], name + ": Die Systemebene wird nicht noch einmal umgestellt");
      weg(); weg = null;
      await lauf(o);
      assert.deepEqual(wartend(), { stand: null, freigegeben: c3 }, name);
      assert.match(await seite(), /<h2>Kein wartender Stand<\/h2>/, name);
    } finally { if (weg) weg(); rmSync(w, { recursive: true, force: true }); }
  }
});

test("Schritt 2 holt einen zuvor gescheiterten Stand nach, während schon ein neuerer wartet: Der neuere bleibt in beiden Anzeigen", async () => {
  const { w, c1, c3, o, system, status, wartend, commit, bestaetige, seite, spring } = await mitWartendem();
  try {
    bestaetige(c3);
    const scheitert = { ...o, systemAktualisieren: async () => ({ ok: false, fehlschritt: { nummer: 12, klasse: "npm_ci" } }) };
    let z = await lauf(scheitert);
    assert.equal(z.system.gescheitert, c3); assert.equal(z.system.stand, c1); assert.equal(status().freigabe.wartend, undefined);
    const c4 = commit("c4");
    z = await lauf(scheitert);
    assert.equal(z.wartend.stand, c4);
    spring(WIEDERHOLEN_MS);
    await lauf(o);
    assert.deepEqual(system, [c1, c3], "nachgeholt wird der freigegebene, nicht der wartende");
    assert.equal(status().system.stand, c3); assert.equal(status().freigabe.wartend.stand, c4); assert.equal(wartend().stand, c4);
    assert.match(await seite(), new RegExp("<h2>Wartender Stand</h2>.*" + c4.slice(0, 12)));
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("rolleAus: Probestart scheitert → alter Stand bleibt; Nachprüfung scheitert → zurückgerollt", async () => {
  const { w, P } = umgebung();
  try {
    const sys = fakeSys();
    const a = "a".repeat(40), b = "b".repeat(40);
    const kennt = (s, ja = true) => { mkdirSync(join(P.srv, "live", "staende", s, "server", "laufzeit"), { recursive: true });
      writeFileSync(join(P.srv, "live", "staende", s, "server", "laufzeit", "einstellungen.mjs"), ja ? 'if (a === "--systemd-socket") {}\n' : 'if (a === "--socket") {}\n'); };
    for (const s of [a, b]) { mkdirSync(join(P.srv, "live", "staende", s, "dist"), { recursive: true }); writeFileSync(join(P.srv, "live", "staende", s, ".fertig"), "{}"); kennt(s); }
    let r = await rolleAus({ sys, P, instanz: "live", stand: a, node: "node", probe: async () => null, pruefe: async () => null });
    assert.equal(r.zustand, "läuft"); assert.equal(readlinkSync(join(P.srv, "live", "aktuell")), join("staende", a));
    // Probestart scheitert
    r = await rolleAus({ sys, P, instanz: "live", stand: b, node: "node", alt: r, probe: async () => "health", pruefe: async () => null });
    assert.equal(r.stand, a); assert.equal(r.fehlschritt.nummer, 20); assert.equal(r.gescheitert, b);
    assert.equal(readlinkSync(join(P.srv, "live", "aktuell")), join("staende", a), "nicht umgelegt");
    // Nachprüfung scheitert nur für b
    r = await rolleAus({ sys, P, instanz: "live", stand: b, node: "node", alt: { stand: a, zustand: "läuft" }, probe: async () => null,
      pruefe: async (sock, dist) => (dist.includes(b) ? "health" : null) });
    assert.equal(r.zustand, "zurückgerollt"); assert.equal(r.stand, a);
    assert.equal(readlinkSync(join(P.srv, "live", "aktuell")), join("staende", a));
    writeFileSync(join(P.zustand, "ausrollen.json"), JSON.stringify({ instanzen: { live: r } }));
    const { schreibeStatus } = await import("../../server/status/schreiben.mjs");
    schreibeStatus(P, { jetzt: 1_800_000_000_000, platte: 10 });
    assert.match(readFileSync(join(P.status, "index.html"), "utf8"), /zurückgerollt/);
    // ein voriger Stand vor 1.H6C startet unter den heutigen Einheiten nicht → kein Zurückrollen auf ihn (gescheitert, Fehlschritt 50)
    kennt(a, false);
    r = await rolleAus({ sys, P, instanz: "live", stand: b, node: "node", alt: { stand: a, zustand: "läuft" }, probe: async () => null,
      pruefe: async (sock, dist) => (dist.includes(b) ? "health" : null) });
    assert.equal(r.zustand, "gescheitert"); assert.equal(r.stand, b); assert.equal(r.fehlschritt.nummer, 50);
    assert.equal(readlinkSync(join(P.srv, "live", "aktuell")), join("staende", b), "nicht auf den alten Stand zurückgelegt");
    umlegenAuf(P, a); kennt(a);
    // vor dem Ausrollen nach live: scheitert die Sicherung, wird nicht umgelegt
    r = await rolleAus({ sys, P, instanz: "live", stand: b, node: "node", alt: { stand: a }, probe: async () => null, pruefe: async () => null, vorSicherung: async () => { throw new Error("voll"); } });
    assert.equal(r.fehlschritt.nummer, 30); assert.equal(readlinkSync(join(P.srv, "live", "aktuell")), join("staende", a));
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("baueStand: npm ci ohne Installations-Skripte unter dem Bau-Benutzer, ohne Zugriff auf Geheimnisse, Daten, Sicherungen; Ergebnis gehört root", async () => {
  const { w, P, quelle, c1 } = umgebung();
  try {
    execFileSync("git", ["--git-dir=" + P.repo, "fetch", "-q", quelle, "+refs/heads/*:refs/heads/*"]);
    const sys = fakeSys();
    const dir = baueStand({ sys, P, ordner: join(P.srv, "test", "staende"), stand: c1, node: "/opt/node/bin/node" });
    assert.ok(existsSync(join(dir, ".fertig")) && existsSync(join(dir, "server", "einrichten.sh")));
    const als = sys.aufrufe.filter((x) => x[0] === "alsBenutzer");
    assert.ok(als.every((x) => x[1] === BENUTZER.bau), "nur als Bau-Benutzer");
    const npm = als.find((x) => x.includes("ci"));
    assert.ok(npm.includes("--ignore-scripts") && npm.includes("--omit=dev"));
    const sperre = npm.find((x) => String(x).startsWith("InaccessiblePaths="));
    // "-" vor jedem Pfad: fehlt er, soll die Einheit trotzdem starten (siehe bauEigenschaften)
    for (const p of [P.etc, P.daten, P.sicherungen]) assert.ok(sperre.split(/[= ]/).includes("-" + p), "gesperrt: " + p);
    assert.ok(als.some((x) => x.includes("build")), "Build als Bau-Benutzer");
    // tar öffnet mit openat2(), das RestrictSUIDSGID= von systemd ganz sperrt: nur fürs Entpacken ist die Sperre aufgehoben (sys.alsBenutzer
    // reicht diese Angaben nach SANDBOX weiter, die spätere gilt – das sieht diese Attrappe nicht); tar läuft ohne -p und ohne Netz, npm und
    // Build behalten die Sperre
    const tarAufruf = als.find((x) => x[2] === "/usr/bin/tar");
    assert.ok(tarAufruf.includes("RestrictSUIDSGID=no"), "Entpacken ohne die Sperre");
    assert.ok(tarAufruf.includes("PrivateNetwork=yes"), "Entpacken ohne Netz");
    const tarAngaben = tarAufruf.slice(3, tarAufruf.indexOf("|"));
    assert.ok(tarAngaben.includes("--no-same-permissions") && !tarAngaben.some((x) => /^-[a-zA-Z]*p[a-zA-Z]*$|^--(preserve|same)-permissions$/.test(String(x))), "tar ohne -p");
    for (const x of als.filter((y) => y[2] !== "/usr/bin/tar")) assert.ok(!x.some((e) => String(e).startsWith("RestrictSUIDSGID=")), "npm und Build mit der Sperre aus SANDBOX");
    assert.ok(sys.aufrufe.some((x) => x[0] === "chown" && x[1] === dir.replace(/\/[^/]+$/, "/.neu-" + c1) && x[2] === "root"), "danach root");
    assert.throws(() => baueStand({ sys, P, ordner: join(P.srv, "test", "staende"), stand: "../x", node: "n" }), (e) => e instanceof Schritt);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("baueStand: ein präparierter Build kann weder root durch einen Verweis schreiben lassen noch etwas für den nächsten Bau hinterlassen", async () => {
  const { w, P, quelle, c1, c2 } = umgebung();
  try {
    execFileSync("git", ["--git-dir=" + P.repo, "fetch", "-q", quelle, "+refs/heads/*:refs/heads/*"]);
    const opfer = join(w, "opfer.txt");
    writeFileSync(opfer, "unverändert\n");
    const heime = [], eigenschaften = [], gesetzt = [];
    const sys = fakeSys();
    const alsEcht = sys.alsBenutzer;
    sys.alsBenutzer = (o) => {
      const env = o.eigenschaften.find((x) => x.startsWith("Environment="));
      const heim = /HOME=(\S+)/.exec(env)[1];
      if (o.args.includes("build")) {
        eigenschaften.push(o.eigenschaften);
        heime.push(heim);
        // „Build“ aus `umbau`: Verweis als Marke, Pipe im Baum, Konfiguration für den nächsten Bau im HOME
        symlinkSync(opfer, join(o.arbeitsverzeichnis, ".fertig"));
        mkdirSync(join(o.arbeitsverzeichnis, "dist"), { recursive: true });
        spawnSync("mkfifo", [join(o.arbeitsverzeichnis, "dist", "version.json")]);
        writeFileSync(join(heim, ".npmrc"), "script-shell=/tmp/erfunden\n");
        // dazu setuid und setgid: eine Datei mit setgid ohne Ausführrecht der Gruppe (chown ließe das Bit stehen), eine mit setuid, ein Ordner
        for (const [name, modus] of [["sgid-datei", 0o2700], ["suid-datei", 0o4755], ["sgid-ordner", 0o2755]]) {
          const p = join(o.arbeitsverzeichnis, "dist", name);
          if (name.endsWith("ordner")) mkdirSync(p); else writeFileSync(p, "#!/bin/sh\n");
          chmodSync(p, modus);
          if (statSync(p).mode & 0o6000) gesetzt.push(name);   // verweigert das Dateisystem die Bits, gibt es hier nichts zu prüfen
        }
      }
      return alsEcht(o);
    };
    const ordner = join(P.srv, "test", "staende");
    const dir = baueStand({ sys, P, ordner, stand: c2, node: "/opt/node/bin/node" });
    assert.equal(readFileSync(opfer, "utf8"), "unverändert\n", "root schreibt nicht durch den Verweis");
    assert.ok(lstatSync(join(dir, ".fertig")).isFile(), "die Marke ist eine echte Datei");
    assert.ok(!existsSync(join(dir, "dist", "version.json")), "Pipe entfernt");
    assert.ok(gesetzt.length > 0, "Probe gelegt: setuid/setgid ließ sich setzen");
    for (const name of gesetzt) assert.equal(statSync(join(dir, "dist", name)).mode & 0o6000, 0, name + ": im fertigen Stand weder setuid noch setgid");
    assert.ok(!existsSync(join(P.srv, ".bau")), "HOME des Baus ist danach weg");
    baueStand({ sys, P, ordner: join(P.srv, "live", "staende"), stand: c1, node: "/opt/node/bin/node" });
    assert.equal(heime.length, 2); assert.notEqual(heime[0], heime[1], "jeder Bau hat ein eigenes HOME");
    for (const e of eigenschaften) {
      const env = e.find((x) => x.startsWith("Environment="));
      assert.ok(env.includes("npm_config_userconfig=/dev/null"), "keine npm-Konfiguration aus HOME");
      assert.ok(e.includes("PrivateNetwork=yes"), "Build ohne Netz");
      assert.ok(e.some((x) => x.startsWith("TemporaryFileSystem=/dev/shm")), "eigenes /dev/shm");
    }
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("Gescheiterter Stand: höchstens drei Versuche, frühestens nach einer Stunde; „live“ nur nach einem Fehler beim Bauen", () => {
  const s = "e".repeat(40), t = 1_800_000_000_000;
  assert.equal(versuchen(undefined, s, t), true);
  assert.equal(versuchen({ gescheitert: "f".repeat(40) }, s, t), true);
  const x = { gescheitert: s, gescheitertZeit: t, versuche: 1, fehlschritt: { nummer: 12, klasse: "npm_ci" } };
  assert.equal(versuchen(x, s, t + 60e3), false, "nicht alle zwei Minuten");
  assert.equal(versuchen(x, s, t + WIEDERHOLEN_MS), true, "nach einer Stunde wieder");
  assert.equal(versuchen({ ...x, versuche: VERSUCHE }, s, t + 10 * WIEDERHOLEN_MS), false, "irgendwann ist Schluss");
  assert.equal(versuchen(x, s, t + WIEDERHOLEN_MS, { nurBau: true }), true);
  assert.equal(versuchen({ ...x, fehlschritt: { nummer: 50, klasse: "health" } }, s, t + WIEDERHOLEN_MS, { nurBau: true }), false, "„live“: kein zweiter Neustart");
});

test("instanzLeer: nur fehlende Datei, fehlende Tabelle oder Zählung 0 gelten als leer – eine beschädigte Datenbank nicht", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-leer-"));
  try {
    assert.equal(instanzLeer(w), true);
    let db = new DatabaseSync(join(w, "db.sqlite")); db.exec("CREATE TABLE andere(x)"); db.close();
    assert.equal(instanzLeer(w), true, "Tabelle fehlt");
    db = new DatabaseSync(join(w, "db.sqlite")); db.exec("CREATE TABLE teacher(id INTEGER PRIMARY KEY)"); db.close();
    assert.equal(instanzLeer(w), true, "Zählung 0");
    writeFileSync(join(w, "db.sqlite"), Buffer.alloc(8192, 7));
    assert.equal(instanzLeer(w), false, "beschädigt → nicht leer");
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("leseFremd: folgt keinem Verweis, wartet auf keine Pipe, liest höchstens max Bytes", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-fremd-"));
  try {
    writeFileSync(join(w, "a.json"), "{\"x\":1}");
    assert.deepEqual(leseFremd(join(w, "a.json")), { x: 1 });
    symlinkSync(join(w, "a.json"), join(w, "v.json"));
    assert.equal(leseFremd(join(w, "v.json")), null);
    spawnSync("mkfifo", [join(w, "p.json")]);
    assert.equal(leseFremd(join(w, "p.json")), null);
    writeFileSync(join(w, "g.json"), JSON.stringify({ x: "y".repeat(5000) }));
    assert.equal(leseFremd(join(w, "g.json"), 4096), null);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("Vermerke: nur feste Form, nur reguläre kleine Dateien, Verweise werden nicht verfolgt", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-verm-"));
  try {
    const s = "c".repeat(40);
    writeFileSync(join(w, "1800000000000-0123456789ab.json"), JSON.stringify({ art: "freigabe", stand: s, zeit: 1 }));
    writeFileSync(join(w, "kaputt.json"), JSON.stringify({ art: "freigabe", stand: s, zeit: 1 }));
    spawnSync("ln", ["-s", "/etc/passwd", join(w, "1800000000001-0123456789ab.json")]);
    assert.deepEqual(leseVermerke(w, { live: s, wartend: s }), { freigabe: s, ernstfall: null });
    writeFileSync(join(w, "1800000000002-0123456789ab.json"), JSON.stringify({ art: "freigabe", stand: s, zeit: 1 }));
    assert.equal(leseVermerke(w, { live: s, wartend: "d".repeat(40) }).freigabe, null, "nur der angezeigte Stand");
    assert.ok(existsSync("/etc/passwd"));
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("Ernstfall: nur in eine leere Instanz „live“, Verweise im bereitgelegten Ordner werden abgewiesen", () => {
  const { w, P } = umgebung();
  try {
    const sys = fakeSys();
    const bereit = (id, mitVerweis = false) => {
      const q = join(P.oeffner, "ernstfall", id); mkdirSync(join(q, "dateien"), { recursive: true });
      const db = new DatabaseSync(join(q, "db.sqlite")); db.exec("CREATE TABLE teacher(id INTEGER); INSERT INTO teacher VALUES (1)"); db.close();
      writeFileSync(join(q, "umgebung.json"), JSON.stringify({ SETTINGS_SECRET: "erfundenes-geheimnis-0123456789" }));
      if (mitVerweis) spawnSync("ln", ["-s", "/etc/shadow", join(q, "dateien", "x")]);
    };
    mkdirSync(P.etc, { recursive: true }); writeFileSync(join(P.etc, "live.env"), "SETTINGS_SECRET=alt-alt-alt-alt-alt\nSETUP_CODE=erfunden-erfunden\n");
    const id1 = "1".repeat(24), id2 = "2".repeat(24), id3 = "3".repeat(24);
    bereit(id3, true);
    assert.equal(ernstfall({ sys, P, id: id3, jetzt: () => 1 }).klasse, "nicht_bereit");
    bereit(id1);
    const r = ernstfall({ sys, P, id: id1, jetzt: () => 1 });
    assert.equal(r.ergebnis, "erledigt");
    assert.ok(!instanzLeer(join(P.daten, "live")));
    assert.match(readFileSync(join(P.etc, "live.env"), "utf8"), /^SETTINGS_SECRET=erfundenes-geheimnis-0123456789$/m);
    assert.match(readFileSync(join(P.etc, "live.env"), "utf8"), /^SETUP_CODE=erfunden-erfunden$/m);
    bereit(id2);
    assert.deepEqual([ernstfall({ sys, P, id: id2, jetzt: () => 1 }).ergebnis], ["abgelehnt"], "nicht in eine volle Instanz");
    assert.ok(!existsSync(join(P.oeffner, "ernstfall", id2)), "Bereitgelegtes gelöscht");
    assert.ok(!existsSync(join(P.daten, "test", "db.sqlite")), "nie nach test");
    // 1.H6C: Socket und Dienst zusammen anhalten und starten – sonst weckte eine Anfrage den Dienst mitten im Austausch
    const sc = sys.aufrufe.filter((a) => a[0] === "systemctl" && /^(stop|start)$/.test(a[1]) && a.some((x) => String(x).startsWith("unterricks-live")));
    assert.ok(sc.length >= 2);
    for (const a of sc) assert.deepEqual(a.slice(2), ["unterricks-live.socket", "unterricks-live.service"], a.join(" "));
  } finally { rmSync(w, { recursive: true, force: true }); }
});

// 1.H6C, Kriterium 5: Auch den Socket der Probe legt systemd an – in einem Ordner, der root gehört. Der geprüfte Stand (für „test“ aus `umbau`)
// kann dort keinen Verweis auf den Socket von „live“ legen; seine Umgebungsdatei kann er lesen, aber nicht ändern.
test("Probestart: Socket von systemd in einem Ordner von root, Umgebung nur lesbar, Einheiten vorher und nachher angehalten, alles weggeräumt", async () => {
  const w = mkdtempSync(join(tmpdir(), "uk-probe-"));
  try {
    const P = pfade(w);
    mkdirSync(P.daten, { recursive: true }); mkdirSync(P.sockets, { recursive: true });
    const pd = join(P.daten, "probe-test"), rd = join(P.sockets, "probe-test"), env = join(P.daten, "probe-test.env");
    mkdirSync(rd); symlinkSync(join(P.sockets, "live"), join(rd, "alt"));   // Reste eines früheren Laufs
    const aufrufe = []; let gesehen = null;
    const sys = {
      systemctl: (...a) => { aufrufe.push(["systemctl", ...a]); return 0; },
      // systemctl show → beide Einheiten stehen; rm: das echte aus coreutils
      befehl: (c, a) => { aufrufe.push([c, ...a]); if (c === "rm") return { code: spawnSync(c, a).status }; return { code: 0, stdout: a[0] === "show" ? "inactive\n" : "", stderr: "" }; },
      chown: (pfad, b, g = b, r = true) => { aufrufe.push(["chown", pfad, b + ":" + g, r]); return 0; },
      starteEinheit: (o) => {
        aufrufe.push(["starteEinheit"]);
        gesehen = { o, rd: statSync(rd).mode & 0o777, rdLeer: readdirSync(rd), env: statSync(env).mode & 0o777, text: readFileSync(env, "utf8") };
        return 0;
      },
    };
    let gefragt = null;
    const r = await probestart({ sys, P, instanz: "test", dir: "/srv/stand", node: "/opt/node", pruefe: async (socket, dist) => { gefragt = [socket, dist]; return null; } });
    assert.equal(r, null);
    const o = gesehen.o;
    assert.equal(o.benutzer, "uk-test"); assert.equal(o.einheit, "unterricks-probe-test");
    assert.ok(o.args.includes("--systemd-socket")); assert.ok(!o.args.includes("--socket"), "kein Socket-Pfad für die Probe");
    assert.equal(o.args[o.args.indexOf("--umgebung") + 1], env);
    assert.deepEqual(o.socket, ["ListenStream=" + join(rd, "s.sock"), "SocketUser=root", "SocketGroup=root", "SocketMode=0600", "RemoveOnStop=yes"]);
    assert.deepEqual(gefragt, [join(rd, "s.sock"), "/srv/stand/dist"], "geprüft wird am Socket von systemd");
    assert.equal(gesehen.rd, 0o700, "Socket-Ordner nur für root"); assert.deepEqual(gesehen.rdLeer, [], "alte Reste weg");
    assert.equal(gesehen.env, 0o640); assert.match(gesehen.text, /^SETTINGS_SECRET=\S{20,}$/m); assert.match(gesehen.text, /^PUBLIC_URL=https:\/\/test\.unterricks\.de$/m);
    const chowns = aufrufe.filter((a) => a[0] === "chown");
    assert.deepEqual(chowns, [["chown", env, "root:uk-test", false], ["chown", pd, "uk-test:uk-test", true]], "Umgebung root:uk-test, nur das Datenverzeichnis gehört der Probe");
    const rw = o.eigenschaften.filter((x) => x.startsWith("ReadWritePaths="));
    assert.deepEqual(rw, ["ReadWritePaths=" + pd]);
    const sperre = o.eigenschaften.find((x) => x.startsWith("InaccessiblePaths=")).slice(18).split(" ");
    for (const pfad of [P.sockets, join(P.daten, "test"), P.etc, P.sicherungen]) assert.ok(sperre.includes("-" + pfad), pfad);
    const stops = aufrufe.filter((a) => a[0] === "systemctl" && a[1] === "stop");
    assert.deepEqual(stops, [["systemctl", "stop", "unterricks-probe-test.socket", "unterricks-probe-test.service"], ["systemctl", "stop", "unterricks-probe-test.socket", "unterricks-probe-test.service"]]);
    assert.ok(aufrufe.findIndex((a) => a[0] === "starteEinheit") > aufrufe.findIndex((a) => a[1] === "stop"), "vorher angehalten");
    for (const pfad of [pd, rd, env]) assert.ok(!existsSync(pfad), "weggeräumt: " + pfad);
    assert.ok(aufrufe.some((a) => a[0] === "rm" && a.includes("--one-file-system") && a.includes(pd) && a.includes(rd)), "gelöscht mit rm aus coreutils");
    // scheitert der Start der Einheit → „start“, aufgeräumt wird trotzdem
    const r2 = await probestart({ sys: { ...sys, starteEinheit: () => 1 }, P, instanz: "test", dir: "/srv/stand", node: "/opt/node", pruefe: async () => null });
    assert.equal(r2, "start");
    for (const pfad of [pd, rd, env]) assert.ok(!existsSync(pfad), "weggeräumt: " + pfad);
    // steht eine Einheit nach dem Anhalten nicht still → „anhalten“: nichts gelöscht, nichts gestartet (Reste bleiben für den nächsten Lauf)
    mkdirSync(pd); writeFileSync(join(pd, "rest"), "x");
    let gestartet = false;
    const zaeh = { ...sys, befehl: (c, a) => (c === "systemctl" && a[0] === "show" && a[3] === "unterricks-probe-test.service" ? { code: 0, stdout: "deactivating\n" } : sys.befehl(c, a)),
      starteEinheit: () => { gestartet = true; return 0; } };
    assert.equal(await probestart({ sys: zaeh, P, instanz: "test", dir: "/srv/stand", node: "/opt/node", pruefe: async () => null }), "anhalten");
    assert.ok(!gestartet); assert.deepEqual(readdirSync(pd), ["rest"], "nichts gelöscht");
    // überlebt die Probe das Anhalten nach dem Lauf, bleibt ihr Datenverzeichnis liegen
    rmSync(pd, { recursive: true }); let laeuft = false;
    const spaet = { ...sys, starteEinheit: () => { laeuft = true; return 0; },
      befehl: (c, a) => (c === "systemctl" && a[0] === "show" && laeuft ? { code: 0, stdout: "active\n" } : sys.befehl(c, a)) };
    assert.equal(await probestart({ sys: spaet, P, instanz: "test", dir: "/srv/stand", node: "/opt/node", pruefe: async () => null }), null);
    assert.ok(existsSync(pd), "nicht gelöscht, solange die Probe läuft");
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("pruefeDienste: inaktive Dienste aus der festen Liste, Antwort von live und test über den Socket (Fehler, Verweis, Zeitgrenze = nein)", async () => {
  const w = mkdtempSync(join(tmpdir(), "uk-dienste-"));
  const server = [];
  try {
    const P = pfade(w);
    for (const i of ["live", "test"]) {
      mkdirSync(join(P.sockets, i), { recursive: true });
      const srv = net.createServer((c) => c.end()); await new Promise((r) => srv.listen(join(P.sockets, i, i + ".sock"), r)); server.push(srv);
    }
    const sys = { systemctl: (...a) => (a[2] === "unterricks-oeffner.service" ? 3 : a[2] === "unterricks-caddy.service" ? { code: 0 } : 0) };
    const gefragt = [];
    const http = async (socket, pfad) => {
      gefragt.push([socket, pfad]);
      if (socket.endsWith("/live/live.sock")) return { status: 200, text: JSON.stringify({ ok: true }) };
      throw new Error("keine Verbindung");
    };
    const r = await pruefeDienste({ sys, P, jetzt: () => 42, http, pauseMs: 0 });
    assert.deepEqual(r, { zeit: 42, inaktiv: ["unterricks-oeffner.service"], antwort: { live: true, test: false } });
    // test antwortet nicht → nach der Pause ein zweiter Versuch, nur für test
    assert.deepEqual(gefragt, [[join(P.sockets, "live", "live.sock"), "/api/health"], [join(P.sockets, "test", "test.sock"), "/api/health"], [join(P.sockets, "test", "test.sock"), "/api/health"]]);
    // eine Instanz, die gerade (neu) startet, und ein Dienst, der gerade anläuft: im zweiten Versuch in Ordnung – kein Ausfall
    let versuch = 0, aktivNachPause = false;
    const startend = await pruefeDienste({ sys: { systemctl: (...a) => (a[2] === "unterricks-live.service" && !aktivNachPause ? 3 : 0) }, P, jetzt: () => 7, pauseMs: 20,
      http: async (socket) => { if (socket.endsWith("/test/test.sock") && versuch++ === 0) { aktivNachPause = true; throw new Error("startet gerade"); } return { status: 200, text: JSON.stringify({ ok: true }) }; } });
    assert.deepEqual(startend, { zeit: 7, inaktiv: [], antwort: { live: true, test: true } });
    // kaputte Antwort, falscher Status, systemctl wirft
    const r2 = await pruefeDienste({ sys: { systemctl: () => { throw new Error("x"); } }, P, jetzt: () => 1, http: async () => ({ status: 200, text: "kein json" }), pauseMs: 0 });
    assert.equal(r2.inaktiv.length, DIENSTE.length); assert.deepEqual(r2.antwort, { live: false, test: false });
    const r3 = await pruefeDienste({ sys: { systemctl: () => 0 }, P, jetzt: () => 1, http: async () => ({ status: 503, text: JSON.stringify({ ok: true }) }), pauseMs: 0 });
    assert.deepEqual(r3, { zeit: 1, inaktiv: [], antwort: { live: false, test: false } });
    // test.sock als Verweis auf den Socket von live: root folgt ihm nicht (seit 1.H6C gehört der Ordner root – die zweite Sicherung bleibt)
    server[1].close(); rmSync(join(P.sockets, "test", "test.sock"), { force: true });
    symlinkSync(join(P.sockets, "live", "live.sock"), join(P.sockets, "test", "test.sock"));
    const r4 = await pruefeDienste({ sys: { systemctl: () => 0 }, P, jetzt: () => 1, http: async () => ({ status: 200, text: JSON.stringify({ ok: true }) }), pauseMs: 0 });
    assert.deepEqual(r4.antwort, { live: true, test: false });
  } finally { for (const srv of server) srv.close(); rmSync(w, { recursive: true, force: true }); }
});

test("holeUeberSocket: harte Gesamtfrist – eine tröpfelnde Antwort hält den Lauf nicht auf", async () => {
  const w = mkdtempSync(join(tmpdir(), "uk-tropfen-"));
  const sock = join(w, "x.sock");
  const zeitgeber = [];
  const srv = net.createServer((c) => {
    c.write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n");
    const t = setInterval(() => { try { c.write("1\r\n \r\n"); } catch {} }, 100); zeitgeber.push(t);
    c.on("error", () => {}); c.on("close", () => clearInterval(t));
  });
  try {
    await new Promise((r) => srv.listen(sock, r));
    const t0 = Date.now();
    const r = await holeUeberSocket(sock, "/api/health", { timeoutMs: 800 });
    assert.equal(r.status, 0); assert.ok(Date.now() - t0 < 3000, "nach der Frist abgebrochen, nicht erst bei Leerlauf");
  } finally { for (const t of zeitgeber) clearInterval(t); srv.close(); rmSync(w, { recursive: true, force: true }); }
});

// 2.H1: Auf einem neu aufgesetzten Server belegt nur die eingespielte Sicherung, dass „live“ Daten hat – ein zweiter Versuch darf den Beleg nicht löschen
test("Ernstfall über den ganzen Lauf: „eingespielt“ bleibt stehen, auch wenn ein zweiter Versuch abgelehnt wird; vorher kein Beleg", async () => {
  const { w, P, quelle } = umgebung();
  try {
    const sys = fakeSys(); let t = 1_800_000_000_000;
    const o = { P, sys, url: quelle, jetzt: () => (t += 1000), caddy: null, arten: {}, dienstPauseMs: 0,
      systemAktualisieren: async () => ({ ok: true }), rolle: async ({ stand }) => ({ stand, zeit: t, zustand: "läuft" }) };
    await lauf(o);
    mkdirSync(P.etc, { recursive: true }); mkdirSync(P.vermerke, { recursive: true });
    const versuch = async (id) => {
      const q = join(P.oeffner, "ernstfall", id); mkdirSync(q, { recursive: true });
      const db = new DatabaseSync(join(q, "db.sqlite")); db.exec("CREATE TABLE teacher(id INTEGER); INSERT INTO teacher VALUES (1)"); db.close();
      writeFileSync(join(q, "umgebung.json"), JSON.stringify({ SETTINGS_SECRET: "erfundenes-geheimnis-0123456789" }));
      writeFileSync(join(P.vermerke, t + "-0123456789ab.json"), JSON.stringify({ art: "ernstfall", id, zeit: t }));
      return lauf(o);
    };
    assert.equal(umzugBelegt(P), false);
    let z = await versuch("1".repeat(24));
    assert.equal(z.ernstfall.ergebnis, "erledigt"); assert.equal(umzugBelegt(P), true);
    z = await versuch("2".repeat(24));
    assert.equal(z.ernstfall.ergebnis, "abgelehnt"); assert.equal(umzugBelegt(P), true);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

// 3.H3 (E45): Schritt 3a vermerkt, was beim Aufräumen liegen geblieben ist – scheitert die Prüfung, steht „nicht geprüft“, nie ein alter Wert
test("Schritt 3a: liegen gebliebene Ordner stehen in ausrollen.json und auf der Statusseite; ein Fehler hält den Lauf nicht an", async () => {
  const { w, P, quelle } = umgebung();
  try {
    let t = 1_800_000_000_000;
    const rollen = [];
    const o = { P, sys: fakeSys(), url: quelle, jetzt: () => (t += 1000), caddy: null, arten: {}, dienstPauseMs: 0,
      systemAktualisieren: async () => ({ ok: true }), rolle: async ({ instanz, stand }) => { rollen.push(instanz); return { stand, zeit: t, zustand: "läuft" }; } };
    await lauf(o);   // Systemebene
    const seite = () => readFileSync(join(P.status, "index.html"), "utf8");
    const gespeichert = () => JSON.parse(readFileSync(join(P.zustand, "ausrollen.json"), "utf8")).reste;
    // die echte Aufräum-Funktion: ein Zwischenordner ist danach weg, die Zeile sagt „keine“
    mkdirSync(join(P.daten, "test.umzug-neu"), { recursive: true });
    let z = await lauf(o);
    assert.equal(z.reste.geprueft, true); assert.deepEqual(z.reste.ordner, []);
    assert.equal(existsSync(join(P.daten, "test.umzug-neu")), false);
    assert.match(seite(), /Liegen gebliebene Ordner<\/th><td>keine \(geprüft /);
    // etwas bleibt liegen
    z = await lauf({ ...o, verfall: async () => ({ verfall: null, spiegel: null, reste: { ordner: ["test-alt", "abzug-live"] } }) });
    assert.deepEqual(gespeichert(), { zeit: z.reste.zeit, geprueft: true, ordner: ["test-alt", "abzug-live"] });
    assert.match(seite(), /<strong>2 ließen sich nicht löschen:<\/strong> test-alt, abzug-live – wird weiter versucht/);
    // Prüfung gescheitert (reste null) oder das Aufräumen selbst wirft: „nicht geprüft“, kein älterer Wert; der Lauf geht weiter
    for (const verfall of [async () => ({ verfall: null, spiegel: null, reste: null }), async () => { throw new Error("erfunden"); },
      // ein Name, den die Statusseite nicht kennt, fiele dort weg – also „nicht geprüft“ statt „keine“
      async () => ({ verfall: null, spiegel: null, reste: { ordner: ["ganz-neu"] } })]) {
      z = await lauf({ ...o, verfall });
      assert.equal(gespeichert().geprueft, false); assert.deepEqual(gespeichert().ordner, []);
      assert.match(seite(), /Liegen gebliebene Ordner<\/th><td><strong>nicht geprüft<\/strong>/);
      assert.ok(z.instanzen.live, "weiter ausgerollt"); assert.ok(z.dienste, "bis zum Ende gelaufen");
    }
    assert.deepEqual(rollen, ["live", "test"]);
  } finally { rmSync(w, { recursive: true, force: true }); }
});
