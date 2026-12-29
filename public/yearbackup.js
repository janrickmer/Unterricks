// yearbackup.js – „Bisheriges Schuljahr sichern und löschen“ (Nachtrag 55, Wunsch der Lehrkraft vom 29.11.2026; Einstellungen, direkt über „Unterricks
// zurücksetzen“). Die Lehrkraft wählt ein Schuljahr (1. August bis 31. Juli, schoolYearOf in shared.js), bestätigt ihr Passwort, lädt die Sicherung als
// ZIP-Datei herunter und bestätigt erst danach das Löschen. Gelöscht werden nur die Einheiten und Sitzungen dieses Schuljahres (Server: GET/POST
// /api/teacher/schoolyears/<2026-27>/…); die Dateien folgen in Runden wie beim Zurücksetzen (POST /api/teacher/reset/cleanup).
//   Unterricks - Schuljahr 2026-27 - Sicherung - 2026-11-29.zip
//     Lies mich.txt                                     Aufbau, Wieder laden, was fehlt (Hinweise wie in backup.js)
//     1 - Wieder in Unterricks laden/<Fach bzw. Grundschule>/<Klasse bzw. Kurs - Titel>.zip
//                                                       je Einheit die Datei von „Einheit als Datei herunterladen“ (buildUnitZip)
//     1 - Wieder in Unterricks laden/<Fach>/<Klasse> - Sitzungen ohne Einheit/Unterrickssitzung - <Datum> - <Titel>.zip
//                                                       je Sitzung ohne Einheit ihre Sitzungsdatei (buildSessionZip, „Sitzung aus Datei laden“)
//     2 - Zum Teilen mit Kolleg-innen/<Fach bzw. Grundschule>/Unterrichtseinheit - … - zum Teilen.zip
//                                                       je Einheit die Datei von „Unterrichtseinheit mit KollegInnen teilen“ (buildShareZip)
// Die Karte und der Ablauf stehen hier (teacher.js hängt nur yearCard() in die Einstellungen); die schweren Bausteine (backup.js, share.js,
// sessionio.js) lädt diese Datei erst beim Erstellen der Sicherung.
import { lazy } from "./update.js";
import { h, clear, api, toast, errToast, modal, icon, downloadBlob, fmtBytes, stateLine, trackWork, nn } from "./ui.js";
import { onLeave } from "./app.js";
import { T, tapi, fbAutoConnect } from "./teacher.js";
import { berlinToday, isIsoDate, GS_SUBJECT } from "./shared.js";
import { subjectFolderName, subjectOrder, unitFolderName, looseFolderName, unitBaseName } from "./unitfile.js";
import { ZipBlob } from "./zip.js";
import { deriveLogin } from "./fblink.js";

const te = new TextEncoder();
export const YEAR_LABEL = "Bisheriges Schuljahr sichern und löschen";
export const RELOAD_DIR = "1 - Wieder in Unterricks laden";
export const SHARE_DIR = "2 - Zum Teilen mit Kolleg-innen";   // ohne Doppelpunkt: Windows kann ihn in Ordnernamen nicht anlegen
export const README_NAME = "Lies mich.txt";
class Cancelled extends Error { constructor() { super("Abgebrochen."); this.cancelled = true; } }

/* ---------- Reine Hilfen (ohne Netz und DOM) ---------- */
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
const count = (x) => (Number.isInteger(x) && x > 0 ? x : 0);
/* „8 Einheiten, 64 Sitzungen“ */
export const countText = (units, lessons) => plural(units, "Einheit", "Einheiten") + ", " + plural(lessons, "Sitzung", "Sitzungen");
/* Kennung eines Schuljahres: „2026/27“ (schoolYearOf) oder „2026-27“ (Adresse) → „2026-27“; sonst null */
export function yearKey(label) {
  const m = /^(\d{4})[/-](\d{2})$/.exec(String(label == null ? "" : label).trim());
  return m && (Number(m[1]) + 1) % 100 === Number(m[2]) ? m[1] + "-" + m[2] : null;
}
/* Anzeige „2026/27“ */
export const yearText = (label) => { const k = yearKey(label); return k ? k.replace("-", "/") : ""; };
const yearFrom = (key) => key.slice(0, 4) + "-08-01", yearTo = (key) => (Number(key.slice(0, 4)) + 1) + "-07-31";
const dmy = (iso) => iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4);

/* Antwort von GET /api/teacher/schoolyears → [{key, text, from, to, units, lessons, later}]: nur Schuljahre mit Einträgen, das älteste zuerst (Beginn und
   Ende rechnet der Browser aus der Kennung selbst – 1. August bis 31. Juli); later = Sitzungen davon nach dem 31. Juli (Einheiten, die ins nächste Schuljahr reichen) */
