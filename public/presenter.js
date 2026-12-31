// presenter.js – Präsentation (PDF) in Folienbilder umwandeln und im Vollbild live für alle zeigen.
import { lazy, lazyWorker } from "./update.js";
import { h, clear, api, apiUrl, wsUrl, toast, errToast, icon, store, rand, busy, openLayer, keepTab, trackWork } from "./ui.js";
import { isValidCode, formatCode, slideTextLines, slideCodeBoxes, slideSessionCode, codeCover, coverFill, codeFontStyle, codeSlideLines, cleanCodeSlides, cleanSlideNotes, notesFor, noteDoSplit, codeSlideNotes, phaseMarkOf, cleanSlidePhases,
  nextSlideOf, nextSlideLabel, presenterKey, BEAMER_CHANNEL, normBeamerCode, PUBLIC_URL, beamerWindowNote,
  TIMER_PICKS, TIMER_MAX_MIN, TIMER_TOTAL_MAX_MIN, TIMER_ADDS, TIMER_OVER, normTimerMin, tafelMarkOf, stripTafelMarks } from "./shared.js";
import { codeSlideDom } from "./codeslide.js";
import { pollMarkOf, cleanPollSlides, pollSlidesOf, pollSlideAt, cleanPollState, pollKey, votesText, fmtLeft, POLL_ALL_ON, POLL_ALL_OFF, pollAllText } from "./polls.js";
import { pollBars } from "./pollview.js";
import { collectMarkOf, cleanCollectSlides, collectSlidesOf, collectSlideAt, withoutPollSlides, cleanCollectState, collectKey, visibleItems, unitText, termKey,
  COLLECT_NAME, COLLECT_LIMITS, CLOUD_TITLE, TEXTS_TITLE, COLLECT_ALL_ON, COLLECT_ALL_OFF, collectAllText } from "./collects.js";
import { beamerCollect } from "./collectview.js";
import { wippeMarkOf, cleanWippeSlides, wippeSlidesOf, withoutOtherSlides, wippeSlideAt, wippeKey, cleanPlenumState, applyPlenum, cleanArgText, plenumResult, pointsText, PLENUM_TEACHER as PLT,
  WIPPE_LIMITS, SIDES, showSpots, questionKey, wippeTilt, TILT_WORD } from "./wippe.js";
import { beamerPlenum, beamerShare, wippeGraphic, SHARE_ASK } from "./wippeview.js";
import { timerBand } from "./timerband.js";
import { videoMarkOf, cleanVideoSlides, videoSlidesOf, videoAt, videoName, videoClipText, videoWatchUrl, videoPosNow, clampPos, cleanVideoReport, ytErrorText, fmtClock, YT_STATE, slideTitleOf } from "./videoslides.js";
import { ytPlayer } from "./ytplayer.js";
import { cleanTafelSlides, cleanTafelPhotos, tafelAt, tafelUrl } from "./tafellib.js";
import { slideOverlay } from "./tafelview.js";

let pdfjsP = null;
async function pdfjs() {
  // der Worker der Bibliothek kommt aus demselben Stand wie dieses Modul (/v/<Stand>/vendor/, S24)
  if (!pdfjsP) pdfjsP = lazy(import("/vendor/pdf.min.mjs")).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href; return m; });
  return pdfjsP;
}

/* Schriftfamilie für den neuen Code: wie der alte (Festbreite, Serife, sonst serifenlos) – aus den Schriftangaben von PDF.js bzw. der Ersatzfamilie */
const genericFont = (st) => (st && st.mono ? '"Courier New", Courier, monospace' : st && st.serif ? '"Times New Roman", Times, serif' : "Arial, Helvetica, sans-serif");
const styleOf = (b) => { const st = codeFontStyle(b.font); if (/mono|courier/i.test(b.family)) { st.mono = true; st.serif = false; } else if (!b.font && /serif/i.test(b.family) && !/sans/i.test(b.family)) st.serif = true; return st; };
/* Breite eines Zeichens – für die Lage des Codes im Satz: in der Schrift des PDF selbst (PDF.js meldet eingebettete Schriften unter ihrem
   loadedName im Browser an, mf), sonst in der passenden allgemeinen Schrift */
let measCtx = null; const measured = new Map();
function advance(ch, fam, mf) {
  const gen = genericFont({ mono: /mono|courier/i.test(fam), serif: /serif/i.test(fam) && !/sans/i.test(fam) }), f = mf ? "100px " + mf + ", " + gen : "bold 100px " + gen, k = f + "|" + ch;
  if (!measured.has(k)) { measCtx ||= document.createElement("canvas").getContext("2d"); measCtx.font = f; measured.set(k, measCtx.measureText(ch).width); }
  return measured.get(k);
}
/* Textstücke einer Seite: von PDF.js in Gerätekoordinaten (gedrehter Text zählt nicht) – für Platzhalterfolien (codeSlideLines) und Codes
   (slideCodeBoxes). Ein Strich, den eine Schrift als Sonderglyphe ohne Unicode setzt (z. B. Inter zwischen Großbuchstaben: leeres Stück bzw.
   Privatzeichen), zählt als Bindestrich. */
async function pageItems(lib, page, vp) {
  const tc = await page.getTextContent();
  const items = [], sx = Math.hypot(vp.transform[0], vp.transform[1]);   // Maßstab samt /UserUnit (vp.scale enthält ihn nicht)
  const fontOf = (name) => { try { return page.commonObjs.has(name) ? page.commonObjs.get(name) : null; } catch { return null; } };
  const hasFace = (name) => { try { for (const ff of document.fonts) if (ff.family.replace(/["']/g, "") === name && ff.status === "loaded") return true; } catch {} return false; };
  const loaded = (f) => (f && f.loadedName && !f.missingFile && /^[\w-]+$/.test(f.loadedName) && hasFace(f.loadedName) ? '"' + f.loadedName + '"' : "");
  for (const it of tc.items || []) {
    if (typeof it.str !== "string") continue;   // Markierungen ohne Text
    const tx = lib.Util.transform(vp.transform, it.transform), hgt = Math.hypot(tx[2], tx[3]), w = it.width * sx;
    // gedreht oder gespiegelt: keine waagerechte Zeile; schräg (künstliches Kursiv: Scherung in tx[2]) zählt für die Codefolie mit
    const turned = Math.abs(tx[1]) > hgt * 0.02 || !(tx[0] > 0), skewed = Math.abs(tx[2]) > hgt * 0.02;
    const dashLike = (it.str === "" || /^[\uE000-\uF8FF]$/.test(it.str)) && !it.hasEOL && w > hgt * 0.15 && w < hgt * 0.8;
    items.push(turned ? { str: "", eol: true } : { str: dashLike ? "\u2010" : it.str, x: tx[4], base: tx[5], w, h: hgt, eol: !!it.hasEOL, skewed,
      family: ((tc.styles || {})[it.fontName] || {}).fontFamily || "", font: fontOf(it.fontName), mf: loaded(fontOf(it.fontName)) });
  }
  return items;
}
/* alten Code übermalen (Fläche und Farben misst codeCover, die Füllung verläuft wie der Hintergrund – coverFill) und den neuen genau auf
   die Fläche der alten Schrift setzen: gleiche Größe, Breite angeglichen (leicht gestaucht bzw. gestreckt), Schnitt und Familie wie vorher.
   false = an dieser Stelle nicht sicher möglich (Folie bleibt, die Lehrkraft erfährt es). */
function paintCode(ctx, b, text) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  if (b.x0 < 0 || b.x1 > W || b.base - b.h < 0 || b.base > H) return false;   // nicht ganz auf der Folie – lieber nicht
  const rx = Math.max(0, Math.floor(b.x0 - b.h * 0.6)), ry = Math.max(0, Math.floor(b.base - b.h * 1.4));
  const rw = Math.min(W, Math.ceil(b.x1 + b.h * 0.6)) - rx, rh = Math.min(H, Math.ceil(b.base + b.h * 0.7)) - ry;
  if (rw < 4 || rh < 4) return false;
  const d = ctx.getImageData(rx, ry, rw, rh).data;
  const c = codeCover(d, rw, rh, { x0: b.x0 - rx, x1: b.x1 - rx, base: b.base - ry, h: b.h });
  if (!c) return false;
  ctx.putImageData(new ImageData(coverFill(d, rw, rh, c), c.w, c.h), rx + c.x, ry + c.y);
  const st = styleOf(b), weight = st.bold === null ? (c.share > 0.34 ? "bold" : "normal") : st.bold ? "bold" : "normal";
  const font = (size) => (st.italic ? "italic " : "") + weight + " " + size + "px " + genericFont(st);
  ctx.save();
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left"; ctx.fillStyle = "rgb(" + c.fg.join(",") + ")";
  let size = b.h; ctx.font = font(size);
  let m = ctx.measureText(text), inkW = (m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || m.width);
  let k = c.inkW / inkW;
  if (k < 0.8) { size *= k / 0.8; ctx.font = font(size); m = ctx.measureText(text); inkW = (m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || m.width); k = c.inkW / inkW; }
  k = Math.min(1.2, Math.max(0.8, k));
  ctx.translate(rx + c.inkX + (c.inkW - inkW * k) / 2, b.base); ctx.scale(k, 1);
  ctx.fillText(text, m.actualBoundingBoxLeft || 0, 0);
  ctx.restore();
  return true;
}

/* Seitenzahl einer PDF (Bildkarten: vor dem Hochladen prüfen, ob es höchstens 40 Karten sind und sich die PDF lesen lässt) */
export async function pdfPageCount(file) {
  const lib = await pdfjs();
  const doc = await lazyWorker(lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise);
  try { return doc.numPages; } finally { await doc.destroy(); }
}
/* PDF im Browser rendern (PDF.js) und jede Seite als JPEG hochladen. onProgress(i, n).
   Platzhalterfolien (Zeile „Unterricks-Codefolie“, codeSlideLines) gehen als codeSlides [{n, lines}] mit an den Server – dort zeigt die
   Live-Präsentation die Codefolie. Stiller Rückfall für ältere Präsentationen mit dem Code auf den Folien: opt.code = Code der Sitzung;
   steht auf Folie 1 ein anderer (Präsentation aus einer früheren Sitzung), wird er auf allen Folien ersetzt. opt.exclude = Codes
   verknüpfter Feibeitsblätter (nie der Sitzungscode). Ergebnis swapped = {from, to, slides, missed} oder null (missed = Folien, auf denen
   der alte Code steht, aber nicht sicher ersetzt werden konnte). Die hochgeladene PDF selbst bleibt unverändert.
   opt.cards (Bildkarten der Grundschule, cards.js): keine Codefolien und kein Ersetzen von Codes, längste Seite 1600 px, höchstens 40 Seiten;
   fertig über …/cards/ready mit opt.version (Stand der PDF, aus dem die Bilder stammen).
   Notizen der Lehrkraft (Nachtrag 20): der Anhang unterricks-notizen.json (bzw. opt.notes aus einer Sitzungsdatei) geht mit …/ready an den Server.
   Phasen der Folien (Nachtrag 34): je Folie die Zahl aus der unsichtbaren Zeile „Unterricks-Phase: n“ (phaseMarkOf) geht als phases mit …/ready an den
   Server, opt.phases (Zuordnung der Lehrkraft aus einer Sitzungsdatei bzw. Sicherung) als phasesHand. Ergebnis zusätzlich phases = Zahl der Folien mit Phase.
   Videofolien (Nachtrag 38): je Folie mit der unsichtbaren Zeile „Unterricks-Video: …“ (videoMarkOf) {n, id, start?, end?, title?} als videos, opt.videos (aus einer
   Sitzungsdatei) als videosHand. Ergebnis zusätzlich videos = die geltenden Videofolien.
   Umfragefolien (Nachtrag 46): je Folie mit der unsichtbaren Zeile „Unterricks-Umfrage: Frage | Antwort | Antwort“ (pollMarkOf) {n, q, options} als polls,
   opt.polls (aus einer Sitzungsdatei) als pollsHand. Ergebnis zusätzlich polls = die geltenden Umfragefolien.
   Wortwolken- und Textbündelfolien (Nachtrag 54): je Folie mit der unsichtbaren Zeile „Unterricks-Wortwolke: Frage | 3“ bzw. „Unterricks-Textbündel: Frage | 1“
   (collectMarkOf) {n, kind, q, max} als collects – eine Folie mit Umfrage-Zeile ist nur Umfragefolie –, opt.collects (aus einer Sitzungsdatei) als collectsHand.
   Ergebnis zusätzlich collects = die geltenden Sammelfolien.
   Wippe- und Plenums-Folien (Nachtrag 70): je Folie mit der unsichtbaren Zeile „Unterricks-Argumentationswippe: Frage | Aufgabe“ bzw. „Unterricks-Plenums-Argumente:
   Frage“ (wippeMarkOf) {n, kind, q, task?} als wippes – eine Folie mit Umfrage- bzw. Sammel-Zeile ist nur diese –, opt.wippes (aus einer Sitzungsdatei) als wippesHand.
   Ergebnis zusätzlich wippes = die geltenden Wippe- und Plenums-Folien.
   Sicherungsfolien (Nachtrag 64): je Folie mit der unsichtbaren Zeile „Unterricks-Sicherung: Foto x y b h“ (tafelMarkOf) {n, box, std?, title} als tafel – title = Überschrift
   der Folie (für die Upload-Seite). Ergebnis zusätzlich tafel = Zahl der Sicherungsfolien.
   Trägt die PDF Anhänge oder Notiz-Anmerkungen, bekommen Schüler:innen nur eine bereinigte Fassung (…/clean); die Folienbilder entstehen dann aus
   ihr. Mit Notizen entsteht danach die Anmerkungs-PDF (nur Lehrkraft). Ergebnis zusätzlich notes (Zahl), clean {needed, ok, error}, annotated
   {file, removed} | {error}. */
// angemeldet als laufende Arbeit: solange Folien entstehen, lädt die Seite nach einem Update nicht von selbst neu (update.js)
export function rasterizeAndUpload(file, fileId, token, onProgress, opt = {}) { return trackWork(rasterize(file, fileId, token, onProgress, opt)); }
async function rasterize(file, fileId, token, onProgress, opt) {
  const cards = !!opt.cards;
  const want = !cards && isValidCode(opt.code) ? opt.code : "";
  let oldCode = "";
  const swappedOn = [], missedOn = [], codeSlides = [];
  const lib = await pdfjs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const open = (data) => lazyWorker(lib.getDocument({ data, isEvalSupported: false, disableFontFace: false }).promise);
  let doc = await open(bytes.slice());   // PDF.js übernimmt den Puffer – die Bytes bleiben für pdf-lib erhalten
  const n = doc.numPages;
  if (n > 300) { await doc.destroy(); throw new Error("Die Präsentation hat mehr als 300 Folien."); }
  if (cards && n > 40) { await doc.destroy(); throw new Error("Die PDF hat " + n + " Seiten – höchstens 40 Bildkarten je PDF (eine Seite = eine Karte)."); }
  // Notizen und Anhänge (nicht bei Bildkarten): bereinigte Fassung für Schüler:innen zuerst – die Folienbilder zeigen dann genau sie
  let scan = { needsClean: false, raw: null }, cleanState = null, renderOpt = {};
  if (!cards) {
    const { scanPdfNotes } = await lazy(import("./pdfnotes.js"));
    let plib = null;
    try { plib = await (await lazy(import("./pdfcut.js"))).pdfLib(); } catch {}
    // auch mit pdf-lib durchsehen (Metadaten, Seiteneinträge …); scheitert die Durchsicht selbst, lieber bereinigen als Notizen bei Schüler:innen
    try { scan = await scanPdfNotes(doc, { bytes, lib: plib }); } catch { scan = { needsClean: true, raw: null }; }
    if (scan.needsClean) {
      cleanState = { needed: true, ok: false, error: null };
      try {
        const { uploadClean } = await lazy(import("./pdfcut.js"));
        const c = await uploadClean({ id: fileId }, token, bytes);
        const cdoc = await open(c.bytes.slice());
        if (cdoc.numPages === n) { await doc.destroy(); doc = cdoc; cleanState.ok = true; } else { await cdoc.destroy(); throw new Error("Seitenzahl stimmt nicht."); }
      } catch (e) {
        // Schüler:innen bekommen die PDF dann vorerst nicht (der Server liefert ohne bereinigte Fassung keine); die Folienbilder ohne Anmerkungen
        cleanState.error = e && e.message ? e.message : String(e);
        renderOpt = { annotationMode: lib.AnnotationMode.DISABLE };
      }
    }
  }
  const notes = cards ? [] : cleanSlideNotes(opt.notes !== undefined && opt.notes !== null ? opt.notes : scan.raw, n);
  const side = cards ? 1600 : 1920;
  const thumbs = [], marks = new Array(n).fill(null), videos = [], polls = [], collects = [], wippes = [], tafel = [];
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const v1 = page.getViewport({ scale: 1 });
    const scale = Math.min(side / v1.width, side / v1.height, 4);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, ...renderOpt }).promise;
    let items = null, placeholder = false;
    if (!cards) try {   // Platzhalterfolie für die Codefolie? (eigener Versuch: ein Fehler hier schaltet den Rückfall nicht ab)
      items = await pageItems(lib, page, vp);
      const lines = slideTextLines(items);
      marks[i - 1] = phaseMarkOf(lines, items);   // Phase der Folie (Nachtrag 34): unsichtbare Zeile „Unterricks-Phase: n“ (Textstücke zuerst)
      const vid = videoMarkOf(lines, items);   // Videofolie (Nachtrag 38): unsichtbare Zeile „Unterricks-Video: …“
      if (vid) videos.push({ n: i, ...vid });
      const pol = pollMarkOf(lines, items);   // Umfragefolie (Nachtrag 46): unsichtbare Zeile „Unterricks-Umfrage: …“
      if (pol) polls.push({ n: i, ...pol });
      else {   // Wortwolke bzw. Textbündel (Nachtrag 54): unsichtbare Zeile „Unterricks-Wortwolke: …“ – steht beides auf der Folie, gilt die Umfrage
        const col = collectMarkOf(lines, items);
        if (col) collects.push({ n: i, ...col });
        else {   // Argumentationswippe bzw. Plenums-Argumente (Nachtrag 70): unsichtbare Zeile „Unterricks-Argumentationswippe: …“ bzw. „Unterricks-Plenums-Argumente: …“
          const wp = wippeMarkOf(lines, items);
          if (wp) wippes.push({ n: i, kind: wp.kind, q: wp.q, ...(wp.kind === "wippe" ? { task: wp.task } : {}) });
        }
      }
      const head = codeSlideLines(lines, canvas.height);
      if (head) { placeholder = true; codeSlides.push({ n: i, lines: head }); }
      // Sicherungsfolie (Nachtrag 64): unsichtbare Zeile „Unterricks-Sicherung: Foto x y b h“ – nie auf einer Codefolie (dort zeigt Unterricks live den Code)
      const tk = head ? null : tafelMarkOf(lines, items);
      if (tk) tafel.push({ n: i, box: tk.box, ...(tk.std ? { std: true } : {}), title: slideTitleOf(lines.map((l) => ({ ...l, text: stripTafelMarks(l.text) }))) });
    } catch {}
    if (want && items && !placeholder) {
      try {
        const boxes = slideCodeBoxes(items.map((it) => (it.skewed ? { str: "", eol: true } : it)), advance);   // nur aufrechte Schrift übermalen
        if (i === 1) oldCode = slideSessionCode(boxes, { exclude: opt.exclude, minH: canvas.height * 0.06 });   // kleine Codes sind es nicht
        if (oldCode && oldCode !== want) {
          // derselbe Code doppelt übereinander (z. B. Schatten): nur einmal, und zwar den vordersten (zuletzt gezeichneten)
          const mine = boxes.filter((b) => b.code === oldCode).reverse().filter((b, j, all) => !all.slice(0, j).some((o) => Math.abs(o.x0 - b.x0) < b.h * 0.3 && Math.abs(o.base - b.base) < b.h * 0.3));
          let ok = 0, bad = 0;
          for (const b of mine) { let done = false; try { done = paintCode(ctx, b, formatCode(want)); } catch {} if (done) ok++; else bad++; }
          if (ok) swappedOn.push(i);
          if (bad) missedOn.push(i);
        }
      } catch {}   // ohne lesbare Textebene: Folie bleibt, wie sie ist
    }
    const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.86));
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fetch(apiUrl("/api/teacher/files/" + fileId + "/slides/" + i + "?w=" + canvas.width + "&h=" + canvas.height + (cards ? "&v=" + encodeURIComponent(opt.version) : "")), { method: "PUT", headers: { Authorization: "Bearer " + token, "Content-Type": "image/jpeg" }, body: blob });
        const d = await r.json().catch(() => null);
        if (!r.ok || !d || !d.ok) { const err = new Error((d && d.error) || (cards ? "Kartenbild " : "Folie ") + i + " konnte nicht gespeichert werden."); err.code = (d && d.code) || ""; throw err; }
        break;
      } catch (e) { if (attempt >= 2 || (cards && e.code === "stale")) { if (cards) await doc.destroy(); throw e; } await new Promise((r) => setTimeout(r, 800 * (attempt + 1))); }
    }
    if (i <= 40) { const t = document.createElement("canvas"); const k = 120 / canvas.height; t.width = Math.round(canvas.width * k); t.height = 120; t.getContext("2d").drawImage(canvas, 0, 0, t.width, t.height); thumbs.push(t.toDataURL("image/jpeg", 0.7)); }
    page.cleanup();
    if (onProgress) onProgress(i, n);
  }
  await doc.destroy();
  if (cards) {
    const done = await api("POST", "/api/teacher/files/" + fileId + "/cards/ready", { token, body: { pages: n, version: opt.version } });
    return { pages: n, thumbs, file: done.file };
  }
  const sent = cleanCodeSlides(codeSlides, n);
  // Phasen der Folien (Nachtrag 34): aus der PDF; opt.phases = Zuordnung der Lehrkraft aus einer Sitzungsdatei bzw. Sicherung (gilt vor der PDF)
  const phases = cleanSlidePhases(marks, n) || null, phasesHand = opt.phases ? cleanSlidePhases(opt.phases, n) || null : null;
  // Videofolien (Nachtrag 38): aus der PDF; opt.videos = von der Lehrkraft festgelegt (Sitzungsdatei bzw. Sicherung; [] = bewusst keine)
  const vids = cleanVideoSlides(videos, n), videosHand = Array.isArray(opt.videos) ? cleanVideoSlides(opt.videos, n) : null;
  // Umfragefolien (Nachtrag 46): aus der PDF; opt.polls = von der Lehrkraft festgelegt (Sitzungsdatei bzw. Sicherung; [] = bewusst keine)
  const pls = cleanPollSlides(polls, n), pollsHand = Array.isArray(opt.polls) ? cleanPollSlides(opt.polls, n) : null;
  // Wortwolken- und Textbündelfolien (Nachtrag 54): aus der PDF; opt.collects = von der Lehrkraft festgelegt (Sitzungsdatei bzw. Sicherung; [] = bewusst keine)
  const cols = cleanCollectSlides(collects, n), collectsHand = Array.isArray(opt.collects) ? cleanCollectSlides(opt.collects, n) : null;
  // Wippe- und Plenums-Folien (Nachtrag 70): aus der PDF; opt.wippes = von der Lehrkraft festgelegt (Sitzungsdatei bzw. Sicherung; [] = bewusst keine)
  const wps = cleanWippeSlides(wippes, n), wippesHand = Array.isArray(opt.wippes) ? cleanWippeSlides(opt.wippes, n) : null;
  const tafelSlides = cleanTafelSlides(tafel, n);   // Sicherungsfolien (Nachtrag 64)
  const ready = await api("POST", "/api/teacher/files/" + fileId + "/ready", { token, body: { pages: n, codeSlides: sent, notes, clean: !!scan.needsClean, phases, phasesHand, videos: vids, videosHand, polls: pls, pollsHand,
    collects: cols, collectsHand, wippes: wps, wippesHand, tafel: tafelSlides } });
  // Anmerkungs-PDF (nur Lehrkraft): ein Fehler hier lässt die Präsentation nutzbar
  let annotated = null;
  const rev = ready.file && ready.file.notesRev;
  if (notes.length && Number.isInteger(rev)) {
    try { const { makeAnnotated } = await lazy(import("./pdfnotes.js")); annotated = await makeAnnotated({ id: fileId, name: file.name }, { token, notes, rev, codeSlides: sent, bytes }); }
    catch (e) { annotated = { error: e && e.message ? e.message : String(e) }; }
  }
  // notesBad: die PDF trägt unterricks-notizen.json, daraus kam aber nichts (z. B. kein gültiges JSON oder ein anderes Format) – sonst bliebe das still
  const notesBad = !(opt.notes !== undefined && opt.notes !== null) && !!scan.notesFile && !notes.length;
  return { pages: n, thumbs, file: ready.file, codeSlides: (ready.file && ready.file.codeSlides) || sent, notes: notes.length, notesBad, clean: cleanState, annotated, phases: phases ? phases.filter((v) => v !== null).length : 0,
    videos: videoSlidesOf(ready.file || { videos: { pdf: vids, hand: videosHand } }),
    polls: pollSlidesOf(ready.file && ready.file.polls ? ready.file : { polls: { pdf: pls, hand: pollsHand } }),
    collects: collectSlidesOf(ready.file && ready.file.collects ? ready.file : { collects: { pdf: cols.length ? cols : null, hand: collectsHand } }), tafel: tafelSlides.length,
    wippes: wippeSlidesOf(ready.file && ready.file.wippes ? ready.file : { wippes: { pdf: wps.length ? wps : null, hand: wippesHand } }),
    swapped: swappedOn.length || missedOn.length ? { from: oldCode, to: want, slides: swappedOn, missed: missedOn } : null };
}

