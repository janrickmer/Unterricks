// phasetexts.js – Phasentexte und PDF „Inhalte dieser Sitzung“ (Nachtrag 65 vom 02.12.2026, Gymnasium Jg. 5 bis Q4 – wie die Fachbegriffe, hasTermCards).
// Wunsch der Lehrkraft (wörtlich): „Zu jeder Phase einer Sitzung wird bei der Planung von nun an von Claude ein Text verfasst, der auf dem sprachlichen Niveau des
// jeweiligen Jahrgangs der Schüler ist, in dem genau erklärt wird, was in der Phase an Fachwissen erlernt wird. Wenn in Unterricks ein Zwischenstopp eingefügt wird,
// sollen alle diese Texte von den Phasen, die abgeschlossen sind, zusammengefügt werden und in einer Textdatei mit dem Titel "Inhalte dieser Sitzung" als PDF
// gebündelt werden. Diese PDF-Datei soll, sobald sie fertig generiert ist, in der Schüleransicht dieser Sitzung auf Unterricks direkt unter der Präsentation
// erscheinen.“ Antwort auf die Rückfrage: auch ohne Zwischenstopp am Ende der Sitzung (dann alle Phasen).
// Reine Funktionen für Browser und Worker (Vorbild public/gssteps.js): Prüfung (Connector save_phasentexte), Speicherform (lessons.phase_texts = JSON {v:1, plan, at,
// items:[{n, h?, l, t}]}), welche Phasen in die PDF gehören, die HTML-Seite für den Server-Druck (worker/render.js), ihr Schlüssel, der Zustand (lessons.contents) und die
// Texte für Prompt, Werkzeug und get_lesson. Den Druck und die Datei verwaltet worker/contents.js.
import { gradeInfo, planFingerprint, portalPhases, hasStop, lessonTimes, summaryHead, fmtStampBerlin, GS_SUBJECT, hasTermCards } from "./shared.js";
import { completePhases, isAnchorPhase } from "./phaseanchor.js";

export const CONTENTS_TITLE = "Inhalte dieser Sitzung";
export const CONTENTS_FILE = CONTENTS_TITLE + ".pdf";
export const CONTENTS_SOURCE = "inhalte";   // files.source der erzeugten PDF – höchstens eine je Sitzung
export const PHASE_TEXTS_TOOL = "save_phasentexte";
export const PHASE_TEXTS_TITLE = "Phasentexte";
// die PDF erstellt Unterricks selbst – Meldung, wenn sie jemand von Hand ändern, löschen oder mit add_material_pdf überarbeiten will
export const CONTENTS_OWN = "Die PDF „" + CONTENTS_TITLE + "“ erstellt Unterricks selbst aus den Phasentexten (am Zwischenstopp bzw. nach dem Ende der Sitzung) – " +
  "sie lässt sich nicht von Hand ändern oder löschen; geändert wird sie über die Phasentexte (Claude: save_phasentexte).";
// je Phase höchstens 1500 Zeichen (etwa 3–8 Sätze; Absätze erlaubt), eine eigene Überschrift höchstens 80 Zeichen; höchstens 30 Phasen, zusammen 20 000 Zeichen
export const PHASE_TEXTS_LIMITS = { phases: 30, chars: 1500, title: 80, total: 20000 };
// ein fehlgeschlagener Druck wird frühestens nach 2 Minuten erneut versucht (bei einem Abruf der Sitzung); eine offene Schülerseite fragt solange alle 20 s
export const CONTENTS_RETRY_MS = 2 * 60e3, CONTENTS_POLL_MS = 20e3;

