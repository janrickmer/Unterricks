// klassen.mjs – End-to-End-Prüfung „Klassen & Unterrichtseinheiten“ (Umbau 3.H2, Teil B): fährt den Weg der Lehrkraft einmal durch. Klasse 9H mit einem Termin nur in der A-Woche (die
// Frage nach der Woche kommt genau einmal), Einheit mit übernommenem Stundenplan, Leupold-Schema und Stunden von Hand, jede Stunde genau einmal im Schema, eine neue Stunde nach vorn
// verschieben (die Termine bleiben am Platz, die Nummern lückenlos), Übersicht, Wochenkalender, alte Adressen samt „Zurück“, Löschen erst ohne Inhalte.
// Räumt am Ende alles wieder auf (bis auf die Angabe zur A-Woche des Gymnasiums) – die folgenden Schritte bauen aufeinander auf. Die Einheit liegt zwei Wochen voraus und dauert vier: unabhängig von Wochentag und Uhrzeit des Testlaufs.
// ctx = {tp (angemeldete Seite der Lehrkraft), BASE, T (Fetch mit Anmeldung), ok, OUT, SHOT}
import { join } from "node:path";
import { berlinToday, addDays, mondayOf, fmtDay } from "../../public/shared.js";
import { calendarWeek, weekRangeText, weekLetter } from "../../public/planning.js";

