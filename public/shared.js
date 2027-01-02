// shared.js – gemeinsame Logik für Browser und Worker (ES-Modul, keine DOM-Zugriffe außer dem Lesen der öffentlichen Adresse – PUBLIC_URL; einzige Abhängigkeit: fbwippe.js, ebenfalls ohne Abhängigkeiten).
// Fächer, Klassen, Sitzungscodes, Schulportal-Format (Schulportal Hessen, Artikel 664) und die festen Prompt-Bausteine.
// Nachtrag 71: Argumentationswippe im Feibeitsblatt – Grenzen und vorausgefüllte Texte aus dem Block WIPPE des Feibeitsblatts (scripts/fbanalog-sync.mjs)
import { WIPPE_LIMITS as FBW_LIMITS, WIPPE_FIXED as FBW_FIXED, wippeQ as fbWippeQ, WIPPE_TASK_TEXT, WIPPE_JUDGE_TEXT, WIPPE_JUDGE_POINTS, WIPPE_JUDGE_SOL, WIPPE_JUDGE_VIDEO,
  WIPPE_BOX } from "./fbwippe.js";

/* ---------- Fächer und Klassen ---------- */
export const SUBJECTS = [
  { id: "powi", name: "Politik und Wirtschaft", short: "PoWi" },
  { id: "evrel", name: "Evangelische Religion", short: "Ev. Religion" },
  { id: "ethik", name: "Ethik", short: "Ethik" },
];
const SUBJECT_IDS = new Set(SUBJECTS.map((s) => s.id));
export const isValidSubject = (id) => typeof id === "string" && SUBJECT_IDS.has(id);
export const subjectName = (id) => (SUBJECTS.find((s) => s.id === id) || {}).name || "";

/* je Jahrgang (5–10 und E-Phase = Jahrgang 11) acht Klassen: a bis h */
const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];
/* Qualifikationsphase: je Kurshalbjahr Grund- und Leistungskurs als eigene Kurse (KCGO/Abiturerlass unterscheiden die Niveaus) */
export const KURSARTEN = { GK: "Grundkurs", LK: "Leistungskurs" };
export const Q_COURSES = ["Q1", "Q2", "Q3", "Q4"].flatMap((q) => [q + "-GK", q + "-LK"]);
export const CLASS_GROUPS = [
  ...[5, 6, 7, 8, 9, 10].map((n) => ({ key: String(n), label: "Jahrgangsstufe " + n, classes: LETTERS.map((l) => n + l) })),
  { key: "E", label: "Einführungsphase (Jahrgangsstufe 11)", classes: LETTERS.map((l) => "E" + l) },
  { key: "Q", label: "Qualifikationsphase (Jahrgangsstufen 12 und 13)", classes: Q_COURSES },
];
/* Ev. Religion und Ethik: in den Jahrgängen 5–10 und in der E-Phase je Jahrgang EIN Kurs mit Schüler:innen aus mehreren Klassen.
 * Kennung „<Jahrgang>-K“ (z. B. „8-K“, „E-K“); welche Klassen dazugehören, legt die Lehrkraft fest (Fach-Einstellungen, courses).
 * Schüler:innen wählen weiter ihre eigene Klasse – die Plattform ordnet sie über diese Zuordnung dem Kurs zu. */
export const COURSE_SUBJECTS = ["evrel", "ethik"];
export const COURSE_GRADES = ["5", "6", "7", "8", "9", "10", "E"];
export const courseKey = (g) => g + "-K";
export const COURSE_CLASSES = COURSE_GRADES.map(courseKey);
export const isCourseClass = (k) => typeof k === "string" && COURSE_CLASSES.includes(k);
export const isCourseSubject = (s) => COURSE_SUBJECTS.includes(s);
export const ALL_CLASSES = [...CLASS_GROUPS.flatMap((g) => g.classes), ...COURSE_CLASSES];
const CLASS_SET = new Set(ALL_CLASSES);
export const isValidClass = (k) => typeof k === "string" && CLASS_SET.has(k);
export const GRADE_KEYS = CLASS_GROUPS.map((g) => g.key);
export const gradeKey = (k) => (/^\d+/.test(k) ? String(parseInt(k, 10)) : k ? k[0] : "");
/* Anzeige: „7B“, „EA“, „Q3 LK“, „Kurs Jg. 8“, „Kurs E-Phase“ */
export const classShort = (k) => (isCourseClass(k) ? "Kurs " + (k[0] === "E" ? "E-Phase" : "Jg. " + parseInt(k, 10)) : String(k || "").replace("-", " "));

/* Jahrgangsstufe zu einer Klasse – für die KI und die Prompts */
export function gradeInfo(k) {
  if (!isValidClass(k)) return { stufe: null, text: "", level: null, halfYear: null };
  if (isCourseClass(k)) {
    const multi = ", Kurs mit Schüler:innen aus mehreren Klassen des Jahrgangs";
    return k[0] === "E" ? { stufe: 11, text: "Einführungsphase der gymnasialen Oberstufe (Jahrgangsstufe 11)" + multi, level: null, halfYear: "E", course: true }
      : { stufe: parseInt(k, 10), text: "Jahrgangsstufe " + parseInt(k, 10) + " (Sekundarstufe I)" + multi, level: null, halfYear: null, course: true };
  }
  const m = /^(\d+)[A-H]$/.exec(k);
  if (m) return { stufe: Number(m[1]), text: "Jahrgangsstufe " + m[1] + " (Sekundarstufe I)", level: null, halfYear: null };
  if (k[0] === "E") return { stufe: 11, text: "Einführungsphase der gymnasialen Oberstufe (Jahrgangsstufe 11)", level: null, halfYear: "E" };
  const q = Number(k[1]), lvl = k.slice(3);
  const jg = q <= 2 ? 12 : 13, hj = q % 2 === 1 ? 1 : 2;
  return { stufe: jg, level: lvl, halfYear: "Q" + q,
    text: "Qualifikationsphase Q" + q + " der gymnasialen Oberstufe (Jahrgangsstufe " + jg + ", " + hj + ". Halbjahr), " + KURSARTEN[lvl] + " (" + (lvl === "LK" ? "erhöhtes" : "grundlegendes") + " Niveau)" };
}
export const classLabel = (k) => (isValidClass(k) ? (isCourseClass(k) ? "" : "Klasse/Kurs ") + classShort(k) + " – " + gradeInfo(k).text : "");
/* Jahrgänge 5 und 6 haben keine iPads: nur analoge, ausdruckbare Materialien (keine Feibeitsblätter, keine Escape-Rooms) */
export const isAnalogClass = (k) => { const s = gradeInfo(k).stufe; return s === 5 || s === 6; };
/* Oberstufe: E-Phase (EA–EH und der Kurs E-K) und Qualifikationsphase (Q1-GK … Q4-LK) */
export const isOberstufe = (k) => !!gradeInfo(k).halfYear;
/* Karteikarten „Fachbegriffe dieser Sitzung“ (public/terms.js): zuerst nur in der Oberstufe (Nachtrag 44, Teil 3), seit Nachtrag 47 in allen Sitzungen am
   Gymnasium ab Jahrgang 5 (Klassen 5A–10H, Kurse 5-K–10-K, E-Phase, Q1–Q4) – nie in der Grundschule. Geprüft wird immer die Klasse bzw. der Kurs der Sitzung,
   nie die eines Geräts. */
export const hasTermCards = (k) => { const s = gradeInfo(k).stufe; return Number.isInteger(s) && s >= 5; };
export const ANALOG_RULE = "In den Jahrgängen 5 und 6 haben die Schüler:innen an dieser Schule keine iPads und können nicht digital lernen: Entwickle KEINE digitalen Arbeitsformate " +
  "(keine Feibeitsblätter, keine Escape-Rooms, keine Online-Aufgaben), sondern analoges Arbeitsmaterial als ausdruckbare PDF-Arbeitsblätter.";

/* Fach-Einstellungen: in welchen Jahrgängen ein Fach unterrichtet wird, Hinweise je Jahrgang, Planungsregeln für die KI */
const ALL_GRADES = ["5", "6", "7", "8", "9", "10", "E", "Q"];
export const DEFAULT_SUBJECT_CONFIG = {
  powi: {
    grades: ["6", "8", "9", "10", "E", "Q"],
    gradeNotes: { "10": "In Jahrgang 10 wird Politik und Wirtschaft nur im ersten Schulhalbjahr unterrichtet; im zweiten Halbjahr tritt ein anderes Fach an seine Stelle." },
    rules: [
      "Klassen 5–10: Grundlage ist das Schulcurriculum des Fachs. Alles, was dort unter „Formate, Methoden, Medien“ steht, sind nur Ideen und Vorschläge, keine verpflichtenden Methoden – hier darf frei und kreativ geplant werden.",
      "Das Schulcurriculum (G9) ist nicht mehr ganz aktuell: Politik und Wirtschaft wird an dieser Schule nur in den Jahrgängen 6, 8, 9, 10 (nur 1. Halbjahr), 11, 12 und 13 unterrichtet. Die Inhalte des Jahrgangs 7 entfallen; maßgeblich sind die Inhalte ab Jahrgang 8. Für Jahrgang 6 gilt das eigene Fachcurriculum.",
      "E-Phase (Jahrgang 11): Grundlage sind das KCGO mit den dort vorgegebenen Schwerpunkten und das schulinterne E-Phasen-Curriculum.",
      "Q1–Q4 (Jahrgänge 12 und 13): Grundlage sind das KCGO für das jeweilige Kurshalbjahr und der geltende Abiturerlass des Kurses (Kursart Grund- oder Leistungskurs beachten).",
      "Ab der E-Phase müssen nicht alle Themen des KCGO verpflichtend unterrichtet werden; verbindlich sind die im KCGO bzw. im Abiturerlass festgelegten Themenfelder.",
    ].join("\n"),
  },
  evrel: { grades: ALL_GRADES, gradeNotes: {}, rules: "" },
  ethik: { grades: ALL_GRADES, gradeNotes: {}, rules: "" },
};
/* Klassen eines Kurses: nur echte Klassen genau dieses Jahrgangs, ohne Doppelte, sortiert */
export const courseMembersClean = (g, list) => [...new Set((Array.isArray(list) ? list : []).filter((k) => typeof k === "string" && /^(\d+|E)[A-H]$/.test(k) && isValidClass(k) && gradeKey(k) === g))].sort();
export function subjectConfig(all, subject) {
  const d = DEFAULT_SUBJECT_CONFIG[subject] || { grades: ALL_GRADES, gradeNotes: {}, rules: "" };
  const c = (all && all[subject]) || {};
  const courseMode = isCourseSubject(subject), courses = {};
  if (courseMode && c.courses && typeof c.courses === "object") for (const g of COURSE_GRADES) { const m = courseMembersClean(g, c.courses[g]); if (m.length) courses[g] = m; }
  return { grades: Array.isArray(c.grades) && c.grades.length ? c.grades.filter((g) => ALL_GRADES.includes(g)) : d.grades,
    gradeNotes: c.gradeNotes && typeof c.gradeNotes === "object" ? c.gradeNotes : d.gradeNotes, rules: typeof c.rules === "string" ? c.rules : d.rules, complete: !!c.complete,
    courseMode, courses };
}
export const classGroupsFor = (cfg) => CLASS_GROUPS.filter((g) => cfg.grades.includes(g.key));
/* Kurse (z. B. „8-K“) nur in Ev. Religion und Ethik; echte Klassen bleiben dort für die Schüler:innen wählbar */
export const classAllowed = (cfg, k) => isValidClass(k) && cfg.grades.includes(gradeKey(k)) && (!isCourseClass(k) || !!cfg.courseMode);
export const courseMembers = (cfg, k) => (isCourseClass(k) && cfg && cfg.courses ? cfg.courses[gradeKey(k)] || [] : []);
/* Kurs, zu dem eine echte Klasse gehört (z. B. 8B → „8-K“), sonst null */
export const courseOf = (cfg, k) => { const g = gradeKey(k); return cfg && cfg.courseMode && COURSE_GRADES.includes(g) && (cfg.courses[g] || []).includes(k) ? courseKey(g) : null; };

/* ---------- Datum (JJJJ-MM-TT, ohne Zeitzonen-Verschiebung) ---------- */
const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const utcNoon = (iso) => Date.parse(iso + "T12:00:00Z");
export const isIsoDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utcNoon(s)) && new Date(utcNoon(s)).toISOString().slice(0, 10) === s;
export function addDays(iso, n) { const d = new Date(utcNoon(iso)); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export const daysBetween = (a, b) => Math.round((utcNoon(b) - utcNoon(a)) / 86400e3);
export const weekday = (iso) => WD[new Date(utcNoon(iso)).getUTCDay()];
export const isWeekend = (iso) => { const d = new Date(utcNoon(iso)).getUTCDay(); return d === 0 || d === 6; };
/* Wochen (Montag bis Freitag) für den Wochenkalender der Lehrkraft */
export const mondayOf = (iso) => addDays(iso, -((new Date(utcNoon(iso)).getUTCDay() + 6) % 7));
export const isoWeek = (iso) => { const th = addDays(mondayOf(iso), 3); return Math.floor(daysBetween(th.slice(0, 4) + "-01-01", th) / 7) + 1; };   // KW nach ISO 8601
/* heutiges Datum an der Schule (Europe/Berlin), unabhängig von der Zeitzone des Geräts */
// die beiden Intl.DateTimeFormat werden erst beim ersten Aufruf angelegt und dann wiederverwendet (gleiches Ergebnis, weniger CPU in Schleifen)
let dayFmt = null, partsFmt = null;
export const berlinToday = (ms = Date.now()) => (dayFmt || (dayFmt = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }))).format(new Date(ms));
/* „HH:MM“ ↔ Minuten seit Mitternacht */
export const clockMinutes = (t) => (isClockTime(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);
export const minutesClock = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
/* Uhrzeit „HH:MM“ (24 Stunden) */
export const isClockTime = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
/* Ortszeit der Schule (Europe/Berlin, mit Sommerzeit) → Zeitpunkt in ms */
const tzOffset = (ms) => {
  const parts = (partsFmt || (partsFmt = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }))).formatToParts(new Date(ms));
  const g = (t) => Number((parts.find((x) => x.type === t) || {}).value);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second")) - Math.floor(ms / 1000) * 1000;
};
export function berlinTime(iso, hhmm) {
  if (!isIsoDate(iso) || !isClockTime(hhmm)) return null;
  const [y, m, d] = iso.split("-").map(Number), [hh, mm] = hhmm.split(":").map(Number), wall = Date.UTC(y, m - 1, d, hh, mm);
  let t = wall - tzOffset(wall);
  t = wall - tzOffset(t);   // zweiter Schritt: richtig auch an den Tagen der Zeitumstellung
  return t;
}
/* Zeitpunkte einer Sitzung: Beginn, Ende, ab wann Schüler:innen die Hausaufgabe sehen (15 Minuten vor dem Ende) und die Präsentation
   selbst öffnen können (5 Minuten nach dem Ende). Ohne Datum, Startzeit oder Dauer: null (dann bleibt beides gesperrt). Dazu (Nachtrag 44, Teil 3; seit
   Nachtrag 47 am ganzen Gymnasium) ab wann die Karteikarten „Fachbegriffe dieser Sitzung“ erscheinen: 2 Minuten vor dem Ende – danach bleiben sie sichtbar. */
export const HOMEWORK_BEFORE_END_MIN = 15, PRESENTATION_AFTER_END_MIN = 5, TERMS_BEFORE_END_MIN = 2;
export function lessonTimes(l) {
  const start = l ? berlinTime(l.date, l.startTime) : null, dur = l ? Number(l.durationMin) : NaN;
  if (start === null || !Number.isInteger(dur) || dur < 1) return null;
  const end = start + dur * 60e3;
  return { start, end, homeworkAt: end - HOMEWORK_BEFORE_END_MIN * 60e3, presentationAt: end + PRESENTATION_AFTER_END_MIN * 60e3, termsAt: end - TERMS_BEFORE_END_MIN * 60e3 };
}
/* Hat die Sitzung laut Kalender begonnen? (Nachtrag 50, Wunsch der Lehrkraft vom 29.11.2026: ein Schüler-Link schaltet die Sitzung erst zu ihrem Beginn frei.)
   Ohne Datum oder Beginn nie – die Sitzung bleibt gesperrt, bis der Termin eingetragen ist. startAt = Beginn in ms (Berliner Zeit) oder null. */
export const lessonStartAt = (date, startTime) => berlinTime(date, startTime);
export const lessonStarted = (date, startTime, now = Date.now()) => { const t = lessonStartAt(date, startTime); return t !== null && now >= t; };
/* Link zur Schüleransicht einer Sitzung (Schulportal, QR-Code in der Präsentation): der Sitzungscode steckt im Hash – GitHub Pages kennt keine Pfade */
export const sessionLink = (code) => PUBLIC_URL + "/#/schueler/code/" + String(code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
/* SHA-256 eines Textes als Hex (Browser und Worker, crypto.subtle) – z. B. der zuletzt kopierte Stand des Schulportal-Eintrags (Nachtrag 53) */
export async function sha256Text(text) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text == null ? "" : text)));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
/* Laufende Nummer einer Stunde (Umbau 3.H2, docs/umbau/DATENMODELL.md 5.2): ihr Platz in den Zeilen der Einheit (Stelle plus eins) – unabhängig vom Datum, ohne Lücken. Ausfall-Einträge und
   Sitzungen ohne Zeile haben keine: null. of = Kennung der Zeile (uid) oder die Zeile selbst (eine neue hat bis zum Speichern keine Kennung) */
export function rowNumber(rows, of) {
  const i = of ? (Array.isArray(rows) ? rows : []).findIndex((r) => !!r && (r === of || r.uid === of)) : -1;
  return i < 0 ? null : i + 1;
}
/* Ist eine Sitzung bzw. ein Termin im Kalender vorbei? (Nachtrag 49, Wunsch der Lehrkraft vom 29.11.2026: vergangene Sitzungen erscheinen grau.)
   Mit Datum, Beginn und Dauer: sobald das Ende erreicht ist; ohne Beginn oder Dauer: wenn der Tag vorbei ist (Datum vor heute, Berliner Zeit); ohne Datum nie. */
export function lessonPast(date, startTime, durationMin, now = Date.now()) {
  if (!isIsoDate(date)) return false;
  const t = lessonTimes({ date, startTime, durationMin });
  if (t) return now >= t.end;
  return date < berlinToday(now);
}
/* KI-Begriffshilfe für Schüler:innen (während der Stunde): feste Regeln, Fach, Lerngruppe, Thema und – zur Orientierung – der Stundenverlauf */
export const STUDENT_HELP_LIMITS = { question: 300, answer: 1200, history: 3 };
/* Codes (Feibeitsblatt, Sitzung) aus einem Text entfernen – „AEH-4VY“ (wie codesInText, auch gesperrt) und ohne Bindestrich „AEH4VY“ → „(Code)“. Nachtrag 44
   (Befund der Gegenprüfung): Der Schulportal-Eintrag nennt die Codes der Feibeitsblätter; die KI-Begriffshilfe bekommt ihn ohne sie – sonst verriete sie den Code
   eines Feibeitsblatts, das noch auf seine Materialfolie wartet. */
export const CODE_HIDDEN = "(Code)";
export function hideCodes(text) {
  let t = String(text == null ? "" : text);
  for (const m of codesInText(t).reverse()) t = t.slice(0, m.start) + CODE_HIDDEN + t.slice(m.end);
  return t.replace(/(^|[^A-Za-z0-9])([A-Z0-9]{6})(?![A-Za-z0-9])/g, (all, pre, c) => (isValidCode(c) ? pre + CODE_HIDDEN : all));
}
export function studentHelpPrompt(l) {
  const portal = hideCodes(removeStops(String(l.portal || ""))).trim();
  return [
    "Du bist die KI-Begriffshilfe der Unterrichtsplattform Unterricks. Du beantwortest Fragen von Schüler:innen während einer Unterrichtsstunde.",
    "Fach: " + subjectName(l.subject) + ". Lerngruppe: " + gradeInfo(l.klass).text + ". Thema der Stunde: " + (l.title || "(ohne Titel)") + (l.topic && l.topic !== l.title ? " – " + l.topic : "") + ".",
    ...(portal ? ["Geplanter Stundenverlauf (nur zur Orientierung, nicht vorlesen):\n" + clip(portal, 1500)] : []),
    "Regeln:",
    "1. Beantworte nur Fragen zu Fachbegriffen und zum Inhalt dieser Unterrichtsstunde bzw. dieses Fachs.",
    "2. Antworte kurz: höchstens vier kurze Sätze (etwa 80 Wörter), gern mit einem einfachen Beispiel.",
    "3. Verwende eine Sprache, die Schüler:innen dieser Jahrgangsstufe leicht verstehen: kurze Sätze, wenige Fremdwörter – erkläre sie, wenn du sie brauchst. Sprich die Person mit „du“ an.",
    "4. Löse keine Arbeitsaufträge, Aufgaben oder Feibeitsblätter und schreibe keine fertigen Antworten oder Texte zum Abgeben – erkläre nur Begriffe und Zusammenhänge, damit die Person selbst weiterarbeiten kann.",
    "5. Gehört eine Frage nicht zum Unterricht (z. B. Privates, andere Themen, Spiele) oder ist sie unangemessen, antworte in einem freundlichen Satz, dass du nur Fragen zum Unterrichtsthema und zu Fachbegriffen beantwortest.",
    "6. Frag nie nach persönlichen Daten und wiederhole keine. Bei persönlichen Sorgen oder Problemen empfiehl, mit der Lehrkraft oder einer Vertrauensperson zu sprechen.",
    "7. Bist du unsicher oder ist eine Frage umstritten, sag das ehrlich und empfiehl, die Lehrkraft zu fragen. Erfinde nichts.",
    "8. Antworte nur mit der Erklärung als Fließtext, ohne Überschriften.",
  ].join("\n");
}
/* Druckliste „Von der Lehrkraft auszudrucken“ (nur PDF, A4): Dateiname „23x - sw - einseitig - Reli4 - Titel.pdf“ – Anzahl, schwarz-weiß/farbig,
   einseitig/beidseitig, Kurs, Titel (Vorgabe der Lehrkraft, Nachtrag 32 vom 16.11.2026; vorher „28x - beidseitig - sw - Titel.pdf“). Der Name entsteht immer
   beim Ausliefern bzw. Herunterladen – auch ältere Dateien heißen so (nichts gespeichert, keine Umstellung). */
export const PRINT_LIMITS = { copies: 500, name: 160, course: 24 };
export const printBase = (name) => String(name == null ? "" : name).replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/[.\s-]+$/, "").slice(0, PRINT_LIMITS.name) || "Druckvorlage";
/* Kurs im Dateinamen (Nachtrag 32): Kurzform des Fachs und Jahrgang ohne Leerzeichen. Gymnasium: Ev. Religion „Reli“, Politik und Wirtschaft „PoWi“, Ethik „Eth“;
   Jahrgang aus der Klasse bzw. dem Kurs – Sek. I „8A“ und Kurs „8-K“ → „8“ (PoWi8, Reli8, Eth8), E-Phase „EA“–„EH“ und Kurs „E-K“ → „E“ (PoWiE, ReliE),
   Qualifikationsphase Kurshalbjahr + Kursart „Q3-LK“ → „Q3LK“ (PoWiQ3LK, ReliQ1GK). Grundschule (subject „gs“, gs = Kurs: gsCourseOut {grade, religion,
   subjectName} oder Zeile aus gs_courses {grade, religion, subject_name}): Religion „Reli“ + Jahrgang (Reli4), sonst die ersten 4 Buchstaben des Fachnamens
   + Jahrgang (Sachunterricht → „Sach3“; nur Buchstaben, Umlaute bleiben, der erste groß; weniger als 4 Buchstaben: alle; keiner: „Fach“).
   Unbekannt (kein Kurs, ungültige Klasse) → "" – printFileName lässt den Kurs dann weg. Browser und Worker nutzen dieselbe Funktion. */
export const PRINT_SUBJECT_SHORT = { powi: "PoWi", evrel: "Reli", ethik: "Eth" };
export function printCourse(subject, klass, gs = null) {
  if (subject === GS_SUBJECT) {
    const grade = gs ? Number(gs.grade) : NaN;
    if (!Number.isInteger(grade) || grade < 1 || grade > 4) return "";
    if (gs.religion === true || Number(gs.religion) === 1) return "Reli" + grade;
    const raw = gs.subjectName != null ? gs.subjectName : gs.subject_name;
    const letters = (String(raw == null ? "" : raw).normalize("NFC").match(/\p{L}/gu) || []).slice(0, 4);
    if (!letters.length) return "Fach" + grade;
    const up = letters[0].toLocaleUpperCase("de-DE");
    return (up.length === 1 ? up : letters[0]) + letters.slice(1).join("") + grade;
  }
  const s = PRINT_SUBJECT_SHORT[subject];
  if (!s || !isValidClass(klass)) return "";
  const g = gradeKey(klass);
  return s + (g === "Q" ? klass.replace("-", "") : g);
}
/* p = {name, copies, duplex, color, course} – course = printCourse(…) (leer: ohne Kurs, z. B. „1x - farbig - einseitig - Titel.pdf“) */
const printCourseClean = (c) => String(c == null ? "" : c).normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f\s]+/g, "").slice(0, PRINT_LIMITS.course);
export const printFileName = (p) => { const k = printCourseClean(p.course);
  return (Number(p.copies) || 1) + "x - " + (p.color ? "farbig" : "sw") + " - " + (p.duplex ? "beidseitig" : "einseitig") + " - " + (k ? k + " - " : "") + printBase(p.name) + ".pdf"; };
/* Titel aus einem Dateinamen, der selbst schon ein Druck-Name ist – z. B. eine früher heruntergeladene Druckdatei, die die Lehrkraft für eine andere Sitzung
   wieder hochlädt: Anzahl, Druckart und Kurs vorn entfallen, sonst stünden sie doppelt (und mit zwei Kursen) im Namen („23x - sw - einseitig - Reli3 - 23x - sw -
   einseitig - Reli4 - …“; Prüfung von Nachtrag 32). Auch das alte Muster „28x - beidseitig - sw - …“. Bleibt kein Titel übrig, gilt der Name unverändert. */
const PRINT_PREFIX_NEW = /^\s*\d{1,3}x - (?:sw|farbig) - (?:einseitig|beidseitig) - (?:(?:PoWi|Reli|Eth)(?:10|[5-9]|E|Q[1-4](?:GK|LK)) - |\p{L}{1,4}[1-4] - )?/iu;
const PRINT_PREFIX_OLD = /^\s*\d{1,3}x - (?:einseitig|beidseitig) - (?:sw|Farbe) - /i;
export function printTitleOf(name) {
  const s = String(name == null ? "" : name);
  let t = s;
  for (let i = 0; i < 3; i++) { const u = t.replace(PRINT_PREFIX_NEW, "").replace(PRINT_PREFIX_OLD, ""); if (u === t) break; t = u; }
  return /\S/.test(t.replace(/\.pdf$/i, "")) ? t : s;
}
export const cleanCopies = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= PRINT_LIMITS.copies ? n : null; };
/* Bildkarten der Grundschule (Nachtrag 31 vom 16.11.2026): neue Bildkarten stehen von selbst auf der Druckliste – 1x, einseitig, farbig („1x - farbig - einseitig -
   Reli2 - <Titel>.pdf“, Nachtrag 32); die Lehrkraft kann sie herunternehmen (print_copies NULL) und wieder aufnehmen. Ältere Bildkarten bleiben, wie sie sind (nicht auf der Liste). */
export const CARD_PRINT = { copies: 1, duplex: false, color: true };
/* Eine Datei der Druckliste ist fertig zum Herunterladen (ZIP, „Alle Dateien herunterladen“): gestaltetes Material erst mit gedruckter PDF – Bildkarten erst
   mit der PDF ihrer AKTUELLEN Gestaltung (die bisherige zeigt alte Karten); hochgeladene Bildkarten haben ihre PDF sofort (status processing heißt nur: die
   Kartenbilder für die Eltern entstehen noch) */
export const printReady = (f) => (f && f.cards ? !f.design || (f.status === "ready" && !f.design.outdated) : !(f && f.design && f.status !== "ready"));
/* ---------- Sitzungspaket (Nachtrag 42 vom 23.11.2026) ----------
 * Wunsch der Lehrkraft: Dateien einer Sitzung, die gleich oft, gleich farbig und gleich ein-/beidseitig gedruckt werden, stehen beim Drucken als EINE PDF
 * „Sitzungspaket“ da (weniger Druckaufträge), benannt nach dem bekannten Muster: printFileName mit dem Titel „Sitzungspaket“, z. B. „1x - farbig - einseitig -
 * Reli2 - Sitzungspaket.pdf“; darin die Materialien in der Reihenfolge, in der der Verlaufsplan sie braucht. Das Paket wird nie gespeichert – es entsteht beim
 * Anzeigen aus den Druckangaben der Dateien (Browser: Druckliste, kompakte Ansicht, ZIP-Dateien; Worker: „Druckaufträge …“ – dieselben Funktionen). */
