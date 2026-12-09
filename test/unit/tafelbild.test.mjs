// Nachtrag 64 (02.12.2026): Foto vom Tafelbild in die Sicherungsfolie – Präsentations-Prompt (unsichtbare Zeile „Unterricks-Sicherung: Foto x y b h“ auf jeder Gerüst-Folie),
// Lesen der Zeile (public/shared.js tafelMarkOf, auch aus einer echten PDF), Daten (public/tafellib.js), Server (…/ready, Upload-Seite, Hochladen, Ersetzen, Entfernen,
// signierter Link, Folienfenster und Download der Schüler:innen), Durable Object (Foto live an alle, QR-Code-Fläche nur Lehrkraft und Beamer), Anzeige (tafelview.js:
// QR-Code nur, wenn verlangt) und die PDF mit eingesetztem Foto (tafelpdf.js). Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript," + encodeURIComponent("export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"), shortCircuit: true } : n(s, c); }'));

class FakeWs {
  constructor() { this.sent = []; this.closed = null; this.att = null; }
  serializeAttachment(v) { this.att = structuredClone(v); }
  deserializeAttachment() { return this.att === null ? null : structuredClone(this.att); }
  send(m) { if (this.closed) throw new Error("geschlossen"); this.sent.push(m); }
  close(code, reason) { if (!this.closed) this.closed = { code, reason }; }
  msgs() { return this.sent.filter((x) => x !== "pong").map((x) => JSON.parse(x)); }
  last() { const m = this.msgs(); return m[m.length - 1]; }
}
globalThis.WebSocketPair = class { constructor() { this[0] = new FakeWs(); this[1] = new FakeWs(); } };
globalThis.WebSocketRequestResponsePair = class { constructor(a, b) { this.a = a; this.b = b; } };
const NativeResponse = globalThis.Response;
globalThis.Response = class extends NativeResponse {
  constructor(body, init) {
    if (init && init.status === 101) { super(null, { status: 200 }); Object.defineProperty(this, "status", { value: 101 }); this.webSocket = init.webSocket; }
    else super(body, init);
  }
};

