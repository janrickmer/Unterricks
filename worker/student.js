// student.js – Schüleransicht: Sitzungscode einlösen (dauerhaft je Gerät), freigeschaltete Sitzungen, Material, Präsentation nach 90 Minuten.
// Material „nur für die Lehrkraft“ wird hier nie ausgeliefert: jede Abfrage filtert ausdrücklich auf area = 'student'.
import { HttpError, bad, json, readJson, isId, requireSecret, sha256Hex, LOCKS, lockedFor, registerFail, lockedError, fmtWait, cleanLine, cleanText, hmac, hmacOk, randomId } from "./lib.js";
import { callTask, taskProviders, TASKS } from "./ai.js";
import { requireStudent, requireTeacher, saveProfile } from "./auth.js";
import { getFile, downloadUrl, studentSlideUrl, studentSlideExp, studentSlideLimit, tafelPhotoUrl, cutName } from "./files.js";
import { nextLessonDate, nextTeacherLesson, sheetsAgainStmt, nextSessionStmt, nextSessionOf } from "./lessons.js";
import { getSubstitute, studentSubstitute } from "./substitute.js";
import { SELBSTLERN, readSelbstlern, selbstlernAiWindow, selbstlernHelpPrompt, explainBotPrompt, explainSigText, helpSigText, selbstlernHomeworkNow, EXPLAIN_BOT_LIMITS, EXPLAIN_FINISH_MESSAGE,
  solutionRelease, isMediaMime, MEDIA_LINK_TTL_MS } from "../public/selbstlern.js";
import { liveTicket, liveState, stub } from "./live.js";
import { ownShares } from "./wippeshare.js";
import { pollResultsForStudents, pollResultsData, pollSlidesData, pollSlidesOf, POLL_KEY_RE, POLL_ERRORS } from "../public/polls.js";
import { collectResultsForStudents, collectResultsData, collectSlidesData, collectSlidesOf, withoutPollSlides, collectErrorText, COLLECT_KEY_RE, COLLECT_ERRORS } from "../public/collects.js";
import { unlockedForStudents, unlockedData, wippeSlidesData, withoutOtherSlides, wippeKey, plenumErrorText, PLENUM_ERRORS, WIPPE_KEY_RE, ARG_ID_RE } from "../public/wippe.js";
import { normalizeCode, isValidCode, subjectName, classShort, isCourseClass, groupKeyOf, cleanWebUrl, lessonTimes, fmtClockBerlin, fmtDayBerlin, studentHelpPrompt, STUDENT_HELP_LIMITS, GS_SUBJECT, STUDENT_SLIDE_BLOCK,
  isAnalogClass, cleanCodeSlides, laterLessonState, laterLiveCounts, NEWER_POLL_MS, hasTermCards, lessonStartAt, lessonStarted, berlinToday } from "../public/shared.js";
import { termsRead, termVisible } from "../public/terms.js";
import { CONTENTS_SOURCE, CONTENTS_POLL_MS, contentsState } from "../public/phasetexts.js";
import { contentsDueRow, contentsLater } from "./contents.js";
import { lessonMembers } from "./classes.js";
import { videoSlidesData, videoSlidesOf, videoAt, videoWatchUrl, videoClipText } from "../public/videoslides.js";
import { materialGate, revealFilterFiles, revealFilterSheets, revealRefOf, revealsOf, REVEAL_ABSENT } from "../public/reveal.js";
import { tafelSlidesData, tafelPhotosData, tafelAt } from "../public/tafellib.js";

/* Zeitpunkte der Sitzung (Vorgabe der Lehrkraft vom 10.11.2026): die Hausaufgabe erst ab 15 Minuten vor dem Ende, die ganze Präsentation
   erst 5 Minuten nach dem Ende – berechnet aus Datum, Beginn (Uhrzeit) und Dauer; ohne Beginn oder Dauer bleibt beides verborgen. */
const timesOf = (l) => lessonTimes({ date: l.lesson_date, startTime: l.start_time, durationMin: l.duration_min });
// Selbstlern-Phase (Nachtrag 29): die Hausaufgabe – alle Stationen bis zur nächsten Sitzung mit der Lehrkraft – sehen die Schüler:innen von Anfang an
const homeworkShown = (l, now) => { if (!String(l.homework || "").trim()) return false; if (l.sub_status === SELBSTLERN) return true; const t = timesOf(l); return !!t && now >= t.homeworkAt; };
/* Fachbegriffe dieser Sitzung (Nachtrag 44/47): am Gymnasium ab Jahrgang 5 (Klasse bzw. Kurs der Sitzung), erst ab 2 Minuten vor dem Ende der Sitzung und danach
   dauerhaft – ohne Beginn oder Dauer nie (wie die Hausaufgabe), auch in einer Selbstlern-Phase. Vorher liefert der Server sie auf keinem Weg aus. → Liste oder null */
// Nachtrag 65: Begriffe mit einer Stelle im Unterricht (Phase, Stichpunkt) nur, wenn diese Stelle erreicht wurde – sie steht im Schulportal-Eintrag vor dem Zwischenstopp
// (termVisible; ohne Zwischenstopp alle, ohne Stelle bzw. mit einer Stelle, die es nicht mehr gibt, wie bisher immer). Wird der Zwischenstopp später gesetzt oder
// verschoben, folgt die Liste beim nächsten Abruf; Begriffe offener Phasen erscheinen gar nicht (auch nicht ihre Zahl)
const termsShown = (l, now) => {
  if (!hasTermCards(l.klass)) return null;
  const t = timesOf(l);
  if (!t || now < t.termsAt) return null;
  const xs = termsRead(l.terms).items.filter((x) => termVisible(x, l.portal || ""));
  return xs.length ? xs.map((x) => ({ term: x.term, definition: x.definition })) : null;
};
// l.course_id: nur für die Nachbarsitzungen und den Beitritt (worker/classes.js) – nie in einer Antwort
const LESSON_COLS = "l.id, l.subject, l.klass, l.course_id, l.unit_id, l.title, l.lesson_date, l.start_time, l.duration_min, l.homework, l.student_ai, (SELECT s.status FROM substitutes s WHERE s.lesson_id=l.id) AS sub_status";
const CONTENTS_COLS = "l.portal, l.topic, l.phase_texts, l.contents";   // nur die Abfrage einer Sitzung (requireAccess), nie die Sitzungsliste
// Material der Selbstlern-Phase (source 'selbstlern') sehen Schüler:innen nur, solange die Sitzung eine Selbstlern-Phase ist (vorher legt Claude es an, „Wiederherstellen“ löscht es)
const SELBSTLERN_FILE_OK = "(source IS NOT 'selbstlern' OR EXISTS (SELECT 1 FROM substitutes s WHERE s.lesson_id=files.lesson_id AND s.status='selbstlern'))";
/* Selbstlern-Phase mit iPads (Nachtrag 29 Teil B, ab Jahrgang 7): eigene Schüleransicht ohne Live-Fenster und ohne die Präsentation der ursprünglichen
   Planung; Erklär-Chatbot und KI-Begriffshilfe ab dem Beginn der Sitzung bis zum Beginn der nächsten Sitzung mit der Lehrkraft (selbstlernAiWindow).
   Jahrgang 5/6 (analog, auf Papier): die Ansicht bleibt wie bisher. */
const selbstDigital = (l) => l.sub_status === SELBSTLERN && !isAnalogClass(l.klass);
const selbstWindow = (l, next) => selbstlernAiWindow({ date: l.lesson_date, startTime: l.start_time, durationMin: l.duration_min }, next);
const whenBerlin = (ms) => fmtDayBerlin(ms) + ", " + fmtClockBerlin(ms) + " Uhr";
// warum ein KI-Chatbot der Selbstlern-Phase gerade nicht antwortet (who = „Den Erklär-Chatbot“ bzw. „Die KI-Begriffshilfe“)
function selbstNotNow(win, now, who, gone) {
  if (!win) return who + " gibt es, sobald deine Lehrkraft das Datum der Sitzung eingetragen hat.";
  if (now < win.start) return who + " kannst du ab dem Beginn der Sitzung nutzen (" + whenBerlin(win.start) + ").";
  return gone + (win.untilNext ? " – die nächste Stunde mit deiner Lehrkraft hat begonnen." : " – die Selbstlern-Phase ist vorbei.");
}
const lessonCard = (l, joinedAt, now) => ({ id: l.id, subject: l.subject, subjectName: subjectName(l.subject), klass: l.klass, title: l.title, date: l.lesson_date || null, joinedAt,
  hasHomework: homeworkShown(l, now) });
