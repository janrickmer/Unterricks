// einrichten.mjs – zweiter Teil der Einrichtung (Paket 1.H6, ZIELBILD 4.3/7). Wird von server/einrichten.sh als root gestartet, nachdem Pakete,
// Benutzer, Node und Caddy da sind. Wiederholbar: Nichts Vorhandenes – kein Geheimnis, kein Datenverzeichnis, keine Installationskennung – wird
// überschrieben. Geheimnisse entstehen hier aus dem Zufallsgenerator des Systems und werden nie ausgegeben; Ausgaben nennen nur Schritte.
//
//   node einrichten.mjs --stand <hash> [--aktualisieren] [--container-probe]
// Schritte 100–190; bei einem Fehler steht in zustand/einrichtung.json {zustand: "gescheitert", fehlschritt: {nummer, klasse}}, Ende mit Code 3.
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, symlinkSync, readlinkSync, lstatSync, chmodSync, rmSync, readdirSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { randomBytes, generateKeyPairSync, randomInt } from "node:crypto";
import { istHauptmodul } from "./hauptmodul.mjs";
import { pfade, BENUTZER, NAMEN, INSTANZEN, druckerAdresse } from "./pfade.mjs";
import { erzeugeSys } from "./sys.mjs";
import { systemDateien, SOCKET_ORDNER } from "./einheiten.mjs";
import { caddyfile, aktiveNamen, namenAus } from "./caddy.mjs";
import { vordertuerOffen } from "./vordertuer.mjs";
import { erzeugeCode, hasheCode } from "../freigabe/geheim.mjs";
import { fingerabdruck } from "../sicherung/format.mjs";
import { schreibeAtomar, schreibeStatus } from "../status/schreiben.mjs";
import { baueStand, Schritt, nodeAus, kenntSystemdSocket } from "../ausrollen/ausrollen.mjs";

const HASH = /^[0-9a-f]{40}$/;
const KENNUNG_ZEICHEN = "abcdefghijkmnpqrstuvwxyz23456789";
const leseJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };

/** zufällige Installationskennung „xxxx-xxxx-xxxx“ (kein Geheimnis) */
export const neueKennung = () => Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => KENNUNG_ZEICHEN[randomInt(KENNUNG_ZEICHEN.length)]).join("")).join("-");

/** Verzeichnisse: [Pfad, Eigentümer, Gruppe, Modus]. Datenverzeichnisse werden angelegt, nie geleert. */
export function verzeichnisse(P) {
  return [
    [P.system, "root", "root", 0o755], [P.node, "root", "root", 0o755], [P.caddy, "root", "root", 0o755], [P.chromium, "root", "root", 0o755],
    [P.srv, "root", "root", 0o755], [join(P.srv, "live"), "root", "root", 0o755], [join(P.srv, "test"), "root", "root", 0o755], [join(P.srv, ".bau"), BENUTZER.bau, BENUTZER.bau, 0o700],
    [P.daten, "root", "root", 0o755], [join(P.daten, "live"), BENUTZER.live, BENUTZER.live, 0o700], [join(P.daten, "test"), BENUTZER.test, BENUTZER.test, 0o700],
    [P.zustand, "root", "root", 0o700], [P.status, "root", "root", 0o755],
    [P.systemDienst, "root", BENUTZER.system, 0o750], [P.systemEigen, BENUTZER.system, BENUTZER.system, 0o700], [P.vermerke, BENUTZER.system, BENUTZER.system, 0o700],
    [P.oeffner, BENUTZER.oeffner, BENUTZER.oeffner, 0o700], [P.sicherungen, "root", "root", 0o700],
    [P.etc, "root", "root", 0o751], [join(P.etc, "umzug"), "root", "root", 0o700], [P.caddyDaten, BENUTZER.caddy, BENUTZER.caddy, 0o700],
  ];
}