const PL = await import("pdf-lib");
const { PDFDocument, StandardFonts, rgb, setTextRenderingMode } = PL;
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const S = await import("../../public/shared.js");
const TL = await import("../../public/tafellib.js");
const TP = await import("../../public/tafelpdf.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const F = await import("../../worker/files.js");
const L = await import("../../worker/lessons.js");
const ST = await import("../../worker/student.js");
const { LiveRoom } = await import("../../worker/live.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { COLUMNS } = await import("../../worker/db.js");
const src = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

/* ---------- Präsentations-Prompt ---------- */
const CTX = { subject: "powi", klass: "8C", lesson: { title: "Gewaltenteilung", topic: "Wer kontrolliert wen?", durationMin: 90 }, materials: [], sheets: [] };
const PORTAL = "**1) Einstieg**\n- Karikatur\n\n**2) Partnerarbeit**\n- Feibeitsblatt ~~Gewaltenteilung~~\n- Ergebnisse im Plenum besprechen";
test("Prompt: Abschnitt „Foto vom Tafelbild“ direkt nach „Phase jeder Folie“ – unsichtbare Zeile auf jeder Gerüst-Folie, freie Fläche, untere rechte Ecke frei; nur Gymnasium", () => {
  assert.equal(S.TAFEL_MARK, "Unterricks-Sicherung");
  assert.equal(S.tafelMarkLine(), "Unterricks-Sicherung: Foto 52 20 44 72");
  assert.deepEqual({ ...S.TAFEL_BOX_DEFAULT }, { x: 52, y: 20, w: 44, h: 72 });
  for (const klass of ["8C", "6B", "Q2-GK", "EA"]) {
    const p = S.claudePresentationPrompt({ ...CTX, klass }, PORTAL, []);
    const at = p.indexOf("## Foto vom Tafelbild: freie Fläche auf jeder Gerüst-Folie"), sec = p.slice(at, p.indexOf("## Notizen für die Lehrkraft"));
    assert.ok(at > p.indexOf("## Phase jeder Folie: unsichtbar in der PDF") && at < p.indexOf("## Notizen für die Lehrkraft"), klass + ": Platz");
    assert.equal(p.split("## Foto vom Tafelbild").length - 1, 1, klass + ": genau einmal");
    for (const t of ["zeigt mir Unterricks im Unterricht deshalb unten rechts einen kleinen QR-Code", "live am Beamer, bei den Schüler:innen und in der PDF, die sie nach der Stunde herunterladen",
      "genau eine Zeile „Unterricks-Sicherung: Foto 52 20 44 72“ als echter Text in einer Zeile", "zusätzlich zur Zeile „Unterricks-Phase: …“ und genauso unsichtbar",
      "Abstand vom linken Rand, Abstand vom oberen Rand, Breite und Höhe", "mindestens 40 % der Breite und die Hälfte der Höhe",
      "kein Text, kein Bild, keine Linie und kein Rahmen darin", "Halte außerdem die untere rechte Ecke der Folie frei (etwa 15 % der Breite und 25 % der Höhe)",
      "Nur Gerüst-Folien bekommen diese Zeile – nicht die Ergebnis-Folie, keine andere Folie und nie eine Unterricks-Codefolie", "Zeichne selbst keinen QR-Code"])
      assert.ok(sec.includes(t), klass + ": " + t);
    assert.ok(!sec.includes(S.NOTE_DO_LABEL) && !p.includes("Zwischenstopp"), klass + ": ohne „Lehrkraft:“ und ohne „Zwischenstopp“");
    // die Regel der Codefolie bleibt richtig: die Zeile gehört nie auf eine Codefolie (die einzige Ausnahme dort bleibt die Phase)
    assert.ok(p.includes("weiterer Text würde Teil der Überschrift (einzige Ausnahme: die unsichtbare Zeile „Unterricks-Phase: …“, siehe „Phase jeder Folie“)"));
    assert.ok(p.includes("- " + S.plenumSlidesRule(klass === "6B")), klass + ": Gerüst-Folie aus Nachtrag 63 gibt es");
  }
  // die Grundschule hat keine Präsentation – riefe sie den Prompt doch auf, bliebe er ohne den Abschnitt; ohne ihn ist der Prompt byte-gleich zum Stand davor
  assert.ok(!S.claudePresentationPrompt({ ...CTX, subject: S.GS_SUBJECT, klass: "gs0123abcd" }, PORTAL, []).includes("Unterricks-Sicherung"));
  const p = S.claudePresentationPrompt(CTX, PORTAL, []);
  assert.ok(p.includes("## Phase jeder Folie: unsichtbar in der PDF") && p.includes(S.tafelPromptSection() + "\n\n## Notizen für die Lehrkraft"), "eigener Absatz vor den Notizen");
});

/* ---------- Zeile lesen ---------- */
test("Zeile lesen: mit Fläche, ohne bzw. mit ungültiger Fläche (Rückfall-Fläche), gesperrt, Vollbreite, verteilt; nie in der Überschrift einer Codefolie", () => {
  const t = (lines, items) => S.tafelMarkOf(lines, items);
  assert.deepEqual(t(["Unterricks-Sicherung: Foto 52 20 44 72"]), { box: { x: 52, y: 20, w: 44, h: 72 }, std: false });
  assert.deepEqual(t(["unterricks – sicherung: foto 10, 20, 40, 60 %"]), { box: { x: 10, y: 20, w: 40, h: 60 }, std: false });
  assert.deepEqual(t(["U n t e r r i c k s - S i c h e r u n g :  F o t o  5 2  2 0  4 4  7 2"]).box, { x: 52, y: 20, w: 44, h: 72 }, "gesperrt");
  assert.deepEqual(t(["Unterricks-Sicherung: Foto ５０ １０ ４０ ８０"]).box, { x: 50, y: 10, w: 40, h: 80 }, "Vollbreite");
  assert.deepEqual(t(["Unterricks-Sicherung:", "Foto 50 10 40 80"]).box, { x: 50, y: 10, w: 40, h: 80 }, "über zwei Zeilen");
  assert.deepEqual(t(["x"], ["Unterricks-", "Sicherung: Foto 50 10 40 80"]), null, "in getrennten Stücken ohne Zeile: nichts (die Zeilen tragen sie)");
  assert.deepEqual(t(["Unterricks-Sicherung: Foto 50 10 40 80"], ["Unterricks-Sicherung:"]).box, { x: 50, y: 10, w: 40, h: 80 }, "eine Fundstelle mit Fläche gewinnt");
  for (const bad of ["Unterricks-Sicherung: Foto", "Unterricks-Sicherung: Foto 80 20 44 72", "Unterricks-Sicherung: Foto 52 20 44", "Unterricks-Sicherung: Foto 0 0 5 90", "Unterricks-Sicherung: Foto 120 1 1 1"])
    assert.deepEqual(t([bad]), { box: { ...S.TAFEL_BOX_DEFAULT }, std: true }, bad);
  for (const none of [["Sicherung im Plenum"], ["Unterricks-Phase: 3"], [], null]) assert.equal(t(none), null, JSON.stringify(none));
  assert.equal(S.stripTafelMarks("Titel Unterricks-Sicherung: Foto 52 20 44 72 Rest").replace(/\s+/g, " "), "Titel Rest");
  assert.deepEqual(S.tafelBoxOf([52, 20, 44, 72]), { x: 52, y: 20, w: 44, h: 72 });
  for (const b of [[52, 20, 49, 72], [1.5, 2, 30, 30], [0, 0, 9, 50], "52 20 44 72", null]) assert.equal(S.tafelBoxOf(b), null, JSON.stringify(b));
  // Codefolie: die Zeile wird nie Überschrift (laut Prompt steht sie dort nie – falls doch)
  const piece = (str, x, base, h) => ({ str, x, base, w: str.length * h * 0.5, h, eol: false });
  const lines = S.slideTextLines([piece("Bearbeitet die Aufgaben 1 bis 3.", 100, 260, 40), piece("Unterricks-Sicherung: Foto 52 20 44 72", 100, 600, 44), piece(S.CODE_SLIDE_LINE, 100, 1050, 16)]);
  assert.deepEqual(S.codeSlideLines(lines, 1080), ["Bearbeitet die Aufgaben 1 bis 3."]);
});

async function pdfLines(bytes, scale = 2) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes).slice(), isEvalSupported: false, verbosity: 0 }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i), vp = page.getViewport({ scale }), tc = await page.getTextContent();
    const items = tc.items.filter((it) => typeof it.str === "string").map((it) => {
      const tx = pdfjs.Util.transform(vp.transform, it.transform), hgt = Math.hypot(tx[2], tx[3]);
      return { str: it.str, x: tx[4], base: tx[5], w: it.width * scale, h: hgt, eol: !!it.hasEOL };
    });
    out.push({ lines: S.slideTextLines(items), items, h: vp.height });
  }
  await doc.destroy();
  return out;
}
// Präsentation wie von Claude: Folie 1 Titel, Folie 2 Gerüst-Folie (Sicherungszeile im Modus 3 bzw. 1,5 pt in Hintergrundfarbe), Folie 3 Ergebnis-Folie ohne Zeile
export async function tafelDeck(mode = "invisible", line = "Unterricks-Sicherung: Foto 52 20 44 72") {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), bg = rgb(0.12, 0.2, 0.38);
  const slide = (lines) => { const p = d.addPage([960, 540]); p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: bg }); lines.forEach(([t, y, s]) => p.drawText(t, { x: 60, y, size: s, font: f, color: rgb(1, 1, 1) })); return p; };
  slide([["Gewaltenteilung", 300, 48]]);
  const g = slide([["Wer kontrolliert wen?", 470, 36], ["Legislative", 380, 26], ["Exekutive", 320, 26], ["Judikative", 260, 26]]);
  if (mode === "invisible") { g.pushOperators(setTextRenderingMode(3)); g.drawText(line, { x: 20, y: 6, size: 9, font: f }); g.pushOperators(setTextRenderingMode(0)); }
  else g.drawText(line, { x: 2, y: 1, size: 1.5, font: f, color: bg });
  g.drawText("Unterricks-Phase: 2", { x: 300, y: 1, size: 1.5, font: f, color: bg });
  slide([["Ergebnis: Gewaltenteilung", 470, 36]]);
  return d.save();
}
test("echte PDF: Sicherungszeile im Modus 3 und in Hintergrundfarbe gelesen, Überschrift der Folie ohne die Zeile", async () => {
  const { slideTitleOf } = await import("../../public/videoslides.js");
  for (const mode of ["invisible", "bg"]) {
    const pages = await pdfLines(await tafelDeck(mode));
    assert.deepEqual(pages.map((p) => S.tafelMarkOf(p.lines, p.items)), [null, { box: { x: 52, y: 20, w: 44, h: 72 }, std: false }, null], mode);
    assert.equal(S.phaseMarkOf(pages[1].lines, pages[1].items), 2, mode + ": die Phase daneben bleibt lesbar");
    assert.equal(slideTitleOf(pages[1].lines.map((l) => ({ ...l, text: S.stripTafelMarks(l.text) }))), "Wer kontrolliert wen?", mode);
  }
  // presenter.js liest beides an derselben Stelle wie die Phase und schickt tafel mit …/ready (nie auf einer Codefolie)
  const pr = src("public/presenter.js");
  assert.ok(pr.includes("const tk = head ? null : tafelMarkOf(lines, items);") && pr.includes("collects: cols, collectsHand, wippes: wps, wippesHand, tafel: tafelSlides } });"));
});

