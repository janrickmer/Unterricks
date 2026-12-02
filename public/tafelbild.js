// tafelbild.js – Foto vom Tafelbild in die Sicherungsfolie (Nachtrag 64, Wunsch der Lehrkraft vom 02.12.2026), Teil der Lehrkraft:
//   • Upload-Seite #/lk/tafel/<Sitzung>/<Folie> – Ziel des QR-Codes unten rechts auf jeder Sicherungsfolie (Beamerfenster, Beamergerät, Präsentationsansicht); nur mit
//     Anmeldung (teacher.js: ohne Anmeldung erst die Anmeldung, danach zurück hierher). „Foto aufnehmen“ (Kamera) oder „Bild auswählen“, Vorschau, „Hochladen“ mit
//     Fortschritt; das Bild wird vorher im Browser verkleinert (EXIF-Drehung, weiß hinterlegt, JPEG, längste Seite ≤ 2000 px, ≤ 1,5 MB).
//   • „Fotos vom Tafelbild“ in der Präsentationskarte der Sitzung (nur mit Sicherungsfolien): je Folie Miniatur, „Entfernen“ (mit Rückfrage), „Neu aufnehmen“ (Upload-Seite).
// Datenschutz: Fotos von Tafelbildern können Personen zeigen – der Hinweis steht auf der Upload-Seite; nichts geht an eine KI.
import { h, clear, apiUrl, upload, toast, errToast, busy, confirmDialog, stateLine, pageHead, icon, fmtClock } from "./ui.js";
import { render, onLeave } from "./app.js";
import { T, tapi, teacherBar } from "./teacher.js";
import { subjectName, classShort, fmtDay } from "./shared.js";
import { TAFEL_TEXT, TAFEL_LIMITS, tafelHash, tafelAt, photoMeta } from "./tafellib.js";
import { slideOverlay, photoSrc } from "./tafelview.js";

/* ---------- Foto verkleinern (im Browser) ---------- */
async function decodeImage(blob) {
  if (typeof createImageBitmap === "function") { try { return await createImageBitmap(blob, { imageOrientation: "from-image" }); } catch { /* <img> versuchen */ } }
  const url = URL.createObjectURL(blob), img = new Image();
  try { img.src = url; await img.decode(); img._url = url; return img; } catch (e) { URL.revokeObjectURL(url); throw e; }
}
// erste Stufe, die ins Ziel passt, gewinnt (Tafelbilder sind meist kontrastreich – 2000 px mit 0,85 reichen fast immer)
export const PHOTO_STEPS = [[2000, 0.85], [2000, 0.75], [1600, 0.75], [1280, 0.7], [1024, 0.65], [800, 0.6]];
/* Datei (Kamera, Fotos, Dateien) → {blob (JPEG), w, h, bytes}; wirft mit einer Meldung in Sie-Form */
export async function preparePhoto(file, { steps = PHOTO_STEPS, target = TAFEL_LIMITS.target } = {}) {
  if (!file || typeof file.size !== "number") throw new Error(TAFEL_TEXT.notImage);
  if (file.size > TAFEL_LIMITS.inputMax) throw new Error(TAFEL_TEXT.tooBig);
  if (file.type && !/^image\//i.test(file.type)) throw new Error(TAFEL_TEXT.notImage);
  let src;
  try { src = await decodeImage(file); } catch { throw new Error(TAFEL_TEXT.heic); }
  try {
    const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
    if (!(sw > 0 && sh > 0)) throw new Error(TAFEL_TEXT.heic);
    for (const [side, q] of steps) {
      const k = Math.min(1, side / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * k)), hh = Math.max(1, Math.round(sh * k));
      const cv = document.createElement("canvas");
      cv.width = w; cv.height = hh;
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, hh);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(src, 0, 0, w, hh);
      const out = await new Promise((res) => cv.toBlob(res, "image/jpeg", q));
      if (out && out.size <= target) return { blob: out, w, h: hh, bytes: out.size };
    }
    throw new Error(TAFEL_TEXT.noShrink);
  } finally {
    if (src && src.close) { try { src.close(); } catch { /* egal */ } }
    if (src && src._url) URL.revokeObjectURL(src._url);
  }
}

