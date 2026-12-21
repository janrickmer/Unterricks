// lauf.mjs – Zeitgeber „Sicherung“ (Paket 1.H6; als root, täglich im Nachtfenster): Stand der Instanz „live“ anlegen, Aufbewahrung anwenden,
// einmal im Monat die Probe-Wiederherstellung; Ergebnis (nur Zeitpunkte, Fehlerklassen, Zählungen) für die Statusseite.
import { readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { istHauptmodul } from "../system/hauptmodul.mjs";
import { sichere, aufbewahren, probe, NachtFehler } from "./nacht.mjs";
import { schreibeStatus, schreibeAtomar } from "../status/schreiben.mjs";
import { speichereProbe } from "../ausrollen/lauf.mjs";
import { pfade } from "../system/pfade.mjs";

const leseJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
export const PROBE_ALLE_MS = 30 * 864e5;

export async function nachtlauf({ P = pfade(), jetzt = () => Date.now() } = {}) {
  const sp = join(P.zustand, "sicherung.json");
  const daten = join(P.daten, "live");
  let letzte;
  if (!existsSync(join(daten, "db.sqlite"))) letzte = null;   // noch keine Daten (frisch eingerichtet): nichts zu sichern, kein Fehler
  else {
    try { await sichere({ daten, ziel: P.sicherungen, jetzt: jetzt() }); aufbewahren(P.sicherungen, jetzt()); letzte = { zeit: jetzt(), ok: true }; }
    catch (e) { letzte = { zeit: jetzt(), ok: false, klasse: e instanceof NachtFehler ? e.klasse : "unbekannt" }; }
  }
  // nach einer gelungenen Sicherung: den beim Ernstfall beiseitegelegten (leeren) Bestand von „live“ und den beim Umzug ersetzten (1.H7) entfernen
  if (letzte?.ok) for (const n of readdirSync(P.daten)) if (/^live\.(leer|vor-umzug)-\d+$/.test(n)) rmSync(join(P.daten, n), { recursive: true, force: true });
  const s = leseJson(sp) || {};
  if (letzte) s.letzte = letzte;
  schreibeAtomar(sp, JSON.stringify(s) + "\n", 0o600);
  if (letzte?.ok && (!s.probe || jetzt() - (s.probe.zeit || 0) >= PROBE_ALLE_MS)) {
    speichereProbe(P, await probe({ ziel: P.sicherungen, arbeit: join(P.zustand, "probe") }), jetzt());
  }
  schreibeStatus(P, { jetzt: jetzt() });
}

if (istHauptmodul(import.meta.url)) {
  process.umask(0o077);
  try { await nachtlauf(); } catch (e) { console.error("Sicherung: Lauf abgebrochen (" + (e && e.code ? e.code : "Fehler") + ")"); process.exit(1); }
}
