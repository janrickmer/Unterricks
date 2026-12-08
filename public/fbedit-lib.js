// fbedit-lib.js – Ein veröffentlichtes Feibeitsblatt mit Claude ändern (Nachtrag 71, Wunsch der Lehrkraft vom 08.12.2026: „Unterricks soll mithilfe des Konnektors nun
// auch bestehende Feibeitsblätter bearbeiten können, so wie es eine Lehrkraft seit Neuestem auch kann.“ – Entscheidungen: Claude schlägt vor, die Lehrkraft prüft die
// Änderungen Aufgabe für Aufgabe und veröffentlicht sie mit einem Klick; Start auf der Seite des Blattes oder aus dem Planungschat; alles änderbar wie im Blatt-Editor
// (Weltkarte und Argumentationswippe nur verschieben oder entfernen); Abgaben erlaubt, mit Hinweis auf „Frühere Antworten“).
// Ablauf: Schnappschuss mit mode „edit“ (fbrevise-lib.js: Stand sv, feste Kennungen tid, Bilder, PDF-Dateien, Videos) → Claude liest ihn (get_feibeitsblatt_revision) und
// speichert die neue Fassung (save_feibeitsblatt_edit, geprüft in worker/fbedit.js) → hier: gespeicherte Form (cleanEditResult), Vergleich für die Lehrkraft (revEditDiff),
// Aufbau des Live-Bearbeitens im Browser der Lehrkraft (revEditUploads, revEditBody → PUT /api/teacher/sheets/:code des Feibeitsblatts, public/fbedit.js).
// Reine Funktionen für Browser und Worker (kein DOM, kein Netz).
import { FB_CHECK, FB_MEDIA, FB_BOX, KI_AUFTRAG_MAX, fbCheckPoints, fbModelSolution, fbSolutionPart, fbCleanLine, fbCleanBlock, fbRunsMarkup, formatCode } from "./shared.js";
import { REV, REV_TYPE_NAME, REV_TID_RE, REV_MEDIA_ID_RE, REV_YT_RE, REV_BOX_COLORS, revCheckType, revSolType, revCkMax, revTidsOf } from "./fbrevise-lib.js";
import { fbParagraphs, taskTextFmt, materialRuns, fbAnswerOut, FB_LIMITS } from "./fbclient.js";

export const EDIT = { summary: 2000, title: 200, resultBytes: 900000 };
const block = (v, n) => fbCleanBlock(typeof v === "string" ? v : "").slice(0, n).trim();
const line = (v, n) => fbCleanLine(typeof v === "string" ? v : "").slice(0, n).trim();
const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
const posInt = (v) => (Number.isSafeInteger(v) && v > 0 ? v : null);
export const editListOf = (ns) => (ns.length === 1 ? "Aufgabe " + ns[0] : "den Aufgaben " + ns.slice(0, -1).join(", ") + " und " + ns[ns.length - 1]);

/* ---------- Antwortarten im Entwurfsformat (wie normalizeFbDraft/fbAnswerIn): {type: "text"} | {type: "photo"} | {type: "table", columns, rows, cells?} | {type: "gap", mode, text, extra?} ---------- */
export function cleanEditAnswer(a) {
  if (!a || typeof a !== "object") return null;
  if (a.type === "text" || a.type === "photo") return { type: a.type };
  if (a.type === "table") {
    const columns = arr(a.columns, REV.columns).map((c) => line(c, REV.column)).filter(Boolean);
    if (!columns.length) return null;
    const rows = Math.min(REV.rows, posInt(a.rows) || 3);
    const cells = arr(a.cells, REV.rows).map((r) => Array.from({ length: columns.length }, (_, k) => line(Array.isArray(r) ? r[k] : "", REV.cell)));
    return { type: "table", columns, rows, ...(cells.some((r) => r.some(Boolean)) ? { cells } : {}) };
  }
  if (a.type === "gap" && (a.mode === "bank" || a.mode === "free")) {
    const extra = a.mode === "bank" ? arr(a.extra, 20).map((x) => line(x, 80)).filter(Boolean) : [];
    return { type: "gap", mode: a.mode, text: block(a.text, REV.gap), ...(extra.length ? { extra } : {}) };
  }
  return null;
}
// dieselbe Antwortart im Schnappschuss (Aufgabe t aus cleanRevisionData) – zum Vergleich mit Claudes Angabe
export function snapAnswer(t) {
  if (!t) return { type: "text" };
  if (t.type === "photo") return { type: "photo" };
  if (t.type === "table") return cleanEditAnswer({ type: "table", columns: t.columns, rows: t.rows, cells: t.cells }) || { type: "text" };
  if (t.type === "gap") return cleanEditAnswer({ type: "gap", mode: t.gapMode || "free", text: t.gap || "", extra: t.gapExtra }) || { type: "text" };
  if (t.type === "map" || t.type === "wippe") return { type: t.type };
  return { type: "text" };
}
export const sameAnswer = (a, b) => JSON.stringify(a || { type: "text" }) === JSON.stringify(b || { type: "text" });
export const answerName = (a) => (a && a.type === "table" ? "Tabelle" : a && a.type === "gap" ? "Lückentext" : a && a.type === "photo" ? "Foto oder Zeichnung" : a && REV_TYPE_NAME[a.type] ? REV_TYPE_NAME[a.type] : "Textfeld");