/* „um 10:42 Uhr“ (heute) bzw. „am 01.12.2026 um 10:42 Uhr“ */
export const uploadedWhen = (ms, now = Date.now()) => {
  const d = new Date(ms), same = d.toDateString() === new Date(now).toDateString();
  return (same ? "" : "am " + d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) + " ") + "um " + fmtClock(ms) + " Uhr";
};
/* ---------- Upload-Seite (Handy der Lehrkraft) ---------- */
const lessonLine = (l) => [subjectName(l.subject), classShort(l.klass), l.title || l.topic || "", l.date ? fmtDay(l.date) : ""].filter(Boolean).join(" · ");
export const slideLine = (s) => "Folie " + s.n + (s.title ? ": " + s.title : "") + (s.phase ? " · Phase " + s.phase.n + (s.phase.title ? " (" + s.phase.title + ")" : "") : "");
export async function tafelPage(lessonId, nRaw) {
  const n = Number(nRaw);
  const st = h("p", { class: "small", role: "status" });
  const main = h("main", { class: "narrow tafelpage" }, pageHead({ fach: null, title: TAFEL_TEXT.title }), st);
  render(teacherBar(null), main);
  stateLine(st, "Lade Folie " + n + " …");
  let info;
  try { info = await tapi("GET", "/api/teacher/lessons/" + lessonId + "/tafel/" + n); }
  catch (e) {
    if (!main.isConnected) return;
    stateLine(st, e.message, "err");
    main.append(h("p", null, h("a", { href: "#/lk/s/" + lessonId }, "Zur Sitzung")));
    return;
  }
  if (!main.isConnected) return;
  clear(st);
  const L = info.lesson, S = info.slide, fileId = info.file.id;
  let photo = info.photo, chosen = null, chosenUrl = "", alive = true;
  onLeave(() => { alive = false; if (chosenUrl) URL.revokeObjectURL(chosenUrl); });
  // Vorschau: die Folie, wie sie gerade aussieht (mit dem bisherigen Foto)
  const ov = slideOverlay();
  const slideImg = h("img", { alt: "Folie " + S.n + " der Präsentation", draggable: "false", onload: (e) => ov.aspect(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight) });
  if (S.w && S.h) ov.aspect(S.w, S.h);
  slideImg.src = photoSrcSlide(S.url);
  const frame = h("div", { class: "tf-frame" }, slideImg, ov.el);
  const paintPrev = () => ov.set({ n: S.n, photo: photo ? { ...photo, box: S.box } : null, area: S.box });
  paintPrev();
  const status = h("p", { class: "tf-status", role: "status", "aria-live": "polite" });
  const bar = h("i"), prog = h("div", { class: "progress", hidden: true }, bar);
  const camIn = h("input", { type: "file", accept: "image/*", capture: "environment", hidden: true, "aria-hidden": "true", tabindex: "-1" });
  const pickIn = h("input", { type: "file", accept: "image/*", hidden: true, "aria-hidden": "true", tabindex: "-1" });
  const camBtn = h("button", { class: "btn primary big tf-cam", type: "button", onclick: () => { camIn.value = ""; camIn.click(); } }, icon("camera"), TAFEL_TEXT.camera);
  const pickBtn = h("button", { class: "btn big tf-pick", type: "button", onclick: () => { pickIn.value = ""; pickIn.click(); } }, icon("image"), TAFEL_TEXT.pick);
  const chosenImg = h("img", { class: "tf-chosen-img", alt: "Ausgewähltes Foto" });
  const chosenMeta = h("p", { class: "small muted tf-meta" });
  const upBtn = h("button", { class: "btn primary big tf-up", type: "button", onclick: () => doUpload() }, icon("upload"), TAFEL_TEXT.upload);
  const dropBtn = h("button", { class: "btn tf-discard", type: "button", onclick: () => { setChosen(null); stateLine(status, ""); camBtn.focus(); } }, TAFEL_TEXT.discard);
  const chosenBox = h("div", { class: "tf-chosen", hidden: true }, chosenImg, chosenMeta, h("div", { class: "row tf-row" }, upBtn, dropBtn));
  const haveLine = h("p", { class: "small tf-have" });
  const rmBtn = h("button", { class: "btn small ghost danger tf-remove", type: "button", onclick: (e) => removePhoto(e.currentTarget) }, icon("trash"), TAFEL_TEXT.remove);
  const haveBox = h("div", { class: "tf-havebox" }, haveLine, rmBtn);
  const paintHave = () => {
    haveBox.hidden = !photo;
    haveLine.textContent = photo ? "Auf Folie " + S.n + " ist schon ein Foto (hochgeladen " + uploadedWhen(photo.at) + "). " + TAFEL_TEXT.replace : "";
    camBtn.lastChild.textContent = photo ? "Neues Foto aufnehmen" : TAFEL_TEXT.camera;
  };
  paintHave();
  function setChosen(c) {
    if (chosenUrl) { URL.revokeObjectURL(chosenUrl); chosenUrl = ""; }
    chosen = c;
    chosenBox.hidden = !c;
    if (c) { chosenUrl = URL.createObjectURL(c.blob); chosenImg.src = chosenUrl; chosenMeta.textContent = "Bereit zum Hochladen: " + photoMeta(c.w, c.h, c.bytes) + " (verkleinert, ohne Aufnahmeort)."; }
    else chosenImg.removeAttribute("src");
  }
  async function take(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    setChosen(null);
    stateLine(status, "Das Foto wird verkleinert …");
    try {
      const c = await preparePhoto(file);
      if (!alive) return;
      setChosen(c); stateLine(status, "Prüfen Sie das Foto und tippen Sie auf „" + TAFEL_TEXT.upload + "“.");
      upBtn.focus();
    } catch (e) { if (alive) { stateLine(status, e.message, "err"); camBtn.focus(); } }
  }
  camIn.addEventListener("change", () => take(camIn));
  pickIn.addEventListener("change", () => take(pickIn));
  async function doUpload() {
    if (!chosen || upBtn.disabled) return;
    const c = chosen;
    await busy(upBtn, async () => {
      prog.hidden = false; bar.style.width = "0%";
      stateLine(status, "Wird hochgeladen …");
      try {
        const r = await upload("/api/teacher/files/" + fileId + "/tafel/" + S.n, c.blob, T.token, (p) => { bar.style.width = Math.round(p * 100) + "%"; stateLine(status, "Wird hochgeladen … " + Math.round(p * 100) + " %"); }, "image/jpeg");
        if (!alive) return;
        photo = r.photo; setChosen(null); paintPrev(); paintHave();
        stateLine(status, TAFEL_TEXT.done(S.n), "ok");
      } catch (e) {
        if (!alive) return;
        stateLine(status, e.status === 0 ? "Keine Verbindung zum Server – bitte prüfen Sie das WLAN und tippen Sie noch einmal auf „" + TAFEL_TEXT.upload + "“." : e.message, "err");
      } finally { prog.hidden = true; }
    }, "Wird hochgeladen …");
    if (alive && (!document.activeElement || document.activeElement === document.body)) (chosen ? upBtn : camBtn).focus();
  }
  async function removePhoto(btn) {
    if (!photo || !(await confirmDialog("Foto entfernen?", "Das Foto vom Tafelbild auf Folie " + S.n + " entfernen? Es verschwindet sofort am Beamer, bei den Schüler:innen und aus der PDF zum Herunterladen.", "Entfernen", true))) return;
    await busy(btn, async () => {
      try { await tapi("DELETE", "/api/teacher/files/" + fileId + "/tafel/" + S.n); photo = null; paintPrev(); paintHave(); stateLine(status, TAFEL_TEXT.removed(S.n), "ok"); }
      catch (e) { stateLine(status, e.message, "err"); }
    }, "Entferne …");
    if (alive && (!document.activeElement || document.activeElement === document.body)) camBtn.focus();
  }
  main.append(h("section", { class: "card tf-card", "aria-labelledby": "tf-slide" },
    h("p", { class: "tf-lesson small muted", text: lessonLine(L) }),
    h("h2", { id: "tf-slide", class: "tf-slide", text: slideLine(S) }),
    h("figure", { class: "tf-prev" }, frame, h("figcaption", { class: "small muted", text: "So sieht Folie " + S.n + " gerade aus." + (S.std ? " (Die Fläche für das Foto ist die rechte Hälfte unter der Überschrift.)" : "") })),
    h("div", { class: "notice tf-privacy" }, h("p", null, h("strong", { text: TAFEL_TEXT.privacy })), h("p", { class: "small", text: TAFEL_TEXT.privacy2 })),
    h("div", { class: "tf-acts" }, camBtn, pickBtn), camIn, pickIn,
    chosenBox, prog, status, haveBox,
    h("p", { class: "small" }, h("a", { href: "#/lk/s/" + lessonId }, "Zur Sitzung"))));
}
// das Folienbild der Vorschau: nur ein signierter Link des Servers
const photoSrcSlide = (url) => (typeof url === "string" && /^\/api\/slide\/[a-f0-9]{16}\/\d{1,3}\?/.test(url) ? apiUrl(url) : "");

