// yearbackup.mjs – End-to-End-Prüfung von Nachtrag 55: „Bisheriges Schuljahr sichern und löschen“ (Einstellungen) und das Wiederladen von Einheiten und
// Sitzungen der Grundschule. Eigene Testdaten im vorletzten Schuljahr (am 30.11.2026: 2024/25): eine Einheit des Gymnasiums (PoWi 9C) mit zwei Sitzungen
// samt Material – die zweite nach dem 31. Juli (geht mit der Einheit) –, eine Sitzung ohne Einheit und eine Einheit der Grundschule (eigener Kurs „Religion 4c“)
// mit Verlaufsplan, PDF-Verweisen [[pdf:…]] (auch auf die PDF der vorigen Sitzung), Zwischenstopp, Inhalt und Hinweis für die Eltern und Zusammenfassung;
// dazu eine Einheit im folgenden Schuljahr (2025/26), die bleiben muss. Geprüft: Karte direkt über „Unterricks zurücksetzen“, Auswahl des Schuljahres
// (Vorauswahl), Passwort (falsch → Meldung), Sicherung (ZIP mit „Lies mich.txt“, Ordner 1 zum Wiederladen und Ordner 2 zum Teilen, Grundschule), Stand-Schutz
// (geändert → 409, nichts gelöscht), Löschen nur dieses Schuljahres (Server ohne Passwort: 403), alles andere unverändert; danach die Grundschul-Einheit aus
// Ordner 1 in eine neue Einheit geladen (PDF-Verweise auf die neuen Dateien, ohne Zwischenstopp, Zusammenfassung nicht „danach geändert“), eine
// Grundschul-Sitzung per „Sitzung aus Datei laden“ und die Ablehnung der jeweils anderen Schulform. Am Ende wird alles Eigene gelöscht. Frei erfundene Inhalte.
// Dazu: ein unterrichtsfreier Tag in 2024/25 bleibt, eine Änderung im Schuljahr danach (nach der Sicherung) hält das Löschen nicht auf, die ZIP-Pfade
// werden einmal wörtlich verglichen. Bricht der Schritt ab, schließt das finally offene Dialoge, lädt die Seite neu (#/lk), stellt das Fenster wieder her
// und löscht die Zählung der Passwort-Fehlversuche (sonst sperrte der nächste falsche Versuch im Schritt „Zurücksetzen“ das Gerät).
// ctx = {tp (Seite der Lehrkraft, angemeldet), BASE, T_PW, ok, OUT, SHOT, d1 (SQL auf der lokalen Datenbank – für eine Sitzung ohne Einheit und zum
// Aufräumen der Sperren)}
import { join } from "node:path";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PDFDocument, StandardFonts } from "pdf-lib";

const a4 = async (label) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); d.addPage([595.28, 841.89]).drawText(label, { x: 50, y: 760, size: 20, font: f }); return Buffer.from(await d.save()); };
const RELOAD = "1 - Wieder in Unterricks laden", SHARE = "2 - Zum Teilen mit Kolleg-innen";
const nfc = (s) => String(s).normalize("NFC");

