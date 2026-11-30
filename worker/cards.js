// cards.js – Bildkarten der Grundschule (Wunsch der Lehrkraft vom 12.11.2026): eine PDF, eine Seite = eine Karte, zu jeder Karte ein gekürzter
// Erzähltext für die Elternansicht. Die Lehrkraft lädt die PDF hoch (Freigabe für Eltern zunächst aus – Verlagskarten dürfen meist nicht online
// weitergegeben werden) oder Claude gestaltet die Karten über den Connector (HTML → PDF wie add_material_pdf, saveCardSet). Gespeichert als
// Datei der Lehrkraft (area teacher) mit files.cards = {v:1, texts, share, rev}; Schüler:innen sehen sie nie. Die Kartenbilder rendert der
// Browser der Lehrkraft (PDF.js, presenter.js opt.cards) in slides – card_img_at merkt sich, aus welchem Stand der PDF sie stammen.
// Druckliste (Nachtrag 31 vom 16.11.2026): neue Bildkarten – hochgeladen oder von Claude gestaltet – stehen mit CARD_PRINT (1x, einseitig, farbig) in
// print_copies/print_duplex/print_color auf der Druckliste „Von der Lehrkraft auszudrucken“; ältere (vorher angelegte) bleiben ohne (nicht auf der Liste).
import { HttpError, bad, json, readJson, randomId, cleanLine, cleanText, isId, isObj, requireSecret, signLink, checkLink } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { getLesson, fileOut, cardData, cardVersion, MAX_CARD_TEXT } from "./lessons.js";
import { getFile, fileKey, slideKey, uploadLength, checkStorage, mimeFor, MAX_FILE, MAX_CARDS, saveDesign, designHtml } from "./files.js";
import { htmlText } from "./render.js";
import { GS_SUBJECT, CARD_PRINT, cleanCopies } from "../public/shared.js";

const STALE = "Die Bildkarten wurden inzwischen neu gestaltet – die Bilder werden neu erstellt.";
const CONFLICT = "Die Erzähltexte wurden inzwischen geändert (z. B. von Claude) – bitte neu laden.";

/* Erzähltexte prüfen: Liste von höchstens 40 Texten (je ≤ 1200 Zeichen); leere Texte bleiben an ihrer Stelle (Karte ohne Text) */
export function cleanCardTexts(raw, { min = 0 } = {}) {
  if (!Array.isArray(raw)) throw bad("Die Erzähltexte müssen eine Liste sein (ein Text je Karte).");
  if (raw.length > MAX_CARDS) throw bad("Höchstens " + MAX_CARDS + " Bildkarten (und Erzähltexte) je PDF.");
  const t = raw.map((x) => cleanText(typeof x === "string" ? x : x == null ? "" : String(x), MAX_CARD_TEXT).trim());
  let end = t.length; while (end > 0 && !t[end - 1]) end--;   // leere Texte am Ende fallen weg
  const out = t.slice(0, end);
  if (out.length < min) throw bad("Bitte zu jeder Karte einen Erzähltext angeben.");
  return out;
}
const pdfName = (raw) => (cleanLine(raw, 190).replace(/\.pdf$/i, "").trim() || "Bildkarten") + ".pdf";

async function gsLessonFor(db, lessonId) {
  const l = await getLesson(db, lessonId);
  if (l.subject !== GS_SUBJECT) throw bad("Bildkarten gibt es nur in Sitzungen der Grundschule.");
  if (l.cancelled) throw bad("Für einen Ausfall-Eintrag gibt es kein Material.");
  return l;
}
// eine Datei mit Bildkarten (ohne Claudes Gestaltung – html bis 1,5 MB wird hier nie gebraucht)
async function cardFile(db, fileId) {
  if (!isId(fileId)) throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  const f = await db.prepare("SELECT id, lesson_id, area, kind, name, mime, size, status, source, pages, cards, card_pages, card_img_at, pdf_at, html_at, created_at, updated_at, " +
    "(html IS NOT NULL) AS designed FROM files WHERE id=?1").bind(fileId).first();
  if (!f) throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  if (f.cards == null) throw bad("Diese Datei sind keine Bildkarten.");
  return f;
}