/* „Nicht die aktuellste Sitzung“ (Nachtrag 44, Teil 2): die früheste spätere Sitzung derselben Lerngruppe (neighbourSql in worker/classes.js: ein Kurs 8-K zählt nur
   mit seinen eigenen Sitzungen, GK und LK getrennt, Q1 und Q2 gehören zusammen, jedes Schuljahr für sich), nicht ausgefallen. Später = späteres Datum oder derselbe Tag mit späterem
   Beginn (nur, wenn beide einen Beginn haben); ohne Datum der geöffneten Sitzung keine. Selbstlern-Phasen und Vertretungen zählen wie jede Sitzung.
   Reihenfolge wie plannedStart (ohne Beginn = 0:00 Uhr); eine Anweisung im Batch der Sitzung, Index lessons_course. Nur für den Server: Kennung (für die
   Live-Präsentation), Datum und Beginn – an den Browser gehen nie mehr als newer (ja/nein) und der geplante Beginn in changesAt. */
// (seit Nachtrag 63 als nextSessionStmt in worker/lessons.js – dieselbe Anweisung bestimmt, ab wann die Musterlösung einer Selbstlern-Phase frei ist)
const laterLessonStmt = nextSessionStmt;
/* Stand der Live-Präsentation der späteren Sitzung – höchstens LIVE_CHECK_MS warten (Gegenprüfung): Ein langsames oder hängendes Durable Object (Kaltstart,
   Überlast) hielte sonst an ihrem Tag die ganze Sitzungsseite aller Schüler:innen auf. Zeitüberschreitung oder Fehler → null („nicht live“). */
export const LIVE_CHECK_MS = 1500;
async function liveStateWithin(c, lessonId, ms = LIVE_CHECK_MS) {
  let t = null;
  try { return await Promise.race([liveState(c, lessonId, "student"), new Promise((resolve) => { t = setTimeout(() => resolve(null), ms); })]); }
  catch { return null; }
  finally { clearTimeout(t); }
}
/* newer: laut Plan begonnen – oder an ihrem Tag schon live gezeigt: Durable Object der späteren Sitzung (nur dann eine Anfrage) läuft und wurde an ihrem Tag
   gestartet bzw. weitergeschaltet (laterLiveCounts – eine Vorschau an einem früheren Tag, die mit „Schließen“ weiterläuft, zählt nicht). Ein Fehler der
   Live-Abfrage zählt als „nicht live“. → {newer, nextAt (geplanter Beginn, noch nicht erreicht) | null, soon (heute, in höchstens 30 Minuten, nicht live)} */
async function laterLessonInfo(c, row) {
  const st = laterLessonState(row ? { date: row.lesson_date, startTime: row.start_time } : null, c.now);
  if (st.begun) return { newer: true, nextAt: null, soon: false };
  let live = false;
  if (st.today && row && c.env && c.env.LIVE) live = laterLiveCounts(await liveStateWithin(c, row.id), row.lesson_date);
  return { newer: live, nextAt: st.at, soon: st.soon && !live };
}

export async function routeStudentMe(c) {
  const s = await requireStudent(c);
  const r = await c.db.prepare("SELECT " + LESSON_COLS + ", a.joined_at FROM student_access a JOIN lessons l ON l.id = a.lesson_id " +
    "WHERE a.device_id=?1 ORDER BY COALESCE(l.lesson_date, '') DESC, a.joined_at DESC LIMIT 500").bind(s.id).all();
  return json({ ok: true, profile: { klass: s.klass, subject: s.subject }, lessons: (r.results || []).map((x) => lessonCard(x, x.joined_at, c.now)) });
}

/* Noch nicht gestartet (Nachtrag 50): Sitzungsdaten gibt es erst, wenn die Sitzung laut Kalender beginnt – ohne Datum oder Beginn bleibt sie gesperrt.
   startsAt = geplanter Beginn (ms) oder null (kein Termin eingetragen) */
export const NOT_STARTED_TEXT = "Die Unterrichtssitzung, zu der dieser Link gehört, wurde noch nicht gestartet. Du kannst die Sitzungsdaten deshalb noch nicht einsehen.";
/* Hat die Sitzung begonnen? DEV_IGNORE_START_GATE=1 setzt nur der lokale E2E-Test (test/e2e/run.mjs: viele Sitzungen dort haben keinen Beginn) –
   nie in wrangler.jsonc oder beim Ausrollen (test/unit/sessionhead.test.mjs prüft das); die Sperre selbst prüfen die Unit-Tests */
const started = (c, date, time) => (c.env && c.env.DEV_IGNORE_START_GATE === "1") || lessonStarted(date, time, c.now);
const pendingOut = (l) => ({ ok: true, state: "pending", startsAt: lessonStartAt(l.lesson_date, l.start_time), message: NOT_STARTED_TEXT });
const unknownCode = () => new HttpError(404, "unknown_code", "Diesen Sitzungscode gibt es nicht. Bitte prüfe die Eingabe.");
// Code → Sitzung am Gymnasium (Sitzungen der Grundschule haben keinen Schülerzugang: ihr Code gilt wie ein unbekannter, ohne Hinweis); falsche Codes zählen
async function lessonByCode(c, s, rawCode) {
  const devKey = "j:dev:" + s.id, ipKey = "j:ip:" + (await hmac(requireSecret(c.env), "jip|" + c.ip));
  let ms = await lockedFor(c.db, devKey, c.now);
  if (ms) throw lockedError(ms, "Zu viele falsche Codes. Bitte warte " + fmtWait(ms) + ".");
  ms = await lockedFor(c.db, ipKey, c.now);
  if (ms) throw lockedError(ms, "Gerade wurden sehr viele falsche Codes eingegeben. Bitte warte " + fmtWait(ms) + ".");
  const code = normalizeCode(rawCode);
  const l = isValidCode(code) ? await c.db.prepare("SELECT " + LESSON_COLS + " FROM lessons l WHERE l.code=?1").bind(code).first() : null;
  if (!l || l.subject === GS_SUBJECT) {
    await registerFail(c.db, devKey, LOCKS.joinDevice, c.now);
    await registerFail(c.db, ipKey, LOCKS.joinIp, c.now);
    throw unknownCode();
  }
  return l;
}
async function grantAccess(c, s, l) {
  await c.db.prepare("INSERT INTO student_access(device_id, lesson_id, joined_at) VALUES(?1, ?2, ?3) ON CONFLICT(device_id, lesson_id) DO NOTHING").bind(s.id, l.id, c.now).run();
  const a = await c.db.prepare("SELECT joined_at FROM student_access WHERE device_id=?1 AND lesson_id=?2").bind(s.id, l.id).first();
  return json({ ok: true, state: "open", lesson: lessonCard(l, a.joined_at, c.now) });
}

/* Sitzungscode eingeben (Startseite): erst der Code, danach Fach und Klasse (Nachtrag 50). Hat das Gerät noch keine Angabe und kommt keine mit
   (body.klass, body.subject), antwortet 409 need_profile – nur bei einem gültigen Code. Ein Code öffnet nur seine eigene Sitzung, und nur, wenn Klasse und
   Fach passen (Q-Phase: derselbe Kurs, auch im anderen Halbjahr). Kurse (Ev. Religion, Ethik): die eigene Klasse muss zu den Klassen gehören, die die Lehrkraft für den Kurs dieses
   Schuljahres eingetragen hat (lessonMembers, docs/umbau/DATENMODELL.md 3.5).
   Eine noch nicht begonnene Sitzung → state "pending" (nichts freigeschaltet). */
export async function routeStudentJoin(c) {
  let s = await requireStudent(c);
  const body = await readJson(c.request, 10000);
  const l = await lessonByCode(c, s, body.code);
  if (body.klass !== undefined || body.subject !== undefined) s = { ...s, ...(await saveProfile(c, s, body.klass, body.subject)) };
  if (!s.klass || !s.subject) throw new HttpError(409, "need_profile", "Bitte wähle noch dein Fach und deine Klasse.");
  let fits = l.subject === s.subject && groupKeyOf(l.klass) === groupKeyOf(s.klass);
  if (!fits && l.subject === s.subject && isCourseClass(l.klass)) {
    fits = (await lessonMembers(c.db, l)).includes(s.klass);
    if (!fits) throw new HttpError(403, "wrong_class", "Dieser Code gehört zum " + classShort(l.klass) + " in " + subjectName(l.subject) + ", für den deine Klasse " + classShort(s.klass) + " nicht eingetragen ist. Prüfe deine Auswahl.");
  }
  if (!fits)
    throw new HttpError(403, "wrong_class", "Dieser Code gehört zu einer anderen Klasse oder einem anderen Fach. Prüfe deine Auswahl (" + classShort(s.klass) + ", " + subjectName(s.subject) + ").");
  if (!started(c, l.lesson_date, l.start_time)) return json(pendingOut(l));
  return grantAccess(c, s, l);
}

