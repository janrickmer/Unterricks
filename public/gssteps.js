// gssteps.js – „Ablauf Schritt für Schritt“ (Nachtrag 61 vom 30.11.2026, Grundschule): Claude schreibt beim Planen die Stunde als Folge kurzer Schritte für die
// Lehrkraft (save_unterrichtsablauf); in „Ich bin jetzt im Unterricht“ geht sie am Smartphone mit „Unterricht starten“, „weiter“ und „zurück“ von Schritt zu
// Schritt (public/stepper.js). Reine Funktionen ohne DOM und Netz (Vorbild public/teacherplan.js): Prüfung (Connector, PATCH der Sitzung), Speicherform
// (lessons.gs_steps = JSON {v:1, plan, at, steps:[{k, n, p, t, card?, file?}]}), Anker der Schritte im Verlaufsplan, ob die Liste noch passt, und die Texte für
// Werkzeugbeschreibung und Prompt. Ein Schritt hängt nie an einer Zeilennummer, sondern an Phase n und ihrer p-ten Inhaltszeile (p = 0: die Überschrift) –
// aufgelöst immer gegen den aktuellen Text, Zwischenstopp- und Leerzeilen zählen nicht (ein Zwischenstopp verschiebt keinen Anker).
// Nur für die Lehrkraft: nie in Schüler-, Eltern-, Beamer-, Live-, Vertretungs- oder Kolleg:innen-Routen; nicht in der Sitzungsdatei.
import { planFingerprint, portalPhases, parsePlanMarkup, PHASE_MAX } from "./shared.js";
import { isNextLine, lineHasContent } from "./teacherplan.js";

export const GS_STEPS_TITLE = "Ablauf Schritt für Schritt";
export const GS_STEPS_TOOL = "save_unterrichtsablauf";
// höchstens 80 Schritte; „tun“/„austeilen“ je höchstens 200 Zeichen in einer Zeile, ein Abschnitt zum Vorlesen höchstens 1500 Zeichen, alle Texte zusammen
// höchstens 40 000 Zeichen; Bildkarte Nr. 1–40 (wie add_picture_cards); stichpunkt höchstens 50
export const GS_STEPS_LIMITS = { steps: 80, chars: 200, read: 1500, total: 40000, cardNr: 40, point: 50 };
// Art eines Schritts: Connector (deutsch) → gespeichert
export const GS_STEP_ART = { tun: "do", vorlesen: "read", austeilen: "handout" };
const KINDS = Object.values(GS_STEP_ART);

