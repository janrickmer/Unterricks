// todo.js – „To-Do-Liste“ oben auf der Sitzungsseite (Nachtrag 53, Wunsch der Lehrkraft vom 29.11.2026): was vor dem Beginn der Stunde noch zu erledigen ist.
// Rot mit Stichpunkten, solange etwas offen ist, sonst grün „kann so gestartet werden“. Reine Funktion (Unit-Test test/unit/todo.test.mjs).
import { codesInText, formatCode, normalizeCode } from "./shared.js";
import { isPlannedText } from "./sharelib.js";

export const TODO_TITLE = "To-Do-Liste";
export const TODO_DONE = "Alles erledigt – die Sitzung kann so gestartet werden.";

/* o = {portal, files, drafts, sheets, code (Sitzungscode), sub (Vertretung/Selbstlern-Phase), analog} → Liste der offenen Punkte (Texte)
   1. noch nicht geplant (kein Schulportal-Eintrag außer dem Zwischenstopp)
   2. ein Feibeitsblatt-Entwurf von Claude ist noch nicht geprüft und angelegt
   3. ein Feibeitsblatt aus einer früheren Sitzung steht im Schulportal-Eintrag, ist für diese Sitzung aber noch nicht freigeschaltet (verknüpft)
   4. noch keine Präsentation hochgeladen
   In einer Selbstlern-Phase bzw. laufenden Vertretung ist die Lehrkraft nicht da: dann nur die Entwürfe. */
export function todoItems(o = {}) {
  const out = [];
  const absent = !!o.sub && (o.sub.status === "selbstlern" || o.sub.status === "aktiv");
  const portal = typeof o.portal === "string" ? o.portal : "";
  if (!absent && !isPlannedText(portal)) out.push("Stunde planen – es gibt noch keinen Schulportal-Eintrag („Stunde mit Claude planen“).");
  for (const d of Array.isArray(o.drafts) ? o.drafts : []) {
    if (!d || d.status !== "draft" || !d.data || d.source === "vertretung") continue;
    out.push("Feibeitsblatt-Entwurf „" + String(d.data.title || "Feibeitsblatt").slice(0, 120) + "“ von Claude prüfen und anlegen (unter „Feibeitsblätter“).");
  }
  if (!absent && !o.analog) {
    const linked = new Set((Array.isArray(o.sheets) ? o.sheets : []).map((x) => normalizeCode(x && x.code)));
    const own = normalizeCode(o.code), seen = new Set();
    for (const m of codesInText(portal)) {
      if (m.code === own || linked.has(m.code) || seen.has(m.code)) continue;
      seen.add(m.code);
      out.push("Feibeitsblatt mit dem Code " + formatCode(m.code) + " (aus einer früheren Sitzung?) für diese Sitzung freischalten – unter „Feibeitsblätter“ mit seinem Code verknüpfen.");
    }
  }
  if (!absent && !(Array.isArray(o.files) ? o.files : []).some((f) => f && f.area === "presentation")) out.push("Präsentation hochladen (unter „Präsentation mit Claude erstellen“).");
  return out;
}
