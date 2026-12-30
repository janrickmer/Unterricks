// daylist.js – die Listen-Ansicht des Kalenders der Startseite (Umbau 3.H5): dieselben Tage wie das Raster (daysSchedule in planning.js), je Tag eine Überschrift
// und je Eintrag eine ganz anklickbare Zeile „Uhrzeit · Fach · Klasse – Titel“. Tage ohne Eintrag fehlen, unterrichtsfreie Zeiten stehen einmal mit Zeitraum.
import { h } from "./ui.js";
import { addDays, lessonPast } from "./shared.js";
import { daysSchedule, freeRangeText } from "./planning.js";

export const LIST_STEP = 14, LIST_FIRST = 7, LIST_SEARCH = 370;
export const freeLineText = (f) => f.label + " – unterrichtsfrei (" + (f.scope === "both" ? "Grundschule und Gymnasium" : f.scope === "gs" ? "Grundschule" : "Gymnasium") + "): " + freeRangeText(f);
export const titleOf = (e) => (e.planned || e.kind === "klausur" ? e.title || "ohne Titel" : "noch nicht geplant");
export const hasEntry = (d) => !!(d.timed.length || d.untimed.length || d.off.length);

/* Tage von from bis to (auch mehr als 400: in Stücken) */
export function listDays(data, from, to, now) {
  const out = [];
  for (let a = from; a <= to; a = addDays(a, 100)) out.push(...daysSchedule(data, a, a < to && addDays(a, 99) < to ? addDays(a, 99) : to, now).days);
  return out;
}
/* Ende der ersten Ansicht: die nächsten sieben Tage; liegt darin nichts, bis zum nächsten Tag mit Eintrag (höchstens ein Jahr weit) */
export function firstEnd(data, today, now) {
  const week = addDays(today, LIST_FIRST - 1);
  if (listDays(data, today, week, now).some(hasEntry)) return week;
  const next = listDays(data, addDays(week, 1), addDays(today, LIST_SEARCH), now).find(hasEntry);
  return next ? next.date : week;
}

const dmy = (iso) => iso.slice(8, 10) + "." + iso.slice(5, 7) + ".";
export const listHead = (d, today) => (d.date === today ? "Heute, " : "") + d.name + ", " + dmy(d.date) + (d.date.slice(0, 4) === today.slice(0, 4) ? "" : d.date.slice(0, 4));

export function listRow(e, now) {
  const past = lessonPast(e.date, e.time, e.minutes, now), exam = e.kind === "klausur", open = !e.planned && !exam;
  const when = e.time ? e.time + "–" + e.endTime : "ohne Uhrzeit";
  return h("a", { class: "dl-ev" + (past ? " past" : "") + (open ? " open" : "") + (exam ? " exam" : ""), href: e.href, dataset: { schule: e.gs ? "gs" : "gym" } },
    h("span", { class: "dl-time", text: when }), " · ", h("span", { class: "dl-fach", text: e.subjectShort }), " · ", h("strong", { text: e.label }), " – ",
    exam ? h("span", { class: "dl-exam", text: "Klausur: " }) : null, h("span", { class: "dl-t", text: titleOf(e) }),
    e.onFree ? h("span", { class: "wk-onfree", text: "unterrichtsfrei" }) : null,
    past ? h("span", { class: "sr-only", text: ", vergangen" }) : null);
}

/* → {nodes: [...], heads: Map Datum → Überschrift, dayBoxes: Map Datum → Behälter für die Knöpfe} */
export function listNodes({ days, freeDays, from, to, today, now }) {
  const heads = new Map(), boxes = new Map(), nodes = [];
  const frees = (freeDays || []).filter((f) => f.to >= from && f.from <= to).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const freeNode = (f) => h("p", { class: "dl-free", dataset: { scope: f.scope }, text: freeLineText(f) });
  let k = 0;
  for (const d of days) {
    while (k < frees.length && frees[k].from <= d.date) nodes.push(freeNode(frees[k++]));
    if (!hasEntry(d)) continue;
    const hid = "dl-d-" + d.date, head = h("h3", { class: "dl-h", id: hid, tabindex: "-1", text: listHead(d, today) }), box = h("div", { class: "wk-knopf", dataset: { date: d.date } });
    heads.set(d.date, head); boxes.set(d.date, box);
    const rows = [...d.timed, ...d.untimed];
    nodes.push(h("section", { class: "dl-day" + (d.date === today ? " today" : ""), "aria-labelledby": hid }, head, box,
      rows.length ? h("ul", { class: "dl-list" }, rows.map((e) => h("li", null, listRow(e, now)))) : null,
      d.off.length ? h("p", { class: "wk-off", text: "Entfällt: " + d.off.map((o) => o.subjectShort + " " + o.label + (o.reason ? " (" + o.reason + ")" : "")).join(", ") }) : null));
  }
  while (k < frees.length) nodes.push(freeNode(frees[k++]));
  return { nodes, heads, boxes };
}
