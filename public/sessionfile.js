// sessionfile.js – Unterrickssitzung als Datei (Wunsch der Lehrkraft vom 10.11.2026): eine ZIP-Datei mit sitzung.json und allen Dateien,
// um eine schon gehaltene Sitzung in einer anderen Lerngruppe erneut durchzuführen oder leicht abzuändern. Beim Laden kommen Datum, Beginn,
// Dauer und Fälligkeit aus der geöffneten Sitzung; Datumsangaben in den Texten werden an sie angepasst (adaptDates).
// Hier nur reine Funktionen (ohne Netz und DOM) – das Herunterladen und Hochladen steuert session.js.
import { subjectName, subjectShort, groupShort, isIsoDate, isClockTime, cleanWebUrl, cleanCopies, normalizeFbDraft, cleanSlideNotes, NOTES_LIMITS, PHASE_MAX, TEACHER_SUMMARY_MAX, isValidClass, isCourseClass, classShort } from "./shared.js";
import { cleanBring } from "./bring.js";
import { cleanVideoSlides } from "./videoslides.js";
import { cleanPollSlides } from "./polls.js";
import { cleanCollectSlides } from "./collects.js";
import { cleanWippeSlides } from "./wippe.js";
import { cleanShareText } from "./sharelib.js";
import { cleanTeacherPlanPhases } from "./teacherplan.js";
import { cleanTerms } from "./terms.js";
import { cleanPhaseTexts } from "./phasetexts.js";
import { KNOWLEDGE_MAX } from "./knowledge.js";
import { WAAGE_ALT } from "./fbwippe.js";

export const SESSION_FILE = { kind: "unterricks-sitzung", v: 1, json: "sitzung.json" };
export const SESSION_LIMITS = { files: 60, chat: 200, drafts: 20, text: 200000 };