/* ---------- Live-Verbindung der Lehrkraft ---------- */
export class TeacherLive {
  constructor(lessonId, token, onState) { this.lessonId = lessonId; this.token = token; this.onState = onState; this.ws = null; this.closed = false; this.fails = 0; this.want = null; this.queue = [];
    // Plenums-Befehle (Paket 4.H4 A): Kennung dieser Seite, Zähler und was der Server noch nicht quittiert hat
    this.page = hex(crypto.getRandomValues(new Uint8Array(4))); this.no = 0; this.pend = []; }
  async connect() {
    if (this.closed) return;
    try {
      const t = await api("POST", "/api/teacher/lessons/" + this.lessonId + "/live-ticket", { token: this.token });
      const ws = new WebSocket(wsUrl(t.url));
      this.ws = ws;
      ws.onopen = () => {
        this.fails = 0;
        ws.send(JSON.stringify({ ...(this.want || { t: "hello" }), page: this.page }));   // nach Wiederverbindung den Stand der Lehrkraft erneut setzen
        for (const m of this.queue.splice(0)) ws.send(m);
        for (const m of this.pend) ws.send(JSON.stringify(m));   // noch nicht Quittiertes in der alten Reihenfolge – der Server führt nichts doppelt aus
        if (this.onOpen) { try { this.onOpen(); } catch {} }   // z. B. ein laufendes Video am Beamergerät (Nachtrag 38) erneut setzen
        clearInterval(this.pingT); this.pingT = setInterval(() => { try { ws.send("ping"); } catch {} }, 25000);
      };
      ws.onmessage = (ev) => {
        if (ev.data === "pong") return;
        try {
          const d = JSON.parse(ev.data);
          if (Number.isInteger(d.plmAck)) this.pend = this.pend.filter((m) => m.no > d.plmAck);
          this.onState(d);
        } catch {}
      };
      ws.onclose = () => { clearInterval(this.pingT); if (this.closed) return; this.fails++; this.onState({ t: "conn", ok: false }); this.reT = setTimeout(() => this.connect(), Math.min(10000, 500 * 2 ** Math.min(this.fails, 4))); };
    } catch (e) { this.fails++; this.reT = setTimeout(() => this.connect(), 3000); }
  }
  send(m) {
    if (m.t === "plenum") {
      const p = { ...m, page: this.page, no: ++this.no };
      this.pend.push(p);
      if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(p));
      return;
    }
    if (m.t === "start") this.want = { ...m, resume: false };   // nach einer Wiederverbindung gilt der Stand dieser Seite
    else if (m.t === "goto" && this.want) { this.want.slide = m.slide; this.want.codeShown = false; this.want.wz = m.wz === true; }
    else if (m.t === "code" && this.want) this.want.codeShown = !!m.on;   // nach einer Wiederverbindung bleibt die eingeblendete Codefolie
    else if (m.t === "stop") this.want = null;
    const s = JSON.stringify(m);
    if (this.ws && this.ws.readyState === 1) this.ws.send(s); else this.queue.push(s);
  }
  // Stand neu anfordern (Timer nach Bildschirmsperre bzw. Ruhezustand): nur bei offener Verbindung – sonst kommt er mit der Wiederverbindung
  hello() { if (this.ws && this.ws.readyState === 1) try { this.ws.send(JSON.stringify({ t: "hello" })); } catch {} }
  close() { this.closed = true; clearTimeout(this.reT); clearInterval(this.pingT); try { this.ws && this.ws.close(); } catch {} }
}

