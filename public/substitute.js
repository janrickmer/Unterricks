// substitute.js – Selbstlern-Phase in der Sitzungsansicht des Gymnasiums (Nachtrag 29 der Lehrkraft vom 15.11.2026; ersetzt die Krankheitsvertretung):
// Knopf „Präsenz der Lehrkraft nicht möglich – Unterricht in Selbstlern-Phase umbauen“ (Claude in claude.ai über den Connector; Modell und Aufwand werden
// vorher erfragt), Karte „Selbstlern-Phase“ mit Stationen, Vorschau dessen, was die Schüler:innen oben sehen, Hausaufgabe, archivierter Planung,
// „Wiederherstellen“ und Übernahme der ursprünglichen Planung in eine andere Sitzung. Ältere Vertretungen bleiben lesbar (Vorschlag: nur verwerfen;
// aktiv: wiederherstellen und übernehmen wie bisher).
import { h, clear, toast, errToast, busy, modal, confirmDialog, fmtTime, nn, upload, fmtBytes } from "./ui.js";
import { T, tapi } from "./teacher.js";
import { lazy, lazyWorker } from "./update.js";
import { go } from "./app.js";
import { formatCode, fmtDay, slideTextLines, stationMarkOf } from "./shared.js";
import { claudeHandoff } from "./claude.js";
import { renderMarkdown } from "./markdown.js";
import { portalPreview, paintPortalPreview } from "./portalview.js";
import { SELBSTLERN, SELBSTLERN_BUTTON, selbstlernIntro, readSelbstlern, stationLabel, claudeSelbstlernPrompt, selbstlernChatName,
  youtubeUrl, fmtVideoStart, solutionRelease, solutionStateText, SOLUTION_ANALOG_HINT, claudeGuidePrompt, GUIDE_LIMITS, guideLocks, sheetTitles, MEDIA_MAX_BYTES, MEDIA_KINDS_TEXT,
  isMediaMime, checkFolien, folienText, minutesText } from "./selbstlern.js";
const SL_at = (next) => solutionRelease(next, null, 0).at;   // Beginn der nächsten Sitzung (ms) oder null

/* ---------- Leitpräsentation (Nachtrag 75): Folientexte im Browser der Lehrkraft lesen (PDF.js) – refs: nur Folien, die ein Feibeitsblatt nennen;
   marks (Umbau 4.H5): die unsichtbare Zeile „Unterricks-Station: n“ je Folie → [{n: Folie, station}] ---------- */
let pdfjsP = null;
function pdfjs() {
  if (!pdfjsP) pdfjsP = lazy(import("/vendor/pdf.min.mjs")).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href; return m; });
  return pdfjsP;
}
export async function guideTexts(bytes) {
  const lib = await pdfjs(), { textItems } = await lazy(import("./sharepres.js"));
  const doc = await lazyWorker(lib.getDocument({ data: bytes, isEvalSupported: false }).promise);
  try {
    const refs = [], marks = [];
    for (let n = 1; n <= Math.min(doc.numPages, GUIDE_LIMITS.pages); n++) {
      const page = await doc.getPage(n), tc = await page.getTextContent();
      const parts = (tc.items || []).map((it) => (typeof it.str === "string" ? it.str : "")).filter(Boolean);
      const items = await textItems(lib, page, page.getViewport({ scale: 1 })), station = stationMarkOf(slideTextLines(items), items);
      if (station !== null) marks.push({ n, station });
      page.cleanup();
      // Wörter stehen in PDFs mal in einem Stück, mal getrennt: beide Lesarten (mit und ohne Leerzeichen zwischen den Stücken)
      const text = parts.join(" ") + " | " + parts.join("");
      if (/feibeitsbl/i.test(text)) refs.push({ n, text: text.slice(0, GUIDE_LIMITS.text) });
    }
    return { pages: doc.numPages, refs, marks };
  } finally { try { doc.destroy(); } catch {} }
}
export const GUIDE_CARD_TEXT = "Die Schüler:innen sehen jede Folie direkt über dem Auftrag der Station, zu der sie gehört. Claude schreibt die Station unsichtbar auf jede Folie, und Unterricks liest sie beim Hochladen. " +
  "Claude erstellt die Präsentation am Ende der Umplanung als PDF.";
export const GUIDE_LOOSE_TEXT = "Die Folien sind keiner Station zugeordnet: Die Schüler:innen klicken die ganze Präsentation über dem Ablaufplan selbst durch. Ein Feibeitsblatt erscheint bei ihnen erst, wenn sie die Folie erreichen, " +
  "die das Wort „Feibeitsblatt“ zusammen mit seinem Titel nennt. Unter „Folien der Stationen“ ordnen Sie die Folien zu.";