export const PACK_TITLE = "Sitzungspaket";
export const PACK_MIN = 2;   // ein Paket hat mindestens zwei Materialien
/* Druckangaben, nach denen eine Datei der Druckliste heißt (wie printFileName sie liest: f.print; ohne Angabe 1x, sw, einseitig) */
export const printSettingsOf = (f) => { const p = (f && f.print) || {}; return { copies: Number(p.copies) || 1, color: !!p.color, duplex: !!p.duplex }; };
export const printSettingsKey = (p) => (Number(p.copies) || 1) + "|" + (p.color ? "farbig" : "sw") + "|" + (p.duplex ? "beidseitig" : "einseitig");
// Titel vergleichbar machen: Unicode-NFC, klein, Striche und Anführungszeichen vereinheitlicht, Leerraum zusammengefasst (ohne „.pdf“ und Druck-Präfix)
const packNorm = (s) => String(s == null ? "" : s).normalize("NFC").toLocaleLowerCase("de-DE").replace(/­/g, "")
  .replace(/[‐-―−]/g, "-").replace(/[„“”‟«»″"]/g, "\"").replace(/[‚‘’‛‹›′`´]/g, "'").replace(/\s+/g, " ");
// ohne Satzzeichen am Ende und ohne umschließende Anführungszeichen („~~„Josef“~~“ wie „Josef“)
const unquote = (t) => { const s = t.trim().replace(/[\s:.,;!?]+$/, ""); const m = /^(["'])(.*)\1$/.exec(s); return m ? m[2].trim() : s; };
export const packTitleKey = (name) => unquote(packNorm(printTitleOf(name).replace(/\s*\.pdf\s*$/i, "")).trim());
const isWordCh = (ch) => !!ch && /[\p{L}\p{N}]/u.test(ch);
/* Wo nennt der Schulportal-Eintrag (Gymnasium) diese Titel? → Map Titel-Schlüssel → Position (Zeichen im vereinheitlichten Text); zuerst die kursiven Titel
   (~~Titel~~, wie die Vorlage Materialtitel schreibt), sonst der Titel irgendwo im Text (ganze Wörter) – aber nie innerhalb eines kursiven Titels, der genau
   eine andere Datei nennt (Prüfbefund: „Wasser.pdf“ stand sonst an der Stelle von „~~AB Wasser im Alltag~~“, wenn es diese Datei auch gibt) */
function portalTitlePositions(text, keys) {
  let flat = "";
  const italic = [];
  for (const ln of parsePortalMarkup(text)) {
    let cur = null;
    for (const r of ln.runs) {
      const t = packNorm(r.text);
      if (r.i) { if (!cur) cur = { t: "", at: flat.length }; cur.t += t; }
      else if (cur) { italic.push(cur); cur = null; }
      flat += t;
    }
    if (cur) italic.push(cur);
    flat += "\n";
  }
  const out = new Map(), taken = [], rest = [];
  for (const k of keys) {
    if (!k || out.has(k)) continue;
    const hits = italic.filter((x) => unquote(x.t.trim()) === k);
    if (hits.length) { out.set(k, hits[0].at); for (const x of hits) taken.push([x.at, x.at + x.t.length]); }
    else rest.push(k);
  }
  const inTaken = (i, j) => taken.some(([a, b]) => i < b && j > a);
  for (const k of rest) {
    if (out.has(k)) continue;
    for (let i = flat.indexOf(k); i >= 0; i = flat.indexOf(k, i + 1)) if (!isWordCh(flat[i - 1]) && !isWordCh(flat[i + k.length]) && !inTaken(i, i + k.length)) { out.set(k, i); break; }
  }
  return out;
}
/* Reihenfolge, in der der Verlaufsplan die Dateien braucht: Grundschule nach den Verweisen [[pdf:…]] (planRefs.all – auch nach einem Zwischenstopp, gedruckt
   wird vor der Stunde), Gymnasium nach der Stelle, an der der Schulportal-Eintrag ihren Titel nennt; nicht genannte danach in ihrer bisherigen Reihenfolge
   → [{f, at}] (at = Stelle im Plan, -1 = nicht genannt) */
export function printPlanOrder(files, plan, gs = false) {
  const list = (Array.isArray(files) ? files : []).filter((f) => f && typeof f.id === "string");
  let posOf;
  if (gs) { const refs = planRefs(plan).all; posOf = (f) => refs.indexOf(f.id); }
  else {
    const keys = new Map(list.map((f) => [f, packTitleKey(f.name)]));
    const pos = portalTitlePositions(plan, new Set(keys.values()));
    posOf = (f) => (pos.has(keys.get(f)) ? pos.get(keys.get(f)) : -1);
  }
  return list.map((f, i) => ({ f, at: posOf(f), i }))
    .sort((a, b) => (a.at < 0) - (b.at < 0) || (a.at >= 0 && b.at >= 0 ? a.at - b.at : 0) || a.i - b.i).map(({ f, at }) => ({ f, at }));
}
/* Pakete einer Sitzung: Dateien der Druckliste mit gleicher Anzahl, Farbe und Druckart (printSettingsOf) – ab PACK_MIN Dateien ein Paket. plan = Verlaufsplan
   (Grundschule) bzw. Schulportal-Eintrag (Gymnasium), course = Kurs im Namen (printCourse).
   → {packs: [{key, print: {copies, color, duplex}, name, files (Reihenfolge des Plans), planned (wie viele davon der Plan nennt)}] (nach der ersten Stelle im
   Plan), single: [Dateien ohne Paket, bisherige Reihenfolge]} */
export function printPacks(files, { plan = "", gs = false, course = "" } = {}) {
  const list = (Array.isArray(files) ? files : []).filter((f) => f && typeof f.id === "string");
  const groups = new Map();
  for (const x of printPlanOrder(list, plan, gs)) {
    const p = printSettingsOf(x.f), k = printSettingsKey(p);
    if (!groups.has(k)) groups.set(k, { key: k, print: p, items: [] });
    groups.get(k).items.push(x);
  }
  const packs = [], inPack = new Set();
  for (const g of groups.values()) {
    if (g.items.length < PACK_MIN) continue;
    packs.push({ key: g.key, print: g.print, name: printFileName({ name: PACK_TITLE, ...g.print, course }), files: g.items.map((x) => x.f), planned: g.items.filter((x) => x.at >= 0).length });
    for (const x of g.items) inPack.add(x.f);
  }
  return { packs, single: list.filter((f) => !inPack.has(f)) };
}
/* Zeile unter dem Namen eines Pakets: „Sitzungspaket · 3 Materialien in der Reihenfolge des Verlaufsplans“ */
export function packMetaText(pack) {
  const n = pack.files.length, all = pack.planned >= n, none = !pack.planned;
  return PACK_TITLE + " · " + n + " Materialien in der Reihenfolge " + (none ? "der Druckliste (der Verlaufsplan nennt sie nicht)" : "des Verlaufsplans" + (all ? "" : " (nicht darin genannte zuletzt)"));
}
/* „Folie 1–12“ bzw. „Folie 1“ (Präsentation bis zur letzten gezeigten Folie) */
export const slidesUpTo = (n) => (n === 1 ? "Folie 1" : "Folie 1–" + n);
// Folienfenster der Schüler:innen nach der Sitzung (Nachtrag 19): so viele Folienlinks liefert der Server je Anfrage (je Folie ein HMAC)
export const STUDENT_SLIDE_BLOCK = 10;
export const fmtClockBerlin = (ms) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
export const fmtDayBerlin = (ms) => new Date(ms).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });
export const fmtDay = (iso) => (isIsoDate(iso) ? weekday(iso) + ", " + iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4) : "");

/* ---------- Sitzungscodes (wie bei Feibeitsblatt: 6 Zeichen ohne I, L, O, 0, 1; Anzeige ABC-123) ---------- */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const normalizeCode = (s) => String(s == null ? "" : s).toUpperCase().replace(/[^A-Z0-9]/g, "");
export const isValidCode = (c) => typeof c === "string" && /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(c) && /[A-Z]/.test(c) && /[0-9]/.test(c);
/* Links als Material: nur http(s)-Adressen ohne Zugangsdaten; ohne Schema wird https:// ergänzt. Liefert die normalisierte Adresse oder null. */
export function cleanWebUrl(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s || s.length > 2000 || /[\s<>"]/.test(s)) return null;
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : "https://" + s); } catch { return null; }
  if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password || !u.hostname) return null;
  if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
  return u.href.length > 2000 ? null : u.href;
}
/* Anzeige einer Adresse: Host und Pfad ohne Schema, gekürzt */
export const webUrlLabel = (url) => { const s = String(url || "").replace(/^https?:\/\//, "").replace(/\/$/, ""); return s.length > 70 ? s.slice(0, 67) + "…" : s; };
export const formatCode = (c) => (c && c.length === 6 ? c.slice(0, 3) + "-" + c.slice(3) : String(c || ""));
/* ---------- Sitzungscode auf den Folien einer Präsentation (Wunsch der Lehrkraft vom 11.11.2026) ----------
 * Präsentationen sind zeitlos und werden in späteren Sitzungen wiederverwendet. Seit dem 11.11.2026 steht der Sitzungscode nicht mehr auf
 * den Folien: Unterricks zeigt ihn live auf einer eigenen Codefolie (vor Folie 1 und an Platzhalterfolien, siehe codeSlideLines). Für ältere
 * Präsentationen mit dem Code auf den Folien bleibt der stille Rückfall: Beim Erzeugen der Folienbilder (presenter.js) findet Unterricks den
 * Code auf Folie 1 (den größten dort) und ersetzt ihn auf allen Folien durch den Code der aktuellen Sitzung.
 * codesInText: Codes wie formatCode („AEH-4VY“, Bindestrich oder Gedankenstrich), nicht mitten in Wörtern. */
/* auch gesperrt gesetzt: PDF.js fügt bei erweitertem Zeichenabstand (ab etwa 0,1 em) Leerzeichen ein – „A E H - 4 V Y“ */
const CODE_IN_TEXT = /(^|[^A-Za-z0-9])(?:([A-Z0-9]{3})[-\u2010\u2011\u2013\u2014]([A-Z0-9]{3})|([A-Z0-9]) ([A-Z0-9]) ([A-Z0-9]) [-\u2010\u2011\u2013\u2014] ([A-Z0-9]) ([A-Z0-9]) ([A-Z0-9]))(?![A-Za-z0-9])/g;
export function codesInText(s) {
  const out = [];
  for (const m of String(s == null ? "" : s).matchAll(CODE_IN_TEXT)) {
    const code = m[2] ? m[2] + m[3] : m.slice(4, 10).join(""), start = m.index + m[1].length;
    if (isValidCode(code)) out.push({ start, end: m.index + m[0].length, code });
  }
  return out;
}
/* Zeilen einer Seite aus den Textstücken ({str, x, base, w, h, eol, family, font?, mf?}): Stücke auf derselben Grundlinie werden verbunden
   (Leerzeichen bei einer Lücke); je Zeile {base, end, h (größte Schrift), text, map (je Zeichen {x0, x1, h, base, family, font} bzw. null)} –
   in der Reihenfolge des PDF. advance wie bei slideCodeBoxes. */
export function slideTextLines(items, advance) {
  const lines = []; let cur = null;
  for (const it of items || []) {
    if (!it || !it.str || !(it.h > 0) || !Number.isFinite(it.x) || !Number.isFinite(it.base) || !(it.w >= 0)) { if (!it || it.eol || !it.str) cur = null; continue; }
    if (!cur || Math.abs(it.base - cur.base) > it.h * 0.25 || it.x < cur.end - it.h * 0.5) { cur = { base: it.base, end: it.x, h: 0, text: "", map: [] }; lines.push(cur); }
    else if (it.x - cur.end > it.h * 0.2) { cur.text += " "; cur.map.push(null); }
    const n = it.str.length, ws = [];
    for (let i = 0; i < n; i++) { const a = advance ? Number(advance(it.str[i], it.family || "", it.mf || "")) : 1; ws.push(Number.isFinite(a) && a > 0 ? a : 0); }
    let tot = ws.reduce((a, b) => a + b, 0);
    if (!(tot > 0)) { ws.fill(1); tot = n; }
    for (let i = 0, acc = 0; i < n; i++) { const x0 = it.x + (it.w * acc) / tot; acc += ws[i]; cur.text += it.str[i]; cur.map.push({ x0, x1: it.x + (it.w * acc) / tot, h: it.h, base: it.base, family: it.family || "", font: it.font || null }); }
    cur.end = it.x + it.w; cur.h = Math.max(cur.h, it.h);
    if (it.eol) cur = null;
  }
  return lines;
}
/* Textstücke einer Seite in Gerätekoordinaten ({str, x, base, w, h, eol, family}; Reihenfolge wie im PDF) → Zeilen → je Code ein Kasten
   {code, x0, x1, base, h, family}. Stücke auf derselben Grundlinie werden verbunden (ein Code kann in mehreren Stücken stehen).
   advance(Zeichen, family) = relative Breite eines Zeichens (im Browser gemessen) – so liegt der Kasten auch mitten in einem Satz in
   Proportionalschrift richtig; ohne advance gelten alle Zeichen als gleich breit. */
export function slideCodeBoxes(items, advance) {
  const lines = slideTextLines(items, advance);
  const out = [];
  for (const l of lines) for (const c of codesInText(l.text)) {
    const cs = l.map.slice(c.start, c.end).filter(Boolean);
    if (cs.length) out.push({ code: c.code, x0: Math.min(...cs.map((q) => q.x0)), x1: Math.max(...cs.map((q) => q.x1)), base: cs[0].base, h: Math.max(...cs.map((q) => q.h)), family: cs[0].family, font: cs[0].font });
  }
  return out;
}
/* Wo genau steht der alte Code im Bild? d = RGBA-Pixel eines Ausschnitts (Breite rw, Höhe rh), b = Kasten im Ausschnitt {x0, x1, base, h}.
   Hintergrund und Schrift = die zwei Hauptfarben im Band der Großbuchstaben (mit Toleranz zusammengefasst, damit auch ein Verlauf eine
   Gruppe bildet); welche der Hintergrund ist, entscheiden schmale Streifen links, rechts und über dem Code per Mehrheit (stimmt auch in
   knappen Kästchen, auf Verläufen und mitten im Satz). Übermalt werden nur die Buchstaben des Codes: zusammenhängende Schriftflächen, die das mittlere Band
   (0,2–0,45 Schriftgrößen über der Grundlinie) erreichen und deren Mitte im Kasten liegt – Satzzeichen daneben (auch unterschnitten),
   Text darüber, ein Unterstrich und die nächste Zeile bleiben stehen. Ergebnis {bg, fg, thr, share, x, y, w, h (Rechteck um die Maske),
   mask (w × h, 1 = übermalen), inkX, inkW (die Schrift selbst)}; null = an dieser Stelle nicht sicher (Folie bleibt, die Lehrkraft erfährt es). */
export function codeCover(d, rw, rh, b) {
  const h = b.h, base = Math.round(b.base), cx0 = Math.max(0, Math.floor(b.x0)), cx1 = Math.min(rw - 1, Math.ceil(b.x1) - 1);
  const fy0 = Math.max(0, Math.round(base - 0.5 * h)), fy1 = Math.min(rh - 1, Math.round(base - 0.05 * h));
  if (cx1 - cx0 < 2 || fy1 - fy0 < 2) return null;
  const at = (x, y) => (y * rw + x) * 4;
  const dist = (i, c) => Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2]);
  // die zwei Hauptfarben im Band der Großbuchstaben (Farben mit Toleranz zusammengefasst – auch ein Verlauf bildet eine Gruppe)
  const band = [];
  for (let y = fy0; y <= fy1; y++) for (let x = cx0; x <= cx1; x++) band.push(at(x, y));
  const groupOf = (pix) => {
    const fach = new Map();
    for (const i of pix) { const k = (d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4), e = fach.get(k) || [0, 0, 0, 0]; e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; fach.set(k, e); }
    let best = null;
    for (const e of [...fach.values()].sort((p, q) => q[0] - p[0]).slice(0, 8)) {
      const c = [e[1] / e[0], e[2] / e[0], e[3] / e[0]], near = pix.filter((i) => dist(i, c) <= 40);
      if (!best || near.length > best.length) best = near;
    }
    return best && best.length ? [0, 1, 2].map((k) => best.reduce((s2, i) => s2 + d[i + k], 0) / best.length) : null;
  };
  const A = groupOf(band);
  const B = A && groupOf(band.filter((i) => dist(i, A) > 80));
  if (!B) return null;   // nur eine Farbe: keine erkennbare Schrift (z. B. Code nur in der Textebene)
  // welche ist der Hintergrund? Abstimmung dreier Stellen ohne Schrift: schmale Streifen links und rechts des Codes und einer über
  // den Großbuchstaben (in einem knappen Kästchen liegt einer davon schon draußen – dann entscheiden die anderen)
  const vote = (pix) => { let a = 0, bb = 0; for (const i of pix) { const da = dist(i, A), db = dist(i, B); if (da <= 40 && da < db) a++; else if (db <= 40) bb++; } return a > bb ? 1 : bb > a ? -1 : 0; };
  const strip = (xa, xb, ya, yb) => { const out = []; for (let y = Math.max(0, ya); y <= Math.min(rh - 1, yb); y++) for (let x = Math.max(0, xa); x <= Math.min(rw - 1, xb); x++) out.push(at(x, y)); return out; };
  const g1 = Math.max(1, Math.round(0.02 * h)), g2 = Math.max(g1 + 1, Math.round(0.08 * h));
  const votes = vote(strip(cx0 - g2, cx0 - g1, fy0, fy1)) + vote(strip(cx1 + g1, cx1 + g2, fy0, fy1)) + vote(strip(cx0, cx1, Math.round(base - 0.9 * h), Math.round(base - 0.78 * h)));
  const aShare = band.filter((i) => dist(i, A) <= 40).length, bShare = band.filter((i) => dist(i, B) <= 40).length;
  const first = votes > 0 || (votes === 0 && aShare >= bShare) ? A : B;
  // Buchstaben unter einer Annahme (bg, fg): zusammenhängende Schriftflächen im Suchfenster (8er-Nachbarschaft), die das mittlere Band
  // (0,2–0,45 Schriftgrößen über der Grundlinie) erreichen und deren Mitte im Kasten liegt
  // Suchfenster mit Platz für Schein oder Schatten ringsum (der Ausschnitt aus paintCode reicht 0,6 Schriftgrößen weiter)
  const wx0 = Math.max(0, cx0 - Math.round(0.55 * h)), wx1 = Math.min(rw - 1, cx1 + Math.round(0.55 * h)), wy0 = Math.max(0, Math.round(base - 1.35 * h)), wy1 = Math.min(rh - 1, Math.round(base + 0.65 * h));
  const ww = wx1 - wx0 + 1, wh = wy1 - wy0 + 1, midA = base - 0.45 * h - wy0, midB = base - 0.2 * h - wy0;
  const glyphs = (bg, fg) => {
    const far = Math.hypot(fg[0] - bg[0], fg[1] - bg[1], fg[2] - bg[2]);
    if (far < 40) return null;
    const thr = Math.max(30, far * 0.35);
    const isInkAt = (i) => { const a2 = dist(i, bg); return a2 > thr && dist(i, fg) < a2; };
    let ink = 0, third = 0;
    for (let y = fy0; y <= fy1; y++) for (let x = cx0; x <= cx1; x++) { const i = at(x, y); if (isInkAt(i)) ink++; else if (dist(i, bg) > thr) third++; }
    const all = (fy1 - fy0 + 1) * (cx1 - cx0 + 1), share = ink / all;
    // eine dritte Farbe hinter der Schrift (z. B. Textmarker nur unten, zweifarbiger Grund) – dann ist der Grund nicht ruhig: lieber nicht
    if (share < 0.03 || share > 0.6 || third / all > 0.12) return null;
    const lab = new Int32Array(ww * wh), inkW = new Uint8Array(ww * wh), keep = [], stack = [];
    for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) if (isInkAt(at(wx0 + x, wy0 + y))) inkW[y * ww + x] = 1;
    let n = 0;
    for (let s0 = 0; s0 < ww * wh; s0++) {
      if (!inkW[s0] || lab[s0]) continue;
      n++; lab[s0] = n; stack.push(s0);
      let minx = ww, maxx = -1, miny = wh, maxy = -1, mid = false;
      const px = [];
      while (stack.length) {
        const q = stack.pop(), qx = q % ww, qy = (q - qx) / ww; px.push(q);
        if (qx < minx) minx = qx; if (qx > maxx) maxx = qx; if (qy < miny) miny = qy; if (qy > maxy) maxy = qy;
        if (qy >= midA && qy <= midB) mid = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = qx + dx, ny = qy + dy; if (nx < 0 || ny < 0 || nx >= ww || ny >= wh) continue;
          const r2 = ny * ww + nx; if (inkW[r2] && !lab[r2]) { lab[r2] = n; stack.push(r2); }
        }
      }
      const mx = wx0 + (minx + maxx) / 2;
      // ein Buchstabe des Codes ist höchstens etwa eine Schriftgröße hoch und reicht nie bis an den oberen oder unteren Rand des
      // Suchfensters (sonst: Rahmen, Kachel- oder Tabellenlinie, Bild)
      if (mid && mx >= cx0 - 0.1 * h && mx <= cx1 + 0.1 * h && maxy - miny < 1.0 * h && miny > 0 && maxy < wh - 1 && maxx - minx <= cx1 - cx0 + 0.4 * h) keep.push({ minx, maxx, miny, maxy, px });
    }
    // dünne Rahmen und Linien um bzw. unter dem Code (breit oder um einen Buchstaben herum, aber kaum gefüllt) bleiben stehen
    const holds = (q) => keep.some((o) => o !== q && (o.minx + o.maxx) / 2 > q.minx && (o.minx + o.maxx) / 2 < q.maxx && (o.miny + o.maxy) / 2 > q.miny && (o.miny + o.maxy) / 2 < q.maxy);
    for (let k = keep.length - 1; k >= 0; k--) {
      const q = keep[k], bw = q.maxx - q.minx + 1, fill = q.px.length / (bw * (q.maxy - q.miny + 1));
      if ((bw > 1.3 * h && fill < 0.2) || (fill < 0.12 && holds(q))) keep.splice(k, 1);
    }
    if (!keep.length) return null;
    // sieht das wie Buchstaben aus? mehrere Teile, keins breiter als zwei Zeichen (sonst ist es ein Kästchen, ein Balken oder die
    // Annahme ist vertauscht)
    const widest = Math.max(...keep.map((k) => k.maxx - k.minx + 1));
    const letters = keep.length >= 3 && widest <= Math.max(1.3 * h, 0.4 * (cx1 - cx0 + 1));
    return { bg, fg, thr, share, keep, letters, isInkAt };
  };
  const second = first === A ? B : A;
  let g = glyphs(first, second.map(Math.round));
  if (!g || !g.letters) { const g2 = glyphs(second, first.map(Math.round)); if (g2 && g2.letters) g = g2; }
  if (!g || !g.letters) return null;   // weder so noch vertauscht Buchstaben – lieber nicht übermalen
  const { fg, thr, share, keep, isInkAt } = g;
  // echter Hintergrund weiter außen (über und unter dem Code, Median): Leuchten oder Schatten färben die Lücken zwischen den Buchstaben,
  // dann wäre der Schein selbst „Hintergrund“ und bliebe als Geisterschrift stehen
  let bg = g.bg;
  {
    const far0 = Math.hypot(fg[0] - bg[0], fg[1] - bg[1], fg[2] - bg[2]), outer = [];
    for (const [ya, yb] of [[base - 1.2 * h, base - 1.05 * h], [base + 0.3 * h, base + 0.45 * h]])
      for (let y = Math.max(wy0, Math.round(ya)); y <= Math.min(wy1, Math.round(yb)); y++) for (let x = cx0; x <= cx1; x += 3) outer.push(at(x, y));
    if (outer.length >= 20) {
      const med = [0, 1, 2].map((k) => { const v = outer.map((i) => d[i + k]).sort((p, q) => p - q); return v[v.length >> 1]; });
      if (Math.hypot(med[0] - bg[0], med[1] - bg[1], med[2] - bg[2]) < far0 * 0.25) bg = med;   // nur eine leichte Abweichung (Schein), kein anderer Grund (Kästchen)
    }
  }
  const kx0 = wx0 + Math.min(...keep.map((k) => k.minx)), kx1 = wx0 + Math.max(...keep.map((k) => k.maxx));
  if (kx1 - kx0 < (cx1 - cx0) * 0.5) return null;   // nur ein Teil des Codes gefunden – lieber nicht
  // Maske im Suchfenster: die Buchstaben, 2 px Rand (Kantenglättung) und weicher Schein oder Schatten, der an ihnen hängt (deutlich anders
  // als der Hintergrund, aber keine Schrift – so bleibt Text daneben stehen), höchstens 0,15 Schriftgrößen weit
  const far = Math.hypot(fg[0] - bg[0], fg[1] - bg[1], fg[2] - bg[2]), soft = Math.max(18, far * 0.12);
  const grow = (reach) => {
    const m2 = new Uint8Array(ww * wh), seen = new Int16Array(ww * wh).fill(-1), queue = [];
    for (const k of keep) for (const q of k.px) { m2[q] = 1; seen[q] = 0; queue.push(q); }
    for (let qi = 0; qi < queue.length; qi++) {
      const q = queue[qi], qx = q % ww, qy = (q - qx) / ww, dd = seen[q];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = qx + dx, ny = qy + dy; if (nx < 0 || ny < 0 || nx >= ww || ny >= wh) continue;
        const r2 = ny * ww + nx; if (seen[r2] >= 0) continue;
        const i = at(wx0 + nx, wy0 + ny), near = dd + 1 <= 2, glow = dd + 1 <= reach && dist(i, bg) > soft && !isInkAt(i);
        if (near || glow) { seen[r2] = dd + 1; m2[r2] = 1; queue.push(r2); }
      }
    }
    return m2;
  };
  // Geht der Schein über die Grenze hinaus weiter (Leuchten)? Dann ist das Pixel direkt über der Maske noch kein Hintergrund und wird nach
  // außen hin weiter schwächer – bei einem Verlauf ändert es sich dort kaum, eine Zeile darüber liegt hinter Hintergrund. Dann ausdehnen.
  const haloOut = (m2) => {
    let cols = 0, halo = 0;
    for (let xx = 0; xx < ww; xx++) {
      let t = -1; for (let yy = 0; yy < wh; yy++) if (m2[yy * ww + xx]) { t = yy; break; }
      if (t < 8) continue;
      cols++;
      const p1 = at(wx0 + xx, wy0 + t - 1), p4 = at(wx0 + xx, wy0 + t - 4);
      if (dist(p1, bg) > soft && Math.hypot(d[p1] - d[p4], d[p1 + 1] - d[p4 + 1], d[p1 + 2] - d[p4 + 2]) > soft / 3) halo++;
    }
    return cols > 0 && halo > cols * 0.3;
  };
  let m = grow(Math.max(2, Math.round(0.15 * h)));
  if (haloOut(m)) { m = grow(Math.max(2, Math.round(0.45 * h))); if (haloOut(m)) return null; }   // Schein ohne Ende (z. B. auf einem Verlauf) – lieber nicht
  let mx0 = ww, mx1 = -1, my0 = wh, my1 = -1;
  for (let q = 0; q < m.length; q++) if (m[q]) { const qx = q % ww, qy = (q - qx) / ww; if (qx < mx0) mx0 = qx; if (qx > mx1) mx1 = qx; if (qy < my0) my0 = qy; if (qy > my1) my1 = qy; }
  const x = wx0 + mx0, y = wy0 + my0, w = mx1 - mx0 + 1, hh = my1 - my0 + 1, mask = new Uint8Array(w * hh);
  for (let yy = 0; yy < hh; yy++) for (let xx = 0; xx < w; xx++) mask[yy * w + xx] = m[(my0 + yy) * ww + mx0 + xx];
  return { bg, fg, thr, share, x, y, w, h: hh, mask, inkX: kx0, inkW: kx1 - kx0 + 1 };
}
/* Füllung für die Maske aus codeCover: je Spalte zwischen Hintergrundpixeln darüber und darunter verlaufend (auch Farbverläufe und
   Bilder bleiben ruhig). Stützpunkte = Median einiger Zeilen mit Abstand zur Schrift (keine Kantenglättung), nur Pixel nahe am Hintergrund,
   waagerecht geglättet. Pixel außerhalb der Maske bleiben, wie sie sind. → RGBA-Pixel des Rechtecks (c.w × c.h). */
export function coverFill(d, rw, rh, c) {
  const out = new Uint8ClampedArray(c.w * c.h * 4);
  for (let yy = 0; yy < c.h; yy++) for (let xx = 0; xx < c.w; xx++) { const o = (yy * c.w + xx) * 4, i = ((c.y + yy) * rw + c.x + xx) * 4; out[o] = d[i]; out[o + 1] = d[i + 1]; out[o + 2] = d[i + 2]; out[o + 3] = 255; }
  // Toleranz wie die Schwelle zur Schrift: Bei Leuchten ist der geschätzte Hintergrund zu hell, die Pixel ringsum sind der echte
  const tol = Math.max(14, c.thr), med = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
  const anchor = (x, y0, dir) => {
    const r = [], g = [], bl = [];
    for (let k = 3; k <= 8; k++) {
      const y = y0 + dir * k; if (y < 0 || y >= rh) continue;
      const i = (y * rw + x) * 4;
      if (Math.hypot(d[i] - c.bg[0], d[i + 1] - c.bg[1], d[i + 2] - c.bg[2]) <= tol) { r.push(d[i]); g.push(d[i + 1]); bl.push(d[i + 2]); }
    }
    return r.length >= 2 ? [med(r), med(g), med(bl)] : null;
  };
  const cols = [];
  for (let xx = 0; xx < c.w; xx++) {
    let t = -1, bo = -1;
    for (let yy = 0; yy < c.h; yy++) if (c.mask[yy * c.w + xx]) { if (t < 0) t = yy; bo = yy; }
    cols.push(t < 0 ? null : { t, bo, top: anchor(c.x + xx, c.y + t, -1), bot: anchor(c.x + xx, c.y + bo, 1) });
  }
  const smooth = (xx, key) => {
    const r = [], g = [], bl = [];
    for (let k = Math.max(0, xx - 3); k <= Math.min(c.w - 1, xx + 3); k++) { const v = cols[k] && cols[k][key]; if (v) { r.push(v[0]); g.push(v[1]); bl.push(v[2]); } }
    return r.length ? [med(r), med(g), med(bl)] : null;
  };
  for (let xx = 0; xx < c.w; xx++) {
    const col = cols[xx]; if (!col) continue;
    const top = smooth(xx, "top"), bot = smooth(xx, "bot"), A = top || bot || c.bg, B = bot || top || c.bg, span = col.bo - col.t + 1;
    for (let yy = col.t; yy <= col.bo; yy++) {
      if (!c.mask[yy * c.w + xx]) continue;
      const f = (yy - col.t + 0.5) / span, o = (yy * c.w + xx) * 4;
      out[o] = A[0] + (B[0] - A[0]) * f; out[o + 1] = A[1] + (B[1] - A[1]) * f; out[o + 2] = A[2] + (B[2] - A[2]) * f;
    }
  }
  return out;
}
/* Schrift des alten Codes (Angaben von PDF.js: Name, fett, kursiv, Ersatzfamilie) → {mono, serif, bold, italic}; bold null = unbekannt */
export function codeFontStyle(f) {
  const name = String((f && (f.name || f.loadedName)) || ""), fam = String((f && (f.fallbackName || f.family)) || "");
  const mono = /mono|courier|consol|menlo|code|typewriter/i.test(name) || /mono/i.test(fam);
  const serif = !mono && (/serif|times|georgia|cambria|caladea|garamond|palatino|book|roman/i.test(name.replace(/sans/gi, "")) && !/sans/i.test(name) || (/serif/i.test(fam) && !/sans/i.test(fam)));
  const bold = f && (f.bold || f.black || /bold|black|heavy|extrabold|semibold|demi/i.test(name)) ? true : f && (f.name || f.loadedName) ? false : null;
  return { mono, serif, bold, italic: !!(f && (f.italic || /italic|oblique/i.test(name))) };
}
/* der Sitzungscode einer älteren Präsentation: der größte Code auf Folie 1 (laut Prompt vor dem 11.11.2026 die Einstiegsfolie, mindestens 96 pt ≈ 18 % der Höhe);
   opt.exclude = Codes, die es sicher nicht sind (verknüpfte Feibeitsblätter), opt.minH = Mindesthöhe (kleine Codes sind es nicht); "" = keiner */
export function slideSessionCode(boxes, opt = {}) {
  const ex = new Set(opt.exclude || []), minH = Number(opt.minH) || 0;
  let b = null;
  for (const x of boxes || []) if (!ex.has(x.code) && x.h >= minH && (!b || x.h > b.h)) b = x;
  return b ? b.code : "";
}

/* ---------- Codefolien (Wunsch der Lehrkraft vom 11.11.2026) ----------
 * Den Sitzungscode zeigt Unterricks live auf einer eigenen Folie (wie „Für den Beamer zeigen“: Code + QR-Code der aktuellen Sitzung) – beim
 * Start der Präsentation vor Folie 1 und überall, wo die PDF eine Platzhalterfolie hat: eine Folie mit der Zeile CODE_SLIDE_MARK. Ihr
 * übriger großer Text (Aufforderung, Materialtitel) wird zur Überschrift der Codefolie; kleine Zeilen (Fußzeile, Seitenzahl), Codes und
 * der Erklärsatz zur Marke entfallen; die Zeilen bleiben, wie sie auf der Folie umbrochen sind. lines = slideTextLines(…) einer Seite, pageH =
 * Höhe der Seite in denselben Einheiten → null (keine Platzhalterfolie) oder die Überschrift (0–4 Zeilen, von oben nach unten). */
export const CODE_SLIDE_MARK = "Unterricks-Codefolie";
export const CODE_SLIDE_LINE = CODE_SLIDE_MARK + ": Hier zeigt Unterricks den QR-Code und den Sitzungscode.";   // so steht sie laut Prompt auf der Folie
// Präsentations-Prompt (Nachtrag 44, Teil 1): Material mit eigener Materialfolie erscheint bei den Schüler:innen erst mit dieser Folie (public/reveal.js ordnet
// über den Titel zu) – deshalb der Titel genau so, wie das Material heißt, und die Materialfolie genau an der Stelle, an der damit gearbeitet wird
export const MATERIAL_SLIDE_REVEAL = "Material mit eigener Materialfolie sehen die Schüler:innen in Unterricks erst, wenn diese Folie live gezeigt wird (Unterricks erkennt das Material am Titel) – " +
  "setze die Materialfolie deshalb genau an die Stelle, an der zum ersten Mal mit dem Material gearbeitet wird, und schreibe den Titel genau so, wie das Material in Unterricks heißt.";
export const CODE_SLIDE_LIMITS = { slides: 60, lines: 4, line: 160 };   // Prompt: höchstens drei Zeilen – eine umbrochene mehr geht noch
const MARK_SRC = "u\\s?n\\s?t\\s?e\\s?r\\s?r\\s?i\\s?c\\s?k\\s?s\\s?[-\\u2010\\u2011\\u2013\\u2014]?\\s?c\\s?o\\s?d\\s?e\\s?f\\s?o\\s?l\\s?i\\s?e";   // auch gesperrt gesetzt (PDF.js fügt Leerzeichen ein)
const MARK_RE = new RegExp(MARK_SRC, "i");
// Bitte an Feldern, in die Schüler:innen frei schreiben
export const NO_PERSONAL_DATA = "Gib keine persönlichen Daten ein (z. B. Namen, Adresse, Gesundheit).";
export const cleanSlideLine = (s, max) => String(s == null ? "" : s).normalize("NFC").replace(/[\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g, " ")
  .replace(/\s+/g, " ").trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, "").trim();
// Erklärsatz zur Marke („Hier zeigt Unterricks den QR-Code und den Sitzungscode.“) – auch umbrochen: Zeilen, die nur ein Stück davon sind
const EXPLAIN = " " + CODE_SLIDE_LINE.slice(CODE_SLIDE_MARK.length).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
const explains = (t) => { const n = String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(); return n.length > 0 && EXPLAIN.includes(" " + n + " "); };
// gesperrt gesetzt („B E A R B E I T E T  I N …“): PDF.js fügt zwischen den Buchstaben Leerzeichen ein – zusammenziehen, Wortlücken bleiben
const unspace = (t) => {
  const tok = t.trim().split(" ").filter(Boolean);
  if (tok.length < 4 || tok.filter((w) => [...w].length === 1).length < tok.length * 0.7) return t;
  return /\s{2,}/.test(t.trim()) ? t.trim().split(/\s{2,}/).map((w) => w.replace(/\s+/g, "")).join(" ") : t;   // ohne erkennbare Wortlücken bleibt die Sperrung
};
/* Gehört eine Textzeile einer Codefolie zur Zeile „Unterricks-Codefolie: Hier zeigt Unterricks …“ (die Marke selbst bzw. ein umbrochenes Stück
   des Erklärsatzes)? – zum Überdecken in der geteilten Präsentation (Nachtrag 39, sharelib.js) */
export const codeMarkLine = (t) => { const u = unspace(String(t == null ? "" : t)); return MARK_RE.test(u) ? "mark" : explains(u) ? "explain" : null; };
export function codeSlideLines(lines, pageH) {
  const all = (lines || []).filter((l) => l && typeof l.text === "string");
  if (!all.some((l) => MARK_RE.test(l.text))) return null;
  // die unsichtbare Zeile „Unterricks-Phase: n“ (Nachtrag 34) gehört nie zur Überschrift – auch nicht als Stück einer umbrochenen Zeile; ebenso „Unterricks-Sicherung: …“
  // (Nachtrag 66 – laut Prompt nie auf einer Codefolie, falls doch: nicht als Überschrift)
  const own = stripPhaseLines(all.map((l) => stripTafelMarks(l.text)));
  const keep = [];
  for (const [i, l] of all.entries()) {
    let t = unspace(own[i]);
    if (MARK_RE.test(t)) {
      t = t.replace(new RegExp(MARK_SRC, "gi"), " ").replace(/^[\s:·|–—-]+|[\s:·|–—-]+$/g, "");
      if (t.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length < 2 || explains(t)) continue;   // Marke allein bzw. mit Erklärsatz
    }
    if ((t.match(/\p{L}/gu) || []).length < 2 || codesInText(t).length || explains(t)) continue;   // Seitenzahl, Code, Stück des Erklärsatzes
    if (/^\s*[„“”"‚‘’'«»]/.test(t) && /[„“”"‚‘’'«»]\s*$/.test(t)) t = t.replace(/^\s*[„“”"‚‘’'«»]+|[„“”"‚‘’'«»]+\s*$/g, "");   // ganz in Anführungszeichen
    const text = cleanSlideLine(t, CODE_SLIDE_LIMITS.line), h = Number(l.h) || 0;
    // doppelt gezeichnet (Schatten, Kontur): dieselbe Zeile fast an derselben Stelle nur einmal
    if (text && !keep.some((k) => k.text === text && Math.abs(k.base - l.base) < 0.35 * Math.max(h, k.h) && Math.abs(k.h - h) < 0.2 * Math.max(h, k.h))) keep.push({ text, base: l.base, h });
  }
  // klein = Fußzeile, Seitenzahl, Quellenangabe: unter 3,2 % der Seitenhöhe (17 pt auf einer 540 pt hohen 16:9-Folie; Fließtext ab 24 pt sind 4,4 %)
  // oder unter 30 % der größten Zeile – nie allein an der größten Zeile gemessen, sonst entfiele die Aufforderung neben einem sehr großen
  // Materialtitel (und auf einer Codefolie ohne Überschrift würde die Fußzeile dazu); ohne Seitenhöhe gilt ein Drittel der größten Zeile
  const maxH = Math.max(0, ...keep.map((l) => l.h));
  const big = keep.filter((l) => (Number(pageH) > 0 ? l.h >= pageH * 0.032 && l.h >= maxH * 0.3 : !(maxH > 0) || l.h >= maxH / 3)).sort((a, b) => a.base - b.base);
  // umbrochene Zeile (gleiche Schriftgröße, direkt darunter, kein Satzende davor) wieder zu einer Zeile zusammenfügen
  const out = [];
  for (const l of big) {
    const p = out[out.length - 1];
    if (p && Math.abs(p.h - l.h) <= 0.1 * Math.max(p.h, l.h) && l.base - p.base > 0 && l.base - p.base <= 1.6 * Math.max(p.h, l.h) && !/[.!?:;]$/.test(p.text))
      Object.assign(p, { text: cleanSlideLine(p.text + " " + l.text, CODE_SLIDE_LIMITS.line), base: l.base });
    else out.push({ ...l });
  }
  return out.slice(0, CODE_SLIDE_LIMITS.lines).map((l) => l.text);
}
/* ---------- Phasen der Folien (Nachtrag 34) ----------
 * Claude schreibt laut Präsentations-Prompt auf jede Folie eine unsichtbare Zeile „Unterricks-Phase: n“ (n = Nummer der Phase im Schulportal-Eintrag,
 * „**3) Partnerarbeit**“) – als Text im Darstellungsmodus „unsichtbar“ oder winzig in der Farbe des Hintergrunds. Unterricks liest sie beim Hochladen
 * aus dem Text der Seite (presenter.js): auch über mehrere Textstücke bzw. Zeilen verteilt, gesperrt gesetzt, in anderer Schreibung. Sie ist nie Teil
 * der Überschrift einer Codefolie (codeSlideLines) und nie für Schüler:innen; daraus folgt der Zwischenstopp im Schulportal-Eintrag (stopForShown). */
export const PHASE_MARK = "Unterricks-Phase";
export const PHASE_MAX = 99;
// Wort (auch gesperrt gesetzt), Bindestrich und Doppelpunkt (beide auch fehlend bzw. als Gedankenstrich und in voller Breite), dann die Zahl – gesperrt
// gesetzt auch „1 2“ (nur, wenn das Wort selbst gesperrt ist: sonst wäre „…: 1 2“ eher die Zeile und eine Seitenzahl daneben)
const PHASE_DIG = "[0-9\\uFF10-\\uFF19]";
const loose = (word) => [...word].join("\\s*");
const markRe = (word, other = "") => new RegExp("(" + loose("unterricks") + ")\\s*([-\\u2010\\u2011\\u2013\\u2014])?\\s*(" + loose(word) + ")\\s*([:\\uFF1A])?\\s*(" +
  PHASE_DIG + "(?:\\s?" + PHASE_DIG + ")?(?!" + PHASE_DIG + ")" + (other ? "|" + loose(other) : "") + ")", "gi");
const PHASE_RE = markRe("phase");
/* Leitpräsentation der Selbstlern-Phase (Umbau 4.H5): dieselbe unsichtbare Zeile mit der Station, „Unterricks-Station: n“ bzw. „Unterricks-Station: Schluss“ (→ STATION_END) */
export const STATION_MARK = "Unterricks-Station";
export const STATION_END = 0;
const STATION_RE = markRe("station", "schluss");
const lineText = (l) => (typeof l === "string" ? l : l && typeof l.text === "string" ? l.text : l && typeof l.str === "string" ? l.str : "");
/* Fundstellen der Zeile in einem Text → [{index, end, n, score}] (score = Bindestrich + Doppelpunkt: so schreibt Claude sie laut Prompt; sichtbarer Text wie
   „… in Unterricks“ + „Phase 2: …“ hat keins von beiden) */
function phaseMatches(s, re = PHASE_RE) {
  const out = [];
  for (const m of String(s).matchAll(re)) {
    let d = m[5], end = m.index + m[0].length;
    const score = (m[2] ? 1 : 0) + (m[4] ? 1 : 0);
    if (/^s/i.test(d)) { out.push({ index: m.index, end, n: STATION_END, score }); continue; }
    const spaced = /\p{L}\s+\p{L}/u.test(m[1]) || /\p{L}\s+\p{L}/u.test(m[3]);
    if (/\s/.test(d) && !spaced) { end -= d.length - 1; d = d[0]; }
    const n = Number(d.replace(/\s/g, "").replace(/[\uFF10-\uFF19]/g, (c) => String(c.charCodeAt(0) - 0xFF10)));
    if (n >= 1 && n <= PHASE_MAX) out.push({ index: m.index, end, n, score });
  }
  return out;
}
/* Phase einer Folie aus ihren Zeilen (Strings oder {text}, Reihenfolge des PDF) → 1–99 | null. items = die einzelnen Textstücke (PDF.js, {str} oder Strings):
   zuerst gelten Textstücke und Zeilen für sich (dort steht die Zeile meist ganz – auch, wenn direkt dahinter Text mit einer Zahl beginnt), dann alle Zeilen
   verbunden (über Zeilen umbrochen). Die Fundstelle mit Bindestrich und Doppelpunkt gewinnt; sonst die erste. */
export function phaseMarkOf(lines, items = null, re = PHASE_RE) {
  const texts = (Array.isArray(lines) ? lines : []).map(lineText);
  let best = null;
  for (const list of [(Array.isArray(items) ? items : []).map(lineText), texts, [texts.join(" ")]])
    for (const s of list) for (const m of phaseMatches(s, re)) if (!best || m.score > best.score) best = m;
  return best ? best.n : null;
}
export const stationMarkOf = (lines, items = null) => phaseMarkOf(lines, items, STATION_RE);
export const stripPhaseMarks = (t) => { let s = String(t == null ? "" : t); for (const m of phaseMatches(s).reverse()) s = s.slice(0, m.index) + " " + s.slice(m.end); return s; };
/* Zeilen ohne die Zeile „Unterricks-Phase: n“ (für die Überschrift einer Codefolie): steht sie in einer Zeile, fällt nur sie weg; nur wenn sie über mehrere
   Zeilen umbrochen ist, die Stücke genau dieser Fundstelle – nie eine sichtbare Zeile wie „Phase 2“ der Überschrift */
function stripPhaseLines(texts) {
  let hit = false;
  const own = texts.map((t) => { const s = stripPhaseMarks(t); if (s !== t) hit = true; return s; });
  if (hit) return own;
  const starts = [];
  let joined = "";
  texts.forEach((t, i) => { if (i) joined += " "; starts.push(joined.length); joined += t; });
  let best = null;
  for (const m of phaseMatches(joined)) if (!best || m.score > best.score) best = m;
  if (!best) return texts;
  return texts.map((t, i) => { const a = starts[i], lo = Math.max(a, best.index), hi = Math.min(a + t.length, best.end); return lo < hi ? t.slice(0, lo - a) + " " + t.slice(hi - a) : t; });
}
/* ---------- Foto vom Tafelbild (Nachtrag 64) ----------
 * Claude schreibt laut Präsentations-Prompt auf jede Gerüst-Folie der Sicherung im Plenum (Nachtrag 63) eine weitere unsichtbare Zeile wie „Unterricks-Phase“:
 *   Unterricks-Sicherung: Foto 52 20 44 72
 * – die freie Fläche für ein Foto vom Tafelbild in Prozent der Folie (links, oben, Breite, Höhe). Unterricks liest sie beim Hochladen (presenter.js, wie die Phase:
 * Textstücke, Zeilen, verbunden; gesperrt gesetzt, Gedankenstrich, Vollbreite), zeigt auf diesen Folien unten rechts einen QR-Code für die Lehrkraft und setzt
 * ihr Foto in die Fläche (public/tafelbild.js). Ohne gültige Fläche gilt TAFEL_BOX_DEFAULT (rechte Hälfte unter der Überschrift). Nie Teil der Überschrift einer
 * Codefolie (codeSlideLines). */
export const TAFEL_MARK = "Unterricks-Sicherung";
export const TAFEL_BOX_DEFAULT = Object.freeze({ x: 52, y: 20, w: 44, h: 72 });
export const TAFEL_BOX_MIN = 10;   // Breite und Höhe mindestens 10 % – kleiner ist es kein Platz für ein Tafelfoto (dann gilt die Rückfall-Fläche)
export const tafelMarkLine = (b = TAFEL_BOX_DEFAULT) => TAFEL_MARK + ": Foto " + [b.x, b.y, b.w, b.h].join(" ");
const TAFEL_DIG = "[0-9\\uFF10-\\uFF19]";
const TAFEL_RE = new RegExp("(u\\s*n\\s*t\\s*e\\s*r\\s*r\\s*i\\s*c\\s*k\\s*s)\\s*[-\\u2010\\u2011\\u2013\\u2014]?\\s*(s\\s*i\\s*c\\s*h\\s*e\\s*r\\s*u\\s*n\\s*g)\\s*[:\\uFF1A]?" +
  "((?:\\s*f\\s*o\\s*t\\s*o\\b)?\\s*[:\\uFF1A]?((?:\\s*[,;|/x×%]?\\s*" + TAFEL_DIG + "+\\s*%?)*))", "gi");
/* vier ganze Zahlen (Prozent der Folie) → {x, y, w, h} oder null: alles in der Folie, Breite und Höhe mindestens TAFEL_BOX_MIN */
export function tafelBoxOf(v) {
  const a = Array.isArray(v) ? v : v && typeof v === "object" ? [v.x, v.y, v.w, v.h] : [];
  if (a.length !== 4 || !a.every((x) => Number.isInteger(x) && x >= 0 && x <= 100)) return null;
  const [x, y, w, h] = a;
  return w >= TAFEL_BOX_MIN && h >= TAFEL_BOX_MIN && x + w <= 100 && y + h <= 100 ? { x, y, w, h } : null;
}
function tafelMatches(s) {
  const out = [];
  for (const m of String(s).matchAll(TAFEL_RE)) {
    const spaced = /\p{L}\s+\p{L}/u.test(m[1]) || /\p{L}\s+\p{L}/u.test(m[2]);
    const tail = (m[4] || "").replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xFF10));
    let nums = tail.match(/\d+/g) || [];
    // gesperrt gesetzt („5 2  2 0 …“): Ziffern mit einfachem Leerzeichen gehören zusammen, Zahlen trennt ein breiterer Abstand
    if (spaced && nums.length > 4) nums = tail.replace(/(\d) (?=\d)/g, "$1").match(/\d+/g) || [];
    out.push({ index: m.index, end: m.index + m[0].length, box: nums.length >= 4 ? tafelBoxOf(nums.slice(0, 4).map(Number)) : null });
  }
  return out;
}
/* Sicherungsfolie? Zeilen (Strings oder {text}) und Textstücke (PDF.js) einer Seite wie phaseMarkOf → null (keine Zeile) | {box, std} – std = die Zeile trägt keine
   gültige Fläche, es gilt TAFEL_BOX_DEFAULT. Eine Fundstelle mit gültiger Fläche gewinnt (z. B. über zwei Textstücke verteilt: erst die Zeile trägt die Zahlen). */
export function tafelMarkOf(lines, items = null) {
  const texts = (Array.isArray(lines) ? lines : []).map(lineText);
  let best = null;
  for (const list of [(Array.isArray(items) ? items : []).map(lineText), texts, [texts.join(" ")]])
    for (const s of list) for (const m of tafelMatches(s)) if (!best || (m.box && !best.box)) best = m;
  if (!best) return null;
  return best.box ? { box: best.box, std: false } : { box: { ...TAFEL_BOX_DEFAULT }, std: true };
}
export const stripTafelMarks = (t) => { let s = String(t == null ? "" : t); for (const m of tafelMatches(s).reverse()) s = s.slice(0, m.index) + " " + s.slice(m.end); return s; };
/* Phasen aller Folien aus fremden Daten (Browser → Server): genau pages Einträge, je eine Ganzzahl 1–99 oder null → Array; ohne eine einzige Phase
   null; ungültig (anderes Format, andere Länge, andere Werte) undefined */
export function cleanSlidePhases(raw, pages) {
  if (raw === null) return null;
  if (!Array.isArray(raw) || !Number.isInteger(pages) || pages < 1 || raw.length !== pages) return undefined;
  for (const v of raw) if (!(v === null || (Number.isInteger(v) && v >= 1 && v <= PHASE_MAX))) return undefined;
  return raw.some((v) => v !== null) ? raw.slice() : null;
}
/* gespeicherte Phasen einer Präsentation (files.slide_phases = {v:1, pdf, hand, auto}) tolerant gelesen: pdf = aus der PDF gelesen, hand = von der
   Lehrkraft zugeordnet (gilt vor pdf), auto = wo Unterricks zuletzt selbst einen Zwischenstopp eingetragen hat ({phase, until}) */
export function slidePhasesData(raw, pages) {
  let o = null;
  try { o = typeof raw === "string" ? JSON.parse(raw) : raw; } catch {}
  if (!o || typeof o !== "object") o = {};
  const list = (v) => { const x = cleanSlidePhases(v, pages); return x || null; };
  const a = o.auto, auto = a && Number.isInteger(a.phase) && a.phase >= 1 && a.phase <= PHASE_MAX ? { phase: a.phase, until: Number.isInteger(a.until) ? a.until : null } : null;
  return { pdf: list(o.pdf), hand: list(o.hand), auto };
}
/* geltende Phasen der Folien (von Hand vor der PDF) – null = keine */
export const slidePhasesOf = (p) => (p && p.phases ? p.phases.hand || p.phases.pdf || null : null);

/* Codefolien aus fremden Daten (Browser → Server, Server → DO): [{n (1…pages, eindeutig), lines (0–3 Zeilen ≤ 160 Zeichen)}], nach n sortiert */
export function cleanCodeSlides(raw, pages) {
  if (!Array.isArray(raw) || !Number.isInteger(pages) || pages < 1) return [];
  const seen = new Set(), out = [];
  for (const x of raw.slice(0, 300)) {
    const n = x && typeof x === "object" ? x.n : NaN;
    if (!Number.isInteger(n) || n < 1 || n > pages || seen.has(n)) continue;
    const lines = (Array.isArray(x.lines) ? x.lines.slice(0, 10) : []).filter((t) => typeof t === "string").map((t) => cleanSlideLine(t, CODE_SLIDE_LIMITS.line)).filter(Boolean).slice(0, CODE_SLIDE_LIMITS.lines);
    seen.add(n); out.push({ n, lines });
    if (out.length >= CODE_SLIDE_LIMITS.slides) break;
  }
  return out.sort((a, b) => a.n - b.n);
}

/* ---------- Notizen der Lehrkraft zu den Folien (Nachtrag 20) ----------
 * Claude bettet sie laut Präsentations-Prompt als unsichtbaren Dateianhang NOTES_FILE in die PDF ein ({"v":1,"folien":[{"folie":1,"notizen":["…"]}]}),
 * sonst stehen sie im Chat als JSON-Block (parseNotesJson). Intern: [{n, items}] – nur Folien 1..Seitenzahl mit mindestens einem Stichpunkt,
 * sortiert. Nie für Schüler:innen: nur Lehrkraft-Routen, nie in Live-/Beamer-Nachrichten, nie in einer PDF für Schüler:innen. */
export const NOTES_FILE = "unterricks-notizen.json";
export const NOTES_LIMITS = { slides: 300, items: 12, chars: 300, total: 200000 };
export const isNotesFileName = (name) => /^unterricks[-_ ]?notizen\.json$/i.test(String(name == null ? "" : name).trim().replace(/^.*[\\/]/, ""));
// ein Stichpunkt: einzeilig, ohne Steuer- und Formatzeichen, ohne vorangestelltes Aufzählungszeichen, höchstens 300 Zeichen (ganze Zeichen);
// eine Anweisung in Markdown („**Lehrkraft:** …“, trotz „ohne Markdown“ im Prompt) wird zu „Lehrkraft: …“ (noteDoPlain, Nachtrag 42)
const noteRaw = (s) => noteDoPlain(cleanSlideLine(String(s), 4000).replace(/^(?:[-–—•·*▪◦‣]|\d{1,2}[.)])\s+/, "").trim());
export function noteLine(s) {
  if (typeof s !== "string" && typeof s !== "number") return "";
  const t = noteRaw(s);
  const cps = Array.from(t);
  return (cps.length > NOTES_LIMITS.chars ? cps.slice(0, NOTES_LIMITS.chars).join("").trim() : t);
}
/* Notizfeld der Sitzung (ein Stichpunkt je Zeile): kürzt das Speichern etwas weg (mehr als 12 Stichpunkte, einer über 300 Zeichen)? → Hinweis
   unter dem Feld bzw. "" – sonst verschwände beim Speichern still Text der Lehrkraft */
export function noteFieldIssue(text) {
  const items = String(text == null ? "" : text).split(/\r\n|\r|\n/).map(noteRaw).filter(Boolean);
  const many = items.length > NOTES_LIMITS.items, long = items.slice(0, NOTES_LIMITS.items).some((t) => Array.from(t).length > NOTES_LIMITS.chars);
  const max = NOTES_LIMITS.items, ch = NOTES_LIMITS.chars;
  return many && long ? "Mehr als " + max + " Stichpunkte, und mindestens einer hat mehr als " + ch + " Zeichen – gespeichert werden nur die ersten " + max + ", zu lange gekürzt."
    : many ? "Mehr als " + max + " Stichpunkte – gespeichert werden nur die ersten " + max + "."
    : long ? "Mindestens ein Stichpunkt hat mehr als " + ch + " Zeichen – er wird beim Speichern gekürzt." : "";
}
/* fremde Daten (Anhang der PDF, JSON aus dem Chat, Sitzungsdatei, Server): {folien:[{folie, notizen}]}, {slides:[{n, items}]} oder [{n|folie, items|notizen}];
   notizen auch als Text (eine Zeile = ein Stichpunkt). pages = Seitenzahl der PDF (Folien jenseits entfallen) */
export function cleanSlideNotes(raw, pages = NOTES_LIMITS.slides) {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? (Array.isArray(raw.folien) ? raw.folien : Array.isArray(raw.slides) ? raw.slides : null) : null;
  if (!list) return [];
  const max = Math.min(NOTES_LIMITS.slides, Number.isInteger(pages) && pages > 0 ? pages : NOTES_LIMITS.slides);
  const byN = new Map();
  let total = 0;
  for (const x of list.slice(0, 1000)) {
    if (!x || typeof x !== "object" || Array.isArray(x)) continue;
    const n = Number(x.folie !== undefined ? x.folie : x.n);
    if (!Number.isInteger(n) || n < 1 || n > max) continue;
    let items = x.notizen !== undefined ? x.notizen : x.items;
    if (typeof items === "string") items = items.split(/\r\n|\r|\n/);
    if (!Array.isArray(items)) continue;
    const cur = byN.get(n) || [];
    for (const it of items.slice(0, 200)) {
      if (cur.length >= NOTES_LIMITS.items) break;
      const s = noteLine(it);
      if (!s) continue;
      if (total + s.length > NOTES_LIMITS.total) break;
      cur.push(s); total += s.length;
    }
    if (cur.length) byN.set(n, cur);
  }
  return [...byN].sort((a, b) => a[0] - b[0]).map(([n, items]) => ({ n, items }));
}
/* Anweisung an die Lehrkraft (Nachtrag 42, Teil 3): laut Präsentations-Prompt ist der erste Stichpunkt jeder Folie „Lehrkraft: …“ (was sie jetzt tut).
   Kein eigenes Feld im Format – nur diese Form; die Anzeigen für die Lehrkraft (Präsentationsansicht, Anmerkungs-PDF, PowerPoint-Notizen) heben ihn
   hervor. → {label, rest} mit label + rest === Stichpunkt (der Text bleibt unverändert) bzw. null; nur für den ersten Stichpunkt einer Folie gedacht. */
export const NOTE_DO_LABEL = "Lehrkraft:";
const NOTE_DO_RE = /^Lehrkraft\s*:/i;
export function noteDoSplit(item) {
  const s = typeof item === "string" ? item : "", m = NOTE_DO_RE.exec(s);
  return m && s.slice(m[0].length).trim() ? { label: m[0], rest: s.slice(m[0].length) } : null;
}
/* Markdown um die Anweisung (Prüfbefund zu Nachtrag 42): „**Lehrkraft:** …“, „**Lehrkraft**: …“, „__Lehrkraft:__ …“, „*Lehrkraft:* …“ oder der ganze
   Stichpunkt fett („**Lehrkraft: … **“) → „Lehrkraft: …“ – sonst blieben die Zeichen überall sichtbar und nichts wäre hervorgehoben. Nur mit
   schließendem Zeichen (direkt nach dem Doppelpunkt oder nicht mitten im Wort wie in „mein_bild“; sonst unverändert); Markdown an anderer Stelle
   bleibt, wie es ist. Läuft in noteRaw, also beim Prüfen jedes Stichpunkts. */
const NOTE_DO_MD_RE = /^(\*\*|__|\*|_)\s*Lehrkraft\s*(\*\*|__|\*|_)?\s*:/i;
function noteDoPlain(t) {
  const m = NOTE_DO_MD_RE.exec(t);
  if (!m || (m[2] && m[2] !== m[1])) return t;
  let rest = t.slice(m[0].length);
  if (!m[2]) {
    let k = rest.indexOf(m[1]);
    while (k > 0 && /[\p{L}\p{N}]/u.test(rest.charAt(k + m[1].length))) k = rest.indexOf(m[1], k + 1);
    if (k < 0) return t;
    rest = rest.slice(0, k) + rest.slice(k + m[1].length);
  }
  return (NOTE_DO_LABEL + " " + rest.replace(/\s+/g, " ").trim()).trim();
}
export const notesCount = (notes) => (Array.isArray(notes) ? notes.filter((x) => x && Array.isArray(x.items) && x.items.length).length : 0);
export const notesFor = (notes, n) => { const x = (Array.isArray(notes) ? notes : []).find((y) => y && y.n === n); return x ? x.items : []; };
/* Codefolie vor Folie 1 (keine Seite der PDF, Prüfbefund zu Nachtrag 42): was die Lehrkraft mit ihr tut, steht laut Prompt im ersten Satz der Anweisung
   zu Folie 1 – die Präsentationsansicht zeigt an dieser Codefolie deshalb schon diese Anweisung (nur sie; ohne Anweisung, z. B. ältere Notizen: nichts) */
export const codeSlideNotes = (notes) => { const first = notesFor(notes, 1)[0]; return noteDoSplit(first) ? [first] : []; };
export const notesText = (items) => (Array.isArray(items) ? items.join("\n") : "");
/* JSON aus dem Chat einfügen (Rückfall, wenn Claude die Datei nicht einbetten konnte): ```json …``` oder roher Text um das erste {…} bzw. […].
   → {notes, slides (mit Notizen), dropped (Folien außerhalb 1..pages)}; wirft eine verständliche Meldung */
export function parseNotesJson(text, pages) {
  const s = String(text == null ? "" : text).trim();
  if (!s) throw new Error("Bitte fügen Sie zuerst den JSON-Block aus dem Chat ein.");
  // Kandidaten: zuerst ```json-Blöcke, dann übrige Code-Blöcke (z. B. steht davor das Python-Skript, mit dem Claude es versucht hat), zuletzt der ganze Text
  const fences = [...s.matchAll(/```([A-Za-z0-9_+-]*)[ \t]*\n?([\s\S]*?)```/g)];
  const bodies = [...fences.filter((f) => /json/i.test(f[1])), ...fences.filter((f) => !/json/i.test(f[1]))].map((f) => f[2].trim()).concat(s);
  let found = false, parsed = false;
  for (const body of bodies) {
    const a = body.indexOf("{"), b = body.indexOf("[");
    const start = a < 0 ? b : b < 0 ? a : Math.min(a, b), endCh = start >= 0 && body[start] === "[" ? "]" : "}";
    const end = body.lastIndexOf(endCh);
    if (start < 0) continue;
    found = true;
    let raw;
    try { if (end <= start) throw 0; raw = JSON.parse(body.slice(start, end + 1)); } catch { continue; }
    parsed = true;
    const all = cleanSlideNotes(raw, NOTES_LIMITS.slides), notes = cleanSlideNotes(raw, pages);
    if (!all.length) continue;
    return { notes, slides: notes.length, dropped: all.filter((x) => !notes.some((y) => y.n === x.n)).map((x) => x.n) };
  }
  if (!found) throw new Error("Im eingefügten Text steht kein JSON-Block mit Notizen.");
  if (!parsed) throw new Error("Der JSON-Block ist unvollständig oder fehlerhaft – bitte den ganzen Block aus dem Chat kopieren (von { bis }).");
  throw new Error("Im JSON-Block stehen keine Notizen im erwarteten Format ({\"folien\": [{\"folie\": 1, \"notizen\": [\"…\"]}]}).");
}
// Name der Anmerkungs-PDF (nur für die Lehrkraft): „Präsentation mit Anmerkungen – BVerfG.pdf“
export const annotatedName = (presName) => "Präsentation mit Anmerkungen – " + (String(presName == null ? "" : presName).replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 150) || "Präsentation") + ".pdf";

/* ---------- Präsentationsmodus: Vorschau der nächsten Folie und Beamerfenster (presenter.js, beamer.js) ---------- */
/* Was nach der aktuellen Ansicht kommt: cur = aktuelle Folie (0 = Codefolie vor Folie 1), n = Folienzahl, peek = „Sitzungscode zeigen“
   eingeblendet (die nächste Bewegung kehrt zu cur zurück), holders = Nummern der Platzhalterfolien (Set, Map oder Array; zählen nur mit Code).
   → {k, back, code, end}: k = diese Folie kommt als Nächstes, back = Rückkehr unter der eingeblendeten Codefolie, code = sie erscheint als
   Codefolie, end = es kommt keine Folie mehr */
export function nextSlideOf({ cur, n, peek = false, holders = [], withCode = false }) {
  const has = (k) => withCode && (typeof holders.has === "function" ? holders.has(k) : Array.isArray(holders) && holders.includes(k));
  if (withCode && peek && cur >= 1) return { k: cur, back: true, code: has(cur), end: false };
  if (!(cur < n)) return { k: null, back: false, code: false, end: true };
  const k = Math.max(1, cur + 1);
  return { k, back: false, code: has(k), end: false };
}
export const nextSlideLabel = (x, n) => (x.end ? "Ende der Präsentation" : (x.back ? "Zurück zu Folie " : "Folie ") + x.k + " / " + n + (x.code ? " · Codefolie" : ""));
export const BEAMER_CHANNEL = "unterricks-beamer";
const HEX16 = /^[a-f0-9]{16}$/;
/* Welchem Präsentationsfenster folgt das Beamerfenster? Das zuletzt gestartete – bzw. das, aus dem es zuletzt geöffnet wurde (at) – gewinnt;
   ein beendetes gibt es frei – beansprucht dasselbe Fenster es später neu (z. B. aus dem Verlauf zurück), gilt es wieder.
   st = {id, at, ended} | null, m = Nachricht {t: "claim"|"show"|"end", id, at} → neuer Stand (oder st) */
export function beamerFollow(st, m) {
  if (!m || typeof m !== "object" || typeof m.id !== "string" || !HEX16.test(m.id)) return st;
  if (m.t === "end") return st && st.id === m.id && !st.ended ? { ...st, ended: true } : st;
  if (m.t !== "claim" && m.t !== "show") return st;
  const at = Number(m.at);
  if (!Number.isFinite(at)) return st;
  if (st && st.id === m.id) return at <= st.at || (st.ended && m.t !== "claim") ? st : { id: m.id, at, ended: false };
  if (!st || st.ended || at > st.at || (at === st.at && m.id > st.id)) return { id: m.id, at, ended: false };
  return st;
}
/* Ansicht fürs Beamerfenster aus einer Nachricht (anderes Fenster derselben Herkunft – trotzdem nur bekannte Felder, Text nur als Text):
   {kind: "img", src, next} (Folienbilder nur vom Server: slideBase = apiUrl("/api/slide/")) | {kind: "code", code, title, lines} | null */
export function cleanBeamerView(v, slideBase) {
  if (!v || typeof v !== "object" || typeof slideBase !== "string" || !slideBase) return null;
  const src = (s) => (typeof s === "string" && s.length <= 1000 && s.startsWith(slideBase) && !/[\s"'<>\\]/.test(s) ? s : null);
  if (v.kind === "img") { const s = src(v.src); return s ? { kind: "img", src: s, next: src(v.next) } : null; }
  if (v.kind === "code" && isValidCode(v.code)) {
    const lines = (Array.isArray(v.lines) ? v.lines.slice(0, 10) : []).filter((t) => typeof t === "string").map((t) => cleanSlideLine(t, CODE_SLIDE_LIMITS.line)).filter(Boolean).slice(0, CODE_SLIDE_LIMITS.lines);
    return { kind: "code", code: v.code, title: cleanSlideLine(v.title, 200), lines };
  }
  return null;
}
/* Tasten im Präsentationsfenster und im Beamerfenster (dort weitergeleitet): Pfeile, Bild auf/ab (Presenter), Leertaste, Enter, Pos1/Ende;
   Buchstaben nur ohne Strg/Cmd/Alt (Strg+P druckt, Strg+C kopiert): N/P blättern, F Vollbild, C Sitzungscode zeigen, V Vorschau der
   nächsten Folie, T Timer – C, V und T nicht beim Gedrückthalten. Enter und Leertaste auf einem Knopf oder Link (onControl) bleiben bei diesem.
   → "next" | "prev" | "first" | "last" | "fs" | "code" | "preview" | "timer" | null */
export function presenterKey(e, onControl = false) {
  const k = e && e.key;
  if (onControl && (k === "Enter" || k === " ")) return null;
  if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(k)) return "next";
  if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) return "prev";
  if (k === "Home") return "first";
  if (k === "End") return "last";
  if (typeof k !== "string" || k.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return null;
  const l = k.toLowerCase();
  if (l === "n") return "next";
  if (l === "p") return "prev";
  if (l === "f") return "fs";
  if (l === "c" || l === "v") return e.repeat ? null : l === "c" ? "code" : "preview";
  if (l === "t") return e.repeat ? null : "timer";   // Timer (Nachtrag 16): nur im Präsentationsfenster, das Beamerfenster gibt T nicht weiter
  return null;
}
/* Bildschirm für „Vollbild auf dem Beamer“ (Window Management API: getScreenDetails() → {screens, currentScreen}): liegt das Beamerfenster
   noch auf dem eingebauten Bildschirm des Laptops, der erste externe; liegt es schon auf einem externen (dorthin gezogen), keiner (= Vollbild
   genau hier). Ohne Angabe isInternal (z. B. zwei Monitore am PC): vom Hauptbildschirm auf einen anderen. null = Vollbild auf diesem Bildschirm */
export function beamerScreen(d) {
  const all = d && Array.isArray(d.screens) ? d.screens : [], cur = d && d.currentScreen;
  if (all.length < 2 || !cur) return null;
  if (cur.isInternal === false) return null;
  const ext = all.find((s) => s !== cur && s.isInternal === false);
  if (ext) return ext;
  if (cur.isInternal === true) return all.find((s) => s !== cur) || null;
  return cur.isPrimary === true ? all.find((s) => s !== cur && s.isPrimary !== true) || null : null;
}
/* Beamer über ein zweites Gerät (Nachtrag 15 der Lehrkraft vom 13.11.2026): Beamer-Code = 6 Ziffern, angezeigt „482 913“. Eingabe mit
   Leerzeichen, Bindestrichen oder Punkten ist erlaubt; alles andere (Buchstaben, mehr oder weniger Ziffern) → null */
export const BEAMER_CODE_LEN = 6;
export function normBeamerCode(s) {
  const d = String(s == null ? "" : s).replace(/[\s  .\-‐‑–—]/g, "");
  return /^\d{6}$/.test(d) ? d : null;
}
export const fmtBeamerCode = (c) => (/^\d{6}$/.test(String(c || "")) ? c.slice(0, 3) + " " + c.slice(3) : String(c || ""));
/* gespeicherte Kopplung des Beamergeräts (localStorage u.beamer) {lessonId, key, exp} – nur in dieser Form und noch gültig, sonst null */
export function readBeamerLink(raw, now = Date.now()) {
  let d = null; try { d = typeof raw === "string" ? JSON.parse(raw) : null; } catch { return null; }
  if (!d || typeof d !== "object" || typeof d.lessonId !== "string" || !HEX16.test(d.lessonId) || typeof d.key !== "string"
    || !/^\d{1,9}\.\d{10,16}\.[A-Za-z0-9_-]{20,100}$/.test(d.key) || !Number.isFinite(d.exp) || d.exp <= now) return null;
  return { lessonId: d.lessonId, key: d.key, exp: d.exp };
}
/* noch nicht abgeholter Beamer-Code dieses Tabs (sessionStorage u.beamerpair) {code, pairKey, until}: Nach dem Neuladen zeigt das Gerät denselben
   Code weiter – sonst koppelte ein schon abgelesener Code ein Gerät, das ihn nicht mehr abfragt. Nur in dieser Form und noch gültig (höchstens
   11 Minuten in der Zukunft), sonst null */
export function readBeamerPair(raw, now = Date.now()) {
  let d = null; try { d = typeof raw === "string" ? JSON.parse(raw) : null; } catch { return null; }
  if (!d || typeof d !== "object" || typeof d.code !== "string" || normBeamerCode(d.code) !== d.code || typeof d.pairKey !== "string"
    || !/^[a-f0-9]{32}$/.test(d.pairKey) || !Number.isFinite(d.until) || d.until <= now || d.until > now + 11 * 60e3) return null;
  return { code: d.code, pairKey: d.pairKey, until: d.until };
}
/* Hinweis in der Leiste, nachdem das Beamerfenster auf nur einem Bildschirm geöffnet wurde: den Weg über ein zweites Gerät nennt er nur, solange
   keines verbunden ist */
export const BEAMER_ONE_SCREEN = "nur ein Bildschirm erkannt: Beamer als erweiterten Bildschirm einrichten – gespiegelt sieht die Klasse die Vorschau (Taste V blendet sie aus)";
export const beamerWindowNote = (oneScreen, devices = 0) => (oneScreen ? BEAMER_ONE_SCREEN + (devices > 0 ? "" : " – oder verbinden Sie ein zweites Gerät am Beamer („Beamer verbinden“)") : "");

/* ---------- Timer in der Live-Präsentation (Nachtrag 16 der Lehrkraft vom 13.11.2026) ----------
   Die Lehrkraft stellt im Präsentationsmodus einen Timer für einen Arbeitsauftrag; er steht oben über der Präsentation bei allen, die sie sehen.
   Der Server schickt {left, total, paused} (ms, left zum Sendezeitpunkt); die Seiten zählen ab dem Empfang selbst weiter. Ende nur sichtbar:
   rot „Die Zeit ist um!“, bis die Lehrkraft ihn schließt – kein Ton. */
export const TIMER_PICKS = [1, 2, 3, 5, 10, 15, 20];   // Schnellwahl (Minuten)
export const TIMER_MAX_MIN = 120;                      // eigene Minuten: 1–120
export const TIMER_TOTAL_MAX_MIN = 180;                // mit „+1 Min“/„+5 Min“ insgesamt höchstens
export const TIMER_ADDS = [1, 5];
export const TIMER_OVER = "Die Zeit ist um!";
const pad2 = (n) => String(n).padStart(2, "0");
const secsOf = (ms) => (Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 1000) : 0);   // angefangene Sekunden zählen (wie eine Eieruhr)
/* Restzeit als Uhr: „4:12“, ab einer Stunde „1:04:12“ */
export function timerText(ms) {
  const s = secsOf(ms), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? hh + ":" + pad2(mm) + ":" + pad2(ss) : mm + ":" + pad2(ss);
}
/* zum Vorlesen (Ansagen, Beschriftungen): „4 Minuten 12 Sekunden“, „1 Minute“, „1 Stunde 5 Minuten“ */
export function timerSpoken(ms) {
  const s = secsOf(ms), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  const part = (n, one, many) => (n ? n + " " + (n === 1 ? one : many) : "");
  return [part(hh, "Stunde", "Stunden"), part(mm, "Minute", "Minuten"), part(ss, "Sekunde", "Sekunden")].filter(Boolean).join(" ") || "0 Sekunden";
}
/* Timer aus einer Nachricht (fremde Daten: nur bekannte Felder, Grenzen wie beim Server) → {left, total, paused} oder null */
export function cleanTimer(t) {
  if (!t || typeof t !== "object") return null;
  const total = Number(t.total), left = Number(t.left);
  if (!Number.isFinite(total) || total <= 0 || total > TIMER_TOTAL_MAX_MIN * 60e3 || !Number.isFinite(left) || left < 0) return null;
  return { left: Math.min(Math.round(left), Math.round(total)), total: Math.round(total), paused: t.paused === true };
}
/* Anzeige elapsed ms nach dem Empfang: phase "run" | "last" (letzte Minute, orange) | "paused" | "over" (rot), text fürs Band, share = Anteil
   der Restzeit (Fortschrittsbalken) */
export function timerAt(t, elapsed = 0) {
  const c = cleanTimer(t);
  if (!c) return null;
  const left = c.paused ? c.left : Math.max(0, c.left - Math.max(0, Number(elapsed) || 0)), s = secsOf(left);
  const phase = s <= 0 ? "over" : c.paused ? "paused" : s <= 60 ? "last" : "run";
  const text = phase === "over" ? TIMER_OVER : (c.paused ? "Pausiert – noch " : "Noch ") + timerText(left);
  return { left, total: c.total, paused: c.paused, phase, text, clock: timerText(left), share: phase === "over" ? 0 : Math.min(1, left / c.total) };
}
/* Ansage für Screenreader beim Übergang prev → cur (Anzeigen aus timerAt oder null) – nur Start, „Noch 1 Minute“, Ablauf, Pause und Weiter,
   nie jede Sekunde; "" = nichts ansagen */
export function timerNote(prev, cur) {
  if (!cur) return "";
  if (cur.phase === "over") return prev && prev.phase === "over" ? "" : TIMER_OVER;
  const unused = cur.total - cur.left < 2000;   // eben gestartet (bzw. nach Ablauf verlängert)
  if (!prev || prev.phase === "over" || (unused && cur.total !== prev.total && prev.total - prev.left >= 2000))
    return "Timer: " + (unused ? timerSpoken(cur.total) : "noch " + timerSpoken(cur.left)) + (cur.paused ? " – pausiert" : "");
  if (cur.paused && !prev.paused) return "Timer pausiert";
  if (!cur.paused && prev.paused) return "Timer läuft weiter";
  if (cur.phase === "last" && prev.phase === "run") return "Noch 1 Minute";
  return "";
}
/* eigene Minuten aus dem Feld: ganze Zahl 1–120 (Leerzeichen und „min“ dahinter erlaubt), sonst null */
export function normTimerMin(v) {
  const m = /^\s*(\d{1,3})\s*(?:min(?:\.|uten?)?)?\s*$/i.exec(String(v == null ? "" : v));
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= TIMER_MAX_MIN ? n : null;
}

/* Öffentliche Adresse der Oberfläche – für Schüler-Link, Codefolie, Kollegiums- und Tafel-Link und Hinweise im Schulportal. Vorgabe: GitHub Pages mit
   eigener Domain. Auf dem eigenen Server je Instanz einstellbar (Paket 1.H2, Einstellung PUBLIC_URL, server/laufzeit): der Worker liest
   globalThis.UNTERRICKS_PUBLIC_URL (setzt die Node-Laufzeit vor dem Laden dieses Moduls), der Browser <meta name="unterricks-public-url"> in
   index.html (fügt die Laufzeit beim Ausliefern ein) – so sehen beide denselben Wert. Nur https://Name[:Port] ohne Pfad zählt, sonst die Vorgabe;
   dieselbe Regel prüft server/laufzeit/statisch.mjs (Unit-Test vergleicht). Die einzige Stelle in diesem Modul, die nach globalThis.document sieht. */
export const PUBLIC_URL_DEFAULT = "https://unterricks.janrickmer.de";
export const PUBLIC_URL_META = "unterricks-public-url";
export const PUBLIC_URL_RE = /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d{1,5})?$/;
export const publicUrlOf = (v) => (typeof v === "string" && v.length <= 300 && PUBLIC_URL_RE.test(v) ? v : "");
export function configuredPublicUrl(g = globalThis) {
  try {
    const own = publicUrlOf(g.UNTERRICKS_PUBLIC_URL);
    if (own) return own;
    const d = g.document;
    const m = d && typeof d.querySelector === "function" ? d.querySelector('meta[name="' + PUBLIC_URL_META + '"]') : null;
    return publicUrlOf(m && typeof m.getAttribute === "function" ? m.getAttribute("content") : null) || PUBLIC_URL_DEFAULT;
  } catch { return PUBLIC_URL_DEFAULT; }
}
export const PUBLIC_URL = configuredPublicUrl();
export const subjectShort = (id) => (SUBJECTS.find((s) => s.id === id) || {}).short || "";
/* Lerngruppe kurz (Chat-Namen): Sek. I – Klasse oder Kurs – „Jg. 8“, E-Phase „E-Phase“, Qualifikationsphase „Q2 GK“ */
export function groupShort(k) {
  if (!isValidClass(k)) return "";
  const g = gradeKey(k);
  return g === "Q" ? classShort(k) : g === "E" ? "E-Phase" : "Jg. " + g;
}
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
/* „25. November 2026“ */
export const fmtLongDay = (iso) => (isIsoDate(iso) ? Number(iso.slice(8, 10)) + ". " + MONTHS[Number(iso.slice(5, 7)) - 1] + " " + iso.slice(0, 4) : "");
/* Hausaufgabe fürs Schulportal (Vorgabe der Lehrkraft; Hinweis auf Unterricks seit Nachtrag 50 vom 29.11.2026 mit dem Sitzungslink, ohne Passwort):
 *   **Hausaufgabe zum 25. November 2026:**
 *   (Leerzeile)
 *   - Stichpunkt 1
 *   - …
 *   (Leerzeile)
 *   __Unterricks:__
 *   Damit du auch nach der Unterrichtssitzung … brauchst: https://unterricks.janrickmer.de/#/schueler/code/ABC123
 *   Alternativ lässt sich auch der Sitzungscode ~~ABC-123~~ auf unterricks.janrickmer.de eingeben.
 * Jede Zeile der Hausaufgabe wird ein Stichpunkt (vorhandene „- “/„* “ werden übernommen); der Block „Unterricks“ – nur im Schulportal, nicht in Unterricks –
 * nennt den Weg zu dieser Sitzung (Wortlaut der Lehrkraft). Datum = nächste Sitzung (Fälligkeit). Ohne Hausaufgabe nur dieser Block. Schulportal-Zeichen:
 * **…** = fett, __…__ = unterstrichen, „- “ = Aufzählung, ~~…~~ = kursiv (wie die Codes in der Vorlage); Links mit https:// macht das Schulportal anklickbar. */
