// seiten.mjs – HTML der Systemseiten (Paket 1.H6): https://system.unterricks.de/freigabe/ und /wiederherstellung/. Ohne JavaScript, ohne fremde
// Quellen (CSP default-src 'none', Stil aus /…/stil.css), deutsch, die Lehrkraft wird gesiezt. Eingaben der Lehrkraft erscheinen nie in einer Antwort.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const REPO = "https://github.com/janrickmer/Unterricks";

export const STIL = `:root{color-scheme:light dark;--t:#1b1c1f;--h:#fff;--f:#f3f4f6;--r:#8a8d94;--a:#0b57d0;--ok:#0a6b2e;--warn:#9a3412;--fehler:#b3261e;--fokus:#0b57d0}
@media (prefers-color-scheme:dark){:root{--t:#f1f2f4;--h:#141518;--f:#1f2125;--r:#7c8088;--a:#9cc0ff;--ok:#7ad69a;--warn:#ffb38a;--fehler:#ffb4ab;--fokus:#9cc0ff}}
*{box-sizing:border-box}body{margin:0;background:var(--h);color:var(--t);font:17px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:44rem;margin:0 auto;padding:1.25rem}h1{font-size:1.6rem;margin:.5rem 0 1rem}h2{font-size:1.25rem;margin:2rem 0 .5rem}
section{background:var(--f);border:1px solid var(--r);border-radius:12px;padding:1rem 1.25rem;margin:1rem 0}
label{display:block;font-weight:600;margin:.9rem 0 .3rem}input[type=password],input[type=text],input[type=file]{width:100%;font:inherit;padding:.7rem .75rem;min-height:48px;
border:2px solid var(--r);border-radius:8px;background:var(--h);color:var(--t)}textarea{width:100%;font:inherit;min-height:5rem;padding:.6rem;border:2px solid var(--r);border-radius:8px;background:var(--h);color:var(--t)}
button{font:inherit;font-weight:600;margin-top:1rem;min-height:48px;padding:.6rem 1.2rem;border-radius:8px;border:2px solid var(--a);background:var(--a);color:var(--h);cursor:pointer}
a{color:var(--a)}:focus-visible{outline:3px solid var(--fokus);outline-offset:3px}.kennung{font:700 1.5rem/1.3 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.05em}
.hinweis{border-left:5px solid var(--a);padding:.5rem .9rem}.ok{border-left:5px solid var(--ok);padding:.5rem .9rem}.warn{border-left:5px solid var(--warn);padding:.5rem .9rem}.fehler{border-left:5px solid var(--fehler);padding:.5rem .9rem;font-weight:600}
.klein{font-size:.95rem}dl{display:grid;grid-template-columns:max-content 1fr;gap:.3rem 1rem}dt{font-weight:600}dd{margin:0}
`;

const rahmen = (titel, pfad, inhalt) => "<!DOCTYPE html>\n<html lang=\"de\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
  "<meta name=\"robots\" content=\"noindex\"><title>" + esc(titel) + " – Unterricks</title><link rel=\"stylesheet\" href=\"/" + pfad + "/stil.css\"></head><body><main>" +
  "<h1>" + esc(titel) + "</h1>" + inhalt + "</main></body></html>\n";

// Fehler werden sofort angesagt (role="alert"), alles andere höflich (role="status")
const meldung = (m) => (m ? "<p class=\"" + esc(m.art || "hinweis") + "\" role=\"" + (m.art === "fehler" ? "alert" : "status") + "\">" + esc(m.text) + "</p>" : "");
// je Formular eigene Kennungen (f = Präfix), Namen der Felder gleich
// Hinweis aus der Sicherheitsprüfung von #25: Füllt der Browser das Freigabe-Passwort selbst aus und steuert jemand diesen Browser – etwa eine
// KI-Sitzung –, ließe sich ein Stand ohne die Lehrkraft freigeben. „autocomplete=off“ hilft dagegen nicht (Chrome und Firefox füllen Passwortfelder
// trotzdem) und nähme Hilfsmitteln die Angabe nach WCAG 1.3.5; deshalb ein sichtbarer Hinweis an jedem Feld für das Freigabe-Passwort.
export const PW_HINWEIS = "Tippen Sie das Freigabe-Passwort jedes Mal selbst ein. Lassen Sie es nicht vom Browser speichern oder automatisch ausfüllen " +
  "(fragt der Browser „Passwort speichern?“, wählen Sie „Nie“): Wer Ihren Browser steuern kann – etwa eine KI-Sitzung –, könnte sonst ohne Sie einen Stand freigeben.";
const pw = (f, name, text, auto = "current-password", hinweis = true) => "<label for=\"" + f + "-" + name + "\">" + esc(text) + "</label>" +
  (hinweis ? "<p class=\"klein\" id=\"" + f + "-" + name + "-h\">" + esc(PW_HINWEIS) + "</p>" : "") +
  "<input type=\"password\" id=\"" + f + "-" + name + "\" name=\"" + name + "\" autocomplete=\"" + auto + "\" required" +
  (hinweis ? " aria-describedby=\"" + f + "-" + name + "-h\"" : "") + ">";
