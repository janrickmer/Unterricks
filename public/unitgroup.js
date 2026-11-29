// unitgroup.js – Seite einer Lerngruppe mit mehreren Unterrichtseinheiten (Nachtrag 57, Wunsch der Lehrkraft vom 29.11.2026), Gymnasium (teacher.js,
// lessonsPage) und Grundschule (grundschule.js, gsCoursePage):
//  • Hat die Lerngruppe mehr als eine Einheit, steht jede aufklappbar da: die aktuelle aufgeklappt, alle anderen zugeklappt. Aktuell ist die Einheit, in deren
//    Zeitraum heute liegt (Antwort auf die Rückfrage; überschneiden sich zwei, die zuletzt begonnene) – zwischen zwei Einheiten (z. B. in den Ferien) die als
//    Nächstes beginnende. Eine einzige Einheit bleibt wie bisher eine feste Karte.
//  • „Per Link mit Kolleg:in teilen“ auf der Seite der Lerngruppe: Der Dialog fragt zuerst, welche der Einheiten geteilt wird (vorausgewählt die aktuelle);
//    der Link gehört dann fest zu dieser Einheit (wie der Knopf auf der Seite der Einheit, Nachtrag 51).
// Reine Helfer (currentUnitId, unitRange) mit Unit-Test test/unit/unitgroup.test.mjs; Anzeige nur über DOM-APIs.
import { h } from "./ui.js";
import { fmtDay } from "./shared.js";
import { colleagueLinkButton } from "./colleaguelink.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/* Zeitraum einer Einheit: erste bis letzte Sitzung mit Termin, sonst die Rahmendaten (params.start/end). → {from, to} (YYYY-MM-DD bzw. null) */
export function unitRange(u, lessons) {
  const dates = (Array.isArray(lessons) ? lessons : []).filter((l) => l && l.unitId === u.id && DAY.test(l.date || "")).map((l) => l.date).sort();
  const p = (u && u.params) || {};
  const from = dates[0] || (DAY.test(p.start || "") ? p.start : null), to = dates[dates.length - 1] || (DAY.test(p.end || "") ? p.end : null) || from;
  return { from, to: to && from && to < from ? from : to };
}
/* Kennung der aktuellen Einheit (heute = YYYY-MM-DD, Berliner Zeit) oder null: heute im Zeitraum (mehrere: die zuletzt begonnene), sonst die als Nächstes
   beginnende; Einheiten ohne jeden Termin zählen als „kommt noch“ – nur, wenn keine datierte mehr kommt (die zuerst angelegte). Alle vorbei → null. */
export function currentUnitId(units, lessons, today) {
  const xs = (Array.isArray(units) ? units : []).filter((u) => u && u.id).map((u) => ({ u, ...unitRange(u, lessons) }));
  const now = xs.filter((x) => x.from && x.from <= today && (x.to || x.from) >= today).sort((a, b) => (a.from < b.from ? 1 : a.from > b.from ? -1 : 0));
  if (now.length) return now[0].u.id;
  const next = xs.filter((x) => x.from && x.from > today).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  if (next.length) return next[0].u.id;
  const undated = xs.filter((x) => !x.from).sort((a, b) => (a.u.createdAt || 0) - (b.u.createdAt || 0));
  return undated.length ? undated[0].u.id : null;
}
/* Zeitraum als Text („12.11.2026 – 18.12.2026“), leer ohne Termin */
export const rangeText = (r) => (r.from ? fmtDay(r.from) + (r.to && r.to !== r.from ? " – " + fmtDay(r.to) : "") : "");

/* Karte einer Einheit: mehrere Einheiten → <details class="card fold unit-card"> (Überschrift im summary ohne Link – ein Link im summary wäre ein zweites Bedienelement
   im Knopf; „Einheit öffnen“ steht deshalb darunter), sonst wie bisher <section class="card unit-card"> mit dem Titel als Link.
   o = {u, open, collapsible, badges: [Knoten], meta (Text), body: [Knoten], current} */
export function unitCard({ u, open = false, collapsible = false, badges = [], meta = "", body = [], current = false }) {
  const title = u.title || "Unterrichtseinheit ohne Titel";
  const metaP = h("p", { class: "small muted", text: meta });
  if (!collapsible) {
    return h("section", { class: "card unit-card" },
      h("div", { class: "section-title" }, h("h2", null, h("a", { href: "#/lk/u/" + u.id, text: title })), ...badges), metaP, ...body);
  }
  const d = h("details", { class: "card fold unit-card" + (current ? " current" : ""), dataset: { unit: u.id } },
    h("summary", { class: "fold-sum" }, h("div", { class: "section-title" }, h("h2", { text: title }), current ? h("span", { class: "badge", text: "aktuell" }) : null, ...badges)),
    metaP, ...body, h("p", { class: "small" }, h("a", { class: "btn small", href: "#/lk/u/" + u.id, "aria-label": "Einheit „" + title + "“ öffnen" }, "Einheit öffnen")));
  d.open = !!open;
  return d;
}

/* „Per Link mit Kolleg:in teilen“ für die Seite der Lerngruppe: units = Einheiten der Lerngruppe, currentId = vorausgewählt. → Knopf (ohne Einheiten null) */
export function groupLinkButton({ units, lessons, currentId }) {
  const list = (Array.isArray(units) ? units : []).filter((u) => u && u.id);
  if (!list.length) return null;
  const choices = list.map((u) => {
    const r = rangeText(unitRange(u, lessons));
    return { id: u.id, label: (u.title || "Unterrichtseinheit ohne Titel") + (r ? " (" + r + ")" : "") + (u.id === currentId ? " – aktuell" : "") };
  });
  return colleagueLinkButton({ scope: "unit", id: currentId && list.some((u) => u.id === currentId) ? currentId : list[0].id, choices });
}
