// selbstlernview.js – Schüleransicht einer Selbstlern-Phase (Nachtrag 29 der Lehrkraft vom 15.11.2026, Teil B; nur Gymnasium ab Jahrgang 7 mit iPads).
// Ganz oben (immer) der orange Kasten: Die Lehrkraft kann nicht da sein, deshalb gibt es einen Selbstlern-Unterricht (samt dem Satz von Claude), darunter der
// Ablaufplan. Die Folien der Leitpräsentation stehen über dem Auftrag ihrer Station (Umbau 4.H5; ohne Zuordnung die ganze Präsentation zwischen Kasten und
// Ablaufplan). Gibt es Fallbeispiele, fragt die Seite vor der ersten betroffenen Station und zeigt danach nur den eigenen Weg. Die Stationen in ihrer Reihenfolge mit Arbeitsauftrag, Minuten und ihrem Element – Präsentation zum Durchklicken (Folienfenster, die Folien
// entstehen im Browser aus der PDF), Feibeitsblatt (Code kopieren und öffnen), Erklär-Chatbot (die Schülerin bzw. der Schüler erklärt, der Chatbot fragt
// kritisch nach), YouTube-Video (erst nach einem Klick eingebettet, wie im Feibeitsblatt), Escape-Room, Material oder ein Arbeitsauftrag. Abhaken nur auf
// diesem Gerät (localStorage, nichts Persönliches). Hausaufgabe, weiteres Material und die KI-Begriffshilfe ganz unten hängt app.js an.
// Nie innerHTML mit fremden Daten: alles per h() bzw. textContent; Videos nur aus der geprüften Kennung (cleanVideo) auf festen Adressen.
import { h, clear, store, icon, busy, apiUrl, downloadUrl, downloadBlob } from "./ui.js";
import { fmtDayBerlin, fmtClockBerlin } from "./shared.js";
import { renderMarkdown } from "./markdown.js";
import { slideViewer } from "./slideviewer.js";
import { lazy, lazyWorker } from "./update.js";
import { YT_CONSENT, youtubeUrl, youtubeEmbedUrl, fmtVideoStart, cleanVideo, EXPLAIN_BOT_LIMITS, MEDIA_AI_NOTE, isMediaMime, MEDIA_LINK_TTL_MS, selbstlernTitle, CASE_QUESTION, casesOf, stationsFor, slidesByStation } from "./selbstlern.js";

export const SLV_TEXT = {
  planH: "Ablaufplan",
  planHint: "Bearbeite die Stationen der Reihe nach. Hast du eine Station geschafft, hake sie ab – das merkt sich nur dieses Gerät.",
  ytLoad: "Video von YouTube laden",
  ytOpen: "Video in neuem Tab öffnen",
  botIntro: "Du erklärst, der Chatbot hört zu und fragt kritisch nach – er erklärt nichts selbst. So merkst du, ob du es wirklich verstanden hast.",
  botUse: "Erklär-Chatbot nutzen",
  botNoAi: "Möchtest du keine KI nutzen? Dann schreib deine Erklärung in dein Heft – so schaffst du die Station auch ohne Chatbot.",
  botLabel: "Deine Erklärung",
  botPlaceholder: "Erkläre in eigenen Worten …",
  botSend: "Senden",
  botFinish: "Gespräch beenden und Rückmeldung bekommen",
  botAgain: "Neues Gespräch beginnen",
  botDone: "Das Gespräch ist beendet. Du kannst die Station jetzt abhaken – oder ein neues Gespräch beginnen.",
  botThinking: "Der Chatbot denkt nach …",
  botHint: "KI-Antworten können falsch sein. Gib keine persönlichen Daten ein (z. B. Namen, Adresse, Gesundheit). ",
  revoke: "Einwilligung zurücknehmen",
  presLoading: (name) => "Die Präsentation „" + name + "“ wird geladen …",
  presFail: "Die Präsentation ließ sich hier nicht anzeigen.",
  presRetry: "Erneut versuchen",
  presDownload: "Präsentation herunterladen",
  missing: "Das Material zu dieser Station ist gerade nicht verfügbar. Mach mit der nächsten Station weiter und schau später noch einmal nach.",
  printed: "Das Material zu dieser Station bekommst du ausgedruckt.",
  fbPending: "Dieses Feibeitsblatt legt deine Lehrkraft noch an. Mach mit der nächsten Station weiter und schau später noch einmal nach.",
  escPending: "Das Finale des Escape-Rooms (Feibeitsblatt) richtet deine Lehrkraft noch ein – die Stationen kannst du schon spielen.",
  // Leitpräsentation und Erklärmedien (Nachtrag 75)
  guideH: "Schritt für Schritt durch die Stunde",
  guideHint: "Klicke dich der Reihe nach durch. Die Präsentation sagt dir, wann du was bearbeitest – danach kommst du hierher zurück und klickst weiter. Wie weit du bist, merkt sich dieses Gerät.",
  guideTitle: "Präsentation für diese Stunde",
  guideDownload: "Präsentation herunterladen",
  locked: (n) => "Dieses Feibeitsblatt erscheint, sobald dich die Präsentation oben dorthin schickt (Folie " + n + ").",
  unlocked: (title, nr) => "Neu freigeschaltet: Feibeitsblatt „" + title + "“" + (nr ? " bei Station " + nr : "") + ".",
  // Folien an ihrer Station und Fallbeispiele (Umbau 4.H5)
  stationSlides: "Folien der Station",
  stationLoading: "Die Folien werden geladen …",
  stationDownload: "Folien dieser Station herunterladen",
  stationDownloadFail: "Die Folien dieser Station ließen sich nicht einzeln herunterladen. Du kannst stattdessen die ganze Präsentation herunterladen.",
  wholeDownload: "Ganze Präsentation herunterladen",
  caseFirst: "Wähle zuerst aus, dann geht es weiter.",
  caseYours: (name) => "Dein Fallbeispiel: " + name + " – ",
  caseChange: "ändern",
  guideFailOpen: "Weil die Präsentation hier nicht angezeigt werden kann, sind alle Feibeitsblätter schon freigeschaltet.",
  mediaMissing: "Das Erklärvideo bzw. der Erklär-Podcast fehlt noch. Mach mit der nächsten Station weiter und schau später noch einmal nach.",
  mediaFail: "Das Erklärvideo bzw. der Erklär-Podcast ließ sich gerade nicht laden. Lade die Seite neu oder mach mit der nächsten Station weiter.",
  escHint: "Sechs Stationen: erst die Bibliothek lesen (Notizen machen!), dann das Rätsel lösen. Am Ende führt dich ein Tunnel ins Feibeitsblatt, wo du abgibst. Neu laden kostet deinen Fortschritt – speichere zwischendurch deinen Zwischenstand.",
};
const DONE_KEY = (id) => "u.sl." + id;
export const SLV_KEEP_DAYS = 60;   // Häkchen bleiben so lange auf dem Gerät (app.js räumt ältere weg)
const MAX_PDF_BYTES = 40 * 1024 * 1024, SLIDE_WIDTH = 1600;

