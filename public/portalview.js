// portalview.js – Vorschau eines Schulportal-Eintrags (Schulportal-Zeichen) samt internem Zwischenstopp-Feld.
import { h, icon } from "./ui.js";
import { parsePortalMarkup, parsePlanMarkup, fmtDay, STOP_CHOICE_TEXT, stopDecidedOn, savedSinceDecision, toggleMark } from "./shared.js";

export function runsNodes(runs) {
  return runs.map((r) => {
    let n = r.href ? h("a", { href: r.href, target: "_blank", rel: "noopener noreferrer", text: r.text.length > 60 ? r.text.slice(0, 57) + "…" : r.text }) : document.createTextNode(r.text);
    if (r.code) n = h("code", null, n);
    if (r.sup) n = h("sup", null, n);
    if (r.sub) n = h("sub", null, n);
    if (r.i) n = h("em", null, n);
    if (r.u) n = h("u", null, n);
    if (r.s) n = h("s", null, n);
    if (r.b) n = h("strong", null, n);
    return n;
  });
}

/* Reiter am Zwischenstopp; note = Vermerk der Stopp-Zeile (Nachtrag 61, z. B. „weiter bei Bildkarte 4“) statt „ab hier weiterarbeiten“ */
export const STOP_FIELD_TEXT = " – bis hierher geschafft, ab hier weiterarbeiten";
export const stopField = (note) => h("div", { class: "stopfield", role: "note" }, h("span", { class: "stopicon" }, icon("pause")),
  h("span", null, h("strong", { text: "Zwischenstopp" }), note ? " – bis hierher geschafft, " : STOP_FIELD_TEXT, note ? h("span", { class: "stopnote", text: note }) : null));

/* Vorschau in box schreiben; jede Zeile trägt data-line (Index im Text) für das Kontextmenü.
 * Ab dem Zwischenstopp liegt ein „Abdeckblatt“ auf dem Rest: noch nicht aufgedeckt, aber lesbar. */
export function paintPortalPreview(box, text) {
  while (box.firstChild) box.firstChild.remove();
  let ul = null, target = box;
  parsePortalMarkup(text).forEach((ln, i) => {
    if (ln.type === "li") {
      if (!ul) { ul = h("ul"); target.append(ul); }
      ul.append(h("li", { dataset: { line: String(i) } }, runsNodes(ln.runs)));
      return;
    }
    ul = null;
    if (ln.type === "stop") {
      box.append(h("div", { dataset: { line: String(i) } }, stopField(ln.note)));
      target = h("div", { class: "covered", "aria-label": "Noch nicht aufgedeckt (nach dem Zwischenstopp)" });
      box.append(target);
    } else target.append(ln.type === "blank" ? h("div", { class: "pl", dataset: { line: String(i) } }) : h("p", { class: "pl", dataset: { line: String(i) } }, runsNodes(ln.runs)));
  });
  return box;
}
export const portalPreview = (text) => paintPortalPreview(h("div", { class: "portal-preview", "aria-label": "Schulportal-Eintrag" }), text);

/* Leiste „Fett, Kursiv, Unterstrichen“ für das Hausaufgabenfeld ta (Umbau 4.H2, auch Strg/Cmd + B, I, U) samt Vorschau „So sieht es aus“.
   → {bar (über das Feld), preview (darunter), paint() – nach einem Setzen von ta.value per Programm} */
