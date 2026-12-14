// nacht.mjs – Sicherung der Instanz „live“ auf die eigene Platte (Paket 1.H6, ZIELBILD 8; Systemebene, als root vom Zeitgeber gestartet).
// Ein Stand = Verzeichnis unter /var/backups/unterricks/<name>/ mit stimmigen Abzügen der drei Datenbanken (ohne Sperrliste) und den Dateien
// der Ablage. Unveränderte Dateien belegen keinen neuen Platz: Sie werden als harte Verweise aus dem vorigen Stand übernommen (Inhalte der
// Ablage sind unveränderlich, ihr Name ist zufällig). manifest.json hält je Datei Größe und SHA-256 und die Zählungen fest – daran misst die
// Probe-Wiederherstellung. Die Sicherungen sind nicht verschlüsselt (gleiche Platte wie die Daten), lesbar nur für root.
//
// Namen: taeglich-JJJJ-MM-TT (nächtlich) und vor-ausrollen-JJJJMMTTThhmmss (vor jedem Ausrollen nach „live“). Aufbewahrung: die 14 jüngsten
// Tage und von den 8 jüngsten Wochen je der jüngste Stand; von „vor-ausrollen“ die 3 jüngsten, keiner älter als 14 Tage.
import { mkdirSync, readdirSync, renameSync, rmSync, existsSync, statSync, lstatSync, lchownSync, linkSync, readFileSync, writeFileSync, createReadStream, createWriteStream, statfsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { DatabaseSync } from "node:sqlite";
import { abzugDatenbank, datenbankHeil, zaehle, DATENBANKEN, objektPfad, leseStromSicher } from "./abzug.mjs";

export const NAME_RE = /^(taeglich-\d{4}-\d{2}-\d{2}|vor-ausrollen-\d{8}T\d{6})$/;
const leseJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };

export class NachtFehler extends Error { constructor(klasse) { super(klasse); this.klasse = klasse; } }

const shaDatei = (p) => new Promise((ok, nein) => {
  const h = createHash("sha256");
  createReadStream(p).on("data", (b) => h.update(b)).on("error", nein).on("end", () => ok(h.digest("hex")));
});
async function kopiereMitSha(von, nach) {
  const h = createHash("sha256");
  await pipeline(leseStromSicher(von), async function* (q) { for await (const b of q) { h.update(b); yield b; } }, createWriteStream(nach, { flags: "wx", mode: 0o600 }));
  return h.digest("hex");
}

/* Legt SQLite beim Lesen als root -wal/-shm neben der Datenbank der Instanz an (Instanz gerade aus), gehören sie danach wieder der Instanz */
function gehoertDerInstanz(db) {
  let st; try { st = statSync(db); } catch { return; }
  for (const ext of ["-wal", "-shm"]) { try { const x = lstatSync(db + ext); if (x.isFile() && (x.uid !== st.uid || x.gid !== st.gid)) lchownSync(db + ext, st.uid, st.gid); } catch {} }
}

/** Stände im Ziel, neueste zuerst → [{name, art, zeit}] */
export function staende(ziel) {
  if (!existsSync(ziel)) return [];
  return readdirSync(ziel).filter((n) => NAME_RE.test(n) && existsSync(join(ziel, n, "manifest.json")))
    .map((name) => ({ name, art: name.startsWith("taeglich") ? "taeglich" : "vor-ausrollen", zeit: Number(leseJson(join(ziel, name, "manifest.json"))?.erstellt) || 0 }))
    .sort((a, b) => b.zeit - a.zeit);
}

/**
 * Einen Stand anlegen. daten: Datenverzeichnis der Instanz „live“; ziel: /var/backups/unterricks; art: "taeglich" | "vor-ausrollen".
 * → {name, dateien, neu, bytes}; Fehler: NachtFehler mit Klasse (keine_daten, platte, geaendert, abzug).
 */
