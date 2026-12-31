// knowledge.js – „Fachwissen für die Lehrkraft“ (Nachtrag 68, Änderung 3; Wunsch der Lehrkraft vom 06.12.2026, wörtlich: „Beim Planen einer Unterrichtssitzung in
// den Jahrgängen 5-13 soll Claude zu jener Unterrichtssitzung einen kurzen Text in der Sitzung hinterlegen, der sachlich das Fachwissen erklärt, das die Lehrkraft
// braucht, um diese Unterrichtssitzung den Schülern zu erklären. Dieser Text soll so in der Sitzung hinterlegt werden, dass er Bestandteil von den Daten ist, die im
// KI-Prompt für das Erstellen der Podcast-Folge sind […]“). Entscheidung der Lehrkraft auf die Rückfrage: kurz (etwa 150–300 Wörter) und sichtbar – eigene
// aufklappbare Karte auf der Sitzungsseite (bearbeitbar), zugeklappt auch in „Ich bin jetzt im Unterricht“, im Quelltext des Podcasts; nur Gymnasium (Jahrgang 5 bis Q4,
// wie die Fachbegriffe – hasTermCards), nie Grundschule.
// Gespeichert in lessons.teacher_knowledge (Text), teacher_knowledge_at (Zeitpunkt) und teacher_knowledge_plan (Fingerabdruck der Planung beim Speichern, wie bei der
// Zusammenfassung – ändert sich der Schulportal-Eintrag danach, sagen Karte und get_lesson es). Nur für die Lehrkraft (und Kolleg:innen, mit denen sie teilt): nie in
// Schüler-, Eltern-, Beamer- oder Live-Routen. Reine Texte und Prüfungen für Browser und Worker.
import { hasTermCards, summaryOutdated, fmtStampBerlin } from "./shared.js";

export const KNOWLEDGE_TITLE = "Fachwissen für die Lehrkraft";
export const KNOWLEDGE_ARG = "fachwissen_lehrkraft";            // Feld von update_lesson (Connector)
export const KNOWLEDGE_MAX = 6000;                               // Zeichen – 600 Wörter sind gut 4000 Zeichen; Luft für lange Fachwörter
export const KNOWLEDGE_WORDS = { min: 400, max: 600 };           // vorgesehen (E59: auch eine fachfremde Vertretung erfährt genug)
export const KNOWLEDGE_WARN = { min: 300, max: 700 };            // außerhalb davon sagt die Antwort von update_lesson es Claude (gespeichert wird trotzdem)
export const KNOWLEDGE_ONLY_GYM = "Das „" + KNOWLEDGE_TITLE + "“ gibt es nur in Sitzungen am Gymnasium (Jahrgang 5 bis Q4), nicht in der Grundschule.";
/* Gymnasium, Jahrgang 5 bis Q4 (5–10, E, Q) – Grundschulkurse (gs…) nie */
export const hasKnowledge = (klass) => hasTermCards(klass);

export const knowledgeWords = (t) => String(t == null ? "" : t).split(/\s+/).filter(Boolean).length;
/* Absätze (Leerzeile = neuer Absatz; einzelne Zeilenumbrüche bleiben über white-space: pre-line) – wie die Zusammenfassung */
export const knowledgeParagraphs = (text) => String(text || "").replace(/\r\n?/g, "\n").trim().split(/\n[ \t]*\n\s*/).map((p) => p.trim()).filter(Boolean);
/* veraltet? (der Schulportal-Eintrag wurde nach dem Speichern geändert; ein Zwischenstopp zählt nicht) */
export const knowledgeOutdated = (text, plan, planText) => summaryOutdated(text, plan, planText);

/* ---------- Was Claude schreibt ----------
   ich = true: im Prompt „Stunde mit Claude planen“ (die Lehrkraft spricht), sonst in der Werkzeugbeschreibung (über die Lehrkraft) */
export function knowledgeRules(ich) {
  return "sachlich und fachlich korrekt, für " + (ich ? "mich" : "die Lehrkraft") + " – nicht für die Schüler:innen – und so, als hätte " + (ich ? "ich" : "sie") + " in diesem Fach keine Vorkenntnisse: " +
    "das Fachwissen, das " + (ich ? "ich brauche" : "sie braucht") + ", um die Inhalte dieser Stunde den Schüler:innen zu erklären. Zuerst, worum es geht und was die Schüler:innen am Ende wissen sollen, " +
    "dann die Begriffe, die Zusammenhänge und ein Beispiel, zuletzt typische Fragen oder Irrtümer (den Ablauf der Stunde nicht wiederholen – er steht in der Zusammenfassung). " +
    "Etwa " + KNOWLEDGE_WORDS.min + " bis " + KNOWLEDGE_WORDS.max + " Wörter in schlichten, gut vorlesbaren Absätzen – kein Markdown, keine Schulportal-Zeichen, keine Aufzählungszeichen, keine Tabellen, " +
    "Abkürzungen ausgeschrieben. Erfinde nichts und kennzeichne, was fachlich umstritten ist. Nenne nie Namen von Schüler:innen.";
}
/* Speicherschritt im Prompt „Stunde mit Claude planen“ bzw. „… ändern“ (Gymnasium; direkt nach dem Schritt zu den Phasentexten) – genau einmal im Prompt; ohne ihn
   (und ohne KNOWLEDGE_FALLBACK) ist der Prompt byte-gleich zum Stand vor Nachtrag 68 (Test in zwischenstopp.test.mjs) */
