// unitgroup.js – Einheiten einer Lerngruppe auf ihrer Seite (classes.js; Nachtrag 57, Wunsch der Lehrkraft vom 29.11.2026, seit dem Umbau 3.H2 für beide Schulen):
//  • Zuerst stehen die laufenden und geplanten Einheiten nach ihrem Beginn, dann die abgeschlossenen, die jüngste zuerst (unitsByState). Ab zwei Einheiten lässt sich jede aufklappen:
//    Offen ist die laufende (openUnitId: überschneiden sich zwei, die zuletzt begonnene), zwischen zwei Einheiten (z. B. in den Ferien) die als Nächstes beginnende. Eine einzige bleibt
//    eine feste Karte, solange sie nicht abgeschlossen ist. Abgeschlossene sind immer zugeklappt.
//  • Die Sitzungen einer Einheit stehen in ihrer Reihenfolge und zeigen ihre Nummer (unitSessions, docs/umbau/DATENMODELL.md 5.2).
//  • „Per Link mit Kolleg:in teilen“ auf der Seite der Lerngruppe: Der Dialog fragt zuerst, welche der Einheiten geteilt wird (vorausgewählt die aktuelle);
//    der Link gehört dann fest zu dieser Einheit (wie der Knopf auf der Seite der Einheit, Nachtrag 51).
// Reine Helfer mit Unit-Test test/unit/unitgroup.test.mjs; Anzeige nur über DOM-APIs.
import { h } from "./ui.js";
import { fmtDay } from "./shared.js";
import { rowNumber, unitState } from "./planning.js";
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
/* Welche der laufenden und geplanten Einheiten (active aus unitsByState) aufgeklappt und beim Teilen vorausgewählt ist: eine laufende – heute in ihrem Zeitraum, sonst die zuletzt begonnene
   (etwa mit einer letzten Stunde ohne Termin); läuft keine, die nach currentUnitId. Ohne Einheiten null */
export function openUnitId(active, lessons, today) {
  const running = active.filter((x) => x.state === "aktuell"), list = (running.length ? running : active).map((x) => x.u);
  return currentUnitId(list, lessons, today) || (list.length ? list[list.length - 1].id : null);
}
/* Sitzungen nach Datum und Beginn, ohne Termin am Ende */
export function byDate(a, b) {
  const [x, y] = [a, b].map((l) => (l.date || "\uffff") + " " + (l.startTime || ""));
  return x < y ? -1 : x > y ? 1 : (a.createdAt || 0) - (b.createdAt || 0);
}
/* Sitzungen einer Einheit in der Reihenfolge der Einheit → [{n, lesson}]. n = Nummer der Stunde (rowNumber); Ausfall-Einträge und Sitzungen ohne Stunde haben keine (null) und stehen dort,
   wo sie nach ihrem Datum hingehören, ohne Termin am Ende */
export function unitSessions(u, lessons) {
  const all = (Array.isArray(lessons) ? lessons : []).filter((l) => l && l.unitId === u.id).map((lesson) => ({ n: lesson.cancelled ? null : rowNumber(u.rows, lesson.unitRow), lesson }));
  const out = all.filter((x) => x.n).sort((a, b) => a.n - b.n);
  for (const x of all.filter((x) => !x.n).sort((a, b) => byDate(a.lesson, b.lesson))) {
    const i = x.lesson.date ? out.findIndex((y) => y.lesson.date && byDate(y.lesson, x.lesson) > 0) : -1;
    if (i < 0) out.push(x); else out.splice(i, 0, x);
  }
  return out;
}
/* Einheiten nach ihrem Stand (unitState) → {active, done}, je [{u, state}]: laufende und geplante nach Beginn (ohne Termin am Ende, die zuerst angelegte zuerst), abgeschlossene nach Ende,
   die jüngste zuerst (auch hier ohne Termin am Ende). schoolYear = Schuljahr der Klasse */
export function unitsByState(units, lessons, schoolYear, now = Date.now()) {
  const xs = (Array.isArray(units) ? units : []).filter((u) => u && u.id).map((u) => ({ u, state: unitState({ ...u, schoolYear }, (lessons || []).filter((l) => l && l.unitId === u.id), now), ...unitRange(u, lessons) }));
  const by = (k, dir) => (a, b) => (a[k] === b[k] ? dir * ((a.u.createdAt || 0) - (b.u.createdAt || 0)) : !a[k] || !b[k] ? (a[k] ? -1 : 1) : a[k] < b[k] ? -dir : dir);
  const pick = (list) => list.map(({ u, state }) => ({ u, state }));
  return { active: pick(xs.filter((x) => x.state !== "abgeschlossen").sort(by("from", 1))), done: pick(xs.filter((x) => x.state === "abgeschlossen").sort(by("to", -1))) };
}
/* Zeitraum als Text („12.11.2026 – 18.12.2026“), leer ohne Termin */
export const rangeText = (r) => (r.from ? fmtDay(r.from) + (r.to && r.to !== r.from ? " – " + fmtDay(r.to) : "") : "");

/* Karte einer Einheit: mehrere Einheiten → <details class="card fold unit-card"> (Überschrift im summary ohne Link – ein Link im summary wäre ein zweites Bedienelement
   im Knopf; „Einheit öffnen“ steht deshalb darunter), sonst wie bisher <section class="card unit-card"> mit dem Titel als Link.
   o = {u, open, collapsible, badges: [Knoten], meta (Text), body: [Knoten], current, done: abgeschlossen (grau), level: Ebene der Überschrift} */
export function unitCard({ u, open = false, collapsible = false, badges = [], meta = "", body = [], current = false, done = false, level = 2 }) {
  const title = u.title || "Unterrichtseinheit ohne Titel", head = "h" + level;
  const metaP = h("p", { class: "small muted", text: meta }), tags = (list) => h("span", { class: "row unit-tags" }, list);
  if (!collapsible) {
    return h("section", { class: "card unit-card" },
      h("div", { class: "section-title" }, h(head, null, h("a", { href: "#/lk/u/" + u.id, text: title })), tags(badges)), metaP, ...body);
  }
  const d = h("details", { class: "card fold unit-card" + (current ? " current" : "") + (done ? " done" : ""), dataset: { unit: u.id } },
    h("summary", { class: "fold-sum" }, h("div", { class: "section-title" }, h(head, { text: title }), tags([current ? h("span", { class: "badge", text: "aktuell" }) : null, ...badges]))),
    metaP, ...body, h("p", { class: "small unit-open" }, h("a", { class: "btn small", href: "#/lk/u/" + u.id, "aria-label": "Einheit „" + title + "“ öffnen" }, "Einheit öffnen")));
  d.open = !!open;
  return d;
}

/* „Per Link mit Kolleg:in teilen“ für die Seite der Lerngruppe: units = Einheiten der Lerngruppe, currentId = vorausgewählt (running: sie läuft schon – nur dann heißt sie „aktuell“).
   → Knopf (ohne Einheiten null) */
export function groupLinkButton({ units, lessons, currentId, running = true }) {
  const list = (Array.isArray(units) ? units : []).filter((u) => u && u.id);
  if (!list.length) return null;
  const choices = list.map((u) => {
    const r = rangeText(unitRange(u, lessons));
    return { id: u.id, label: (u.title || "Unterrichtseinheit ohne Titel") + (r ? " (" + r + ")" : "") + (running && u.id === currentId ? " – aktuell" : "") };
  });
  return colleagueLinkButton({ scope: "unit", id: currentId && list.some((u) => u.id === currentId) ? currentId : list[0].id, choices });
}
