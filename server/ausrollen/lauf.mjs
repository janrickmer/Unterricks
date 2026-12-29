// lauf.mjs – ein Lauf des Zeitgebers „Ausrollen“ (Paket 1.H6, ZIELBILD 5; als root, alle zwei Minuten; Code aus dem freigegebenen Stand).
// Reihenfolge: holen → Freigabe-Vermerke → Systemebene auf den freigegebenen Stand → Aufträge → Ernstfall der Wiederherstellung → Instanz
// „live“ (freigegebener Stand) → Instanz „test“ (`umbau`) → Statusseite. Ein neuer Stand an `live` ändert nichts, bevor ihn die Lehrkraft auf
// der Freigabe-Seite bestätigt hat (E29); bis dahin steht er als „wartet auf Freigabe“ auf der Statusseite.
import { readFileSync, existsSync, mkdirSync, rmSync, renameSync, readdirSync, writeFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { istHauptmodul } from "../system/hauptmodul.mjs";
import { DatabaseSync } from "node:sqlite";
import { holen, aendertSystemebene, baueStand, rolleAus, leseVermerke, nodeAus, Schritt, holeUeberSocket } from "./ausrollen.mjs";
import { fuehreAus, DATEI_RE, MAX_GROESSE } from "../auftraege/auftraege.mjs";
import { erzeugeArten } from "../auftraege/arten.mjs";
import { erzeugeUmzugArten } from "../umzug/arten.mjs";
import { schreibeStatus, schreibeAtomar, leseFremd } from "../status/schreiben.mjs";
import { REST_ORDNER } from "../status/felder.mjs";
import { sichere, aufbewahren } from "../sicherung/nacht.mjs";
import { pfade, REPO_URL, BENUTZER, DIENSTE } from "../system/pfade.mjs";
import { erzeugeSys } from "../system/sys.mjs";
import { caddyAktualisieren, RICHTUNGEN } from "../system/vordertuer.mjs";

const leseJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };

/*
 * Gescheiterter Stand: nicht alle zwei Minuten neu versuchen, aber auch nicht für immer aufgeben (ein Aussetzer der Paketquelle ist kein Fehler
 * des Stands). Bis zu VERSUCHE Mal, frühestens WIEDERHOLEN_MS nach dem letzten Versuch. nurBau: nur wiederholen, wenn es beim Bauen scheiterte
 * (Schritte 10–13) – für „live“, wo ein späterer Fehlschlag einen Neustart der Instanz bedeutet hätte.
 */
export const WIEDERHOLEN_MS = 3600e3, VERSUCHE = 3;
export function versuchen(x, stand, jetzt, { nurBau = false } = {}) {
  if (!x || x.gescheitert !== stand) return true;
  if ((x.versuche || 1) >= VERSUCHE) return false;
  if (nurBau && !(x.fehlschritt?.nummer < 20)) return false;
  return jetzt - (x.gescheitertZeit || 0) >= WIEDERHOLEN_MS;
}
/* Ergebnis eines Versuchs: Zahl der Versuche und Zeitpunkt mitführen */
const vermerkeVersuch = (neu, alt, stand, zeit) => (neu.gescheitert === stand ? { ...neu, gescheitertZeit: zeit, versuche: (alt?.gescheitert === stand ? alt.versuche || 1 : 0) + 1 } : neu);

/**
 * Ist die Instanz „live“ leer (kein Lehrkraft-Zugang, keine Dateien)? Nur dann darf der Ernstfall einspielen. Leer heißt: Datei fehlt, Tabelle
 * fehlt oder die Zählung ergibt 0 – jeder andere Lesefehler (beschädigte Datenbank …) gilt als „nicht leer“.
 */
export function instanzLeer(daten) {
  const zaehle = (p, sql) => {
    if (!existsSync(p)) return 0;
    try {
      const db = new DatabaseSync(p, { readOnly: true });
      try { return Number(db.prepare(sql).get().n); } catch (e) { return /no such table/i.test(String(e?.message)) ? 0 : NaN; } finally { db.close(); }
    } catch { return NaN; }
  };
  const lehrkraft = zaehle(join(daten, "db.sqlite"), "SELECT COUNT(*) AS n FROM teacher");
  const dateien = zaehle(join(daten, "dateien", "verzeichnis.sqlite"), "SELECT COUNT(*) AS n FROM objekte");
  return lehrkraft === 0 && dateien === 0;
}

