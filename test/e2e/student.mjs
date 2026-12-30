// student.mjs – Schülerzugang ohne Passwort (Nachtrag 50): Startseite → Sitzungscode → beim ersten Mal auf diesem Gerät Fach und Klasse → Sitzung.
// Gemeinsamer Baustein der E2E-Schritte (vorher: Passwort „Feindt“, dann Fach und Klasse, dann Code).

/* page: Seite eines Schüler-Kontexts; code: Sitzungscode (roh oder mit Bindestrich); subject/klass: Beschriftung der Knöpfe der Auswahl
   (nur, wenn das Gerät noch keine Auswahl hat). goto: vorher die Startseite öffnen. → "open" (Sitzung geöffnet) bzw. "pending" (noch nicht begonnen) */
export async function studentEnter(page, base, code, { subject = "Politik und Wirtschaft", klass = "Q2 GK", goto = true, timeout = 15000 } = {}) {
  if (goto) await page.goto(base + "/");
  await page.locator("#code").waitFor({ timeout });
  await page.fill("#code", String(code));
  await page.getByRole("button", { name: "Sitzung öffnen" }).click();
  const state = () => page.evaluate(() => (/#\/schueler\/s\//.test(location.hash) ? "open" : document.querySelector("#choose-h") ? "choose" : document.querySelector(".pending-box") ? "pending" : null));
  let s = null;
  for (let i = 0; i < timeout / 100 && !s; i++) { s = await state(); if (!s) await page.waitForTimeout(100); }
  if (s === "choose") {
    await page.getByRole("button", { name: subject }).first().click();
    await page.getByRole("button", { name: klass, exact: true }).click();
    await page.getByRole("button", { name: "Speichern und weiter" }).click();
    s = null;
    for (let i = 0; i < timeout / 100 && !s; i++) { s = await state(); if (s === "choose") s = null; if (!s) await page.waitForTimeout(100); }
  }
  if (!s) throw new Error("Schülerzugang: weder Sitzung noch Hinweis nach dem Code " + code);
  return s;
}

/* Nur im Test: alle aufklappbaren Bereiche der Sitzungsseite (details.card.fold) und die Druckaufträge der Startseite sind aufgeklappt – die Prüfungen der
   Inhalte bleiben so unabhängig davon, welche Bereiche die Seite gerade zuklappt (Nachtrag 53). Das echte Zu- und Aufklappen prüft ein eigener Schritt in einem
   Kontext ohne diese Hilfe (newContext({ realFolds: true })). */
export const OPEN_FOLDS = () => {
  const open = () => {
    for (const d of document.querySelectorAll("details.card.fold")) if (!d.open) d.open = true;
    for (const b of document.querySelectorAll("#pn-toggle[aria-expanded='false']")) if (!b.dataset.e2eOpened) { b.dataset.e2eOpened = "1"; b.click(); }
  };
  const start = () => new MutationObserver(open).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
  if (document.documentElement) start(); else document.addEventListener("DOMContentLoaded", start);
};

/* Nach „Bis hier gezeigt“ in der Präsentation (Nachtrag 52) öffnet sich das Fenster „Verlaufsplan und Hausaufgabe“ über der Präsentation – schließen, damit die
   Tasten wieder an die Präsentation gehen. Fehlt das Fenster, ist das ein Fehler (Umbau 4.H2). → Text des Fensters */
const MARKED = '.modal[aria-label="Verlaufsplan und Hausaufgabe"]';
export async function closeMarked(page, timeout = 10000) {
  const dlg = page.locator(MARKED);
  await dlg.waitFor({ timeout });
  const text = await dlg.textContent();
  await dlg.locator("header").getByRole("button", { name: "Schließen" }).click();
  await dlg.waitFor({ state: "detached", timeout });
  return text;
}
/* Liegt das Fenster wirklich oben? In der Mitte und an den Ecken muss ein Klick das Fenster selbst treffen (isVisible() erkennt Verdecktes nicht) */
export const markedOnTop = async (page) => {
  const bad = await page.evaluate((sel) => {
    const m = document.querySelector(sel);
    if (!m) return "kein Fenster";
    // elementFromPoint überspringt inert-Elemente (die Präsentation unter dem Fenster): kurz aufheben, sonst fiele Verdecktes nicht auf. Meldungen dürfen darüber liegen.
    const held = [...document.querySelectorAll("[inert]")];
    held.forEach((e) => { e.inert = false; });
    const r = m.getBoundingClientRect(), x0 = r.left + 16, x1 = r.right - 16, y0 = r.top + 16, y1 = r.bottom - 16;
    const out = [[(x0 + x1) / 2, (y0 + y1) / 2], [x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return m.contains(hit) || (hit && hit.closest("#toasts")) ? "" : Math.round(x) + "/" + Math.round(y) + ": " + (hit ? hit.tagName + "." + hit.className : "nichts (außerhalb des Bilds)");
    }).filter(Boolean).join("; ");
    held.forEach((e) => { e.inert = true; });
    return out;
  }, MARKED);
  if (bad) console.log("markedOnTop: " + bad);
  return !bad;
};
