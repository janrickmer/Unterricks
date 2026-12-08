// fbrevise-lib.js – Checkliste und Musterlösungen eines bestehenden Feibeitsblatts mit Claude schreiben (Nachtrag 67, Wunsch der Lehrkraft vom 03.12.2026:
// „Ich möchte, dass Claude beim Anlegen des Feibeitsblattes auch den Vorschlag für die Checkliste und auch die Musterlösungen generiert … Die Checkliste soll
// konkret sein und nicht allgemein gehalten. Außerdem möchte ich, dass ich durch einen Button bei einem bestehenden Feibeitsblatt Checkliste und Musterlösungen
// mithilfe von Claude ändern kann.“).
// Ablauf: Die Seite „Checkliste und Musterlösungen mit Claude“ (fbrevise.js, #/lk/feibeitsblatt/<Code> – auch der Knopf im Feibeitsblatt führt dorthin) liest das
// Blatt im Browser der Lehrkraft aus dem Feibeitsblatt (dafür braucht es ihre Feibeitsblatt-Verbindung) und legt einen Schnappschuss als „Überarbeitung“ in
// Unterricks ab (fb_revisions). Claude liest ihn in claude.ai über den Connector (get_feibeitsblatt_revision), schreibt Checkliste und Lösungsteil und speichert
// sie (save_feibeitsblatt_revision). Die Lehrkraft prüft sie auf derselben Seite und bestätigt sie – erst dann gehen sie ins Feibeitsblatt (mit ai: true,
// by: "claude"). Reine Funktionen für Browser und Worker (kein DOM, kein Netz).
import { FB_CHECK, FB_WIPPE, FB_WIPPE_FIXED, fbCheckPoints, fbModelSolution, fbSolutionPart, fbCleanLine, fbCleanBlock, fbGrade, formatCode, isValidCode, normalizeCode, fbRunsMarkup, fbRunsIU } from "./shared.js";

// Grenzen des Schnappschusses (wie im Feibeitsblatt: Aufgabenstellung 4000, Material 8000, Vorschläge 8000, Lückentext 6000, Infokästen 20 × 4000). Seit Nachtrag 72 stehen
// Aufgabenstellung, Material und Infokästen mit **fett** und [Linktext](Adresse) im Schnappschuss (fbRunsMarkup) – die Adressen zählen dort mit, daher mehr Zeichen.
export const REV = { tasks: 30, title: 200, text: 12000, material: 24000, sugg: 8000, wish: 2000, gap: 6000, columns: 8, column: 60, rows: 30, cell: 200, boxes: 20, boxTitle: 120, box: 12000,
  bytes: 800000, days: 30, images: 5, files: 3, videos: 3, alt: 200, fileName: 120, videoTitle: 120, items: 40, item: 120, question: FB_WIPPE.question };
export const REV_TYPES = ["text", "table", "photo", "gap", "map", "wippe"];
export const REV_TYPE_NAME = { text: "Textfeld", table: "Tabelle", photo: "Foto oder Zeichnung", gap: "Lückentext", map: "Weltkarte", wippe: "Argumentationswippe" };
// Checkliste: Text, Tabelle, Foto und Argumentationswippe (dort höchstens 5 eigene Punkte – drei feste des Feibeitsblatts kommen dazu, Nachtrag 72); Musterlösung: Text, Tabelle, Foto
export const revCheckType = (type) => type === "text" || type === "table" || type === "photo" || type === "wippe";
export const revSolType = (type) => type === "text" || type === "table" || type === "photo";
export const revNeedsPoints = (type) => type === "text" || type === "table";   // ohne bestätigte Punkte gibt es dort kein KI-Feedback
export const REV_WIPPE_POINTS = FB_WIPPE.ownPoints;   // = LIMITS.wippeCheckPoints im Feibeitsblatt
export const revCkMax = (type) => (type === "wippe" ? REV_WIPPE_POINTS : FB_CHECK.points);
export const REV_STATUS = ["requested", "open", "proposed", "done"];
export const isRevId = (s) => typeof s === "string" && /^[a-f0-9]{16}$/.test(s);
export const REV_TID_RE = /^[a-z0-9]{1,16}$/;   // = TID_RE im Feibeitsblatt (feste Kennung einer Aufgabe; ohne gespeicherte Kennung „n1“ … nach der Stelle)
export const REV_MEDIA_ID_RE = /^[0-9a-f]{16}$/;   // = IMAGE_ID_RE im Feibeitsblatt (Bilder und PDF-Dateien)
export const REV_YT_RE = /^[A-Za-z0-9_-]{11}$/;
export const REV_BOX_COLORS = ["red", "orange", "yellow", "green", "blue"];

