// codeslide.js – die Codefolie: QR-Code zum Schüler-Link der Sitzung (Nachtrag 50, Wunsch der Lehrkraft vom 29.11.2026) und – klein, nur als Ersatz, falls
// der Link nicht funktioniert – der Sitzungscode. Dieselbe Folie zeigt der Präsentationsmodus vor Folie 1 und an Platzhalterfolien der PDF (Überschrift =
// Aufforderung und Materialtitel von dort), „Für den Beamer zeigen“ und die Live-Ansicht der Schüler:innen. Größen relativ zur Fläche (Container-Einheiten,
// styles.css .codeslide) – Vollbild wie 16:9-Kästchen. Der QR-Code ist ein Inline-SVG (public/qr.js), keine Datei und keine Bibliothek.
import { h } from "./ui.js";
import { PUBLIC_URL, formatCode, sessionLink } from "./shared.js";
import { qrPath } from "./qr.js";

export const CODE_SLIDE_HOW = "QR-Code scannen – er öffnet diese Sitzung direkt in Unterricks.";
export const CODE_SLIDE_FALLBACK = (site, code) => "Falls der Link nicht funktioniert: auf " + site + " den Sitzungscode " + code + " eingeben.";
const SVG = "http://www.w3.org/2000/svg";

/* QR-Code als SVG-Element (schwarz auf weiß, mit Ruhezone) */
export function qrSvg(text, label) {
  const { d, size } = qrPath(text);
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 " + size + " " + size); svg.setAttribute("class", "qr"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", label);
  svg.setAttribute("shape-rendering", "crispEdges");
  const bg = document.createElementNS(SVG, "rect"); bg.setAttribute("width", String(size)); bg.setAttribute("height", String(size)); bg.setAttribute("fill", "#fff");
  const p = document.createElementNS(SVG, "path"); p.setAttribute("d", d); p.setAttribute("fill", "#000");
  svg.append(bg, p);
  return svg;
}

/* code = Sitzungscode (roh oder formatiert), title = Überschrift ohne Platzhalter (Titel der Sitzung), lines = Überschrift einer
   Platzhalterfolie (Aufforderung, Materialtitel); alles nur als Text eingesetzt */
export function codeSlideDom({ code, title = "", lines = [] }) {
  const site = PUBLIC_URL.replace(/^https:\/\//, ""), shown = formatCode(String(code || ""));
  const task = Array.isArray(lines) && lines.length > 0;
  const head = task ? lines : [title || "Diese Sitzung in Unterricks"];
  return h("div", { class: "codeslide" + (task ? " cs-task" : "") },
    h("div", { class: "cs-in" },
      h("div", { class: "cs-head" }, ...head.map((t) => h("div", { class: "cs-line", text: String(t) }))),
      h("figure", { class: "qrbox" }, qrSvg(sessionLink(code), "QR-Code zum Schüler-Link dieser Sitzung"), h("figcaption", { text: CODE_SLIDE_HOW })),
      h("p", { class: "cs-how" }, "Falls der Link nicht funktioniert: auf " + site + " den Sitzungscode ", h("span", { class: "c", text: shown }), " eingeben.")));
}
