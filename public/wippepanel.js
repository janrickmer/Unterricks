// wippepanel.js – „Argumentationswippe und Plenums-Argumente“ in der Präsentationskarte der Sitzungsseite (Nachtrag 70 der Lehrkraft vom 07.12.2026; Regeln in
// public/wippe.js, Vorbild public/collectpanel.js): zeigt, auf welchen Folien Unterricks im Unterricht eine Argumentationswippe freischaltet bzw. die Plenums-Argumente
// sammelt, und lässt die Lehrkraft Art, Beurteilungsfrage und Aufgabe prüfen, ändern oder selbst festlegen (Rückfall für Präsentationen ohne die unsichtbare Zeile
// „Unterricks-Argumentationswippe: …“ bzw. „Unterricks-Plenums-Argumente: …“). Gespeichert an der Präsentation (hand, gilt vor der PDF; [] = bewusst keine).
// Warnt bei einer Wippe ohne Plenums-Folie danach und bei einer Folie, auf der schon eine Umfrage bzw. eine Wortwolke oder ein Textbündel steht (dort gilt diese).
// Baut sich nur beim Aufklappen neu (nie unter dem Fokus). Nur textContent – nie innerHTML.
import { h, busy, stateLine, nn, confirmDialog, downloadBlob } from "./ui.js";
import { wippeGraphic, wippePng } from "./wippeview.js";
import { wippeSlidesOf, strictWippeSpec, isWippeKind, wippesWithoutPlenum, wippeFileName, wippeTilt, TILT_WORD, withoutOtherSlides, WIPPE_KINDS, WIPPE_NAME, WIPPE_LIMITS, WIPPE_TASK_DEFAULT } from "./wippe.js";
import { cleanSlideLine } from "./shared.js";

const LIM = WIPPE_LIMITS;
export const WIPPES_TITLE = "Argumentationswippe und Plenums-Argumente";
export const WIPPES_HINT = [
  "Auf einer Wippe-Folie erscheint auf jedem Schüler-iPad unter der Präsentation ein Fenster mit der Beurteilungsfrage, der Aufgabe und einer Wippe (links grün Pro, rechts rot Contra): " +
    "Die Schüler:innen tragen beliebig viele Argumente ein, gewichten jedes mit −3 bis +3 und sehen, wohin sich ihre Wippe neigt. Das Fenster bleibt auf den folgenden Folien; " +
    "die Wippen liegen auf den Geräten der Schüler:innen und lassen sich dort als Bild speichern. Bei Ihnen liegt eine Wippe nur, wenn sie jemand für das Plenum freigibt (14 Tage nach der Stunde gelöscht).",
  "Auf der Plenums-Folie danach tragen Sie in Ihrer Präsentationsansicht die Argumente aus dem Gespräch in eine Tabelle ein (Pro | Contra); die Schüler:innen lesen live mit. " +
    "„Eintragen abschließen“ öffnet das Bewerten (anonym, je Gerät je Argument ein Gewicht der passenden Seite), „Gruppenergebnis sichtbar machen“ zeigt am Beamer und auf den Geräten, " +
    "wie der Kurs die Argumente gewichtet. Tabelle und Ergebnis stehen nur in der Präsentation – nicht in der Sitzung der Schüler:innen.",
  "Claude kennzeichnet diese Folien laut Präsentations-Prompt unsichtbar in der PDF; hier prüfen Sie sie oder legen sie selbst fest. Steht auf einer Folie auch eine Umfrage, " +
    "eine Wortwolke oder ein Textbündel, gilt dort diese.",
];
export const wippesSummary = (p) => {
  const list = wippeSlidesOf(p), hand = !!(p && p.wippes && Array.isArray(p.wippes.hand));
  if (!list.length) return hand ? "keine (von Ihnen festgelegt)" : "keine";
  return (hand ? "von Ihnen festgelegt" : "aus der PDF") + ": " + list.map((v) => WIPPE_NAME[v.kind] + " auf Folie " + v.n).join(", ");
};
const folienText = (ns) => (ns.length === 1 ? "Folie " + ns[0] : "den Folien " + ns.slice(0, -1).join(", ") + " und " + ns[ns.length - 1]);
/* Warnung: Wippe ohne Plenums-Folie danach (ns = Folien der Wippen) */
export const noPlenumText = (ns) => "Nach der Argumentationswippe auf " + folienText(ns) + " folgt keine Folie „Plenums-Argumente“ – " +
  "vorgesehen ist sie direkt danach (dort tragen Sie die Argumente aus dem Gespräch ein und lassen sie bewerten).";
