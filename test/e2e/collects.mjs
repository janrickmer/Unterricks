// collects.mjs – End-to-End-Prüfung von Nachtrag 54: Wortwolke und Textbündel in der Live-Präsentation. Die Lehrkraft lädt eine Präsentation hoch, deren
// Folie 2 eine Wortwolke und Folie 3 ein Textbündel sammelt (unsichtbare Zeilen „Unterricks-Wortwolke: … | 2“ und „Unterricks-Textbündel: … | 1“), prüft beide auf
// der Sitzungsseite („Wortwolken- und Textbündelfolien“) und ändert dort die Höchstzahl der Wortwolke auf 3. Dann präsentiert sie an einem zweiten Gerät mit
// Beamerfenster; zwei Schülergeräte (iPad, Handy) schicken Begriffe bzw. kurze Texte – je Gerät höchstens so viele wie erlaubt, gleiche Begriffe zählen zusammen,
// denselben Begriff schickt ein Gerät nicht zweimal. Vor dem Beamerfenster (nur ein Bildschirm, z. B. ein gespiegeltes iPad) stehen die Einträge erst nach bewusstem
// Aufklappen da, „Einträge zeigen“ zeigt sie groß über der Folie, ein ausgeblendeter steht in der Liste ohne seinen Text. Die Lehrkraft zeigt die Einträge am Beamer
// (häufigere größer, gleich häufige gleich groß), blendet einen aus, sperrt die Eingabe und erlaubt sie wieder – bei der Wortwolke und beim Textbündel. Mit der
// nächsten Folie endet die Sammlung – ganz unten bei den Schüler:innen erscheint das Ergebnis ohne Neuladen;
// zurückgeblättert bleibt sie beendet, bis „Wieder öffnen“. Danach: Stand auf der Sitzungsseite (Ausblenden, Einblenden, „Ergebnis löschen“) und „Präsentation für
// alle beenden“. Nachtrag 68, Änderung 1: „Einträge für alle sichtbar machen“ – die Wolke erscheint ohne Neuladen auch auf iPad und Handy und wächst dort live
// (ohne ausgeblendete Einträge), „Einträge auf den Schülergeräten verbergen“ nimmt sie dort wieder weg. Eigener Kurs PoWi 8D mit einer Sitzung weit in der Zukunft
// (danach gelöscht). Bildschirmfotos in OUT („wortwolke-*.png“, „sichtbar-wortwolke-*.png“). Frei erfundene Inhalte.
// ctx = {browser, tp (Seite der Lehrkraft, angemeldet), BASE, T (Fetch mit Anmeldung), ok, OUT, SHOT, horizontalIssues, devices, watch}
import { join } from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { studentEnter } from "./student.mjs";

const Q1 = "Was fällt dir zum Begriff Demokratie ein?", Q2 = "Was nimmst du aus der heutigen Stunde mit?";
// Kurztexte (T1 mit Zeilenumbruch – er bleibt bis ganz unten erhalten)
const T1 = "Wählen ab 16 finde ich fair.\nJugendliche sind von vielen Entscheidungen betroffen.";
const T2 = "Ich bin noch unsicher, ob ich schon wählen möchte.";
const T3 = "Demokratie heißt auch: andere Meinungen aushalten.";

/* Präsentation mit vier Folien: Folie 2 Wortwolke, Folie 3 Textbündel – Fragestellung und Aufforderung sichtbar, dazu die unsichtbare Zeile (klein, in der Farbe
   des Hintergrunds) und auf jeder Folie die Zeile mit der Phase (darf die Zeile der Sammlung nicht stören) */
async function collectDeck(marks) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.HelveticaBold), reg = await d.embedFont(StandardFonts.Helvetica), bg = rgb(0.1, 0.27, 0.24), white = rgb(1, 1, 1);
  const pages = [["Demokratie leben"], [Q1, "Schicke in Unterricks bis zu 2 Begriffe – unter der Präsentation."], [Q2, "Schreibe in Unterricks einen kurzen Text – unter der Präsentation."],
    ["Besprechung der Ergebnisse"]];
  pages.forEach((lines, i) => {
    const p = d.addPage([960, 540]);
    p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: bg });
    lines.forEach((t, k) => p.drawText(t, { x: 60, y: 440 - k * 62, size: k === 0 ? 30 : 22, font: k === 0 ? f : reg, color: white }));
    if (marks[i]) p.drawText(marks[i], { x: 20, y: 8, size: 2, font: reg, color: bg });
    p.drawText("Unterricks-Phase: " + (i + 1), { x: 20, y: 3, size: 2, font: reg, color: bg });
  });
  return Buffer.from(await d.save());
}