export function yearOptions(r) {
  const seen = new Map();
  for (const y of (r && Array.isArray(r.years) ? r.years : []).slice(0, 200)) {
    const key = y && yearKey(y.label);
    if (!key) continue;
    const units = count(y.units), lessons = count(y.lessons), later = Math.min(count(y.later), lessons);
    if (!units && !lessons) continue;
    const had = seen.get(key);
    if (had) { had.units += units; had.lessons += lessons; had.later += later; continue; }
    seen.set(key, { key, text: yearText(key), from: yearFrom(key), to: yearTo(key), units, lessons, later });
  }
  return [...seen.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}
/* Einheiten und Sitzungen ganz ohne Termin (gehören zu keinem Schuljahr) */
export const undatedOf = (r) => ({ units: count(r && r.undated && r.undated.units), lessons: count(r && r.undated && r.undated.lessons) });
/* Vorauswahl: das zuletzt begonnene Schuljahr, das Einträge hat (am 29.11.2026 also 2026/27); hat noch keines begonnen, keine */
export function defaultYear(list, today) {
  const begun = (list || []).filter((y) => y.from <= today);
  return begun.length ? begun[begun.length - 1].key : null;
}
export const yearPhase = (y, today) => (today < y.from ? "future" : today <= y.to ? "current" : "past");
/* Beschriftung in der Auswahl: „2025/26 – 8 Einheiten, 64 Sitzungen“ (laufend bzw. noch nicht begonnen mit Zusatz) */
export function optionText(y, today) {
  const ph = yearPhase(y, today);
  return y.text + " – " + countText(y.units, y.lessons) + (ph === "current" ? " (laufendes Schuljahr)" : ph === "future" ? " (beginnt am " + dmy(y.from) + ")" : "");
}
export const yearZipName = (key, iso) => "Unterricks - Schuljahr " + key + " - Sicherung - " + (isIsoDate(iso) ? iso : "ohne Datum") + ".zip";
/* Teil eines Dateinamens: ohne Zeichen, die Windows nicht kennt, gekürzt (möglichst an einer Wortgrenze), ohne Punkt oder Leerzeichen am Ende */
function namePart(s, max) {
  const c = String(s == null ? "" : s).replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  let t = c.slice(0, max);
  if (c.length > max) { const i = t.lastIndexOf(" "); if (i > max * 0.5) t = t.slice(0, i); }
  return t.replace(/[\s.,;:–-]+$/, "");
}
/* Ordner 1: „1 - Wieder in Unterricks laden/Politik und Wirtschaft/8B - Wahlen.zip“ (Grundschule: „…/Grundschule/Religion 2ab - Josef.zip“) */
export const reloadUnitPath = (u, gsShort = null) => RELOAD_DIR + "/" + subjectFolderName(u.subject) + "/" + unitFolderName(u, gsShort) + ".zip";
/* Ordner 2: „2 - Zum Teilen mit Kolleg-innen/Politik und Wirtschaft/Unterrichtseinheit - PoWi - Jg. 8 - Wahlen - zum Teilen.zip“ – der Name der Datei
   von „… mit KollegInnen teilen“ (sie wird weitergegeben und nennt deshalb selbst Fach und Jahrgang), mit kürzerem Titel (Windows: Pfade bis 260 Zeichen) */
export const shareUnitPath = (u, gsShort = null) => SHARE_DIR + "/" + subjectFolderName(u.subject) + "/" + unitBaseName(u, 40, gsShort) + " - zum Teilen.zip";
/* Ordner der Sitzungen ohne Einheit einer Lerngruppe: „1 - Wieder in Unterricks laden/Politik und Wirtschaft/8B - Sitzungen ohne Einheit“ */
export const looseDir = (subject, klass, gsShort = null) => RELOAD_DIR + "/" + subjectFolderName(subject) + "/" + looseFolderName(klass, gsShort);
/* „Unterrickssitzung - 2026-11-12 - Wer kontrolliert wen.zip“ (Datum wie im Namen der Sicherung: so stehen die Dateien in jedem Ordner nach dem Datum) */
export function looseSessionName(l) {
  const t = namePart(l && l.title, 40);
  return "Unterrickssitzung - " + (l && isIsoDate(l.date) ? l.date : "ohne Datum") + (t ? " - " + t : "") + ".zip";
}
/* Hinweise zu einem Ordner zum Teilen (fehlende Absätze, noch nicht geplante Stunden) */
export function shareGaps(r) {
  const out = [], no = Array.isArray(r && r.noText) ? r.noText : [], open = count(r && r.missing);
  if (no.length) out.push("Zu Sitzung " + no.join(", ") + " fehlt der Absatz unter dem Leupold-Schema (was passiert, zentrale Kompetenz, Ziel) – dort steht nur, was schon da ist, und der grobe Ablauf.");
  if (open) out.push(plural(open, "Stunde ist", "Stunden sind") + " noch nicht geplant – „Fehlende Sitzungen.pdf“ nennt Stundenfrage und groben Ablauf.");
  return out;
}

/* Inhalt von „Lies mich.txt“ (Zeilenenden \r\n wie in backup.js – Windows-Editor) */
export function yearReadme({ text, when, counts, gsExample = null, notes = [], missing = [], share = [] }) {
  const list = (title, xs) => (xs.length ? ["", title, ...xs.map((x) => "- " + x)] : []);
  const units = counts.units || 0, lessons = counts.lessons || 0, loose = counts.loose || 0;
  return [
    "Sicherung des Schuljahres " + text + " aus Unterricks vom " + when + ".",
    "",
    "Inhalt: " + plural(units, "Unterrichtseinheit", "Unterrichtseinheiten") + " und " + plural(lessons, "Sitzung", "Sitzungen") +
      (loose ? " (davon " + plural(loose, "Sitzung", "Sitzungen") + " ohne Einheit)" : "") + ".",
    "",
    "Aufbau:",
    "- „" + RELOAD_DIR + "“ – zum Wiederverwenden in Unterricks: je Fach (Grundschule: Ordner „Grundschule“) eine ZIP-Datei je",
    "  Unterrichtseinheit („Klasse bzw. Kurs - Titel.zip“). Das ist dieselbe Datei wie „Einheit als Datei herunterladen“: die Einheitsdatei",
    "  (Rahmendaten, Leupold-Schema und Ablauf) und je Sitzung ein Ordner (in der Reihenfolge der Einheit nummeriert) mit der Sitzungsdatei – Planung,",
    "  Schulportal-Eintrag bzw. Verlaufsplan, Hausaufgabe, Zusammenfassung und Kurzplan für die Lehrkraft, Gegenstände zum Mitbringen,",
    "  Fachbegriffe, Planungsverlauf, Materialien, Präsentation, Druckliste und Feibeitsblätter (als Entwürfe).",
    "  Sitzungen ohne Einheit liegen je Lerngruppe im Ordner „… - Sitzungen ohne Einheit“, je Sitzung eine Sitzungsdatei.",
    "- „" + SHARE_DIR + "“ – zum Weitergeben an Kolleg:innen: je Fach eine ZIP-Datei je Unterrichtseinheit („… - zum Teilen.zip“).",
    "  Das ist dieselbe Datei wie „Unterrichtseinheit mit KollegInnen teilen“: das Leupold-Schema mit einem Absatz je Sitzung und je",
    "  Sitzung Präsentation, Verlaufsplan und Materialien als PDF-Dateien.",
    "",
    "Wieder laden (die ZIP-Dateien dafür nicht entpacken):",
    "- Eine Einheit: in Unterricks eine neue Unterrichtseinheit anlegen (am Gymnasium auf der Seite der Klasse, in der Grundschule im Kurs),",
    "  ihre Rahmendaten eintragen und auf ihrer Planungsseite „Einheit aus Datei laden“ wählen – mit der Datei aus „" + RELOAD_DIR + "“.",
    "  Titel, Leupold-Schema und Ablauf kommen aus der Datei, die Termine verteilt Unterricks neu; bei „Einheit festlegen und Sitzungen",
    "  anlegen“ bekommt jede Sitzung ihren gesicherten Inhalt (Datumsangaben angepasst).",
    "- Eine Sitzung: in Unterricks eine Sitzung öffnen → „Sitzung aus Datei laden“ → die Sitzungsdatei wählen (aus „… - Sitzungen ohne",
    "  Einheit“ oder aus dem Sitzungsordner einer entpackten Einheitsdatei).",
    "- Vertretene Sitzungen: Die ursprüngliche Planung steht in der Sitzungsdatei unter „archive“ (sitzung.json) und im Ordner „archiv/“.",
    ...(gsExample ? ["",
      "Grundschule:",
      "- Die Einheiten der Grundschulkurse liegen in den Ordnern „Grundschule“, z. B. „" + gsExample + "“. Eine Grundschul-Einheit lässt sich",
      "  nur in eine Einheit der Grundschule laden, eine Einheit des Gymnasiums nur in eine Einheit des Gymnasiums.",
      "- Die Sitzungsdatei einer Grundschul-Sitzung enthält den Verlaufsplan (mit den PDF-Verweisen), Inhalt und Hinweis für die Eltern,",
      "  die Hausaufgabe, die PDFs und die Bildkarten samt Erzähltexten und Druckangaben."] : []),
    "",
    "Nicht in der Sicherung – mit dem Schuljahr gelöscht: die Ergebnisse von Umfragen, Wortwolken und Textbündeln, die Freischaltungen",
    "der Schüler:innen, die Links für Kolleg:innen, in der Grundschule die Elternlinks und die Podcasts für den kommenden Unterricht an Tagen,",
    "an denen danach keine Sitzung mehr liegt.",
    "Die Feibeitsblätter selbst bleiben im Feibeitsblatt; in den Sitzungsdateien stehen sie als Entwürfe (ohne Verbindung zum",
    "Feibeitsblatt nur mit ihrem Code).",
    ...list("Diese Dateien fehlen in der Sicherung:", missing),
    ...list("Hinweise zur Sicherung:", notes),
    ...list("Hinweise zu den Ordnern zum Teilen (vor dem Weitergeben prüfen):", share),
  ].join("\r\n") + "\r\n";
}

/* ---------- Sicherung eines Schuljahres als ZIP-Datei ----------
   key = „2026-27“. → {blob, name, counts {units, lessons, loose}, notes, missing, share, mark, unitIds}. Gelöscht wird hier nichts.
   Eine Einheitsdatei, die sich nicht erstellen lässt, bricht ab (sonst fehlte eine Einheit, die danach gelöscht würde); ein Ordner zum Teilen, der
   scheitert, steht nur in den Hinweisen – die Einheit liegt vollständig in Ordner 1 und lässt sich nach dem Laden wieder teilen. */
export async function buildYearZip(key, { onStep = () => {}, onProgress = () => {}, cancelled = () => false, today = berlinToday() } = {}) {
  const check = () => { if (cancelled()) throw new Cancelled(); };
  const text = yearText(key);
  onStep("Lese die Übersicht des Schuljahres " + text + " …");
  const [B, S, IO] = await Promise.all([lazy(import("./backup.js")), lazy(import("./share.js")), lazy(import("./sessionio.js"))]);
  const idx = await IO.retry(() => tapi("GET", "/api/teacher/schoolyears/" + key + "/index"));
  check();
  try { await fbAutoConnect(); } catch {}   // Inhalte der Feibeitsblätter (ohne Verbindung kommen nur die Codes mit)
  const fb = T.fb;
  const units = Array.isArray(idx.units) ? idx.units : [], lessons = Array.isArray(idx.lessons) ? idx.lessons : [], unitIds = new Set(units.map((u) => u.id));
  if (!units.length && !lessons.length) throw new Error("Im Schuljahr " + text + " gibt es keine Unterrichtseinheiten und Sitzungen (mehr).");
  const courses = Array.isArray(idx.gsCourses) ? idx.gsCourses : [];
  const gsShortOf = (klass) => { const k = courses.find((x) => x && x.id === klass); return k ? k.short : null; };
  const zip = new ZipBlob(), notes = [], missing = [], share = [], tot = idx.totals || {};
  if ((tot.units || 0) > units.length) missing.push((tot.units - units.length) + " Unterrichtseinheiten (zu viele für eine Sicherung)");
  if ((tot.lessons || 0) > lessons.length) missing.push((tot.lessons - lessons.length) + " Sitzungen (zu viele für eine Sicherung)");
  const order = (a, b) => subjectOrder(a.subject) - subjectOrder(b.subject) || String(a.klass).localeCompare(String(b.klass), "de", { numeric: true });
  const sorted = [...units].sort((a, b) => order(a, b) || String((a.params || {}).start || "").localeCompare(String((b.params || {}).start || "")) || String(a.title || "").localeCompare(String(b.title || ""), "de"));
  const loose = lessons.filter((l) => !l.unitId || !unitIds.has(l.unitId));
  // Fortschritt: je Einheit zwei Dateien (wieder laden, teilen), gewichtet mit ihren Sitzungen; je Sitzung ohne Einheit eine
  const weight = (u) => 1 + lessons.filter((l) => l.unitId === u.id).length;
  const total = sorted.reduce((n, u) => n + 2 * weight(u), 0) + loose.length;
  let done = 0, gsExample = null;
  const step = (n) => { done += n; onProgress(done, total); };
  onProgress(0, total);
  for (const [i, u] of sorted.entries()) {
    check();
    const head = "Einheit " + (i + 1) + " von " + sorted.length + " (" + subjectFolderName(u.subject) + ")";
    onStep(head + " …");
    const full = (await IO.retry(() => tapi("GET", "/api/teacher/units/" + u.id))).unit;
    check();
    const gsShort = gsShortOf(u.klass) || (full && full.course && full.course.gs ? full.course.gs.short : null);
    const tag = subjectFolderName(u.subject) + " · " + unitFolderName(u, gsShort) + ": ";
    // 1) wieder laden: die Datei von „Einheit als Datei herunterladen“ – mit dem Archiv vertretener Sitzungen; fehlt eine Datei, steht das in missing
    let r1;
    try { r1 = await B.buildUnitZip(full, { full: true, cancelled, onStep: (m) => onStep(head + " · Wieder laden · " + m) }); }
    catch (e) { if (e && e.cancelled) throw e; throw new Error("„" + unitFolderName(u, gsShort) + "“ (" + subjectFolderName(u.subject) + ") ließ sich nicht sichern – " + (e && e.message ? e.message : e)); }
    check();
    // als Blob übernommen (addBlob: Prüfsumme in Stücken, keine Kopie) – eine Einheit mit vielen Präsentationen läge sonst ganz im Arbeitsspeicher (iPad)
    const p1 = await zip.addBlob(reloadUnitPath(u, gsShort), r1.blob);
    if (u.subject === GS_SUBJECT && !gsExample) gsExample = p1;
    notes.push(...(r1.notes || []).map((x) => tag + x)); missing.push(...(r1.missing || []).map((x) => tag + x));
    step(weight(u));
    // 2) zum Teilen: die Datei von „Unterrichtseinheit mit KollegInnen teilen“
    check();
    try {
      const r2 = await S.buildShareZip(full, { cancelled, onStep: (m) => onStep(head + " · Zum Teilen · " + m) });
      check();
      await zip.addBlob(shareUnitPath(u, gsShort), r2.blob);
      share.push(...shareGaps(r2).map((x) => tag + x), ...(r2.notes || []).map((x) => tag + x));
    } catch (e) {
      if (e && e.cancelled) throw e;
      share.push(tag + "Die Datei zum Teilen ließ sich nicht erstellen (" + (e && e.message ? e.message : e) + "). Die Einheit liegt vollständig in „" + RELOAD_DIR +
        "“ – nach dem Laden lässt sie sich in Unterricks wieder teilen.");
    }
    step(weight(u));
  }
  // Sitzungen ohne Einheit: je Lerngruppe ein Ordner, je Sitzung ihre Sitzungsdatei
  const groups = new Map();
  for (const l of loose) { const k = l.subject + "|" + l.klass; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); }
  let n = 0;
  for (const g of [...groups.values()].sort((a, b) => order(a[0], b[0]))) {
    const gsShort = gsShortOf(g[0].klass), dir = zip.unique(looseDir(g[0].subject, g[0].klass, gsShort), true);
    if (g[0].subject === GS_SUBJECT && !gsExample) gsExample = dir;
    const tag = subjectFolderName(g[0].subject) + " · " + looseFolderName(g[0].klass, gsShort) + " · ";
    for (const l of [...g].sort((a, b) => String(a.date || "￿").localeCompare(String(b.date || "￿")) || (a.createdAt || 0) - (b.createdAt || 0))) {
      check();
      n++;
      const head = "Sitzung ohne Einheit " + n + " von " + loose.length;
      onStep(head + " …");
      const detail = await IO.retry(() => tapi("GET", "/api/teacher/lessons/" + l.id + "?full=1"));
      const name = looseSessionName(l);
      const s = await IO.buildSessionZip(detail, { fb, full: true, cancelled, fileName: name, onStep: (m) => onStep(head + ": " + m) });
      const at = zip.add(dir + "/" + s.name, s.bytes), short = at.slice(dir.length + 1) + ": ";
      notes.push(...(s.notes || []).map((x) => tag + short + x)); missing.push(...(s.missing || []).map((x) => tag + short + x));
      step(1);
    }
  }
  check();
  const counts = { units: units.length, lessons: lessons.length, loose: loose.length };
  zip.add(README_NAME, te.encode(yearReadme({ text, when: dmy(today), counts, gsExample, notes, missing, share })));
  return { blob: zip.finish(), name: yearZipName(key, today), counts, notes, missing, share, mark: idx.mark || null, unitIds: [...unitIds] };
}

