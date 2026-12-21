// umzug.js – Nur-Lese-Export für den Umzug auf den eigenen Server (Paket 1.H7; docs/umbau/ZIELBILD.md Abschnitt 9, Risiko R21).
// Nur der neue Server kann ihn abrufen: Jede Abfrage trägt Zeitstempel und Ed25519-Signatur über Methode, Host, Pfad, Abfrage-Teil und
// Zeit (Kopfzeilen X-Umzug-Zeit, X-Umzug-Signatur; gültig ±5 Minuten; der Host bindet die Abfrage an genau diese Adresse). Ohne gültige Signatur, mit anderer Methode als GET und nach dem
// Ablaufdatum antwortet jede Adresse unter /api/umzug/ genau wie eine unbekannte Route (404 not_found) – geprüft wird VOR jedem Zugriff
// auf Datenbank, Dateien oder Live-Raum, und Fehlversuche werden nicht gezählt (das wäre ein Schreibvorgang am laufenden System).
// Nie geliefert: die KI-Schlüssel (von settings „ai“ nur Dienst und Modell je Aufgabe) und die Tabelle locks. Die versiegelten Anzeige-Kopien der Eltern- und
// Kollegiums-Links (lessons.parent_sealed, colleague_links.sealed) werden geöffnet und für den Verschlüsselungs-Schlüssel des neuen
// Servers verschlüsselt (X25519 + HKDF-SHA256 + AES-256-GCM, Zusatzdaten = Tabelle|Spalte|rowid). Alles andere unverändert, auch Hashes.
// Rechenzeit (kostenloser Tarif, 10 ms je Anfrage): Tabellen in Seiten von höchstens SEITE_BYTES (Größen zuerst per SQL), Dateien als
// unveränderter Datenstrom aus R2, Raum-Speicher liest das Durable Object selbst (interner Pfad /umzug-speicher in worker/live.js).
// Der Import auf dem neuen Server steht in server/umzug/ (Branch umbau). Entfernt wird der Export mit Paket 9.H3.
import { API_HEADERS, fail, json, utf8, b64u, unb64u, hex, randomBytes, openSecret, requireSecret } from "./lib.js";

// Die zwei öffentlichen Schlüssel des neuen Servers (Statusseite unterricks.de/status/, „Umzugs-Schlüssel“) – zwei getrennte Paare.
const SIGNATUR_SCHLUESSEL = "34JoaUHgmEXhgL75f/Svux0+IprqUkL/pEdQd/2ttq4=";        // Ed25519, prüft die Abfragen – Fingerabdruck c86f e423 d4e5 359f
const VERSCHLUESSELUNG_SCHLUESSEL = "aMHMQ1u9Ip8VKquBsQVDKn/JhPd/yqMs88iVJO0xAHs=";  // X25519, für geöffnete Werte – Fingerabdruck c3f9 51ae 5503 2389

export const UMZUG_ABLAUF = Date.parse("2027-03-01T00:00:00+01:00");   // letzter Tag mit Antwort: 28.02.2027 (deutsche Zeit)
export const UMZUG_GUELTIG_MS = 5 * 60e3;          // eine Signatur gilt höchstens fünf Minuten vor oder nach ihrem Zeitstempel
export const SEITE_BYTES = 192 * 1024;              // Rohdaten je Tabellenseite (höchstens; mindestens eine Zeile)
export const SEITE_ZEILEN = 500;                    // Zeilen je Größenabfrage
export const SEITE_ZEILEN_GEOEFFNET = 25;           // Zeilen je Seite in Tabellen mit geöffneten Werten (je Wert Entschlüsseln + Verschlüsseln)
export const DATEIEN_SEITE = 1000;                  // Einträge je Seite der Dateiliste
export const STAND_LISTEN = 5;                      // R2-Listen, die „stand“ zum Zählen höchstens liest
export const RAUM_SEITE_EINTRAEGE = 200, RAUM_SEITE_BYTES = 512 * 1024;
const NIE = new Set(["locks"]);                     // Sperrliste: enthält umkehrbare Prüfwerte von IP-Adressen
const GEOEFFNET = { lessons: ["parent_sealed"], colleague_links: ["sealed"] };
const NAME_RE = /^[a-z][a-z0-9_]{0,40}$/, ID_RE = /^[a-f0-9]{16}$/;
const MOD = 1000000007;

/* ---------- Signatur ---------- */
export const signaturText = (methode, host, pfad, abfrage, zeit) => ["unterricks-umzug/v1", methode, host, pfad, abfrage, zeit].join("\n");
const b64 = (s) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

