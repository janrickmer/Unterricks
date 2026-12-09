// trashnote.js – Hinweis auf der Sitzungsseite (Gymnasium und Grundschule, Nachtrag 74): Was Claude aus dieser Sitzung gelöscht hat, liegt im Papierkorb –
// mit Link dorthin. Titel nur per textContent.
import { h, icon } from "./ui.js";
import { TRASH_KIND_LABEL, TRASH_DAYS, trashDay } from "./trashlib.js";

export const TRASH_HREF = "#/lk/papierkorb";

/* items = trash aus GET …/lessons/:id ([{id, kind, title, deletedAt}]); ohne Einträge null */
export function trashNote(items) {
  const list = (Array.isArray(items) ? items : []).filter((t) => t && typeof t.title === "string").slice(0, 8);
  if (!list.length) return null;
  const until = Math.min(...list.map((t) => Number(t.deletedAt) || 0)) + TRASH_DAYS * 86400e3;
  return h("section", { class: "card trashnote", "aria-labelledby": "trashnote-h" },
    h("h2", { id: "trashnote-h" }, icon("trash"), h("span", { text: "Von Claude gelöscht" })),
    h("p", { class: "small", text: (list.length === 1 ? "Claude hat aus dieser Sitzung gelöscht:" : "Claude hat aus dieser Sitzung " + list.length + " Einträge gelöscht:") }),
    h("ul", { class: "trashnote-list small" }, list.map((t) => h("li", null, (TRASH_KIND_LABEL[t.kind] || "Eintrag") + " „", h("strong", { text: t.title }), "“"))),
    h("p", { class: "small" }, (list.length === 1 ? "Es liegt im Papierkorb und lässt sich dort bis zum " + trashDay(until) + " wiederherstellen. "
      : "Sie liegen im Papierkorb und lassen sich dort wiederherstellen – der älteste Eintrag bis zum " + trashDay(until) + ". "),
      h("a", { href: TRASH_HREF, text: "Papierkorb öffnen" })));
}
