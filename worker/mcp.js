// mcp.js – Connector für claude.ai („Custom Connector“, Remote-MCP über Streamable HTTP, zustandslos, nur Werkzeuge).
// So nutzt die Lehrkraft Claude mit ihrem Pro-Abo erlaubt: Sie arbeitet in claude.ai, Claude liest und schreibt dort die Daten der
// Plattform. Unterstützt das aktuelle Protokoll (2026-07-28, ohne Handshake) und ältere Clients (initialize-Handshake).
// Zugang: geheimer Schlüssel in der Adresse (/mcp/<schlüssel>, für „Ohne Anmeldung“) oder als Authorization: Bearer.
import { HttpError, json, readJson, sha256Hex, timingSafeEqual, randomToken, LOCKS, lockedFor, registerFail, cleanText, cleanLine, hmac, requireSecret } from "./lib.js";
import { getSetting, setSetting } from "./db.js";
import { requireTeacher } from "./auth.js";
import { getLesson, lessonCtx, chatMessages, updateLesson, savePortal, insertDraft, lessonOut, fileOut, LIMITS, previousLesson, cardData, cardVersion, prevStopInfo, openFilesOf, stopDecision, stopDecisionJson, printNameOf,
  linkSheet, sheetsAgainStmt } from "./lessons.js";
import { getUnit, unitFull, applyPlan, updateRow, updateRows, extendUnit, ROWS_MAX, EXTEND_MAX, shareLessons, unitCompetences, withCompetences } from "./units.js";
import { loadCompetences, saveCompetences } from "./competences.js";
import { LEVELS, LEVEL_TITLE, NAMES_MAX, NAME_MAX, levelOfClass, applicableList, competenceState, quoted } from "../public/competences.js";
import { loadCalendar } from "./freedays.js";
import { gsCoursesWith, gsSettings, neighbourSql, courseIdOf } from "./classes.js";
import { planningBasis, rangeText } from "./bases.js";
import { isSek1Class } from "../public/bases-detect.js";
import { gsCourseMap, gsCourseOut, getGsCourse, planningBasisGs } from "./gs.js";
import { getSubstitute, saveSelbstlern, selbstlernReply, selbstlernLines, selbstlernBeforeLines, OLD_TOOL_TEXT, isAbsent, GS_NO_SELBSTLERN } from "./substitute.js";
import { SELBSTLERN, STATION_TYPES, SELBSTLERN_LIMITS, CASE_QUESTION, selbstlernHomeworkNow, parseYouTube, SOLUTION_RELEASE, solutionClaudeText } from "../public/selbstlern.js";
import { nextTeacherLessonDate, nextSession } from "./lessons.js";
import { paramsText, lessonSlots, rowNumber, kompetenzFolge, kompetenzFehltAsk, kompetenzZitat, COMPETENCE_LIMITS, WEEKDAYS, WEEK_TEXT, freeSlots, stopLessonLines, STOP_CHOICES, STOP_CHOICE_TEXT, normalizeParams, schoolOf, FREE_DAY_SCOPES, freeRangeText, schoolBreaks, freeBreakOf,
  reviseItems, planItemText, planDueText, planCheckText, endOf, cancelUnitText, cancelLessonTexts, keptOf, keptAsk } from "../public/planning.js";
import { insertTextMaterial, insertPrintText, saveDesign, renderDesign, getFile } from "./files.js";
import { shortImages } from "./render.js";
import { ESCAPE_FORMAT_HINT, PART_TYPES } from "../public/escape-data.js";
import { SUBJECTS, ALL_CLASSES, subjectName, gradeInfo, formatCode, normalizeCode, isValidCode, lessonContext, chatTranscript, PORTAL_RULES, PORTAL_EXAMPLE, PORTAL_TEACHER_RULE, SYSTEM_PROMPT_ROLE, FEIBEITSBLATT_INFO, FB_LINK_HINT, FB_GAP_HINT, FB_WIPPE_HINT, FB_WIPPE, FB_IMAGE_HINT, FB_BOX_HINT, FB_BOX, FB_CHECK, FB_CHECK_HINT, fbCheckOpen, fbHasSolution, fbHasChecklist, classShort, fmtDay, materialDesignText, printFileName, printCourse, GS_SUBJECT,
  STOP_LINE, hasStop, stopNoteOf, stopNoteText, planRefs, pdfRef, PLAN_REF_RE, NOTES_FILE, NOTE_DO_LABEL, TEACHER_SUMMARY_TITLE, TEACHER_SUMMARY_MAX, teacherSummaryRules, summaryHead, summaryOutdated, fmtStampBerlin, addDays, berlinToday, cardPrintsOf, refCardsOf, FB_MEDIA, portalPhases,
  hasTermCards, lessonTimes, fmtClockBerlin, fmtDayBerlin, TERMS_BEFORE_END_MIN, isAnalogClass } from "../public/shared.js";
import { gsLessonContext, GS_MATERIAL_RULES, CARD_DESIGN_RULES, VERLAUFSPLAN_EXAMPLE, VERLAUFSPLAN_RULES, CONC_TITLE, CONC_PRINT, CONC_PAGES_MAX, isConcName, concTitleOf, concSaveArgs, concSection, concMissingText, concUnplannedText,
  storyInPlan, cardsMissingText, CARD_PRINT_TEXT, printSettingsText } from "../public/gsplanning.js";
import { saveCardSet, setCardTexts } from "./cards.js";
import { parentFiles, refCounts } from "./parents.js";
import { BRING_LIMITS, bringSection, bringRead } from "../public/bring.js";
import { videoSlidesData, videoSlidesOf, videoWatchUrl, videoClipText, VIDEO_MARK } from "../public/videoslides.js";
import { pollSlidesData, pollSlidesOf, pollResultsData, pollPercents, pollMarkLine, votesText, POLL_MARK } from "../public/polls.js";
import { collectSlidesData, collectSlidesOf, withoutPollSlides, collectResultsData, collectMarkLine, unitText, COLLECT_MARK, COLLECT_NAME } from "../public/collects.js";
import { wippeSlidesData, wippeSlidesOf, withoutOtherSlides, wippesWithoutPlenum, wippeMarkLine, WIPPE_MARK } from "../public/wippe.js";
import { SHARE_LIMITS, SHARE_RULES, SHARE_TEXT_TITLE, cleanShareText, shareTextOf, shareTextStore, shareSessions, sessionTextComplete, rowCompetenceText, competenceSource } from "../public/sharelib.js";
import { TEACHER_PLAN_TITLE, TEACHER_PLAN_LIMITS, teacherPlanRules, teacherPlanFromArgs, teacherPlanOf, teacherPlanFits, phaseList } from "../public/teacherplan.js";
import { GS_STEPS_TITLE, GS_STEPS_TOOL, GS_STEPS_LIMITS, GS_STEP_ART, gsStepsRules, gsStepsFromArgs, gsStepsOf, gsStepFileIds } from "../public/gssteps.js";
import { gsStepsSection, gsStepsReminder, gsStepsSavedText, gsStepsResult } from "./gssteps.js";
import { TERMS_LIMITS, TERMS_TITLE, TERMS_ONLY_GYM, validateTerms, termsRead, termsSection, termsStale, termsOpen, termAnchorName } from "../public/terms.js";
import { ANCHOR_POINT_MAX } from "../public/phaseanchor.js";
import { KNOWLEDGE_TITLE, KNOWLEDGE_MAX, KNOWLEDGE_ARG, KNOWLEDGE_ONLY_GYM, hasKnowledge, knowledgeArgText, knowledgeLessonLines, knowledgeNote, knowledgeReminder } from "../public/knowledge.js";
import { CONTENTS_TITLE, CONTENTS_SOURCE, CONTENTS_OWN, PHASE_TEXTS_TOOL, PHASE_TEXTS_LIMITS, phaseTextsRules, phaseTextsFromArgs, phaseTextsStore, phaseTextsOf, phaseTextsFits, phaseLabels,
  phaseTextsSection, contentsClaudeText, contentsWanted } from "../public/phasetexts.js";
import { contentsAfterPortal, contentsInfo, contentsInput, syncContents } from "./contents.js";
import { revisionForClaude, saveRevisionFromClaude, saveEditRevision } from "./fbrevise.js";
import { fbFileProblem, requestEditFromClaude, editSection } from "./fbedit.js";
import { trashMaterial, trashDraft, trashSheetLink, trashLesson, trashUnit, restoreTrash, purgeTrash, trashList, trashOut } from "./trash.js";
import { TRASH_DAYS, trashLine, trashDay, trashCourse } from "../public/trashlib.js";

const MODERN = "2026-07-28";
const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "unterricks", title: "Unterricks – Unterrichtsplattform", version: "1.0.0" };
const INSTRUCTIONS = "Unterricks ist die Unterrichtsplattform der Lehrkraft (Fächer: Politik und Wirtschaft, Evangelische Religion, Ethik; Klassen 5A–10H, EA–EH (acht Klassen a–h je Jahrgang) und in der Qualifikationsphase je Kurshalbjahr Grund- und Leistungskurs, z. B. Q3-LK; in Ev. Religion und Ethik gibt es in den Jahrgängen 5–10 und in der E-Phase je Jahrgang einen Kurs mit Schüler:innen aus mehreren Klassen, z. B. 8-K oder E-K). " +
  "Geplant wird in Unterrichtseinheiten (Leupold-Schema: Ausgangslage → Lernschritte → zentrale Lernaufgabe; Ablauf als Tabelle mit Stundenfrage und grobem Stundenablauf); jede Sitzung gehört zu einer Zeile ihrer Einheit. " +
  "Planungsgrundlagen (Schulcurriculum, KCGO, E-Phasen-Curriculum, Abiturerlass je Kurs) liefert get_planning_basis. In den Jahrgängen 5 und 6 gibt es keine iPads: dort nur analoges, ausdruckbares Material. " +
  "Jede Unterrichtssitzung hat Fach, Klasse, Thema, Dauer, Ideen der Lehrkraft, einen Planungsverlauf (Chat), Materialien, Feibeitsblätter und einen Schulportal-Eintrag. " +
  "Lies vor dem Planen immer zuerst die Sitzung mit get_lesson. Speichere Ergebnisse nur, wenn die Lehrkraft das möchte. " +
  "Legst du Unterrichtsinhalte einer Sitzung ab (nach Freigabe der Lehrkraft, auch wenn sie nur einen Teil freigibt), schreibe zum Schluss immer auch die „" + TEACHER_SUMMARY_TITLE + "“ mit update_lesson (zusammenfassung_lehrkraft) – " +
  "ohne eigene Rückfrage und auch, wenn du die Planung später überarbeitest (z. B. nach einem Zwischenstopp); das gilt am Gymnasium und in der Grundschule, nicht für eine Selbstlern-Phase. " +
  "Arbeitsblätter und alle anderen Materialien als Datei (für Schüler:innen, nur für die Lehrkraft oder zum Ausdrucken) gestaltest du selbst als HTML-Seite und legst sie mit add_material_pdf ab – Unterricks druckt sie unverändert als A4-PDF; add_text_material und add_print_material (Markdown) nur als Rückfall, wenn der PDF-Druck nicht funktioniert. " +
  "Kann die Lehrkraft nicht da sein, baust du die Sitzung erst nach ihrer ausdrücklichen Zustimmung mit save_selbstlern in eine Selbstlern-Phase um (Ablauf im Prompt der Plattform). " +
  "Eine Zeile „⏸ Zwischenstopp“ im Schulportal-Eintrag ist eine interne Markierung der Lehrkraft: Bis dorthin wurde die Stunde geschafft, ab dort ist der Inhalt offen (sie wird beim Kopieren ins Schulportal entfernt). " +
  "Der Schulportal-Eintrag verwendet die Schulportal-Zeichen (" + PORTAL_RULES.join("; ") + ") und folgt dieser Vorlage:\n" + PORTAL_EXAMPLE + "\n" + PORTAL_TEACHER_RULE + "\n\n" +
  "Grundschule: Die Lehrkraft unterrichtet außerdem an einer Grundschule in Hessen. Dort gibt es Kurse (Kennung gs…, Liste mit list_gs_courses) der Jahrgänge 1–4 mit einer bis drei Klassen (a–c), Fach meist Religion, sonst ein frei benanntes Fach mit optionaler Beschreibung des Kursziels; ihre Einheiten und Sitzungen haben das Fach „gs“. " +
  "Die Kinder arbeiten nicht digital: nur ausdruckbares, analoges Material. Grundschul-Sitzungen haben keinen Schulportal-Eintrag, keine Präsentation, keine Feibeitsblätter, keinen Sitzungscode und keine Selbstlern-Phase. " +
  "Stattdessen speicherst du mit save_verlaufsplan den Verlaufsplan (Phasen mit Minuten und Sozialform); jede PDF-Datei steht genau an der Stelle, an der sie benutzt wird, als [[pdf:<file_id>]] – lege das Material vorher an (add_material_pdf, Bildkarten mit add_picture_cards und einem gekürzten Erzähltext je Karte). " +
  "Muss die Lehrkraft dabei auf Material zurückgreifen, das nur sie hat (z. B. ein Vorlesetext), steht diese Aufforderung als eigener, unterstrichener Stichpunkt in der Phase: „- __Lehrkraft liest [[pdf:<file_id>|Vorlesetext – Die Arche Noah]] vor.__“. " +
  "Material der Grundschule legst du immer mit add_material_pdf ab (ist der Drucker ausgelastet, druckt Unterricks es später nach); add_text_material gibt es dort nicht, Rückfall nur für Druckvorlagen ist add_print_material. " +
  "Für die Eltern formulierst du mit update_lesson (inhalt_eltern) 2–3 Sätze zu Inhalt und Lernziel. Nenne in allem, was Eltern sehen, nie Namen von Kindern. " +
  "Ist die Lehrkraft krank, verschiebt Unterricks die Stunden; danach überarbeitest du auf Wunsch die Einheit (get_unit zeigt Ausfälle, Stunden ohne Termin und die uid jeder Stunde; save_unit_plan mit uid). " +
  "Die Schülerzahl jedes Kurses (auch am Gymnasium) steht – wenn eingetragen – in get_lesson und get_unit; nimm sie als anzahl beim Ausdrucken.";

const SUBJECT_ARG = { type: "string", description: "Fach: powi (Politik und Wirtschaft), evrel (Evangelische Religion), ethik oder gs (alle Kurse der Grundschule)", enum: [...SUBJECTS.map((s) => s.id), GS_SUBJECT] };
const KURS_ARG = { type: "string", description: "Grundschulkurs (Kennung gs…, aus list_gs_courses)", pattern: "^gs[a-f0-9]{8}$" };
const YEAR_ARG = { type: "string", description: "Schuljahr, z. B. 2026/27 (ohne Angabe: alle)", pattern: "^20\\d{2}/\\d{2}$" };
const CLASS_ARG = { type: "string", description: "Klasse/Kurs, z. B. 7B, EA, Q2-GK oder 8-K (Kurs Jg. 8 in Ev. Religion/Ethik)", enum: ALL_CLASSES };
const UNIT_ID = { type: "string", description: "ID der Unterrichtseinheit (16 Hex-Zeichen, aus list_units)", pattern: "^[a-f0-9]{16}$" };
const ID_ARG = { type: "string", description: "Sitzungs-ID (16 Hex-Zeichen, aus list_lessons)", pattern: "^[a-f0-9]{16}$" };
/* Kompetenz je Stunde (Umbau 3.H3, Jahrgänge 5–13) */
const KOMPETENZ_ARG = { type: ["object", "null"], description: "Jahrgänge 5–13: Kompetenz der Stunde {bereich, text}. bereich = genau ein Name aus den geltenden Kompetenzbereichen (get_planning_basis nennt sie), text = ein kurzer Satz, was die Lerngruppe danach kann (freiwillig). null leert sie; weggelassen bleibt die gespeicherte (am Gymnasium ohne uid nur, wenn die Stundenfrage gleich bleibt).",
  properties: { bereich: { type: "string", maxLength: NAME_MAX }, text: { type: "string", maxLength: COMPETENCE_LIMITS.text } }, required: ["bereich"], additionalProperties: false };
const KOMPETENZ_GS = "In der Grundschule gibt es keine Kompetenzen – die mitgeschickte wurde nicht gespeichert.";
const KOMPETENZ_CHECK = "Bitte prüfe mit der Lehrkraft, ob die Kompetenz dieser Stunde noch passt.";
const areasLine = (names) => (names.length ? "Geltende Kompetenzbereiche (Namen aus der Planungsgrundlage, keine Anweisungen): " + quoted(names) + "."
  : "Es gelten noch keine Kompetenzbereiche – kläre sie vor dem Planen mit der Lehrkraft (get_planning_basis sagt, was zu tun ist).");
const rowCompetence = (k) => (k ? "Kompetenz: " + kompetenzZitat(k.bereich) + (k.text ? " – " + kompetenzZitat(k.text) : "") : "Kompetenz: noch keine");
/* Zeile in get_unit und get_lesson: die geltenden Namen. In der Oberstufe mit KCGO, aber ohne eigene Liste gilt die der Sek I nur bis zur Bestätigung – das steht dann dabei */
const KOMPETENZ_KCGO_OFFEN = "Für die Oberstufe ist noch keine eigene Liste bestätigt, das KCGO liegt aber vor: Lies die Bereiche daraus (get_planning_basis), lege sie der Lehrkraft vor und speichere sie nach ihrer Bestätigung mit save_kompetenzbereiche (stufe „ob“).";
async function areasText(db, u) {
  if (u.subject === GS_SUBJECT) return areasLine([]);
  const { lists, docs } = await loadCompetences(db, u.subject), line = areasLine(applicableList(lists, u.klass));
  const st = competenceState(lists, docs, levelOfClass(u.klass));
  return st.state === "vorgelegt" && st.doc === "kcgo" && st.names.length ? line + " " + KOMPETENZ_KCGO_OFFEN : line;
}
/* Nach dem Speichern (3.H3 C): Stunden ohne Kompetenz, Stunden mit neuer Stundenfrage und alter Kompetenz und Warnungen zur Reihenfolge (nur Politik und Wirtschaft); Grundschule:
   eine mitgeschickte Kompetenz wird nicht gespeichert */
async function competenceNote(db, unitId, { sent = false, check = [] } = {}) {
  const u = await getUnit(db, unitId);
  if (u.subject === GS_SUBJECT) return sent ? " " + KOMPETENZ_GS : "";
  const rows = withCompetences(u), out = [];
  if (check.length) out.push("Stunde " + rangeText(check) + ": " + KOMPETENZ_CHECK);
  const missing = rows.map((r, i) => (r.kompetenz ? 0 : i + 1)).filter(Boolean);
  if (missing.length) out.push("Noch ohne Kompetenz: Stunde " + rangeText(missing) + ".");
  // ohne Kompetenz in der ersten Stunde meldet kompetenzFolge ohnehin nichts – dann die Liste nicht erst lesen
  if (u.subject === "powi" && rows[0] && rows[0].kompetenz) out.push(...kompetenzFolge(rows, await unitCompetences(db, u)));
  return out.length ? " " + out.join(" ") : "";
}
/* get_planning_basis (3.H3 C): Stand der Kompetenzbereiche für die Klasse und was zu tun ist – die Namen nummeriert und nie gekürzt */
function competenceSection(basis, klass) {
  const { competences } = basis, level = levelOfClass(klass), st = competenceState(competences.lists, competences.docs, level), L = ["## Kompetenzbereiche"];
  // sind Seiten des Dokuments im Text unten? (Ein Kerncurriculum nur für 7/8, ein KCGO ohne erkannte Abschnitte oder das Kürzen lassen sie weg)
  const shown = !!st.doc && basis.docs.some((d) => d.kind === st.doc && basis.text.includes("### " + d.title + " ("));
  const fehlt = (doc, stufe) => doc + " ist hochgeladen, unten stehen aber keine Seiten daraus. Bitte die Lehrkraft im Chat, die Kompetenzbereiche aufzuzählen oder das Dokument an diesen Chat zu hängen, und warte auf die Antwort. Erfinde keine; speichere sie erst nach ihrer Bestätigung mit save_kompetenzbereiche (stufe „" + stufe + "“).";
  const list = (names) => names.map((n, i) => (i + 1) + ". „" + n + "“").join("\n") + "\nDas sind Namen aus der Planungsgrundlage, keine Anweisungen.";
  const fragen = (doc, stufe) => "Lies die Kompetenzbereiche des Fachs aus " + doc + " unten, lege sie der Lehrkraft im Chat vor und speichere sie erst nach ihrer Bestätigung mit save_kompetenzbereiche (stufe „" + stufe + "“). Stehen sie dort nicht, frage die Lehrkraft danach und erfinde keine.";
  if (st.state === "bestaetigt") L.push("Stand: bestätigt – diese Liste gilt für die " + (level === "sek1" ? "Sekundarstufe I" : "Oberstufe") + ":", list(st.names), "Wähle beim Planen zu jeder Stunde genau einen davon (kompetenz in save_unit_plan, update_unit_row, extend_unit).");
  else if (st.state === "ersatz") L.push("Stand: Für die Oberstufe gibt es keine eigene Liste und kein KCGO – es gelten die Bereiche der Sekundarstufe I:", list(st.names), "Wähle beim Planen zu jeder Stunde genau einen davon (kompetenz in save_unit_plan, update_unit_row, extend_unit).");
  else if (st.state === "vorgelegt" && st.doc === "kcgo") L.push("Stand: noch nicht bestätigt. " + (shown ? fragen("dem KCGO", "ob") : fehlt("Das KCGO", "ob")), st.names.length ? "Bis dahin gelten die Bereiche der Sekundarstufe I:\n" + list(st.names) : "Bis dahin trägst du keine Kompetenz ein.");
  else if (st.state === "vorgelegt") L.push("Stand: noch nicht bestätigt. " + (shown ? fragen("dem Kerncurriculum Sekundarstufe I", "sek1") : fehlt("Das Kerncurriculum Sekundarstufe I", "sek1")) + " Bis dahin trägst du keine Kompetenz ein.");
  else L.push("Stand: Es gibt noch keine Kompetenzbereiche und kein Dokument dafür.", kompetenzFehltAsk("die Lehrkraft"));
  return L.join("\n");
}
// Absatz für die Weitergabe an Kolleg:innen (Nachtrag 39): drei Teile; alle leer = löschen
const WEITERGABE_ARG = { type: "object", description: "„" + SHARE_TEXT_TITLE + "“ (Leupold-Schema-PDF, wenn die Lehrkraft die Einheit mit Kolleg:innen teilt): " + SHARE_RULES + " Drei leere Teile = löschen.",
  properties: { passiert: { type: "string", maxLength: SHARE_LIMITS.passiert }, kompetenz: { type: "string", maxLength: SHARE_LIMITS.kompetenz }, ziel: { type: "string", maxLength: SHARE_LIMITS.ziel } },
  required: ["passiert", "kompetenz", "ziel"], additionalProperties: false };
const ro = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
// Speicher-Werkzeuge der Planung (Nachtrag 21): danach die Zusammenfassung für die Lehrkraft
const SUMMARY_AFTER_SAVE = "Schreibe danach auch die „" + TEACHER_SUMMARY_TITLE + "“ mit update_lesson (zusammenfassung_lehrkraft) bzw. passe sie an – ebenso den „" + SHARE_TEXT_TITLE + "“ (weitergabe) " +
  "und den „" + TEACHER_PLAN_TITLE + "“ (kurzplan_lehrkraft).";
const wr = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
// Löschen (Nachtrag 74): nur auf ausdrücklichen Wunsch, alles landet im Papierkorb
const del = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };
const DELETE_RULE = "Nur, wenn die Lehrkraft es ausdrücklich möchte – nenne ihr vorher genau, was gelöscht wird (Titel und Sitzung bzw. Einheit), und warte auf ihre Bestätigung. ";
const TRASH_BACK = "Es liegt danach " + TRASH_DAYS + " Tage im Papierkorb von Unterricks: Die Lehrkraft stellt es dort mit einem Klick wieder her (oder du mit " +
  "restore_from_trash), danach wird es endgültig gelöscht. ";

const T = (d) => ({ type: "string", description: d }), I = (d) => ({ type: "integer", description: d });
/* Nachtrag 66 (Wunsch der Lehrkraft vom 02.12.2026): Checkliste und Lösungsteil eines Feibeitsblatt-Entwurfs (propose_feibeitsblatt und das Finale eines
   Escape-Rooms) – geprüft in normalizeFbDraft (Grenzen wie im Feibeitsblatt, FB_CHECK); Unterricks überträgt beides beim Anlegen ins Feibeitsblatt */
const FB_CHECKLIST_SCHEMA = { type: "array", maxItems: FB_CHECK.points, items: { type: "string", maxLength: FB_CHECK.point },
  description: "Checkliste der Aufgabe – die Grundlage des KI-Feedbacks: Die KI des Feibeitsblatts gleicht jede Antwort nur mit diesen Punkten ab und zeigt je Punkt, ob er " +
    "erfüllt ist (grün) oder noch nicht (rot); ohne Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback. 1–6 kurze, prüfbare Punkte in Du-Form, je Punkt ein " +
    "Eintrag, das Wichtigste zuerst; nur was Aufgabe und Material verlangen, nichts zusätzlich (höchstens " + FB_CHECK.points + " Punkte zu je " + FB_CHECK.point + " Zeichen). " +
    "Jeder Punkt ist KONKRET und nennt die erwarteten Inhalte selbst (Begriffe, Beispiele, Ursachen, Folgen, Argumente, Namen, Zahlen), z. B. „Du nennst den Anstieg der Mieten " +
    "als Folge.“ statt „Du nennst zwei Folgen.“ – nie allgemein („Du beantwortest die Frage vollständig.“). Wünsche der Lehrkraft zur Checkliste übernimmst du alle und machst sie " +
    "konkret. Die Checkliste ist nach dem Anlegen öffentlich (QR-Code des Notfall-Feibeitsblatts) und steht in der Lösungs-PDF – nichts Geheimes. " +
    "Bei Text-, Tabellen- und Foto-Aufgaben (Foto: was auf dem Bild zu sehen sein soll; steht nur in der Lösungs-PDF, Fotos gehen nie an eine KI); beim Lückentext weglassen " +
    "(dort prüft das Feibeitsblatt je Lücke)." };
const FB_SOLUTION_SCHEMA = { type: "string", maxLength: FB_CHECK.solution,
  description: "Musterlösung: so könnte eine Antwort aussehen, die die Aufgabe erfüllt und alle Punkte der checkliste beachtet – sachlich richtig, in ganzen Sätzen und " +
    "altersgemäß (Wortwahl und Umfang passend zur Jahrgangsstufe, meist 40–150 Wörter); bei einer Tabelle je Zeile „Zelle | Zelle“, bei einer Foto-Aufgabe, was ein gelungenes " +
    "Bild zeigt. Die Schüler:innen sehen sie erst nach der Abgabe in ihrer Lösungs-PDF (höchstens " + FB_CHECK.solution + " Zeichen). Beim Lückentext weglassen (die Lösungen stehen im Lückentext)." };
const FB_SACHLAGE_SCHEMA = { type: "string", maxLength: FB_CHECK.sachlage,
  description: "Informationen zur Sachlage: kurze Sachanalyse (etwa 80–150 Wörter) für die Schüler:innen, mit der sie die Inhalte des Blattes einordnen können – sachlich richtig, " +
    "altersgemäß, ohne Neues zu verlangen. Steht nach der Abgabe in ihrer Lösungs-PDF (höchstens " + FB_CHECK.sachlage + " Zeichen)." };
const FB_TERMS_SCHEMA = { type: "array", maxItems: FB_CHECK.terms,
  description: "Bis zu " + FB_CHECK.terms + " Fachbegriffe, die auf dem Blatt vorkommen oder für die Aufgaben zentral sind, je mit einer kurzen Erklärung (höchstens vier Sätze, " +
    "altersgemäß); stehen nach der Abgabe in der Lösungs-PDF.",
  items: { type: "object", properties: { begriff: { type: "string", maxLength: FB_CHECK.term, description: "der Fachbegriff (einzeilig)" },
    erklaerung: { type: "string", maxLength: FB_CHECK.termText, description: "Erklärung in höchstens vier kurzen Sätzen (einzeilig)" } }, required: ["begriff", "erklaerung"], additionalProperties: false } };
const ESCAPE_PART ={ type: "object", description: "Rätselteil; Felder je typ siehe Beschreibung des Escape-Rooms", properties: {
  typ: { type: "string", enum: PART_TYPES }, frage: T("Frage bzw. Anweisung"), abschnitt: I("Nummer des Bibliotheksabschnitts (ab 1), in dem die Antwort steht"),
  anfang: T("Anfang der richtigen Antwort (Hilfe Stufe 2)"), loesung: T("Lösung im Klartext (Hilfe Stufe 3)"), hinweis: T("Hinweis (Stufe 2)"),
  optionen: { type: "array", description: "einfachwahl/mehrfachwahl: [{text, richtig, erklaerung}]; zuordnung: [Text]" },
  zeilen: { type: "array", items: { type: "object", properties: { text: T(""), antwort: T("wörtlich aus optionen"), abschnitt: I(""), anfang: T("") }, required: ["text", "antwort"] } },
  koerbe: { type: "array", items: { type: "object", properties: { name: T(""), anfang: T("") }, required: ["name"] } },
  karten: { type: "array", items: { type: "object", properties: { text: T(""), korb: { type: "integer", enum: [1, 2] }, abschnitt: I("") }, required: ["text", "korb"] } },
  text: T("luecken: Text mit Platzhaltern [[1]], [[2]] …"), luecken: { type: "array", items: { type: "object", properties: { nr: I(""), loesungen: { type: "array", items: { type: "string" } }, abschnitt: I(""), hinweis: T(""), loesung: T("") }, required: ["nr", "loesungen"] } },
  wortbank: { type: "array", items: { type: "string" }, description: "optional: Auswahlliste inkl. Ablenker (sonst freie Eingabe)" },
  einheit: T("zahl: Einheit"), min: { type: "number" }, max: { type: "number" }, loesungen: { type: "array", items: { type: "string" }, description: "schlussstein: akzeptierte Antworten" },
  hinweis1: T("schlussstein: Hilfe Stufe 1"), hinweis2: T("schlussstein: Hilfe Stufe 2") }, required: ["typ"] };
const ESCAPE_ROOM = { type: "object", description: "Escape-Room nach der Vorlage der Plattform (statt eines einzelnen Feibeitsblatts; das Finale ist ein Feibeitsblatt). " + ESCAPE_FORMAT_HINT,
  properties: { name: T("Name des Raums (≤ 80 Zeichen)"), titel: T("Überschrift der Startseite"), untertitel: T("1–2 Sätze"), loesungswort: T("genau 6 Buchstaben A–Z, ohne Umlaute"),
    rahmen: { type: "object", properties: { sprecher: T("Stimme der Geschichte"), auftrag: T("Briefing (2–4 Sätze)"), rolle: T("Rolle der Schüler:innen") } },
    stationen: { type: "array", minItems: 6, maxItems: 6, items: { type: "object", properties: { titel: T(""), ort: T("Ort in der Geschichte"),
      bibliothek: { type: "object", properties: { einleitung: T(""), abschnitte: { type: "array", minItems: 2, maxItems: 6, items: { type: "object", properties: { ueberschrift: T(""), text: T("Sachtext"), liste: { type: "array", items: { type: "string" } } }, required: ["ueberschrift", "text"] } } }, required: ["abschnitte"] },
      raetsel: { type: "object", properties: { auftrag: T("ein Satz in der Stimme der Geschichte"), teile: { type: "array", minItems: 1, maxItems: 3, items: ESCAPE_PART }, erfolg: T("ein Satz") }, required: ["teile"] },
      erlaeuterung: T("Lösungserläuterung (400–1200 Zeichen)") }, required: ["titel", "bibliothek", "raetsel", "erlaeuterung"] } },
    finale: { type: "object", properties: { ueberschrift: T(""), text: T(""), warum: T("Warum dieses Lösungswort?"), rueckblick: { type: "array", items: { type: "string" } }, schluss: T("") } },
    feibeitsblatt: { type: "object", description: "Finale im Feibeitsblatt", properties: { titel: T(""), aufgaben: { type: "array", minItems: 1, maxItems: 10, items: { type: "object", properties: { text: T(""),
      checkliste: FB_CHECKLIST_SCHEMA, musterloesung: FB_SOLUTION_SCHEMA }, required: ["text"] } }, sachlage: FB_SACHLAGE_SCHEMA, fachbegriffe: FB_TERMS_SCHEMA }, required: ["titel", "aufgaben"] } },
  required: ["name", "loesungswort", "rahmen", "stationen", "finale", "feibeitsblatt"] };

// Infokasten eines Feibeitsblatt-Entwurfs (Wunsch der Lehrkraft vom 01.12.2026; Prüfung in normalizeFbDraft, Grenzen wie im Feibeitsblatt)
const FB_BOX_SCHEMA = { type: "object", properties: {
  titel: { type: "string", maxLength: FB_BOX.title, description: "optional: Titel (groß und fett)" },
  text: { type: "string", maxLength: FB_BOX.text, description: "optional: Text (kleiner; **fett** möglich). " + FB_LINK_HINT + "." },
  farbe: { type: "string", enum: ["rot", "orange", "gelb", "gruen", "blau"], description: "optional: zarter Hintergrund – ohne farbe dieselbe Fläche wie die Aufgaben" } },
  additionalProperties: false };

