// collects.js – Wortwolke und Textbündel in der Live-Präsentation (Nachtrag 54, Wunsch der Lehrkraft vom 29.11.2026).
// Eine Wortwolken- bzw. Textbündelfolie stellt allen Schüler:innen eine Fragestellung; sie schicken dazu in Unterricks einzeln Begriffe (Wortwolke) bzw. kurze
// Texte (Textbündel, höchstens 300 Zeichen) – je Gerät höchstens so viele, wie die Lehrkraft beim Planen festgelegt hat (Claude fragt danach; ohne Angabe 3
// Begriffe bzw. 1 Text). Die Lehrkraft entscheidet live mit Knöpfen, ab wann die Einträge am Beamer sichtbar sind und ab wann wieder versteckt, sperrt die Eingabe
// und blendet einzelne Einträge aus (Antwort auf die Rückfrage: ausgeblendete erscheinen weder am Beamer noch später bei den Schüler:innen). Zeigt die
// Präsentation eine andere Folie, ist die Sammlung beendet – sie bleibt beendet, auch wenn die Lehrkraft zurückblättert (Rückfrage), bis sie „Wieder öffnen“
// wählt. Danach steht sie bei den Schüler:innen ganz unten in ihrer Sitzung: die Wortwolke als Wolke, das Textbündel als aufklappbare Auflistung.
// Wortwolke: gleiche Begriffe (ohne Groß-/Kleinschreibung, ohne Satzzeichen am Rand) zählen zusammen; häufiger genannte stehen größer, gleich häufige gleich groß.
// Nachtrag 68, Änderung 1 (Wunsch der Lehrkraft vom 06.12.2026): Mit „Einträge für alle sichtbar machen“ zeigt die Lehrkraft die Einträge sofort am Beamer und auf den
// Geräten der Schüler:innen – live weiter wachsend, ohne ausgeblendete; „Auf den Schülergeräten verbergen“ nimmt sie dort wieder weg.
// Erkannt wird eine solche Folie an einer unsichtbaren Zeile (wie „Unterricks-Umfrage: …“), die Claude laut Präsentations-Prompt setzt:
//   Unterricks-Wortwolke: Was fällt dir zum Begriff Demokratie ein? | 3
//   Unterricks-Textbündel: Was nimmst du aus der heutigen Stunde mit? | 1
// Auf der Sitzungsseite prüft, ändert oder ergänzt die Lehrkraft diese Folien (hand gilt vor der PDF; [] = bewusst keine).
// Anonym: Gesammelt wird im Durable Object der Sitzung – je Sammlung die Einträge und getrennt davon je Gerät nur die Zahl seiner Einträge (Prüfwert aus Gerät und
// Sammlung); welcher Eintrag von welchem Gerät kam, wird nie gespeichert.
// Reine Funktionen (auch im Worker und in Unit-Tests) – die Anzeige steht in public/collectview.js und public/collectpanel.js.
import { cleanSlideLine, NO_PERSONAL_DATA } from "./shared.js";

export const COLLECT_KINDS = ["cloud", "texts"];
export const COLLECT_MARK = { cloud: "Unterricks-Wortwolke", texts: "Unterricks-Textbündel" };
export const COLLECT_NAME = { cloud: "Wortwolke", texts: "Textbündel" };
// je Gerät: Begriffe bzw. Texte (Singular/Plural)
export const COLLECT_UNIT = { cloud: ["Begriff", "Begriffe"], texts: ["Text", "Texte"] };
export const COLLECT_LIMITS = {
  slides: 20, question: 240, maxMin: 1, maxMax: 10,
  term: 40, text: 300, textLines: 6,
  cloudSubmissions: 800, cloudTerms: 300, texts: 400, devices: 600,
  results: 40, beamerTerms: 150, beamerTexts: 200,
};
export const COLLECT_DEFAULT_MAX = { cloud: 3, texts: 1 };
// so lange nach dem Ende der letzten Verbindung einer Lehrkraft endet eine noch offene Sammlung von selbst (Präsentationsfenster geschlossen, ohne weiterzublättern)
export const COLLECT_IDLE_MS = 15 * 60e3;
export const CLOUD_TITLE = "Wortwolke";
export const TEXTS_TITLE = "Textbündel";

