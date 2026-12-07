// sessionio.js – Unterrickssitzung als Datei zusammenstellen und in eine Sitzung übernehmen, ohne dass deren Seite offen sein muss:
// für die Sitzungsseite („Sitzung als Datei“), die Einheit als Datei und die große Sicherung (backup.js). Format: sessionfile.js.
// Grundschule (Nachtrag 55, Wunsch der Lehrkraft vom 29.11.2026): Sitzungen der Grundschule lassen sich wieder laden – mit Verlaufsplan (die PDF-Verweise
// [[pdf:…]] zeigen danach auf die neu hochgeladenen Dateien), Inhalt und Hinweis für die Eltern, PDFs je Bereich samt „Auch ausdrucken“, Bildkarten mit
// Erzähltexten, Freigabe und Druckangaben, Druckliste; der Zwischenstopp nicht. Dafür trägt jede Datei in sitzung.json ihre bisherige Kennung (ref), und „gs“
// nennt die Namen verwiesener PDFs und die Druckangaben für Bildkarten anderer Sitzungen. Eine Sitzung der Grundschule lässt sich nur in die Grundschule
// laden, eine des Gymnasiums nur ans Gymnasium (schoolMismatchText).
import { lazy } from "./update.js";
import { apiUrl, upload } from "./ui.js";
import { T, tapi } from "./teacher.js";
import { formatCode, GS_SUBJECT, summaryOutdated, hasTermCards, planRefs, PLAN_REF_RE, replacePlanRefs, planRefName, cardPrintsOf, CARD_PRINT, cleanCopies, hasStop, removeStops } from "./shared.js";
import { teacherPlanFits } from "./teacherplan.js";
import { CONTENTS_SOURCE } from "./phasetexts.js";
import { hasKnowledge, knowledgeOutdated } from "./knowledge.js";
import { SESSION_FILE, SESSION_LIMITS, sessionFileName, sheetToDraft, cleanSessionFile, adaptDates, adaptBringGroup } from "./sessionfile.js";
import { schoolMismatch, schoolMismatchText } from "./unitfile.js";
import { makeZip, readZip } from "./zip.js";

const te = new TextEncoder();
// Foto vom Tafelbild in der Sitzungsdatei (Nachtrag 64): „Foto vom Tafelbild – Folie 5 – Gewaltenteilung.jpg“
export const tafelPhotoName = (presName, n) => "Foto vom Tafelbild – Folie " + n + " – " + String(presName || "Präsentation").replace(/\.pdf$/i, "").slice(0, 80) + ".jpg";
export const safeName = (n) => String(n || "Datei").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Datei";

/* bei Netzfehlern und Fehlern des Servers (5xx, 429) bis zu tries-mal mit Pause wiederholen – nicht bei Ablehnungen (4xx) */
export async function retry(fn, tries = 3) {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      const st = e && typeof e.status === "number" ? e.status : 0;
      if (i >= tries || (st >= 400 && st < 500 && st !== 429)) throw e;
      await new Promise((r) => setTimeout(r, 800 * i * i));
    }
  }
}
/* Bytes einer Datei (kind "file") über einen kurz gültigen, signierten Link */
export async function fetchFileBytes(f) {
  return retry(async () => {
    const r = await tapi("POST", "/api/teacher/files/" + f.id + "/link", { body: {} });
    const res = await fetch(apiUrl(r.url), { credentials: "omit", cache: "no-store" });
    if (!res.ok) { const e = new Error("„" + f.name + "“ ließ sich nicht laden (Fehler " + res.status + ")."); e.status = res.status >= 500 ? res.status : 0; throw e; }
    return new Uint8Array(await res.arrayBuffer());
  });
}

// Fachbegriff für die Datei: Begriff, Definition und – falls gesetzt – die Stelle im Unterricht (Nachtrag 65)
const termOut = (x) => ({ term: x.term, definition: x.definition, ...(Number.isInteger(x.phase) ? { phase: x.phase, point: Number.isInteger(x.point) ? x.point : 0 } : {}) });
/* detail = Antwort von GET /api/teacher/lessons/:id; homework/portal: Stand der offenen Seite (sonst der gespeicherte).
   full: für die Sicherung – auch das Archiv einer Vertretung (ursprüngliche Planung, Dateien unter „archiv/“), der Vertretungsplan selbst
   und noch nicht fertig verarbeitete Präsentationen; eine Datei, die sich nicht laden lässt, fehlt dann (missing) statt abzubrechen.
   cancelled() bricht vor jeder Datei ab. → {name, bytes (ZIP), files, notes, missing} */
