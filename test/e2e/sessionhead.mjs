// sessionhead.mjs – End-to-End-Prüfung der Nachträge 50, 51 und 53 (Wünsche der Lehrkraft vom 29.11.2026) im echten Browser:
// Sitzungsseite mit echtem Zu- und Aufklappen (ohne die Testhilfe OPEN_FOLDS), To-Do-Liste, Sitzungslink, Schulportal-Fenster nach dem Kopieren zu;
// Startseite mit zugeklappten Druckaufträgen; Freigabe-Link für eine Kollegin (anlegen, ansehen ohne Ideen und Codes, Datei herunterladen, deaktivieren);
// bei den Schüler:innen „Bisherige Unterrichtssitzungen zu diesem Thema auf Unterricks“; Seite der Lerngruppe mit zwei Einheiten (Nachtrag 57).
import { join } from "node:path";
import { studentEnter } from "./student.mjs";

export async function sessionHeadE2E({ browser, BASE, T, tStore, lessonId, lesson0, ok, OUT, SHOT, watch }) {
  const seed = (s) => { if (!sessionStorage.getItem("x")) { for (const [k, v] of Object.entries(JSON.parse(s))) localStorage.setItem(k, v); sessionStorage.setItem("x", "1"); } };
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, realFolds: true });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  await ctx.addInitScript(seed, tStore);
  const p = await ctx.newPage(); watch(p, "Lehrkraft (echtes Zuklappen)");

  /* ---------- Sitzungsseite (Nachtrag 53) ---------- */
  await p.goto(BASE + "/#/lk/s/" + lessonId);
  await p.locator("#claudeplan").waitFor({ timeout: 15000 });
  await p.waitForTimeout(800);
  const st = await p.evaluate(() => {
    const d = (id) => { const e = document.getElementById(id); return e ? e.open : null; };
    const top = document.querySelector(".session-head");
    return { plan: d("claudeplan"), planH: (document.querySelector("#claudeplan > summary h2") || {}).textContent, unit: d("unitfold"), terms: d("termsfold"), backup: d("backupfold"),
      todo: !!top && !!top.querySelector("#inclass-bar") && !!top.querySelector("#todo"), link: (document.querySelector("#sesslink") || {}).value || "",
      order: ["unitfold", "termsfold", "backupfold"].map((id) => { const e = document.getElementById(id); return e ? [...e.parentNode.children].indexOf(e) : -1; }),
      codeTop: (() => { const c = document.querySelector(".codecard"), s = document.querySelector("#tsum"); return !!c && !!s && Math.abs(c.getBoundingClientRect().top - s.getBoundingClientRect().top) < 40; })() };
  });
  ok(st.plan === false && st.planH === "Stunde mit Claude ändern", "geplante Sitzung: „Stunde mit Claude ändern“ zugeklappt (" + st.planH + ")");
  ok(st.unit === false && st.terms === false && st.backup === false && st.order[0] < st.order[1] && st.order[1] < st.order[2],
    "Unterrichtseinheit, Fachbegriffe und Backup zugeklappt, in dieser Reihenfolge unten");
  ok(st.todo && st.codeTop, "oben: „Ich bin jetzt im Unterricht“ mit To-Do-Liste; Zusammenfassung und Sitzungscode nebeneinander");
  ok(st.link === "https://unterricks.janrickmer.de/#/schueler/code/" + lesson0.code, "Sitzungscode-Feld mit Sitzungslink (" + st.link + ")");
  // Prompt „Stunde mit Claude ändern“: bisherige Planung, Claude fragt zuerst, was sich ändern soll
  await p.locator("#claudeplan > summary").click();
  await p.getByRole("button", { name: "Stunde mit Claude ändern" }).click();
  const lm = p.locator(".modal", { hasText: "Welches Sprachmodell?" });
  await lm.waitFor(); await lm.getByRole("button", { name: "Prompt kopieren" }).click();
  const prompt = await p.evaluate(() => navigator.clipboard.readText());
  await lm.locator("header").getByRole("button", { name: "Schließen" }).click();
  ok(prompt.includes("## Bisherige Planung dieser Sitzung (Schulportal-Eintrag)") && prompt.includes("Frage mich dann zuerst, was genau an dieser Planung umgeplant werden soll"),
    "Prompt „Stunde mit Claude ändern“ enthält die bisherige Planung und lässt Claude zuerst fragen, was umgeplant werden soll");
  // Schulportal-Eintrag kopieren → beim nächsten Öffnen zugeklappt
  if (!(await p.locator("#portalhw").evaluate((e) => e.open))) await p.locator("#portalhw > summary").click();
  await p.locator("#portalhw").getByRole("button", { name: "Eintrag kopieren" }).click();
  await p.locator(".toast", { hasText: "Eintrag kopiert" }).waitFor({ timeout: 10000 });
  await p.waitForTimeout(800);
  await p.reload(); await p.locator("#portalhw").waitFor({ timeout: 15000 }); await p.waitForTimeout(800);
  ok(await p.locator("#portalhw").evaluate((e) => e.open) === false, "Schulportal-Eintrag schon kopiert: „Schulportal-Eintrag und Hausaufgabe“ zugeklappt");
  await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ ...SHOT, path: join(OUT, "lehrkraft-sitzung-neu.png"), fullPage: true });

  /* ---------- Startseite: Druckaufträge zugeklappt (Nachtrag 53) ---------- */
  await p.goto(BASE + "/#/lk"); await p.locator("#pn-toggle").waitFor({ timeout: 15000 });
  ok(await p.locator("#pn-toggle").getAttribute("aria-expanded") === "false" && await p.locator("#pn-fold").isHidden(), "Startseite: Druckaufträge zugeklappt");
  await p.locator("#pn-toggle").click();
  ok(await p.locator("#pn-toggle").getAttribute("aria-expanded") === "true" && await p.locator("#pn-fold").isVisible(), "… „Aufklappen“ zeigt die Liste");

  /* ---------- Freigabe-Link für eine Kollegin (Nachtrag 51) ---------- */
  await p.goto(BASE + "/#/lk/s/" + lessonId); await p.locator("#lessondocs").waitFor({ timeout: 15000 });
  await p.locator("#lessondocs").getByRole("button", { name: "Per Link mit Kolleg:in teilen" }).click();
  const dlg = p.locator(".modal", { hasText: "Bisher erstellte Links" });
  await dlg.waitFor();
  await dlg.locator("#kl-name").fill("Frau Beispiel");
  await dlg.locator("#kl-create").click();
  await dlg.locator(".kl-who", { hasText: "Frau Beispiel" }).waitFor({ timeout: 10000 });
  const klUrl = await dlg.locator(".kl-url").first().inputValue();
  ok(/^https:\/\/unterricks\.janrickmer\.de\/#\/kollegium\/[A-Za-z0-9_-]{32}$/.test(klUrl) && (await p.evaluate(() => navigator.clipboard.readText())) === klUrl, "Link für „Frau Beispiel“ erstellt und kopiert");
  await dlg.screenshot({ ...SHOT, path: join(OUT, "lehrkraft-kollegium-dialog.png") });
  await dlg.locator("header").getByRole("button", { name: "Schließen" }).click();
  const kctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const kp = await kctx.newPage(); watch(kp, "Kollegin");
  await kp.goto(klUrl.replace("https://unterricks.janrickmer.de", BASE));
  await kp.locator("main.colleague h1").waitFor({ timeout: 15000 });
  const kt = await kp.locator("main").textContent();
  ok(kt.includes("Geteilt für Frau Beispiel") && kt.includes("Schulportal-Eintrag (Verlaufsplan)") && !kt.includes(lesson0.code) && !kt.includes(lesson0.code.slice(0, 3) + "-" + lesson0.code.slice(3))
    && !kt.includes("Planungsverlauf") && !kt.includes("Ideen und Wünsche"), "Kollegin: Planung ohne Sitzungscode, Ideen und Planungsverlauf");
  const dlBtn = kp.locator("button.kl-dl").first();
  if (await dlBtn.count()) {
    const [dl] = await Promise.all([kp.waitForEvent("download", { timeout: 15000 }), dlBtn.click()]);
    ok(!!(await dl.suggestedFilename()), "Kollegin: Datei herunterladen (" + await dl.suggestedFilename() + ")");
  } else ok(false, "Kollegin: keine Datei zum Herunterladen gefunden");
  await kp.screenshot({ ...SHOT, path: join(OUT, "kollegium-ansicht.png"), fullPage: true });
  // deaktivieren: der Link führt sofort ins Leere
  await p.locator("#lessondocs").getByRole("button", { name: "Per Link mit Kolleg:in teilen" }).click();
  await dlg.waitFor();
  await dlg.getByRole("button", { name: "Link für Frau Beispiel deaktivieren" }).click();
  await p.locator(".modal", { hasText: "Link deaktivieren?" }).getByRole("button", { name: "Deaktivieren" }).click();
  await dlg.locator(".kl-links", { hasText: "Noch keine Links." }).waitFor({ timeout: 10000 });
  await dlg.locator("header").getByRole("button", { name: "Schließen" }).click();
  await kp.reload(); await kp.locator(".notice.err").waitFor({ timeout: 15000 });
  ok((await kp.locator(".notice.err").textContent()).includes("ungültig oder wurde deaktiviert"), "deaktivierter Link: Hinweis statt Planung");
  await kctx.close();

  /* ---------- Schüler:innen: bisherige Sitzungen dieser Einheit (Nachtrag 50) ---------- */
  // eigener Kurs PoWi 10F (danach gelöscht): zwei schon begonnene Sitzungen (vor 3 Stunden, vor 10 Minuten) und eine spätere (übermorgen) – die spätere steht nie
  // in der Liste, auch nicht mit dem Testschalter DEV_IGNORE_START_GATE (der öffnet nur den Zugang); frisches iPad, Code direkt
  const berlinAt = (ms) => { const q = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return { date: q.year + "-" + q.month + "-" + q.day, time: q.hour + ":" + q.minute }; };
  const a = berlinAt(Date.now() - 3 * 3600e3), b = berlinAt(Date.now() - 10 * 60e3), c3 = berlinAt(Date.now() + 2 * 864e5);
  const wd = (d) => new Date(d + "T12:00:00Z").getUTCDay();
  const u = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "10F", title: "Wahlen (bisherige Sitzungen)", params: { start: a.date, end: c3.date,
    weekdays: [...new Set([a.date, b.date, c3.date].map(wd))].map((day) => ({ day, minutes: 45, time: "10:00" })) } })).data.unit;
  await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: "Wahlen (bisherige Sitzungen)", lernaufgabe: "Wahlplakat" }, rows: [
    { stundenfrage: "Wer darf wählen?", ablauf: ["Einstieg"], date: a.date, time: a.time, minutes: 45 },
    { stundenfrage: "Wie wird gezählt?", ablauf: ["Einstieg"], date: b.date, time: b.time, minutes: 45 },
    { stundenfrage: "Spätere Sitzung SPAETERTITEL", ablauf: ["Einstieg"], date: c3.date, time: "10:00", minutes: 45 }] });
  const ls = (await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons;
  const full = []; for (const l of ls) full.push((await T("GET", "/api/teacher/lessons/" + l.id)).data.lesson);
  const cB = full.find((l) => l.date === b.date && l.startTime === b.time), lB = cB, lC = full.find((l) => l.date === c3.date);
  ok(ls.length === 3 && !!cB && !!lC, "Test-Kurs PoWi 10F: Sitzungen um " + a.time + " und " + b.time + " Uhr (begonnen) und am " + c3.date + " (später)");
  const sctx = await browser.newContext({ viewport: { width: 1024, height: 900 } });
  const s2 = await sctx.newPage(); watch(s2, "Schüler:in (bisherige Sitzungen)");
  ok(await studentEnter(s2, BASE, cB.code, { subject: "Politik und Wirtschaft", klass: "10F" }) === "open", "Schüler:in: Sitzung über den Code geöffnet (PoWi 10F)");
  await s2.locator("details.unitsess").waitFor({ timeout: 15000 });
  const us = await s2.evaluate(() => { const d = document.querySelector("details.unitsess"), m = document.querySelector("main"); return { open: d.open, n: d.querySelectorAll("li.us-item").length,
    cur: d.querySelectorAll("li.us-item.current").length, last: m.lastElementChild === d.closest(".unitsess-holder"), text: d.textContent }; });
  ok(!us.open && us.n === 2 && us.cur === 1 && us.last && !us.text.includes("SPAETERTITEL"),
    "Schüler:in: „Bisherige Unterrichtssitzungen zu diesem Thema auf Unterricks“ ganz unten, zugeklappt, die beiden begonnenen Sitzungen (die aktuelle hervorgehoben), nie die spätere");
  const sv = await s2.evaluate(async (id) => { const t = localStorage.getItem("u.stoken"); const r = await fetch("/api/student/lessons/" + id, { headers: { Authorization: "Bearer " + t } }); return r.json(); }, lB.id);
  ok(!JSON.stringify(sv).includes(lC.id) && !JSON.stringify(sv).includes("SPAETERTITEL"), "… auch die Schnittstelle nennt die spätere Sitzung nicht");
  await sctx.close();

  /* ---------- Seite der Lerngruppe (Nachtrag 57): mehrere Einheiten aufklappbar, Link mit Auswahl der Einheit ---------- */
  // eine zweite, schon vergangene Einheit in PoWi 10F (vor 30 und vor 23 Tagen)
  const p1 = berlinAt(Date.now() - 30 * 864e5), p2 = berlinAt(Date.now() - 23 * 864e5);
  const u0 = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "10F", title: "Parteien (vergangen)", params: { start: p1.date, end: p2.date,
    weekdays: [...new Set([p1.date, p2.date].map(wd))].map((day) => ({ day, minutes: 45, time: "10:00" })) } })).data.unit;
  await T("PATCH", "/api/teacher/units/" + u0.id, { plan: { titel: "Parteien (vergangen)", lernaufgabe: "Parteiprogramm" }, rows: [
    { stundenfrage: "Was wollen Parteien?", ablauf: ["Einstieg"], date: p1.date, time: "10:00", minutes: 45 },
    { stundenfrage: "Wie finanzieren sie sich?", ablauf: ["Einstieg"], date: p2.date, time: "10:00", minutes: 45 }] });
  const ls0 = (await T("POST", "/api/teacher/units/" + u0.id + "/sessions")).data.unit.lessons;
  await p.goto(BASE + "/#/lk/klassen/" + u0.courseId);
  await p.locator("details.unit-card").nth(1).waitFor({ timeout: 15000 });
  const cards = await p.evaluate(() => [...document.querySelectorAll("details.unit-card")].map((d) => ({ t: d.querySelector("summary h3").textContent, open: d.open, cur: d.classList.contains("current") })));
  const curC = cards.find((c) => c.t === "Wahlen (bisherige Sitzungen)"), oldC = cards.find((c) => c.t === "Parteien (vergangen)");
  ok(cards.length === 2 && curC && curC.open && curC.cur && oldC && !oldC.open, "Lerngruppe mit zwei Einheiten: die laufende aufgeklappt (mit „aktuell“), die vergangene zugeklappt (" + JSON.stringify(cards) + ")");
  await p.locator("details.unit-card", { hasText: "Parteien (vergangen)" }).locator("summary").click();
  ok(await p.locator("details.unit-card", { hasText: "Parteien (vergangen)" }).evaluate((d) => d.open) && await p.locator("details.unit-card", { hasText: "Parteien (vergangen)" }).locator(".item").count() === 2,
    "… die vergangene lässt sich aufklappen (2 Sitzungen)");
  await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ ...SHOT, path: join(OUT, "lerngruppe-einheiten.png"), fullPage: true });
  await p.locator(".unitgroup-acts").getByRole("button", { name: "Per Link mit Kolleg:in teilen" }).click();
  const gd = p.locator(".modal", { hasText: "Welche Unterrichtseinheit möchten Sie teilen?" });
  await gd.waitFor();
  const checked = await gd.locator('input[name="kl-unit"]:checked').evaluate((r) => r.parentNode.textContent);
  ok(checked.startsWith("Wahlen (bisherige Sitzungen)") && checked.endsWith("– aktuell"), "Link auf der Seite der Lerngruppe: der Dialog fragt, welche Einheit – vorausgewählt die aktuelle (" + checked + ")");
  await gd.getByRole("radio", { name: /^Parteien \(vergangen\)/ }).check();
  await gd.locator("#kl-name").fill("Herr Beispiel");
  await gd.locator("#kl-create").click();
  await gd.locator(".kl-who", { hasText: "Herr Beispiel" }).waitFor({ timeout: 10000 });
  const lk = (await T("GET", "/api/teacher/colleague-links?scope=unit&id=" + u0.id)).data.links || [];
  ok(lk.length === 1 && lk[0].name === "Herr Beispiel" && ((await T("GET", "/api/teacher/colleague-links?scope=unit&id=" + u.id)).data.links || []).length === 0,
    "… der Link gehört zur gewählten Einheit („Parteien (vergangen)“), nicht zur aktuellen");
  await gd.screenshot({ ...SHOT, path: join(OUT, "lerngruppe-link-dialog.png") });
  // Ansicht der Kollegin für eine Einheit: oben die aufklappbaren Sitzungen, darunter die Angaben zur Einheit (Wunsch der Lehrkraft vom 29.11.2026)
  const uUrl = await gd.locator(".kl-url").first().inputValue();
  const uctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const up = await uctx.newPage(); watch(up, "Kollegin (Einheit)");
  await up.goto(uUrl.replace("https://unterricks.janrickmer.de", BASE));
  await up.locator("main.colleague section.kl-unit").waitFor({ timeout: 15000 });
  const order = await up.evaluate(() => [...document.querySelector("main.colleague").children].map((x) => x.matches(".kl-h2") ? "sitzungen" : x.matches("details.kl-lesson") ? "sitzung" : x.matches("section.kl-unit") ? "einheit" : x.matches("header") ? "kopf" : "?"));
  ok(JSON.stringify(order) === JSON.stringify(["kopf", "sitzungen", "sitzung", "sitzung", "einheit"]), "Kollegin, geteilte Einheit: oben die aufklappbaren Sitzungen, darunter die Angaben zur Einheit (" + order.join(", ") + ")");
  await up.screenshot({ ...SHOT, path: join(OUT, "kollegium-einheit.png"), fullPage: true });
  await uctx.close();
  await gd.locator("header").getByRole("button", { name: "Schließen" }).click();
  await ctx.close();
  for (const l of [...ls, ...ls0]) await T("DELETE", "/api/teacher/lessons/" + l.id);
  ok((await T("DELETE", "/api/teacher/units/" + u.id)).status === 200 && (await T("DELETE", "/api/teacher/units/" + u0.id)).status === 200, "Test-Kurs PoWi 10F wieder gelöscht");
}
