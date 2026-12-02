// tafelbild.mjs – End-to-End-Prüfung von Nachtrag 64: Foto vom Tafelbild in die Sicherungsfolie. Eigener Test-Kurs PoWi 10H mit einer Sitzung von gestern
// (die Präsentation ist für die Schüler:innen schon frei – Folienfenster und Download), danach gelöscht. Die Präsentation trägt auf der Gerüst-Folie (Folie 2) die
// unsichtbare Zeile „Unterricks-Sicherung: Foto 52 20 44 72“ (Textdarstellungsmodus 3, wie von Claude laut Prompt).
// Geprüft: Hochladen (Kennzeichen „Sicherung“, Feld „Fotos vom Tafelbild“), live der QR-Code unten rechts im Beamerfenster, am Beamergerät und in der Präsentationsansicht
// (Modul für Modul die Adresse der Upload-Seite) – nie bei den Schüler:innen; die Upload-Seite am Handy ohne Anmeldung → Anmeldung → zurück zur Upload-Seite, HEIC
// abgelehnt, Foto verkleinert und hochgeladen → live am Beamer (QR-Code weg), in der Präsentationsansicht und bei der Schülerin; Entfernen am Handy (live weg, QR-Code
// zurück), erneut hochladen; nach der Stunde das Folienfenster mit Foto und „Diese Präsentation herunterladen“ mit dem Foto in der PDF; Sitzungsdatei (Foto als Material
// nur für die Lehrkraft); „Entfernen“ auf der Sitzungsseite. Bildschirmfotos tafel-*.png. Frei erfundene Inhalte.
// ctx = {browser, tctx, tp (Seite der Lehrkraft, angemeldet), BASE, T (Fetch mit Anmeldung), ok, OUT, SHOT, devices, watch, user, password}
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { PDFDocument, PDFName, StandardFonts, rgb, setTextRenderingMode } from "pdf-lib";
import { studentEnter } from "./student.mjs";

export async function tafelDeckPdf() {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.HelveticaBold), reg = await d.embedFont(StandardFonts.Helvetica), bg = rgb(0.97, 0.97, 0.95), ink = rgb(0.1, 0.13, 0.23);
  const slide = (title, lines = []) => {
    const p = d.addPage([960, 540]);
    p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: bg });
    p.drawText(title, { x: 48, y: 470, size: 34, font: f, color: ink });
    lines.forEach(([t, y]) => p.drawText(t, { x: 48, y, size: 24, font: reg, color: ink }));
    return p;
  };
  const inv = (p, t) => { p.pushOperators(setTextRenderingMode(3)); p.drawText(t, { x: 48, y: 8, size: 8, font: reg }); p.pushOperators(setTextRenderingMode(0)); };
  inv(slide("Gewaltenteilung", [["Wer kontrolliert wen?", 300]]), "Unterricks-Phase: 1");
  // Gerüst-Folie: links das leere Gerüst, rechts die freie Fläche (52 20 44 72 in Prozent der Folie)
  const g = slide("Sicherung: Wer kontrolliert wen?", [["Legislative: ...", 360], ["Exekutive: ...", 300], ["Judikative: ...", 240]]);
  g.drawRectangle({ x: 40, y: 120, width: 400, height: 300, borderColor: ink, borderWidth: 1.5 });
  inv(g, "Unterricks-Phase: 2"); g.pushOperators(setTextRenderingMode(3)); g.drawText("Unterricks-Sicherung: Foto 52 20 44 72", { x: 300, y: 8, size: 8, font: reg }); g.pushOperators(setTextRenderingMode(0));
  inv(slide("Ergebnis", [["Gewalten kontrollieren sich gegenseitig.", 300]]), "Unterricks-Phase: 3");
  return Buffer.from(await d.save());
}

