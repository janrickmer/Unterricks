// lessons.js – Unterrichtssitzungen (Lehrkraft): anlegen, planen (Chat), Schulportal-Eintrag, Feibeitsblatt-Entwürfe und -Verknüpfungen.
import { HttpError, bad, json, readJson, randomId, generateCode, cleanText, cleanLine, isId, isDate, isObj } from "./lib.js";
import { cleanWebUrl, cleanCopies, cleanCodeSlides, cleanSlideNotes, NOTES_LIMITS, slidePhasesData, cardPrintsOf, CARD_REFS_MAX, CARD_PRINT } from "../public/shared.js";
import { requireTeacher } from "./auth.js";
import { callTask, PROVIDERS } from "./ai.js";
import { getUnit, unitOut, unitSessions, withLater, paramsCal, reviseRows } from "./units.js";
import { loadSubjectConfigs } from "./bases.js";
import { deleteNotfallFiles } from "./files.js";
import { forgetLessonTrash, TRASH_MS } from "./trash.js";
import { courseEntry, courseRef } from "./courses.js";
import { entryStmt, entryOf, entryForNew, courseIdSql, getCourse, lessonMembers, neighbourSql, courseIdOf } from "./classes.js";
import { gsCourseStmt, gsCourseOut } from "./gs.js";
import {
  isValidClass, isValidSubject, isValidCode, normalizeCode, greetingText, planningSystemPrompt, portalMessages, feibeitsblattMessages,
  chatTranscript, extractJsonObject, validatePortalData, renderPortalEntry, normalizeFbDraft, isIsoDate, hasStop, gradeKey, isClockTime, printFileName, printCourse, GS_SUBJECT,
  planRefs, replacePlanRefs, parentOpensAt, stopParts, planFingerprint, PLAN_FINGERPRINT_STALE, TEACHER_SUMMARY_MAX, savedSinceDecision, lessonTimes, isAnalogClass, hasTermCards,
  portalPhases, isCourseClass,
} from "../public/shared.js";
import { unitContext, STOP_CHOICE_TEXT, stopChatSection, freeDayOn, schoolOf, rowNumber, withStarts } from "../public/planning.js";
import { loadCalendar, assertNotFree } from "./freedays.js";
import { loadCompetences } from "./competences.js";
import { applicableList } from "../public/competences.js";
import { validateBring, cleanBring, bringStore, bringRead, BRING_REV_SQL } from "../public/bring.js";
import { selbstlernHomeworkNow } from "../public/selbstlern.js";
import { videoSlidesData } from "../public/videoslides.js";
import { pollSlidesData } from "../public/polls.js";
import { collectSlidesData } from "../public/collects.js";
import { wippeSlidesData } from "../public/wippe.js";
import { tafelSlidesData, tafelPhotosData } from "../public/tafellib.js";
import { cleanShareText, shareTextOf, shareTextStore } from "../public/sharelib.js";
import { teacherPlanOf, teacherPlanStore, cleanTeacherPlanPhases, teacherPlanFromBody, TEACHER_PLAN_LIMITS } from "../public/teacherplan.js";
import { gsStepsFromBody, gsStepsStore, gsStepsOf, gsStepsAnchorErrors, GS_STEPS_TITLE } from "../public/gssteps.js";
import { checkGsStepFiles } from "./gssteps.js";
import { revealsOf, revealLast, REVEAL_REF_SQL, REVEAL_REF_RE, REVEAL_LIMITS, REVEAL_ABSENT, materialGate, revealEndRefs } from "../public/reveal.js";
import { validateTerms, cleanTerms, termsStore, termsRead, TERMS_REV_SQL, TERMS_ONLY_GYM, termsAnchorErrors, termsOpen } from "../public/terms.js";
import { phaseTextsOf, phaseTextsStore, cleanPhaseTexts, contentsState, CONTENTS_SOURCE } from "../public/phasetexts.js";
import { KNOWLEDGE_MAX, KNOWLEDGE_TITLE, KNOWLEDGE_ONLY_GYM, hasKnowledge } from "../public/knowledge.js";
import { contentsAfterPortal, contentsDueRow, contentsLater } from "./contents.js";
import { schoolMismatchText } from "../public/unitfile.js";

export const LIMITS = { title: 200, topic: 500, ideas: 20000, homework: 10000, portal: 30000, message: 30000, answer: 100000, textMaterial: 200000, parentSummary: 800, parentNote: 2000, teacherSummary: TEACHER_SUMMARY_MAX, teacherKnowledge: KNOWLEDGE_MAX };

export const lessonOut = (r, extra = {}) => ({
  id: r.id, subject: r.subject, klass: r.klass, title: r.title, topic: r.topic, durationMin: r.duration_min ?? null, date: r.lesson_date || null, startTime: r.start_time || null, studentAi: r.student_ai === undefined || r.student_ai === null ? true : !!r.student_ai,
  ideas: r.ideas, homework: r.homework || "", code: r.code, unitId: r.unit_id || null, unitRow: r.unit_row || null, courseId: r.course_id || null, portal: r.portal, portalVersion: r.portal_version, portalUpdatedAt: r.portal_updated_at ?? null, portalSource: r.portal_source || null,
  createdAt: r.created_at, updatedAt: r.updated_at, portalCopied: r.portal_copied || null,
  // Zusammenfassung der Sitzung für die Lehrkraft (Nachtrag 21) – nur in Routen der Lehrkraft (lessonOut gibt es nur dort)
  teacherSummary: r.teacher_summary || "", teacherSummaryAt: r.teacher_summary_at ?? null, teacherSummaryPlan: r.teacher_summary_plan || null,
  // Absatz für die Weitergabe an Kolleg:innen (Nachtrag 39; nur Lehrkraft): was passiert, zentrale Kompetenz, Ziel
  shareText: shareTextOf(r.share_text),
  // Kurzplan für die Lehrkraft (Nachtrag 42; nur Lehrkraft – „Ich bin jetzt im Unterricht“): {phases:[{n, steps}], plan, at} | null
  teacherPlan: teacherPlanOf(r.teacher_plan),
  // gezeigte Materialfolien und Freigaben von Hand (Nachtrag 44; nur Lehrkraft): {seen:[{k, at}], refs:[{r, at}]} – die Seiten zeigen, welches Material noch wartet
  reveals: revealsOf(r.reveals),
  // Gegenstände zum Mitbringen (Nachtrag 28, beide Schulformen; nur Lehrkraft) und ihr Stand (Schutz vor Überschreiben)
  ...bringOut(r),
  // Fachbegriffe dieser Sitzung (Nachtrag 44/47; Gymnasium ab Jg. 5 – Karteikarten für die Schüler:innen) und ihr Stand (Schutz vor Überschreiben)
  ...(hasTermCards(r.klass) ? termsOut(r) : {}),
  // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3; Gymnasium Jg. 5 bis Q4, nur Lehrkraft): Text, Stand und Fingerabdruck der Planung beim Speichern
  ...(hasKnowledge(r.klass) ? { teacherKnowledge: r.teacher_knowledge || "", teacherKnowledgeAt: r.teacher_knowledge_at ?? null, teacherKnowledgePlan: r.teacher_knowledge_plan || null } : {}),
  // Grundschule: Inhalt und Hinweis für die Eltern, Ausfall-Eintrag, ob es einen Elternlink gibt (nie der Link selbst)
  ...(r.subject === GS_SUBJECT ? { parentSummary: r.parent_summary || "", parentNote: r.parent_note || "", cancelled: !!r.cancelled, hasParentLink: !!r.parent_hash } : {}), ...extra,
});
function bringOut(r) { const b = bringRead(r.bring); return { bring: b.items, bringRev: b.rev }; }
function termsOut(r) { const t = termsRead(r.terms); return { terms: t.items, termsRev: t.rev }; }
/* Listen mit eigenem Stand im JSON (Mitbringen, Fachbegriffe): der Stand zählt in derselben Anweisung weiter (json_set … '$.rev') */
const REV_SQL = { bring: BRING_REV_SQL, terms: TERMS_REV_SQL };
const setCol = (k, i) => k + "=" + (REV_SQL[k] ? "json_set(?" + (i + 2) + ", '$.rev', " + REV_SQL[k] + " + 1)" : "?" + (i + 2));
export const printProps = (f) => ({ copies: f.print_copies || 1, duplex: f.print_duplex !== 0, color: f.print_color === 1 });
/* Kurs im Dateinamen der Druckliste (Nachtrag 32): Fach und Klasse der Sitzung, in der Grundschule Jahrgang, Religion und Fachname des Kurses – als EINE
   zusätzliche Spalte derselben Abfrage (JSON; nie eine eigene Anweisung je Datei). Für Abfragen „… FROM files“ ohne Alias (getFile, FILE_COLS, Druckaufträge). */
export const PRINT_COURSE_COL = "(SELECT json_object('s', l.subject, 'k', l.klass, 'g', g.grade, 'r', g.religion, 'n', g.subject_name) FROM lessons l " +
  "LEFT JOIN gs_courses g ON l.subject='" + GS_SUBJECT + "' AND g.id = l.klass WHERE l.id = files.lesson_id) AS print_course";
/* Kurs einer Dateizeile mit PRINT_COURSE_COL („PoWi8“, „Reli4“ …; ohne die Spalte bzw. ohne Sitzung "") */
export function rowCourse(f) {
  let o = null;
  try { o = f && typeof f.print_course === "string" ? JSON.parse(f.print_course) : null; } catch {}
  return o && typeof o === "object" ? printCourse(o.s, o.k, o.g == null ? null : { grade: o.g, religion: o.r, subject_name: o.n }) : "";
}
/* Name einer Datei auf der Druckliste: course = Kurs, sonst aus der Spalte print_course der Zeile */
export const printNameOf = (f, course) => printFileName({ name: f.name, ...printProps(f), course: course != null ? course : rowCourse(f) });
/* steht die Datei auf der Druckliste „Von der Lehrkraft auszudrucken“? area print immer; Grundschule: PDFs der Kinder mit „Auch ausdrucken“ und Bildkarten
   mit Druckangaben (Nachtrag 31 – Bildkarten bleiben Dateien der Lehrkraft, print_copies NULL = nicht auf der Liste) */
export const onPrintList = (f) => f.area === "print" || (f.print_copies != null && (f.area === "student" || (f.area === "teacher" && f.cards != null)));
export const codeSlidesOf = (f) => { try { return cleanCodeSlides(JSON.parse(f.code_slides || "[]"), f.pages || 0); } catch { return []; } };
/* Phasen der Folien (Nachtrag 34): {pdf, hand, auto} – nur Lehrkraft (fileOut, …/slides); Schüler:innen bekommen sie nie */
export const slidePhasesOf = (f) => slidePhasesData(f.slide_phases, f.pages || 0);
/* Videofolien (Nachtrag 38): {pdf, hand} – für die Lehrkraft (fileOut, …/slides); Schüler:innen bekommen nach der Stunde nur den Link der Folien, die sie sehen */
export const videoSlidesFileOf = (f) => videoSlidesData(f.video_slides, f.pages || 0);
/* Umfragefolien (Nachtrag 46): {pdf, hand} – nur für die Lehrkraft (fileOut, …/slides); die Schüler:innen bekommen die Umfrage live über das Durable Object */
export const pollSlidesFileOf = (f) => pollSlidesData(f.poll_slides, f.pages || 0);
/* Wortwolken- und Textbündelfolien (Nachtrag 54): {pdf, hand} – nur für die Lehrkraft (fileOut, …/slides); die Schüler:innen bekommen die Sammlung live über das Durable Object */
export const collectSlidesFileOf = (f) => collectSlidesData(f.collect_slides, f.pages || 0);
/* Wippe- und Plenums-Folien (Nachtrag 70): {pdf, hand} – nur für die Lehrkraft (fileOut, …/slides); die Schüler:innen bekommen Wippe und Plenum live über das Durable Object */
export const wippeSlidesFileOf = (f) => wippeSlidesData(f.wippe_slides, f.pages || 0);
/* Foto vom Tafelbild (Nachtrag 64): Sicherungsfolien {n, box, std?, title?} und Fotos {n, v, w, h, size, at} – Links auf die Fotos signieren nur eigene Routen
   (worker/files.js); in fileOut nur, wenn es Sicherungsfolien oder Fotos gibt (ältere Präsentationen bleiben, wie sie waren) */
export const tafelFileOf = (f) => ({ slides: tafelSlidesData(f.tafel_slides, f.pages || 0), photos: tafelPhotosData(f.tafel_photos, f.pages || 0) });
/* Ergebnisse der Wortwolken und Textbündel einer Sitzung ändern (Nachtrag 54, lessons.collects) – für alle, die dorthin schreiben: das Durable Object (Ende,
   Ausblenden, Löschen), „Ergebnis löschen“ und das Löschen bzw. Ersetzen einer Präsentation. next(raw) → neuer JSON-Text (null = keine mehr) bzw. undefined (nichts
   zu ändern). Geschrieben wird nur, wenn sich die Spalte seit dem Lesen nicht geändert hat (sonst überschriebe ein Weg das Ergebnis, das ein anderer gerade
   eingetragen hat – das Objekt schriebe es nie wieder) – sonst noch einmal mit dem frischen Stand, höchstens dreimal.
   → "written" | "same" (nichts zu ändern, auch: Sitzung gelöscht) | false (dreimal überholt) */
export async function updateCollectResults(db, lessonId, next) {
  for (let i = 0; i < 3; i++) {
    const row = await db.prepare("SELECT collects FROM lessons WHERE id=?1").bind(lessonId).first();
    if (!row) return "same";
    const old = row.collects ?? null, v = next(old);
    if (v === undefined || v === old) return "same";
    const r = await db.prepare("UPDATE lessons SET collects=?2 WHERE id=?1 AND collects IS ?3").bind(lessonId, v, old).run();
    if (r && r.meta && r.meta.changes) return "written";
  }
  return false;
}
/* Freigeschaltete Argumentationswippen einer Sitzung ändern (Nachtrag 70, lessons.wippes) – wie updateCollectResults bedingt geschrieben (das Durable Object und das
   Löschen einer Präsentation schreiben dorthin). → "written" | "same" | false */
export async function updateWippeUnlocks(db, lessonId, next) {
  for (let i = 0; i < 3; i++) {
    const row = await db.prepare("SELECT wippes FROM lessons WHERE id=?1").bind(lessonId).first();
    if (!row) return "same";
    const old = row.wippes ?? null, v = next(old);
    if (v === undefined || v === old) return "same";
    const r = await db.prepare("UPDATE lessons SET wippes=?2 WHERE id=?1 AND wippes IS ?3").bind(lessonId, v, old).run();
    if (r && r.meta && r.meta.changes) return "written";
  }
  return false;
}
/* Spalten einer Dateiliste ohne Claudes Gestaltung (html bis 1,5 MB je Material – nur '' als Kennzeichen „gestaltet“) */
export const FILE_COLS = "id, lesson_id, area, kind, name, mime, size, CASE WHEN kind IN ('text','link') THEN text END AS text, pages, status, source, created_at, updated_at, " +
  "fb_code, fb_sig, shown_until, cut_size, code_slides, slide_phases, video_slides, poll_slides, collect_slides, wippe_slides, tafel_slides, tafel_photos, print_copies, print_duplex, print_color, html_at, pdf_at, render_error, CASE WHEN html IS NULL THEN NULL ELSE '' END AS html, " +
  "release_after, released_at, " +   // Musterlösung einer Selbstlern-Phase (Nachtrag 63)
  "CASE WHEN html IS NOT NULL THEN substr(text, 1, 6000) END AS design_text, cards, card_pages, card_img_at, " +
  // Notizen der Präsentation (Nachtrag 20): nur Zahl und Stand – den Text selbst liefert GET …/notes bzw. …/slides
  "CASE WHEN json_valid(notes) THEN json_array_length(notes, '$.slides') ELSE 0 END AS notes_n, CASE WHEN json_valid(notes) THEN json_extract(notes, '$.rev') END AS notes_rev, clean_size, notes_of, " + PRINT_COURSE_COL;
