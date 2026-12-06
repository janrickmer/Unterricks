// collectpanel.js – „Wortwolken- und Textbündelfolien“ in der Präsentationskarte der Sitzungsseite (Nachtrag 54, Wunsch der Lehrkraft vom 29.11.2026; Regeln in
// public/collects.js, Vorbild public/pollpanel.js): zeigt, auf welchen Folien Unterricks im Unterricht eine Wortwolke bzw. ein Textbündel sammelt, und lässt die
// Lehrkraft Art, Fragestellung und Höchstzahl je Schüler:in prüfen, ändern oder selbst festlegen (Rückfall für Präsentationen ohne die unsichtbare Zeile
// „Unterricks-Wortwolke: …“ bzw. „Unterricks-Textbündel: …“). Gespeichert an der Präsentation (hand, gilt vor der PDF; [] = bewusst keine). Steht auf derselben
// Folie auch eine Umfrage, gilt dort die Umfrage (withoutPollSlides) – das Feld warnt bei der Zeile. Darunter „Stand in dieser Sitzung“ (aus dem Durable Object):
// je Sammlung Folie, Art, Fragestellung, läuft / gesperrt / beendet, Zahl der Einträge und die Einträge selbst mit „Ausblenden“ bzw. „Einblenden“ (Antwort auf
// die Rückfrage der Lehrkraft: ausgeblendete erscheinen weder am Beamer noch bei den Schüler:innen) und „Ergebnis löschen“ – z. B. nach einem Probelauf zu Hause.
// Baut sich nur beim Aufklappen neu (nie unter dem Fokus); Speichern ändert nur Status und Übersicht. Nur textContent – nie innerHTML.
import { h, busy, stateLine, nn, confirmDialog } from "./ui.js";
import { collectSlidesOf, strictCollectSpec, isCollectKind, collectFileOf, cleanCollectState, unitText, COLLECT_KINDS, COLLECT_NAME, COLLECT_UNIT, COLLECT_LIMITS,
  COLLECT_DEFAULT_MAX, CLOUD_TITLE, TEXTS_TITLE, COLLECT_ALL_ON } from "./collects.js";
import { pollSlidesOf } from "./polls.js";
import { cloudDom, timesText } from "./collectview.js";
import { cleanSlideLine } from "./shared.js";

const LIM = COLLECT_LIMITS;
export const COLLECTS_TITLE = "Wortwolken- und Textbündelfolien";
// Hinweis (Sie-Form): Ablauf, Höchstzahl, Moderation, Ende und wo die Schüler:innen das Ergebnis sehen – drei kurze Absätze
export const COLLECTS_HINT = [
  "Auf einer Wortwolkenfolie schicken die Schüler:innen in ihrer Sitzung einzeln Begriffe zur Fragestellung der Folie, auf einer Textbündelfolie kurze Texte (höchstens " + LIM.text + " Zeichen) – " +
    "anonym, nur solange Sie genau diese Folie live zeigen, und je Gerät höchstens so viele, wie Sie hier festlegen (" + LIM.maxMin + " bis " + LIM.maxMax + "; Claude fragt Sie beim Planen danach). " +
    "Gleiche Begriffe zählen zusammen: Häufiger genannte stehen in der Wortwolke größer, gleich häufige gleich groß.",
  "Die Schüler:innen sehen live zunächst nur ihre eigenen Einträge. In Ihrer Präsentationsansicht entscheiden Sie mit Knöpfen, ab wann alle Einträge über der Folie am Beamer stehen und ab wann wieder nicht " +
    "(mit „" + COLLECT_ALL_ON + "“ auch auf den Geräten der Schüler:innen, live weiter wachsend), sperren bei Bedarf die Eingabe und blenden einzelne Einträge aus – ausgeblendete erscheinen weder am Beamer noch bei den Schüler:innen.",
  "Mit der nächsten Folie endet die Sammlung; blättern Sie zurück, bleibt sie beendet, bis Sie „Wieder öffnen“ wählen. Ab dann sehen die Schüler:innen die sichtbaren Einträge ganz unten in ihrer Sitzung unter „" +
    CLOUD_TITLE + "“ bzw. „" + TEXTS_TITLE + "“ (die Texte zum Aufklappen). Steht auf einer Folie auch eine Umfrage, gilt dort die Umfrage. " +
    "Claude kennzeichnet diese Folien laut Präsentations-Prompt unsichtbar in der PDF; hier prüfen Sie sie oder legen sie selbst fest.",
];
export const COLLECT_STATUS_HINT = "Hier prüfen Sie die Einträge auch nach der Stunde: Ausgeblendete erscheinen weder am Beamer noch bei den Schüler:innen (wieder einblenden geht jederzeit); " +
  "„Ergebnis löschen“ entfernt alle Einträge einer Sammlung – z. B. nach einem Probelauf zu Hause.";
