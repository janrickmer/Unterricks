// stepperlib.js – „Unterricht starten“ (Nachtrag 61, Wunsch der Lehrkraft vom 30.11.2026): In der Grundschule geht die Lehrkraft im Unterricht am Smartphone
// Schritt für Schritt durch die Stunde (public/stepper.js). Reine Helfer ohne DOM und Netz: die Schritte – der „Ablauf Schritt für Schritt“ von Claude
// (lessons.gs_steps, public/gssteps.js) bzw. automatisch aus den Zeilen des Verlaufsplans –, die Zeile für den Zwischenstopp („Unterricht hier beenden“), die
// Stelle auf dem Gerät (localStorage über store aus ui.js) und die Texte der kompakten Ansicht.
import { parsePlanMarkup, portalPhases, isStopLine } from "./shared.js";
import { isNextLine, lineHasContent, phaseList } from "./teacherplan.js";
import { isConcName } from "./gsplanning.js";
import { gsStepsOf, gsStepsFits, gsStepAnchor, gsStepsRedesigned, gsPhaseBlocks } from "./gssteps.js";
import { store } from "./ui.js";

/* ---------- Texte ---------- */
export const STEPS_START_LABEL = "Unterricht starten";
export const STEPS_DIALOG_LABEL = "Unterricht – Schritt für Schritt";
export const STEPS_MIN_LABEL = "Präsentation minimieren und an dieser Stelle später wieder aufrufen";
export const STEPS_END_LABEL = "Unterricht hier beenden";
export const STEPS_RESTART_LABEL = "Von vorn beginnen";
export const STEPS_PRE_PHASE = "Vor der ersten Phase";
export const STEPS_AFTER_NEXT = "Für die nächste Stunde";
export const STEPS_NEXT_TEXT = "--> Nächste Stunde – ab hier ist für die nächste Stunde geplant.";
export const STEPS_AFTER_STOP = "nach dem Zwischenstopp";
export const STEPS_DONE_TEXT = "Geschafft – das war der letzte Schritt.";
export const STEPS_NO_PLAN = "Noch kein Verlaufsplan – erst danach gibt es Schritte.";
export const STEP_LEAD = { read: "Lehrkraft liest vor:", handout: "Austeilen:", material: "Material:" };
export const STEPS_TEXT_MAX = 6000;   // so viel Text eines Vorlesetexts liefert der Server (design.text) – bei so langem Text zusätzlich „Vorlesetext öffnen“

// „liest … vor“, „vorlesen“, „vorgelesen“, „trägt … vor“: eine Aufforderung an die Lehrkraft, einen Text vorzulesen
const READ_RE = /\bliest\b.*\bvor\b|vorles|vorgelesen|\btr[äa]gt\b.*\bvor\b/i;
// eine Aufforderung an die Lehrkraft: alle Läufe mit Inhalt (Text oder Verweis) unterstrichen (wie isTeacherLine in inclasslib.js)
const teacherLine = (ln) => { const rs = ln.runs.filter((r) => r.file !== undefined || r.text.trim()); return rs.length > 0 && rs.every((r) => r.u); };
const words = (runs) => runs.map((r) => (r.file !== undefined ? "" : r.text)).join("").replace(/\s+/g, " ").trim();
const splitLines = (text) => String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
const fileName = (f) => String((f && f.name) || "PDF").replace(/\.pdf$/i, "");
const isCards = (f) => !!f && f.cards != null;
// Klartext einer Zeile mit den Namen der Dateien an der Stelle ihrer Verweise
export const stepLinePlain = (runs, fileOf = () => null) =>
  runs.map((r) => (r.file !== undefined ? fileName(fileOf(r.file)) : r.text)).join("").replace(/\s+/g, " ").trim();
// FNV-1a (32 Bit) – Kennzeichen eines Stands der Schritte
function fnv(s) {
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; }
  return x.toString(16).padStart(8, "0");
}
// Überschrift einer Phase ohne Zusatz in Klammern: „2) Erzählung (15 Min., Sitzkreis)“ → „2) Erzählung“
export const phaseShort = (label) => String(label || "").replace(/\s*\([^()]*\)\s*$/, "").trim() || String(label || "");

