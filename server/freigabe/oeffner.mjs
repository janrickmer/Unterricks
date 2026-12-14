// oeffner.mjs – öffnet hochgeladene Sicherungen (Paket 1.H6, ZIELBILD 8). Eigener Dienst unter dem Benutzer uk-oeffner – ohne Zugriff auf Daten,
// Schlüssel und Sicherungen von „live“ und ohne Netz. Er bekommt vom Dienst der Systemseiten nur den bereits entschlüsselten Archiv-Inhalt (den
// Schlüssel sieht er nie), prüft Namen, Größen und Prüfsummen, spielt in seinen Wegwerf-Bereich zurück, prüft die Datenbanken auf Unversehrtheit
// (erst danach – nur lesend – geöffnet) und zählt. „Probe“ löscht danach alles; „Ernstfall“ legt das Ergebnis für den Zeitgeber der Systemebene
// bereit (oeffner/ernstfall/<id>/), der es nur in eine leere Instanz „live“ einspielt.
//
// Schnittstelle (Unix-Socket, nur uk-system darf ihn öffnen):
//   POST /manifest                         Klartext einer Datei → Manifest (nur das erste Element wird gelesen)
//   POST /einspielen?id=<24 hex>&m=<id>    Klartext einer Datei der Kette (in Reihenfolge) → {ok}
//   POST /abschluss?id=…&modus=probe|ernstfall → {instanz, glieder, tabellen, zeilen, objekte, pruefsumme}
//   POST /verwerfen?id=…
import { createServer } from "node:http";
import { mkdirSync, rmSync, existsSync, readdirSync, renameSync, writeFileSync, chmodSync, unlinkSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { leseArchiv, SicherungsFehler, MAX_GESAMT } from "../sicherung/format.mjs";
import { spieleEin, pruefeZiel } from "../sicherung/wiederherstellen.mjs";
import { summen } from "../status/felder.mjs";
import { pfade } from "../system/pfade.mjs";

const ID = /^[0-9a-f]{24}$/;
const json = (res, status, wert) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(wert)); };