/* Schüler-Link (Nachtrag 50): der Link der Sitzung führt direkt in ihre Ansicht – ohne Auswahl von Fach und Klasse (wer den Link hat, darf die Sitzung sehen),
   aber erst ab ihrem Beginn laut Kalender. Falsche Codes zählen wie bei der Eingabe. */
export async function routeStudentOpen(c) {
  const s = await requireStudent(c);
  const body = await readJson(c.request, 10000);
  const l = await lessonByCode(c, s, body.code);
  if (!started(c, l.lesson_date, l.start_time)) return json(pendingOut(l));
  return grantAccess(c, s, l);
}

export async function requireAccess(c, lessonId) {
  const s = await requireStudent(c);
  if (!isId(lessonId)) throw new HttpError(404, "not_found", "Diese Sitzung gibt es nicht.");
  // l.terms (Fachbegriffe, Nachtrag 44 Teil 3) und l.reveals: gezeigte Materialfolien und Freigaben von Hand (Nachtrag 44) – nur für studentGate, nie in einer Antwort;
  // l.polls und l.collects: Ergebnisse beendeter Umfragen bzw. Wortwolken und Textbündel (Nachtrag 46/54) – nur über die Aufbereitung für die Schüler:innen
  // l.portal, l.phase_texts, l.contents (Nachtrag 65): Stellen der Fachbegriffe und Abgleich der PDF „Inhalte dieser Sitzung“ – nie in einer Antwort
  // l.wippes: freigeschaltete Argumentationswippen (Nachtrag 70) – nur über die Aufbereitung für die Schüler:innen (Folie, Frage, Aufgabe)
  let a = await c.db.prepare("SELECT a.joined_at, l.collects, l.wippes, " + CONTENTS_COLS + ", " + LESSON_COLS + ", l.created_at, l.reveals, l.terms, l.polls FROM student_access a JOIN lessons l ON l.id = a.lesson_id WHERE a.device_id=?1 AND a.lesson_id=?2")
    .bind(s.id, lessonId).first();
  let grant = false;
  if (!a) {
    // Nachtrag 50 („Bisherige Unterrichtssitzungen zu diesem Thema“): wer eine Sitzung einer Einheit geöffnet hat, darf die schon begonnenen Sitzungen derselben
    // Einheit in derselben Lerngruppe (Fach und Klasse bzw. Kurs) ebenfalls öffnen
    const l = await c.db.prepare("SELECT l.collects, l.wippes, " + CONTENTS_COLS + ", " + LESSON_COLS + ", l.created_at, l.reveals, l.terms, l.polls FROM lessons l WHERE l.id=?1").bind(lessonId).first();
    if (l && l.subject !== GS_SUBJECT && l.unit_id &&
      (await c.db.prepare("SELECT 1 AS x FROM student_access a JOIN lessons o ON o.id = a.lesson_id WHERE a.device_id=?1 AND o.unit_id=?2 AND o.subject=?3 AND o.klass=?4 LIMIT 1")
        .bind(s.id, l.unit_id, l.subject, l.klass).first())) { a = { ...l, joined_at: c.now }; grant = true; }
  }
  if (!a) throw new HttpError(403, "no_access", "Für diese Sitzung bist du nicht freigeschaltet. Bitte gib den Sitzungscode ein.");
  if (!started(c, a.lesson_date, a.start_time)) throw new HttpError(403, "not_started", NOT_STARTED_TEXT, { startsAt: lessonStartAt(a.lesson_date, a.start_time) });
  if (grant) await c.db.prepare("INSERT INTO student_access(device_id, lesson_id, joined_at) VALUES(?1, ?2, ?3) ON CONFLICT(device_id, lesson_id) DO NOTHING").bind(s.id, lessonId, c.now).run();
  return { student: s, lesson: a, joinedAt: a.joined_at };
}

/* Material erscheint mit seiner Materialfolie (Nachtrag 44, Teil 1): was die Schüler:innen dieser Sitzung gerade sehen (materialGate in public/reveal.js) –
   aus der Sitzung (requireAccess mit l.reveals), der fertigen Präsentation (pages, shown_until, code_slides) und dem Material (Dateien mit source/fb_code,
   Feibeitsblätter mit kind). */
export function studentGate(lesson, pres, files, sheets, now) {
  const upTo = pres && pres.shown_until && pres.shown_until < pres.pages ? pres.shown_until : null;
  let cs = [];
  if (pres) { try { cs = cleanCodeSlides(JSON.parse(pres.code_slides || "[]"), pres.pages || 0); } catch {} }
  return materialGate({ klass: lesson.klass, absent: REVEAL_ABSENT.includes(lesson.sub_status), times: timesOf(lesson), codeSlides: cs, upTo, files, sheets,
    reveals: lesson.reveals, now });
}
export async function routeStudentLesson(c, lessonId) {
  const { student, lesson, joinedAt } = await requireAccess(c, lessonId);
  const answer = await lessonAnswer(c, lesson, joinedAt);
  // die eigenen freigegebenen Wippen (Paket 4.H4) – nur, wenn hier überhaupt Wippen freigeschaltet sind
  if (answer.wippes && answer.wippes.length) answer.wippeShares = await ownShares(c, lessonId, student.id);
  return json(answer);
}
/* Antwort der Sitzungsseite (Schüler-Route und Vorschau der Lehrkraft, Umbau 4.H3). c.now entscheidet, was sichtbar ist; preview (nur Vorschau) = {timed: die
   Sitzung mit Ersatzwerten für fehlende Angaben, stand} – dann wird nichts geschrieben oder gedruckt, und was erst später live war, fehlt. */
