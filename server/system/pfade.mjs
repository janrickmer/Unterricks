// pfade.mjs – Orte und Benutzer auf dem Server (Paket 1.H6; ZIELBILD 4.1, Namen hier festgelegt und in der LANDKARTE beschrieben).
// Alle Module der Systemebene nehmen ihre Pfade aus diesem Objekt; Tests reichen ein eigenes mit Wegwerf-Verzeichnissen herein.
export const REPO_URL = "https://github.com/janrickmer/Unterricks.git";
export const INSTANZEN = ["live", "test"];
export const BRANCH = { live: "live", test: "umbau" };
export const NAMEN = { live: "unterricks.de", test: "test.unterricks.de", system: "system.unterricks.de", www: "www.unterricks.de" };
export const BENUTZER = {
  live: "uk-live", test: "uk-test", druckLive: "uk-druck-live", druckTest: "uk-druck-test",
  system: "uk-system", oeffner: "uk-oeffner", bau: "uk-bau", caddy: "uk-caddy",
};
export const DRUCK_PORT = { live: 8801, test: 8802 };
/* Beiseitegelegte Bestände von „live“ (Ernstfall, Umzug), Zahl = Zeit: Die Nachtsicherung löscht sie, das Ausrollen meldet, was danach noch da ist. */
export const LIVE_ALT_RE = /^live\.(?:leer|vor-umzug)-(\d+)$/;
/* Adresse des Druckers für die Instanz (RENDER_MOCK_URL in ihrer Umgebungsdatei). Mit Pfad: worker/render.js nimmt nur http://127.0.0.1:<Port>/… an
   (printerUrlOk) – ohne Pfad lehnte die Laufzeit jeden Druck mit „nur für lokale Tests“ ab (so bis 1.H6 Teil B auf dem Server). */
export const druckerAdresse = (instanz) => "http://127.0.0.1:" + DRUCK_PORT[instanz] + "/pdf";
/** Dienste, die laufen sollen – das Ausrollen sieht bei jedem Lauf nach (Statusseite „Dienste“; nach einem Neustart kommen sie von selbst wieder) */
export const DIENSTE = ["unterricks-live.service", "unterricks-test.service", "unterricks-live.socket", "unterricks-test.socket", "unterricks-druck-live.socket", "unterricks-druck-test.socket", "unterricks-system.service",
  "unterricks-oeffner.service", "unterricks-caddy.service", "unterricks-ausrollen.timer", "unterricks-sicherung.timer", "nftables.service"];

export function pfade(wurzel = "") {
  const p = (x) => wurzel + x;
  return {
    wurzel,
    repo: p("/opt/unterricks/repo.git"),              // Spiegel des öffentlichen Repositorys (root)
    system: p("/opt/unterricks/system"),              // <hash>/ = freigegebene Stände der Systemebene, aktuell → einer davon
    node: p("/opt/unterricks/node"),                  // <version>/bin/node
    caddy: p("/opt/unterricks/caddy"),                // <version>/caddy
    chromium: p("/opt/unterricks/chromium"),          // Browser für den Drucker (PLAYWRIGHT_BROWSERS_PATH)
    werkzeug: p("/opt/unterricks/werkzeug"),          // npm-Pakete der Systemebene (playwright-core für die Chromium-Installation)
    srv: p("/srv/unterricks"),                        // <instanz>/staende/<hash>/, <instanz>/aktuell
    daten: p("/var/lib/unterricks"),                  // <instanz>/ = Datenverzeichnis (nur die Instanz)
    zustand: p("/var/lib/unterricks/zustand"),        // Zustand der Systemebene (nur root)
    status: p("/var/lib/unterricks/status"),          // Statusseite (öffentlich, Caddy liest)
    systemDienst: p("/var/lib/unterricks/system"),    // root:uk-system 0750 – wartend.json, schluessel.json, systemcode.json (von root geschrieben)
    systemEigen: p("/var/lib/unterricks/system/dienst"),   // uk-system 0700 – passwort.json, fehlversuche.json, hochgeladen/
    vermerke: p("/var/lib/unterricks/system/vermerke"),    // uk-system 0700 – Freigabe-Vermerke, root liest und löscht
    oeffner: p("/var/lib/unterricks/oeffner"),        // Wegwerf-Bereich des Öffners (uk-oeffner)
    umzug: p("/var/lib/unterricks/umzug"),            // Daten-Umzug (1.H7): Spiegel des Altsystems, Vergleiche, Berichtschlüssel (nur root, 0700)
    sicherungen: p("/var/backups/unterricks"),        // nächtliche Sicherungen der Instanz „live“ (nur root)
    etc: p("/etc/unterricks"),                        // Umgebungsdateien, Codes (root; je Instanz für ihren Dienst lesbar)
    sockets: p("/run/unterricks"),                    // live/, test/ (Sockets von systemd, Ordner root), system/, oeffner/ – Unix-Sockets
    caddyDaten: p("/var/lib/unterricks-caddy"),       // Zertifikate (uk-caddy)
    caddyfile: p("/etc/unterricks/Caddyfile"),
    installation: p("/var/lib/unterricks/installation.json"),
    auftraegeNeu: p("/var/lib/unterricks/zustand/auftraege"),
  };
}