async function signaturOk(c, schluessel) {
  const h = c.request.headers, zeit = h.get("x-umzug-zeit") || "", sig = h.get("x-umzug-signatur") || "";
  if (!/^[0-9]{10,11}$/.test(zeit) || !/^[A-Za-z0-9_-]{86}$/.test(sig)) return false;
  if (!(Math.abs(c.now - Number(zeit) * 1000) <= UMZUG_GUELTIG_MS)) return false;
  const u = new URL(c.request.url);
  try {
    const key = await crypto.subtle.importKey("raw", b64(schluessel), { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, key, unb64u(sig), utf8(signaturText(c.request.method, u.host, u.pathname, u.search, zeit)));
  } catch { return false; }
}

export async function fingerabdruck(schluessel) {
  return hex(await crypto.subtle.digest("SHA-256", b64(schluessel))).slice(0, 16).match(/.{4}/g).join(" ");
}

const unbekannt = () => fail(404, "not_found", "Nicht gefunden.");   // wörtlich wie handleApi für eine unbekannte Route

/* Eintrag in ROUTES (worker/index.js, Methode „*“): umzugRoute() mit den eingebauten Schlüsseln; Tests reichen eigene herein. */
export function umzugRoute(schluessel = { signatur: SIGNATUR_SCHLUESSEL, verschluesselung: VERSCHLUESSELUNG_SCHLUESSEL }) {
  return async function routeUmzug(c, rest) {
    if (!(c.now < UMZUG_ABLAUF) || c.request.method !== "GET" || !(await signaturOk(c, schluessel.signatur))) return unbekannt();
    // ab hier: geprüfte Abfrage des neuen Servers
    const q = new URL(c.request.url).searchParams;
    if (rest === "stand") return stand(c, schluessel);
    if (rest === "dateien") return dateien(c, q);
    if (rest === "datei") return datei(c, q);
    let m = /^tabelle\/([a-z][a-z0-9_]{0,40})$/.exec(rest);
    if (m) return tabelle(c, m[1], q, schluessel);
    m = /^raum\/([a-f0-9]{16})$/.exec(rest);
    if (m) return raum(c, m[1], q);
    return unbekannt();
  };
}
export const routeUmzug = umzugRoute();

/* ---------- Tabellen ---------- */
async function tabellenNamen(db) {
  const r = await db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' ORDER BY name").all();
  return (r.results || []).filter((t) => NAME_RE.test(t.name) && !t.name.startsWith("sqlite_") && !t.name.startsWith("d1_") && !NIE.has(t.name));
}
const qi = (n) => '"' + String(n).replace(/"/g, '""') + '"';

// Spaltennamen aus dem CREATE-TABLE-Text (SQLite schreibt nach ADD COLUMN den Text mit fort) – nur für die Zählung in „stand“,
// damit sie ohne eine PRAGMA-Abfrage je Tabelle auskommt (höchstens 50 Abfragen je Aufruf im kostenlosen Tarif). Die Seiten lesen
// die Spalten aus PRAGMA table_info.
export function spaltenAusSql(sql) {
  const s = String(sql || ""), a = s.indexOf("("), e = s.lastIndexOf(")");
  if (a < 0 || e <= a) return null;
  const teile = [];
  let tiefe = 0, zitat = null, cur = "";
  for (const ch of s.slice(a + 1, e)) {
    if (zitat) { cur += ch; if (ch === zitat) zitat = null; continue; }
    if (ch === "'" || ch === '"' || ch === "`") { zitat = ch === "`" ? "`" : ch; cur += ch; continue; }
    if (ch === "[") { zitat = "]"; cur += ch; continue; }
    if (ch === "(") tiefe++;
    if (ch === ")") tiefe--;
    if (ch === "," && tiefe === 0) { teile.push(cur); cur = ""; continue; }
    cur += ch;
  }
  teile.push(cur);
  const out = [];
  for (const t of teile.map((x) => x.trim()).filter(Boolean)) {
    if (/^(constraint|primary|unique|check|foreign)\b/i.test(t)) continue;
    const m = /^(?:"((?:[^"]|"")+)"|`([^`]+)`|\[([^\]]+)\]|([A-Za-z_][A-Za-z0-9_]*))/.exec(t);
    if (!m) return null;
    out.push(m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2] ?? m[3] ?? m[4]);
  }
  return out.length ? out : null;
}