/* Häkchen der Stationen: nur auf diesem Gerät, je Sitzung; die Kennungen der Stationen ändern sich mit jedem Speichern der Selbstlern-Phase */
export function readDone(lessonId, ids, keep = store) {
  let raw = null;
  try { raw = JSON.parse(keep.get(DONE_KEY(lessonId)) || "null"); } catch {}
  const list = raw && Array.isArray(raw.done) ? raw.done : [];
  return new Set(list.filter((x) => typeof x === "string" && ids.includes(x)));
}
function writeDone(lessonId, set, keep = store) { keep.set(DONE_KEY(lessonId), JSON.stringify({ at: Date.now(), done: [...set] })); }
/* Fortschritt in der Leitpräsentation (Nachtrag 75): nur auf diesem Gerät – bis zu welcher Folie geklickt (seen) und wo zuletzt (n); eine neu hochgeladene
   Leitpräsentation (andere Datei) beginnt von vorn. app.js räumt „u.sl.…“ nach SLV_KEEP_DAYS weg. */
const GUIDE_KEY = (id) => "u.sl.g." + id;
export function readGuide(lessonId, fileId, keep = store) {
  let raw = null;
  try { raw = JSON.parse(keep.get(GUIDE_KEY(lessonId)) || "null"); } catch {}
  const ok = raw && raw.file === fileId, int = (v) => (Number.isInteger(v) && v >= 1 && v <= 1000 ? v : 1);
  return { seen: ok ? int(raw.seen) : 1, n: ok ? int(raw.n) : 1 };
}
function writeGuide(lessonId, fileId, seen, n, keep = store) { keep.set(GUIDE_KEY(lessonId), JSON.stringify({ at: Date.now(), file: fileId, seen, n })); }

/* ---------- Fallbeispiele (Umbau 4.H5, E56) ----------
 * Frage vor der ersten Station mit fallbeispiel; die Wahl bleibt nur auf dem Gerät („u.sl.f.…“, app.js räumt sie wie die Häkchen auf). stations = Stationen bzw. Schritte
 * mit fallbeispiel. Auch für die Ansicht der Jahrgänge 5 und 6 (app.js).
 * → {el (null ohne Fallbeispiele), head (gemeinsame Stationen vor der Frage), tail() (danach, vor der Wahl leer), way() (alle sichtbaren), open() (noch keine Wahl), pick() (Name | null)} */
const CASE_KEY = (id) => "u.sl.f." + id;
export function casePicker({ lessonId, stations, frage, keep = store, onPick }) {
  const names = casesOf(stations), at = names.length ? stations.findIndex((s) => s.fallbeispiel) : stations.length;
  let pick = null, asking = false;
  try { const v = JSON.parse(keep.get(CASE_KEY(lessonId)) || "null"); if (v && names.includes(v.fall)) pick = v.fall; } catch {}
  const head = stations.slice(0, at), tail = () => (pick ? stationsFor(stations.slice(at), pick) : []);
  const out = { el: null, head, tail, way: () => [...head, ...tail()], open: () => names.length > 0 && !pick, pick: () => pick };
  if (!names.length) return out;
  const paint = (focus) => {
    clear(out.el);
    if (pick && !asking) {
      const change = h("button", { class: "linkbtn", type: "button", "aria-label": "Fallbeispiel ändern", onclick: () => { asking = true; paint(true); } }, SLV_TEXT.caseChange);
      out.el.append(h("p", { class: "slv-case", id: "slv-ask-h", tabindex: "-1" }, SLV_TEXT.caseYours(pick), change));
      if (focus) out.el.firstChild.focus();
      return;
    }
    const buttons = names.map((n) => h("button", { class: "btn", type: "button", "aria-pressed": String(n === pick), onclick: () => {
      const changed = n !== pick;
      pick = n; asking = false;
      keep.set(CASE_KEY(lessonId), JSON.stringify({ at: Date.now(), fall: n }));
      if (changed) onPick();
      paint(true);
    } }, n));
    out.el.append(h("h3", { id: "slv-ask-h", text: frage || CASE_QUESTION }), h("div", { class: "row" }, buttons), pick ? null : h("p", { class: "slv-case", text: SLV_TEXT.caseFirst }));
    if (focus) (buttons[names.indexOf(pick)] || buttons[0]).focus();
  };
  out.el = h("div", { class: "slv-ask", role: "group", "aria-labelledby": "slv-ask-h" });
  paint(false);
  return out;
}

