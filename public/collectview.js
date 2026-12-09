// collectview.js – Anzeige von Wortwolke und Textbündel (Nachtrag 54, Regeln in public/collects.js):
//  • cloudDom – die Wortwolke: gleich häufig genannte Begriffe gleich groß, häufigere größer; die Zahl steht für Screenreader als Text dabei (nie nur als Größe
//    oder Farbe – die Farbe wechselt nur zur Unterscheidung benachbarter Begriffe)
//  • textsDom – das Textbündel als Karten (Zeilenumbrüche der Texte bleiben)
//  • studentCollect – Eingabe der Schüler:innen direkt unter der Live-Präsentation (nach dem Umfragefeld), nur solange die Lehrkraft die Folie zeigt. Die
//    Schüler:innen sehen live keine fremden Einträge – nur die Fragestellung, ihre eigenen (auf diesem Gerät gemerkt) und ob gerade gesammelt wird; erst wenn die
//    Lehrkraft „Einträge für alle sichtbar machen“ wählt (Nachtrag 68, Änderung 1), steht darunter „Alle Begriffe“ bzw. „Alle Texte“ und wächst live
//  • collectResults – ganz unten in der Ansicht der Schüler:innen: Abschnitt „Wortwolke“ (sichtbar) und Abschnitt „Textbündel“ (je Sammlung aufklappbar)
//  • beamerCollect – am Beamer (Beamerfenster, Beamergerät und – bei nur einem Bildschirm – über der Folie der Präsentationsansicht): ohne Freigabe eine kleine
//    Plakette mit der Zahl der Einträge, nach „Am Beamer zeigen“ die Einträge groß über der Folie (passt sich der Fläche an, ohne zu scrollen – notfalls kleiner)
// Nur textContent – nie innerHTML. Kommt derselbe Stand noch einmal, bleibt alles stehen (Eingabe, Fokus und aufgeklappte Ergebnisse gehen nicht verloren).
import { h, clear, busy, store } from "./ui.js";
import { COLLECT_STUDENT, COLLECT_ERRORS, COLLECT_LIMITS, COLLECT_NAME, CLOUD_TITLE, TEXTS_TITLE, cloudSizes, cloudOrder, cleanCollectState, cleanEntryText, termKey, unitText,
  collectErrorText, isCollectKind } from "./collects.js";

/* ---------- Wortwolke ---------- */
// kleine Palette (CSS: .cw-0 … .cw-4); die Farbe hängt am Begriff selbst – derselbe Begriff behält sie, auch wenn neue dazukommen
export const CLOUD_COLORS = 5;
const colorOf = (t) => { let x = 7; for (const ch of termKey(t)) x = (x * 31 + ch.codePointAt(0)) >>> 0; return x % CLOUD_COLORS; };
export const timesText = (c) => "(" + c + "-mal)";
/* items [{t, c}] → <ul class="cloud"> mit <li class="cloud-w" style="--s: …"> je Begriff (Schriftgröße in CSS: calc(var(--s) * 1em)), in der Reihenfolge von
   cloudOrder (die größten in der Mitte). big = Beamer; label = Fragestellung (Name der Liste). Ohne Begriffe ein kurzer Hinweis. */
export function cloudDom(items, { big = false, label = null } = {}) {
  const xs = cloudOrder(cloudSizes(items));
  if (!xs.length) return h("p", { class: "muted small cloud-empty", text: "Noch keine Begriffe." });
  const ul = h("ul", { class: "cloud" + (big ? " big" : ""), role: "list", "aria-label": label ? CLOUD_TITLE + ": " + label : null });
  for (const x of xs) {
    const li = h("li", { class: "cloud-w cw-" + colorOf(x.t), "data-c": String(x.c) }, h("span", { class: "cw-t", text: x.t }), h("span", { class: "sr-only", text: " " + timesText(x.c) }));
    li.style.setProperty("--s", String(x.size));
    ul.append(li);
  }
  return ul;
}
/* items [{t}] → <ul class="textcards"> mit je einer Karte (white-space: pre-line in CSS); big = Beamer */
export function textsDom(items, { big = false } = {}) {
  const xs = (Array.isArray(items) ? items : []).filter((x) => x && typeof x.t === "string" && x.t);
  if (!xs.length) return h("p", { class: "muted small textcards-empty", text: "Noch keine Texte." });
  return h("ul", { class: "textcards" + (big ? " big" : ""), role: "list" }, xs.map((x) => h("li", { class: "textcard", text: x.t })));
}
const quoteShort = (t, n = 60) => { const s = String(t).replace(/\s+/g, " ").trim(), cs = [...s]; return "„" + (cs.length > n ? cs.slice(0, n - 1).join("") + "…" : s) + "“"; };

