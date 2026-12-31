// auftraege.mjs – Auftragsliste der Laufzeit (Paket 1.H4 C; ZIELBILD 11, L6). Eine Tabelle `auftraege` in der Raum-Datenbank (nicht im Schema des Workers)
// mit Art, Zeitpunkt („sofort“ oder „nachts“), Zustand, Versuchen und der Klasse des letzten Fehlers (nie dessen Text: Fehlertexte können Inhalte nennen).
//   - ein Auftrag zur Zeit (nie zwei zugleich); die Liste übersteht einen Neustart (ein beim Absturz laufender Auftrag zählt als versucht und kommt wieder dran);
//   - „nachts“ läuft nur im Nachtfenster 01:00–05:00 Uhr Ortszeit (deutsche Ortszeit, gleich in welcher Zeitzone der Prozess läuft);
//   - ein gescheiterter Auftrag wird höchstens VERSUCHE-mal versucht, mit Pause dazwischen; danach „fehler“ – die Liste läuft weiter;
//   - Arten sind Funktionen, die man registriert (`arten`): neue Pakete hängen sich ein, ohne die Liste umzubauen. Eine Art kann sich selbst neu einreihen:
//     alleMs (frühestens so lange nach der letzten Einreihung, nur wenn keiner offen ist) oder taeglich (höchstens ein Auftrag je Ortstag).
// Geprüft wird alle taktMs; für Tests: jetzt() und pruefe() direkt (starten: false).
import { ortszeit, ZEITZONE } from "./zeitgeber.mjs";

export const VERSUCHE = 3;
export const NACHTFENSTER = { von: 1 * 60, bis: 5 * 60 };   // Minuten seit Mitternacht Ortszeit: 01:00–05:00
export const PAUSE_MS = { sofort: 2 * 60e3, nachts: 30 * 60e3 };
export const AUFBEWAHREN_MS = 3 * 24 * 3600e3;
export const GRENZE_MS = 10 * 60e3;   // Zeitgrenze je Auftrag: danach zählt er als gescheitert und die Liste läuft weiter

export const imNachtfenster = (ms, zone = ZEITZONE) => { const { minuten } = ortszeit(ms, zone); return minuten >= NACHTFENSTER.von && minuten < NACHTFENSTER.bis; };
const klasse = (e) => String((e && (e.code || e.name)) || "Fehler").replace(/[^\w.-]/g, "").slice(0, 40) || "Fehler";

/**
 * db: node:sqlite-Adapter der Raum-Datenbank (prepare(sql).get/all/run); arten: { name: { wann: "sofort"|"nachts", lauf: async (auftrag) => any, alleMs?, taeglich? } }
 * → { einreihen(art, {wann?, nichtVor?}) → id, pruefe() → Promise<{art, ergebnis: "fertig"|"fehler"|"nochmal"} | null>, liste(), beenden(ms), get laeuft }
 */
