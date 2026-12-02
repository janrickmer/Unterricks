// tafellib.js – Foto vom Tafelbild in der Sicherungsfolie (Nachtrag 64, Wunsch der Lehrkraft vom 02.12.2026): reine Funktionen für Browser und Worker (keine DOM).
// Sicherungsfolien = Gerüst-Folien der Sicherung im Plenum (Nachtrag 63), die Claude laut Präsentations-Prompt unsichtbar markiert („Unterricks-Sicherung: Foto x y b h“,
// tafelMarkOf in public/shared.js). Gespeichert an der Präsentation (worker/files.js):
//   files.tafel_slides = {v:1, list:[{n, box:{x,y,w,h}, std?, title?}]}   aus der PDF (…/ready), std = ohne gültige Fläche (Rückfall-Fläche)
//   files.tafel_photos = {v:1, list:[{n, v, w, h, size, at}]}             je Sicherungsfolie höchstens ein Foto (v = Stand, zugleich Teil des Schlüssels in R2)
//   files.tafel_size  = Summe der Fotos in Byte (für die Speichergrenze)
// Nie eine Adresse gespeichert: Links auf die Fotos signiert der Server bei jeder Antwort neu (wie Folienbilder).
import { cleanSlideLine, tafelBoxOf, TAFEL_BOX_DEFAULT, PUBLIC_URL } from "./shared.js";

export const TAFEL_LIMITS = {
  slides: 60,                      // Sicherungsfolien je Präsentation (wie Video- und Umfragefolien)
  title: 160,                      // Überschrift der Folie (für die Upload-Seite)
  bytes: 2 * 1024 * 1024,          // höchstens 2 MB je Foto beim Server (der Browser verkleinert auf ≤ 1,5 MB)
  target: 1.5 * 1024 * 1024,
  side: 2000,                      // längste Seite nach dem Verkleinern
  px: 4096,                        // größer nimmt der Server nichts an
  inputMax: 40 * 1024 * 1024,      // Eingangsbild (Handyfoto) höchstens 40 MB
};

/* sichtbare Texte (Sie-Form – Upload-Seite und Sitzungsseite gehören der Lehrkraft) */
export const TAFEL_TEXT = {
  title: "Foto vom Tafelbild",
  privacy: "Fotografieren Sie nur das Tafelbild – ohne Schüler:innen.",
  privacy2: "Das Foto erscheint sofort am Beamer und bei den Schüler:innen auf dieser Folie und später in der PDF, die sie herunterladen. Unterricks verkleinert es auf Ihrem Gerät und schickt es an keine KI.",
  camera: "Foto aufnehmen", pick: "Bild auswählen", upload: "Hochladen", discard: "Verwerfen", remove: "Foto entfernen",
  done: (n) => "Das Foto ist auf Folie " + n + " eingebaut.",
  removed: (n) => "Das Foto auf Folie " + n + " ist entfernt.",
  replace: "Ein neues Foto ersetzt das bisherige.",
  qrCaption: "Foto vom Tafelbild",
  qrLabel: (n) => "QR-Code für die Lehrkraft: Foto vom Tafelbild für Folie " + n + " hochladen",
  photoAlt: (n) => "Foto vom Tafelbild auf Folie " + n,
  panel: "Fotos vom Tafelbild",
  retake: "Neu aufnehmen", take: "Foto aufnehmen",
  heic: "Dieses Bild kann Ihr Browser nicht öffnen (z. B. HEIC). Stellen Sie die Kamera auf „Maximale Kompatibilität“ (JPEG) oder wählen Sie ein JPEG- bzw. PNG-Bild.",
  tooBig: "Das Bild ist zu groß (höchstens 40 MB).",
  noShrink: "Das Foto lässt sich nicht klein genug verkleinern (höchstens 1,5 MB) – bitte ein anderes Bild wählen.",
  notImage: "Das ist kein Bild – bitte ein Foto (JPEG oder PNG) wählen.",
};

const str = (v) => (typeof v === "string" ? v : "");
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return typeof raw === "string" ? JSON.parse(raw) : null; } catch { return null; } };

/* Sicherungsfolien aus fremden Daten (Browser → Server bzw. D1) → [{n (1…pages, eindeutig), box, std?, title?}] nach n sortiert, höchstens TAFEL_LIMITS.slides;
   ungültige Einträge entfallen (die Zeile wird nachsichtig aus der PDF gelesen). Eine ungültige Fläche wird zur Rückfall-Fläche (std). */
export function cleanTafelSlides(raw, pages) {
  if (!Array.isArray(raw) || !Number.isInteger(pages) || pages < 1) return [];
  const seen = new Set(), out = [];
  for (const x of raw.slice(0, 300)) {
    const n = x && typeof x === "object" ? x.n : NaN;
    if (!Number.isInteger(n) || n < 1 || n > pages || seen.has(n)) continue;
    const box = tafelBoxOf(x.box), title = cleanSlideLine(str(x.title), TAFEL_LIMITS.title);
    seen.add(n);
    out.push({ n, box: box || { ...TAFEL_BOX_DEFAULT }, ...(!box || x.std === true ? { std: true } : {}), ...(title ? { title } : {}) });
    if (out.length >= TAFEL_LIMITS.slides) break;
  }
  return out.sort((a, b) => a.n - b.n);
}
export const tafelSlidesData = (raw, pages) => { const o = parse(raw); return cleanTafelSlides(o && Array.isArray(o.list) ? o.list : Array.isArray(o) ? o : [], pages); };
export const tafelSlidesStore = (list) => (list && list.length ? JSON.stringify({ v: 1, list }) : null);