/* Bildkarten (Grundschule): Erzähltexte und Freigabe für Eltern kommen mit in die Sitzungsdatei */
const cardsOf = (f) => (f.cards ? { cards: { texts: Array.isArray(f.cards.texts) ? f.cards.texts : [], share: !!f.cards.share } } : {});
export async function buildSessionZip(detail, { fb = T.fb, onStep = () => {}, homework, portal, full = false, cancelled = () => false, fileName } = {}) {
  const L = detail.lesson, unit = detail.unit || null;
  // Grundschule (Nachtrag 55): die bisherige Kennung jeder Datei – beim Laden zeigen die PDF-Verweise des Verlaufsplans damit auf die neuen Dateien
  const refOf = (f) => (L.subject === GS_SUBJECT && f.id ? { ref: f.id } : {});
  const rows = unit ? unit.rows || [] : [], idx = rows.findIndex((r) => r.uid === L.unitRow);
  const entries = [], files = [], drafts = [], notes = [], missing = [], archived = [];
  let k = 0, a = 0;
  const grab = async (f) => {
    if (cancelled()) { const e = new Error("Abgebrochen."); e.cancelled = true; throw e; }
    onStep("Lade „" + f.name + "“ …");
    try { return await fetchFileBytes(f); }
    catch (e) { if (!full) throw e; missing.push("„" + f.name + "“: " + e.message); return null; }
  };
  const grabHtml = async (f) => {
    if (cancelled()) { const e = new Error("Abgebrochen."); e.cancelled = true; throw e; }
    try { return (await retry(() => tapi("GET", "/api/teacher/files/" + f.id + "/html"))).html; }
    catch (e) { if (!full) throw e; missing.push("„" + f.name + "“ (Gestaltung): " + e.message); return null; }
  };
  let g = 0;
  // Musterlösung einer Selbstlern-Phase (Nachtrag 63): Die Datei kennt die Selbstlern-Phase nicht (geladen wird eine normale Sitzung) – die Musterlösung reist deshalb
  // gekennzeichnet (musterloesung: true) als Material nur für die Lehrkraft mit, nie als Material, das Schüler:innen in der Zielsitzung sofort sähen
  const solArea = (f) => (f.solution && f.area === "student" ? { area: "teacher", musterloesung: true } : {});
  for (const f of detail.files || []) {
    if (f.solution && f.area === "student") notes.push("„" + f.name + "“ ist die Musterlösung der Selbstlern-Phase – in der Datei liegt sie bei „Material nur für die Lehrkraft“ (beim Laden sähen die Schüler:innen sie sonst sofort).");
    if (f.source === "notfall") continue;   // Notfall-Feibeitsblätter entstehen neu
    if (f.source === CONTENTS_SOURCE) continue;   // „Inhalte dieser Sitzung“ (Nachtrag 65): entsteht in der Zielsitzung aus den Phasentexten neu
    if (f.notesOf) continue;   // Anmerkungs-PDF (Nachtrag 20): entsteht beim Laden aus den Notizen der Präsentation neu
    // von Claude gestaltet: die HTML-Gestaltung als eigene Datei (lässt sich auch im Browser öffnen), die PDF nur, wenn sie zur Gestaltung passt
    if (f.design && f.area !== "archive" && f.area !== "presentation") {
      const html = await grabHtml(f);
      if (html == null) continue;
      const design = "gestaltung/" + (++g) + " - " + safeName(f.name.replace(/\.pdf$/i, "")) + ".html";
      entries.push({ name: design, data: te.encode(html) });
      const base = { area: f.area, kind: "file", name: f.name, mime: "application/pdf", design, ...(f.print ? { print: f.print } : {}), ...cardsOf(f), ...refOf(f), ...solArea(f) };
      if (f.status === "ready" && !f.design.outdated) {
        const data = await grab(f);
        if (data) { const path = "dateien/" + (++k) + " - " + safeName(f.name); entries.push({ name: path, data }); files.push({ ...base, path, rendered: true }); continue; }
      }
      files.push(base);
      continue;
    }
    const base = { area: f.area, kind: f.kind, name: f.name, mime: f.mime, ...(f.print ? { print: f.print } : {}), ...cardsOf(f), ...(f.area === "archive" ? {} : refOf(f)), ...solArea(f) };
    if (f.area === "archive") {   // ursprüngliches Material einer vertretenen Sitzung – nur in der Sicherung
      if (!full) continue;
      if (f.kind === "text") archived.push({ kind: "text", name: f.name, text: f.text || "" });
      else if (f.kind === "link") archived.push({ kind: "link", name: f.name, url: f.url });
      else { const data = await grab(f); if (!data) continue; const path = "archiv/" + (++a) + " - " + safeName(f.name); entries.push({ name: path, data }); archived.push({ kind: "file", name: f.name, mime: f.mime, path }); }
      continue;
    }
    if (f.status !== "ready" && !(full && f.area === "presentation" && f.kind === "file")) {
      if (full) missing.push("„" + f.name + "“: noch nicht fertig hochgeladen");
      continue;
    }
    if (f.kind === "text") files.push({ ...base, text: f.text || "" });
    else if (f.kind === "link") files.push({ ...base, url: f.url });
    else {
      const data = await grab(f);
      if (!data) continue;
      const path = "dateien/" + (++k) + " - " + safeName(f.name);
      // Notizen der Lehrkraft zu den Folien (nur Lehrkraft-Datei): auch in Unterricks geänderte – sie gelten beim Laden vor denen in der PDF
      let slideNotes;
      if (f.area === "presentation" && (f.notes > 0 || f.notesRev > 0)) {
        try { slideNotes = (await retry(() => tapi("GET", "/api/teacher/files/" + f.id + "/notes"))).notes; }
        catch (e) { if (!full) throw e; missing.push("„" + f.name + "“ (Notizen): " + e.message); }
      }
      // Phasen der Folien (Nachtrag 34): nur die Zuordnung der Lehrkraft – die aus der PDF liest Unterricks beim Laden wieder aus der Datei selbst
      const hand = f.area === "presentation" && f.phases && Array.isArray(f.phases.hand) ? f.phases.hand : null;
      // Videofolien (Nachtrag 38): ebenso nur die der Lehrkraft ([] = bewusst keine)
      const vhand = f.area === "presentation" && f.videos && Array.isArray(f.videos.hand) ? f.videos.hand : null;
      // Umfragefolien (Nachtrag 46): ebenso nur die der Lehrkraft ([] = bewusst keine); gezählte Antworten und Ergebnisse gehören nie in die Datei
      const phand = f.area === "presentation" && f.polls && Array.isArray(f.polls.hand) ? f.polls.hand : null;
      // Wortwolken- und Textbündelfolien (Nachtrag 54): ebenso nur die der Lehrkraft ([] = bewusst keine); Einträge und Ergebnisse gehören nie in die Datei
      const chand = f.area === "presentation" && f.collects && Array.isArray(f.collects.hand) ? f.collects.hand.map((x) => ({ n: x.n, kind: x.kind, q: x.q, max: x.max })) : null;
      // Wippe- und Plenums-Folien (Nachtrag 70): ebenso nur die der Lehrkraft ([] = bewusst keine); Argumente, Bewertungen und Ergebnisse gehören nie in die Datei
      const whand = f.area === "presentation" && f.wippes && Array.isArray(f.wippes.hand)
        ? f.wippes.hand.map((x) => (x.kind === "wippe" ? { n: x.n, kind: x.kind, q: x.q, task: x.task || "" } : { n: x.n, kind: x.kind, q: x.q })) : null;
      entries.push({ name: path, data }); files.push({ ...base, path, ...(Array.isArray(slideNotes) ? { slideNotes } : {}), ...(hand ? { slidePhases: hand } : {}), ...(vhand ? { slideVideos: vhand } : {}), ...(phand ? { slidePolls: phand } : {}),
        ...(chand ? { slideCollects: chand } : {}), ...(whand ? { slideWippes: whand } : {}) });
      // Fotos vom Tafelbild (Nachtrag 64): reisen als Material nur für die Lehrkraft mit (JPEG) – nie wieder in die Folien eingesetzt: Beim Laden in eine andere Sitzung
      // erschiene sonst das Tafelbild einer früheren Lerngruppe live auf der Gerüst-Folie (die Sicherungsfolien selbst liest Unterricks wieder aus der PDF)
      if (f.area === "presentation" && f.tafel && Array.isArray(f.tafel.photos) && f.tafel.photos.length) {
        try {
          const r = await retry(() => tapi("GET", "/api/teacher/files/" + f.id + "/tafel"));
          for (const ph of r.photos || []) {
            if (cancelled()) { const e = new Error("Abgebrochen."); e.cancelled = true; throw e; }
            onStep("Lade das Foto vom Tafelbild zu Folie " + ph.n + " …");
            const bytes = await retry(async () => { const res = await fetch(apiUrl(ph.url), { credentials: "omit", cache: "no-store" }); if (!res.ok) { const e = new Error("Fehler " + res.status); e.status = res.status; throw e; } return new Uint8Array(await res.arrayBuffer()); });
            const name = tafelPhotoName(f.name, ph.n), p2 = "dateien/" + (++k) + " - " + safeName(name);
            entries.push({ name: p2, data: bytes }); files.push({ area: "teacher", kind: "file", name, mime: "image/jpeg", path: p2 });
          }
          if ((r.photos || []).length) notes.push("Die Fotos vom Tafelbild zu „" + f.name + "“ liegen in der Datei bei „Material nur für die Lehrkraft“ – beim Laden erscheinen sie nicht auf den Folien (sonst sähe eine andere Lerngruppe das Tafelbild dieser Stunde).");
        } catch (e) { if (e && e.cancelled) throw e; if (!full) throw e; missing.push("„" + f.name + "“ (Fotos vom Tafelbild): " + e.message); }
      }
    }
  }
  for (const d of detail.drafts || []) if (d.status === "draft" && d.data) drafts.push(d.data);
  const sheets = [];
  for (const s of detail.sheets || []) {
    if (s.kind === "escape") { notes.push("Escape-Room mit dem Feibeitsblatt „" + s.title + "“ (" + formatCode(s.code) + "): nicht in der Datei – ein Escape-Room lässt sich nicht übernehmen."); continue; }
    sheets.push({ code: s.code, title: s.title });
    if (!fb || !fb.connected) { notes.push("Feibeitsblatt „" + s.title + "“ (" + formatCode(s.code) + "): nur der Code – ohne Verbindung zum Feibeitsblatt ließ sich der Inhalt nicht mitnehmen."); continue; }
    try {
      onStep("Lade das Feibeitsblatt „" + s.title + "“ …");
      // Nachtrag 66: die bestätigte Checkliste und der bestätigte Lösungsteil kommen mit in den Entwurf (ein älteres Feibeitsblatt ohne sie: still ohne)
      const [sh, ck, so] = await Promise.all([fb.getSheet(s.code), fb.checklistGet ? fb.checklistGet(s.code).catch(() => null) : null, fb.solutionGet ? fb.solutionGet(s.code).catch(() => null) : null]);
      const c = sheetToDraft(sh.sheet, { checklist: ck && ck.checklist && ck.checklist.final, solution: so && so.solution && so.solution.final });
      if (c.draft) drafts.push(c.draft); notes.push(...c.notes.map((x) => "„" + s.title + "“: " + x));
    }
    catch (e) { notes.push("Feibeitsblatt „" + s.title + "“ (" + formatCode(s.code) + "): Inhalt nicht geladen – " + e.message); }
  }
  const data = { kind: SESSION_FILE.kind, v: SESSION_FILE.v, exportedAt: Date.now(),
    source: { subject: L.subject, klass: L.klass, unitTitle: unit ? unit.title || "" : "", sessionNo: idx >= 0 ? idx + 1 : null, date: L.date, nextDate: L.nextDate || null,
      startTime: L.startTime || null, durationMin: L.durationMin || null, title: L.title },
    lesson: { title: L.title, topic: L.topic, ideas: L.ideas || "", homework: homework !== undefined ? homework : L.homework || "", portal: portal !== undefined ? portal : L.portal || "",
      // Zusammenfassung der Sitzung für die Lehrkraft (Nachtrag 21) – nur, wenn es eine gibt (sonst bleibt die Datei, wie sie war); die Kopfzeile nicht.
      // Passt sie schon jetzt nicht mehr zur Planung, steht das in der Datei (teacherSummaryOutdated) – der Hinweis „danach geändert“ bleibt so erhalten
      ...(String(L.teacherSummary || "").trim() ? { teacherSummary: L.teacherSummary,
        ...(summaryOutdated(L.teacherSummary, L.teacherSummaryPlan, portal !== undefined ? portal : L.portal || "") ? { teacherSummaryOutdated: true } : {}) } : {}),
      // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3; Gymnasium) – nur, wenn es eines gibt (sonst bleibt die Datei, wie sie war); passt es schon jetzt nicht mehr
      // zur Planung, steht das in der Datei (wie bei der Zusammenfassung)
      ...(String(L.teacherKnowledge || "").trim() ? { teacherKnowledge: L.teacherKnowledge,
        ...(knowledgeOutdated(L.teacherKnowledge, L.teacherKnowledgePlan, portal !== undefined ? portal : L.portal || "") ? { teacherKnowledgeOutdated: true } : {}) } : {}),
      // Gegenstände zum Mitbringen (Nachtrag 28) – nur, wenn es welche gibt (sonst bleibt die Datei, wie sie war)
      ...(Array.isArray(L.bring) && L.bring.length ? { bring: L.bring.map((x) => ({ item: x.item, note: x.note || "" })) } : {}),
      // Absatz für die Weitergabe (Nachtrag 39) – nur, wenn es einen gibt
      ...(L.shareText && (L.shareText.passiert || L.shareText.kompetenz || L.shareText.ziel) ? { shareText: { passiert: L.shareText.passiert || "", kompetenz: L.shareText.kompetenz || "", ziel: L.shareText.ziel || "" } } : {}),
      // Kurzplan für die Lehrkraft (Nachtrag 42) – nur, wenn es einen gibt; passt er schon jetzt nicht mehr zur Planung, steht das in der Datei (wie bei der Zusammenfassung)
      ...(L.teacherPlan && Array.isArray(L.teacherPlan.phases) && L.teacherPlan.phases.length ? { teacherPlan: L.teacherPlan.phases.map((p) => ({ n: p.n, steps: [...p.steps] })),
        ...(teacherPlanFits(L.teacherPlan, portal !== undefined ? portal : L.portal || "").why === "changed" ? { teacherPlanOutdated: true } : {}) } : {}),
      // Fachbegriffe dieser Sitzung (Nachtrag 44/47, Gymnasium) – nur, wenn es welche gibt (sonst bleibt die Datei, wie sie war)
      // Nachtrag 65: mit der Stelle im Unterricht (Phase, Stichpunkt) – sie gehört zum Schulportal-Eintrag in der Datei
      ...(Array.isArray(L.terms) && L.terms.length ? { terms: L.terms.map(termOut) } : {}),
      // Phasentexte (Nachtrag 65, Gymnasium) – nur, wenn es welche gibt; die PDF „Inhalte dieser Sitzung“ selbst reist nicht mit
      ...(L.phaseTexts && Array.isArray(L.phaseTexts.items) && L.phaseTexts.items.length ? { phaseTexts: L.phaseTexts.items.map((x) => ({ n: x.n, ...(x.h ? { h: x.h } : {}), ...(x.l ? { l: x.l } : {}), t: x.t })) } : {}) },
    chat: (detail.messages || []).filter((m) => (m.role === "user" || m.role === "assistant") && m.model !== "begruessung").map((m) => ({ role: m.role, content: m.content, model: m.model || null, mode: m.mode || null })),
    files, drafts, sheets, notes };
  // Grundschule: Inhalt und Hinweis für die Eltern, Ausfall-Eintrag (nie der Elternlink); am Gymnasium bleibt die Datei, wie sie war
  if (L.subject === GS_SUBJECT) {
    Object.assign(data.lesson, { parentSummary: L.parentSummary || "", parentNote: L.parentNote || "" });
    if (L.cancelled) data.source.cancelled = true;
    // zum Wiederladen (Nachtrag 55): die Namen aller PDFs, auf die der Verlaufsplan verweist – auch aus anderen Sitzungen des Kurses (gibt es eine beim Laden nicht,
    // steht dort ihr Name) – und die Druckangaben dieser Sitzung für Bildkarten anderer Sitzungen (Nachtrag 31b; ohne Eintrag gilt CARD_PRINT)
    const pool = [...(detail.files || []), ...(detail.refFiles || []), ...(detail.courseCards || [])], refNames = {};
    for (const id of planRefs(data.lesson.portal).all) { const f = pool.find((x) => x && x.id === id); if (f && f.name) refNames[id] = String(f.name).slice(0, 200); }
    const cp = cardPrintsOf(detail.cardPrints);
    data.gs = { refNames, ...(Object.keys(cp).length ? { cardPrints: cp } : {}) };
  }
  const sub = detail.substitute || detail.sub || null;   // Antwort von GET /api/teacher/lessons/:id (Sicherung) bzw. Zustand der Sitzungsseite (st.sub)
  // normale Sitzungsdatei einer Sitzung ohne Lehrkraft (Abschlussprüfung Nr. 27–30): Sie enthält die Fassung, die gerade gilt – das sagt der Hinweis
  if (!full && sub && (sub.status === "selbstlern" || sub.status === "aktiv")) notes.push((sub.status === "selbstlern"
    ? "Diese Sitzung ist eine Selbstlern-Phase: Die Datei enthält ihre jetzige Fassung (Schulportal-Eintrag, Hausaufgabe und Material der Stationen) – ohne den Ablaufplan der Stationen und ohne die ursprüngliche Planung. "
    : "Für diese Sitzung gilt eine ältere Vertretung: Die Datei enthält die Vertretungsstunde – ohne die ursprüngliche Planung. ") +
    "Die ursprüngliche Planung kehrt mit „Wiederherstellen“ in der Sitzung zurück und steht in der großen Sicherung.");
  if (full && sub) {
    // Vertretung: der Plan selbst und – nach dem Bestätigen – die ursprüngliche Planung der Lehrkraft (Schulportal, Hausaufgabe, Feibeitsblätter, Material)
    data.substitute = { status: sub.status, proposal: sub.proposal || null, confirmedAt: sub.confirmedAt || null };
    if (sub.archive) {
      data.archive = { portal: sub.archive.portal || "", homework: sub.archive.homework || "", sheets: sub.archive.sheets || [], files: archived, at: sub.archive.at || null };
      notes.push((sub.status === "selbstlern" ? "Diese Sitzung ist eine Selbstlern-Phase" : "Diese Sitzung wurde vertreten") + ": Die ursprüngliche Planung (Schulportal-Eintrag, Hausaufgabe, Feibeitsblätter, Material) steht in dieser Datei unter „archive“ in sitzung.json und im Ordner „archiv/“.");
    }
  }
  entries.unshift({ name: SESSION_FILE.json, data: te.encode(JSON.stringify(data, null, 1)) });
  const name = fileName || sessionFileName({ subject: L.subject, klass: L.klass, unitTitle: data.source.unitTitle, sessionNo: data.source.sessionNo });
  return { name, bytes: makeZip(entries), files: files.length, notes, missing };
}