export const knowledgeSaveStep = () => "   - Außerdem immer das „" + KNOWLEDGE_TITLE + "“ → `update_lesson` mit `" + KNOWLEDGE_ARG + "` (gern im selben Aufruf wie die Zusammenfassung, " +
  "sobald ich etwas zum Speichern freigebe, und ohne eigene Rückfrage): " + knowledgeRules(true) + " Unterricks zeigt es mir in der Sitzung und nimmt es in den Podcast zu meinem Unterrichtstag auf. " +
  "Überarbeiten wir die Planung später (z. B. nach einem Zwischenstopp), aktualisiere auch das Fachwissen.";
/* Rückfall ohne Connector (eigener Satz am Ende des Prompts) */
export const KNOWLEDGE_FALLBACK = " Gib mir außerdem das „" + KNOWLEDGE_TITLE + "“ (sachlich, etwa " + KNOWLEDGE_WORDS.min + " bis " + KNOWLEDGE_WORDS.max +
  " Wörter) zum Kopieren aus – ich trage es in Unterricks selbst ein.";
/* Zeile im Prompt „Einheit mit Claude überarbeiten“ (Gymnasium, nach unterrichtsfreien Tagen; nach der Zeile zu den Phasentexten) */
export const KNOWLEDGE_REVISION = "   Ändern sich dabei die Inhalte einer Sitzung, passe auch ihr „" + KNOWLEDGE_TITLE + "“ an (`update_lesson` mit `" + KNOWLEDGE_ARG + "`).";
/* Beschreibung des Felds fachwissen_lehrkraft in update_lesson */
export const knowledgeArgText = () => "Nur Gymnasium (Jahrgang 5 bis Q4, nicht Grundschule): „" + KNOWLEDGE_TITLE + "“ (nie für Schüler:innen sichtbar) – " + knowledgeRules(false) +
  " Unterricks zeigt es der Lehrkraft in der Sitzung (auch in „Ich bin jetzt im Unterricht“) und nimmt es in den Podcast zu ihrem Unterrichtstag auf. Leer = löschen.";

/* Prompt zum Knopf „Fachwissen mit Claude ergänzen“ (Umbau 4.H6): sessions = [{id, head}] */
export const KNOWLEDGE_ADD_LABEL = "Fachwissen mit Claude ergänzen";
export function knowledgePrompt(sessions) {
  return ["Bitte ergänze in Unterricks das „" + KNOWLEDGE_TITLE + "“ für " + (sessions.length === 1 ? "diese Sitzung" : "diese " + sessions.length + " Sitzungen") + " (Connector „Unterricks“):",
    ...sessions.map((s) => "- " + s.head + " (lesson_id " + s.id + ")"), "",
    "Gehe je Sitzung so vor:",
    "1. Lies die Sitzung mit `get_lesson`.",
    "2. Schreibe das Fachwissen: " + knowledgeRules(true),
    "3. Zeige mir den Text und speichere ihn erst nach meiner Zustimmung mit `update_lesson` (Feld `" + KNOWLEDGE_ARG + "`)."].join("\n");
}
export const knowledgeHandoff = (sessions) => ({ title: KNOWLEDGE_ADD_LABEL, intro: "Claude liest über den Connector " + (sessions.length === 1 ? "die Sitzung" : "die Sitzungen") + ", schreibt das Fachwissen und speichert es erst nach Ihrer Zustimmung.",
  prompt: () => knowledgePrompt(sessions) });