/* ---------- Präsentationsmodus (Vollbild) ---------- */
export async function fetchSlides(fileId, token) {
  return api("GET", "/api/teacher/files/" + fileId + "/slides", { token });
}
// slides vorab laden (fetchSlides), damit das Vollbild ohne Wartezeit direkt aus dem Klick angefordert werden kann.
// Codefolie (code = Sitzungscode, title = Titel der Sitzung): Folie 0 vor Folie 1, an Platzhalterfolien (codeSlides) mit deren Überschrift
// und über „Sitzungscode zeigen“ (peek) – bei allen live gleich. startSlide 0 = Start mit der Codefolie.
// Für die Lehrkraft: groß die aktuelle Folie, daneben kleiner die nächste (Vorschau, Taste V, gemerkt); „Beamerfenster öffnen“ = zweites
// Fenster nur mit der aktuellen Folie (beamer.js, BroadcastChannel) für den Beamer als erweiterten Bildschirm; „Beamer verbinden“ (auf allen
// Geräten, Nachtrag 15) = ein zweites Gerät am Beamer (z. B. Schul-iPad an Apple TV) zeigt über den Server nur die aktuelle Folie.
const NEXT_KEY = "u.presnext";
export const BEAMER_PAIR_HINT = "Der Code steht auf dem Gerät am Beamer – dort " + PUBLIC_URL.replace(/^https:\/\//, "") + "/#/beamer öffnen (auf der Startseite: „Dieses Gerät als Beamer verwenden“). " +
  "Spiegeln Sie dieses Gerät dann nicht auf den Beamer: Der Beamer zeigt das zweite Gerät, Sie sehen hier weiter die nächste Folie.";
export const BEAMER_CODE_MISSING = "Bitte geben Sie die sechs Ziffern ein, die auf dem Beamer stehen.";
const beamersText = (n) => (n === 1 ? "Beamer verbunden" : n + " Beamer verbunden");
const BEAMER_CUT_NOTE = "Beamer getrennt";
export const BEAMER_NOTE_MS = 6000;   // so lange steht „Beamer getrennt“ in der Leiste
// Videofolien (Nachtrag 38): so lange wartet ein Video am Beamergerät nach einem Verbindungsabbruch, bevor es endet; ab dann „keine Rückmeldung“
export const V_GRACE_MS = 8000, V_SLOW_MS = 10000;
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
// Timer (Nachtrag 16): Feld „Timer“ innerhalb der Präsentation (kein Toast – im Vollbild nicht zu sehen)
const TIMER_KEY = "u.timermin";   // zuletzt gestartete Minuten (Vorauswahl)
export const TIMER_HINT = "Der Timer steht oben über der Präsentation – bei den Schüler:innen, am Beamer und hier über der aktuellen Folie. " +
  "Am Ende wird er rot („" + TIMER_OVER + "“), ohne Ton, bis Sie ihn schließen.";
export const TIMER_MIN_BAD = "Bitte geben Sie eine ganze Zahl von 1 bis " + TIMER_MAX_MIN + " Minuten ein.";
export const TIMER_MAX_NOTE = "Insgesamt höchstens " + TIMER_TOTAL_MAX_MIN + " Minuten.";
// Notizen der Lehrkraft (Nachtrag 20): nur, wenn das Beamerbild getrennt läuft (Beamerfenster bzw. Beamergerät verbunden) – ein einzeln
// gespiegeltes iPad oder ein gespiegelter Laptop zeigt sie nie (die Klasse sähe sie mit)
export const NOTES_HINT = "Notizen erscheinen, sobald ein Beamerfenster oder Beamergerät verbunden ist – Ihre Anmerkungs-PDF finden Sie unter „Material nur für die Lehrkraft“.";
export const NOTES_PAIR_HINT = "Mit verbundenem Beamer sehen Sie hier unter der aktuellen Folie Ihre Notizen – am Beamer erscheinen sie nie.";
// Beamerfenster verbunden, aber auf demselben Bildschirm (nur ein Bildschirm erkannt bzw. das Fenster ist gerade nicht zu sehen, z. B. ein Tab am iPad):
// keine Notizen – ein gespiegelter Bildschirm zeigte sie sonst der Klasse, sobald das Präsentationsfenster vorn ist (Datenschutzprüfung)
export const NOTES_SCREEN_HINT = "Notizen erscheinen, sobald das Beamerfenster auf einem zweiten Bildschirm zu sehen ist – sonst sähe die Klasse sie mit.";
export const NOTES_HINT_MS = 12000;   // so lange steht der Hinweis in der Leiste (sonst bräche sie am iPad hochkant in eine dritte Zeile)
export const NOTES_NONE = "Keine Notizen zu dieser Folie.";
// Codefolie vor Folie 1 (Prüfbefund zu Nachtrag 42): dort steht schon die Anweisung aus den Notizen zu Folie 1 (codeSlideNotes) – laut Prompt beginnt
// sie mit dem, was die Lehrkraft an der Codefolie tut; ohne Anweisung bleibt es bei NOTES_NONE
export const NOTES_CODE_HEAD = "Codefolie vor Folie 1", NOTES_CODE_DO_HEAD = "Codefolie vor Folie 1 – Anweisung aus Folie 1";
// ein Stichpunkt der Notizen; der erste „Lehrkraft: …“ (Anweisung an die Lehrkraft, Nachtrag 42) hervorgehoben – das Wort fett, Text unverändert
export const noteItem = (t, i) => { const d = i === 0 ? noteDoSplit(t) : null; return d ? h("li", { class: "pn-do" }, h("strong", { text: d.label }), d.rest) : h("li", { text: t }); };
export async function startPresenter({ lessonId, file, token, startSlide = 0, onEnd, slides, onMark, shownUntil = null, code = "", title = "", collects = true }) {
  const s = slides || (await fetchSlides(file.id, token));
  const urls = (s.urls || []).map(apiUrl), n = s.pages, pages = n;
  const withCode = isValidCode(code), first = withCode ? 0 : 1;
  const holders = new Map(withCode ? cleanCodeSlides(s.codeSlides || (file && file.codeSlides) || [], n).map((c) => [c.n, c.lines]) : []);
  let cur = Math.min(Math.max(first, startSlide), n), peek = false, students = 0, connOk = true;
  let showNext = store.get(NEXT_KEY) !== "0";
  const img = h("img", { alt: "", draggable: "false" });
  const stage = h("div", { class: "stage" }, img);
  // Timer (Nachtrag 16): dieselbe Anzeige wie bei den Schüler:innen oben auf der großen aktuellen Folie (die Vorschau bekommt keine) – so stimmt
  // es auch, wenn dieses Gerät ohne zweites Gerät gespiegelt wird. Der Stand kommt vom Server (Durable Object).
  const tb = timerBand({ host: stage, onPaint: (v) => paintTimer(v), onStale: () => live.hello() });
  stage.append(tb.el);
  const stageCell = h("div", { class: "stagecell" }, stage);
  // Notizen der Lehrkraft unter der aktuellen Folie (Nachtrag 20) – nie im Beamerfenster, am Beamergerät oder bei Schüler:innen
  const notes = cleanSlideNotes(s.notes || [], n), hasNotes = notes.length > 0;
  const notesHead = h("p", { class: "pn-head" }), notesBody = h("div", { class: "pn-body" });
  const notesBox = h("section", { class: "notespane", tabindex: "0", "aria-label": "Ihre Notizen zur aktuellen Folie (nur für Sie)" }, notesHead, notesBody);
  const curCol = h("div", { class: "curcol" }, stageCell, notesBox);
  let notesAt = null;   // Folie, deren Notizen gerade stehen (beim Wechsel wieder nach oben)
  const npImg = h("img", { alt: "", draggable: "false" });
  const npHead = h("p", { class: "np-head" }), npFrame = h("div", { class: "np-frame" }, npImg);
  const nextPane = h("aside", { class: "nextpane", "aria-label": "Vorschau der nächsten Folie", title: "Zur nächsten Folie" }, h("div", { class: "np-box" }, npHead, npFrame));
  const counter = h("span", { class: "counter" });
  const info = h("span", { class: "small" });
  const fsBtn = h("button", { class: "btn small", type: "button", onclick: () => toggleFs() }, "Vollbild");
  // „Bis hier gezeigt“: aktuelle Folie als letzte im Unterricht gezeigte Folie markieren (Schüler:innen bekommen nach der Freigabe nur bis hier)
  let marked = shownUntil, marking = false;
  const markState = h("span", { class: "small markstate", "aria-live": "polite" });
  const markBtn = onMark ? h("button", { class: "btn small", type: "button", onclick: async (e) => {
    if (marking || cur === 0 || peek) return; marking = true; markBtn.disabled = true;
    const n = cur;
    // Maus bzw. Finger: das Fenster gibt den Fokus danach an die Präsentation zurück, nicht an den Knopf (die Leertaste blättert dann weiter)
    if (e.detail > 0) root.focus({ preventScroll: true });
    // dazu kurz, was mit dem Zwischenstopp im Schulportal-Eintrag geschah (Nachtrag 34) – die Sitzungsseite darunter ist schon aktualisiert
    const show = (sy) => {
      marked = n >= pages ? null : n;
      markState.textContent = (marked ? "Bis Folie " + n + " markiert" : "Letzte Folie: alle Folien freigegeben") + (sy && sy.short ? " · " + sy.short : "");
      paintMark();
    };
    // onMark öffnet sofort das Fenster (Umbau 4.H2); show ruft es noch einmal, wenn dort „Noch einmal versuchen“ geglückt ist
    try { show(await onMark(n, (m) => { markState.textContent = m; }, show)); }
    catch (err) { markState.textContent = "Nicht markiert: " + (err && err.message ? err.message : err); }
    marking = false; paintMark();
  } }, "Bis hier gezeigt") : null;
  function paintMark() {
    if (!markBtn) return;
    markBtn.disabled = marking || cur === 0 || peek;   // die Codefolie ist keine Seite der PDF
    markBtn.setAttribute("aria-label", "Folie " + cur + " als letzte im Unterricht gezeigte Folie markieren" + (marked ? " (bisher: Folie " + marked + ")" : ""));
  }
  // „Sitzungscode zeigen“: Codefolie über der aktuellen Folie – live bei allen; die nächste Bewegung (Pfeil, Klick, Wischen) kehrt zurück
  const codeBtn = withCode ? h("button", { class: "btn small", type: "button", onclick: () => setPeek(!peek) }, "Sitzungscode zeigen") : null;
  function paintCodeBtn() {
    if (!codeBtn) return;
    codeBtn.textContent = peek ? "Zurück zu Folie " + cur : "Sitzungscode zeigen";
    codeBtn.disabled = !peek && cur === 0;
  }
  // Nachtrag 73: „Sitzungscode zeigen“ blendet den Code nur hier und am Beamer ein – Umfrage, Wortwolke, Textbündel, Wippe und Plenum laufen weiter (die Schüler:innen
  // sehen die Folie und schreiben bzw. stimmen weiter ab), ihre Steuerung bleibt hier sichtbar; gezeigte Ergebnisse stehen nach „Zurück zu Folie n“ wieder am Beamer
  function setPeek(on) {
    if (on === peek || (on && cur === 0)) return; moved = true; if (on) vEnd({ keep: true, paintNow: false }); peek = on; paint(); live.send({ t: "code", on });
    pPaint(); cPaint(); wPaint();
  }
  // etwas am Beamer zeigen, während dort der Code steht: erst zurück zur Folie (sonst sähe die Klasse es nicht)
  const unpeek = () => { if (peek) setPeek(false); };
  // Hinweis in Umfrage, Wortwolke bzw. Textbündel und Plenum, solange der Code eingeblendet ist (vor allen übrigen Hinweisen des Feldes)
  const peekText = (doing) => "Am Beamer steht gerade der Sitzungscode – die Schüler:innen " + doing + ". Mit „Zurück zu Folie " + cur + "“ steht die Folie wieder am Beamer. ";
  // Vorschau der nächsten Folie (nur hier, nie im Beamerfenster und nie bei den Schüler:innen) – bei gespiegeltem Bildschirm ausblenden
  const nextBtn = h("button", { class: "btn small", type: "button", "aria-pressed": String(showNext), "aria-label": "Vorschau der nächsten Folie",
    title: "Vorschau der nächsten Folie ein- oder ausblenden (Taste V)", onclick: () => setNext(!showNext) }, "Vorschau");
  function setNext(on) { showNext = on; store.set(NEXT_KEY, on ? "1" : "0"); nextBtn.setAttribute("aria-pressed", String(on)); root.classList.toggle("with-next", on); paint(); }
  // getrennt = das Beamerbild läuft auf einem anderen Bildschirm: Beamergerät (Zahl aus dem Durable Object) oder ein Beamerfenster (BroadcastChannel),
  // das gerade zu sehen ist (meldet es selbst: ein Tab hinter diesem Fenster bzw. am iPad ist es nicht) – und nie, wenn der Browser nur einen
  // Bildschirm kennt (screen.isExtended === false: dann läge das Beamerfenster auf demselben, gespiegelten Bildschirm)
  const oneScreen = () => !!(window.screen && window.screen.isExtended === false);
  const separate = () => beamersN > 0 || (!oneScreen() && [...beamers].some((b) => beamVis.get(b) === true));
  function paintNotes() {
    const on = hasNotes && showNext && separate();
    root.classList.toggle("with-notes", on);
    paintNotesHint();
    if (!on) { notesAt = null; return; }
    const items = cur === 0 ? codeSlideNotes(notes) : notesFor(notes, cur);
    const head = cur === 0 ? (items.length ? NOTES_CODE_DO_HEAD : NOTES_CODE_HEAD) : "Notizen zu Folie " + cur + (holders.has(cur) ? " (Codefolie)" : "");
    if (notesAt === cur && notesHead.textContent === head) return;
    notesHead.textContent = head;
    notesBody.replaceChildren(items.length ? h("ul", { class: "pn-list" }, ...items.map(noteItem)) : h("p", { class: "pn-none", text: NOTES_NONE }));
    if (notesAt !== cur) notesBox.scrollTop = 0;
    notesAt = cur;
  }
  function paintNotesHint() {
    const want = hasNotes && showNext && !separate() && Date.now() < hintUntil, t = want ? (beamers.size ? NOTES_SCREEN_HINT : NOTES_HINT) : "";
    if (notesHint.textContent !== t) notesHint.textContent = t;
  }
  function showNotesHint() {
    if (!hasNotes) return;
    hintUntil = Date.now() + NOTES_HINT_MS; clearTimeout(hintT);
    hintT = setTimeout(paintNotesHint, NOTES_HINT_MS + 50);
    paintNotesHint();
  }
  /* ---------- Videofolien (Nachtrag 38): YouTube-Video an der Stelle der Folie abspielen ----------
     Wo es spielt, entscheidet diese Seite beim Abspielen: an einem verbundenen Beamergerät (über den Server), sonst in einem verbundenen Beamerfenster
     (BroadcastChannel), sonst hier in der Präsentation (iPad bzw. Laptop gespiegelt). Die Schüler:innen sehen live nur die Folie. „Weiter“ (→, Leertaste,
     Presenter, Tippen rechts) startet auf einer Videofolie zuerst das Video, erst ein weiteres „Weiter“ geht zur nächsten Folie. vs = gewünschter Stand
     {n, id, start?, end?, title?, target, playing, pos, at (Date.now()), rev}, vRep = letzte Rückmeldung des Players (mit at = performance.now()). */
  const videos = videoSlidesOf(s);
  const videoOf = (k) => (k >= 1 && !(withCode && holders.has(k)) ? videoAt(videos, k) : null);
  let vs = null, vRep = null, vLocal = null, vRev = 0, vStarted = null, vNote = "", vTick = null;
  let vGraceT = null, vSlowT = null, vRevAt = 0, vSentAt = 0;   // Gnadenfrist für ein kurz getrenntes Beamergerät; „keine Rückmeldung“; zuletzt gesendet
  const V_WHERE = { device: "am Beamer", window: "im Beamerfenster", here: "hier in der Präsentation" };
  const vTitle = h("p", { class: "pv-title" }), vClip = h("span", { class: "pv-clip" }), vTime = h("span", { class: "pv-time", "aria-hidden": "true" });
  const vMsg = h("p", { class: "pv-msg", role: "status" });
  const vBtn = (label, aria, fn, cls = "") => h("button", { class: "btn small" + (cls ? " " + cls : ""), type: "button", "aria-label": aria || null, onclick: () => fn() }, label);
  const vPlay = vBtn("Video abspielen", null, () => vToggle(), "pv-play");
  const vBack = vBtn("−10 s", "10 Sekunden zurück", () => vSeekBy(-10)), vFwd = vBtn("+10 s", "10 Sekunden vor", () => vSeekBy(10));
  const vRestart = vBtn("Von vorn", "Video von vorn abspielen", () => vSet(true, vs ? vs.start || 0 : 0));
  const vClose = vBtn("Video schließen", "Video schließen und wieder die Folie zeigen", () => {
    const had = document.activeElement === vClose;
    vEnd({ keep: true });
    if (had) { try { vPlay.focus({ preventScroll: true }); } catch {} }   // der Knopf ist jetzt verborgen – der Fokus bliebe sonst nirgends
  });
  const vYt = h("a", { class: "pv-yt", target: "_blank", rel: "noopener noreferrer" }, "Auf YouTube öffnen", h("span", { class: "sr-only", text: " (öffnet in neuem Tab)" }));
  const videoPane = h("section", { class: "videopane", "aria-label": "Video dieser Folie" },
    h("div", { class: "pv-head" }, icon("play"), vTitle, vClip, vTime), h("div", { class: "pv-ctl" }, vPlay, vBack, vFwd, vRestart, vClose, vYt), vMsg);
  curCol.insertBefore(videoPane, notesBox);
  /* ---------- Umfragefolien (Nachtrag 46): anonyme Umfrage an der Stelle der Folie ----------
     Die Schüler:innen stimmen auf ihren Geräten ab, solange diese Folie gezeigt wird; gezählt wird im Durable Object, der Stand kommt mit jeder Nachricht
     (pl = {k, n, q, options, open, total, counts, left, shown} samt Empfangszeit). Hier unter der Folie: Zahl der Antworten, Restzeit und der Knopf „Ergebnis am
     Beamer zeigen“. Die Verteilung selbst steht hier nur, wenn das Beamerbild getrennt läuft (wie die Notizen) – oder sobald das Ergebnis gezeigt wird; ein
     gespiegeltes iPad zeigte sie sonst der Klasse, bevor alle abgestimmt haben.
     Nachtrag 68, Änderung 1: Solange abgestimmt wird, heißt derselbe Knopf „Ergebnis schon jetzt für alle zeigen“ ({t:"poll", op:"all"}): Beamer und Geräte der
     Schüler:innen zeigen die Verteilung dann live mitwachsend, die Abstimmung läuft weiter; „Ergebnis für alle verbergen“ nimmt das zurück. Nach dem Ende wie bisher
     „Ergebnis am Beamer zeigen“ (ein Knopf an derselben Stelle – der Fokus bleibt auf ihm, wenn die Abstimmung endet). */
  const pollSlides = pollSlidesOf(s && s.polls ? s : file);
  const pollOf = (k) => (k >= 1 && !(withCode && holders.has(k)) ? pollSlideAt(pollSlides, k) : null);
  let pl = null, plAt = 0, plTick = null, plSureT = null;
  const plQ = h("p", { class: "pp-q" }), plCount = h("span", { class: "pp-count" }), plLeft = h("span", { class: "pp-left" });
  const plBars = h("div", { class: "pp-bars" }), plMsg = h("p", { class: "pv-msg", role: "status" });
  // „Ergebnis am Beamer zeigen“ nur nach dem Ende der Abstimmung (Befund der Gegenprüfung: sonst sähe die Klasse das Ergebnis ungefragt, während noch abgestimmt
  // wird); vorher bewusst „Ergebnis schon jetzt für alle zeigen“ (Nachtrag 68) – am Beamer und auf den Geräten der Schüler:innen, die Abstimmung läuft weiter
  const plShow = h("button", { class: "btn small pp-show", type: "button", "aria-pressed": "false", onclick: () => {
    const p = pollNow();
    if (!p) return;
    if (p.open) { const on = !p.forAll; if (on) unpeek(); live.send({ t: "poll", op: "all", on }); pl = { ...p, shown: on, forAll: on }; }
    else { const on = !p.shown; if (on) unpeek(); live.send({ t: "poll", op: "show", on }); pl = { ...p, shown: on, forAll: on && !!p.forAll }; }
    pPaint(); sendPollWin();
  } }, "Ergebnis schon jetzt für alle zeigen");
  // „Ergebnis löschen und Umfrage neu öffnen“ (nur nach dem Ende, z. B. nach einem Probelauf zu Hause): zweimal drücken – ein Dialog wäre im Vollbild nicht zu sehen
  let plSure = false;
  const plReset = h("button", { class: "btn small pp-reset", type: "button", hidden: true, onclick: async () => {
    const p = pollNow();
    if (!p || p.open || plReset.getAttribute("aria-busy") === "true") return;
    if (!plSure) { plSure = true; clearTimeout(plSureT); plSureT = setTimeout(() => { plSure = false; pPaint(); }, 6000); pPaint(); return; }
    plSure = false; clearTimeout(plSureT);
    plReset.setAttribute("aria-busy", "true");
    try { await api("POST", "/api/teacher/lessons/" + lessonId + "/polls/reset", { token, body: { k: p.k } }); pl = null; plNote = ""; live.hello(); }
    catch (e) { plNote = "Nicht gelöscht: " + (e && e.message ? e.message : e); }
    plReset.removeAttribute("aria-busy");
    pPaint();
    if (root.isConnected && (!document.activeElement || document.activeElement === document.body || document.activeElement === plReset)) { try { root.focus({ preventScroll: true }); } catch {} }
  } }, "Ergebnis löschen und Umfrage neu öffnen");
  let plNote = "";
  const pollPane = h("section", { class: "pollpane", "aria-label": "Umfrage dieser Folie" },
    h("div", { class: "pv-head" }, icon("chart"), h("p", { class: "pv-title", text: "Umfrage" }), plCount, plLeft), plQ, plBars, h("div", { class: "pv-ctl" }, plShow, plReset), plMsg);
  curCol.insertBefore(pollPane, notesBox);
  const pollNow = () => { const sp = pollOf(cur); return sp ? (pl && pl.n === cur ? pl : { k: pollKey(file.id, cur), n: cur, q: sp.q, options: sp.options, open: true, total: 0, counts: sp.options.map(() => 0), left: null, shown: false }) : null; };
  const pollLeftNow = (p) => (p && p.open && Number.isFinite(p.left) ? Math.max(0, p.left - (performance.now() - plAt)) : null);
  // was das Beamerfenster bekommt: Zahl der Antworten, die Verteilung nur bei „Ergebnis am Beamer zeigen“
  const pollWire = () => { const p = pollNow(); return p ? { k: p.k, n: p.n, q: p.q, options: p.options, open: p.open, total: p.total, shown: !!p.shown, ...(p.shown ? { counts: p.counts } : {}) } : null; };
  function sendPollWin() { if (bc && beamers.size) try { bc.postMessage({ t: "poll", id: pid, at: claimAt, slide: peek ? null : cur, poll: peek ? null : pollWire() }); } catch {} }
  function setPoll(raw) {
    const p = raw ? cleanPollState(raw) : null;
    pl = p && p.n === cur && pollOf(cur) ? { counts: p.options.map(() => 0), total: 0, left: null, shown: false, ...p } : null;
    plAt = performance.now();
    pPaint(); sendPollWin();
  }
  let plKey = "";
  function pPaint() {
    const p = pollNow();
    root.classList.toggle("with-poll", !!p);
    if (!p) { clearInterval(plTick); plTick = null; plKey = ""; plSure = false; plNote = ""; clearTimeout(plSureT); return; }
    const sep = separate(), showBars = sep || !!p.shown, left = pollLeftNow(p);
    plQ.textContent = p.q;
    plCount.textContent = votesText(p.total);
    plLeft.textContent = !p.open ? "beendet" : left === null ? "wartet auf die erste Antwort" : "noch " + fmtLeft(left);
    // solange abgestimmt wird: „für alle“ (Nachtrag 68) – danach „am Beamer“ wie bisher
    plShow.textContent = p.open ? (p.forAll ? POLL_ALL_OFF : POLL_ALL_ON)
      : p.shown ? (sep ? "Ergebnis am Beamer ausblenden" : "Ergebnis ausblenden") : sep ? "Ergebnis am Beamer zeigen" : "Ergebnis zeigen";
    plShow.setAttribute("aria-pressed", String(p.open ? !!p.forAll : !!p.shown));
    plReset.hidden = p.open;
    if (p.open) plSure = false;
    plReset.textContent = plSure ? "Wirklich löschen? Noch einmal drücken" : "Ergebnis löschen und Umfrage neu öffnen";
    plReset.classList.toggle("sure", plSure);
    const key = JSON.stringify([p.k, showBars, p.counts, p.options]);
    if (key !== plKey) { plKey = key; plBars.replaceChildren(...(showBars ? [pollBars(p.options, p.counts)] : [])); }
    const msg = plNote ? plNote : plSure ? "Die gezählten Antworten und das Ergebnis werden gelöscht – auch bei den Schüler:innen. Danach kann jedes Gerät wieder einmal abstimmen."
      : !p.open ? "Die Abstimmung ist beendet – die Schüler:innen sehen das Ergebnis jetzt ganz unten in ihrer Sitzung unter „Abstimmungsergebnis“." +
        (showBars ? "" : " Hier sehen Sie die Verteilung, sobald Sie das Ergebnis zeigen.")
      : p.forAll ? pollAllText(sep)
      : (left === null ? "Die Schüler:innen stimmen jetzt auf ihren Geräten ab – nur solange diese Folie zu sehen ist, je Gerät einmal. " : "") +
        "Etwa 2 Minuten nach der ersten Antwort endet die Abstimmung; dann sehen die Schüler:innen das Ergebnis in ihrer Sitzung, und Sie können es " + (sep ? "am Beamer " : "") + "zeigen." +
        " Mit „" + POLL_ALL_ON + "“ sehen alle die Verteilung schon vorher – die Abstimmung läuft dann weiter." +
        (showBars ? "" : " Die Verteilung steht hier erst, wenn Sie sie zeigen – dieser Bildschirm ist für die Klasse mit zu sehen.");
    const msgP = peek && p.open && !plNote && !plSure ? peekText("stimmen auf ihren Geräten weiter ab") + msg : msg;
    if (plMsg.textContent !== msgP) plMsg.textContent = msgP;
    const tick = p.open && left !== null;
    if (tick && !plTick) plTick = setInterval(() => { const q = pollNow(), l = pollLeftNow(q); if (!q || l === null) return; if (l <= 0) { live.hello(); return; } plLeft.textContent = "noch " + fmtLeft(l); }, 500);
    else if (!tick && plTick) { clearInterval(plTick); plTick = null; }
  }
  /* ---------- Wortwolken- und Textbündelfolien (Nachtrag 54): Schüler:innen schicken an der Stelle der Folie Begriffe bzw. kurze Texte ----------
     Gesammelt wird im Durable Object, der Stand kommt mit jeder Nachricht (cl = {k, n, kind, q, max, open, locked, ended, total, all, devices, shown, items} – items
     samt ausgeblendeten, zum Prüfen). Hier unter der Folie: Fragestellung, Zahl der Einträge und Geräte, „Am Beamer zeigen“, „Eingabe sperren“, nach dem Ende
     „Wieder öffnen“ und die Prüfliste mit „Ausblenden“ je Eintrag. Die Einträge selbst stehen hier nur, wenn das Beamerbild getrennt läuft (wie die Notizen), wenn
     sie gerade gezeigt werden oder nach bewusstem Aufklappen – ein gespiegeltes iPad zeigte sie sonst der Klasse, bevor die Lehrkraft sie geprüft hat. Bei nur einem
     Bildschirm erscheinen gezeigte Einträge groß über der Folie (dort sieht sie die Klasse). Eine Folie mit Umfrage ist nur Umfragefolie (withoutPollSlides).
     collects = false (Jg. 5/6, ohne iPads – session.js): keine Sammlung, auch wenn die PDF die unsichtbare Zeile trägt (z. B. aus einer Sitzung eines höheren Jahrgangs
     übernommen) – die Sitzungsseite zeigt dort weder das Feld noch die Plaketten, die Lehrkraft könnte sie nicht abschalten (Prüfbefund).
     Nachtrag 68, Änderung 1: „Einträge für alle sichtbar machen“ ({t:"collect", op:"all"}) zeigt die Einträge sofort am Beamer und auf den Geräten der Schüler:innen,
     live weiter wachsend; „Einträge auf den Schülergeräten verbergen“ nimmt sie dort wieder weg (am Beamer bleiben sie, bis „Am Beamer ausblenden“). */
  const collectSlides = collects === false ? [] : withoutPollSlides(collectSlidesOf(s && s.collects ? s : file), pollSlides).filter((x) => !(withCode && holders.has(x.n)));
  const collectOf = (k) => (k >= 1 && !(withCode && holders.has(k)) ? collectSlideAt(collectSlides, k) : null);
  let cl = null, cPeek = false, cPeekK = "", cRows = new Map(), cRowsK = "", cListKey = "";
  const cpTitle = h("p", { class: "pv-title" }), cpCount = h("span", { class: "cp-count" }), cpState = h("span", { class: "cp-state" });
  const cpQ = h("p", { class: "cp-q" }), cpMsg = h("p", { class: "pv-msg", role: "status" });
  const cpBtn = (label, cls, fn, attrs = {}) => h("button", { class: "btn small " + cls, type: "button", ...attrs, onclick: () => fn() }, label);
  const cpShow = cpBtn("Am Beamer zeigen", "cp-show", () => {
    const c = collectNow(); if (!c) return;
    const on = !c.shown;
    // am Beamer ausblenden nimmt auch „für alle sichtbar“ zurück (für alle heißt: auch am Beamer)
    if (on) unpeek();
    live.send({ t: "collect", op: "show", on }); cl = { ...c, shown: on, forAll: on && !!c.forAll }; cPaint(); sendCollectWin();
  });
  const cpAll = cpBtn(COLLECT_ALL_ON, "cp-all", () => {
    const c = collectNow(); if (!c || c.ended) return;
    const on = !c.forAll;
    if (on) unpeek();
    live.send({ t: "collect", op: "all", on }); cl = { ...c, forAll: on, shown: on || !!c.shown }; cPaint(); sendCollectWin();
  });
  const cpLock = cpBtn("Eingabe sperren", "cp-lock", () => {
    const c = collectNow(); if (!c || c.ended) return;
    const on = !c.locked;
    live.send({ t: "collect", op: "lock", on }); cl = { ...c, locked: on, open: !on }; cPaint(); sendCollectWin();
  });
  const cpReopen = cpBtn("Wieder öffnen", "cp-reopen", () => {
    const c = collectNow(); if (!c || !c.ended) return;
    live.send({ t: "collect", op: "reopen" }); cl = { ...c, ended: false, locked: false, open: true }; cPaint(); sendCollectWin();
  }, { hidden: true });
  const CP_PEEK = "Einträge hier prüfen (auch für die Klasse sichtbar, wenn dieser Bildschirm gespiegelt wird)";
  const cpPeek = cpBtn(CP_PEEK, "cp-peek", () => { cPeek = !cPeek; cPaint(); }, { "aria-expanded": "false", "aria-controls": "cp-list" });
  const cpList = h("ul", { class: "cp-items", id: "cp-list", role: "list" }), cpEmpty = h("p", { class: "cp-empty" });
  const cpListBox = h("div", { class: "cp-listbox", hidden: true }, cpList, cpEmpty);
  const collectPane = h("section", { class: "collectpane", "aria-label": "Wortwolke dieser Folie" },
    h("div", { class: "pv-head" }, icon("edit"), cpTitle, cpCount, cpState), cpQ, h("div", { class: "pv-ctl" }, cpShow, cpAll, cpLock, cpReopen, cpPeek), cpListBox, cpMsg);
  curCol.insertBefore(collectPane, notesBox);
  // nur ein Bildschirm (gespiegelt): gezeigte Einträge groß über der aktuellen Folie – wie am Beamer
  const cStage = beamerCollect();
  stage.append(cStage.el);
  const collectNow = () => {
    const sp = collectOf(cur);
    return sp ? (cl && cl.n === cur ? cl : { k: collectKey(file.id, cur), n: cur, kind: sp.kind, q: sp.q, max: sp.max, open: true, locked: false, ended: false, total: 0, all: 0, devices: 0, shown: false, items: [] }) : null;
  };
  const cIdOf = (c, x) => (c.kind === "cloud" ? x.key || termKey(x.t) : x.id || "");
  // sichtbare Einträge zählen (nach einem Ausblenden hier sofort, nicht erst mit der Antwort des Servers)
  const cVisible = (c) => (c.items.length ? c.items.filter((x) => !x.hidden).reduce((a, x) => a + (c.kind === "cloud" ? x.c || 0 : 1), 0) : c.total || 0);
  // was das Beamerfenster (bzw. die Fläche über der Folie) bekommt: Zahl der sichtbaren Einträge, die Einträge selbst nur bei „Am Beamer zeigen“ – nie ausgeblendete
  const collectWire = () => {
    const c = collectNow();
    if (!c) return null;
    return { k: c.k, n: c.n, kind: c.kind, q: c.q, max: c.max, open: c.open, locked: c.locked, ended: c.ended, total: cVisible(c), shown: !!c.shown,
      ...(c.shown ? { items: visibleItems({ kind: c.kind, items: c.items }, c.kind === "cloud" ? COLLECT_LIMITS.beamerTerms : COLLECT_LIMITS.beamerTexts) } : {}) };
  };
  function sendCollectWin() { if (bc && beamers.size) try { bc.postMessage({ t: "collect", id: pid, at: claimAt, slide: peek ? null : cur, collect: peek ? null : collectWire() }); } catch {} }
  function setCollect(raw) {
    const c = raw ? cleanCollectState(raw) : null;
    cl = c && c.n === cur && collectOf(cur) ? { total: 0, all: 0, devices: 0, shown: false, items: [], ...c } : null;
    cPaint(); sendCollectWin();
  }
  // einen Eintrag aus- bzw. einblenden (Prüfliste)
  function cHide(id, on) {
    const c = collectNow();
    if (!c) return;
    const items = c.items.map((x) => (cIdOf(c, x) === id ? { ...x, hidden: on } : x));
    live.send({ t: "collect", op: "hide", k: c.k, item: id, on }); cl = { ...c, items }; cPaint(); sendCollectWin();
  }
  // eine Zeile der Prüfliste (bleibt je Eintrag stehen – der Fokus auf ihrem Knopf geht beim Neuordnen nicht verloren). mask = nur ein Bildschirm (gespiegelt): ein
  // ausgeblendeter Eintrag steht ohne seinen Text da – die Klasse sieht diese Liste mit (Prüfbefund: „Ausblenden“ nähme ihn sonst nur aus der Fläche über der Folie)
  function cRow(id) {
    const t = h("span", { class: "cp-t" }), n = h("span", { class: "cp-c", "aria-hidden": "true" }), nSr = h("span", { class: "sr-only" }), off = h("span", { class: "cp-off", text: "ausgeblendet" });
    const btn = h("button", { class: "btn small cp-hide", type: "button", onclick: () => { const c = collectNow(), x = c && c.items.find((y) => cIdOf(c, y) === id); if (x) cHide(id, !x.hidden); } });
    const li = h("li", { class: "cp-item" }, h("span", { class: "cp-text" }, t, n, nSr, off), btn);
    return {
      li,
      update(x, kind, mask = false) {
        const m = mask && !!x.hidden, tt = m ? (kind === "cloud" ? "ausgeblendeter Begriff" : "ausgeblendeter Text") : x.t;
        if (t.textContent !== tt) t.textContent = tt;
        li.classList.toggle("masked", m);
        const cn = kind === "cloud" ? x.c + "×" : "", cs = kind === "cloud" ? " (" + x.c + "-mal)" : "";
        if (n.textContent !== cn) n.textContent = cn;
        if (nSr.textContent !== cs) nSr.textContent = cs;
        li.classList.toggle("hidden-item", !!x.hidden); off.hidden = !x.hidden || m;   // verdeckt sagt es schon der Platzhalter
        const label = x.hidden ? "Einblenden" : "Ausblenden", short = [...x.t].length > 50 ? [...x.t].slice(0, 49).join("") + "…" : x.t;
        if (btn.textContent !== label) btn.textContent = label;
        btn.setAttribute("aria-label", label + (m ? ": " + tt : ": „" + short + "“"));
      },
    };
  }
  // mask = nur ein Bildschirm: ausgeblendete Einträge ohne ihren Text (cRow)
  function cPaintList(c, vis, mask) {
    cpListBox.hidden = !vis;
    if (!vis) return;
    if (c.k !== cRowsK) { cRowsK = c.k; cRows = new Map(); cpList.replaceChildren(); cListKey = ""; }
    // Wortwolke nach Häufigkeit, Textbündel die neuesten oben
    const items = c.kind === "cloud" ? c.items.slice().sort((a, b) => b.c - a.c || a.t.localeCompare(b.t, "de")) : c.items.slice().reverse();
    const key = JSON.stringify([c.k, !!mask, items]);
    cpEmpty.textContent = c.kind === "cloud" ? "Noch keine Begriffe." : "Noch keine Texte.";
    cpEmpty.hidden = items.length > 0;
    if (key === cListKey) return;
    cListKey = key;
    const a = document.activeElement, keep = a && cpList.contains(a) ? a : null;
    const next = new Map(), lis = [];
    for (const x of items) {
      const id = cIdOf(c, x);
      if (!id || next.has(id)) continue;
      const r = cRows.get(id) || cRow(id);
      r.update(x, c.kind, mask); next.set(id, r); lis.push(r.li);
    }
    // nur einfügen bzw. entfernen, was sich geändert hat
    let ref = cpList.firstChild;
    for (const li of lis) { if (li === ref) { ref = ref.nextSibling; continue; } cpList.insertBefore(li, ref); }
    while (ref) { const nx = ref.nextSibling; ref.remove(); ref = nx; }
    cRows = next;
    if (keep && keep.isConnected && document.activeElement !== keep) { try { keep.focus({ preventScroll: true }); } catch {} }
  }
  function cPaint() {
    const c = collectNow(), a = document.activeElement, had = !!a && collectPane.contains(a);
    root.classList.toggle("with-collect", !!c);
    const sep = separate();
    cStage.set(c && c.shown && !sep && !peek ? collectWire() : null);   // nie über der eingeblendeten Codefolie (Nachtrag 73)
    if (!c) { cListKey = ""; cPeek = false; cPeekK = ""; return; }   // Folie verlassen: die aufgeklappte Liste schließt (zurückgeblättert nur nach erneutem Aufklappen)
    if (c.k !== cPeekK) { cPeekK = c.k; cPeek = false; }
    const cloud = c.kind === "cloud", name = COLLECT_NAME[c.kind];
    collectPane.setAttribute("aria-label", name + " dieser Folie");
    cpTitle.textContent = name;
    cpQ.textContent = c.q;
    const all = Number.isInteger(c.all) ? c.all : c.total || 0, dev = Number.isInteger(c.devices) ? c.devices : null, off = c.items.filter((x) => x.hidden).length;
    cpCount.textContent = !all ? "noch keine Einträge" : unitText(c.kind, all) + (dev ? " von " + (dev === 1 ? "1 Gerät" : dev + " Geräten") : "") + (off ? " · " + off + " ausgeblendet" : "");
    cpState.textContent = c.ended ? "beendet" : c.locked ? "Eingabe gesperrt" : "sammelt";
    cpState.className = "cp-state " + (c.ended ? "ended" : c.locked ? "locked" : "open");
    cpShow.textContent = c.shown ? (sep ? "Am Beamer ausblenden" : "Einträge ausblenden") : sep ? "Am Beamer zeigen" : "Einträge zeigen";
    // die Beschriftung nennt, was der Knopf tut – deshalb kein aria-pressed (Screenreader: „Am Beamer ausblenden, gedrückt“ wäre doppeldeutig); sichtbar hervorgehoben per „on“
    cpShow.classList.toggle("on", !!c.shown);
    // „für alle sichtbar“ (Nachtrag 68): solange die Sammlung läuft (beendet steht sie bei den Schüler:innen ohnehin ganz unten)
    cpAll.hidden = c.ended;
    cpAll.textContent = c.forAll ? COLLECT_ALL_OFF : COLLECT_ALL_ON;
    cpAll.classList.toggle("on", !!c.forAll);
    cpLock.hidden = c.ended;
    cpLock.textContent = c.locked ? "Eingabe wieder erlauben" : "Eingabe sperren";
    cpLock.classList.toggle("on", !!c.locked);
    cpReopen.hidden = !c.ended;
    cpPeek.hidden = sep || !!c.shown;
    cpPeek.textContent = cPeek ? "Liste der Einträge zuklappen" : CP_PEEK;
    cpPeek.setAttribute("aria-expanded", String(cPeek));
    const vis = sep || !!c.shown || cPeek;
    cPaintList(c, vis, !sep);
    const what = cloud ? "Begriffe" : "Texte", title = cloud ? CLOUD_TITLE : TEXTS_TITLE;
    const msg = c.ended ? (cloud ? "Die Wortwolke ist beendet" : "Das Textbündel ist beendet") + " – die Schüler:innen sehen " + (cloud ? "sie" : "die Texte") + " jetzt ganz unten in ihrer Sitzung unter „" + title +
        "“, ohne ausgeblendete Einträge. Mit „Wieder öffnen“ sammeln Sie weiter."
      : c.locked ? "Die Eingabe ist gesperrt – die Schüler:innen können gerade keine " + what + " schicken."
      : "Die Schüler:innen schicken jetzt auf ihren Geräten " + (cloud ? "Begriffe" : "kurze Texte") + " – je Gerät höchstens " + unitText(c.kind, c.max) + ", nur solange diese Folie zu sehen ist. " +
        "Mit der nächsten Folie endet " + (cloud ? "die Wortwolke" : "das Textbündel") + ".";
    // für alle sichtbar (Nachtrag 68): was jetzt gilt – vor dem Hinweis zum Ausblenden
    const more = (c.forAll && !c.ended ? " " + collectAllText(sep) : "") + (c.shown ? (vis && c.items.length ? " „Ausblenden“ nimmt einen Eintrag " + (sep ? "vom Beamer und aus dem Ergebnis der Schüler:innen." : "aus der Anzeige und aus dem Ergebnis der Schüler:innen – in dieser Liste steht er dann ohne seinen Text.") : "")
      : sep ? " Am Beamer erscheinen die Einträge erst, wenn Sie sie zeigen." : cPeek ? "" : " Die Einträge stehen hier erst, wenn Sie sie zeigen oder die Liste aufklappen – dieser Bildschirm ist für die Klasse mit zu sehen.");
    const m = (peek && !c.ended && !c.locked ? peekText("schicken auf ihren Geräten weiter " + what) : "") + msg + more;
    if (cpMsg.textContent !== m) cpMsg.textContent = m;   // Statuszeile: nur Änderungen ansagen
    // lag der Fokus auf einem Knopf, der jetzt verborgen ist (z. B. „Wieder öffnen“ nach dem Öffnen): auf den nächsten passenden Knopf im Feld
    if (had && (!a.isConnected || !a.getClientRects().length || a.hidden)) { const f = [cpLock, cpReopen, cpShow].find((b) => !b.hidden); if (f) { try { f.focus({ preventScroll: true }); } catch {} } }
  }
  /* ---------- Argumentationswippe und Plenums-Argumente (Nachtrag 70) ----------
     Wippe-Folie: auf den Geräten der Schüler:innen erscheint das Fenster „Argumentationswippe“ (das Durable Object schaltet es frei) – hier nur ein kurzer Hinweis.
     Plenums-Folie: die Lehrkraft trägt die Argumente aus dem Gespräch in eine zweispaltige Tabelle ein (Pro | Contra), die Schüler:innen lesen live mit; „Eintragen
     abschließen“ öffnet das Bewerten (je Gerät je Argument ein Gewicht der passenden Seite, anonym), „Gruppenergebnis sichtbar machen“ zeigt am Beamer und auf den
     Geräten, wie der Kurs gewichtet – live. Am Beamer (Beamerfenster, Beamergerät; bei nur einem Bildschirm über der Folie hier) steht die Tabelle groß über der
     Folie. Die Punkte stehen in diesem Feld nur, wenn das Beamerbild getrennt läuft oder das Ergebnis sichtbar ist (wie bei der Umfrage). Wie Umfrage und
     Wortwolke nur mit iPads (collects = false: nichts) und nie auf einer Umfrage- oder Sammelfolie. */
  const wippeSlides = collects === false ? [] : withoutOtherSlides(wippeSlidesOf(s && s.wippes ? s : file), pollSlides, collectSlides).filter((x) => !(withCode && holders.has(x.n)));
  const wippeOf = (k) => (k >= 1 && !(withCode && holders.has(k)) ? wippeSlideAt(wippeSlides, k) : null);
  const plmSrv = new Map();   // letzter Stand des Servers je Plenums-Folie – bleibt beim Hin- und Herblättern (Paket 4.H4 A)
  let plmNote = "", plmSure = "", plmSureT = null, plmEdit = null, plmRows = new Map(), plmListKey = "";
  const wpQ = h("p", { class: "cp-q" }), wpMsg = h("p", { class: "pv-msg", text: PLT.wippeText });
  const wippePane = h("section", { class: "wippepane", "aria-label": PLT.wippeTitle + " dieser Folie" },
    h("div", { class: "pv-head" }, icon("scale"), h("p", { class: "pv-title", text: PLT.wippeTitle })), wpQ, wpMsg);
  curCol.insertBefore(wippePane, notesBox);
  const pmState = h("span", { class: "cp-state" }), pmVoters = h("span", { class: "cp-count" }), pmQ = h("p", { class: "cp-q" }), pmMsg = h("p", { class: "pv-msg", role: "status" });
  const pmRate = h("button", { class: "btn small pm-rate", type: "button", onclick: () => {
    const p = plenumNow(); if (!p) return;
    if (p.phase === "collect" && !p.args.length) { plmNote = PLT.needArg; pmPaint(); return; }
    const phase = p.phase === "collect" ? "rate" : "collect";
    plmNote = "";
    // abgeschlossenes Bewerten (Paket 4.H7): ein erneutes Bewerten löscht die alten Summen – erst nach der Rückfrage
    const fresh = phase === "rate" && !!p.done;
    if (fresh && plmSure !== "fresh:" + p.k) { plmSure = "fresh:" + p.k; clearTimeout(plmSureT); plmSureT = setTimeout(() => { plmSure = ""; pmPaint(); }, 10000); pmPaint(); return; }
    plmSure = ""; clearTimeout(plmSureT);
    pmSend(p, { op: "phase", phase, ...(fresh ? { fresh } : null) }); pmPaint(); sendPlenumWin();
  } });
  const pmShow = h("button", { class: "btn small pm-show", type: "button", onclick: () => {
    const p = plenumNow(); if (!p || (p.phase !== "rate" && !p.done)) return;
    const on = !p.shown;
    if (on) unpeek();
    pmSend(p, { op: "show", on }); pmPaint(); sendPlenumWin();
  } });
  const pmClear = h("button", { class: "btn small pm-clear", type: "button", onclick: () => {
    const p = plenumNow(); if (!p) return;
    if (plmSure !== "clear") { plmSure = "clear"; clearTimeout(plmSureT); plmSureT = setTimeout(() => { plmSure = ""; pmPaint(); }, 6000); pmPaint(); return; }
    plmSure = ""; clearTimeout(plmSureT);
    pmSend(p, { op: "clear" }); plmEdit = null; pmPaint(); sendPlenumWin();
    try { pmIn.pro.focus({ preventScroll: true }); } catch {}
  } });
  // je Seite: Liste der Argumente und darunter ein Eingabefeld mit „… hinzufügen“ (Enter fügt hinzu)
  const pmIn = {}, pmList = {}, pmCol = {};
  for (const side of SIDES) {
    const inp = h("input", { type: "text", id: "pm-in-" + side, class: "pm-input", maxlength: String(WIPPE_LIMITS.plenumArg * 2), autocomplete: "off", enterkeyhint: "done" });
    const add = h("button", { class: "btn small pm-add " + side, type: "submit" }, PLT.add[side]);
    const form = h("form", { class: "pm-form", novalidate: true }, h("label", { for: inp.id, class: "sr-only", text: PLT.inputLabel[side] }), inp, add);
    form.addEventListener("submit", (e) => { e.preventDefault(); pmAdd(side); });
    pmIn[side] = inp;
    pmList[side] = h("ul", { class: "pm-list", role: "list" });
    pmCol[side] = h("div", { class: "pm-col " + side, role: "group", "aria-label": side === "pro" ? "Pro-Argumente" : "Contra-Argumente" },
      h("p", { class: "pm-col-h", text: side === "pro" ? "Pro-Argumente" : "Contra-Argumente" }), pmList[side], form);
  }
  const plenumPane = h("section", { class: "plenumpane", "aria-label": PLT.title + " dieser Folie" },
    h("div", { class: "pv-head" }, icon("scale"), h("p", { class: "pv-title", text: PLT.title }), pmVoters, pmState), pmQ,
    h("div", { class: "pm-cols" }, pmCol.pro, pmCol.contra), h("div", { class: "pv-ctl" }, pmRate, pmShow, pmClear), pmMsg);
  curCol.insertBefore(plenumPane, notesBox);
  const pStage = beamerPlenum();
  stage.append(pStage.el);
  /* ---------- Freigegebene Wippen zeigen (Paket 4.H4 D): ein Zustand über der Folie davor – Foliennummern, Notizen und Downloads bleiben ---------- */
  const spots = showSpots(wippeSlides);
  let wz = false, wzId = null, wzShares = null, wzFail = false, wzView = null, wzOpen = false, wzAt = 0, wzKey = "";
  const wzQ = () => (wz ? spots.get(cur) || null : null);
  const wzStage = beamerShare();
  stage.append(wzStage.el);
  const wzList = h("ul", {}), wzPrev = h("div", {}), wzNote = h("p", { class: "pv-msg", role: "status" }), wzQP = h("p", { class: "cp-q" });
  const wzToggle = h("button", { class: "btn small wz-toggle", type: "button", "aria-expanded": "false", onclick: () => { wzOpen = !wzOpen; wzPaint(); } });
  const wzRetry = h("button", { class: "btn small wz-retry", type: "button", hidden: true, onclick: () => wzLoad() }, "Erneut laden");
  const wzPane = h("section", { class: "wzpane", hidden: true, "aria-label": "Argumentationswippe zeigen" },
    h("div", { class: "pv-head" }, icon("scale"), h("p", { class: "pv-title", text: "Argumentationswippe zeigen" })), wzQP, wzNote, wzRetry, wzToggle, wzList, wzPrev);
  curCol.insertBefore(wzPane, notesBox);
  const wzMine = () => (wzShares || []).filter((x) => questionKey(x.q) === questionKey(wzQ() || ""));
  const wzWire = () => {
    const q = wzQ(); if (!q) return null;
    const x = wzMine().find((y) => y.id === wzId);
    return { q, ...(x ? { items: x.items } : {}) };
  };
  function sendWzWin() { if (bc && beamers.size) try { bc.postMessage({ t: "wz", id: pid, at: claimAt, wz: peek ? null : wzWire() }); } catch {} }
  async function wzLoad() {
    try { wzShares = (await api("GET", "/api/teacher/lessons/" + lessonId + "/wippe-shares", { token })).shares; wzFail = false; }
    catch { wzFail = true; wzPaint(); return; }
    wzPaint(); sendWzWin();
  }
  const wzPick = (id) => { wzId = id; live.send({ t: "wippeshow", id }); wzPaint(); sendWzWin(); };
  const wzLine = (x, code) => ["Wippe " + x.num, ...(code ? [x.code] : []), x.items.length === 1 ? "1 Argument" : x.items.length + " Argumente", TILT_WORD[wippeTilt(x.items)]].join(" · ");
  const wzGraphic = (x) => { const g = wippeGraphic({ label: x.q }); g.set(x.items.map((y, i) => ({ id: i.toString(16).padStart(8, "0"), t: y.t, w: y.w }))); return g.el; };
  function wzPaint() {
    const q = wzQ(), sep = separate(), a = document.activeElement, had = !!a && wzPane.contains(a) ? a.getAttribute("data-wz") : null;
    wzPane.hidden = !q;
    wzRetry.hidden = !wzFail;
    root.classList.toggle("with-wz", !!q);
    wzStage.set(q && !sep && !peek ? wzWire() : null);
    if (!q) { wzView = null; wzOpen = false; wzKey = ""; return; }
    wzQP.textContent = q;
    const list = wzMine();
    wzNote.textContent = wzFail ? "Die freigegebenen Wippen konnten nicht geladen werden." : wzShares === null ? "Freigaben werden geladen …" : !list.length ? "Noch keine Wippe freigegeben – mit „Weiter“ geht es direkt weiter."
      : sep ? "Ein Klick öffnet die Wippe nur hier; „Am Beamer zeigen“ bringt sie nach vorn." : "Dieser Bildschirm ist für die Klasse mit zu sehen: Ein Klick zeigt die Wippe groß, ein zweiter nimmt sie weg.";
    wzToggle.hidden = sep || !list.length;
    wzToggle.textContent = wzOpen ? "Liste zuklappen" : "Freigegebene Wippen anzeigen (" + list.length + ")";
    wzToggle.setAttribute("aria-expanded", String(wzOpen));
    wzList.hidden = !sep && !wzOpen;
    const key = JSON.stringify([sep, wzId, wzView, list]);
    if (key === wzKey) return;
    wzKey = key;
    wzList.replaceChildren(...list.map((x) => h("li", {}, h("button", { class: "btn small" + (x.id === (sep ? wzView : wzId) ? " on" : ""), type: "button", "data-wz": x.id, "aria-pressed": String(x.id === (sep ? wzView : wzId)),
      onclick: () => { if (sep) { wzView = wzView === x.id ? null : x.id; wzPaint(); } else wzPick(wzId === x.id ? null : x.id); } }, wzLine(x, sep)))));
    const v = sep ? list.find((x) => x.id === wzView) : null;
    wzPrev.replaceChildren(...(v ? [wzGraphic(v), h("button", { class: "btn small primary", type: "button", "data-wz": "beam", onclick: () => wzPick(wzId === v.id ? null : v.id) }, wzId === v.id ? "Vom Beamer nehmen" : "Am Beamer zeigen")] : []));
    if (had) { const b = wzPane.querySelector('[data-wz="' + had + '"]'); if (b) try { b.focus({ preventScroll: true }); } catch {} }
  }
  const hex8 = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const plenumNow = () => {
    const sp = wippeOf(cur);
    if (!sp || sp.kind !== "plenum") return null;
    const base = plmSrv.get(wippeKey(file.id, cur)) || { k: wippeKey(file.id, cur), n: cur, q: sp.q, phase: "collect", args: [], shown: false, res: [], voters: 0 };
    return applyPlenum(base, live.pend.filter((m) => m.k === base.k));
  };
  const pmSend = (p, m) => live.send({ t: "plenum", k: p.k, ...m });
  // was der Beamer bekommt (Beamerfenster bzw. die Fläche über der Folie): die Tabelle, das Ergebnis nur, solange es sichtbar ist
  const plenumWire = () => {
    const p = plenumNow();
    return p ? { k: p.k, n: p.n, q: p.q, phase: p.phase, args: p.args, shown: !!p.shown, ...(p.shown ? { res: p.res || [], voters: p.voters || 0 } : {}) } : null;
  };
  function sendPlenumWin() { if (bc && beamers.size) try { bc.postMessage({ t: "plenum", id: pid, at: claimAt, slide: peek ? null : cur, plenum: peek ? null : plenumWire() }); } catch {} }
  function setPlenum(raw) {
    const p = raw ? cleanPlenumState(raw) : null;
    if (p && plenumOf(p.n)) plmSrv.set(p.k, { res: [], voters: 0, ...p });
    const now = plenumNow();
    if (plmEdit && !(now && now.args.some((a) => a.id === plmEdit))) plmEdit = null;
    wPaint(); sendPlenumWin();
  }
  const plenumOf = (k) => { const x = wippeOf(k); return x && x.kind === "plenum" ? x : null; };
  function pmAdd(side) {
    const p = plenumNow(); if (!p) return;
    const t = cleanArgText(pmIn[side].value, WIPPE_LIMITS.plenumArg);
    if (t.error) { plmNote = PLT.errors[t.error]; pmPaint(); pmIn[side].focus(); return; }
    if (p.args.length >= WIPPE_LIMITS.plenumArgs) { plmNote = PLT.errors.many; pmPaint(); return; }
    const id = hex8();
    pmSend(p, { op: "add", side, text: t.t, id });
    pmIn[side].value = ""; plmNote = "";
    pmPaint(); sendPlenumWin();
    pmIn[side].focus();
  }
  function pmDel(a) {
    const p = plenumNow(); if (!p) return;
    const rated = p.phase === "rate" && (p.res || []).some((r) => r.id === a.id && r.c > 0);
    if (rated && plmSure !== "del:" + a.id) { plmSure = "del:" + a.id; clearTimeout(plmSureT); plmSureT = setTimeout(() => { plmSure = ""; pmPaint(); }, 6000); pmPaint(); return; }
    plmSure = ""; clearTimeout(plmSureT);
    // der Fokus geht auf das nächste Argument dieser Seite (sonst auf das Eingabefeld)
    const same = p.args.filter((x) => x.side === a.side), i = same.findIndex((x) => x.id === a.id), next = same[i + 1] || same[i - 1] || null;
    pmSend(p, { op: "del", id: a.id });
    pmPaint(); sendPlenumWin();
    const r = next && plmRows.get(next.id);
    try { (r ? r.edit : pmIn[a.side]).focus({ preventScroll: true }); } catch {}
  }
  function pmSave(a, text) {
    const p = plenumNow(); if (!p) return false;
    const t = cleanArgText(text, WIPPE_LIMITS.plenumArg);
    if (t.error) { plmNote = PLT.errors[t.error]; pmPaint(); return false; }
    pmSend(p, { op: "edit", id: a.id, text: t.t });
    plmEdit = null; plmNote = "";
    pmPaint(); sendPlenumWin();
    const r = plmRows.get(a.id); if (r) { try { r.edit.focus({ preventScroll: true }); } catch {} }
    return true;
  }
  // eine Zeile der Tabelle (bleibt je Argument stehen – der Fokus auf ihren Knöpfen geht beim Neuzeichnen nicht verloren)
  function pmRow(id) {
    const t = h("span", { class: "pm-t" }), pts = h("span", { class: "pm-pts" });
    const edit = h("button", { class: "btn small pm-edit", type: "button" }, PLT.edit), del = h("button", { class: "btn small pm-del", type: "button" }, PLT.remove);
    const view = h("div", { class: "pm-view" }, h("span", { class: "pm-text" }, t, pts), h("span", { class: "pm-acts" }, edit, del));
    const ein = h("input", { type: "text", class: "pm-input", maxlength: String(WIPPE_LIMITS.plenumArg * 2), autocomplete: "off", enterkeyhint: "done" });
    const save = h("button", { class: "btn small pm-save", type: "submit" }, PLT.save), cancel = h("button", { class: "btn small pm-cancel", type: "button" }, PLT.cancel);
    const form = h("form", { class: "pm-editform", novalidate: true, hidden: true }, ein, save, cancel);
    const li = h("li", { class: "pm-item" }, view, form);
    let arg = null;
    edit.addEventListener("click", () => { plmEdit = id; ein.value = arg ? arg.t : ""; pmPaint(); try { ein.focus(); ein.select(); } catch {} });
    del.addEventListener("click", () => { if (arg) pmDel(arg); });
    form.addEventListener("submit", (e) => { e.preventDefault(); if (arg) pmSave(arg, ein.value); });
    const stop = () => { plmEdit = null; pmPaint(); try { edit.focus({ preventScroll: true }); } catch {} };
    cancel.addEventListener("click", stop);
    ein.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stop(); } });
    return {
      li, edit,
      update(a, r, showPts) {
        arg = a;
        if (t.textContent !== a.t) t.textContent = a.t;
        const pt = showPts && r ? pointsText(r.s, r.c) : "";
        if (pts.textContent !== pt) pts.textContent = pt;
        pts.hidden = !pt;
        ein.setAttribute("aria-label", PLT.editLabel(a));
        edit.setAttribute("aria-label", PLT.edit + ": " + a.t);
        const sure = plmSure === "del:" + a.id;
        del.textContent = sure ? PLT.removeSure : PLT.remove;
        del.classList.toggle("sure", sure);
        del.setAttribute("aria-label", sure ? PLT.removeSure : PLT.remove + ": " + a.t);
        const editing = plmEdit === id;
        view.hidden = editing; form.hidden = !editing;
      },
    };
  }
  function pmPaint() {
    const p = plenumNow(), a = document.activeElement, had = !!a && plenumPane.contains(a);
    root.classList.toggle("with-plenum", !!p);
    const sep = separate();
    pStage.set(p && !sep && !peek ? plenumWire() : null);
    if (!p) { plmRows = new Map(); plmListKey = ""; for (const sd of SIDES) pmList[sd].replaceChildren(); plmEdit = null; plmSure = ""; plmNote = ""; return; }
    pmQ.textContent = p.q;
    pmState.textContent = p.shown ? PLT.phaseShown : p.phase === "rate" ? PLT.phaseRate : PLT.phaseCollect;
    pmState.className = "cp-state " + (p.shown ? "shown" : p.phase === "rate" ? "locked" : "open");
    pmVoters.textContent = p.phase === "rate" || p.shown ? PLT.voters(p.voters || 0) : p.args.length === 1 ? "1 Argument" : p.args.length + " Argumente";
    pmRate.textContent = p.phase === "rate" ? PLT.rateBack : plmSure === "fresh:" + p.k ? PLT.freshSure : PLT.rateGo;
    pmRate.setAttribute("aria-disabled", String(p.phase === "collect" && !p.args.length));
    pmShow.hidden = p.phase !== "rate" && !p.done;
    pmShow.textContent = p.shown ? PLT.showOff : PLT.showOn;
    pmShow.classList.toggle("on", !!p.shown);
    pmClear.hidden = !p.args.length;
    pmClear.textContent = plmSure === "clear" ? PLT.clearSure : PLT.clear;
    pmClear.classList.toggle("sure", plmSure === "clear");
    // Tabelle: Zeilen je Argument wiederverwenden
    const showPts = sep || !!p.shown, res = new Map((p.res || []).map((r) => [r.id, r]));
    const key = JSON.stringify([p.k, p.args, showPts ? p.res : null, plmEdit, plmSure]);
    if (key !== plmListKey) {
      plmListKey = key;
      const keep = a && plenumPane.contains(a) ? a : null, next = new Map();
      for (const sd of SIDES) {
        const lis = [];
        for (const x of p.args.filter((y) => y.side === sd)) {
          const r = plmRows.get(x.id) || pmRow(x.id);
          r.update(x, res.get(x.id), showPts); next.set(x.id, r); lis.push(r.li);
        }
        let ref = pmList[sd].firstChild;
        for (const li of lis) { if (li === ref) { ref = ref.nextSibling; continue; } pmList[sd].insertBefore(li, ref); }
        while (ref) { const nx = ref.nextSibling; ref.remove(); ref = nx; }
      }
      plmRows = next;
      if (keep && keep.isConnected && document.activeElement !== keep) { try { keep.focus({ preventScroll: true }); } catch {} }
    }
    const msg = plmNote ? plmNote : plmSure === "clear" ? PLT.clearText : plmSure === "fresh:" + p.k ? PLT.freshText : p.shown && p.done ? PLT.doneText : p.shown ? PLT.shownText(sep) : p.phase === "rate" && p.done ? PLT.doneText : p.phase === "rate" ? PLT.rateText(sep) : PLT.collectText(sep);
    const msgP = peek && !plmNote && !plmSure ? peekText(p.phase === "rate" ? "bewerten auf ihren Geräten weiter" : "lesen auf ihren Geräten weiter mit") + msg : msg;
    if (pmMsg.textContent !== msgP) pmMsg.textContent = msgP;
    if (had && (!a.isConnected || !a.getClientRects().length)) { const f = [pmRate, pmIn.pro].find((b) => b && !b.hidden); if (f) { try { f.focus({ preventScroll: true }); } catch {} } }
  }
  function wPaint() {
    const w = wippeOf(cur);
    root.classList.toggle("with-wippe", !!w && w.kind === "wippe");
    if (w && w.kind === "wippe" && wpQ.textContent !== w.q) wpQ.textContent = w.q;
    pmPaint();
  }
  const vTarget = () => (beamersN > 0 ? "device" : [...beamers].some((b) => beamVis.get(b) === true) ? "window" : beamers.size && !oneScreen() ? "window" : "here");
  // mehrere Beamerfenster: Ton und Rückmeldung nur vom ersten (die übrigen spielen stumm mit – sonst liefe das Video doppelt hörbar)
  const vLead = () => (beamers.size ? beamers.values().next().value : null);
  const vAvailable = (t) => (t === "device" ? beamersN > 0 : t === "window" ? beamers.size > 0 : true);
  const vSpec = (v) => ({ id: v.id, ...(v.start ? { start: v.start } : {}), ...(v.end ? { end: v.end } : {}), ...(v.title ? { title: v.title } : {}) });
  // Rückmeldung zum aktuellen Video (derselbe Film auf derselben Folie)
  const vReport = () => (vs && vRep && vRep.n === vs.n && vRep.id === vs.id ? vRep : null);
  // Stelle im Video: nach der Rückmeldung des Players, sonst nach dem gewünschten Stand
  function vPosNow() {
    const r = vReport();
    if (r && Number.isFinite(r.time)) return clampPos(vs, r.time + (r.state === YT_STATE.playing ? (performance.now() - r.at) / 1000 : 0));
    return vs ? videoPosNow(vs, Date.now()) : 0;
  }
  function vPhase() {
    if (!vs) return "idle";
    const r = vReport(), same = !!r && r.rev === vs.rev;
    if (r && r.err) return "err";
    if (same && r.blocked && vs.playing) return "blocked";
    if (same && r.state === YT_STATE.ended) return "ended";
    if (same && r.state === YT_STATE.playing) return "playing";
    if (same && r.state === YT_STATE.buffering) return "loading";
    if (same && r.state === YT_STATE.paused && r.time !== null) return "paused";
    return vs.playing ? "starting" : "paused";
  }
  // gewünschten Stand setzen und dorthin schicken, wo das Video spielt (beim ersten Mal: Ziel festlegen)
  function vSet(playing, pos) {
    const v = videoOf(cur);
    if (!v || peek) return;
    if (!vs || vs.n !== cur) { vs = { n: cur, ...vSpec(v), target: vTarget(), playing: false, pos: v.start || 0, at: Date.now(), rev: 0 }; vRep = null; }
    vNote = ""; vStarted = cur;
    vs = { ...vs, playing, pos: clampPos(vs, pos === undefined ? vPosNow() : pos), at: Date.now(), rev: ++vRev };
    vRevAt = performance.now(); clearTimeout(vSlowT); vSlowT = setTimeout(vPaint, V_SLOW_MS + 100);
    vDispatch(); vPaint();
  }
  function vToggle() {
    const p = vPhase();
    if (p === "ended") vSet(true, vs.start || 0);
    else vSet(!(p === "playing" || p === "loading" || p === "starting" || p === "blocked"));
  }
  function vSeekBy(d) { if (vs) vSet(vs.playing, vPosNow() + d); }
  const vWire = () => (vs && vs.n === cur ? { n: vs.n, ...vSpec(vs), playing: vs.playing, pos: Math.round(videoPosNow(vs, Date.now()) * 10) / 10, rev: vs.rev } : null);
  function sendVideoWin() { if (bc && beamers.size) try { bc.postMessage({ t: "video", id: pid, at: claimAt, slide: cur, lead: vLead(), video: vs && vs.target === "window" ? vWire() : null }); } catch {} }
  function vDispatch() {
    if (!vs) return;
    vSentAt = performance.now();
    if (vs.target === "device") { const w = vWire(); if (w) live.send({ t: "video", op: "set", n: w.n, video: vSpec(w), playing: w.playing, pos: w.pos, rev: w.rev }); return; }
    if (vs.target === "window") { sendVideoWin(); return; }
    if (!vLocal) {
      const n0 = vs.n, id0 = vs.id;
      vLocal = ytPlayer(vs, { label: videoName(vs), autoplay: vs.playing, onChange: (x) => { if (!vs || vs.n !== n0 || vs.id !== id0) return; vRep = { ...x, n: n0, id: id0, rev: vs.rev, at: performance.now() }; vAnchor(); vPaint(); } });
      stage.replaceChildren(vLocal.el, tb.el, cStage.el, pStage.el, wzStage.el);
    }
    vLocal.set({ playing: vs.playing, pos: videoPosNow(vs, Date.now()), at: performance.now(), rev: vs.rev });
  }
  // erste Rückmeldung „spielt“ zum aktuellen Befehl: den gewünschten Stand auf die echte Stelle setzen – die Ladezeit des Players zählt nicht mit (sonst
  // spränge ein Beamer, der neu dazukommt oder sich wieder verbindet, um diese Zeit nach vorn). Am Beamergerät erfährt es auch der Server (derselbe rev:
  // der Beamer führt ihn nicht noch einmal aus).
  function vAnchor() {
    const r = vReport();
    if (!r || !vs || !vs.playing || r.rev !== vs.rev || r.state !== YT_STATE.playing || vs.anchored === vs.rev || !Number.isFinite(r.time)) return;
    vs = { ...vs, pos: clampPos(vs, r.time + (performance.now() - r.at) / 1000), at: Date.now(), anchored: vs.rev };
    if (vs.target === "device") vDispatch();
  }
  // Video beenden (Folienwechsel, „Video schließen“, Codefolie, Ende der Präsentation): überall schließen, die Folie wieder zeigen
  function vEnd({ keep = false, paintNow = true } = {}) {
    if (!vs) return;
    const t = vs.target;
    vs = null; vRep = null; clearTimeout(vGraceT); vGraceT = null; clearTimeout(vSlowT);
    if (vLocal) { vLocal.destroy(); vLocal = null; }
    if (t === "device") live.send({ t: "video", op: "close" });
    else if (t === "window") sendVideoWin();
    if (!keep) vStarted = null;
    if (paintNow) paint();
  }
  // Beamer getrennt bzw. Beamerfenster geschlossen, während das Video dort lief: beenden (es spielt nirgends mehr). Ein Beamergerät, das nur kurz die
  // Verbindung verliert (WLAN), bekommt V_GRACE_MS – verbindet es sich wieder, spielt das Video dort weiter (sein Player läuft weiter, der Server hat
  // den Stand). force: sofort (z. B. „Beamer trennen“).
  function vCheckTarget(force = false) {
    if (!vs) return;
    if (vAvailable(vs.target)) { if (vGraceT) { clearTimeout(vGraceT); vGraceT = null; } return; }
    if (vs.target === "device" && !force) { if (!vGraceT) vGraceT = setTimeout(() => { vGraceT = null; vCheckTarget(true); }, V_GRACE_MS); return; }
    const was = vs.target;
    vEnd({ keep: true });
    vNote = (was === "device" ? "Der Beamer ist nicht mehr verbunden" : "Das Beamerfenster ist geschlossen") + " – das Video wurde beendet.";
    vPaint();
  }
  // „Weiter“: auf einer Videofolie zuerst das Video starten
  function forward() {
    if (!peek && !wz && !vs && vStarted !== cur && videoOf(cur)) { vSet(true); return; }
    step(1);
  }
  // „Weiter“ und „Zurück“ führen durch die Folie zum Zeigen einer Wippe hindurch (Paket 4.H4 D)
  function step(d) {
    if (peek) { setPeek(false); return; }
    if (d > 0) {
      if (!wz && spots.has(cur)) go(cur, true);
      else if (cur < n) go(cur + 1, false);
    } else if (wz) go(cur, false);
    else if (cur > first) go(cur - 1, spots.has(cur - 1));
  }
  function vPaint() {
    pPaint();   // die Umfrage dieser Folie (Nachtrag 46) folgt denselben Anlässen: Folie, Beamer verbunden bzw. getrennt
    cPaint();   // ebenso Wortwolke und Textbündel (Nachtrag 54)
    wPaint();   // ebenso Argumentationswippe und Plenums-Argumente (Nachtrag 70)
    wzPaint();
    const v = !peek && !wz ? videoOf(cur) : null;
    root.classList.toggle("with-video", !!v);
    if (!v) { clearInterval(vTick); vTick = null; return; }
    const open = !!vs && vs.n === cur, ph = open ? vPhase() : "idle", r = open ? vReport() : null;
    const where = V_WHERE[open ? vs.target : vTarget()];
    vTitle.textContent = "Video: " + videoName(v);
    vClip.textContent = videoClipText(v);
    vYt.href = videoWatchUrl(v); vYt.setAttribute("aria-label", "Auf YouTube öffnen – " + videoName(v) + " (öffnet in neuem Tab)");
    const running = ph === "playing" || ph === "loading" || ph === "starting";
    const label = running ? "Pause" : ph === "ended" ? "Noch einmal abspielen" : ph === "paused" ? "Weiter abspielen" : ph === "blocked" ? "Pause" : "Video abspielen";
    if (vPlay.textContent !== label) vPlay.textContent = label;
    vPlay.classList.toggle("primary", !running && ph !== "blocked");
    for (const b of [vBack, vFwd, vRestart, vClose]) b.hidden = !open;
    let msg = ph === "idle" ? (vNote ? vNote + " " : "") + "Das Video spielt " + where + "; die Schüler:innen sehen nur die Folie. „Weiter“ startet es, noch einmal „Weiter“ geht zur nächsten Folie."
      : ph === "starting" ? "Startet " + where + " …" : ph === "loading" ? "Lädt " + where + " …" : ph === "playing" ? "Spielt " + where + "."
      : ph === "paused" ? "Pausiert." : ph === "ended" ? (v.end ? "Ausschnitt zu Ende." : "Video zu Ende.")
      : ph === "blocked" ? (vs.target === "device" ? "Der Browser am Beamer hat das Abspielen mit Ton blockiert – tippen Sie dort einmal auf „Video abspielen“ bzw. auf das Video."
        : vs.target === "window" ? "Der Browser hat das Abspielen im Beamerfenster blockiert – klicken Sie dort einmal auf „Video abspielen“ bzw. auf das Video."
        : "Der Browser hat das Abspielen mit Ton blockiert – tippen Sie einmal auf das Video.")
      : ytErrorText(r && r.err) + " Die Schüler:innen sehen weiter die Folie.";
    if (open && vs.target === "device" && !beamersN) msg = "Die Verbindung zum Beamer ist unterbrochen – verbindet er sich gleich wieder, spielt das Video dort weiter.";
    else if (ph === "starting" && vs.target !== "here" && performance.now() - vRevAt > V_SLOW_MS)
      msg += vs.target === "device" ? " Vom Beamer kommt keine Rückmeldung – steht dort noch die Folie, laden Sie die Seite am Beamer neu."
        : " Vom Beamerfenster kommt keine Rückmeldung – steht dort noch die Folie, klicken Sie noch einmal auf „Beamerfenster öffnen“.";
    if (r && r.noapi && ph !== "err") msg += " Die Steuerung erreicht den Player nicht – bedienen Sie das Video direkt " + where + ".";
    if (r && r.muted && ph === "playing") msg += " Es läuft ohne Ton – schalten Sie ihn im Player ein.";
    if (vMsg.textContent !== msg) vMsg.textContent = msg;   // Statuszeile: nur Änderungen ansagen
    paintVideoTime();
    const tick = open && (running || ph === "blocked");
    if (tick && !vTick) vTick = setInterval(paintVideoTime, 500);
    else if (!tick && vTick) { clearInterval(vTick); vTick = null; }
  }
  function paintVideoTime() {
    const v = !peek ? videoOf(cur) : null;
    if (!v) return;
    const r = vs && vs.n === cur ? vReport() : null, end = v.end || (r && r.dur) || 0;
    const t = vs && vs.n === cur ? fmtClock(vPosNow()) + (end ? " / " + fmtClock(end) : "") : "";
    if (vTime.textContent !== t) vTime.textContent = t;
  }

  /* ---------- Foto vom Tafelbild (Nachtrag 64): QR-Code und Foto auf Sicherungsfolien ----------
     Auf einer Sicherungsfolie (unsichtbare Zeile „Unterricks-Sicherung: …“, aus …/slides) steht über der großen aktuellen Folie unten rechts der QR-Code zur Upload-Seite
     (nur für die Lehrkraft – hier, im Beamerfenster und am Beamergerät; am Beamer nur, bis ein Foto da ist) und das Foto in der freien Fläche. Das Foto kommt mit jeder
     Nachricht des Servers zur aktuellen Folie (photo – das Handy der Lehrkraft lädt es hoch); beim Start kennt die Seite die Fotos aus …/slides. */
  const tSlides = cleanTafelSlides((s.tafel && s.tafel.slides) || [], n);
  const tPhotos = new Map(((s.tafel && s.tafel.photos) || []).filter((p) => p && Number.isInteger(p.n) && typeof p.url === "string").map((p) => [p.n, p]));
  const tafelOf = (k) => (k >= 1 && !(withCode && holders.has(k)) ? tafelAt(tSlides, k) : null);
  const tov = slideOverlay({ cls: "pv-tafel" });
  img.addEventListener("load", () => tov.aspect(img.naturalWidth, img.naturalHeight));
  // was gerade über der großen Folie liegt: nur über einer echten Folie (keine Codefolie, kein „Sitzungscode zeigen“, kein Video hier)
  function tafelNow() {
    const mk = !peek && !(vLocal && vs && vs.n === cur) ? tafelOf(cur) : null, ph = mk ? tPhotos.get(cur) : null;
    return mk ? { n: cur, src: urls[cur - 1], qr: tafelUrl(lessonId, cur), photo: ph ? { n: cur, url: ph.url, box: mk.box, w: ph.w, h: ph.h, v: ph.v } : null } : null;
  }
  function tPaint() { const t = tafelNow(); tov.set(t ? { n: t.n, photo: t.photo, qr: t.qr } : {}); }
  // Stand des Servers zu einer Folie (Nachricht des Durable Objects): Foto da bzw. entfernt
  function tTake(m) {
    if (!m || !m.active || m.fileId !== file.id || !Number.isInteger(m.slide) || m.view === "code" || !tafelOf(m.slide)) return;
    const k = m.slide, was = tPhotos.get(k), now = m.photo && m.photo.n === k && typeof m.photo.url === "string" ? m.photo : null;
    if ((was ? was.v : null) === (now ? now.v : null)) { if (now) tPhotos.set(k, now); return; }   // derselbe Stand (nur ein neu signierter Link)
    if (now) tPhotos.set(k, now); else tPhotos.delete(k);
    if (k === cur) { tPaint(); sendTafelWin(); }
  }
  const tafelWire = () => tafelNow();
  function sendTafelWin() { if (bc && beamers.size) try { bc.postMessage({ t: "tafel", id: pid, at: claimAt, tafel: tafelWire() }); } catch {} }

  // Beamerfenster: nicht auf Tablets und Handys (dort gibt es kein zweites Fenster neben dem Präsentationsfenster)
  const bc = typeof BroadcastChannel === "function" ? new BroadcastChannel(BEAMER_CHANNEL) : null;
  const pid = hex(rand(8)), beamers = new Set(), beamVis = new Map();   // beamVis: Beamerfenster gerade zu sehen (eigene Meldung, vis)
  let claimAt = Date.now();
  const touchOnly = typeof matchMedia === "function" && matchMedia("(hover: none) and (pointer: coarse)").matches;
  const beamBtn = bc && !touchOnly ? h("button", { class: "btn small", type: "button", onclick: () => openBeamer(),
    title: "Zweites Fenster nur mit der aktuellen Folie – für den Beamer als erweiterten Bildschirm. Hier sehen Sie weiter die nächste Folie." }, "Beamerfenster öffnen") : null;
  const beamState = h("span", { class: "small beamstate", "aria-live": "polite" });
  let beamNote = "", beamOne = false;   // Hinweis zum Beamerfenster in der Leiste – Toasts sind im Vollbild nicht zu sehen; beamOne: nur ein Bildschirm erkannt
  // Beamer über ein zweites Gerät (Nachtrag 15): auch auf Tablets – Code des Beamergeräts in einem Feld innerhalb der Präsentation eingeben
  // (kein Seitenwechsel, das Vollbild bleibt); verbunden zeigt die Leiste „Beamer verbunden“ (Zahl aus dem Durable Object)
  let beamersN = 0, devNote = "", devWaitT = null;
  const devBtn = h("button", { class: "btn small", type: "button", "aria-haspopup": "dialog", "aria-expanded": "false", onclick: () => openPair() }, "Beamer verbinden");
  const devState = h("span", { class: "small devstate", "aria-live": "polite" });
  const pairIn = h("input", { id: "bmc-in", class: "codein", type: "text", inputmode: "numeric", autocomplete: "off", autocapitalize: "off", autocorrect: "off",
    spellcheck: "false", enterkeyhint: "go", maxlength: "12", "aria-describedby": "bmc-hint bmc-err" });
  const pairErr = h("p", { class: "err", id: "bmc-err", role: "alert" });
  let pairKeyed = false;   // zuletzt per Tastatur ausgelöst (Enter, Esc, Leertaste): der Fokus geht danach zurück auf „Beamer verbinden“
  const pairGo = h("button", { class: "btn primary", type: "submit", onclick: (e) => { pairKeyed = e.detail === 0; } }, "Verbinden");
  const pairConnLine = h("p", { class: "bmc-conn" });
  const unpairBtn = h("button", { class: "btn", type: "button", onclick: (e) => unpair(e.currentTarget, e.detail === 0) }, "Beamer trennen");
  const pairConn = h("div", { class: "bmc-connbox", hidden: true }, pairConnLine, unpairBtn);
  const pairH = h("h2", { id: "bmc-h" }, "Beamer verbinden");
  const pairBox = h("form", { class: "bmc", role: "dialog", "aria-modal": "true", "aria-labelledby": "bmc-h", novalidate: true, onsubmit: (e) => { e.preventDefault(); doPair(); } },
    pairH, pairConn,
    h("div", { class: "field" }, h("label", { for: "bmc-in" }, "Code vom Beamer eingeben"), pairIn),
    h("p", { class: "hint", id: "bmc-hint", text: BEAMER_PAIR_HINT }), hasNotes ? h("p", { class: "hint bmc-notes", text: NOTES_PAIR_HINT }) : null, pairErr,
    h("div", { class: "bmc-acts" }, h("button", { class: "btn", type: "button", onclick: (e) => closePair(e.detail === 0) }, "Abbrechen"), pairGo));
  // eigene Fläche über der ganzen Präsentation: Tippen und Wischen daneben blättern nicht (Klick daneben schließt)
  const pairWrap = h("div", { class: "bmc-back", hidden: true, onclick: (e) => { if (e.target === pairWrap) closePair(false); } }, pairBox);
  // Timer (Nachtrag 16): ein Knopf in der Leiste – ohne Timer „Timer“, sonst die Restzeit (letzte Minute orange, abgelaufen „Zeit um“ rot); er öffnet
  // ein Feld innerhalb der Präsentation (Vollbild bleibt): ohne Timer Dauer wählen und starten, sonst Pause/Weiter, +1 Min, +5 Min, beenden
  // bzw. nach Ablauf schließen. Alles in einem Knopf, damit die Leiste am iPad hochkant nicht in eine dritte Zeile bricht.
  const tmLbl = h("span", { class: "tm-lbl", text: "Timer" });
  const tmSr = h("span", { class: "sr-only", text: "Timer " });
  const tmBtn = h("button", { class: "btn small tmbtn", type: "button", "aria-haspopup": "dialog", "aria-expanded": "false", title: "Timer für einen Arbeitsauftrag (Taste T)",
    onclick: () => openTimer() }, icon("timer"), tmSr, tmLbl);
  let tmKeyed = false;   // zuletzt per Tastatur ausgelöst: der Fokus geht danach zurück auf „Timer“
  const tmIn = h("input", { id: "tmc-min", class: "tmc-in", type: "text", inputmode: "numeric", autocomplete: "off", autocapitalize: "off", autocorrect: "off",
    spellcheck: "false", enterkeyhint: "go", maxlength: "12", "aria-describedby": "tmc-hint tmc-err", oninput: () => { tmErr.textContent = ""; tmIn.removeAttribute("aria-invalid"); syncPicks(); } });
  const tmErr = h("p", { class: "err", id: "tmc-err", role: "alert" });
  const picks = TIMER_PICKS.map((n) => h("button", { class: "btn tmc-pick", type: "button", "aria-pressed": "false",
    onclick: () => { tmIn.value = String(n); tmErr.textContent = ""; tmIn.removeAttribute("aria-invalid"); syncPicks(); } }, n + " Min"));
  function syncPicks() { const v = normTimerMin(tmIn.value); picks.forEach((b, i) => b.setAttribute("aria-pressed", String(TIMER_PICKS[i] === v))); }
  const tmGo = h("button", { class: "btn primary", type: "submit", onclick: (e) => { tmKeyed = e.detail === 0; } }, "Timer starten");
  const tmStartBox = h("div", { class: "tmc-start" },
    h("fieldset", { class: "tmc-picks" }, h("legend", { text: "Dauer" }), ...picks),
    h("div", { class: "field" }, h("label", { for: "tmc-min" }, "Minuten (1 bis " + TIMER_MAX_MIN + ")"), tmIn),
    h("p", { class: "hint", id: "tmc-hint", text: TIMER_HINT }), tmErr,
    h("div", { class: "bmc-acts" }, h("button", { class: "btn", type: "button", onclick: (e) => closeTimer(e.detail === 0) }, "Abbrechen"), tmGo));
  const tmNow = h("p", { class: "tmc-now" });
  const tmPause = h("button", { class: "btn", type: "button", onclick: (e) => timerOp(tmView && tmView.paused ? "resume" : "pause", undefined, e) }, "Pause");
  const tmAdds = TIMER_ADDS.map((n) => h("button", { class: "btn", type: "button", onclick: (e) => timerOp("add", n, e) }, "+" + n + " Min"));
  const tmStop = h("button", { class: "btn", type: "button", onclick: (e) => timerOp("stop", undefined, e) }, "Timer beenden");
  const tmMax = h("p", { class: "hint", text: TIMER_MAX_NOTE, hidden: true });
  const tmCtlBox = h("div", { class: "tmc-ctlbox", hidden: true }, tmNow, h("div", { class: "tmc-ctl" }, tmPause, ...tmAdds, tmStop), tmMax,
    h("div", { class: "bmc-acts" }, h("button", { class: "btn primary", type: "button", onclick: (e) => closeTimer(e.detail === 0) }, "Fertig")));
  const tmBox = h("form", { class: "tmc", role: "dialog", "aria-modal": "true", "aria-labelledby": "tmc-h", novalidate: true, onsubmit: (e) => { e.preventDefault(); startTimer(); } },
    h("h2", { id: "tmc-h" }, "Timer"), tmStartBox, tmCtlBox);
  const tmWrap = h("div", { class: "tmc-back", hidden: true, onclick: (e) => { if (e.target === tmWrap) closeTimer(false); } }, tmBox);
  const dlgOpen = () => !pairWrap.hidden || !tmWrap.hidden;
  // Hinweis, warum die Notizen fehlen: nur mit Notizen, eingeblendeter Vorschau und ohne getrennten Beamer – kurz sichtbar (Start, Beamer getrennt)
  const notesHint = h("span", { class: "small notehint", "aria-live": "polite" });
  let hintUntil = 0, hintT = null;
  const root = h("div", { class: "presenter" + (showNext ? " with-next" : ""), role: "dialog", "aria-modal": "true", "aria-label": "Präsentation läuft" },
    h("div", { class: "pview" }, curCol, nextPane),
    h("div", { class: "bar" },
      h("button", { class: "btn small", type: "button", onclick: () => step(-1), "aria-label": "Vorherige Folie" }, icon("left")),
      counter,
      h("button", { class: "btn small", type: "button", onclick: () => step(1), "aria-label": "Nächste Folie" }, icon("right")),
      h("span", { class: "badge onair" }, h("span", { class: "dot" }), "LIVE für alle"), info,
      h("span", { class: "grow" }), notesHint, nextBtn, beamBtn, beamState, devBtn, devState, tmBtn, codeBtn, markBtn, markState,
      fsBtn,
      h("button", { class: "btn small onair", type: "button", onclick: () => end(true) }, "Präsentation für alle beenden"),
      h("button", { class: "btn small", type: "button", onclick: () => end(false), title: "Fenster schließen, Live-Anzeige läuft weiter" }, "Schließen")),
    pairWrap, tmWrap, tb.say);
  // Seitenverhältnis der Folien (für die Rahmen neben der Vorschau): aus dem ersten geladenen Folienbild, sonst 16:9
  const setAr = (im) => { if (im.naturalWidth > 0 && im.naturalHeight > 0) root.style.setProperty("--ar", String(Math.round((im.naturalWidth / im.naturalHeight) * 10000) / 10000)); };
  img.addEventListener("load", () => setAr(img));
  let arSet = false;
  const cache = new Map();
  const preload = (k) => { if (k >= 1 && k <= n && !cache.has(k)) { const im = new Image(); im.onload = () => { if (!arSet) { arSet = true; if (!img.naturalWidth) setAr(im); } }; im.src = urls[k - 1]; cache.set(k, im); } };
  // Läuft diese Präsentation schon (Wiederöffnen), übernimmt die Seite einmal den laufenden Stand – solange noch nicht geblättert wurde
  let adopted = false, moved = false;
  const live = new TeacherLive(lessonId, token, (m) => {
    if (m.t === "vstate") {   // Rückmeldung eines Beamergeräts zum Video (Nachtrag 38)
      const r = cleanVideoReport(m);
      if (r && vs && vs.target === "device" && r.n === vs.n && r.id === vs.id) { vRep = { ...r, at: performance.now() }; vAnchor(); vPaint(); }
      return;
    }
    if ((m.t === "count" || m.t === "state") && Number.isInteger(m.beamers) && m.beamers >= 0 && m.beamers !== beamersN) {
      const was = separate();
      beamersN = m.beamers; if (beamersN) { devNote = ""; clearTimeout(devWaitT); } paintDev(); paintBeam();
      if (was && !separate()) showNotesHint();
      paintNotes(); vCheckTarget(); vPaint();
    }
    if (m.t === "count") students = m.students;
    else if (m.t === "state") {
      if (typeof m.students === "number") students = m.students; connOk = true;
      tTake(m);   // Foto vom Tafelbild (Nachtrag 64)
      tb.set(m.active ? m.timer : null); sendTimer();   // Timer: jede Nachricht gleicht die Restzeit neu ab (Uhr des Servers)
      // Umfrage der aktuellen Folie (Nachtrag 46): Zahlen und Restzeit vom Server – nur, wenn er dieselbe Folie dieser Präsentation meint
      if (adopted || moved || !m.active) setPoll(m.active && m.fileId === file.id && m.slide === cur ? m.poll : null);
      // ebenso Wortwolke bzw. Textbündel der aktuellen Folie (Nachtrag 54)
      if (adopted || moved || !m.active) setCollect(m.active && m.fileId === file.id && m.slide === cur ? m.collect : null);
      // ebenso die Plenums-Argumente der aktuellen Folie (Nachtrag 70)
      if (!m.active) plmSrv.clear();
      // Folie zum Zeigen: die gewählte Wippe vom Server; neue bzw. gelöschte Freigaben ohne Neuladen (Paket 4.H4)
      // sofort ans Beamerfenster: eine zurückgenommene Wippe darf nicht vom Nachladen der Liste abhängen
      if (m.active && m.fileId === file.id && m.slide === cur && wz && m.wz && wzId !== (m.wz.id || null)) { wzId = m.wz.id || null; sendWzWin(); }
      if (m.sharesAt && m.sharesAt !== wzAt) { wzAt = m.sharesAt; if (wz) wzLoad(); }
      if (wz) wzPaint();
      if (adopted || moved || !m.active) setPlenum(m.active && m.fileId === file.id ? m.plenum : null);
      if (!adopted && !moved && m.active && m.fileId === file.id && Number.isInteger(m.slide)) {
        adopted = true;
        const k = Math.min(Math.max(first, m.slide), n), pk = withCode && k >= 1 && m.codeShown === true;
        const ask = !!m.wz && spots.has(k);
        if (k !== cur || pk !== peek || ask !== wz) { cur = k; peek = pk; wz = ask; wzId = (ask && m.wz.id) || null; paint(); if (wz) wzLoad(); }
        setPoll(m.slide === cur ? m.poll : null);
        setCollect(m.slide === cur ? m.collect : null);
        setPlenum(m.plenum);
        // läuft am Beamergerät gerade das Video dieser Folie (Präsentation wieder geöffnet): weiter steuern
        const mv = m.video && !pk && m.video.n === cur && videoOf(cur) ? m.video : null;
        if (mv && !vs && Number.isInteger(mv.rev)) { vs = { n: mv.n, ...vSpec(mv), target: "device", playing: mv.playing === true, pos: Number(mv.pos) || 0, at: Date.now(), rev: mv.rev, anchored: mv.rev }; vRev = Math.max(vRev, mv.rev); vStarted = cur; vSentAt = performance.now(); vPaint(); }
      }
      // Video am Beamergerät: Der Server hat es nicht (mehr) bzw. einen älteren Befehl (z. B. nach einem Neustart) – erneut setzen; steht dort eine andere
      // Folie (die Präsentation lief inzwischen auf einem anderen Gerät der Lehrkraft weiter), läuft es nicht mehr. Erst 3 s nach dem letzten Senden
      // (eine Nachricht von davor wäre sonst ein falscher Alarm).
      if (vs && vs.target === "device" && m.active && m.fileId === file.id && Number.isInteger(m.slide) && performance.now() - vSentAt > 3000) {
        if (m.slide !== vs.n) { vs = null; vRep = null; clearTimeout(vGraceT); vGraceT = null; vPaint(); }
        else if (!m.video || (Number.isInteger(m.video.rev) && m.video.rev < vs.rev)) vDispatch();
      }
    }
    else if (m.t === "conn") connOk = m.ok;
    else if (m.t === "plenumerr") { plmNote = (PLT.errors[m.code] || PLT.errors.bad); live.hello(); pmPaint(); }   // abgelehnt (Nachtrag 70): den Stand des Servers neu holen
    paintInfo();
  });
  // nach einer Wiederverbindung: das Video am Beamergerät erneut setzen (der Server hat beim erneuten Start der Präsentation keins mehr)
  live.onOpen = () => { if (vs && vs.target === "device") vDispatch(); if (wz) wzLoad(); };
  function paintInfo() { clear(info).append(...(connOk ? [] : [icon("alert"), "Verbindung wird wiederhergestellt … · "]), students + " Schüler:in" + (students === 1 ? "" : "nen") + " verbunden"); }
  /* ---------- Beamer über ein zweites Gerät (Nachtrag 15) ---------- */
  // verbunden: der Knopf selbst zeigt den Stand („Beamer verbunden“, öffnet „Beamer trennen“) – die Leiste bleibt so schmal wie bisher;
  // die Statuszeile sagt es Screenreadern an und zeigt sichtbar nur Zwischenstände (gekoppelt, getrennt)
  function paintDev() {
    devBtn.textContent = beamersN ? beamersText(beamersN) : "Beamer verbinden";
    devState.textContent = beamersN ? beamersText(beamersN) : devNote;
    devState.classList.toggle("sr-only", !!beamersN);
    pairH.textContent = beamersN ? "Beamer" : "Beamer verbinden";
    pairConn.hidden = !beamersN;
    pairConnLine.textContent = beamersN ? beamersText(beamersN) + " – " + (beamersN === 1 ? "er zeigt" : "sie zeigen") + " nur die aktuelle Folie." : "";
  }
  function openPair() {
    if (!pairWrap.hidden || !tmWrap.hidden) return;
    pairErr.textContent = ""; pairIn.value = ""; pairIn.removeAttribute("aria-invalid"); paintDev();
    pairWrap.hidden = false; devBtn.setAttribute("aria-expanded", "true");
    try { pairIn.focus({ preventScroll: true }); } catch {}
  }
  // Fokus zurück: per Tastatur auf „Beamer verbinden“, nach Tippen/Klicken auf die Präsentation (Leertaste und Presenter blättern weiter) –
  // nur, wenn er noch im Feld lag (nie einen schon woandershin gesetzten Fokus wegnehmen)
  function closePair(byKey) {
    if (pairWrap.hidden) return;
    const a = document.activeElement, mine = !a || a === document.body || a === root || pairWrap.contains(a);
    pairWrap.hidden = true; devBtn.setAttribute("aria-expanded", "false");
    if (mine && root.isConnected) { try { (byKey ? devBtn : root).focus({ preventScroll: true }); } catch {} }
  }
  const trapTab = (e, wrap = pairWrap) => keepTab(e, wrap);   // gemeinsame Hilfe aus ui.js (Nachtrag 25): Tab bleibt im Feld
  async function doPair() {
    const code = normBeamerCode(pairIn.value), keyed = pairKeyed; pairKeyed = false;
    if (!code) { pairErr.textContent = BEAMER_CODE_MISSING; pairIn.setAttribute("aria-invalid", "true"); try { pairIn.focus(); } catch {} return; }
    await busy(pairGo, async () => {
      try {
        await api("POST", "/api/teacher/lessons/" + lessonId + "/beamer", { token, body: { code } });
        if (!root.isConnected) return;
        pairIn.removeAttribute("aria-invalid");
        if (!beamersN) devNote = "Beamer gekoppelt – verbindet sich …";
        clearTimeout(devWaitT);
        devWaitT = setTimeout(() => { if (!beamersN) { devNote = "Der Beamer hat sich noch nicht verbunden – ist die Seite dort noch geöffnet?"; paintDev(); } }, 20000);
        paintDev(); closePair(keyed);
      } catch (err) {
        if (!root.isConnected || pairWrap.hidden) return;
        pairErr.textContent = err && err.message ? err.message : String(err); pairIn.setAttribute("aria-invalid", "true");
        const a = document.activeElement;   // zurück ins Feld – nicht, wenn inzwischen z. B. „Abbrechen“ den Fokus hat
        if (!a || a === document.body || a === root || a === pairGo || a === pairIn) { try { pairIn.focus(); pairIn.select(); } catch {} }
      }
    }, "Verbinde …");
  }
  async function unpair(btn, keyed) {
    await busy(btn, async () => {
      try {
        await api("POST", "/api/teacher/lessons/" + lessonId + "/beamer/disconnect", { token });
        clearTimeout(devWaitT); const was = separate(); beamersN = 0; devNote = BEAMER_CUT_NOTE; paintDev(); paintBeam(); closePair(keyed);
        if (was && !separate()) showNotesHint();
        paintNotes(); vCheckTarget(true); vPaint();   // ein Video am Beamer endet sofort (keine Gnadenfrist wie bei einem Verbindungsabbruch)
        // nur kurz sichtbar: der Knopf heißt wieder „Beamer verbinden“ – sonst bräche die Leiste am iPad dauerhaft in eine dritte Zeile
        devWaitT = setTimeout(() => { if (devNote === BEAMER_CUT_NOTE) { devNote = ""; paintDev(); } }, BEAMER_NOTE_MS);
      } catch (err) { if (!pairWrap.hidden) pairErr.textContent = err && err.message ? err.message : String(err); }
    }, "Trenne …");
  }
  /* ---------- Timer (Nachtrag 16) ---------- */
  let tmView = null;
  // nach jedem Zeichnen des Bandes (jede Sekunde, solange er läuft): Knopf in der Leiste und – wenn offen – das Feld
  function paintTimer(v) {
    tmView = v;
    for (const p of ["run", "last", "over", "paused"]) tmBtn.classList.toggle("tm-" + p, !!v && v.phase === p);
    const sr = v ? "Timer " + (v.paused ? "pausiert " : "") : "", lbl = !v ? "Timer" : v.phase === "over" ? "Zeit um" : v.clock;
    if (tmSr.textContent !== sr) tmSr.textContent = sr;   // Name „Timer 4:12“ – sichtbar steht nur die Restzeit
    if (tmLbl.textContent !== lbl) tmLbl.textContent = lbl;
    if (!tmWrap.hidden) paintTimerBox();
  }
  function paintTimerBox() {
    const v = tmView, a = document.activeElement, had = !!a && a !== tmWrap && tmWrap.contains(a);
    tmStartBox.hidden = !!v; tmCtlBox.hidden = !v;
    if (v) {
      tmNow.className = "tmc-now tb-" + v.phase;
      if (tmNow.textContent !== v.text) tmNow.textContent = v.text;
      tmPause.hidden = v.phase === "over"; tmPause.textContent = v.paused ? "Weiter" : "Pause";
      const full = v.phase !== "over" && v.total >= TIMER_TOTAL_MAX_MIN * 60e3;
      for (const b of tmAdds) b.disabled = full;
      tmMax.hidden = !full;
      tmStop.textContent = v.phase === "over" ? "Timer schließen" : "Timer beenden";
    }
    // lag der Fokus im Feld auf etwas, das jetzt verborgen bzw. gesperrt ist (z. B. „Pause“ nach dem Ablauf, auf einem anderen Gerät gestartet):
    // zurück ins Feld – nie einen Fokus wegnehmen, den jemand woandershin gesetzt hat (auch nicht vom body, z. B. nach einem Mausklick)
    if (had && (a.disabled || !a.getClientRects().length || document.activeElement !== a)) focusTimerBox();
  }
  function focusTimerBox() {
    const f = !tmView ? picks.find((b) => b.getAttribute("aria-pressed") === "true") || picks[0] : tmView.phase === "over" ? tmStop : tmPause;
    try { f.focus({ preventScroll: true }); } catch {}
  }
  function openTimer() {
    if (!tmWrap.hidden || !pairWrap.hidden) return;
    tmErr.textContent = ""; tmIn.removeAttribute("aria-invalid");
    tmIn.value = String(normTimerMin(store.get(TIMER_KEY)) || 5); syncPicks();
    tmWrap.hidden = false; tmBtn.setAttribute("aria-expanded", "true");
    paintTimerBox(); focusTimerBox();
  }
  // Fokus zurück wie bei „Beamer verbinden“: per Tastatur auf „Timer“, sonst auf die Präsentation – nur, wenn er noch im Feld lag
  function closeTimer(byKey) {
    if (tmWrap.hidden) return;
    const a = document.activeElement, mine = !a || a === document.body || a === root || tmWrap.contains(a);
    tmWrap.hidden = true; tmBtn.setAttribute("aria-expanded", "false");
    if (mine && root.isConnected) { try { (byKey ? tmBtn : root).focus({ preventScroll: true }); } catch {} }
  }
  function startTimer() {
    const min = normTimerMin(tmIn.value), keyed = tmKeyed; tmKeyed = false;
    if (!min) { tmErr.textContent = TIMER_MIN_BAD; tmIn.setAttribute("aria-invalid", "true"); try { tmIn.focus(); } catch {} return; }
    store.set(TIMER_KEY, String(min));
    live.send({ t: "timer", op: "start", min });
    closeTimer(keyed);
  }
  // Steuerung über den Server: die Anzeige folgt der Antwort (Durable Object), bei allen gleich
  function timerOp(op, min, e) {
    live.send(min === undefined ? { t: "timer", op } : { t: "timer", op, min });
    if (op === "stop") closeTimer(!!e && e.detail === 0);
  }
  // an das Beamerfenster: der Stand jetzt (es zählt selbst weiter)
  function sendTimer() { if (bc && beamers.size) try { bc.postMessage({ t: "timer", id: pid, at: claimAt, timer: tb.snapshot() }); } catch {} }
  // Ansicht einer Folie: Folienbild oder Codefolie (Folie 0, Platzhalterfolie, „Sitzungscode zeigen“ = asCode)
  const viewOf = (k, asCode) => (withCode && (asCode || k === 0 || holders.has(k))
    ? { kind: "code", code, title, lines: asCode || k === 0 ? [] : holders.get(k) || [] } : { kind: "img", src: urls[k - 1] });
  function put(box, v, im) {
    const keep = box === stage ? [tov.el, tb.el, cStage.el, pStage.el, wzStage.el] : [];   // das Band des Timers bleibt über der aktuellen Folie (ebenso die Fläche für Wortwolke und Textbündel und das Foto vom Tafelbild)
    if (v.kind === "code") { box.replaceChildren(codeSlideDom(v), ...keep); return; }
    if (im.getAttribute("src") !== v.src) im.src = v.src;
    if (box.firstChild !== im || box.childNodes.length !== 1 + keep.length) box.replaceChildren(im, ...keep);
  }
  function paint() {
    const cv = viewOf(cur, peek), nx = nextSlideOf({ cur, n, peek, holders, withCode }), nv = nx.end ? null : viewOf(nx.k, false);
    // Video hier in der Präsentation (Nachtrag 38): der Player bleibt eingehängt (ein umgehängtes iframe lädt neu)
    if (vLocal && vs && vs.n === cur && !peek) { if (stage.firstChild !== vLocal.el) stage.replaceChildren(vLocal.el, tb.el, cStage.el, pStage.el, wzStage.el); }
    else put(stage, cv, img);
    counter.textContent = cur === 0 || peek ? "Sitzungscode" : cur + " / " + n;
    if (showNext) {
      const ask = !wz && !peek && spots.has(cur);
      npHead.replaceChildren(h("span", { class: "np-k", text: "Als Nächstes" }), " ", h("span", { class: "np-l", text: ask ? "Argumentationswippe zeigen" : nextSlideLabel(nx, n) + (!nx.end && !nx.code && !nx.back && videoOf(nx.k) ? " · Video" : "") }));
      if (ask) npFrame.replaceChildren(h("div", { class: "np-end", text: SHARE_ASK }));
      else if (nv) put(npFrame, nv, npImg);
      else npFrame.replaceChildren(h("div", { class: "np-end", text: "Keine weitere Folie" }));
      npFrame.classList.toggle("end", ask || !nv);
    }
    preload(cur + 1); preload(cur + 2); preload(cur - 1); paintMark(); paintCodeBtn(); paintNotes(); vPaint(); tPaint();
    sendShow(cv, nv);
  }
  function goto(k) {
    if (peek) { setPeek(false); return; }   // erst zurück von der eingeblendeten Codefolie
    go(Math.min(Math.max(first, k), n), false);
  }
  function go(k, ask) {
    if (k === cur && ask === wz) return;
    moved = true; vEnd({ paintNow: false }); vStarted = null; vNote = ""; pl = null; cl = null; cur = k; wz = ask; wzId = null; wzView = null; wzOpen = false;
    paint(); live.send({ t: "goto", slide: cur, ...(wz ? { wz: true } : {}) });
    if (wz) wzLoad();
    sendWzWin();
  }
  /* ---------- Beamerfenster (beamer.js): bekommt nur die aktuelle Folie, schickt Tasten zurück ---------- */
  function sendShow(cv = viewOf(cur, peek), nv) {
    if (!bc || !beamers.size) return;
    if (nv === undefined) { const nx = nextSlideOf({ cur, n, peek, holders, withCode }); nv = nx.end ? null : viewOf(nx.k, false); }
    const view = cv.kind === "img" ? { kind: "img", src: cv.src, next: nv && nv.kind === "img" ? nv.src : null } : { kind: "code", code: cv.code, title: cv.title, lines: cv.lines };
    try { bc.postMessage({ t: "show", id: pid, at: claimAt, fach: document.documentElement.dataset.fach || null, view, timer: tb.snapshot(), slide: peek ? null : cur, lead: vLead(), video: vs && vs.target === "window" ? vWire() : null, poll: peek ? null : pollWire(), collect: peek ? null : collectWire(), plenum: peek ? null : plenumWire(), wz: peek ? null : wzWire(), tafel: tafelWire() }); } catch {}
  }
  const claim = () => { try { bc.postMessage({ t: "claim", id: pid, at: claimAt }); } catch {} };
  function paintBeam() {
    const note = beamOne ? beamerWindowNote(true, beamersN) : beamNote;   // ist schon ein Beamergerät verbunden, nennt der Hinweis es nicht mehr als Ausweg
    const t = beamers.size ? "Beamerfenster verbunden" + (note ? " · " + note : "") : note;
    if (beamState.textContent !== t) beamState.textContent = t;   // Live-Region: nur Änderungen ansagen
  }
  function openBeamer() {
    let w = null;
    try { w = window.open(location.pathname + location.search + "#/beamer", "unterricks-beamer", "popup=yes,width=1024,height=640"); } catch {}
    if (!w) {
      beamNote = "Beamerfenster blockiert – bitte Pop-up-Fenster für diese Seite erlauben und noch einmal öffnen."; beamOne = false; paintBeam();
      if (!isFs()) toast("Das Beamerfenster wurde blockiert. Bitte erlauben Sie Pop-up-Fenster für diese Seite und klicken Sie noch einmal auf „Beamerfenster öffnen“.", "err", 9000);
      return;
    }
    claimAt = Date.now(); claim();   // ein schon offenes Beamerfenster folgt jetzt dieser Präsentation
    try { w.focus(); } catch {}
    beamOne = !!(window.screen && window.screen.isExtended === false); beamNote = "";
    paintBeam();
  }
  if (bc) bc.onmessage = (ev) => {
    const m = ev.data;
    if (!m || typeof m !== "object" || typeof m.bid !== "string") return;
    if (m.t === "hello") claim();
    else if (m.t === "following") {
      const was = separate(), fresh = m.id === pid && !beamers.has(m.bid);
      // ältere Beamerfenster ohne vis gelten als zu sehen; solange dieses Fenster nicht zu sehen ist, zählt keins (siehe onVis)
      if (m.id === pid) { beamers.add(m.bid); beamVis.set(m.bid, m.vis !== false && document.visibilityState !== "hidden"); sendShow(); }
      else { beamers.delete(m.bid); beamVis.delete(m.bid); }
      paintBeam(); if ((was || fresh) && !separate()) showNotesHint(); paintNotes(); vCheckTarget(); vPaint();
    }
    else if (m.t === "bye") { const was = separate(); beamers.delete(m.bid); beamVis.delete(m.bid); paintBeam(); if (was && !separate()) showNotesHint(); paintNotes(); vCheckTarget(); vPaint(); }
    else if (m.t === "cmd" && m.id === pid && beamers.has(m.bid)) run(m.cmd);
    else if (m.t === "vstate" && m.id === pid && m.bid === vLead()) {   // Rückmeldung des (ersten) Beamerfensters zum Video (Nachtrag 38)
      const r = cleanVideoReport(m.video);
      if (r && vs && vs.target === "window" && r.n === vs.n && r.id === vs.id) { vRep = { ...r, at: performance.now() }; vAnchor(); vPaint(); }
    }
  };
  const onHide = () => { if (bc) try { bc.postMessage({ t: "end", id: pid, why: "close" }); } catch {} };
  const onShow = (e) => { if (e.persisted && bc) { claimAt = Date.now(); claim(); } };   // aus dem Verlauf zurück: Beamerfenster wieder übernehmen
  // wieder sichtbar (z. B. nach der Bildschirmsperre des iPads): den Stand neu holen – sonst zeigte der Timer hier und im Beamerfenster bis zur
  // nächsten Nachricht die Restzeit von vor der Sperre (performance.now() zählt auf manchen Geräten im Ruhezustand nicht weiter)
  // Notizen (Datenschutzprüfung): verdeckt bzw. im Hintergrund zählt kein Beamerfenster mehr – wieder vorn erst, wenn es meldet, dass es zu sehen ist
  // (sonst stünden die Notizen am iPad beim Wechsel zurück zu diesem Tab kurz auf dem gespiegelten Bildschirm, bevor das Beamerfenster „verdeckt“ meldet)
  const onVis = () => {
    for (const b of beamVis.keys()) beamVis.set(b, false);
    paintNotes(); pPaint(); cPaint(); wPaint();   // auch die Verteilung einer Umfrage (Nachtrag 46) und die Einträge einer Wortwolke (Nachtrag 54) folgen: ohne sichtbares Beamerfenster stehen sie hier nicht
    if (document.visibilityState === "visible") { live.hello(); if (bc && beamers.size) try { bc.postMessage({ t: "who" }); } catch {} }
  };
  // Beamer als erweiterten Bildschirm eingerichtet bzw. wieder gespiegelt (Chrome, Edge): auch der Hinweis zum Beamerfenster in der Leiste folgt –
  // sonst stünde dort weiter „nur ein Bildschirm erkannt“, während schon die Notizen erscheinen
  const onScreen = () => { if (beamers.size || beamOne) { beamOne = oneScreen(); paintBeam(); } paintNotes(); pPaint(); cPaint(); wPaint(); };
  const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  function toggleFs() {
    if (isFs()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else { const f = root.requestFullscreen || root.webkitRequestFullscreen; if (f) Promise.resolve(f.call(root)).catch(() => {}); }
  }
  function run(a) {
    if (a === "next") forward(); else if (a === "prev") step(-1);
    else if (a === "first") goto(first); else if (a === "last") goto(n);
    else if (a === "code") { if (codeBtn) setPeek(!peek); }
    else if (a === "fs") toggleFs(); else if (a === "preview") setNext(!showNext);
    else if (a === "timer") openTimer();
  }
  // Enter/Leertaste auf einem Knopf der Leiste lösen den Knopf aus (Tastatur); nach einem Mausklick verliert der Knopf den Fokus wieder,
  // damit Leertaste und Presenter danach weiter blättern
  const onControl = (t) => !!(t && t.closest && root.contains(t) && t.closest("button, a[href], input, select, textarea"));
  let layer = null;
  // Eingabefeld, in dem Tasten Text sind (Kästchen, Optionen und Knöpfe nicht)
  const typingIn = (t) => {
    const tag = t && typeof t.tagName === "string" ? t.tagName.toUpperCase() : "";
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag !== "INPUT") return false;
    const ty = String(t.getAttribute("type") || "text").toLowerCase();
    return !["checkbox", "radio", "button", "submit", "reset"].includes(ty);
  };
  const onKey = (e) => {
    if (layer && !layer.top) return;   // ein Dialog liegt über der Präsentation: seine Tasten gehören ihm
    if (!pairWrap.hidden) {   // Eingabefeld „Beamer verbinden“: Tasten gehören dem Feld (Pfeile, Rücktaste, Ziffern) – Esc schließt, Tab bleibt darin
      if (e.key === "Escape") { e.preventDefault(); closePair(true); } else if (e.key === "Tab") trapTab(e);
      return;
    }
    if (!tmWrap.hidden) {   // Feld „Timer“: Tasten gehören dem Feld (Ziffern, Enter startet) – Esc schließt, Tab bleibt darin
      if (e.key === "Escape") { e.preventDefault(); closeTimer(true); } else if (e.key === "Tab") trapTab(e, tmWrap);
      return;
    }
    // Notizen per Tastatur lesen: Pfeil hoch/runter rollen dort (Bild- und übrige Tasten blättern weiter, z. B. die eines Presenters)
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && notesBox.contains(e.target)) return;
    // Eingabefelder der Plenums-Argumente (Nachtrag 70): Tasten gehören dem Feld (Buchstaben wie N, P, C, Leertaste, Rücktaste, Pfeile blättern sonst weiter)
    if (typingIn(e.target) && root.contains(e.target)) return;
    const a = presenterKey(e, onControl(e.target)); if (!a) return; if (a === "next" || a === "prev") e.preventDefault(); run(a);
  };
  let idleT = null;
  const wake = () => { root.classList.remove("idle"); clearTimeout(idleT); idleT = setTimeout(() => root.classList.add("idle"), 2500); };
  let tx = null;
  stageCell.addEventListener("click", (e) => { const r = stageCell.getBoundingClientRect(); if (e.clientX - r.left > r.width / 3) forward(); else step(-1); });
  nextPane.addEventListener("click", () => step(1));
  root.addEventListener("touchstart", (e) => { tx = dlgOpen() || e.target.closest(".modal-back") ? null : e.touches[0].clientX; }, { passive: true });   // Wischen in einem Fenster (z. B. Text markieren) blättert nicht
  root.addEventListener("touchend", (e) => { if (tx == null || dlgOpen()) { tx = null; return; } const dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 50) { if (dx < 0) forward(); else step(-1); } tx = null; });
  root.addEventListener("mousemove", wake);
  root.addEventListener("focusin", wake);
  root.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("button"); if (b && e.detail > 0) b.blur(); });
  // nach einem Mausklick in die Notizen behalten sie den Fokus nicht (Leertaste und Presenter blättern weiter); Rollen mit Rad/Finger bleibt
  notesBox.addEventListener("click", (e) => { if (e.detail > 0 && document.activeElement === notesBox) notesBox.blur(); });
  // Tippen bzw. Klicken ins Video (Nachtrag 38): Der Fokus wandert in den Player – Pfeiltasten, Leertaste und Presenter gingen dann an YouTube statt an die
  // Präsentation. Deshalb gleich danach zurück auf die Präsentation (der Klick selbst erreicht den Player trotzdem).
  const onBlur = () => setTimeout(() => {
    if (vLocal && root.isConnected && document.activeElement === vLocal.frame && !dlgOpen()) { try { root.focus({ preventScroll: true }); } catch {} }
  }, 0);
  document.addEventListener("keydown", onKey);
  window.addEventListener("blur", onBlur);
  window.addEventListener("pagehide", onHide);
  window.addEventListener("pageshow", onShow);
  document.addEventListener("visibilitychange", onVis);
  try { if (window.screen && typeof window.screen.addEventListener === "function") window.screen.addEventListener("change", onScreen); } catch {}
  function end(stopForAll) {
    clearInterval(plTick); clearTimeout(plSureT);
    vEnd({ paintNow: false }); clearInterval(vTick); clearTimeout(vSlowT); window.removeEventListener("blur", onBlur);   // ein laufendes Video endet mit der Präsentation (auch am Beamer)
    document.removeEventListener("keydown", onKey); clearTimeout(idleT); clearTimeout(devWaitT); clearTimeout(hintT); tb.stop();
    window.removeEventListener("pagehide", onHide); window.removeEventListener("pageshow", onShow); document.removeEventListener("visibilitychange", onVis);
    try { if (window.screen && typeof window.screen.removeEventListener === "function") window.screen.removeEventListener("change", onScreen); } catch {}
    if (bc) { try { bc.postMessage({ t: "end", id: pid, why: stopForAll ? "stop" : "close" }); } catch {} bc.close(); }
    if (stopForAll) live.send({ t: "stop" });
    setTimeout(() => live.close(), stopForAll ? 400 : 0);
    if (isFs()) (document.exitFullscreen || document.webkitExitFullscreen).call(document).catch(() => {});
    root.remove(); layer.release(false);
    if (stopForAll) toast("Die Live-Präsentation wurde für alle beendet.", "ok");
    if (onEnd) onEnd(stopForAll);   // baut die Seite dahinter evtl. neu (und setzt den Fokus dann selbst)
    if (back && back.isConnected && typeof back.focus === "function" && (!document.activeElement || document.activeElement === document.body)) try { back.focus({ preventScroll: true }); } catch {}
  }
  // Fokus in den Präsentationsmodus (Dialog) – nicht auf dem Knopf dahinter, sonst löste die Leertaste ihn erneut aus; danach zurück
  const back = document.activeElement;
  root.tabIndex = -1;
  document.body.append(root);
  // Ebene über der Seite (Nachtrag 25): Tab und Umschalt+Tab bleiben in der Präsentation, die Seite dahinter ist inert; Esc bleibt beim Browser
  // (Vollbild) und bei den Feldern „Beamer verbinden“ und „Timer“, die Tab selbst in sich halten (onKey läuft vor der Ebene)
  layer = openLayer(root, { opener: back });
  try { root.focus({ preventScroll: true }); } catch {}
  paint(); paintInfo(); wake(); showNotesHint();
  // Vollbild muss direkt aus dem Klick heraus angefordert werden (Aufrufer ruft startPresenter im Klick-Handler auf)
  toggleFs();
  live.connect();
  // resume: läuft diese Präsentation schon, bleibt sie an der laufenden Stelle (neu gestartet beginnt sie mit der Codefolie)
  // tafel (Nachtrag 64): Sicherungsfolien und die Fotos, die diese Seite kennt – das Durable Object nimmt sie nur, solange es zu dieser Präsentation noch nichts hat
  live.send({ t: "start", fileId: file.id, pages: n, slide: cur, resume: true, pollSlides, collectSlides, wippeSlides, ...(withCode ? { code, title, codeSlides: [...holders].map(([k, lines]) => ({ n: k, lines })) } : {}),
    ...(tSlides.length ? { tafel: { slides: tSlides.map((x) => ({ n: x.n, box: x.box })), photos: cleanTafelPhotos([...tPhotos.values()], n) } } : {}) });
  if (bc) claim();   // ein schon offenes Beamerfenster übernimmt diese Präsentation
  return { end };
}

/* Codefolie groß für den Beamer – dieselbe wie in der Präsentation (codeslide.js), mit QR-Code zum Schüler-Link der Sitzung (Nachtrag 50)
   und – klein – dem Sitzungscode */
export function showCode(code, title) {
  const shut = h("button", { class: "btn cs-close", type: "button", onclick: () => close() }, "Schließen");
  const root = h("div", { class: "codeshow", role: "dialog", "aria-modal": "true", "aria-label": "Sitzungscode" }, codeSlideDom({ code, title }), shut);
  // Ebene (Nachtrag 25): der Fokus geht auf „Schließen“ (sonst bliebe er auf dem Knopf dahinter – Enter öffnete die Folie ein zweites Mal),
  // Tab bleibt dort, Esc schließt, danach zurück auf den Auslöser
  let layer = null;
  const close = () => { if (!layer) return; root.remove(); const l = layer; layer = null; l.release(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  document.body.append(root);
  layer = openLayer(root, { onEscape: close });
  try { shut.focus({ preventScroll: true }); } catch {}
  const f = root.requestFullscreen || root.webkitRequestFullscreen; if (f) Promise.resolve(f.call(root)).catch(() => {});
}
export { clear, errToast };