/*
 * Umgebungsdatei einer Instanz: die Zeile RENDER_MOCK_URL ist kein Geheimnis, sondern folgt aus dem Port ihres Druckers. Eine vorhandene Datei
 * behält jede andere Zeile (SETTINGS_SECRET, SETUP_CODE …) Byte für Byte; nur die Drucker-Zeile wird auf die gültige Adresse gesetzt (bis 1.H6
 * Teil B stand dort die Adresse ohne Pfad, und jeder Druck scheiterte). → neuer Text oder null, wenn nichts zu ändern ist
 */
export function umgebungAngleichen(text, instanz) {
  const soll = "RENDER_MOCK_URL=" + druckerAdresse(instanz);
  const zeilen = String(text).split("\n");
  let gefunden = false;
  const neu = [];
  for (const z of zeilen) {
    if (!z.startsWith("RENDER_MOCK_URL=")) { neu.push(z); continue; }
    if (!gefunden) neu.push(soll);   // eine zweite Drucker-Zeile entfällt
    gefunden = true;
  }
  if (!gefunden) { if (neu.length && neu[neu.length - 1] === "") neu.splice(neu.length - 1, 0, soll); else neu.push(soll, ""); }
  const ergebnis = neu.join("\n");
  return ergebnis === text ? null : ergebnis;
}

function sichereDatei(sys, p, inhalt, besitzer, gruppe, modus) {
  schreibeAtomar(p, inhalt, modus);
  chmodSync(p, modus);
  if (sys.chown(p, besitzer, gruppe, false) !== 0) throw new Schritt(110, "rechte");
}

/** Geheimnisse (Schritt 110): nur anlegen, was fehlt. → nichts (wirft Schritt) */
export async function geheimnisse({ P, sys }) {
  const codesP = join(P.etc, "codes.json");
  let codes = leseJson(codesP);
  if (!codes) {
    if (existsSync(codesP)) throw new Schritt(110, "codes_unlesbar");   // nie überschreiben
    const c = new Set();
    while (c.size < 3) c.add(erzeugeCode());
    const [system, live, test] = [...c];
    codes = { system, live, test };
    sichereDatei(sys, codesP, JSON.stringify(codes) + "\n", "root", "root", 0o600);
  }
  if (new Set([codes.system, codes.live, codes.test]).size !== 3 || ![codes.system, codes.live, codes.test].every((x) => typeof x === "string" && x.replace(/-/g, "").length >= 20)) throw new Schritt(110, "codes_ungueltig");
  for (const i of INSTANZEN) {
    const envP = join(P.etc, i + ".env");
    if (!existsSync(envP)) {
      const inhalt = "# Umgebung der Instanz " + i + " (Paket 1.H6) – Geheimnisse, nur für root und " + BENUTZER[i] + " lesbar.\n" +
        "SETTINGS_SECRET=" + randomBytes(32).toString("base64url") + "\nSETUP_CODE=" + codes[i] + "\nPUBLIC_URL=https://" + NAMEN[i] + "\nRENDER_MOCK_URL=" + druckerAdresse(i) + "\n";
      sichereDatei(sys, envP, inhalt, "root", BENUTZER[i], 0o640);
    } else {
      // vorhandene Datei: nur die Drucker-Zeile angleichen (Schritt 170 startet die Instanz danach ohnehin neu)
      if (!lstatSync(envP).isFile()) throw new Schritt(110, "umgebung");
      const neu = umgebungAngleichen(readFileSync(envP, "utf8"), i);
      if (neu !== null) sichereDatei(sys, envP, neu, "root", BENUTZER[i], 0o640);
      else { chmodSync(envP, 0o640); sys.chown(envP, "root", BENUTZER[i], false); }
    }
  }
  const scP = join(P.systemDienst, "systemcode.json");
  if (!existsSync(scP)) sichereDatei(sys, scP, JSON.stringify(hasheCode(codes.system)) + "\n", "root", BENUTZER.system, 0o640);
  // zwei Umzugs-Schlüsselpaare (1.H7): privater Teil nur hier, öffentlicher auf der Statusseite
  const umzug = [];
  for (const [zweck, typ] of [["signatur", "ed25519"], ["verschluesselung", "x25519"]]) {
    const pem = join(P.etc, "umzug", zweck + ".pem");
    if (!existsSync(pem)) {
      const { privateKey } = generateKeyPairSync(typ);
      sichereDatei(sys, pem, privateKey.export({ type: "pkcs8", format: "pem" }), "root", "root", 0o600);
    }
    const { createPrivateKey, createPublicKey } = await import("node:crypto");
    const roh = Buffer.from(createPublicKey(createPrivateKey(readFileSync(pem))).export({ format: "jwk" }).x, "base64url");
    umzug.push({ zweck, oeffentlich: roh.toString("base64"), fingerabdruck: fingerabdruck(roh) });
  }
  schreibeAtomar(join(P.zustand, "umzug.json"), JSON.stringify({ schluessel: umzug }) + "\n", 0o600);
}

