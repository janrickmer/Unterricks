// datenschutz.js – „Datenschutz und Impressum“ (#/datenschutz, Paket 4.H7, E48–E54, E57): ohne Anmeldung lesbar. Der Wortlaut steht in datenschutzText(),
// die Angaben zum Betreiber kommen aus den Einstellungen (GET /api/impressum) und werden nur als Text eingesetzt. Fristen: test/unit/datenschutz.test.mjs.
import { h, clear, api, pageHead } from "./ui.js";

export const MISSING = "Die Angaben zum Betreiber fehlen noch.";
export const UNLOADED = "Die Angaben zum Betreiber lassen sich gerade nicht laden.";
export const STAND = "Dezember 2026";

/* impr = {name, street, city, email} oder null. Blöcke: ["h2"|"h3"|"p"|"small", Text], ["lines", [..]], ["ul", [..]], ["hr"], ["table", [[..]]], ["more", [Blöcke]].
   **fett** im Text; {meine} wird zum Link auf „Meine Daten auf diesem Gerät“. */
export function datenschutzText(impr, missing = MISSING) {
  const address = impr ? [impr.name, impr.street, impr.city, "Deutschland"] : null;
  return [
    ["h2", "Impressum"],
    ...(impr ? [["p", "Angaben gemäß § 18 Abs. 1 Medienstaatsvertrag (MStV)"], ["lines", address], ["p", "E-Mail: " + impr.email]] : [["p", missing]]),
    ["p", "Unterricks ist ein nicht kommerzielles Angebot und wird unentgeltlich bereitgestellt."],
    ["hr"],
    ["h2", "Datenschutzhinweis"],
    ["h3", "Kurz gesagt"],
    ["p", (impr ? "Verantwortlich ist " + impr.name.replace(/[*{}]/g, "") + "." : missing) + " Unterricks ist ein privates, kostenloses Angebot und kein Angebot einer Schule. Du brauchst kein Konto und " +
      "musst deinen Namen nicht angeben, außer im Escape-Room. Unterricks erkennt dein Gerät an einer zufälligen Kennung wieder. Was du bei Umfragen, Wortwolken und Textbündeln " +
      "einträgst, wird ohne Namen gesammelt. Die Daten liegen auf einem Server in Deutschland. Ausnahmen, zum Beispiel KI-Hilfen und Videos, stehen unten bei „Wer bekommt Daten?“."],
    ["more", [
      ["h3", "Wer ist verantwortlich?"],
      ...(impr ? [["lines", [...address, "E-Mail: " + impr.email]]] : [["p", missing]]),
      ["p", "Bei Fragen kannst du dich dorthin oder direkt an deine Lehrkraft wenden."],
      ["h3", "Welche Daten verarbeitet Unterricks?"],
      ["h4", "Wenn du eine Unterrichtssitzung öffnest"],
      ["ul", ["**Dein Gerät:** eine zufällige Kennung, die Klasse und das Fach, die du auswählst, und wann das Gerät zum ersten Mal und zuletzt da war.",
        "**Deine Sitzungen:** welche Unterrichtssitzungen dieses Gerät geöffnet hat und wann zum ersten Mal."]],
      ["h4", "Wenn du bei Umfragen, Wortwolken und Textbündeln mitmachst"],
      ["ul", ["**Die Ergebnisse sind keine personenbezogenen Daten.** Gespeichert werden nur Zahlen, Begriffe und Texte, ohne Namen und ohne Angabe, von welchem Gerät sie kommen.",
        "Damit das so bleibt, schreib nichts hinein, woran man dich oder andere erkennt. Deine Texte können vor der Klasse gezeigt werden. Machen nur sehr wenige mit, lässt sich eine Antwort manchmal erraten.",
        "Damit jedes Gerät nur einmal abstimmt, merkt sich Unterricks getrennt davon einen Prüfwert des Geräts. Er wird 6 Stunden nach der letzten Eingabe gelöscht."]],
      ["h4", "Wenn du sonst mitmachst"],
      ["ul", ["**Bewertung von Argumenten:** Gezeigt werden nur Summen. Damit du deine Punkte ändern kannst, sind sie bis 6 Stunden nach der letzten Bewertung mit einem Prüfwert deines Geräts verbunden. Danach bleiben nur die Summen.",
        "**Argumentationswippe:** Sie bleibt auf deinem Gerät. Nur wenn du auf „Meine Argumentationswippe würde ich im Plenum kurz zeigen“ klickst und zustimmst, bekommt deine Lehrkraft sie zusammen mit dem Kürzel, das du einträgst. Sie kann sie dann der Klasse zeigen und mit dem Kürzel als Bild speichern. Beim Zeigen kann die Klasse dein Kürzel in der Liste sehen. Damit du die Freigabe zurücknehmen kannst, steht dabei ein Prüfwert deines Geräts.",
        "**KI-Hilfen:** Unterricks speichert weder, was du schreibst, noch die Antworten. Es zählt nur, wie oft dein Gerät fragt.",
        "**Escape-Room:** Name, Geburtsdatum und Klasse bleiben in deinem Browser. Sie stehen in der Datei, die du selbst herunterlädst, und werden beim Tunnel an das Feibeitsblatt übergeben."]],
      ["h4", "Fotos von der Tafel"],
      ["p", "Deine Lehrkraft kann Fotos vom Tafelbild zur Sitzung hochladen. Personen sollen darauf nicht zu sehen sein."],
      ["h4", "Technische Daten"],
      ["p", "Bei jedem Aufruf überträgt dein Gerät seine Internetadresse (IP-Adresse). Unterricks führt kein Protokoll darüber, wer welche Seite aufruft. Wenn ein Gerät neu dazukommt und bei Fehlversuchen, etwa falschen Sitzungscodes, speichert es zum Schutz vor Missbrauch einen Prüfwert der IP-Adresse und zählt mit. Bei falschen Codes, KI-Hilfen und freigegebenen Argumentationswippen zählt es auch je Gerät."],
      ["h4", "Für Eltern und Kolleg:innen"],
      ["p", "Eltern brauchen kein Konto. Wer den Link hat, sieht die freigegebene Sitzung; Zugriffe darauf zeichnet Unterricks nicht auf. Bei Kolleg:innen speichert Unterricks den Namen, den die Lehrkraft für ihren Zugang einträgt, und wann der Zugang zuletzt benutzt wurde."],
      ["h3", "Was speichert Unterricks in deinem Browser?"],
      ["p", "Unterricks setzt keine Cookies. Es speichert in deinem Browser nur, was für die Funktionen nötig ist: den Schlüssel, an dem es dein Gerät erkennt, deine Zustimmung zu den KI-Hilfen, ob du schon abgestimmt hast, deine eigenen Einträge, deine Argumentationswippen, den Zwischenstand im Escape-Room, die Haken an erledigten Stationen und dein gewähltes Fallbeispiel, dazu kurze Merker für den geöffneten Tab, etwa nach dem Laden einer neuen Version. Auf einem geteilten Gerät können andere das sehen. Löschst du die Websitedaten in deinem Browser, ist es weg."],
      ["h3", "Wozu und auf welcher Grundlage?"],
      ["ul", ["**Unterricht begleiten** (Sitzungen öffnen, live mitmachen, Material laden): Art. 6 Abs. 1 Buchst. b DSGVO.",
        "**Betrieb und Schutz vor Missbrauch:** Art. 6 Abs. 1 Buchst. f DSGVO, das berechtigte Interesse an einer sicheren und zuverlässigen Seite. Dagegen kannst du Widerspruch einlegen.",
        "**KI-Hilfen, eingebettete Videos und die Freigabe deiner Argumentationswippe:** deine Einwilligung, Art. 6 Abs. 1 Buchst. a DSGVO. Du kannst sie jederzeit für die Zukunft zurücknehmen.",
        "**Speichern in deinem Browser:** § 25 Abs. 2 Nr. 2 TDDDG, weil es für die gewünschte Funktion nötig ist; bei Videos von YouTube deine Einwilligung (§ 25 Abs. 1 TDDDG)."]],
      ["h3", "Wer bekommt Daten?"],
      ["ul", ["**Deine Lehrkraft** sieht die Ergebnisse der Umfragen, Sammlungen und Bewertungen ohne Namen. Eine freigegebene Argumentationswippe sieht sie mit deinem Kürzel; zeigt sie die Wippen der Klasse, kann auch die Klasse das Kürzel sehen.",
        "**IONOS SE** (Montabaur) stellt den Server bereit, er steht in Berlin. Mit IONOS besteht ein Vertrag zur Auftragsverarbeitung.",
        "**OVHcloud** (OVH GmbH, Rechenzentrum in der EU) beantwortet die KI-Hilfen. Der Dienst bekommt deine Nachricht, die letzten Fragen und Antworten dieses Gesprächs sowie Fach, Jahrgangsstufe und Thema, in einer normalen Stunde auch den geplanten Ablauf. In einer Selbstlern-Phase bekommt die Begriffshilfe die Titel und Arten der Stationen, der Erklär-Chatbot den Auftrag seiner Station mit den Hinweisen der Lehrkraft, was in die Erklärung gehört. Deinen Namen und die Kennung deines Geräts bekommt er nicht. Laut Vertrag speichert er die Eingaben nicht und trainiert damit keine KI. Den bei deiner Zustimmung eingerichteten Dienst nennt das Fenster, in dem du zustimmst.",
        "**Claude von Anthropic** hilft der Lehrkraft beim Planen. **Eine Klassenliste mit Namen geht nicht an Claude; Unterricks hat keine.** Claude erfährt nur, welche Klassen es gibt, wie viele Schüler:innen eine Klasse hat, den Stundenplan und die Planung. Liest Claude eine Sitzung, bekommt es je nach Schule auch den Sitzungscode oder die Hinweise für Eltern und die Ergebnisse von Umfragen, Wortwolken und Textbündeln. Diese Ergebnisse sind keine personenbezogenen Daten: Unterricks hängt an sie keinen Namen und keine Angabe zum Gerät. Was du selbst in einen Text schreibst, geht so an Claude, außer deine Lehrkraft blendet ihn aus. Freigegebene Argumentationswippen, Fotos von der Tafel, Kennungen von Geräten, Links für Eltern und Namen von Kolleg:innen bekommt Claude nicht. Anbieter in Europa ist Anthropic Ireland, Limited (Dublin); Daten gelangen auch auf Server in den USA.",
        "**YouTube (Google Ireland Limited)** bekommt erst Daten, wenn du ein Video startest: deine IP-Adresse, technische Daten deines Geräts und welches Video du ansiehst. Google kann dabei Daten in deinem Browser speichern und in den USA verarbeiten.",
        "**Feibeitsblatt** (feibeitsblatt.janrickmer.de) ist eine eigene Seite mit eigenem Datenschutzhinweis. Aus dem Escape-Room bekommt es deine Angaben und deinen Zwischenstand, wenn du durch den Tunnel gehst.",
        "**Cloudflare, Inc. (USA):** Dort lief Unterricks bis zum 28.12.2026. Die alten Daten liegen dort noch, bis die alte Anlage abgeschaltet wird; ein Datum dafür steht noch nicht fest. Wer eine alte Adresse öffnet, wird von dort weitergeleitet."]],
      ["h3", "Wie lange bleiben die Daten?"],
      ["table", [["Was", "Wie lange"],
        ["Kennung deines Geräts und welche Sitzungen es geöffnet hat", "bis du sie löschst, sonst 12 Monate nach der letzten Nutzung"],
        ["Prüfwerte bei Umfragen, Sammlungen und Bewertungen", "6 Stunden nach der letzten Eingabe"],
        ["Ergebnisse von Umfragen, Sammlungen und Bewertungen, Material, Fotos", "bis deine Lehrkraft die Sitzung oder das Schuljahr löscht"],
        ["Freigegebene Argumentationswippe mit Kürzel", "bis du die Freigabe zurücknimmst, sonst 14 Tage nach der Sitzung; ein Bild, das deine Lehrkraft gespeichert hat, löscht sie selbst"],
        ["Papierkorb: ausgefallene Sitzungen und was Claude im Auftrag der Lehrkraft löscht, samt Material, Fotos, Ergebnissen und der Angabe, welche Geräte die Sitzung geöffnet hatten", "30 Tage, danach in den folgenden Nächten endgültig gelöscht"],
        ["Prüfwert der IP-Adresse und Zähler, auch je Gerät", "zwei bis drei Tage"],
        ["Name und letzte Nutzung eines Zugangs für Kolleg:innen", "bis die Lehrkraft den Zugang oder das Schuljahr löscht"],
        ["Technische Fehlerprotokolle des Servers", "14 Tage"]]],
      ["h4", "Kopien und Sicherungen"],
      ["ul", ["**Sicherungen auf dem Server:** 14 tägliche und 8 wöchentliche Stände. Gelöschtes kann darin noch rund zwei Monate stehen. Vor einer Aktualisierung entsteht eine weitere Sicherung; sie bleibt höchstens 14 Tage. Auch Prüfwerte, die beim Sichern noch nicht gelöscht waren, verschwinden erst mit der Sicherung.",
        "**Sicherungen der Lehrkraft:** Sie lädt verschlüsselte Sicherungen herunter und bewahrt sie so lange auf, wie sie sie braucht.",
        "**Testkopie:** Neue Funktionen werden mit einer Kopie der Daten auf demselben Server geprüft. Zugänge, freigegebene Argumentationswippen und die Liste der Geräte sind darin entfernt, die Inhalte aus dem Unterricht nicht. Sie wird 30 Tage nach dem letzten Auffrischen gelöscht.",
        "**Nach einer Störung** können gelöschte Dateien bis zu 14 Tage länger auf dem Server liegen.",
        "**Umzug auf den neuen Server:** Eine vollständige Kopie der alten Daten bleibt bis zum 25.01.2027 auf dem Server, damit sich Fehler des Umzugs noch finden und beheben lassen. Gelingt das Löschen nicht gleich, zeigt es die Statusseite.",
        "**Zwischenstände** beim Umziehen und Sichern werden in der Regel nach wenigen Minuten gelöscht. Bleibt einer liegen, zeigt das die Statusseite, bis er gelöscht ist. Sie ist öffentlich und enthält nur technische Angaben zum Server, keine Daten über Schüler:innen, Eltern oder Kolleg:innen."]],
      ["h3", "Musst du Unterricks nutzen?"],
      ["p", "Umfragen, Wortwolken, Textbündel, Bewertungen, KI-Hilfen und Videos sind freiwillig. Wenn du Unterricks nicht nutzen möchtest, sprich deine Lehrkraft an: Du bekommst das Material dann auf einem anderen Weg."],
      ["h3", "Deine Rechte"],
      ["p", "Du kannst Auskunft über deine Daten verlangen, sie berichtigen oder löschen lassen, ihre Verarbeitung einschränken lassen, sie in einem gängigen Format bekommen und der Verarbeitung widersprechen."],
      ["p", "Unterricks kennt deinen Namen nicht, höchstens ein Kürzel, das du selbst freigibst. Deshalb geht das am einfachsten auf deinem Gerät: Unter {meine} siehst du, was gespeichert ist, und kannst es löschen. Einzelne Stimmen und Einträge lassen sich keinem Namen zuordnen und deshalb nicht heraussuchen."],
      ["p", "Du kannst dich auch bei der Datenschutz-Aufsichtsbehörde beschweren: Der Hessische Beauftragte für Datenschutz und Informationsfreiheit, Wilhelmstraße 7, 65185 Wiesbaden, datenschutz.hessen.de."],
      ["small", "Stand: " + STAND],
    ]],
  ];
}

