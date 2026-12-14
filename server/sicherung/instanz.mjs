// instanz.mjs – env.SICHERUNG für den Worker (Paket 1.H6, ZIELBILD 8): Wiederherstellungsschlüssel erzeugen, Sicherung als verschlüsselten
// Datenstrom herunterladen („ganz“ oder „nur Neues seit dem letzten Download“), Zustand für Einstellungen und Hinweise. Der Worker importiert
// nichts aus server/ – die Laufzeit reicht dieses Objekt über env herein (nur auf dem Server oder mit dem Test-Schalter UNTERRICKS_INSTANZ).
//
// Ablage im Datenverzeichnis der Instanz: sicherung/schluessel.json (nur der öffentliche Teil), sicherung/download.json (letzter vollständiger
// Download: Zeitpunkt, Art, Kennung, Liste der damals enthaltenen Dateien der Ablage). Den privaten Teil sieht die Instanz genau einmal – bei der
// Erzeugung, in der Antwort an die Lehrkraft – und speichert ihn nie.
//
// Ein Download entsteht so: stimmige Abzüge der drei Datenbanken und harte Verweise auf die Dateien der Ablage in einem Wegwerf-Ordner (so
// stört ein gleichzeitiges Löschen nicht), dann Archiv → Verschlüsselung → Strom. Als heruntergeladen zählt er erst, wenn der Strom ganz
// gelesen wurde; bricht der Browser ab, bleibt „zuletzt heruntergeladen“ unverändert.
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, existsSync, linkSync, statSync, createReadStream } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { erzeugeSchluessel, verschluessele, schreibeArchiv, SicherungsFehler } from "./format.mjs";
import { abzugDatenbank, DATENBANKEN } from "./abzug.mjs";

export const WIEDERHERSTELLUNG_URL = "https://system.unterricks.de/wiederherstellung/";
export const INSTANZEN = ["live", "test"];

const leseJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
function schreibeJson(p, wert) {
  const tmp = p + "." + randomBytes(6).toString("hex");
  writeFileSync(tmp, JSON.stringify(wert), { mode: 0o600 });
  renameSync(tmp, p);
}

/**
 * → env.SICHERUNG. instanz: "live" | "test"; daten: Datenverzeichnis; geheimnis: SETTINGS_SECRET der Instanz (gehört in die Sicherung);
 * statusDatei: status.json der Systemebene (letzte Sicherung, Platte, zurückgerollt; fehlt sie, gelten die Werte als unbekannt).
 */