async function lessonAnswer(c, lesson, joinedAt, preview = null) {
  const lessonId = lesson.id;
  // timed: nur für alles, was mit Uhrzeiten rechnet; die Abfragen nehmen immer die echte Sitzung
  const timed = preview ? preview.timed : lesson;
  const stmts = ([
    c.db.prepare("SELECT id, kind, name, mime, size, CASE WHEN kind IN ('text','link') THEN text END AS text, source, fb_code, area, created_at, release_after, released_at FROM files WHERE lesson_id=?1 AND area='student' AND status='ready' AND " + SELBSTLERN_FILE_OK + " ORDER BY created_at").bind(lessonId),
    sheetsAgainStmt(c.db, lesson),
    c.db.prepare("SELECT id, name, pages, shown_until, cut_size, code_slides, wippe_slides, poll_slides, collect_slides FROM files WHERE lesson_id=?1 AND area='presentation' AND status='ready' LIMIT 1").bind(lessonId),
    laterLessonStmt(c.db, lesson),
  ]);
  // Nachtrag 50: die schon begonnenen Sitzungen derselben Einheit in dieser Lerngruppe („Bisherige Unterrichtssitzungen zu diesem Thema auf Unterricks“)
  if (lesson.unit_id) stmts.push(c.db.prepare("SELECT id, title, lesson_date, start_time, duration_min FROM lessons WHERE unit_id=?1 AND subject=?2 AND klass=?3 AND cancelled=0 " +
    "ORDER BY COALESCE(lesson_date, ''), COALESCE(start_time, ''), created_at LIMIT 200").bind(lesson.unit_id, lesson.subject, lesson.klass));
  const [files0, sheets, pres, later, unitRows] = await c.db.batch(stmts);
  // die Vorschau zeigt nie den Hinweis auf eine neuere Sitzung
  const newer = preview ? { newer: false, nextAt: null, soon: false } : await laterLessonInfo(c, (later.results || [])[0] || null);
  // Musterlösung einer Selbstlern-Phase (Nachtrag 63): nie in der Liste des Materials – ab dem Beginn der nächsten Sitzung (later: dieselbe Anweisung) bzw. nach
  // „Jetzt freigeben“ als eigene Karte „Musterlösung“, vorher nur der Hinweis, wann sie erscheint (ohne Titel, ohne Kennung)
  let next = nextSessionOf((later.results || [])[0] || null);
  // Vorschau ohne nächste Sitzung: es zählt der Tag nach dieser (nur hier, nirgends gespeichert) – für die Musterlösung und das Ende der KI-Chatbots
  const dayAfter = preview ? { date: new Date(Date.parse(timed.lesson_date + "T12:00:00Z") + 864e5).toISOString().slice(0, 10), startTime: timed.start_time } : null;
  if (preview && !next && preview.stand === "naechste") next = dayAfter;
  // Vorschau: „Jetzt freigeben“ zählt vor „Ab der nächsten Stunde“ erst ab seinem Zeitpunkt
  const sols = (files0.results || []).filter((f) => f.release_after).map((f) => (preview && preview.stand !== "naechste" && f.released_at > c.now ? { ...f, released_at: null } : f));
  const sol = solutionView(sols, next, c.now);
  // PDF „Inhalte dieser Sitzung“ (Nachtrag 65): nie in der Liste des Materials – eigene Zeile direkt unter der Präsentation, sobald sie gedruckt ist (nicht in einer
  // Selbstlern-Phase bzw. älteren Vertretung: dort entsteht keine)
  const inh = (files0.results || []).find((f) => f.source === CONTENTS_SOURCE && !f.release_after && (!preview || preview.stand !== "beginn" || f.created_at <= c.now)) || null;
  const files = { results: (files0.results || []).filter((f) => !f.release_after) };
  files.results = files.results.filter((f) => f.source !== CONTENTS_SOURCE);
  // nach dem Ende der Sitzung bzw. nach einem gescheiterten Druck: im Hintergrund abgleichen – die offene Seite fragt dann in CONTENTS_POLL_MS noch einmal nach
  const cDue = !preview && contentsDueRow(lesson, c.now);
  if (cDue) contentsLater(c, lessonId);
  const cSt = cDue ? null : contentsState(lesson.contents), cWait = cDue || (!!cSt && !!cSt.key && !cSt.ok && !cSt.perm && c.now - (cSt.tried || 0) < 10 * 60e3);
  const sd = selbstDigital(lesson), selbst = lesson.sub_status === SELBSTLERN;
  // Selbstlern-Phase (auch Jg. 5/6): keine Präsentation der ursprünglichen Planung – sie ist mit ihr archiviert, die Stationen ersetzen den Unterricht
  // mit der Lehrkraft (Prüfbefund: in Jg. 5/6 wurde sie sonst nach der Sitzung freigegeben)
  const p = selbst ? null : (pres.results || [])[0] || null, times = timesOf(timed), unlockAt = times ? times.presentationAt : null;
  const hw0 = homeworkShown(timed, c.now) ? String(lesson.homework).trim() : "";
  // Selbstlern-Phase bzw. ältere Vertretung: die Ansicht der Stationen (Feibeitsblätter aus Entwürfen über ihren Code) – sonst keine Abfrage mehr
  const sub = lesson.sub_status === "aktiv" || selbst ? await getSubstitute(c.db, lessonId) : null;
  const drafts = selbst ? ((await c.db.prepare("SELECT id, status, sheet_code FROM fb_drafts WHERE lesson_id=?1").bind(lessonId).all()).results || []) : [];
  const shown = studentSubstitute(sub, drafts, sheets.results || [], lesson.lesson_date);
  // Leitpräsentation (Nachtrag 75) nur, wenn ihre Datei da ist (sonst wären Feibeitsblätter gesperrt, ohne dass eine Folie sie freigibt)
  if (shown.selbstlern && shown.selbstlern.guide && !(files0.results || []).some((f) => f.id === shown.selbstlern.guide.fileId && f.mime === "application/pdf")) delete shown.selbstlern.guide;
  const upTo = p && p.shown_until && p.shown_until < p.pages ? p.shown_until : null;
  // nächste Sitzung mit der Lehrkraft: Fälligkeit der Hausaufgabe und Ende der KI-Chatbots (eine Abfrage)
  const nextT = selbst ? await nextTeacherLesson(c.db, lesson) : null;
  // der Standardtext der Hausaufgabe nennt immer den aktuellen Termin der nächsten Stunde mit der Lehrkraft
  const hw = selbst && hw0 ? selbstlernHomeworkNow(hw0, nextT ? nextT.date : null) : hw0;
  const win = sd ? selbstWindow(timed, nextT || dayAfter) : null;
  const hasBot = sd && !!shown.selbstlern && shown.selbstlern.stationen.some((x) => x.typ === "erklaer_chatbot");
  const aiOn = sd ? !!win && lesson.student_ai !== 0 && c.now <= win.end : !!times && lesson.student_ai !== 0 && c.now <= times.end;
  const providers = aiOn || hasBot ? await taskProviders(c.db, "erklaeren", c.env) : null;
  // Material mit eigener Materialfolie erst, wenn die Folie live gezeigt bzw. das Material freigegeben wurde (Nachtrag 44) – wartendes erscheint gar nicht
  // (kein Titel, kein Code, kein Link), sein Notfall-Feibeitsblatt auch nicht; revealAt vergleicht die Seite mit dem Stand des Durable Objects
  const gate = studentGate({ ...timed, reveals: lesson.reveals }, (pres.results || [])[0] || null, files.results || [], sheets.results || [], c.now);
  // (immer nach dem echten Beginn – der Testschalter DEV_IGNORE_START_GATE öffnet nur den Zugang, nie die Liste: sonst nennte sie spätere Sitzungen)
  const unit = (unitRows ? unitRows.results || [] : []).filter((x) => x.id === lesson.id || lessonStarted(x.lesson_date, x.start_time, c.now))
    .map((x) => ({ id: x.id, title: x.title, date: x.lesson_date || null, durationMin: x.duration_min || null, current: x.id === lesson.id }));
  const absent = lesson.sub_status === SELBSTLERN || lesson.sub_status === "aktiv";
  return { ok: true, lesson: { ...lessonCard(timed, joinedAt, c.now), date: lesson.lesson_date || null }, ...(unit.length > 1 ? { unit } : {}),
    files: revealFilterFiles(files.results || [], gate).map(studentFileOut),
    // „Inhalte dieser Sitzung“ (Nachtrag 65): {id, name, size, createdAt} der gedruckten PDF – sonst fehlt das Feld (ältere Seiten zeigen nichts)
    ...(inh && !absent && hasTermCards(lesson.klass) ? { contents: { id: inh.id, name: inh.name, size: inh.size, createdAt: inh.created_at } } : {}),
    // Musterlösung der Selbstlern-Phase (Nachtrag 63): {files (freigegeben), pending (Zahl der noch nicht freigegebenen), next ({date, startTime} der nächsten Sitzung,
    // nur solange eine wartet)} – ohne Musterlösung fehlt das Feld
    ...(sol ? { solution: { files: sol.open.map(studentFileOut), pending: sol.pending, next: sol.pending ? sol.next : null } } : {}),
    // Escape-Finale nur über den Tunnel; again = aus einer früheren Sitzung des Kurses wieder gebraucht (Nachtrag 45: mit dem Zwischenstand weiterarbeiten)
    sheets: revealFilterSheets((sheets.results || []).filter((s) => s.kind !== "escape"), gate).map((s) => ({ code: s.code, title: s.title, ...(s.again ? { again: true } : {}) })),
    revealAt: gate.revealAt,
    presentation: p ? { name: p.name, pages: p.pages, unlockAt, unlocked: unlockAt !== null && c.now >= unlockAt, upTo } : null,
    homework: hw ? { text: hw, dueDate: selbst ? (nextT ? nextT.date : null) : await nextLessonDate(c.db, lesson) } : null,
    // wann sich die Ansicht ändert (Begriffshilfe beginnt/endet, Hausaufgabe erscheint, Präsentation wird frei) – unabhängig davon, ob es eine Hausaufgabe gibt
    // (Nachtrag 44, Teil 2: auch der geplante Beginn der späteren Sitzung und die halbe Stunde davor – ab dort fragt die Seite jede Minute, newerSoon)
    changesAt: [...(times ? [times.start, times.end + 1000, times.homeworkAt, times.presentationAt] : []), ...(win ? [win.start, win.end + 1000] : []),
      ...(sol && sol.pending && sol.at !== null ? [sol.at] : []),   // Nachtrag 63: Beginn der nächsten Sitzung – dann erscheint die Musterlösung
      ...(newer.nextAt !== null ? [newer.nextAt - NEWER_POLL_MS, newer.nextAt] : []),
      // (Gymnasium: dazu der Zeitpunkt der Fachbegriffe – unabhängig davon, ob es welche gibt, Nachtrag 44/47)
      ...(times && hasTermCards(lesson.klass) ? [times.termsAt] : []),
      // Nachtrag 65: die PDF „Inhalte dieser Sitzung“ wird gerade abgeglichen bzw. gedruckt – gleich noch einmal nachsehen
      ...(cWait ? [c.now + CONTENTS_POLL_MS] : [])].filter((t) => t > c.now),
    // Nachtrag 44 (Teil 2): eine spätere Sitzung des Kurses ist schon dran – nur ja/nein (der Zeitpunkt steht als Neuladen in changesAt)
    newer: newer.newer,
    // … bzw. beginnt heute in höchstens 30 Minuten und wird noch nicht live gezeigt: die sichtbare Seite fragt bis dahin jede Minute (Gegenprüfung)
    newerSoon: newer.soon,
    // KI-Begriffshilfe: nur zwischen Beginn und Ende der Stunde (Selbstlern-Phase: bis zur nächsten Stunde mit der Lehrkraft); die Dienste stehen im Einwilligungstext
    aiHelp: aiOn ? { start: sd ? win.start : times.start, end: sd ? win.end : times.end, providers, ...(sd ? { selbstlern: true, untilNext: win.untilNext } : {}) } : null,
    // Erklär-Chatbot der Stationen (nur Selbstlern-Phase mit iPads): Zeitraum wie die Begriffshilfe (unabhängig von ihrem Schalter in der Sitzung)
    ...(hasBot ? { explain: win ? { start: win.start, end: win.end, untilNext: win.untilNext, providers } : { start: null, end: null, untilNext: false, providers } } : {}),
    substitute: shown.substitute, ...(shown.selbstlern ? { selbstlern: shown.selbstlern } : {}),
    // Fachbegriffe dieser Sitzung als Karteikarten (Nachtrag 44, Teil 3): [{term, definition}] erst ab 2 Minuten vor dem Ende, sonst null
    terms: termsShown(timed, c.now),
    // Abstimmungsergebnis (Nachtrag 46): Ergebnisse beendeter Umfragen dieser Sitzung – nur Frage, Antworten und Zahlen je Antwort. Ob eine eben beendete
    // Umfrage schon enthalten ist, erkennt die Seite an now (Zeitpunkt dieser Antwort) gegenüber pollAt des Durable Objects
    polls: selbst ? [] : pollResultsForStudents(lesson.polls),
    // Wortwolke und Textbündel (Nachtrag 54): Ergebnisse beendeter Sammlungen – nur Art, Fragestellung und die Einträge, die die Lehrkraft nicht ausgeblendet hat
    // (nie, wer was geschickt hat); ob eine eben beendete schon enthalten ist, erkennt die Seite an now gegenüber collectAt des Durable Objects
    collects: selbst ? [] : collectResultsForStudents(lesson.collects),
    // Argumentationswippe (Nachtrag 70): die Wippen, deren Folie die Präsentation schon gezeigt hat – nur Folie, Beurteilungsfrage und Aufgabe (die Argumente liegen
    // nur auf dem Gerät); so bekommt auch ein Gerät, das später dazukommt, das Fenster
    wippes: selbst ? [] : preview ? previewWippes(lesson.wippes, (pres.results || [])[0] || null, preview.stand, c.now) : unlockedForStudents(lesson.wippes),
    feibeitsblattUrl: c.env.FEIBEITSBLATT_URL || "https://feibeitsblatt.janrickmer.de/",
    now: c.now };
}
/* Vorschau: die bis dahin live gezeigten Wippen; nach der Stunde dazu alle Wippe-Folien der Präsentation (bis „Bis hier gezeigt“) */
function previewWippes(raw, p, stand, now) {
  const list = unlockedData(raw).filter((x) => stand !== "beginn" || x.at <= now);
  if (p && stand !== "beginn") {
    const d = wippeSlidesData(p.wippe_slides, p.pages), polls = pollSlidesOf({ polls: pollSlidesData(p.poll_slides, p.pages) });
    const collects = withoutPollSlides(collectSlidesOf({ collects: collectSlidesData(p.collect_slides, p.pages) }), polls);
    for (const w of withoutOtherSlides(d.hand || d.pdf || [], polls, collects)) if (w.kind === "wippe" && w.n <= studentSlideLimit(p)) list.push({ k: wippeKey(p.id, w.n), n: w.n, q: w.q, task: w.task, at: now });
  }
  return unlockedForStudents({ list });
}