/* ---------- Gespeichertes Ergebnis (fb_revisions.result, kind „edit“) ----------
 * {kind: "edit", at, lesson, summary, title|null, tasks: [{from: tid|null, text, material, answer, images, files, videos, before, points, solution}], after, sachlage, terms}
 * null heißt bei jedem Feld „unverändert“ (bzw. bei points/solution: Claude hat nichts geschrieben). images: [{id, mode, alt}] (schon im Blatt; neue Anzeigeart bzw.
 * Beschreibung → neu hochgeladen) oder [{file, name, mode, alt}] (Datei der Sitzung); files: [{id, name}] bzw. [{file, name}]. Infokästen: [{title, text, color}] mit
 * **fett** und [Linktext](Adresse). Ein Feld, das dem Schnappschuss gleicht, gilt als unverändert (cleanEditResult setzt es auf null). */
const cleanBox = (b) => (b && typeof b === "object" ? { title: line(b.title, FB_BOX.title), text: block(b.text, REV.box), color: REV_BOX_COLORS.includes(b.color) ? b.color : "" } : null);
const cleanBoxes = (l) => (Array.isArray(l) ? l.slice(0, REV.boxes).map(cleanBox).filter((b) => b && (b.title || b.text)) : null);
const boxKey = (b) => JSON.stringify([b.title || "", b.text || "", b.color || ""]);
export const sameBoxes = (a, b) => JSON.stringify((a || []).map(boxKey)) === JSON.stringify((b || []).map(boxKey));
const cleanVideo = (v) => (v && typeof v === "object" && typeof v.id === "string" && REV_YT_RE.test(v.id)
  ? { id: v.id, ...(posInt(v.start) && v.start < 86400 ? { start: v.start } : {}), ...(line(v.title, REV.videoTitle) ? { title: line(v.title, REV.videoTitle) } : {}) } : null);
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isFileId = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{6,64}$/.test(s);

