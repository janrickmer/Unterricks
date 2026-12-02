// phaseanchor.js – Stellen im Schulportal-Eintrag des Gymnasiums (Nachtrag 65 vom 02.12.2026): „Phase n, Stichpunkt p“ wie die Anker des „Ablaufs Schritt
// für Schritt“ der Grundschule (Nachtrag 61, public/gssteps.js – dieselben Phasenblöcke: je Überschrift „**n) …**“ ihre Zeilen mit Inhalt, Leer- und
// Zwischenstopp-Zeilen zählen nicht; p = 0 ist die Überschrift bzw. die Phase allgemein). Daraus: ob eine Stelle vor dem Zwischenstopp liegt („erreicht“) –
// für die Fachbegriffe dieser Sitzung (public/terms.js) – und welche Phasen ganz vor dem Zwischenstopp stehen („abgeschlossen“) – für die PDF „Inhalte dieser
// Sitzung“ (public/phasetexts.js). Reine Funktionen für Browser und Worker, immer gegen den aktuellen Text aufgelöst.
//
// Regel (Antwort der Lehrkraft: „erreicht“ = am Zwischenstopp; von Claude genau festgelegt):
//  * Eine Stelle ist erreicht, wenn ihre Zeile im Eintrag vor der Zeile „⏸ Zwischenstopp“ steht – Stichpunkt p die Zeile seines p-ten Stichpunkts, p = 0 die
//    Überschrift der Phase (also: die Phase wurde angefangen). Ohne Zwischenstopp ist alles erreicht. Es zählt der erste Zwischenstopp (wie stopParts).
//  * Eine Phase ist abgeschlossen, wenn ihre Überschrift und alle ihre Zeilen vor dem Zwischenstopp stehen (steht er mitten in der Phase, ist sie nicht
//    abgeschlossen; eine Phase ohne Zeilen, z. B. „**1) TOP 10**“, ist es, sobald ihre Überschrift davor steht). Ohne Zwischenstopp sind alle abgeschlossen.
//  * Gibt es die Stelle im Eintrag nicht (mehr) – Phase fehlt, Stichpunkt zu groß –, ist sie „stale“ (die Fachbegriffe gelten dann als „immer“).
//  * „--> Nächste Stunde“ ist kein Zwischenstopp (wie bei der Weitergabe und den Eltern): ohne Zwischenstopp gilt auch der Teil danach als geschafft.
import { isStopLine, PHASE_MAX } from "./shared.js";
import { gsPhaseBlocks } from "./gssteps.js";

export const ANCHOR_POINT_MAX = 50;
export const isAnchorPhase = (n) => Number.isInteger(n) && n >= 1 && n <= PHASE_MAX;
export const isAnchorPoint = (p) => Number.isInteger(p) && p >= 0 && p <= ANCHOR_POINT_MAX;

const linesOf = (text) => String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
/* Index der (ersten) Zwischenstopp-Zeile – -1 ohne Zwischenstopp (Zeilen wie insertStop und gsPhaseBlocks) */
export const stopLineIndex = (text) => linesOf(text).findIndex(isStopLine);
/* Phasenblöcke, je Nummer nur der erste (wie gsStepAnchor) */
export function anchorBlocks(text) {
  const seen = new Set();
  return gsPhaseBlocks(text).filter((b) => (seen.has(b.n) ? false : (seen.add(b.n), true)));
}
const lineOf = (blocks, n, p) => {
  const b = blocks.find((x) => x.n === n);
  if (!b) return null;
  if (!p) return b.head;
  return p <= b.lines.length ? b.lines[p - 1] : null;
};
/* Zeile der Stelle Phase n, Stichpunkt p (0 = Überschrift) im aktuellen Text – null, wenn es sie nicht gibt */
export const anchorLine = (text, n, p) => lineOf(anchorBlocks(text), n, p || 0);
/* "reached" | "open" | "stale" (siehe Regel oben) */
export function anchorState(text, n, p) {
  const line = anchorLine(text, n, p);
  if (line === null) return "stale";
  const s = stopLineIndex(text);
  return s < 0 || line < s ? "reached" : "open";
}
/* abgeschlossene Phasen (Nummern in der Reihenfolge des Eintrags; ohne Zwischenstopp alle) */
export function completePhases(text) {
  const s = stopLineIndex(text), blocks = anchorBlocks(text);
  return blocks.filter((b) => s < 0 || (b.head < s && b.lines.every((l) => l < s))).map((b) => b.n);
}

/* Text einer Zeile ohne Schulportal-Zeichen (für Auswahl und get_lesson), höchstens max Zeichen */
const plainLine = (line, max) => {
  const t = String(line == null ? "" : line).replace(/^\s*-\s+/, "").replace(/\[\[pdf:[a-f0-9]{16}(?:\|[^\]]*)?\]\]/gi, "").replace(/\*\*|~~|__|--|`/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
};
/* Wahlmöglichkeiten für die Stelle (Karte „Fachbegriffe dieser Sitzung“): je Phase {n, label, points:[{p, text}]} */
export function anchorChoices(text, max = 70) {
  const ls = linesOf(text);
  return anchorBlocks(text).map((b) => ({ n: b.n, label: b.label, points: b.lines.map((l, k) => ({ p: k + 1, text: plainLine(ls[l], max) })) }));
}
/* „Phase 3“ bzw. „Phase 3 · Stichpunkt 2“ */
export const anchorName = (n, p) => "Phase " + n + (p ? " · Stichpunkt " + p : "");
/* Kurztext der Stelle („3) Partnerarbeit“ bzw. der Stichpunkt) – "" , wenn es sie nicht gibt */
export function anchorExcerpt(text, n, p, max = 60) {
  const blocks = anchorBlocks(text), b = blocks.find((x) => x.n === n);
  if (!b) return "";
  if (!p) return b.label;
  const l = lineOf(blocks, n, p);
  return l === null ? "" : plainLine(linesOf(text)[l], max);
}
