// unitsessions.js – „Bisherige Unterrichtssitzungen zu diesem Thema auf Unterricks“ ganz unten in der Sitzung der Schüler:innen (Nachtrag 50, Wunsch der
// Lehrkraft vom 29.11.2026): aufklappbar, die schon begonnenen Sitzungen derselben Unterrichtseinheit in dieser Lerngruppe – die Fragestellung groß, darunter
// klein Datum und Länge; ein Klick öffnet die Sitzung (der Server schaltet sie über die geöffnete frei). Die gerade geöffnete Sitzung ist farbig hervorgehoben
// (kein Link). Öffnet man eine ältere Sitzung, stehen die neueren (schon begonnenen) ebenfalls darin. Nur textContent, kein innerHTML.
import { h, clear } from "./ui.js";
import { fmtDay } from "./shared.js";

export const UNIT_SESSIONS_TITLE = "Bisherige Unterrichtssitzungen zu diesem Thema auf Unterricks";
const ID = /^[a-f0-9]{16}$/;
export const unitSessionMeta = (x) => [x.date ? fmtDay(x.date) : "ohne Termin", Number.isInteger(x.durationMin) && x.durationMin > 0 ? x.durationMin + " Minuten" : null].filter(Boolean).join(" · ");

/* → {el, update(list)}; list = [{id, title, date, durationMin, current}] aus der Antwort des Servers (unit); weniger als zwei → kein Bereich. Auf- bzw. zugeklappt
   bleibt, wie es war, wenn sich die Liste beim Neuladen der Daten ändert (z. B. eine weitere Sitzung beginnt). */
export function unitSessionsBox(href = (id) => "#/schueler/s/" + id) {
  const el = h("div", { class: "unitsess-holder" });
  let key = "", open = false;
  function update(list) {
    const xs = (Array.isArray(list) ? list : []).filter((x) => x && ID.test(x.id) && typeof x.title === "string");
    const k = JSON.stringify(xs.map((x) => [x.id, x.title, x.date, x.durationMin, !!x.current]));
    if (k === key) return;
    key = k;
    const was = el.querySelector("details");
    if (was) open = was.open;
    clear(el);
    if (xs.length < 2) return;
    const items = xs.map((x) => {
      const inner = [h("span", { class: "us-q", text: x.title || "Sitzung" }), h("span", { class: "us-meta", text: unitSessionMeta(x) })];
      return h("li", { class: "us-item" + (x.current ? " current" : "") },
        x.current ? h("div", { class: "us-link", "aria-current": "page" }, ...inner, h("span", { class: "us-here", text: "Diese Sitzung" }))
          : h("a", { class: "us-link", href: href(x.id) }, ...inner));
    });
    const d = h("details", { class: "card unitsess" }, h("summary", null, h("h2", { text: UNIT_SESSIONS_TITLE }), h("span", { class: "us-count muted small", text: xs.length + " Sitzungen" })),
      h("ol", { class: "us-list" }, items));
    if (open) d.open = true;
    el.append(d);
  }
  return { el, update };
}