/* Sitzungsdatei lesen → {data (geprüft), byPath}; sitzung.json liegt oben in der Datei */
export async function readSessionZip(bytes) {
  let entries;
  try { entries = await readZip(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)); } catch { throw new Error("Diese Datei ist keine Unterrickssitzung (keine ZIP-Datei)."); }
  const j = entries.find((x) => x.name === SESSION_FILE.json);
  if (!j) throw new Error("In dieser Datei steckt keine Unterrickssitzung.");
  let raw; try { raw = JSON.parse(new TextDecoder().decode(j.data)); } catch { throw new Error("Die Unterrickssitzung in dieser Datei ist beschädigt."); }
  const data = cleanSessionFile(raw);
  if (data.source.subject === GS_SUBJECT) gsExtras(raw, data);
  return { data, byPath: new Map(entries.map((x) => [x.name, x.data])) };
}

/* ---------- Grundschule (Nachtrag 55): was cleanSessionFile (für beide Schulformen) nicht liest – fremde Daten, geprüft wie dort ----------
 * data.lesson.parentSummary/parentNote, data.source.cancelled (Ausfall-Eintrag), je Datei ref (bisherige Kennung), cards {texts, share} (Bildkarten) und gsPrint
 * (PDF der Kinder bzw. Bildkarten: Druckangaben, null = nicht auf der Druckliste), data.gs = {refNames, cardPrints}. Am Gymnasium bleibt data, wie es war. */
