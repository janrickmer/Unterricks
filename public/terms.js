// terms.js – „Fachbegriffe dieser Sitzung“ (Nachtrag 44, Teil 3 vom 23.11.2026, zuerst nur Oberstufe; seit Nachtrag 47 vom 25.11.2026 in allen Sitzungen am
// Gymnasium ab Jahrgang 5 – hasTermCards in public/shared.js; nie in der Grundschule): 3 bis 8 Fachbegriffe je Sitzung mit je
// einer kurzen Definition. Claude schreibt sie beim Planen (update_lesson mit fachbegriffe), die Lehrkraft sieht und ändert sie auf der Sitzungsseite
// (termsedit.js); Schüler:innen sehen sie ab 2 Minuten vor dem Ende der Sitzung als Karteikarten (termcards.js) – den Zeitpunkt prüft der Server
// (worker/student.js), vorher liefert er sie nie aus. Reine Funktionen für Browser und Worker: Prüfen, Speicherform, Bausteine für Prompt und get_lesson.
// Eigene Namen (terms, Fachbegriffe): nicht zu verwechseln mit den Bildkarten der Grundschule (cards) und der KI-Begriffshilfe (aiHelp).
import { TERMS_BEFORE_END_MIN, hasTermCards, gradeInfo, PHASE_MAX } from "./shared.js";
import { isAnchorPhase, isAnchorPoint, ANCHOR_POINT_MAX, anchorBlocks, anchorState, anchorName, anchorExcerpt } from "./phaseanchor.js";

export const TERMS_LIMITS = { min: 3, max: 8, term: 60, def: 300 };
export const TERMS_TITLE = "Fachbegriffe dieser Sitzung";
export const TERMS_ONLY_GYM = "Fachbegriffe dieser Sitzung (Karteikarten) gibt es nur in Sitzungen am Gymnasium (Jahrgang 5 bis Q4) – nicht in der Grundschule.";

// Steuer- und unsichtbare Formatzeichen entfernen, Leerraum (auch Zeilenumbrüche) zu einem Leerzeichen – Begriff und Definition sind einzeilig
const strip = (v) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\uFEFF]/g, "");
export const termsLine = (v) => strip(v).replace(/\s+/g, " ").trim();
/* Vergleichsschlüssel eines Begriffs (ohne Groß-/Kleinschreibung): „Gewaltenteilung“ und „gewaltenteilung“ sind derselbe */
export const termsKey = (t) => termsLine(t).toLocaleLowerCase("de-DE");
/* höchstens n UTF-16-Einheiten, ohne ein Ersatzzeichen-Paar zu zerschneiden */
const cut = (s, n) => { if (s.length <= n) return s; let k = n; const c = s.charCodeAt(k - 1); if (c >= 0xd800 && c <= 0xdbff) k--; return s.slice(0, k); };

/* ---------- Prüfen ----------
 * Eingaben (Lehrkraft auf der Sitzungsseite, Claude über den Connector): [{term, definition}] → bereinigte Liste; wirft einen Fehler mit deutscher Meldung
 * (keine Liste, zu wenige oder zu viele, leer, zu lang, doppelt) – nie still gekürzt. null, undefined und [] = leere Liste (löschen); sonst 3 bis 8. */
export function validateTerms(raw) {
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw new Error("Die Fachbegriffe müssen eine Liste sein.");
  if (!raw.length) return [];
  if (raw.length < TERMS_LIMITS.min) throw new Error("Bitte mindestens " + TERMS_LIMITS.min + " Fachbegriffe angeben (höchstens " + TERMS_LIMITS.max + ") – oder die Liste ganz leeren.");
  if (raw.length > TERMS_LIMITS.max) throw new Error("Höchstens " + TERMS_LIMITS.max + " Fachbegriffe je Sitzung.");
  const out = [], seen = new Set();
  raw.forEach((x, i) => {
    const n = i + 1;
    if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error("Fachbegriff " + n + " ist ungültig.");
    if (typeof x.term !== "string" || !termsLine(x.term)) throw new Error("Fachbegriff " + n + ": Bitte den Begriff angeben.");
    const term = termsLine(x.term);
    if (term.length > TERMS_LIMITS.term) throw new Error("Fachbegriff " + n + " („" + cut(term, 40) + "…“) ist zu lang (höchstens " + TERMS_LIMITS.term + " Zeichen).");
    if (typeof x.definition !== "string" || !termsLine(x.definition)) throw new Error("Fachbegriff " + n + " („" + term + "“): Bitte die Definition angeben.");
    const definition = termsLine(x.definition);
    if (definition.length > TERMS_LIMITS.def) throw new Error("Die Definition zu „" + term + "“ ist zu lang (" + definition.length + " Zeichen, höchstens " + TERMS_LIMITS.def + ") – bitte kürzer fassen.");
    const k = termsKey(term);
    if (seen.has(k)) throw new Error("„" + term + "“ steht doppelt in der Liste.");
    seen.add(k);
    out.push({ term, definition, ...anchorIn(x, n, term) });
  });
  return out;
}
/* Nachtrag 65: Stelle im Unterricht (Phase und Stichpunkt im Schulportal-Eintrag) – optional; ohne phase gilt der Begriff wie bisher als „immer“.
   phase 1–99, point 0–50 (0 bzw. ohne = die Phase allgemein, k = ihr k-ter Stichpunkt); ob es die Stelle gibt, prüft termsAnchorErrors gegen den Eintrag */
