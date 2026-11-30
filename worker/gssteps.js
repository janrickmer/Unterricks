// gssteps.js – „Ablauf Schritt für Schritt“ im Worker (Nachtrag 61 vom 30.11.2026, Grundschule): Prüfung der Dateien, auf die die Schritte verweisen (eine
// Abfrage), der Abschnitt in get_lesson, die Erinnerung in save_verlaufsplan und die Antwort von save_unterrichtsablauf. Die reinen Regeln (Prüfung, Speicherform,
// Anker im Verlaufsplan, ob die Liste noch passt) stehen in public/gssteps.js. Nur für die Lehrkraft (Connector, Sitzungsseite) – nie in Schüler-, Eltern-,
// Beamer-, Live-, Vertretungs- oder Kolleg:innen-Routen.
import { GS_SUBJECT, fmtStampBerlin, pdfRef, planRefs } from "../public/shared.js";
import { phaseList } from "../public/teacherplan.js";
import { GS_STEPS_TITLE, GS_STEPS_TOOL, gsStepsOf, gsStepsFits, gsStepsAnchorErrors, gsStepFileIds, gsStepsRedesigned } from "../public/gssteps.js";

const AUTO_TEXT = "Unterricks zeigt solange jede Zeile des Verlaufsplans als eigenen Schritt";
// „Schritt 9“, „Schritte 9 und 12“, „Schritte 3, 9 und 12“
export function gsStepNos(ns) {
  const l = [...ns];
  if (l.length <= 1) return "Schritt " + (l[0] ?? "");
  return "Schritte " + l.slice(0, -1).join(", ") + " und " + l[l.length - 1];
}
// Datei einer Liste (Zeilen aus D1 bzw. fileOut): Name und Zeitpunkt der Gestaltung
const htmlAtOf = (f) => (!f ? null : f.html_at != null ? f.html_at : f.htmlAt != null ? f.htmlAt : f.design && f.design.htmlAt != null ? f.design.htmlAt : null);
const isCards = (f) => !!f && f.cards != null;
const fileName = (by, id) => (by.has(id) ? "„" + by.get(id).name + "“" : "file_id " + id);

/* Dateien der Schritte prüfen (eine Abfrage wie save_verlaufsplan: PDFs aus Sitzungen dieses Kurses). l = Sitzung (Zeile), steps = geprüfte Schritte
   ({k, n, p, t, card?, file?}). → {errors (nichts speichern), warnings (gespeichert, Hinweis an Claude), files (Zeilen)}.
   Fehler: eine Datei ist keine PDF dieses Kurses, eine Bildkarte verweist auf keinen Bildkartensatz bzw. auf eine Karte, die es nicht gibt (Kartenzahl = Seiten der
   aktuellen PDF, ohne gedruckte PDF die der Kartenbilder; ist beides noch unbekannt, prüft erst die Anzeige).
   Hinweise: vorlesen ohne Bildkarte, austeilen von Material nur für die Lehrkraft, Datei bzw. Bildkarten nicht im Verlaufsplan genannt. */