/* ---------- Schüleransicht ausprobieren (Umbau 4.H3, Wunsch 7, E58): dieselbe Antwort wie für Schüler:innen, zu einer gedachten Zeit – nur lesend ---------- */
export const PREVIEW_STANDS = ["beginn", "danach", "naechste"];
/* gedachte Zeit je Stand. next = nächste Sitzung der Lerngruppe ({date, startTime} oder null). → {now (gedacht), from (ab wann das wirklich gilt, ms oder null),
   timed (Sitzung mit Ersatzwerten: heute, 8:00 Uhr, 45 Minuten)} */
export function previewTimes(l, next, stand, realNow) {
  const timed = { ...l, lesson_date: l.lesson_date || berlinToday(realNow), start_time: l.start_time || "08:00", duration_min: l.duration_min || 45 };
  const t = timesOf(timed), real = timesOf(l);
  if (stand === "beginn") return { now: t.start, from: null, timed };
  if (stand === "danach") return { now: t.end + 10 * 60e3, from: real ? real.presentationAt : null, timed };
  const at = next ? solutionRelease(next, null, 0).at : null;
  const dayAfter = lessonStartAt(timed.lesson_date, timed.start_time) + 864e5;
  // eine Minute nach dem Beginn: die KI-Begriffshilfe einer Selbstlern-Phase ist dann vorbei
  return { now: Math.max(at === null ? dayAfter : at, t.end + 10 * 60e3) + 60e3, from: at, timed };
}
export async function routeTeacherStudentView(c, lessonId) {
  await requireTeacher(c);
  const stand = new URL(c.request.url).searchParams.get("stand") || "beginn";
  if (!PREVIEW_STANDS.includes(stand)) throw bad("Unbekannter Stand der Vorschau.");
  const lesson = await c.db.prepare("SELECT l.collects, l.wippes, " + CONTENTS_COLS + ", " + LESSON_COLS + ", l.created_at, l.reveals, l.terms, l.polls FROM lessons l WHERE l.id=?1").bind(lessonId).first();
  if (!lesson || lesson.subject === GS_SUBJECT) throw new HttpError(404, "not_found", "Zu dieser Sitzung gibt es keine Schüleransicht.");
  const pt = previewTimes(lesson, nextSessionOf(await nextSessionStmt(c.db, lesson).first()), stand, c.now);
  // „Zu Beginn“: Freigaben und Ergebnisse nur, soweit es sie da schon gab (später zählt alles – die gedachte Zeit ist bei Ersatzwerten nur ungefähr)
  const before = (xs) => (stand === "beginn" ? xs.filter((x) => x.at <= pt.now) : xs), r = revealsOf(lesson.reveals);
  const then = { ...lesson, reveals: { v: 1, seen: before(r.seen), refs: before(r.refs) }, polls: { list: before(pollResultsData(lesson.polls)) }, collects: { list: before(collectResultsData(lesson.collects)) } };
  const data = await lessonAnswer({ ...c, now: pt.now }, then, c.now, { timed: { ...pt.timed, reveals: then.reveals }, stand });
  // ob gerade live gezeigt wird, entscheidet die echte Zeit – die Vorschau selbst verbindet sich nie
  const live = await liveStateWithin(c, lessonId);
  return json({ ...data, changesAt: [], newerSoon: false, preview: { stand, from: pt.from, live: !!(live && live.active) } });
}
/* Datei, Präsentation und Folien für die Vorschau: dieselbe Auslieferung wie bei den Schüler:innen, nur mit requireTeacher statt Zugang und Uhrzeit */
export async function routeTeacherStudentFileLink(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "student" || f.kind !== "file" || f.status !== "ready") throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  return fileLinkAnswer(c, f);
}
async function teacherPresentation(c, lessonId, cols) {
  await requireTeacher(c);
  const f = await c.db.prepare("SELECT " + cols + " FROM files WHERE lesson_id=?1 AND area='presentation' AND status='ready' LIMIT 1").bind(lessonId).first();
  if (!f) throw new HttpError(404, "not_found", "Zu dieser Sitzung gibt es noch keine Präsentation.");
  return f;
}
export async function routeTeacherStudentPresentationLink(c, lessonId) {
  return presentationLinkAnswer(c, await teacherPresentation(c, lessonId, "*"));
}
export async function routeTeacherStudentPresentationSlides(c, lessonId) {
  return presentationSlidesAnswer(c, await teacherPresentation(c, lessonId, SLIDE_COLS));
}

/* Datei der Liste für die Schüler:innen (auch die freigegebene Musterlösung) */
const studentFileOut = (f) => ({ id: f.id, kind: f.kind, name: f.name, mime: f.mime, size: f.size, createdAt: f.created_at, ...(f.kind === "text" ? { text: f.text || "" } : {}),
  ...(f.kind === "link" ? { url: cleanWebUrl(f.text) || "" } : {}), ...(f.source === "notfall" ? { notfall: true, ...(f.fb_code ? { fbCode: f.fb_code } : {}) } : {}) });
