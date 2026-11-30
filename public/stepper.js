// stepper.js – „Unterricht starten“ (Nachtrag 61, Wunsch der Lehrkraft vom 30.11.2026, Grundschule): die Stunde Schritt für Schritt am Smartphone (Hochformat
// zuerst). Eine Ebene über der kompakten Ansicht „Ich bin jetzt im Unterricht“ (public/inclass.js, geladen erst beim Klick auf „Unterricht starten“): oben
// „Präsentation minimieren …“, die Phase und „Schritt 7 von 23“, in der Mitte genau eine Sache – ein kurzer Stichpunkt, beim Vorlesen „Lehrkraft liest vor:“ mit dem
// Text und der Bildkarte, die die Lehrkraft dabei hinlegt, beim Austeilen das Arbeitsblatt als Miniatur –, unten „Unterricht hier beenden“ (Zwischenstopp vor den
// gezeigten Schritt) und „zurück“ links, „weiter“ rechts. Die Stelle merkt sich das Gerät (stepperlib.js); die Schritte liefert gsStepsFor (Ablauf von Claude
// bzw. automatisch aus dem Verlaufsplan). Der Bildschirm bleibt wach, solange die Ebene offen ist; die Zurück-Taste (Android) bzw. das Zurückwischen (iOS) minimiert.
import { h, clear, icon, toast, modal, openLayer } from "./ui.js";
import { parsePlanMarkup, portalPhases, hasStop } from "./shared.js";
import { gsStepsFor, stepStopLine, stepStopNote, stepEndText, stepLinePlain, stepCounter, stepLiveText, writeStepPos, stepRef, restoreStepIndex, STEPS_DIALOG_LABEL, STEPS_MIN_LABEL, STEPS_END_LABEL,
  STEPS_AFTER_STOP, STEPS_DONE_TEXT, STEPS_END_ALL, STEPS_PLAN_CHANGED } from "./stepperlib.js";

export const STEP_TEXTS = {
  back: "zurück", next: "weiter", loading: "Vorschau wird geladen …", pending: "Bildkarten werden noch gedruckt", noPreview: "Keine Vorschau.",
  endTitle: "Unterricht hier beenden?", keepOn: "Weiter unterrichten", endDone: "Unterricht beendet – alle Schritte geschafft.", readOpen: "Vorlesetext öffnen",
  cardsOf: (name) => (/^bildkarten\b/i.test(name) ? "„" + name + "“" : "Bildkarten „" + name + "“"),
};
const fileName = (f) => String((f && f.name) || "PDF").replace(/\.pdf$/i, "");
const openHref = (id) => "#/lk/datei/" + id;
// Aufforderungen an die Lehrkraft stehen im Verlaufsplan unterstrichen – hier ist jeder Schritt eine (wie im Kurzplan der kompakten Ansicht ohne Unterstreichung)
const plainRuns = (runs) => runs.map((r) => { const { u, ...rest } = r; return rest; });
// „Bildkarten werden noch gedruckt“: so oft sieht die Ansicht nach, ob sie inzwischen fertig sind (ein Objekt – Unit-Tests verkürzen es)
export const STEP_TIMING = { pendingMs: 20000 };

/* Verlauf des Browsers (Zurück-Taste unter Android, Zurückwischen unter iOS): Solange der Ablauf offen ist, liegt oben ein eigener Eintrag
   {unterricksStepper: <Sitzung>} (gleiche Adresse – der Router hört nur auf hashchange). Zurück entfernt ihn und minimiert; schließt der Ablauf selbst (Knopf,
   Escape, „Unterricht hier beenden“), nimmt er ihn mit history.back() weg – dessen popstate fängt genau ein einmaliger Zuhörer ab (Befund der Gegenprüfung: ein
   Zähler über alle Abläufe blieb stehen, weil der Zuhörer des Ablaufs schon entfernt war, und schluckte danach die echte Zurück-Taste). Öffnet ein Ablauf, während
   dieses history.back() noch läuft, legt er seinen Eintrag erst danach an. */
