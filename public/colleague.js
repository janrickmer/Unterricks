// colleague.js – Ansicht für Kolleg:innen (Nachtrag 51, Wunsch der Lehrkraft vom 29.11.2026): erreichbar nur über den Link, den die Lehrkraft für genau
// eine Person erstellt hat (#/kollegium/<Token>), ohne Anmeldung, nur lesen. Eine Sitzung bzw. alle Sitzungen einer Unterrichtseinheit mit Schulportal-Eintrag
// (Grundschule: Verlaufsplan), Zusammenfassung für die Lehrkraft, Kurzplan, Hausaufgabe, Feibeitsblättern (nur Titel) und den Dateien für die Lehrkraft zum
// Herunterladen – immer im aktuellen Stand (bei einer Einheit auch später geplante Sitzungen). Nie: Ideen, Planungsverlauf, Codes, Abgaben. Die Seite
// speichert nichts auf dem Gerät und importiert keine Module der Lehrkraft. Nur textContent/DOM-APIs.
import { h, clear, api, icon, downloadUrl, downloadBlob, fileIcon, fmtBytes, toast, privacyLink } from "./ui.js";
import { render, onLeave } from "./app.js";
import { fmtDay, GS_SUBJECT } from "./shared.js";
import { lazy } from "./update.js";
import { paintPortalPreview, paintPlanPreview } from "./portalview.js";
import { KNOWLEDGE_TITLE } from "./knowledge.js";

export const COLLEAGUE_FOOTER = "Diese Seite ist nur über den Link erreichbar, den die Lehrkraft für Sie erstellt hat. Bitte geben Sie ihn nicht weiter. Sie zeigt immer den aktuellen Stand der Planung; diese Seite speichert nichts auf Ihrem Gerät.";
const AREA_LABEL = { student: "Material für Schüler:innen", teacher: "Material für die Lehrkraft", print: "Zum Ausdrucken", presentation: "Präsentation" };
export const lessonHead = (l) => [l.date ? fmtDay(l.date) : "Termin noch offen", l.startTime ? l.startTime + " Uhr" : null, Number.isInteger(l.durationMin) && l.durationMin > 0 ? l.durationMin + " Minuten" : null].filter(Boolean).join(" · ");

