// sicherung.js – Abschnitt „Sicherung“ in den Einstellungen der Lehrkraft und Hinweise auf der Startseite (Paket 1.H6, Auftrag 10; ZIELBILD 8 und 11).
// Nur mit der Laufzeit des eigenen Servers: Liefert GET /api/teacher/sicherung nicht 200 (Cloudflare, wrangler, GitHub Pages), zeigt die Seite nichts davon.
// Wiederherstellungsschlüssel erst nach erneuter Passwort-Eingabe, einmalig angezeigt; „Sicherung herunterladen“ (ganz bzw. nur Neues) als Navigation
// über ein kurzlebiges Ticket – die Datei kann Gigabytes groß sein und geht nie durch den Arbeitsspeicher der Seite. Die Kennzeichnung „Testserver“
// (<meta name="unterricks-instanz" content="test">) kommt allein aus styles.css. Nur DOM-APIs, kein innerHTML.
import { h, clear, api, toast, errToast, busy, modal, copyText, fmtTime, nn, downloadUrl } from "./ui.js";
import { tapi } from "./teacher.js";
import { deriveLogin } from "./fblink.js";

export const SICHERUNG_TITEL = "Sicherung";
export const SICH_KEY_BTN = "Wiederherstellungsschlüssel erzeugen";
export const SICH_DL_BTN = "Sicherung herunterladen";
export const SICH_NEU_BTN = "Nur Neues seit dem letzten Download";
export const SICH_LINK = "Seite zur Wiederherstellung";
export const SICH_UEBUNG = "Übungssicherung auf dem Testserver: eigener Schlüssel, nur auf Knopfdruck, keine nächtliche Sicherung.";
export const SICH_AUFBEWAHREN = "Bewahren Sie ihn außerhalb des Servers auf (Passwort-Manager oder Ausdruck). Unterricks zeigt ihn nie wieder.";
export const SICH_BESTAETIGT = "Ich habe den Schlüssel sicher aufbewahrt";
export const ERINNERN_MS = 7 * 86400e3;     // ZIELBILD 8: Erinnerung, wenn der letzte Download länger als sieben Tage zurückliegt
export const PLATTE_WARN = 80;               // ZIELBILD 11: Platte über 80 %
export const STATUS_URL = "/status/";
const EINST = "#/lk/einstellungen";
export const io = { now: () => Date.now(), timer: (fn, ms) => setTimeout(fn, ms), untimer: (t) => clearTimeout(t) };

/* Gibt es den Abschnitt? Ein 404 merkt sich die Seite bis zum Neuladen (keine Anfrage mehr bei jedem Seitenwechsel) */
let fehlt = false;
export async function sicherungZustand() {
  if (fehlt) return null;
  try { return await tapi("GET", "/api/teacher/sicherung"); }
  catch (e) { if (e && e.status === 404) fehlt = true; return null; }
}
export const _vergessen = () => { fehlt = false; };   // nur für Tests

/* ---------- Hinweise in der Lehrkraft-Ansicht (rein) ----------
   z = Antwort von GET /api/teacher/sicherung, now in ms → [{ id, art: "err"|"warn", text, link: { href, label } }] */