/* ---------- „Fotos vom Tafelbild“ in der Präsentationskarte der Sitzung ----------
   p = Präsentation (fileOut mit tafel), request = tapi; nur mit Sicherungsfolien (sonst null). Rückgabe: details-Element mit sync(p) – ein anderes Gerät hat ein Foto
   hochgeladen bzw. entfernt (doRefresh in session.js) */
export function tafelPanel({ p, lessonId, request = tapi, onChange = () => {} }) {
  const has = (x) => !!(x && x.tafel && x.tafel.slides && x.tafel.slides.length);
  if (!has(p)) return null;
  let pres = p, urls = new Map(), loaded = false, seq = 0, painted = "";
  const sum = h("summary");
  const list = h("ul", { class: "tafellist" });
  const msg = h("p", { class: "small", role: "status" });
  const box = h("details", { class: "box tafelbox", id: "tafel" }, sum,
    h("p", { class: "hint", text: "Auf diesen Sicherungsfolien zeigt Unterricks im Unterricht unten rechts einen QR-Code nur für Sie – im Beamerfenster, am Beamergerät und in der " +
      "Präsentationsansicht. Scannen Sie ihn mit dem Handy, fotografieren Sie das Tafelbild (ohne Schüler:innen), und Unterricks setzt das Foto in die freie Fläche der Folie: " +
      "sofort am Beamer und bei den Schüler:innen, später auch in der PDF, die sie herunterladen. Am Beamer verschwindet der QR-Code, sobald ein Foto da ist." }), list, msg);
  const photoOfN = (k) => tafelAt(pres.tafel.photos, k);
  const paintSum = () => {
    const t = pres.tafel, k = t.slides.filter((s) => photoOfN(s.n)).length;
    sum.textContent = TAFEL_TEXT.panel + " (" + k + " von " + t.slides.length + (t.slides.length === 1 ? " Sicherungsfolie" : " Sicherungsfolien") + " mit Foto)";
  };
  function paint() {
    const a = document.activeElement, key = a && list.contains(a) ? a.dataset.key : null;
    clear(list).append(...pres.tafel.slides.map((s) => {
      const ph = photoOfN(s.n), u = ph ? urls.get(s.n) : null;
      const link = h("a", { class: "btn small tf-link", href: tafelHash(lessonId, s.n), target: "_blank", rel: "noopener", dataset: { key: "l" + s.n } },
        icon("camera"), ph ? TAFEL_TEXT.retake : TAFEL_TEXT.take, h("span", { class: "sr-only", text: " – Folie " + s.n + " (öffnet in neuem Tab)" }));
      const rm = ph ? h("button", { class: "btn small ghost danger tf-rm", type: "button", dataset: { key: "r" + s.n }, "aria-label": "Foto auf Folie " + s.n + " entfernen", onclick: (e) => remove(s.n, e.currentTarget) }, icon("trash"), "Entfernen") : null;
      const thumb = ph ? h("span", { class: "tf-thumb" }, u ? h("img", { src: photoSrc(u), alt: TAFEL_TEXT.photoAlt(s.n), loading: "lazy" }) : null) : h("span", { class: "tf-thumb empty", "aria-hidden": "true" });
      return h("li", { class: "tafelrow", dataset: { n: String(s.n) } }, thumb,
        h("div", { class: "main" }, h("div", { class: "name", text: "Folie " + s.n + (s.title ? ": " + s.title : "") }),
          h("div", { class: "meta", text: ph ? "Hochgeladen " + uploadedWhen(ph.at) + " · " + photoMeta(ph.w, ph.h, ph.size) : "Noch kein Foto." })),
        h("div", { class: "acts" }, link, rm));
    }));
    paintSum();
    painted = JSON.stringify(pres.tafel);
    if (key) { const el = list.querySelector('[data-key="' + key + '"]'); if (el) el.focus(); }
  }
  async function loadUrls() {
    const my = ++seq;
    try {
      const r = await request("GET", "/api/teacher/files/" + pres.id + "/tafel");
      if (my !== seq) return;
      urls = new Map((r.photos || []).map((x) => [x.n, x.url]));
      const before = JSON.stringify(pres.tafel.photos);
      pres.tafel = { slides: r.slides || pres.tafel.slides, photos: (r.photos || []).map(({ url, ...x }) => x) };
      loaded = true; paint();
      if (JSON.stringify(pres.tafel.photos) !== before) onChange(pres);
    } catch (e) { if (my === seq) stateLine(msg, e.message, "err"); }
  }
  async function remove(n, btn) {
    if (!(await confirmDialog("Foto entfernen?", "Das Foto vom Tafelbild auf Folie " + n + " entfernen? Es verschwindet sofort am Beamer, bei den Schüler:innen und aus der PDF zum Herunterladen.", "Entfernen", true))) return;
    await busy(btn, async () => {
      try {
        const r = await request("DELETE", "/api/teacher/files/" + pres.id + "/tafel/" + n);
        urls = new Map((r.photos || []).map((x) => [x.n, x.url]));
        pres.tafel = { slides: r.slides || pres.tafel.slides, photos: (r.photos || []).map(({ url, ...x }) => x) };
        stateLine(msg, TAFEL_TEXT.removed(n), "ok"); toast(TAFEL_TEXT.removed(n), "ok");
        paint(); onChange(pres);
        const l = list.querySelector('[data-key="l' + n + '"]'); if (l) l.focus();
      } catch (e) { errToast(e); }
    }, "Entferne …");
  }
  paint();
  // gleich den Stand vom Server holen (samt Links der Miniaturen): Fotos kommen meist vom Handy, während diese Seite hinter der Präsentation offen ist
  loadUrls();
  box.addEventListener("toggle", () => { if (box.open && !loaded) loadUrls(); });
  // painted = Stand, den die Liste zeigt (pres kann dasselbe, inzwischen aktualisierte Objekt der Sitzungsseite sein)
  box.sync = (np) => {
    if (!has(np)) return;
    pres = np;
    if (JSON.stringify(pres.tafel) === painted) return;
    loaded = false;
    if (box.open) loadUrls(); else paint();
  };
  return box;
}