function anchorIn(x, n, term) {
  const has = (v) => v !== undefined && v !== null;
  if (!has(x.phase)) {
    if (has(x.point)) throw new Error("Fachbegriff " + n + " („" + term + "“): stichpunkt gehört zu einer phase – gib auch phase an (oder lass beides weg).");
    return {};
  }
  if (!isAnchorPhase(x.phase)) throw new Error("Fachbegriff " + n + " („" + term + "“): phase ist die Nummer einer Phase im Schulportal-Eintrag (1–" + PHASE_MAX + "), z. B. 3 für „**3) …**“.");
  if (has(x.point) && !isAnchorPoint(x.point)) throw new Error("Fachbegriff " + n + " („" + term + "“): stichpunkt ist die Nummer eines Stichpunkts dieser Phase (1–" + ANCHOR_POINT_MAX +
    ", ab 1 gezählt; 0 bzw. ohne stichpunkt = die Phase allgemein).");
  return { phase: x.phase, point: has(x.point) ? x.point : 0 };
}
const anchorOf = (x) => (x && isAnchorPhase(x.phase) ? { phase: x.phase, point: isAnchorPoint(x.point) ? x.point : 0 } : {});
/* Fremde bzw. gespeicherte Daten (Sitzungsdatei, Spalte lessons.terms): nie ein Fehler – Ungültiges (ohne Begriff oder Definition) und Doppeltes entfällt,
   Zu-Langes wird gekürzt, höchstens 8; weniger als 3 bleiben erhalten (Karteikarten gibt es dann eben weniger) */
export function cleanTerms(raw) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(raw) ? raw : []) {
    if (out.length >= TERMS_LIMITS.max) break;
    if (!x || typeof x !== "object" || typeof x.term !== "string" || typeof x.definition !== "string") continue;
    const term = cut(termsLine(x.term), TERMS_LIMITS.term).trim(), k = termsKey(term);
    let definition = termsLine(x.definition);
    if (!term || !definition || seen.has(k)) continue;
    seen.add(k);
    if (definition.length > TERMS_LIMITS.def) definition = cut(definition, TERMS_LIMITS.def - 1).trimEnd() + "…";
    out.push({ term, definition, ...anchorOf(x) });
  }
  return out;
}

/* ---------- Speicherform (Spalte lessons.terms, JSON) ----------
 * {v:1, rev, items:[{t, d}]} – rev zählt jede Speicherung (der Worker erhöht ihn in derselben Anweisung, TERMS_REV_SQL); die Sitzungsseite schickt den
 * Stand mit, auf dem ihre Änderung beruht (termsBase), sonst 409. Eine geleerte Liste bleibt als {items: []} stehen (der Stand zählt weiter). NULL = nie gesetzt. */
export const TERMS_REV_SQL = "COALESCE(CASE WHEN json_valid(terms) THEN json_extract(terms, '$.rev') END, 0)";
// Nachtrag 65: mit Stelle {t, d, n, p} (n = Phase, p = Stichpunkt, 0 = die Phase allgemein) – ohne Stelle byte-gleich wie bisher {t, d}
export const termsStore = (items) => JSON.stringify({ v: 1, rev: 0, items: (items || []).map((x) => ({ t: x.term, d: x.definition, ...(isAnchorPhase(x.phase) ? { n: x.phase, p: isAnchorPoint(x.point) ? x.point : 0 } : {}) })) });
export function termsRead(raw) {
  let o = null;
  try { o = typeof raw === "string" && raw ? JSON.parse(raw) : null; } catch {}
  if (!o || typeof o !== "object" || Array.isArray(o)) return { rev: 0, items: [] };
  return { rev: Number.isInteger(o.rev) && o.rev >= 0 ? o.rev : 0, items: cleanTerms((Array.isArray(o.items) ? o.items : []).map((x) => ({ term: x && x.t, definition: x && x.d, phase: x && x.n, point: x && x.p }))) };
}

