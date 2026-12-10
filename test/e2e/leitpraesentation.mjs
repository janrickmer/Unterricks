// leitpraesentation.mjs – End-to-End-Prüfung von Nachtrag 75 (Wunsch der Lehrkraft vom 10.12.2026): Selbstlern-Phase mit Leitpräsentation und Erklärmedium.
// Eigener Kurs PoWi 9D mit zwei Sitzungen – S (heute, läuft seit 15 Minuten, wird Selbstlern-Phase) und N (morgen) –, danach gelöscht.
// Geprüft: Claude stellt über den Connector um (Station erklaermedium ohne Datei, Feibeitsblatt, Arbeitsauftrag) – die Antwort nennt, was noch hochzuladen ist;
// die Lehrkraft lädt in der Karte die Leitpräsentation hoch (PDF mit echtem Text, im Browser gelesen) – die Karte zeigt, ab welcher Folie das Feibeitsblatt
// erscheint – und je Station ein Erklärmedium (WAV, Bytes geprüft). Die Schülerin sieht die Leitpräsentation ganz oben, das Feibeitsblatt gesperrt (auch nicht
// unter „Weiteres Material“, samt Notfall-PDF), den Player mit KI-Kennzeichnung (Range-Anfrage 206); mit „Nächste Folie“ bis zur Arbeitsfolie wird das Blatt
// freigeschaltet (Ansage), nach dem Neuladen bleibt der Fortschritt; ohne Leitpräsentation ist es sofort da. Bildschirmfotos 1024 px. Frei erfundene Inhalte.
import { join } from "node:path";
import { writeFileSync } from "node:fs";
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
    const slide = (body) => "<section>" + body + "</section>";
    const gp = await browser.newPage();
    await gp.setContent("<!doctype html><html lang=de><meta charset=utf-8><style>@page{size:1280px 720px;margin:0}body{margin:0;font:40px/1.3 sans-serif}section{height:720px;padding:60px;box-sizing:border-box;page-break-after:always}" +
      ".back{color:#c00000;font-weight:700}</style>" +
      slide("<h1>Warum steigen die Preise?</h1><p>Heute: Station 1 Erklär-Podcast · Station 2 Feibeitsblatt · Station 3 Schaubild</p>") +
      slide("<h1>Station 1: Erklär-Podcast</h1><p>Hör dir unten den Erklär-Podcast an.</p><p class=back>Danach: Komm zurück zu dieser Präsentation und klicke weiter.</p>") +
      slide("<h1>Station 2</h1><p>Bearbeite jetzt Aufgabe 1 bis 3 im Feibeitsblatt „" + FB + "“ (unten auf dieser Seite).</p><p class=back>Danach: Komm zurück zu dieser Präsentation und klicke weiter.</p>") +
      slide("<h1>Station 3: Schaubild</h1><p>Zeichne den Kreislauf in dein Heft.</p>") + slide("<h1>Geschafft!</h1><p>Erledige alles bis zur nächsten Stunde.</p>") + "</html>");
    const pdfPath = join(OUT, "leitpraesentation.pdf");
    writeFileSync(pdfPath, await gp.pdf({ width: "1280px", height: "720px", printBackground: true }));
    await gp.close();
    await tp.goto(BASE + "/#/lk/s/" + S.id);
    const g = tp.locator(".sl-guide");
    await g.waitFor({ timeout: 15000 });
    ok((await g.textContent()).includes("Noch keine Leitpräsentation") && await g.getByRole("button", { name: "Leitpräsentation mit Claude erstellen" }).count() === 1,
      "Karte: Abschnitt „Leitpräsentation“ – noch keine, Knopf „Leitpräsentation mit Claude erstellen“");
    await g.locator("input[type=file]").setInputFiles(pdfPath);
    await tp.locator(".sl-locks").waitFor({ timeout: 30000 });
    const lockText = await tp.locator(".sl-locks").textContent();
    ok(lockText.includes("Station 2 („" + FB + "“): erscheint ab Folie 3") && (await tp.locator(".sl-guide").textContent()).includes("„leitpraesentation.pdf“ – 5 Folien"),
      "Lehrkraft lädt die Leitpräsentation hoch: 5 Folien, das Feibeitsblatt erscheint ab Folie 3 (die Übersicht auf Folie 1 nennt nur „Feibeitsblatt“) – " + lockText);
    ok(await tp.evaluate(() => document.activeElement && document.activeElement.id === "sl-guide-h"), "Fokus danach auf der Überschrift des Abschnitts");
    // ein WAV (1 s Stille) als Erklär-Podcast
    const wav = Buffer.alloc(44 + 8000); wav.write("RIFF", 0); wav.writeUInt32LE(36 + 8000, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(8000, 40); wav.fill(128, 44);
    await tp.locator(".sl-media input[type=file]").setInputFiles({ name: "erklaer-podcast.wav", mimeType: "audio/wav", buffer: wav });
    await tp.locator(".sl-media", { hasText: "„erklaer-podcast.wav“ (Audio" }).waitFor({ timeout: 30000 });
    ok(true, "Lehrkraft lädt den Erklär-Podcast an Station 1 hoch (WAV)");
    await tp.locator(".substitute.selbstlern").screenshot({ ...SHOT, path: join(OUT, "leitpraesentation-karte.png") });
    let gl = (await tool("get_lesson", { lesson_id: S.id })).content[0].text;
    ok(gl.includes("Leitpräsentation: „leitpraesentation.pdf“") && gl.includes("K7Q-M4X ab Folie 3"), "get_lesson: Leitpräsentation und Folie des Feibeitsblatts");

    /* ---------- Schülerin: Leitpräsentation oben, Feibeitsblatt erst ab Folie 3 ---------- */
    const sctx = await browser.newContext({ viewport: { width: 1024, height: 900 } });
    const sp = await sctx.newPage(); watch(sp, "Schüler:in (Leitpräsentation)");
    ok(await studentEnter(sp, BASE, S.code, { subject: "Politik und Wirtschaft", klass: "9D" }) === "open", "Schülerin öffnet die Selbstlern-Sitzung (1024 px)");
    await sp.locator("section.slv-guide .sv-frame").waitFor({ timeout: 30000 });
    const order = await sp.evaluate(() => [...document.querySelectorAll("main section.card")].map((x) => x.className).slice(0, 3).join(" | "));
    ok(/slv-guide/.test(order.split(" | ")[0]), "die Leitpräsentation steht ganz oben (" + order + ")");
    const st2 = sp.locator("#slv-st-2");
    ok(await st2.locator(".slv-locked").textContent() === "Dieses Feibeitsblatt erscheint, sobald dich die Präsentation oben dorthin schickt (Folie 3)." &&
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
    await next.click(); await next.click();
    await st2.locator(".slv-lockslot.slv-new .slv-el").waitFor({ timeout: 10000 });
    ok((await st2.textContent()).includes("K7Q-M4X") && (await sp.locator("section.slv-guide [role=status]").last().textContent()).includes("Neu freigeschaltet: Feibeitsblatt „" + FB + "“ bei Station 2."),
      "mit „Nächste Folie“ bis Folie 3: das Feibeitsblatt erscheint an seiner Station (Ansage für Screenreader)");
    await sp.screenshot({ ...SHOT, path: join(OUT, "leitpraesentation-schueler-frei.png") });
    await sp.reload();
    await sp.locator("section.slv-guide .sv-frame").waitFor({ timeout: 30000 });
    await sp.waitForFunction(() => /Folie 3 von 5/.test((document.querySelector("section.slv-guide .sv-count") || {}).textContent || ""), null, { timeout: 10000 });
    ok(!(await st2.locator(".slv-locked").count()) && (await st2.textContent()).includes("K7Q-M4X"), "nach dem Neuladen: wieder Folie 3, das Feibeitsblatt bleibt freigeschaltet (nur dieses Gerät)");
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
