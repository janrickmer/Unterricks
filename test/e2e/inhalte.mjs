// inhalte.mjs – End-to-End-Prüfung von Nachtrag 65 (02.12.2026): Fachbegriffe je Phase und PDF „Inhalte dieser Sitzung“ (Gymnasium). Eigener Kurs PoWi 9F mit zwei
// Sitzungen – S (heute, begann vor 89 Minuten, 90 Minuten lang: die Karteikarten sind schon sichtbar) und N (morgen) –, danach gelöscht.
// Geprüft: Claude (Connector) speichert Schulportal-Eintrag, Fachbegriffe mit Stelle (phase/stichpunkt) und Phasentexte; die Lehrkraft setzt den Zwischenstopp vor Phase 3
// (wie „Zwischenstopp einfügen“ bzw. aus der Präsentation – PUT …/portal); Unterricks druckt „Inhalte dieser Sitzung“ mit den Texten der Phasen 1 und 2 (nicht der offenen
// Phase 3); die Schülerin am iPhone sieht nur die Begriffe erreichter Stellen und direkt unter der Präsentation die Karte „Inhalte dieser Sitzung“ (nicht im Material);
// die Karte der Lehrkraft zeigt den Stand; get_lesson der nächsten Sitzung nennt die Begriffe der nicht geschafften Phase. Danach: Zwischenstopp entfernt und die Sitzung vorbei
// (Beginn vorverlegt) → der erste Abruf erstellt die PDF mit allen Phasen; alle Begriffe sichtbar. Bildschirmfotos 390 und 1280 px, hell und dunkel. Frei erfundene Inhalte.
// ctx = {browser, tp (Seite der Lehrkraft, angemeldet), BASE, T (Fetch mit Anmeldung), tool (Connector), ok, OUT, SHOT, devices, watch, horizontalIssues}
import { join } from "node:path";
import { studentEnter } from "./student.mjs";

export const INHALTE_PORTAL = "**1) Einstieg**\n- Karikatur ~~Wer hat die Macht?~~ beschreiben\n\n**2) Partnerarbeit**\n- Arbeitsblatt ~~Gewaltenteilung~~ bearbeiten\n- Ergebnisse im Plenum besprechen\n\n" +
  "**3) Diskussion**\n- Ist das Bundesverfassungsgericht zu mächtig?";
const TEXTE = [{ phase: 1, ueberschrift: "Warum Macht kontrolliert werden muss", text: "An der Karikatur hast du gesehen: Wer zu viel Macht hat, kann sie missbrauchen. Deshalb braucht ein Staat Regeln, die Macht begrenzen." },
  { phase: 2, text: "Du weißt jetzt, was Gewaltenteilung ist: Gesetzgebung (Legislative), Regierung (Exekutive) und Gerichte (Judikative) sind getrennt.\n\nSie kontrollieren sich gegenseitig, damit niemand allein bestimmen kann." },
  { phase: 3, text: "OFFENER-TEXT: In der Diskussion hast du Argumente gesammelt, ob das Bundesverfassungsgericht zu mächtig ist." }];
const BEGRIFFE = [{ begriff: "Macht", definition: "Die Möglichkeit, den eigenen Willen gegen andere durchzusetzen.", phase: 1, stichpunkt: 1 },
  { begriff: "Gewaltenteilung", definition: "Die Staatsgewalt ist auf drei Gewalten verteilt, die sich kontrollieren.", phase: 2, stichpunkt: 1 },
  { begriff: "Judikative", definition: "Die rechtsprechende Gewalt – die unabhängigen Gerichte.", phase: 2, stichpunkt: 2 },
  { begriff: "Verfassungsgericht", definition: "Gericht, das prüft, ob Gesetze mit dem Grundgesetz vereinbar sind.", phase: 3 }];