/* Warnung: auf dieser Folie steht schon eine Umfrage bzw. eine Sammlung */
export const otherClashText = (n, kind) => "Auf Folie " + n + " steht auch eine Umfrage, eine Wortwolke oder ein Textbündel – dort gilt diese; " +
  (kind === "plenum" ? "die Plenums-Argumente" : "die Argumentationswippe") + " gibt es auf dieser Folie nicht.";

/* eine Zeile des Formulars lesen → {v: {n, kind, q, task?}} | {error, field} (k = laufende Nummer der Zeile ihrer Art für die Meldung) */
export function readWippeRow({ slide, kind, q, task }, k) {
  const pre = (WIPPE_NAME[kind] || "Folie") + " " + k + ": ";
  const n = Number(slide);
  if (!Number.isInteger(n) || n < 1) return { error: pre + "Bitte eine Folie wählen.", field: "sel" };
  if (!isWippeKind(kind)) return { error: pre + "Bitte wählen Sie, ob auf dieser Folie die Argumentationswippe oder die Plenums-Argumente stehen.", field: "kind" };
  // wie der Server bereinigt (zusammengesetzte Umlaute, weiche Trennstriche und Steuerzeichen aus kopiertem Text)
  const SHY = new RegExp(String.fromCharCode(173), "g");
  const qq = cleanSlideLine(String(q || "").replace(SHY, ""), 2000);
  if (!qq) return { error: pre + "Bitte die Beurteilungsfrage eingeben.", field: "q" };
  if (qq.length > LIM.question) return { error: pre + "Die Beurteilungsfrage ist zu lang (höchstens " + LIM.question + " Zeichen).", field: "q" };
  const tt = kind === "wippe" ? cleanSlideLine(String(task || "").replace(SHY, ""), 4000) : "";
  if (tt.length > LIM.task) return { error: pre + "Die Aufgabe ist zu lang (höchstens " + LIM.task + " Zeichen).", field: "task" };
  const v = strictWippeSpec(kind === "wippe" ? { kind, q: qq, task: tt } : { kind, q: qq });
  if (!v) return { error: pre + "Diese Angaben lassen sich nicht übernehmen – bitte Beurteilungsfrage und Aufgabe prüfen.", field: "q" };
  return { v: { n, ...v } };
}
/* alle Zeilen lesen → {list} (nach Folie sortiert) | {error, index, field}; je Folie höchstens eine */
export function readWippeRows(raws) {
  const out = [], seen = new Set(), count = { wippe: 0, plenum: 0 };
  for (const [i, raw] of (Array.isArray(raws) ? raws : []).entries()) {
    const k = ++count[isWippeKind(raw && raw.kind) ? raw.kind : "wippe"];
    const x = readWippeRow(raw || {}, k);
    if (x.error) return { error: x.error, index: i, field: x.field };
    if (seen.has(x.v.n)) return { error: WIPPE_NAME[x.v.kind] + " " + k + ": Für Folie " + x.v.n + " ist schon eine Argumentationswippe bzw. Plenums-Folie eingetragen – je Folie höchstens eine.", index: i, field: "sel" };
    seen.add(x.v.n); out.push(x.v);
  }
  return { list: out.sort((a, b) => a.n - b.n) };
}
/* Satz für die Meldung nach dem Hochladen (session.js): list = geltende Wippe- und Plenums-Folien → "" | " Auf Folie 4 startet … (siehe „…“)." samt Warnung,
   wenn nach einer Wippe die Plenums-Folie fehlt (bad = true) */
export function wippeUploadNote(list) {
  const xs = (Array.isArray(list) ? list : []).filter((x) => x && Number.isInteger(x.n) && isWippeKind(x.kind));
  if (!xs.length) return { text: "", bad: false };
  const w = xs.filter((x) => x.kind === "wippe").map((x) => x.n), pl = xs.filter((x) => x.kind === "plenum").map((x) => x.n), miss = wippesWithoutPlenum(xs);
  const parts = [];
  if (w.length) parts.push("auf " + folienText(w) + " startet Unterricks im Unterricht die Argumentationswippe");
  if (pl.length) parts.push("auf " + folienText(pl) + " tragen Sie die Plenums-Argumente ein");
  const s = parts.join(", ");
  return { text: " " + s.charAt(0).toUpperCase() + s.slice(1) + " (siehe „" + WIPPES_TITLE + "“)." + (miss.length ? " " + noPlenumText(miss) : ""), bad: miss.length > 0 };
}