/* Musterlösung einer Selbstlern-Phase (Nachtrag 63): welche schon frei sind (ab dem Beginn der nächsten Sitzung next bzw. von Hand) und wie viele noch warten.
   sols = Dateien mit release_after; ohne sie null → {open, pending, at (Beginn der nächsten Sitzung in ms oder null), next} */
export function solutionView(sols, next, now) {
  if (!sols.length) return null;
  const rel = sols.map((f) => ({ f, r: solutionRelease(next, f.released_at, now) }));
  return { open: rel.filter((x) => x.r.released).map((x) => x.f), pending: rel.filter((x) => !x.r.released).length, at: rel[0].r.at, next };
}
export async function routeStudentFileLink(c, fileId) {
  await requireStudent(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "student" || f.kind !== "file" || f.status !== "ready") throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  const { lesson } = await requireAccess(c, f.lesson_id);
  if (f.source === SELBSTLERN && lesson.sub_status !== SELBSTLERN) throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  // Musterlösung (Nachtrag 63): erst ab dem Beginn der nächsten Sitzung bzw. nach „Jetzt freigeben“ – vorher auch nicht über einen Link (nur dann eine Abfrage mehr)
  if (f.release_after && !solutionRelease(nextSessionOf(await nextSessionStmt(c.db, lesson).first()), f.released_at, c.now).released) throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  // wartet die Datei noch auf ihre Materialfolie (Nachtrag 44), gibt es auch über diesen Weg nichts (eine Abfrage mehr nur mit Präsentation)
  if (await fileWaits(c, lesson, f)) throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  return fileLinkAnswer(c, f);
}
async function fileLinkAnswer(c, f) {
  // Erklärvideo bzw. -podcast (Nachtrag 75): inline zum Abspielen und länger gültig – der Player holt die Datei in Stücken, solange er spielt
  const media = isMediaMime(f.mime);
  return json({ ok: true, url: await downloadUrl(requireSecret(c.env), f, media, media ? MEDIA_LINK_TTL_MS : 10 * 60e3, c.now) });
}

/* Wartet die Datei (bzw. ihr Feibeitsblatt) noch auf ihre Materialfolie? Ohne Beginn bzw. Dauer, in Jg. 5/6 und ohne die Lehrkraft (Selbstlern-Phase, Vertretung)
   wartet nichts – dann keine Abfrage; sonst ein Batch (Präsentation, Material, Feibeitsblätter): die Zuordnung braucht die ganze Liste (der längste Titel gilt) */
async function fileWaits(c, lesson, f) {
  if (REVEAL_ABSENT.includes(lesson.sub_status) || !timesOf(lesson) || isAnalogClass(lesson.klass)) return false;
  const [pres, files, sheets] = await c.db.batch([
    c.db.prepare("SELECT pages, shown_until, code_slides FROM files WHERE lesson_id=?1 AND area='presentation' AND status='ready' LIMIT 1").bind(f.lesson_id),
    c.db.prepare("SELECT id, kind, name, source, fb_code, status, area, notes_of FROM files WHERE lesson_id=?1 AND area='student' AND status='ready'").bind(f.lesson_id),
    c.db.prepare("SELECT code, title, kind FROM fb_sheets WHERE lesson_id=?1").bind(f.lesson_id),
  ]);
  const gate = studentGate(lesson, (pres.results || [])[0] || null, files.results || [], sheets.results || [], c.now);
  return gate.hidden.has(revealRefOf(f));
}

// Präsentation frei? Erst 5 Minuten nach dem Ende der Sitzung (ohne Beginn oder Dauer nie) – für die PDF und für das Folienfenster
async function releasedPresentation(c, lessonId, cols) {
  const { lesson } = await requireAccess(c, lessonId);
  if (lesson.sub_status === SELBSTLERN) throw new HttpError(404, "not_found", "In dieser Selbstlern-Phase gibt es keine Präsentation aus dem Unterricht – die Stationen findest du im Ablaufplan.");
  const times = timesOf(lesson);
  if (!times) throw new HttpError(403, "not_yet", "Die Präsentation kannst du nach dem Unterricht selbst öffnen – deine Lehrkraft hat die Uhrzeit der Sitzung noch nicht eingetragen.");
  if (c.now < times.presentationAt) throw new HttpError(403, "not_yet", "Die Präsentation kannst du ab " + fmtClockBerlin(times.presentationAt) + " Uhr selbst öffnen (5 Minuten nach dem Unterricht).", { unlockAt: times.presentationAt });
  const f = await c.db.prepare("SELECT " + cols + " FROM files WHERE lesson_id=?1 AND area='presentation' AND status='ready' LIMIT 1").bind(lessonId).first();
  if (!f) throw new HttpError(404, "not_found", "Zu dieser Sitzung gibt es noch keine Präsentation.");
  return f;
}

export async function routeStudentPresentationLink(c, lessonId) {
  return presentationLinkAnswer(c, await releasedPresentation(c, lessonId, "*"));
}
async function presentationLinkAnswer(c, f) {
  const body = await readJson(c.request, 1000);
  // letzte gezeigte Folie markiert: nur die gekürzte PDF (Folie 1 bis zur Markierung), nie die vollständige
  const cut = f.shown_until && f.shown_until < f.pages;
  if (cut && !f.cut_size) throw new HttpError(409, "not_ready", "Die Präsentation wird gerade vorbereitet. Bitte versuch es gleich noch einmal.");
  // trägt die hochgeladene PDF Notizen der Lehrkraft bzw. Anhänge (Nachtrag 20): nur die bereinigte Fassung, nie die hochgeladene
  if (!cut && f.clean_size != null && !(f.clean_size > 0)) throw new HttpError(409, "not_ready", "Die Präsentation wird gerade vorbereitet. Bitte versuch es gleich noch einmal.");
  // Fotos vom Tafelbild (Nachtrag 64): auf den freigegebenen Sicherungsfolien – der Browser setzt sie in die PDF ein (name: Name der Datei beim Herunterladen)
  const secret = requireSecret(c.env), tafel = await studentTafel(secret, f, 1, studentSlideLimit(f), c.now, c.now + 10 * 60e3);
  return json({ ok: true, url: await downloadUrl(secret, f, body.inline !== false, 10 * 60e3, c.now, cut ? "cut" : f.clean_size > 0 ? "clean" : ""),
    ...(tafel.length ? { tafel, name: cut ? cutName(f) : f.name } : {}) });
}
/* Fotos vom Tafelbild (Nachtrag 64) auf den Folien from…upTo (nie jenseits der freigegebenen): [{n, url (p=st, gültig bis exp), box, w, h, v}] – nur auf Folien, die
   Sicherungsfolien sind */
async function studentTafel(secret, f, from, upTo, now, exp) {
  const slides = tafelSlidesData(f.tafel_slides, f.pages), out = [];
  for (const p of tafelPhotosData(f.tafel_photos, f.pages)) {
    const mark = p.n >= from && p.n <= upTo ? tafelAt(slides, p.n) : null;
    if (mark) out.push({ n: p.n, url: await tafelPhotoUrl(secret, f.id, p.n, p.v, exp - now, now, true), box: mark.box, w: p.w, h: p.h, v: p.v });
  }
  return out;
}

/* Folienfenster nach der Sitzung (Nachtrag 19): signierte, kurzlebige Links auf die Folienbilder from…to – höchstens STUDENT_SLIDE_BLOCK
   auf einmal (je Folie ein HMAC) und nie jenseits der markierten letzten gezeigten Folie (wie die heruntergeladene PDF). Ohne Folienbilder
   (ältere Präsentation) ist slides leer – die Seite bietet dann nur die PDF an. */