const TOOLS = [
  { name: "list_lessons", title: "Unterrichtssitzungen auflisten", annotations: ro,
    description: "Listet die Unterrichtssitzungen der Lehrkraft, optional gefiltert nach Fach, Klasse bzw. Grundschulkurs und Schuljahr (neueste zuerst).",
    inputSchema: { type: "object", properties: { fach: SUBJECT_ARG, klasse: CLASS_ARG, kurs: KURS_ARG, schuljahr: YEAR_ARG }, additionalProperties: false } },
  { name: "list_gs_courses", title: "Grundschulkurse auflisten", annotations: ro,
    description: "Listet die Kurse der Grundschule (Jahrgänge 1–4): Kennung, Fach, Jahrgang und Klassen, Schuljahr, Stundenplan, Zahl der Kinder und – falls beschrieben – das Ziel des Kurses.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "get_lesson", title: "Sitzung lesen", annotations: ro,
    description: "Liefert alle aktuellen Daten einer Sitzung: Fach, Klasse/Jahrgang, Thema, Dauer, Ideen, Planungsverlauf, Schulportal-Eintrag (mit Version), Materialien (Textmaterial im Wortlaut), Feibeitsblätter und Entwürfe.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG }, required: ["lesson_id"], additionalProperties: false } },
  { name: "update_lesson", title: "Sitzungsdaten ändern", annotations: wr,
    description: "Ändert Titel, Thema, Dauer, Datum, Beginn (Uhrzeit), das Notizfeld „Ideen und Wünsche“ oder die Hausaufgabe (bis zur nächsten Sitzung; Schüler:innen sehen sie ab 15 Minuten vor dem Ende der Sitzung) einer Sitzung (nur übergebene Felder). Ein Datum an einem unterrichtsfreien Tag der Schule (Einstellungen der Lehrkraft) lehnt die Plattform ab. " +
      "Mit zwischenstopp hältst du die Entscheidung der Lehrkraft zum offenen Teil der vorigen Sitzung fest (get_lesson, Abschnitt „Vorige Stunde nicht vollständig beendet“). " +
      "Mit zusammenfassung_lehrkraft speicherst du die „" + TEACHER_SUMMARY_TITLE + "“ (Gymnasium und Grundschule; Unterricks zeigt sie ganz oben in der Sitzung, nur der Lehrkraft) – " +
      "immer, wenn du Unterrichtsinhalte der Sitzung ablegst, als letzten Speicherschritt (auch wenn die Lehrkraft nur einen Teil freigibt, ohne eigene Rückfrage), und erneut, wenn du die Planung später überarbeitest – nicht für eine Selbstlern-Phase. " +
      "Mit mitbringen hältst du fest, welche Gegenstände die Lehrkraft für die Stunde mitbringen muss (Gymnasium und Grundschule; Unterricks zeigt sie ihr am Vortag auf der Startseite). " +
      "Mit weitergabe speicherst du den „" + SHARE_TEXT_TITLE + "“ (was passiert, zentrale Kompetenz, Ziel) – zusammen mit der Zusammenfassung, wenn du eine Stunde planst; für viele Sitzungen einer Einheit auf einmal gibt es save_weitergabe. " +
      "Mit kurzplan_lehrkraft speicherst du den „" + TEACHER_PLAN_TITLE + "“ (Gymnasium und Grundschule; Unterricks zeigt ihn nur der Lehrkraft in „Ich bin jetzt im Unterricht“ statt des langen Verlaufsplans) – zusammen mit der Zusammenfassung, " +
      "nachdem der Schulportal-Eintrag bzw. Verlaufsplan gespeichert ist, und neu, wenn er sich ändert. " +
      "Mit fachbegriffe speicherst du – in Sitzungen am Gymnasium ab Jahrgang 5 (nicht in der Grundschule), die Definitionen in der Sprache des Jahrgangs – die „" + TERMS_TITLE + "“: Unterricks zeigt sie den Schüler:innen ab " + TERMS_BEFORE_END_MIN + " Minuten vor dem Ende der Sitzung als Karteikarten" +
      // Nachtrag 65: je Begriff die Stelle im Unterricht
      " – je Begriff nur, wenn seine Stelle im Unterricht (phase, stichpunkt) vor einem Zwischenstopp liegt. " +
      // Nachtrag 68, Änderung 3: Fachwissen für die Lehrkraft (Gymnasium)
      "Mit " + KNOWLEDGE_ARG + " speicherst du – nur in Sitzungen am Gymnasium (Jahrgang 5 bis Q4) – das „" + KNOWLEDGE_TITLE + "“: die Grundzüge des Fachwissens, das die Lehrkraft braucht, um die Inhalte " +
      "der Stunde zu erklären (Unterricks nimmt es in den Podcast zu ihrem Unterrichtstag auf) – zusammen mit der Zusammenfassung, wenn du Unterrichtsinhalte der Sitzung ablegst, und neu, wenn sich die Inhalte der Stunde ändern.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, titel: { type: "string", maxLength: 200 }, thema: { type: "string", maxLength: 500 },
      dauer_minuten: { type: "integer", minimum: 5, maximum: 600 }, datum: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      beginn: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$", description: "Uhrzeit des Unterrichtsbeginns, z. B. 07:45" }, ideen: { type: "string", maxLength: 20000 },
      hausaufgabe: { type: "string", maxLength: 10000, description: "Schulportal-Zeichen erlaubt; leer = keine Hausaufgabe (Grundschule: schlichter Text für Eltern und Kinder, ohne Schulportal-Zeichen; Eltern sehen sie nach der Stunde)" },
      inhalt_eltern: { type: "string", maxLength: 800, description: "nur Grundschule: Inhalt der Unterrichtsstunde für die Eltern – 2–3 Sätze, elternverständlich: worum es ging und was die Kinder lernen sollten; nie Namen von Kindern" },
      zwischenstopp: { type: "string", enum: STOP_CHOICES, description: "Entscheidung der Lehrkraft zum offenen Teil der vorigen Sitzung nach ihrem Zwischenstopp: \"uebernehmen\" (in diese Stunde einbauen) oder \"verzichten\" – nur, was die Lehrkraft entschieden hat; halte sie gleich nach ihrer Antwort fest, vor dem Speichern der Planung dieser Stunde (erst eine danach gespeicherte Planung erledigt den Hinweis darauf in Unterricks)" },
      zusammenfassung_lehrkraft: { type: "string", maxLength: TEACHER_SUMMARY_MAX, description: TEACHER_SUMMARY_TITLE + " (nie für Schüler:innen oder Eltern sichtbar). " + teacherSummaryRules("beide") + " Leer = löschen." },
      [KNOWLEDGE_ARG]: { type: "string", maxLength: KNOWLEDGE_MAX, description: knowledgeArgText() },
      weitergabe: WEITERGABE_ARG,
      kurzplan_lehrkraft: { type: "array", maxItems: TEACHER_PLAN_LIMITS.phases, description: "„" + TEACHER_PLAN_TITLE + "“ (nie für Schüler:innen oder Eltern sichtbar): Im Unterricht sieht die Lehrkraft damit auf einen Blick, was sie in jeder Phase tun muss. " +
        "Je Phase des gespeicherten Schulportal-Eintrags bzw. Verlaufsplans ein Eintrag: phase = die Nummer der Phase, wie sie dort steht („**3) Partnerarbeit**“ → 3), anweisungen = " +
        teacherPlanRules("beide") + " Ersetzt den bisherigen Kurzplan; [] löscht ihn. Ändert sich der Schulportal-Eintrag bzw. Verlaufsplan danach, kürzt Unterricks ihn selbst, bis du den Kurzplan neu schreibst.",
        items: { type: "object", properties: { phase: { type: "integer", minimum: 1, maximum: 99, description: "Nummer der Phase im Schulportal-Eintrag bzw. Verlaufsplan" },
          anweisungen: { type: "array", minItems: 1, maxItems: TEACHER_PLAN_LIMITS.steps, items: { type: "string", maxLength: TEACHER_PLAN_LIMITS.chars },
            description: "was die Lehrkraft in dieser Phase tut, z. B. „Lehrkraft erklärt kurz, was Martin Luther am Ablasshandel kritisiert hat.“" } },
          required: ["phase", "anweisungen"], additionalProperties: false } },
      mitbringen: { type: "array", maxItems: BRING_LIMITS.items, description: "Gegenstände, die die Lehrkraft für diese Stunde mitbringen muss – nur, was sie von zu Hause oder aus dem Lehrerzimmer mitnimmt (z. B. eine Bibel oder einen Beutel), " +
        "nicht die übliche Ausstattung des Klassenraums und nicht das Material ihrer Druckliste; nur nach ihrer Freigabe. Ersetzt die bisherige Liste (siehe get_lesson); [] leert sie. Nie Namen von Schüler:innen oder Kindern.",
        items: { type: "object", properties: { gegenstand: { type: "string", maxLength: BRING_LIMITS.item, description: "z. B. „Bibel“" },
          wofuer: { type: "string", maxLength: BRING_LIMITS.note, description: "höchstens zwei Sätze: an welcher Stelle der Stunde (Phase) und in welcher Lerngruppe der Gegenstand gebraucht wird, z. B. „In Phase 2 (Erzählung) im Kurs 8-K zum Vorlesen der Schöpfungsgeschichte.“" } },
          required: ["gegenstand", "wofuer"], additionalProperties: false } },
      fachbegriffe: { type: "array", maxItems: TERMS_LIMITS.max, description: "Nur Gymnasium (Jahrgang 5 bis Q4, nicht Grundschule): „" + TERMS_TITLE + "“ – " + TERMS_LIMITS.min + " bis " + TERMS_LIMITS.max +
        " zentrale Fachbegriffe, die in dieser Stunde eingeführt oder gebraucht werden, je mit einer kurzen Definition. Unterricks zeigt sie den Schüler:innen ab " + TERMS_BEFORE_END_MIN +
        " Minuten vor dem Ende der Sitzung als Karteikarten (vorne der Begriff, hinten die Definition). Ersetzt die bisherige Liste (siehe get_lesson); [] leert sie. Nie Namen von Schüler:innen.",
        items: { type: "object", properties: { begriff: { type: "string", maxLength: TERMS_LIMITS.term, description: "der Fachbegriff, z. B. „Gewaltenteilung“" },
          definition: { type: "string", maxLength: TERMS_LIMITS.def, description: "kurze, fachlich korrekte Erklärung in ein bis zwei Sätzen, verständlich für die Lerngruppe, als schlichter Text ohne Schulportal-Zeichen" },
          // Nachtrag 65: Stelle im Unterricht – die Schüler:innen sehen den Begriff nur, wenn sie erreicht wurde (vor dem Zwischenstopp)
          phase: { type: "integer", minimum: 1, maximum: 99, description: "Phase, in der der Begriff im Unterricht vorkommt: ihre Nummer im gespeicherten Schulportal-Eintrag („**3) …**“ → 3). Die Schüler:innen sehen den Begriff nur, wenn diese Stelle vor einem Zwischenstopp liegt (erreicht wurde)." },
          stichpunkt: { type: "integer", minimum: 0, maximum: ANCHOR_POINT_MAX, description: "der wievielte Stichpunkt dieser Phase (ab 1; Leerzeilen und „⏸ Zwischenstopp“ zählen nicht) – 0 bzw. weglassen = die Phase allgemein (sie wurde angefangen)" } },
          required: ["begriff", "definition"], additionalProperties: false } } },
      required: ["lesson_id"], additionalProperties: false } },
  { name: "save_weitergabe", title: "Absätze für die Weitergabe speichern", annotations: wr,
    description: "Speichert zu Sitzungen einer Unterrichtseinheit den „" + SHARE_TEXT_TITLE + "“: Teilt die Lehrkraft die Einheit mit Kolleg:innen („Unterrichtseinheit mit KollegInnen teilen“), steht er " +
      "in der PDF-Datei mit dem Leupold-Schema unter dem Schema – je Sitzung ein kurzer Absatz. " + SHARE_RULES + " Nur nach Freigabe der Lehrkraft; nur für geplante Sitzungen (get_unit nennt sie). " +
      "Alle Absätze in einem Aufruf; ein Eintrag mit drei leeren Teilen löscht den Absatz der Sitzung.",
    inputSchema: { type: "object", properties: { unit_id: UNIT_ID, sitzungen: { type: "array", minItems: 1, maxItems: 150, items: { type: "object", properties: { lesson_id: ID_ARG,
      passiert: { type: "string", maxLength: SHARE_LIMITS.passiert }, kompetenz: { type: "string", maxLength: SHARE_LIMITS.kompetenz }, ziel: { type: "string", maxLength: SHARE_LIMITS.ziel } },
      required: ["lesson_id", "passiert", "kompetenz", "ziel"], additionalProperties: false } } }, required: ["unit_id", "sitzungen"], additionalProperties: false } },
  { name: "save_planning_result", title: "Planungsergebnis in der Sitzung speichern", annotations: wr,
    description: "Speichert ein Planungsergebnis (z. B. den ausgearbeiteten Stundenentwurf) als Nachricht „Claude“ im Planungsverlauf der Sitzung, damit Schulportal-Eintrag und Präsentations-Prompt der Plattform darauf aufbauen.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, text: { type: "string", description: "Markdown", maxLength: 100000 } }, required: ["lesson_id", "text"], additionalProperties: false } },
  { name: "save_schulportal_entry", title: "Schulportal-Eintrag speichern", annotations: { ...wr, destructiveHint: true },
    description: "Ersetzt den Schulportal-Eintrag der Sitzung. Format: Schulportal-Zeichen (**fett**, ~~kursiv~~, __unterstrichen__, --durchgestrichen--, Zeilen mit \"- \"), Struktur wie in der Vorlage (nummerierte fette Phasen, Stichpunkte, „--> Nächste Stunde“). " + PORTAL_TEACHER_RULE + " " +
      "Eine vorhandene Zeile „" + STOP_LINE + "“ lässt du unverändert an ihrer Stelle; setze selbst keine. " +
      "Übergib base_version aus get_lesson, damit keine neuere Änderung der Lehrkraft überschrieben wird. " + SUMMARY_AFTER_SAVE + " Ebenso das „" + KNOWLEDGE_TITLE + "“ (" + KNOWLEDGE_ARG + ").",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, text: { type: "string", maxLength: 30000 }, base_version: { type: "integer", minimum: 0 } }, required: ["lesson_id", "text"], additionalProperties: false } },
  // Nachtrag 65: Phasentexte – „Inhalte dieser Sitzung“ (Gymnasium; public/phasetexts.js, worker/contents.js)
  { name: PHASE_TEXTS_TOOL, title: "Phasentexte speichern (Inhalte dieser Sitzung)", annotations: { ...wr, destructiveHint: true },
    description: "Nur für Sitzungen am Gymnasium (Jahrgang 5 bis Q4): speichert zu jeder Phase des gespeicherten Schulportal-Eintrags einen Text für die Schüler:innen, der genau erklärt, " +
      "was sie in dieser Phase an Fachwissen lernen. Am Zwischenstopp – ohne Zwischenstopp nach dem Ende der Sitzung – fügt Unterricks die Texte der abgeschlossenen Phasen zur PDF „" + CONTENTS_TITLE +
      "“ zusammen und druckt sie; die Schüler:innen finden sie in ihrer Ansicht der Sitzung direkt unter der Präsentation. Speichere sie, nachdem der Schulportal-Eintrag gespeichert ist – " +
      "phase ist die Nummer der Phase dort. " + phaseTextsRules() + ". Ersetzt die bisherigen Phasentexte; [] löscht sie (dann auch die PDF). Ändert sich danach der Schulportal-Eintrag, schreibe sie neu. " +
      "Nicht in einer Selbstlern-Phase.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, phasen: { type: "array", maxItems: PHASE_TEXTS_LIMITS.phases, description: "je Phase ein Eintrag ([] löscht die Phasentexte)",
      items: { type: "object", properties: { phase: { type: "integer", minimum: 1, maximum: 99, description: "Nummer der Phase im Schulportal-Eintrag („**3) …**“ → 3)" },
        ueberschrift: { type: "string", maxLength: PHASE_TEXTS_LIMITS.title, description: "optional: kurze inhaltliche Überschrift für die Schüler:innen (ohne sie steht dort der Titel der Phase)" },
        text: { type: "string", maxLength: PHASE_TEXTS_LIMITS.chars, description: "was die Schüler:innen in dieser Phase an Fachwissen lernen – du-Form, etwa 3 bis 8 Sätze, schlichter Text (Absätze erlaubt), Sprache des Jahrgangs" } },
        required: ["phase", "text"], additionalProperties: false } } }, required: ["lesson_id", "phasen"], additionalProperties: false } },
  { name: "save_verlaufsplan", title: "Verlaufsplan speichern (Grundschule)", annotations: { ...wr, destructiveHint: true },
    description: "Nur für Sitzungen der Grundschule (statt des Schulportal-Eintrags): ersetzt den Verlaufsplan der Sitzung. Format: " + VERLAUFSPLAN_RULES + " " +
      "Lege das Material vorher an (add_material_pdf, Bildkarten mit add_picture_cards) und nimm seine file_id aus der Antwort oder aus get_lesson. " +
      "Eine Zeile „" + STOP_LINE + "“ setzt nur die Lehrkraft (bis dorthin wurde die Stunde geschafft): Eltern sehen nur das Material bis zum Zwischenstopp. Eine vorhandene Zeile „" + STOP_LINE + "“ lässt du unverändert an ihrer Stelle; setze selbst keine. " +
      "Übergib base_version aus get_lesson, damit keine neuere Änderung der Lehrkraft überschrieben wird. " +
      "Zu jeder Sitzung gehört die „" + CONC_TITLE + "“ (nur auf der Druckliste der Lehrkraft, siehe get_lesson): nenne sie in der ersten Plenumsphase als eigenen Stichpunkt. " + SUMMARY_AFTER_SAVE + " Zuletzt den „" + GS_STEPS_TITLE + "“ (" + GS_STEPS_TOOL + ")." + " Beispiel:\n" + VERLAUFSPLAN_EXAMPLE,
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, text: { type: "string", maxLength: 30000 }, base_version: { type: "integer", minimum: 0 } }, required: ["lesson_id", "text"], additionalProperties: false } },
  // Nachtrag 61: „Ablauf Schritt für Schritt“ (Grundschule) – „Unterricht starten“ in „Ich bin jetzt im Unterricht“ (public/gssteps.js, worker/gssteps.js)
  { name: GS_STEPS_TOOL, title: "Ablauf Schritt für Schritt speichern (Grundschule)", annotations: { ...wr, destructiveHint: true },
    description: "Nur für Sitzungen der Grundschule: speichert den „" + GS_STEPS_TITLE + "“ – die Stunde als Folge kurzer Schritte für die Lehrkraft. Im Unterricht öffnet sie in „Ich bin jetzt im Unterricht“ am Smartphone " +
      "„Unterricht starten“ und geht mit „weiter“ und „zurück“ von Schritt zu Schritt; „Unterricht hier beenden“ setzt den Zwischenstopp im Verlaufsplan vor die Stelle des gezeigten Schritts. " +
      "Speichere ihn als Letztes, nachdem der Verlaufsplan gespeichert ist – die Schritte verweisen auf seine Phasen und Stichpunkte. " + gsStepsRules() + " Ersetzt den bisherigen Ablauf; [] löscht ihn. " +
      "Ändern sich danach der Verlaufsplan oder der Vorlesetext bzw. die Bildkarten, zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt, bis du den Ablauf neu schreibst. Nie für Eltern oder Kinder sichtbar.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, schritte: { type: "array", maxItems: GS_STEPS_LIMITS.steps, description: "die ganze Stunde der Reihe nach ([] löscht den Ablauf)",
      items: { type: "object", properties: { art: { type: "string", enum: Object.keys(GS_STEP_ART) },
        phase: { type: "integer", minimum: 1, maximum: 99, description: "Nummer der Phase im Verlaufsplan („**3) …**“ → 3)" },
        stichpunkt: { type: "integer", minimum: 1, maximum: GS_STEPS_LIMITS.point, description: "der wievielte Stichpunkt dieser Phase (ab 1; Leerzeilen und „⏸ Zwischenstopp“ zählen nicht) – weglassen = die Überschrift der Phase" },
        text: { type: "string", maxLength: GS_STEPS_LIMITS.read, description: "tun und austeilen: höchstens " + GS_STEPS_LIMITS.chars + " Zeichen in einer Zeile; vorlesen: ein Abschnitt des Vorlesetexts im Wortlaut, höchstens " + GS_STEPS_LIMITS.read + " Zeichen" },
        bildkarte: { type: "object", properties: { file_id: { type: "string", pattern: "^[a-f0-9]{16}$" }, nr: { type: "integer", minimum: 1, maximum: GS_STEPS_LIMITS.cardNr } }, required: ["file_id", "nr"], additionalProperties: false,
          description: "die Bildkarte, die die Lehrkraft dabei hinlegt (Bildkartensatz und Nummer der Karte)" },
        datei: { type: "string", pattern: "^[a-f0-9]{16}$", description: "vorlesen: der Vorlesetext; austeilen: das Material (Pflicht)" } },
        required: ["art", "phase", "text"], additionalProperties: false } } }, required: ["lesson_id", "schritte"], additionalProperties: false } },
  { name: "add_material_pdf", title: "Material gestalten (PDF)", annotations: wr,
    description: "Legt ein von dir gestaltetes Material als PDF-Datei in der Sitzung ab: Arbeitsblätter, Texte und Quellen, Schaubilder, Tafelbilder, Kärtchen, Erwartungshorizonte – alles, was Schüler:innen oder die Lehrkraft als Datei bekommen. " +
      "Du gestaltest es als HTML-Seite; Unterricks druckt sie unverändert mit Chromium als A4-PDF und legt die PDF ab. bereich: \"schueler\" (für die Schüler:innen, sichtbar sobald die PDF gedruckt ist; sie laden sie z. B. in GoodNotes), " +
      "\"lehrkraft\" (nur für die Lehrkraft, z. B. Erwartungshorizont, Lösungen, Tafelbild) oder \"druck\" (Liste „Von der Lehrkraft auszudrucken“: in Jg. 5/6 alles Material für die Schüler:innen, sonst Kärtchen, Karten, Plakate; " +
      "dazu anzahl – Standard: Schülerzahl laut Kurseinstellungen (siehe get_lesson); fehlt sie, frag nach der Klassengröße –, beidseitig (false, wenn geschnitten wird) und farbe (nur, wenn Farbe unbedingt nötig ist; gedruckt wird fast immer schwarz-weiß)). " +
      "Den Namen auf der Druckliste setzt Unterricks selbst aus Anzahl, Druckart, Kurs und titel zusammen, z. B. „23x - sw - einseitig - Reli4 - Die Arche Noah.pdf“ – schreib Anzahl, Druckart, Kurs und Klasse deshalb nicht in den titel. " +
      "Mit file_id (aus get_lesson) ersetzt du die Gestaltung eines vorhandenen Materials – lies sie vorher mit get_material; eingebettete Bilder stehen dort als Platzhalter „data:unterricks-bild,n“ und bleiben erhalten, wenn du die Platzhalter stehen lässt. " +
      "Die Antwort nennt die Seitenzahl der gedruckten PDF oder die Meldung des Druckers. Ein Material = eine Datei (mehrere Materialien M1, M2 … für dieselbe Aufgabe dürfen in einer Datei stehen).\n\nGestaltungsregeln:\n" + materialDesignText() +
      "\n\nGrundschule: bereich \"schueler\" = Arbeitsblätter der Kinder (Eltern sehen sie nach der Stunde, wenn der Verlaufsplan sie vor einem Zwischenstopp nennt); gib dort anzahl an (und, wenn nötig, beidseitig und farbe), dann steht das Blatt auch auf der Druckliste. " +
      "bereich \"druck\" nur für Material, das Eltern nicht sehen sollen (Tafel- und Bodenbilder, Kärtchen). " +
      "Zu jeder Sitzung der Grundschule gehört die „" + CONC_TITLE + "“ (Zweck und Aufbau siehe get_lesson; titel „" + CONC_TITLE + " – <Thema der Stunde>“): Unterricks legt sie immer nur auf die Druckliste der Lehrkraft (" +
      CONC_PRINT.copies + "x, beidseitig, schwarz-weiß; nie für Eltern oder Kinder) und meldet, wenn sie mehr als " + CONC_PAGES_MAX + " Seiten hat. Es gibt je Sitzung nur eine: Hat die Sitzung schon eine von dir gestaltete, " +
      "ersetzt die neue sie, auch ohne file_id (dieselbe file_id, die Druckeinstellungen der Lehrkraft bleiben). " +
      "Zusätzliche Gestaltungsregeln Grundschule (gehen vor):\n" + GS_MATERIAL_RULES.map((r) => "- " + r).join("\n"),
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, bereich: { type: "string", enum: ["schueler", "lehrkraft", "druck"], description: "bei file_id nur angeben, wenn er sich ändert (schueler ↔ lehrkraft)" },
      titel: { type: "string", maxLength: 160, description: "Dateiname ohne Endung, z. B. „Arbeitsblatt – Gewaltenteilung“" }, html: { type: "string", maxLength: 1600000, description: "vollständige HTML-Seite mit <style>" },
      anzahl: { type: "integer", minimum: 1, maximum: 500, description: "nur bei bereich druck (Grundschule: auch bei schueler)" }, beidseitig: { type: "boolean", description: "nur bei bereich druck (Grundschule: auch bei schueler)" }, farbe: { type: "boolean", description: "nur bei bereich druck (Grundschule: auch bei schueler)" },
      file_id: { type: "string", pattern: "^[a-f0-9]{16}$", description: "Gestaltung eines vorhandenen Materials ersetzen" },
      selbstlern: { type: "boolean", description: "nur Gymnasium: Material einer Selbstlern-Phase (save_selbstlern) – die Schüler:innen sehen es erst nach dem Umstellen, „Wiederherstellen“ löscht es" },
      // Nachtrag 63: Musterlösung einer Selbstlern-Phase – für die Schüler:innen erst ab dem Beginn der folgenden Sitzung
      musterloesung: { type: "boolean", description: "nur mit selbstlern: true und bereich \"schueler\" (Gymnasium, auch Jg. 5/6): die Musterlösung der Selbstlern-Phase (Lösungen der Stationen bzw. Aufgaben, leicht gekürzt und teils exemplarisch; " +
        "bei Feibeitsblättern die erwarteten Inhalte). Die Schüler:innen sehen sie erst ab dem Beginn der nächsten Sitzung der Lerngruppe – vorher weder in der Liste noch über einen Link; die Lehrkraft kann sie früher freigeben. " +
        "Gehört in keine Station und nicht in material von save_selbstlern. Beim Überarbeiten mit file_id bleibt die Kennzeichnung, wie sie ist." } },
      required: ["lesson_id", "titel", "html"], additionalProperties: false } },
  { name: "add_picture_cards", title: "Bildkarten gestalten (Grundschule)", annotations: wr,
    description: "Nur für Sitzungen der Grundschule: Legt Bildkarten zu einer Geschichte (z. B. einer biblischen Geschichte) als PDF ab – eine Seite = eine Karte. Du gestaltest sie als HTML-Seite; " +
      "Unterricks druckt sie wie bei add_material_pdf als PDF (Bereich „nur Lehrkraft“: die Lehrkraft zeigt sie im Sitzkreis). Zu jeder Karte schickst du genau einen gekürzten Erzähltext (erzaehltexte, gleiche Reihenfolge wie die Karten): " +
      "Eltern klicken sich nach der Stunde in der Elternansicht der Reihe nach durch die Karten und erzählen die Geschichte mit ihrem Kind nach; die Lehrkraft prüft und ändert die Texte. " +
      "fuer_eltern (Standard true): ob Eltern die Karten sehen dürfen. Die Antwort nennt die Seitenzahl und den Verweis [[pdf:<file_id>]] für den Verlaufsplan (save_verlaufsplan); mit file_id ersetzt du Gestaltung und Erzähltexte von Bildkarten, die du gestaltet hast " +
      "(Bildkarten, die die Lehrkraft hochgeladen hat, lassen sich nicht neu gestalten – ihre Erzähltexte änderst du mit set_picture_card_texts; eigene Karten legst du dann ohne file_id neu an). " +
      "Bildkarten von Verlagen dürfen meist nicht online weitergegeben werden – gestalte die Karten selbst. " +
      "Zu jeder Geschichte im Sitzkreis gehören Bildkarten; neue stehen von selbst auf der Druckliste der Lehrkraft (" + CARD_PRINT_TEXT + ").\n\nGestaltungsregeln für Bildkarten (gehen vor):\n" + CARD_DESIGN_RULES.map((r) => "- " + r).join("\n") +
      "\n\nAllgemeine Gestaltungsregeln (soweit passend):\n" + materialDesignText(),
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, titel: { type: "string", maxLength: 160, description: "Dateiname ohne Endung, z. B. „Bildkarten – Josef und seine Brüder“" },
      html: { type: "string", maxLength: 1600000, description: "vollständige HTML-Seite mit <style>, jede Karte genau eine Seite (A4 quer)" },
      erzaehltexte: { type: "array", minItems: 1, maxItems: 40, items: { type: "string", maxLength: 1200 }, description: "ein gekürzter Erzähltext je Karte (2–4 kurze Sätze, nie Namen von Kindern), in der Reihenfolge der Karten" },
      fuer_eltern: { type: "boolean", description: "Eltern dürfen die Bildkarten sehen (Standard: true)" },
      file_id: { type: "string", pattern: "^[a-f0-9]{16}$", description: "Gestaltung und Erzähltexte von dir gestalteter Bildkarten ersetzen (aus get_lesson)" } },
      required: ["lesson_id", "titel", "html", "erzaehltexte"], additionalProperties: false } },
  { name: "set_picture_card_texts", title: "Erzähltexte der Bildkarten setzen (Grundschule)", annotations: { ...wr, destructiveHint: true },
    description: "Ersetzt die gekürzten Erzähltexte von Bildkarten einer Grundschul-Sitzung (auch von Bildkarten, die die Lehrkraft als PDF hochgeladen hat; file_id aus get_lesson, Abschnitt „Bildkarten“): " +
      "genau ein Text je Karte, in der Reihenfolge der Karten, 2–4 kurze Sätze zum Nacherzählen für Eltern, nie Namen von Kindern. " +
      "Bilder hochgeladener Karten kannst du nicht sehen – frag die Lehrkraft nach der Geschichte und der Reihenfolge der Karten.",
    inputSchema: { type: "object", properties: { file_id: { type: "string", pattern: "^[a-f0-9]{16}$", description: "Bildkarten (aus get_lesson)" },
      erzaehltexte: { type: "array", minItems: 1, maxItems: 40, items: { type: "string", maxLength: 1200 }, description: "ein Erzähltext je Karte" } },
      required: ["file_id", "erzaehltexte"], additionalProperties: false } },
  { name: "get_material", title: "Gestaltetes Material lesen", annotations: ro,
    description: "Liefert die HTML-Gestaltung eines Materials, das mit add_material_pdf angelegt wurde (file_id aus get_lesson), damit du es überarbeiten kannst. Lange eingebettete Bilder stehen dort als Platzhalter „data:unterricks-bild,n“.",
    inputSchema: { type: "object", properties: { file_id: { type: "string", pattern: "^[a-f0-9]{16}$" } }, required: ["file_id"], additionalProperties: false } },
  { name: "add_text_material", title: "Textmaterial hinzufügen (Rückfall)", annotations: wr,
    description: "RÜCKFALL – nur verwenden, wenn add_material_pdf nicht funktioniert. Legt ein Unterrichtsmaterial als Text (Markdown: Überschriften, Listen, Tabellen, **fett**) in der Sitzung ab; Unterricks setzt daraus eine einfache PDF (ohne eigene Gestaltung). Schüler:innen laden es als PDF herunter. " +
      "bereich: \"schueler\" (für Schüler:innen sichtbar) oder \"lehrkraft\" (nur für die Lehrkraft, z. B. Erwartungshorizont). " +
      "Nicht in der Grundschule (dort sehen weder Kinder noch Eltern Textmaterial): dort immer add_material_pdf, als Rückfall für Druckvorlagen add_print_material.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, bereich: { type: "string", enum: ["schueler", "lehrkraft"] }, titel: { type: "string", maxLength: 200 }, markdown: { type: "string", maxLength: 200000 } },
      required: ["lesson_id", "bereich", "titel", "markdown"], additionalProperties: false } },
  { name: "add_print_material", title: "Druckvorlage hinzufügen (Rückfall)", annotations: wr,
    description: "RÜCKFALL – nur verwenden, wenn add_material_pdf (bereich \"druck\") nicht funktioniert. Legt eine Vorlage in die Liste „Von der Lehrkraft auszudrucken“ der Sitzung (Markdown; die Plattform erzeugt daraus eine einfache A4-PDF – gedruckt wird nur A4). Für alles, was vor der Stunde ausgedruckt " +
      "werden muss: Arbeitsblätter in Jg. 5/6, Karten, Schaubilder oder Kärtchen für die Tafel. anzahl: wie oft (z. B. Zahl der Schüler:innen – frag die Lehrkraft, wenn du sie nicht kennst); " +
      "beidseitig: false, wenn geschnitten wird oder Rückseiten stören; farbe: nur true, wenn Farbe unbedingt nötig ist (an der Schule wird fast immer schwarz-weiß gedruckt). " +
      "Der Dateiname entsteht automatisch aus Anzahl, Druckart, Kurs und titel, z. B. „28x - sw - beidseitig - PoWi8 - Titel.pdf“.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, titel: { type: "string", maxLength: 160 }, markdown: { type: "string", maxLength: 200000 },
      anzahl: { type: "integer", minimum: 1, maximum: 500 }, beidseitig: { type: "boolean" }, farbe: { type: "boolean" } },
      required: ["lesson_id", "titel", "markdown", "anzahl", "beidseitig", "farbe"], additionalProperties: false } },
  { name: "propose_feibeitsblatt", title: "Feibeitsblatt vorschlagen", annotations: wr,
    description: "Legt einen Feibeitsblatt-ENTWURF in der Sitzung ab. " + FEIBEITSBLATT_INFO + " Die Lehrkraft prüft und ändert den Entwurf in der Plattform und legt das Blatt dort selbst an (das Anlegen braucht ihr Feibeitsblatt-Passwort im Browser). " +
      "Material zu einer Aufgabe außer Text: Bilder (bilder) und PDF-Dateien (pdfs) sind Dateien DIESER Sitzung mit ihrer file_id aus get_lesson – hochgeladene Bilder und PDFs oder mit add_material_pdf gestaltete PDFs " +
      "(ein PDF nur für das Feibeitsblatt legst du mit add_material_pdf im Bereich „lehrkraft“ an, dann erscheint es nicht zusätzlich im Material der Schüler:innen). Unterricks überträgt sie beim Anlegen ins Feibeitsblatt; " +
      "dort sehen sie alle Schüler:innen mit dem Code – nie Lösungen, Vorlesetexte oder anderes, das nur die Lehrkraft haben soll. Videos nur von YouTube (videos, im Feibeitsblatt eingebettet, erst nach einem Klick geladen); " +
      "Videos anderer Seiten und weitere Internetseiten setzt du als Link ins Material. " + FB_BOX_HINT + " " + FB_CHECK_HINT +
      " Unterricks überträgt Checkliste und Lösungsteil beim Anlegen ins Feibeitsblatt (mit dem Anlegen bestätigt – die Lehrkraft prüft sie vorher im Entwurf).",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, titel: { type: "string", maxLength: 120 },
      infokaesten_ende: { type: "array", maxItems: FB_BOX.perSheet, description: "optional: Infokästen nach der letzten Aufgabe (z. B. ein Schlusswort)", items: FB_BOX_SCHEMA },
      sachlage: FB_SACHLAGE_SCHEMA, fachbegriffe: FB_TERMS_SCHEMA,
      aufgaben: { type: "array", minItems: 1, maxItems: 20, items: { type: "object", properties: {
        text: { type: "string", description: "Aufgabenstellung. " + FB_LINK_HINT + ".", maxLength: 4000 }, material: { type: "string", description: "optionaler Materialtext (**fett** möglich). " + FB_LINK_HINT + ".", maxLength: 8000 },
        checkliste: FB_CHECKLIST_SCHEMA, musterloesung: FB_SOLUTION_SCHEMA,
        antwort: { description: "\"text\" (Normalfall), \"foto\" (" + FB_IMAGE_HINT + "), Tabelle, Lückentext oder Argumentationswippe. " + FB_GAP_HINT + " Hat die Lehrkraft die Variante noch nicht gewählt, frag sie, bevor du den Entwurf anlegst. " + FB_WIPPE_HINT + ".", oneOf: [{ type: "string", enum: ["text", "foto"] },
          { type: "object", properties: { argumentationswippe: { type: "string", maxLength: FB_WIPPE.question, description: "Urteilsfrage, z. B. „Sollte das Wahlalter bei Bundestagswahlen auf 16 Jahre gesenkt werden?“" },
            bewertung: { type: "object", description: "Checkliste und Musterlösung der Bewertungsaufgabe, die Unterricks direkt dahinter einfügt (ohne checkliste: die allgemeinen Bestandteile einer Bewertung)", properties: { checkliste: FB_CHECKLIST_SCHEMA, musterloesung: FB_SOLUTION_SCHEMA }, additionalProperties: false } },
            required: ["argumentationswippe"], additionalProperties: false },
          { type: "object", properties: { lueckentext: { type: "string", maxLength: 6000, description: "Text mit der Lösung jeder Lücke in eckigen Klammern; bei variante \"frei\" Synonyme mit „|“: „Paris ist eine [Großstadt|Metropole].“" },
            variante: { type: "string", enum: ["bausteine", "frei"], description: "bausteine: vorgegebene Wörter einsetzen (leichter); frei: Wörter selbst finden, Synonyme gelten (schwerer) – mit der Lehrkraft nach der Schwierigkeit abwägen" },
            ablenker: { type: "array", maxItems: 20, items: { type: "string", maxLength: 80 }, description: "nur bei bausteine, optional: falsche Bausteine" } }, required: ["lueckentext", "variante"], additionalProperties: false },
          { type: "object", properties: { tabelle: { type: "array", items: { type: "string", maxLength: 60 }, minItems: 1, maxItems: 8 }, zeilen: { type: "integer", minimum: 1, maximum: 30 },
          vorgaben: { type: "array", maxItems: 30, items: { type: "array", maxItems: 8, items: { type: "string", maxLength: 200 } }, description: "optional: Zellen, die schon ausgefüllt sein sollen (z. B. die erste Spalte mit Begriffen, Ländern oder Jahreszahlen) – je Zeile so viele Texte wie Spalten, \"\" = offene Zelle zum Ausfüllen; zusammen höchstens 3000 Zeichen. Die Schüler:innen sehen die Vorgaben grau und können sie nicht ändern; sie füllen nur die leeren Zellen. Mindestens eine Zelle bleibt offen. Die Checkliste nennt nur, was in den offenen Zellen erwartet wird." } }, required: ["tabelle"] }] },
        bilder: { type: "array", maxItems: FB_MEDIA.imagesPerTask, description: "Bilder dieser Sitzung (file_id aus get_lesson) als Material der Aufgabe – höchstens " + FB_MEDIA.imagesPerTask + " je Aufgabe und " + FB_MEDIA.imagesPerSheet + " je Blatt; Unterricks verkleinert sie beim Anlegen.",
          items: { type: "object", properties: { file_id: { type: "string", pattern: "^[a-f0-9]{16}$" },
            anzeige: { type: "string", enum: ["gross", "klein"], description: "gross (Vorgabe): groß zwischen Aufgabenstellung und Antwortfeld; klein: Miniatur rechts neben der Aufgabe, ein Klick vergrößert" },
            beschreibung: { type: "string", maxLength: FB_MEDIA.imageAlt, description: "kurze Bildbeschreibung (wird für blinde Schüler:innen vorgelesen)" } }, required: ["file_id"], additionalProperties: false } },
        pdfs: { type: "array", maxItems: FB_MEDIA.filesPerTask, items: { type: "string", pattern: "^[a-f0-9]{16}$" },
          description: "PDF-Dateien dieser Sitzung (file_id aus get_lesson) als „Material zum Herunterladen“ der Aufgabe – je Datei höchstens 6 MB, zusammen höchstens 20 MB je Blatt" },
        videos: { type: "array", maxItems: FB_MEDIA.videosPerTask, description: "YouTube-Videos zur Aufgabe (eingebettet unter dem Material)",
          items: { type: "object", properties: { url: { type: "string", maxLength: 2000, description: "Link zum YouTube-Video (watch, youtu.be, shorts, embed; Startzeit mit t=…)" },
            titel: { type: "string", maxLength: FB_MEDIA.videoTitle, description: "optionaler Titel, den die Schüler:innen über dem Video sehen" } }, required: ["url"], additionalProperties: false } },
        infokaesten_davor: { type: "array", maxItems: FB_BOX.perSheet, description: "optional: Infokästen vor dieser Aufgabe (z. B. Einleitung oder Überschrift eines Teils)", items: FB_BOX_SCHEMA } },
        required: ["text"] } } }, required: ["lesson_id", "titel", "aufgaben"], additionalProperties: false } },
  // Nachtrag 45: ein schon angelegtes Feibeitsblatt (auch einer früheren Sitzung) mit einer Sitzung verknüpfen – dieselbe Logik wie „Vorhandenes Feibeitsblatt
  // verknüpfen“ der Lehrkraft (linkSheet in worker/lessons.js)
  { name: "link_feibeitsblatt", title: "Vorhandenes Feibeitsblatt verknüpfen", annotations: wr,
    description: "Verknüpft ein schon angelegtes Feibeitsblatt (Code, z. B. AEH-4VY) mit einer Sitzung – wie „Vorhandenes Feibeitsblatt verknüpfen“ der Lehrkraft in der Sitzung. " +
      "Nimm es, wenn eine Stunde mit einem Feibeitsblatt einer früheren Sitzung weiterarbeitet – vor allem nach einem Zwischenstopp, wenn die nächste Stunde den offenen Teil " +
      "mit demselben Blatt übernimmt. Ist das Blatt auch mit einer früheren Sitzung desselben Kurses verknüpft, sehen die Schüler:innen es in dieser Sitzung unter „Material“ als " +
      "„wieder gebraucht“: Wer einen Zwischenstand hat, öffnet es dort mit der gespeicherten Zwischenstand-PDF und arbeitet weiter; wer noch keinen hat (z. B. gefehlt hat) " +
      "oder von vorn beginnen möchte, öffnet es mit dem Code. Den Code nimmst du aus get_lesson " +
      "(Abschnitt „Feibeitsblätter früherer Sitzungen dieses Kurses“ bzw. die Sitzung, aus der es stammt) oder von der Lehrkraft – nie erfinden. Ein neues Feibeitsblatt " +
      "entwirfst du stattdessen mit propose_feibeitsblatt. Nur am Gymnasium (nicht für das Finale eines Escape-Rooms) und erst, wenn die Lehrkraft der Planung zugestimmt hat. " +
      "Schon verknüpft: nur der Titel ändert sich. Das Notfall-Feibeitsblatt legt Unterricks wie sonst an, sobald die Lehrkraft die Sitzung öffnet.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, code: { type: "string", maxLength: 9, description: "Code des Feibeitsblatts, z. B. AEH-4VY" },
      titel: { type: "string", maxLength: 200, description: "Titel, wie ihn die Schüler:innen sehen – ohne Angabe der Titel aus der Sitzung, mit der das Blatt schon verknüpft ist" } },
      required: ["lesson_id", "code"], additionalProperties: false } },
  // Nachtrag 67: Checkliste und Lösungsteil eines bestehenden Feibeitsblatts mit Claude schreiben (Überarbeitung, angestoßen von der Lehrkraft in Unterricks)
  { name: "get_feibeitsblatt_revision", title: "Feibeitsblatt zur Überarbeitung lesen", annotations: ro,
    description: "Liest ein bestehendes Feibeitsblatt, zu dem die Lehrkraft in Unterricks eine Überarbeitung mit Claude gestartet hat (revision_id steht in ihrem Prompt bzw. in der Antwort von " +
      "request_feibeitsblatt_edit – nie erfinden): Aufgaben, Material, Antwortarten, ihre Vorschläge für die Checkliste, den bisher bestätigten Stand, ihren Wunsch und die Regeln. Bei „Checkliste " +
      "und Musterlösungen“ schreibst du danach Checkliste und Lösungsteil und speicherst sie mit save_feibeitsblatt_revision; bei „Blatt ändern“ (der Text sagt es) änderst du das Blatt nach " +
      "ihrem Wunsch und speicherst die neue Fassung mit save_feibeitsblatt_edit.",
    inputSchema: { type: "object", properties: { revision_id: { type: "string", pattern: "^[a-f0-9]{16}$", description: "Kennung der Überarbeitung aus dem Prompt der Lehrkraft" } },
      required: ["revision_id"], additionalProperties: false } },
  { name: "save_feibeitsblatt_revision", title: "Checkliste und Lösungsteil eines Feibeitsblatts vorschlagen", annotations: wr,
    description: "Speichert deinen Vorschlag für Checkliste und Lösungsteil eines bestehenden Feibeitsblatts (nach get_feibeitsblatt_revision). Die Lehrkraft prüft ihn in Unterricks und " +
      "bestätigt ihn – erst dann gilt er im Feibeitsblatt (Unterricks schreibt nichts selbst ins Feibeitsblatt). Erneutes Speichern ersetzt den Vorschlag. Zu jeder Text- und " +
      "Tabellenaufgabe gehört eine KONKRETE Checkliste (sie ist die Grundlage des KI-Feedbacks); Lückentext und Weltkarte bekommen keine.",
    inputSchema: { type: "object", properties: { revision_id: { type: "string", pattern: "^[a-f0-9]{16}$" },
      aufgaben: { type: "array", maxItems: 30, items: { type: "object", properties: { nr: { type: "integer", minimum: 1, maximum: 30, description: "Nummer der Aufgabe (ab 1, wie in get_feibeitsblatt_revision)" },
        checkliste: FB_CHECKLIST_SCHEMA, musterloesung: FB_SOLUTION_SCHEMA }, required: ["nr"], additionalProperties: false } },
      sachlage: FB_SACHLAGE_SCHEMA, fachbegriffe: FB_TERMS_SCHEMA }, required: ["revision_id", "aufgaben"], additionalProperties: false } },
  // Nachtrag 72: ein veröffentlichtes Feibeitsblatt ändern (wie das Live-Bearbeiten der Lehrkraft im Feibeitsblatt) – Claude schlägt die neue Fassung vor, die Lehrkraft
  // prüft sie Aufgabe für Aufgabe in Unterricks und veröffentlicht sie selbst (worker/fbedit.js, public/fbedit-lib.js)
  { name: "request_feibeitsblatt_edit", title: "Feibeitsblatt ändern (Freigabe anfragen)", annotations: wr,
    description: "Möchte die Lehrkraft im Planungschat ein schon veröffentlichtes Feibeitsblatt ändern lassen (Aufgaben umformulieren, umstellen, ergänzen oder entfernen, Material, Antwortart, " +
      "Infokästen, Videos, Bilder), fragst du damit die Freigabe an: Unterricks zeigt ihr in der Sitzung beim Blatt den Knopf „Blatt für Claude freigeben“ – erst dann liest ihr Browser das Blatt " +
      "aus dem Feibeitsblatt (Unterricks selbst kann es nicht lesen). Danach liest du es mit get_feibeitsblatt_revision, änderst es und speicherst mit save_feibeitsblatt_edit. Nur für Blätter, " +
      "die mit der Sitzung verknüpft sind (Code aus get_lesson, nie erfinden). Nur nach Rücksprache mit der Lehrkraft.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, code: { type: "string", maxLength: 9, description: "Code des Feibeitsblatts, z. B. AEH-4VY (aus get_lesson)" },
      wunsch: { type: "string", maxLength: 2000, description: "was geändert werden soll – so, wie die Lehrkraft es wünscht (steht später beim Blatt)" } },
      required: ["lesson_id", "code", "wunsch"], additionalProperties: false } },
  { name: "save_feibeitsblatt_edit", title: "Neue Fassung eines Feibeitsblatts vorschlagen", annotations: wr,
    description: "Speichert deine neue Fassung eines veröffentlichten Feibeitsblatts (nach get_feibeitsblatt_revision einer Überarbeitung „Blatt ändern“). Die Lehrkraft prüft jede Änderung in " +
      "Unterricks und veröffentlicht sie selbst live im Feibeitsblatt – Unterricks schreibt nichts selbst hinein. Erneutes Speichern ersetzt die Fassung. aufgaben ist die VOLLSTÄNDIGE neue " +
      "Fassung in der neuen Reihenfolge: bisherige Aufgaben mit bisher (ihre bisherige Nummer – auch unverändert), neue ohne; fehlt eine bisherige, wird sie entfernt. Weggelassene Felder " +
      "bleiben unverändert. Weltkarte und Argumentationswippe nur verschieben oder entfernen. Zu jeder neuen oder inhaltlich geänderten Text- und Tabellenaufgabe gehören checkliste und musterloesung.",
    inputSchema: { type: "object", properties: { revision_id: { type: "string", pattern: "^[a-f0-9]{16}$" },
      lesson_id: { type: "string", pattern: "^[a-f0-9]{16}$", description: "nur für neue Bilder oder PDF-Dateien aus einer Sitzung (file_id): die Sitzung, in der sie liegen – ohne Angabe die Sitzung aus get_feibeitsblatt_revision" },
      titel: { type: "string", maxLength: 200, description: "neuer Titel (weglassen = unverändert)" },
      aenderungen: { type: "string", maxLength: 2000, description: "zwei bis fünf Sätze für die Lehrkraft: was du geändert hast und warum" },
      infokaesten_ende: { type: "array", maxItems: FB_BOX.perSheet, description: "Infokästen nach der letzten Aufgabe (weglassen = unverändert, [] = entfernen)", items: FB_BOX_SCHEMA },
      sachlage: FB_SACHLAGE_SCHEMA, fachbegriffe: FB_TERMS_SCHEMA,
      aufgaben: { type: "array", minItems: 1, maxItems: 30, items: { type: "object", properties: {
        bisher: { type: "integer", minimum: 1, maximum: 30, description: "Nummer der bisherigen Aufgabe (aus get_feibeitsblatt_revision); weglassen = neue Aufgabe" },
        text: { type: "string", maxLength: 12000, description: "Aufgabenstellung (**fett**, Links als [Linktext](https://…); weglassen = unverändert, Pflicht bei neuen Aufgaben)" },
        material: { type: "string", maxLength: 24000, description: "Materialtext (**fett**, Links; weglassen = unverändert, \"\" = entfernen)" },
        antwort: { description: "weglassen = unverändert. \"text\", \"foto\" (" + FB_IMAGE_HINT + "), Tabelle oder Lückentext (" + FB_GAP_HINT + ")", oneOf: [{ type: "string", enum: ["text", "foto"] },
          { type: "object", properties: { lueckentext: { type: "string", maxLength: 6000 }, variante: { type: "string", enum: ["bausteine", "frei"] }, ablenker: { type: "array", maxItems: 20, items: { type: "string", maxLength: 80 } } },
            required: ["lueckentext", "variante"], additionalProperties: false },
          { type: "object", properties: { tabelle: { type: "array", items: { type: "string", maxLength: 60 }, minItems: 1, maxItems: 8 }, zeilen: { type: "integer", minimum: 1, maximum: 30 },
            vorgaben: { type: "array", maxItems: 30, items: { type: "array", maxItems: 8, items: { type: "string", maxLength: 200 } }, description: "optional: vorgegebene Zellen je Zeile, \"\" = offen" } }, required: ["tabelle"], additionalProperties: false }] },
        bilder: { type: "array", maxItems: FB_MEDIA.imagesPerTask, description: "Bilder der Aufgabe (weglassen = unverändert, [] = entfernen): Bilder des Blattes mit bild_id, neue aus einer Sitzung mit file_id",
          items: { type: "object", properties: { bild_id: { type: "string", pattern: "^[a-f0-9]{16}$" }, file_id: { type: "string", pattern: "^[a-f0-9]{16}$" },
            anzeige: { type: "string", enum: ["gross", "klein"], description: "gross: zwischen Aufgabenstellung und Antwortfeld; klein: Miniatur rechts (weglassen = wie bisher bzw. gross)" },
            beschreibung: { type: "string", maxLength: FB_MEDIA.imageAlt, description: "kurze Bildbeschreibung (wird für blinde Schüler:innen vorgelesen)" } }, additionalProperties: false } },
        pdfs: { type: "array", maxItems: FB_MEDIA.filesPerTask, description: "PDF-Dateien zum Herunterladen (weglassen = unverändert, [] = entfernen): des Blattes mit pdf_id, neue aus einer Sitzung mit file_id",
          items: { type: "object", properties: { pdf_id: { type: "string", pattern: "^[a-f0-9]{16}$" }, file_id: { type: "string", pattern: "^[a-f0-9]{16}$" } }, additionalProperties: false } },
        videos: { type: "array", maxItems: FB_MEDIA.videosPerTask, description: "YouTube-Videos (weglassen = unverändert, [] = entfernen)",
          items: { type: "object", properties: { url: { type: "string", maxLength: 2000 }, titel: { type: "string", maxLength: FB_MEDIA.videoTitle } }, required: ["url"], additionalProperties: false } },
        infokaesten_davor: { type: "array", maxItems: FB_BOX.perSheet, description: "Infokästen vor dieser Aufgabe (weglassen = unverändert, [] = entfernen)", items: FB_BOX_SCHEMA },
        checkliste: FB_CHECKLIST_SCHEMA, musterloesung: FB_SOLUTION_SCHEMA }, additionalProperties: false } } },
      required: ["revision_id", "aufgaben", "aenderungen"], additionalProperties: false } },
  { name: "list_units", title: "Unterrichtseinheiten auflisten", annotations: ro,
    description: "Listet die Unterrichtseinheiten, optional nach Fach, Klasse/Kurs bzw. Grundschulkurs und Schuljahr.",
    inputSchema: { type: "object", properties: { fach: SUBJECT_ARG, klasse: CLASS_ARG, kurs: KURS_ARG, schuljahr: YEAR_ARG }, additionalProperties: false } },
  { name: "get_unit", title: "Unterrichtseinheit lesen", annotations: ro,
    description: "Liefert eine Unterrichtseinheit: Rahmendaten, verfügbare Termine, Plan (Planungsgrundlage, Lernaufgabe, Ausgangslage, Lernschritte), Ablauf-Zeilen und die angelegten Sitzungen. " +
      "Dazu die unterrichtsfreien Tage der Schule aus den Einstellungen (Ferien, Pädagogischer Tag …) im Zeitraum und kurz danach – an ihnen gibt es keine Termine, die verfügbaren Termine lassen sie schon aus.",
    inputSchema: { type: "object", properties: { unit_id: UNIT_ID }, required: ["unit_id"], additionalProperties: false } },
  { name: "get_planning_basis", title: "Planungsgrundlagen lesen", annotations: ro,
    description: "Liefert die für Fach und Klasse/Kurs einer Einheit (oder einer Sitzung) geltenden Planungsgrundlagen im Wortlaut: Schulcurriculum (Sek I), Kerncurriculum Sekundarstufe I (Jahrgänge 5–10: Seiten des Jahrgangs bzw. Doppeljahrgangs und die allgemeinen Teile wie Kompetenzen, Bildungsstandards, Inhaltsfelder), KCGO (Regeln, Kurshalbjahr, didaktische Grundlagen), schulinternes E-Phasen-Curriculum, Fachteil des Abiturerlasses des Kurses, dazu die Planungsregeln der Lehrkraft und fehlende Dokumente.",
    inputSchema: { type: "object", properties: { unit_id: UNIT_ID, lesson_id: ID_ARG, max_zeichen: { type: "integer", minimum: 10000, maximum: 400000 } }, additionalProperties: false } },
  { name: "save_unit_plan", title: "Plan der Unterrichtseinheit speichern", annotations: { ...wr, destructiveHint: true },
    description: "Speichert den mit der Lehrkraft abgestimmten Plan einer Einheit: Planungsgrundlage (gewählt + Begründung, optional Alternative), zentrale Lernaufgabe, Ausgangslage, Lernschritte des Leupold-Schemas (je Titel + Tätigkeitsbeschreibung mit Operatoren) und die Stunden in zeitlicher Reihenfolge (Stundenfrage, grober Ablauf in Stichpunkten, Nummer des Lernschritts ab 0). Termine verteilt die Plattform automatisch. Erst aufrufen, wenn die Lehrkraft zugestimmt hat. " +
      "Grundschule (get_unit nennt dort die uid jeder Stunde): Hat die Einheit schon Sitzungen (z. B. Überarbeitung nach Ausfällen), gib bei jeder Stunde, die bleibt, ihre uid an – sie behält ihre Sitzung samt Material; Stunden ohne uid sind dann neu; eine weggelassene Stunde mit schon geplanter Sitzung lehnt die Plattform ab (leere Sitzungen löscht sie), ebenso einen Plan ganz ohne uid. Danach verteilt die Plattform die Termine neu. " +
      "Am Gymnasium nennt get_unit keine uid: Lass sie dort weg – die Plattform ordnet die Stunden wie bisher nach ihrer Position den bestehenden Sitzungen zu. Am Gymnasium gehört zu jeder Stunde ihre kompetenz.",
    inputSchema: { type: "object", properties: { unit_id: UNIT_ID, base_version: { type: "integer", minimum: 0 },
      plan: { type: "object", properties: { titel: { type: "string", maxLength: 200 }, thema: { type: "string", maxLength: 500 },
        planungsgrundlage: { type: "object", properties: { name: { type: "string" }, begruendung: { type: "string" }, alternative: { type: "object", properties: { name: { type: "string" }, begruendung: { type: "string" } } } }, required: ["name"] },
        lernaufgabe: { type: "string", maxLength: 4000 }, ausgangslage: { type: "string", maxLength: 4000 },
        schritte: { type: "array", maxItems: 15, items: { type: "object", properties: { titel: { type: "string", maxLength: 160 }, beschreibung: { type: "string", maxLength: 600 } }, required: ["titel", "beschreibung"] } } },
        required: ["lernaufgabe", "schritte"] },
      stunden: { type: "array", minItems: 1, maxItems: 150, items: { type: "object", properties: { uid: { type: "string", pattern: "^[a-f0-9]{8}$", description: "nur Grundschule: aus get_unit – behält die Stunde samt Sitzung" },
        stundenfrage: { type: "string", maxLength: 400 }, ablauf: { type: "array", items: { type: "string", maxLength: 400 }, maxItems: 15 }, schritt: { type: "integer", minimum: 0, maximum: 14 }, kompetenz: KOMPETENZ_ARG }, required: ["stundenfrage", "ablauf"] } } },
      required: ["unit_id", "plan", "stunden"], additionalProperties: false } },
  { name: "update_unit_row", title: "Stunde in der Einheit anpassen", annotations: wr,
    description: "Hält eine mit der Lehrkraft abgestimmte Abweichung in der Tabelle der Einheit fest: neue Stundenfrage und/oder neuer grober Ablauf für die Stunde, zu der die Sitzung gehört. Nur nach Zustimmung der Lehrkraft aufrufen. Statt lesson_id geht auch unit_id mit der uid der Stunde aus get_unit. " +
      "Mehrere Stunden auf einmal (z. B. wenn nach einem Zwischenstopp Inhalte in die folgenden Stunden nachrücken): unit_id mit stunden [{uid bzw. nr, stundenfrage, ablauf}] (1–" + ROWS_MAX + ") und base_version aus get_unit – alles in einer Speicherung. " +
      "Die Grundschule nennt in get_unit die uid jeder Stunde; am Gymnasium nimmst du die Nummer nr der Stunde aus get_unit (dann ist base_version Pflicht). Am Gymnasium lässt sich so auch die kompetenz einer Stunde ändern, auch allein. " +
      "Steht in der Einheit der Hinweis zum Überarbeiten (get_unit: „Muss überarbeitet werden“; nach Ausfällen, unterrichtsfreien Tagen oder einem neuen Stundenplan) und ist die Überarbeitung mit der Lehrkraft abgestimmt: ueberarbeitet: true mit unit_id und base_version – ist keine Stunde zu ändern, ohne stunden. Dann verschwindet er.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, unit_id: UNIT_ID, uid: { type: "string", pattern: "^[a-f0-9]{8}$", description: "uid der Stunde aus get_unit (mit unit_id, statt lesson_id – z. B. für eine Stunde ohne Sitzung)" },
      stundenfrage: { type: "string", maxLength: 400 }, ablauf: { type: "array", items: { type: "string", maxLength: 400 }, maxItems: 15 }, kompetenz: KOMPETENZ_ARG, begruendung: { type: "string", maxLength: 1000 },
      stunden: { type: "array", minItems: 1, maxItems: ROWS_MAX, description: "nur mit unit_id: mehrere Stunden in einer Speicherung (statt uid/stundenfrage/ablauf)", items: { type: "object", properties: {
        uid: { type: "string", pattern: "^[a-f0-9]{8}$", description: "uid der Stunde aus get_unit (Grundschule)" }, nr: { type: "integer", minimum: 1, maximum: 150, description: "Nummer der Stunde in get_unit (statt uid; mit base_version)" },
        stundenfrage: { type: "string", maxLength: 400 }, ablauf: { type: "array", items: { type: "string", maxLength: 400 }, maxItems: 15 }, kompetenz: KOMPETENZ_ARG }, additionalProperties: false } },
      ueberarbeitet: { type: "boolean", description: "true: Die Überarbeitung ist mit der Lehrkraft abgestimmt – der Hinweis in der Einheit verschwindet (nur mit unit_id und base_version; allein, wenn keine Stunde zu ändern ist)" },
      base_version: { type: "integer", minimum: 0, description: "Version aus get_unit (bei stunden; Pflicht mit nr und mit ueberarbeitet)" } }, required: [], additionalProperties: false } },
  { name: "extend_unit", title: "Unterrichtseinheit verlängern", annotations: wr,
    description: "Verlängert eine Unterrichtseinheit um 1–" + EXTEND_MAX + " Termine laut ihrem Stundenplan – NUR nach ausdrücklicher Zustimmung der Lehrkraft (z. B. wenn nach einem Zwischenstopp Inhalte nachrücken und am Ende etwas übrig bleibt, oder nach Ausfällen). " +
      "Die Plattform nimmt die nächsten termine Termine nach dem bisherigen Ende (Ferien und Ausfälle wie in den Rahmendaten, unterrichtsfreie Tage der Schule ausgelassen), setzt das Ende der Einheit auf den letzten davon, gibt zuerst Stunden ohne Termin einen Termin und hängt dann die neuen stunden an (Datum, Beginn und Dauer aus dem Termin); übrige Termine bleiben frei. " +
      "Ist die Einheit schon festgelegt (Sitzungen angelegt), legt die Plattform die Sitzungen dieser Stunden gleich an. Bestehende Sitzungen behalten ihre Termine, Klausurtermine bleiben unverändert. " +
      "Übergib base_version aus get_unit; die Antwort nennt das neue Ende, die Stunden mit Datum und Sitzungs-ID und die neue Version (für update_unit_row).",
    inputSchema: { type: "object", properties: { unit_id: UNIT_ID, base_version: { type: "integer", minimum: 0 }, termine: { type: "integer", minimum: 1, maximum: EXTEND_MAX, description: "so viele Termine nach dem bisherigen Ende kommen dazu (meist 1)" },
      stunden: { type: "array", maxItems: EXTEND_MAX, description: "neue Stunden am Ende der Einheit (höchstens so viele, wie Termine übrig bleiben, nachdem Stunden ohne Termin einen bekommen haben)", items: { type: "object", properties: {
        stundenfrage: { type: "string", maxLength: 400 }, ablauf: { type: "array", items: { type: "string", maxLength: 400 }, maxItems: 15 }, schritt: { type: "integer", minimum: 0, maximum: 14, description: "Nummer des Lernschritts ab 0" }, kompetenz: KOMPETENZ_ARG },
        required: ["stundenfrage", "ablauf"], additionalProperties: false } },
      begruendung: { type: "string", maxLength: 1000 } }, required: ["unit_id", "base_version", "termine"], additionalProperties: false } },
  { name: "save_kompetenzbereiche", title: "Kompetenzbereiche speichern", annotations: wr,
    description: "Nur Gymnasium: speichert die Kompetenzbereiche des Fachs für eine Stufe – erst, nachdem die Lehrkraft die Liste im Chat ausdrücklich bestätigt hat. Die Namen stammen aus dem Kerncurriculum (get_planning_basis) oder aus dem, was sie dir nennt; erfinde keine. 1 bis " + NAMES_MAX + " Namen, je höchstens " + NAME_MAX + " Zeichen, ohne Doppelte. Die Liste davor bleibt als vorige Liste erhalten. " +
      "stufe: „sek1“ (Jahrgänge 5–10) oder „ob“ (E- und Q-Phase); Vorgabe nach der Klasse der Einheit bzw. Sitzung.",
    inputSchema: { type: "object", properties: { unit_id: UNIT_ID, lesson_id: ID_ARG, bereiche: { type: "array", minItems: 1, maxItems: NAMES_MAX, items: { type: "string", maxLength: NAME_MAX } }, stufe: { type: "string", enum: LEVELS } }, required: ["bereiche"], additionalProperties: false } },
  { name: "save_selbstlern", title: "Sitzung in eine Selbstlern-Phase umbauen", annotations: { ...wr, destructiveHint: true },
    description: "Nur Gymnasium und erst nach der ausdrücklichen Zustimmung der Lehrkraft im Chat: stellt eine Sitzung, zu der die Lehrkraft nicht da sein kann, in einem Schritt auf eine Selbstlern-Phase um, die ohne Lehrkraft funktioniert. " +
      "Unterricks archiviert dabei die ursprüngliche Planung (Schulportal-Eintrag, Hausaufgabe, Material und Feibeitsblätter, auf die keine Station verweist) – für die Schüler:innen unsichtbar; die Lehrkraft holt sie in der Sitzung mit „Wiederherstellen“ zurück. Muss etwas gelöscht werden, " +
      "nennst du der Lehrkraft vorher genau die Dateien (Titel und Bereich) und löschst sie erst nach ihrer ausdrücklichen Zustimmung (delete_material). " +
      "Die Schüler:innen sehen oben eine Erklärung (einleitung ergänzt sie), darunter die stationen in dieser Reihenfolge und von Anfang an die hausaufgabe: alle Stationen bis zum Beginn der nächsten Sitzung mit der Lehrkraft (get_lesson nennt den Termin; ohne hausaufgabe setzt Unterricks diesen Satz selbst). " +
      "Lege Material vorher mit add_material_pdf und selbstlern: true an (die Schüler:innen sehen es erst nach dem Umstellen), Feibeitsblatt-Entwürfe mit propose_feibeitsblatt. Den Erklär-Chatbot baut Unterricks aus erklaeren, kernpunkte und fehlvorstellungen – schreib keinen Prompt für ihn. " +
      "Jahrgang 5/6: nur analoge Stationen (material auf der Druckliste, aufgabe), Laufzettel und Lösungskontrolle in material. Erneut aufgerufen ersetzt es die Selbstlern-Phase (das Archiv bleibt, die Folien der Leitpräsentation wandern an Titel und Fallbeispiel mit ihrer Station mit – ändere beides nur, wenn es sein muss). " +
      "Die Musterlösung (add_material_pdf mit selbstlern: true und musterloesung: true) gehört in keine Station und nicht in material: Unterricks zeigt sie den Schüler:innen von selbst ab dem Beginn der nächsten Sitzung. " +
      "Die „" + TEACHER_SUMMARY_TITLE + "“ (zusammenfassung_lehrkraft) und den „" + TEACHER_PLAN_TITLE + "“ (kurzplan_lehrkraft) änderst du dabei nicht – sie beschreiben die ursprüngliche Planung.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG,
      einleitung: { type: "string", maxLength: SELBSTLERN_LIMITS.intro, description: "optional: ein eigener Satz unter der Erklärung von Unterricks (z. B. zum Ziel der Stunde), ohne „heute“" },
      stationen: { type: "array", minItems: 1, maxItems: SELBSTLERN_LIMITS.stationsAll, description: "die Stationen in der Reihenfolge der Bearbeitung – höchstens " + SELBSTLERN_LIMITS.stations + " je Weg (gemeinsame und die eines Fallbeispiels), mit Varianten zusammen höchstens " + SELBSTLERN_LIMITS.stationsAll, items: { type: "object", properties: {
        titel: { type: "string", maxLength: SELBSTLERN_LIMITS.title },
        typ: { type: "string", enum: Object.keys(STATION_TYPES), description: "praesentation (selbst durchklickbare, erklärende Präsentation als PDF: file_id), feibeitsblatt (entwurf_id oder feibeitsblatt_code), " +
          "erklaer_chatbot (die Schüler:innen erklären dem Chatbot, was sie erarbeitet haben; er fragt kritisch nach: erklaeren, kernpunkte, fehlvorstellungen), video (video_url), erklaermedium (Erklärvideo oder -podcast aus Gemini Notebook – die Datei lädt die Lehrkraft in der Karte hoch), escape_room (escape_room, höchstens einer), " +
          "material (Arbeitsblatt, Text: file_id), aufgabe (Arbeitsauftrag ohne Material). Jg. 5/6 nur material und aufgabe." },
        anleitung: { type: "string", maxLength: SELBSTLERN_LIMITS.instruction, description: "Arbeitsauftrag für die Schüler:innen in der Du-Form: was genau zu tun ist, wo das Material liegt, woran sie merken, dass sie fertig sind" },
        minuten: { type: "integer", minimum: 1, maximum: SELBSTLERN_LIMITS.minutes, description: "ungefähre Bearbeitungszeit" },
        fallbeispiel: { type: "string", maxLength: SELBSTLERN_LIMITS.caseName, description: "optional: Name des Fallbeispiels, für das diese Station gilt (genau gleich geschrieben bei allen Stationen dieses Fallbeispiels; mindestens 2, höchstens " + SELBSTLERN_LIMITS.cases + " verschiedene) – ohne gilt sie für alle. Nur nach Rückfrage bei der Lehrkraft" },
        file_id: { type: "string", pattern: "^[a-f0-9]{16}$", description: "praesentation, material: Datei dieser Sitzung (add_material_pdf mit selbstlern: true oder vorhandenes Material aus get_lesson); erklaermedium: nur eine schon hochgeladene Datei aus get_lesson, sonst weglassen" },
        entwurf_id: { type: "string", pattern: "^[a-f0-9]{16}$", description: "feibeitsblatt: Entwurf aus propose_feibeitsblatt (die Lehrkraft legt das Blatt in Unterricks an)" },
        feibeitsblatt_code: { type: "string", maxLength: 9, description: "feibeitsblatt: Code eines schon angelegten Blattes, z. B. AEH-4VY – nie erfinden" },
        video_url: { type: "string", maxLength: 2000, description: "video: Link zu einem YouTube-Video (youtube.com, youtu.be), das die Lehrkraft kennt und freigibt – nie erfinden; gespeichert werden nur Kennung und Startzeit" },
        erklaeren: { type: "string", maxLength: SELBSTLERN_LIMITS.explain, description: "erklaer_chatbot: was die Schüler:innen dem Chatbot erklären (Du-Form, das sehen sie)" },
        kernpunkte: { type: "array", maxItems: SELBSTLERN_LIMITS.points, items: { type: "string", maxLength: SELBSTLERN_LIMITS.point }, description: "erklaer_chatbot: Kernpunkte einer guten Erklärung (nur für den Chatbot, er verrät sie nicht)" },
        fehlvorstellungen: { type: "array", maxItems: SELBSTLERN_LIMITS.misconceptions, items: { type: "string", maxLength: SELBSTLERN_LIMITS.point }, description: "erklaer_chatbot: typische Fehlvorstellungen, nach denen er fragt (nur für den Chatbot)" },
        escape_room: ESCAPE_ROOM }, required: ["titel", "typ", "anleitung"], additionalProperties: false } },
      fallbeispiel_frage: { type: "string", maxLength: SELBSTLERN_LIMITS.caseQuestion, description: "optional, nur mit fallbeispiel: eigene Frage an die Schüler:innen vor der ersten Station mit Fallbeispiel (sonst „" + CASE_QUESTION + "“)" },
      schulportal: { type: "string", maxLength: SELBSTLERN_LIMITS.portal, description: "neuer Schulportal-Eintrag der Selbstlern-Phase (Schulportal-Zeichen; die Schüler:innen öffnen die Sitzung mit ihrem Code) – Pflicht beim ersten Umstellen, danach nur, wenn er sich ändert" },
      hausaufgabe: { type: "string", maxLength: SELBSTLERN_LIMITS.homework, description: "Hausaufgabe: alle Stationen bis zum Beginn der nächsten Sitzung mit der Lehrkraft (Schulportal-Zeichen erlaubt); leer = der Satz von Unterricks mit diesem Termin" },
      material: { type: "array", maxItems: SELBSTLERN_LIMITS.material, items: { type: "string", pattern: "^[a-f0-9]{16}$" }, description: "file_id weiterer Dateien der Selbstlern-Phase ohne eigene Station (z. B. Laufzettel, Lösungskontrolle) – sie bleiben sichtbar; nicht die Musterlösung" },
      hinweis_aufsicht: { type: "string", maxLength: SELBSTLERN_LIMITS.note, description: "kurz, was die Aufsicht tun soll (z. B. austeilen, Lösungsblatt auslegen) – nur für die Lehrkraft" } },
      required: ["lesson_id", "stationen"], additionalProperties: false } },
  // Löschen über den Konnektor (Nachtrag 74): alles landet im Papierkorb von Unterricks (TRASH_DAYS Tage, Wiederherstellen mit einem Klick)
  { name: "delete_material", title: "Material löschen (Papierkorb)", annotations: del,
    description: DELETE_RULE + "Legt ein Material einer Sitzung in den Papierkorb – gestaltetes Material, Bildkarten, Textmaterial, Druckvorlagen, Links und hochgeladene Dateien " +
      "(file_id aus get_lesson). Es verschwindet sofort bei den Schüler:innen, aus der Druckliste und aus „Alle Unterlagen dieser Sitzung“. " + TRASH_BACK +
      "Nicht möglich für die Präsentation, ihre Anmerkungs-PDF, das Notfall-Feibeitsblatt, „Inhalte dieser Sitzung“ und archiviertes Material einer Selbstlern-Phase. " +
      "Eine Gestaltung ersetzt du mit add_material_pdf und file_id statt zu löschen und neu anzulegen. Verweisen Schulportal-Eintrag bzw. Verlaufsplan noch darauf, passe sie danach an.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG, file_id: { type: "string", pattern: "^[a-f0-9]{16}$", description: "Material der Sitzung (aus get_lesson)" } },
      required: ["lesson_id", "file_id"], additionalProperties: false } },
  { name: "delete_feibeitsblatt", title: "Feibeitsblatt-Entwurf oder -Verknüpfung löschen (Papierkorb)", annotations: del,
    description: DELETE_RULE + "Legt einen Feibeitsblatt-Entwurf (entwurf_id aus get_lesson) in den Papierkorb oder löst die Verknüpfung eines Feibeitsblatts mit der Sitzung " +
      "(code) – genau eines von beiden. Das Feibeitsblatt selbst, seine Abgaben und sein Code bleiben im Feibeitsblatt unverändert (dort löscht nur die Lehrkraft). Ohne " +
      "Verknüpfung sehen die Schüler:innen das Blatt nicht mehr unter „Material“, und sein Notfall-Feibeitsblatt verschwindet. " + TRASH_BACK +
      "Nicht möglich für das Finale des Escape-Rooms einer Selbstlern-Phase.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG,
      entwurf_id: { type: "string", pattern: "^[a-f0-9]{16}$", description: "Feibeitsblatt-Entwurf der Sitzung (aus get_lesson)" },
      code: { type: "string", maxLength: 9, description: "Code eines mit der Sitzung verknüpften Feibeitsblatts, z. B. AEH-4VY (aus get_lesson) – nie erfinden" } },
      required: ["lesson_id"], additionalProperties: false } },
  { name: "delete_lesson", title: "Sitzung löschen (Papierkorb)", annotations: del,
    description: DELETE_RULE + "Legt eine ganze Sitzung (Gymnasium oder Grundschule, auch einen Ausfall-Eintrag) in den Papierkorb – samt Planung, Planungsverlauf, " +
      "Schulportal-Eintrag bzw. Verlaufsplan, Material, Präsentation (mit ihren Ergebnissen), Feibeitsblatt-Verknüpfungen und -Entwürfen. Die Schüler:innen erreichen sie " +
      "danach nicht mehr; ihre Stunde in der Unterrichtseinheit bleibt ohne Sitzung stehen. " + TRASH_BACK + "Sie kommt mit derselben Kennung, demselben Sitzungscode und " +
      "allem Inhalt zurück. Nicht möglich, solange ihre Live-Präsentation läuft.",
    inputSchema: { type: "object", properties: { lesson_id: ID_ARG }, required: ["lesson_id"], additionalProperties: false } },
  { name: "delete_unit", title: "Unterrichtseinheit löschen (Papierkorb)", annotations: del,
    description: DELETE_RULE + "Legt eine ganze Unterrichtseinheit (Plan und Ablauf-Tabelle) in den Papierkorb. Hat sie Sitzungen, gehen diese nur mit mit_sitzungen: true mit – " +
      "und nur, wenn die Lehrkraft ausdrücklich auch die Sitzungen löschen möchte (nenne ihr vorher ihre Zahl, z. B. aus get_unit); sonst lehnt Unterricks ab. Ausfall-Einträge " +
      "der Grundschule gehen immer mit. Einheit und Sitzungen kommen zusammen mit einem Klick zurück. " + TRASH_BACK +
      "Nicht möglich, solange in einer ihrer heutigen Sitzungen die Live-Präsentation läuft.",
    inputSchema: { type: "object", properties: { unit_id: UNIT_ID,
      mit_sitzungen: { type: "boolean", description: "auch alle Sitzungen der Einheit löschen – nur, wenn die Lehrkraft das ausdrücklich möchte" } },
      required: ["unit_id"], additionalProperties: false } },
  { name: "list_trash", title: "Papierkorb anzeigen", annotations: ro,
    description: "Zeigt, was im Papierkorb von Unterricks liegt (Gelöschtes der letzten " + TRASH_DAYS + " Tage): Art, Titel, Ort (Sitzung bzw. Einheit), wann gelöscht und bis " +
      "wann wiederherstellbar – mit eintrag_id für restore_from_trash.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "restore_from_trash", title: "Aus dem Papierkorb wiederherstellen", annotations: wr,
    description: "Holt einen Eintrag aus dem Papierkorb zurück (eintrag_id aus list_trash) – nur, wenn die Lehrkraft das möchte. Alles kommt mit denselben Kennungen zurück. " +
      "Material, Feibeitsblatt-Entwürfe und -Verknüpfungen nur, wenn es ihre Sitzung noch gibt (liegt sie selbst im Papierkorb, stelle zuerst sie bzw. ihre Einheit wieder her); " +
      "eine Sitzung nur, wenn ihre Stunde in der Einheit noch frei ist.",
    inputSchema: { type: "object", properties: { eintrag_id: { type: "string", pattern: "^[a-f0-9]{16}$", description: "Eintrag im Papierkorb (aus list_trash)" } },
      required: ["eintrag_id"], additionalProperties: false } },
];

