// fachwissen.mjs – End-to-End-Prüfung von Nachtrag 68, Änderung 3 (06.12.2026): „Fachwissen für die Lehrkraft“ (Gymnasium). Eigener Kurs PoWi 8H mit einer Sitzung heute
// (Beginn in einer Stunde – sie steht im Podcast für heute), danach gelöscht. Geprüft: Claude speichert Schulportal-Eintrag, Zusammenfassung und Fachwissen über den
// Connector (Rückmeldung, Erinnerung vorher); get_lesson nennt es; auf der Sitzungsseite die aufklappbare Karte (zugeklappt, Wortzahl im Kopf, Absätze, Bearbeiten speichert);
// in „Ich bin jetzt im Unterricht“ zugeklappt unter dem Verlaufsplan; die Grundlage des Podcasts (GET /api/teacher/podcast/plan) trägt es, der Quelltext enthält es und die
// Steueranweisung bittet darum, es zu erklären; Schüler:innen sehen es nie. Bildschirmfotos 390 und 1280 px, hell und dunkel. Frei erfundene Inhalte.
// ctx = {browser, tp (Seite der Lehrkraft, angemeldet), BASE, T (Fetch mit Anmeldung), tool (Connector), ok, OUT, SHOT, devices, watch, horizontalIssues}
import { join } from "node:path";

export const FW_PORTAL = "**1) Einstieg**\n- Karikatur ~~Wer darf wählen?~~ beschreiben\n\n**2) Partnerarbeit**\n- Arbeitsblatt ~~Wahlrechtsgrundsätze~~ bearbeiten\n- Ergebnisse im Plenum besprechen";
export const FW_TEXT = "Die Wahlrechtsgrundsätze stehen in Artikel 38 Absatz 1 des Grundgesetzes: Die Abgeordneten des Bundestages werden in allgemeiner, unmittelbarer, freier, gleicher und geheimer Wahl gewählt.\n\n" +
  "Allgemein heißt, dass grundsätzlich alle Staatsbürgerinnen und Staatsbürger ab 18 Jahren wählen dürfen. Unmittelbar bedeutet, dass die Stimmen ohne Wahlleute direkt über die Abgeordneten entscheiden. " +
  "Frei ist die Wahl, wenn niemand zu einer bestimmten Entscheidung gedrängt wird; gleich, wenn jede Stimme dasselbe Gewicht hat; geheim, wenn niemand erfahren kann, wie jemand gewählt hat.\n\n" +
  "Fachlich umstritten ist vor allem das Wahlalter: Bei Europa- und manchen Landtagswahlen dürfen schon 16-Jährige wählen, bei der Bundestagswahl nicht.";