const isPhaseNo = isAnchorPhase;
const oneLine = (s) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
const paragraphs = (s) => String(s == null ? "" : s).replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]+/g, " ").split("\n")
  .map((l) => l.replace(/\s+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
const MARKUP_RE = /\*\*|~~|__|\[\[pdf:/i;
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/* ---------- Prüfen (Connector save_phasentexte: phasen [{phase, ueberschrift?, text}]) – streng, nie still gekürzt; [] = löschen ---------- */
export function phaseTextsFromArgs(list) {
  const L = PHASE_TEXTS_LIMITS;
  if (!Array.isArray(list)) throw new Error("phasen ist eine Liste [{phase, ueberschrift, text}] ([] löscht die Phasentexte).");
  if (list.length > L.phases) throw new Error("Zu viele Phasen (" + list.length + ", höchstens " + L.phases + ").");
  const allowed = ["phase", "ueberschrift", "text"], seen = new Set();
  let total = 0;
  const out = list.map((x, i) => {
    const at = "Eintrag " + (i + 1);
    if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error(at + ": ein Eintrag ist ein Objekt {phase, text}.");
    const extra = Object.keys(x).find((k) => !allowed.includes(k));
    if (extra !== undefined) throw new Error(at + ": unbekanntes Feld „" + extra + "“ (erlaubt: " + allowed.join(", ") + ").");
    if (!isPhaseNo(x.phase)) throw new Error(at + ": phase ist die Nummer einer Phase im Schulportal-Eintrag (1–99), z. B. 3 für „**3) …**“.");
    if (seen.has(x.phase)) throw new Error(at + ": Phase " + x.phase + " steht doppelt in der Liste – ein Text je Phase.");
    seen.add(x.phase);
    if (typeof x.text !== "string") throw new Error(at + " (Phase " + x.phase + "): text ist kein Text.");
    const t = paragraphs(x.text);
    if (!t) throw new Error(at + " (Phase " + x.phase + "): text ist leer.");
    if (t.length > L.chars) throw new Error(at + " (Phase " + x.phase + "): text ist zu lang (" + t.length + " Zeichen, höchstens " + L.chars + ") – bitte kürzer fassen.");
    if (MARKUP_RE.test(t)) throw new Error(at + " (Phase " + x.phase + "): text erscheint als schlichter Text – schreibe ihn ohne Schulportal-Zeichen (**, ~~, __) und ohne Verweise [[pdf:…]].");
    let h = null;
    if (x.ueberschrift !== undefined && x.ueberschrift !== null) {
      if (typeof x.ueberschrift !== "string") throw new Error(at + " (Phase " + x.phase + "): ueberschrift ist kein Text.");
      h = oneLine(x.ueberschrift);
      if (h.length > L.title) throw new Error(at + " (Phase " + x.phase + "): ueberschrift ist zu lang (" + h.length + " Zeichen, höchstens " + L.title + ").");
      if (MARKUP_RE.test(h)) throw new Error(at + " (Phase " + x.phase + "): ueberschrift ohne Schulportal-Zeichen.");
    }
    total += t.length;
    return { n: x.phase, ...(h ? { h } : {}), t };
  });
  if (total > L.total) throw new Error("Die Phasentexte sind zusammen zu lang (" + total + " Zeichen, höchstens " + L.total + ") – bitte kürzen.");
  return out;
}
/* gespeicherte bzw. fremde Daten (Spalte, Sitzungsdatei) tolerant: Ungültiges entfällt, Grenzen gekappt */
export function cleanPhaseTexts(raw) {
  const L = PHASE_TEXTS_LIMITS, out = [], seen = new Set();
  let total = 0;
  for (const x of (Array.isArray(raw) ? raw : []).slice(0, 100)) {
    if (out.length >= L.phases) break;
    if (!x || typeof x !== "object" || !isPhaseNo(x.n) || seen.has(x.n) || typeof x.t !== "string") continue;
    const t = paragraphs(x.t).slice(0, L.chars).trim();
    if (!t || total + t.length > L.total) continue;
    seen.add(x.n); total += t.length;
    const h = typeof x.h === "string" ? oneLine(x.h).slice(0, L.title) : "", l = typeof x.l === "string" ? oneLine(x.l).slice(0, 200) : "";
    out.push({ n: x.n, ...(h ? { h } : {}), ...(l ? { l } : {}), t });
  }
  return out;
}
/* Speicherform: items mit dem Titel der Phase beim Speichern (l, aus dem Schulportal-Eintrag – Überschrift der PDF, wenn Claude keine eigene gibt); plan =
   Fingerabdruck des Eintrags (planFingerprint – ein Zwischenstopp ändert ihn nicht), at = Zeitpunkt. Ohne Texte null */
export function phaseTextsStore(items, portal, at) {
  const titles = new Map(portalPhases(portal).map((p) => [p.n, p.title]));
  const xs = cleanPhaseTexts((items || []).map((x) => ({ ...x, l: x.l || titles.get(x.n) || "" })));
  return xs.length ? JSON.stringify({ v: 1, plan: planFingerprint(portal), at: Number.isFinite(at) ? at : null, items: xs }) : null;
}
/* gespeichert tolerant gelesen → {items, plan, at} | null */
export function phaseTextsOf(raw) {
  let o = null;
  try { o = typeof raw === "string" ? JSON.parse(raw) : raw; } catch {}
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const items = cleanPhaseTexts(o.items);
  if (!items.length) return null;
  return { items, plan: typeof o.plan === "string" && o.plan ? o.plan.slice(0, 40) : null, at: Number.isFinite(o.at) ? o.at : null };
}
/* Passen die Texte zum Eintrag? → {changed (Eintrag danach geändert – außer dem Zwischenstopp), unknown: [n] (Texte zu Phasen, die es nicht gibt),
   missing: [{n, label}] (Phasen ohne Text)} */
export function phaseTextsFits(stored, portal) {
  const items = stored && Array.isArray(stored.items) ? stored.items : [], heads = portalPhases(portal), have = new Set(heads.map((p) => p.n));
  const mine = new Set(items.map((x) => x.n)), seen = new Set();
  return { changed: !!(stored && stored.plan) && stored.plan !== planFingerprint(portal), unknown: items.map((x) => x.n).filter((n) => !have.has(n)),
    missing: heads.filter((p) => !mine.has(p.n) && !seen.has(p.n) && seen.add(p.n)).map((p) => ({ n: p.n, label: p.label })) };
}
/* Phasen ohne Text bzw. unbekannte Phasen in Worten („Phase 1 (TOP 10), Phase 5 (Diskussion)“) */
export const phaseLabels = (xs) => xs.map((x) => "Phase " + x.n + (x.label ? " (" + x.label.replace(/^\d+\)\s*/, "") + ")" : "")).join(", ");

/* ---------- Welche Phasen gehören in die PDF? ----------
 * l = {subject, klass, title, topic, date, startTime, durationMin, portal, phaseTexts (Speicherform oder phaseTextsOf), absent (Selbstlern-Phase bzw. ältere Vertretung)}.
 * Ergebnis: undefined = nichts ändern (keine Sitzung des Gymnasiums; Selbstlern-Phase – dort ist die Lehrkraft nicht da, die Phasen wurden nicht unterrichtet; ohne
 * Zwischenstopp vor dem Ende der Sitzung – erst dann sind alle Phasen geschafft; eine schon erzeugte PDF bleibt bis dahin stehen), null = keine PDF (keine Texte bzw.
 * noch keine abgeschlossene Phase mit Text), sonst {key, html, phases: [n], stop}. */
export function contentsWanted(l, now = Date.now()) {
  if (!l || l.subject === GS_SUBJECT || !hasTermCards(l.klass) || l.absent) return undefined;
  const pt = l.phaseTexts && Array.isArray(l.phaseTexts.items) ? l.phaseTexts : phaseTextsOf(l.phaseTexts);
  if (!pt) return null;
  const stop = hasStop(l.portal);
  if (!stop) {
    const t = lessonTimes({ date: l.date, startTime: l.startTime, durationMin: l.durationMin });
    if (!t || now < t.end) return undefined;
  }
  const by = new Map(pt.items.map((x) => [x.n, x]));
  const phases = completePhases(l.portal).filter((n) => by.has(n)).map((n) => by.get(n));
  if (!phases.length) return null;
  const html = contentsHtml(l, phases, stop);
  return { key: contentsKey(html), html, phases: phases.map((x) => x.n), stop };
}
/* Schlüssel der Seite (FNV-1a über das HTML): gleich → keine neue PDF (entprellt – z. B. ein Zwischenstopp, der innerhalb einer Phase wandert) */
export function contentsKey(html) {
  const s = String(html || "");
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; }
  return "c1:" + x.toString(16).padStart(8, "0");
}
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
// Absätze (Leerzeile) als <p>, einzelne Zeilenumbrüche als <br>
const paras = (t) => String(t || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => "<p>" + p.split("\n").map(esc).join("<br>") + "</p>").join("");
export const CONTENTS_CSS = "h1{font-size:21pt;line-height:1.15;margin:0 0 1.5mm}.sub{font-size:13pt;font-weight:700;margin:0 0 1mm}" +
  ".meta{font-size:10pt;color:#444;margin:0 0 6mm;padding-bottom:3mm;border-bottom:1.2pt solid #333}" +
  "section{margin:0 0 5mm;break-inside:avoid-page}h2{font-size:13pt;margin:0 0 1.5mm;padding-left:2.5mm;border-left:2.5pt solid #2557c7;break-after:avoid}" +
  "p{margin:0 0 2mm}.note{margin-top:7mm;font-size:9.5pt;color:#555;font-style:italic}";
/* die HTML-Seite für den Druck (A4 über BASE_CSS in worker/render.js): Titel, Stunde, Fach · Klasse · Termin, je Phase Überschrift und Text – alles escaped */
export function contentsHtml(l, phases, stop) {
  const head = summaryHead({ subject: l.subject, klass: l.klass, date: l.date, startTime: l.startTime }, null);
  const title = String(l.title || "").trim(), topic = String(l.topic || "").trim();
  return "<!doctype html><html lang=\"de\"><head><meta charset=\"utf-8\"><title>" + esc(CONTENTS_TITLE) + "</title><style>" + CONTENTS_CSS + "</style></head><body>" +
    "<h1>" + esc(CONTENTS_TITLE) + "</h1>" + (title ? "<p class=\"sub\">" + esc(title) + "</p>" : "") +
    "<p class=\"meta\">" + esc(head) + (topic && topic !== title ? "<br>Thema: " + esc(topic) : "") + "</p>" +
    phases.map((x) => "<section><h2>" + esc(x.h || x.l || "Phase " + x.n) + "</h2>" + paras(x.t) + "</section>").join("") +
    (stop ? "<p class=\"note\">Die übrigen Inhalte dieser Stunde folgen in der nächsten Sitzung.</p>" : "") + "</body></html>";
}

/* ---------- Zustand (lessons.contents, schreibt worker/contents.js) ----------
 * {v:1, key (Schlüssel der zuletzt abgelegten Seite), phases ([n] dieser Seite), ok (für key gedruckt), tried (letzter Versuch, ms), err (Meldung des Druckers),
 * perm (der Drucker hat die Seite abgelehnt – kein automatischer neuer Versuch), printed ([n] der zuletzt gedruckten Seite), at (Zeitpunkt des Drucks)} */
export function contentsState(raw) {
  let o = null;
  try { o = typeof raw === "string" ? JSON.parse(raw) : raw; } catch {}
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const ns = (a) => (Array.isArray(a) ? a.filter(isPhaseNo).slice(0, 100) : []);
  return { key: typeof o.key === "string" ? o.key.slice(0, 40) : null, phases: ns(o.phases), ok: o.ok === true, tried: Number.isFinite(o.tried) ? o.tried : 0,
    err: typeof o.err === "string" ? o.err.slice(0, 400) : null, perm: o.perm === true, printed: ns(o.printed), at: Number.isFinite(o.at) ? o.at : null };
}
/* muss beim Abruf der Sitzung (Lehrkraft bzw. Schüler:in) neu abgeglichen werden? want = contentsWanted, st = contentsState */
export function contentsDue(want, st, now = Date.now()) {
  if (want === undefined) return false;
  if (want === null) return !!(st && st.key);
  if (!st || st.key !== want.key) return true;
  return !st.ok && !st.perm && now - (st.tried || 0) >= CONTENTS_RETRY_MS;
}

/* ---------- Claude: Prompt „Stunde mit Claude planen“, Werkzeug save_phasentexte, get_lesson ---------- */
/* Sprache der Texte nach Jahrgang */
export function phaseTextsLevel(klass) {
  const g = gradeInfo(klass), s = g.stufe;
  if (!Number.isInteger(s)) return "";
  if (s <= 7) return "Jahrgang " + s + ": kurze, einfache Sätze, wie für " + (s + 5) + "- bis " + (s + 6) + "-Jährige; Fachbegriffe kurz erklären, ein Beispiel aus dem Alltag hilft";
  if (s <= 10) return "Jahrgang " + s + ": gut verständlich und fachlich korrekt, Fachbegriffe mit kurzer Erklärung";
  return (g.halfYear === "E" ? "Einführungsphase" : "Qualifikationsphase") + ": fachsprachlich präzise, auf dem Niveau der gymnasialen Oberstufe";
}
const RULES = "Zu jeder Phase ein Text für die Schüler:innen (du-Form): Er erklärt genau, was sie in dieser Phase an Fachwissen lernen – die Inhalte selbst (Begriffe, " +
  "Zusammenhänge, Ergebnisse, wie sie nach der Besprechung feststehen), nicht nur, was gemacht wurde; etwa 3 bis 8 Sätze (höchstens " + PHASE_TEXTS_LIMITS.chars + " Zeichen, Absätze erlaubt), " +
  "als schlichter Text ohne Schulportal-Zeichen, auf dem sprachlichen Niveau des Jahrgangs; nie Namen von Schüler:innen. Eine Phase ohne neues Fachwissen (z. B. „**1) TOP 10**“) bekommt einen " +
  "kurzen Satz, worum es ging. Optional `ueberschrift`: eine kurze inhaltliche Überschrift für die Schüler:innen (höchstens " + PHASE_TEXTS_LIMITS.title + " Zeichen; ohne sie steht dort der Titel der Phase)";
/* Speicherschritt im Prompt „Stunde mit Claude planen“ (Gymnasium ab Jg. 5) – direkt nach den Fachbegriffen, genau einmal */
export const phaseTextsSaveStep = (klass) => { const lv = phaseTextsLevel(klass); return "   - „" + CONTENTS_TITLE + "“ → `" + PHASE_TEXTS_TOOL + "`, nachdem der Schulportal-Eintrag gespeichert ist " +
  "(`phase` = Nummer der Phase wie dort, z. B. 3 für „**3) …**“): " + RULES + (lv ? ". Sprache – " + lv : "") + ". Am Zwischenstopp – ohne Zwischenstopp nach dem Ende der Sitzung – fügt Unterricks die Texte der " +
  "abgeschlossenen Phasen zur PDF „" + CONTENTS_TITLE + "“ zusammen; die Schüler:innen finden sie direkt unter der Präsentation. Ändern wir die Planung später, schreibe auch die Phasentexte neu."; };
/* Werkzeugbeschreibung von save_phasentexte */
export const phaseTextsRules = () => RULES + ". Sprache nach Jahrgang: Jg. 5–7 kurze, einfache Sätze mit erklärten Fachbegriffen; Jg. 8–10 gut verständlich mit erklärten Fachbegriffen; " +
  "E- und Q-Phase fachsprachlich präzise.";
/* Zeile im Revisions-Prompt (Einheit nach unterrichtsfreien Tagen) */
export const PHASE_TEXTS_REVISION = "   Änderst du dabei den Schulportal-Eintrag einer Sitzung, schreibe auch ihre Phasentexte neu (`" + PHASE_TEXTS_TOOL + "`) und gib bei ihren Fachbegriffen die neue Stelle an " +
  "(`update_lesson` mit `fachbegriffe`: `phase` und `stichpunkt`).";
/* Stand der PDF in Worten (für Claude; file = Zeile der Datei {status, pdf_at, html_at, render_error} oder null, st = contentsState, want = contentsWanted) */
export function contentsClaudeText(file, st, want) {
  const ready = file && file.status === "ready";
  if (!file && want === null) return "Die PDF „" + CONTENTS_TITLE + "“ gibt es noch nicht – noch keine Phase mit Text ist abgeschlossen.";
  if (!file) return "Die PDF „" + CONTENTS_TITLE + "“ entsteht am Zwischenstopp – ohne Zwischenstopp nach dem Ende der Sitzung (dann mit allen Phasen).";
  const ph = st && st.printed.length ? " (Phasen " + st.printed.join(", ") + ")" : "";
  if (file.render_error && (!file.pdf_at || (file.html_at || 0) > file.pdf_at)) return "Die PDF „" + CONTENTS_TITLE + "“ ließ sich nicht drucken: " + file.render_error + (ready ? " – die Schüler:innen sehen die bisherige Fassung" + ph + "." : ".");
  if (!ready) return "Die PDF „" + CONTENTS_TITLE + "“ wird gerade gedruckt" + (st && st.err ? " (letzter Versuch: " + st.err + " – Unterricks versucht es erneut)" : "") + ".";
  const newer = (file.html_at || 0) > (file.pdf_at || 0);
  return "Die PDF „" + CONTENTS_TITLE + "“ steht für die Schüler:innen unter der Präsentation" + ph + (st && st.at ? ", gedruckt am " + fmtStampBerlin(st.at) : "") + "." +
    (newer ? " Eine neue Fassung wird gerade gedruckt." : "");
}
/* Abschnitt von get_lesson (Gymnasium ab Jg. 5); stored = phaseTextsOf, portal = Schulportal-Eintrag, pdf = Satz zum Stand der PDF, selbstlern = Selbstlern-Phase */
export function phaseTextsSection(stored, portal, { klass = null, pdf = "", selbstlern = false } = {}) {
  const head = ["", "## " + CONTENTS_TITLE + " (" + PHASE_TEXTS_TITLE + " für die Schüler:innen – Unterricks fügt die Texte der abgeschlossenen Phasen am Zwischenstopp bzw. nach dem Ende der Sitzung zur PDF zusammen)"];
  if (!stored && selbstlern) return [...head, "(keine – für diese Sitzung gilt die Selbstlern-Phase; die PDF entsteht dort nicht)"];
  const lv = klass ? phaseTextsLevel(klass) : "";
  if (!stored) return [...head, "(noch keine – schreibe sie mit " + PHASE_TEXTS_TOOL + ", nachdem der Schulportal-Eintrag gespeichert ist: " + RULES + (lv ? ". Sprache – " + lv : "") + ")"];
  const titles = new Map(portalPhases(portal).map((p) => [p.n, p.label]));
  const out = [...head, ...stored.items.map((x) => "- Phase " + x.n + (x.h ? " („" + x.h + "“)" : titles.get(x.n) ? " (" + titles.get(x.n) + ")" : "") + ": " + x.t.replace(/\n+/g, " / ")),
    "(Stand: " + (stored.at ? fmtStampBerlin(stored.at) : "unbekannt") + ")"];
  const fit = phaseTextsFits(stored, portal);
  if (selbstlern) out.push("Für diese Sitzung gilt die Selbstlern-Phase – die Texte beschreiben die ursprüngliche Planung; die PDF entsteht dort nicht.");
  if (fit.changed) out.push("Achtung: Der Schulportal-Eintrag wurde danach geändert – schreibe die Phasentexte mit " + PHASE_TEXTS_TOOL + " neu, wenn du die Planung überarbeitest (bis dahin nimmt Unterricks die Texte nach der Nummer der Phase).");
  if (fit.unknown.length) out.push("Achtung: Phase " + fit.unknown.join(", ") + " gibt es im Schulportal-Eintrag nicht – diese Texte kommen nie in die PDF.");
  if (fit.missing.length) out.push("Ohne Text: " + phaseLabels(fit.missing) + ".");
  if (pdf) out.push(pdf);
  out.push("(Ändern mit " + PHASE_TEXTS_TOOL + " – die Liste ersetzt die bisherige, [] löscht sie.)");
  return out;
}