/* ---------- Stelle im Unterricht (Nachtrag 65 vom 02.12.2026) ----------
 * Wunsch der Lehrkraft: „Hinterlege beim Planen einer Unterrichtssitzung bitte, in welcher Phase und an welchem Punkt welcher der ausgewählten Fachbegriffe dieser
 * Sitzung vorkommt. Erst wenn diese Phase erreicht ist, wird er gegen Ende der Sitzung auch bei den Fachbegriffen in der Schüleransicht angezeigt. Wenn eine Phase
 * mit einem Begriff nicht erreicht wurde, wird er auch nicht angezeigt.“ – „erreicht“ = vor dem Zwischenstopp (anchorState in public/phaseanchor.js); ohne
 * Zwischenstopp alle; ohne Stelle (ältere Begriffe) bzw. mit einer Stelle, die es im Eintrag nicht mehr gibt, „immer“ – nie still verloren. */
/* Passen die Stellen zum gespeicherten Schulportal-Eintrag? → Liste deutscher Meldungen ([] = ja; Begriffe ohne Stelle zählen nicht) */
export function termsAnchorErrors(items, text) {
  const xs = (Array.isArray(items) ? items : []).map((x, i) => ({ x, n: i + 1 })).filter((o) => o.x && isAnchorPhase(o.x.phase));
  if (!xs.length) return [];
  const blocks = anchorBlocks(text), have = blocks.map((b) => b.n);
  if (!blocks.length) return ["Der Schulportal-Eintrag hat noch keine nummerierten Phasen („**1) …**“) – speichere zuerst den Schulportal-Eintrag (save_schulportal_entry) oder lass phase und stichpunkt weg."];
  const out = [];
  for (const { x, n } of xs) {
    const at = "Fachbegriff " + n + " („" + x.term + "“): ", b = blocks.find((y) => y.n === x.phase), p = x.point || 0;
    if (!b) out.push(at + "Phase " + x.phase + " gibt es im Schulportal-Eintrag nicht (dort: " + have.join(", ") + ").");
    else if (p > b.lines.length) {
      const m = b.lines.length;
      out.push(at + "Phase " + x.phase + " hat " + (m === 0 ? "keine Stichpunkte" : m === 1 ? "nur 1 Stichpunkt" : "nur " + m + " Stichpunkte") + " – stichpunkt " + p + " gibt es dort nicht" +
        (m === 0 ? " (lass stichpunkt weg bzw. gib 0 an, dann gilt die Phase allgemein)." : "."));
    }
  }
  return out;
}
/* Zustand der Stelle eines Begriffs im aktuellen Eintrag: "none" (ohne Stelle) | "reached" | "open" (nach dem Zwischenstopp) | "stale" (gibt es nicht mehr) */
export const termAnchorState = (x, text) => (x && isAnchorPhase(x.phase) ? anchorState(text, x.phase, x.point || 0) : "none");
/* Sehen die Schüler:innen den Begriff (ab termsAt)? Nur nicht, wenn seine Stelle nach dem Zwischenstopp liegt */
export const termVisible = (x, text) => termAnchorState(x, text) !== "open";
/* Begriffe offener Phasen (den Schüler:innen nicht gezeigt) bzw. mit einer Stelle, die es nicht mehr gibt */
export const termsOpen = (items, text) => cleanTerms(items).filter((x) => termAnchorState(x, text) === "open");
export const termsStale = (items, text) => cleanTerms(items).filter((x) => termAnchorState(x, text) === "stale");
/* „Phase 3 · Stichpunkt 2“ (bzw. „immer“) */
export const termAnchorName = (x) => (x && isAnchorPhase(x.phase) ? anchorName(x.phase, x.point || 0) : "immer");
/* Zeile für Claude (get_lesson, Weitergabe): „Phase 3, Stichpunkt 2: „…““ */
const anchorForClaude = (x, text) => {
  const st = termAnchorState(x, text), where = "Phase " + x.phase + (x.point ? ", Stichpunkt " + x.point : "");
  if (st === "stale") return where + " – gibt es im Schulportal-Eintrag nicht mehr; gilt als „immer“";
  const ex = anchorExcerpt(text, x.phase, x.point || 0);
  return where + (ex ? ": „" + ex + "“" : "") + (st === "open" ? " – nach dem Zwischenstopp, den Schüler:innen nicht gezeigt" : "");
};
/* Satz der Weitergabe (get_lesson der nächsten Sitzung, Prompt „Stunde mit Claude planen“): „Fachbegriffe der nicht geschafften Phasen …“ – "" ohne solche */
export function termsOpenText(items) {
  const xs = cleanTerms(items);
  if (!xs.length) return "";
  return "Fachbegriffe der nicht geschafften Phasen (den Schüler:innen noch nicht gezeigt): " + xs.map((x) => x.term + " (" + anchorName(x.phase, x.point || 0) + ")").join(", ") +
    " – übernimmst du den offenen Teil, nimm sie in die Fachbegriffe dieser Stunde auf (update_lesson mit fachbegriffe, mit der neuen Stelle).";
}

