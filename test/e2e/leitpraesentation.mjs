// leitpraesentation.mjs – End-to-End-Prüfung von Nachtrag 75 (Wunsch der Lehrkraft vom 10.12.2026): Selbstlern-Phase mit Leitpräsentation und Erklärmedium.
// Eigener Kurs PoWi 9D mit zwei Sitzungen – S (heute, läuft seit 15 Minuten, wird Selbstlern-Phase) und N (morgen) –, danach gelöscht.
// Geprüft: Claude stellt über den Connector um (Station erklaermedium ohne Datei, Feibeitsblatt, Arbeitsauftrag) – die Antwort nennt, was noch hochzuladen ist;
// die Lehrkraft lädt in der Karte die Leitpräsentation hoch (60 Folien, PDF mit unsichtbaren Zeilen „Unterricks-Station: n“, im Browser gelesen) und je Station ein
// Erklärmedium (WAV, Bytes geprüft). Umbau 4.H5: Die Schülerin sieht ganz oben den orangen Kasten mit Datum, jede Station zeigt nur ihre Folien (gezeichnet wird
// nur in der Nähe), der Download enthält genau sie; Fallbeispiele teilen den Weg. Ohne Zuordnung (von Hand entfernt) wie vorher: Präsentation unter dem Kasten,
// Feibeitsblatt bis zu seiner Folie gesperrt (auch nicht unter „Weiteres Material“), Fortschritt bleibt nach dem Neuladen. Frei erfundene Inhalte.
import { join } from "node:path";
import { writeFileSync, readFileSync } from "node:fs";
import { studentEnter } from "./student.mjs";