export async function sichere({ daten, ziel, art = "taeglich", jetzt = Date.now(), freiMin = 1024 ** 3 }) {
  if (!existsSync(join(daten, "db.sqlite"))) throw new NachtFehler("keine_daten");
  mkdirSync(ziel, { recursive: true, mode: 0o700 });
  const d = new Date(jetzt);
  const name = art === "taeglich" ? "taeglich-" + d.toISOString().slice(0, 10) : "vor-ausrollen-" + d.toISOString().slice(0, 19).replace(/[-:]/g, "");
  const fertig = join(ziel, name), neu = join(ziel, ".neu-" + name);
  rmSync(neu, { recursive: true, force: true });
  for (const n of readdirSync(ziel)) if (n.startsWith(".neu-")) rmSync(join(ziel, n), { recursive: true, force: true });   // Reste eines Abbruchs
  const vorher = staende(ziel).find((s) => s.name !== name);
  const vorManifest = vorher ? leseJson(join(ziel, vorher.name, "manifest.json")) : null;
  const vorSha = new Map((vorManifest?.dateien || []).map((x) => [x.name, x]));
  try {
    mkdirSync(join(neu, "dateien", "objekte"), { recursive: true, mode: 0o700 });
    const liste = [];
    try {
      for (const db of DATENBANKEN) {
        if (!existsSync(join(daten, db.name))) continue;
        abzugDatenbank(join(daten, db.name), join(neu, db.name), { ohne: db.ohne });
        gehoertDerInstanz(join(daten, db.name));
        liste.push({ name: db.name, groesse: statSync(join(neu, db.name)).size, sha256: await shaDatei(join(neu, db.name)) });
      }
    } catch { throw new NachtFehler("abzug"); }
    const v = new DatabaseSync(join(neu, "dateien", "verzeichnis.sqlite"), { readOnly: true });
    let objekte;
    try { objekte = v.prepare("SELECT datei, groesse FROM objekte ORDER BY datei").all(); } finally { v.close(); }
    // Platz: was neu kopiert werden muss, plus Reserve
    const brauche = objekte.reduce((s, o) => s + (vorSha.has("dateien/objekte/" + o.datei) ? 0 : Number(o.groesse)), 0);
    try { const f = statfsSync(ziel); if (f.bavail * f.bsize < brauche + freiMin) throw new NachtFehler("platte"); } catch (e) { if (e instanceof NachtFehler) throw e; }
    let neuKopiert = 0, bytes = 0;
    for (const o of objekte) {
      const quelle = objektPfad(daten, o.datei);   // Name aus der Datenbank der Instanz: geprüft, kein Verweis im Pfad
      if (!quelle) throw new NachtFehler("geaendert");
      const rel = "dateien/objekte/" + o.datei, z = join(neu, rel);
      mkdirSync(join(neu, "dateien", "objekte", o.datei.slice(0, 2)), { recursive: true, mode: 0o700 });
      const alt = vorSha.get(rel);
      if (alt && alt.groesse === Number(o.groesse) && existsSync(join(ziel, vorher.name, rel))) {
        linkSync(join(ziel, vorher.name, rel), z);
        liste.push(alt);
      } else {
        let sha;
        try { sha = await kopiereMitSha(quelle, z); } catch { throw new NachtFehler("geaendert"); }
        if (statSync(z).size !== Number(o.groesse)) throw new NachtFehler("geaendert");
        liste.push({ name: rel, groesse: Number(o.groesse), sha256: sha });
        neuKopiert++;
      }
      bytes += Number(o.groesse);
    }
    const z = await zaehle(neu, { dateienPruefen: false });
    if (z.fehler.length) throw new NachtFehler("geaendert");
    writeFileSync(join(neu, "manifest.json"), JSON.stringify({ format: 1, art, erstellt: jetzt, dateien: liste, zaehlungen: z.zaehlungen, pruefsumme: z.pruefsumme }), { mode: 0o600 });
    rmSync(fertig, { recursive: true, force: true });   // derselbe Tag ein zweites Mal: der neue Stand ersetzt den alten
    renameSync(neu, fertig);
    return { name, dateien: liste.length, neu: neuKopiert, bytes };
  } catch (e) {
    rmSync(neu, { recursive: true, force: true });
    throw e instanceof NachtFehler ? e : new NachtFehler("unbekannt");
  }
}