const HIST = { backing: false, after: null };
const histOf = () => (typeof history !== "undefined" && history && typeof history.pushState === "function" && typeof window !== "undefined" ? history : null);
function histBack(hist) {
  HIST.backing = true;
  let t = null;
  const done = (e) => {
    clearTimeout(t); window.removeEventListener("popstate", done);
    HIST.backing = false;
    if (e) e.stopImmediatePropagation();   // nicht an einen gerade neu geöffneten Ablauf
    const f = HIST.after; HIST.after = null;
    if (f) f();
  };
  window.addEventListener("popstate", done, { once: true });
  t = setTimeout(() => done(null), 1500);   // kam kein popstate (z. B. Seite schon verlassen): nichts mehr abfangen
  try { hist.back(); } catch { done(null); }
}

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
  const body = h("div", { class: "st-body", id: "st-body", role: "group", tabindex: "-1", "aria-labelledby": "st-count" });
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
  // link: ohne Vorschau einen Knopf „„Name“ öffnen“ zeigen (nicht, wo daneben schon einer steht bzw. in der Leiste je Karte)
  function thumbFig({ cls = "", alt, ratio, load, file, caption, link = true }) {
    const ph = h("div", { class: "st-ph", style: { aspectRatio: ratio } }, h("span", { class: "st-phtext", text: STEP_TEXTS.loading }));
    const fig = h("figure", { class: "st-thumb" + (cls ? " " + cls : "") }, ph, caption || null);
    const run = paintRun;
    const fail = () => {
      if (run !== paintRun) return;
      ph.replaceWith(h("div", { class: "st-nopv" }, h("p", { text: STEP_TEXTS.noPreview }), link && file ? openLink(file, "„" + fileName(fileOf(file)) + "“ öffnen") : null));
    };
    let retried = false;
    // pic = {url, w, h} (Kartenbild bzw. gerenderte Seite, schon über apiUrl bzw. als blob:) oder {pending: true}
    const show = (pic) => {
      if (run !== paintRun || !ph.isConnected) return;
      if (!pic || pic.pending) {
        if (ph.textContent !== STEP_TEXTS.pending) clear(ph).append(h("span", { class: "st-phtext", text: STEP_TEXTS.pending }));
        // noch nicht gedruckt: nach einer Weile wieder nachsehen, solange der Platzhalter zu sehen ist (Gegenprüfung: sonst blieb er für immer)
        setTimeout(() => { if (run === paintRun && ph.isConnected && open) Promise.resolve().then(() => load(false)).then(show, fail); }, STEP_TIMING.pendingMs);
        return;
      }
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
      if (!n) { ul.replaceWith(h("div", { class: "st-nopv" }, h("p", { text: STEP_TEXTS.noPreview }), openLink(fid, "„" + name + "“ öffnen"))); return; }
      for (let k = 1; k <= Math.min(n, 40); k++) {
        ul.append(h("li", null, thumbFig({ cls: "st-mini", alt: "Bildkarte " + k + " von " + n + ": " + name, ratio: cardRatio(f), file: fid,
          caption: h("figcaption", { class: "st-num", "aria-hidden": "true", text: String(k) }), load: (fresh) => thumbs.card(f || fid, k, { fresh }), link: false })));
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
      thumbFig({ cls: "st-page", alt: what + " „" + name + "“, Seite 1", ratio: "210 / 297", file: fid, link: false,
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
    // „tun“ von Claude mit datei (Gegenprüfung: gssteps.js erlaubt sie, gezeigt wurde sie nicht) – das Material zum Öffnen
    if (st.file && st.src === "claude") media.push(openLink(st.file, "„" + fileName(fileOf(st.file)) + "“ öffnen"));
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

  /* ---------- Zurück-Taste (Android) bzw. Zurückwischen (iOS): minimieren (HIST oben) ---------- */
  const hist = histOf();
  const ours = () => { try { return !!(hist && hist.state && hist.state.unterricksStepper === api.id); } catch { return false; } };
  // eigener Eintrag oben im Verlauf – nicht noch einmal, wenn er schon oben liegt (z. B. nach dem Neuladen bei offenem Ablauf)
  const ensureEntry = () => { if (open && hist && !ours()) { try { hist.pushState({ unterricksStepper: api.id }, ""); } catch {} } };
  let askClose = null;   // offene Rückfrage „Unterricht hier beenden?“
  const onPop = () => {
    if (!open || ours()) return;
    // Zurück bei offener Rückfrage: nur die Rückfrage schließen (wie „Weiter unterrichten“), der Ablauf bleibt offen und bekommt wieder seinen Eintrag
    if (askClose) { ensureEntry(); askClose(); return; }
    minimize();
  };

  /* ---------- Öffnen und Schließen ---------- */
  function teardown() {
    if (!open) return false;
    open = false; paintRun++;
    unwake();
    document.removeEventListener("visibilitychange", onVis);
    if (hist) window.removeEventListener("popstate", onPop);
    if (HIST.after === ensureEntry) HIST.after = null;
    // unser Eintrag liegt noch oben (Knopf, Escape, „Unterricht hier beenden“): wegnehmen – sein popstate fängt histBack ab
    if (ours()) histBack(hist);
    layer.release(false);
    el.remove();
    document.documentElement.classList.remove("st-open");
    return true;
  }
  function minimize() { if (!open || ending) return; save(false); if (teardown() && onMinimize) onMinimize(i); }

  /* ---------- „Unterricht hier beenden“ ---------- */
  // erst aufgelöst, wenn die Rückfrage ganz geschlossen ist (onClose): sonst liefe finish() noch unter ihrer Ebene – die Seite wäre inert und der Fokus fiele
  // nach „Unterricht hier beenden“ auf body statt auf „Unterricht starten“ (E2E, Ablauf nach dem Neuladen ohne Auslöser geöffnet)
  const ask = (title, text, ok) => new Promise((resolve) => {
    let yes = false;
    const m = modal({ title, body: h("p", { text }), onClose: () => { askClose = null; resolve(yes); },
      actions: [{ label: STEP_TEXTS.keepOn, onClick: () => { yes = false; } }, { label: ok, class: "danger", onClick: () => { yes = true; } }] });
    askClose = m.close;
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
      // mehrere Schritte an derselben Zeile des Plans (z. B. ein Vorlesetext je Bildkarte): die Zeile gilt ganz als nicht geschafft
      const same = at.fresh.map((x, k) => ({ x, k })).filter(({ x }) => x.line !== null && x.line === st.line);
      const span = same.length > 1 ? [same[0].k + 1, same[same.length - 1].k + 1] : null;
      // mitten in einer Geschichte (Nachtrag 61): Vermerk „weiter bei Bildkarte 4“ an der Stopp-Zeile
      const note = stepStopNote(at.fresh, at.k);
      const msg = stepEndText({ plain: stepLinePlain(ln.runs, fileOf), phase: isHead ? null : st.phase || null, first: i === 0, span, note });
      if (!(await ask(STEP_TEXTS.endTitle, msg, STEPS_END_LABEL)) || !open) return;
      // inzwischen geändert (z. B. von einem anderen Gerät)? Dann die Stelle neu bestimmen
      const now2 = api.planText(), at2 = now2 === text ? at : locate(now2);
      if (!at2) { finish(() => { toast(STEPS_PLAN_CHANGED, "err", 7000); api.stopDialog(); }); return; }
      const note2 = at2 === at ? note : stepStopNote(at2.fresh, at2.k);
      finish(() => api.insertStop(at2.line, note2 || undefined));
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
  if (hist) {
    window.addEventListener("popstate", onPop);
    if (HIST.backing) HIST.after = ensureEntry; else ensureEntry();
  }
  document.addEventListener("visibilitychange", onVis);
  paint();
  save(true);
  body.focus({ preventScroll: true });
  wake();

  return {
    el,
    index: () => i,
    // neue Schritte (Verlaufsplan bzw. Ablauf geändert): derselbe Schritt (Wortlaut, Kennung, Zeile im Plan), sonst begrenzt – ohne Ansage und ohne Fokuswechsel
    update(next) {
      if (!open) return;
      const ref = stepRef(list, i);
      list = next || [];
      i = restoreStepIndex(ref, list);
      paint();
    },
    // ohne Rückmeldung schließen (Ansicht verlassen) – die Stelle bleibt, „offen“ gilt weiter
    close() { if (open) { save(true); teardown(); } },
  };
}