/* p = Präsentation (fileOut), request(method, path, opt) = tapi, onSaved(file) nach dem Speichern, others() = geltende Umfrage- und Sammelfolien (für die Warnungen),
   ui = {open} (bleibt über Neuzeichnen). Das Feld (details) hat zusätzlich _sync(): nach dem Speichern der Umfrage- bzw. Sammelfolien Zusammenfassung und Warnungen angleichen. */
export function wippesPanel({ p, lessonId = null, request, onSaved, others = () => [], ui = { open: false } }) {
  const sum = h("summary"), body = h("div", { class: "stack collectbody" });
  // „Freigegebene Wippen“ (Paket 4.H4 D): Liste mit Kürzeln, je Eintrag ansehen, als Bild herunterladen, löschen; ihre Zahl steht in der zugeklappten Zeile
  const shared = h("div", { class: "stack wippeshares", hidden: true });
  const box = h("details", { class: "box collecteditbox", id: "wippes" }, sum, shared, body);
  box.open = ui.open;
  let shares = [];
  const paintSum = () => { sum.replaceChildren(h("span", null, WIPPES_TITLE, h("span", { class: "muted small", text: " – " + wippesSummary(p) + (shares.length ? " · " + shares.length + (shares.length === 1 ? " freigegebene Wippe" : " freigegebene Wippen") : "") }))); };
  function paintShares() {
    shared.hidden = !shares.length;
    paintSum();
    shared.replaceChildren(h("h4", { text: "Freigegebene Wippen" }), h("ul", { class: "wippesharelist" }, shares.map((x) => {
      const view = h("div", {}), name = "Wippe " + x.num + " · " + x.code + " · " + (x.items.length === 1 ? "1 Argument" : x.items.length + " Argumente") + " · " + TILT_WORD[wippeTilt(x.items)];
      const items = x.items.map((y, i) => ({ id: i.toString(16).padStart(8, "0"), t: y.t, w: y.w }));
      const btn = (text, fn) => h("button", { class: "btn small", type: "button", "aria-label": text + ": " + name, onclick: (e) => fn(e.currentTarget) }, text);
      return h("li", {}, h("p", { text: name + " – " + x.q }), h("div", { class: "row" },
        btn("Ansehen", (b) => { if (view.firstChild) view.replaceChildren(); else { const g = wippeGraphic({ label: x.q }); g.set(items); view.replaceChildren(g.el); } b.setAttribute("aria-expanded", String(!!view.firstChild)); }),
        btn("Als Bild herunterladen", (b) => busy(b, async () => downloadBlob(await wippePng({ q: x.q, n: x.n, code: x.code, items }), wippeFileName(x.q, x.code)), "Bild wird erstellt …")),
        btn("Löschen", async () => {
          if (!(await confirmDialog("Wippe löschen", name + " wird gelöscht – auch am Gerät steht sie dann nicht mehr als freigegeben.", "Löschen", true))) return;
          try { await request("POST", "/api/teacher/lessons/" + lessonId + "/wippe-shares/delete", { body: { id: x.id } }); shares = shares.filter((y) => y.id !== x.id); paintShares(); sum.focus(); }
          catch (e) { view.replaceChildren(h("p", { class: "small err", role: "alert", text: e.message })); }
        })), view);
    })));
  }
  if (lessonId) Promise.resolve(request("GET", "/api/teacher/lessons/" + lessonId + "/wippe-shares")).then((r) => { shares = (r && r.shares) || []; paintShares(); })
    .catch(() => { shared.hidden = false; shared.replaceChildren(h("p", { class: "small err", role: "alert", text: "Die freigegebenen Wippen konnten nicht geladen werden. Bitte laden Sie die Seite neu." })); });
  let seq = 0, rowsNow = null, paintMiss = () => {};
  function paint() {
    const list = wippeSlidesOf(p), rows = h("div", { class: "collectrows" });
    rowsNow = rows;
    const err = h("p", { class: "small err hidden", role: "alert" }), state = h("span", { class: "save-state", role: "status" });
    const miss = h("p", { class: "hint warnc hidden" });
    const dirty = () => { err.classList.add("hidden"); if (state.textContent !== "Nicht gespeichert") stateLine(state, "Nicht gespeichert"); paintMiss(); };
    const addRow = (v) => {
      const k = ++seq, id = (x) => "wp-" + x + "-" + k;
      const kind0 = v && isWippeKind(v.kind) ? v.kind : "wippe";
      const sel = h("select", { id: id("n") }, h("option", { value: "" }, "Folie wählen"),
        Array.from({ length: p.pages }, (_, i) => h("option", { value: String(i + 1), selected: v && v.n === i + 1 ? true : null }, "Folie " + (i + 1))));
      const kindSel = h("select", { id: id("k") }, WIPPE_KINDS.map((kd) => h("option", { value: kd, selected: kd === kind0 ? true : null }, WIPPE_NAME[kd])));
      const q = h("input", { id: id("q"), type: "text", autocomplete: "off", maxlength: String(LIM.question), "aria-describedby": id("qh"), value: v ? v.q : "" });
      const task = h("textarea", { id: id("t"), rows: "2", maxlength: String(LIM.task), "aria-describedby": id("th"), placeholder: WIPPE_TASK_DEFAULT });
      task.value = v && v.kind === "wippe" ? v.task || "" : "";
      const taskField = h("div", { class: "field col-q" }, h("label", { for: id("t") }, "Aufgabe (für die Schüler:innen)"), task,
        h("p", { class: "hint", id: id("th"), text: "Steht im Fenster unter der Beurteilungsfrage (höchstens " + LIM.task + " Zeichen). Leer: „" + WIPPE_TASK_DEFAULT + "“" }));
      const warn = h("p", { class: "hint warnc hidden", id: id("w") });
      const legend = h("legend");
      const del = h("button", { class: "btn small ghost danger", type: "button" }, "Entfernen");
      const row = h("fieldset", { class: "collectrow wipperow" }, legend,
        h("div", { class: "field" }, h("label", { for: id("n") }, "Folie"), sel),
        h("div", { class: "field" }, h("label", { for: id("k") }, "Art"), kindSel),
        h("div", { class: "field col-q" }, h("label", { for: id("q") }, "Beurteilungsfrage"), q,
          h("p", { class: "hint", id: id("qh"), text: "So, wie sie auf der Folie steht – die Schüler:innen sehen sie auf ihren Geräten (höchstens " + LIM.question + " Zeichen)." }), warn),
        taskField, del);
      const paintWarn = () => {
        const n = Number(sel.value), clash = Number.isInteger(n) && n >= 1 && !withoutOtherSlides([{ n }], ...others()).length;
        warn.textContent = clash ? otherClashText(n, kindSel.value) : "";
        warn.classList.toggle("hidden", !clash);
        if (clash) sel.setAttribute("aria-describedby", id("w")); else sel.removeAttribute("aria-describedby");
      };
      const paintKind = () => { taskField.hidden = kindSel.value !== "wippe"; };
      row._read = () => ({ slide: sel.value, kind: kindSel.value, q: q.value, task: task.value });
      row._fields = { sel, kind: kindSel, q, task };
      row._kind = () => (isWippeKind(kindSel.value) ? kindSel.value : "wippe");
      row._warn = paintWarn;
      for (const el of [sel, kindSel, q, task]) el.addEventListener("input", dirty);
      for (const el of [sel, kindSel]) el.addEventListener("change", dirty);
      sel.addEventListener("change", paintWarn);
      kindSel.addEventListener("change", () => { paintKind(); renumber(); paintWarn(); });
      del.addEventListener("click", () => {
        const all = [...rows.children], i = all.indexOf(row);
        row.remove(); renumber(); dirty();
        const next = rows.children[i] || rows.children[i - 1];
        (next ? next.querySelector("select") : addBtn).focus({ preventScroll: true });
      });
      rows.append(row); renumber(); paintWarn(); paintKind();
      return row;
    };
    const renumber = () => {
      const count = { wippe: 0, plenum: 0 };
      for (const r of [...rows.children]) {
        const kd = r._kind(), name = WIPPE_NAME[kd] + " " + (++count[kd]);
        r.querySelector("legend").textContent = name;
        r.querySelector(".btn.danger").setAttribute("aria-label", name + " entfernen");
      }
    };
    // Wippe ohne Plenums-Folie danach: Hinweis unter den Zeilen (nach dem Stand des Formulars – auch vor dem Speichern)
    paintMiss = () => {
      const cur = [...rows.children].map((r) => ({ n: Number(r._fields.sel.value), kind: r._kind() })).filter((x) => Number.isInteger(x.n) && x.n >= 1);
      const ns = wippesWithoutPlenum(cur);
      miss.textContent = ns.length ? noPlenumText(ns) : "";
      miss.classList.toggle("hidden", !ns.length);
    };
    for (const v of list) addRow(v);
    paintMiss();
    const addBtn = h("button", { class: "btn small", type: "button" }, "Wippe- oder Plenums-Folie hinzufügen");
    addBtn.addEventListener("click", () => {
      if (rows.children.length >= LIM.slides) { err.textContent = "Höchstens " + LIM.slides + " solche Folien je Präsentation."; err.classList.remove("hidden"); return; }
      // auf eine Wippe folgt meist die Plenums-Folie: Art und Frage vorschlagen
      const last = rows.lastElementChild, lr = last ? last._read() : null;
      const pre = lr && lr.kind === "wippe" && Number(lr.slide) >= 1 ? { n: Math.min(p.pages, Number(lr.slide) + 1), kind: "plenum", q: lr.q } : null;
      const r = addRow(pre); dirty(); r.querySelector("select").focus({ preventScroll: true });
    });
    const read = () => {
      const all = [...rows.children], r = readWippeRows(all.map((x) => x._read()));
      return r.error ? { error: r.error, row: all[r.index], field: r.field } : r;
    };
    const save = async (btn, hand) => {
      err.classList.add("hidden");
      await busy(btn, async () => {
        try {
          const r = await request("PUT", "/api/teacher/files/" + p.id + "/wippes", { body: { hand } });
          Object.assign(p, r.file);
          paintSum();
          const ns = wippesWithoutPlenum(wippeSlidesOf(p));
          stateLine(state, (hand ? "Gespeichert – Unterricks folgt jetzt Ihren Wippe- und Plenums-Folien. Eine laufende Präsentation übernimmt sie beim nächsten Start."
            : "Gespeichert – es gelten wieder die Wippe- und Plenums-Folien aus der PDF.") + (ns.length ? " " + noPlenumText(ns) : ""), ns.length ? "err" : "ok");
          fromPdf.classList.toggle("hidden", !(p.wippes && Array.isArray(p.wippes.hand) && p.wippes.pdf));
          if (!hand) { rows.replaceChildren(); for (const v of wippeSlidesOf(p)) addRow(v); paintMiss(); }
          if (onSaved) onSaved(r.file);
        } catch (e) { stateLine(state, "Nicht gespeichert: " + e.message, "err"); }
      }, "Speichert …");
      if (!document.activeElement || document.activeElement === document.body) (btn.classList.contains("hidden") ? saveBtn : btn).focus({ preventScroll: true });
    };
    const saveBtn = h("button", { class: "btn small primary", type: "button" }, "Wippe- und Plenums-Folien speichern");
    saveBtn.addEventListener("click", () => {
      const r = read();
      if (r.error) {
        err.textContent = r.error; err.classList.remove("hidden");
        if (r.row) r.row._fields[r.field || "q"].focus({ preventScroll: true });
        return;
      }
      save(saveBtn, r.list);
    });
    const fromPdf = h("button", { class: "btn small ghost" + (p.wippes && Array.isArray(p.wippes.hand) && p.wippes.pdf ? "" : " hidden"), type: "button" }, "Wippe- und Plenums-Folien aus der PDF übernehmen");
    fromPdf.addEventListener("click", () => save(fromPdf, null));
    body.replaceChildren(...nn(WIPPES_HINT.map((t) => h("p", { class: "hint", text: t })), rows, miss, h("div", { class: "row" }, addBtn), err, h("div", { class: "row" }, saveBtn, fromPdf, state)));
  }
  box._sync = () => { paintSum(); if (rowsNow && rowsNow.isConnected) for (const r of rowsNow.children) if (r._warn) r._warn(); };
  paintSum();
  if (box.open) paint();
  box.addEventListener("toggle", () => { ui.open = box.open; if (box.open && !body.contains(document.activeElement)) paint(); });
  return box;
}