export function sicherungsHinweise(z, now) {
  if (!z || typeof z !== "object") return [];
  const out = [], status = { href: STATUS_URL, label: "Statusseite öffnen" }, einst = { href: EINST, label: "Einstellungen → Sicherung" };
  const ls = z.letzteSicherung, ld = z.letzterDownload, key = z.schluessel && z.schluessel.vorhanden;
  if (ls && ls.ok === false) out.push({ id: "gescheitert", art: "err", link: status,
    text: "Die letzte Sicherung ist gescheitert" + (Number.isFinite(ls.zeit) ? " (" + fmtTime(ls.zeit) + " Uhr)" : "") + ". Bitte sehen Sie auf der Statusseite nach, woran es lag." });
  if (z.instanz === "live" && key && (!ld || !Number.isFinite(ld.zeit) || now - ld.zeit > ERINNERN_MS)) out.push({ id: "download", art: "warn", link: einst,
    text: ld ? "Ihr letzter Download der Sicherung liegt mehr als sieben Tage zurück. Bitte laden Sie unter Einstellungen → Sicherung eine aktuelle Sicherung herunter."
      : "Sie haben noch keine Sicherung heruntergeladen. Bitte laden Sie unter Einstellungen → Sicherung eine Sicherung herunter und bewahren Sie sie außerhalb des Servers auf." });
  if (Number.isFinite(z.plattenProzent) && z.plattenProzent >= PLATTE_WARN) out.push({ id: "platte", art: "warn", link: status,
    text: "Die Platte des Servers ist zu " + Math.round(z.plattenProzent) + " % belegt. Bitte sehen Sie auf der Statusseite nach." });
  if (z.zurueckgerollt === true) out.push({ id: "zurueck", art: "warn", link: status,
    text: "Ein neuer Stand von Unterricks ließ sich nicht aktivieren – der Server läuft mit dem vorigen Stand weiter. Einzelheiten finden Sie auf der Statusseite." });
  return out;
}

/* Hinweise für die Startseite: erst wenn die Route 200 liefert und es etwas zu melden gibt, steht ein Kasten direkt vor `vor` (sonst bleibt die Seite,
   wie sie ist – der Startseiten-Kopf folgt dann weiter unmittelbar auf die Überschrift). → Promise mit dem Kasten oder null */
export function sicherungHinweise(vor) {
  return sicherungZustand().then((z) => {
    const list = sicherungsHinweise(z, io.now());
    if (!list.length || !vor || !vor.isConnected) return null;
    const el = h("div", { class: "sich-hinweise", id: "sich-hinweise" }, list.map((x) => h("div", { class: "notice " + x.art, role: "note", dataset: { hinweis: x.id } },
      h("span", { text: x.text + " " }), h("a", { href: x.link.href }, x.link.label))));
    vor.before(el);
    return el;
  }).catch(() => null);
}