/* ---------- Karte in den Einstellungen ---------- */
const DELETED = "Gelöscht werden nur die Unterrichtseinheiten und Sitzungen des gewählten Schuljahres mit allem, was an ihnen hängt: Materialien, Präsentationen, " +
  "Planungsverläufe, Schulportal-Einträge bzw. Verlaufspläne, Hausaufgaben, Drucklisten, Verknüpfungen und Entwürfe von Feibeitsblättern, Vertretungen, " +
  "Ergebnisse von Umfragen und Wortwolken, die Freischaltungen der Schüler:innen und die Links für Kolleg:innen zu diesen Sitzungen und Einheiten – " +
  "in der Grundschule auch Bildkarten und Elternlinks. Ein Podcast wird nur gelöscht, wenn an seinem Tag danach keine Sitzung mehr liegt (er gilt für den ganzen Unterrichtstag).";
const KEPT = "Es bleiben: Ihr Zugang, die Kurse mit ihren Stundenplänen (auch die Grundschulkurse), die Planungsgrundlagen, die unterrichtsfreien Tage, die KI-, " +
  "Connector- und Feibeitsblatt-Einstellungen, die Einheiten und Sitzungen anderer Schuljahre und alles ganz ohne Termin. Die Feibeitsblätter selbst bleiben im Feibeitsblatt.";
