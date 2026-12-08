// fbwippe.js – AUTOMATISCH ERZEUGT von scripts/fbanalog-sync.mjs aus dem Feibeitsblatt (index.html, Feibeitsblatt@19d3a14 (Branch, vor dem Merge)). Nicht von Hand ändern:
// Änderungen gehören ins Feibeitsblatt, danach das Skript erneut ausführen.
// Inhalt: der Block WIPPE (Argumentationswippe, Nachtrag 71) – Grenzen, Textform, Texte der Wippe, die vorausgefüllte Bewertungsaufgabe samt Infokasten
// „So bewertest du eine Frage (Operator „bewerten“)“ und die Waage (SVG) als Miniatur. Dieselben Bausteine stecken auch in public/fbanalog.js.
/* eslint-disable */

/* WIPPE:BEGIN – Argumentationswippe (Wunsch der Lehrkraft vom 07.12.2026), reine Funktionen ohne Abhängigkeiten (test/unit/wippeui.test.mjs liest
 * diesen Block; Unterricks übernimmt ihn per scripts/fbanalog-sync.mjs). Vorbild ist die Wippe der Live-Präsentation in Unterricks (Nachtrag 70):
 * Argumente mit Gewicht −3 … +3, links grün die Pro-, rechts rot die Contra-Argumente, ±1 innen am Drehpunkt, ±3 außen, ein Baustein auf ±3 dreimal
 * so hoch wie einer auf ±1; die Summe der Gewichte neigt die Wippe (Überhang Pro, ausgeglichen, Überhang Contra).
 * Gespeichert (Server): {type:"wippe", q} – q = Urteilsfrage. Antwort (Textform – Zwischenstand, Erstversuch, Abgabe, Live): je Argument eine Zeile
 * „Pro (+2): Argument“ bzw. „Contra (−1): Argument“ in der Reihenfolge der Eingabe; ohne Argument "". Bei der Abgabe steht dazu das Bild der Wippe
 * (JPEG) in answers[i].photo mit answers[i].wippe = true. KI-Feedback prüft standardmäßig nur, ob je Seite mindestens WIPPE_MIN Argumente liegen
 * (zählt der Server) und jedes auf der passenden Seite liegt (die KI – ohne die Gewichte), nie die Gewichtung; eine Musterlösung gibt es nicht.
 * Im Blatt-Editor gehört zur Wippe eine Bewertungsaufgabe (Operator „bewerten“ nach der Operatorenliste des Landes Hessen, Landesabitur 2027:
 * „wie Operator ‚beurteilen‘, aber zusätzlich die eigenen Maßstäbe begründet darlegen“) mit Infokasten davor, Vorschlägen für die Checkliste und
 * einer Waage als Miniatur – alles vorausgefüllt und änderbar. */