export async function tafelbildE2E({ browser, tctx, tp, BASE, T, ok, OUT, SHOT, devices, watch = () => {}, user = "Feindt", password }) {
  const { berlinToday, addDays } = await import("../../public/shared.js");
  const { tafelUrl } = await import("../../public/tafellib.js");
  const { qrMatrix } = await import("../../public/qr.js");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const d0 = addDays(berlinToday(), -1), wd = new Date(d0 + "T12:00:00Z").getUTCDay();
  const u = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "10H", title: "Gewaltenteilung (Tafelbild)", params: { start: d0, end: d0, weekdays: [{ day: wd, minutes: 45, time: "08:00" }] } })).data.unit;
  await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: "Gewaltenteilung (Tafelbild)", lernaufgabe: "Schaubild" }, rows: [{ stundenfrage: "Wer kontrolliert wen?", ablauf: ["Sicherung"], date: d0, time: "08:00", minutes: 45 }] });
  const L = (await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons[0];
  await T("PUT", "/api/teacher/lessons/" + L.id + "/portal", { text: "**1) Einstieg**\n- Leitfrage ~~Wer kontrolliert wen?~~\n\n**2) Sicherung im Plenum**\n- Schaubild an der Tafel\n\n**3) Ergebnis**", force: true });
  ok(!!L && L.date === d0, "Test-Kurs PoWi 10H: eine Sitzung gestern 08:00 Uhr (Präsentation für die Schüler:innen schon frei)");
  const url2 = tafelUrl(L.id, 2);
  // QR-Code im DOM Modul für Modul lesen (Pfad aus Quadraten, Ruhezone 4 Module – qr.js) und mit qrMatrix der erwarteten Adresse vergleichen
  const qrOk = async (page, scope) => {
    const got = await page.evaluate((sel) => { const svg = document.querySelector(sel); if (!svg) return null; const d = svg.querySelector("path").getAttribute("d"); return { size: Number(svg.getAttribute("viewBox").split(" ")[2]), cells: [...d.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => [Number(m[1]) - 4, Number(m[2]) - 4]) }; }, scope + " .so-qr svg.qr");
    if (!got) return false;
    const q = qrMatrix(url2), want = [];
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.dark[y * q.size + x]) want.push([x, y]);
    return got.size === q.size + 8 && JSON.stringify(got.cells.sort()) === JSON.stringify(want.sort());
  };
  // Lage in der Folie (Bruchteile des eingepassten Folienbilds): QR-Code unten rechts, Foto in der freien Fläche
  const geo = (page, imgSel, elSel) => page.evaluate(([is, es]) => {
    const im = document.querySelector(is), el = document.querySelector(es);
    if (!im || !el || !im.naturalWidth) return null;
    const r = im.getBoundingClientRect(), k = Math.min(r.width / im.naturalWidth, r.height / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
    const x0 = r.left + (r.width - w) / 2, y0 = r.top + (r.height - h) / 2, b = el.getBoundingClientRect();
    return { l: (b.left - x0) / w, t: (b.top - y0) / h, r: (b.right - x0) / w, b: (b.bottom - y0) / h, w: b.width / w, h: b.height / h };
  }, [imgSel, elSel]);
  const near = (a, b, e = 0.012) => Math.abs(a - b) <= e;
  try {
    /* ---------- Hochladen: Sicherungsfolie erkannt ---------- */
    await tp.goto(BASE + "/#/lk/s/" + L.id);
    const card = tp.locator("section.card", { hasText: "Präsentation für den Unterricht" });
    await card.waitFor({ timeout: 15000 });
    await card.locator("input[type=file]").first().setInputFiles({ name: "Gewaltenteilung.pdf", mimeType: "application/pdf", buffer: await tafelDeckPdf() });
    await tp.locator(".toast", { hasText: "Präsentation bereit (3 Folien)." }).waitFor({ timeout: 60000 });
    const box = card.locator("details#tafel");
    await box.waitFor({ timeout: 15000 });
    let pres = (await T("GET", "/api/teacher/lessons/" + L.id)).data.files.find((f) => f.area === "presentation");
    ok(JSON.stringify(pres.tafel) === JSON.stringify({ slides: [{ n: 2, box: { x: 52, y: 20, w: 44, h: 72 }, title: "Sicherung: Wer kontrolliert wen?" }], photos: [] }),
      "Hochladen: Folie 2 als Sicherungsfolie erkannt (Fläche 52 20 44 72, Überschrift ohne die unsichtbare Zeile) – " + JSON.stringify(pres.tafel));
    ok(await card.locator('figure.thumb[data-n="2"] .badge.tafel').textContent() === "Sicherung" && await card.locator(".badge.tafel").count() === 1
      && (await card.locator('figure.thumb[data-n="2"]').getAttribute("aria-label")).includes("Sicherungsfolie: live zeigt Unterricks hier einen QR-Code für ein Foto vom Tafelbild")
      && (await box.locator("summary").textContent()) === "Fotos vom Tafelbild (0 von 1 Sicherungsfolie mit Foto)",
      "Sitzungsseite: Kennzeichen „Sicherung“ am Vorschaubild, Feld „Fotos vom Tafelbild (0 von 1 Sicherungsfolie mit Foto)“");

    /* ---------- Schülerin (iPad) und Präsentation mit Beamerfenster ---------- */
    const sctx = await browser.newContext({ ...devices["iPad (gen 7)"] });
    const sp = await sctx.newPage(); watch(sp, "Schülerin (Tafelbild)");
    await studentEnter(sp, BASE, L.code, { subject: "Politik und Wirtschaft", klass: "10H" });
    await sp.locator(".live").waitFor({ timeout: 15000 });
    await tp.getByRole("button", { name: "Ich bin im Unterricht und starte die Präsentation für alle." }).click();
    const pr = tp.locator(".presenter");
    await pr.waitFor();
    const [bw] = await Promise.all([tctx.waitForEvent("page"), pr.getByRole("button", { name: "Beamerfenster öffnen" }).click()]);
    watch(bw, "Beamerfenster (Tafelbild)");
    await bw.setViewportSize({ width: 1280, height: 720 });
    await pr.locator(".beamstate", { hasText: "Beamerfenster verbunden" }).waitFor({ timeout: 10000 });
    await tp.bringToFront();
    await tp.keyboard.press("ArrowRight"); await tp.keyboard.press("ArrowRight");
    await sp.locator(".live .badge", { hasText: "Folie 2 / 3" }).waitFor({ timeout: 10000 });
    await bw.waitForFunction(() => /\/2\?/.test((document.querySelector(".beamer .bm-stage > img") || {}).src || "") && !!document.querySelector(".beamer .slideov:not([hidden]) .so-qr"), null, { timeout: 15000 });
    await bw.waitForFunction(() => { const i = document.querySelector(".beamer .bm-stage > img"); return i && i.complete && i.naturalWidth > 0; });
    let g = await geo(bw, ".beamer .bm-stage > img", ".beamer .so-qr");
    ok(await qrOk(bw, ".beamer") && !!g && g.r <= 1.001 && g.r > 0.95 && g.b <= 1.001 && g.b > 0.93 && g.h > 0.15 && g.l > 0.8,
      "Beamerfenster: QR-Code unten rechts in der Folie (" + JSON.stringify(g) + "), Inhalt Modul für Modul die Upload-Seite " + url2);
    ok((await bw.locator(".beamer .so-qrcap").textContent()) === "Foto vom Tafelbild" && (await bw.locator(".beamer .so-qr svg").getAttribute("aria-label")) === "QR-Code für die Lehrkraft: Foto vom Tafelbild für Folie 2 hochladen",
      "QR-Code beschriftet („Foto vom Tafelbild“), für Screenreader benannt");
    await bw.locator(".beamer.idle").waitFor({ timeout: 6000 }).catch(() => {});   // die Leiste unten blendet sich aus
    await bw.screenshot({ ...SHOT, path: join(OUT, "tafel-beamerfenster-qr.png") });
    ok(await qrOk(tp, ".presenter .stage"), "Präsentationsansicht: derselbe QR-Code über der großen Folie");
    await tp.screenshot({ ...SHOT, path: join(OUT, "tafel-praesentation-qr.png") });
    ok(await sp.locator(".so-qr").count() === 0 && await sp.locator(".live .slideov:not([hidden])").count() === 0, "Schülerin: kein QR-Code (nur für die Lehrkraft)");
    // auf Folie 1 (keine Sicherungsfolie) kein QR-Code
    await tp.keyboard.press("ArrowLeft");
    await bw.waitForFunction(() => /\/1\?/.test((document.querySelector(".beamer .bm-stage > img") || {}).src || ""), null, { timeout: 10000 });
    await sleep(300);
    ok(await bw.locator(".beamer .slideov:not([hidden])").count() === 0 && await pr.locator(".stage .slideov:not([hidden])").count() === 0, "Folie 1: kein QR-Code");
    await tp.keyboard.press("ArrowRight");
    await bw.waitForFunction(() => !!document.querySelector(".beamer .slideov:not([hidden]) .so-qr"), null, { timeout: 10000 });

    /* ---------- Beamergerät (über den Server) ---------- */
    const bctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const bp = await bctx.newPage(); watch(bp, "Beamergerät (Tafelbild)");
    await bp.goto(BASE + "/#/beamer");
    const codeEl = bp.locator(".beamer .bm-code", { hasText: /^\d{3} \d{3}$/ });
    await codeEl.waitFor({ timeout: 15000 });
    const bcode = (await codeEl.textContent()).replace(" ", "");
    await tp.bringToFront();
    await pr.getByRole("button", { name: "Beamer verbinden" }).click();
    await tp.locator("#bmc-in").fill(bcode); await tp.keyboard.press("Enter");
    await pr.getByRole("button", { name: "Beamer verbunden" }).waitFor({ timeout: 15000 });
    await bp.waitForFunction(() => /\/2\?/.test((document.querySelector(".beamer .bm-stage > img") || {}).src || "") && !!document.querySelector(".beamer .slideov:not([hidden]) .so-qr"), null, { timeout: 15000 });
    ok(await qrOk(bp, ".beamer"), "Beamergerät: derselbe QR-Code unten rechts (Adresse mit der Sitzung aus der Kopplung)");

    /* ---------- Upload-Seite am Handy: ohne Anmeldung → Anmeldung → zurück ---------- */
    const hctx = await browser.newContext({ ...devices["iPhone 13"] });
    const hp = await hctx.newPage(); watch(hp, "Handy der Lehrkraft (Tafelbild)");
    await hp.goto(BASE + "/" + url2.slice(url2.indexOf("#")));
    await hp.locator("#tu").waitFor({ timeout: 15000 });
    ok(await hp.evaluate(() => location.hash) === "#/lehrkraft", "ohne Anmeldung: zuerst die Anmeldung der Lehrkraft");
    await hp.fill("#tu", user); await hp.fill("#tp", password);
    await hp.getByRole("button", { name: "Anmelden" }).click();
    await hp.locator("h1", { hasText: "Foto vom Tafelbild" }).waitFor({ timeout: 60000 });
    await hp.locator("#tf-slide").waitFor({ timeout: 15000 });
    ok(await hp.evaluate(() => location.hash) === "#/lk/tafel/" + L.id + "/2" && (await hp.locator("#tf-slide").textContent()) === "Folie 2: Sicherung: Wer kontrolliert wen? · Phase 2 (Sicherung im Plenum)",
      "nach der Anmeldung zurück zur Upload-Seite: „" + (await hp.locator("#tf-slide").textContent()) + "“");
    ok((await hp.locator(".tf-privacy strong").textContent()) === "Fotografieren Sie nur das Tafelbild – ohne Schüler:innen." && await hp.locator("input[type=file][capture=environment]").count() === 1
      && await hp.getByRole("button", { name: "Foto aufnehmen" }).count() === 1 && await hp.getByRole("button", { name: "Bild auswählen" }).count() === 1,
      "Upload-Seite: Hinweis zum Datenschutz, „Foto aufnehmen“ (Kamera) und „Bild auswählen“");
    ok((await hp.locator(".tf-frame .so-area").textContent()) === "Hier erscheint das Foto." && await hp.locator(".tf-frame .so-area").isVisible(), "Vorschau: die freie Fläche gestrichelt („Hier erscheint das Foto.“)");
    const camBox = await hp.getByRole("button", { name: "Foto aufnehmen" }).boundingBox();
    ok(camBox && camBox.height >= 44, "große Knöpfe (≥ 44 px)");
    await hp.screenshot({ ...SHOT, path: join(OUT, "tafel-handy-upload-390.png"), fullPage: true });
    // HEIC (bzw. ein Bild, das der Browser nicht lesen kann): Meldung in Sie-Form, nichts hochgeladen
    await hp.locator("input[type=file][capture=environment]").setInputFiles({ name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: Buffer.from("ftypheic-nicht-lesbar") });
    await hp.locator(".tf-status", { hasText: "Dieses Bild kann Ihr Browser nicht öffnen (z. B. HEIC)." }).waitFor({ timeout: 10000 });
    ok(await hp.locator(".tf-chosen").isHidden(), "HEIC: „Dieses Bild kann Ihr Browser nicht öffnen (z. B. HEIC) …“");
    for (const scheme of ["dark", "light"]) { await hp.emulateMedia({ colorScheme: scheme }); if (scheme === "dark") await hp.screenshot({ ...SHOT, path: join(OUT, "tafel-handy-heic-390-dunkel.png"), fullPage: true }); }
    // ein Tafelfoto (2400 × 1800, PNG) – verkleinert auf 2000 × 1500, JPEG
    const tafelPng = async (label) => Buffer.from(await tp.evaluate((t) => {
      const c = document.createElement("canvas"); c.width = 2400; c.height = 1800; const x = c.getContext("2d");
      x.fillStyle = "#1f4d3a"; x.fillRect(0, 0, 2400, 1800); x.strokeStyle = "#fff"; x.lineWidth = 12; x.strokeRect(150, 420, 2100, 1240);
      x.fillStyle = "#fff"; x.font = "bold 170px sans-serif"; x.fillText(t, 180, 290);
      x.font = "110px sans-serif"; ["Legislative – Bundestag", "Exekutive – Regierung", "Judikative – Gerichte"].forEach((s, i) => x.fillText(s, 260, 700 + i * 320));
      return c.toDataURL("image/png").split(",")[1];
    }, label), "base64");
    await hp.locator("input[type=file][capture=environment]").setInputFiles({ name: "tafel.png", mimeType: "image/png", buffer: await tafelPng("Gewaltenteilung") });
    await hp.locator(".tf-chosen:not([hidden])").waitFor({ timeout: 15000 });
    const meta = await hp.locator(".tf-meta").textContent();
    ok(/^Bereit zum Hochladen: 2000 × 1500 Pixel · \d+ KB \(verkleinert, ohne Aufnahmeort\)\.$/.test(meta) && await hp.evaluate(() => document.activeElement && document.activeElement.classList.contains("tf-up")),
      "verkleinert im Browser: " + meta + " – Fokus auf „Hochladen“");
    await hp.screenshot({ ...SHOT, path: join(OUT, "tafel-handy-vorschau-390.png"), fullPage: true });
    await hp.getByRole("button", { name: "Hochladen" }).click();
    await hp.locator(".tf-status", { hasText: "Das Foto ist auf Folie 2 eingebaut." }).waitFor({ timeout: 20000 });
    ok(true, "hochgeladen: „Das Foto ist auf Folie 2 eingebaut.“");
    await hp.screenshot({ ...SHOT, path: join(OUT, "tafel-handy-eingebaut-390.png"), fullPage: true });

    /* ---------- live: Beamer, Präsentationsansicht, Schülerin ---------- */
    const photoShown = (page, scope) => page.waitForFunction((s) => { const i = document.querySelector(s + " .slideov:not([hidden]) img.so-photo.ok"); return i && i.complete && i.naturalWidth > 0; }, scope, { timeout: 15000 });
    await photoShown(bw, ".beamer");
    g = await geo(bw, ".beamer .bm-stage > img", ".beamer img.so-photo");
    ok(!!g && near(g.l, 0.52) && near(g.w, 0.44) && near(g.t + g.h / 2, 0.56) && near(g.h, 0.5867, 0.015) && await bw.locator(".beamer .so-qr").count() === 0,
      "Beamerfenster: das Foto sofort in der freien Fläche (eingepasst, Seitenverhältnis bleibt – " + JSON.stringify(g) + "), der QR-Code ist weg");
    await bw.locator(".beamer.idle").waitFor({ timeout: 6000 }).catch(() => {});
    await bw.screenshot({ ...SHOT, path: join(OUT, "tafel-beamerfenster-foto.png") });
    await photoShown(bp, ".beamer");
    await bp.screenshot({ ...SHOT, path: join(OUT, "tafel-beamergeraet-foto.png") }).catch(() => {});
    ok(await bp.locator(".beamer .so-qr").count() === 0, "Beamergerät: das Foto, kein QR-Code mehr");
    await photoShown(tp, ".presenter .stage");
    ok(await qrOk(tp, ".presenter .stage"), "Präsentationsansicht: Foto und weiter der QR-Code (neu fotografieren)");
    await tp.screenshot({ ...SHOT, path: join(OUT, "tafel-praesentation-foto.png") });
    await photoShown(sp, ".live");
    g = await geo(sp, ".live > img", ".live img.so-photo");
    ok(!!g && near(g.l, 0.52) && near(g.w, 0.44) && await sp.locator(".so-qr").count() === 0, "Schülerin (iPad): das Foto live auf der Folie, ohne QR-Code (" + JSON.stringify(g) + ")");
    await sp.screenshot({ ...SHOT, path: join(OUT, "tafel-schueler-live-ipad.png") });

    /* ---------- Entfernen am Handy: live weg, der QR-Code am Beamer zurück ---------- */
    await hp.getByRole("button", { name: "Foto entfernen" }).click();
    await hp.locator(".modal", { hasText: "Foto entfernen?" }).getByRole("button", { name: "Entfernen" }).click();
    await hp.locator(".tf-status", { hasText: "Das Foto auf Folie 2 ist entfernt." }).waitFor({ timeout: 15000 });
    await bw.waitForFunction(() => !document.querySelector(".beamer img.so-photo") && !!document.querySelector(".beamer .slideov:not([hidden]) .so-qr"), null, { timeout: 15000 });
    await sp.waitForFunction(() => !document.querySelector(".live img.so-photo"), null, { timeout: 15000 });
    ok(true, "Entfernen am Handy (mit Rückfrage): am Beamer wieder der QR-Code, bei der Schülerin kein Foto mehr");
    // erneut: „Bild auswählen“ (ohne Kamera)
    await hp.locator("input[type=file]:not([capture])").setInputFiles({ name: "tafel2.png", mimeType: "image/png", buffer: await tafelPng("Gewaltenteilung (2)") });
    await hp.locator(".tf-chosen:not([hidden])").waitFor({ timeout: 15000 });
    await hp.getByRole("button", { name: "Hochladen" }).click();
    await hp.locator(".tf-status", { hasText: "Das Foto ist auf Folie 2 eingebaut." }).waitFor({ timeout: 20000 });
    await photoShown(bw, ".beamer"); await photoShown(sp, ".live");
    ok(true, "„Bild auswählen“: wieder eingebaut, live am Beamer und bei der Schülerin");
    await hctx.close(); await bctx.close();
    await tp.bringToFront();
    await pr.getByRole("button", { name: "Präsentation für alle beenden" }).click();
    await pr.waitFor({ state: "detached", timeout: 10000 });

    /* ---------- nach der Stunde: Folienfenster und Download der Schülerin ---------- */
    await sp.reload();
    const sv = sp.locator("section.slideview");
    await sv.waitFor({ timeout: 15000 });
    await sv.getByRole("button", { name: "Nächste Folie" }).click();
    await sv.locator(".sv-count", { hasText: "Folie 2 von 3" }).waitFor({ timeout: 10000 });
    await photoShown(sp, "section.slideview .sv-frame");
    g = await geo(sp, "section.slideview .sv-frame > img", "section.slideview img.so-photo");
    ok(!!g && near(g.l, 0.52) && near(g.w, 0.44), "Folienfenster nach der Stunde: Folie 2 mit dem Foto (" + JSON.stringify(g) + ")");
    await sp.screenshot({ ...SHOT, path: join(OUT, "tafel-schueler-folienfenster-ipad.png") });
    const [dl] = await Promise.all([sp.waitForEvent("download", { timeout: 30000 }), sv.getByRole("button", { name: "Diese Präsentation herunterladen" }).click()]);
    const pdfBytes = readFileSync(await dl.path());
    const doc = await PDFDocument.load(pdfBytes);
    const imgs = (k) => { const x = doc.getPage(k).node.Resources().lookup(PDFName.of("XObject")); return x ? x.keys().length : 0; };
    ok(dl.suggestedFilename() === "Gewaltenteilung.pdf" && doc.getPageCount() === 3 && imgs(1) === 1 && imgs(0) === 0 && imgs(2) === 0,
      "„Diese Präsentation herunterladen“: " + dl.suggestedFilename() + " – das Foto steht auf Folie 2 (als Bild in der PDF), die übrigen Folien unverändert");

    /* ---------- Sitzungsdatei: das Foto als Material nur für die Lehrkraft (nie in die Folie einer anderen Lerngruppe) ---------- */
    const sf = await tp.evaluate(async (id) => {
      const v = "/v/" + document.querySelector('meta[name="unterricks-build"]').content + "/";
      const IO = await import(v + "sessionio.js"), TT = await import(v + "teacher.js");
      const z = await IO.buildSessionZip(await TT.tapi("GET", "/api/teacher/lessons/" + id), { fb: null });
      const { data } = await IO.readSessionZip(z.bytes);
      return { files: data.files.map((f) => ({ area: f.area, name: f.name, mime: f.mime, tafel: f.tafel })), notes: z.notes };
    }, L.id);
    ok(sf.files.some((f) => f.area === "teacher" && f.name === "Foto vom Tafelbild – Folie 2 – Gewaltenteilung.jpg" && f.mime === "image/jpeg") && sf.files.every((f) => f.tafel === undefined)
      && sf.notes.some((t) => t.includes("Die Fotos vom Tafelbild zu „Gewaltenteilung.pdf“ liegen in der Datei bei „Material nur für die Lehrkraft“")),
      "Sitzung als Datei: das Foto liegt als Material nur für die Lehrkraft in der Datei (mit Hinweis)");

    /* ---------- Sitzungsseite: Feld „Fotos vom Tafelbild“, Entfernen ---------- */
    // die Sitzungsseite lag während der Stunde hinter der Präsentation: das Feld holt den Stand vom Server (die Fotos kamen vom Handy)
    await box.waitFor({ timeout: 15000 });
    await box.locator("summary", { hasText: "(1 von 1 Sicherungsfolie mit Foto)" }).waitFor({ timeout: 10000 }).catch(() => {});
    const sum1 = await box.locator("summary").textContent();
    ok(sum1 === "Fotos vom Tafelbild (1 von 1 Sicherungsfolie mit Foto)", "Sitzungsseite: „" + sum1 + "“");
    await box.locator("summary").click();
    await box.locator(".tf-thumb img").waitFor({ timeout: 10000 });
    const link = box.locator("a.tf-link"), rowMeta = await box.locator(".tafelrow .meta").textContent();
    ok((await link.getAttribute("href")) === "#/lk/tafel/" + L.id + "/2" && (await link.getAttribute("target")) === "_blank" && (await link.textContent()).startsWith("Neu aufnehmen")
      && /^Hochgeladen um \d\d:\d\d Uhr · 2000 × 1500 Pixel · \d+ KB$/.test(rowMeta),
      "Zeile: Miniatur, Zeitpunkt und Größe („" + rowMeta + "“), „Neu aufnehmen“ (Upload-Seite, neuer Tab), „Entfernen“");
    for (const [w, scheme] of [[1440, "light"], [390, "light"], [1440, "dark"]]) {
      await tp.setViewportSize({ width: w, height: w <= 420 ? 844 : 950 }); await tp.emulateMedia({ colorScheme: scheme });
      await box.scrollIntoViewIfNeeded();
      await tp.screenshot({ ...SHOT, path: join(OUT, "tafel-sitzung-" + w + "-" + scheme + ".png") });
    }
    await tp.setViewportSize({ width: 1440, height: 950 }); await tp.emulateMedia({ colorScheme: null });
    await box.getByRole("button", { name: "Foto auf Folie 2 entfernen" }).click();
    await tp.locator(".modal", { hasText: "Foto entfernen?" }).getByRole("button", { name: "Entfernen" }).click();
    await box.locator("summary", { hasText: "(0 von 1 Sicherungsfolie mit Foto)" }).waitFor({ timeout: 10000 });
    pres = (await T("GET", "/api/teacher/lessons/" + L.id)).data.files.find((f) => f.area === "presentation");
    ok(pres.tafel.photos.length === 0 && await tp.evaluate(() => document.activeElement && document.activeElement.classList.contains("tf-link")),
      "„Entfernen“ (mit Rückfrage): Foto weg, Fokus auf „Foto aufnehmen“ derselben Folie");
    await sctx.close();
  } finally {
    await T("DELETE", "/api/teacher/lessons/" + L.id);
    await T("DELETE", "/api/teacher/units/" + u.id);
  }
}