export function cleanEditResult(raw, d) {
  if (!raw || typeof raw !== "object" || raw.kind !== "edit" || !Array.isArray(raw.tasks) || !d || d.mode !== "edit") return null;
  const byTid = new Map(d.tasks.map((t) => [t.tid, t])), used = new Set();
  const tasks = raw.tasks.slice(0, REV.tasks).map((x) => {
    if (!x || typeof x !== "object") return null;
    const from = typeof x.from === "string" && REV_TID_RE.test(x.from) && byTid.has(x.from) && !used.has(x.from) ? x.from : null;
    if (from) used.add(from);
    const s = from ? byTid.get(from) : null, fixed = !!s && (s.type === "map" || s.type === "wippe");
    let text = typeof x.text === "string" ? block(x.text, REV.text) : null;
    if (fixed || (s && text === s.text) || text === "") text = null;
    if (!s && text == null) return null;   // neue Aufgabe ohne Aufgabenstellung: unbrauchbar
    let material = typeof x.material === "string" ? block(x.material, REV.material) : null;
    if (fixed || (s ? material === s.material : material === "")) material = null;
    let answer = fixed ? null : cleanEditAnswer(x.answer);
    if (answer && sameAnswer(answer, s ? snapAnswer(s) : { type: "text" })) answer = null;
    let images = !fixed && Array.isArray(x.images) ? x.images.slice(0, REV.images).map((m) => {
      if (!m || typeof m !== "object") return null;
      const mode = m.mode === "inline" ? "inline" : "thumb", alt = line(m.alt, REV.alt);
      if (typeof m.id === "string" && REV_MEDIA_ID_RE.test(m.id)) return { id: m.id, mode, alt };
      if (isFileId(m.file)) return { file: m.file, name: line(m.name, 200) || "Bild", mode, alt };
      return null;
    }).filter(Boolean) : null;
    if (images && sameJson(images, (s && s.images) || [])) images = null;
    let files = !fixed && Array.isArray(x.files) ? x.files.slice(0, REV.files).map((f) => {
      if (!f || typeof f !== "object") return null;
      if (typeof f.id === "string" && REV_MEDIA_ID_RE.test(f.id)) return { id: f.id, name: line(f.name, REV.fileName) || "Datei.pdf" };
      if (isFileId(f.file)) return { file: f.file, name: line(f.name, 200) || "PDF-Datei" };
      return null;
    }).filter(Boolean) : null;
    if (files && sameJson(files.map((f) => f.id || "+" + f.file), ((s && s.files) || []).map((f) => f.id))) files = null;
    let videos = !fixed && Array.isArray(x.videos) ? x.videos.slice(0, REV.videos).map(cleanVideo).filter(Boolean) : null;
    if (videos && sameJson(videos, (s && s.videos) || [])) videos = null;
    let before = cleanBoxes(x.before);
    if (before && sameBoxes(before, (s && s.before) || [])) before = null;
    const type = (answer && answer.type) || (s ? s.type : "text");
    const points = Array.isArray(x.points) && revCheckType(type) ? fbCheckPoints(x.points).points.slice(0, revCkMax(type)) : null;
    const solution = typeof x.solution === "string" && revSolType(type) ? fbModelSolution(x.solution).text || null : null;
    return { from, text, material, answer, images, files, videos, before, points, solution };
  }).filter(Boolean);
  if (!tasks.length) return null;
  let after = cleanBoxes(raw.after);
  if (after && sameBoxes(after, d.after || [])) after = null;
  const part = fbSolutionPart(raw.sachlage, raw.terms);
  let title = typeof raw.title === "string" ? line(raw.title, EDIT.title) : null;
  if (!title || title === d.title) title = null;
  return { kind: "edit", at: Number.isSafeInteger(raw.at) ? raw.at : null, lesson: typeof raw.lesson === "string" && /^[A-Za-z0-9_-]{6,64}$/.test(raw.lesson) ? raw.lesson : null,
    summary: block(raw.summary, EDIT.summary), title, tasks, after,
    sachlage: typeof raw.sachlage === "string" ? part.sachlage : null, terms: Array.isArray(raw.terms) ? part.terms : null };
}

/* ---------- Was ändert sich? (Prüfen der Lehrkraft, Antwort an Claude) ----------
 * → {tasks: [{n, from (bisherige Nummer|null), type, status: "neu"|"geändert"|"unverändert", moved, content (Aufgabenstellung, Material oder Antwortart geändert – Checkliste und
 *    Musterlösung neu bestätigen), answerChanged, changes: [Bezeichnungen]}], removed: [{n, text, type}], titleChanged, afterChanged, reordered, any} */
export function revEditDiff(d, res) {
  const byTid = new Map(d.tasks.map((t) => [t.tid, t]));
  const kept = res.tasks.map((x) => (x.from ? byTid.get(x.from).n : 0)).filter(Boolean);
  // verschoben: nicht in der längsten aufsteigenden Folge der bisherigen Nummern (so gilt beim Vorziehen einer Aufgabe nur sie als verschoben)
  const len = kept.map(() => 1), prev = kept.map(() => -1);
  kept.forEach((v, i) => { for (let k = 0; k < i; k++) if (kept[k] < v && len[k] + 1 > len[i]) { len[i] = len[k] + 1; prev[i] = k; } });
  const stay = new Set();
  for (let i = len.length ? len.indexOf(Math.max(...len)) : -1; i >= 0; i = prev[i]) stay.add(kept[i]);
  const tasks = res.tasks.map((x, j) => {
    const s = x.from ? byTid.get(x.from) : null, type = (x.answer && x.answer.type) || (s ? s.type : "text");
    const changes = [];
    if (x.text != null) changes.push("Aufgabenstellung");
    if (x.material != null) changes.push(x.material ? "Material" : "Material entfernt");
    if (x.answer) changes.push("Antwortart");
    if (x.images) changes.push("Bilder");
    if (x.files) changes.push("PDF-Dateien");
    if (x.videos) changes.push("Videos");
    if (x.before) changes.push("Infokästen davor");
    const content = !s || x.text != null || x.material != null || !!x.answer;
    return { n: j + 1, from: s ? s.n : null, tid: x.from, type, status: !s ? "neu" : changes.length ? "geändert" : "unverändert", moved: !!s && !stay.has(s.n),
      content, answerChanged: !!s && !!x.answer, changes };
  });
  const keep = new Set(res.tasks.map((x) => x.from).filter(Boolean));
  const removed = d.tasks.filter((t) => !keep.has(t.tid)).map((t) => ({ n: t.n, text: t.text, type: t.type }));
  const reordered = tasks.some((t) => t.moved);
  const titleChanged = !!res.title, afterChanged = !!res.after;
  const any = titleChanged || afterChanged || removed.length > 0 || reordered || tasks.some((t) => t.status !== "unverändert") || res.tasks.some((x) => x.points || x.solution) ||
    res.sachlage != null || res.terms != null;
  return { tasks, removed, titleChanged, afterChanged, reordered, any };
}
/* Aufgaben (Nummern der neuen Fassung), deren Checkliste bzw. Musterlösung die Lehrkraft vor dem Veröffentlichen bestätigt: neu, inhaltlich geändert, schon vorher im
   Feibeitsblatt „neu zu bestätigen“ (stale) oder von Claude neu geschrieben */
