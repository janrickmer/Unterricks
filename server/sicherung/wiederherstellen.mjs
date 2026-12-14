// wiederherstellen.mjs – heruntergeladene Sicherungen öffnen und in ein Verzeichnis zurückspielen (Paket 1.H6, ZIELBILD 8). Läuft auf dem
// Server nur unter dem Benutzer des Öffners (server/freigabe/oeffner.mjs) – nie im Prozess einer Instanz. Jede Datei ist fremde Eingabe:
// Namen aus fester Liste (format.mjs), Größen begrenzt, jede Datei erst neu angelegt (nie überschrieben, nie ein Verweis verfolgt), die
// Datenbanken erst nach der Unversehrtheitsprüfung und nur lesend geöffnet.
//
// Kette: eine ganze Sicherung, danach beliebig viele „nur Neues“, jede mit der Kennung ihres Vorgängers (manifest.basis). Die Reihenfolge
// ergibt sich aus den Manifesten, nicht aus den Dateinamen.
import { mkdirSync, openSync, writeSync, fsyncSync, closeSync, renameSync, rmSync, existsSync, readdirSync, createReadStream } from "node:fs";
import { join, dirname } from "node:path";
import { randomBytes } from "node:crypto";
import { entschluessele, leseArchiv, leseSchluessel, SicherungsFehler, MAX_GESAMT } from "./format.mjs";
import { DATENBANKEN, datenbankHeil, zaehle as zaehleDaten, entferneUnbenutzte } from "./abzug.mjs";

export { zaehleDaten as zaehle };
const fehler = (code, text) => new SicherungsFehler(code, text);
const DB_NAMEN = new Set(DATENBANKEN.map((d) => d.name));

/* Inhalt in eine neue Datei schreiben (O_EXCL, keine Verweise); → Pfad */
async function schreibeNeu(pfad, inhalt) {
  mkdirSync(dirname(pfad), { recursive: true, mode: 0o700 });
  const fd = openSync(pfad, "wx", 0o600);
  try { for await (const b of inhalt) writeSync(fd, b); fsyncSync(fd); } finally { closeSync(fd); }
}

/** Nur das Manifest einer verschlüsselten Datei lesen (bricht danach ab) → manifest */
export async function leseManifest(pfad, schluessel) {
  let manifest = null;
  const stop = new Error("stop");
  try {
    await leseArchiv(entschluessele(createReadStream(pfad), schluessel), async ({ name, inhalt }) => {
      if (name !== "manifest.json") throw fehler("beschaedigt", "Die Sicherung beginnt nicht mit ihrem Manifest.");
      const teile = []; let n = 0;
      for await (const b of inhalt) { n += b.length; if (n > 65536) throw fehler("zu_gross", "Das Manifest ist zu groß."); teile.push(b); }
      manifest = pruefeManifest(JSON.parse(Buffer.concat(teile).toString("utf8")));
      throw stop;
    }, { maxEintrag: 65536 });
  } catch (e) { if (e !== stop) throw e instanceof SyntaxError ? fehler("beschaedigt", "Das Manifest ist kein gültiges JSON.") : e; }
  if (!manifest) throw fehler("beschaedigt", "Die Sicherung enthält kein Manifest.");
  return manifest;
}

function pruefeManifest(m) {
  if (!m || m.format !== 1 || !["ganz", "neues"].includes(m.art) || !/^[0-9a-f]{24}$/.test(String(m.id || "")) || !["live", "test"].includes(m.instanz)) {
    throw fehler("beschaedigt", "Das Manifest der Sicherung ist ungültig.");
  }
  if (m.art === "neues" && !/^[0-9a-f]{24}$/.test(String(m.basis || ""))) throw fehler("beschaedigt", "Dem Manifest fehlt der Vorgänger.");
  return { format: 1, art: m.art, id: m.id, basis: m.art === "neues" ? m.basis : null, instanz: m.instanz, erstellt: Number(m.erstellt) || null };
}

/** Manifeste [{pfad, manifest}] → Reihenfolge der Kette (ganz zuerst) oder Fehler */
export function ordneKette(liste) {
  const ganze = liste.filter((x) => x.manifest.art === "ganz");
  if (ganze.length !== 1) throw fehler("kette", ganze.length ? "Bitte genau eine ganze Sicherung auswählen (dazu beliebig viele „nur Neues“)." : "Es fehlt die ganze Sicherung, auf der „nur Neues“ aufbaut.");
  const instanz = ganze[0].manifest.instanz;
  if (liste.some((x) => x.manifest.instanz !== instanz)) throw fehler("kette", "Die Dateien stammen von verschiedenen Instanzen.");
  const kette = [ganze[0]], rest = liste.filter((x) => x !== ganze[0]);
  while (rest.length) {
    const i = rest.findIndex((x) => x.manifest.basis === kette.at(-1).manifest.id);
    if (i < 0) throw fehler("kette", "Die Dateien „nur Neues“ passen nicht lückenlos an die ganze Sicherung (eine fehlt oder gehört zu einer anderen Kette).");
    kette.push(rest.splice(i, 1)[0]);
  }
  return kette;
}

/**
 * Eine Klartext-Archiv-Quelle in ziel einspielen. Datenbanken ersetzen die vorigen (über eine Zwischendatei), Dateien der Ablage kommen dazu
 * (vorhandene gleichen Namens bleiben – Inhalte sind unveränderlich). → {manifest, umgebung}
 */
