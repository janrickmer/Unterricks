// ui.js – kleine DOM-Hilfen, API-Aufrufe, Speicher, Dialoge (samt Tastaturfokus im Dialog). Fremde Daten nur per textContent (nie innerHTML).

/* Element bauen: h("div", {class: "x", onclick: fn, text: "…"}, kind1, kind2) */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
/* für el.append(...nn(a, b, …)): leere Teile (null/undefined/false) weglassen – das native append schriebe sonst „null“ */
export const nn = (...kids) => kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false);
export const clear = (el) => { while (el.firstChild) el.firstChild.remove(); return el; };

/* ---------- Speicher (kann im privaten Modus fehlen) ---------- */
const mem = new Map();
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem.has(k) ? mem.get(k) : null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { mem.set(k, v); } },
  del(k) { try { localStorage.removeItem(k); } catch { mem.delete(k); } },
};
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
export function deviceId() {
  let d = store.get("u.dev");
  if (!d || !/^[A-Za-z0-9_-]{22,64}$/.test(d)) { d = b64u(rand(32)); store.set("u.dev", d); }
  return d;
}

/* ---------- API ---------- */
/* Server-Adresse: leer = gleiche Herkunft (Seite läuft auf dem Worker). Auf GitHub Pages trägt der Build die Worker-Adresse als
 * <meta name="unterricks-api" content="https://…"> ein; Pfade des Servers („/api/…“, auch signierte Links aus Antworten) gehen dann dorthin. */
const apiMeta = typeof document !== "undefined" ? document.querySelector('meta[name="unterricks-api"]') : null;
export const API = apiMeta && /^(https:\/\/[a-z0-9.-]+|http:\/\/(localhost|127\.0\.0\.1):\d+)$/i.test(apiMeta.getAttribute("content") || "") ? apiMeta.getAttribute("content") : "";
export const apiUrl = (u) => (typeof u === "string" && u.startsWith("/api/") ? API + u : u);
export const wsUrl = (path) => (API || location.origin).replace(/^http/, "ws") + path;
export class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data || {}; this.code = (data && data.code) || ""; }
}
/* ---------- Laufende Arbeiten (S24): Speichern, Hochladen, Herunterladen, Umwandeln ----------
 * Solange etwas davon läuft, lädt Unterricks nach einem Update nie von selbst neu (update.js): Anfragen, die etwas ändern (alles außer GET/HEAD),
 * Uploads, Aktionen hinter busy(), mit trackWork() angemeldete Arbeiten (z. B. Folien erzeugen) und – einige Sekunden – ein gerade begonnener Download. */
let working = 0, downloadUntil = 0;
export function trackWork(p) {
  working++;
  let done = false;
  const end = () => { if (!done) { done = true; working--; } };
  Promise.resolve(p).then(end, end);
  return p;
}
export const workPending = () => working > 0 || Date.now() < downloadUntil;
export async function api(method, path, o = {}) {
  if (!/^(GET|HEAD)$/i.test(method)) { working++; try { return await apiCall(method, path, o); } finally { working--; } }
  return apiCall(method, path, o);
}
async function apiCall(method, path, o) {
  const headers = { ...(o.headers || {}) };
  if (o.token) headers.Authorization = "Bearer " + o.token;
  let body;
  if (o.raw !== undefined) body = o.raw;
  else if (o.body !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(o.body); }
  let res;
  try { res = await fetch(apiUrl(path), { method, headers, body, cache: "no-store", credentials: "omit", signal: o.signal }); }
  catch (e) { if (e && e.name === "AbortError") throw e; throw new ApiError("Keine Verbindung zum Server. Bitte Internetverbindung prüfen.", 0); }
  if (o.stream && res.ok && (res.headers.get("content-type") || "").includes("text/event-stream")) return res;
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok || !data || data.ok !== true) {
    const msg = (data && data.error) || (res.status === 413 ? "Die Datei ist zu groß." : "Fehler " + res.status);
    throw new ApiError(msg, res.status, data);
  }
  return data;
}
/* Datei-Upload mit Fortschritt (XMLHttpRequest, weil fetch keinen Upload-Fortschritt meldet) */
export function upload(path, file, token, onProgress, contentType) {
  return trackWork(new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", apiUrl(path));
    if (token) x.setRequestHeader("Authorization", "Bearer " + token);
    x.setRequestHeader("Content-Type", contentType || file.type || "application/octet-stream");
    x.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    x.onload = () => {
      let d = null; try { d = JSON.parse(x.responseText); } catch {}
      if (x.status >= 200 && x.status < 300 && d && d.ok) resolve(d);
      else reject(new ApiError((d && d.error) || "Hochladen fehlgeschlagen (" + x.status + ").", x.status, d));
    };
    x.onerror = () => reject(new ApiError("Keine Verbindung zum Server.", 0));
    x.send(file);
  }));
}

/* ---------- Rückmeldungen ---------- */
export function toast(msg, type = "", ms = 4200) {
  const box = document.getElementById("toasts"), last = box.lastElementChild;
  // gleiche Meldung nicht stapeln, sondern nur länger zeigen
  if (last && last.textContent === msg) { clearTimeout(last._t); last._t = setTimeout(() => last.remove(), ms); return; }
  const t = h("div", { class: "toast " + type, text: msg });
  box.append(t);
  t._t = setTimeout(() => t.remove(), ms);
  placeToasts();
}
/* Meldungen über einem offenen Dialog (Prüfung von Nachtrag 25, WCAG 2.4.11): Verdecken sie das fokussierte Element (am Handy z. B. den Knopf unten im
   Dialog, den man gerade gedrückt hat), wandern sie an den anderen Rand des Bildschirms – sonst bleiben sie, wo sie sind (auch auf den Seiten) */