const theKind = (kind) => (kind === "texts" ? "das Textbündel" : "die Wortwolke");
// live = die Präsentation zeigt diese Folie gerade (current aus dem Stand): dann legt der Server die Sammlung sofort neu an (worker/live.js, /collect-reset)
export const collectResetText = (kind, live = false) => (kind === "texts" ? "Alle Texte dieses Textbündels werden gelöscht" : "Alle Begriffe dieser Wortwolke werden gelöscht") +
  " – auch am Beamer und ganz unten bei den Schüler:innen. " + (live ? "Die Folie wird gerade live gezeigt: Die Sammlung beginnt sofort von vorn – jedes" : "Zeigen Sie die Folie wieder live, beginnt die Sammlung von vorn: Jedes") +
  " Gerät kann dann wieder so viele " + COLLECT_UNIT[kind === "texts" ? "texts" : "cloud"][1] + " schicken, wie Sie erlaubt haben.";
// Meldung nach dem Löschen (ebenso je nachdem, ob die Folie gerade live gezeigt wird)
export const collectResetDone = (kind, n, live = false) => "Gelöscht – " + theKind(kind) + " auf Folie " + n + (live ? " beginnt sofort von vorn (die Folie wird gerade live gezeigt)." : " beginnt von vorn, sobald Sie die Folie wieder live zeigen.");
const aKind = (kind) => (kind === "texts" ? "ein Textbündel" : "eine Wortwolke");
/* Warnung bei einer Zeile: auf dieser Folie steht schon eine Umfrage – dort gilt die Umfrage */
export const pollClashText = (n, kind) => "Auf Folie " + n + " steht auch eine Umfrage – dort gilt die Umfrage; " + theKind(kind) + " sammelt Unterricks auf dieser Folie nicht.";
export const collectsSummary = (p) => {
  const list = collectSlidesOf(p), hand = !!(p && p.collects && Array.isArray(p.collects.hand));
  if (!list.length) return hand ? "keine (von Ihnen festgelegt)" : "keine";
  return (hand ? "von Ihnen festgelegt" : "aus der PDF") + ": " + list.map((v) => COLLECT_NAME[v.kind] + " auf Folie " + v.n).join(", ");
};
const quoteShort = (t, n = 60) => { const s = String(t).replace(/\s+/g, " ").trim(), cs = [...s]; return "„" + (cs.length > n ? cs.slice(0, n - 1).join("") + "…" : s) + "“"; };
const folienText = (ns) => (ns.length === 1 ? "Folie " + ns[0] : "den Folien " + ns.slice(0, -1).join(", ") + " und " + ns[ns.length - 1]);