/* Signatur für alle Bilder eines Kartensatzes (eine HMAC je Satz): Bild n = base + n + q */
export async function cardSetUrl(secret, fileId, ttl, now = Date.now()) {
  const { e, s } = await signLink(secret, ["cards", fileId], ttl, now);
  return { base: "/api/card/" + fileId + "/", q: "?e=" + e + "&s=" + encodeURIComponent(s) };
}

/* Druckangaben beim Hochladen (Nachtrag 55, Laden einer gesicherten Sitzung): print=0 = nicht auf der Druckliste, sonst copies/duplex/color wie in der Datei;
   ohne Angaben CARD_PRINT (1x, einseitig, farbig – wie bisher) */
function uploadPrint(sp) {
  if (sp.get("print") === "0") return [null, null, null];
  const flag = (k, d) => (sp.get(k) === "1" ? 1 : sp.get(k) === "0" ? 0 : d ? 1 : 0);
  return [cleanCopies(sp.get("copies")) || CARD_PRINT.copies, flag("duplex", CARD_PRINT.duplex), flag("color", CARD_PRINT.color)];
}
const isJson = (req) => String(req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() === "application/json";

/* Lehrkraft: Bildkarten als PDF hochladen (eine Seite = eine Karte); share = Eltern dürfen sie sehen (Standard: nein).
   Laden einer gesicherten Sitzung (Nachtrag 55): source=uebernommen und die Druckangaben aus der Datei (uploadPrint); gestaltete Bildkarten, deren PDF beim
   Sichern noch nicht gedruckt war, kommen als JSON {title, html, texts, share, print|null} – Unterricks druckt sie wie jede Gestaltung (cardsDesignCreate) */
export async function routeCardsUpload(c, lessonId) {
  await requireTeacher(c);
  await gsLessonFor(c.db, lessonId);
  if (isJson(c.request)) return cardsDesignCreate(c, lessonId);
  const u = new URL(c.request.url), name = pdfName(u.searchParams.get("name"));
  if (mimeFor(name, c.request.headers.get("content-type")) !== "application/pdf") throw bad("Bitte die Bildkarten als PDF-Datei hochladen (eine Seite = eine Karte).");
  const len = uploadLength(c, MAX_FILE);
  await checkStorage(c, len);
  const id = randomId(8), key = fileKey(lessonId, id);
  await c.env.FILES.put(key, c.request.body, { httpMetadata: { contentType: "application/pdf" } });
  const head = await c.env.FILES.get(key, { range: { offset: 0, length: 5 } });
  if (!head || (await head.text()) !== "%PDF-") { await c.env.FILES.delete(key); throw bad("Diese Datei ist keine PDF-Datei. Bitte die Bildkarten als PDF-Datei hochladen."); }
  const share = u.searchParams.get("share") === "1", source = u.searchParams.get("source") === "uebernommen" ? "uebernommen" : "upload", [pc, pd, pco] = uploadPrint(u.searchParams);
  await c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, cards, print_copies, print_duplex, print_color, created_at, updated_at) " +
    "VALUES(?1, ?2, 'teacher', 'file', ?3, 'application/pdf', ?4, 'processing', ?10, ?5, ?7, ?8, ?9, ?6, ?6)")
    .bind(id, lessonId, name, len, JSON.stringify({ v: 1, texts: [], share, rev: 0 }), c.now, pc, pd, pco, source).run();
  // während des Hochladens gelöscht (anderer Tab)? Dann die PDF nicht verwaist liegen lassen
  if (!(await c.db.prepare("SELECT 1 AS x FROM lessons WHERE id=?1").bind(lessonId).first())) {
    await c.env.FILES.delete(key); await c.db.prepare("DELETE FROM files WHERE id=?1").bind(id).run();
    throw new HttpError(404, "not_found", "Diese Sitzung gibt es nicht (mehr).");
  }
  return json({ ok: true, file: fileOut(await getFile(c.db, id)) });
}