const rich = (text) => text.split(/(\*\*[^*]+\*\*|\{meine\})/).filter(Boolean).map((t) =>
  t === "{meine}" ? h("a", { href: "#/schueler/daten", text: "„Meine Daten auf diesem Gerät“" }) : t.startsWith("**") ? h("strong", { text: t.slice(2, -2) }) : t);
function block([kind, x]) {
  if (kind === "hr") return h("hr", { class: "dsline" });
  if (kind === "lines") return h("p", null, x.flatMap((l, i) => (i ? [h("br"), l] : [l])));
  if (kind === "ul") return h("ul", null, x.map((li) => h("li", null, rich(li))));
  if (kind === "table") return h("table", { class: "dstable" }, h("thead", null, h("tr", null, x[0].map((c) => h("th", { scope: "col", text: c })))),
    h("tbody", null, x.slice(1).map((r) => h("tr", null, h("th", { scope: "row", text: r[0] }), h("td", { text: r[1] })))));
  if (kind === "more") return h("details", { class: "dsmore" }, h("summary", { text: "Alle Informationen zum Datenschutz" }), x.map(block));
  return h(kind === "small" ? "p" : kind, kind === "small" ? { class: "small muted" } : null, rich(x));
}

export async function privacyPage(app) {
  const main = h("main", { class: "narrow dspage", "data-settle": "" }, h("div", { class: "skeleton", text: "Lade …" }));
  app.render(main, app.footer());
  // gedruckt wird alles, auch das Zugeklappte
  const open = () => main.querySelectorAll("details").forEach((d) => { d.open = true; });
  addEventListener("beforeprint", open);
  app.onLeave(() => removeEventListener("beforeprint", open));
  // der Hinweis steht im Modul und bleibt auch lesbar, wenn die Angaben gerade nicht zu laden sind (dann nie „fehlen noch“)
  let impr = null, failed = false;
  try { impr = (await api("GET", "/api/impressum")).impressum; } catch { failed = true; }
  clear(main).append(pageHead({ title: "Datenschutz und Impressum" }), h("div", { class: "card" }, datenschutzText(impr, failed ? UNLOADED : MISSING).map(block)));
}