export async function collectsE2E({ browser, tp, BASE, T, ok, OUT, SHOT, horizontalIssues, devices, watch = () => {} }) {
  const { berlinToday, addDays } = await import("../../public/shared.js");
  const C = await import("../../public/collects.js");
  const { COLLECTS_HINT, COLLECTS_TITLE, COLLECT_STATUS_HINT, collectResetText, collectResetDone, collectUploadNote } = await import("../../public/collectpanel.js");
  const S = C.COLLECT_STUDENT, E = C.COLLECT_ERRORS;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let d0 = addDays(berlinToday(), 53);
  while ([0, 6].includes(new Date(d0 + "T12:00:00Z").getUTCDay())) d0 = addDays(d0, 1);
  const wd = new Date(d0 + "T12:00:00Z").getUTCDay();
  const u = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "8D", title: "Demokratie leben (Wortwolke)", params: { start: d0, end: d0, weekdays: [{ day: wd, minutes: 45, time: "11:00" }] } })).data.unit;
  // Nachtrag 54 (Prüfbefund): Aufräumen auch nach einem Fehler – offene Kontexte (Schülergeräte, Präsentation samt Beamerfenster) schließen, Sitzung und Einheit
  // löschen (das Löschen der Sitzung beendet auch ihre Live-Präsentation); ein Fehler im Ablauf geht danach unverändert weiter nach oben
  let A = null, c1 = null, c2 = null, pc = null, bw = null;
  try {
    await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: "Demokratie leben (Wortwolke)", lernaufgabe: "Plakat" }, rows: [{ stundenfrage: "Was bedeutet Demokratie für uns?", ablauf: ["Wortwolke", "Textbündel"], date: d0, time: "11:00", minutes: 45 }] });
    const ls = (await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons;
    A = ls.find((l) => l.date === d0) || ls[0];
    ok(!!A, "Kurs PoWi 8D: eine Sitzung (" + d0 + ", 11:00, 45 Minuten)");

    /* ---- Präsentation hochladen: beide unsichtbaren Zeilen erkannt – Meldung, Plaketten an den Vorschaubildern, Feld „Wortwolken- und Textbündelfolien“ ---- */
    await tp.goto(BASE + "/#/lk/s/" + A.id);
    const presCard = tp.locator("section.card", { hasText: "Präsentation für den Unterricht" });
    await presCard.waitFor({ timeout: 15000 });
    await tp.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
    const marks = [null, C.collectMarkLine({ kind: "cloud", q: Q1, max: 2 }), C.collectMarkLine({ kind: "texts", q: Q2, max: 1 }), null];
    await presCard.locator("input[type=file]").first().setInputFiles({ name: "Demokratie.pdf", mimeType: "application/pdf", buffer: await collectDeck(marks) });
    const toast = tp.locator(".toast", { hasText: "Präsentation bereit (4 Folien)." });
    await toast.waitFor({ timeout: 60000 });
    const NOTE = " Im Unterricht sammelt Unterricks auf Folie 2 eine Wortwolke und auf Folie 3 ein Textbündel (siehe „Wortwolken- und Textbündelfolien“).";
    ok(collectUploadNote([{ n: 2, kind: "cloud" }, { n: 3, kind: "texts" }]) === NOTE && (await toast.textContent()).includes(NOTE),
      "Hochladen: „Im Unterricht sammelt Unterricks auf Folie 2 eine Wortwolke und auf Folie 3 ein Textbündel (siehe „Wortwolken- und Textbündelfolien“).“");
    let pf = (await T("GET", "/api/teacher/lessons/" + A.id)).data.files.find((f) => f.area === "presentation");
    ok(JSON.stringify(pf.collects) === JSON.stringify({ pdf: [{ n: 2, kind: "cloud", q: Q1, max: 2 }, { n: 3, kind: "texts", q: Q2, max: 1 }], hand: null }),
      "beide unsichtbaren Zeilen erkannt: Folie 2 Wortwolke (höchstens 2 Begriffe), Folie 3 Textbündel (höchstens 1 Text) – Fragestellungen wörtlich" + (pf.collects ? "" : " (fehlt: " + JSON.stringify(pf).slice(0, 200) + ")"));
    const K1 = C.collectKey(pf.id, 2), K2 = C.collectKey(pf.id, 3);
    await tp.reload();
    const box = tp.locator("details#collects");
    await box.waitFor({ timeout: 15000 });
    const thumbLabel = async (n) => (await tp.locator('figure.thumb[data-n="' + n + '"]').getAttribute("aria-label")) || "";
    ok((await box.locator("summary").textContent()) === COLLECTS_TITLE + " – aus der PDF: Wortwolke auf Folie 2, Textbündel auf Folie 3"
      && (await tp.locator('figure.thumb[data-n="2"] .badge.collect').textContent()) === "Wortwolke" && (await tp.locator('figure.thumb[data-n="3"] .badge.collect').textContent()) === "Textbündel"
      && await tp.locator(".thumb .badge.collect").count() === 2
      && (await thumbLabel(2)).includes(" – Wortwolkenfolie: live schicken die Schüler:innen hier Begriffe („" + Q1 + "“)")
      && (await thumbLabel(3)).includes(" – Textbündelfolie: live schicken die Schüler:innen hier kurze Texte („" + Q2 + "“)"),
      "Sitzungsseite: Feld „Wortwolken- und Textbündelfolien – aus der PDF: Wortwolke auf Folie 2, Textbündel auf Folie 3“, Plaketten „Wortwolke“ und „Textbündel“ an den Vorschaubildern (mit Fragestellung im Namen)");
    await box.locator("summary").click();
    const rows = box.locator("fieldset.collectrow");
    await rows.nth(1).waitFor({ timeout: 10000 });
    await box.locator(".collectstatus-list", { hasText: "Noch keine Wortwolke und kein Textbündel in dieser Sitzung." }).waitFor({ timeout: 10000 });
    const rowVals = async (r) => [await r.locator("legend").textContent(), await r.locator("select").nth(0).inputValue(), await r.locator("select").nth(1).inputValue(),
      await r.locator("select").nth(2).inputValue(), (await r.locator("select").nth(2).locator("option:checked").textContent()), await r.locator(".col-q input").inputValue()].join("|");
    ok(await rows.count() === 2 && await rowVals(rows.nth(0)) === ["Wortwolke 1", "2", "cloud", "2", "2 Begriffe", Q1].join("|") && await rowVals(rows.nth(1)) === ["Textbündel 1", "3", "texts", "1", "1 Text", Q2].join("|")
      && JSON.stringify(await box.locator(".collectbody > p.hint").allTextContents()) === JSON.stringify([...COLLECTS_HINT, COLLECT_STATUS_HINT]),
      "aufgeklappt: Hinweise; je Sammlung Folie, Art, Höchstzahl („2 Begriffe“ bzw. „1 Text“) und Fragestellung; Stand: „Noch keine Wortwolke und kein Textbündel in dieser Sitzung.“");
    // von Hand: Fragestellung leer → Meldung am Feld; dann die Höchstzahl der Wortwolke auf 3 und speichern
    const q0 = rows.nth(0).locator(".col-q input");
    await q0.fill("");
    await box.getByRole("button", { name: "Wortwolken und Textbündel speichern" }).click();
    ok((await box.locator("#collect-edit-err").textContent()) === "Wortwolke 1: Bitte die Fragestellung eingeben." && await tp.evaluate(() => !!document.activeElement && /^col-q-/.test(document.activeElement.id)),
      "Fragestellung leer: Meldung „Wortwolke 1: Bitte die Fragestellung eingeben.“, Fokus im Feld – nichts gespeichert");
    await q0.fill(Q1);
    await rows.nth(0).locator("select").nth(2).selectOption("3");
    await box.getByRole("button", { name: "Wortwolken und Textbündel speichern" }).click();
    await box.locator('.save-state[data-state="ok"]', { hasText: "Gespeichert – Unterricks folgt jetzt Ihren Wortwolken- und Textbündelfolien." }).waitFor({ timeout: 10000 });
    pf = (await T("GET", "/api/teacher/lessons/" + A.id)).data.files.find((f) => f.area === "presentation");
    ok(JSON.stringify(pf.collects.hand) === JSON.stringify([{ n: 2, kind: "cloud", q: Q1, max: 3 }, { n: 3, kind: "texts", q: Q2, max: 1 }]) && pf.collects.pdf.length === 2
      && (await box.locator("summary").textContent()) === COLLECTS_TITLE + " – von Ihnen festgelegt: Wortwolke auf Folie 2, Textbündel auf Folie 3"
      && await box.getByRole("button", { name: "Wortwolken und Textbündel aus der PDF übernehmen" }).isVisible(),
      "Höchstzahl der Wortwolke auf „3 Begriffe“ geändert und gespeichert – „von Ihnen festgelegt“, die Angaben der PDF bleiben daneben (Knopf „… aus der PDF übernehmen“)");
    await box.scrollIntoViewIfNeeded(); await box.screenshot({ ...SHOT, path: join(OUT, "wortwolke-sitzungsseite.png") });

    /* ---- zwei Schülergeräte (iPad und Handy) öffnen die Sitzung ---- */
    const join1 = async (ctx, who) => {
      const sp = await ctx.newPage(); watch(sp, who);
      await studentEnter(sp, BASE, A.code, { subject: "Politik und Wirtschaft", klass: "8D" });
      await sp.locator("section.live").waitFor({ timeout: 15000 });
      return sp;
    };
    c1 = await browser.newContext({ ...devices["iPad (gen 7)"] }); c2 = await browser.newContext({ ...devices["iPhone 13"] });
    const s1 = await join1(c1, "Schüler:in 1 (Nachtrag 54)"), s2 = await join1(c2, "Schüler:in 2 (Nachtrag 54)");
    const tok1 = await s1.evaluate(() => localStorage.getItem("u.stoken")), tok2 = await s2.evaluate(() => localStorage.getItem("u.stoken"));
    const addApi = (tok, k, text) => fetch(BASE + "/api/student/lessons/" + A.id + "/collect", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ k, text }) })
      .then(async (x) => ({ status: x.status, data: await x.json().catch(() => null) }));
    const studentData = (tok) => fetch(BASE + "/api/student/lessons/" + A.id, { headers: { Authorization: "Bearer " + tok } }).then((x) => x.json());
    const is409 = (r, code, text) => r.status === 409 && !!r.data && r.data.code === "collect_" + code && r.data.error === text;
    let posts1 = 0;   // Einträge, die das iPad wirklich an den Server schickt
    s1.on("request", (x) => { if (x.method() === "POST" && new URL(x.url()).pathname === "/api/student/lessons/" + A.id + "/collect") posts1++; });
    const blur = (p) => p.evaluate(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); });
    // Schriftgrößen einer Wortwolke (in einem Zug gelesen): je Begriff Zahl, --s und die berechnete Schriftgröße
    const cloudOf = (page, scope) => page.evaluate((sel) => [...document.querySelectorAll(sel + " li.cloud-w")].map((li) => ({ t: li.querySelector(".cw-t").textContent, c: Number(li.dataset.c),
      s: li.style.getPropertyValue("--s").trim(), px: parseFloat(getComputedStyle(li).fontSize) })), scope);
    const sizesOk = (xs, big, smalls) => {
      const by = Object.fromEntries(xs.map((x) => [x.t, x])), b = by[big], sm = smalls.map((t) => by[t]);
      return !!b && sm.every(Boolean) && sm.every((x) => Math.abs(x.px - sm[0].px) < 0.05 && x.s === sm[0].s) && b.px > sm[0].px * 1.5;
    };
    const sizesText = (xs) => xs.map((x) => x.t + " " + x.c + "× " + x.px.toFixed(1) + " px").join(", ");
    ok(await s1.locator(".collectbox").count() === 0 && await s1.locator(".collectresbox").count() === 0, "Schüler:in vor der Präsentation: weder eine Eingabe noch ein Ergebnis „Wortwolke“/„Textbündel“");
    let r = await addApi(tok1, K1, "Wahlrecht");
    ok(is409(r, "not_open", E.not_open), "ohne Live-Präsentation nimmt der Server keinen Begriff an (409 „Gerade wird nichts gesammelt …“)");

    /* ---- Lehrkraft präsentiert (zweites Gerät, Laptop mit Beamer als erweitertem Bildschirm) ---- */
    const tStore = await tp.evaluate(() => JSON.stringify(localStorage));
    pc = await browser.newContext({ viewport: { width: 1366, height: 820 } });
    await pc.addInitScript((s) => { try { if (!sessionStorage.getItem("x")) { for (const [k, v] of Object.entries(JSON.parse(s))) localStorage.setItem(k, v); sessionStorage.setItem("x", "1"); } } catch {} }, tStore);
    await pc.addInitScript(() => { try { Object.defineProperty(Screen.prototype, "isExtended", { configurable: true, get() { return true; } }); } catch {} });
    const p2 = await pc.newPage(); watch(p2, "Lehrkraft (Präsentation, Nachtrag 54)");
    await p2.goto(BASE + "/#/lk/s/" + A.id);
    await p2.getByRole("button", { name: "Ich bin im Unterricht und starte die Präsentation für alle." }).click();
    const pr = p2.locator(".presenter"), pane = pr.locator(".collectpane");
    // Fläche über der aktuellen Folie (nur ein Bildschirm: dort erscheinen gezeigte Einträge), Liste zum Prüfen und der Knopf zum bewussten Aufklappen
    const stageCl = pr.locator(".stage .bm-collect"), listBox = pane.locator(".cp-listbox"), peekBtn = pane.locator(".cp-peek");
    const CP_PEEK = "Einträge hier prüfen (auch für die Klasse sichtbar, wenn dieser Bildschirm gespiegelt wird)";
    await pr.waitFor({ timeout: 15000 });
    const go = async (key, n) => { await p2.keyboard.press(key); await pr.locator(".counter", { hasText: n + " / 4" }).waitFor({ timeout: 10000 }); };
    const next = (n) => go("ArrowRight", n), prev = (n) => go("ArrowLeft", n);
    await next(1);
    await s1.locator("section.live:not(.idle) img").waitFor({ timeout: 15000 });
    await sleep(800);
    ok(await s1.locator(".collectbox").count() === 0 && !(await pr.evaluate((el) => el.classList.contains("with-collect"))), "Folie 1: keine Sammlung – weder bei den Schüler:innen noch in der Präsentationsansicht");
    r = await addApi(tok1, K1, "Wahlrecht");
    ok(is409(r, "not_open", E.not_open), "… und der Server nimmt für Folie 2 noch nichts an");

    /* ---- Folie 2: Wortwolke – Fragestellung und Eingabe bei den Schüler:innen, Plakette im Live-Fenster ---- */
    await s1.evaluate(() => { window.__same = 1; }); await s2.evaluate(() => { window.__same = 1; });
    await next(2);
    await s1.locator(".collectbox form").waitFor({ timeout: 10000 }); await s2.locator(".collectbox form").waitFor({ timeout: 10000 });
    ok((await s1.locator("#collect-h").textContent()) === "Wortwolke" && (await s1.locator("#collect-q").textContent()) === Q1 && (await s1.locator("#collect-hint").textContent()) === S.cloud.hint(3)
      && (await s1.locator(".collectbox .collect-label").textContent()) === S.cloud.label && (await s1.locator(".collectbox button[type=submit]").textContent()) === S.cloud.go
      && (await s1.locator(".live .status .collectbadge").textContent()) === S.cloud.badge && (await s2.locator(".live .status .collectbadge").textContent()) === S.cloud.badge
      && await s1.evaluate(() => { const live = document.querySelector("section.live"), pb = document.querySelector(".pollbox-wrap"), cb = document.querySelector(".collectbox-wrap");
        return !!live && !!pb && live.nextElementSibling === pb && pb.nextElementSibling === cb && window.__same === 1; }),
      "Folie 2 live: direkt unter der Präsentation (nach dem Platz der Umfrage) erscheint – ohne Neuladen – die Wortwolke mit Fragestellung, Hinweis „höchstens 3 Begriffe“ (die Höchstzahl der Lehrkraft) und Eingabe; im Live-Fenster die Plakette „" + S.cloud.badge + "“");
    const inBox = await s2.locator("#collect-in").boundingBox(), goBox = await s2.locator(".collectbox button[type=submit]").boundingBox(), hi0 = (await horizontalIssues(s2)).issues;
    ok(inBox.height >= 44 && goBox.height >= 44 && hi0.length === 0, "Handy: Eingabefeld und „Begriff senden“ mindestens 44 px hoch, kein seitliches Schieben" + (hi0.length ? " – " + JSON.stringify(hi0).slice(0, 400) : ""));
    // Präsentationsansicht – noch ohne Beamerfenster (dieser Bildschirm wäre für die Klasse zu sehen): nur die Zahlen, die Liste erst nach bewusstem Aufklappen
    ok(await pr.evaluate((el) => el.classList.contains("with-collect")) && (await pane.locator(".pv-title").textContent()) === "Wortwolke" && (await pane.locator(".cp-q").textContent()) === Q1
      && (await pane.locator(".cp-count").textContent()) === "noch keine Einträge" && (await pane.locator(".cp-state").textContent()) === "sammelt"
      && (await pane.locator(".cp-show").textContent()) === "Einträge zeigen" && await pane.locator(".cp-listbox").isHidden() && await pane.locator(".cp-reopen").isHidden()
      && (await peekBtn.textContent()) === CP_PEEK
      && (await pane.locator(".pv-msg").textContent()).startsWith("Die Schüler:innen schicken jetzt auf ihren Geräten Begriffe – je Gerät höchstens 3 Begriffe, nur solange diese Folie zu sehen ist."),
      "Präsentationsansicht: Feld „Wortwolke“ unter der Folie – „noch keine Einträge“, „sammelt“; ohne getrennten Beamer keine Liste der Einträge (nur „Einträge hier prüfen …“), Knopf „Einträge zeigen“");

    /* ---- Begriffe schicken: einzeln, doppelter Begriff desselben Geräts wird nicht gesendet, Höchstzahl je Gerät ---- */
    const send = async (sp, text, wait) => { await sp.fill("#collect-in", text); await sp.locator(".collectbox button[type=submit]").click(); await sp.locator(".collectbox .collect-state", { hasText: wait }).waitFor({ timeout: 10000 }); };
    const stateOf = (sp) => sp.locator(".collectbox .collect-state").textContent();
    await send(s1, "Demokratie", "Angekommen: „Demokratie“.");
    ok((await stateOf(s1)) === "Angekommen: „Demokratie“. " + S.cloud.left(2) && await s1.evaluate(() => !!document.activeElement && document.activeElement.id === "collect-in")
      && (await s1.locator("#collect-in").inputValue()) === "" && posts1 === 1,
      "Schüler:in 1 schickt „Demokratie“: „Angekommen: „Demokratie“. Du kannst noch 2 Begriffe schicken.“ – das Feld ist leer, der Fokus bleibt darin (für den nächsten Begriff)");
    await pane.locator(".cp-count", { hasText: "1 Begriff von 1 Gerät" }).waitFor({ timeout: 10000 });
    ok(await pane.locator(".cp-listbox").isHidden() && (await pane.locator(".cp-t").count()) === 0 && await pane.locator(".cp-peek").isVisible(),
      "Lehrkraft (nur ein Bildschirm): „1 Begriff von 1 Gerät“ – der Begriff selbst steht noch nicht da");
    /* nur ein Bildschirm (Prüfbefund: z. B. ein gespiegeltes iPad, noch kein Beamerfenster) – so, wie presenter.js es umsetzt: die Einträge erst nach bewusstem
       Aufklappen; „Einträge zeigen“ zeigt sie groß über der Folie (dort sieht sie die Klasse), ein ausgeblendeter Eintrag steht in der Liste dann ohne seinen Text.
       Danach wieder alles aus – erst dann das Beamerfenster. Nach jedem Klick kurz warten: die Antwort des Servers kommt nach der eigenen Änderung an. */
    const MSG1 = "Die Schüler:innen schicken jetzt auf ihren Geräten Begriffe – je Gerät höchstens 3 Begriffe, nur solange diese Folie zu sehen ist. Mit der nächsten Folie endet die Wortwolke.";
    ok(await stageCl.isHidden() && (await pane.locator(".pv-msg").textContent()) === MSG1 + " Die Einträge stehen hier erst, wenn Sie sie zeigen oder die Liste aufklappen – dieser Bildschirm ist für die Klasse mit zu sehen."
      && (await peekBtn.getAttribute("aria-expanded")) === "false",
      "nur ein Bildschirm: über der Folie nichts, der Hinweis „Die Einträge stehen hier erst, wenn Sie sie zeigen oder die Liste aufklappen – dieser Bildschirm ist für die Klasse mit zu sehen.“");
    await peekBtn.click();
    await listBox.locator(".cp-item .cp-t", { hasText: "Demokratie" }).waitFor({ timeout: 10000 });
    ok((await peekBtn.textContent()) === "Liste der Einträge zuklappen" && (await peekBtn.getAttribute("aria-expanded")) === "true"
      && JSON.stringify(await listBox.locator(".cp-t").allTextContents()) === JSON.stringify(["Demokratie"]) && (await listBox.locator(".cp-c").textContent()) === "1×"
      && await listBox.locator(".cp-item.masked").count() === 0 && await stageCl.isHidden() && (await pane.locator(".pv-msg").textContent()) === MSG1,
      "„Einträge hier prüfen …“ klappt die Liste bewusst auf: „Demokratie 1×“ – über der Folie erscheint nichts; der Knopf heißt jetzt „Liste der Einträge zuklappen“");
    await peekBtn.click();
    await listBox.waitFor({ state: "hidden", timeout: 10000 });
    ok((await peekBtn.textContent()) === CP_PEEK && (await peekBtn.getAttribute("aria-expanded")) === "false" && await pane.locator(".cp-t", { hasText: "Demokratie" }).isHidden(),
      "„Liste der Einträge zuklappen“: die Liste ist wieder weg, der Knopf heißt wieder „Einträge hier prüfen …“");
    await pane.locator(".cp-show").click();
    await stageCl.locator(".bcl-card .cloud li.cloud-w .cw-t", { hasText: "Demokratie" }).waitFor({ timeout: 10000 });
    await sleep(700);
    ok(await stageCl.evaluate((el) => el.classList.contains("shown")) && (await stageCl.locator(".bcl-q").textContent()) === Q1 && (await stageCl.locator(".bcl-n").textContent()) === "1 Begriff"
      && (await pane.locator(".cp-show").textContent()) === "Einträge ausblenden" && await peekBtn.isHidden() && await listBox.isVisible()
      && JSON.stringify(await listBox.locator(".cp-t").allTextContents()) === JSON.stringify(["Demokratie"])
      && (await pane.locator(".pv-msg").textContent()) === MSG1 + " „Ausblenden“ nimmt einen Eintrag aus der Anzeige und aus dem Ergebnis der Schüler:innen – in dieser Liste steht er dann ohne seinen Text."
      && await s1.locator(".collectresbox").count() === 0,
      "„Einträge zeigen“ (nur ein Bildschirm): die Einträge groß über der Folie der Präsentationsansicht (Fragestellung, „Demokratie“, „1 Begriff“), darunter die Liste zum Prüfen; Knopf „Einträge ausblenden“");
    await pr.getByRole("button", { name: "Ausblenden: „Demokratie“" }).click();
    await listBox.locator(".cp-item.masked").waitFor({ timeout: 10000 });
    await stageCl.locator("li.cloud-w").waitFor({ state: "detached", timeout: 10000 });
    await sleep(700);
    ok((await listBox.locator(".cp-item.masked .cp-t").textContent()) === "ausgeblendeter Begriff" && !(await listBox.textContent()).includes("Demokratie")
      && await listBox.locator(".cp-item.masked.hidden-item").count() === 1 && await pr.getByRole("button", { name: "Einblenden: ausgeblendeter Begriff" }).count() === 1
      && await stageCl.locator("li.cloud-w").count() === 0 && (await stageCl.locator(".bcl-n").textContent()) === "0 Begriffe"
      && (await pane.locator(".cp-count").textContent()) === "1 Begriff von 1 Gerät · 1 ausgeblendet",
      "„Ausblenden“ bei nur einem Bildschirm: der Begriff verschwindet über der Folie („0 Begriffe“) und steht in der Liste nur noch als „ausgeblendeter Begriff“ (Knopf „Einblenden: ausgeblendeter Begriff“)");
    await pr.getByRole("button", { name: "Einblenden: ausgeblendeter Begriff" }).click();
    await stageCl.locator(".cw-t", { hasText: "Demokratie" }).waitFor({ timeout: 10000 });
    await sleep(700);
    ok(await listBox.locator(".cp-item.masked").count() === 0 && await listBox.locator(".cp-item.hidden-item").count() === 0 && JSON.stringify(await listBox.locator(".cp-t").allTextContents()) === JSON.stringify(["Demokratie"])
      && (await stageCl.locator(".bcl-n").textContent()) === "1 Begriff" && (await pane.locator(".cp-count").textContent()) === "1 Begriff von 1 Gerät",
      "„Einblenden“: „Demokratie“ steht wieder über der Folie und in der Liste („1 Begriff von 1 Gerät“)");
    await pane.locator(".cp-show").click();
    await stageCl.waitFor({ state: "hidden", timeout: 10000 });
    await sleep(700);
    ok(await stageCl.isHidden() && (await pane.locator(".cp-show").textContent()) === "Einträge zeigen" && await listBox.isHidden() && await peekBtn.isVisible(),
      "„Einträge ausblenden“: über der Folie wieder nichts, die Liste ist wieder zu – Knopf „Einträge zeigen“");
    bw = (await Promise.all([pc.waitForEvent("page"), pr.getByRole("button", { name: "Beamerfenster öffnen" }).click()]))[0];
    watch(bw, "Beamerfenster (Nachtrag 54)");
    await bw.locator(".beamer .bm-collect .bcl-badge", { hasText: "Wortwolke · 1 Begriff" }).waitFor({ timeout: 15000 });
    await pane.locator(".cp-show", { hasText: /^Am Beamer zeigen$/ }).waitFor({ timeout: 10000 });
    await pane.locator(".cp-listbox .cp-t", { hasText: "Demokratie" }).waitFor({ timeout: 10000 });
    ok((await bw.locator(".bm-collect").textContent()) === "Wortwolke · 1 Begriff" && await bw.locator(".bm-collect .cloud").count() === 0 && await pane.locator(".cp-peek").isHidden(),
      "Beamerfenster offen: am Beamer über der Folie nur „Wortwolke · 1 Begriff“; in der Präsentationsansicht jetzt die Liste der Einträge, Knopf „Am Beamer zeigen“");
    await s1.fill("#collect-in", "demokratie!");
    await s1.locator(".collectbox button[type=submit]").click();
    await sleep(500);
    ok((await s1.locator("#collect-err").textContent()) === S.same && await s1.locator("#collect-err").isVisible() && (await s1.locator("#collect-in").getAttribute("aria-invalid")) === "true" && posts1 === 1,
      "derselbe Begriff noch einmal („demokratie!“ – ohne Groß-/Kleinschreibung und Satzzeichen gleich): „Diesen Begriff hast du schon geschickt.“ – nichts gesendet");
    await send(s1, "Grundrechte", "Angekommen: „Grundrechte“.");
    ok((await stateOf(s1)) === "Angekommen: „Grundrechte“. " + S.cloud.left(1) && (await s1.locator("#collect-err").isHidden()), "zweiter Begriff „Grundrechte“: „Du kannst noch 1 Begriff schicken.“");
    await send(s1, "Pressefreiheit", S.cloud.done);
    await s1.locator(".live .status .collectbadge").waitFor({ state: "detached", timeout: 10000 });
    ok((await stateOf(s1)) === S.cloud.done && await s1.locator(".collectbox form").isHidden() && posts1 === 3
      && JSON.stringify(await s1.locator(".collectbox .collect-mine li").allTextContents()) === JSON.stringify(["Demokratie", "Grundrechte", "Pressefreiheit"])
      && (await s1.locator(".collectbox .collect-mine-h").textContent()) === S.cloud.mine,
      "dritter Begriff: Höchstzahl erreicht – „" + S.cloud.done + "“, keine Eingabe mehr, die Plakette im Live-Fenster verschwindet; „Deine Begriffe“ zeigt die eigenen drei");
    r = await addApi(tok1, K1, "Wahlrecht");
    ok(is409(r, "full", E.full), "dasselbe Gerät noch einmal (über die Schnittstelle): 409 „Von diesem Gerät sind schon alle erlaubten Einträge angekommen.“");
    await s1.locator(".collectbox-wrap").screenshot({ ...SHOT, path: join(OUT, "wortwolke-schueler-eingabe.png") });
    await s1.reload();
    await s1.locator(".collectbox .collect-state", { hasText: S.cloud.done }).waitFor({ timeout: 15000 });
    ok(await s1.locator(".collectbox form").isHidden() && await s1.locator(".collectbox .collect-mine li").count() === 3, "nach dem Neuladen: weiter „alle Begriffe geschickt“ – keine Eingabe, die eigenen drei Begriffe stehen da");
    await s1.evaluate(() => { window.__same = 2; });
    // Schüler:in 2 (Handy): „demokratie“ klein geschrieben – zählt mit „Demokratie“ zusammen
    await send(s2, "demokratie", "Angekommen: „demokratie“.");
    await pane.locator(".cp-count", { hasText: "4 Begriffe von 2 Geräten" }).waitFor({ timeout: 10000 });
    await bw.locator(".bm-collect", { hasText: "Wortwolke · 4 Begriffe" }).waitFor({ timeout: 10000 });
    ok((await stateOf(s2)) === "Angekommen: „demokratie“. " + S.cloud.left(2) && JSON.stringify(await pane.locator(".cp-t").allTextContents()) === JSON.stringify(["Demokratie", "Grundrechte", "Pressefreiheit"])
      && (await pane.locator(".cp-item", { hasText: "Demokratie" }).locator(".cp-c").textContent()) === "2×",
      "gleiche Begriffe anderer Geräte zählen zusammen: Lehrkraft „4 Begriffe von 2 Geräten“, „Demokratie 2×“ (häufigste Schreibweise) – am Beamer „Wortwolke · 4 Begriffe“");
    const s2text = await s2.locator("main").textContent();
    ok(!s2text.includes("Grundrechte") && !s2text.includes("Pressefreiheit"), "Schüler:innen sehen live keine fremden Einträge (auf dem Handy weder „Grundrechte“ noch „Pressefreiheit“)");
    let sd = await studentData(tok2);
    ok(JSON.stringify(sd.collects) === "[]" && await s2.locator(".collectresbox").count() === 0, "vor dem Ende: kein Ergebnis ganz unten – auch nicht über die Schnittstelle");

    /* ---- „Am Beamer zeigen“: die Wolke am Beamer – häufigere größer, gleich häufige gleich groß ---- */
    await pane.locator(".cp-show").click();
    await bw.locator(".bm-collect.shown .bcl-card .cloud li.cloud-w").nth(2).waitFor({ timeout: 10000 });
    let bcl = await cloudOf(bw, ".bm-collect.shown");
    ok((await bw.locator(".bm-collect .bcl-q").textContent()) === Q1 && (await bw.locator(".bm-collect .bcl-n").textContent()) === "4 Begriffe" && bcl.length === 3
      && sizesOk(bcl, "Demokratie", ["Grundrechte", "Pressefreiheit"]) && (await pane.locator(".cp-show").textContent()) === "Am Beamer ausblenden" && await stageCl.isHidden(),
      "„Am Beamer zeigen“: das Beamerfenster zeigt die Wolke mit der Fragestellung – „Demokratie“ (2-mal) größer, „Grundrechte“ und „Pressefreiheit“ (je 1-mal) gleich groß (" + sizesText(bcl) + "); mit getrenntem Beamer bleibt die Folie in der Präsentationsansicht frei");
    await bw.screenshot({ ...SHOT, path: join(OUT, "wortwolke-beamer.png") });
    // einen Eintrag ausblenden: am Beamer weg
    await pr.getByRole("button", { name: "Ausblenden: „Pressefreiheit“" }).click();
    await bw.locator(".bm-collect.shown .cw-t", { hasText: "Pressefreiheit" }).waitFor({ state: "detached", timeout: 10000 });
    await pane.locator(".cp-count", { hasText: "4 Begriffe von 2 Geräten · 1 ausgeblendet" }).waitFor({ timeout: 10000 });
    ok((await bw.locator(".bm-collect .bcl-n").textContent()) === "3 Begriffe" && await bw.locator(".bm-collect.shown li.cloud-w").count() === 2
      && await pane.locator(".cp-item.hidden-item", { hasText: "Pressefreiheit" }).count() === 1 && await pr.getByRole("button", { name: "Einblenden: „Pressefreiheit“" }).count() === 1,
      "„Ausblenden“ bei „Pressefreiheit“: am Beamer weg („3 Begriffe“), in der Liste durchgestrichen mit „Einblenden“, Zähler „· 1 ausgeblendet“");
    // Eingabe sperren: bei den Schüler:innen keine Eingabe, der Server nimmt nichts an; wieder erlauben
    await pane.locator(".cp-lock").click();
    await s2.locator(".collectbox .collect-state", { hasText: S.locked }).waitFor({ timeout: 10000 });
    await bw.locator(".bm-collect .bcl-n", { hasText: "Eingabe gesperrt" }).waitFor({ timeout: 10000 });
    r = await addApi(tok2, K1, "Wahlrecht");
    ok(await s2.locator(".collectbox form").isHidden() && await s2.locator(".live .status .collectbadge").count() === 0 && is409(r, "locked", E.locked)
      && (await pane.locator(".cp-state").textContent()) === "Eingabe gesperrt" && (await pane.locator(".cp-lock").textContent()) === "Eingabe wieder erlauben"
      && (await pane.locator(".pv-msg").textContent()).startsWith("Die Eingabe ist gesperrt – die Schüler:innen können gerade keine Begriffe schicken.")
      && (await bw.locator(".bm-collect .bcl-n").textContent()) === "3 Begriffe · Eingabe gesperrt",
      "„Eingabe sperren“: auf dem Handy „" + S.locked + "“ ohne Eingabe und ohne Plakette, der Server antwortet 409; Lehrkraft „Eingabe gesperrt“, am Beamer „· Eingabe gesperrt“");
    await pane.locator(".cp-lock").click();
    await s2.locator(".collectbox form").waitFor({ timeout: 10000 });
    ok((await stateOf(s2)) === S.cloud.left(2) && (await s2.locator(".live .status .collectbadge").textContent()) === S.cloud.badge && (await pane.locator(".cp-state").textContent()) === "sammelt",
      "„Eingabe wieder erlauben“: das Handy kann wieder schicken („Du kannst noch 2 Begriffe schicken.“), die Plakette ist wieder da");
    /* ---- Nachtrag 68, Änderung 1: „Einträge für alle sichtbar machen“ – die Wolke sofort auch auf den Schülergeräten, live weiter wachsend ---- */
    const liveApi = (tok) => fetch(BASE + "/api/student/lessons/" + A.id + "/live", { headers: { Authorization: "Bearer " + tok } }).then((x) => x.json());
    let lv = await liveApi(tok2);
    ok(lv.live.collect && lv.live.collect.items === undefined && await s1.locator(".collectbox .collect-allbox").isHidden() && await s2.locator(".collectbox .collect-allbox").isHidden()
      && (await pane.locator(".cp-all").textContent()) === C.COLLECT_ALL_ON && (await pane.locator(".cp-all").boundingBox()).height >= 44,
      "vorher: die Schüler:innen sehen keine fremden Einträge (auch nicht über die Schnittstelle); in der Präsentationsansicht der Knopf „" + C.COLLECT_ALL_ON + "“ (≥ 44 px)");
    await pane.locator(".cp-all").click();
    await s1.locator(".collectbox .collect-allbox .cloud li.cloud-w").nth(1).waitFor({ timeout: 10000 });
    await s2.locator(".collectbox .collect-allbox .cloud li.cloud-w").nth(1).waitFor({ timeout: 10000 });
    let acl = await cloudOf(s2, ".collectbox .collect-allbox");
    lv = await liveApi(tok2);
    ok(await s1.evaluate(() => window.__same === 2) && (await s1.locator(".collect-allbox h3").textContent()) === S.allH.cloud && (await s1.locator(".collect-allbox .collect-all-note").textContent()) === S.allNote
      && (await s2.locator(".collect-allbox .collect-all-n").textContent()) === "3 Begriffe" && JSON.stringify(acl.map((x) => x.t).sort()) === JSON.stringify(["Demokratie", "Grundrechte"])
      && sizesOk(acl, "Demokratie", ["Grundrechte"]) && !(await s2.locator("main").textContent()).includes("Pressefreiheit")
      && JSON.stringify(lv.live.collect.items) === JSON.stringify([{ t: "Demokratie", c: 2 }, { t: "Grundrechte", c: 1 }])
      && (await pane.locator(".cp-all").textContent()) === C.COLLECT_ALL_OFF && (await pane.locator(".cp-show").textContent()) === "Am Beamer ausblenden" && await bw.locator(".bm-collect.shown").count() === 1
      && (await pane.locator(".pv-msg").textContent()).includes(C.collectAllText(true)),
      "„" + C.COLLECT_ALL_ON + "“: ohne Neuladen erscheint auf iPad und Handy „Alle Begriffe“ – die Wolke ohne den ausgeblendeten Begriff („Demokratie“ größer, " + sizesText(acl) + "); am Beamer bleibt sie; der Knopf heißt jetzt „" + C.COLLECT_ALL_OFF + "“");
    /* ---- Nachtrag 73: „Sitzungscode zeigen“ während der Wortwolke – am Beamer die Codefolie (ohne Wolke darüber), die Schüler:innen sehen weiter die Folie und
       schreiben weiter, „Alle Begriffe“ bleibt auf ihren Geräten; „Zurück zu Folie 2“ zeigt die Wolke wieder am Beamer ---- */
    const codeBtnP = pr.getByRole("button", { name: "Sitzungscode zeigen" });
    await codeBtnP.click();
    await bw.locator(".codeslide").waitFor({ timeout: 10000 });
    await bw.locator(".bm-collect").waitFor({ state: "hidden", timeout: 10000 });
    await sleep(800);   // die Schüler:innen bekommen keinen neuen Stand – kurz warten, ob doch etwas umschaltet
    const peekMsg = "Am Beamer steht gerade der Sitzungscode – die Schüler:innen schicken auf ihren Geräten weiter Begriffe. Mit „Zurück zu Folie 2“ steht die Folie wieder am Beamer. ";
    ok(await s2.locator(".live .codeslide").count() === 0 && await s2.locator("section.live:not(.idle) img").count() === 1 && await s2.locator(".live .badge", { hasText: "Folie 2 / 4" }).count() === 1
      && await s2.locator(".collectbox form").isVisible() && await s2.locator(".collectbox .collect-allbox").isVisible() && await s1.locator(".collectbox .collect-allbox").isVisible()
      && (await pr.locator(".counter").textContent()) === "Sitzungscode" && await pr.getByRole("button", { name: "Zurück zu Folie 2" }).count() === 1
      && await pr.evaluate((el) => el.classList.contains("with-collect")) && (await pane.locator(".pv-msg").textContent()).startsWith(peekMsg) && await stageCl.isHidden()
      && (await liveApi(tok2)).live.view === undefined,
      "„Sitzungscode zeigen“ während der Wortwolke: am Beamer nur die Codefolie; auf dem Handy weiter Folie 2 mit Eingabefeld und „Alle Begriffe“ (auch über die Schnittstelle keine Codefolie); in der Präsentationsansicht bleibt die Wortwolke mit dem Hinweis „" + peekMsg.trim() + "“");
    await bw.screenshot({ ...SHOT, path: join(OUT, "sitzungscode-wortwolke-beamer.png") });
    await s2.screenshot({ ...SHOT, path: join(OUT, "sitzungscode-wortwolke-handy.png") });
    await p2.screenshot({ ...SHOT, path: join(OUT, "sitzungscode-wortwolke-praesentation.png") });
    // die Wolke wächst live – auch während der Code am Beamer steht: das Handy schickt „Partizipation“, iPad (alle Begriffe) und Präsentationsansicht bekommen ihn sofort
    await send(s2, "Partizipation", "Angekommen: „Partizipation“.");
    await pane.locator(".cp-count", { hasText: "5 Begriffe" }).waitFor({ timeout: 10000 });
    await s1.locator(".collect-allbox .cw-t", { hasText: "Partizipation" }).waitFor({ timeout: 10000 });
    ok(await bw.locator(".bm-collect").isHidden() && await bw.locator(".codeslide").isVisible(),
      "… das Handy schickt „Partizipation“ (angekommen): die Präsentationsansicht zählt mit, auf dem iPad erscheint er unter „Alle Begriffe“ – am Beamer bleibt die Codefolie");
    await pr.getByRole("button", { name: "Zurück zu Folie 2" }).click();
    // zurück zur Folie: die Wolke steht wieder am Beamer (gezeigt bleibt gezeigt) – gleich groß wie die anderen einmal genannten
    await bw.locator(".bm-collect.shown .cw-t", { hasText: "Partizipation" }).waitFor({ timeout: 10000 });
    bcl = await cloudOf(bw, ".bm-collect.shown");
    ok((await bw.locator(".bm-collect .bcl-n").textContent()) === "4 Begriffe" && bcl.length === 3 && sizesOk(bcl, "Demokratie", ["Grundrechte", "Partizipation"]) && !bcl.some((x) => x.t === "Pressefreiheit"),
      "Handy schickt „Partizipation“: am Beamer sofort dabei – gleich groß wie „Grundrechte“, „Demokratie“ größer, der ausgeblendete Begriff bleibt weg (" + sizesText(bcl) + ")");
    await s1.locator(".collect-allbox .cw-t", { hasText: "Partizipation" }).waitFor({ timeout: 10000 });
    acl = await cloudOf(s1, ".collectbox .collect-allbox");
    ok(await s1.evaluate(() => window.__same === 2) && (await s1.locator(".collect-allbox .collect-all-n").textContent()) === "4 Begriffe" && sizesOk(acl, "Demokratie", ["Grundrechte", "Partizipation"])
      && !acl.some((x) => x.t === "Pressefreiheit"), "… und ebenso live auf dem iPad unter „Alle Begriffe“ – ohne Neuladen (" + sizesText(acl) + ")");
    await pane.screenshot({ ...SHOT, path: join(OUT, "wortwolke-praesentation.png") });
    await pane.screenshot({ ...SHOT, path: join(OUT, "sichtbar-wortwolke-praesentation.png") });
    for (const dark of [false, true]) {
      await s1.emulateMedia({ colorScheme: dark ? "dark" : "light" }); await sleep(250);
      await s1.locator(".collectbox-wrap").scrollIntoViewIfNeeded(); await s1.locator(".collectbox-wrap").screenshot({ ...SHOT, path: join(OUT, "sichtbar-wortwolke-ipad" + (dark ? "-dunkel" : "") + ".png") });
    }
    await s1.emulateMedia({ colorScheme: "light" });
    const hiA = (await horizontalIssues(s2)).issues;
    ok(hiA.length === 0, "Handy: „Alle Begriffe“ ohne seitliches Schieben" + (hiA.length ? " – " + JSON.stringify(hiA).slice(0, 400) : ""));
    await s2.locator(".collectbox-wrap").screenshot({ ...SHOT, path: join(OUT, "sichtbar-wortwolke-handy.png") });
    await bw.screenshot({ ...SHOT, path: join(OUT, "sichtbar-wortwolke-beamer.png") });
    // auf den Schülergeräten wieder verbergen: dort weg, am Beamer bleibt die Wolke
    await pane.locator(".cp-all").click();
    await s1.locator(".collectbox .collect-allbox").waitFor({ state: "hidden", timeout: 10000 });
    await s2.locator(".collectbox .collect-allbox").waitFor({ state: "hidden", timeout: 10000 });
    lv = await liveApi(tok1);
    ok(await bw.locator(".bm-collect.shown").count() === 1 && (await pane.locator(".cp-all").textContent()) === C.COLLECT_ALL_ON && (await pane.locator(".cp-show").textContent()) === "Am Beamer ausblenden"
      && lv.live.collect.items === undefined && !(await s2.locator("main").textContent()).includes("Grundrechte"),
      "„" + C.COLLECT_ALL_OFF + "“: auf iPad und Handy wieder nur die eigenen Einträge (auch über die Schnittstelle), am Beamer bleibt die Wolke");

    /* ---- nächste Folie: die Wortwolke endet – ganz unten bei den Schüler:innen, ohne Neuladen und ohne den ausgeblendeten Begriff ---- */
    await next(3);
    await s1.locator(".collectres-wrap #clouds-s .cr-cloud").waitFor({ timeout: 20000 });
    await s2.locator(".collectres-wrap #clouds-s .cr-cloud").waitFor({ timeout: 20000 });
    const scl = await cloudOf(s1, ".collectres-wrap #clouds-s");
    sd = await studentData(tok1);
    ok(await s1.evaluate(() => window.__same === 2) && (await s1.locator("#clouds-sh").textContent()) === C.CLOUD_TITLE && (await s1.locator("#clouds-s .cr-q").textContent()) === Q1
      && (await s1.locator("#clouds-s .cr-n").textContent()) === "4 Begriffe" && JSON.stringify(scl.map((x) => x.t).sort()) === JSON.stringify(["Demokratie", "Grundrechte", "Partizipation"])
      && sizesOk(scl, "Demokratie", ["Grundrechte", "Partizipation"]) && await s1.locator("#clouds-s details").count() === 0
      && sd.collects.length === 1 && JSON.stringify(sd.collects[0].items) === JSON.stringify([{ t: "Demokratie", c: 2 }, { t: "Grundrechte", c: 1 }, { t: "Partizipation", c: 1 }]),
      "Folie 3: die Wortwolke ist beendet – ganz unten erscheint ohne Neuladen „Wortwolke“ mit Fragestellung, „4 Begriffe“ und der Wolke (sichtbar, nicht aufklappbar, gleiche Größenregel), ohne „Pressefreiheit“ (" + sizesText(scl) + ")");
    const order = async (sp) => sp.evaluate(() => {
      const m = document.querySelector("main"), w = document.querySelector(".collectres-wrap"), p = w && w.previousElementSibling, n = w && w.nextElementSibling;
      return !!w && w.parentNode === m && !!p && p.matches(".pollres-wrap") && !!p.previousElementSibling && p.previousElementSibling.matches(".termsbox-wrap")
        && !!n && n.matches(".unitsess-holder") && m.lastElementChild === n && [...w.querySelectorAll(":scope > .collectres-holder > section")].map((s) => s.id).join(",");
    });
    ok((await order(s1)) === "clouds-s", "Reihenfolge ganz unten: Fachbegriffe → Abstimmungsergebnis (Platz) → Wortwolke → „Bisherige Unterrichtssitzungen …“ (bleibt der letzte Bereich)");

    /* ---- Folie 3: Textbündel – kurze Texte (höchstens 300 Zeichen, 6 Zeilen), je Gerät 1 ---- */
    await s1.locator(".collectbox.texts form").waitFor({ timeout: 10000 }); await s2.locator(".collectbox.texts form").waitFor({ timeout: 10000 });
    await bw.locator(".bm-collect", { hasText: "Textbündel · 0 Texte" }).waitFor({ timeout: 10000 });
    ok((await s1.locator("#collect-h").textContent()) === "Textbündel" && (await s1.locator("#collect-q").textContent()) === Q2 && (await s1.locator("#collect-hint").textContent()) === S.texts.hint(1)
      && (await s1.locator("#collect-in").evaluate((el) => el.tagName + "|" + el.getAttribute("maxlength"))) === "TEXTAREA|300" && (await s1.locator("#collect-count").textContent()) === "0 von 300 Zeichen"
      && (await s1.locator(".collectbox button[type=submit]").textContent()) === S.texts.go && (await s1.locator(".live .status .collectbadge").textContent()) === S.texts.badge
      && (await pane.locator(".pv-title").textContent()) === "Textbündel" && (await pane.locator(".cp-count").textContent()) === "noch keine Einträge" && await bw.locator(".bm-collect.shown").count() === 0,
      "Textbündel live: Fragestellung, Hinweis (höchstens 300 Zeichen, 1 Text), Textfeld mit Zeichenzähler „0 von 300 Zeichen“, Plakette „" + S.texts.badge + "“; am Beamer nur „Textbündel · 0 Texte“");
    r = await addApi(tok1, K2, "x".repeat(301));
    ok(is409(r, "too_long", C.collectErrorText("too_long", "texts")), "301 Zeichen (über die Schnittstelle): 409 „Ein Text darf höchstens 300 Zeichen (und 6 Zeilen) lang sein.“");
    await s1.fill("#collect-in", "a\nb\nc\nd\ne\nf\ng");
    await s1.locator(".collectbox button[type=submit]").click();
    ok((await s1.locator("#collect-err").textContent()) === C.collectErrorText("too_long", "texts") && posts1 === 3, "sieben Zeilen: dieselbe Meldung schon auf dem Gerät – nichts gesendet");
    await s1.fill("#collect-in", T1);
    ok((await s1.locator("#collect-count").textContent()) === [...T1].length + " von 300 Zeichen", "der Zähler zählt mit („" + [...T1].length + " von 300 Zeichen“)");
    await send(s1, T1, S.texts.done);
    ok((await stateOf(s1)) === S.texts.done && await s1.locator(".collectbox form").isHidden() && JSON.stringify(await s1.locator(".collectbox .mine-text").allTextContents()) === JSON.stringify([T1])
      && await s1.locator(".live .status .collectbadge").count() === 0,
      "Schüler:in 1 schickt einen Text mit Zeilenumbruch: „" + S.texts.done + "“ – nur ein Text je Gerät, keine Eingabe mehr; „Deine Texte“ zeigt ihn");
    // Eingabe sperren auch beim Textbündel (Prüfbefund; Wunsch der Lehrkraft: „live das Eingeben und Abschicken neuer Kurztexte blockieren“) – das Handy hat seinen
    // Text noch nicht geschickt: kein Textfeld, der Server nimmt nichts an; danach wieder erlauben
    await pane.locator(".cp-count", { hasText: "1 Text von 1 Gerät" }).waitFor({ timeout: 10000 });
    await pane.locator(".cp-lock").click();
    await s2.locator(".collectbox.texts .collect-state", { hasText: S.locked }).waitFor({ timeout: 10000 });
    await bw.locator(".bm-collect", { hasText: "Textbündel · 1 Text · gesperrt" }).waitFor({ timeout: 10000 });
    r = await addApi(tok2, K2, "Dieser Text kommt nicht an.");
    ok(await s2.locator(".collectbox form").isHidden() && await s2.locator(".live .status .collectbadge").count() === 0 && is409(r, "locked", E.locked)
      && (await pane.locator(".cp-state").textContent()) === "Eingabe gesperrt" && (await pane.locator(".cp-lock").textContent()) === "Eingabe wieder erlauben"
      && (await pane.locator(".pv-msg").textContent()).startsWith("Die Eingabe ist gesperrt – die Schüler:innen können gerade keine Texte schicken.")
      && (await bw.locator(".bm-collect").textContent()) === "Textbündel · 1 Text · gesperrt",
      "Textbündel: „Eingabe sperren“ – auf dem Handy „" + S.locked + "“ ohne Textfeld und ohne Plakette, der Server antwortet 409; Lehrkraft „Eingabe gesperrt“, am Beamer „Textbündel · 1 Text · gesperrt“");
    await pane.locator(".cp-lock").click();
    await s2.locator(".collectbox.texts form").waitFor({ timeout: 10000 });
    await bw.locator(".bm-collect", { hasText: /^Textbündel · 1 Text$/ }).waitFor({ timeout: 10000 });
    await sleep(700);
    ok((await stateOf(s2)) === S.texts.left(1) && (await s2.locator(".live .status .collectbadge").textContent()) === S.texts.badge && (await pane.locator(".cp-state").textContent()) === "sammelt"
      && (await pane.locator(".cp-lock").textContent()) === "Eingabe sperren" && (await pane.locator(".cp-count").textContent()) === "1 Text von 1 Gerät",
      "Textbündel: „Eingabe wieder erlauben“ – das Handy kann wieder einen Text schicken („" + S.texts.left(1) + "“), die Plakette ist wieder da; angekommen ist nichts");
    // Handy: Strg+Enter schickt ab (Enter allein macht eine neue Zeile)
    await s2.fill("#collect-in", T2);
    await s2.locator("#collect-in").press("Control+Enter");
    await s2.locator(".collectbox .collect-state", { hasText: S.texts.done }).waitFor({ timeout: 10000 });
    await pane.locator(".cp-count", { hasText: "2 Texte von 2 Geräten" }).waitFor({ timeout: 10000 });
    const hi1 = (await horizontalIssues(s2)).issues;
    ok(JSON.stringify(await pane.locator(".cp-t").allTextContents()) === JSON.stringify([T2, T1]) && hi1.length === 0,
      "Handy schickt mit Strg+Enter; Lehrkraft „2 Texte von 2 Geräten“, die neuesten oben; Handy ohne seitliches Schieben" + (hi1.length ? " – " + JSON.stringify(hi1).slice(0, 400) : ""));
    await s2.locator(".collectbox-wrap").screenshot({ ...SHOT, path: join(OUT, "wortwolke-textbuendel-handy.png") });
    await pane.locator(".cp-show").click();
    await bw.locator(".bm-collect.shown .textcard").nth(1).waitFor({ timeout: 10000 });
    ok((await bw.locator(".bm-collect .bcl-q").textContent()) === Q2 && JSON.stringify(await bw.locator(".bm-collect .textcard").allTextContents()) === JSON.stringify([T1, T2])
      && (await bw.locator(".bm-collect .bcl-n").textContent()) === "2 Texte", "„Am Beamer zeigen“: beide Texte als Karten über der Folie");
    await bw.screenshot({ ...SHOT, path: join(OUT, "wortwolke-beamer-textbuendel.png") });
    // einen Text in der Präsentationsansicht ausblenden (Prüfbefund: beim Textbündel nach seiner Kennung, die Liste mit den neuesten oben) – am Beamer bleibt nur der
    // andere; danach wieder einblenden (die Erwartungen unten bleiben gleich)
    await sleep(700);
    await pr.getByRole("button", { name: "Ausblenden: „" + T2 + "“" }).click();
    await bw.locator(".bm-collect.shown .bcl-n", { hasText: /^1 Text$/ }).waitFor({ timeout: 10000 });
    await sleep(700);
    ok(JSON.stringify(await bw.locator(".bm-collect .textcard").allTextContents()) === JSON.stringify([T1]) && (await bw.locator(".bm-collect .bcl-n").textContent()) === "1 Text"
      && (await pane.locator(".cp-count").textContent()) === "2 Texte von 2 Geräten · 1 ausgeblendet" && JSON.stringify(await pane.locator(".cp-t").allTextContents()) === JSON.stringify([T2, T1])
      && await pane.locator(".cp-item.hidden-item", { hasText: T2 }).count() === 1 && await pane.locator(".cp-item.hidden-item").count() === 1 && await pane.locator(".cp-item.masked").count() === 0
      && await pr.getByRole("button", { name: "Einblenden: „" + T2 + "“" }).count() === 1,
      "Textbündel: „Ausblenden“ in der Präsentationsansicht – am Beamer nur noch der andere Text („1 Text“); in der Liste steht er weiter (getrennter Beamer: mit seinem Text) mit „Einblenden“, Zähler „· 1 ausgeblendet“");
    await pr.getByRole("button", { name: "Einblenden: „" + T2 + "“" }).click();
    await bw.locator(".bm-collect.shown .textcard").nth(1).waitFor({ timeout: 10000 });
    await sleep(700);
    ok(JSON.stringify(await bw.locator(".bm-collect .textcard").allTextContents()) === JSON.stringify([T1, T2]) && (await bw.locator(".bm-collect .bcl-n").textContent()) === "2 Texte"
      && await pane.locator(".cp-item.hidden-item").count() === 0 && (await pane.locator(".cp-count").textContent()) === "2 Texte von 2 Geräten",
      "… und wieder eingeblendet: am Beamer wieder beide Texte („2 Texte“)");

    /* ---- Folie 4: das Textbündel endet – ganz unten aufklappbar ---- */
    await next(4);
    await s1.locator(".collectres-wrap #texts-s details.collectres").waitFor({ timeout: 20000 });
    await s2.locator(".collectres-wrap #texts-s details.collectres").waitFor({ timeout: 20000 });
    await bw.locator(".bm-collect").waitFor({ state: "hidden", timeout: 10000 });
    const det = s1.locator("#texts-s details.collectres");
    ok(await s1.evaluate(() => window.__same === 2) && (await s1.locator("#texts-sh").textContent()) === C.TEXTS_TITLE && !(await det.evaluate((d) => d.open))
      && (await det.locator("summary .cr-q").textContent()) === Q2 && (await det.locator("summary .cr-n").textContent()) === "· 2 Texte"
      && (await order(s1)) === "clouds-s,texts-s" && !(await pr.evaluate((el) => el.classList.contains("with-collect"))),
      "Folie 4: das Textbündel ist beendet – ganz unten „Textbündel“ (nach der Wortwolke, vor den bisherigen Sitzungen), zugeklappt mit Fragestellung und „· 2 Texte“; am Beamer nichts mehr");
    await det.locator("summary").click();
    ok(JSON.stringify((await det.locator(".textcard").allTextContents()).sort()) === JSON.stringify([T1, T2].sort()) && (await det.locator(".textcard").first().evaluate((el) => getComputedStyle(el).whiteSpace)) === "pre-line",
      "aufgeklappt: beide Texte (nach Zufallskennung geordnet, Paket 4.H7), der Zeilenumbruch bleibt");
    await s1.locator(".collectres-wrap").scrollIntoViewIfNeeded(); await s1.locator(".collectres-wrap").screenshot({ ...SHOT, path: join(OUT, "wortwolke-schueler-ergebnis.png") });
    await s2.locator("#texts-s details.collectres summary").click();
    const hi2 = (await horizontalIssues(s2)).issues;
    ok(hi2.length === 0 && (await s2.locator("#texts-s details.collectres summary").boundingBox()).height >= 44,
      "Handy: Wortwolke und Textbündel ganz unten ohne seitliches Schieben, die Frage zum Aufklappen mindestens 44 px hoch" + (hi2.length ? " – " + JSON.stringify(hi2).slice(0, 400) : ""));
    await s2.locator(".collectres-wrap").screenshot({ ...SHOT, path: join(OUT, "wortwolke-schueler-ergebnis-handy.png") });

    /* ---- zurückblättern: bleibt beendet; „Wieder öffnen“ sammelt weiter ---- */
    await prev(3);
    await s1.locator(".collectbox .collect-state", { hasText: S.ended("texts") }).waitFor({ timeout: 10000 });
    await pane.locator(".cp-state", { hasText: "beendet" }).waitFor({ timeout: 10000 });
    ok(await s1.locator(".collectbox form").isHidden() && (await pane.locator(".cp-state").textContent()) === "beendet" && await pane.locator(".cp-reopen").isVisible() && await pane.locator(".cp-lock").isHidden(),
      "zurück auf Folie 3: das Textbündel bleibt beendet – „" + S.ended("texts") + "“; Lehrkraft „beendet“ mit „Wieder öffnen“");
    await prev(2);
    await s2.locator(".collectbox.cloud .collect-state", { hasText: S.ended("cloud") }).waitFor({ timeout: 10000 });
    await bw.locator(".bm-collect", { hasText: "Wortwolke · 4 Begriffe · beendet" }).waitFor({ timeout: 10000 });
    r = await addApi(tok2, K1, "Wahlrecht");
    ok(await s2.locator(".collectbox form").isHidden() && is409(r, "closed", E.closed) && (await pane.locator(".pv-msg").textContent()).startsWith("Die Wortwolke ist beendet – die Schüler:innen sehen sie jetzt ganz unten in ihrer Sitzung"),
      "zurück auf Folie 2: die Wortwolke bleibt beendet – keine Eingabe (obwohl das Handy noch einen Begriff hätte), der Server antwortet 409 „Die Sammlung ist schon beendet.“, am Beamer „· beendet“");
    await pane.locator(".cp-show").click();
    await bw.locator(".bm-collect.shown .bcl-n", { hasText: "4 Begriffe · Wortwolke beendet" }).waitFor({ timeout: 10000 });
    ok(await bw.locator(".bm-collect.shown li.cloud-w").count() === 3, "die beendete Wortwolke lässt sich am Beamer zeigen („4 Begriffe · Wortwolke beendet“)");
    await pane.locator(".cp-show").click();
    await bw.locator(".bm-collect:not(.shown) .bcl-badge").waitFor({ timeout: 10000 });
    await pane.locator(".cp-reopen").click();
    await s2.locator(".collectbox form").waitFor({ timeout: 10000 });
    await s1.locator(".collectbox .collect-state", { hasText: S.cloud.done }).waitFor({ timeout: 10000 });
    ok((await stateOf(s2)) === S.cloud.left(1) && (await stateOf(s1)) === S.cloud.done && await s1.locator(".collectbox form").isHidden()
      && (await pane.locator(".cp-state").textContent()) === "sammelt" && await pane.locator(".cp-reopen").isHidden(),
      "„Wieder öffnen“: das Handy kann seinen dritten Begriff schicken („Du kannst noch 1 Begriff schicken.“), das iPad hat schon alle – je Gerät bleibt die Zahl");
    await send(s2, "Mitbestimmung", S.cloud.done);
    await pane.locator(".cp-count", { hasText: "6 Begriffe von 2 Geräten · 1 ausgeblendet" }).waitFor({ timeout: 10000 });
    await next(3);
    await s1.locator("#clouds-s .cw-t", { hasText: "Mitbestimmung" }).waitFor({ timeout: 20000 });
    ok((await s1.locator("#clouds-s .cr-n").textContent()) === "5 Begriffe" && await s1.locator("#clouds-s .cw-t", { hasText: "Pressefreiheit" }).count() === 0 && await s1.evaluate(() => window.__same === 2),
      "wieder weitergeblättert: die Wortwolke endet erneut – ganz unten jetzt mit „Mitbestimmung“ („5 Begriffe“), ohne Neuladen");
    await next(4);

    /* ---- Sitzungsseite: Stand mit Ausblenden/Einblenden und „Ergebnis löschen“ ---- */
    await tp.reload();
    await box.waitFor({ timeout: 15000 });
    if (!(await box.evaluate((d) => d.open))) await box.locator("summary").click();
    await box.getByRole("button", { name: "Stand aktualisieren" }).click();
    const stC = box.locator('.collectstatus[data-k="' + K1 + '"]'), stT = box.locator('.collectstatus[data-k="' + K2 + '"]');
    await stC.waitFor({ timeout: 10000 }); await stT.waitFor({ timeout: 10000 });
    ok((await stC.locator(".cs-head").textContent()) === "Wortwolke auf Folie 2: " + Q1
      && (await stC.locator("p.small.muted").first().textContent()) === "6 Begriffe von 2 Geräten · 1 Begriff ausgeblendet · höchstens 3 Begriffe je Schüler:in · beendet – die Schüler:innen sehen die Wortwolke ganz unten unter „Wortwolke“"
      && JSON.stringify(await stC.locator(".cs-item .cs-t > span:first-child").allTextContents()) === JSON.stringify(["Demokratie", "Grundrechte", "Mitbestimmung", "Partizipation", "Pressefreiheit"])
      && await stC.locator(".cs-item.hidden-item", { hasText: "Pressefreiheit" }).count() === 1
      && (await stT.locator(".cs-head").textContent()) === "Textbündel auf Folie 3: " + Q2
      && (await stT.locator("p.small.muted").first().textContent()) === "2 Texte von 2 Geräten · höchstens 1 Text je Schüler:in · beendet – die Schüler:innen sehen die Texte ganz unten unter „Textbündel“",
      "Sitzungsseite („Stand in dieser Sitzung“): Wortwolke auf Folie 2 – 6 Begriffe von 2 Geräten, 1 ausgeblendet, beendet, die Einträge nach Häufigkeit; Textbündel auf Folie 3 – 2 Texte, beendet");
    await box.scrollIntoViewIfNeeded(); await box.screenshot({ ...SHOT, path: join(OUT, "wortwolke-sitzungsseite-stand.png") });
    await stC.getByRole("button", { name: "Einblenden: „Pressefreiheit“" }).click();
    await box.locator('.save-state[data-state="ok"]', { hasText: "Wieder eingeblendet: „Pressefreiheit“." }).waitFor({ timeout: 10000 });
    await s1.locator("#clouds-s .cw-t", { hasText: "Pressefreiheit" }).waitFor({ timeout: 20000 });
    ok((await s1.locator("#clouds-s .cr-n").textContent()) === "6 Begriffe" && await s1.evaluate(() => window.__same === 2), "„Einblenden“ auf der Sitzungsseite: „Pressefreiheit“ steht ganz unten wieder in der Wortwolke – ohne Neuladen");
    await stT.getByRole("button", { name: "Ausblenden: „" + T2 + "“" }).click();
    await box.locator('.save-state[data-state="ok"]', { hasText: "Ausgeblendet: „" + T2 + "“ – erscheint weder am Beamer noch bei den Schüler:innen." }).waitFor({ timeout: 10000 });
    await s1.locator("#texts-s .cr-n", { hasText: "· 1 Text" }).waitFor({ timeout: 20000 });
    ok(JSON.stringify(await s1.locator("#texts-s .textcard").allTextContents()) === JSON.stringify([T1]) && (await s1.locator("#texts-s details.collectres").evaluate((d) => d.open)),
      "„Ausblenden“ eines Texts auf der Sitzungsseite: ganz unten nur noch der andere Text („· 1 Text“) – das aufgeklappte Feld bleibt offen");
    await box.getByRole("button", { name: "Ergebnis löschen – Textbündel auf Folie 3" }).click();
    const dlg = tp.locator(".modal", { hasText: "Ergebnis löschen" });
    await dlg.waitFor({ timeout: 5000 });
    ok((await dlg.textContent()).includes(collectResetText("texts", false)), "Rückfrage vor dem Löschen nennt die Folgen („Alle Texte dieses Textbündels werden gelöscht …“)");
    await dlg.getByRole("button", { name: "Löschen", exact: true }).click();
    await box.locator('.save-state[data-state="ok"]', { hasText: collectResetDone("texts", 3, false) }).waitFor({ timeout: 10000 });
    await stT.waitFor({ state: "detached", timeout: 10000 });
    await s1.locator("#texts-s").waitFor({ state: "detached", timeout: 20000 });
    ok(await s1.locator("#clouds-s").count() === 1 && await stC.count() === 1 && await s1.evaluate(() => window.__same === 2),
      "„Ergebnis löschen“: das Textbündel verschwindet aus dem Stand und ganz unten bei den Schüler:innen (ohne Neuladen) – die Wortwolke bleibt");

    /* ---- gelöscht: die Folie beginnt von vorn; „Präsentation für alle beenden“ beendet und veröffentlicht ---- */
    await prev(3);
    await s1.locator(".collectbox.texts form").waitFor({ timeout: 10000 });
    ok((await stateOf(s1)) === S.texts.left(1) && await s1.locator(".collectbox .collect-minebox").isHidden(), "zurück auf Folie 3: das gelöschte Textbündel beginnt von vorn – das iPad darf wieder einen Text schicken");
    await send(s1, T3, S.texts.done);
    await pane.locator(".cp-count", { hasText: "1 Text von 1 Gerät" }).waitFor({ timeout: 10000 });
    await blur(s1); await blur(s2);
    await pr.getByRole("button", { name: "Präsentation für alle beenden" }).click();
    await s1.locator(".collectbox").waitFor({ state: "detached", timeout: 10000 }); await s2.locator(".collectbox").waitFor({ state: "detached", timeout: 10000 });
    await s2.locator("#texts-s .textcard", { hasText: "andere Meinungen aushalten" }).waitFor({ state: "attached", timeout: 20000 });
    r = await addApi(tok2, K2, "Noch ein Text");
    sd = await studentData(tok2);
    ok(is409(r, "not_open", E.not_open) && JSON.stringify(sd.collects.filter((x) => x.kind === "texts").map((x) => x.items)) === JSON.stringify([[{ t: T3 }]])
      && (await s2.locator("#texts-s .cr-n").textContent()) === "· 1 Text" && await s2.locator("#clouds-s").count() === 1,
      "„Präsentation für alle beenden“: die Eingabe verschwindet, das Textbündel endet – ganz unten steht der neue Text; der Server nimmt nichts mehr an");
  } finally {
    for (const x of [bw, pc, c1, c2]) if (x) await x.close().catch(() => {});
    if (A) await T("DELETE", "/api/teacher/lessons/" + A.id).catch(() => {});
    await T("DELETE", "/api/teacher/units/" + u.id).catch(() => {});
  }
}