/* Lehrkraft: alle Kartenbilder sind hochgeladen ({pages, version}) – version muss der Stand der PDF sein, aus dem sie stammen */
export async function routeCardsReady(c, fileId) {
  await requireTeacher(c);
  const f = await cardFile(c.db, fileId);
  const body = await readJson(c.request, 2000);
  const pages = Number(body.pages), version = Number(body.version);
  if (!Number.isInteger(pages) || pages < 1) throw bad("Ungültige Zahl der Bildkarten.");
  if (pages > MAX_CARDS) throw bad("Die PDF hat mehr als " + MAX_CARDS + " Seiten – höchstens " + MAX_CARDS + " Bildkarten je PDF.");
  if (version !== cardVersion(f)) throw new HttpError(409, "stale", STALE);
  const have = await c.db.prepare("SELECT n FROM slides WHERE file_id=?1").bind(f.id).all();
  const ns = (have.results || []).map((x) => x.n), got = ns.filter((n) => n >= 1 && n <= pages).length;
  if (got !== pages) throw bad("Es fehlen noch Kartenbilder (" + got + " von " + pages + "). Bitte erneut versuchen.");
  const extra = ns.filter((n) => n > pages);   // weniger Karten als vorher: überzählige Bilder löschen
  if (extra.length) await c.env.FILES.delete(extra.map((n) => slideKey(f.lesson_id, f.id, n)));
  const [, done] = await c.db.batch([
    c.db.prepare("DELETE FROM slides WHERE file_id=?1 AND n > ?2").bind(f.id, pages),
    // gestaltet: die Seitenzahl kennt sonst der Druck – bei einer aus einer Datei geladenen, schon gedruckten Gestaltung (Nachtrag 55) fehlt sie noch
    c.db.prepare("UPDATE files SET card_pages=?2, card_img_at=?3, pages=CASE WHEN html IS NULL OR pages IS NULL THEN ?2 ELSE pages END, status=CASE WHEN html IS NULL THEN 'ready' ELSE status END, updated_at=?4 " +
      "WHERE id=?1 AND COALESCE(pdf_at, created_at)=?3 RETURNING id").bind(f.id, pages, version, c.now),
  ]);
  if (!(done.results || []).length) throw new HttpError(409, "stale", STALE);
  return json({ ok: true, file: fileOut(await getFile(c.db, f.id)) });
}

/* Lehrkraft: Bilder (signiert, 12 h), Größe, Erzähltexte und Freigabe eines Kartensatzes */
export async function routeCardsGet(c, fileId) {
  await requireTeacher(c);
  const f = await cardFile(c.db, fileId);
  const d = cardData(f), v = cardVersion(f);
  const s1 = (f.card_pages || 0) > 0 ? await c.db.prepare("SELECT w, h FROM slides WHERE file_id=?1 AND n=1").bind(f.id).first() : null;
  return json({ ok: true, img: await cardSetUrl(requireSecret(c.env), f.id, 12 * 3600e3, c.now), w: (s1 && s1.w) || null, h: (s1 && s1.h) || null,
    pages: f.card_pages || 0, texts: d.texts, share: d.share, rev: d.rev, current: f.card_img_at != null && f.card_img_at === v && (f.card_pages || 0) > 0, version: v,
    status: f.status, name: f.name, pdfPages: f.pages ?? null });
}

/* Lehrkraft: Erzähltexte und/oder Freigabe ändern ({texts?, share?, rev}) – rev schützt vor dem Überschreiben einer neueren Fassung (z. B. von Claude).
   Laden einer gesicherten Sitzung (Nachtrag 55): {html, rendered: true} hängt Claudes Gestaltung an Bildkarten, deren gedruckte PDF eben aus der Datei hochgeladen
   wurde (source „uebernommen“, noch ohne Gestaltung) – so lassen sie sich später mit add_picture_cards (file_id) ändern, ohne dass Unterricks sie neu druckt */