/* Notizen der Lehrkraft zu den Folien (Nachtrag 20): files.notes = {v:1, rev, slides:[{n, items}]} – tolerant gelesen */
export function notesData(f) {
  let o = null;
  try { o = typeof f.notes === "string" ? JSON.parse(f.notes) : f.notes; } catch {}
  const rev = o && Number.isInteger(o.rev) && o.rev >= 0 ? o.rev : 0;
  return { rev, slides: cleanSlideNotes(o && o.slides, f.pages || NOTES_LIMITS.slides) };
}
const notesInfo = (f) => (f.notes_n !== undefined ? { n: Number(f.notes_n) || 0, rev: Number(f.notes_rev) || 0 } : (() => { const d = notesData(f); return { n: d.slides.length, rev: d.rev }; })());
/* Bildkarten (Grundschule): files.cards als JSON {v:1, texts, share, rev} – gelesen tolerant (null = keine Bildkarten) */
export const MAX_CARD_TEXT = 1200;
export function cardData(f) {
  if (!f || f.cards == null) return null;
  let o = null;
  try { o = typeof f.cards === "string" ? JSON.parse(f.cards) : f.cards; } catch {}
  if (!o || typeof o !== "object") o = {};
  return { v: 1, texts: Array.isArray(o.texts) ? o.texts.slice(0, 40).map((t) => String(t == null ? "" : t).slice(0, MAX_CARD_TEXT)) : [], share: o.share === true, rev: Number.isInteger(o.rev) && o.rev >= 0 ? o.rev : 0 };
}
// Stand der PDF, aus dem die Kartenbilder stammen müssen (gestaltet: Zeitpunkt des Drucks; hochgeladen: Anlegezeit)
export const cardVersion = (f) => (f.pdf_at != null ? f.pdf_at : f.created_at);
const cardsOut = (f) => { const d = cardData(f), v = cardVersion(f);
  return { texts: d.texts, share: d.share, rev: d.rev, pages: f.card_pages || 0, current: f.card_img_at != null && f.card_img_at === v && (f.card_pages || 0) > 0, version: v }; };
export const fileOut = (f, withText = true) => ({
  id: f.id, area: f.area, kind: f.kind, name: f.name, mime: f.mime, size: f.size, pages: f.pages ?? null, status: f.status, source: f.source || null,
  fbCode: f.fb_code || null, fbSig: f.fb_sig || null, ...(f.area === "presentation" ? { shownUntil: f.shown_until ?? null, cut: !!f.cut_size, codeSlides: codeSlidesOf(f), phases: slidePhasesOf(f), videos: videoSlidesFileOf(f), polls: pollSlidesFileOf(f), collects: collectSlidesFileOf(f), wippes: wippeSlidesFileOf(f),
    // Notizen (nur Zahl und Stand) und die Fassung ohne Notizen für Schüler:innen (cleanNeeded: die hochgeladene PDF trägt Anhänge/Notizen)
    ...(() => { const ni = notesInfo(f); return { notes: ni.n, notesRev: ni.rev, cleanNeeded: f.clean_size != null, cleanReady: f.clean_size > 0 }; })(),
    // Foto vom Tafelbild (Nachtrag 64): Sicherungsfolien und Fotos (ohne Links) – nur, wenn es welche gibt
    ...(() => { const t = tafelFileOf(f); return t.slides.length || t.photos.length ? { tafel: t } : {}; })() } : {}),
  ...(f.notes_of ? { notesOf: f.notes_of } : {}),
  // Musterlösung einer Selbstlern-Phase (Nachtrag 63): für die Schüler:innen erst ab dem Beginn der nächsten Sitzung (solutionNext in GET …/lessons/:id) bzw. von Hand freigegeben
  ...(f.release_after ? { solution: { releasedAt: f.released_at ?? null } } : {}),
  ...(onPrintList(f) ? { print: printProps(f), printName: printNameOf(f) } : {}),
  createdAt: f.created_at, ...(withText && f.kind === "text" ? { text: f.text || "" } : {}), ...(f.kind === "link" ? { url: f.text || "" } : {}),
  // von Claude gestaltet (HTML → PDF): ob die PDF zur aktuellen Gestaltung passt und die letzte Meldung des Druckers
  // text = Klartext der Gestaltung (gekürzt) für die Prompts (z. B. Präsentation)
  ...(f.cards != null ? { cards: cardsOut(f) } : {}),
  ...(f.html != null ? { design: { outdated: !f.pdf_at || (f.html_at || 0) > f.pdf_at, error: f.render_error || null, htmlAt: f.html_at || null, pdfAt: f.pdf_at || null,
    text: String(f.design_text != null ? f.design_text : f.text || "").slice(0, 6000) } } : {}),
});
const msgOut = (m) => ({ id: m.id, role: m.role, content: m.content, model: m.model || null, mode: m.mode || null, createdAt: m.created_at });
const draftOut = (d) => { let data = null; try { data = JSON.parse(d.data); } catch {} return { id: d.id, data, source: d.source, status: d.status, sheetCode: d.sheet_code || null, createdAt: d.created_at, updatedAt: d.updated_at }; };

export async function getLesson(db, id) {
  if (!isId(id)) throw new HttpError(404, "not_found", "Diese Sitzung gibt es nicht (mehr).");
  const r = await db.prepare("SELECT * FROM lessons WHERE id=?1").bind(id).first();
  if (!r) throw new HttpError(404, "not_found", "Diese Sitzung gibt es nicht (mehr).");
  return r;
}

/* Kontext für KI und Prompts aus der Datenbank */
export async function lessonCtx(db, lesson, now = Date.now()) {
  const gs = lesson.subject === GS_SUBJECT;
  const [files, sheets, ce, gc] = await db.batch([
    gs ? db.prepare(GS_CTX_FILES + " WHERE lesson_id=?1 AND area NOT IN ('archive','presentation') ORDER BY created_at").bind(lesson.id)
      : db.prepare("SELECT name, area, kind, pages, substr(text, 1, 6000) AS text FROM files WHERE lesson_id=?1 AND status='ready' AND notes_of IS NULL AND source IS NOT '" + CONTENTS_SOURCE + "' ORDER BY created_at").bind(lesson.id),
    db.prepare("SELECT code, title FROM fb_sheets WHERE lesson_id=?1 ORDER BY created_at").bind(lesson.id),
    entryStmt(db, { subject: lesson.subject, klass: lesson.klass, courseId: lesson.course_id }, now),
    ...(gs ? [gsCourseStmt(db, lesson.klass)] : []),
  ]);
  const entry = entryOf(ce), classSize = entry ? entry.size : null;   // Schülerzahl der Klasse bzw. des Kurses
  if (gs) return gsLessonCtx(db, lesson, files.results || [], classSize, gsCourseOut((gc.results || [])[0]));
  let unit = null;
  // mit dem Kalender der Schule (Termine nach dem Ende der Einheit in den Regeln zum Zwischenstopp)
  if (lesson.unit_id) { try { const [u, cal] = await Promise.all([getUnit(db, lesson.unit_id), loadCalendar(db)]); unit = unitOut(u, {}, cal); } catch {} }
  const cfg = (await loadSubjectConfigs(db))[lesson.subject] || { gradeNotes: {} };
  return {
    lessonId: lesson.id, subject: lesson.subject, klass: lesson.klass,
    lesson: { title: lesson.title, topic: lesson.topic, durationMin: lesson.duration_min, date: lesson.lesson_date, startTime: lesson.start_time || null, ideas: lesson.ideas, homework: lesson.homework || "" },
    materials: (files.results || []).filter((f) => f.area !== "archive").map((f) => ({ name: f.name, area: f.area, kind: f.kind, pages: f.pages, text: f.text || "" })),
    sheets: sheets.results || [], portal: lesson.portal,
    unit, unitText: unit ? unitContext(unit, lesson.unit_row) : "", gradeNote: (cfg.gradeNotes || {})[gradeKey(lesson.klass)] || "", classSize,
  };
}
/* Grundschule: alle Dateien der Sitzung (auch noch nicht gedruckte) mit Kennung – für Verweise im Verlaufsplan und die Elternansicht */
export const GS_CTX_FILES = "SELECT id, lesson_id, name, area, kind, mime, pages, status, source, cards, card_pages, card_img_at, pdf_at, html_at, render_error, created_at, " +
  "print_copies, print_duplex, print_color, (html IS NOT NULL) AS designed, substr(text, 1, 6000) AS text FROM files";
async function gsLessonCtx(db, lesson, files, classSize, course) {
  let unit = null;
  if (lesson.unit_id) { try { const [u, cal] = await Promise.all([getUnit(db, lesson.unit_id), loadCalendar(db)]); unit = unitOut(u, {}, cal); } catch {} }
  return {
    lessonId: lesson.id, subject: lesson.subject, klass: lesson.klass, course,
    lesson: { title: lesson.title, topic: lesson.topic, durationMin: lesson.duration_min, date: lesson.lesson_date, startTime: lesson.start_time || null, ideas: lesson.ideas,
      homework: lesson.homework || "", parentSummary: lesson.parent_summary || "", parentNote: lesson.parent_note || "" },
    materials: files.map((f) => ({ id: f.id, name: f.name, area: f.area, kind: f.kind, mime: f.mime, pages: f.pages, status: f.status, text: f.text || "" })), files,
    sheets: [], portal: lesson.portal, unit, unitText: unit ? unitContext(unit, lesson.unit_row) : "", gradeNote: "", classSize,
  };
}
export async function chatMessages(db, lessonId, limit = 200) {
  const r = await db.prepare("SELECT * FROM (SELECT id, role, content, model, mode, created_at FROM chat WHERE lesson_id=?1 ORDER BY id DESC LIMIT ?2) ORDER BY id").bind(lessonId, limit).all();
  return r.results || [];
}

function lessonFields(body, partial) {
  const f = {};
  if (!partial || body.title !== undefined) f.title = cleanLine(body.title, LIMITS.title);
  if (!partial || body.topic !== undefined) f.topic = cleanLine(body.topic, LIMITS.topic);
  if (!partial || body.ideas !== undefined) f.ideas = cleanText(body.ideas, LIMITS.ideas);
  if (!partial || body.homework !== undefined) f.homework = cleanText(body.homework, LIMITS.homework).trim();
  if (!partial || body.durationMin !== undefined) {
    const d = body.durationMin === null || body.durationMin === "" || body.durationMin === undefined ? null : Number(body.durationMin);
    if (d !== null && (!Number.isInteger(d) || d < 5 || d > 600)) throw bad("Die Dauer muss zwischen 5 und 600 Minuten liegen.");
    f.duration_min = d;
  }
  if (partial && body.studentAi !== undefined) f.student_ai = body.studentAi ? 1 : 0;
  // Grundschule: „Inhalt der Unterrichtsstunde“ und „Hinweis der Lehrkraft“ für die Elternansicht
  if (partial && body.parentSummary !== undefined) f.parent_summary = cleanText(body.parentSummary, LIMITS.parentSummary).trim();
  if (partial && body.parentNote !== undefined) f.parent_note = cleanText(body.parentNote, LIMITS.parentNote).trim();
  // Zusammenfassung der Sitzung für die Lehrkraft (Nachtrag 21): zu lang → Meldung statt still zu kürzen (Claude soll sie selbst kürzen)
  if (partial && body.teacherSummary !== undefined) {
    const t = cleanText(body.teacherSummary).trim();
    if (t.length > LIMITS.teacherSummary) throw bad("Die Zusammenfassung der Sitzung für die Lehrkraft ist zu lang (" + t.length + " Zeichen, höchstens " + LIMITS.teacherSummary + ") – bitte kürzen.");
    f.teacher_summary = t;
  }
  // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3): wie die Zusammenfassung – zu lang → Meldung statt still zu kürzen; ob die Sitzung zum Gymnasium gehört,
  // prüft updateLesson (hier ist die Klasse nicht bekannt)
  if (partial && body.teacherKnowledge !== undefined) {
    if (typeof body.teacherKnowledge !== "string") throw bad("Das „" + KNOWLEDGE_TITLE + "“ ist ein Text (leer = löschen).");
    const t = cleanText(body.teacherKnowledge).trim();
    if (t.length > LIMITS.teacherKnowledge) throw bad("Das „" + KNOWLEDGE_TITLE + "“ ist zu lang (" + t.length + " Zeichen, höchstens " + LIMITS.teacherKnowledge + ") – bitte kürzen.");
    f.teacher_knowledge = t;
  }
  // Absatz für die Weitergabe (Nachtrag 39): {passiert, kompetenz, ziel}; alle leer bzw. null = löschen; zu lang → Meldung statt still zu kürzen
  if (partial && body.shareText !== undefined) {
    try { f.share_text = cleanShareText(body.shareText, true); } catch (e) { throw bad(e.message); }
  }
  // Kurzplan für die Lehrkraft (Nachtrag 42): [{n, steps}] (der Connector prüft kurzplan_lehrkraft vorher genauso); [] bzw. null = löschen. Streng wie im
  // Connector (Befund der Gegenprüfung): je Phase 1–3 Texte mit je höchstens 240 Zeichen – Ungültiges → 400, nie still gekürzt. Speicherform mit
  // Fingerabdruck der Planung und Zeitpunkt setzt updateLesson
  if (partial && body.teacherPlan !== undefined) {
    if (body.teacherPlan !== null && !Array.isArray(body.teacherPlan)) throw bad("Der Kurzplan für die Lehrkraft ist eine Liste [{n, steps}].");
    const raw = body.teacherPlan || [];
    if (raw.length > TEACHER_PLAN_LIMITS.phases) throw bad("Der Kurzplan für die Lehrkraft hat zu viele Phasen (höchstens " + TEACHER_PLAN_LIMITS.phases + ").");
    try { f.teacher_plan = teacherPlanFromBody(raw); } catch (e) { throw bad("Der Kurzplan für die Lehrkraft ist ungültig: " + e.message); }
  }
  // „Ablauf Schritt für Schritt“ (Nachtrag 61, Grundschule): [{k, n, p, t, card?, file?}] (der Connector prüft save_unterrichtsablauf vorher genauso); [] bzw. null =
  // löschen. Streng wie im Connector – Ungültiges → 400, nie still gekürzt. Ob es eine Sitzung der Grundschule ist, die Anker im Verlaufsplan, die Dateien und die
  // Speicherform (Fingerabdruck des Verlaufsplans, Zeitpunkt) prüft bzw. setzt updateLesson
  if (partial && body.gsSteps !== undefined) {
    if (body.gsSteps !== null && !Array.isArray(body.gsSteps)) throw bad("Der „" + GS_STEPS_TITLE + "“ ist eine Liste [{k, n, p, t, card, file}] ([] bzw. null löscht ihn).");
    try { f.gs_steps = gsStepsFromBody(body.gsSteps || []); } catch (e) { throw bad("Der „" + GS_STEPS_TITLE + "“ ist ungültig: " + e.message); }
  }
  // Gegenstände zum Mitbringen (Nachtrag 28): die ganze Liste [{item, note}] – geprüft wie im Browser (bring.js), Fehler als Meldung statt still zu kürzen
  if (partial && body.bring !== undefined) {
    try { f.bring = bringStore(validateBring(body.bring)); } catch (e) { throw bad(e.message); }
  }
  // Fachbegriffe dieser Sitzung (Nachtrag 44, Teil 3): die ganze Liste [{term, definition}] – 3 bis 8 oder [] (löschen), geprüft wie im Browser (terms.js);
  // Fehler als Meldung statt still zu kürzen. Ob die Sitzung zur Oberstufe gehört, prüft updateLesson (hier ist die Klasse nicht bekannt)
  if (partial && body.terms !== undefined) {
    try { f.terms = termsStore(validateTerms(body.terms)); } catch (e) { throw bad(e.message); }
  }
  // Beginn (Uhrzeit, freiwillig): ohne ihn sehen Schüler:innen weder Hausaufgabe noch Präsentation (siehe lessonTimes)
  if (!partial || body.startTime !== undefined) {
    const t = body.startTime === undefined || body.startTime === null ? "" : String(body.startTime).trim();
    if (t && !isClockTime(t)) throw bad("Bitte die Uhrzeit im Format 07:45 angeben.");
    f.start_time = t || null;
  }
  // Datum ist Pflicht (Vorgabe der Lehrkraft) und bleibt änderbar, z. B. bei Krankheit
  if (!partial || body.date !== undefined) {
    if (!body.date) throw bad("Bitte das Datum wählen, an dem die Sitzung stattfindet.");
    if (!isDate(body.date) || !isIsoDate(body.date)) throw bad("Ungültiges Datum.");
    f.lesson_date = body.date;
  }
  return f;
}

/* Eine Sitzung anlegen. Mit Einheit trägt sie deren Klasse und Eintrag (klass, course_id), geschrieben in derselben Anweisung (docs/umbau/DATENMODELL.md 3.4); ohne Einheit den Eintrag
   des Schuljahres ihres Datums. In der Grundschule ist course_id immer der Kurs */