/* ---------- Daten ---------- */
test("Daten: Sicherungsfolien und Fotos geprüft, Foto eingepasst (fitPhoto), JPEG-Kopf, Adresse der Upload-Seite", () => {
  assert.deepEqual(TL.cleanTafelSlides([{ n: 2, box: { x: 50, y: 10, w: 40, h: 80 }, title: "Gerüst\nTabelle" }, { n: 2, box: null }, { n: 9, box: null }, { n: 1, box: [1, 2, 3, 4] }, "x"], 5),
    [{ n: 1, box: { ...S.TAFEL_BOX_DEFAULT }, std: true }, { n: 2, box: { x: 50, y: 10, w: 40, h: 80 }, title: "Gerüst Tabelle" }]);
  assert.deepEqual(TL.tafelSlidesData(JSON.stringify({ v: 1, list: [{ n: 3, box: { x: 52, y: 20, w: 44, h: 72 } }] }), 3), [{ n: 3, box: { x: 52, y: 20, w: 44, h: 72 } }]);
  assert.deepEqual(TL.tafelSlidesData("kaputt", 3), []);
  const ph = { n: 2, v: 1700, w: 2000, h: 1500, size: 900000, at: 1700 };
  assert.deepEqual(TL.cleanTafelPhotos([ph, { ...ph }, { ...ph, n: 3, size: 3e6 }, { ...ph, n: 4, w: 5000 }, { ...ph, n: 1, v: 0 }], 5), [ph], "je Folie eins, Grenzen");
  assert.equal(TL.tafelPhotosStore([]), null);
  // Fläche 52/20/44/72 einer 16:9-Folie hat in echten Maßen das Seitenverhältnis 78,2 : 72 (≈ 1,09): ein 4:3-Foto ist breiter → volle Breite, senkrecht zentriert
  const r = TL.fitPhoto({ x: 52, y: 20, w: 44, h: 72 }, 16 / 9, 4, 3);
  assert.deepEqual([r.x, r.w, r.y, r.h], [52, 44, 26.667, 58.667]);
  const q = TL.fitPhoto({ x: 52, y: 20, w: 44, h: 72 }, 16 / 9, 3, 4);   // hochkant: volle Höhe, waagerecht zentriert
  assert.deepEqual([q.y, q.h], [20, 72]); assert.ok(Math.abs(q.w - 30.375) < 0.01 && Math.abs(q.x + q.w / 2 - 74) < 0.01, JSON.stringify(q));
  const jpg = fakeJpeg(1280, 960);
  assert.deepEqual(TL.jpegSize(jpg), { w: 1280, h: 960 });
  assert.equal(TL.jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), null); assert.equal(TL.jpegSize(jpg.slice(0, 12)), null);
  assert.equal(TL.tafelUrl("0123456789abcdef", 5), "https://unterricks.janrickmer.de/#/lk/tafel/0123456789abcdef/5");
  assert.ok(TL.TAFEL_ROUTE_RE.test("#/lk/tafel/0123456789abcdef/5") && !TL.TAFEL_ROUTE_RE.test("#/lk/tafel/0123456789abcdef/0"));
  assert.equal(TL.photoMeta(2000, 1500, 1.3 * 1024 * 1024), "2000 × 1500 Pixel · 1,3 MB");
  assert.equal(TL.TAFEL_TEXT.privacy, "Fotografieren Sie nur das Tafelbild – ohne Schüler:innen.");
});
// ein JPEG-Kopf, wie ihn pdf-lib und der Server lesen (SOF0 mit Maßen, 3 Kanäle) – zum Prüfen genügt der Kopf
function fakeJpeg(w, h, pad = 0) {
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, ...sof, 0xff, 0xda, 0, 2, ...new Array(pad).fill(0x55), 0xff, 0xd9]);
}