export async function routeCardsPut(c, fileId) {
  await requireTeacher(c);
  const f = await cardFile(c.db, fileId);
  const body = await readJson(c.request, 3_200_000);   // 40 × 1200 Zeichen, auch mehrbytige – und eine Gestaltung bis 1,5 MB
  const cur = cardData(f);
  if (!Number.isInteger(body.rev)) throw bad("Der Stand der Erzähltexte (rev) fehlt.");
  const next = { v: 1, texts: body.texts !== undefined ? cleanCardTexts(body.texts) : cur.texts, share: body.share !== undefined ? body.share === true : cur.share, rev: cur.rev + 1 };
  const conflict = () => new HttpError(409, "cards_conflict", CONFLICT, { cards: { texts: cur.texts, share: cur.share, rev: cur.rev } });
  if (body.rev !== cur.rev) throw conflict();
  const sets = ["cards=?2", "updated_at=?3"], args = [f.id, JSON.stringify(next), c.now, f.cards];
  if (body.html !== undefined) {
    if (f.designed || f.source !== "uebernommen" || f.kind !== "file") throw bad("Eine Gestaltung lässt sich nur an Bildkarten hängen, die eben aus einer Sitzungsdatei geladen wurden.");
    const hh = designHtml(body.html), at = Math.max(c.now, (f.pdf_at || 0) + 1, (f.html_at || 0) + 1, (f.created_at || 0) + 1), done = body.rendered === true;
    args.push(hh, htmlText(hh), at);
    sets.push("html=?5", "text=?6", "html_at=?7", "render_error=NULL");
    // die hochgeladene PDF ist schon ihr Druck: gilt als gedruckt (die Kartenbilder entstehen danach aus genau dieser PDF)
    if (done) sets.push("pdf_at=?7", "status='ready'");
  }
  const r = await c.db.prepare("UPDATE files SET " + sets.join(", ") + " WHERE id=?1 AND cards=?4" + (body.html !== undefined ? " AND html IS NULL" : "") + " RETURNING id").bind(...args).run();
  if (!(r.results || []).length) throw conflict();
  return json({ ok: true, cards: { texts: next.texts, share: next.share, rev: next.rev } });
}

/* Laden einer gesicherten Sitzung (Nachtrag 55): gestaltete Bildkarten ohne gedruckte PDF in der Datei – wie add_picture_cards, aber mit den Erzähltexten (auch
   leeren), der Freigabe und den Druckangaben aus der Datei (print null = nicht auf der Druckliste); source „uebernommen“. Gedruckt wird wie jede Gestaltung. */
async function cardsDesignCreate(c, lessonId) {
  const body = await readJson(c.request, 3_200_000);
  const texts = cleanCardTexts(body.texts === undefined ? [] : body.texts), print = isObj(body.print) ? body.print : null;
  const f = await saveDesign(c, lessonId, { area: "teacher", title: cleanLine(body.title, 190) || "Bildkarten", html: body.html, source: "uebernommen",
    cards: { v: 1, texts, share: body.share === true, rev: 0 }, ...(print ? { print, cardPrint: true } : {}) });
  return json({ ok: true, file: fileOut(f) });
}

/* Claude: Erzähltexte setzen (ohne Rücksicht auf rev – der Connector liest vorher get_lesson); rev zählt weiter, damit offene Seiten neu laden */
export async function setCardTexts(c, fileId, texts) {
  const t = cleanCardTexts(texts, { min: 1 });
  for (let i = 0; i < 3; i++) {
    const f = await cardFile(c.db, fileId), cur = cardData(f);
    const next = { ...cur, texts: t, rev: cur.rev + 1 };
    const r = await c.db.prepare("UPDATE files SET cards=?2, updated_at=?3 WHERE id=?1 AND cards=?4 RETURNING id").bind(f.id, JSON.stringify(next), c.now, f.cards).run();
    if ((r.results || []).length) return { file: f, cards: next };
  }
  throw new HttpError(409, "cards_conflict", CONFLICT);
}