export const PORTAL_UNTERRICKS_HEAD = "__Unterricks:__";
export const portalUnterricksBlock = (code) => [PORTAL_UNTERRICKS_HEAD,
  "Damit du auch nach der Unterrichtssitzung auf alle Inhalte und Materialien zugreifen kannst und Feibeitsblatt-Abgaben erledigen kannst, nutzen wir Unterricks. " +
    "Unter dem folgenden Link kannst du alles einsehen, was du zu dieser Unterrichtssitzung brauchst: " + sessionLink(code),
  "Alternativ lässt sich auch der Sitzungscode ~~" + formatCode(code) + "~~ auf " + PUBLIC_URL.replace(/^https:\/\//, "") + " eingeben."].join("\n");
export function homeworkForPortal(homework, code, dueDate) {
  const items = String(homework == null ? "" : homework).replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/^\s*(?:[-*•–]\s+)?/, "").trim()).filter(Boolean);
  const block = portalUnterricksBlock(code);
  if (!items.length) return block;
  return "**Hausaufgabe " + (isIsoDate(dueDate) ? "zum " + fmtLongDay(dueDate) : "zur nächsten Sitzung") + ":**\n\n" + items.map((x) => "- " + x).join("\n") + "\n\n" + block;
}

/* ---------- Schulportal Hessen: Formatierung (support.schulportal.hessen.de, Artikel 664) ----------
 * **fett**  __unterstrichen__  ~~kursiv~~  --durchgestrichen--  `Quellcode`  Zeilen mit "- " = Aufzählung
 * ^1 / ^(123) hochgestellt, _1 / _(123) tiefgestellt, https://… wird anklickbar.
 * ACHTUNG: ~~…~~ ist im Schulportal KURSIV (nicht durchgestrichen wie in Markdown). */
export const PORTAL_RULES = [
  "**Text** = fett",
  "~~Text~~ = kursiv (nicht durchgestrichen!)",
  "__Text__ = unterstrichen",
  "--Text-- = durchgestrichen",
  "`Text` = Quellcode",
  "Zeilen, die mit \"- \" beginnen = Aufzählung",
  "Links mit https:// werden automatisch anklickbar",
];