const RULE = "Ein Schuljahr reicht vom 1. August bis zum 31. Juli. Eine Einheit gehört zum Schuljahr ihrer ersten Sitzung mit Termin – ihre Sitzungen gehen mit ihr, " +
  "auch wenn einzelne ins nächste Schuljahr fallen. Sitzungen ohne Einheit gehören zum Schuljahr ihres Termins.";

let flow = false;   // läuft schon ein Ablauf (auch aus einer inzwischen neu gezeichneten Karte)?
/* today: nur für Tests (sonst der heutige Tag in Berlin beim Klick) */
export function yearCard({ today = null } = {}) {
  const status = h("p", { class: "small yb-status", role: "status" });
  const btn = h("button", { class: "btn danger", type: "button", id: "yb-start", onclick: () => startYearBackup(btn, status, today || berlinToday()) }, YEAR_LABEL);
  return h("section", { class: "card dangerzone yearcard", id: "yearcard" }, h("h2", { text: YEAR_LABEL }),
    h("p", { class: "small", text: "Am Ende eines Schuljahres sichern Sie hier alle Unterrichtseinheiten mit ihren Sitzungen – auch die der Grundschule – in einer ZIP-Datei und löschen sie danach aus Unterricks. " + RULE }),
    h("p", { class: "small", text: "In der ZIP-Datei liegen zwei Ordner:" }),
    h("ul", { class: "small yb-dirs" },
      h("li", null, h("strong", { text: "„" + RELOAD_DIR + "“" }), " – je Einheit die Datei von „Einheit als Datei herunterladen“ (in einer neuen Einheit über „Einheit aus Datei laden“ wieder ladbar, auch in der Grundschule) und je Sitzung ohne Einheit ihre Sitzungsdatei („Sitzung aus Datei laden“)."),
      h("li", null, h("strong", { text: "„" + SHARE_DIR + "“" }), " – je Einheit die Datei von „Unterrichtseinheit mit KollegInnen teilen“ zum Weitergeben.")),
    h("p", { class: "small", text: DELETED }), h("p", { class: "small", text: KEPT }),
    h("p", { class: "small", text: "Vor dem Sichern fragt Unterricks Ihr Passwort ab. Gelöscht wird erst, wenn die Sicherung heruntergeladen ist und Sie das Löschen noch einmal bestätigen." }),
    h("div", { class: "row" }, btn), status);
}