/* ---------- Abschnitt „Sicherung“ in den Einstellungen ---------- */
export function sicherungSection() {
  const box = h("section", { class: "card sicherung", id: "sicherungcard", "aria-labelledby": "sich-h", hidden: true });
  let watch = null;
  const paint = (z) => {
    const test = z.instanz === "test", key = !!(z.schluessel && z.schluessel.vorhanden), ls = z.letzteSicherung, ld = z.letzterDownload;
    const line = (id, label, value, cls) => h("p", { class: "sich-line" + (cls ? " " + cls : ""), id }, h("strong", { text: label + ": " }), h("span", { text: value }));
    const dlHint = !key ? "Erst mit einem Wiederherstellungsschlüssel lässt sich eine Sicherung herunterladen – die Datei wird für ihn verschlüsselt."
      : !ld ? "„" + SICH_NEU_BTN + "“ geht erst nach dem ersten vollständigen Download der ganzen Sicherung." : "";
    const dl = h("button", { class: "btn" + (key ? " primary" : ""), type: "button", id: "sich-dl", disabled: !key, "aria-describedby": dlHint ? "sich-dl-hint" : null,
      onclick: (e) => herunterladen(e.currentTarget, "ganz") }, SICH_DL_BTN);
    const neu = h("button", { class: "btn", type: "button", id: "sich-neu", disabled: !key || !ld, "aria-describedby": dlHint ? "sich-dl-hint" : null,
      onclick: (e) => herunterladen(e.currentTarget, "neues") }, SICH_NEU_BTN);
    const gen = h("button", { class: "btn" + (key ? "" : " primary"), type: "button", id: "sich-key", onclick: () => schluesselDialog(z, () => neuLaden()) }, SICH_KEY_BTN);
    clear(box).append(...nn(
      h("h2", { id: "sich-h", text: SICHERUNG_TITEL }),
      test ? h("p", { class: "notice warn sich-uebung", id: "sich-uebung", text: SICH_UEBUNG }) : null,
      h("p", { class: "small", text: test
        ? "Hier üben Sie Herunterladen und Wiederherstellen, bevor es ernst wird. Die Datei ist für den Schlüssel dieses Testservers verschlüsselt; der Schlüssel von „live“ öffnet sie nicht."
        : "Unterricks sichert die Daten jede Nacht auf dem Server. Damit auch ein Verlust des Servers nichts kostet, laden Sie die Sicherung bitte einmal in der Woche herunter und bewahren sie außerhalb des Servers auf. Die Datei ist für Ihren Wiederherstellungsschlüssel verschlüsselt – nur mit ihm lässt sie sich öffnen." }),
      ls ? line("sich-letzte", "Letzte Sicherung", ls.ok ? fmtTime(ls.zeit) + " Uhr" : "gescheitert (" + fmtTime(ls.zeit) + " Uhr) – Einzelheiten auf der Statusseite", ls.ok ? "" : "err")
        : line("sich-letzte", "Letzte Sicherung", "noch keine"),
      line("sich-geladen", "Zuletzt heruntergeladen", ld ? fmtTime(ld.zeit) + " Uhr (" + (ld.art === "neues" ? "nur Neues" : "ganze Sicherung") + ")" : "noch nie"),
      key ? h("p", { class: "sich-line", id: "sich-fp" }, h("strong", { text: "Fingerabdruck des Schlüssels: " }), h("code", { class: "mono sich-fp", text: z.schluessel.fingerabdruck || "–" }),
        z.schluessel.erstellt ? h("span", { class: "muted", text: " (erzeugt am " + fmtTime(z.schluessel.erstellt) + " Uhr)" }) : null)
        : h("p", { class: "sich-line muted", id: "sich-fp", text: "Noch kein Wiederherstellungsschlüssel erzeugt." }),
      h("div", { class: "row sich-actions" }, gen, dl, neu),
      dlHint ? h("p", { class: "hint", id: "sich-dl-hint", text: dlHint }) : null,
      h("p", { class: "hint", id: "sich-dl-note", text: "Als heruntergeladen zählt eine Sicherung erst, wenn die Datei vollständig übertragen ist." }),
      z.wiederherstellungUrl ? h("p", { class: "sich-line" }, h("a", { href: z.wiederherstellungUrl, target: "_blank", rel: "noopener noreferrer", id: "sich-link" }, SICH_LINK),
        h("span", { class: "muted small", text: " (öffnet in einem neuen Tab; dort prüfen Sie den Schlüssel oder spielen eine Sicherung zur Probe zurück)" })) : null));
    box.hidden = false;
  };
  const neuLaden = async () => { const z = await sicherungZustand(); if (z) paint(z); else box.hidden = true; return z; };
  /* Download als Navigation: Ticket holen, dann ein Link mit download-Attribut – die Seite bleibt, die Datei geht direkt in den Download-Ordner */
  async function herunterladen(btn, art) {
    await busy(btn, async () => {
      try {
        const vorher = await sicherungZustand(), alt = vorher && vorher.letzterDownload ? vorher.letzterDownload.zeit : null;
        const r = await tapi("POST", "/api/teacher/sicherung/ticket", { body: { art } });
        downloadUrl(r.url, "");   // Dateiname aus Content-Disposition des Servers
        toast("Der Download hat begonnen. Als heruntergeladen zählt er erst, wenn die Datei vollständig übertragen ist.", "ok", 8000);
        beobachten(alt);
      } catch (err) { errToast(err); neuLaden().catch(() => {}); }
    }, "Bereite vor …");
  }
  /* nach dem Start: „Zuletzt heruntergeladen“ nachziehen, sobald der Server den vollständigen Download zählt (höchstens zwei Stunden lang) */
  function beobachten(alt) {
    if (watch) io.untimer(watch);
    let n = 0;
    const tick = async () => {
      watch = null;
      if (!box.isConnected || ++n > 720) return;
      const z = await sicherungZustand().catch(() => null);
      if (z && z.letzterDownload && z.letzterDownload.zeit !== alt) { paint(z); return; }
      watch = io.timer(tick, 10e3);
    };
    watch = io.timer(tick, 3e3);
  }
  neuLaden().catch(() => {});
  return box;
}