/* ---------- Connector ---------- */
const STALE_CLAUDE = "Achtung: Der Schulportal-Eintrag wurde danach geändert – passe das Fachwissen mit update_lesson (" + KNOWLEDGE_ARG + ") an, wenn sich die Inhalte der Stunde geändert haben.";
/* Abschnitt von get_lesson (nur Gymnasium; direkt nach der Zusammenfassung): l = Zeile der Sitzung (teacher_knowledge, _at, _plan, portal) */
export function knowledgeLessonLines(l) {
  const t = String((l && l.teacher_knowledge) || "").trim(), out = ["", "## " + KNOWLEDGE_TITLE];
  if (!t) return [...out, "(noch leer – schreibe es mit update_lesson und " + KNOWLEDGE_ARG + ", etwa " + KNOWLEDGE_WORDS.min + " bis " + KNOWLEDGE_WORDS.max +
    " Wörter, sobald du Unterrichtsinhalte dieser Sitzung ablegst)"];
  out.push(t, "(Stand: " + (l.teacher_knowledge_at ? fmtStampBerlin(l.teacher_knowledge_at) : "unbekannt") + ")");
  if (knowledgeOutdated(t, l.teacher_knowledge_plan, l.portal)) out.push(STALE_CLAUDE);
  return out;
}
/* Rückmeldung von update_lesson zum Fachwissen: Wortzahl, Anfang und Hinweise zur Form */
export function knowledgeNote(text) {
  const t = String(text || "").trim();
  if (!t) return KNOWLEDGE_TITLE + " gelöscht.";
  const words = knowledgeWords(t);
  const out = [KNOWLEDGE_TITLE + " gespeichert (" + words + (words === 1 ? " Wort" : " Wörter") + ", beginnt mit „" + (t.length > 80 ? t.slice(0, 77).trimEnd() + " …" : t) + "“). " +
    "Unterricks zeigt es der Lehrkraft in der Sitzung und nimmt es in den Podcast zu ihrem Unterrichtstag auf."];
  if (/(\*\*|~~|__|`|\[\[pdf:)|^\s*(#{1,6}\s|[-*•]\s|\d+[.)]\s|\|)/m.test(t)) out.push("Achtung: Das Fachwissen erscheint als schlichter Text – schreibe es ohne Markdown, Schulportal-Zeichen, Verweise [[pdf:…]], Aufzählungszeichen und Tabellen.");
  if (words > KNOWLEDGE_WARN.max) out.push("Es ist länger als vorgesehen (etwa " + KNOWLEDGE_WORDS.min + " bis " + KNOWLEDGE_WORDS.max + " Wörter) – kürze es, wenn möglich.");
  else if (words < KNOWLEDGE_WARN.min) out.push("Es ist kürzer als vorgesehen (etwa " + KNOWLEDGE_WORDS.min + " bis " + KNOWLEDGE_WORDS.max + " Wörter) – erkläre die Grundzüge des Fachwissens etwas ausführlicher.");
  return out.join(" ");
}
/* Erinnerung in der Antwort von save_schulportal_entry (nach der zur Zusammenfassung): fehlt das Fachwissen oder passt es nicht mehr zur Planung – nicht in der
   Grundschule und nicht, solange eine Selbstlern-Phase bzw. bestätigte Vertretung gilt (absent) */
export const KNOWLEDGE_MISSING = " Schreibe zum Schluss auch das „" + KNOWLEDGE_TITLE + "“ mit update_lesson (" + KNOWLEDGE_ARG + ") – es fehlt in dieser Sitzung noch.";
export const KNOWLEDGE_OLD = " Das „" + KNOWLEDGE_TITLE + "“ beruht auf der vorigen Planung – passe es zum Schluss mit update_lesson (" + KNOWLEDGE_ARG + ") an, wenn sich die Inhalte geändert haben.";
export function knowledgeReminder(l, planText, absent = false) {
  if (!l || !hasKnowledge(l.klass) || absent) return "";
  const t = String(l.teacher_knowledge || "").trim();
  if (!t) return KNOWLEDGE_MISSING;
  return knowledgeOutdated(t, l.teacher_knowledge_plan, planText) ? KNOWLEDGE_OLD : "";
}

/* ---------- Oberfläche (Texte der Karte, auch für Tests) ---------- */
export const KNOWLEDGE_EMPTY = "Noch kein Fachwissen. Claude schreibt es, wenn Sie die Planung im Chat ablegen lassen – oder Sie tragen es selbst ein.";
export const KNOWLEDGE_STALE = "Der Schulportal-Eintrag wurde danach geändert – das Fachwissen passt vielleicht nicht mehr ganz.";
export const KNOWLEDGE_INTRO = "Die Grundzüge des Fachwissens, das Sie brauchen, um die Inhalte dieser Stunde zu erklären – nur für Sie (nie für die Schüler:innen). " +
  "Unterricks nimmt es in den Podcast zu Ihrem Unterrichtstag auf.";
/* Zeile im zugeklappten Kopf der Karte: „noch leer“ bzw. „etwa 230 Wörter“ */
export const knowledgeBadge = (text) => { const n = knowledgeWords(text); return n ? n + (n === 1 ? " Wort" : " Wörter") : "noch leer"; };
