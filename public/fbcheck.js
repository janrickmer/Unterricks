// fbcheck.js – Checkliste und Lösungsteil eines Feibeitsblatts (Nachtrag 66, Wunsch der Lehrkraft vom 02.12.2026).
// Das KI-Feedback des Feibeitsblatts gleicht die Antworten der Schüler:innen nur noch mit der von der Lehrkraft bestätigten Checkliste ab (je Punkt
// grün/rot) – ohne sie gibt es zu Text- und Tabellenaufgaben keines. Nach der Abgabe bekommen die Schüler:innen eine Lösungs-PDF mit der Checkliste, einer
// Musterlösung je Aufgabe, „Informationen zur Sachlage“ und bis zu 8 Fachbegriffen (Lösungsteil). Hier:
//   fbTransferChecks  beim Anlegen: Checkliste und Lösungsteil des Entwurfs ins Feibeitsblatt (PUT …/checklist und …/solution – mit dem Anlegen bestätigt)
//   fbSheetState      Stand eines Blattes aus der Übersicht des Feibeitsblatts (GET /api/teacher/sheets: ckOpen, solution) – null bei einem älteren Feibeitsblatt
//   fbCheckSteps      die Schritte „Checkliste bestätigen“ und danach „Lösungsteil bestätigen“ (KI-Vorschlag holen, prüfen, ändern, bestätigen) – nach dem
//                     Anlegen und an verknüpften Blättern, denen etwas fehlt
//   fbPartFields      Informationen zur Sachlage und 8 Zeilen Fachbegriff + Erklärung (auch im Entwurfs-Editor)
// Inhalte der Lehrkraft und der KI nur per textContent (h(…, {text}) bzw. value) – nie innerHTML.
import { h, clear, toast, busy, icon } from "./ui.js";
import { FB_CHECK, FB_WIPPE, FB_WIPPE_FIXED, fbCheckPoints, fbModelSolution, fbSolutionPart, fbHasChecklist, fbHasSolution, fbChecklistTasks, fbSolutionBody, fbCheckOpen, fbGrade } from "./shared.js";

// Entwürfe einer KI (Claude über den Konnektor, „Feibeitsblatt-Entwurf aus dem Chat“, Selbstlern-Phase bzw. frühere Vertretung): Checkliste und Lösungsteil gehen
// mit ai: true ins Feibeitsblatt (die Lösungs-PDF sagt dann, dass sie auf einen Vorschlag einer KI zurückgehen); übernommene (Sitzungsdatei) mit false
export const FB_AI_SOURCES = ["claude", "chat", "selbstlern", "vertretung"];
export const fbDraftAi = (source) => FB_AI_SOURCES.includes(source);
// Nachtrag 67: Entwürfe von Claude (über den Connector: propose_feibeitsblatt bzw. das Finale einer Selbstlern-Phase) gehen mit by: "claude" ins Feibeitsblatt –
// es zeigt dann „aus einem Vorschlag von Claude“; „chat“ ist die KI der Plattform (andere Anbieter)
export const FB_CLAUDE_SOURCES = ["claude", "selbstlern"];
export const fbDraftBy = (source) => (FB_CLAUDE_SOURCES.includes(source) ? "claude" : "");
// Seite „Checkliste und Musterlösungen mit Claude“ zu einem Blatt (fbrevise.js)
export const fbReviseHref = (code) => "#/lk/feibeitsblatt/" + String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
// Seite „Feibeitsblatt mit Claude ändern“ (Nachtrag 72, fbedit.js)
export const fbEditHref = (code) => fbReviseHref(code) + "/aendern";
export const FB_CLAUDE_BTN = "Mit Claude schreiben (empfohlen)";
export const FB_CLAUDE_WHY = "Claude schreibt eine konkrete Checkliste und den Lösungsteil (Musterlösungen, Informationen zur Sachlage, Fachbegriffe); Sie prüfen und bestätigen alles. " +
  "Die KI des Feibeitsblatts ist nur die Notlösung.";

export const FB_CK_WHY = "Die bestätigte Checkliste ist die Grundlage des KI-Feedbacks: Die KI des Feibeitsblatts gleicht die Antworten der Schüler:innen mit diesen Punkten ab " +
  "(grün = erfüllt, rot = noch nicht). Ohne Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback. Nach dem Bestätigen steht sie in der Lösungs-PDF und ist über " +
  "den QR-Code des Notfall-Feibeitsblatts für alle mit dem Link sichtbar.";