/* ---------- Automatische Ableitung (ohne bzw. mit veraltetem Ablauf von Claude) ----------
 * Jede Inhaltszeile des Verlaufsplans ist ein Schritt; Überschriften mit Inhalt geben nur den Namen der Phase, eine Überschrift ohne Inhalt („**1) TOP 10**“) ist
 * ein eigener Schritt, „--> Nächste Stunde“ ebenso; Zwischenstopp- und Leerzeilen zählen nicht. Kennung „a:“ + Zahl der Zeilen davor ohne Zwischenstopp – sie
 * bleibt, wenn ein Zwischenstopp eingefügt, verschoben oder entfernt wird.
 * → [{id, src: "auto", kind: "do" | "read" | "handout" | "head" | "next", line, n, phase, afterStop, key, lk, runs, text, file, lead, cards, more}]
 *   key = Wortlaut des Schritts (hier die Zeile im Plan), lk = die Zeile im Plan, an der er steht (Wiederfinden der Stelle nach einer Planänderung)
 *   runs: Läufe der Zeile (mit den gelben Verweisen), text: Vorlesetext (read) bzw. „„Name“ austeilen“ (handout ohne weiteren Text), file: Vorlesetext bzw.
 *   Blatt, cards: Kennungen der Bildkartensätze (Leiste nummerierter Miniaturen; beim Vorlesen alle des Phasenblocks), more: „Vorlesetext öffnen“ zeigen */
export function deriveGsSteps(text, { fileOf = () => null } = {}) {
  const raw = splitLines(text), lines = parsePlanMarkup(text);
  const heads = new Map(portalPhases(text).map((x) => [x.line, x]));
  const stopIdx = lines.findIndex((ln) => ln.type === "stop");
  // Blöcke: von einer Überschrift bis zur nächsten bzw. bis „-->“ (block 0 = vor der ersten Phase, -k = nach dem k-ten „-->“)
  const blockOf = [], filled = new Set(), blockCards = new Map();
  let blk = 0, nexts = 0;
  lines.forEach((ln, i) => {
    if (heads.has(i)) blk = i + 1;
    else if (isNextLine(ln)) blk = -(++nexts);
    blockOf[i] = blk;
    if (heads.has(i) || isNextLine(ln) || !lineHasContent(ln)) return;
    if (blk > 0) filled.add(blk);
    for (const r of ln.runs) if (r.file !== undefined && isCards(fileOf(r.file))) {
      if (!blockCards.has(blk)) blockCards.set(blk, []);
      if (!blockCards.get(blk).includes(r.file)) blockCards.get(blk).push(r.file);
    }
  });
  const out = [];
  let ord = 0, phase = null, label = STEPS_PRE_PHASE;
  lines.forEach((ln, i) => {
    const k = ord;
    if (ln.type !== "stop") ord++;
    if (ln.type === "stop" || ln.type === "blank") return;
    const base = { id: "a:" + k, src: "auto", line: i, afterStop: stopIdx >= 0 && i > stopIdx, key: raw[i].trim(), lk: raw[i].trim(), runs: ln.runs, text: null, file: null, lead: null, cards: [], more: false };
    const h = heads.get(i);
    if (h) {
      phase = h.n; label = h.label;
      if (!filled.has(blockOf[i])) out.push({ ...base, kind: "head", n: phase, phase: label });
      return;
    }
    if (isNextLine(ln)) { phase = null; label = STEPS_AFTER_NEXT; out.push({ ...base, kind: "next", n: null, phase: label, runs: null, text: STEPS_NEXT_TEXT }); return; }
    if (!lineHasContent(ln)) return;
    const st = { ...base, kind: "do", n: phase, phase: label };
    const refs = [...new Set(ln.runs.filter((r) => r.file !== undefined).map((r) => r.file))].map((id) => ({ id, f: fileOf(id) })).filter((x) => x.f);
    const lineCards = refs.filter((x) => isCards(x.f)).map((x) => x.id);
    const reader = refs.find((x) => !isCards(x.f) && x.f.area === "teacher");
    const w = words(ln.runs);
    if (reader && teacherLine(ln) && READ_RE.test(w)) {
      // Vorlesen: der ganze Text der Gestaltung (design.text, höchstens 6000 Zeichen); ohne Text (hochgeladene PDF) die Miniatur der ersten Seite
      const t = String((reader.f.design && reader.f.design.text) || "").trim();
      out.push({ ...st, kind: "read", lead: STEP_LEAD.read, text: t || null, file: reader.id, more: !t || t.length >= STEPS_TEXT_MAX, cards: blockCards.get(blockOf[i]) || [] });
      return;
    }
    const sheet = refs.find((x) => !isCards(x.f) && (x.f.area === "student" || x.f.area === "print"));
    if (sheet) {
      const give = sheet.f.area === "student" || isConcName(sheet.f.name);
      // nur der Verweis (ohne eigenen Text): „„Arbeitsblatt Wasser“ austeilen“
      const bare = !w.replace(/[\s\-–—:,.;!?()]+/g, "");
      out.push({ ...st, kind: "handout", lead: give ? STEP_LEAD.handout : STEP_LEAD.material, file: sheet.id, text: bare ? "„" + fileName(sheet.f) + "“ austeilen" : null,
        runs: bare ? null : ln.runs, cards: lineCards });
      return;
    }
    out.push({ ...st, cards: lineCards });
  });
  return out;
}

