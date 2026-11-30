// gssteps.mjs – End-to-End-Prüfung von Nachtrag 61 (Wunsch der Lehrkraft vom 30.11.2026): „Unterricht starten“ – die Stunde der Grundschule Schritt für
// Schritt am Smartphone. Eigene Einheit mit zwei Sitzungen weit in der Vergangenheit in einem Grundschulkurs (danach gelöscht – berührt weder Druckaufträge
// noch Kalender):
// Verlaufsplan mit einer Vorlesezeile (Vorlesetext von „Claude“ gestaltet), einem Bildkartensatz mit vier Karten und einem Arbeitsblatt der Kinder.
// a) ohne Ablauf von Claude: jede Zeile des Verlaufsplans ein Schritt; b) mit dem „Ablauf Schritt für Schritt“ über den Connector (save_unterrichtsablauf,
// Fehlerfälle speichern nichts, get_lesson, Erinnerung in save_verlaufsplan); am iPhone 13 (Hoch- und Querformat, hell und dunkel): „Ich bin jetzt im
// Unterricht“ → grüner Knopf „Unterricht starten“, weiter/zurück, Vorlesen mit Bildkarte und Text, Austeilen mit der Miniatur des Arbeitsblatts, Minimieren,
// Neuladen, „Unterricht hier beenden“ mitten im Vorlesen (Zwischenstopp mit dem Vermerk „weiter bei Bildkarte 3“, nächste Sitzung knüpft dort an),
// Endbildschirm, veraltete Liste. Frei erfundene Inhalte.
// ctx = {browser, tp (Seite der Lehrkraft, angemeldet), BASE, T (Fetch mit Anmeldung), token, tool, rpc (Connector), ok, OUT, SHOT, gsCourse (ID eines
// Grundschulkurses), gymLesson (ID einer Sitzung am Gymnasium), horizontalIssues, devices, watch}
import { join } from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";

// Vorlesetext: vier Abschnitte, je einer zu einer Bildkarte (der erste mit zwei Absätzen)
const READ = [
  "Es war einmal ein kleiner Regentropfen.\n\nEr wohnte hoch oben in einer grauen Wolke.",
  "Eines Morgens fiel er hinunter auf eine bunte Blumenwiese.",
  "Die Sonne schien warm, und der Regentropfen stieg als Dunst wieder auf.",
  "Am Abend war er zurück in seiner Wolke und freute sich auf die nächste Reise.",
];
const VOR_HTML = "<h1>Der kleine Regentropfen</h1>" + READ.map((t) => t.split("\n\n").map((p) => "<p>" + p + "</p>").join("")).join("");
const CARD = (k) => '<section style="width:297mm;height:200mm;overflow:hidden;display:grid;place-items:center' + (k < 4 ? ";break-after:page" : "") + '"><svg width="420" height="300" viewBox="0 0 420 300">' +
  '<circle cx="210" cy="150" r="' + (30 + k * 22) + '" fill="#2557c7"/></svg><h2 style="font-size:40pt">Regentropfen ' + k + "</h2></section>";
const CARDS_HTML = '<!doctype html><html lang="de"><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:0}body{margin:0}</style></head><body>' + [1, 2, 3, 4].map(CARD).join("") + "</body></html>";
const PLAN = (vor, cards, ab, extra = "") => ["**1) Ankommen im Sitzkreis (5 Min.)**", "- Begrüßungslied singen", "- Kerze anzünden",
  "**2) Erzählung (15 Min., Sitzkreis)**", "- __Lehrkraft liest [[pdf:" + vor + "|Vorlesetext]] vor.__", "- Bildkarten [[pdf:" + cards + "]] in die Mitte legen",
  "**3) Arbeitsblatt (15 Min., Einzelarbeit)**", "- [[pdf:" + ab + "]]", "**4) Abschluss (5 Min.)**", "- Lied zum Abschluss singen", ...(extra ? [extra] : [])].join("\n");
// der „Ablauf Schritt für Schritt“ wie von Claude: 4 × tun, 4 × vorlesen (je Bildkarte ein Abschnitt), 1 × austeilen
const SCHRITTE = (vor, cards, ab) => [
  { art: "tun", phase: 1, stichpunkt: 1, text: "Kinder im Sitzkreis begrüßen und das Begrüßungslied anstimmen." },
  { art: "tun", phase: 1, stichpunkt: 2, text: "Kerze in die Mitte stellen und anzünden." },
  ...READ.map((t, k) => ({ art: "vorlesen", phase: 2, stichpunkt: 1, text: t, bildkarte: { file_id: cards, nr: k + 1 }, datei: vor })),
  { art: "tun", phase: 2, stichpunkt: 2, text: "Fragen: Wohin ist der Regentropfen überall gereist?" },
  { art: "austeilen", phase: 3, stichpunkt: 1, text: "Arbeitsblatt austeilen: Die Kinder malen den Weg des Regentropfens.", datei: ab },
  { art: "tun", phase: 4, stichpunkt: 1, text: "Abschlusslied singen und die Kerze auspusten." },
];
const a4 = async (label) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); d.addPage([595.28, 841.89]).drawText(label, { x: 50, y: 760, size: 28, font: f }); return Buffer.from(await d.save()); };