const verweis = (link, ziel) => {
  let jetzt = null; try { jetzt = readlinkSync(link); } catch {}
  if (jetzt === ziel) return;
  const tmp = join(dirname(link), "." + basename(link) + "-" + randomBytes(4).toString("hex"));
  symlinkSync(ziel, tmp); renameSync(tmp, link);
};

export const FIREWALL_DATEI = "nftables.d/unterricks.nft";
/** Regeln mit „nft -c“ prüfen, bevor sie an ihren Ort kommen (Prüfdatei im Zustand der Systemebene, nur root). Wirft Schritt 130. */
export function pruefeFirewall({ sys, P, inhalt }) {
  mkdirSync(P.zustand, { recursive: true, mode: 0o700 });
  const tmp = join(P.zustand, "firewall-pruefen-" + randomBytes(4).toString("hex") + ".nft");
  try {
    writeFileSync(tmp, inhalt, { mode: 0o600, flag: "wx" });
    const r = sys.befehl("nft", ["-c", "-f", tmp], { timeoutMs: 60e3 });
    if (r.code !== 0) throw new Schritt(130, "firewall_ungueltig");
  } finally { try { rmSync(tmp, { force: true }); } catch {} }
}

/**
 * Sockets der Instanzen (Schritt 170; Paket 1.H6C, E31). Der Ordner /run/unterricks/<i> gehört root (Gruppe Caddy, 0750) – nur ein echtes
 * Verzeichnis, sonst Fehlschritt 170 „sockets“ (dann wird dort nichts gelöscht). Neu angelegt wird er – Socket-Einheit und Dienst anhalten (gelingt
 * das nicht: Fehlschritt 170 „anhalten“), Ordner samt Inhalt entfernen, ohne Verweisen zu folgen, neu anlegen (ohne ACLs, die die Instanz früher
 * setzen konnte) –
 *   - für „test“ (Code aus `umbau`) bei jeder Einrichtung: Was immer dort aus der Zeit liegt, als der Ordner der Instanz gehörte (ein Verweis
 *     `test.sock` → `../live/live.sock`, ACLs), verschwindet, bevor systemd den Pfad belegt – auch wenn der alte Prozess nach dem daemon-reload
 *     in Schritt 160 schon unter der neuen Einheit neu gestartet ist und die Socket-Einheit mitgezogen hat, und auch nach einem Revert und einer
 *     erneuten Anwendung dieses Pakets (Sicherheitsprüfung zu 1.H6C);
 *   - für „live“, wenn ihre Socket-Einheit nicht läuft oder im Ordner mehr oder anderes liegt als ihr Socket von systemd (root:uk-caddy).
 * Mit Stand: Socket-Einheit starten, Dienst neu starten (auch für eine neue Node-Version).
 * Ausnahme „live“ mit einem Stand vor 1.H6C (kennt --systemd-socket nicht und startete unter der neuen Einheit nicht): Sie läuft an ihrem alten Socket
 * weiter, bis das Ausrollen sie auf den freigegebenen Stand bringt; beim Neustart dort ersetzt systemd den alten Socket (der Ordner gehört dann schon
 * root – die Instanz kann ihn nicht mehr anfassen). Im Ordner von „live“ liegt nur, was freigegebener Code angelegt hat.
 */