const clean = (s) => String(s == null ? "" : s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim();
/* „Unterrickssitzung - PoWi - Jg. 8 - Gewaltenteilung - Sitzung Nr. 3.zip“ */
export function sessionFileName({ subject, klass, unitTitle, sessionNo }) {
  return ["Unterrickssitzung", subjectShort(subject) || subjectName(subject) || "Fach", groupShort(klass) || "Lerngruppe", clean(unitTitle).slice(0, 80) || "ohne Einheit",
    "Sitzung Nr. " + (Number.isInteger(sessionNo) && sessionNo > 0 ? sessionNo : "?")].join(" - ") + ".zip";
}

/* ---------- Feibeitsblatt (Lehrkraft-Schnittstelle) → Entwurf der Plattform ----------
 * Material und formatierte Aufgabenstellung (textFmt): Läufe → Text mit **fett** und Links als [Linktext](Adresse) bzw. nur der Adresse,
 * wenn sie selbst der Linktext ist – so werden sie beim erneuten Anlegen wieder anklickbar (materialRuns); Antwortarten Text, Tabelle, Foto
 * (Weltkarte wird Textaufgabe). */
const MD_HREF_RE = /^https?:\/\/[^\s()<>]*(?:\([^\s()<>]*\)[^\s()<>]*)*$/i;   // so liest materialRuns die Adresse eines [Linktext](Adresse)
const MD_TEXT_RE = /^(?:[^\[\]\n]|\[[^\[\]\n]*\])*$/;   // … und den Linktext (eckige Klammern nur als Paare, eine Ebene)
// checks: {checklist, solution} = bestätigte Checkliste ({tasks:[{n, points}]}) und bestätigter Lösungsteil ({tasks:[{n, text}], sachlage, terms}) des Blattes
// (Nachtrag 66) – sie kommen als checkliste/musterloesung je Aufgabe und sachlage/fachbegriffe in den Entwurf (fehlen sie: ohne)
export function sheetToDraft(sheet, checks = {}) {
  const notes = [];
  const runsText = (paras) => (Array.isArray(paras) ? paras : []).map((p) => (Array.isArray(p) ? p : []).map((r) => {
    const t = String((r && r.t) || ""); if (!t) return "";
    const b = /b/.test(String((r && r.f) || "")) ? "**" + t + "**" : t;
    const href = r && typeof r.h === "string" ? r.h : "";
    if (!href) return b;
    if (t === href) return b;
    return !MD_TEXT_RE.test(t) || !MD_HREF_RE.test(href) ? b + " (" + href + ")" : "[" + b + "](" + href + ")";
  }).join("")).join("\n");
  const boxesIn = (list) => (Array.isArray(list) ? list : []).map((b) => (b && typeof b === "object" ? { title: String(b.title || ""), text: runsText(b.body), color: String(b.color || "") } : null)).filter(Boolean);
  const tasks = (Array.isArray(sheet && sheet.tasks) ? sheet.tasks : []).slice(0, 20).map((t, i) => {
    const a = (t && t.answer) || {};
    let antwort = "text";
    if (a.type === "table" && Array.isArray(a.columns)) antwort = { tabelle: a.columns.slice(0, 8), zeilen: a.rows || 3, ...(Array.isArray(a.cells) && a.cells.length ? { vorgaben: a.cells } : {}) };
    else if (a.type === "photo") antwort = "foto";
    else if (a.type === "wippe") antwort = { type: "wippe", q: String(a.q || "") };   // Nachtrag 71: die Bewertungsaufgabe steht schon im Blatt (keine zweite)
    else if (a.type === "gap" && Array.isArray(a.parts) && Array.isArray(a.gaps) && a.parts.length === a.gaps.length + 1)   // Lückentext: zurück in die Klammer-Schreibweise
      antwort = { lueckentext: a.parts.map((p, k) => String(p || "") + (k < a.gaps.length ? "[" + [a.gaps[k] && a.gaps[k].a].concat((a.gaps[k] && a.gaps[k].alts) || []).filter(Boolean).join("|") + "]" : "")).join(""),
        variante: a.mode === "bank" ? "bausteine" : "frei", ...(a.mode === "bank" && Array.isArray(a.extra) && a.extra.length ? { ablenker: a.extra } : {}) };
    else if (a.type === "map") notes.push("Aufgabe " + (i + 1) + " (Weltkarte) kommt als Textaufgabe – die Karte bitte im Feibeitsblatt selbst neu anlegen.");
    // die Waage neben einer Bewertungsaufgabe (Nachtrag 71) erkennt Unterricks an ihrer Beschreibung und legt sie beim Anlegen wieder an; andere Bilder nicht
    const imgs = Array.isArray(t && t.images) ? t.images : [], waage = imgs.some((m) => m && m.mode === "thumb" && m.alt === WAAGE_ALT);
    if (imgs.some((m) => !(m && m.mode === "thumb" && m.alt === WAAGE_ALT))) notes.push("Aufgabe " + (i + 1) + ": Bilder werden nicht übernommen.");
    if (Array.isArray(t && t.files) && t.files.length) notes.push("Aufgabe " + (i + 1) + ": PDF-Dateien werden nicht übernommen.");
    const fmt = runsText(t && t.textFmt);   // formatierte Aufgabenstellung: mit fett und Links (t.text hat keine Adressen)
    // YouTube-Videos (Nachtrag 37) sind nur Kennungen – sie kommen mit; Bilder und PDF-Dateien liegen im Feibeitsblatt, nicht in Unterricks
    const ckOf = (o, key) => { const e = o && Array.isArray(o.tasks) ? o.tasks.find((x) => x && x.n === i + 1) : null; return e ? e[key] : undefined; };
    return { text: fmt.trim() ? fmt : String((t && t.text) || ""), material: runsText(t && t.material), ki_auftrag: String((t && t.solution) || ""), antwort, videos: t && t.videos,
      before: boxesIn(t && t.before),   // Infokästen vor der Aufgabe (Wunsch der Lehrkraft vom 01.12.2026): Text wieder mit **fett** und Links
      checkliste: ckOf(checks.checklist, "points"), musterloesung: ckOf(checks.solution, "text"),   // Nachtrag 66 (normalizeFbDraft prüft und kappt)
      ...(waage ? { waage: true } : {}) };
  });   // leere Aufgaben fallen in normalizeFbDraft weg – ihre Infokästen rücken vor die nächste
  const all = Array.isArray(sheet && sheet.tasks) ? sheet.tasks.slice(0, 20) : [], last = all[all.length - 1];
  const sol = checks.solution && typeof checks.solution === "object" ? checks.solution : {};
  return { draft: tasks.some((t) => t.text.trim()) ? normalizeFbDraft({ title: (sheet && sheet.title) || "Feibeitsblatt", tasks, after: boxesIn(last && last.after),
    sachlage: typeof sol.sachlage === "string" ? sol.sachlage : "", terms: Array.isArray(sol.terms) ? sol.terms : [] }) : null, notes };
}

/* ---------- Datumsangaben in Texten anpassen ----------
 * pairs: [[altISO, neuISO], …] (z. B. Datum der Sitzung und der nächsten Sitzung). Erkannt werden 25.11.2026, 25.11.26, 25.11., 2026-11-25 und
 * 25. November 2026 / 25. November, jeweils mit Wochentag davor („Mi., 25.11.2026“, „Mittwoch, 25. November“). Andere Daten bleiben und werden gemeldet. */
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const WD_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"], WD_LONG = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const wdOf = (iso) => new Date(iso + "T12:00:00Z").getUTCDay();
const WD = "(?:(" + WD_LONG.join("|") + "|" + WD_SHORT.join("|") + ")(\\.?),?\\s+)?";
const DATE_RE = new RegExp(WD + "(?:(\\d{4})-(\\d{2})-(\\d{2})|(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})?(?!\\d)|(\\d{1,2})\\.\\s?(" + MONTHS.join("|") + "|Maerz)(?:\\s(\\d{4}))?)", "g");
export function adaptDates(text, pairs) {
  const src = String(text == null ? "" : text), list = (pairs || []).filter(([a, b]) => isIsoDate(a) && isIsoDate(b));
  const replaced = [], unknown = [];
  const out = src.replace(DATE_RE, (all, wd, wdDot, iy, im, id, nd, nm, ny, ld, lm, ly, offset) => {
    // keine Uhrzeit- oder Versionsangabe mitnehmen (z. B. „1.2.3“): nur echte Kalenderdaten
    let y, m, d, style;
    if (iy) { y = +iy; m = +im; d = +id; style = "iso"; }
    else if (nd) { d = +nd; m = +nm; y = ny ? (ny.length === 2 ? 2000 + +ny : +ny) : null; style = "num"; }
    else { d = +ld; m = lm === "Maerz" ? 3 : MONTHS.indexOf(lm) + 1; y = ly ? +ly : null; style = "long"; }
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return all;
    if (style === "num" && !ny && src[offset + all.length] && /\d/.test(src[offset + all.length])) return all;
    const md = String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    const hit = list.find(([a]) => a.slice(5) === md && (y === null || +a.slice(0, 4) === y));
    if (!hit) { if (unknown.length < 12) unknown.push(all.trim()); return all; }
    const [, to] = hit, ny2 = +to.slice(0, 4), nm2 = +to.slice(5, 7), nd2 = +to.slice(8, 10), w = wdOf(to);
    const pad = (n, orig) => (String(orig).length === 2 ? String(n).padStart(2, "0") : String(n));
    let body;
    if (style === "iso") body = to;
    else if (style === "num") body = pad(nd2, nd) + "." + pad(nm2, nm) + "." + (ny ? (ny.length === 2 ? String(ny2).slice(2) : String(ny2)) : "");
    else body = pad(nd2, ld) + ". " + MONTHS[nm2 - 1] + (ly ? " " + ny2 : "");
    const wdText = wd ? (WD_LONG.includes(wd) ? WD_LONG[w] : WD_SHORT[w]) + (wdDot || "") + all.slice(wd.length + (wdDot || "").length, all.length - (all.length - all.search(/\d/))) : "";
    const res = wdText + body;
    if (res !== all) replaced.push([all.trim(), res.trim()]);
    return res;
  });
  return { text: out, replaced, unknown };
}

/* ---------- Lerngruppe in den Hinweisen der Gegenstände zum Mitbringen anpassen (Nachtrag 28) ----------
 * Eine Sitzungsdatei aus der 8B in die 8C geladen: „In Phase 2 in der 8b“ → „… in der 8c“. Ersetzt nur ganze Bezeichnungen der Lerngruppe (nicht in „18B“
 * oder „8Ba“), ohne Groß-/Kleinschreibung (klein geschrieben bleibt klein), „Q2-GK“ auch als „Q2 GK“, ein Kurs auch in der Form „Kurs Jg. 8“.
 * items = [{item, note}] → {items, replaced: [[alt, neu], …]} */
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function adaptBringGroup(items, from, to) {
  const list = Array.isArray(items) ? items : [], replaced = [];
  if (!isValidClass(from) || !isValidClass(to) || from === to) return { items: list, replaced };
  const forms = [[reEsc(from).replace(/-/g, "[- ]?"), to]];
  if (isCourseClass(from) && isCourseClass(to)) forms.unshift([reEsc(classShort(from)).replace(/ /g, "\\s+"), classShort(to)]);
  const fix = (text) => forms.reduce((t, [pat, want]) => t.replace(new RegExp("(?<![\\p{L}\\p{N}])" + pat + "(?![\\p{L}\\p{N}])", "giu"), (m) => {
    const out = /\p{L}/u.test(m) && m === m.toLowerCase() ? want.toLowerCase() : / /.test(m) && !/ /.test(want) ? want.replace(/-/g, " ") : want;
    if (out !== m && !replaced.some(([a, b]) => a === m && b === out)) replaced.push([m, out]);
    return out;
  }), String(text || ""));
  return { items: list.map((x) => ({ item: x.item, note: fix(x.note) })), replaced };
}

/* ---------- Inhalt der Datei prüfen (fremde Daten) ---------- */
const str = (v, max) => (typeof v === "string" ? v : v == null ? "" : String(v)).slice(0, max);
export function cleanSessionFile(raw) {
  if (!raw || typeof raw !== "object" || raw.kind !== SESSION_FILE.kind) throw new Error("Diese Datei ist keine Unterrickssitzung.");
  if (raw.v !== SESSION_FILE.v) throw new Error("Diese Unterrickssitzung stammt aus einer neueren Fassung von Unterricks.");
  const s = raw.source || {}, l = raw.lesson || {};
  const area = (a) => (a === "teacher" || a === "print" || a === "presentation" ? a : "student");
  const files = (Array.isArray(raw.files) ? raw.files : []).slice(0, SESSION_LIMITS.files).map((f) => {
    const kind = f && (f.kind === "text" || f.kind === "link") ? f.kind : "file";
    const o = { area: area(f && f.area), kind, name: str(f && f.name, 200).trim() || "Datei", mime: str(f && f.mime, 120) };
    if (kind === "file") {
      o.path = str(f && f.path, 300);
      // von Claude gestaltet: Pfad der HTML-Gestaltung in der Datei (fehlt path, war die PDF beim Sichern noch nicht gedruckt)
      const d = o.area !== "presentation" ? str(f && f.design, 300) : "";
      if (d) { o.design = d; o.rendered = !!(f && f.rendered === true && o.path); }
      // Notizen der Lehrkraft zu den Folien (Nachtrag 20): nur an der Präsentation; fehlt das Feld (ältere Datei), gelten die in der PDF
      if (o.area === "presentation" && f && f.slideNotes !== undefined) o.slideNotes = cleanSlideNotes(f.slideNotes, NOTES_LIMITS.slides);
      // Phasen der Folien, von der Lehrkraft zugeordnet (Nachtrag 34): je Folie 1–99 oder null; die Länge prüft beim Laden die Seitenzahl der PDF
      if (o.area === "presentation" && f && Array.isArray(f.slidePhases) && f.slidePhases.length <= 300) {
        const ph = f.slidePhases.map((v) => (Number.isInteger(v) && v >= 1 && v <= PHASE_MAX ? v : null));
        if (ph.some((v) => v !== null)) o.slidePhases = ph;
      }
      // Videofolien, von der Lehrkraft festgelegt (Nachtrag 38): geprüft wie beim Server; Folien jenseits der PDF verwirft das Hochladen ([] = bewusst keine)
      if (o.area === "presentation" && f && Array.isArray(f.slideVideos)) o.slideVideos = cleanVideoSlides(f.slideVideos, 300);
      // Umfragefolien, die die Lehrkraft festgelegt hat (Nachtrag 46) – gegen die Folienzahl prüft der Server beim Hochladen
      if (o.area === "presentation" && f && Array.isArray(f.slidePolls)) o.slidePolls = cleanPollSlides(f.slidePolls, 300);
      // Wortwolken- und Textbündelfolien, die die Lehrkraft festgelegt hat (Nachtrag 54) – ebenso; Einträge und Ergebnisse stehen nie in der Datei
      if (o.area === "presentation" && f && Array.isArray(f.slideCollects)) o.slideCollects = cleanCollectSlides(f.slideCollects, 300);
      // Wippe- und Plenums-Folien, die die Lehrkraft festgelegt hat (Nachtrag 70) – ebenso; Argumente, Bewertungen und Ergebnisse stehen nie in der Datei
      if (o.area === "presentation" && f && Array.isArray(f.slideWippes)) o.slideWippes = cleanWippeSlides(f.slideWippes, 300);
    }
    if (kind === "text") o.text = str(f && f.text, SESSION_LIMITS.text);
    if (kind === "link") o.url = cleanWebUrl(f && f.url) || "";
    if (o.area === "print") o.print = { copies: cleanCopies(f && f.print && f.print.copies) || 1, duplex: !(f && f.print && f.print.duplex === false), color: !!(f && f.print && f.print.color === true) };
    return o;
  }).filter((f) => (f.kind === "file" ? !!(f.path || f.design) : f.kind === "text" ? !!f.text.trim() : !!f.url) && !(f.area === "presentation" && (f.kind !== "file" || !f.path)));
  const drafts = [];
  for (const d of (Array.isArray(raw.drafts) ? raw.drafts : []).slice(0, SESSION_LIMITS.drafts)) { try { drafts.push(normalizeFbDraft(d)); } catch {} }
  return {
    source: { subject: str(s.subject, 20), klass: str(s.klass, 10), unitTitle: str(s.unitTitle, 200), sessionNo: Number.isInteger(s.sessionNo) ? s.sessionNo : null,
      date: isIsoDate(s.date) ? s.date : null, nextDate: isIsoDate(s.nextDate) ? s.nextDate : null, startTime: isClockTime(s.startTime) ? s.startTime : null,
      durationMin: Number.isInteger(s.durationMin) ? s.durationMin : null, title: str(s.title, 200) },
    lesson: { title: str(l.title, 200), topic: str(l.topic, 500), ideas: str(l.ideas, 20000), homework: str(l.homework, 10000), portal: str(l.portal, 30000),
      teacherSummary: str(l.teacherSummary, TEACHER_SUMMARY_MAX), ...(l.teacherSummaryOutdated === true ? { teacherSummaryOutdated: true } : {}),
      // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3; Gymnasium) – nur, wenn die Datei eines hat (ältere Dateien bleiben, wie sie waren)
      ...(str(l.teacherKnowledge, KNOWLEDGE_MAX).trim() ? { teacherKnowledge: str(l.teacherKnowledge, KNOWLEDGE_MAX), ...(l.teacherKnowledgeOutdated === true ? { teacherKnowledgeOutdated: true } : {}) } : {}),
      // Gegenstände zum Mitbringen (Nachtrag 28) – nur, wenn die Datei welche hat (ältere Dateien bleiben, wie sie waren)
      ...(cleanBring(l.bring).length ? { bring: cleanBring(l.bring) } : {}),
      // Absatz für die Weitergabe (Nachtrag 39) – nur, wenn die Datei einen hat
      ...(cleanShareText(l.shareText) ? { shareText: cleanShareText(l.shareText) } : {}),
      // Kurzplan für die Lehrkraft (Nachtrag 42) – nur, wenn die Datei einen hat (fremde Daten: tolerant gelesen, Grenzen gekappt)
      ...(cleanTeacherPlanPhases(l.teacherPlan).length ? { teacherPlan: cleanTeacherPlanPhases(l.teacherPlan), ...(l.teacherPlanOutdated === true ? { teacherPlanOutdated: true } : {}) } : {}),
      // Fachbegriffe dieser Sitzung (Nachtrag 44/47, Gymnasium) – nur, wenn die Datei welche hat (fremde Daten: tolerant gelesen, gekürzt)
      ...(cleanTerms(l.terms).length ? { terms: cleanTerms(l.terms) } : {}),
      // Phasentexte (Nachtrag 65, Gymnasium) – nur, wenn die Datei welche hat (fremde Daten: tolerant gelesen, Grenzen gekappt)
      ...(cleanPhaseTexts(l.phaseTexts).length ? { phaseTexts: cleanPhaseTexts(l.phaseTexts) } : {}) },
    chat: (Array.isArray(raw.chat) ? raw.chat : []).slice(-SESSION_LIMITS.chat).filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
      .map((m) => ({ role: m.role, content: m.content.slice(0, 100000), model: str(m.model, 200) || null, mode: str(m.mode, 20) || null })),
    files, drafts,
    sheets: (Array.isArray(raw.sheets) ? raw.sheets : []).slice(0, 20).map((x) => ({ code: str(x && x.code, 10), title: str(x && x.title, 200) })).filter((x) => /^[A-Z0-9]{6}$/.test(x.code)),
    notes: (Array.isArray(raw.notes) ? raw.notes : []).slice(0, 20).map((x) => str(x, 300)),
  };
}