/* ---------- Sitzung aus Datei laden: was mit den Fachbegriffen geschieht (Satz im Dialog der Sitzungsseite; "" = nichts zu sagen) ----------
 * plan = planSessionImport(…) (lesson.terms, termsDropped), target = Zielsitzung (klass, terms) */
export function termsImportText(plan, target) {
  const xs = plan && plan.lesson && Array.isArray(plan.lesson.terms) ? plan.lesson.terms : [], dropped = plan && plan.termsDropped ? plan.termsDropped : 0;
  if (dropped) return (dropped === 1 ? "Der Fachbegriff aus der Datei wird" : "Die " + dropped + " Fachbegriffe aus der Datei werden") + " nicht übernommen – Karteikarten gibt es nur in Sitzungen am Gymnasium.";
  if (!target || !hasTermCards(target.klass)) return "";
  if (xs.length) return "Die Fachbegriffe aus der Datei (" + xs.map((x) => x.term).join(", ") + ") ersetzen die Liste dieser Sitzung.";
  return Array.isArray(target.terms) && target.terms.length ? "Die Datei enthält keine Fachbegriffe – die bisherigen dieser Sitzung werden gelöscht." : "";
}

/* ---------- Claude: Prompt „Stunde mit Claude planen“ (Gymnasium ab Jg. 5) und get_lesson ---------- */
/* Sprache der Definitionen nach Jahrgang (Nachtrag 47, Antwort der Lehrkraft: weiter 3 bis 8 Begriffe, die Sprache dem Jahrgang angepasst) */
export function termsLevel(klass) {
  const g = gradeInfo(klass), s = g.stufe;
  if (!Number.isInteger(s)) return "";
  if (s <= 7) return "Jahrgang " + s + ": Definitionen in einfachen, kurzen Sätzen, wie für " + (s + 5) + "- bis " + (s + 6) + "-Jährige, möglichst mit einem kleinen Alltagsbeispiel; " +
    "Fremdwörter nur, wenn sie selbst erklärt werden; nur Begriffe, die in dieser Stunde wirklich vorkommen";
  if (s <= 10) return "Jahrgang " + s + ": Definitionen fachlich korrekt und gut verständlich, Fachsprache behutsam und mit Erklärung";
  return (g.halfYear === "E" ? "Einführungsphase" : "Qualifikationsphase") + ": Definitionen fachsprachlich präzise, auf dem Niveau der gymnasialen Oberstufe";
}
const HOW = "je `begriff` (höchstens " + TERMS_LIMITS.term + " Zeichen) und `definition`: eine kurze, fachlich korrekte Erklärung in ein bis zwei Sätzen (höchstens " + TERMS_LIMITS.def +
  " Zeichen), verständlich für diese Lerngruppe, als schlichter Text ohne Schulportal-Zeichen";