export function markBar(ta) {
  const view = h("div", { class: "hwtext" });
  const preview = h("div", { class: "mkprev" }, h("p", { class: "small muted", text: "So sieht es aus" }), view);
  const paint = () => { preview.hidden = !ta.value.trim(); paintPortalPreview(view, ta.value); };
  const apply = (mark) => {
    const r = toggleMark(ta.value, ta.selectionStart, ta.selectionEnd, mark);
    ta.focus();
    if (!r) return;
    ta.setSelectionRange(r.from, r.to);
    // execCommand: nur so lässt sich die Änderung mit Strg/Cmd + Z zurücknehmen
    if (!document.execCommand(r.insert ? "insertText" : "delete", false, r.insert)) { ta.setRangeText(r.insert, r.from, r.to); ta.dispatchEvent(new Event("input", { bubbles: true })); }
    ta.setSelectionRange(r.start, r.end);
  };
  const MARKS = [["**", "b", "strong", "F", "Fett"], ["~~", "i", "em", "K", "Kursiv"], ["__", "u", "u", "U", "Unterstrichen"]];
  const bar = h("div", { class: "mkbar", role: "group", "aria-label": "Formatierung" }, MARKS.map(([mark, key, tag, letter, name]) =>
    // mousedown: die Auswahl und der Fokus bleiben im Feld
    h("button", { class: "btn small", type: "button", "aria-label": name, title: name + " (Strg/Cmd + " + key.toUpperCase() + ")", onmousedown: (e) => e.preventDefault(), onclick: () => apply(mark) }, h(tag, { text: letter }))));
  ta.addEventListener("keydown", (e) => {
    const m = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && MARKS.find((x) => x[1] === String(e.key).toLowerCase());
    if (m) { e.preventDefault(); apply(m[0]); }
  });
  ta.addEventListener("input", paint);
  paint();
  return { bar, preview, paint };
}

/* „wird gedruckt …“ gilt nur für von Claude gestaltetes Material, dessen PDF noch fehlt (Dateien der Sitzung tragen design, die anderer Sitzungen
   designed). Hochgeladene Dateien öffnen immer – auch Bildkarten, deren Bilder noch entstehen oder sich nicht erstellen ließen: ihre PDF liegt vor. */
export const refPending = (f) => !!f && !!(f.design || f.designed) && f.status !== "ready";

/* Läufe des Verlaufsplans (parsePlanMarkup) → Knoten: wie runsNodes, jeder Verweis [[pdf:<id>]] wird zum gelb markierten Link mit dem aktuellen Namen der
   Datei, der sie in einem neuen Tab öffnet (auch für den Kurzplan in „Ich bin jetzt im Unterricht“, Nachtrag 42).
   opt = {fileOf(id) → Datei {name, status} oder null, href(id), onPending(datei)} */
export function planRunsNodes(runs, opt = {}) {
  const fileOf = opt.fileOf || (() => null), href = opt.href || ((id) => "#/lk/datei/" + id);
  return runs.map((r) => {
    if (r.file === undefined) return runsNodes([r])[0];
    const f = fileOf(r.file);
    let n;
    if (!f) n = h("span", { class: "pdfref missing", title: "[[pdf:" + r.file + "]]", text: "PDF nicht gefunden" });
    else {
      const pending = refPending(f);
      n = h("a", { class: "pdfref", href: href(r.file), target: "_blank", rel: "noopener", dataset: { file: r.file } }, f.name + (pending ? " (wird gedruckt …)" : ""),
        h("span", { class: "sr-only", text: " (PDF, öffnet in neuem Tab)" }));
      // es zählt der Stand beim Klick: Ist die PDF inzwischen gedruckt, öffnet sie – auch wenn der Verlaufsplan noch nicht neu gezeichnet ist
      if (pending) n.addEventListener("click", (e) => { const cur = fileOf(r.file); if (!refPending(cur)) return; e.preventDefault(); if (opt.onPending) opt.onPending(cur); });
    }
    if (r.i) n = h("em", null, n);
    if (r.u) n = h("u", null, n);
    if (r.s) n = h("s", null, n);
    if (r.b) n = h("strong", null, n);
    return n;
  });
}
/* Verlaufsplan (Grundschule): wie die Vorschau des Schulportal-Eintrags; jeder Verweis [[pdf:<id>]] wird zum gelb markierten Link mit dem
   aktuellen Namen der Datei, der sie in einem neuen Tab öffnet. opt wie planRunsNodes */
export function paintPlanPreview(box, text, opt = {}) {
  const nodes = (runs) => planRunsNodes(runs, opt);
  while (box.firstChild) box.firstChild.remove();
  let ul = null, target = box;
  parsePlanMarkup(text).forEach((ln, i) => {
    if (ln.type === "li") {
      if (!ul) { ul = h("ul"); target.append(ul); }
      ul.append(h("li", { dataset: { line: String(i) } }, nodes(ln.runs)));
      return;
    }
    ul = null;
    if (ln.type === "stop") {
      box.append(h("div", { dataset: { line: String(i) } }, stopField(ln.note)));
      target = h("div", { class: "covered", "aria-label": "Noch nicht geschafft (nach dem Zwischenstopp)" });
      box.append(target);
    } else target.append(ln.type === "blank" ? h("div", { class: "pl", dataset: { line: String(i) } }) : h("p", { class: "pl", dataset: { line: String(i) } }, nodes(ln.runs)));
  });
  return box;
}

