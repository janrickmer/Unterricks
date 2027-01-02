// wippe.js – Argumentationswippe und Plenums-Argumente in der Live-Präsentation (Nachtrag 70, Wunsch der Lehrkraft vom 07.12.2026).
// Kommt es im Unterricht zum Abwägen von Argumenten zu einer Beurteilungsfrage, schaltet eine Wippe-Folie der Präsentation bei jeder Schülerin und jedem Schüler ein
// Fenster frei („Argumentationswippe“: Beurteilungsfrage als Titel, Aufgabenstellung, Verweis auf die Folie). Darin tragen sie beliebig viele Argumente ein und
// gewichten jedes Pflicht-mäßig mit −3, −2, −1, +1, +2 oder +3; jedes Argument wird ein Baustein auf der Wippe – links (grün) die Pro-, rechts (rot) die
// Contra-Argumente, ±1 innen am Drehpunkt, ±3 außen, ein Baustein auf ±3 dreimal so groß wie einer auf ±1. Die Gewichte zusammen neigen die Wippe (drei Zustände:
// Überhang Pro, ausgeglichen, Überhang Contra). Die Wippe bleibt auf den folgenden Folien sichtbar und lässt sich als Bild herunterladen; sie liegt nur im Speicher
// des Browsers auf dem Gerät (beim Server und bei der Lehrkraft nur, wenn sie ausdrücklich freigegeben wird, Paket 4.H4) und verschwindet erst, wenn die Browser-Daten gelöscht werden.
// Auf die Wippe folgt eine Plenums-Folie: Die Lehrkraft trägt im Gespräch Pro- und Contra-Argumente live in eine zweispaltige Tabelle ein (die Schüler:innen lesen
// mit), schließt das Eintragen ab, und jede:r bewertet einzeln jedes Argument (Antwort auf die Rückfrage: nur auf seiner Seite – Pro +1/+2/+3, Contra −1/−2/−3).
// „Gruppenergebnis sichtbar machen“ zeigt am Beamer und – live, nicht gespeichert – auf den Geräten der Schüler:innen die Argumente nach ihren Gewichtungspunkten:
// das stärkste Pro-Argument am größten in Grün, das stärkste Contra-Argument am größten in Rot, die übrigen kleiner; darunter klein die Punkte. Neue Bewertungen
// ändern das Bild sofort. Das Plenumsergebnis wird nicht in der Sitzung der Schüler:innen festgehalten.
// Erkannt werden die Folien an unsichtbaren Zeilen, die Claude laut Präsentations-Prompt setzt:
//   Unterricks-Argumentationswippe: Ist das Bundesverfassungsgericht zu mächtig? | Sammle Argumente und gewichte sie auf deiner Wippe.
//   Unterricks-Plenums-Argumente: Ist das Bundesverfassungsgericht zu mächtig?
// Auf der Sitzungsseite prüft, ändert oder ergänzt die Lehrkraft diese Folien (hand gilt vor der PDF; [] = bewusst keine). Wie Umfragen und Sammlungen nur in Klassen
// mit iPads (nicht Jg. 5/6, nicht Grundschule).
// Anonym: Die Bewertungen stehen im Durable Object der Sitzung je Prüfwert aus Gerät und Plenum – nie mit Namen; angezeigt werden nur Summen.
// Reine Funktionen (auch im Worker und in Unit-Tests) – die Anzeige steht in public/wippeview.js und public/wippepanel.js.
import { cleanSlideLine, NO_PERSONAL_DATA } from "./shared.js";

export const WIPPE_KINDS = ["wippe", "plenum"];
export const WIPPE_MARK = { wippe: "Unterricks-Argumentationswippe", plenum: "Unterricks-Plenums-Argumente" };
export const WIPPE_NAME = { wippe: "Argumentationswippe", plenum: "Plenums-Argumente" };
export const WIPPE_LIMITS = {
  slides: 20, question: 240, task: 400,
  arg: 300, args: 120, lists: 40,          // Gerät: Argument (Zeichen), Argumente je Wippe, Wippen je Sitzung
  plenumArg: 200, plenumArgs: 40, devices: 600, unlocked: 40,
};
export const WEIGHTS = [-3, -2, -1, 1, 2, 3];
export const PRO_WEIGHTS = [1, 2, 3], CONTRA_WEIGHTS = [-1, -2, -3];
export const SIDES = ["pro", "contra"];
export const isWeight = (w) => WEIGHTS.includes(w);
export const weightText = (w) => (w > 0 ? "+" + w : "−" + Math.abs(w));
export const sideOfWeight = (w) => (w > 0 ? "pro" : "contra");
export const weightFits = (side, w) => (side === "pro" ? PRO_WEIGHTS : CONTRA_WEIGHTS).includes(w);