const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
function placeToasts() {
  const box = typeof document !== "undefined" && document.getElementById("toasts");
  if (!box) return;
  if (!layers.length) { box.classList.remove("flip"); return; }
  const a = document.activeElement;
  if (!box.firstElementChild || !a || a === document.body || !a.getBoundingClientRect) return;
  const r = a.getBoundingClientRect(), before = overlap(r, box.getBoundingClientRect());
  if (!before) return;
  box.classList.toggle("flip");
  if (overlap(r, box.getBoundingClientRect()) > before) box.classList.toggle("flip");   // am anderen Rand wäre es schlimmer: zurück
}
/* Ein Programmteil ließ sich nicht laden (update.js, lazy()): Der Fehler zeigt selbst den passenden Hinweis mit „Neu laden“ statt einer Meldung */
export function errToast(e) {
  if (e && e.moduleLoad === true && typeof e.report === "function") { e.report(); return; }
  toast(e && e.message ? e.message : String(e), "err", 7000);
}

/* Knopf während einer Aktion sperren und Drehsymbol zeigen */
export async function busy(btn, fn, label) {
  if (!btn || btn.disabled) return;
  const old = Array.from(btn.childNodes);
  btn.disabled = true; btn.setAttribute("aria-busy", "true");
  clear(btn).append(h("span", { class: "spin", "aria-hidden": "true" }), label || "Bitte warten …");
  working++;
  try { return await fn(); }
  finally { working--; btn.disabled = false; btn.removeAttribute("aria-busy"); clear(btn).append(...old); }
}

/* ---------- Dialogebenen (Nachtrag 25): Der Tastaturfokus bleibt im obersten offenen Dialog ----------
 * openLayer(el, { onEscape, opener, beforeTab }) meldet einen Dialog bzw. eine Ebene über der Seite an: modal(), die Codefolie „Für den Beamer
 * zeigen“, den Präsentationsmodus, „Buchstabe freigeschaltet“ im Escape-Room und das Vollbild von Folienfenster und Live-Fenster. Nur die oberste
 * Ebene behandelt Tab und Esc: Tab und Umschalt+Tab bleiben in ihr (vom letzten erreichbaren Element zum ersten und umgekehrt; liegt der Fokus auf
 * body, außerhalb oder auf einem gerade gesperrten bzw. entfernten Element, geht Tab zum ersten, Umschalt+Tab zum letzten), Esc ruft onEscape
 * (ohne onEscape bleibt Esc bei der Ebene bzw. beim Browser – Vollbild). Ausgeblendete, gesperrte, inerte Elemente und tabindex="-1" zählen nicht;
 * eine Gruppe von Optionsfeldern ist ein Halt (wie im Browser). Eigene Tastenhandler laufen vorher (die Ebenen hören am Fenster): wer
 * preventDefault() aufruft, behält die Taste (z. B. „Beamer verbinden“ und „Timer“ im Präsentationsmodus).
 * Solange eine Ebene offen ist, sind die übrigen Kinder von <body> inert – Tastatur, Maus und der Lesecursor von VoiceOver bleiben in der Ebene.
 * Ausgenommen sind die Meldungen (#toasts, Live-Region) und das Element im Vollbild. release() hebt das sofort auf, restore() gibt den Fokus
 * zurück: an den Auslöser (falls noch da und fokussierbar), sonst an die Ebene darunter – nie, wenn der Fokus schon woanders steht. Wird eine Ebene
 * ohne release() entfernt (Seitenwechsel, Test), räumt ein MutationObserver sie ab; nichts bleibt inert.
 * Fokus wiederfinden (Prüfung von Nachtrag 25): Wurde der Auslöser inzwischen neu gezeichnet (z. B. die Zeile eines Links nach „Bearbeiten“), geht
 * der Fokus auf das neue Element an seinem Platz (gleiche Art und Beschriftung); wurde er entfernt (gelöscht), auf den ersten Knopf bzw. Link des
 * Eintrags, der jetzt an seiner Stelle steht – nie auf ein Eingabefeld und nie über die Grenze der Seite (#app) hinweg (ein Seitenwechsel setzt
 * seinen Fokus selbst). Hing der Auslöser in einem inzwischen geschlossenen Dialog (Dialog A öffnet B und schließt sich), gilt der Auslöser von A.
 * Zeichnet die Seite den Auslöser erst kurz nach dem Schließen neu (Löschen nach der Rückfrage), passt eine Wache noch bis zur nächsten Eingabe
 * (höchstens 10 s) auf. Ebenso im offenen Dialog: Fällt der Fokus auf body, weil das fokussierte Element neu gezeichnet oder gesperrt wurde (busy),
 * kommt er auf das neue bzw. – wieder bedienbar – dasselbe Element zurück; nicht nach einem Mausklick (der Präsentationsmodus nimmt Knöpfen den
 * Fokus nach einem Klick bewusst wieder, damit die Leertaste weiter blättert) und nie, wenn der Fokus schon woanders steht. */