const WIPPE_LIMITS = { question: 240, args: 24, arg: 300, tasks: 3, ownPoints: 5 };   // = LIMITS.wippeQuestion, wippeArgs, wippeArg, wippeTasks, wippeCheckPoints
const WIPPE_MIN = 2;
const WIPPE_WEIGHTS = [3, 2, 1, -1, -2, -3];   // Reihenfolge der Zonen von links (Pro außen) nach rechts (Contra außen)
// feste Punkte der Checkliste (Wortlaut = WIPPE_FIXED im Worker): die beiden ersten zählt der Server, den dritten beurteilt die KI
const WIPPE_FIXED = [
  "Auf der Pro-Seite deiner Wippe liegen mindestens zwei Argumente.",
  "Auf der Contra-Seite deiner Wippe liegen mindestens zwei Argumente.",
  "Jedes Argument liegt auf der passenden Seite: Pro-Argumente sprechen dafür, Contra-Argumente dagegen.",
];
const wippeIsWeight = (w) => WIPPE_WEIGHTS.includes(w);
const wippeW = (w) => (w > 0 ? "+" + w : "−" + Math.abs(w));
const wippeSideOf = (w) => (w > 0 ? "pro" : "contra");
const wippeStr = (v) => (typeof v === "string" ? v : "");
const WIPPE_CTRL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;
// Urteilsfrage aus fremden Daten: einzeilig, höchstens WIPPE_LIMITS.question Zeichen ("" = keine)
const wippeQ = (v) => wippeStr(v).normalize("NFC").replace(WIPPE_CTRL, " ").replace(/\s+/g, " ").trim().slice(0, WIPPE_LIMITS.question).replace(/[\uD800-\uDBFF]$/, "");
// ein Argument (Eingabe) → {t} | {error: "empty" | "too_long"} – Zeilenumbrüche werden Leerzeichen
function wippeArgClean(raw) {
  const t = wippeStr(raw).normalize("NFC").replace(WIPPE_CTRL, " ").replace(/\s+/g, " ").trim();
  if (!t) return { error: "empty" };
  if (t.length > WIPPE_LIMITS.arg) return { error: "too_long" };
  return { t };
}
// Textform: eine Zeile je Argument
const wippeLine = (a) => (a.w > 0 ? "Pro (" : "Contra (") + wippeW(a.w) + "): " + a.t;
const wippeText = (items) => (Array.isArray(items) ? items : []).filter((a) => a && wippeIsWeight(a.w) && a.t).map(wippeLine).join("\n");
const WIPPE_LINE_RE = /^(Pro|Contra) \(([+−-])([123])\): (.+)$/;
// Textform → [{t, w}] (nur gültige Zeilen – das Vorzeichen muss zur Seite passen –, höchstens WIPPE_LIMITS.args, je Argument gekappt)
function wippeItems(text) {
  const out = [];
  for (const l of wippeStr(text).split("\n")) {
    const m = WIPPE_LINE_RE.exec(l.trim());
    if (!m || (m[1] === "Pro") !== (m[2] === "+")) continue;
    const c = wippeArgClean(m[4].slice(0, WIPPE_LIMITS.arg * 2));
    const t = c.t || (c.error === "too_long" ? m[4].replace(/\s+/g, " ").trim().slice(0, WIPPE_LIMITS.arg).replace(/[\uD800-\uDBFF]$/, "") : "");
    if (!t) continue;
    out.push({ t, w: (m[1] === "Pro" ? 1 : -1) * Number(m[3]) });
    if (out.length >= WIPPE_LIMITS.args) break;
  }
  return out;
}
const wippeSum = (items) => (Array.isArray(items) ? items : []).reduce((s, a) => s + (a && wippeIsWeight(a.w) ? a.w : 0), 0);
const wippeTilt = (items) => { const s = wippeSum(items); return s > 0 ? "pro" : s < 0 ? "contra" : "even"; };
const wippeCounts = (items) => ({ pro: (items || []).filter((a) => a.w > 0).length, contra: (items || []).filter((a) => a.w < 0).length });
const wippeTiltText = (tilt, sum) => (tilt === "pro" ? "Die Wippe neigt sich zur Pro-Seite (Überhang " + wippeW(sum) + ")."
  : tilt === "contra" ? "Die Wippe neigt sich zur Contra-Seite (Überhang " + wippeW(sum) + ")." : "Die Wippe ist ausgeglichen.");
const wippeArgs1 = (n) => (n === 1 ? "1 Argument" : n + " Argumente");
const wippeCountText = (items) => { const c = wippeCounts(items); return "Pro: " + wippeArgs1(c.pro) + " · Contra: " + wippeArgs1(c.contra); };

/* ---------- Geometrie (wie in Unterricks): viewBox 1000 breit; der Balken reicht von BEAM_X0 bis BEAM_X1, Drehpunkt in der Mitte; sechs gleich breite
   Zonen (links außen +3 … rechts außen −3). Ein Baustein ist so breit wie seine Zone (abzüglich Lücke) und |w|-mal so hoch wie einer auf ±1; mehrere
   Bausteine einer Zone stapeln sich nach oben. ---------- */
const WIPPE_GEO = { W: 1000, BEAM_X0: 30, BEAM_X1: 970, BEAM_H: 34, UNIT: 64, GAP: 6, PAD: 6, TOP: 70, PIVOT_H: 86, BOTTOM: 44, TILT_DEG: 6, MIN_STACK: 192,
  FONT_MAX: 26, FONT_MIN: 4.5, LINE: 1.18 };
const WIPPE_COLORS = { bg: "#ffffff", pro: "#2e7d32", proBg: "#e8f5e9", proText: "#1b4d1f", contra: "#c62828", contraBg: "#ffebee", contraText: "#7f1d1d",
  pivot: "#546271", ground: "#9aa5b1", label: "#37474f", beamText: "#ffffff", title: "#1f2933" };