/* Knopf sperren, ohne ihm den Fokus zu nehmen (aria-disabled statt disabled, wie „Alle prüfen und aktualisieren“) → Funktion zum Freigeben */
function holdButton(btn, label) {
  const old = Array.from(btn.childNodes);
  btn.setAttribute("aria-disabled", "true"); btn.setAttribute("aria-busy", "true");
  clear(btn).append(h("span", { class: "spin", "aria-hidden": "true" }), label);
  return () => { btn.removeAttribute("aria-disabled"); btn.removeAttribute("aria-busy"); clear(btn).append(...old); };
}

export async function startYearBackup(btn, status, today = berlinToday()) {
  if (flow) return;
  flow = true;
  try {
    stateLine(status, "");
    let r;
    try { r = await tapi("GET", "/api/teacher/schoolyears"); }
    catch (e) { stateLine(status, "Die Schuljahre ließen sich nicht laden: " + e.message, "err"); errToast(e); return; }
    const list = yearOptions(r), undated = undatedOf(r);
    if (!list.length) {
      const msg = "Es gibt keine Unterrichtseinheiten und Sitzungen mit Termin – nichts zu sichern und zu löschen." +
        (undated.units || undated.lessons ? " Ohne Termin (bleiben, wie sie sind): " + countText(undated.units, undated.lessons) + "." : "");
      stateLine(status, msg); toast(msg, "", 7000);
      return;
    }
    const year = await askYear(list, undated, today);
    await settle();
    if (!year) return;
    const authKey = await askYearPassword(year);
    await settle();
    if (!authKey) return;
    const backup = await runYearBackup(year, status, today);
    if (!backup) return;
    if (!(await confirmYearDelete(year, backup, today))) { stateLine(status, "Die Sicherung des Schuljahres " + year.text + " ist heruntergeladen – gelöscht wurde nichts."); return; }
    await deleteYear(btn, status, year, authKey, backup);
  } catch (e) { errToast(e); }
  finally {
    flow = false;
    // der Fokus fiel unterwegs auf die Seite (z. B. mit dem gesperrten „Weiter“ beim Prüfen des Passworts): zurück auf den Knopf
    await settle();
    const a = document.activeElement;
    if (btn.isConnected && (!a || a === document.body || !a.isConnected)) btn.focus();
  }
}
/* den vorigen Dialog erst ganz schließen lassen (er gibt den Fokus an den Knopf zurück), bevor der nächste aufgeht – so gilt der Knopf als Auslöser */
const settle = () => new Promise((r) => setTimeout(r, 0));