const isFid = (v) => typeof v === "string" && /^[a-f0-9]{16}$/.test(v);
const txt = (v, max) => (typeof v === "string" ? v : v == null ? "" : String(v)).slice(0, max);
const CARD_TEXTS = 40, CARD_TEXT_MAX = 1200;   // wie der Server (cards.js: MAX_CARDS, MAX_CARD_TEXT)
export function cleanCardTexts(raw) {
  const t = (Array.isArray(raw) ? raw : []).slice(0, CARD_TEXTS).map((x) => txt(x, CARD_TEXT_MAX).trim());
  while (t.length && !t[t.length - 1]) t.pop();
  return t;
}
const gsPrintOf = (p, cards) => (p && typeof p === "object" && !Array.isArray(p)
  ? { copies: cleanCopies(p.copies) || 1, duplex: typeof p.duplex === "boolean" ? p.duplex : cards ? CARD_PRINT.duplex : true, color: typeof p.color === "boolean" ? p.color : cards ? CARD_PRINT.color : false }
  : null);
function gsExtras(raw, data) {
  const l = raw.lesson && typeof raw.lesson === "object" ? raw.lesson : {}, src = raw.source && typeof raw.source === "object" ? raw.source : {};
  data.lesson.parentSummary = txt(l.parentSummary, 800);
  data.lesson.parentNote = txt(l.parentNote, 2000);
  if (src.cancelled === true) data.source.cancelled = true;
  // dieselbe Datei in den rohen Daten: über Pfad und Gestaltung (beide nummeriert, je Datei eindeutig) – cleanSessionFile kürzt sie auf 300 Zeichen
  const key = (path, design) => txt(path, 300) + "\n" + txt(design, 300), byKey = new Map();
  for (const f of (Array.isArray(raw.files) ? raw.files : []).slice(0, SESSION_LIMITS.files)) if (f && typeof f === "object" && f.kind !== "text" && f.kind !== "link") byKey.set(key(f.path, f.design), f);
  for (const f of data.files) {
    if (f.kind !== "file") continue;
    const rf = byKey.get(key(f.path, f.design));
    if (!rf) continue;
    if (isFid(rf.ref)) f.ref = rf.ref;
    if (f.area === "teacher" && rf.cards && typeof rf.cards === "object") f.cards = { texts: cleanCardTexts(rf.cards.texts), share: rf.cards.share === true };
    if (f.area === "student" || f.cards) f.gsPrint = gsPrintOf(rf.print, !!f.cards);
  }
  const g = raw.gs && typeof raw.gs === "object" ? raw.gs : {}, refNames = {};
  if (g.refNames && typeof g.refNames === "object") for (const [k, v] of Object.entries(g.refNames).slice(0, 300)) if (isFid(k) && typeof v === "string" && v.trim()) refNames[k] = v.trim().slice(0, 200);
  data.gs = { refNames, cardPrints: cardPrintsOf(g.cardPrints) };
}

