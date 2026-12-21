// abruf.mjs – signierte Abfragen an den Export des Altsystems (Paket 1.H7). Zählt jede Anfrage (auch Wiederholungen) – je UTC-Tag höchstens
// TAGES_BUDGET, damit dem laufenden Altsystem im kostenlosen Tarif (100 000 Anfragen je Tag für alles) genug für Lehrkraft und Schüler:innen bleibt.
// Ist das Budget erschöpft oder meldet Cloudflare die Tagesgrenze (HTTP 429), endet der Lauf mit „weiter ab <Zeitpunkt>“ – der Auftrag setzt
// dann nach Mitternacht (UTC) fort (R6). Netzfehler und 5xx: wenige Wiederholungen mit Pause, danach ebenfalls „weiter“. Protokolliert werden nie
// Adressen, Abfrage-Teile oder Inhalte.
import { ALTSYSTEM, PFAD, signiere } from "./protokoll.mjs";

export const TAGES_BUDGET = 40_000;
export const WIEDERHOLUNGEN = 4;
export const JSON_MAX = 32 * 1024 * 1024;     // größte JSON-Antwort (eine Tabellenseite ist höchstens einige MB groß)
export const ZEITLIMIT_MS = 60e3;
export const STROM_ZEITLIMIT_MS = 10 * 60e3;   // Datenstrom einer Datei (das Zeitlimit gilt auch für das Lesen des Inhalts)

/** Fehler des Umzugs: klasse (kurzes Wort für Statusseite), weiter = Zeitpunkt, ab dem der Auftrag fortsetzen darf (sonst endgültig) */
export class UmzugFehler extends Error {
  constructor(klasse, { weiter = null } = {}) { super(klasse); this.klasse = klasse; this.weiter = weiter; }
}

const utcTag = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Körper einer Antwort höchstens bis max Bytes lesen (ein falsches Altsystem darf den Lauf nicht über den Arbeitsspeicher anhalten) */
async function leseBegrenzt(res, max) {
  const r = res.body ? res.body.getReader() : null;
  if (!r) return "";
  const teile = []; let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { try { await r.cancel(); } catch {} throw new UmzugFehler("zu_gross"); }
    teile.push(value);
  }
  return Buffer.concat(teile).toString("utf8");
}
export const naechsterUtcTag = (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) + 5 * 60e3; };

/**
 * schluessel: aus ladeSchluessel (protokoll.mjs); zaehler: {tag, heute, gesamt} – wird verändert; speichern(zaehler): nach jeder gezählten Anfrage
 * (sonst begänne ein Lauf nach einem Absturz mit einem veralteten Tageszähler – R6); fetch, jetzt, warte: für Tests.
 * → {json(pfad, abfrage), strom(pfad, abfrage)}
 */
export function erzeugeAbruf({ schluessel, zaehler, speichern = () => {}, basis = ALTSYSTEM, fetch = globalThis.fetch, jetzt = () => Date.now(), warte = (ms) => new Promise((r) => setTimeout(r, ms)), budget = TAGES_BUDGET }) {
  zaehler.gesamt ||= 0;
  const zaehle = () => {
    const t = jetzt(), tag = utcTag(t);
    if (zaehler.tag !== tag) { zaehler.tag = tag; zaehler.heute = 0; }
    if (zaehler.heute >= budget) throw new UmzugFehler("tagesgrenze", { weiter: naechsterUtcTag(t) });
    zaehler.heute++; zaehler.gesamt++;
    speichern(zaehler);
  };
  const adresse = (pfad, abfrage) => {
    const u = new URL(PFAD + pfad, basis);
    for (const [k, v] of Object.entries(abfrage || {})) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
    return u;
  };
  async function anfrage(pfad, abfrage, zeitlimit = ZEITLIMIT_MS) {
    const u = adresse(pfad, abfrage);
    for (let versuch = 0; ; versuch++) {
      zaehle();
      let res = null;
      try {
        res = await fetch(u, { method: "GET", headers: signiere(schluessel.signatur, "GET", u, jetzt()), redirect: "error", signal: AbortSignal.timeout(zeitlimit) });
      } catch { res = null; }
      if (res && res.status === 429) { try { await res.body?.cancel(); } catch {} throw new UmzugFehler("tagesgrenze", { weiter: naechsterUtcTag(jetzt()) }); }
      if (res && res.status < 500) return res;
      if (res) { try { await res.body?.cancel(); } catch {} }
      if (versuch + 1 >= WIEDERHOLUNGEN) throw new UmzugFehler(res ? "altsystem" : "netz", { weiter: jetzt() + 10 * 60e3 });
      await warte(2000 * 2 ** versuch);
    }
  }
  return {
    adresse,
    /** JSON-Antwort mit ok: true → Objekt. 404 not_found (Signatur abgelehnt, Route unbekannt oder abgelaufen) → UmzugFehler „nicht_feststellbar“ */
    async json(pfad, abfrage) {
      const res = await anfrage(pfad, abfrage);
      const n = Number(res.headers.get("content-length"));
      if (n > JSON_MAX) { try { await res.body?.cancel(); } catch {} throw new UmzugFehler("zu_gross"); }
      let text;
      try { text = await leseBegrenzt(res, JSON_MAX); } catch (e) { if (e instanceof UmzugFehler) throw e; throw new UmzugFehler("netz", { weiter: jetzt() + 10 * 60e3 }); }
      let d = null;
      try { d = JSON.parse(text); } catch {}
      if (res.status === 404 && d && d.code === "not_found") throw new UmzugFehler("nicht_feststellbar");
      if (res.status !== 200 || !d || d.ok !== true) throw new UmzugFehler(d && typeof d.code === "string" && /^[a-z_]{1,30}$/.test(d.code) ? "antwort_" + d.code : "antwort");
      return d;
    },
    /** Datenstrom (Response mit Status 200) oder null bei „Datei fehlt“; sonst UmzugFehler */
    async strom(pfad, abfrage) {
      const res = await anfrage(pfad, abfrage, STROM_ZEITLIMIT_MS);
      if (res.status === 200) return res;
      let d = null;
      try { d = JSON.parse(await leseBegrenzt(res, 65536)); } catch {}
      if (res.status === 404 && d && d.code === "datei_fehlt") return null;
      if (res.status === 404 && d && d.code === "not_found") throw new UmzugFehler("nicht_feststellbar");
      throw new UmzugFehler("antwort");
    },
  };
}