/** ISO-Woche als „JJJJ-Www“ */
function isoWoche(ms) {
  const d = new Date(ms); d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const w1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const w = 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getUTCDay() + 6) % 7)) / 7);
  return d.getUTCFullYear() + "-W" + String(w).padStart(2, "0");
}

/** Welche Stände bleiben? (rein, für Tests) → Set der Namen */
export function behalten(liste, jetzt = Date.now()) {
  const bleibt = new Set();
  const t = liste.filter((s) => s.art === "taeglich").sort((a, b) => b.zeit - a.zeit);
  const tage = new Set();
  for (const s of t) { const tag = new Date(s.zeit).toISOString().slice(0, 10); if (tage.size < 14 && !tage.has(tag)) { tage.add(tag); bleibt.add(s.name); } }
  const wochen = new Set();
  for (const s of t) { const w = isoWoche(s.zeit); if (!wochen.has(w) && wochen.size < 8) { wochen.add(w); bleibt.add(s.name); } }
  liste.filter((s) => s.art === "vor-ausrollen" && jetzt - s.zeit <= 14 * 864e5).sort((a, b) => b.zeit - a.zeit).slice(0, 3).forEach((s) => bleibt.add(s.name));
  return bleibt;
}

/** Aufbewahrung anwenden → Zahl gelöschter Stände */
export function aufbewahren(ziel, jetzt = Date.now()) {
  const liste = staende(ziel), bleibt = behalten(liste, jetzt);
  let n = 0;
  for (const s of liste) if (!bleibt.has(s.name)) { rmSync(join(ziel, s.name), { recursive: true, force: true }); n++; }
  return n;
}

/**
 * Probe-Wiederherstellung: den jüngsten (oder genannten) Stand in den Wegwerf-Bereich arbeit kopieren, Unversehrtheit der Datenbanken,
 * jede Datei gegen ihr SHA-256 im Manifest, Zählungen und Gesamt-Prüfsumme gegen das Manifest; danach arbeit löschen.
 * → {ok, stand, zaehlungen, pruefsumme, fehlerklasse}
 */
export async function probe({ ziel, arbeit, name = null }) {
  const s = name ? { name } : staende(ziel)[0];
  if (!s) return { ok: false, stand: null, fehlerklasse: "keine_sicherung" };
  const quelle = join(ziel, s.name);
  rmSync(arbeit, { recursive: true, force: true });
  mkdirSync(arbeit, { recursive: true, mode: 0o700 });
  try {
    const m = leseJson(join(quelle, "manifest.json"));
    if (!m || !Array.isArray(m.dateien)) return { ok: false, stand: s.name, fehlerklasse: "manifest" };
    for (const e of m.dateien) {
      if (!/^(db\.sqlite|raeume\.sqlite|dateien\/verzeichnis\.sqlite|dateien\/objekte\/[0-9a-f]{2}\/[0-9a-f]{32})$/.test(e.name)) return { ok: false, stand: s.name, fehlerklasse: "manifest" };
      mkdirSync(join(arbeit, e.name, ".."), { recursive: true, mode: 0o700 });
      let sha;
      try { sha = await kopiereMitSha(join(quelle, e.name), join(arbeit, e.name)); } catch { return { ok: false, stand: s.name, fehlerklasse: "datei_fehlt" }; }
      if (sha !== e.sha256) return { ok: false, stand: s.name, fehlerklasse: "pruefsumme" };
    }
    for (const d of DATENBANKEN) if (existsSync(join(arbeit, d.name)) && !datenbankHeil(join(arbeit, d.name))) return { ok: false, stand: s.name, fehlerklasse: "datenbank" };
    const z = await zaehle(arbeit);
    if (z.fehler.length) return { ok: false, stand: s.name, fehlerklasse: "dateien" };
    if (JSON.stringify(z.zaehlungen) !== JSON.stringify(m.zaehlungen) || z.pruefsumme !== m.pruefsumme) return { ok: false, stand: s.name, fehlerklasse: "zaehlung" };
    return { ok: true, stand: s.name, zaehlungen: z.zaehlungen, pruefsumme: z.pruefsumme };
  } finally { rmSync(arbeit, { recursive: true, force: true }); }
}