export const FB_SOL_WHY = "Nach der Abgabe bekommen die Schüler:innen eine Lösungs-PDF mit der Checkliste, einer Musterlösung je Aufgabe, „Informationen zur Sachlage“ und bis zu " +
  FB_CHECK.terms + " Fachbegriffen. Claude schreibt den Lösungsteil zusammen mit der Checkliste („" + FB_CLAUDE_BTN + "“ oben); Sie prüfen, ändern und bestätigen ihn.";
export const FB_SOL_OLD = "Ihr Feibeitsblatt kennt den Lösungsteil noch nicht – vermutlich eine ältere Version des Feibeitsblatts.";
export const FB_CK_PHOTO = "Foto oder Zeichnung: Die Punkte beschreiben, was auf dem Bild zu sehen sein soll. Sie stehen nur in der Lösungs-PDF – Fotos gehen nie an eine KI.";
export const FB_TERMS_HINT = "Bis zu " + FB_CHECK.terms + " Fachbegriffe, die auf dem Blatt vorkommen oder für die Aufgaben zentral sind, je mit einer kurzen Erklärung (höchstens " +
  "vier Sätze, altersgemäß; Begriff höchstens " + FB_CHECK.term + ", Erklärung höchstens " + FB_CHECK.termText + " Zeichen).";
export const FB_SACHLAGE_HINT = "Kurze Sachanalyse für die Schüler:innen, mit der sie die Inhalte des Blattes einordnen können (höchstens " + FB_CHECK.sachlage.toLocaleString("de-DE") + " Zeichen).";

// „Aufgabe 2“ bzw. „den Aufgaben 1, 3 und 4“
export const fbTaskList = (ns) => (ns.length === 1 ? "Aufgabe " + ns[0] : "den Aufgaben " + ns.slice(0, -1).join(", ") + " und " + ns[ns.length - 1]);
const errText = (e) => String((e && e.message) || e || "unbekannter Fehler").replace(/[.\s]+$/, "");
const solErr = (e) => (e && e.status === 404 ? FB_SOL_OLD : errText(e) + ".");

/* Beim Anlegen (nach POST /api/teacher/sheets): Checkliste und Lösungsteil des Entwurfs übertragen – mit dem Anlegen bestätigt (die Lehrkraft hat sie im Entwurf
   geprüft). Wirft nie. → {ck: "ok"|"none"|"error", ckError?, sol: "ok"|"none"|"error", solError?, open: [n] (Text- und Tabellenaufgaben ohne Punkte)} */
export async function fbTransferChecks(fb, code, d, { ai = false, grade = null, by = "" } = {}) {
  const out = { ck: "none", sol: "none", open: fbCheckOpen(d) };
  if (fbHasChecklist(d)) {
    try { await fb.checklistSave(code, ai, fbChecklistTasks(d), fbGrade(grade), by); out.ck = "ok"; } catch (e) { out.ck = "error"; out.ckError = errText(e) + "."; }
  }
  if (fbHasSolution(d)) {
    try { await fb.solutionSave(code, ai, fbSolutionBody(d), by); out.sol = "ok"; } catch (e) { out.sol = "error"; out.solError = solErr(e); }
  }
  return out;
}

/* Stand eines Blattes aus GET /api/teacher/sheets (bzw. sheet aus GET …/sheets/:code): {ckOpen (Text-/Tabellenaufgaben ohne bestätigten Punkt), solMissing}
   – null, wenn das Feibeitsblatt die Felder nicht kennt (ältere Version) */
export function fbSheetState(s) {
  if (!s || typeof s !== "object" || !Number.isInteger(s.ckOpen) || typeof s.solution !== "boolean") return null;
  return { ckOpen: Math.max(0, s.ckOpen), solMissing: !s.solution };
}
// Hinweise am Blatt in der Sitzung (nur, was fehlt)
export function fbSheetStateLines(st) {
  if (!st) return [];
  return [st.ckOpen ? "Checkliste fehlt bei " + (st.ckOpen === 1 ? "1 Aufgabe" : st.ckOpen + " Aufgaben") + " – dort gibt es kein KI-Feedback." : null,
    st.solMissing ? "Lösungsteil fehlt – die Lösungs-PDF enthält dann keine Musterlösung, keine Informationen zur Sachlage und keine Fachbegriffe." : null].filter(Boolean);
}