const wippeZone = (w) => WIPPE_WEIGHTS.indexOf(w);
// Breite eines Textes in px bei Schriftgröße fs ohne Browser (durchschnittliche Zeichenbreiten); im Browser misst ein Canvas
const wippeApprox = (text, fs) => [...wippeStr(text)].reduce((a, ch) => a + (/[ il.,:;'!|]/.test(ch) ? 0.3 : /[mwMWÄÖÜ@]/.test(ch) ? 0.85 : /[A-ZÄÖÜ0-9]/.test(ch) ? 0.66 : 0.54), 0) * fs;
function wippeWrap(text, fs, width, measure) {
  const words = wippeStr(text).split(" ").filter(Boolean), lines = [];
  let cur = "";
  const split = (w) => {
    if (measure(w, fs) <= width) return [w];
    const parts = []; let p = "";
    for (const ch of [...w]) { if (p && measure(p + ch, fs) > width) { parts.push(p); p = ch; } else p += ch; }
    if (p) parts.push(p);
    return parts;
  };
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (measure(next, fs) <= width) { cur = next; continue; }
    if (cur) lines.push(cur);
    const parts = split(w);
    cur = parts.pop();
    lines.push(...parts);
  }
  if (cur) lines.push(cur);
  return lines;
}
// größte Schriftgröße (0,5er-Schritte), bei der der ganze Text ins Feld passt – erst ohne ein Wort zu trennen, nur notfalls Zeichen für Zeichen
function wippeFit(text, width, height, measure) {
  const G = WIPPE_GEO, words = wippeStr(text).split(" ").filter(Boolean);
  for (const whole of [true, false]) {
    for (let fs = G.FONT_MAX; fs >= G.FONT_MIN; fs -= 0.5) {
      if (whole && words.some((w) => measure(w, fs) > width)) continue;
      const lines = wippeWrap(text, fs, width, measure);
      if (lines.length * fs * G.LINE <= height) return { size: fs, lines };
    }
  }
  return { size: G.FONT_MIN, lines: wippeWrap(text, G.FONT_MIN, width, measure) };
}
/* Aufbau → {width, height, beamY, pivot, tilt, sum, angle (Grad, im Uhrzeigersinn positiv), zoneW, blocks: [{k (Stelle in items), t, w, side, x, y, width,
   height, size, lines}]} – x/y im ungeneigten Balken (gezeichnet wird die ganze Gruppe um den Drehpunkt gedreht) */
function wippeLayout(items, measure) {
  const G = WIPPE_GEO, m = measure || wippeApprox, xs = (Array.isArray(items) ? items : []).map((a, k) => ({ a, k })).filter((x) => x.a && wippeIsWeight(x.a.w) && typeof x.a.t === "string");
  const zoneW = (G.BEAM_X1 - G.BEAM_X0) / 6, stacks = [0, 0, 0, 0, 0, 0], blocks = [];
  for (const { a, k } of xs) {
    const z = wippeZone(a.w), hh = G.UNIT * Math.abs(a.w);
    blocks.push({ k, t: a.t, w: a.w, side: wippeSideOf(a.w), z, off: stacks[z], height: hh });
    stacks[z] += hh + G.GAP;
  }
  const beamY = G.TOP + Math.max(G.MIN_STACK, ...stacks), list = xs.map((x) => x.a), tilt = wippeTilt(list);
  for (const b of blocks) {
    b.x = G.BEAM_X0 + b.z * zoneW + G.GAP / 2; b.width = zoneW - G.GAP; b.y = beamY - G.GAP / 2 - b.off - b.height;
    const f = wippeFit(b.t, b.width - 2 * G.PAD, b.height - 2 * G.PAD, m);
    b.size = f.size; b.lines = f.lines;
    delete b.off; delete b.z;
  }
  return { width: G.W, height: beamY + G.BEAM_H + G.PIVOT_H + G.BOTTOM, beamY, pivot: { x: G.W / 2, y: beamY + G.BEAM_H }, tilt, sum: wippeSum(list),
    angle: tilt === "pro" ? -G.TILT_DEG : tilt === "contra" ? G.TILT_DEG : 0, zoneW, blocks };
}
/* Die Wippe als Bild auf einen Canvas-Kontext zeichnen (Bilddatei, Bild bei der Abgabe): Überschrift, Urteilsfrage, Wippe, Neigung als Satz.
   measure(text, fs, weight) misst im Kontext; scale = Pixel je Einheit. → {width, height} in Einheiten (der Aufrufer setzt vorher die Canvas-Größe über
   wippeImageSize). Nur Kontext-Aufrufe – kein DOM. */
const WIPPE_FONT = "system-ui, -apple-system, \"Segoe UI\", Roboto, Helvetica, Arial, sans-serif";
function wippeImageSize(items, q, measure) {
  const L = wippeLayout(items, (t, fs) => measure(t, fs, 600)), pad = 40;
  const qLines = wippeWrap(wippeStr(q) || " ", 34, L.width - 2 * pad, (t, fs) => measure(t, fs, 700));
  const head = pad + 26 + 14 + qLines.length * 34 * 1.2 + 18;
  return { L, qLines, head, width: L.width, height: head + L.height + 60 };
}
function wippeDraw(x, items, q, measure, title) {
  const G = WIPPE_GEO, C = WIPPE_COLORS, sz = wippeImageSize(items, q, measure), L = sz.L, pad = 40;
  const rr = (X, Y, W, H, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); };
  x.fillStyle = C.bg; x.fillRect(0, 0, sz.width, sz.height);
  x.textBaseline = "alphabetic"; x.textAlign = "left";
  x.fillStyle = C.label; x.font = "700 22px " + WIPPE_FONT; x.fillText(title || "Argumentationswippe", pad, pad + 22);
  x.fillStyle = C.title; x.font = "700 34px " + WIPPE_FONT;
  sz.qLines.forEach((line, i) => x.fillText(line, pad, pad + 26 + 14 + 34 + i * 34 * 1.2));
  x.save(); x.translate(0, sz.head);
  const mid = (G.BEAM_X0 + G.BEAM_X1) / 2, groundY = L.pivot.y + G.PIVOT_H;
  x.fillStyle = C.ground; rr(60, groundY, L.width - 120, 8, 4); x.fill();
  x.fillStyle = C.pivot; x.beginPath(); x.moveTo(L.pivot.x, L.pivot.y); x.lineTo(L.pivot.x - 64, groundY); x.lineTo(L.pivot.x + 64, groundY); x.closePath(); x.fill();
  x.translate(L.pivot.x, L.pivot.y); x.rotate((L.angle * Math.PI) / 180); x.translate(-L.pivot.x, -L.pivot.y);
  x.fillStyle = C.pro; rr(G.BEAM_X0, L.beamY, mid - G.BEAM_X0, G.BEAM_H, 6); x.fill();
  x.fillStyle = C.contra; rr(mid, L.beamY, G.BEAM_X1 - mid, G.BEAM_H, 6); x.fill();
  x.textAlign = "center"; x.fillStyle = C.beamText; x.font = "700 21px " + WIPPE_FONT;
  x.fillText("Pro-Argumente", (G.BEAM_X0 + mid) / 2, L.beamY + G.BEAM_H / 2 + 7);
  x.fillText("Contra-Argumente", (mid + G.BEAM_X1) / 2, L.beamY + G.BEAM_H / 2 + 7);
  x.font = "700 18px " + WIPPE_FONT;
  WIPPE_WEIGHTS.forEach((w, z) => { x.fillStyle = w > 0 ? C.proText : C.contraText; x.fillText(wippeW(w), G.BEAM_X0 + (z + 0.5) * L.zoneW, L.beamY + G.BEAM_H + 22); });
  for (const b of L.blocks) {
    const pro = b.side === "pro";
    x.fillStyle = pro ? C.proBg : C.contraBg; rr(b.x, b.y, b.width, b.height, 9); x.fill();
    x.strokeStyle = pro ? C.pro : C.contra; x.lineWidth = 3; x.stroke();
    x.fillStyle = pro ? C.proText : C.contraText; x.font = "600 " + b.size + "px " + WIPPE_FONT;
    const lh = b.size * G.LINE, top = b.y + (b.height - b.lines.length * lh) / 2 + b.size * 0.88;
    b.lines.forEach((line, i) => x.fillText(line, b.x + b.width / 2, top + i * lh));
  }
  x.restore();
  x.textAlign = "center"; x.fillStyle = C.label; x.font = "600 22px " + WIPPE_FONT;
  x.fillText(wippeTiltText(L.tilt, L.sum), L.width / 2, sz.height - 24);
  return { width: sz.width, height: sz.height };
}

/* ---------- Texte für Schüler:innen (du; keine Tippzeit-Wörter) ---------- */
const WIPPE_TEXT = {
  hint: "Trage Argumente zur Urteilsfrage ein und gewichte jedes: Pro-Argumente sprechen dafür (+1 bis +3), Contra-Argumente dagegen (−1 bis −3). " +
    "Lege auf jede Seite mindestens zwei Argumente.",
  question: "Urteilsfrage",
  argLabel: "Dein Argument",
  weightLabel: "Gewicht",
  weightNone: "Gewicht wählen …",
  weightOpt: (w) => wippeW(w) + (w > 0 ? " (Pro" : " (Contra") + (Math.abs(w) === 3 ? ", sehr stark)" : Math.abs(w) === 2 ? ", stark)" : ", schwach)"),
  add: "Zur Wippe hinzufügen",
  save: "Änderung speichern",
  cancel: "Abbrechen",
  edit: "Ändern",
  remove: "Entfernen",
  pro: "Pro-Argumente", contra: "Contra-Argumente",
  empty: "Noch keine Argumente auf deiner Wippe.",
  none: "Noch keines.",
  needText: "Bitte schreibe zuerst dein Argument.",
  needWeight: "Bitte wähle aus, wie stark dein Argument ist (−3 bis +3).",
  tooLong: "Ein Argument darf höchstens " + WIPPE_LIMITS.arg + " Zeichen lang sein.",
  many: "Auf deiner Wippe liegen schon " + WIPPE_LIMITS.args + " Argumente – mehr gehen nicht.",
  added: (w) => "Dein Argument liegt jetzt auf der Wippe (" + wippeW(w) + ").",
  saved: "Das Argument wurde geändert.",
  removed: "Das Argument wurde von der Wippe entfernt.",
  editing: "Du änderst gerade ein Argument – speichere die Änderung oder brich ab.",
  download: "Argumentationswippe als Bilddatei herunterladen",
  imgDone: "Das Bild deiner Argumentationswippe wird heruntergeladen.",
  imgFail: "Das Bild ließ sich gerade nicht erstellen. Bitte versuche es noch einmal.",
  graphic: (q) => "Argumentationswippe" + (q ? " zur Urteilsfrage „" + q + "“" : ""),
  item: (a) => (a.w > 0 ? "Pro-Argument " : "Contra-Argument ") + wippeW(a.w) + ": " + a.t,
  editAria: (a) => "Argument ändern: " + a.t,
  removeAria: (a) => "Argument entfernen: " + a.t,
  removeAsk: "Argument entfernen?",
  removeAskText: (a) => "„" + a.t + "“ wird von deiner Wippe entfernt.",
};
// Notfall-Feibeitsblatt (analog): eine Tabelle zum Eintragen statt der Wippe
const WIPPE_ANALOG_COLS = ["Pro-Argumente (Gewicht +1 bis +3)", "Contra-Argumente (Gewicht \u22121 bis \u22123)"];
const WIPPE_ANALOG_ROWS = 5;
const WIPPE_ANALOG_HINT = "Trage auf jeder Seite mindestens zwei Argumente ein und schreibe hinter jedes sein Gewicht, z. B. (+2) oder (\u22121).";
// für die Lehrkraft (Sie): Blattdetails, Blatt-Editor
const WIPPE_SPEC_TEXT = "Die Schüler:innen sammeln Argumente zur Urteilsfrage, legen sie auf die Pro- oder Contra-Seite und gewichten sie (1 bis 3). " +
  "Das KI-Feedback prüft immer, ob auf jeder Seite mindestens zwei Argumente liegen und ob jedes auf der passenden Seite liegt – die persönliche " +
  "Gewichtung nie. Eigene Punkte der Checkliste (höchstens " + WIPPE_LIMITS.ownPoints + ") kommen dazu. Eine Musterlösung gibt es nicht; mit der " +
  "Abgabe kommt ein Bild der Wippe.";
const wippeFileName = (q) => {
  const base = wippeStr(q).normalize("NFKD").replace(/[\u0300-\u036F]/g, "").replace(/ß/g, "ss").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
  return "Argumentationswippe" + (base ? "-" + base : "") + ".png";
};

/* ---------- Wippe und Bewertung im Blatt-Editor (und in Unterricks): vorausgefüllt, alles änderbar ---------- */
const WIPPE_TASK_TEXT = (q) => "Sammle Argumente zur Urteilsfrage „" + q + "“ und lege sie auf deine Argumentationswippe: Pro-Argumente sprechen dafür, " +
  "Contra-Argumente dagegen. Gewichte jedes Argument von 1 (schwach) bis 3 (sehr stark) und lege auf jede Seite mindestens zwei Argumente.";
const WIPPE_JUDGE_TEXT = (q) => "Bewerte die Urteilsfrage „" + q + "“ in einem zusammenhängenden Text. Stütze dich auf die Argumente deiner " +
  "Argumentationswippe und gehe so vor, wie es im Infokasten „So bewertest du eine Frage“ beschrieben ist.";
// Vorschläge für die Checkliste der Bewertungsaufgabe: die Bestandteile einer Bewertung (eine Zeile je Punkt)
const WIPPE_JUDGE_POINTS = [
  "Du nennst in der Einleitung die Urteilsfrage und worum es geht.",
  "Du legst Kriterien fest, nach denen du urteilst.",
  "Du stellst Pro- und Contra-Argumente dar und belegst sie mit Fachwissen oder dem Material.",
  "Du gewichtest die Argumente und begründest, welche schwerer wiegen.",
  "Du fällst ein begründetes Sachurteil nach fachlichen Kriterien.",
  "Du legst deine eigenen Wertmaßstäbe offen und begründest dein Werturteil.",
  "Du beantwortest die Urteilsfrage in einem klaren Fazit.",
];
const WIPPE_JUDGE_SOL = WIPPE_JUDGE_POINTS.join("\n");
// Video zur Bewertungsaufgabe (Wunsch der Lehrkraft vom 08.12.2026: ihr eigenes Erklärvideo, Titel wie auf YouTube) – vorausgefüllt wie Infokasten
// und Waage, im Blatt-Editor entfernbar; geladen erst nach dem Klick der Schüler:innen (siehe YouTube-Videos)
const WIPPE_JUDGE_VIDEO = Object.freeze({ id: "ET63ODfFmPo", title: "Operatoren in der Sekundarstufe II: Bewerten" });
// Infokasten vor der Bewertungsaufgabe (Absätze aus Läufen wie das Material). Belegt: Operatorenliste Landesabitur 2027 (Fachbereich II, Stand
// 1. August 2025) für „beurteilen“ und „bewerten/Stellung nehmen“; KCGO Politik und Wirtschaft (Stand 21.04.2026): im Urteil deskriptive und
// normative Argumente verschränken (Sach- und Werturteil), Kategorien wie Legitimität und Effizienz.
const WIPPE_BOX_TITLE = "So bewertest du eine Frage (Operator „bewerten“)";
const WIPPE_BOX = {
  title: WIPPE_BOX_TITLE,
  color: "blue",
  body: [
    [{ t: "Was heißt „bewerten“? ", f: "b" }, { t: "Nach der Operatorenliste des Landes Hessen heißt bewerten (auch „Stellung nehmen“): wie beurteilen – also " +
      "zu einer Frage auf der Grundlage von Kriterien und mit Fachwissen eine begründete Einschätzung geben –, aber zusätzlich deine eigenen Maßstäbe " +
      "begründet darlegen. Eine Bewertung verbindet also ein Sachurteil mit einem Werturteil." }],
    [{ t: "So baust du deine Bewertung auf:", f: "b" }],
    [{ t: "1. Einleitung: Nenne die Urteilsfrage und worum es geht." }],
    [{ t: "2. Kriterien: Lege fest, nach welchen Maßstäben du urteilst – zum Beispiel Wirksamkeit, Kosten und Nutzen, Gerechtigkeit, Freiheit, Sicherheit oder Legitimität." }],
    [{ t: "3. Abwägung: Stelle die wichtigsten Pro- und Contra-Argumente deiner Wippe dar, belege sie mit Fachwissen und dem Material und gewichte sie: " +
      "Welche wiegen schwerer – und warum?" }],
    [{ t: "4. Sachurteil: Komme nach fachlichen Kriterien zu einem begründeten Zwischenergebnis, zum Beispiel: „Mit Blick auf die Wirksamkeit spricht mehr " +
      "dafür, weil …“" }],
    [{ t: "5. Werturteil: Lege offen, welche Werte für dich den Ausschlag geben, und begründe, warum – zum Beispiel: „Für mich wiegt Freiheit schwerer " +
      "als …, weil …“" }],
    [{ t: "6. Fazit: Beantworte die Urteilsfrage klar – wenn nötig mit Einschränkungen oder Bedingungen." }],
    [{ t: "Sachurteil und Werturteil", f: "b" }],
    [{ t: "Ein Sachurteil stützt sich auf Fakten und überprüfbare Kriterien wie Wirksamkeit (Effektivität) oder das Verhältnis von Kosten und Nutzen " +
      "(Effizienz) – andere können es mit dem Material nachprüfen. Ein Werturteil stützt sich auf Werte und Normen wie Gerechtigkeit, Freiheit, " +
      "Sicherheit oder Legitimität – andere können mit guten Gründen anders urteilen; deshalb legst du deine Maßstäbe offen." }],
    [{ t: "Tipps", f: "b" }],
    [{ t: "• Trenne die beiden Urteile auch sprachlich, zum Beispiel „Aus fachlicher Sicht …“ (Sachurteil) und „Für mich persönlich …, weil mir … " +
      "wichtig ist“ (Werturteil)." }],
    [{ t: "• Deine Wippe ist dein Plan: Die stärksten Argumente (±3) stehen im Mittelpunkt, schwache nennst du kurz." }],
    [{ t: "• Gehe auf das stärkste Gegenargument ein und zeige, warum es dich nicht oder nur zum Teil überzeugt." }],
    [{ t: "• Verwende Fachbegriffe und belege deine Aussagen mit dem Material." }],
    [{ t: "• Dein Urteil darf abwägend sein („eher ja, weil …, sofern …“) – es muss aber eindeutig zu erkennen sein." }],
    [{ t: "Hieße der Operator „beurteilen“, ", f: "b" }, { t: "genügte eine begründete Einschätzung nach fachlichen Kriterien (Sachurteil): Deine eigenen " +
      "Wertmaßstäbe müsstest du dann nicht offenlegen." }],
  ],
};
// Waage als Miniatur neben der Bewertungsaufgabe (eigene Zeichnung; der Blatt-Editor macht daraus ein PNG und lädt es wie ein Bild hoch)
const WAAGE_ALT = "Waage: Zwei Seiten werden gegeneinander abgewogen – die schwerere Seite sinkt.";
const WAAGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">' +
  '<rect width="400" height="300" fill="#ffffff"/>' +
  '<path d="M130 284 H270 L252 260 H148 Z" fill="#546e7a"/>' +
  '<rect x="193" y="74" width="14" height="190" rx="5" fill="#546e7a"/>' +
  '<g stroke="#546e7a" stroke-width="4" stroke-linecap="round" fill="none"><path d="M61 90 L22 196 M61 90 L100 196"/><path d="M339 51 L300 153 M339 51 L378 153"/></g>' +
  '<g transform="rotate(-8 200 70)"><rect x="56" y="63" width="288" height="14" rx="7" fill="#37474f"/></g>' +
  '<circle cx="200" cy="70" r="14" fill="#263238"/>' +
  '<rect x="27" y="160" width="32" height="36" rx="4" fill="#2e7d32"/><rect x="62" y="170" width="30" height="26" rx="4" fill="#43a047"/><rect x="40" y="132" width="28" height="28" rx="4" fill="#66bb6a"/>' +
  '<rect x="326" y="133" width="26" height="20" rx="4" fill="#c62828"/>' +
  '<path d="M12 196 H110 Q106 222 61 225 Q16 222 12 196 Z" fill="#78909c"/>' +
  '<path d="M290 153 H388 Q384 179 339 182 Q294 179 290 153 Z" fill="#78909c"/>' +
  '</svg>';
/* WIPPE:END */

export { WIPPE_LIMITS, WIPPE_MIN, WIPPE_FIXED, WIPPE_WEIGHTS, wippeQ, wippeText, wippeItems, WIPPE_SPEC_TEXT, WIPPE_TASK_TEXT, WIPPE_JUDGE_TEXT, WIPPE_JUDGE_POINTS,
  WIPPE_JUDGE_SOL, WIPPE_JUDGE_VIDEO, WIPPE_BOX_TITLE, WIPPE_BOX, WAAGE_ALT, WAAGE_SVG };