const NATIVE = "a[href], area[href], button, input, select, textarea, iframe, summary, audio[controls], video[controls]", STOPS = NATIVE + ", [contenteditable], [tabindex]";
const layers = [], inerted = new Set();
let layerMo = null, layerKeys = false, layerSeq = 0, guard = null, lastPointer = -1e9, pointerAt = null;
const fsNow = () => document.fullscreenElement || document.webkitFullscreenElement || null;
const nowMs = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
function shown(el) {
  if (typeof el.checkVisibility === "function") return el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true });
  if (el.getClientRects && !el.getClientRects().length) return false;
  const cs = typeof window !== "undefined" && window.getComputedStyle ? window.getComputedStyle(el) : null;
  return !cs || cs.visibility !== "hidden";
}
/* fokussierbar (auch tabindex="-1"): verbunden, sichtbar, nicht gesperrt, nicht inert */
const canFocus = (el) => !!el && el.nodeType === 1 && el.isConnected && !el.matches(":disabled") && !el.closest("[inert]") && shown(el);
function isStop(el) {
  const ti = el.getAttribute("tabindex");
  if (ti !== null && /^\s*-\d/.test(ti)) return false;
  if (el.tagName === "INPUT" && el.type === "hidden") return false;
  if (el.tagName === "SUMMARY" && ti === null) { const d = el.parentElement; if (!d || d.tagName !== "DETAILS" || [...d.children].find((c) => c.tagName === "SUMMARY") !== el) return false; }
  if (el.getAttribute("contenteditable") === "false" && ti === null && !el.matches(NATIVE)) return false;
  return canFocus(el);
}
/* per Tab erreichbare Elemente in root (Reihenfolge des Dokuments) */
export const tabbables = (root) => [...root.querySelectorAll(STOPS)].filter(isStop);
function stopsOf(root) {   // Halte; Optionsfelder gleichen Namens bilden einen Halt
  const out = [], groups = new Map();
  for (const el of tabbables(root)) {
    const k = el.tagName === "INPUT" && el.type === "radio" && el.name ? el.name : null;
    if (k === null) { out.push([el]); continue; }
    if (!groups.has(k)) { groups.set(k, []); out.push(groups.get(k)); }
    groups.get(k).push(el);
  }
  return out;
}
/* Tab bzw. Umschalt+Tab (Ereignis e) in root halten → true, wenn der Fokus versetzt wurde (dann mit preventDefault) */
export function keepTab(e, root) {
  const list = stopsOf(root), back = !!e.shiftKey, a = document.activeElement;
  const to = (s) => {
    e.preventDefault();
    const t = s && (s.find((x) => x.checked) || (back ? s[s.length - 1] : s[0]));
    if (t) { try { t.focus(); } catch {} }
    return true;
  };
  if (!list.length) return to(null);
  if (!a || a === document.body || a === root || !root.contains(a)) return to(back ? list[list.length - 1] : list[0]);
  const i = list.findIndex((s) => s.includes(a));
  if (i < 0) {   // fokussiert, aber kein Halt (tabindex="-1", Scrollbereich): vom Platz im Dokument aus weiter (4 = folgt, 2 = davor)
    if (!back) return to(list.find((s) => a.compareDocumentPosition(s[0]) & 4) || list[0]);
    return to([...list].reverse().find((s) => a.compareDocumentPosition(s[s.length - 1]) & 2) || list[list.length - 1]);
  }
  if (back && i === 0) return to(list[list.length - 1]);
  if (!back && i === list.length - 1) return to(list[0]);
  return false;   // dazwischen: der Browser geht weiter (auch durch Optionsfelder und Scrollbereiche)
}
/* ---- Fokus wiederfinden: Spur eines Elements = Art, Beschriftung und sein Platz in jedem Vorfahren bis root (ausschließlich; in der Seite höchstens
   bis unter #app – render() ersetzt alles darin, ein Element einer anderen Seite wäre kein Ersatz) ---- */
const TEXT_TYPES = /^(text|search|email|url|tel|password|number|date|datetime-local|month|week|time)$/;
const isTexty = (el) => el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el.tagName === "INPUT" && TEXT_TYPES.test((el.getAttribute("type") || "text").toLowerCase()))
  || (el.hasAttribute("contenteditable") && el.getAttribute("contenteditable") !== "false");   // Eingabefelder (am iPad öffnete der Fokus die Tastatur)
const keyOf = (el) => el.tagName + "|" + (el.getAttribute("type") || "") + "|" + (el.getAttribute("name") || "") + "|" + (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 120);
function traceOf(el, root) {
  if (!el || el.nodeType !== 1 || !el.isConnected || el === document.body) return null;
  const top = root && root.isConnected ? root : document.body, tag = el.tagName.toLowerCase(), key = keyOf(el);
  const same = [...top.querySelectorAll(tag)].filter((x) => keyOf(x) === key), all = [...top.querySelectorAll(STOPS)], path = [];
  for (let a = el.parentElement; a && a !== top && a !== document.body && a.id !== "app"; a = a.parentElement) {
    const s = same.filter((x) => a.contains(x));
    path.push({ a, i: s.indexOf(el), n: s.length, pos: all.filter((x) => a.contains(x)).indexOf(el) });
  }
  return { el, root: top, tag, key, path };
}
/* → { el } (gefunden), "wait" (sein Platz ist gerade leer – vielleicht kommt er gleich neu; nur mit patient) oder null */
const PATIENCE_MS = 1500;
function findAgain(t, patient = false) {
  if (!t) return null;
  if (canFocus(t.el)) return { el: t.el };
  const id = t.el.id, byId = id && t.root.isConnected ? document.getElementById(id) : null;
  if (byId && byId !== t.el && t.root.contains(byId) && canFocus(byId)) return { el: byId };   // neu gezeichnet, mit derselben id
  for (const p of t.path) {
    if (!p.a.isConnected) continue;
    const same = [...p.a.querySelectorAll(t.tag)].filter((x) => keyOf(x) === t.key);
    if (p.i >= 0 && same.length === p.n && same[p.i] !== t.el && canFocus(same[p.i])) return { el: same[p.i] };   // neu gezeichnet: das neue an seinem Platz
    if (p.pos < 0) return null;
    const all = [...p.a.querySelectorAll(STOPS)], st = all.filter(isStop);
    if (!st.length) { if (patient) return "wait"; continue; }   // leer (z. B. der letzte Eintrag gelöscht): erst kurz warten, dann eine Ebene höher
    // entfernt: der erste Knopf bzw. Link (kein Eingabefeld) des Eintrags, der jetzt an seiner Stelle steht (bzw. des letzten)
    const c = all.slice(Math.min(p.pos, all.length - 1)).find(isStop) || st[st.length - 1];
    let item = c; while (item.parentElement && item.parentElement !== p.a) item = item.parentElement;
    const x = (item.matches(STOPS) ? [item, ...tabbables(item)] : tabbables(item)).find((y) => isStop(y) && !isTexty(y));
    return x ? { el: x } : null;
  }
  return null;
}
const focusEl = (x) => { try { x.focus(); } catch {} return document.activeElement === x; };
const onBody = () => { const a = document.activeElement; return !a || a === document.body; };
/* Wache nach dem Schließen: Der Fokus steht wieder auf dem Auslöser (bzw. seinem Ersatz) – zeichnet die Seite ihn kurz danach neu oder entfernt ihn
   (z. B. nach „Löschen“), bekommt das Element an seinem Platz den Fokus. Endet mit der nächsten Eingabe, einem neuen Dialog oder nach 10 s. */