/* Dateien und Codes der Stationen, die nicht auf dem Weg liegen (und an keiner sichtbaren Station stehen) */
export function offWay(stations, way) {
  const refs = (list) => list.flatMap((s) => [s.fileId, s.code]).filter(Boolean), shown = new Set(refs(way));
  return refs(stations).filter((x) => !shown.has(x));
}

/* Fokus erst nach einer Antwort setzen – aber nie, wenn die Person ihn inzwischen woandershin bewegt hat */
const focusIfIdle = (el, ...also) => { const a = document.activeElement; if (el && el.isConnected && (!a || a === document.body || !a.isConnected || also.includes(a))) el.focus(); };
const whenText = (ms) => fmtDayBerlin(ms) + ", " + fmtClockBerlin(ms) + " Uhr";

/* ---------- PDF.js: Folien der Präsentation im Browser (wie die Folienbilder der Lehrkraft, presenter.js) ---------- */
let pdfjsP = null;
function pdfjs() {
  // der Worker der Bibliothek kommt aus demselben Stand wie dieses Modul (/v/<Stand>/vendor/, S24)
  if (!pdfjsP) pdfjsP = lazy(import("/vendor/pdf.min.mjs")).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href; return m; });
  return pdfjsP;
}
async function pdfSlides(bytes) {
  const lib = await pdfjs();
  const doc = await lazyWorker(lib.getDocument({ data: bytes, isEvalSupported: false }).promise);
  const done = new Map(), urls = [];
  return {
    total: doc.numPages,
    async page(n) {
      if (done.has(n)) return done.get(n);
      const p = (async () => {
        const page = await doc.getPage(n);
        const v1 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: Math.min(SLIDE_WIDTH / v1.width, SLIDE_WIDTH / v1.height, 3) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext("2d", { alpha: false });
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        page.cleanup();
        const blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Folie " + n + " ließ sich nicht anzeigen."))), "image/jpeg", 0.88));
        const url = URL.createObjectURL(blob); urls.push(url);
        canvas.width = canvas.height = 0;
        return { n, url, w: Math.round(vp.width), h: Math.round(vp.height) };
      })();
      done.set(n, p);
      p.catch(() => done.delete(n));
      return p;
    },
    destroy() { for (const u of urls) URL.revokeObjectURL(u); urls.length = 0; done.clear(); try { doc.destroy(); } catch {} },
  };
}

/* o = { lessonId, d (Antwort von GET /api/student/lessons/:id), sapi(method, path, opts), now() (Uhr des Servers), onLeave(fn),
         consent: { ok(), ask(opener, after), revoke() } (gemeinsame Einwilligung für Erklär-Chatbot und KI-Begriffshilfe),
         fileRow(file) → Zeile mit „Herunterladen“ (wie im Material), sheetRow(sheet) → Zeile „Code kopieren und Feibeitsblatt öffnen“ }
   → { sections: [Kasten, (Leitpräsentation ohne Zuordnung), Ablaufplan], repaint() (Einwilligung bzw. Zeit geändert), update(d) (neu geladene Daten) } */
