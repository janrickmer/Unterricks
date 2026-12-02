// Nachtrag 64 (02.12.2026): Fotos vom Tafelbild in „Alle Unterlagen dieser Sitzung“ (lessonzip.js – Präsentation, PowerPoint und Notizen-PDF mit dem Foto auf seiner
// Folie) und in der Sitzungsdatei (sessionio.js – als Material nur für die Lehrkraft, nie wieder in die Folien eingesetzt). Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { if (s === "/vendor/pdf-lib.esm.min.js") return n("pdf-lib", c); ' +
  'if (s === "/vendor/pdf.min.mjs") return n("pdfjs-dist/legacy/build/pdf.mjs", c); if (s.endsWith("/vendor/pdf.worker.min.mjs")) return n("pdfjs-dist/legacy/build/pdf.worker.mjs", c); return n(s, c); }'));
installDom({ hash: "#/lk" });
const PL = await import("pdf-lib");
const LZ = await import("../../public/lessonzip.js");
const IO = await import("../../public/sessionio.js");
const { SESSION_FILE } = await import("../../public/sessionfile.js");
const { readZip } = await import("../../public/zip.js");

const PNG1 = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137]);
const BOX = { x: 52, y: 20, w: 44, h: 72 }, PHOTO_URL = "/api/tafel/0123456789abcdef/2?v=1700000000000&e=9&s=abc";
function fakeJpeg(w, h) {
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, ...sof, 0xff, 0xda, 0, 2, 0x55, 0xff, 0xd9]);
}
async function deck(pages = 3) {
  const d = await PL.PDFDocument.create(), f = await d.embedFont(PL.StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) d.addPage([960, 540]).drawText("Folie " + (i + 1), { x: 60, y: 400, size: 24, font: f });
  return d.save();
}
const images = async (bytes) => {
  const doc = await PL.PDFDocument.load(bytes);
  return doc.getPages().map((p) => { const x = p.node.Resources().lookup(PL.PDFName.of("XObject")); return x ? x.keys().length : 0; });
};
/* Server: Link der Präsentation, Notizen, Fotos (…/tafel); fetch liefert PDF bzw. Foto – photoFails: das Foto lässt sich nicht laden */
function serve(pres, jpg, { photoFails = false } = {}) {
  const calls = [];
  globalThis.__tapi = async (method, path) => {
    calls.push(method + " " + path);
    if (/\/files\/p1\/link$/.test(path)) return { url: "/dl/p1" };
    if (/\/files\/p1\/notes$/.test(path)) return { notes: [{ n: 2, items: ["Ergebnisse an der Tafel festhalten"] }] };
    if (/\/files\/p1\/tafel$/.test(path)) return { slides: [{ n: 2, box: BOX, title: "Gewaltenteilung" }], photos: [{ n: 2, v: 1700000000000, w: 800, h: 600, bytes: jpg.length, url: PHOTO_URL }] };
    throw Object.assign(new Error("unbekannt: " + path), { status: 404 });
  };
  const old = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/dl/p1")) return new Response(pres);
    if (u.includes("/api/tafel/0123456789abcdef/2?")) return photoFails ? new Response("weg", { status: 404 }) : new Response(jpg);
    return new Response("weg", { status: 404 });
  };
  return { calls, restore: () => { globalThis.fetch = old; } };
}
const presFile = { id: "p1", area: "presentation", kind: "file", name: "Gewaltenteilung.pdf", mime: "application/pdf", status: "ready", pages: 3, notes: 1, codeSlides: [],
  tafel: { slides: [{ n: 2, box: BOX }], photos: [{ n: 2, v: 1700000000000, w: 800, h: 600 }] } };
const lesson = { id: "0123456789abcdef", subject: "powi", klass: "9B", title: "Gewaltenteilung", topic: "Gewaltenteilung", date: "2026-12-02", portal: "" };

