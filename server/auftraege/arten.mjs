// arten.mjs – die feste Liste der Auftragsarten (Paket 1.H6). Jede Art ist eine Funktion mit festem Ablauf; Parameter aus der Auftragsdatei
// gibt es nicht – außer den festen Zusatzfeldern einer Art (felder). Die Arten des Umzugs (1.H7) stehen in server/umzug/arten.mjs, die Logik
// der Vordertür (2.H1) in server/system/vordertuer.mjs. sys: Befehle des Systems (server/system/sys.mjs).
import { readdirSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { probe } from "../sicherung/nacht.mjs";
import { erzeugeUmzugArten, BERICHT } from "../umzug/arten.mjs";
import { loescheTestBeiseite } from "../umzug/tausch.mjs";
import { leseJson } from "../umzug/daten.mjs";
import { schreibeAtomar } from "../status/schreiben.mjs";
import { RICHTUNGEN, umzugBelegt, schalteVordertuer } from "../system/vordertuer.mjs";

export class AuftragsFehler extends Error { constructor(klasse, bericht) { super(klasse); this.klasse = klasse; this.bericht = bericht; } }

/** Lasttest: Messwerte aus der JSON-Zeile von test/last/last.mjs und der Zusammenfassung von systemd-run → Bericht (nur Zahlen) */
export function lasttestBericht(stdout, stderr = "") {
  const zeile = String(stdout).trim().split("\n").reverse().find((z) => z.startsWith("{"));
  let z = null;
  try { z = zeile ? JSON.parse(zeile) : null; } catch {}
  if (!z) return null;
  const a = z.laengsteAntwortMs || {};
  const sp = z.speicherSpitzeMiB && typeof z.speicherSpitzeMiB === "object" ? Number(z.speicherSpitzeMiB.zusammenZurGleichenZeit) || 0 : 0;
  const m = /Memory peak:\s*([\d.]+)([KMG])/.exec(String(stderr));
  const peak = m ? Number(m[1]) * ({ K: 1 / 1024, M: 1, G: 1024 })[m[2]] : 0;
  return {
    speicherMiB: Math.round(Math.max(sp, peak)),
    antwortMs: Math.max(0, ...Object.values(a).map((x) => Number(x) || 0)),
    fehler: z.ok ? 0 : 1,
    drucke: Number(z.drucke) || 0,
    verbindungen: Number(z.schueler) || 0,
    dauerS: Number(z.dauerSekunden) || 0,
  };
}

/** Wie viele Dienste hat das System beendet (Speicher)? */
function beendeteDienste(sys, einheiten) {
  let n = 0;
  for (const e of einheiten) {
    const r = sys.befehl("systemctl", ["show", e, "-p", "Result", "--value"], { timeoutMs: 10e3 });
    if (r.code === 0 && /oom-kill/.test(r.stdout)) n++;
  }
  return n;
}

export const DIENSTE = ["unterricks-live", "unterricks-test", "unterricks-druck-live", "unterricks-druck-test", "unterricks-system", "unterricks-oeffner", "unterricks-caddy"];

export function erzeugeArten({ sys, P, node }) {
  return {
    ...erzeugeUmzugArten({ sys, P, node }).arten,
    /**
     * Daten der Instanz „test“ leeren: Socket und Dienst anhalten (sonst startete eine Anfrage über den Socket von systemd den Dienst mitten im
     * Leeren wieder, 1.H6C), Datenverzeichnis leeren (bleibt bestehen), beide wieder starten
     */
    "testdaten-loeschen": {
      async lauf() {
        const dir = join(P.daten, "test"), einheiten = ["unterricks-test.socket", "unterricks-test.service"];
        if (sys.befehl("systemctl", ["stop", ...einheiten], { timeoutMs: 60e3 }).code !== 0) throw new AuftragsFehler("anhalten");
        let n = 0, fehler = null;
        try {
          if (existsSync(dir)) for (const f of readdirSync(dir)) { rmSync(join(dir, f), { recursive: true, force: true }); n++; }
          // auch den beiseite gelegten bisherigen Stand (Umzug, 1.H7) – sonst blieben Testdaten bis zu 7 Tage liegen
          loescheTestBeiseite(P);
          // im Umzugsbericht: kein beiseite gelegter Stand mehr, eine importierte Kopie gilt als gelöscht (sonst leerte ihr Verfall die
          // inzwischen neu benutzte Testinstanz ein zweites Mal, und die Statusseite nennte noch ein Löschdatum)
          const pfad = join(P.zustand, BERICHT), x = existsSync(pfad) ? leseJson(pfad) : null;
          if (x && (x.testBeiseite || (x.test && x.test.verfall))) {
            delete x.testBeiseite;
            if (x.test && x.test.verfall) x.test = { ...(Number.isSafeInteger(x.test.importiert) ? { importiert: x.test.importiert } : {}), geloescht: Date.now() };
            schreibeAtomar(pfad, JSON.stringify(x) + "\n", 0o600, { sync: true });   // wie der Umzug selbst (umzug/arten.mjs)
          }
        } catch { fehler = new AuftragsFehler("loeschen", { geloescht: n }); }
        // test startet auch nach einem Fehler beim Löschen wieder
        if (sys.befehl("systemctl", ["start", ...einheiten], { timeoutMs: 60e3 }).code !== 0) throw new AuftragsFehler("starten", { geloescht: n });
        if (fehler) throw fehler;
        return { geloescht: n };
      },
    },
    /**
     * Vordertür (2.H1): unterricks.de auf die Instanz „live“ schalten (richtung „hin“) oder zurück auf die vorläufige Umleitung zur alten Adresse
     * („zurueck“, nur für den Rückweg). „hin“ lehnt ab, solange „live“ die Daten des endgültigen Umzugs nicht hat (kein_umzug); „zurueck“ lehnt nie ab.
     */
    vordertuer: {
      felder: { richtung: (v) => (RICHTUNGEN.includes(v) ? null : "richtung") },
      async lauf({ nummer, auftrag, aktualisieren }) {   // aktualisieren: nur Tests
        if (auftrag.richtung === "hin" && !umzugBelegt(P)) throw Object.assign(new AuftragsFehler("kein_umzug"), { ergebnis: "abgelehnt" });
        const r = await schalteVordertuer({ P, sys, richtung: auftrag.richtung, nummer, aktualisieren });
        if (r !== true) throw new AuftragsFehler(r);
        return null;
      },
    },
    /** Probe-Wiederherstellung sofort (sonst monatlich) */
    "wiederherstellung-proben": {
      async lauf({ speichereProbe }) {
        const r = await probe({ ziel: P.sicherungen, arbeit: join(P.zustand, "probe") });
        speichereProbe?.(r);
        if (!r.ok) throw new AuftragsFehler(r.fehlerklasse || "probe");
        return { fehler: 0 };
      },
    },
    /**
     * Lasttest: dritte, kurzlebige Instanz mit eigenem (vorübergehendem) Benutzer, Wegwerf-Ordnern, erfundenen Daten und ohne Netz nach außen;
     * fährt den Dauerlauf aus 1.H5 (30 Verbindungen, Folienwechsel, Umfragen, fünf PDF-Drucke) mit dem freigegebenen Stand der Instanz „live“.
     * Nach dem Lauf gibt es weder Benutzer noch Dateien (systemd: DynamicUser, PrivateTmp, --collect).
     */
    lasttest: {
      async lauf({ nummer }) {
        const stand = join(P.srv, "live", "aktuell");
        if (!existsSync(join(stand, "test", "last", "last.mjs"))) throw new AuftragsFehler("kein_stand");
        const einheit = "unterricks-lasttest-" + nummer;
        const r = sys.befehl("systemd-run", ["--wait", "--pipe", "--collect", "--unit=" + einheit,
          "-p", "DynamicUser=yes", "-p", "PrivateNetwork=yes", "-p", "PrivateTmp=yes", "-p", "ProtectSystem=strict", "-p", "ProtectHome=yes",
          "-p", "NoNewPrivileges=yes", "-p", "MemoryMax=1300M", "-p", "CPUWeight=50", "-p", "RuntimeMaxSec=900",
          // "-" vor jedem Pfad: fehlt er, startet die Einheit sonst gar nicht erst (siehe bauEigenschaften in ausrollen.mjs)
          "-p", "InaccessiblePaths=" + [P.etc, P.daten, P.sicherungen].map((pfad) => "-" + pfad).join(" "),
          "-p", "WorkingDirectory=" + stand, "-p", "Environment=PLAYWRIGHT_BROWSERS_PATH=" + P.chromium + " HOME=/tmp",
          node, "test/last/last.mjs", "--json"], { timeoutMs: 1000e3 });
        const bericht = lasttestBericht(r.stdout, r.stderr);
        if (!bericht) throw new AuftragsFehler("keine_messwerte");
        bericht.beendet = beendeteDienste(sys, DIENSTE);
        if (r.code !== 0 || bericht.fehler) throw new AuftragsFehler("lauf", bericht);
        return bericht;
      },
    },
  };
}