const block = (v, n) => fbCleanBlock(typeof v === "string" ? v : "").slice(0, n).trim();
const line = (v, n) => fbCleanLine(typeof v === "string" ? v : "").slice(0, n).trim();
const ints = (v) => Number.isInteger(v) ? v : null;
const posInt = (v) => (Number.isSafeInteger(v) && v > 0 ? v : null);
const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);

/* Läufe des Feibeitsblatts (Absätze aus {t, f?, h?}) → reiner Text; Links als „Text (Adresse)“, wenn der Text nicht schon die Adresse ist */
export function runsPlain(paras) {
  return (Array.isArray(paras) ? paras : []).slice(0, 400).map((p) => (Array.isArray(p) ? p : []).slice(0, 600).map((r) => {
    const t = r && typeof r.t === "string" ? r.t : "", href = r && typeof r.h === "string" ? r.h : "";
    return href && t && t !== href ? t + " (" + href + ")" : t;
  }).join("")).join("\n");
}
// tids des Blattes (Lehrkraft-Schnittstelle: sheet.tids; ältere Feibeitsblätter ohne: nach der Stelle) – wie tidsOf im Feibeitsblatt
export function revTidsOf(sheet) {
  const all = sheet && Array.isArray(sheet.tasks) ? sheet.tasks : [], given = sheet && Array.isArray(sheet.tids) ? sheet.tids : [], seen = new Set();
  return all.map((t, i) => {
    let id = typeof given[i] === "string" && REV_TID_RE.test(given[i]) ? given[i] : t && typeof t.tid === "string" && REV_TID_RE.test(t.tid) ? t.tid : "n" + (i + 1);
    if (seen.has(id)) id = "n" + (i + 1);
    seen.add(id);
    return id;
  });
}
const videoClean = (v) => (v && typeof v === "object" && typeof v.id === "string" && REV_YT_RE.test(v.id) ? { id: v.id, ...(posInt(v.start) && v.start < 86400 ? { start: v.start } : {}),
  ...(line(v.title, REV.videoTitle) ? { title: line(v.title, REV.videoTitle) } : {}) } : null);

/* Ein Blatt aus der Lehrkraft-Schnittstelle des Feibeitsblatts (GET /api/teacher/sheets/:code → sheet, GET …/checklist → checklist, GET …/solution → solution)
   → Schnappschuss für die Überarbeitung (vor dem Senden an Unterricks; der Server prüft ihn mit cleanRevisionData noch einmal). mode „edit“ (Nachtrag 72): Claude
   schlägt Änderungen am Blatt selbst vor – dafür trägt der Schnappschuss den Stand des Blattes (sv), die festen Kennungen der Aufgaben (tid), Bilder, PDF-Dateien und
   Videos; Aufgabenstellung, Material und Infokästen stehen in beiden Arten mit **fett** und [Linktext](Adresse). */
