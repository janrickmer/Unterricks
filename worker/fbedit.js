// fbedit.js – Ein veröffentlichtes Feibeitsblatt mit Claude ändern (Nachtrag 72; Ablauf und gespeicherte Form in public/fbedit-lib.js).
// Hier: der Text, den Claude über get_feibeitsblatt_revision liest (revEditText), die Prüfung seiner neuen Fassung aus save_feibeitsblatt_edit (revEditCheck – Reihenfolge,
// Kennungen, Medien, Infokästen, Checkliste, Musterlösung; Grenzen wie im Feibeitsblatt), das Speichern (saveEditFromClaude) und der Wunsch aus dem Planungschat
// (requestEditFromClaude, request_feibeitsblatt_edit): Er legt eine Überarbeitung mit status „requested“ an – das Blatt selbst liest erst der Browser der Lehrkraft nach ihrem
// Klick auf „Blatt für Claude freigeben“ (routeRevisionRelease in fbrevise.js). Unterricks schreibt nie selbst ins Feibeitsblatt.
import { FB_BOX, FB_MEDIA, GS_SUBJECT, formatCode, normalizeCode, isValidCode, fbBoxes, fbAnswerIn, fbCheckPoints, fbModelSolution, fbSolutionPart, fbCleanBlock } from "../public/shared.js";
import { REV, REV_TYPE_NAME, REV_RULES, REV_WIPPE_POINTS, revCheckType, revSolType, revNeedsPoints, revCkMax, revGradeLabel, revVague } from "../public/fbrevise-lib.js";
import { EDIT, cleanEditResult, revEditDiff, revEditConfirm, editListOf, answerName, EDIT_LIMITS_TEXT, snapAnswer } from "../public/fbedit-lib.js";
import { fbParagraphs, FB_LIMITS } from "../public/fbclient.js";
import { parseYouTube } from "../public/selbstlern.js";
import { randomId } from "./lib.js";
import { getLesson } from "./lessons.js";

const quote = (s) => "<<<\n" + s + "\n>>>";
const ytUrl = (v) => "https://www.youtube.com/watch?v=" + v.id + (v.start ? "&t=" + v.start + "s" : "");
const COLOR_DE = { red: "rot", orange: "orange", yellow: "gelb", green: "gruen", blue: "blau" };
const count = (n, one, many) => n + " " + (n === 1 ? one : many);
export const EDIT_PHOTO_TASKS = 3;   // = LIMITS.photoTasks im Feibeitsblatt

/* Dateien einer Sitzung, die ins Feibeitsblatt dürfen (wie bei propose_feibeitsblatt): Material für Schüler:innen, nur für die Lehrkraft und die Druckliste – nie Präsentation,
   Archiv, Bildkarten, Notizen oder das Notfall-Feibeitsblatt → "" oder der Grund für Claude */
export const FB_MEDIA_AREAS = { student: "für Schüler:innen", teacher: "nur für die Lehrkraft", print: "Druckliste" };
export function fbFileProblem(f) {
  if (f.kind === "file" && FB_MEDIA_AREAS[f.area] && f.cards == null && !f.notes_of && f.source !== "notfall") return "";
  return f.kind === "link" ? "ein Link – setze ihn als Link ins Material" : f.kind === "text" ? "Textmaterial – setze den Text ins Material" : f.source === "notfall" ? "Notfall-Feibeitsblatt" :
    f.area === "presentation" ? "Präsentation der Sitzung" : "weder Material noch Druckdatei";
}

/* ---------- Regeln und Text für Claude (get_feibeitsblatt_revision im Modus „edit“) ---------- */
export const EDIT_RULES = [
  "So änderst du das Blatt:",
  "- aufgaben ist die VOLLSTÄNDIGE neue Fassung in der neuen Reihenfolge. Jede bisherige Aufgabe, die bleiben soll, steht darin mit bisher: <ihre bisherige Nummer> – auch wenn du sie nicht änderst. " +
    "Eine Aufgabe ohne bisher ist neu. Eine bisherige Aufgabe, die in aufgaben fehlt, wird entfernt.",
  "- Felder, die du bei einer bisherigen Aufgabe weglässt, bleiben unverändert. Gibst du ein Feld an, ersetzt es den bisherigen Inhalt ganz (z. B. bilder: [] entfernt alle Bilder, infokaesten_davor: [] alle Infokästen davor).",
  "- Aufgabenstellung, Material und Infokästen: **fett** und Links als [Linktext](https://…) wie im Text oben. Kursiv und unterstrichen gibt es hier nicht – wo das Blatt sie hat, steht ein Hinweis; änderst du so ein Feld, gehen sie verloren.",
  "- Weltkarte und Argumentationswippe lassen sich nur verschieben oder entfernen (bei der Wippe ist eine Checkliste möglich). Neue legst du nicht an und änderst sie nicht – das macht die Lehrkraft im Feibeitsblatt selbst.",
  "- Antwortarten: text, foto, Tabelle (tabelle, zeilen, vorgaben) oder Lückentext (lueckentext, variante, ablenker) – höchstens " + EDIT_PHOTO_TASKS + " Foto-Aufgaben je Blatt.",
  "- Bilder und PDF-Dateien des Blattes nennst du mit bild_id bzw. pdf_id (sie dürfen auch zu einer anderen Aufgabe wandern). Neue nimmst du aus einer Sitzung mit file_id (aus get_lesson) und lesson_id – " +
    "sie sehen alle Schüler:innen mit dem Code (nie Lösungen oder Vorlesetexte). Videos nur von YouTube ({url, titel}); andere Seiten setzt du als Link ins Material.",
  "- Zu jeder neuen oder inhaltlich geänderten Text- und Tabellenaufgabe (Aufgabenstellung, Material oder Antwortart) gehört eine konkrete checkliste und eine musterloesung – passt die bisherige Checkliste weiter, " +
    "übernimm sie. Ohne bestätigte Checkliste gibt es dort im Feibeitsblatt kein KI-Feedback. Zu unveränderten Aufgaben schreibst du Checkliste und Musterlösung nur, wenn die Lehrkraft es wünscht oder die bisherige nicht mehr passt.",
  "- Das Blatt ist veröffentlicht: Ändere nur, was die Lehrkraft wünscht. Antworten, die Schüler:innen schon abgegeben haben, bleiben erhalten – zu entfernten Aufgaben und zu Aufgaben mit geänderter Antwortart " +
    "sieht die Lehrkraft sie danach als „Frühere Antworten“.",
  "- Grenzen: " + EDIT_LIMITS_TEXT + ".",
  "- aenderungen: zwei bis fünf Sätze für die Lehrkraft – was du geändert hast und warum.",
].join("\n");