// Prüfwert je Tabelle: zum Erkennen von Änderungen zwischen zwei Läufen und zum Nachrechnen auf dem Server (dieselbe SQL-Abfrage über seine
// Kopie, aggregatSql) – Zahlen ganz, Texte nach Länge, Bytes und drei Zeichen, gewichtet nach Spalte und rowid, je Zeile modulo MOD; rechnet D1,
// nicht der Worker. Nicht mitgerechnet werden, was der Server anders bekommt: die geöffneten Werte (für ihn verschlüsselt) und der Wert von
// settings „ai“ (ohne Schlüssel) – deshalb holt der Import die Tabelle settings bei jedem Lauf neu.
export function vergleichsAusdruecke(tabelle, spalten) {
  const offen = GEOEFFNET[tabelle] || [];
  return spalten.filter((s) => !offen.includes(s))
    .map((s) => (tabelle === "settings" && s === "value" ? "(CASE WHEN \"key\" = 'ai' THEN NULL ELSE \"value\" END)" : qi(s)));
}
const bytesAusdruck = (ausdruecke) => ausdruecke.map((c) => "ifnull(length(CAST(" + c + " AS BLOB)),0)").join("+") || "0";
function pruefAusdruck(ausdruecke) {
  const h = (c) => "(CASE typeof(" + c + ") WHEN 'integer' THEN " + c + " % " + MOD + " WHEN 'real' THEN CAST(" + c + " * 1000 AS INTEGER) % " + MOD +
    " WHEN 'text' THEN length(" + c + ") * 31 + ifnull(unicode(" + c + "), 0) * 7 + ifnull(unicode(substr(" + c + ", -1)), 0) * 3 + ifnull(unicode(substr(" + c + ", (length(" + c + ") + 1) / 2, 1)), 0)" +
    " ELSE ifnull(length(" + c + "), 0) END)";
  return "((rowid % 65521) + 1) * (" + (ausdruecke.map((c, i) => (i + 1) + " * " + h(c)).join(" + ") || "0") + ")";
}
/** Zählung einer Tabelle: n (Zeilen), bis (größte rowid), bytes und fp – ohne Spaltenliste nur n und bis */
export function aggregatSql(tabelle, spalten) {
  const a = spalten ? vergleichsAusdruecke(tabelle, spalten) : null;
  return "SELECT count(*) AS n, max(rowid) AS bis" + (a ? ", total(" + bytesAusdruck(a) + ") AS bytes, sum((" + pruefAusdruck(a) + ") % " + MOD + ") AS fp" : "") + " FROM " + qi(tabelle);
}

async function stand(c, schluessel) {
  const tabs = await tabellenNamen(c.db), tabellen = {};
  const abfr = tabs.map((t) => c.db.prepare(aggregatSql(t.name, spaltenAusSql(t.sql))));
  const erg = abfr.length ? await c.db.batch(abfr) : [];
  tabs.forEach((t, i) => {
    const r = (erg[i] && erg[i].results && erg[i].results[0]) || {};
    tabellen[t.name] = { zeilen: Number(r.n) || 0, bis: r.bis == null ? 0 : Number(r.bis), bytes: r.bytes == null ? null : Math.round(Number(r.bytes)), fp: r.fp == null ? (r.bytes == null ? null : 0) : Number(r.fp) };
  });
  let sequenzen = {};
  if (tabs.some((t) => /autoincrement/i.test(t.sql || ""))) {
    try { for (const r of (await c.db.prepare("SELECT name, seq FROM sqlite_sequence").all()).results || []) if (NAME_RE.test(r.name) && !NIE.has(r.name)) sequenzen[r.name] = Number(r.seq) || 0; } catch { sequenzen = null; }
  }
  // Dateien zählen (höchstens STAND_LISTEN Listen; mehr zählt der Import beim Blättern durch „dateien“)
  let anzahl = 0, bytes = 0, cursor, vollstaendig = false;
  for (let i = 0; i < STAND_LISTEN; i++) {
    const l = await c.env.FILES.list({ limit: DATEIEN_SEITE, ...(cursor ? { cursor } : {}) });
    for (const o of l.objects || []) { anzahl++; bytes += Number(o.size) || 0; }
    if (!l.truncated) { vollstaendig = true; break; }
    cursor = l.cursor;
  }
  return json({ ok: true, format: 1, zeit: c.now, ablauf: "2027-02-28", eingefroren: c.env.UMZUG_EINGEFROREN === "ja",
    schluessel: { signatur: await fingerabdruck(schluessel.signatur), verschluesselung: await fingerabdruck(schluessel.verschluesselung) },
    tabellen, sequenzen, dateien: { anzahl, bytes, vollstaendig } });
}

