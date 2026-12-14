// statisch.mjs – env.ASSETS der Node-Laufzeit (Paket 1.H2): liefert die gebaute Oberfläche (dist/) aus wie Cloudflare Workers Static Assets mit
// not_found_handling „single-page-application“ (ZIELBILD 3, Zeile ASSETS):
//   /                      → index.html
//   unbekannter Pfad       → index.html mit 200 (auch /v/<alter Stand>/…)
//   /api…, /mcp…           → nie eine Datei (404) – die beantwortet der Worker
//   /v/<Stand>/<Datei>     → dauerhaft zwischenspeicherbar (Inhalt hängt am Stand); sonst „public, max-age=0, must-revalidate“ wie bei Cloudflare
//   dist/_headers          → Kopfzeilen wie bei Cloudflare (Muster mit * und :name, „! Name“ entfernt, mehrfach gesetzte Werte mit „, “ verbunden)
//   ETag (SHA-256 des Inhalts) und Last-Modified; If-None-Match bzw. If-Modified-Since → 304
// Versteckte Dateien (Punkt am Anfang), _headers/_redirects/_routes.json und Verweise (Symlinks – auch als Verzeichnis im Pfad) werden nie ausgeliefert.
// Mit publicUrl (Einstellung PUBLIC_URL, ZIELBILD 3.1) bekommt index.html <meta name="unterricks-public-url" content="…"> – daraus liest
// public/shared.js die öffentliche Adresse dieser Instanz.
import { createHash } from "node:crypto";
import { readFileSync, existsSync, lstatSync, realpathSync, createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { join, sep, resolve, extname } from "node:path";

export const IMMER = "public, max-age=31536000, immutable";
export const STANDARD_CACHE = "public, max-age=0, must-revalidate";
export const PUBLIC_URL_META = "unterricks-public-url";
const STAND_RE = /^\/v\/[a-f0-9]{12}\//;
const VERBOTEN = new Set(["_headers", "_redirects", "_routes.json"]);
const TYPEN = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml", ".xml": "application/xml",
  ".webmanifest": "application/manifest+json", ".map": "application/json; charset=utf-8", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
  ".otf": "font/otf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif",
  ".ico": "image/x-icon", ".pdf": "application/pdf", ".wasm": "application/wasm", ".mp3": "audio/mpeg", ".mp4": "video/mp4",
};
export const typVon = (p) => TYPEN[extname(p).toLowerCase()] || "application/octet-stream";

/* dist/_headers lesen → Regeln [{re, setzen: [[name, wert]], weg: [name]}] (nur Pfad-Muster; absolute Adressen gelten hier nicht) */
export function leseKopfRegeln(text) {
  const regeln = [];
  let akt = null;
  for (const roh of String(text || "").split(/\r?\n/)) {
    if (!roh.trim() || roh.trim().startsWith("#")) continue;
    if (!/^\s/.test(roh)) {
      const muster = roh.trim();
      if (!muster.startsWith("/")) { akt = null; continue; }
      const re = new RegExp("^" + muster.split(/(\*|:[A-Za-z]\w*)/).map((t) => (t === "*" ? ".*" : /^:[A-Za-z]/.test(t) ? "[^/]+" : t.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))).join("") + "$");
      akt = { muster, re, setzen: [], weg: [] };
      regeln.push(akt);
      continue;
    }
    if (!akt) continue;
    const z = roh.trim();
    if (z.startsWith("!")) { akt.weg.push(z.slice(1).trim().toLowerCase()); continue; }
    const i = z.indexOf(":");
    if (i <= 0) continue;
    akt.setzen.push([z.slice(0, i).trim().toLowerCase(), z.slice(i + 1).trim()]);
  }
  return regeln;
}
/* die Regeln für einen Pfad auf Kopfzeilen anwenden (wie Cloudflare: Werte aus mehreren Regeln mit „, “ verbinden, „!“ entfernt) */
export function wendeKopfRegelnAn(regeln, pfad, headers) {
  const gesetzt = new Map(), weg = new Set();
  for (const r of regeln) {
    if (!r.re.test(pfad)) continue;
    for (const n of r.weg) { gesetzt.delete(n); weg.add(n); }
    for (const [n, v] of r.setzen) { weg.delete(n); gesetzt.set(n, gesetzt.has(n) ? gesetzt.get(n) + ", " + v : v); }
  }
  for (const n of weg) headers.delete(n);
  for (const [n, v] of gesetzt) headers.set(n, v);
  return headers;
}

const istApi = (p) => p === "/api" || p.startsWith("/api/") || p === "/mcp" || p.startsWith("/mcp/");

/* Prüft eine öffentliche Adresse: https://<Name>[:Port], ohne Pfad (gleich in public/shared.js, publicUrlOf) */
export const PUBLIC_URL_RE = /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d{1,5})?$/;

/**
 * env.ASSETS für das Verzeichnis dir (gebaute Oberfläche). publicUrl: geprüfte öffentliche Adresse oder "" (dann bleibt index.html unverändert).
 * Wirft beim Erzeugen, wenn index.html fehlt oder sich die Adresse nicht eintragen lässt.
 */