export function erzeugeAuftraege({ db, arten, log = console.error, jetzt = () => Date.now(), taktMs = 15e3, starten = true, zone = ZEITZONE, grenzeMs = GRENZE_MS }) {
  db.exec("CREATE TABLE IF NOT EXISTS auftraege (id INTEGER PRIMARY KEY AUTOINCREMENT, art TEXT NOT NULL, wann TEXT NOT NULL, zustand TEXT NOT NULL, versuche INTEGER NOT NULL DEFAULT 0, " +
    "fehlerklasse TEXT, erstellt INTEGER NOT NULL, nicht_vor INTEGER NOT NULL DEFAULT 0, zuletzt INTEGER)");
  db.exec("CREATE INDEX IF NOT EXISTS auftraege_zustand ON auftraege(zustand, id)");
  // Neustart: was beim Beenden lief, war ein Versuch und kommt wieder dran (oder ist erledigt, wenn es der letzte war)
  db.prepare("UPDATE auftraege SET zustand = CASE WHEN versuche >= ?1 THEN 'fehler' ELSE 'offen' END, fehlerklasse = COALESCE(fehlerklasse, 'Abbruch') WHERE zustand = 'laeuft'").run(VERSUCHE);
  const q = {
    neu: db.prepare("INSERT INTO auftraege(art, wann, zustand, versuche, erstellt, nicht_vor) VALUES(?1, ?2, 'offen', 0, ?3, ?4)"),
    offene: db.prepare("SELECT id, art, wann, versuche, nicht_vor FROM auftraege WHERE zustand = 'offen' ORDER BY id"),
    setze: db.prepare("UPDATE auftraege SET zustand = ?2, versuche = ?3, fehlerklasse = ?4, nicht_vor = ?5, zuletzt = ?6 WHERE id = ?1"),
    aktiv: db.prepare("SELECT COUNT(*) AS n FROM auftraege WHERE art = ?1 AND zustand IN ('offen', 'laeuft')"),
    letzte: db.prepare("SELECT MAX(erstellt) AS t FROM auftraege WHERE art = ?1"),
    heute: db.prepare("SELECT COUNT(*) AS n FROM auftraege WHERE art = ?1 AND erstellt >= ?2"),
    alt: db.prepare("DELETE FROM auftraege WHERE zustand IN ('fertig', 'fehler') AND COALESCE(zuletzt, erstellt) < ?1"),
    alle: db.prepare("SELECT id, art, wann, zustand, versuche, fehlerklasse, erstellt, nicht_vor, zuletzt FROM auftraege ORDER BY id DESC LIMIT 200"),
  };
  let lauf = null, aus = false;

  function einreihen(art, { wann, nichtVor = 0 } = {}) {
    const a = arten[art];
    if (!a) throw new Error("Unbekannte Auftragsart: " + art);
    const w = wann || a.wann;
    if (w !== "sofort" && w !== "nachts") throw new Error("Unbekannter Zeitpunkt: " + w);
    return Number(q.neu.run(art, w, jetzt(), nichtVor).lastInsertRowid);
  }
  const einmal = (art) => { if (!q.aktiv.get(art).n) einreihen(art); };   // nur, wenn keiner offen ist
  /* Arten, die sich selbst einreihen: alleMs (nur wenn keiner offen ist) oder taeglich (einer je Ortstag) */
  function wiederkehrende(nun) {
    for (const [art, a] of Object.entries(arten)) {
      if (!a.alleMs && !a.taeglich) continue;
      if (q.aktiv.get(art).n) continue;
      if (a.alleMs) { const t = q.letzte.get(art).t; if (t && nun - t < a.alleMs) continue; }
      else {
        // einer je Ortstag: Beginn des Ortstags aus der Ortszeit zurückgerechnet (ohne Zeitzonen-Bibliothek: Minuten seit Mitternacht abziehen)
        const { minuten } = ortszeit(nun, zone), beginn = nun - minuten * 60e3 - (nun % 60e3);
        if (q.heute.get(art, beginn).n) continue;
      }
      einreihen(art);
    }
  }
  /* Den nächsten fälligen Auftrag ausführen – höchstens einer zur Zeit */
  async function pruefe() {
    if (aus || lauf) return null;
    const nun = jetzt();
    try { wiederkehrende(nun); q.alt.run(nun - AUFBEWAHREN_MS); } catch (e) { log("Auftragsliste:", klasse(e)); }
    const nacht = imNachtfenster(nun, zone);
    const dran = q.offene.all().find((r) => r.nicht_vor <= nun && (r.wann === "sofort" || nacht));
    if (!dran) return null;
    const a = arten[dran.art];
    const versuche = dran.versuche + 1;
    q.setze.run(dran.id, "laeuft", versuche, null, dran.nicht_vor, nun);   // vorher: auch ein Absturz mitten im Lauf zählt als Versuch
    lauf = (async () => {
      try {
        if (!a) throw Object.assign(new Error("Art nicht registriert"), { code: "ArtFehlt" });
        let z;
        try {
          await Promise.race([Promise.resolve().then(() => a.lauf({ id: dran.id, art: dran.art, wann: dran.wann, versuche })),
            new Promise((_, nein) => { z = setTimeout(() => nein(Object.assign(new Error("Zeitgrenze"), { code: "Zeitgrenze" })), grenzeMs); })]);
        } finally { clearTimeout(z); }
        q.setze.run(dran.id, "fertig", versuche, null, dran.nicht_vor, jetzt());
        return { art: dran.art, ergebnis: "fertig" };
      } catch (e) {
        const k = klasse(e), noch = versuche < VERSUCHE;
        log("Auftrag „" + dran.art + "“ gescheitert (Versuch " + versuche + " von " + VERSUCHE + "): " + k);   // nur die Klasse: Texte könnten Inhalte nennen
        q.setze.run(dran.id, noch ? "offen" : "fehler", versuche, k, noch ? jetzt() + PAUSE_MS[dran.wann] : dran.nicht_vor, jetzt());
        return { art: dran.art, ergebnis: noch ? "nochmal" : "fehler" };
      }
    })();
    try { return await lauf; } finally { lauf = null; }
  }
  const t = starten ? setInterval(() => { pruefe().catch((e) => log("Auftragsliste:", klasse(e))); }, taktMs) : null;
  if (t) t.unref();
  return {
    einreihen, einmal, pruefe,
    liste: () => q.alle.all(),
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