const ganzzahl = (s, vorgabe) => (/^[0-9]{1,15}$/.test(String(s ?? "")) ? Number(s) : vorgabe);

/* Verschlüsselung der geöffneten Werte: ein flüchtiges X25519-Paar je Seite (eine Schlüsselvereinbarung je Anfrage), je Wert eigener IV.
   Form: "u1." + b64u(flüchtiger öffentlicher Schlüssel) + "." + b64u(iv) + "." + b64u(Chiffrat mit Tag). */
async function umschlag(empfaenger) {
  const eph = await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]);
  const pub = await crypto.subtle.importKey("raw", b64(empfaenger), { name: "X25519" }, false, []);
  const bits = await crypto.subtle.deriveBits({ name: "X25519", public: pub }, eph.privateKey, 256);
  const roh = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: roh, info: utf8("unterricks-umzug/v1 umschlag") }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const kopf = "u1." + b64u(roh) + ".";
  return async (klartext, kontext) => {
    const iv = randomBytes(12);
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8(kontext) }, key, utf8(klartext));
    return kopf + b64u(iv) + "." + b64u(ct);
  };
}
export const umschlagKontext = (tabelle, spalte, rowid) => "unterricks-umzug/v1|" + tabelle + "|" + spalte + "|" + rowid;

async function tabelle(c, name, q, schluessel) {
  if (!(await tabellenNamen(c.db)).some((t) => t.name === name)) return unbekannt();
  const spalten = ((await c.db.prepare("PRAGMA table_info(" + qi(name) + ")").all()).results || []).map((r) => r.name);
  if (!spalten.length || spalten.some((s) => s === "_r")) throw new Error("spalten");
  const nach = ganzzahl(q.get("nach"), 0), grenze = GEOEFFNET[name] ? SEITE_ZEILEN_GEOEFFNET : SEITE_ZEILEN;
  // erst die Größen (klein), dann nur so viele Zeilen, wie in SEITE_BYTES passen – mindestens eine
  const gr = (await c.db.prepare("SELECT rowid AS r, " + bytesAusdruck(spalten.map(qi)) + " AS b FROM " + qi(name) + " WHERE rowid > ?1 ORDER BY rowid LIMIT " + grenze).bind(nach).all()).results || [];
  if (!gr.length) return json({ ok: true, tabelle: name, spalten, zeilen: [], weiter: null });
  let summe = 0, bis = gr[0].r, k = 0;
  for (; k < gr.length; k++) { if (k > 0 && summe + Number(gr[k].b) > SEITE_BYTES) break; summe += Number(gr[k].b); bis = gr[k].r; }
  const mehr = k < gr.length || gr.length === grenze;
  const rows = (await c.db.prepare("SELECT rowid AS _r, " + spalten.map(qi).join(", ") + " FROM " + qi(name) + " WHERE rowid > ?1 AND rowid <= ?2 ORDER BY rowid").bind(nach, bis).all()).results || [];
  const offen = GEOEFFNET[name] || [];
  let ver = null;
  const zeilen = [];
  for (const r of rows) {
    const z = [r._r];
    for (const s of spalten) {
      let v = r[s];
      if (name === "settings" && s === "value" && r.key === "ai") v = ohneSchluessel(v);   // zuerst: auch ein BLOB wird hier "{}"
      else if (v !== null && typeof v === "object") v = { b64: b64u(v instanceof ArrayBuffer ? new Uint8Array(v) : Uint8Array.from(v)) };   // BLOB (heute keine)
      else if (offen.includes(s) && v !== null && v !== undefined) {
        let klar = null;
        try { klar = await openSecret(requireSecret(c.env), v); } catch (e) { if (e && e.status) throw e; }
        if (klar === null) v = { umzug: null, fehler: "nicht_lesbar" };
        else { ver = ver || (await umschlag(schluessel.verschluesselung)); v = { umzug: await ver(klar, umschlagKontext(name, s, r._r)) }; }
      }
      z.push(v === undefined ? null : v);
    }
    zeilen.push(z);
  }
  return json({ ok: true, tabelle: name, spalten, zeilen, weiter: mehr ? bis : null });
}
// settings „ai“: nur, was ausdrücklich erlaubt ist (Dienst und Modell je Aufgabe und in der Ausweich-Reihenfolge) – keine versiegelten
// KI-Schlüssel, keine Adresse eines eigenen Dienstes, nichts, was später dazukommt; kein Text oder unlesbar → leeres Objekt
export function ohneSchluessel(v) {
  const wahl = (x) => (x && typeof x === "object" && typeof x.provider === "string" && typeof x.model === "string" && x.provider.length <= 40 && x.model.length <= 200
    ? { provider: x.provider, model: x.model } : null);
  try {
    const o = typeof v === "string" ? JSON.parse(v) : null;
    if (!o || typeof o !== "object" || Array.isArray(o)) return "{}";
    const aus = {};
    if (o.tasks && typeof o.tasks === "object" && !Array.isArray(o.tasks))
      aus.tasks = Object.fromEntries(Object.entries(o.tasks).filter(([k]) => /^[a-z_]{1,40}$/.test(k)).map(([k, x]) => [k, wahl(x)]).filter(([, x]) => x));
    if (Array.isArray(o.fallbacks)) aus.fallbacks = o.fallbacks.map(wahl).filter(Boolean);
    return JSON.stringify(aus);
  } catch { return "{}"; }
}