export function revSnapshot(sheet, checklist, solution, grade = null, mode = "check") {
  const s = sheet && typeof sheet === "object" ? sheet : {};
  const boxes = (list) => (Array.isArray(list) ? list : []).map((b) => (b && typeof b === "object" ? { title: String(b.title || ""), text: fbRunsMarkup(b.body),
    ...(REV_BOX_COLORS.includes(b.color) ? { color: b.color } : {}), ...(fbRunsIU(b.body) ? { iu: true } : {}) } : null)).filter(Boolean);
  const all = Array.isArray(s.tasks) ? s.tasks : [], tids = revTidsOf(s);
  const tasks = all.map((t, i) => {
    const a = (t && t.answer) || {}, type = REV_TYPES.includes(a.type) ? a.type : "text";
    const fmt = fbRunsMarkup(t && t.textFmt);
    const out = { n: i + 1, tid: tids[i], type, text: fmt.trim() ? fmt : String((t && t.text) || ""), material: fbRunsMarkup(t && t.material), sugg: type === "map" ? "" : String((t && t.solution) || "") };
    const iu = [fbRunsIU(t && t.textFmt) ? "text" : "", fbRunsIU(t && t.material) ? "material" : ""].filter(Boolean);
    if (iu.length) out.iu = iu;
    if (type === "table" && Array.isArray(a.columns)) { out.columns = a.columns.map(String); out.rows = Number(a.rows) || 1; if (Array.isArray(a.cells)) out.cells = a.cells; }
    if (type === "gap" && Array.isArray(a.parts) && Array.isArray(a.gaps) && a.parts.length === a.gaps.length + 1) {
      out.gap = a.parts.map((p, k) => String(p || "") + (k < a.gaps.length ? "[" + [a.gaps[k] && a.gaps[k].a].concat((a.gaps[k] && a.gaps[k].alts) || []).filter(Boolean).join("|") + "]" : "")).join("");
      out.gapMode = a.mode === "bank" ? "bank" : "free";
      if (a.mode === "bank" && Array.isArray(a.extra) && a.extra.length) out.gapExtra = a.extra.map(String);
    }
    if (type === "wippe") out.q = String(a.q || "");
    if (type === "map" && Array.isArray(a.items)) out.items = a.items.map((it) => String((it && it.label) || ""));
    const imgs = (Array.isArray(t && t.images) ? t.images : []).filter((m) => m && m.mode !== "card").map((m) => ({ id: m.id, mode: m.mode === "inline" ? "inline" : "thumb", alt: String(m.alt || "") }));
    if (imgs.length) out.images = imgs;
    const files = (Array.isArray(t && t.files) ? t.files : []).map((f) => ({ id: f && f.id, name: String((f && f.name) || "") }));
    if (files.length) out.files = files;
    const vids = (Array.isArray(t && t.videos) ? t.videos : []).map(videoClean).filter(Boolean);
    if (vids.length) out.videos = vids;
    const before = boxes(t && t.before);
    if (before.length) out.before = before;
    return out;
  });
  const last = all[all.length - 1], after = boxes(last && last.after);
  const fin = (o) => (o && typeof o === "object" && o.final && typeof o.final === "object" ? o.final : null);
  const ck = fin(checklist), so = fin(solution);
  const g = fbGrade(grade) || fbGrade(ck && ck.grade) || fbGrade(checklist && checklist.draft && checklist.draft.grade);
  return cleanRevisionData({ v: 1, code: s.code, title: s.title, grade: g, mode, sv: s.version, subs: s.submissionCount, tasks, ...(after.length ? { after } : {}),
    current: { checklist: ck ? ck.tasks : null, ckBy: ck && ck.ai === true ? (ck.by === "claude" ? "claude" : "ai") : ck ? "teacher" : "", ckStale: ck && ck.stale,
      solution: so ? { tasks: so.tasks, sachlage: so.sachlage, terms: so.terms } : null, solBy: so && so.ai === true ? (so.by === "claude" ? "claude" : "ai") : so ? "teacher" : "", solStale: so && so.stale } });
}