/* eine Zeile des Formulars lesen → {v: {n, kind, q, max}} | {error, field} (k = laufende Nummer der Zeile ihrer Art für die Meldung: „Wortwolke 2: …“) */
export function readCollectRow({ slide, kind, q, max }, k) {
  const pre = (COLLECT_NAME[kind] || "Sammelfolie") + " " + k + ": ";
  const n = Number(slide);
  if (!Number.isInteger(n) || n < 1) return { error: pre + "Bitte eine Folie wählen.", field: "sel" };
  if (!isCollectKind(kind)) return { error: pre + "Bitte wählen Sie, ob Unterricks auf dieser Folie eine Wortwolke oder ein Textbündel sammelt.", field: "kind" };
  // wie der Server bereinigt (zusammengesetzte Umlaute, weiche Trennstriche und Steuerzeichen aus kopiertem Text) – sonst lehnte die strenge Prüfung ohne erkennbaren Grund ab
  const SHY = new RegExp(String.fromCharCode(173), "g");   // weicher Trennstrich: ersatzlos (cleanSlideLine setzte ein Leerzeichen mitten ins Wort)
  const qq = cleanSlideLine(String(q || "").replace(SHY, ""), 2000);
  if (!qq) return { error: pre + "Bitte die Fragestellung eingeben.", field: "q" };
  if (qq.length > LIM.question) return { error: pre + "Die Fragestellung ist zu lang (höchstens " + LIM.question + " Zeichen).", field: "q" };
  if (/[|｜¦]/.test(qq)) return { error: pre + "Die Fragestellung darf keinen senkrechten Strich enthalten.", field: "q" };
  const m = Number(String(max == null ? "" : max).trim() || NaN);
  if (!Number.isInteger(m) || m < LIM.maxMin || m > LIM.maxMax)
    return { error: pre + "Bitte wählen Sie, wie viele " + COLLECT_UNIT[kind][1] + " jede:r Schüler:in höchstens schicken darf (" + LIM.maxMin + " bis " + LIM.maxMax + ").", field: "max" };
  const v = strictCollectSpec({ kind, q: qq, max: m });
  if (!v) return { error: pre + "Diese Angaben lassen sich nicht übernehmen – bitte Fragestellung und Höchstzahl prüfen.", field: "q" };
  return { v: { n, ...v } };
}
/* alle Zeilen lesen (in der Reihenfolge des Formulars) → {list} (nach Folie sortiert) | {error, index, field}; je Folie höchstens eine Sammlung */
export function readCollectRows(raws) {
  const out = [], seen = new Map(), count = { cloud: 0, texts: 0 };
  for (const [i, raw] of (Array.isArray(raws) ? raws : []).entries()) {
    const k = ++count[isCollectKind(raw && raw.kind) ? raw.kind : "cloud"];
    const x = readCollectRow(raw || {}, k);
    if (x.error) return { error: x.error, index: i, field: x.field };
    if (seen.has(x.v.n)) return { error: COLLECT_NAME[x.v.kind] + " " + k + ": Auf Folie " + x.v.n + " steht schon " + aKind(seen.get(x.v.n)) + " – je Folie höchstens eine Wortwolke oder ein Textbündel.", index: i, field: "sel" };
    seen.set(x.v.n, x.v.kind); out.push(x.v);
  }
  return { list: out.sort((a, b) => a.n - b.n) };
}
/* Satz für die Meldung nach dem Hochladen der Präsentation (session.js, wie bei den Umfragefolien): list = geltende Sammelfolien →
   "" | " Im Unterricht sammelt Unterricks auf Folie 3 eine Wortwolke und auf Folie 7 ein Textbündel (siehe „Wortwolken- und Textbündelfolien“)." */
export function collectUploadNote(list) {
  const xs = (Array.isArray(list) ? list : []).filter((x) => x && Number.isInteger(x.n) && isCollectKind(x.kind));
  if (!xs.length) return "";
  const parts = xs.map((x) => "auf Folie " + x.n + " " + aKind(x.kind));
  return " Im Unterricht sammelt Unterricks " + (parts.length === 1 ? parts[0] : parts.slice(0, -1).join(", ") + " und " + parts[parts.length - 1]) + " (siehe „" + COLLECTS_TITLE + "“).";
}
/* Folien, auf denen eine Sammlung neben einer Umfrage steht (dort gilt die Umfrage) */
export const pollClashes = (list, polls) => (Array.isArray(list) ? list : []).filter((x) => (Array.isArray(polls) ? polls : []).some((p) => p && p.n === x.n)).map((x) => x.n);