export async function spieleEin(klartext, ziel, { maxGesamt = MAX_GESAMT, erwartet = null } = {}) {
  let manifest = null, umgebung = null, erste = true;
  const zw = join(ziel, ".einspielen-" + randomBytes(6).toString("hex"));
  mkdirSync(zw, { recursive: true, mode: 0o700 });
  const neueDateien = [];
  try {
    await leseArchiv(klartext, async ({ name, inhalt }) => {
      if (erste !== (name === "manifest.json")) throw fehler("beschaedigt", "Die Sicherung beginnt nicht mit ihrem Manifest.");
      erste = false;
      if (name === "manifest.json" || name === "umgebung.json") {
        const teile = []; let n = 0;
        for await (const b of inhalt) { n += b.length; if (n > 65536) throw fehler("zu_gross", "Ein Verwaltungseintrag ist zu groß."); teile.push(b); }
        let j;
        try { j = JSON.parse(Buffer.concat(teile).toString("utf8")); } catch { throw fehler("beschaedigt", "Ein Verwaltungseintrag ist kein gültiges JSON."); }
        if (name === "manifest.json") {
          manifest = pruefeManifest(j);
          if (erwartet && manifest.id !== erwartet.id) throw fehler("kette", "Die Datei hat sich seit der Prüfung geändert.");
        } else {
          if (!j || typeof j.SETTINGS_SECRET !== "string" || j.SETTINGS_SECRET.length < 16 || j.SETTINGS_SECRET.length > 512 || Object.keys(j).length !== 1) throw fehler("beschaedigt", "Der Eintrag „umgebung“ ist ungültig.");
          umgebung = j;
        }
        return;
      }
      if (DB_NAMEN.has(name)) { await schreibeNeu(join(zw, name.replace("/", "_")), inhalt); return; }
      const p = join(ziel, name);
      if (existsSync(p)) { for await (const b of inhalt) void b; return; }   // gleiche Datei aus einem früheren Glied der Kette
      const t = join(zw, "obj-" + neueDateien.length);
      await schreibeNeu(t, inhalt);
      neueDateien.push([t, p]);
    }, { maxGesamt });
    if (!manifest) throw fehler("beschaedigt", "Die Sicherung enthält kein Manifest.");
    // erst nach vollständig geprüftem Archiv: an ihren Platz
    for (const [t, p] of neueDateien) { mkdirSync(dirname(p), { recursive: true, mode: 0o700 }); renameSync(t, p); }
    for (const d of DATENBANKEN) {
      const t = join(zw, d.name.replace("/", "_"));
      if (existsSync(t)) {
        mkdirSync(dirname(join(ziel, d.name)), { recursive: true, mode: 0o700 });
        for (const ext of ["-wal", "-shm"]) rmSync(join(ziel, d.name + ext), { force: true });
        renameSync(t, join(ziel, d.name));
      }
    }
    return { manifest, umgebung };
  } finally { rmSync(zw, { recursive: true, force: true }); }
}

/** Nach dem Einspielen der ganzen Kette: unbenutzte Dateien entfernen, Datenbanken auf Unversehrtheit prüfen (erst danach – und nur lesend – öffnen),
    jede Datei gegen das Verzeichnis prüfen, zählen → {zaehlungen, pruefsumme}; wirft „pruefung“ */
export async function pruefeZiel(ziel) {
  for (const d of DATENBANKEN) {
    const p = join(ziel, d.name);
    if (existsSync(p) && !datenbankHeil(p)) throw fehler("pruefung", "Eine Datenbank in der Sicherung ist beschädigt (Unversehrtheitsprüfung).");
  }
  entferneUnbenutzte(ziel);   // erst nach bestandener Prüfung (öffnet das Verzeichnis nur lesend)
  if (!existsSync(join(ziel, "db.sqlite"))) throw fehler("pruefung", "Die Sicherung enthält keine Datenbank.");
  const z = await zaehleDaten(ziel);
  if (z.fehler.length) throw fehler("pruefung", "Die Dateien der Sicherung passen nicht zu ihrem Verzeichnis (" + [...new Set(z.fehler)].join(", ") + ").");
  return z;
}

/**
 * Kette verschlüsselter Dateien mit dem Schlüsseltext in das leere Verzeichnis ziel zurückspielen, prüfen und zählen.
 * → {instanz, glieder, zaehlungen, pruefsumme, umgebung}; Fehler (SicherungsFehler.code): falscher_schluessel, beschaedigt, unvollstaendig,
 * kein_format, kette, name_ungueltig, zu_gross, ziel_nicht_leer, pruefung. Bei jedem Fehler bleibt ziel leer zurück (Inhalt gelöscht).
 */
export async function stelleKetteWieder({ dateien, schluessel, ziel, maxGesamt = MAX_GESAMT }) {
  const s = typeof schluessel === "string" ? leseSchluessel(schluessel) : schluessel;
  mkdirSync(ziel, { recursive: true, mode: 0o700 });
  if (readdirSync(ziel).length) throw fehler("ziel_nicht_leer", "Das Ziel der Wiederherstellung ist nicht leer.");
  try {
    const liste = [];
    for (const pfad of dateien) liste.push({ pfad, manifest: await leseManifest(pfad, s) });
    const kette = ordneKette(liste);
    let umgebung = null;
    for (const g of kette) {
      const r = await spieleEin(entschluessele(createReadStream(g.pfad), s), ziel, { maxGesamt, erwartet: g.manifest });
      if (r.umgebung) umgebung = r.umgebung;
    }
    const z = await pruefeZiel(ziel);
    return { instanz: kette[0].manifest.instanz, glieder: kette.length, zaehlungen: z.zaehlungen, pruefsumme: z.pruefsumme, umgebung };
  } catch (e) {
    for (const f of readdirSync(ziel)) rmSync(join(ziel, f), { recursive: true, force: true });
    throw e;
  }
}