/* Schnappschuss (fremde Daten: Browser bzw. Datenbank) → bereinigte Form oder null. Auch der Wunsch der Lehrkraft (wish) gehört dazu. */
export function cleanRevisionData(raw) {
  if (!raw || typeof raw !== "object") return null;
  const code = normalizeCode(typeof raw.code === "string" ? raw.code : "");
  if (!isValidCode(code)) return null;
  const list = Array.isArray(raw.tasks) ? raw.tasks.slice(0, REV.tasks) : [];
  if (!list.length) return null;
  const boxes = (l) => arr(l, REV.boxes).map((b) => (b && typeof b === "object" ? { title: line(b.title, REV.boxTitle), text: block(b.text, REV.box),
    ...(REV_BOX_COLORS.includes(b.color) ? { color: b.color } : {}), ...(b.iu === true ? { iu: true } : {}) } : null)).filter((b) => b && (b.title || b.text));
  let boxN = 0;
  const seenTid = new Set();
  const tasks = list.map((t, i) => {
    const type = t && REV_TYPES.includes(t.type) ? t.type : "text";
    let tid = t && typeof t.tid === "string" && REV_TID_RE.test(t.tid) ? t.tid : "n" + (i + 1);
    if (seenTid.has(tid)) tid = "n" + (i + 1);
    seenTid.add(tid);
    const out = { n: i + 1, tid, type, text: block(t && t.text, REV.text), material: block(t && t.material, REV.material), sugg: type === "map" ? "" : block(t && t.sugg, REV.sugg) };
    const iu = arr(t && t.iu, 2).filter((x) => x === "text" || x === "material");
    if (iu.length) out.iu = [...new Set(iu)];
    if (type === "table") {
      const cols = arr(t.columns, REV.columns).map((c) => line(c, REV.column));
      if (cols.length) out.columns = cols;
      const rows = posInt(t.rows);
      if (rows) out.rows = Math.min(REV.rows, rows);
      const cells = arr(t.cells, REV.rows).map((r) => arr(r, cols.length).map((c) => line(c, REV.cell)));
      if (cells.some((r) => r.some(Boolean))) out.cells = cells;
    }
    if (type === "gap") {
      const g = block(t.gap, REV.gap); if (g) out.gap = g;
      if (t.gapMode === "bank" || t.gapMode === "free") out.gapMode = t.gapMode;
      const ex = arr(t.gapExtra, 20).map((x) => line(x, 80)).filter(Boolean);
      if (ex.length && out.gapMode === "bank") out.gapExtra = ex;
    }
    if (type === "wippe") out.q = line(t.q, REV.question);
    if (type === "map") { const it = arr(t.items, REV.items).map((x) => line(x, REV.item)); if (it.length) out.items = it; }
    const imgs = arr(t && t.images, REV.images).map((m) => (m && typeof m === "object" && typeof m.id === "string" && REV_MEDIA_ID_RE.test(m.id)
      ? { id: m.id, mode: m.mode === "inline" ? "inline" : "thumb", alt: line(m.alt, REV.alt) } : null)).filter(Boolean);
    if (imgs.length) out.images = imgs;
    const files = arr(t && t.files, REV.files).map((f) => (f && typeof f === "object" && typeof f.id === "string" && REV_MEDIA_ID_RE.test(f.id) ? { id: f.id, name: line(f.name, REV.fileName) || "Datei.pdf" } : null)).filter(Boolean);
    if (files.length) out.files = files;
    const vids = arr(t && t.videos, REV.videos).map(videoClean).filter(Boolean);
    if (vids.length) out.videos = vids;
    const before = boxes(t && t.before).slice(0, Math.max(0, REV.boxes - boxN));
    boxN += before.length;
    if (before.length) out.before = before;
    return out;
  });
  const after = boxes(raw.after).slice(0, Math.max(0, REV.boxes - boxN));
  const cur = raw.current && typeof raw.current === "object" ? raw.current : {};
  const ck = Array.isArray(cur.checklist) ? tasks.map((t) => {
    const e = cur.checklist.find((x) => x && x.n === t.n);
    return { n: t.n, points: revCheckType(t.type) && e ? fbCheckPoints(e.points).points.slice(0, revCkMax(t.type)) : [] };
  }) : null;
  const so = cur.solution && typeof cur.solution === "object" ? (() => {
    const p = fbSolutionPart(cur.solution.sachlage, cur.solution.terms);
    return { tasks: tasks.map((t) => { const e = Array.isArray(cur.solution.tasks) ? cur.solution.tasks.find((x) => x && x.n === t.n) : null;
      return { n: t.n, text: revSolType(t.type) && e ? fbModelSolution(e.text).text : "" }; }), sachlage: p.sachlage, terms: p.terms };
  })() : null;
  const by = (v) => (v === "claude" || v === "ai" || v === "teacher" ? v : "");
  const stale = (v) => [...new Set(arr(v, REV.tasks).filter((n) => Number.isInteger(n) && n >= 1 && n <= tasks.length))].sort((a, b) => a - b);
  const ckStale = ck ? stale(cur.ckStale) : [], solStale = so ? stale(cur.solStale) : [];
  // lesson (nur beim Ändern des Blattes): Sitzung, aus der es angestoßen wurde – Claude kann ihre Dateien einbauen (file_id)
  const lesson = raw.mode === "edit" && typeof raw.lesson === "string" && /^[a-f0-9]{16}$/.test(raw.lesson) ? raw.lesson : null;
  return { v: 1, code, title: line(raw.title, REV.title) || "Feibeitsblatt", grade: fbGrade(ints(raw.grade)), wish: block(raw.wish, REV.wish), mode: raw.mode === "edit" ? "edit" : "check",
    ...(lesson ? { lesson } : {}), sv: posInt(raw.sv), subs: Number.isSafeInteger(raw.subs) && raw.subs > 0 ? raw.subs : 0, tasks, ...(after.length ? { after } : {}),
    current: { checklist: ck, ckBy: ck ? by(cur.ckBy) : "", ...(ckStale.length ? { ckStale } : {}), solution: so, solBy: so ? by(cur.solBy) : "", ...(solStale.length ? { solStale } : {}) } };
}

/* Jahrgangsstufe für Menschen: 11 = Einführungsphase, 12/13 = Qualifikationsphase (Hessen, G9) – wie gradeLabel im Feibeitsblatt */
export const revGradeLabel = (g) => (!fbGrade(g) ? "" : g === 11 ? "Jahrgangsstufe 11 (Einführungsphase)" : g === 12 ? "Jahrgangsstufe 12 (Q1/Q2)" : g === 13 ? "Jahrgangsstufe 13 (Q3/Q4)" : "Jahrgangsstufe " + g);