/* PDF-Verweise eines Verlaufsplans umschreiben (Nachtrag 55): ids = Map bisherige → neue Kennung (die hochgeladenen Dateien), known = Kennungen, die es für die
   Zielsitzung gibt (eigene Dateien, PDFs anderer Sitzungen des Kurses, Bildkarten des Kurses) – sie bleiben. Alle übrigen: mit keepOpen stehen lassen (Einheit
   laden: eine spätere Sitzung bringt die Datei vielleicht noch mit, open), sonst durch den Namen ersetzt (kursiv; dropped nennt sie).
   → {text, dropped, open, ids, drop} – ids/drop = was zu ersetzen ist (für PUT …/portal-refs: der Server ersetzt mit replacePlanRefs genau so) */
export function rewriteRefs(text, ids, known, names = {}, { keepOpen = false } = {}) {
  const dropped = [], open = [], use = {}, drop = {};
  for (const [, id] of String(text == null ? "" : text).matchAll(PLAN_REF_RE)) {
    if (ids.has(id)) { use[id] = ids.get(id); continue; }
    if (known.has(id)) continue;
    if (keepOpen) { if (!open.includes(id)) open.push(id); continue; }
    if (Object.hasOwn(drop, id)) continue;
    drop[id] = String(names[id] || "");
    const n = planRefName(drop[id]), label = n ? "„" + n + "“" : "eine PDF";
    if (!dropped.includes(label)) dropped.push(label);
  }
  return { text: replacePlanRefs(text, use, drop), dropped, open, ids: use, drop };
}

/* Grundschule: nach dem Hochladen der Dateien die PDF-Verweise des Verlaufsplans umschreiben und die Druckangaben für Bildkarten anderer Sitzungen setzen.
   defer = beim Laden einer ganzen Einheit: was sich noch nicht zuordnen lässt, bleibt offen (→ {pending: true}, zweiter Durchgang ohne defer); skip = Druckangaben,
   die schon gesetzt sind. missing bekommt die Hinweise. → {pending, done (Set der gesetzten Druckangaben)} */