const str = (v) => (typeof v === "string" ? v : "");
const lineText = (l) => (typeof l === "string" ? l : l && typeof l.text === "string" ? l.text : l && typeof l.str === "string" ? l.str : "");
const unquote = (s) => s.replace(/^[„“”"‚‘'«»\s]+|[„“”"‚‘'«»\s]+$/g, "");
export const unitText = (kind, n) => (n === 1 ? "1 " + COLLECT_UNIT[kind][0] : n + " " + COLLECT_UNIT[kind][1]);
export const isCollectKind = (k) => COLLECT_KINDS.includes(k);

/* ---------- eine Sammlung (geprüft) ---------- */
const maxOf = (v, kind) => (Number.isInteger(v) && v >= COLLECT_LIMITS.maxMin && v <= COLLECT_LIMITS.maxMax ? v : COLLECT_DEFAULT_MAX[kind]);
/* fremde Daten → {kind, q, max} oder null. Frage einzeilig; max 1–10 (sonst die Vorgabe der Art) */
export function cleanCollectSpec(v) {
  if (!v || typeof v !== "object" || !isCollectKind(v.kind)) return null;
  const q = cleanSlideLine(str(v.q), COLLECT_LIMITS.question);
  if (!q) return null;
  return { kind: v.kind, q, max: maxOf(v.max, v.kind) };
}
/* streng (Eingabe der Lehrkraft): nichts darf still wegfallen – leere bzw. zu lange Frage, Höchstzahl außerhalb von 1–10 → null */
export function strictCollectSpec(v) {
  const c = cleanCollectSpec(v);
  if (!c || !Number.isInteger(v.max) || v.max !== c.max) return null;
  if (str(v.q).replace(/\s+/g, " ").trim() !== c.q) return null;
  return c;
}
/* die unsichtbare Zeile, wie sie laut Prompt auf der Folie steht */
export const collectMarkLine = (s) => COLLECT_MARK[s.kind] + ": " + s.q + " | " + s.max;

/* ---------- Erkennen auf der Folie (presenter.js, beim Hochladen) ---------- */
// Wort auch gesperrt gesetzt bzw. mit Gedankenstrich; „ü“ auch zerlegt (u + Trema), als „ue“ oder nur „u“; Doppelpunkt freiwillig
const SP = "\\s?";
const word = (w) => [...w].map((ch) => (ch === "ü" ? "(?:ü|u\\u0308|ue|u)" : ch)).join(SP);
const MARK_RE = {
  cloud: new RegExp(word("unterricks") + SP + "[-‐‑–—]?" + SP + word("wortwolke") + "\\s*[:：]?", "i"),
  texts: new RegExp(word("unterricks") + SP + "[-‐‑–—]?" + SP + word("textbündel") + "\\s*[:：]?", "i"),
};
const SEP_RE = /[|｜¦]/;
const SEP_END_RE = /[|｜¦]\s*$/, SEP_START_RE = /^[|｜¦]/;
const anyMark = (t) => MARK_RE.cloud.test(t) || MARK_RE.texts.test(t);
/* eine Zeile mit der Marke → {kind, q, max, given} oder null (Marke ohne Frage). given = die Zeile nennt die Höchstzahl selbst */
export function parseCollectMark(text) {
  const s = str(text).normalize("NFC");
  let best = null;
  for (const kind of COLLECT_KINDS) {
    const m = MARK_RE[kind].exec(s);
    if (m && (!best || m.index < best.m.index)) best = { kind, m };
  }
  if (!best) return null;
  const segs = s.slice(best.m.index + best.m[0].length).split(SEP_RE).map((x) => unquote(x.replace(/\s+/g, " ")));
  const q = segs.shift() || "";
  const num = segs.map((x) => /^\d{1,2}\b/.exec(x.trim())).find(Boolean);
  const max = num ? Number(num[0]) : undefined;
  const spec = cleanCollectSpec({ kind: best.kind, q, max });
  return spec ? { ...spec, given: max !== undefined && max === spec.max } : null;
}
/* Wortwolken- bzw. Textbündelfolie aus den Zeilen einer Seite (Strings oder {text}) und ihren Textstücken (PDF.js). Kandidaten wie bei pollMarkOf: jedes Textstück,
   jede Zeile und eine Zeile mit der Marke samt umbrochener Fortsetzung („|“ am Ende bzw. am Anfang der nächsten Zeile). Es gilt der Kandidat, der die Höchstzahl
   nennt (sonst der erste mit Frage); nur wenn keiner trägt: die Zeile mit den zwei folgenden. → {kind, q, max} | null */
export function collectMarkOf(lines, items = null) {
  const L = Array.isArray(lines) ? lines : [], texts = L.map(lineText);
  const cands = [...(Array.isArray(items) ? items : []).map(lineText), ...texts];
  texts.forEach((t, i) => {
    if (!anyMark(t)) return;
    let s = t;
    for (let k = i + 1; k < Math.min(texts.length, i + 4); k++) {
      const next = texts[k].trim();
      if (/unterricks\s?[-‐‑–—]/i.test(next)) break;   // eine andere unsichtbare Zeile (z. B. „Unterricks-Phase: 3“) gehört nie dazu
      if (SEP_END_RE.test(s) || SEP_START_RE.test(next)) s += " " + next; else break;
    }
    if (s !== t) cands.push(s);
  });
  let v = null;
  for (const s of cands) {
    const x = parseCollectMark(s);
    if (!x) continue;
    if (!v || (x.given && !v.given)) v = x;
    if (v.given) break;
  }
  if (!v) for (let i = 0; i < texts.length && !v; i++) if (anyMark(texts[i])) v = parseCollectMark(texts.slice(i, i + 3).join(" "));
  return v ? { kind: v.kind, q: v.q, max: v.max } : null;
}

/* ---------- Sammelfolien einer Präsentation ---------- */
/* fremde Daten (Browser → Server) → [{n (1…pages, eindeutig), kind, q, max}] nach n sortiert; strict: ein ungültiger Eintrag → undefined */
export function cleanCollectSlides(raw, pages, strict = false) {
  if (!Array.isArray(raw) || !Number.isInteger(pages) || pages < 1) return strict && raw !== undefined && raw !== null ? undefined : [];
  if (strict && raw.length > COLLECT_LIMITS.slides) return undefined;
  const seen = new Set(), out = [];
  for (const x of raw.slice(0, 300)) {
    const n = x && typeof x === "object" ? x.n : NaN, v = strict ? strictCollectSpec(x) : cleanCollectSpec(x);
    if (!Number.isInteger(n) || n < 1 || n > pages || seen.has(n) || !v) { if (strict) return undefined; continue; }
    seen.add(n); out.push({ n, ...v });
    if (out.length >= COLLECT_LIMITS.slides) break;
  }
  return out.sort((a, b) => a.n - b.n);
}
/* gespeichert (files.collect_slides = {v:1, pdf, hand}) tolerant gelesen: pdf = aus der PDF erkannt, hand = von der Lehrkraft festgelegt (gilt vor pdf; [] = bewusst keine) */
export function collectSlidesData(raw, pages) {
  let o = null;
  try { o = typeof raw === "string" ? JSON.parse(raw) : raw; } catch {}
  if (!o || typeof o !== "object") o = {};
  const pdf = cleanCollectSlides(o.pdf, pages), hand = Array.isArray(o.hand) ? cleanCollectSlides(o.hand, pages) : null;
  return { pdf: pdf.length ? pdf : null, hand };
}
export const collectSlidesStore = (o) => (o.pdf || o.hand ? JSON.stringify({ v: 1, pdf: o.pdf || null, hand: o.hand || null }) : null);
/* geltende Sammelfolien (p.collects = {pdf, hand} aus fileOut bzw. …/slides) */
export const collectSlidesOf = (p) => (p && p.collects ? (Array.isArray(p.collects.hand) ? p.collects.hand : p.collects.pdf || []) : []);
export const collectSlideAt = (list, n) => (Array.isArray(list) ? list.find((x) => x.n === n) || null : null);
/* eine Folie ist entweder Umfrage- oder Sammelfolie: steht beides auf derselben Folie, gilt die Umfrage (polls = geltende Umfragefolien) */
export const withoutPollSlides = (list, polls) => (Array.isArray(list) ? list.filter((x) => !(Array.isArray(polls) && polls.some((p) => p && p.n === x.n))) : []);

/* ---------- Einträge ---------- */
// Satzzeichen, Anführungszeichen und Klammern am Rand eines Begriffs zählen nicht („Demokratie!“ = „demokratie“)
const EDGE_RE = /^[\s.,;:!?¿¡"'„“”‚‘’«»‹›()[\]{}<>*#_~=+\-–—/\\|…·•]+|[\s.,;:!?¿¡"'„“”‚‘’«»‹›()[\]{}<>*#_~=+\-–—/\\|…·•]+$/g;
const CTRL_RE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;
/* ein Begriff der Wortwolke → {t} | {error: "empty" | "too_long"} (einzeilig, Leerraum zusammengefasst, Satzzeichen am Rand entfernt) */
export function cleanTerm(raw) {
  const t = str(raw).normalize("NFC").replace(CTRL_RE, " ").replace(/\s+/g, " ").replace(EDGE_RE, "").replace(/\s+/g, " ").trim();
  if (!t) return { error: "empty" };
  if ([...t].length > COLLECT_LIMITS.term) return { error: "too_long" };
  return { t };
}
/* Schlüssel, unter dem gleiche Begriffe zusammen zählen (ohne Groß-/Kleinschreibung) */
export const termKey = (t) => str(t).toLocaleLowerCase("de-DE");
/* ein Kurztext des Textbündels → {t} | {error} (Zeilenumbrüche erlaubt – höchstens 6 Zeilen, Leerzeilen zusammengefasst) */
export function cleanShortText(raw) {
  const lines = str(raw).normalize("NFC").replace(/\r\n?/g, "\n").replace(CTRL_RE, " ").split("\n").map((l) => l.replace(/\s+/g, " ").trim());
  const kept = [];
  for (const l of lines) { if (l || (kept.length && kept[kept.length - 1])) kept.push(l); }
  while (kept.length && !kept[kept.length - 1]) kept.pop();
  const t = kept.join("\n");
  if (!t) return { error: "empty" };
  if ([...t].length > COLLECT_LIMITS.text || kept.length > COLLECT_LIMITS.textLines) return { error: "too_long" };
  return { t };
}
export const cleanEntryText = (kind, raw) => (kind === "cloud" ? cleanTerm(raw) : cleanShortText(raw));

/* ---------- Sammlung im Durable Object (worker/live.js) ----------
   Kennung: Präsentation (Datei) und Folie – wie bei der Umfrage; eine neu hochgeladene Präsentation beginnt neu. Eintrag im Objekt:
   {k, n, kind, q, max, lid, openedAt, endedAt (0 = offen), locked, saved (Ergebnis in D1 aktuell), total (angenommene Einträge), items, seq}
   items: Wortwolke [{key, t (häufigste Schreibweise), c, forms: {Schreibweise: Zahl}, hidden}], Textbündel [{id, t, hidden}].
   Die Zahl der Einträge je Gerät steht getrennt daneben (Speicher „cv:<Kennung>“ = {Prüfwert: Zahl}) – nie bei den Einträgen. */
export const collectKey = (fileId, n) => String(fileId) + ":" + n;
export const COLLECT_KEY_RE = /^[a-f0-9]{16}:\d{1,3}$/;
export const collectFileOf = (k) => String(k).split(":")[0];
export const ITEM_ID_RE = /^[a-f0-9]{8}$/;
export const newCollect = (k, spec, lid, now) => ({ k, n: spec.n, kind: spec.kind, q: spec.q, max: spec.max, lid: lid || null, openedAt: now, endedAt: 0, locked: false, saved: false, total: 0, items: [], seq: 0 });
export const collectOpen = (e) => !!e && !(e.endedAt > 0) && !e.locked;
export const collectEnded = (e) => !!e && e.endedAt > 0;
const cleanForms = (f) => {
  const out = {};
  if (f && typeof f === "object") for (const [k, v] of Object.entries(f).slice(0, 6)) { const t = cleanTerm(k); if (t.t && Number.isInteger(v) && v > 0) out[t.t] = v; }
  return out;
};
/* gespeicherten Eintrag tolerant lesen (ältere bzw. beschädigte Stände) → Eintrag oder null */
export function cleanCollectEntry(e) {
  if (!e || typeof e !== "object" || !COLLECT_KEY_RE.test(str(e.k))) return null;
  const spec = cleanCollectSpec(e);
  if (!spec) return null;
  const items = [];
  if (Array.isArray(e.items)) {
    const seen = new Set();
    for (const x of e.items.slice(0, spec.kind === "cloud" ? COLLECT_LIMITS.cloudTerms : COLLECT_LIMITS.texts)) {
      if (!x || typeof x !== "object") continue;
      if (spec.kind === "cloud") {
        const t = cleanTerm(x.t);
        if (!t.t || !Number.isInteger(x.c) || x.c < 1) continue;
        const key = termKey(t.t);
        if (seen.has(key)) continue;
        seen.add(key); items.push({ key, t: t.t, c: x.c, forms: cleanForms(x.forms), hidden: x.hidden === true });
      } else {
        const t = cleanShortText(x.t);
        if (!t.t || !ITEM_ID_RE.test(str(x.id)) || seen.has(x.id)) continue;
        seen.add(x.id); items.push({ id: x.id, t: t.t, hidden: x.hidden === true });
      }
    }
  }
  const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  return { k: e.k, n: Number.isInteger(e.n) ? e.n : Number(e.k.split(":")[1]) || 0, ...spec, lid: typeof e.lid === "string" ? e.lid : null, openedAt: num(e.openedAt), endedAt: num(e.endedAt),
    locked: e.locked === true, saved: e.saved === true, total: Number.isInteger(e.total) && e.total >= 0 ? e.total : items.length, items, seq: Number.isInteger(e.seq) && e.seq >= 0 ? e.seq : 0,
    // Paket 4.H7: letzte Eingabe und Zahl der Geräte, deren Prüfwerte schon gelöscht sind
    ...(e.lastAt > 0 ? { lastAt: e.lastAt } : null), ...(Number.isInteger(e.devices) && e.devices > 0 ? { devices: e.devices } : null) };
}
/* Einen Eintrag eines Geräts prüfen und aufnehmen (verändert e und devices = {Prüfwert: Zahl}). id = neue Kennung eines Kurztexts (8 Hex).
   → {ok: true, used, item: {t} (wie aufgenommen)} | {error: "closed" | "locked" | "full" | "many" | "empty" | "too_long"} */
export function collectAdd(e, devices, voter, raw, id) {
  if (e.endedAt > 0) return { error: "closed" };
  if (e.locked) return { error: "locked" };
  const used = Number.isInteger(devices[voter]) ? devices[voter] : 0;
  if (used >= e.max) return { error: "full" };
  if (!used && Object.keys(devices).length >= COLLECT_LIMITS.devices) return { error: "many" };
  const c = cleanEntryText(e.kind, raw);
  if (c.error) return { error: c.error };
  if (e.kind === "cloud") {
    if (e.total >= COLLECT_LIMITS.cloudSubmissions) return { error: "many" };
    const key = termKey(c.t), it = e.items.find((x) => x.key === key);
    if (!it) {
      if (e.items.length >= COLLECT_LIMITS.cloudTerms) return { error: "many" };
      e.items.push({ key, t: c.t, c: 1, forms: { [c.t]: 1 }, hidden: false });
    } else {
      it.c += 1;
      if (it.forms[c.t] || Object.keys(it.forms).length < 6) it.forms[c.t] = (it.forms[c.t] || 0) + 1;
      // angezeigt wird die häufigste Schreibweise (bei Gleichstand die bisherige)
      const best = Object.entries(it.forms).reduce((a, b) => (b[1] > a[1] ? b : a), [it.t, it.forms[it.t] || 0]);
      it.t = best[0];
    }
  } else {
    if (e.items.length >= COLLECT_LIMITS.texts) return { error: "many" };
    if (!ITEM_ID_RE.test(str(id)) || e.items.some((x) => x.id === id)) return { error: "many" };
    e.items.push({ id, t: c.t, hidden: false });
  }
  devices[voter] = used + 1;
  e.total += 1; e.seq += 1;
  return { ok: true, used: used + 1, item: { t: c.t } };
}
/* beenden (die nächste Folie wird gezeigt, „Präsentation für alle beenden“, Präsentationsfenster lange zu) → true = geändert */
export function collectEnd(e, now) { if (!e || e.endedAt > 0) return false; e.endedAt = now; e.saved = false; e.seq += 1; return true; }
/* „Wieder öffnen“ (Lehrkraft, auf der Folie): weiter sammeln – die schon geschickten Einträge bleiben, jedes Gerät behält seine Zahl */
export function collectReopen(e) { if (!e || !(e.endedAt > 0)) return false; e.endedAt = 0; e.locked = false; e.seq += 1; return true; }
/* „Eingabe sperren“ bzw. wieder erlauben (nur solange gesammelt wird) */
export function collectLock(e, on) { if (!e || e.endedAt > 0 || typeof on !== "boolean" || e.locked === on) return false; e.locked = on; e.seq += 1; return true; }
/* einen Eintrag aus- bzw. wieder einblenden (Wortwolke: Schlüssel des Begriffs, Textbündel: Kennung des Texts). Ist die Sammlung beendet, muss ihr Ergebnis neu
   in D1 (saved = false). → true = geändert */
export function collectHide(e, item, on) {
  if (!e || typeof on !== "boolean") return false;
  const it = e.items.find((x) => (e.kind === "cloud" ? x.key === item : x.id === item));
  if (!it || it.hidden === on) return false;
  it.hidden = on; e.seq += 1;
  if (e.endedAt > 0) e.saved = false;
  return true;
}
/* sichtbare Einträge (nicht ausgeblendet): Wortwolke [{t, c}] nach Häufigkeit (dann alphabetisch), Textbündel [{id, t}] in der Reihenfolge des Eingangs */
export function visibleItems(e, cap = Infinity) {
  if (!e) return [];
  const xs = e.items.filter((x) => !x.hidden);
  if (e.kind === "cloud") return xs.map((x) => ({ t: x.t, c: x.c })).sort((a, b) => b.c - a.c || a.t.localeCompare(b.t, "de")).slice(0, cap);
  return xs.map((x) => ({ id: x.id, t: x.t })).slice(-cap);
}
const visibleCount = (e) => (e ? e.items.filter((x) => !x.hidden).reduce((a, x) => a + (e.kind === "cloud" ? x.c : 1), 0) : 0);

/* Was eine Rolle über die Sammlung der aktuellen Folie bekommt (spec = {k, n, kind, q, max} der Folie, e = Eintrag oder null, shown = „am Beamer zeigen“):
   Schüler:innen keine Einträge – nur Frage, Höchstzahl und offen/gesperrt/beendet; Beamer dazu die Zahl der Einträge und nur bei shown die sichtbaren Einträge;
   Lehrkraft alles samt ausgeblendeten Einträgen (zum Prüfen) und der Zahl der Geräte. r = Zeitpunkt, zu dem die Lehrkraft die Sammlung zuletzt gelöscht hat
   („Ergebnis löschen“; 0 = nie): Die Seite der Schüler:innen merkt sich ihre Einträge je Sammlung und r – danach beginnt jedes Gerät neu.
   forAll (Nachtrag 68, Änderung 1) = „Einträge für alle sichtbar machen“: dann bekommen auch die Schüler:innen die sichtbaren Einträge und ihre Zahl (wie der Beamer –
   nie ausgeblendete, nie von welchem Gerät) – alle Rollen tragen forAll: true; ohne bleibt jede Nachricht genau wie bisher. */
const beamerItems = (e) => visibleItems(e, e && e.kind === "cloud" ? COLLECT_LIMITS.beamerTerms : COLLECT_LIMITS.beamerTexts);
export function collectMessage(role, spec, e, shown, r = 0, devices = 0, forAll = false) {
  const src = e || spec, all = !!forAll;
  const out = { k: spec.k, n: spec.n, kind: src.kind, q: src.q, max: src.max, open: e ? collectOpen(e) : true, locked: !!e && e.locked && !(e.endedAt > 0), ended: collectEnded(e), ...(r > 0 ? { r } : {}) };
  if (role === "student") return all ? { ...out, forAll: true, total: visibleCount(e), items: beamerItems(e) } : out;
  out.total = visibleCount(e); out.shown = !!shown || all;
  if (all) out.forAll = true;
  if (role === "beamer") {
    if (out.shown) out.items = beamerItems(e);
    return out;
  }
  out.all = e ? e.total : 0; out.devices = devices;
  out.items = e ? e.items.map((x) => (e.kind === "cloud" ? { key: x.key, t: x.t, c: x.c, hidden: !!x.hidden } : { id: x.id, t: x.t, hidden: !!x.hidden })) : [];
  return out;
}
/* fremde Nachricht (Browser) → geprüfter Stand oder null */
export function cleanCollectState(m) {
  if (!m || typeof m !== "object" || !COLLECT_KEY_RE.test(str(m.k))) return null;
  const spec = cleanCollectSpec(m);
  if (!spec) return null;
  const out = { k: m.k, n: Number.isInteger(m.n) ? m.n : 0, ...spec, open: m.open === true, locked: m.locked === true, ended: m.ended === true, r: Number.isFinite(m.r) && m.r > 0 ? m.r : 0 };
  if (Number.isInteger(m.total) && m.total >= 0) out.total = m.total;
  if (Number.isInteger(m.all) && m.all >= 0) out.all = m.all;
  if (Number.isInteger(m.devices) && m.devices >= 0) out.devices = m.devices;
  if (m.shown !== undefined) out.shown = m.shown === true;
  if (m.forAll === true) out.forAll = true;
  if (Array.isArray(m.items)) {
    const xs = [];
    for (const x of m.items.slice(0, spec.kind === "cloud" ? COLLECT_LIMITS.cloudTerms : COLLECT_LIMITS.texts)) {
      if (!x || typeof x !== "object") continue;
      const t = spec.kind === "cloud" ? cleanTerm(x.t) : cleanShortText(x.t);
      if (!t.t) continue;
      const y = { t: t.t };
      if (spec.kind === "cloud") { if (!Number.isInteger(x.c) || x.c < 1) continue; y.c = x.c; if (typeof x.key === "string") y.key = x.key.slice(0, 200); }
      else if (typeof x.id === "string" && ITEM_ID_RE.test(x.id)) y.id = x.id;
      if (x.hidden !== undefined) y.hidden = x.hidden === true;
      xs.push(y);
    }
    out.items = xs;
  }
  return out;
}

/* ---------- Wortwolke zeichnen ----------
   Schriftgröße je Begriff: gleich häufige gleich groß, häufigere größer – nach dem Rang der Häufigkeit (die verschiedenen Zahlen aufsteigend gleichmäßig
   zwischen min und max verteilt; nur eine Häufigkeit → die Mitte). → [{t, c, size}] (size zwischen min und max, auf zwei Stellen) */
export function cloudSizes(items, { min = 1, max = 3.2 } = {}) {
  const xs = (Array.isArray(items) ? items : []).filter((x) => x && typeof x.t === "string" && Number.isInteger(x.c) && x.c > 0);
  const levels = [...new Set(xs.map((x) => x.c))].sort((a, b) => a - b);
  const size = (c) => {
    if (levels.length <= 1) return Math.round(((min + max) / 2) * 100) / 100;
    return Math.round((min + ((max - min) * levels.indexOf(c)) / (levels.length - 1)) * 100) / 100;
  };
  return xs.map((x) => ({ t: x.t, c: x.c, size: size(x.c) }));
}
/* Reihenfolge der Wolke: die größten in der Mitte, die kleineren abwechselnd links und rechts davon (fest – dieselben Einträge stehen immer gleich).
   items wie cloudSizes → dieselben Einträge umsortiert */
export function cloudOrder(items) {
  const xs = (Array.isArray(items) ? items : []).slice().sort((a, b) => b.c - a.c || a.t.localeCompare(b.t, "de"));
  const left = [], right = [];
  xs.forEach((x, i) => (i % 2 ? left : right).push(x));
  return [...left.reverse(), ...right];
}

/* ---------- Ergebnis (D1, lessons.collects = {v:1, list}) ---------- */
/* ein beendetes Ergebnis, wie es in D1 steht: {k, n, kind, q, max, total, at, items} – mit ausgeblendeten Einträgen (die Lehrkraft kann sie wieder einblenden) */
// Texte nach ihrer Zufallskennung geordnet (Paket 4.H7): die Reihenfolge des Eingangs verriete, wer zuerst geschrieben hat
export const sortTexts = (e) => (e.kind === "cloud" ? e.items : [...e.items].sort((a, b) => (a.id < b.id ? -1 : 1)));
export const collectResultOf = (e, now) => ({ k: e.k, n: e.n, kind: e.kind, q: e.q, max: e.max, total: e.total, at: e.endedAt || now,
  items: sortTexts(e).map((x) => (e.kind === "cloud" ? { key: x.key, t: x.t, c: x.c, ...(x.hidden ? { hidden: true } : {}) } : { id: x.id, t: x.t, ...(x.hidden ? { hidden: true } : {}) })) });
export function collectResultsData(raw) {
  let o = null;
  try { o = typeof raw === "string" ? JSON.parse(raw) : raw; } catch {}
  const list = o && typeof o === "object" && Array.isArray(o.list) ? o.list : [];
  const out = [], seen = new Set();
  for (const x of list.slice(0, 200)) {
    const e = cleanCollectEntry(x);
    if (!e || seen.has(e.k)) continue;
    seen.add(e.k);
    out.push({ k: e.k, n: e.n, kind: e.kind, q: e.q, max: e.max, total: e.total, at: Number.isFinite(x.at) && x.at > 0 ? x.at : 0,
      items: e.items.map((y) => (e.kind === "cloud" ? { key: y.key, t: y.t, c: y.c, ...(y.hidden ? { hidden: true } : {}) } : { id: y.id, t: y.t, ...(y.hidden ? { hidden: true } : {}) })) });
  }
  return out;
}
/* Ergebnis eintragen bzw. ersetzen (dieselbe Kennung); die ältesten fallen bei mehr als COLLECT_LIMITS.results weg. → JSON-Text für lessons.collects */
export function collectResultsPut(raw, result) {
  const list = collectResultsData(raw).filter((x) => x.k !== result.k);
  list.push(result);
  list.sort((a, b) => a.at - b.at || a.n - b.n);
  return JSON.stringify({ v: 1, list: list.slice(-COLLECT_LIMITS.results) });
}
/* Ergebnisse entfernen: eine Kennung bzw. alle einer Präsentation (fileId). → JSON-Text oder null (keine mehr) */
export function collectResultsDrop(raw, { k = null, fileId = null } = {}) {
  const list = collectResultsData(raw).filter((x) => !(k !== null && x.k === k) && !(fileId !== null && collectFileOf(x.k) === fileId));
  return list.length ? JSON.stringify({ v: 1, list }) : null;
}
/* für die Schüler:innen: ohne Kennung der Datei und ohne ausgeblendete Einträge – nur Art, Frage und Einträge; sortiert nach dem Ende der Sammlung.
   Wortwolke items [{t, c}], Textbündel items [{t}]; eine Sammlung ohne sichtbaren Eintrag entfällt */
export const collectResultsForStudents = (raw) => collectResultsData(raw)
  .map((x) => ({ id: x.n + "-" + x.at, kind: x.kind, q: x.q, items: x.kind === "cloud" ? x.items.filter((y) => !y.hidden).map((y) => ({ t: y.t, c: y.c })).sort((a, b) => b.c - a.c || a.t.localeCompare(b.t, "de"))
    : x.items.filter((y) => !y.hidden).map((y) => ({ t: y.t })) }))
  .filter((x) => x.items.length);

/* ---------- Texte ---------- */
export const collectCountText = (kind, n) => unitText(kind, n);
export const COLLECT_STUDENT = {
  cloud: {
    title: "Wortwolke",
    label: "Dein Begriff",
    hint: (max) => "Schicke deine Begriffe einzeln – höchstens " + unitText("cloud", max) + " von diesem Gerät. Die Wortwolke ist anonym: Gespeichert wird nur, welche Begriffe genannt wurden und wie oft – nicht, wer sie geschickt hat. " + NO_PERSONAL_DATA,
    go: "Begriff senden",
    left: (n) => (n === 1 ? "Du kannst noch 1 Begriff schicken." : "Du kannst noch " + n + " Begriffe schicken."),
    done: "Danke – du hast alle deine Begriffe geschickt.",
    mine: "Deine Begriffe",
    badge: "Wortwolke – schicke deine Begriffe unter der Präsentation",
  },
  texts: {
    title: "Textbündel",
    label: "Dein Text",
    hint: (max) => "Schreibe einen kurzen Text (höchstens " + COLLECT_LIMITS.text + " Zeichen) – höchstens " + unitText("texts", max) + " von diesem Gerät. Das Textbündel ist anonym: Gespeichert wird nur der Text – nicht, wer ihn geschickt hat. " + NO_PERSONAL_DATA,
    go: "Text senden",
    left: (n) => (n === 1 ? "Du kannst noch 1 Text schicken." : "Du kannst noch " + n + " Texte schicken."),
    done: "Danke – dein Text ist angekommen.",
    mine: "Deine Texte",
    badge: "Textbündel – schreibe deinen Text unter der Präsentation",
  },
  // Nachtrag 68, Änderung 1: die Lehrkraft zeigt die Einträge aller
  allH: { cloud: "Alle Begriffe", texts: "Alle Texte" },
  allNote: "Deine Lehrkraft zeigt jetzt allen, was geschickt wurde – neue Einträge kommen live dazu. Wer was geschickt hat, sieht niemand.",
  allSay: { cloud: "Deine Lehrkraft zeigt jetzt allen die Begriffe – sie stehen unter „Alle Begriffe“.", texts: "Deine Lehrkraft zeigt jetzt allen die Texte – sie stehen unter „Alle Texte“." },
  locked: "Deine Lehrkraft hat die Eingabe gerade gesperrt.",
  ended: (kind) => (kind === "cloud" ? "Die Wortwolke ist beendet. Sie steht ganz unten in deiner Sitzung unter „" + CLOUD_TITLE + "“." : "Das Textbündel ist beendet. Die Texte stehen ganz unten in deiner Sitzung unter „" + TEXTS_TITLE + "“."),
  same: "Diesen Begriff hast du schon geschickt.",
};
/* Nachtrag 68, Änderung 1 – Präsentationsansicht der Lehrkraft: die Einträge für alle sichtbar (am Beamer und auf den Geräten der Schüler:innen) bzw. dort wieder
   verbergen (am Beamer bleiben sie, bis „Am Beamer ausblenden“); sep = das Beamerbild läuft getrennt */
export const COLLECT_ALL_ON = "Einträge für alle sichtbar machen", COLLECT_ALL_OFF = "Einträge auf den Schülergeräten verbergen";
export const collectAllText = (sep) => "Die Einträge sind jetzt für alle sichtbar – " + (sep ? "am Beamer" : "auf diesem Bildschirm") +
  " und auf den Geräten der Schüler:innen; neue kommen live dazu, ausgeblendete erscheinen nirgends.";
export const COLLECT_ERRORS = {
  not_open: "Gerade wird nichts gesammelt – schicken kannst du nur, solange deine Lehrkraft die Folie dazu zeigt.",
  closed: "Die Sammlung ist schon beendet.",
  locked: "Deine Lehrkraft hat die Eingabe gerade gesperrt.",
  full: "Von diesem Gerät sind schon alle erlaubten Einträge angekommen.",
  many: "Für diese Folie sind schon sehr viele Einträge angekommen – mehr nimmt Unterricks nicht an.",
  empty: "Bitte schreibe zuerst etwas.",
  too_long: "Das ist zu lang.",
};
export const collectErrorText = (code, kind) => (code === "too_long" ? (kind === "cloud" ? "Ein Begriff darf höchstens " + COLLECT_LIMITS.term + " Zeichen lang sein." : "Ein Text darf höchstens " + COLLECT_LIMITS.text + " Zeichen (und " + COLLECT_LIMITS.textLines + " Zeilen) lang sein.") : COLLECT_ERRORS[code] || COLLECT_ERRORS.not_open);

/* ---------- Präsentations-Prompt (claudePresentationPrompt, ctx.collectSection) ----------
   Nur für Klassen mit iPads (nicht Jg. 5/6). Die Lehrkraft legt Wortwolke bzw. Textbündel fest (im Stundenverlauf oder im Chat) – Claude erfindet keine. */
export function collectPromptSection({ analog = false } = {}) {
  if (analog) return "";
  const ex1 = { kind: "cloud", q: "Was fällt dir zum Begriff Demokratie ein?", max: 3 }, ex2 = { kind: "texts", q: "Was nimmst du aus der heutigen Stunde mit?", max: 1 };
  return [
    "## Wortwolken- und Textbündelfolien",
    "Unterricks kann an der Stelle einer Folie eine Wortwolke oder ein Textbündel sammeln: Die Schüler:innen sehen die Fragestellung auf ihren Geräten und schicken dazu einzeln Begriffe (Wortwolke) bzw. kurze Texte " +
      "mit höchstens " + COLLECT_LIMITS.text + " Zeichen (Textbündel) – je Gerät höchstens so viele, wie ich festgelegt habe. Ich entscheide live, ab wann die Einträge über der Folie am Beamer zu sehen sind, " +
      "sperre bei Bedarf die Eingabe und blende einzelne Einträge aus. Mit der nächsten Folie endet die Sammlung; danach sehen die Schüler:innen sie in Unterricks unter „" + CLOUD_TITLE + "“ bzw. „" + TEXTS_TITLE + "“.",
    "Eine solche Folie legst du nur an, wenn ich sie festlege – im verbindlichen Stundenverlauf unten (z. B. „Wortwolke: …“ oder „Textbündel: …“) oder hier im Chat. Erfinde keine eigene. " +
      "Steht dort nicht, wie viele Begriffe bzw. Texte jede:r Schüler:in höchstens schicken darf (" + COLLECT_LIMITS.maxMin + " bis " + COLLECT_LIMITS.maxMax + "), frage mich danach, bevor du die Folie baust.",
    "So ist die Folie aufgebaut – nur so erkennt Unterricks sie:",
    "- oben groß die Fragestellung, genau so, wie ich sie festgelegt habe;",
    "- eine kurze Aufforderung an die Schüler:innen, z. B. „Schicke in Unterricks bis zu 3 Begriffe – unter der Präsentation.“ bzw. „Schreibe in Unterricks einen kurzen Text – unter der Präsentation.“; " +
      "sonst nichts weiter (kein QR-Code, kein Sitzungscode, keine Beispielbegriffe und keine Lösung) – die Mitte der Folie bleibt frei: Dort zeigt Unterricks die Einträge;",
    "- genau eine unsichtbare Zeile als echter Text in einer einzigen Zeile (wie die Zeile „Unterricks-Phase: …“: am besten Textdarstellungsmodus 3, sonst höchstens 2 pt in der Farbe des Hintergrunds, nie über anderem Inhalt) " +
      "mit der Fragestellung und der Höchstzahl je Schüler:in, durch einen senkrechten Strich getrennt, z. B.: " + collectMarkLine(ex1) + " bzw. " + collectMarkLine(ex2),
    "- Fragestellung höchstens " + COLLECT_LIMITS.question + " Zeichen, ohne senkrechten Strich; eine Folie ist entweder Umfrage-, Wortwolken- oder Textbündelfolie.",
    "Die Folie ist eine gewöhnliche Folie (keine Unterricks-Codefolie) und bekommt wie jede Folie die Zeile mit ihrer Phase und Notizen für die Lehrkraft – die Anweisung dort nennt, wann ich die Einträge zeige " +
      "und dass die Sammlung mit der nächsten Folie endet (z. B. „Lehrkraft: Lässt Begriffe sammeln, zeigt die Wortwolke nach etwa 2 Minuten und bespricht die größten Begriffe.“).",
  ].join("\n");
}
/* Vorgabe für die Planung der Stunde (claudeLessonPrompt, „Feste Vorgaben“) – Antwort auf den Wunsch der Lehrkraft: beim Planen nach der Höchstzahl fragen */
export function collectPlanningRule({ analog = false } = {}) {
  if (analog) return null;
  return "- Unterricks kann in der Live-Präsentation eine Wortwolke (die Schüler:innen schicken einzeln Begriffe zu einer Fragestellung) oder ein Textbündel (kurze Texte mit höchstens " + COLLECT_LIMITS.text +
    " Zeichen) sammeln. Schlägst du eine davon vor oder wünsche ich sie, frage mich, wie viele Begriffe bzw. Texte jede:r Schüler:in höchstens abschicken darf (" + COLLECT_LIMITS.maxMin + " bis " + COLLECT_LIMITS.maxMax +
    "), und halte Fragestellung und Höchstzahl im Schulportal-Eintrag fest, z. B. „- Wortwolke: ~~Was fällt dir zum Begriff Demokratie ein?~~ (höchstens 3 Begriffe je Schüler:in)“ – darauf baut der Präsentations-Prompt auf.";
}