/* ---------- Server ---------- */
const TOKEN = "lehrkraft-token-tafel", STOKEN = "schueler-token-tafel", DEV = "dddddddddddddddd", SECRET = "nur-test-geheimnis-tafel";
const callAs = (tok) => async (c, fn, method, path, body, ...args) => {
  const raw = body instanceof Uint8Array;
  const headers = { Authorization: "Bearer " + tok, "Content-Type": raw ? (/\/tafel\//.test(path) ? "image/jpeg" : /\/slides\//.test(path) ? "image/jpeg" : "application/pdf") : "application/json" };
  if (raw) headers["Content-Length"] = String(body.length);
  const req = new Request("https://unterricks.test" + path, { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: res.headers.get("content-type")?.includes("json") ? await res.json() : res, res }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code } }; }
};
const call = callAs(TOKEN), scall = callAs(STOKEN);
function roomCtx() {
  const data = new Map(), socks = [];
  const put = async (k, v) => { if (k && typeof k === "object") { for (const [a, b] of Object.entries(k)) data.set(a, structuredClone(b)); } else data.set(k, structuredClone(v)); };
  return { socks, data,
    storage: { get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined), put, delete: async (k) => { for (const x of Array.isArray(k) ? k : [k]) data.delete(x); }, setAlarm: async () => {},
      list: async ({ prefix = "" } = {}) => new Map([...data].filter(([k]) => k.startsWith(prefix))) },
    acceptWebSocket(ws, tags) { socks.push({ ws, tags, gone: false }); },
    getWebSockets(tag) { return socks.filter((s) => !s.gone && (!tag || s.tags.includes(tag))).map((s) => s.ws); },
    getTags(ws) { const s = socks.find((x) => x.ws === ws); return s ? s.tags : []; },
    setWebSocketAutoResponse() {} };
}
const UP = { headers: { Upgrade: "websocket" } };
async function join(room, role, extra = "") {
  const res = await room.fetch(new Request("https://live/ws?role=" + role + extra, UP));
  assert.equal(res.status, 101);
  return room.ctx.socks[room.ctx.socks.length - 1].ws;
}
async function setup() {
  const c = fakeCtx({ SETTINGS_SECRET: SECRET });
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
  const l = await L.createLesson(c.db, { subject: "powi", klass: "8C", title: "Gewaltenteilung", date: new Date(c.now - 2 * 864e5).toISOString().slice(0, 10), startTime: "08:00", durationMin: 90 }, c.now - 864e5);
  await c.db.prepare("UPDATE lessons SET portal=?2 WHERE id=?1").bind(l.id, PORTAL).run();
  c.db.raw.prepare("INSERT INTO student_devices(id, token_hash, klass, subject, created_at, last_seen, auth_until) VALUES(?, ?, '8C', 'powi', ?, ?, ?)").run(DEV, await sha256Hex(STOKEN), c.now, c.now, c.now + 3600e3);
  c.db.raw.prepare("INSERT INTO student_access(device_id, lesson_id, joined_at) VALUES(?, ?, ?)").run(DEV, l.id, c.now - 600e3);
  const rooms = new Map();
  c.env.LIVE = { idFromName: (n) => n, get: (id) => {
    if (!rooms.has(id)) rooms.set(id, new LiveRoom(roomCtx(), c.env));
    const room = rooms.get(id);
    return { fetch: (u, init) => room.fetch(typeof u === "string" ? new Request(u, init) : u) };
  } };
  c.room = () => { c.env.LIVE.get(l.id); return rooms.get(l.id); };
  const up = await call(c, F.routePresentationUpload, "POST", "/api/teacher/lessons/" + l.id + "/presentation?name=Gewaltenteilung.pdf", await tafelDeck(), l.id);
  const fid = up.data.file.id;
  for (let n = 1; n <= 3; n++) await call(c, F.routeSlideUpload, "PUT", "/api/teacher/files/" + fid + "/slides/" + n + "?w=1920&h=1080", new Uint8Array([0xff, 0xd8, n]), fid, String(n));
  return { c, l, fid };
}
const ready = (c, fid, body) => call(c, F.routePresentationReady, "POST", "/x", body, fid);
const MARK = [{ n: 2, box: { x: 52, y: 20, w: 44, h: 72 }, title: "Wer kontrolliert wen?" }];
const uploadPhoto = (c, fid, n, bytes, tok = TOKEN) => callAs(tok)(c, F.routeTafelUpload, "POST", "/api/teacher/files/" + fid + "/tafel/" + n, bytes, fid, String(n));