export const INSTANZ_META = "unterricks-instanz";   // nur auf der Testinstanz: „test“ → die Oberfläche zeigt „Testserver“ (Paket 1.H6)
export function erzeugeAssets(dir, { publicUrl = "", instanz = "" } = {}) {
  const root = resolve(dir);
  const indexPfad = join(root, "index.html");
  if (!existsSync(indexPfad)) throw new Error("In " + root + " fehlt index.html – bitte zuerst „npm run build“ ausführen.");
  const echteWurzel = realpathSync(root);
  if (publicUrl && !PUBLIC_URL_RE.test(publicUrl)) throw new Error("PUBLIC_URL ist keine gültige Adresse (https://name ohne Pfad).");
  const regeln = existsSync(join(root, "_headers")) ? leseKopfRegeln(readFileSync(join(root, "_headers"), "utf8")) : [];
  const MARKE = '<meta charset="utf-8">';
  if (instanz && instanz !== "live" && instanz !== "test") throw new Error("Unbekannte Instanz.");
  const metas = (publicUrl ? '\n  <meta name="' + PUBLIC_URL_META + '" content="' + publicUrl + '">' : "") + (instanz === "test" ? '\n  <meta name="' + INSTANZ_META + '" content="test">' : "");
  const einsetzen = (html) => {
    if (!metas) return html;
    const i = html.indexOf(MARKE);
    if (i < 0 || html.indexOf(MARKE, i + 1) >= 0) throw new Error("index.html: die Stelle für die öffentliche Adresse (" + MARKE + ") fehlt oder ist nicht eindeutig.");
    return html.slice(0, i + MARKE.length) + metas + html.slice(i + MARKE.length);
  };
  einsetzen(readFileSync(indexPfad, "utf8"));   // früh scheitern, nicht erst bei der ersten Anfrage

  // je Datei: Stand (Größe, Änderungszeit) → ETag, bei index.html auch der fertige Inhalt
  const merk = new Map();
  const info = (abs) => {
    const st = lstatSync(abs);
    const alt = merk.get(abs);
    if (alt && alt.mtimeMs === st.mtimeMs && alt.size === st.size) return alt;
    let inhalt = null, groesse = st.size;
    const h = createHash("sha256");
    if (abs === indexPfad) { inhalt = Buffer.from(einsetzen(readFileSync(abs, "utf8")), "utf8"); groesse = inhalt.length; h.update(inhalt); }
    else h.update(readFileSync(abs));
    const neu = { mtimeMs: st.mtimeMs, size: st.size, groesse, inhalt, etag: '"' + h.digest("hex").slice(0, 32) + '"', geaendert: new Date(Math.floor(st.mtimeMs / 1000) * 1000) };
    merk.set(abs, neu);
    if (merk.size > 2000) merk.delete(merk.keys().next().value);
    return neu;
  };

  /* Pfad → Datei im Verzeichnis oder null (nie außerhalb, keine versteckten Dateien, keine Verweise, keine Verzeichnisse) */
  const datei = (pathname) => {
    let teile;
    try { teile = pathname.split("/").slice(1).map((s) => decodeURIComponent(s)); } catch { return null; }
    if (pathname.endsWith("/")) teile[teile.length - 1] = "index.html";
    if (!teile.length) return null;
    for (const t of teile) if (!t || t === "." || t === ".." || t.startsWith(".") || /[\\\0]/.test(t) || t.includes("/")) return null;
    if (teile.length === 1 && VERBOTEN.has(teile[0])) return null;
    const abs = join(root, ...teile);
    if (!abs.startsWith(root + sep)) return null;
    // die Datei selbst kein Verweis, und auch kein Verzeichnis auf dem Weg dorthin (realpath muss in der Wurzel bleiben)
    try { const st = lstatSync(abs); return st.isFile() && realpathSync(abs) === join(echteWurzel, ...teile) ? abs : null; } catch { return null; }
  };

  const passt = (req, i) => {
    const inm = req.headers.get("if-none-match");
    if (inm) return inm.trim() === "*" || inm.split(",").some((t) => t.trim().replace(/^W\//, "") === i.etag);
    const ims = Date.parse(req.headers.get("if-modified-since") || "");
    return Number.isFinite(ims) && i.geaendert.getTime() <= ims;
  };

  async function fetch(input, init) {
    const req = input instanceof Request ? input : new Request(input, init);
    const pfad = new URL(req.url).pathname;
    if (istApi(pfad)) return new Response("Nicht gefunden.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Diese Methode ist hier nicht erlaubt.", { status: 405, headers: { allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" } });
    const gefunden = pfad === "/" ? indexPfad : datei(pfad);
    const abs = gefunden || indexPfad;   // Single-Page-Anwendung: alles Unbekannte → index.html mit 200
    let i;
    try { i = info(abs); } catch { return new Response("Nicht gefunden.", { status: 404 }); }
    const h = new Headers({ "content-type": typVon(abs), etag: i.etag, "last-modified": i.geaendert.toUTCString(),
      "cache-control": gefunden && abs !== indexPfad && STAND_RE.test(pfad) ? IMMER : STANDARD_CACHE });
    wendeKopfRegelnAn(regeln, pfad, h);
    if (passt(req, i)) { h.delete("content-type"); return new Response(null, { status: 304, headers: h }); }
    h.set("content-length", String(i.groesse));
    if (req.method === "HEAD") return new Response(null, { status: 200, headers: h });
    const body = i.inhalt ? i.inhalt : Readable.toWeb(createReadStream(abs, { highWaterMark: 256 * 1024 }));
    return new Response(body, { status: 200, headers: h });
  }
  return { fetch };
}
