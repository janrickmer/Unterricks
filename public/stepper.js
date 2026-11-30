// stepper.js – „Unterricht starten“ (Nachtrag 61, Wunsch der Lehrkraft vom 30.11.2026, Grundschule): die Stunde Schritt für Schritt am Smartphone (Hochformat
// zuerst). Eine Ebene über der kompakten Ansicht „Ich bin jetzt im Unterricht“ (public/inclass.js, geladen erst beim Klick auf „Unterricht starten“): oben
// „Präsentation minimieren …“, die Phase und „Schritt 7 von 23“, in der Mitte genau eine Sache – ein kurzer Stichpunkt, beim Vorlesen „Lehrkraft liest vor:“ mit dem
// Text und der Bildkarte, die die Lehrkraft dabei hinlegt, beim Austeilen das Arbeitsblatt als Miniatur –, unten „Unterricht hier beenden“ (Zwischenstopp vor den
// gezeigten Schritt) und „zurück“ links, „weiter“ rechts. Die Stelle merkt sich das Gerät (stepperlib.js); die Schritte liefert gsStepsFor (Ablauf von Claude
// bzw. automatisch aus dem Verlaufsplan). Der Bildschirm bleibt wach, solange die Ebene offen ist; die Zurück-Taste (Android) bzw. das Zurückwischen (iOS) minimiert.
import { h, clear, icon, toast, modal, openLayer } from "./ui.js";
import { parsePlanMarkup, portalPhases, hasStop } from "./shared.js";
import { gsStepsFor, stepStopLine, stepEndText, stepLinePlain, stepCounter, stepLiveText, writeStepPos, STEPS_DIALOG_LABEL, STEPS_MIN_LABEL, STEPS_END_LABEL,
  STEPS_AFTER_STOP, STEPS_DONE_TEXT, STEPS_END_ALL, STEPS_PLAN_CHANGED } from "./stepperlib.js";

export const STEP_TEXTS = {
  back: "zurück", next: "weiter", loading: "Vorschau wird geladen …", pending: "Bildkarten werden noch gedruckt", noPreview: "Keine Vorschau – ",
  endTitle: "Unterricht hier beenden?", keepOn: "Weiter unterrichten", endDone: "Unterricht beendet – alle Schritte geschafft.", readOpen: "Vorlesetext öffnen",
  cardsOf: (name) => (/^bildkarten\b/i.test(name) ? "„" + name + "“" : "Bildkarten „" + name + "“"),
};
const fileName = (f) => String((f && f.name) || "PDF").replace(/\.pdf$/i, "");
const openHref = (id) => "#/lk/datei/" + id;
// Aufforderungen an die Lehrkraft stehen im Verlaufsplan unterstrichen – hier ist jeder Schritt eine (wie im Kurzplan der kompakten Ansicht ohne Unterstreichung)
const plainRuns = (runs) => runs.map((r) => { const { u, ...rest } = r; return rest; });
// Popstate unseres eigenen history.back() (Minimieren per Knopf) – gilt nicht als Zurück-Taste
let swallowPops = 0;

/* api wie inClassView (Grundschule): id, planText(), gsSteps(), fileOf(id), planRuns(runs), insertStop(Zeile), dropStop(), stopDialog();
   steps = gsStepsFor(…).steps, start = Stelle (steps.length = Ende), thumbs = thumbLoader (pdfthumb.js), onMinimize(i) und onEnd(i) nach dem Schließen,
   now() für Tests → {el, update(steps), close(), index()} */
