// wippeview.js – Argumentationswippe und Plenums-Argumente in der Live-Präsentation (Nachtrag 70 der Lehrkraft vom 07.12.2026; Regeln in public/wippe.js):
//  • wippeGraphic – die Wippe als SVG: links grün „Pro-Argumente“, rechts rot „Contra-Argumente“, Bausteine je Gewicht (±3 außen, ±1 in der Mitte, |w|-mal so hoch
//    wie ein Baustein auf ±1), der ganze Text im Baustein (bei mehr Text kleiner), Neigung in drei Zuständen. Bausteine sind Knöpfe (antippen = ändern).
//  • wippePng – dieselbe Wippe als Bilddatei (Canvas → PNG) mit Beurteilungsfrage
//  • studentWippes – die Fenster der Schüler:innen unter der Live-Präsentation: je freigeschalteter Wippe ein aufklappbares Fenster (aufgeklappt, zuklappbar),
//    das bleibt, auch wenn die Präsentation weiterblättert. Die Argumente liegen auf diesem Gerät (localStorage u.wippe.<Sitzung>) – beim Server nur, wenn die Wippe ausdrücklich freigegeben wird (4.H4).
//  • studentPlenum – Plenums-Argumente auf den Geräten: die Tabelle der Lehrkraft mitlesen, in der Phase „bewerten“ je Argument ein Gewicht der passenden Seite,
//    nach „Gruppenergebnis sichtbar machen“ das Gruppenergebnis (live). Nur solange die Folie gezeigt wird – nichts davon bleibt in der Sitzung.
//  • plenumBoard / beamerPlenum – Tabelle bzw. Gruppenergebnis groß (Beamer, Präsentationsansicht der Lehrkraft)
// Nur textContent – nie innerHTML. Die Farben der Wippe sind fest (sie ist ein Bild, auch im dunklen Modus auf Weiß – Kontrast AA).
import { h, clear, store, modal, downloadBlob, busy, rand } from "./ui.js";
import { NO_PERSONAL_DATA } from "./shared.js";
import { WIPPE_GEO as G, WIPPE_COLORS as C, WIPPE_TEXT as T, PLENUM_TEXT as PT, WIPPE_LIMITS, WEIGHTS, WIPPE_STORE_KEY, weightText, approxMeasure, wippeLayout,
  tiltText, wippeFileName, cleanLocalWippes, localUnlock, localArg, cleanArgText, cleanPlenumState, plenumResult, pointsText, plenumErrorText, PLENUM_ERRORS, questionKey, wippeTaskOf, isWeight, cleanShareCode, cleanShareItems } from "./wippe.js";

const SVGNS = "http://www.w3.org/2000/svg";
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined && v !== false) el.setAttribute(k, String(v));
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
export const WIPPE_FONT = '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
// Breite eines Textes in der Schrift der Bausteine (Canvas; ohne Canvas die Schätzung aus wippe.js)
let mctx;
export function canvasMeasure() {
  if (mctx === undefined) { try { mctx = document.createElement("canvas").getContext("2d"); } catch { mctx = null; } }
  if (!mctx) return approxMeasure;
  return (text, fs) => { mctx.font = "600 " + fs + "px " + WIPPE_FONT; return mctx.measureText(text).width; };
}
/* ---------- Beamer: eine freigegebene Wippe groß (Paket 4.H4 D) – nie mit Kürzel ----------
   set({q, items?} | null): ohne items die Frage „Wer zeigt seine Argumentationswippe?“ → {el, set} */
export const SHARE_ASK = "Wer zeigt seine Argumentationswippe?";
export function beamerShare() {
  const el = h("div", { class: "bm-share", hidden: true, "aria-live": "off" });
  let key = "";
  return {
    el,
    set(raw) {
      const p = raw && typeof raw.q === "string" ? { q: raw.q, items: cleanShareItems(raw.items) } : null;
      const k = p ? JSON.stringify(p) : "";
      if (k === key) return;
      key = k;
      el.hidden = !p;
      clear(el);
      if (!p) return;
      const g = p.items ? wippeGraphic({ label: p.q }) : null;
      if (g) g.set(p.items.map((x, i) => ({ id: i.toString(16).padStart(8, "0"), t: x.t, w: x.w })));
      el.append(h("div", { class: "bpl-card" }, h("p", { class: "bpl-kick", text: p.items ? T.title : SHARE_ASK }), h("p", { class: "bpl-q", text: p.q }), g ? g.el : null));
    },
  };
}
const hex8 = () => [...rand(4)].map((b) => b.toString(16).padStart(2, "0")).join("");

