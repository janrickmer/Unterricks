// ausfall.mjs – End-to-End-Prüfung „Bei jedem Ausfall nachfragen“ (Umbau 3.H4, Teil B; docs/umbau/DATENMODELL.md 7), beide Schulen, alle drei Antworten: „Diese Stunde fällt aus“ in der
// Grundschule, „Diese Sitzung fällt aus …“ am Gymnasium (ohne Maus), „Ferien und bekannte Ausfälle“ in den Rahmendaten, Papierkorb und Wiederherstellen, „rückgängig“; dazu iPad hoch und
// quer, hell und dunkel. Eigene Klassen (Religion 3c, PoWi 10A), am Ende wieder gelöscht. Alles liegt zwei Wochen voraus und in einem Schuljahr – unabhängig vom Tag des Testlaufs.
// ctx = {browser, BASE, T (Fetch mit Anmeldung), storage (Anmeldung der Lehrkraft als storageState), ok, OUT, tool (Connector) | null, shots: Ordner für Bildschirmfotos | null, watch(page, label)}
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { addDays, berlinToday, fmtDay, mondayOf, schoolYearOf } from "../../public/shared.js";
import { calendarWeek } from "../../public/planning.js";
import { horizontalIssues } from "./mobile-audit.mjs";

export async function cancelE2E({ browser, BASE, T, storage, ok, OUT, tool = null, shots = null, watch = () => {} }) {
  const today = berlinToday();
  let M = addDays(mondayOf(today), 14);   // Montag der ersten Woche; läge der 1. August in den vier Wochen, der erste danach
  if (schoolYearOf(M).label !== schoolYearOf(addDays(M, 27)).label) M = addDays(mondayOf(schoolYearOf(addDays(M, 27)).from), 7);
  const D = (n) => addDays(M, n), year = schoolYearOf(M).label, clean = (t) => (t || "").replace(/\s+/g, " ").trim();
  const must = (r, what) => { if (r.status !== 200) throw new Error(what + ": " + r.status + " " + JSON.stringify(r.data)); return r.data; };
  if (shots) mkdirSync(shots, { recursive: true });
  for (const f of (await T("GET", "/api/teacher/free-days")).data.freeDays) await T("DELETE", "/api/teacher/free-days/" + f.id);

  /* ---------- Ausgangslage: je Schule eine Klasse (Mo und Di 08:00) mit fünf Sitzungen; ein Termin am Ende ist frei ---------- */
  const term = (day) => ({ day, minutes: 45, time: "08:00" }), DATES = [M, D(1), D(7), D(8), D(14)], OLD = DATES.join(",");
  const make = async (b) => must(await T("POST", "/api/teacher/courses", { schoolYear: year, weekdays: [term(1), term(2)], classSize: 20, ...b }), "Klasse anlegen").course;
  const getUnit = async (id) => must(await T("GET", "/api/teacher/units/" + id), "Einheit").unit;
  const unitFor = async (c, title) => {
    const u = must(await T("POST", "/api/teacher/units", { subject: c.subject, klass: c.groupKey, courseId: c.id, title, params: { start: M, end: D(15) } }), "Einheit anlegen").unit;
    must(await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: title, lernaufgabe: "Lernplakat" }, rows: DATES.map((d, i) => ({ stundenfrage: title + " " + (i + 1), ablauf: ["Einstieg"] })), assignDates: true }), "Stunden");
    must(await T("POST", "/api/teacher/units/" + u.id + "/sessions"), "Sitzungen");
    return getUnit(u.id);
  };
  const dates = (u) => u.rows.map((r) => r.date || "–").join(","), idOf = (u, n) => (u.lessons.find((l) => l.row === u.rows[n - 1].uid) || {}).id;
  const rel = await make({ school: "gs", grade: 3, classes: ["c"], religion: true }), powi = await make({ school: "gym", subject: "powi", groupKey: "10A" });
  const g0 = await unitFor(rel, "Noah"), p0 = await unitFor(powi, "Wahlen");
  ok(dates(g0) === OLD && dates(p0) === OLD && g0.lessons.length === 5 && p0.lessons.length === 5, "Ausfall: Religion 3c und PoWi 10A mit je fünf Sitzungen ab " + fmtDay(M));

  const PT = { width: 834, height: 1194 }, LS = { width: 1194, height: 834 };
  const ctxFor = (vp = LS, scheme = "light") => browser.newContext({ viewport: vp, colorScheme: scheme, storageState: storage });
  const ctx = await ctxFor(), p = await ctx.newPage(); watch(p, "Ausfall");
  const dlg = p.locator(".modal"), save = dlg.getByRole("button", { name: "Speichern", exact: true }), radio = (name) => dlg.getByRole("radio", { name });
  const focused = () => p.evaluate(() => { const a = document.activeElement; return a && a.type === "radio" ? a.value : a ? a.textContent.replace(/\s+/g, " ").trim() : ""; });
  const asked = async () => { await dlg.locator(".af-opt").nth(2).waitFor({ timeout: 15000 }); return await dlg.locator("input:checked").count() === 0 && await save.isDisabled(); };
  const toast = (text) => p.locator(".toast", { hasText: text }).last().waitFor({ timeout: 15000 }).then(() => true);

  /* ---------- Grundschule: Karte, Fenster, „Abbrechen“; dann „Ohne Termin behalten“ und „rückgängig“ ---------- */
  await p.goto(BASE + "/#/lk/s/" + idOf(g0, 2)); await p.locator("#gs-sick-btn").waitFor({ timeout: 20000 });
  ok(clean(await p.locator("#gs-sick").textContent()).includes("fragt Unterricks Sie"), "Grundschule: Die Karte „Krankheit“ sagt, dass gefragt wird");
  // Lässt sich etwas auf der Seite nicht speichern, geht das Fenster nicht auf: Danach wäre die Eingabe weg
  const blocked = async (field, value, button, what) => {
    const url = "**/api/teacher/lessons/*", stop = (r) => (r.request().method() === "GET" ? r.continue() : r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ ok: false, code: "bad", error: "Probe: nicht gespeichert." }) }));
    const was = await p.locator(field).inputValue();
    await p.route(url, stop); await p.locator(field).fill(value); await p.locator(button).click(); await toast("Noch nicht gespeichert: Sitzungsdaten");
    const none = await dlg.count() === 0 && await p.locator(field).inputValue() === value;
    await p.locator(button).click(); await p.waitForTimeout(600); const again = await dlg.count() === 0;   // auch beim zweiten Mal nicht
    await p.unroute(url, stop); await p.locator(button).click(); await asked(); await dlg.getByRole("button", { name: "Abbrechen" }).click(); await dlg.waitFor({ state: "detached" });
    const kept = await T("GET", "/api/teacher/lessons/" + p.url().split("/").pop());
    ok(none && again && kept.data.lesson.topic === value, what + ": Scheitert das Speichern der Seite, öffnet sich kein Fenster; danach ist die Eingabe gespeichert");
    await p.locator(field).fill(was); await p.waitForResponse((r) => r.request().method() === "PATCH" && r.ok());
  };
  await blocked("#gs-m-topic", "Noah und die Taube", "#gs-sick-btn", "Grundschule");
  await p.locator("#gs-sick-btn").click();
  ok(await asked() && clean(await dlg.locator("legend").textContent()) === "Wie soll der Ausfall gespeichert werden?" && await dlg.locator(".cancel-table tbody tr").count() === 4 && await radio("Verschieben (empfohlen)").count() === 1,
    "Fenster „Stunde ausfallen lassen?“: drei Antworten, keine vorausgewählt, „Speichern“ aus, Tabelle zum Verschieben");
  if (shots) await p.waitForTimeout(400);
  if (shots) await p.screenshot({ path: join(shots, "grundschule-fenster-ipad-quer-light.png") });
  await dlg.getByRole("button", { name: "Abbrechen" }).click(); await dlg.waitFor({ state: "detached" });
  ok(dates(await getUnit(g0.id)) === OLD, "„Abbrechen“ speichert nichts");
  await p.locator("#gs-sick-btn").click(); await asked();
  await radio("Ohne Termin behalten").check(); await save.click(); await toast("Die Stunde bleibt ohne Termin in der Einheit.");
  await p.locator(".revisebox p", { hasText: "Unterricks hat diese Stunde ohne Termin in der Einheit behalten." }).waitFor({ timeout: 15000 });
  const g1 = await getUnit(g0.id);
  ok(dates(g1) === [M, "–", D(7), D(8), D(14)].join(",") && g1.lessons.filter((l) => l.cancelled).length === 1 && !clean(await p.locator(".revisebox").textContent()).includes("verschoben"),
    "Grundschule, „Ohne Termin behalten“: nur diese Stunde verliert ihren Termin, Ausfall-Eintrag für die Eltern, der rote Kasten sagt es");
  await p.locator(".revisebox").getByRole("button", { name: "Krankmeldung rückgängig machen" }).click();
  await dlg.getByRole("button", { name: "Rückgängig machen" }).click(); await toast("Krankmeldung rückgängig gemacht");
  const g2 = await getUnit(g0.id);
  ok(dates(g2) === OLD && !g2.lessons.some((l) => l.cancelled), "„rückgängig“ nach „Ohne Termin behalten“: Termine wie vorher, Ausfall-Eintrag weg");

  /* ---------- Grundschule: Papierkorb, Seite des Ausfall-Eintrags, Wiederherstellen ---------- */
  await p.goto(BASE + "/#/lk/s/" + idOf(g0, 3)); await p.locator("#gs-sick-btn").waitFor({ timeout: 20000 });
  await p.locator("#gs-sick-btn").click(); await asked();
  await radio("In den Papierkorb").check(); await save.click(); await toast("Die Stunde liegt mit ihrem Material im Papierkorb.");
  await p.waitForURL((x) => x.hash === "#/lk/u/" + g0.id, { timeout: 15000 }); await p.locator(".revisebox").waitFor({ timeout: 15000 });
  const g3 = await getUnit(g0.id), entry = g3.lessons.find((l) => l.cancelled);
  ok(dates(g3) === [M, D(1), D(8), D(14)].join(",") && entry && entry.date === D(7) && await p.locator(".revisebox").getByRole("button", { name: "Krankmeldung rückgängig machen" }).count() === 0
    && clean(await p.locator(".unit-cancelled").textContent()) === "Ausgefallen: " + fmtDay(D(7)), "Grundschule, „In den Papierkorb“: Die Seite geht zur Einheit, die folgenden Stunden behalten ihre Termine, kein „rückgängig“");
  await p.goto(BASE + "/#/lk/s/" + entry.id); await p.locator("#gs-cancelled a", { hasText: "Papierkorb" }).waitFor({ timeout: 15000 });
  ok(true, "Ausfall-Eintrag: Die geplante Sitzung liegt im Papierkorb, mit Link dorthin");
  await p.goto(BASE + "/#/lk/papierkorb");
  const item = p.locator(".trashitem", { hasText: "Noah 3" }); await item.waitFor({ timeout: 15000 });
  ok(clean(await item.textContent()).includes("von Ihnen (Ausfall) · wiederherstellbar bis "), "Papierkorb: „von Ihnen (Ausfall)“");
  if (shots) await p.waitForTimeout(400);
  if (shots) await p.screenshot({ path: join(shots, "papierkorb-ipad-quer-light.png"), fullPage: true });
  await item.getByRole("button", { name: "Wiederherstellen" }).click(); await p.locator("#trash-status", { hasText: "ist wiederhergestellt." }).waitFor({ timeout: 15000 });
  const g4 = await getUnit(g0.id);
  ok(dates(g4) === [M, D(1), "–", D(8), D(14)].join(",") && g4.rows.map((r) => r.uid).join() === g0.rows.map((r) => r.uid).join() && idOf(g4, 3) === idOf(g0, 3), "wiederhergestellt: dieselbe Sitzung ohne Termin an ihrem alten Platz");

  /* ---------- Gymnasium: neuer Knopf, Fenster ohne Maus, „Verschieben“ ---------- */
  await p.goto(BASE + "/#/lk/s/" + idOf(p0, 2)); await p.locator("#cancel-btn").waitFor({ timeout: 20000 });
  const btn = p.getByRole("button", { name: "Diese Sitzung fällt aus …" });
  ok(await btn.isEnabled() && await p.locator(".selfside").getByRole("button", { name: /Selbstlern-Phase umbauen/ }).count() === 1, "Gymnasium: „Diese Sitzung fällt aus …“ steht in der Karte mit „Präsenz der Lehrkraft nicht möglich – …“");
  await blocked('section.card:has(h2:text-is("Sitzungsdaten")) .field:has(label:text-is("Thema")) input', "Wahlrecht heute", "#cancel-btn", "Gymnasium");
  // Schulportal-Eintrag: Claude hat ihn inzwischen geändert, und der Klick kommt, während noch gespeichert wird – gefragt wird einmal, danach öffnet sich das Fenster
  const L2 = "/api/teacher/lessons/" + idOf(p0, 2), portalOf = async () => must(await T("GET", L2), "Sitzung").lesson;
  must(await T("PUT", L2 + "/portal", { text: "**1) Einstieg**", baseVersion: (await portalOf()).portalVersion }), "Eintrag");
  await p.reload(); await p.locator("#portal").waitFor({ timeout: 20000 });
  must(await T("PUT", L2 + "/portal", { text: "**1) Von Claude**", baseVersion: (await portalOf()).portalVersion }), "Eintrag von anderswo");
  await p.locator("#portal").fill("**1) Meine Fassung**"); await btn.click();
  const mineBtn = dlg.getByRole("button", { name: "Meine Fassung speichern" }); await mineBtn.waitFor({ timeout: 15000 }); await mineBtn.click(); await asked();
  ok(await p.locator(".modal").count() === 1 && (await portalOf()).portal === "**1) Meine Fassung**", "Konflikt beim Schulportal-Eintrag: eine Frage, danach das Fenster zum Ausfall; die gewählte Fassung ist gespeichert");
  await dlg.getByRole("button", { name: "Abbrechen" }).click(); await dlg.waitFor({ state: "detached" });
  await btn.focus(); await p.keyboard.press("Enter"); await asked();
  ok(clean(await dlg.textContent()).includes("Soll die Klasse trotzdem arbeiten? Dann bauen Sie die Sitzung in eine Selbstlern-Phase um.") && !/krank|Eltern/i.test(await dlg.textContent()), "Fenster am Gymnasium: zuerst der Hinweis auf die Selbstlern-Phase, nichts von Krankheit oder Eltern");
  if (shots) await p.waitForTimeout(400);
  if (shots) await p.screenshot({ path: join(shots, "gymnasium-fenster-ipad-quer-light.png") });
  // nur mit der Tastatur: zu den Antworten, wählen, wechseln, „Speichern“
  for (let i = 0; i < 6 && !["shift", "undated", "trash"].includes(await focused()); i++) await p.keyboard.press("Tab");
  await p.keyboard.press("Space"); await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowUp");
  const chosen = await dlg.locator("input:checked").getAttribute("value");
  for (let i = 0; i < 8 && await focused() !== "Speichern"; i++) await p.keyboard.press("Tab");
  await p.keyboard.press("Enter"); await toast("Die Stunden sind verschoben.");
  await p.locator(".revisebox p", { hasText: "Unterricks hat diese und alle folgenden Stunden um je einen Termin verschoben." }).waitFor({ timeout: 15000 });
  const p1 = await getUnit(p0.id);
  ok(chosen === "shift" && dates(p1) === [M, D(7), D(8), D(14), D(15)].join(",") && !p1.lessons.some((l) => l.cancelled) && p1.params.cancelled.length === 1 && await p.getByRole("button", { name: /rückgängig machen/ }).count() === 0,
    "Gymnasium, „Verschieben“ ohne Maus: alle folgenden rücken nach, kein Ausfall-Eintrag, kein „rückgängig“");
  await p.goto(BASE + "/#/lk"); await p.locator(".planhints .ph-item", { hasText: "Wahlen" }).waitFor({ timeout: 15000 });
  for (let m = calendarWeek(today); m < M; m = addDays(m, 7)) await p.locator(".weekcal").getByRole("button", { name: "Nächste Woche" }).click();
  const off = p.locator(".weekcal .wk-off", { hasText: "10A" }).first(); await off.waitFor({ timeout: 15000 });
  ok(clean(await off.textContent()).includes("Unterricht ausgefallen"), "Startseite: Hinweis unter dem Kalender; am ausgefallenen Termin steht „Unterricht ausgefallen“");

  /* ---------- Gymnasium: Rahmendaten – ein neuer Ausfall trifft zwei Sitzungen, eine Frage für beide ---------- */
  await p.goto(BASE + "/#/lk/u/" + p0.id); const frame = p.locator(".unit-params"); await frame.waitFor({ timeout: 15000 });
  await frame.getByRole("button", { name: "+ Ferien/Ausfall" }).click();
  await frame.getByLabel("von", { exact: true }).last().fill(D(7)); await frame.getByLabel("bis", { exact: true }).last().fill(D(8));
  await frame.getByRole("button", { name: "Speichern und Termine berechnen" }).click();
  ok(await asked() && clean(await dlg.locator("h2").textContent()) === "2 Sitzungen fallen aus" && await dlg.locator(".af > ul li").count() === 2, "Rahmendaten: ein Fenster für beide getroffenen Sitzungen");
  if (shots) await p.waitForTimeout(400);
  if (shots) await p.screenshot({ path: join(shots, "rahmendaten-fenster-ipad-quer-light.png") });
  await dlg.getByRole("button", { name: "Abbrechen" }).click(); await dlg.waitFor({ state: "detached" });
  ok((await getUnit(p0.id)).version === p1.version && await frame.getByLabel("von", { exact: true }).last().inputValue() === D(7), "„Abbrechen“: nichts gespeichert, die Eingabe steht noch da");
  await frame.getByRole("button", { name: "Speichern und Termine berechnen" }).click(); await asked();
  await radio("Ohne Termin behalten").check(); await save.click(); await toast("Die Stunden bleiben ohne Termin in der Einheit.");
  const p2 = await getUnit(p0.id);
  ok(dates(p2) === [M, "–", "–", D(14), D(15)].join(",") && p2.params.breaks.length === 1, "Rahmendaten, „Ohne Termin behalten“: Nur die beiden verlieren ihren Termin");
  if (tool) {
    const text = (await tool("get_unit", { unit_id: p0.id })).content[0].text;
    ok(text.includes("## Ausfälle") && text.includes("Nach einem Ausfall bewusst ohne Termin: Stunde 2 „Wahlen 2“, Stunde 3 „Wahlen 3“.") && !/krank/i.test(text), "Connector get_unit: Ausfälle und die Stunden, die ohne Termin bleiben sollen; nirgends eine Krankheit");
    const r = await tool("save_unit_plan", { unit_id: p0.id, base_version: p2.version, plan: p2.plan, stunden: p2.rows.map((x) => ({ stundenfrage: x.stundenfrage, ablauf: ["neu"] })) });
    ok(!r.isError && dates(await getUnit(p0.id)) === dates(p2), "save_unit_plan lässt sie ohne Termin");
  }

  /* ---------- iPad hoch und quer, hell und dunkel: Fenster passt, nichts läuft über ---------- */
  for (const [name, vp, scheme] of [["hoch-light", PT, "light"], ["hoch-dark", PT, "dark"], ["quer-dark", LS, "dark"], ["handy-light", { width: 390, height: 844 }, "light"]]) {
    const c = await ctxFor(vp, scheme), q = await c.newPage(); watch(q, "Ausfall " + name);
    for (const [who, url, sel] of [["grundschule", "#/lk/s/" + idOf(g0, 1), "#gs-sick-btn"], ["gymnasium", "#/lk/s/" + idOf(p0, 1), "#cancel-btn"]]) {
      await q.goto(BASE + "/" + url); await q.locator(sel).waitFor({ timeout: 20000 }); await q.locator(sel).click(); await q.locator(".modal .af-opt").nth(2).waitFor({ timeout: 15000 });
      await q.waitForTimeout(400);   // das Fenster ist eingeblendet
      const { issues } = await horizontalIssues(q), small = await q.locator(".modal .af-opt label, .modal footer .btn").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).length);
      ok(issues.length === 0 && small === 0, "Fenster " + who + ", " + name + ": nichts läuft über, Ziele ≥ 44 px" + (issues.length || small ? " – " + JSON.stringify(issues).slice(0, 300) + " / " + small : ""));
      if (shots) await q.screenshot({ path: join(shots, who + "-fenster-" + name + ".png") });
      await q.keyboard.press("Escape"); await q.locator(".modal").waitFor({ state: "detached" });
    }
    await c.close();
  }

  /* ---------- Aufräumen ---------- */
  for (const u of [g0, p0]) {
    for (const l of (await getUnit(u.id)).lessons) await T("DELETE", "/api/teacher/lessons/" + l.id);
    await T("DELETE", "/api/teacher/units/" + u.id);
  }
  const gone = await Promise.all([rel, powi].map((c) => T("DELETE", "/api/teacher/courses/" + c.id)));
  ok(gone.every((r) => r.status === 200), "aufgeräumt: Klassen und Einheiten gelöscht");
  await ctx.close();
}