/* ---------- Schüler:innen: Begriffe bzw. Texte schicken ----------
   set(state) mit dem Stand aus der Live-Verbindung ({k, n, kind, q, max, open, locked, ended, r?} bzw. null). Was dieses Gerät schon geschickt hat, merkt sich die
   Seite (store: u.collect.<Kennung>[.<r>] – r: von der Lehrkraft gelöscht, danach beginnt jedes Gerät neu); der Server zählt unabhängig davon je Gerät.
   Denselben Begriff schickt die Seite kein zweites Mal (der Server speichert bewusst nicht, welches Gerät welchen Begriff schickte).
   send(k, text) → Promise ({used, max}; wirft mit code „collect_closed“ usw.). onChange() nach jeder Änderung, ob noch etwas geschickt werden kann
   (Plakette im Live-Fenster). → {el, set, open, kind}
   Nachtrag 68, Änderung 1: Trägt der Stand forAll mit Einträgen („Einträge für alle sichtbar machen“), steht unter den eigenen Einträgen „Alle Begriffe“ (die Wolke)
   bzw. „Alle Texte“ (Karten) – neue Einträge ändern nur diesen Teil; Eingabe, Entwurf und Fokus bleiben. Einträge ohne forAll erscheinen nie. */
const MINE_KEY = (p) => "u.collect." + p.k + (p.r ? "." + p.r : "");
function readMine(p) {
  let o = null;
  try { o = JSON.parse(store.get(MINE_KEY(p)) || "null"); } catch {}
  const raw = Array.isArray(o) ? o : o && Array.isArray(o.t) ? o.t : [];
  const t = raw.filter((x) => typeof x === "string" && x).slice(0, COLLECT_LIMITS.maxMax);
  const used = o && Number.isInteger(o.used) && o.used >= 0 ? Math.min(o.used, COLLECT_LIMITS.maxMax) : 0;
  return { t, used: Math.max(t.length, used), full: !!(o && o.full === true) };
}
const writeMine = (p, m) => store.set(MINE_KEY(p), JSON.stringify({ v: 1, t: m.t, used: m.used, ...(m.full ? { full: true } : {}) }));
const leftOf = (p, m) => (m.full ? 0 : Math.max(0, p.max - m.used));
const accepting = (p, m) => !!p && p.open && !p.locked && !p.ended && leftOf(p, m) > 0;
const OPEN_SAY = { cloud: " – du kannst jetzt unter der Präsentation Begriffe schicken.", texts: " – du kannst jetzt unter der Präsentation einen kurzen Text schicken." };