/* ---------- Felder ---------- */
let seq = 0;
const nid = (p) => p + "-" + (++seq);
// Feld mit sichtbarer Beschriftung, optionalem Hinweis und einer Meldung (alle per aria-describedby am Eingabefeld)
function field(label, input, hint) {
  const id = input.id || (input.id = nid("fbc")), err = h("p", { class: "small err hidden", id: id + "-e" });
  const hintEl = hint ? h("p", { class: "hint", id: id + "-h", text: hint }) : null;
  input.setAttribute("aria-describedby", (hintEl ? hintEl.id + " " : "") + err.id);
  return { el: h("div", { class: "field" }, h("label", { for: id, text: label }), input, hintEl, err), input, err };
}
function setErr(f, msg) {
  f.err.textContent = msg || ""; f.err.classList.toggle("hidden", !msg);
  if (msg) f.input.setAttribute("aria-invalid", "true"); else f.input.removeAttribute("aria-invalid");
}
const short = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + " …" : t; };
const CK_TYPES = ["text", "table", "photo", "wippe"];   // Aufgaben mit Checkliste (Lückentext und Weltkarte prüfen sich anders)
const SOL_TYPES = ["text", "table", "photo"];   // … und mit Musterlösung (Nachtrag 71: zur Argumentationswippe gibt es keine)
const typeName = (type) => (type === "gap" ? "Lückentext" : type === "map" ? "Weltkarte" : type === "photo" ? "Foto oder Zeichnung" : type === "table" ? "Tabelle" :
  type === "wippe" ? "Argumentationswippe" : "Textfeld");
// Nachtrag 71: die drei festen Punkte der Argumentationswippe prüft das Feibeitsblatt immer; dazu höchstens FB_WIPPE.ownPoints eigene
export const FB_CK_WIPPE = "Argumentationswippe: Diese drei Punkte prüft das Feibeitsblatt immer – " + FB_WIPPE_FIXED.map((p) => "„" + p + "“").join(" ") +
  " Hier können Sie bis zu " + FB_WIPPE.ownPoints + " eigene Punkte ergänzen (z. B. ein Argument, das nicht fehlen sollte); die persönliche Gewichtung beurteilt die KI nie. Eine Musterlösung gibt es dazu nicht.";

/* Informationen zur Sachlage und 8 Zeilen Fachbegriff + Erklärung: part = {sachlage, terms: [{t, d}]}, onInput(part) bei jeder Änderung → {el, read()}
   read() → {sachlage, terms, errors, bad} (geprüft wie im Feibeitsblatt; bad = erstes Feld mit Meldung) */
