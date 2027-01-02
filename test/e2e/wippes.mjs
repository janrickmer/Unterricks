// wippes.mjs – End-to-End-Prüfung von Nachtrag 70: Argumentationswippe und Plenums-Argumente in der Live-Präsentation. Die Lehrkraft lädt eine Präsentation hoch,
// deren Folie 2 eine Argumentationswippe startet, Folie 3 die Plenums-Argumente sammelt und Folie 4 eine zweite Wippe ohne folgende Plenums-Folie trägt (unsichtbare
// Zeilen „Unterricks-Argumentationswippe: … | …“ bzw. „Unterricks-Plenums-Argumente: …“). Die Meldung nach dem Hochladen und das Feld auf der Sitzungsseite warnen vor der
// fehlenden Plenums-Folie; „Wippe- oder Plenums-Folie hinzufügen“ schlägt sie auf Folie 5 vor, gespeichert ist die Warnung weg. Dann präsentiert die Lehrkraft an einem
// zweiten Gerät mit Beamerfenster; zwei Schülergeräte (iPad, Handy): Auf Folie 2 erscheint das Fenster „Argumentationswippe“ (aufgeklappt, Frage, Folie, Aufgabe), das
// iPad baut seine Wippe (Gewicht Pflicht, Bausteine ±3 dreimal so hoch wie ±1, Neigung in drei Zuständen, das Feld bleibt drei Zeilen hoch), ändert einen Baustein und
// lädt die Wippe als Bild herunter – nichts davon geht an den Server. Auf Folie 3 trägt die Lehrkraft Argumente ein (Tasten im Feld blättern nicht), die Geräte lesen mit,
// „Eintragen abschließen“ öffnet das Bewerten (nur Gewichte der passenden Seite), „Gruppenergebnis sichtbar machen“ zeigt am Beamer und auf den Geräten das Ergebnis
// (stärkstes Argument am größten, Pro grün, Contra rot, darunter die Punkte) – eine spätere Bewertung ändert es sofort. Mit der nächsten Folie verschwindet das Plenum bei
// den Schüler:innen, die Wippe bleibt (auch nach dem Neuladen). Eigener Kurs PoWi 8F mit einer Sitzung weit in der Zukunft (danach gelöscht). Bildschirmfotos in OUT
// („wippe-*.png“). Frei erfundene Inhalte.
// ctx = {browser, tp (Seite der Lehrkraft, angemeldet), BASE, T (Fetch mit Anmeldung), ok, OUT, SHOT, horizontalIssues, devices, watch}
import { join } from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { studentEnter } from "./student.mjs";

const Q = "Ist das Bundesverfassungsgericht zu mächtig?", Q2 = "Sollte das Wahlalter bei Bundestagswahlen auf 16 sinken?";
const TASK = "Sammle Argumente zur Beurteilungsfrage, gewichte jedes und lies an deiner Wippe ab, welche Seite überwiegt.";
const A1 = "Es schützt die Grundrechte gegen eine Mehrheit im Parlament", A2 = "Die Richterinnen und Richter sind nicht direkt vom Volk gewählt", A3 = "Verfahren dauern lange";

async function wippeDeck(marks) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.HelveticaBold), reg = await d.embedFont(StandardFonts.Helvetica), bg = rgb(0.12, 0.2, 0.35), white = rgb(1, 1, 1);
  const pages = [["Das Bundesverfassungsgericht"], [Q, "Erstelle in Unterricks deine Argumentationswippe."], ["Plenums-Argumente", Q], [Q2, "Erstelle deine Wippe."], ["Fazit"]];
  pages.forEach((lines, i) => {
    const p = d.addPage([960, 540]);
    p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: bg });
    lines.forEach((t, k) => p.drawText(t, { x: 60, y: 440 - k * 62, size: k === 0 ? 28 : 22, font: k === 0 ? f : reg, color: white }));
    if (marks[i]) p.drawText(marks[i], { x: 20, y: 8, size: 2, font: reg, color: bg });
    p.drawText("Unterricks-Phase: " + (i + 1), { x: 20, y: 3, size: 2, font: reg, color: bg });
  });
  return Buffer.from(await d.save());
}