export async function createLesson(db, body, now) {
  const gs = body.subject === GS_SUBJECT;
  if (gs) await courseRef(db, body.subject, body.klass);   // Grundschulkurs muss existieren
  else {
    if (!isValidSubject(body.subject)) throw bad("Bitte eines der drei Fächer wählen.");
    if (!isValidClass(body.klass)) throw bad("Bitte eine gültige Klasse wählen.");
  }
  const f = lessonFields(body, false);
  if (f.lesson_date) await assertNotFree(db, f.lesson_date, body.subject);   // nie an einem unterrichtsfreien Tag der Schule (Nachtrag 24)
  if (!f.title) f.title = f.topic || "Sitzung vom " + new Date(now).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
  const id = randomId(8), loose = !gs && !body.unitId ? await entryForNew(db, { subject: body.subject, klass: body.klass, date: f.lesson_date }, now) : null;
  const klass = "COALESCE((SELECT klass FROM units WHERE id=?11), ?3)", course = gs ? klass : loose ? courseIdSql("?2", "?15", "?16") : "(SELECT course_id FROM units WHERE id=?11)";
  for (let i = 0; i < 8; i++) {
    const code = generateCode();
    const r = (await db.batch([...(loose ? loose.stmts : []), db.prepare("INSERT INTO lessons(id, subject, klass, course_id, title, topic, duration_min, lesson_date, ideas, homework, code, unit_id, unit_row, created_at, updated_at, start_time) " +
      "VALUES(?1, ?2, " + klass + ", " + course + ", ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13, ?14) ON CONFLICT(code) DO NOTHING")
      .bind(id, body.subject, body.klass, f.title, f.topic, f.duration_min, f.lesson_date, f.ideas, f.homework, code, body.unitId || null, body.unitRow || null, now, f.start_time, ...(loose ? loose.key : []))])).pop();
    if (r.meta && r.meta.changes) {
      const l = await getLesson(db, id);
      // Begrüßung des Planungschats – in der Grundschule gibt es keinen Chat (geplant wird mit Claude)
      if (!gs) await db.prepare("INSERT INTO chat(lesson_id, role, content, model, created_at) VALUES(?1, 'assistant', ?2, 'begruessung', ?3)")
        .bind(id, greetingText({ subject: l.subject, klass: l.klass, durationMin: f.duration_min }), now).run();
      return l;
    }
  }
  throw new Error("Kein freier Sitzungscode gefunden");
}

/* Viele Sitzungen auf einmal (aus einer Unterrichtseinheit): wenige Datenbankaufrufe statt zwei je Sitzung (Free-Plan: höchstens
   50 Abfragen je Aufruf; ein db.batch zählt als eine). base = {subject, klass, topic, unitId}; items = [{title, date, durationMin, startTime, unitRow}].
   Klasse und Eintrag (klass, course_id) kommen in derselben Anweisung aus der Einheit */
export async function createLessonsBulk(db, base, items, now) {
  let pending = items.map((it) => ({ ...it, id: randomId(8) }));
  const done = [];
  for (let attempt = 0; attempt < 4 && pending.length; attempt++) {
    const rows = pending.map((it) => ({ id: it.id, code: generateCode(), title: cleanLine(it.title, LIMITS.title) || "Sitzung", date: it.date, min: it.durationMin ?? null, row: it.unitRow || null, time: isClockTime(it.startTime) ? it.startTime : null }));
    const [, sel] = await db.batch([
      db.prepare("INSERT INTO lessons(id, subject, klass, course_id, title, topic, duration_min, lesson_date, ideas, homework, code, unit_id, unit_row, created_at, updated_at, start_time) " +
        "SELECT json_extract(x.value,'$.id'), ?1, COALESCE(u.klass, ?2), CASE WHEN ?1='" + GS_SUBJECT + "' THEN COALESCE(u.klass, ?2) ELSE u.course_id END, json_extract(x.value,'$.title'), ?3, json_extract(x.value,'$.min'), " +
        "json_extract(x.value,'$.date'), '', '', json_extract(x.value,'$.code'), ?4, json_extract(x.value,'$.row'), ?5, ?5, json_extract(x.value,'$.time') " +
        "FROM json_each(?6) x LEFT JOIN units u ON u.id=?4 WHERE true ON CONFLICT DO NOTHING").bind(base.subject, base.klass, cleanLine(base.topic, LIMITS.topic), base.unitId || null, now, JSON.stringify(rows)),
      db.prepare("SELECT id FROM lessons WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(?1))").bind(JSON.stringify(rows.map((r) => ({ id: r.id })))),
    ]);
    const ok = new Set((sel.results || []).map((r) => r.id));
    done.push(...pending.filter((x) => ok.has(x.id)));
    // nicht eingefügt: Code zufällig schon vergeben (neuer Versuch mit neuem Code) oder Zeile hat schon eine Sitzung (eindeutiger Index)
    pending = pending.filter((x) => !ok.has(x.id)).map((x) => ({ ...x, id: randomId(8) }));
  }
  if (done.length && base.subject !== GS_SUBJECT) {   // Grundschule: kein Planungschat, also keine Begrüßung
    await db.prepare("INSERT INTO chat(lesson_id, role, content, model, created_at) SELECT json_extract(value,'$.id'), 'assistant', json_extract(value,'$.g'), 'begruessung', ?2 FROM json_each(?1)")
      .bind(JSON.stringify(done.map((x) => ({ id: x.id, g: greetingText({ subject: base.subject, klass: base.klass, durationMin: x.durationMin ?? null }) }))), now).run();
  }
  return done.length;
}

export async function routeLessonsList(c) {
  await requireTeacher(c);
  const u = new URL(c.request.url);
  const subject = u.searchParams.get("subject"), klass = u.searchParams.get("klass"), school = u.searchParams.get("school"), course = u.searchParams.get("course");
  const recent = Math.min(50, Number.parseInt(u.searchParams.get("recent"), 10) || 0);   // die zuletzt geänderten beider Schulen („Zuletzt bearbeitet“)
  let q = "SELECT l.id, l.subject, l.klass, l.course_id, l.title, l.topic, l.lesson_date, l.duration_min, l.code, l.unit_id, l.unit_row, l.created_at, l.updated_at, length(l.portal) > 0 AS has_portal, " +
    "(SELECT s.status FROM substitutes s WHERE s.lesson_id = l.id) AS sub_status, " +
    "(instr(l.portal, '⏸') > 0 AND instr(l.portal, 'Zwischenstopp') > 0) AS has_stop, length(l.homework) > 0 AS has_homework, " +
    "(SELECT COUNT(*) FROM student_access a WHERE a.lesson_id = l.id) AS students, l.start_time, l.cancelled, l.parent_hash IS NOT NULL AS has_link, length(l.parent_summary) > 0 AS has_summary FROM lessons l";
  const args = [], where = [];
  if (recent > 0) where.push("1");
  else if (course !== null) { args.push((await getCourse(c.db, course)).id); where.push("l.course_id=?1"); }   // Sitzungen einer Klasse bzw. eines Kurses in ihrem Schuljahr
  else if (subject === GS_SUBJECT) {   // Sitzungen eines Grundschulkurses
    await courseRef(c.db, subject, klass);
    args.push(klass); where.push("l.subject='gs' AND l.klass=?" + args.length);
  } else if (school === "gs" && !subject) where.push("l.subject='gs'");   // alle Sitzungen der Grundschule
  else {
    // ohne Fach: nur das Gymnasium (Startseite, „Zuletzt bearbeitet“) – die Grundschule hat ihren eigenen Bereich
    if (subject) { if (!isValidSubject(subject)) throw bad("Unbekanntes Fach."); args.push(subject); where.push("l.subject=?" + args.length); }
    else where.push("l.subject <> 'gs'");
    if (klass) { if (!isValidClass(klass)) throw bad("Unbekannte Klasse."); args.push(klass); where.push("l.klass=?" + args.length); }
  }
  q += " WHERE " + where.join(" AND ") + (recent > 0 ? " ORDER BY l.updated_at DESC, l.created_at DESC LIMIT " + recent : " ORDER BY COALESCE(l.lesson_date, '') DESC, l.created_at DESC LIMIT 2000");
  const r = await c.db.prepare(q).bind(...args).all();
  return json({ ok: true, lessons: (r.results || []).map((x) => ({ id: x.id, subject: x.subject, klass: x.klass, title: x.title, topic: x.topic, date: x.lesson_date, durationMin: x.duration_min,
    code: x.code, unitId: x.unit_id || null, unitRow: x.unit_row || null, courseId: x.course_id || null, substitute: x.sub_status || null, createdAt: x.created_at, updatedAt: x.updated_at, hasPortal: !!x.has_portal,
    hasStop: !!x.has_stop, hasHomework: !!x.has_homework, studentCount: x.students || 0, startTime: x.start_time || null,
    ...(x.subject === GS_SUBJECT ? { cancelled: !!x.cancelled, hasParentLink: !!x.has_link, hasSummary: !!x.has_summary } : {}) })) });
}

// Sitzungen entstehen aus einer Unterrichtseinheit („Erst wenn die Einheit geplant ist, kann die Stundenplanung beginnen“)
export async function routeLessonCreate(c) {
  await requireTeacher(c);
  const body = await readJson(c.request, 50000);
  if (!body.unitId) throw bad("Bitte zuerst die Unterrichtseinheit planen; Sitzungen entstehen aus ihren Zeilen.");
  // eigener Termin in der Anfrage: Erst folgt die Zeile der Einheit, gebunden an ihre Version (docs/umbau/DATENMODELL.md 5.1), dann entsteht die Sitzung – so weicht sie nie von ihr ab
  for (let i = 0; i < 3; i++) {
    const u = await getUnit(c.db, body.unitId), rows = JSON.parse(u.rows || "[]"), row = rows.find((r) => r.uid === body.unitRow);
    if (!row) throw bad("Diese Zeile gibt es in der Einheit nicht (mehr).");
    const dup = await c.db.prepare("SELECT id FROM lessons WHERE unit_id=?1 AND unit_row=?2").bind(u.id, row.uid).first();
    if (dup) throw new HttpError(409, "exists", "Zu dieser Zeile gibt es schon eine Sitzung.");
    const own = { title: body.title || row.stundenfrage || u.title, topic: u.title, date: body.date || row.date, durationMin: body.durationMin ?? row.minutes, startTime: body.startTime ?? row.time ?? null };
    const f = lessonFields(own, false), next = { date: f.lesson_date, time: f.start_time, minutes: f.duration_min };
    if (Object.keys(next).some((k) => next[k] !== (row[k] || null))) {
      await assertNotFree(c.db, next.date, u.subject);
      Object.assign(row, next);
      const r = await c.db.prepare("UPDATE units SET rows=?2, revise=COALESCE(?5, revise), version=version+1, updated_at=?3 WHERE id=?1 AND version=?4").bind(u.id, JSON.stringify(rows), c.now, u.version, reviseRows(u.revise, rows) ?? null).run();
      if (!r.meta.changes) continue;   // gerade hat ein anderer Weg die Einheit geändert: noch einmal, mit ihrem neuen Stand
    }
    return json({ ok: true, lesson: lessonOut(await createLesson(c.db, { ...own, subject: u.subject, klass: u.klass, unitId: u.id, unitRow: row.uid }, c.now)) });
  }
  throw new HttpError(409, "unit_conflict", "Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte noch einmal versuchen.");
}

/* Feibeitsblatt aus einer früheren Sitzung wieder gebraucht (Nachtrag 45): dasselbe Blatt ist auch mit einer früheren Sitzung desselben Kurses verknüpft
   (dieselbe Lerngruppe laut neighbourSql, früher nach Datum bzw. am selben Tag nach Beginn; nicht als Finale eines Escape-Rooms, keine
   Ausfall-Einträge) – als Spalte again derselben Abfrage (keine zusätzliche Anweisung). ?1 = Sitzung, ?2 Fach, ?3 Klasse, ?4 Datum, ?5 Beginn (oder NULL), ?6 course_id;
   ohne Datum nie. So lesen die Schüleransicht (worker/student.js) und die Sitzungsseite der Lehrkraft (routeLessonGet). */
export const SHEETS_AGAIN_SQL = "SELECT s.code, s.title, s.kind, s.created_at, EXISTS (SELECT 1 FROM fb_sheets o JOIN lessons p ON p.id = o.lesson_id WHERE o.code = s.code AND o.lesson_id <> s.lesson_id " +
  "AND o.kind <> 'escape' AND " + neighbourSql("p", "?2", "?3", "?6") + " AND p.cancelled = 0 AND p.lesson_date IS NOT NULL AND (p.lesson_date < ?4 OR (p.lesson_date = ?4 AND ?5 IS NOT NULL " +
  "AND p.start_time IS NOT NULL AND p.start_time < ?5))) AS again FROM fb_sheets s WHERE s.lesson_id = ?1 ORDER BY s.created_at";
export const sheetsAgainStmt = (db, l) => db.prepare(SHEETS_AGAIN_SQL).bind(l.id, l.subject, l.klass, l.lesson_date || null, l.start_time || null, courseIdOf(l));