test("Server: neue Spalten (additiv); …/ready speichert die Sicherungsfolien nachsichtig, fileOut und …/slides liefern sie; ältere Seite ohne Feld: bleibt", async () => {
  for (const col of ["tafel_slides", "tafel_photos", "tafel_size"]) assert.ok(COLUMNS.some(([t, c2]) => t === "files" && c2 === col), col);
  const { c, l, fid } = await setup();
  let r = await ready(c, fid, { pages: 3, codeSlides: [], tafel: [...MARK, { n: 9, box: null }, { n: 3, box: [1, 2, 3, 4] }] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.file.tafel, { slides: [...MARK, { n: 3, box: { ...S.TAFEL_BOX_DEFAULT }, std: true }], photos: [] });
  const sl = await call(c, F.routeTeacherSlides, "GET", "/x", undefined, fid);
  assert.deepEqual(sl.data.tafel.slides.map((x) => x.n), [2, 3]);
  const lg = await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id);
  assert.deepEqual(lg.data.files.find((f) => f.area === "presentation").tafel.slides.map((x) => x.n), [2, 3], "GET lesson (FILE_COLS)");
  assert.deepEqual((await ready(c, fid, { pages: 3, codeSlides: [] })).data.file.tafel.slides.map((x) => x.n), [2, 3], "ohne Feld bleibt es");
  r = await ready(c, fid, { pages: 3, codeSlides: [], tafel: [] });
  assert.equal(r.data.file.tafel, undefined, "ohne Sicherungsfolien kein Feld in fileOut (ältere Präsentationen bleiben, wie sie waren)");
});