export function revEditConfirm(d, res, diff = revEditDiff(d, res)) {
  const ckStale = new Set(d.current.ckStale || []), solStale = new Set(d.current.solStale || []);
  const ck = [], sol = [];
  diff.tasks.forEach((t, j) => {
    const x = res.tasks[j];
    if (revCheckType(t.type) && (t.content || x.points || (t.from && ckStale.has(t.from)))) ck.push(t.n);
    if (revSolType(t.type) && (t.content || x.solution || (t.from && solStale.has(t.from)))) sol.push(t.n);
  });
  return { ck, sol };
}

/* ---------- Veröffentlichen (Browser der Lehrkraft) ----------
 * sheet = frisch gelesenes Blatt (GET /api/teacher/sheets/:code des Feibeitsblatts, Stand wie im Schnappschuss). Was vor dem PUT hochgeladen werden muss (Bilder und PDF-Dateien
 * aus der Sitzung; ein Bild des Blattes mit neuer Anzeigeart bzw. Beschreibung noch einmal) → [{key, j (Stelle 0-basiert), kind, file?, source? (Kennung im Blatt), name, mode, alt}] */
const sheetImages = (sheet) => new Map((sheet.tasks || []).flatMap((t) => (Array.isArray(t && t.images) ? t.images : [])).map((m) => [m.id, m]));
const sheetFiles = (sheet) => new Map((sheet.tasks || []).flatMap((t) => (Array.isArray(t && t.files) ? t.files : [])).map((f) => [f.id, f]));
export function revEditUploads(sheet, res) {
  const imgs = sheetImages(sheet), out = [];
  res.tasks.forEach((x, j) => {
    (x.images || []).forEach((m, k) => {
      if (m.file) out.push({ key: j + ":image:" + k, j, kind: "image", file: m.file, name: m.name, mode: m.mode, alt: m.alt });
      else {
        const cur = imgs.get(m.id);
        if (cur && (cur.mode !== m.mode || String(cur.alt || "") !== m.alt)) out.push({ key: j + ":image:" + k, j, kind: "image", source: m.id, name: m.alt || "Bild", mode: m.mode, alt: m.alt });
      }
    });
    (x.files || []).forEach((f, k) => { if (f.file) out.push({ key: j + ":file:" + k, j, kind: "file", file: f.file, name: f.name }); });
  });
  return out;
}
export class EditError extends Error { constructor(msg, code) { super(msg); this.code = code; } }
// Infokästen der neuen Fassung → before/after des Feibeitsblatts; ein unveränderter Kasten (gleicher Titel, Text und Farbe wie einer im Blatt) behält seine Läufe genau
function boxesBody(list, oldBoxes, where) {
  return list.map((b) => {
    const old = oldBoxes.find((o) => String(o.title || "") === b.title && fbRunsMarkup(o.body) === b.text && String(o.color || "") === b.color);
    if (old) return { ...(old.title ? { title: old.title } : {}), ...(Array.isArray(old.body) && old.body.length ? { body: old.body } : {}), ...(old.color ? { color: old.color } : {}) };
    const { paras, cut } = fbParagraphs(b.text, { chars: FB_BOX.text });
    if (cut) throw new EditError("Infokasten " + where + " „" + (b.title || b.text.slice(0, 40)) + "“: Der Text ist zu lang (höchstens " + FB_BOX.text + " Zeichen).", "box_too_long");
    return { ...(b.title ? { title: b.title } : {}), ...(paras.length ? { body: paras } : {}), ...(b.color ? { color: b.color } : {}) };
  }).filter((o) => o.title || o.body);
}
/* → {title, tasks} für PUT /api/teacher/sheets/:code (dazu token und version); ids: Map key → Kennung im Feibeitsblatt der hochgeladenen Dateien (revEditUploads) */
export function revEditBody(sheet, res, ids = new Map()) {
  const list = Array.isArray(sheet && sheet.tasks) ? sheet.tasks : [], tids = revTidsOf(sheet), idx = new Map(tids.map((t, i) => [t, i]));
  const allBoxes = list.flatMap((t) => [...(Array.isArray(t && t.before) ? t.before : []), ...(Array.isArray(t && t.after) ? t.after : [])]);
  const lastOld = list[list.length - 1];
  const imgs = sheetImages(sheet), files = sheetFiles(sheet);
  const tasks = res.tasks.map((x, j) => {
    const n = j + 1;
    if (x.from && !idx.has(x.from)) throw new EditError("Aufgabe " + n + " gibt es im Feibeitsblatt nicht mehr – das Blatt wurde inzwischen geändert.", "edit_changed");
    const base = x.from ? list[idx.get(x.from)] : null;
    const task = {};
    if (x.from) task.tid = x.from;
    if (x.text == null) { task.text = String(base.text || ""); if (Array.isArray(base.textFmt) && base.textFmt.length) task.textFmt = base.textFmt; }
    else { task.text = x.text; const fmt = taskTextFmt(x.text); if (fmt) task.textFmt = fmt; }
    // Vorschläge für die Checkliste (solution): unverändert bei unveränderten Aufgaben; neue bzw. inhaltlich geänderte bekommen Claudes Punkte (wie beim Anlegen, fbSuggestions)
    const content = !base || x.text != null || x.material != null || !!x.answer;
    const type = (x.answer && x.answer.type) || (base ? String((base.answer && base.answer.type) || "text") : "text");
    task.solution = type === "map" ? "" : content && x.points && x.points.length ? x.points.map((p) => "- " + p).join("\n").slice(0, KI_AUFTRAG_MAX) : base ? String(base.solution || "") : "";
    const mat = x.material == null ? (base && Array.isArray(base.material) ? base.material : []) : materialRuns(x.material);
    if (mat.length) task.material = mat;
    const vids = x.videos == null ? (base && Array.isArray(base.videos) ? base.videos : []) : x.videos;
    if (vids.length) task.videos = vids;
    const answer = x.answer ? fbAnswerOut(x.answer, j) : base && base.answer && base.answer.type !== "text" ? base.answer : null;
    if (answer) task.answer = answer;
    const before = x.before == null ? (base && Array.isArray(base.before) ? base.before : []) : boxesBody(x.before, allBoxes, "vor Aufgabe " + n);
    if (before.length) task.before = before;
    // Bilder (bei der Weltkarte samt Kartenbildern) und PDF-Dateien: die Kennungen in ihrer Reihenfolge
    task.images = x.images == null ? (base && Array.isArray(base.images) ? base.images.map((m) => m.id) : []) : x.images.map((m, k) => {
      const key = j + ":image:" + k;
      if (ids.has(key)) return ids.get(key);
      if (m.file || !imgs.has(m.id)) throw new EditError("Aufgabe " + n + ": Ein Bild fehlt im Feibeitsblatt – bitte erneut veröffentlichen.", "media_missing");
      return m.id;
    });
    task.files = x.files == null ? (base && Array.isArray(base.files) ? base.files.map((f) => f.id) : []) : x.files.map((f, k) => {
      const key = j + ":file:" + k;
      if (ids.has(key)) return ids.get(key);
      if (f.file || !files.has(f.id)) throw new EditError("Aufgabe " + n + ": Eine PDF-Datei fehlt im Feibeitsblatt – bitte erneut veröffentlichen.", "media_missing");
      return f.id;
    });
    return task;
  });
  const after = res.after == null ? (lastOld && Array.isArray(lastOld.after) ? lastOld.after : []) : boxesBody(res.after, allBoxes, "nach der letzten Aufgabe");
  if (after.length && tasks.length) tasks[tasks.length - 1].after = after;
  const boxN = tasks.reduce((k, t) => k + (t.before ? t.before.length : 0) + (t.after ? t.after.length : 0), 0);
  if (boxN > FB_BOX.perSheet) throw new EditError("Höchstens " + FB_BOX.perSheet + " Infokästen je Feibeitsblatt.", "too_many_boxes");
  return { title: res.title || String(sheet.title || ""), tasks };
}