/* Regeln für Claude (im Text von get_feibeitsblatt_revision) – konkrete Checklisten, Musterlösungen, Sachlage, Fachbegriffe */
export const REV_RULES = [
  "So schreibst du Checkliste und Lösungsteil:",
  "- Checkliste: zu jeder Text- und Tabellenaufgabe 1 bis 6 Punkte (höchstens " + FB_CHECK.points + " zu je " + FB_CHECK.point + " Zeichen), das Wichtigste zuerst. Sie ist die Grundlage des KI-Feedbacks: " +
    "Die KI des Feibeitsblatts gleicht jede Antwort nur mit diesen Punkten ab (grün = erfüllt, rot = noch nicht) – ohne Punkte gibt es zu dieser Aufgabe kein KI-Feedback.",
  "- Formuliere jeden Punkt KONKRET: Nenne die erwarteten Inhalte selbst (Begriffe, Beispiele, Ursachen, Folgen, Argumente, Namen, Zahlen), z. B. „Du nennst den Anstieg der Mieten als Folge.“ " +
    "statt „Du nennst zwei Folgen.“ Allgemeine Punkte wie „Du beantwortest die Frage vollständig.“, „Du schreibst ausführlich.“ oder „Du antwortest in eigenen Worten.“ schreibst du nicht.",
  "- Jeder Punkt ist kurz (höchstens etwa 16 Wörter), an die Schülerin oder den Schüler gerichtet (du) und als prüfbare Aussage formuliert („Du nennst …“, „Du begründest … mit …“, „Du verwendest den Begriff …“).",
  "- Übernimm alle Vorschläge der Lehrkraft für die Checkliste: Mach jeden konkret und prüfbar und ergänze Punkte, die für eine gute Antwort fehlen. Widersprich ihnen nicht und lass keinen weg (fasse nur Doppeltes zusammen).",
  "- Hinweise in den Vorschlägen, die sich an die KI des KI-Feedbacks richten (z. B. „Die Lösung darf genannt werden.“ oder „Rechtschreibung ist nicht wichtig.“), werden keine Punkte – sie wirken dort weiter.",
  "- Verlange nur, was Aufgabenstellung, Operator und Material hergeben – passend zur Jahrgangsstufe, sachlich richtig, nichts zusätzlich.",
  "- Bei einer Foto- oder Zeichenaufgabe beschreiben die Punkte, was auf dem Bild zu sehen sein soll (sie stehen nur in der Lösungs-PDF – das Bild geht nie an eine KI).",
  "- Lückentext und Weltkarte bekommen keine Checkliste und keine Musterlösung (dort prüft das Feibeitsblatt je Lücke bzw. die Karte selbst).",
  "- Argumentationswippe: Drei Punkte prüft das Feibeitsblatt immer selbst (mindestens zwei Argumente je Seite, jedes Argument auf der passenden Seite) – die persönliche Gewichtung " +
    "wird nie beurteilt. Du ergänzt höchstens " + FB_WIPPE.ownPoints + " eigene Punkte (z. B. ein Argument, das nicht fehlen sollte; oft keinen) und keine Musterlösung.",
  "- Bewertungsaufgabe zu einer Argumentationswippe (Operator „bewerten“): Die Punkte nennen die Bestandteile einer Bewertung konkret für diese Urteilsfrage – Einleitung mit der Frage, " +
    "Kriterien, Abwägung der Argumente beider Seiten, ein begründetes Sachurteil, ein begründetes Werturteil mit offengelegten eigenen Maßstäben, ein Fazit, das die Frage beantwortet.",
  "- Musterlösung: zu jeder Text-, Tabellen- und Foto-Aufgabe, so wie eine gelungene Antwort aussehen könnte – sie erfüllt alle Punkte der Checkliste, ist sachlich richtig, in ganzen Sätzen und " +
    "altersgemäß (meist 40–150 Wörter, höchstens " + FB_CHECK.solution + " Zeichen); bei einer Tabelle je Zeile „Zelle | Zelle“, bei einer Foto-Aufgabe, was ein gelungenes Bild zeigt.",
  "- Informationen zur Sachlage: eine kurze Sachanalyse (etwa 80–150 Wörter, höchstens " + FB_CHECK.sachlage + " Zeichen), mit der die Schüler:innen die Inhalte des Blattes einordnen können.",
  "- Fachbegriffe: bis zu " + FB_CHECK.terms + " Begriffe, die auf dem Blatt vorkommen oder für die Aufgaben zentral sind, je mit einer Erklärung in höchstens vier kurzen Sätzen (altersgemäß).",
  "- Die Checkliste sehen die Schüler:innen beim KI-Feedback und nach dem Bestätigen über den QR-Code des Notfall-Feibeitsblatts; Musterlösung, Sachlage und Fachbegriffe erst nach der Abgabe in ihrer Lösungs-PDF.",
  "- Gibt es schon eine bestätigte Checkliste oder einen Lösungsteil, verbessere sie nach dem Wunsch der Lehrkraft; was gut ist, darf bleiben.",
  "- Schreibe auf Deutsch, einfach und verständlich, ohne Noten oder Punktzahlen.",
].join("\n");

