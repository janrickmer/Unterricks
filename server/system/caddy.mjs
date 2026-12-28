// caddy.mjs – erzeugt die Konfiguration von Caddy (Paket 1.H6, ZIELBILD 4.1). Nur Namen, die schon auf den Server zeigen, bekommen einen Block
// (sonst würde Caddy vergeblich Zertifikate anfordern und an die Grenzen von Let's Encrypt stoßen). Kein Zugriffsprotokoll; das
// Fehlerprotokoll verliert Anfrage, Adresse, IP und Fehlertext; Fehler einzelner Anfragen (http.log.error) schreibt es gar nicht (bei einem Neustart einer Instanz stünde dort sonst „/mcp/<Schlüssel>“).
// Verwaltungsschnittstelle aus. /freigabe/ und /wiederherstellung/ gibt es nur im eigenen Block für system.unterricks.de.
import { resolve4 } from "node:dns/promises";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { NAMEN } from "./pfade.mjs";

/** Alte Adresse von Unterricks (Altsystem): Dorthin leitet unterricks.de um, solange die Vordertür nicht auf „live“ steht (Auftrag `vordertuer`, 2.H1) */
export const ALTE_ADRESSE = "https://unterricks.janrickmer.de/";
export const MAX_ANFRAGE = "110MB";          // etwas über MAX_FILE (100 MiB) der Anwendung
export const MAX_SICHERUNG = "45GB";         // hochgeladene Sicherungen (MAX_GESAMT 40 GiB plus Verschlüsselung)

/* Browser merken sich ein Jahr lang, diese Namen nur über HTTPS zu öffnen (bis Abnahme 2 galt ein Tag). Bewusst ohne includeSubDomains und ohne
   Vorab-Liste (DREHBUCH O7): Andere Namen unter der Domain bleiben unberührt. */
const HSTS = "max-age=31536000";

/** Felder des Fehlerprotokolls, die nie geschrieben werden */
export const PROTOKOLL_OHNE = ["request", "uri", "host", "remote_ip", "remote_port", "client_ip", "error", "upstream", "headers", "resp_headers", "user_id", "server_name", "identifier", "subjects"];

/** Zeile im Block von unterricks.de, an der sich eine offene Vordertür erkennen lässt (vordertuer.mjs) */
export const MERKZEILE = "# Vordertür: Instanz „live“";

const HINWEIS = "# Von server/system/caddy.mjs erzeugt (Paket 1.H6) – nicht von Hand ändern.\n";

/**
 * o: {namen: Set der aktiven Namen, vordertuer: true = unterricks.de zeigt auf die Instanz „live“ (vordertuerOffen), P: pfade(), ports?: {http, https} (nur Tests), ohneTls?: true (nur Tests: http, ohne Zertifikate)}
 */