test("Server: Upload-Seite (nur Lehrkraft), Hochladen (JPEG, Grenzen, nur Sicherungsfolien), Ersetzen, Entfernen, signierter Link; Durable Object bekommt den Stand", async () => {
  const { c, l, fid } = await setup();
  await ready(c, fid, { pages: 3, codeSlides: [], phases: [1, 2, 2], tafel: MARK });
  const info = (n, tok = TOKEN) => callAs(tok)(c, F.routeTafelInfo, "GET", "/x", undefined, l.id, String(n));
  let r = await info(2);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([r.data.slide.n, r.data.slide.title, r.data.slide.phase, r.data.slide.box, r.data.photo, r.data.file.id], [2, "Wer kontrolliert wen?", { n: 2, title: "Partnerarbeit" }, MARK[0].box, null, fid]);
  assert.match(r.data.slide.url, /^\/api\/slide\/[a-f0-9]{16}\/2\?e=/);
  assert.equal((await info(2, "falsch")).status, 401, "nur mit Anmeldung der Lehrkraft");
  assert.equal((await info(2, STOKEN)).status, 401, "nicht mit dem Token von Schüler:innen");
  assert.deepEqual([(await info(1)).status, (await info(1)).data.code], [409, "not_marked"], "Folie 1 ist keine Sicherungsfolie");
  assert.equal((await info(7)).status, 404, "diese Folie gibt es nicht");
  // Hochladen
  const jpg = fakeJpeg(2000, 1500, 400);
  assert.deepEqual([(await uploadPhoto(c, fid, 1, jpg)).status, (await uploadPhoto(c, fid, 1, jpg)).data.code], [409, "not_marked"], "nur Sicherungsfolien");
  assert.equal((await uploadPhoto(c, fid, 2, jpg, "falsch")).status, 401, "nur Lehrkraft");
  assert.equal((await uploadPhoto(c, fid, 2, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]))).status, 400, "kein JPEG");
  assert.equal((await uploadPhoto(c, fid, 2, fakeJpeg(5000, 3000))).status, 400, "zu viele Pixel");
  assert.equal((await uploadPhoto(c, fid, 2, new Uint8Array(F.MAX_TAFEL + 1))).status, 413, "zu groß");
  assert.equal((await uploadPhoto(c, fid, 2, new Uint8Array(0))).status, 411, "leer");
  const room = c.room(), tws = await join(room, "teacher", "&lid=" + l.id), sws = await join(room, "student"), bws = await join(room, "beamer", "&gen=0&exp=4000000000000");
  await room.webSocketMessage(tws, JSON.stringify({ t: "start", fileId: fid, pages: 3, slide: 2, code: "K7QM4X", title: "T", codeSlides: [] }));
  const sBefore = sws.msgs().length;
  r = await uploadPhoto(c, fid, 2, jpg);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const v1 = r.data.photo.v;
  assert.deepEqual([r.data.photo.n, r.data.photo.w, r.data.photo.h, r.data.photo.size], [2, 2000, 1500, jpg.length]);
  assert.ok(c.env.FILES.m.has(F.tafelKey(l.id, fid, 2, v1)), "in R2");
  assert.equal(c.db.raw.prepare("SELECT tafel_size FROM files WHERE id=?").get(fid).tafel_size, jpg.length, "zählt zum belegten Speicher");
  // live: alle bekommen das Foto der aktuellen Folie, Lehrkraft und Beamer dazu die Fläche (QR-Code), v bleibt
  const st = sws.last(), tm = tws.last(), bm = bws.last();
  assert.ok(sws.msgs().length > sBefore);
  assert.deepEqual([st.photo.n, st.photo.box, st.photo.v, st.tafel], [2, MARK[0].box, v1, undefined], "Schüler:innen: nur das Foto, keine Fläche für den QR-Code");
  assert.deepEqual([tm.photo.n, tm.tafel, bm.tafel], [2, { n: 2, box: MARK[0].box }, { n: 2, box: MARK[0].box }]);
  assert.equal(st.v, tm.v, "v bleibt (das Folienbild lädt nicht neu)");
  // signierter Link: liefert das JPEG; ein veralteter Stand bzw. eine andere Folie nicht
  const get = (url) => call(c, F.routeTafelPhoto, "GET", url, undefined, url.split("/")[3], url.split("/")[4].split("?")[0]);
  const ok = await get(st.photo.url);
  assert.equal(ok.status, 200); assert.equal(ok.res.headers.get("content-type"), "image/jpeg"); assert.deepEqual(new Uint8Array(await ok.res.arrayBuffer()), jpg);
  assert.equal((await get(st.photo.url.replace(/s=[^&]+$/, "s=abc"))).status, 403, "Signatur");
  assert.equal((await get(st.photo.url.replace("/2?", "/3?"))).status, 403, "andere Folie");
  // Ersetzen: neuer Stand, das alte Foto ist weg (auch über den alten Link)
  const jpg2 = fakeJpeg(1600, 1200, 10);
  c.now += 1000;
  r = await uploadPhoto(c, fid, 2, jpg2);
  const v2 = r.data.photo.v;
  assert.ok(v2 > v1 && !c.env.FILES.m.has(F.tafelKey(l.id, fid, 2, v1)) && c.env.FILES.m.has(F.tafelKey(l.id, fid, 2, v2)), "ersetzt");
  assert.equal((await get(st.photo.url)).status, 404, "alter Link liefert nichts mehr");
  assert.equal(c.db.raw.prepare("SELECT tafel_size FROM files WHERE id=?").get(fid).tafel_size, jpg2.length);
  assert.equal(sws.last().photo.v, v2);
  // unter „Sitzungscode zeigen“ (Nachtrag 73): Lehrkraft und Beamer sehen die Codefolie ohne Foto – die Schüler:innen weiter die Folie samt Foto
  await room.webSocketMessage(tws, JSON.stringify({ t: "code", on: true }));
  assert.deepEqual([tws.last().view, tws.last().photo, tws.last().tafel], ["code", undefined, undefined], "Sitzungscode zeigen: an der Codefolie kein Foto");
  assert.equal(sws.last().photo.v, v2, "die Schüler:innen behalten Folie und Foto");
  assert.equal((await room.message("student")).photo.v, v2, "… auch neu verbundene");
  await room.webSocketMessage(tws, JSON.stringify({ t: "code", on: false }));
  assert.equal(tws.last().photo.v, v2);
  await room.webSocketMessage(tws, JSON.stringify({ t: "goto", slide: 1 }));
  assert.deepEqual([sws.last().photo, tws.last().tafel], [undefined, undefined], "andere Folie: nichts");
  await room.webSocketMessage(tws, JSON.stringify({ t: "goto", slide: 2 }));
  assert.equal(sws.last().photo.v, v2);
  // Entfernen
  r = await call(c, F.routeTafelDelete, "DELETE", "/x", undefined, fid, "2");
  assert.deepEqual([r.status, r.data.removed, r.data.photos], [200, true, []]);
  assert.ok(!c.env.FILES.m.has(F.tafelKey(l.id, fid, 2, v2)));
  assert.equal(c.db.raw.prepare("SELECT tafel_size, tafel_photos FROM files WHERE id=?").get(fid).tafel_size, null);
  assert.equal(sws.last().photo, undefined, "live sofort weg");
  assert.deepEqual(tws.last().tafel, { n: 2, box: MARK[0].box }, "QR-Fläche bleibt (Sicherungsfolie)");
});