/**
 * Ein Lauf. P: Pfade; sys: Befehle; jetzt; url: Repository. Optionen für Tests: rolle (rolleAus), systemAktualisieren, arten, verfall.
 * → neuer Zustand (ausrollen.json)
 */
export async function lauf({ P = pfade(), sys = erzeugeSys(), jetzt = () => Date.now(), url = REPO_URL, rolle = rolleAus, systemAktualisieren = aktualisiereSystem, arten = null, verfall = null, caddy = caddyAktualisieren, http = holeUeberSocket, dienstPauseMs = 5e3 } = {}) {
  mkdirSync(P.zustand, { recursive: true, mode: 0o700 });
  const zPfad = join(P.zustand, "ausrollen.json");
  const z = leseJson(zPfad) || {};
  z.instanzen ||= {};
  const speichern = () => schreibeAtomar(zPfad, JSON.stringify(z) + "\n", 0o600);
  const inst = leseJson(P.installation) || {};
  if (!z.freigegeben && /^[0-9a-f]{40}$/.test(inst.stand || "")) z.freigegeben = inst.stand;   // der Stand der Einrichtung gilt als erster freigegebener

  const kopf = holen(sys, P, url);
  // 1. Freigabe: nur mit festgelegtem Passwort (der Dienst legt ohne es gar keinen Vermerk ab), nur für den angezeigten Stand
  const passwort = !!leseFremd(join(P.systemEigen, "passwort.json"));
  const v = leseVermerke(P.vermerke, { live: kopf.live, wartend: z.wartend?.stand || null });
  if (passwort && v.freigabe) { z.freigegeben = v.freigabe; z.freigegebenZeit = jetzt(); }
  // Ein freigegebener Stand wartet nicht mehr (1.H8B) – sonst zeigte ihn die Statusseite bis Schritt 7 des nächsten Durchgangs weiter als wartend, also
  // bis nach den Aufträgen (am Umschalttag während des ganzen Imports). Ein neuerer Stand, der inzwischen wartet, bleibt stehen.
  if (z.wartend && z.wartend.stand === z.freigegeben) delete z.wartend;
  speichern();

  // 2. Systemebene auf den freigegebenen Stand (danach endet dieser Lauf – der nächste läuft schon mit dem neuen Code)
  if (z.freigegeben && z.system?.stand !== z.freigegeben && versuchen(z.system, z.freigegeben, jetzt())) {
    // Dasselbe für die Freigabe-Seite samt Knopf. Lässt sich ihre Datei nicht schreiben, geht es trotzdem weiter: Hielte ein Fehler den Lauf hier an,
    // käme kein Stand mehr auf den Server, auch nicht die Korrektur. Schritt 7 schreibt die Datei in jedem vollen Lauf neu.
    try { zeigeWartenden(sys, P, z); } catch {}
    const r = await systemAktualisieren({ sys, P, stand: z.freigegeben });
    z.system = r.ok ? { stand: z.freigegeben, zeit: jetzt() } : vermerkeVersuch({ ...(z.system || {}), fehlschritt: r.fehlschritt, gescheitert: z.freigegeben }, z.system, z.freigegeben, jetzt());
    speichern();
    if (r.ok) { schreibeStatus(P, { jetzt: jetzt() }); return z; }
  }
  const systemDir = join(P.system, "aktuell");
  const node = nodeAus(P, systemDir) || process.execPath;

  // 3. Aufträge des freigegebenen Stands (nur wenn die Systemebene auf ihm steht)
  const azPfad = join(P.zustand, "auftraege.json");
  const az = leseJson(azPfad) || { erledigt: {} };
  const artenObj = arten || erzeugeArten({ sys, P, node });
  if (z.system?.stand && z.system.stand === z.freigegeben) {
    await fuehreAus({ ordner: join(systemDir, "server", "auftraege"), zustand: az, speichern: (x) => schreibeAtomar(azPfad, JSON.stringify(x) + "\n", 0o600), arten: artenObj,
      kennung: inst.kennung, jetzt, kontext: { speichereProbe: (r) => speichereProbe(P, r, jetzt()) } });
  }
  // 3a. Aufräumen des Umzugs (1.H7): 30 Tage nach dem Import bekommt „test“ ein leeres Datenverzeichnis (der Testzugang bleibt); der Spiegel des
  // Altsystems wird 28 Tage nach dem endgültigen Umzug gelöscht, spätestens wenn der Export abläuft. Was danach noch da ist, obwohl es weg sein
  // müsste, kommt auf die Statusseite (3.H3, E45). Scheitert die Prüfung, steht dort „nicht geprüft“ – nie ein älterer guter Wert, deshalb wird
  // gleich gespeichert. Ein Fehler hier hält den Lauf nie an.
  let reste = null;
  try { reste = (await (verfall || erzeugeUmzugArten({ sys, P, node }).aufraeumen)())?.reste?.ordner; } catch {}
  // Ein Name, den die Statusseite nicht kennt, fiele dort weg und sähe nach „keine“ aus – dann lieber „nicht geprüft“.
  const bekannt = Array.isArray(reste) && reste.every((n) => REST_ORDNER.includes(n));
  z.reste = { zeit: jetzt(), geprueft: bekannt, ordner: bekannt ? reste : [] };
  try { speichern(); } catch {}

  // 4. Ernstfall: vom Öffner bereitgelegte Daten in die leere Instanz „live“
  if (v.ernstfall) {
    z.ernstfall = ernstfall({ sys, P, id: v.ernstfall.id, jetzt });
    // getrennt gemerkt: Ein zweiter Versuch („abgelehnt“, nicht leer) nähme sonst den Beleg weg, dass „live“ Daten hat (Vordertür, 2.H1)
    if (z.ernstfall.ergebnis === "erledigt") z.eingespielt = z.ernstfall.zeit;
  }

  // 5. Instanz „live“: nur der freigegebene Stand; vorher eine Sicherung der Daten
  if (z.freigegeben && z.instanzen.live?.stand !== z.freigegeben && versuchen(z.instanzen.live, z.freigegeben, jetzt(), { nurBau: true })) {
    const alt = z.instanzen.live;
    z.instanzen.live = await rolle({ sys, P, instanz: "live", stand: z.freigegeben, node, alt: z.instanzen.live || {}, jetzt,
      vorSicherung: existsSync(join(P.daten, "live", "db.sqlite")) ? async () => { await sichere({ daten: join(P.daten, "live"), ziel: P.sicherungen, art: "vor-ausrollen", jetzt: jetzt() }); aufbewahren(P.sicherungen, jetzt()); } : null });
    z.instanzen.live = vermerkeVersuch(z.instanzen.live, alt, z.freigegeben, jetzt());
    speichern();
  }
  // 6. Instanz „test“: Stand von `umbau` (ohne Freigabe – fremder Code läuft dort nur als Benutzer der Testinstanz)
  if (kopf.umbau && z.instanzen.test?.stand !== kopf.umbau && versuchen(z.instanzen.test, kopf.umbau, jetzt())) {
    const alt = z.instanzen.test;
    z.instanzen.test = vermerkeVersuch(await rolle({ sys, P, instanz: "test", stand: kopf.umbau, node, alt: z.instanzen.test || {}, jetzt }), alt, kopf.umbau, jetzt());
    speichern();
  }

  // 7. Wartender Stand für Freigabe-Seite und Statusseite – nur ein Nachfahre des freigegebenen Stands (Sicherheitsprüfung zu #25): Ein älterer
  // oder fremder Stand an `live` baute die Systemebene sonst auf eine frühere Fassung zurück (bis hin zu einer Freigabe-Seite, die nicht mehr
  // funktioniert – dann hülfe nur eine Neuinstallation). Er steht als „nicht freigebbar“ auf der Statusseite; zurück geht es nur vorwärts
  // (ein Commit, der die Änderung rückgängig macht).
  delete z.verworfen;
  if (kopf.live && kopf.live !== z.freigegeben) {
    if (z.freigegeben && !istNachfahre(sys, P, z.freigegeben, kopf.live)) { delete z.wartend; z.verworfen = { stand: kopf.live, klasse: "kein_nachfahre" }; }
    else z.wartend = { stand: kopf.live, systemebene: aendertSystemebene(sys, P, z.freigegeben, kopf.live), auftraege: wartendeAuftraege(sys, P, kopf.live, az, artenObj) };
  } else delete z.wartend;
  speichern();
  teileMitDienst(sys, P, z);
  // 8. Caddy: ein Name, der inzwischen auf den Server zeigt, bekommt seinen Block (erst dann fordert Caddy ein Zertifikat an)
  if (caddy) { try { await caddy({ sys, P }); } catch {} }
  // 9. Laufen die Dienste, antworten die Instanzen? „läuft“ heißt sonst nur „zuletzt gelungen ausgerollt“ – nach einem Neustart oder Absturz
  // stünde es weiter da (1.H6 Teil B, Kriterium 22)
  z.dienste = await pruefeDienste({ sys, P, jetzt, http, pauseMs: dienstPauseMs });
  speichern();
  schreibeStatus(P, { jetzt: jetzt() });
  return z;
}