/* Passwort erneut → neuer Schlüssel → einmalige Anzeige */
function schluesselDialog(z, danach) {
  const pw = h("input", { id: "sich-pw", type: "password", autocomplete: "current-password" }), msg = h("p", { class: "err", role: "alert" });
  const fp = z.schluessel && z.schluessel.vorhanden ? z.schluessel.fingerabdruck : null;
  modal({ title: SICH_KEY_BTN,
    body: (el) => el.append(...nn(
      fp !== null ? h("div", { class: "notice warn", id: "sich-ersetzt" }, "Es gibt schon einen Wiederherstellungsschlüssel" + (fp ? " (Fingerabdruck " + fp + ")" : "") +
        ". Ein neuer Schlüssel ersetzt ihn für alle künftigen Sicherungen. Ältere Sicherungen lassen sich nur mit dem alten Schlüssel öffnen – bewahren Sie ihn deshalb weiter auf.") : null,
      h("p", { class: "small", text: "Mit dem Wiederherstellungsschlüssel lassen sich heruntergeladene Sicherungen wieder öffnen. Der Server behält nur den öffentlichen Teil; den Schlüssel selbst sehen Sie gleich ein einziges Mal. Bitte bestätigen Sie mit Ihrem Unterricks-Passwort." }),
      h("div", { class: "field" }, h("label", { for: "sich-pw" }, "Unterricks-Passwort"), pw), msg)),
    actions: [{ label: "Abbrechen" },
      { label: "Schlüssel erzeugen", class: "primary", onClick: async (e, close) => {
        msg.textContent = "";
        const b = e.currentTarget; b.disabled = true;
        try {
          const me = await tapi("GET", "/api/teacher/me");
          const s = await api("POST", "/api/teacher/salt", { body: { username: me.username } });
          const d = await deriveLogin(pw.value, s.salt, s.iterations);
          const r = await tapi("POST", "/api/teacher/sicherung/schluessel", { body: { authKey: d.authKey } });
          pw.value = "";
          close();
          schluesselZeigen(r);
          danach();
        } catch (err) { msg.textContent = err.message; b.disabled = false; }
        return false;
      } }] });
  pw.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); const p = pw.closest(".modal"); const b = p && p.querySelector("footer .btn.primary"); if (b && !b.disabled) b.click(); } });
}

/* Den Schlüssel genau einmal zeigen: gut lesbar (Festbreitenschrift, umbrechend), zum Markieren und Kopieren; geschlossen wird mit der Bestätigung */
export function schluesselZeigen(r) {
  let bestaetigt = false;
  modal({ title: "Ihr Wiederherstellungsschlüssel", wide: true,
    onClose: () => { if (!bestaetigt) toast("Falls Sie den Schlüssel nicht aufbewahrt haben: Erzeugen Sie bitte einen neuen – Unterricks zeigt ihn nicht wieder.", "", 9000); },
    body: (el) => el.append(...nn(
      h("p", { class: "notice warn", id: "sich-aufbewahren", text: SICH_AUFBEWAHREN }),
      // schreibgeschütztes Feld: bekommt den ersten Fokus (nicht die Bestätigung – ein noch gedrücktes Enter vom Passwort schlösse sonst den Dialog), markiert sich ganz
      h("label", { for: "sich-schluessel", class: "sich-key-label", text: "Wiederherstellungsschlüssel" }),
      h("textarea", { class: "sich-key", id: "sich-schluessel", readonly: true, rows: "2", spellcheck: "false", autocomplete: "off", autocapitalize: "off", "aria-describedby": "sich-aufbewahren",
        value: r.schluessel, onfocus: (ev) => ev.target.select() }),
      h("div", { class: "row" }, h("button", { class: "btn", type: "button", id: "sich-copy", onclick: async () => toast((await copyText(r.schluessel)) ? "Schlüssel kopiert." : "Bitte markieren und von Hand kopieren.", "ok") }, "Kopieren")),
      r.fingerabdruck ? h("p", { class: "small" }, "Fingerabdruck: ", h("code", { class: "mono", text: r.fingerabdruck }), " – daran erkennen Sie später, welcher Schlüssel zu einer Sicherung gehört.") : null)),
    actions: [{ label: SICH_BESTAETIGT, class: "primary", onClick: () => { bestaetigt = true; } }] });
}
