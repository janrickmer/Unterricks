// stundenplan.mjs – End-to-End-Prüfung „Stundenplan ab einem Datum ändern“ (Umbau 3.H4, Teil A; docs/umbau/DATENMODELL.md 6): das Beispiel aus Wunsch 4 einmal ganz. Aus Montag wird ab einem
// Mittwoch Donnerstag: Karte in den Einstellungen, Klassenseite (Termine nur noch zur Ansicht), die Seite mit ihren drei Schritten (ohne Maus), Nachfrage beim Verlassen, „Nur speichern“, der
// Hinweis an drei Stellen, „Sitzungen jetzt verschieben“ in der Einheit und auf einer Sitzungsseite, Wochenkalender, Prompt, „Erledigt“; dazu A- und B-Wochen tauschen, eine Klasse aus dem
// Stundenplan nehmen und eine neue anlegen. Eigene Klassen (Religion 4b, PoWi 8G und 10B), am Ende wieder gelöscht. Alles liegt zwei Wochen voraus und in einem Schuljahr – unabhängig von
// Wochentag und Jahreszeit des Testlaufs.
// ctx = {browser, BASE, T (Fetch mit Anmeldung), storage (Anmeldung der Lehrkraft als storageState), ok, OUT, tool (Connector) | null, shots: Ordner für Bildschirmfotos aller Ansichten
// (sonst nur wenige in OUT), watch(page, label)}
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { addDays, berlinTime, berlinToday, fmtDay, mondayOf, schoolYearOf } from "../../public/shared.js";
import { timesAt, timesShort, weekLetter } from "../../public/planning.js";
import { horizontalIssues } from "./mobile-audit.mjs";