export async function routeLessonGet(c, id) {
  await requireTeacher(c);
  const l = await getLesson(c.db, id);
  const full = new URL(c.request.url).searchParams.get("full") === "1";   // Sicherung: ganzer Planungsverlauf und alle Entwürfe
  const [files, sheets, drafts, students, trash] = await c.db.batch([
    c.db.prepare("SELECT " + FILE_COLS + " FROM files WHERE lesson_id=?1 ORDER BY created_at").bind(id),
    sheetsAgainStmt(c.db, l),   // mit again (Nachtrag 45): auch mit einer früheren Sitzung des Kurses verknüpft
    c.db.prepare("SELECT * FROM fb_drafts WHERE lesson_id=?1 ORDER BY created_at DESC LIMIT ?2").bind(id, full ? 500 : 50),
    c.db.prepare("SELECT COUNT(*) AS n FROM student_access WHERE lesson_id=?1").bind(id),
    // Papierkorb (Nachtrag 74): was Claude aus dieser Sitzung gelöscht hat – die Sitzungsseite nennt es mit einem Link zum Papierkorb
    c.db.prepare("SELECT id, kind, title, deleted_at FROM trash WHERE lesson_id=?1 AND kind IN ('material','fb_draft','fb_link') AND deleted_at>?2 ORDER BY deleted_at DESC LIMIT 20")
      .bind(id, c.now - TRASH_MS),
  ]);
  const messages = await chatMessages(c.db, id, full ? 5000 : 200);
  // nextDate = Fälligkeit der Hausaufgabe (erstes späteres Datum); next = die folgende Sitzung (gleiches Datum zählt mit) für den Hinweis nach einem Zwischenstopp
  const [prev, nextDate, next, { info: course, entry }] = await Promise.all([previousLesson(c.db, l), nextLessonDate(c.db, l), followingLesson(c.db, l), courseEntry(c.db, l.subject, l.klass, { courseId: l.course_id, now: c.now })]);
  // gemischter Kurs (Ev. Religion, Ethik): die Klassen, die mit dem Sitzungscode beitreten – für den Hinweis unter dem Code
  const members = isCourseClass(l.klass) ? { courseMembers: await lessonMembers(c.db, l, entry) } : {};
  // unterrichtsfreie Tage (Nachtrag 24): die Einheit rechnet mit denen ihrer Schule; liegt die Sitzung auf einem, sagt es die Sitzungsseite
  const cal = await loadCalendar(c.db), fday = freeDayOn(l.lesson_date, cal.freeDays, schoolOf(l.subject));
  let unit = null;
  if (l.unit_id) { try { const u = await getUnit(c.db, l.unit_id, true); unit = unitOut(u, unitSessions(u), cal); } catch {} }   // mit ihren Sitzungen (Leupold-Schema)
  const previousStop = await prevStopInfo(c.db, l, prev, unit);
  // Grundschule: PDFs anderer Sitzungen des Kurses, auf die der Verlaufsplan (oder der der vorigen Sitzung) verweist, und die der vorigen Sitzung
  // Grundschule: dazu die Bildkarten des Kurses aus anderen Sitzungen und die Druckangaben dieser Sitzung für die, auf die ihr Verlaufsplan verweist (Nachtrag 31b)
  const gs = l.subject === GS_SUBJECT ? { ...(await gsRefData(c.db, l, prev)), cardPrints: cardPrintsOf(l.card_prints), opensAt: parentOpensAt({ date: l.lesson_date, startTime: l.start_time, durationMin: l.duration_min }) } : {};
  // Material nach dem Zwischenstopp der vorigen Sitzung (Grundschule): die Verweise ihres offenen Teils
  if (previousStop && gs.refFiles) previousStop.openFiles = openFilesOf(previousStop, gs.refFiles);
  const sub = await c.db.prepare("SELECT status, proposal, archive, created_at, updated_at, confirmed_at FROM substitutes WHERE lesson_id=?1").bind(id).first();
  let proposal = null, archive = null;
  if (sub) { try { proposal = JSON.parse(sub.proposal); } catch {} try { archive = sub.archive ? JSON.parse(sub.archive) : null; } catch {} }
  const substitute = sub ? { status: sub.status, proposal, createdAt: sub.created_at, updatedAt: sub.updated_at, confirmedAt: sub.confirmed_at ?? null,
    archive: archive ? { portal: archive.portal || "", homework: archive.homework || "", sheets: archive.sheets || [], files: (archive.files || []).map((f) => f.id),
      fileAreas: Object.fromEntries((archive.files || []).filter((f) => f && f.id).map((f) => [f.id, f.area || ""])), at: archive.at || null } : null } : null;   // fileAreas: ursprünglicher Bereich (Teilen, Nachtrag 39)
  // Selbstlern-Phase (Nachtrag 29, nur Gymnasium): nächste Sitzung mit der Lehrkraft – für den Prompt und die Fälligkeit der Hausaufgabe
  const teacherNext = l.subject !== GS_SUBJECT ? { teacherNextDate: await nextTeacherLessonDate(c.db, l) } : {};
  // … deren aktueller Termin auch im Standardtext der Hausaufgabe (wie bei den Schüler:innen; ein eigener Text bleibt)
  // „Ablauf Schritt für Schritt“ (Nachtrag 61, Grundschule): nur hier – nicht in lessonOut (Antworten von PATCH und update_lesson blieben sonst aufgebläht)
  // Nachtrag 65 (Gymnasium ab Jg. 5): Phasentexte und Stand der PDF „Inhalte dieser Sitzung“ – nur hier (wie gsSteps); nach dem Ende der Sitzung bzw. nach einem
  // gescheiterten Druck gleicht dieser Abruf sie im Hintergrund ab (es gibt keinen Zeitplan)
  if (contentsDueRow({ ...l, sub_status: sub ? sub.status : null }, c.now)) contentsLater(c, id);
  const lo = lessonOut(l, { studentCount: (students.results[0] || {}).n || 0, nextDate, freeDay: fday ? { from: fday.from, to: fday.to, label: fday.label, scope: fday.scope } : null,
    ...(l.subject === GS_SUBJECT ? { gsSteps: gsStepsOf(l.gs_steps) } : {}),
    ...(l.subject !== GS_SUBJECT && hasTermCards(l.klass) ? { phaseTexts: phaseTextsOf(l.phase_texts), contents: contentsState(l.contents) } : {}) });
  if (sub && sub.status === "selbstlern" && lo.homework) lo.homework = selbstlernHomeworkNow(lo.homework, teacherNext.teacherNextDate);
  const fr = files.results || [];
  // Musterlösung einer Selbstlern-Phase (Nachtrag 63): die nächste Sitzung der Lerngruppe – ab ihrem Beginn sehen die Schüler:innen sie (nur mit Musterlösung eine Abfrage mehr)
  const sol = fr.some((f) => f.release_after) ? { solutionNext: await nextSession(c.db, l) } : {};
  return json({ ok: true, lesson: lo, stamp: lessonStamp(l, fr.length, Math.max(0, ...fr.map((f) => f.updated_at || 0)), (sheets.results || []).length, sub),
    previousStop, unit, course, ...members, substitute, ...teacherNext, ...sol, ...gs, messages: messages.map(msgOut),
    nextLesson: next ? { id: next.id, title: next.title, date: next.lesson_date, planned: !!next.planned } : null,
    files: (files.results || []).map((f) => fileOut(f)), sheets: (sheets.results || []).map((s) => ({ code: s.code, title: s.title, kind: s.kind || "", createdAt: s.created_at, ...(s.again ? { again: true } : {}) })),
    drafts: (drafts.results || []).map(draftOut), trash: (trash.results || []).map((t) => ({ id: t.id, kind: t.kind, title: t.title, deletedAt: t.deleted_at })) });
}

/* Stand einer Sitzung (Nachtrag 35, Ansicht für den Unterricht): ändert sich mit dem Schulportal-Eintrag bzw. Verlaufsplan, den Sitzungsdaten (Hausaufgabe …),
   jeder Datei (auch Markierung und Phasen der Präsentation – updated_at), den Feibeitsblättern und der Vertretung. GET …/lessons/:id liefert ihn mit, die
   kleine Abfrage GET …/stamp (vier Anweisungen) nur ihn – ändert er sich, lädt die offene Seite die Sitzung neu. Nachtrag 44: dazu, wann zuletzt Material
   freigegeben wurde (Materialfolie live gezeigt bzw. von Hand) – nur wenn schon einmal, so bleibt der Stand älterer Sitzungen wie bisher. */
export const lessonStamp = (l, nFiles, filesAt, nSheets, sub) =>
  [l.portal_version || 0, l.updated_at || 0, nFiles || 0, filesAt || 0, nSheets || 0, sub ? sub.status + "@" + (sub.updated_at || 0) : "-"].join(".") + (revealLast(l.reveals) ? "~" + revealLast(l.reveals) : "");
export async function routeLessonStamp(c, id) {
  await requireTeacher(c);
  if (!isId(id)) throw new HttpError(404, "not_found", "Diese Sitzung gibt es nicht (mehr).");
  const [l, f, s, sub] = await c.db.batch([
    c.db.prepare("SELECT portal_version, updated_at, reveals FROM lessons WHERE id=?1").bind(id),
    c.db.prepare("SELECT COUNT(*) AS n, MAX(updated_at) AS u FROM files WHERE lesson_id=?1").bind(id),
    c.db.prepare("SELECT COUNT(*) AS n FROM fb_sheets WHERE lesson_id=?1").bind(id),
    c.db.prepare("SELECT status, updated_at FROM substitutes WHERE lesson_id=?1").bind(id),
  ]);
  const row = (l.results || [])[0];
  if (!row) throw new HttpError(404, "not_found", "Diese Sitzung gibt es nicht (mehr).");
  const fr = (f.results || [])[0] || {};
  return json({ ok: true, stamp: lessonStamp(row, fr.n, fr.u, ((s.results || [])[0] || {}).n, (sub.results || [])[0] || null), portalVersion: row.portal_version });
}

/* PDF-Dateien des Kurses aus anderen Sitzungen (eine Abfrage): die der vorigen Sitzung und alle, auf die der Verlaufsplan dieser oder der
   vorigen Sitzung verweist – für die Namen im Verlaufsplan, „PDF-Verweis einfügen …“ und die Elternansicht (refFiles); in derselben Abfrage alle
   Bildkarten des Kurses aus anderen Sitzungen (courseCards, Nachtrag 31b: verweist der Verlaufsplan auf sie, stehen sie auch auf der Druckliste dieser
   Sitzung – die Seite folgt jedem Verweis sofort, auch vor dem Speichern) */
export async function gsRefData(db, l, prev) {
  const ids = [...new Set([...planRefs(l.portal).all, ...(prev ? planRefs(prev.portal).all : [])])].slice(0, 200);
  const r = await db.prepare("SELECT f.id, f.lesson_id, f.name, f.area, f.kind, f.mime, f.size, f.status, f.source, f.pages, f.cards, f.card_pages, f.card_img_at, f.pdf_at, f.html_at, f.render_error, f.created_at, " +
    "(f.html IS NOT NULL) AS designed, CASE WHEN f.html IS NULL THEN NULL ELSE '' END AS html, l.lesson_date, l.start_time AS lesson_start, l.created_at AS lesson_created, l.title AS lesson_title, " +
    "(f.lesson_id=?3 OR f.id IN (SELECT value FROM json_each(?4))) AS in_ref FROM files f JOIN lessons l ON l.id = f.lesson_id " +
    "WHERE l.subject='gs' AND l.klass=?1 AND f.lesson_id<>?2 AND f.kind='file' AND f.mime='application/pdf' AND f.area NOT IN ('archive','presentation') " +
    "AND (f.lesson_id=?3 OR f.id IN (SELECT value FROM json_each(?4)) OR (f.cards IS NOT NULL AND f.area='teacher')) ORDER BY l.lesson_date, f.created_at LIMIT 400").bind(l.klass, l.id, prev ? prev.id : "", JSON.stringify(ids)).all();
  const rows = r.results || [];
  const refFiles = rows.filter((f) => f.in_ref).slice(0, 300).map((f) => ({ id: f.id, name: f.name, lessonId: f.lesson_id, lessonTitle: f.lesson_title || "", date: f.lesson_date || null, lessonStart: f.lesson_start || null, lessonCreatedAt: f.lesson_created ?? null, area: f.area, kind: f.kind, mime: f.mime,
    status: f.status, source: f.source || null, pages: f.pages ?? null, designed: !!f.designed, cards: f.cards, cardPages: f.card_pages ?? null, cardImgAt: f.card_img_at ?? null,
    pdfAt: f.pdf_at ?? null, htmlAt: f.html_at ?? null, createdAt: f.created_at, previous: !!prev && f.lesson_id === prev.id }));
  // Bildkarten wie fileOut (Stand der Gestaltung, Kartenbilder) – ohne die Druckangaben ihrer eigenen Sitzung (hier gelten die dieser Sitzung)
  const courseCards = rows.filter((f) => f.cards != null && f.area === "teacher").map((f) => {
    const o = fileOut(f, false); delete o.print; delete o.printName;
    return { ...o, lessonId: f.lesson_id, lessonTitle: f.lesson_title || "", date: f.lesson_date || null };
  });
  return { refFiles, courseCards };
}
export async function gsRefFiles(db, l, prev) { return (await gsRefData(db, l, prev)).refFiles; }

/* Druckangaben dieser Grundschul-Sitzung für Bildkarten einer ANDEREN Sitzung des Kurses, auf die ihr Verlaufsplan verweist (Nachtrag 31b):
   PUT /api/teacher/lessons/:id/card-prints {fileId, off: true} nimmt sie von der Druckliste dieser Sitzung; {fileId, off: false} nimmt sie wieder auf
   (1x, einseitig, farbig – CARD_PRINT); {fileId, copies?, duplex?, color?} ändert die Druckangaben → {cardPrints}. Nur Bildkarten desselben Kurses
   aus einer anderen Sitzung; deren eigene Druckliste bleibt unberührt. Zwei Anweisungen. */
export async function routeCardPrints(c, id) {
  await requireTeacher(c);
  const l = await getLesson(c.db, id);
  if (l.subject !== GS_SUBJECT) throw bad("Bildkarten gibt es nur in der Grundschule.");
  if (l.cancelled) throw bad("Ein Ausfall-Eintrag hat keine Druckliste.");
  const body = await readJson(c.request, 2000);
  if (!isObj(body) || !isId(body.fileId)) throw bad("Bitte die Bildkarten angeben.");
  const f = await c.db.prepare("SELECT f.id, f.lesson_id, f.cards, f.area, o.subject, o.klass FROM files f JOIN lessons o ON o.id = f.lesson_id WHERE f.id=?1").bind(body.fileId).first();
  if (!f || f.cards == null || f.area !== "teacher" || f.subject !== GS_SUBJECT || f.klass !== l.klass || f.lesson_id === l.id)
    throw new HttpError(404, "not_found", "Diese Bildkarten gibt es in einer anderen Sitzung dieses Kurses nicht (mehr).");
  const all = cardPrintsOf(l.card_prints), cur = all[f.id] && !all[f.id].off ? all[f.id] : { ...CARD_PRINT };
  let next;
  if (body.off === true) next = { off: true };
  else {
    next = { copies: cur.copies, duplex: cur.duplex, color: cur.color };
    if (body.copies !== undefined) { const n = cleanCopies(body.copies); if (!n) throw bad("Bitte eine Anzahl zwischen 1 und 500 angeben."); next.copies = n; }
    if (body.duplex !== undefined) { if (typeof body.duplex !== "boolean") throw bad("Bitte „beidseitig“ oder „einseitig“ wählen."); next.duplex = body.duplex; }
    if (body.color !== undefined) { if (typeof body.color !== "boolean") throw bad("Bitte „schwarz-weiß“ oder „farbig“ wählen."); next.color = body.color; }
  }
  delete all[f.id]; all[f.id] = next;   // zuletzt geändert = zuletzt in der Liste
  const keys = Object.keys(all);
  while (keys.length > CARD_REFS_MAX) delete all[keys.shift()];
  await c.db.prepare("UPDATE lessons SET card_prints=?2, updated_at=?3 WHERE id=?1").bind(l.id, JSON.stringify(all), c.now).run();
  return json({ ok: true, cardPrints: cardPrintsOf(all) });
}

/* Nachbarsitzungen derselben Lerngruppe (nach Datum, bei gleichem Datum nach Anlegezeit). Alle Abfragen hier teilen sich die Bedingung neighbourSql (worker/classes.js):
   ?1 Fach, ?2 Klasse, ?3 course_id dieser Sitzung, ?4 ihre Kennung */
const NEIGHBOUR = neighbourSql("x", "?1", "?2", "?3") + " AND x.id<>?4 AND x.cancelled=0 ";
const neighbourArgs = (l) => [l.subject, l.klass, courseIdOf(l), l.id];
export function previousLesson(db, l) {
  if (!l.lesson_date) return null;
  return db.prepare("SELECT x.id, x.title, x.lesson_date, x.portal, x.portal_version, x.unit_id, x.unit_row, x.terms, x.homework FROM lessons x WHERE " + NEIGHBOUR + "AND x.lesson_date IS NOT NULL " +
    "AND (x.lesson_date < ?5 OR (x.lesson_date = ?5 AND x.created_at < ?6)) ORDER BY x.lesson_date DESC, x.created_at DESC LIMIT 1").bind(...neighbourArgs(l), l.lesson_date, l.created_at).first();
}
// … und die folgende (Gegenstück zu previousLesson) – ob sie schon geplant ist (Eintrag bzw. Verlaufsplan oder ein Stundenentwurf von Claude)
export function followingLesson(db, l) {
  if (!l.lesson_date) return null;
  return db.prepare("SELECT x.id, x.title, x.lesson_date, (length(x.portal) > 0 OR EXISTS(SELECT 1 FROM chat c WHERE c.lesson_id=x.id AND c.mode='claude')) AS planned FROM lessons x " +
    "WHERE " + NEIGHBOUR + "AND x.lesson_date IS NOT NULL AND (x.lesson_date > ?5 OR (x.lesson_date = ?5 AND x.created_at > ?6)) ORDER BY x.lesson_date, x.created_at LIMIT 1")
    .bind(...neighbourArgs(l), l.lesson_date, l.created_at).first();
}

/* ---------- Offener Teil nach einem Zwischenstopp der vorigen Sitzung (Anforderung 13) ----------
 * Entscheidung der Lehrkraft (mit Claude, update_lesson zwischenstopp) in lessons.stop_decision: gilt nur, solange die vorige Sitzung dieselbe ist und
 * ihr Eintrag dieselbe Version hat – wurde der Zwischenstopp inzwischen verschoben oder der Eintrag geändert, ist wieder „noch nicht entschieden“. */
export function stopDecision(l, prev) {
  if (!l || !l.stop_decision || !prev) return null;
  let o = null;
  try { o = JSON.parse(l.stop_decision); } catch {}
  if (!o || typeof o !== "object" || o.v !== 1 || !STOP_CHOICE_TEXT[o.choice] || o.prevId !== prev.id || o.prevVersion !== prev.portal_version) return null;
  return { choice: o.choice, at: Number.isFinite(o.at) ? o.at : null };
}
export const stopDecisionJson = (choice, prev, now) => JSON.stringify({ v: 1, choice, prevId: prev.id, prevVersion: prev.portal_version, at: now });
/* Wann die Planung dieser Sitzung (Schulportal-Eintrag bzw. Verlaufsplan) zuletzt wirklich gespeichert wurde (Nachtrag 26): plan_saved_at (savePortal mit
   plan). Ältere Zeilen (gespeichert, bevor es die Spalte gab): der letzte Eintrag, wenn er von Claude oder der KI kam – diese Quellen speichern immer eine
   Planung; „lehrkraft“ stand auch beim Laden einer Sitzungsdatei und bei der Vertretung. → ms oder null */
export const planSavedAt = (l) => (l.plan_saved_at != null ? l.plan_saved_at : l.portal_source === "claude" || l.portal_source === "ki" ? l.portal_updated_at ?? null : null);
/* Hinweis erledigt (Nachtrag 26): Es gibt eine (noch gültige) Entscheidung und die Planung dieser Sitzung wurde danach – oder im selben Aufruf – gespeichert.
   Gilt sie nicht mehr (Zwischenstopp verschoben, Eintrag der vorigen Sitzung geändert), ist der Hinweis wieder offen. */
