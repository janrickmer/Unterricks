// trashlib.js – Papierkorb (Nachtrag 74): Bezeichnungen und Texte, die Unterricks (Seite „Papierkorb“, Hinweise in der Sitzung) und der Konnektor
// (list_trash, Antworten der Lösch-Werkzeuge) gemeinsam nutzen. Reine Funktionen, keine Seitenzugriffe – auch im Worker geladen.
import { GS_SUBJECT, subjectName, formatCode } from "./shared.js";

export const TRASH_DAYS = 30;
export const TRASH_KIND_LABEL = { material: "Material", fb_draft: "Feibeitsblatt-Entwurf", fb_link: "Verknüpfung eines Feibeitsblatts", lesson: "Sitzung", unit: "Unterrichtseinheit" };
const AREA = { student: "für Schüler:innen", teacher: "nur für die Lehrkraft", print: "zum Ausdrucken", presentation: "Präsentation" };

const dmy = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(String(iso || "")) ? iso.split("-").reverse().join(".") : "");
/* Datum (Europe/Berlin) zu einem Zeitpunkt, z. B. „08.01.2027“ */
export const trashDay = (ms) => new Date(ms).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });
const dat = (n, one, many) => (n === 1 ? "einem " + one : n + " " + many);   // nach „mit“

/* Kurs bzw. Klasse eines Eintrags, z. B. „Politik und Wirtschaft 8A“ oder (Grundschule) die Kurzbezeichnung des Kurses; courseLabel(klass) liefert sie */
export function trashCourse(place, courseLabel = () => "") {
  const p = place || {};
  if (p.subject === GS_SUBJECT) return courseLabel(p.klass) || "Grundschule";
  return [subjectName(p.subject), p.klass].filter(Boolean).join(" ");
}

/* Wo das Gelöschte lag – bei einer Einheit Fach und Klasse, sonst die Sitzung mit Kurs und Datum */
export function trashWhere(item, courseLabel) {
  const p = (item && item.place) || {}, course = trashCourse(p, courseLabel);
  if (item.kind === "unit") return course;
  const when = [course, dmy(p.date)].filter(Boolean).join(", ");
  if (item.kind === "lesson") return when + (p.cancelled ? " – Ausfall" : "");
  return "Sitzung „" + (p.lessonTitle || "ohne Titel") + "“" + (when ? " (" + when + ")" : "");
}

/* Was mit dem Eintrag zusammen im Papierkorb liegt bzw. was dabei unberührt blieb – ein Satzteil ohne Punkt, "" = nichts zu sagen */
export function trashDetails(item) {
  const i = (item && item.info) || {};
  if (item.kind === "lesson") {
    const parts = [];
    if (i.materials) parts.push(dat(i.materials, "Material", "Materialien"));
    if (i.presentation) parts.push("Präsentation");
    if (i.chat) parts.push("Planungsverlauf");
    if (i.sheets) parts.push(dat(i.sheets, "Feibeitsblatt", "Feibeitsblättern"));
    if (i.drafts) parts.push(dat(i.drafts, "Feibeitsblatt-Entwurf", "Feibeitsblatt-Entwürfen"));
    return parts.length ? "mit " + parts.join(", ").replace(/, ([^,]*)$/, " und $1") : "";
  }
  if (item.kind === "unit") {
    const n = Number(i.lessons) || 0;
    return n ? "samt " + (n === 1 ? "einer Sitzung" : n + " Sitzungen") : "ohne Sitzungen";
  }
  if (item.kind === "fb_link") return "Code " + formatCode(i.code || "") + " – das Feibeitsblatt selbst und seine Abgaben sind im Feibeitsblatt geblieben";
  if (item.kind === "fb_draft") return i.code ? "schon angelegt als Code " + formatCode(i.code) + " – das Blatt bleibt im Feibeitsblatt" : "";
  if (item.kind === "material") return i.cards ? "Bildkarten" : AREA[i.area] || "";
  return "";
}

/* Eine Zeile zum Eintrag, z. B. für list_trash und die Antworten des Konnektors */
export function trashLine(item, courseLabel) {
  const d = trashDetails(item), w = trashWhere(item, courseLabel);
  return (TRASH_KIND_LABEL[item.kind] || "Eintrag") + " „" + item.title + "“" + (w ? " – " + w : "") + (d ? " (" + d + ")" : "");
}