/** Dienste aus DIENSTE aktiv? Antworten live und test über ihren Socket auf /api/health? → {zeit, inaktiv: [Name], antwort: {live, test}} */
export async function pruefeDienste({ sys, P, jetzt = () => Date.now(), http = holeUeberSocket, pauseMs = 5e3 }) {
  const aktiv = (e) => { try { const r = sys.systemctl("is-active", "--quiet", e); return (typeof r === "number" ? r : r && r.code) === 0; } catch { return false; } };
  const gesund = async (i) => {
    // nur ein echter Socket (kein Verweis): Seit 1.H6C gehört der Ordner root und den Socket legt systemd an – die Prüfung bleibt als zweite Sicherung
    const sock = join(P.sockets, i, i + ".sock");
    try { if (!lstatSync(sock).isSocket()) return false; const h = await http(sock, "/api/health", { timeoutMs: 5e3 }); return h.status === 200 && JSON.parse(h.text).ok === true; } catch { return false; }
  };
  // ein zweiter Versuch nach kurzer Pause: eine Instanz, die gerade (neu) startet (Ernstfall, Restart=always), ist kein Ausfall für den Wächter
  let inaktiv = DIENSTE.filter((e) => !aktiv(e));
  const antwort = { live: await gesund("live"), test: await gesund("test") };
  if (inaktiv.length || !antwort.live || !antwort.test) {
    await new Promise((r) => setTimeout(r, pauseMs));
    inaktiv = inaktiv.filter((e) => !aktiv(e));
    for (const i of ["live", "test"]) if (!antwort[i]) antwort[i] = await gesund(i);
  }
  return { zeit: jetzt(), inaktiv, antwort };
}