function armGuard(el, trace) { guard = { el, trace: trace || traceOf(el, null), since: nowMs(), timer: null }; watch(); }
function checkGuard() {
  const g = guard;
  if (!g) return;
  const age = nowMs() - g.since;
  if (age > 10000 || layers.length) { guard = null; watch(); return; }
  if (!onBody()) return;
  // der Auslöser ist noch da, aber gerade gesperrt bzw. ausgeblendet (z. B. busy() um den Dialog): erst warten, bis er wieder bedienbar ist
  if (g.el && g.el.isConnected) { if (g.pending && canFocus(g.el)) { g.pending = false; focusEl(g.el); } return; }
  const r = findAgain(g.trace, age < PATIENCE_MS);
  if (r === "wait") { if (!g.timer) g.timer = setTimeout(() => { g.timer = null; checkGuard(); }, PATIENCE_MS + 50); return; }
  guard = null; watch();
  if (r && r.el) focusEl(r.el);
}
/* im offenen Dialog: Fokus auf body gefallen, weil das fokussierte Element neu gezeichnet bzw. gesperrt wurde → das neue bzw. (wieder bedienbar) dasselbe */
function keepFocus() {
  const L = layers[layers.length - 1];
  if (!L || !L.cur || L.curPointer || !onBody()) return;
  if (L.cur.isConnected) { if (canFocus(L.cur) && L.el.contains(L.cur)) focusEl(L.cur); return; }   // gesperrt: warten, bis es wieder bedienbar ist
  if (!L.lostAt) L.lostAt = nowMs();
  const r = findAgain(L.curTrace, nowMs() - L.lostAt < PATIENCE_MS);
  if (r === "wait") { if (!L.waitT) L.waitT = setTimeout(() => { L.waitT = null; keepFocus(); }, PATIENCE_MS + 50); return; }
  L.cur = null;
  if (r && r.el && L.el.contains(r.el)) focusEl(r.el);
}
function watch() {   // ein MutationObserver, solange eine Ebene offen ist oder die Wache aufpasst
  const need = layers.length > 0 || !!guard;
  if (need && !layerMo && typeof MutationObserver === "function") {
    layerMo = new MutationObserver(() => { pruneLayers(true); keepFocus(); checkGuard(); });
    layerMo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "hidden", "inert"] });
  } else if (!need && layerMo) { layerMo.disconnect(); layerMo = null; }
}
function syncLayers() {
  const top = layers[layers.length - 1], fs = fsNow(), want = new Set();
  if (top) for (const c of document.body.children) if (!c.contains(top.el) && c.id !== "toasts" && !(fs && c.contains(fs))) want.add(c);
  for (const el of [...inerted]) if (!want.has(el)) { el.removeAttribute("inert"); inerted.delete(el); }
  for (const el of want) if (!inerted.has(el) && !el.hasAttribute("inert")) { el.setAttribute("inert", ""); inerted.add(el); }
  watch();
}
function pruneLayers(refocus) {
  let gone = false;
  for (let i = layers.length - 1; i >= 0; i--) if (!layers[i].el.isConnected) { layers.splice(i, 1); gone = true; }
  if (!gone) return;
  syncLayers();
  const L = layers[layers.length - 1];
  if (refocus && L && onBody()) focusIn(L);
}
function focusIn(L, extra = []) {
  for (const x of [...extra, L.last, tabbables(L.el)[0], L.el]) if (x && L.el.contains(x) && canFocus(x) && focusEl(x)) return true;
  return false;
}
function restoreFocus(L) {
  const a = document.activeElement;
  if (a && a !== document.body && a.isConnected && !L.el.contains(a)) return;   // steht schon woanders (von der Seite oder der Nutzerin gesetzt)
  const below = layers[layers.length - 1];
  if (below && below.seq > L.seq) return;   // ein neuerer Dialog (z. B. aus onClose geöffnet) setzt seinen Fokus selbst
  if (below) { const r = findAgain(L.trace); focusIn(below, [r && r.el ? r.el : null]); return; }
  // Seite: der Auslöser, sein Ersatz (neu gezeichnet bzw. entfernt) – hing er in einem inzwischen geschlossenen Dialog: dessen Auslöser usw.
  for (let x = L; x; x = x.via) {
    const t = x.trace, o = t && t.el;
    // noch da, nur gerade gesperrt bzw. ausgeblendet: nicht auf ein anderes Element ausweichen, sondern warten (Wache)
    if (o && o.isConnected && !canFocus(o) && !o.closest("[inert]")) { armGuard(o, t); guard.pending = true; checkGuard(); return; }
    const r = findAgain(t, true);
    if (r === "wait") { armGuard(null, t); checkGuard(); return; }
    if (r && r.el && focusEl(r.el)) { armGuard(r.el); return; }
  }
}
function onLayerKey(e) {
  if (guard) { guard = null; watch(); }   // die Nutzerin handelt selbst
  if (e.defaultPrevented || e.isComposing || (e.key !== "Tab" && e.key !== "Escape") || e.altKey || e.ctrlKey || e.metaKey) return;
  pruneLayers(false);
  const L = layers[layers.length - 1];
  if (!L) return;
  if (e.key === "Escape") { if (L.onEscape) { e.preventDefault(); L.onEscape(e); } return; }
  if (L.beforeTab) L.beforeTab();
  keepTab(e, L.el);
}
function onLayerFocus(e) {
  const t = e.target;
  placeToasts();
  if (guard && t !== guard.el) { guard = null; watch(); }
  for (const L of layers) if (L.el.contains(t)) L.last = t;
  const L = layers[layers.length - 1];
  // per Maus bzw. Finger fokussiert (Klick auf genau dieses Element): dann nie zurückholen
  if (L && L.el.contains(t)) { L.cur = t; L.curTrace = traceOf(t, L.el); L.curPointer = nowMs() - lastPointer < 800 && !!pointerAt && t.contains(pointerAt); L.lostAt = 0; }
}
function onLayerBlur(e) {   // Fokus absichtlich weggenommen (blur(), Wechsel in die Adresszeile): nichts zurückholen
  const t = e.target, L = layers[layers.length - 1];
  if (e.relatedTarget || !L || L.cur !== t) return;
  setTimeout(() => { if (L.cur === t && canFocus(t) && document.activeElement !== t) L.cur = null; }, 0);
}
function onLayerPointer(e) {
  lastPointer = nowMs(); pointerAt = e.target;
  if (guard) { guard = null; watch(); }
  const L = layers[layers.length - 1];
  if (L && L.cur && !(L.cur.contains && L.cur.contains(e.target))) L.cur = null;   // Klick daneben (z. B. in Text): kein Fokus zurück
}
/* Zahl der offenen Ebenen (Dialoge, Präsentationsmodus, Codefolie, Vollbild-Ebenen) – update.js lädt nie unter einer offenen Ebene neu */
export const openLayerCount = () => { pruneLayers(false); return layers.length; };
export function openLayer(el, { onEscape = null, opener, beforeTab = null } = {}) {
  if (!layerKeys) {
    layerKeys = true;
    window.addEventListener("keydown", onLayerKey);
    document.addEventListener("focusin", onLayerFocus); document.addEventListener("focusout", onLayerBlur);
    document.addEventListener("pointerdown", onLayerPointer, true);
  }
  pruneLayers(false);
  guard = null;
  const o0 = opener === undefined ? document.activeElement : opener, o = o0 && o0 !== document.body && !el.contains(o0) ? o0 : null;
  const via = o ? layers.slice().reverse().find((x) => x.el.contains(o)) || null : null;
  const L = { el, onEscape, beforeTab, opener: o, via, trace: o ? traceOf(o, via ? via.el : null) : null, last: null, cur: null, curTrace: null, curPointer: false, seq: ++layerSeq };
  layers.push(L); syncLayers();
  return {
    el,
    get top() { return layers[layers.length - 1] === L; },
    get open() { return layers.includes(L); },
    get focused() { return !!L.last; },   // in der Ebene stand schon einmal der Fokus
    release(focus = true) { const i = layers.indexOf(L); if (i >= 0) { layers.splice(i, 1); syncLayers(); } if (focus) restoreFocus(L); },
    restore: () => restoreFocus(L),
  };
}
/* Dialoge im Vollbild (z. B. im Präsentationsmodus) gehören in das Element im Vollbild – sonst wären sie dort nicht zu sehen */
function dialogHost() { const f = fsNow(); return f && f.nodeType === 1 && !/^(img|video|iframe|canvas|svg)$/i.test(f.tagName) ? f : document.body; }

