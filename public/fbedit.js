// fbedit.js – Ein veröffentlichtes Feibeitsblatt mit Claude ändern (Nachtrag 71, Wunsch der Lehrkraft vom 08.12.2026). Seite #/lk/feibeitsblatt/<Code>/aendern
// (fbrevise.js mit mode „edit“), Freigabe eines Wunsches aus dem Planungschat (auch auf der Sitzungsseite) und das Veröffentlichen im Browser der Lehrkraft:
//   1. Wunsch → Schnappschuss mode „edit“ (Stand sv) als Überarbeitung, Prompt für claude.ai – oder Claude hat im Planungschat request_feibeitsblatt_edit benutzt
//      (status „requested“): „Blatt für Claude freigeben“ liest das Blatt und gibt es frei (POST …/release);
//   2. Claude speichert die neue Fassung (save_feibeitsblatt_edit) → hier Aufgabe für Aufgabe prüfen (neu, geändert, verschoben, entfernt), Checkliste und
//      Lösungsteil bestätigen;
//   3. „Änderungen live veröffentlichen“ (publishEdit): Blatt neu lesen (Stand gleich?), Bilder und PDF-Dateien vorbereiten, Bearbeitung beginnen (Sperre, Lebenszeichen
//      alle 30 s), hochladen (task 0, edit = Kennung), PUT der neuen Fassung, dann Checkliste und Lösungsteil mit sheetVersion. Die Sperre gilt nur Sekunden; bei
//      jedem Fehler vor dem Veröffentlichen wird sie wieder aufgehoben (auch beim Schließen des Tabs: keepalive).
// Inhalte des Blattes und von Claude nur per textContent bzw. value – nie innerHTML.
import { h, clear, toast, errToast, busy, confirmDialog, icon, nn, apiUrl } from "./ui.js";
import { T, tapi } from "./teacher.js";
import { formatCode, FB_CHECK, FB_MEDIA, fbGrade } from "./shared.js";
import { revSnapshot, revGradeLabel, REV, REV_TYPE_NAME } from "./fbrevise-lib.js";
import { revEditDiff, revEditConfirm, revEditUploads, revEditBody, revEditPrompt, mergeChecklist, mergeSolution, answerName, editListOf, EditError } from "./fbedit-lib.js";
import { checklistFields, solutionFields, fbTaskList, fbEditHref } from "./fbcheck.js";
import { problemOf, prepareImage, isPdfBytes, b64Of, chunksOf, partOf } from "./fbmedia.js";
import { claudeHandoff } from "./claude.js";

export const EDIT_TITLE = "Feibeitsblatt mit Claude ändern";
export const EDIT_INTRO = "Claude ändert Ihr veröffentlichtes Feibeitsblatt nach Ihrem Wunsch – Aufgaben umformulieren, umstellen, ergänzen oder entfernen, Material, Antwortart, " +
  "Infokästen, Videos und Bilder – und schreibt zu neuen und geänderten Aufgaben Checkliste und Musterlösung. Sie prüfen jede Änderung hier und veröffentlichen sie mit einem " +
  "Klick; vorher ändert sich im Feibeitsblatt nichts.";
