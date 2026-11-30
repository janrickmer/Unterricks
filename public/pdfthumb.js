// pdfthumb.js – Miniaturen für „Unterricht starten“ (Nachtrag 61, Grundschule): Bildkarten über die vorhandenen Kartenbilder (GET …/files/:id/cards →
// signierte Bilder /api/card/:id/:n, worker/cards.js), Arbeitsblätter und Vorlesetexte als Bild ihrer ersten Seite – im Browser mit PDF.js gerendert (Lader wie
// in presenter.js, erst bei Bedarf), als JPEG-Blob im Arbeitsspeicher. Immer nur eine Darstellung gleichzeitig, höchstens zwei offene PDFs; destroy() gibt alles
// frei. Keine Änderung am Server; die CSP erlaubt blob:-Bilder und den Worker von PDF.js.
import { lazy, lazyWorker } from "./update.js";
import { refPending } from "./portalview.js";

let pdfjsP = null;
function loadPdfjs() {
  // der Worker der Bibliothek kommt aus demselben Stand wie dieses Modul (/v/<Stand>/vendor/, S24)
  if (!pdfjsP) pdfjsP = lazy(import("/vendor/pdf.min.mjs")).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href; return m; })
    .catch((e) => { pdfjsP = null; throw e; });
  return pdfjsP;
}
/* Ein- und Ausgänge, die Unit-Tests ersetzen (dort gibt es weder PDF.js noch canvas) */
export const thumbIo = { loadPdfjs, fetch: (u, o) => fetch(u, o) };

export const THUMB_WIDTH = 480;   // Breite der gerenderten Seite in Pixeln (angezeigt höchstens 260 px breit – scharf auch auf dem Handy)
const CARD_INFO_MS = 11 * 3600e3;   // die Signatur der Kartenbilder gilt 12 Stunden – danach neu holen
const CARD_WAIT_MS = 15000;   // noch nicht gedruckt bzw. ohne fertige Kartenbilder: höchstens so lange gilt die Antwort (Gegenprüfung: sonst blieb der Platzhalter)
const MAX_DOCS = 2;
// Stand einer PDF: neu gedruckt → neuer Schlüssel (alte Bilder gelten nicht mehr)
const versionOf = (f) => (f && ((f.design && f.design.pdfAt) || f.pdfAt || f.createdAt)) || 0;

/* tapi(method, path, o) wie in teacher.js, apiUrl aus ui.js. → {page(file, n, width), card(file | id, nr, {fresh}), cardCount(file | id), prefetch(list), destroy()}
   page → {url, w, h}; card → {url, w, h, pages} bzw. {pending: true, pages} (noch nicht gedruckt) – Fehler als abgelehnte Promise (die Ansicht zeigt dann den Link) */