/* ---------- die Wippe als SVG ----------
   set(items) zeichnet neu (der drehbare Teil bleibt dasselbe Element – so gleitet die Neigung mit CSS-Übergang); onBlock(item, el) beim Antippen eines Bausteins.
   label = Name der Grafik für Screenreader (Beurteilungsfrage). → {el, set} */
export function wippeGraphic({ onBlock = null, label = "" } = {}) {
  const svg = s("svg", { class: "wippe-svg", xmlns: SVGNS, viewBox: "0 0 1000 400", role: "group", "aria-label": T.title + (label ? ": " + label : "") });
  const back = s("g", { class: "wippe-back" }), tilt = s("g", { class: "wippe-tilt" });
  svg.append(back, tilt);
  function set(items) {
    const L = wippeLayout(items, canvasMeasure()), beamMid = (G.BEAM_X0 + G.BEAM_X1) / 2;
    svg.setAttribute("viewBox", "0 0 " + L.width + " " + L.height);
    svg.dataset.tilt = L.tilt;
    // fest: Hintergrund, Boden, Drehpunkt
    const groundY = L.pivot.y + G.PIVOT_H;
    back.replaceChildren(
      s("rect", { x: 0, y: 0, width: L.width, height: L.height, rx: 18, fill: C.bg }),
      s("rect", { x: 60, y: groundY, width: L.width - 120, height: 8, rx: 4, fill: C.ground }),
      s("path", { d: "M" + L.pivot.x + " " + L.pivot.y + " L" + (L.pivot.x - 64) + " " + groundY + " L" + (L.pivot.x + 64) + " " + groundY + " Z", fill: C.pivot }));
    // drehbar: Balken mit Aufschrift, Gewichte der Zonen, Bausteine
    const kids = [
      s("rect", { x: G.BEAM_X0, y: L.beamY, width: beamMid - G.BEAM_X0, height: G.BEAM_H, rx: 6, fill: C.pro }),
      s("rect", { x: beamMid, y: L.beamY, width: G.BEAM_X1 - beamMid, height: G.BEAM_H, rx: 6, fill: C.contra }),
      s("text", { x: (G.BEAM_X0 + beamMid) / 2, y: L.beamY + G.BEAM_H / 2 + 7, "text-anchor": "middle", "font-size": 21, "font-weight": 700, fill: C.beamText, "font-family": WIPPE_FONT }, T.pro),
      s("text", { x: (beamMid + G.BEAM_X1) / 2, y: L.beamY + G.BEAM_H / 2 + 7, "text-anchor": "middle", "font-size": 21, "font-weight": 700, fill: C.beamText, "font-family": WIPPE_FONT }, T.contra),
    ];
    for (let z = 0; z < 6; z++) {
      const x = G.BEAM_X0 + (z + 0.5) * L.zoneW, w = [3, 2, 1, -1, -2, -3][z];
      kids.push(s("text", { x, y: L.beamY + G.BEAM_H + 22, "text-anchor": "middle", "font-size": 18, "font-weight": 700, fill: w > 0 ? C.proText : C.contraText, "font-family": WIPPE_FONT, "aria-hidden": "true" }, weightText(w)));
      if (z > 0 && z !== 3) kids.push(s("line", { x1: G.BEAM_X0 + z * L.zoneW, x2: G.BEAM_X0 + z * L.zoneW, y1: L.beamY + 6, y2: L.beamY + G.BEAM_H - 6, stroke: "#ffffff", "stroke-opacity": 0.55, "stroke-width": 2, "aria-hidden": "true" }));
    }
    for (const b of L.blocks) {
      const pro = b.side === "pro", lh = b.size * G.LINE, top = b.y + (b.height - b.lines.length * lh) / 2 + b.size * 0.88;
      const g = s("g", { class: "wippe-block " + b.side, "data-id": b.id, "data-w": b.w, ...(onBlock ? { role: "button", tabindex: "0", "aria-label": T.blockLabel(b) } : { "aria-label": T.blockLabel(b).replace(/ – zum Ändern antippen$/, "") }) },
        s("rect", { x: b.x, y: b.y, width: b.width, height: b.height, rx: 9, fill: pro ? C.proBg : C.contraBg, stroke: pro ? C.pro : C.contra, "stroke-width": 3 }),
        s("text", { x: b.x + b.width / 2, y: top, "text-anchor": "middle", "font-size": b.size, "font-weight": 600, fill: pro ? C.proText : C.contraText, "font-family": WIPPE_FONT, "aria-hidden": "true" },
          b.lines.map((line, i) => s("tspan", { x: b.x + b.width / 2, ...(i ? { dy: lh } : {}) }, line))));
      if (onBlock) {
        const item = (Array.isArray(items) ? items : []).find((x) => x.id === b.id);
        g.addEventListener("click", () => onBlock(item, g));
        g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onBlock(item, g); } });
      }
      kids.push(g);
    }
    tilt.replaceChildren(...kids);
    tilt.style.transformOrigin = L.pivot.x + "px " + L.pivot.y + "px";
    tilt.style.transform = "rotate(" + L.angle + "deg)";
    return L;
  }
  return { el: svg, set };
}