/** Ist nach ein Nachfahre von von (oder derselbe Stand)? Bei einem Fehler von git: nein (im Zweifel nichts zur Freigabe anbieten). */
export function istNachfahre(sys, P, von, nach) {
  if (!/^[0-9a-f]{40}$/.test(String(von)) || !/^[0-9a-f]{40}$/.test(String(nach))) return false;
  return sys.git(P.repo, ["merge-base", "--is-ancestor", von, nach]).code === 0;
}

/* Aufträge im wartenden Stand (Art und Nummer, beim Umzug auch „avv“ und „ersetzen“, bei der Vordertür die Richtung), noch nicht erledigt */
function wartendeAuftraege(sys, P, stand, az, arten) {
  const r = sys.git(P.repo, ["ls-tree", "--name-only", stand, "server/auftraege/"]);
  if (r.code !== 0) return [];
  const namen = r.stdout.split("\n").map((x) => x.replace(/^server\/auftraege\//, "")).filter(Boolean);
  return namen.map((n) => [n, DATEI_RE.exec(n)]).filter(([, m]) => m)
    .map(([n, m]) => ({ n, nummer: Number(m[1]), art: Object.hasOwn(arten, m[2]) ? m[2] : null }))
    .filter((x) => !Object.hasOwn(az.erledigt || {}, String(x.nummer))).slice(0, 20)
    .map(({ n, ...x }) => ({ ...x, ...angabenZurFreigabe(sys, P, stand, n) }));
}

/* Was die Lehrkraft vor der Freigabe sehen soll (Umzug, 1.H7): das Datum des Vertrags zur Auftragsverarbeitung und ob vorhandene Daten
   ersetzt werden – nur in geprüfter Form; alles andere der Datei bleibt außen vor (geprüft wird der Auftrag erst beim Ausführen) */
function angabenZurFreigabe(sys, P, stand, name) {
  const r = sys.git(P.repo, ["show", stand + ":server/auftraege/" + name]);
  if (r.code !== 0 || typeof r.stdout !== "string" || r.stdout.length > MAX_GROESSE) return {};
  try {
    const a = JSON.parse(r.stdout), o = {};
    if (a && typeof a.avv === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.avv)) o.avv = a.avv;
    if (a && a.ersetzen === true) o.ersetzen = true;
    if (a && RICHTUNGEN.includes(a.richtung)) o.richtung = a.richtung;   // Vordertür (2.H1)
    return o;
  } catch { return {}; }
}

/* Was der Dienst der Systemseiten lesen darf: der wartende Stand (zur Anzeige) … */
function zeigeWartenden(sys, P, z) {
  mkdirSync(P.systemDienst, { recursive: true });
  const w = z.wartend ? { stand: z.wartend.stand, systemebene: z.wartend.systemebene, auftraege: z.wartend.auftraege, freigegeben: z.freigegeben || null }
    : { stand: null, freigegeben: z.freigegeben || null, verworfen: z.verworfen ? { stand: z.verworfen.stand } : undefined };   // Grund für die Freigabe-Seite
  const ziel = join(P.systemDienst, "wartend.json");
  schreibeAtomar(ziel, JSON.stringify(w) + "\n", 0o640);
  sys.chown(ziel, "root", BENUTZER.system, false);
}
/* … und die öffentlichen Wiederherstellungsschlüssel */
function teileMitDienst(sys, P, z) {
  zeigeWartenden(sys, P, z);
  const schluessel = {};
  for (const i of ["live", "test"]) {
    const s = leseFremd(join(P.daten, i, "sicherung", "schluessel.json"));   // gehört der Instanz
    if (s && typeof s.oeffentlich === "string" && /^[A-Za-z0-9+/]{43}=$/.test(s.oeffentlich)) schluessel[i] = { oeffentlich: s.oeffentlich };
  }
  const sz = join(P.systemDienst, "schluessel.json");
  schreibeAtomar(sz, JSON.stringify(schluessel) + "\n", 0o640);
  sys.chown(sz, "root", BENUTZER.system, false);
}

export function speichereProbe(P, r, zeit) {
  const p = join(P.zustand, "sicherung.json");
  const s = leseJson(p) || {};
  s.probe = { zeit, ok: r.ok, klasse: r.ok ? undefined : r.fehlerklasse, zaehlungen: r.zaehlungen, pruefsumme: r.pruefsumme };
  schreibeAtomar(p, JSON.stringify(s) + "\n", 0o600);
}

/**
 * Systemebene auf stand bringen: Stand bauen (ohne Build; npm ci unter dem Bau-Benutzer), dann einrichten.sh aus dem neuen Stand (wiederholbar;
 * legt den Verweis „aktuell“ um und startet die Dienste der Systemebene neu). → {ok, fehlschritt}
 */
export async function aktualisiereSystem({ sys, P, stand }) {
  try {
    const nodeJetzt = nodeAus(P, join(P.system, "aktuell")) || process.execPath;
    const dir = baueStand({ sys, P, ordner: P.system, stand, node: nodeJetzt, mitBuild: false });
    const r = sys.befehl("bash", [join(dir, "server", "einrichten.sh"), "--stand", stand, "--aktualisieren"], { timeoutMs: 3600e3 });
    if (r.code !== 0) {
      const e = leseJson(join(P.zustand, "einrichtung.json"));
      return { ok: false, fehlschritt: e?.fehlschritt || { nummer: 1, klasse: "einrichtung" } };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, fehlschritt: e instanceof Schritt ? { nummer: e.nummer, klasse: e.klasse } : { nummer: 1, klasse: "unbekannt" } };
  }
}

/* Instanz „live“ samt ihrem Socket von systemd (Paket 1.H6C) */
const LIVE_EINHEITEN = ["unterricks-live.socket", "unterricks-live.service"];

/* nur echte Dateien und Ordner (lstat, nichts wird verfolgt) */
function nurDateien(dir) {
  try {
    if (!lstatSync(dir).isDirectory()) return false;
    for (const f of readdirSync(dir)) {
      const st = lstatSync(join(dir, f));
      if (st.isDirectory()) { if (!nurDateien(join(dir, f))) return false; } else if (!st.isFile()) return false;
    }
    return true;
  } catch { return false; }
}

/**
 * Ernstfall: der Öffner hat eine geprüfte Sicherung unter oeffner/ernstfall/<id>/ bereitgelegt (Daten + umgebung.json). Eingespielt wird nur in
 * eine leere Instanz „live“ – nie in „test“. → {id, zeit, ergebnis, klasse}
 */
export function ernstfall({ sys, P, id, jetzt }) {
  const quelle = join(P.oeffner, "ernstfall", id), ziel = join(P.daten, "live");
  // der Öffner steht während der Übergabe still: nichts kann den geprüften Ordner zwischen Prüfen und Umbenennen austauschen
  sys.systemctl("stop", "unterricks-oeffner");
  const ende = (ergebnis, klasse) => { rmSync(quelle, { recursive: true, force: true }); sys.systemctl("start", "unterricks-oeffner"); return { id, zeit: jetzt(), ergebnis, klasse }; };
  if (!/^[0-9a-f]{24}$/.test(id) || !existsSync(join(quelle, "db.sqlite")) || !existsSync(join(quelle, "umgebung.json"))) return ende("fehler", "nicht_bereit");
  if (!nurDateien(quelle)) return ende("fehler", "nicht_bereit");   // der Ordner gehört uk-oeffner: keine Verweise, Pipes, Geräte
  if (!instanzLeer(ziel)) return ende("abgelehnt", "nicht_leer");
  const u = leseFremd(join(quelle, "umgebung.json"), 8192);
  if (!u || typeof u.SETTINGS_SECRET !== "string" || !/^[\x21-\x7e]{16,512}$/.test(u.SETTINGS_SECRET)) return ende("fehler", "umgebung");
  // Socket und Dienst zusammen: Hielte nur der Dienst an, startete ihn die nächste Anfrage über den Socket von systemd mitten im Austausch wieder (1.H6C)
  if (sys.systemctl("stop", ...LIVE_EINHEITEN) !== 0) return ende("fehler", "anhalten");
  const beiseite = join(P.daten, "live.leer-" + jetzt());
  try {
    if (existsSync(ziel)) renameSync(ziel, beiseite);
    mkdirSync(ziel, { mode: 0o700 });
    for (const f of readdirSync(quelle)) if (f !== "umgebung.json") renameSync(join(quelle, f), join(ziel, f));
    sys.chown(ziel, BENUTZER.live);
    // das SETTINGS_SECRET der Sicherung ersetzt das der leeren Instanz
    const envP = join(P.etc, "live.env");
    const zeilen = (existsSync(envP) ? readFileSync(envP, "utf8") : "").split("\n").filter((x) => x && !x.startsWith("SETTINGS_SECRET="));
    zeilen.push("SETTINGS_SECRET=" + u.SETTINGS_SECRET);
    const tmp = envP + ".neu";
    writeFileSync(tmp, zeilen.join("\n") + "\n", { mode: 0o640 });
    sys.chown(tmp, "root", BENUTZER.live, false);
    renameSync(tmp, envP);
  } catch {
    // zurück in den alten Zustand
    try { rmSync(ziel, { recursive: true, force: true }); if (existsSync(beiseite)) renameSync(beiseite, ziel); } catch {}
    sys.systemctl("start", ...LIVE_EINHEITEN);
    return ende("fehler", "einspielen");
  }
  sys.systemctl("start", ...LIVE_EINHEITEN);
  // der beiseitegelegte (leere) Bestand bleibt, bis die nächste Nachtsicherung gelungen ist (sicherung/lauf.mjs räumt ihn dann weg)
  return ende("erledigt", null);
}

if (istHauptmodul(import.meta.url)) {
  process.umask(0o022);
  try { await lauf(); }
  catch (e) { console.error("Ausrollen: Lauf abgebrochen (" + (e && e.klasse ? e.klasse : e && e.code ? e.code : "Fehler") + ")"); process.exit(1); }
}