/* ---------- Dateien ---------- */
async function dateien(c, q) {
  const nach = q.get("nach");
  if (nach !== null && (nach.length < 1 || nach.length > 4096)) return fail(400, "bad_request", "Ungültige Fortsetzung.");
  const l = await c.env.FILES.list({ limit: DATEIEN_SEITE, include: ["httpMetadata"], ...(nach ? { cursor: nach } : {}) });
  const liste = (l.objects || []).map((o) => [o.key, Number(o.size) || 0, o.etag || null, o.uploaded ? +new Date(o.uploaded) : null, (o.httpMetadata && o.httpMetadata.contentType) || null]);
  return json({ ok: true, dateien: liste, weiter: l.truncated && l.cursor ? l.cursor : null });
}
async function datei(c, q) {
  const key = q.get("schluessel"), ab = ganzzahl(q.get("ab"), 0);
  if (!key || key.length > 1024) return fail(400, "bad_request", "Schlüssel fehlt.");
  const obj = ab ? await c.env.FILES.get(key, { range: { offset: ab } }) : await c.env.FILES.get(key);
  if (!obj) return fail(404, "datei_fehlt", "Datei fehlt.");
  const typ = (obj.httpMetadata && obj.httpMetadata.contentType) || "";
  return new Response(obj.body, { status: 200, headers: { ...API_HEADERS, "Content-Type": "application/octet-stream",
    "X-Umzug-Groesse": String(obj.size), "X-Umzug-Etag": String(obj.etag || ""), "X-Umzug-Hochgeladen": String(obj.uploaded ? +new Date(obj.uploaded) : ""),
    "X-Umzug-Typ": encodeURIComponent(typ), "X-Umzug-Ab": String(ab) } });
}

/* ---------- Live-Raum ---------- */
async function raum(c, id, q) {
  if (!ID_RE.test(id) || !(await c.db.prepare("SELECT 1 AS x FROM lessons WHERE id = ?1").bind(id).first())) return fail(404, "raum_fehlt", "Keine solche Sitzung.");
  const nach = q.get("nach");
  if (nach !== null && (nach.length < 1 || nach.length > 2048)) return fail(400, "bad_request", "Ungültige Fortsetzung.");
  const r = await c.env.LIVE.get(c.env.LIVE.idFromName(id)).fetch("https://live/umzug-speicher" + (nach !== null ? "?nach=" + encodeURIComponent(nach) : ""));
  if (!r.ok) throw new Error("raum " + r.status);
  return new Response(r.body, { status: 200, headers: API_HEADERS });   // durchgereicht: das Durable Object hat gelesen und serialisiert
}
// im Durable Object (worker/live.js, GET /umzug-speicher): eine Seite des ganzen Speichers, nach Schlüssel geordnet, nur lesend.
// Die erste Seite nennt dazu den Wecker (Zeitpunkt oder null).
export async function raumSeite(storage, nach) {
  const opt = { limit: RAUM_SEITE_EINTRAEGE };
  if (nach) opt.startAfter = nach;
  const m = await storage.list(opt);
  const eintraege = [];
  let bytes = 0, letzter = null, voll = false;
  for (const [k, v] of m) {
    const n = k.length + (JSON.stringify(v ?? null) || "").length;
    if (eintraege.length && bytes + n > RAUM_SEITE_BYTES) { voll = true; break; }
    eintraege.push([k, v ?? null]); bytes += n; letzter = k;
  }
  const weiter = voll || m.size >= RAUM_SEITE_EINTRAEGE ? letzter : null;
  const out = { ok: true, eintraege, weiter };
  if (!nach) { let w = null; try { w = typeof storage.getAlarm === "function" ? await storage.getAlarm() : null; } catch {} out.wecker = w ?? null; }
  return out;
}
