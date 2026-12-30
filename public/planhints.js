// planhints.js – Liste aller offenen Hinweise „Einheit überarbeiten“ (Umbau 3.H4, docs/umbau/DATENMODELL.md 9): nach einem neuen Stundenplan, nach unterrichtsfreien Tagen und nach Ausfällen.
// Derselbe Baustein steht unter dem Kalender der Startseite (hometop.js) und in der Karte „Stundenplan“ der Einstellungen (stundenplan.js); die Sätze sind dieselben wie im roten Kasten der
// Einheit (reviseTexts in planning.js), überarbeitet und erledigt wird dort. Die Daten liefert GET /api/teacher/schedule (hints).
import { h, clear, icon } from "./ui.js";
import { reviseTexts } from "./planning.js";

export const HINTS_TITLE = (n) => (n === 1 ? "1 Einheit muss überarbeitet werden" : n + " Einheiten müssen überarbeitet werden");
const nameOf = (x) => "„" + (x.title || "Einheit ohne Titel") + "“";
/* hints = [{unitId, title, label, fach, items, undated, end}] → Liste mit den Sätzen und je einem Link „Zur Einheit“ */
export const hintList = (hints) => h("ul", { class: "ph-list" }, hints.map((x) => h("li", { class: "ph-item", dataset: { unit: x.unitId } },
  h("div", { class: "ph-main" }, h("p", { class: "ph-who" }, h("strong", { text: x.label + " · " + x.fach + ": " + nameOf(x) })), reviseTexts(x).map((text) => h("p", { text }))),
  h("a", { class: "btn small", href: "#/lk/u/" + x.unitId, "aria-label": "Zur Einheit " + nameOf(x) }, "Zur Einheit"))));

/* Karte unter dem Kalender: show(hints) füllt sie; ohne offene Hinweise gehört sie nicht auf die Seite (any) */
export function hintsCard() {
  const el = h("section", { class: "card planhints", "aria-labelledby": "ph-h" });
  let n = 0, shown = null;
  return { el, any: () => n > 0, show: (hints) => {
    const list = Array.isArray(hints) ? hints : [];
    n = list.length;
    const sig = JSON.stringify(list);
    if (sig === shown) return;   // unverändert: nicht neu bauen, damit der Fokus bleibt (der Kalender holt die Daten bei jeder Rückkehr in den Tab neu)
    shown = sig;
    clear(el);
    if (n) el.append(h("h2", { id: "ph-h" }, icon("alert"), h("span", { text: HINTS_TITLE(n) })), hintList(list));
  } };
}