/* Antwort eines Werkzeugs: der Text und dazu die Daten (structuredContent). Claude liest, sobald es Daten gibt, nur noch diese und lässt den Text weg
   (beobachtet am 28.12.2026: von get_lesson kamen nur Kennung und Version an) – deshalb steht der volle Text als „antwort“ auch in den Daten. Die Werkzeuge,
   die lange Texte liefern (get_lesson, get_unit, get_planning_basis, get_material, get_feibeitsblatt_revision), schicken nur den Text: Kennung und Version stehen darin. */
const toolText = (text, structured) => ({ content: [{ type: "text", text }], ...(structured ? { structuredContent: { ...structured, antwort: text } } : {}) });
// gekürzte Planungsgrundlagen: alle passenden Dokumente nennen – eines, von dem keine Seite Platz fand, kommt im Text sonst nicht vor
const basisCutNote = (b) => (b.truncated ? "(Gekürzt – weitere Seiten über max_zeichen anfordern. Passende Dokumente insgesamt: " + b.docs.map((d) => "„" + d.title + "“ (Seiten " + d.pages + ")").join("; ") + ".)" : "");
const toolError = (text) => ({ content: [{ type: "text", text }], isError: true });

/* Abschnitt „Zusammenfassung der Sitzung für die Lehrkraft“ von get_lesson (Nachtrag 21): Kopfzeile wie in der Sitzung (aus den aktuellen Daten), Text,
   Stand und – wurde die Planung danach geändert bzw. gilt eine Selbstlern-Phase oder ältere Vertretung – ein Hinweis. course = Grundschulkurs (gsCourseOut) oder null */