export const stopSettled = (l, d) => !!d && d.at != null && savedSinceDecision(d, planSavedAt(l));
/* previousStop (GET lesson, get_lesson, Backup-Chat): null, wenn die vorige Sitzung keinen Zwischenstopp hat. unit = unitOut der Einheit DIESER
   Sitzung (oder null) – liegt die vorige Stunde in einer anderen Einheit, wird diese gelesen (eine Abfrage) und genannt. settled = erledigt (stopSettled):
   die Sitzungsseite zeigt dann keine Karte mehr, Claude fragt ohnehin nicht erneut. */
export async function prevStopInfo(db, l, prev, unit) {
  if (!prev || !hasStop(prev.portal)) return null;
  // Die Regeln zum Zwischenstopp nennen das neue Ende beim Verlängern: Dafür zählt auch, was sich danach am Stundenplan der Klasse ändert (Umbau 3.H4)
  if (unit) Object.assign(unit, await withLater(db, unit));
  const { done, open, note } = stopParts(prev.portal), d = stopDecision(l, prev);
  const same = !!prev.unit_id && !!unit && unit.id === prev.unit_id;
  let u = same ? unit : null, row = null;
  if (prev.unit_id && prev.unit_row && !u) { try { u = unitOut(await getUnit(db, prev.unit_id)); } catch {} }
  if (u && prev.unit_row) {
    const rows = u.rows || [], n = rowNumber(rows, prev.unit_row), r = n ? rows[n - 1] : null;
    if (r) row = { uid: r.uid, n, total: rows.length, stundenfrage: r.stundenfrage || "", ablauf: Array.isArray(r.ablauf) ? r.ablauf : [] };
  }
  // note: Vermerk der Stopp-Zeile (Nachtrag 61, „weiter bei Bildkarte 4“) – nur, wenn es einen gibt; openTerms (Nachtrag 65, Gymnasium): Fachbegriffe der vorigen Sitzung,
  // deren Stelle nach dem Zwischenstopp liegt (den Schüler:innen nicht gezeigt) – nur, wenn es welche gibt; homework (Nachtrag 69): die Hausaufgabe der vorigen Sitzung,
  // wie sie dort eingetragen ist ("" = keine) – Karte „Hinweis: Die letzte Stunde …“, Prompt, get_lesson und Backup-Chat nennen sie
  const openTerms = hasTermCards(l.klass) && prev.terms ? termsOpen(termsRead(prev.terms).items, prev.portal) : [];
  return { id: prev.id, title: prev.title, date: prev.lesson_date, portal: prev.portal, portalVersion: prev.portal_version, done, open, ...(note ? { note } : {}),
    homework: typeof prev.homework === "string" ? prev.homework.trim() : "",
    ...(openTerms.length ? { openTerms: openTerms.map((x) => ({ term: x.term, definition: x.definition, phase: x.phase, point: x.point })) } : {}),
    unitId: prev.unit_id || null, unitRow: same ? prev.unit_row || null : null, sameUnit: same, unitTitle: !same && u ? u.title || (u.plan && u.plan.titel) || "" : null, row, decision: d, settled: stopSettled(l, d) };
}
// Grundschule: PDFs, auf die der offene Teil verweist (aus einer Liste mit {id, name}) – in der Reihenfolge des Verlaufsplans
export const openFilesOf = (ps, files) => { const by = new Map((files || []).map((f) => [f.id, f])); return planRefs(ps.open).all.filter((id) => by.has(id)).map((id) => ({ id, name: by.get(id).name })); };
/* Nachtrag 63: die nächste Sitzung derselben Lerngruppe nach dieser (neighbourSql), nicht ausgefallen, auch eine Selbstlern-Phase;
   später = späteres Datum oder derselbe Tag mit späterem Beginn (nur, wenn beide einen Beginn haben); ohne Datum keine. Dieselbe Anweisung wie „nicht die aktuellste
   Sitzung“ der Schüleransicht (Nachtrag 44, worker/student.js). Ab ihrem Beginn sehen die Schüler:innen die Musterlösung einer Selbstlern-Phase (solutionRelease). */
export const nextSessionStmt = (db, l) => db.prepare("SELECT x.id, x.lesson_date, x.start_time FROM lessons x WHERE " + NEIGHBOUR +
  "AND (x.lesson_date > ?5 OR (x.lesson_date = ?5 AND ?6 IS NOT NULL AND x.start_time > ?6)) ORDER BY x.lesson_date, COALESCE(x.start_time, '') LIMIT 1")
  .bind(...neighbourArgs(l), l.lesson_date || null, l.start_time || null);
// Zeile von nextSessionStmt → {date, startTime} oder null
export const nextSessionOf = (row) => (row && row.lesson_date ? { date: row.lesson_date, startTime: row.start_time || null } : null);
export async function nextSession(db, l) { return l && l.lesson_date ? nextSessionOf(await nextSessionStmt(db, l).first()) : null; }
// Fälligkeit der Hausaufgabe: Datum der nächsten Sitzung (ändert sich mit, wenn Sitzungen verschoben werden)
export async function nextLessonDate(db, l) {
  if (!l.lesson_date) return null;
  const r = await db.prepare("SELECT x.lesson_date FROM lessons x WHERE " + NEIGHBOUR + "AND x.lesson_date > ?5 ORDER BY x.lesson_date LIMIT 1").bind(...neighbourArgs(l), l.lesson_date).first();
  return r ? r.lesson_date : null;
}
/* Nächste Sitzung derselben Lerngruppe MIT der Lehrkraft (Selbstlern-Phase, Nachtrag 29): wie nextLessonDate, aber ohne Sitzungen, in denen sie nicht
   unterrichtet (Selbstlern-Phase oder ältere, bestätigte Vertretung) – bis dorthin sind die Stationen Hausaufgabe; unbekannt → null */
export async function nextTeacherLessonDate(db, l) {
  const n = await nextTeacherLesson(db, l);
  return n ? n.date : null;
}
/* … samt Beginn (Uhrzeit oder null): bis dahin gibt es in einer Selbstlern-Phase Erklär-Chatbot und KI-Begriffshilfe (Teil B, selbstlernAiWindow) */
export async function nextTeacherLesson(db, l) {
  if (!l.lesson_date) return null;
  const r = await db.prepare("SELECT x.lesson_date, x.start_time FROM lessons x WHERE " + NEIGHBOUR + "AND x.lesson_date > ?5 " +
    "AND NOT EXISTS (SELECT 1 FROM substitutes s WHERE s.lesson_id=x.id AND s.status IN ('aktiv','selbstlern')) ORDER BY x.lesson_date, x.start_time LIMIT 1").bind(...neighbourArgs(l), l.lesson_date).first();
  return r ? { date: r.lesson_date, startTime: r.start_time || null } : null;
}

/* Zeile der Einheit zu einer Sitzung, deren Datum, Beginn oder Dauer sich ändert (f = Felder aus lessonFields) → {id, version, rows (mit der geänderten Zeile)} oder null. Was der Zeile
   noch fehlt (Einheiten von vor 3.H2 ohne Datum, Beginn oder Dauer), bekommt sie von der Sitzung, wie sie jetzt gespeichert ist */
async function rowFollows(db, l, f) {
  const u = await db.prepare("SELECT u.id, u.version, u.rows, u.revise, l.lesson_date, l.start_time, l.duration_min FROM units u JOIN lessons l ON l.id=?2 WHERE u.id=?1").bind(l.unit_id, l.id).first();
  let rows = [];
  try { rows = JSON.parse((u && u.rows) || "[]"); } catch {}
  if (!Array.isArray(rows) || !rows.some((r) => r && r.uid === l.unit_row)) return null;
  const row = (r) => ({ ...r, date: f.lesson_date || r.date || u.lesson_date || null, time: f.start_time !== undefined ? f.start_time : (r.date && r.time) || u.start_time || null,
    minutes: f.duration_min !== undefined ? f.duration_min : r.minutes ?? u.duration_min ?? null });
  const next = rows.map((r) => (r && r.uid === l.unit_row ? row(r) : r));
  return { id: u.id, version: u.version, rows: next, revise: reviseRows(u.revise, next.filter(Boolean)) };   // mit einem Datum bleibt sie nach einem Ausfall nicht länger „ohne Termin“ (keep)
}
/* Beginn (und eine fehlende Dauer) für eine Sitzung, die ein neues Datum bekommt und noch keinen hat: der ihrer Zeile, sonst der des Termins, der an diesem Tag laut Stundenplan ihrer
   Einheit noch frei ist (withStarts) → Felder wie aus lessonFields, {} ohne einen solchen Termin */
async function startOn(db, l, f) {
  const u = await db.prepare("SELECT * FROM units WHERE id=?1").bind(l.unit_id).first(), rows = u ? unitOut(u).rows : [], own = rows.find((r) => r && r.uid === l.unit_row);
  if (!own) return {};
  const min = f.duration_min !== undefined ? f.duration_min : l.duration_min ?? own.minutes ?? null, change = (x) => rows.map((r) => (r === own ? { ...r, ...x } : r));
  const r = withStarts(change({ date: f.lesson_date, time: (own.date && own.time) || null, minutes: min }), change({ date: null }), paramsCal(u, await loadCalendar(db), [f.lesson_date]))[rows.indexOf(own)];
  return { ...(r.time ? { start_time: r.time } : {}), ...(f.duration_min === undefined && l.duration_min == null && r.minutes != null ? { duration_min: r.minutes } : {}) };
}
/* Ändern. Folgende Sitzungen werden nie mitverschoben (Entscheidung der Lehrkraft: bei Krankheit gibt es stattdessen die
   Vertretungsalternative); Datum, Beginn und Dauer stehen auch in der Zeile der Unterrichtseinheit – beides ändert sich in EINEM Batch oder gar nicht. */