/* ---------- Stand einer Sammlung (GET /api/teacher/lessons/<id>/collects) ---------- */
/* x = geprüfter Stand (cleanCollectState) → Zeile mit Zahl der Einträge, Geräten, ausgeblendeten, Höchstzahl und Zustand */
export function collectStatusLine(x, live = false) {
  const items = Array.isArray(x.items) ? x.items : [], cloud = x.kind === "cloud";
  const all = cloud ? items.reduce((a, y) => a + (Number.isInteger(y.c) && y.c > 0 ? y.c : 0), 0) : items.length;
  const hid = items.filter((y) => y.hidden).length, shown = items.length - hid;
  const dev = Number.isInteger(x.devices) && x.devices > 0 ? " von " + (x.devices === 1 ? "1 Gerät" : x.devices + " Geräten") : "";
  const state = x.ended ? "beendet – " + (shown ? "die Schüler:innen sehen " + (cloud ? "die Wortwolke" : "die Texte") + " ganz unten unter „" + (cloud ? CLOUD_TITLE : TEXTS_TITLE) + "“" : "ohne sichtbaren Eintrag (die Schüler:innen sehen nichts davon)")
    : x.locked ? "läuft – Eingabe gesperrt" : live ? "läuft gerade live" : "läuft";
  return unitText(x.kind, all) + dev + (hid ? " · " + unitText(x.kind, hid) + " ausgeblendet" : "") + " · höchstens " + unitText(x.kind, x.max) + " je Schüler:in · " + state;
}

/* p = Präsentation (fileOut), lessonId, request(method, path, opt) = tapi, onSaved(file) nach dem Speichern, ui = {open} (bleibt über Neuzeichnen).
   Das Feld (details) hat zusätzlich _sync(): nach dem Speichern der Umfragefolien Zusammenfassung und Warnungen angleichen (ohne neu zu bauen). */