test("Durable Object: Daten der Lehrkraft beim Start gelten nur, solange es zu dieser Präsentation nichts hat; Löschen bzw. Ersetzen räumt auf", async () => {
  const room = new LiveRoom(roomCtx(), { SETTINGS_SECRET: SECRET });
  const FILE = "0123456789abcdef", tws = await join(room, "teacher");
  const photo = { n: 2, v: 5, w: 800, h: 600, size: 1000, at: 5 };
  await room.webSocketMessage(tws, JSON.stringify({ t: "start", fileId: FILE, pages: 3, slide: 2, tafel: { slides: MARK, photos: [photo] } }));
  assert.deepEqual([tws.last().photo.v, tws.last().tafel], [5, { n: 2, box: MARK[0].box }]);
  await room.fetch(new Request("https://live/tafel?file=" + FILE, { method: "POST", body: JSON.stringify({ slides: MARK, photos: [{ ...photo, v: 9 }] }) }));
  assert.equal(tws.last().photo.v, 9, "Stand vom Server gilt immer");
  await room.webSocketMessage(tws, JSON.stringify({ t: "start", fileId: FILE, pages: 3, slide: 2, tafel: { slides: MARK, photos: [photo] } }));
  assert.equal(tws.last().photo.v, 9, "eine ältere Seite der Lehrkraft überschreibt kein neueres Foto");
  assert.equal((await room.fetch(new Request("https://live/tafel?file=x", { method: "POST", body: "{}" }))).status, 400);
  await room.fetch(new Request("https://live/reset?pollsFile=" + FILE, { method: "POST" }));
  assert.equal(room.ctx.data.has("tafel:" + FILE), false, "Präsentation gelöscht bzw. ersetzt");
  await room.fetch(new Request("https://live/tafel?file=" + FILE, { method: "POST", body: JSON.stringify({ slides: MARK, photos: [] }) }));
  await room.fetch(new Request("https://live/reset?beamers=1", { method: "POST" }));
  assert.equal([...room.ctx.data.keys()].some((k) => k.startsWith("tafel:")), false, "Sitzung gelöscht");
});

test("Schüler:innen nach der Sitzung: Folienfenster mit Foto (nur bis zur freigegebenen Folie), Download mit Fotos und Dateiname; Löschen der Präsentation löscht die Fotos", async () => {
  const { c, l, fid } = await setup();
  await ready(c, fid, { pages: 3, codeSlides: [], tafel: [...MARK, { n: 3, box: MARK[0].box }] });
  const jpg = fakeJpeg(800, 600);
  await uploadPhoto(c, fid, 2, jpg);
  c.now += 10; await uploadPhoto(c, fid, 3, jpg);
  let r = await scall(c, ST.routeStudentPresentationSlides, "POST", "/x", { from: 1, to: 3 }, l.id);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.slides.map((x) => (x.tafel ? x.n : null)).filter(Boolean), [2, 3]);
  assert.match(r.data.slides[1].tafel.url, /^\/api\/tafel\/[a-f0-9]{16}\/2\?v=\d+&p=st&e=/);
  const get = (url) => call(c, F.routeTafelPhoto, "GET", url, undefined, url.split("/")[3], url.split("/")[4].split("?")[0]);
  assert.equal((await get(r.data.slides[2].tafel.url)).status, 200);
  r = await scall(c, ST.routeStudentPresentationLink, "POST", "/x", { inline: false }, l.id);
  assert.deepEqual([r.data.tafel.map((x) => x.n), r.data.name], [[2, 3], "Gewaltenteilung.pdf"]);
  // „Bis hier gezeigt“ bis Folie 2: Folie 3 samt Foto nicht mehr – auch nicht über einen schon ausgegebenen Link
  const old3 = r.data.tafel[1].url;
  c.db.raw.prepare("UPDATE files SET shown_until=2, cut_size=10 WHERE id=?").run(fid);
  r = await scall(c, ST.routeStudentPresentationLink, "POST", "/x", { inline: false }, l.id);
  assert.deepEqual([r.data.tafel.map((x) => x.n), r.data.name], [[2], "Gewaltenteilung (Folie 1–2).pdf"]);
  assert.equal((await get(old3)).status, 403, "jenseits der Markierung nicht mehr freigegeben");
  // Präsentation gelöscht: Fotos in R2 weg
  const keys = () => [...c.env.FILES.m.keys()].filter((k) => k.includes("/t/"));
  assert.equal(keys().length, 2);
  await call(c, F.routeFileDelete, "DELETE", "/x", undefined, fid);
  assert.deepEqual(keys(), []);
});