const SLIDE_COLS = "id, pages, shown_until, video_slides, tafel_slides, tafel_photos";
export async function routeStudentPresentationSlides(c, lessonId) {
  return presentationSlidesAnswer(c, await releasedPresentation(c, lessonId, SLIDE_COLS));
}
async function presentationSlidesAnswer(c, f) {
  const body = await readJson(c.request, 1000);
  const total = studentSlideLimit(f), from = Number(body.from), to = body.to === undefined ? from : Number(body.to);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) throw bad("Ungültige Foliennummer.");
  if (from > total) throw new HttpError(403, "not_shown", total < f.pages ? "So weit seid ihr im Unterricht nicht gekommen – freigegeben " + (total === 1 ? "ist nur Folie 1." : "sind Folie 1 bis " + total + ".")
    : "Diese Folie gibt es in der Präsentation nicht.", { total });
  const last = Math.min(to, total, from + STUDENT_SLIDE_BLOCK - 1);
  const rows = await c.db.prepare("SELECT n, w, h FROM slides WHERE file_id=?1 AND n BETWEEN ?2 AND ?3 ORDER BY n").bind(f.id, from, last).all();
  const secret = requireSecret(c.env), exp = studentSlideExp(c.now), slides = [];
  // Videofolien (Nachtrag 38): nach der Stunde unter der Folie der Link zu YouTube (live sehen die Schüler:innen nur die Folie)
  const videos = videoSlidesOf({ videos: videoSlidesData(f.video_slides, f.pages) });
  // Fotos vom Tafelbild (Nachtrag 64): je Sicherungsfolie mit Foto {url, box, w, h} – das Folienfenster setzt es in die freie Fläche
  const tafel = await studentTafel(secret, f, from, last, c.now, exp);
  for (const r of rows.results || []) {
    const v = videoAt(videos, r.n), t = tafel.find((x) => x.n === r.n);
    slides.push({ n: r.n, w: r.w || null, h: r.h || null, url: await studentSlideUrl(secret, f.id, r.n, exp, c.now),
      ...(v ? { video: { url: videoWatchUrl(v), title: v.title || "", clip: videoClipText(v) } } : {}), ...(t ? { tafel: { url: t.url, box: t.box, w: t.w, h: t.h, v: t.v } } : {}) });
  }
  return json({ ok: true, total, from, to: last, exp, slides });
}

/* KI-Begriffshilfe (Wunsch der Lehrkraft vom 10.11.2026): nur mit Einwilligung, nur während der Stunde, nur Fachbegriffe und Unterrichtsinhalt.
   Gesendet wird nur die Frage (und die letzten Fragen und Antworten dieses Gesprächs aus dem Browser) – nie eine Kennung des Geräts.
   Nichts davon wird gespeichert oder protokolliert. */
export async function routeStudentAsk(c, lessonId) {
  const { student, lesson } = await requireAccess(c, lessonId);
  const t = timesOf(lesson), sd = selbstDigital(lesson);
  if (lesson.student_ai === 0) throw new HttpError(403, "ai_off", "Deine Lehrkraft hat die KI-Begriffshilfe für diese Sitzung ausgeschaltet.");
  if (sd) {
    // Selbstlern-Phase: ab dem Beginn der Sitzung bis zur nächsten Stunde mit der Lehrkraft (die Stationen sind bis dahin Hausaufgabe)
    const win = selbstWindow(lesson, await nextTeacherLesson(c.db, lesson));
    if (!win || c.now < win.start || c.now > win.end) throw new HttpError(403, "not_now", selbstNotNow(win, c.now, "Die KI-Begriffshilfe", "Die KI-Begriffshilfe gibt es nicht mehr"));
  } else if (!t || c.now < t.start || c.now > t.end) throw new HttpError(403, "not_now", "Die KI-Begriffshilfe gibt es nur während der Unterrichtsstunde.");
  const body = await readJson(c.request, 20000);
  if (body.consent !== true) throw bad("Bitte willige zuerst ein, dass du die KI-Begriffshilfe nutzen möchtest.");
  const q = cleanLine(body.question, STUDENT_HELP_LIMITS.question);
  if (q.length < 2) throw bad("Bitte gib deine Frage ein.");
  const devKey = "ask:dev:" + student.id, lesKey = "ask:l:" + lessonId;
  let ms = await lockedFor(c.db, devKey, c.now);
  if (ms) throw lockedError(ms, "Du hast gerade sehr viele Fragen gestellt. Bitte warte " + fmtWait(ms) + " – oder frag deine Lehrkraft.");
  ms = await lockedFor(c.db, lesKey, c.now);
  if (ms) throw lockedError(ms, "Die KI-Begriffshilfe ist für diese Sitzung gerade ausgelastet. Bitte versuch es in " + fmtWait(ms) + " noch einmal.");
  await registerFail(c.db, devKey, LOCKS.askDevice, c.now);
  await registerFail(c.db, lesKey, LOCKS.askLesson, c.now);
  let hist = (Array.isArray(body.history) ? body.history : []).slice(-STUDENT_HELP_LIMITS.history)
    .map((x) => ({ q: cleanLine(x && x.q, STUDENT_HELP_LIMITS.question), a: cleanText(x && x.a, STUDENT_HELP_LIMITS.answer).trim(), sig: x && x.sig })).filter((x) => x.q && x.a);
  // Selbstlern-Phase (ohne Aufsicht, bis zur nächsten Stunde mit der Lehrkraft): nur unterschriebene frühere Antworten zählen – wie beim Erklär-Chatbot
  const secret = sd ? requireSecret(c.env) : null;
  if (sd) { const okH = []; for (const x of hist) if (await hmacOk(secret, helpSigText(lessonId, x.q, x.a), x.sig)) okH.push(x); hist = okH; }
  const extra = await c.db.prepare("SELECT topic, portal FROM lessons WHERE id=?1").bind(lessonId).first();
  // Selbstlern-Phase: eigene Regeln (Verständnisfragen, keine Stationen oder Hausaufgaben erledigen) – aus gespeicherten Daten, nie aus dem Browser
  const sp = sd ? readSelbstlern((await getSubstitute(c.db, lessonId) || {}).proposal) : null;
  const system = sd ? selbstlernHelpPrompt({ ...lesson, topic: extra && extra.topic }, sp ? sp.stationen : []) : studentHelpPrompt({ ...lesson, topic: extra && extra.topic, portal: extra && extra.portal });
  const messages = [{ role: "system", content: system },
    ...hist.flatMap((x) => [{ role: "user", content: x.q }, { role: "assistant", content: x.a }]), { role: "user", content: q }];
  let r;
  try { r = await callTask(c.env, c.db, "erklaeren", messages, { maxTokens: TASKS.erklaeren.maxTokens }); }
  catch { throw new HttpError(502, "ai_error", "Die KI-Begriffshilfe antwortet gerade nicht. Versuch es gleich noch einmal oder frag deine Lehrkraft."); }
  const answer = cleanText(r && r.text, STUDENT_HELP_LIMITS.answer).trim() || "Dazu kann ich gerade nichts sagen. Frag bitte deine Lehrkraft.";
  return json({ ok: true, answer, ...(sd ? { q, sig: await hmac(secret, helpSigText(lessonId, q, answer)) } : {}) });
}

/* Erklär-Chatbot einer Station (Selbstlern-Phase, Nachtrag 29 Teil B): die Schülerin bzw. der Schüler erklärt, der Chatbot fragt kritisch nach.
   Den System-Prompt baut der Worker aus der gespeicherten Station (Auftrag, Kernpunkte, Fehlvorstellungen – die Kernpunkte sieht der Browser nie) und der
   Lerngruppe; vom Browser kommen nur die Kennung der Station, die Nachricht und der bisherige Verlauf – frühere Antworten des Chatbots gelten nur mit
   ihrer Unterschrift (HMAC), sonst entfallen sie. Dieselbe Einwilligung, dieselben Grenzen und dieselbe Kette der kostenlosen KI-Dienste wie die
   KI-Begriffshilfe (Aufgabe „erklaeren“); nichts wird gespeichert oder protokolliert, nie eine Kennung des Geräts an die KI. */