export function fbPartFields(part = {}, onInput = null) {
  const sach = h("textarea", { rows: "4", maxlength: String(FB_CHECK.sachlage), value: part.sachlage || "", class: "fbpart-sachlage" });
  const fs = field("Informationen zur Sachlage", sach, FB_SACHLAGE_HINT);
  const terms = Array.isArray(part.terms) ? part.terms : [];
  const rows = Array.from({ length: FB_CHECK.terms }, (_, k) => {
    const t = h("input", { value: (terms[k] && terms[k].t) || "", maxlength: String(FB_CHECK.term), placeholder: "Fachbegriff", "aria-label": "Fachbegriff " + (k + 1), class: "fbterm-t" });
    const d = h("textarea", { rows: "2", value: (terms[k] && terms[k].d) || "", maxlength: String(FB_CHECK.termText), placeholder: "Erklärung (höchstens vier kurze Sätze)",
      "aria-label": "Erklärung zu Fachbegriff " + (k + 1), class: "fbterm-d" });
    const err = h("p", { class: "small err hidden", id: nid("fbterm-e") });
    t.setAttribute("aria-describedby", err.id); d.setAttribute("aria-describedby", err.id);
    return { t, d, err, el: h("div", { class: "fbterm" }, h("div", { class: "row" }, h("div", { class: "fbterm-tw" }, t), h("div", { class: "grow" }, d)), err) };
  });
  const now = () => ({ sachlage: sach.value, terms: rows.map((r) => ({ t: r.t.value, d: r.d.value })).filter((x) => x.t.trim() || x.d.trim()) });
  if (onInput) for (const el of [sach, ...rows.flatMap((r) => [r.t, r.d])]) el.addEventListener("input", () => onInput(now()));
  const hintId = nid("fbterms-h");
  const el = h("div", { class: "fbpart stack" }, fs.el,
    h("fieldset", { class: "field fbterms", "aria-describedby": hintId }, h("legend", { text: "Fachbegriffe" }), h("p", { class: "hint", id: hintId, text: FB_TERMS_HINT }), ...rows.map((r) => r.el)));
  return {
    el,
    read() {
      const raw = rows.map((r) => ({ t: r.t.value, d: r.d.value })), p = fbSolutionPart(sach.value, raw);
      setErr(fs, p.errors.filter((m) => m.startsWith("Die Informationen")).join(" "));
      let bad = fs.err.textContent ? sach : null;
      rows.forEach((r, k) => {
        const msgs = p.errors.filter((m) => m.startsWith("Fachbegriff " + (k + 1) + " ") || m.startsWith("Fachbegriff " + (k + 1) + ":"));
        r.err.textContent = msgs.join(" "); r.err.classList.toggle("hidden", !msgs.length);
        for (const x of [r.t, r.d]) { if (msgs.length) x.setAttribute("aria-invalid", "true"); else x.removeAttribute("aria-invalid"); }
        if (msgs.length && !bad) bad = r.t.value.trim() ? r.d : r.t;
      });
      return { sachlage: p.sachlage, terms: p.terms, errors: p.errors, bad };
    },
  };
}

/* Punkte der Checkliste je Aufgabe: tasks = [{type, text}] des Blattes, points = Map n → [Punkt] → {el, read()}; read() → {tasks:[{n, points}] (alle Aufgaben),
   errors, bad, open: [n] (Text- und Tabellenaufgaben ohne Punkt)} */
export function checklistFields(tasks, points) {
  const rows = [], el = h("div", { class: "fbck-fields stack" });
  tasks.forEach((t, i) => {
    const n = i + 1;
    if (!CK_TYPES.includes(t.type)) {
      el.append(h("p", { class: "small muted", text: "Aufgabe " + n + " (" + typeName(t.type) + "): keine Checkliste nötig – " + (t.type === "gap" ? "das Feibeitsblatt prüft je Lücke." : "sie prüft sich selbst.") }));
      return;
    }
    const pts = points.get(n) || [];
    const ta = h("textarea", { rows: String(Math.min(9, Math.max(3, pts.length + 1))), value: pts.join("\n"), class: "fbck-points" });
    const f = field("Aufgabe " + n + " (" + typeName(t.type) + ") – " + (t.type === "wippe" ? "eigene Punkte der Checkliste (freiwillig)" : "Punkte der Checkliste") + ", eine Zeile je Punkt", ta,
      t.type === "photo" ? FB_CK_PHOTO : t.type === "wippe" ? FB_CK_WIPPE : null);
    if (t.text) f.el.insertBefore(h("p", { class: "small muted fbck-task", text: "„" + short(t.text, 160) + "“" }), ta);
    rows.push({ n, f, type: t.type }); el.append(f.el);
  });
  return {
    el,
    read() {
      const out = tasks.map((_, i) => ({ n: i + 1, points: [] })), errors = [];
      let bad = null;
      for (const { n, f, type } of rows) {
        const r = fbCheckPoints(f.input.value, "Aufgabe " + n + ": ");
        if (type === "wippe" && r.points.length > FB_WIPPE.ownPoints) r.errors.push("Aufgabe " + n + ": höchstens " + FB_WIPPE.ownPoints + " eigene Punkte.");   // wie das Feibeitsblatt
        out[n - 1].points = r.points; setErr(f, r.errors.join(" "));
        if (r.errors.length) { errors.push(...r.errors); bad = bad || f.input; }
      }
      // Foto: Punkte nur für die Lösungs-PDF; Wippe: KI-Feedback auch ohne eigene Punkte
      return { tasks: out, errors, bad, open: rows.filter((r) => r.type !== "photo" && r.type !== "wippe" && !out[r.n - 1].points.length).map((r) => r.n) };
    },
  };
}
/* Musterlösung je Aufgabe (Text, Tabelle, Foto) + fbPartFields → {el, read()} */
export function solutionFields(tasks, sol) {
  const rows = [], el = h("div", { class: "fbsol-fields stack" });
  const byN = new Map(((sol && sol.tasks) || []).map((t) => [t.n, t.text || ""]));
  tasks.forEach((t, i) => {
    const n = i + 1;
    if (!SOL_TYPES.includes(t.type)) return;
    const ta = h("textarea", { rows: "5", maxlength: String(FB_CHECK.solution), value: byN.get(n) || "", class: "fbsol-text" });
    const f = field("Musterlösung zu Aufgabe " + n + " (" + typeName(t.type) + ")", ta, null);
    if (t.text) f.el.insertBefore(h("p", { class: "small muted fbck-task", text: "„" + short(t.text, 160) + "“" }), ta);
    rows.push({ n, f }); el.append(f.el);
  });
  const part = fbPartFields({ sachlage: (sol && sol.sachlage) || "", terms: (sol && sol.terms) || [] });
  el.append(part.el);
  return {
    el,
    read() {
      const out = tasks.map((_, i) => ({ n: i + 1, text: "" })), errors = [];
      let bad = null;
      for (const { n, f } of rows) {
        const r = fbModelSolution(f.input.value, "Aufgabe " + n + ": ");
        out[n - 1].text = r.text; setErr(f, r.errors.join(" "));
        if (r.errors.length) { errors.push(...r.errors); bad = bad || f.input; }
      }
      const p = part.read();
      return { part: { tasks: out, sachlage: p.sachlage, terms: p.terms }, errors: errors.concat(p.errors), bad: bad || p.bad };
    },
  };
}