export function erzeugeOeffner({ ordner, maxGesamt = MAX_GESAMT, log = console.error }) {
  const arbeit = join(ordner, "arbeit"), bereit = join(ordner, "ernstfall");
  for (const d of [ordner, arbeit, bereit]) mkdirSync(d, { recursive: true, mode: 0o700 });
  for (const f of readdirSync(arbeit)) rmSync(join(arbeit, f), { recursive: true, force: true });   // Reste eines Abbruchs
  const kette = new Map();   // id → {glieder, instanz, letzteId, umgebung, seit}
  // belegt, solange eine Kette offen ist (Verwerfen und Aufräumen geben den Öffner damit von selbst wieder frei)

  async function behandle(req, res) {
    const url = new URL(req.url, "http://oeffner");
    if (req.method !== "POST") return json(res, 405, { fehler: "methode" });
    const id = url.searchParams.get("id");
    // alte, liegen gebliebene Ketten (über 3 Stunden) verwerfen
    for (const [k, v] of kette) if (Date.now() - v.seit > 3 * 3600e3) { kette.delete(k); rmSync(join(arbeit, k), { recursive: true, force: true }); }
    if (url.pathname === "/manifest") {
      let manifest = null; const stop = new Error("stop");
      try {
        await leseArchiv(req, async ({ name, inhalt }) => {
          if (name !== "manifest.json") throw new SicherungsFehler("beschaedigt");
          const t = []; let n = 0; for await (const b of inhalt) { n += b.length; if (n > 65536) throw new SicherungsFehler("zu_gross"); t.push(b); }
          let m; try { m = JSON.parse(Buffer.concat(t).toString("utf8")); } catch { throw new SicherungsFehler("beschaedigt"); }
          if (!m || m.format !== 1 || !["ganz", "neues"].includes(m.art) || !ID.test(String(m.id)) || !["live", "test"].includes(m.instanz) || (m.art === "neues" && !ID.test(String(m.basis)))) throw new SicherungsFehler("beschaedigt");
          manifest = { art: m.art, id: m.id, basis: m.art === "neues" ? m.basis : null, instanz: m.instanz };
          throw stop;
        }, { maxEintrag: 65536 });
      } catch (e) { if (e !== stop) return json(res, 422, { fehler: e.code || "beschaedigt" }); }
      return manifest ? json(res, 200, manifest) : json(res, 422, { fehler: "beschaedigt" });
    }
    if (!ID.test(String(id))) return json(res, 400, { fehler: "id" });
    const ziel = join(arbeit, id);
    if (url.pathname === "/verwerfen") { kette.delete(id); rmSync(ziel, { recursive: true, force: true }); return json(res, 200, { ok: true }); }
    if (url.pathname === "/einspielen") {
      const m = url.searchParams.get("m");
      if (!ID.test(String(m))) return json(res, 400, { fehler: "m" });
      let k = kette.get(id);
      if (!k) {
        if (kette.size > 0 || existsSync(ziel)) return json(res, 409, { fehler: "belegt" });
        mkdirSync(ziel, { mode: 0o700 });
        k = { glieder: 0, seit: Date.now() }; kette.set(id, k);
      }
      try {
        const r = await spieleEin(req, ziel, { maxGesamt, erwartet: { id: m } });
        if (k.glieder === 0 ? r.manifest.art !== "ganz" : r.manifest.basis !== k.letzteId) throw new SicherungsFehler("kette");
        if (k.instanz && r.manifest.instanz !== k.instanz) throw new SicherungsFehler("kette");
        k.instanz = r.manifest.instanz; k.letzteId = r.manifest.id; k.glieder++;
        if (r.umgebung) k.umgebung = r.umgebung;
        return json(res, 200, { ok: true });
      } catch (e) {
        kette.delete(id); rmSync(ziel, { recursive: true, force: true });
        return json(res, 422, { fehler: e instanceof SicherungsFehler ? e.code : "fehler" });
      }
    }
    if (url.pathname === "/abschluss") {
      const k = kette.get(id), modus = url.searchParams.get("modus");
      if (!k || !k.glieder) return json(res, 409, { fehler: "keine_kette" });
      kette.delete(id);
      try {
        const z = await pruefeZiel(ziel);
        const s = summen(z.zaehlungen);
        const bericht = { instanz: k.instanz, glieder: k.glieder, ...s, pruefsumme: z.pruefsumme };
        if (modus === "ernstfall") {
          if (k.instanz !== "live") throw new SicherungsFehler("nur_live");
          if (!k.umgebung) throw new SicherungsFehler("umgebung");
          writeFileSync(join(ziel, "umgebung.json"), JSON.stringify(k.umgebung), { mode: 0o600 });
          rmSync(join(bereit, id), { recursive: true, force: true });
          renameSync(ziel, join(bereit, id));
          chmodSync(join(bereit, id), 0o700);
        } else rmSync(ziel, { recursive: true, force: true });
        return json(res, 200, bericht);
      } catch (e) {
        rmSync(ziel, { recursive: true, force: true });
        return json(res, 422, { fehler: e instanceof SicherungsFehler ? e.code : "fehler" });
      }
    }
    return json(res, 404, { fehler: "unbekannt" });
  }
  return (req, res) => behandle(req, res).catch((e) => { log("Öffner: Fehler (" + (e && e.code ? e.code : "unbekannt") + ")"); try { json(res, 500, { fehler: "fehler" }); } catch {} });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  const P = pfade();
  const sock = join(P.sockets, "oeffner", "oeffner.sock");
  try { if (existsSync(sock) && statSync(sock).isSocket()) unlinkSync(sock); } catch {}
  const server = createServer({ requestTimeout: 6 * 3600e3 }, erzeugeOeffner({ ordner: P.oeffner }));
  server.listen(sock, () => { chmodSync(sock, 0o660); console.log("Öffner läuft."); });
  const ende = () => server.close(() => process.exit(0));
  process.on("SIGTERM", ende); process.on("SIGINT", ende);
}