export async function wippesE2E({ browser, tp, BASE, T, ok, OUT, SHOT, horizontalIssues, devices, watch = () => {} }) {
  const { berlinToday, addDays } = await import("../../public/shared.js");
  const W = await import("../../public/wippe.js");
  const { WIPPES_TITLE, WIPPES_HINT, noPlenumText, wippeUploadNote } = await import("../../public/wippepanel.js");
  const WT = W.WIPPE_TEXT, PT = W.PLENUM_TEXT, PLT = W.PLENUM_TEACHER;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let d0 = addDays(berlinToday(), 59);
  while ([0, 6].includes(new Date(d0 + "T12:00:00Z").getUTCDay())) d0 = addDays(d0, 1);
  const wd = new Date(d0 + "T12:00:00Z").getUTCDay();
  const u = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "8F", title: "Das Bundesverfassungsgericht (Wippe)", params: { start: d0, end: d0, weekdays: [{ day: wd, minutes: 45, time: "10:00" }] } })).data.unit;
  let A = null, c1 = null, c2 = null, pc = null, bw = null;
  try {
    await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: "Das Bundesverfassungsgericht (Wippe)", lernaufgabe: "Urteil" }, rows: [{ stundenfrage: "Ist das Bundesverfassungsgericht zu mächtig?", ablauf: ["Wippe", "Plenum"], date: d0, time: "10:00", minutes: 45 }] });
    const ls = (await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons;
    A = ls.find((l) => l.date === d0) || ls[0];
    ok(!!A, "Kurs PoWi 8F: eine Sitzung (" + d0 + ", 10:00, 45 Minuten)");

    /* ---- Präsentation hochladen: drei unsichtbare Zeilen erkannt; die Meldung warnt: nach der Wippe auf Folie 4 folgt keine Plenums-Folie ---- */
    await tp.goto(BASE + "/#/lk/s/" + A.id);
    const presCard = tp.locator("section.card", { hasText: "Präsentation für den Unterricht" });
    await presCard.waitFor({ timeout: 15000 });
    await tp.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
    const marks = [null, W.wippeMarkLine({ kind: "wippe", q: Q, task: TASK }), W.wippeMarkLine({ kind: "plenum", q: Q }), W.wippeMarkLine({ kind: "wippe", q: Q2 }), null];
    await presCard.locator("input[type=file]").first().setInputFiles({ name: "BVerfG.pdf", mimeType: "application/pdf", buffer: await wippeDeck(marks) });
    const toast = tp.locator(".toast", { hasText: "Präsentation bereit (5 Folien)." });
    await toast.waitFor({ timeout: 60000 });
    const note = wippeUploadNote([{ n: 2, kind: "wippe" }, { n: 3, kind: "plenum" }, { n: 4, kind: "wippe" }]);
    ok(note.bad && note.text === " Auf den Folien 2 und 4 startet Unterricks im Unterricht die Argumentationswippe, auf Folie 3 tragen Sie die Plenums-Argumente ein (siehe „" + WIPPES_TITLE + "“). " + noPlenumText([4])
      && (await toast.textContent()).includes(note.text) && (await toast.getAttribute("class")).includes("err"),
      "Hochladen: „Auf den Folien 2 und 4 startet Unterricks im Unterricht die Argumentationswippe, auf Folie 3 tragen Sie die Plenums-Argumente ein …“ – dazu rot: „" + noPlenumText([4]) + "“");
    let pf = (await T("GET", "/api/teacher/lessons/" + A.id)).data.files.find((f) => f.area === "presentation");
    ok(JSON.stringify(pf.wippes) === JSON.stringify({ pdf: [{ n: 2, kind: "wippe", q: Q, task: TASK }, { n: 3, kind: "plenum", q: Q }, { n: 4, kind: "wippe", q: Q2, task: "" }], hand: null }),
      "unsichtbare Zeilen erkannt: Folie 2 Wippe (Frage und Aufgabe wörtlich), Folie 3 Plenum, Folie 4 Wippe (ohne Aufgabe)" + (pf.wippes ? "" : " (fehlt: " + JSON.stringify(pf).slice(0, 200) + ")"));

    /* ---- Sitzungsseite: Plaketten, Feld mit Warnung; die vorgeschlagene Plenums-Folie 5 speichern ---- */
    await tp.reload();
    const box = tp.locator("details#wippes");
    await box.waitFor({ timeout: 15000 });
    const badge = (n) => tp.locator('figure.thumb[data-n="' + n + '"] .badge.wippe').textContent();
    ok((await box.locator("summary").textContent()) === WIPPES_TITLE + " – aus der PDF: Argumentationswippe auf Folie 2, Plenums-Argumente auf Folie 3, Argumentationswippe auf Folie 4"
      && (await badge(2)) === "Wippe" && (await badge(3)) === "Plenum" && (await badge(4)) === "Wippe" && await tp.locator(".thumb .badge.wippe").count() === 3
      && ((await tp.locator('figure.thumb[data-n="3"]').getAttribute("aria-label")) || "").includes(" – Plenums-Folie: live tragen Sie hier die Argumente ein, die Schüler:innen bewerten sie („" + Q + "“)"),
      "Sitzungsseite: Feld „" + WIPPES_TITLE + " – aus der PDF: …“, Plaketten „Wippe“, „Plenum“, „Wippe“ an den Vorschaubildern (mit der Frage im Namen)");
    await box.locator("summary").click();
    const rows = box.locator("fieldset.wipperow");
    await rows.nth(2).waitFor({ timeout: 10000 });
    const miss = box.locator(".collectbody > p.warnc");
    ok(await rows.count() === 3 && (await rows.nth(0).locator("legend").textContent()) === "Argumentationswippe 1" && (await rows.nth(1).locator("legend").textContent()) === "Plenums-Argumente 1"
      && (await rows.nth(0).locator("textarea").inputValue()) === TASK && await rows.nth(1).locator("textarea").isHidden()
      && JSON.stringify((await box.locator(".collectbody > p.hint:not(.warnc)").allTextContents()).slice(0, 3)) === JSON.stringify(WIPPES_HINT)
      && (await miss.textContent()) === noPlenumText([4]) && await miss.isVisible(),
      "aufgeklappt: Hinweise; je Folie Art, Beurteilungsfrage und (nur bei der Wippe) Aufgabe; unter den Zeilen die Warnung „" + noPlenumText([4]) + "“");
    await box.getByRole("button", { name: "Wippe- oder Plenums-Folie hinzufügen" }).click();
    const r4 = rows.nth(3);
    ok(await rows.count() === 4 && (await r4.locator("select").nth(0).inputValue()) === "5" && (await r4.locator("select").nth(1).inputValue()) === "plenum" && (await r4.locator('input[type="text"]').inputValue()) === Q2
      && await miss.isHidden(), "„Wippe- oder Plenums-Folie hinzufügen“ nach der Wippe auf Folie 4: Vorschlag Plenums-Argumente auf Folie 5 mit derselben Frage – die Warnung verschwindet");
    await box.getByRole("button", { name: "Wippe- und Plenums-Folien speichern" }).click();
    await box.locator('.save-state[data-state="ok"]', { hasText: "Gespeichert – Unterricks folgt jetzt Ihren Wippe- und Plenums-Folien." }).waitFor({ timeout: 10000 });
    pf = (await T("GET", "/api/teacher/lessons/" + A.id)).data.files.find((f) => f.area === "presentation");
    ok(JSON.stringify(pf.wippes.hand) === JSON.stringify([{ n: 2, kind: "wippe", q: Q, task: TASK }, { n: 3, kind: "plenum", q: Q }, { n: 4, kind: "wippe", q: Q2, task: "" }, { n: 5, kind: "plenum", q: Q2 }])
      && (await box.locator("summary").textContent()).startsWith(WIPPES_TITLE + " – von Ihnen festgelegt:") && (await badge(5)) === "Plenum",
      "gespeichert: „von Ihnen festgelegt“, Plakette „Plenum“ an Folie 5");
    await box.scrollIntoViewIfNeeded(); await box.screenshot({ ...SHOT, path: join(OUT, "wippe-sitzungsseite.png") });

    /* ---- zwei Schülergeräte (iPad und Handy) ---- */
    const join1 = async (ctx, who) => {
      const sp = await ctx.newPage(); watch(sp, who);
      await studentEnter(sp, BASE, A.code, { subject: "Politik und Wirtschaft", klass: "8F" });
      await sp.locator("section.live").waitFor({ timeout: 15000 });
      return sp;
    };
    c1 = await browser.newContext({ ...devices["iPad (gen 7)"], acceptDownloads: true }); c2 = await browser.newContext({ ...devices["iPhone 13"] });
    const s1 = await join1(c1, "Schüler:in 1 (Nachtrag 70)"), s2 = await join1(c2, "Schüler:in 2 (Nachtrag 70)");
    const tok1 = await s1.evaluate(() => localStorage.getItem("u.stoken"));
    // alles, was das iPad an den Server schickt (die Argumente der eigenen Wippe dürfen nie dabei sein)
    const bodies1 = [];
    s1.on("request", (x) => { const b = x.postData(); if (b) bodies1.push(x.url() + " " + b); });
    ok(await s1.locator("details.wippebox").count() === 0 && await s1.locator(".plenumbox").count() === 0, "Schüler:in vor der Präsentation: weder Wippe noch Plenums-Argumente");

    /* ---- Lehrkraft präsentiert (Laptop mit Beamer als erweitertem Bildschirm) ---- */
    const tStore = await tp.evaluate(() => JSON.stringify(localStorage));
    pc = await browser.newContext({ viewport: { width: 1366, height: 820 } });
    await pc.addInitScript((s) => { try { if (!sessionStorage.getItem("x")) { for (const [k, v] of Object.entries(JSON.parse(s))) localStorage.setItem(k, v); sessionStorage.setItem("x", "1"); } } catch {} }, tStore);
    await pc.addInitScript(() => { try { Object.defineProperty(Screen.prototype, "isExtended", { configurable: true, get() { return true; } }); } catch {} });
    // Verbindung der Lehrkraft unter Kontrolle (Paket 4.H4 A): Antworten des Servers verzögern bzw. die Verbindung trennen
    let lag = 0, offline = false, line = null;
    await pc.routeWebSocket(/\/api\/live\//, (ws) => {
      if (offline) { ws.close({ code: 1011, reason: "Test: keine Verbindung" }); return; }
      const server = ws.connectToServer(); line = ws;
      server.onMessage((m) => { if (lag) setTimeout(() => { try { ws.send(m); } catch {} }, lag); else ws.send(m); });
    });
    const p2 = await pc.newPage(); watch(p2, "Lehrkraft (Präsentation, Nachtrag 70)");
    await p2.goto(BASE + "/#/lk/s/" + A.id);
    await p2.getByRole("button", { name: "Ich bin im Unterricht und starte die Präsentation für alle." }).click();
    const pr = p2.locator(".presenter"), wpane = pr.locator(".wippepane"), pane = pr.locator(".plenumpane");
    await pr.waitFor({ timeout: 15000 });
    const go = async (key, n) => { await p2.keyboard.press(key); await pr.locator(".counter", { hasText: n + " / 5" }).waitFor({ timeout: 10000 }); };
    const next = (n) => go("ArrowRight", n);
    await next(1);
    await s1.locator("section.live:not(.idle) img").waitFor({ timeout: 15000 });
    await s1.evaluate(() => { window.__same = 1; });

    /* ---- Folie 2: das Fenster „Argumentationswippe“ ---- */
    await next(2);
    const wb = s1.locator("details.wippebox").first();
    await wb.waitFor({ timeout: 10000 }); await s2.locator("details.wippebox").waitFor({ timeout: 10000 });
    ok(await wb.evaluate((d) => d.open) && (await wb.locator(".wippe-kick").textContent()) === WT.title && (await wb.locator(".wippe-q").textContent()) === Q
      && (await wb.locator(".wippe-slide").textContent()) === "Zu Folie 2 der Präsentation" && (await wb.locator(".wippe-task").textContent()) === TASK
      && (await wb.locator(".wippe-tiltline").textContent()) === WT.empty && await wb.evaluate((d) => d.classList.contains("onair"))
      && (await s1.locator(".live .status .wippebadge").textContent()) === WT.badge
      && await s1.evaluate(() => { const live = document.querySelector("section.live"); let el = live; const order = []; while ((el = el.nextElementSibling) && order.length < 6) order.push(el.className); return order.join(" | ").includes("wippes-wrap") && window.__same === 1; }),
      "Folie 2 live: unter der Präsentation erscheint – ohne Neuladen – das Fenster „Argumentationswippe“ (aufgeklappt, hervorgehoben) mit Frage, „Zu Folie 2 der Präsentation“ und der Aufgabe; Plakette „" + WT.badge + "“");
    ok(await p2.evaluate(() => document.querySelector(".presenter").classList.contains("with-wippe")) && (await wpane.locator(".cp-q").textContent()) === Q && (await wpane.locator(".pv-msg").textContent()) === PLT.wippeText,
      "Präsentationsansicht: Feld „Argumentationswippe“ unter der Folie mit der Frage und dem Hinweis, dass die Wippen nur auf den Geräten liegen");
    const ta = wb.locator("textarea.wippe-arg"), sel = wb.locator("select.wippe-weight"), add = wb.getByRole("button", { name: WT.add });
    // Gewicht Pflicht
    await ta.fill(A1);
    await add.click();
    ok((await wb.locator(".err").textContent()) === WT.needWeight && await s1.evaluate(() => document.activeElement && document.activeElement.classList.contains("wippe-weight")),
      "ohne Gewicht: „" + WT.needWeight + "“, Fokus auf der Auswahl – nichts hinzugefügt");
    await sel.selectOption("3"); await add.click();
    await wb.locator('.wippe-block[data-w="3"]').waitFor({ timeout: 5000 });
    await ta.fill(A2); await sel.selectOption("-2"); await add.click();
    await ta.fill(A3); await sel.selectOption("-1"); await add.click();
    await wb.locator(".wippe-block").nth(2).waitFor({ timeout: 5000 });
    const geo = await wb.evaluate((d) => [...d.querySelectorAll(".wippe-block")].map((g) => { const r = g.querySelector("rect"); return { w: Number(g.dataset.w), h: Number(r.getAttribute("height")), x: Number(r.getAttribute("x")), t: [...g.querySelectorAll("tspan")].map((s) => s.textContent).join(" ") }; }));
    const hOf = (w) => geo.find((x) => x.w === w).h;
    ok(geo.length === 3 && hOf(3) === 3 * hOf(-1) && hOf(-2) === 2 * hOf(-1) && geo.find((x) => x.w === 3).x < geo.find((x) => x.w === -1).x
      && JSON.stringify(geo.map((x) => x.t).sort()) === JSON.stringify([A1, A2, A3].sort())
      && (await wb.locator("svg.wippe-svg").getAttribute("data-tilt")) === "even" && (await wb.locator(".wippe-tiltline").textContent()) === W.tiltText("even", 0)
      && (await ta.inputValue()) === "" && await s1.evaluate(() => document.activeElement && document.activeElement.classList.contains("wippe-arg")),
      "drei Argumente (+3, −2, −1): Bausteine je Gewicht (+3 dreimal, −2 doppelt so hoch wie −1), Pro links, Contra rechts, der ganze Text im Baustein; +3 gegen −2 und −1: „Die Wippe ist ausgeglichen.“ – Feld leer, Fokus darin");
    // das Feld bleibt drei Zeilen hoch, längerer Text scrollt darin
    const h0 = await ta.evaluate((e) => e.clientHeight);
    await ta.fill(Array.from({ length: 9 }, (_, i) => "Zeile " + (i + 1) + " eines langen Arguments").join("\n"));
    const tsz = await ta.evaluate((e) => ({ h: e.clientHeight, sh: e.scrollHeight, lh: parseFloat(getComputedStyle(e).lineHeight), oy: getComputedStyle(e).overflowY }));
    ok(tsz.h === h0 && tsz.sh > tsz.h && tsz.h >= 2.9 * tsz.lh && tsz.h <= 4.2 * tsz.lh && tsz.oy === "auto", "das Argumentfeld bleibt drei Zeilen hoch (" + tsz.h + " px) – längerer Text scrollt darin (" + tsz.sh + " px)");
    await ta.fill("");
    // Baustein antippen: ändern (−1 → −3) – die Wippe neigt sich zur Contra-Seite
    await wb.locator('.wippe-block[data-w="-1"]').click();
    const dlg = s1.locator('.modal[aria-label="' + WT.editTitle + '"]');
    await dlg.waitFor({ timeout: 5000 });
    ok((await dlg.locator("textarea").inputValue()) === A3 && (await dlg.locator("select").inputValue()) === "-1" && await dlg.getByRole("button", { name: WT.remove }).isVisible(),
      "Baustein antippen: Fenster „" + WT.editTitle + "“ mit Text und Gewicht, dazu „" + WT.remove + "“");
    await dlg.locator("select").selectOption("-3");
    await dlg.getByRole("button", { name: WT.save }).click();
    await dlg.waitFor({ state: "detached", timeout: 5000 });
    await wb.locator('svg.wippe-svg[data-tilt="contra"]').waitFor({ timeout: 5000 });
    ok((await wb.locator(".wippe-tiltline").textContent()) === W.tiltText("contra", -2) && await s1.evaluate(() => document.activeElement && document.activeElement.dataset.w === "-3"),
      "geändert auf −3: „" + W.tiltText("contra", -2) + "“ – der Fokus steht auf dem geänderten Baustein");
    const shot1 = join(OUT, "wippe-schueler-ipad.png");
    await wb.screenshot({ ...SHOT, path: shot1 });
    // als Bild herunterladen – die Wippe bleibt
    const [dl] = await Promise.all([s1.waitForEvent("download", { timeout: 15000 }), wb.getByRole("button", { name: WT.download }).click()]);
    const png = await dl.path().then((p) => import("node:fs").then((fs) => fs.readFileSync(p)));
    await wb.locator(".wippe-st", { hasText: WT.imgDone }).waitFor({ timeout: 10000 });
    ok(dl.suggestedFilename() === W.wippeFileName(Q) && png.subarray(1, 4).toString() === "PNG" && png.length > 20000 && await wb.locator(".wippe-block").count() === 3,
      "„" + WT.download + "“: „" + W.wippeFileName(Q) + "“ (PNG, " + Math.round(png.length / 1024) + " KB) – die Wippe steht danach unverändert da");
    const hi = (await horizontalIssues(s2)).issues;
    ok(hi.length === 0, "Handy: das Fenster der Wippe ohne seitliches Schieben" + (hi.length ? " – " + JSON.stringify(hi).slice(0, 300) : ""));

    /* ---- Folie 3: Plenums-Argumente – die Lehrkraft trägt ein (Beamerfenster offen), die Geräte lesen mit ---- */
    bw = (await Promise.all([pc.waitForEvent("page"), pr.getByRole("button", { name: "Beamerfenster öffnen" }).click()]))[0];
    watch(bw, "Beamerfenster (Nachtrag 70)");
    await bw.locator(".beamer").waitFor({ timeout: 15000 });
    await p2.bringToFront();

    /* ---- Paket 4.H4 B–D: freigeben, zwischen Folie 2 und 3 zeigen (Beamerfenster getrennt) ---- */
    await wb.getByRole("button", { name: WT.shareGo }).click();
    const sdlg = s1.locator('.modal[aria-label="' + WT.shareTitle + '"]');
    await sdlg.locator("input").fill("zu lang!"); await sdlg.getByRole("button", { name: WT.shareOk }).click();
    const badCode = await sdlg.locator(".err").textContent();
    await sdlg.locator("input").fill("AB.1"); await sdlg.getByRole("button", { name: WT.shareOk }).click();
    await wb.locator(".wippe-shared", { hasText: WT.shared("AB.1", 1) }).waitFor({ timeout: 10000 });
    ok(badCode === WT.badCode && await wb.getByRole("button", { name: WT.unshare }).isVisible() && await wb.getByRole("button", { name: WT.shareUpdate }).isHidden(), "freigegeben mit Kürzel (ein ungültiges wird abgelehnt): „" + WT.shared("AB.1", 1) + "“");
    await p2.keyboard.press("ArrowRight");
    const wz = pr.locator(".wzpane");
    await wz.getByRole("button", { name: /AB\.1 \(Wippe 1\) · 3 Argumente/ }).click();
    await bw.locator(".bm-share .bpl-kick").waitFor({ timeout: 10000 });
    ok(await bw.locator(".bm-share .wippe-svg").count() === 0 && (await pr.locator(".counter").textContent()).includes("2 / 5") && await s1.locator(".bm-share").count() === 0,
      "Folie zum Zeigen: Foliennummer bleibt 2 / 5; am Beamer die Frage, die Wippe erst mit „Am Beamer zeigen“");
    await wz.getByRole("button", { name: "Am Beamer zeigen" }).click();
    await bw.locator(".bm-share .wippe-block").nth(2).waitFor({ timeout: 10000 });
    ok(!(await bw.locator("body").textContent()).includes("AB.1") && (await s1.locator(".live img").count()) === 1, "am Beamer die Wippe ohne Kürzel; bei den Schüler:innen bleibt die Folie davor");
    await bw.screenshot({ ...SHOT, path: join(OUT, "wippe-beamer-gezeigt.png") });
    await next(3);
    ok(await bw.locator(".bm-share").isHidden(), "„Weiter“ nimmt die Wippe vom Beamer");
    const pb = s1.locator(".plenumbox"), bpl = bw.locator(".bm-plenum");
    await pb.waitFor({ timeout: 10000 }); await s2.locator(".plenumbox").waitFor({ timeout: 10000 });
    await bpl.locator(".bpl-q", { hasText: Q }).waitFor({ timeout: 10000 });
    ok((await pb.locator("#plenum-h").textContent()) === Q && (await pb.locator(".plenum-hint").textContent()) === PT.collect && (await s1.locator(".live .status .wippebadge").textContent()) === PT.badge
      && await s1.locator("details.wippebox").count() === 1 && !(await wb.evaluate((d) => d.classList.contains("onair"))) && await wb.locator(".wippe-block").count() === 3
      && await p2.evaluate(() => document.querySelector(".presenter").classList.contains("with-plenum")) && (await pane.locator(".cp-state").textContent()) === PLT.phaseCollect,
      "Folie 3: bei den Schüler:innen „Plenums-Argumente“ mit der Frage („" + PT.collect + "“), die Wippe bleibt darunter stehen; Lehrkraft: Feld „Plenums-Argumente“ (Eintragen); am Beamer die Tabelle");
    const inPro = pane.locator("#pm-in-pro"), inCon = pane.locator("#pm-in-contra");
    await inPro.click();
    await p2.keyboard.type("Schützt die Grundrechte – gerade gegen Mehrheiten");   // Buchstaben wie n, p, c und Leerzeichen dürfen nicht blättern
    await p2.keyboard.press("Enter");
    await pane.locator(".pm-col.pro .pm-t").waitFor({ timeout: 5000 });
    ok((await pr.locator(".counter").textContent()).includes("3 / 5") && (await inPro.inputValue()) === "" && await p2.evaluate(() => document.activeElement && document.activeElement.id === "pm-in-pro"),
      "Tippen im Eingabefeld (mit n, p, c und Leerzeichen) blättert nicht – Enter fügt das Argument hinzu, der Fokus bleibt im Feld");
    await inCon.fill(A2); await inCon.press("Enter");
    await inCon.fill(A3); await inCon.press("Enter");
    await pb.locator(".plenum-col.contra .plenum-arg-t", { hasText: A3 }).waitFor({ timeout: 10000 });
    await s2.locator(".plenumbox .plenum-arg-t", { hasText: A3 }).waitFor({ timeout: 10000 });   // auch das zweite Gerät abwarten (sonst Wettlauf)
    ok(JSON.stringify(await pb.locator(".plenum-col.pro .plenum-arg-t").allTextContents()) === JSON.stringify(["Schützt die Grundrechte – gerade gegen Mehrheiten"])
      && JSON.stringify(await pb.locator(".plenum-col.contra .plenum-arg-t").allTextContents()) === JSON.stringify([A2, A3]) && await pb.locator("select, input, textarea").count() === 0
      && await s2.locator(".plenumbox .plenum-arg").count() === 3 && await bpl.locator(".plenum-arg").count() === 3 && await s1.evaluate(() => window.__same === 1),
      "die Geräte lesen live mit (nur lesen, Pro | Contra), ebenso der Beamer – ohne Neuladen");
    await s1.locator(".plenumbox-wrap").screenshot({ ...SHOT, path: join(OUT, "wippe-plenum-mitlesen.png") });

    /* ---- Paket 4.H4 A: verzögerte Antworten und eine Unterbrechung ---- */
    await bw.evaluate(() => { const count = () => document.querySelectorAll(".bm-plenum .plenum-arg").length; window.__ns = [count()]; new MutationObserver(() => window.__ns.push(count())).observe(document.body, { childList: true, subtree: true }); });
    lag = 700;
    const L1 = "Erstes spätes Argument", L2 = "Zweites spätes Argument";
    await inPro.fill(L1); await inPro.press("Enter");
    await inPro.fill(L2); await inPro.press("Enter");
    await sleep(2000);
    const ns = await bw.evaluate(() => window.__ns);
    ok(ns.every((x, i) => !i || x >= ns[i - 1]) && ns.at(-1) === 5, "700 ms Verzögerung: die Zahl der Argumente im Beamerfenster sinkt nie (" + ns.join(", ") + ")");
    // sofort ändern und entfernen, noch bevor der Server das Eintragen bestätigt hat
    const rowOf = (t) => pane.locator(".pm-item", { hasText: t });
    await inCon.fill("Gleich wieder weg"); await inCon.press("Enter");
    await rowOf("Gleich wieder weg").getByRole("button", { name: PLT.remove }).click();
    for (const t of [L1, L2]) await rowOf(t).getByRole("button", { name: PLT.remove }).click();
    // sofort ändern, und ein offenes Feld bleibt samt Eingabe offen, während die Quittung eintrifft
    await inPro.fill("Sofort zu ändern"); await inPro.press("Enter");
    await rowOf("Sofort zu ändern").locator(".pm-edit").click();
    const feld = pane.locator(".pm-editform:not([hidden]) input");
    await feld.fill("Sofort geändert");
    await sleep(2000);
    ok(await feld.inputValue() === "Sofort geändert", "das offene Feld zum Ändern bleibt samt Eingabe offen");
    await feld.press("Enter");
    await s1.locator(".plenumbox .plenum-arg-t", { hasText: "Sofort geändert" }).waitFor({ timeout: 10000 });
    await rowOf("Sofort geändert").getByRole("button", { name: PLT.remove }).click();
    await sleep(2000);
    lag = 0;
    ok(await pane.locator(".pm-item").count() === 3 && await bpl.locator(".plenum-arg").count() === 3 && await pane.getByText(PLT.errors.gone).count() === 0,
      "sofort entfernte Argumente bleiben entfernt, ohne Fehlermeldung");
    // ohne Verbindung eingetragen, dann weitergeblättert: nach dem Wiederverbinden auf Folie 3, genau einmal
    const OFF = "Ohne Verbindung eingetragen";
    offline = true; await line.close({ code: 1011, reason: "Test: Verbindung weg" });
    await inPro.fill(OFF); await inPro.press("Enter");
    await p2.evaluate(() => document.activeElement.blur());   // im Eingabefeld blättern die Pfeiltasten nicht
    await next(4);
    offline = false;
    await s1.locator(".plenumbox").waitFor({ state: "detached", timeout: 20000 });
    await go("ArrowLeft", 3);
    await s1.locator(".plenumbox .plenum-arg-t", { hasText: OFF }).waitFor({ timeout: 10000 });
    ok(await s1.locator(".plenumbox .plenum-arg").count() === 4 && await pane.locator(".pm-item").count() === 4, "ohne Verbindung eingetragen und weitergeblättert: steht danach auf Folie 3, genau einmal");
    await rowOf(OFF).getByRole("button", { name: PLT.remove }).click();
    await s1.locator(".plenumbox .plenum-arg-t", { hasText: OFF }).waitFor({ state: "detached", timeout: 10000 });

    /* ---- bewerten ---- */
    await pane.getByRole("button", { name: PLT.rateGo }).click();
    await pb.locator("select.plenum-rate").first().waitFor({ timeout: 10000 });
    const opts = async (sp, i) => sp.locator(".plenumbox select.plenum-rate").nth(i).locator("option").evaluateAll((os) => os.map((o) => o.value));
    ok((await pb.locator(".plenum-hint").textContent()) === PT.rate && JSON.stringify(await opts(s1, 0)) === JSON.stringify(["0", "1", "2", "3"]) && JSON.stringify(await opts(s1, 1)) === JSON.stringify(["0", "-1", "-2", "-3"])
      && (await s1.locator(".live .status .wippebadge").textContent()) === PT.badgeRate && (await pane.locator(".cp-state").textContent()) === PLT.phaseRate,
      "„" + PLT.rateGo + "“: auf den Geräten je Argument eine Auswahl – Pro nur +1 bis +3, Contra nur −1 bis −3; Plakette „" + PT.badgeRate + "“");
    const rate = async (sp, i, w) => { const s = sp.locator(".plenumbox select.plenum-rate").nth(i); await s.selectOption(String(w)); await sp.locator(".plenumbox .plenum-rate-st").nth(i).filter({ hasText: PT.rated }).waitFor({ timeout: 10000 }); };
    await rate(s1, 0, 3); await rate(s1, 1, -1);
    await rate(s2, 0, 2); await rate(s2, 1, -3); await rate(s2, 2, -1);
    await pane.locator(".cp-count", { hasText: PLT.voters(2) }).waitFor({ timeout: 10000 });
    await sleep(600);
    ok(JSON.stringify(await pane.locator(".pm-pts").allTextContents()) === JSON.stringify([W.pointsText(5, 2), W.pointsText(-4, 2), W.pointsText(-1, 1)])
      && await bpl.locator(".plenum-res").count() === 0 && await pb.locator(".plenum-resbox .plenum-res").count() === 0,
      "Lehrkraft (Beamer getrennt): „2 Geräte haben bewertet“, die Punkte neben den Argumenten – am Beamer und auf den Geräten noch kein Ergebnis");

    /* ---- Gruppenergebnis sichtbar – und live ---- */
    await pane.getByRole("button", { name: PLT.showOn }).click();
    await bpl.locator(".plenum-res-item").nth(2).waitFor({ timeout: 10000 });
    await pb.locator(".plenum-resbox .plenum-res-item").nth(2).waitFor({ timeout: 10000 });
    const resOf = (pg, sel) => pg.evaluate((s) => [...document.querySelectorAll(s + " .plenum-res-item")].map((li) => {
      const t = li.querySelector(".plenum-res-t"), cs = getComputedStyle(t);
      return { side: li.closest(".plenum-col").classList.contains("pro") ? "pro" : "contra", t: t.textContent, pts: li.querySelector(".plenum-pts").textContent, px: parseFloat(cs.fontSize), color: cs.color, top: li.classList.contains("top") };
    }), sel);
    let rb = await resOf(bw, ".bm-plenum");
    const green = (c) => { const m = c.match(/\d+/g).map(Number); return m[1] > m[0] && m[1] > m[2]; }, red = (c) => { const m = c.match(/\d+/g).map(Number); return m[0] > m[1] && m[0] > m[2]; };
    const con = rb.filter((x) => x.side === "contra");
    ok(rb.length === 3 && rb[0].side === "pro" && rb[0].top && green(rb[0].color) && con[0].t === A2 && con[0].top && !con[1].top && con[0].px > con[1].px * 1.4 && con.every((x) => red(x.color))
      && con[0].pts === W.pointsText(-4, 2) && con[1].pts === W.pointsText(-1, 1) && rb[0].pts === W.pointsText(5, 2),
      "„" + PLT.showOn + "“: am Beamer das Gruppenergebnis – das stärkste Argument je Seite am größten (Pro grün, Contra rot), schwächere kleiner, darunter klein die Gewichtungspunkte (" + con.map((x) => x.t.slice(0, 12) + " " + x.px.toFixed(0) + " px").join(", ") + ")");
    const rs = await resOf(s1, ".plenumbox .plenum-resbox");
    ok(rs.length === 3 && (await pb.locator(".plenum-hint").textContent()) === PT.resultNote + " " + PT.rateMore && await pb.locator("select.plenum-rate").count() === 3,
      "auf den Geräten erscheint das Gruppenergebnis ebenfalls – darunter kann weiter bewertet werden");
    await bw.screenshot({ ...SHOT, path: join(OUT, "wippe-beamer-gruppenergebnis.png") });
    await s1.locator(".plenumbox-wrap").screenshot({ ...SHOT, path: join(OUT, "wippe-plenum-ergebnis-ipad.png") });
    // eine spätere Bewertung ändert das angezeigte Ergebnis sofort
    await rate(s1, 2, -3);
    await bpl.locator(".plenum-pts", { hasText: W.pointsText(-4, 2) }).nth(1).waitFor({ timeout: 10000 });
    rb = await resOf(bw, ".bm-plenum");
    const con2 = rb.filter((x) => x.side === "contra");
    ok(con2.length === 2 && con2.every((x) => x.top && x.pts === W.pointsText(-4, 2)) && Math.abs(con2[0].px - con2[1].px) < 0.1 && await s1.evaluate(() => window.__same === 1),
      "eine weitere Bewertung (−3 für „" + A3 + "“): am Beamer sofort gleich stark wie das andere Contra-Argument – gleich groß, beide −4 – ohne Neuladen");

    /* ---- weiter: das Plenum verschwindet bei den Schüler:innen, die Wippe bleibt; Folie 4: zweite Wippe ---- */
    await next(4);
    await s1.locator(".plenumbox").waitFor({ state: "detached", timeout: 10000 });
    await s1.locator("details.wippebox").nth(1).waitFor({ timeout: 10000 });
    ok((await s1.locator("details.wippebox").nth(0).locator(".wippe-q").textContent()) === Q2 && (await s1.locator("details.wippebox").nth(1).locator(".wippe-block").count()) === 3
      && (await s1.locator("details.wippebox").nth(0).locator(".wippe-task").textContent()) === W.WIPPE_TASK_DEFAULT && await bpl.isHidden(),
      "Folie 4: das Plenum ist bei den Schüler:innen und am Beamer weg; die zweite Wippe erscheint oben (ohne Aufgabe der Lehrkraft: „" + W.WIPPE_TASK_DEFAULT + "“), die erste bleibt mit ihren Bausteinen");
    // zugeklappt, neu geladen: beide Wippen wieder da (die erste zugeklappt), das Plenum nicht
    await s1.locator("details.wippebox").nth(1).locator("summary").click();
    // das „toggle“-Ereignis (es merkt den zugeklappten Zustand) kommt erst in einer späteren Aufgabe des Browsers – vorher nicht neu laden
    await s1.evaluate(() => new Promise((r) => setTimeout(r, 150)));
    await s1.reload();
    await s1.locator("details.wippebox").nth(1).waitFor({ timeout: 15000 });
    await s1.locator("details.wippebox").nth(1).locator(".wippe-block").nth(2).waitFor({ state: "attached", timeout: 10000 }).catch(() => {});
    const rl = { n: await s1.locator("details.wippebox").count(), open: await s1.locator("details.wippebox").nth(1).evaluate((d) => d.open),
      blocks: await s1.locator("details.wippebox").nth(1).locator(".wippe-block").count(), plenum: await s1.locator(".plenumbox").count() };
    ok(rl.n === 2 && !rl.open && rl.blocks === 3 && rl.plenum === 0,
      "neu geladen: beide Wippen wieder da (die erste zugeklappt, wie verlassen, mit ihren drei Bausteinen) – das Plenum nicht" + (rl.n === 2 && !rl.open && rl.blocks === 3 && rl.plenum === 0 ? "" : " " + JSON.stringify(rl)));
    const sd = await fetch(BASE + "/api/student/lessons/" + A.id, { headers: { Authorization: "Bearer " + tok1 } }).then((x) => x.json());
    // nur das ausdrückliche Freigeben (Paket 4.H4) schickt Argumente; die eigene Freigabe steht dann auch in den Daten
    const sent = bodies1.filter((x) => !x.includes("/wippe-share ")).join("\n");
    const own = sd.wippeShares || []; delete sd.wippeShares;
    ok(own.length === 1 && own[0].code === "AB.1", "die eigene Freigabe steht in den Daten der Sitzung");
    ok(JSON.stringify((sd.wippes || []).map((x) => [x.n, x.q])) === JSON.stringify([[2, Q], [4, Q2]]) && !JSON.stringify(sd).includes(A3) && !JSON.stringify(sd).includes("Mehrheiten")
      && !sent.includes(A1) && !sent.includes("Verfahren dauern") && !sent.includes("langen Arguments"),
      "Server: in den Daten der Sitzung nur die freigeschalteten Wippen (Folie und Frage) – weder die eigenen Argumente noch die Plenums-Argumente; das iPad hat seine Argumente nie gesendet");
    await pr.getByRole("button", { name: "Präsentation für alle beenden" }).click();
    await tp.goto(BASE + "/#/lk/s/" + A.id); await tp.reload();
    const panel = tp.locator("details#wippes");
    await panel.locator("summary", { hasText: "1 freigegebene Wippe" }).click();
    const [bild] = await Promise.all([tp.waitForEvent("download", { timeout: 15000 }), panel.getByRole("button", { name: /Als Bild herunterladen/ }).click()]);
    ok(bild.suggestedFilename() === W.wippeFileName(Q, "AB.1"), "Sitzungsseite: Liste mit Kürzel; das Bild trägt das Kürzel im Namen (" + bild.suggestedFilename() + ")");
    await panel.getByRole("button", { name: /^Löschen/ }).click();
    await tp.locator(".modal").getByRole("button", { name: "Löschen" }).click();
    await panel.locator(".wippeshares").waitFor({ state: "hidden", timeout: 10000 });
    ok(true, "Sitzungsseite: freigegebene Wippe gelöscht");
    await s2.locator(".live .status .wippebadge").waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
    await s2.locator("details.wippebox").nth(1).waitFor({ timeout: 10000 }).catch(() => {});
    ok(await s2.locator(".live .status .wippebadge").count() === 0 && await s2.locator("details.wippebox").count() === 2 && await s2.locator(".plenumbox").count() === 0
      && (await s2.locator("details.wippebox").nth(1).locator(".wippe-q").textContent()) === Q,
      "Präsentation beendet: beide Wippen bleiben bei den Schüler:innen stehen (ohne Hinweis in der Statuszeile), das Plenum nicht");
  } finally {
    for (const x of [bw, pc, c1, c2]) if (x) await x.close().catch(() => {});
    if (A) await T("DELETE", "/api/teacher/lessons/" + A.id).catch(() => {});
    await T("DELETE", "/api/teacher/units/" + u.id).catch(() => {});
  }
}