// Aufgaben des Blattes (Art und reiner Text) – für Beschriftungen und welche Aufgaben eine Checkliste haben
async function sheetTasks(fb, code) {
  const r = await fb.getSheet(code), list = r && r.sheet && Array.isArray(r.sheet.tasks) ? r.sheet.tasks : [];
  return list.map((t) => ({ type: String((t && t.answer && t.answer.type) || "text"), text: String((t && t.text) || "") }));
}
const pointsMap = (ck) => new Map(((ck && ck.tasks) || []).filter((t) => t && Number.isInteger(t.n)).map((t) => [t.n, Array.isArray(t.points) ? t.points : []]));
// bestätigte Punkte gelten, wo es welche gibt; sonst der Vorschlag
const mergePoints = (fin, draft) => { const a = pointsMap(fin), b = pointsMap(draft); for (const [n, p] of b) if (!(a.get(n) || []).length) a.set(n, p); return a; };
function mergeSolution(fin, draft) {
  if (!fin) return draft || null;
  if (!draft) return fin;
  const dn = new Map((draft.tasks || []).map((t) => [t.n, t.text || ""]));
  return { tasks: (fin.tasks || []).map((t) => ({ n: t.n, text: t.text || dn.get(t.n) || "" })), sachlage: fin.sachlage || draft.sachlage || "",
    terms: (fin.terms || []).length ? fin.terms : draft.terms || [] };
}

/* ---------- Die Schritte „Checkliste bestätigen“ und „Lösungsteil bestätigen“ ----------
 * opt: {grade (Jahrgangsstufe der Lerngruppe), ai (Entwurf von einer KI – gilt für Punkte aus dem Entwurf), ck: "ok"|"open"|"error"|"none", ckError, open: [n]
 * (bekannte Aufgaben ohne Punkte) bzw. ckOpen (nur die Zahl, aus der Übersicht), points: Map n → [Punkt] aus dem Entwurf (nach einem gescheiterten Übertragen),
 * sol: "ok"|"error"|"none", solError, part: Lösungsteil aus dem Entwurf, ckDoneText (statt „Checkliste bestätigt …“, z. B. bei einem Blatt nur mit Lückentexten),
 * by ("claude", wenn der Entwurf von Claude stammt – gilt wie ai nur für Punkte und Lösungsteil aus dem Entwurf), onChecklist(), onSolution()} → Element. Zuerst die Checkliste (ohne sie kein KI-Feedback
 * zu Text- und Tabellenaufgaben), danach der Lösungsteil. Gescheitertes bleibt ruhig stehen – Vorschlagen und Bestätigen lassen sich wiederholen. */