function boxLines(b, where) {
  return ["", "## Infokasten " + where + (b.title ? ": " + b.title : "") + (b.color ? " (farbe: " + COLOR_DE[b.color] + ")" : ""), ...(b.text ? [quote(b.text)] : []),
    ...(b.iu ? ["Hinweis: Dieser Infokasten enthält kursiven oder unterstrichenen Text – änderst du ihn, geht das verloren."] : [])];
}
export function revEditText(id, d, status = "open") {
  const out = ["# Feibeitsblatt „" + d.title + "“ (Code " + formatCode(d.code) + ") ändern – Überarbeitung " + id, "",
    "Lerngruppe: " + (revGradeLabel(d.grade) || "Jahrgangsstufe nicht angegeben – frag die Lehrkraft, wenn es für das Niveau wichtig ist."),
    "Wunsch der Lehrkraft: " + (d.wish ? "\n" + quote(d.wish) : "keiner angegeben – frag sie, was du ändern sollst, bevor du speicherst."),
    "Abgaben bisher: " + (d.subs ? d.subs + " (Schüler:innen arbeiten schon mit dem Blatt)" : "keine bekannt"),
    ...(d.lesson ? ["Sitzung, aus der die Lehrkraft das Ändern angestoßen hat: lesson_id " + d.lesson + " (ihre Dateien kannst du mit file_id einbauen)"] : [])];
  if (status === "proposed") out.push("", "Hinweis: Zu dieser Überarbeitung ist schon eine neue Fassung gespeichert – speicherst du erneut, ersetzt sie sie (die Lehrkraft hat sie noch nicht veröffentlicht).");
  const cur = d.current;
  for (const t of d.tasks) {
    for (const b of t.before || []) out.push(...boxLines(b, "vor Aufgabe " + t.n));
    out.push("", "## Aufgabe " + t.n + " – bisher: " + t.n + " (" + REV_TYPE_NAME[t.type] + ")", "Aufgabenstellung (text):", quote(t.text || "(leer)"));
    if ((t.iu || []).includes("text")) out.push("Hinweis: Die Aufgabenstellung enthält kursiven oder unterstrichenen Text – änderst du sie, geht das verloren.");
    if (t.material) out.push("Material (material):", quote(t.material));
    if ((t.iu || []).includes("material")) out.push("Hinweis: Das Material enthält kursiven oder unterstrichenen Text – änderst du es, geht das verloren.");
    if (t.type === "table") {
      out.push("Antwort (antwort): Tabelle – Spalten: " + (t.columns || []).join(" | ") + "; Zeilen: " + (t.rows || 1));
      if (t.cells) out.push("Vorgaben (vorgaben, je Zeile; „(offen)“ = füllen die Schüler:innen aus):", t.cells.map((r) => r.map((c) => c || "(offen)").join(" | ")).join("\n"));
    } else if (t.type === "gap") out.push("Antwort (antwort): Lückentext, variante " + (t.gapMode === "bank" ? "bausteine" : "frei") + (t.gapExtra ? ", ablenker: " + t.gapExtra.join(", ") : "") + ":", quote(t.gap || "(leer)"));
    else if (t.type === "photo") out.push("Antwort (antwort): foto");
    else if (t.type === "wippe") out.push("Argumentationswippe – Urteilsfrage: " + (t.q || "(leer)") + " (nur verschieben oder entfernen; Checkliste mit höchstens " + REV_WIPPE_POINTS + " Punkten möglich)");
    else if (t.type === "map") out.push("Weltkarten-Zuordnung" + (t.items ? " mit den Karten: " + t.items.join(", ") : "") + " (nur verschieben oder entfernen)");
    else out.push("Antwort (antwort): text");
    for (const m of t.images || []) out.push("Bild: bild_id " + m.id + " (anzeige " + (m.mode === "inline" ? "gross" : "klein") + (m.alt ? ", beschreibung: „" + m.alt + "“" : "") + ")");
    for (const f of t.files || []) out.push("PDF-Datei: pdf_id " + f.id + " „" + f.name + "“");
    for (const v of t.videos || []) out.push("Video: " + ytUrl(v) + (v.title ? " – titel: „" + v.title + "“" : ""));
    if (t.type === "map" || t.type === "gap") continue;
    if (t.sugg) out.push("Vorschläge der Lehrkraft für die Checkliste:", quote(t.sugg));
    const ck = cur.checklist && cur.checklist.find((x) => x.n === t.n);
    if (ck && ck.points.length) out.push("Bisher bestätigte Checkliste:", ck.points.map((p, k) => (k + 1) + ". " + p).join("\n"));
    const so = cur.solution && cur.solution.tasks.find((x) => x.n === t.n);
    if (so && so.text) out.push("Bisherige Musterlösung:", quote(so.text));
    if ((cur.ckStale || []).includes(t.n) || (cur.solStale || []).includes(t.n)) out.push("Achtung: Diese Aufgabe wurde seit dem Bestätigen live geändert – ihre Checkliste bzw. Musterlösung gilt erst wieder, wenn sie neu bestätigt ist. Schreib sie zur jetzigen Aufgabe.");
  }
  for (const b of d.after || []) out.push(...boxLines(b, "nach der letzten Aufgabe (infokaesten_ende)"));
  const so = cur.solution;
  if (so && (so.sachlage || so.terms.length)) {
    out.push("", "## Bisheriger Lösungsteil des Blattes");
    if (so.sachlage) out.push("Informationen zur Sachlage:", quote(so.sachlage));
    if (so.terms.length) out.push("Fachbegriffe:", so.terms.map((x) => "- " + x.t + ": " + x.d).join("\n"));
  }
  out.push("", EDIT_RULES, "", REV_RULES, "", "## Speichern",
    "Speichere die neue Fassung mit save_feibeitsblatt_edit (revision_id \"" + id + "\"): aufgaben = alle Aufgaben in der neuen Reihenfolge (bisherige mit bisher), dazu bei Bedarf titel, infokaesten_ende, " +
    "sachlage und fachbegriffe (weggelassen = unverändert) und aenderungen. Die Lehrkraft prüft danach jede Änderung in Unterricks und veröffentlicht sie selbst; vorher ändert sich im Feibeitsblatt nichts.");
  return out.join("\n");
}