export async function fachwissenE2E({ browser, tp: tp0, BASE, T, tool, ok, OUT, SHOT, devices, watch = () => {}, horizontalIssues = null }) {
  let tp = tp0;
  const { addDays, berlinToday } = await import("../../public/shared.js");
  const KN = await import("../../public/knowledge.js");
  const PL = await import("../../public/podcastlib.js");
  const berlinAt = (ms) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return { date: p.year + "-" + p.month + "-" + p.day, time: p.hour + ":" + p.minute }; };
  // heute (auch am Wochenende – die Sitzung wird direkt an die Zeile gehängt), Beginn in einer Stunde: sie steht im Podcast für heute
  const day = berlinToday(), at1 = berlinAt(Date.now() + 60 * 60e3), time = at1.date === day ? at1.time : "23:30";
  const u = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "8H", title: "Wahlen (Fachwissen)", params: { start: day, end: addDays(day, 7), weekdays: [{ day: 1, minutes: 45, time: "08:00" }] } })).data.unit;
  await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: "Wahlen (Fachwissen)", lernaufgabe: "Plakat" }, rows: [{ stundenfrage: "Wer darf wählen?", ablauf: ["Karikatur", "Arbeitsblatt"], date: day, time, minutes: 45 }] });
  const row = (await T("GET", "/api/teacher/units/" + u.id)).data.unit.rows[0];
  const S = (await T("POST", "/api/teacher/lessons", { unitId: u.id, unitRow: row.uid, date: day, startTime: time, durationMin: 45 })).data.lesson;
  ok(!!S && S.date === day && S.startTime === time, "Test-Kurs PoWi 8H: Sitzung heute (" + day + ") um " + time + " Uhr");
  let sp = null, sctx = null, kctx = null;
  try {
    /* ---------- Claude plant (Connector) ---------- */
    let r = await tool("save_schulportal_entry", { lesson_id: S.id, text: FW_PORTAL });
    ok(!r.isError && r.content[0].text.includes(KN.KNOWLEDGE_MISSING), "save_schulportal_entry erinnert an das fehlende Fachwissen");
    r = await tool("update_lesson", { lesson_id: S.id, zusammenfassung_lehrkraft: "Zu Beginn beschreiben die Schüler:innen eine Karikatur. Danach bearbeiten sie in Partnerarbeit das Arbeitsblatt.", fachwissen_lehrkraft: FW_TEXT });
    ok(!r.isError && r.content[0].text.includes(KN.KNOWLEDGE_TITLE + " gespeichert (" + KN.knowledgeWords(FW_TEXT) + " Wörter"), "update_lesson speichert das Fachwissen (" + KN.knowledgeWords(FW_TEXT) + " Wörter)");
    r = await tool("get_lesson", { lesson_id: S.id });
    ok(r.content[0].text.includes("\n## " + KN.KNOWLEDGE_TITLE + "\n" + FW_TEXT + "\n(Stand: "), "get_lesson: Abschnitt „Fachwissen für die Lehrkraft“ mit Text und Stand");
    r = await tool("save_schulportal_entry", { lesson_id: S.id, text: FW_PORTAL });
    ok(!r.isError && !r.content[0].text.includes(KN.KNOWLEDGE_TITLE), "danach keine Erinnerung mehr");

    /* ---------- Sitzungsseite: Karte (eigener Kontext mit echtem Zu- und Aufklappen – ohne die Testhilfe OPEN_FOLDS, wie sessionhead.mjs) ---------- */
    const tStore = await tp.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
    kctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, realFolds: true });
    await kctx.addInitScript((st) => { if (!sessionStorage.getItem("x")) { for (const [k, v] of Object.entries(JSON.parse(st))) localStorage.setItem(k, v); sessionStorage.setItem("x", "1"); } }, tStore);
    tp = await kctx.newPage(); watch(tp, "Lehrkraft (Fachwissen)");
    await tp.goto(BASE + "/#/lk/s/" + S.id);
    const fold = tp.locator("#knowfold");
    await fold.waitFor({ timeout: 20000 });
    ok(await fold.evaluate((d) => d.tagName === "DETAILS" && !d.open) && (await tp.locator("#know-h").textContent()) === KN.KNOWLEDGE_TITLE
      && (await tp.locator("#know-badge").textContent()) === KN.knowledgeWords(FW_TEXT) + " Wörter", "Sitzungsseite: Karte „Fachwissen für die Lehrkraft“ zugeklappt, Wortzahl im Kopf");
    ok(await tp.evaluate(() => { const k = document.getElementById("knowfold"); return !!k && !!k.previousElementSibling && k.previousElementSibling.id === "claudeplan" && !!k.nextElementSibling && k.nextElementSibling.id === "portalhw"; }),
      "… unter „Stunde mit Claude ändern“, vor „Schulportal-Eintrag und Hausaufgabe“");
    await fold.screenshot({ ...SHOT, style: SHOT.style + " .topbar{position:static!important}", path: join(OUT, "fachwissen-karte-zugeklappt.png") });
    await tp.locator("#knowfold > summary").click();
    ok(JSON.stringify(await tp.locator("#know-text p").allTextContents()) === JSON.stringify(FW_TEXT.split("\n\n")) && (await tp.locator(".know-meta").textContent()).startsWith("Stand: "),
      "aufgeklappt: die Absätze und der Stand");
    // Bearbeiten: einen Satz anhängen, speichern – Fokus zurück auf „Bearbeiten“
    await tp.locator("#know-edit-btn").click();
    ok(await tp.evaluate(() => document.activeElement && document.activeElement.id === "know-ta"), "Bearbeiten: Fokus im Textfeld");
    const more = FW_TEXT + "\n\nZum Nachlesen: Bundeszentrale für politische Bildung, Stichwort Wahlrecht.";
    await tp.fill("#know-ta", more);
    await tp.locator("#know-edit").getByRole("button", { name: "Speichern" }).click();
    await tp.locator("#knowfold .save-state", { hasText: "Gespeichert" }).waitFor({ timeout: 10000 });
    ok((await T("GET", "/api/teacher/lessons/" + S.id)).data.lesson.teacherKnowledge === more && await tp.evaluate(() => document.activeElement && document.activeElement.id === "know-edit-btn"),
      "gespeichert, Fokus zurück auf „Bearbeiten“");
    const vp = tp.viewportSize();
    for (const [w, hh] of [[1280, 900], [390, 844]]) for (const dark of [false, true]) {
      await tp.setViewportSize({ width: w, height: hh }); await tp.emulateMedia({ colorScheme: dark ? "dark" : "light" });
      await fold.scrollIntoViewIfNeeded();
      await fold.screenshot({ ...SHOT, style: SHOT.style + " .topbar{position:static!important}", path: join(OUT, "fachwissen-karte-" + w + (dark ? "-dunkel" : "") + ".png") });
      if (w === 390 && horizontalIssues) { const hi = await horizontalIssues(tp); ok(hi.issues.length === 0, "390 px" + (dark ? " (dunkel)" : "") + ": nur senkrecht scrollbar" + (hi.issues.length ? " " + JSON.stringify(hi.issues.slice(0, 2)) : "")); }
    }
    await tp.emulateMedia({ colorScheme: "light" }); await tp.setViewportSize(vp);
    const eb = await tp.locator("#know-edit-btn").boundingBox();
    ok(!!eb && eb.height >= 44 - 0.5, "„Bearbeiten“ mindestens 44 px hoch (" + (eb && Math.round(eb.height)) + ")");

    /* ---------- „Ich bin jetzt im Unterricht“: zugeklappt unter dem Verlaufsplan ---------- */
    await tp.locator("#inclass-go").click();
    const ic = tp.locator("#ic-know");
    await ic.waitFor({ timeout: 20000 });
    ok(await ic.evaluate((d) => d.tagName === "DETAILS" && !d.open && d.previousElementSibling && d.previousElementSibling.id === "ic-plancard"),
      "„Ich bin jetzt im Unterricht“: Fachwissen zugeklappt direkt unter dem Verlaufsplan");
    await tp.locator("#ic-know > summary").click();
    ok((await tp.locator("#ic-know-text p").allTextContents()).length === 4, "aufgeklappt: der Text (4 Absätze)");
    await ic.screenshot({ ...SHOT, path: join(OUT, "fachwissen-im-unterricht.png") });
    await tp.locator("#inclass-back").click();
    await tp.locator("#knowfold").waitFor({ state: "visible", timeout: 10000 });

    /* ---------- Podcast: Grundlage, Quelltext, Steueranweisung ---------- */
    const plan = { date: day, sessions: (await T("GET", "/api/teacher/podcast/plan?day=" + day)).data.sessions };
    const s = plan.sessions.find((x) => x.id === S.id);
    ok(!!s && s.knowledge === more, "GET /api/teacher/podcast/plan: die Sitzung trägt das Fachwissen");
    const src = PL.podcastSource(plan);
    ok(src.text.includes(PL.PODCAST_PART2) && src.text.includes(more) && PL.podcastSteer(src) === PL.PODCAST_STEER_KNOWLEDGE && PL.PODCAST_STEER_KNOWLEDGE.length <= 500,
      "Podcast-Quelltext enthält das Fachwissen der Stunde; die Steueranweisung (" + PL.PODCAST_STEER_KNOWLEDGE.length + " Zeichen) bittet darum, es in Grundzügen zu erklären");
    const task = PL.podcastTask(day, src.text, PL.podcastSteer(src));
    ok(task.includes("„" + PL.PODCAST_STEER_KNOWLEDGE + "“") && task.includes("Fachlich umstritten ist vor allem das Wahlalter"), "Auftrag für Claude in Chrome: Steueranweisung und Quelltext mit dem Fachwissen");

    // die Karte auf der Startseite: Abzeichen „mit Fachwissen“ und der Hinweis (nur, wenn die Sitzung heute noch bevorsteht – nahe Mitternacht übersprungen)
    if (at1.date === day) {
      await tp.goto(BASE + "/#/lk");
      await tp.locator(".podcast .pc-go").waitFor({ timeout: 20000 });
      await tp.locator(".podcast .pc-go").click();
      const radio = tp.locator('input[name=pc-day][value="' + day + '"]');
      await tp.locator(".pc-pick").waitFor({ timeout: 20000 });
      if (await radio.count()) { await radio.check(); await tp.getByRole("button", { name: "Für diesen Tag entwickeln" }).click(); }
      else await tp.getByRole("button", { name: "Trotzdem entwickeln: " + PL.podcastDayShort(day) }).click();
      await tp.locator(".pc-prep #pc-h").waitFor({ timeout: 20000 });
      const li = tp.locator(".pc-sessions li", { hasText: "Wer darf wählen?" });
      ok(await li.locator(".pc-know").count() === 1 && (await tp.locator(".pc-know-note").textContent()).includes("„Fachwissen für die Lehrkraft“ im Quelltext"),
        "Podcast-Karte: „mit Fachwissen“ bei der Sitzung und der Hinweis zur Steueranweisung");
      await tp.locator(".pc-manual > summary").click();
      ok((await tp.inputValue("#pc-steer")) === PL.PODCAST_STEER_KNOWLEDGE && (await tp.inputValue("#pc-src")).includes(more), "„Ohne Claude“: Steueranweisung mit dem Satz zum Fachwissen, Quelltext mit dem Fachwissen");
      await tp.locator(".podcast").screenshot({ ...SHOT, style: SHOT.style + " .topbar{position:static!important}", path: join(OUT, "fachwissen-podcast-karte.png") });
      await tp.locator(".podcast").getByRole("button", { name: "Abbrechen" }).click();
    }

    /* ---------- nie für Schüler:innen ---------- */
    sctx = await browser.newContext({ ...devices["iPhone 13"] }); sp = await sctx.newPage(); watch(sp, "Schülerin Fachwissen");
    const j = await sp.request.post(BASE + "/api/student/join", { data: { code: S.code } }).catch(() => null);
    ok(!j || !(await j.text()).includes("Wahlrechtsgrundsätze stehen in Artikel 38"), "Schüler-Schnittstelle: kein Fachwissen");
  } finally {
    if (sctx) await sctx.close().catch(() => {});
    if (kctx) await kctx.close().catch(() => {});
    await T("DELETE", "/api/teacher/lessons/" + S.id).catch(() => {});
    await T("DELETE", "/api/teacher/units/" + u.id).catch(() => {});
  }
  ok((await T("GET", "/api/teacher/units/" + u.id)).status === 404, "Test-Kurs PoWi 8H wieder gelöscht");
}