export function modal({ title, body, actions = [], wide = false, onClose, beforeClose }) {
  const prev = document.activeElement;
  const back = h("div", { class: "modal-back", role: "presentation" });
  const box = h("div", { class: "modal" + (wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title });
  let closed = false, layer = null;
  const close = () => {
    if (closed) return;
    closed = true;
    back.remove(); if (layer) layer.release(false);
    try { if (onClose) onClose(); } finally { if (layer) layer.restore(); }
  };
  // beforeClose (Umbau 3.H5): „Schließen“, Esc und Klick daneben fragen erst (Wahrheitswert bzw. Promise); close() selbst schließt immer
  const ask = () => {
    const r = beforeClose ? beforeClose() : true;
    if (r && typeof r.then === "function") r.then((ok) => { if (ok) close(); }); else if (r !== false) close();
  };
  const content = h("div", { class: "body" });
  if (typeof body === "function") body(content, close); else if (body) content.append(body);
  const foot = h("footer", null, actions.map((a) => h("button", { class: "btn " + (a.class || ""), type: "button", onclick: async (e) => {
    if (a.onClick) { const r = await a.onClick(e, close); if (r === false) return; } close();
  } }, a.label)));
  box.append(h("header", null, h("h2", { text: title }), h("button", { class: "btn ghost small iconbtn", type: "button", "aria-label": "Schließen", onclick: ask }, icon("x"))), content);
  if (actions.length) box.append(foot);
  back.append(box);
  back.addEventListener("mousedown", (e) => { if (e.target === back) ask(); });
  if (closed) return { close, el: content };
  dialogHost().append(back);
  // langer Text ohne Knöpfe darin: der Inhalt wird selbst ein Halt, damit er sich per Tastatur rollen lässt (auch in Safari)
  const scrollStop = () => {
    const can = content.scrollHeight > content.clientHeight + 1 && !tabbables(content).length;
    if (can && !content.hasAttribute("tabindex")) content.setAttribute("tabindex", "0");
    else if (!can && content.getAttribute("tabindex") === "0") content.removeAttribute("tabindex");
  };
  layer = openLayer(back, { onEscape: ask, opener: prev, beforeTab: scrollStop });
  // erster Halt: Eingabefeld bzw. Hauptknopf, sonst der erste Knopf unten („Abbrechen“ – z. B. bei Rückfragen mit einem roten Knopf), sonst „Schließen“;
  // nur, wenn dieser Dialog noch oben liegt und in ihm noch nichts fokussiert ist (schnelles Tippen wird nie umgelenkt)
  setTimeout(() => {
    if (closed || !layer.top || layer.focused || box.contains(document.activeElement)) return;   // auch nicht, wenn der Fokus schon im Dialog war (und z. B. mit einem gesperrten Knopf auf body fiel)
    const st = tabbables(box), f = st.find((x) => x.matches("input, textarea, select, button.primary")) || st.find((x) => foot.contains(x)) || st[0];
    if (f) f.focus();
  }, 30);
  return { close, el: content };
}
/* opened(schließen): schließt die Rückfrage von außen, wie „Abbrechen“ – für den Fall, dass sie sich inzwischen erledigt hat */
export function confirmDialog(title, text, okLabel = "OK", danger = false, opened = null) {
  return new Promise((resolve) => {
    let done = false;
    const dlg = modal({ title, body: h("p", { text }), onClose: () => { if (!done) resolve(false); },
      actions: [{ label: "Abbrechen", onClick: () => { done = true; resolve(false); } }, { label: okLabel, class: danger ? "danger" : "primary", onClick: () => { done = true; resolve(true); } }] });
    if (opened) opened(dlg.close);
  });
}

/* ---------- Zwischenablage ---------- */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = h("textarea", { style: { position: "fixed", top: "-1000px", opacity: "0" } }); ta.value = text;
    document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {}
    ta.remove(); return ok;
  }
}