export function instanzSockets({ sys, P, kennt = kenntSystemdSocket }) {
  const aktiv = (e) => { const r = sys.systemctl("is-active", "--quiet", e); return (typeof r === "number" ? r : r && r.code) === 0; };
  const rechte = (ordner) => {
    if (sys.chown(ordner, SOCKET_ORDNER.eigentuemer, BENUTZER.caddy, false) !== 0) throw new Schritt(170, "sockets");
    chmodSync(ordner, SOCKET_ORDNER.modus);
  };
  // im Ordner genau <i>.sock: ein Socket mit Eigentümer und Gruppe des Ordners (eben auf root:uk-caddy gesetzt) – so legt ihn systemd an
  const nurSocketVonSystemd = (ordner, i) => {
    try {
      const o = lstatSync(ordner), namen = readdirSync(ordner);
      if (namen.length !== 1 || namen[0] !== i + ".sock") return false;
      const st = lstatSync(join(ordner, namen[0]));
      return st.isSocket() && st.uid === o.uid && st.gid === o.gid;
    } catch { return false; }
  };
  for (const i of INSTANZEN) {
    const ordner = join(P.sockets, i), einheit = "unterricks-" + i, stand = join(P.srv, i, "aktuell");
    if (!existsSync(ordner)) mkdirSync(ordner, { recursive: true, mode: SOCKET_ORDNER.modus });   // sonst legt ihn tmpfiles an (Schritt 160)
    if (!lstatSync(ordner).isDirectory()) throw new Schritt(170, "sockets");
    rechte(ordner);
    const mitStand = existsSync(join(stand, "server", "start.mjs"));
    const weiter = i === "live" && mitStand && !kennt(stand);
    if (!weiter && (i === "test" || !aktiv(einheit + ".socket") || !nurSocketVonSystemd(ordner, i))) {
      if (sys.systemctl("stop", einheit + ".socket", einheit + ".service") !== 0) throw new Schritt(170, "anhalten");
      // rm aus coreutils folgt keinem Verweis, auch keinem, der während des Löschens entsteht; --one-file-system: nie in eine andere Einhängung
      if (sys.befehl("rm", ["-rf", "--one-file-system", "--", ordner]).code !== 0) throw new Schritt(170, "sockets");
      mkdirSync(ordner, { mode: SOCKET_ORDNER.modus });
      rechte(ordner);
    }
    if (mitStand && !weiter) {
      if (sys.systemctl("start", einheit + ".socket") !== 0) throw new Schritt(170, "socket_" + i);
      sys.systemctl("restart", einheit + ".service");
    }
  }
}