/* ---------- die Wippe als Bilddatei ----------
   w = {q, task, n, items} → Promise<Blob> (PNG, doppelte Auflösung). Überschrift „Argumentationswippe“, die Beurteilungsfrage, die Wippe, die Neigung als Satz. */
export async function wippePng(w, { scale = 2 } = {}) {
  try { if (document.fonts && document.fonts.load) await Promise.race([document.fonts.load("600 20px " + WIPPE_FONT), new Promise((r) => setTimeout(r, 1500))]); } catch {}
  const c0 = document.createElement("canvas"), m0 = c0.getContext("2d");
  const measure = (text, fs, weight = 600) => { m0.font = weight + " " + fs + "px " + WIPPE_FONT; return m0.measureText(text).width; };
  const L = wippeLayout(w.items, (t, fs) => measure(t, fs));
  const pad = 40, qLines = wrapBy(w.q, 34, L.width - 2 * pad, (t, fs) => measure(t, fs, 700));
  const head = pad + 26 + 14 + qLines.length * 34 * 1.2 + 18;
  const H = head + L.height + 60;
  const c = document.createElement("canvas");
  c.width = Math.round(L.width * scale); c.height = Math.round(H * scale);
  const x = c.getContext("2d");
  x.scale(scale, scale);
  x.fillStyle = C.bg; x.fillRect(0, 0, L.width, H);
  x.textBaseline = "alphabetic"; x.textAlign = "left";
  x.fillStyle = C.label; x.font = "700 22px " + WIPPE_FONT;
  x.fillText(T.title + (w.n > 0 ? " · " + T.slide(w.n) : "") + (w.code ? " · " + w.code : ""), pad, pad + 22);
  x.fillStyle = C.title; x.font = "700 34px " + WIPPE_FONT;
  qLines.forEach((line, i) => x.fillText(line, pad, pad + 26 + 14 + 34 + i * 34 * 1.2));
  x.save(); x.translate(0, head);
  const beamMid = (G.BEAM_X0 + G.BEAM_X1) / 2, groundY = L.pivot.y + G.PIVOT_H;
  x.fillStyle = C.ground; roundRect(x, 60, groundY, L.width - 120, 8, 4); x.fill();
  x.fillStyle = C.pivot; x.beginPath(); x.moveTo(L.pivot.x, L.pivot.y); x.lineTo(L.pivot.x - 64, groundY); x.lineTo(L.pivot.x + 64, groundY); x.closePath(); x.fill();
  x.translate(L.pivot.x, L.pivot.y); x.rotate((L.angle * Math.PI) / 180); x.translate(-L.pivot.x, -L.pivot.y);
  x.fillStyle = C.pro; roundRect(x, G.BEAM_X0, L.beamY, beamMid - G.BEAM_X0, G.BEAM_H, 6); x.fill();
  x.fillStyle = C.contra; roundRect(x, beamMid, L.beamY, G.BEAM_X1 - beamMid, G.BEAM_H, 6); x.fill();
  x.textAlign = "center"; x.fillStyle = C.beamText; x.font = "700 21px " + WIPPE_FONT;
  x.fillText(T.pro, (G.BEAM_X0 + beamMid) / 2, L.beamY + G.BEAM_H / 2 + 7);
  x.fillText(T.contra, (beamMid + G.BEAM_X1) / 2, L.beamY + G.BEAM_H / 2 + 7);
  x.font = "700 18px " + WIPPE_FONT;
  [3, 2, 1, -1, -2, -3].forEach((wt, z) => { x.fillStyle = wt > 0 ? C.proText : C.contraText; x.fillText(weightText(wt), G.BEAM_X0 + (z + 0.5) * L.zoneW, L.beamY + G.BEAM_H + 22); });
  for (const b of L.blocks) {
    const pro = b.side === "pro";
    x.fillStyle = pro ? C.proBg : C.contraBg; roundRect(x, b.x, b.y, b.width, b.height, 9); x.fill();
    x.strokeStyle = pro ? C.pro : C.contra; x.lineWidth = 3; x.stroke();
    x.fillStyle = pro ? C.proText : C.contraText; x.font = "600 " + b.size + "px " + WIPPE_FONT;
    const lh = b.size * G.LINE, top = b.y + (b.height - b.lines.length * lh) / 2 + b.size * 0.88;
    b.lines.forEach((line, i) => x.fillText(line, b.x + b.width / 2, top + i * lh));
  }
  x.restore();
  x.textAlign = "center"; x.fillStyle = C.label; x.font = "600 22px " + WIPPE_FONT;
  x.fillText(tiltText(L.tilt, L.sum), L.width / 2, H - 24);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/png"));
}
function roundRect(x, X, Y, W, H, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }
function wrapBy(text, fs, width, measure) {
  const words = String(text).split(" ").filter(Boolean), lines = [];
  let cur = "";
  for (const w of words) { const next = cur ? cur + " " + w : w; if (cur && measure(next, fs) > width) { lines.push(cur); cur = w; } else cur = next; }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

/* ---------- Schüler:innen: die eigenen Wippen ----------
   lessonId → {el, sync(list) (freigeschaltete Wippen aus den Daten der Sitzung [{n, q, task, at}]), live(w) (Wippe der gerade gezeigten Folie {k, n, q, task} bzw. null),
   showing (zeigt die Präsentation gerade eine Wippe?)}. Neu freigeschaltete Fenster erscheinen oben, aufgeklappt; die Seite sagt sie einmal an (ohne Fokuswechsel). */
export function studentWippes({ lessonId, store: keep = store, onChange = null, share = null, unshare = null }) {
  const KEY = WIPPE_STORE_KEY(lessonId);
  const read = () => { let o = null; try { o = JSON.parse(keep.get(KEY) || "null"); } catch {} return cleanLocalWippes(o); };
  const write = (d) => keep.set(KEY, JSON.stringify(d));
  const box = h("div", { class: "wippes-holder" }), say = h("p", { class: "sr-only", role: "status", "aria-live": "polite" });
  const wrap = h("div", { class: "wippes-wrap" }, say, box);
  const cards = new Map();   // id der Wippe → {el, …}
  let liveId = null, started = false;
  let mine = new Map();   // Schlüssel der Frage → eigene Freigabe {num, code, items} (Paket 4.H4 B)
  const changed = () => { if (onChange) { try { onChange(); } catch {} } };

  function unlock(w, announce) {
    const r = localUnlock(read(), w, Date.now());
    if (r.added || JSON.stringify(r.data) !== JSON.stringify(read())) write(r.data);
    render();
    if (r.added && announce) say.textContent = T.newSay(w.q);
  }
  function render() {
    const d = read(), list = d.list.slice().reverse();   // die neueste oben
    const ids = new Set(list.map((x) => x.id));
    for (const [id, c] of cards) if (!ids.has(id)) { c.el.remove(); cards.delete(id); }
    let prev = null;
    for (const w of list) {
      let c = cards.get(w.id);
      if (!c) { c = buildCard(w); cards.set(w.id, c); }
      c.update(w);
      if (prev ? prev.el.nextSibling !== c.el : box.firstChild !== c.el) { if (prev) prev.el.after(c.el); else box.prepend(c.el); }
      prev = c;
    }
    changed();
  }
  let seq = 0;
  function buildCard(w0) {
    const id = w0.id, no = ++seq, pre = "wippe-" + no;
    const cur = () => read().list.find((x) => x.id === id) || null;
    const slideP = h("p", { class: "wippe-slide" }), titleH = h("h2", { class: "wippe-q", id: pre + "-q" }), kick = h("span", { class: "wippe-kick", text: T.title });
    const summary = h("summary", null, h("span", { class: "wippe-sumrow" }, kick, titleH));
    const task = h("p", { class: "wippe-task", id: pre + "-task" });
    const g = wippeGraphic({ onBlock: (item, el) => edit(item, el), label: w0.q });
    const tiltP = h("p", { class: "wippe-tiltline" });
    const ta = h("textarea", { id: pre + "-arg", class: "wippe-arg", rows: "3", maxlength: String(WIPPE_LIMITS.arg * 2), autocomplete: "off", "aria-describedby": pre + "-hint " + pre + "-err" });
    const sel = weightSelect(pre + "-w", WEIGHTS, "aria-describedby", pre + "-err");
    const go = h("button", { class: "btn primary wippe-add", type: "submit" }, T.add);
    const err = h("p", { class: "err small hidden", role: "alert", id: pre + "-err" });
    const form = h("form", { class: "wippe-form", novalidate: true },
      h("div", { class: "wippe-row" },
        h("div", { class: "wippe-field" }, h("label", { for: pre + "-arg", text: T.argLabel }), ta),
        h("div", { class: "wippe-wfield" }, h("label", { for: pre + "-w", text: T.weightLabel }), sel),
        go),
      h("p", { class: "hint", id: pre + "-hint", text: T.argHint }), err);
    const st = h("p", { class: "wippe-st", role: "status" });
    const dl = h("button", { class: "btn wippe-dl", type: "button" }, T.download);
    // Freigeben für das Plenum (Paket 4.H4 B): Knopf bzw. Stand der Freigabe
    const shText = h("p", { class: "wippe-shared", role: "status" });
    const shGo = h("button", { class: "btn wippe-share", type: "button" }), shOff = h("button", { class: "btn small ghost wippe-unshare", type: "button" }, T.unshare);
    const shBox = h("div", { class: "wippe-sharebox" }, shText, shGo, shOff);
    const same = (a, b) => JSON.stringify(a.map((x) => [x.t, x.w])) === JSON.stringify(b.map((x) => [x.t, x.w]));
    function paintShare() {
      const w = cur(), own = mine.get(id), has = !!(share && w && w.items.length);
      shBox.hidden = !own && !has;
      const t = own ? T.shared(own.code, own.num) : "";
      if (shText.textContent !== t) shText.textContent = t;
      shGo.hidden = !has || (!!own && same(own.items, w.items));
      shGo.textContent = own ? T.shareUpdate : T.shareGo;
      shOff.hidden = !own;
    }
    shGo.addEventListener("click", () => {
      const w = cur(); if (!w) return;
      const inp = h("input", { type: "text", id: pre + "-code", class: "wippe-code", maxlength: "12", autocomplete: "off", "aria-describedby": pre + "-code-info " + pre + "-code-err" });
      const eErr = h("p", { class: "err small hidden", role: "alert", id: pre + "-code-err" });
      const bad = (msg) => { eErr.textContent = msg; eErr.classList.remove("hidden"); inp.setAttribute("aria-invalid", "true"); inp.focus(); return false; };
      modal({ title: T.shareTitle, onClose: () => setTimeout(() => { try { (shGo.hidden ? shOff : shGo).focus(); } catch {} }, 0),
        body: h("div", { class: "wippe-edit" }, h("label", { for: pre + "-code", text: T.codeLabel }), inp, h("p", { class: "hint", id: pre + "-code-info", text: T.shareInfo }), eErr),
        actions: [{ label: "Abbrechen" }, { label: T.shareOk, class: "primary", onClick: async () => {
          const code = cleanShareCode(inp.value);
          if (!code) return bad(T.badCode);
          try {
            const r = await share({ q: w.q, code, items: w.items.map((x) => ({ t: x.t, w: x.w })) });
            mine.set(id, r.share); paintShare();
          } catch (e) { return bad(e.message); }
        } }] });
    });
    shOff.addEventListener("click", () => busy(shOff, async () => {
      const w = cur(); if (!w) return;
      try { await unshare({ q: w.q }); mine.delete(id); paintShare(); st.textContent = T.unshared; (shGo.hidden ? ta : shGo).focus(); }
      catch (e) { st.textContent = e.message; }
    }));
    const body = h("div", { class: "wippe-body" }, slideP, task, h("figure", { class: "wippe-fig" }, g.el, h("figcaption", null, tiltP)), form, st,
      shBox, h("div", { class: "wippe-foot" }, dl, h("p", { class: "hint wippe-stored", text: T.stored })));
    const el = h("details", { class: "card wippebox", id: pre, open: true }, summary, body);
    el.addEventListener("toggle", () => { const r = localArg(read(), id, "fold", { closed: !el.open }); if (r.data) write(r.data); changed(); });
    const showErr = (t, field) => { err.textContent = t; err.classList.remove("hidden"); field.setAttribute("aria-invalid", "true"); };
    const hideErr = () => { err.classList.add("hidden"); err.textContent = ""; ta.removeAttribute("aria-invalid"); sel.removeAttribute("aria-invalid"); };
    ta.addEventListener("input", () => { if (!err.classList.contains("hidden")) hideErr(); });
    sel.addEventListener("change", () => { if (!err.classList.contains("hidden")) hideErr(); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const t = cleanArgText(ta.value), wv = Number(sel.value);
      if (t.error === "empty") { showErr(T.needText, ta); ta.focus(); return; }
      if (t.error === "too_long") { showErr(T.tooLong, ta); ta.focus(); return; }
      if (!isWeight(wv)) { showErr(T.needWeight, sel); sel.focus(); return; }
      const r = localArg(read(), id, "add", { id: hex8(), t: t.t, w: wv });
      if (r.error) { showErr(r.error === "many" ? T.many : T.imgFail, ta); return; }
      hideErr(); write(r.data);
      ta.value = ""; sel.value = "";
      const L = paint();
      st.textContent = T.added(wv) + " " + tiltText(L.tilt, L.sum);
      ta.focus();   // gleich das nächste Argument
    });
    dl.addEventListener("click", () => busy(dl, async () => {
      const w = cur();
      if (!w) return;
      try { downloadBlob(await wippePng(w), wippeFileName(w.q)); st.textContent = T.imgDone; }
      catch { st.textContent = T.imgFail; }
    }, "Bild wird erstellt …"));
    function paint() {
      const w = cur(), L = g.set(w ? w.items : []);
      tiltP.textContent = w && w.items.length ? tiltText(L.tilt, L.sum) : T.empty;
      paintShare();
      return L;
    }
    function edit(item, opener) {
      if (!item) return;
      const eTa = h("textarea", { id: pre + "-edit", class: "wippe-arg", rows: "3", maxlength: String(WIPPE_LIMITS.arg * 2), "aria-describedby": pre + "-edit-err" });
      eTa.value = item.t;
      const eSel = weightSelect(pre + "-edit-w", WEIGHTS);
      eSel.value = String(item.w);
      const eErr = h("p", { class: "err small hidden", role: "alert", id: pre + "-edit-err" });
      const back = () => { if (opener && opener.isConnected) { try { opener.focus(); } catch {} } else ta.focus(); };
      modal({ title: T.editTitle, onClose: () => setTimeout(back, 0),
        body: h("div", { class: "wippe-edit" }, h("label", { for: pre + "-edit", text: T.argLabel }), eTa, h("label", { for: pre + "-edit-w", text: T.weightLabel }), eSel, h("p", { class: "hint", text: NO_PERSONAL_DATA }), eErr),
        actions: [
          { label: T.remove, class: "danger", onClick: () => {
            const r = localArg(read(), id, "del", { id: item.id });
            if (r.data) { write(r.data); const L = paint(); st.textContent = T.removed + " " + tiltText(L.tilt, L.sum); opener = null; }
          } },
          { label: "Abbrechen" },
          { label: T.save, class: "primary", onClick: () => {
            const t = cleanArgText(eTa.value), wv = Number(eSel.value);
            const bad = (msg, f) => { eErr.textContent = msg; eErr.classList.remove("hidden"); f.setAttribute("aria-invalid", "true"); f.focus(); return false; };
            if (t.error === "empty") return bad(T.needText, eTa);
            if (t.error === "too_long") return bad(T.tooLong, eTa);
            if (!isWeight(wv)) return bad(T.needWeight, eSel);
            const r = localArg(read(), id, "edit", { id: item.id, t: t.t, w: wv });
            if (r.data) {
              write(r.data); const L = paint(); st.textContent = T.saved + " " + tiltText(L.tilt, L.sum);
              // der Baustein ist neu gezeichnet: den Fokus auf den neuen Baustein desselben Arguments
              const nb = g.el.querySelector('[data-id="' + item.id + '"]'); if (nb) opener = nb;
            }
          } },
        ] });
    }
    return {
      el,
      update(w) {
        slideP.textContent = T.slide(w.n);
        if (titleH.textContent !== w.q) titleH.textContent = w.q;
        g.el.setAttribute("aria-label", T.title + ": " + w.q);
        task.textContent = wippeTaskOf(w);
        paint();
        const open = !w.closed;
        if (el.open !== open && !el.contains(document.activeElement)) el.open = open;
        el.classList.toggle("onair", liveId === id);
      },
    };
  }
  return {
    el: wrap,
    sync(list) { for (const w of Array.isArray(list) ? list : []) if (w && typeof w.q === "string") unlock(w, started); started = true; render(); },
    live(w) {
      const id = w && typeof w.q === "string" ? questionKey(w.q) : null;
      const moved = id !== liveId;
      liveId = id;
      if (id) unlock(w, !read().list.some((x) => x.id === id));   // neu: ansagen; schon da: Folie und Aufgabe angleichen
      else if (moved) render();
    },
    shares(list) { mine = new Map((Array.isArray(list) ? list : []).map((x) => [questionKey(x.q), x])); render(); },
    get showing() { return !!liveId; },
  };
}
function weightSelect(id, weights, ...attrs) {
  const sel = h("select", { id, class: "wippe-weight" }, h("option", { value: "", text: T.weightNone }), weights.map((w) => h("option", { value: String(w), text: T.weightOpt(w) })));
  for (let i = 0; i + 1 < attrs.length; i += 2) sel.setAttribute(attrs[i], attrs[i + 1]);
  return sel;
}

/* ---------- Plenums-Argumente: Tabelle bzw. Gruppenergebnis ----------
   state = geprüfter Stand (cleanPlenumState). rateCell(arg) → Element in der Zeile (nur Schüler:innen beim Bewerten); big = Beamer. Mit shown und res: das
   Gruppenergebnis (je Seite nach Punkten, das stärkste am größten, darunter klein die Punkte). → Element */
export function plenumBoard(state, { big = false, rateCell = null, result = null } = {}) {
  const showRes = result === null ? !!(state && state.shown && Array.isArray(state.res)) : result;
  const wrap = h("div", { class: "plenum-board" + (big ? " big" : "") + (showRes ? " result" : "") });
  if (!state) return wrap;
  if (showRes) {
    const r = plenumResult(state);
    wrap.append(h("p", { class: "plenum-res-h", text: PT.result + (Number.isInteger(state.voters) ? " · " + (state.voters === 1 ? "1 Gerät hat bewertet" : state.voters + " Geräte haben bewertet") : "") }));
    const col = (side, list) => h("div", { class: "plenum-col " + side, role: "group", "aria-label": side === "pro" ? T.pro : T.contra },
      h("h3", { class: "plenum-col-h", text: side === "pro" ? T.pro : T.contra }),
      list.length ? h("ol", { class: "plenum-res" }, list.map((x) => {
        const li = h("li", { class: "plenum-res-item" + (x.top ? " top" : "") }, h("span", { class: "plenum-res-t", text: x.t }), h("span", { class: "plenum-pts", text: pointsText(x.s, x.c) }));
        li.style.setProperty("--s", String(x.size));
        return li;
      })) : h("p", { class: "muted small", text: PT.none }));
    wrap.append(h("div", { class: "plenum-cols" }, col("pro", r.pro), col("contra", r.contra)));
    return wrap;
  }
  const col = (side) => {
    const xs = state.args.filter((a) => a.side === side);
    return h("div", { class: "plenum-col " + side, role: "group", "aria-label": side === "pro" ? T.pro : T.contra },
      h("h3", { class: "plenum-col-h", text: side === "pro" ? T.pro : T.contra }),
      xs.length ? h("ul", { class: "plenum-args", role: "list" }, xs.map((a) => h("li", { class: "plenum-arg", "data-id": a.id }, h("span", { class: "plenum-arg-t", text: a.t }), rateCell ? rateCell(a) : null)))
        : h("p", { class: "muted small", text: PT.none }));
  };
  wrap.append(h("div", { class: "plenum-cols" }, col("pro"), col("contra")));
  return wrap;
}

/* ---------- Schüler:innen: Plenums-Argumente unter der Live-Präsentation ----------
   set(raw) mit dem Stand der Live-Verbindung (bzw. null); rate(k, arg, w) → Promise (wirft mit code „plenum_…“). Die eigene Bewertung merkt sich nur diese Seite
   (Arbeitsspeicher) – die Summen sieht hier niemand, bis die Lehrkraft das Gruppenergebnis sichtbar macht. → {el, set, open, phase} */
export function studentPlenum({ rate, onChange = null }) {
  const box = h("div", { class: "plenumbox-holder" }), say = h("p", { class: "sr-only", role: "status", "aria-live": "polite" });
  const wrap = h("div", { class: "plenumbox-wrap" }, say, box);
  const mine = new Map();   // k → Map(arg → w)
  let cur = null, key = "", listKey = "", resKey = "", ident = "", card = null, hint = null, resBox = null, listBox = null;
  const changed = () => { if (onChange) { try { onChange(); } catch {} } };
  function rateCell(a) {
    const my = (mine.get(cur.k) || new Map()).get(a.id) || 0;
    const id = "plenum-r-" + a.id;
    const sel = h("select", { id, class: "plenum-rate", "aria-label": PT.rateLabel(a) },
      h("option", { value: "0", text: PT.rateNone }), WEIGHTS.filter((w) => (a.side === "pro" ? w > 0 : w < 0)).sort((x, y) => Math.abs(x) - Math.abs(y)).map((w) => h("option", { value: String(w), text: weightText(w) })));
    sel.value = String(my);
    const note = h("span", { class: "plenum-rate-st small", role: "status" });
    sel.addEventListener("change", async () => {
      const k = cur.k, w = Number(sel.value), before = (mine.get(k) || new Map()).get(a.id) || 0;
      sel.disabled = true; note.textContent = "";
      try {
        await rate(k, a.id, w);
        if (!mine.has(k)) mine.set(k, new Map());
        if (w) mine.get(k).set(a.id, w); else mine.get(k).delete(a.id);
        note.textContent = PT.rated;
      } catch (ex) {
        sel.value = String(before);
        const code = ex && typeof ex.code === "string" ? ex.code.replace(/^plenum_/, "") : "";
        note.textContent = Object.hasOwn(PLENUM_ERRORS, code) ? plenumErrorText(code) : (ex && ex.message) || plenumErrorText("");
      } finally { sel.disabled = false; changed(); }
    });
    return h("span", { class: "plenum-rate-cell" }, sel, note);
  }
  // zwei Teile, getrennt neu gezeichnet: das Gruppenergebnis (ändert sich mit jeder Bewertung) und die Liste zum Mitlesen bzw. Bewerten (nur bei neuen Argumenten
  // bzw. einer neuen Phase) – so schließt keine neue Bewertung eines anderen Geräts die Auswahl, die gerade unter dem Finger offen ist
  function paint() {
    const p = cur;
    if (!p) { clear(box); card = null; listKey = ""; resKey = ""; return; }
    const rating = p.phase === "rate" && !p.done;
    if (!card) {
      hint = h("p", { class: "hint plenum-hint" }); resBox = h("div", { class: "plenum-resbox" }); listBox = h("div", { class: "plenum-listbox" });
      card = h("section", { class: "card plenumbox", "aria-labelledby": "plenum-h" }, h("p", { class: "wippe-kick", text: PT.title }), h("h2", { id: "plenum-h" }), hint, resBox, listBox);
      clear(box).append(card);
    }
    const hd = card.querySelector("#plenum-h");
    if (hd.textContent !== p.q) hd.textContent = p.q;
    const ht = p.shown ? PT.resultNote + (rating ? " " + PT.rateMore : "") : rating ? PT.rate : p.done ? PT.done : PT.collect;
    if (hint.textContent !== ht) hint.textContent = ht;
    const rk = p.shown ? JSON.stringify([p.k, p.args, p.res, p.voters]) : "";
    if (rk !== resKey) { resKey = rk; resBox.replaceChildren(...(p.shown ? [plenumBoard(p, { result: true })] : [])); }
    const lk = JSON.stringify([p.k, p.phase, !!p.done, p.args]);
    if (lk !== listKey) {
      listKey = lk;
      const hadFocus = listBox.contains(document.activeElement) ? document.activeElement.id : "";
      listBox.replaceChildren(...(p.shown && !rating ? [] : [plenumBoard(p, { result: false, rateCell: rating ? rateCell : null })]));
      if (hadFocus) { const el = document.getElementById(hadFocus); if (el) { try { el.focus({ preventScroll: true }); } catch {} } }
    }
  }
  return {
    el: wrap,
    set(raw) {
      const p = raw ? cleanPlenumState(raw) : null;
      const k = p ? JSON.stringify([p.k, p.q, p.phase, !!p.done, p.shown, p.args, p.shown ? [p.res, p.voters] : null]) : "";
      if (k === key) return;
      key = k;
      const id = p ? p.k + "|" + p.phase + "|" + !!p.done + "|" + p.shown : "";
      const sayNow = p && id !== ident ? (p.shown ? PT.result + ": " + p.q : p.done ? PT.done : p.phase === "rate" ? PT.title + ": " + PT.rate : PT.title + ": " + p.q) : "";
      ident = id;
      if (cur && p && cur.k !== p.k) { clear(box); card = null; listKey = ""; resKey = ""; }
      cur = p;
      paint();
      if (sayNow) say.textContent = sayNow;
      changed();
    },
    get open() { return !!cur; },
    get phase() { return cur ? (cur.done ? "collect" : cur.phase) : null; },
  };
}

/* ---------- Beamer: Plenums-Argumente groß über der Folie ----------
   set(state | null) – die Tabelle (Eintragen und Bewerten) bzw. das Gruppenergebnis; passt sich der Fläche an (CSS). → {el, set} */
export function beamerPlenum() {
  const el = h("div", { class: "bm-plenum", hidden: true, "aria-live": "off" });
  let key = "";
  return {
    el,
    set(raw) {
      const p = raw ? cleanPlenumState(raw) : null;
      const k = p ? JSON.stringify([p.q, p.phase, p.shown, p.args, p.shown ? [p.res, p.voters] : null]) : "";
      if (k === key) return;
      key = k;
      el.hidden = !p;
      clear(el);
      if (!p) return;
      const many = p.args.length > 16 ? 0.72 : p.args.length > 10 ? 0.85 : 1;
      const card = h("div", { class: "bpl-card" }, h("p", { class: "bpl-kick", text: PT.title }), h("p", { class: "bpl-q", text: p.q }), plenumBoard(p, { big: true }));
      card.style.setProperty("--many", String(many));
      el.append(card);
    },
  };
}