export function studentCollect({ send, onChange = null }) {
  // box = das Feld (je Sammlung einmal aufgebaut, danach nur angepasst); say = bleibende, unsichtbare Live-Region: sagt an, dass eine Sammlung geöffnet wurde (das
  // Feld erscheint ohne Fokuswechsel)
  const box = h("div", { class: "collectbox-holder" }), say = h("p", { class: "sr-only", role: "status", "aria-live": "polite" });
  const wrap = h("div", { class: "collectbox-wrap" }, say, box);
  let cur = null, ident = "", key = "", allKey = "", ui = null, sentNote = "", sending = false, linger = false;
  const allOn = (p) => !!p && p.forAll === true && Array.isArray(p.items);
  // „Alle Begriffe“ bzw. „Alle Texte“ (Nachtrag 68) – nur dieser Teil wird bei neuen Einträgen neu gezeichnet (er enthält nichts Fokussierbares)
  function paintAll() {
    if (!ui) return;
    const p = cur, on = allOn(p);
    ui.allBox.hidden = !on;
    if (!on) { ui.allBody.replaceChildren(); return; }
    ui.allN.textContent = unitText(p.kind, Number.isInteger(p.total) ? p.total : p.kind === "cloud" ? p.items.reduce((a, x) => a + (x.c || 0), 0) : p.items.length);
    ui.allBody.replaceChildren(p.kind === "cloud" ? cloudDom(p.items, { label: p.q }) : textsDom(p.items));
  }
  const changed = () => { if (onChange) { try { onChange(); } catch {} } };
  // ein stehen gebliebenes Feld (siehe set) verschwindet, sobald der Fokus es verlässt
  box.addEventListener("focusout", (e) => {
    if (!linger || (e.relatedTarget && box.contains(e.relatedTarget))) return;
    linger = false; cur = null; ident = ""; ui = null; clear(box); changed();
  });
  const focusQuiet = (el) => { if (!el) return; if (el.tagName === "P") el.setAttribute("tabindex", "-1"); try { el.focus({ preventScroll: true }); } catch {} };

  function build(p) {
    const S = COLLECT_STUDENT[p.kind], cloud = p.kind === "cloud";
    const input = cloud
      ? h("input", { id: "collect-in", type: "text", autocomplete: "off", enterkeyhint: "send", maxlength: String(COLLECT_LIMITS.term * 2), "aria-describedby": "collect-hint collect-err" })
      : h("textarea", { id: "collect-in", rows: "3", autocomplete: "off", maxlength: String(COLLECT_LIMITS.text), "aria-describedby": "collect-hint collect-count collect-err" });
    const go = h("button", { class: "btn primary", type: "submit" }, S.go);
    const err = h("p", { class: "err small hidden", role: "alert", id: "collect-err" });
    const count = cloud ? null : h("p", { class: "small muted collect-count", id: "collect-count" });
    const hint = h("p", { class: "hint", id: "collect-hint" });
    const form = h("form", { class: "collect-form" + (cloud ? " cloud" : " texts"), novalidate: true },
      h("label", { for: "collect-in", class: "collect-label", text: S.label }),
      h("div", { class: "collect-row" }, input, go), count, err);
    const state = h("p", { class: "collect-state", role: "status" });
    const mineH = h("h3", { class: "collect-mine-h", id: "collect-mine-h", text: S.mine });
    const mineList = h("ul", { class: cloud ? "collect-mine cloudmine" : "collect-mine textmine", role: "list", "aria-labelledby": "collect-mine-h" });
    const mineBox = h("div", { class: "collect-minebox", hidden: true }, mineH, mineList);
    // Nachtrag 68: die Einträge aller, sobald die Lehrkraft sie für alle sichtbar schaltet
    const allN = h("p", { class: "small muted collect-all-n" }), allBody = h("div", { class: "collect-all-body" });
    const allBox = h("div", { class: "collect-allbox", role: "group", "aria-labelledby": "collect-all-h", hidden: true },
      h("h3", { class: "collect-all-h", id: "collect-all-h", text: COLLECT_STUDENT.allH[p.kind] }), h("p", { class: "hint collect-all-note", text: COLLECT_STUDENT.allNote }), allN, allBody);
    const card = h("section", { class: "card collectbox " + p.kind, "aria-labelledby": "collect-h" },
      h("h2", { id: "collect-h", text: S.title }), h("p", { class: "collect-q", id: "collect-q", text: p.q }), hint, form, state, mineBox, allBox);
    const showErr = (t) => { err.textContent = t; err.classList.remove("hidden"); input.setAttribute("aria-invalid", "true"); };
    const hideErr = () => { err.classList.add("hidden"); err.textContent = ""; input.removeAttribute("aria-invalid"); };
    const paintCount = () => { if (count) count.textContent = [...input.value].length + " von " + COLLECT_LIMITS.text + " Zeichen"; };
    input.addEventListener("input", () => { if (!err.classList.contains("hidden")) hideErr(); paintCount(); });
    // Textbündel: Strg/Cmd+Enter schickt ab (Enter allein macht eine neue Zeile)
    if (!cloud) input.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } });
    form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
    async function submit() {
      const p0 = cur, my = ui;
      if (sending || !p0 || my !== ui0) return;
      const m0 = readMine(p0);
      if (!accepting(p0, m0)) return;
      const c = cleanEntryText(p0.kind, input.value);
      if (c.error) { showErr(c.error === "too_long" ? collectErrorText("too_long", p0.kind) : COLLECT_ERRORS.empty); focusQuiet(input); return; }
      if (cloud && m0.t.some((x) => termKey(x) === termKey(c.t))) { showErr(COLLECT_STUDENT.same); focusQuiet(input); try { input.select(); } catch {} return; }
      hideErr();
      sending = true; input.readOnly = true;
      const k = p0.k, r = p0.r;
      try {
        await busy(go, async () => {
          try {
            const res = await send(k, c.t);
            const m = readMine({ k, r });
            m.t.push(c.t); m.used = Math.max(m.t.length, Number.isInteger(res && res.used) ? res.used : 0);
            writeMine({ k, r }, m);
            if (ui === my) { input.value = ""; paintCount(); sentNote = "Angekommen: " + quoteShort(c.t) + "."; }
          } catch (ex) {
            const code = ex && typeof ex.code === "string" ? ex.code.replace(/^collect_/, "") : "";
            if (code === "full") {   // vom Server: dieses Gerät hat schon alle (z. B. aus einem anderen Tab) – nicht mehr anbieten
              const m = readMine({ k, r }); m.full = true; m.used = Math.max(m.used, p0.max); writeMine({ k, r }, m);
            } else if (ui === my) showErr((ex && ex.message) || COLLECT_ERRORS.not_open);   // beendet bzw. gesperrt: der nächste Stand der Live-Verbindung zeichnet es
          }
        }, "Sendet …");
      } finally { sending = false; input.readOnly = false; }
      if (ui !== my) { changed(); return; }
      // Fokus: weiter ins Feld, solange noch etwas geschickt werden kann (der nächste Begriff); sonst auf die Statuszeile – nur, wenn er hier lag bzw. durch das
      // Sperren des Knopfs auf body gefallen ist (nie einen schon woandershin gesetzten Fokus wegnehmen)
      const a = document.activeElement, mine = !a || a === document.body || box.contains(a);
      paint(mine);
      changed();
    }
    const ui0 = { card, form, input, go, err, state, hint, mineBox, mineList, allBox, allBody, allN, showErr, hideErr, paintCount };
    paintCount();
    return ui0;
  }

  // Zustand in das aufgebaute Feld übernehmen; keepFocus = der Fokus lag im Feld: bleibt er nicht erreichbar, wandert er ins Eingabefeld bzw. auf die Statuszeile
  function paint(keepFocus) {
    const p = cur;
    if (!p || !ui) return;
    const S = COLLECT_STUDENT[p.kind], m = readMine(p), left = leftOf(p, m), ok = accepting(p, m);
    ui.hint.textContent = S.hint(p.max);
    const hadIn = ui.form.contains(document.activeElement);
    ui.form.hidden = !ok;
    const text = p.ended ? COLLECT_STUDENT.ended(p.kind) : p.locked ? COLLECT_STUDENT.locked : !p.open ? COLLECT_ERRORS.not_open
      : !left ? (m.full && m.t.length < p.max ? COLLECT_ERRORS.full : S.done) : (sentNote ? sentNote + " " : "") + S.left(left);
    if (ui.state.textContent !== text) ui.state.textContent = text;   // Statuszeile: nur Änderungen ansagen
    ui.card.classList.toggle("closed", p.ended || p.locked || !p.open);
    ui.card.classList.toggle("done", !left);
    // eigene Einträge (nur auf diesem Gerät gemerkt)
    const mk = JSON.stringify(m.t);
    if (ui.mineList.dataset.k !== mk) {
      ui.mineList.dataset.k = mk;
      ui.mineList.replaceChildren(...m.t.map((t) => h("li", { class: p.kind === "cloud" ? "mine-term" : "mine-text", text: t })));
    }
    ui.mineBox.hidden = !m.t.length;
    if (keepFocus || hadIn) {
      const a = document.activeElement;
      if (ok && (a === ui.state || a === document.body || !a || !a.isConnected || hadIn)) { if (a !== ui.input) focusQuiet(ui.input); }
      else if (!ok && (hadIn || a === document.body || !a || !box.contains(a))) focusQuiet(ui.state);
    }
  }

  return {
    el: wrap,
    set(raw) {
      const p0 = raw ? cleanCollectState(raw) : null, p = p0 && isCollectKind(p0.kind) ? p0 : null;
      const k = p ? JSON.stringify([p.k, p.r, p.kind, p.q, p.max, p.open, p.locked, p.ended]) : "";
      const ak = allOn(p) ? JSON.stringify([p.total, p.items]) : "";
      if (k === key && ak === allKey) return;
      const id = p ? p.k + "|" + p.r + "|" + p.kind : "", wasAll = !!p && id === ident && !linger && allOn(cur);
      allKey = ak;
      // für alle sichtbar eben eingeschaltet (Nachtrag 68): einmal ansagen – neue Einträge kommen still dazu
      const sayAll = allOn(p) && !wasAll ? COLLECT_STUDENT.allSay[p.kind] : "";
      if (k === key) { cur = p; paintAll(); if (sayAll) say.textContent = sayAll; return; }   // nur neue Einträge: Eingabe, Entwurf und Fokus bleiben
      key = k;
      const had = box.contains(document.activeElement) && document.activeElement !== box;
      if (!p) {
        sentNote = ""; say.textContent = "";
        // die Folie ist weg (nächste Folie; „Sitzungscode zeigen“ seit Nachtrag 73 nicht mehr), während jemand hier war: das Feld bleibt ohne Eingabe stehen („Gerade wird nichts gesammelt …“),
        // bis der Fokus es verlässt – sonst fiele er auf die Seite; ein Entwurf im Feld bleibt, falls die Folie gleich wieder gezeigt wird
        if (had && cur && ui) { cur = { ...cur, open: false, locked: false, ended: false, forAll: false }; linger = true; paint(true); paintAll(); changed(); return; }
        cur = null; ident = ""; ui = null; linger = false; clear(box); changed(); return;
      }
      const other = id !== ident;
      cur = p; sentNote = ""; linger = false;
      if (other) {
        ident = id; ui = build(p);
        clear(box).append(ui.card);
        // neu geöffnet (bzw. nach „Ergebnis löschen“ neu begonnen) und von diesem Gerät noch nicht alles geschickt: ansagen
        say.textContent = (accepting(p, readMine(p)) ? COLLECT_NAME[p.kind] + ": " + p.q + OPEN_SAY[p.kind] + (sayAll ? " " : "") : "") + sayAll;
      } else if (sayAll) say.textContent = sayAll;
      paint(had);
      paintAll();
      changed();
    },
    get open() { return !!cur && accepting(cur, readMine(cur)); },
    get kind() { return cur ? cur.kind : null; },
  };
}