const quote = (s) => "<<<\n" + s + "\n>>>";
const listOf = (ns) => (ns.length === 1 ? "Aufgabe " + ns[0] : "den Aufgaben " + ns.slice(0, -1).join(", ") + " und " + ns[ns.length - 1]);
const byText = (b) => (b === "claude" ? " (aus einem Vorschlag von Claude)" : b === "ai" ? " (aus einem Vorschlag der KI des Feibeitsblatts)" : b === "teacher" ? " (von der Lehrkraft)" : "");

/* Text für Claude (get_feibeitsblatt_revision): das Blatt mit Aufgaben, Material, Vorschlägen der Lehrkraft, bisherigem Stand und den Regeln */
export function revText(id, d, status = "open") {
  const out = ["# Feibeitsblatt „" + d.title + "“ (Code " + formatCode(d.code) + ") – Überarbeitung " + id, "",
    "Lerngruppe: " + (revGradeLabel(d.grade) || "Jahrgangsstufe nicht angegeben – frag die Lehrkraft, wenn es für das Niveau wichtig ist."),
    "Wunsch der Lehrkraft: " + (d.wish ? "\n" + quote(d.wish) : "keiner (schreibe Checkliste und Lösungsteil nach den Regeln unten)")];
  if (status === "proposed") out.push("", "Hinweis: Zu dieser Überarbeitung ist schon ein Vorschlag gespeichert – speicherst du erneut, ersetzt er ihn (die Lehrkraft hat ihn noch nicht bestätigt).");
  const box = (b, where) => ["", "## Infokasten " + where + (b.title ? ": " + b.title : ""), ...(b.text ? [b.text] : [])];
  for (const t of d.tasks) {
    for (const b of t.before || []) out.push(...box(b, "vor Aufgabe " + t.n));
    out.push("", "## Aufgabe " + t.n + " (" + REV_TYPE_NAME[t.type] + ")", "Aufgabenstellung:", quote(t.text || "(leer)"));
    if (t.material) out.push("Material:", quote(t.material));
    if (t.type === "table") {
      out.push("Antwort als Tabelle mit den Spalten: " + (t.columns || []).join(" | "));
      if (t.cells) out.push("Vorgaben der Lehrkraft in der Tabelle (je Zeile; „(offen)“ = füllen die Schüler:innen aus – Punkte nur zu den offenen Zellen):",
        t.cells.map((r) => r.map((c) => c || "(offen)").join(" | ")).join("\n"));
    }
    if (t.type === "gap") out.push("Lückentext (Lösungen in eckigen Klammern) – keine Checkliste und keine Musterlösung:", quote(t.gap || "(leer)"));
    else if (t.type === "map") out.push("Weltkarten-Zuordnung – keine Checkliste und keine Musterlösung.");
    if (t.type === "wippe") out.push("Argumentationswippe zur Urteilsfrage: " + quote(t.q || "(leer)"),
      "Diese Punkte prüft das Feibeitsblatt immer selbst:\n" + FB_WIPPE_FIXED.map((p) => "- " + p).join("\n"),
      "Höchstens " + FB_WIPPE.ownPoints + " eigene Punkte, keine Musterlösung.");
    if (t.type !== "gap" && t.type !== "map") {
      out.push(t.sugg ? "Vorschläge der Lehrkraft für die Checkliste (alle übernehmen, konkret machen, ergänzen):\n" + quote(t.sugg) : "Vorschläge der Lehrkraft für die Checkliste: keine – leite die Punkte aus Aufgabenstellung und Material ab.");
      const ck = d.current.checklist && d.current.checklist.find((x) => x.n === t.n);
      if (ck && ck.points.length) out.push("Bisher bestätigte Checkliste" + byText(d.current.ckBy) + ":", ck.points.map((p, k) => (k + 1) + ". " + p).join("\n"));
      const so = d.current.solution && d.current.solution.tasks.find((x) => x.n === t.n);
      if (so && so.text) out.push("Bisherige Musterlösung" + byText(d.current.solBy) + ":", quote(so.text));
      if ((d.current.ckStale || []).includes(t.n)) out.push("Achtung: Diese Aufgabe wurde seit dem Bestätigen der Checkliste live geändert – ihre bisherigen Punkte gelten im Feibeitsblatt erst wieder, wenn sie neu bestätigt sind. Prüfe sie gegen die jetzige Aufgabenstellung.");
    }
  }
  for (const b of d.after || []) out.push(...box(b, "nach der letzten Aufgabe"));
  const so = d.current.solution;
  if (so && (so.sachlage || so.terms.length)) {
    out.push("", "## Bisheriger Lösungsteil des Blattes" + byText(d.current.solBy));
    if (so.sachlage) out.push("Informationen zur Sachlage:", quote(so.sachlage));
    if (so.terms.length) out.push("Fachbegriffe:", so.terms.map((x) => "- " + x.t + ": " + x.d).join("\n"));
  }
  const need = d.tasks.filter((t) => revNeedsPoints(t.type)).map((t) => t.n), photo = d.tasks.filter((t) => t.type === "photo").map((t) => t.n), wippe = d.tasks.filter((t) => t.type === "wippe").map((t) => t.n);
  out.push("", REV_RULES, "", "## Speichern",
    "Speichere alles mit save_feibeitsblatt_revision (revision_id \"" + id + "\"): aufgaben = je Aufgabe {nr, checkliste: [Punkte], musterloesung}, dazu sachlage und fachbegriffe [{begriff, erklaerung}]. " +
    (need.length ? "Pflicht: eine Checkliste zu " + listOf(need) + ". " : "") + (photo.length ? "Zu " + listOf(photo) + " (Foto oder Zeichnung) sind Checkliste und Musterlösung möglich. " : "") +
    (wippe.length ? "Zu " + listOf(wippe) + " (Argumentationswippe) ist eine Checkliste mit höchstens " + REV_WIPPE_POINTS + " Punkten möglich, keine Musterlösung. " : "") +
    "Die Lehrkraft prüft danach alles in Unterricks und bestätigt es; erst dann gilt es im Feibeitsblatt. Gespeichert wird nichts im Feibeitsblatt selbst.");
  return out.join("\n");
}