/* Struktur nach dem Beispiel der Lehrkraft (verbindliche Vorlage) */
export const PORTAL_EXAMPLE = [
  "**1) TOP 10**",
  "",
  "**2) Blitzlicht ohne iPad**",
  "- Einstieg: ~~Wie kann man sich helfen, wenn Demokratiefeinde regieren?~~",
  "",
  "**3) Partnerarbeit**",
  "- Feibeitsblatt ~~Die wehrhafte Demokratie~~ mit dem Code ~~AEH-4VY~~",
  "- Aufgabe 4 besprechen",
  "",
  "**4) Video: Das Bundesverfassungsgericht**",
  "- ~~AB - Das Bundesverfassungsgericht~~",
  "- Video: https://www.youtube.com/watch?v=Fk1u8VKrJGA&feature=youtu.be",
  "",
  "--> Nächste Stunde",
  "",
  "**5) Diskussionsrunde**",
  "- Erst in Partnerarbeit Argumente zur Diskussionsfrage finden: ~~Ist das Bundesverfassungsgericht zu mächtig?~~ und auf der Argumentationswippe in der Live-Präsentation festhalten",
  "- Während der Diskussion muss das weiter gefüllt werden.",
].join("\n");

/* Aufforderung an die Lehrkraft, auf eigenes Material zurückzugreifen (Wunsch der Lehrkraft vom 12.11.2026): eigener Stichpunkt, unterstrichen;
   Materialtitel darin bleiben kursiv. Gilt für neu geschriebene Einträge (Claude und kostenlose KI). */
export const PORTAL_TEACHER_RULE = "Muss die Lehrkraft an einer Stelle auf Material zurückgreifen, das nur sie hat (Material nur für die Lehrkraft, z. B. ein Vorlesetext, ein Erzähltext oder eine Lösung), " +
  "steht diese Aufforderung als eigener Stichpunkt in der passenden Phase und ist unterstrichen (__…__); der Materialtitel darin bleibt kursiv, z. B. „- __Lehrkraft liest den Vorlesetext ~~Die Arche Noah~~ vor.__“. " +
  "Unterstrichen wird nur diese Aufforderung – Titel von Materialien, Feibeitsblättern und Videos, Leitfragen und Codes bleiben kursiv.";

/* Text aus der KI entschärfen: Zeichenfolgen, die im Schulportal ungewollt formatieren würden, ersetzen.
 * «…» bzw. »…« (Titel, Leitfragen, Codes) wird anschließend zu ~~…~~ (kursiv). */
export function portalSafe(s) {
  return String(s == null ? "" : s)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\*\*/g, "*")
    .replace(/~~/g, "~")
    .replace(/__/g, "_")
    .replace(/--+/g, "–")
    .replace(/`/g, "'")
    .replace(/\s{2,}/g, " ")
    .trim();
}
export function portalItalics(s) {
  // «x» oder »x« → ~~x~~ (Inhalt ohne äußere Leerzeichen)
  return s.replace(/«\s*([^«»]+?)\s*»/g, "~~$1~~").replace(/»\s*([^«»]+?)\s*«/g, "~~$1~~");
}
/* ‹x› (einfache Guillemets) → __x__ (unterstrichen): Aufforderung an die Lehrkraft, auf eigenes Material zurückzugreifen; «…» darin bleibt kursiv */
export const portalUnderline = (s) => s.replace(/‹\s*([^‹›]+?)\s*›/g, "__$1__");
const portalItem = (s) => portalUnderline(portalItalics(portalSafe(s)));

/* Strukturierte Planung → fertiger Schulportal-Text.
 * data = { phasen: [{ titel, punkte: [string] }], naechsteStundeAb: Nummer der ersten Phase für die nächste Stunde | null } */
export function renderPortalEntry(data) {
  const phasen = Array.isArray(data && data.phasen) ? data.phasen : [];
  const next = Number(data && data.naechsteStundeAb) || 0;
  const out = [];
  phasen.forEach((p, i) => {
    const n = i + 1;
    if (next > 1 && n === next) out.push("--> Nächste Stunde", "");
    const titel = portalItem(p && p.titel) || "Phase " + n;
    out.push("**" + n + ") " + titel + "**");
    const punkte = Array.isArray(p && p.punkte) ? p.punkte : [];
    for (const pt of punkte) { const t = portalItem(pt); if (t) out.push("- " + t); }
    out.push("");
  });
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

/* JSON-Antwort der KI für den Schulportal-Eintrag prüfen (wirft Error mit deutscher Meldung) */
export function validatePortalData(obj) {
  if (!obj || typeof obj !== "object" || !Array.isArray(obj.phasen) || !obj.phasen.length)
    throw new Error("Die KI hat keinen verwertbaren Stundenverlauf geliefert. Bitte noch einmal versuchen.");
  const phasen = obj.phasen.slice(0, 20).map((p) => ({
    titel: String((p && (p.titel || p.title)) || "").slice(0, 200),
    punkte: (Array.isArray(p && (p.punkte || p.items)) ? (p.punkte || p.items) : []).slice(0, 20).map((x) => String(typeof x === "string" ? x : (x && x.text) || "").slice(0, 600)),
  }));
  const next = Number(obj.naechsteStundeAb);
  return { phasen, naechsteStundeAb: Number.isInteger(next) && next > 1 && next <= phasen.length ? next : null };
}

/* ---------- Zwischenstopp (nur intern): markiert, bis wohin eine Stunde tatsächlich gekommen ist ----------
 * Eigene Zeile „⏸ Zwischenstopp“ VOR dem ersten Punkt, der nicht mehr geschafft wurde. Beim Kopieren ins Schulportal und im
 * Präsentations-Prompt wird sie entfernt. Je Eintrag höchstens ein Zwischenstopp (Einfügen verschiebt ihn).
 * Nachtrag 61 (Entscheidung der Lehrkraft vom 30.11.2026): Die Zeile kann einen Vermerk tragen, wo es weitergeht – „⏸ Zwischenstopp – weiter bei Bildkarte 4“
 * (endet die Stunde mitten in einer Geschichte, geht es in der nächsten Stunde dort weiter statt mit der ganzen Vorlesezeile von vorn). Er gehört zur Stopp-Zeile:
 * isStopLine, removeStops, planFingerprint und stopParts behandeln die Zeile mit Vermerk wie ohne; stopNoteOf liest ihn. */
export const STOP_LINE = "⏸ Zwischenstopp";
const STOP_RE = /^\s*⏸\s*Zwischenstopp\b.*$/;
export const isStopLine = (l) => STOP_RE.test(String(l));
export const hasStop = (text) => String(text == null ? "" : text).split("\n").some(isStopLine);
const splitLines = (text) => String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
export const STOP_NOTE_MAX = 80;
// Vermerk: eine Zeile ohne die Zeichen des Verlaufsplans bzw. Schulportals und ohne Verweise, höchstens STOP_NOTE_MAX Zeichen ("" = keiner)
export const cleanStopNote = (note, max = STOP_NOTE_MAX) => String(note == null ? "" : note).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
  .replace(/\*\*|~~|__|--|`|\[\[|\]\]/g, "").replace(/\s+/g, " ").trim().slice(0, max).trim();
/* Vermerk der ersten Stopp-Zeile (Text oder eine einzelne Zeile) – „⏸ Zwischenstopp – weiter bei Bildkarte 4“ → „weiter bei Bildkarte 4“; ohne Vermerk "" */
export function stopNoteOf(text) {
  const l = splitLines(text).find(isStopLine);
  if (!l) return "";
  return cleanStopNote(l.replace(/^\s*⏸\s*Zwischenstopp\b\s*[–—:-]?\s*/, ""), 200);
}
/* vor Zeile lineIndex (0-basiert, bezogen auf den bisherigen Text) einfügen → {text, line: Index der Stopp-Zeile}; note = Vermerk (Nachtrag 61) – ohne ihn
   byte-gleich wie bisher */
export function insertStop(text, lineIndex, note) {
  const out = [], n = cleanStopNote(note);
  let target = null;
  splitLines(text).forEach((l, i) => { if (i === lineIndex) target = out.length; if (!isStopLine(l)) out.push(l); });
  if (target === null) target = out.length;
  out.splice(target, 0, n ? STOP_LINE + " – " + n : STOP_LINE);
  return { text: out.join("\n"), line: target };
}
/* Satz zum Vermerk für Claude (Prompt „Stunde mit Claude planen“, get_lesson): „weiter bei Bildkarte 4“ sagt, bis wohin die Geschichte vorgelesen wurde */
export function stopNoteText(note) {
  const n = cleanStopNote(note, 200), m = /^weiter bei Bildkarte (\d{1,2})$/i.exec(n);
  return "Vermerk am Zwischenstopp: „" + n + "“" + (m ? " – die Geschichte wurde bis vor Bildkarte " + m[1] + " vorgelesen; setze dort fort." : ".");
}
export const removeStops = (text) => splitLines(text).filter((l) => !isStopLine(l)).join("\n").replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "");
/* Entscheidung der Lehrkraft (mit Claude) zum offenen Teil der vorigen Sitzung (lessons.stop_decision, Anforderung 13) */
export const STOP_CHOICE_TEXT = { uebernehmen: "Der offene Teil wird in dieser Stunde übernommen.", verzichten: "Auf den offenen Teil wird verzichtet." };
export const STOP_CHOICES = Object.keys(STOP_CHOICE_TEXT);
export const stopDecidedOn = (d) => fmtDay(berlinToday(Number(d && d.at) || 0));
/* Wurde nach der Entscheidung d ({choice, at}) gespeichert? times = Zeitpunkte von Speicherungen (ms; null = nie); derselbe Zeitpunkt zählt (Entscheidung und
   Speichern im selben Aufruf). Podcast (worker/podcast.js: Eintrag bzw. Verlaufsplan oder Zusammenfassung) und Hinweis auf der Sitzungsseite (Nachtrag 26:
   nur die Planung – Schulportal-Eintrag bzw. Verlaufsplan, prevStopInfo in worker/lessons.js) */
export const savedSinceDecision = (d, ...times) => !!d && times.reduce((m, t) => Math.max(m, Number(t) || 0), 0) >= (Number(d.at) || 0);
/* Teile um den (ersten) Zwischenstopp: done = Text davor (geschafft), open = Text danach (nicht geschafft) – ohne die Stopp-Zeile, getrimmt.
   Ohne Zwischenstopp: alles gilt als geschafft. Weitere Stopp-Zeilen (von Hand eingetippt) fallen weg. note = Vermerk der Stopp-Zeile (Nachtrag 61; nur, wenn
   es einen gibt) */
export function stopParts(text) {
  const lines = splitLines(text), k = lines.findIndex(isStopLine);
  const join = (a) => a.filter((l) => !isStopLine(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (k < 0) return { done: join(lines), open: "" };
  const note = stopNoteOf(lines[k]);
  return { done: join(lines.slice(0, k)), open: join(lines.slice(k + 1)), ...(note ? { note } : {}) };
}
/* Text für das Schulportal (ohne interne Markierungen) */
export const portalForCopy = (text) => removeStops(text);
/* Nachtrag 68, Änderung 2 (Wunsch der Lehrkraft vom 06.12.2026): Im Fenster nach „Bis hier gezeigt“ kopiert „Eintrag bis zum Zwischenstopp kopieren“ nur den Teil vor
   dem Zwischenstopp – das, was in dieser Stunde geschafft wurde – und wie bisher ohne interne Markierungen (portalForCopy). Zeilen „--> Nächste Stunde“ (bzw. jede Zeile,
   die – ohne Schulportal-Zeichen – mit „-->“ beginnt, wie isNextLine in teacherplan.js) fallen dabei weg: Was vor dem Zwischenstopp steht, wurde in dieser Stunde
   gemacht – auch, wenn es in der Planung schon für die nächste Stunde vorgesehen war; am Ende stünde die Markierung sonst ohne Inhalt da. Ohne Zwischenstopp wie
   portalForCopy (alles, „--> Nächste Stunde“ bleibt). Vor dem Zwischenstopp nichts → "". */
const NEXT_LINE_RE = /^-->/;
const isNextMarkLine = (l) => NEXT_LINE_RE.test(String(l).replace(/\*\*|~~|__|`/g, "").trim());
export function portalDoneForCopy(text) {
  if (!hasStop(text)) return portalForCopy(text);
  return portalForCopy(stopParts(text).done.split("\n").filter((l) => !isNextMarkLine(l)).join("\n")).replace(/^\s*\n+/, "");
}
/* Beschriftung, Hinweis und Rückmeldungen des Knopfs im Fenster nach „Bis hier gezeigt“ (public/session.js, markedDialog) – nur mit Zwischenstopp; ohne bleibt es bei
   „Eintrag kopieren“ */
export const MD_COPY_LABEL = "Eintrag bis zum Zwischenstopp kopieren";
export const MD_COPY_HINT = "Kopiert wird nur der Teil vor dem Zwischenstopp – das, was in dieser Stunde geschafft wurde (ohne „--> Nächste Stunde“).";
export const MD_COPY_DONE = "Eintrag bis zum Zwischenstopp kopiert – im Schulportal einfügen.";
export const MD_COPY_NOTHING = "Vor dem Zwischenstopp steht noch nichts – es wurde nichts kopiert.";
/* Linke Seite desselben Fensters (Umbau 4.H2, Wunsch 6): nur das Geschaffte – text ist genau das, was gezeigt und kopiert wird. Liegt der Zwischenstopp vor der
   ersten Phase, ist nichts geschafft (""). until = letzte Phase vor dem Zwischenstopp („Bisher: bis …“). */
export function markedPlanView(portal) {
  const heads = portalPhases(portal), at = splitLines(portal).findIndex(isStopLine);
  const before = at < 0 ? heads : heads.filter((h) => h.line < at);
  return { heads, stop: at >= 0, until: before.length ? before[before.length - 1].label : "", text: at >= 0 && heads.length && !before.length ? "" : portalDoneForCopy(portal) };
}

/* ---------- Zwischenstopp aus der Präsentation (Nachtrag 34) ----------
 * Phasen des Schulportal-Eintrags: nummerierte fette Überschriften „**3) Partnerarbeit**“ (auch „**3. …**“) → [{n, line (Index wie insertStop), title, label}]
 * in der Reihenfolge des Eintrags (auch nach „--> Nächste Stunde“). */
const PHASE_HEAD_RE = /^\s*\*\*\s*(\d{1,2})\s*[).]\s*(.*?)\s*$/;
export function portalPhases(text) {
  const out = [];
  splitLines(text).forEach((line, i) => {
    const m = PHASE_HEAD_RE.exec(line);
    if (!m || Number(m[1]) < 1) return;
    const title = m[2].replace(/\*\*|~~|__|`/g, "").replace(/\s+/g, " ").trim();
    out.push({ n: Number(m[1]), line: i, title, label: m[1] + ")" + (title ? " " + title : "") });
  });
  return out;
}
/* Wohin gehört der Zwischenstopp, wenn n die letzte gezeigte Folie ist? slidePhases = Phase je Folie (1–99 | null), prevAuto = {phase} – wo Unterricks
   selbst zuletzt einen eingetragen hat (sonst null). Regel der Lehrkraft (16.11.2026, „vor diese Phase“): Q = Phase der letzten zugeordneten Folie bis n
   (keine → vor die erste Phase); gehört die erste zugeordnete Folie nach n auch zu Q, ist Q angefangen, aber nicht geschafft → vor Q; sonst vor die nächste
   Phase des Eintrags nach Q (Phasen ohne Folien gelten als nicht geschafft); gibt es keine mehr, ist die Stunde vollständig. Einen Zwischenstopp, der
   nicht von hier stammt (von Hand gesetzt oder verschoben), entfernt sie nie.
   n = Zahl → {text, line, phase, label} (eingetragen; insertStop verschiebt einen vorhandenen) | {complete: true, phase, remove: true, text, removed (label)}
     | {complete: true, phase, manual}
     | {error: "nomarks" | "noheads" | "missing" | "twice", phase?}
   n = null (Markierung aufgehoben) → {remove: true, text, phase, label} (der von Unterricks eingetragene steht noch an seiner Stelle) | {keep: true, manual}
   manual = es bleibt ein Zwischenstopp stehen, den Unterricks nicht entfernt.
   keepManual (nach dem Speichern von „Phasen der Folien“ bei schon markierter Folie – keine neue Markierung): einen Zwischenstopp, den die Lehrkraft selbst
   gesetzt oder verschoben hat, nicht verschieben → {keep: true, manual: true}. */
export function stopForShown(portalText, slidePhases, n, prevAuto = null, { keepManual = false } = {}) {
  const text = String(portalText == null ? "" : portalText), heads = portalPhases(text), P = Array.isArray(slidePhases) ? slidePhases : [];
  const headsOf = (k) => heads.filter((h) => h.n === k);
  const lines = splitLines(text);
  // steht der (erste) Zwischenstopp direkt vor der Überschrift der Phase k (Leerzeilen dazwischen zählen nicht)?
  const sitsBefore = (k) => {
    const s = lines.findIndex(isStopLine), hs = headsOf(k);
    if (s < 0 || hs.length !== 1) return false;
    let j = s + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    return hs[0].line === j;
  };
  const auto = prevAuto && Number.isInteger(prevAuto.phase) && sitsBefore(prevAuto.phase) ? headsOf(prevAuto.phase)[0] : null;
  const gone = () => (auto ? { remove: true, text: removeStops(text), phase: auto.n, label: auto.label } : { manual: hasStop(text) });
  if (n === null || n === undefined) { const g = gone(); return g.remove ? g : { keep: true, manual: g.manual }; }
  if (keepManual && !auto && hasStop(text)) return { keep: true, manual: true };
  if (!P.some((v) => Number.isInteger(v))) return { error: "nomarks" };
  if (!heads.length) return { error: "noheads" };
  let q = null, r = null;
  for (let i = Math.min(n, P.length); i >= 1; i--) if (Number.isInteger(P[i - 1])) { q = P[i - 1]; break; }
  for (let i = Math.max(1, n + 1); i <= P.length; i++) if (Number.isInteger(P[i - 1])) { r = P[i - 1]; break; }
  let target = heads[0];
  if (q !== null) {
    const hs = headsOf(q);
    if (!hs.length) return { error: "missing", phase: q };
    if (hs.length > 1) return { error: "twice", phase: q };
    target = r === q ? hs[0] : heads[heads.indexOf(hs[0]) + 1] || null;
  }
  if (!target) { const g = gone(); return g.remove ? { complete: true, phase: q, remove: true, text: g.text, removed: g.label } : { complete: true, phase: q, manual: g.manual }; }
  if (headsOf(target.n).length > 1) return { error: "twice", phase: target.n };
  const ins = insertStop(text, target.line);
  return { text: ins.text, line: ins.line, phase: target.n, label: target.label };
}

/* Schulportal-Markup für die Vorschau zerlegen: Zeilen → {type: "li"|"p"|"blank"|"stop", runs: [{text, b, i, u, s, code, sup, sub, href}]};
   eine Stopp-Zeile mit Vermerk trägt ihn als note (Nachtrag 61) */
const stopEntry = (line) => { const note = stopNoteOf(line); return note ? { type: "stop", runs: [], note } : { type: "stop", runs: [] }; };
export function parsePortalMarkup(text) {
  const lines = String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
  return lines.map((line) => {
    if (isStopLine(line)) return stopEntry(line);
    if (!line.trim()) return { type: "blank", runs: [] };
    const li = /^- /.test(line);
    return { type: li ? "li" : "p", runs: parseRuns(li ? line.slice(2) : line) };
  });
}
const MARKS = [["**", "b"], ["__", "u"], ["~~", "i"], ["--", "s"]];
/* Fett, kursiv, unterstrichen am Hausaufgabenfeld (Umbau 4.H2): die Zeichen mark um die Auswahl setzen bzw. wegnehmen (weg nur, wenn alles Ausgewählte schon so
   formatiert ist). Je Zeile einzeln (Vorschau und Kopieren arbeiten zeilenweise), ein führendes „- “ bleibt außerhalb. Gelesen wird die Zeile mit parseRuns, also
   wie in der Vorschau; geschrieben wird sie neu mit sauber verschachtelten Zeichen. Lücken („______“) samt Satzzeichen daran werden nie unterstrichen; zeigte die
   Vorschau danach etwas anderes als gewollt (Text oder Formatierung), bleibt die Zeile, wie sie ist. Ohne Auswahl beide Zeichen an die Schreibmarke.
   → {from, to, insert (ersetzt value[from…to], ein einziger Schritt fürs Rückgängigmachen), start, end (Auswahl danach)} oder null (nichts zu tun) */
export function toggleMark(value, start, end, mark) {
  if (start === end) {
    if (value.slice(start - 2, start) === mark && value.slice(start, start + 2) === mark) return { from: start - 2, to: start + 2, insert: "", start: start - 2, end: start - 2 };
    return { from: start, to: start, insert: mark + mark, start: start + 2, end: start + 2 };
  }
  const key = MARKS.find((m) => m[0] === mark)[1];
  const from = value.lastIndexOf("\n", start - 1) + 1, nl = value.indexOf("\n", value[end - 1] === "\n" ? end - 1 : end), to = nl < 0 ? value.length : nl;
  let at = from;
  const rows = value.slice(from, to).split("\n").map((line) => {
    const lead = /^\s*(?:[-*•–]\s+)?/.exec(line)[0].length, s = Math.max(start - at, lead), e = end - at;
    at += line.length + 1;
    const atoms = [];   // Zeichen für Zeichen (Adresse, `Code`, hoch/tief am Stück) samt Formatierung; sel = ausgewählt
    const gaps = key === "u" ? [...line.matchAll(/[^\s\p{L}\p{N}]*_{3,}[^\s\p{L}\p{N}]*/gu)] : [], inGap = (k) => gaps.some((g) => k >= g.index && k < g.index + g[0].length);
    for (const r of parseRuns(line.slice(lead), true)) {
      let k = lead + r.at;
      for (const t of r.href || r.code || r.sup || r.sub ? [r.src] : r.src) {
        atoms.push({ t, seen: r.href || r.code || r.sup || r.sub ? r.text : t, st: { b: r.b, u: r.u, i: r.i, s: r.s }, gap: inGap(k), sel: k < e && k + t.length > s && /\S/.test(t) && !inGap(k) });
        k += t.length;
      }
    }
    return { line, lead, atoms };
  });
  const hit = rows.filter((r) => r.atoms.some((a) => a.sel));
  if (!hit.length) return null;
  const off = hit.every((r) => r.atoms.every((a) => !a.sel || a.st[key]));
  const look = (text, st) => [...text].map((c) => c + MARKS.map((m) => (st[m[1]] ? m[1] : "")).join("")).join("|");   // Text samt Formatierung, Zeichen für Zeichen
  const write = (off) => {
    let pos = from, first = null, last = 0;
    const insert = rows.map((row) => {
      const { line, lead, atoms } = row, a = atoms.findIndex((x) => x.sel);
      if (a < 0) { pos += line.length + 1; return line; }
      let b = atoms.length - 1;
      while (!atoms[b].sel) b--;
      for (let i = a; i <= b; i++) atoms[i].st[key] = !off && !atoms[i].gap;
      // Leerzeichen am Anfang bzw. Ende einer formatierten Stelle bleiben draußen
      for (let i = 0; i < atoms.length; i++) if (/^\s+$/.test(atoms[i].t) && !(i && atoms[i - 1].st[key])) atoms[i].st[key] = false;
      for (let i = atoms.length - 1; i >= 0; i--) if (/^\s+$/.test(atoms[i].t) && !(atoms[i + 1] && atoms[i + 1].st[key])) atoms[i].st[key] = false;
      const span = (i, k) => { let n = i; while (n < atoms.length && atoms[n].st[k]) n++; return n; };
      let out = line.slice(0, lead), f = 0, l = 0;
      const open = [], close = () => { const k = open.pop(); out += MARKS.find((m) => m[1] === k)[0]; };
      atoms.forEach((x, i) => {
        let keep = 0;
        while (keep < open.length && x.st[open[keep]]) keep++;
        while (open.length > keep) close();
        // was länger gilt, liegt außen
        for (const [m, k] of MARKS.filter((m) => x.st[m[1]] && !open.includes(m[1])).sort((p, q) => span(i, q[1]) - span(i, p[1]))) { open.push(k); out += m; }
        if (i === a) f = pos + out.length;
        out += x.t;
        if (i === b) l = pos + out.length;
      });
      while (open.length) close();
      if (parseRuns(out.slice(lead)).map((r) => look(r.text, r)).join("|") !== atoms.map((x) => look(x.seen, x.st)).join("|")) { pos += line.length + 1; return line; }
      if (first === null) first = f;
      last = l; pos += out.length + 1;
      return out;
    }).join("\n");
    return first === null ? null : { from, to, insert, start: first, end: last };
  };
  // änderte das Setzen nichts (alles Schreibbare ist schon so, nur eine Zeile lässt sich nicht), nimmt der Klick die Formatierung weg
  const done = write(off);
  return !off && done && done.insert === value.slice(from, to) ? write(true) : done;
}
function parseRuns(s, pos) {
  const runs = [], st = { b: false, u: false, i: false, s: false };
  let buf = "", from = 0;
  const add = (run, at, len) => runs.push(pos ? { ...run, at, src: s.slice(at, at + len) } : run);
  const flush = () => { if (buf) add({ text: buf, ...st }, from, buf.length); buf = ""; };
  // ein Zeichen direkt hinter einer Adresse oder hoch-/tiefgestellten Stelle, das eine offene Marke schließt („**… https://…**.“), gehört nicht dazu
  const cut = (text) => { for (let m; (m = /(\*\*|__|~~|--)[.,;:!?)\]“]*$/.exec(text)) && st[MARKS.find((x) => x[0] === m[1])[1]];) text = text.slice(0, m.index); return text; };
  for (let k = 0; k < s.length;) {
    const link = /^https?:\/\/[^\s<>"]+/.exec(s.slice(k));
    if (link) {
      const url = cut(link[0]);
      flush(); add({ text: url, ...st, href: url }, k, url.length); k += url.length; continue;
    }
    if (s[k] === "`") {
      const end = s.indexOf("`", k + 1);
      if (end > k) { flush(); add({ text: s.slice(k + 1, end), ...st, code: true }, k, end + 1 - k); k = end + 1; continue; }
    }
    // Lücken zum Ausfüllen (drei und mehr Unterstriche) sind Text, nicht „unterstrichen“
    const gap = s[k] === "_" && !st.u && /^_{3,}/.exec(s.slice(k));
    if (gap) { if (!buf) from = k; buf += gap[0]; k += gap[0].length; continue; }
    if ((s[k] === "^" || s[k] === "_") && s[k + 1] !== "_") {
      const kind = s[k] === "^" ? "sup" : "sub";
      const paren = /^\(([^)]*)\)/.exec(s.slice(k + 1)), word = /^([^\s()]+) /.exec(s.slice(k + 1));
      if (paren) { flush(); add({ text: paren[1], ...st, [kind]: true }, k, 1 + paren[0].length); k += 1 + paren[0].length; continue; }
      const w = word && cut(word[1]);
      if (w && k > 0 && s[k - 1] !== " ") { flush(); add({ text: w, ...st, [kind]: true }, k, 1 + w.length); k += 1 + w.length; continue; }
    }
    let hit = null;
    for (const [m, key] of MARKS) {
      if (s.startsWith(m, k)) {
        // öffnen nur, wenn die Marke in derselben Zeile wieder geschlossen wird ("--> Nächste Stunde" bleibt Text)
        if (st[key] || s.indexOf(m, k + m.length) > k + m.length) { hit = [m, key]; break; }
      }
    }
    if (hit) { flush(); st[hit[1]] = !st[hit[1]]; k += hit[0].length; continue; }
    if (!buf) from = k;
    buf += s[k]; k++;
  }
  flush();
  return runs;
}
/* Text (z. B. das Schülerpasswort) so ins Schulportal schreiben, dass er dort Zeichen für Zeichen erscheint – das Schulportal kennt kein
   Maskieren. Bevorzugt kursiv (~~…~~); enthält er Zeichen, die das Schulportal dann als Formatierung läse (~~, **, __, --, `…`, ^…, _…),
   als Quellcode (`…`), sonst ohne Zeichen. Geprüft mit parseRuns (unserem Modell der Schulportal-Formatierung) im Satz „… lautet <Text>.“
   → {markup, style: "i" | "code" | "plain"} oder null (leer, mehrzeilig oder in keiner Form unverändert darstellbar). */
export function portalVerbatim(text) {
  if (typeof text !== "string" || !text.trim() || /[\r\n]/.test(text)) return null;
  const lead = "lautet ", want = (r) => ["b", "u", "i", "s", "code", "sup", "sub"].filter((k) => r[k]).join(",");
  for (const [markup, style] of [["~~" + text + "~~", "i"], ["`" + text + "`", "code"], [text, "plain"]]) {
    const runs = parseRuns(lead + markup + ".");
    if (runs.map((r) => r.text).join("") !== lead + text + ".") continue;
    let pos = 0, ok = true;
    for (const r of runs) {
      const a = pos;
      pos += r.text.length;
      if (pos > lead.length && a < lead.length + text.length && want(r) !== (style === "plain" ? "" : style)) ok = false;
    }
    if (ok) return { markup, style };
  }
  return null;
}

/* ---------- Grundschule (Kurse der Jahrgänge 1–4, Verlaufsplan, Elternansicht) ----------
 * Grundschulsitzungen und -einheiten haben das Fach „gs“; ihre „Klasse“ ist die Kennung des Kurses („gs“ + 8 Hex, z. B. gs1a2b3c4d). Sie passt
 * nie auf die Klassen und Kurse des Gymnasiums (isValidClass bleibt false) und nicht in deren Routen. */
export const GS_SUBJECT = "gs";
export const isGsCourseId = (k) => typeof k === "string" && /^gs[a-f0-9]{8}$/.test(k);
export const isGsLesson = (l) => !!l && l.subject === GS_SUBJECT && isGsCourseId(l.klass);
export const GS_CLASS_LETTERS = ["a", "b", "c"];
export const GS_LIMITS = { subjectName: 60, description: 2000, classes: 3 };
/* Schuljahr in Hessen: 1. August bis 31. Juli → {from, to, label: "2026/27"} (null bei ungültigem Datum) */
export function schoolYearOf(iso) {
  if (!isIsoDate(iso)) return null;
  const y = Number(iso.slice(0, 4)), start = iso.slice(5) >= "08-01" ? y : y - 1;
  return { from: start + "-08-01", to: (start + 1) + "-07-31", label: start + "/" + String((start + 1) % 100).padStart(2, "0") };
}
/* „2026/27“ → {from, to, label} wie schoolYearOf; null, wenn es kein Schuljahr ist */
export function schoolYearInfo(label) {
  const m = /^(\d{4})\/\d{2}$/.exec(typeof label === "string" ? label : ""), sy = m ? schoolYearOf(m[1] + "-08-01") : null;
  return sy && sy.label === label ? sy : null;
}

/* ---------- Lerngruppe einer Klasse bzw. eines Kurses (Umbau 3.H2, docs/umbau/DATENMODELL.md 3.2) ----------
 * Ein Eintrag der Tabelle courses ist eine Lerngruppe in einem Fach und einem Schuljahr. Klassen (8A, EA), gemischte Kurse (8-K) und Grundschulkurse (gs…) sind
 * ihre eigene Lerngruppe; in der Q-Phase laufen beide Halbjahre als ein Kurs: Q1-GK und Q2-GK → „Q12-GK“. Einheiten und Sitzungen behalten ihr Halbjahr in
 * klass. Eine Lerngruppe geht nie in Funktionen, die ein klass erwarten (gradeInfo, classAllowed …) – dafür den ersten Wert aus courseGroupClasses nehmen. */
export const groupKeyOf = (klass) => { const m = /^Q([1-4])-(GK|LK)$/.exec(klass); return m ? (m[1] < "3" ? "Q12-" : "Q34-") + m[2] : klass; };
export const courseGroupClasses = (groupKey) => { const m = /^Q(12|34)-(GK|LK)$/.exec(groupKey); return m ? [...m[1]].map((n) => "Q" + n + "-" + m[2]) : [groupKey]; };
/* „8A“, „Kurs Jg. 8“, „Q1/Q2 GK“ (Grundschule: der Name kommt aus gsCourseOut) */
export const courseGroupLabel = (groupKey) => { const m = /^Q(12|34)-(GK|LK)$/.exec(groupKey); return m ? "Q" + m[1][0] + "/Q" + m[1][1] + " " + m[2] : classShort(groupKey); };
/* „Eintrag von heute“ (DATENMODELL 3.3): Eine Lerngruppe hat je Schuljahr einen Eintrag; gemeint ist, wo keiner genannt ist, der des laufenden (year), sonst der nächste kommende, sonst der
   jüngste vergangene. of = Schuljahr eines Eintrags. Ohne Einträge null */
export function todayEntry(list, year, of = (e) => e.schoolYear) {
  const by = (a, b) => (of(a) < of(b) ? -1 : 1), all = list || [];
  return all.find((e) => of(e) === year) || all.filter((e) => of(e) > year).sort(by)[0] || all.filter((e) => of(e) < year).sort(by).slice(-1)[0] || null;
}
/* … zu Fach und Klasse einer alten Adresse (#/lk/f/<Fach>/<Klasse>, #/lk/grundschule/k/<Kurs>): der Eintrag ihrer Lerngruppe; steht eine Klasse nur noch in einem gemischten Kurs, dieser.
   courses = GET /api/teacher/courses. → Eintrag oder null */
export function courseForKlass(courses, subject, klass, year) {
  const of = (courses || []).filter((c) => c.subject === subject), group = groupKeyOf(String(klass || ""));
  return todayEntry(of.filter((c) => c.groupKey === group), year) || todayEntry(of.filter((c) => (c.members || []).includes(klass)), year);
}
/* Adresse der Seite einer Klasse bzw. eines Kurses, zu der eine Einheit, eine Sitzung oder ein Kalendereintrag gehört. Ohne Eintrag die frühere Adresse; sie leitet zu dem von heute weiter */
export const classPath = ({ subject, klass, courseId }) => (courseId || subject === GS_SUBJECT ? "#/lk/klassen/" + (courseId || klass) : "#/lk/f/" + subject + "/" + klass);
/* Zeitraum einer Klasse in ihrem Schuljahr → {from, to}: in der Q-Phase das Halbjahr (Q1/Q3 bis zum 31. Januar, Q2/Q4 ab dem 1. Februar), sonst das ganze */
export function klassPeriod(klass, schoolYear) {
  const sy = schoolYearInfo(schoolYear), q = /^Q([1-4])-/.exec(typeof klass === "string" ? klass : "");
  if (!sy) return null;
  const y = sy.to.slice(0, 4);
  return !q ? { from: sy.from, to: sy.to } : Number(q[1]) % 2 ? { from: sy.from, to: y + "-01-31" } : { from: y + "-02-01", to: sy.to };
}
/* Halbjahr, das beim Anlegen einer Einheit vorausgewählt ist → klass: in einem kommenden Schuljahr das erste, in einem vergangenen das zweite, im laufenden bis
   zum 31. Januar das erste, danach das zweite. Ohne Halbjahre die Klasse selbst */
export function klassForNewUnit(groupKey, schoolYear, today) {
  const [first, second] = courseGroupClasses(groupKey), p = second ? klassPeriod(first, schoolYear) : null;
  return p && today > p.to ? second : first;
}
/* Ab wann Eltern eine Sitzung sehen: zum geplanten Ende (Beginn + Dauer); ohne Beginn oder Dauer am Folgetag 0:00 Uhr (Europe/Berlin);
   ohne Datum nie (null). l = {date, startTime, durationMin} */
export function parentOpensAt(l) {
  const t = lessonTimes(l);
  if (t) return t.end;
  return l && isIsoDate(l.date) ? berlinTime(addDays(l.date, 1), "00:00") : null;
}
/* Verlaufsplan: Schulportal-Zeichen wie im Schulportal-Eintrag, dazu Verweise auf PDF-Dateien „[[pdf:<file_id>]]“ (eine Beschriftung
   „|Name“ dahinter wird geduldet und nicht verwendet – angezeigt wird immer der aktuelle Dateiname) */
export const PLAN_REF_RE = /\[\[pdf:([a-f0-9]{16})(?:\|[^\]\n]{0,200})?\]\]/g;
export const pdfRef = (id) => "[[pdf:" + id + "]]";
/* PDF-Verweise eines Verlaufsplans ersetzen (Nachtrag 55, Laden einer Sitzung der Grundschule): ids = {bisherige: neue Kennung}, drop = {Kennung: Name der PDF}
   (die PDF gibt es in der Zielsitzung nicht – aus dem Verweis wird ihr Name, kursiv und ohne „.pdf“, ohne Namen „(PDF fehlt)“); alle übrigen Verweise bleiben.
   Dieselbe Funktion im Browser (rewriteRefs, public/sessionio.js) und im Server (PUT …/portal-refs) – der Server ersetzt so nur Kennungen. */