export async function classesE2E({ tp, BASE, T, ok, OUT, SHOT }) {
  const today = berlinToday(), M = addDays(mondayOf(today), 14), D = (n) => addDays(M, n);
  const shot = (name) => tp.screenshot({ ...SHOT, path: join(OUT, name + ".png"), fullPage: true });
  const toast = (text) => tp.locator(".toast", { hasText: text }).last().waitFor({ timeout: 20000 });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const clean = (t) => (t || "").replace(/\s+/g, " ").trim();
  const cards = () => tp.locator("main > .card h2:first-of-type").evaluateAll((els) => els.filter((e) => !e.closest("details")).map((e) => e.textContent));
  const getUnit = async (id) => (await T("GET", "/api/teacher/units/" + id)).data.unit;

  /* ---------- Neue Klasse mit A-/B-Wochen ---------- */
  const open = async () => {
    await tp.goto(BASE + "/#/lk/klassen");
    await tp.locator(".pagehead").getByRole("link", { name: "Neue Klasse / neuer Kurs" }).click();
    await tp.waitForURL(/#\/lk\/klassen\/neu$/);
    const f = tp.locator("form.class-form");
    await f.waitFor({ timeout: 15000 });
    return f;
  };
  // 9H in Politik und Wirtschaft: Dienstag 16:00 jede Woche, Donnerstag 16:00 nur in der A-Woche, 25 Schüler:innen
  const fill = async (f) => {
    await f.getByLabel("Gymnasium", { exact: true }).check();
    await f.getByLabel("Politik und Wirtschaft", { exact: true }).check();
    await f.getByLabel("Jahrgang 9", { exact: true }).check();
    await f.getByLabel("9H", { exact: true }).check();
    await f.getByRole("button", { name: "+ Termin pro Woche" }).click();
    await f.getByLabel("Wochentag des Termins 1").selectOption({ label: "Dienstag" });
    await f.getByLabel("Beginn des Termins 1 (Uhrzeit)").fill("16:00");
    await f.getByLabel("Es gibt A- und B-Wochen").check();
    await f.getByRole("button", { name: "+ Termin pro Woche" }).click();
    await f.getByLabel("Wochentag des Termins 2").selectOption({ label: "Donnerstag" });
    await f.getByLabel("Beginn des Termins 2 (Uhrzeit)").fill("16:00");
    await f.getByLabel("Woche des Termins 2").selectOption({ label: "nur A-Woche" });
    await f.getByLabel("Schülerzahl", { exact: true }).fill("25");
  };
  let f = await open();
  await f.getByRole("button", { name: "Anlegen", exact: true }).click();
  await f.locator(".err", { hasText: "Bitte zuerst die Schule wählen." }).waitFor({ timeout: 5000 });
  ok(await tp.evaluate(() => document.activeElement && document.activeElement.name) === "kn-school", "Neue Klasse: ohne Schule eine Meldung, der Fokus liegt bei „Schule“");
  await fill(f);
  ok(await f.getByLabel("Woche des Termins 1").evaluate((s) => s.options[s.selectedIndex].text) === "jede Woche" && await f.getByText("Welche Woche ist eine A-Woche?").count() === 1,
    "A- und B-Wochen: je Termin „jede Woche“, „nur A-Woche“ oder „nur B-Woche“; Unterricks fragt, welche Woche eine A-Woche ist");
  await f.getByRole("button", { name: "Anlegen", exact: true }).click();
  await f.locator(".err", { hasText: /^Bitte angeben, ob die Woche ab Montag, .+, eine A-Woche oder eine B-Woche ist\.$/ }).waitFor({ timeout: 5000 });
  const list = async () => (await T("GET", "/api/teacher/courses")).data;
  ok(await tp.evaluate(() => document.activeElement && document.activeElement.type) === "radio" && (await list()).courses.length === 0, "ohne Antwort auf die Frage: Meldung, Fokus im Feld, nichts angelegt");
  await f.locator("select.tt-mon").selectOption(M);
  await f.getByLabel("A-Woche", { exact: true }).check();
  await shot("klassen-formular");
  await f.getByRole("button", { name: "Anlegen", exact: true }).click();
  await tp.waitForURL(/#\/lk\/klassen\/gy[a-f0-9]{8}$/, { timeout: 15000 });
  const id = tp.url().split("/").pop();
  await tp.locator("h1", { hasText: "Politik und Wirtschaft · 9H" }).waitFor({ timeout: 15000 });
  const made = await list(), c = made.courses.find((x) => x.id === id), sub = clean(await tp.locator(".pagehead .pagesub").textContent());
  ok(!!c && c.classSize === 25 && same(c.weekdays, [{ day: 2, minutes: 45, time: "16:00" }, { day: 4, minutes: 45, time: "16:00", week: "A" }].map((w) => ({ ...w }))) && weekLetter(M, made.weeks.gym) === "A" && !made.weeks.gs.length,
    "Klasse 9H gespeichert: Dienstag jede Woche, Donnerstag nur A-Woche, 25 Schüler:innen; die Woche ab " + fmtDay(M) + " ist am Gymnasium eine A-Woche");
  ok(sub.includes("25 Schüler:innen") && sub.includes("Schuljahr " + made.schoolYear) && sub.includes("Di 16:00–16:45, Do 16:00–16:45 (nur A-Woche)"), "Seite der Klasse: Schülerzahl, Schuljahr und Termine im Kopf („" + sub + "“)");
  ok(await tp.locator(".class-delete").getByRole("button", { name: "Klasse löschen" }).count() === 1, "noch ohne Einheiten und Sitzungen: „Klasse löschen“ ist möglich");

  // ein zweiter Versuch führt zur vorhandenen Klasse; nach der Woche fragt Unterricks nicht noch einmal
  f = await open();
  await fill(f);
  const now = weekLetter(today, made.weeks.gym);
  ok(await f.getByText("Welche Woche ist eine A-Woche?").count() === 0 && clean(await f.locator(".tt-ask").textContent()).includes("ist eine " + now + "-Woche. Das gilt für alle Klassen und Kurse am Gymnasium."),
    "die Woche steht fest: Unterricks fragt nicht noch einmal, sondern nennt sie (diese Woche: " + now + "-Woche)");
  await f.getByRole("button", { name: "Anlegen", exact: true }).click();
  const there = f.locator(".err", { hasText: "9H in Politik und Wirtschaft gibt es im Schuljahr " + made.schoolYear + " schon." });
  await there.waitFor({ timeout: 10000 });
  await there.getByRole("link", { name: "Zur Klasse" }).click();
  await tp.waitForURL(new RegExp("#/lk/klassen/" + id + "$"));
  await tp.locator("#ut").waitFor({ timeout: 15000 });
  ok((await list()).courses.length === 1, "9H gibt es schon: Meldung und Link „Zur Klasse“, nichts doppelt angelegt");

  /* ---------- Einheit: Rahmendaten, Leupold-Schema und Ablauf ---------- */
  await tp.fill("#ut", "Mitbestimmung in der Schule");
  await tp.getByRole("button", { name: "Einheit anlegen", exact: true }).click();
  await tp.waitForURL(/#\/lk\/u\/[a-f0-9]{16}$/);
  const unitId = tp.url().split("/").pop(), frame = tp.locator("section.unit-params");
  await frame.locator(".cs-row").nth(1).waitFor({ timeout: 15000 });
  const field = (cls) => frame.locator("." + cls).evaluateAll((els) => els.map((e) => e.value));
  ok(same([await field("cs-day"), await field("cs-time"), await field("cs-week")], [["2", "4"], ["16:00", "16:00"], ["", "A"]]) && (await cards())[0] === "Rahmendaten der Einheit",
    "neue Einheit: beginnt mit den Rahmendaten; Dienstag und Donnerstag (nur A-Woche) sind aus den Kurseinstellungen übernommen");
  await frame.getByLabel("Beginn", { exact: true }).fill(M); await frame.getByLabel("Ende", { exact: true }).fill(D(27));
  await frame.getByRole("button", { name: "Speichern und Termine berechnen" }).click();
  await toast("6 Sitzungen verfügbar.");
  const days = [D(1), D(3), D(8), D(15), D(17), D(22)];
  ok(true, "vier Wochen: 6 Sitzungen verfügbar (viermal Dienstag, zweimal Donnerstag)");
  const schema = tp.locator("section.unit-schema"), table = tp.locator(".unit-table tbody tr");
  const inField = (label, k = 0) => schema.locator(".field", { hasText: label }).nth(k).locator("input, textarea");
  await schema.getByRole("button", { name: "Bearbeiten" }).click();
  await inField("Zentrale Lernaufgabe").fill("Einen Antrag an die Schulkonferenz schreiben");
  for (const [i, t] of ["Problem erschließen", "Antrag schreiben"].entries()) {
    await schema.getByRole("button", { name: "+ Lernschritt" }).click();
    await schema.locator('input[data-titel="' + i + '"]').fill(t);
  }
  for (let i = 1; i <= 6; i++) {
    await tp.getByRole("button", { name: "+ Stunde" }).click();
    await tp.getByLabel("Stundenfrage " + i, { exact: true }).fill("Testfrage " + i);
    if (i < 6) await tp.getByLabel("Lernschritt " + i, { exact: true }).selectOption({ index: i < 4 ? 1 : 2 });   // Stunde 6 bleibt ohne Lernschritt
  }
  await tp.getByRole("button", { name: "Termine neu verteilen" }).click();
  await toast("Einheit gespeichert.");
  await schema.locator(".lp-s").nth(5).waitFor({ timeout: 10000 });
  let u = await getUnit(unitId);
  ok(same(u.rows.map((r) => r.date), days) && u.rows.every((r) => r.time === "16:00") && same(u.rows.map((r) => r.schritt), [0, 0, 0, 1, 1, null]), "Termine verteilt: donnerstags nur in den A-Wochen (" + days.map((d) => fmtDay(d).slice(0, 9)).join(", ") + ")");
  const order = await cards();
  ok(same(order.slice(0, 7), ["Leupold-Schema", "Ablauf der Unterrichtseinheit", "Einheit festlegen und Sitzungen anlegen", "Rahmendaten der Einheit", "Planungsgrundlagen", "Planung mit Claude", "Einheit als Datei"])
    && order.every((t) => !/^\d/.test(t)), "mit Schema und Ablauf steht das Leupold-Schema oben, die Überschriften ohne Ziffern: " + order.join(" · "));
  // jede Stunde genau einmal im Schema: {n, Termin, Frage, Sitzung | null, Lernschritt | „ohne“}
  const inSchema = () => schema.locator(".lp-s").evaluateAll((els) => els.map((e) => ({ n: Number(e.querySelector(".nr").lastChild.textContent), when: e.querySelector(".lp-when").textContent, q: e.querySelector(".lp-q").textContent,
    lesson: e.querySelector("a") ? e.querySelector("a").getAttribute("href").split("/").pop() : null, none: !!e.querySelector(".lp-none"),
    step: e.closest(".lp-rest") ? "ohne" : [...document.querySelectorAll("section.unit-schema .lp-row")].indexOf(e.closest(".lp-row")) })));
  const when = (d) => (d ? fmtDay(d) + ", 16:00" : "ohne Termin");
  // was laut Einheit dastehen muss: nach Lernschritten, darin in der Reihenfolge der Tabelle
  const wanted = (x) => x.rows.map((r, i) => ({ n: i + 1, when: when(r.date), q: r.stundenfrage, lesson: (x.lessons.find((l) => l.row === r.uid) || { id: null }).id, none: !x.lessons.some((l) => l.row === r.uid), step: r.schritt === null ? "ohne" : r.schritt }))
    .sort((a, b) => (a.step === "ohne" ? 9 : a.step) - (b.step === "ohne" ? 9 : b.step) || a.n - b.n);
  ok(same(await inSchema(), wanted(u)) && await schema.locator(".lp-none", { hasText: "noch keine Sitzung" }).count() === 6 && await schema.getByText("Noch ohne Lernschritt").count() === 1,
    "Leupold-Schema: jede Stunde genau einmal mit Nummer, Wochentag, Datum und Beginn bei ihrem Lernschritt, „noch keine Sitzung“; die sechste unter „Noch ohne Lernschritt“");
  await tp.getByRole("button", { name: "Einheit festlegen und Sitzungen anlegen" }).click();
  await toast("6 Sitzung(en) angelegt.");
  await schema.locator(".lp-s a").nth(5).waitFor({ timeout: 10000 });
  u = await getUnit(unitId);
  ok(u.lessons.length === 6 && same(await inSchema(), wanted(u)) && new Set((await inSchema()).map((x) => x.lesson)).size === 6, "Sitzungen angelegt: jede ist genau einmal im Schema verlinkt");
  await shot("klassen-einheit");

  /* ---------- Eine neue Stunde nach vorn: Termine bleiben am Platz, Nummern lückenlos ---------- */
  await tp.getByRole("button", { name: "+ Stunde" }).click();
  await tp.getByLabel("Stundenfrage 7", { exact: true }).fill("Testfrage neu");
  ok(await table.nth(6).locator(".badge", { hasText: "ohne Termin" }).isVisible(), "eine neue Stunde ist „ohne Termin“ (auch am Gymnasium)");
  for (let i = 7; i > 3; i--) await tp.getByRole("button", { name: "Stunde " + i + " nach oben", exact: true }).click();
  const shown = await table.evaluateAll((trs) => trs.map((tr) => [tr.querySelector("strong").textContent, tr.querySelector("textarea").value, tr.querySelector('input[type="date"]').value]));
  const content = ["Testfrage 1", "Testfrage 2", "Testfrage neu", "Testfrage 3", "Testfrage 4", "Testfrage 5", "Testfrage 6"];
  ok(same(shown, content.map((q, i) => [String(i + 1), q, days[i] || ""])) && await tp.evaluate(() => document.activeElement && document.activeElement.getAttribute("aria-label")) === "Stunde 3 nach oben",
    "mit den Pfeilen auf Platz 3: sie bekommt den Termin der alten Stunde 3, die folgenden rücken einen Termin weiter, die letzte ist „ohne Termin“; Nummern 1–7, der Fokus geht mit");
  // Sitzung öffnen, solange noch nicht gespeichert ist: Die Seite fragt nach
  const first = u.lessons.find((l) => l.row === u.rows[0].uid).id, dlg = tp.locator(".modal", { hasText: "Ungespeicherte Änderungen" });
  await schema.locator('a[href="#/lk/s/' + first + '"]').click();
  await dlg.waitFor({ timeout: 5000 });
  await dlg.getByRole("button", { name: "Abbrechen" }).click();
  ok(tp.url().endsWith("/u/" + unitId) && await table.count() === 7, "Klick auf eine Sitzung bei ungespeicherten Änderungen: Rückfrage; „Abbrechen“ bleibt auf der Einheit, die Änderungen stehen noch da");
  await Promise.all([tp.waitForResponse((r) => r.request().method() === "PATCH" && r.url().endsWith("/api/teacher/units/" + unitId)), tp.getByRole("button", { name: "Änderungen speichern" }).click()]);
  await toast("Einheit gespeichert.");
  await tp.locator(".unit-table").waitFor();
  const before = u;
  u = await getUnit(unitId);
  const dated = (x) => Object.fromEntries(x.lessons.map((l) => [l.id, l.date]));
  ok(same(u.rows.map((r) => [r.stundenfrage, r.date, r.time || null]), content.map((q, i) => [q, days[i] || null, days[i] ? "16:00" : null])) && u.lessons.length === 6
    && u.lessons.every((l) => l.date === u.rows.find((r) => r.uid === l.row).date) && dated(u)[before.lessons.find((l) => l.row === before.rows[5].uid).id] === null,
    "gespeichert: Zeilen und Sitzungen nennen dieselben Termine; die Sitzung der letzten Stunde ist „ohne Termin“, keine Sitzung ging verloren");
  ok(same(await inSchema(), wanted(u)), "Leupold-Schema nach dem Verschieben: dieselben Nummern und Termine wie in der Tabelle");
  await tp.getByRole("button", { name: "Einheit festlegen und Sitzungen anlegen" }).click();
  await toast("1 Sitzung(en) angelegt.");
  u = await getUnit(unitId);
  ok(u.lessons.length === 7, "die neue Stunde bekommt ihre Sitzung (1 Sitzung angelegt)");
  // die Nummer ist überall dieselbe: Seite der Klasse und Sitzungsseite
  await tp.goto(BASE + "/#/lk/klassen/" + id);
  const box = tp.locator(".unit-card", { hasText: "Mitbestimmung in der Schule" });
  await box.locator("a.item").nth(6).waitFor({ timeout: 15000 });
  const rowsOf = await box.locator("a.item").evaluateAll((els) => els.map((e) => [e.getAttribute("href").split("/").pop(), e.querySelector(".nr") ? Number(e.querySelector(".nr").childNodes[1].textContent) : null]));
  ok(same(rowsOf, u.rows.map((r, i) => [u.lessons.find((l) => l.row === r.uid).id, i + 1])) && clean(await tp.locator(".class-delete").textContent()).includes("Löschen lässt sich die Klasse erst, wenn es dazu keine Unterrichtseinheiten und Sitzungen mehr gibt.")
    && await tp.locator(".class-delete button").count() === 0 && await tp.locator(".unit-part h2", { hasText: "Aktuell und geplant" }).count() === 1,
    "Seite der Klasse: „Aktuell und geplant“ mit allen 7 Sitzungen und denselben Nummern; statt „Klasse löschen“ steht da, warum es nicht geht");
  await shot("klassen-seite");
  const third = u.lessons.find((l) => l.row === u.rows[2].uid).id;
  await tp.goto(BASE + "/#/lk/s/" + third);
  await tp.locator(".unitbox").waitFor({ timeout: 15000 });
  ok(clean(await tp.locator(".unitbox").textContent()).includes("Stunde 3 von 7") && await tp.locator(".pagehead .crumbs a[href=\"#/lk/klassen/" + id + "\"]").count() === 1, "Sitzungsseite: „Stunde 3 von 7“, der Weg zurück führt zur Klasse");

  /* ---------- Übersicht und Wochenkalender ---------- */
  await tp.goto(BASE + "/#/lk/klassen");
  const tile = tp.locator('.class-school[data-school="gym"] .tile', { hasText: "9H" });
  await tile.waitFor({ timeout: 15000 });
  const tileText = clean(await tile.textContent()), recent = tp.locator(".class-recent");
  ok(tileText.includes("Politik und Wirtschaft") && tileText.includes("Di 16:00, Do 16:00 (nur A-Woche)") && tileText.includes("25 Schüler:innen · 7 Sitzungen") && await tile.getAttribute("href") === "#/lk/klassen/" + id
    && await tp.locator(".class-school").count() === 1 && await tp.locator(".class-none").count() === 0, "Übersicht: Kachel 9H unter „Gymnasium“ mit Fach, Terminen, Schülerzahl und Sitzungen; die leere Gruppe „Grundschule“ fehlt („" + tileText + "“)");
  ok(await recent.locator("a.item").count() === 6 && (await recent.locator("a.item").first().textContent()).includes("Politik und Wirtschaft · 9H"), "„Zuletzt bearbeitet“: die sechs zuletzt geänderten Sitzungen mit Fach und Klasse");
  await shot("klassen-uebersicht");
  await tp.goto(BASE + "/#/lk");
  await tp.locator(".weekcal .wk-body:not(.skeleton)").waitFor({ timeout: 15000 });
  const week = async (m) => { await tp.locator("#wk-range", { hasText: weekRangeText(m) }).waitFor({ timeout: 5000 }); return tp.locator(".wk-day").evaluateAll((els) => els.map((e) => [...e.querySelectorAll(".wk-ev")].filter((x) => x.textContent.includes("9H")).length)); };
  for (let m = calendarWeek(today); m < M; m = addDays(m, 7)) await tp.getByRole("button", { name: "Nächste Woche" }).click();
  const weekA = await week(M);
  await tp.getByRole("button", { name: "Nächste Woche" }).click();
  const weekB = await week(D(7));
  ok(same(weekA, [0, 1, 0, 1, 0]) && same(weekB, [0, 1, 0, 0, 0]), "Wochenkalender: der Donnerstag steht nur in der A-Woche (A-Woche " + weekA.join("") + ", B-Woche " + weekB.join("") + ")");

  /* ---------- Alte Adressen: ohne Zwischenseite, auch mit „Zurück“ ---------- */
  const old = async (from, to, check) => {
    await tp.goto(BASE + "/#/lk"); await tp.locator("main .weekcal").waitFor({ timeout: 15000 });
    await tp.evaluate((h) => { location.hash = h; }, from);
    await tp.waitForURL((x) => x.hash === to, { timeout: 15000 });
    await tp.locator(check).first().waitFor({ timeout: 15000 });
    await tp.goBack();
    await tp.waitForURL((x) => x.hash === "#/lk", { timeout: 10000 });
    await tp.locator("main .weekcal").waitFor({ timeout: 15000 });
    await tp.waitForTimeout(300);
    return tp.url().endsWith("#/lk");   // „Zurück“ führt auf die Startseite – nicht über die alte Adresse gleich wieder weiter
  };
  ok(await old("#/lk/f/powi/9H", "#/lk/klassen/" + id, "#ut"), "alte Adresse der Klasse (#/lk/f/powi/9H) öffnet die neue Seite; „Zurück“ führt zur Startseite");
  ok(await old("#/lk/f/powi", "#/lk/klassen", ".class-school .tile") && await old("#/lk/gymnasium", "#/lk/klassen", ".class-school .tile") && await old("#/lk/grundschule", "#/lk/klassen", ".class-school .tile"),
    "alte Adressen der Fächer und der beiden Bereiche öffnen die Übersicht; „Zurück“ führt zur Startseite");

  /* ---------- Aufräumen; Löschen geht erst ohne Inhalte ---------- */
  ok((await T("DELETE", "/api/teacher/courses/" + id)).status === 409, "Server: eine Klasse mit Einheiten und Sitzungen lässt sich nicht löschen (409)");
  for (const l of u.lessons) await T("DELETE", "/api/teacher/lessons/" + l.id);
  ok((await T("DELETE", "/api/teacher/units/" + unitId)).status === 200, "Einheit und Sitzungen gelöscht");
  await tp.goto(BASE + "/#/lk/klassen/" + id);
  await tp.locator(".class-delete").getByRole("button", { name: "Klasse löschen" }).click();
  const del = tp.locator(".modal", { hasText: "Klasse löschen?" });
  await del.waitFor({ timeout: 5000 });
  ok(clean(await del.textContent()).includes("„9H“ in Politik und Wirtschaft (Schuljahr " + made.schoolYear + ") mit Stundenplan und Schülerzahl löschen?"), "„Klasse löschen“ fragt nach und nennt Klasse, Fach und Schuljahr");
  await del.getByRole("button", { name: "Klasse löschen" }).click();
  await toast("Klasse gelöscht.");
  await tp.waitForURL(/#\/lk\/klassen$/);
  await tp.locator(".class-none").waitFor({ timeout: 15000 });
  ok((await list()).courses.length === 0, "gelöscht: Die Übersicht ist wieder leer");

  /* ---------- Weitergegangen, bevor die Seite geladen ist ---------- */
  // frisches Fenster, damit classes.js wirklich erst jetzt kommt – und zwar langsam
  const slow = await tp.context().browser().newContext({ storageState: await tp.context().storageState(), serviceWorkers: "block" }), p = await slow.newPage();
  let release, asked = false; const held = new Promise((r) => { release = r; });
  await p.route(/\/classes\.js(\?|$)/, async (r) => { asked = true; await held; await r.continue(); });
  await p.goto(BASE + "/#/lk"); await p.locator(".weekcal").waitFor({ timeout: 20000 });
  await p.goto(BASE + "/#/lk/klassen");
  for (let i = 0; i < 100 && !asked; i++) await p.waitForTimeout(50);
  await p.goto(BASE + "/#/lk"); await p.locator(".weekcal").waitFor({ timeout: 20000 });
  const loaded = p.waitForResponse(/\/classes\.js(\?|$)/); release(); await loaded; await p.waitForTimeout(500);
  ok(asked && await p.locator(".weekcal").count() === 1 && await p.locator("h1", { hasText: "Klassen & Unterrichtseinheiten" }).count() === 0,
    "schnell weitergegangen: Die langsamer geladene Klassenübersicht zeichnet sich nicht über die Startseite");
  await p.goto(BASE + "/#/lk/klassen"); await p.locator("h1", { hasText: "Klassen & Unterrichtseinheiten" }).waitFor({ timeout: 15000 });
  await slow.close();
}