/* 1) Schuljahr wählen → {key, text, from, to, units, lessons} oder null */
function askYear(list, undated, today) {
  return new Promise((resolve) => {
    let done = false;
    const pre = defaultYear(list, today);
    const radios = list.map((y) => h("input", { type: "radio", name: "yb-year", id: "yb-y-" + y.key, value: y.key, checked: y.key === pre ? true : null }));
    const err = h("p", { class: "err yb-err", role: "alert", id: "yb-err" });
    const set = h("fieldset", { class: "yb-years", id: "yb-years" }, h("legend", { text: "Schuljahr" }),
      h("div", { class: "yb-list" }, list.map((y, i) => h("label", { class: "checkrow yb-year", for: "yb-y-" + y.key }, radios[i], h("span", { text: optionText(y, today) })))));
    for (const r of radios) r.addEventListener("change", () => { set.removeAttribute("aria-invalid"); set.removeAttribute("aria-describedby"); err.textContent = ""; });
    // Enter auf einem Schuljahr wie „Weiter“ (wie im Passwortfeld)
    set.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); const p = set.closest(".modal"), b = p && p.querySelector("footer .btn.primary"); if (b) b.click(); } });
    modal({ title: YEAR_LABEL, wide: true, onClose: () => { if (!done) resolve(null); },
      body: (el) => el.append(...nn(
        h("p", { class: "small", text: "Welches Schuljahr möchten Sie sichern und danach löschen? " + RULE + " Spätere Schuljahre bleiben unverändert." }),
        set,
        undated.units || undated.lessons ? h("p", { class: "hint", text: "Ohne Termin: " + countText(undated.units, undated.lessons) + " – sie gehören zu keinem Schuljahr und bleiben, wie sie sind." }) : null,
        err)),
      actions: [{ label: "Abbrechen", onClick: () => { done = true; resolve(null); } },
        { label: "Weiter", class: "primary", onClick: () => {
          const c = radios.find((x) => x.checked);
          if (!c) {
            err.textContent = "Bitte wählen Sie ein Schuljahr.";
            set.setAttribute("aria-invalid", "true"); set.setAttribute("aria-describedby", "yb-err");
            radios[0].focus();
            return false;
          }
          done = true; resolve(list.find((y) => y.key === c.value));
        } }] });
    // der Fokus beginnt auf dem vorausgewählten Schuljahr (wie beim Tab in eine Gruppe von Optionsfeldern), sonst auf dem ersten
    (radios.find((x) => x.checked) || radios[0]).focus();
  });
}

/* 2) Passwort abfragen und vom Server prüfen lassen (Sperren wie bei der Anmeldung) → authKey oder null */
function askYearPassword(year) {
  return new Promise((resolve) => {
    let done = false;
    const pw = h("input", { id: "yb-pw", type: "password", autocomplete: "current-password" }), msg = h("p", { class: "err", role: "alert" });
    modal({ title: "Schuljahr " + year.text + ": Passwort bestätigen", onClose: () => { if (!done) resolve(null); },
      body: (el) => el.append(h("p", { class: "small", text: "Gesichert und danach gelöscht werden " + plural(year.units, "Unterrichtseinheit", "Unterrichtseinheiten") + " und " +
          plural(year.lessons, "Sitzung", "Sitzungen") + " des Schuljahres " + year.text + ". Bitte bestätigen Sie mit Ihrem Unterricks-Passwort – danach stellt Unterricks die Sicherung zusammen. Gelöscht wird erst nach dem Herunterladen und Ihrer Bestätigung." }),
        h("div", { class: "field" }, h("label", { for: "yb-pw" }, "Unterricks-Passwort"), pw), msg),
      actions: [{ label: "Abbrechen", onClick: () => { done = true; resolve(null); } },
        { label: "Weiter", class: "primary", onClick: async (e) => {
          msg.textContent = "";
          if (!pw.value) { msg.textContent = "Bitte geben Sie Ihr Unterricks-Passwort ein."; pw.focus(); return false; }
          const b = e.currentTarget; b.disabled = true;
          try {
            const me = await tapi("GET", "/api/teacher/me");
            const s = await api("POST", "/api/teacher/salt", { body: { username: me.username } });
            const d = await deriveLogin(pw.value, s.salt, s.iterations);
            await tapi("POST", "/api/teacher/verify-password", { body: { authKey: d.authKey } });
            done = true; resolve(d.authKey);
          } catch (err) { msg.textContent = err.message; b.disabled = false; pw.focus(); pw.select(); return false; }
        } }] });
    pw.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); const p = pw.closest(".modal"), b = p && p.querySelector("footer .btn.primary"); if (b && !b.disabled) b.click(); } });
  });
}