/* ---------- Schüler:innen: ganz unten „Wortwolke“ und „Textbündel“ ----------
   update(list) mit [{id, kind, q, items}] aus der Antwort des Servers (collectResultsForStudents: nur beendete Sammlungen, nur sichtbare Einträge); leer → kein
   Bereich. Wortwolken stehen sichtbar untereinander (Fragestellung + Wolke), jedes Textbündel ist ein aufklappbares Feld „Fragestellung · n Texte“ (zu beim
   ersten Erscheinen; was auf- oder zugeklappt ist, bleibt beim Neuladen der Daten). → {el, update} */
export function collectResults() {
  // box = die Bereiche (werden neu gezeichnet); live = bleibende, unsichtbare Live-Region: sagt ein Ergebnis an, das bei offener Seite dazukommt (nicht die, die
  // beim Öffnen der Seite schon da waren)
  const box = h("div", { class: "collectres-holder" }), live = h("p", { class: "sr-only", role: "status", "aria-live": "polite" });
  const wrap = h("div", { class: "collectres-wrap" }, box, live);
  let key = "", started = false;
  const open = new Map(), seen = new Set();
  function update(items) {
    const xs = (Array.isArray(items) ? items : []).filter((x) => x && isCollectKind(x.kind) && typeof x.q === "string" && x.q && Array.isArray(x.items)
      && x.items.some((y) => y && typeof y.t === "string" && y.t));
    const k = JSON.stringify(xs.map((x) => [x.id, x.kind, x.q, x.items]));
    const first = !started; started = true;
    if (k === key) return;
    const act = document.activeElement, hadId = act && box.contains(act) && act.closest("details") ? act.closest("details").dataset.id : null;
    for (const d of box.querySelectorAll("details")) open.set(d.dataset.id, d.open);
    key = k; clear(box);
    if (!xs.length) { live.textContent = ""; return; }
    const fresh = [];
    const idOf = (x, i) => x.kind + ":" + String(x.id || i);
    const clouds = xs.map((x, i) => [x, idOf(x, i)]).filter(([x]) => x.kind === "cloud"), texts = xs.map((x, i) => [x, idOf(x, i)]).filter(([x]) => x.kind === "texts");
    for (const [x, id] of [...clouds, ...texts]) { if (!seen.has(id)) { seen.add(id); fresh.push(x); } }
    if (clouds.length) {
      box.append(h("section", { class: "card collectresbox cloudres", id: "clouds-s", "aria-labelledby": "clouds-sh" }, h("h2", { id: "clouds-sh", text: CLOUD_TITLE }),
        ...clouds.map(([x, id]) => {
          const n = x.items.reduce((a, y) => a + (Number.isInteger(y.c) && y.c > 0 ? y.c : 0), 0);
          return h("div", { class: "cr-cloud", "data-id": id }, h("h3", { class: "cr-q", text: x.q }), h("p", { class: "cr-n muted small", text: unitText("cloud", n) }), cloudDom(x.items));
        })));
    }
    if (texts.length) {
      box.append(h("section", { class: "card collectresbox textsres", id: "texts-s", "aria-labelledby": "texts-sh" }, h("h2", { id: "texts-sh", text: TEXTS_TITLE }),
        h("p", { class: "hint", text: texts.length === 1 ? "Tippe auf die Frage, um die Texte zu sehen." : "Tippe auf eine Frage, um ihre Texte zu sehen." }),
        ...texts.map(([x, id]) => {
          const d = h("details", { class: "collectres", "data-id": id },
            h("summary", null, h("span", { class: "cr-q", text: x.q }), h("span", { class: "cr-n muted small", text: "· " + unitText("texts", x.items.length) })),
            h("div", { class: "cr-body" }, textsDom(x.items)));
          if (open.get(id)) d.open = true;
          d.addEventListener("toggle", () => open.set(id, d.open));
          return d;
        })));
    }
    if (fresh.length && !first) live.textContent = fresh.map((x) => (x.kind === "cloud" ? "Neue Wortwolke: " : "Neues Textbündel: ") + "„" + x.q + "“.").join(" ");
    if (hadId !== null) { const d = [...box.querySelectorAll("details")].find((x) => x.dataset.id === hadId) || box.querySelector("details"); if (d) d.querySelector("summary").focus({ preventScroll: true }); }
  }
  return { el: wrap, update };
}