export function collectsPanel({ p, lessonId, request, onSaved, ui = { open: false } }) {
  const sum = h("summary"), body = h("div", { class: "stack collectbody" });
  const box = h("details", { class: "box collecteditbox", id: "collects" }, sum, body);
  box.open = ui.open;
  const paintSum = () => { sum.replaceChildren(h("span", null, COLLECTS_TITLE, h("span", { class: "muted small", text: " – " + collectsSummary(p) }))); };
  let seq = 0, loadSeq = 0, rowsNow = null;
  function paint() {
    const list = collectSlidesOf(p), rows = h("div", { class: "collectrows" });
    rowsNow = rows;
    const err = h("p", { class: "small err hidden", id: "collect-edit-err", role: "alert" }), state = h("span", { class: "save-state", role: "status" });
    const dirty = () => { err.classList.add("hidden"); if (state.textContent !== "Nicht gespeichert") stateLine(state, "Nicht gespeichert"); };
    const addRow = (v) => {
      const k = ++seq, id = (x) => "col-" + x + "-" + k;
      const kind0 = v && isCollectKind(v.kind) ? v.kind : "cloud";
      const sel = h("select", { id: id("n") }, h("option", { value: "" }, "Folie wählen"),
        Array.from({ length: p.pages }, (_, i) => h("option", { value: String(i + 1), selected: v && v.n === i + 1 ? true : null }, "Folie " + (i + 1))));
      const kindSel = h("select", { id: id("k") }, COLLECT_KINDS.map((kd) => h("option", { value: kd, selected: kd === kind0 ? true : null }, COLLECT_NAME[kd])));
      const max0 = v && Number.isInteger(v.max) ? v.max : COLLECT_DEFAULT_MAX[kind0];
      const maxSel = h("select", { id: id("m") }, Array.from({ length: LIM.maxMax - LIM.maxMin + 1 }, (_, i) => LIM.maxMin + i)
        .map((m) => h("option", { value: String(m), selected: m === max0 ? true : null }, unitText(kind0, m))));
      const q = h("input", { id: id("q"), type: "text", autocomplete: "off", maxlength: String(LIM.question), "aria-describedby": id("qh"), value: v ? v.q : "" });
      const warn = h("p", { class: "hint warnc hidden", id: id("w") });
      const legend = h("legend");
      const del = h("button", { class: "btn small ghost danger", type: "button" }, "Entfernen");
      // Höchstzahl: wechselt die Art, gilt die Vorgabe der neuen Art (3 Begriffe bzw. 1 Text) – solange die Lehrkraft die Zahl nicht selbst gewählt hat
      let touched = !!v && max0 !== COLLECT_DEFAULT_MAX[kind0];
      const row = h("fieldset", { class: "collectrow" }, legend,
        h("div", { class: "field" }, h("label", { for: id("n") }, "Folie"), sel),
        h("div", { class: "field" }, h("label", { for: id("k") }, "Art"), kindSel),
        h("div", { class: "field col-max" }, h("label", { for: id("m") }, "Höchstens je Schüler:in"), maxSel),
        h("div", { class: "field col-q" }, h("label", { for: id("q") }, "Fragestellung"), q,
          h("p", { class: "hint", id: id("qh"), text: "So, wie sie auf der Folie steht – die Schüler:innen sehen sie auf ihren Geräten (höchstens " + LIM.question + " Zeichen, ohne senkrechten Strich)." }), warn),
        del);
      // Umfrage auf derselben Folie: dort gilt die Umfrage – die Warnung hängt nur am Auswahlfeld der Folie, solange sie zu sehen ist
      const paintWarn = () => {
        const n = Number(sel.value), clash = Number.isInteger(n) && n >= 1 && pollClashes([{ n }], pollSlidesOf(p)).length > 0;
        warn.textContent = clash ? pollClashText(n, kindSel.value) : "";
        warn.classList.toggle("hidden", !clash);
        if (clash) sel.setAttribute("aria-describedby", id("w")); else sel.removeAttribute("aria-describedby");
      };
      row._read = () => ({ slide: sel.value, kind: kindSel.value, q: q.value, max: maxSel.value });
      row._fields = { sel, kind: kindSel, q, max: maxSel };
      row._kind = () => (isCollectKind(kindSel.value) ? kindSel.value : "cloud");
      row._warn = paintWarn;
      for (const el of [sel, kindSel, maxSel, q]) el.addEventListener("input", dirty);
      for (const el of [sel, kindSel, maxSel]) el.addEventListener("change", dirty);
      sel.addEventListener("change", paintWarn);
      maxSel.addEventListener("change", () => { touched = true; });
      kindSel.addEventListener("change", () => {
        const kd = row._kind();
        for (const o of maxSel.querySelectorAll("option")) o.textContent = unitText(kd, Number(o.value));
        if (!touched) maxSel.value = String(COLLECT_DEFAULT_MAX[kd]);
        renumber(); paintWarn();
      });
      del.addEventListener("click", () => {
        const all = [...rows.children], i = all.indexOf(row);
        row.remove(); renumber(); dirty();
        const next = rows.children[i] || rows.children[i - 1];   // Fokus auf die nachgerückte bzw. vorige Zeile, sonst auf „… hinzufügen“
        (next ? next.querySelector("select") : addBtn).focus({ preventScroll: true });
      });
      rows.append(row); renumber(); paintWarn();
      return row;
    };
    // Legende je Art gezählt („Wortwolke 1“, „Wortwolke 2“, „Textbündel 1“) – wie die Meldungen von readCollectRows
    const renumber = () => {
      const count = { cloud: 0, texts: 0 };
      for (const r of [...rows.children]) {
        const kd = r._kind(), name = COLLECT_NAME[kd] + " " + (++count[kd]);
        r.querySelector("legend").textContent = name;
        r.querySelector(".btn.danger").setAttribute("aria-label", name + " entfernen");
      }
    };
    for (const v of list) addRow(v);
    const addBtn = h("button", { class: "btn small", type: "button" }, "Wortwolke oder Textbündel hinzufügen");
    addBtn.addEventListener("click", () => {
      if (rows.children.length >= LIM.slides) { err.textContent = "Höchstens " + LIM.slides + " Wortwolken und Textbündel je Präsentation."; err.classList.remove("hidden"); return; }
      const r = addRow(null); dirty(); r.querySelector("select").focus({ preventScroll: true });
    });
    const read = () => {
      const all = [...rows.children], r = readCollectRows(all.map((x) => x._read()));
      return r.error ? { error: r.error, row: all[r.index], field: r.field } : r;
    };
    const save = async (btn, hand) => {
      err.classList.add("hidden");
      await busy(btn, async () => {
        try {
          const r = await request("PUT", "/api/teacher/files/" + p.id + "/collects", { body: { hand } });
          Object.assign(p, r.file);
          paintSum();
          const clash = pollClashes(collectSlidesOf(p), pollSlidesOf(p));
          stateLine(state, (hand ? "Gespeichert – Unterricks folgt jetzt Ihren Wortwolken- und Textbündelfolien. Eine laufende Präsentation übernimmt sie beim nächsten Start." : "Gespeichert – es gelten wieder die Wortwolken und Textbündel aus der PDF.") +
            " Hat eine Sammlung in dieser Sitzung schon begonnen (siehe „Stand in dieser Sitzung“), gilt eine Änderung an ihr erst nach „Ergebnis löschen“." +
            (clash.length ? " Auf " + folienText(clash) + " gilt die Umfrage." : ""), "ok");
          fromPdf.classList.toggle("hidden", !(p.collects && Array.isArray(p.collects.hand) && p.collects.pdf));
          if (!hand) { rows.replaceChildren(); for (const v of collectSlidesOf(p)) addRow(v); }
          if (onSaved) onSaved(r.file);
          loadStatus();
        } catch (e) { stateLine(state, "Nicht gespeichert: " + e.message, "err"); }
      }, "Speichert …");
      if (!document.activeElement || document.activeElement === document.body) (btn.classList.contains("hidden") ? saveBtn : btn).focus({ preventScroll: true });
    };
    const saveBtn = h("button", { class: "btn small primary", type: "button" }, "Wortwolken und Textbündel speichern");
    saveBtn.addEventListener("click", () => {
      const r = read();
      if (r.error) {
        err.textContent = r.error; err.classList.remove("hidden");
        if (r.row) r.row._fields[r.field || "q"].focus({ preventScroll: true });
        return;
      }
      save(saveBtn, r.list);
    });
    const fromPdf = h("button", { class: "btn small ghost" + (p.collects && Array.isArray(p.collects.hand) && p.collects.pdf ? "" : " hidden"), type: "button" }, "Wortwolken und Textbündel aus der PDF übernehmen");
    fromPdf.addEventListener("click", () => save(fromPdf, null));

    /* Stand der Sammlungen dieser Sitzung (aus dem Durable Object): je Sammlung Zahlen, Zustand, die Einträge mit „Ausblenden“/„Einblenden“ und „Ergebnis löschen“.
       Neu gezeichnet wird die ganze Liste; lag der Fokus auf einem ihrer Knöpfe (bzw. ist er dabei verloren gegangen), kehrt er zum selben Knopf zurück (_sig). */
    const statusList = h("div", { class: "collectstatus-list" }), statusState = h("span", { class: "save-state", role: "status" });
    const reload = h("button", { class: "btn small ghost", type: "button" }, "Stand aktualisieren");
    const lost = () => { const a = document.activeElement; return !a || a === document.body || !a.isConnected; };
    async function loadStatus(focusSig = null) {
      const my = ++loadSeq;
      const a = document.activeElement, sig = focusSig || (a && statusList.contains(a) && a._sig) || null;
      try {
        const r = await request("GET", "/api/teacher/lessons/" + lessonId + "/collects");
        if (my !== loadSeq || !statusList.isConnected) return;
        const all = (Array.isArray(r.collects) ? r.collects : []).map((x) => cleanCollectState(x)).filter(Boolean);
        statusList.replaceChildren(...(all.length ? all.map((x) => statusBlock(x, r.current)) : [h("p", { class: "muted small", text: "Noch keine Wortwolke und kein Textbündel in dieser Sitzung." })]));
        if (sig && lost()) { const b = [...statusList.querySelectorAll("button")].find((x) => x._sig === sig); (b || reload).focus({ preventScroll: true }); }
      } catch (e) { if (my === loadSeq) statusList.replaceChildren(h("p", { class: "small err", text: "Der Stand der Wortwolken und Textbündel konnte nicht geladen werden: " + e.message })); }
    }
    function statusBlock(x, current) {
      const mine = collectFileOf(x.k) === p.id, cloud = x.kind === "cloud", where = COLLECT_NAME[x.kind] + " auf Folie " + x.n, live = !!current && current === x.k;
      // Wortwolke nach Häufigkeit (dann alphabetisch) wie am Beamer, Textbündel in der Reihenfolge des Eingangs
      const items = (Array.isArray(x.items) ? x.items : []).slice(), visible = items.filter((y) => !y.hidden);
      if (cloud) items.sort((a, b) => b.c - a.c || a.t.localeCompare(b.t, "de"));
      const reset = h("button", { class: "btn small ghost danger", type: "button", "aria-label": "Ergebnis löschen – " + where }, "Ergebnis löschen");
      reset._sig = x.k + "|reset";
      reset.addEventListener("click", async () => {
        if (!(await confirmDialog("Ergebnis löschen", collectResetText(x.kind, live), "Löschen", true))) return;
        let ok = false;
        await busy(reset, async () => {
          try { await request("POST", "/api/teacher/lessons/" + lessonId + "/collects/reset", { body: { k: x.k } }); ok = true; stateLine(statusState, collectResetDone(x.kind, x.n, live), "ok"); }
          catch (e) { stateLine(statusState, "Nicht gelöscht: " + e.message, "err"); }
        }, "Löscht …");
        if (ok) await loadStatus(reset._sig); else if (lost()) reset.focus({ preventScroll: true });
      });
      // die Einträge: Wortwolke als Wolke (so, wie sie die Schüler:innen und der Beamer zeigen – nur die sichtbaren) und darunter je Begriff eine Zeile; Textbündel je Text
      const list = h("ul", { class: "cs-items", role: "list", "aria-label": (cloud ? "Begriffe" : "Texte") + " – " + where }, items.map((y) => {
        const item = cloud ? y.key : y.id;
        const btn = item ? h("button", { class: "btn small ghost", type: "button", "aria-label": (y.hidden ? "Einblenden: " : "Ausblenden: ") + quoteShort(y.t) }, y.hidden ? "Einblenden" : "Ausblenden") : null;
        if (btn) {
          btn._sig = x.k + "|" + item;
          btn.addEventListener("click", async () => {
            const on = !y.hidden;
            let ok = false;
            await busy(btn, async () => {
              try { await request("POST", "/api/teacher/lessons/" + lessonId + "/collects/hide", { body: { k: x.k, item, on } }); ok = true; }
              catch (e) { stateLine(statusState, "Nicht geändert: " + e.message, "err"); }
            }, on ? "Blendet aus …" : "Blendet ein …");
            if (!ok) { if (lost()) btn.focus({ preventScroll: true }); return; }
            stateLine(statusState, (on ? "Ausgeblendet: " + quoteShort(y.t) + " – erscheint weder am Beamer noch bei den Schüler:innen." : "Wieder eingeblendet: " + quoteShort(y.t) + "."), "ok");
            await loadStatus(btn._sig);
          });
        }
        return h("li", { class: "cs-item" + (y.hidden ? " hidden-item" : "") },
          h("span", { class: "cs-t" }, h("span", { text: y.t }), cloud ? h("span", { class: "muted small", text: " " + timesText(y.c) }) : null, y.hidden ? h("span", { class: "sr-only", text: " (ausgeblendet)" }) : null), btn);
      }));
      return h("div", { class: "collectstatus", "data-k": x.k },
        h("p", { class: "cs-head" }, h("strong", { text: where + (mine ? "" : " (frühere Präsentation)") + ": " }), x.q),
        h("p", { class: "small muted", text: collectStatusLine(x, live) }),
        ...nn(cloud && visible.length ? cloudDom(visible.map((y) => ({ t: y.t, c: y.c })), { label: x.q }) : null,
          items.length ? list : h("p", { class: "muted small", text: cloud ? "Noch keine Begriffe." : "Noch keine Texte." })),
        h("div", { class: "row" }, reset));
    }
    reload.addEventListener("click", () => busy(reload, () => loadStatus(), "Lädt …"));
    body.replaceChildren(...nn(COLLECTS_HINT.map((t) => h("p", { class: "hint", text: t })), rows, h("div", { class: "row" }, addBtn), err, h("div", { class: "row" }, saveBtn, fromPdf, state),
      h("h3", { class: "cs-title", text: "Stand in dieser Sitzung" }), h("p", { class: "hint", text: COLLECT_STATUS_HINT }), statusList, h("div", { class: "row" }, reload, statusState)));
    statusList.replaceChildren(h("p", { class: "muted small", text: "Lade den Stand …" }));
    loadStatus();
  }
  // Umfragefolien gespeichert (session.js): Zusammenfassung und Warnungen der Zeilen angleichen – das Formular bleibt, wie es ist
  box._sync = () => { paintSum(); if (rowsNow && rowsNow.isConnected) for (const r of rowsNow.children) if (r._warn) r._warn(); };
  paintSum();
  if (box.open) paint();
  box.addEventListener("toggle", () => { ui.open = box.open; if (box.open && !body.contains(document.activeElement)) paint(); });
  return box;
}