export async function updateLesson(db, id, body, now) {
  const f = lessonFields(body, true), keys = Object.keys(f);
  if (!keys.length) return { lesson: await getLesson(db, id) };
  if (f.title !== undefined && !f.title) throw bad("Der Titel darf nicht leer sein.");
  const old = await getLesson(db, id);
  if ((f.parent_summary !== undefined || f.parent_note !== undefined) && old.subject !== GS_SUBJECT) throw bad("Nur bei Sitzungen der Grundschule.");
  // „Ablauf Schritt für Schritt“ (Nachtrag 61): nur in der Grundschule (ein Ausfall-Eintrag lehnt ihn unten ab wie jedes andere Feld)
  if (f.gs_steps !== undefined && old.subject !== GS_SUBJECT) throw bad("Den „" + GS_STEPS_TITLE + "“ gibt es nur bei Sitzungen der Grundschule.");
  // Fachbegriffe dieser Sitzung (Nachtrag 44/47): nur am Gymnasium (Jahrgang 5 bis Q4) – in der Grundschule nie gespeichert
  if (f.terms !== undefined && !hasTermCards(old.klass)) throw bad(TERMS_ONLY_GYM);
  // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3): nur am Gymnasium (Jahrgang 5 bis Q4) – in der Grundschule nie gespeichert
  if (f.teacher_knowledge !== undefined && !hasKnowledge(old.klass)) throw bad(KNOWLEDGE_ONLY_GYM);
  // Nachtrag 65: die Stellen der Fachbegriffe (Phase, Stichpunkt) müssen im gespeicherten Schulportal-Eintrag stehen – sonst nichts gespeichert
  if (f.terms !== undefined) {
    const errs = termsAnchorErrors(termsRead(f.terms).items, old.portal);
    if (errs.length) throw bad("Die Fachbegriffe passen nicht zum gespeicherten Schulportal-Eintrag – nichts gespeichert. " + errs.join(" ") +
      " (phase = Nummer der Phase, stichpunkt = der wievielte Stichpunkt dieser Phase ab 1 – Leerzeilen und „⏸ Zwischenstopp“ zählen nicht; 0 bzw. ohne stichpunkt = die Phase allgemein.)");
  }
  // Ausfall-Eintrag (Krankmeldung, Grundschule): nur der Hinweis für die Eltern lässt sich ändern
  if (old.cancelled && keys.some((k) => k !== "parent_note")) throw bad("Bei einem Ausfall-Eintrag lässt sich nur der Hinweis der Lehrkraft für die Eltern ändern.");
  // ohne Termin kein Beginn (docs/umbau/DATENMODELL.md 5.1): Das nächste Speichern der Einheit nähme ihn sonst stillschweigend wieder weg
  if (f.start_time && !f.lesson_date && !old.lesson_date) throw bad("Diese Sitzung hat noch keinen Termin. Bitte zuerst das Datum eintragen, dann den Beginn.");
  // ein neues Datum nie an einem unterrichtsfreien Tag der Schule (Nachtrag 24) – ein bisheriges bleibt, auch wenn es inzwischen frei ist
  const moved = !!f.lesson_date && f.lesson_date !== old.lesson_date;
  if (moved) await assertNotFree(db, f.lesson_date, old.subject);
  // … und nie ohne Beginn, wenn ihr Stundenplan an diesem Tag einen Termin hat (ausdrücklich geleert bleibt er leer)
  if (moved && f.start_time === undefined && !old.start_time && old.unit_id && old.unit_row) Object.assign(f, await startOn(db, old, f));
  if (f.share_text !== undefined) f.share_text = shareTextStore(f.share_text, now);   // mit Zeitpunkt (Stand in der Karte der Einheit)
  // Kurzplan für die Lehrkraft (Nachtrag 42): mit Zeitpunkt und Fingerabdruck der Planung – passt er nicht mehr, kürzt „Ich bin jetzt im Unterricht“ selbst
  if (f.teacher_plan !== undefined) f.teacher_plan = teacherPlanStore(f.teacher_plan, planFingerprint(old.portal), now);
  // „Ablauf Schritt für Schritt“ (Nachtrag 61): die Schritte verweisen auf Phasen und Stichpunkte des gespeicherten Verlaufsplans – passen die Anker nicht oder
  // verweist ein Schritt auf eine Datei, die es im Kurs nicht gibt, wird nichts gespeichert (400 mit allen Meldungen); sonst mit Fingerabdruck des Verlaufsplans und
  // Zeitpunkt. Hinweise (vorlesen ohne Bildkarte, …) gibt updateLesson als gsStepsWarnings zurück (Antwort von save_unterrichtsablauf)
  let gsStepsWarnings = null;
  if (f.gs_steps !== undefined) {
    const steps = f.gs_steps;
    gsStepsWarnings = [];
    if (steps.length) {
      if (!portalPhases(old.portal).length) throw bad("Der Verlaufsplan hat noch keine nummerierten Phasen („**1) …**“) – nichts gespeichert. Speichere zuerst den Verlaufsplan.");
      const errs = gsStepsAnchorErrors(steps, old.portal);
      if (errs.length) throw bad("Der „" + GS_STEPS_TITLE + "“ passt nicht zum gespeicherten Verlaufsplan – nichts gespeichert. " + errs.join(" ") +
        " (phase = Nummer der Phase, stichpunkt = der wievielte Stichpunkt dieser Phase ab 1 – Leerzeilen und „⏸ Zwischenstopp“ zählen nicht.)");
      const chk = await checkGsStepFiles(db, old, steps);
      if (chk.errors.length) throw bad("Der „" + GS_STEPS_TITLE + "“ verweist auf Dateien, die es so nicht gibt – nichts gespeichert. " + chk.errors.join(" "));
      gsStepsWarnings = chk.warnings;
    }
    f.gs_steps = gsStepsStore(steps, planFingerprint(old.portal), now);
  }
  // Zusammenfassung für die Lehrkraft (Nachtrag 21): mit Zeitpunkt und Fingerabdruck der Planung (Hinweis, wenn die Planung danach geändert wird).
  // teacherSummaryBase (Sitzungsseite): Stand, auf dem die Bearbeitung beruht – hat inzwischen jemand anderes (z. B. Claude) gespeichert, meldet der
  // Server 409 statt still zu überschreiben (wie beim Schulportal-Eintrag); ohne Base (Connector, „Meine Fassung speichern“) wird gespeichert
  let guard = "", base;
  if (f.teacher_summary !== undefined) {
    f.teacher_summary_at = f.teacher_summary ? now : null;
    f.teacher_summary_plan = f.teacher_summary ? planFingerprint(old.portal) : null;
    if (body.teacherSummaryBase !== undefined) {
      base = body.teacherSummaryBase;
      if (base !== null && !Number.isInteger(base)) throw bad("Stand der Zusammenfassung fehlt.");
    }
  }
  // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3): wie die Zusammenfassung mit Zeitpunkt und Fingerabdruck der Planung; teacherKnowledgeBase (Karte der
  // Sitzungsseite) = Stand, auf dem die Bearbeitung beruht – hat inzwischen Claude gespeichert, 409 knowledge_conflict statt still zu überschreiben
  let knowBase;
  if (f.teacher_knowledge !== undefined) {
    f.teacher_knowledge_at = f.teacher_knowledge ? now : null;
    f.teacher_knowledge_plan = f.teacher_knowledge ? planFingerprint(old.portal) : null;
    if (body.teacherKnowledgeBase !== undefined) {
      knowBase = body.teacherKnowledgeBase;
      if (knowBase !== null && !Number.isInteger(knowBase)) throw bad("Stand des Fachwissens fehlt.");
    }
  }
  // Gegenstände zum Mitbringen (Nachtrag 28): bringBase (Sitzungsseite) = Stand, auf dem die Änderung beruht – sonst 409 mit der aktuellen Liste;
  // der Stand zählt in derselben Anweisung weiter (BRING_REV_SQL), ohne Base (Connector) wird gespeichert
  // Absatz für die Weitergabe (Nachtrag 39): shareTextBase (Karte der Einheit) = Zeitpunkt des Absatzes, auf dem die Bearbeitung beruht (null = keiner) –
  // hat inzwischen Claude gespeichert, meldet der Server 409 statt still zu überschreiben; ohne Base (Connector) wird gespeichert
  let shareBase;
  if (f.share_text !== undefined && body.shareTextBase !== undefined) {
    shareBase = body.shareTextBase;
    if (shareBase !== null && !Number.isInteger(shareBase)) throw bad("Stand des Absatzes für die Weitergabe fehlt.");
  }
  let bringBase = null;
  if (f.bring !== undefined && body.bringBase !== undefined) {
    bringBase = body.bringBase;
    if (!Number.isInteger(bringBase) || bringBase < 0) throw bad("Stand der Liste „Mitbringen“ fehlt.");
  }
  // Fachbegriffe (Nachtrag 44, Teil 3): termsBase (Sitzungsseite) = Stand, auf dem die Änderung beruht – sonst 409 mit der aktuellen Liste; ohne Base
  // (Connector) wird gespeichert
  let termsBase = null;
  if (f.terms !== undefined && body.termsBase !== undefined) {
    termsBase = body.termsBase;
    if (!Number.isInteger(termsBase) || termsBase < 0) throw bad("Stand der Fachbegriffe fehlt.");
  }
  const cols = Object.keys(f), guards = [], extra = [];
  if (base !== undefined) { extra.push(base); guards.push(" AND teacher_summary_at IS ?" + (cols.length + 2 + extra.length)); }
  if (bringBase !== null) { extra.push(bringBase); guards.push(" AND " + BRING_REV_SQL + "=?" + (cols.length + 2 + extra.length)); }
  if (termsBase !== null) { extra.push(termsBase); guards.push(" AND " + TERMS_REV_SQL + "=?" + (cols.length + 2 + extra.length)); }
  if (shareBase !== undefined) { extra.push(shareBase); guards.push(" AND json_extract(CASE WHEN json_valid(share_text) THEN share_text END, '$.at') IS ?" + (cols.length + 2 + extra.length)); }
  if (knowBase !== undefined) { extra.push(knowBase); guards.push(" AND teacher_knowledge_at IS ?" + (cols.length + 2 + extra.length)); }
  guard = guards.join("");
  const sql = "UPDATE lessons SET " + cols.map(setCol).join(", ") + ", updated_at=?" + (cols.length + 2) + " WHERE id=?1" + guard, args = [id, ...cols.map((k) => f[k]), now, ...extra];
  // nichts gespeichert: Welche Angabe zum Stand (…Base) passte nicht mehr?
  const conflict = async () => {
    const cur = await getLesson(db, id);
    if (bringBase !== null && bringRead(cur.bring).rev !== bringBase) {
      const b = bringRead(cur.bring);
      throw new HttpError(409, "bring_conflict", "Die Liste „Mitbringen“ wurde inzwischen an anderer Stelle geändert.", { current: { items: b.items, rev: b.rev } });
    }
    if (termsBase !== null && termsRead(cur.terms).rev !== termsBase) {
      const t = termsRead(cur.terms);
      throw new HttpError(409, "terms_conflict", "Die Fachbegriffe dieser Sitzung wurden inzwischen an anderer Stelle geändert.", { current: { items: t.items, rev: t.rev } });
    }
    const curShare = shareTextOf(cur.share_text);
    if (shareBase !== undefined && (curShare ? curShare.at : null) !== shareBase)
      throw new HttpError(409, "share_conflict", "Der Absatz für die Weitergabe wurde inzwischen an anderer Stelle geändert (z. B. von Claude).", { current: curShare });
    if (knowBase !== undefined && (cur.teacher_knowledge_at ?? null) !== knowBase)
      throw new HttpError(409, "knowledge_conflict", "Das „" + KNOWLEDGE_TITLE + "“ wurde inzwischen an anderer Stelle geändert (z. B. von Claude).",
        { current: { text: cur.teacher_knowledge || "", at: cur.teacher_knowledge_at ?? null, plan: cur.teacher_knowledge_plan || null } });
    if (base !== undefined && (cur.teacher_summary_at ?? null) !== base)
      throw new HttpError(409, "summary_conflict", "Die Zusammenfassung der Sitzung für die Lehrkraft wurde inzwischen an anderer Stelle geändert.",
        { current: { text: cur.teacher_summary || "", at: cur.teacher_summary_at ?? null, plan: cur.teacher_summary_plan || null } });
  };
  /* Datum, Beginn oder Dauer neu: Die Zeile der Einheit folgt im selben Batch, gebunden an die Version der Einheit (docs/umbau/DATENMODELL.md 5.1). Hat gerade ein anderer Weg die
     Einheit geändert, ändert sich nichts, und es geht mit ihrem neuen Stand noch einmal */
  const follows = old.unit_id && old.unit_row && (moved || (f.duration_min !== undefined && f.duration_min !== old.duration_min) ||
    (f.start_time !== undefined && f.start_time !== (old.start_time || null)));
  let saved = false;
  for (let i = 0; i < 3 && !saved; i++) {
    const u = follows ? await rowFollows(db, old, f) : null, n = args.length;
    const r = u ? (await db.batch([
      db.prepare(sql + " AND EXISTS(SELECT 1 FROM units WHERE id=?" + (n + 1) + " AND version=?" + (n + 2) + ")").bind(...args, u.id, u.version),
      db.prepare("UPDATE units SET rows=?2, revise=COALESCE(?5, revise), version=version+1, updated_at=?3 WHERE id=?1 AND version=?4 AND changes()>0").bind(u.id, JSON.stringify(u.rows), now, u.version, u.revise ?? null),   // changes(): nur, wenn die Sitzung geändert ist
    ]))[0] : await db.prepare(sql).bind(...args).run();
    saved = !!(r.meta && r.meta.changes);
    if (!saved) await conflict();
  }
  if (!saved) throw new HttpError(409, "unit_conflict", "Die Einheit dieser Sitzung wurde inzwischen an anderer Stelle geändert. Bitte noch einmal speichern.");
  return { lesson: await getLesson(db, id), ...(gsStepsWarnings ? { gsStepsWarnings } : {}) };
}
export async function routeLessonPatch(c, id) {
  await requireTeacher(c);
  await getLesson(c.db, id);
  const body = await readJson(c.request, 100000);
  const r = await updateLesson(c.db, id, body, c.now);
  return json({ ok: true, lesson: lessonOut(r.lesson, { nextDate: await nextLessonDate(c.db, r.lesson) }) });
}

/* Schulportal-Eintrag in die Zwischenablage kopiert (Nachtrag 53): der Stand (SHA-256 hex des kopierten Textes, vom Browser) – danach ist das Fenster
   „Schulportal-Eintrag und Hausaufgabe“ zugeklappt, bis sich der Eintrag ändert */
export async function routeLessonPortalCopied(c, id) {
  await requireTeacher(c);
  await getLesson(c.db, id);
  const body = await readJson(c.request, 2000);
  const hash = typeof body.hash === "string" && /^[a-f0-9]{64}$/.test(body.hash) ? body.hash : null;
  if (!hash) throw bad("Ungültiger Stand.");
  await c.db.prepare("UPDATE lessons SET portal_copied=?2 WHERE id=?1").bind(id, hash).run();
  return json({ ok: true, portalCopied: hash });
}

export async function routeLessonDelete(c, id) {
  await requireTeacher(c);
  await getLesson(c.db, id);
  // Dateien in R2 löschen (Präfix der Sitzung), dann die Datensätze
  let cursor;
  do {
    const list = await c.env.FILES.list({ prefix: "l/" + id + "/", cursor, limit: 1000 });
    if (list.objects.length) await c.env.FILES.delete(list.objects.map((o) => o.key));
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  await c.db.batch([
    c.db.prepare("DELETE FROM slides WHERE file_id IN (SELECT id FROM files WHERE lesson_id=?1)").bind(id),
    c.db.prepare("DELETE FROM files WHERE lesson_id=?1").bind(id),
    c.db.prepare("DELETE FROM chat WHERE lesson_id=?1").bind(id),
    c.db.prepare("DELETE FROM student_access WHERE lesson_id=?1").bind(id),
    c.db.prepare("DELETE FROM fb_sheets WHERE lesson_id=?1").bind(id),
    c.db.prepare("DELETE FROM fb_drafts WHERE lesson_id=?1").bind(id),
    c.db.prepare("DELETE FROM substitutes WHERE lesson_id=?1").bind(id),
    c.db.prepare("DELETE FROM lessons WHERE id=?1").bind(id),
  ]);
  try { await c.env.LIVE.get(c.env.LIVE.idFromName(id)).fetch("https://live/reset?beamers=1", { method: "POST" }); } catch {}   // auch verbundene Beamer trennen
  // Papierkorb (Nachtrag 74): Material, Entwürfe und Verknüpfungen dieser Sitzung, die Claude gelöscht hatte, sind ohne sie nicht mehr wiederherstellbar
  try { await forgetLessonTrash(c, id); } catch {}
  return json({ ok: true });
}

/* ---------- Sitzung aus einer Datei übernehmen (public/sessionfile.js) ----------
 * Der Browser hat die Datei gelesen und die Datumsangaben in den Texten schon an diese Sitzung angepasst. Hier: Titel, Thema, Ideen,
 * Hausaufgabe, Zusammenfassung für die Lehrkraft, Schulportal-Eintrag und Planungsverlauf ersetzen; Textmaterial, Links, Druckvorlagen (Text) und Feibeitsblatt-Entwürfe
 * kommen dazu. Datum, Beginn, Dauer, Klasse und Code dieser Sitzung bleiben. Dateien lädt der Browser danach einzeln hoch.
 * Grundschule (Nachtrag 55, Wunsch der Lehrkraft vom 29.11.2026): ebenso – dazu Inhalt und Hinweis für die Eltern; der Verlaufsplan steht im Schulportal-Eintrag
 * (die PDF-Verweise schreibt der Browser nach dem Hochladen der Dateien auf die neuen Kennungen um). Feibeitsblatt-Entwürfe gibt es dort nicht, einen
 * Ausfall-Eintrag füllt keine Datei. from = Schulform der Datei ("gs" | "gym"): eine Sitzung der Grundschule nur in die Grundschule und umgekehrt (ältere
 * Seiten schicken das Feld nicht – am Gymnasium prüft dann nur der Browser, in die Grundschule lädt ohne from nichts). */
export async function routeLessonImport(c, id) {
  await requireTeacher(c);
  const l = await getLesson(c.db, id), gs = l.subject === GS_SUBJECT;
  if (gs && l.cancelled) throw bad("Ein Ausfall-Eintrag lässt sich nicht aus einer Datei füllen.");
  const body = await readJson(c.request, 4_000_000);
  if ((body.from === "gs" || body.from === "gym") && (body.from === "gs") !== gs) throw new HttpError(400, "school_mismatch", schoolMismatchText(body.from === "gs", "Sitzung"));
  // in die Grundschule nur mit ausdrücklicher Herkunft – das Laden dort ist neu, jede Seite, die es kann, schickt from mit
  if (gs && body.from !== "gs") throw new HttpError(400, "school_mismatch", "Eine Sitzung der Grundschule lässt sich nur mit einer Sitzungsdatei der Grundschule füllen – bitte die Seite neu laden und die Datei erneut wählen.");
  const les = isObj(body.lesson) ? body.lesson : {}, f = {};
  if (cleanLine(les.title, LIMITS.title)) f.title = cleanLine(les.title, LIMITS.title);
  if (typeof les.topic === "string") f.topic = cleanLine(les.topic, LIMITS.topic);
  if (typeof les.ideas === "string") f.ideas = cleanText(les.ideas, LIMITS.ideas);
  if (typeof les.homework === "string") f.homework = cleanText(les.homework, LIMITS.homework).trim();
  // Zusammenfassung für die Lehrkraft (Nachtrag 21): kommt mit der Planung aus der Datei (ohne = leer) – ihr Fingerabdruck gehört zum Eintrag aus der Datei;
  // passte sie schon beim Herunterladen nicht mehr zur Planung (teacherSummaryOutdated), bleibt der Hinweis „danach geändert“
  if (typeof les.teacherSummary === "string") {
    f.teacher_summary = cleanText(les.teacherSummary, LIMITS.teacherSummary).trim();
    f.teacher_summary_at = f.teacher_summary ? c.now : null;
    f.teacher_summary_plan = !f.teacher_summary ? null : les.teacherSummaryOutdated === true ? PLAN_FINGERPRINT_STALE
      : planFingerprint(typeof les.portal === "string" ? cleanText(les.portal, LIMITS.portal) : l.portal);
  }
  // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3): kommt wie die Zusammenfassung mit der Planung aus der Datei – nur am Gymnasium (ohne in der Datei = leer;
  // eine Datei der Grundschule hat keines); passte es schon beim Herunterladen nicht mehr zur Planung (teacherKnowledgeOutdated), bleibt der Hinweis „danach geändert“
  if (!gs && hasKnowledge(l.klass) && typeof les.teacherKnowledge === "string") {
    f.teacher_knowledge = cleanText(les.teacherKnowledge, LIMITS.teacherKnowledge).trim();
    f.teacher_knowledge_at = f.teacher_knowledge ? c.now : null;
    f.teacher_knowledge_plan = !f.teacher_knowledge ? null : les.teacherKnowledgeOutdated === true ? PLAN_FINGERPRINT_STALE
      : planFingerprint(typeof les.portal === "string" ? cleanText(les.portal, LIMITS.portal) : l.portal);
  }
  // Gegenstände zum Mitbringen (Nachtrag 28): ersetzen die Liste dieser Sitzung (der Browser hat Datum und Lerngruppe in den Hinweisen angepasst);
  // fremde Daten – Ungültiges entfällt, zu lange Hinweise werden gekürzt (cleanBring)
  if (Array.isArray(les.bring)) f.bring = bringStore(cleanBring(les.bring));
  // Fachbegriffe dieser Sitzung (Nachtrag 44, Teil 3): ersetzen die Liste – nur in einer Sitzung am Gymnasium (sonst gibt es keine Karteikarten; der Browser
  // nennt das im Dialog); fremde Daten: Ungültiges entfällt, Zu-Langes wird gekürzt (cleanTerms)
  if (Array.isArray(les.terms) && hasTermCards(l.klass)) f.terms = termsStore(cleanTerms(les.terms));
  // Phasentexte (Nachtrag 65): kommen mit dem Schulportal-Eintrag aus der Datei (nur Gymnasium; fremde Daten tolerant gelesen, ohne = gelöscht – sie beschrieben die
  // alte Planung); ihr Fingerabdruck gehört zum Eintrag aus der Datei. Die PDF „Inhalte dieser Sitzung“ reist nie mit – sie entsteht in dieser Sitzung neu
  if (!gs && hasTermCards(l.klass) && typeof les.portal === "string") f.phase_texts = phaseTextsStore(cleanPhaseTexts(les.phaseTexts), cleanText(les.portal, LIMITS.portal), c.now);
  // Absatz für die Weitergabe (Nachtrag 39): kommt mit aus der Datei (fremde Daten – gekürzt wie beim Lesen); fehlt er, bleibt der bisherige
  // Absatz für die Weitergabe (Nachtrag 39): ersetzt wie die übrige Planung – null bzw. leer löscht einen bisherigen (er beschriebe die alte Planung)
  if (les.shareText !== undefined) f.share_text = shareTextStore(les.shareText && typeof les.shareText === "object" ? cleanShareText(les.shareText) : null, c.now);
  // Kurzplan für die Lehrkraft (Nachtrag 42): kommt mit der Planung aus der Datei (fremde Daten – tolerant gelesen; ohne = gelöscht, er beschriebe die alte
  // Planung); sein Fingerabdruck gehört zum Eintrag aus der Datei – passte er schon beim Herunterladen nicht mehr (teacherPlanOutdated), bleibt er unpassend
  if (les.teacherPlan !== undefined) f.teacher_plan = teacherPlanStore(cleanTeacherPlanPhases(les.teacherPlan), les.teacherPlanOutdated === true ? PLAN_FINGERPRINT_STALE
    : planFingerprint(typeof les.portal === "string" ? cleanText(les.portal, LIMITS.portal) : l.portal), c.now);
  // „Ablauf Schritt für Schritt“ (Nachtrag 61): reist nicht mit der Datei und beschriebe die alte Planung (seine Verweise zeigen auf Dateien der alten Sitzung) –
  // gelöscht; bis Claude ihn neu schreibt, zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt
  if (gs) f.gs_steps = null;
  // Grundschule: Inhalt der Unterrichtsstunde und Hinweis der Lehrkraft für die Eltern (wie PATCH; Datumsangaben hat der Browser angepasst)
  if (gs && typeof les.parentSummary === "string") f.parent_summary = cleanText(les.parentSummary, LIMITS.parentSummary).trim();
  if (gs && typeof les.parentNote === "string") f.parent_note = cleanText(les.parentNote, LIMITS.parentNote).trim();
  const keys = Object.keys(f), stmts = [];
  if (keys.length) stmts.push(c.db.prepare("UPDATE lessons SET " + keys.map(setCol).join(", ") +
    ", updated_at=?" + (keys.length + 2) + " WHERE id=?1").bind(id, ...keys.map((k) => f[k]), c.now));
  // Planungsverlauf ersetzen (Reihenfolge bleibt: json_each in der Reihenfolge der Liste)
  const chat = (Array.isArray(body.chat) ? body.chat : []).slice(-200).filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ r: m.role, c: cleanText(m.content, LIMITS.answer), m: cleanLine(m.model, 200) || null, o: MODE_HINT[m.mode] !== undefined ? m.mode : null }));
  stmts.push(c.db.prepare("DELETE FROM chat WHERE lesson_id=?1").bind(id));
  if (chat.length) stmts.push(c.db.prepare("INSERT INTO chat(lesson_id, role, content, model, mode, created_at) SELECT ?1, json_extract(value,'$.r'), json_extract(value,'$.c'), json_extract(value,'$.m'), json_extract(value,'$.o'), ?2 FROM json_each(?3)")
    .bind(id, c.now, JSON.stringify(chat)));
  // Grundschule: dort gibt es keine Begrüßung im Planungsverlauf (wie beim Anlegen)
  else if (!gs) stmts.push(c.db.prepare("INSERT INTO chat(lesson_id, role, content, model, created_at) VALUES(?1, 'assistant', ?2, 'begruessung', ?3)").bind(id, greetingText({ subject: l.subject, klass: l.klass, durationMin: l.duration_min }), c.now));
  const area = (a) => (a === "teacher" ? "teacher" : "student"), list = (x, n) => (Array.isArray(x) ? x : []).slice(0, n);
  const texts = list(body.texts, 60).map((t) => ({ a: area(t && t.area), n: cleanLine(t && t.title, 200) || "Material", t: cleanText(t && t.text, LIMITS.textMaterial).trim() })).filter((t) => t.t)
    .map((t) => ({ ...t, s: new TextEncoder().encode(t.t).length }));
  const links = list(body.links, 60).map((t) => ({ a: area(t && t.area), n: cleanLine(t && t.title, 200), u: cleanWebUrl(t && t.url) })).filter((t) => t.u).map((t) => ({ ...t, n: t.n || new URL(t.u).hostname }));
  const prints = list(body.prints, 60).map((t) => ({ n: cleanLine(t && t.title, 200) || "Druckvorlage", t: cleanText(t && t.text, LIMITS.textMaterial).trim(), k: cleanCopies(t && t.copies) || 1, d: t && t.duplex === false ? 0 : 1, co: t && t.color === true ? 1 : 0 }))
    .filter((t) => t.t).map((t) => ({ ...t, s: new TextEncoder().encode(t.t).length }));
  const drafts = [];
  // Bilder und PDF-Dateien eines Entwurfs (Nachtrag 37) verweisen auf Dateien der alten Sitzung – eine Sitzungsdatei trägt keine Dateien, deshalb entfallen
  // sie hier (sonst hieße es im Entwurf „Die Datei gibt es in dieser Sitzung nicht mehr“); YouTube-Videos bleiben. Grundschule: keine Feibeitsblätter
  for (const d of gs ? [] : list(body.drafts, 20)) { try { const nd = normalizeFbDraft(d); for (const t of nd.tasks) { delete t.images; delete t.files; } drafts.push({ d: JSON.stringify(nd) }); } catch {} }
  const ins = "INSERT INTO files(id, lesson_id, area, kind, name, mime, size, text, status, source, print_copies, print_duplex, print_color, created_at, updated_at) ";
  if (texts.length) stmts.push(c.db.prepare(ins + "SELECT lower(hex(randomblob(8))), ?1, json_extract(value,'$.a'), 'text', json_extract(value,'$.n'), 'text/markdown', json_extract(value,'$.s'), json_extract(value,'$.t'), 'ready', 'uebernommen', NULL, NULL, NULL, ?2, ?2 FROM json_each(?3)")
    .bind(id, c.now, JSON.stringify(texts)));
  if (links.length) stmts.push(c.db.prepare(ins + "SELECT lower(hex(randomblob(8))), ?1, json_extract(value,'$.a'), 'link', json_extract(value,'$.n'), 'text/uri-list', 0, json_extract(value,'$.u'), 'ready', 'uebernommen', NULL, NULL, NULL, ?2, ?2 FROM json_each(?3)")
    .bind(id, c.now, JSON.stringify(links)));
  if (prints.length) stmts.push(c.db.prepare(ins + "SELECT lower(hex(randomblob(8))), ?1, 'print', 'text', json_extract(value,'$.n'), 'text/markdown', json_extract(value,'$.s'), json_extract(value,'$.t'), 'ready', 'uebernommen', json_extract(value,'$.k'), json_extract(value,'$.d'), json_extract(value,'$.co'), ?2, ?2 FROM json_each(?3)")
    .bind(id, c.now, JSON.stringify(prints)));
  if (drafts.length) stmts.push(c.db.prepare("INSERT INTO fb_drafts(id, lesson_id, data, source, status, created_at, updated_at) SELECT lower(hex(randomblob(8))), ?1, json_extract(value,'$.d'), 'uebernommen', 'draft', ?2, ?2 FROM json_each(?3)")
    .bind(id, c.now, JSON.stringify(drafts)));
  await c.db.batch(stmts);
  // keine Planung dieser Sitzung im Sinn von Nachtrag 26 (plan_saved_at bleibt): der Eintrag kommt aus einer anderen Sitzung
  if (typeof les.portal === "string") contentsAfterPortal(c, id, await savePortal(c.db, id, les.portal, null, "lehrkraft", c.now));   // Nachtrag 65
  return json({ ok: true, lesson: lessonOut(await getLesson(c.db, id)), counts: { chat: chat.length, texts: texts.length, links: links.length, prints: prints.length, drafts: drafts.length } });
}