export function erzeugeSicherung({ instanz, daten, geheimnis, statusDatei = "/var/lib/unterricks/status/status.json", jetzt = () => Date.now(), log = console.error }) {
  if (!INSTANZEN.includes(instanz)) throw new Error("Unbekannte Instanz für die Sicherung.");
  const ordner = join(daten, "sicherung");
  mkdirSync(ordner, { recursive: true, mode: 0o700 });
  const sPfad = join(ordner, "schluessel.json"), dPfad = join(ordner, "download.json");
  // Reste abgebrochener Downloads (harter Abbruch) wegräumen
  rmSync(join(ordner, "arbeit"), { recursive: true, force: true });
  let laeuft = false;

  function zustandSystem() {
    const s = leseJson(statusDatei);
    if (!s || typeof s !== "object") return { letzteSicherung: null, plattenProzent: null, zurueckgerollt: false };
    const i = (s.instanzen && s.instanzen[instanz]) || {};
    const ls = instanz === "live" && s.sicherung && s.sicherung.letzte ? s.sicherung.letzte : null;
    return {
      letzteSicherung: ls && Number.isFinite(ls.zeit) ? { zeit: ls.zeit, ok: ls.ok === true } : null,
      plattenProzent: Number.isFinite(s.platte && s.platte.prozent) ? s.platte.prozent : null,
      zurueckgerollt: i.zustand === "zurückgerollt",
    };
  }

  return {
    instanz,
    async zustand() {
      const s = leseJson(sPfad), d = leseJson(dPfad);
      return {
        instanz, uebung: instanz === "test",
        schluessel: s ? { vorhanden: true, erstellt: s.erstellt, fingerabdruck: s.fingerabdruck } : { vorhanden: false, erstellt: null, fingerabdruck: null },
        letzterDownload: d ? { zeit: d.zeit, art: d.art } : null,
        ...zustandSystem(),
        wiederherstellungUrl: WIEDERHERSTELLUNG_URL,
      };
    },
    async schluesselErzeugen() {
      const k = erzeugeSchluessel();
      schreibeJson(sPfad, { oeffentlich: k.oeffentlich, fingerabdruck: k.fingerabdruck, erstellt: jetzt() });
      // ein neuer Schlüssel beginnt eine neue Kette: „nur Neues“ setzt immer auf einen Download mit demselben Schlüssel auf
      rmSync(dPfad, { force: true });
      return { schluessel: k.schluessel, fingerabdruck: k.fingerabdruck };
    },
    async download({ art } = {}) {
      if (art !== "ganz" && art !== "neues") throw new SicherungsFehler("art_ungueltig", "Unbekannte Art der Sicherung.");
      const s = leseJson(sPfad);
      if (!s) throw new SicherungsFehler("kein_schluessel", "Erst einen Wiederherstellungsschlüssel erzeugen.");
      const vorher = leseJson(dPfad);
      if (art === "neues" && !vorher) throw new SicherungsFehler("kein_download", "„Nur Neues“ setzt einen vollständigen Download voraus.");
      if (laeuft) throw new SicherungsFehler("laeuft", "Es läuft schon ein Download der Sicherung.");
      laeuft = true;
      const arbeit = join(ordner, "arbeit", randomBytes(8).toString("hex"));
      try {
        mkdirSync(join(arbeit, "dateien", "objekte"), { recursive: true, mode: 0o700 });
        for (const d of DATENBANKEN) {
          if (existsSync(join(daten, d.name))) abzugDatenbank(join(daten, d.name), join(arbeit, d.name), { ohne: d.ohne });
        }
        // Dateien laut Abzug des Verzeichnisses; harte Verweise halten sie fest, auch wenn die Instanz sie währenddessen ersetzt
        const alle = [];
        if (existsSync(join(arbeit, "dateien", "verzeichnis.sqlite"))) {
          const v = new DatabaseSync(join(arbeit, "dateien", "verzeichnis.sqlite"), { readOnly: true });
          try { for (const z of v.prepare("SELECT datei, groesse FROM objekte ORDER BY datei").all()) alle.push(z.datei); } finally { v.close(); }
        }
        const bekannt = new Set(art === "neues" ? vorher.objekte || [] : []);
        const neu = alle.filter((f) => !bekannt.has(f));
        for (const f of neu) {
          const ab = f.slice(0, 2);
          mkdirSync(join(arbeit, "dateien", "objekte", ab), { recursive: true, mode: 0o700 });
          linkSync(join(daten, "dateien", "objekte", f), join(arbeit, "dateien", "objekte", f));
        }
        const id = randomBytes(12).toString("hex");
        const manifest = Buffer.from(JSON.stringify({ format: 1, instanz, art, id, basis: art === "neues" ? vorher.id : null, erstellt: jetzt(),
          objekte: neu.length, objekteGesamt: alle.length, schluessel: s.fingerabdruck }));
        const umgebung = Buffer.from(JSON.stringify({ SETTINGS_SECRET: geheimnis }));
        const datei = (name) => { const p = join(arbeit, name); return { name, groesse: statSync(p).size, quelle: () => createReadStream(p) }; };
        const eintraege = [
          { name: "manifest.json", groesse: manifest.length, quelle: async function* () { yield manifest; } },
          { name: "umgebung.json", groesse: umgebung.length, quelle: async function* () { yield umgebung; } },
          ...DATENBANKEN.filter((d) => existsSync(join(arbeit, d.name))).map((d) => datei(d.name)),
          ...neu.map((f) => datei("dateien/objekte/" + f)),
        ];
        const it = verschluessele(schreibeArchiv(eintraege), s.oeffentlich)[Symbol.asyncIterator]();
        let fertig = false;
        const aufraeumen = () => { laeuft = false; rmSync(arbeit, { recursive: true, force: true }); };
        const strom = new ReadableStream({
          async pull(c) {
            try {
              const { value, done } = await it.next();
              if (done) {
                // vollständig gelesen: erst jetzt zählt der Download
                if (!fertig) { fertig = true; schreibeJson(dPfad, { zeit: jetzt(), art, id, objekte: alle }); aufraeumen(); }
                c.close(); return;
              }
              c.enqueue(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
            } catch (e) {
              log("Sicherung: Download abgebrochen (" + (e && e.code ? e.code : "Fehler") + ")");
              aufraeumen(); c.error(e);
            }
          },
          async cancel() { try { await it.return?.(); } catch {} aufraeumen(); },
        }, { highWaterMark: 0 });
        const tag = new Date(jetzt()).toISOString().slice(0, 10);
        return { dateiname: "unterricks-" + (instanz === "test" ? "uebungssicherung" : "sicherung") + "-" + tag + "-" + (art === "neues" ? "nur-neues" : "ganz") + ".uksich", strom };
      } catch (e) {
        laeuft = false; rmSync(arbeit, { recursive: true, force: true });
        throw e;
      }
    },
  };
}
