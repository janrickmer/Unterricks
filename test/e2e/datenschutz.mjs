// datenschutz.mjs – „Datenschutz und Impressum“ (Paket 4.H7): Link in den Fußzeilen (nicht am Beamer), Seite ohne Anmeldung, Angaben aus den Einstellungen als Text,
// „Meine Daten auf diesem Gerät“. Erfundene Angaben. ctx = {browser, tp (Lehrkraft, angemeldet), BASE, T (Fetch mit Anmeldung), ok, watch, horizontalIssues}
export async function datenschutzE2E({ browser, tp, BASE, T, ok, watch, horizontalIssues }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); watch(p, "Datenschutz");
  await p.goto(BASE + "/#/");
  await p.locator("footer.footer a.footprivacy").click();
  await p.locator("main.dspage h1").waitFor({ timeout: 15000 });
  const order = await p.evaluate(() => [...document.querySelectorAll("main.dspage h2, main.dspage hr")].map((e) => e.tagName + " " + e.textContent).join("|"));
  ok(order === "H2 Impressum|HR |H2 Datenschutzhinweis", "Seite ohne Anmeldung: Impressum, Linie, Datenschutzhinweis");
  ok((await p.locator("main.dspage").textContent()).includes("Die Angaben zum Betreiber fehlen noch."), "ohne Angaben: Hinweis statt leerer Stellen");

  await tp.goto(BASE + "/#/lk");
  await tp.getByText("Bitte tragen Sie die Angaben fürs Impressum ein.").waitFor({ timeout: 20000 });
  ok(await tp.locator("footer.tfoot a.footprivacy").count() === 1, "Lehrkraft: Link in der Fußzeile, Hinweis auf der Startseite");
  await tp.goto(BASE + "/#/lk/einstellungen");
  const card = tp.locator("#impressumcard");
  await card.waitFor({ timeout: 20000 });
  for (const [label, v] of [["Name", "Erika <b>Beispiel</b>"], ["Straße und Hausnummer", "Musterweg 1"], ["PLZ und Ort", "12345 Musterstadt"], ["E-Mail", "erika@example.org"]]) await card.getByLabel(label).fill(v);
  await card.getByRole("button", { name: "Impressum speichern" }).click();
  await card.getByText("Gespeichert.").waitFor({ timeout: 15000 });
  await p.reload(); await p.locator("main.dspage h1").waitFor({ timeout: 15000 });
  const text = await p.locator("main.dspage").textContent();
  ok(text.includes("Erika <b>Beispiel</b>") && await p.locator("main.dspage b").count() === 0 && !text.includes("fehlen noch"), "Angaben erscheinen sofort, HTML darin nur als Text");
  await p.locator("main.dspage summary").click();
  const hi = (await horizontalIssues(p)).issues;
  ok(hi.length === 0, "390 px: aufgeklappt ohne seitliches Schieben" + (hi.length ? ": " + JSON.stringify(hi) : ""));

  await p.getByRole("link", { name: "„Meine Daten auf diesem Gerät“" }).click();
  await p.getByRole("heading", { name: "Meine Daten auf diesem Gerät" }).waitFor({ timeout: 15000 });
  ok((await p.locator("main").textContent()).includes("Zu diesem Gerät ist nichts gespeichert.") && await p.evaluate(() => !localStorage.getItem("u.stoken")), "unbekanntes Gerät: keins angelegt");
  await p.goto(BASE + "/#/schueler"); await p.locator("#code").waitFor({ timeout: 15000 });
  await p.getByRole("link", { name: "Meine Daten auf diesem Gerät" }).click();
  await p.getByRole("button", { name: "Meine Daten löschen" }).click();
  await p.locator(".modal").getByRole("button", { name: "Meine Daten löschen" }).click();
  await p.getByText("Deine Daten wurden gelöscht.").waitFor({ timeout: 15000 });
  ok(await p.evaluate(() => !localStorage.getItem("u.stoken") && !localStorage.getItem("u.dev")), "gelöscht: Gerät und Einträge im Browser weg");
  await p.goto(BASE + "/#/beamer"); await p.locator(".beamer").first().waitFor({ timeout: 15000 });
  ok(await p.locator("a.footprivacy").count() === 0, "am Beamergerät kein Link");
  await ctx.close();
}