export async function gsFinishRefs(lessonId, data, ids, { defer = false, missing = [], skip = new Set(), onStep = () => {} } = {}) {
  onStep("Passe die PDF-Verweise im Verlaufsplan an …");
  let d = await retry(() => tapi("GET", "/api/teacher/lessons/" + lessonId));
  const names = { ...((data.gs && data.gs.refNames) || {}) };
  for (const f of data.files) if (f.ref && !names[f.ref]) names[f.ref] = f.name;
  let pending = false;
  for (let i = 0; i < 2; i++) {
    const known = new Set([...(d.files || []), ...(d.refFiles || []), ...(d.courseCards || [])].map((x) => x && x.id));
    const r = rewriteRefs(d.lesson.portal || "", ids, known, names, { keepOpen: defer });
    if (r.open.length) pending = true;
    if (r.text === (d.lesson.portal || "")) { missing.push(...r.dropped.map(refGone)); break; }
    // nur die Verweise ersetzen (der Server ersetzt sie im gespeicherten Text): keine Planung dieser Sitzung (plan_saved_at bleibt), und Zusammenfassung und
    // Kurzplan aus der Datei passen danach weiter zum Verlaufsplan – PUT …/portal zählte als Planung und machte beide „danach geändert“
    try { await tapi("PUT", "/api/teacher/lessons/" + lessonId + "/portal-refs", { body: { ids: r.ids, drop: r.drop } }); missing.push(...r.dropped.map(refGone)); break; }
    catch (e) {
      if (e && e.status === 409 && i === 0) { d = await retry(() => tapi("GET", "/api/teacher/lessons/" + lessonId)); continue; }   // inzwischen geändert: noch einmal mit dem neuen Stand
      missing.push("Verlaufsplan: die PDF-Verweise ließen sich nicht anpassen (" + e.message + ")"); break;
    }
  }
  // Druckangaben dieser Sitzung für Bildkarten anderer Sitzungen (Nachtrag 31b) – nur, wo sie von CARD_PRINT abweichen (ohne Eintrag gilt CARD_PRINT)
  const cards = new Set((d.courseCards || []).map((x) => x && x.id)), done = new Set();
  for (const [old, p] of Object.entries((data.gs && data.gs.cardPrints) || {})) {
    if (skip.has(old)) continue;
    const fid = ids.has(old) ? ids.get(old) : cards.has(old) ? old : null;
    if (!fid || !cards.has(fid)) { if (defer) pending = true; continue; }
    if (!p.off && p.copies === CARD_PRINT.copies && p.duplex === CARD_PRINT.duplex && p.color === CARD_PRINT.color) { done.add(old); continue; }
    try { await retry(() => tapi("PUT", "/api/teacher/lessons/" + lessonId + "/card-prints", { body: p.off ? { fileId: fid, off: true } : { fileId: fid, copies: p.copies, duplex: p.duplex, color: p.color } })); done.add(old); }
    catch (e) { missing.push("Druckangaben wiederverwendeter Bildkarten („" + (names[old] || "Bildkarten") + "“): " + e.message); done.add(old); }
  }
  return { pending, done };
}
const refGone = (label) => "Verweis auf " + label + " im Verlaufsplan: Die PDF gibt es hier nicht – dort steht jetzt nur ihr Name.";

/* Was in die Zielsitzung kommt: Datumsangaben der Texte auf deren Datum und nächste Sitzung angepasst (target = lesson mit date, nextDate).
   Grundschule (Nachtrag 55): dazu Inhalt und Hinweis für die Eltern; der Verlaufsplan ohne Zwischenstopp (stopDropped). Eine Datei der anderen Schulform und ein
   Ausfall-Eintrag werden abgelehnt (Fehler mit klarer Meldung – die Sitzungsseiten zeigen sie). */
export function planSessionImport(data, target) {
  const src = data.source;
  if (schoolMismatch(src.subject, target.subject)) { const e = new Error(schoolMismatchText(src.subject === GS_SUBJECT, "Sitzung")); e.code = "school_mismatch"; throw e; }
  if (src.cancelled) throw new Error("Diese Datei hält einen ausgefallenen Termin fest („Unterricht ausgefallen“) – sie enthält keine Planung, die sich laden ließe.");
  const pairs = [[src.date, target.date], [src.nextDate, target.nextDate]].filter(([a, b]) => a && b && a !== b);
  const replaced = [], unknown = [];
  const fix = (t, where) => { const r = adaptDates(t, pairs); replaced.push(...r.replaced); unknown.push(...r.unknown.map((u) => where + ": „" + u + "“")); return r.text; };
  // Gegenstände zum Mitbringen (Nachtrag 28): ersetzen die Liste der Zielsitzung (ohne Gegenstände in der Datei: leer); in den Hinweisen Datumsangaben und
  // Lerngruppe an die Zielsitzung angepasst
  const g = adaptBringGroup(data.lesson.bring || [], src.klass, target.klass);
  const bring = g.items.map((x) => ({ item: x.item, note: fix(x.note, "Mitbringen „" + x.item + "“") }));
  const lesson = { title: data.lesson.title, topic: data.lesson.topic, ideas: fix(data.lesson.ideas, "Ideen und Wünsche"), homework: fix(data.lesson.homework, "Hausaufgabe"), portal: fix(data.lesson.portal, src.subject === GS_SUBJECT ? "Verlaufsplan" : "Schulportal-Eintrag"),
    teacherSummary: fix(data.lesson.teacherSummary || "", "Zusammenfassung für die Lehrkraft"), ...(data.lesson.teacherSummaryOutdated ? { teacherSummaryOutdated: true } : {}), bring,
    // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3): ersetzt das der Zielsitzung (ohne in der Datei: gelöscht) – nur am Gymnasium; Datumsangaben angepasst
    ...(hasKnowledge(target.klass) && target.subject !== GS_SUBJECT ? { teacherKnowledge: fix(data.lesson.teacherKnowledge || "", "Fachwissen für die Lehrkraft"),
      ...(data.lesson.teacherKnowledgeOutdated ? { teacherKnowledgeOutdated: true } : {}) } : {}),
    // Absatz für die Weitergabe (Nachtrag 39): ohne Datumsangaben (keine Anpassung nötig)
    shareText: data.lesson.shareText || null,   // ohne Absatz in der Datei (auch ältere Dateien): ein bisheriger passt nicht mehr zur neuen Planung – wird gelöscht
    // Kurzplan für die Lehrkraft (Nachtrag 42): Datumsangaben angepasst wie in den übrigen Texten; ohne Kurzplan in der Datei wird ein bisheriger gelöscht
    teacherPlan: (data.lesson.teacherPlan || []).map((p) => ({ n: p.n, steps: p.steps.map((x) => fix(x, "Kurzplan für die Lehrkraft, Phase " + p.n)) })),
    ...(data.lesson.teacherPlanOutdated ? { teacherPlanOutdated: true } : {}),
    // Fachbegriffe dieser Sitzung (Nachtrag 44, Teil 3): ersetzen die Liste der Zielsitzung (ohne Begriffe in der Datei: leer) – nur am Gymnasium; sonst
    // bleiben sie weg (termsDropped nennt ihre Zahl für den Dialog)
    terms: hasTermCards(target.klass) ? (data.lesson.terms || []).map(termOut) : [],
    // Phasentexte (Nachtrag 65): ersetzen die der Zielsitzung (ohne in der Datei: gelöscht) – nur am Gymnasium; Datumsangaben angepasst wie in den übrigen Texten
    phaseTexts: hasTermCards(target.klass) && target.subject !== GS_SUBJECT ? (data.lesson.phaseTexts || []).map((x) => ({ ...x, t: fix(x.t, "Phasentext zu Phase " + x.n) })) : [] };
  const termsDropped = hasTermCards(target.klass) ? 0 : (data.lesson.terms || []).length;
  // Grundschule: Inhalt und Hinweis für die Eltern (Datumsangaben angepasst); der Zwischenstopp gehört zur gehaltenen Stunde, nicht zur Planung
  const gs = src.subject === GS_SUBJECT, stopDropped = gs && hasStop(lesson.portal);
  if (stopDropped) lesson.portal = removeStops(lesson.portal);
  if (gs) Object.assign(lesson, { parentSummary: fix(data.lesson.parentSummary || "", "Inhalt der Unterrichtsstunde"), parentNote: fix(data.lesson.parentNote || "", "Hinweis der Lehrkraft für die Eltern") });
  const texts = [], links = [], prints = [], bins = [];
  for (const f of data.files) {
    if (f.kind === "link") links.push({ area: f.area, title: f.name, url: f.url });
    else if (f.kind === "text" && f.area === "print") prints.push({ title: f.name, text: fix(f.text, "„" + f.name + "“"), ...f.print });
    else if (f.kind === "text") texts.push({ area: f.area, title: f.name, text: fix(f.text, "„" + f.name + "“") });
    else bins.push(f);
  }
  return { lesson, texts, links, prints, bins, pres: bins.find((f) => f.area === "presentation") || null, pairs, replaced, unknown, groupReplaced: g.replaced, termsDropped,
    ...(gs ? { gs: true, stopDropped, cards: bins.filter((f) => f.cards).length } : {}) };
}