export async function yearBackupE2E({ tp, BASE, T_PW, ok, OUT, SHOT, d1 }) {
  const S = await import("../../public/shared.js");
  const UF = await import("../../public/unitfile.js");
  const { readZip } = await import("../../public/zip.js");
  const dir = join(OUT, "nr55"); mkdirSync(dir, { recursive: true });
  const token = await tp.evaluate(() => localStorage.getItem("u.ttoken"));
  const T = (method, path, body) => fetch(BASE + path, { method, headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined })
    .then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
  const post = async (path, buf) => (await (await fetch(BASE + path, { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/pdf" }, body: buf })).json()).file;
  const up = (lessonId, name, area, buf) => post("/api/teacher/lessons/" + lessonId + "/files?area=" + area + "&name=" + encodeURIComponent(name), buf);
  const dmy = (iso) => iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4);
  const tue = (iso) => { let d = iso; while (new Date(d + "T12:00:00Z").getUTCDay() !== 2) d = S.addDays(d, 1); return d; };
  const today = S.berlinToday(), cur = S.schoolYearOf(today), y0 = Number(cur.from.slice(0, 4)) - 2, y1 = y0 + 1;
  const keyOf = (y) => y + "-" + String((y + 1) % 100).padStart(2, "0"), OLD = keyOf(y0), OTHER = keyOf(y1), OLD_TXT = OLD.replace("-", "/"), CUR = keyOf(y0 + 2);
  const made = { lessons: new Set(), units: new Set(), courses: new Set(), freeDays: new Set() };
  const vp0 = tp.viewportSize();
  const unitWith = async (subject, klass, title, rows, params) => {
    const u = (await T("POST", "/api/teacher/units", { subject, klass, title, params })).data.unit;
    made.units.add(u.id);
    await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: title, lernaufgabe: "Lernaufgabe: " + title }, rows: rows.map((r) => ({ stundenfrage: r.q, ablauf: ["Einstieg", "Erarbeitung", "Sicherung"], date: r.date, time: "08:00", minutes: subject === "gs" ? 45 : 90 })) });
    const ls = [...(await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons].sort((a, b) => (a.date < b.date ? -1 : 1));
    ls.forEach((l) => made.lessons.add(l.id));
    return { id: u.id, title, subject, klass, lessons: ls };
  };
  const others = (bk) => JSON.stringify({ units: (bk.units || []).filter((u) => !made.units.has(u.id)), lessons: (bk.lessons || []).filter((l) => !made.lessons.has(l.id)) });
  const yearsOf = (sy) => Object.fromEntries((sy.years || []).map((y) => [y.key, { units: y.units, lessons: y.lessons, later: y.later }]));
  const status = tp.locator("#yearcard .yb-status");
  try {
    /* ---------- Ausgangslage merken (alles außer den eigenen Daten muss danach gleich sein) ---------- */
    const sy0 = (await T("GET", "/api/teacher/schoolyears")).data, bk0 = (await T("GET", "/api/teacher/backup")).data, rs0 = (await T("GET", "/api/teacher/reset")).data;
    const bases0 = JSON.stringify(((await T("GET", "/api/teacher/bases")).data.bases || []).map((b) => b.id).sort()), subj0 = JSON.stringify((await T("GET", "/api/teacher/subjects")).data.subjects);
    const cs0 =JSON.stringify((await T("GET", "/api/teacher/course-settings?subject=ethik&klass=7-K")).data.settings || null);
    const gs0 = JSON.stringify(((await T("GET", "/api/teacher/gs/courses")).data.courses || []).map((k) => ({ id: k.id, label: k.label, settings: k.settings, counts: k.counts })));
    ok(!yearsOf(sy0)[OLD] && !yearsOf(sy0)[OTHER], "vorher: in " + OLD_TXT + " und " + OTHER.replace("-", "/") + " gibt es noch keine Einheiten und Sitzungen (nur die eigenen Testdaten kommen dorthin)");

    /* ---------- Testdaten ---------- */
    // Gymnasium 2024/25: zwei Sitzungen, die zweite nach dem 31. Juli (gehört mit ihrer Einheit zum Schuljahr ihrer ersten Sitzung)
    const g1d = tue(y1 + "-06-30"), g2d = tue(y1 + "-08-11");
    const U1 = await unitWith("powi", "9C", "Wahlrecht im Wandel", [{ q: "Wer durfte früher wählen?", date: g1d }, { q: "Wählen ab 16?", date: g2d }],
      { start: g1d, end: g2d, weekdays: [{ day: 2, minutes: 90, time: "08:00" }] });
    const [L1a, L1b] = U1.lessons;
    await T("PUT", "/api/teacher/lessons/" + L1a.id + "/portal", { text: "**1) Einstieg**\n- Wahlplakat von 1919\n\n**2) Quellenarbeit**\n- ~~M1 Wahlrecht 1919~~ in Partnerarbeit", force: true });
    await T("PATCH", "/api/teacher/lessons/" + L1a.id, { homework: "- Lies M2.", teacherSummary: "Die Stunde beginnt mit einem Wahlplakat von 1919; danach Quellenarbeit mit M1." });
    const m1 = await up(L1a.id, "M1 Wahlrecht 1919.pdf", "student", await a4("M1 Wahlrecht 1919"));
    await T("POST", "/api/teacher/lessons/" + L1a.id + "/links", { area: "student", title: "Wahlrecht (bpb)", url: "https://www.bpb.de/" });
    await T("PUT", "/api/teacher/lessons/" + L1b.id + "/portal", { text: "**1) Pro und Contra**\n- Positionslinie zum Wahlalter", force: true });
    // Sitzung ohne Einheit (2024/25): aus einer eigenen Einheit gelöst, die Einheit danach gelöscht
    const looseD = tue(y1 + "-05-05");
    const U2 = await unitWith("powi", "9C", "Wahlplakate", [{ q: "Wahlplakate analysieren", date: looseD }], { start: looseD, end: looseD, weekdays: [{ day: 2, minutes: 90, time: "08:00" }] });
    const L2 = U2.lessons[0];
    await T("PUT", "/api/teacher/lessons/" + L2.id + "/portal", { text: "**1) Analyse**\n- Plakate in Gruppen", force: true });
    await up(L2.id, "Lösung Wahlplakate.pdf", "teacher", await a4("Loesung Wahlplakate"));
    d1("UPDATE lessons SET unit_id=NULL, unit_row=NULL WHERE id='" + String(L2.id).replace(/[^a-f0-9]/g, "") + "'");
    const u2del = (await T("DELETE", "/api/teacher/units/" + U2.id)).status;
    if (u2del === 200) made.units.delete(U2.id);
    ok(u2del === 200 && !(await T("GET", "/api/teacher/lessons/" + L2.id)).data.lesson.unitId, "Testdaten: eine Sitzung ohne Einheit (" + dmy(looseD) + ")");
    // Grundschule 2024/25: eigener Kurs, Verlaufsplan mit PDF-Verweisen (auch auf die PDF der vorigen Sitzung), Zwischenstopp, Eltern, Zusammenfassung
    const course = (await T("POST", "/api/teacher/gs/courses", { grade: 4, classes: ["c"], religion: true, schoolYear: y0 + "/" + String(y1 % 100).padStart(2, "0"), weekdays: [{ day: 2, minutes: 45, time: "08:00" }] })).data.course;
    made.courses.add(course.id);
    const gsd1 = tue(y1 + "-03-03"), gsd2 = S.addDays(gsd1, 7);
    const U3 = await unitWith("gs", course.id, "Noah und der Regenbogen", [{ q: "Noah baut die Arche", date: gsd1 }, { q: "Der Regenbogen als Zeichen", date: gsd2 }],
      { start: gsd1, end: gsd2, weekdays: [{ day: 2, minutes: 45, time: "08:00" }] });
    const [G1, G2] = U3.lessons;
    const vt = await up(G1.id, "Vorlesetext Noah.pdf", "teacher", await a4("Vorlesetext Noah"));
    const ab = await up(G1.id, "Arbeitsblatt Regenbogen.pdf", "student", await a4("Arbeitsblatt Regenbogen"));
    const PLAN1 = "**1) Sitzkreis (10 Min.)**\n- __Lehrkraft liest " + S.pdfRef(vt.id) + " vor.__\n" + S.STOP_LINE + "\n**2) Malen (20 Min.)**\n- " + S.pdfRef(ab.id);
    const PLAN2 = "**1) Wiederholung (10 Min.)**\n- Bild aus " + S.pdfRef(ab.id) + " zeigen\n**2) Lied (10 Min.)**\n- Regenbogenlied singen";
    const PS1 = "Wir haben gehört, wie Noah die Arche gebaut hat.", PN1 = "Bitte geben Sie Buntstifte mit.", HW1 = "Male zu Hause ein Tier für die Arche.";
    const GSUM1 = "Im Sitzkreis liest die Lehrkraft den Vorlesetext über Noah vor.\n\nDanach malen die Kinder das Arbeitsblatt zum Regenbogen aus.";
    const GSUM2 = "Die Kinder zeigen ihre Bilder vom Regenbogen und singen gemeinsam das Regenbogenlied.";
    await T("PUT", "/api/teacher/lessons/" + G1.id + "/portal", { text: PLAN1, force: true });
    await T("PATCH", "/api/teacher/lessons/" + G1.id, { homework: HW1, parentSummary: PS1, parentNote: PN1, teacherSummary: GSUM1 });
    await T("PUT", "/api/teacher/lessons/" + G2.id + "/portal", { text: PLAN2, force: true });
    await T("PATCH", "/api/teacher/lessons/" + G2.id, { teacherSummary: GSUM2, parentSummary: "Wir haben das Regenbogenlied gesungen." });
    // Schuljahr danach (2025/26): muss bleiben
    const od = tue(y1 + "-09-15");
    const U4 = await unitWith("powi", "9C", "Europa im Alltag", [{ q: "Wo begegnet uns Europa?", date: od }], { start: od, end: od, weekdays: [{ day: 2, minutes: 90, time: "08:00" }] });
    const L4 = U4.lessons[0];
    await T("PUT", "/api/teacher/lessons/" + L4.id + "/portal", { text: "**1) Einstieg**\n- Euro-Münzen", force: true });
    // ein unterrichtsfreier Tag mitten in 2024/25 (Mittwoch und Donnerstag – an keinem Termin der Testdaten, alle dienstags): er muss das Löschen überstehen
    const fdFrom = S.addDays(tue(y1 + "-01-14"), 1), fdNew = await T("POST", "/api/teacher/free-days", { from: fdFrom, to: S.addDays(fdFrom, 1), label: "Pädagogischer Tag (Prüfung Schuljahr)", scope: "both" });
    const fdId = fdNew.data && fdNew.data.freeDay ? fdNew.data.freeDay.id : null;
    if (fdId) made.freeDays.add(fdId);
    const free1 = JSON.stringify((await T("GET", "/api/teacher/free-days")).data.freeDays);
    ok(fdNew.status === 200 && !!fdId && JSON.parse(free1).some((f) => f.id === fdId && f.from === fdFrom), "Testdaten: ein unterrichtsfreier Tag im Schuljahr " + OLD_TXT + " (" + dmy(fdFrom) + ")");
    const g1 = (await T("GET", "/api/teacher/lessons/" + G1.id)).data.lesson;
    ok(S.hasStop(g1.portal) && !S.summaryOutdated(g1.teacherSummary, g1.teacherSummaryPlan, g1.portal) && g1.parentSummary === PS1,
      "Testdaten Grundschule: Verlaufsplan mit Zwischenstopp und PDF-Verweisen, Inhalt für die Eltern, Zusammenfassung (passt zur Planung)");
    const sy1 = (await T("GET", "/api/teacher/schoolyears")).data, ys1 = yearsOf(sy1);
    ok(ys1[OLD] && ys1[OLD].units === 2 && ys1[OLD].lessons === 5 && ys1[OLD].later === 1 && ys1[OTHER] && ys1[OTHER].units === 1 && ys1[OTHER].lessons === 1,
      "Server: " + OLD_TXT + " mit 2 Einheiten und 5 Sitzungen (1 davon nach dem 31.07.), " + OTHER.replace("-", "/") + " mit 1 Einheit und 1 Sitzung – " + JSON.stringify({ [OLD]: ys1[OLD], [OTHER]: ys1[OTHER] }));
    ok((await T("GET", "/api/teacher/schoolyears/2025-27/index")).status === 404 && (await T("GET", "/api/teacher/schoolyears/" + OLD + "/index")).data.units.length === 2,
      "Server: ein ungültiges Schuljahr gibt 404, die Übersicht des Schuljahres nennt genau seine Einheiten");

    /* ---------- Einstellungen: Karte und Auswahl ---------- */
    await tp.setViewportSize({ width: 1366, height: 900 });
    await tp.goto(BASE + "/#/lk/einstellungen"); await tp.locator("#yearcard").waitFor({ timeout: 15000 });
    const card = await tp.locator("#yearcard").textContent();
    ok(await tp.evaluate(() => { const y = document.getElementById("yearcard"); return !!y && !!y.nextElementSibling && y.nextElementSibling.id === "resetcard"; })
      && (await tp.locator("#yearcard h2").textContent()) === "Bisheriges Schuljahr sichern und löschen"
      && ["„" + RELOAD + "“", "„" + SHARE + "“", "auch in der Grundschule", "Ein Schuljahr reicht vom 1. August bis zum 31. Juli.", "Es bleiben: Ihr Zugang, die Kurse mit ihren Stundenplänen"].every((t) => card.includes(t)),
      "Einstellungen: Karte „Bisheriges Schuljahr sichern und löschen“ direkt über „Unterricks zurücksetzen“ – mit beiden Ordnern, Zuordnung, was gelöscht wird und was bleibt");
    await tp.locator("#yearcard").scrollIntoViewIfNeeded();
    await tp.screenshot({ ...SHOT, path: join(OUT, "schuljahr-karte.png"), clip: await tp.locator("#yearcard").boundingBox().then((b) => ({ x: 0, y: Math.max(0, b.y - 10), width: 1366, height: Math.min(900, b.height + 20) })) }).catch(() => {});
    const chooseYear = async (shot) => {
      await tp.locator("#yb-start").click();
      const ym = tp.locator(".modal", { hasText: "Welches Schuljahr möchten Sie sichern und danach löschen?" }); await ym.waitFor({ timeout: 20000 });
      const pre = await ym.locator('input[name="yb-year"]:checked').getAttribute("value").catch(() => null);
      const focus = await tp.evaluate(() => document.activeElement && document.activeElement.id);
      const lab = async (k) => ((await ym.locator('label[for="yb-y-' + k + '"]').textContent().catch(() => "")) || "").trim();
      if (shot) await tp.screenshot({ ...SHOT, path: join(OUT, "schuljahr-auswahl.png") }).catch(() => {});
      return { ym, pre, focus, oldLabel: await lab(OLD), otherLabel: await lab(OTHER) };
    };
    let c = await chooseYear(true);
    const curHas = !!ys1[CUR];
    ok(c.pre === sy1.suggested && (!curHas || c.pre === CUR) && c.focus === "yb-y-" + c.pre,
      "Auswahl: vorausgewählt ist das zuletzt begonnene Schuljahr mit Einträgen (" + c.pre + "), der Fokus steht darauf");
    ok(c.oldLabel === OLD_TXT + " – 2 Einheiten, 5 Sitzungen" && c.otherLabel === OTHER.replace("-", "/") + " – 1 Einheit, 1 Sitzung",
      "Auswahl nennt die Zahlen: „" + c.oldLabel + "“, „" + c.otherLabel + "“");
    await tp.locator("#yb-y-" + OLD).check();
    await c.ym.getByRole("button", { name: "Weiter" }).click();
    let pm = tp.locator(".modal", { hasText: "Schuljahr " + OLD_TXT + ": Passwort bestätigen" }); await pm.waitFor({ timeout: 20000 });
    ok((await pm.textContent()).includes("Gesichert und danach gelöscht werden 2 Unterrichtseinheiten und 5 Sitzungen des Schuljahres " + OLD_TXT + "."), "Passwort-Dialog nennt, was gesichert und gelöscht wird");
    await pm.locator("#yb-pw").fill("ganz-falsch"); await pm.getByRole("button", { name: "Weiter" }).click();
    await pm.locator(".err", { hasText: "Das Passwort ist falsch. Noch 1 Versuch" }).waitFor({ timeout: 60000 });
    ok(await tp.locator(".modal", { hasText: "wird erstellt" }).count() === 0, "falsches Passwort: Meldung im Dialog („Das Passwort ist falsch. Noch 1 Versuch …“), keine Sicherung");
    await pm.locator("#yb-pw").fill(T_PW);
    let dlP = tp.waitForEvent("download", { timeout: 300000 }); dlP.catch(() => {});   // bricht der Klick ab, bleibt keine unbehandelte Ablehnung zurück
    await pm.getByRole("button", { name: "Weiter" }).click();
    const dl1 = await dlP, zipName = "Unterricks - Schuljahr " + OLD + " - Sicherung - " + today + ".zip";
    ok(dl1.suggestedFilename() === zipName, "Sicherung heruntergeladen: „" + dl1.suggestedFilename() + "“");
    let cm = tp.locator(".modal", { hasText: "Sicherung heruntergeladen – Schuljahr " + OLD_TXT + " jetzt löschen?" }); await cm.waitFor({ timeout: 60000 });
    // Stand-Schutz: nach der Sicherung ändert sich eine Sitzung des Schuljahres (z. B. über Claude) – dann wird nichts gelöscht
    await T("PATCH", "/api/teacher/lessons/" + L1b.id, { homework: "- Notiere ein Argument (nach der Sicherung geändert)." });
    await cm.getByRole("button", { name: "Jetzt endgültig löschen" }).click();
    await tp.locator(".toast", { hasText: "Bitte zuerst das Kästchen bestätigen." }).waitFor({ timeout: 10000 });
    ok(await cm.isVisible() && (await T("GET", "/api/teacher/units/" + U1.id)).status === 200, "ohne bestätigtes Kästchen wird nichts gelöscht");
    await cm.locator("#yb-ok").check(); await cm.getByRole("button", { name: "Jetzt endgültig löschen" }).click();
    await tp.waitForFunction(() => { const s = document.querySelector("#yearcard .yb-status"); return !!s && s.dataset.state === "err" && s.textContent.includes("neu erstellen"); }, null, { timeout: 60000 })
      .catch(() => {});
    ok((await status.getAttribute("data-state")) === "err" && (await status.textContent()) === "Seit der Sicherung hat sich an den Einheiten oder Sitzungen des Schuljahres " + OLD_TXT +
      " etwas geändert (z. B. über Claude oder ein anderes Gerät). Es wurde nichts gelöscht – bitte die Sicherung neu erstellen." && (await T("GET", "/api/teacher/lessons/" + L1a.id)).status === 200,
      "nach der Sicherung geändert: nichts gelöscht, Meldung „… bitte die Sicherung neu erstellen“ (" + (await status.textContent()) + ")");

    /* ---------- zweiter Durchgang: Sicherung neu erstellen und löschen ---------- */
    c = await chooseYear(false);
    await tp.locator("#yb-y-" + OLD).check(); await c.ym.getByRole("button", { name: "Weiter" }).click();
    pm = tp.locator(".modal", { hasText: "Schuljahr " + OLD_TXT + ": Passwort bestätigen" }); await pm.waitFor({ timeout: 20000 });
    await pm.locator("#yb-pw").fill(T_PW);
    dlP = tp.waitForEvent("download", { timeout: 300000 }); dlP.catch(() => {});
    await pm.getByRole("button", { name: "Weiter" }).click();
    const dl2 = await dlP, zipPath = join(dir, dl2.suggestedFilename()); await dl2.saveAs(zipPath);
    cm = tp.locator(".modal", { hasText: "Sicherung heruntergeladen – Schuljahr " + OLD_TXT + " jetzt löschen?" }); await cm.waitFor({ timeout: 60000 });
    const cmText = await cm.textContent();
    ok(cmText.includes(zipName) && await cm.getByRole("button", { name: "Sicherung erneut herunterladen" }).count() === 1
      && cmText.includes("Darunter ist 1 Sitzung nach dem 31.07." + y1 + ": Sie gehört zu einer Einheit dieses Schuljahres und wird mit ihr gesichert und gelöscht.")
      && cmText.includes("Endgültig gelöscht werden 2 Unterrichtseinheiten und 5 Sitzungen des Schuljahres " + OLD_TXT + ". Das lässt sich nicht rückgängig machen.") && !cmText.includes("läuft noch")
      && cmText.includes("Hinweise zu den Ordnern zum Teilen (z. B. fehlende Absätze oder noch nicht geplante Stunden) stehen in „Lies mich.txt“ in der Sicherung."),
      "vor dem Löschen: Name der Sicherung, erneut herunterladen, Hinweis auf die Sitzung nach dem 31.07., die Zahlen, Verweis auf die Hinweise zum Teilen in „Lies mich.txt“");
    await tp.screenshot({ ...SHOT, path: join(OUT, "schuljahr-loeschen.png") }).catch(() => {});

    /* ---------- Inhalt der Sicherung ---------- */
    const zip = await readZip(new Uint8Array(readFileSync(zipPath))), byName = new Map(zip.map((e) => [nfc(e.name), e.data])), names = [...byName.keys()].sort();
    const GS_SHORT = course.short, gsU = { subject: "gs", klass: course.id, title: U3.title };
    const P = { gymReload: RELOAD + "/Politik und Wirtschaft/" + UF.unitFolderName(U1) + ".zip", loose: RELOAD + "/Politik und Wirtschaft/" + UF.looseFolderName("9C") + "/Unterrickssitzung - " + looseD + " - Wahlplakate analysieren.zip",
      gsReload: RELOAD + "/Grundschule/" + UF.unitFolderName(gsU, GS_SHORT) + ".zip", gymShare: SHARE + "/Politik und Wirtschaft/" + UF.unitBaseName(U1, 40) + " - zum Teilen.zip",
      gsShare: SHARE + "/Grundschule/" + UF.unitBaseName(gsU, 40, GS_SHORT) + " - zum Teilen.zip" };
    const want = ["Lies mich.txt", ...Object.values(P)].map(nfc).sort();
    if (JSON.stringify(names) !== JSON.stringify(want)) console.log("    Inhalt:", JSON.stringify(names), "erwartet:", JSON.stringify(want));
    ok(JSON.stringify(names) === JSON.stringify(want), "ZIP-Datei: „Lies mich.txt“, Ordner 1 (je Einheit die Einheitsdatei, Sitzung ohne Einheit im Ordner „9C - Sitzungen ohne Einheit“) und Ordner 2 (zum Teilen), " +
      "Grundschule im Ordner „Grundschule“ – nur dieses Schuljahr (" + names.length + " Einträge)");
    // dieselben Pfade einmal wörtlich (nicht mit den Funktionen gebildet, die die Sicherung selbst benutzt)
    const LIT = ["Lies mich.txt",
      "1 - Wieder in Unterricks laden/Politik und Wirtschaft/9C - Wahlrecht im Wandel.zip",
      "1 - Wieder in Unterricks laden/Politik und Wirtschaft/9C - Sitzungen ohne Einheit/Unterrickssitzung - " + looseD + " - Wahlplakate analysieren.zip",
      "1 - Wieder in Unterricks laden/Grundschule/Religion 4c - Noah und der Regenbogen.zip",
      "2 - Zum Teilen mit Kolleg-innen/Politik und Wirtschaft/Unterrichtseinheit - PoWi - Jg. 9 - Wahlrecht im Wandel - zum Teilen.zip",
      "2 - Zum Teilen mit Kolleg-innen/Grundschule/Unterrichtseinheit - Grundschule - Religion 4c - Noah und der Regenbogen - zum Teilen.zip"].map(nfc).sort();
    ok(JSON.stringify(names) === JSON.stringify(LIT), "ZIP-Pfade wörtlich, z. B. „1 - Wieder in Unterricks laden/Grundschule/Religion 4c - Noah und der Regenbogen.zip“" +
      (JSON.stringify(names) === JSON.stringify(LIT) ? "" : " – gefunden: " + names.join(" | ")));
    const lies = new TextDecoder().decode(byName.get("Lies mich.txt"));
    ok(lies.startsWith("Sicherung des Schuljahres " + OLD_TXT + " aus Unterricks vom " + dmy(today) + ".\r\n") && lies.includes("Inhalt: 2 Unterrichtseinheiten und 5 Sitzungen (davon 1 Sitzung ohne Einheit).")
      && lies.includes("„" + RELOAD + "“") && lies.includes("„" + SHARE + "“") && lies.includes("Grundschule:") && lies.includes("„" + nfc(P.gsReload) + "“") && lies.includes("Wieder laden"),
      "„Lies mich.txt“: Schuljahr, Zahlen, Aufbau beider Ordner, Wieder laden, Grundschule mit Beispielordner");
    // die Testeinheiten haben keine Absätze für Kolleg:innen: das steht je Einheit in den Hinweisen zu den Ordnern zum Teilen
    ok(lies.includes("\r\nHinweise zu den Ordnern zum Teilen (vor dem Weitergeben prüfen):\r\n")
      && lies.includes("\r\n- Politik und Wirtschaft · 9C - Wahlrecht im Wandel: Zu Sitzung 1, 2 fehlt der Absatz unter dem Leupold-Schema (was passiert, zentrale Kompetenz, Ziel)")
      && lies.includes("\r\n- Grundschule · Religion 4c - Noah und der Regenbogen: Zu Sitzung 1, 2 fehlt der Absatz unter dem Leupold-Schema"),
      "„Lies mich.txt“: Hinweise zu den Ordnern zum Teilen – je Einheit „Zu Sitzung 1, 2 fehlt der Absatz unter dem Leupold-Schema …“");
    // fehlt eine Datei, werden die Prüfungen rot, statt mit readZip(undefined) abzubrechen
    const inner = async (p) => { const d = byName.get(nfc(p)); if (!d) return new Map(); const z = await readZip(d); return new Map(z.map((e) => [nfc(e.name), e.data])); };
    const sess = async (data) => { if (!data) return {}; const z = await readZip(data), j = z.find((x) => x.name === "sitzung.json"); return j ? JSON.parse(new TextDecoder().decode(j.data)) : {}; };
    const gz = await inner(P.gymReload), gzn = [...gz.keys()].sort();
    const gWant = [UF.unitJsonName(U1), UF.sessionFolderName(1, { date: g1d, title: L1a.title }) + "/Unterrickssitzung.zip", UF.sessionFolderName(2, { date: g2d, title: L1b.title }) + "/Unterrickssitzung.zip"].map(nfc).sort();
    const gj = JSON.parse(new TextDecoder().decode(gz.get(nfc(UF.unitJsonName(U1))) || new Uint8Array())), gs1 = gz.get(gWant.find((n) => n.startsWith("01 - "))) ? await sess(gz.get(gWant.find((n) => n.startsWith("01 - ")))) : null;
    ok(JSON.stringify(gzn) === JSON.stringify(gWant) && gj.kind === "unterricks-einheit" && gj.unit.rows.length === 2 && gs1 && gs1.lesson.homework === "- Lies M2."
      && gs1.files.some((f) => f.name === "M1 Wahlrecht 1919.pdf" && f.path) && gs1.files.some((f) => f.kind === "link"),
      "Ordner 1, Gymnasium: dieselbe Datei wie „Einheit als Datei“ – Einheitsdatei und je Sitzung ein Ordner (auch die nach dem 31.07.), Sitzungsdatei mit Material und Link – " + gzn.join(" | "));
    const ls = await sess(byName.get(nfc(P.loose)));
    ok(ls.kind === "unterricks-sitzung" && ls.source.klass === "9C" && ls.files.some((f) => f.name === "Lösung Wahlplakate.pdf" && f.area === "teacher"), "Ordner 1: die Sitzung ohne Einheit als Sitzungsdatei („Sitzung aus Datei laden“)");
    const sz = await inner(P.gsReload), szn = [...sz.keys()];
    const gsJ = JSON.parse(new TextDecoder().decode(sz.get(nfc(UF.unitJsonName(gsU, GS_SHORT))) || new Uint8Array()));
    const g1Path = szn.find((n) => /^01 - [^/]+\/Unterrickssitzung\.zip$/.test(n)), g2Path = szn.find((n) => /^02 - [^/]+\/Unterrickssitzung\.zip$/.test(n));
    const gss1 = g1Path ? await sess(sz.get(g1Path)) : null, gss2 = g2Path ? await sess(sz.get(g2Path)) : null;
    ok(gsJ.kind === "unterricks-einheit" && gsJ.source && gsJ.source.course === GS_SHORT && gss1 && gss1.lesson.portal.includes(S.pdfRef(vt.id)) && gss1.lesson.parentSummary === PS1
      && gss1.files.some((f) => f.ref === vt.id && f.name === "Vorlesetext Noah.pdf") && gss2 && gss2.lesson.portal.includes(S.pdfRef(ab.id)) && gss2.gs && gss2.gs.refNames[ab.id] === "Arbeitsblatt Regenbogen.pdf",
      "Ordner 1, Grundschule: Einheitsdatei mit Kurs, Sitzungsdateien mit Verlaufsplan, Inhalt für die Eltern, Dateien mit ihrer bisherigen Kennung und den Namen verwiesener PDFs");
    // die Namen in den Einheitsdateien einmal wörtlich (Datum TT.MM.JJJJ, Stundenfrage ohne „?“)
    const gzLit = ["01 - " + dmy(g1d) + " - Wer durfte früher wählen/Unterrickssitzung.zip", "02 - " + dmy(g2d) + " - Wählen ab 16/Unterrickssitzung.zip", "Unterrichtseinheit - PoWi - Jg. 9 - Wahlrecht im Wandel.json"].map(nfc).sort();
    const szLit = ["01 - " + dmy(gsd1) + " - Noah baut die Arche/Unterrickssitzung.zip", "02 - " + dmy(gsd2) + " - Der Regenbogen als Zeichen/Unterrickssitzung.zip",
      "Unterrichtseinheit - Grundschule - Religion 4c - Noah und der Regenbogen.json"].map(nfc).sort();
    ok(JSON.stringify(gzn) === JSON.stringify(gzLit) && JSON.stringify([...szn].sort()) === JSON.stringify(szLit),
      "Einheitsdateien wörtlich: „" + gzLit[0] + "“, „" + szLit[2] + "“ …" + (JSON.stringify(gzn) === JSON.stringify(gzLit) && JSON.stringify([...szn].sort()) === JSON.stringify(szLit) ? "" : " – gefunden: " + gzn.join(" | ") + " || " + [...szn].sort().join(" | ")));
    const shareG = [...(await inner(P.gymShare)).keys()], shareGs = [...(await inner(P.gsShare)).keys()];
    ok(shareG.includes(nfc("Leupold-Schema - " + U1.title + ".pdf")) && shareG.includes(nfc("Sitzung 1/M1 Wahlrecht 1919.pdf")) && shareGs.includes(nfc("Leupold-Schema - " + U3.title + ".pdf"))
      && shareGs.includes(nfc("Sitzung 1/Vorlesetext Noah.pdf")), "Ordner 2: je Einheit die Datei von „Unterrichtseinheit mit KollegInnen teilen“ (Leupold-Schema, Material je Sitzung) – " + shareG.join(" | ") + " || " + shareGs.join(" | "));

    /* ---------- Löschen ---------- */
    const m1Link = (await T("POST", "/api/teacher/files/" + m1.id + "/link", {})).data.url;
    const m1Pre = await fetch(new URL(m1Link, BASE).href), m1Body = Buffer.from(await m1Pre.arrayBuffer());
    ok(m1Pre.status === 200 && m1Body.subarray(0, 5).toString("latin1") === "%PDF-", "vor dem Löschen: der Link auf M1 liefert die PDF (" + m1Pre.status + ")");
    // der Stand der Sicherung gilt nur für das gewählte Schuljahr: eine Änderung im Schuljahr danach (2025/26) hält das Löschen nicht auf
    const HW4 = "- Bringe eine Euro-Münze mit (nach der Sicherung im Schuljahr danach geändert).";
    const p4 = (await T("PATCH", "/api/teacher/lessons/" + L4.id, { homework: HW4 })).status;
    await cm.locator("#yb-ok").check();
    // der Server verlangt das Passwort selbst – direkt vor dem Löschklick: dessen richtiges Passwort löscht die Zählung des Fehlversuchs gleich wieder
    ok((await T("POST", "/api/teacher/schoolyears/" + OLD + "/delete", { authKey: "x".repeat(43), mark: "y" })).status === 403 && (await T("GET", "/api/teacher/units/" + U1.id)).status === 200,
      "Server: ohne richtiges Passwort kein Löschen (403)");
    await cm.getByRole("button", { name: "Jetzt endgültig löschen" }).click();
    const doneMsg = "Das Schuljahr " + OLD_TXT + " ist gelöscht: 2 Einheiten und 5 Sitzungen.";
    await tp.waitForFunction((m) => { const s = document.querySelector("#yearcard .yb-status"); return !!s && s.dataset.state === "ok" && s.textContent === m; }, doneMsg, { timeout: 180000 }).catch(() => {});
    ok((await status.textContent()) === doneMsg && (await status.getAttribute("data-state")) === "ok", "gelöscht, Dateien aufgeräumt: „" + (await status.textContent()) + "“");
    await tp.waitForFunction(() => document.activeElement && document.activeElement.id === "yb-start", null, { timeout: 5000 })
      .then(() => ok(true, "der Fokus steht danach wieder auf dem Knopf"), () => ok(false, "der Fokus steht danach wieder auf dem Knopf"));
    await tp.locator("#yearcard").scrollIntoViewIfNeeded();
    await tp.screenshot({ ...SHOT, path: join(OUT, "schuljahr-geloescht.png"), clip: await tp.locator("#yearcard").boundingBox().then((b) => ({ x: 0, y: Math.max(0, b.y - 10), width: 1366, height: Math.min(900, b.height + 20) })) }).catch(() => {});
    const gone = [];
    for (const id of [U1.id, U3.id]) gone.push((await T("GET", "/api/teacher/units/" + id)).status);
    for (const l of [L1a, L1b, L2, G1, G2]) gone.push((await T("GET", "/api/teacher/lessons/" + l.id)).status);
    ok(gone.every((s) => s === 404), "Einheiten und Sitzungen des Schuljahres " + OLD_TXT + " sind gelöscht (" + gone.join(", ") + ")");
    [U1.id, U3.id].forEach((id) => made.units.delete(id)); [L1a, L1b, L2, G1, G2].forEach((l) => made.lessons.delete(l.id));
    const slide = await fetch(new URL(m1Link, BASE).href);
    ok(slide.status === 404 || slide.status === 410, "auch die Dateien sind gelöscht (Link auf M1: " + slide.status + ")");
    const rs1 = (await T("GET", "/api/teacher/reset")).data, sy2 = (await T("GET", "/api/teacher/schoolyears")).data, ys2 = yearsOf(sy2), ys0 = yearsOf(sy0);
    const l4 = (await T("GET", "/api/teacher/lessons/" + L4.id)).data;
    ok((await T("GET", "/api/teacher/units/" + U4.id)).data.unit.title === "Europa im Alltag" && l4 && l4.lesson && !ys2[OLD] && ys2[OTHER] && ys2[OTHER].lessons === 1
      && Object.keys(ys0).every((k) => JSON.stringify(ys0[k]) === JSON.stringify(ys2[k])), "das Schuljahr " + OTHER.replace("-", "/") + " und alle übrigen Schuljahre sind unverändert");
    ok(p4 === 200 && l4 && l4.lesson && l4.lesson.homework === HW4 && (await status.textContent()) === doneMsg,
      "eine Änderung im Schuljahr " + OTHER.replace("-", "/") + " nach der Sicherung hält das Löschen von " + OLD_TXT + " nicht auf (der Stand gilt nur für das gewählte Schuljahr) – die Änderung bleibt");
    // Dateien: genau die eigenen (4 PDFs und der Link) sind weg, keine fremde mitgelöscht – ihre Zahl ist wie vor den Testdaten
    ok(others((await T("GET", "/api/teacher/backup")).data) === others(bk0) && rs1.units === rs0.units + 1 && rs1.lessons === rs0.lessons + 1 && rs1.files === rs0.files && rs1.pending === 0,
      "alle anderen Einheiten, Sitzungen und Dateien unverändert, keine offenen Aufräumrunden (" + JSON.stringify({ vorher: rs0, nachher: rs1 }) + ")");
    const gsNow = ((await T("GET", "/api/teacher/gs/courses")).data.courses || []);
    const kNow = gsNow.find((k) => k.id === course.id);
    ok(JSON.stringify(gsNow.filter((k) => k.id !== course.id).map((k) => ({ id: k.id, label: k.label, settings: k.settings, counts: k.counts }))) === gs0 && kNow && kNow.counts.units === 0 && kNow.counts.lessons === 0
      && kNow.settings && kNow.settings.weekdays.length === 1, "Grundschulkurse bleiben (auch der Kurs des Schuljahres mit seinem Stundenplan – nur ohne Einheiten und Sitzungen)");
    ok(JSON.stringify(((await T("GET", "/api/teacher/bases")).data.bases || []).map((b) => b.id).sort()) === bases0 && JSON.stringify((await T("GET", "/api/teacher/subjects")).data.subjects) === subj0
      && JSON.stringify((await T("GET", "/api/teacher/course-settings?subject=ethik&klass=7-K")).data.settings || null) === cs0,
      "es bleiben: Planungsgrundlagen, Fach-Einstellungen mit Kursen, Kurseinstellungen");
    const freeNow = JSON.stringify((await T("GET", "/api/teacher/free-days")).data.freeDays);
    ok(freeNow === free1 && JSON.parse(freeNow).some((f) => f.id === fdId), "es bleiben die unterrichtsfreien Tage – auch der im gelöschten Schuljahr " + OLD_TXT + " (" + dmy(fdFrom) + ")");

    /* ---------- Grundschul-Einheit aus Ordner 1 in eine neue Einheit laden ---------- */
    const write = (name, data) => { const p = join(dir, name); writeFileSync(p, data); return p; };
    const fGs = write(UF.unitFolderName(gsU, GS_SHORT) + ".zip", byName.get(nfc(P.gsReload))), fGym = write(UF.unitFolderName(U1) + ".zip", byName.get(nfc(P.gymReload)));
    const fLoose = write("Unterrickssitzung - Wahlplakate analysieren.zip", byName.get(nfc(P.loose))), fG1 = write("Unterrickssitzung - Noah baut die Arche.zip", sz.get(g1Path));
    const nd = tue(S.addDays(today, 140)), U5 = (await T("POST", "/api/teacher/units", { subject: "gs", klass: course.id, title: "Neue Einheit", params: { start: nd, end: S.addDays(nd, 20), weekdays: [{ day: 2, minutes: 45, time: "08:00" }] } })).data.unit;
    made.units.add(U5.id);
    await tp.goto(BASE + "/#/lk/u/" + U5.id); await tp.locator("#unitio").waitFor({ timeout: 15000 });
    ok(await tp.getByRole("button", { name: "Gesicherte Einheit laden" }).count() === 1 && await tp.locator("#unitio").getByRole("button", { name: "Einheit aus Datei laden" }).isEnabled(),
      "Grundschul-Einheit ohne Sitzungen: „Einheit als Datei“ mit „Einheit aus Datei laden“ und „Gesicherte Einheit laden“");
    await tp.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
    await tp.locator("#unitio input[type=file]").setInputFiles(fGym);
    const gymInGs = UF.schoolMismatchText(false, "Einheit");
    await tp.locator(".toast", { hasText: gymInGs }).waitFor({ timeout: 20000 }).then(() => {}, () => {});
    ok(await tp.locator(".toast", { hasText: gymInGs }).count() === 1 && await tp.locator(".modal", { hasText: "Einheit aus Datei laden?" }).count() === 0,
      "eine Einheit des Gymnasiums lässt sich nicht in die Grundschule laden: „" + gymInGs + "“");
    await tp.locator("#unitio input[type=file]").setInputFiles(fGs);
    const um = tp.locator(".modal", { hasText: "Einheit aus Datei laden?" }); await um.waitFor({ timeout: 20000 });
    const umText = await um.textContent();
    ok(umText.includes("Einheit „" + U3.title + "“ (" + GS_SHORT + ") mit 2 Stunden") && umText.includes("2 gesicherte Sitzungen: Ihren Inhalt (Verlaufsplan, Inhalt und Hinweis für die Eltern, Hausaufgabe, Zusammenfassung, PDFs, Bildkarten samt Erzähltexten, Druckliste)")
      && umText.includes("Der Zwischenstopp einer gehaltenen Stunde kommt nicht mit"), "Übersicht vor dem Laden: Einheit des Kurses, 2 gesicherte Sitzungen mit Verlaufsplan, Eltern, PDFs …, ohne Zwischenstopp");
    await um.getByRole("button", { name: "Übernehmen" }).click();
    await tp.locator(".unit-table .badge", { hasText: "Inhalt aus Datei" }).first().waitFor({ timeout: 20000 });
    const lu = (await T("GET", "/api/teacher/units/" + U5.id)).data.unit;
    ok(lu.title === U3.title && lu.plan.lernaufgabe === "Lernaufgabe: " + U3.title && lu.rows.length === 2 && lu.rows.every((r) => r.date && r.date >= nd) && await tp.locator(".unit-table .badge", { hasText: "Inhalt aus Datei" }).count() === 2,
      "Titel, Leupold-Schema und Ablauf aus der Datei, Termine neu verteilt, beide Stunden „Inhalt aus Datei“");
    await tp.getByRole("button", { name: "Einheit festlegen und Sitzungen anlegen" }).click();
    const fm = tp.locator(".modal", { hasText: "Sitzungen gefüllt" }); await fm.waitFor({ timeout: 300000 });
    const fmText = await fm.textContent();
    ok(fmText.includes("2 von 2 Sitzungen haben ihren gesicherten Inhalt bekommen.") && fmText.includes("Den Zwischenstopp der gehaltenen Stunde hat Unterricks nicht übernommen.") && !fmText.includes("Nicht übernommen") && !fmText.includes("Dateien, die fehlen"),
      "Sitzungen angelegt und gefüllt – der Zwischenstopp kommt nicht mit, nichts fehlt" + (fmText.includes("fehlen") || fmText.includes("Nicht übernommen") ? ": " + fmText : ""));
    await tp.screenshot({ ...SHOT, path: join(OUT, "schuljahr-gs-einheit-geladen.png") }).catch(() => {});
    await fm.getByRole("button", { name: "Fertig" }).click();
    const nl = [...(await T("GET", "/api/teacher/units/" + U5.id)).data.unit.lessons].sort((a, b) => (a.date < b.date ? -1 : 1));
    nl.forEach((l) => made.lessons.add(l.id));
    const n1 = (await T("GET", "/api/teacher/lessons/" + nl[0].id)).data, n2 = (await T("GET", "/api/teacher/lessons/" + (nl[1] || {}).id)).data;
    const nVt = n1.files.find((f) => f.name === "Vorlesetext Noah.pdf"), nAb = n1.files.find((f) => f.name === "Arbeitsblatt Regenbogen.pdf");
    ok(nl.length === 2 && nVt && nAb && nVt.area === "teacher" && nAb.area === "student" && n1.lesson.portal.includes(S.pdfRef(nVt.id)) && n1.lesson.portal.includes(S.pdfRef(nAb.id))
      && !n1.lesson.portal.includes(vt.id) && !n1.lesson.portal.includes(ab.id) && !S.hasStop(n1.lesson.portal),
      "Sitzung 1: PDFs je Bereich hochgeladen, die PDF-Verweise im Verlaufsplan zeigen auf die neuen Dateien, ohne Zwischenstopp");
    ok(n2 && n2.lesson && n2.lesson.portal.includes(S.pdfRef(nAb.id)) && !n2.lesson.portal.includes(ab.id), "Sitzung 2: der Verweis auf die PDF der vorigen Sitzung zeigt auf deren neue Datei");
    ok(n1.lesson.parentSummary === PS1 && n1.lesson.parentNote === PN1 && n1.lesson.homework === HW1 && n1.lesson.teacherSummary === GSUM1 && n2.lesson.teacherSummary === GSUM2
      && !S.summaryOutdated(n1.lesson.teacherSummary, n1.lesson.teacherSummaryPlan, n1.lesson.portal) && !S.summaryOutdated(n2.lesson.teacherSummary, n2.lesson.teacherSummaryPlan, n2.lesson.portal),
      "Inhalt und Hinweis für die Eltern, Hausaufgabe und Zusammenfassung übernommen – die Zusammenfassung passt zur Planung (nicht „danach geändert“)");
    await tp.goto(BASE + "/#/lk/s/" + nl[0].id);
    await tp.locator("#gsplan a.pdfref").nth(1).waitFor({ timeout: 15000 }).catch(() => {});
    await tp.locator("#tsum-text").waitFor({ timeout: 15000 }).catch(() => {});
    ok(await tp.locator("#gsplan a.pdfref").count() === 2 && (await tp.locator("#tsum-text").textContent()).includes("Im Sitzkreis liest die Lehrkraft") && await tp.locator("#tsum .tsum-note").isHidden()
      && await tp.locator("#gsplan").getByRole("button", { name: "Zwischenstopp entfernen" }).isHidden(), "Sitzungsseite: Verlaufsplan mit zwei PDF-Links (ohne Zwischenstopp), Zusammenfassung ohne Hinweis „Die Planung wurde danach geändert“");
    await tp.evaluate(() => window.scrollTo(0, 0)); await tp.screenshot({ ...SHOT, path: join(OUT, "schuljahr-gs-sitzung-geladen.png") }).catch(() => {});

    /* ---------- Grundschul-Sitzung per „Sitzung aus Datei laden“ ---------- */
    const sd = tue(S.addDays(nd, 35));
    const U6 = await unitWith("gs", course.id, "Platzhalter", [{ q: "Platzhalter", date: sd }], { start: sd, end: sd, weekdays: [{ day: 2, minutes: 45, time: "08:00" }] }), S6 = U6.lessons[0];
    await tp.goto(BASE + "/#/lk/s/" + S6.id); await tp.locator("#gs-io").waitFor({ timeout: 15000 });
    ok((await tp.locator("#gs-io h2").textContent()) === "Sitzung als Datei" && await tp.locator("#gs-io").getByRole("button", { name: "Sitzung aus Datei laden" }).count() === 1
      && await tp.locator("#gs-io").getByRole("button", { name: "Sitzung als Datei herunterladen" }).count() === 1, "Grundschul-Sitzung: Karte „Sitzung als Datei“ (herunterladen und laden)");
    await tp.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
    await tp.locator("#gs-io input[type=file]").setInputFiles(fLoose);
    const gymSessInGs = UF.schoolMismatchText(false, "Sitzung");
    await tp.locator(".toast", { hasText: gymSessInGs }).waitFor({ timeout: 20000 }).then(() => {}, () => {});
    ok(await tp.locator(".toast", { hasText: gymSessInGs }).count() === 1 && await tp.locator(".modal", { hasText: "Sitzung aus Datei laden?" }).count() === 0,
      "eine Sitzung des Gymnasiums lässt sich nicht in die Grundschule laden: „" + gymSessInGs + "“");
    await tp.locator("#gs-io input[type=file]").setInputFiles(fG1);
    const im = tp.locator(".modal", { hasText: "Sitzung aus Datei laden?" }); await im.waitFor({ timeout: 20000 });
    const imText = await im.textContent();
    ok(imText.includes("Dazu kommen: 2 Materialien.") && imText.includes("Die PDF-Verweise im Verlaufsplan zeigen danach auf die neuen Dateien. Der Zwischenstopp der gehaltenen Stunde kommt nicht mit.")
      && imText.includes("Datum, Beginn und Dauer bleiben die dieser Sitzung"), "vor dem Übernehmen: was ersetzt wird, 2 Materialien, PDF-Verweise, ohne Zwischenstopp");
    await im.getByRole("button", { name: "Übernehmen" }).click();
    const sm = tp.locator(".modal", { hasText: "Sitzung übernommen" }); await sm.waitFor({ timeout: 120000 });
    const smText = await sm.textContent();
    await sm.getByRole("button", { name: "Fertig" }).click();
    const s6 = (await T("GET", "/api/teacher/lessons/" + S6.id)).data, sVt = s6.files.find((f) => f.name === "Vorlesetext Noah.pdf"), sAb = s6.files.find((f) => f.name === "Arbeitsblatt Regenbogen.pdf");
    ok(!smText.includes("Nicht übernommen") && s6.lesson.title === G1.title && sVt && sAb && s6.lesson.portal.includes(S.pdfRef(sVt.id)) && s6.lesson.portal.includes(S.pdfRef(sAb.id)) && !s6.lesson.portal.includes(vt.id)
      && !S.hasStop(s6.lesson.portal) && s6.lesson.parentSummary === PS1 && s6.lesson.date === sd && s6.lesson.teacherSummary === GSUM1 && !S.summaryOutdated(s6.lesson.teacherSummary, s6.lesson.teacherSummaryPlan, s6.lesson.portal),
      "Sitzung übernommen: Titel, PDFs, Verweise auf die neuen Dateien, ohne Zwischenstopp, Eltern, Zusammenfassung (nicht veraltet); das Datum bleibt");
    await tp.locator("#tsum-text").waitFor({ timeout: 15000 }).catch(() => {});
    ok(await tp.locator("#tsum .tsum-note").isHidden() && (await tp.locator("#tsum-text").textContent()).includes("Im Sitzkreis liest die Lehrkraft"), "… auch auf der neu aufgebauten Sitzungsseite ohne Hinweis „danach geändert“");

    /* ---------- umgekehrt: Grundschule nicht ans Gymnasium ---------- */
    const U8 = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "9C", title: "Neue Einheit Gymnasium", params: { start: nd, end: S.addDays(nd, 20), weekdays: [{ day: 2, minutes: 90, time: "08:00" }] } })).data.unit;
    made.units.add(U8.id);
    await tp.goto(BASE + "/#/lk/u/" + U8.id); await tp.locator("#unitio").waitFor({ timeout: 15000 });
    await tp.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
    await tp.locator("#unitio input[type=file]").setInputFiles(fGs);
    const gsInGym = UF.schoolMismatchText(true, "Einheit");
    await tp.locator(".toast", { hasText: gsInGym }).waitFor({ timeout: 20000 }).then(() => {}, () => {});
    ok(await tp.locator(".toast", { hasText: gsInGym }).count() === 1, "eine Einheit der Grundschule lässt sich nicht ans Gymnasium laden: „" + gsInGym + "“");
    await tp.goto(BASE + "/#/lk/s/" + L4.id); await tp.locator(".sessionio input[type=file]").waitFor({ state: "attached", timeout: 15000 });
    await tp.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
    await tp.locator(".sessionio input[type=file]").setInputFiles(fG1);
    const gsSessInGym = UF.schoolMismatchText(true, "Sitzung");
    await tp.locator(".toast", { hasText: gsSessInGym }).waitFor({ timeout: 20000 }).then(() => {}, () => {});
    ok(await tp.locator(".toast", { hasText: gsSessInGym }).count() === 1 && (await T("GET", "/api/teacher/lessons/" + L4.id)).data.lesson.title === "Wo begegnet uns Europa?",
      "eine Sitzung der Grundschule lässt sich nicht in eine Sitzung des Gymnasiums laden: „" + gsSessInGym + "“");
  } finally {
    /* ---------- Seite zurücksetzen: ein offener Dialog (z. B. „… jetzt löschen?“ nach einem Abbruch) finge sonst die Klicks der nächsten Schritte ab;
       das Neuladen beendet auch einen hängenden Ablauf der Karte (flow in yearbackup.js) ---------- */
    // (lief beim Abbruch noch die Sicherung, hält ihr beforeunload-Wächter das Neuladen auf – der Dialog wird hier bestätigt statt verworfen)
    const leave = (dg) => (dg.type() === "beforeunload" ? dg.accept() : dg.dismiss()).catch(() => {});
    tp.on("dialog", leave);
    try {
      for (let i = 0; i < 6 && (await tp.locator('.modal[role="dialog"]').count()); i++) { await tp.keyboard.press("Escape"); await tp.waitForTimeout(200); }
      await tp.goto(BASE + "/#/lk"); await tp.reload();   // die Seite steht womöglich schon auf #/lk – derselbe Hash lädt nicht neu
      if (vp0) await tp.setViewportSize(vp0);
    } catch (e) { ok(false, "Seite nach der Prüfung zurücksetzen: " + (e && e.message ? e.message : e)); }
    finally { tp.off("dialog", leave); }
    /* ---------- aufräumen: eigene Sitzungen, Einheiten, den Kurs und den unterrichtsfreien Tag ---------- */
    const st = [];
    for (const id of made.lessons) st.push((await T("DELETE", "/api/teacher/lessons/" + id)).status);
    for (const id of made.units) st.push((await T("DELETE", "/api/teacher/units/" + id)).status);
    for (const id of made.courses) st.push((await T("DELETE", "/api/teacher/gs/courses/" + id)).status);
    for (const id of made.freeDays) st.push((await T("DELETE", "/api/teacher/free-days/" + id)).status);
    ok(st.every((s) => s === 200 || s === 404), "eigene Sitzungen, Einheiten, der Kurs und der unterrichtsfreie Tag der Prüfung gelöscht (" + st.join(", ") + ")");
    // Netz: bricht der Schritt zwischen einem falschen Passwort und dem nächsten richtigen ab, bliebe ein Fehlversuch gezählt – der falsche Versuch im
    // Schritt „Zurücksetzen“ sperrte dann das Gerät für 30 Minuten (LOCKS.teacherDevice: 2 Fehlversuche)
    try { d1("DELETE FROM locks WHERE k LIKE 't:dev:%'"); } catch (e) { ok(false, "Zählung der Passwort-Fehlversuche löschen: " + String(e && e.stderr ? e.stderr : e).slice(0, 300)); }
  }
}