export function caddyfile({ namen, P, vordertuer = false, ports = null, ohneTls = false }) {
  const s = (instanz) => "unix/" + join(P.sockets, instanz, instanz + ".sock");
  const adr = (name) => (ohneTls ? "http://" + name + (ports ? ":" + ports.http : "") : name);
  const g = [];
  g.push("{\n\tadmin off\n\tpersist_config off\n" + (ohneTls ? "\tauto_https off\n" : "") +
    (ports ? "\thttp_port " + ports.http + "\n\thttps_port " + ports.https + "\n" : "") +
    "\tstorage file_system " + P.caddyDaten + "\n" +
    "\tlog default {\n\t\toutput stderr\n\t\tformat filter {\n\t\t\twrap json\n\t\t\tfields {\n" + PROTOKOLL_OHNE.map((f) => "\t\t\t\t" + f + " delete\n").join("") +
    "\t\t\t}\n\t\t}\n\t\tlevel WARN\n\t\t# Fehler einzelner Anfragen nennen im Text Ziel und Pfad – nie protokollieren\n\t\texclude http.log.error http.log.access\n\t}\n" +
    "\tservers {\n\t\ttimeouts {\n\t\t\tread_header 15s\n\t\t\tidle 2m\n\t\t}\n\t\tmax_header_size 32KB\n\t}\n}\n");
  // gemeinsame Teile
  g.push("(grund) {\n\theader {\n\t\tStrict-Transport-Security \"" + HSTS + "\"\n\t\t-Server\n\t}\n" +
    "\tredir /status /status/ 302\n\thandle_path /status/* {\n\t\troot * " + P.status + "\n\t\theader Cache-Control \"no-store\"\n\t\tfile_server\n\t}\n" +
    "\t# die Systemseiten gibt es hier nicht – auch nicht nach dem Auftrag „vordertuer“\n" +
    "\t@systemseiten path /freigabe /freigabe/* /wiederherstellung /wiederherstellung/*\n\thandle @systemseiten {\n\t\trespond 404\n\t}\n}\n");
  g.push("(instanz) {\n\thandle {\n\t\trequest_body {\n\t\t\tmax_size " + MAX_ANFRAGE + "\n\t\t}\n\t\treverse_proxy {args[0]}\n\t}\n}\n");

  if (namen.has(NAMEN.live)) {
    // nach dem Auftrag „vordertuer“ (2.H1) die Instanz „live“, vorher vorläufig die Umleitung auf die alte Adresse – /status/ bleibt in beiden Fällen
    g.push(vordertuer ? adr(NAMEN.live) + " {\n\t" + MERKZEILE + "\n\timport grund\n\timport instanz " + s("live") + "\n}\n" : adr(NAMEN.live) + " {\n\timport grund\n\thandle {\n\t\tredir " + ALTE_ADRESSE + " 302\n\t}\n}\n");
  }
  if (namen.has(NAMEN.www)) g.push(adr(NAMEN.www) + " {\n\theader -Server\n\tredir https://" + NAMEN.live + "{uri} 301\n}\n");
  if (namen.has(NAMEN.test)) {
    g.push(adr(NAMEN.test) + " {\n\timport grund\n\theader X-Robots-Tag \"noindex, nofollow\"\n\thandle /robots.txt {\n\t\trespond \"User-agent: *\nDisallow: /\n\" 200\n\t}\n" +
      "\timport instanz " + s("test") + "\n}\n");
  }
  if (namen.has(NAMEN.system)) {
    // Referrer-Policy wie im Dienst selbst (freigabe/dienst.mjs): „same-origin“. Mit „no-referrer“ schickt jeder Browser beim Absenden eines
    // Formulars „Origin: null“ – auch von der eigenen Seite –, und die Systemseiten wiesen jede Eingabe ab.
    g.push(adr(NAMEN.system) + " {\n\theader {\n\t\tStrict-Transport-Security \"" + HSTS + "\"\n\t\tContent-Security-Policy \"default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'\"\n" +
      "\t\tX-Frame-Options DENY\n\t\tX-Robots-Tag \"noindex, nofollow\"\n\t\tReferrer-Policy same-origin\n\t\t-Server\n\t}\n" +
      "\t@seiten path /freigabe /freigabe/* /wiederherstellung /wiederherstellung/*\n\thandle @seiten {\n\t\trequest_body {\n\t\t\tmax_size " + MAX_SICHERUNG + "\n\t\t}\n" +
      "\t\treverse_proxy unix/" + join(P.sockets, "system", "system.sock") + "\n\t}\n\thandle {\n\t\trespond 404\n\t}\n}\n");
  }
  return HINWEIS + g.join("\n");
}

/** Adressen des Servers (IPv4, ohne 127.x) */
export function eigeneAdressen() {
  const out = new Set();
  for (const l of Object.values(networkInterfaces())) for (const a of l || []) if (a.family === "IPv4" && !a.internal) out.add(a.address);
  return out;
}

/** Namen, die in einem vorhandenen Caddyfile einen Block haben → Set */
export const namenAus = (text) => new Set(Object.values(NAMEN).filter((n) => String(text || "").includes("\n" + n + " {")));

/**
 * Welche Namen zeigen schon auf diesen Server? (A-Eintrag gleich einer eigenen Adresse) → Set. bisher: Namen, die schon einen Block haben – antwortet der
 * Namensdienst gerade nicht (anders als „gibt es nicht“), behalten sie ihn: Seit unterricks.de das laufende System ist (2.H1), nähme eine Störung von
 * Sekunden die Seite sonst bis zum nächsten Durchgang vom Netz.
 */
export async function aktiveNamen({ namen = Object.values(NAMEN), adressen = eigeneAdressen(), aufloesen = resolve4, bisher = new Set() } = {}) {
  const out = new Set();
  await Promise.all(namen.map(async (n) => {
    try { if ((await aufloesen(n)).some((ip) => adressen.has(ip))) out.add(n); }
    catch (e) { if (bisher.has(n) && !(e && ["ENOTFOUND", "ENODATA"].includes(e.code))) out.add(n); }
  }));
  return out;
}