/* Prompt für claude.ai („Prompt kopieren“) – kurz: die Einzelheiten liest Claude mit get_feibeitsblatt_revision */
export function revPrompt(id, d) {
  return ["Checkliste und Musterlösungen für mein Feibeitsblatt „" + d.title + "“ (" + formatCode(d.code) + ")", "",
    "Bitte schreibe für mein Feibeitsblatt „" + d.title + "“ (Code " + formatCode(d.code) + ") eine konkrete Checkliste und den Lösungsteil (Musterlösungen, Informationen zur Sachlage, Fachbegriffe).",
    "1. Lies das Blatt mit dem Werkzeug get_feibeitsblatt_revision des Connectors „Unterricks“ (revision_id: \"" + id + "\"). Dort stehen die Aufgaben, das Material, meine Vorschläge für die Checkliste, der bisherige Stand und die Regeln.",
    "2. Schreibe Checkliste und Lösungsteil nach diesen Regeln – die Punkte der Checkliste konkret, mit den erwarteten Inhalten, nicht allgemein." + (d.wish ? " Mein Wunsch dazu steht ebenfalls dort." : ""),
    "3. Speichere alles mit save_feibeitsblatt_revision (revision_id: \"" + id + "\"). Ist dir etwas unklar (z. B. das Niveau), frag mich vorher.",
    "Ich prüfe danach alles in Unterricks und bestätige es; erst dann gilt es im Feibeitsblatt."].join("\n");
}

// Punkte, die allgemein klingen (Heuristik – nur ein Hinweis an Claude, keine Ablehnung)
// – nur eine Anzahl („Du nennst zwei Grundsätze.“) oder „ein Beispiel“ am Satzende, ohne die erwarteten Inhalte; allgemeine Wendungen („vollständig“, „ausführlich“ …)
const VAGUE_RE = /(beantwortest die (?:frage|aufgabe)|vollständig|ausführlich|in eigenen worten|verständlich|sorgfältig|\bsauber\b)|(?:^|\s)(?:zwei|drei|vier|fünf|sechs|mehrere|einige|verschiedene)\s+[\p{L}-]+\s*\.?$|(?:^|\s)(?:ein|eine|einen)\s+(?:grund|ursache|folge|beispiel|argument|aspekt|merkmal|vorteil|nachteil|idee|punkt)\s*\.?$/iu;
export const revVague = (p) => VAGUE_RE.test(String(p || ""));

/* Ergebnis von Claude (save_feibeitsblatt_revision) gegen den Schnappschuss prüfen → {result, notes} oder {error}
   result = {tasks: [{n, points, text}], sachlage, terms: [{t, d}]} – je Aufgabe des Blattes ein Eintrag (Lückentext und Weltkarte leer) */
