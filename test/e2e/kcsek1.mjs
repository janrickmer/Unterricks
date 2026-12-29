// kcsek1.mjs – End-to-End-Prüfung von Nachtrag 56: Planungsgrundlage „Kerncurriculum Sekundarstufe I“ (Politik und Wirtschaft). Kleine PDFs mit Textebene:
// eine ohne Jahrgangsangaben (Hinweis „gilt für alle Jahrgänge 5–10“), eine mit klaren Überschriften „Kompetenzerwartungen am Ende der Jahrgangsstufe 6“ und
// „… 8“ (ohne 9/10 – dann fehlt das Kerncurriculum für die Jahrgänge 9 und 10) und eine mit allen drei Doppeljahrgängen. Geprüft: Auswahl beim Hochladen,
// Geltungsbereich, erkannte Abschnitte im Abschnittseditor, Statustabelle (fehlt nur bei fehlendem Doppeljahrgang), Korrektur im Dialog „Bearbeiten“,
// Planungsgrundlagen für eine Sitzung in Jahrgang 8 (Server und Connector: nur die Seiten von 7/8), der Prompt „Stunde mit Claude planen“ in Jahrgang 8 und
// in der Oberstufe, get_lesson/get_unit. Danach sind die Dokumente und die eigenen Sitzungen wieder gelöscht (spätere Schritte bleiben unverändert).
// Vorausgesetzt (und geprüft): PoWi hat die Jahrgänge 8, 9 und 10 – sonst prüften die Zeilen der Statustabelle nichts. Dazu: der Server verwirft einen
// Geltungsbereich E/Q beim Kerncurriculum, die Planungsgrundlagen eines Grundschulkurses nennen es nie. Bricht der Schritt ab, schließt das finally offene
// Dialoge, lädt die Seite neu (#/lk) und stellt das Fenster wieder her.
// ctx = {tp (Seite der Lehrkraft, angemeldet; Zwischenablage erlaubt), BASE, tool (Connector), ok, OUT, SHOT}
import { join } from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { kompetenzVorgabe } from "../../public/planning.js";

// PDF mit echter Textebene: pages = [[Zeile, …], …]
async function textPdf(pages) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) { const p = d.addPage([595, 842]); lines.forEach((l, i) => p.drawText(l, { x: 50, y: 780 - i * 22, size: 12, font: f })); }
  return Buffer.from(await d.save());
}
const P56 = [["Kompetenzerwartungen am Ende der Jahrgangsstufe 6", "Die Lernenden beschreiben Regeln des Zusammenlebens in der Klasse (MARKE-FUENF)."],
  ["Sie vergleichen Gruppen in ihrem Umfeld und nennen Beispiele."]];
const P78 = [["Kompetenzerwartungen am Ende der Jahrgangsstufe 8", "Die Lernenden erklaeren Wahlen in der Gemeinde (MARKE-ACHT)."],
  ["Sie beurteilen Formen der Beteiligung in der Schule."]];
const P910 = [["Kompetenzerwartungen am Ende der Jahrgangsstufe 10", "Die Lernenden analysieren politische Konflikte in Europa (MARKE-ZEHN)."],
  ["Sie entwickeln begruendete Urteile zu diesen Konflikten."]];
const KC_HINT = "Kerncurriculum des Landes für die Jahrgänge 5–10 des Gymnasiums";