export function fbCheckSteps(fb, code, opt = {}) {
  // eine schon bestätigte Fassung von Claude bleibt „von Claude“, wenn die Lehrkraft sie hier nur ändert; ein Vorschlag der KI des Feibeitsblatts nie
  const byOf = (fin) => (fin && fin.ai && fin.by === "claude" ? "claude" : "");
  const grade = fbGrade(opt.grade);
  let ckState = opt.ck || "none", solState = opt.sol || "none";
  const ckSec = h("section", { class: "fbck-step", "aria-label": "Checkliste" }), solSec = h("section", { class: "fbck-step", "aria-label": "Lösungsteil" });
  let tasksP = null;
  const tasksOf = () => (tasksP ||= sheetTasks(fb, code).catch((e) => { tasksP = null; throw e; }));
  const openNote = () => {
    if (ckState === "error") return h("div", { class: "notice warn", text: "Die Checkliste aus dem Entwurf ließ sich nicht ins Feibeitsblatt übertragen: " + (opt.ckError || "unbekannter Fehler.") + " Prüfen Sie sie hier und bestätigen Sie sie erneut." });
    if (ckState === "open" && (opt.open || []).length) return h("div", { class: "notice warn", text: "Zu " + fbTaskList(opt.open) + " fehlt noch die Checkliste – dort gibt es kein KI-Feedback, bis Sie sie bestätigen." });
    if (ckState === "open" && opt.ckOpen) return h("div", { class: "notice warn", text: "Zu " + (opt.ckOpen === 1 ? "einer Text- bzw. Tabellenaufgabe" : opt.ckOpen + " Text- bzw. Tabellenaufgaben") + " fehlt noch die Checkliste – dort gibt es kein KI-Feedback, bis Sie sie bestätigen." });
    return null;
  };
  const doneLine = (text) => h("p", { class: "fbck-done", tabindex: "-1" }, h("span", { class: "ok" }, icon("check"), text));

  function paintCk(focusDone = false, doneText = "") {
    clear(ckSec);
    if (ckState === "ok") {
      const line = doneLine(doneText || opt.ckDoneText || "Checkliste bestätigt – die Grundlage des KI-Feedbacks.");
      ckSec.append(h("h3", { text: "Checkliste" }), line);
      if (focusDone) line.focus();
      return;
    }
    const stat = h("p", { class: "small", role: "status" }), slot = h("div");
    // Nachtrag 67: Claude schreibt Checkliste und Lösungsteil (eigene Seite, neuer Tab); die KI des Feibeitsblatts nur als Notlösung
    const claude = h("a", { class: "btn primary fbck-claude", href: fbReviseHref(code), target: "_blank", rel: "noopener" }, FB_CLAUDE_BTN);
    const propose = h("button", { class: "btn ghost", type: "button" }, "Notlösung: von der KI des Feibeitsblatts vorschlagen lassen");
    const self = h("button", { class: "btn ghost", type: "button" }, "Checkliste selbst schreiben");
    const bar = h("div", { class: "row" }, claude, propose, self);
    ckSec.append(h("h3", { text: "Checkliste bestätigen" }), h("p", { class: "small", text: FB_CK_WHY }), h("p", { class: "small", text: FB_CLAUDE_WHY }), ...[openNote()].filter(Boolean), bar, stat, slot);
    // Editor: Punkte (bestätigte vor vorgeschlagenen), ai = geht auf einen Vorschlag einer KI zurück
    const editor = async (points, ai, by = "") => {
      const tasks = await tasksOf();
      const fields = checklistFields(tasks, points);
      const save = h("button", { class: "btn primary", type: "button" }, "Checkliste bestätigen");
      save.addEventListener("click", () => busy(save, async () => {
        const r = fields.read();
        if (r.errors.length) { stat.textContent = "Bitte prüfen: " + r.errors[0]; if (r.bad) r.bad.focus(); return; }
        stat.textContent = "";
        try { await fb.checklistSave(code, ai, r.tasks, grade, ai ? by : ""); }
        catch (e) { stat.textContent = "Die Checkliste ließ sich nicht speichern: " + errText(e) + ". Bitte erneut versuchen."; return; }
        ckState = "ok";
        toast("Checkliste bestätigt – Grundlage des KI-Feedbacks; das Notfall-Feibeitsblatt bekommt den QR-Code dazu.", "ok");
        paintCk(true, r.open.length ? "Checkliste bestätigt. Zu " + fbTaskList(r.open) + " gibt es keine Punkte – dort gibt es kein KI-Feedback." : "");
        paintSol();
        if (opt.onChecklist) opt.onChecklist();
      }, "Wird bestätigt …"));
      bar.classList.add("hidden");
      clear(slot).append(fields.el, h("div", { class: "row" }, save));
      const first = slot.querySelector("textarea"); if (first) first.focus();
    };
    // Vorschlag der KI: einmal neu (force), wenn schon eine bestätigte Checkliste da ist (sonst liefert das Feibeitsblatt nur sie zurück); fehlende Punkte füllt der Vorschlag
    propose.addEventListener("click", () => busy(propose, async () => {
      stat.textContent = "";
      let fin = null;
      try { const g = await fb.checklistGet(code); fin = g && g.checklist && g.checklist.final; } catch {}
      try {
        const r = await fb.checklistPropose(code, !!fin, grade);
        const final = r.final || fin;
        await editor(mergePoints(final, r.draft), !!((r.draft && r.draft.ai) || (final && final.ai)));
        stat.textContent = r.noAi ? "Dieses Blatt hat keine Aufgabe, zu der die KI eine Checkliste vorschlägt." : "Vorschlag der KI des Feibeitsblatts (Notlösung, nicht Claude) – bitte prüfen und ändern, dann bestätigen.";
      } catch (e) {
        stat.textContent = "Die KI konnte gerade keine Checkliste vorschlagen: " + errText(e) + ". Sie können die Punkte selbst schreiben oder es später erneut versuchen.";
        try { await editor(mergePoints(fin, null), !!(fin && fin.ai), byOf(fin)); } catch (e2) { stat.textContent = "Das Feibeitsblatt ließ sich gerade nicht laden: " + errText(e2) + "."; }
      }
    }, "Die KI schlägt vor …"));
    self.addEventListener("click", () => busy(self, async () => {
      let fin = null;
      try { const g = await fb.checklistGet(code); fin = g && g.checklist && g.checklist.final; } catch {}
      try { await editor(mergePoints(fin, null), !!(fin && fin.ai), byOf(fin)); } catch (e) { stat.textContent = "Das Feibeitsblatt ließ sich gerade nicht laden: " + errText(e) + "."; }
    }, "Lade …"));
    // nach einem gescheiterten Übertragen: die Punkte aus dem Entwurf gleich zum erneuten Bestätigen
    if (ckState === "error" && opt.points) editor(opt.points, !!opt.ai, opt.by).catch((e) => { stat.textContent = "Das Feibeitsblatt ließ sich gerade nicht laden: " + errText(e) + "."; });
  }

  function paintSol(focusDone = false) {
    clear(solSec);
    if (ckState !== "ok" && ckState !== "open") {   // ohne (bestätigte) Checkliste zuerst sie – der Lösungsteil baut auf ihr auf
      solSec.append(h("p", { class: "small muted", text: "Danach: Lösungsteil – Musterlösung je Aufgabe, Informationen zur Sachlage und Fachbegriffe für die Lösungs-PDF der Schüler:innen." }));
      return;
    }
    if (solState === "ok") {
      const line = doneLine("Lösungsteil bestätigt – er steht nach der Abgabe in der Lösungs-PDF.");
      solSec.append(h("h3", { text: "Lösungsteil" }), line);
      if (focusDone) line.focus();
      return;
    }
    const stat = h("p", { class: "small", role: "status" }), slot = h("div");
    const claude = h("a", { class: "btn primary fbck-claude", href: fbReviseHref(code), target: "_blank", rel: "noopener" }, FB_CLAUDE_BTN);
    const propose = h("button", { class: "btn ghost", type: "button" }, "Notlösung: von der KI des Feibeitsblatts vorschlagen lassen");
    const self = h("button", { class: "btn ghost", type: "button" }, "Lösungsteil selbst schreiben");
    const bar = h("div", { class: "row" }, claude, propose, self);
    solSec.append(h("h3", { text: "Lösungsteil bestätigen" }), h("p", { class: "small", text: FB_SOL_WHY }),
      ...(solState === "error" ? [h("div", { class: "notice warn", text: "Der Lösungsteil aus dem Entwurf ließ sich nicht ins Feibeitsblatt übertragen: " + (opt.solError || "unbekannter Fehler.") +
        (opt.solError === FB_SOL_OLD ? "" : " Prüfen Sie ihn hier und bestätigen Sie ihn erneut.") })] : []), bar, stat, slot);
    if (solState === "error" && opt.solError === FB_SOL_OLD) { bar.classList.add("hidden"); return; }
    const editor = async (sol, ai, by = "") => {
      const tasks = await tasksOf();
      const fields = solutionFields(tasks, sol);
      const save = h("button", { class: "btn primary", type: "button" }, "Lösungsteil bestätigen");
      save.addEventListener("click", () => busy(save, async () => {
        const r = fields.read();
        if (r.errors.length) { stat.textContent = "Bitte prüfen: " + r.errors[0]; if (r.bad) r.bad.focus(); return; }
        stat.textContent = "";
        try { await fb.solutionSave(code, ai, r.part, ai ? by : ""); }
        catch (e) { stat.textContent = e && e.status === 404 ? FB_SOL_OLD : "Der Lösungsteil ließ sich nicht speichern: " + errText(e) + ". Bitte erneut versuchen."; return; }
        solState = "ok";
        toast("Lösungsteil bestätigt – er steht nach der Abgabe in der Lösungs-PDF.", "ok");
        paintSol(true);
        if (opt.onSolution) opt.onSolution();
      }, "Wird bestätigt …"));
      bar.classList.add("hidden");
      clear(slot).append(fields.el, h("div", { class: "row" }, save));
      const first = slot.querySelector("textarea"); if (first) first.focus();
    };
    const loadFinal = async () => { try { const g = await fb.solutionGet(code); return g && g.solution && g.solution.final; } catch (e) { if (e && e.status === 404) throw e; return null; } };
    propose.addEventListener("click", () => busy(propose, async () => {
      stat.textContent = "";
      let fin = null;
      try { fin = await loadFinal(); } catch (e) { stat.textContent = FB_SOL_OLD; return; }
      try {
        const r = await fb.solutionPropose(code, !!fin, grade);
        const final = r.final || fin;
        await editor(mergeSolution(final, r.draft), !!((r.draft && r.draft.ai) || (final && final.ai)));
        stat.textContent = "Vorschlag der KI des Feibeitsblatts (Notlösung, nicht Claude) – bitte prüfen und ändern, dann bestätigen.";
      } catch (e) {
        if (e && e.status === 404) { stat.textContent = FB_SOL_OLD; return; }
        stat.textContent = "Die KI konnte gerade keinen Lösungsteil vorschlagen: " + errText(e) + ". Sie können ihn selbst schreiben oder es später erneut versuchen.";
        try { await editor(fin, !!(fin && fin.ai), byOf(fin)); } catch (e2) { stat.textContent = "Das Feibeitsblatt ließ sich gerade nicht laden: " + errText(e2) + "."; }
      }
    }, "Die KI schlägt vor …"));
    self.addEventListener("click", () => busy(self, async () => {
      let fin = null;
      try { fin = await loadFinal(); } catch { stat.textContent = FB_SOL_OLD; return; }
      try { await editor(fin, !!(fin && fin.ai), byOf(fin)); } catch (e) { stat.textContent = "Das Feibeitsblatt ließ sich gerade nicht laden: " + errText(e) + "."; }
    }, "Lade …"));
    if (solState === "error" && opt.part) editor(opt.part, !!opt.ai, opt.by).catch((e) => { stat.textContent = "Das Feibeitsblatt ließ sich gerade nicht laden: " + errText(e) + "."; });
  }

  paintCk(); paintSol();
  return h("div", { class: "fbck stack" }, ckSec, solSec);
}
