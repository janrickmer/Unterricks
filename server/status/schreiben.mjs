// schreiben.mjs – sammelt die Rohwerte der Systemebene aus ihren Zustandsdateien und schreibt die Statusseite (status.json und index.html)
// über die feste Feldliste (felder.mjs). Läuft als root am Ende jedes Laufs des Zeitgebers „Ausrollen“ (alle zwei Minuten).
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, readdirSync, opendirSync, statfsSync, statSync, lstatSync, openSync, fstatSync, readSync, closeSync, fsyncSync, rmSync, constants } from "node:fs";
import { join, dirname } from "node:path";
import { X509Certificate, randomBytes } from "node:crypto";
import { erzeugeStatus, statusHtml, verboteneFunde, summen } from "./felder.mjs";
import { anzahlStunde } from "../freigabe/fehlversuche.mjs";
import { NAMEN } from "../system/pfade.mjs";
import { MERKZEILE, namenAus } from "../system/caddy.mjs";

const leseJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
/**
 * Kleine JSON-Datei aus einem Ordner, in den ein anderer Benutzer schreibt: geöffnet ohne einem Verweis zu folgen und ohne auf eine Pipe zu
 * warten; nur echte Dateien (geprüft am offenen Deskriptor – kein Austausch zwischen Prüfen und Lesen), höchstens max Bytes. → Wert oder null
 */
export const leseFremd = (p, max = 4096) => {
  const roh = leseFremdRoh(p, max);
  if (!roh) return null;
  try { return JSON.parse(roh.toString("utf8")); } catch { return null; }
};
/**
 * Dasselbe für die Bytes einer Datei → Buffer oder null. Der Puffer ist so groß wie die Datei (höchstens max) – nicht so groß wie die Obergrenze;
 * wächst die Datei zwischen Prüfen und Lesen, gilt sie als unlesbar.
 */
