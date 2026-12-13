// zeitgeber.mjs – ruft worker.scheduled() einmal je Nacht auf (Paket 1.H3; ZIELBILD 3 „scheduled“ und 11 „Nachtfenster“ 01:00–05:00 Uhr Ortszeit).
// Bei Cloudflare lief scheduled nie (kein Zeitplan in wrangler.jsonc); das gelegentliche Aufräumen bei Anfragen bleibt davon unberührt.
//
// Regel: ab LAUF_AB (02:30 deutscher Ortszeit – ZEITZONE, nicht die Zeitzone des Prozesses –, Mitte des Fensters – Sicherungen und Neustarts nach Updates laufen ebenfalls darin) bis zum Fensterende
// (05:00) läuft scheduled einmal je Kalendertag. Der Tag des letzten Laufs steht im Raum-Speicher (meta), damit ein Neustart im Fenster ihn nicht
// wiederholt. Scheitert der Lauf, wird er protokolliert und frühestens nach NOCHMAL_MS erneut versucht (höchstens VERSUCHE je Nacht); der
// Prozess läuft weiter. War die Laufzeit das ganze Fenster über aus, entfällt der Lauf dieser Nacht.
// Geprüft wird jede Minute (takt) – so stören weder Sommerzeit noch eine verstellte Uhr. Für Tests: jetzt() und pruefe() direkt.
export const LAUF_AB = { stunde: 2, minute: 30 };
export const FENSTER_ENDE = { stunde: 5, minute: 0 };
export const NOCHMAL_MS = 30 * 60e3;
export const VERSUCHE = 3;

export const ZEITZONE = "Europe/Berlin";   // das Fenster gilt in deutscher Ortszeit, gleich in welcher Zeitzone der Prozess läuft (Server: UTC)
const teile = new Map();
export function ortszeit(ms, zone = ZEITZONE) {
  let f = teile.get(zone);
  if (!f) { f = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); teile.set(zone, f); }
  const o = {};
  for (const t of f.formatToParts(new Date(ms))) o[t.type] = t.value;
  return { tag: o.year + "-" + o.month + "-" + o.day, minuten: Number(o.hour) * 60 + Number(o.minute) };
}

/* Liegt der Zeitpunkt (ms) im Laufbereich dieser Nacht (Ortszeit der Zone)? → Kalendertag („JJJJ-MM-TT“) oder null */
export function laufTag(ms, zone = ZEITZONE) {
  const { tag, minuten } = ortszeit(ms, zone);
  return minuten >= LAUF_AB.stunde * 60 + LAUF_AB.minute && minuten < FENSTER_ENDE.stunde * 60 + FENSTER_ENDE.minute ? tag : null;
}

/**
 * worker: {scheduled(controller, env, ctx)}; merken: {lesen() → {tag, versuche, zuletzt} | null, schreiben(obj)} (dauerhaft);
 * → {pruefe() → Promise<"lief"|"fehler"|"nichts">, beenden(ms) → Promise, get laeuft}
 */
export function erzeugeZeitgeber({ worker, env, nacharbeiten = null, merken, log = console.error, jetzt = () => Date.now(), taktMs = 60e3, starten = true, zone = ZEITZONE }) {
  let lauf = null, aus = false;
  const ctx = { waitUntil: (p) => (nacharbeiten ? nacharbeiten.waitUntil(p) : Promise.resolve(p).catch(() => {})), passThroughOnException() {}, props: {} };
  async function pruefe() {
    if (aus || lauf) return "nichts";
    const nun = jetzt(), tag = laufTag(nun, zone);
    if (!tag) return "nichts";
    const m = merken.lesen() || {};
    if (m.tag === tag && (m.ok || (m.versuche || 0) >= VERSUCHE || nun - (m.zuletzt || 0) < NOCHMAL_MS)) return "nichts";
    const versuche = m.tag === tag ? (m.versuche || 0) + 1 : 1;
    merken.schreiben({ tag, versuche, zuletzt: nun, ok: false });   // vorher: auch ein Absturz mitten im Lauf zählt als Versuch
    lauf = (async () => {
      try {
        await worker.scheduled({ scheduledTime: nun, cron: "nachts", noRetry() {} }, env, ctx);
        merken.schreiben({ tag, versuche, zuletzt: nun, ok: true });
        return "lief";
      } catch (e) {
        log("Nächtliches Aufräumen (scheduled) gescheitert (Versuch " + versuche + " von " + VERSUCHE + "):", e && e.message ? e.message : String(e));
        return "fehler";
      }
    })();
    try { return await lauf; } finally { lauf = null; }
  }
  const t = starten ? setInterval(() => { pruefe().catch((e) => log("Zeitgeber:", e && e.message ? e.message : String(e))); }, taktMs) : null;
  if (t) t.unref();
  return {
    pruefe,
    get laeuft() { return !!lauf; },
    async beenden(ms = 5e3) {
      aus = true;
      if (t) clearInterval(t);
      if (!lauf) return true;
      let z;
      const fertig = await Promise.race([lauf.then(() => true, () => true), new Promise((ok) => { z = setTimeout(() => ok(false), ms); })]);
      clearTimeout(z);
      return fertig;
    },
  };
}

/* merken über die Tabelle meta des Raum-Speichers (raeume.mjs) */
export function merkenIn(db, name = "zeitgeber") {
  const lies = db.prepare("SELECT wert FROM meta WHERE name=?"), schreib = db.prepare("INSERT INTO meta(name, wert) VALUES(?, ?) ON CONFLICT(name) DO UPDATE SET wert=excluded.wert");
  return {
    lesen() { const r = lies.get(name); try { return r ? JSON.parse(r.wert) : null; } catch { return null; } },
    schreiben(o) { schreib.run(name, JSON.stringify(o)); },
  };
}