/* kleines Kontextmenü an Mausposition. Beim Schließen (Esc, Auswahl, Tab, Klick daneben) geht der Fokus zurück an das Element, das ihn vorher
   hatte (z. B. „PDF-Verweis einfügen …“) – aber nur, wenn er noch im Menü liegt (sonst fiele er auf body). Pfeiltasten (sowie Pos1/Ende) und
   Tab wechseln zwischen den Einträgen; Tab über den letzten Eintrag hinaus schließt das Menü und geht vom Auslöser aus weiter, Umschalt+Tab
   vor dem ersten zurück auf den Auslöser (das Menü hängt am Ende der Seite und bliebe sonst offen stehen). */
export function contextMenu(x, y, items) {
  document.querySelectorAll(".ctxmenu").forEach((m) => m.remove());
  const opener = document.activeElement;
  let closed = false;
  const menu = h("div", { class: "ctxmenu", role: "menu" }, items.map((it) => h("button", { type: "button", role: "menuitem", class: it.danger ? "danger" : "", onclick: () => { close(); it.onClick(); } }, it.label)));
  const close = (how) => {   // how = "away": der Fokus geht gerade woandershin – dann nicht zurückholen. → true, wenn der Auslöser den Fokus hat
    if (closed) return false;
    closed = true;
    const a = document.activeElement, back = how !== "away" && (!a || a === document.body || menu.contains(a));
    menu.remove(); document.removeEventListener("mousedown", outside, true); document.removeEventListener("keydown", esc, true); window.removeEventListener("scroll", close, true);
    if (!back || !opener || opener === document.body || !opener.isConnected || typeof opener.focus !== "function") return false;
    opener.focus({ preventScroll: true });
    return document.activeElement === opener;
  };
  const outside = (e) => { if (!menu.contains(e.target)) close(); };
  const esc = (e) => { if (e.key === "Escape") close(); };
  menu.addEventListener("keydown", (e) => {
    const list = [...menu.querySelectorAll("button")], i = list.indexOf(document.activeElement);
    if (e.key === "Tab") {
      if (e.shiftKey ? i > 0 : i >= 0 && i < list.length - 1) return;   // zum nächsten bzw. vorigen Eintrag
      if (close() && e.shiftKey) e.preventDefault();                       // Umschalt+Tab: auf dem Auslöser bleiben
      return;
    }
    const k = { ArrowDown: i + 1, ArrowUp: i < 0 ? list.length - 1 : i - 1, Home: 0, End: list.length - 1 }[e.key];
    if (k === undefined || !list.length) return;
    e.preventDefault();
    list[(k + list.length) % list.length].focus();
  });
  menu.addEventListener("focusout", (e) => { if (e.relatedTarget && !menu.contains(e.relatedTarget)) close("away"); });
  document.body.append(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + "px";
  menu.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + "px";
  setTimeout(() => { document.addEventListener("mousedown", outside, true); document.addEventListener("keydown", esc, true); window.addEventListener("scroll", close, true); }, 0);
  const first = menu.querySelector("button"); if (first) first.focus();
  return close;
}

/* ---------- Offener Teil nach einem Zwischenstopp (Anforderung 13) ----------
 * Kurzfassung des offenen Teils: die Phasen (Zeilen ohne „- “), sonst die ersten Stichpunkte – Verweise mit dem Namen der PDF (nameOf) */
export function stopOpenSummary(open, { gs = false, nameOf = () => null } = {}) {
  const plain = (ln) => ln.runs.map((r) => (r.file !== undefined ? nameOf(r.file) || "PDF" : r.text)).join("").replace(/\s+/g, " ").trim();
  // „--> Nächste Stunde“ (Schulportal) ist nur eine Markierung, kein Inhalt
  const lines = (gs ? parsePlanMarkup(open) : parsePortalMarkup(open)).filter((ln) => (ln.type === "p" || ln.type === "li") && !/^\s*-->/.test(plain(ln)));
  const heads = lines.filter((ln) => ln.type === "p").map(plain).filter(Boolean);
  const list = (heads.length ? heads : lines.map(plain).filter(Boolean)).slice(0, 8);
  const s = list.join("; ");
  return s.length > 400 ? s.slice(0, 397) + "…" : s;
}
/* Karte „Hinweis: Die letzte Stunde wurde nicht vollständig beendet“ (Gymnasium über „Stunde mit Claude planen“, Grundschule unter dem Verlaufsplan):
   der Eintrag der vorigen Sitzung (preview), „Nicht geschafft:“, die Hausaufgabe aus der letzten Stunde (Nachtrag 69; ps.homework, "" = keine – fehlt das Feld
   bei einem älteren Server, fehlt die Zeile) und der Stand der Entscheidung. ps = previousStop (GET lesson); opt = {gs, preview, nameOf,
   unit (diese Sitzung gehört zu einer Einheit), id, onHide, focusAfter (→ Element für den Fokus nach „Ausblenden“)} */
// Nachtrag 69 (Wunsch der Lehrkraft vom 07.12.2026): Hausaufgabe aus der letzten Stunde in der Karte – wie sie dort eingetragen ist, sehr lange gekürzt
export const STOP_HW_LABEL = "Hausaufgabe aus der letzten Stunde: ", STOP_HW_EMPTY = "keine eingetragen";
const clipHw = (s) => (s.length > 1200 ? s.slice(0, 1199).trimEnd() + "…" : s);
export function prevStopCard(ps, opt) {
  const gs = !!opt.gs, d = ps.decision && STOP_CHOICE_TEXT[ps.decision.choice] ? ps.decision : null, id = opt.id || "prevstop";
  const sum = stopOpenSummary(ps.open != null ? ps.open : "", { gs, nameOf: opt.nameOf });
  const adjusts = !!(opt.unit || ps.row);
  const hw = typeof ps.homework === "string" ? ps.homework.trim() : null;
  // Selbstlern-Phase (Nachtrag 29, opt.selbstlern = Text des Knopfs): Claude klärt den offenen Teil beim Überarbeiten der Selbstlern-Phase (Prompt und get_lesson fragen danach)
  const state = d ? "Entschieden am " + stopDecidedOn(d) + ": " + STOP_CHOICE_TEXT[d.choice]
    : (opt.selbstlern ? "Beim Überarbeiten der Selbstlern-Phase mit Claude (Knopf „" + opt.selbstlern + "“) erklärt Claude, was offen geblieben ist, und fragt Sie, ob es als Station übernommen oder darauf verzichtet wird."
      : "Beim Planen mit Claude („Stunde mit Claude planen“) erklärt Claude, was offen geblieben ist, und fragt Sie, ob es in diese Stunde übernommen oder darauf verzichtet wird.") +
      (adjusts ? " Danach passt Claude die Unterrichtseinheit an." : "");
  return h("section", { class: "card prevstop", id, role: "note", "aria-labelledby": id + "-h" },
    h("h2", { id: id + "-h", text: "Hinweis: Die letzte Stunde wurde nicht vollständig beendet" }),
    h("p", { class: "small" }, "In der vorigen Sitzung „", h("strong", { text: ps.title }), "“ (" + fmtDay(ps.date) + ") ist ein Zwischenstopp markiert. " + (gs ? "Ihr Verlaufsplan:" : "Ihr Schulportal-Eintrag:")),
    opt.preview,
    h("p", { class: "small stopopen", id: id + "-open" }, h("strong", { text: "Nicht geschafft: " }), sum || "(nach dem Zwischenstopp steht nichts mehr)"),
    hw === null ? null : h("div", { class: "small stophw", id: id + "-hw" }, h("strong", { text: STOP_HW_LABEL }), !hw ? STOP_HW_EMPTY
      // Gymnasium: Schulportal-Zeichen wie überall bei der Hausaufgabe (**fett** …); Grundschule (für die Eltern): reiner Text mit Zeilenumbrüchen
      : gs ? h("span", { class: "stophw-text", text: clipHw(hw) }) : paintPortalPreview(h("div", { class: "stophw-text" }), clipHw(hw))),
    h("p", { class: "small stopstate" + (d ? " decided" : ""), id: id + "-state", text: state }),
    h("div", { class: "row", style: { marginTop: ".6rem" } }, h("a", { class: "btn small", href: "#/lk/s/" + ps.id }, "Vorige Sitzung öffnen"),
      h("button", { class: "btn small ghost", type: "button", onclick: (e) => {
        const card = e.currentTarget.closest(".prevstop"); if (opt.onHide) opt.onHide(); card.remove();
        // der Knopf ist weg: den Fokus nicht auf der Seite verlieren (nur, wenn er nicht schon woanders ist) – opt.focusAfter liefert das Ziel
        keepFocusOn(opt.focusAfter ? opt.focusAfter() : null);
      } }, "Ausblenden")));
}
/* Ist der Fokus (mit einem entfernten Element) verloren gegangen, kommt er auf x (z. B. die Überschrift der nächsten Karte) – sonst bleibt er, wo er ist */
export function keepFocusOn(x) {
  const a = document.activeElement;
  if ((!a || a === document.body || !a.isConnected) && x && x.isConnected) {
    if (!/^(A|BUTTON|INPUT|TEXTAREA|SELECT)$/.test(x.tagName) && !x.hasAttribute("tabindex")) x.setAttribute("tabindex", "-1");
    x.focus({ preventScroll: true });
  }
}
/* Karte entfernen (Nachtrag 26: Hinweis erledigt). Liegt sie ganz oberhalb des sichtbaren Bereichs – z. B. während die Lehrkraft weiter unten den
   Schulportal-Eintrag bearbeitet –, bleibt das Sichtbare stehen: die Seite rückt um die entfernte Höhe nach (hat der Browser das schon selbst getan, nichts) */
export function removeKeepingView(el) {
  const r = el.getBoundingClientRect(), ref = el.nextElementSibling, above = r.height > 0 && r.bottom <= 0 && !!ref && typeof window.scrollBy === "function";
  const y0 = above ? ref.getBoundingClientRect().top : 0;
  el.remove();
  if (above && ref.isConnected) { const dy = ref.getBoundingClientRect().top - y0; if (dy) window.scrollBy(0, dy); }
}
/* Nachtrag 26: Die Karte gibt es nur, solange der Hinweis nicht erledigt ist (ps.settled vom Server: mit Claude entschieden und die Planung dieser Sitzung
   danach gespeichert). Wird die Entscheidung ungültig (Zwischenstopp der vorigen Sitzung verschoben, Eintrag geändert), liefert der Server wieder settled false. */
export const prevStopShown = (ps) => !!ps && !ps.settled;
/* … und nach einem Speichern der Planung auf der Seite selbst (at = Zeitpunkt des Servers): mit einer Entscheidung davor (oder zur selben Zeit) ist der
   Hinweis erledigt → neues previousStop mit settled, sonst null (nichts zu ändern). Dieselbe Regel wie stopSettled in worker/lessons.js. */
export const prevStopAfterSave = (ps, at) => (ps && !ps.settled && ps.decision && ps.decision.at != null && STOP_CHOICE_TEXT[ps.decision.choice] && savedSinceDecision(ps.decision, at)
  ? { ...ps, settled: true } : null);
/* Hinweis direkt nach dem Setzen eines Zwischenstopps: Beim Planen der nächsten Sitzung fragt Claude nach – ist sie schon geplant, dort erneut.
   next = nextLesson (GET lesson: {id, title, date, planned} | null) */
export function stopNextHint(next) {
  const ask = "ob der offene Teil übernommen oder darauf verzichtet wird.";
  if (next && next.planned) return [h("strong", { text: "Zwischenstopp gesetzt." }), " Die nächste Sitzung „" + next.title + "“" + (next.date ? " (" + fmtDay(next.date) + ")" : "") +
    " ist schon geplant – „Stunde mit Claude planen“ fragt dort erneut, " + ask + " ", h("a", { href: "#/lk/s/" + next.id, text: "Nächste Sitzung öffnen" })];
  return [h("strong", { text: "Zwischenstopp gesetzt." }), " Beim Planen der nächsten Sitzung mit Claude wird gefragt, " + ask];
}