/* Lehrkraft: Kartensätze, deren Bilder fehlen oder nicht mehr zur PDF passen (die Startseiten und die Sitzungsseite erstellen sie nach).
   Hochgeladene zählen auch vor dem ersten Erstellen (status processing), gestaltete erst, wenn ihre PDF gedruckt ist. */
export async function routeCardsPending(c) {
  await requireTeacher(c);
  const r = await c.db.prepare("SELECT id, lesson_id, name, COALESCE(pdf_at, created_at) AS version FROM files WHERE cards IS NOT NULL AND kind='file' AND area<>'archive' " +
    "AND (status='ready' OR html IS NULL) AND (card_img_at IS NULL OR card_img_at <> COALESCE(pdf_at, created_at)) ORDER BY updated_at LIMIT 20").all();
  return json({ ok: true, files: (r.results || []).map((f) => ({ id: f.id, lessonId: f.lesson_id, name: f.name, version: f.version })) });
}

/* Ein Kartenbild (signierter Link eines Satzes; auch für die Elternansicht) */
export async function routeCardImage(c, fileId, nRaw) {
  const u = new URL(c.request.url), n = Number(nRaw);
  if (!Number.isInteger(n) || n < 1 || !(await checkLink(requireSecret(c.env), ["cards", fileId], u.searchParams.get("e"), u.searchParams.get("s"), c.now)))
    throw new HttpError(403, "link_expired", "Diese Bildkarte ist nicht (mehr) freigegeben.");
  const f = await c.db.prepare("SELECT id, lesson_id, card_pages FROM files WHERE id=?1 AND cards IS NOT NULL").bind(fileId).first();
  if (!f || n > (f.card_pages || 0)) throw new HttpError(404, "not_found", "Bildkarte nicht gefunden.");
  const obj = await c.env.FILES.get(slideKey(f.lesson_id, f.id, n));
  if (!obj) throw new HttpError(404, "not_found", "Bildkarte nicht gefunden.");
  return new Response(obj.body, { headers: { "Content-Type": (obj.httpMetadata && obj.httpMetadata.contentType) || "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}

/* Claude (Connector): Bildkarten gestalten bzw. ihre Gestaltung ersetzen (fileId) – Bereich „nur Lehrkraft“, mit Erzähltexten; share Standard: ja
   (selbst gestaltete Karten). Gedruckt wird wie bei add_material_pdf (renderDesign im Aufrufer). Neue Bildkarten kommen mit CARD_PRINT auf die Druckliste;
   beim Ersetzen bleibt die Druckeinstellung der Lehrkraft (auch „nicht auf der Liste“). */
export async function saveCardSet(c, lessonId, { title, html, texts, fileId = null, share }) {
  await gsLessonFor(c.db, lessonId);
  const t = cleanCardTexts(texts, { min: 1 });
  let cards;
  if (fileId) {
    const f = await getFile(c.db, fileId);
    if (f.lesson_id !== lessonId || f.cards == null) throw bad("file_id gehört zu keinen Bildkarten dieser Sitzung (siehe get_lesson).");
    // hochgeladene Bildkarten (ohne Gestaltung): klare Auskunft statt „gehört zu keinem gestalteten Material“ (Abschlussprüfung F23)
    if (f.html == null) throw bad("Diese Bildkarten hat die Lehrkraft hochgeladen – ihre Gestaltung lässt sich nicht ersetzen. Eigene Karten legst du mit add_picture_cards ohne file_id neu an; " +
      "die Erzähltexte der hochgeladenen Karten änderst du mit set_picture_card_texts.");
    const cur = cardData(f);
    cards = { v: 1, texts: t, share: typeof share === "boolean" ? share : cur.share, rev: cur.rev + 1 };
  } else cards = { v: 1, texts: t, share: share !== false, rev: 0 };
  return saveDesign(c, lessonId, { area: "teacher", title: title || "Bildkarten", html, source: "claude", fileId, cards, ...(fileId ? {} : { print: CARD_PRINT, cardPrint: true }) });
}