/* ---------- Anzeige und PDF (Browser-Bausteine) ---------- */
test("Anzeige: Foto in der Fläche, QR-Code nur, wenn verlangt (Schüler:innen nie); Beamer ohne QR-Code, sobald ein Foto da ist", async () => {
  const { installDom } = await import("./fake-dom.mjs");
  installDom({ hash: "#/" });
  const V = await import("../../public/tafelview.js");
  const ov = V.slideOverlay();
  assert.equal(ov.el.hidden, true);
  ov.set({ n: 2, photo: { n: 2, url: "/api/tafel/0123456789abcdef/2?v=5&e=1&s=x", box: MARK[0].box, w: 4, h: 3, v: 5 } });
  const img = ov.el.querySelector("img.so-photo");
  assert.ok(img && img.getAttribute("src").endsWith("/api/tafel/0123456789abcdef/2?v=5&e=1&s=x") && img.getAttribute("alt") === "Foto vom Tafelbild auf Folie 2");
  assert.equal(ov.el.querySelector(".so-qr"), null, "ohne qr kein QR-Code");
  assert.deepEqual([img.style.left, img.style.top, img.style.width], ["52%", "26.667%", "44%"], "eingepasst (4:3 in die Fläche: volle Breite)");
  ov.set({ n: 2, photo: { n: 2, url: "/api/tafel/0123456789abcdef/2?v=5&e=2&s=y", box: MARK[0].box, w: 4, h: 3, v: 5 } });
  assert.equal(ov.el.querySelector("img.so-photo"), img, "neu signierter Link desselben Stands: dasselbe Bild (kein Flackern)");
  ov.set({ n: 2, qr: "https://unterricks.janrickmer.de/#/lk/tafel/0123456789abcdef/2" });
  assert.ok(ov.el.querySelector(".so-qr svg.qr") && ov.el.querySelector(".so-qr svg").getAttribute("aria-label") === "QR-Code für die Lehrkraft: Foto vom Tafelbild für Folie 2 hochladen");
  assert.equal(ov.el.querySelector("img.so-photo"), null);
  ov.set({ n: 2, qr: "https://evil.example/x", photo: { url: "https://evil.example/a.jpg", box: MARK[0].box } });
  assert.equal(ov.el.hidden, true, "fremde Adressen: nichts");
  // Schüler:innen (app.js) bekommen nie einen QR-Code; der Beamer zeigt ihn nur ohne Foto
  assert.ok(!/tov\.set\(\{[^}]*qr/.test(src("public/app.js")), "app.js reicht nie qr weiter");
  assert.ok(src("public/beamer.js").includes("qr: t.photo ? null : t.qr || null"));
  assert.ok(src("public/presenter.js").includes("qr: tafelUrl(lessonId, cur)"), "Präsentationsansicht: QR-Code auf jeder Sicherungsfolie");
});

test("PDF: Foto auf seiner Folie eingesetzt (eingepasst, Text der Seite bleibt), ohne Fotos unverändert; Rücksprung nach der Anmeldung nur zur Upload-Seite", async () => {
  const bytes = await tafelDeck();
  const jpg = fakeJpeg(800, 600);
  const out = await TP.pdfWithTafel(bytes, [{ n: 2, box: MARK[0].box, bytes: jpg }, { n: 9, box: MARK[0].box, bytes: jpg }, { n: 3, box: null, bytes: jpg }], { lib: PL });
  assert.equal(out.placed, 1);
  const doc = await PDFDocument.load(out.bytes);
  assert.equal(doc.getPageCount(), 3);
  const xobjs = doc.getPage(1).node.Resources().lookup(PL.PDFName.of("XObject"));
  assert.ok(xobjs && xobjs.keys().length === 1, "ein Bild auf Folie 2");
  const x0 = doc.getPage(0).node.Resources().lookup(PL.PDFName.of("XObject"));
  assert.equal(x0 ? x0.keys().length : 0, 0, "Folie 1 ohne Bild");
  const pages = await pdfLines(out.bytes);
  assert.equal(S.tafelMarkOf(pages[1].lines, pages[1].items).box.x, 52, "Text der Seite unverändert");
  assert.equal((await TP.pdfWithTafel(bytes, [], { lib: PL })).bytes, bytes, "ohne Fotos dieselbe PDF");
  assert.deepEqual(TP.photosToPlace([{ n: 2, box: MARK[0].box, url: "https://x/y" }, { n: 2, box: MARK[0].box, url: "/api/tafel/0123456789abcdef/2?v=1" }]).map((x) => x.n), [2]);
  const t = src("public/teacher.js");
  assert.ok(t.includes('if (!T.token) { rememberReturn(hash); return go("#/lehrkraft"); }') && t.includes('go(takeReturn() || "#/lk")'), "ohne Anmeldung: Anmeldung, danach zurück zur Upload-Seite");
  // Rücksprung nur zur Upload-Seite und (Nachtrag 67) zur Seite „Checkliste und Musterlösungen mit Claude“ eines Feibeitsblatts
  const RE = new RegExp(t.match(/const RETURN_RE = \/(.+)\/;/)[1]);
  for (const ok of ["#/lk/tafel/0123456789abcdef/2", "#/lk/tafel/0123456789abcdef/120", "#/lk/feibeitsblatt/K7QM4X", "#/lk/feibeitsblatt/K7QM4X/aendern"]) assert.ok(RE.test(ok), ok);
  for (const no of ["#/lk", "#/lk/einstellungen", "#/lk/tafel/0123456789abcdef/0", "#/lk/feibeitsblatt/k7qm4x", "#/lk/feibeitsblatt/K7Q-M4X", "#/lk/feibeitsblatt/K7QM4X/x",
    "x#/lk/feibeitsblatt/K7QM4X", "#/lk/feibeitsblatt/K7QM4X\n", "#/lk/feibeitsblatt/K7QM4X/aendern/x", "#/lk/feibeitsblatt/K7QM4X/aenderN"]) assert.ok(!RE.test(no), no);
  // Upload-Seite: zwei große Knöpfe (Kamera mit capture, Auswahl ohne), Hinweis zum Datenschutz
  const b = src("public/tafelbild.js");
  assert.ok(b.includes('accept: "image/*", capture: "environment"') && b.includes('const pickIn = h("input", { type: "file", accept: "image/*", hidden: true'));
  assert.ok(b.includes("TAFEL_TEXT.privacy") && !/fetch\(|callTask|\/ai\//.test(b), "nichts an eine KI");
});