export async function inhalteE2E({ browser, tp, BASE, T, tool, ok, OUT, SHOT, devices, watch = () => {}, horizontalIssues = null }) {
  const { addDays, insertStop } = await import("../../public/shared.js");
  const berlinAt = (ms) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return { date: p.year + "-" + p.month + "-" + p.day, time: p.hour + ":" + p.minute }; };
  if (berlinAt(Date.now() - 125 * 60e3).date !== berlinAt(Date.now() + 5 * 60e3).date) { console.log("  – übersprungen: zu nah an Mitternacht"); return; }
  const sAt = berlinAt(Date.now() - 89 * 60e3), dN = addDays(sAt.date, 1), wd = (d) => new Date(d + "T12:00:00Z").getUTCDay();
  const u = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "9F", title: "Gewaltenteilung (Inhalte)", params: { start: sAt.date, end: dN,
    weekdays: [...new Set([sAt.date, dN].map(wd))].map((day) => ({ day, minutes: 90, time: "10:00" })) } })).data.unit;
  await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: "Gewaltenteilung (Inhalte)", lernaufgabe: "Positionspapier" }, rows: [
    { stundenfrage: "Wer kontrolliert die Macht?", ablauf: ["Karikatur", "Arbeitsblatt", "Diskussion"], date: sAt.date, time: sAt.time, minutes: 90 },
    { stundenfrage: "Ist das Gericht zu mächtig?", ablauf: ["Diskussion"], date: dN, time: "10:00", minutes: 90 }] });
  const ls = (await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons;
  const S = (await T("GET", "/api/teacher/lessons/" + ls.find((l) => l.date === sAt.date).id)).data.lesson, N = ls.find((l) => l.date === dN);
  ok(!!S && !!N && S.startTime === sAt.time, "Test-Kurs PoWi 9F: Sitzung S heute seit " + sAt.time + " Uhr (90 Minuten, Karteikarten schon sichtbar), Sitzung N morgen");
  const inhalteFile = async () => ((await T("GET", "/api/teacher/lessons/" + S.id)).data.files || []).find((f) => f.source === "inhalte") || null;
  const waitPrinted = async (want) => { for (let i = 0; i < 60; i++) { const f = await inhalteFile(); if (f && f.status === "ready" && !(f.design && f.design.outdated)) { const h = (await T("GET", "/api/teacher/files/" + f.id + "/html")).data.html; if (want(h)) return { f, html: h }; } await new Promise((r) => setTimeout(r, 500)); } return { f: await inhalteFile(), html: "" }; };
  try {
    /* ---------- Claude plant (Connector) ---------- */
    let r = await tool("save_schulportal_entry", { lesson_id: S.id, text: INHALTE_PORTAL });
    ok(!r.isError, "Schulportal-Eintrag gespeichert");
    r = await tool("update_lesson", { lesson_id: S.id, fachbegriffe: BEGRIFFE });
    ok(!r.isError && r.content[0].text.includes("Stellen: Macht → Phase 1 · Stichpunkt 1; Gewaltenteilung → Phase 2 · Stichpunkt 1; Judikative → Phase 2 · Stichpunkt 2; Verfassungsgericht → Phase 3."),
      "Fachbegriffe mit Stelle im Unterricht gespeichert (Antwort nennt die Stellen)");
    r = await tool("update_lesson", { lesson_id: S.id, fachbegriffe: [{ ...BEGRIFFE[0], phase: 7 }, ...BEGRIFFE.slice(1)] });
    ok(r.isError && r.content[0].text.includes("Fachbegriff 1 („Macht“): Phase 7 gibt es im Schulportal-Eintrag nicht (dort: 1, 2, 3)."), "Stelle, die es nicht gibt: abgelehnt, nichts gespeichert");
    r = await tool("save_phasentexte", { lesson_id: S.id, phasen: TEXTE });
    ok(!r.isError && r.content[0].text === "Phasentexte gespeichert: 3 Phasen (1, 2, 3). Die PDF „Inhalte dieser Sitzung“ entsteht am Zwischenstopp – ohne Zwischenstopp nach dem Ende der Sitzung (dann mit allen Phasen).",
      "Phasentexte gespeichert – noch keine PDF (die Sitzung läuft, kein Zwischenstopp)");
    ok(!(await inhalteFile()), "noch keine Datei „Inhalte dieser Sitzung“");

    /* ---------- Zwischenstopp vor Phase 3 (Lehrkraft bzw. Präsentation) ---------- */
    const cur = (await T("GET", "/api/teacher/lessons/" + S.id)).data.lesson;
    const lines = cur.portal.split("\n"), stopped = insertStop(cur.portal, lines.findIndex((l) => l.startsWith("**3)"))).text;
    ok((await T("PUT", "/api/teacher/lessons/" + S.id + "/portal", { text: stopped, baseVersion: cur.portalVersion })).status === 200, "Zwischenstopp vor „3) Diskussion“ gesetzt");
    let { f, html } = await waitPrinted((h) => h.includes("Gewaltenteilung"));
    ok(!!f && f.status === "ready" && f.name === "Inhalte dieser Sitzung.pdf" && f.area === "student", "PDF „Inhalte dieser Sitzung“ gedruckt (Bereich der Schüler:innen)");
    ok(html.includes("Warum Macht kontrolliert werden muss") && html.includes("Sie kontrollieren sich gegenseitig") && !html.includes("OFFENER-TEXT"), "darin die Texte der Phasen 1 und 2 – nicht der offenen Phase 3");
    const fid = f.id;

    /* ---------- Schülerin am iPhone ---------- */
    const sctx = await browser.newContext({ ...devices["iPhone 13"] });
    const sp = await sctx.newPage(); watch(sp, "Schüler:in (Inhalte)");
    ok(await studentEnter(sp, BASE, S.code, { subject: "Politik und Wirtschaft", klass: "9F" }) === "open", "Schülerin öffnet die Sitzung (iPhone, 390 px)");
    const stoken = await sp.evaluate(() => localStorage.getItem("u.stoken"));
    const SA = (method, path) => fetch(BASE + path, { method, headers: { Authorization: "Bearer " + stoken } }).then(async (x) => ({ status: x.status, data: await x.json().catch(() => null) }));
    const box = sp.locator("section.card.contentsbox");
    await box.waitFor({ timeout: 15000 });
    ok(await sp.locator("#contents-sh").textContent() === "Inhalte dieser Sitzung" && await box.locator(".item .name").textContent() === "Inhalte dieser Sitzung.pdf", "Karte „Inhalte dieser Sitzung“ mit der PDF");
    ok(await sp.evaluate(() => { const p = document.querySelector(".presrow"), c = document.querySelector(".contentsrow"); return !!p && !!c && p.nextElementSibling === c; }), "direkt unter der Präsentation");
    ok(await sp.evaluate(() => ![...document.querySelectorAll("main .list .item .name")].some((n) => n.textContent === "Inhalte dieser Sitzung.pdf" && !n.closest(".contentsbox"))), "nicht in der Liste des Materials");
    const btn = box.getByRole("button", { name: "Herunterladen" }), bb = await btn.boundingBox();
    ok(!!bb && bb.height >= 44 - 0.5, "Knopf „Herunterladen“ mindestens 44 px hoch (" + (bb && Math.round(bb.height)) + ")");
    let sv = (await SA("GET", "/api/student/lessons/" + S.id)).data;
    ok(sv.contents && sv.contents.id === fid && !sv.files.some((x) => x.id === fid), "Schnittstelle: eigenes Feld contents, nicht in files");
    await sp.locator("#terms-s").waitFor({ timeout: 15000 });
    const termNames = async (p) => p.locator("#terms-s .tcard .tfront").allTextContents();
    let names = await termNames(sp);
    ok(names.length === 3 && names.every((x, i) => x.startsWith(["Macht", "Gewaltenteilung", "Judikative"][i])) && !(await sp.locator("main").textContent()).includes("Verfassungsgericht"),
      "Karteikarten: nur die Begriffe erreichter Stellen (Macht, Gewaltenteilung, Judikative) – „Verfassungsgericht“ (Phase 3) erscheint gar nicht");
    if (horizontalIssues) { const hi = await horizontalIssues(sp); ok(hi.issues.length === 0, "iPhone: nur senkrecht scrollbar" + (hi.issues.length ? " " + JSON.stringify(hi.issues.slice(0, 2)) : "")); }
    const [dl] = await Promise.all([sp.waitForEvent("download", { timeout: 15000 }), btn.click()]);
    ok(/\.pdf$/i.test(dl.suggestedFilename()) || dl.suggestedFilename() === "download", "PDF herunterladbar (" + dl.suggestedFilename() + ")");
    const dctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const dp = await dctx.newPage(); watch(dp, "Schüler:in 1280 (Inhalte)");
    await studentEnter(dp, BASE, S.code, { subject: "Politik und Wirtschaft", klass: "9F" });
    await dp.locator("section.card.contentsbox").waitFor({ timeout: 15000 });
    const shotStudent = async (tag) => {
      for (const [p, w] of [[sp, "390"], [dp, "1280"]]) for (const dark of [false, true]) {
        await p.emulateMedia({ colorScheme: dark ? "dark" : "light" });
        await p.locator("section.card.contentsbox").scrollIntoViewIfNeeded();
        await p.screenshot({ ...SHOT, path: join(OUT, "inhalte-schueler-" + tag + "-" + w + (dark ? "-dunkel" : "") + ".png") });
        await p.locator("#terms-s").screenshot({ ...SHOT, path: join(OUT, "inhalte-begriffe-" + tag + "-" + w + (dark ? "-dunkel" : "") + ".png") });
      }
      for (const p of [sp, dp]) await p.emulateMedia({ colorScheme: "light" });
    };
    await shotStudent("zwischenstopp");

    /* ---------- Lehrkraft: Karten auf der Sitzungsseite ---------- */
    await tp.goto(BASE + "/#/lk/s/" + S.id);
    const card = tp.locator("#contents");
    await card.waitFor({ timeout: 15000 });
    await tp.locator("#contents-pdf", { hasText: "Für die Schüler:innen sichtbar" }).waitFor({ timeout: 15000 });
    ok((await tp.locator("#contents-pdf").textContent()).startsWith("Für die Schüler:innen sichtbar mit Phasen 1 und 2 – erstellt am "), "Karte „Inhalte dieser Sitzung“: sichtbar mit Phasen 1 und 2");
    ok((await tp.locator("#contents-texts").textContent()).startsWith("Phasentexte zu Phasen 1, 2 und 3 (von Claude, ") && await card.getByRole("button", { name: "„Inhalte dieser Sitzung.pdf“ herunterladen" }).count() === 1,
      "Stand der Phasentexte und „Herunterladen“");
    ok(await tp.locator("#terms-hidden").textContent() === "Wegen des Zwischenstopps sehen die Schüler:innen diesen Begriff nicht – ihre Stelle im Unterricht wurde nicht erreicht: „Verfassungsgericht“.",
      "Karte „Fachbegriffe“: Hinweis, welcher Begriff wegen des Zwischenstopps nicht angezeigt wird");
    ok(await tp.evaluate(() => ![...document.querySelectorAll("main .item .name")].some((n) => n.textContent === "Inhalte dieser Sitzung.pdf")), "nicht in der Materialliste der Lehrkraft");
    const shotTeacher = async (tag) => {
      const vp = tp.viewportSize();
      for (const [w, hh] of [[1280, 900], [390, 844]]) for (const dark of [false, true]) {
        await tp.setViewportSize({ width: w, height: hh }); await tp.emulateMedia({ colorScheme: dark ? "dark" : "light" });
        await card.locator(".contents-more summary").scrollIntoViewIfNeeded();
        if (!(await card.locator(".contents-more").evaluate((d) => d.open))) await card.locator(".contents-more summary").click();
        await tp.locator("#contentsfold").screenshot({ ...SHOT, style: SHOT.style + " .topbar{position:static!important}", path: join(OUT, "inhalte-lehrkraft-" + tag + "-" + w + (dark ? "-dunkel" : "") + ".png") });
        await tp.locator("#termsfold").screenshot({ ...SHOT, style: SHOT.style + " .topbar{position:static!important}", path: join(OUT, "inhalte-lehrkraft-begriffe-" + tag + "-" + w + (dark ? "-dunkel" : "") + ".png") });
      }
      await tp.emulateMedia({ colorScheme: "light" }); await tp.setViewportSize(vp);
    };
    await shotTeacher("zwischenstopp");
    // Bearbeiten: die Stelle je Begriff (Auswahl aus Phasen und Stichpunkten)
    await tp.locator("#terms-edit").click();
    const sel = tp.locator("select.terms-a").first();
    ok(await sel.inputValue() === "1:1" && (await sel.locator("option").allTextContents()).includes("Stichpunkt 1: Karikatur Wer hat die Macht? beschreiben"), "Bearbeiten: Stelle je Begriff zur Auswahl");
    await tp.locator("#terms-form").getByRole("button", { name: "Abbrechen" }).click();
    // Weitergabe an die nächste Stunde
    const g = (await tool("get_lesson", { lesson_id: N.id })).content[0].text;
    ok(g.includes("Fachbegriffe der nicht geschafften Phasen (den Schüler:innen noch nicht gezeigt): Verfassungsgericht (Phase 3)"), "get_lesson der nächsten Sitzung nennt die Begriffe der nicht geschafften Phase");

    /* ---------- Zwischenstopp entfernt, Sitzung vorbei → alle Phasen ---------- */
    const cur2 = (await T("GET", "/api/teacher/lessons/" + S.id)).data.lesson;
    await T("PUT", "/api/teacher/lessons/" + S.id + "/portal", { text: INHALTE_PORTAL, baseVersion: cur2.portalVersion });
    const ended = berlinAt(Date.now() - 120 * 60e3);
    ok((await T("PATCH", "/api/teacher/lessons/" + S.id, { startTime: ended.time })).status === 200, "Beginn vorverlegt: die Sitzung ist vorbei, kein Zwischenstopp");
    ({ f, html } = await waitPrinted((h) => h.includes("OFFENER-TEXT")));
    ok(!!f && f.id === fid && html.includes("OFFENER-TEXT") && html.includes("Warum Macht kontrolliert werden muss"), "nach dem Ende: dieselbe Datei neu gedruckt – mit allen Phasen");
    ok(((await T("GET", "/api/teacher/lessons/" + S.id)).data.files || []).filter((x) => x.source === "inhalte").length === 1, "nie zwei Dateien");
    await sp.reload(); await sp.locator("#terms-s").waitFor({ timeout: 15000 });
    names = await termNames(sp);
    ok(names.length === 4, "ohne Zwischenstopp: alle vier Karteikarten");
    await dp.reload(); await dp.locator("section.card.contentsbox").waitFor({ timeout: 15000 });
    await shotStudent("ende");
    await sctx.close(); await dctx.close();
  } finally {
    await T("DELETE", "/api/teacher/lessons/" + S.id).catch(() => {}); await T("DELETE", "/api/teacher/lessons/" + N.id).catch(() => {});
    await T("DELETE", "/api/teacher/units/" + u.id).catch(() => {});
  }
  ok((await T("GET", "/api/teacher/units/" + u.id)).status === 404, "Test-Kurs PoWi 9F wieder gelöscht");
}