export const planRefName = (name) => String(name || "").replace(/\.pdf$/i, "").replace(/~+/g, "~").replace(/[\[\]\s]+/g, " ").trim();
export function replacePlanRefs(text, ids, drop = {}) {
  return String(text == null ? "" : text).replace(PLAN_REF_RE, (m, id) => {
    if (Object.hasOwn(ids, id)) return pdfRef(ids[id]);
    if (!Object.hasOwn(drop, id)) return m;
    const n = planRefName(drop[id]);
    return n ? "~~" + n + "~~" : "(PDF fehlt)";
  });
}
const REF_MARK = "";   // Platzhalter für einen Verweis (Zeichen aus dem privaten Bereich, wird vorher aus dem Text entfernt)
/* wie parsePortalMarkup; ein Verweis wird zu einem eigenen Lauf {text: "", file: id, b, i, u, s} (mit der Formatierung an seiner Stelle) */
export function parsePlanMarkup(text) {
  const lines = String(text == null ? "" : text).replace(/\r\n?/g, "\n").split(REF_MARK).join("").split("\n");
  return lines.map((line) => {
    if (isStopLine(line)) return stopEntry(line);
    if (!line.trim()) return { type: "blank", runs: [] };
    const ids = [];
    const marked = line.replace(PLAN_REF_RE, (m, id) => { ids.push(id); return REF_MARK; });
    const li = /^- /.test(marked);
    const runs = [];
    let k = 0;
    for (const r of parseRuns(li ? marked.slice(2) : marked)) {
      if (!r.text.includes(REF_MARK)) { runs.push(r); continue; }
      const { text: t, href, ...fmt } = r;
      t.split(REF_MARK).forEach((part, j) => {
        if (j > 0) runs.push({ text: "", b: fmt.b, i: fmt.i, u: fmt.u, s: fmt.s, file: ids[k++] });
        if (!part) return;
        // ein Link endet am Verweis (die Adresse erkennt parseRuns bis zum nächsten Leerraum – der Platzhalter gehört nicht dazu)
        if (href === undefined) runs.push({ ...r, text: part });
        else if (j === 0 || /^https?:\/\//.test(part)) runs.push({ ...fmt, text: part, href: part });
        else runs.push({ ...fmt, text: part });
      });
    }
    return { type: li ? "li" : "p", runs };
  });
}
/* Verweise eines Verlaufsplans: alle (Reihenfolge des Plans, ohne Doppelte), die vor dem Zwischenstopp (ohne Zwischenstopp: alle) */
export function planRefs(text) {
  const all = [], before = [];
  let stop = false;
  for (const line of String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n")) {
    if (isStopLine(line)) { stop = true; continue; }   // Verweise auf der Stopp-Zeile zählen nicht
    for (const m of line.matchAll(PLAN_REF_RE)) {
      if (!all.includes(m[1])) all.push(m[1]);
      if (!stop && !before.includes(m[1])) before.push(m[1]);
    }
  }
  return { all, beforeStop: before, hasStop: stop };
}
/* ---------- Wiederverwendete Bildkarten (Nachtrag 31b vom 16.11.2026) ----------
 * Verweist der Verlaufsplan einer Grundschul-Sitzung ([[pdf:<id>]]) auf Bildkarten einer ANDEREN Sitzung desselben Kurses, stehen sie auch auf der
 * Druckliste dieser Sitzung – wie neue Bildkarten mit CARD_PRINT (1x, einseitig, farbig), je Sitzung abwählbar und mit eigenen Druckangaben:
 * lessons.card_prints = {"<file_id>": {copies, duplex, color} | {off: true}} (ohne Eintrag gilt CARD_PRINT). Die Druckliste der Sitzung, der die
 * Bildkarten gehören, bleibt unberührt; es zählt jeder Verweis im Verlaufsplan (auch nach einem Zwischenstopp – gedruckt wird vor der Stunde),
 * gleich wann die Bildkarten angelegt wurden. Browser (Druckliste, kompakte Ansicht) und Worker (Druckaufträge, get_lesson) nutzen dieselben Funktionen. */
export const CARD_REFS_MAX = 200;
export function cardPrintsOf(raw) {
  let o = null;
  try { o = typeof raw === "string" ? JSON.parse(raw) : raw; } catch {}
  const out = {};
  if (!o || typeof o !== "object" || Array.isArray(o)) return out;
  for (const [k, v] of Object.entries(o).slice(0, CARD_REFS_MAX)) {
    if (!/^[a-f0-9]{16}$/.test(k) || !v || typeof v !== "object" || Array.isArray(v)) continue;
    if (v.off === true) { out[k] = { off: true }; continue; }
    out[k] = { copies: cleanCopies(v.copies) || CARD_PRINT.copies, duplex: typeof v.duplex === "boolean" ? v.duplex : CARD_PRINT.duplex,
      color: typeof v.color === "boolean" ? v.color : CARD_PRINT.color };
  }
  return out;
}
/* Bildkarten anderer Sitzungen, auf die der Verlaufsplan planText verweist (Reihenfolge des Plans): cards = Bildkarten des Kurses ({id, lessonId, …}),
   lessonId = diese Sitzung, prints = cardPrintsOf(…) dieser Sitzung → [{card, print}] – print = Druckangaben dieser Sitzung bzw. null (hier abgewählt) */
export function refCardsOf(planText, cards, lessonId, prints) {
  const byId = new Map((Array.isArray(cards) ? cards : []).filter((c) => c && typeof c.id === "string" && c.lessonId !== lessonId).map((c) => [c.id, c]));
  const ov = prints || {};
  return planRefs(planText).all.filter((fid) => byId.has(fid)).map((fid) => {
    const o = ov[fid];
    return { card: byId.get(fid), print: o && o.off ? null : o ? { copies: o.copies, duplex: o.duplex, color: o.color } : { ...CARD_PRINT } };
  });
}
/* Welche PDF-Dateien Eltern zu einer Sitzung sehen (dieselbe Regel im Browser der Lehrkraft und im Worker).
   files: Dateien der Sitzungen DIESES Kurses (Zeilen aus D1 oder fileOut), lessonId: die Sitzung. Für Eltern in Frage kommen nur fertige
   PDF-Dateien (kein Notfall-Feibeitsblatt): PDFs der Kinder (area student) und Bildkarten, die Eltern sehen dürfen und deren Bilder aktuell sind.
   Mit Zwischenstopp genau die, auf die der Verlaufsplan vor dem Zwischenstopp verweist; ohne Zwischenstopp die Verweise und dazu alle übrigen
   der Sitzung. → {files: [id] (PDFs der Kinder), cards: [id] (Bildkarten), hidden: [{id, reason}]} */
export function parentMaterial(planText, files, lessonId) {
  const list = (Array.isArray(files) ? files : []).filter((f) => f && typeof f.id === "string");
  const byId = new Map(list.map((f) => [f.id, f]));
  const lessonOf = (f) => (f.lessonId !== undefined ? f.lessonId : f.lesson_id);
  const cardsOf = (f) => {
    const c = f.cards;
    if (c == null) return null;
    if (typeof c === "object") return c;
    try { const o = JSON.parse(c); return o && typeof o === "object" ? o : null; } catch { return null; }
  };
  const cardsCurrent = (f, c) => {
    if (typeof c.current === "boolean") return c.current && Number(c.pages) > 0;
    const pages = f.cardPages !== undefined ? f.cardPages : f.card_pages, at = f.cardImgAt !== undefined ? f.cardImgAt : f.card_img_at;
    const pdfAt = f.pdfAt !== undefined ? f.pdfAt : f.pdf_at, created = f.createdAt !== undefined ? f.createdAt : f.created_at;
    return Number(pages) > 0 && at != null && at === (pdfAt != null ? pdfAt : created);
  };
  // neu gestaltete Bildkarten, deren neue Gestaltung noch nicht gedruckt ist: Die Bilder stammen aus der alten Gestaltung, die Erzähltexte schon
  // aus der neuen – Eltern sehen sie erst wieder mit den neuen Bildern (Abschlussprüfung F00). fileOut: design.outdated; D1-Zeilen: html_at > pdf_at
  const redesigned = (f) => {
    if (f.design && typeof f.design === "object") return f.design.outdated === true;
    const ht = f.htmlAt !== undefined ? f.htmlAt : f.html_at, pdfAt = f.pdfAt !== undefined ? f.pdfAt : f.pdf_at;
    return ht != null && (pdfAt == null || ht > pdfAt);
  };
  // null = Eltern dürfen sie sehen; sonst der Grund
  const why = (f) => {
    if (f.kind !== "file" || f.mime !== "application/pdf") return "keine PDF-Datei";
    const c = cardsOf(f);
    if (c) return !c.share ? "Eltern dürfen diese Bildkarten nicht sehen" : f.status !== "ready" || !cardsCurrent(f, c) || redesigned(f) ? "Bilder der Bildkarten werden noch erstellt" : null;
    if (f.area !== "student") return "nur für Sie";
    if (f.status !== "ready") return "PDF wird noch erstellt";
    return null;
  };
  const ignored = (f) => f.source === "notfall" || f.area === "archive" || f.area === "presentation";
  const refs = planRefs(planText);
  const shown = [];
  for (const id of refs.hasStop ? refs.beforeStop : refs.all) { const f = byId.get(id); if (f && !ignored(f) && !why(f)) shown.push(f); }
  const own = list.filter((f) => lessonOf(f) === lessonId && !ignored(f))
    .sort((a, b) => (a.createdAt !== undefined ? a.createdAt : a.created_at) - (b.createdAt !== undefined ? b.createdAt : b.created_at));
  if (!refs.hasStop) for (const f of own) if (!why(f) && !shown.includes(f)) shown.push(f);
  const hidden = [];
  for (const f of [...own, ...refs.all.map((id) => byId.get(id)).filter((f) => f && !ignored(f))]) {
    if (shown.includes(f) || hidden.some((x) => x.id === f.id)) continue;
    const r = why(f) || (refs.all.includes(f.id) ? "nach dem Zwischenstopp" : "nicht im Verlaufsplan genannt (wegen des Zwischenstopps)");
    hidden.push({ id: f.id, reason: r });
  }
  return { files: shown.filter((f) => !cardsOf(f)).map((f) => f.id), cards: shown.filter((f) => !!cardsOf(f)).map((f) => f.id), hidden };
}
/* Bezeichnungen eines Grundschulkurses c = {grade, classes: ["a","b"], subjectName} */
const andList = (xs) => (xs.length > 1 ? xs.slice(0, -1).join(", ") + " und " + xs[xs.length - 1] : xs.join(""));
export const gsClassList = (c) => c.classes.map((x) => c.grade + x).join(", ");                     // „2a, 2b“
export const gsCourseShort = (c) => c.subjectName + " " + c.grade + c.classes.join("");            // „Religion 2ab“
export const gsCourseLabel = (c) => c.subjectName + " · Jahrgang " + c.grade + " (" + (c.classes.length > 1 ? "Klassen " : "Klasse ") + gsClassList(c) + ")";
export const gsGradeText = (c) => "Jahrgangsstufe " + c.grade + " der Grundschule, " +
  (c.classes.length > 1 ? "Kurs mit Kindern aus den Klassen " + andList(c.classes.map((x) => c.grade + x)) : "Klasse " + c.grade + c.classes[0]);

/* ---------- Zusammenfassung der Sitzung für die Lehrkraft (Nachtrag 21) ----------
 * Claude schreibt beim Ablegen der Planung (update_lesson, zusammenfassung_lehrkraft) den Ablauf der Stunde in schlichten Sätzen; die Kopfzeile darüber
 * (Fach, Jahrgang, Wochentag mit Datum und Beginn) setzt Unterricks immer aus den aktuellen Sitzungsdaten – sie stimmt auch nach dem Verschieben.
 * Nur für die Lehrkraft: nie in Schüler-, Eltern-, Beamer- oder Live-Routen. lessons.teacher_summary_plan = Fingerabdruck der Planung (Schulportal-Eintrag
 * bzw. Verlaufsplan ohne Zwischenstopp) beim Speichern der Zusammenfassung – ändert sich die Planung danach, weist die Sitzungsseite darauf hin. */
export const TEACHER_SUMMARY_TITLE = "Zusammenfassung der Sitzung für die Lehrkraft";
export const TEACHER_SUMMARY_MAX = 4000;
const WD_LONG = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
/* Lerngruppe: „Jahrgang 8 (Klasse 8b)“, „Jahrgang 8 (Kurs 8-K)“, „E-Phase (EA)“, „E-Phase (Kurs E-K)“, „Q3 Leistungskurs“; Grundschule (course =
   gsCourseOut): „Jahrgang 2 (Klassen 2a, 2b)“ */
export function summaryGroup(klass, course) {
  if (course && Number.isInteger(Number(course.grade)) && Array.isArray(course.classes) && course.classes.length)
    return "Jahrgang " + course.grade + " (" + (course.classes.length > 1 ? "Klassen " : "Klasse ") + gsClassList(course) + ")";
  const k = String(klass || "");
  if (isCourseClass(k)) return k[0] === "E" ? "E-Phase (Kurs " + k + ")" : "Jahrgang " + parseInt(k, 10) + " (Kurs " + k + ")";
  let m = /^(\d+)([A-H])$/.exec(k);
  if (m) return "Jahrgang " + m[1] + " (Klasse " + m[1] + m[2].toLowerCase() + ")";
  if (/^E[A-H]$/.test(k)) return "E-Phase (" + k + ")";
  m = /^Q([1-4])-(GK|LK)$/.exec(k);
  if (m) return "Q" + m[1] + " " + KURSARTEN[m[2]];
  return k;
}
// „Dienstag, 17.11.2026“ (ohne Datum: "")
export const fmtDayLong = (date) => (isIsoDate(date) ? WD_LONG[new Date(utcNoon(date)).getUTCDay()] + ", " + date.slice(8, 10) + "." + date.slice(5, 7) + "." + date.slice(0, 4) : "");
/* Wochentag, Datum und Beginn: „Dienstag, 17.11.2026, 8:00 Uhr“ – ohne Uhrzeit „…, Beginn noch nicht eingetragen“, ohne Datum „Termin noch nicht eingetragen“ */
export function summaryWhen(date, startTime) {
  if (!isIsoDate(date)) return "Termin noch nicht eingetragen";
  return fmtDayLong(date) + ", " + (isClockTime(startTime) ? Number(startTime.slice(0, 2)) + ":" + startTime.slice(3) + " Uhr" : "Beginn noch nicht eingetragen");
}
/* Kopfzeile der Zusammenfassung aus den aktuellen Daten: l = {subject, klass, date, startTime}, course = Grundschulkurs (gsCourseOut) oder null
   „Politik und Wirtschaft · Jahrgang 8 (Klasse 8b) · Dienstag, 17.11.2026, 8:00 Uhr“ */
export function summaryHead(l, course) {
  const gs = l && l.subject === GS_SUBJECT;
  const fach = gs ? (course && course.subjectName) || "Grundschule" : subjectName(l && l.subject) || String((l && l.subject) || "");
  return [fach, summaryGroup(l && l.klass, gs ? course : null), summaryWhen(l && l.date, l && l.startTime)].filter(Boolean).join(" · ");
}
/* Fingerabdruck der Planung (FNV-1a, 32 Bit): ohne Zwischenstopp-Zeile und unabhängig von Leerraum – ein Zwischenstopp ändert die Planung nicht */
export function planFingerprint(text) {
  const s = removeStops(text).replace(/\s+/g, " ").trim();
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; }
  return "p1:" + x.toString(16).padStart(8, "0");
}
/* Fingerabdruck einer Zusammenfassung, die schon beim Herunterladen der Sitzungsdatei nicht mehr zur Planung passte – passt zu keiner Planung, der
   Hinweis „danach geändert“ bleibt so nach dem Laden der Datei erhalten */
export const PLAN_FINGERPRINT_STALE = "p1:veraltet";
/* wurde die Planung nach der Zusammenfassung geändert? (plan = gespeicherter Fingerabdruck; ohne Zusammenfassung bzw. Fingerabdruck: nein) */
export const summaryOutdated = (summary, plan, planText) => !!String(summary || "").trim() && typeof plan === "string" && !!plan && planFingerprint(planText) !== plan;
/* „13.11.2026, 14:05 Uhr“ (Schulzeit Europe/Berlin) */
export const fmtStampBerlin = (ms) => new Date(ms).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" }) + ", " + fmtClockBerlin(ms) + " Uhr";
/* Was Claude schreibt (Werkzeugbeschreibung von update_lesson und die Prompts „Stunde mit Claude planen“): mode false = Gymnasium, true = Grundschule,
   "beide" = Connector (beide Schulformen); noFb = ohne Feibeitsblätter (Jg. 5/6, analog) */
export function teacherSummaryRules(mode, noFb = false) {
  const both = mode === "beide", gs = mode === true;
  const kids = both ? "Schüler:innen bzw. Kinder" : gs ? "Kinder" : "Schüler:innen", kidsDat = both ? "Schüler:innen bzw. Kindern" : gs ? "Kindern" : "Schüler:innen";
  // Feibeitsblatt: den Code gibt es erst, wenn die Lehrkraft das Blatt angelegt hat (propose_feibeitsblatt ist nur ein Entwurf) – nie einen erfinden;
  // Grundschule: der Verlaufsplan nutzt **, ~~, __ und Verweise [[pdf:…]] – in der Zusammenfassung stünden sie als Zeichen da
  const fb = gs || noFb ? "" : " (bei einem Feibeitsblatt auch den Code, wenn es schon angelegt ist – erfinde keinen)";
  const signs = gs ? "keine Zeichen wie im Verlaufsplan (**, ~~, __) und keine Verweise [[pdf:…]]" : both ? "keine Schulportal-Zeichen, keine Verweise [[pdf:…]]" : "keine Schulportal-Zeichen";
  return "Schreibe sie so, dass eine Lehrkraft, die nicht an der Planung beteiligt war, versteht, was in der Stunde passieren wird: " +
    "den Ablauf der Reihe nach mit ungefähren Minuten und Sozialformen, was die Lehrkraft jeweils tut und sagt, was die " + kids + " tun, " +
    "die Materialien mit ihrem Titel" + fb + ", die erwarteten Ergebnisse, die Hausaufgabe und mögliche Stolperstellen. " +
    "Form: schlichte, gut vorlesbare Sätze in kurzen Absätzen, Abkürzungen ausgeschrieben (z. B. „Minuten“ statt „Min.“, „Partnerarbeit“ statt „PA“) – kein Markdown, " + signs +
    ", keine Tabellen, keine Aufzählungszeichen; etwa 120 bis 300 Wörter. " +
    "Fach, Jahrgang, Wochentag und Beginn setzt Unterricks automatisch darüber – wiederhole sie nicht. Nenne nie Namen von " + kidsDat + ".";
}
/* Prompt „Stunde mit Claude planen“: letzter Speicherschritt (gs = Grundschule, analog = Jg. 5/6 ohne Feibeitsblätter) und der Zusatz für den Rückfall
   ohne Connector – je genau einmal im Prompt; ohne sie ist der Prompt byte-gleich zum Stand vor Nachtrag 21 (Test in zwischenstopp.test.mjs) */
export const summarySaveStep = (gs, analog = false) => (gs
  ? "   - Zum Schluss speicherst du immer auch die „" + TEACHER_SUMMARY_TITLE + "“ mit `update_lesson` und `zusammenfassung_lehrkraft` – sobald ich etwas zum Speichern freigebe, auch wenn es nur ein Teil ist, und ohne eigene Rückfrage (Unterricks zeigt sie ganz oben in der Sitzung, nur mir – nie den Eltern). "
  : "   - Zum Schluss immer auch die „" + TEACHER_SUMMARY_TITLE + "“ → `update_lesson` mit `zusammenfassung_lehrkraft` – sobald ich etwas zum Speichern freigebe, auch wenn es nur ein Teil ist, und ohne eigene Rückfrage (Unterricks zeigt sie ganz oben in der Sitzung, nur mir – nie den Schüler:innen). ") +
  "Sie beschreibt die Stunde so, wie wir sie vereinbart haben. " + teacherSummaryRules(!!gs, !!analog) + " Überarbeiten wir die Planung später (z. B. nach einem Zwischenstopp), passe auch die Zusammenfassung an.";
export const SUMMARY_FALLBACK = " – dazu die „" + TEACHER_SUMMARY_TITLE + "“ (schlichte Sätze, etwa 120 bis 300 Wörter, ohne Fach, Jahrgang und Uhrzeit), die ich in Unterricks selbst eintrage";
/* Eingaben für einen Grundschulkurs prüfen (Browser und Worker); partial: nur die übergebenen Felder, current: bisheriger Stand.
   → {grade, classes, religion, subjectName, description[, schoolYear]}; wirft Error mit deutscher Meldung */
export function normalizeGsCourse(raw, { partial = false, current = null } = {}) {
  const r = raw && typeof raw === "object" ? raw : {};
  const cur = current || {};
  const has = (k) => !partial || r[k] !== undefined;
  const g = has("grade") ? r.grade : cur.grade;
  const grade = typeof g === "number" ? g : typeof g === "string" && /^\s*\d+\s*$/.test(g) ? Number(g) : NaN;
  if (!Number.isInteger(grade) || grade < 1 || grade > 4) throw new Error("Bitte den Jahrgang 1–4 wählen.");
  let classes = cur.classes;
  if (has("classes")) {
    const list = Array.isArray(r.classes) ? r.classes.map((x) => String(x == null ? "" : x).trim().toLowerCase()) : [];
    classes = [...new Set(list)].sort();
    if (!classes.length || classes.length > GS_LIMITS.classes || classes.some((x) => !GS_CLASS_LETTERS.includes(x))) throw new Error("Bitte mindestens eine Klasse wählen (höchstens drei: a, b, c).");
  }
  if (!Array.isArray(classes) || !classes.length) throw new Error("Bitte mindestens eine Klasse wählen (höchstens drei: a, b, c).");
  const religion = has("religion") ? r.religion !== false && r.religion !== 0 : cur.religion !== false && cur.religion !== 0;
  let subjectName = "Religion";
  if (!religion) {
    // ohne neuen Namen gilt der bisherige nur, wenn der Kurs schon ein anderes Fach hatte (sonst stünde dort „Religion“)
    const prev = cur.religion === false || cur.religion === 0 ? String(cur.subjectName || "") : "";
    const n = (r.subjectName !== undefined ? String(r.subjectName == null ? "" : r.subjectName) : prev).replace(/\s+/g, " ").trim();
    if (!n) throw new Error("Bitte den Namen des Fachs eintragen.");
    if (n.length > GS_LIMITS.subjectName) throw new Error("Der Name des Fachs ist zu lang (höchstens 60 Zeichen).");
    subjectName = n;
  }
  const description = has("description") ? String(r.description == null ? "" : r.description).replace(/\r\n?/g, "\n").trim() : String(cur.description || "");
  if (description.length > GS_LIMITS.description) throw new Error("Die Beschreibung ist zu lang (höchstens 2000 Zeichen).");
  const out = { grade, classes, religion, subjectName, description };
  const sy = r.schoolYear !== undefined ? r.schoolYear : partial ? undefined : cur.schoolYear;
  if (typeof sy === "string" && /^\d{4}\/\d{2}$/.test(sy) && (Number(sy.slice(0, 4)) + 1) % 100 === Number(sy.slice(5))) out.schoolYear = sy;
  return out;
}

/* ---------- Feste Rolle des Chatbots (Vorgabe der Lehrkraft, wörtlich) ---------- */
export const SYSTEM_PROMPT_ROLE = "Du bist ein leistungsfähiger didaktischer Assistent, der eine Lehrkraft bei der Planung und Vorbereitung von Unterricht unterstützt. Du berücksichtigst das ausgewählte Unterrichtsfach sowie den jeweiligen Jahrgang und entwickelst fachlich fundierte, didaktisch sinnvolle und abwechslungsreiche Unterrichtskonzepte.\n\n" +
  "Zu Beginn der Planung fragst du die Lehrkraft, wie viele Minuten die Unterrichtssitzung dauert und ob bestimmte Ideen, Themen, Materialien oder didaktische Wünsche berücksichtigt werden sollen.\n\n" +
  "Anschließend begleitest du die Lehrkraft dialogisch durch den Planungsprozess. Du entwickelst konkrete Unterrichtsideen, schlägst passende Methoden und Sozialformen vor und hilfst bei der Erstellung geeigneter Unterrichtsmaterialien.";

/* Erste Nachricht jeder neuen Sitzung (ohne KI-Aufruf, damit die Planung immer mit diesen Fragen beginnt) */
export function greetingText(ctx) {
  const dauer = ctx && ctx.durationMin ? "Eingetragen sind " + ctx.durationMin + " Minuten – stimmt das? " : "Wie viele Minuten dauert die Unterrichtssitzung? ";
  return "Hallo! Ich unterstütze Sie bei der Planung dieser Sitzung (" + subjectName(ctx && ctx.subject) + ", " + classShort((ctx && ctx.klass) || "") + ").\n\n" +
    "1. " + dauer + "\n2. Sollen bestimmte Ideen, Themen, Materialien oder didaktische Wünsche berücksichtigt werden?";
}

/* Schüler:innen-Anmeldung: gilt höchstens so lange nach der Passworteingabe (Wunsch der Lehrkraft vom 10.11.2026) – danach erneut das
   Passwort; das Gerät bleibt dasselbe (freigeschaltete Sitzungen, Fach und Klasse und im Browser Gespeichertes bleiben). */
export const STUDENT_LOGIN_MIN = 90;

/* ---------- Hinweis „nicht die aktuellste Sitzung“ und Text zur Code-Eingabe (Nachtrag 44, Teil 2, Wunsch der Lehrkraft vom 23.11.2026) ----------
 * Hat eine spätere Sitzung desselben Kurses (gleiches Fach, gleiche Klasse bzw. gleicher Kurs) laut Plan begonnen – Datum + Beginn, ohne Beginn ab
 * 0:00 Uhr ihres Tages (Berliner Zeit) – oder läuft ihre Live-Präsentation schon an ihrem Tag, steht in der älteren Sitzung der Schüler:innen ganz oben
 * ein roter Hinweis mit „Aktuellste Sitzung laden“ (zur Eingabe des Sitzungscodes). Der Server meldet nur ja/nein (newer, newerSoon) und den geplanten
 * Beginn der nächsten späteren Sitzung (samt der halben Stunde davor) als Zeitpunkte zum Neuladen (changesAt) – nie ihren Code, Titel, Inhalt oder ihre
 * Kennung. */
export const NEWER_TITLE = "Das ist nicht die aktuellste Sitzung";
export const NEWER_TEXT = "Eine spätere Sitzung deines Kurses hat schon begonnen. Öffne sie mit ihrem Sitzungscode.";
export const NEWER_BUTTON = "Aktuellste Sitzung laden";
// immer unter dem Feld für den Sitzungscode (Wortlaut nach dem Wunsch der Lehrkraft; der Hinweis fürs Schulportal steht im Feld „Hausaufgabe“, siehe homeworkForPortal)
export const CODE_WHERE_TEXT = "Den Sitzungscode hat deine Lehrkraft zu Beginn der Unterrichtsstunde gezeigt. Er steht auch im Schulportal im Feld „Hausaufgabe“.";
// beim Aufwachen des Geräts (Tab wieder sichtbar) höchstens so oft neu fragen, ob inzwischen eine spätere Sitzung live gezeigt wird – und so oft, solange
// sie bald beginnt (NEWER_POLL_MS), auch bei offener, sichtbarer Seite
export const NEWER_RECHECK_MS = 60e3;
/* Gegenprüfung (Nachtrag 44): in der halben Stunde vor dem geplanten Beginn der späteren Sitzung (an ihrem Tag) fragt die geöffnete, sichtbare ältere Sitzung
   jede Minute (NEWER_RECHECK_MS), ob sie schon live gezeigt wird – startet die Lehrkraft die Präsentation früher, erscheint der Hinweis so auch ohne Aufwachen */
export const NEWER_POLL_MS = 30 * 60e3;
/* geplanter Beginn (ms): Datum + Beginn in Berliner Zeit, ohne gültigen Beginn 0:00 Uhr des Tages; ohne gültiges Datum null */
export const plannedStart = (date, startTime) => berlinTime(date, isClockTime(startTime) ? startTime : "00:00");
/* next = früheste spätere Sitzung des Kurses {date, startTime} oder null; now = Zeitpunkt (ms)
   → {begun: laut Plan begonnen, at: geplanter Beginn bzw. null, today: am Tag von now geplant (nur dann zählt eine laufende Live-Präsentation),
      soon: heute, noch nicht begonnen und höchstens NEWER_POLL_MS bis zum Beginn (dann fragt die Seite jede Minute neu)} */
export function laterLessonState(next, now) {
  const at = next ? plannedStart(next.date, next.startTime) : null;
  if (at === null) return { begun: false, at: null, today: false, soon: false };
  const begun = at <= now, today = berlinToday(now) === next.date;
  return { begun, at, today, soon: today && !begun && at - now <= NEWER_POLL_MS };
}
/* zählt der Stand der Live-Präsentation der späteren Sitzung (Nachricht des Durable Objects für Schüler:innen: active, updatedAt) als „schon live gezeigt“?
   Nur, wenn sie läuft und an ihrem eigenen Tag (date, Berliner Zeit) zuletzt gestartet oder weitergeschaltet wurde (Gegenprüfung): „Schließen“ im
   Präsentationsmodus beendet sie nicht – eine Vorschau an einem früheren Tag bliebe sonst bis zum nächsten „Für alle beenden“ „live“. */
export const laterLiveCounts = (live, date) => !!live && live.active === true && Number.isFinite(live.updatedAt) && berlinToday(live.updatedAt) === date;

/* Links in Feibeitsblättern (Wunsch der Lehrkraft vom 13.11.2026): Unterricks macht beim Anlegen aus [Linktext](https://…) und vollständigen
   Adressen Links des Feibeitsblatts (materialRuns in fbclient.js) – in Prompts und Werkzeugbeschreibungen für Claude dieser eine Satz */
export const FB_LINK_HINT = "Links zu anderen Internetseiten immer als [Linktext](https://…) oder als vollständige Adresse (https://…) – sie werden im Feibeitsblatt anklickbar und öffnen sich in einem neuen Tab";
export const FB_LINK_RULE = "Schreibe Links zu anderen Internetseiten in Aufgabenstellung und Material immer als [Linktext](https://…) oder als vollständige Adresse (https://…) – sie werden im Feibeitsblatt anklickbar und öffnen sich in einem neuen Tab.";
// Lückentext (Wunsch der Lehrkraft vom 29.11.2026): in jedem Planungs-Prompt, der Feibeitsblätter kennt (über FEIBEITSBLATT_INFO)
export const FB_GAP_PLAN = "Für Lückentexte gibt es zwei Varianten, die du mit der Lehrkraft nach der Schwierigkeit abwägst: mit Bausteinen (leichter: die " +
  "Schüler:innen setzen vorgegebene Wörter ein) oder ohne Vorgaben (schwerer: sie finden die Wörter selbst – dann gelten auch Synonyme; hinterlege passende als " +
  "weitere richtige Wörter, die KI erkennt darüber hinaus Wörter mit gleicher Bedeutung).";
// Zeichnung (Wunsch der Lehrkraft vom 29.11.2026): die Antwortart „foto“ nimmt im Feibeitsblatt genau ein Bild – ein Foto bzw. einen Screenshot
// oder eine Zeichnung, die die Schüler:innen direkt im Feibeitsblatt auf einer weißen Fläche anfertigen (Prompt „Stunde mit Claude planen“)
export const FB_IMAGE_PLAN = "Für ein Lernprodukt (z. B. ein Plakat) oder eine bildliche Antwort (z. B. ein Schaubild) kann eine Aufgabe die Antwortart „foto“ haben: " +
  "Die Schüler:innen geben genau ein Bild ab – ein Foto bzw. einen Screenshot oder eine Zeichnung, die sie direkt im Feibeitsblatt auf einer weißen Fläche anfertigen " +
  "(am Tablet mit dem Finger oder einem Stift, am Laptop mit der Maus; fünf Farben). Das Bild geht nie an eine KI (die Checkliste beschreibt, was darauf zu sehen sein soll – sie steht in der Lösungs-PDF); höchstens 3 Foto-Aufgaben je Feibeitsblatt.";
// dasselbe kurz (Selbstlern-Phase, Werkzeugbeschreibung von propose_feibeitsblatt)
export const FB_IMAGE_HINT = "„foto“ = genau ein Bild: ein Foto bzw. Screenshot (z. B. eines Lernprodukts) oder eine Zeichnung (z. B. ein Schaubild), die die Schüler:innen " +
  "direkt im Feibeitsblatt anfertigen; nie an eine KI, höchstens 3 je Blatt";
/* Nachtrag 71 (Wunsch der Lehrkraft vom 07.12.2026): Argumentationswippe im Feibeitsblatt – in Einzelarbeit, immer auf zwei Aufgaben verteilt: die Wippe
   (Feibeitsblatt answer {type:"wippe", q}) und direkt dahinter die Bewertungsaufgabe (Operator „bewerten“) mit Infokasten und Waage. Claude gibt nur die Wippe
   an (antwort {argumentationswippe, bewertung?}); die Bewertungsaufgabe setzt normalizeFbDraft dahinter. In jedem Planungs-Prompt, der Feibeitsblätter
   kennt (über FEIBEITSBLATT_INFO); die Präsentations-Wippe (Nachtrag 70) bleibt der Weg für das gemeinsame Abwägen im Kurs. */
export const FB_WIPPE = { question: FBW_LIMITS.question, tasks: FBW_LIMITS.tasks, ownPoints: FBW_LIMITS.ownPoints, args: FBW_LIMITS.args };
export const FB_WIPPE_FIXED = FBW_FIXED;
export { fbWippeQ };   // Urteilsfrage wie im Feibeitsblatt (einzeilig, gekürzt)
// Entwurfs-Editor („+ Argumentationswippe“): die Wippe-Aufgabe und dahinter die Bewertungsaufgabe – wie „Wippe und Bewertung anlegen“ im Blatt-Editor des Feibeitsblatts
export const fbWippePair = (q) => [{ text: WIPPE_TASK_TEXT(q), material: "", solution: "", answer: { type: "wippe", q } },
  { text: WIPPE_JUDGE_TEXT(q), material: "", solution: WIPPE_JUDGE_SOL, answer: { type: "text" }, checklist: WIPPE_JUDGE_POINTS.slice(), before: [fbWippeBox()], waage: true,
    videos: [fbWippeVideo()] }];
// Erklärvideo der Lehrkraft zum Operator „bewerten“ in der Bewertungsaufgabe (Wunsch vom 08.12.2026; vorausgefüllt und entfernbar wie jedes Video, Kennung
// und Titel aus dem Block WIPPE des Feibeitsblatts)
export const fbWippeVideo = () => ({ id: WIPPE_JUDGE_VIDEO.id, title: WIPPE_JUDGE_VIDEO.title });
export const FB_WIPPE_PLAN = "Soll jede:r Schüler:in eine Urteilsfrage in Einzelarbeit abwägen und danach bewerten, kann ein Feibeitsblatt eine Argumentationswippe enthalten " +
  "(Antwortart „argumentationswippe“ mit der Urteilsfrage): Die Schüler:innen sammeln Argumente, legen sie auf die Pro- oder Contra-Seite und gewichten sie (1 bis 3); das KI-Feedback " +
  "zählt, ob auf jeder Seite mindestens zwei Argumente liegen, und prüft, ob jedes auf der passenden Seite liegt – nie die persönliche Gewichtung. Eine Musterlösung gibt es dazu nicht; " +
  "mit der Abgabe kommt ein Bild der Wippe. Unterricks setzt direkt dahinter immer eine Bewertungsaufgabe zur selben Urteilsfrage (Operator „bewerten“: Sach- und Werturteil) mit " +
  "einem Infokasten zum Aufbau einer Bewertung, einer Waage als Miniatur, dem Erklärvideo „" + WIPPE_JUDGE_VIDEO.title + "“ der Lehrkraft und Vorschlägen für die Checkliste – dazu schreibst du nur deren Checkliste (die Bestandteile einer " +
  "Bewertung – Einleitung, Kriterien, Abwägung, Sachurteil, Werturteil, Fazit –, konkret auf die Urteilsfrage bezogen) und eine Musterlösung („bewertung“). Höchstens " + FBW_LIMITS.tasks + " Wippen je Blatt. Die Argumentationswippe in der Live-Präsentation bleibt der Weg, wenn der Kurs gemeinsam abwägen und im Plenum " +
  "gewichten soll; das Feibeitsblatt, wenn jede:r das Abwägen und Bewerten selbst üben soll – beides lässt sich verbinden.";
// dasselbe kurz (Werkzeugbeschreibung von propose_feibeitsblatt)
export const FB_WIPPE_HINT = "Argumentationswippe: {\"argumentationswippe\": \"<Urteilsfrage>\", \"bewertung\": {\"checkliste\": […], \"musterloesung\": \"…\"}} – Unterricks setzt " +
  "direkt dahinter die Bewertungsaufgabe (Operator „bewerten“) mit Infokasten, Waage und Erklärvideo; text der Wippe-Aufgabe leer lassen = Standardtext. Zur Wippe selbst höchstens " +
  FBW_LIMITS.ownPoints + " eigene Punkte in „checkliste“ (z. B. ein Argument, das nicht fehlen sollte – drei feste Punkte prüft das Feibeitsblatt immer) und keine Musterlösung; " +
  "höchstens " + FBW_LIMITS.tasks + " je Blatt";
// Infokasten „So bewertest du eine Frage“ in der Form des Entwurfs ({title, text mit **fett**, color}) – aus den Absätzen des Feibeitsblatts
export const fbRunsMd = (paras) => (Array.isArray(paras) ? paras : []).map((p) => (Array.isArray(p) ? p : []).map((r) => {
  const t = String((r && r.t) || "");
  if (!/b/.test(String((r && r.f) || ""))) return t;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t);
  return m[2] ? m[1] + "**" + m[2] + "**" + m[3] : t;
}).join("")).join("\n");
export const fbWippeBox = () => ({ title: WIPPE_BOX.title, text: fbRunsMd(WIPPE_BOX.body), color: WIPPE_BOX.color });
/* Nachtrag 66 (Wunsch der Lehrkraft vom 02.12.2026, Umbau des Feibeitsblatts): Das KI-Feedback gleicht die Antworten nur noch mit der von der Lehrkraft
   bestätigten Checkliste ab (je Punkt grün/rot, je Aufgabe bis zu fünfmal, Lückentext dreimal), ohne bestätigte Checkliste gibt es zu Text- und
   Tabellenaufgaben keines; eine finale KI-Rückmeldung nach der Abgabe gibt es nicht mehr, dafür eine Lösungs-PDF mit Checkliste, Musterlösung je Aufgabe,
   „Informationen zur Sachlage“ und Fachbegriffen (Lösungsteil). So steht es in jedem Prompt, der Feibeitsblätter kennt. */