/* Präsentation in eine Sitzung hochladen und in Folienbilder umwandeln (ohne Sitzungsseite) */
export async function uploadPresentationTo(lessonId, file, { code, exclude = [], onProgress, notes, phases, videos, polls, collects, wippes } = {}) {
  const r = await upload("/api/teacher/lessons/" + lessonId + "/presentation?name=" + encodeURIComponent(file.name), file, T.token, null, "application/pdf");
  const { rasterizeAndUpload } = await lazy(import("./presenter.js"));
  return rasterizeAndUpload(file, r.file.id, T.token, onProgress, { code, exclude, notes, phases, videos, polls, collects, wippes });
}

/* In die Sitzung lessonId übernehmen: Texte, Chat, Links, Druck-Texte, Entwürfe in einem Aufruf, danach jede Datei einzeln.
   uploadPres(file, sheetCodes, notes, phases) = eigene Übernahme der Präsentation (Sitzungsseite); sonst uploadPresentationTo mit target.code. notes = Notizen
   der Lehrkraft aus der Datei (fehlen sie – ältere Datei –, gelten die in der PDF); phases = Phasen der Folien, die die Lehrkraft zugeordnet hat (Nachtrag 34);
   videos = Videofolien, die die Lehrkraft festgelegt hat (Nachtrag 38); polls = ihre Umfragefolien (Nachtrag 46); collects = ihre Wortwolken- und Textbündelfolien
   (Nachtrag 54; fehlt das Feld in der Datei – ältere Datei –, gelten die aus der PDF); wippes = ihre Wippe- und Plenums-Folien (Nachtrag 70, ebenso).
   Grundschule (Nachtrag 55): Bildkarten über …/cards (Erzähltexte, Freigabe, Druckangaben, Gestaltung), „Auch ausdrucken“ der PDFs der Kinder, danach die PDF-Verweise
   im Verlaufsplan (gsFinishRefs). ids = Map bisherige → neue Kennung der Dateien (beim Laden einer Einheit für alle Sitzungen gemeinsam: Verweise auf PDFs früherer
   Sitzungen); defer = offene Verweise erst im zweiten Durchgang durch Namen ersetzen (→ pending).
   → {missing} (Dateien, die fehlen oder sich nicht hochladen ließen), Grundschule dazu {pending, done} */
