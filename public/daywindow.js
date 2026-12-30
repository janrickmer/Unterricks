// daywindow.js – die Knöpfe je Tag unter dem Namen des Tages (Kalender und Liste der Startseite, Umbau 3.H5) und ihre Fenster: der orange mit Drucker für die
// Druckaufträge, darunter der rote mit Rucksack für die Gegenstände zum Mitbringen. Die Zahlen kommen aus GET /api/teacher/print-days, der Inhalt erst beim
// Öffnen aus GET /api/teacher/print-day. Das orange Fenster ist dasselbe Feld wie der große Kasten (printnext.js). Nur DOM-APIs, kein innerHTML.
import { h, clear, icon, modal, confirmDialog } from "./ui.js";
import { onLeave } from "./app.js";
import { tapi } from "./teacher.js";
import { printNextCards, longDay } from "./printnext.js";
import { subjectShort, classShort } from "./shared.js";

export const PACK_CONFIRM_TITLE = "ZIP-Datei wird noch gepackt";
export const PACK_CONFIRM_TEXT = "Wenn Sie das Fenster jetzt schließen, entsteht keine ZIP-Datei. Trotzdem schließen?";
export const printTitle = (date) => "Druckaufträge für " + longDay(date);
export const bringTitle = (date) => "Mitbringen am " + longDay(date);
const WD = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const shortDay = (iso) => WD[new Date(iso + "T12:00:00Z").getUTCDay()] + ", " + iso.slice(8, 10) + "." + iso.slice(5, 7) + ".";
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
export const printLabel = (date, n) => "Druckaufträge für " + shortDay(date) + ": " + plural(n, "Datei", "Dateien");
export const bringLabel = (date, n) => "Mitbringen am " + shortDay(date) + ": " + plural(n, "Gegenstand", "Gegenstände");

const KINDS = [
  { kind: "print", cls: "dk-print", ico: "printer", count: (c) => c.files, label: printLabel, open: (date) => openPrintWindow(date) },
  { kind: "bring", cls: "dk-bring", ico: "rucksack", count: (c) => c.items, label: bringLabel, open: (date) => openBringWindow(date) },
];
/* Knöpfe eines Tages in box bringen (count = {files, items} oder nichts): vorhandene bleiben dieselben Elemente (der Fokus bleibt) */
export function dayButtons(box, date, count) {
  const list = KINDS.filter((k) => count && k.count(count) > 0);
  const want = list.map((k) => {
    let b = box.querySelector('[data-daybtn="' + k.kind + '|' + date + '"]');
    if (!b) {
      b = h("button", { class: "daybtn " + k.cls, type: "button", "aria-haspopup": "dialog", dataset: { daybtn: k.kind + "|" + date }, onclick: () => k.open(date) },
        h("span", { class: "dk-ico", "aria-hidden": "true" }, icon(k.ico)), h("span", { class: "dk-n", "aria-hidden": "true" }));
    }
    const label = k.label(date, k.count(count)), num = b.querySelector(".dk-n");
    if (b.getAttribute("aria-label") !== label) b.setAttribute("aria-label", label);
    b.setAttribute("title", label);
    if (num.textContent !== String(k.count(count))) num.textContent = String(k.count(count));
    return b;
  });
  for (const c of Array.from(box.children)) if (!want.includes(c)) c.remove();
  want.forEach((el, i) => { if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null); });
}

/* gemeinsamer Rahmen: Fokus zurück auf den Knopf des Tages (auch wenn der Kalender inzwischen neu gezeichnet ist), Link und Seitenwechsel schließen */
function dayModal(kind, date, { title, body, beforeClose, onClose }) {
  const opener = document.activeElement;
  let open = true;
  const dlg = modal({ title, body, wide: true, beforeClose, onClose: () => {
    open = false;
    if (onClose) onClose();
    if (opener && !opener.isConnected) setTimeout(() => { const b = document.querySelector('[data-daybtn="' + kind + '|' + date + '"]'); if (b) b.focus(); }, 0);
  } });
  dlg.el.addEventListener("click", (e) => { const a = e.target && e.target.closest ? e.target.closest("a[href]") : null; if (a && String(a.getAttribute("href")).startsWith("#/")) dlg.close(); });
  onLeave(() => { if (open) dlg.close(); });
  return dlg;
}

export function openPrintWindow(date) {
  const load = () => tapi("GET", "/api/teacher/print-day?date=" + date);
  const view = printNextCards(load, { window: { title: printTitle(date) }, prefix: "dw-" });
  return dayModal("print", date, { title: printTitle(date), body: view.card, onClose: () => view.destroy(),
    beforeClose: () => (view.packing() ? confirmDialog(PACK_CONFIRM_TITLE, PACK_CONFIRM_TEXT, "Schließen", true) : true) });
}

/* Rotes Fenster: je Sitzung eine Überschrift (Uhrzeit, Fach, Klasse, Titel; Link zur Sitzung) und ihre Gegenstände mit Hinweis */
export const bringSessions = (r) => (r && Array.isArray(r.sessions) ? r.sessions : []).filter((s) => Array.isArray(s.bring) && s.bring.length);
export function bringList(sessions) {
  return h("div", { class: "dw-bring" }, sessions.map((s) => {
    const gs = s.school === "gs", head = [s.startTime, gs ? "Grundschule" : subjectShort(s.subject), gs ? (s.course ? s.course.short : "") : classShort(s.klass)].filter(Boolean).join(" · ");
    return h("section", { class: "dw-s", dataset: { lesson: s.id } },
      h("h3", { class: "dw-h" }, h("a", { href: "#/lk/s/" + s.id, text: head + (s.title ? " – " + s.title : "") })),
      h("ul", { class: "dw-items" }, s.bring.map((x) => h("li", null, h("strong", { text: x.item }), x.note ? h("span", { class: "dw-note", text: ": " + x.note }) : null))));
  }));
}
export function openBringWindow(date) {
  const box = h("div", { class: "dw-body skeleton", text: "Lade die Gegenstände …" });
  const dlg = dayModal("bring", date, { title: bringTitle(date), body: box });
  const load = async () => {
    box.classList.add("skeleton"); box.textContent = "Lade die Gegenstände …";
    try {
      const list = bringSessions(await tapi("GET", "/api/teacher/print-day?date=" + date));
      clear(box); box.classList.remove("skeleton");
      box.append(list.length ? bringList(list) : h("p", { class: "muted", text: "Für diesen Tag ist nichts mehr mitzubringen." }));
    } catch (e) {
      clear(box); box.classList.remove("skeleton");
      box.append(h("p", { class: "err", role: "alert", text: "Die Gegenstände ließen sich nicht laden: " + ((e && e.message) || e) }),
        h("button", { class: "btn", type: "button", onclick: load }, "Erneut versuchen"));
    }
  };
  load();
  return dlg;
}
