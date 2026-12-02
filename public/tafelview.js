// tafelview.js – Foto vom Tafelbild über dem Folienbild (Nachtrag 64): eine Ebene genau über der Folie (so groß wie das eingepasste Folienbild, Container-Einheiten in
// styles.css .slideov), darin das Foto in der freien Fläche der Sicherungsfolie (eingepasst, Seitenverhältnis bleibt, zentriert, dünner Rand – fitPhoto) und – nur für die
// Lehrkraft (Beamerfenster, Beamergerät, Präsentationsansicht) – unten rechts der QR-Code zur Upload-Seite. Genutzt live bei den Schüler:innen (app.js, nur das Foto), im
// Beamerfenster und am Beamergerät (beamer.js), in der Präsentationsansicht (presenter.js), im Folienfenster nach der Sitzung (slideviewer.js) und auf der Upload-Seite.
// Die Ebene fängt keine Klicks und Berührungen ab (Blättern, Wischen und Tippen gehen an die Folie darunter). Nur DOM-Aufrufe, fremde Daten nur als Attribute bzw. Text.
import { h, apiUrl } from "./ui.js";
import { fitPhoto, TAFEL_TEXT } from "./tafellib.js";
import { tafelBoxOf } from "./shared.js";
import { qrSvg } from "./codeslide.js";

// nur Adressen, die der Server baut (signierte Links auf Fotos bzw. die Upload-Seite) – nichts anderes landet in src bzw. im QR-Code
const PHOTO_URL_RE = /^\/api\/tafel\/[a-f0-9]{16}\/\d{1,3}\?/;
export const photoSrc = (url) => (typeof url === "string" && PHOTO_URL_RE.test(url) ? apiUrl(url) : typeof url === "string" && /^blob:/.test(url) ? url : "");
const QR_URL_RE = /^https?:\/\/[^\s"<>]+\/#\/lk\/tafel\/[a-f0-9]{16}\/\d{1,3}$/;

/* Foto aus einer Nachricht (Durable Object, Server, Präsentationsfenster) geprüft → {n, src, box, w, h, key} oder null */
export function photoOf(raw) {
  if (!raw || typeof raw !== "object") return null;
  const src = photoSrc(raw.url), box = tafelBoxOf(raw.box), n = Number(raw.n);
  if (!src || !box) return null;
  const w = Number(raw.w) > 0 ? Number(raw.w) : 4, hh = Number(raw.h) > 0 ? Number(raw.h) : 3;
  // derselbe Stand bleibt dasselbe Foto, auch wenn der Link neu signiert ist (jede Nachricht trägt einen neuen)
  return { n: Number.isInteger(n) ? n : 0, src, box, w, h: hh, key: String(raw.url).split("?")[0] + "|" + (Number.isInteger(raw.v) ? raw.v : src) };
}

/* Ebene über einem Folienbild. Rückgabe { el, set({photo, qr, n, area}), aspect(w, h), empty() }:
   photo = Rohdaten (photoOf) oder null; qr = Adresse der Upload-Seite (tafelUrl) oder null; n = Foliennummer (für die Beschriftung); area = freie Fläche, gestrichelt
   umrandet „Hier erscheint das Foto.“ (nur auf der Upload-Seite, solange kein Foto da ist).
   Die Ebene ist ein Geschwister des Folienbilds (gleicher Container, siehe styles.css); aspect = Seitenverhältnis der Folie (vom geladenen Folienbild). */
export function slideOverlay({ cls = "" } = {}) {
  const inner = h("div", { class: "so-in" });
  const el = h("div", { class: "slideov" + (cls ? " " + cls : ""), hidden: true }, inner);
  let ar = 16 / 9, ph = null, img = null, qrKey = "", qrEl = null, areaEl = null;
  const place = () => {
    if (!img || !ph) return;
    const r = fitPhoto(ph.box, ar, ph.w, ph.h);
    Object.assign(img.style, { left: r.x + "%", top: r.y + "%", width: r.w + "%", height: r.h + "%" });
  };
  const sync = () => { el.hidden = !img && !qrEl && !areaEl; };
  return {
    el,
    aspect(w, hh) {
      if (!(w > 0 && hh > 0)) return;
      const a = Math.round((w / hh) * 10000) / 10000;
      if (a === ar) return;
      ar = a; el.style.setProperty("--so-ar", String(a)); place();
    },
    set({ photo = null, qr = null, n = 0, area = null } = {}) {
      const p = photoOf(photo), a = !p ? tafelBoxOf(area) : null;
      if (!a && areaEl) { areaEl.remove(); areaEl = null; }
      else if (a) {
        if (!areaEl) { areaEl = h("div", { class: "so-area" }, h("span", { text: "Hier erscheint das Foto." })); inner.prepend(areaEl); }
        Object.assign(areaEl.style, { left: a.x + "%", top: a.y + "%", width: a.w + "%", height: a.h + "%" });
      }
      if (!p) { if (img) { img.remove(); img = null; } ph = null; }
      else if (!ph || ph.key !== p.key || !img) {
        // erst geladen zeigen (ein halb geladenes Foto ruckelte über der Folie); ein Fehler lässt die Folie stehen
        const next = h("img", { class: "so-photo", alt: TAFEL_TEXT.photoAlt(p.n || n), draggable: "false", decoding: "async", src: p.src, onload: () => { if (img === next) next.classList.add("ok"); } });
        if (img) img.replaceWith(next); else inner.prepend(next);
        img = next; ph = p; place();
      } else { ph = p; place(); }
      const q = typeof qr === "string" && QR_URL_RE.test(qr) ? qr : "";
      if (q !== qrKey) {
        if (qrEl) { qrEl.remove(); qrEl = null; }
        qrKey = q;
        if (q) {
          const svg = qrSvg(q, TAFEL_TEXT.qrLabel(n));
          qrEl = h("div", { class: "so-qr" }, svg, h("span", { class: "so-qrcap", "aria-hidden": "true", text: TAFEL_TEXT.qrCaption }));
          inner.append(qrEl);
        }
      }
      sync();
    },
    empty() { this.set({}); },
    get photo() { return ph; }, get qr() { return qrKey; },
  };
}