/* ---------- Formatierung ---------- */
export const fmtBytes = (n) => (n < 1024 ? n + " B" : n < 1024 ** 2 ? (n / 1024).toFixed(0) + " KB" : (n / 1024 ** 2).toFixed(1).replace(".", ",") + " MB");
export const fmtDate = (s) => { if (!s) return ""; const [y, m, d] = String(s).split("-"); return d + "." + m + "." + y; };
export const fmtTime = (ms) => new Date(ms).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const fmtClock = (ms) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
export function fileIcon(name, mime, kind) {
  if (kind === "text") return h("div", { class: "ficon txt", "aria-hidden": "true", text: "TEXT" });
  if (kind === "link") return h("div", { class: "ficon lnk", "aria-hidden": "true", text: "LINK" });
  const ext = ((/\.([a-z0-9]+)$/i.exec(name || "") || [])[1] || "").toLowerCase();
  const m = String(mime || "");
  let cls = "", label = (ext || "DATEI").slice(0, 4).toUpperCase();
  if (m === "application/pdf" || ext === "pdf") cls = "pdf";
  else if (/word|opendocument\.text|rtf/.test(m) || /^(docx?|odt|rtf|pages)$/.test(ext)) cls = "doc";
  else if (/presentation|powerpoint|keynote/.test(m) || /^(pptx?|odp|key)$/.test(ext)) cls = "ppt";
  else if (/sheet|excel|csv/.test(m) || /^(xlsx?|ods|csv|numbers)$/.test(ext)) cls = "xls";
  else if (/^image\//.test(m)) cls = "img";
  return h("div", { class: "ficon " + cls, "aria-hidden": "true", text: label });
}

/* Datei aus signiertem Link herunterladen (funktioniert auch auf dem iPad: „In GoodNotes öffnen“ über Teilen) */
export function downloadUrl(url, name) {
  downloadUntil = Math.max(downloadUntil, Date.now() + 5000);   // der Browser übernimmt den Download erst – solange nicht neu laden (update.js)
  const a = h("a", { href: apiUrl(url), download: name || "", rel: "noopener" });
  document.body.append(a); a.click(); a.remove();
}
export function downloadBlob(blob, name, keepMs = 60000) {   // keepMs: große Dateien (Sicherung) länger bereithalten
  const url = URL.createObjectURL(blob);
  downloadUrl(url, name);
  setTimeout(() => URL.revokeObjectURL(url), keepMs);
}

/* ---------- Symbole: eigene SVG-Strichzeichnungen (24er-Raster, Strich 2) statt Sonderzeichen ---------- */
const ICONS = {
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3",
  edit: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4",
  scale: "M3 15l18-6M12 12v8M8 20h8M5 14.4V12M19 9.6V7",   // Wippe (Nachtrag 70): geneigter Balken auf dem Drehpunkt
  x: "M6 6l12 12M18 6L6 18",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  play: "M8 5v14l11-7z",
  pause: "M9 5v14M15 5v14",
  check: "M5 12.5l4.5 4.5L19 7",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  up: "M12 19V5M6 11l6-6 6 6",
  arrow: "M5 12h14M13 6l6 6-6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  alert: "M12 3.8 2.8 19.6h18.4L12 3.8zM12 9.6v4.6M12 17.2h.01",
  plus: "M12 5v14M5 12h14",
  link: "M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  printer: "M7 9V3.5h10V9M7 17.5H5a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2h-2M7 14h10v7H7z",
  timer: "M12 21.5a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9.5v4l2.5 1.5M10 2.5h4M12 2.5v3",
  headphones: "M3 18v-6a9 9 0 0 1 18 0v6M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z",
  upload: "M12 15V4M7 9l5-5 5 5M5 20h14",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  // Tasche (Nachtrag 28: „Für den nächsten Arbeitstag einpacken“) und Pfeil zum Aufklappen
  // Umbau 3.H5: Liste, Kalender und Rucksack (Startseite)
  list: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01",
  calendar: "M4 6h16v14H4zM4 10.5h16M8 3v5M16 3v5",
  rucksack: "M6 21V11a6 6 0 0 1 12 0v10zM9 5.6V4.5a3 3 0 0 1 6 0v1.1M9 21v-5h6v5M9 11h6",
  bag: "M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8zM9 8V6.5a3 3 0 0 1 6 0V8",
  chev: "M6 9l6 6 6-6",
  // Balken (Nachtrag 46: Umfrage in der Präsentation)
  chart: "M3 20h18M6.5 20v-7M12 20V5M17.5 20v-11",
  // Datenbank-Zylinder (Nachtrag 30: Speicher in der Fußzeile der Lehrkraft)
  database: "M4 6c0-1.66 3.58-3 8-3s8 1.34 8 3-3.58 3-8 3-8-1.34-8-3zM4 6v12c0 1.66 3.58 3 8 3s8-1.34 8-3V6M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3",
  // Kamera und Bild (Nachtrag 64: Foto vom Tafelbild – „Foto aufnehmen“, „Bild auswählen“)
  camera: "M4 8h3.2L9 5.5h6L16.8 8H20v11H4zM12 16.8a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2z",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9.5h.01",
};
const SVGNS = "http://www.w3.org/2000/svg";
export function icon(name) {
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "ico"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
  const p = document.createElementNS(SVGNS, "path"); p.setAttribute("d", ICONS[name] || "");
  if (name === "play") p.setAttribute("fill", "currentColor");
  svg.append(p);
  return svg;
}

/* Das Folien-U als Inline-SVG (wie icon.svg): zwei versetzte Striche, Gelb per multiply darüber. pathLength 1, damit der Folienstift es auf den
   Anmeldeseiten zeichnen kann (Nachtrag 40); isolation in CSS, sonst mischte sich das Gelb mit der Seite statt mit dem blauen Strich */
export function logoMark(cls = "umark") {
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", "0 0 48 48"); svg.setAttribute("class", cls); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
  const g = document.createElementNS(SVGNS, "g"); g.setAttribute("fill", "none"); g.setAttribute("stroke-width", "9"); g.setAttribute("stroke-linecap", "round");
  for (const [c, d] of [["u1", "M11 7v15a11 11 0 0 0 22 0V7"], ["u2", "M16 11v15a11 11 0 0 0 22 0V11"]]) {
    const p = document.createElementNS(SVGNS, "path"); p.setAttribute("class", c); p.setAttribute("d", d); p.setAttribute("pathLength", "1"); g.append(p);
  }
  svg.append(g);
  return svg;
}
/* die drei getönten Folien der Anmeldeseiten (Nachtrag 40: eigene Elemente statt ::before/::after – so lassen sie sich einzeln auflegen, und die
   Anmeldekarte selbst darf sich bewegen, ohne dass eine Folie in ihr liegt) */
export const loginFoils = (...which) => which.map((k) => h("i", { class: "lfoil lfoil-" + k, "aria-hidden": "true" }));
/* Anmeldeseiten: die Folge „Folien auflegen“ läuft nur beim ersten Bild nach dem Laden (danach data-laid an <html> – auch das erste Kopfband nach der
   Anmeldung legt dann nichts mehr auf); → true, wenn sie jetzt laufen soll */
export function firstLay() {
  const root = document.documentElement;
  if (root.hasAttribute("data-laid")) return false;
  if (!firstLay.timer) firstLay.timer = setTimeout(() => root.setAttribute("data-laid", ""), 1500);
  return true;
}
/* „Karten legen sich auf“ (Nachtrag 40): einmal je Seitenaufbau rücken die ersten Bereiche von main nacheinander auf ihren Platz – nur auf Seiten,
   die es mit data-settle wünschen (nie Sitzung, Präsentation, Beamer, Live-Fenster, Escape-Room). Lädt die Seite erst, wartet es auf den Inhalt
   (der Platzhalter .skeleton ist weg); spätere Neuaufbauten (z. B. nach dem Speichern) bewegen sich nicht. */
export function settleIn(main) {
  if (!main || !main.hasAttribute || !main.hasAttribute("data-settle")) return;
  const ready = () => !!main.firstElementChild && ![...main.children].some((c) => c.classList.contains("skeleton"));
  const run = () => { main.classList.add("settle"); setTimeout(() => main.classList.remove("settle"), 1100); };
  if (ready()) { run(); return; }
  if (typeof MutationObserver !== "function") return;
  const mo = new MutationObserver(() => { if (ready()) { mo.disconnect(); run(); } });
  mo.observe(main, { childList: true });
  setTimeout(() => mo.disconnect(), 20000);   // kommt kein Inhalt: nicht ewig zusehen
}

/* Fach der aktuellen Seite: färbt Kopfband, Akzente und Fokus (Politik und Wirtschaft, Ev. Religion, Ethik) */
const fachKey = (subject) => (subject === "powi" || subject === "evrel" || subject === "ethik" || subject === "gs" ? subject : "");
export function setFach(subject) {
  const root = document.documentElement, f = fachKey(subject);
  if (f) root.dataset.fach = f; else delete root.dataset.fach;
}

/* Zustandszeile (z. B. „Gespeichert 10:42“): Symbol statt Sonderzeichen; kind = "ok" | "err" | "" (neutral) */
export function stateLine(el, text, kind = "") {
  clear(el);
  if (kind) { el.dataset.state = kind; el.append(icon(kind === "ok" ? "check" : "alert")); } else delete el.dataset.state;
  el.append(String(text == null ? "" : text));
  return el;
}

/* Kopfband einer Seite: Brotkrumen ([href, Text] bzw. Text), Titel (Text oder fertiges h1), Unterzeile, Chips ({text, strong}), Inhalt rechts.
 * Die Folien (.foils) liegen hinter dem Inhalt: auf Fachseiten eine Folie in der Fachfarbe, sonst die drei Fachfolien übereinander.
 * „Folie auflegen“ läuft nur beim ersten Kopfband nach dem Laden (danach data-laid an <html>). „Folie wechseln“ (Nachtrag 40): ändert sich danach das Fach
 * gegenüber dem vorigen Kopfband, legen sich seine Folien neu auf (.relay) – nicht bei jedem Neuzeichnen derselben Seite. Es zählt das zuletzt GEZEIGTE
 * Kopfband: Baut eine schon verlassene Seite ihr Kopfband noch fertig (Antwort des Servers kam erst danach), hängt es nie im Dokument – es setzt dann weder
 * das Fach der Seite (sonst färbte es die neue Seite um) noch das vorige Kopfband, und es startet auch nicht die Zeit bis data-laid. */
let bandFach;   // Fach des zuletzt gezeigten Kopfbands (undefined: noch keines)
function bandOn(hd) {   // ein Kopfband ist jetzt zu sehen
  if (hd.hasAttribute("data-band-set")) setFach(hd.dataset.band);   // nur, wenn die Seite das Fach angegeben hat (sonst bleibt es, wie es ist)
  // gemerkt wird das Fach, in dem es zu sehen ist: ohne Angabe das der Seite (vor render() gebaut, wäre es sonst noch das der vorigen)
  bandFach = hd.dataset.band = document.documentElement.dataset.fach || "";
  const root = document.documentElement;
  if (!root.hasAttribute("data-laid") && !pageHead.timer) pageHead.timer = setTimeout(() => root.setAttribute("data-laid", ""), 900);
}
export function bandShown(root = document) {   // aus render() (app.js): ein vorher gebautes Kopfband ist jetzt zu sehen
  const hd = root.querySelector && root.querySelector("header.pagehead[data-band]");
  if (hd && hd.isConnected) bandOn(hd);
}
export function pageHead({ crumbs, title, sub, chips, aside, fach } = {}) {
  const root = document.documentElement;
  const f = fach !== undefined ? fachKey(fach) : root.dataset.fach || "", relay = bandFach !== undefined && f !== bandFach && root.hasAttribute("data-laid");
  const trail = [], n = (crumbs || []).length;
  (crumbs || []).forEach((c, i) => {
    const cur = i === n - 1 && !Array.isArray(c);   // letzte Krume = aktuelle Seite (wiederholt den Titel; am Handy ausgeblendet)
    if (i) trail.push(h("span", { class: "sep" + (cur ? " cur-sep" : ""), "aria-hidden": "true", text: "›" }));
    trail.push(Array.isArray(c) ? h("a", { href: c[0] }, c[1]) : h("span", { class: cur ? "cur" : null, "aria-current": cur ? "page" : null, text: c }));
  });
  const head = title instanceof Node ? title : h("h1", { text: title || "" });
  const band = h("header", { class: "pagehead" + (relay ? " relay" : ""), "data-band": f, "data-band-set": fach !== undefined },
    h("div", { class: "foils", "aria-hidden": "true" }, h("i"), h("i"), h("i")),
    trail.length ? h("nav", { class: "crumbs", "aria-label": "Brotkrumen" }, trail) : null,
    aside ? h("div", { class: "row between" }, head, aside) : head,
    sub ? (sub instanceof Node ? sub : h("p", { class: "pagesub", text: sub })) : null,
    chips && chips.length ? h("div", { class: "chips" }, chips.filter(Boolean).map((c) => h("span", { class: "chip" + (c.strong ? " strong" : ""), text: c.text || c }))) : null);
  // meist hängt die Seite das Kopfband gleich in ihr (sichtbares) main – dann gilt es noch vor dem nächsten Bild; sonst erst, wenn render() es zeigt
  queueMicrotask(() => { if (band.isConnected) bandOn(band); });
  return band;
}

/* Seitenrahmen */
// „Datenschutz und Impressum“ (Paket 4.H7), das Letzte in jeder Fußzeile; newTab von Seiten, deren Link bzw. Stand sonst verloren ginge
export const PRIVACY_LABEL = "Datenschutz und Impressum";
export const privacyLink = (newTab = false) => h("a", { href: "#/datenschutz", class: "footprivacy", ...(newTab ? { target: "_blank", rel: "noopener" } : null) }, PRIVACY_LABEL);
export function topbar(links, right) {
  return h("header", { class: "topbar" }, h("div", { class: "inner" },
    h("a", { class: "brand", href: links && links.home ? links.home : "#/" }, h("img", { src: "/icon.svg", alt: "" }), "Unterricks"),
    right ? h("nav", { "aria-label": "Navigation" }, right) : null));
}