export async function checkGsStepFiles(db, l, steps) {
  const list = Array.isArray(steps) ? steps : [], ids = gsStepFileIds(list), errors = [], warnings = [];
  const r = ids.length ? await db.prepare("SELECT f.id, f.lesson_id, f.name, f.area, f.status, f.pages, f.cards, f.card_pages, f.html_at FROM files f JOIN lessons l ON l.id = f.lesson_id " +
    "WHERE l.subject='gs' AND l.klass=?1 AND f.kind='file' AND f.mime='application/pdf' AND f.area NOT IN ('archive','presentation') AND f.id IN (SELECT value FROM json_each(?2))")
    .bind(l.klass, JSON.stringify(ids)).all() : null;
  const files = (r && r.results) || [], by = new Map(files.map((f) => [f.id, f]));
  const noCard = [], teacherOut = [], unplanned = new Map(), refs = new Set(planRefs(l.portal).all);
  list.forEach((s, i) => {
    const at = "Schritt " + (i + 1);
    if (s.card) {
      const f = by.get(s.card.f);
      if (!f) errors.push(at + ": Die Bildkarte verweist auf " + s.card.f + " – das ist keine PDF-Datei dieses Kurses (file_id des Bildkartensatzes aus get_lesson).");
      else if (!isCards(f)) errors.push(at + ": „" + f.name + "“ ist kein Bildkartensatz – Bildkarten legst du mit add_picture_cards an (file_id aus get_lesson, Abschnitt „Bildkarten“).");
      else {
        const max = f.pages || f.card_pages || 0;
        if (max && s.card.i > max) errors.push(at + ": Die Bildkarten „" + f.name + "“ haben nur " + max + (max === 1 ? " Karte" : " Karten") + " – Karte " + s.card.i + " gibt es nicht.");
      }
      if (f && !refs.has(f.id)) unplanned.set(f.id, [...(unplanned.get(f.id) || []), i + 1]);
    }
    if (s.file) {
      const f = by.get(s.file);
      if (!f) errors.push(at + ": Die Datei " + s.file + " ist keine PDF-Datei dieses Kurses (file_id aus get_lesson).");
      else {
        if (s.k === "handout" && f.area === "teacher") teacherOut.push([i + 1, f]);
        if (!refs.has(f.id)) unplanned.set(f.id, [...(unplanned.get(f.id) || []), i + 1]);
      }
    }
    if (s.k === "read" && !s.card) noCard.push(i + 1);
  });
  if (noCard.length) warnings.push("Vorlesen ohne Bildkarte: " + gsStepNos(noCard) + ".");
  if (teacherOut.length) warnings.push("Austeilen von Material nur für die Lehrkraft: " + teacherOut.map(([n, f]) => "Schritt " + n + " („" + f.name + "“)").join(", ") +
    " – ausgeteilt werden Arbeitsblätter der Kinder (bereich „schueler“) bzw. Material zum Ausdrucken.");
  if (unplanned.size) warnings.push("Nicht im Verlaufsplan genannt: " + [...unplanned].map(([id, ns]) => "„" + by.get(id).name + "“ (" + gsStepNos(ns) + ")").join(", ") +
    " – nenne " + (unplanned.size === 1 ? "es" : "sie") + " dort mit " + (unplanned.size === 1 ? pdfRef([...unplanned.keys()][0]) : "[[pdf:<file_id>]]") + " an der Stelle, an der " + (unplanned.size === 1 ? "es" : "sie") + " gebraucht " +
    (unplanned.size === 1 ? "wird" : "werden") + " (save_verlaufsplan).");
  return { errors, warnings, files };
}

// eine Zeile je Schritt in get_lesson: Stelle im Verlaufsplan, Art, Bildkarte bzw. Datei, Text (ein Abschnitt zum Vorlesen gekürzt)
const cut = (t, max = 100) => {
  const s = String(t).replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const k = s.lastIndexOf(" ", max);
  return s.slice(0, k > max * 0.6 ? k : max).replace(/[\s,.;:–-]+$/, "") + " …";
};
function stepLine(s, i, by) {
  const where = "(Phase " + s.n + (s.p ? ", Stichpunkt " + s.p : "") + ")";
  const card = s.card ? "Bildkarte " + s.card.i + " aus " + fileName(by, s.card.f) : "";
  if (s.k === "read") return "- Schritt " + (i + 1) + " " + where + " vorlesen" + (card ? " mit " + card : " (ohne Bildkarte)") + (s.file ? ", Vorlesetext " + fileName(by, s.file) : "") + ": „" + cut(s.t) + "“";
  if (s.k === "handout") return "- Schritt " + (i + 1) + " " + where + " austeilen " + fileName(by, s.file) + ": " + s.t;
  return "- Schritt " + (i + 1) + " " + where + " tun" + (card ? " (" + card + ")" : "") + (s.file ? " (" + fileName(by, s.file) + ")" : "") + ": " + s.t;
}
/* Abschnitt „Ablauf Schritt für Schritt“ von get_lesson (nur Grundschule, nicht bei einem Ausfall-Eintrag): je Schritt eine Zeile, Stand und – passt er nicht mehr
   zum Verlaufsplan bzw. wurden Vorlesetext oder Bildkarten danach neu gestaltet – ein Hinweis. files = Dateien, deren Namen und Gestaltung bekannt sind (Zeilen
   mit id, name, cards, html_at – z. B. die der Sitzung und die anderer Sitzungen des Kurses) */