export function selbstlernView(o) {
  let d = o.d;
  const sl = d.selbstlern, stations = sl.stationen || [], ids = stations.map((s) => s.id).filter(Boolean);
  const done = readDone(o.lessonId, ids, o.store);
  let bots = [], cleanup = [];   // cleanup: [{el, fn}] – was in el läuft, endet mit der Seite bzw. wenn die Station verschwindet
  o.onLeave(() => { for (const x of cleanup.splice(0)) { try { x.fn(); } catch {} } });

  // 0) Leitpräsentation (Nachtrag 75): Feibeitsblätter erscheinen erst ab der Folie, die erstmals ihre Bearbeitung anweist (locks: {CODE: Folie}, vom Server)
  const gFile = sl.guide && typeof sl.guide.fileId === "string" ? (d.files || []).find((x) => x.id === sl.guide.fileId && x.kind === "file") || null : null;
  const locks = gFile && sl.guide.locks && typeof sl.guide.locks === "object" ? sl.guide.locks : {};
  const folien = gFile && sl.guide.folien ? sl.guide.folien : null;   // Umbau 4.H5: die Folien stehen an ihren Stationen
  const gp = gFile ? readGuide(o.lessonId, gFile.id, o.store) : { seen: 1, n: 1 };
  let seen = gp.seen, openAll = false;
  const lockAt = (code) => (!openAll && typeof code === "string" && Number.isInteger(locks[code]) && locks[code] > seen ? locks[code] : 0);
  let lockedEls = [];   // {code, at, slot, make, title, nr}
  const unlockSay = h("p", { class: "sr-only", role: "status" });
  function unlockUpTo() {
    const fresh = [];
    for (const x of lockedEls.slice()) {
      if (lockAt(x.code)) continue;
      lockedEls.splice(lockedEls.indexOf(x), 1);
      clear(x.slot).append(x.make()); x.slot.classList.add("slv-new"); fresh.push(x);
    }
    if (fresh.length) { unlockSay.textContent = fresh.map((x) => SLV_TEXT.unlocked(x.title, x.nr)).join(" "); if (o.onUnlock) o.onUnlock(); }
  }
  const guideSec = gFile && !folien ? h("section", { class: "card slv-guide", "aria-labelledby": "slv-guide-h" }, h("h2", { id: "slv-guide-h", text: SLV_TEXT.guideH }),
    h("p", { class: "hint slv-guidehint", text: SLV_TEXT.guideHint }),
    pdfBox(gFile, { title: SLV_TEXT.guideTitle, headTag: "h3", headId: "slv-guide-sv-h", downloadText: SLV_TEXT.guideDownload, start: gp.n,
      onShow: (n) => { if (n > seen) { seen = n; unlockUpTo(); } writeGuide(o.lessonId, gFile.id, seen, n, o.store); },
      // lässt sich die Präsentation hier nicht zeigen, ist nichts mehr gesperrt (lieber zu früh als nie)
      onFail: (box) => { if (openAll) return; openAll = true; unlockUpTo(); box.append(h("p", { class: "slv-note", text: SLV_TEXT.guideFailOpen })); } }),
    unlockSay) : null;

  // 1) der orange Kasten ganz oben
  const intro = h("section", { class: "card slv-intro", "aria-labelledby": "slv-intro-h" },
    h("h2", { id: "slv-intro-h", text: selbstlernTitle(d.lesson.date) }),
    h("p", { class: "slv-lead", text: sl.intro }),
    sl.einleitung ? h("p", { class: "slv-einl", text: sl.einleitung }) : null);

  // 2) Ablaufplan: Stationen in der richtigen Reihenfolge
  const picker = casePicker({ lessonId: o.lessonId, stations, frage: sl.fallbeispielFrage, keep: o.store, onPick: () => { paintTail(); if (o.onUnlock) o.onUnlock(); } });
  const progress = h("p", { class: "slv-progress", role: "status" }), sum = h("span", { class: "badge" });
  const paintProgress = () => {
    const way = picker.way(), n = way.filter((s) => s.id && done.has(s.id)).length;
    progress.textContent = n === way.length && n && !picker.open() ? "Alle " + n + " Stationen erledigt – stark! Denk an die Hausaufgabe, falls noch etwas fehlt." : n + " von " + way.length + " Stationen erledigt";
  };
  // Nummern, Folien und Minuten zählen nur den eigenen Weg
  const items = (from, to) => {
    const way = picker.way(), slides = folien ? slidesByStation(folien, sl.guide.pages, way, picker.open()) : new Map();
    return way.slice(from, to).map((s, i) => stationItem({ ...s, nr: from + i + 1 }, slides.get(s.id) || []));
  };
  const near = folien && new IntersectionObserver((seenNow) => { for (const e of seenNow) if (e.isIntersecting) { near.unobserve(e.target); const go = waiting.get(e.target); waiting.delete(e.target); if (go) go(); } }, { rootMargin: "500px 0px" });
  const waiting = new Map();   // Platzhalter → Fenster anlegen
  let guideP = null;   // die Leitpräsentation einmal für alle Fenster
  cleanup.push({ el: null, fn: () => { if (near) near.disconnect(); if (guideP) guideP.then((x) => x.slides.destroy(), () => {}); } });
  const openGuide = () => (guideP ||= openPdf(gFile, true).catch((e) => { guideP = null; throw e; }));
  const head = h("ol", { class: "slv-stations" }, items(0, picker.head.length)), tail = h("ol", { class: "slv-stations" });
  const plan = h("section", { class: "card slv-plan", "aria-labelledby": "slv-plan-h" },
    h("div", { class: "slv-planhead" }, h("h2", { id: "slv-plan-h", text: SLV_TEXT.planH }), sum),
    h("p", { class: "hint slv-planhint", text: SLV_TEXT.planHint }), progress, picker.head.length ? head : null, picker.el, picker.el ? tail : null);
  paintTail();
  // Stationen hinter der Frage neu zeichnen (Fallbeispiel gewählt bzw. geändert); was in ihnen lief, endet
  function paintTail() {
    const inTail = (el) => tail.contains(el);
    for (const x of cleanup) if (inTail(x.el)) { try { x.fn(); } catch {} }
    cleanup = cleanup.filter((x) => !inTail(x.el));
    bots = bots.filter((b) => !inTail(b.box)); lockedEls = lockedEls.filter((x) => !inTail(x.slot));
    for (const el of [...waiting.keys()]) if (inTail(el)) { near.unobserve(el); waiting.delete(el); }
    clear(tail).append(...items(picker.head.length));
    tail.hidden = !tail.firstChild;
    const way = picker.way(), minutes = way.reduce((a, s) => a + (s.minuten || 0), 0);
    sum.textContent = way.length + (way.length === 1 ? " Station" : " Stationen") + (minutes ? " · ca. " + minutes + " Minuten" : "");
    paintProgress();
  }

  function stationItem(s, slides) {
    const key = "slv-st-" + s.nr, hid = key + "-h";
    const box = h("input", { type: "checkbox", id: key + "-done", checked: s.id && done.has(s.id) ? true : null, disabled: s.id ? null : true });
    const li = h("li", { class: "slv-station" + (s.id && done.has(s.id) ? " done" : ""), id: key, "aria-labelledby": hid },
      h("div", { class: "slv-head" },
        h("span", { class: "slv-num", "aria-hidden": "true", text: String(s.nr) }),
        h("div", { class: "slv-titles" },
          h("h3", { id: hid }, h("span", { class: "sr-only", text: "Station " + s.nr + ": " }), s.titel),
          h("div", { class: "slv-meta" }, h("span", { class: "badge slv-typ", text: s.label }), s.minuten ? h("span", { class: "badge", text: "ca. " + s.minuten + " Minuten" }) : null))),
      slides.length ? stationSlides(s, slides) : null,
      s.anleitung ? h("div", { class: "slv-task" }, renderMarkdown(s.anleitung)) : null,
      element(s),
      h("label", { class: "checkrow slv-done", for: key + "-done" }, box, h("span", { text: "Station " + s.nr + " erledigt" })));
    box.addEventListener("change", () => {
      if (!s.id) return;
      if (box.checked) done.add(s.id); else done.delete(s.id);
      writeDone(o.lessonId, done, o.store);
      li.classList.toggle("done", box.checked);
      paintProgress();
    });
    return li;
  }

  function element(s) {
    if (s.typ === "praesentation") return presentation(s);
    if (s.typ === "video") return video(s);
    if (s.typ === "erklaer_chatbot") return explainBot(s);
    if (s.typ === "feibeitsblatt") {
      if (!s.code) return h("p", { class: "slv-note", text: SLV_TEXT.fbPending });
      const sheet = (d.sheets || []).find((x) => x.code === s.code) || { code: s.code, title: s.titel };
      const make = () => h("div", { class: "list slv-el" }, o.sheetRow(sheet)), at = lockAt(s.code);
      if (!at) return make();
      const slot = h("div", { class: "slv-lockslot" }, h("p", { class: "slv-note slv-locked", text: SLV_TEXT.locked(at) }));
      lockedEls.push({ code: s.code, at, slot, make, title: sheet.title || s.titel, nr: s.nr });
      return slot;
    }
    if (s.typ === "erklaermedium") return media(s);
    if (s.typ === "escape_room") {
      return h("div", { class: "escbox slv-el" },
        sl.escape ? h("p", { class: "slv-esc-name" }, h("strong", { text: "Escape-Room: " + sl.escape.name })) : null,
        sl.escape && sl.escape.untertitel ? h("p", { class: "small", text: sl.escape.untertitel }) : null,
        h("a", { class: "btn primary big", href: o.escapeHref || "#/schueler/escape/" + o.lessonId }, "Escape-Room starten"),
        h("p", { class: "hint", text: SLV_TEXT.escHint }),
        s.pending ? h("p", { class: "slv-note", text: SLV_TEXT.escPending }) : null);
    }
    if (s.typ === "material") {
      const f = s.fileId ? (d.files || []).find((x) => x.id === s.fileId) : null;
      return f ? h("div", { class: "list slv-el" }, o.fileRow(f)) : h("p", { class: "slv-note", text: s.fileId ? SLV_TEXT.printed : SLV_TEXT.missing });
    }
    return null;   // Arbeitsauftrag ohne eigenes Element
  }

  /* ---------- Präsentation zum Durchklicken: das Folienfenster der Schüleransicht, die Folien aus der PDF (PDF.js) ---------- */
  function presentation(s) {
    const f = s.fileId ? (d.files || []).find((x) => x.id === s.fileId && x.kind === "file") : null;
    if (!f) return h("p", { class: "slv-note", text: SLV_TEXT.missing });
    return pdfBox(f, { headTag: "h4", headId: "slv-sv-h-" + s.nr, downloadText: SLV_TEXT.presDownload });
  }
  // PDF holen und öffnen; keep = ihre Bytes behalten (PDF.js leert den Puffer, den es bekommt – für den Download bleibt das Original)
  async function openPdf(f, keep) {
    if (f.size > MAX_PDF_BYTES || f.mime !== "application/pdf") throw new Error("too_big");
    const r = await o.sapi("POST", "/api/student/files/" + f.id + "/link");
    const res = await fetch(apiUrl(r.url), { credentials: "omit" });
    if (!res.ok) throw new Error("fetch");
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { slides: await pdfSlides(keep ? bytes.slice() : bytes), bytes: keep ? bytes : null };
  }
  /* ---------- Folien einer Station (Umbau 4.H5): das Fenster entsteht erst, wenn die Station in die Nähe des Sichtbereichs kommt ---------- */
  function stationSlides(s, pages) {
    const box = h("div", { class: "slv-stslides wait" });
    waiting.set(box, () => box.append(pdfBox(gFile, { title: SLV_TEXT.stationSlides + " „" + s.titel + "“", headTag: "h4", headId: "slv-gv-h-" + s.nr, downloadText: SLV_TEXT.stationDownload, fileName: s.titel, pages, onReady: () => box.classList.remove("wait"), onFail: () => box.classList.remove("wait") })));
    near.observe(box);
    return box;
  }
  /* Folienfenster aus einer PDF (Station „Präsentation“ und Leitpräsentation): o2 = {title?, headTag, headId, downloadText, start? (erste Folie), onShow?(n), onReady?(), onFail?(wrap),
     pages? (nur diese Folien der Leitpräsentation – aus der gemeinsam geöffneten PDF)} */
  function pdfBox(f, o2) {
    const wrap = h("div", { class: "slv-el slv-pres" }), pages = o2.pages || null;
    const name = o2.title || String(f.name || "Präsentation").replace(/\.pdf$/i, "");
    const downloadAll = async () => { const r = await o.sapi("POST", "/api/student/files/" + f.id + "/link"); downloadUrl(r.url, f.name); };
    const allButton = (text) => {
      const b = h("button", { class: "btn primary", type: "button" }, icon("download"), text), msg = h("p", { class: "slv-dlmsg small", role: "status" });
      b.addEventListener("click", () => busy(b, async () => { msg.textContent = ""; try { await downloadAll(); } catch (err) { msg.textContent = err.message || "Das Herunterladen hat nicht geklappt."; } }, "Lade …"));
      return [b, msg];
    };
    let whole = null;
    const downloadPages = async () => {
      try {
        const { pickPdfBytes, pdfLib } = await lazy(import("./pdfcut.js")), { bytes } = await openGuide();
        downloadBlob(new Blob([await pickPdfBytes(bytes, pages, await pdfLib())], { type: "application/pdf" }), "Folien – " + o2.fileName.replace(/[\\/:*?"<>|]+/g, "") + ".pdf");
      } catch {
        if (!whole) { whole = allButton(SLV_TEXT.wholeDownload); wrap.append(...whole); }
        throw new Error(SLV_TEXT.stationDownloadFail);
      }
    };
    let viewer = null, slides = null, alive = true;
    cleanup.push({ el: wrap, fn: () => { alive = false; if (viewer) viewer.destroy(); if (slides) slides.destroy(); } });
    const load = async (focus) => {
      clear(wrap).append(h("p", { class: "slv-loading", role: "status" }, h("span", { class: "spin", "aria-hidden": "true" }), pages ? SLV_TEXT.stationLoading : SLV_TEXT.presLoading(name)));
      try {
        const sd = (await (pages ? openGuide() : openPdf(f, false))).slides;
        if (!alive) { if (!pages) sd.destroy(); return; }
        if (!pages) slides = sd;   // die gemeinsame PDF schließt erst das Verlassen der Seite
        const total = pages ? pages.length : sd.total, slide = async (n) => (pages ? { ...(await sd.page(pages[n - 1])), n } : sd.page(n));
        viewer = slideViewer({ total, block: 1, title: name, headTag: o2.headTag, headId: o2.headId, cls: "slideview slv-slides",
          downloadText: o2.downloadText, ...(pages ? { downloadClass: "btn small sv-dl" } : {}), onShow: o2.onShow,
          fetchSlides: async (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(await slide(n)); return { total, slides: out }; },
          download: pages ? downloadPages : downloadAll });
        clear(wrap).append(viewer.el);
        if (o2.onReady) o2.onReady();
        if (pages) viewer.el.querySelector(".sv-dl").setAttribute("aria-label", o2.downloadText + " – " + o2.fileName);   // mehrere Fenster: in der Liste der Knöpfe zu unterscheiden (WCAG 2.4.4)
        if (o2.start > 1 && o2.start <= sd.total) viewer.go(o2.start);   // Leitpräsentation: dort weiter, wo dieses Gerät zuletzt war
        if (focus) focusIfIdle(viewer.el.querySelector(".sv-frame"), focus);
      } catch (e) {
        if (!alive) return;
        const retry = h("button", { class: "btn", type: "button" }, SLV_TEXT.presRetry);
        const [dl, msg] = allButton(SLV_TEXT.presDownload);
        retry.addEventListener("click", () => load(retry));
        clear(wrap).append(h("p", { class: "slv-note", text: "„" + name + "“: " + SLV_TEXT.presFail + (e && e.message === "too_big" ? " Lade sie dir herunter, um sie durchzusehen." : "") }), h("div", { class: "row" }, retry, dl), msg);
        if (o2.onFail) o2.onFail(wrap);
        if (focus) focusIfIdle(retry, focus);
      }
    };
    load(null);
    return wrap;
  }

  /* ---------- YouTube-Video: erst nach dem Klick eingebettet (Muster des Feibeitsblatts); die Zustimmung merkt sich nichts ---------- */
  function video(s) {
    const v = cleanVideo(s.video);
    if (!v) return h("p", { class: "slv-note", text: SLV_TEXT.missing });
    const name = s.titel, noteId = "slv-vn-" + s.nr, titleText = name + (v.start ? " (ab " + fmtVideoStart(v.start) + ")" : "");
    // Name mit dem Video (sonst stünden bei mehreren Videos gleichlautende Links in der Linkliste von Screenreadern; WCAG 2.4.4)
    const open = h("a", { class: "yt-open", href: youtubeUrl(v), target: "_blank", rel: "noopener noreferrer", "aria-label": SLV_TEXT.ytOpen + " – " + name },
      SLV_TEXT.ytOpen, h("span", { class: "sr-only", text: " (öffnet in neuem Tab)" }));
    const load = h("button", { type: "button", class: "btn yt-load", "aria-describedby": noteId, "aria-label": SLV_TEXT.ytLoad + " – " + name }, icon("play"), SLV_TEXT.ytLoad);
    const acts = h("div", { class: "yt-acts" }, load, open);
    const ph = h("div", { class: "yt-ph" }, h("p", { class: "yt-title", text: titleText }), h("p", { class: "yt-note", id: noteId, text: YT_CONSENT }), acts);
    const fig = h("figure", { class: "slv-el slv-video", id: "slv-v-" + s.nr }, ph);
    let shown = null;
    load.addEventListener("click", () => {
      if (shown || !fig.isConnected) return;
      // die Adresse erst hier und nur aus der geprüften Kennung – das Laden beginnt mit dem Einhängen
      const frame = h("iframe", { title: "YouTube-Video: " + name, referrerpolicy: "strict-origin-when-cross-origin", allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
        allowfullscreen: true, sandbox: "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox", src: youtubeEmbedUrl(v) });
      shown = { box: h("div", { class: "yt-frame" }, frame), after: h("div", { class: "yt-after" }, h("p", { class: "yt-title", text: titleText }), open) };
      ph.replaceWith(shown.box, shown.after);
      fig.classList.add("loaded");
      try { frame.focus(); } catch { open.focus(); }   // der Knopf ist weg – sonst landete der Fokus am Seitenanfang
    });
    cleanup.push({ el: fig, fn: () => { if (shown) { shown.box.remove(); shown = null; } } });   // Seite verlassen: Wiedergabe beenden
    return fig;
  }

  /* ---------- Erklär-Chatbot: die Schülerin bzw. der Schüler erklärt, der Chatbot fragt nach (System-Prompt nur auf dem Worker) ---------- */
  function explainBot(s) {
    const box = h("div", { class: "slv-el slv-bot" });
    const st = { items: [], done: false, busy: false, mode: "" };
    const taId = "slv-bot-" + s.nr;
    const paint = () => {
      const ex = d.explain, t = o.now();
      const mode = !s.id ? "gone" : !ex || ex.start === null ? "nodate" : t < ex.start ? "before" : t > ex.end ? "after" : o.consent.ok() ? "chat" : "consent";
      if (mode === st.mode) return;   // unverändert: Gespräch und Eingabe bleiben stehen
      const hadFocus = box.contains(document.activeElement);
      st.mode = mode; clear(box);
      if (s.erklaeren) box.append(h("p", { class: "slv-explain" }, h("strong", { text: "Das erklärst du dem Chatbot: " }), s.erklaeren));
      if (mode === "gone") box.append(h("p", { class: "slv-note", text: SLV_TEXT.missing }));
      else if (mode === "nodate") box.append(h("p", { class: "slv-note", text: "Den Erklär-Chatbot gibt es, sobald deine Lehrkraft das Datum der Sitzung eingetragen hat. " + SLV_TEXT.botNoAi }));
      else if (mode === "before") box.append(h("p", { class: "slv-note", text: "Den Erklär-Chatbot kannst du ab dem Beginn der Sitzung nutzen (" + whenText(ex.start) + ")." }));
      else if (mode === "after") box.append(h("p", { class: "slv-note", text: "Den Erklär-Chatbot gibt es nicht mehr" + (ex.untilNext ? " – die nächste Stunde mit deiner Lehrkraft hat begonnen." : " – die Selbstlern-Phase ist vorbei.") + " Schreib deine Erklärung stattdessen in dein Heft." }));
      else if (mode === "consent") {
        const use = h("button", { class: "btn primary", type: "button" }, SLV_TEXT.botUse);
        use.addEventListener("click", () => o.consent.ask(use, () => box.querySelector("textarea")));
        box.append(h("p", { text: SLV_TEXT.botIntro }), use, h("p", { class: "hint", text: SLV_TEXT.botNoAi }));
      } else chat();
      if (hadFocus && !box.contains(document.activeElement)) { const f = box.querySelector("textarea, button"); if (f) f.focus(); }
    };
    const chat = () => {
      const log = h("div", { class: "kilog slv-chat", role: "log", "aria-live": "polite", "aria-label": "Gespräch mit dem Erklär-Chatbot" });
      const ta = h("textarea", { id: taId, rows: "3", maxlength: String(EXPLAIN_BOT_LIMITS.message), placeholder: SLV_TEXT.botPlaceholder, autocomplete: "off" });
      const send = h("button", { class: "btn primary", type: "submit" }, SLV_TEXT.botSend);
      const fin = h("button", { class: "btn", type: "button" }, SLV_TEXT.botFinish);
      const again = h("button", { class: "btn", type: "button" }, SLV_TEXT.botAgain);
      const doneNote = h("p", { class: "slv-botdone", role: "status" });
      const paintLog = () => clear(log).append(...st.items.map((x) => h("div", { class: "kiq" },
        x.q ? h("p", { class: "q" }, h("span", { class: "who", text: "Du: " }), x.q) : null,
        x.a ? h("p", { class: "a" }, h("span", { class: "who", text: "Chatbot: " }), x.a) : x.err ? h("p", { class: "a err", text: x.err }) : h("p", { class: "a muted", text: SLV_TEXT.botThinking }))));
      const paintState = () => {
        ta.disabled = !!st.done; send.disabled = st.busy || st.done; fin.disabled = st.busy || st.done || !st.items.some((x) => x.a);
        again.hidden = !st.done; fin.hidden = st.done; send.hidden = st.done;
        doneNote.textContent = st.done ? SLV_TEXT.botDone : "";
      };
      const ask = async (finish) => {
        const msg = ta.value.trim();
        if (st.busy || st.done || (!finish && msg.length < 2)) return;
        const opener = document.activeElement;
        const history = st.items.filter((x) => x.a && x.sig).slice(-EXPLAIN_BOT_LIMITS.history).map((x) => ({ q: x.q, a: x.a, sig: x.sig }));
        const item = { q: msg || "" }; st.items.push(item); ta.value = ""; st.busy = true; paintLog(); paintState();
        try {
          const r = await o.sapi("POST", "/api/student/lessons/" + o.lessonId + "/explain", { body: { station: s.id, message: msg, history, consent: true, ...(finish ? { finish: true } : {}) } });
          item.q = msg ? r.q : ""; item.a = r.answer; item.sig = r.sig || null;
          if (r.done) st.done = true;
        } catch (err) { item.err = err.message; if (msg && !ta.value) ta.value = msg; }
        st.busy = false; paintLog(); paintState();
        focusIfIdle(st.done ? again : ta, opener, send, fin, ta);
      };
      const form = h("form", { class: "slv-botform", onsubmit: (e) => { e.preventDefault(); ask(false); } },
        h("label", { for: taId, text: SLV_TEXT.botLabel }), ta, h("div", { class: "row slv-botacts" }, send, fin, again), doneNote);
      fin.addEventListener("click", () => ask(true));
      again.addEventListener("click", () => { st.items = []; st.done = false; paintLog(); paintState(); ta.focus(); });
      const rev = h("button", { class: "linkbtn", type: "button" }, SLV_TEXT.revoke);
      rev.addEventListener("click", () => o.consent.revoke());
      box.append(h("p", { class: "slv-botintro", text: SLV_TEXT.botIntro }), log, form, h("p", { class: "hint" }, SLV_TEXT.botHint, rev));
      paintLog(); paintState();
    };
    bots.push({ box, paint, reset: () => { st.items = []; st.done = false; st.mode = ""; } });
    paint();
    return box;
  }

  /* ---------- Erklärvideo bzw. -podcast (Nachtrag 75): aus Unterricks abgespielt (kein Kontakt zu Google), KI-erstellt gekennzeichnet ---------- */
  function media(s) {
    const f = s.fileId ? (d.files || []).find((x) => x.id === s.fileId && x.kind === "file" && isMediaMime(x.mime)) : null;
    if (!f) return h("p", { class: "slv-note", text: SLV_TEXT.mediaMissing });
    const video = /^video\//.test(f.mime);
    const player = h(video ? "video" : "audio", { class: video ? "slv-video" : "slv-audio", controls: true, preload: "metadata", playsinline: true,
      "aria-label": (video ? "Erklärvideo: " : "Erklär-Podcast: ") + s.titel });
    const msg = h("p", { class: "slv-note", role: "status" });
    let until = 0, alive = true;
    const load = async (at) => {
      const r = await o.sapi("POST", "/api/student/files/" + f.id + "/link");
      if (!alive) return;
      until = Date.now() + MEDIA_LINK_TTL_MS;
      player.src = apiUrl(r.url);
      if (at) player.addEventListener("loadedmetadata", () => { try { player.currentTime = at; } catch {} }, { once: true });
    };
    load(0).catch(() => { msg.textContent = SLV_TEXT.mediaFail; });
    // abgelaufener Link (Seite stundenlang offen): einmal neu holen und an derselben Stelle weiter
    player.addEventListener("error", () => { if (Date.now() > until - 60e3) load(player.currentTime || 0).catch(() => { msg.textContent = SLV_TEXT.mediaFail; }); else msg.textContent = SLV_TEXT.mediaFail; });
    cleanup.push({ el: player, fn: () => { alive = false; try { player.pause(); player.removeAttribute("src"); player.load(); } catch {} } });
    return h("div", { class: "slv-el slv-media", "data-ai-generated": "true", "data-digital-source-type": "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia" },
      h("p", { class: "slv-ainote small", text: MEDIA_AI_NOTE(video) }), player, msg);
  }

  return {
    // Codes und Dateien, die „Weiteres Material“ (app.js) noch nicht zeigt: die Leitpräsentation, Feibeitsblätter vor ihrer Folie und alles von Stationen, die gerade
    // nicht zu sehen sind (anderes Fallbeispiel bzw. noch keine Wahl)
    hidden() { return new Set([...(gFile ? [gFile.id] : []), ...Object.keys(locks).filter((code) => lockAt(code)), ...offWay(stations, picker.way())]); },
    sections: [intro, ...(guideSec ? [guideSec] : []), plan],
    // Einwilligung zurückgenommen bzw. gegeben oder Zeitfenster geändert: Chatbots neu zeichnen (ohne Einwilligung verschwindet das Gespräch)
    repaint() { for (const b of bots) { if (!o.consent.ok()) b.reset(); b.paint(); } },
    update(nd) { d = { ...d, explain: nd.explain, aiHelp: nd.aiHelp }; for (const b of bots) b.paint(); },
  };
}