/* ---------- Ablauf von Claude und automatische Schritte zusammen ----------
 * text = Verlaufsplan, stored = lesson.gsSteps ({steps, plan, at} | null), fileOf(id) → Datei
 * → {mode: "claude" | "auto" | "empty", why, steps, autoPhases}
 *   why (bei "auto"): "none" (kein Ablauf von Claude) | "changed" (Verlaufsplan danach geändert bzw. die Stellen passen nicht mehr) | "text" (Vorlesetext danach
 *   neu gestaltet) | "cards" (Bildkarten danach neu gestaltet); autoPhases (bei "claude"): Phasen mit Inhalt ohne Schritte von Claude – dort die automatischen */
export function gsStepsFor(text, stored, { fileOf = () => null } = {}) {
  const t = String(text == null ? "" : text);
  const auto = t.trim() ? deriveGsSteps(t, { fileOf }) : [];
  if (!auto.length) return { mode: "empty", why: null, steps: [], autoPhases: [] };
  const s = gsStepsOf(stored);
  if (!s || !s.steps.length) return { mode: "auto", why: "none", steps: auto, autoPhases: [] };
  const fit = gsStepsFits(s, t);
  if (!fit.fits) return { mode: "auto", why: fit.why === "none" ? "none" : "changed", steps: auto, autoPhases: [] };
  const re = redesigned(s, fileOf);
  if (re) return { mode: "auto", why: re, steps: auto, autoPhases: [] };
  const lines = parsePlanMarkup(t), raw = splitLines(t), stopIdx = lines.findIndex((ln) => ln.type === "stop");
  const heads = portalPhases(t), firstHead = new Map();
  for (const x of heads) if (!firstHead.has(x.n)) firstHead.set(x.n, x);
  const byN = new Map();
  s.steps.forEach((x, idx) => { if (!byN.has(x.n)) byN.set(x.n, []); byN.get(x.n).push({ x, idx }); });
  // Schritte von Claude in der Reihenfolge des Plans: an der ersten Phase mit dieser Nummer statt ihrer automatischen Schritte; first = erster Schritt der Phase
  // (endet die Stunde dort, kommt der Zwischenstopp vor die Überschrift – stepStopLine)
  const claudeOf = (n) => byN.get(n).map(({ x, idx }, j) => {
    const h = firstHead.get(n), at = gsStepAnchor(t, x.n, x.p || 0);
    const line = at !== null && at !== undefined ? at : h ? h.line : null;
    const f = x.file ? fileOf(x.file) : null;
    const lead = x.k === "read" ? STEP_LEAD.read : x.k === "handout" ? (f && f.area !== "student" && !isConcName(f.name) ? STEP_LEAD.material : STEP_LEAD.handout) : null;
    return { id: "c:" + idx, src: "claude", kind: x.k, line, n: x.n, p: x.p || 0, first: j === 0, phase: h ? h.label : "", afterStop: stopIdx >= 0 && line !== null && line > stopIdx,
      key: "c|" + x.n + "|" + (x.p || 0) + "|" + x.t, lk: line !== null ? (raw[line] || "").trim() : "", runs: null, text: x.t, file: x.file || null, card: x.card ? { f: x.card.f, i: x.card.i } : null, lead, cards: [], more: false };
  });
  const out = [], used = new Set();
  const headLineOf = (st) => { let best = null; for (const x of heads) if (x.line <= st.line) best = x; return best; };
  for (const st of auto) {
    const h = st.n !== null ? headLineOf(st) : null;
    const mine = h && firstHead.get(h.n) === h && byN.has(h.n);
    if (!mine) { out.push(st); continue; }
    if (used.has(h.n)) continue;
    used.add(h.n);
    out.push(...claudeOf(h.n));
  }
  const autoPhases = Array.isArray(fit.uncovered) ? fit.uncovered.filter((n) => !byN.has(n)) : [];
  return { mode: "claude", why: null, steps: out, autoPhases };
}
// wurden Vorlesetext bzw. Bildkarten nach dem Speichern des Ablaufs neu gestaltet (gsStepsRedesigned)? → "text" | "cards" | null
function redesigned(s, fileOf) {
  const ids = gsStepsRedesigned(s, (id) => { const f = fileOf(id); return f ? (f.design && f.design.htmlAt) || f.htmlAt || null : null; });
  if (!ids.length) return null;
  return ids.some((id) => !isCards(fileOf(id))) ? "text" : "cards";
}

