// musterloesung.mjs – End-to-End-Prüfung von Nachtrag 63, Teil B: Musterlösung einer Selbstlern-Phase – für die Schüler:innen erst ab dem Beginn der folgenden
// Sitzung („sobald die danach folgende Sitzung startet“, Wortlaut der Lehrkraft) bzw. nach „Jetzt freigeben“. Eigener Kurs PoWi 10E mit zwei Sitzungen – S (heute,
// läuft seit 15 Minuten, wird Selbstlern-Phase) und N (morgen 10:00 Uhr) –, danach gelöscht (berührt weder Druckaufträge noch Kalender der übrigen Prüfungen).
// Geprüft: Claude legt die Musterlösung über den Connector an (add_material_pdf mit musterloesung: true); vorher sieht die Schülerin nur den Hinweis mit dem Beginn
// der nächsten Sitzung (weder Titel noch Datei, auch nicht über die Schnittstelle); Karte der Lehrkraft mit Zustand und Abzeichen in der Materialliste; beginnt N
// (Termin verschoben), steht die Musterlösung als eigene Karte unter dem Material und lässt sich herunterladen; „Jetzt freigeben“ mit Rückfrage (Fokus auf dem
// neuen Zustand); get_lesson beider Sitzungen. Bildschirmfotos 390 und 1280 px, hell und dunkel. Kurz vor Mitternacht übersprungen. Frei erfundene Inhalte.
// ctx = {browser, tp (Seite der Lehrkraft, angemeldet), BASE, T (Fetch mit Anmeldung), tool (Connector), ok, OUT, SHOT, devices, watch, html (Gestaltung), horizontalIssues}
import { join } from "node:path";
import { studentEnter } from "./student.mjs";