/* Eine Datei: Dateien über einen signierten Link (Download), Textmaterial als A4-PDF, Links als Adresse in einem neuen Tab */
async function fetchFile(token, f, btn) {
  btn.disabled = true; btn.setAttribute("aria-busy", "true");
  try {
    const r = await api("POST", "/api/kollegium/datei", { body: { token, fileId: f.id } });
    if (r.kind === "file") downloadUrl(r.url, r.name);
    else if (r.kind === "text") {
      const { markdownToPdf } = await lazy(import("./pdfmaker.js"));
      downloadBlob(await markdownToPdf(String(r.name).replace(/\.(md|txt)$/i, ""), r.text || ""), String(r.name).replace(/\.(md|txt|pdf)$/i, "") + ".pdf");
    } else if (r.kind === "link" && /^https?:\/\//i.test(r.url)) { const web = r.url; window.open(web, "_blank", "noopener"); }   // Adresse im Netz (kein Link des Servers)
  } catch (e) { toast(e.message || String(e), "err"); }
  finally { btn.disabled = false; btn.removeAttribute("aria-busy"); }
}
function filesDom(token, files) {
  const groups = ["presentation", "teacher", "print", "student"].map((a) => [a, files.filter((f) => f.area === a)]).filter(([, xs]) => xs.length);
  if (!groups.length) return h("p", { class: "muted small", text: "Zu dieser Sitzung gibt es keine Dateien." });
  return h("div", { class: "kl-files" }, groups.map(([a, xs]) => h("section", { class: "kl-fgroup" }, h("h4", { text: AREA_LABEL[a] || "Material" }),
    h("div", { class: "list" }, xs.map((f) => {
      const meta = f.kind === "text" ? "Text (als A4-PDF)" : f.kind === "link" ? "Link" : (f.cards ? "Bildkarten · " : "") + (f.size ? fmtBytes(f.size) : "");
      const label = f.kind === "link" ? "Öffnen" : "Herunterladen";
      const btn = h("button", { class: "btn kl-dl", type: "button", "aria-label": label + " – " + f.name, onclick: (e) => fetchFile(token, f, e.currentTarget) }, icon(f.kind === "link" ? "link" : "download"), label);
      return h("div", { class: "item", dataset: { file: f.id } }, fileIcon(f.name, f.kind === "file" ? "application/pdf" : "", f.kind === "link" ? "link" : "file"),
        h("div", { class: "main" }, h("div", { class: "name", text: f.name }), h("div", { class: "meta", text: f.ready ? meta : "Wird gerade erstellt – bitte später noch einmal versuchen." })),
        f.ready ? h("div", { class: "acts" }, btn) : null);
    })))));
}
/* eine Sitzung als Karte (aufklappbar bei einer Einheit, open = aufgeklappt) */
export function lessonDom(token, l, gs, { fold = false, open = false, n = null } = {}) {
  const nameOf = new Map(l.files.map((f) => [f.id, f]));
  const plan = l.portal ? (gs ? paintPlanPreview(h("div", { class: "portal-preview" }), l.portal, { fileOf: (id) => (nameOf.get(id) ? { name: nameOf.get(id).name, status: "ready" } : null), href: () => "#" })
    : paintPortalPreview(h("div", { class: "portal-preview" }), l.portal)) : h("p", { class: "muted", text: "Noch nicht geplant." });
  // Verweise im Verlaufsplan öffnen hier nichts (die Dateien stehen darunter zum Herunterladen)
  for (const a of plan.querySelectorAll("a.pdfref")) { a.removeAttribute("href"); a.removeAttribute("target"); a.setAttribute("role", "text"); }
  const parts = [
    l.cancelled ? h("p", { class: "notice", text: "Diese Sitzung fällt aus." }) : null,
    l.summary ? h("section", { class: "kl-sec" }, h("h4", { text: "Zusammenfassung der Sitzung für die Lehrkraft" }), h("p", { class: "prewrap", text: l.summary })) : null,
    // Nachtrag 68, Änderung 3: Fachwissen für die Lehrkraft (Gymnasium) – nur, wenn es eines gibt
    l.knowledge ? h("section", { class: "kl-sec" }, h("h4", { text: KNOWLEDGE_TITLE }), h("p", { class: "prewrap", text: l.knowledge })) : null,
    h("section", { class: "kl-sec" }, h("h4", { text: gs ? "Verlaufsplan" : "Schulportal-Eintrag (Verlaufsplan)" }), plan),
    l.teacherPlan && l.teacherPlan.length ? h("section", { class: "kl-sec" }, h("h4", { text: "Kurzplan für die Lehrkraft" }),
      h("ol", { class: "kl-kurz" }, l.teacherPlan.map((p) => h("li", null, (p.steps || []).map((s) => h("p", { text: s })))))) : null,
    l.homework ? h("section", { class: "kl-sec" }, h("h4", { text: "Hausaufgabe" }), paintPortalPreview(h("div", { class: "hwtext" }), l.homework)) : null,
    l.sheets && l.sheets.length ? h("section", { class: "kl-sec" }, h("h4", { text: "Feibeitsblätter" }), h("ul", null, l.sheets.map((t) => h("li", { text: t })))) : null,
    h("section", { class: "kl-sec" }, h("h4", { text: "Dateien" }), filesDom(token, l.files)),
  ].filter(Boolean);
  const title = (n ? "Sitzung " + n + ": " : "") + (l.title || "Sitzung");
  if (!fold) return h("article", { class: "card kl-lesson", dataset: { lesson: l.id } }, h("p", { class: "kl-when", text: lessonHead(l) }), ...parts);
  const d = h("details", { class: "card kl-lesson fold", dataset: { lesson: l.id } }, h("summary", null, h("h3", { text: title }), h("span", { class: "kl-when small muted", text: lessonHead(l) })), h("div", { class: "kl-body" }, ...parts));
  if (open) d.open = true;
  return d;
}
function unitDom(u) {
  return h("section", { class: "card kl-unit", "aria-labelledby": "kl-unit-h" }, h("h2", { id: "kl-unit-h", text: "Unterrichtseinheit" }),
    u.thema ? h("p", { class: "kl-thema", text: u.thema }) : null,
    u.basis ? h("p", { class: "small muted", text: "Planungsgrundlage: " + u.basis }) : null,
    u.lernaufgabe ? h("div", { class: "kl-sec" }, h("h4", { text: "Zentrale Lernaufgabe" }), h("p", { class: "prewrap", text: u.lernaufgabe })) : null,
    u.ausgangslage ? h("div", { class: "kl-sec" }, h("h4", { text: "Ausgangslage" }), h("p", { class: "prewrap", text: u.ausgangslage })) : null,
    u.schritte.length ? h("div", { class: "kl-sec" }, h("h4", { text: "Lernschritte" }), h("ol", null, u.schritte.map((s) => h("li", null, h("strong", { text: s.titel }), s.beschreibung ? " – " + s.beschreibung : "")))) : null,
    u.stunden.length ? h("div", { class: "kl-sec" }, h("h4", { text: "Stunden der Einheit" }), h("ol", { class: "kl-stunden" }, u.stunden.map((s) => h("li", null, (s.frage || "(noch offen)") + " – " + (s.date ? fmtDay(s.date) : "ohne Termin"),
      s.kompetenz ? h("div", { class: "small muted", text: "Kompetenz" + (u.upperList ? " (KCGO)" : "") + ": " + s.kompetenz }) : null)))) : null);
}

/* #/kollegium/<Token> */
export async function colleaguePage(token) {
  const bar = h("header", { class: "topbar parents-bar" }, h("div", { class: "inner" },
    h("span", { class: "brand" }, h("img", { src: "/icon.svg", alt: "" }), "Unterricks"), h("span", { class: "pv-badge", text: "Für Kolleg:innen" })));
  const main = h("main", { class: "colleague", "data-settle": "" }, h("div", { class: "skeleton", text: "Lade …" }));
  render(bar, main, h("footer", { class: "parents-foot" }, h("p", { class: "small muted", text: COLLEAGUE_FOOTER }), h("p", { class: "small" }, privacyLink(true))));
  let stopped = false;
  onLeave(() => { stopped = true; });
  let d;
  try { d = await api("POST", "/api/kollegium/ansicht", { body: { token } }); }
  catch (e) {
    if (stopped) return;
    clear(main).append(h("h1", { text: "Geteilte Unterrichtsplanung" }), h("p", { class: "notice err", role: "alert", text: e.message || String(e) }));
    return;
  }
  if (stopped) return;
  const gs = d.school === "gs" || d.subject === GS_SUBJECT;
  document.title = (d.scope === "unit" && d.unit ? d.unit.title : (d.lessons[0] && d.lessons[0].title) || "Unterricht") + " – Unterricks";
  const h1 = h("h1", { tabindex: "-1", text: d.scope === "unit" && d.unit ? d.unit.title || "Unterrichtseinheit" : (d.lessons[0] && d.lessons[0].title) || "Sitzung" });
  const sub = h("p", { class: "kl-sub", text: [d.subjectName, d.group].filter(Boolean).join(" · ") });
  const hello = h("p", { class: "small muted", text: "Geteilt für " + d.name + " – nur zum Ansehen und Herunterladen." });
  const body = d.scope === "unit"
    // Wunsch der Lehrkraft vom 29.11.2026: oben die aufklappbaren Sitzungen, darunter die Angaben zur Einheit (Leupold-Schema, Stunden)
    ? [h("h2", { class: "kl-h2", text: d.lessons.length ? "Sitzungen (" + d.lessons.length + ")" : "Noch keine Sitzungen" }),
      ...d.lessons.map((l) => lessonDom(token, l, gs, { fold: true, n: l.n || null, open: d.lessons.length === 1 })), d.unit ? unitDom(d.unit) : null]
    : d.lessons.map((l) => lessonDom(token, l, gs));
  // erste Seite nach dem Öffnen des Links: der Fokus bleibt am Anfang (wie in der Elternansicht)
  clear(main).append(h("header", { class: "page-head" }, h1, sub, hello), ...body.filter(Boolean));
}