/* ---------- Zwischenstopp („Unterricht hier beenden“) ----------
 * Zeile, vor die der Zwischenstopp kommt: automatischer Schritt → die Zeile mit derselben Zahl von Zeilen davor ohne Zwischenstopp; Schritt von Claude → seine
 * Stelle (gsStepAnchor), sonst die Überschrift seiner Phase; sonst null. Ist es der erste Schritt einer Phase (automatisch und Claude: die Zeile ist ihre erste
 * Inhaltszeile; Claude außerdem: sein erster Schritt dieser Phase), kommt der Zwischenstopp vor die Überschrift – von der Phase ist dann nichts geschafft, und die
 * nächste Sitzung beginnt mit ihrem Namen (Gegenprüfung; wie stopForShown, Regel der Lehrkraft vom 16.11.2026: „vor diese Phase“). */
export function stepStopLine(text, step) {
  if (!step) return null;
  if (step.src === "auto") {
    const k = Number(String(step.id).slice(2));
    let ord = 0, at = null;
    const ls = splitLines(text);
    for (let i = 0; i < ls.length; i++) {
      if (isStopLine(ls[i])) continue;
      if (ord === k) { at = i; break; }
      ord++;
    }
    if (at === null) return null;
    const b = gsPhaseBlocks(text).find((x) => x.lines[0] === at);
    return b ? b.head : at;
  }
  const b = gsPhaseBlocks(text).find((x) => x.n === step.n);
  if (!b) return null;
  const at = gsStepAnchor(text, step.n, step.p || 0);
  return step.first || at === null || at === undefined || at === b.lines[0] ? b.head : at;
}
/* Vermerk am Zwischenstopp (Nachtrag 61, Entscheidung der Lehrkraft vom 30.11.2026): endet die Stunde mitten in einer Geschichte – bei einem Vorlese-Schritt von
   Claude mit Bildkarte, der nicht der erste Vorlese-Schritt seiner Zeile ist –, sagt die Stopp-Zeile, wo es weitergeht: „weiter bei Bildkarte 4“. Beim ersten
   beginnt die Geschichte ohnehin von vorn, automatische Schritte (der Vorlesetext am Stück) bekommen keinen Vermerk. steps = aktuelle Schritte, k = Stelle → "" | Vermerk */
export const stepNoteCard = (i) => "weiter bei Bildkarte " + i;
export function stepStopNote(steps, k) {
  const st = steps[k];
  if (!st || st.src !== "claude" || st.kind !== "read" || !st.card || st.line === null) return "";
  const first = steps.findIndex((x) => x.src === "claude" && x.kind === "read" && x.line === st.line);
  return first >= 0 && first < k ? stepNoteCard(st.card.i) : "";
}
/* Rückfrage vor „Unterricht hier beenden“: plain = Klartext der Zeile des Zwischenstopps, phase = Name der Phase (null, wenn die Zeile selbst die Überschrift ist),
   first = erster Schritt, span = [von, bis] (1-basiert), wenn mehrere Schritte auf dieser Zeile liegen, note = Vermerk (stepStopNote) – mit ihm statt des Satzes
   zu span, wo es weitergeht */
