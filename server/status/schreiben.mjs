// schreiben.mjs – sammelt die Rohwerte der Systemebene aus ihren Zustandsdateien und schreibt die Statusseite (status.json und index.html)
// über die feste Feldliste (felder.mjs). Läuft als root am Ende jedes Laufs des Zeitgebers „Ausrollen“ (alle zwei Minuten).
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, readdirSync, statfsSync, statSync, lstatSync, openSync, fstatSync, readSync, closeSync, constants } from "node:fs";
import { join } from "node:path";
import { X509Certificate, randomBytes } from "node:crypto";
import { erzeugeStatus, statusHtml, verboteneFunde, summen } from "./felder.mjs";
import { NAMEN } from "../system/pfade.mjs";

const leseJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
/**
 * Kleine JSON-Datei aus einem Ordner, in den ein anderer Benutzer schreibt: geöffnet ohne einem Verweis zu folgen und ohne auf eine Pipe zu
 * warten; nur echte Dateien (geprüft am offenen Deskriptor – kein Austausch zwischen Prüfen und Lesen), höchstens max Bytes. → Wert oder null
 */
export const leseFremd = (p, max = 4096) => {
  let fd = null;
  try {
    fd = openSync(p, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const st = fstatSync(fd);
    if (!st.isFile() || st.size > max) return null;
    const puffer = Buffer.alloc(max + 1);
    const n = readSync(fd, puffer, 0, max + 1, 0);
    return n > max ? null : JSON.parse(puffer.subarray(0, n).toString("utf8"));
  } catch { return null; } finally { if (fd !== null) try { closeSync(fd); } catch {} }
};
export function schreibeAtomar(p, inhalt, mode = 0o644) {
  const t = p + "." + randomBytes(6).toString("hex");
  writeFileSync(t, inhalt, { mode, flag: "wx" });   // nie einem vorhandenen Verweis folgen
  renameSync(t, p);
}

/*
 * Ablauf der Zertifikate aus dem Speicher von Caddy. Das Caddyfile legt ihn mit „storage file_system <caddyDaten>“ fest (system/caddy.mjs): Die
 * Zertifikate liegen unter <caddyDaten>/certificates/<Aussteller>/<Name>/<Name>.crt – nicht im Unterordner „caddy“, den Caddy daneben für
 * anderes anlegt (dort suchte diese Funktion zuerst, und die Statusseite zeigte auf dem Server für jeden Namen „noch keines“).
 */
export function zertifikate(caddyDaten, namen = Object.values(NAMEN)) {
  const gefunden = new Map();
  const wurzel = join(caddyDaten, "certificates");
  if (existsSync(wurzel)) {
    for (const aussteller of readdirSync(wurzel)) for (const n of namen) {
      const p = join(wurzel, aussteller, n, n + ".crt");
      try {
        const ablauf = Date.parse(new X509Certificate(readFileSync(p)).validTo);
        if (ablauf > (gefunden.get(n) || 0)) gefunden.set(n, ablauf);
      } catch {}
    }
  }
  return namen.map((name) => ({ name, ablauf: gefunden.get(name) ?? null }));
}

export function plattenProzent(pfad = "/") {
  try { const f = statfsSync(pfad); return Math.round(100 * (1 - f.bavail / f.blocks)); } catch { return null; }
}

/** Rohwerte zusammentragen (rein lesend) */
export function sammle(P, { jetzt = Date.now(), platte = plattenProzent(P.wurzel || "/") } = {}) {
  const z = (n) => leseJson(join(P.zustand, n));
  const inst = leseJson(P.installation) || {}, einr = z("einrichtung.json") || {}, aus = z("ausrollen.json") || {}, auf = z("auftraege.json") || {}, si = z("sicherung.json") || {};
  const fv = leseFremd(join(P.systemEigen, "fehlversuche.json")) || {};
  const dl = leseFremd(join(P.daten, "live", "sicherung", "download.json"), 512 * 1024 ** 2);
  const liste = Object.entries(auf.erledigt || {}).map(([nummer, x]) => ({ nummer: Number(nummer), ...x })).sort((a, b) => (b.zeit || 0) - (a.zeit || 0)).slice(0, 10);
  const umzug = z("umzug.json");
  return {
    erzeugt: jetzt,
    installation: { kennung: inst.kennung, eingerichtet: inst.eingerichtet, stand: inst.stand, einrichtung: einr.zustand, fehlschritt: einr.fehlschritt },
    freigabe: {
      passwort: (leseFremd(join(P.systemEigen, "passwort.json")) ? true : false) ? "festgelegt" : "fehlt",
      fehlversuche: Number(fv.stunde) || 0,
      freigegeben: aus.freigegeben,
      wartend: aus.wartend || undefined,
    },
    system: aus.system,
    instanzen: aus.instanzen,
    sicherung: {
      letzte: si.letzte,
      letzterDownload: dl && dl.zeit,
      probe: si.probe ? { ...si.probe, zaehlungen: summen(si.probe.zaehlungen) } : undefined,
    },
    platte: platte === null ? undefined : { prozent: platte },
    zertifikate: zertifikate(P.caddyDaten),
    auftraege: { letzter: liste[0], liste },
    umzug: umzug ? { schluessel: umzug.schluessel } : undefined,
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