export function gsStepsSection(l, files = []) {
  const head = ["", "## " + GS_STEPS_TITLE + " (zeigt Unterricks nur in „Ich bin jetzt im Unterricht“ → „Unterricht starten“)"];
  const st = gsStepsOf(l.gs_steps);
  if (!st) return [...head, "(noch keiner – schreibe ihn mit " + GS_STEPS_TOOL + ", nachdem der Verlaufsplan gespeichert ist; bis dahin zeigt Unterricks jede Zeile des Verlaufsplans " +
    "als eigenen Schritt, einen Vorlesetext am Stück)"];
  const by = new Map((Array.isArray(files) ? files : []).filter((f) => f && typeof f.id === "string").map((f) => [f.id, f]));
  const out = [...head, ...st.steps.map((s, i) => stepLine(s, i, by)), "(Stand: " + (st.at ? fmtStampBerlin(st.at) : "unbekannt") + ")"];
  const fit = gsStepsFits(st, l.portal);
  if (fit.why === "changed") out.push("Achtung: Der Verlaufsplan wurde danach geändert – " + AUTO_TEXT + ". Schreibe den Ablauf mit " + GS_STEPS_TOOL + " neu, wenn du die Planung überarbeitest.");
  else if (fit.why === "anchors") out.push("Achtung: Der Ablauf passt nicht zu den Phasen und Stichpunkten des Verlaufsplans (" + gsStepsAnchorErrors(st.steps, l.portal).slice(0, 3).join(" ") + ") – " +
    AUTO_TEXT + ". Schreibe den Ablauf mit " + GS_STEPS_TOOL + " neu.");
  const re = gsStepsRedesigned(st, (id) => htmlAtOf(by.get(id)));
  if (re.length) {
    const what = re.map((id) => (isCards(by.get(id)) ? "die Bildkarten " : "der Vorlesetext ") + fileName(by, id));
    const list = what.length === 1 ? what[0] : what.slice(0, -1).join(", ") + " und " + what[what.length - 1];
    out.push("Achtung: " + list.charAt(0).toUpperCase() + list.slice(1) + (re.length === 1 && !isCards(by.get(re[0])) ? " wurde" : " wurden") + " danach neu gestaltet – " + AUTO_TEXT +
      ". Schreibe den Ablauf mit " + GS_STEPS_TOOL + " neu (der Wortlaut der Abschnitte zum Vorlesen soll zum Vorlesetext passen).");
  }
  if (fit.fits && !re.length && fit.uncovered.length) out.push("Ohne Schritte: " + phaseList(fit.uncovered) + " – dort zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt.");
  return out;
}

/* Erinnerung in der Antwort von save_verlaufsplan: nur, wenn es einen Ablauf gibt, der zum neuen Verlaufsplan nicht mehr passt – sonst bleibt die Antwort wie bisher
   (ein Zwischenstopp ändert nichts; ohne Ablauf erinnern Prompt und Werkzeugbeschreibung). l = Sitzung (Zeile vor dem Speichern), newText = gespeicherter Text */
export function gsStepsReminder(l, newText) {
  if (!l || l.subject !== GS_SUBJECT) return "";
  const st = gsStepsOf(l.gs_steps);
  if (!st || gsStepsFits(st, newText).fits) return "";
  return " Der „" + GS_STEPS_TITLE + "“ passt nicht mehr zum neuen Verlaufsplan – schreibe ihn zum Schluss mit " + GS_STEPS_TOOL + " neu.";
}

/* Antwort von save_unterrichtsablauf (l = Sitzung nach dem Speichern, warnings = Hinweise von checkGsStepFiles) und ihr structuredContent */
export function gsStepsSavedText(l, warnings = []) {
  const st = gsStepsOf(l.gs_steps);
  if (!st) return GS_STEPS_TITLE + " gelöscht – Unterricks zeigt jede Zeile des Verlaufsplans als eigenen Schritt.";
  const n = st.steps.length, cnt = (k) => st.steps.filter((s) => s.k === k).length;
  const kinds = [[cnt("do"), "tun"], [cnt("read"), "vorlesen"], [cnt("handout"), "austeilen"]].filter(([x]) => x).map(([x, w]) => x + " " + w).join(", ");
  const out = [GS_STEPS_TITLE + " gespeichert: " + n + (n === 1 ? " Schritt" : " Schritte") + " (" + kinds + ") – die Lehrkraft geht ihn in „Ich bin jetzt im Unterricht“ mit " +
    "„Unterricht starten“ durch; „Unterricht hier beenden“ setzt den Zwischenstopp vor die Stelle des gezeigten Schritts."];
  const fit = gsStepsFits(st, l.portal);
  if (fit.uncovered.length) out.push("Ohne Schritte: " + phaseList(fit.uncovered) + " – dort zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt.");
  out.push(...(Array.isArray(warnings) ? warnings : []));
  return out.join(" ");
}
export function gsStepsResult(l) {
  const st = gsStepsOf(l.gs_steps);
  return { schritte: st ? st.steps.length : 0, ohne_schritte: st ? gsStepsFits(st, l.portal).uncovered : [] };
}