export async function leitpraesentationE2E({ browser, tp, BASE, T, tool, ok, OUT, SHOT, devices, watch = () => {}, horizontalIssues = null }) {
  const { addDays } = await import("../../public/shared.js");
  const berlinAt = (ms) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return { date: p.year + "-" + p.month + "-" + p.day, time: p.hour + ":" + p.minute }; };
  if (berlinAt(Date.now() - 15 * 60e3).date !== berlinAt(Date.now() + 5 * 60e3).date) { console.log("  – übersprungen: zu nah an Mitternacht"); return; }
  const sAt = berlinAt(Date.now() - 15 * 60e3), dN = addDays(sAt.date, 1), wd = (d) => new Date(d + "T12:00:00Z").getUTCDay();
  const u = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "9D", title: "Inflation (Leitpräsentation)", params: { start: sAt.date, end: dN,
    weekdays: [...new Set([sAt.date, dN].map(wd))].map((day) => ({ day, minutes: 90, time: "10:00" })) } })).data.unit;
  await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: "Inflation (Leitpräsentation)", lernaufgabe: "Erklärvideo" }, rows: [
    { stundenfrage: "Warum steigen die Preise?", ablauf: ["Erarbeitung"], date: sAt.date, time: sAt.time, minutes: 90 },
    { stundenfrage: "Was tut die EZB?", ablauf: ["Diskussion"], date: dN, time: "10:00", minutes: 90 }] });
  const ls = (await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons;
  const S = (await T("GET", "/api/teacher/lessons/" + ls.find((l) => l.date === sAt.date).id)).data.lesson, N = ls.find((l) => l.date === dN);
  ok(!!S && !!N, "Test-Kurs PoWi 9D: Sitzung S heute (läuft, 90 Minuten), Sitzung N morgen");
  const FB = "Inflation verstehen";
  try {
    // Prompt: zwei Drittel der Zeit (90 → 60 Minuten), Leitpräsentation als Schritt 9
    const SL = await import("../../public/selbstlern.js");
    const prompt = SL.claudeSelbstlernPrompt({ lessonId: S.id, code: S.code, subject: "powi", klass: "9D", lesson: { title: S.title, durationMin: 90 } });
    ok(prompt.includes("plane Arbeitsaufträge für 60 Minuten") && prompt.includes("9. Erst wenn die Sitzung umgestellt ist: Erstelle die Leitpräsentation"), "Prompt: 60 von 90 Minuten, Leitpräsentation nach der Umstellung");
    // Claude (über den Connector): umstellen – das Erklärvideo lädt die Lehrkraft hoch
    const r = await tool("save_selbstlern", { lesson_id: S.id, schulportal: "**1) Selbstlern-Phase**\n- Öffne die Sitzung in ~~Unterricks~~.", stationen: [
      { titel: "Erklärvideo: Was ist Inflation?", typ: "erklaermedium", anleitung: "Hör dir den Erklär-Podcast an und notiere drei Ursachen.", minuten: 10 },
      { titel: FB, typ: "feibeitsblatt", anleitung: "Bearbeite das Feibeitsblatt.", minuten: 40, feibeitsblatt_code: "K7Q-M4X" },
      { titel: "Schaubild", typ: "aufgabe", anleitung: "Zeichne ein Schaubild in dein Heft.", minuten: 10 }] });
    const rt = r.content[0].text;
    ok(!r.isError && rt.includes("Noch hochzuladen (Lehrkraft, Karte „Selbstlern-Phase“): Station 1 – Erklärvideo bzw. -podcast aus Gemini Notebook.") && rt.includes("Leitpräsentation: noch keine"),
      "save_selbstlern: Station erklaermedium ohne Datei – die Antwort nennt, was die Lehrkraft hochladen muss, und die fehlende Leitpräsentation");

    /* ---------- Lehrkraft: Leitpräsentation und Erklärmedium hochladen ---------- */
    const mark = (n, word = "Unterricks-Station: ") => "<p class=m>" + word + n + "</p>";
    const slide = (body) => "<section>" + body + "</section>";
    const gp = await browser.newPage();
    await gp.setContent("<!doctype html><html lang=de><meta charset=utf-8><style>@page{size:1280px 720px;margin:0}body{margin:0;font:40px/1.3 sans-serif}section{height:720px;padding:60px;box-sizing:border-box;page-break-after:always}" +
      ".back{color:#c00000;font-weight:700}.m{font-size:2px;color:#fff;margin:0}</style>" +
      slide("<h1>Warum steigen die Preise?</h1><p>Erklär-Podcast · Feibeitsblatt · Schaubild</p>") +
      slide("<h1>Erklär-Podcast</h1><p>Darum geht es.</p>" + mark(1)) +
      slide("<h1>Erklär-Podcast</h1><p>Hör dir den Erklär-Podcast an.</p><p class=back>Weiter geht es unter diesen Folien.</p>") +
      slide("<h1>" + FB + "</h1><p>Bearbeite jetzt Aufgabe 1 bis 3 im Feibeitsblatt „" + FB + "“.</p>" + mark("2", "U n t e r r i c k s - S t a t i o n : ")) +
      Array.from({ length: 26 }, (_, i) => slide("<h1>Beispiel " + (i + 1) + "</h1>" + mark(2))).join("") +
      Array.from({ length: 29 }, (_, i) => slide("<h1>Schaubild, Schritt " + (i + 1) + "</h1>" + mark(3))).join("") +
      slide("<h1>Geschafft!</h1><p>Erledige alles bis zur nächsten Stunde.</p>" + mark("Schluss")) + "</html>");
    const pdfPath = join(OUT, "leitpraesentation.pdf");
    writeFileSync(pdfPath, await gp.pdf({ width: "1280px", height: "720px", printBackground: true }));
    await gp.close();
    await tp.goto(BASE + "/#/lk/s/" + S.id);
    const g = tp.locator(".sl-guide");
    await g.waitFor({ timeout: 15000 });
    ok((await g.textContent()).includes("Noch keine Leitpräsentation") && await g.getByRole("button", { name: "Leitpräsentation mit Claude erstellen" }).count() === 1,
      "Karte: Abschnitt „Leitpräsentation“ – noch keine, Knopf „Leitpräsentation mit Claude erstellen“");
    await g.locator("input[type=file]").setInputFiles(pdfPath);
    await tp.locator("#sl-folien").waitFor({ timeout: 60000 });
    const fol = await tp.locator(".sl-guide").textContent();
    ok(fol.includes("Folie 1: Anfang (für alle) · Folien 2–3: Station 1 · Folien 4–30: Station 2 · Folien 31–59: Station 3 · Folie 60: Schluss (für alle)") && fol.includes("„leitpraesentation.pdf“ – 60 Folien"),
      "Lehrkraft lädt die Leitpräsentation hoch: die unsichtbaren Zeilen ordnen die Folien den Stationen zu (auch gesperrt gesetzt) – " + fol.slice(fol.indexOf("Folie 1:"), fol.indexOf("Folie 1:") + 150));
    ok(await tp.evaluate(() => document.activeElement && document.activeElement.id === "sl-guide-h"), "Fokus danach auf der Überschrift des Abschnitts");
    // ein WAV (1 s Stille) als Erklär-Podcast
    const wav = Buffer.alloc(44 + 8000); wav.write("RIFF", 0); wav.writeUInt32LE(36 + 8000, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(8000, 40); wav.fill(128, 44);
    await tp.locator(".sl-media input[type=file]").setInputFiles({ name: "erklaer-podcast.wav", mimeType: "audio/wav", buffer: wav });
    await tp.locator(".sl-media", { hasText: "„erklaer-podcast.wav“ (Audio" }).waitFor({ timeout: 30000 });
    ok(true, "Lehrkraft lädt den Erklär-Podcast an Station 1 hoch (WAV)");
    await tp.locator(".substitute.selbstlern").screenshot({ ...SHOT, path: join(OUT, "leitpraesentation-karte.png") });
    let gl = (await tool("get_lesson", { lesson_id: S.id })).content[0].text;
    ok(gl.includes("Leitpräsentation: „leitpraesentation.pdf“") && gl.includes("Folien der Leitpräsentation: 4–30"), "get_lesson: Leitpräsentation und Folien je Station");

    /* ---------- Schülerin: Kasten mit Datum, Folien an ihrer Station ---------- */
    const { fmtDayLong } = await import("../../public/shared.js"), { PDFDocument } = await import("pdf-lib");
    const sctx = await browser.newContext({ viewport: { width: 1024, height: 900 }, acceptDownloads: true });
    // gezeichnete Folien zählen (jede wird einmal zu einem JPEG)
    await sctx.addInitScript(() => { window.__folien = 0; const f = URL.createObjectURL; URL.createObjectURL = (b) => { if (b && b.type === "image/jpeg") window.__folien++; return f.call(URL, b); }; });
    const sp = await sctx.newPage(); watch(sp, "Schüler:in (Leitpräsentation)");
    ok(await studentEnter(sp, BASE, S.code, { subject: "Politik und Wirtschaft", klass: "9D" }) === "open", "Schülerin öffnet die Selbstlern-Sitzung (1024 px)");
    const win = (n) => sp.locator("#slv-st-" + n + " .slv-stslides"), shown = (n) => win(n).locator(".sv-frame > img:not([hidden])").waitFor({ timeout: 30000 });
    await sp.locator(".slv-plan").waitFor({ timeout: 30000 });
    const box = sp.locator("main section.card").first(), boxText = await box.textContent();
    ok(await box.evaluate((x) => x.classList.contains("slv-intro") && getComputedStyle(x).borderTopColor === "rgb(224, 93, 0)") && (await box.locator("h2").textContent()) === "Selbstlern-Unterricht am " + fmtDayLong(sAt.date) && !/heute/i.test(boxText),
      "ganz oben der orange Kasten mit Datum, ohne „heute“ (" + boxText.slice(0, 60) + " …)");
    ok(await sp.locator("section.slv-guide").count() === 0, "mit Zuordnung steht oben keine Präsentation");
    await shown(1);
    await sp.waitForTimeout(800);
    const first = await sp.evaluate(() => window.__folien);
    const st2 = sp.locator("#slv-st-2");
    ok(first <= 4 && await sp.locator("#slv-st-3 .slv-stslides.wait").count() === 1 && (await win(1).locator(".sv-count").textContent()) === "Folie 1 von 3", "60 Folien: gezeichnet nur Fenster in der Nähe und ihre Nachbarfolien (" + first + "), Station 1 zählt „Folie 1 von 3“ (Anfang und eigene)");
    const h0 = await win(3).evaluate((x) => x.offsetHeight);
    ok((await st2.textContent()).includes("K7Q-M4X") && await sp.locator(".slv-locked").count() === 0, "das Feibeitsblatt ist nicht gesperrt – seine Folien stehen direkt darüber");
    await win(2).scrollIntoViewIfNeeded(); await shown(2);
    await win(2).locator(".sv-next").click();
    ok((await win(2).locator(".sv-count").textContent()) === "Folie 2 von 27" && await win(2).getByRole("button", { name: "Vollbild", exact: true }).count() === 1, "Station 2: Vor, Zurück, Vollbild, „Folie 2 von 27“");
    await win(3).scrollIntoViewIfNeeded(); await shown(3); await sp.waitForTimeout(500);
    const h1 = await win(3).evaluate((x) => x.offsetHeight), all = await sp.evaluate(() => window.__folien);
    ok((await win(3).locator(".sv-count").textContent()) === "Folie 1 von 30" && all <= 8, "Station 3: eigene Folien und der Schluss; insgesamt " + all + " von 60 Folien gezeichnet");
    ok(Math.abs(h0 - h1) <= 24, "der Platzhalter hält die Höhe des Fensters (" + h0 + " → " + h1 + " px)");
    // Download: genau die Folien der Station, auch nachdem Folien gezeichnet wurden
    const [dl] = await Promise.all([sp.waitForEvent("download"), win(1).getByRole("button", { name: "Folien dieser Station herunterladen" }).click()]);
    const pdf = await PDFDocument.load(readFileSync(await dl.path()));
    ok(pdf.getPageCount() === 3, "Download von Station 1: eine PDF mit genau ihren 3 Folien (" + pdf.getPageCount() + ")");
    await sp.evaluate(() => scrollTo(0, 0));
    await sp.screenshot({ ...SHOT, path: join(OUT, "leitpraesentation-stationen.png"), fullPage: true });
    if (horizontalIssues) { const hi = await horizontalIssues(sp); ok(hi.issues.length === 0, "Folien an den Stationen, 1024 px: nur senkrecht scrollbar" + (hi.issues.length ? " " + JSON.stringify(hi.issues.slice(0, 2)) : "")); }

    for (const [dev, dark] of [["iPhone 13", false], ["iPad (gen 7)", true]]) {
      const x = await browser.newContext({ ...devices[dev], ...(dark ? { colorScheme: "dark" } : {}) }), xp = await x.newPage(); watch(xp, "Folien an den Stationen " + dev);
      await studentEnter(xp, BASE, S.code, { subject: "Politik und Wirtschaft", klass: "9D" });
      await xp.locator("#slv-st-1 .sv-frame > img:not([hidden])").waitFor({ timeout: 30000 });
      if (horizontalIssues) { const hi = await horizontalIssues(xp); ok(hi.issues.length === 0, "Folien an den Stationen, " + dev + (dark ? " (dunkel)" : "") + ": nur senkrecht scrollbar" + (hi.issues.length ? " " + JSON.stringify(hi.issues.slice(0, 2)) : "")); }
      await xp.screenshot({ ...SHOT, path: join(OUT, "leitpraesentation-" + (dark ? "ipad-dunkel" : "handy") + ".png") });
      await x.close();
    }

    /* ---------- Fallbeispiele: Claude überarbeitet, die Zuordnung wandert mit ---------- */
    const base = [{ titel: "Erklärvideo: Was ist Inflation?", typ: "erklaermedium", anleitung: "Hör dir den Erklär-Podcast an und notiere drei Ursachen.", minuten: 10 },
      { titel: FB, typ: "feibeitsblatt", anleitung: "Bearbeite das Feibeitsblatt.", minuten: 40, feibeitsblatt_code: "K7Q-M4X" }, { titel: "Schaubild", typ: "aufgabe", anleitung: "Zeichne ein Schaubild in dein Heft.", minuten: 10 }];
    const fall = (titel, fallbeispiel) => ({ titel, typ: "aufgabe", anleitung: "Schreibe drei Sätze zu deinem Land.", minuten: 5, fallbeispiel });
    const rf = await tool("save_selbstlern", { lesson_id: S.id, stationen: [base[0], fall("Preise in Mali", "Mali"), fall("Preise im Kosovo", "Kosovo"), base[1], base[2]] });
    ok(!rf.isError && rf.content[0].text.includes("die Folien stehen weiter an ihren Stationen"), "save_selbstlern mit zwei Fallbeispielen: die Folien wandern mit ihren Stationen");
    await sp.reload(); await sp.locator(".slv-ask").waitFor({ timeout: 20000 });
    ok(await sp.locator("ol.slv-stations > li").count() === 1 && !(await sp.locator("main").textContent()).includes("Notfall-Feibeitsblatt") && (await sp.locator(".slv-ask").textContent()).includes("Wähle zuerst aus, dann geht es weiter."), "vor der Wahl endet der Ablaufplan an der Frage");
    await shown(1);
    await sp.getByRole("button", { name: "Kosovo", exact: true }).click();
    // das schon geladene Fenster vor der Frage läuft weiter: das Bild wechselt mit
    const pic = () => win(1).locator(".sv-frame > img").getAttribute("src"), pic1 = await pic();
    await win(1).locator(".sv-next").click();
    ok(await sp.waitForFunction((x) => document.querySelector("#slv-st-1 .sv-frame > img").getAttribute("src") !== x, pic1, { timeout: 5000 }).then(() => true, () => false), "nach der Wahl blättert das Folienfenster vor der Frage weiter");
    const heads = () => sp.locator("ol.slv-stations > li h3").allTextContents();
    ok(JSON.stringify(await heads()) === JSON.stringify(["Station 1: Erklärvideo: Was ist Inflation?", "Station 2: Preise im Kosovo", "Station 3: " + FB, "Station 4: Schaubild"]) && !(await sp.locator("main").textContent()).includes("Preise in Mali") &&
      (await sp.locator(".slv-planhead .badge").textContent()) === "4 Stationen · ca. 65 Minuten", "nach der Wahl nur der eigene Weg, Nummern und Minuten stimmen");
    await sp.screenshot({ ...SHOT, path: join(OUT, "leitpraesentation-fallbeispiel.png"), fullPage: true });
    await sp.reload(); await sp.locator("#slv-st-4").waitFor({ timeout: 20000 });
    await sp.getByRole("button", { name: "Fallbeispiel ändern" }).click(); await sp.getByRole("button", { name: "Mali", exact: true }).click();
    ok((await heads())[1] === "Station 2: Preise in Mali" && (await win(4).count()) === 1, "die Wahl bleibt nach dem Neuladen und lässt sich ändern");
    await tool("save_selbstlern", { lesson_id: S.id, stationen: base });

    /* ---------- ohne Zuordnung (ältere Phasen): wie vorher, nur unter dem Kasten ---------- */
    await tp.reload(); await tp.locator("#sl-folien summary").click();
    await tp.locator(".sl-guide").screenshot({ ...SHOT, path: join(OUT, "leitpraesentation-zuordnung.png") });
    await tp.getByRole("button", { name: "Zuordnung entfernen" }).click();
    await tp.locator(".sl-locks").waitFor({ timeout: 20000 });
    ok((await tp.locator(".sl-locks").textContent()).includes("Station 2 („" + FB + "“): erscheint ab Folie 4"), "Zuordnung von Hand entfernt: die Karte nennt wieder, ab welcher Folie das Feibeitsblatt erscheint");
    await sp.reload();
    await sp.locator("section.slv-guide .sv-frame").waitFor({ timeout: 30000 });
    const order = await sp.evaluate(() => [...document.querySelectorAll("main section.card")].map((x) => x.className).slice(0, 3).join(" | "));
    ok(/slv-intro \| .*slv-guide \| .*slv-plan/.test(order), "die ganze Präsentation steht unter dem Kasten und über dem Ablaufplan (" + order + ")");
    ok(await st2.locator(".slv-locked").textContent() === "Dieses Feibeitsblatt erscheint, sobald dich die Präsentation oben dorthin schickt (Folie 4)." &&
      !(await st2.textContent()).includes("K7Q-M4X") && !(await sp.locator("main").textContent()).includes("Notfall-Feibeitsblatt"),
      "vorher: das Feibeitsblatt ist gesperrt (kein Code, nicht unter „Weiteres Material“, kein Notfall-Feibeitsblatt)");
    const audio = sp.locator("#slv-st-1 audio.slv-audio");
    await sp.waitForFunction(() => { const a = document.querySelector("#slv-st-1 audio"); return a && a.getAttribute("src"); }, null, { timeout: 15000 });
    const src = await audio.getAttribute("src");
    const rg = await sp.evaluate(async (s) => { const x = await fetch(s, { headers: { Range: "bytes=0-3" } }); return [x.status, x.headers.get("content-range"), new TextDecoder().decode(await x.arrayBuffer())]; }, src);
    ok(rg[0] === 206 && rg[1] === "bytes 0-3/8044" && rg[2] === "RIFF", "Erklär-Podcast: abspielbar über /api/dl mit Range-Anfrage (206, " + rg[1] + ")");
    ok((await sp.locator("#slv-st-1 .slv-ainote").textContent()) === SL.MEDIA_AI_NOTE(false) && await sp.locator("#slv-st-1 [data-ai-generated=true]").count() === 1, "KI-Kennzeichnung über dem Player");
    await sp.screenshot({ ...SHOT, path: join(OUT, "leitpraesentation-schueler-vorher.png") });
    const next = sp.locator("section.slv-guide .sv-next");
    await next.click(); await next.click(); await next.click();
    await st2.locator(".slv-lockslot.slv-new .slv-el").waitFor({ timeout: 10000 });
    ok((await st2.textContent()).includes("K7Q-M4X") && (await sp.locator("section.slv-guide [role=status]").last().textContent()).includes("Neu freigeschaltet: Feibeitsblatt „" + FB + "“ bei Station 2."),
      "mit „Nächste Folie“ bis Folie 4: das Feibeitsblatt erscheint an seiner Station (Ansage für Screenreader)");
    await sp.screenshot({ ...SHOT, path: join(OUT, "leitpraesentation-schueler-frei.png") });
    await sp.reload();
    await sp.locator("section.slv-guide .sv-frame").waitFor({ timeout: 30000 });
    await sp.waitForFunction(() => /Folie 4 von 60/.test((document.querySelector("section.slv-guide .sv-count") || {}).textContent || ""), null, { timeout: 10000 });
    ok(!(await st2.locator(".slv-locked").count()) && (await st2.textContent()).includes("K7Q-M4X"), "nach dem Neuladen: wieder Folie 4, das Feibeitsblatt bleibt freigeschaltet (nur dieses Gerät)");
    if (horizontalIssues) { const hi = await horizontalIssues(sp); ok(hi.issues.length === 0, "1024 px: nur senkrecht scrollbar" + (hi.issues.length ? " " + JSON.stringify(hi.issues.slice(0, 2)) : "")); }
    // ein anderes Gerät beginnt von vorn
    const s2 = await browser.newContext({ viewport: { width: 1024, height: 900 } }), p2 = await s2.newPage(); watch(p2, "Schüler:in 2 (Leitpräsentation)");
    await studentEnter(p2, BASE, S.code, { subject: "Politik und Wirtschaft", klass: "9D" });
    await p2.locator("section.slv-guide .sv-frame").waitFor({ timeout: 30000 });
    ok(await p2.locator("#slv-st-2 .slv-locked").count() === 1, "ein anderes Gerät beginnt von vorn – dort ist das Feibeitsblatt noch gesperrt");
    await s2.close();
    // ohne Leitpräsentation: alles wie bisher
    await T("DELETE", "/api/teacher/lessons/" + S.id + "/selbstlern/guide");
    await sp.reload();
    await sp.locator("#slv-st-2").waitFor({ timeout: 15000 });
    ok(await sp.locator("section.slv-guide").count() === 0 && (await sp.locator("#slv-st-2").textContent()).includes("K7Q-M4X"), "Leitpräsentation entfernt: keine Präsentation oben, das Feibeitsblatt sofort sichtbar");
    await sctx.close();
  } finally {
    await T("DELETE", "/api/teacher/lessons/" + S.id).catch(() => {}); await T("DELETE", "/api/teacher/lessons/" + N.id).catch(() => {});
    await T("DELETE", "/api/teacher/units/" + u.id).catch(() => {});
  }
  ok((await T("GET", "/api/teacher/units/" + u.id)).status === 404, "Test-Kurs PoWi 9D wieder gelöscht");
}