const code = (f) => "<label for=\"" + f + "-systemcode\">Systemcode</label><p class=\"klein\" id=\"" + f + "-systemcode-h\">Er steht auf dem Bildschirm der Remotekonsole im IONOS-Panel (Bindestriche sind egal).</p>" +
  "<input type=\"text\" id=\"" + f + "-systemcode\" name=\"systemcode\" autocomplete=\"off\" autocapitalize=\"characters\" spellcheck=\"false\" required aria-describedby=\"" + f + "-systemcode-h\">";

/** Freigabe-Seite. z: {passwortGesetzt, wartend: {stand, systemebene, auftraege, freigegeben}|null, freigegeben, verworfen (Kennung)|null, obergrenze, meldung} */
export function freigabeSeite(z) {
  const teile = [meldung(z.meldung)];
  if (!z.passwortGesetzt) {
    teile.push("<section><h2>Freigabe-Passwort festlegen</h2><p>Solange kein Freigabe-Passwort festgelegt ist, übernimmt der Server nichts Neues. " +
      "Das Passwort kennen nur Sie; geben Sie es nur auf dieser Seite ein (<strong>system.unterricks.de</strong>).</p>" +
      "<form method=\"post\" action=\"/freigabe/passwort\">" + code("fp") + pw("fp", "passwort", "Neues Freigabe-Passwort (mindestens 12 Zeichen)", "new-password") +
      pw("fp", "passwort2", "Freigabe-Passwort wiederholen", "new-password", false) + "<button type=\"submit\">Freigabe-Passwort festlegen</button></form></section>");
    return rahmen("Freigabe", "freigabe", teile.join(""));
  }
  const w = z.wartend;
  if (w && w.stand) {
    const auftraege = (w.auftraege || []).length ? "<ul>" + w.auftraege.map((a) => "<li>" + esc(a.art || "unbekannte Art") + ", Nummer " + esc(a.nummer) +
      (a.ersetzen === true ? " – <strong>ersetzt vorhandene Daten</strong>" : "") +
      (a.richtung === "hin" ? " – unterricks.de zeigt danach dieses System" : a.richtung === "zurueck" ? " – unterricks.de leitet danach wieder auf die alte Adresse um" : "") +
      (typeof a.avv === "string" ? " – Vertrag zur Auftragsverarbeitung vom " + esc(a.avv.split("-").reverse().join(".")) : "") + "</li>").join("") + "</ul>" : "keine";
    const vergleich = w.freigegeben ? REPO + "/compare/" + w.freigegeben + "..." + w.stand : REPO + "/commit/" + w.stand;
    teile.push("<section><h2>Wartender Stand</h2><p>Vergleichen Sie die Kennung mit der aus der Abschlussnachricht der Sitzung.</p>" +
      "<p>Kennung: <span class=\"kennung\">" + esc(w.stand.slice(0, 12)) + "</span></p><p class=\"klein\">Vollständig: <code>" + esc(w.stand) + "</code></p><dl><dt>Ändert die Systemebene</dt><dd>" + (w.systemebene ? "ja" : "nein") + "</dd>" +
      "<dt>Enthaltene Aufträge</dt><dd>" + auftraege + "</dd></dl><p><a href=\"" + esc(vergleich) + "\" rel=\"noopener noreferrer\" target=\"_blank\">Änderungen auf GitHub ansehen (neuer Tab)</a></p>" +
      "<form method=\"post\" action=\"/freigabe/bestaetigen\"><input type=\"hidden\" name=\"stand\" value=\"" + esc(w.stand) + "\">" + pw("fb", "passwort", "Freigabe-Passwort") +
      (z.obergrenze ? "<p class=\"warn\">Es gab in der letzten Stunde viele Fehlversuche. Bitte geben Sie zusätzlich den Systemcode ein.</p>" + code("fb") : "") +
      "<button type=\"submit\">Diesen Stand freigeben</button></form></section>");
  } else {
    teile.push("<section><h2>Kein wartender Stand</h2><p>Zurzeit wartet kein neuer Stand auf Ihre Freigabe." + (z.freigegeben ? " Zuletzt freigegeben: <span class=\"kennung\">" + esc(z.freigegeben.slice(0, 12)) + "</span>" : "") + "</p>" +
      (z.verworfen ? "<p>Der Stand <span class=\"kennung\">" + esc(z.verworfen.slice(0, 12)) + "</span> an <code>live</code> baut nicht auf dem freigegebenen Stand auf und " +
        "kann deshalb nicht freigegeben werden. Einen Stand zurücknehmen geht über einen neuen Stand, der die Änderung rückgängig macht.</p>" : "") + "</section>");
  }
  teile.push("<section><h2>Freigabe-Passwort neu festlegen</h2><p>Falls Sie es vergessen haben: Mit dem Systemcode legen Sie ein neues fest.</p>" +
    "<form method=\"post\" action=\"/freigabe/passwort\">" + code("fn") + pw("fn", "passwort", "Neues Freigabe-Passwort (mindestens 12 Zeichen)", "new-password") +
    pw("fn", "passwort2", "Freigabe-Passwort wiederholen", "new-password", false) + "<button type=\"submit\">Neu festlegen</button></form></section>");
  teile.push("<p class=\"klein\"><a href=\"/wiederherstellung/\">Zur Seite der Wiederherstellung</a></p>");
  return rahmen("Freigabe", "freigabe", teile.join(""));
}