const str = (v) => (typeof v === "string" ? v : "");
const lineText = (l) => (typeof l === "string" ? l : l && typeof l.text === "string" ? l.text : l && typeof l.str === "string" ? l.str : "");
const unquote = (s) => s.replace(/^[„“”"‚‘'«»\s]+|[„“”"‚‘'«»\s]+$/g, "");
export const isWippeKind = (k) => WIPPE_KINDS.includes(k);

/* ---------- eine Folie (geprüft) ---------- */
/* fremde Daten → {kind:"wippe", q, task} | {kind:"plenum", q} oder null. Frage und Aufgabe einzeilig; die Aufgabe darf fehlen (dann eine Vorgabe beim Anzeigen) */
export function cleanWippeSpec(v) {
  if (!v || typeof v !== "object" || !isWippeKind(v.kind)) return null;
  const q = cleanSlideLine(str(v.q), WIPPE_LIMITS.question);
  if (!q) return null;
  if (v.kind === "plenum") return { kind: "plenum", q };
  return { kind: "wippe", q, task: cleanSlideLine(str(v.task), WIPPE_LIMITS.task) };
}
/* streng (Eingabe der Lehrkraft): nichts darf still wegfallen – leere bzw. zu lange Frage oder zu lange Aufgabe → null */
export function strictWippeSpec(v) {
  const c = cleanWippeSpec(v);
  if (!c || str(v.q).replace(/\s+/g, " ").trim() !== c.q) return null;
  if (c.kind === "wippe" && str(v.task).replace(/\s+/g, " ").trim() !== c.task) return null;
  return c;
}
/* die unsichtbare Zeile, wie sie laut Prompt auf der Folie steht */
export const wippeMarkLine = (s) => WIPPE_MARK[s.kind] + ": " + s.q + (s.kind === "wippe" && s.task ? " | " + s.task : "");
export const WIPPE_TASK_DEFAULT = "Trage Argumente zur Beurteilungsfrage ein und gewichte jedes: Pro-Argumente mit +1 bis +3, Contra-Argumente mit −1 bis −3.";
export const wippeTaskOf = (s) => (s && s.task ? s.task : WIPPE_TASK_DEFAULT);

/* ---------- Erkennen auf der Folie (presenter.js, beim Hochladen) ---------- */
// Wort auch gesperrt gesetzt bzw. mit Gedankenstrich; Doppelpunkt freiwillig (wie collects.js)
const SP = "\\s?", DASH = SP + "[-‐‑–—]?" + SP;
const word = (w) => [...w].map((ch) => (ch === "ü" ? "(?:ü|u\\u0308|ue|u)" : ch)).join(SP);
const MARK_RE = {
  wippe: new RegExp(word("unterricks") + DASH + word("argumentations") + DASH + word("wippe") + "\\s*[:：]?", "i"),
  plenum: new RegExp(word("unterricks") + DASH + word("plenums") + DASH + word("argumente") + "\\s*[:：]?", "i"),
};
const SEP_RE = /[|｜¦]/;
const SEP_END_RE = /[|｜¦]\s*$/, SEP_START_RE = /^[|｜¦]/;
const anyMark = (t) => MARK_RE.wippe.test(t) || MARK_RE.plenum.test(t);
/* eine Zeile mit der Marke → {kind, q, task?, given} oder null (Marke ohne Frage). given = die Wippe-Zeile nennt eine Aufgabe */
export function parseWippeMark(text) {
  const s = str(text).normalize("NFC");
  let best = null;
  for (const kind of WIPPE_KINDS) {
    const m = MARK_RE[kind].exec(s);
    if (m && (!best || m.index < best.m.index)) best = { kind, m };
  }
  if (!best) return null;
  const rest = s.slice(best.m.index + best.m[0].length);
  // eine andere unsichtbare Zeile dahinter (z. B. „Unterricks-Phase: 3“) gehört nie dazu
  const cut = rest.search(/unterricks\s?[-‐‑–—]\s?\p{L}/iu);
  const segs = (cut >= 0 ? rest.slice(0, cut) : rest).split(SEP_RE).map((x) => unquote(x.replace(/\s+/g, " ")));
  const q = segs.shift() || "", task = segs.filter(Boolean).join(" | ");
  const spec = cleanWippeSpec({ kind: best.kind, q, task });
  return spec ? { ...spec, given: best.kind === "wippe" && !!spec.task } : null;
}
/* Wippe- bzw. Plenums-Folie aus den Zeilen einer Seite (Strings oder {text}) und ihren Textstücken (PDF.js) – Kandidaten wie collectMarkOf: jedes Textstück, jede
   Zeile und eine Zeile mit der Marke samt umbrochener Fortsetzung („|“ am Ende bzw. am Anfang der nächsten Zeile). Es gilt der Kandidat, der die Aufgabe nennt (sonst der
   erste mit Frage); nur wenn keiner trägt: die Zeile mit den zwei folgenden. → {kind, q, task?} | null */
export function wippeMarkOf(lines, items = null) {
  const L = Array.isArray(lines) ? lines : [], texts = L.map(lineText);
  const cands = [...(Array.isArray(items) ? items : []).map(lineText), ...texts];
  texts.forEach((t, i) => {
    if (!anyMark(t)) return;
    let s = t;
    for (let k = i + 1; k < Math.min(texts.length, i + 4); k++) {
      const next = texts[k].trim();
      if (/unterricks\s?[-‐‑–—]/i.test(next)) break;
      if (SEP_END_RE.test(s) || SEP_START_RE.test(next)) s += " " + next; else break;
    }
    if (s !== t) cands.push(s);
  });
  let v = null;
  for (const s of cands) {
    const x = parseWippeMark(s);
    if (!x) continue;
    if (!v || (x.given && !v.given)) v = x;
    if (v.given || v.kind === "plenum") break;
  }
  if (!v) for (let i = 0; i < texts.length && !v; i++) if (anyMark(texts[i])) v = parseWippeMark(texts.slice(i, i + 3).join(" "));
  if (!v) return null;
  return v.kind === "plenum" ? { kind: "plenum", q: v.q } : { kind: "wippe", q: v.q, task: v.task };
}

/* ---------- Wippe- und Plenums-Folien einer Präsentation ---------- */
/* fremde Daten (Browser → Server) → [{n (1…pages, eindeutig), kind, q, task?}] nach n sortiert; strict: ein ungültiger Eintrag → undefined */
export function cleanWippeSlides(raw, pages, strict = false) {
  if (!Array.isArray(raw) || !Number.isInteger(pages) || pages < 1) return strict && raw !== undefined && raw !== null ? undefined : [];
  if (strict && raw.length > WIPPE_LIMITS.slides) return undefined;
  const seen = new Set(), out = [];
  for (const x of raw.slice(0, 300)) {
    const n = x && typeof x === "object" ? x.n : NaN, v = strict ? strictWippeSpec(x) : cleanWippeSpec(x);
    if (!Number.isInteger(n) || n < 1 || n > pages || seen.has(n) || !v) { if (strict) return undefined; continue; }
    seen.add(n); out.push({ n, ...v });
    if (out.length >= WIPPE_LIMITS.slides) break;
  }
  return out.sort((a, b) => a.n - b.n);
}
/* gespeichert (files.wippe_slides = {v:1, pdf, hand}) tolerant gelesen: pdf = aus der PDF erkannt, hand = von der Lehrkraft festgelegt (gilt vor pdf; [] = bewusst keine) */
export function wippeSlidesData(raw, pages) {
  let o = null;
  try { o = typeof raw === "string" ? JSON.parse(raw) : raw; } catch {}
  if (!o || typeof o !== "object") o = {};
  const pdf = cleanWippeSlides(o.pdf, pages), hand = Array.isArray(o.hand) ? cleanWippeSlides(o.hand, pages) : null;
  return { pdf: pdf.length ? pdf : null, hand };
}
export const wippeSlidesStore = (o) => (o.pdf || o.hand ? JSON.stringify({ v: 1, pdf: o.pdf || null, hand: o.hand || null }) : null);
/* geltende Wippe- und Plenums-Folien (p.wippes = {pdf, hand} aus fileOut bzw. …/slides) */
export const wippeSlidesOf = (p) => (p && p.wippes ? (Array.isArray(p.wippes.hand) ? p.wippes.hand : p.wippes.pdf || []) : []);
export const wippeSlideAt = (list, n) => (Array.isArray(list) ? list.find((x) => x.n === n) || null : null);
/* eine Folie ist nur eines: steht auf derselben Folie auch eine Umfrage oder eine Wortwolke bzw. ein Textbündel, gilt diese (others = geltende Listen mit n) */
export const withoutOtherSlides = (list, ...others) => (Array.isArray(list)
  ? list.filter((x) => !others.some((o) => Array.isArray(o) && o.some((p) => p && p.n === x.n))) : []);
/* Wippe-Folien ohne Plenums-Folie danach (bis zur nächsten Wippe-Folie bzw. zum Ende) – für den Hinweis beim Hochladen und auf der Sitzungsseite. → [n] */
export function wippesWithoutPlenum(list) {
  const xs = (Array.isArray(list) ? list : []).slice().sort((a, b) => a.n - b.n), out = [];
  xs.forEach((x, i) => {
    if (x.kind !== "wippe") return;
    let ok = false;
    for (let k = i + 1; k < xs.length && xs[k].kind !== "wippe"; k++) if (xs[k].kind === "plenum") { ok = true; break; }
    if (!ok) out.push(x.n);
  });
  return out;
}

/* ---------- Kennung (wie Umfragen und Sammlungen: Präsentation und Folie) ---------- */
export const wippeKey = (fileId, n) => String(fileId) + ":" + n;
export const WIPPE_KEY_RE = /^[a-f0-9]{16}:\d{1,3}$/;
export const wippeFileOf = (k) => String(k).split(":")[0];
export const ARG_ID_RE = /^[a-f0-9]{8}$/;
/* Schlüssel einer Beurteilungsfrage auf dem Gerät: dieselbe Frage (ohne Groß-/Kleinschreibung und Leerraum) = dieselbe Wippe – auch nach einer neu hochgeladenen
   Präsentation (neue Kennung) */
export const questionKey = (q) => cleanSlideLine(q, WIPPE_LIMITS.question).toLocaleLowerCase("de-DE");

/* ---------- freigegebene Wippen (Paket 4.H4) ---------- */
export const SHARE_MAX = 100;   // je Sitzung und Frage
// Kürzel: ein bis sechs Buchstaben, Ziffern oder Punkte → gekürzt und NFC, sonst null
export function cleanShareCode(raw) {
  const t = str(raw).normalize("NFC").trim();
  return /^[\p{L}\p{N}.]{1,6}$/u.test(t) ? t : null;
}
// Argumente einer Freigabe → [{t, w}] bzw. null (leer, zu viele, ein ungültiges)
export function cleanShareItems(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > WIPPE_LIMITS.args) return null;
  const out = [];
  for (const x of raw) {
    const t = x && typeof x === "object" ? cleanArgText(x.t) : {};
    if (!t.t || !isWeight(x.w)) return null;
    out.push({ t: t.t, w: x.w });
  }
  return out;
}
/* Folie zum Zeigen: je Beurteilungsfrage direkt vor ihrer Plenums-Folie, ohne eine solche direkt nach der Wippe-Folie → Map(Folie davor → Frage) */
export function showSpots(slides) {
  const xs = Array.isArray(slides) ? slides : [], out = new Map(), done = new Set();
  for (const w of xs) {
    if (w.kind !== "wippe" || done.has(questionKey(w.q))) continue;
    const key = questionKey(w.q);
    done.add(key);
    const p = xs.find((x) => x.kind === "plenum" && x.n > w.n && questionKey(x.q) === key);
    const after = p ? p.n - 1 : w.n;
    if (!out.has(after)) out.set(after, w.q);
  }
  return out;
}

/* ---------- freigeschaltete Wippen einer Sitzung (D1, lessons.wippes = {v:1, list:[{k, n, q, task, at}]}) ----------
   Das Durable Object trägt eine Wippe ein, sobald ihre Folie live gezeigt wird – so bekommen auch später dazukommende Geräte das Fenster (ohne Inhalte: die Argumente
   liegen nur auf dem jeweiligen Gerät). */
export function unlockedData(raw) {
  let o = null;
  try { o = typeof raw === "string" ? JSON.parse(raw) : raw; } catch {}
  const list = o && typeof o === "object" && Array.isArray(o.list) ? o.list : [], out = [], seen = new Set();
  for (const x of list.slice(0, 200)) {
    if (!x || typeof x !== "object" || !WIPPE_KEY_RE.test(str(x.k)) || seen.has(x.k)) continue;
    const spec = cleanWippeSpec({ ...x, kind: "wippe" });
    if (!spec) continue;
    seen.add(x.k);
    out.push({ k: x.k, n: Number.isInteger(x.n) && x.n > 0 ? x.n : Number(x.k.split(":")[1]) || 0, q: spec.q, task: spec.task, at: Number.isFinite(x.at) && x.at > 0 ? x.at : 0 });
  }
  return out;
}
/* eine Wippe eintragen (dieselbe Kennung: Frage und Aufgabe angleichen) → JSON-Text bzw. undefined (schon so eingetragen) */
export function unlockedPut(raw, w, now) {
  const spec = cleanWippeSpec({ ...w, kind: "wippe" });
  if (!spec || !WIPPE_KEY_RE.test(str(w.k))) return undefined;
  const list = unlockedData(raw), cur = list.find((x) => x.k === w.k);
  if (cur && cur.q === spec.q && cur.task === spec.task) return undefined;
  const next = list.filter((x) => x.k !== w.k);
  next.push({ k: w.k, n: w.n, q: spec.q, task: spec.task, at: cur ? cur.at : now });
  next.sort((a, b) => a.at - b.at || a.n - b.n);
  return JSON.stringify({ v: 1, list: next.slice(-WIPPE_LIMITS.unlocked) });
}
/* Wippen einer gelöschten bzw. ersetzten Präsentation entfernen → JSON-Text, null (keine mehr) bzw. undefined (nichts zu ändern) */
export function unlockedDrop(raw, fileId) {
  const list = unlockedData(raw), next = list.filter((x) => wippeFileOf(x.k) !== fileId);
  if (next.length === list.length) return undefined;
  return next.length ? JSON.stringify({ v: 1, list: next }) : null;
}
/* für die Schüler:innen: nur Folie, Frage und Aufgabe (je Frage einmal, die zuletzt gezeigte gilt) */
export function unlockedForStudents(raw) {
  const by = new Map();
  for (const x of unlockedData(raw)) by.set(questionKey(x.q), { n: x.n, q: x.q, task: x.task, at: x.at });
  return [...by.values()].sort((a, b) => a.at - b.at || a.n - b.n);
}

/* ---------- die Wippe auf dem Gerät (localStorage „u.wippe.<Sitzung>“ = {v:1, list:[{id, q, task, n, at, closed?, items:[{id, t, w}]}]}) ---------- */
export const WIPPE_STORE_KEY = (lessonId) => "u.wippe." + lessonId;
const CTRL_RE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;
/* ein Argument (Gerät) → {t} | {error: "empty" | "too_long"} – Zeilenumbrüche werden Leerzeichen */
export function cleanArgText(raw, max = WIPPE_LIMITS.arg) {
  const t = str(raw).normalize("NFC").replace(CTRL_RE, " ").replace(/\s+/g, " ").trim();
  if (!t) return { error: "empty" };
  if ([...t].length > max) return { error: "too_long" };
  return { t };
}
export function cleanLocalWippes(raw) {
  let o = null;
  try { o = typeof raw === "string" ? JSON.parse(raw) : raw; } catch {}
  const list = o && typeof o === "object" && Array.isArray(o.list) ? o.list : [], out = [], seen = new Set();
  for (const x of list.slice(0, WIPPE_LIMITS.lists)) {
    if (!x || typeof x !== "object") continue;
    const spec = cleanWippeSpec({ ...x, kind: "wippe" });
    if (!spec) continue;
    const id = questionKey(spec.q);
    if (seen.has(id)) continue;
    seen.add(id);
    const items = [], ids = new Set();
    for (const y of Array.isArray(x.items) ? x.items.slice(0, WIPPE_LIMITS.args) : []) {
      const t = y && typeof y === "object" ? cleanArgText(y.t) : {};
      if (!t.t || !isWeight(y.w) || !ARG_ID_RE.test(str(y.id)) || ids.has(y.id)) continue;
      ids.add(y.id); items.push({ id: y.id, t: t.t, w: y.w });
    }
    out.push({ id, q: spec.q, task: spec.task, n: Number.isInteger(x.n) && x.n > 0 ? x.n : 0, at: Number.isFinite(x.at) && x.at > 0 ? x.at : 0, ...(x.closed === true ? { closed: true } : {}), items });
  }
  return { v: 1, list: out };
}
/* eine freigeschaltete Wippe aufnehmen (live bzw. aus der Sitzung): neu → vorne angelegt und aufgeklappt; schon da → Folie und Aufgabe angleichen, Argumente bleiben.
   → {data, added} (data neu, das alte bleibt unverändert) */
export function localUnlock(data, w, now) {
  const spec = cleanWippeSpec({ ...w, kind: "wippe" });
  const d = cleanLocalWippes(data);
  if (!spec) return { data: d, added: false };
  const id = questionKey(spec.q), cur = d.list.find((x) => x.id === id);
  if (cur) {
    const n = Number.isInteger(w.n) && w.n > 0 ? w.n : cur.n;
    if (cur.n === n && cur.task === spec.task && cur.q === spec.q) return { data: d, added: false };
    return { data: { v: 1, list: d.list.map((x) => (x.id === id ? { ...x, q: spec.q, n, task: spec.task } : x)) }, added: false };
  }
  const list = [...d.list, { id, q: spec.q, task: spec.task, n: Number.isInteger(w.n) && w.n > 0 ? w.n : 0, at: now, items: [] }];
  return { data: { v: 1, list: list.slice(-WIPPE_LIMITS.lists) }, added: true };
}
/* Argumente ändern (alle → neues Objekt): hinzufügen, ändern, entfernen; zu-/aufgeklappt merken. → {data} | {error} */
export function localArg(data, listId, op, x = {}) {
  const d = cleanLocalWippes(data), cur = d.list.find((y) => y.id === listId);
  if (!cur) return { error: "gone" };
  let items = cur.items;
  if (op === "add" || op === "edit") {
    const t = cleanArgText(x.t);
    if (t.error) return { error: t.error };
    if (!isWeight(x.w)) return { error: "weight" };
    if (op === "add") {
      if (items.length >= WIPPE_LIMITS.args) return { error: "many" };
      if (!ARG_ID_RE.test(str(x.id)) || items.some((y) => y.id === x.id)) return { error: "gone" };
      items = [...items, { id: x.id, t: t.t, w: x.w }];
    } else {
      if (!items.some((y) => y.id === x.id)) return { error: "gone" };
      items = items.map((y) => (y.id === x.id ? { id: y.id, t: t.t, w: x.w } : y));
    }
  } else if (op === "del") {
    if (!items.some((y) => y.id === x.id)) return { error: "gone" };
    items = items.filter((y) => y.id !== x.id);
  } else if (op === "fold") {
    return { data: { v: 1, list: d.list.map((y) => (y.id === listId ? (x.closed ? { ...y, closed: true } : (({ closed, ...rest }) => rest)(y)) : y)) } };
  } else return { error: "gone" };
  return { data: { v: 1, list: d.list.map((y) => (y.id === listId ? { ...y, items } : y)) } };
}

/* ---------- Geometrie der Wippe ----------
   viewBox 1000 breit; der Balken reicht von BEAM_X0 bis BEAM_X1, Drehpunkt in der Mitte. Sechs gleich breite Zonen: links außen +3, dann +2, +1 | −1, −2, −3 rechts
   außen. Ein Baustein ist so breit wie seine Zone (abzüglich Lücke) und |w|-mal so hoch wie ein Baustein auf ±1 (also dreimal so groß auf ±3); mehrere Bausteine
   einer Zone stapeln sich nach oben. Neigung: Summe der Gewichte > 0 → Pro-Seite unten (links), < 0 → Contra-Seite unten (rechts), 0 → waagerecht. */
export const WIPPE_GEO = { W: 1000, BEAM_X0: 30, BEAM_X1: 970, BEAM_H: 34, UNIT: 64, GAP: 6, PAD: 6, TOP: 70, PIVOT_H: 86, BOTTOM: 44, TILT_DEG: 6, MIN_STACK: 192,
  FONT_MAX: 26, FONT_MIN: 4.5, LINE: 1.18 };
export const zoneOf = (w) => ({ 3: 0, 2: 1, 1: 2, [-1]: 3, [-2]: 4, [-3]: 5 })[w];
export const zoneWeight = (z) => [3, 2, 1, -1, -2, -3][z];
export const wippeSum = (items) => (Array.isArray(items) ? items : []).reduce((a, x) => a + (isWeight(x && x.w) ? x.w : 0), 0);
/* drei Zustände: "pro" (Überhang auf der Pro-Seite), "even" (ausgeglichen), "contra" */
export const wippeTilt = (items) => { const s = wippeSum(items); return s > 0 ? "pro" : s < 0 ? "contra" : "even"; };
// Breite eines Textes in px bei Schriftgröße fs (ohne Browser: durchschnittliche Zeichenbreite)
export const approxMeasure = (text, fs) => [...text].reduce((a, ch) => a + (/[ il.,:;'!|]/.test(ch) ? 0.3 : /[mwMWÄÖÜ@]/.test(ch) ? 0.85 : /[A-ZÄÖÜ0-9]/.test(ch) ? 0.66 : 0.54), 0) * fs;
/* Text in Zeilen umbrechen (Wörter; ein zu langes Wort hart) → [Zeile] */
export function wrapText(text, fs, width, measure = approxMeasure) {
  const words = str(text).split(" ").filter(Boolean), lines = [];
  let cur = "";
  const push = (w) => {
    // ein Wort, das allein nicht passt: Zeichen für Zeichen trennen
    if (measure(w, fs) <= width) return [w];
    const parts = [];
    let p = "";
    for (const ch of [...w]) { if (p && measure(p + ch, fs) > width) { parts.push(p); p = ch; } else p += ch; }
    if (p) parts.push(p);
    return parts;
  };
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (measure(next, fs) <= width) { cur = next; continue; }
    if (cur) lines.push(cur);
    const parts = push(w);
    cur = parts.pop();
    lines.push(...parts);
  }
  if (cur) lines.push(cur);
  return lines;
}
/* größte Schriftgröße (in 0,5er-Schritten zwischen FONT_MIN und FONT_MAX), bei der der ganze Text in das Feld passt → {size, lines}. Zuerst ohne ein Wort zu
   trennen (lieber etwas kleiner als „Grundrech-te“); nur wenn das bei keiner Größe geht (sehr lange Wörter), Zeichen für Zeichen. */
export function fitText(text, width, height, measure = approxMeasure, { max = WIPPE_GEO.FONT_MAX, min = WIPPE_GEO.FONT_MIN, line = WIPPE_GEO.LINE } = {}) {
  const words = str(text).split(" ").filter(Boolean);
  for (const whole of [true, false]) {
    for (let fs = max; fs >= min; fs -= 0.5) {
      if (whole && words.some((w) => measure(w, fs) > width)) continue;
      const lines = wrapText(text, fs, width, measure);
      if (lines.length * fs * line <= height) return { size: fs, lines };
    }
  }
  return { size: min, lines: wrapText(text, min, width, measure) };
}
/* Aufbau der Wippe → {width, height, beamY, pivot: {x, y}, tilt, sum, angle (Grad, Uhrzeigersinn positiv), zoneW, blocks: [{id, t, w, side, x, y, width, height, size, lines}]}
   x/y der Bausteine im ungeneigten Balken (die Anzeige dreht die ganze Gruppe um den Drehpunkt) */
export function wippeLayout(items, measure = approxMeasure) {
  const G = WIPPE_GEO, xs = (Array.isArray(items) ? items : []).filter((x) => x && isWeight(x.w) && typeof x.t === "string");
  const zoneW = (G.BEAM_X1 - G.BEAM_X0) / 6, stacks = [0, 0, 0, 0, 0, 0], blocks = [];
  for (const x of xs) {
    const z = zoneOf(x.w), h = G.UNIT * Math.abs(x.w);
    blocks.push({ id: x.id, t: x.t, w: x.w, side: sideOfWeight(x.w), z, off: stacks[z], height: h });
    stacks[z] += h + G.GAP;
  }
  const stack = Math.max(G.MIN_STACK, ...stacks);
  const beamY = G.TOP + stack, tilt = wippeTilt(xs);
  for (const b of blocks) {
    b.x = G.BEAM_X0 + b.z * zoneW + G.GAP / 2;
    b.width = zoneW - G.GAP;
    b.y = beamY - G.GAP / 2 - b.off - b.height;
    const f = fitText(b.t, b.width - 2 * G.PAD, b.height - 2 * G.PAD, measure);
    b.size = f.size; b.lines = f.lines;
    delete b.off; delete b.z;
  }
  return { width: G.W, height: beamY + G.BEAM_H + G.PIVOT_H + G.BOTTOM, beamY, pivot: { x: G.W / 2, y: beamY + G.BEAM_H }, tilt, sum: wippeSum(xs),
    angle: tilt === "pro" ? -G.TILT_DEG : tilt === "contra" ? G.TILT_DEG : 0, zoneW, blocks };
}
export const WIPPE_COLORS = { bg: "#ffffff", pro: "#2e7d32", proBg: "#e8f5e9", proText: "#1b4d1f", contra: "#c62828", contraBg: "#ffebee", contraText: "#7f1d1d",
  pivot: "#546271", ground: "#9aa5b1", label: "#37474f", beamText: "#ffffff", title: "#1f2933" };
export const TILT_WORD = { pro: "neigt zu Pro", contra: "neigt zu Contra", even: "ausgeglichen" };
export const tiltText = (tilt, sum) => (tilt === "pro" ? "Die Wippe neigt sich zur Pro-Seite (Überhang " + weightText(sum) + ")."
  : tilt === "contra" ? "Die Wippe neigt sich zur Contra-Seite (Überhang " + weightText(sum) + ")." : "Die Wippe ist ausgeglichen.");
/* Dateiname des Bildes: „Argumentationswippe-<Frage, ASCII, gekürzt>.png“ */
export function wippeFileName(q, code = "") {
  const base = str(q).normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
  return "Argumentationswippe" + (base ? "-" + base : "") + (cleanShareCode(code) ? "-" + cleanShareCode(code) : "") + ".png";
}

/* ---------- Plenums-Argumente im Durable Object (worker/live.js) ----------
   Eintrag: {k, n, q, lid, phase ("collect" = die Lehrkraft trägt ein | "rate" = die Schüler:innen bewerten), args: [{id, side, t}], seq, at}. Die Bewertungen stehen
   getrennt daneben (Speicher „pr:<Kennung>“ = {Prüfwert: {Argument: Gewicht}}) – nie bei den Argumenten. */
export const newPlenum = (k, spec, lid, now) => ({ k, n: spec.n, q: spec.q, lid: lid || null, phase: "collect", args: [], seq: 0, at: now });
// Summen, deren Prüfwerte gelöscht sind (Paket 4.H7): {sums: {Argument: {s, c}}, voters} – mit ihnen ist das Bewerten abgeschlossen
function cleanKept(k, args) {
  if (!k || typeof k !== "object") return null;
  const sums = {};
  for (const a of args) {
    const x = k.sums && k.sums[a.id];
    if (x && Number.isInteger(x.s) && Number.isInteger(x.c) && x.c >= 0) sums[a.id] = { s: x.s, c: x.c };
  }
  return { kept: { sums, voters: Number.isInteger(k.voters) && k.voters >= 0 ? k.voters : 0 } };
}
export function cleanPlenumEntry(e) {
  if (!e || typeof e !== "object" || !WIPPE_KEY_RE.test(str(e.k))) return null;
  const q = cleanSlideLine(str(e.q), WIPPE_LIMITS.question);
  if (!q) return null;
  const args = [], seen = new Set();
  for (const x of Array.isArray(e.args) ? e.args.slice(0, WIPPE_LIMITS.plenumArgs) : []) {
    const t = x && typeof x === "object" ? cleanArgText(x.t, WIPPE_LIMITS.plenumArg) : {};
    if (!t.t || !SIDES.includes(x.side) || !ARG_ID_RE.test(str(x.id)) || seen.has(x.id)) continue;
    seen.add(x.id); args.push({ id: x.id, side: x.side, t: t.t });
  }
  return { k: e.k, n: Number.isInteger(e.n) ? e.n : Number(e.k.split(":")[1]) || 0, q, lid: typeof e.lid === "string" ? e.lid : null, phase: e.phase === "rate" ? "rate" : "collect",
    args, seq: Number.isInteger(e.seq) && e.seq >= 0 ? e.seq : 0, at: Number.isFinite(e.at) && e.at > 0 ? e.at : 0,
    ...(e.lastAt > 0 ? { lastAt: e.lastAt } : null), ...cleanKept(e.kept, args) };
}
// die Bewertungen eines Arguments entfernen – ein Gerät ohne Bewertung fällt ganz weg (verändert votes); seine gemerkte Summe geht mit
function dropVotes(votes, id, e) {
  if (e.kept) {
    delete e.kept.sums[id];
    // wer wie bewertet hat, ist gelöscht: mehr Bewertende als Bewertungen können es aber nicht sein
    e.kept.voters = Math.min(e.kept.voters, Object.values(e.kept.sums).reduce((n, x) => n + x.c, 0));
  }
  for (const [k, v] of Object.entries(votes || {})) {
    if (!v || typeof v !== "object") { delete votes[k]; continue; }
    delete v[id];
    if (!Object.keys(v).length) delete votes[k];
  }
}
/* Befehl der Lehrkraft (verändert e; votes = {Prüfwert: {Argument: Gewicht}} wird beim Entfernen bzw. Seitenwechsel eines Arguments mit bereinigt):
   add {side, text, id (neu, 8 Hex)}, edit {id, text, side?}, del {id}, phase {phase}, clear (alle Argumente und Bewertungen weg). Der Text heißt text, nicht t:
   in der Nachricht an das Durable Object ist t die Art ({t: "plenum", op, …}).
   → {changed} | {error: "empty" | "too_long" | "many" | "gone" | "bad"} */
export function plenumCommand(e, votes, m) {
  if (!e || !m || typeof m !== "object") return { error: "bad" };
  if (m.op === "add") {
    if (!SIDES.includes(m.side)) return { error: "bad" };
    const t = cleanArgText(m.text, WIPPE_LIMITS.plenumArg);
    if (t.error) return { error: t.error };
    if (e.args.length >= WIPPE_LIMITS.plenumArgs) return { error: "many" };
    if (!ARG_ID_RE.test(str(m.id)) || e.args.some((x) => x.id === m.id)) return { error: "bad" };
    e.args.push({ id: m.id, side: m.side, t: t.t });
  } else if (m.op === "edit") {
    const a = e.args.find((x) => x.id === m.id);
    if (!a) return { error: "gone" };
    const t = cleanArgText(m.text, WIPPE_LIMITS.plenumArg);
    if (t.error) return { error: t.error };
    const side = m.side === undefined ? a.side : m.side;
    if (!SIDES.includes(side)) return { error: "bad" };
    if (a.t === t.t && a.side === side) return { changed: false };
    if (side !== a.side) dropVotes(votes, a.id, e);   // Bewertungen der anderen Seite gelten nicht mehr
    a.t = t.t; a.side = side;
  } else if (m.op === "del") {
    if (!e.args.some((x) => x.id === m.id)) return { error: "gone" };
    e.args = e.args.filter((x) => x.id !== m.id);
    dropVotes(votes, m.id, e);
  } else if (m.op === "phase") {
    if (m.phase !== "rate" && m.phase !== "collect") return { error: "bad" };
    // abgeschlossenes Bewerten (Paket 4.H7): neu bewerten nur nach dem Ja der Lehrkraft (fresh) – dann gehen die alten Summen weg
    const closed = m.phase === "rate" && !!(e.kept || e.done);
    if (closed ? m.fresh !== true : e.phase === m.phase) return { changed: false };
    if (closed) { delete e.kept; delete e.done; for (const k of Object.keys(votes || {})) delete votes[k]; }
    e.phase = m.phase;
  } else if (m.op === "clear") {
    if (!e.args.length && e.phase === "collect") return { changed: false };
    e.args = []; e.phase = "collect"; delete e.kept; delete e.done;
    for (const k of Object.keys(votes || {})) delete votes[k];
  } else return { error: "bad" };
  e.seq += 1;
  return { changed: true };
}
/* Stand der Seite der Lehrkraft (Paket 4.H4 A): der letzte Stand des Servers plus ihre noch nicht quittierten Befehle – mit denselben Regeln wie beim Server.
   state bleibt unverändert; ein Befehl, den der Server schon angewendet hat, ändert dabei nichts. */
export function applyPlenum(state, ops) {
  if (!ops.length) return state;
  const e = { ...state, args: state.args.map((a) => ({ ...a })), seq: 0 };
  let res = state.res || [], voters = state.voters || 0;
  for (const m of ops) {
    if (m.op === "show") e.shown = m.on === true && (e.phase === "rate" || !!e.done);
    else plenumCommand(e, {}, m);
    if (m.fresh === true || (e.phase !== "rate" && !e.done)) e.shown = false;
    if (m.op === "clear") { res = []; voters = 0; }
  }
  const by = new Map(res.map((r) => [r.id, r]));
  const { seq, ...out } = e;
  return { ...out, res: e.args.map((a) => by.get(a.id) || { id: a.id, s: 0, c: 0 }), voters };
}
/* eine Bewertung eines Geräts (verändert votes): nur in der Phase „rate“, nur ein bekanntes Argument, nur ein Gewicht seiner Seite (Pro 1…3, Contra −1…−3);
   w = 0 nimmt die Bewertung zurück. → {ok: true, changed} | {error: "closed" | "gone" | "weight" | "many"} */
export function plenumRate(e, votes, voter, arg, w) {
  if (!e || e.phase !== "rate") return { error: "closed" };
  if (e.kept) return { error: "done" };
  const a = e.args.find((x) => x.id === arg);
  if (!a) return { error: "gone" };
  if (w !== 0 && !weightFits(a.side, w)) return { error: "weight" };
  const mine = votes[voter] && typeof votes[voter] === "object" ? votes[voter] : null;
  if (!mine && Object.keys(votes).length >= WIPPE_LIMITS.devices) return { error: "many" };
  const cur = mine ? mine[arg] : undefined;
  if ((w === 0 && cur === undefined) || cur === w) return { ok: true, changed: false };
  const next = { ...(mine || {}) };
  if (w === 0) delete next[arg]; else next[arg] = w;
  if (Object.keys(next).length) votes[voter] = next; else delete votes[voter];
  return { ok: true, changed: true };
}
/* Summen je Argument aus den Bewertungen (nur passende Gewichte bekannter Argumente) → {sums: {id: {s, c}}, voters (Geräte mit mindestens einer Bewertung)} */
export function plenumSums(e, votes) {
  const sums = {}, args = new Map((e ? e.args : []).map((a) => [a.id, a]));
  const kept = (e && e.kept) || { sums: {}, voters: 0 };
  for (const a of args.values()) sums[a.id] = { s: 0, c: 0, ...kept.sums[a.id] };
  let voters = kept.voters;
  for (const v of Object.values(votes || {})) {
    if (!v || typeof v !== "object") continue;
    let any = false;
    for (const [id, w] of Object.entries(v)) {
      const a = args.get(id);
      if (!a || !weightFits(a.side, w)) continue;
      sums[id].s += w; sums[id].c += 1; any = true;
    }
    if (any) voters += 1;
  }
  return { sums, voters };
}
/* Was eine Rolle über das Plenum der aktuellen Folie bekommt (spec = {k, n, q}, e = Eintrag oder null, shown = „Gruppenergebnis sichtbar“): alle die Argumente
   (zum Mitlesen) und die Phase; Ergebnis (Summen) die Lehrkraft immer, Beamer und Schüler:innen nur, solange es sichtbar ist – nie, wer wie bewertet hat. */
export function plenumMessage(role, spec, e, sums, shown) {
  const out = { k: spec.k, n: spec.n, q: e ? e.q : spec.q, phase: e ? e.phase : "collect", args: e ? e.args.map((a) => ({ id: a.id, side: a.side, t: a.t })) : [], shown: !!shown, ...(e && e.kept ? { done: true } : null) };
  if (role === "teacher" || shown) {
    const r = sums || { sums: {}, voters: 0 };
    out.res = out.args.map((a) => ({ id: a.id, s: r.sums[a.id] ? r.sums[a.id].s : 0, c: r.sums[a.id] ? r.sums[a.id].c : 0 }));
    out.voters = r.voters;
  }
  return out;
}
/* fremde Nachricht (Browser) → geprüfter Stand oder null */
export function cleanPlenumState(m) {
  if (!m || typeof m !== "object" || !WIPPE_KEY_RE.test(str(m.k))) return null;
  const q = cleanSlideLine(str(m.q), WIPPE_LIMITS.question);
  if (!q) return null;
  const args = [], ids = new Set();
  for (const x of Array.isArray(m.args) ? m.args.slice(0, WIPPE_LIMITS.plenumArgs) : []) {
    const t = x && typeof x === "object" ? cleanArgText(x.t, WIPPE_LIMITS.plenumArg) : {};
    if (!t.t || !SIDES.includes(x.side) || !ARG_ID_RE.test(str(x.id)) || ids.has(x.id)) continue;
    ids.add(x.id); args.push({ id: x.id, side: x.side, t: t.t });
  }
  const out = { k: m.k, n: Number.isInteger(m.n) ? m.n : 0, q, phase: m.phase === "rate" ? "rate" : "collect", args, shown: m.shown === true, ...(m.done === true ? { done: true } : null) };
  if (Array.isArray(m.res)) {
    out.res = m.res.filter((r) => r && ids.has(r.id) && Number.isInteger(r.s) && Number.isInteger(r.c) && r.c >= 0 && Math.abs(r.s) <= 3 * r.c)
      .map((r) => ({ id: r.id, s: r.s, c: r.c }));
    out.voters = Number.isInteger(m.voters) && m.voters >= 0 ? m.voters : 0;
  }
  return out;
}
/* Gruppenergebnis zum Zeichnen: je Seite die Argumente nach |Punkten| (gleich viele: Reihenfolge der Eingabe); Schriftgröße je Seite relativ zum stärksten Argument
   dieser Seite (es steht am größten, Argumente ohne Punkte am kleinsten). → {pro: [{id, t, s, c, size, top}], contra: […]} */
export function plenumResult(state, { min = 1, max = 2.6 } = {}) {
  const res = new Map((state && Array.isArray(state.res) ? state.res : []).map((r) => [r.id, r]));
  const side = (sd) => {
    const xs = (state && Array.isArray(state.args) ? state.args : []).map((a, i) => ({ a, i })).filter((x) => x.a.side === sd)
      .map(({ a, i }) => { const r = res.get(a.id) || { s: 0, c: 0 }; return { id: a.id, t: a.t, s: r.s, c: r.c, i }; })
      .sort((x, y) => Math.abs(y.s) - Math.abs(x.s) || x.i - y.i);
    const top = xs.length ? Math.abs(xs[0].s) : 0;
    return xs.map(({ i, ...x }) => ({ ...x, size: top > 0 ? Math.round((min + ((max - min) * Math.abs(x.s)) / top) * 100) / 100 : min, top: top > 0 && Math.abs(x.s) === top }));
  };
  return { pro: side("pro"), contra: side("contra") };
}
export const pointsText = (s, c) => (s > 0 ? "+" : s < 0 ? "−" : "") + Math.abs(s) + (Math.abs(s) === 1 ? " Gewichtungspunkt" : " Gewichtungspunkte") +
  " · " + (c === 1 ? "1 Bewertung" : c + " Bewertungen");

/* ---------- Texte ---------- */
export const WIPPE_TEXT = {
  title: "Argumentationswippe",
  slide: (n) => (n > 0 ? "Zu Folie " + n + " der Präsentation" : "Aus der Präsentation"),
  argLabel: "Dein Argument",
  argHint: "Ein Argument je Eintrag – bei längeren Texten kannst du im Feld scrollen. " + NO_PERSONAL_DATA,
  weightLabel: "Gewicht",
  weightNone: "Gewicht wählen …",
  weightOpt: (w) => weightText(w) + (w > 0 ? " (Pro" : " (Contra") + (Math.abs(w) === 3 ? ", sehr stark)" : Math.abs(w) === 2 ? ", stark)" : ", schwach)"),
  add: "Zur Wippe hinzufügen und weiteres Argument eintragen",
  download: "Argumentationswippe als Bilddatei herunterladen und speichern",
  pro: "Pro-Argumente", contra: "Contra-Argumente",
  empty: "Noch keine Argumente auf deiner Wippe.",
  needText: "Bitte schreibe zuerst dein Argument.",
  needWeight: "Bitte wähle aus, wie stark dein Argument ist (−3 bis +3).",
  tooLong: "Ein Argument darf höchstens " + WIPPE_LIMITS.arg + " Zeichen lang sein.",
  many: "Auf deiner Wippe liegen schon sehr viele Argumente.",
  added: (w) => "Dein Argument liegt jetzt auf der Wippe (" + weightText(w) + ").",
  editTitle: "Argument ändern",
  save: "Änderung speichern",
  remove: "Argument entfernen",
  removed: "Das Argument wurde von der Wippe entfernt.",
  saved: "Das Argument wurde geändert.",
  stored: "Deine Wippe ist auf diesem Gerät gespeichert (im Browser). Bei deiner Lehrkraft liegt sie nur, wenn du sie freigibst. Sie bleibt hier, bis die Browser-Daten gelöscht werden; sichere sie bei Bedarf als Bild.",
  shareGo: "Meine Argumentationswippe würde ich im Plenum kurz zeigen",
  shareUpdate: "Änderungen freigeben",
  shareTitle: "Wippe freigeben",
  codeLabel: "Dein Kürzel",
  shareOk: "Freigeben",
  unshare: "Freigabe zurücknehmen",
  unshared: "Die Freigabe ist zurückgenommen.",
  shared: (code, num) => "Freigegeben mit dem Kürzel " + code + " (Wippe " + num + ")",
  badCode: "Dein Kürzel: ein bis sechs Buchstaben, Ziffern oder Punkte.",
  shareInfo: "Deine Lehrkraft sieht deine Wippe mit diesem Kürzel. Sie kann sie der Klasse zeigen und als Bild mit Kürzel speichern; beim Zeigen kann die Klasse dein Kürzel in der Liste sehen. Nimm deshalb ein Kürzel, nicht deinen Namen. Du kannst die Freigabe jederzeit zurücknehmen; 14 Tage nach der Stunde löscht Unterricks sie von selbst.",
  blockLabel: (a) => (a.w > 0 ? "Pro-Argument " : "Contra-Argument ") + weightText(a.w) + ": " + a.t + " – zum Ändern antippen",
  imgDone: "Das Bild deiner Argumentationswippe wird heruntergeladen.",
  imgFail: "Das Bild ließ sich gerade nicht erstellen. Bitte versuche es noch einmal.",
  badge: "Argumentationswippe – erstelle deine Wippe unter der Präsentation",
  newSay: (q) => "Neue Argumentationswippe: " + q + " – das Fenster steht unter der Präsentation.",
};
export const PLENUM_TEXT = {
  title: "Plenums-Argumente",
  collect: "Deine Lehrkraft trägt gerade die Argumente aus dem Gespräch ein – du kannst mitlesen.",
  rate: "Bewerte jetzt jedes Argument: Wie stark ist es? Pro-Argumente +1 bis +3, Contra-Argumente −1 bis −3. Deine Bewertung ist anonym; du kannst sie ändern, solange die Folie gezeigt wird.",
  none: "Noch keine Argumente.",
  rateLabel: (a) => "Bewertung für " + (a.side === "pro" ? "Pro" : "Contra") + "-Argument: " + a.t,
  rateNone: "– nicht bewertet –",
  rated: "Gespeichert.",
  done: "Das Bewerten ist abgeschlossen.",
  result: "Gruppenergebnis",
  resultNote: "So gewichtet der Kurs die Argumente – je größer, desto mehr Gewichtungspunkte. Das Ergebnis steht nur in der Präsentation.",
  rateMore: "Du kannst weiter bewerten – das Ergebnis ändert sich dann sofort.",
  badge: "Plenums-Argumente – lies unter der Präsentation mit",
  badgeRate: "Plenums-Argumente – bewerte die Argumente unter der Präsentation",
};
export const PLENUM_ERRORS = {
  not_open: "Bewerten kannst du nur, solange deine Lehrkraft die Folie mit den Plenums-Argumenten zeigt.",
  closed: "Deine Lehrkraft hat das Bewerten noch nicht freigegeben.",
  done: "Das Bewerten ist abgeschlossen.",
  gone: "Dieses Argument gibt es nicht mehr.",
  weight: "Diese Bewertung passt nicht zu diesem Argument.",
  many: "Es haben schon sehr viele Geräte bewertet – mehr nimmt Unterricks nicht an.",
};
export const plenumErrorText = (code) => PLENUM_ERRORS[code] || PLENUM_ERRORS.not_open;
export const PLENUM_TEACHER = {
  add: { pro: "Pro-Argument hinzufügen", contra: "Contra-Argument hinzufügen" },
  rateGo: "Eintragen abschließen – Schüler:innen bewerten lassen",
  rateBack: "Bewerten beenden und weiter eintragen",
  showOn: "Gruppenergebnis sichtbar machen",
  showOff: "Gruppenergebnis ausblenden",
  clear: "Tabelle leeren",
  doneText: "Das Bewerten ist abgeschlossen – das Gruppenergebnis lässt sich weiter zeigen.",
  freshText: "Die Bewertungen vom letzten Mal werden gelöscht. Neu bewerten lassen?",
  freshSure: "Ja, neu bewerten lassen",
  shownText: (sep) => "Das Gruppenergebnis ist sichtbar – " + (sep ? "am Beamer" : "auf diesem Bildschirm") + " und auf den Geräten der Schüler:innen; neue Bewertungen ändern es sofort.",
  title: "Plenums-Argumente",
  wippeTitle: "Argumentationswippe",
  wippeText: "Auf den Geräten der Schüler:innen steht jetzt das Fenster „Argumentationswippe“ mit dieser Beurteilungsfrage – sie tragen ihre Argumente dort ein und gewichten sie. " +
    "Das Fenster bleibt auf den folgenden Folien; die Wippen liegen auf ihren Geräten – bei Ihnen nur, wenn jemand seine freigibt.",
  inputLabel: { pro: "Neues Pro-Argument", contra: "Neues Contra-Argument" },
  editLabel: (a) => "Argument ändern: " + a.t,
  edit: "Ändern", save: "Speichern", cancel: "Abbrechen", remove: "Entfernen", removeSure: "Wirklich entfernen? Noch einmal drücken",
  clearSure: "Wirklich alles leeren? Noch einmal drücken",
  phaseCollect: "Eintragen", phaseRate: "Bewerten", phaseShown: "Gruppenergebnis sichtbar",
  voters: (n) => (n === 1 ? "1 Gerät hat bewertet" : n + " Geräte haben bewertet"),
  needArg: "Tragen Sie zuerst mindestens ein Argument ein – dann können die Schüler:innen bewerten.",
  collectText: (sep) => "Tragen Sie die Argumente aus dem Gespräch ein (Enter fügt hinzu). Die Schüler:innen lesen auf ihren Geräten mit" + (sep ? " und sehen die Tabelle am Beamer" : "") + ". " +
    "Mit „Eintragen abschließen – Schüler:innen bewerten lassen“ bewertet jedes Gerät jedes Argument einzeln: Pro-Argumente +1 bis +3, Contra-Argumente −1 bis −3.",
  rateText: (sep) => "Die Schüler:innen bewerten jetzt auf ihren Geräten – anonym, je Gerät eine Bewertung je Argument, änderbar, solange diese Folie gezeigt wird. " +
    (sep ? "Die Punkte stehen hier neben den Argumenten; am Beamer erscheint das Ergebnis erst mit „Gruppenergebnis sichtbar machen“."
      : "Die Punkte stehen hier erst, wenn Sie das Gruppenergebnis sichtbar machen – dieser Bildschirm ist für die Klasse mit zu sehen."),
  clearText: "Alle Argumente und Bewertungen dieser Folie werden gelöscht – auch auf den Geräten der Schüler:innen.",
  errors: {
    empty: "Bitte tragen Sie zuerst ein Argument ein.",
    too_long: "Ein Argument darf höchstens " + WIPPE_LIMITS.plenumArg + " Zeichen lang sein.",
    many: "Höchstens " + WIPPE_LIMITS.plenumArgs + " Argumente je Folie.",
    gone: "Dieses Argument gibt es nicht mehr.",
    bad: "Das ließ sich gerade nicht speichern – bitte noch einmal versuchen.",
  },
};

/* ---------- Präsentations-Prompt (claudePresentationPrompt, ctx.wippeSection) ----------
   Nur für Klassen mit iPads (nicht Jg. 5/6). */
export function wippePromptSection({ analog = false } = {}) {
  if (analog) return "";
  const ex = { kind: "wippe", q: "Ist das Bundesverfassungsgericht zu mächtig?", task: "Sammle Argumente zur Beurteilungsfrage, gewichte jedes und lies an deiner Wippe ab, welche Seite überwiegt." };
  return [
    "## Argumentationswippe und Plenums-Argumente",
    "Sollen die Schüler:innen in der Stunde Argumente zu einer Beurteilungsfrage abwägen, startet die Präsentation an dieser Stelle eine Argumentationswippe: Auf jedem Schüler-iPad erscheint unter der Präsentation ein Fenster " +
      "mit der Beurteilungsfrage, der Aufgabe und einer Wippe (links grün Pro, rechts rot Contra). Die Schüler:innen tragen beliebig viele Argumente ein, gewichten jedes mit −3 bis +3 und sehen, wohin sich die Wippe neigt; " +
      "das Fenster bleibt auf den folgenden Folien und liegt auf ihrem Gerät (bei mir nur, wenn jemand seine Wippe freigibt).",
    "Direkt auf die Wippe-Folie folgt immer eine Folie „Plenums-Argumente“: Dort trage ich im Gespräch Pro- und Contra-Argumente live in eine zweispaltige Tabelle ein, die Schüler:innen lesen auf ihren Geräten mit und " +
      "bewerten danach jedes Argument einzeln; mit „Gruppenergebnis sichtbar machen“ zeigt Unterricks, wie der Kurs die Argumente gewichtet.",
    "Lege beide Folien an, wo der Stundenverlauf unten das Abwägen von Argumenten zu einer Beurteilungsfrage vorsieht (z. B. „… auf der Argumentationswippe in der Live-Präsentation festhalten“) – sonst nicht. " +
      "Verwende die Beurteilungsfrage genau so, wie sie im Stundenverlauf steht.",
    "So sind die Folien aufgebaut – nur so erkennt Unterricks sie:",
    "- Wippe-Folie: oben groß die Beurteilungsfrage, darunter die Aufgabe (z. B. „Sammle Pro- und Contra-Argumente auf deiner Argumentationswippe in Unterricks – unter der Präsentation.“) und eine kleine Zeichnung " +
      "einer Wippe; dazu genau eine unsichtbare Zeile als echter Text in einer einzigen Zeile (wie die Zeile „Unterricks-Phase: …“: am besten Textdarstellungsmodus 3, sonst höchstens 2 pt in der Farbe des Hintergrunds, " +
      "nie über anderem Inhalt) mit der Beurteilungsfrage und – durch einen senkrechten Strich getrennt – der Aufgabe für das Fenster der Schüler:innen, z. B.: " + wippeMarkLine(ex),
    "- Folie „Plenums-Argumente“ (die Folie direkt danach): oben die Überschrift „Plenums-Argumente“ und die Beurteilungsfrage, sonst nichts – die Mitte der Folie bleibt frei: Dort zeigt Unterricks die Tabelle und " +
      "später das Gruppenergebnis; dazu genau eine unsichtbare Zeile wie oben, z. B.: " + wippeMarkLine({ kind: "plenum", q: ex.q }),
    "- Beurteilungsfrage höchstens " + WIPPE_LIMITS.question + " Zeichen, Aufgabe höchstens " + WIPPE_LIMITS.task + " Zeichen, beide ohne senkrechten Strich in sich; eine Folie ist entweder Umfrage-, Wortwolken-, Textbündel-, " +
      "Wippe- oder Plenums-Folie.",
    "Beide Folien sind gewöhnliche Folien (keine Unterricks-Codefolien) und bekommen wie jede Folie die Zeile mit ihrer Phase und Notizen für die Lehrkraft – die Anweisung dort nennt, was ich tue (z. B. auf der Wippe-Folie " +
      "„Lehrkraft: Gibt etwa 8 Minuten für die Wippe in Einzel- oder Partnerarbeit.“, auf der Plenums-Folie „Lehrkraft: Sammelt im Gespräch Argumente, trägt sie in die Tabelle ein, schließt das Eintragen ab, lässt bewerten und " +
      "macht dann das Gruppenergebnis sichtbar.“).",
  ].join("\n");
}
/* Vorgabe für die Planung der Stunde (claudeLessonPrompt, „Feste Vorgaben“) */
export function wippePlanningRule({ analog = false } = {}) {
  if (analog) return null;
  return "- Sollen die Schüler:innen Argumente zu einer Beurteilungsfrage abwägen, nutze die Argumentationswippe in der Live-Präsentation von Unterricks (jede:r erstellt auf dem iPad eine eigene Wippe, danach folgt " +
    "eine Plenumsphase, in der ich die Argumente sammle und der Kurs sie gewichtet). Halte das im Schulportal-Eintrag mit der Beurteilungsfrage fest, z. B. „- Argumente zur Beurteilungsfrage ~~Ist das " +
    "Bundesverfassungsgericht zu mächtig?~~ auf der Argumentationswippe in der Live-Präsentation festhalten“ – darauf baut der Präsentations-Prompt auf (externe Internetseiten für eine Argumentationswippe brauchst du nicht). " +
    "Soll jede:r das Abwägen und anschließende Bewerten in Einzelarbeit üben, kann stattdessen oder zusätzlich ein Feibeitsblatt mit Argumentationswippe und Bewertungsaufgabe vorkommen " +
    "(propose_feibeitsblatt, Antwortart „argumentationswippe“).";
}