/* ---------- Claudes neue Fassung prüfen ----------
   args = Eingabe von save_feibeitsblatt_edit, d = Schnappschuss (mode „edit“), files = Map file_id → Zeile der Sitzung lesson (oder null, wenn keine Sitzung angegeben ist)
   → {raw (für cleanEditResult), notes} oder {error} */
export function revEditCheck(args, d, files, lesson) {
  const a = args && typeof args === "object" ? args : {};
  const list = Array.isArray(a.aufgaben) ? a.aufgaben : [];
  if (!list.length) return { error: "aufgaben fehlt – gib alle Aufgaben der neuen Fassung in der neuen Reihenfolge an (bisherige mit bisher: <Nummer>)." };
  if (list.length > REV.tasks) return { error: "Höchstens " + REV.tasks + " Aufgaben je Feibeitsblatt." };
  const snapImg = new Map(), snapFile = new Map();
  d.tasks.forEach((t) => { (t.images || []).forEach((m) => snapImg.set(m.id, m)); (t.files || []).forEach((f) => snapFile.set(f.id, f)); });
  const seen = new Set(), teacherOnly = new Set(), pending = new Set(), notes = [], iuLost = [];
  const tasks = [];
  for (const [j, x0] of list.entries()) {
    const x = x0 && typeof x0 === "object" ? x0 : {}, n = j + 1, where = "Aufgabe " + n + " der neuen Fassung: ";
    let s = null;
    if (x.bisher != null) {
      if (!Number.isInteger(x.bisher) || x.bisher < 1 || x.bisher > d.tasks.length) return { error: where + "bisher muss die Nummer einer bisherigen Aufgabe sein (1 bis " + d.tasks.length + ")." };
      if (seen.has(x.bisher)) return { error: "Die bisherige Aufgabe " + x.bisher + " steht zweimal in aufgaben – jede bisherige Aufgabe höchstens einmal (eine Kopie ist eine neue Aufgabe ohne bisher)." };
      seen.add(x.bisher);
      s = d.tasks[x.bisher - 1];
    }
    const fixed = !!s && (s.type === "map" || s.type === "wippe");
    const text = typeof x.text === "string" ? fbCleanBlock(x.text).trim() : null, material = typeof x.material === "string" ? fbCleanBlock(x.material).trim() : null;
    if (fixed) {
      const changed = (text != null && text !== s.text) || (material != null && material !== s.material) || x.antwort != null || x.bilder != null || x.pdfs != null || x.videos != null;
      if (changed) return { error: where + "Die bisherige Aufgabe " + s.n + " ist eine " + REV_TYPE_NAME[s.type] + " – sie lässt sich hier nur verschieben oder entfernen. Lass text, material, antwort, bilder, pdfs und videos bei ihr weg (ändern kann die Lehrkraft sie im Feibeitsblatt selbst)." };
    }
    if (!s && !text) return { error: where + "Eine neue Aufgabe (ohne bisher) braucht eine Aufgabenstellung (text). Soll eine bisherige Aufgabe bleiben, gib ihre Nummer mit bisher an." };
    if (s && text === "") return { error: where + "Die Aufgabenstellung darf nicht leer sein – lass text weg, wenn sie unverändert bleibt." };
    if (text != null && (text.length > REV.text || fbParagraphs(text, { chars: FB_LIMITS.taskText, breaks: true }).cut))
      return { error: where + "Die Aufgabenstellung ist zu lang (höchstens " + FB_LIMITS.taskText + " Zeichen; Link-Adressen zählen nicht)." };
    if (material != null && (material.length > REV.material || fbParagraphs(material).cut))
      return { error: where + "Das Material ist zu lang (höchstens " + FB_LIMITS.material + " Zeichen und " + FB_LIMITS.links + " Links; Link-Adressen zählen nicht)." };
    if (s && text != null && text !== s.text && (s.iu || []).includes("text")) iuLost.push("die Aufgabenstellung von Aufgabe " + n);
    if (s && material != null && material !== s.material && (s.iu || []).includes("material")) iuLost.push("das Material von Aufgabe " + n);
    // Antwortart
    let answer = null;
    if (x.antwort != null) {
      try { answer = fbAnswerIn(x.antwort, j, { fromAi: true }); } catch (e) { return { error: where + String(e.message || e).replace(/^Aufgabe \d+:\s*/, "") }; }
      if (answer.type === "table" && !answer.columns.length) return { error: where + "Die Tabelle braucht mindestens eine Spalte (tabelle)." };
      // eine Argumentationswippe legt die Lehrkraft im Feibeitsblatt selbst an (Entscheidung der Lehrkraft: Weltkarte und Wippe nur verschieben oder entfernen)
      if (answer.type === "wippe") return { error: where + "Eine Argumentationswippe legst du hier nicht an – das macht die Lehrkraft im Feibeitsblatt selbst. Wähle eine andere Antwortart oder lass antwort weg." };
    }
    // Bilder
    let images = null;
    if (x.bilder != null) {
      if (!Array.isArray(x.bilder)) return { error: where + "bilder muss eine Liste sein." };
      if (x.bilder.length > FB_MEDIA.imagesPerTask) return { error: where + "Höchstens " + FB_MEDIA.imagesPerTask + " Bilder je Aufgabe." };
      images = [];
      for (const b of x.bilder) {
        const mode = b && b.anzeige === "klein" ? "thumb" : b && b.anzeige === "gross" ? "inline" : null;
        const alt = b && typeof b.beschreibung === "string" ? b.beschreibung : null;
        if (b && typeof b.bild_id === "string") {
          const m = snapImg.get(b.bild_id.toLowerCase());
          if (!m) return { error: where + "Ein Bild mit bild_id " + b.bild_id + " gibt es in diesem Blatt nicht – nimm die bild_id aus get_feibeitsblatt_revision; neue Bilder kommen mit file_id aus einer Sitzung." };
          images.push({ id: m.id, mode: mode || m.mode, alt: alt != null ? alt : m.alt });
        } else if (b && typeof b.file_id === "string") {
          if (!files) return { error: where + "Für Bilder aus einer Sitzung (file_id) gib lesson_id an – die Sitzung, in der die Datei liegt (get_lesson)." };
          const f = files.get(b.file_id), p = f ? fbFileProblem(f) : "";
          if (!f) return { error: where + "Bild " + b.file_id + " ist keine Datei der Sitzung " + lesson + " – nimm die file_id aus get_lesson." };
          if (p) return { error: where + "„" + f.name + "“ lässt sich nicht ins Feibeitsblatt übernehmen (" + p + ")." };
          if (f.html != null || !/^image\//.test(String(f.mime || ""))) return { error: where + "„" + f.name + "“ ist kein Bild – PDF-Dateien gehören in pdfs." };
          if (f.area === "teacher") teacherOnly.add(f.name);
          images.push({ file: f.id, name: f.name, mode: mode || "inline", alt: alt || "" });
        } else return { error: where + "Jedes Bild braucht bild_id (Bild des Blattes) oder file_id (Datei einer Sitzung)." };
      }
    }
    // PDF-Dateien
    let pdfs = null;
    if (x.pdfs != null) {
      if (!Array.isArray(x.pdfs)) return { error: where + "pdfs muss eine Liste sein." };
      if (x.pdfs.length > FB_MEDIA.filesPerTask) return { error: where + "Höchstens " + FB_MEDIA.filesPerTask + " PDF-Dateien je Aufgabe." };
      pdfs = [];
      for (const p0 of x.pdfs) {
        if (p0 && typeof p0.pdf_id === "string") {
          const f = snapFile.get(p0.pdf_id.toLowerCase());
          if (!f) return { error: where + "Eine PDF-Datei mit pdf_id " + p0.pdf_id + " gibt es in diesem Blatt nicht – nimm die pdf_id aus get_feibeitsblatt_revision." };
          pdfs.push({ id: f.id, name: f.name });
        } else if (p0 && typeof p0.file_id === "string") {
          if (!files) return { error: where + "Für PDF-Dateien aus einer Sitzung (file_id) gib lesson_id an." };
          const f = files.get(p0.file_id), p = f ? fbFileProblem(f) : "";
          if (!f) return { error: where + "PDF-Datei " + p0.file_id + " ist keine Datei der Sitzung " + lesson + " – nimm die file_id aus get_lesson." };
          if (p) return { error: where + "„" + f.name + "“ lässt sich nicht ins Feibeitsblatt übernehmen (" + p + ")." };
          if (f.html == null && f.mime !== "application/pdf") return { error: where + "„" + f.name + "“ ist keine PDF-Datei" + (/^image\//.test(String(f.mime || "")) ? " – Bilder gehören in bilder." : ".") };
          if (f.html != null && (f.status !== "ready" || !f.pdf_at || (f.html_at || 0) > f.pdf_at)) pending.add(f.name);
          else if ((f.size || 0) > FB_MEDIA.fileBytes) return { error: where + "„" + f.name + "“ ist zu groß für das Feibeitsblatt (höchstens 6 MB je PDF-Datei)." };
          if (f.area === "teacher") teacherOnly.add(f.name);
          pdfs.push({ file: f.id, name: f.name });
        } else return { error: where + "Jede PDF-Datei braucht pdf_id (Datei des Blattes) oder file_id (Datei einer Sitzung)." };
      }
    }
    // Videos
    let videos = null;
    if (x.videos != null) {
      if (!Array.isArray(x.videos)) return { error: where + "videos muss eine Liste sein." };
      if (x.videos.length > FB_MEDIA.videosPerTask) return { error: where + "Höchstens " + FB_MEDIA.videosPerTask + " Videos je Aufgabe." };
      videos = [];
      for (const [k, v] of x.videos.entries()) {
        const y = parseYouTube(v && v.url);
        if (y.error) return { error: where + "Video " + (k + 1) + ": " + y.error + " Videos anderer Seiten setzt du als Link ins Material ([Titel](https://…))." };
        videos.push({ id: y.id, ...(y.start ? { start: y.start } : {}), ...(v.titel ? { title: v.titel } : {}) });
      }
    }
    // Infokästen davor
    let before = null;
    if (x.infokaesten_davor != null) {
      try { before = editBoxes(x.infokaesten_davor, "vor Aufgabe " + n); } catch (e) { return { error: String(e.message || e) }; }
    }
    // Checkliste und Musterlösung
    const type = (answer && answer.type) || (s ? s.type : "text");
    let points = null, solution = null;
    if (x.checkliste != null) {
      if (!revCheckType(type)) notes.push("Zu Aufgabe " + n + " (" + REV_TYPE_NAME[type] + ") gibt es keine Checkliste – ich habe sie weggelassen.");
      else {
        const ck = fbCheckPoints(x.checkliste, where);
        if (ck.errors.length) return { error: ck.errors[0] };
        if (ck.points.length > revCkMax(type)) return { error: where + "Eine Argumentationswippe hat höchstens " + REV_WIPPE_POINTS + " eigene Punkte (die drei festen Punkte des Feibeitsblatts kommen dazu)." };
        points = ck.points;
      }
    }
    if (x.musterloesung != null) {
      if (!revSolType(type)) notes.push("Zu Aufgabe " + n + " (" + REV_TYPE_NAME[type] + ") gibt es keine Musterlösung – ich habe sie weggelassen.");
      else {
        const ms = fbModelSolution(x.musterloesung, where);
        if (ms.errors.length) return { error: ms.errors[0] };
        solution = ms.text;
      }
    }
    tasks.push({ from: s ? s.tid : null, text: fixed ? null : text, material: fixed ? null : material, answer, images, files: pdfs, videos, before, points, solution });
  }
  // Grenzen über das ganze Blatt (wirksame Listen: angegeben oder – bei bisherigen Aufgaben – unverändert)
  const eff = tasks.map((t) => {
    const s = t.from ? d.tasks.find((x) => x.tid === t.from) : null;
    return { s, type: (t.answer && t.answer.type) || (s ? s.type : "text"), images: t.images || (s && s.images) || [], files: t.files || (s && s.files) || [], before: t.before || (s && s.before) || [] };
  });
  const photos = eff.filter((e) => e.type === "photo").length;
  if (photos > EDIT_PHOTO_TASKS) return { error: "Höchstens " + EDIT_PHOTO_TASKS + " Aufgaben mit der Antwortart Foto je Feibeitsblatt (die neue Fassung hätte " + photos + ")." };
  const nImg = eff.reduce((k, e) => k + e.images.length, 0);
  if (nImg > FB_MEDIA.imagesPerSheet) return { error: "Höchstens " + FB_MEDIA.imagesPerSheet + " Bilder je Feibeitsblatt (die neue Fassung hätte " + nImg + ")." };
  // ein Bild bzw. eine PDF-Datei des Blattes gehört zu genau einer Aufgabe (wie im Feibeitsblatt); Dateien einer Sitzung werden je Stelle neu hochgeladen
  const owner = new Map();
  for (const [j, e] of eff.entries()) {
    for (const id of [...e.images.map((m) => m.id), ...e.files.map((f) => f.id)].filter(Boolean)) {
      if (owner.has(id)) {
        const k = owner.get(id), sk = eff[k].s, kept = (k2) => sk && !tasks[k2].images && !tasks[k2].files;
        return { error: "Das Bild bzw. die PDF-Datei " + id + " steht bei Aufgabe " + (k + 1) + " und " + (j + 1) + " der neuen Fassung" +
          (kept(k) ? " (bei Aufgabe " + (k + 1) + " unverändert aus der bisherigen Aufgabe " + sk.n + " – gib dort bilder bzw. pdfs ohne sie an)" : "") + ". Jede Datei des Blattes gehört zu genau einer Aufgabe." };
      }
      owner.set(id, j);
    }
  }
  let after = null;
  if (a.infokaesten_ende != null) {
    try { after = editBoxes(a.infokaesten_ende, "nach der letzten Aufgabe"); } catch (e) { return { error: String(e.message || e) }; }
  }
  const boxN = eff.reduce((k, e) => k + e.before.length, 0) + (after || d.after || []).length;
  if (boxN > FB_BOX.perSheet) return { error: "Höchstens " + FB_BOX.perSheet + " Infokästen je Feibeitsblatt (die neue Fassung hätte " + boxN + ")." };
  const part = fbSolutionPart(a.sachlage, a.fachbegriffe);
  if (part.errors.length) return { error: part.errors[0] };
  const title = typeof a.titel === "string" ? a.titel : null;
  if (title != null && !title.trim()) return { error: "Der titel darf nicht leer sein – lass ihn weg, wenn er bleibt." };
  if (title != null && title.trim().length > EDIT.title) return { error: "Der titel ist zu lang (höchstens " + EDIT.title + " Zeichen)." };
  if (iuLost.length) notes.push("Achtung: In " + iuLost.join(", ") + " geht kursiver bzw. unterstrichener Text verloren (das kann hier nur **fett** und Links) – die Lehrkraft sieht das beim Prüfen.");
  if (teacherOnly.size) notes.push("Achtung: " + [...teacherOnly].map((x) => "„" + x + "“").join(", ") + (teacherOnly.size === 1 ? " liegt" : " liegen") + " bei „Nur für die Lehrkraft“ – im Feibeitsblatt sehen sie alle Schüler:innen mit dem Code. Nie Lösungen oder Vorlesetexte einbauen.");
  if (pending.size) notes.push([...pending].map((x) => "„" + x + "“").join(", ") + (pending.size === 1 ? " wird" : " werden") + " noch als PDF gedruckt – die Lehrkraft kann erst veröffentlichen, wenn der Druck fertig ist.");
  return { raw: { kind: "edit", lesson, summary: typeof a.aenderungen === "string" ? a.aenderungen : "", title, tasks, after,
    sachlage: typeof a.sachlage === "string" ? a.sachlage : null, terms: Array.isArray(a.fachbegriffe) ? a.fachbegriffe : null }, notes };
}
// Infokästen von Claude (titel, text, farbe) → [{title, text, color}] (wirft mit einer Meldung für Claude)
function editBoxes(list, where) {
  if (!Array.isArray(list)) throw new Error("Infokästen " + where + ": Das muss eine Liste sein.");
  if (list.length > FB_BOX.perSheet) throw new Error("Höchstens " + FB_BOX.perSheet + " Infokästen je Feibeitsblatt.");
  return fbBoxes(list, { fromAi: true }, where).map((b) => {
    if (b.text && fbParagraphs(b.text, { chars: FB_BOX.text }).cut) throw new Error("Infokasten " + where + ": Der Text ist zu lang (höchstens " + FB_BOX.text + " Zeichen; Link-Adressen zählen nicht).");
    return { title: b.title, text: b.text, color: b.color || "" };
  });
}

/* Nach dem Bereinigen (cleanEditResult): fehlende Checklisten sind ein Fehler, fehlende Musterlösungen und allgemeine Punkte nur ein Hinweis → {error} | {notes} */
export function revEditComplete(d, res) {
  const diff = revEditDiff(d, res), notes = [];
  if (!diff.any) return { error: "Die neue Fassung gleicht dem bisherigen Blatt – es gibt nichts zu veröffentlichen. Ändere, was die Lehrkraft wünscht, und speichere erneut." };
  const noCk = [], noSol = [], vague = [];
  diff.tasks.forEach((t, j) => {
    const x = res.tasks[j];
    if (t.content && revNeedsPoints(t.type) && !(x.points && x.points.length)) noCk.push(t.n);
    if (t.content && revSolType(t.type) && !x.solution) noSol.push(t.n);
    for (const p of x.points || []) if (revVague(p)) vague.push("„" + p + "“ (Aufgabe " + t.n + ")");
  });
  if (noCk.length) return { error: "Zu " + editListOf(noCk) + " der neuen Fassung fehlt die checkliste – jede neue oder inhaltlich geänderte Text- und Tabellenaufgabe braucht 1 bis 6 konkrete Punkte " +
    "(ohne sie gibt es dort kein KI-Feedback). Passt die bisherige Checkliste weiter, übernimm sie." };
  if (noSol.length) notes.push("Zu " + editListOf(noSol) + " fehlt noch eine Musterlösung.");
  if (vague.length) notes.push("Diese Punkte klingen allgemein: " + vague.slice(0, 6).join(", ") + (vague.length > 6 ? " …" : "") + " – mach sie konkreter (mit den erwarteten Inhalten), falls möglich, und speichere erneut.");
  return { notes, diff };
}

/* Antwort an Claude: was sich ändert */
export function revEditSummary(d, res, diff) {
  const neu = diff.tasks.filter((t) => t.status === "neu").map((t) => t.n), changed = diff.tasks.filter((t) => t.status === "geändert").map((t) => t.n);
  const moved = diff.tasks.filter((t) => t.moved).map((t) => t.n), typed = diff.tasks.filter((t) => t.answerChanged);
  const parts = [count(res.tasks.length, "Aufgabe", "Aufgaben")];
  if (neu.length) parts.push("neu: " + neu.join(", "));
  if (changed.length) parts.push("geändert: " + changed.join(", "));
  if (moved.length) parts.push("verschoben: " + moved.join(", "));
  if (diff.removed.length) parts.push("entfernt: bisherige " + diff.removed.map((t) => t.n).join(", "));
  if (diff.titleChanged) parts.push("neuer Titel „" + res.title + "“");
  if (diff.afterChanged) parts.push("Infokästen am Ende geändert");
  const conf = revEditConfirm(d, res, diff);
  let s = "Neue Fassung gespeichert (" + parts.join("; ") + ").";
  if (conf.ck.length || conf.sol.length) s += " Die Lehrkraft bestätigt beim Prüfen die Checkliste zu " + (conf.ck.length ? editListOf(conf.ck) : "keiner Aufgabe") + " und die Musterlösung zu " + (conf.sol.length ? editListOf(conf.sol) : "keiner Aufgabe") + ".";
  if (d.subs && (diff.removed.length || typed.length)) {
    const what = [diff.removed.length ? "zu " + (diff.removed.length === 1 ? "der entfernten Aufgabe" : "den entfernten Aufgaben") : "",
      typed.length ? "zu Aufgaben mit geänderter Antwortart (" + typed.map((t) => "Aufgabe " + t.n + ": " + answerName(snapAnswer(d.tasks[t.from - 1])) + " → " + answerName(res.tasks[t.n - 1].answer)).join(", ") + ")" : ""].filter(Boolean);
    s += " Es gibt schon " + count(d.subs, "Abgabe", "Abgaben") + ": Antworten " + what.join(" und ") + " sieht die Lehrkraft danach als „Frühere Antworten“.";
  }
  return s + " Die Lehrkraft prüft jede Änderung in Unterricks („Mit Claude“ beim Feibeitsblatt) und veröffentlicht sie live – vorher ändert sich im Feibeitsblatt nichts.";
}

/* ---------- Connector ---------- */
// save_feibeitsblatt_edit → {text, structured} | {error}; r = Überarbeitung (getRevision), db für die Dateien einer Sitzung
export async function saveEditFromClaude(db, r, args, now) {
  if (r.status === "requested") return { error: "Die Lehrkraft hat das Blatt noch nicht freigegeben – bitte sie, in Unterricks auf „Blatt für Claude freigeben“ zu klicken, lies es danach mit get_feibeitsblatt_revision und speichere dann." };
  if (r.data.mode !== "edit") return { error: "Diese Überarbeitung gilt nur Checkliste und Lösungsteil – speichere mit save_feibeitsblatt_revision. Soll das Blatt selbst geändert werden, bitte die Lehrkraft, in Unterricks „Blatt ändern“ zu wählen." };
  const a = args && typeof args === "object" ? args : {};
  const lessonId = typeof a.lesson_id === "string" && a.lesson_id ? a.lesson_id : r.data.lesson || null;
  const usesFiles = (Array.isArray(a.aufgaben) ? a.aufgaben : []).some((t) => t && [...(Array.isArray(t.bilder) ? t.bilder : []), ...(Array.isArray(t.pdfs) ? t.pdfs : [])].some((m) => m && typeof m.file_id === "string"));
  let files = null;
  if (usesFiles && lessonId) {
    let l;
    try { l = await getLesson(db, lessonId); } catch (e) { return { error: "lesson_id: " + e.message }; }
    if (l.subject === GS_SUBJECT) return { error: "lesson_id: In der Grundschule gibt es keine Feibeitsblätter." };
    files = new Map((((await db.prepare("SELECT id, area, kind, name, mime, size, html, html_at, pdf_at, status, source, cards, notes_of FROM files WHERE lesson_id=?1").bind(l.id).all()).results) || []).map((f) => [f.id, f]));
  }
  const v = revEditCheck(a, r.data, files, lessonId);
  if (v.error) return { error: v.error };
  const res = cleanEditResult({ ...v.raw, at: now }, r.data);
  if (!res) return { error: "Die neue Fassung ließ sich nicht übernehmen – prüfe aufgaben (bisherige mit bisher, neue mit text)." };
  const done = revEditComplete(r.data, res);
  if (done.error) return { error: done.error };
  const json = JSON.stringify(res);
  if (json.length > EDIT.resultBytes) return { error: "Die neue Fassung ist zu groß zum Speichern – kürze Material oder Infokästen." };
  await db.prepare("UPDATE fb_revisions SET result=?2, status='proposed', updated_at=?3 WHERE id=?1 AND status IN ('open','proposed')").bind(r.id, json, now).run();
  return { text: revEditSummary(r.data, res, done.diff) + v.notes.concat(done.notes).map((x) => " " + x).join(""), structured: { revision_id: r.id, status: "proposed", tasks: res.tasks.length, removed: done.diff.removed.length } };
}

/* request_feibeitsblatt_edit: Wunsch aus dem Planungschat → Überarbeitung „requested“ (das Blatt muss mit der Sitzung verknüpft sein) */
export const REQUEST_DATA = (code, title, wish, lesson) => ({ v: 1, code, title, wish, mode: "edit", lesson });
export function cleanRequestData(raw) {
  if (!raw || typeof raw !== "object") return null;
  const code = normalizeCode(typeof raw.code === "string" ? raw.code : "");
  if (!isValidCode(code)) return null;
  return { code, title: String(raw.title || "").slice(0, REV.title) || "Feibeitsblatt", wish: fbCleanBlock(typeof raw.wish === "string" ? raw.wish : "").slice(0, REV.wish).trim(),
    mode: "edit", lesson: typeof raw.lesson === "string" && /^[a-f0-9]{16}$/.test(raw.lesson) ? raw.lesson : null };
}
export async function requestEditFromClaude(db, l, args, now) {
  const code = normalizeCode(String((args && args.code) || ""));
  if (!isValidCode(code)) return { error: "Das ist kein gültiger Feibeitsblatt-Code (6 Zeichen, z. B. AEH-4VY) – nimm ihn aus get_lesson, nie erfinden." };
  const wish = fbCleanBlock(typeof (args && args.wunsch) === "string" ? args.wunsch : "").trim();
  if (!wish) return { error: "wunsch fehlt – beschreibe kurz, was am Blatt geändert werden soll (so, wie die Lehrkraft es wünscht)." };
  if (wish.length > REV.wish) return { error: "Der wunsch ist zu lang (höchstens " + REV.wish + " Zeichen)." };
  const sheet = await db.prepare("SELECT title FROM fb_sheets WHERE lesson_id=?1 AND code=?2").bind(l.id, code).first();
  if (!sheet) return { error: "Das Feibeitsblatt " + formatCode(code) + " ist nicht mit dieser Sitzung verknüpft – nimm den Code aus get_lesson (Abschnitt „Feibeitsblätter“). Ein Blatt einer früheren Sitzung verknüpfst du vorher mit link_feibeitsblatt." };
  const id = randomId(8);
  await db.batch([
    // ein noch offener Wunsch zu diesem Blatt wird ersetzt (eine schon freigegebene Überarbeitung bleibt, bis die Lehrkraft sie verwirft)
    db.prepare("DELETE FROM fb_revisions WHERE code=?1 AND status='requested'").bind(code),
    db.prepare("INSERT INTO fb_revisions(id, code, data, result, status, created_at, updated_at) VALUES(?1, ?2, ?3, NULL, 'requested', ?4, ?4)")
      .bind(id, code, JSON.stringify(REQUEST_DATA(code, sheet.title, wish, l.id)), now),
  ]);
  return { text: "Die Lehrkraft muss das Blatt „" + sheet.title + "“ (" + formatCode(code) + ") erst für dich freigeben: In Unterricks steht in dieser Sitzung beim Feibeitsblatt der Knopf „Blatt für Claude freigeben“ " +
    "(dafür braucht ihr Browser die Verbindung zu Feibeitsblatt). Sag ihr das. Sobald sie geklickt hat, liest du das Blatt mit get_feibeitsblatt_revision (revision_id \"" + id + "\"), änderst es nach dem Wunsch " +
    "und speicherst die neue Fassung mit save_feibeitsblatt_edit. Veröffentlicht wird erst, wenn die Lehrkraft die Änderungen in Unterricks geprüft hat.",
    structured: { revision_id: id, code: formatCode(code), status: "requested" } };
}
export const REQUESTED_TEXT = (r) => "Die Lehrkraft hat das Blatt „" + r.request.title + "“ (" + formatCode(r.code) + ") noch nicht für dich freigegeben. Bitte sie, in Unterricks in der Sitzung beim Feibeitsblatt auf " +
  "„Blatt für Claude freigeben“ zu klicken, und lies es danach erneut mit get_feibeitsblatt_revision (revision_id \"" + r.id + "\").";

/* get_lesson (Gymnasium): Hinweis, wie Claude ein Feibeitsblatt dieser Sitzung ändert, und der Stand offener Überarbeitungen (je Blatt die jüngste) */
export async function editSection(db, sheets) {
  const codes = [...new Set((sheets || []).map((s) => s.code))].slice(0, 40);
  if (!codes.length) return [];
  const rows = (await db.prepare("SELECT id, code, status, data FROM fb_revisions WHERE status IN ('requested','open','proposed') AND code IN (" + codes.map((_, i) => "?" + (i + 1)).join(",") +
    ") ORDER BY created_at DESC").bind(...codes).all()).results || [];
  const out = ["", "## Feibeitsblätter dieser Sitzung ändern",
    "Soll ein Feibeitsblatt dieser Sitzung geändert werden (Aufgaben umformulieren, umstellen, ergänzen oder entfernen, Material, Antwortart, Infokästen, Videos, Bilder – wie das Live-Bearbeiten im " +
    "Feibeitsblatt), frag nach Rücksprache mit der Lehrkraft mit request_feibeitsblatt_edit die Freigabe an. Checkliste und Musterlösungen allein überarbeitet die Lehrkraft beim Blatt mit „Checkliste und Musterlösungen mit Claude“."];
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.code)) continue;
    seen.add(r.code);
    let d = null; try { d = JSON.parse(r.data); } catch { d = null; }
    const title = (sheets.find((s) => s.code === r.code) || {}).title || "", edit = r.status === "requested" || (d && d.mode === "edit");
    out.push("- „" + title + "“ (" + formatCode(r.code) + "): Überarbeitung " + r.id + " (" + (edit ? "Blatt ändern" : "Checkliste und Musterlösungen") + ") – " +
      (r.status === "requested" ? "wartet auf die Freigabe der Lehrkraft („Blatt für Claude freigeben“ in Unterricks)" : r.status === "open" ? "freigegeben, noch ohne Vorschlag – lies sie mit get_feibeitsblatt_revision" :
        "Vorschlag gespeichert, die Lehrkraft prüft ihn"));
  }
  return out;
}