export async function applySessionImport(lessonId, plan, data, byPath, { onStep = () => {}, uploadPres = null, target = null, ids = new Map(), defer = false } = {}) {
  onStep("Übernehme Planung, Texte und Entwürfe …");
  const gs = data.source.subject === GS_SUBJECT;
  await tapi("POST", "/api/teacher/lessons/" + lessonId + "/import", { body: { lesson: plan.lesson, chat: data.chat, texts: plan.texts, links: plan.links, prints: plan.prints, drafts: data.drafts,
    ...(data.source.subject ? { from: gs ? "gs" : "gym" } : {}) } });
  const missing = [], sheetCodes = data.sheets.map((s) => s.code);
  // neue Datei: Kennung merken (PDF-Verweise); Grundschule: ein PDF der Kinder mit „Auch ausdrucken“ kommt wieder auf die Druckliste
  const keep = async (f, file) => {
    if (!file || !file.id) return;
    if (f.ref) ids.set(f.ref, file.id);
    if (gs && f.area === "student" && f.gsPrint) {
      try { await retry(() => tapi("PATCH", "/api/teacher/files/" + file.id, { body: { copies: f.gsPrint.copies, duplex: f.gsPrint.duplex, color: f.gsPrint.color } })); }
      catch (e) { missing.push(f.name + " (Druckangaben: " + e.message + ")"); }
    }
  };
  for (const f of plan.bins) {
    // von Claude gestaltet: mit gedruckter PDF hochladen und die Gestaltung anhängen, sonst nur die Gestaltung (die Sitzungsseite druckt sie)
    const html = f.design && byPath.get(f.design) ? new TextDecoder().decode(byPath.get(f.design)) : null;
    if (gs && f.cards) { await keep(f, await uploadCards(lessonId, f, html, byPath.get(f.path) || null, missing, onStep)); continue; }
    if (html !== null && (!f.path || !byPath.get(f.path))) {
      onStep("Übernehme „" + f.name + "“ (Gestaltung) …");
      try { const r = await retry(() => tapi("POST", "/api/teacher/lessons/" + lessonId + "/designs", { body: { area: f.area, title: f.name, html, print: f.print || {}, source: "uebernommen" } })); await keep(f, r.file); }
      catch (e) { missing.push(f.name + " (" + e.message + ")"); }
      continue;
    }
    const bytes = byPath.get(f.path);
    if (!bytes) { missing.push(f.name); continue; }
    onStep("Lade „" + f.name + "“ hoch …");
    try {
      if (html !== null) {
        const r = f.area === "print"
          ? await upload("/api/teacher/lessons/" + lessonId + "/print?name=" + encodeURIComponent(f.name) + "&copies=" + f.print.copies + "&duplex=" + (f.print.duplex ? 1 : 0) + "&color=" + (f.print.color ? 1 : 0) + "&source=uebernommen", new Blob([bytes], { type: "application/pdf" }), T.token, null, "application/pdf")
          : await upload("/api/teacher/lessons/" + lessonId + "/files?area=" + f.area + "&name=" + encodeURIComponent(f.name) + "&source=uebernommen", new Blob([bytes], { type: "application/pdf" }), T.token, null, "application/pdf");
        await retry(() => tapi("PATCH", "/api/teacher/files/" + r.file.id, { body: { html, rendered: f.rendered === true } }));
        await keep(f, r.file);
        continue;
      }
      if (f.area === "presentation") {
        const file = new File([bytes], f.name, { type: "application/pdf" });
        if (uploadPres) await uploadPres(file, sheetCodes, f.slideNotes, f.slidePhases, f.slideVideos, f.slidePolls, f.slideCollects, f.slideWippes);
        else await uploadPresentationTo(lessonId, file, { code: target && target.code, exclude: sheetCodes, notes: f.slideNotes, phases: f.slidePhases, videos: f.slideVideos, polls: f.slidePolls,
          collects: f.slideCollects, wippes: f.slideWippes, onProgress: (i, n) => onStep("„" + f.name + "“: Folie " + i + " von " + n + " …") });
      } else if (f.area === "print") await keep(f, (await upload("/api/teacher/lessons/" + lessonId + "/print?name=" + encodeURIComponent(f.name) + "&copies=" + f.print.copies + "&duplex=" + (f.print.duplex ? 1 : 0) + "&color=" + (f.print.color ? 1 : 0) + "&source=uebernommen", new Blob([bytes], { type: "application/pdf" }), T.token, null, "application/pdf")).file);
      else await keep(f, (await upload("/api/teacher/lessons/" + lessonId + "/files?area=" + f.area + "&name=" + encodeURIComponent(f.name) + "&source=uebernommen", new Blob([bytes], { type: f.mime || "application/octet-stream" }), T.token, null, f.mime || "application/octet-stream")).file);
    } catch (e) { missing.push(f.name + " (" + e.message + ")"); }
  }
  if (!gs) return { missing };
  const r = await gsFinishRefs(lessonId, data, ids, { defer, missing, onStep });
  return { missing, pending: r.pending, done: r.done };
}

/* Grundschule (Nachtrag 55): Bildkarten in die Sitzung lessonId – mit gedruckter PDF über das Hochladen der Bildkarten (Freigabe, Druckangaben aus der Datei), danach
   Erzähltexte und – von Claude gestaltet – die Gestaltung (die PDF ist schon ihr Druck); ohne PDF nur die Gestaltung (Unterricks druckt sie). Die Kartenbilder erstellt
   Unterricks danach selbst (Startseite bzw. Sitzungsseite). → die neue Datei (null, wenn sie sich nicht anlegen ließ) */
async function uploadCards(lessonId, f, html, bytes, missing, onStep) {
  const pr = f.gsPrint, texts = f.cards.texts;
  if (!bytes) {
    if (html === null) { missing.push(f.name); return null; }
    onStep("Übernehme die Bildkarten „" + f.name + "“ (Gestaltung) …");
    try { return (await retry(() => tapi("POST", "/api/teacher/lessons/" + lessonId + "/cards", { body: { title: f.name, html, texts, share: f.cards.share, print: pr } }))).file; }
    catch (e) { missing.push(f.name + " (" + e.message + ")"); return null; }
  }
  onStep("Lade die Bildkarten „" + f.name + "“ hoch …");
  let file;
  try {
    const q = "name=" + encodeURIComponent(f.name) + "&share=" + (f.cards.share ? 1 : 0) + "&source=uebernommen" +
      (pr ? "&copies=" + pr.copies + "&duplex=" + (pr.duplex ? 1 : 0) + "&color=" + (pr.color ? 1 : 0) : "&print=0");
    file = (await upload("/api/teacher/lessons/" + lessonId + "/cards?" + q, new Blob([bytes], { type: "application/pdf" }), T.token, null, "application/pdf")).file;
  } catch (e) { missing.push(f.name + " (" + e.message + ")"); return null; }
  if (texts.length || html !== null) {
    try { await retry(() => tapi("PUT", "/api/teacher/files/" + file.id + "/cards", { body: { rev: 0, texts, ...(html !== null ? { html, rendered: f.rendered === true } : {}) } })); }
    catch (e) { missing.push(f.name + " (" + (html !== null ? "Erzähltexte und Gestaltung" : "Erzähltexte") + ": " + e.message + ")"); }
  }
  return file;
}