export async function musterloesungE2E({ browser, tp, BASE, T, tool, ok, OUT, SHOT, devices, watch = () => {}, html, horizontalIssues = null }) {
  const { addDays, fmtDay } = await import("../../public/shared.js");
  const SL = await import("../../public/selbstlern.js");
  const berlinAt = (ms) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return { date: p.year + "-" + p.month + "-" + p.day, time: p.hour + ":" + p.minute }; };
  // S läuft seit 15 Minuten; N beginnt später in derselben Lerngruppe – „begonnen“ heißt: 5 Minuten vor jetzt (nach dem Beginn von S, am selben bzw. folgenden Tag)
  if (berlinAt(Date.now() - 15 * 60e3).date !== berlinAt(Date.now() + 5 * 60e3).date) { console.log("  – übersprungen: zu nah an Mitternacht"); return; }
  const sAt = berlinAt(Date.now() - 15 * 60e3), dN = addDays(sAt.date, 1), wd = (d) => new Date(d + "T12:00:00Z").getUTCDay();
  const u = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "10E", title: "Gewaltenteilung (Musterlösung)", params: { start: sAt.date, end: dN,
    weekdays: [...new Set([sAt.date, dN].map(wd))].map((day) => ({ day, minutes: 45, time: "10:00" })) } })).data.unit;
  await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: "Gewaltenteilung (Musterlösung)", lernaufgabe: "Positionspapier" }, rows: [
    { stundenfrage: "Wer kontrolliert die Macht?", ablauf: ["Arbeitsblatt"], date: sAt.date, time: sAt.time, minutes: 45 },
    { stundenfrage: "Ist das Gericht zu mächtig?", ablauf: ["Diskussion"], date: dN, time: "10:00", minutes: 45 }] });
  const ls = (await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons;
  const S = (await T("GET", "/api/teacher/lessons/" + ls.find((l) => l.date === sAt.date).id)).data.lesson, N = ls.find((l) => l.date === dN);
  ok(!!S && !!N && S.startTime === sAt.time, "Test-Kurs PoWi 10E: Sitzung S heute " + sAt.time + " Uhr (läuft), Sitzung N morgen 10:00 Uhr");
  const nextAt = { date: dN, startTime: "10:00" }, when = fmtDay(dN) + ", 10:00 Uhr";
  try {
    // Claude (über den Connector): Arbeitsblatt der Selbstlern-Phase, Musterlösung, Umstellen
    let r = await tool("add_material_pdf", { lesson_id: S.id, bereich: "schueler", titel: "Arbeitsblatt – Gewaltenteilung", html, selbstlern: true });
    const ab = r.structuredContent.file_id;
    r = await tool("add_material_pdf", { lesson_id: S.id, bereich: "lehrkraft", titel: "Musterlösung – Gewaltenteilung", html, selbstlern: true, musterloesung: true });
    ok(r.isError && r.content[0].text.startsWith("Die Musterlösung ist für die Schüler:innen: bereich \"schueler\""), "add_material_pdf: Musterlösung nur im Bereich der Schüler:innen (klare Meldung)");
    r = await tool("add_material_pdf", { lesson_id: S.id, bereich: "schueler", titel: "Musterlösung – Gewaltenteilung", html, selbstlern: true, musterloesung: true });
    const sol = r.structuredContent.file_id;
    ok(!r.isError && r.content[0].text.includes("als Musterlösung der Selbstlern-Phase – für die Schüler:innen erst ab " + when + " (Beginn der nächsten Sitzung)"),
      "Claude legt die Musterlösung an (add_material_pdf, musterloesung: true): die Antwort nennt den Beginn der nächsten Sitzung");
    r = await tool("save_selbstlern", { lesson_id: S.id, schulportal: "**1) Selbstlern-Phase**\n- Arbeitsblatt ~~Gewaltenteilung~~ bearbeiten", stationen: [{ titel: "Arbeitsblatt", typ: "material", anleitung: "Bearbeite das Arbeitsblatt.", minuten: 40, file_id: ab }] });
    ok(!r.isError && r.content[0].text.includes("Musterlösung: „Musterlösung – Gewaltenteilung.pdf“ (file_id " + sol + ") – für die Schüler:innen erst ab " + when), "save_selbstlern nennt die Musterlösung mit Termin");

    /* ---------- vorher: Schüler:in sieht nur den Hinweis ---------- */
    const sctx = await browser.newContext({ ...devices["iPhone 13"] });
    const sp = await sctx.newPage(); watch(sp, "Schüler:in (Musterlösung)");
    ok(await studentEnter(sp, BASE, S.code, { subject: "Politik und Wirtschaft", klass: "10E" }) === "open", "Schülerin öffnet die Selbstlern-Sitzung (iPhone, 390 px)");
    const stoken = await sp.evaluate(() => localStorage.getItem("u.stoken"));
    const SA = (method, path) => fetch(BASE + path, { method, headers: { Authorization: "Bearer " + stoken } }).then(async (x) => ({ status: x.status, data: await x.json().catch(() => null) }));
    const card = sp.locator("section.card.solution");
    await card.waitFor({ timeout: 15000 });
    const waitText = "Die Musterlösung erscheint hier zu Beginn der nächsten Sitzung (" + when + ").";
    ok(await sp.locator("#sol-h").textContent() === "Musterlösung" && await card.locator(".sol-wait").textContent() === waitText && await card.locator(".item").count() === 0 &&
      !(await sp.locator("main").textContent()).includes("Musterlösung – Gewaltenteilung"), "vorher: Karte „Musterlösung“ nur mit dem Hinweis („" + waitText + "“) – kein Titel, keine Datei");
    let sv = (await SA("GET", "/api/student/lessons/" + S.id)).data;
    ok(sv.solution && sv.solution.pending === 1 && sv.solution.files.length === 0 && !JSON.stringify(sv).includes(sol) && (await SA("POST", "/api/student/files/" + sol + "/link")).status === 404,
      "vorher: die Schnittstelle liefert weder Kennung noch Titel, der Link antwortet 404");
    // auch die Reihenfolge: Material der Stationen oben im Ablaufplan, die Karte „Musterlösung“ darunter, die KI-Begriffshilfe ganz unten
    const order = await sp.evaluate(() => [...document.querySelectorAll("main > section, main > div")].map((x) => (x.matches(".slv-plan") ? "ablauf" : x.matches(".card.solution") ? "musterloesung" : x.querySelector(".kihelp") ? "begriffshilfe" : "")).filter(Boolean));
    ok(order.indexOf("ablauf") >= 0 && order.indexOf("ablauf") < order.indexOf("musterloesung") && (!order.includes("begriffshilfe") || order.indexOf("musterloesung") < order.indexOf("begriffshilfe")),
      "Karte „Musterlösung“ unter dem Material (Ablaufplan), über der KI-Begriffshilfe (" + order.join(", ") + ")");
    if (horizontalIssues) { const hi = await horizontalIssues(sp); ok(hi.issues.length === 0, "iPhone: nur senkrecht scrollbar" + (hi.issues.length ? " " + JSON.stringify(hi.issues.slice(0, 2)) : "")); }
    const dctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const dp = await dctx.newPage(); watch(dp, "Schüler:in 1280 (Musterlösung)");
    await studentEnter(dp, BASE, S.code, { subject: "Politik und Wirtschaft", klass: "10E" });
    await dp.locator("section.card.solution").waitFor({ timeout: 15000 });
    const shotStudent = async (tag) => {
      for (const [p, w] of [[sp, "390"], [dp, "1280"]]) for (const dark of [false, true]) {
        await p.emulateMedia({ colorScheme: dark ? "dark" : "light" });
        await p.locator("section.card.solution").scrollIntoViewIfNeeded();
        await p.screenshot({ ...SHOT, path: join(OUT, "musterloesung-schueler-" + tag + "-" + w + (dark ? "-dunkel" : "") + ".png") });
      }
      for (const p of [sp, dp]) await p.emulateMedia({ colorScheme: "light" });
    };
    await shotStudent("vorher");

    /* ---------- Lehrkraft: Karte und Materialliste ---------- */
    await tp.goto(BASE + "/#/lk/s/" + S.id);
    const box = tp.locator(".sl-solution");
    await box.waitFor({ timeout: 15000 });
    ok((await box.textContent()).includes("„Musterlösung – Gewaltenteilung.pdf“") && await box.locator(".sl-sol-state").textContent() === "für die Schüler:innen ab " + when + " (Beginn der nächsten Sitzung)" &&
      await box.getByRole("button", { name: "Jetzt freigeben" }).count() === 1, "Lehrkraft: Abschnitt „Musterlösung“ – „für die Schüler:innen ab " + when + " (Beginn der nächsten Sitzung)“ und „Jetzt freigeben“");
    ok(await tp.locator(".sol-badge").first().textContent() === "Musterlösung – für die Schüler:innen ab " + when && !(await tp.locator(".substitute.selbstlern").textContent()).includes("ohne Station"),
      "Materialliste: Abzeichen „Musterlösung – …“; kein „Material ohne Station“");
    const shotTeacher = async (tag) => {
      const vp = tp.viewportSize();
      for (const [w, h] of [[1280, 900], [390, 844]]) for (const dark of [false, true]) {
        await tp.setViewportSize({ width: w, height: h }); await tp.emulateMedia({ colorScheme: dark ? "dark" : "light" });
        await tp.locator(".sl-solution").scrollIntoViewIfNeeded();
        // (die mitlaufende Kopfleiste würde den oberen Rand der Karte im Bild überdecken)
        await tp.locator(".substitute.selbstlern").screenshot({ ...SHOT, style: SHOT.style + " .topbar{position:static!important}", path: join(OUT, "musterloesung-lehrkraft-" + tag + "-" + w + (dark ? "-dunkel" : "") + ".png") });
      }
      await tp.emulateMedia({ colorScheme: "light" }); await tp.setViewportSize(vp);
    };
    await shotTeacher("karte");
    let g = (await tool("get_lesson", { lesson_id: S.id })).content[0].text;
    ok(g.includes("Musterlösung: „Musterlösung – Gewaltenteilung.pdf“ (file_id " + sol + ") – für die Schüler:innen erst ab " + when + " (Beginn der nächsten Sitzung)."), "get_lesson der Selbstlern-Sitzung nennt Musterlösung und Termin");
    ok((await tool("get_lesson", { lesson_id: N.id })).content[0].text.includes("  Musterlösung dazu: „Musterlösung – Gewaltenteilung.pdf“ (file_id " + sol + ")"), "get_lesson der nächsten Sitzung nennt die Musterlösung für die Besprechung");

    /* ---------- N beginnt (Termin verschoben: vor 5 Minuten) – die Musterlösung erscheint ---------- */
    const nAt = berlinAt(Date.now() - 5 * 60e3);
    ok((await T("PATCH", "/api/teacher/lessons/" + N.id, { date: nAt.date, startTime: nAt.time })).status === 200, "nächste Sitzung N vorverlegt: begann um " + nAt.time + " Uhr");
    ok(JSON.stringify((await T("GET", "/api/teacher/lessons/" + S.id)).data.solutionNext) === JSON.stringify({ date: nAt.date, startTime: nAt.time }), "der Zeitpunkt folgt dem verschobenen Termin (beim Abruf berechnet)");
    sv = (await SA("GET", "/api/student/lessons/" + S.id)).data;
    ok(sv.solution.pending === 0 && sv.solution.files.length === 1 && sv.solution.files[0].id === sol && !sv.files.some((f) => f.id === sol) && (await SA("POST", "/api/student/files/" + sol + "/link")).status === 200,
      "nachher: als „Musterlösung“ (nicht in der Liste des Materials), Link frei");
    for (const p of [sp, dp]) { await p.reload(); await p.locator("section.card.solution .item").waitFor({ timeout: 15000 }); }
    ok(await card.locator(".item .name").textContent() === "Musterlösung – Gewaltenteilung.pdf" && await card.locator(".sol-wait").isHidden() &&
      await card.locator(".hint").textContent() === "Vergleiche deine Ergebnisse aus der Selbstlern-Phase mit der Musterlösung.", "Schülerin: Karte „Musterlösung“ mit der Datei");
    const [dl] = await Promise.all([dp.waitForEvent("download", { timeout: 15000 }), dp.locator("section.card.solution").getByRole("button", { name: "Herunterladen" }).click()]);
    ok(/\.pdf$/i.test(dl.suggestedFilename()) || dl.suggestedFilename() === "download", "Musterlösung herunterladbar (" + dl.suggestedFilename() + ")");
    await shotStudent("nachher");
    await tp.reload(); await box.waitFor({ timeout: 15000 });
    ok((await box.locator(".sl-sol-state").textContent()).startsWith("für die Schüler:innen sichtbar (seit dem Beginn der nächsten Sitzung am ") && await box.getByRole("button", { name: "Jetzt freigeben" }).count() === 0,
      "Lehrkraft: „für die Schüler:innen sichtbar“, kein Knopf mehr");

    /* ---------- „Jetzt freigeben“ (N wieder morgen – ohne Freigabe von Hand wartete die Musterlösung wieder) ---------- */
    await T("PATCH", "/api/teacher/lessons/" + N.id, { date: dN, startTime: "10:00" });
    ok((await SA("GET", "/api/student/lessons/" + S.id)).data.solution.pending === 1, "N wieder morgen: die Musterlösung wartet wieder (beim Abruf berechnet)");
    await tp.reload(); await box.waitFor({ timeout: 15000 });
    await box.getByRole("button", { name: "Jetzt freigeben" }).focus();
    await tp.keyboard.press("Enter");
    const dlg = tp.locator(".modal", { hasText: "Musterlösung jetzt freigeben?" });
    await dlg.waitFor();
    ok((await dlg.textContent()).includes("„Musterlösung – Gewaltenteilung.pdf“ ist dann sofort für die Schüler:innen sichtbar – nicht erst zu Beginn der nächsten Sitzung."), "Rückfrage vor dem Freigeben");
    await dlg.getByRole("button", { name: "Jetzt freigeben" }).click();
    await tp.locator(".toast", { hasText: "Die Musterlösung ist jetzt für die Schüler:innen sichtbar." }).waitFor({ timeout: 10000 });
    ok(await box.locator(".sl-sol-state").textContent() === "für die Schüler:innen sichtbar (von Ihnen freigegeben)" && await tp.evaluate(() => document.activeElement && document.activeElement.classList.contains("sl-sol-state")),
      "nach „Jetzt freigeben“: sichtbar (von Ihnen freigegeben), der Fokus steht auf dem neuen Zustand");
    ok(await tp.locator(".sol-badge").first().textContent() === "Musterlösung – für die Schüler:innen sichtbar", "Abzeichen in der Materialliste folgt");
    await shotTeacher("freigegeben");
    sv = (await SA("GET", "/api/student/lessons/" + S.id)).data;
    ok(sv.solution.pending === 0 && sv.solution.files[0].id === sol, "Schülerin: freigegeben, obwohl N erst morgen beginnt");
    g = (await tool("get_lesson", { lesson_id: S.id })).content[0].text;
    ok(g.includes("(file_id " + sol + ") – von der Lehrkraft freigegeben – für die Schüler:innen sichtbar."), "get_lesson: von der Lehrkraft freigegeben");
    await sctx.close(); await dctx.close();
    ok(SL.solutionRelease(nextAt, null, Date.now()).released === false, "Kontrolle: ohne Freigabe von Hand wäre sie erst morgen frei");
  } finally {
    await T("DELETE", "/api/teacher/lessons/" + S.id).catch(() => {}); await T("DELETE", "/api/teacher/lessons/" + N.id).catch(() => {});
    await T("DELETE", "/api/teacher/units/" + u.id).catch(() => {});
  }
  ok((await T("GET", "/api/teacher/units/" + u.id)).status === 404, "Test-Kurs PoWi 10E wieder gelöscht");
}