export function thumbLoader(opts) {
  const { tapi, apiUrl } = opts, load = opts.loadPdfjs || (() => thumbIo.loadPdfjs()), fetchFn = opts.fetchFn || ((u, o) => thumbIo.fetch(u, o)), now = opts.now || (() => Date.now());
  const pages = new Map(), infos = new Map(), docs = new Map(), urls = [];
  let chain = Promise.resolve(), dead = false;
  const gone = () => new Error("Die Vorschau wird nicht mehr gebraucht.");
  // nacheinander: nie zwei Seiten gleichzeitig rendern (Speicher am Handy)
  const queue = (job) => { const p = chain.then(job, job); chain = p.catch(() => {}); return p; };
  function docOf(file) {
    const k = file.id + "|" + versionOf(file);
    if (docs.has(k)) { const d = docs.get(k); docs.delete(k); docs.set(k, d); return d; }   // zuletzt benutzt ans Ende
    const p = (async () => {
      const r = await tapi("POST", "/api/teacher/files/" + file.id + "/link", { body: {} });
      const res = await fetchFn(apiUrl(r.url), { credentials: "omit" });
      if (!res || !res.ok) throw new Error("Die PDF ließ sich nicht laden.");
      const data = new Uint8Array(await res.arrayBuffer());
      const lib = await load();
      return lazyWorker(lib.getDocument({ data, isEvalSupported: false }).promise);
    })();
    p.catch(() => { if (docs.get(k) === p) docs.delete(k); });
    docs.set(k, p);
    while (docs.size > MAX_DOCS) { const [old, dp] = docs.entries().next().value; docs.delete(old); dp.then((d) => d.destroy()).catch(() => {}); }
    return p;
  }
  function page(file, n = 1, width = THUMB_WIDTH) {
    if (dead) return Promise.reject(gone());
    const key = file.id + "|" + versionOf(file) + "|" + n + "|" + width;
    if (pages.has(key)) return pages.get(key);
    const p = queue(async () => {
      if (dead) throw gone();
      const doc = await docOf(file);
      const pg = await doc.getPage(Math.max(1, Math.min(n, doc.numPages)));
      const vp0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: width / vp0.width });
      const cv = document.createElement("canvas");
      cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);   // weiß hinterlegt (durchsichtige PDF-Seiten)
      await pg.render({ canvasContext: ctx, viewport: vp }).promise;
      try { pg.cleanup(); } catch {}
      const blob = await new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error("Keine Vorschau."))), "image/jpeg", 0.85));
      cv.width = cv.height = 0;
      if (dead) throw gone();
      const url = URL.createObjectURL(blob);
      urls.push(url);
      return { url, w: Math.round(vp.width), h: Math.round(vp.height) };
    });
    p.catch(() => { if (pages.get(key) === p) pages.delete(key); });   // beim nächsten Mal erneut versuchen
    pages.set(key, p);
    return p;
  }
  // Kartenbilder eines Satzes (signiert, je Satz eine Abfrage); sind sie noch nicht fertig, gilt die Antwort nur kurz (gedrosselt neu fragen)
  function cardInfo(id, fresh) {
    const c = infos.get(id);
    if (c && !fresh && now() - c.at < c.ttl) return c.p;
    const p = tapi("GET", "/api/teacher/files/" + id + "/cards");
    const e = { p, at: now(), ttl: CARD_WAIT_MS };
    infos.set(id, e);
    p.then((info) => { if (info && info.current && Number(info.pages) > 0 && info.img) e.ttl = CARD_INFO_MS; }, () => { if (infos.get(id) === e) infos.delete(id); });
    return p;
  }
  const knownCount = (f) => (f && typeof f === "object" ? Number((f.cards && f.cards.pages) || f.cardPages) || 0 : 0);
  async function card(fileOrId, nr, { fresh = false } = {}) {
    if (dead) throw gone();
    const f = fileOrId && typeof fileOrId === "object" ? fileOrId : null, id = f ? f.id : fileOrId;
    const info = await cardInfo(id, fresh);
    const pages = Number(info.pages) || 0;
    if (info.current && nr <= pages && info.img) return { url: apiUrl(info.img.base + nr + info.img.q), w: info.w || null, h: info.h || null, pages };
    // die Kartenbilder fehlen noch bzw. stammen aus einem älteren Stand: neu gestaltet, aber noch nicht gedruckt → Platzhalter; sonst die Seite der PDF
    if ((f && refPending(f)) || (info.status && info.status !== "ready")) return { pending: true, pages: pages || Number(info.pdfPages) || knownCount(f) };
    const pg = await page({ id, pdfAt: info.version }, nr);
    return { ...pg, pages: Number(info.pdfPages) || pages || knownCount(f) };
  }
  async function cardCount(fileOrId) {
    const n = knownCount(fileOrId);
    if (n) return n;
    const info = await cardInfo(fileOrId && typeof fileOrId === "object" ? fileOrId.id : fileOrId);
    return Number(info.pages) || Number(info.pdfPages) || 0;
  }
  return {
    page, card, cardCount,
    // Vorladen (aktueller und die zwei nächsten Schritte): [{page: file} | {card: file | id, i}] – Fehler zeigt erst die Ansicht
    prefetch(list) { for (const x of list || []) { if (dead) return; (x.page ? page(x.page, x.n || 1) : x.card ? card(x.card, x.i) : Promise.resolve()).catch(() => {}); } },
    destroy() {
      dead = true;
      for (const u of urls.splice(0)) { try { URL.revokeObjectURL(u); } catch {} }
      for (const dp of docs.values()) dp.then((d) => d.destroy()).catch(() => {});
      docs.clear(); pages.clear(); infos.clear();
    },
  };
}