const FILE_ID_RE = /^[a-f0-9]{16}$/;
const isFileId = (v) => typeof v === "string" && FILE_ID_RE.test(v);
const isPhaseNo = (n) => Number.isInteger(n) && n >= 1 && n <= PHASE_MAX;
const isPoint = (p, zero) => Number.isInteger(p) && p >= (zero ? 0 : 1) && p <= GS_STEPS_LIMITS.point;
const isCardNr = (i) => Number.isInteger(i) && i >= 1 && i <= GS_STEPS_LIMITS.cardNr;
// eine Zeile: Steuer- und Zeilenumbruchzeichen werden Leerzeichen, Leerraum zusammengefasst
const oneLine = (s) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
// Abschnitt zum Vorlesen: Absätze bleiben (Zeilenumbrüche, höchstens eine Leerzeile), sonst wie oneLine je Zeile
const paragraphs = (s) => String(s == null ? "" : s).replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").split("\n")
  .map((l) => l.replace(/\s+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
const textOf = (k, s) => (k === "read" ? paragraphs(s) : oneLine(s));
// Zeichen des Verlaufsplans und Verweise: der Schritt erscheint als schlichter Text
const MARKUP_RE = /\*\*|~~|__|\[\[pdf:/i;

/* Streng prüfen → [{k, n, p, t, card?, file?}] in der Reihenfolge der Liste ([] = löschen). Fehler als Error mit deutscher Meldung „Schritt 7: …“ – nie still
   gekürzt (Claude soll selbst kürzen). K = Namen der Felder: Connector (schritte: [{art, phase, stichpunkt, text, bildkarte: {file_id, nr}, datei}]) bzw. PATCH
   der Sitzung ([{k, n, p, t, card: {f, i}, file}]; p = 0 = die Überschrift) */
const ARG_KEYS = { k: "art", n: "phase", p: "stichpunkt", t: "text", card: "bildkarte", cf: "file_id", ci: "nr", file: "datei", zero: false,
  kinds: GS_STEP_ART, names: { tun: "tun", vorlesen: "vorlesen", austeilen: "austeilen" },
  list: "schritte ist eine Liste [{art, phase, stichpunkt, text, bildkarte, datei}] ([] löscht den Ablauf)." };
const BODY_KEYS = { k: "k", n: "n", p: "p", t: "t", card: "card", cf: "f", ci: "i", file: "file", zero: true,
  kinds: { do: "do", read: "read", handout: "handout" }, names: { tun: "do", vorlesen: "read", austeilen: "handout" },
  list: "Der Ablauf Schritt für Schritt ist eine Liste [{k, n, p, t, card, file}] ([] bzw. null löscht ihn)." };
function strictSteps(list, K) {
  const L = GS_STEPS_LIMITS;
  if (!Array.isArray(list)) throw new Error(K.list);
  if (list.length > L.steps) throw new Error("Der Ablauf hat zu viele Schritte (" + list.length + ", höchstens " + L.steps + ") – fasse Schritte zusammen.");
  const allowed = [K.k, K.n, K.p, K.t, K.card, K.file], art = (x) => "„" + K.names[x] + "“";
  let total = 0;
  const out = list.map((x, i) => {
    const at = "Schritt " + (i + 1);
    if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error(at + ": ein Schritt ist ein Objekt {" + K.k + ", " + K.n + ", " + K.t + ", …}.");
    const extra = Object.keys(x).find((key) => !allowed.includes(key));
    if (extra !== undefined) throw new Error(at + ": unbekanntes Feld „" + extra + "“ (erlaubt: " + allowed.join(", ") + ").");
    const k = Object.hasOwn(K.kinds, x[K.k]) ? K.kinds[x[K.k]] : null;
    if (!k) throw new Error(at + ": " + K.k + " ist " + art("tun") + ", " + art("vorlesen") + " oder " + art("austeilen") + ".");
    const n = x[K.n];
    if (!isPhaseNo(n)) throw new Error(at + ": " + K.n + " ist die Nummer einer Phase (1–" + PHASE_MAX + ") wie im Verlaufsplan, z. B. 3 für „**3) …**“.");
    const praw = x[K.p];
    if (praw !== undefined && praw !== null && !isPoint(praw, K.zero))
      throw new Error(at + ": " + K.p + " ist die Nummer eines Stichpunkts dieser Phase (" + (K.zero ? 0 : 1) + "–" + L.point + ", ab 1 gezählt) – ohne " + K.p +
        (K.zero ? " bzw. mit 0" : "") + " gehört der Schritt zur Überschrift der Phase.");
    const p = praw === undefined || praw === null ? 0 : praw;
    if (typeof x[K.t] !== "string") throw new Error(at + ": " + K.t + " ist kein Text.");
    const t = textOf(k, x[K.t]);
    if (!t) throw new Error(at + ": " + K.t + " ist leer.");
    if (MARKUP_RE.test(t)) throw new Error(at + ": " + K.t + " erscheint als schlichter Text – schreibe ihn ohne die Zeichen des Verlaufsplans (**, ~~, __) und ohne Verweise [[pdf:…]] (Material mit seinem Titel).");
    if (k === "read" && t.length > L.read) throw new Error(at + ": " + K.t + " ist zu lang (" + t.length + " Zeichen, höchstens " + L.read + ") – teile den Vorlesetext auf mehr Abschnitte (Bildkarten) auf.");
    if (k !== "read" && t.length > L.chars) throw new Error(at + ": " + K.t + " ist zu lang (" + t.length + " Zeichen, höchstens " + L.chars + ") – ein Schritt ist ein kurzer Stichpunkt; bitte kürzen oder auf zwei Schritte verteilen.");
    total += t.length;
    const s = { k, n, p, t };
    const c = x[K.card];
    if (c !== undefined && c !== null) {
      if (!c || typeof c !== "object" || Array.isArray(c) || !isFileId(c[K.cf]) || !isCardNr(c[K.ci]) || Object.keys(c).some((key) => key !== K.cf && key !== K.ci))
        throw new Error(at + ": " + K.card + " ist ein Objekt {" + K.cf + ", " + K.ci + "} – " + K.cf + " des Bildkartensatzes (16 Zeichen aus get_lesson) und " + K.ci + " der Karte (1–" + L.cardNr + ").");
      if (k === "handout") throw new Error(at + ": Beim Austeilen zeigt Unterricks das Material (" + K.file + ") – eine " + K.card + " gehört zu " + art("tun") + " oder " + art("vorlesen") + ".");
      s.card = { f: c[K.cf], i: c[K.ci] };
    }
    const f = x[K.file];
    if (f !== undefined && f !== null) {
      if (!isFileId(f)) throw new Error(at + ": " + K.file + " ist die file_id einer PDF-Datei (16 Zeichen, Kleinbuchstaben a–f und Ziffern, aus get_lesson).");
      s.file = f;
    }
    if (k === "handout" && !s.file) throw new Error(at + ": Beim Austeilen nennt " + K.file + " das Material (seine file_id aus get_lesson).");
    return s;
  });
  if (total > L.total) throw new Error("Der Ablauf ist zu lang (" + total + " Zeichen Text, höchstens " + L.total + ") – kürze die Schritte.");
  return out;
}
/* Eingabe des Connectors (save_unterrichtsablauf, schritte: [{art, phase, stichpunkt?, text, bildkarte?: {file_id, nr}, datei?}]) */
export const gsStepsFromArgs = (list) => strictSteps(list, ARG_KEYS);
/* Eingabe von PATCH …/lessons/:id ({gsSteps: [{k, n, p, t, card?: {f, i}, file?}]}) – genauso streng wie der Connector */
export const gsStepsFromBody = (list) => strictSteps(list, BODY_KEYS);

/* Schritte einer gespeicherten bzw. fremden Liste tolerant lesen: Ungültiges entfällt, Grenzen gekappt („austeilen“ ohne Datei wird „tun“) */
export function cleanGsSteps(raw) {
  const L = GS_STEPS_LIMITS, out = [];
  let total = 0;
  for (const s of (Array.isArray(raw) ? raw : []).slice(0, 200)) {
    if (out.length >= L.steps) break;
    if (!s || typeof s !== "object" || Array.isArray(s) || !KINDS.includes(s.k) || !isPhaseNo(s.n) || typeof s.t !== "string") continue;
    let k = s.k;
    const t = textOf(k, s.t).slice(0, k === "read" ? L.read : L.chars).trim();
    if (!t) continue;
    if (total + t.length > L.total) break;
    total += t.length;
    const file = isFileId(s.file) ? s.file : null;
    if (k === "handout" && !file) k = "do";
    const c = s.card, card = c && typeof c === "object" && isFileId(c.f) && isCardNr(c.i) && k !== "handout" ? { f: c.f, i: c.i } : null;
    out.push({ k, n: s.n, p: isPoint(s.p, true) ? s.p : 0, t, ...(card ? { card } : {}), ...(file ? { file } : {}) });
  }
  return out;
}

/* Speicherform: plan = Fingerabdruck des Verlaufsplans beim Speichern (planFingerprint; PLAN_FINGERPRINT_STALE nach einem Import), at = Zeitpunkt (ms);
   ohne Schritte null (= keine Liste) */
export const gsStepsStore = (steps, plan, at) => {
  const s = cleanGsSteps(steps);
  return s.length ? JSON.stringify({ v: 1, plan: typeof plan === "string" && plan ? plan.slice(0, 40) : null, at: Number.isFinite(at) ? at : null, steps: s }) : null;
};
/* gespeichert (lessons.gs_steps) tolerant gelesen → {steps, plan, at} | null */
export function gsStepsOf(raw) {
  let o = null;
  try { o = typeof raw === "string" ? JSON.parse(raw) : raw; } catch {}
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const steps = cleanGsSteps(o.steps);
  if (!steps.length) return null;
  return { steps, plan: typeof o.plan === "string" && o.plan ? o.plan.slice(0, 40) : null, at: Number.isFinite(o.at) ? o.at : null };
}

/* Phasenblöcke des Verlaufsplans (in der Reihenfolge des Plans): je Überschrift „**n) …**“ (portalPhases) ein Block bis zur nächsten Überschrift bzw. bis
   „--> Nächste Stunde“; lines = Zeilen mit Inhalt (lineHasContent – Text oder Verweis [[pdf:…]]), Stopp- und Leerzeilen übersprungen (ein Zwischenstopp
   unterbricht nicht). Zeilenindizes wie insertStop (bezogen auf den Text samt Stopp-Zeilen). Text vor der ersten Überschrift und nach „-->“ gehört zu keinem Block.
   → [{n, head (Zeile der Überschrift), label („2) Erzählung (15 Min., Sitzkreis)“), lines: [Zeile]}] */
export function gsPhaseBlocks(text) {
  const heads = new Map(portalPhases(text).map((h) => [h.line, h])), out = [];
  let cur = null;
  parsePlanMarkup(text).forEach((ln, i) => {
    const h = heads.get(i);
    if (h) { cur = { n: h.n, head: i, label: h.label, lines: [] }; out.push(cur); return; }
    if (ln.type === "stop" || ln.type === "blank") return;
    if (isNextLine(ln)) { cur = null; return; }
    if (cur && lineHasContent(ln)) cur.lines.push(i);
  });
  return out;
}
// Anker in schon berechneten Blöcken: die erste Phase mit dieser Nummer; p = 0 die Überschrift, sonst ihre p-te Inhaltszeile
const anchorIn = (blocks, n, p) => {
  const b = blocks.find((x) => x.n === n);
  if (!b) return null;
  if (!p) return b.head;
  return p <= b.lines.length ? b.lines[p - 1] : null;
};
/* Zeile (Index wie insertStop) des Ankers Phase n, Stichpunkt p im aktuellen Text – null, wenn es ihn nicht gibt */
export const gsStepAnchor = (text, n, p) => anchorIn(gsPhaseBlocks(text), n, p);

/* Passen die Anker der Schritte zum Verlaufsplan? → Liste deutscher Meldungen („Schritt 7: …“; [] = alles passt): Phase fehlt, stichpunkt zu groß,
   Anker springt zurück (die Schritte folgen der Reihenfolge des Verlaufsplans) */
export function gsStepsAnchorErrors(steps, text) {
  const blocks = gsPhaseBlocks(text), have = [...new Set(blocks.map((b) => b.n))], out = [];
  let last = -1, lastNo = 0;
  (Array.isArray(steps) ? steps : []).forEach((s, i) => {
    const at = "Schritt " + (i + 1), b = blocks.find((x) => x.n === s.n);
    if (!b) { out.push(at + ": Phase " + s.n + " gibt es im Verlaufsplan nicht (dort: " + (have.length ? have.join(", ") : "keine nummerierten Phasen") + ")."); return; }
    if (s.p > b.lines.length) {
      const m = b.lines.length;
      out.push(at + ": Phase " + s.n + " hat " + (m === 0 ? "keine Stichpunkte" : m === 1 ? "nur 1 Stichpunkt" : "nur " + m + " Stichpunkte") + " – stichpunkt " + s.p + " gibt es dort nicht" +
        (m === 0 ? " (lass stichpunkt weg, dann gehört der Schritt zur Überschrift)." : "."));
      return;
    }
    const line = s.p ? b.lines[s.p - 1] : b.head;
    if (line < last) out.push(at + ": steht im Verlaufsplan vor Schritt " + lastNo + " – ordne die Schritte in der Reihenfolge des Verlaufsplans (phase und stichpunkt springen nie zurück).");
    else { last = line; lastNo = i + 1; }
  });
  return out;
}

/* Passt die Liste noch zum Verlaufsplan? Nur, wenn er seit dem Speichern nicht geändert wurde (gleicher Fingerabdruck – ein Zwischenstopp zählt nicht) und alle
   Anker im aktuellen Text liegen. → {fits, why: null | "none" (keine Liste) | "changed" (Verlaufsplan danach geändert) | "anchors" (Anker passen nicht),
   uncovered: [n] (Phasen mit Inhalt, aber ohne Schritte – dort zeigt Unterricks jede Zeile als eigenen Schritt)}. Ob Vorlesetext bzw. Bildkarten danach neu
   gestaltet wurden, sagt gsStepsRedesigned. */
export function gsStepsFits(stored, text) {
  const steps = stored && Array.isArray(stored.steps) ? stored.steps : [];
  if (!steps.length) return { fits: false, why: "none", uncovered: [] };
  const mine = new Set(steps.map((s) => s.n));
  const uncovered = [...new Set(gsPhaseBlocks(text).filter((b) => b.lines.length).map((b) => b.n))].filter((n) => !mine.has(n));
  if (typeof stored.plan === "string" && stored.plan && stored.plan !== planFingerprint(text)) return { fits: false, why: "changed", uncovered };
  if (gsStepsAnchorErrors(steps, text).length) return { fits: false, why: "anchors", uncovered };
  return { fits: true, why: null, uncovered };
}

/* Kennungen der Dateien, auf die die Schritte verweisen (Bildkartensätze und datei; Reihenfolge der Schritte, ohne Doppelte) */
export function gsStepFileIds(steps) {
  const out = [];
  for (const s of Array.isArray(steps) ? steps : []) for (const id of [s && s.card && s.card.f, s && s.file]) if (isFileId(id) && !out.includes(id)) out.push(id);
  return out;
}
/* Vorlesetexte (datei eines Schritts „vorlesen“) und Bildkartensätze, die nach dem Speichern der Liste neu gestaltet wurden (htmlAtOf(id) = Zeitpunkt der
   Gestaltung, z. B. design.htmlAt bzw. files.html_at; unbekannt → null) – dann passt der Wortlaut der Schritte womöglich nicht mehr. → [id] */
export function gsStepsRedesigned(stored, htmlAtOf) {
  if (!stored || !Number.isFinite(stored.at) || typeof htmlAtOf !== "function") return [];
  const ids = [];
  for (const s of Array.isArray(stored.steps) ? stored.steps : []) for (const id of [s.card && s.card.f, s.k === "read" ? s.file : null]) if (isFileId(id) && !ids.includes(id)) ids.push(id);
  return ids.filter((id) => { const t = Number(htmlAtOf(id)); return Number.isFinite(t) && t > stored.at; });
}

/* Was Claude schreibt (Werkzeugbeschreibung von save_unterrichtsablauf) */
export const gsStepsRules = () => {
  const L = GS_STEPS_LIMITS;
  return "Jeder Schritt zeigt der Lehrkraft genau eine Sache, in der Reihenfolge des Verlaufsplans: art \"tun\" = ein kurzer Stichpunkt, was die Lehrkraft sagt oder macht " +
    "(text, höchstens " + L.chars + " Zeichen, z. B. „Kerze anzünden und das Begrüßungslied anstimmen.“ oder „Fragen: Was hat Josef seinen Brüdern verziehen?“); " +
    "art \"vorlesen\" = ein Abschnitt des Vorlesetexts im Wortlaut (text, höchstens " + L.read + " Zeichen) – teile den ganzen Vorlesetext so auf, dass jeder Abschnitt zu genau einer " +
    "Bildkarte gehört, die die Lehrkraft dabei hinlegt (bildkarte: file_id und nr der Karte), und nenne den Vorlesetext (datei); art \"austeilen\" = die Lehrkraft teilt ein " +
    "Arbeitsblatt oder anderes Material aus (datei = seine file_id, text = was sie dazu sagt). Ordne jeden Schritt möglichst einem Stichpunkt zu (phase und stichpunkt) – an dieser " +
    "Stelle setzt Unterricks den Zwischenstopp, wenn die Stunde dort endet. Schlichter Text ohne die Zeichen des Verlaufsplans (**, ~~, __) und ohne Verweise [[pdf:…]]; nie Namen von Kindern.";
};

/* Prompt „Stunde mit Claude planen“ (Grundschule): Speicherschritt direkt nach dem des „Kurzplans für die Lehrkraft“ (public/teacherplan.js) – genau einmal im Prompt */
export const gsStepsSaveStep = () => {
  const L = GS_STEPS_LIMITS;
  return "   - Zuletzt den „" + GS_STEPS_TITLE + "“ → `" + GS_STEPS_TOOL + "`, nachdem der Verlaufsplan gespeichert ist: Im Unterricht gehe ich ihn auf dem Smartphone mit „weiter“ " +
    "und „zurück“ durch; jeder Schritt zeigt mir genau eine Sache. Schreibe die ganze Stunde der Reihe nach als Schritte; jeder gehört zu einer Stelle im Verlaufsplan (`phase` = " +
    "Nummer der Phase, `stichpunkt` = der wievielte Stichpunkt dieser Phase, ab 1 – ohne `stichpunkt` die Überschrift; dort setzt Unterricks den Zwischenstopp, wenn ich an " +
    "diesem Schritt aufhöre). `art` \"tun\": ein kurzer Stichpunkt, was ich sage oder mache (`text`, höchstens " + L.chars + " Zeichen). `art` \"vorlesen\": Teile den ganzen " +
    "Vorlesetext im Wortlaut so auf, dass jeder Abschnitt (`text`, höchstens " + L.read + " Zeichen) zu genau einer Bildkarte gehört, die ich dabei hinlege (`bildkarte` mit " +
    "`file_id` und `nr`), und nenne den Vorlesetext (`datei`). `art` \"austeilen\": ich teile ein Arbeitsblatt oder anderes Material aus (`datei` = seine file_id, `text` = was " +
    "ich dazu sage). Schlichter Text ohne die Zeichen des Verlaufsplans und ohne Verweise [[pdf:…]]; nie Namen von Kindern. Ändern wir später den Verlaufsplan oder den " +
    "Vorlesetext, schreibe auch den Ablauf neu.";
};