// solutionNext = nächste Sitzung der Lerngruppe ({date, startTime} oder null) – ab ihrem Beginn sehen die Schüler:innen die Musterlösung (Nachtrag 63);
// cancel = „Diese Sitzung fällt aus …“ (Umbau 3.H4 Teil B): {why() → Grund, weshalb das nicht geht, oder "", open()};
// onFilesChanged = Materialliste der Sitzung neu zeichnen (nach „Jetzt freigeben“)
export function substituteCards({ id, st, L, ctx, analog, reload, openDraft, flushPortal, teacherNext = () => null, previousStop = () => null, solutionNext = () => null, onFilesChanged = () => {}, cancel = null }) {
  const mainBox = h("div");
  const side = h("section", { class: "card sick selfside", "aria-labelledby": "sl-side-h" });
  const status = () => (st.sub ? st.sub.status : null);

  function start() {
    if (status() === "aktiv") { toast("Für diese Sitzung ist noch eine ältere Vertretung aktiv – stellen Sie oben zuerst die ursprüngliche Planung wieder her.", "err", 7000); mainBox.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    flushPortal();
    const active = status() === SELBSTLERN;
    claudeHandoff({ title: "Selbstlern-Phase mit Claude entwickeln",
      intro: "Claude liest die geplante Sitzung, behält Lerninhalte und Stundenziel und entwickelt mit Ihnen mindestens drei Ideen für eine Selbstlern-Sitzung, die vollständig ohne Lehrkraft funktioniert" +
        (analog ? " – in Jahrgang 5/6 als analoge Stationen auf Papier (Laufzettel, Arbeitsblätter, Lösungskontrolle auf Ihrer Druckliste; die Aufsicht teilt nur aus)."
          : " – als Stationen, z. B. eine selbst erklärende Präsentation, ein Feibeitsblatt, ein KI-Chatbot, dem die Schüler:innen etwas erklären, oder ein YouTube-Video, das Sie freigeben.") +
        " Erst nach Ihrer ausdrücklichen Zustimmung im Chat baut Claude die Sitzung über den Connector um; muss vorher Material gelöscht werden, sagt Claude Ihnen genau, welches." +
        // Nachtrag 75
        " Die Schüler:innen arbeiten allein: Claude plant Arbeitsaufträge für zwei Drittel der Zeit und wechselt die Methoden" + (analog ? "." : "; gesichert wird über das Feibeitsblatt " +
          "(KI-Rückmeldung, Checkliste, Musterlösungen). Am Ende erstellt Claude eine Leitpräsentation, die die Schüler:innen durch die Stunde führt – Sie laden sie hier in der Karte „Selbstlern-Phase“ hoch.") +
        (active ? " Die Sitzung ist schon eine Selbstlern-Phase – Claude überarbeitet sie mit Ihnen." : ""),
      after: "Wenn Claude die Sitzung mit „save_selbstlern“ umgestellt hat, kommen Sie hierher zurück: Die Karte „Selbstlern-Phase“ oben auf dieser Seite zeigt die Stationen. Feibeitsblätter aus dem Chat legen Sie dort bzw. unter „Feibeitsblatt“ an.",
      chatName: () => selbstlernChatName(ctx()),
      prompt: () => claudeSelbstlernPrompt({ ...ctx(), previousStop: previousStop(), teacherNextDate: teacherNext(), active: status() === SELBSTLERN }) });
  }

  function paintSide() {
    const s = st.sub, why = cancel ? cancel.why() : "";
    clear(side).append(...nn(h("h2", { id: "sl-side-h", text: "Ohne Lehrkraft" }),
      s && s.status === SELBSTLERN ? h("p", { class: "small" }, h("span", { class: "badge ink", text: "Selbstlern-Phase aktiv" }), " seit " + fmtTime(s.confirmedAt || s.updatedAt))
        : s && s.status === "aktiv" ? h("p", { class: "small" }, h("span", { class: "badge ink", text: "Ältere Vertretung aktiv" }), " seit " + fmtTime(s.confirmedAt || s.updatedAt))
          : s && s.status === "vorschlag" ? h("p", { class: "small" }, h("span", { class: "badge", text: "Älterer Vertretungsvorschlag" }), " – siehe oben.") : null,
      h("button", { class: "btn sickbtn", type: "button", onclick: start }, SELBSTLERN_BUTTON),
      h("p", { class: "hint", text: "Claude (Ihr Pro-Abo in claude.ai, über den Connector) entwickelt mit Ihnen mindestens drei Ideen für eine Selbstlern-Phase, die ohne Lehrkraft funktioniert, und baut die Sitzung erst nach Ihrer Zustimmung um. Die ursprüngliche Planung wird archiviert und lässt sich wiederherstellen." }),
      cancel ? h("button", { class: "btn sickbtn", type: "button", id: "cancel-btn", disabled: why ? true : null, "aria-describedby": why ? "cancel-why" : "cancel-hint", onclick: () => cancel.open() }, "Diese Sitzung fällt aus …") : null,
      cancel ? h("p", { class: "hint", id: why ? "cancel-why" : "cancel-hint", text: why || "Die Klasse arbeitet auch nicht allein? Unterricks fragt Sie, ob die Stunden auf die nächsten freien Termine rücken, ob diese ohne Termin bleibt oder ob sie in den Papierkorb kommt." }) : null));
  }

  /* ======================= Selbstlern-Phase ======================= */
  const fileOf = (fid) => st.files.find((f) => f.id === fid) || null;
  const draftOf = (did) => st.drafts.find((d) => d.id === did) || null;
  const sheetOf = (code) => st.sheets.find((s) => s.code === code) || null;
  const fileState = (f) => (!f ? h("span", { class: "warnc", text: "Datei fehlt (gelöscht?) – bitte mit Claude überarbeiten." })
    : f.area === "archive" ? h("span", { class: "warnc", text: "„" + f.name + "“ liegt im Archiv – die Schüler:innen sehen es nicht." })
      : h("span", null, "„" + f.name + "“", f.area === "print" ? h("span", { class: "muted", text: " – auf Ihrer Druckliste" }) : null, f.status !== "ready" ? h("span", { class: "muted", text: " – wird noch gedruckt" }) : null));
  const draftButton = (dr, label) => h("button", { class: "btn small", type: "button", onclick: () => openDraft(dr, { onSaved: () => paint(), onCreated: () => paint() }) }, label);
  function stationRef(s, p) {
    if (s.typ === "praesentation" || s.typ === "material") return h("p", { class: "sl-ref small" }, h("strong", { text: "Datei: " }), fileState(fileOf(s.fileId)));
    if (s.typ === "feibeitsblatt") {
      if (s.code) { const sh = sheetOf(s.code); return h("p", { class: "sl-ref small" }, h("strong", { text: "Feibeitsblatt: " }), (sh ? "„" + sh.title + "“, " : "") + "Code " + formatCode(s.code)); }
      const dr = draftOf(s.draftId);
      if (dr && dr.status === "created" && dr.sheetCode) return h("p", { class: "sl-ref small" }, h("strong", { text: "Feibeitsblatt: " }), "„" + ((dr.data && dr.data.title) || "Feibeitsblatt") + "“, Code " + formatCode(dr.sheetCode));
      if (!dr) return h("p", { class: "sl-ref small warnc", text: "Der Feibeitsblatt-Entwurf fehlt – bitte mit Claude überarbeiten." });
      return h("div", { class: "sl-ref sl-todo" }, h("p", { class: "small", text: "Feibeitsblatt „" + ((dr.data && dr.data.title) || "Entwurf") + "“ ist noch nicht angelegt – die Schüler:innen können diese Station erst bearbeiten, wenn Sie es anlegen." }),
        draftButton(dr, "Feibeitsblatt prüfen und anlegen"));
    }
    if (s.typ === "video" && s.video) return h("p", { class: "sl-ref small" }, h("strong", { text: "YouTube-Video" + (s.video.start ? " ab " + fmtVideoStart(s.video.start) : "") + ": " }),
      h("a", { href: youtubeUrl(s.video), target: "_blank", rel: "noopener noreferrer" }, "auf YouTube ansehen", h("span", { class: "sr-only", text: " (öffnet in neuem Tab)" })),
      h("span", { class: "muted", text: " – die Schüler:innen laden es erst mit einem Klick (youtube-nocookie.com)." }));
    if (s.typ === "erklaermedium") return mediaRef(s);
    if (s.typ === "erklaer_chatbot" && s.bot) return h("div", { class: "sl-ref" }, h("p", { class: "small" }, h("strong", { text: "Die Schüler:innen erklären dem Chatbot: " }), s.bot.erklaeren),
      h("details", { class: "box small" }, h("summary", null, "Woran der Chatbot eine gute Erklärung erkennt (nur für Sie)"),
        h("p", { class: "lp-cap", text: "Kernpunkte" }), h("ul", null, s.bot.kernpunkte.map((x) => h("li", { text: x }))),
        s.bot.fehlvorstellungen.length ? h("p", { class: "lp-cap", text: "Fehlvorstellungen, nach denen er fragt" }) : null,
        s.bot.fehlvorstellungen.length ? h("ul", null, s.bot.fehlvorstellungen.map((x) => h("li", { text: x }))) : null));
    if (s.typ === "escape_room") {
      const room = p.escape_room, dr = draftOf(p.escapeDraftId);
      if (!room) return null;
      const made = dr && dr.status === "created" && dr.sheetCode;
      return h("div", { class: "sl-ref escbox" }, h("div", { class: "row between" }, h("strong", { text: "Escape-Room „" + room.name + "“" }), h("span", { class: "badge mono", text: "Lösungswort " + room.wort })),
        h("p", { class: "small", text: made ? "Finale-Feibeitsblatt angelegt (Code " + formatCode(dr.sheetCode) + ")." : "Das Finale-Feibeitsblatt ist noch nicht angelegt – erst dann führt der Tunnel am Ende ins Feibeitsblatt." }),
        h("div", { class: "row" }, h("button", { class: "btn small", type: "button", onclick: () => go("#/lk/escape/" + id) }, "Escape-Room ansehen (Vorschau)"),
          !made && dr ? draftButton(dr, "Finale-Feibeitsblatt prüfen und anlegen") : null));
    }
    return null;
  }
  /* ---------- Nachtrag 75: Erklärvideo bzw. -podcast je Station und die Leitpräsentation ---------- */
  const fileInput = (accept, onFile) => {
    const el = h("input", { type: "file", accept, class: "sr-only", tabindex: "-1", "aria-hidden": "true" });
    el.addEventListener("change", () => { const f = el.files && el.files[0]; el.value = ""; if (f) onFile(f); });
    return el;
  };
  const refocus = (elId) => { const el = document.getElementById(elId); if (el) el.focus(); };
  function mediaRef(s) {
    const f = s.fileId ? fileOf(s.fileId) : null, ok = f && f.area !== "archive" && isMediaMime(f.mime);
    const stat = h("p", { class: "small sl-media-stat", role: "status" }), btnId = "sl-media-" + s.nr;
    const input = fileInput("video/mp4,video/quicktime,audio/mp4,audio/mpeg,audio/aac,audio/wav,.mp4,.mov,.m4a,.mp3,.aac,.wav", (file) => uploadMedia(s, file, btn, stat, btnId));
    const btn = h("button", { class: "btn small" + (ok ? "" : " primary"), type: "button", id: btnId, onclick: () => input.click() }, ok ? "Andere Datei hochladen" : "Erklärvideo oder -podcast hochladen");
    const del = ok ? h("button", { class: "btn small", type: "button", onclick: (e) => removeMedia(s, f, e.currentTarget, btnId) }, "Datei entfernen") : null;
    return h("div", { class: "sl-ref sl-media" },
      ok ? h("p", { class: "small" }, h("strong", { text: "Datei: " }), "„" + f.name + "“ (" + (/^video\//.test(f.mime) ? "Video" : "Audio") + ", " + fmtBytes(f.size) + ")",
        h("span", { class: "muted", text: " – die Schüler:innen spielen sie in Unterricks ab und sehen, dass eine KI sie erstellt hat." }))
        : h("p", { class: "small warnc", text: "Noch keine Datei: Laden Sie hier das Erklärvideo bzw. den Erklär-Podcast hoch, den Claude mit Gemini Notebook erstellt hat (" + MEDIA_KINDS_TEXT +
          ", höchstens " + Math.round(MEDIA_MAX_BYTES / 1e6) + " MB). Bis dahin sehen die Schüler:innen an dieser Station einen Hinweis." }),
      h("div", { class: "row" }, btn, del), input, stat);
  }
  async function uploadMedia(s, file, btn, stat, btnId) {
    if (file.size > MEDIA_MAX_BYTES) { stat.textContent = "Die Datei ist zu groß (höchstens " + Math.round(MEDIA_MAX_BYTES / 1e6) + " MB) – bitten Sie Claude bzw. Gemini Notebook um eine kürzere Fassung."; return; }
    await busy(btn, async () => {
      try {
        stat.textContent = "Wird hochgeladen …";
        await upload("/api/teacher/lessons/" + id + "/selbstlern/media?station=" + s.id + "&name=" + encodeURIComponent(file.name), file, T.token,
          (x) => { stat.textContent = "Wird hochgeladen … " + Math.round(x * 100) + " %"; });
        toast("„" + file.name + "“ hängt jetzt an Station " + s.nr + ".", "ok");
        await reload(); refocus(btnId);
      } catch (e) { stat.textContent = ""; errToast(e); }
    }, "Lädt …");
  }
  async function removeMedia(s, f, btn, btnId) {
    if (!(await confirmDialog("Datei entfernen?", "„" + f.name + "“ wird gelöscht; die Schüler:innen sehen an Station " + s.nr + " dann einen Hinweis.", "Entfernen"))) return;
    await busy(btn, async () => {
      try { await tapi("DELETE", "/api/teacher/lessons/" + id + "/selbstlern/media?station=" + s.id); toast("Datei entfernt.", "ok"); await reload(); refocus(btnId); } catch (e) { errToast(e); }
    });
  }
  const codeOfDraft = (did) => { const dr = draftOf(did); return dr && dr.status === "created" && dr.sheetCode ? dr.sheetCode : null; };
  function guideNode(d) {
    if (d.analog) return null;
    const g = d.guide && fileOf(d.guide.fileId) ? d.guide : null, gf = g ? fileOf(g.fileId) : null;
    const stat = h("p", { class: "small sl-guide-stat", role: "status" });
    const input = fileInput("application/pdf,.pdf", (file) => uploadGuide(file, up, stat));
    const up = h("button", { class: "btn" + (g ? "" : " primary"), type: "button", id: "sl-guide-up", onclick: () => input.click() }, g ? "Andere Leitpräsentation hochladen" : "Leitpräsentation hochladen (PDF)");
    const del = g ? h("button", { class: "btn", type: "button", onclick: (e) => removeGuide(gf, e.currentTarget) }, "Leitpräsentation entfernen") : null;
    const ask = h("button", { class: "btn", type: "button", onclick: () => claudeHandoff({ title: "Leitpräsentation mit Claude erstellen",
      intro: "Claude liest die Stationen dieser Selbstlern-Phase und erstellt eine Präsentation, die die Schüler:innen Schritt für Schritt durch die Stunde führt – erst den Aufbau zum Abstimmen, dann die PDF.",
      after: "Laden Sie die PDF von Claude hier in der Karte „Selbstlern-Phase“ unter „Leitpräsentation hochladen“ hoch.",
      chatName: () => selbstlernChatName(ctx()) + " - Leitpräsentation", prompt: () => claudeGuidePrompt(ctx()) }) }, "Leitpräsentation mit Claude erstellen");
    // Feibeitsblätter der Stationen: ab welcher Folie sie erscheinen (wie bei den Schüler:innen: Titel des Blattes und der Station)
    const locks = g && !g.folien ? guideLocks(g, sheetTitles(d, st.sheets.concat(st.drafts.filter((x) => x.status === "created" && x.sheetCode).map((x) => ({ code: x.sheetCode, title: (x.data && x.data.title) || "" }))), codeOfDraft)) : {};
    const fbs = d.stationen.filter((x) => x.typ === "feibeitsblatt");
    const lockList = g && !g.folien && fbs.length ? h("ul", { class: "small sl-locks" }, fbs.map((x) => {
      const code = x.code || codeOfDraft(x.draftId);
      return h("li", null, h("strong", { text: "Station " + x.nr + " („" + x.titel + "“): " }), !code ? "Feibeitsblatt noch nicht angelegt – die Zuordnung zeigt sich danach."
        : locks[code] ? "erscheint ab Folie " + locks[code] : h("span", { class: "warnc", text: "keine Folie nennt dieses Feibeitsblatt mit seinem Titel – es ist von Beginn an sichtbar." }));
    })) : null;
    return h("div", { class: "sl-guide", role: "group", "aria-labelledby": "sl-guide-h" }, h("h3", { id: "sl-guide-h", tabindex: "-1", text: "Leitpräsentation (Folien an den Stationen)" }),
      h("p", { class: "small", text: GUIDE_CARD_TEXT }),
      g ? h("p", { class: "small" }, h("strong", { text: "Hochgeladen: " }), "„" + gf.name + "“" + (g.pages ? " – " + g.pages + " Folien" : ""))
        : h("p", { class: "small warnc", text: "Noch keine Leitpräsentation – bis dahin sehen die Schüler:innen nur den Ablaufplan und alle Feibeitsblätter von Beginn an." }),
      g && !g.folien ? h("p", { class: "small", text: GUIDE_LOOSE_TEXT }) : null,
      g && g.pruefen ? h("p", { class: "small warnc", text: "Bitte die Folien der Stationen prüfen." }) : null,
      lockList, g && g.pages ? folienPanel(d, g) : null, h("div", { class: "row" }, up, del, ask), input, stat);
  }
  /* „Folien der Stationen“ (Umbau 4.H5) – wie „Phasen der Folien“ (session.js): je Station die Folie, mit der sie beginnt, zuletzt der Schluss */
  function folienPanel(d, g) {
    const row = (elId, name, n) => {
      const sel = h("select", { id: elId }, h("option", { value: "" }, "keine Folie"), Array.from({ length: g.pages }, (_, i) => h("option", { value: String(i + 1), selected: n === i + 1 ? true : null }, "Folie " + (i + 1))));
      return { sel, el: h("div", { class: "phaserow" }, h("label", { for: elId }, name, h("span", { class: "muted", text: " beginnt bei" })), sel) };
    };
    const rows = d.stationen.filter((x) => x.id).map((x) => ({ id: x.id, ...row("sl-fol-" + x.nr, "Station " + x.nr + " „" + x.titel + "“" + (x.fallbeispiel ? " (" + x.fallbeispiel + ")" : ""), g.folien ? g.folien.ab[x.id] : 0) }));
    const end = row("sl-fol-end", "Schluss", g.folien ? g.folien.schluss : 0), num = (x) => Number(x.sel.value) || null;
    const read = () => ({ ab: Object.fromEntries(rows.map((x) => [x.id, num(x)])), schluss: num(end) });
    const overview = h("p", { class: "small muted", text: folienText(g.folien, d.stationen, g.pages) }), err = h("p", { class: "small err", role: "alert" });
    const save = (btn, body, done) => busy(btn, async () => {
      try {
        await tapi("PUT", "/api/teacher/lessons/" + id + "/selbstlern/folien", { body: { fileId: g.fileId, ...body } });
        toast(done, "ok");
        await reload();
        const box = document.getElementById("sl-folien"); if (box) { box.open = true; box.querySelector("summary").focus(); }
      } catch (e) { err.textContent = "Nicht gespeichert: " + e.message; }
    }, "Speichert …");
    const saveBtn = h("button", { class: "btn primary", type: "button", onclick: () => {
      const v = read(), r = checkFolien(v, d.stationen, g.pages);
      err.textContent = r.error || "";
      if (!r.error) save(saveBtn, v, r.folien ? "Zuordnung gespeichert – die Folien stehen an ihren Stationen." : "Zuordnung entfernt – die Präsentation steht über dem Ablaufplan.");
    } }, "Zuordnung speichern");
    const del = g.folien ? h("button", { class: "btn", type: "button", onclick: () => save(del, { ab: {}, schluss: null }, "Zuordnung entfernt – die Präsentation steht über dem Ablaufplan.") }, "Zuordnung entfernen") : null;
    for (const x of [...rows, end]) x.sel.addEventListener("change", () => { const r = checkFolien(read(), d.stationen, g.pages); err.textContent = ""; if (!r.error) overview.textContent = folienText(r.folien, d.stationen, g.pages) + " (noch nicht gespeichert)"; });
    return h("details", { class: "box phasebox", id: "sl-folien" }, h("summary", null, "Folien der Stationen", h("span", { class: "muted small", text: g.folien ? " – zugeordnet" : " – keine Zuordnung" })),
      h("div", { class: "stack phasebody" }, h("p", { class: "hint", text: "Eine Station reicht bis zur Folie vor dem nächsten Anfang. Folien vor dem ersten Anfang und die Schlussfolien sehen alle – vor der ersten und nach der letzten Station." }),
        h("div", { class: "phaserows" }, rows.map((x) => x.el), end.el), overview, err, h("div", { class: "row" }, saveBtn, del)));
  }
  async function uploadGuide(file, btn, stat) {
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") { stat.textContent = "Bitte die Leitpräsentation als PDF-Datei wählen."; return; }
    if (file.size > GUIDE_LIMITS.bytes) { stat.textContent = "Die PDF ist zu groß (höchstens " + Math.round(GUIDE_LIMITS.bytes / 1024 ** 2) + " MB)."; return; }
    await busy(btn, async () => {
      try {
        stat.textContent = "Die Folien werden gelesen …";
        let info;
        try { info = await guideTexts(new Uint8Array(await file.arrayBuffer())); } catch { stat.textContent = "Diese PDF ließ sich nicht lesen – ist es die Leitpräsentation von Claude?"; return; }
        if (info.pages > GUIDE_LIMITS.pages) { stat.textContent = "Die Leitpräsentation hat höchstens " + GUIDE_LIMITS.pages + " Folien."; return; }
        stat.textContent = "Wird hochgeladen …";
        const r = await upload("/api/teacher/lessons/" + id + "/selbstlern/guide?name=" + encodeURIComponent(file.name), file, T.token,
          (x) => { stat.textContent = "Wird hochgeladen … " + Math.round(x * 100) + " %"; }, "application/pdf");
        const saved = await tapi("PUT", "/api/teacher/lessons/" + id + "/selbstlern/guide", { body: { fileId: r.file.id, pages: info.pages, refs: info.refs, marks: info.marks } });
        toast(saved.guide && saved.guide.folien ? "Leitpräsentation hochgeladen – die Folien stehen an ihren Stationen." : "Leitpräsentation hochgeladen – Unterricks konnte die Folien keiner Station zuordnen. Das geht unter „Folien der Stationen“.", "ok", 7000);
        await reload(); refocus("sl-guide-h");
      } catch (e) { stat.textContent = ""; errToast(e); }
    }, "Lädt …");
  }
  async function removeGuide(gf, btn) {
    if (!(await confirmDialog("Leitpräsentation entfernen?", "„" + gf.name + "“ wird gelöscht. Die Schüler:innen sehen dann nur den Ablaufplan und alle Feibeitsblätter von Beginn an.", "Entfernen"))) return;
    await busy(btn, async () => {
      try { await tapi("DELETE", "/api/teacher/lessons/" + id + "/selbstlern/guide"); toast("Leitpräsentation entfernt.", "ok"); await reload(); refocus("sl-guide-up"); } catch (e) { errToast(e); }
    });
  }
  /* Musterlösung (Nachtrag 63): Name, ab wann die Schüler:innen sie sehen, „Jetzt freigeben“ – ohne Musterlösung nichts (ältere Selbstlern-Phasen bleiben, wie sie waren) */
  let solFocus = null, solTimer = null;   // nach „Jetzt freigeben“ verschwindet der Knopf: der Fokus geht auf den neuen Zustand (nie verloren)
  function solutionNode() {
    clearTimeout(solTimer);
    const sols = st.files.filter((f) => f.solution && f.area !== "archive");
    if (!sols.length) return null;
    const next = solutionNext(), now = Date.now();
    // zum Beginn der nächsten Sitzung wird die Musterlösung frei: dann zeigt die Karte das von selbst (nicht, solange der Fokus in ihr steht – dann beim nächsten Neuzeichnen)
    const at = SL_at(next);
    if (at !== null && at > now && at - now < 864e5 && sols.some((f) => !f.solution.releasedAt)) solTimer = setTimeout(() => { if (mainBox.isConnected && !mainBox.contains(document.activeElement)) paint(); }, at - now + 1000);
    const box = h("div", { class: "sl-solution", "aria-labelledby": "sl-sol-h", role: "group" }, h("h3", { id: "sl-sol-h", text: "Musterlösung" }),
      h("p", { class: "small", text: "Die Schüler:innen sehen die Musterlösung in dieser Sitzung erst ab dem Beginn der nächsten Sitzung dieser Lerngruppe – vorher weder in der Liste noch über einen Link. Mit „Jetzt freigeben“ geben Sie sie sofort frei." }),
      h("ul", { class: "sl-sols" }, sols.map((f) => {
        const r = solutionRelease(next, f.solution.releasedAt, now), stEl = h("span", { class: "sl-sol-state" + (r.released ? " okc" : ""), tabindex: "-1", text: solutionStateText(next, f.solution.releasedAt, now) });
        if (solFocus === f.id) { solFocus = null; queueMicrotask(() => { if (stEl.isConnected) stEl.focus(); }); }
        return h("li", { class: "sl-sol" }, h("p", { class: "small" }, h("strong", { text: "„" + f.name + "“" }), f.area !== "student" ? h("span", { class: "warnc", text: " – liegt nicht beim Material für die Schüler:innen (sie sehen sie nicht)" }) : null,
          h("br"), stEl),
          !r.released && f.area === "student" ? h("button", { class: "btn small", type: "button", onclick: (e) => releaseSolution(e.currentTarget, f) }, "Jetzt freigeben") : null);
      })),
      analog ? h("p", { class: "hint", text: SOLUTION_ANALOG_HINT }) : null);
    return box;
  }
  async function releaseSolution(btn, f) {
    if (!(await confirmDialog("Musterlösung jetzt freigeben?", "„" + f.name + "“ ist dann sofort für die Schüler:innen sichtbar – nicht erst zu Beginn der nächsten Sitzung. Das lässt sich nicht zurücknehmen.", "Jetzt freigeben"))) return;
    await busy(btn, async () => {
      try {
        const r = await tapi("POST", "/api/teacher/files/" + f.id + "/release");
        Object.assign(f, r.file);
        solFocus = f.id; paint(); onFilesChanged();
        toast("Die Musterlösung ist jetzt für die Schüler:innen sichtbar.", "ok");
      } catch (e) { errToast(e); }
    });
  }
  function paintSelbstlern() {
    const s = st.sub, p = s.proposal || {}, d = readSelbstlern(p) || { stationen: [], material: [], einleitung: "", hausaufgabe: "", hinweisAufsicht: "", analog };
    const ar = s.archive || {}, archived = st.files.filter((f) => f.area === "archive");
    // ursprüngliche Feibeitsblätter, auf die eine Station verweist, sind nicht archiviert (die Schüler:innen sehen sie an der Station)
    const arSheets = (ar.sheets || []).filter((x) => x && !d.stationen.some((y) => y.code === x.code));
    const total = minutesText(d.stationen), due = teacherNext();
    const own = st.files.filter((f) => f.source === SELBSTLERN && f.area !== "archive");
    // die Musterlösung (Nachtrag 63) gehört in keine Station – sie steht im eigenen Abschnitt
    const loose = own.filter((f) => !f.solution && f.status !== "processing" && !(d.guide && d.guide.fileId === f.id) && !d.stationen.some((x) => x.fileId === f.id) && !d.material.includes(f.id));
    clear(mainBox).append(h("section", { class: "card substitute selbstlern", "aria-labelledby": "sl-h" },
      h("div", { class: "section-title" }, h("h2", { id: "sl-h", text: "Selbstlern-Phase" }), h("span", { class: "badge ink", text: "seit " + fmtTime(s.confirmedAt || s.updatedAt) })),
      h("p", { class: "small", text: "Sie sind zu dieser Sitzung nicht da: Die Schüler:innen arbeiten die Stationen selbstständig ab. Die ursprüngliche Planung ist archiviert – mit „Wiederherstellen“ wird die Sitzung wieder eine normale Sitzung." }),
      h("h3", { text: "Das sehen die Schüler:innen ganz oben" }),
      h("div", { class: "notice sl-intro" }, h("p", { text: selbstlernIntro(L().date, d.analog) }), d.einleitung ? h("p", { text: d.einleitung }) : null),
      guideNode(d),   // Nachtrag 75: Leitpräsentation
      h("h3", { text: "Ablaufplan: " + d.stationen.length + (d.stationen.length === 1 ? " Station" : " Stationen") + (total ? " (" + total + ")" : "") }),
      h("ol", { class: "sub-steps sl-stations" }, d.stationen.map((x) => h("li", null,
        h("div", { class: "row between sl-head" }, h("strong", { text: x.titel }), h("span", { class: "row" }, x.fallbeispiel ? h("span", { class: "badge", text: "Fallbeispiel: " + x.fallbeispiel }) : null, h("span", { class: "badge sl-typ", text: stationLabel(x.typ) }), x.minuten ? h("span", { class: "badge", text: "ca. " + x.minuten + " min" }) : null)),
        renderMarkdown(x.anleitung || ""), stationRef(x, p)))),
      d.material.length ? h("p", { class: "small" }, h("strong", { text: "Weiteres Material: " }), d.material.map((fid) => { const f = fileOf(fid); return f ? "„" + f.name + "“" : "(fehlt)"; }).join(", ")) : null,
      // KI-Chatbots der Schüleransicht (Teil B): wann es sie gibt – damit die Lehrkraft es weiß
      !d.analog ? h("p", { class: "small sl-ai" }, h("strong", { text: "KI-Chatbots für die Schüler:innen: " }), (d.stationen.some((x) => x.typ === "erklaer_chatbot") ? "der Erklär-Chatbot der Station und " : "") +
        "ganz unten die KI-Begriffshilfe – nur nach Einwilligung der Schüler:innen, ab dem Beginn dieser Sitzung bis zum Beginn der nächsten Sitzung mit Ihnen (ohne angelegte nächste Sitzung bis 7 Tage nach dem Ende). " +
        "Die KI-Begriffshilfe lässt sich in den Sitzungsdaten ausschalten; der Erklär-Chatbot gehört zur Station.") : null,
      loose.length ? h("p", { class: "small warnc", text: "Material der Selbstlern-Phase ohne Station (die Schüler:innen sehen es trotzdem): " + loose.map((f) => "„" + f.name + "“").join(", ") + " – brauchen Sie es nicht, löschen Sie es unten im Material." }) : null,
      solutionNode(),   // Nachtrag 63: Musterlösung – für die Schüler:innen erst ab dem Beginn der nächsten Sitzung (nur, wenn es eine gibt)
      h("h3", { text: "Hausaufgabe (für die Schüler:innen von Anfang an sichtbar)" }),
      h("div", { class: "sl-hw" }, h("p", { class: "small due", text: due ? "Bis zur nächsten Sitzung mit Ihnen am " + fmtDay(due) + ":" : "Bis zur nächsten Sitzung mit Ihnen (noch keine angelegt):" }),
        paintPortalPreview(h("div", { class: "hwtext" }), L().homework || d.hausaufgabe || "")),
      d.hinweisAufsicht ? h("details", { class: "box" }, h("summary", null, "Hinweis für die Aufsicht"), h("p", { class: "small sl-note", text: d.hinweisAufsicht })) : null,
      h("h3", { text: "Ursprüngliche Planung (archiviert)" }),
      h("p", { class: "small", text: [archived.length ? archived.length + " Datei(en): " + archived.map((f) => f.name).join(", ") : "keine Dateien",
        arSheets.length ? "Feibeitsblätter: " + arSheets.map((x) => x.title + " (" + formatCode(x.code) + ")").join(", ") : null,
        ar.homework ? "Hausaufgabe: " + ar.homework.slice(0, 120) : null].filter(Boolean).join(" · ") }),
      ar.portal ? h("details", { class: "box" }, h("summary", null, "Ursprünglicher Schulportal-Eintrag"), portalPreview(ar.portal)) : null,
      h("div", { class: "row sl-acts" },
        h("button", { class: "btn", type: "button", onclick: (e) => transfer(e.currentTarget) }, "Ursprüngliche Planung in eine andere Sitzung übernehmen"),
        h("button", { class: "btn danger", type: "button", onclick: (e) => restore(e.currentTarget) }, "Wiederherstellen – zurück zur normalen Sitzung"))));
  }

  /* ======================= ältere Vertretungen (nur lesen, verwerfen, wiederherstellen) ======================= */
  const list = (arr) => h("ul", null, arr.map((x) => h("li", { text: x })));
  function stepsNode(p) {
    return h("ol", { class: "sub-steps" }, (p.schritte || []).map((x) => h("li", null,
      h("div", { class: "row between" }, h("strong", { text: x.titel }), h("span", { class: "row" }, x.minuten ? h("span", { class: "badge", text: "ca. " + x.minuten + " min" }) : null, x.abgabe ? h("span", { class: "badge ink", text: "Abgabe" }) : null)),
      renderMarkdown(x.anleitung || ""))));
  }
  function escapeNode(p, active) {
    const r = p.escape_room;
    if (!r || !Array.isArray(r.stationen)) return null;
    return h("div", { class: "escbox" }, h("div", { class: "row between" }, h("strong", { text: "Escape-Room „" + r.name + "“" }), h("span", { class: "badge mono", text: "Lösungswort " + r.wort })),
      h("ol", { class: "small" }, r.stationen.map((x) => h("li", { text: x.titel }))),
      h("p", { class: "small muted", text: "Finale: Feibeitsblatt „" + ((r.feibeitsblatt || {}).titel || "") + "“" + (active && p.escapeSheet ? " (Code " + formatCode(p.escapeSheet) + ")." : ".") }),
      h("button", { class: "btn small", type: "button", onclick: () => go("#/lk/escape/" + id) }, "Escape-Room ansehen (Vorschau)"));
  }
  function paintOldProposal() {
    const s = st.sub, p = s.proposal || {}, a = p.analyse || {};
    clear(mainBox).append(h("section", { class: "card substitute", "aria-labelledby": "sub-old-h" },
      h("div", { class: "section-title" }, h("h2", { id: "sub-old-h", text: "Älterer Vertretungsvorschlag" }), h("span", { class: "badge", text: "nicht bestätigt" })),
      h("p", { class: "small", text: "Claude hat diesen Vorschlag am " + fmtTime(s.updatedAt) + " gespeichert. Vertretungsvorschläge lassen sich nicht mehr bestätigen: Kann die Lehrkraft nicht da sein, baut Unterricks die Sitzung jetzt in eine Selbstlern-Phase um („" + SELBSTLERN_BUTTON + "“). Die Sitzung ist unverändert." }),
      h("div", { class: "meta-grid" },
        h("div", null, h("div", { class: "lp-cap", text: "Fachdidaktische Kompetenz" }), h("div", { class: "small", text: a.kompetenz || "–" })),
        h("div", null, h("div", { class: "lp-cap", text: "Stundenfrage" }), h("div", { class: "small", text: a.stundenfrage || "–" })),
        h("div", { class: "full" }, h("div", { class: "lp-cap", text: "Lerninhalte" }), (a.inhalte || []).length ? list(a.inhalte) : h("div", { class: "small muted", text: "–" }))),
      h("h3", { text: "Anleitung des Vorschlags" }), p.hinweis ? h("div", { class: "notice" }, p.hinweis) : null, stepsNode(p),
      (p.materialien || []).length ? h("p", { class: "small" }, h("strong", { text: "Material: " }), p.materialien.map((m) => m.titel).join(", ")) : null,
      escapeNode(p, false),
      p.schulportal ? h("details", { class: "box" }, h("summary", null, "Schulportal-Eintrag des Vorschlags"), portalPreview(p.schulportal)) : null,
      h("div", { class: "row", style: { marginTop: ".8rem" } }, h("button", { class: "btn ghost danger", type: "button", onclick: discard }, "Vorschlag verwerfen"))));
  }
  async function discard() {
    if (!(await confirmDialog("Vorschlag verwerfen", "Den älteren Vertretungsvorschlag (und seinen Feibeitsblatt-Entwurf) löschen? Die Sitzung bleibt unverändert.", "Verwerfen", true))) return;
    const draftId = ((st.sub || {}).proposal || {}).draftId;
    try { await tapi("POST", "/api/teacher/lessons/" + id + "/substitute/discard"); st.sub = null; st.drafts = st.drafts.filter((x) => x.id !== draftId); paint(); toast("Vorschlag verworfen.", "ok"); }
    catch (e) { errToast(e); }
  }
  function paintOldActive() {
    const s = st.sub, p = s.proposal || {}, ar = s.archive || {};
    const archived = st.files.filter((f) => f.area === "archive");
    clear(mainBox).append(h("section", { class: "card substitute active", "aria-labelledby": "sub-act-h" },
      h("div", { class: "section-title" }, h("h2", { id: "sub-act-h", text: "Vertretung aktiv" }), h("span", { class: "badge ink", text: "seit " + fmtTime(s.confirmedAt || s.updatedAt) })),
      h("p", { class: "small", text: "Die Schüler:innen sehen in dieser Sitzung den Hinweis auf Ihre Abwesenheit und die Anleitung mit " + (p.schritte || []).length + " Schritten. Material, Schulportal-Eintrag und Feibeitsblatt sind ausgetauscht (unten in den Abschnitten der Sitzung)." }),
      h("details", { class: "box" }, h("summary", null, "Anleitung für die Schüler:innen"), h("div", { class: "notice" }, p.hinweis || ""), stepsNode(p), p.abgabe ? h("p", { class: "small" }, h("strong", { text: "Abgabe: " }), p.abgabe) : null),
      escapeNode(p, true),
      h("h3", { text: "Ursprüngliche Planung (archiviert)" }),
      h("p", { class: "small", text: [archived.length ? archived.length + " Datei(en): " + archived.map((f) => f.name).join(", ") : "keine Dateien",
        (ar.sheets || []).length ? "Feibeitsblätter: " + ar.sheets.map((x) => x.title + " (" + formatCode(x.code) + ")").join(", ") : null,
        ar.homework ? "Hausaufgabe: " + ar.homework.slice(0, 120) : null].filter(Boolean).join(" · ") }),
      ar.portal ? h("details", { class: "box" }, h("summary", null, "Ursprünglicher Schulportal-Eintrag"), portalPreview(ar.portal)) : null,
      h("div", { class: "row", style: { marginTop: ".8rem" } },
        h("button", { class: "btn", type: "button", onclick: (e) => transfer(e.currentTarget) }, "Ursprüngliche Planung in eine andere Sitzung übernehmen"),
        h("button", { class: "btn danger", type: "button", onclick: (e) => restore(e.currentTarget) }, "Ursprüngliche Planung wiederherstellen"))));
  }

  /* ======================= Wiederherstellen und Übernehmen (Selbstlern-Phase und ältere Vertretung) ======================= */
  async function restore(btn) {
    const sl = status() === SELBSTLERN;
    const own = st.files.filter((f) => f.source === SELBSTLERN);
    const text = sl
      ? "Die Sitzung wird wieder eine normale Sitzung: Die archivierte Planung (Schulportal-Eintrag, Hausaufgabe, Material und Feibeitsblätter) kehrt zurück. " +
        (own.length ? "Das Material der Selbstlern-Phase wird gelöscht (" + own.map((f) => "„" + f.name + "“").join(", ") + "). " : "") +
        "Feibeitsblätter der Selbstlern-Phase bleiben im Feibeitsblatt erhalten (mit ihren Abgaben), werden aber aus der Sitzung entfernt."
      : "Das Vertretungsmaterial wird gelöscht, die archivierte Planung (Schulportal-Eintrag, Hausaufgabe, Material, Feibeitsblätter) kehrt in diese Sitzung zurück. Das Feibeitsblatt der Vertretung bleibt im Feibeitsblatt erhalten (mit seinen Abgaben), wird aber aus der Sitzung entfernt.";
    if (!(await confirmDialog(sl ? "Zurück zur normalen Sitzung?" : "Ursprüngliche Planung wiederherstellen", text, "Wiederherstellen", true))) return;
    await busy(btn, async () => {
      try {
        const r = await tapi("POST", "/api/teacher/lessons/" + id + "/substitute/restore");
        toast((sl ? "Wiederhergestellt – die Sitzung ist wieder eine normale Sitzung" : "Ursprüngliche Planung wiederhergestellt") +
          (r.removedSheets && r.removedSheets.length ? " (Feibeitsblätter " + r.removedSheets.map(formatCode).join(", ") + " im Feibeitsblatt weiterhin abrufbar)." : "."), "ok", 7000);
        reload();
      } catch (e) { errToast(e); }
    });
  }
  async function transfer(btn) {
    let lessons = [];
    await busy(btn, async () => { try { lessons = (await tapi("GET", "/api/teacher/lessons?subject=" + L().subject + "&klass=" + L().klass)).lessons.filter((x) => x.id !== id); } catch (e) { errToast(e); } });
    if (!lessons.length) { toast("Es gibt keine andere Sitzung dieser Klasse.", "err"); return; }
    lessons.sort((a, b) => ((a.date || "") < (b.date || "") ? -1 : 1));
    const next = lessons.find((x) => x.date && x.date > (L().date || "")) || lessons[lessons.length - 1];
    const sel = h("select", { "aria-label": "Zielsitzung" }, lessons.map((x) => h("option", { value: x.id, selected: x === next ? true : null }, (x.date ? fmtDay(x.date) : "ohne Datum") + " – " + x.title)));
    const withPortal = h("input", { type: "checkbox", checked: true });
    modal({ title: "Ursprüngliche Planung übernehmen", wide: true, body: (el) => el.append(
      h("p", { class: "small", text: "Kopiert das archivierte Material dieser Sitzung in die gewählte Sitzung. Der ursprüngliche Schulportal-Eintrag wird dort angehängt (ein vorhandener Eintrag bleibt erhalten)." }),
      h("div", { class: "field" }, h("label", null, "Zielsitzung"), sel), h("label", { class: "chk" }, withPortal, "Schulportal-Eintrag mit übernehmen"),
      h("p", { class: "hint", text: "Feibeitsblätter der ursprünglichen Planung verknüpfen Sie in der Zielsitzung bei Bedarf selbst (Abschnitt „Feibeitsblatt“ → „Vorhandenes Feibeitsblatt verknüpfen“)." })),
      actions: [{ label: "Abbrechen" }, { label: "Übernehmen", class: "primary", onClick: async () => {
        try {
          let copied = 0, offset = 0;
          for (let k = 0; k < 30 && offset !== null; k++) {   // in Stücken (Grenzen des Free-Plans)
            const r = await tapi("POST", "/api/teacher/lessons/" + id + "/substitute/transfer", { body: { targetLessonId: sel.value, portal: withPortal.checked, offset } });
            copied += r.copied; offset = r.next;
          }
          const t = lessons.find((x) => x.id === sel.value);
          toast(copied + " Datei(en)" + (withPortal.checked ? " und der Schulportal-Eintrag" : "") + " wurden in „" + (t ? t.title : "die Sitzung") + "“ übernommen.", "ok", 7000);
        } catch (e) { errToast(e); return false; }
      } }] });
  }

  function paint() {
    paintSide();
    const s = st.sub;
    if (!s) clear(mainBox);
    else if (s.status === SELBSTLERN) paintSelbstlern();
    else if (s.status === "vorschlag") paintOldProposal();
    else if (s.status === "aktiv") paintOldActive();
  }
  paint();
  return { main: mainBox, side, paint, paintSide };
}