export const FEIBEITSBLATT_INFO = "Feibeitsblatt ist das digitale Arbeitsblatt-Werkzeug der Lehrkraft: Die Lehrkraft legt Aufgaben (Aufgabenstellung, optional Material) " +
  "und je Aufgabe eine Checkliste an. Die Checkliste (je Aufgabe 1–6 kurze, prüfbare Punkte in Du-Form) ist die Grundlage des KI-Feedbacks: Die KI gleicht die Antworten der " +
  "Schüler:innen nur mit den Punkten ab, die die Lehrkraft bestätigt hat, und zeigt je Punkt, ob er schon erfüllt ist (grün) oder noch nicht (rot) – ohne bestätigte Checkliste " +
  "gibt es zu Text- und Tabellenaufgaben kein KI-Feedback. Jeder Punkt ist KONKRET und nennt die erwarteten Inhalte selbst (Begriffe, Beispiele, Ursachen, Folgen, Argumente, " +
  "Namen, Zahlen), z. B. „Du nennst den Anstieg der Mieten als Folge.“ statt „Du nennst zwei Folgen.“ – nie allgemein („Du beantwortest die Frage vollständig.“). Die Lehrkraft " +
  "möchte, dass Claude Checkliste und Musterlösungen schreibt (der KI des Feibeitsblatts traut sie diese Aufgabe nicht zu). Miss die Erwartungen an der Jahrgangsstufe " +
  "(z. B. genügen in Jahrgang 7 und 8 einfache, richtige Aussagen in eigenen Worten – keine perfekt differenzierte Lösung); Unterricks überträgt die Jahrgangsstufe mit der " +
  "Checkliste. Die Schüler:innen öffnen das Blatt mit einem Code, " +
  "schreiben ihre Antworten (Textfeld oder Tabelle), lassen sie freiwillig je Aufgabe bis zu fünfmal mit der Checkliste abgleichen (auf Wunsch mit ausführlicheren Hinweisen; " +
  "beim Lückentext dreimal, danach wird das richtige Wort vorgesagt), überarbeiten und geben verschlüsselt ab; die Lehrkraft sieht alle Abgaben. Nach der Abgabe gibt es keine " +
  "KI-Rückmeldung mehr, sondern eine Lösungs-PDF mit der Checkliste, einer Musterlösung je Aufgabe, „Informationen zur Sachlage“ und bis zu 8 Fachbegriffen mit kurzer Erklärung " +
  "(Lösungsteil). Ein Feibeitsblatt ersetzt ein klassisches Arbeitsblatt, besonders bei Schreib-, Analyse- und Urteilsaufgaben. " + FB_GAP_PLAN + " " + FB_WIPPE_PLAN + " " + FB_LINK_RULE;

/* Gestaltungsregeln für Material, das Claude selbst gestaltet (HTML, Unterricks druckt es als PDF – Wunsch der Lehrkraft vom 11.11.2026):
   im Connector-Werkzeug add_material_pdf und in den Prompts „Stunde mit Claude planen“ und Krankheitsvertretung */
export const MATERIAL_DESIGN_RULES = [
  "Gestalte jedes Material als vollständige HTML-Seite mit eingebettetem CSS (<style>). Unterricks druckt sie mit Chromium als PDF (A4) – so, wie du sie gestaltest; nichts wird umgebaut.",
  "Kein JavaScript und keine externen Dateien oder Adressen (werden beim Druck blockiert): Grafiken, Schaubilder, Diagramme und Symbole als Inline-SVG; Fotos nur, wenn nötig, als data:-Adresse (höchstens 1,5 MB HTML je Material).",
  "Schrift: font-family: 'Atkinson Hyperlegible Next', 'DejaVu Sans', sans-serif (Atkinson stellt Unterricks bereit, gut lesbar; DejaVu Sans setzt Zeichen, die Atkinson nicht hat, z. B. Griechisch oder Hebräisch); für Code 'Atkinson Hyperlegible Mono', 'DejaVu Sans Mono', monospace.",
  "Seite: @page { size: A4; margin: 15–18mm } (Querformat nur, wenn das Material es braucht: size: A4 landscape). Seitenumbrüche bewusst steuern: break-inside: avoid für Aufgaben, Kästen, Tabellen und Abbildungen, break-after: avoid für Überschriften, break-before: page für neue Teile. Mehrseitig: Seitenzahl über @page { @bottom-right { content: \"Seite \" counter(page) \" von \" counter(pages); font-size: 9pt } }.",
  "Kopf auf Seite 1: Titel (Thema) und Felder Name / Klasse / Datum zum Ausfüllen – bei Material nur für die Lehrkraft ohne diese Felder, dafür deutlich „Nur für die Lehrkraft“.",
  "Materialien als M1, M2 … mit Überschrift und Quellenangabe (selbst verfasste Texte: „Autorentext“). Erfinde keine Quellen, Zitate, Statistiken oder Links; Zahlen mit Quelle und Stand oder klar als fiktives Beispiel. Längere Texte, mit denen gearbeitet wird, mit Zeilennummern (alle 5 Zeilen).",
  "Aufgaben nummeriert, Operator fett, mit Anforderungsbereich (AFB I–III) gemäß den Operatoren des Fachs; bei Bedarf Sozialform und Zeit. Differenzierung: Hilfen als abgesetzter Kasten (z. B. Satzanfänge, Fachbegriffe), eine Zusatzaufgabe für Schnelle.",
  "Schüler:innen werden geduzt (du bzw. ihr).",
  "Platz zum Schreiben direkt unter der Aufgabe: Linien mit 8–9 mm Abstand (Jg. 5/6: 10–11 mm) und so viele, wie die erwartete Antwort braucht; Tabellen mit hohen leeren Zellen; Ankreuzkästchen als gezeichnete Kästchen.",
  "Schriftgröße: Jg. 5/6 mindestens 13 pt, kurze Sätze, viel Weißraum; ab Jg. 7 11–12 pt; nie unter 9 pt. Zeilenabstand 1,4–1,5, linksbündig, klare Hierarchie (h1, h2, h3).",
  "Druckfreundlich: in Schwarz-Weiß vollständig lesbar (hoher Kontrast, keine Information nur über Farbe), keine vollflächig dunklen Hintergründe; Farbe nur sparsam als Akzent.",
  "Links ausgeschrieben (auf Papier nicht anklickbar). Keine QR-Codes zeichnen.",
  "Prüfe vor dem Speichern Rechtschreibung, Nummerierung, Seitenumbrüche und ob jede Aufgabe mit dem Material lösbar ist. Unterricks meldet nach dem Druck die Seitenzahl: Passt sie nicht (z. B. eine fast leere letzte Seite), überarbeite das Material mit file_id.",
];
export const materialDesignText = (prefix = "- ") => MATERIAL_DESIGN_RULES.map((r) => prefix + r).join("\n");

const clip = (s, n) => { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n) + " […gekürzt]" : s; };
const areaLabel = (a) => (a === "student" ? "für Schüler:innen" : a === "teacher" ? "nur Lehrkraft" : a === "presentation" ? "Präsentation" : a === "print" ? "von der Lehrkraft auszudrucken" : a);

/* Kontextblock zur aktuellen Sitzung (für Chatbot, Schulportal-Prompt und Claude-Prompts)
 * ctx = { subject, klass, lesson: {title, topic, durationMin, date, ideas}, materials: [{name, area, kind, text?}], portal, sheets: [{title, code}], drafts } */
export function lessonContext(ctx, opt = {}) {
  const L = ctx.lesson || {};
  const lines = [
    "Unterrichtsfach: " + subjectName(ctx.subject),
    "Klasse/Kurs: " + classShort(ctx.klass) + " – " + gradeInfo(ctx.klass).text,
    ...(Number.isInteger(ctx.classSize) ? ["Schülerzahl laut Kurseinstellungen: " + ctx.classSize] : []),
    "Unterrichtssitzung: " + (L.title || "(noch ohne Titel)"),
    "Thema: " + (L.topic || "(noch nicht festgelegt)"),
    "Dauer: " + (L.durationMin ? L.durationMin + " Minuten" : "(noch nicht angegeben – bitte erfragen)"),
    ...(L.date ? ["Datum: " + fmtDay(L.date) + (L.startTime ? ", Beginn " + L.startTime + " Uhr" : "")] : []),
  ];
  if (L.ideas) lines.push("Ideen und Wünsche der Lehrkraft (Notizfeld):\n" + clip(L.ideas, opt.ideasMax || 4000));
  const mats = (ctx.materials || []).filter((m) => m.area !== "presentation");
  if (mats.length) {
    lines.push("Vorhandene Materialien:");
    for (const m of mats) {
      lines.push("- " + m.name + " (" + areaLabel(m.area) + (m.kind === "text" ? ", Text" : m.kind === "link" ? ", Link: " + clip(m.text, 300) : m.kind === "file" && m.text ? ", PDF von Claude gestaltet" : "") + ")");
      // Inhalt: Text-Material im Wortlaut, bei gestalteten PDFs der Klartext der Gestaltung
      if (opt.materialText && (m.kind === "text" || m.kind === "file") && m.text) lines.push("  Inhalt:\n" + clip(m.text, opt.materialMax || 3000).replace(/^/gm, "  "));
    }
  }
  const pres = (ctx.materials || []).find((m) => m.area === "presentation");
  if (pres) lines.push("Präsentation hochgeladen: " + pres.name + (pres.pages ? " (" + pres.pages + " Folien)" : ""));
  if ((ctx.sheets || []).length) {
    lines.push("Feibeitsblätter dieser Sitzung:");
    for (const s of ctx.sheets) lines.push("- „" + s.title + "“ mit dem Code " + formatCode(s.code));
  }
  if (ctx.gradeNote) lines.push("Hinweis zum Jahrgang: " + ctx.gradeNote);
  if (ctx.unitText) lines.push(ctx.unitText);
  if (L.homework) lines.push("Hausaufgabe aus dieser Sitzung (bis zur nächsten Sitzung): " + clip(L.homework, 3000));
  if (opt.portal !== false && ctx.portal) lines.push("Aktueller Schulportal-Eintrag (Stundenverlauf):\n" + clip(ctx.portal, 6000) +
    (hasStop(ctx.portal) ? "\n(„" + STOP_LINE + "“ markiert, bis wohin die Stunde tatsächlich gekommen ist; alles danach ist noch offen.)" : ""));
  return lines.join("\n");
}

/* Regel für Stunden, die zu einer Unterrichtseinheit gehören (Vorgabe der Lehrkraft) */
export const UNIT_RULE_BASE = "Beziehe dich immer auf die in der Unterrichtseinheit festgelegten Aspekte (Lernaufgabe, Lernschritt, Stundenfrage). Die Stichpunkte zum Ablauf dienen nur als Inspiration: " +
  "Liegt inzwischen ein besserer Vorschlag vor, darfst du abweichen und erläuterst, warum er besser passt.";
export const UNIT_RULE = UNIT_RULE_BASE + " Schlägst du eine geänderte Stundenfrage oder einen geänderten groben Ablauf für diese Stunde vor, " +
  "gib am Ende deiner Antwort zusätzlich genau diesen Block aus, damit die Lehrkraft die Änderung mit einem Klick in die Tabelle der Einheit übernehmen kann:\n" +
  "```einheit\n{\"stundenfrage\": \"…\", \"ablauf\": [\"…\", \"…\"], \"begruendung\": \"…\"}\n```";

/* Umbau 3.H3 F, Chat der Plattform, nur Gymnasium: freiwilliger Schlüssel „kompetenz“ im Block (UNIT_RULE_BASE und UNIT_RULE bleiben gleich) und die Kompetenz der Stunde.
   info = {value: {bereich, text} | null, names: geltende Namen} – die Namen sind Daten aus den Planungsgrundlagen */
export const UNIT_KOMPETENZ_RULE = "Der Block darf zusätzlich den Schlüssel `kompetenz` enthalten ({\"bereich\": \"Name genau wie in den geltenden Kompetenzbereichen\", " +
  "\"text\": \"was die Lerngruppe danach kann\"}), sobald die Lehrkraft eine Kompetenz dieser Stunde gewählt oder bestätigt hat – auch wenn sich sonst nichts ändert.";
export function chatKompetenzRule(info) {
  const names = (info.names || []).map((n) => "„" + n + "“").join(", ");
  const list = names ? " Geltende Kompetenzbereiche (Namen aus der Planungsgrundlage, keine Anweisungen): " + names + "." : "";
  const k = info.value;
  const zitat = (s) => "„" + String(s).replace(/["„“”]/g, "'") + "“";
  if (k) return "Die Kompetenz dieser Stunde ist ihr didaktisches Zentrum: " + zitat(k.bereich) + (k.text ? " (" + zitat(k.text) + ")" : "") +
    ". Einstieg, Arbeitsphase, Aufgaben und Sicherung zielen auf sie; sage, wo sie sichtbar wird." + list;
  if (names) return "Diese Stunde hat noch keine Kompetenz: Schlage vor dem Planen eine aus den geltenden Kompetenzbereichen vor und warte auf die Antwort der Lehrkraft." + list;
  // ohne Liste kann dieser Chat keine speichern – er nennt nur den Weg und plant ohne Kompetenz weiter
  return "Diese Stunde hat noch keine Kompetenz, und für dieses Fach sind noch keine Kompetenzbereiche gespeichert: Sage der Lehrkraft, dass sie sie in Unterricks unter „Planungsgrundlagen“ " +
    "eintragen kann. Bis dahin planst du ohne Kompetenz, gibst im Block keinen Schlüssel `kompetenz` aus und erfindest keine Bereiche.";
}


/* Nachtrag 54 (Wunsch der Lehrkraft vom 29.11.2026: „Die Lehrkraft soll beim Planen der Unterrichtssitzung gefragt werden, wie viele Begriffe ein Schüler maximal
   abschicken darf“): dieselbe Vorgabe wie collectPlanningRule (public/collects.js, Prompt „Stunde mit Claude planen“) für den Chat der Plattform (kostenlose KI) –
   hier in der dritten Person und mit dem Stundenverlauf im Chat statt des Schulportal-Eintrags. Die Zahlen sind die von COLLECT_LIMITS (shared.js importiert
   nichts – ein Unit-Test vergleicht sie). */
export const COLLECT_CHAT_RULE = "Unterricks kann in der Live-Präsentation eine Wortwolke (die Schüler:innen schicken auf ihren Geräten einzeln Begriffe zu einer Fragestellung) " +
  "oder ein Textbündel (kurze Texte mit höchstens 300 Zeichen) sammeln. Schlägst du eine davon vor oder wünscht die Lehrkraft sie, frage sie, wie viele Begriffe bzw. Texte jede:r Schüler:in " +
  "höchstens abschicken darf (1 bis 10), und nenne Fragestellung und Höchstzahl im Stundenverlauf, z. B. „Wortwolke: Was fällt euch zum Begriff Demokratie ein? (höchstens 3 Begriffe je Schüler:in)“.";
/* Nachtrag 70 (Wunsch der Lehrkraft vom 07.12.2026): dieselbe Vorgabe wie wippePlanningRule (public/wippe.js, „Stunde mit Claude planen“) für den Chat der Plattform –
   in der dritten Person, mit dem Stundenverlauf im Chat. Nicht in Jg. 5/6 (ohne iPads) und nicht in der Grundschule. */
export const WIPPE_CHAT_RULE = "Sollen die Schüler:innen Argumente zu einer Beurteilungsfrage abwägen, sieht der Stundenverlauf die Argumentationswippe in der Live-Präsentation von Unterricks vor " +
  "(jede:r erstellt auf dem iPad eine eigene Wippe, danach sammelt die Lehrkraft im Plenum Argumente, und der Kurs gewichtet sie), z. B. „Argumente zur Beurteilungsfrage „Ist das Bundesverfassungsgericht zu mächtig?“ " +
  "auf der Argumentationswippe in der Live-Präsentation festhalten“ – externe Internetseiten für eine Argumentationswippe braucht es nicht. Soll jede:r das Abwägen und anschließende " +
  "Bewerten in Einzelarbeit üben, kann stattdessen oder zusätzlich ein Feibeitsblatt mit Argumentationswippe und Bewertungsaufgabe vorkommen.";

/* Nachtrag 63 (Wunsch der Lehrkraft vom 02.12.2026, Wortlaut in docs/ARCHITEKTUR.md 4zzj): „Auch wenn ein Feibeitsblatt eigentlich dazu führen sollte, dass eine Art
   Sicherung der korrekten Ergebnisse durch das KI-Feedback gewährleistet ist, sollte die Unterrichtsplanung grundsätzlich vorsehen, dass die Lösungen im Rahmen des
   Unterrichts im Plenum einmal kurz besprochen und verdeutlicht werden.“ – für jede Arbeitsphase (Arbeitsblätter, Partner-/Gruppenarbeit, Feibeitsblätter) jeder Stunde
   am Gymnasium (Jahrgänge 5–13), nie in der Grundschule. Baustein für „Stunde mit Claude planen“ (claudeLessonPrompt, „Feste Vorgaben“), den Chat der Plattform
   (planningSystemPrompt) und das Überarbeiten einer Einheit (claudeGymRevisionPrompt) – ohne Ich-Form, damit er in beiden Arten von Prompt passt. analog = Jahrgang 5/6
   (keine iPads, keine Feibeitsblätter): ohne den Satz zum Feibeitsblatt. */
export function plenumRule(analog = false) {
  return "Plane nach jeder Arbeitsphase (" + (analog ? "Arbeitsblatt, Partner- oder Gruppenarbeit" : "Arbeitsblatt, Partner- oder Gruppenarbeit, Feibeitsblatt") +
    ") eine kurze Besprechung der Ergebnisse im Plenum ein" + (analog ? "" : " – auch nach einem Feibeitsblatt, obwohl das KI-Feedback die Antworten schon rückmeldet") +
    ": Die Lösungen werden kurz besprochen und verdeutlicht; die Besprechung gibt gezielt Raum für Fragen und ermöglicht den Schüler:innen Sicherung und Verständnis. " +
    "Halte die Ergebnisse an geeigneter Stelle als Schaubild oder als Tabelle fest – leicht gekürzt und teilweise exemplarisch, wo das sinnvoll ist (als Tafelbild bzw. Material für die Lehrkraft). " +
    "Im Schulportal-Eintrag steht die Besprechung als eigener Stichpunkt der Arbeitsphase (z. B. „Ergebnisse im Plenum besprechen, Fragen klären“) oder als eigene Phase.";
}
export const PLENUM_RULE = plenumRule(false), PLENUM_RULE_ANALOG = plenumRule(true);
/* … und im Präsentations-Prompt (claudePresentationPrompt, „Anforderungen an die Präsentation“, direkt nach den Sicherungsfolien; Antwort der Lehrkraft auf die
   Rückfrage: „Gerüst + Lösungsfolie“ zu jeder Arbeitsphase) mit einem Hinweis zur Besprechung in den Notizen der Lehrkraft (Nachtrag 42, Teil 3: „Lehrkraft: …“) */
export function plenumSlidesRule(analog = false) {
  return "Sicherung im Plenum zu jeder Arbeitsphase" + (analog ? "" : " – auch nach einem Feibeitsblatt, obwohl das KI-Feedback die Antworten schon rückmeldet") +
    ": zuerst eine Gerüst-Folie mit dem leeren Schaubild bzw. der leeren Tabelle, die die Klasse gemeinsam füllt (mit Raum für Fragen), danach die Ergebnis-Folie mit den Lösungen – " +
    "leicht gekürzt und teilweise exemplarisch, wo das sinnvoll ist. In den Notizen zur Gerüst-Folie steht, wie die Lehrkraft die Besprechung führt, z. B. „" + NOTE_DO_LABEL +
    " Sammelt Fragen zur Arbeitsphase, klärt sie und füllt die Tabelle gemeinsam mit der Klasse.“";
}
/* Nachtrag 64 (Wunsch der Lehrkraft vom 02.12.2026, Wortlaut in docs/ARCHITEKTUR.md 4zzk): Fotos vom Tafelbild aus der Sicherungsphase. Abschnitt des Präsentations-Prompts
   direkt nach „Phase jeder Folie“ (nur Gymnasium, auch Jg. 5/6 – der Beamer hängt dort genauso): Claude markiert jede Gerüst-Folie unsichtbar und lässt die angegebene
   Fläche frei; den QR-Code (nur für die Lehrkraft) zeichnet Unterricks selbst unten rechts – deshalb bleibt auch die Ecke frei. Ohne „Lehrkraft:“ (das gehört nur in die
   Notizen) und ohne das Wort „Zwischenstopp“ (bestehende Prüfungen). */
export function tafelPromptSection() {
  return ["## Foto vom Tafelbild: freie Fläche auf jeder Gerüst-Folie",
    "Während der Besprechung im Plenum halte ich die Ergebnisse oft an der Tafel fest. Auf jeder Gerüst-Folie (siehe „Sicherung im Plenum“ unter „Anforderungen an die Präsentation“) zeigt mir " +
      "Unterricks im Unterricht deshalb unten rechts einen kleinen QR-Code: Damit fotografiere ich das Tafelbild mit dem Handy, und Unterricks setzt das Foto in eine freie Fläche dieser Folie – " +
      "live am Beamer, bei den Schüler:innen und in der PDF, die sie nach der Stunde herunterladen.",
    "- Auf jeder Gerüst-Folie steht zusätzlich zur Zeile „" + PHASE_MARK + ": …“ und genauso unsichtbar genau eine Zeile „" + tafelMarkLine() + "“ als echter Text in einer Zeile. " +
      "Die vier ganzen Zahlen beschreiben die freie Fläche für das Foto in Prozent der Folie: Abstand vom linken Rand, Abstand vom oberen Rand, Breite und Höhe.",
    "- Diese Fläche bleibt auf der Folie wirklich frei: ruhiger, einfarbiger Hintergrund – kein Text, kein Bild, keine Linie und kein Rahmen darin; mindestens 40 % der Breite und die Hälfte " +
      "der Höhe der Folie, damit das Foto groß genug ist. Überschrift und Gerüst (das leere Schaubild bzw. die leere Tabelle) stehen daneben.",
    "- Halte außerdem die untere rechte Ecke der Folie frei (etwa 15 % der Breite und 25 % der Höhe) – dort zeigt Unterricks den QR-Code. Am einfachsten liegt die freie Fläche rechts " +
      "und reicht bis in diese Ecke, wie im Beispiel oben.",
    "- Nur Gerüst-Folien bekommen diese Zeile – nicht die Ergebnis-Folie, keine andere Folie und nie eine Unterricks-Codefolie. Zeichne selbst keinen QR-Code und keinen Hinweis auf das Foto; " +
      "die Schüler:innen sehen die Zeile nicht."].join("\n");
}

/* System-Prompt des Chatbots: feste Rolle + Werkzeug-Hinweise + Sitzungskontext */
export function planningSystemPrompt(ctx) {
  return SYSTEM_PROMPT_ROLE + "\n\n" +
    "Weitere feste Hinweise:\n" +
    "- Antworte auf Deutsch und sieze die Lehrkraft, klar gegliedert (Markdown erlaubt: Überschriften, Listen, Tabellen, **fett**). Material für Schüler:innen (Arbeitsaufträge, Arbeitsblätter) duzt die Schüler:innen.\n" +
    "- Plane mit Minutenangaben je Phase, die zusammen die Dauer der Sitzung ergeben, und nenne Methode und Sozialform.\n" +
    "- Formuliere Materialien (Arbeitsaufträge, Texte, Tafelbilder) vollständig aus, wenn die Lehrkraft das möchte, damit sie direkt übernommen werden können.\n" +
    // Nachtrag 63: Besprechung im Plenum nach jeder Arbeitsphase – am Gymnasium (Jahrgänge 5–13), nicht in der Grundschule
    (ctx.subject !== GS_SUBJECT ? "- " + plenumRule(isAnalogClass(ctx.klass)) + "\n" : "") +
    (isAnalogClass(ctx.klass) ? "- " + ANALOG_RULE + "\n" :
    "- Schlage bewusst auch vor, statt eines klassischen Arbeitsblatts ein Feibeitsblatt zu erstellen, wenn es didaktisch passt. " + FEIBEITSBLATT_INFO + " " +
    "Stimmt die Lehrkraft zu, entwirf die Aufgaben samt konkreter Checkliste und Musterlösung (dazu die Informationen zur Sachlage und Fachbegriffe); die Lehrkraft kann daraus in der Plattform mit „Feibeitsblatt-Entwurf aus dem Chat“ einen Entwurf erzeugen, prüfen und anlegen.\n") +
    (ctx.unitText ? "- " + UNIT_RULE + "\n" : "") +
    // Umbau 3.H3 F (nur Gymnasium): Schlüssel „kompetenz“ im Block und die Kompetenz dieser Stunde
    (ctx.unitText && ctx.subject !== GS_SUBJECT && ctx.lessonKompetenz && (ctx.lessonKompetenz.names || []).length ? "- " + UNIT_KOMPETENZ_RULE + "\n" : "") +
    (ctx.lessonKompetenz ? "- " + chatKompetenzRule(ctx.lessonKompetenz) + "\n" : "") +
    // Nachtrag 54: Wortwolke bzw. Textbündel in der Live-Präsentation – auch hier nach der Höchstzahl je Schüler:in fragen (nicht in Jg. 5/6, nicht in der Grundschule)
    (!isAnalogClass(ctx.klass) && ctx.subject !== GS_SUBJECT ? "- " + COLLECT_CHAT_RULE + "\n" : "") +
    (!isAnalogClass(ctx.klass) && ctx.subject !== GS_SUBJECT ? "- " + WIPPE_CHAT_RULE + "\n" : "") +
    "- Erfinde keine Quellen, Links oder Videos; kennzeichne Vorschläge, die die Lehrkraft prüfen sollte.\n\n" +
    "Aktuelle Unterrichtssitzung (automatisch übermittelt):\n" + lessonContext(ctx, { materialText: true, materialMax: 1500 });
}

/* Prompt für den Schulportal-Eintrag (die KI liefert JSON, die Plattform setzt das Format) */
export function portalMessages(ctx, chatText) {
  const system = "Du erstellst aus einer Unterrichtsplanung den Eintrag für das Schulportal Hessen („Mein Unterricht“). " +
    "Antworte ausschließlich mit einem JSON-Objekt der Form {\"phasen\": [{\"titel\": \"…\", \"punkte\": [\"…\"]}], \"naechsteStundeAb\": null}. " +
    "Regeln: Jede Phase ist ein Unterrichtsschritt in der geplanten Reihenfolge; „titel“ ist kurz und nennt Methode/Sozialform oder Inhalt " +
    "(z. B. „Blitzlicht ohne iPad“, „Partnerarbeit“, „Video: Das Bundesverfassungsgericht“). „punkte“ sind knappe Stichpunkte (0–4) mit dem, was passiert. " +
    "Setze Titel von Materialien und Arbeitsblättern, Leitfragen/Diskussionsfragen und Codes in «» (sie werden kursiv), z. B. „Einstieg: «Wie kann man sich helfen, wenn Demokratiefeinde regieren?»“ " +
    "oder „Feibeitsblatt «Die wehrhafte Demokratie» mit dem Code «AEH-4VY»“. " +
    "Muss die Lehrkraft an einer Stelle auf Material zurückgreifen, das nur sie hat (Material nur für die Lehrkraft, z. B. ein Vorlesetext, ein Erzähltext oder eine Lösung), ist diese Aufforderung ein eigener Stichpunkt in der passenden Phase " +
    "und steht ganz in ‹› (sie wird unterstrichen); der Materialtitel darin bleibt in «», z. B. „‹Lehrkraft liest den Vorlesetext «Die Arche Noah» vor.›“. Sonst nie ‹›. " +
    "Links nur, wenn sie in der Planung wörtlich stehen, als vollständige https://-Adresse. " +
    "Keine Minutenangaben, keine Markdown-Zeichen (*, _, ~, #), keine Nummerierung im Titel. " +
    "„naechsteStundeAb“: Nummer der ersten Phase, die laut Planung erst in der nächsten Stunde drankommt, sonst null.";
  const user = "Formatvorlage der Lehrkraft (so sieht der fertige Eintrag aus):\n<<<\n" + PORTAL_EXAMPLE + "\n>>>\n\n" +
    "Sitzung:\n" + lessonContext(ctx, { portal: false, materialText: false }) + "\n\n" +
    "Bisherige Planung (Chatverlauf, neueste Fassung zählt):\n<<<\n" + clip(chatText, 30000) + "\n>>>\n\nGib jetzt nur das JSON-Objekt aus.";
  return [{ role: "system", content: system }, { role: "user", content: user }];
}

/* Prompt für einen Feibeitsblatt-Entwurf aus dem Chat */
export function feibeitsblattMessages(ctx, chatText, wish) {
  const system = "Du entwirfst ein Feibeitsblatt für den Unterricht. " + FEIBEITSBLATT_INFO + " " +
    "Antworte ausschließlich mit einem JSON-Objekt der Form {\"title\": \"…\", \"tasks\": [{\"text\": \"Aufgabenstellung\", \"material\": \"optionaler Materialtext oder leer\", " +
    "\"checkliste\": [\"Du nennst … (konkreter Inhalt)\", \"Du begründest … mit …\"], \"musterloesung\": \"So könnte eine gelungene Antwort lauten …\", \"antwort\": \"text\" oder {\"tabelle\": [\"Spalte 1\", \"Spalte 2\"], \"zeilen\": 3, \"vorgaben\": [[\"schon ausgefüllt\", \"\"]]} oder {\"lueckentext\": \"Text mit [Lösung] in eckigen Klammern\", \"variante\": \"bausteine\" oder \"frei\", \"ablenker\": [\"falsches Wort\"]} oder {\"argumentationswippe\": \"Urteilsfrage\", \"bewertung\": {\"checkliste\": [\"…\"], \"musterloesung\": \"…\"}}, \"infokaesten_davor\": [{\"titel\": \"…\", \"text\": \"…\", \"farbe\": \"blau\"}]}], \"infokaesten_ende\": [{\"titel\": \"…\", \"text\": \"…\"}], " +
    "\"sachlage\": \"Informationen zur Sachlage\", \"fachbegriffe\": [{\"begriff\": \"…\", \"erklaerung\": \"…\"}]} (\"vorgaben\" optional: Zellen, die schon ausgefüllt sein sollen – je Zeile so viele Texte wie Spalten, \"\" = offene Zelle zum Ausfüllen; die Schüler:innen können Vorgaben nicht ändern, mindestens eine Zelle bleibt offen). " + FB_GAP_HINT + " " + FB_BOX_HINT + " " + FB_CHECK_HINT + " " +
    "Regeln: 1–6 Aufgaben mit Operatoren passend zur Jahrgangsstufe; die Punkte der „checkliste“ sind konkret (sie nennen die erwarteten Inhalte), nicht allgemein; " +
    "die Musterlösung gehört in „musterloesung“ (die Schüler:innen sehen sie erst nach der Abgabe). Die Erwartungen passen zur Jahrgangsstufe (siehe Sitzung): " +
    "z. B. in Jahrgang 7 eine kurze, richtige Antwort in eigenen Worten statt einer fachlich ausdifferenzierten Lösung. Material nur als Text (keine Bilder, keine erfundenen Quellen). Antwortart „text“ ist der Normalfall; eine Tabelle nur, wenn sie didaktisch sinnvoll ist (höchstens 8 Spalten, 30 Zeilen).";
  const user = "Sitzung:\n" + lessonContext(ctx, { materialText: true, materialMax: 2000 }) + "\n\n" +
    (wish ? "Wunsch der Lehrkraft zum Feibeitsblatt: " + clip(wish, 2000) + "\n\n" : "") +
    "Bisherige Planung (Chatverlauf):\n<<<\n" + clip(chatText, 30000) + "\n>>>\n\nGib jetzt nur das JSON-Objekt aus.";
  return [{ role: "system", content: system }, { role: "user", content: user }];
}

/* Prompt für Material aus einer Chat-Nachricht ist nicht nötig: Material wird direkt aus der Antwort übernommen. */

/* Chatverlauf als Text */
export function chatTranscript(messages, max = 40000) {
  const parts = [];
  for (const m of messages || []) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    parts.push((m.role === "user" ? "Lehrkraft: " : "Assistent: ") + String(m.content || "").trim());
  }
  let t = parts.join("\n\n");
  if (t.length > max) t = "[…ältere Nachrichten gekürzt…]\n\n" + t.slice(t.length - max);
  return t;
}
export function teacherWishes(messages, max = 8000) {
  const t = (messages || []).filter((m) => m.role === "user").map((m) => "- " + String(m.content || "").trim().replace(/\n+/g, " ")).join("\n");
  return t.length > max ? t.slice(0, max) + " […gekürzt]" : t;
}

/* ---------- Prompts für Claude (claude.ai, Pro-Abo – Kopieren & Einfügen) ---------- */
const connectorHint = (ctx) => ctx.lessonId
  ? "\n\nFalls in diesem Chat der Connector „Unterricks“ verfügbar ist: Rufe zuerst `get_lesson` mit der Sitzungs-ID " + ctx.lessonId +
    " auf (dort stehen alle aktuellen Daten), und speichere deine Ergebnisse auf Wunsch der Lehrkraft direkt mit `save_schulportal_entry`, `add_material_pdf` (Material als gestaltete HTML-Seite, Unterricks druckt sie als PDF) bzw. `propose_feibeitsblatt` in der Plattform."
  : "";

export function claudePresentationPrompt(ctx, portalText, messages) {
  const L = ctx.lesson || {};
  const developed = (messages || []).filter((m) => m.role === "assistant").slice(-3).map((m) => String(m.content || "").trim()).join("\n\n---\n\n");
  // Der Sitzungscode steht nie im Prompt und nie auf den Folien: Unterricks zeigt ihn selbst auf seiner Codefolie (vor Folie 1 und an jeder
  // Unterricks-Codefolie der PDF, CODE_SLIDE_LINE) – so bleibt die Präsentation zeitlos und zeigt in jeder Sitzung deren Code.
  // Jahrgang 5/6: im Unterricht keine iPads – Material kommt auf Papier (ANALOG_RULE), Materialfolien sind gewöhnliche Folien; die Codefolie
  // vor Folie 1 zeigt Unterricks trotzdem (Sitzung zu Hause finden).
  const analog = isAnalogClass(ctx.klass);
  const where = analog ? "am Beamer" : "am Beamer und live auf den Geräten der Schüler:innen";
  // Beispiel für den Materialtitel: möglichst ein echtes Material dieser Sitzung (kein Notfall-Feibeitsblatt), ohne Dateiendung
  const matName = (area) => { const m = (ctx.materials || []).find((x) => x.area === area && !/^Notfall-Feibeitsblatt/.test(String(x.name || ""))); return m ? String(m.name).replace(/\.[a-z0-9]{2,4}$/i, "") : ""; };
  const exTitle = analog ? (matName("print") || matName("student") || "Arbeitsblatt: <Titel des Arbeitsblatts>") + " (auf Papier)"
    : (ctx.sheets || [])[0] ? "Feibeitsblatt: " + ctx.sheets[0].title : matName("student") || "Arbeitsblatt: <Titel des Arbeitsblatts>";
  return [
    "Erstelle eine vollständige Präsentation (16:9) für die folgende Unterrichtsstunde – direkt als **PDF-Datei**, eine Seite je Folie. Eine PowerPoint-Datei brauche ich nicht: " +
      "Die PDF lade ich in der Unterrichtsplattform Unterricks hoch. Dort läuft sie während des Unterrichts am Beamer" +
      (analog ? " (die Schüler:innen dieser Jahrgangsstufe haben im Unterricht keine iPads)" : " und gleichzeitig live und synchron auf den Geräten der Schüler:innen") + "; " +
      "sie führt die Lehrkraft und die Schülerinnen und Schüler Schritt für Schritt durch die gesamte Stunde. Stelle mir die PDF-Datei zum Herunterladen bereit " +
      "(Text als echter Text, nicht als Bild; Querformat, z. B. 33,867 × 19,05 cm). " +
      "Sitzungscode und QR-Code gehören nicht in die PDF: Unterricks zeigt beides selbst, immer mit dem Code der Sitzung, in der die Präsentation gerade läuft (siehe „Unterricks-Codefolie“).",
    "",
    "## Folie 1: gestaltete Titelfolie – ohne Sitzungscode und ohne QR-Code",
    "Startet die Lehrkraft die Präsentation, zeigt Unterricks vor Folie 1 automatisch seine Codefolie mit dem Titel der Sitzung, dem QR-Code zum Schüler-Link der aktuellen Sitzung und – klein – ihrem Sitzungscode – " +
      where + (analog ? " (in dieser Jahrgangsstufe, damit die Schüler:innen die Sitzung zu Hause finden)" : "") + ". Lege dafür keine eigene Folie an. Folie 1 ist die gestaltete Titelfolie der Stunde:",
    "- das Thema bzw. die Leitfrage der Stunde groß, darunter klein das Fach (ohne Klasse und ohne Datum, siehe „Zeitlos gestalten“);",
    "- ein ruhiges, zum Thema passendes Gestaltungselement im Layout der übrigen Folien (z. B. ein Symbol, eine Illustration oder eine Farbfläche);",
    "- kein Sitzungscode, kein QR-Code, keine Adresse von Unterricks und keine Aufforderung, einen Code einzugeben.",
    "",
    "## Sitzungscode noch einmal zeigen: Unterricks-Codefolie",
    "Der Sitzungscode ändert sich mit jeder Sitzung; die Codefolie von Unterricks gibt es in jeder Sitzung und zeigt immer deren Code. Schreibe den Sitzungscode deshalb auf keine Folie – " +
      "auch nicht, wenn du ihn kennst (z. B. aus `get_lesson`) – und zeichne keinen QR-Code zu Unterricks oder zur Sitzung. Wo die Schüler:innen den Sitzungscode noch einmal sehen sollen, setzt du eine " +
      "Unterricks-Codefolie ein: Unterricks erkennt sie beim Hochladen und zeigt im Unterricht an ihrer Stelle – " + where + " – seine Codefolie mit dem Sitzungscode und dem QR-Code der aktuellen Sitzung. " +
      "Eine Unterricks-Codefolie enthält:",
    "- genau diese Zeile als echten Text – unverändert, ohne Anführungszeichen und in einer einzigen Zeile (kein Umbruch, keine Silbentrennung; klein am unteren Rand genügt, im Unterricht ist sie nicht zu sehen): " + CODE_SLIDE_LINE,
    "- darüber höchstens drei kurze Zeilen, die Unterricks wörtlich als Überschrift über den Sitzungscode und den QR-Code setzt (bei Materialfolien die Aufforderung und den Titel des Materials, siehe unten); " +
      "ohne solche Zeilen zeigt Unterricks dort den Titel der Sitzung;",
    "- sonst keinen Text und keine Schrift in Bildern: keine Fußzeile, keine Foliennummer, keinen Code und keinen QR-Code – weiterer Text würde Teil der Überschrift (einzige Ausnahme: die unsichtbare Zeile „" + PHASE_MARK + ": …“, siehe „Phase jeder Folie“). " +
      "Gestalte die Folie trotzdem im Layout der übrigen Folien: In der PDF, die die Schüler:innen nach der Stunde selbst öffnen können, bleibt sie so stehen.",
    analog ? "In dieser Jahrgangsstufe brauchen die Schüler:innen den Code nur zu Hause: Setze höchstens nach der Hausaufgabe eine Unterricks-Codefolie mit der Überschrift „Zu Hause findest du diese Sitzung in Unterricks.“ ein – Materialfolien sind hier gewöhnliche Folien."
      : "Vor Folie 1 brauchst du keine (die zeigt Unterricks ohnehin). Jede Materialfolie mit Material aus Unterricks ist eine Unterricks-Codefolie (siehe unten); weitere setzt du nur dort ein, " +
        "wo der Code wirklich gebraucht wird – z. B. nach der Hausaufgabe mit der Überschrift „Die Hausaufgabe und das Material findest du in Unterricks.“",
    "",
    "## Materialfolien: " + (analog ? "Aufforderung und Titel des Materials (auf Papier)" : "Unterricks-Codefolie mit Aufforderung und Titel des Materials"),
    "Immer wenn die Schüler:innen laut Stundenverlauf mit einem Material arbeiten sollen (Feibeitsblatt, Arbeitsblatt, Text, Link o. Ä.), bekommt dieser Schritt eine Materialfolie. " +
      (analog ? "In dieser Jahrgangsstufe haben die Schüler:innen im Unterricht keine iPads und bekommen das Material auf Papier – die Materialfolie ist deshalb eine gewöhnliche Folie (keine Unterricks-Codefolie) und zeigt (außer der unsichtbaren Zeile „" + PHASE_MARK + ": …“) nur:"
        : "Das Material finden die Schüler:innen in Unterricks – die Materialfolie ist deshalb eine Unterricks-Codefolie (siehe oben) und enthält außer der Zeile „" + CODE_SLIDE_MARK + ": …“ und der unsichtbaren Zeile „" + PHASE_MARK + ": …“ nur:"),
    "- die Aufforderung, mit dem Material zu arbeiten, in ein bis zwei kurzen Sätzen an die Schüler:innen gerichtet (mit Sozialform und – wenn der Stundenverlauf sie nennt – den Aufgaben und der Zeit), " +
      "z. B. „Bearbeitet in Partnerarbeit die Aufgaben 1 bis 3.“;",
    "- den Titel des Materials groß und genau so, wie das Material in Unterricks heißt (siehe „Materialien und weitere Informationen“ unten; ohne Dateiendung wie „.pdf“), mit der Art davor, z. B. „" + exTitle + "“" +
      (analog ? " – ohne QR-Code, ohne Sitzungscode und ohne Hinweis auf Unterricks." : "."),
    ...(analog ? [] : [
      "Unterricks zeigt Aufforderung und Titel dann als Überschrift über dem Sitzungscode und dem QR-Code der aktuellen Sitzung.",
      // Nachtrag 44, Teil 1 (public/reveal.js): Material mit eigener Materialfolie sehen die Schüler:innen erst ab dieser Folie
      MATERIAL_SLIDE_REVEAL,
      "Material, das unten als „von der Lehrkraft auszudrucken“ steht, teilt die Lehrkraft auf Papier aus – in Unterricks sehen die Schüler:innen es nicht. Arbeiten sie in einem Schritt nur mit solchem Material, " +
        "ist die Materialfolie eine gewöhnliche Folie (keine Unterricks-Codefolie): Aufforderung und Titel mit „(auf Papier)“ dahinter, ohne Hinweis auf Unterricks; kommt in Unterricks bereitgestelltes Material dazu, " +
        "bleibt es eine Unterricks-Codefolie, und nur beim ausgedruckten Material steht „(auf Papier)“.",
    ]),
    "Nicht auf die Materialfolie gehören die Aufgaben, Texte und Inhalte des Materials (sie stehen im Material selbst) und Lösungen" + (analog ? "." : " – und auch nicht der Code eines Feibeitsblatts, auch wenn der Stundenverlauf ihn nennt: " +
      "Die Schüler:innen öffnen das Feibeitsblatt in Unterricks, das den Code dabei selbst kopiert; neben dem Sitzungscode, den Unterricks auf der Codefolie zeigt, würden sie zwei Codes leicht verwechseln. " +
      "Notfall-Feibeitsblätter (nur für technische Probleme) nennst du nicht als Material – gemeint ist immer das Feibeitsblatt selbst."),
    analog ? "Steht ein Material, mit dem die Schüler:innen arbeiten sollen, unten nicht als „von der Lehrkraft auszudrucken“, nenne es mir zusätzlich im Chat – dann lege ich es zum Ausdrucken an."
      : "Steht ein Material, mit dem die Schüler:innen arbeiten sollen, unten gar nicht oder nur als Material „nur Lehrkraft“, nenne es mir zusätzlich im Chat – dann stelle ich es in Unterricks bereit.",
    "",
    // Videofolien (Nachtrag 38): Abschnitt aus public/videoslides.js (videoPromptSection) – nur, wenn der Stundenverlauf bzw. die Links der Sitzung YouTube-Videos nennen
    ctx.videoSection ? ctx.videoSection + "\n" : "",
    // Umfragefolien (Nachtrag 46): Abschnitt aus public/polls.js (pollPromptSection) – nicht in Jg. 5/6 (ohne iPads)
    ctx.pollSection ? ctx.pollSection + "\n" : "",
    // Wortwolken- und Textbündelfolien (Nachtrag 54): Abschnitt aus public/collects.js (collectPromptSection) – ebenso nicht in Jg. 5/6 (ohne iPads)
    ctx.collectSection ? ctx.collectSection + "\n" : "",
    // Argumentationswippe und Plenums-Argumente (Nachtrag 70): Abschnitt aus public/wippe.js (wippePromptSection) – ebenso nicht in Jg. 5/6 (ohne iPads)
    ctx.wippeSection ? ctx.wippeSection + "\n" : "",
    "## Zeitlos gestalten",
    "Ziel ist eine zeitlose Präsentation: Sie soll auch in ein paar Jahren noch passen, wenn eine andere Klasse dieses Jahrgangs das Thema lernt. Deshalb steht auf den Folien:",
    "- kein Datum, das sich auf diese Lerngruppe bezieht – kein Datum der Stunde, keine Abgabe- oder Prüfungstermine, keine Wochentage („bis Donnerstag“), kein Schuljahr oder Halbjahr mit Jahreszahl; " +
      "Termine nur bezogen auf den Unterricht: Die Hausaufgabe ist „bis zur nächsten Unterrichtssitzung“ zu erledigen, auch wenn im Stundenverlauf oder bei der Hausaufgabe ein Datum steht;",
    "- nicht die Klasse (z. B. „" + (classShort(ctx.klass) || "8c") + "“) und keine Namen von Schüler:innen oder Lehrkräften – wo eine Angabe nötig ist, nur die Lerngruppe allgemein („" + (groupShort(ctx.klass) || "Jg. 8") + "“);",
    "- Zeitgebundenes (z. B. wer gerade regiert, neueste Zahlen) nicht als „aktuell“ oder „derzeit“, sondern mit Jahreszahl und Quelle („Stand " + new Date().getFullYear() + ": …“); fachliche Jahreszahlen und Daten (z. B. historische Ereignisse) bleiben selbstverständlich;",
    "- kein Sitzungscode und kein QR-Code zur Sitzung: Beides gehört zu einer einzigen Sitzung. Unterricks zeigt es selbst – vor Folie 1 und auf jeder Unterricks-Codefolie, immer mit dem Code der aktuellen Sitzung –, " +
      "so passt die Präsentation unverändert in jede spätere Sitzung.",
    "",
    "## Phase jeder Folie: unsichtbar in der PDF",
    "Am Ende der Stunde markiere ich in Unterricks die zuletzt gezeigte Folie; daran erkennt Unterricks, bis zu welcher Phase die Stunde gekommen ist. Dafür steht auf jeder Folie – auch auf der Titelfolie, " +
      "auf Materialfolien und Unterricks-Codefolien – genau eine Zeile „" + PHASE_MARK + ": 3“ als echter Text in einer Zeile; die Zahl ist die Nummer der Phase im verbindlichen Stundenverlauf unten " +
      "(„**3) …**“), zu der die Folie gehört. Titelfolie und Agenda gehören zur Phase, in der sie zuerst gezeigt werden (meist 1); eine Folie, die zu keiner Phase gehört, bekommt keine Zeile.",
    "- unsichtbar: am besten als unsichtbarer Text (Textdarstellungsmodus 3, z. B. mit reportlab `setTextRenderMode(3)`), sonst sehr klein (höchstens 2 pt) am unteren Rand in genau der Farbe des Hintergrunds an dieser Stelle – nie über anderem Inhalt;",
    "- Unterricks nimmt sie nie in die Überschrift einer Unterricks-Codefolie, und die Schüler:innen sehen sie nicht.",
    "",
    // Nachtrag 64: freie Fläche für ein Foto vom Tafelbild auf jeder Gerüst-Folie (unsichtbare Zeile „Unterricks-Sicherung: Foto x y b h“) – nur Gymnasium wie die
    // Sicherung im Plenum (Nachtrag 63; die Grundschule hat keine Präsentation)
    ctx.subject !== GS_SUBJECT ? tafelPromptSection() + "\n" : null,
    "## Notizen für die Lehrkraft: unsichtbar in der PDF",
    "Schreibe zu jeder Folie Notizen für die Lehrkraft in Stichpunkten: was sie sagt, fragt oder beachtet – Impulse, erwartete Antworten der Schüler:innen, Zeit. " +
      "Unterricks zeigt sie nur der Lehrkraft (in ihrer Präsentationsansicht unter der aktuellen Folie und in einer eigenen PDF mit einer Anmerkungsfolie hinter jeder Folie); die Schüler:innen sehen sie nie.",
    // Nachtrag 42 (Teil 3): je Folie zuerst eine klare Anweisung an die Lehrkraft – Unterricks hebt den Stichpunkt „Lehrkraft: …“ in ihren Anzeigen hervor (noteDoSplit)
    "- Der erste Stichpunkt jeder Folie ist immer eine klare Anweisung an die Lehrkraft und beginnt mit „" + NOTE_DO_LABEL + " “: was sie jetzt tut, kurz und eindeutig, " +
      "z. B. „" + NOTE_DO_LABEL + " Erklärt kurz, was Martin Luther am Ablasshandel kritisiert hat.“ oder „" + NOTE_DO_LABEL + " Startet die Partnerarbeit (10 Min.) und geht herum.“ " +
      "Danach folgen die Hintergründe: was sie sagt oder fragt, erwartete Antworten der Schüler:innen, Zeit. Jede Folie hat also mindestens diesen einen Stichpunkt.",
    "- Was die Lehrkraft mit der Codefolie tut, die Unterricks vor Folie 1 zeigt (z. B. " + (analog ? "kurz sagen, dass die Schüler:innen die Sitzung damit zu Hause finden" : "warten, bis alle die Sitzung geöffnet haben") +
      "), steht als eigener erster Satz in der Anweisung zu Folie 1 – für die Codefolie davor gibt es keinen eigenen Eintrag; Unterricks zeigt der Lehrkraft diese Anweisung schon, solange die Codefolie zu sehen ist.",
    "- Die Anweisung richtet sich nur an die Lehrkraft: Eine Aufforderung an die Schüler:innen (z. B. auf einer Materialfolie) bleibt auf der Folie, die Anweisung „" + NOTE_DO_LABEL + " …“ steht nur in den Notizen.",
    "- Die Notizen stehen nicht auf den Folien: Bette sie als unsichtbaren Dateianhang (eingebettete Datei, EmbeddedFile) namens " + NOTES_FILE + " in die PDF ein – UTF-8, genau in diesem Format: " +
      '{"v":1,"folien":[{"folie":1,"notizen":["' + NOTE_DO_LABEL + ' …","…"]},{"folie":2,"notizen":["' + NOTE_DO_LABEL + ' …"]}]}',
    "- „folie“ ist die Seitenzahl in der PDF (die Titelfolie ist 1, jede Seite zählt – auch Unterricks-Codefolien, die ebenfalls Notizen bekommen); je Folie 1 bis " + NOTES_LIMITS.items +
      " Stichpunkte (der erste ist die Anweisung „" + NOTE_DO_LABEL + " …“) mit je höchstens " + NOTES_LIMITS.chars + " Zeichen, reiner Text ohne Markdown und ohne Zeilenumbruch.",
    "- So geht es z. B. mit Python und pypdf: `writer = PdfWriter(clone_from=\"praesentation.pdf\")`, `writer.add_attachment(\"" + NOTES_FILE + "\", json.dumps(notizen, ensure_ascii=False).encode(\"utf-8\"))`, " +
      "`writer.write(\"praesentation.pdf\")`.",
    "- Keine Notizen als Kommentare, Anmerkungen oder Sprechblasen auf den Seiten und nicht in den Dokumenteigenschaften – nur als dieser Dateianhang. " +
      "Das gilt besonders für die Anweisungen „" + NOTE_DO_LABEL + " …“: nie auf einer Folie, auch nicht als unsichtbarer, weißer oder winziger Text, nie in der Zeile „" + PHASE_MARK + ": …“ " +
      "(dort steht nur die Nummer der Phase) oder in der Zeile „" + CODE_SLIDE_MARK + ": …“ und nie in Titel, Betreff oder Stichwörtern der PDF – die Schüler:innen dürfen sie niemals sehen.",
    "- Kannst du keine Datei einbetten, gib die Notizen am Ende deiner Antwort als einen einzigen JSON-Block in genau diesem Format aus (```json … ```) – die Lehrkraft fügt ihn in Unterricks ein („JSON aus dem Chat einfügen“).",
    "",
    "## Rahmendaten",
    "- Fach: " + subjectName(ctx.subject),
    "- Klasse/Kurs: " + classShort(ctx.klass) + " – " + gradeInfo(ctx.klass).text,
    "- Thema: " + (L.topic || L.title || "(siehe Stundenverlauf)"),
    "- Dauer: " + (L.durationMin ? L.durationMin + " Minuten" : "(nicht angegeben)"),
    "",
    "## Verbindlicher Stundenverlauf (aktueller Schulportal-Eintrag der Lehrkraft – genau diese Fassung gilt, auch wenn ältere Planungen abweichen)",
    "Formatierung im Text: **…** = fett, ~~…~~ = kursiv (Titel, Leitfragen, Codes), __…__ = unterstrichen (Aufforderung an mich, auf Material zurückzugreifen, das nur ich habe), Zeilen mit „- “ = Stichpunkte, „--> Nächste Stunde“ = ab hier folgt der Teil für die nächste Stunde.",
    "<<<",
    removeStops(portalText).trim(),
    ">>>",
    L.homework ? "\nHausaufgabe (als letzte Inhaltsfolie zeigen – zu erledigen „bis zur nächsten Unterrichtssitzung“, ohne Datum; danach darf eine Unterricks-Codefolie folgen): " + clip(L.homework, 3000) : "",
    "",
    "## Materialien und weitere Informationen",
    lessonContext(ctx, { portal: false, materialText: true, materialMax: 5000 }).split("\n").filter((l) => /^(- |  |Vorhandene|Feibeitsbl|Ideen|Präsentation)/.test(l)).join("\n") || "(keine)",
    "",
    ctx.unitText ? "## Einordnung in die Unterrichtseinheit\n" + ctx.unitText + "\n" : "",
    "## Didaktische und methodische Überlegungen aus der Planung",
    developed ? clip(developed, 20000) : "(keine weiteren)",
    "",
    "## Anforderungen an die Präsentation",
    "- Aufbau genau entlang des verbindlichen Stundenverlaufs: Folie 1 ist die Titelfolie (siehe oben; die Codefolie davor zeigt Unterricks), dann eine kurze Stundenübersicht (Agenda), dann für jede Phase mindestens eine Folie in derselben Reihenfolge und Nummerierung; Phasen nach „--> Nächste Stunde“ als eigener, klar markierter Abschnitt am Ende.",
    "- Jede Arbeitsphase bekommt eine Auftragsfolie: Arbeiten die Schüler:innen dabei mit Material, ist das die Materialfolie (siehe oben); sonst Arbeitsauftrag mit Operatoren, " +
      "Sozialform (Einzel-, Partner-, Gruppenarbeit, Plenum) als Symbol und Wort, Zeitvorgabe in Minuten und erwartetes Ergebnis.",
    "- Leitfragen, Diskussionsfragen und Impulse groß und gut lesbar; Feibeitsblätter und anderes Material nur mit ihrem Titel auf der Materialfolie; " + (ctx.videoSection ? "YouTube-Videos nur als Videofolie (siehe oben); andere " : "") + "Links, die nicht als Material in Unterricks stehen, " +
      "als kurze Adresse (einen eigenen QR-Code dazu nur deutlich getrennt und mit seinem Ziel beschriftet – nie auf einer Unterricks-Codefolie –, damit ihn niemand mit dem QR-Code zur Sitzung verwechselt).",
    "- Sicherungsfolien (Tafelbild/Ergebnis), die zunächst leer bzw. mit Lücken beginnen und auf einer Folgefolie die Musterlösung zeigen – keine Lösungen vor den Arbeitsphasen.",
    // Nachtrag 63: zu jeder Arbeitsphase Gerüst- und Ergebnis-Folie für die Besprechung im Plenum, mit Hinweis in den Notizen der Lehrkraft (nur Gymnasium –
    // die Grundschule hat keine Präsentation, ruft diesen Prompt also nie auf)
    ctx.subject !== GS_SUBJECT ? "- " + plenumSlidesRule(analog) : null,
    "- Gestaltung für den Beamer: hoher Kontrast, Schrift mindestens 24 pt (Fließtext) bzw. 36 pt (Überschriften), höchstens 6 Zeilen pro Folie (die Zeile „" + CODE_SLIDE_MARK + ": …“ zählt nicht mit und darf kleiner sein), " +
      "ruhiges einheitliches Layout; keine Animationen oder Übergänge (PDF) – was nacheinander erscheinen soll, kommt auf aufeinanderfolgende Folien.",
    "- Altersgerechte Sprache für " + gradeInfo(ctx.klass).text + "; fachlich korrekt; keine erfundenen Quellen, Zitate oder Statistiken (wo nötig: eine gekennzeichnete Lücke mit Hinweis für die Lehrkraft).",
    "- Hinweise für die Lehrkraft je Folie – zuerst die Anweisung „" + NOTE_DO_LABEL + " …“, dann Impulse, Zeit, Erwartungen – gehören in die Notizen (unsichtbarer Dateianhang " + NOTES_FILE + ", siehe „Notizen für die Lehrkraft“) – nicht auf die Folien.",
    "- Benenne die Datei sinnvoll und ebenfalls ohne Klasse und Datum, z. B. „" + (groupShort(ctx.klass) || "Jahrgang").replace(/\.?\s+/g, "-") + "_" + subjectName(ctx.subject).replace(/\s+/g, "-") + "_" + (L.topic || L.title || "Stunde").replace(/[^\wÄÖÜäöüß-]+/g, "-").slice(0, 40) + ".pdf“." +
      connectorHint(ctx).replace("speichere deine Ergebnisse auf Wunsch der Lehrkraft direkt mit `save_schulportal_entry`, `add_material_pdf` (Material als gestaltete HTML-Seite, Unterricks druckt sie als PDF) bzw. `propose_feibeitsblatt` in der Plattform",
        "verändere den Schulportal-Eintrag dabei nicht; die Notizen für die Lehrkraft gehören in die PDF (Dateianhang " + NOTES_FILE + "), nicht als eigenes Material in die Sitzung"),
  ].filter((l) => l !== null && l !== undefined).join("\n").replace(/\n{3,}/g, "\n\n");
}

/* ---------- JSON aus KI-Antworten herauslösen ---------- */
export function extractJsonObject(text) {
  const s = String(text == null ? "" : text);
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  const cand = fence ? fence[1] : s;
  const start = cand.indexOf("{");
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < cand.length; i++) {
    const ch = cand[i];
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === "\"") inStr = false; continue; }
    if (ch === "\"") inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) { try { return JSON.parse(cand.slice(start, i + 1)); } catch { return null; } } }
  }
  return null;
}