export const EDIT_OLD_FB = "Ihr Feibeitsblatt kennt das Ändern veröffentlichter Blätter noch nicht (ältere Version) – bitte aktualisieren Sie das Feibeitsblatt.";
export { fbEditHref };
const EDIT_CHANGED = "Das Feibeitsblatt wurde seit Claudes Vorschlag geändert – der Vorschlag passt nicht mehr. Bitte lassen Sie Claude das Blatt neu ändern.";
export const EDIT_HEARTBEAT_MS = 30000;
const errText = (e) => String((e && e.message) || e || "unbekannter Fehler").replace(/[.\s]+$/, "");
const hexOf = (u8) => Array.from(u8, (x) => x.toString(16).padStart(2, "0")).join("");
export const newEditToken = () => hexOf(crypto.getRandomValues(new Uint8Array(16)));
// Kennung eines Uploads dieser Bearbeitung: dieselbe bei einer Wiederholung (das Feibeitsblatt antwortet dann mit existing), neu bei jeder neuen Bearbeitung
async function uploadId(code, token, key) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("unterricks-edit|" + code + "|" + token + "|" + key));
  return hexOf(new Uint8Array(d).slice(0, 8));
}
// **fett** und [Linktext](Adresse) aus Claudes Schreibweise für Beschriftungen entfernen
const plain = (s) => String(s || "").replace(/\[([^\]\n]*)\]\((https?:\/\/[^)\s]+)\)/g, "$1").replace(/\*\*/g, "");
const short = (s, n) => { const t = plain(s).replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

/* ---------- Schnappschuss zum Freigeben bzw. Anlegen (Blatt, Checkliste, Lösungsteil frisch aus dem Feibeitsblatt) ---------- */
export async function editSnapshot(fb, code, grade) {
  const [sh, ck, so] = await Promise.all([fb.getSheet(code), fb.checklistGet(code), fb.solutionGet(code).catch((e) => { if (e && e.status === 404) return { solution: null }; throw e; })]);
  const sheet = sh.sheet || {};
  if (!Number.isSafeInteger(sheet.version)) throw new EditError(EDIT_OLD_FB, "edit_unsupported");
  const data = revSnapshot({ ...sheet, code }, ck.checklist || null, so.solution || null, grade, "edit");
  if (!data) throw new EditError("Das Blatt hat keine Aufgaben.", "bad_sheet");
  return data;
}
/* „Blatt für Claude freigeben“ (Wunsch aus dem Planungschat) → die freigegebene Überarbeitung */
export async function releaseRevision(fb, rev, grade) {
  const data = await editSnapshot(fb, rev.code, grade);
  return (await tapi("POST", "/api/teacher/fb-revisions/" + rev.id + "/release", { body: { data } })).revision;
}

/* ---------- Veröffentlichen ----------
 * opt: {code, rev (proposed, mode edit), ck: {tasks, wanted} | null, sol: {part, wanted} | null, grade, files(lessonId) → Dateien der Sitzung, blobOf(file) → Blob,
 *       onStep(text), takeOver() → true/false (eine andere Bearbeitung übernehmen?), live() → false, wenn die Seite verlassen wurde}
 * → {version, title, notes: [Hinweise zu Checkliste/Lösungsteil]}; wirft EditError bzw. den Fehler des Feibeitsblatts (dann ist nichts veröffentlicht) */
export async function publishEdit(fb, opt) {
  const { code, rev, onStep = () => {}, live = () => true } = opt, d = rev.data, res = rev.result;
  const stop = () => { if (!live()) throw new EditError("Abgebrochen – nichts veröffentlicht.", "aborted"); };
  onStep("Lese das Feibeitsblatt …");
  const sheet = (await fb.getSheet(code)).sheet || {};
  if (!Number.isSafeInteger(sheet.version)) throw new EditError(EDIT_OLD_FB, "edit_unsupported");
  if (sheet.version !== d.sv) throw new EditError(EDIT_CHANGED, "edit_changed");
  // Bilder und PDF-Dateien vorbereiten – vor der Sperre (ein Fehler hier sperrt nichts)
  const ups = revEditUploads(sheet, res), prepared = [];
  let byId = null;
  for (const [k, u] of ups.entries()) {
    stop();
    onStep("Bereite " + (k + 1) + " von " + ups.length + " vor: „" + u.name + "“ …");
    if (u.source) {   // Bild des Blattes mit neuer Anzeigeart bzw. Beschreibung: dieselben Bytes noch einmal
      const img = await fb.image(code, u.source);
      prepared.push({ ...u, data: String(img.data || "") });
      continue;
    }
    if (!byId) {
      if (!res.lesson) throw new EditError("„" + u.name + "“ (Aufgabe " + (u.j + 1) + "): Die Sitzung mit dieser Datei ist unbekannt – bitte lassen Sie Claude die Datei erneut angeben.", "media_problem");
      byId = new Map(((await opt.files(res.lesson)) || []).map((f) => [f.id, f]));
    }
    const f = byId.get(u.file), p = problemOf(u.kind, f);
    if (p) throw new EditError("„" + (f ? f.name : u.name) + "“ (Aufgabe " + (u.j + 1) + "): " + p, "media_problem");
    const blob = await opt.blobOf(f);
    if (u.kind === "image") prepared.push({ ...u, name: f.name, data: (await prepareImage(blob, f.name)).data });
    else {
      const u8 = new Uint8Array(await blob.arrayBuffer());
      if (!isPdfBytes(u8)) throw new EditError("„" + f.name + "“ ist keine lesbare PDF-Datei.", "media_problem");
      if (u8.length > FB_MEDIA.fileBytes) throw new EditError("„" + f.name + "“ ist zu groß für das Feibeitsblatt (höchstens 6 MB je PDF-Datei).", "media_problem");
      prepared.push({ ...u, name: f.name, u8 });
    }
  }
  const body0 = revEditBody(sheet, res, new Map(prepared.map((u) => [u.key, "0".repeat(16)])));   // prüft vorab (z. B. zu viele Infokästen), bevor gesperrt wird
  stop();
  // Bearbeitung beginnen (Sperre)
  const token = newEditToken();
  onStep("Sperre das Feibeitsblatt für die Bearbeitung …");
  try { await fb.editStart(code, token, d.sv); }
  catch (e) {
    if (e && e.code === "edit_busy") {
      if (!(await opt.takeOver())) throw new EditError("Nichts veröffentlicht – das Feibeitsblatt wird gerade in einem anderen Fenster oder auf einem anderen Gerät bearbeitet.", "edit_busy");
      stop();
      await fb.editStart(code, token, d.sv, true);
    } else if (e && e.code === "edit_changed") throw new EditError(EDIT_CHANGED, "edit_changed");
    else if (e && (e.status === 404 || e.status === 405)) throw new EditError(EDIT_OLD_FB, "edit_unsupported");
    else throw e;
  }
  let lost = null, published = false;
  const beat = setInterval(() => { fb.editStart(code, token, d.sv).catch((e) => { if (e && (e.code === "edit_changed" || e.code === "edit_busy")) lost = e; }); }, EDIT_HEARTBEAT_MS);
  const release = () => { if (!published) fb.editCancel(code, token, true).catch(() => {}); };
  window.addEventListener("pagehide", release);
  let r;
  try {
    const ids = new Map();
    for (const [k, u] of prepared.entries()) {
      stop();
      if (lost) throw lost;
      const id = await uploadId(code, token, u.key), head = "Übertrage " + (k + 1) + " von " + prepared.length + ": „" + u.name + "“";
      if (u.kind === "image") {
        onStep(head + " …");
        await fb.uploadImage(code, { id, task: 0, edit: token, mode: u.mode === "thumb" ? "thumb" : "inline", alt: u.alt || "", data: u.data });
      } else {
        const chunks = chunksOf(u.u8.length);
        for (let n = 0; n < chunks; n++) {
          onStep(head + (chunks > 1 ? " (Teil " + (n + 1) + " von " + chunks + ")" : "") + " …");
          const x = await fb.uploadFilePart(code, { id, task: 0, edit: token, name: u.name, bytes: u.u8.length, chunks, n, data: b64Of(partOf(u.u8, n)) });
          if (n === chunks - 1 && x && x.file && x.file.complete === false) throw new EditError("„" + u.name + "“ kam nicht vollständig an – bitte erneut veröffentlichen.", "media_missing");
        }
      }
      ids.set(u.key, id);
    }
    stop();
    if (lost) throw lost;
    const body = revEditBody(sheet, res, ids);
    onStep("Veröffentliche die neue Fassung …");
    r = await fb.publishSheet(code, { token, version: d.sv, title: body.title, tasks: body.tasks });
    published = true;
    r.title = r.title || body0.title;
  } catch (e) {
    if (!published) fb.editCancel(code, token).catch(() => {});   // Sperre und Uploads dieser Bearbeitung wieder weg
    if (e && e.code === "edit_changed") throw new EditError(EDIT_CHANGED, "edit_changed");
    throw e;
  } finally { clearInterval(beat); window.removeEventListener("pagehide", release); }
  // Checkliste und Lösungsteil zum neuen Stand (die Nummern gehören zu r.version)
  const notes = [], v = Number.isSafeInteger(r.version) ? r.version : null;
  const ckNeed = opt.ck && (opt.ck.wanted || (Array.isArray(r.ckStale) && r.ckStale.length > 0));
  if (ckNeed) {
    onStep("Bestätige die Checkliste …");
    try { await fb.checklistSave(code, true, opt.ck.tasks, opt.grade, "claude", v); }
    catch (e) { notes.push("Die Checkliste ließ sich nicht bestätigen: " + errText(e) + ". Bitte bestätigen Sie sie unter „Checkliste und Musterlösungen mit Claude“ oder im Feibeitsblatt."); }
  }
  const solNeed = opt.sol && (opt.sol.wanted || (Array.isArray(r.solStale) && r.solStale.length > 0));
  if (solNeed) {
    onStep("Bestätige den Lösungsteil …");
    try { await fb.solutionSave(code, true, opt.sol.part, "claude", v); }
    catch (e) { if (!(e && e.status === 404)) notes.push("Der Lösungsteil ließ sich nicht bestätigen: " + errText(e) + "."); }
  }
  return { version: v, title: r.title, notes, added: r.added || [], changed: r.changed || [], removed: r.removed || [] };
}

/* ---------- Seite (Teil von fbrevise.js) ----------
 * ctx: {code, fb, S (sheet, ck, sol, solOld, rev, klassGrade), paint(focus?), reload(), live(), refreshRevision(manual)} → Abschnitte der Seite */
export function editSections(ctx) {
  const { S } = ctx, rev = S.rev;
  if (!Number.isSafeInteger(S.sheet.version)) return [h("div", { class: "notice warn", text: EDIT_OLD_FB })];
  const out = [];
  if (S.sheet.editUntil) out.push(h("div", { class: "notice warn", text: "Das Blatt wird gerade im Feibeitsblatt bearbeitet (anderes Fenster oder Gerät). Claudes Änderungen veröffentlichen Sie am besten, wenn diese Bearbeitung abgeschlossen ist." }));
  if (rev && rev.status === "requested") out.push(releaseSection(ctx));
  else if (rev && rev.status === "proposed" && rev.result) out.push(reviewSection(ctx), askSection(ctx));
  else out.push(askSection(ctx));
  return out;
}
function gradeSelect(id, g0) {
  return h("select", { id }, h("option", { value: "", text: "Bitte wählen …" }),
    Array.from({ length: FB_CHECK.gradeMax - FB_CHECK.gradeMin + 1 }, (_, k) => FB_CHECK.gradeMin + k).map((g) => h("option", { value: String(g), selected: g === g0 ? true : null, text: revGradeLabel(g) })));
}
const gradeOf = (S) => fbGrade(S.ck && S.ck.final && S.ck.final.grade) || fbGrade(S.ck && S.ck.draft && S.ck.draft.grade) || S.klassGrade;
const promptHandoff = (rev, after) => claudeHandoff({ title: EDIT_TITLE, intro: "Claude liest „" + rev.data.title + "“ über den Connector, ändert es nach Ihrem Wunsch und speichert die neue Fassung in Unterricks. " +
  "Danach prüfen und veröffentlichen Sie die Änderungen auf dieser Seite.", prompt: () => revEditPrompt(rev.id, rev.data),
  after: after || "Wenn Claude gespeichert hat, kommen Sie auf diese Seite zurück – sie zeigt die neue Fassung dann zum Prüfen und Veröffentlichen." });
function dropButton(ctx, label, what) {
  return h("button", { class: "btn ghost", type: "button", onclick: async () => {
    if (!(await confirmDialog(label + "?", what, "Verwerfen", true))) return;
    try { await tapi("DELETE", "/api/teacher/fb-revisions/" + ctx.S.rev.id); ctx.S.rev = null; ctx.S.waiting = false; ctx.paint(); } catch (e) { errToast(e); return; }
    // der Knopf ist mit dem Abschnitt verschwunden – der Fokus geht zum Wunsch an Claude, der jetzt wieder oben steht
    setTimeout(() => { const w = document.getElementById("fbedit-wish"); if (w && w.isConnected) w.focus(); }, 0);
  } }, label);
}

/* Wunsch an Claude (neu, oder nach einem Vorschlag „Neu mit Claude ändern“) */
function askSection(ctx) {
  const { S } = ctx, waiting = S.rev && S.rev.status === "open";
  const grade = gradeSelect("fbedit-grade", gradeOf(S));
  const wish = h("textarea", { id: "fbedit-wish", rows: "4", maxlength: String(REV.wish), placeholder: "z. B. „Aufgabe 2 als Lückentext, eine Aufgabe zur Karikatur M3 ergänzen, Aufgabe 4 streichen.“" });
  const err = h("p", { class: "err", role: "alert" });
  const btn = h("button", { class: "btn primary", type: "button", id: "fbedit-go" }, "Mit Claude ändern");
  btn.addEventListener("click", () => busy(btn, async () => {
    err.textContent = "";
    const g = fbGrade(Number(grade.value));
    if (!g) { err.textContent = "Bitte wählen Sie die Jahrgangsstufe der Lerngruppe – Claude schreibt Checklisten und Musterlösungen danach altersgemäß."; grade.focus(); return; }
    if (!wish.value.trim()) { err.textContent = "Bitte beschreiben Sie, was Claude am Blatt ändern soll."; wish.focus(); return; }
    let rev;
    try {
      const data = revSnapshot({ ...S.sheet, code: ctx.code }, S.ck, S.sol, g, "edit");
      if (!data) throw new Error("Das Blatt hat keine Aufgaben");
      data.wish = wish.value;
      rev = (await tapi("POST", "/api/teacher/fb-revisions", { body: { data } })).revision;
    } catch (e) { err.textContent = "Die Änderung ließ sich nicht anlegen: " + errText(e) + "."; return; }
    S.rev = rev; S.waiting = true;
    promptHandoff(rev);
    ctx.paint();
  }, "Wird vorbereitet …"));
  return h("section", { class: "card fbedit-ask", "aria-labelledby": "fbedit-ask-h" },
    h("h2", { id: "fbedit-ask-h", text: S.rev && S.rev.status === "proposed" ? "Neu mit Claude ändern" : "Was soll Claude ändern?" }),
    waiting ? h("div", { class: "notice fbedit-wait" }, h("p", { class: "small", text: "Claude hat zu dieser Änderung noch keine neue Fassung gespeichert. Ist der Chat in claude.ai fertig, sieht diese Seite beim Zurückkehren nach – oder:" }),
      h("div", { class: "row" }, h("button", { class: "btn", type: "button", id: "fbedit-check", onclick: (e) => busy(e.currentTarget, () => ctx.refreshRevision(true), "Sehe nach …") }, "Nach Claudes Vorschlag sehen"),
        h("button", { class: "btn ghost", type: "button", onclick: () => promptHandoff(S.rev) }, "Prompt erneut kopieren"), dropButton(ctx, "Änderung verwerfen", "Die Änderung wird gelöscht; Claude kann sie danach nicht mehr speichern. Im Feibeitsblatt ändert sich nichts."))) : null,
    h("div", { class: "field" }, h("label", { for: "fbedit-wish", text: "Ihr Wunsch an Claude" }), wish,
      h("p", { class: "hint", text: "Claude kann Aufgaben umformulieren, umstellen, ergänzen oder entfernen, Material, Antwortart (Textfeld, Tabelle, Lückentext, Foto), Infokästen, YouTube-Videos und Bilder ändern und Bilder bzw. PDF-Dateien der verknüpften Sitzung einbauen. Weltkarte und Argumentationswippe lassen sich nur verschieben oder entfernen." })),
    h("div", { class: "field" }, h("label", { for: "fbedit-grade", text: "Jahrgangsstufe der Lerngruppe" }), grade),
    err, h("div", { class: "row" }, btn));
}

/* Wunsch aus dem Planungschat: „Blatt für Claude freigeben“ */
function releaseSection(ctx) {
  const { S } = ctx, rev = S.rev, req = rev.request || {};
  const grade = gradeSelect("fbedit-rel-grade", gradeOf(S));
  const err = h("p", { class: "err", role: "alert" });
  const btn = h("button", { class: "btn primary", type: "button", id: "fbedit-release" }, "Blatt für Claude freigeben");
  btn.addEventListener("click", () => busy(btn, async () => {
    err.textContent = "";
    const g = fbGrade(Number(grade.value));
    if (!g) { err.textContent = "Bitte wählen Sie die Jahrgangsstufe der Lerngruppe."; grade.focus(); return; }
    try { S.rev = await releaseRevision(ctx.fb, rev, g); }
    catch (e) { err.textContent = "Das Blatt ließ sich nicht freigeben: " + errText(e) + "."; return; }
    S.waiting = S.rev.status === "open";
    ctx.paint();
    toast("Freigegeben – sagen Sie Claude im Chat Bescheid, dann liest Claude das Blatt und schlägt die neue Fassung vor.", "ok", 7000);
  }, "Lese das Blatt …"));
  return h("section", { class: "card fbedit-release", "aria-labelledby": "fbedit-rel-h" },
    h("h2", { id: "fbedit-rel-h", text: "Claude möchte dieses Blatt ändern" }),
    h("p", { class: "small", text: "Im Planungschat hat Claude vorgeschlagen, „" + (req.title || S.sheet.title) + "“ zu ändern:" }),
    h("blockquote", { class: "fbedit-wish", text: req.wish || "" }),
    h("p", { class: "small", text: "Mit „Blatt für Claude freigeben“ liest Unterricks das Blatt aus dem Feibeitsblatt (Aufgaben, Material, Checkliste, Lösungsteil – keine Abgaben) und gibt es Claude zum Lesen frei. " +
      "Geändert wird erst, wenn Sie Claudes Vorschlag hier geprüft und veröffentlicht haben." }),
    h("div", { class: "field" }, h("label", { for: "fbedit-rel-grade", text: "Jahrgangsstufe der Lerngruppe" }), grade),
    err, h("div", { class: "row" }, btn, dropButton(ctx, "Wunsch verwerfen", "Claudes Wunsch wird gelöscht; Claude kann das Blatt danach nicht lesen. Im Feibeitsblatt ändert sich nichts.")));
}

/* Claudes neue Fassung prüfen und veröffentlichen */
function reviewSection(ctx) {
  const { S, code, fb } = ctx, rev = S.rev, d = rev.data, res = rev.result;
  const diff = revEditDiff(d, res), conf = revEditConfirm(d, res, diff), byTid = new Map(d.tasks.map((t) => [t.tid, t]));
  const outdated = S.sheet.version !== d.sv;
  const types = diff.tasks.map((t) => t.type);
  const textOf = (x) => (x.text != null ? x.text : x.from ? byTid.get(x.from).text : "");
  // Checkliste und Lösungsteil: Claudes Punkte bzw. Musterlösung, sonst die bisher bestätigten der Aufgabe (nach der neuen Nummer)
  const oldCk = new Map(((d.current && d.current.checklist) || []).map((t) => [t.n, t.points])), oldSol = d.current && d.current.solution;
  const oldSolBy = new Map(((oldSol && oldSol.tasks) || []).map((t) => [t.n, t.text]));
  const ckTasks = mergeChecklist(types, { tasks: diff.tasks.filter((t) => t.from).map((t) => ({ n: t.n, points: oldCk.get(t.from) || [] })) },
    new Map(res.tasks.map((x, j) => [j + 1, x.points]).filter(([, p]) => p && p.length)));
  const solPart = mergeSolution(types, { tasks: diff.tasks.filter((t) => t.from).map((t) => ({ n: t.n, text: oldSolBy.get(t.from) || "" })), sachlage: oldSol && oldSol.sachlage, terms: oldSol && oldSol.terms },
    new Map(res.tasks.map((x, j) => [j + 1, x.solution]).filter(([, v]) => v)), { sachlage: res.sachlage, terms: res.terms });
  const fieldTasks = res.tasks.map((x, j) => ({ type: types[j], text: plain(textOf(x)) }));
  const ckF = checklistFields(fieldTasks, new Map(ckTasks.map((t) => [t.n, t.points]))), soF = solutionFields(fieldTasks, solPart);
  const ck0 = JSON.stringify(ckF.read().tasks), so0 = JSON.stringify(soF.read().part);
  const stat = h("p", { class: "small", role: "status", id: "fbedit-stat" });
  const pub = h("button", { class: "btn primary", type: "button", id: "fbedit-publish", disabled: outdated ? true : null }, "Änderungen live veröffentlichen");
  const subsHit = diff.tasks.filter((t) => t.answerChanged);

  // eine Aufgabe der neuen Fassung
  const taskItem = (t, j) => {
    const x = res.tasks[j], s = x.from ? byTid.get(x.from) : null;
    const badge = h("span", { class: "badge fbedit-st " + (t.status === "neu" ? "new" : t.status === "geändert" ? "chg" : "same"), text: t.status });
    const lines = [];
    if (t.changes.length) lines.push(h("p", { class: "small fbedit-chg", text: "Geändert: " + t.changes.join(", ") + "." }));
    lines.push(h("p", { class: "fbedit-text", text: textOf(x) }));
    if (x.answer) lines.push(h("p", { class: "small", text: "Antwortart: " + (s ? REV_TYPE_NAME[s.type] + " → " : "") + answerName(x.answer) +
      (x.answer.type === "table" ? " (Spalten: " + x.answer.columns.join(" | ") + "; " + x.answer.rows + " Zeilen)" : x.answer.type === "gap" ? " (" + (x.answer.mode === "bank" ? "mit Wortspeicher" : "freie Eingabe") + "): " + x.answer.text : "") + "." }));
    else lines.push(h("p", { class: "small muted", text: "Antwortart: " + (REV_TYPE_NAME[t.type] || answerName({ type: t.type })) + "." }));
    if (x.material != null) lines.push(x.material ? h("div", { class: "small" }, h("strong", { text: "Material (neu):" }), h("p", { class: "fbedit-text", text: x.material })) : h("p", { class: "small", text: "Material entfernt." }));
    if (x.images) lines.push(h("p", { class: "small", text: x.images.length ? "Bilder: " + x.images.map((m) => (m.file ? "„" + m.name + "“ aus der Sitzung" : "„" + (m.alt || "Bild") + "“") + " (" + (m.mode === "thumb" ? "klein" : "groß") + ")").join(", ") + "." : "Bilder entfernt." }));
    if (x.files) lines.push(h("p", { class: "small", text: x.files.length ? "PDF-Dateien: " + x.files.map((f) => "„" + f.name + "“" + (f.file ? " aus der Sitzung" : "")).join(", ") + "." : "PDF-Dateien entfernt." }));
    if (x.videos) lines.push(h("p", { class: "small", text: x.videos.length ? "Videos: " + x.videos.map((v) => (v.title ? "„" + v.title + "“" : "https://www.youtube.com/watch?v=" + v.id)).join(", ") + "." : "Videos entfernt." }));
    if (x.before) lines.push(h("p", { class: "small", text: x.before.length ? "Infokästen davor: " + x.before.map((b) => "„" + (b.title || short(b.text, 40)) + "“").join(", ") + "." : "Infokästen davor entfernt." }));
    if (s && (x.text != null || x.material != null)) lines.push(h("details", { class: "small fbedit-old" }, h("summary", null, "Bisherige Fassung (Aufgabe " + s.n + ")"),
      h("p", { class: "fbedit-text", text: s.text }), s.material ? h("p", { class: "fbedit-text muted", text: s.material }) : null));
    return h("li", { class: "fbedit-task" + (t.status === "unverändert" ? " same" : "") },
      h("div", { class: "fbedit-head" }, h("strong", { text: "Aufgabe " + t.n }), " ", badge,
        t.from && (t.from !== t.n || t.moved) ? h("span", { class: "small muted", text: " bisher Aufgabe " + t.from + (t.moved ? " (verschoben)" : "") }) : null), ...lines);
  };
  pub.addEventListener("click", () => busy(pub, async () => {
    stat.textContent = "";
    const c = ckF.read(), s = soF.read();
    if (c.errors.length) { stat.textContent = "Bitte prüfen: " + c.errors[0]; if (c.bad) c.bad.focus(); return; }
    if (s.errors.length) { stat.textContent = "Bitte prüfen: " + s.errors[0]; if (s.bad) s.bad.focus(); return; }
    if (c.open.length && !(await confirmDialog("Ohne Punkte zu " + fbTaskList(c.open) + "?", "Zu " + fbTaskList(c.open) + " gibt es dann keine Checkliste – und damit dort kein KI-Feedback.", "Trotzdem veröffentlichen"))) return;
    const text = "Die neue Fassung gilt sofort im Feibeitsblatt. Schüler:innen, die es gerade offen haben, bekommen sie, bevor sie KI-Feedback anfordern oder abgeben." +
      (d.subs && (diff.removed.length || subsHit.length) ? " Antworten aus bisherigen Abgaben zu entfernten Aufgaben bzw. zu Aufgaben mit geänderter Antwortart sehen Sie danach unter „Frühere Antworten“." : "");
    if (!(await confirmDialog("Änderungen live veröffentlichen?", text, "Veröffentlichen"))) return;
    let out;
    try {
      out = await publishEdit(fb, { code, rev, grade: fbGrade(d.grade), live: ctx.live,
        ck: { tasks: c.tasks, wanted: conf.ck.length > 0 || JSON.stringify(c.tasks) !== ck0 }, sol: S.solOld ? null : { part: s.part, wanted: conf.sol.length > 0 || JSON.stringify(s.part) !== so0 },
        files: async (lessonId) => (await tapi("GET", "/api/teacher/lessons/" + lessonId)).files || [],
        blobOf: async (f) => {
          const l = await tapi("POST", "/api/teacher/files/" + f.id + "/link", { body: {} });
          const r = await fetch(apiUrl(l.url), { credentials: "omit", cache: "no-store" });
          if (!r.ok) throw new Error("„" + f.name + "“ ließ sich nicht laden (Fehler " + r.status + ").");
          return r.blob();
        },
        onStep: (m) => { stat.textContent = m; },
        takeOver: () => confirmDialog("Andere Bearbeitung übernehmen?", "Das Feibeitsblatt wird gerade in einem anderen Fenster oder auf einem anderen Gerät bearbeitet. Übernehmen Sie, gehen die dortigen, noch nicht veröffentlichten Änderungen verloren.", "Übernehmen", true) });
    } catch (e) {
      if (!ctx.live()) return;
      stat.textContent = "Nichts veröffentlicht: " + errText(e) + ".";
      if (e && e.code === "edit_changed") { ctx.reload(); toast("Das Feibeitsblatt wurde inzwischen geändert – Claudes Vorschlag passt nicht mehr.", "err", 7000); }
      return;
    }
    try { await tapi("POST", "/api/teacher/fb-revisions/" + rev.id + "/done", { body: { title: out.title } }); } catch {}
    if (!ctx.live()) return;
    ctx.done(out);
  }, "Wird veröffentlicht …"));

  const sec = h("section", { class: "card fbedit-review", "aria-labelledby": "fbedit-review-h" },
    h("h2", { id: "fbedit-review-h", tabindex: "-1", text: "Claudes neue Fassung prüfen und veröffentlichen" }),
    h("p", { class: "small", text: "Claude hat am " + new Date(res.at || rev.updatedAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) + " Uhr eine neue Fassung vorgeschlagen. " +
      "Im Feibeitsblatt ändert sich erst etwas, wenn Sie unten „Änderungen live veröffentlichen“ wählen." }),
    ...nn(
      res.summary ? h("div", { class: "notice fbedit-sum" }, h("strong", { text: "Claudes Zusammenfassung: " }), h("span", { text: res.summary })) : null,
      outdated ? h("div", { class: "notice warn", role: "alert", text: EDIT_CHANGED }) : null,
      res.title ? h("p", { class: "fbedit-title" }, "Neuer Titel: ", h("span", { class: "muted", text: "„" + d.title + "“" }), " → ", h("strong", { text: "„" + res.title + "“" })) : null,
      h("h3", { text: "Aufgaben der neuen Fassung (" + diff.tasks.length + ")" }),
      h("ol", { class: "fbedit-tasks" }, diff.tasks.map(taskItem)),
      diff.removed.length ? h("div", { class: "notice warn fbedit-removed" }, h("strong", { text: "Entfernt: " }),
        h("span", { text: diff.removed.map((t) => "bisherige Aufgabe " + t.n + " („" + short(t.text, 80) + "“, " + REV_TYPE_NAME[t.type] + ")").join("; ") + "." })) : null,
      res.after ? h("p", { class: "small", text: res.after.length ? "Infokästen nach der letzten Aufgabe: " + res.after.map((b) => "„" + (b.title || short(b.text, 40)) + "“").join(", ") + "." : "Infokästen nach der letzten Aufgabe entfernt." }) : null,
      d.subs ? h("div", { class: "notice fbedit-subs" + (diff.removed.length || subsHit.length ? " warn" : "") }, d.subs === 1 ? "Es gibt schon eine Abgabe zu diesem Blatt." : "Es gibt schon " + d.subs + " Abgaben zu diesem Blatt.",
        diff.removed.length || subsHit.length ? " Antworten zu " + [diff.removed.length ? "den entfernten Aufgaben" : "", subsHit.length ? "Aufgaben mit geänderter Antwortart (" + subsHit.map((t) => "Aufgabe " + t.n).join(", ") + ")" : ""].filter(Boolean).join(" und ") +
          " sehen Sie danach in den Abgaben unter „Frühere Antworten“." : " Sie bleiben erhalten; die Antworten bleiben bei ihren Aufgaben.") : null,
      h("h3", { text: "Checkliste" }),
      h("p", { class: "small", text: conf.ck.length ? "Neu zu bestätigen: " + editListOf(conf.ck) + " – die Punkte hat Claude vorgeschlagen bzw. stammen aus der bisherigen Checkliste. Die übrigen stehen so im Feibeitsblatt." :
        "Die Punkte stehen so im Feibeitsblatt; Sie können sie hier ändern." }),
      ckF.el,
      h("h3", { text: "Lösungsteil" }),
      S.solOld ? h("p", { class: "small muted", text: "Ihr Feibeitsblatt kennt den Lösungsteil noch nicht – er wird nicht übertragen." }) : soF.el,
      stat, h("div", { class: "row" }, pub, dropButton(ctx, "Vorschlag verwerfen", "Claudes neue Fassung wird gelöscht; im Feibeitsblatt ändert sich nichts."))));
  return sec;
}

/* Erfolg (nach dem Veröffentlichen) – Kasten oben auf der Seite */
export function editDoneNotice(out) {
  return h("div", { class: "notice ok fbedit-done", tabindex: "-1", role: "status" }, h("span", { class: "ok" }, icon("check"), "Die neue Fassung ist live im Feibeitsblatt" + (out.version ? " (Stand " + out.version + ")" : "") + "."),
    ...out.notes.map((n) => h("p", { class: "small warnc", text: n })),
    h("p", { class: "hint", text: "Das Notfall-Feibeitsblatt der verknüpften Sitzung erneuert Unterricks beim nächsten Öffnen der Sitzung (mit Verbindung zum Feibeitsblatt)." }),
    h("a", { href: T.config.feibeitsblattUrl, target: "_blank", rel: "noopener" }, "Feibeitsblatt öffnen"));
}