export async function routeStudentExplain(c, lessonId) {
  const { student, lesson } = await requireAccess(c, lessonId);
  if (!selbstDigital(lesson)) throw new HttpError(404, "not_found", "In dieser Sitzung gibt es keinen Erklär-Chatbot.");
  const win = selbstWindow(lesson, await nextTeacherLesson(c.db, lesson));
  if (!win || c.now < win.start || c.now > win.end) throw new HttpError(403, "not_now", selbstNotNow(win, c.now, "Den Erklär-Chatbot", "Den Erklär-Chatbot gibt es nicht mehr"));
  const body = await readJson(c.request, 40000);
  if (body.consent !== true) throw bad("Bitte willige zuerst ein, dass du die KI-Chatbots nutzen möchtest.");
  const p = readSelbstlern((await getSubstitute(c.db, lessonId) || {}).proposal);
  const station = p && typeof body.station === "string" ? p.stationen.find((x) => x.id && x.id === body.station && x.typ === "erklaer_chatbot" && x.bot) : null;
  if (!station) throw new HttpError(404, "not_found", "Diese Station gibt es nicht mehr – deine Lehrkraft hat die Selbstlern-Phase geändert. Lade die Seite neu.");
  const L = EXPLAIN_BOT_LIMITS, msg = cleanText(body.message, L.message).trim();
  if (body.finish !== true && msg.length < 2) throw bad("Bitte schreib zuerst deine Erklärung.");
  // dieselben Grenzen wie die KI-Begriffshilfe (gemeinsame Zähler je Gerät und je Sitzung)
  const devKey = "ask:dev:" + student.id, lesKey = "ask:l:" + lessonId;
  let ms = await lockedFor(c.db, devKey, c.now);
  if (ms) throw lockedError(ms, "Du hast gerade sehr viele Nachrichten geschrieben. Bitte warte " + fmtWait(ms) + " – oder schreib deine Erklärung so lange in dein Heft.");
  ms = await lockedFor(c.db, lesKey, c.now);
  if (ms) throw lockedError(ms, "Der Erklär-Chatbot ist für diese Sitzung gerade ausgelastet. Bitte versuch es in " + fmtWait(ms) + " noch einmal.");
  await registerFail(c.db, devKey, LOCKS.askDevice, c.now);
  await registerFail(c.db, lesKey, LOCKS.askLesson, c.now);
  const secret = requireSecret(c.env), hist = [];
  for (const x of (Array.isArray(body.history) ? body.history : []).slice(-L.history)) {
    const q = cleanText(x && x.q, L.message).trim(), a = cleanText(x && x.a, L.answer).trim();
    if (q && a && (await hmacOk(secret, explainSigText(lessonId, station.id, q, a), x && x.sig))) hist.push({ q, a });
  }
  // beenden: auf Wunsch oder spätestens mit der letzten Nachricht eines Gesprächs – dann Rückmeldung statt Rückfrage
  const done = body.finish === true || hist.length >= L.history - 1;
  const extra = await c.db.prepare("SELECT topic FROM lessons WHERE id=?1").bind(lessonId).first();
  const q = msg || EXPLAIN_FINISH_MESSAGE;
  const messages = [{ role: "system", content: explainBotPrompt({ ...lesson, topic: extra && extra.topic }, station.bot, { finish: done }) },
    ...hist.flatMap((x) => [{ role: "user", content: x.q }, { role: "assistant", content: x.a }]), { role: "user", content: q }];
  let r;
  try { r = await callTask(c.env, c.db, "erklaeren", messages, { maxTokens: TASKS.erklaeren.maxTokens }); }
  catch { throw new HttpError(502, "ai_error", "Der Erklär-Chatbot antwortet gerade nicht. Versuch es gleich noch einmal – oder schreib deine Erklärung so lange in dein Heft."); }
  const answer = cleanText(r && r.text, L.answer).trim() || "Dazu kann ich gerade nichts sagen. Erklär es mir bitte noch einmal mit anderen Worten.";
  return json({ ok: true, q, answer, done, ...(done ? {} : { sig: await hmac(secret, explainSigText(lessonId, station.id, q, answer)) }) });
}

export async function routeStudentLiveTicket(c, lessonId) {
  const { student } = await requireAccess(c, lessonId);
  return json({ ok: true, ...(await liveTicket(c, lessonId, "student", student.id)) });
}
/* Anonyme Umfrage (Nachtrag 46): eine Stimme abgeben. Das Durable Object nimmt sie nur an, solange die Live-Präsentation genau diese Umfragefolie zeigt, und
   je Gerät nur einmal: voter ist ein Prüfwert (HMAC) aus Sitzung, Umfrage und Gerät – das Objekt speichert ihn getrennt von den Antworten und kennt das Gerät
   selbst nie. Welche Antwort ein Gerät gewählt hat, wird nirgends festgehalten. */
export async function routeStudentPollVote(c, lessonId) {
  const { student } = await requireAccess(c, lessonId);
  const body = await readJson(c.request, 2000);
  if (typeof body.k !== "string" || !POLL_KEY_RE.test(body.k) || !Number.isInteger(body.choice)) throw new HttpError(400, "poll_choice", POLL_ERRORS.choice);
  const voter = await hmac(requireSecret(c.env), "poll|" + lessonId + "|" + body.k + "|" + student.id);
  let d = null;
  try { d = await (await stub(c.env, lessonId).fetch("https://live/poll-vote?lid=" + lessonId, { method: "POST", body: JSON.stringify({ k: body.k, choice: body.choice, voter }) })).json(); } catch {}
  if (!d) throw new HttpError(503, "poll_failed", "Deine Stimme konnte gerade nicht gezählt werden. Bitte versuch es gleich noch einmal.");
  if (!d.ok) throw new HttpError(409, "poll_" + d.code, POLL_ERRORS[d.code] || POLL_ERRORS.not_open);
  return json({ ok: true });
}
/* Wortwolke bzw. Textbündel (Nachtrag 54): einen Begriff bzw. kurzen Text schicken. Das Durable Object nimmt ihn nur an, solange die Live-Präsentation genau diese
   Sammelfolie zeigt, und je Gerät höchstens so viele, wie die Lehrkraft festgelegt hat: voter ist ein Prüfwert (HMAC) aus Sitzung, Sammlung und Gerät – das Objekt
   zählt je Prüfwert nur, wie viele Einträge kamen (getrennt von den Einträgen) und kennt das Gerät selbst nie. Welcher Eintrag von welchem Gerät kam, wird nirgends
   festgehalten. id = Kennung eines Kurztexts (zum Ausblenden durch die Lehrkraft), vom Server erzeugt. */
export async function routeStudentCollect(c, lessonId) {
  const { student } = await requireAccess(c, lessonId);
  const body = await readJson(c.request, 20000);
  if (typeof body.k !== "string" || !COLLECT_KEY_RE.test(body.k)) throw new HttpError(400, "collect_not_open", COLLECT_ERRORS.not_open);
  if (typeof body.text !== "string") throw new HttpError(400, "collect_empty", COLLECT_ERRORS.empty);
  if (body.text.length > 2000) throw new HttpError(400, "collect_too_long", COLLECT_ERRORS.too_long);
  const voter = await hmac(requireSecret(c.env), "collect|" + lessonId + "|" + body.k + "|" + student.id);
  let d = null;
  try { d = await (await stub(c.env, lessonId).fetch("https://live/collect-add?lid=" + lessonId, { method: "POST", body: JSON.stringify({ k: body.k, text: body.text, voter, id: randomId(4) }) })).json(); } catch {}
  if (!d || typeof d !== "object") throw new HttpError(503, "collect_failed", "Dein Eintrag konnte gerade nicht gesendet werden. Bitte versuch es gleich noch einmal.");
  if (!d.ok) { const code = typeof d.code === "string" && Object.hasOwn(COLLECT_ERRORS, d.code) ? d.code : "not_open"; throw new HttpError(409, "collect_" + code, collectErrorText(code, d.kind === "texts" ? "texts" : "cloud")); }
  return json({ ok: true, used: d.used, max: d.max });
}
/* Plenums-Argumente (Nachtrag 70): eine Bewertung eines Arguments – nur während das Plenum live gezeigt wird und die Lehrkraft das Bewerten freigegeben hat; je Gerät und
   Argument eine (änderbar, w = 0 nimmt sie zurück). Anonym: Das Durable Object kennt nur einen Prüfwert aus Gerät und Plenum, nie das Gerät selbst */
export async function routeStudentPlenum(c, lessonId) {
  const { student } = await requireAccess(c, lessonId);
  const body = await readJson(c.request, 2000);
  if (typeof body.k !== "string" || !WIPPE_KEY_RE.test(body.k)) throw new HttpError(400, "plenum_not_open", PLENUM_ERRORS.not_open);
  if (typeof body.arg !== "string" || !ARG_ID_RE.test(body.arg)) throw new HttpError(400, "plenum_gone", PLENUM_ERRORS.gone);
  if (![-3, -2, -1, 0, 1, 2, 3].includes(body.w)) throw new HttpError(400, "plenum_weight", PLENUM_ERRORS.weight);
  const voter = await hmac(requireSecret(c.env), "plenum|" + lessonId + "|" + body.k + "|" + student.id);
  let d = null;
  try { d = await (await stub(c.env, lessonId).fetch("https://live/plenum-rate?lid=" + lessonId, { method: "POST", body: JSON.stringify({ k: body.k, arg: body.arg, w: body.w, voter }) })).json(); } catch {}
  if (!d || typeof d !== "object") throw new HttpError(503, "plenum_failed", "Deine Bewertung konnte gerade nicht gesendet werden. Bitte versuch es gleich noch einmal.");
  if (!d.ok) { const code = typeof d.code === "string" && Object.hasOwn(PLENUM_ERRORS, d.code) ? d.code : "not_open"; throw new HttpError(409, "plenum_" + code, plenumErrorText(code)); }
  return json({ ok: true });
}
export async function routeStudentLiveState(c, lessonId) {
  await requireAccess(c, lessonId);
  return json({ ok: true, live: await liveState(c, lessonId, "student") });
}