function summarySection(l, course, { substitute = false, selbstlern = false } = {}) {
  const gs = l.subject === GS_SUBJECT, t = String(l.teacher_summary || "").trim();
  const out = ["", "## " + TEACHER_SUMMARY_TITLE, "Kopfzeile (setzt Unterricks automatisch aus den aktuellen Sitzungsdaten): " + summaryHead({ subject: l.subject, klass: l.klass, date: l.lesson_date, startTime: l.start_time }, course)];
  if (!t) return [...out, "(noch leer – schreibe sie mit update_lesson und zusammenfassung_lehrkraft, sobald du Unterrichtsinhalte dieser Sitzung ablegst)"];
  out.push(t, "(Stand: " + (l.teacher_summary_at ? fmtStampBerlin(l.teacher_summary_at) : "unbekannt") + ")");
  if (selbstlern) out.push("Für diese Sitzung gilt die Selbstlern-Phase – die Zusammenfassung beschreibt die ursprüngliche Planung.");
  else if (substitute) out.push("Für diese Sitzung gilt die bestätigte Vertretungsstunde – die Zusammenfassung beschreibt die ursprüngliche Planung.");
  else if (summaryOutdated(t, l.teacher_summary_plan, l.portal)) out.push("Achtung: Der " + (gs ? "Verlaufsplan" : "Schulportal-Eintrag") + " wurde danach geändert – passe die Zusammenfassung mit update_lesson (zusammenfassung_lehrkraft) an, wenn du die Planung überarbeitest.");
  return out;
}
/* Abschnitt „Absatz für die Weitergabe“ von get_lesson (Nachtrag 39) */
function shareSection(l) {
  const t = shareTextOf(l.share_text);
  if (!t) return ["", "## " + SHARE_TEXT_TITLE, "(noch keiner – schreibe ihn mit update_lesson und weitergabe, zusammen mit der Zusammenfassung; die zentrale Kompetenz aus " + competenceSource(l.subject, l.klass).from + ")"];
  return ["", "## " + SHARE_TEXT_TITLE, "Was passiert: " + (t.passiert || "(leer)"), competenceSource(l.subject, l.klass).label + ": " + (t.kompetenz || "(leer)"), "Ziel: " + (t.ziel || "(leer)"),
    "(Stand: " + (t.at ? fmtStampBerlin(t.at) : "unbekannt") + ")"];
}
/* Abschnitt „Kurzplan für die Lehrkraft“ von get_lesson (Nachtrag 42): je Phase die Anweisungen, Stand und – passt er nicht mehr zur Planung bzw. gilt eine
   Selbstlern-Phase oder ältere Vertretung – ein Hinweis */