/* Checkliste und Lösungsteil nach dem Veröffentlichen (PUT …/checklist bzw. …/solution mit sheetVersion): je Aufgabe der neuen Fassung die bestätigten Punkte aus dem Prüfen
   (confirmed: Map n → Punkte bzw. Text), sonst die gespeicherten (das Feibeitsblatt hat sie schon der neuen Reihenfolge zugeordnet). → tasks für den PUT */
export function mergeChecklist(types, saved, confirmed) {
  const cur = new Map(((saved && saved.tasks) || []).filter((t) => t && Number.isInteger(t.n)).map((t) => [t.n, Array.isArray(t.points) ? t.points : []]));
  return types.map((type, i) => {
    const n = i + 1, pts = confirmed.has(n) ? confirmed.get(n) : cur.get(n) || [];
    return { n, points: revCheckType(type) ? fbCheckPoints(pts).points.slice(0, revCkMax(type)) : [] };
  });
}
export function mergeSolution(types, saved, confirmed, part) {
  const cur = new Map(((saved && saved.tasks) || []).filter((t) => t && Number.isInteger(t.n)).map((t) => [t.n, typeof t.text === "string" ? t.text : ""]));
  const p = fbSolutionPart(part && part.sachlage != null ? part.sachlage : saved && saved.sachlage, part && part.terms != null ? part.terms : saved && saved.terms);
  return { tasks: types.map((type, i) => { const n = i + 1; return { n, text: revSolType(type) ? fbModelSolution(confirmed.has(n) ? confirmed.get(n) : cur.get(n) || "").text : "" }; }),
    sachlage: p.sachlage, terms: p.terms };
}