export function stepperView({ api, steps, start = 0, thumbs, onMinimize, onEnd, now = () => Date.now() }) {
  let list = steps || [], i = Math.max(0, Math.min(list.length, start)), open = true, paintRun = 0, ending = false;
  const fileOf = (id) => (api.fileOf ? api.fileOf(id) : null);
  const save = (isOpen) => writeStepPos(api.id, list, i, isOpen, now());

  /* ---------- Gerüst ---------- */
  const minBtn = h("button", { class: "btn ghost st-min", type: "button", id: "st-min" }, icon("down"), h("span", { text: STEPS_MIN_LABEL }));
  const phase = h("p", { class: "st-phase", id: "st-phase" });
  const count = h("p", { class: "st-count", id: "st-count" });
  const badge = h("span", { class: "badge st-after hidden", id: "st-after", text: STEPS_AFTER_STOP });
  const fill = h("i");
  const bar = h("div", { class: "st-bar", "aria-hidden": "true" }, fill);
  const body = h("div", { class: "st-body", id: "st-body", tabindex: "-1", "aria-labelledby": "st-count" });
  const endBtn = h("button", { class: "btn st-end", type: "button", id: "st-end" }, icon("pause"), STEPS_END_LABEL);
  const prevBtn = h("button", { class: "btn big st-prev", type: "button", id: "st-prev" }, icon("left"), STEP_TEXTS.back);
  const nextBtn = h("button", { class: "btn primary big st-next", type: "button", id: "st-next" }, STEP_TEXTS.next, icon("right"));
  const live = h("p", { class: "sr-only", id: "st-live", role: "status" });
  const el = h("div", { class: "stepper", id: "stepper", role: "dialog", "aria-modal": "true", "aria-label": STEPS_DIALOG_LABEL },
    h("div", { class: "st-wrap" },
      h("div", { class: "st-top" }, minBtn, h("div", { class: "st-where" }, phase, h("div", { class: "st-countrow" }, count, badge)), bar),
      body,
      h("div", { class: "st-foot" }, endBtn, h("div", { class: "st-nav" }, prevBtn, nextBtn))),
    live);

  /* ---------- Miniaturen ---------- */
  // Platzhalter mit festem Seitenverhältnis, danach das Bild; ohne Vorschau ein Link zum Öffnen der PDF
  function thumbFig({ cls = "", alt, ratio, load, file, caption }) {
    const ph = h("div", { class: "st-ph", style: { aspectRatio: ratio } }, h("span", { class: "st-phtext", text: STEP_TEXTS.loading }));
    const fig = h("figure", { class: "st-thumb" + (cls ? " " + cls : "") }, ph, caption || null);
    const run = paintRun;
    const fail = () => {
      if (run !== paintRun) return;
      const f = file ? fileOf(file) : null;
      ph.replaceWith(h("p", { class: "st-nopv" }, STEP_TEXTS.noPreview,
        file ? h("a", { href: openHref(file), target: "_blank", rel: "noopener" }, "„" + fileName(f) + "“ öffnen", h("span", { class: "sr-only", text: " (PDF, öffnet in neuem Tab)" })) : "keine Datei"));
    };
    let retried = false;
    // pic = {url, w, h} (Kartenbild bzw. gerenderte Seite, schon über apiUrl bzw. als blob:) oder {pending: true}
    const show = (pic) => {
      if (run !== paintRun || !ph.isConnected) return;
      if (!pic || pic.pending) { clear(ph).append(h("span", { class: "st-phtext", text: STEP_TEXTS.pending })); return; }
      if (pic.w && pic.h) ph.style.aspectRatio = pic.w + " / " + pic.h;
      const img = h("img", { alt, src: pic.url, decoding: "async" });
      // abgelaufene Signatur der Kartenbilder o. Ä.: einmal neu holen
      img.addEventListener("error", () => { if (retried || run !== paintRun) { fail(); return; } retried = true; Promise.resolve(load(true)).then(show, fail); });
      clear(ph).append(img);
      ph.classList.add("st-loaded");
      if (fig._onInfo) fig._onInfo(pic);
    };
    Promise.resolve().then(() => load(false)).then(show, fail);
    return fig;
  }
  const cardCountOf = (f) => Number(f && ((f.cards && f.cards.pages) || f.cardPages || f.pages)) || 0;
  const cardRatio = (f) => { const c = f && f.cards; return c && c.w && c.h ? c.w + " / " + c.h : "4 / 3"; };
  // die Bildkarte, die die Lehrkraft jetzt hinlegt: groß links, daneben „Bildkarte 3 von 8 jetzt hinlegen“
  function cardFig(card, read) {
    const f = fileOf(card.f), name = f ? fileName(f) : "Bildkarten";
    const of = (n) => "Bildkarte " + card.i + (n ? " von " + n : "");
    const cap = h("figcaption", { class: "st-cardcap", text: of(cardCountOf(f)) + (read ? " jetzt hinlegen" : "") });
    const fig = thumbFig({ cls: "st-card", alt: of(cardCountOf(f)) + ": " + name, ratio: cardRatio(f), file: card.f, caption: cap,
      load: (fresh) => (thumbs ? thumbs.card(f || card.f, card.i, { fresh }) : Promise.reject(new Error("ohne Vorschau"))) });
    fig._onInfo = (r) => { if (r.pages && !cardCountOf(f)) { cap.textContent = of(r.pages) + (read ? " jetzt hinlegen" : ""); const img = fig.querySelector("img"); if (img) img.alt = of(r.pages) + ": " + name; } };
    return fig;
  }
  // alle Karten eines Satzes als nummerierte Leiste (umbrechend – nie seitlich schieben)
  function cardStrip(fid) {
    const f = fileOf(fid), name = f ? fileName(f) : "Bildkarten";
    const ul = h("ul", { class: "st-strip", "aria-label": STEP_TEXTS.cardsOf(name) });
    const box = h("div", { class: "st-stripbox" }, h("p", { class: "st-striph", text: STEP_TEXTS.cardsOf(name) }), ul);
    const run = paintRun;
    const fillStrip = (n) => {
      if (run !== paintRun) return;
      if (!n) { ul.replaceWith(h("p", { class: "st-nopv" }, STEP_TEXTS.noPreview, h("a", { href: openHref(fid), target: "_blank", rel: "noopener" }, "„" + name + "“ öffnen", h("span", { class: "sr-only", text: " (PDF, öffnet in neuem Tab)" })))); return; }
      for (let k = 1; k <= Math.min(n, 40); k++) {
        ul.append(h("li", null, thumbFig({ cls: "st-mini", alt: "Bildkarte " + k + " von " + n + ": " + name, ratio: cardRatio(f), file: fid,
          caption: h("figcaption", { class: "st-num", "aria-hidden": "true", text: String(k) }), load: (fresh) => thumbs.card(f || fid, k, { fresh }) })));
      }
    };
    const known = cardCountOf(f);
    if (known || !thumbs) fillStrip(known);
    else thumbs.cardCount(f || fid).then(fillStrip, () => fillStrip(0));
    return box;
  }
  // erste Seite eines Arbeitsblatts bzw. Vorlesetexts, darunter „„Name“ öffnen“
  function sheetFig(fid, what) {
    const f = fileOf(fid), name = fileName(f);
    return h("div", { class: "st-sheet" },
      thumbFig({ cls: "st-page", alt: what + " „" + name + "“, Seite 1", ratio: "210 / 297", file: fid,
        load: () => (thumbs && f ? thumbs.page(f, 1) : Promise.reject(new Error("ohne Vorschau"))) }),
      openLink(fid, "„" + name + "“ öffnen"));
  }
  const openLink = (fid, label) => h("a", { class: "btn st-open", href: openHref(fid), target: "_blank", rel: "noopener" }, label, h("span", { class: "sr-only", text: " (PDF, öffnet in neuem Tab)" }));
  // Text eines Schritts: Läufe des Plans (gelbe Verweise wie im Verlaufsplan) bzw. Text von Claude
  const runsOf = (runs) => (api.planRuns ? api.planRuns(plainRuns(runs)) : [stepLinePlain(runs, fileOf)]);
  const textNodes = (st) => (st.runs ? runsOf(st.runs) : [st.text || ""]);
  // Vorlesetext mit Absätzen
  const readText = (t) => h("div", { class: "st-read" }, String(t).split(/\n{2,}/).map((para) => h("p", null, ...para.split("\n").flatMap((l, k) => (k ? [h("br"), l] : [l])))));

  /* ---------- Zeichnen ---------- */
  function content(st) {
    if (!st) return h("div", { class: "st-c k-done" }, h("p", { class: "st-text st-donetext", text: STEPS_DONE_TEXT }));
    const media = [];
    if (st.kind === "read") {
      if (st.card) media.push(cardFig(st.card, true));
      if (!st.text && st.file) media.push(sheetFig(st.file, "Vorlesetext"));
      else if (st.more && st.file) media.push(openLink(st.file, STEP_TEXTS.readOpen));
      for (const c of st.cards || []) media.push(cardStrip(c));
      return h("div", { class: "st-c k-read" + (media.length ? " has-media" : "") }, h("p", { class: "st-lead", text: st.lead }),
        media.length ? h("div", { class: "st-media" }, media) : null,
        st.text ? readText(st.text) : null);
    }
    if (st.kind === "handout") {
      if (st.file) media.push(sheetFig(st.file, "Arbeitsblatt"));
      for (const c of st.cards || []) media.push(cardStrip(c));
      return h("div", { class: "st-c k-handout" + (media.length ? " has-media" : "") }, h("p", { class: "st-lead", text: st.lead }), h("p", { class: "st-text" }, textNodes(st)),
        media.length ? h("div", { class: "st-media" }, media) : null);
    }
    if (st.card) media.push(cardFig(st.card, false));
    for (const c of st.cards || []) media.push(cardStrip(c));
    return h("div", { class: "st-c k-" + st.kind + (media.length ? " has-media" : "") }, h("p", { class: "st-text" + (st.kind === "head" ? " st-head" : st.kind === "next" ? " st-nextline" : "") }, textNodes(st)),
      media.length ? h("div", { class: "st-media" }, media) : null);
  }
  function paint() {
    paintRun++;
    const n = list.length, st = list[i] || null;
    phase.textContent = st ? st.phase || "" : "";
    phase.classList.toggle("hidden", !st || !st.phase || st.kind === "head");   // eine Überschrift ohne Inhalt steht groß in der Mitte
    count.textContent = stepCounter(i, n);
    badge.classList.toggle("hidden", !st || !st.afterStop);
    fill.style.width = (n ? Math.round((Math.min(i + 1, n) / n) * 100) : 100) + "%";
    const had = body.contains(document.activeElement) && document.activeElement !== body;
    clear(body).append(content(st));
    if (had && open) body.focus({ preventScroll: true });
    prevBtn.setAttribute("aria-disabled", i <= 0 ? "true" : "false");
    nextBtn.setAttribute("aria-disabled", i >= n ? "true" : "false");
    // die nächsten zwei Schritte schon laden
    if (thumbs) thumbs.prefetch(list.slice(i, i + 3).flatMap((x) => [...(x.card ? [{ card: fileOf(x.card.f) || x.card.f, i: x.card.i }] : []),
      ...(x.file && (x.kind === "handout" || (x.kind === "read" && !x.text)) && fileOf(x.file) ? [{ page: fileOf(x.file) }] : [])]));
  }
  function go(k, announce = true) {
    const n = list.length;
    k = Math.max(0, Math.min(n, k));
    if (k === i) return;
    i = k;
    paint();
    body.scrollTop = 0;
    save(true);
    if (announce) live.textContent = stepLiveText(list, i, fileOf);
  }

  /* ---------- Bildschirm wach halten (Feature-Erkennung, scheitert still) ---------- */
  let lock = null, locking = false;
  async function wake() {
    if (!open || lock || locking || document.visibilityState !== "visible") return;
    const wl = typeof navigator !== "undefined" && navigator.wakeLock;
    if (!wl || typeof wl.request !== "function") return;
    locking = true;
    try { const l = await wl.request("screen"); if (!open) { try { l.release(); } catch {} } else { lock = l; if (l.addEventListener) l.addEventListener("release", () => { if (lock === l) lock = null; }); } }
    catch {} finally { locking = false; }
  }
  const unwake = () => { const l = lock; lock = null; if (l) { try { l.release(); } catch {} } };
  const onVis = () => { if (document.visibilityState === "visible") wake(); };

  /* ---------- Zurück-Taste (Android) bzw. Zurückwischen (iOS): minimieren ---------- */
  const hist = typeof history !== "undefined" && history && typeof history.pushState === "function" ? history : null;
  const token = "s" + now().toString(36) + Math.random().toString(36).slice(2, 8);
  let pushed = false;
  if (hist) { try { hist.pushState({ unterricksStepper: token }, ""); pushed = true; } catch {} }
  const onPop = () => { if (swallowPops > 0) { swallowPops--; return; } if (open) { pushed = false; minimize(); } };

  /* ---------- Öffnen und Schließen ---------- */
  function teardown() {
    if (!open) return false;
    open = false; paintRun++;
    unwake();
    document.removeEventListener("visibilitychange", onVis);
    if (typeof window !== "undefined") window.removeEventListener("popstate", onPop);
    // unser Eintrag im Verlauf liegt noch oben: entfernen (das folgende popstate gilt nicht als Zurück-Taste)
    if (pushed && hist) { pushed = false; try { if (hist.state && hist.state.unterricksStepper === token) { swallowPops++; hist.back(); } } catch {} }
    layer.release(false);
    el.remove();
    document.documentElement.classList.remove("st-open");
    return true;
  }
  function minimize() { if (!open || ending) return; save(false); if (teardown() && onMinimize) onMinimize(i); }

  /* ---------- „Unterricht hier beenden“ ---------- */
  const ask = (title, text, ok) => new Promise((resolve) => {
    let done = false;
    modal({ title, body: h("p", { text }), onClose: () => { if (!done) resolve(false); },
      actions: [{ label: STEP_TEXTS.keepOn, onClick: () => { done = true; resolve(false); } }, { label: ok, class: "danger", onClick: () => { done = true; resolve(true); } }] });
  });
  const lineAt = (text, line) => parsePlanMarkup(text)[line] || null;
  // Stelle im aktuellen Verlaufsplan: die Schritte neu berechnen, den gezeigten Schritt (Kennung und Wortlaut) wiederfinden → {line, fresh, k} | null
  function locate(text) {
    const st = list[i];
    const fresh = gsStepsFor(text, api.gsSteps ? api.gsSteps() : null, { fileOf }).steps;
    const k = fresh.findIndex((x) => x.id === st.id && x.key === st.key);
    if (k < 0) return null;
    const line = stepStopLine(text, fresh[k]);
    return line === null || !lineAt(text, line) ? null : { line, fresh, k };
  }
  function finish(after) {
    save(false);
    if (teardown() && onEnd) onEnd(i);
    after();
  }
  async function endHere() {
    if (!open || ending) return;
    ending = true;
    try {
      const text = api.planText();
      if (i >= list.length) {
        // nach dem letzten Schritt: alles geschafft – ein vorhandener Zwischenstopp fällt weg
        if (!hasStop(text)) { finish(() => toast(STEP_TEXTS.endDone, "ok")); return; }
        if (!(await ask(STEP_TEXTS.endTitle, STEPS_END_ALL, STEPS_END_LABEL)) || !open) return;
        finish(() => { if (hasStop(api.planText())) api.dropStop(); });
        return;
      }
      const at = locate(text);
      if (!at) { finish(() => { toast(STEPS_PLAN_CHANGED, "err", 7000); api.stopDialog(); }); return; }
      const st = at.fresh[at.k], ln = lineAt(text, at.line);
      const isHead = portalPhases(text).some((x) => x.line === at.line);   // vor der Überschrift selbst: die Phase nicht noch einmal nennen
      const same = at.fresh.map((x, k) => ({ x, k })).filter(({ x }) => stepStopLine(text, x) === at.line);
      const span = same.length > 1 ? [same[0].k + 1, same[same.length - 1].k + 1] : null;
      const msg = stepEndText({ plain: stepLinePlain(ln.runs, fileOf), phase: isHead ? null : st.phase || null, first: i === 0, span });
      if (!(await ask(STEP_TEXTS.endTitle, msg, STEPS_END_LABEL)) || !open) return;
      // inzwischen geändert (z. B. von einem anderen Gerät)? Dann die Stelle neu bestimmen
      const now2 = api.planText(), at2 = now2 === text ? at : locate(now2);
      if (!at2) { finish(() => { toast(STEPS_PLAN_CHANGED, "err", 7000); api.stopDialog(); }); return; }
      finish(() => api.insertStop(at2.line));
    } finally { ending = false; }
  }

  /* ---------- Bedienung ---------- */
  minBtn.addEventListener("click", minimize);
  prevBtn.addEventListener("click", () => { if (prevBtn.getAttribute("aria-disabled") !== "true") go(i - 1); });
  nextBtn.addEventListener("click", () => { if (nextBtn.getAttribute("aria-disabled") !== "true") go(i + 1); });
  endBtn.addEventListener("click", endHere);
  // Tasten ohne Umschalt-, Strg-, Alt- oder Befehlstaste; Escape minimiert (openLayer)
  el.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    const k = { ArrowRight: i + 1, PageDown: i + 1, ArrowLeft: i - 1, PageUp: i - 1, Home: 0, End: Math.max(0, list.length - 1) }[e.key];
    if (k === undefined) return;
    e.preventDefault();
    go(k);
  });

  document.documentElement.classList.add("st-open");
  document.body.append(el);
  const layer = openLayer(el, { onEscape: () => minimize() });
  if (typeof window !== "undefined") window.addEventListener("popstate", onPop);
  document.addEventListener("visibilitychange", onVis);
  paint();
  save(true);
  body.focus({ preventScroll: true });
  wake();

  return {
    el,
    index: () => i,
    // neue Schritte (Verlaufsplan bzw. Ablauf geändert): dieselbe Stelle über die Kennung des Schritts, sonst begrenzt – ohne Ansage und ohne Fokuswechsel
    update(next) {
      if (!open) return;
      const cur = list[i], wasEnd = i >= list.length;
      list = next || [];
      const k = cur ? list.findIndex((x) => x.id === cur.id) : -1;
      i = wasEnd ? list.length : k >= 0 ? k : Math.max(0, Math.min(list.length, i));
      paint();
    },
    // ohne Rückmeldung schließen (Ansicht verlassen) – die Stelle bleibt, „offen“ gilt weiter
    close() { if (open) { save(true); teardown(); } },
  };
}