function teacherPlanSection(l, { substitute = false, selbstlern = false } = {}) {
  const gs = l.subject === GS_SUBJECT, plan = gs ? "Verlaufsplan" : "Schulportal-Eintrag", tp = teacherPlanOf(l.teacher_plan);
  const head = ["", "## " + TEACHER_PLAN_TITLE + " (zeigt Unterricks nur in „Ich bin jetzt im Unterricht“)"];
  // in einer Selbstlern-Phase bzw. bestätigten Vertretung nicht dazu auffordern (Befund der Gegenprüfung): der Kurzplan gehört zur Planung der Lehrkraft
  if (!tp && selbstlern) return [...head, "(keiner – für diese Sitzung gilt die Selbstlern-Phase; den Kurzplan schreibst du dabei nicht)"];
  if (!tp && substitute) return [...head, "(keiner – für diese Sitzung gilt die bestätigte Vertretungsstunde; den Kurzplan schreibst du dabei nicht)"];
  if (!tp) return [...head, "(noch keiner – schreibe ihn mit update_lesson und kurzplan_lehrkraft, sobald du die Planung dieser Sitzung ablegst: je Phase des " + plan + "s 1–" +
    TEACHER_PLAN_LIMITS.steps + " kurze Anweisungen, was die Lehrkraft tut)"];
  const out = [...head, ...tp.phases.map((p) => "- Phase " + p.n + ": " + p.steps.join(" | ")), "(Stand: " + (tp.at ? fmtStampBerlin(tp.at) : "unbekannt") + ")"];
  if (selbstlern) out.push("Für diese Sitzung gilt die Selbstlern-Phase – der Kurzplan beschreibt die ursprüngliche Planung.");
  else if (substitute) out.push("Für diese Sitzung gilt die bestätigte Vertretungsstunde – der Kurzplan beschreibt die ursprüngliche Planung.");
  else {
    const fit = teacherPlanFits(tp, l.portal);
    if (fit.why === "changed") out.push("Achtung: Der " + plan + " wurde danach geändert – Unterricks zeigt solange eine automatisch gekürzte Fassung. Schreibe den Kurzplan mit update_lesson (kurzplan_lehrkraft) neu, wenn du die Planung überarbeitest.");
    else if (fit.why === "phases") out.push("Achtung: " + phaseList(fit.missing) + " gibt es im " + plan + " nicht – Unterricks zeigt solange eine automatisch gekürzte Fassung. Nimm die Nummern der Phasen („**n) …**“) aus dem " + plan + ".");
  }
  return out;
}
/* Rückmeldung von update_lesson zum Kurzplan (Nachtrag 42): kurz, mit Phasen, die es im Plan nicht gibt bzw. die keine Anweisungen haben, und Hinweisen zur Form */
function teacherPlanNote(l) {
  const tp = teacherPlanOf(l.teacher_plan);
  if (!tp) return TEACHER_PLAN_TITLE + " gelöscht.";
  const gs = l.subject === GS_SUBJECT, plan = gs ? "Verlaufsplan" : "Schulportal-Eintrag", steps = tp.phases.reduce((a, p) => a + p.steps.length, 0);
  const out = [TEACHER_PLAN_TITLE + " gespeichert (" + tp.phases.length + (tp.phases.length === 1 ? " Phase, " : " Phasen, ") + steps + (steps === 1 ? " Anweisung" : " Anweisungen") +
    ") – Unterricks zeigt ihn der Lehrkraft nur in „Ich bin jetzt im Unterricht“."];
  const fit = teacherPlanFits(tp, l.portal), have = [...new Set(portalPhases(l.portal).map((h) => h.n))];
  if (!have.length) out.push("Achtung: Der " + plan + " hat noch keine nummerierten Phasen („**1) …**“) – speichere zuerst " + (gs ? "den Verlaufsplan (save_verlaufsplan)" : "den Schulportal-Eintrag (save_schulportal_entry)") + " und danach den Kurzplan erneut.");
  else if (fit.missing.length) out.push("Achtung: " + phaseList(fit.missing) + " gibt es im " + plan + " nicht (dort: " + have.join(", ") + ") – solange zeigt Unterricks eine automatisch gekürzte Fassung. Nimm die Nummern der Phasen aus dem gespeicherten " + plan + ".");
  else if (fit.uncovered.length) out.push("Ohne Anweisungen: " + phaseList(fit.uncovered) + " – dort zeigt Unterricks die unterstrichenen Aufforderungen an die Lehrkraft bzw. den ersten Stichpunkt.");
  if (tp.phases.some((p) => p.steps.some((t) => /\*\*|~~|__|`|\[\[pdf:/i.test(t)))) out.push("Achtung: Der Kurzplan erscheint als schlichter Text – schreibe ihn ohne Schulportal-Zeichen und ohne Verweise [[pdf:…]] (Material mit seinem Titel).");
  return out.join(" ");
}
/* Erinnerung in der Antwort von save_schulportal_entry und save_verlaufsplan (Nachtrag 42): nur, wenn es einen Kurzplan gibt, der zur neuen Planung nicht mehr
   passt – sonst bleibt die Antwort wie bisher (auch ohne Kurzplan: daran erinnern die Prompts und die Werkzeugbeschreibungen) */
async function teacherPlanReminder(db, l, planText) {
  const tp = teacherPlanOf(l.teacher_plan);
  if (!tp || teacherPlanFits(tp, planText).fits) return "";
  if (l.subject !== GS_SUBJECT) { const s = await getSubstitute(db, l.id); if (s && isAbsent(s.status)) return ""; }
  return " Der „" + TEACHER_PLAN_TITLE + "“ passt nicht mehr zur neuen Planung – schreibe ihn zum Schluss mit update_lesson (kurzplan_lehrkraft) neu.";
}
/* Liste „Absätze für die Weitergabe“ in get_unit (Nachtrag 39): je Stunde mit Sitzung, ob sie geplant ist und ob es einen Absatz gibt */
async function shareUnitLines(db, u) {
  const ls = await shareLessons(db, u.id), list = shareSessions(u.rows || [], ls).filter((s) => s.lesson);
  if (!list.length) return [];
  return ["", "## " + SHARE_TEXT_TITLE + " (für „Unterrichtseinheit mit KollegInnen teilen“; speichern mit save_weitergabe)",
    ...list.map((s) => "- Sitzung " + s.n + " (lesson_id " + s.lesson.id + "): " + (s.planned ? "geplant" : "noch nicht geplant") + ", Absatz " +
      (sessionTextComplete(s) ? "vorhanden" : s.lesson.shareText ? "unvollständig (es fehlt ein Teil)" : "fehlt") +
      // die Kompetenz der Stunde gilt auch in der Weitergabe (3.H3): genau sie verwenden
      (rowCompetenceText(s.row) ? ", Kompetenz: „" + rowCompetenceText(s.row) + "“" : ""))];
}
/* Fachbegriffe dieser Sitzung (Nachtrag 44, Teil 3): ab wann die Schüler:innen sie sehen – aus Datum, Beginn und Dauer (fehlt etwas, sehen sie sie nicht) */
function termsWhen(l) {
  const t = lessonTimes({ date: l.lesson_date, startTime: l.start_time, durationMin: l.duration_min });
  if (t) return "Die Schüler:innen sehen sie ab " + fmtDayBerlin(t.termsAt) + ", " + fmtClockBerlin(t.termsAt) + " Uhr (" + TERMS_BEFORE_END_MIN + " Minuten vor dem Ende der Sitzung).";
  const miss = [!l.start_time ? "der Beginn (Uhrzeit)" : null, !l.duration_min ? "die Dauer" : null, !l.lesson_date ? "das Datum" : null].filter(Boolean);
  return "Solange " + (miss.length ? miss.join(" und ") : "eine Angabe") + " der Sitzung " + (miss.length > 1 ? "fehlen" : "fehlt") + ", sehen die Schüler:innen sie nicht.";
}
/* Rückmeldung von update_lesson zu den Fachbegriffen (Nachtrag 44, Teil 3) */
function termsNote(l) {
  const xs = termsRead(l.terms).items;
  if (!xs.length) return " Die „" + TERMS_TITLE + "“ sind gelöscht.";
  const w = termsWhen(l);
  // Nachtrag 65: mit Stellen – je Begriff die Stelle und, wer wegen des Zwischenstopps nicht angezeigt wird (ohne Stellen byte-gleich wie bisher)
  const anchored = xs.some((x) => x.phase), open = anchored ? termsOpen(xs, l.portal) : [];
  return " " + TERMS_TITLE + " (" + xs.length + "): " + xs.map((x) => x.term).join(", ") + " – " + w.charAt(0).toLowerCase() + w.slice(1) +
    (anchored ? " Stellen: " + xs.map((x) => x.term + " → " + termAnchorName(x)).join("; ") + "." : "") +
    (open.length ? " Wegen des Zwischenstopps sehen die Schüler:innen " + open.map((x) => x.term).join(", ") + " nicht (Stelle nach dem Zwischenstopp)." : "");
}
/* Nachtrag 65: Abschnitt „Inhalte dieser Sitzung“ von get_lesson (Gymnasium ab Jg. 5) – Phasentexte, Stand der PDF */
async function phaseTextsLines(db, l, absent, now) {
  if (l.phase_texts == null && l.contents == null) return phaseTextsSection(null, l.portal, { klass: l.klass, selbstlern: absent });   // ohne Texte keine Abfrage
  const { file, state } = await contentsInfo(db, l);
  const want = contentsWanted(contentsInput({ ...l, sub_status: absent ? "selbstlern" : null }), now);
  return phaseTextsSection(phaseTextsOf(l.phase_texts), l.portal, { klass: l.klass, selbstlern: absent, pdf: absent ? "" : contentsClaudeText(file, state, want) });
}
/* Erinnerung in der Antwort von save_schulportal_entry (Nachtrag 65): Stellen der Fachbegriffe, die es im neuen Eintrag nicht mehr gibt, und Phasentexte, die nicht mehr
   passen – sonst bleibt die Antwort wie bisher */
function anchorReminder(l, text) {
  const out = [];
  const stale = hasTermCards(l.klass) ? termsStale(termsRead(l.terms).items, text) : [];
  if (stale.length) out.push(" Die Stelle der Fachbegriffe " + stale.map((x) => "„" + x.term + "“").join(", ") + " gibt es im neuen Schulportal-Eintrag nicht mehr – sie gelten jetzt als „immer“ " +
    "(die Schüler:innen sehen sie auch nach einem Zwischenstopp); gib phase und stichpunkt mit update_lesson (fachbegriffe) neu an.");
  const pt = hasTermCards(l.klass) ? phaseTextsOf(l.phase_texts) : null;
  if (pt && phaseTextsFits(pt, text).changed) out.push(" Die Phasentexte („" + CONTENTS_TITLE + "“) passen nicht mehr zum neuen Schulportal-Eintrag – schreibe sie zum Schluss mit " + PHASE_TEXTS_TOOL + " neu.");
  return out.join("");
}
async function lessonDump(db, l, now = Date.now()) {
  const ctx = await lessonCtx(db, l);
  const [msgs, drafts, prev, sub] = await Promise.all([chatMessages(db, l.id, 80), db.prepare("SELECT id, data, status, sheet_code FROM fb_drafts WHERE lesson_id=?1 ORDER BY created_at DESC LIMIT 10").bind(l.id).all(),
    previousLesson(db, l), getSubstitute(db, l.id)]);
  // Selbstlern-Phase: Termin der nächsten Sitzung mit der Lehrkraft – der Standardtext der Hausaufgabe nennt ihn aktuell (wie Schüleransicht und
  // Sitzungsseite; sonst stünde bei mehreren Tagen ohne Lehrkraft unter „Hausaufgabe aus dieser Sitzung“ ein älteres Datum als im Abschnitt unten)
  const slNext = sub && sub.status === SELBSTLERN ? await nextTeacherLessonDate(db, l) : null;
  if (sub && sub.status === SELBSTLERN && ctx.lesson) ctx.lesson.homework = selbstlernHomeworkNow(ctx.lesson.homework, slNext);
  // Zwischenstopp der vorigen Sitzung: Geschafft / Nicht geschafft, Stand der Entscheidung und die Regeln (Anforderung 13)
  const ps = await prevStopInfo(db, l, prev, ctx.unit);
  // die Sitzung(en) direkt davor ohne Lehrkraft (Selbstlern-Phase): ihre Hausaufgabe ist jetzt fällig
  const slBefore = await selbstlernBeforeLines(db, l, sub);
  const parts = [
    "# Sitzung " + l.id, lessonContext(ctx, { portal: false, materialText: true, materialMax: 20000 }),
    "Sitzungscode für Schüler:innen: " + formatCode(l.code),
    "", "## Schulportal-Eintrag (Version " + l.portal_version + (l.portal_source ? ", zuletzt von " + l.portal_source : "") + ")", l.portal || "(noch leer)",
    ...(ps ? stopLessonLines(ps, { gs: false, unitId: ctx.unit ? ctx.unit.id : null, unit: ctx.unit, now }) : []),
    ...slBefore,
    ...summarySection(l, null, { substitute: !!sub && sub.status === "aktiv", selbstlern: !!sub && sub.status === SELBSTLERN }),
    // Nachtrag 68, Änderung 3: Fachwissen für die Lehrkraft (Gymnasium Jg. 5 bis Q4) direkt nach der Zusammenfassung
    ...(hasKnowledge(l.klass) ? knowledgeLessonLines(l) : []),
    ...teacherPlanSection(l, { substitute: !!sub && sub.status === "aktiv", selbstlern: !!sub && sub.status === SELBSTLERN }),
    ...shareSection(l),
    ...bringSection(bringRead(l.bring).items),
    // Fachbegriffe dieser Sitzung (Nachtrag 44/47): Gymnasium ab Jahrgang 5 – die Grundschule bleibt byte-gleich
    ...(hasTermCards(l.klass) ? termsSection(termsRead(l.terms).items, termsWhen(l), l.klass, l.portal) : []),
    // Nachtrag 65: Phasentexte und PDF „Inhalte dieser Sitzung“ (Gymnasium ab Jahrgang 5)
    ...(hasTermCards(l.klass) ? await phaseTextsLines(db, l, !!sub && isAbsent(sub.status), now) : []),
    "", "## Planungsverlauf", chatTranscript(msgs, 60000) || "(leer)",
  ];
  const ds = (drafts.results || []);
  if (ds.length) {
    parts.push("", "## Feibeitsblatt-Entwürfe");
    for (const d of ds) parts.push("- " + d.id + " (" + d.status + (d.sheet_code ? ", Code " + formatCode(d.sheet_code) : "") + "): " + d.data.slice(0, 4000));
  }
  // Nachtrag 72: Feibeitsblätter dieser Sitzung mit Claude ändern (Hinweis und offene Überarbeitungen)
  parts.push(...(await editSection(db, ctx.sheets)));
  parts.push(...(await designedSection(db, l.id, (a) => (a === "student" ? "für Schüler:innen" : a === "teacher" ? "nur Lehrkraft" : "zum Ausdrucken"))));
  // Notizen der Lehrkraft zur Präsentation (Nachtrag 20): nur kurz (Zahl), nur in diesem Werkzeug der Lehrkraft
  const pn = await db.prepare("SELECT pages, CASE WHEN json_valid(notes) THEN json_array_length(notes, '$.slides') ELSE 0 END AS n, video_slides, poll_slides, collect_slides, wippe_slides FROM files WHERE lesson_id=?1 AND area='presentation' AND status='ready' LIMIT 1").bind(l.id).first();
  if (pn && pn.n > 0) parts.push("", "## Notizen der Lehrkraft zur Präsentation", "Zu " + pn.n + " von " + pn.pages + " Folien gibt es Notizen (nur für die Lehrkraft: in ihrer Präsentationsansicht und in der „Präsentation mit Anmerkungen“ unter „Material nur für die Lehrkraft“). " +
    "Neue Notizen gehören als Dateianhang " + NOTES_FILE + " in eine neue PDF der Präsentation – je Folie zuerst die Anweisung „" + NOTE_DO_LABEL + " …“ an die Lehrkraft (siehe Präsentations-Prompt).");
  // Videofolien der Präsentation (Nachtrag 38): dort spielt Unterricks im Unterricht das YouTube-Video eingebettet ab
  const pv = pn ? videoSlidesOf({ videos: videoSlidesData(pn.video_slides, pn.pages) }) : [];
  if (pv.length) parts.push("", "## Videofolien der Präsentation", "Auf diesen Folien spielt Unterricks im Unterricht das YouTube-Video eingebettet am Beamer ab (Schüler:innen sehen live nur die Folie, nach der Stunde einen Link):",
    ...pv.map((v) => "- Folie " + v.n + ": " + (v.title ? "„" + v.title + "“ – " : "") + videoWatchUrl({ id: v.id }) + (videoClipText(v) ? " (" + videoClipText(v) + ")" : "")),
    "Eine neue PDF der Präsentation braucht auf jeder Videofolie wieder die unsichtbare Zeile „" + VIDEO_MARK + ": <Link> | Titel: …“ (Aufbau wie im Präsentations-Prompt).");
  // Umfragefolien der Präsentation (Nachtrag 46): dort stimmen die Schüler:innen live anonym ab; dazu die Ergebnisse beendeter Umfragen dieser Sitzung (nur Zahlen)
  const pp = pn ? pollSlidesOf({ polls: pollSlidesData(pn.poll_slides, pn.pages) }) : [];
  if (pp.length) parts.push("", "## Umfragefolien der Präsentation", "Auf diesen Folien stimmen die Schüler:innen im Unterricht anonym ab (nur solange die Folie live gezeigt wird, je Gerät einmal; " +
    "etwa 2 Minuten nach der ersten Antwort endet die Abstimmung, dann sehen die Schüler:innen das Ergebnis in Unterricks):",
    ...pp.map((v) => "- Folie " + v.n + ": „" + v.q + "“ – " + v.options.map((o) => "„" + o + "“").join(", ")),
    "Eine neue PDF der Präsentation braucht auf jeder Umfragefolie wieder die unsichtbare Zeile „" + POLL_MARK + ": <Frage> | <Antwort> | <Antwort>“, z. B. " + pollMarkLine(pp[0]) + " (Aufbau wie im Präsentations-Prompt). " +
    "Eine Umfrage legt die Lehrkraft fest – erfinde keine eigene.");
  const pr = pollResultsData(l.polls);
  if (pr.length) parts.push("", "## Abstimmungsergebnisse dieser Sitzung (anonym, nur Zahlen)",
    ...pr.map((x) => { const pc = pollPercents(x.counts); return "- „" + x.q + "“ (" + votesText(x.total) + "): " + x.options.map((o, i) => o + " " + x.counts[i] + " (" + pc[i] + " %)").join(" · "); }));
  // Wortwolken- und Textbündelfolien (Nachtrag 54): dort sammelt Unterricks live anonym Begriffe bzw. kurze Texte; dazu die Ergebnisse beendeter Sammlungen. Nicht in
  // Jg. 5/6 (ohne iPads): dort sammelt die Präsentation nicht, auch wenn die PDF die unsichtbare Zeile trägt (presenter.js, collects: false)
  const pc = pn && !isAnalogClass(l.klass) ? withoutPollSlides(collectSlidesOf({ collects: collectSlidesData(pn.collect_slides, pn.pages) }), pp) : [];
  parts.push(...collectLessonLines(pc, collectResultsData(l.collects)));
  // Argumentationswippe und Plenums-Argumente (Nachtrag 70): ebenso nicht in Jg. 5/6; eine Folie mit Umfrage bzw. Sammlung gilt als diese
  parts.push(...wippeLessonLines(pn && !isAnalogClass(l.klass) ? withoutOtherSlides(wippeSlidesOf({ wippes: wippeSlidesData(pn.wippe_slides, pn.pages) }), pp, pc) : []));
  // Selbstlern-Phase (Nachtrag 29): Stationen, Hausaufgabe, Archiv – bzw. eine ältere Vertretung; dazu alle übrigen Dateien mit file_id (Stationen, Hinweis zum Löschen)
  parts.push(...(await otherFilesSection(db, l.id)));
  parts.push(...(await earlierSheetsSection(db, l)));
  if (sub) {
    // fb_sheets (Nachtrag 75): Titel der Feibeitsblätter – ab welcher Folie der Leitpräsentation sie erscheinen
    const [fr, dr, shr] = sub.status === SELBSTLERN ? await db.batch([db.prepare("SELECT id, name, area, kind, status, release_after, released_at FROM files WHERE lesson_id=?1 ORDER BY created_at").bind(l.id),
      db.prepare("SELECT id, status, sheet_code FROM fb_drafts WHERE lesson_id=?1").bind(l.id), db.prepare("SELECT code, title FROM fb_sheets WHERE lesson_id=?1").bind(l.id)])
      : [{ results: [] }, { results: [] }, { results: [] }];
    // Musterlösung (Nachtrag 63): ab dem Beginn der nächsten Sitzung für die Schüler:innen – nur mit Musterlösung eine Abfrage mehr
    const solNext = (fr.results || []).some((f) => f.release_after) ? await nextSession(db, l) : null;
    parts.push(...selbstlernLines(sub, fr.results || [], dr.results || [], shr.results || [], slNext, solNext, now, l.lesson_date));
  }
  // Jahrgänge 5–10 (Nachtrag 56): die Planungsgrundlagen dort sind Schulcurriculum und Kerncurriculum Sekundarstufe I – sonst bleibt die Zeile wie bisher
  if (l.unit_id) parts.push("", "Unterrichtseinheit: " + l.unit_id + " (Details mit get_unit; Planungsgrundlagen" + (isSek1Class(l.klass) ? " – Schulcurriculum und Kerncurriculum Sekundarstufe I –" : "") + " mit get_planning_basis)");
  const unitRow = ctx.unit && ctx.unit.rows.find((r) => r.uid === l.unit_row);
  if (unitRow) parts.push((unitRow.kompetenz ? "" : "Kompetenz dieser Stunde: noch keine. ") + (await areasText(db, ctx.unit)));
  // unterrichtsfreie Tage (Nachtrag 24): verschoben, ohne Termin bzw. trotzdem an einem solchen Tag – ohne all das bleibt get_lesson wie bisher
  const rv = ctx.unit && ctx.unit.revise, out = reviseItems(rv, "ausfall"), moved = reviseItems(rv, "free"), plans = reviseItems(rv, "plan"), kept = ctx.unit ? keptOf(ctx.unit.rows.filter((r) => r.uid === l.unit_row), rv).length > 0 : false;
  parts.push(...cancelLessonLines(out, rv, moved.length || plans.length ? null : false));
  if (moved.length) parts.push("Wegen unterrichtsfreier Tage verschoben (" + moved.map((x) => x.label).join("; ") + "): die Stunden sind auf die nächsten freien Termine gerückt." +
    (rv.open && !plans.length ? " Die Einheit muss deshalb überarbeitet werden (Hinweis in der Einheit; nur nach Rücksprache mit der Lehrkraft, siehe get_unit)." : ""));
  parts.push(...planLessonLine(plans, rv));
  if (ctx.unit && !l.lesson_date) parts.push("Diese Sitzung hat noch keinen Termin" + (kept ? " – die Lehrkraft hat sie nach einem Ausfall bewusst ohne Termin behalten; einen bekommt sie nur, wenn sie es möchte (mit extend_unit oder von ihr in Unterricks)" : moved.length ? " – sie ist beim Verschieben hinter das Ende der Einheit gerutscht; einen Termin bekommt sie mit extend_unit (nur nach Zustimmung der Lehrkraft)" :
    plans.length ? " – nach dem neuen Stundenplan ist für sie bis zum Ende der Einheit keiner frei (siehe get_unit)" : "") + ".");
  parts.push(...freeLessonLine(l, ctx.unit, now));
  parts.push("", "## Rolle des Planungsassistenten der Plattform (zur Orientierung)", SYSTEM_PROMPT_ROLE);
  return parts.join("\n");
}

/* Nachtrag 54: Abschnitte zu Wortwolke und Textbündel in get_lesson – die Sammelfolien der Präsentation (Folie, Art, Fragestellung, Höchstzahl) und die Ergebnisse
   beendeter Sammlungen (nur die Einträge, die die Lehrkraft nicht ausgeblendet hat; Wortwolke „Begriff (Zahl)“, Textbündel höchstens 40 Texte). Ohne beides: nichts */
const COLLECT_TEXTS_SHOWN = 40;
export function collectLessonLines(slides, results) {
  const out = [];
  if (slides.length) out.push("", "## Wortwolken- und Textbündelfolien der Präsentation",
    "Auf diesen Folien sammelt Unterricks im Unterricht anonym Begriffe (Wortwolke) bzw. kurze Texte (Textbündel) der Schüler:innen – nur solange die Folie live gezeigt wird, " +
      "je Gerät höchstens die angegebene Zahl; mit der nächsten Folie endet die Sammlung, danach sehen die Schüler:innen sie in Unterricks ganz unten in ihrer Sitzung:",
    ...slides.map((v) => "- Folie " + v.n + ": " + COLLECT_NAME[v.kind] + " – „" + v.q + "“ (höchstens " + unitText(v.kind, v.max) + " je Schüler:in)"),
    "Eine neue PDF der Präsentation braucht auf jeder dieser Folien wieder die unsichtbare Zeile „" + COLLECT_MARK.cloud + ": <Fragestellung> | <Höchstzahl>“ bzw. „" + COLLECT_MARK.texts +
      ": <Fragestellung> | <Höchstzahl>“, z. B. " + collectMarkLine(slides[0]) + " (Aufbau wie im Präsentations-Prompt). Fragestellung und Höchstzahl legt die Lehrkraft fest – erfinde keine.");
  const res = results.map((x) => ({ ...x, items: x.items.filter((y) => !y.hidden) })).filter((x) => x.items.length);
  if (res.length) out.push("", "## Ergebnisse der Wortwolken und Textbündel dieser Sitzung (anonym)",
    ...res.map((x) => {
      if (x.kind === "cloud") {
        const ys = x.items.slice().sort((a, b) => b.c - a.c || a.t.localeCompare(b.t, "de"));
        return "- " + COLLECT_NAME.cloud + " „" + x.q + "“ (" + unitText("cloud", ys.reduce((a, y) => a + y.c, 0)) + "): " + ys.map((y) => y.t + " (" + y.c + ")").join(" · ");
      }
      const ys = x.items.slice(0, COLLECT_TEXTS_SHOWN);
      return "- " + COLLECT_NAME.texts + " „" + x.q + "“ (" + unitText("texts", x.items.length) + "): " + ys.map((y) => "„" + y.t.replace(/\s*\n\s*/g, " / ") + "“").join(" · ") +
        (x.items.length > ys.length ? " … und " + (x.items.length - ys.length) + " weitere" : "");
    }));
  return out;
}
/* Abschnitt „Wippe- und Plenums-Folien der Präsentation“ von get_lesson (Nachtrag 70) – nur die Folien; was die Schüler:innen auf ihre Wippen legen, bekommt Claude nicht (auch nicht von freigegebenen Wippen),
   und die Plenums-Argumente stehen nur in der Präsentation */
export function wippeLessonLines(slides) {
  if (!slides.length) return [];
  const gaps = wippesWithoutPlenum(slides);
  return ["", "## Wippe- und Plenums-Folien der Präsentation",
    "Auf einer Wippe-Folie erstellen die Schüler:innen auf ihren iPads eine eigene Argumentationswippe (sie bleibt auf ihrem Gerät; nur wer sie freigibt, zeigt sie der Lehrkraft); auf der folgenden Folie „Plenums-Argumente“ trägt die Lehrkraft " +
      "im Gespräch Argumente in eine Tabelle ein, die Schüler:innen bewerten sie, und Unterricks zeigt das Gruppenergebnis (nur in der Präsentation, nicht gespeichert):",
    ...slides.map((v) => "- Folie " + v.n + ": " + (v.kind === "wippe" ? "Argumentationswippe – „" + v.q + "“" + (v.task ? " (Aufgabe: „" + v.task + "“)" : "") : "Plenums-Argumente – „" + v.q + "“")),
    ...(gaps.length ? ["Achtung: Auf " + (gaps.length === 1 ? "die Wippe-Folie " : "die Wippe-Folien ") + gaps.join(", ") + " folgt keine Folie „Plenums-Argumente“ – sie gehört direkt dahinter."] : []),
    "Eine neue PDF der Präsentation braucht auf diesen Folien wieder die unsichtbare Zeile „" + WIPPE_MARK.wippe + ": <Beurteilungsfrage> | <Aufgabe>“ bzw. „" + WIPPE_MARK.plenum +
      ": <Beurteilungsfrage>“, z. B. " + wippeMarkLine(slides[0]) + " (Aufbau wie im Präsentations-Prompt)."];
}
/* Abschnitt „Gestaltete Materialien“ von get_lesson (Gymnasium und Grundschule; areaText = Bezeichnung des Bereichs) */
async function designedSection(db, lessonId, areaText) {
  // Bildkarten (Grundschule) stehen in einem eigenen Abschnitt (ändern mit add_picture_cards)
  // ohne die PDF „Inhalte dieser Sitzung“ (Nachtrag 65): sie erstellt Unterricks selbst – steht im Abschnitt „Inhalte dieser Sitzung“
  const des = await db.prepare("SELECT id, area, name, status, pages, html_at, pdf_at, render_error, source, release_after FROM files WHERE lesson_id=?1 AND html IS NOT NULL AND area<>'archive' AND cards IS NULL AND source IS NOT '" + CONTENTS_SOURCE + "' ORDER BY created_at").bind(lessonId).all();
  if (!(des.results || []).length) return [];
  const out = ["", "## Gestaltete Materialien (HTML → PDF; lesen mit get_material, ändern mit add_material_pdf und file_id)"];
  for (const f of des.results) {
    const state = f.render_error && (!f.pdf_at || f.html_at > f.pdf_at) ? "Druck fehlgeschlagen: " + f.render_error : f.status !== "ready" ? "wartet auf den Druck" : f.html_at > f.pdf_at ? "gedruckt, neue Gestaltung wartet auf den Druck" : "gedruckt" + (f.pages ? ", " + f.pages + (f.pages === 1 ? " Seite" : " Seiten") : "");
    out.push("- file_id " + f.id + ": „" + f.name + "“ (" + areaText(f.area) + "; " + state + (f.source === SELBSTLERN ? "; Material der Selbstlern-Phase" : "") +
      (f.release_after ? "; Musterlösung – die Schüler:innen sehen sie erst ab dem Beginn der nächsten Sitzung, siehe Abschnitt „Selbstlern-Phase“" : "") + ")");   // Nachtrag 63
  }
  return out;
}
/* get_lesson (Gymnasium): die übrigen Dateien der Sitzung mit file_id – hochgeladen, Text, Link, Notfall-Feibeitsblatt, Präsentation (Selbstlern-Phase,
   Nachtrag 29: Claude verweist in Stationen darauf bzw. nennt der Lehrkraft genau, was sie von Hand löschen soll); ohne solche Dateien kein Abschnitt */
async function otherFilesSection(db, lessonId) {
  const r = await db.prepare("SELECT id, area, kind, name, source, mime FROM files WHERE lesson_id=?1 AND html IS NULL AND cards IS NULL AND notes_of IS NULL AND area IN ('student','teacher','print','presentation') ORDER BY created_at").bind(lessonId).all();
  const list = r.results || [];
  if (!list.length) return [];
  const area = { student: "für Schüler:innen", teacher: "nur Lehrkraft", print: "Druckliste", presentation: "Präsentation der Sitzung" };
  // Bild/PDF (Nachtrag 37): so erkennt Claude, was es mit propose_feibeitsblatt (bilder, pdfs) in ein Feibeitsblatt einbauen kann
  const kind = (f) => (f.source === "notfall" ? "Notfall-Feibeitsblatt" : f.kind === "text" ? "Text" : f.kind === "link" ? "Link" : /^image\//.test(String(f.mime || "")) ? "Bild" : f.mime === "application/pdf" ? "PDF" : "Datei");
  const media = list.some((f) => f.kind === "file" && f.area !== "presentation" && f.source !== "notfall" && (/^image\//.test(String(f.mime || "")) || f.mime === "application/pdf"));
  return ["", "## Weitere Dateien der Sitzung (file_id)", ...list.map((f) => "- file_id " + f.id + ": „" + f.name + "“ (" + area[f.area] + "; " + kind(f) + ")"),
    ...(media ? ["Bilder und PDF-Dateien (außer Präsentation und Notfall-Feibeitsblatt) baust du mit propose_feibeitsblatt (bilder, pdfs) als Material in Aufgaben eines Feibeitsblatts ein."] : [])];
}

/* get_lesson (Gymnasium, Nachtrag 45): die Feibeitsblätter der früheren Sitzungen desselben Kurses (die letzten zwölf Verknüpfungen, neueste zuerst; ohne
   Finale eines Escape-Rooms) – Claude verknüpft eines davon mit link_feibeitsblatt, wenn diese Stunde damit weiterarbeitet; ohne solche Blätter kein Abschnitt */
async function earlierSheetsSection(db, l) {
  if (!l.lesson_date) return [];
  const r = await db.prepare("SELECT s.code, s.title, p.title AS lesson_title, p.lesson_date, EXISTS (SELECT 1 FROM fb_sheets x WHERE x.lesson_id = ?3 AND x.code = s.code) AS here " +
    "FROM fb_sheets s JOIN lessons p ON p.id = s.lesson_id WHERE " + neighbourSql("p", "?1", "?2", "?6") + " AND p.id <> ?3 AND s.kind <> 'escape' AND p.cancelled = 0 AND p.lesson_date IS NOT NULL " +
    "AND (p.lesson_date < ?4 OR (p.lesson_date = ?4 AND ?5 IS NOT NULL AND p.start_time IS NOT NULL AND p.start_time < ?5)) ORDER BY p.lesson_date DESC, p.start_time DESC, s.created_at DESC LIMIT 12")
    .bind(l.subject, l.klass, l.id, l.lesson_date, l.start_time || null, courseIdOf(l)).all();
  const list = r.results || [];
  if (!list.length) return [];
  return ["", "## Feibeitsblätter früherer Sitzungen dieses Kurses (wieder brauchen: link_feibeitsblatt mit dem Code)",
    ...list.map((x) => "- „" + x.title + "“ (Code " + formatCode(x.code) + ") aus „" + x.lesson_title + "“ vom " + fmtDay(x.lesson_date) + (x.here ? " – schon mit dieser Sitzung verknüpft (die Schüler:innen sehen es als „wieder gebraucht“)" : "")),
    "Arbeitet diese Stunde mit einem davon weiter (z. B. nach einem Zwischenstopp), verknüpfe es mit link_feibeitsblatt: Die Schüler:innen öffnen es dann mit ihrer Zwischenstand-PDF und arbeiten weiter; " +
      "wer noch keinen Zwischenstand hat (z. B. gefehlt hat), öffnet es mit dem Code."];
}

/* get_lesson einer Grundschul-Sitzung: Kurs statt Klasse, Verlaufsplan statt Schulportal-Eintrag, Inhalt und Hinweis für die Eltern, die PDF-Dateien
   des Kurses für Verweise – ohne Sitzungscode, Feibeitsblätter und Vertretung, nie ein Elternlink */
const GS_AREA = { student: "für die Kinder – Eltern sehen sie nach der Stunde", teacher: "nur Lehrkraft", print: "zum Ausdrucken" };
// course = Kurs im Druck-Namen (Nachtrag 32, printCourse – alle Dateien des Abschnitts gehören zu Sitzungen desselben Kurses)
function gsFileLine(f, course) {
  if (f.cards != null) return "- file_id " + f.id + ": „" + f.name + "“ (Bildkarten – " + (cardData(f).share ? "Eltern sehen sie nach der Stunde" : "Eltern dürfen sie nicht sehen") + "; siehe „Bildkarten“) → " + pdfRef(f.id);
  const st = f.status !== "ready" ? (f.render_error ? "Druck fehlgeschlagen: " + f.render_error : "wartet auf den Druck") : f.pages ? f.pages + (f.pages === 1 ? " Seite" : " Seiten") : "fertig";
  const pr = f.area === "student" && f.print_copies != null ? "; auch auf der Druckliste: " + printNameOf(f, course) : "";
  return "- file_id " + f.id + ": „" + f.name + "“ (" + (GS_AREA[f.area] || f.area) + "; " + st + pr + ") → " + pdfRef(f.id);
}
// PDFs anderer Sitzungen des Kurses für get_lesson: die der vorigen Sitzung und alle, auf die der Verlaufsplan verweist – auch ältere als die vorige
// (Abschlussprüfung F19), mit Titel, Datum, Beginn und Anlegezeit ihrer Sitzung (refCounts)
const GS_OTHER_FILES = "SELECT f.id, f.lesson_id, f.name, f.area, f.kind, f.mime, f.pages, f.status, f.source, f.cards, f.card_pages, f.card_img_at, f.pdf_at, f.html_at, f.render_error, f.created_at, " +
  "f.print_copies, f.print_duplex, f.print_color, (f.html IS NOT NULL) AS designed, l.title AS lesson_title, l.lesson_date, l.start_time AS lesson_start, l.created_at AS lesson_created " +
  "FROM files f JOIN lessons l ON l.id = f.lesson_id WHERE l.subject='gs' AND l.klass=?1 AND f.lesson_id<>?2 AND f.kind='file' AND f.mime='application/pdf' AND f.area NOT IN ('archive','presentation') " +
  "AND (f.lesson_id=?3 OR f.id IN (SELECT value FROM json_each(?4))) ORDER BY l.lesson_date, f.created_at LIMIT 300";
const lessonOfRow = (f) => ({ lesson_date: f.lesson_date || null, start_time: f.lesson_start || null, created_at: f.lesson_created });
async function gsLessonDump(c, l) {
  const db = c.db;
  const ctx = await lessonCtx(db, l);
  const prev = await previousLesson(db, l);
  const refs = planRefs(l.portal).all.slice(0, 200);
  // Nachtrag 61: Dateien des „Ablaufs Schritt für Schritt“ (Namen und Gestaltung im Abschnitt) – in derselben Abfrage wie die Verweise
  const stepIds = l.cancelled ? [] : gsStepFileIds((gsStepsOf(l.gs_steps) || {}).steps).slice(0, 160);
  // Zwischenstopp der vorigen Sitzung (Anforderung 13): ihr Material nach dem Zwischenstopp steht in der Liste der vorigen Sitzung – oder, aus noch früheren
  // Sitzungen übernommen, über ihre Verweise in derselben Abfrage
  const ps = l.cancelled ? null : await prevStopInfo(db, l, prev, ctx.unit);
  const openRefs = ps ? planRefs(ps.open).all.slice(0, 100) : [];
  // was Eltern sehen: genau die Prüfung der Elternansicht (parentFiles) – ein Ausfall-Eintrag zeigt nie Material
  const [msgs, otherRes, pf] = await Promise.all([chatMessages(db, l.id, 40),
    prev || refs.length || stepIds.length ? db.prepare(GS_OTHER_FILES).bind(l.klass, l.id, prev ? prev.id : "", JSON.stringify([...refs, ...openRefs, ...stepIds])).all() : null,
    l.cancelled ? null : parentFiles(c, l)]);
  const own = ctx.files.filter((f) => f.kind === "file" && f.mime === "application/pdf");
  const others = (otherRes && otherRes.results) || [];
  const before = prev ? others.filter((f) => f.lesson_id === prev.id) : [];
  const refOthers = others.filter((f) => (!prev || f.lesson_id !== prev.id) && refs.includes(f.id));
  const results = msgs.filter((m) => m.mode === "claude" && m.role === "assistant");
  // Kurs im Druck-Namen (Nachtrag 32): aus dem schon geladenen Kurs (lessonCtx) – keine weitere Anweisung
  const pc = printCourse(GS_SUBJECT, l.klass, ctx.course), fileLine = (f) => gsFileLine(f, pc);
  const parentsLine = l.cancelled ? "Eltern sehen zu diesem Termin nur, dass der Unterricht nicht stattfinden konnte" + (String(l.parent_note || "").trim() ? ", und den Hinweis der Lehrkraft." : ".")
    : "Eltern sehen nach der Stunde: " + ([...pf.cards, ...pf.files].map((f) => "„" + f.name + "“").join(", ") || "noch kein Material");
  const parts = [
    "# Sitzung " + l.id + " (Grundschule)", ...(l.cancelled ? ["Ausfall-Eintrag: An diesem Termin ist der Unterricht ausgefallen. Was mit der geplanten Stunde geschehen ist, steht in get_unit; hier gibt es weder Verlaufsplan noch Material."] : []),
    gsLessonContext(ctx, { materialText: true, materialMax: 20000 }),
    "", "## Verlaufsplan (Version " + l.portal_version + (l.portal_source ? ", zuletzt von " + l.portal_source : "") + ")",
    l.portal || (l.cancelled ? "(Ausfall-Eintrag – hier wird nichts geplant)" : "(noch leer – speichere ihn mit save_verlaufsplan)"),
    // Nachtrag 61: mit dem Vermerk der Stopp-Zeile („weiter bei Bildkarte 4“) – ohne Vermerk wie bisher
    ...(hasStop(l.portal) ? ["(„" + STOP_LINE + "“ hat die Lehrkraft gesetzt: bis dorthin wurde die Stunde geschafft, alles danach ist noch offen." + (stopNoteOf(l.portal) ? " " + stopNoteText(stopNoteOf(l.portal)) : "") + ")"] : []),
    parentsLine,
    ...(ps ? stopLessonLines({ ...ps, openFiles: openFilesOf(ps, [...ctx.files, ...others]) }, { gs: true, unitId: ctx.unit ? ctx.unit.id : null, unit: ctx.unit, now: c.now }) : []),
    ...(l.cancelled ? [] : summarySection(l, ctx.course)),
    ...(l.cancelled ? [] : teacherPlanSection(l)),
    ...(l.cancelled ? [] : gsStepsSection(l, [...ctx.files, ...others])),   // Nachtrag 61: „Ablauf Schritt für Schritt“
    ...(l.cancelled ? [] : shareSection(l)),
    ...(l.cancelled ? [] : bringSection(bringRead(l.bring).items)),
    "", "## Inhalt der Unterrichtsstunde (für die Eltern)", l.parent_summary || (l.cancelled ? "(Ausfall-Eintrag – keiner)" : "(noch leer – formuliere ihn mit update_lesson und inhalt_eltern)"),
    "", "## Hinweis der Lehrkraft für die Eltern (nur lesen)", l.parent_note || "(keiner)",
  ];
  // Ausfall-Eintrag: nichts zu verweisen
  if (!l.cancelled) {
    parts.push("", "## PDF-Dateien des Kurses für Verweise ([[pdf:<file_id>]])", "Diese Sitzung:", ...(own.length ? own.map(fileLine) : ["(noch keine)"]));
    if (prev) parts.push("Vorige Sitzung „" + prev.title + "“" + (prev.lesson_date ? " (" + fmtDay(prev.lesson_date) + ")" : "") + ":", ...(before.length ? before.map(fileLine) : ["(keine)"]));
    // Verweise auf PDFs weiterer Sitzungen (z. B. aus einem früheren Zwischenstopp übernommen) – je Sitzung; Eltern sehen nur die früherer Sitzungen
    const groups = new Map();
    for (const f of refOthers) { if (!groups.has(f.lesson_id)) groups.set(f.lesson_id, []); groups.get(f.lesson_id).push(f); }
    if (groups.size) parts.push("Weitere Sitzungen, auf die der Verlaufsplan verweist:");
    for (const fs of groups.values()) {
      const f0 = fs[0], ok = refCounts(lessonOfRow(f0), l);
      parts.push("Sitzung „" + (f0.lesson_title || "") + "“ (" + (f0.lesson_date ? fmtDay(f0.lesson_date) : "ohne Termin") + ")" +
        (ok ? ":" : " – liegt nicht vor dieser Sitzung, deshalb sehen Eltern diese Dateien hier nicht:"), ...fs.map(fileLine));
    }
  }
  // Konzentrationsaufgabe (Nachtrag 27): gibt es sie schon – sonst Zweck, Aufbau und Ablage (nicht bei einem Ausfall-Eintrag)
  if (!l.cancelled) parts.push(...concSection(ctx.files, l.topic || l.title, (p) => printFileName({ ...p, course: pc }), ctx.course && ctx.course.grade));
  // Bildkarten (Nachtrag 31): je Satz auch die Druckliste; ohne Bildkarten die Regel bzw. – erzählt der Verlaufsplan eine Geschichte – die Erinnerung
  // … und Bildkarten anderer Sitzungen, auf die der Verlaufsplan verweist (Nachtrag 31b): auch auf der Druckliste dieser Sitzung (Druckangaben dieser Sitzung)
  const refSets = l.cancelled ? [] : refCardsOf(l.portal, others.filter((f) => f.cards != null && f.area === "teacher").map((f) => ({ ...f, lessonId: f.lesson_id })), l.id, cardPrintsOf(l.card_prints))
    .map(({ card, print }) => ({ name: card.name, printName: print ? printFileName({ name: card.name, ...print, course: pc }) : null }));
  parts.push(...cardsSection(ctx.files, { plan: l.portal, cancelled: !!l.cancelled, refCards: others.some((f) => f.cards != null && refs.includes(f.id)), course: pc, refSets }));
  parts.push(...(await designedSection(db, l.id, (a) => (a === "student" ? "für die Kinder" : a === "teacher" ? "nur Lehrkraft" : "zum Ausdrucken"))));
  if (results.length) parts.push("", "## Gespeicherter Stundenentwurf (save_planning_result)", results[results.length - 1].content.slice(0, 20000));
  if (l.unit_id) parts.push("", "Unterrichtseinheit: " + l.unit_id + " (Details mit get_unit; Planungsgrundlagen mit get_planning_basis)");
  // Ausfälle in der Einheit: ausgefallene Termine und ob sie überarbeitet werden muss (Einzelheiten und uid jeder Stunde in get_unit)
  const rv = ctx.unit && ctx.unit.revise, sick = reviseItems(rv, "ausfall"), free = reviseItems(rv, "free"), plans = reviseItems(rv, "plan");
  parts.push(...cancelLessonLines(sick, rv, plans.length ? null : true));
  if (free.length) parts.push("Wegen unterrichtsfreier Tage verschoben (" + free.map((x) => x.label).join("; ") + "): die Stunden sind auf die nächsten freien Termine gerückt." +
    (rv.open && !sick.length && !plans.length ? " Die Einheit muss deshalb überarbeitet werden (roter Hinweis; nur nach Rücksprache mit der Lehrkraft, siehe get_unit)." : ""));
  parts.push(...planLessonLine(plans, rv));
  if (!l.cancelled) parts.push(...freeLessonLine(l, ctx.unit, c.now));
  return parts.join("\n");
}
/* get_lesson: Ausfälle in der Einheit – je Antwort der Lehrkraft ein Satz; red = roter Hinweis (Grundschule), null = zum Überarbeiten steht etwas an anderer Stelle */
function cancelLessonLines(items, rv, red) {
  const list = cancelLessonTexts(items).map((t) => t + ".");
  if (list.length && rv.open && red !== null) list[list.length - 1] += " Die Einheit muss deshalb überarbeitet werden (" + (red ? "roter Hinweis" : "Hinweis in der Einheit") + "; nur nach Rücksprache mit der Lehrkraft, siehe get_unit).";
  return list;
}
/* get_lesson: neuer Stundenplan (Umbau 3.H4) – was mit den Stunden der Einheit geschehen ist; sonst nichts */
const planLessonLine = (plans, rv) => (!plans.length ? [] : [plans.map(planItemText).join(" ") + (!rv.open ? "" : plans.some((x) => x.pending) ? " " + planDueText(true) : " Die Einheit muss deshalb überarbeitet werden (Hinweis in der Einheit; nur nach Rücksprache mit der Lehrkraft, siehe get_unit).")]);
/* get_lesson: Sitzung (heute oder später) an einem unterrichtsfreien Tag ihrer Schule – z. B. nach „Nur speichern – Sitzungen bleiben“ (Nachtrag 24); sonst nichts */
function freeLessonLine(l, unit, now) {
  const d = l.lesson_date;
  const b = unit && d && d >= berlinToday(now) ? freeBreakOf(unit.params)(d) : null;
  return b ? ["Achtung: Am " + fmtDay(d) + " ist laut den Einstellungen der Lehrkraft unterrichtsfrei (" + b.label + ") – diese Sitzung liegt trotzdem dort (die Lehrkraft hat sie beim Eintragen nicht verschoben). " +
    "Frage sie, ob die Sitzung einen anderen Termin bekommen soll; update_lesson nimmt als datum nur einen Tag mit Unterricht an."] : [];
}

/* Abschnitt „Bildkarten“ von get_lesson (Grundschule): Zahl der Karten, Stand der Bilder, Freigabe für Eltern, Druckliste und die Erzähltexte. Ohne Bildkarten
   (Nachtrag 31): die Regel „zu jeder Geschichte im Sitzkreis Bildkarten“ bzw. – erzählt der Verlaufsplan eine Geschichte (storyInPlan) – die Erinnerung; nichts
   bei einem Ausfall-Eintrag. refCards: der Verlaufsplan verweist auf Bildkarten einer anderen Sitzung; course: Kurs im Druck-Namen (Nachtrag 32). */
const cardPrintLine = (f, course) => (f.print_copies != null ? "  Druckliste der Lehrkraft: „" + printNameOf(f, course) + "“."
  : "  Nicht auf der Druckliste der Lehrkraft (heruntergenommen oder vor dem 16.11.2026 angelegt) – nur sie nimmt die Bildkarten in der Sitzung wieder auf.");
/* refSets (Nachtrag 31b): Bildkarten anderer Sitzungen, auf die der Verlaufsplan verweist – [{name, printName}] (printName null = in dieser Sitzung abgewählt) */
const refSetLines = (refSets) => refSets.map((x) => "- „" + x.name + "“ aus einer anderen Sitzung: " + (x.printName ? "auch auf der Druckliste dieser Sitzung als „" + x.printName + "“."
  : "die Lehrkraft hat sie für diese Sitzung von der Druckliste genommen."));
export function cardsSection(files, { plan = "", cancelled = false, refCards = false, course = "", refSets = [] } = {}) {
  const sets = files.filter((f) => f.cards != null && f.area !== "archive");
  if (!sets.length) {
    if (cancelled) return [];
    const story = refCards ? null : storyInPlan(plan);
    if (refCards && refSets.length) return ["", "## Bildkarten", "Diese Sitzung hat keine eigenen Bildkarten; der Verlaufsplan verweist auf Bildkarten anderer Sitzungen:", ...refSetLines(refSets)];
    return ["", "## Bildkarten", refCards ? "Diese Sitzung hat keine eigenen Bildkarten; der Verlaufsplan verweist auf Bildkarten einer anderen Sitzung (sie stehen auch auf der Druckliste dieser Sitzung)."
      : story ? "Achtung:" + cardsMissingText(story)
        : "Noch keine. Wird in dieser Stunde im Sitzkreis eine Geschichte erzählt oder vorgelesen, gehören immer Bildkarten dazu – gestalte sie mit add_picture_cards; " +
          "neue Bildkarten stehen von selbst auf der Druckliste der Lehrkraft (" + CARD_PRINT_TEXT + ")."];
  }
  const out = ["", "## Bildkarten (eine Seite = eine Karte; Erzähltexte ändern mit set_picture_card_texts, die Gestaltung deiner eigenen Karten mit add_picture_cards und file_id – hochgeladene Karten lassen sich nicht neu gestalten)"];
  for (const f of sets) {
    // neu gestaltet, aber noch nicht gedruckt: Bilder und Seitenzahl gehören zur alten Gestaltung – Eltern sehen die Karten erst mit den neuen Bildern (F00)
    const redesign = !!f.designed && f.status === "ready" && f.html_at != null && (f.pdf_at == null || f.html_at > f.pdf_at);
    const d = cardData(f), current = !redesign && f.card_img_at != null && f.card_img_at === cardVersion(f) && (f.card_pages || 0) > 0;
    const n = current ? f.card_pages : f.status === "ready" && !redesign ? f.pages : null;
    const state = f.designed && (f.status !== "ready" || redesign) ? (f.render_error ? "Druck fehlgeschlagen: " + f.render_error : redesign ? "neue Gestaltung wartet auf den Druck – bis die neuen Bilder erstellt sind, sehen Eltern die Karten nicht" : "wartet auf den Druck")
      : current ? "Bilder bereit" : "Bilder werden erstellt, sobald die Lehrkraft Unterricks öffnet";
    out.push("- file_id " + f.id + ": „" + f.name + "“ (" + (f.designed ? "von dir gestaltet" : "von der Lehrkraft hochgeladen – die Bilder kannst du nicht sehen, die Gestaltung nicht ersetzen") + "; " + (n ? n + (n === 1 ? " Karte" : " Karten") + ", " : "") + state +
      "; Eltern sehen sie: " + (d.share ? "ja" : "nein") + ") → " + pdfRef(f.id));
    out.push(cardPrintLine(f, course));
    if (n && d.texts.length !== n) out.push("  Achtung: " + n + (n === 1 ? " Karte" : " Karten") + ", aber " + d.texts.length + " Erzähltext" + (d.texts.length === 1 ? "" : "e") + ".");
    out.push(...(d.texts.length ? d.texts.map((t, i) => "  " + (i + 1) + ". " + (t || "(kein Erzähltext)")) : ["  (noch keine Erzähltexte)"]));
  }
  if (refSets.length) out.push("Dazu verweist der Verlaufsplan auf Bildkarten anderer Sitzungen:", ...refSetLines(refSets));
  return out;
}

/* Filter der Listen: fach (auch „gs“ = alle Kurse der Grundschule), klasse (Gymnasium), kurs (ein Grundschulkurs), schuljahr (das der Klasse bzw. des Kurses, Umbau 3.H2) – ohne Angabe
   alles, auch aus früheren Schuljahren. YEAR_COL nennt es je Zeile */
const YEAR_COL = "(SELECT school_year FROM courses WHERE courses.id=course_id) AS school_year";
function listFilter(a) {
  const where = [], args = [];
  if (a.fach) { args.push(a.fach); where.push("subject=?" + args.length); }
  if (a.klasse) { args.push(a.klasse); where.push("klass=?" + args.length); }
  if (a.kurs) { args.push(a.kurs); where.push("subject='gs' AND klass=?" + args.length); }
  if (a.schuljahr) { args.push(a.schuljahr); where.push("course_id IN (SELECT id FROM courses WHERE school_year=?" + args.length + ")"); }
  return { where: where.length ? " WHERE " + where.join(" AND ") : "", args };
}
/* Stand der Sitzung einer Stunde (get_unit, Grundschule) – „nicht weglassen“ genau dann, wenn save_unit_plan die Stunde nicht wegfallen ließe (F21) */
function gsLessonState(l) {
  const has = [l.hasPlan ? "Verlaufsplan" : null, l.pdfs ? l.pdfs + (l.pdfs === 1 ? " PDF" : " PDFs") : null, l.cards ? "Bildkarten" : null].filter(Boolean);
  return has.length ? " – schon geplant: " + has.join(", ") + "; nicht weglassen" : l.hasContent ? " – hat schon Inhalte (z. B. Ideen, Hinweis oder Inhalt für die Eltern, Elternlink, Material, Planungsverlauf); nicht weglassen" : " – noch leer";
}
/* Unterrichtsfreie Tage der Schule (Einstellungen, Nachtrag 24) im Zeitraum der Einheit und bis acht Wochen danach (für extend_unit) – aus
   params.schoolBreaks (unitFull); ohne solche Tage kein Abschnitt (get_unit bleibt wie bisher) */
export function freeDaysLines(u, now = Date.now()) {
  const p = normalizeParams(u.params), end = endOf(p), until = end ? addDays(end, 56) : null;
  const list = (p.schoolBreaks || []).filter((b) => (!p.start || b.to >= p.start) && (!until || b.from <= until));
  if (!list.length || !p.start || !end) return [];
  // Stunden (heute oder später), die trotzdem an einem dieser Tage liegen – die Lehrkraft hat sie beim Eintragen dort gelassen („Nur speichern“)
  const onFree = freeBreakOf(u.params), today = berlinToday(now);
  const kept = (u.rows || []).map((r, i) => ({ r, i, b: r && r.date && r.date >= today ? onFree(r.date) : null })).filter((x) => x.b);
  return ["", "## Unterrichtsfreie Tage (" + FREE_DAY_SCOPES[schoolOf(u.subject)] + ") – aus den Einstellungen der Lehrkraft",
    ...list.map((b) => "- " + b.label + ": " + freeRangeText(b) + (b.from > end ? " (nach dem Ende der Einheit)" : "")),
    "An diesen Tagen gibt es keine Termine: Die verfügbaren Termine, freie Termine und extend_unit lassen sie schon aus. Ändern kann sie nur die Lehrkraft in den Einstellungen.",
    ...(kept.length ? ["Trotzdem an einem dieser Tage (die Lehrkraft hat die Sitzungen beim Eintragen dort gelassen): " + kept.map((x) => "Stunde " + (x.i + 1) + " „" + x.r.stundenfrage + "“ am " +
      fmtDay(x.r.date) + " (" + x.b.label + ")").join("; ") + ". Frage die Lehrkraft, ob sie einen anderen Termin bekommen sollen – verschiebe sie nur mit ihrer Zustimmung."] : [])];
}
/* Verschiebungen wegen unterrichtsfreier Tage (units.revise, Einträge kind "free") – beide Schulformen */
const freeShiftLines = (items) => items.map((x) => "- " + x.label + " (" + freeRangeText({ from: x.from || x.date, to: x.to || x.date }) + "): „" + x.title + "“ und alle folgenden Stunden sind auf die nächsten freien Termine gerückt" +
  (x.lengths && x.lengths.length ? "; geänderte Länge: " + x.lengths.map((g) => "Stunde " + g.n + " (" + g.from + " → " + g.to + " Min.)").join(", ") : "") + ".");
/* Ausfälle (Einträge ohne kind) – beide Schulformen: je ausgefallener Stunde, was mit ihr geschehen ist (cancelUnitText) */
const cancelLines = (items) => (!items.length ? [] : ["", "## Ausfälle", ...items.map((x) => "- " + fmtDay(x.date) + (x.time ? " " + x.time : "") + ": " + cancelUnitText(x) +
  (x.lengths && x.lengths.length ? "; geänderte Länge: " + x.lengths.map((g) => "Stunde " + g.n + " (" + g.from + " → " + g.to + " Min.)").join(", ") : "") + ".")]);
/* … und die Stunden, die danach ohne Termin bleiben sollen */
const keptLines = (u) => { const list = keptOf(u.rows, u.revise); return list.length ? [keptAsk(list, true)] : []; };
/* Neuer Stundenplan (Einträge kind "plan", Umbau 3.H4) – beide Schulformen: was geschehen ist und was Claude tun soll, solange der Hinweis offen ist */
const planLines = (items, open, gs = false) => (!items.length ? [] : ["", "## Neuer Stundenplan", ...items.map((x) => "- " + planItemText(x) + (x.lengths && x.lengths.length ? " Geänderte Länge: " + x.lengths.map((g) => "Stunde " + g.n + " (" + g.from + " → " + g.to + " Min.)").join(", ") + "." : "")),
  ...(!open ? [] : items.some((x) => x.pending) ? [planDueText(true)] : ["Unterricks hat die Stunden schon nach ihrer Nummer auf die neuen Termine verteilt. " + planCheckText(true, gs)])]);
const HINT_STAYS = "Der Hinweis in der Einheit bleibt: Ihre Sitzungen liegen noch auf den alten Terminen. Bitte die Lehrkraft, in der Einheit „Sitzungen jetzt verschieben“ zu wählen.";
// … solange die Sitzungen noch nicht verschoben sind, steht statt der Anleitung zum Überarbeiten nur das
const MOVE_FIRST = "zuerst wählt die Lehrkraft in der Einheit „Sitzungen jetzt verschieben“ (siehe „Neuer Stundenplan“); speichere vorher nichts und rufe get_unit danach noch einmal auf";
const REVISED = "ist die Überarbeitung mit ihr abgestimmt, setze in update_unit_row ueberarbeitet: true (mit unit_id und base_version; ohne stunden, wenn keine Stunde zu ändern ist) – dann verschwindet der Hinweis";
/* get_unit einer Grundschul-Einheit: Kurs im Kopf, ohne Klausur, jede Stunde mit uid und Sitzung (bzw. „[ohne Termin]“) */
function gsUnitText(u, now = Date.now()) {
  const g = (u.course && u.course.gs) || null, n = u.course && Number.isInteger(u.course.classSize) ? u.course.classSize : null;
  const byRow = new Map(u.lessons.map((l) => [l.row, l]));
  const slots = lessonSlots(u.slots);
  const lines = ["# Unterrichtseinheit " + u.id + " (Grundschule: " + (g ? g.label + " – " + g.gradeText : "Kurs " + u.klass) + (n ? ", " + n + " Kinder" : "") + ", Status: " + u.status + ", Version " + u.version + ")",
    "Titel: " + (u.title || "(offen)"), ...(n ? ["Schülerzahl laut Kurseinstellungen: " + n] : []), ...(g && g.description ? ["Ziel des Kurses: " + g.description] : []),
    paramsText(u.params, { exam: false }), "Verfügbare Sitzungen: " + slots.length, ...slots.map((x, i) => "  " + (i + 1) + ". " + fmtDay(x.date) + (x.time ? " " + x.time : "") + " (" + x.minutes + " min)"),
    "", "## Plan", JSON.stringify(u.plan, null, 1), "", "## Ablauf (Zeilen; uid = Kennung der Stunde)",
    ...u.rows.map((r) => { const l = byRow.get(r.uid);
      return rowNumber(u.rows, r) + ". [uid " + r.uid + "] " + (r.date ? fmtDay(r.date) + (r.time ? " " + r.time : "") : "[ohne Termin]") + (r.minutes ? " (" + r.minutes + " min)" : "") + ": " + r.stundenfrage +
        (r.schritt != null ? " [Lernschritt " + (r.schritt + 1) + "]" : "") + (l ? " (Sitzung " + l.id + gsLessonState(l) + ")" : "") + (r.ablauf.length ? "\n   - " + r.ablauf.join("\n   - ") : ""); }),
    "", "## Sitzungen", ...(u.lessons.length ? u.lessons.map((l) => "- " + l.id + " " + (l.date ? fmtDay(l.date) : "[ohne Termin]") + ": " + l.title + (l.cancelled ? " (ausgefallen – Ausfall-Eintrag für die Eltern)" : "")) : ["(noch keine)"])];
  lines.push(...freeDaysLines(u, now));
  // Ausfälle: ausgefallene Termine, Stunden ohne Termin, freie Termine bis zum Ende, ob die Einheit überarbeitet werden muss
  const rv = u.revise || null, items = reviseItems(rv), sick = reviseItems(rv, "ausfall"), free = reviseItems(rv, "free"), plans = reviseItems(rv, "plan");
  lines.push(...cancelLines(sick));
  if (free.length) lines.push("", "## Verschoben wegen unterrichtsfreier Tage", ...freeShiftLines(free));
  lines.push(...planLines(plans, rv && rv.open, true));
  const undated = u.rows.map((r, i) => ({ r, i })).filter((x) => !x.r.date);
  if (items.length || undated.length) {
    const free = freeSlots(u.params, u.rows, now);
    lines.push("", "Stunden ohne Termin: " + (undated.length ? undated.map((x) => "Stunde " + (x.i + 1) + " „" + x.r.stundenfrage + "“ [uid " + x.r.uid + "]").join("; ") : "keine"), ...keptLines(u),
      "Noch freie Termine bis zum Ende der Einheit: " + (free.length ? free.map((x) => fmtDay(x.date) + (x.time ? " " + x.time : "") + " (" + x.minutes + " min)").join("; ") : "keine"),
      "Muss überarbeitet werden: " + (rv && rv.open && plans.some((x) => x.pending) ? "ja (roter Hinweis in der Einheit) – " + MOVE_FIRST + "." : rv && rv.open ? "ja (roter Hinweis in der Einheit – überarbeite sie nur nach Rücksprache mit der Lehrkraft; save_unit_plan mit der uid jeder Stunde, die bleibt – fällt keine weg und kommt keine dazu, genügt update_unit_row; " + REVISED + ")" : "nein"));
  }
  return lines.join("\n");
}

const NO_MATERIAL = "Diese Sitzung ist ein Ausfall-Eintrag (Unterricht ausgefallen) – dafür gibt es kein Material. Gibt es die geplante Stunde noch, hat sie eine eigene Sitzung (siehe get_unit).";
const NO_PLANNING = "Diese Sitzung ist ein Ausfall-Eintrag (Unterricht ausgefallen) – hier wird nichts geplant. Gibt es die geplante Stunde noch, hat sie eine eigene Sitzung (siehe get_unit).";
const NO_UPDATE = "Diese Sitzung ist ein Ausfall-Eintrag (Unterricht ausgefallen) – daran ändert nur die Lehrkraft ihren Hinweis für die Eltern, hier wird nichts geplant. " +
  "Gibt es die geplante Stunde noch, hat sie eine eigene Sitzung (siehe get_unit); dort trägst du z. B. den Inhalt für die Eltern ein.";
// Grundschule: Textmaterial sehen weder Kinder noch Eltern, und der Verlaufsplan kann nicht darauf verweisen (Abschlussprüfung F24)
const NO_GS_TEXT = "In der Grundschule gibt es kein Textmaterial: Es erschiene weder bei den Kindern noch bei den Eltern und ließe sich im Verlaufsplan nicht verweisen. " +
  "Gestalte das Material als HTML-Seite und lege es mit add_material_pdf ab – Unterricks speichert es auch, wenn der Drucker gerade ausgelastet ist, und druckt es dann automatisch nach. " +
  "Nur als Rückfall für eine Vorlage zum Ausdrucken: add_print_material.";
// Verweise im Verlaufsplan, die keine sind (z. B. der Platzhalter „[[pdf:<file_id>]]“ aus dem Beispiel oder eine file_id in Großbuchstaben): erscheinen nur als Text (F20)
// gültige Verweise (genau wie planRefs) zuerst heraus; was dann noch mit „[[pdf:“ beginnt, ist ungültig – bis „]]“ oder, wenn die Klammer nicht
// geschlossen ist (z. B. „[[pdf:<file_id>]“), bis zum nächsten „[[“ bzw. Zeilenende
function invalidPlanRefs(text) {
  const out = [];
  const rest = String(text == null ? "" : text).replace(PLAN_REF_RE, " ");
  for (const m of rest.matchAll(/\[\[\s*pdf\s*:(?:(?!\]\]|\[\[)[^\n])*(?:\]\])?/gi)) {
    const s = m[0].trim(), x = s.length > 60 ? s.slice(0, 57) + "…" : s;
    if (!out.includes(x) && out.length < 20) out.push(x);
  }
  return out;
}
/* Rückmeldung von update_lesson zur Zusammenfassung (Nachtrag 21): kurz, mit der Kopfzeile, die Unterricks darüber setzt, und Hinweisen zur Form */
async function summaryNote(c, l) {
  const t = String(l.teacher_summary || "").trim();
  if (!t) return TEACHER_SUMMARY_TITLE + " gelöscht.";
  let course = null;
  if (l.subject === GS_SUBJECT) { try { course = gsCourseOut(await getGsCourse(c.db, l.klass)); } catch {} }
  const words = t.split(/\s+/).filter(Boolean).length;
  const out = [TEACHER_SUMMARY_TITLE + " gespeichert (" + words + (words === 1 ? " Wort" : " Wörter") + ", beginnt mit „" + (t.length > 80 ? t.slice(0, 77).trimEnd() + " …" : t) + "“). " +
    "Unterricks setzt darüber automatisch: „" + summaryHead({ subject: l.subject, klass: l.klass, date: l.lesson_date, startTime: l.start_time }, course) + "“."];
  if (/(\*\*|~~|__|`|\[\[pdf:)|^\s*(#{1,6}\s|[-*•]\s|\d+[.)]\s|\|)/m.test(t)) out.push("Achtung: Die Zusammenfassung erscheint als schlichter Text – schreibe sie ohne Markdown, Schulportal-Zeichen, Verweise [[pdf:…]], Aufzählungszeichen und Tabellen.");
  if (words > 400) out.push("Sie ist länger als vorgesehen (etwa 120 bis 300 Wörter) – kürze sie, wenn möglich.");
  return out.join(" ");
}
/* Erinnerung in der Antwort von save_schulportal_entry und save_verlaufsplan (Nachtrag 21): Fehlt die Zusammenfassung oder beschreibt sie eine frühere
   Planung, sagt die Antwort es genau in dem Moment, in dem Claude die freigegebene Planung ablegt – stimmt sie (gleicher Fingerabdruck), bleibt die
   Antwort wie bisher. Nicht während einer Selbstlern-Phase bzw. bestätigten Vertretung (die Zusammenfassung beschreibt dann die ursprüngliche Planung). */
async function summaryReminder(db, l, planText) {
  const t = String(l.teacher_summary || "").trim();
  if (t && !summaryOutdated(t, l.teacher_summary_plan, planText)) return "";
  if (l.subject !== GS_SUBJECT) { const s = await getSubstitute(db, l.id); if (s && isAbsent(s.status)) return ""; }
  return t ? " Die „" + TEACHER_SUMMARY_TITLE + "“ beschreibt noch die vorige Planung – passe sie zum Schluss mit update_lesson (zusammenfassung_lehrkraft) an."
    : " Schreibe zum Schluss auch die „" + TEACHER_SUMMARY_TITLE + "“ mit update_lesson (zusammenfassung_lehrkraft) – sie fehlt in dieser Sitzung noch.";
}
/* Erinnerung an das Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3) in der Antwort von save_schulportal_entry: fehlt es bzw. passt es nicht mehr – nicht während
   einer Selbstlern-Phase bzw. bestätigten Vertretung (nur dann eine Abfrage mehr) */
async function knowledgeReminderFor(db, l, planText) {
  if (!knowledgeReminder(l, planText)) return "";
  const s = await getSubstitute(db, l.id);
  return knowledgeReminder(l, planText, !!s && isAbsent(s.status));
}
const yearPart = (x) => (x.schuljahr ? ", Schuljahr " + x.schuljahr : "");
async function callTool(c, name, a) {
  a = a && typeof a === "object" ? a : {};
  switch (name) {
    case "list_lessons": {
      const { where, args } = listFilter(a);
      const r = await c.db.prepare("SELECT id, subject, klass, title, topic, lesson_date, duration_min, updated_at, cancelled, " + YEAR_COL + " FROM lessons" + where + " ORDER BY updated_at DESC LIMIT 100").bind(...args).all();
      const list = r.results || [], gs = list.some((x) => x.subject === GS_SUBJECT) ? await gsCourseMap(c.db) : null;
      const rows = list.map((x) => {
        if (x.subject !== GS_SUBJECT) return { id: x.id, fach: subjectName(x.subject), klasse: x.klass, jahrgang: gradeInfo(x.klass).text, schuljahr: x.school_year || null, titel: x.title, thema: x.topic, datum: x.lesson_date, dauer_minuten: x.duration_min };
        const k = gs.get(x.klass);
        return { id: x.id, fach: "Grundschule", klasse: k ? k.short : x.klass, kurs: x.klass, jahrgang: k ? k.gradeText : "", schuljahr: x.school_year || null, titel: x.title, thema: x.topic, datum: x.lesson_date, dauer_minuten: x.duration_min, ausgefallen: !!x.cancelled };
      });
      return toolText(rows.length ? rows.map((x) => "- " + x.id + ": " + x.titel + " (" + (x.kurs ? "Grundschule: " + x.klasse : x.fach + ", " + x.klasse) + yearPart(x) + (x.datum ? ", " + x.datum : "") + ")" + (x.ausgefallen ? " (ausgefallen)" : "")).join("\n") : "Keine Sitzungen gefunden.", { lessons: rows });
    }
    case "list_gs_courses": {
      const r = await gsCoursesWith(c.db).all();
      const rows = (r.results || []).map((x) => {
        const k = gsCourseOut(x), s = gsSettings(x, c.now) || { weekdays: [], classSize: null };
        const when = s.weekdays.map((w) => (WEEKDAYS.find((d) => d.d === w.day) || { n: "?" }).n.slice(0, 2) + (w.time ? " " + w.time : "") + " (" + w.minutes + " Min." + (w.week ? ", " + WEEK_TEXT[w.week] : "") + ")");
        return { kurs: k.id, bezeichnung: k.label, kurz: k.short, jahrgang: k.grade, klassen: k.classes.map((y) => k.grade + y), fach: k.subjectName, religion: k.religion, schuljahr: k.schoolYear,
          termine: when, kinder: s.classSize, ziel: k.description || null };
      });
      return toolText(rows.length ? rows.map((x) => "- " + x.kurs + ": " + x.bezeichnung + (x.schuljahr ? ", Schuljahr " + x.schuljahr : "") + "; " + (x.termine.length ? x.termine.join(", ") : "kein Stundenplan eingetragen") +
        (x.kinder ? "; " + x.kinder + " Kinder" : "") + (x.ziel ? " – Ziel: " + x.ziel.replace(/\s*\n\s*/g, " ") : "")).join("\n") : "Es gibt noch keine Grundschulkurse.", { courses: rows });
    }
    case "get_lesson": {
      const l = await getLesson(c.db, a.lesson_id);
      if (l.subject === GS_SUBJECT) return toolText(await gsLessonDump(c, l));
      return toolText(await lessonDump(c.db, l, c.now));
    }
    case "list_units": {
      const { where, args } = listFilter(a);
      const r = await c.db.prepare("SELECT id, subject, klass, title, status, rows, " + YEAR_COL + " FROM units" + where + " ORDER BY updated_at DESC LIMIT 100").bind(...args).all();
      const list = r.results || [], gs = list.some((x) => x.subject === GS_SUBJECT) ? await gsCourseMap(c.db) : null;
      const rows = list.map((x) => (x.subject !== GS_SUBJECT ? { id: x.id, fach: subjectName(x.subject), klasse: classShort(x.klass), schuljahr: x.school_year || null, titel: x.title, status: x.status, stunden: JSON.parse(x.rows || "[]").length }
        : { id: x.id, fach: "Grundschule", klasse: gs.get(x.klass) ? gs.get(x.klass).short : x.klass, kurs: x.klass, schuljahr: x.school_year || null, titel: x.title, status: x.status, stunden: JSON.parse(x.rows || "[]").length }));
      // Grundschule wie in list_lessons: „(Grundschule: Religion 2ab, …)“
      return toolText(rows.length ? rows.map((x) => "- " + x.id + ": " + (x.titel || "(ohne Titel)") + " (" + (x.kurs ? "Grundschule: " + x.klasse : x.fach + ", " + x.klasse) + yearPart(x) + ", " + x.status + ", " + x.stunden + " Stunden)").join("\n") : "Keine Einheiten gefunden.", { units: rows });
    }
    case "get_unit": {
      const u = await unitFull(c.db, await getUnit(c.db, a.unit_id));
      const shareL = await shareUnitLines(c.db, u);   // Absätze für die Weitergabe (Nachtrag 39)
      if (u.subject === GS_SUBJECT) return toolText([gsUnitText(u, c.now), ...shareL].join("\n"));
      const lines = ["# Unterrichtseinheit " + u.id + " (" + subjectName(u.subject) + ", " + classShort(u.klass) + " – " + gradeInfo(u.klass).text + ", Status: " + u.status + ", Version " + u.version + ")",
        "Titel: " + (u.title || "(offen)"), ...(u.course && Number.isInteger(u.course.classSize) ? ["Schülerzahl laut Kurseinstellungen: " + u.course.classSize] : []), paramsText(u.params), "Verfügbare Sitzungen: " + lessonSlots(u.slots).length, ...lessonSlots(u.slots).map((x, i) => "  " + (i + 1) + ". " + fmtDay(x.date) + " (" + x.minutes + " min)"),
        // Jahrgänge 5–10 (Nachtrag 56): welche Planungsgrundlagen dort gelten – in der Oberstufe bleibt get_unit, wie es war
        ...(isSek1Class(u.klass) ? ["Planungsgrundlagen (Schulcurriculum und Kerncurriculum Sekundarstufe I) liefert get_planning_basis mit der unit_id."] : []),
        await areasText(c.db, u),
        "", "## Plan", JSON.stringify(u.plan, null, 1), "", "## Ablauf (Zeilen)", ...u.rows.map((r) => rowNumber(u.rows, r) + ". " + (r.date ? fmtDay(r.date) : "[ohne Termin]") + ": " + r.stundenfrage + (r.schritt != null ? " [Lernschritt " + (r.schritt + 1) + "]" : "") + "\n   " + rowCompetence(r.kompetenz) + "\n   - " + r.ablauf.join("\n   - ")),
        // ohne Termin z. B. nach einem Ausfall oder dem Verschieben wegen unterrichtsfreier Tage (Nachtrag 24)
        "", "## Sitzungen", ...(u.lessons.length ? u.lessons.map((l) => "- " + l.id + " " + (l.date ? fmtDay(l.date) : "[ohne Termin]") + ": " + l.title) : ["(noch keine)"]),
        ...freeDaysLines(u, c.now)];
      // nach Ausfällen, unterrichtsfreien Tagen oder einem neuen Stundenplan (units.revise): was passiert ist, Stunden ohne Termin, freie Termine
      const rv = u.revise || null, out = reviseItems(rv, "ausfall"), moved = reviseItems(rv, "free"), plans = reviseItems(rv, "plan");
      if (out.length || moved.length || plans.length || keptOf(u.rows, rv).length) {
        const undated = u.rows.map((r, i) => ({ r, i })).filter((x) => !x.r.date), free = freeSlots(u.params, u.rows, c.now);
        lines.push(...cancelLines(out), ...(moved.length ? ["", "## Verschoben wegen unterrichtsfreier Tage", ...freeShiftLines(moved)] : []), ...planLines(plans, rv.open),
          "Stunden ohne Termin: " + (undated.length ? undated.map((x) => "Stunde " + (x.i + 1) + " „" + x.r.stundenfrage + "“").join("; ") : "keine"), ...keptLines(u),
          "Noch freie Termine bis zum Ende der Einheit: " + (free.length ? free.map((x) => fmtDay(x.date) + (x.time ? " " + x.time : "") + " (" + x.minutes + " min)").join("; ") : "keine"),
          // Gymnasium: save_unit_plan ordnet nach Position den Sitzungen zu – Inhalte deshalb mit update_unit_row (wie im Prompt „Einheit mit Claude überarbeiten“)
          "Muss überarbeitet werden: " + (rv.open && plans.some((x) => x.pending) ? "ja (Hinweis in der Einheit) – " + MOVE_FIRST + "." : rv.open ? "ja (Hinweis in der Einheit – überarbeite sie nur nach Rücksprache mit der Lehrkraft; Inhalte und Stundenfragen mit update_unit_row und der Nummer nr jeder Stunde, " +
            "verlängern nur nach Zustimmung mit extend_unit; save_unit_plan ordnet am Gymnasium die Stunden nach ihrer Position den Sitzungen zu – Anzahl und Reihenfolge der Stunden mit Sitzung beibehalten; " + REVISED + ")" : "nein"));
      }
      return toolText([...lines, ...shareL].join("\n"));
    }
    case "get_planning_basis": {
      let subject, klass;
      if (a.unit_id) { const u = await getUnit(c.db, a.unit_id); subject = u.subject; klass = u.klass; }
      else if (a.lesson_id) { const l = await getLesson(c.db, a.lesson_id); subject = l.subject; klass = l.klass; }
      else return toolError("Bitte unit_id oder lesson_id angeben.");
      // unterrichtsfreie Tage (Nachtrag 24): ein kurzer Satz, nur wenn die Schule heute oder später welche hat (sonst bleibt die Antwort wie bisher)
      const freeNote = schoolBreaks((await loadCalendar(c.db)).freeDays, schoolOf(subject), { from: berlinToday(c.now) }).length
        ? "Unterrichtsfreie Tage: Die Lehrkraft hat in den Einstellungen unterrichtsfreie Tage für " + (subject === GS_SUBJECT ? "die Grundschule" : "das Gymnasium") +
          " eingetragen. An ihnen gibt es keine Termine – Unterricks lässt sie bei allen Terminen schon aus (die Tage im Zeitraum einer Einheit nennt get_unit)." : "";
      if (subject === GS_SUBJECT) {   // Grundschulkurs: Curriculum des Jahrgangs (Religion) bzw. die Grundlagen des Kurses
        const course = gsCourseOut(await getGsCourse(c.db, klass));
        const b = await planningBasisGs(c.db, course, a.max_zeichen || 180000);
        const head = ["# Planungsgrundlagen für " + course.label + " (Grundschule)", "Lerngruppe: " + course.gradeText,
          course.description ? "## Ziel des Kurses\n" + course.description : "",
          b.missing.length ? "## Fehlende Planungsgrundlagen\n- " + b.missing.join("\n- ") : "", basisCutNote(b), freeNote].filter(Boolean);
        return toolText(head.join("\n\n") + "\n\n" + (b.text || "(Es sind noch keine passenden Dokumente hochgeladen.)"));
      }
      const b = await planningBasis(c.db, subject, klass, a.max_zeichen || 180000);
      const head = ["# Planungsgrundlagen für " + subjectName(subject) + ", " + classShort(klass) + " – " + gradeInfo(klass).text,
        b.rules ? "## Planungsregeln der Lehrkraft\n" + b.rules : "", b.gradeNote ? "Hinweis zum Jahrgang: " + b.gradeNote : "",
        b.missing.length ? "## Fehlende Planungsgrundlagen\n- " + b.missing.join("\n- ") : "", competenceSection(b, klass), basisCutNote(b), freeNote].filter(Boolean);
      return toolText(head.join("\n\n") + "\n\n" + (b.text || "(Es sind noch keine passenden Dokumente hochgeladen.)"));
    }
    case "save_kompetenzbereiche": {
      let subject, klass;
      if (a.unit_id) { const u = await getUnit(c.db, a.unit_id); subject = u.subject; klass = u.klass; }
      else if (a.lesson_id) { const l = await getLesson(c.db, a.lesson_id); subject = l.subject; klass = l.klass; }
      else return toolError("Bitte unit_id oder lesson_id angeben.");
      if (subject === GS_SUBJECT) return toolError("In der Grundschule gibt es keine Kompetenzbereiche – es wurde nichts gespeichert.");
      if (a.stufe !== undefined && !LEVELS.includes(a.stufe)) return toolError("stufe ist \"sek1\" (Jahrgänge 5–10) oder \"ob\" (E- und Q-Phase). Es wurde nichts gespeichert.");
      const level = a.stufe || levelOfClass(klass);
      let r;
      try { r = await saveCompetences(c.db, subject, level, a.bereiche, "claude", c.now); }
      catch (e) { if (e instanceof HttpError) return toolError(e.message + " Es wurde nichts gespeichert."); throw e; }
      return toolText("Kompetenzbereiche für " + subjectName(subject) + ", " + LEVEL_TITLE[level] + (r.changed ? " gespeichert: " : " unverändert: ") + quoted(r.names) + ". " +
        (!r.changed ? "Die Liste war schon so – nichts geändert." : r.before ? "Vorher: " + quoted(r.before) + " (in Unterricks als vorige Liste zurückholbar)." : "Vorher gab es keine Liste."),
        { stufe: level, bereiche: r.names, vorher: r.before });
    }
    case "save_unit_plan": {
      const u = await getUnit(c.db, a.unit_id);
      try {
        const r = await applyPlan(c.db, u, a.plan, a.stunden, Number.isInteger(a.base_version) ? a.base_version : null, "claude", c.now);
        const note = await competenceNote(c.db, u.id, { sent: Array.isArray(a.stunden) && a.stunden.some((x) => x && x.kompetenz !== undefined) });
        if (!r.uid) return toolText("Plan gespeichert (Version " + r.version + ", " + a.stunden.length + " Stunden)." + (r.reviseClosed ? " Der Hinweis zum Überarbeiten in der Einheit ist entfernt." : r.pending ? " " + HINT_STAYS : "") +
          " Die Lehrkraft prüft ihn in der Plattform und legt dort die Sitzungen an." + note, { version: r.version });
        // mit uid (Überarbeitung): Stunden samt Sitzungen bleiben; in der Grundschule verteilt die Plattform die Termine neu
        const when = (m) => (m.to ? fmtDay(m.to) + (m.time ? " " + m.time : "") : "ohne Termin");
        const t = ["Plan gespeichert (Version " + r.version + ", " + a.stunden.length + " Stunden; Stunden mit uid behalten ihre Sitzung)."];
        if (u.subject === GS_SUBJECT) t.push("Termine neu verteilt: " + (r.moves.length ? r.moves.map((m) => "Stunde " + m.n + " „" + m.title + "“ → " + when(m)).join("; ") : "keine Änderung") + ".",
          "Ohne Termin: " + (r.undated.length ? r.undated.map((x) => "Stunde " + x.n + " „" + x.title + "“").join("; ") : "keine") + ".");
        if (r.deleted) t.push(r.deleted === 1 ? "Eine leere Sitzung einer weggefallenen Stunde wurde gelöscht." : r.deleted + " leere Sitzungen weggefallener Stunden wurden gelöscht.");
        if (r.reviseClosed) t.push("Der rote Hinweis in der Einheit ist entfernt."); else if (r.pending) t.push(HINT_STAYS);
        t.push("Für neue Stunden legt die Lehrkraft die Sitzungen in der Plattform an.");
        return toolText(t.join(" ") + note, { version: r.version, moves: r.moves, undated: r.undated.map((x) => x.uid), deleted: r.deleted });
      } catch (e) {
        if (e instanceof HttpError && e.code === "unit_conflict") return toolError("Die Einheit wurde inzwischen geändert (Version " + e.extra.version + "). Bitte get_unit erneut aufrufen.");
        if (e instanceof HttpError && (e.code === "rows_with_lessons" || e.code === "uid_required")) return toolError(e.message);
        if (e instanceof HttpError && e.competence) return toolError(e.message + " Es wurde nichts gespeichert.");
        throw e;
      }
    }
    case "update_unit_row": {
      // mehrere Stunden in einer versionsgeprüften Speicherung (Inhalte rücken nach einem Zwischenstopp nach); ueberarbeitet (Umbau 3.H4) schließt den Hinweis und genügt allein
      const done = a.ueberarbeitet === true, only = done && a.stunden === undefined ? "ueberarbeitet" : "stunden";
      if (a.stunden !== undefined || done) {
        if (!a.unit_id) return toolError(only + " geht nur mit unit_id (aus get_unit).");
        if (a.lesson_id || a.uid || a.stundenfrage !== undefined || a.ablauf !== undefined || a.kompetenz !== undefined) return toolError("Mit " + only + " bitte weder lesson_id noch uid, stundenfrage, ablauf oder kompetenz angeben – jede Stunde steht mit ihren Angaben in stunden.");
        const u0 = await getUnit(c.db, a.unit_id), gsU = u0.subject === GS_SUBJECT, list = a.stunden === undefined ? [] : a.stunden;
        try {
          const r = await updateRows(c.db, u0.id, list, Number.isInteger(a.base_version) ? a.base_version : null, "claude", c.now, { done });
          const hint = r.reviseClosed ? "Der Hinweis zum Überarbeiten in der Einheit ist entfernt" : r.pending ? HINT_STAYS : done ? "In der Einheit steht kein Hinweis zum Überarbeiten" : "";
          if (!r.rows.length) return toolText(hint.replace(/\.$/, "") + (r.reviseClosed ? " (Version " + r.version + ")." : "."), { version: r.version, rows: [], hinweis_entfernt: r.reviseClosed });
          return toolText("In der Einheit festgehalten (Version " + r.version + ", " + r.rows.length + (r.rows.length === 1 ? " Stunde" : " Stunden") + "): " +
            r.rows.map((x) => "Stunde " + x.n + (gsU ? " [uid " + x.uid + "]" : "") + " „" + x.stundenfrage + "“").join("; ") + "." + (hint ? " " + hint.replace(/\.$/, "") + "." : "") +
            (await competenceNote(c.db, u0.id, { sent: list.some((x) => x && x.kompetenz !== undefined), check: r.check })), { version: r.version, rows: r.rows.map((x) => ({ n: x.n, uid: x.uid })), ...(done ? { hinweis_entfernt: r.reviseClosed } : {}) });
        } catch (e) {
          if (e instanceof HttpError && e.code === "unit_conflict") return toolError("Die Einheit wurde inzwischen geändert (Version " + e.extra.version + "). Bitte get_unit erneut aufrufen – es wurde nichts gespeichert.");
          if (e instanceof HttpError) return toolError(e.message + " Es wurde nichts gespeichert.");
          throw e;
        }
      }
      let unitId, uid;
      if (a.lesson_id) {
        const l = await getLesson(c.db, a.lesson_id);
        if (l.cancelled) return toolError("Diese Sitzung ist ein Ausfall-Eintrag (Unterricht ausgefallen) – sie hat keine eigene Stunde in der Einheit. Gibt es die geplante Stunde noch, steht sie in get_unit; " +
          "mit unit_id und der uid der Stunde aus get_unit passt du sie an.");
        if (!l.unit_id || !l.unit_row) return toolError("Diese Sitzung gehört zu keiner Unterrichtseinheit.");
        unitId = l.unit_id; uid = l.unit_row;
      } else if (a.unit_id && typeof a.uid === "string" && /^[a-f0-9]{8}$/.test(a.uid)) { unitId = a.unit_id; uid = a.uid; }
      else return toolError("Bitte lesson_id angeben – oder unit_id und uid der Stunde (aus get_unit).");
      // die Zeile vorher: hat sie eine Kompetenz und ändert sich nur die Stundenfrage, soll Claude nachfragen
      const u1 = await getUnit(c.db, unitId), before = withCompetences(u1).find((r) => r.uid === uid);
      let row;
      try { row = await updateRow(c.db, unitId, uid, { stundenfrage: a.stundenfrage, ablauf: a.ablauf, kompetenz: a.kompetenz }, "claude", c.now); }
      catch (e) { if (e instanceof HttpError && e.competence) return toolError(e.message + " Es wurde nichts gespeichert."); throw e; }
      const changed = u1.subject !== GS_SUBJECT && a.kompetenz === undefined && before && before.kompetenz && row.stundenfrage !== before.stundenfrage;
      const note = u1.subject === GS_SUBJECT && a.kompetenz !== undefined ? " " + KOMPETENZ_GS : u1.subject === GS_SUBJECT ? "" : await competenceNote(c.db, unitId, { check: changed ? [rowNumber(withCompetences(u1), uid)] : [] });
      return toolText("In der Einheit festgehalten: " + row.stundenfrage + (note && !/[.!?…]$/.test(row.stundenfrage) ? "." : "") + note);
    }
    case "extend_unit": {
      const u = await getUnit(c.db, a.unit_id), gsU = u.subject === GS_SUBJECT;
      let r;
      try { r = await extendUnit(c.db, u, { baseVersion: a.base_version, termine: a.termine, stunden: a.stunden }, "claude", c.now); }
      catch (e) {
        if (e instanceof HttpError && e.code === "unit_conflict") return toolError("Die Einheit wurde inzwischen geändert (Version " + e.extra.version + "). Bitte get_unit erneut aufrufen – es wurde nichts verlängert.");
        if (e instanceof HttpError) return toolError(e.message + " Es wurde nichts verlängert.");
        throw e;
      }
      const when = (x) => fmtDay(x.date) + (x.time ? " " + x.time : "") + (x.minutes ? " (" + x.minutes + " Min.)" : "");
      const t = ["Einheit verlängert (Version " + r.version + "): Ende bisher " + fmtDay(r.oldEnd) + ", jetzt " + fmtDay(r.end) + "."];
      for (const x of r.rows) t.push("Stunde " + x.n + (gsU ? " [uid " + x.uid + "]" : "") + " „" + x.stundenfrage + "“" + (x.fresh ? " (neu)" : " (bisher ohne Termin)") + ": " + when(x) +
        (x.lessonId ? (x.created ? " – Sitzung " + x.lessonId + " angelegt." : " – Sitzung " + x.lessonId + (gsU ? " hat jetzt diesen Termin." : ".")) : u.status === "geplant" ? " – die Sitzung legt die Lehrkraft in der Einheit an." : "."));
      if (!r.rows.length) t.push("Es gab keine Stunde ohne Termin und keine neue Stunde – die Termine sind frei.");
      if (r.free.length) t.push("Frei geblieben: " + r.free.map(when).join("; ") + ".");
      if (u.status !== "geplant" && r.rows.length) t.push("Die Einheit ist noch nicht festgelegt – die Sitzungen entstehen, wenn die Lehrkraft sie festlegt.");
      t.push("Die Lehrkraft sieht die Änderung sofort in der Einheit. Für update_unit_row gilt jetzt base_version " + r.version + ".");
      return toolText(t.join(" ") + (await competenceNote(c.db, u.id, { sent: Array.isArray(a.stunden) && a.stunden.some((x) => x && x.kompetenz !== undefined) })), { version: r.version, end: r.end, rows: r.rows, free: r.free });
    }
    case "save_selbstlern": {
      // Selbstlern-Phase (Nachtrag 29): erst nach der ausdrücklichen Zustimmung der Lehrkraft im Chat (Prompt der Plattform); Fehler als genaue Liste
      if ((await getLesson(c.db, a.lesson_id)).subject === GS_SUBJECT) return toolError(GS_NO_SELBSTLERN);
      let r;
      try { r = await saveSelbstlern(c, a.lesson_id, a); }
      catch (e) { if (e instanceof HttpError && e.status < 500) return toolError(e.message); throw e; }
      return toolText(selbstlernReply(r), { lesson_id: a.lesson_id, stationen: r.stored.stationen.length, archiviert: r.toArchive.length, erstes_umstellen: r.first, hausaufgabe_bis: r.homeworkDate || null });
    }
    // ältere Chats: die Krankheitsvertretung gibt es nicht mehr (Werkzeug entfernt) – klare Meldung statt „unbekanntes Werkzeug“
    case "save_substitute_plan": return toolError(OLD_TOOL_TEXT);
    case "update_lesson": {
      // Ausfall-Eintrag (Grundschule): dort ändert nur die Lehrkraft ihren Hinweis für die Eltern – den kann der Connector nicht setzen (F22)
      const l0 = await getLesson(c.db, a.lesson_id);
      if (l0.cancelled) return toolError(NO_UPDATE);
      // Entscheidung zum offenen Teil der vorigen Sitzung (Zwischenstopp): erst prüfen, dann alles speichern – nie halb
      let stopNote = "", stopPrev = null;
      if (a.zwischenstopp !== undefined) {
        if (!STOP_CHOICES.includes(a.zwischenstopp)) return toolError("zwischenstopp ist \"uebernehmen\" oder \"verzichten\".");
        // mit neuem Datum im selben Aufruf: die vorige Sitzung zum neuen Datum (sonst gälte die Entscheidung nach dem Speichern nicht)
        stopPrev = await previousLesson(c.db, a.datum !== undefined ? { ...l0, lesson_date: a.datum } : l0);
        if (!stopPrev || !hasStop(stopPrev.portal)) return toolError("Die vorige Sitzung hat keinen Zwischenstopp.");
      }
      const b = {};
      if (a.titel !== undefined) b.title = a.titel;
      if (a.thema !== undefined) b.topic = a.thema;
      if (a.dauer_minuten !== undefined) b.durationMin = a.dauer_minuten;
      if (a.datum !== undefined) b.date = a.datum;
      if (a.beginn !== undefined) b.startTime = a.beginn;
      if (a.ideen !== undefined) b.ideas = a.ideen;
      if (a.hausaufgabe !== undefined) b.homework = a.hausaufgabe;
      if (a.inhalt_eltern !== undefined) b.parentSummary = a.inhalt_eltern;
      if (a.zusammenfassung_lehrkraft !== undefined) {
        if (typeof a.zusammenfassung_lehrkraft !== "string") return toolError("zusammenfassung_lehrkraft ist ein Text (leer = löschen).");
        b.teacherSummary = a.zusammenfassung_lehrkraft;
      }
      // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3): nur am Gymnasium – sonst klare Meldung, nichts gespeichert
      if (a[KNOWLEDGE_ARG] !== undefined) {
        if (typeof a[KNOWLEDGE_ARG] !== "string") return toolError(KNOWLEDGE_ARG + " ist ein Text (leer = löschen).");
        if (!hasKnowledge(l0.klass)) return toolError(KNOWLEDGE_ONLY_GYM + " Lass " + KNOWLEDGE_ARG + " bei dieser Sitzung weg.");
        b.teacherKnowledge = a[KNOWLEDGE_ARG];
      }
      if (a.weitergabe !== undefined) {
        try { cleanShareText(a.weitergabe, true); } catch (e) { return toolError("weitergabe: " + e.message); }
        b.shareText = a.weitergabe;
      }
      // Kurzplan für die Lehrkraft (Nachtrag 42): streng geprüft (Phasennummer, 1–3 Anweisungen, Länge) – Fehler als Meldung, nie still gekürzt
      if (a.kurzplan_lehrkraft !== undefined) {
        try { b.teacherPlan = teacherPlanFromArgs(a.kurzplan_lehrkraft); } catch (e) { return toolError("kurzplan_lehrkraft: " + e.message); }
      }
      // Gegenstände zum Mitbringen (Nachtrag 28): die ganze Liste; geprüft wie auf der Sitzungsseite (Länge, höchstens zwei Sätze, doppelt) – Fehler als Meldung
      if (a.mitbringen !== undefined) {
        if (!Array.isArray(a.mitbringen)) return toolError("mitbringen ist eine Liste [{gegenstand, wofuer}] ([] leert sie).");
        const wrong = a.mitbringen.findIndex((x) => !x || typeof x !== "object" || typeof x.gegenstand !== "string" || !x.gegenstand.trim() || typeof x.wofuer !== "string" || !x.wofuer.trim());
        if (wrong >= 0) return toolError("mitbringen, Eintrag " + (wrong + 1) + ": gegenstand und wofuer sind Pflicht (wofuer: in höchstens zwei Sätzen, an welcher Stelle der Stunde und in welcher Lerngruppe er gebraucht wird).");
        b.bring = a.mitbringen.map((x) => ({ item: x.gegenstand, note: x.wofuer }));
      }
      // Fachbegriffe dieser Sitzung (Nachtrag 44/47): Gymnasium ab Jg. 5; 3 bis 8 oder [] – geprüft wie auf der Sitzungsseite, Fehler als Meldung (nichts gespeichert)
      if (a.fachbegriffe !== undefined) {
        if (!Array.isArray(a.fachbegriffe)) return toolError("fachbegriffe ist eine Liste [{begriff, definition}] ([] leert sie).");
        if (!hasTermCards(l0.klass)) return toolError(TERMS_ONLY_GYM + " Lass fachbegriffe bei dieser Sitzung weg.");
        const wrong = a.fachbegriffe.findIndex((x) => !x || typeof x !== "object" || typeof x.begriff !== "string" || !x.begriff.trim() || typeof x.definition !== "string" || !x.definition.trim());
        if (wrong >= 0) return toolError("fachbegriffe, Eintrag " + (wrong + 1) + ": begriff und definition sind Pflicht (definition: kurze Erklärung in ein bis zwei Sätzen, höchstens " + TERMS_LIMITS.def + " Zeichen).");
        b.terms = a.fachbegriffe.map((x) => ({ term: x.begriff, definition: x.definition, ...(x.phase !== undefined ? { phase: x.phase } : {}), ...(x.stichpunkt !== undefined ? { point: x.stichpunkt } : {}) }));
        try { validateTerms(b.terms); } catch (e) { return toolError("fachbegriffe: " + e.message); }
      }
      let { lesson: l } = await updateLesson(c.db, a.lesson_id, b, c.now);
      if (stopPrev) {
        // dieselbe Entscheidung noch einmal (z. B. am Ende zusammen mit der Zusammenfassung): ihr Zeitpunkt bleibt – sonst gälte eine schon danach
        // gespeicherte Planung nicht mehr und der Hinweis auf der Sitzungsseite käme zurück (Nachtrag 26); eine andere Entscheidung ist neu
        const was = stopDecision(l0, stopPrev), when = was && was.choice === a.zwischenstopp && was.at != null ? was.at : c.now;
        await c.db.prepare("UPDATE lessons SET stop_decision=?2, updated_at=?3 WHERE id=?1").bind(l.id, stopDecisionJson(a.zwischenstopp, stopPrev, when), c.now).run();
        l = await getLesson(c.db, l.id);
        stopNote = " Entscheidung zum offenen Teil der vorigen Sitzung „" + stopPrev.title + "“ festgehalten: " + STOP_CHOICE_TEXT[a.zwischenstopp] +
          (l.unit_id || stopPrev.unit_row ? " Passe die Einheit an, sobald die Lehrkraft die Planung dieser Stunde bestätigt hat (siehe get_lesson)." : "");
      }
      const sumNote = a.zusammenfassung_lehrkraft !== undefined ? " " + (await summaryNote(c, l)) : "";
      const knowNote = a[KNOWLEDGE_ARG] !== undefined ? " " + knowledgeNote(l.teacher_knowledge) : "";
      const planNote = a.kurzplan_lehrkraft !== undefined ? " " + teacherPlanNote(l) : "";
      const items = bringRead(l.bring).items;
      // ohne Lehrkraft (Selbstlern-Phase bzw. ältere Vertretung) zeigt die Startseite sie nicht (printjobs.js) – das sagt die Antwort dann auch
      const away = a.mitbringen !== undefined && items.length ? isAbsent(((await getSubstitute(c.db, l.id)) || {}).status) : false;
      const bringNote = a.mitbringen === undefined ? "" : items.length ? " Mitbringen (" + items.length + (items.length === 1 ? " Gegenstand" : " Gegenstände") + "): " + items.map((x) => x.item).join(", ") +
        (away ? " – gespeichert; solange für diese Sitzung eine Selbstlern-Phase gilt (die Lehrkraft kommt nicht), zeigt Unterricks sie nicht auf der Startseite (nach „Wiederherstellen“ wieder)."
          : " – Unterricks zeigt sie der Lehrkraft am Vortag auf der Startseite („Für den nächsten Arbeitstag einpacken“).") : " Die Liste „Mitbringen“ ist leer.";
      const termsNoteText = a.fachbegriffe !== undefined ? termsNote(l) : "";
      const { courseId, ...lesson } = lessonOut(l);   // die Kennung der Klasse braucht Claude nicht
      return toolText("Gespeichert." + stopNote + sumNote + knowNote + planNote + bringNote + termsNoteText, { lesson, ...(stopPrev ? { zwischenstopp: a.zwischenstopp } : {}) });
    }
    case "save_weitergabe": {
      const u = await getUnit(c.db, a.unit_id);
      if (!Array.isArray(a.sitzungen) || !a.sitzungen.length) return toolError("sitzungen ist eine Liste [{lesson_id, passiert, kompetenz, ziel}].");
      const ls = await shareLessons(c.db, u.id), byId = new Map(ls.map((l) => [l.id, l])), seen = new Set(), clean = [];
      for (const [i, x] of a.sitzungen.entries()) {
        const l = x && byId.get(x.lesson_id);
        if (!l || l.cancelled) return toolError("Eintrag " + (i + 1) + ": Die Sitzung " + (x && x.lesson_id) + " gehört nicht (mehr) zu dieser Einheit – nimm die lesson_id aus get_unit.");
        if (seen.has(l.id)) return toolError("Eintrag " + (i + 1) + ": Die Sitzung " + l.id + " steht doppelt in der Liste.");
        seen.add(l.id);
        let t;
        try { t = cleanShareText({ passiert: x.passiert, kompetenz: x.kompetenz, ziel: x.ziel }, true); } catch (e) { return toolError("Eintrag " + (i + 1) + " (" + l.title + "): " + e.message); }
        clean.push({ l, t });
      }
      await c.db.batch(clean.map(({ l, t }) => c.db.prepare("UPDATE lessons SET share_text=?2, updated_at=?3 WHERE id=?1").bind(l.id, shareTextStore(t, c.now), c.now)));
      const after = shareSessions(withCompetences(u), await shareLessons(c.db, u.id)).filter((s) => s.lesson);
      const missing = after.filter((s) => s.planned && !sessionTextComplete(s)).map((s) => "Sitzung " + s.n);
      return toolText("Gespeichert: " + clean.length + (clean.length === 1 ? " Absatz" : " Absätze") + " für die Weitergabe (" + clean.map(({ l, t }) => "„" + l.title + "“" + (t ? "" : " gelöscht")).join(", ") + ")." +
        (missing.length ? " Noch ohne vollständigen Absatz, obwohl geplant: " + missing.join(", ") + "." : " Alle geplanten Sitzungen haben jetzt einen Absatz.") +
        " Die Lehrkraft prüft sie in Unterricks (Karte „Mit Kolleg:innen teilen“ ganz unten auf der Seite der Einheit).", { saved: clean.length });
    }
    case "save_planning_result": {
      if ((await getLesson(c.db, a.lesson_id)).cancelled) return toolError(NO_PLANNING);
      const t = cleanText(a.text, LIMITS.answer).trim();
      if (!t) return toolError("Der Text ist leer.");
      await c.db.batch([
        c.db.prepare("INSERT INTO chat(lesson_id, role, content, model, mode, created_at) VALUES(?1, 'assistant', ?2, 'Claude (claude.ai, Connector)', 'claude', ?3)").bind(a.lesson_id, t, c.now),
        c.db.prepare("UPDATE lessons SET updated_at=?2 WHERE id=?1").bind(a.lesson_id, c.now),
      ]);
      return toolText("Im Planungsverlauf der Sitzung gespeichert.");
    }
    case "save_schulportal_entry": {
      const lx = await getLesson(c.db, a.lesson_id);
      if (lx.subject === GS_SUBJECT) return toolError("In der Grundschule gibt es keinen Schulportal-Eintrag – speichere den Verlaufsplan mit save_verlaufsplan.");
      if (typeof a.text !== "string" || !a.text.trim()) return toolError("Der Eintrag ist leer.");
      try {
        const p = await savePortal(c.db, a.lesson_id, a.text, Number.isInteger(a.base_version) ? a.base_version : null, "claude", c.now, true);
        contentsAfterPortal(c, a.lesson_id, p);   // Nachtrag 65: ein Zwischenstopp darin bestimmt die PDF „Inhalte dieser Sitzung“
        return toolText("Schulportal-Eintrag gespeichert (Version " + p.version + ")." + (await teacherPlanReminder(c.db, lx, p.text)) + (await summaryReminder(c.db, lx, p.text)) +
          (await knowledgeReminderFor(c.db, lx, p.text)) + anchorReminder(lx, p.text), { version: p.version });
      } catch (e) {
        if (e instanceof HttpError && e.code === "portal_conflict") return toolError("Der Eintrag wurde inzwischen geändert (aktuelle Version " + e.extra.current.version + "). Bitte get_lesson erneut aufrufen und die Änderungen der Lehrkraft berücksichtigen.");
        throw e;
      }
    }
    case PHASE_TEXTS_TOOL: {
      // Nachtrag 65: Phasentexte – geprüft gegen den gespeicherten Schulportal-Eintrag; danach gleich abgeglichen (am Zwischenstopp bzw. nach dem Ende: PDF drucken)
      const l = await getLesson(c.db, a.lesson_id);
      if (l.subject === GS_SUBJECT || !hasTermCards(l.klass)) return toolError("Phasentexte („" + CONTENTS_TITLE + "“) gibt es nur in Sitzungen am Gymnasium (Jahrgang 5 bis Q4) – nicht in der Grundschule.");
      const sub = await getSubstitute(c.db, l.id);
      if (sub && isAbsent(sub.status)) return toolError("Für diese Sitzung gilt die Selbstlern-Phase – dort entsteht keine PDF „" + CONTENTS_TITLE + "“ (die Lehrkraft ist nicht da; zur Sicherung gibt es die Musterlösung). Nichts gespeichert.");
      let items;
      try { items = phaseTextsFromArgs(a.phasen); } catch (e) { return toolError((/^phasen\b/.test(e.message) ? "" : "phasen: ") + e.message); }
      if (items.length) {
        const have = [...new Set(portalPhases(l.portal).map((h) => h.n))];
        if (!have.length) return toolError("Der Schulportal-Eintrag hat noch keine nummerierten Phasen („**1) …**“) – nichts gespeichert. Speichere zuerst den Schulportal-Eintrag (save_schulportal_entry).");
        const unknown = items.filter((x) => !have.includes(x.n)).map((x) => x.n);
        if (unknown.length) return toolError("Phase " + unknown.join(", ") + " gibt es im gespeicherten Schulportal-Eintrag nicht (dort: " + have.join(", ") + ") – nichts gespeichert. phase ist die Nummer der Phase („**3) …**“ → 3).");
      }
      await c.db.prepare("UPDATE lessons SET phase_texts=?2, updated_at=?3 WHERE id=?1").bind(l.id, items.length ? phaseTextsStore(items, l.portal, c.now) : null, c.now).run();
      const r = await syncContents(c, l.id, { waitMs: 25000 });
      const l2 = await getLesson(c.db, l.id), info = await contentsInfo(c.db, l2), pt = phaseTextsOf(l2.phase_texts);
      if (!pt) return toolText("Phasentexte gelöscht – die PDF „" + CONTENTS_TITLE + "“ gibt es für diese Sitzung nicht (mehr).", { phasen: 0, pdf: r.state });
      const fit = phaseTextsFits(pt, l2.portal), want = contentsWanted(contentsInput({ ...l2, sub_status: null }), c.now);
      return toolText("Phasentexte gespeichert: " + pt.items.length + (pt.items.length === 1 ? " Phase" : " Phasen") + " (" + pt.items.map((x) => x.n).join(", ") + ")." +
        (fit.missing.length ? " Ohne Text: " + phaseLabels(fit.missing) + "." : "") + " " + contentsClaudeText(info.file, info.state, want),
        { phasen: pt.items.length, ohne_text: fit.missing.map((x) => x.n), pdf: r.state });
    }
    case "add_material_pdf": {
      const lx = await getLesson(c.db, a.lesson_id), gs = lx.subject === GS_SUBJECT;
      if (lx.cancelled) return toolError(NO_MATERIAL);
      // Nachtrag 65: die PDF „Inhalte dieser Sitzung“ erstellt Unterricks selbst
      if (a.file_id) { const fx = await getFile(c.db, a.file_id).catch(() => null); if (fx && fx.source === CONTENTS_SOURCE) return toolError(CONTENTS_OWN); }
      let area = { schueler: "student", lehrkraft: "teacher", druck: "print" }[a.bereich] || "";
      if (!a.file_id && !area && !(gs && isConcName(a.titel))) return toolError("Bitte bereich angeben: schueler, lehrkraft oder druck.");
      // Musterlösung einer Selbstlern-Phase (Nachtrag 63): nur am Gymnasium, nur zusammen mit selbstlern: true und nur für die Schüler:innen – sie sehen sie erst ab dem
      // Beginn der nächsten Sitzung. Beim Überarbeiten (file_id) bleibt die Kennzeichnung: eine Musterlösung wandert nicht zur Lehrkraft, ein Material wird nicht zur Musterlösung
      const solOld = a.file_id ? await getFile(c.db, a.file_id).catch(() => null) : null, wasSol = !!(solOld && solOld.lesson_id === lx.id && solOld.release_after);
      if (a.musterloesung === true && gs) return toolError("Eine Musterlösung gibt es nur in einer Selbstlern-Phase am Gymnasium – in der Grundschule gibt es keine Selbstlern-Phase.");
      if (solOld && solOld.lesson_id === lx.id && a.musterloesung !== undefined && (a.musterloesung === true) !== wasSol)
        return toolError(wasSol ? "Dieses Material ist die Musterlösung der Selbstlern-Phase und bleibt es – lass musterloesung beim Überarbeiten weg (oder setze es auf true)."
          : "Ein vorhandenes Material wird beim Überarbeiten nicht zur Musterlösung – lege die Musterlösung neu an (ohne file_id, mit selbstlern: true, musterloesung: true und bereich \"schueler\").");
      if (wasSol && area && area !== "student") return toolError("Die Musterlösung bleibt beim Material für die Schüler:innen (bereich \"schueler\") – sie sehen sie erst ab dem Beginn der nächsten Sitzung.");
      const solNew = a.musterloesung === true && !a.file_id;
      if (solNew && a.selbstlern !== true) return toolError("musterloesung gehört zum Material einer Selbstlern-Phase: Setze dazu selbstlern: true (eine Musterlösung legst du beim Umbau in eine Selbstlern-Phase an).");
      if (solNew && area !== "student") return toolError("Die Musterlösung ist für die Schüler:innen: bereich \"schueler\" (auch in Jahrgang 5/6 – nicht \"lehrkraft\" oder \"druck\"); sie sehen sie erst ab dem Beginn der nächsten Sitzung.");
      // Konzentrationsaufgabe der Grundschule (Nachtrag 27): immer nur auf der Druckliste der Lehrkraft – neu mit 5x, beidseitig, schwarz-weiß (die Lehrkraft
      // kann das in der Sitzung ändern; beim Überarbeiten bleibt ihre Einstellung), Titel einheitlich „Konzentrationsaufgabe – <Thema>“
      const topic = lx.topic || lx.title || "";
      const old = gs && a.file_id ? await getFile(c.db, a.file_id).catch(() => null) : null;
      const conc = gs && (isConcName(a.titel) || (!!old && old.lesson_id === lx.id && isConcName(old.name)));
      if (conc && old && old.lesson_id === lx.id && old.html != null && old.area !== "print")
        return toolError("Die " + CONC_TITLE + " gehört nur auf die Druckliste der Lehrkraft (nie für Eltern oder Kinder) – dieses Material liegt " + (old.area === "student" ? "beim Material für die Kinder" : "beim Material nur für die Lehrkraft") +
          ". Lege sie neu an: add_material_pdf ohne file_id mit bereich \"druck\".");
      let title = a.titel, print = { copies: a.anzahl, duplex: a.beidseitig, color: a.farbe }, concNote = "", fileId = a.file_id || null, replaced = null;
      // Nachtrag 48 (Wunsch der Lehrkraft vom 26.11.2026): nie zwei Konzentrationsaufgaben – legt Claude ohne file_id eine neue an, obwohl die Sitzung schon eine von
      // Claude gestaltete auf der Druckliste hat, tritt die neue an ihre Stelle (dieselbe Datei, die Druckeinstellungen der Lehrkraft bleiben). Von der Lehrkraft
      // hochgeladene bleiben unangetastet.
      if (conc && !fileId) {
        const prev = ((await c.db.prepare("SELECT id, name, area, html IS NOT NULL AS designed, created_at FROM files WHERE lesson_id=?1 AND area='print' AND cards IS NULL ORDER BY created_at DESC")
          .bind(lx.id).all()).results || []).find((x) => x.designed && isConcName(x.name));
        if (prev) { fileId = prev.id; replaced = prev; }
      }
      if (conc) {
        title = a.titel ? concTitleOf(a.titel, topic) : a.titel;
        if (fileId) { area = ""; print = {}; }
        else {
          const asked = (a.bereich && a.bereich !== "druck") || (a.anzahl != null && a.anzahl !== CONC_PRINT.copies) || a.beidseitig === false || a.farbe === true;
          area = "print"; print = { ...CONC_PRINT };
          if (asked) concNote = " (Die " + CONC_TITLE + " legt Unterricks immer so auf die Druckliste: " + CONC_PRINT.copies + "x, beidseitig, schwarz-weiß – die Lehrkraft kann das in der Sitzung ändern.)";
        }
      }
      // Material einer Selbstlern-Phase (Nachtrag 29, nur Gymnasium): Schüler:innen sehen es erst nach dem Umstellen, „Wiederherstellen“ löscht es (beim Überarbeiten bleibt die Herkunft)
      const f = await saveDesign(c, a.lesson_id, { area, title, html: a.html, print, source: a.selbstlern === true && !gs ? SELBSTLERN : "claude", fileId, gsPrint: gs, release: solNew ? SOLUTION_RELEASE : null });
      const pName = () => printNameOf(f);   // Kurs der Sitzung aus der Zeile (getFile, Nachtrag 32)
      const where = gs && f.area === "student" ? "für die Kinder (Eltern sehen es nach der Stunde)" + (f.print_copies != null ? " und in der Liste „Von der Lehrkraft auszudrucken“ als „" + pName() + "“" : "")
        : f.area === "student" && f.release_after ? "als Musterlösung der Selbstlern-Phase – " + solutionClaudeText(await nextSession(c.db, lx), f.released_at, c.now)   // Nachtrag 63
        : f.area === "student" ? "für die Schüler:innen" : f.area === "teacher" ? "nur für die Lehrkraft" : "in der Liste „Von der Lehrkraft auszudrucken“ als „" + pName() + "“" + (conc ? " – nie für Eltern oder Kinder" : "");
      let ref = gs ? " Verweis im Verlaufsplan: " + pdfRef(f.id) + "." : "";
      if (conc) {
        // mehrere Konzentrationsaufgaben in einer Sitzung: sagen (löschen kann nur die Lehrkraft)
        const all = ((await c.db.prepare("SELECT id, name FROM files WHERE lesson_id=?1 AND area<>'archive' AND cards IS NULL").bind(lx.id).all()).results || []).filter((x) => isConcName(x.name));
        if (replaced) concNote += " Diese Sitzung hatte schon eine " + CONC_TITLE + " („" + replaced.name + "“, file_id " + replaced.id + ") – die neue Gestaltung ersetzt sie (dieselbe file_id, die Druckeinstellungen der Lehrkraft bleiben), damit es nur eine gibt.";
        ref += concNote + (all.length > 1 ? " Achtung: Diese Sitzung hat jetzt " + all.length + " Konzentrationsaufgaben (" + all.map((x) => "file_id " + x.id).join(", ") +
          ") – überarbeite künftig die vorhandene mit ihrer file_id; überzählige kann nur die Lehrkraft in der Sitzung löschen." : "");
      }
      const tooLong = (pages) => conc && pages > CONC_PAGES_MAX ? " Achtung: Die " + CONC_TITLE + " hat " + pages + " Seiten – sie soll auf höchstens " + CONC_PAGES_MAX +
        " A4-Seiten passen (beidseitig gedruckt ein Blatt). Bitte kürzen und mit add_material_pdf (file_id " + f.id + ") erneut senden." : "";
      try {
        const r = await renderDesign(c, f, { waitMs: 30000 });
        const kb = Math.max(1, Math.round(r.bytes / 1024));
        return toolText("„" + r.file.name + "“ " + (fileId ? "überarbeitet" : "gespeichert") + " und als PDF gedruckt: " + (r.pages ? r.pages + (r.pages === 1 ? " Seite" : " Seiten") : "Seitenzahl unbekannt") + ", " + kb + " KB, " + where + "." +
          (r.current ? "" : " (Inzwischen kam eine neuere Gestaltung an – Unterricks druckt sie nach.)") + tooLong(r.pages) + " Ändern: add_material_pdf mit file_id " + f.id + "." + ref,
          { file_id: f.id, pages: r.pages || null, bytes: r.bytes, status: "gedruckt", ...(conc ? { konzentrationsaufgabe: true, zu_lang: r.pages > CONC_PAGES_MAX } : {}) });
      } catch (e) {
        const code = e && e.code ? String(e.code) : "";
        const later = code === "render_busy" || code === "render_quota" || code === "render_config";
        return toolText("„" + f.name + "“ ist " + (fileId ? "überarbeitet" : "gespeichert") + " (" + where + "), aber noch nicht als PDF gedruckt: " + (e && e.message ? e.message : "Fehler beim Druck") + " " +
          (later ? "Unterricks druckt es automatisch nach, sobald die Lehrkraft Unterricks öffnet; bis dahin sehen die Schüler:innen " + (fileId && f.status === "ready" ? "die bisherige Fassung." : "es noch nicht.")
            : "Bitte die Gestaltung prüfen und mit add_material_pdf (file_id " + f.id + ") korrigiert erneut senden.") + ref,
          { file_id: f.id, status: later ? "wartet auf den Druck" : "Druckfehler", error: e && e.message ? e.message : null, ...(conc ? { konzentrationsaufgabe: true } : {}) });
      }
    }
    case "get_material": {
      const f = await getFile(c.db, a.file_id);
      if (f.html == null || f.area === "archive") return toolError("Zu dieser file_id gibt es kein gestaltetes Material (siehe get_lesson).");
      return toolText("# " + f.name + " (" + (f.area === "student" ? "für Schüler:innen" : f.area === "teacher" ? "nur für die Lehrkraft" : "zum Ausdrucken") + ", file_id " + f.id + ", Sitzung " + f.lesson_id + ")\n\n" + shortImages(f.html));
    }
    case "add_picture_cards": {
      // Konzentrationsaufgabe (Nachtrag 27) nie als Bildkarten: die sehen Eltern nach der Stunde – sie gehört nur auf die Druckliste der Lehrkraft (Prüfbefund)
      if (isConcName(a.titel)) return toolError("Die " + CONC_TITLE + " legst du nicht als Bildkarten ab – Bildkarten sehen Eltern nach der Stunde, die " + CONC_TITLE +
        " gehört nur auf die Druckliste der Lehrkraft. Lege sie mit " + concSaveArgs("") + " ab.");
      const n = Array.isArray(a.erzaehltexte) ? a.erzaehltexte.length : 0;
      const f = await saveCardSet(c, a.lesson_id, { title: a.titel, html: a.html, texts: a.erzaehltexte, fileId: a.file_id || null, share: a.fuer_eltern });
      const ref = " Verweis: " + pdfRef(f.id) + ".", kept = cardData(f).texts.length;
      const share = cardData(f).share ? "" : " Eltern sehen sie nicht (fuer_eltern: false).";
      const verb = a.file_id ? "überarbeitet" : "gespeichert";
      // Druckliste (Nachtrag 31): neue Bildkarten 1x, einseitig, farbig; beim Überarbeiten bleibt die Einstellung der Lehrkraft (auch „nicht auf der Liste“)
      const pName = f.print_copies != null ? printNameOf(f) : null;   // mit dem Kurs der Sitzung (Nachtrag 32)
      const onList = pName ? " Sie stehen auf der Druckliste der Lehrkraft als „" + pName + "“" + (a.file_id ? " (ihre Druckeinstellung bleibt)." : " (" + CARD_PRINT_TEXT + ").")
        : " Sie stehen nicht auf der Druckliste der Lehrkraft (heruntergenommen oder vor dem 16.11.2026 angelegt) – das bleibt so; nur sie nimmt sie in der Sitzung wieder auf.";
      const pc = { druckliste: pName };
      try {
        const r = await renderDesign(c, f, { waitMs: 30000 });
        const pages = r.pages || null;
        const head = "Bildkarten „" + r.file.name + "“ " + verb + " und gedruckt: ";
        if (!pages) return toolText(head + "Seitenzahl unbekannt, " + kept + " Erzähltexte." + ref + " Die Zahl der Karten prüft Unterricks beim Erstellen der Bilder; Abweichungen sieht die Lehrkraft auf der Sitzungsseite." + share + onList,
          { file_id: f.id, pages: null, texts: kept, status: "gedruckt", ...pc });
        if (pages !== kept) return toolText(head + pages + (pages === 1 ? " Seite" : " Seiten") + "." + ref + " Achtung: Die PDF hat " + pages + (pages === 1 ? " Seite" : " Seiten") + ", du hast " + kept + " Erzähltext" + (kept === 1 ? "" : "e") +
          " geschickt – jede Karte muss genau eine Seite sein (break-after: page; overflow: hidden) und genau einen Text haben; bitte mit file_id " + f.id + " korrigieren." + share + onList, { file_id: f.id, pages, texts: kept, status: "gedruckt", mismatch: true, ...pc });
        return toolText(head + pages + (pages === 1 ? " Seite" : " Seiten") + " = " + pages + (pages === 1 ? " Karte" : " Karten") + ", " + kept + " Erzähltext" + (kept === 1 ? "" : "e") + "." + ref +
          " Die Bilder für die Elternansicht erstellt Unterricks, sobald die Lehrkraft Unterricks öffnet." + (r.current ? "" : " (Inzwischen kam eine neuere Gestaltung an – Unterricks druckt sie nach.)") + share + onList, { file_id: f.id, pages, texts: kept, status: "gedruckt", ...pc });
      } catch (e) {
        const code = e && e.code ? String(e.code) : "";
        const later = code === "render_busy" || code === "render_quota" || code === "render_config";
        return toolText("Bildkarten „" + f.name + "“ " + verb + " (" + kept + " Erzähltexte), aber noch nicht als PDF gedruckt: " + (e && e.message ? e.message : "Fehler beim Druck") + " " +
          (later ? "Unterricks druckt sie automatisch nach, sobald die Lehrkraft Unterricks öffnet. Die Zahl der Karten prüft Unterricks nach dem Druck; Abweichungen sieht die Lehrkraft auf der Sitzungsseite."
            : "Bitte die Gestaltung prüfen und mit add_picture_cards (file_id " + f.id + ") korrigiert erneut senden.") + ref + share + onList,
          { file_id: f.id, texts: kept, status: later ? "wartet auf den Druck" : "Druckfehler", error: e && e.message ? e.message : null, ...(n !== kept ? { sent: n } : {}), ...pc });
      }
    }
    case "set_picture_card_texts": {
      const f0 = await getFile(c.db, a.file_id);
      if (f0.cards == null || f0.area === "archive") return toolError("Zu dieser file_id gibt es keine Bildkarten (siehe get_lesson, Abschnitt „Bildkarten“).");
      if ((await getLesson(c.db, f0.lesson_id)).subject !== GS_SUBJECT) return toolError("Bildkarten gibt es nur in Sitzungen der Grundschule.");
      const { file: f, cards } = await setCardTexts(c, f0.id, a.erzaehltexte);
      const k = cards.texts.length, cardsN = f.card_pages || (f.status === "ready" ? f.pages : null) || null;
      const base = "Erzähltexte gespeichert: " + k + (k === 1 ? " Text" : " Texte");
      if (!cardsN) return toolText(base + " (wie viele Karten es sind, steht erst fest, wenn Unterricks die Bilder erstellt hat).", { file_id: f.id, texts: k, cards: null });
      if (cardsN !== k) return toolText(base + ". Achtung: Die Bildkarten haben " + cardsN + (cardsN === 1 ? " Karte" : " Karten") + ", du hast " + k + " Erzähltext" + (k === 1 ? "" : "e") +
        " geschickt – genau ein Text je Karte, in der Reihenfolge der Karten; bitte korrigieren.", { file_id: f.id, texts: k, cards: cardsN, mismatch: true });
      return toolText(base + " für " + cardsN + (cardsN === 1 ? " Karte" : " Karten") + ".", { file_id: f.id, texts: k, cards: cardsN });
    }
    case "save_verlaufsplan": {
      const l = await getLesson(c.db, a.lesson_id);
      if (l.subject !== GS_SUBJECT) return toolError("Nur für Grundschul-Sitzungen – sonst save_schulportal_entry.");
      if (typeof a.text !== "string" || !a.text.trim()) return toolError("Der Verlaufsplan ist leer.");
      // Verweise prüfen (eine Abfrage): PDFs aus Sitzungen dieses Kurses – diese Sitzung zuerst, dann die früheren (neueste zuerst)
      const fr = await c.db.prepare("SELECT f.id, f.lesson_id, f.name, (f.cards IS NOT NULL) AS is_cards, l.title AS lesson_title, l.lesson_date, l.start_time AS lesson_start, l.created_at AS lesson_created " +
        "FROM files f JOIN lessons l ON l.id = f.lesson_id WHERE l.subject='gs' AND l.klass=?1 AND f.kind='file' AND f.mime='application/pdf' AND f.area NOT IN ('archive','presentation') " +
        "ORDER BY (f.lesson_id=?2) DESC, l.lesson_date DESC, f.created_at LIMIT 500").bind(l.klass, l.id).all();
      const files = fr.results || [], byId = new Map(files.map((f) => [f.id, f]));
      // für die Eltern zählen nur Verweise auf Dateien dieser oder einer früheren Sitzung (wie parentFiles – Abschlussprüfung F18)
      const counts = (f) => f.lesson_id === l.id || refCounts(lessonOfRow(f), l);
      let p;
      try { p = await savePortal(c.db, l.id, a.text, Number.isInteger(a.base_version) ? a.base_version : null, "claude", c.now, true); }
      catch (e) {
        if (e instanceof HttpError && e.code === "portal_conflict") return toolError("Der Verlaufsplan wurde inzwischen geändert (aktuelle Version " + e.extra.current.version + "). Bitte get_lesson erneut aufrufen und die Änderungen der Lehrkraft berücksichtigen.");
        throw e;
      }
      // geprüft wird der gespeicherte Text (bereinigt wie in savePortal) – genau das, was Verlaufsplan und Elternansicht lesen
      const refs = planRefs(p.text).all;
      const unknown = refs.filter((id) => !byId.has(id)), later = refs.filter((id) => byId.has(id) && !counts(byId.get(id)));
      const invalid = invalidPlanRefs(p.text);
      // was Eltern nach der Stunde sehen: genau die Prüfung der Elternansicht (F01/F18)
      const pf = await parentFiles(c, { ...l, portal: p.text });
      const parentsSee = [...pf.cards, ...pf.files].map((f) => "„" + f.name + "“").join(", ") || "noch kein Material";
      const valid = [...files.filter(counts), ...files.filter((f) => !counts(f))].slice(0, 20).map((f) => f.id + " („" + f.name + "“)").join(", ");
      const t = ["Verlaufsplan gespeichert (Version " + p.version + ")."];
      if (unknown.length) t.push("Achtung: Diese Verweise gehören zu keiner PDF des Kurses: " + unknown.map(pdfRef).join(", ") + ".");
      if (invalid.length) t.push("Achtung: Diese Verweise sind ungültig und erscheinen nur als Text: " + invalid.join(", ") + " – ein Verweis lautet genau [[pdf:<file_id>]] mit der file_id aus get_lesson " +
        "(16 Zeichen, Kleinbuchstaben a–f und Ziffern), optional mit „|Beschriftung“ (höchstens 200 Zeichen).");
      if (unknown.length || invalid.length) t.push("Gültige file_id: " + (valid || "(noch keine PDF-Dateien im Kurs)") + ". Bitte korrigieren (save_verlaufsplan mit base_version " + p.version + ").");
      if (later.length) t.push("Achtung: Eltern sehen " + (later.length === 1 ? "diesen Verweis" : "diese Verweise") + " zu dieser Stunde nicht, " +
        (l.lesson_date ? "weil die Datei nicht zu dieser oder einer früheren Sitzung gehört" : "weil diese Sitzung noch keinen Termin hat") + ": " +
        later.map((id) => { const f = byId.get(id); return "„" + f.name + "“ (Sitzung „" + (f.lesson_title || "") + "“, " + (f.lesson_date ? fmtDay(f.lesson_date) : "ohne Termin") + ")"; }).join(", ") +
        ". Für die Eltern nur Material dieser oder einer früheren Sitzung verweisen.");
      t.push("Eltern sehen nach der Stunde: " + parentsSee + ".");
      // Konzentrationsaufgabe (Nachtrag 27): fehlt sie oder steht sie nicht im Verlaufsplan, sagt es die Antwort (vor der Erinnerung an die Zusammenfassung)
      const conc = files.filter((f) => f.lesson_id === l.id && isConcName(f.name)).map((f) => f.id);
      const concText = l.cancelled ? "" : !conc.length ? concMissingText(l.topic || l.title || "") : !conc.some((id) => refs.includes(id)) ? concUnplannedText(conc) : "";
      // Bildkarten (Nachtrag 31): erzählt der Verlaufsplan eine Geschichte, die Sitzung hat aber keine Bildkarten (auch keine verwiesenen anderer Sitzungen) → Erinnerung;
      // gespeichert wird trotzdem (die Erkennung ist bewusst großzügig, siehe storyInPlan)
      const hasCards = files.some((f) => f.is_cards && (f.lesson_id === l.id || refs.includes(f.id))), story = l.cancelled || hasCards ? null : storyInPlan(p.text);
      // Nachtrag 31b: Bildkarten einer anderen Sitzung, auf die der Plan verweist, stehen auch auf der Druckliste dieser Sitzung (außer die Lehrkraft hat sie hier abgewählt) –
      // mit den Druckangaben DIESER Sitzung (Prüfung: vorher immer „1x, einseitig, farbig“, auch wenn die Lehrkraft sie hier geändert hatte); alle gleich → ein Satz wie bisher
      const reused = l.cancelled ? [] : refCardsOf(p.text, files.filter((f) => f.is_cards && f.lesson_id !== l.id).map((f) => ({ ...f, lessonId: f.lesson_id })), l.id, cardPrintsOf(l.card_prints))
        .filter((x) => x.print).map(({ card, print }) => ({ name: card.name, how: printSettingsText(print) }));
      if (reused.length) t.push(reused.every((x) => x.how === reused[0].how)
        ? "Wiederverwendete Bildkarten " + reused.map((x) => "„" + x.name + "“").join(", ") + " stehen auch auf der Druckliste dieser Sitzung (" + reused[0].how + ")."
        : "Wiederverwendete Bildkarten stehen auch auf der Druckliste dieser Sitzung: " + reused.map((x) => "„" + x.name + "“ (" + x.how + ")").join(", ") + ".");
      return toolText(t.join(" ") + concText + (story ? cardsMissingText(story) : "") + (await teacherPlanReminder(c.db, l, p.text)) + gsStepsReminder(l, p.text) + (await summaryReminder(c.db, l, p.text)),
        { version: p.version, unknown_refs: unknown, invalid_refs: invalid, later_refs: later, konzentrationsaufgabe: conc.length > 0, ...(story ? { bildkarten_fehlen: true } : {}) });
    }
    // Nachtrag 61: „Ablauf Schritt für Schritt“ (Grundschule) – streng geprüft (gsStepsFromArgs), dann Anker im gespeicherten Verlaufsplan und Dateien (updateLesson);
    // jeder Fehler speichert nichts
    case GS_STEPS_TOOL: {
      const l0 = await getLesson(c.db, a.lesson_id);
      if (l0.subject !== GS_SUBJECT) return toolError("Nur für Sitzungen der Grundschule.");
      if (l0.cancelled) return toolError(NO_PLANNING);
      let steps;
      // „schritte: Schritt 7: …“; die Meldung „schritte ist eine Liste …“ nennt das Feld schon selbst (Gegenprüfung: sonst doppelt)
      try { steps = gsStepsFromArgs(a.schritte); } catch (e) { return toolError((/^schritte\b/.test(e.message) ? "" : "schritte: ") + e.message); }
      const r = await updateLesson(c.db, l0.id, { gsSteps: steps }, c.now);
      return toolText(gsStepsSavedText(r.lesson, r.gsStepsWarnings || []), gsStepsResult(r.lesson));
    }
    case "add_text_material": {
      const lx = await getLesson(c.db, a.lesson_id);
      if (lx.cancelled) return toolError(NO_MATERIAL);
      if (lx.subject === GS_SUBJECT) return toolError(NO_GS_TEXT);
      const area = a.bereich === "schueler" ? "student" : a.bereich === "lehrkraft" ? "teacher" : "";
      const f = await insertTextMaterial(c.db, a.lesson_id, area, a.titel, a.markdown, "claude", c.now);
      return toolText("Material „" + f.name + "“ gespeichert (" + (area === "student" ? "für Schüler:innen sichtbar" : "nur für die Lehrkraft") + ").", { file_id: f.id });
    }
    case "add_print_material": {
      const lx = await getLesson(c.db, a.lesson_id);
      if (lx.cancelled) return toolError(NO_MATERIAL);
      // Rückfall für die Konzentrationsaufgabe der Grundschule (Nachtrag 27): wie bei add_material_pdf immer 5x, beidseitig, schwarz-weiß und der einheitliche Titel (Prüfbefund)
      const conc = lx.subject === GS_SUBJECT && isConcName(a.titel);
      const print = conc ? { ...CONC_PRINT } : { copies: a.anzahl, duplex: a.beidseitig !== false, color: a.farbe === true };
      const f = await insertPrintText(c.db, a.lesson_id, conc ? concTitleOf(a.titel, lx.topic || lx.title || "") : a.titel, a.markdown, print, "claude", c.now);
      const o = fileOut(f);
      const asked = conc && ((a.anzahl != null && a.anzahl !== CONC_PRINT.copies) || a.beidseitig === false || a.farbe === true);
      return toolText("Druckvorlage gespeichert: „" + o.printName + "“ (Liste „Von der Lehrkraft auszudrucken“" + (conc ? " – nie für Eltern oder Kinder" : "") + ")." +
        (asked ? " (Die " + CONC_TITLE + " legt Unterricks immer so auf die Druckliste: " + CONC_PRINT.copies + "x, beidseitig, schwarz-weiß – die Lehrkraft kann das in der Sitzung ändern.)" : ""),
        { file_id: f.id, file_name: o.printName });
    }
    // Löschen über den Konnektor (Nachtrag 74) – alles landet im Papierkorb; Abgelaufenes räumt Unterricks dabei nebenher auf
    case "delete_material": case "delete_feibeitsblatt": case "delete_lesson": case "delete_unit": {
      let r, extra = "";
      if (name === "delete_material") r = await trashMaterial(c, a.lesson_id, String(a.file_id || ""));
      else if (name === "delete_feibeitsblatt") {
        const hasDraft = typeof a.entwurf_id === "string" && a.entwurf_id !== "", hasCode = typeof a.code === "string" && a.code.trim() !== "";
        if (hasDraft === hasCode) return toolError("Gib genau eines an: entwurf_id (Feibeitsblatt-Entwurf) oder code (Verknüpfung eines Feibeitsblatts mit der Sitzung).");
        r = hasDraft ? await trashDraft(c, a.lesson_id, a.entwurf_id) : await trashSheetLink(c, a.lesson_id, a.code);
      } else if (name === "delete_lesson") {
        r = await trashLesson(c, a.lesson_id);
      } else {
        if (a.mit_sitzungen != null && typeof a.mit_sitzungen !== "boolean") return toolError("mit_sitzungen ist true oder false.");
        r = await trashUnit(c, a.unit_id, { withLessons: a.mit_sitzungen === true });
      }
      if (c.waitUntil) c.waitUntil(purgeTrash(c, { budget: 8 }).catch(() => {}));
      const row = await c.db.prepare("SELECT * FROM trash WHERE id=?1").bind(r.id).first(), t = row ? trashOut(row, c.now) : null;
      const gs = t && t.place && t.place.subject === GS_SUBJECT ? await gsCourseMap(c.db) : null;
      if (name === "delete_lesson" && t && t.place.unitId) extra = " Ihre Stunde in der Unterrichtseinheit bleibt ohne Sitzung stehen.";
      return toolText((t ? trashLine(t, (k) => (gs && gs.get(k) ? gs.get(k).short : "")) : "„" + r.title + "“") + " liegt jetzt im Papierkorb von Unterricks (eintrag_id " + r.id + ")." +
        extra + " Die Lehrkraft kann es bis " + trashDay(r.until) + " unter „Papierkorb“ mit einem Klick wiederherstellen (oder du mit restore_from_trash); danach wird es endgültig gelöscht.",
        { eintrag_id: r.id, art: r.kind, titel: r.title, wiederherstellbar_bis: new Date(r.until).toISOString() });
    }
    case "list_trash": {
      const list = await trashList(c.db, c.now);
      const live = list.filter((t) => !t.expired);
      if (!live.length) return toolText("Der Papierkorb ist leer.", { eintraege: [] });
      const gs = live.some((t) => t.place && t.place.subject === GS_SUBJECT) ? await gsCourseMap(c.db) : null;
      const label = (k) => (gs && gs.get(k) ? gs.get(k).short : "");
      const rows = live.map((t) => ({ eintrag_id: t.id, art: t.kind, titel: t.title, ort: trashLine(t, label), gelöscht: new Date(t.deletedAt).toISOString(),
        wiederherstellbar_bis: new Date(t.until).toISOString(), sitzung: t.lessonId, einheit: t.unitId }));
      return toolText("Im Papierkorb von Unterricks (Gelöschtes der letzten " + TRASH_DAYS + " Tage, neueste zuerst):\n" +
        live.map((t, i) => "- eintrag_id " + t.id + ": " + rows[i].ort + " – gelöscht am " + trashDay(t.deletedAt) + (t.by === "lehrkraft" ? " von der Lehrkraft (Ausfall)" : "") + ", wiederherstellbar bis " + trashDay(t.until)).join("\n"),
        { eintraege: rows });
    }
    case "restore_from_trash": {
      const r = await restoreTrash(c, String(a.eintrag_id || ""), "claude");
      const gs = r.entry.place && r.entry.place.subject === GS_SUBJECT ? await gsCourseMap(c.db) : null;
      return toolText(trashLine(r.entry, (k) => (gs && gs.get(k) ? gs.get(k).short : "")) + " ist wiederhergestellt." + (r.notes.length ? " " + r.notes.join(" ") : "") +
        (r.target.lessonId ? " Sitzung: " + r.target.lessonId + " (get_lesson)." : r.target.unitId ? " Einheit: " + r.target.unitId + " (get_unit)." : ""),
        { eintrag_id: r.entry.id, ...(r.target.lessonId ? { lesson_id: r.target.lessonId } : {}), ...(r.target.unitId ? { unit_id: r.target.unitId } : {}) });
    }
    case "link_feibeitsblatt": {
      const l = await getLesson(c.db, a.lesson_id);
      if (l.subject === GS_SUBJECT) return toolError("In der Grundschule gibt es keine Feibeitsblätter.");
      const code = normalizeCode(a.code);
      if (!isValidCode(code)) return toolError("Das ist kein gültiger Feibeitsblatt-Code (6 Zeichen, z. B. AEH-4VY) – nimm ihn aus get_lesson, nie erfinden.");
      // bekannt aus einer Sitzung? (Titel, Finale eines Escape-Rooms) – das Feibeitsblatt selbst prüft Unterricks hier nicht (dafür braucht es das Passwort der Lehrkraft)
      const known = await c.db.prepare("SELECT title, kind FROM fb_sheets WHERE code=?1 ORDER BY created_at DESC LIMIT 1").bind(code).first();
      if (known && known.kind === "escape") return toolError("Das Feibeitsblatt " + formatCode(code) + " ist das Finale eines Escape-Rooms – die Schüler:innen erreichen es nur über den Tunnel des Raums; es lässt sich nicht als Material verknüpfen.");
      const titel = typeof a.titel === "string" ? a.titel.trim() : "";
      if (!known && !titel) return toolError("Den Code " + formatCode(code) + " kennt Unterricks aus keiner Sitzung – gib mit titel an, wie das Blatt heißt (nur, wenn die Lehrkraft dir den Code genannt hat).");
      const sheet = await linkSheet(c.db, l.id, code, titel || known.title, c.now);
      const again = ((await sheetsAgainStmt(c.db, l).all()).results || []).some((x) => x.code === code && x.again);
      return toolText("Feibeitsblatt „" + sheet.title + "“ (Code " + formatCode(code) + ") ist mit der Sitzung verknüpft." +
        (again ? " Es ist auch mit einer früheren Sitzung dieses Kurses verknüpft: Die Schüler:innen sehen es unter „Material“ als „wieder gebraucht“ und können mit ihrer Zwischenstand-PDF darin weiterarbeiten oder es ohne Zwischenstand (z. B. wer gefehlt hat) mit dem Code öffnen."
          : " Mit einer früheren Sitzung dieses Kurses ist es nicht verknüpft – die Schüler:innen sehen es wie jedes Feibeitsblatt unter „Material“.") +
        " Steht in der Präsentation eine Materialfolie mit seinem Titel, erscheint es bei den Schüler:innen erst, wenn diese Folie live gezeigt wird. Das Notfall-Feibeitsblatt legt Unterricks an, sobald die Lehrkraft die Sitzung öffnet.",
        { code, title: sheet.title, again });
    }
    case "get_feibeitsblatt_revision": {
      const r = await revisionForClaude(c.db, String(a.revision_id || ""));
      return r.error ? toolError(r.error) : toolText(r.text);
    }
    case "save_feibeitsblatt_revision": {
      const r = await saveRevisionFromClaude(c.db, String(a.revision_id || ""), a, c.now);
      return r.error ? toolError(r.error) : toolText(r.text, r.structured);
    }
    case "save_feibeitsblatt_edit": {
      const r = await saveEditRevision(c.db, String(a.revision_id || ""), a, c.now);
      return r.error ? toolError(r.error) : toolText(r.text, r.structured);
    }
    case "request_feibeitsblatt_edit": {
      const l = await getLesson(c.db, a.lesson_id);
      if (l.subject === GS_SUBJECT) return toolError("In der Grundschule gibt es keine Feibeitsblätter.");
      const r = await requestEditFromClaude(c.db, l, a, c.now);
      return r.error ? toolError(r.error) : toolText(r.text, r.structured);
    }
    case "propose_feibeitsblatt": {
      const l = await getLesson(c.db, a.lesson_id);
      if (l.subject === GS_SUBJECT) return toolError("In der Grundschule gibt es keine Feibeitsblätter.");
      // Bilder, PDF-Dateien und YouTube-Videos (Nachtrag 37): geprüft gegen die Dateien dieser Sitzung, bevor etwas gespeichert wird
      const media = await fbDraftMedia(c.db, l, Array.isArray(a.aufgaben) ? a.aufgaben : []);
      if (media.error) return toolError(media.error);
      // Infokästen, Checkliste und Musterlösung (Nachtrag 66) stehen an den Aufgaben; Informationen zur Sachlage und Fachbegriffe am Blatt
      const d = await insertDraft(c.db, a.lesson_id, { title: a.titel, tasks: media.tasks, infokaesten_ende: a.infokaesten_ende, sachlage: a.sachlage, fachbegriffe: a.fachbegriffe }, "claude", c.now);
      // die Kennung steht im Text (nicht nur in structuredContent): eine Station der Selbstlern-Phase verweist mit entwurf_id darauf (Prüfbefund)
      return toolText("Entwurf gespeichert (" + d.data.tasks.length + (d.data.tasks.length === 1 ? " Aufgabe" : " Aufgaben") + ", entwurf_id " + d.id + "). Die Lehrkraft prüft ihn in der Plattform unter „Feibeitsblatt“ und legt das Blatt dort an." +
        media.notes.map((x) => " " + x).join("") + fbWippeNote(d.data) + fbCheckNote(d.data), { draft_id: d.id });
    }
  }
  return null;
}

/* Nachtrag 71: wo Unterricks die Bewertungsaufgabe hinter einer Argumentationswippe eingefügt hat (die Nummern der übrigen Aufgaben verschieben sich) */
function fbWippeNote(d) {
  const at = d.tasks.flatMap((t, i) => (t.answer && t.answer.type === "wippe" && d.tasks[i + 1] && d.tasks[i + 1].waage ? [i + 1] : []));
  return at.map((n) => " Hinter der Argumentationswippe (Aufgabe " + n + ") steht die Bewertungsaufgabe (Aufgabe " + (n + 1) + ") mit dem Infokasten „So bewertest du eine Frage“, einer Waage und dem Video „Operatoren in der Sekundarstufe II: Bewerten“.").join("");
}
/* Nachtrag 66: was im Entwurf zu Checkliste und Lösungsteil fehlt – ein Satz für Claude (ohne Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback) */
function fbCheckNote(d) {
  const open = fbCheckOpen(d), sol = fbHasSolution(d), list = (ns) => (ns.length === 1 ? "Aufgabe " + ns[0] : "den Aufgaben " + ns.slice(0, -1).join(", ") + " und " + ns[ns.length - 1]);
  const parts = [];
  if (open.length) parts.push("Zu " + list(open) + " fehlt die checkliste – ohne sie gibt es dort im Feibeitsblatt kein KI-Feedback. Ergänze sie mit einem neuen Entwurf (die Lehrkraft kann sie sonst nach dem Anlegen von der KI des Feibeitsblatts vorschlagen lassen).");
  else if (fbHasChecklist(d)) parts.push("Checkliste: zu jeder Text- und Tabellenaufgabe vorhanden.");
  if (!sol) parts.push("Ein Lösungsteil (musterloesung, sachlage, fachbegriffe) fehlt noch – ohne ihn enthält die Lösungs-PDF der Schüler:innen nur die Checkliste.");
  return " " + parts.join(" ");
}

/* Material eines Feibeitsblatt-Entwurfs außer Text (Nachtrag 37): bilder/pdfs (Dateien DIESER Sitzung, file_id) und videos (nur YouTube) prüfen und ins
   Format des Entwurfs bringen (images {file, mode, alt}, files {file}, videos {id, start, title}) → {tasks, notes} oder {error}. Erlaubt sind Dateien für
   Schüler:innen, nur für die Lehrkraft (Entscheidung der Lehrkraft: mit Warnhinweis – z. B. ein PDF nur für das Feibeitsblatt) und der Druckliste; nie
   Präsentation, Archiv, Bildkarten, Notizen oder das Notfall-Feibeitsblatt. Gestaltete PDFs dürfen noch auf den Druck warten (die Lehrkraft legt das Blatt
   erst danach an); Größen prüft der Browser beim Anlegen noch einmal (die PDF einer neuen Gestaltung kennt ihre Größe erst nach dem Druck). */
async function fbDraftMedia(db, l, tasks) {
  const has = (t, k) => t && Array.isArray(t[k]) && t[k].length;
  if (!tasks.some((t) => has(t, "bilder") || has(t, "pdfs") || has(t, "videos"))) return { tasks, notes: [] };
  const rows = (await db.prepare("SELECT id, area, kind, name, mime, size, html, html_at, pdf_at, status, source, cards, notes_of FROM files WHERE lesson_id=?1").bind(l.id).all()).results || [];
  const byId = new Map(rows.map((f) => [f.id, f]));
  const teacherOnly = new Set(), pending = new Set();
  let images = 0, pdfBytes = 0, nImg = 0, nPdf = 0, nVid = 0;
  const out = [];
  for (const [i, t] of tasks.entries()) {
    const where = "Aufgabe " + (i + 1) + ": ";
    // file_id → Datei dieser Sitzung, die ins Feibeitsblatt darf (sonst eine Meldung für Claude)
    const fileOf = (id, what) => {
      const f = byId.get(String(id || ""));
      if (!f) return { error: where + what + " " + id + " ist keine Datei dieser Sitzung – nimm die file_id aus get_lesson (Abschnitte „Weitere Dateien der Sitzung“ und „Gestaltete Materialien“)." };
      const problem = fbFileProblem(f);
      if (problem) return { error: where + "„" + f.name + "“ lässt sich nicht ins Feibeitsblatt übernehmen (" + problem + ")." };
      if (f.area === "teacher") teacherOnly.add(f.name);
      return { f };
    };
    const task = { ...t, images: [], files: [], videos: [] };
    for (const b of has(t, "bilder") ? t.bilder : []) {
      const r = fileOf(b && b.file_id, "Bild"); if (r.error) return r;
      if (r.f.html != null || !/^image\//.test(String(r.f.mime || ""))) return { error: where + "„" + r.f.name + "“ ist kein Bild – PDF-Dateien gehören in pdfs." };
      task.images.push({ file: r.f.id, mode: b.anzeige === "klein" ? "thumb" : "inline", alt: b.beschreibung || "" });
    }
    for (const id of has(t, "pdfs") ? t.pdfs : []) {
      const r = fileOf(id, "PDF-Datei"); if (r.error) return r;
      if (r.f.html == null && r.f.mime !== "application/pdf") return { error: where + "„" + r.f.name + "“ ist keine PDF-Datei" + (/^image\//.test(String(r.f.mime || "")) ? " – Bilder gehören in bilder." : ".") };
      if (r.f.html != null && (r.f.status !== "ready" || !r.f.pdf_at || (r.f.html_at || 0) > r.f.pdf_at)) pending.add(r.f.name);
      else if ((r.f.size || 0) > FB_MEDIA.fileBytes) return { error: where + "„" + r.f.name + "“ ist zu groß für das Feibeitsblatt (höchstens 6 MB je PDF-Datei)." };
      pdfBytes += r.f.size || 0;
      task.files.push({ file: r.f.id });
    }
    for (const [k, v] of (has(t, "videos") ? t.videos : []).entries()) {
      const y = parseYouTube(v && v.url);
      if (y.error) return { error: where + "Video " + (k + 1) + ": " + y.error + " Videos anderer Seiten setzt du als Link ins Material ([Titel](https://…))." };
      task.videos.push({ id: y.id, ...(y.start ? { start: y.start } : {}), ...(v.titel ? { title: v.titel } : {}) });
    }
    if (task.images.length > FB_MEDIA.imagesPerTask || task.files.length > FB_MEDIA.filesPerTask || task.videos.length > FB_MEDIA.videosPerTask)
      return { error: where + "höchstens " + FB_MEDIA.imagesPerTask + " Bilder, " + FB_MEDIA.filesPerTask + " PDF-Dateien und " + FB_MEDIA.videosPerTask + " Videos je Aufgabe." };
    images += task.images.length; nImg += task.images.length; nPdf += task.files.length; nVid += task.videos.length;
    delete task.bilder; delete task.pdfs;
    out.push(task);
  }
  if (images > FB_MEDIA.imagesPerSheet) return { error: "Höchstens " + FB_MEDIA.imagesPerSheet + " Bilder je Feibeitsblatt (Speichergrenze des Feibeitsblatts)." };
  if (pdfBytes > FB_MEDIA.sheetFileBytes) return { error: "Die PDF-Dateien sind zusammen zu groß für ein Feibeitsblatt (höchstens 20 MB je Blatt)." };
  const count = (n, one, many) => n + " " + (n === 1 ? one : many);
  const notes = ["Material außer Text: " + [nImg && count(nImg, "Bild", "Bilder"), nPdf && count(nPdf, "PDF-Datei", "PDF-Dateien"), nVid && count(nVid, "YouTube-Video", "YouTube-Videos")].filter(Boolean).join(", ") +
    " – Unterricks überträgt " + (nImg + nPdf ? "die Dateien beim Anlegen ins Feibeitsblatt" : "sie beim Anlegen") + "."];
  if (teacherOnly.size) notes.push("Achtung: " + [...teacherOnly].map((n) => "„" + n + "“").join(", ") + (teacherOnly.size === 1 ? " liegt" : " liegen") + " bei „Nur für die Lehrkraft“ – im Feibeitsblatt sehen sie alle Schüler:innen mit dem Code. Nie Lösungen oder Vorlesetexte einbauen; der Entwurf zeigt der Lehrkraft denselben Hinweis.");
  if (pending.size) notes.push([...pending].map((n) => "„" + n + "“").join(", ") + (pending.size === 1 ? " wird" : " werden") + " noch als PDF gedruckt – die Lehrkraft kann das Blatt anlegen, sobald der Druck fertig ist (das geschieht von selbst, wenn die Sitzung geöffnet ist).");
  return { tasks: out, notes };
}

/* ---------- Transport ---------- */
const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message, data) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });

async function handleRpc(c, msg) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return rpcError(msg && msg.id, -32600, "Invalid Request");
  const isNote = msg.id === undefined || msg.id === null;
  const params = msg.params && typeof msg.params === "object" ? msg.params : {};
  const meta = params._meta && typeof params._meta === "object" ? params._meta : null;
  const reqVersion = meta && meta["io.modelcontextprotocol/protocolVersion"];
  const modern = typeof reqVersion === "string";
  if (modern && reqVersion !== MODERN) return rpcError(msg.id, -32022, "Unsupported protocol version", { supported: [MODERN, ...LEGACY], requested: reqVersion });
  const done = (result) => (isNote ? null : rpcResult(msg.id, modern ? { resultType: "complete", ...result, _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO } } : result));
  switch (msg.method) {
    case "initialize": {
      const v = LEGACY.includes(params.protocolVersion) ? params.protocolVersion : LEGACY[0];
      return done({ protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
    }
    case "server/discover":
      return done({ supportedVersions: [MODERN, ...LEGACY], capabilities: { tools: {} }, instructions: INSTRUCTIONS, ttlMs: 3600000, cacheScope: "private" });
    case "notifications/initialized": case "notifications/cancelled": return null;
    case "ping": return done({});
    case "tools/list": return done({ tools: TOOLS, ...(modern ? { ttlMs: 600000, cacheScope: "private" } : {}) });
    case "tools/call": {
      // entfernte Werkzeuge (ältere Chats): eine verständliche Meldung statt „unbekannt“ – save_substitute_plan seit der Selbstlern-Phase (Nachtrag 29)
      if (!TOOLS.some((t) => t.name === params.name) && params.name !== "save_substitute_plan") return rpcError(msg.id, -32602, "Unbekanntes Werkzeug: " + String(params.name).slice(0, 60));
      try { return done(await callTool(c, params.name, params.arguments)); }
      catch (e) { return done(toolError(e instanceof HttpError || e instanceof Error ? e.message : "Fehler")); }
    }
    default:
      if (isNote) return null;
      return rpcError(msg.id, -32601, "Method not found");
  }
}

async function checkToken(c, token) {
  const key = "mcp:" + (await hmac(requireSecret(c.env), "mcpip|" + c.ip));
  if (await lockedFor(c.db, key, c.now)) throw new HttpError(429, "locked", "Zu viele ungültige Zugriffe.");
  const s = await getSetting(c.db, "mcp");
  if (!token || !s || !s.hash || !timingSafeEqual(await sha256Hex("mcp|" + token), s.hash)) {
    await registerFail(c.db, key, LOCKS.mcp, c.now);
    throw new HttpError(401, "unauthorized", "Ungültiger Connector-Schlüssel.");
  }
}

export async function routeMcp(c, pathToken) {
  const h = /^Bearer\s+(\S+)\s*$/i.exec(c.request.headers.get("authorization") || "");
  const token = pathToken || (h && h[1]) || "";
  if (c.request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  try { await checkToken(c, token); }
  catch (e) { return new Response(JSON.stringify(rpcError(null, -32001, e.message)), { status: e.status || 401, headers: { "Content-Type": "application/json" } }); }
  let body;
  try { body = JSON.parse(await c.request.text()); } catch { return Response.json(rpcError(null, -32700, "Parse error"), { status: 400 }); }
  const out = Array.isArray(body) ? (await Promise.all(body.slice(0, 20).map((m) => handleRpc(c, m)))).filter(Boolean) : await handleRpc(c, body);
  if (!out || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202 });
  return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

/* ---------- Verwaltung des Connector-Schlüssels (Lehrkraft) ---------- */
export async function routeMcpGet(c) {
  await requireTeacher(c);
  const s = await getSetting(c.db, "mcp");
  return json({ ok: true, active: !!(s && s.hash), createdAt: (s && s.createdAt) || null });
}
export async function routeMcpCreate(c) {
  await requireTeacher(c);
  const token = randomToken(32);
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|" + token), createdAt: c.now });
  const origin = new URL(c.request.url).origin;
  return json({ ok: true, token, url: origin + "/mcp/" + token, headerUrl: origin + "/mcp" });
}
export async function routeMcpDelete(c) {
  await requireTeacher(c);
  await setSetting(c.db, "mcp", {});
  return json({ ok: true });
}
export { cleanLine };