/* 3) Sicherung erstellen (Fortschritt im Dialog, jederzeit abbrechbar – auch beim Verlassen der Seite) und herunterladen → Ergebnis oder null */
async function runYearBackup(year, status, today) {
  let stop = false, closed = false, finished = false;
  const st = h("p", { role: "status", text: "Bereite vor …" }), bar = h("i");
  const prog = h("div", { class: "progress", role: "progressbar", "aria-label": "Fortschritt der Sicherung", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "0" }, bar);
  const cancel = () => { if (stop || finished) return; stop = true; stateLine(status, "Die Sicherung wird abgebrochen …"); };
  // „Abbrechen“, Schließen und Esc brechen ab; das Schließen am Ende (fertig bzw. gescheitert) nicht
  const dlg = modal({ title: "Sicherung des Schuljahres " + year.text + " wird erstellt", onClose: () => { closed = true; cancel(); },
    body: (el) => el.append(st, prog, h("p", { class: "hint", text: "Bitte lassen Sie diese Seite geöffnet – je nach Menge der Präsentationen und Materialien dauert das einige Minuten. Gelöscht wird erst nach dem Herunterladen und Ihrer Bestätigung." })),
    actions: [{ label: "Abbrechen", onClick: cancel }] });
  onLeave(() => { if (finished) return; cancel(); if (!closed) dlg.close(); });   // Seite verlassen: abbrechen (es wurde nichts gelöscht)
  const guard = (ev) => { ev.preventDefault(); ev.returnValue = ""; };
  window.addEventListener("beforeunload", guard);
  try {
    const r = await trackWork(buildYearZip(year.key, { today, cancelled: () => stop, onStep: (m) => { st.textContent = m; },
      onProgress: (d, n) => { const p = n ? Math.min(100, Math.round((d / n) * 100)) : 100; bar.style.width = p + "%"; prog.setAttribute("aria-valuenow", String(p)); } }));
    if (stop) throw new Cancelled();
    finished = true;
    if (!closed) dlg.close();
    downloadBlob(r.blob, r.name, 30 * 60e3);
    stateLine(status, "Sicherung heruntergeladen: " + r.name + " (" + fmtBytes(r.blob.size) + ").", "ok");
    return { ...r, size: r.blob.size };
  } catch (e) {
    finished = true;
    if (!closed) dlg.close();
    if (e && e.cancelled) { const m = "Sicherung abgebrochen – es wurde nichts gelöscht."; stateLine(status, m); toast(m, "", 6000); }
    else { const m = "Die Sicherung ließ sich nicht erstellen: " + (e && e.message ? e.message : e) + " Es wurde nichts gelöscht."; stateLine(status, m, "err"); toast(m, "err", 12000); }
    return null;
  } finally { window.removeEventListener("beforeunload", guard); }
}