test("Alle Unterlagen: Foto vom Tafelbild auf Folie 2 der Präsentation (PDF und PowerPoint); lässt es sich nicht laden, die PDF wie hochgeladen mit Hinweis", async () => {
  const pres = await deck(), jpg = fakeJpeg(800, 600);
  let srv = serve(pres, jpg), r;
  try { r = await LZ.buildLessonZip({ st: { lesson, files: [presFile], sheets: [] }, libs: { raster: async () => ({ data: PNG1, mime: "image/png" }) } }); } finally { srv.restore(); }
  let by = new Map((await readZip(new Uint8Array(await r.blob.arrayBuffer()))).map((e) => [e.name, e.data]));
  const pdf = by.get("Präsentation - Gewaltenteilung.pdf");
  assert.ok(pdf, [...by.keys()].join(", "));
  assert.deepEqual(await images(pdf), [0, 1, 0], "das Foto auf Folie 2");
  assert.ok(by.has("Präsentation - Gewaltenteilung.pptx") && by.has("Notizen zu den Folien - Gewaltenteilung.pdf"));
  const notesImgs = await images(by.get("Notizen zu den Folien - Gewaltenteilung.pdf"));
  assert.ok(notesImgs.some((n) => n > 0), "Notizen-PDF aus der Präsentation mit Foto: " + notesImgs);
  assert.ok(srv.calls.includes("GET /api/teacher/files/p1/tafel"), srv.calls.join(", "));
  assert.equal(r.notes.length, 0, r.notes.join(" | "));
  // Foto weg: Präsentation unverändert, ein Hinweis
  srv = serve(pres, jpg, { photoFails: true });
  try { r = await LZ.buildLessonZip({ st: { lesson, files: [presFile], sheets: [] }, libs: { raster: async () => null } }); } finally { srv.restore(); }
  by = new Map((await readZip(new Uint8Array(await r.blob.arrayBuffer()))).map((e) => [e.name, e.data]));
  assert.deepEqual([...by.get("Präsentation - Gewaltenteilung.pdf")], [...pres], "ohne Foto wie hochgeladen");
  assert.ok(r.notes.some((x) => x.startsWith("Die Fotos vom Tafelbild ließen sich nicht in die Präsentation „Gewaltenteilung.pdf“ einsetzen – ")), r.notes.join(" | "));
  // ohne Fotos: keine Anfrage nach …/tafel
  srv = serve(pres, jpg);
  try { await LZ.buildLessonZip({ st: { lesson, files: [{ ...presFile, tafel: undefined }], sheets: [] }, libs: { raster: async () => null } }); } finally { srv.restore(); }
  assert.ok(!srv.calls.some((c) => c.endsWith("/tafel")), srv.calls.join(", "));
});

test("Sitzungsdatei: Fotos als Material nur für die Lehrkraft (JPEG), Präsentation unverändert, Hinweis; die Sicherung (full) meldet ein fehlendes Foto nur", async () => {
  const pres = await deck(), jpg = fakeJpeg(800, 600);
  const detail = { lesson, files: [presFile], drafts: [], sheets: [], messages: [] };
  let srv = serve(pres, jpg), z;
  try { z = await IO.buildSessionZip(detail, { fb: null }); } finally { srv.restore(); }
  const entries = await readZip(z.bytes);
  const data = JSON.parse(new TextDecoder().decode(entries.find((e) => e.name === SESSION_FILE.json).data));
  const photo = data.files.find((f) => f.mime === "image/jpeg");
  assert.deepEqual({ area: photo.area, kind: photo.kind, name: photo.name }, { area: "teacher", kind: "file", name: "Foto vom Tafelbild – Folie 2 – Gewaltenteilung.jpg" });
  assert.deepEqual([...entries.find((e) => e.name === photo.path).data], [...jpg]);
  const presEntry = entries.find((e) => e.name === data.files.find((f) => f.area === "presentation").path);
  assert.deepEqual([...presEntry.data], [...pres], "die Präsentation reist ohne eingesetztes Foto");
  assert.ok(!JSON.stringify(data).includes("/api/tafel/"), "keine Links in der Datei");
  assert.ok(z.notes.some((x) => x.startsWith("Die Fotos vom Tafelbild zu „Gewaltenteilung.pdf“ liegen in der Datei bei „Material nur für die Lehrkraft“")), z.notes.join(" | "));
  srv = serve(pres, jpg, { photoFails: true });
  try { z = await IO.buildSessionZip(detail, { fb: null, full: true }); } finally { srv.restore(); }
  assert.ok((z.missing || []).some((x) => x.startsWith("„Gewaltenteilung.pdf“ (Fotos vom Tafelbild): ")), JSON.stringify(z.missing));
});