/* ---------- Schulportal-Eintrag ---------- */
// Speichern mit Versionsprüfung: wurde der Eintrag inzwischen anderswo geändert (z. B. von Claude über den Connector), meldet
// der Server 409 – nie stillschweigend überschreiben. plan = true: eine echte Speicherung der Planung (Lehrkraft auf der Sitzungsseite, „Mit KI neu
// erstellen“, save_schulportal_entry, save_verlaufsplan) – setzt plan_saved_at (Nachtrag 26); nicht beim Laden einer Sitzungsdatei und bei der Vertretung.
export async function savePortal(db, id, text, baseVersion, source, now, plan = false) {
  const t = cleanText(text, LIMITS.portal), set = "UPDATE lessons SET portal=?2, portal_version=portal_version+1, portal_updated_at=?3, portal_source=?4" + (plan ? ", plan_saved_at=?3" : "") + ", updated_at=?3 ";
  // cx (Nachtrag 65): gibt es Phasentexte bzw. einen Stand der PDF „Inhalte dieser Sitzung“? Dann gleicht der Aufrufer sie ab (contentsAfterPortal) – sonst keine Abfrage mehr
  const ret = " RETURNING portal_version, (phase_texts IS NOT NULL OR contents IS NOT NULL) AS cx";
  const q = baseVersion == null
    ? db.prepare(set + "WHERE id=?1 AND cancelled=0" + ret).bind(id, t, now, source)
    : db.prepare(set + "WHERE id=?1 AND portal_version=?5 AND cancelled=0" + ret).bind(id, t, now, source, Number(baseVersion));
  const r = await q.first();
  if (!r) throw await portalFailed(db, id);
  const out = { text: t, version: r.portal_version, updatedAt: now, source };
  Object.defineProperty(out, "contentsNeeded", { value: !!r.cx, enumerable: false });   // nie in einer Antwort
  return out;
}
// warum das Speichern nichts geändert hat: Sitzung weg, Ausfall-Eintrag oder inzwischen anderswo geändert (409 mit dem aktuellen Stand)
async function portalFailed(db, id) {
  const cur = await db.prepare("SELECT portal, portal_version, portal_updated_at, portal_source, cancelled FROM lessons WHERE id=?1").bind(id).first();
  if (!cur) return new HttpError(404, "not_found", "Diese Sitzung gibt es nicht (mehr).");
  if (cur.cancelled) return bad("Ein Ausfall-Eintrag hat keinen Verlaufsplan.");
  return new HttpError(409, "portal_conflict", "Der Schulportal-Eintrag wurde inzwischen an anderer Stelle geändert.", { current: { text: cur.portal, version: cur.portal_version, updatedAt: cur.portal_updated_at, source: cur.portal_source } });
}
export async function routePortalPut(c, id) {
  await requireTeacher(c);
  const body = await readJson(c.request, 200000);
  if (typeof body.text !== "string") throw bad("Text fehlt.");
  const base = body.force ? null : body.baseVersion;
  if (!body.force && !Number.isInteger(base)) throw bad("Version fehlt.");
  const p = await savePortal(c.db, id, body.text, base, "lehrkraft", c.now, true);
  contentsAfterPortal(c, id, p);   // Nachtrag 65: Zwischenstopp gesetzt, verschoben oder entfernt (von Hand oder aus der Präsentation) → „Inhalte dieser Sitzung“
  return json({ ok: true, portal: p });
}
/* PUT /api/teacher/lessons/:id/portal-refs {ids: {bisherige: neue Kennung}, drop: {Kennung: Name}} – nur die PDF-Verweise des Verlaufsplans umschreiben
   (Nachtrag 55: nach dem Laden einer Sitzung der Grundschule aus einer Datei zeigen sie auf die neu hochgeladenen Dateien, Verweise auf PDFs, die es hier nicht
   gibt, werden zu ihrem Namen). Der Server ersetzt im gespeicherten Text nur diese Kennungen (replacePlanRefs, wie der Browser) – das ist keine Planung dieser
   Sitzung (Nachtrag 26: plan_saved_at bleibt, wie beim Laden selbst), und Zusammenfassung und Kurzplan, die zum Verlaufsplan passten, passen danach weiter:
   ihr Fingerabdruck folgt dem neuen Text, aber nur, wo er der des bisherigen war (PLAN_FINGERPRINT_STALE und ein schon unpassender bleiben). */
export async function routePortalRefs(c, id) {
  await requireTeacher(c);
  const body = await readJson(c.request, 200000);
  const fid = (v) => typeof v === "string" && /^[a-f0-9]{16}$/.test(v), ids = {}, drop = {};
  for (const [k, v] of Object.entries(isObj(body.ids) ? body.ids : {}).slice(0, 1000)) if (fid(k) && fid(v)) ids[k] = v;
  for (const [k, v] of Object.entries(isObj(body.drop) ? body.drop : {}).slice(0, 1000)) if (fid(k) && !ids[k]) drop[k] = cleanLine(v, 200);
  const cur = await c.db.prepare("SELECT portal, portal_version, portal_updated_at, portal_source, cancelled FROM lessons WHERE id=?1").bind(id).first();
  if (!cur) throw new HttpError(404, "not_found", "Diese Sitzung gibt es nicht (mehr).");
  if (cur.cancelled) throw bad("Ein Ausfall-Eintrag hat keinen Verlaufsplan.");
  const old = cur.portal || "", text = cleanText(replacePlanRefs(old, ids, drop), LIMITS.portal);
  if (text === old) return json({ ok: true, portal: { text, version: cur.portal_version, updatedAt: cur.portal_updated_at ?? null, source: cur.portal_source || null } });
  const r = await c.db.prepare("UPDATE lessons SET portal=?2, portal_version=portal_version+1, portal_updated_at=?3, updated_at=?3, " +
    "teacher_summary_plan=CASE WHEN teacher_summary_plan=?5 THEN ?6 ELSE teacher_summary_plan END, " +
    "teacher_plan=CASE WHEN json_valid(teacher_plan) AND json_extract(teacher_plan,'$.plan')=?5 THEN json_set(teacher_plan,'$.plan',?6) ELSE teacher_plan END " +
    "WHERE id=?1 AND portal_version=?4 AND cancelled=0 RETURNING portal_version").bind(id, text, c.now, cur.portal_version, planFingerprint(old), planFingerprint(text)).first();
  if (!r) throw await portalFailed(c.db, id);
  return json({ ok: true, portal: { text, version: r.portal_version, updatedAt: c.now, source: cur.portal_source || null } });
}
export async function routePortalGenerate(c, id) {
  await requireTeacher(c);
  const body = await readJson(c.request, 10000);
  const l = await getLesson(c.db, id);
  if (l.subject === GS_SUBJECT) throw bad("In der Grundschule gibt es keinen Schulportal-Eintrag.");
  const ctx = await lessonCtx(c.db, l, c.now);
  const msgs = await chatMessages(c.db, id);
  if (!msgs.some((m) => m.role === "user")) throw bad("Bitte planen Sie die Stunde zuerst im Chat – der Eintrag entsteht aus der Planung.");
  const r = await callTask(c.env, c.db, "portal", portalMessages(ctx, chatTranscript(msgs, 30000)));
  const data = validatePortalData(extractJsonObject(r.text));
  const text = renderPortalEntry(data);
  const saved = await savePortal(c.db, id, text, Number.isInteger(body.baseVersion) ? body.baseVersion : null, "ki", c.now, true);
  contentsAfterPortal(c, id, saved);
  return json({ ok: true, portal: saved, model: r.model });
}