const SHOWN = "Unterricks zeigt sie den Schüler:innen ab " + TERMS_BEFORE_END_MIN + " Minuten vor dem Ende der Sitzung als Karteikarten (vorne der Begriff, hinten die Definition)";
// Nachtrag 65: die Stelle im Unterricht – ein eigener Satz im Speicherschritt und im Leer-Text von get_lesson (die übrigen Sätze bleiben byte-gleich)
const WHERE = "Gib zu jedem Begriff die Stelle an, an der er im Unterricht vorkommt: `phase` = Nummer der Phase im gespeicherten Schulportal-Eintrag (z. B. 3 für „**3) …**“), " +
  "`stichpunkt` = der wievielte Stichpunkt dieser Phase (ab 1; Leerzeilen und „⏸ Zwischenstopp“ zählen nicht; 0 bzw. ohne `stichpunkt` = die Phase allgemein) – " +
  "speichere die Fachbegriffe deshalb nach dem Schulportal-Eintrag. Die Schüler:innen sehen einen Begriff nur, wenn diese Stelle erreicht wurde (sie steht vor einem Zwischenstopp)";
/* Speicherschritt im Prompt „Stunde mit Claude planen“ – für Sitzungen am Gymnasium ab Jg. 5 (planning.js prüft die Klasse); klass = Klasse der Sitzung (Sprache) */
export const termsSaveStep = (klass) => { const lv = termsLevel(klass); return "   - „" + TERMS_TITLE + "“ → `update_lesson` mit `fachbegriffe`: " + TERMS_LIMITS.min + " bis " + TERMS_LIMITS.max +
  " zentrale Fachbegriffe, die in dieser Stunde eingeführt oder gebraucht werden, " + HOW + (lv ? " (" + lv + ")" : "") + "; die Liste ersetzt die bisherige aus `get_lesson`. " + SHOWN +
  ". " + WHERE + ". Ändern wir die Planung später, passe auch die Fachbegriffe an."; };
/* Abschnitt „Fachbegriffe dieser Sitzung“ von get_lesson (Gymnasium ab Jg. 5); when = Satz, ab wann die Schüler:innen sie sehen (aus Datum, Beginn und Dauer);
   klass = Klasse der Sitzung (Sprache der Definitionen) */
// portal = Schulportal-Eintrag (Nachtrag 65): je Begriff mit Stelle diese Stelle samt Kurztext, welche Begriffe wegen des Zwischenstopps nicht gezeigt werden und welche
// Stellen es nicht mehr gibt – Begriffe ohne Stelle stehen wie bisher da
export function termsSection(items, when = "", klass = null, portal = null) {
  const xs = cleanTerms(items), lv = klass ? termsLevel(klass) : "";
  const out = ["", "## " + TERMS_TITLE + " (Karteikarten für die Schüler:innen, sichtbar ab " + TERMS_BEFORE_END_MIN + " Minuten vor dem Ende der Sitzung)"];
  if (!xs.length) return [...out, "(noch keine – schreibe nach der Freigabe der Lehrkraft " + TERMS_LIMITS.min + " bis " + TERMS_LIMITS.max + " zentrale Fachbegriffe dieser Stunde mit update_lesson und fachbegriffe: " + HOW + (lv ? " (" + lv + ")" : "") + ". " + WHERE + ")"];
  const text = portal == null ? "" : portal, anchored = xs.some((x) => isAnchorPhase(x.phase));
  const hidden = anchored ? termsOpen(xs, text) : [], stale = anchored ? termsStale(xs, text) : [], loose = anchored ? xs.filter((x) => !isAnchorPhase(x.phase)) : [];
  return [...out, ...xs.map((x) => "- " + x.term + ": " + x.definition + (isAnchorPhase(x.phase) ? " (" + anchorForClaude(x, text) + ")" : "")), ...(when ? [when] : []),
    ...(hidden.length ? ["Wegen des Zwischenstopps sehen die Schüler:innen " + (hidden.length === 1 ? "diesen Begriff" : "diese Begriffe") + " nicht (ihre Stelle wurde nicht erreicht): " + hidden.map((x) => x.term).join(", ") + "."] : []),
    ...(stale.length ? ["Achtung: Die Stelle von " + stale.map((x) => "„" + x.term + "“").join(", ") + " gibt es im Schulportal-Eintrag nicht mehr – Unterricks zeigt " + (stale.length === 1 ? "ihn" : "sie") +
      " deshalb immer. Gib phase und stichpunkt mit update_lesson (fachbegriffe) neu an."] : []),
    ...(loose.length ? ["Ohne Stelle (immer gezeigt): " + loose.map((x) => x.term).join(", ") + "."] : []),
    "(Ändern mit update_lesson und fachbegriffe – die Liste ersetzt die bisherige, [] leert sie.)"];
}