/* Fotos aus fremden Daten → [{n, v, w, h, size, at}] (v: Stand, ganze Zahl > 0; Maße 1…px; size 1…bytes) nach n sortiert, je Folie eins */
export function cleanTafelPhotos(raw, pages) {
  if (!Array.isArray(raw) || !Number.isInteger(pages) || pages < 1) return [];
  const seen = new Set(), out = [];
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  for (const x of raw.slice(0, 300)) {
    if (!x || typeof x !== "object" || !int(x.n, 1, pages) || seen.has(x.n) || !int(x.v, 1, 9e15) || !int(x.w, 1, TAFEL_LIMITS.px) || !int(x.h, 1, TAFEL_LIMITS.px) || !int(x.size, 1, TAFEL_LIMITS.bytes)) continue;
    seen.add(x.n);
    out.push({ n: x.n, v: x.v, w: x.w, h: x.h, size: x.size, at: int(x.at, 1, 9e15) ? x.at : x.v });
    if (out.length >= TAFEL_LIMITS.slides) break;
  }
  return out.sort((a, b) => a.n - b.n);
}
export const tafelPhotosData = (raw, pages) => { const o = parse(raw); return cleanTafelPhotos(o && Array.isArray(o.list) ? o.list : [], pages); };
export const tafelPhotosStore = (list) => (list && list.length ? JSON.stringify({ v: 1, list }) : null);
export const tafelAt = (list, n) => (Array.isArray(list) ? list.find((x) => x && x.n === n) || null : null);

/* was das Durable Object je Präsentation behält (worker/live.js: Speicher „tafel:<Datei>“) – Sicherungsfolien mit Fläche und die Stände der Fotos; geprüft wie oben */
export function cleanTafelLive(raw, pages = 300) {
  const o = raw && typeof raw === "object" ? raw : {};
  return { slides: cleanTafelSlides(o.slides, pages).map((s) => ({ n: s.n, box: s.box })), photos: cleanTafelPhotos(o.photos, pages).map((p) => ({ n: p.n, v: p.v, w: p.w, h: p.h, size: p.size, at: p.at })) };
}

/* Foto eingepasst in die Fläche (object-fit: contain, zentriert): box in Prozent der Folie, ar = Breite / Höhe der Folie, pw × ph = Maße des Fotos
   → {x, y, w, h} in Prozent der Folie (für die Anzeige über dem Folienbild und für die PDF) */
export function fitPhoto(box, ar, pw, ph) {
  const b = tafelBoxOf(box) || TAFEL_BOX_DEFAULT, r = Number(ar) > 0 ? Number(ar) : 16 / 9, pa = Number(pw) > 0 && Number(ph) > 0 ? pw / ph : 4 / 3;
  const round = (v) => Math.round(v * 1000) / 1000;
  const boxAr = (b.w * r) / b.h;   // Seitenverhältnis der Fläche in echten Maßen
  if (pa >= boxAr) { const hh = (b.w * r) / pa; return { x: b.x, y: round(b.y + (b.h - hh) / 2), w: b.w, h: round(hh) }; }
  const ww = (b.h * pa) / r;
  return { x: round(b.x + (b.w - ww) / 2), y: b.y, w: round(ww), h: b.h };
}

/* Adresse der Upload-Seite der Lehrkraft (Inhalt des QR-Codes): öffentliche Oberfläche wie der Schüler-Link der Codefolie (Nachtrag 50) – kein Geheimnis, aufrufbar
   nur mit Anmeldung der Lehrkraft (teacher.js: ohne Anmeldung erst die Anmeldung, danach zurück hierher) */
export const TAFEL_ROUTE_RE = /^#\/lk\/tafel\/([a-f0-9]{16})\/([1-9]\d{0,2})$/;
export const tafelHash = (lessonId, n) => "#/lk/tafel/" + lessonId + "/" + n;
export const tafelUrl = (lessonId, n, base = PUBLIC_URL) => String(base).replace(/\/+$/, "") + "/" + tafelHash(lessonId, n);

/* ---------- JPEG (der Browser verkleinert jedes Foto zu JPEG; der Server prüft nur den Kopf) ---------- */
export const isJpeg = (u8) => !!u8 && u8.length > 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff;
/* Maße aus dem SOF-Segment (Baseline, Progressive …) → {w, h} oder null – ohne das Bild zu dekodieren */
export function jpegSize(u8) {
  if (!isJpeg(u8)) return null;
  let i = 2;
  while (i + 9 < u8.length) {
    if (u8[i] !== 0xff) return null;
    const m = u8[i + 1];
    if (m === 0xff) { i++; continue; }   // Füllbytes
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (m === 0xd9 || m === 0xda) return null;   // Ende bzw. Bilddaten vor dem SOF
    const len = (u8[i + 2] << 8) | u8[i + 3];
    if (len < 2) return null;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const h = (u8[i + 5] << 8) | u8[i + 6], w = (u8[i + 7] << 8) | u8[i + 8];
      return w > 0 && h > 0 ? { w, h } : null;
    }
    i += 2 + len;
  }
  return null;
}
/* „1600 × 1200 Pixel · 640 KB“ */
export const photoMeta = (w, h, bytes) => w + " × " + h + " Pixel · " + (bytes >= 1024 * 1024 ? (Math.round((bytes / 1024 / 1024) * 10) / 10).toString().replace(".", ",") + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB");