/* ---------- Vorschläge für die Checkliste (intern „solution“, so heißt das Feld im Feibeitsblatt; bis 03.12.2026 „Auftrag an die KI“) ----------
 * Er ist keine Musterlösung, sondern sagt der korrigierenden KI des Feibeitsblatts, worauf sie bei der Rückmeldung achten soll. Das
 * Feibeitsblatt kennt den Jahrgang nicht – deshalb steht die altersgemäße Erwartung im Auftrag selbst (Wunsch der Lehrkraft vom 10.11.2026). */
export const AGE_MARK = "Altersgemäße Erwartung";
export const KI_AUFTRAG_MAX = 8000;   // Grenze des Feibeitsblatts für den Auftrag an die KI
/* Nur ein Maßstab, keine zusätzliche Anforderung: maßgeblich bleibt, was Aufgabe und Operator verlangen (sonst verlangte die KI z. B. eine
   Begründung, wo nur „nennen“ gefragt ist, oder die Checkliste bekäme Punkte wie „Du antwortest in eigenen Worten“). */
export function ageExpectation(klass) {
  const g = gradeInfo(klass);
  if (!g.stufe) return "";
  const who = g.halfYear === "E" ? "Einführungsphase, Jahrgangsstufe 11" : g.halfYear ? g.halfYear + ", " + (g.level === "LK" ? "Leistungskurs" : "Grundkurs") : "Jahrgangsstufe " + g.stufe;
  const age = (a) => "Die Schüler:innen sind etwa " + a + " bis " + (a + 1) + " Jahre alt: ";
  const t = g.stufe <= 6 ? age(g.stufe + 5) + "Einfache, richtige Aussagen in eigenen Worten sind hier eine gute Leistung; erwarte keine Fachsprache."
    : g.stufe <= 8 ? age(g.stufe + 5) + "Einfache, richtige Aussagen in eigenen Worten sind eine gute Leistung; wo eine Begründung oder ein Urteil verlangt ist, genügt ein nachvollziehbarer Grund. " +
      "Erwarte keine vollständige, fachlich ausdifferenzierte Lösung und keine Fachsprache der Oberstufe, und nenne nur Verbesserungen, die in diesem Alter erreichbar sind."
    : g.stufe <= 10 ? age(g.stufe + 5) + "Erste Fachbegriffe und – wo verlangt – nachvollziehbare Begründungen sind eine gute Leistung; Abwägen und Differenzieren genügen in Ansätzen. Lege keine Maßstäbe der Oberstufe an."
    : g.halfYear === "E" ? "Fachbegriffe und – wo verlangt – begründete Zusammenhänge und eigene Urteile in Ansätzen sind eine gute Leistung; das Abiturniveau ist noch nicht der Maßstab."
    : g.level === "LK" ? "Maßstab ist das erhöhte Niveau der Abiturprüfung: fachsprachlich präzise und differenziert; wo ein Urteil verlangt ist, ein eigenständiges, begründetes Urteil."
    : "Maßstab ist das grundlegende Niveau der Abiturprüfung: fachlich korrekt, strukturiert und – wo verlangt – begründet; verlange keine Tiefe auf Leistungskurs-Niveau.";
  return AGE_MARK + " (" + who + "): Das legt nur das Anspruchsniveau fest und ist keine zusätzliche Anforderung und kein eigener Prüfpunkt – maßgeblich ist, " +
    "was Aufgabe und Operator verlangen. " + t;
}
let autoAge = null;   // alle automatisch erzeugten Absätze (jeder Lerngruppe) – sie werden beim Wiederverwenden durch den passenden ersetzt
const isAutoAge = (p) => (autoAge ||= new Set(ALL_CLASSES.map(ageExpectation).filter(Boolean))).has(String(p).trim());
/* Auftrag + altersgemäße Erwartung der Lerngruppe, genau ein Absatz: ein automatisch erzeugter (auch einer anderen Lerngruppe, z. B. aus
   einer Sitzungsdatei) wird ersetzt, einer, den die Lehrkraft geändert hat, bleibt. Leer – oder nur noch der automatische Absatz – bleibt
   leer (= kein KI-Feedback zu dieser Aufgabe). Höchstens KI_AUFTRAG_MAX Zeichen (gekürzt wird der Text der Lehrkraft, nie der Absatz). */
export function withAgeExpectation(solution, klass) {
  let body = String(solution == null ? "" : solution).split(/\n[ \t]*\n/).filter((p) => !isAutoAge(p)).join("\n\n").trim();
  const a = ageExpectation(klass);
  if (!body) return "";
  if (!a || body.includes(AGE_MARK)) return body.slice(0, KI_AUFTRAG_MAX);
  const room = KI_AUFTRAG_MAX - a.length - 2;
  if (body.length > room) body = body.slice(0, room).trimEnd();
  return body + "\n\n" + a;
}
/* Nachtrag 67: Seit dem 03.12.2026 heißt das Feld im Feibeitsblatt „Vorschläge für die Checkliste“ – die Jahrgangsstufe geht mit der Checkliste (grade) ins
   Feibeitsblatt, der automatische Absatz „Altersgemäße Erwartung“ gehört nicht mehr hinein: ohne ihn (auch aus älteren Entwürfen), was die Lehrkraft schrieb, bleibt */
export const withoutAgeExpectation = (solution) => String(solution == null ? "" : solution).split(/\n[ \t]*\n/).filter((p) => !isAutoAge(p)).join("\n\n").trim();
/* Vorschläge für die Checkliste einer Aufgabe beim Anlegen: was die Lehrkraft schrieb – sonst die Punkte der Checkliste aus dem Entwurf (als Stichpunkte), damit das
   Feibeitsblatt sie auch bei den Vorschlägen zeigt; bei der Weltkarte nie */
export function fbSuggestions(t) {
  if (t && t.answer && t.answer.type === "map") return "";
  const own = withoutAgeExpectation(t && t.solution);
  if (own) return own.slice(0, KI_AUFTRAG_MAX);
  const pts = t && Array.isArray(t.checklist) ? t.checklist.map((p) => String(p || "").trim()).filter(Boolean) : [];
  return pts.map((p) => "- " + p).join("\n").slice(0, KI_AUFTRAG_MAX);
}
/* liefert eine KI trotzdem eine Musterlösung („Musterlösung: …“), wird daraus ein Auftrag: sinngemäß statt wörtlich.
   Nur für Entwürfe von KI und Connector – was die Lehrkraft schreibt, wird nie umgeschrieben (der Editor warnt nur). */
const SOLUTION_RE = /^\s*(?:mögliche\s+|beispielhafte\s+)?(?:muster)?(?:lösung|antwort)(?:svorschlag)?\s*:\s*/i;
export const looksLikeSolution = (text) => SOLUTION_RE.test(String(text || "")) && !/nicht\s+(?:verraten|vorsagen|nennen)/i.test(String(text || ""));
export function kiAuftragText(text) {
  const t = String(text == null ? "" : text).trim(), m = SOLUTION_RE.exec(t);
  return m && looksLikeSolution(t) && t.length > m[0].length ? "Achte darauf, ob die Antwort diese Inhalte sinngemäß enthält – eigene Worte genügen, nicht wörtlich: " + t.slice(m[0].length) : t;
}

/* Feibeitsblatt-Entwurf (aus KI oder Connector) in eine einheitliche Form bringen */
/* opt.fromAi: Entwurf von einer KI oder vom Connector – eine als „Musterlösung: …“ gelieferte Antwort wird zum Auftrag (kiAuftragText) */
/* Bilder, PDF-Dateien und YouTube-Videos einer Aufgabe im Feibeitsblatt-Entwurf (Nachtrag 37): Bilder und PDFs sind Dateien DER SITZUNG (Kennung der
   Unterricks-Datei, file), Unterricks überträgt sie beim Anlegen ins Feibeitsblatt; Videos nur von YouTube (Kennung, Startsekunde, Titel – nie eine
   Adresse). Grenzen wie im Feibeitsblatt (LIMITS imagesPerTask, filesPerTask, videosPerTask, imageAlt, videoTitle, fileBytes, sheetFileBytes; 24 Bilder
   ≈ sheetImageBytes 12 MB bei höchstens 500 KB je verkleinertem Bild). */
export const FB_MEDIA = { imagesPerTask: 5, filesPerTask: 3, videosPerTask: 3, imagesPerSheet: 24, imageAlt: 200, videoTitle: 120, videoStartMax: 86400,
  fileBytes: 6 * 1024 * 1024, sheetFileBytes: 20 * 1024 * 1024 };
const FB_FILE_RE = /^[a-f0-9]{16}$/, FB_YT_RE = /^[A-Za-z0-9_-]{11}$/;
const fbLine = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
/* Medien einer Aufgabe (fremde Daten: Entwurf, gespeicherter Stand) → {images?, files?, videos?}; doppelte Einträge entfallen */
export function fbTaskMedia(t) {
  const seen = new Set(), once = (k) => !seen.has(k) && !!seen.add(k);
  const list = (k) => (t && Array.isArray(t[k]) ? t[k] : []);
  const images = list("images").filter((m) => m && FB_FILE_RE.test(String(m.file || "")) && once("i" + m.file)).slice(0, FB_MEDIA.imagesPerTask)
    .map((m) => { const alt = fbLine(m.alt, FB_MEDIA.imageAlt); return { file: String(m.file), mode: m.mode === "thumb" ? "thumb" : "inline", ...(alt ? { alt } : {}) }; });
  const files = list("files").filter((m) => m && FB_FILE_RE.test(String(m.file || "")) && once("f" + m.file)).slice(0, FB_MEDIA.filesPerTask).map((m) => ({ file: String(m.file) }));
  const videos = list("videos").filter((v) => v && FB_YT_RE.test(String(v.id || ""))).map((v) => {
    const title = fbLine(v.title, FB_MEDIA.videoTitle);
    return { id: String(v.id), ...(Number.isInteger(v.start) && v.start > 0 && v.start < FB_MEDIA.videoStartMax ? { start: v.start } : {}), ...(title ? { title } : {}) };
  }).filter((v) => once("v" + v.id + "|" + (v.start || 0))).slice(0, FB_MEDIA.videosPerTask);
  return { ...(images.length ? { images } : {}), ...(files.length ? { files } : {}), ...(videos.length ? { videos } : {}) };
}
export const fbMediaCount = (tasks) => (tasks || []).reduce((n, t) => n + ((t.images || []).length + (t.files || []).length + (t.videos || []).length), 0);

/* Vorgaben einer Tabelle (Feibeitsblatt answer.cells, Wunsch der Lehrkraft vom 26.11.2026): je Zeile so viele Texte wie Spalten, "" = offene
   Zelle; im Feibeitsblatt für die Schüler:innen gesperrt. Grenzen wie dort (je Zelle 200, zusammen 3000 Zeichen, höchstens 30 Zeilen; „|“ → „/“,
   einzeilig); leere Zeilen am Ende entfallen. Mindestens eine Zelle muss offen bleiben – sind alle vorgegeben, kommt eine Zeile dazu (bei 30
   Zeilen entfällt die Vorgabe der letzten). → {cells | null, rows} */
export const FB_PREFILL = { cell: 200, total: 3000, rows: 30 };
export function fbPrefill(raw, nCols, rows) {
  if (!Array.isArray(raw) || !nCols) return { cells: null, rows };
  let total = 0;
  const cells = raw.slice(0, FB_PREFILL.rows).map((r) => Array.from({ length: nCols }, (_, k) => {
    let t = Array.isArray(r) && typeof r[k] === "string" ? r[k].normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\|/g, "/").replace(/\s+/g, " ").trim().slice(0, FB_PREFILL.cell) : "";
    if (total + t.length > FB_PREFILL.total) t = "";
    total += t.length;
    return t;
  }));
  while (cells.length && !cells[cells.length - 1].some(Boolean)) cells.pop();
  if (!cells.length) return { cells: null, rows };
  rows = Math.min(FB_PREFILL.rows, Math.max(rows, cells.length));
  if (rows === cells.length && cells.every((r) => r.every(Boolean))) { if (rows < FB_PREFILL.rows) rows++; else cells.pop(); }
  return { cells: cells.length ? cells : null, rows };
}
/* Lückentext (Feibeitsblatt answer {type:"gap"}, Wunsch der Lehrkraft vom 29.11.2026): Text mit den Lösungen in eckigen Klammern, weitere richtige
   Wörter (Synonyme) mit „|“ – „Paris ist eine [Großstadt|Metropole].“ Zwei Varianten, die die planende KI mit der Lehrkraft nach der Schwierigkeit
   abwägt: "bank" (mit Bausteinen: die Schüler:innen setzen vorgegebene Wörter ein, optional Ablenker) und "free" (ohne Vorgaben: sie finden die Wörter
   selbst; Wörter mit gleicher Bedeutung gelten auch). fbGapParse = gapParse im Feibeitsblatt (Block GAP, in public/fbanalog.js übernommen – der Test
   vergleicht beide); Grenzen wie dort. Im Entwurf: {type:"gap", mode:"bank"|"free"|"", text, extra?} – das Anlegen (fbclient.js) baut daraus
   {parts, gaps}. */
export const FB_GAP = { count: 40, text: 4000, word: 80, alts: 5, extra: 20 };
const fbGapClean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim()
  .replace(/\[/g, "(").replace(/\]/g, ")").replace(/\|/g, "/").slice(0, n);
export function fbGapParse(src, bank) {
  const s = String(src == null ? "" : src).replace(/\r\n?/g, "\n"), parts = [], gaps = [];
  let cur = "", i = 0, total = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "]") return { error: "Eine „]“ steht ohne „[“ davor – Lücken stehen in eckigen Klammern, z. B. [Paris]." };
    if (c !== "[") { cur += c; i++; continue; }
    const e = s.indexOf("]", i + 1), o = s.indexOf("[", i + 1), k = gaps.length + 1;
    if (e < 0) return { error: `Lücke ${k} ist nicht geschlossen – zu jeder „[“ gehört eine „]“.` };
    if (o >= 0 && o < e) return { error: `In Lücke ${k} steht eine weitere „[“ – Lücken lassen sich nicht ineinander schachteln.` };
    const raw = s.slice(i + 1, e).split("|").map((w) => fbGapClean(w, 1000)), words = [];
    for (const w of raw) if (w && !words.some((x) => x.toLowerCase() === w.toLowerCase())) words.push(w);
    if (!words.length) return { error: `Lücke ${k} ist leer – schreiben Sie das richtige Wort in die Klammern, z. B. [Paris].` };
    if (words.some((w) => w.length > FB_GAP.word)) return { error: `Lücke ${k}: Ein Wort ist zu lang (höchstens ${FB_GAP.word} Zeichen).` };
    if (bank && words.length > 1) return { error: `Lücke ${k}: Mit Bausteinen gibt es je Lücke genau ein richtiges Wort – weitere Wörter mit „|“ nur ohne Vorgaben.` };
    if (words.length - 1 > FB_GAP.alts) return { error: `Lücke ${k}: Höchstens ${FB_GAP.alts} weitere richtige Wörter.` };
    parts.push(cur); total += cur.length + words.join("").length; cur = "";
    gaps.push({ a: words[0], alts: words.slice(1) });
    i = e + 1;
  }
  parts.push(cur); total += cur.length;
  if (!gaps.length) return { error: "Der Lückentext braucht mindestens eine Lücke – setzen Sie das fehlende Wort in eckige Klammern, z. B. [Paris]." };
  if (gaps.length > FB_GAP.count) return { error: `Der Lückentext hat zu viele Lücken (${gaps.length}, höchstens ${FB_GAP.count}).` };
  if (total > FB_GAP.text) return { error: `Der Lückentext ist zu lang (höchstens ${FB_GAP.text.toLocaleString("de-DE")} Zeichen).` };
  return { parts, gaps };
}
// Ablenker (Liste oder Text mit Komma/Semikolon/Zeilenumbruch) → bereinigte Liste ohne Doppelte, höchstens FB_GAP.extra
export const fbGapExtras = (v) => {
  const out = [];
  for (const x of Array.isArray(v) ? v : String(v == null ? "" : v).split(/[,;\n]+/)) { const w = fbGapClean(x, FB_GAP.word); if (w && !out.includes(w)) out.push(w); }
  return out.slice(0, FB_GAP.extra);
};
// Hinweis für die planende KI (Connector und „Feibeitsblatt mit KI entwerfen“)
export const FB_GAP_HINT = "Lückentext: variante \"bausteine\" (leichter: die Schüler:innen setzen vorgegebene Wörter in die Lücken ein; optional falsche " +
  "Bausteine als \"ablenker\") oder \"frei\" (schwerer: sie finden die Wörter selbst) – nach der Schwierigkeit, wie mit der Lehrkraft abgewogen. " +
  "Schreib den Text mit der Lösung jeder Lücke in eckigen Klammern: „Paris ist die [Hauptstadt] Frankreichs.“ Bei \"frei\" gelten auch Synonyme und Wörter mit gleicher " +
  "Bedeutung als richtig – hänge passende Synonyme mit „|“ an (z. B. [Großstadt|Metropole], höchstens 5); die korrigierende KI erkennt darüber hinaus weitere Wörter mit " +
  "gleicher Bedeutung. Bei \"bausteine\" je Lücke genau ein Wort. Je Lücke ein Wort oder eine kurze Wortgruppe, höchstens 40 Lücken. Eine Checkliste braucht der " +
  "Lückentext nicht (die KI bekommt die Lösungen automatisch). Die Schüler:innen sehen die Lösungen nicht; beurteilt wird über das KI-Feedback.";
