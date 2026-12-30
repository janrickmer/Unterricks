// schueleransicht.mjs – End-to-End-Prüfung von Umbau 4.H3: „Schüleransicht ausprobieren“. Eigener Kurs PoWi 9H mit einer Sitzung in einer Woche, frei erfunden.
// ctx = {tp (Seite der Lehrkraft, angemeldet), BASE, T (Fetch mit Anmeldung), ok, OUT, SHOT}
import { join } from "node:path";

export async function schuelerAnsichtE2E({ tp, BASE, T, ok, OUT, SHOT }) {
  const { berlinToday, addDays } = await import("../../public/shared.js");
  const V = await import("../../public/studentpreview.js");
  const day = addDays(berlinToday(), 7);
  const u = (await T("POST", "/api/teacher/units", { subject: "powi", klass: "9H", title: "Vorschau (Test)", params: { start: day, end: day,
    weekdays: [{ day: new Date(day + "T12:00:00Z").getUTCDay(), minutes: 45, time: "10:00" }] } })).data.unit;
  await T("PATCH", "/api/teacher/units/" + u.id, { plan: { titel: "Vorschau (Test)", lernaufgabe: "Plakat" }, rows: [{ stundenfrage: "Was zeigt die Vorschau?", ablauf: ["Einstieg"], date: day, time: "10:00", minutes: 45 }] });
  const l = (await T("POST", "/api/teacher/units/" + u.id + "/sessions")).data.unit.lessons[0];
  await T("PATCH", "/api/teacher/lessons/" + l.id, { homework: "Lies S. 12." });
  await T("POST", "/api/teacher/lessons/" + l.id + "/texts", { area: "student", title: "Merkblatt", text: "Ein Satz zum Nachlesen." });
  await T("POST", "/api/teacher/lessons/" + l.id + "/texts", { area: "teacher", title: "Nur für mich", text: "GEHEIMLOESUNG" });

  await tp.goto(BASE + "/#/lk/s/" + l.id);
  const btn = tp.locator(".pagehead #st-try");
  await btn.waitFor({ timeout: 15000 });
  const bb = await btn.boundingBox();
  ok(await btn.getAttribute("target") === "_blank" && await tp.locator("#gs-try").count() === 0 && bb.y + bb.height <= tp.viewportSize().height,
    "Sitzungsseite: „Schüleransicht ausprobieren“ oben im Kopf, neuer Tab");
  const [pv] = await Promise.all([tp.context().waitForEvent("page"), btn.click()]);
  const sent = [];
  pv.on("request", (q) => { if (/\/api\/(student|live)\//.test(q.url())) sent.push(q.url()); });
  pv.on("websocket", (w) => sent.push(w.url()));
  await pv.locator(".previewbar").waitFor({ timeout: 15000 });
  await pv.getByText("Merkblatt").waitFor();
  const stored = () => pv.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  const before = await stored();
  const text = () => pv.locator("#app").textContent();
  ok((await pv.locator(".preview-title").textContent()) === V.PREVIEW_TITLE && !(await text()).includes("Lies S. 12.") && !(await text()).includes("Nur für mich")
    && await pv.locator(".live, .newer-note, .topbar").count() === 0, "„Zu Beginn“: Material, keine Hausaufgabe, nichts von der Lehrkraft, kein Live-Fenster");
  await pv.getByRole("button", { name: "KI-Begriffshilfe nutzen" }).click();
  await pv.locator("#ki-ok").check();
  await pv.getByRole("button", { name: "Einwilligen und starten" }).click();
  await pv.locator("#ki-q").fill("Was ist eine Vorschau?");
  await pv.locator("#ki-q").press("Enter");
  await pv.locator(".kilog .err").waitFor({ timeout: 15000 });
  ok((await pv.locator(".kilog .err").textContent()) === V.PREVIEW_NOT_SENT && await stored() === before, "KI-Frage in der Vorschau: „" + V.PREVIEW_NOT_SENT + "“, nichts gespeichert");
  await pv.getByRole("button", { name: "Nach der Stunde" }).press("Enter");
  await pv.locator(".homework").waitFor({ timeout: 15000 });
  ok((await pv.locator(".homework").textContent()).includes("Lies S. 12.") && (await pv.locator(".preview-since").textContent()).startsWith("Für Schüler:innen gilt das ab ")
    && await pv.evaluate(() => document.activeElement && document.activeElement.textContent) === "Nach der Stunde", "„Nach der Stunde“ (Tastatur): Hausaufgabe, Hinweis ab wann, Fokus bleibt auf dem Stand");
  const sticky = await pv.evaluate(() => { window.scrollTo(0, 9999); return document.querySelector(".previewbar").getBoundingClientRect().top; });
  ok(Math.abs(sticky) < 1, "Kopfzeile bleibt beim Scrollen stehen");
  await pv.screenshot({ ...SHOT, path: join(OUT, "lehrkraft-schueleransicht.png") });
  await pv.getByRole("button", { name: "Ab der nächsten Stunde" }).click();
  await pv.locator('.preview-stands [data-stand="naechste"][aria-pressed="true"]').waitFor();
  await pv.locator(".homework").waitFor();
  ok(await stored() === before && sent.length === 0, "Speicher des Browsers unverändert, keine Anfrage als Schüler:in, keine Live-Verbindung (" + sent.join(", ") + ")");
  await pv.close();
  await T("DELETE", "/api/teacher/lessons/" + l.id);
  await T("DELETE", "/api/teacher/units/" + u.id);
}