const ONLY = "Nur speichern – Sitzungen bleiben", SHIFT = "Speichern und Sitzungen verteilen (empfohlen)";
export async function timetableE2E({ browser, BASE, T, storage, ok, OUT, tool = null, shots = null, watch = () => {} }) {
  const today = berlinToday();
  let M = addDays(mondayOf(today), 14);   // Montag der ersten Woche; läge der 1. August in den vier Wochen, der erste danach
  if (schoolYearOf(M).label !== schoolYearOf(addDays(M, 27)).label) M = addDays(mondayOf(schoolYearOf(addDays(M, 27)).from), 7);
  const D = (n) => addDays(M, n), S = D(9), year = schoolYearOf(M).label, coming = year !== schoolYearOf(today).label;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), clean = (t) => (t || "").replace(/\s+/g, " ").trim();
  const must = (r, what) => { if (r.status !== 200) throw new Error(what + ": " + r.status + " " + JSON.stringify(r.data)); return r.data; };
  if (shots) mkdirSync(shots, { recursive: true });

  /* ---------- Ausgangslage: keine unterrichtsfreien Tage, keine offenen Hinweise anderer Schritte ---------- */
  for (const f of (await T("GET", "/api/teacher/free-days")).data.freeDays) await T("DELETE", "/api/teacher/free-days/" + f.id);
  const hintsNow = async () => must(await T("GET", "/api/teacher/schedule"), "Kalender").hints || [];
  const getUnit = async (id) => must(await T("GET", "/api/teacher/units/" + id), "Einheit").unit;
  for (const x of await hintsNow()) await T("PATCH", "/api/teacher/units/" + x.unitId, { reviseDone: true });
  ok((await hintsNow()).length === 0, "Ausgangslage: keine unterrichtsfreien Tage, kein offener Hinweis");
  const known = must(await T("GET", "/api/teacher/courses"), "Klassen").weeks.gym, wk = weekLetter(M, known) || "A", other = wk === "A" ? "B" : "A";
  const make = async (b) => must(await T("POST", "/api/teacher/courses", { schoolYear: year, ...b }), "Klasse anlegen").course;
  const term = (day, time, minutes, week) => ({ day, minutes, time, ...(week ? { week } : {}) });
  // Religion 4b wie in Wunsch 4 (Mo und Di 08:00–08:40); PoWi 8G Mi 10:00 und Fr 10:00 nur in den Wochen mit dem Buchstaben der ersten Woche
  const rel = await make({ school: "gs", grade: 4, classes: ["b"], religion: true, weekdays: [term(1, "08:00", 40), term(2, "08:00", 40)], classSize: 19 });
  const powi = await make({ school: "gym", subject: "powi", groupKey: "8G", weekdays: [term(3, "10:00", 45), term(5, "10:00", 45, wk)], classSize: 27, ...(known.length ? {} : { schoolWeek: { monday: M, week: wk } }) });
  const unitWith = async (c, title, titles) => {
    const u = must(await T("POST", "/api/teacher/units", { subject: c.subject, klass: c.groupKey, courseId: c.id, title, params: { start: M, end: D(27) } }), "Einheit anlegen").unit;
    must(await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: title, lernaufgabe: "Lernplakat" }, rows: titles.map((x) => ({ stundenfrage: x, ablauf: ["Ablauf: " + x], kompetenz: "Kompetenz zu " + x })), assignDates: true }), "Stunden");
    must(await T("POST", "/api/teacher/units/" + u.id + "/sessions"), "Sitzungen");
    return getUnit(u.id);
  };
  const JOSEF = ["Josefs Traum", "Im Brunnen", "In Ägypten", "Im Gefängnis", "Die Träume des Pharao", "Die Hungersnot", "Das Wiedersehen", "Die Versöhnung"];
  const u0 = await unitWith(rel, "Josef und seine Brüder", JOSEF), p0 = await unitWith(powi, "Demokratie in Deutschland", ["Mitbestimmen", "Parteien", "Wahlen", "Bundestag", "Bundesrat", "Koalition"]);
  const dates = (u) => u.rows.map((r) => r.date || "–").join(","), bySession = (u) => u.rows.map((r) => (u.lessons.find((l) => l.row === r.uid) || {}).date || "–").join(",");
  const OLD = [M, D(1), D(7), D(8), D(14), D(15), D(21), D(22)].join(","), NEW = [M, D(1), D(7), D(8), D(10), D(15), D(17), D(22)].join(",");
  ok(dates(u0) === OLD && dates(p0) === [D(2), D(4), D(9), D(16), D(18), D(23)].join(",") && u0.lessons.length === 8 && p0.lessons.length === 6,
    "Religion 4b (Mo, Di 08:00) mit acht Sitzungen und PoWi 8G (Mi, jede zweite Woche auch Fr) mit sechs Sitzungen ab " + fmtDay(M));
  // alles an der Einheit außer den Terminen: Nummern, Inhalte, Kompetenz und die Sitzung je Stunde
  const rest = (u) => JSON.stringify([u.rows.map(({ date, time, minutes, ...r }) => [r, (u.lessons.find((l) => l.row === r.uid) || {}).id]), u.plan, u.title]);

  const PT = { width: 834, height: 1194 }, LS = { width: 1194, height: 834 };
  const ctxFor = async (vp = LS, scheme = "light", extra = {}) => { const c = await browser.newContext({ viewport: vp, colorScheme: scheme, storageState: storage, ...extra }); await c.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE }); return c; };
  const ctx = await ctxFor(), p = await ctx.newPage(); watch(p, "Stundenplan");
  const card = p.locator("#stundenplan"), line = (id) => card.locator('.tp-line[data-course="' + id + '"]'), lineText = async (id) => clean(await line(id).evaluate((el) => [...el.children].map((x) => x.textContent).join(" | ")));
  const focused = () => p.evaluate(() => { const a = document.activeElement; return a ? a.getAttribute("aria-label") || a.textContent.replace(/\s+/g, " ").trim() : ""; });
  const table = (root) => root.locator("tbody tr").evaluateAll((els) => els.map((tr) => [...tr.children].map((x) => x.textContent.replace(/\s+/g, " ").trim())));
  const button = (name) => p.getByRole("button", { name, exact: true });

  /* ---------- Karte in den Einstellungen, Seite der Klasse ---------- */
  await p.goto(BASE + "/#/lk/einstellungen"); await line(rel.id).waitFor({ timeout: 20000 });
  ok(await card.evaluate((el) => el.previousElementSibling && el.previousElementSibling.id) === "freedays" && (await lineText(rel.id)).startsWith("Religion · Jahrgang 4 (Klasse 4b) | ") && (await lineText(rel.id)).endsWith("Mo 08:00–08:40, Di 08:00–08:40")
    && (await lineText(powi.id)).includes("Mi 10:00–10:45, Fr 10:00–10:45 (nur " + wk + "-Woche)") && await card.locator(".tp-hints").count() === 0,
    "Einstellungen: Karte „Stundenplan“ direkt nach „Unterrichtsfreie Tage“ mit den Terminen jeder Klasse, noch ohne Hinweis („" + await lineText(rel.id) + "“)");
  await p.goto(BASE + "/#/lk/klassen/" + rel.id);
  const cs = p.locator("section.cs-card"); await cs.getByText("Mo 08:00–08:40, Di 08:00–08:40").first().waitFor({ timeout: 15000 });
  ok(await cs.locator(".cs-row").count() === 0 && await cs.getByRole("button", { name: "+ Termin pro Woche" }).count() === 0 && await cs.getByLabel("Zahl der Kinder im Kurs").inputValue() === "19",
    "Seite der Klasse: „Kurseinstellungen“ zeigen die Termine nur noch an, die Zahl der Kinder bleibt änderbar");
  await cs.getByRole("link", { name: "Stundenplan ändern" }).click();
  const block = (id) => p.locator("#tp-" + id), what = (id, t) => block(id).getByLabel(t + ": Was ändert sich?", { exact: true });
  await block(rel.id).waitFor({ timeout: 15000 });
  ok(p.url().endsWith("#/lk/stundenplan/" + rel.id) && await focused() === "Religion · Jahrgang 4 (Klasse 4b)" && await p.locator('input[name="tp-when"]:checked').count() === (coming ? 1 : 0),
    "„Stundenplan ändern“ öffnet die Seite bei dieser Klasse; „ab wann“ ist nicht vorgewählt");
  ok(same(await p.locator("main h2").allTextContents(), ["1. Ab wann gilt der neue Stundenplan?", "2. Was ändert sich?", "3. Vorschau"]), "Seite „Stundenplan ändern“ mit drei Schritten untereinander");

  /* ---------- Verlassen mit ungespeicherten Eingaben ---------- */
  const crumb = p.locator(".crumbs").getByRole("link", { name: "Einstellungen" }), leave = p.locator(".modal", { hasText: "Seite verlassen?" });
  await what(rel.id, "Mo 08:00–08:40").selectOption("drop");
  await button("Abmelden").click(); await leave.waitFor({ timeout: 5000 });
  await leave.getByRole("button", { name: "Abbrechen" }).click(); await leave.waitFor({ state: "detached", timeout: 5000 });
  const token = await p.evaluate(() => localStorage.getItem("u.ttoken")), me = await fetch(BASE + "/api/teacher/me", { headers: { Authorization: "Bearer " + token } });
  ok(!!token && me.status === 200 && p.url().endsWith("#/lk/stundenplan/" + rel.id) && await what(rel.id, "Mo 08:00–08:40").inputValue() === "drop", "„Abmelden“ mit ungespeicherten Änderungen: Nachfrage, bevor die Anmeldung endet; „Abbrechen“ bleibt angemeldet auf der Seite");
  await crumb.click(); await leave.waitFor({ timeout: 5000 });
  await leave.getByRole("button", { name: "Verlassen", exact: true }).click(); await line(rel.id).waitFor({ timeout: 15000 });
  ok(p.url().endsWith("#/lk/einstellungen") && await leave.count() === 0 && (await lineText(rel.id)).endsWith("Mo 08:00–08:40, Di 08:00–08:40"), "„Verlassen“: Die Seite wechselt ohne zweite Nachfrage, gespeichert ist nichts");
  await p.goto(BASE + "/#/lk/stundenplan/" + rel.id); await block(rel.id).waitFor({ timeout: 15000 });
  ok(await what(rel.id, "Mo 08:00–08:40").inputValue() === "keep", "wieder auf der Seite: Die aufgegebenen Eingaben sind weg");

  /* ---------- Die drei Schritte ohne Maus ---------- */
  await p.getByLabel("ab einem Datum", { exact: true }).focus(); await p.keyboard.press("Space");
  await p.locator("#tp-from").fill(S);
  await what(rel.id, "Mo 08:00–08:40").focus(); await p.keyboard.press("w");
  const day = block(rel.id).getByLabel("Wochentag statt Mo 08:00–08:40", { exact: true });
  await day.focus(); await p.keyboard.type("Don");
  ok(await what(rel.id, "Mo 08:00–08:40").inputValue() === "to" && await day.inputValue() === "4" && await block(rel.id).getByLabel("Beginn statt Mo 08:00–08:40 (Uhrzeit)").inputValue() === "08:00" && await what(rel.id, "Di 08:00–08:40").inputValue() === "keep",
    "ohne Maus: ab " + fmtDay(S) + ", „wird zu …“ Donnerstag (Uhrzeit und Länge vom alten Termin), der Dienstag bleibt");
  // „Abbrechen“ in der Nachfrage lässt alles stehen; beim Schließen fragt der Browser
  await crumb.click(); await leave.waitFor({ timeout: 5000 });
  await leave.getByRole("button", { name: "Abbrechen" }).click(); await leave.waitFor({ state: "detached", timeout: 5000 });
  ok(p.url().endsWith("#/lk/stundenplan/" + rel.id) && await day.inputValue() === "4", "Verlassen mit ungespeicherten Änderungen: Nachfrage; „Abbrechen“ bleibt auf der Seite, die Eingaben stehen noch da");
  const asked = p.waitForEvent("dialog", { timeout: 5000 }); await p.close({ runBeforeUnload: true });
  const dlg0 = await asked, kind = dlg0.type(); await dlg0.dismiss();
  ok(kind === "beforeunload" && !p.isClosed() && await day.inputValue() === "4", "Schließen des Fensters: Der Browser fragt nach");
  await button("Vorschau anzeigen").focus(); await p.keyboard.press("Enter");
  const units = p.locator(".tp-unit"); await units.first().waitFor({ timeout: 15000 });
  const row = (n, from, to) => ["Stunde " + n + " „" + JOSEF[n - 1] + "“", fmtDay(from) + ", 08:00 Uhr", fmtDay(to) + ", 08:00 Uhr"];
  ok(await units.count() === 1 && same(await table(units.first()), [row(5, D(14), D(10)), row(7, D(21), D(17))]) && same(await table(p.locator(".tp-preview")).then((x) => x[0]), ["Religion · Jahrgang 4 (Klasse 4b)", "Mo 08:00–08:40, Di 08:00–08:40", "Di 08:00–08:40, Do 08:00–08:40"]),
    "Vorschau: alte und neue Termine der Klasse, „Stunde · bisher · neu“ für Stunde 5 und 7 wie in Wunsch 4; die 8G betrifft es nicht");
  ok(await focused() === "3. Vorschau" && await p.locator('.tp-note[role="status"]').textContent() === "2 Stunden bekommen einen neuen Termin." && dates(await getUnit(u0.id)) === OLD, "der Fokus liegt auf „3. Vorschau“, der Überblick steht in einer Statuszeile; gespeichert ist noch nichts");
  for (const [name, vp] of [["hoch", PT], ["quer", LS]]) {   // iPad: ganze Seite samt Vorschau, hell und dunkel, nichts ragt über den Rand
    await p.setViewportSize(vp);
    for (const scheme of ["light", "dark"]) {
      await p.emulateMedia({ colorScheme: scheme }); await p.waitForTimeout(100);
      const { issues } = await horizontalIssues(p);
      ok(!issues.length, "iPad " + name + ", " + (scheme === "dark" ? "dunkel" : "hell") + ": „Stundenplan ändern“ passt in die Breite" + (issues.length ? " – " + JSON.stringify(issues[0]) : ""));
      if (shots || (name === "hoch" && scheme === "light")) await p.screenshot({ path: join(shots || OUT, "stundenplan-aendern-ipad-" + name + "-" + scheme + ".png"), fullPage: true });
    }
  }
  await p.emulateMedia({ colorScheme: "light" });
  await block(rel.id).getByLabel("Beginn statt Mo 08:00–08:40 (Uhrzeit)").fill("08:45");
  ok(await button(ONLY).isDisabled() && await button(SHIFT).isDisabled() && await units.count() === 0 && (await p.locator(".tp-note").textContent()).startsWith("Sie haben etwas geändert."), "etwas geändert: Die Vorschau gilt nicht mehr, beide Knöpfe zum Speichern sind aus");
  await block(rel.id).getByLabel("Beginn statt Mo 08:00–08:40 (Uhrzeit)").fill("08:00");
  await button("Vorschau anzeigen").click(); await units.first().waitFor({ timeout: 15000 });

  /* ---------- Die Antwort auf das Speichern geht verloren, während „Seite verlassen?“ offen steht ---------- */
  const posts = [], SAVING = "**/api/teacher/timetable";
  p.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/api/teacher/timetable")) posts.push(r.postData()); });
  let drop = null;
  const gate = new Promise((r) => { drop = r; });
  await p.route(SAVING, async (r) => { await gate; await r.fetch(); await r.abort(); }, { times: 1 });   // der Server speichert, die Seite erfährt es nicht
  await button(ONLY).click();
  await crumb.click(); await leave.waitFor({ timeout: 5000 });
  const asks = clean(await leave.locator("p").textContent());
  drop();
  await leave.waitFor({ state: "detached", timeout: 15000 });
  const fault = p.locator(".tp-step .err", { hasText: "Ob schon gespeichert wurde, ist nicht sicher: Bitte wählen Sie denselben Knopf noch einmal" });
  await fault.waitFor({ timeout: 5000 });
  ok(asks.startsWith("Das Speichern läuft noch.") && p.url().endsWith("#/lk/stundenplan/" + rel.id), "Beim Verlassen, während gespeichert wird, sagt die Nachfrage es; sobald das Ergebnis da ist, schließt sie sich („" + asks + "“)");
  // der Klick auf den Pfad hat ganz nach oben geführt: Meldung und Knopf stehen trotzdem im Bild, und der Fokus liegt auf dem Knopf
  const there = await p.waitForFunction((label) => {
    const bar = document.querySelector(".topbar").getBoundingClientRect().bottom, btn = [...document.querySelectorAll(".tp-acts .btn")].find((b) => b.textContent === label), err = [...document.querySelectorAll(".tp-step .err")].find((e) => e.textContent);
    return document.activeElement === btn && [err, btn].every((x) => { const r = x.getBoundingClientRect(); return r.top >= bar && r.bottom <= innerHeight; });
  }, ONLY, { timeout: 5000 }).then(() => true, () => false);
  ok(there, "danach stehen die Meldung und derselbe Knopf im Bild, und der Fokus liegt auf dem Knopf");
  const still = await p.evaluate((id) => { const s = document.querySelector("#tp-" + id + " select"); s.focus(); return document.activeElement !== s && !!s.closest("[inert]"); }, rel.id);
  ok(still && await button(ONLY).isEnabled() && await button(SHIFT).isDisabled() && await button("Vorschau anzeigen").isDisabled() && await units.count() === 1, "Antwort verloren: Die Seite sagt, dass es nicht sicher ist, nimmt keine Eingaben an und bietet nur denselben Knopf noch einmal an");
  if (shots) await p.screenshot({ path: join(shots, "stundenplan-antwort-verloren.png"), fullPage: true });
  await crumb.click(); await leave.waitFor({ timeout: 5000 });
  ok(clean(await leave.locator("p").textContent()).startsWith("Ob Ihre Änderungen am Stundenplan gespeichert sind, ist nicht sicher."), "auch die Nachfrage beim Verlassen sagt dann, dass es nicht sicher ist");
  await leave.getByRole("button", { name: "Abbrechen" }).click(); await leave.waitFor({ state: "detached", timeout: 5000 });
  const once = await getUnit(u0.id);

  /* ---------- „Nur speichern“: der Hinweis an drei Stellen, dann verteilen ---------- */
  await button(ONLY).click();
  await card.locator(".tp-status", { hasText: "Gespeichert: Der neue Stundenplan gilt ab " + fmtDay(S) + "." }).waitFor({ timeout: 15000 });
  await line(rel.id).waitFor({ timeout: 15000 });
  const u1 = await getUnit(u0.id);
  ok(posts.length === 2 && posts[0] === posts[1] && once.version === u0.version + 1 && u1.version === once.version, "Derselbe Knopf noch einmal: dieselbe Anfrage, gespeichert ist es genau einmal, und die Karte nennt das Ergebnis des ersten Versuchs");
  ok(dates(u1) === OLD && bySession(u1) === OLD && rest(u1) === rest(u0) && (await lineText(rel.id)).endsWith("ab " + fmtDay(S) + ": Di 08:00–08:40, Do 08:00–08:40") && await focused() === "Stundenplan",
    "„Nur speichern“: Die Sitzungen bleiben, die Karte nennt das Ergebnis und die geplante Änderung („" + await lineText(rel.id) + "“)");
  const lines = (loc) => loc.evaluateAll((els) => els.map((e) => e.textContent.replace(/\s+/g, " ").trim()).filter(Boolean));
  const item = (root) => root.locator('.ph-item[data-unit="' + u0.id + '"]');
  /* der Hinweis dort, wo er steht: Karte, Startseite, Einheit → je Stelle seine Sätze (null = kein Hinweis) */
  const hintsAt = async () => {
    const out = [];
    await p.goto(BASE + "/#/lk/einstellungen"); await line(rel.id).waitFor({ timeout: 15000 });
    out.push(await item(card).count() ? [await card.locator(".tp-hints h3").textContent(), ...(await lines(item(card).locator("p"))).slice(1)] : null);
    const loaded = p.waitForResponse((r) => r.url().includes("/api/teacher/schedule"), { timeout: 20000 });
    await p.goto(BASE + "/#/lk"); await (await loaded).finished(); await p.waitForTimeout(300);   // Kalender und Hinweise kommen aus derselben Antwort
    const home = p.locator(".planhints");
    out.push(await home.count() ? [await home.locator("h2").textContent(), ...(await lines(item(home).locator("p"))).slice(1)] : null);
    if (out[1]) ok(await home.evaluate((el) => el.closest(".hinweise").previousElementSibling.matches(".weekcal")) && await item(home).getByRole("link", { name: "Zur Einheit" }).getAttribute("href") === "#/lk/u/" + u0.id, "Startseite: Der Hinweis steht direkt unter dem Kalender und führt zur Einheit");
    await p.goto(BASE + "/#/lk/u/" + u0.id); await p.locator("section.unit-schema").waitFor({ timeout: 15000 });
    out.push(await p.locator(".revisebox").count() ? [await p.locator(".revisebox h2").textContent(), ...await lines(p.locator(".revisebox p"))] : null);
    return out;
  };
  const three = (first, sentence) => { const text = [sentence, "Bitte überarbeiten Sie die Einheit."]; return [["1 Einheit muss überarbeitet werden", ...text], ["1 Einheit muss überarbeitet werden", ...text], [first, ...text]]; };
  const WHY = "Die Einheit muss wegen des neuen Stundenplans überarbeitet werden", since = "Neuer Stundenplan ab " + fmtDay(S) + ": ";
  let seen = await hintsAt();
  ok(same(seen, three(WHY, since + "Die Sitzungen sind noch nicht auf die neuen Termine verteilt.")), "Hinweis in den Einstellungen, unter dem Kalender und in der Einheit mit demselben Text: " + JSON.stringify(seen));
  if (tool) {
    const text = (await tool("get_unit", { unit_id: u0.id })).content[0].text;
    ok(text.includes("## Neuer Stundenplan") && text.includes("Sitzungen jetzt verschieben") && !/krank/i.test(text), "Connector get_unit: neuer Stundenplan, zuerst „Sitzungen jetzt verschieben“; nirgends eine Krankmeldung");
  }
  await button("Sitzungen jetzt verschieben").click();
  const dlg = p.locator(".modal", { hasText: "Sitzungen jetzt verschieben" }); await dlg.locator(".tp-unit").waitFor({ timeout: 15000 });
  ok(same(await table(dlg.locator(".tp-unit")), [row(5, D(14), D(10)), row(7, D(21), D(17))]) && dates(await getUnit(u0.id)) === OLD, "„Sitzungen jetzt verschieben“: neue Vorschau nur dieser Einheit, noch nichts gespeichert");
  if (shots) await p.screenshot({ path: join(shots, "sitzungen-verschieben-ipad-quer-light.png") });
  await dlg.getByRole("button", { name: "Sitzungen verschieben", exact: true }).click(); await dlg.waitFor({ state: "detached", timeout: 15000 });
  await p.locator(".revisebox p", { hasText: "2 Stunden haben einen neuen Termin." }).waitFor({ timeout: 15000 });
  const u2 = await getUnit(u0.id);
  ok(dates(u2) === NEW && bySession(u2) === NEW && u2.lessons.every((l) => l.time === "08:00") && rest(u2) === rest(u0),
    "verteilt wie in Wunsch 4: Stunde 5 bis 8 am " + [D(10), D(15), D(17), D(22)].map((d) => fmtDay(d).slice(0, 9)).join(", ") + "; Nummern, Inhalte, Kompetenz und Sitzungen bleiben");
  seen = await hintsAt();
  ok(same(seen, three(WHY, since + "2 Stunden haben einen neuen Termin.")), "der Hinweis nennt jetzt an allen drei Stellen zwei Stunden mit neuem Termin");
  await p.locator(".revisebox").getByRole("button", { name: "Einheit mit Claude überarbeiten" }).click();
  const hand = p.locator(".modal", { hasText: "Einheit nach dem neuen Stundenplan überarbeiten" }); await hand.waitFor({ timeout: 10000 });
  await hand.getByRole("button", { name: "Prompt kopieren" }).click();
  const prompt = await p.evaluate(() => navigator.clipboard.readText());
  ok(prompt.includes(u0.id) && prompt.includes(fmtDay(S)) && prompt.includes("ueberarbeitet: true") && !/krank|ausgefallen/i.test(prompt), "Prompt: neuer Stundenplan ab " + fmtDay(S) + ", ohne „krank“ und „ausgefallen“, der Hinweis wird mit der Überarbeitung geschlossen");
  await p.keyboard.press("Escape"); await hand.waitFor({ state: "detached", timeout: 5000 });

  /* ---------- Wochenkalender: vorher wie bisher, danach der neue Plan ---------- */
  {
    const c = await ctxFor(LS); await c.clock.install({ time: berlinTime(D(7), "07:00") });   // Montag der zweiten Woche – der Kalender zeigt sie
    const q = await c.newPage(); watch(q, "Stundenplan, Kalender");
    const days = () => q.locator(".weekcal .wk-day").evaluateAll((els) => els.map((e) => [...e.querySelectorAll(".wk-ev")].filter((x) => x.textContent.includes("Religion 4b")).length));
    await q.goto(BASE + "/#/lk"); await q.locator(".weekcal .wk-ev", { hasText: "Religion 4b" }).first().waitFor({ timeout: 20000 });
    const first = await days();
    if (shots) await q.screenshot({ path: join(shots, "startseite-hinweis-ipad-quer-light.png"), fullPage: true });
    await q.locator(".weekcal").getByRole("button", { name: "Nächste Woche" }).click(); await q.waitForTimeout(400);
    ok(same(first.slice(0, 5), [1, 1, 0, 1, 0]) && same((await days()).slice(0, 5), [0, 1, 0, 1, 0]), "Wochenkalender: in der Woche des Wechsels Mo, Di und Do, danach nur noch Di und Do");
    await c.close();
  }
  await p.locator(".revisebox").getByRole("button", { name: "Erledigt – Hinweis entfernen" }).click(); await p.locator(".revisebox").waitFor({ state: "detached", timeout: 10000 });
  ok(same(await hintsAt(), [null, null, null]), "„Erledigt – Hinweis entfernen“: Der Hinweis ist an allen drei Stellen weg");

  /* ---------- A- und B-Wochen tauschen: gilt für die Schule ab der gewählten Woche ---------- */
  await p.goto(BASE + "/#/lk/einstellungen"); await line(powi.id).waitFor({ timeout: 15000 });
  await card.getByRole("button", { name: "Ab einer Woche tauschen" }).click();
  const swap = p.locator(".modal", { hasText: "A- und B-Wochen tauschen" });
  await swap.locator("#tp-week").selectOption(D(7)); await swap.locator(".tp-unit", { hasText: "Demokratie in Deutschland" }).waitFor({ timeout: 15000 });
  await swap.getByText("wird eine " + wk + "-Woche.").waitFor({ timeout: 5000 });
  const at10 = (d) => fmtDay(d) + ", 10:00 Uhr";
  ok(same(await table(swap.locator(".tp-unit", { hasText: "Demokratie in Deutschland" })), [["Stunde 4 „Bundestag“", at10(D(16)), at10(D(11))], ["Stunde 5 „Bundesrat“", at10(D(18)), at10(D(16))]]) && await swap.locator(".tp-unit").count() === 1,
    "„Ab einer Woche tauschen“: Die Woche ab " + fmtDay(D(7)) + " wird eine " + wk + "-Woche; die Vorschau zeigt nur die 8G, nicht die Grundschule");
  if (shots) await p.screenshot({ path: join(shots, "wochen-tauschen-ipad-quer-light.png") });
  await swap.getByRole("button", { name: SHIFT, exact: true }).click();
  await card.locator(".tp-status", { hasText: "getauscht. 2 Stunden haben in 1 Einheit einen neuen Termin." }).waitFor({ timeout: 15000 });
  const weeks = must(await T("GET", "/api/teacher/courses"), "Klassen").weeks.gym, p1 = await getUnit(p0.id);
  ok(weekLetter(M, weeks) === wk && weekLetter(D(7), weeks) === wk && weekLetter(D(14), weeks) === other && dates(p1) === [D(2), D(4), D(9), D(11), D(16), D(23)].join(",") && bySession(p1) === dates(p1), "getauscht ab dieser Woche, vorher bleibt alles; die Sitzungen der 8G liegen auf den neuen A- und B-Terminen");

  /* ---------- „Sitzungen jetzt verschieben“ auf einer Sitzungsseite des Gymnasiums: Das Datum dort folgt sofort ---------- */
  await T("PATCH", "/api/teacher/units/" + p0.id, { reviseDone: true });
  {
    const change = { from: S, classes: [{ id: powi.id, terms: [{ from: term(3, "10:00", 45), to: term(4, "11:40", 45) }, { from: term(5, "10:00", 45, wk), to: term(5, "10:00", 45, wk) }] }] };
    const { check } = must(await T("POST", "/api/teacher/timetable/preview", change), "Vorschau");
    must(await T("POST", "/api/teacher/timetable", { ...change, check, shift: false }), "Nur speichern");
    const lesson = p1.lessons.find((l) => l.date === D(16)), field = p.locator('input[aria-label="Datum der Sitzung"]');
    await p.goto(BASE + "/#/lk/s/" + lesson.id); await field.waitFor({ timeout: 15000 }); await p.locator(".revisebox").waitFor({ timeout: 15000 });
    const before = await field.inputValue();
    await button("Sitzungen jetzt verschieben").click(); await dlg.locator(".tp-unit").waitFor({ timeout: 15000 });
    await dlg.getByRole("button", { name: "Sitzungen verschieben", exact: true }).click(); await dlg.waitFor({ state: "detached", timeout: 15000 });
    await p.locator(".pagehead .chip", { hasText: fmtDay(D(17)) }).waitFor({ timeout: 10000 });
    ok(before === D(16) && await field.inputValue() === D(17) && await p.locator(".revisebox").count() === 1, "Sitzungsseite (Gymnasium): nach „Sitzungen jetzt verschieben“ steht das neue Datum sofort da (" + fmtDay(D(17)) + ")");
    await T("PATCH", "/api/teacher/units/" + p0.id, { reviseDone: true });
  }

  /* ---------- Eine Klasse aus dem Stundenplan nehmen, eine neue anlegen – zusammen gespeichert ---------- */
  await p.goto(BASE + "/#/lk/stundenplan"); await block(powi.id).waitFor({ timeout: 15000 });
  await p.getByLabel("ab einem Datum", { exact: true }).check(); await p.locator("#tp-from").fill(D(14));
  await block(powi.id).getByRole("button", { name: "Klasse aus dem Stundenplan nehmen" }).click();
  await block(powi.id).getByText("Was mit den kommenden Sitzungen geschehen soll, fragt die Vorschau.").waitFor({ timeout: 5000 });
  await button("+ Klasse oder Kurs").click();
  if (await p.locator("#tp-pick").count()) await button("Neue Klasse oder neuen Kurs anlegen").click();   // sind keine Klassen ohne Termine da, kommt gleich das Formular
  const fresh = p.locator(".tp-fresh");
  for (const label of ["Gymnasium", "Politik und Wirtschaft", "Jahrgang 10", "10B"]) await fresh.getByLabel(label, { exact: true }).check();
  await fresh.getByRole("button", { name: "+ Termin pro Woche" }).click();
  await fresh.getByLabel("Wochentag des Termins 1").selectOption({ label: "Donnerstag" }); await fresh.getByLabel("Beginn des Termins 1 (Uhrzeit)").fill("11:40");
  await button("Vorschau anzeigen").click(); await p.locator(".tp-unit").first().waitFor({ timeout: 15000 });
  const heads = await table(p.locator(".tp-preview .table-wrap").first());
  ok(same(heads.map((x) => [x[0], x[2]]), [["8G (Politik und Wirtschaft)", "nicht mehr im Stundenplan"], ["10B (Politik und Wirtschaft)", "Do 11:40–12:25"]]) && heads[1][1] === "neu angelegt"
    && (await table(p.locator(".tp-unit").first())).every((x) => x[2] === "ohne Termin") && !(await hintsNow()).length,
    "Vorschau: 8G nicht mehr im Stundenplan (kommende Stunden ohne Termin), 10B neu mit Do 11:40; gespeichert ist noch nichts");
  if (shots) await p.screenshot({ path: join(shots, "klasse-herausnehmen-ipad-quer-light.png"), fullPage: true });
  // ohne Antwort zu den kommenden Sitzungen der 8G (Umbau 3.H4 Teil B, B6) sind beide Knöpfe aus; nichts ist vorausgewählt
  const ask = p.locator(".tp-ask");
  ok(await ask.count() === 1 && await ask.locator("input:checked").count() === 0 && await button(SHIFT).isDisabled() && await button(ONLY).isDisabled(), "Klasse herausgenommen: Die Vorschau fragt, was mit den kommenden Sitzungen geschehen soll; vorher lässt sich nichts speichern");
  await ask.getByRole("radio", { name: "Ohne Termin behalten (empfohlen)" }).check();
  await button(SHIFT).click();
  await card.locator(".tp-status", { hasText: "Gespeichert: Der neue Stundenplan gilt ab " + fmtDay(D(14)) + ". 2 Stunden haben keinen Termin mehr." }).waitFor({ timeout: 15000 });
  const p2 = await getUnit(p0.id), list = must(await T("GET", "/api/teacher/courses"), "Klassen").courses, ten = list.find((c) => c.groupKey === "10B" && c.schoolYear === year), out = list.find((c) => c.id === powi.id);
  ok(p2.lessons.length === 6 && p2.rows.slice(0, 4).every((r) => r.date) && p2.rows.slice(4).every((r) => !r.date) && bySession(p2) === dates(p2) && rest(p2) === rest(p0) && !timesAt(out.times, D(14)).weekdays.length
    && !!ten && timesShort(timesAt(ten.times, D(14)).weekdays, true) === "Do 11:40–12:25" && !timesAt(ten.times, D(13)).weekdays.length,
    "gespeichert: Von der 8G ist nichts gelöscht, ihre Stunden ab " + fmtDay(D(14)) + " sind ohne Termin; die 10B gibt es, ihr Stundenplan gilt ab diesem Tag");
  const lost = card.locator('.ph-item[data-unit="' + p0.id + '"]'); await lost.waitFor({ timeout: 10000 });
  ok(same((await lines(lost.locator("p"))).slice(1), ["Neuer Stundenplan ab " + fmtDay(D(14)) + ".", "2 Stunden sind ohne Termin: Stunde 5 „Bundesrat“, Stunde 6 „Koalition“.", "Bitte überarbeiten Sie die Einheit."]) && (await lineText(powi.id)).endsWith("ab " + fmtDay(D(14)) + ": nicht mehr im Stundenplan"),
    "der Hinweis nennt die Stunden ohne Termin; die Karte zeigt, ab wann die 8G nicht mehr im Stundenplan steht");
  if (shots) for (const [name, vp] of [["hoch", PT], ["handy", { width: 390, height: 844 }]]) for (const scheme of ["light", "dark"]) {
    await p.setViewportSize(vp); await p.emulateMedia({ colorScheme: scheme }); await p.waitForTimeout(100);
    await card.screenshot({ path: join(shots, "karte-" + name + "-" + scheme + ".png") });
  }
  else await card.screenshot({ path: join(OUT, "einstellungen-stundenplan.png") });

  /* ---------- Aufräumen ---------- */
  for (const id of [u0.id, p0.id]) { for (const l of (await getUnit(id)).lessons) await T("DELETE", "/api/teacher/lessons/" + l.id); await T("DELETE", "/api/teacher/units/" + id); }
  const gone = [];
  for (const id of [rel.id, powi.id, ten.id]) gone.push((await T("DELETE", "/api/teacher/courses/" + id)).status);
  ok(same(gone, [200, 200, 200]) && !(await hintsNow()).length, "Einheiten, Sitzungen und Klassen dieses Schritts wieder gelöscht");
  await ctx.close();
}
