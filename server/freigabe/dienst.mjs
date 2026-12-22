// dienst.mjs – Dienst der Systemseiten auf system.unterricks.de (Paket 1.H6, E29, ZIELBILD 4 und 8). Läuft als uk-system hinter Caddy auf einem
// Unix-Socket. Er kann nichts ausrollen und nichts einspielen: Er prüft Freigabe-Passwort und Systemcode und legt bei Erfolg einen Vermerk fester
// Form ab ({art, stand, zeit} bzw. {art, id, zeit}), den der Zeitgeber als root liest. Hochgeladene Sicherungen bleiben verschlüsselt auf der
// Platte; der Wiederherstellungsschlüssel liegt nur für die Dauer der Anfrage im Arbeitsspeicher, entschlüsselt wird hier und der Klartext
// geht als Datenstrom an den Öffner (uk-oeffner), der ihn prüft und – im Ernstfall – bereitlegt.
//
// Seiten: GET /freigabe/, /wiederherstellung/ (+ stil.css) · POST /freigabe/passwort, /freigabe/bestaetigen, /wiederherstellung/pruefen,
// /wiederherstellung/probe, /wiederherstellung/ernstfall. Alles andere: 404.
import { createServer, request } from "node:http";
import { readFileSync, writeFileSync, renameSync, mkdirSync, rmSync, existsSync, statfsSync, createReadStream, createWriteStream, lstatSync, chmodSync, unlinkSync, statSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { istHauptmodul } from "../system/hauptmodul.mjs";
import { freigabeSeite, wiederherstellungSeite, STIL } from "./seiten.mjs";
import { hashe, pruefe, normalisiereCode, erzeugeBremse, PASSWORT_MIN, Ausgelastet } from "./geheim.mjs";
import { dazu } from "./fehlversuche.mjs";
import { teile, grenzeAus, FormFehler } from "./multipart.mjs";
import { leseSchluessel, entschluessele, kopfPasst, fingerabdruck, KOPF_LAENGE, MAX_GESAMT, SicherungsFehler } from "../sicherung/format.mjs";
import { ordneKette } from "../sicherung/wiederherstellen.mjs";
import { pfade, NAMEN } from "../system/pfade.mjs";

const HASH = /^[0-9a-f]{40}$/;
const MAX_DATEIEN = 60;
const RESERVE = 2 * 1024 ** 3;   // so viel Platz bleibt beim Hochladen immer frei
const VOR_ANMELDUNG_MS = 30e3;   // so lange darf das Hochladen bis zur Anmeldung (Textfelder) dauern

const leseFremd = (p, max = 8192) => { try { const st = lstatSync(p); return st.isFile() && st.size <= max ? JSON.parse(readFileSync(p, "utf8")) : null; } catch { return null; } };
function schreibe(p, wert, mode = 0o600) { const t = p + "." + randomBytes(6).toString("hex"); writeFileSync(t, JSON.stringify(wert) + "\n", { mode, flag: "wx" }); renameSync(t, p); }

/* Texte für Fehler der Sicherung (Codes aus format.mjs/wiederherstellen.mjs/oeffner.mjs) */
const FEHLERTEXT = {
  schluessel_ungueltig: "Der Wiederherstellungsschlüssel ist ungültig oder enthält einen Tippfehler.",
  kein_format: "Mindestens eine Datei ist keine Sicherung von Unterricks.",
  falscher_schluessel: "Mindestens eine Datei wurde für einen anderen Wiederherstellungsschlüssel verschlüsselt.",
  beschaedigt: "Mindestens eine Datei ist beschädigt.",
  unvollstaendig: "Mindestens eine Datei ist unvollständig (abgebrochener Download?).",
  kette: "Die Dateien ergeben keine vollständige Kette: Es braucht genau eine ganze Sicherung und alle „nur Neues“ danach – lückenlos und von derselben Instanz.",
  name_ungueltig: "Die Sicherung enthält unerlaubte Dateinamen.",
  zu_gross: "Die Sicherung ist zu groß.",
  pruefung: "Die zurückgespielten Daten haben die Prüfung nicht bestanden.",
  nur_live: "Im Ernstfall wird nur eine Sicherung von unterricks.de eingespielt – diese stammt vom Testserver.",
  umgebung: "Der Sicherung fehlen die Einstellungen der Instanz (ältere oder beschädigte Sicherung).",
  belegt: "Es läuft bereits eine andere Prüfung. Bitte versuchen Sie es in einigen Minuten erneut.",
  platz: "Auf dem Server ist nicht genug Platz für diese Dateien.",
  zu_viele: "Das sind zu viele Dateien auf einmal.",
  keine_datei: "Bitte wählen Sie mindestens eine Datei aus.",
};

/**
 * Erzeugt den Anfrage-Behandler. o: {P, oeffnerSocket, ursprung, jetzt, log, bremse (Freigabe-Passwort), codeBremse (Systemcode, nur je Adresse)}
 * P: pfade(); ursprung: erlaubter Origin (https://system.unterricks.de).
 */
export function erzeugeDienst({ P, oeffnerSocket = join(P.sockets, "oeffner", "oeffner.sock"), ursprung = "https://" + NAMEN.system, jetzt = Date.now, log = console.error, bremse = erzeugeBremse({ jetzt }), codeBremse = erzeugeBremse({ jetzt, gesamt: Infinity }) } = {}) {
  for (const d of [P.systemEigen, P.vermerke, join(P.systemEigen, "hochgeladen")]) mkdirSync(d, { recursive: true, mode: 0o700 });
  rmSync(join(P.systemEigen, "hochgeladen"), { recursive: true, force: true });   // Reste eines Abbruchs
  mkdirSync(join(P.systemEigen, "hochgeladen"), { mode: 0o700 });
  let belegt = false;
  const freierPlatz = () => { try { const f = statfsSync(P.systemEigen); return f.bavail * f.bsize; } catch { return 0; } };

  const passwortEintrag = () => leseFremd(join(P.systemEigen, "passwort.json"));
  const systemcodeEintrag = () => leseFremd(join(P.systemDienst, "systemcode.json"));
  const wartend = () => leseFremd(join(P.systemDienst, "wartend.json"), 65536) || {};
  // Fehlversuche zählen (Passwort und Systemcode getrennt); die Statusseite zeigt die Summe der letzten Stunde – aus der Datei, die deshalb einen
  // Neustart des Dienstes übersteht (die Bremse beginnt dann von vorn)
  const fehlversuche = join(P.systemEigen, "fehlversuche.json");
  const merkeFehlversuch = (ip, b = bremse) => { b.fehlversuch(ip); try { schreibe(fehlversuche, dazu(leseFremd(fehlversuche), jetzt()), 0o640); } catch {} };
  const vermerk = (inhalt) => schreibe(join(P.vermerke, String(jetzt()).padStart(13, "0") + "-" + randomBytes(6).toString("hex") + ".json"), inhalt, 0o600);

  /*
   * Antworten. Referrer-Policy „same-origin“, nicht „no-referrer“: Mit „no-referrer“ schickt jeder Browser beim Absenden eines Formulars
   * „Origin: null“ (Fetch-Standard) – auch von dieser Seite selbst –, und gleicherUrsprung() wiese jede Eingabe ab. Mit „same-origin“ nennt der
   * Browser den Ursprung bei Anfragen an diese Seite und schweigt gegenüber allen anderen. Dasselbe steht im Block von Caddy (system/caddy.mjs).
   */
  const KOPF = {
    "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "same-origin", "x-frame-options": "DENY",
    "content-security-policy": "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  };
  const sende = (res, status, typ, text) => { if (res.headersSent) return; res.writeHead(status, { ...KOPF, "content-type": typ }); res.end(text); };
  const html = (res, status, text) => sende(res, status, "text/html; charset=utf-8", text);
  const nicht = (res) => sende(res, 404, "text/plain; charset=utf-8", "Nicht gefunden.\n");

  const freigabeZ = (extra = {}) => {
    const w = wartend();
    const verworfen = !w.stand && w.verworfen && typeof w.verworfen.stand === "string" && /^[0-9a-f]{40}$/.test(w.verworfen.stand) ? w.verworfen.stand : null;
    return { passwortGesetzt: !!passwortEintrag(), wartend: w.stand ? w : null, freigegeben: w.freigegeben || null, verworfen, obergrenze: bremse.obergrenzeErreicht(), ...extra };
  };
  const wiederZ = (extra = {}) => ({ passwortGesetzt: !!passwortEintrag(), obergrenze: bremse.obergrenzeErreicht(), ...extra });

  /** Client-Adresse: Caddy setzt X-Forwarded-For (der letzte Eintrag ist der, den Caddy gesehen hat) */
  const adresse = (req) => String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean).at(-1) || "ohne";
  /** Formulare nur von der eigenen Seite (gegen Anfragen, die eine fremde Seite im Browser auslöst) */
  const gleicherUrsprung = (req) => {
    const o = req.headers.origin, s = req.headers["sec-fetch-site"];
    if (o) return o === ursprung;
    return s === "same-origin";
  };

  /**
   * Anmeldung prüfen. art: "passwort" (Freigabe-Passwort; bei Bremse zusätzlich Systemcode) oder "code" (nur Systemcode).
   * Der Systemcode (120 Bit Zufall) wird schnell geprüft und zuerst; Fehlversuche mit ihm zählen getrennt (nur je Adresse) – so kann niemand ohne
   * Anmeldung die Obergrenze für das Passwort füllen oder Rechenzeit binden. scrypt läuft nur begrenzt oft gleichzeitig (geheim.mjs).
   * → null (in Ordnung) oder {text, obergrenze}
   */
  async function anmelden(ip, art, felder) {
    const codeEingabe = normalisiereCode(felder.systemcode);
    const codeRichtig = async () => {
      if (codeBremse.gesperrt(ip)) return "gesperrt";
      const e = systemcodeEintrag();
      if (e && codeEingabe.length > 0 && codeEingabe.length <= 64 && (await pruefe(codeEingabe, e))) return "ok";
      merkeFehlversuch(ip, codeBremse);
      return "falsch";
    };
    const codeText = { gesperrt: "Zu viele falsche Systemcodes von Ihrem Anschluss. Bitte warten Sie 15 Minuten.", falsch: "Der Systemcode stimmt nicht." };
    try {
      if (art === "code") { const c = await codeRichtig(); return c === "ok" ? null : { text: codeText[c] }; }
      const pw = passwortEintrag();
      if (!pw) return { text: "Es ist noch kein Freigabe-Passwort festgelegt." };
      const passwort = String(felder.passwort || "");
      const gesperrt = bremse.gesperrt(ip);
      if (gesperrt || codeEingabe) {
        // mit Bremse nur zusammen mit dem Systemcode (der immer durchkommt, wenn beides stimmt)
        if (!codeEingabe) return { text: gesperrt === "gesamt" ? "Es gab in der letzten Stunde zu viele Fehlversuche. Bitte geben Sie zusätzlich den Systemcode ein." : "Zu viele Fehlversuche von Ihrem Anschluss. Bitte warten Sie 15 Minuten oder geben Sie zusätzlich den Systemcode ein.", obergrenze: true };
        const c = await codeRichtig();
        if (c !== "ok") return { text: codeText[c], obergrenze: true };
        if (passwort.length <= 1024 && (await pruefe(passwort, pw))) return null;
        merkeFehlversuch(ip);
        return { text: "Das Freigabe-Passwort stimmt nicht.", obergrenze: true };
      }
      if (passwort.length <= 1024 && (await pruefe(passwort, pw))) return null;
      merkeFehlversuch(ip);
      return { text: "Das Freigabe-Passwort stimmt nicht.", obergrenze: !!bremse.gesperrt(ip) };
    } catch (e) {
      if (e instanceof Ausgelastet) return { text: "Der Server prüft gerade zu viele Anmeldungen. Bitte versuchen Sie es in einer Minute erneut." };
      throw e;
    }
  }

  /* Formular (application/x-www-form-urlencoded) lesen, höchstens 16 KiB */
  async function formular(req) {
    if (!/^application\/x-www-form-urlencoded/i.test(String(req.headers["content-type"] || ""))) throw new FormFehler("format");
    const t = []; let n = 0;
    for await (const b of req) { n += b.length; if (n > 16384) throw new FormFehler("zu_gross"); t.push(b); }
    return Object.fromEntries(new URLSearchParams(Buffer.concat(t).toString("utf8")));
  }

  /* Öffner über seinen Socket. Ein Fehler beim Entschlüsseln (SicherungsFehler) geht vor; sobald die Antwort da ist, wird nicht weiter gesendet. */
  function oeffner(pfad, koerper) {
    return new Promise((ok, nein) => {
      const ac = new AbortController();
      let fertig = false;
      const ende = (f, w) => { if (fertig) return; fertig = true; ac.abort(); f(w); };
      const req = request({ socketPath: oeffnerSocket, path: pfad, method: "POST", headers: { "content-type": "application/octet-stream" }, signal: ac.signal }, (res) => {
        const t = []; res.on("data", (b) => t.push(b));
        res.on("end", () => { let j = {}; try { j = JSON.parse(Buffer.concat(t).toString("utf8")); } catch {} ende(ok, { ...j, status: res.statusCode }); });
        res.on("error", (e) => ende(nein, e));
      });
      req.on("error", (e) => ende(nein, e));
      if (!koerper) return req.end();
      pipeline(Readable.from(koerper), req, { signal: ac.signal }).catch((e) => { if (e instanceof SicherungsFehler) ende(nein, e); });
    });
  }

  /** Hochgeladene Kette prüfen (und im Ernstfall bereitlegen). dateien: Pfade (verschlüsselt). → Bericht; wirft SicherungsFehler */
  async function pruefeKette(dateien, s, modus) {
    const liste = [];
    for (const pfad of dateien) {
      const r = await oeffner("/manifest", entschluessele(createReadStream(pfad), s));
      if (r.status !== 200) throw new SicherungsFehler(r.fehler || "beschaedigt");
      liste.push({ pfad, manifest: r });
    }
    const kette = ordneKette(liste);
    const id = randomBytes(12).toString("hex");
    try {
      for (const g of kette) {
        const r = await oeffner("/einspielen?id=" + id + "&m=" + g.manifest.id, entschluessele(createReadStream(g.pfad), s));
        if (r.status !== 200) throw new SicherungsFehler(r.fehler || "beschaedigt");
      }
      const r = await oeffner("/abschluss?id=" + id + "&modus=" + modus);
      if (r.status !== 200) throw new SicherungsFehler(r.fehler || "pruefung");
      return { id, bericht: { instanz: r.instanz, glieder: r.glieder, tabellen: r.tabellen, zeilen: r.zeilen, objekte: r.objekte, pruefsumme: r.pruefsumme } };
    } catch (e) { await oeffner("/verwerfen?id=" + id).catch(() => {}); throw e; }
  }

  /*
   * Hochladen (multipart): Textfelder zuerst, dann Anmeldung, dann Dateien verschlüsselt auf die Platte → {felder, dateien, ordner}.
   * Bis zur bestandenen Anmeldung höchstens VOR_ANMELDUNG_MS (danach wird die Verbindung getrennt); belegt wird erst nach der Anmeldung –
   * ein Fremder kann Probe und Ernstfall also nicht sperren. sperre: {nehmen() → bool}
   */
  async function hochladen(req, art, ip, sperre) {
    const grenze = grenzeAus(req.headers["content-type"]);
    if (!grenze) throw new FormFehler("format");
    const laenge = Number(req.headers["content-length"]) || 0;
    const ordner = join(P.systemEigen, "hochgeladen", randomBytes(8).toString("hex"));
    const felder = {}, dateien = [];
    let angemeldet = false, s = null, summe = 0, seitPruefung = 0;
    const frist = setTimeout(() => req.destroy(new FormFehler("zeit")), VOR_ANMELDUNG_MS);
    try {
      for await (const teil of teile(req, grenze, { maxTeile: MAX_DATEIEN + 6 })) {
        if (teil.name !== "datei") {
          if (!["passwort", "systemcode", "schluessel"].includes(teil.name) || teil.name in felder) throw new FormFehler("format");
          felder[teil.name] = await teil.text(4096);
          continue;
        }
        if (!angemeldet) {
          const fehler = await anmelden(ip, art, felder);
          if (fehler) return { abbruch: fehler };
          clearTimeout(frist);
          if (!sperre.nehmen()) return { abbruch: { text: FEHLERTEXT.belegt } };
          try { s = leseSchluessel(felder.schluessel); } catch (e) { return { abbruch: { text: FEHLERTEXT.schluessel_ungueltig } }; }
          if (laenge && laenge > freierPlatz() - RESERVE) return { abbruch: { text: FEHLERTEXT.platz } };
          mkdirSync(ordner, { mode: 0o700 });
          angemeldet = true;
        }
        if (!teil.dateiname && dateien.length === 0) { for await (const b of teil.inhalt) void b; continue; }   // leeres Dateifeld
        if (dateien.length >= MAX_DATEIEN) throw new SicherungsFehler("zu_viele");
        const ziel = join(ordner, String(dateien.length).padStart(3, "0") + ".uksich");
        let kopf = Buffer.alloc(0);
        const pruefend = async function* (q) {
          for await (const b of q) {
            summe += b.length; seitPruefung += b.length;
            if (summe > MAX_GESAMT) throw new SicherungsFehler("zu_gross");
            // auch ohne (oder mit falscher) Längenangabe: regelmäßig nachsehen, ob die Reserve bleibt
            if (seitPruefung > 64 * 1024 ** 2) { seitPruefung = 0; if (freierPlatz() < RESERVE) throw new SicherungsFehler("platz"); }
            if (kopf.length < KOPF_LAENGE) {
              kopf = Buffer.concat([kopf, b]).subarray(0, KOPF_LAENGE);
              if (kopf.length === KOPF_LAENGE && !kopfPasst(kopf, s.oeffentlich)) throw new SicherungsFehler("falscher_schluessel");
            }
            yield b;
          }
        };
        await pipeline(teil.inhalt, pruefend, createWriteStream(ziel, { flags: "wx", mode: 0o600 }));
        if (kopf.length < KOPF_LAENGE) throw new SicherungsFehler("kein_format");
        dateien.push(ziel);
      }
      if (!angemeldet) {
        const fehler = await anmelden(ip, art, felder);
        return { abbruch: fehler || { text: FEHLERTEXT.keine_datei } };
      }
      if (!dateien.length) throw new SicherungsFehler("keine_datei");
      return { felder, dateien, ordner, s };
    } catch (e) { rmSync(ordner, { recursive: true, force: true }); throw e; }
    finally { clearTimeout(frist); }
  }

  async function behandle(req, res) {
    const url = new URL(req.url, ursprung);
    const pfad = url.pathname;
    if (req.method === "GET" || req.method === "HEAD") {
      if (pfad === "/freigabe" || pfad === "/wiederherstellung") { res.writeHead(301, { ...KOPF, location: pfad + "/" }); return res.end(); }
      if (pfad === "/freigabe/stil.css" || pfad === "/wiederherstellung/stil.css") return sende(res, 200, "text/css; charset=utf-8", STIL);
      if (pfad === "/freigabe/") return html(res, 200, freigabeSeite(freigabeZ()));
      if (pfad === "/wiederherstellung/") return html(res, 200, wiederherstellungSeite(wiederZ()));
      return nicht(res);
    }
    if (req.method !== "POST") return nicht(res);
    const ziele = ["/freigabe/passwort", "/freigabe/bestaetigen", "/wiederherstellung/pruefen", "/wiederherstellung/probe", "/wiederherstellung/ernstfall"];
    if (!ziele.includes(pfad)) return nicht(res);
    if (!gleicherUrsprung(req)) return sende(res, 403, "text/plain; charset=utf-8", "Diese Anfrage kommt nicht von der Seite selbst.\n");
    const ip = adresse(req);
    const fw = (status, art, text, extra = {}) => html(res, status, freigabeSeite(freigabeZ({ meldung: { art, text }, ...extra })));
    const wh = (status, art, text, extra = {}) => html(res, status, wiederherstellungSeite(wiederZ({ meldung: { art, text }, ...extra })));

    if (pfad === "/freigabe/passwort") {
      const f = await formular(req);
      const fehler = await anmelden(ip, "code", f);
      if (fehler) return fw(403, "fehler", fehler.text);
      const p1 = String(f.passwort || ""), p2 = String(f.passwort2 || "");
      if (p1 !== p2) return fw(400, "fehler", "Die beiden Passwörter stimmen nicht überein.");
      if ([...p1.normalize("NFC")].length < PASSWORT_MIN || p1.length > 1024) return fw(400, "fehler", "Das Freigabe-Passwort braucht mindestens " + PASSWORT_MIN + " Zeichen.");
      schreibe(join(P.systemEigen, "passwort.json"), { ...(await hashe(p1)), festgelegt: jetzt() }, 0o640);
      log("Freigabe: Passwort festgelegt.");
      return fw(200, "ok", "Das Freigabe-Passwort ist festgelegt.");
    }
    if (pfad === "/freigabe/bestaetigen") {
      const f = await formular(req);
      const w = wartend();
      if (!HASH.test(String(f.stand || "")) || f.stand !== w.stand) return fw(409, "fehler", "Der angezeigte Stand ist nicht mehr aktuell. Bitte prüfen Sie die Kennung erneut.");
      const fehler = await anmelden(ip, "passwort", f);
      if (fehler) return fw(403, "fehler", fehler.text, { obergrenze: fehler.obergrenze || bremse.obergrenzeErreicht() });
      vermerk({ art: "freigabe", stand: f.stand, zeit: jetzt() });
      log("Freigabe: Stand " + f.stand.slice(0, 12) + " bestätigt.");
      return fw(200, "ok", "Stand " + f.stand.slice(0, 12) + " ist freigegeben. Der Server übernimmt ihn in den nächsten Minuten; den Fortschritt zeigt die Statusseite.");
    }
    if (pfad === "/wiederherstellung/pruefen") {
      const f = await formular(req);
      const fehler = await anmelden(ip, "passwort", f);
      if (fehler) return wh(403, "fehler", fehler.text, { obergrenze: fehler.obergrenze || bremse.obergrenzeErreicht() });
      let s; try { s = leseSchluessel(f.schluessel); } catch { return wh(400, "fehler", FEHLERTEXT.schluessel_ungueltig); }
      const hinterlegt = leseFremd(join(P.systemDienst, "schluessel.json")) || {};
      const passt = Object.entries(hinterlegt).filter(([, v]) => v && v.oeffentlich === s.oeffentlich.toString("base64")).map(([k]) => k);
      if (passt.includes("live")) return wh(200, "ok", "Der Schlüssel passt zu den Sicherungen von unterricks.de (Fingerabdruck " + fingerabdruck(s.oeffentlich) + ").");
      if (passt.includes("test")) return wh(200, "warn", "Der Schlüssel passt nur zu den Übungssicherungen des Testservers – nicht zu unterricks.de.");
      return wh(200, "warn", "Der Schlüssel passt zu keinem hinterlegten Schlüssel. Er öffnet vermutlich nur ältere Sicherungen. Erzeugen Sie in Unterricks einen neuen und laden Sie danach eine ganze Sicherung herunter.");
    }
    // Probe und Ernstfall (belegt erst nach bestandener Anmeldung)
    const sperre = { meine: false, nehmen() { if (belegt) return false; belegt = true; this.meine = true; return true; } };
    let ordner = null;
    try {
      const modus = pfad === "/wiederherstellung/probe" ? "probe" : "ernstfall";
      const h = await hochladen(req, modus === "probe" ? "passwort" : "code", ip, sperre);
      if (h.abbruch) { req.resume(); return wh(403, "fehler", h.abbruch.text, { obergrenze: h.abbruch.obergrenze || bremse.obergrenzeErreicht() }); }
      ordner = h.ordner;
      const { id, bericht } = await pruefeKette(h.dateien, h.s, modus);
      if (modus === "probe") { log("Wiederherstellung: Probe bestanden."); return wh(200, "ok", "Probe bestanden: Die Sicherung lässt sich vollständig zurückspielen. Der Wegwerf-Bereich ist wieder gelöscht.", { bericht }); }
      vermerk({ art: "ernstfall", id, zeit: jetzt() });
      log("Wiederherstellung: Ernstfall bereitgelegt.");
      return wh(200, "ok", "Die Sicherung ist geprüft und bereitgelegt. Der Server spielt sie in den nächsten Minuten in die leere Instanz unterricks.de ein; den Stand zeigt die Statusseite.", { bericht });
    } catch (e) {
      const code = e && e.code;
      log("Wiederherstellung: abgelehnt (" + (code || "fehler") + ")");
      req.resume();
      return wh(e instanceof FormFehler ? 400 : 422, "fehler", FEHLERTEXT[code] || "Die Dateien konnten nicht verarbeitet werden.");
    } finally {
      if (ordner) rmSync(ordner, { recursive: true, force: true });
      if (sperre.meine) belegt = false;
    }
  }

  return (req, res) => behandle(req, res).catch((e) => {
    log("Systemseiten: Fehler (" + (e && e.code ? e.code : "unbekannt") + ")");
    if (e instanceof FormFehler) return sende(res, 400, "text/plain; charset=utf-8", "Die Anfrage ist ungültig.\n");
    sende(res, 500, "text/plain; charset=utf-8", "Interner Fehler.\n");
  });
}

if (istHauptmodul(import.meta.url)) {
  process.umask(0o077);
  const P = pfade();
  const sock = join(P.sockets, "system", "system.sock");
  try { if (existsSync(sock) && statSync(sock).isSocket()) unlinkSync(sock); } catch {}
  const server = createServer({ requestTimeout: 6 * 3600e3, headersTimeout: 30e3 }, erzeugeDienst({ P }));
  server.listen(sock, () => { chmodSync(sock, 0o660); console.log("Systemseiten laufen."); });
  const ende = () => server.close(() => process.exit(0));
  process.on("SIGTERM", ende); process.on("SIGINT", ende);
}