export async function gsStepsE2E({ browser, tp, BASE, T, token, tool, rpc, ok, OUT, SHOT, gsCourse, gymLesson, horizontalIssues, devices, watch = () => {} }) {
  const { berlinToday, addDays, STOP_LINE, planFingerprint } = await import("../../public/shared.js");
  const { INCLASS_LABEL } = await import("../../public/inclasslib.js");
  const { GS_STEPS_TITLE, GS_STEPS_TOOL, gsStepsSaveStep } = await import("../../public/gssteps.js");
  const { teacherPlanSaveStep } = await import("../../public/teacherplan.js");
  const SL = await import("../../public/stepperlib.js");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const d0 = addDays(berlinToday(), -47), d1 = addDays(d0, 7), wd = new Date(d0 + "T12:00:00Z").getUTCDay();
  const made = [];
  let ic = null, ip = null;
  try {
    /* ======================= Sitzung mit Verlaufsplan, Vorlesetext, Bildkarten und Arbeitsblatt ======================= */
    // zwei Sitzungen: die zweite (eine Woche später) zeigt den offenen Teil der ersten samt Vermerk am Zwischenstopp
    const u = (await T("POST", "/api/teacher/units", { subject: "gs", klass: gsCourse, title: "Der kleine Regentropfen", params: { start: d0, end: d1, weekdays: [{ day: wd, minutes: 45, time: "10:00" }] } })).data.unit;
    await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: "Der kleine Regentropfen", lernaufgabe: "Lernaufgabe: Wasserkreislauf" }, rows: [
      { stundenfrage: "Wohin reist der Regentropfen?", ablauf: ["Erzählung"], date: d0, time: "10:00", minutes: 45 }, { stundenfrage: "Wie geht die Reise weiter?", ablauf: ["Erzählung"], date: d1, time: "10:00", minutes: 45 }] });
    const lsn = (await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const G = lsn[0].id, G2 = lsn[1] && lsn[1].id;
    made.push({ u: u.id, ls: lsn.map((x) => x.id) });
    ok(lsn.length === 2 && lsn[0].date === d0 && lsn[1].date === d1, "Einheit mit zwei Sitzungen (" + d0 + " und " + d1 + ")");
    let g = await tool("add_material_pdf", { lesson_id: G, bereich: "lehrkraft", titel: "Vorlesetext Regentropfen", html: VOR_HTML });
    const vor = g.structuredContent && g.structuredContent.file_id;
    g = await tool("add_picture_cards", { lesson_id: G, titel: "Bildkarten – Der Regentropfen", html: CARDS_HTML,
      erzaehltexte: ["Der Regentropfen in der Wolke.", "Er fällt auf die Wiese.", "Er steigt als Dunst auf.", "Zurück in der Wolke."] });
    const cards = g.structuredContent && g.structuredContent.file_id;
    ok(!g.isError && g.content[0].text.includes("4 Seiten = 4 Karten"), "Bildkarten von Claude: 4 Seiten = 4 Karten");
    const ab = (await fetch(BASE + "/api/teacher/lessons/" + G + "/files?area=student&name=" + encodeURIComponent("Arbeitsblatt Wasserkreislauf.pdf"),
      { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/pdf" }, body: await a4("Arbeitsblatt Wasserkreislauf") }).then((x) => x.json())).file.id;
    const P1 = PLAN(vor, cards, ab);
    await T("PUT", "/api/teacher/lessons/" + G + "/portal", { text: P1, force: true });
    ok(!!(vor && cards && ab), "Grundschul-Sitzung „Der kleine Regentropfen“: Vorlesetext (Lehrkraft), Bildkarten (4 Karten), Arbeitsblatt der Kinder, Verlaufsplan mit Vorlesezeile");
    // die Bilder der Bildkarten erstellt der Browser der Lehrkraft (Sitzungsseite); dort auch der Prompt „Stunde mit Claude planen“
    await tp.goto(BASE + "/#/lk/s/" + G);
    await tp.locator("#gs-cards .cs-state", { hasText: "4 Karten · Bilder bereit" }).waitFor({ timeout: 60000 });
    await tp.getByRole("button", { name: /^Stunde mit Claude (planen|ändern)$/ }).click();
    const gm = tp.locator(".modal", { hasText: "Welches Sprachmodell?" });
    await gm.waitFor();
    await gm.getByRole("button", { name: "Prompt kopieren" }).click();
    let gp = "";
    for (let i = 0; i < 40 && !gp.includes(G); i++) { if (i) await tp.waitForTimeout(250); gp = await tp.evaluate(() => navigator.clipboard.readText()); }
    await gm.getByRole("button", { name: "Schließen", exact: true }).getByText("Schließen").click();
    const s61 = gsStepsSaveStep();
    ok(gp.split(s61).length === 2 && gp.includes(teacherPlanSaveStep(true) + "\n" + s61 + "\n") && s61.includes("`" + GS_STEPS_TOOL + "`") && s61.includes("„weiter“ und „zurück“"),
      "Prompt „Stunde mit Claude planen“ (Grundschule): genau einmal der Schritt „Zuletzt den „" + GS_STEPS_TITLE + "“ → `" + GS_STEPS_TOOL + "`“, direkt nach dem Kurzplan für die Lehrkraft");
    await tp.goto(BASE + "/#/lk");

    /* ======================= a) iPhone 13 ohne Ablauf von Claude: jede Zeile des Verlaufsplans ein Schritt ======================= */
    const tStore = await tp.evaluate(() => JSON.stringify(localStorage));
    ic = await browser.newContext({ ...devices["iPhone 13"] });
    await ic.addInitScript((s) => { try { if (!sessionStorage.getItem("x")) { for (const [k, v] of Object.entries(JSON.parse(s))) localStorage.setItem(k, v); sessionStorage.setItem("x", "1"); } } catch {} }, tStore);
    ip = await ic.newPage(); watch(ip, "Lehrkraft (iPhone 13)");
    await ip.setViewportSize({ width: 390, height: 844 });
    await ip.goto(BASE + "/#/lk/s/" + G);
    const inBtn = ip.getByRole("button", { name: INCLASS_LABEL, exact: true });
    await inBtn.waitFor({ timeout: 20000 });
    await inBtn.tap();
    const view = ip.locator("#inclass .inclass-view"), go = ip.locator("#ic-steps-start"), info = ip.locator("#ic-go-info"), restart = ip.locator("#ic-go-restart");
    await go.waitFor({ timeout: 15000 });
    const infoIs = async (want, ms = 15000) => { try { await ip.waitForFunction((t) => { const e = document.querySelector("#ic-go-info"); return !!e && e.textContent === t; }, want, { timeout: ms }); return true; } catch { return false; } };
    const infoNow = async () => (await info.textContent().catch(() => "")) || "";
    const AUTO6 = "6 Schritte – automatisch aus dem Verlaufsplan (jede Zeile ein Schritt). Einen Ablauf mit dem Vorlesetext je Bildkarte schreibt Claude beim Planen.";
    const head = await view.evaluate((v) => ({ first: v.firstElementChild && v.firstElementChild.id, tag: v.firstElementChild && v.firstElementChild.tagName,
      secs: [...v.querySelectorAll(":scope > section, :scope > .ic-hwslot > section")].map((s) => s.querySelector("h2").textContent) }));
    ok(head.first === "ic-go" && head.tag === "DIV" && JSON.stringify(head.secs) === JSON.stringify(["Verlaufsplan", "Material", "Hausaufgabe"]),
      "„" + INCLASS_LABEL + "“ (Grundschule, iPhone): ganz oben „Unterricht starten“ (div#ic-go), darunter weiter Verlaufsplan, Material, Hausaufgabe (" + JSON.stringify(head) + ")");
    // (vorher die Maus wegbewegen: nach dem Tippen bliebe sonst :hover am Knopf stehen)
    // (und laufende Übergänge abwarten: Hintergrund und Schrift gehen in .18s über – auch beim Umschalten auf dunkel)
    const goStyle = async () => { await ip.mouse.move(2, 600); return go.evaluate(async (b) => { await Promise.all(b.getAnimations().map((a) => a.finished.catch(() => {})));
      const c = getComputedStyle(b), r = b.getBoundingClientRect(); return { bg: c.backgroundColor, fg: c.color, h: r.height, w: r.width, vw: innerWidth,
      text: b.textContent.trim(), desc: b.getAttribute("aria-describedby"), dis: b.getAttribute("aria-disabled"), svg: !!b.querySelector("svg") }; }); };
    let gb = await goStyle();
    ok(gb.text === SL.STEPS_START_LABEL && gb.bg === "rgb(20, 121, 74)" && gb.fg === "rgb(255, 255, 255)" && gb.h >= 44 && gb.w >= gb.vw - 60 && gb.desc === "ic-go-info" && gb.dis === "false" && gb.svg,
      "grüner Knopf „Unterricht starten“ (#14794a, weiße Schrift, Play-Symbol), " + Math.round(gb.h) + " px hoch (≥ 44), volle Breite (" + Math.round(gb.w) + " von " + gb.vw + " px)");
    ok(await infoIs(AUTO6) && await restart.isHidden(), "ohne Ablauf von Claude: „" + AUTO6 + "“; „Von vorn beginnen“ verborgen (" + (await infoNow()) + ")");
    const hiC = (await horizontalIssues(ip)).issues;
    ok(!hiC.length, "kompakte Ansicht mit „Unterricht starten“ bei 390 × 844: ohne seitliches Schieben" + (hiC.length ? " – " + JSON.stringify(hiC).slice(0, 200) : ""));
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-kompakt-390.png") });

    const stepper = ip.locator("#stepper");
    const st = () => ip.evaluate(() => {
      const q = (s) => document.querySelector(s), txt = (s) => { const e = q(s); return e ? e.textContent : null; };
      return { count: txt("#st-count"), phase: q("#st-phase").classList.contains("hidden") ? null : txt("#st-phase"), text: txt("#st-body .st-text"), lead: txt("#st-body .st-lead"),
        read: txt("#st-body .st-read"), paras: document.querySelectorAll("#st-body .st-read p").length, after: !q("#st-after").classList.contains("hidden"),
        prev: q("#st-prev").getAttribute("aria-disabled"), next: q("#st-next").getAttribute("aria-disabled"), active: document.activeElement && document.activeElement.id,
        live: txt("#st-live"), cap: txt("#st-body .st-cardcap"), strip: document.querySelectorAll("#st-body .st-strip li").length, striph: txt("#st-body .st-striph"),
        done: txt("#st-body .st-donetext"), bar: q(".st-bar > i").style.width, refs: [...document.querySelectorAll("#st-body .st-text a.pdfref")].length };
    });
    const countIs = async (want, ms = 15000) => { try { await ip.waitForFunction((t) => { const e = document.querySelector("#st-count"); return !!e && e.textContent === t; }, want, { timeout: ms }); return true; } catch { return false; } };
    // ein Bild ist geladen (naturalWidth > 0) – höchstens 30 s warten (PDF.js lädt beim ersten Mal)
    const imgOk = async (loc) => {
      try { await loc.waitFor({ timeout: 30000 }); } catch { return { ok: false, why: "kein Bild" }; }
      return loc.evaluate((im) => new Promise((res) => { const done = () => res({ ok: im.naturalWidth > 0, w: im.naturalWidth, src: im.getAttribute("src"), alt: im.getAttribute("alt") });
        if (im.complete) done(); else { im.addEventListener("load", done); im.addEventListener("error", done); setTimeout(done, 30000); } }));
    };
    const next = () => ip.locator("#st-next").click(), prev = () => ip.locator("#st-prev").click();

    await go.tap();
    await stepper.waitFor({ timeout: 20000 });
    await countIs("Schritt 1 von 6");
    let s = await st();
    const dlg = await stepper.evaluate((e) => ({ role: e.getAttribute("role"), modal: e.getAttribute("aria-modal"), label: e.getAttribute("aria-label"), html: document.documentElement.classList.contains("st-open"),
      min: document.querySelector("#st-min").textContent, end: document.querySelector("#st-end").textContent.trim(), anim: getComputedStyle(e).animationName }));
    ok(dlg.role === "dialog" && dlg.modal === "true" && dlg.label === SL.STEPS_DIALOG_LABEL && dlg.html && dlg.min === SL.STEPS_MIN_LABEL && dlg.end === SL.STEPS_END_LABEL && s.active === "st-body",
      "„Unterricht starten“: Vollbild-Ebene „" + SL.STEPS_DIALOG_LABEL + "“ (role=dialog, aria-modal), oben „" + SL.STEPS_MIN_LABEL + "“, unten „" + SL.STEPS_END_LABEL + "“, Fokus auf dem Schritt");
    ok(s.count === "Schritt 1 von 6" && s.phase === "1) Ankommen im Sitzkreis (5 Min.)" && s.text === "Begrüßungslied singen" && s.prev === "true" && s.next === "false",
      "Schritt 1 von 6 (automatisch): Phase „1) Ankommen im Sitzkreis (5 Min.)“, Stichpunkt „Begrüßungslied singen“; „zurück“ gesperrt (aria-disabled) – " + JSON.stringify(s).slice(0, 160));
    ok(dlg.anim === "st-ein", "kurzes Einblenden der Ebene (160 ms, nur ohne „Bewegung reduzieren“): animation-name „" + dlg.anim + "“");
    await ip.emulateMedia({ reducedMotion: "reduce" });
    const animR = await stepper.evaluate((e) => getComputedStyle(e).animationName);
    await ip.emulateMedia({ reducedMotion: "no-preference" });
    ok(animR === "none", "bei „Bewegung reduzieren“ ohne Einblenden (animation-name „" + animR + "“)");
    // Zurück-Taste (Android) bzw. Zurückwischen (iOS): minimiert, die Seite bleibt
    await ip.evaluate(() => history.back());
    await stepper.waitFor({ state: "detached", timeout: 10000 });
    ok(ip.url().endsWith("#/lk/s/" + G) && await view.isVisible() && !(await ip.evaluate(() => document.documentElement.classList.contains("st-open"))) && await infoIs(AUTO6),
      "Zurück-Taste des Browsers: der Ablauf ist minimiert, die Sitzung bleibt offen (kompakte Ansicht)");
    await go.click();
    await stepper.waitFor({ timeout: 20000 });
    await countIs("Schritt 1 von 6");
    await next();
    await countIs("Schritt 2 von 6");
    s = await st();
    ok(s.text === "Kerze anzünden" && s.active === "st-next" && s.prev === "false" && s.live === "Schritt 2 von 6 · 1) Ankommen im Sitzkreis · Kerze anzünden",
      "„weiter“: Schritt 2 „Kerze anzünden“, der Fokus bleibt auf „weiter“, Ansage „" + s.live + "“");
    await next();
    await countIs("Schritt 3 von 6");
    s = await st();
    const autoRead = READ.flatMap((t) => t.split("\n\n"));
    ok(s.lead === SL.STEP_LEAD.read && s.phase === "2) Erzählung (15 Min., Sitzkreis)" && autoRead.every((t) => (s.read || "").includes(t)) && (s.read || "").includes("Der kleine Regentropfen") &&
      s.strip === 4 && s.striph === "„Bildkarten – Der Regentropfen“" && await ip.locator("#st-body a.st-open").count() === 0,
      "Schritt 3 (automatisch): „Lehrkraft liest vor:“ und der ganze Vorlesetext am Stück, darunter alle 4 Bildkarten des Satzes als Leiste (" + JSON.stringify([s.lead, s.strip, s.striph]) + ")");
    const minis = [];
    for (let k = 0; k < 4; k++) minis.push(await imgOk(ip.locator("#st-body .st-strip li").nth(k).locator("img")));
    ok(minis.every((m, k) => m.ok && m.alt === "Bildkarte " + (k + 1) + " von 4: Bildkarten – Der Regentropfen") && JSON.stringify(await ip.locator("#st-body .st-strip .st-num").allTextContents()) === '["1","2","3","4"]',
      "… die 4 Miniaturen der Bildkarten geladen (Kartenbilder, nummeriert, Alt-Text „Bildkarte k von 4: …“) – " + JSON.stringify(minis.map((m) => m.w)));
    await next();
    await countIs("Schritt 4 von 6");
    s = await st();
    ok((s.text || "").includes("in die Mitte legen") && s.refs === 1 && s.strip === 4, "Schritt 4 (automatisch): „Bildkarten … in die Mitte legen“ mit dem gelben Verweis und der Leiste der Karten");
    await next();
    await countIs("Schritt 5 von 6");
    s = await st();
    const page1 = await imgOk(ip.locator("#st-body .st-page img"));
    const openA = ip.locator("#st-body a.st-open");
    ok(s.lead === "Austeilen:" && s.text === "„Arbeitsblatt Wasserkreislauf“ austeilen" && s.phase === "3) Arbeitsblatt (15 Min., Einzelarbeit)" && page1.ok && /^blob:/.test(page1.src || "") &&
      page1.alt === "Arbeitsblatt „Arbeitsblatt Wasserkreislauf“, Seite 1" && await openA.getAttribute("href") === "#/lk/datei/" + ab && await openA.getAttribute("target") === "_blank" &&
      (await openA.textContent()).startsWith("„Arbeitsblatt Wasserkreislauf“ öffnen"),
      "Schritt 5 (automatisch): „Austeilen:“ „„Arbeitsblatt Wasserkreislauf“ austeilen“ mit der Miniatur der ersten Seite (blob-URL, " + page1.w + " px breit) und „… öffnen“ (neuer Tab)");
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-automatisch-austeilen-390.png") });
    // Minimieren: zurück zur kompakten Ansicht, die Stelle bleibt auf dem Gerät
    await ip.locator("#st-min").click();
    await stepper.waitFor({ state: "detached", timeout: 10000 });
    const W5a = "Weiter bei Schritt 5 von 6 in „3) Arbeitsblatt“. " + AUTO6;
    const pos = () => ip.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, SL.STEP_POS_PREFIX + G);
    let p = await pos();
    ok(await infoIs(W5a) && await restart.isVisible() && (await restart.textContent()) === SL.STEPS_RESTART_LABEL && await ip.evaluate(() => document.activeElement && document.activeElement.id === "ic-steps-start") &&
      await ip.evaluate(() => scrollY) === 0 && p && p.i === 4 && p.open === false,
      "„" + SL.STEPS_MIN_LABEL + "“: kompakte Ansicht oben, Fokus auf „Unterricht starten“, „" + W5a.slice(0, 50) + " …“, dazu „Von vorn beginnen“; Stelle auf dem Gerät (u.ablauf.…: i " + (p && p.i) + ")");

    /* ======================= b) Ablauf Schritt für Schritt von Claude (Connector) ======================= */
    const tl = (await rpc({ jsonrpc: "2.0", id: Date.now(), method: "tools/list" })).data.result.tools;
    const tS = tl.find((t) => t.name === GS_STEPS_TOOL), tV = tl.find((t) => t.name === "save_verlaufsplan");
    const names = tl.map((t) => t.name);
    ok(!!tS && tS.title === "Ablauf Schritt für Schritt speichern (Grundschule)" && tS.annotations && tS.annotations.destructiveHint === true && tS.inputSchema.properties.schritte.maxItems === 80 &&
      names.indexOf(GS_STEPS_TOOL) === names.indexOf("save_verlaufsplan") + 1 && tV.description.includes(" Zuletzt den „" + GS_STEPS_TITLE + "“ (" + GS_STEPS_TOOL + ")."),
      "tools/list: „" + GS_STEPS_TOOL + "“ direkt nach save_verlaufsplan (destructiveHint, höchstens 80 Schritte); save_verlaufsplan nennt es als letzten Schritt");
    const SEC = "\n## " + GS_STEPS_TITLE + " (zeigt Unterricks nur in „Ich bin jetzt im Unterricht“ → „Unterricht starten“)\n";
    g = await tool("get_lesson", { lesson_id: G });
    ok(g.content[0].text.includes(SEC + "(noch keiner – schreibe ihn mit " + GS_STEPS_TOOL + ", nachdem der Verlaufsplan gespeichert ist; bis dahin zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt, einen Vorlesetext am Stück)"),
      "get_lesson ohne Ablauf: Abschnitt „" + GS_STEPS_TITLE + "“ – noch keiner");
    const gsOf = async () => (await T("GET", "/api/teacher/lessons/" + G)).data.lesson.gsSteps;
    const SCH = SCHRITTE(vor, cards, ab);
    // Fehlerfälle: nichts gespeichert
    const e1 = await tool(GS_STEPS_TOOL, { lesson_id: G, schritte: [{ ...SCH[0], phase: 7 }] });
    const e2 = await tool(GS_STEPS_TOOL, { lesson_id: G, schritte: SCH.map((x, k) => (k === 2 ? { ...x, bildkarte: { file_id: cards, nr: 9 } } : x)) });
    const e3 = await tool(GS_STEPS_TOOL, { lesson_id: G, schritte: [{ art: "austeilen", phase: 3, stichpunkt: 1, text: "Austeilen" }] });
    const e4 = gymLesson ? await tool(GS_STEPS_TOOL, { lesson_id: gymLesson, schritte: [] }) : { isError: true, content: [{ text: "Nur für Sitzungen der Grundschule." }] };
    ok(e1.isError && e1.content[0].text.includes("nichts gespeichert") && e1.content[0].text.includes("Schritt 1: Phase 7 gibt es im Verlaufsplan nicht (dort: 1, 2, 3, 4).") &&
      e2.isError && e2.content[0].text.includes("Schritt 3: Die Bildkarten „Bildkarten – Der Regentropfen.pdf“ haben nur 4 Karten – Karte 9 gibt es nicht.") &&
      e3.isError && e3.content[0].text === "schritte: Schritt 1: Beim Austeilen nennt datei das Material (seine file_id aus get_lesson)." &&
      e4.isError && e4.content[0].text === "Nur für Sitzungen der Grundschule." && (await gsOf()) === null,
      "save_unterrichtsablauf mit Fehlern (Phase fehlt, Karte 9 von 4, austeilen ohne datei, Gymnasium): abgelehnt, nichts gespeichert – " + [e1, e2, e3].map((e) => e.content[0].text.slice(0, 70)).join(" | "));
    g = await tool(GS_STEPS_TOOL, { lesson_id: G, schritte: SCH });
    const SAVED = GS_STEPS_TITLE + " gespeichert: 9 Schritte (4 tun, 4 vorlesen, 1 austeilen) – die Lehrkraft geht ihn in „Ich bin jetzt im Unterricht“ mit „Unterricht starten“ durch; " +
      "„Unterricht hier beenden“ setzt den Zwischenstopp vor die Stelle des gezeigten Schritts.";
    ok(!g.isError && g.content[0].text === SAVED && g.structuredContent.schritte === 9 && JSON.stringify(g.structuredContent.ohne_schritte) === "[]",
      "save_unterrichtsablauf: gespeichert – „" + g.content[0].text.slice(0, 90) + " …“ (ohne Hinweise), structuredContent {schritte: 9, ohne_schritte: []}");
    let gs = await gsOf();
    ok(gs && gs.steps.length === 9 && gs.plan === planFingerprint(P1) && Number.isFinite(gs.at) && JSON.stringify(gs.steps.map((x) => x.k)) === JSON.stringify(["do", "do", "read", "read", "read", "read", "do", "handout", "do"]) &&
      JSON.stringify(gs.steps[2].card) === JSON.stringify({ f: cards, i: 1 }) && gs.steps[2].p === 1 && gs.steps[2].t === READ[0] && gs.steps[7].file === ab,
      "Sitzung (Lehrkraft): lesson.gsSteps mit 9 Schritten, Fingerabdruck des Verlaufsplans und Zeitpunkt; Absätze im Vorlesetext bleiben");
    g = await tool("get_lesson", { lesson_id: G });
    const gl = g.content[0].text;
    ok(gl.includes(SEC + "- Schritt 1 (Phase 1, Stichpunkt 1) tun: " + SCH[0].text + "\n") &&
      gl.includes("\n- Schritt 3 (Phase 2, Stichpunkt 1) vorlesen mit Bildkarte 1 aus „Bildkarten – Der Regentropfen.pdf“, Vorlesetext „Vorlesetext Regentropfen.pdf“: „" + READ[0].replace(/\s+/g, " ") + "“\n") &&
      gl.includes("\n- Schritt 8 (Phase 3, Stichpunkt 1) austeilen „Arbeitsblatt Wasserkreislauf.pdf“: " + SCH[7].text + "\n") && /\n- Schritt 9 \(Phase 4, Stichpunkt 1\) tun: [^\n]+\n\(Stand: \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr\)/.test(gl) &&
      !gl.slice(gl.indexOf(SEC)).split("\n## ")[1].includes("Achtung"),
      "get_lesson: je Schritt eine Zeile (Stelle im Verlaufsplan, Art, Bildkarte, Vorlesetext bzw. Material), „(Stand: …)“, kein Hinweis");
    // nur für die Lehrkraft: nicht in der Antwort von PATCH, nicht in der Elternansicht
    const pr = await T("PATCH", "/api/teacher/lessons/" + G, { homework: "Male einen Regentropfen." });
    const pv = await T("GET", "/api/teacher/lessons/" + G + "/parents");
    ok(pr.status === 200 && pr.data.lesson && pr.data.lesson.gsSteps === undefined && pv.status === 200 && !JSON.stringify(pv.data).includes("Abschlusslied singen") && !JSON.stringify(pv.data).includes("gsSteps"),
      "der Ablauf steht nur in der Sitzung der Lehrkraft: nicht in der Antwort von PATCH, nicht in der Elternansicht");
    // save_verlaufsplan: unverändert → keine Erinnerung (die Erinnerung bei geändertem Plan prüft der Schluss)
    const REMIND = " Der „" + GS_STEPS_TITLE + "“ passt nicht mehr zum neuen Verlaufsplan – schreibe ihn zum Schluss mit " + GS_STEPS_TOOL + " neu.";
    g = await tool("save_verlaufsplan", { lesson_id: G, text: P1 });
    ok(!g.isError && g.content[0].text.startsWith("Verlaufsplan gespeichert") && !g.content[0].text.includes(REMIND.trim()), "save_verlaufsplan mit unverändertem Plan: keine Erinnerung an den Ablauf");

    /* ---- am iPhone: beim Zurückkehren übernimmt die kompakte Ansicht den Ablauf von Claude ---- */
    await ip.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    // die gemerkte Stelle (automatischer Schritt 5 „Arbeitsblatt“, Zeile „- [[pdf:…]]“) findet sich im Ablauf von Claude an derselben Zeile des Plans wieder: Schritt 8
    const C9 = "9 Schritte – Ablauf von Claude.", W5 = "Weiter bei Schritt 5 von 9 in „2) Erzählung“. " + C9, W8 = "Weiter bei Schritt 8 von 9 in „3) Arbeitsblatt“. " + C9;
    ok(await infoIs(W8), "kompakte Ansicht (ohne Neuladen) übernimmt den Ablauf von Claude; die gemerkte Stelle (Austeilen des Arbeitsblatts) bleibt: „" + W8 + "“ (" + (await infoNow()) + ")");
    await restart.click();
    await stepper.waitFor({ timeout: 20000 });
    await countIs("Schritt 1 von 9");
    s = await st();
    ok(s.text === SCH[0].text && s.phase === "1) Ankommen im Sitzkreis (5 Min.)" && s.prev === "true", "„Von vorn beginnen“: Schritt 1 von 9 – der Stichpunkt von Claude");
    await next(); await countIs("Schritt 2 von 9");
    await prev(); await countIs("Schritt 1 von 9");
    s = await st();
    ok(s.text === SCH[0].text && s.active === "st-prev" && s.prev === "true", "„zurück“: wieder Schritt 1, der Fokus bleibt auf „zurück“ (jetzt aria-disabled)");
    await next(); await next();
    await countIs("Schritt 3 von 9");
    s = await st();
    let card = await imgOk(ip.locator("#st-body .st-card img"));
    ok(s.lead === SL.STEP_LEAD.read && s.paras === 2 && s.read === READ[0].replace("\n\n", "") && s.cap === "Bildkarte 1 von 4 jetzt hinlegen" && card.ok &&
      card.alt === "Bildkarte 1 von 4: Bildkarten – Der Regentropfen" && /\/api\/card\//.test(card.src || "") && (s.live || "").startsWith("Schritt 3 von 9 · 2) Erzählung · Lehrkraft liest vor: Es war einmal"),
      "Schritt 3 (Claude): „Lehrkraft liest vor:“, der Abschnitt zur Karte (2 Absätze), daneben Bildkarte 1 als Miniatur („Bildkarte 1 von 4 jetzt hinlegen“, Bild geladen, " + card.w + " px)");
    // erster Schritt der Phase 2: „Unterricht hier beenden“ setzte den Zwischenstopp vor die Überschrift der Phase (von ihr ist nichts geschafft); die
    // Zurück-Taste bei offener Rückfrage schließt nur die Rückfrage – der Ablauf bleibt offen, nichts gespeichert
    const endModal = ip.locator(".modal", { hasText: "Unterricht hier beenden?" });
    await ip.locator("#st-end").click();
    await endModal.waitFor({ timeout: 10000 });
    const head3 = await endModal.locator(".body p").textContent();
    await ip.evaluate(() => history.back());
    await endModal.waitFor({ state: "detached", timeout: 10000 });
    ok(head3 === "Der Zwischenstopp kommt im Verlaufsplan vor „2) Erzählung (15 Min., Sitzkreis)“. Dieser Schritt und alles danach gelten als nicht geschafft – in der nächsten " +
      "Stunde geht es hier weiter. Eltern sehen nur das Material bis dorthin. Die Zeile mit diesem Schritt umfasst die Schritte 3 bis 6 – sie gilt ganz als nicht geschafft." &&
      await stepper.isVisible() && (await st()).count === "Schritt 3 von 9" && !(await T("GET", "/api/teacher/lessons/" + G)).data.lesson.portal.includes(STOP_LINE),
      "erster Vorlese-Schritt (zugleich erster Schritt der Phase): Zwischenstopp vor der Überschrift „2) Erzählung …“ ohne Vermerk, die Zeile mit den Schritten 3 bis 6 gilt " +
      "ganz als nicht geschafft; Zurück-Taste bei offener Rückfrage schließt nur sie, " +
      "der Ablauf bleibt bei Schritt 3, nichts eingetragen („" + head3 + "“)");
    // Pfeiltaste (ohne Umschalttaste)
    await ip.keyboard.press("ArrowRight");
    await countIs("Schritt 4 von 9");
    s = await st(); card = await imgOk(ip.locator("#st-body .st-card img"));
    ok(s.read === READ[1] && s.cap === "Bildkarte 2 von 4 jetzt hinlegen" && card.ok, "Pfeiltaste rechts: Schritt 4 – Abschnitt und Bildkarte 2");
    // Hochformat und Querformat: ohne seitliches Schieben, Knöpfe ≥ 56 px (quer alle in einer Zeile) – hell und dunkel
    const geo = () => ip.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const a = r("#st-prev"), b = r("#st-next"), e = r("#st-end"), m = r("#st-min");
      return { prev: [a.left, a.top, a.width, a.height, a.bottom], next: [b.left, b.top, b.width, b.height, b.bottom], end: [e.left, e.top, e.width, e.height, e.bottom], min: m.height, vw: innerWidth, vh: innerHeight }; });
    let gm1 = await geo(), hi = (await horizontalIssues(ip)).issues;
    ok(!hi.length && gm1.prev[0] < gm1.next[0] && gm1.prev[3] >= 56 && gm1.next[3] >= 56 && Math.abs(gm1.prev[2] - gm1.next[2]) < 2 && Math.abs(gm1.prev[1] - gm1.next[1]) < 2 &&
      gm1.end[2] >= gm1.vw - 40 && gm1.end[3] >= 44 && gm1.end[4] <= gm1.prev[1] && gm1.min >= 44 && gm1.next[4] <= gm1.vh,
      "Hochformat 390 × 844: „zurück“ links, „weiter“ rechts (je halb so breit, " + Math.round(gm1.next[3]) + " px hoch), darüber „Unterricht hier beenden“ über die volle Breite, alles im Bild, ohne seitliches Schieben" +
      (hi.length ? " – " + JSON.stringify(hi).slice(0, 200) : ""));
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-vorlesen-390.png") });
    await ip.emulateMedia({ colorScheme: "dark" }); await sleep(200);
    const dk = await ip.evaluate(() => ({ bg: getComputedStyle(document.querySelector("#stepper")).backgroundColor, fg: getComputedStyle(document.querySelector("#st-body .st-read")).color }));
    ok(dk.bg === "rgb(11, 17, 30)" && dk.fg === "rgb(232, 237, 246)", "dunkel: Ebene auf der Leuchtfläche des Projektors (#0b111e), Vorlesetext hell (#e8edf6) – " + JSON.stringify(dk));
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-vorlesen-390-dunkel.png") });
    await ip.emulateMedia({ colorScheme: "light" });
    await ip.setViewportSize({ width: 844, height: 390 }); await sleep(250);
    gm1 = await geo(); hi = (await horizontalIssues(ip)).issues;
    ok(!hi.length && Math.abs(gm1.end[1] - gm1.prev[1]) < 2 && Math.abs(gm1.prev[1] - gm1.next[1]) < 2 && gm1.end[0] < gm1.prev[0] && gm1.prev[0] < gm1.next[0] && gm1.next[4] <= gm1.vh && gm1.prev[3] >= 44,
      "Querformat 844 × 390: „Unterricht hier beenden“, „zurück“ und „weiter“ in einer Zeile unten, alles im Bild, ohne seitliches Schieben" + (hi.length ? " – " + JSON.stringify(hi).slice(0, 200) : ""));
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-vorlesen-quer-844.png") });
    await ip.setViewportSize({ width: 390, height: 844 }); await sleep(150);
    // weiter bis zum Austeilen (Schritt 8)
    for (const n of [5, 6, 7, 8]) { await next(); await countIs("Schritt " + n + " von 9"); }
    s = await st();
    const page8 = await imgOk(ip.locator("#st-body .st-page img"));
    ok(s.lead === "Austeilen:" && s.text === SCH[7].text && page8.ok && /^blob:/.test(page8.src || "") && page8.alt === "Arbeitsblatt „Arbeitsblatt Wasserkreislauf“, Seite 1" &&
      await ip.locator("#st-body a.st-open").getAttribute("href") === "#/lk/datei/" + ab,
      "Schritt 8 (Claude): „Austeilen:“ mit dem Text von Claude und der Miniatur des Arbeitsblatts (blob-URL, " + page8.w + " px)");
    hi = (await horizontalIssues(ip)).issues;
    ok(!hi.length, "Austeilen im Hochformat: ohne seitliches Schieben" + (hi.length ? " – " + JSON.stringify(hi).slice(0, 200) : ""));
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-austeilen-390.png") });
    await ip.emulateMedia({ colorScheme: "dark" }); await sleep(200);
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-austeilen-390-dunkel.png") });
    await ip.emulateMedia({ colorScheme: "light" });
    await ip.setViewportSize({ width: 844, height: 390 }); await sleep(250);
    hi = (await horizontalIssues(ip)).issues;
    ok(!hi.length, "Austeilen im Querformat: ohne seitliches Schieben" + (hi.length ? " – " + JSON.stringify(hi).slice(0, 200) : ""));
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-austeilen-quer-844.png") });
    await ip.setViewportSize({ width: 390, height: 844 }); await sleep(150);
    // zurück zu Bildkarte 3 (mitten im Vorlesen), minimieren und wieder aufrufen
    for (const n of [7, 6, 5]) { await ip.keyboard.press("ArrowLeft"); await countIs("Schritt " + n + " von 9"); }
    s = await st();
    ok(s.cap === "Bildkarte 3 von 4 jetzt hinlegen" && s.read === READ[2], "Pfeiltaste links: zurück zu Schritt 5 – Bildkarte 3");
    await ip.locator("#st-min").click();
    await stepper.waitFor({ state: "detached", timeout: 10000 });
    p = await pos();
    ok(await infoIs(W5) && await ip.evaluate(() => document.activeElement && document.activeElement.id === "ic-steps-start") && p && p.i === 4 && p.open === false,
      "minimiert: „" + W5 + "“ – Fokus auf dem grünen Knopf");
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-minimiert-390.png") });
    await go.click();
    await stepper.waitFor({ timeout: 20000 });
    ok(await countIs("Schritt 5 von 9") && (await st()).cap === "Bildkarte 3 von 4 jetzt hinlegen", "wieder „Unterricht starten“: an derselben Stelle (Schritt 5, Bildkarte 3)");
    // Neuladen: der Ablauf war offen – er öffnet sich an derselben Stelle wieder
    await ip.reload();
    await stepper.waitFor({ timeout: 30000 });
    ok(await countIs("Schritt 5 von 9") && (await st()).cap === "Bildkarte 3 von 4 jetzt hinlegen" && await view.count() === 1, "Seite neu geladen: die kompakte Ansicht und der offene Ablauf kommen wieder – Schritt 5 (Stelle auf dem Gerät)");

    /* ---- „Unterricht hier beenden“ mitten im Vorlesen (Bildkarte 3): Zwischenstopp mit dem Vermerk „weiter bei Bildkarte 3“ – vor der Überschrift, denn die
       Vorlesezeile ist die erste Inhaltszeile der Phase (Entscheidung der Lehrkraft vom 30.11.2026) ---- */
    const NOTE = "weiter bei Bildkarte 3", STOP_NOTE = STOP_LINE + " – " + NOTE;
    const NOTE_TEXT = "Vermerk am Zwischenstopp: „" + NOTE + "“ – die Geschichte wurde bis vor Bildkarte 3 vorgelesen; setze dort fort.";
    await ip.locator("#st-end").click();
    await endModal.waitFor({ timeout: 10000 });
    const endText = await endModal.locator(".body p").textContent();
    ok(endText === "Der Zwischenstopp kommt im Verlaufsplan vor „2) Erzählung (15 Min., Sitzkreis)“ – mit dem Vermerk „" + NOTE + "“: In der nächsten Stunde geht es mit Bildkarte 3 " +
      "weiter. Dieser Schritt und alles danach gelten als nicht geschafft. Eltern sehen nur das Material bis dorthin." && await endModal.getByRole("button", { name: "Weiter unterrichten" }).count() === 1,
      "Rückfrage „Unterricht hier beenden?“ bei Bildkarte 3: Zwischenstopp vor „2) Erzählung …“ mit dem Vermerk „" + NOTE + "“ – in der nächsten Stunde geht es mit Bildkarte 3 weiter (" + endText + ")");
    await endModal.getByRole("button", { name: "Weiter unterrichten" }).click();
    await endModal.waitFor({ state: "detached", timeout: 10000 });
    ok(await stepper.isVisible() && (await st()).count === "Schritt 5 von 9" && !(await T("GET", "/api/teacher/lessons/" + G)).data.lesson.portal.includes(STOP_LINE), "„Weiter unterrichten“: nichts eingetragen, der Ablauf bleibt bei Schritt 5");
    await ip.locator("#st-end").click();
    await endModal.waitFor({ timeout: 10000 });
    await endModal.getByRole("button", { name: SL.STEPS_END_LABEL, exact: true }).click();
    await stepper.waitFor({ state: "detached", timeout: 10000 });
    let saved = "";
    for (let i = 0; i < 40 && !saved.includes(STOP_LINE); i++) { await sleep(250); saved = (await T("GET", "/api/teacher/lessons/" + G)).data.lesson.portal; }
    const ls = saved.split("\n"), k = ls.findIndex((x) => x.startsWith(STOP_LINE));
    ok(k > 0 && ls[k] === STOP_NOTE && ls[k - 1] === "- Kerze anzünden" && ls[k + 1] === "**2) Erzählung (15 Min., Sitzkreis)**" && ls[k + 2] === "- __Lehrkraft liest [[pdf:" + vor + "|Vorlesetext]] vor.__" &&
      saved.split(STOP_LINE).length === 2 && saved.replace(STOP_NOTE + "\n", "") === P1,
      "„Unterricht hier beenden“ (Schritt 5, Bildkarte 3): gespeichert – „" + STOP_NOTE + "“ direkt vor „2) Erzählung …“, sonst ist der Verlaufsplan unverändert (" + JSON.stringify(ls.slice(k - 1, k + 2)) + ")");
    await ip.locator("#ic-plan .stopfield").waitFor({ timeout: 15000 });
    const tab = await ip.locator("#ic-plan .stopfield").first().evaluate((e) => ({ text: e.textContent.replace(/\s+/g, " ").trim(), note: (e.querySelector(".stopnote") || {}).textContent || null }));
    ok(tab.text === "Zwischenstopp – bis hierher geschafft, " + NOTE && tab.note === NOTE,
      "kompakte Ansicht: Reiter „Zwischenstopp – bis hierher geschafft, " + NOTE + "“ (Vermerk als span.stopnote) – " + JSON.stringify(tab));
    // Claude: get_lesson der Sitzung nennt den Vermerk; die nächste Stunde (get_lesson und Prompt „Stunde mit Claude planen“) knüpft bei Bildkarte 3 an
    const gl1 = (await tool("get_lesson", { lesson_id: G })).content[0].text, gl2 = G2 ? (await tool("get_lesson", { lesson_id: G2 })).content[0].text : "";
    ok(gl1.includes("(„" + STOP_LINE + "“ hat die Lehrkraft gesetzt: bis dorthin wurde die Stunde geschafft, alles danach ist noch offen. " + NOTE_TEXT + ")") &&
      gl1.includes(STOP_NOTE) && gl2.includes("Nicht geschafft (nach dem Zwischenstopp):") && gl2.includes("**2) Erzählung (15 Min., Sitzkreis)**") && gl2.includes(NOTE_TEXT),
      "get_lesson: die Sitzung nennt den Vermerk, die nächste Sitzung den nicht geschafften Teil ab „2) Erzählung …“ und „" + NOTE_TEXT + "“");
    if (G2) {
      await tp.goto(BASE + "/#/lk/s/" + G2);
      await tp.getByRole("button", { name: /^Stunde mit Claude (planen|ändern)$/ }).click();
      const gm2 = tp.locator(".modal", { hasText: "Welches Sprachmodell?" });
      await gm2.waitFor();
      await gm2.getByRole("button", { name: "Prompt kopieren" }).click();
      let gp2 = "";
      for (let i = 0; i < 40 && !gp2.includes(G2); i++) { if (i) await tp.waitForTimeout(250); gp2 = await tp.evaluate(() => navigator.clipboard.readText()); }
      await gm2.getByRole("button", { name: "Schließen", exact: true }).getByText("Schließen").click();
      ok(gp2.includes("Nicht geschafft (nach dem Zwischenstopp):\n<<<\n**2) Erzählung (15 Min., Sitzkreis)**") && gp2.includes(">>>\n" + NOTE_TEXT + "\n"),
        "Prompt „Stunde mit Claude planen“ der nächsten Stunde: nach dem nicht geschafften Teil „" + NOTE_TEXT + "“");
      await tp.goto(BASE + "/#/lk");
    }
    ok(await infoIs(W5) && !(await ip.evaluate(() => document.documentElement.classList.contains("st-open"))),
      "danach die kompakte Ansicht mit dem Zwischenstopp im Verlaufsplan; der Ablauf von Claude gilt weiter (ein Zwischenstopp ändert ihn nicht): „" + W5 + "“ (" + (await infoNow()) + ")");
    await sleep(300);
    const fEnd = await ip.evaluate(() => { const a = document.activeElement; return a ? a.tagName + (a.id ? "#" + a.id : "") + "." + a.className + " „" + (a.textContent || "").trim().slice(0, 40) + "“" : "–"; });
    ok(fEnd.startsWith("BUTTON#ic-steps-start"), "… der Fokus steht danach auf „Unterricht starten“ (" + fEnd + ")");
    await go.click();
    await stepper.waitFor({ timeout: 20000 });
    await countIs("Schritt 5 von 9");
    s = await st();
    const badge = await ip.locator("#st-after").textContent();
    await ip.keyboard.press("Home"); await countIs("Schritt 1 von 9");
    const s1 = await st();
    ok(s.after && badge === SL.STEPS_AFTER_STOP && !s1.after, "wieder geöffnet: Schritt 5 trägt „" + SL.STEPS_AFTER_STOP + "“, Schritt 1 (vor dem Zwischenstopp) nicht");
    // Endbildschirm: nach dem letzten Schritt – „Unterricht hier beenden“ entfernt den Zwischenstopp (alles geschafft)
    await ip.keyboard.press("End"); await countIs("Schritt 9 von 9");
    await next();
    await countIs("Ende – alle 9 Schritte geschafft");
    s = await st();
    ok(s.done === SL.STEPS_DONE_TEXT && s.next === "true" && s.prev === "false" && s.bar === "100%" && s.phase === null, "Endbildschirm: „" + SL.STEPS_DONE_TEXT + "“, „weiter“ gesperrt (aria-disabled), Fortschritt 100 %");
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-ende-390.png") });
    await ip.locator("#st-end").click();
    await endModal.waitFor({ timeout: 10000 });
    const allText = await endModal.locator(".body p").textContent();
    await endModal.getByRole("button", { name: SL.STEPS_END_LABEL, exact: true }).click();
    await stepper.waitFor({ state: "detached", timeout: 10000 });
    for (let i = 0; i < 40 && saved.includes(STOP_LINE); i++) { await sleep(250); saved = (await T("GET", "/api/teacher/lessons/" + G)).data.lesson.portal; }   // (samt Vermerk)
    ok(allText === SL.STEPS_END_ALL && saved === P1, "am Ende „Unterricht hier beenden“: „" + SL.STEPS_END_ALL + "“ – der Zwischenstopp ist wieder entfernt");
    await sleep(300);
    const fAll = await ip.evaluate(() => { const a = document.activeElement; return a ? a.tagName + (a.id ? "#" + a.id : "") + " „" + (a.textContent || "").trim().slice(0, 40) + "“" : "–"; });
    ok(fAll.startsWith("BUTTON#ic-steps-start"), "… auch hier (Ablauf mit dem grünen Knopf geöffnet) steht der Fokus danach auf „Unterricht starten“ (" + fAll + ")");

    /* ---- veraltete Liste: Claude ändert den Verlaufsplan – automatisch jede Zeile ein Schritt, Erinnerung in save_verlaufsplan und get_lesson ---- */
    const P2 = PLAN(vor, cards, ab, "- Gebet sprechen");
    g = await tool("save_verlaufsplan", { lesson_id: G, text: P2 });
    ok(!g.isError && g.content[0].text.includes(REMIND), "save_verlaufsplan mit geändertem Plan: „" + REMIND.trim() + "“");
    await ip.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    const STALE = "Zuletzt am Ende des Ablaufs. 7 Schritte – automatisch aus dem Verlaufsplan (jede Zeile ein Schritt) – der Ablauf von Claude passt nicht mehr zum geänderten Verlaufsplan.";
    ok(await infoIs(STALE), "kompakte Ansicht (ohne Neuladen): „" + STALE + "“ (" + (await infoNow()) + ")");
    g = await tool("get_lesson", { lesson_id: G });
    ok(g.content[0].text.includes("Achtung: Der Verlaufsplan wurde danach geändert – Unterricks zeigt solange jede Zeile des Verlaufsplans als eigenen Schritt. Schreibe den Ablauf mit " + GS_STEPS_TOOL + " neu, wenn du die Planung überarbeitest."),
      "get_lesson: „Achtung: Der Verlaufsplan wurde danach geändert …“");
    await go.click();
    await stepper.waitFor({ timeout: 20000 });
    ok(await countIs("Ende – alle 7 Schritte geschafft"), "„Unterricht starten“ nach dem geänderten Plan: die 7 automatischen Schritte, gemerkt am Ende (" + (await st()).count + ")");
    await ip.keyboard.press("Escape");
    await stepper.waitFor({ state: "detached", timeout: 10000 });
    ok(await ip.evaluate(() => document.activeElement && document.activeElement.id === "ic-steps-start"), "Escape minimiert (Fokus auf „Unterricht starten“)");
    // dunkel: der grüne Knopf (#5fd39a mit dunkler Schrift)
    await ip.emulateMedia({ colorScheme: "dark" }); await sleep(200);
    gb = await goStyle();
    ok(gb.bg === "rgb(95, 211, 154)" && gb.fg === "rgb(11, 17, 30)", "dunkel: „Unterricht starten“ in #5fd39a mit Schrift #0b111e (" + gb.bg + " / " + gb.fg + ")");
    await ip.screenshot({ ...SHOT, path: join(OUT, "unterricht-starten-kompakt-390-dunkel.png") });
    await ip.emulateMedia({ colorScheme: "light" });
    // [] löscht den Ablauf
    g = await tool(GS_STEPS_TOOL, { lesson_id: G, schritte: [] });
    ok(!g.isError && g.content[0].text === GS_STEPS_TITLE + " gelöscht – Unterricks zeigt jede Zeile des Verlaufsplans als eigenen Schritt." && (await gsOf()) === null, "save_unterrichtsablauf mit []: gelöscht");
  } catch (e) {
    ok(false, "Unterricht starten: abgebrochen – " + String((e && e.stack) || e).slice(0, 600));
  } finally {
    if (ic) await ic.close().catch(() => {});
    await tp.goto(BASE + "/#/lk").catch(() => {});
    for (const x of made) { for (const l of x.ls) await T("DELETE", "/api/teacher/lessons/" + l); await T("DELETE", "/api/teacher/units/" + x.u); }
    if (made.length) ok((await Promise.all(made[0].ls.map((l) => T("GET", "/api/teacher/lessons/" + l)))).every((r) => r.status === 404) && (await T("GET", "/api/teacher/units/" + made[0].u)).status === 404,
      "Test-Sitzungen und -Einheit wieder gelöscht");
  }
}
