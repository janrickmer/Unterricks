// impressum.js – Angaben fürs Impressum (Paket 4.H7 B, E48): die Lehrkraft trägt sie in den Einstellungen ein; öffentlich lesbar sind nur diese vier Felder.
// Sie stehen nie im Repository, in Protokollen, bei Claude oder in der Testkopie (ENTSCHAERFEN.settingsErlaubt lässt sie weg).
import { bad, json, readJson, cleanLine } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { getSetting, setSetting } from "./db.js";

export const IMPRESSUM_FIELDS = { name: "Name", street: "Straße und Hausnummer", city: "PLZ und Ort", email: "E-Mail" };

// die Seite ist nicht für Suchmaschinen (noindex) – die Antwort mit der Anschrift auch nicht
export async function routeImpressum(c) {
  const s = await getSetting(c.db, "impressum");
  return json({ ok: true, impressum: s ? Object.fromEntries(Object.keys(IMPRESSUM_FIELDS).map((k) => [k, s[k]])) : null }, 200, { "X-Robots-Tag": "noindex, nofollow" });
}
export async function routeImpressumPut(c) {
  await requireTeacher(c);
  const body = await readJson(c.request, 4000);
  const out = {};
  for (const [k, label] of Object.entries(IMPRESSUM_FIELDS)) {
    const v = cleanLine(typeof body[k] === "string" ? body[k] : "", 200);
    if (!v) throw bad("Bitte füllen Sie das Feld „" + label + "“ aus.");
    out[k] = v;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw bad("Bitte prüfen Sie die E-Mail-Adresse.");
  await setSetting(c.db, "impressum", out);
  return json({ ok: true, impressum: out });
}
