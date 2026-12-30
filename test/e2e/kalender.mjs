// kalender.mjs – End-to-End-Prüfung des Kalenders der Startseite (Umbau 3.H5): Sitzung und „noch nicht geplant“, Farben je Schule, Zeitachse trotz Knöpfen,
// orangefarbenes Fenster mit Download, rotes Fenster, Wochenend-Zeile, Liste (umschalten, merken, weitere anzeigen), Klick öffnet die Sitzung, iPad hoch und
// quer und Handy ohne seitliches Schieben. Eigene Klassen und Einheiten in der nächsten Woche (die Uhr der Seite steht auf deren Montag, 6:00), am Ende
// gelöscht. Alles erfunden. ctx = {browser, BASE, T (Fetch mit Anmeldung), token, storage, ok, OUT, shots, watch, horizontalIssues}
import { join } from "node:path";
import { mkdirSync, readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { berlinToday, berlinTime, addDays, mondayOf } from "../../public/shared.js";

const a4 = async (label) => { const d = await PDFDocument.create(); d.addPage([595.28, 841.89]).drawText(label, { x: 50, y: 760, size: 20 }); return Buffer.from(await d.save()); };
const short = (iso) => iso.slice(8, 10) + "." + iso.slice(5, 7) + ".";

export async function kalenderE2E({ browser, BASE, T, token, storage, ok, OUT, shots = null, watch = () => {}, horizontalIssues }) {
  if (shots) mkdirSync(shots, { recursive: true });
  const M = addDays(mondayOf(berlinToday()), 7), D = (n) => addDays(M, n);
  const made = [];
  const course = (await T("POST", "/api/teacher/gs/courses", { grade: 3, classes: ["c"], religion: true, weekdays: [{ day: 4, minutes: 45, time: "09:00" }], classSize: 20 })).data.course;
  const unit = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "8E", title: "Kalender-Einheit", params: { start: M, end: D(13), weekdays: [{ day: 1, minutes: 90, time: "08:00" }, { day: 2, minutes: 45, time: "10:00" }] } })).data.unit;
  await T("PATCH", "/api/teacher/units/" + unit.id, { plan: { titel: "Kalender-Einheit", lernaufgabe: "Lernprodukt" }, rows: [["Erster Blick", M, "08:00", 90], ["Zweiter Blick", D(1), "10:00", 45], ["Samstagstermin", D(1), "10:00", 45]].map(([t, date, time, minutes]) => ({ stundenfrage: t, ablauf: ["Einstieg"], date, time, minutes })) });
  const lessons = (await T("POST", "/api/teacher/units/" + unit.id + "/sessions")).data.unit.lessons;
  const A = lessons.find((l) => l.title === "Erster Blick").id, B = lessons.find((l) => l.title === "Zweiter Blick").id, S = lessons.find((l) => l.title === "Samstagstermin").id;
  made.push(...lessons.map((l) => l.id));
  await T("PATCH", "/api/teacher/lessons/" + S, { date: D(5), startTime: "10:00" });
  await T("PATCH", "/api/teacher/lessons/" + A, { bring: [{ item: "Bibel", note: "Zum Vorlesen." }, { item: "Kerze", note: "" }] });
  const up = await (await fetch(BASE + "/api/teacher/lessons/" + A + "/print?copies=3&duplex=0&name=" + encodeURIComponent("AB Kalender.pdf"), { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/pdf" }, body: await a4("AB Kalender") })).json();
  ok(!!(A && B && S && up.file), "Einheit PoWi 8E mit drei Sitzungen (eine am Samstag), ein Druckauftrag, zwei Gegenstände, dazu ein Grundschulkurs am Donnerstag");

  const ctxFor = async (vp, scheme = "light") => {
    const c = await browser.newContext({ viewport: vp, colorScheme: scheme, storageState: storage, acceptDownloads: true });
    await c.clock.install({ time: berlinTime(M, "06:00") });
    return c;
  };
  const shot = async (p, name, opts = {}) => p.screenshot({ path: join(shots || OUT, "kalender-" + name + ".png"), ...opts });
  const ctx = await ctxFor({ width: 1366, height: 900 }), p = await ctx.newPage(); watch(p, "Kalender");
  await p.goto(BASE + "/#/lk");
  const cal = p.locator(".weekcal"), dayOf = (i) => cal.locator(".wk-day").nth(i);
  await cal.locator(".wk-ev", { hasText: "8E" }).first().waitFor({ timeout: 20000 });
  const evA = dayOf(0).locator(".wk-ev", { hasText: "8E" }), gsEv = dayOf(3).locator(".wk-ev", { hasText: "Religion 3c" });
  ok(await evA.getAttribute("href") === "#/lk/s/" + A && await evA.locator(".wk-t").textContent() === "Erster Blick" && await dayOf(1).locator(".wk-ev", { hasText: "8E" }).getAttribute("href") === "#/lk/s/" + B,
    "Montag und Dienstag: die Sitzungen selbst, mit Titel und Link zur Sitzung");
  const color = (l) => l.evaluate((el) => getComputedStyle(el).borderLeftColor);
  ok(await evA.getAttribute("data-schule") === "gym" && await gsEv.getAttribute("data-schule") === "gs" && await color(evA) !== await color(gsEv) && await gsEv.locator(".wk-t").textContent() === "noch nicht geplant",
    "Gymnasium und Grundschule verschieden gefärbt; der Grundschul-Termin „noch nicht geplant“");
  ok((await cal.locator(".wk-weekend").textContent()).includes("Außerdem am Sa, " + short(D(5))) && await cal.locator(".wk-weekend a").getAttribute("href") === "#/lk/s/" + S, "Samstagssitzung als Zeile unter dem Raster");

  // Knöpfe je Tag
  const printBtn = dayOf(0).locator('[data-daybtn="print|' + M + '"]'), bringBtn = dayOf(0).locator('[data-daybtn="bring|' + M + '"]');
  await printBtn.waitFor({ timeout: 15000 });
  ok(await printBtn.getAttribute("aria-label") === "Druckaufträge für Montag, " + short(M) + ": 1 Datei" && await bringBtn.getAttribute("aria-label") === "Mitbringen am Montag, " + short(M) + ": 2 Gegenstände"
    && await dayOf(2).locator(".daybtn").count() === 0, "Montag: orangefarbener Knopf (1 Datei), darunter der rote (2 Gegenstände); Mittwoch ohne Knopf");
  const tops = () => p.evaluate(() => [...document.querySelectorAll(".weekcal .wk-day .wk-track")].map((t) => Math.round(t.getBoundingClientRect().top)).concat(Math.round(document.querySelector(".weekcal .wk-ax-m").getBoundingClientRect().top)));
  const t1 = await tops();
  ok(t1.length === 6 && t1.every((x) => Math.abs(x - t1[0]) <= 2), "Zeitachse: alle fünf Spuren und die Achse beginnen gleich hoch, obwohl nur Montag Knöpfe hat (" + t1.join("/") + ")");
  await shot(p, "woche-hell", { fullPage: true });
  await p.emulateMedia({ colorScheme: "dark" }); await p.waitForTimeout(200); await shot(p, "woche-dunkel", { fullPage: true }); await p.emulateMedia({ colorScheme: "light" });

  // dasselbe mit unterrichtsfreiem Band (Mittwoch): das Band ist an allen Tagen gleich hoch, die Spuren bleiben auf der Höhe der Achse
  const free = (await T("POST", "/api/teacher/free-days", { label: "Studientag", from: D(2), to: D(2), scope: "both", shift: false })).data;
  await p.reload(); await cal.locator(".wk-fband").first().waitFor({ timeout: 20000 }); await printBtn.waitFor({ timeout: 15000 }); await p.waitForTimeout(500);
  const t2 = await tops();
  ok(t2.length === 6 && t2.every((x) => Math.abs(x - t2[0]) <= 2) && t2[0] > t1[0], "Zeitachse auch mit Band und Knöpfen: alle Spuren und die Achse gleich hoch (" + t2.join("/") + ")");
  for (const f of free.freeDays || []) if (f.label === "Studientag") await T("DELETE", "/api/teacher/free-days/" + f.id);
  await p.reload(); await printBtn.waitFor({ timeout: 20000 });

  // orangefarbenes Fenster mit Download
  await printBtn.click();
  const dlg = p.locator(".modal");
  await dlg.locator(".pn-row").first().waitFor({ timeout: 15000 });
  const down = p.waitForEvent("download", { timeout: 20000 });
  await dlg.locator(".pn-row .pn-dl").first().click();
  const file = await down;
  ok(/AB Kalender\.pdf$/.test(file.suggestedFilename()) && (await dlg.locator("h2").first().textContent()).startsWith("Druckaufträge für"), "Fenster „Druckaufträge für …“: Datei heruntergeladen (" + file.suggestedFilename() + ")");
  const zipDown = p.waitForEvent("download", { timeout: 30000 });
  await dlg.getByRole("button", { name: "Alle Dateien herunterladen" }).click();
  const zip = await zipDown;
  // Chromium dieser Testumgebung speichert Namen mit Umlauten („Druckaufträge - …“) als „download“ – deshalb zählt der Inhalt
  const zipBytes = readFileSync(await zip.path());
  ok(zipBytes.subarray(0, 2).toString() === "PK" && zipBytes.includes("AB Kalender.pdf"), "Fenster: „Alle Dateien herunterladen“ als ZIP mit der Datei (" + zip.suggestedFilename() + ")");
  await p.waitForTimeout(700); await shot(p, "fenster-druck");
  await p.keyboard.press("Escape"); await dlg.waitFor({ state: "detached", timeout: 5000 });
  ok(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-daybtn")) === "print|" + M, "Esc schließt, Fokus wieder auf dem Knopf des Tages");

  // rotes Fenster
  await bringBtn.click();
  await dlg.locator(".dw-s").first().waitFor({ timeout: 15000 });
  ok((await dlg.locator(".dw-h a").first().getAttribute("href")) === "#/lk/s/" + A && JSON.stringify(await dlg.locator(".dw-items strong").allTextContents()) === JSON.stringify(["Bibel", "Kerze"]), "rotes Fenster: Sitzung mit Link und ihre Gegenstände");
  await p.waitForTimeout(700); await shot(p, "fenster-rucksack");
  await dlg.getByRole("button", { name: "Schließen" }).click(); await dlg.waitFor({ state: "detached", timeout: 5000 });

  // Klick öffnet die Sitzung
  await evA.click(); await p.waitForURL(new RegExp("#/lk/s/" + A + "$"));
  ok(true, "Klick auf den Eintrag öffnet die Sitzung");

  // Liste
  await p.goto(BASE + "/#/lk"); await cal.locator(".wk-mode").click();
  await cal.locator(".dl-ev").first().waitFor({ timeout: 10000 });
  ok(await cal.locator("h2").textContent() === "Ihre Sitzungen" && await cal.locator(".wk-mode").getAttribute("aria-label") === "Als Wochenkalender anzeigen"
    && await cal.locator('.dl-ev[href="#/lk/s/' + A + '"]').count() === 1 && await cal.locator('.dl-ev[href="#/lk/s/' + S + '"]').count() === 1
    && await p.evaluate(() => document.activeElement && document.activeElement.classList.contains("wk-mode")), "Liste: „Ihre Sitzungen“ mit den Sitzungen (auch Samstag), Fokus bleibt auf dem Knopf");
  const heights = await cal.locator(".dl-ev").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  ok(heights.every((h) => h >= 44), "Zeilen der Liste mindestens 44 px hoch");
  await cal.locator(".dl-more").click(); await p.waitForTimeout(200);
  ok(await p.evaluate(() => document.activeElement && document.activeElement.classList.contains("dl-h")), "„Weitere anzeigen“: Fokus am ersten neuen Tag");
  await shot(p, "liste", { fullPage: true });
  await p.reload(); await cal.locator(".dl-ev").first().waitFor({ timeout: 20000 });
  ok(await cal.locator("h2").textContent() === "Ihre Sitzungen", "die Wahl „Liste“ bleibt nach dem Neuladen");
  await cal.locator(".wk-mode").click(); await cal.locator(".wk-grid").waitFor({ timeout: 10000 });
  await ctx.close();

  // iPad hoch und quer, Handy: ohne seitliches Schieben, Knöpfe groß genug
  for (const [name, w, h] of [["ipad-hoch", 820, 1180], ["ipad-quer", 1180, 820], ["handy", 390, 844]]) {
    const c = await ctxFor({ width: w, height: h }), q = await c.newPage(); watch(q, "Kalender " + name);
    await q.goto(BASE + "/#/lk"); await q.locator(".weekcal .daybtn").first().waitFor({ timeout: 20000 }); await q.waitForTimeout(300);
    const sizes = await q.locator(".weekcal .daybtn").evaluateAll((els) => els.map((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height]));
    const hi = (await horizontalIssues(q)).issues;
    ok(!hi.length && sizes.every(([bw, bh]) => bw >= 44 && bh >= 44), name + " (" + w + " px): ohne seitliches Schieben, Knöpfe mindestens 44 px" + (hi.length ? " – " + JSON.stringify(hi).slice(0, 200) : "") + " " + JSON.stringify(sizes));
    await shot(q, name, { fullPage: true });
    await c.close();
  }

  for (const id of made) await T("DELETE", "/api/teacher/lessons/" + id);
  await T("DELETE", "/api/teacher/units/" + unit.id);
  await T("DELETE", "/api/teacher/gs/courses/" + course.id);
}