/** ganze zweite Hälfte der Einrichtung */
export async function einrichten({ P = pfade(), sys = erzeugeSys(), stand, aktualisieren = false, containerProbe = false, jetzt = Date.now, namen = null } = {}) {
  if (!HASH.test(String(stand))) throw new Schritt(100, "stand_ungueltig");
  const node = nodeAus(P, join(P.system, stand)) || process.execPath;
  let schritt = 100;
  const s = async (nummer, klasse, f) => { schritt = nummer; try { return await f(); } catch (e) { throw e instanceof Schritt ? e : new Schritt(nummer, klasse); } };

  await s(100, "verzeichnisse", () => {
    for (const [p, b, g, m] of verzeichnisse(P)) {
      if (!existsSync(p)) mkdirSync(p, { recursive: true, mode: m });
      if (!lstatSync(p).isDirectory()) throw new Schritt(100, "kein_ordner");
      chmodSync(p, m);
      if (sys.chown(p, b, g, false) !== 0) throw new Schritt(100, "rechte");
    }
    if (!existsSync(P.installation)) {
      schreibeAtomar(P.installation, JSON.stringify({ kennung: neueKennung(), stand, eingerichtet: jetzt() }) + "\n", 0o644);
    }
  });
  await s(110, "geheimnisse", () => geheimnisse({ P, sys }));
  await s(120, "systemstand", () => {
    const dir = baueStand({ sys, P, ordner: P.system, stand, node, mitBuild: false });
    verweis(join(P.system, "aktuell"), basename(dir));
  });
  await s(130, "systemdateien", () => {
    const etc = join(P.wurzel || "/", "etc");
    for (const [rel, inhalt] of Object.entries(systemDateien({ P, node }))) {
      const p = join(etc, rel);
      mkdirSync(dirname(p), { recursive: true, mode: 0o755 });
      if (existsSync(p) && readFileSync(p, "utf8") === inhalt) continue;
      // Firewall: erst prüfen, dann ablegen – eine ungültige Datei an ihrem Ort ließe nftables beim nächsten Neustart ganz ohne Regeln starten
      if (rel === FIREWALL_DATEI) pruefeFirewall({ sys, P, inhalt });
      schreibeAtomar(p, inhalt, 0o644);
    }
  });
  await s(140, "caddy", async () => {
    const alt = existsSync(P.caddyfile) ? readFileSync(P.caddyfile, "utf8") : null;
    const aktiv = namen || (containerProbe ? new Set() : await aktiveNamen({ bisher: namenAus(alt) }));
    const text = caddyfile({ namen: aktiv, P, vordertuer: vordertuerOffen(P) });   // eine offene Vordertür bleibt offen (2.H1)
    if (alt !== text) schreibeAtomar(P.caddyfile, text, 0o644);
  });
  if (!containerProbe) {
    await s(150, "chromium", () => {
      const sysDir = join(P.system, "aktuell");
      const cli = join(sysDir, "node_modules", "playwright-core", "cli.js");
      const env = { PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", LANG: "C.UTF-8", PLAYWRIGHT_BROWSERS_PATH: P.chromium, DEBIAN_FRONTEND: "noninteractive" };
      // Bibliotheken über apt (root), den Browser selbst lädt der Bau-Benutzer
      if (sys.befehl(node, [cli, "install-deps", "chromium"], { env, timeoutMs: 1800e3 }).code !== 0) throw new Schritt(150, "bibliotheken");
      sys.chown(P.chromium, BENUTZER.bau);
      const r = sys.alsBenutzer({ benutzer: BENUTZER.bau, befehl: node, args: [cli, "install", "chromium"], arbeitsverzeichnis: P.chromium,
        eigenschaften: ["ReadWritePaths=" + P.chromium,
          // "-" vor jedem Pfad: fehlt er, startet die Einheit sonst gar nicht erst (siehe bauEigenschaften in ausrollen.mjs)
          "InaccessiblePaths=" + [P.etc, P.daten, P.sicherungen].map((pfad) => "-" + pfad).join(" "), "Environment=PLAYWRIGHT_BROWSERS_PATH=" + P.chromium + " HOME=" + P.chromium] });
      sys.chown(P.chromium, "root", "root");
      sys.befehl("chmod", ["-R", "u+rwX,go+rX,go-w", P.chromium]);
      if (r.code !== 0) throw new Schritt(150, "browser");
    });
    await s(160, "laden", () => {
      const pruefe = (r, klasse) => { if ((typeof r === "number" ? r : r.code) !== 0) throw new Schritt(160, klasse); };
      pruefe(sys.systemctl("daemon-reload"), "daemon_reload");
      pruefe(sys.befehl("systemd-tmpfiles", ["--create", join(P.wurzel || "/", "etc", "tmpfiles.d", "unterricks.conf")]), "tmpfiles");
      pruefe(sys.befehl("nft", ["-f", join(P.wurzel || "/", "etc", "nftables.d", "unterricks.nft")]), "firewall");
      pruefe(sys.befehl("apparmor_parser", ["-r", "-W", join(P.wurzel || "/", "etc", "apparmor.d", "unterricks-chromium")]), "apparmor");
      sys.systemctl("restart", "systemd-journald");
      // SSH aus und gesperrt (E20)
      sys.systemctl("disable", "--now", "ssh.socket", "ssh.service");
      sys.systemctl("mask", "ssh.socket", "ssh.service");
      // Firewall nach jedem Neustart: nftables lädt /etc/nftables.conf – unsere Regeln dort einbinden
      const conf = join(P.wurzel || "/", "etc", "nftables.conf");
      const zeile = "include \"/etc/nftables.d/unterricks.nft\"\n";
      const alt = existsSync(conf) ? readFileSync(conf, "utf8") : "#!/usr/sbin/nft -f\n";
      if (!alt.includes(zeile)) writeFileSync(conf, alt.replace(/\n?$/, "\n") + zeile, { mode: 0o755 });
      // … und gleich starten: sonst stünde nftables.service bis zum ersten Neustart als „nicht aktiv“ auf der Statusseite (die Regeln sind oben schon
      // geladen; der Start lädt /etc/nftables.conf samt unserer Regeln – derselbe Zustand wie nach einem Neustart; läuft er schon, ändert --now nichts)
      pruefe(sys.systemctl("enable", "--now", "nftables.service"), "firewall");
    });
    await s(170, "starten", () => {
      const ein = ["unterricks-caddy.service", "unterricks-oeffner.service", "unterricks-system.service", "unterricks-druck-live.socket", "unterricks-druck-test.socket",
        "unterricks-ausrollen.timer", "unterricks-sicherung.timer", "unterricks-codes.service", "unterricks-live.socket", "unterricks-test.socket", "unterricks-live.service",
        "unterricks-test.service"];
      if (sys.systemctl("enable", ...ein) !== 0) throw new Schritt(170, "aktivieren");
      for (const e of ["unterricks-oeffner.service", "unterricks-system.service", "unterricks-caddy.service"]) if (sys.systemctl("restart", e) !== 0) throw new Schritt(170, e.replace(/^unterricks-|\.service$/g, ""));
      for (const e of ["unterricks-druck-live.socket", "unterricks-druck-test.socket", "unterricks-ausrollen.timer", "unterricks-sicherung.timer"]) if (sys.systemctl("start", e) !== 0) throw new Schritt(170, "zeitgeber");
      // laufende Drucker und Instanzen mit der (vielleicht neuen) Node-Version neu starten; fehlt ein Stand, baut ihn das Ausrollen
      for (const i of INSTANZEN) sys.systemctl("try-restart", "unterricks-druck-" + i + ".service");
      instanzSockets({ sys, P });
      if (!aktualisieren) { sys.systemctl("start", "--no-block", "unterricks-ausrollen.service"); sys.systemctl("restart", "--no-block", "unterricks-codes.service"); }
    });
  }
  return schritt;
}

function argumente(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--stand") o.stand = argv[++i];
    else if (argv[i] === "--aktualisieren") o.aktualisieren = true;
    else if (argv[i] === "--container-probe") o.containerProbe = true;
    else throw new Error("Unbekannte Angabe");
  }
  return o;
}

if (istHauptmodul(import.meta.url)) {
  process.umask(0o022);
  const P = pfade();
  const zP = join(P.zustand, "einrichtung.json");
  const merke = (w) => { try { mkdirSync(P.zustand, { recursive: true, mode: 0o700 }); schreibeAtomar(zP, JSON.stringify(w) + "\n", 0o600); } catch {} };
  let o;
  try { o = argumente(process.argv.slice(2)); } catch { console.error("Aufruf: node einrichten.mjs --stand <hash> [--aktualisieren] [--container-probe]"); process.exit(2); }
  try {
    await einrichten({ P, ...o });
    merke({ zustand: "abgeschlossen", zeit: Date.now() });
    try { schreibeStatus(P); } catch {}
    console.log("Einrichtung: Schritte 100–170 abgeschlossen.");
  } catch (e) {
    const f = e instanceof Schritt ? { nummer: e.nummer, klasse: e.klasse } : { nummer: 100, klasse: "unbekannt" };
    merke({ zustand: "gescheitert", fehlschritt: f, zeit: Date.now() });
    try { schreibeStatus(P); } catch {}
    console.error("Einrichtung gescheitert bei Schritt " + f.nummer + " (" + f.klasse + ").");
    process.exit(3);
  }
}