export function stepEndText({ plain, phase, first, span, note }) {
  const p = String(plain || "").replace(/\s+/g, " ").trim(), short = p.length > 90 ? p.slice(0, 88).replace(/\s+\S*$/, "") + " …" : p;
  const where = "Der Zwischenstopp kommt im Verlaufsplan vor „" + short + "“" + (phase ? " in der Phase „" + phaseShort(phase) + "“" : "");
  if (note) {
    const m = /Bildkarte (\d+)/.exec(note);
    return where + " – mit dem Vermerk „" + note + "“" + (m ? ": In der nächsten Stunde geht es mit Bildkarte " + m[1] + " weiter." : ".") +
      " Dieser Schritt und alles danach gelten als nicht geschafft. Eltern sehen nur das Material bis dorthin.";
  }
  return where + ". Dieser Schritt und alles danach gelten als nicht geschafft – " +
    "in der nächsten Stunde geht es hier weiter. Eltern sehen nur das Material bis dorthin." +
    (first ? " Es wurde noch nichts geschafft – der ganze Verlaufsplan bleibt offen." : "") +
    (span && span[1] > span[0] ? " Die Zeile mit diesem Schritt umfasst die Schritte " + span[0] + " bis " + span[1] + " – sie gilt ganz als nicht geschafft." : "");
}
export const STEPS_END_ALL = "Alles geschafft – der Zwischenstopp wird entfernt.";
export const STEPS_PLAN_CHANGED = "Der Verlaufsplan wurde inzwischen geändert – bitte wählen Sie die Zeile.";

/* ---------- Texte der kompakten Ansicht ---------- */
const countText = (n) => (n === 1 ? "1 Schritt" : n + " Schritte");
const AUTO_TEXT = "automatisch aus dem Verlaufsplan (jede Zeile ein Schritt)";
/* Zeile unter „Unterricht starten“: r = gsStepsFor(…), pos = gemerkte Stelle ({i}, schon zum Stand passend – restoreStepIndex) oder null */
export function stepsInfo(r, pos = null) {
  if (!r || r.mode === "empty") return STEPS_NO_PLAN;
  const n = r.steps.length, c = countText(n);
  let s;
  if (r.mode === "claude") s = c + " – Ablauf von Claude." + (r.autoPhases && r.autoPhases.length ? " " + phaseList(r.autoPhases) + " " + AUTO_TEXT + " – dazu hat Claude nichts geschrieben." : "");
  else s = c + " – " + AUTO_TEXT + ({
    changed: " – der Ablauf von Claude passt nicht mehr zum geänderten Verlaufsplan.",
    text: " – der Ablauf von Claude passt nicht mehr zum geänderten Vorlesetext.",
    cards: " – der Ablauf von Claude passt nicht mehr zu den geänderten Bildkarten.",
  }[r.why] || ". Einen Ablauf mit dem Vorlesetext je Bildkarte schreibt Claude beim Planen.");
  if (pos && Number.isInteger(pos.i)) {
    if (pos.i >= n) return "Zuletzt am Ende des Ablaufs. " + s;
    if (pos.i > 0) { const st = r.steps[pos.i]; return "Weiter bei Schritt " + (pos.i + 1) + " von " + n + (st && st.phase ? " in „" + phaseShort(st.phase) + "“" : "") + ". " + s; }
  }
  return s;
}
/* Zähler über dem Schritt und Ansage der Live-Region (höchstens 120 Zeichen) */
export const stepCounter = (i, n) => (i >= n ? "Ende – alle " + countText(n) + " geschafft" : "Schritt " + (i + 1) + " von " + n);
export function stepMainText(st, fileOf = () => null) {
  if (!st) return "";
  if (st.text) return st.text;
  if (st.runs) return stepLinePlain(st.runs, fileOf);
  return st.file ? fileName(fileOf(st.file)) : "";
}
export function stepLiveText(steps, i, fileOf = () => null) {
  const n = steps.length;
  if (i >= n) return (stepCounter(i, n) + " · " + STEPS_DONE_TEXT).slice(0, 120);
  const st = steps[i], parts = [stepCounter(i, n)];
  // eine Überschrift ohne Inhalt nennt sich selbst (die Phase nicht doppelt)
  if (st.kind === "head") parts.push(stepMainText(st, fileOf));
  else {
    if (st.phase) parts.push(phaseShort(st.phase));
    parts.push((st.lead ? st.lead + " " : "") + stepMainText(st, fileOf).replace(/\s+/g, " "));
  }
  let s = parts.join(" · ");
  if (s.length > 120) s = s.slice(0, 118).replace(/\s+\S*$/, "") + " …";
  return s;
}

/* ---------- Stelle auf dem Gerät ----------
 * localStorage "u.ablauf.<Sitzung>" = {v:1, sig, id, key, lk, i, open, at}: sig = Kennzeichen der Schritte (Kennungen und Texte), id = Kennung des Schritts,
 * key = sein Wortlaut, lk = die Zeile im Plan, an der er steht, i = Stelle (steps.length = Ende), open = der Ablauf war offen (beim Öffnen der Ansicht wieder öffnen,
 * höchstens 3 Stunden), at = Zeitpunkt. Gilt 12 Stunden; beim Schreiben fallen gemerkte Stellen anderer Sitzungen weg, die älter als 2 Tage sind. */
