// tafelpdf.js – Fotos vom Tafelbild in die PDF der Präsentation einsetzen (Nachtrag 64): im Browser mit pdf-lib (wie das Kürzen und Bereinigen, pdfcut.js) – der Server
// verändert keine PDF (10 ms CPU je Anfrage im Free-Plan). Jedes Foto kommt als JPEG-Bild auf seine Folie, eingepasst in die freie Fläche (fitPhoto, wie über dem
// Folienbild), mit dünnem Rand; Text und Links der Seite bleiben unverändert. Gedrehte Seiten (/Rotate) bleiben ohne Foto (die Fläche bezöge sich dort auf etwas anderes).
// Genutzt für „Diese Präsentation herunterladen“ (Schüler:innen), „PDF ansehen“ der Lehrkraft, die Notizen-PDF, „Alle Unterlagen dieser Sitzung“ (lessonzip.js).
import { apiUrl } from "./ui.js";
import { lazy } from "./update.js";
import { pdfLib } from "./pdfcut.js";
import { fitPhoto } from "./tafellib.js";
import { tafelBoxOf } from "./shared.js";

const PHOTO_URL_RE = /^\/api\/tafel\/[a-f0-9]{16}\/\d{1,3}\?/;
/* Bytes über einen signierten Link (Folie, Foto, PDF) – nur Adressen des Servers */
export async function fetchBytes(url) {
  const r = await fetch(apiUrl(url), { credentials: "omit", cache: "no-store" });
  if (!r.ok) throw new Error("Ein Foto vom Tafelbild ließ sich nicht laden (Fehler " + r.status + ").");
  return new Uint8Array(await r.arrayBuffer());
}
/* Fotos (Liste des Servers mit url bzw. bytes, n, box) geprüft: je Folie eins, nur mit gültiger Fläche und Adresse des Servers */
export function photosToPlace(list) {
  const seen = new Set(), out = [];
  for (const p of Array.isArray(list) ? list : []) {
    const box = p && tafelBoxOf(p.box);
    if (!box || !Number.isInteger(p.n) || p.n < 1 || seen.has(p.n) || !((p.bytes instanceof Uint8Array) || (typeof p.url === "string" && PHOTO_URL_RE.test(p.url)))) continue;
    seen.add(p.n); out.push({ n: p.n, box, url: p.url, bytes: p.bytes || null });
  }
  return out.sort((a, b) => a.n - b.n);
}
/* bytes = PDF, photos = [{n (Folie = Seite), box, url | bytes}]; pageOf(n) = Index der Seite (Notizen-PDF: Folie und Anmerkungsfolien wechseln sich ab), sonst n − 1.
   → {bytes, placed} (placed = Zahl der eingesetzten Fotos; ohne eins bleibt die PDF unverändert) */
export async function pdfWithTafel(bytes, photos, { lib = null, load = fetchBytes, pageOf = (n) => n - 1 } = {}) {
  const list = photosToPlace(photos);
  if (!list.length) return { bytes, placed: 0 };
  const L = lib || (await pdfLib());
  const doc = await L.PDFDocument.load(bytes, { updateMetadata: false });
  const pages = doc.getPages();
  let placed = 0;
  for (const p of list) {
    const page = pages[pageOf(p.n)];
    if (!page) continue;
    const rot = (((page.getRotation().angle || 0) % 360) + 360) % 360;
    if (rot !== 0) continue;
    const img = await doc.embedJpg(p.bytes || (await load(p.url)));
    let cb;
    try { cb = page.getCropBox(); } catch { const s = page.getSize(); cb = { x: 0, y: 0, width: s.width, height: s.height }; }
    const r = fitPhoto(p.box, cb.width / cb.height, img.width, img.height);
    const w = (r.w / 100) * cb.width, hh = (r.h / 100) * cb.height, x = cb.x + (r.x / 100) * cb.width, y = cb.y + cb.height - (r.y / 100) * cb.height - hh;
    page.drawImage(img, { x, y, width: w, height: hh });
    page.drawRectangle({ x, y, width: w, height: hh, borderColor: L.rgb(0.35, 0.4, 0.5), borderWidth: Math.max(0.5, cb.height / 900) });
    placed++;
  }
  return placed ? { bytes: await doc.save(), placed } : { bytes, placed: 0 };
}
/* signierter Link einer PDF + Fotos → Blob (PDF mit den Fotos) */
export async function pdfUrlWithTafel(pdfUrl, photos, opt = {}) {
  const r = await fetch(apiUrl(pdfUrl), { credentials: "omit", cache: "no-store" });
  if (!r.ok) throw new Error("Die Präsentation ließ sich nicht laden (Fehler " + r.status + ").");
  const out = await pdfWithTafel(new Uint8Array(await r.arrayBuffer()), photos, opt);
  return new Blob([out.bytes], { type: "application/pdf" });
}
/* Notizen-PDF mit den Fotos (Material nur für die Lehrkraft, Nachtrag 20): frisch aus der Präsentation – Fotos eingesetzt, dann wie beim Hochladen jede Folie mit ihren
   Anmerkungsfolien (annotatedPdfBytes; die gespeicherte entstand vor den Fotos). pres = Präsentation (fileOut), request = tapi → Blob */
export async function annotatedWithTafel(pres, request) {
  const l = await request("POST", "/api/teacher/files/" + pres.id + "/link", { body: {} });
  const r = await fetch(apiUrl(l.url), { credentials: "omit", cache: "no-store" });
  if (!r.ok) throw new Error("Die Präsentation ließ sich nicht laden (Fehler " + r.status + ").");
  const lib = await pdfLib(), { annotatedPdfBytes } = await lazy(import("./pdfnotes.js"));
  const withPhotos = await pdfWithTafel(new Uint8Array(await r.arrayBuffer()), await teacherPhotos(pres.id, request), { lib });
  const notes = (await request("GET", "/api/teacher/files/" + pres.id + "/notes")).notes || [];
  const out = await annotatedPdfBytes(withPhotos.bytes, notes, lib, { codeSlides: pres.codeSlides || [], title: String(pres.name || "").replace(/\.pdf$/i, "") });
  return new Blob([out], { type: "application/pdf" });
}
/* Fotos einer Präsentation für die Lehrkraft (GET …/files/:id/tafel): nur Fotos auf Sicherungsfolien, mit deren Fläche */
export async function teacherPhotos(fileId, request) {
  const r = await request("GET", "/api/teacher/files/" + fileId + "/tafel");
  const box = new Map((r.slides || []).map((s) => [s.n, s.box]));
  return (r.photos || []).filter((p) => box.has(p.n)).map((p) => ({ n: p.n, url: p.url, box: box.get(p.n) }));
}