export const leseFremdRoh = (p, max = 4096) => {
  let fd = null;
  try {
    fd = openSync(p, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const st = fstatSync(fd);
    if (!st.isFile() || st.size > max) return null;
    const platz = Math.min(max, st.size) + 1;
    const puffer = Buffer.alloc(platz);
    const n = readSync(fd, puffer, 0, platz, 0);
    return n >= platz ? null : puffer.subarray(0, n);
  } catch { return null; } finally { if (fd !== null) try { closeSync(fd); } catch {} }
};
/**
 * Datei ersetzen, ohne dass ein Leser je eine halbe sieht: neue Datei daneben, dann umbenennen. sync: Inhalt vor dem Umbenennen und danach den
 * Ordner auf die Platte schreiben – für Zustand, der einen Stromausfall überstehen muss (Umzugsbericht mit dem Vermerk über den Tausch). Scheitert
 * nur das Sichern des Ordners, gilt das Schreiben trotzdem (die Datei ist ersetzt; ein Fehler hier ließe einen gelungenen Tausch gescheitert aussehen).
 */
export function schreibeAtomar(p, inhalt, mode = 0o644, { sync = false } = {}) {
  const t = p + "." + randomBytes(6).toString("hex");
  if (!sync) {
    writeFileSync(t, inhalt, { mode, flag: "wx" });   // nie einem vorhandenen Verweis folgen
    renameSync(t, p);
    return;
  }
  let angelegt = false;   // aufräumen nur, was dieser Aufruf selbst angelegt hat
  try {
    const fd = openSync(t, "wx", mode);   // wie oben: nie einem vorhandenen Verweis folgen
    angelegt = true;
    try { writeFileSync(fd, inhalt); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(t, p);
  } catch (e) { if (angelegt) try { rmSync(t, { force: true }); } catch {} throw e; }
  try { const d = openSync(dirname(p), "r"); try { fsyncSync(d); } finally { closeSync(d); } } catch {}
}

/*
 * Ablauf der Zertifikate aus dem Speicher von Caddy. Das Caddyfile legt ihn mit „storage file_system <caddyDaten>“ fest (system/caddy.mjs): Die
 * Zertifikate liegen unter <caddyDaten>/certificates/<Aussteller>/<Name>/<Name>.crt – nicht im Unterordner „caddy“, den Caddy daneben für
 * anderes anlegt (dort suchte diese Funktion zuerst, und die Statusseite zeigte auf dem Server für jeden Namen „noch keines“).
 * Der Ordner gehört uk-caddy, gelesen wird als root: nur echte Ordner (kein Verweis), höchstens AUSSTELLER_MAX Aussteller, jede Datei über
 * leseFremdRoh (kein Verweis, keine Pipe, höchstens ZERTIFIKAT_MAX Bytes). Was nicht passt, gilt als „noch keines“ – nie ein Abbruch.
 */
export const AUSSTELLER_MAX = 20, EINTRAEGE_MAX = 200, ZERTIFIKAT_MAX = 64 * 1024;
const echterOrdner = (p) => { try { return lstatSync(p).isDirectory(); } catch { return false; } };
export function zertifikate(caddyDaten, namen = Object.values(NAMEN)) {
  const gefunden = new Map();
  try {
    const wurzel = join(caddyDaten, "certificates");
    if (echterOrdner(caddyDaten) && echterOrdner(wurzel)) {
      // Einträge einzeln lesen und nach EINTRAEGE_MAX aufhören – ein übernommener Caddy könnte sonst mit sehr vielen Einträgen jeden Lauf bremsen
      const aussteller = [];
      const dir = opendirSync(wurzel);
      try {
        for (let i = 0, e; i < EINTRAEGE_MAX && aussteller.length < AUSSTELLER_MAX && (e = dir.readSync()); i++) if (e.isDirectory()) aussteller.push(e);
      } finally { dir.closeSync(); }
      for (const a of aussteller) for (const n of namen) {
        const ordner = join(wurzel, a.name, n);
        if (!echterOrdner(ordner)) continue;
        const roh = leseFremdRoh(join(ordner, n + ".crt"), ZERTIFIKAT_MAX);
        if (!roh) continue;
        try {
          const ablauf = Date.parse(new X509Certificate(roh).validTo);
          if (Number.isFinite(ablauf) && ablauf > (gefunden.get(n) || 0)) gefunden.set(n, ablauf);
        } catch {}
      }
    }
  } catch {}
  return namen.map((name) => ({ name, ablauf: gefunden.get(name) ?? null }));
}

/** Zeitpunkt des letzten Systemstarts (btime aus /proc/stat) in ms oder null – zeigt auf der Statusseite, dass ein Neustart stattfand */
export function startzeit(datei = "/proc/stat") {
  try { const m = /^btime (\d{9,11})$/m.exec(readFileSync(datei, "utf8")); return m ? Number(m[1]) * 1000 : null; } catch { return null; }
}

/**
 * Prüfbericht des Umzugs (zustand/umzug-bericht.json) → {wert} oder {unlesbar: true}. Nur eine fehlende Datei gilt als leerer Bericht; jeder andere
 * Lesefehler (auch ein einmaliger) und jeder Inhalt, der kein Objekt ist, als unlesbar. Eine Regel für beide Leser: Die Aufträge lehnen dann ab
 * („bericht_unlesbar“, umzug/arten.mjs), und die Statusseite sagt es (1.H8B) – vorher stand dort „Noch kein Umzug gelaufen.“.
 */
export function leseUmzugsbericht(p) {
  let v = null;
  try { v = JSON.parse(readFileSync(p, "utf8")); } catch (e) { if (e && e.code === "ENOENT") return { wert: {} }; }
  return v && typeof v === "object" && !Array.isArray(v) ? { wert: v } : { unlesbar: true };
}

export function plattenProzent(pfad = "/") {
  try { const f = statfsSync(pfad); return Math.round(100 * (1 - f.bavail / f.blocks)); } catch { return null; }
}

/* Wohin unterricks.de zeigt: aus dem Caddyfile, also was wirklich gilt (Merkzeile aus system/caddy.mjs); seit wann: aus dem Vermerk des Auftrags (2.H1) */
function vordertuer(P) {
  let text;
  try { text = readFileSync(P.caddyfile, "utf8"); } catch { return undefined; }
  if (!namenAus(text).has(NAMEN.live)) return undefined;   // ohne Block antwortet unterricks.de gar nicht – weder „live“ noch Umleitung
  const offen = text.includes(MERKZEILE), v = leseJson(join(P.zustand, "vordertuer.json"));
  return { offen, zeit: v && (v.richtung === "hin") === offen ? v.zeit : undefined };
}

/** Rohwerte zusammentragen (rein lesend) */
export function sammle(P, { jetzt = Date.now(), platte = plattenProzent(P.wurzel || "/"), gestartet = startzeit() } = {}) {
  const z = (n) => leseJson(join(P.zustand, n));
  const inst = leseJson(P.installation) || {}, einr = z("einrichtung.json") || {}, aus = z("ausrollen.json") || {}, auf = z("auftraege.json") || {}, si = z("sicherung.json") || {};
  const dl = leseFremd(join(P.daten, "live", "sicherung", "download.json"), 512 * 1024 ** 2);
  const liste = Object.entries(auf.erledigt || {}).map(([nummer, x]) => ({ nummer: Number(nummer), ...x })).sort((a, b) => (b.zeit || 0) - (a.zeit || 0)).slice(0, 10);
  const umzug = z("umzug.json"), { wert: umzugBericht = {}, unlesbar } = leseUmzugsbericht(join(P.zustand, "umzug-bericht.json"));
  return {
    erzeugt: jetzt,
    installation: { kennung: inst.kennung, eingerichtet: inst.eingerichtet, stand: inst.stand, einrichtung: einr.zustand, fehlschritt: einr.fehlschritt },
    server: { gestartet: gestartet ?? undefined },
    reste: aus.reste,
    freigabe: {
      passwort: (leseFremd(join(P.systemEigen, "passwort.json")) ? true : false) ? "festgelegt" : "fehlt",
      fehlversuche: anzahlStunde(leseFremd(join(P.systemEigen, "fehlversuche.json")), jetzt),
      freigegeben: aus.freigegeben,
      wartend: aus.wartend || undefined,
      verworfen: aus.verworfen || undefined,
    },
    system: aus.system,
    vordertuer: vordertuer(P),
    instanzen: aus.instanzen,
    dienste: aus.dienste,
    sicherung: {
      letzte: si.letzte,
      letzterDownload: dl && dl.zeit,
      probe: si.probe ? { ...si.probe, zaehlungen: summen(si.probe.zaehlungen) } : undefined,
    },
    platte: platte === null ? undefined : { prozent: platte },
    zertifikate: zertifikate(P.caddyDaten),
    auftraege: { letzter: liste[0], liste },
    umzug: umzug || unlesbar || umzugBericht.bericht || umzugBericht.test ? { schluessel: umzug?.schluessel, unlesbar, bericht: umzugBericht.bericht, test: umzugBericht.test,
      endgueltig: umzugBericht.endgueltig, spiegel: umzugBericht.spiegel, testBeiseite: umzugBericht.testBeiseite } : undefined,
  };
}

/** Statusseite schreiben → Inhalt (bereinigt). Findet die letzte Sperre etwas Verbotenes, wird nur ein Minimum geschrieben. */
export function schreibeStatus(P, optionen = {}) {
  mkdirSync(P.status, { recursive: true, mode: 0o755 });
  let s = erzeugeStatus(sammle(P, optionen));
  let json = JSON.stringify(s, null, 1), html = statusHtml(s);
  if (verboteneFunde(json).length || verboteneFunde(html).length) {
    s = erzeugeStatus({ erzeugt: s.erzeugt, installation: { kennung: s.installation?.kennung } });
    json = JSON.stringify(s); html = statusHtml(s);
  }
  schreibeAtomar(join(P.status, "status.json"), json + "\n");
  schreibeAtomar(join(P.status, "index.html"), html);
  return s;
}

/** Alter der Statusseite in ms (für Tests) */
export const statusAlter = (P, jetzt = Date.now()) => { try { return jetzt - statSync(join(P.status, "status.json")).mtimeMs; } catch { return null; } };