const schluesselFeld = (f) => "<label for=\"" + f + "-schluessel\">Wiederherstellungsschlüssel</label><p class=\"klein\" id=\"" + f + "-schluessel-h\">Beginnt mit „UKS1-“. Er bleibt nur während dieser Prüfung im Arbeitsspeicher des Servers und wird nie gespeichert.</p>" +
  "<textarea id=\"" + f + "-schluessel\" name=\"schluessel\" autocomplete=\"off\" autocapitalize=\"characters\" spellcheck=\"false\" required aria-describedby=\"" + f + "-schluessel-h\"></textarea>";
const dateiFeld = (f) => "<label for=\"" + f + "-datei\">Sicherung (eine ganze, dazu beliebig viele „nur Neues“)</label><input type=\"file\" id=\"" + f + "-datei\" name=\"datei\" multiple required accept=\".uksich\">";

/** Seite der Wiederherstellung. z: {passwortGesetzt, obergrenze, meldung, bericht} */
export function wiederherstellungSeite(z) {
  const t = [meldung(z.meldung)];
  if (z.bericht) {
    const b = z.bericht;
    t.push("<section><h2>Ergebnis</h2><dl><dt>Instanz</dt><dd>" + esc(b.instanz) + "</dd><dt>Dateien der Kette</dt><dd>" + esc(b.glieder) + "</dd>" +
      "<dt>Tabellen</dt><dd>" + esc(b.tabellen) + "</dd><dt>Zeilen</dt><dd>" + esc(b.zeilen) + "</dd><dt>Dateien der Ablage</dt><dd>" + esc(b.objekte) + "</dd>" +
      "<dt>Prüfsumme</dt><dd><code>" + esc(String(b.pruefsumme || "").slice(0, 16)) + "…</code></dd></dl></section>");
  }
  if (!z.passwortGesetzt) t.push("<p class=\"warn\">Es ist noch kein Freigabe-Passwort festgelegt. „Schlüssel prüfen“ und „Probe“ brauchen es – bitte zuerst auf der <a href=\"/freigabe/\">Freigabe-Seite</a> festlegen.</p>");
  const extra = (f) => (z.obergrenze ? "<p class=\"warn\">Es gab in der letzten Stunde viele Fehlversuche. Bitte geben Sie zusätzlich den Systemcode ein.</p>" + code(f) : "");
  t.push("<section><h2>Schlüssel prüfen</h2><p>Zeigt, ob Ihr verwahrter Schlüssel zum hinterlegten passt – damit ein verlorener Schlüssel nicht erst im Ernstfall auffällt.</p>" +
    "<form method=\"post\" action=\"/wiederherstellung/pruefen\">" + pw("wk", "passwort", "Freigabe-Passwort") + extra("wk") + schluesselFeld("wk") + "<button type=\"submit\">Schlüssel prüfen</button></form></section>");
  t.push("<section><h2>Probe</h2><p>Die Datei wird in einen Wegwerf-Bereich zurückgespielt, gezählt, verglichen und wieder gelöscht. Es bleibt nichts zurück.</p>" +
    "<form method=\"post\" action=\"/wiederherstellung/probe\" enctype=\"multipart/form-data\">" + pw("wp", "passwort", "Freigabe-Passwort") + extra("wp") + schluesselFeld("wp") + dateiFeld("wp") +
    "<button type=\"submit\">Probe starten</button></form><p class=\"klein\">Große Dateien brauchen eine Weile; lassen Sie die Seite offen, bis das Ergebnis erscheint.</p></section>");
  t.push("<section><h2>Ernstfall</h2><p class=\"warn\">Nur für einen neu eingerichteten Server: Die Sicherung wird in die <strong>leere</strong> Instanz unterricks.de eingespielt. " +
    "Enthält sie schon Daten, lehnt der Server ab. In den Testserver wird nie etwas eingespielt.</p>" +
    "<form method=\"post\" action=\"/wiederherstellung/ernstfall\" enctype=\"multipart/form-data\">" + code("we") + schluesselFeld("we") + dateiFeld("we") +
    "<button type=\"submit\">Ernstfall: in die leere Instanz einspielen</button></form></section>");
  t.push("<p class=\"klein\"><a href=\"/freigabe/\">Zur Freigabe-Seite</a> · Den Stand der Einspielung zeigt die Statusseite unter unterricks.de/status/.</p>");
  return rahmen("Wiederherstellung", "wiederherstellung", t.join(""));
}