/* ---------- Prompt für claude.ai („Prompt kopieren“) ---------- */
export function revEditPrompt(id, d) {
  return ["Mein Feibeitsblatt „" + d.title + "“ (" + formatCode(d.code) + ") ändern", "",
    "Bitte ändere mein veröffentlichtes Feibeitsblatt „" + d.title + "“ (Code " + formatCode(d.code) + ") nach meinem Wunsch.",
    "1. Lies das Blatt mit dem Werkzeug get_feibeitsblatt_revision des Connectors „Unterricks“ (revision_id: \"" + id + "\"). Dort stehen alle Aufgaben mit Material, Bildern, Videos und Infokästen, mein Wunsch und die Regeln.",
    "2. Ändere das Blatt danach – Aufgaben umformulieren, umstellen, ergänzen oder entfernen, Material, Antwortart, Infokästen, Videos und Bilder. Schreibe zu neuen und inhaltlich geänderten Aufgaben die Checkliste (konkret) und eine Musterlösung.",
    "3. Speichere die neue Fassung mit save_feibeitsblatt_edit (revision_id: \"" + id + "\"). Ist dir etwas unklar, frag mich vorher.",
    "Ich prüfe danach jede Änderung in Unterricks und veröffentliche sie selbst – vorher ändert sich im Feibeitsblatt nichts."].join("\n");
}

/* Grenzen, die Claude kennen muss (für die Werkzeugbeschreibung und die Regeln) */
export const EDIT_LIMITS_TEXT = "höchstens " + REV.tasks + " Aufgaben, Aufgabenstellung " + FB_LIMITS.taskText + " Zeichen, Material " + FB_LIMITS.material + " Zeichen (Link-Adressen zählen nicht), " +
  FB_MEDIA.imagesPerTask + " Bilder, " + FB_MEDIA.filesPerTask + " PDF-Dateien und " + FB_MEDIA.videosPerTask + " Videos je Aufgabe, " + FB_MEDIA.imagesPerSheet + " Bilder je Blatt, " +
  "3 Foto-Aufgaben und 3 Argumentationswippen je Blatt, " + FB_BOX.perSheet + " Infokästen je Blatt, Checkliste " + FB_CHECK.points + " Punkte je Aufgabe";