export const STEP_POS_PREFIX = "u.ablauf.";
export const STEP_POS_TTL = 12 * 3600e3, STEP_OPEN_TTL = 3 * 3600e3, STEP_POS_KEEP = 2 * 86400e3;
export const stepsSig = (steps) => "s1:" + fnv((steps || []).map((s) => s.id + "\u0001" + s.key).join("\u0002"));
// store aus ui.js (Arbeitsspeicher, wenn localStorage fehlt) – dazu die Schlüssel, um alte Einträge aufzuräumen
export const stepPosStorage = {
  get: (k) => store.get(k), set: (k, v) => store.set(k, v), del: (k) => store.del(k),
  keys() { try { const s = globalThis.localStorage, out = []; for (let j = 0; j < s.length; j++) out.push(s.key(j)); return out; } catch { return []; } },
};
export function readStepPos(lessonId, now = Date.now(), storage = stepPosStorage) {
  let o = null;
  try { o = JSON.parse(storage.get(STEP_POS_PREFIX + lessonId) || "null"); } catch {}
  if (!o || typeof o !== "object" || o.v !== 1 || !Number.isInteger(o.i) || o.i < 0 || !Number.isFinite(o.at)) return null;
  if (now - o.at > STEP_POS_TTL || o.at > now + 60e3) return null;
  const str = (v) => (typeof v === "string" && v ? v.slice(0, 2000) : null);
  return { v: 1, sig: typeof o.sig === "string" ? o.sig : "", id: str(o.id), key: str(o.key), lk: str(o.lk), i: o.i, open: o.open === true && now - o.at <= STEP_OPEN_TTL, at: o.at };
}
/* Bezug auf die Stelle i in steps (zum Wiederfinden in anderen Schritten – restoreStepIndex) */
export const stepRef = (steps, i) => { const st = steps[i]; return { sig: stepsSig(steps), id: st ? st.id : null, key: st ? st.key || null : null, lk: st ? st.lk || null : null, i }; };
export function writeStepPos(lessonId, steps, i, open, now = Date.now(), storage = stepPosStorage) {
  try { storage.set(STEP_POS_PREFIX + lessonId, JSON.stringify({ v: 1, ...stepRef(steps, i), open: !!open, at: now })); } catch {}
  try {
    for (const k of storage.keys()) {
      if (!k || !k.startsWith(STEP_POS_PREFIX) || k === STEP_POS_PREFIX + lessonId) continue;
      let at = 0;
      try { at = Number(JSON.parse(storage.get(k) || "null").at) || 0; } catch {}
      if (now - at > STEP_POS_KEEP) storage.del(k);
    }
  } catch {}
}
export const dropStepPos = (lessonId, storage = stepPosStorage) => { try { storage.del(STEP_POS_PREFIX + lessonId); } catch {} };
/* gemerkte Stelle (bzw. stepRef) → Index in steps (0 … steps.length): gleiche Schritte → dieselbe Stelle; sonst der Schritt mit demselben Wortlaut (bei mehreren
   der nächste zur alten Stelle – eine Zeile darüber eingefügt oder gelöscht), sonst mit derselben Kennung (dieselbe Zeile, z. B. ein Tippfehler korrigiert), sonst
   ein Schritt an derselben Zeile des Plans (Ablauf von Claude ↔ automatisch), sonst begrenzt; ohne Schritt (Ende) wieder das Ende (Gegenprüfung) */
export function restoreStepIndex(pos, steps) {
  const n = steps.length;
  if (!pos) return 0;
  const clamp = Math.max(0, Math.min(n, pos.i));
  if (pos.sig === stepsSig(steps)) return clamp;
  const near = (hit) => { let best = -1; steps.forEach((s, k) => { if (hit(s) && (best < 0 || Math.abs(k - pos.i) < Math.abs(best - pos.i))) best = k; }); return best; };
  for (const k of [pos.key ? near((s) => s.key === pos.key) : -1, pos.id ? steps.findIndex((s) => s.id === pos.id) : -1, pos.lk ? near((s) => s.lk === pos.lk) : -1]) if (k >= 0) return k;
  return !pos.id && !pos.key ? n : clamp;   // ohne Schritt: die Stelle war das Ende
}