/* Infokästen vor und hinter Aufgaben (Feibeitsblatt before/after, Wunsch der Lehrkraft vom 01.12.2026): Texte der Lehrkraft zwischen den Aufgaben –
   Einleitung, Hinweise zu einem Teil des Blattes, Überleitung, Schlusswort –, keine Aufgaben. Im Entwurf je Aufgabe before: [{title, text, color}]
   (vor dieser Aufgabe) und auf Blattebene after (nach der letzten); text wie das Material (**fett**, Links), color "" (dieselbe Fläche wie die
   Aufgaben) oder red/orange/yellow/green/blue. Vom Konnektor: infokaesten_davor / infokaesten_ende mit titel, text und farbe (rot, orange, gelb, gruen,
   blau); die ersten Namen textfelder_davor / textfelder_ende (bis zur Umbenennung am selben Tag) gelten weiter. Grenzen wie im Feibeitsblatt: Titel 120,
   Text 4000 Zeichen, höchstens 20 je Blatt. Das Anlegen (fbclient.js) baut daraus die Läufe. */
export const FB_BOX = { perSheet: 20, title: 120, text: 4000 };
export const FB_BOX_COLORS = [["red", "rot", "Rot"], ["orange", "orange", "Orange"], ["yellow", "gelb", "Gelb"], ["green", "gruen", "Grün"], ["blue", "blau", "Blau"]];
export const fbBoxColor = (c) => { const v = String(c == null ? "" : c).trim().toLowerCase().replace(/ü/g, "ue"); const hit = FB_BOX_COLORS.find(([en, de]) => v === en || v === de); return hit ? hit[0] : ""; };
// ein Infokasten (Entwurf, Konnektor oder gespeichert) → {title, text, color} | null (ohne Titel und Text); where: Stelle für Meldungen an die planende KI
export function fbBox(raw, opt = {}, where = "") {
  if (!raw || typeof raw !== "object") return null;
  const t0 = raw.titel != null ? raw.titel : raw.title, x0 = raw.text != null ? raw.text : raw.body;
  const title = fbLine(t0, FB_BOX.title + 1), text = String(typeof x0 === "string" ? x0 : "").replace(/\r\n?/g, "\n").trim();
  if (opt.fromAi) {
    if (title.length > FB_BOX.title) throw new Error("Infokasten " + where + ": Der Titel ist zu lang (höchstens " + FB_BOX.title + " Zeichen).");
    if (text.length > FB_BOX.text) throw new Error("Infokasten " + where + ": Der Text ist zu lang (höchstens " + FB_BOX.text + " Zeichen).");
    const f = raw.farbe != null ? raw.farbe : raw.color;
    if (f != null && f !== "" && !fbBoxColor(f)) throw new Error("Infokasten " + where + ": Die Farbe ist ungültig – erlaubt sind rot, orange, gelb, gruen und blau (ohne farbe: wie die Aufgaben).");
  }
  if (!title && !text) return null;
  return { title: title.slice(0, FB_BOX.title), text: text.slice(0, FB_BOX.text + 2000), color: fbBoxColor(raw.farbe != null ? raw.farbe : raw.color) };
}
export const fbBoxes = (list, opt = {}, where = "") => (Array.isArray(list) ? list : []).slice(0, FB_BOX.perSheet + 1).map((b) => fbBox(b, opt, where)).filter(Boolean);
export const fbBoxCount = (d) => ((d && d.tasks) || []).reduce((n, t) => n + ((t.before || []).length), 0) + ((d && d.after) || []).length;
/* Infokästen im Entwurfs-Editor (Nachtrag 62, Entscheidung der Lehrkraft „ganz bearbeiten“ – auch die Stelle ändern). Stellen 0 … n bei n Aufgaben:
   j < n = vor Aufgabe j+1 (tasks[j].before), j = n = nach der letzten Aufgabe (after) – dieselbe Datenform wie im gespeicherten Entwurf. Die Funktionen
   ändern den Entwurf d = {tasks, after} an Ort und Stelle, lassen leere Listen weg und behalten jedes Infokasten-Objekt (der Editor findet es danach
   wieder und gibt seinem Bedienelement den Fokus). */
export const fbBoxWhere = (j, n) => (j < n ? "vor Aufgabe " + (j + 1) : "nach der letzten Aufgabe");
const boxSlot = (d, j) => (j < d.tasks.length ? d.tasks[j].before : d.after) || [];
const setBoxSlot = (d, j, list) => { const o = j < d.tasks.length ? d.tasks[j] : d, key = j < d.tasks.length ? "before" : "after"; if (list.length) o[key] = list; else delete o[key]; };
// alle Infokästen in der Reihenfolge des Blattes: [{box, j (Stelle), k (Platz an der Stelle)}]
export function fbBoxOrder(d) { const out = []; for (let j = 0; j <= d.tasks.length; j++) boxSlot(d, j).forEach((box, k) => out.push({ box, j, k })); return out; }
// ↑/↓ gesperrt? Ganz oben = der erste vor Aufgabe 1, ganz unten = der letzte nach der letzten Aufgabe (davor geht ↓ an der letzten Aufgabe vorbei)
export const fbBoxFirst = (d, b) => boxSlot(d, 0)[0] === b;
export const fbBoxLast = (d, b) => { const l = boxSlot(d, d.tasks.length); return l[l.length - 1] === b; };
// ein Schritt nach oben (dir −1) bzw. unten (+1) in der Reihenfolge des Blattes; an einer Aufgabe vorbei wechselt er die Stelle (ans Ende der vorigen
// bzw. an den Anfang der nächsten) → verschoben?
export function fbBoxStep(d, b, dir) {
  const at = fbBoxOrder(d).find((x) => x.box === b);
  if (!at) return false;
  const list = boxSlot(d, at.j).slice(), k2 = at.k + (dir < 0 ? -1 : 1);
  if (k2 >= 0 && k2 < list.length) { list[at.k] = list[k2]; list[k2] = b; setBoxSlot(d, at.j, list); return true; }
  const to = at.j + (dir < 0 ? -1 : 1);
  if (to < 0 || to > d.tasks.length) return false;
  list.splice(at.k, 1); setBoxSlot(d, at.j, list);
  setBoxSlot(d, to, dir < 0 ? boxSlot(d, to).concat([b]) : [b].concat(boxSlot(d, to)));
  return true;
}
// „Stelle“: ans Ende der Stelle to, also direkt vor Aufgabe to+1 bzw. ganz ans Ende (wie „Stelle“ im Feibeitsblatt) → verschoben?
export function fbBoxPlace(d, b, to) {
  const at = fbBoxOrder(d).find((x) => x.box === b);
  if (!at || !Number.isInteger(to) || to < 0 || to > d.tasks.length || to === at.j) return false;
  const list = boxSlot(d, at.j).slice(); list.splice(at.k, 1); setBoxSlot(d, at.j, list);
  setBoxSlot(d, to, boxSlot(d, to).concat([b]));
  return true;
}
// Aufgabe i um einen Platz verschieben (dir −1/+1): nur die Aufgaben tauschen, die Infokästen bleiben an ihrer Stelle im Blatt (die Einleitung vor
// Aufgabe 1 bleibt oben, ein Infokasten „vor Aufgabe 2“ steht danach vor der Aufgabe, die jetzt die zweite ist) → verschoben?
export function fbTaskMove(d, i, dir) {
  const k = i + (dir < 0 ? -1 : 1);
  if (!d.tasks[i] || !d.tasks[k]) return false;
  const bi = boxSlot(d, i), bk = boxSlot(d, k);
  [d.tasks[i], d.tasks[k]] = [d.tasks[k], d.tasks[i]];
  setBoxSlot(d, i, bi); setBoxSlot(d, k, bk);
  return true;
}
// Aufgabe i entfernen: ihre Infokästen davor bleiben und rücken vor die nächste Aufgabe (bzw. nach der letzten Aufgabe – vor die Infokästen dort)
export function fbTaskRemove(d, i) {
  if (!d.tasks[i]) return false;
  const keep = boxSlot(d, i);
  d.tasks.splice(i, 1);
  if (keep.length) setBoxSlot(d, i, keep.concat(boxSlot(d, i)));
  return true;
}
// Hinweis für die planende KI (Konnektor und „Feibeitsblatt mit KI entwerfen“)
export const FB_BOX_HINT = "Infokästen (optional) stehen zwischen den Aufgaben und sind keine Aufgaben – z. B. eine kurze Einleitung, eine Überschrift für einen Teil " +
  "des Blattes (titel), ein Hinweis zum Vorgehen oder ein Schlusswort: infokaesten_davor an einer Aufgabe (vor ihr) bzw. infokaesten_ende (nach der letzten Aufgabe), " +
  "je Infokasten titel (groß und fett, optional, höchstens 120 Zeichen) und/oder text (kleiner, **fett** und Links wie im Material, höchstens 4000 Zeichen) und farbe " +
  "(optional: rot, orange, gelb, gruen oder blau als zarter Hintergrund – ohne farbe dieselbe Fläche wie die Aufgaben); höchstens 20 je Blatt. Einsetzen, wo sie helfen " +
  "(nicht bei jedem Blatt), farbe nur für besondere Hinweise; " +
  "die korrigierende KI liest sie als Zusammenhang mit – also nichts hineinschreiben, was geheim bleiben muss.";
// Nachtrag 62 (Entscheidungen der Lehrkraft vom 01.12.2026: Claude setzt Infokästen von sich aus ein, wo sie helfen; Farbe sparsam): Baustein für die
// Prompts „Stunde mit Claude planen“ (nach FB_IMAGE_PLAN) und Selbstlern-Phase (Station Feibeitsblatt) – Ich-Form wie die Prompts
export const FB_BOX_PLAN = "Zwischen den Aufgaben eines Feibeitsblatts können Infokästen stehen (Titel groß und fett, Text mit **fett** und Links; keine Aufgaben): " +
  "Setze sie von dir aus ein, wo sie helfen – z. B. eine kurze Einleitung oder Situation vor Aufgabe 1, ein Hinweis oder Tipp, eine Überleitung zwischen zwei Teilen " +
  "oder ein Schlusswort –, aber nicht bei jedem Blatt und nicht statt Material. Lege sie selbst mit `infokaesten_davor` (an der Aufgabe, vor der sie stehen) bzw. " +
  "`infokaesten_ende` in `propose_feibeitsblatt` an, statt mich zu bitten, sie anzulegen, oder ihren Text in eine Aufgabenstellung zu schreiben. Farbe sparsam: meist " +
  "keine, nur für einen besonderen Hinweis (z. B. gelb für einen Tipp).";

/* ---------- Checkliste und Lösungsteil im Feibeitsblatt-Entwurf (Nachtrag 66, Wunsch der Lehrkraft vom 02.12.2026) ----------
 * Das KI-Feedback des Feibeitsblatts gleicht die Antworten nur noch mit der bestätigten Checkliste ab – ohne sie gibt es zu Text- und Tabellenaufgaben
 * keines. Nach der Abgabe bekommen die Schüler:innen eine Lösungs-PDF mit der Checkliste, einer Musterlösung je Aufgabe, „Informationen zur Sachlage“
 * und bis zu 8 Fachbegriffen (Lösungsteil). Claude plant beides gleich mit (propose_feibeitsblatt: checkliste, musterloesung je Aufgabe; sachlage,
 * fachbegriffe am Blatt), Unterricks überträgt es beim Anlegen (PUT …/checklist und …/solution des Feibeitsblatts – mit dem Anlegen bestätigt).
 * Im Entwurf (Plattform-Format): je Aufgabe checklist: [Text] und modelSolution: Text (nicht beim Lückentext – dort prüft das Feibeitsblatt je Lücke,
 * die Lösungen stehen im Lückentext), am Blatt sachlage: Text und terms: [{t, d}]; jedes Feld nur, wenn es Inhalt hat. Grenzen wie im Feibeitsblatt
 * (LIMITS checkPoints, checkPoint, solutionText, sachlage, terms, term, termText, gradeMin/gradeMax); bereinigt wie dort (cleanLine bzw. cleanBlock):
 * Punkte und Fachbegriffe einzeilig, leere entfallen, doppelte (ohne Groß-/Kleinschreibung) ebenso. */
export const FB_CHECK = { points: 8, point: 160, solution: 4000, sachlage: 3000, terms: 8, term: 80, termText: 600, gradeMin: 1, gradeMax: 13 };
// = cleanLine des Feibeitsblatts (einzeilig, NFC, Steuer- und Formatzeichen weg, Leerraum zusammengefasst)
export const fbCleanLine = (v) => String(v == null ? "" : v).normalize("NFC").replace(/[\t\n\r\v\f\u0085\u2028\u2029]/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();
// = cleanBlock des Feibeitsblatts (mehrzeilig: Zeilenumbrüche bleiben, höchstens eine Leerzeile, Leerraum am Zeilenende weg)
export const fbCleanBlock = (v) => String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").normalize("NFC")
  .replace(/[\p{Cf}]/gu, "").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
// Jahrgangsstufe für das Feibeitsblatt (grade 1–13) oder null
export const fbGrade = (g) => (Number.isInteger(g) && g >= FB_CHECK.gradeMin && g <= FB_CHECK.gradeMax ? g : null);
/* Punkte einer Checkliste (Liste oder Text mit einer Zeile je Punkt) → {points, errors}; where z. B. "Aufgabe 2: " */
export function fbCheckPoints(raw, where = "") {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/\r\n?|\n/) : [];
  const seen = new Set(), points = [], errors = [];
  for (const p of list.slice(0, 6 * FB_CHECK.points)) {
    const s = fbCleanLine(typeof p === "string" ? p : "");
    if (!s || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    if (s.length > FB_CHECK.point) errors.push(where + "Punkt " + (points.length + 1) + " der Checkliste ist zu lang (" + s.length + " Zeichen, höchstens " + FB_CHECK.point + ").");
    points.push(s);
  }
  if (points.length > FB_CHECK.points) errors.push(where + "Die Checkliste hat " + points.length + " Punkte – höchstens " + FB_CHECK.points + ".");
  return { points: points.slice(0, FB_CHECK.points).map((s) => s.slice(0, FB_CHECK.point).trim()), errors };
}
/* Musterlösung einer Aufgabe → {text, errors} */
export function fbModelSolution(raw, where = "") {
  const t = fbCleanBlock(typeof raw === "string" ? raw : "");
  return { text: t.slice(0, FB_CHECK.solution).trim(), errors: t.length > FB_CHECK.solution ? [where + "Die Musterlösung ist zu lang (" + t.length + " Zeichen, höchstens " + FB_CHECK.solution + ")."] : [] };
}
/* Informationen zur Sachlage und Fachbegriffe ([{begriff, erklaerung}] vom Konnektor, [{t, d}] im Entwurf) → {sachlage, terms, errors} */
export function fbSolutionPart(sachlage, terms) {
  const errors = [], s = fbCleanBlock(typeof sachlage === "string" ? sachlage : "");
  if (s.length > FB_CHECK.sachlage) errors.push("Die Informationen zur Sachlage sind zu lang (" + s.length + " Zeichen, höchstens " + FB_CHECK.sachlage + ").");
  const seen = new Set(), out = [];
  for (const [k, x] of (Array.isArray(terms) ? terms : []).slice(0, 4 * FB_CHECK.terms).entries()) {
    if (!x || typeof x !== "object") continue;
    const t = fbCleanLine(x.begriff != null ? x.begriff : x.t), d = fbCleanLine(x.erklaerung != null ? x.erklaerung : x.d);
    if (!t && !d) continue;
    const at = "Fachbegriff " + (k + 1) + (t ? " „" + t.slice(0, 40) + "“" : "") + ": ";
    if (!t) { errors.push(at + "Zu jeder Erklärung gehört ein Fachbegriff."); continue; }
    if (t.length > FB_CHECK.term) errors.push(at + "Der Begriff ist zu lang (höchstens " + FB_CHECK.term + " Zeichen).");
    if (d.length > FB_CHECK.termText) errors.push(at + "Die Erklärung ist zu lang (" + d.length + " Zeichen, höchstens " + FB_CHECK.termText + ").");
    if (seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push({ t: t.slice(0, FB_CHECK.term).trim(), d: d.slice(0, FB_CHECK.termText).trim() });
  }
  if (out.length > FB_CHECK.terms) errors.push("Höchstens " + FB_CHECK.terms + " Fachbegriffe (es sind " + out.length + ").");
  return { sachlage: s.slice(0, FB_CHECK.sachlage).trim(), terms: out.slice(0, FB_CHECK.terms), errors };
}
// Aufgaben mit Checkliste: Text, Tabelle, Foto (Foto: nur in der Lösungs-PDF – Fotos gehen nie an eine KI), Argumentationswippe (eigene Punkte zu den drei
// festen); nie der Lückentext. Eine Musterlösung haben nur Text, Tabelle und Foto (fbSolTask).
export const fbCheckTask = (t) => !(t && t.answer && t.answer.type === "gap");
export const fbSolTask = (t) => fbCheckTask(t) && !(t && t.answer && t.answer.type === "wippe");
const fbIsWippe = (t) => !!(t && t.answer && t.answer.type === "wippe");
// KI-Feedback braucht eine bestätigte Checkliste nur bei Text- und Tabellenaufgaben (Lückentext und Wippe haben ihres immer, Fotos keines)
const fbFeedbackTask = (t) => !(t && t.answer && (t.answer.type === "gap" || t.answer.type === "photo" || t.answer.type === "wippe"));
/* Meldungen zu Checkliste und Lösungsteil eines Entwurfs (Editor: vor dem Speichern und Anlegen) – leer = alles in den Grenzen */
export function fbCheckIssues(d) {
  const out = [];
  ((d && d.tasks) || []).forEach((t, i) => {
    if (!fbCheckTask(t)) return;
    const where = "Aufgabe " + (i + 1) + ": ", ck = fbCheckPoints(t.checklist, where);
    if (fbIsWippe(t)) {   // Nachtrag 71: höchstens FB_WIPPE.ownPoints eigene Punkte, keine Musterlösung
      out.push(...ck.errors, ...(ck.points.length > FB_WIPPE.ownPoints ? [where + "Zur Argumentationswippe höchstens " + FB_WIPPE.ownPoints + " eigene Punkte der Checkliste (drei feste prüft das Feibeitsblatt immer)."] : []));
      return;
    }
    out.push(...ck.errors, ...fbModelSolution(t.modelSolution, where).errors);
  });
  return out.concat(fbSolutionPart(d && d.sachlage, d && d.terms).errors);
}
// Nummern (1-basiert) der Text- und Tabellenaufgaben ohne Checklistenpunkt – dort gibt es kein KI-Feedback
export const fbCheckOpen = (d) => ((d && d.tasks) || []).flatMap((t, i) => (fbFeedbackTask(t) && !fbCheckPoints(t.checklist).points.length ? [i + 1] : []));
export const fbHasChecklist = (d) => ((d && d.tasks) || []).some((t) => fbCheckTask(t) && fbCheckPoints(t.checklist).points.length > 0);
export const fbHasSolution = (d) => !!d && (((d.tasks || []).some((t) => fbSolTask(t) && fbModelSolution(t.modelSolution).text)) || !!fbCleanBlock(d.sachlage || "") ||
  fbSolutionPart("", d.terms).terms.length > 0);
/* Körper für das Feibeitsblatt: PUT …/checklist {ai, grade?, tasks:[{n, points}]} bzw. PUT …/solution {ai, tasks:[{n, text}], sachlage, terms} – je
   Aufgabe des Blattes ein Eintrag (der Lückentext ohne Punkte und Musterlösung) */
export const fbChecklistTasks = (d) => d.tasks.map((t, i) => ({ n: i + 1, points: fbCheckTask(t) ? fbCheckPoints(t.checklist).points.slice(0, fbIsWippe(t) ? FB_WIPPE.ownPoints : FB_CHECK.points) : [] }));
export function fbSolutionBody(d) {
  const p = fbSolutionPart(d.sachlage, d.terms);
  return { tasks: d.tasks.map((t, i) => ({ n: i + 1, text: fbSolTask(t) ? fbModelSolution(t.modelSolution).text : "" })), sachlage: p.sachlage, terms: p.terms };
}
// Werkzeugbeschreibung (propose_feibeitsblatt) und „Feibeitsblatt mit KI entwerfen“
export const FB_CHECK_HINT = "Zu jeder Text-, Tabellen- und Foto-Aufgabe gehören eine Checkliste (\"checkliste\": 1–6 kurze, prüfbare, KONKRETE Punkte in Du-Form, die die erwarteten Inhalte nennen, z. B. „Du nennst den Anstieg der Mieten als Folge.“ statt „Du nennst zwei Folgen.“, " +
  "höchstens " + FB_CHECK.points + " zu je " + FB_CHECK.point + " Zeichen – die Grundlage des KI-Feedbacks: ohne Checkliste gibt es zu Text- und Tabellenaufgaben keines) und eine " +
  "Musterlösung (\"musterloesung\": so könnte eine Antwort aussehen, die die Aufgabe erfüllt und alle Punkte der Checkliste beachtet – altersgemäß), zum Blatt die Informationen " +
  "zur Sachlage (\"sachlage\": kurze Sachanalyse zum Einordnen der Inhalte) und bis zu " + FB_CHECK.terms + " Fachbegriffe mit Erklärung (\"fachbegriffe\": je höchstens vier kurze " +
  "Sätze, altersgemäß); beim Lückentext keine Checkliste und keine Musterlösung. Die Checkliste ist nach dem Anlegen öffentlich (QR-Code des Notfall-Feibeitsblatts) – " +
  "Musterlösung, Sachlage und Fachbegriffe sehen die Schüler:innen erst nach der Abgabe in ihrer Lösungs-PDF.";
// Nachtrag 66: Baustein für die Prompts „Stunde mit Claude planen“ (nach FB_BOX_PLAN; cards: dort gibt es auch die Karteikarten „Fachbegriffe dieser Sitzung“ –
// die Fachbegriffe des Blattes sind davon getrennt) und Selbstlern-Phase (Station Feibeitsblatt, ohne Karteikarten) – Ich-Form wie die Prompts
export const fbCheckPlan = (cards = false) => "Lege in `propose_feibeitsblatt` zu jeder Text-, Tabellen- und Foto-Aufgabe gleich die Checkliste (`checkliste`) und eine Musterlösung " +
  "(`musterloesung`) an und zum Blatt die Informationen zur Sachlage (`sachlage`) und bis zu " + FB_CHECK.terms + " Fachbegriffe mit Erklärung (`fachbegriffe`" +
  (cards ? " in `propose_feibeitsblatt` – getrennt von den Karteikarten der Sitzung, die du mit `update_lesson` speicherst; überschneiden dürfen sie sich" : "") +
  ") – ohne bestätigte Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback. Die Punkte der Checkliste (1–6 je Aufgabe, Du-Form, prüfbar) sind konkret – sie nennen " +
  "die erwarteten Inhalte, nicht allgemein – und verlangen nur, was die Aufgabe fordert; Musterlösung, Sachlage und Fachbegriffe sind altersgemäß formuliert. Ich prüfe alles im Entwurf, und Unterricks überträgt es " +
  "beim Anlegen ins Feibeitsblatt.";
export const FB_CHECK_PLAN = fbCheckPlan(false);
/* Antwortart aus Entwurf bzw. Konnektor („foto“, {tabelle, zeilen, vorgaben}, {lueckentext, variante, ablenker}) → {type: "text"|"photo"} | {type: "table", columns, rows, cells?}
   | {type: "gap", mode, text, extra?}; i = Stelle (0-basiert, für Meldungen), opt.fromAi: klare Meldung statt Halbfertigem (auch beim Ändern eines Blattes, Nachtrag 72) */
export function fbAnswerIn(ans, i, opt = {}) {
  let answer = { type: "text" };
  if (ans === "foto" || ans === "photo" || (ans && typeof ans === "object" && (ans.type === "photo" || ans.foto === true))) answer = { type: "photo" };
  else if (ans && typeof ans === "object" && (typeof ans.argumentationswippe === "string" || ans.type === "wippe")) {   // Argumentationswippe (Nachtrag 71)
    const raw = ans.argumentationswippe != null ? ans.argumentationswippe : ans.q, q = fbWippeQ(raw);
    if (opt.fromAi) {
      if (!q) throw new Error("Aufgabe " + (i + 1) + ": Bei der Argumentationswippe fehlt die Urteilsfrage.");
      if (String(raw).replace(/\s+/g, " ").trim().length > FB_WIPPE.question) throw new Error("Aufgabe " + (i + 1) + ": Die Urteilsfrage der Argumentationswippe ist zu lang (höchstens " + FB_WIPPE.question + " Zeichen).");
    }
    answer = { type: "wippe", q };
  }
  else if (ans && typeof ans === "object" && (typeof ans.lueckentext === "string" || ans.type === "gap")) {   // Lückentext (vom Konnektor „lueckentext“/„variante“/„ablenker“)
    const v = ans.variante || ans.mode, mode = v === "bausteine" || v === "bank" ? "bank" : v === "frei" || v === "free" ? "free" : "";
    const text = String(ans.lueckentext != null ? ans.lueckentext : ans.text || "").slice(0, FB_GAP.text + 2000), extra = mode === "bank" ? fbGapExtras(ans.ablenker || ans.extra) : [];
    if (opt.fromAi) {   // die planende KI bekommt eine klare Meldung (die Lehrkraft darf im Editor auch Halbfertiges speichern)
      if (!mode) throw new Error("Aufgabe " + (i + 1) + ": Beim Lückentext fehlt die variante („bausteine“ oder „frei“) – wäge sie mit der Lehrkraft ab.");
      const r = fbGapParse(text, mode === "bank");
      if (r.error) throw new Error("Aufgabe " + (i + 1) + ": Lückentext: " + r.error);
    }
    answer = { type: "gap", mode, text, ...(extra.length ? { extra } : {}) };
  }
  else if (ans && typeof ans === "object") {
    const cols = (ans.tabelle || ans.columns || []).map((c) => String(c || "").slice(0, 60)).filter(Boolean).slice(0, 8);
    const rows = Math.min(30, Math.max(1, Number(ans.zeilen || ans.rows) || 3));
    const pre = cols.length ? fbPrefill(ans.vorgaben || ans.cells, cols.length, rows) : null;   // Vorgaben (vom Konnektor „vorgaben“, gespeichert „cells“)
    if (cols.length) answer = { type: "table", columns: cols, rows: pre.rows, ...(pre.cells ? { cells: pre.cells } : {}) };
  }
  return answer;
}
/* Läufe des Feibeitsblatts (Absätze aus {t, f?, h?}) → Text mit **fett** und Links als [Linktext](Adresse) bzw. nur der Adresse, wenn sie selbst der Linktext ist –
   so liest sie materialRuns (fbclient.js) wieder als Links (Sitzungsdatei, Nachtrag 72: Feibeitsblatt mit Claude ändern). Kursiv und unterstrichen gibt es darin nicht
   (fbRunsIU sagt, ob etwas davon verloren ginge). */
const FB_MD_HREF_RE = /^https?:\/\/[^\s()<>]*(?:\([^\s()<>]*\)[^\s()<>]*)*$/i;   // so liest materialRuns die Adresse eines [Linktext](Adresse)
const FB_MD_TEXT_RE = /^(?:[^\[\]\n]|\[[^\[\]\n]*\])*$/;   // … und den Linktext (eckige Klammern nur als Paare, eine Ebene)
export const fbRunsMarkup = (paras) => (Array.isArray(paras) ? paras : []).slice(0, 400).map((p) => (Array.isArray(p) ? p : []).slice(0, 600).map((r) => {
  const t = String((r && r.t) || ""); if (!t) return "";
  const b = /b/.test(String((r && r.f) || "")) ? "**" + t + "**" : t;
  const href = r && typeof r.h === "string" ? r.h : "";
  if (!href || t === href) return b;
  return !FB_MD_TEXT_RE.test(t) || !FB_MD_HREF_RE.test(href) ? b + " (" + href + ")" : "[" + b + "](" + href + ")";
}).join("")).join("\n");
export const fbRunsIU = (paras) => (Array.isArray(paras) ? paras : []).some((p) => Array.isArray(p) && p.some((r) => r && /[iu]/.test(String(r.f || ""))));
export function normalizeFbDraft(obj, opt = {}) {
  if (!obj || typeof obj !== "object") throw new Error("Der Entwurf ist leer.");
  const all = (Array.isArray(obj.tasks) ? obj.tasks : Array.isArray(obj.aufgaben) ? obj.aufgaben : []).slice(0, 20).map((t, i) => {
    const ans = t && (t.antwort || t.answer);
    const answer = fbAnswerIn(ans, i, opt);
    // nur vom Konnektor („argumentationswippe“): die Bewertungsaufgabe kommt direkt dahinter (ein gespeicherter Entwurf hat sie schon)
    const pair = answer.type === "wippe" && ans && typeof ans === "object" && typeof ans.argumentationswippe === "string" ? (ans.bewertung && typeof ans.bewertung === "object" ? ans.bewertung : {}) : null;
    const text0 = String((t && (t.text || t.aufgabe)) || "").slice(0, 4000);
    return {
      text: answer.type === "wippe" && !text0.trim() && answer.q ? WIPPE_TASK_TEXT(answer.q) : text0,   // Wippe: ohne Text der Standardtext
      material: String((t && t.material) || "").slice(0, 20000),
      solution: answer.type === "photo" ? "" : ((r) => (opt.fromAi ? kiAuftragText(r) : String(r)).slice(0, KI_AUFTRAG_MAX))((t && (t.ki_auftrag || t.solution || t.auftrag)) || ""),   // Fotos ohne KI-Feedback
      answer,
      ...fbTaskMedia(t),   // Bilder, PDF-Dateien, YouTube-Videos (Nachtrag 37)
      ...fbTaskChecks(t, answer, i, opt),   // Checkliste und Musterlösung (Nachtrag 66; nicht beim Lückentext)
      before: fbBoxes(t && (t.infokaesten_davor || t.textfelder_davor || t.before), opt, "vor Aufgabe " + (i + 1)),   // Infokästen vor dieser Aufgabe (textfelder_davor: erster Name, 01.12.2026) (unten zusammengefasst)
      ...(t && t.waage === true && answer.type === "text" ? { waage: true } : {}),   // Nachtrag 71: Waage als Miniatur (lädt Unterricks beim Anlegen hoch)
      ...(pair ? { _pair: pair } : {}),
    };
  }).flatMap((t, i) => {
    if (!t._pair) return [t];
    const b = t._pair, where = "Bewertungsaufgabe zur Argumentationswippe in Aufgabe " + (i + 1) + ": ";
    delete t._pair;
    if (!t.answer.q) return [t];
    // Nachtrag 71: Bewertungsaufgabe (Operator „bewerten“) mit Infokasten davor, Waage als Miniatur, Erklärvideo (08.12.2026) und den Bestandteilen einer Bewertung als Vorschläge
    const ck = fbCheckPoints(b.checkliste != null ? b.checkliste : b.checklist != null ? b.checklist : WIPPE_JUDGE_POINTS, where);
    const ms = fbModelSolution(b.musterloesung != null ? b.musterloesung : b.modelSolution, where);
    if (opt.fromAi && ck.errors.concat(ms.errors).length) throw new Error(ck.errors.concat(ms.errors)[0]);
    return [t, { text: WIPPE_JUDGE_TEXT(t.answer.q), material: "", solution: WIPPE_JUDGE_SOL, answer: { type: "text" },
      ...(ck.points.length ? { checklist: ck.points } : {}), ...(ms.text ? { modelSolution: ms.text } : {}), before: [fbWippeBox()], waage: true, videos: [fbWippeVideo()] }];
  });
  const wippeN = all.filter((t) => t.answer.type === "wippe" && t.text.trim()).length;
  if (opt.fromAi && wippeN > FB_WIPPE.tasks) throw new Error("Höchstens " + FB_WIPPE.tasks + " Argumentationswippen je Feibeitsblatt.");
  if (opt.fromAi && all.filter((t) => t.text.trim()).length > 20) throw new Error("Höchstens 20 Aufgaben je Feibeitsblatt – die Bewertungsaufgaben zu den Argumentationswippen zählen mit.");

  // Infokästen einer weggefallenen (leeren) Aufgabe gehören vor die nächste, nach der letzten ans Ende; höchstens FB_BOX.perSheet je Blatt
  const tasks = [];
  let carry = [];
  for (const t of all) {
    const b = carry.concat(t.before);
    delete t.before;
    if (!t.text.trim()) { carry = b; continue; }
    carry = [];
    if (b.length) t.before = b;
    tasks.push(t);
  }
  tasks.splice(20);   // höchstens 20 Aufgaben (vom Konnektor geprüft – dort zählen die Bewertungsaufgaben der Wippen mit)
  let after = carry.concat(fbBoxes(obj.infokaesten_ende || obj.textfelder_ende || obj.after, opt, "nach der letzten Aufgabe"));
  const boxN = tasks.reduce((n, t) => n + (t.before ? t.before.length : 0), 0) + after.length;
  if (opt.fromAi && boxN > FB_BOX.perSheet) throw new Error("Höchstens " + FB_BOX.perSheet + " Infokästen je Feibeitsblatt.");
  let left = FB_BOX.perSheet;
  for (const t of tasks) if (t.before) { t.before = t.before.slice(0, Math.max(0, left)); left -= t.before.length; if (!t.before.length) delete t.before; }
  after = after.slice(0, Math.max(0, left));
  // höchstens FB_MEDIA.imagesPerSheet Bilder je Blatt (Speichergrenze des Feibeitsblatts): spätere entfallen
  let imgs = 0;
  for (const t of tasks) if (t.images) { t.images = t.images.slice(0, Math.max(0, FB_MEDIA.imagesPerSheet - imgs)); imgs += t.images.length; if (!t.images.length) delete t.images; }
  if (!tasks.length) throw new Error("Der Entwurf enthält keine Aufgabe.");
  const esc = obj.escape && typeof obj.escape === "object" ? { id: String(obj.escape.id || "").trim().toLowerCase(), name: String(obj.escape.name || "").replace(/\s+/g, " ").trim().slice(0, 80) } : null;
  // Lösungsteil am Blatt (Nachtrag 66): Informationen zur Sachlage und Fachbegriffe (vom Konnektor sachlage/fachbegriffe, im Entwurf sachlage/terms)
  const part = fbSolutionPart(obj.sachlage, Array.isArray(obj.fachbegriffe) ? obj.fachbegriffe : obj.terms);
  if (opt.fromAi && part.errors.length) throw new Error(part.errors[0]);
  return { title: String(obj.title || obj.titel || "Feibeitsblatt").slice(0, 120), tasks, ...(after.length ? { after } : {}), ...(esc && /^[a-z0-9-]{3,60}$/.test(esc.id) && esc.name ? { escape: esc } : {}),
    ...(part.sachlage ? { sachlage: part.sachlage } : {}), ...(part.terms.length ? { terms: part.terms } : {}) };
}
/* Checkliste und Musterlösung einer Aufgabe (Nachtrag 66): vom Konnektor checkliste/musterloesung, im Entwurf checklist/modelSolution → {checklist?, modelSolution?};
   beim Lückentext nie (dort prüft das Feibeitsblatt je Lücke). Von KI und Konnektor (opt.fromAi) eine klare Meldung statt still zu kürzen. */
function fbTaskChecks(t, answer, i, opt) {
  if (!t || answer.type === "gap") return {};
  const where = "Aufgabe " + (i + 1) + ": ";
  if (answer.type === "wippe") {   // Nachtrag 71: höchstens FB_WIPPE.ownPoints eigene Punkte (drei feste prüft das Feibeitsblatt immer), keine Musterlösung
    const ck = fbCheckPoints(t.checkliste != null ? t.checkliste : t.checklist, where), ms = t.musterloesung != null ? t.musterloesung : t.modelSolution;
    if (opt.fromAi) {
      if (ck.errors.length) throw new Error(ck.errors[0]);
      if (ck.points.length > FB_WIPPE.ownPoints) throw new Error(where + "Zur Argumentationswippe höchstens " + FB_WIPPE.ownPoints + " eigene Punkte der Checkliste (drei feste prüft das Feibeitsblatt immer).");
      if (typeof ms === "string" && ms.trim()) throw new Error(where + "Zur Argumentationswippe gibt es keine Musterlösung – die gehört zur Bewertungsaufgabe („bewertung“).");
    }
    return ck.points.length ? { checklist: ck.points.slice(0, FB_WIPPE.ownPoints) } : {};
  }
  const ck = fbCheckPoints(t.checkliste != null ? t.checkliste : t.checklist, where), ms = fbModelSolution(t.musterloesung != null ? t.musterloesung : t.modelSolution, where);
  if (opt.fromAi && ck.errors.concat(ms.errors).length) throw new Error(ck.errors.concat(ms.errors)[0]);
  return { ...(ck.points.length ? { checklist: ck.points } : {}), ...(ms.text ? { modelSolution: ms.text } : {}) };
}

/* Felder, die von selbst speichern (Sitzungsseiten): run() speichert und gibt true oder bei einem Fehler false zurück (die Meldung steht am Feld), waiting() = es ist noch etwas vorgemerkt.
   settle() vor einem Schritt, nach dem die Eingabe weg wäre: wartet auf ein laufendes Speichern, holt ein vorgemerktes oder gescheitertes nach → ist alles gespeichert? */
export function selfSaving(run, waiting) {
  let last = Promise.resolve(true);
  const save = () => (last = run());
  const quiet = async () => { let p, good; do { p = last; good = await p; } while (p !== last); return good; };   // bis kein Speichern mehr läuft
  return { save, settle: async () => { if ((await quiet()) && !waiting()) return true; save(); return (await quiet()) && !waiting(); } };
}