export function revResult(args, d) {
  const a = args && typeof args === "object" ? args : {};
  const list = Array.isArray(a.aufgaben) ? a.aufgaben : [];
  const byN = new Map(), notes = [];
  for (const x of list.slice(0, 4 * REV.tasks)) {
    const nr = x && Number.isInteger(x.nr) ? x.nr : x && Number.isInteger(x.n) ? x.n : null;
    if (!nr || nr < 1 || nr > d.tasks.length) return { error: "Aufgabe " + (nr == null ? "?" : nr) + ": Das Blatt hat " + d.tasks.length + (d.tasks.length === 1 ? " Aufgabe" : " Aufgaben") + " – nr muss zwischen 1 und " + d.tasks.length + " liegen." };
    if (byN.has(nr)) return { error: "Aufgabe " + nr + " steht zweimal in aufgaben – je Aufgabe genau ein Eintrag." };
    byN.set(nr, x);
  }
  const tasks = [], skipped = [], vague = [], wippeSol = [];
  for (const t of d.tasks) {
    const x = byN.get(t.n) || {}, where = "Aufgabe " + t.n + ": ";
    if (!revCheckType(t.type)) {
      if (Array.isArray(x.checkliste) && x.checkliste.length || (typeof x.musterloesung === "string" && x.musterloesung.trim())) skipped.push(t.n);
      tasks.push({ n: t.n, points: [], text: "" });
      continue;
    }
    const ck = fbCheckPoints(x.checkliste != null ? x.checkliste : [], where), ms = fbModelSolution(revSolType(t.type) ? x.musterloesung : "", where);
    const errs = ck.errors.concat(ms.errors);
    if (errs.length) return { error: errs[0] };
    if (t.type === "wippe") {   // Nachtrag 71: wie das Feibeitsblatt (validateChecklist) – höchstens FB_WIPPE.ownPoints eigene Punkte, keine Musterlösung
      if (ck.points.length > FB_WIPPE.ownPoints) return { error: where + "Zur Argumentationswippe höchstens " + FB_WIPPE.ownPoints + " eigene Punkte – die drei festen prüft das Feibeitsblatt selbst." };
      if (typeof x.musterloesung === "string" && x.musterloesung.trim()) wippeSol.push(t.n);
    }
    if (revNeedsPoints(t.type) && !ck.points.length) return { error: where + "Die Checkliste fehlt – zu jeder Text- und Tabellenaufgabe gehören 1 bis 6 konkrete Punkte (ohne sie gibt es dort kein KI-Feedback)." };
    for (const p of ck.points) if (revVague(p)) vague.push("„" + p + "“ (Aufgabe " + t.n + ")");
    tasks.push({ n: t.n, points: ck.points, text: ms.text });
  }
  const part = fbSolutionPart(a.sachlage, a.fachbegriffe);
  if (part.errors.length) return { error: part.errors[0] };
  if (skipped.length) notes.push("Zu " + listOf(skipped) + " (Lückentext bzw. Weltkarte) gibt es keine Checkliste und keine Musterlösung – das habe ich weggelassen.");
  if (wippeSol.length) notes.push("Zu " + listOf(wippeSol) + " (Argumentationswippe) gibt es keine Musterlösung – die habe ich weggelassen.");
  const noSol = d.tasks.filter((t) => revSolType(t.type) && !tasks[t.n - 1].text).map((t) => t.n);
  if (noSol.length) notes.push("Zu " + listOf(noSol) + " fehlt noch eine Musterlösung.");
  if (!part.sachlage) notes.push("Die Informationen zur Sachlage fehlen noch.");
  if (vague.length) notes.push("Diese Punkte klingen allgemein: " + vague.slice(0, 6).join(", ") + (vague.length > 6 ? " …" : "") + " – mach sie konkreter (mit den erwarteten Inhalten), falls möglich, und speichere erneut.");
  return { result: { tasks, sachlage: part.sachlage, terms: part.terms }, notes };
}

/* gespeichertes Ergebnis (Datenbank) → bereinigte Form passend zum Schnappschuss oder null */
export function cleanRevisionResult(raw, d) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.tasks) || !d) return null;
  const tasks = d.tasks.map((t) => {
    const e = raw.tasks.find((x) => x && x.n === t.n) || {};
    return { n: t.n, points: revCheckType(t.type) ? fbCheckPoints(e.points).points.slice(0, revCkMax(t.type)) : [], text: revSolType(t.type) ? fbModelSolution(e.text).text : "" };
  });
  const p = fbSolutionPart(raw.sachlage, raw.terms);
  return { tasks, sachlage: p.sachlage, terms: p.terms, at: ints(raw.at) };
}