/* ---------- Beamer (Beamerfenster, Beamergerät, Präsentationsansicht bei nur einem Bildschirm) ----------
   set(state) mit {k, kind, q, open, locked, ended, total, shown, items?}: ohne shown unten „Wortwolke · 12 Begriffe“ über der Folie, mit shown Fragestellung und
   Einträge groß über der Folie. Viele Einträge: kleiner (--many), passt es dann noch nicht, verkleinert fit() schrittweise (--fit), bis nichts mehr übersteht.
   → {el, set} */
const manyOf = (n, kind) => (kind === "cloud" ? (n > 90 ? 0.5 : n > 50 ? 0.62 : n > 25 ? 0.75 : n > 10 ? 0.88 : 1) : (n > 40 ? 0.55 : n > 20 ? 0.68 : n > 8 ? 0.82 : 1));
export function beamerCollect() {
  const el = h("div", { class: "bm-collect", hidden: true });
  let key = "", card = null, cardK = "", qEl = null, bodyEl = null, nEl = null;
  // überstehenden Inhalt schrittweise verkleinern (höchstens bis auf ein Drittel); ohne Maße (z. B. noch nicht sichtbar) bleibt es bei 1
  const fit = () => {
    if (!card || !card.isConnected || !el.classList.contains("shown")) return;
    let f = 1;
    card.style.setProperty("--fit", "1");
    for (let i = 0; i < 16; i++) {
      const over = card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1;
      if (!over || f <= 0.34) break;
      f = Math.max(0.34, Math.round(f * 0.86 * 100) / 100);
      card.style.setProperty("--fit", String(f));
    }
  };
  const later = () => { if (typeof requestAnimationFrame === "function") requestAnimationFrame(fit); };
  if (typeof ResizeObserver === "function") { try { new ResizeObserver(() => later()).observe(el); } catch {} }
  return {
    el,
    set(raw) {
      const p = raw ? cleanCollectState(raw) : null, shown = !!(p && p.shown && Array.isArray(p.items));
      const k = p ? JSON.stringify([p.k, p.kind, p.q, p.open, p.locked, p.ended, p.total, shown, shown ? p.items : null]) : "";
      if (k === key) return;
      key = k;
      if (!p) { el.hidden = true; el.classList.remove("shown"); clear(el); card = null; cardK = ""; return; }
      el.hidden = false;
      el.classList.toggle("shown", shown);
      el.dataset.kind = p.kind;
      const n = Number.isInteger(p.total) ? p.total : 0, state = p.ended ? "beendet" : p.locked ? "gesperrt" : "";
      if (!shown) {
        card = null; cardK = "";
        clear(el).append(h("p", { class: "bcl-badge" }, h("strong", { text: COLLECT_NAME[p.kind] }), " · " + unitText(p.kind, n) + (state ? " · " + state : "")));
        return;
      }
      // die Karte bleibt, solange es dieselbe Sammlung ist (sie erscheint nur einmal – neue Einträge tauschen nur den Inhalt)
      if (!card || cardK !== p.k + "|" + p.kind || card.parentNode !== el) {
        qEl = h("p", { class: "bcl-q" }); bodyEl = h("div", { class: "bcl-body" }); nEl = h("p", { class: "bcl-n" });
        card = h("div", { class: "bcl-card " + p.kind }, qEl, bodyEl, nEl); cardK = p.k + "|" + p.kind;
        clear(el).append(card);
      }
      qEl.textContent = p.q;
      card.style.setProperty("--many", String(manyOf(p.items.length, p.kind)));
      bodyEl.replaceChildren(p.kind === "cloud" ? cloudDom(p.items, { big: true, label: p.q }) : textsDom(p.items, { big: true }));
      nEl.textContent = unitText(p.kind, n) + (p.ended ? " · " + (p.kind === "cloud" ? "Wortwolke" : "Textbündel") + " beendet" : p.locked ? " · Eingabe gesperrt" : "");
      fit(); later();
    },
  };
}