export async function kcSek1E2E({ tp, BASE, tool, ok, OUT, SHOT }) {
  const S = await import("../../public/shared.js");
  const token = await tp.evaluate(() => localStorage.getItem("u.ttoken"));
  const T = (method, path, body) => fetch(BASE + path, { method, headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined })
    .then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
  const NAME = "Politik und Wirtschaft", KC = "Kerncurriculum Sekundarstufe I " + NAME;
  const baseIds = async () => ((await T("GET", "/api/teacher/bases?subject=powi")).data.bases || []).map((b) => b.id);
  const bases0 = await baseIds(), made = { lessons: [], units: [] }, vp0 = tp.viewportSize();
  const grades = ((await T("GET", "/api/teacher/subjects")).data.subjects.powi.grades || []).filter((g) => /^\d+$/.test(g) && Number(g) >= 5 && Number(g) <= 10);
  // die Prüfungen „fehlt nur in 9 und 10“ und „Jahrgang 8 verwendet S. 3–4“ brauchen diese Jahrgänge (sonst blieben sie stillschweigend grün)
  ok(["8", "9", "10"].every((g) => grades.includes(g)), "Voraussetzung: Politik und Wirtschaft hat die Jahrgänge 8, 9 und 10 (" + grades.join(", ") + ")");
  // eigene Sitzungen (weit in der Zukunft): PoWi 8E (Jahrgang 8) und Q1-GK (Oberstufe)
  let day = S.addDays(S.berlinToday(), 150); while ([0, 6].includes(new Date(day + "T12:00:00Z").getUTCDay())) day = S.addDays(day, 1);
  const wd = new Date(day + "T12:00:00Z").getUTCDay();
  const oneLesson = async (klass, title) => {
    const u = (await T("POST", "/api/teacher/units", { subject: "powi", klass, title, params: { start: day, end: day, weekdays: [{ day: wd, minutes: 90, time: "08:00" }] } })).data.unit;
    made.units.push(u.id);
    await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: title, lernaufgabe: "Lernaufgabe" }, rows: [{ stundenfrage: title, ablauf: ["Einstieg"], date: day, time: "08:00", minutes: 90 }] });
    const l = (await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons[0].id;
    made.lessons.push(l);
    return { unit: u.id, lesson: l };
  };
  const statusOf = () => tp.evaluate(() => Object.fromEntries([...document.querySelectorAll("main .unit-table tbody tr")].map((tr) => [tr.cells[0].textContent, tr.cells[2].textContent])));
  // fehlt das Kerncurriculum je Zeile „Jahrgang n“ genau dort, wo want(n) wahr ist?
  const kcMissing = (st, want) => grades.every((g) => (st["Jahrgang " + g] || "").includes(KC) === want(Number(g)));
  const waitStatus = (want) => tp.waitForFunction(({ grades, KC, want }) => {
    const st = Object.fromEntries([...document.querySelectorAll("main .unit-table tbody tr")].map((tr) => [tr.cells[0].textContent, tr.cells[2].textContent]));
    return grades.every((g) => (st["Jahrgang " + g] || "").includes(KC) === want.includes(Number(g)));
  }, { grades, KC, want }, { timeout: 15000 }).catch(() => {});
  const kind = () => tp.locator('select[aria-label="Art der Planungsgrundlage"]');
  const pick = async (file, name, pages) => {
    await tp.locator('input[aria-label="PDF-Datei"]').setInputFiles({ name, mimeType: "application/pdf", buffer: file });
    await tp.locator("section.card", { hasText: "Neue Planungsgrundlage hochladen" }).locator(".small", { hasText: name + " · " }).filter({ hasText: pages + " Seiten · " }).first().waitFor({ timeout: 30000 });
  };
  const val = async (label) => { const l = tp.locator('input[aria-label="Seiten für ' + label + '"]'); return (await l.count()) ? l.first().inputValue() : null; };
  const upload = async (pages) => {
    await tp.getByRole("button", { name: "Hochladen" }).click();
    await tp.locator(".toast", { hasText: "(" + pages + " Seiten)" }).waitFor({ timeout: 30000 });
    const b = ((await T("GET", "/api/teacher/bases?subject=powi")).data.bases || []).find((x) => !bases0.includes(x.id) && x.kind === "kc-sek1" && x.pages === pages);
    return b;
  };
  const del = async (b) => {
    await tp.locator('[data-base="' + b.id + '"] button[aria-label="Löschen"]').click();
    const m = tp.locator(".modal", { hasText: "Planungsgrundlage löschen" }); await m.waitFor({ timeout: 10000 });
    await m.getByRole("button", { name: "Löschen", exact: true }).click();
    await tp.locator('[data-base="' + b.id + '"]').waitFor({ state: "detached", timeout: 15000 });
  };
  try {
    const g8 = await oneLesson("8E", "Wahlen in der Gemeinde"), q1 = await oneLesson("Q1-GK", "Verfassungsorgane");
    const basis = async (klass) => (await T("GET", "/api/teacher/basis?subject=powi&klass=" + klass)).data;
    ok((await basis("8E")).missing.includes(KC) && !(await basis("Q1-GK")).missing.includes(KC) && !(await basis("EA")).missing.includes(KC),
      "vorher: für Jahrgang 8 fehlt das „" + KC + "“ – nicht in E-Phase und Q-Phase");
    await tp.setViewportSize({ width: 1366, height: 900 });
    await tp.goto(BASE + "/#/lk/grundlagen/powi"); await tp.locator("h1", { hasText: "Planungsgrundlagen · " + NAME }).waitFor({ timeout: 15000 });
    await tp.locator("main .unit-table tbody tr").first().waitFor({ timeout: 15000 });
    let st = await statusOf();
    ok(grades.length >= 3 && kcMissing(st, () => true) && !(st["E-Phase"] || "").includes("Kerncurriculum Sekundarstufe I") && !Object.entries(st).some(([k, v]) => /^Q/.test(k) && v.includes("Kerncurriculum Sekundarstufe I")),
      "Statustabelle: „fehlt: … " + KC + "“ in den Jahrgängen " + grades.join(", ") + ", nie in E- und Q-Phase");
    // Auswahl beim Hochladen und Geltungsbereich
    ok(await kind().locator('option[value="kc-sek1"]').textContent() === "Kerncurriculum Sekundarstufe I"
      && JSON.stringify(await kind().locator("option").evaluateAll((o) => o.map((x) => x.value)).then((v) => v.slice(0, 3))) === JSON.stringify(["schulcurriculum", "kc-sek1", "kcgo"]),
      "Auswahl beim Hochladen: „Kerncurriculum Sekundarstufe I“ direkt nach dem Schulcurriculum");
    await kind().selectOption("kc-sek1");
    const card = tp.locator("section.card", { hasText: "Neue Planungsgrundlage hochladen" });
    const scopeLabels = await card.locator("label.chk").allTextContents();
    ok((await card.textContent()).includes(KC_HINT) && JSON.stringify(scopeLabels.map((x) => x.trim())) === JSON.stringify(["Jg. 5", "Jg. 6", "Jg. 7", "Jg. 8", "Jg. 9", "Jg. 10"])
      && (await card.textContent()).includes("Optional: nur für diese Jahrgänge verwenden (leer = alle Jahrgänge 5–10 nach den erkannten Abschnitten)."),
      "Hinweis zur Art und Geltungsbereich Jg. 5–10 (" + scopeLabels.join(", ") + ")");
    // ohne Jahrgangsangaben: Hinweis, das ganze Dokument gilt für alle Jahrgänge 5–10
    await pick(await textPdf([["Kerncurriculum Politik und Wirtschaft"], ["Text ohne Angaben zu einzelnen Jahrgaengen."], ["Noch mehr Text ohne Jahrgang."]]), "KC_ohne_Jahrgaenge.pdf", 3);
    ok(await card.locator(".notice", { hasText: "Abschnitte je Jahrgang hat die Plattform nicht gefunden – das Kerncurriculum gilt deshalb für alle Jahrgänge 5–10." }).count() === 1
      && await val("Jahrgang 5") === null, "PDF ohne Jahrgangsangaben: Hinweis „… gilt deshalb für alle Jahrgänge 5–10“, keine Abschnitte je Jahrgang");
    // 5/6 und 7/8, ohne 9/10
    await pick(await textPdf([...P56, ...P78]), "KC_PoWi_5-8.pdf", 4);
    await card.locator('input[placeholder="z. B. KCGO Politik und Wirtschaft (2016)"]').fill("KC Sek I PoWi (Test 5–8)");
    const seen = { 5: await val("Jahrgang 5"), 6: await val("Jahrgang 6"), 7: await val("Jahrgang 7"), 8: await val("Jahrgang 8"), 9: await val("Jahrgang 9"), 10: await val("Jahrgang 10") };
    const addOpts = await card.locator('select[aria-label="Abschnitt hinzufügen"] option').allTextContents();
    ok(seen[5] === "1–2" && seen[6] === "1–2" && seen[7] === "3–4" && seen[8] === "3–4" && seen[9] === null && seen[10] === null
      && await card.locator(".notice", { hasText: "Abschnitte je Jahrgang hat die Plattform nicht gefunden" }).count() === 0,
      "Abschnittseditor: „… am Ende der Jahrgangsstufe 6“ → Jahrgang 5 und 6 (S. 1–2), „… 8“ → 7 und 8 (S. 3–4), kein Abschnitt für 9/10 – " + JSON.stringify(seen));
    // jeder allgemeine Teil ist entweder angeboten oder schon als erkannter Abschnitt da (die Erkennung darf allgemeine Teile finden)
    const general = ["Kompetenzen/Bildungsstandards", "Inhaltsfelder", "Allgemein/Übersicht"], generalSeen = [];
    for (const x of general) generalSeen.push(await val(x));
    ok(["Jahrgang 9", "Jahrgang 10"].every((x) => addOpts.includes(x)) && general.every((x, i) => addOpts.includes(x) !== (generalSeen[i] !== null)),
      "„Abschnitt hinzufügen“ bietet die übrigen Jahrgänge an und jeden allgemeinen Teil, der noch nicht erkannt ist – " + addOpts.join(" | "));
    await card.screenshot({ ...SHOT, path: join(OUT, "kc-sek1-hochladen.png") }).catch(() => {});
    const bA = await upload(4);
    const secOk = (sec, want, none) => Object.entries(want).every(([k, v]) => JSON.stringify(sec[k]) === JSON.stringify(v)) && none.every((k) => !sec[k]);
    ok(!!bA && secOk(bA.sections, { 5: [1, 2], 6: [1, 2], 7: [3, 4], 8: [3, 4] }, [9, 10]) && bA.kindLabel === "Kerncurriculum Sekundarstufe I" && bA.scope.length === 0,
      "gespeichert: Art „Kerncurriculum Sekundarstufe I“ mit den Abschnitten je Jahrgang" + (bA ? " " + JSON.stringify(bA.sections) : ""));
    await waitStatus([9, 10]);
    st = await statusOf();
    ok(kcMissing(st, (g) => g >= 9), "Statustabelle: das Kerncurriculum fehlt nur noch in den Jahrgängen ohne ihren Doppeljahrgang (9 und 10) – " + grades.map((g) => g + ": " + (st["Jahrgang " + g] || "").replace(/\s+/g, " ")).join(" | "));
    const item = tp.locator('[data-base="' + (bA || {}).id + '"]');
    const meta = (await item.locator(".meta").allTextContents()).join(" | ");
    ok(meta.includes("Kerncurriculum Sekundarstufe I · 4 Seiten") && meta.includes("Abschnitte: Jahrgang 5: S. 1–2 · Jahrgang 6: S. 1–2 · Jahrgang 7: S. 3–4 · Jahrgang 8: S. 3–4"),
      "Dokumentliste: Art, Seiten und Abschnitte – " + meta);
    const row8 = tp.locator("main .unit-table tbody tr", { has: tp.locator("td", { hasText: /^Jahrgang 8$/ }) });
    ok((await row8.locator("a.baselink").allTextContents()).some((t) => t.startsWith("KC Sek I PoWi (Test 5–8) (S. 3–4)")), "Jahrgang 8 verwendet die Seiten 3–4 des Kerncurriculums");
    await tp.locator("main .unit-table").first().scrollIntoViewIfNeeded();
    await tp.screenshot({ ...SHOT, path: join(OUT, "kc-sek1-status.png") }).catch(() => {});
    // korrigieren: im Dialog „Bearbeiten“ einen Abschnitt für Jahrgang 9 ergänzen
    await item.getByRole("button", { name: "Bearbeiten" }).click();
    const em = tp.locator(".modal", { hasText: "Planungsgrundlage bearbeiten" }); await em.waitFor({ timeout: 10000 });
    await em.locator('select[aria-label="Abschnitt hinzufügen"]').selectOption("9");
    await em.locator('input[aria-label="Seiten für Jahrgang 9"]').fill("3–4");
    await em.getByRole("button", { name: "Speichern" }).click();
    await tp.locator(".toast", { hasText: "Gespeichert." }).waitFor({ timeout: 15000 });
    await waitStatus([10]);
    st = await statusOf();
    const bA2 = ((await T("GET", "/api/teacher/bases?subject=powi")).data.bases || []).find((x) => x.id === (bA || {}).id);
    ok(bA2 && JSON.stringify(bA2.sections[9]) === "[3,4]" && kcMissing(st, (g) => g === 10), "Abschnitt korrigiert (Jahrgang 9: S. 3–4): danach fehlt das Kerncurriculum nur noch in Jahrgang 10");
    // Geltungsbereich: der Server behält beim Kerncurriculum nur die Jahrgänge 5–10 (E-Phase, Q-Kurse und Jahrgang 11 fallen weg) – danach wird bA gelöscht
    const sc = bA ? await T("PATCH", "/api/teacher/bases/" + bA.id, { scope: ["E", "Q1-GK", "Q2-LK", "11", "8"] }) : null;
    ok(!!sc && sc.status === 200 && JSON.stringify(sc.data.base.scope) === JSON.stringify(["8"]), "Server: beim Kerncurriculum Sekundarstufe I bleibt vom Geltungsbereich nur Jg. 5–10 (" + JSON.stringify(sc && sc.data && sc.data.base ? sc.data.base.scope : null) + ")");
    if (bA) await del(bA);
    // alle drei Doppeljahrgänge
    await kind().selectOption("kc-sek1");
    await pick(await textPdf([...P56, ...P78, ...P910]), "KC_PoWi_5-10.pdf", 6);
    await tp.locator("section.card", { hasText: "Neue Planungsgrundlage hochladen" }).locator('input[placeholder="z. B. KCGO Politik und Wirtschaft (2016)"]').fill("KC Sek I PoWi (Test)");
    ok(await val("Jahrgang 9") === "5–6" && await val("Jahrgang 10") === "5–6" && await val("Jahrgang 8") === "3–4", "mit „… am Ende der Jahrgangsstufe 10“: Jahrgang 9 und 10 bekommen die Seiten 5–6");
    const bB = await upload(6);
    await waitStatus([]);
    st = await statusOf();
    ok(!!bB && kcMissing(st, () => false), "Statustabelle: mit allen drei Doppeljahrgängen fehlt das Kerncurriculum in keinem Jahrgang");
    const b8 = await basis("8E"), bq = await basis("Q1-GK");
    ok(b8.docs.some((d) => d.kind === "kc-sek1" && d.pages === "3–4") && !b8.missing.includes(KC) && !bq.docs.some((d) => d.kind === "kc-sek1"),
      "Server: Planungsgrundlagen für 8E enthalten das Kerncurriculum (S. 3–4), für Q1-GK nicht");
    // Grundschule: dort gibt es kein Kerncurriculum Sekundarstufe I – weder als Grundlage noch als „fehlt“ (ein Kurs aus den früheren Schritten)
    const gsC = ((await T("GET", "/api/teacher/gs/courses")).data.courses || [])[0];
    const bg = gsC ? (await T("GET", "/api/teacher/basis?subject=gs&klass=" + encodeURIComponent(gsC.id))).data : null;
    ok(!!bg && Array.isArray(bg.docs) && !bg.docs.some((d) => d.kind === "kc-sek1") && !(bg.missing || []).some((m) => m.includes("Kerncurriculum Sekundarstufe I")),
      "Grundschulkurs " + (gsC ? "„" + gsC.short + "“" : "(keiner da)") + ": das Kerncurriculum Sekundarstufe I ist weder Grundlage noch „fehlt“");
    // Connector: get_planning_basis, get_lesson, get_unit
    const txt = (r) => (r && r.content && r.content[0] ? r.content[0].text : "");
    const p8 = txt(await tool("get_planning_basis", { lesson_id: g8.lesson })), pq = txt(await tool("get_planning_basis", { lesson_id: q1.lesson }));
    ok(p8.includes("(Kerncurriculum Sekundarstufe I, Seiten 3–4)") && p8.includes("MARKE-ACHT") && !p8.includes("MARKE-FUENF") && !p8.includes("MARKE-ZEHN") && !pq.includes("MARKE-"),
      "get_planning_basis: Jahrgang 8 bekommt nur die Seiten von 7/8 des Kerncurriculums, die Oberstufe keine");
    const l8 = txt(await tool("get_lesson", { lesson_id: g8.lesson })), lq = txt(await tool("get_lesson", { lesson_id: q1.lesson }));
    const u8 = txt(await tool("get_unit", { unit_id: g8.unit })), uq = txt(await tool("get_unit", { unit_id: q1.unit }));
    ok(l8.includes("Planungsgrundlagen – Schulcurriculum und Kerncurriculum Sekundarstufe I – mit get_planning_basis") && lq.includes("(Details mit get_unit; Planungsgrundlagen mit get_planning_basis)")
      && u8.includes("Planungsgrundlagen (Schulcurriculum und Kerncurriculum Sekundarstufe I) liefert get_planning_basis mit der unit_id.") && !uq.includes("Kerncurriculum Sekundarstufe I"),
      "get_lesson und get_unit nennen in Jahrgang 8 Schulcurriculum und Kerncurriculum Sekundarstufe I, in der Oberstufe nicht");
    // Prompt „Stunde mit Claude planen“
    const promptOf = async (lessonId) => {
      await tp.goto(BASE + "/#/lk/s/" + lessonId);
      await tp.getByRole("button", { name: /^Stunde mit Claude (planen|ändern)$/ }).click();
      const lm = tp.locator(".modal", { hasText: "Welches Sprachmodell?" }); await lm.waitFor({ timeout: 15000 });
      await tp.evaluate(() => navigator.clipboard.writeText(""));
      await lm.getByRole("button", { name: "Prompt kopieren" }).click();
      await tp.waitForFunction(() => navigator.clipboard.readText().then((t) => t.length > 0), null, { timeout: 10000 }).catch(() => {});
      const p = await tp.evaluate(() => navigator.clipboard.readText());
      await tp.keyboard.press("Escape"); await lm.waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
      return p;
    };
    const pr8 = await promptOf(g8.lesson), prq = await promptOf(q1.lesson);
    ok(pr8.includes("Brauchst du die Vorgaben im Wortlaut (Schulcurriculum und Kerncurriculum Sekundarstufe I), liefert sie `get_planning_basis` mit der Sitzungs-ID."),
      "Prompt „Stunde mit Claude planen“ in Jahrgang 8 nennt Schulcurriculum und Kerncurriculum Sekundarstufe I");
    // Umbau 3.H3: Der Satz zur fehlenden Kompetenz nennt das Kerncurriculum Sekundarstufe I als Quelle, wenn es gar kein Dokument gibt – er kommt vorher heraus
    const komp = kompetenzVorgabe(null), rest = prq.replace(komp, "");
    ok(prq.includes(komp) && rest.includes("Brauchst du die Vorgaben im Wortlaut (Schulcurriculum, KCGO, Abiturerlass), liefert sie `get_planning_basis` mit der Sitzungs-ID.") && !rest.includes("Kerncurriculum Sekundarstufe I"),
      "… in der Oberstufe (Q1 GK) wie bisher: Schulcurriculum, KCGO, Abiturerlass – ohne das Kerncurriculum Sekundarstufe I (außer im Satz zur Kompetenz)");
    // wieder löschen: danach fehlt es wie vorher
    await tp.goto(BASE + "/#/lk/grundlagen/powi"); await tp.locator("h1", { hasText: "Planungsgrundlagen · " + NAME }).waitFor({ timeout: 15000 });
    if (bB) await del(bB);
    await waitStatus(grades.map(Number));
    ok(kcMissing(await statusOf(), () => true) && (await basis("8E")).missing.includes(KC), "nach dem Löschen fehlt das Kerncurriculum wieder in allen Jahrgängen 5–10");
  } finally {
    // Seite zurücksetzen: ein offener Dialog („Planungsgrundlage bearbeiten“, „… löschen“, „Welches Sprachmodell?“) finge sonst die Klicks der nächsten Schritte ab
    try {
      for (let i = 0; i < 6 && (await tp.locator('.modal[role="dialog"]').count()); i++) { await tp.keyboard.press("Escape"); await tp.waitForTimeout(200); }
      await tp.goto(BASE + "/#/lk"); await tp.reload();   // die Seite steht womöglich schon auf #/lk – derselbe Hash lädt nicht neu
      if (vp0) await tp.setViewportSize(vp0);
    } catch (e) { ok(false, "Seite nach der Prüfung zurücksetzen: " + (e && e.message ? e.message : e)); }
    // aufräumen: eigene Planungsgrundlagen (falls ein Schritt abbrach), Sitzungen und Einheiten
    for (const id of await baseIds()) if (!bases0.includes(id)) await T("DELETE", "/api/teacher/bases/" + id);
    const st = [];
    for (const id of made.lessons) st.push((await T("DELETE", "/api/teacher/lessons/" + id)).status);
    for (const id of made.units) st.push((await T("DELETE", "/api/teacher/units/" + id)).status);
    ok(JSON.stringify((await baseIds()).sort()) === JSON.stringify([...bases0].sort()) && st.every((s) => s === 200 || s === 404),
      "aufgeräumt: Planungsgrundlagen wie vorher, eigene Sitzungen und Einheiten gelöscht (" + st.join(", ") + ")");
  }
}