/* 4) letzte Bestätigung – erst nach dem Herunterladen; die Sicherung lässt sich hier (mit einem echten Klick) erneut herunterladen */
function confirmYearDelete(year, backup, today) {
  return new Promise((resolve) => {
    let done = false;
    const list = (title, xs) => (xs.length ? [h("h3", { text: title }), h("ul", { class: "small" }, xs.slice(0, 15).map((x) => h("li", { text: x })), xs.length > 15 ? h("li", { text: "… und " + (xs.length - 15) + " weitere" }) : null)] : []);
    const check = h("input", { type: "checkbox", id: "yb-ok" });
    const again = h("button", { class: "btn small", type: "button", onclick: () => downloadBlob(backup.blob, backup.name, 30 * 60e3) }, icon("download"), "Sicherung erneut herunterladen");
    const c = backup.counts;
    modal({ title: "Sicherung heruntergeladen – Schuljahr " + year.text + " jetzt löschen?", wide: true, onClose: () => { if (!done) resolve(false); },
      body: (el) => el.append(...nn(
        h("p", null, "Die Sicherung „", h("strong", { text: backup.name }), "“ (" + fmtBytes(backup.size) + ", " + countText(c.units, c.lessons) + ") wird heruntergeladen. Bitte prüfen Sie im Download-Ordner, ob sie vollständig gespeichert ist. Kam kein Download an, laden Sie sie hier erneut herunter."),
        h("div", { class: "row" }, again),
        ...list("Diese Dateien fehlen in der Sicherung – sie gingen beim Löschen verloren", backup.missing),
        ...list("Hinweise zur Sicherung", backup.notes),
        backup.share.length ? h("p", { class: "small", text: "Hinweise zu den Ordnern zum Teilen (z. B. fehlende Absätze oder noch nicht geplante Stunden) stehen in „" + README_NAME + "“ in der Sicherung." }) : null,
        yearPhase(year, today) === "current" ? h("p", { class: "err", text: "Das Schuljahr " + year.text + " läuft noch: Auch seine noch kommenden Sitzungen werden gelöscht." }) : null,
        year.later ? h("p", { class: "small", text: year.later === 1
          ? "Darunter ist 1 Sitzung nach dem " + dmy(year.to) + ": Sie gehört zu einer Einheit dieses Schuljahres und wird mit ihr gesichert und gelöscht."
          : "Darunter sind " + year.later + " Sitzungen nach dem " + dmy(year.to) + ": Sie gehören zu Einheiten dieses Schuljahres und werden mit ihnen gesichert und gelöscht." }) : null,
        h("p", { class: "small", text: DELETED }),
        h("p", { class: "small", text: "Endgültig gelöscht werden " + plural(c.units, "Unterrichtseinheit", "Unterrichtseinheiten") + " und " + plural(c.lessons, "Sitzung", "Sitzungen") +
          " des Schuljahres " + year.text + ". Das lässt sich nicht rückgängig machen. Andere Schuljahre und alles ganz ohne Termin bleiben." }),
        h("label", { class: "checkrow", for: "yb-ok" }, check, " Die Sicherung ist vollständig gespeichert – jetzt das Schuljahr " + year.text + " löschen."))),
      actions: [{ label: "Abbrechen – nichts löschen", onClick: () => { done = true; resolve(false); } },
        { label: "Jetzt endgültig löschen", class: "danger", onClick: () => { if (!check.checked) { check.focus(); toast("Bitte zuerst das Kästchen bestätigen.", "err", 5000); return false; } done = true; resolve(true); } }] });
  });
}

/* 5) Löschen: nur, wenn sich seit der Sicherung an diesem Schuljahr nichts geändert hat (mark; sonst 409 „changed“), dann die Dateien in Runden */
const changedText = (e) => {
  const m = (e && e.message) || "Seit der Sicherung hat sich an diesem Schuljahr etwas geändert (z. B. über Claude oder ein anderes Gerät). Es wurde nichts gelöscht.";
  return /neu erstellen/i.test(m) ? m : m + " Bitte die Sicherung neu erstellen.";
};
async function deleteYear(btn, status, year, authKey, backup) {
  if (!backup.mark) { stateLine(status, "Die Sicherung ist heruntergeladen, aber ihr Stand ließ sich nicht prüfen – es wurde nichts gelöscht. Bitte die Sicherung neu erstellen.", "err"); return; }
  const release = holdButton(btn, "Lösche …");
  try {
    stateLine(status, "Lösche das Schuljahr " + year.text + " …");
    let r = null;
    try { r = await tapi("POST", "/api/teacher/schoolyears/" + year.key + "/delete", { body: { authKey, mark: backup.mark } }); }
    catch (e) {
      if (e && e.code === "changed") { const m = changedText(e); stateLine(status, m, "err"); toast(m, "err", 12000); return; }
      // Verbindung abgerissen bzw. Fehler des Servers: vielleicht ist trotzdem schon gelöscht – dann den wahren Stand zeigen und aufräumen
      if (!(e && e.status >= 400 && e.status < 500)) {
        let now = null; try { now = yearOptions(await tapi("GET", "/api/teacher/schoolyears")); } catch {}
        if (now && !now.some((y) => y.key === year.key)) r = { deleted: { units: backup.counts.units, lessons: backup.counts.lessons }, pending: 1 };
      }
      if (!r) { stateLine(status, "Nicht gelöscht: " + (e && e.message ? e.message : e), "err"); errToast(e); return; }
    }
    // gesicherte Sitzungen, die auf diesem Gerät auf eine gelöschte Einheit warteten (Einheit aus Datei laden), gelten nicht mehr
    try { const B = await lazy(import("./backup.js")); for (const id of backup.unitIds) await B.dropPending(id); } catch {}
    const d = r.deleted || {}, msg = "Das Schuljahr " + year.text + " ist gelöscht: " + plural(count(d.units), "Einheit", "Einheiten") + " und " + plural(count(d.lessons), "Sitzung", "Sitzungen") + ".";
    if (r.pending > 0) await cleanupRounds(status, r.pending, msg);
    else stateLine(status, msg, "ok");
    toast(msg, "ok", 9000);
  } finally { release(); }
}
/* restliche Dateien der gelöschten Sitzungen löschen (in Runden; ein unterbrochenes Aufräumen setzt das Öffnen der Einstellungen fort) */
async function cleanupRounds(status, pending, msg) {
  let total = pending;
  for (let i = 0; i < 400 && pending > 0; i++) {
    total = Math.max(total, pending);
    stateLine(status, msg + " Lösche die Dateien der gelöschten Sitzungen … (" + (total - pending) + " von " + total + ")");
    try { pending = (await tapi("POST", "/api/teacher/reset/cleanup")).pending; }
    catch (e) { stateLine(status, msg + " Die Dateien ließen sich noch nicht alle löschen (" + e.message + ") – beim nächsten Öffnen der Einstellungen geht es weiter.", "err"); return; }
  }
  if (pending > 0) stateLine(status, msg + " Es sind noch Dateien zu löschen – beim nächsten Öffnen der Einstellungen geht es weiter.", "err");
  else stateLine(status, msg, "ok");
}