/* ---------- Chat ---------- */
const MODE_HINT = {
  planning: "",
  ideas: "\n\nModus der aktuellen Anfrage: Unterrichtsidee weiterentwickeln. Prüfe die bisherige Idee kritisch (Stimmigkeit, Zeit, Aktivierung, Differenzierung, Sicherung), " +
    "schlage 2–3 überzeugende Alternativen bzw. Verbesserungen vor und begründe sie knapp.",
  material: "\n\nModus der aktuellen Anfrage: Unterrichtsmaterial erstellen. Formuliere das gewünschte Material vollständig und druckfertig aus – Material für Schüler:innen duzt sie (du bzw. ihr). " +
    "Markdown: eine Überschrift mit # (der Titel), Abschnitte mit ##, Arbeitsaufträge als nummerierte Liste mit Operator in **fett** und Anforderungsbereich (AFB I–III), ggf. Texte mit Quellenangabe, Tabellen. " +
    "Platz für Antworten als eigene Zeile [[Linien: n]] (n = Zahl der Schreiblinien, z. B. [[Linien: 6]]); Ankreuzkästchen als „[ ]“ am Zeilenanfang. Links mit voller Adresse. " +
    "Gib nur das Material aus, ohne Vorrede, damit es direkt als Datei übernommen werden kann.",
};
export async function routeChatPost(c, id) {
  await requireTeacher(c);
  const body = await readJson(c.request, 100000);
  const mode = MODE_HINT[body.mode] !== undefined ? body.mode : "planning";
  const text = cleanText(body.message, LIMITS.message).trim();
  if (!text) throw bad("Bitte eine Nachricht eingeben.");
  const l = await getLesson(c.db, id);
  const ctx = await lessonCtx(c.db, l, c.now);
  // Umbau 3.H3 F (nur Gymnasium): die Kompetenz dieser Stunde und die Namen der geltenden Liste für den System-Prompt
  const row = ctx.unit && l.subject !== GS_SUBJECT ? ctx.unit.rows.find((r) => r.uid === l.unit_row) : null;
  if (row) ctx.lessonKompetenz = { value: row.kompetenz || null, names: applicableList((await loadCompetences(c.db, l.subject)).lists, l.klass) };
  const um = await c.db.prepare("INSERT INTO chat(lesson_id, role, content, mode, created_at) VALUES(?1, 'user', ?2, ?3, ?4) RETURNING id").bind(id, text, mode, c.now).first();
  const history = (await chatMessages(c.db, id, 60)).filter((m) => m.role === "user" || m.role === "assistant");
  // Zwischenstopp der vorigen Sitzung: derselbe Abschnitt wie im Prompt für Claude – die kostenlose KI kann nichts speichern und nennt die Änderungen
  const ps = await prevStopInfo(c.db, l, await previousLesson(c.db, l), ctx.unit);
  const stop = ps ? stopChatSection(ps, { gs: l.subject === GS_SUBJECT, unitId: ctx.unit ? ctx.unit.id : null, unit: ctx.unit, now: c.now }) : "";
  const messages = [{ role: "system", content: planningSystemPrompt(ctx) + stop + MODE_HINT[mode] }, ...history.map((m) => ({ role: m.role, content: m.content }))];
  let r;
  try { r = await callTask(c.env, c.db, mode, messages, { stream: true }); }
  catch (e) { await c.db.prepare("DELETE FROM chat WHERE id=?1").bind(um.id).run(); throw e; }
  const label = (PROVIDERS[r.provider] || {}).label || r.provider;
  if (r.stream) {
    return new Response(r.stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      "X-Model": encodeURIComponent(r.model), "X-Provider": encodeURIComponent(label), "X-User-Message": String(um.id), "X-Mode": mode } });
  }
  const am = await c.db.prepare("INSERT INTO chat(lesson_id, role, content, model, mode, created_at) VALUES(?1, 'assistant', ?2, ?3, ?4, ?5) RETURNING *")
    .bind(id, cleanText(r.text, LIMITS.answer), label + " · " + r.model, mode, Date.now()).first();
  c.waitUntil(c.db.prepare("UPDATE lessons SET updated_at=?2 WHERE id=?1").bind(id, Date.now()).run());
  return json({ ok: true, userMessageId: um.id, message: msgOut(am) });
}
// Der Browser hat die gestreamte Antwort zusammengesetzt und legt sie hier ab
export async function routeChatAnswer(c, id) {
  await requireTeacher(c);
  const body = await readJson(c.request, 400000);
  await getLesson(c.db, id);
  const content = cleanText(body.content, LIMITS.answer).trim();
  if (!content) throw bad("Leere Antwort.");
  const mode = MODE_HINT[body.mode] !== undefined ? body.mode : "planning";
  const am = await c.db.prepare("INSERT INTO chat(lesson_id, role, content, model, mode, created_at) VALUES(?1, 'assistant', ?2, ?3, ?4, ?5) RETURNING *")
    .bind(id, content, cleanLine(body.model, 200), mode, c.now).first();
  c.waitUntil(c.db.prepare("UPDATE lessons SET updated_at=?2 WHERE id=?1").bind(id, c.now).run());
  return json({ ok: true, message: msgOut(am) });
}
export async function routeChatDeleteOne(c, id, msgId) {
  await requireTeacher(c);
  const r = await c.db.prepare("DELETE FROM chat WHERE lesson_id=?1 AND id=?2").bind(id, Number(msgId)).run();
  if (!r.meta || !r.meta.changes) throw new HttpError(404, "not_found", "Nachricht nicht gefunden.");
  return json({ ok: true });
}
export async function routeChatClear(c, id) {
  await requireTeacher(c);
  const l = await getLesson(c.db, id);
  await c.db.batch([
    c.db.prepare("DELETE FROM chat WHERE lesson_id=?1").bind(id),
    c.db.prepare("INSERT INTO chat(lesson_id, role, content, model, created_at) VALUES(?1, 'assistant', ?2, 'begruessung', ?3)")
      .bind(id, greetingText({ subject: l.subject, klass: l.klass, durationMin: l.duration_min }), c.now),
  ]);
  return json({ ok: true, messages: (await chatMessages(c.db, id)).map(msgOut) });
}

/* ---------- Feibeitsblatt: Entwürfe und Verknüpfungen ---------- */
export async function insertDraft(db, lessonId, data, source, now) {
  const d = normalizeFbDraft(data, { fromAi: true }), id = randomId(8);   // Entwürfe von KI, Connector und Vertretung
  await db.prepare("INSERT INTO fb_drafts(id, lesson_id, data, source, status, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, 'draft', ?5, ?5)")
    .bind(id, lessonId, JSON.stringify(d), source, now).run();
  return { id, data: d, source, status: "draft", sheetCode: null, createdAt: now, updatedAt: now };
}
export async function routeDraftGenerate(c, id) {
  await requireTeacher(c);
  const body = await readJson(c.request, 20000);
  const l = await getLesson(c.db, id);
  const ctx = await lessonCtx(c.db, l, c.now);
  const msgs = await chatMessages(c.db, id);
  const r = await callTask(c.env, c.db, "feibeitsblatt", feibeitsblattMessages(ctx, chatTranscript(msgs, 30000), cleanText(body.wish, 2000)));
  const obj = extractJsonObject(r.text);
  if (!obj) throw new HttpError(502, "ai_error", "Die KI hat keinen verwertbaren Entwurf geliefert. Bitte noch einmal versuchen.");
  let draft;
  try { draft = await insertDraft(c.db, id, obj, "chat", c.now); } catch (e) { throw new HttpError(502, "ai_error", e.message); }
  return json({ ok: true, draft, model: r.model });
}
async function getDraft(db, draftId) {
  if (!isId(draftId)) throw new HttpError(404, "not_found", "Entwurf nicht gefunden.");
  const d = await db.prepare("SELECT * FROM fb_drafts WHERE id=?1").bind(draftId).first();
  if (!d) throw new HttpError(404, "not_found", "Entwurf nicht gefunden.");
  return d;
}
export async function routeDraftPut(c, draftId) {
  await requireTeacher(c);
  const body = await readJson(c.request, 400000);
  await getDraft(c.db, draftId);
  let d; try { d = normalizeFbDraft(body.data); } catch (e) { throw bad(e.message); }
  await c.db.prepare("UPDATE fb_drafts SET data=?2, updated_at=?3 WHERE id=?1").bind(draftId, JSON.stringify(d), c.now).run();
  return json({ ok: true, draft: draftOut(await getDraft(c.db, draftId)) });
}
export async function routeDraftDelete(c, draftId) {
  await requireTeacher(c);
  await c.db.prepare("DELETE FROM fb_drafts WHERE id=?1").bind(draftId).run();
  return json({ ok: true });
}
// Nach dem Anlegen im Feibeitsblatt (aus dem Browser der Lehrkraft): Entwurf abschließen und Blatt mit der Sitzung verknüpfen
export async function routeDraftCreated(c, draftId) {
  await requireTeacher(c);
  const body = await readJson(c.request, 10000);
  const d = await getDraft(c.db, draftId), code = normalizeCode(body.code);
  if (!isValidCode(code)) throw bad("Ungültiger Feibeitsblatt-Code.");
  // Finale eines Escape-Rooms (Selbstlern-Phase): als solches verknüpft – Schüler:innen erreichen es nur über den Tunnel, kein Notfall-Feibeitsblatt
  let esc = false; try { const x = JSON.parse(d.data); esc = !!(x && x.escape && x.escape.id); } catch {}
  await c.db.batch([
    c.db.prepare("UPDATE fb_drafts SET status='created', sheet_code=?2, updated_at=?3 WHERE id=?1").bind(draftId, code, c.now),
    esc ? c.db.prepare("INSERT INTO fb_sheets(lesson_id, code, title, created_at, kind) VALUES(?1, ?2, ?3, ?4, 'escape') ON CONFLICT(lesson_id, code) DO UPDATE SET title=excluded.title, kind='escape'")
      .bind(d.lesson_id, code, cleanLine(body.title, 200) || "Feibeitsblatt", c.now)
      : c.db.prepare("INSERT INTO fb_sheets(lesson_id, code, title, created_at) VALUES(?1, ?2, ?3, ?4) ON CONFLICT(lesson_id, code) DO UPDATE SET title=excluded.title")
      .bind(d.lesson_id, code, cleanLine(body.title, 200) || "Feibeitsblatt", c.now),
  ]);
  return json({ ok: true });
}
/* Vorhandenes Feibeitsblatt mit einer Sitzung verknüpfen – „Vorhandenes Feibeitsblatt verknüpfen“ der Lehrkraft und seit Nachtrag 45 auch Claude über den
   Connector (link_feibeitsblatt, z. B. nach einem Zwischenstopp, wenn die nächste Stunde mit demselben Blatt weitergeht). Schon verknüpft: nur der Titel wird
   übernommen. → {code, title, createdAt} bzw. Fehler (bad) bei ungültigem Code */
export async function linkSheet(db, lessonId, rawCode, rawTitle, now) {
  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) throw bad("Bitte einen gültigen Feibeitsblatt-Code eingeben (6 Zeichen, z. B. AEH-4VY).");
  const title = cleanLine(rawTitle, 200) || "Feibeitsblatt";
  await db.prepare("INSERT INTO fb_sheets(lesson_id, code, title, created_at) VALUES(?1, ?2, ?3, ?4) ON CONFLICT(lesson_id, code) DO UPDATE SET title=excluded.title").bind(lessonId, code, title, now).run();
  return { code, title, createdAt: now };
}
export async function routeSheetLink(c, id) {
  await requireTeacher(c);
  await getLesson(c.db, id);
  const body = await readJson(c.request, 10000);
  return json({ ok: true, sheet: await linkSheet(c.db, id, body.code, body.title, c.now) });
}
/* Material für die Schüler:innen jetzt freigeben (Nachtrag 44, Teil 1): ein Material mit Materialfolie wartet sonst, bis die Folie live gezeigt wird – z. B.
   wenn der Beamer streikt oder die Lehrkraft die Präsentation nicht live zeigt. body.ref = „f:<Datei>“ (Material für Schüler:innen dieser Sitzung) bzw.
   „s:<Code>“ (Feibeitsblatt dieser Sitzung; sein Notfall-Feibeitsblatt folgt). Gespeichert in lessons.reveals.refs (nur wachsend); danach bekommen alle offenen
   Seiten der Sitzung revealAt (Durable Object, /reveal) und laden ihr Material neu. → {reveals} */
export async function routeLessonReveal(c, id) {
  await requireTeacher(c);
  const l = await getLesson(c.db, id);
  const body = await readJson(c.request, 1000), ref = typeof body.ref === "string" ? body.ref : "";
  if (!REVEAL_REF_RE.test(ref)) throw bad("Ungültige Angabe des Materials.");
  const own = ref[0] === "f"
    ? await c.db.prepare("SELECT id FROM files WHERE id=?1 AND lesson_id=?2 AND area='student'").bind(ref.slice(2), id).first()
    : await c.db.prepare("SELECT code FROM fb_sheets WHERE lesson_id=?1 AND code=?2").bind(id, ref.slice(2)).first();
  if (!own) throw new HttpError(404, "not_found", "Dieses Material gehört nicht (mehr) zu dieser Sitzung.");
  await c.db.prepare(REVEAL_REF_SQL).bind(id, JSON.stringify({ r: ref, at: c.now }), ref, REVEAL_LIMITS.refs).run();
  const now = await c.db.prepare("SELECT reveals FROM lessons WHERE id=?1").bind(id).first();
  const reveals = revealsOf(now ? now.reveals : l.reveals), mine = reveals.refs.find((x) => x.r === ref);
  // nicht gespeichert (schon so viele Freigaben, wie eine Sitzung fasst): nie „sichtbar“ melden (Befund der Gegenprüfung)
  if (!mine) throw new HttpError(409, "reveal_full", "Für diese Sitzung sind schon " + REVEAL_LIMITS.refs + " Freigaben von Hand gespeichert – mehr geht nicht. Das Material erscheint, wenn seine Materialfolie live gezeigt wird.");
  // offene Seiten der Schüler:innen benachrichtigen – scheitert das, sehen sie es beim nächsten Laden (die Freigabe ist gespeichert). Mit dem gespeicherten
  // Zeitpunkt (bei einer zweiten Freigabe desselben Materials der frühere): die Seiten laden neu, bis ihre Daten ihn erreichen – er muss also in D1 stehen
  // (das Durable Object wie stub in worker/live.js – ohne dessen Import: lessons.js bleibt ohne „cloudflare:workers“)
  try { if (c.env.LIVE) await c.env.LIVE.get(c.env.LIVE.idFromName(id)).fetch("https://live/reveal?at=" + mine.at, { method: "POST" }); } catch {}
  return json({ ok: true, reveals });
}
/* Nachtrag 44 (Befund der Gegenprüfung): Was nach der Stunde ohne gezeigte Materialfolie mit der Freigabe der Präsentation frei geworden ist, bleibt frei – auch
   wenn die Lehrkraft danach „Bis hier gezeigt“ setzt bzw. verschiebt (materialGate rechnet sonst mit der neuen Markierung, das Material verschwände bei den
   Schüler:innen wieder). routeShownPut ruft dies vor dem Ändern der Markierung: Material mit how "end" kommt als Freigabe in refs (e:1, Zeitpunkt = Freigabe
   der Präsentation; die Hinweise der Lehrkraft bleiben „… seit der Freigabe der Präsentation“). Vor der Freigabe der Präsentation, ohne Beginn bzw. Dauer und in
   Jg. 5/6 keine weitere Abfrage. pres = Zeile der Präsentation (files) mit der bisherigen Markierung. → neuer Stand (revealsOf) bzw. null (nichts festgehalten) */
export async function keepEndReleases(c, pres) {
  const l = await getLesson(c.db, pres.lesson_id);
  const times = lessonTimes({ date: l.lesson_date, startTime: l.start_time, durationMin: l.duration_min });
  if (!times || c.now < times.presentationAt || isAnalogClass(l.klass)) return null;
  const [sub, files, sheets] = await c.db.batch([
    c.db.prepare("SELECT status FROM substitutes WHERE lesson_id=?1").bind(l.id),
    c.db.prepare("SELECT id, kind, name, source, fb_code, status, area, notes_of FROM files WHERE lesson_id=?1 AND area='student' AND status='ready'").bind(l.id),
    c.db.prepare("SELECT code, title, kind FROM fb_sheets WHERE lesson_id=?1").bind(l.id),
  ]);
  let cs = [];
  try { cs = cleanCodeSlides(JSON.parse(pres.code_slides || "[]"), pres.pages || 0); } catch {}
  const gate = materialGate({ klass: l.klass, absent: REVEAL_ABSENT.includes(((sub.results || [])[0] || {}).status), times, codeSlides: cs,
    upTo: pres.shown_until && pres.shown_until < pres.pages ? pres.shown_until : null, files: files.results || [], sheets: sheets.results || [], reveals: l.reveals, now: c.now });
  const refs = revealEndRefs(gate, l.reveals);
  if (!refs.length) return null;
  await c.db.batch(refs.map((r) => c.db.prepare(REVEAL_REF_SQL).bind(l.id, JSON.stringify({ r, at: times.presentationAt, e: 1 }), r, REVEAL_LIMITS.refs)));
  const now = await c.db.prepare("SELECT reveals FROM lessons WHERE id=?1").bind(l.id).first();
  return revealsOf(now ? now.reveals : null);
}
export async function routeSheetUnlink(c, id, codeRaw) {
  await requireTeacher(c);
  let raw = codeRaw; try { raw = decodeURIComponent(codeRaw); } catch {}
  const code = normalizeCode(raw);
  // erst die Verknüpfung, dann sein Notfall-Feibeitsblatt (ein gleichzeitiges Hochladen sieht so die fehlende Verknüpfung, siehe routeNotfallUpload)
  await c.db.prepare("DELETE FROM fb_sheets WHERE lesson_id=?1 AND code=?2").bind(id, code).run();
  const removedFiles = await deleteNotfallFiles(c, id, code);
  return json({ ok: true, removedFiles });
}
export { isObj };
