// Test-Doubles für den End-to-End-Test:
// 1) eine OpenAI-kompatible Mock-KI (Streaming und JSON-Antworten),
// 2) ein Nachbau der Lehrkraft-Schnittstelle von Feibeitsblatt mit demselben Krypto-Vertrag (PBKDF2 600 000 → HKDF
//    „feibeitsblatt/enc/v1“ / „feibeitsblatt/auth/v1“, privater RSA-OAEP-3072-Schlüssel AES-GCM-verschlüsselt, Umschläge {v:1, ek, iv, ct}).
import http from "node:http";
import { createHash, randomBytes } from "node:crypto";

const subtle = globalThis.crypto.subtle, te = new TextEncoder();
const b64 = (u8) => Buffer.from(u8 instanceof ArrayBuffer ? new Uint8Array(u8) : u8).toString("base64");
const unb64 = (s) => new Uint8Array(Buffer.from(s, "base64"));
const readBody = (req) => new Promise((res) => { let s = ""; req.on("data", (d) => (s += d)); req.on("end", () => res(s)); });

/* ---------- Mock-KI ---------- */
export function startMockAI(port) {
  const calls = [];
  const srv = http.createServer(async (req, res) => {
    if (req.url.endsWith("/models")) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ data: [{ id: "mock-1" }, { id: "mock-2" }] })); return; }
    if (!req.url.endsWith("/chat/completions")) { res.writeHead(404); res.end(); return; }
    if (req.headers.authorization !== "Bearer test-key-123456") { res.writeHead(401, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { message: "bad key" } })); return; }
    const body = JSON.parse(await readBody(req));
    calls.push(body);
    const sys = (body.messages.find((m) => m.role === "system") || {}).content || "";
    let text;
    if (sys.includes("{\"phasen\"")) {
      text = JSON.stringify({ phasen: [
        { titel: "TOP 10", punkte: [] },
        { titel: "Blitzlicht ohne iPad", punkte: ["Einstieg: «Ist das Bundesverfassungsgericht zu mächtig?»"] },
        { titel: "Partnerarbeit", punkte: ["Arbeitsblatt «Aufgaben des BVerfG»", "Ergebnisse vergleichen"] },
        { titel: "Diskussionsrunde", punkte: ["Pro und Contra sammeln"] },
      ], naechsteStundeAb: 4 });
    } else if (sys.includes("Du entwirfst ein Feibeitsblatt")) {
      text = "Hier ist der Entwurf:\n```json\n" + JSON.stringify({ title: "Mock-Blatt BVerfG", tasks: [
        { text: "Erkläre zwei Aufgaben des Bundesverfassungsgerichts.", material: "Das BVerfG wacht über das **Grundgesetz**.", ki_auftrag: "Erwartet: Normenkontrolle, Verfassungsbeschwerde.", antwort: "text" },
        { text: "Sammle Pro und Contra.", ki_auftrag: "Je zwei Argumente.", antwort: { tabelle: ["Pro", "Contra"], zeilen: 3 } },
      ] }) + "\n```";
    } else if (sys.includes("Du bist der Erklär-Chatbot")) {
      // Erklär-Chatbot einer Selbstlern-Phase: Rückfrage – bzw. beim Beenden eine kurze Rückmeldung (der Satz steht im System-Prompt des Workers)
      const last = body.messages[body.messages.length - 1].content;
      text = sys.includes("Jetzt beendet die Person das Gespräch") ? "Gut erklärt hast du, dass das Gericht Gesetze am Grundgesetz prüft. Schau dir noch einmal an, wer eine Normenkontrolle beantragen darf. (Mock-Rückmeldung)"
        : "Das klingt schon gut. Warum ist es wichtig, dass ein Gericht Gesetze prüfen darf? (Mock-Rückfrage auf: " + last.slice(0, 30) + ")";
    } else if (sys.includes("Du bist die KI-Begriffshilfe")) {
      text = "Normenkontrolle heißt: Das Gericht prüft, ob ein Gesetz zum Grundgesetz passt. (Mock-Antwort auf: " + body.messages[body.messages.length - 1].content.slice(0, 40) + ")";
    } else if (/Stundenfrage ändern/.test(body.messages[body.messages.length - 1].content)) {
      text = "Ich schlage vor, die Stundenfrage zuzuspitzen.\n```einheit\n" + JSON.stringify({ stundenfrage: "Ist das Bundesverfassungsgericht ein Ersatzgesetzgeber?", ablauf: ["Karikatur deuten", "Urteil analysieren", "Positionslinie"], begruendung: "Die Lerngruppe kennt die Grundlagen schon." }) + "\n```";
    } else {
      const last = body.messages[body.messages.length - 1].content;
      text = "## Vorschlag\nGern! Für **" + (/Thema: (.*)/.exec(sys) || [, "die Stunde"])[1] + "** schlage ich vor:\n\n- Einstieg mit Karikatur (10 min)\n- Partnerarbeit (20 min)\n\nIhre Nachricht war: " + last.slice(0, 60);
    }
    if (body.stream) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      const parts = text.match(/[\s\S]{1,25}/g);
      for (const p of parts) { res.write("data: " + JSON.stringify({ choices: [{ delta: { content: p } }] }) + "\n\n"); await new Promise((r) => setTimeout(r, 15)); }
      res.write("data: [DONE]\n\n"); res.end(); return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: "stop" }] }));
  });
  return new Promise((r) => srv.listen(port, "127.0.0.1", () => r({ srv, calls })));
}

/* ---------- Nachbau Feibeitsblatt ---------- */
export async function createFbTeacher(password) {
  const kdf = { salt: b64(crypto.getRandomValues(new Uint8Array(16))), iterations: 600000 };
  const base = await subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
  const master = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(kdf.salt), iterations: kdf.iterations }, base, 256);
  const hk = await subtle.importKey("raw", master, "HKDF", false, ["deriveBits", "deriveKey"]);
  const encKey = await subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode("feibeitsblatt/enc/v1") }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const authRaw = new Uint8Array(await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode("feibeitsblatt/auth/v1") }, hk, 256));
  const pair = await subtle.generateKey({ name: "RSA-OAEP", modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encPrivateKey = { iv: b64(iv), ct: b64(await subtle.encrypt({ name: "AES-GCM", iv }, encKey, await subtle.exportKey("pkcs8", pair.privateKey))) };
  return { kdf, authHash: createHash("sha256").update(authRaw).digest("hex"), publicKey: b64(await subtle.exportKey("spki", pair.publicKey)), encPrivateKey };
}
export async function makeEnvelope(publicKeyB64, payload) {
  const pub = await subtle.importKey("spki", unb64(publicKeyB64), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
  const k = await subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: "AES-GCM", iv }, k, te.encode(JSON.stringify(payload)));
  const ek = await subtle.encrypt({ name: "RSA-OAEP" }, pub, await subtle.exportKey("raw", k));
  return { v: 1, ek: b64(ek), iv: b64(iv), ct: b64(ct) };
}
export const answersDigest = (finals) => createHash("sha256").update(JSON.stringify(finals)).digest("hex");

// Maße eines PNG bzw. JPEG aus dem Kopf (wie imageInfo im Feibeitsblatt, ohne WebP) – null, wenn es keines ist
function imageInfo(b) {
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString("latin1", 12, 16) === "IHDR") return { mime: "image/png", w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return null;
      const mk = b[i + 1];
      if (mk === 0xd8 || (mk >= 0xd0 && mk <= 0xd7) || mk === 0x01) { i += 2; continue; }
      if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) return { mime: "image/jpeg", w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}
export async function startMockFeibeitsblatt(port, password, doorCode = "1104") {
  const teacher = await createFbTeacher(password);
  const sheets = new Map(), subs = [];
  // Bilder und PDF-Dateien zu Aufgaben (Nachtrag 37): was ankam (für die Prüfungen) und vorgetäuschte kurze Ausfälle (n Mal 503)
  const uploads = [], mediaFail = { image: 0, file: 0 };
  // Nachtrag 62: old.boxes = true spielt ein älteres Feibeitsblatt ohne Infokästen (übergeht before/after still, die Antwort nennt kein boxCount)
  // Nachtrag 67: old.solution = false bietet GET/PUT …/solution an (Vorgabe true: wie ein Feibeitsblatt ohne Lösungsteil – so laufen die älteren Schritte)
  // Nachtrag 72: old.edit = true spielt ein Feibeitsblatt ohne Live-Bearbeiten (GET ohne version, …/edit und PUT unbekannt)
  const old = { boxes: false, solution: true, edit: false };
  // Nachtrag 72: Aufrufe des Live-Bearbeitens (für die Prüfungen): {op: "start"|"cancel"|"publish"|"ck"|"sol", code, token?, version?, force?, status}
  const edits = [];
  let nextId = 1, finalWaitSec = 60;
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS" };
  const send = (res, status, data) => { res.writeHead(status, { "content-type": "application/json", ...cors }); res.end(JSON.stringify(data)); };
  const authed = (req) => { const m = /^Bearer\s+(\S+)$/.exec(req.headers.authorization || ""); return m && createHash("sha256").update(Buffer.from(m[1], "base64")).digest("hex") === teacher.authHash; };
  // Infokästen (Nachtrag 62) wie im Feibeitsblatt (validateBox/attachBoxes, Stand 3e04ecb): before je Aufgabe, after nur bei der letzten (Unterricks schickt es
  // nur dort), {title?, body? (Absätze aus Läufen {t, f?, h?}), color?} ohne weitere Felder, nie leer, Titel ≤ 120, höchstens 20 je Blatt → Fehlertext oder boxCount
  const runsOk = (m) => Array.isArray(m) && m.length > 0 && m.every((para) => Array.isArray(para) && para.every((r) => r && typeof r.t === "string" && Object.keys(r).every((k) => ["t", "f", "h"].includes(k))
    && (r.f == null || /^b?i?u?$/.test(r.f)) && (r.h == null || /^https?:\/\//.test(r.h))));
  const boxOk = (b) => b && typeof b === "object" && !Array.isArray(b) && Object.keys(b).every((k) => ["title", "body", "color"].includes(k))
    && (b.title == null || (typeof b.title === "string" && b.title.length <= 120)) && (b.body == null || runsOk(b.body))
    && (b.color == null || ["red", "orange", "yellow", "green", "blue"].includes(b.color)) && !!(b.title || b.body);
  function boxesOf(tasks) {
    let boxCount = 0;
    if (old.boxes) for (const t of tasks) { delete t.before; delete t.after; }
    for (const [i, t] of tasks.entries()) for (const key of ["before", "after"]) {
      if (t[key] == null) continue;
      if ((key === "after" && i !== tasks.length - 1) || !Array.isArray(t[key]) || !t[key].length || !t[key].every(boxOk)) return { error: "Infokasten " + key + " bei Aufgabe " + (i + 1) + " ungültig" };
      boxCount += t[key].length;
    }
    return boxCount > 20 ? { error: "Höchstens 20 Infokästen je Feibeitsblatt." } : { boxCount };
  }
  const tidsOf = (s) => s.tasks.map((t, i) => (typeof t.tid === "string" ? t.tid : "n" + (i + 1)));
  // was eine Aufgabe inhaltlich ausmacht (wie taskFingerprint im Feibeitsblatt, vereinfacht: Material als Text der Läufe)
  const fingerprint = (t) => JSON.stringify([String(t.text || "").trim(), (t.material || []).map((para) => para.map((r) => r.t).join("")).join("\n"), String(t.solution || "").trim(), t.answer || null]);
  const editing = (s) => !!s.editToken && s.editUntil > Date.now();
  // Checkliste bzw. Lösungsteil an die neue Reihenfolge anpassen (wie remapTaskRecord): from[j] = bisherige Stelle bzw. -1, stale = neu zu bestätigen
  function remap(rec, from, redo, blank) {
    if (!rec || !Array.isArray(rec.tasks)) return rec;
    const byN = new Map(rec.tasks.map((t) => [t.n, t])), stale = new Set(redo);
    (rec.stale || []).forEach((n) => { const j = from.indexOf(n - 1); if (j >= 0) stale.add(j + 1); });
    const out = { ...rec, tasks: from.map((k, j) => ({ ...(k >= 0 ? byN.get(k + 1) || blank : blank), n: j + 1 })) };
    delete out.stale;
    if (stale.size) out.stale = [...stale].sort((a, b) => a - b);
    return out;
  }
  const srv = http.createServer(async (req, res) => {
    if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
    const u = new URL(req.url, "http://x"), p = u.pathname, raw = await readBody(req), body = raw ? JSON.parse(raw) : {};
    let im;   // öffentlich wie im Feibeitsblatt: Bild einer Aufgabe (für das Notfall-Feibeitsblatt)
    if ((im = /^\/api\/sheet\/([A-Z0-9]+)\/images\/([0-9a-f]{16})$/.exec(p))) { const s0 = sheets.get(im[1]), d = s0 && s0.imageData && s0.imageData[im[2]]; return d ? send(res, 200, { ok: true, ...d }) : send(res, 404, { ok: false, error: "Bild nicht gefunden" }); }
    if (p === "/api/teacher/door" && req.method === "POST") return String(body.doorCode) === doorCode ? send(res, 200, { ok: true, setup: true, kdf: teacher.kdf }) : send(res, 403, { ok: false, error: "Falscher Türcode.", code: "wrong_code" });
    if (!p.startsWith("/api/teacher/")) return send(res, 404, { ok: false, error: "nicht gefunden" });
    if (!authed(req)) return send(res, 401, { ok: false, error: "Nicht angemeldet.", code: "unauthorized" });
    if (p === "/api/teacher/login") return send(res, 200, { ok: true, publicKey: teacher.publicKey, encPrivateKey: teacher.encPrivateKey, kdf: teacher.kdf });
    if (p === "/api/teacher/ai") return send(res, 200, { ok: true, provider: "cloudflare", label: "Cloudflare Workers AI", model: "@cf/google/gemma-4-26b-a4b-it", ready: true, finalWaitSec });
    if (p === "/api/teacher/final-wait") { finalWaitSec = body.waitSec; return send(res, 200, { ok: true, finalWaitSec }); }
    if (p === "/api/teacher/sheets" && req.method === "GET") return send(res, 200, { ok: true, sheets: [...sheets.values()].map((s) => ({ code: s.code, title: s.title, createdAt: s.createdAt, taskCount: s.tasks.length, submissionCount: subs.filter((x) => x.code === s.code && x.stage === "final").length, firstCount: 0, escape: s.escape || null })) });
    if (p === "/api/teacher/sheets" && req.method === "POST") {
      if (!Array.isArray(body.tasks) || !body.tasks.length || body.tasks.some((t) => !t.text)) return send(res, 400, { ok: false, error: "Aufgabe fehlt" });
      for (const t of body.tasks) if (t.material && (!Array.isArray(t.material) || t.material.some((para) => !Array.isArray(para)))) return send(res, 400, { ok: false, error: "Material-Format" });
      // aus der Zahl der Blätter – „0“/„1“ werden „9“, dadurch wiederholen sich Codes (z. B. 10 und 19 → MCK299): nie ein vorhandenes Blatt überschreiben
      let code, k = sheets.size + 2;
      do code = "MCK" + String(k++).padStart(3, "2").replace(/[01]/g, "9"); while (sheets.has(code));
      if (body.escape && (!/^[a-z0-9-]{3,60}$/.test(String(body.escape.id || "")) || !body.escape.name)) return send(res, 400, { ok: false, error: "Escape-Kennung ungültig" });
      // Nachtrag 71: Argumentationswippe wie im Feibeitsblatt (validateAnswerSpec: genau {type:"wippe", q}, q einzeilig 1–240; höchstens 3 je Blatt)
      if (body.tasks.some((t) => t.answer && !["table", "photo", "wippe"].includes(t.answer.type))) return send(res, 400, { ok: false, error: "Antwortart ungültig" });
      if (body.tasks.some((t) => t.answer && t.answer.type === "wippe" && (Object.keys(t.answer).join() !== "type,q" || typeof t.answer.q !== "string" || !t.answer.q.trim() || t.answer.q.length > 240 || /\n/.test(t.answer.q)))
        || body.tasks.filter((t) => t.answer && t.answer.type === "wippe").length > 3) return send(res, 400, { ok: false, error: "Aufgabe: Die Antwortart hat ein ungültiges Format." });
      // Infokästen (Nachtrag 62): siehe boxesOf; die Antwort nennt boxCount
      const bx = boxesOf(body.tasks);
      if (bx.error) return send(res, 400, { ok: false, error: bx.error });
      const boxCount = bx.boxCount;
      sheets.set(code, { code, title: body.title || "Feibeitsblatt", tasks: body.tasks, createdAt: Date.now(), escape: body.escape ? { id: body.escape.id, name: body.escape.name } : null, version: 1, editToken: null, editUntil: 0 });
      return send(res, 200, { ok: true, code, title: body.title, createdAt: Date.now(), taskCount: body.tasks.length, ...(old.boxes ? {} : { boxCount }) });
    }
    let m;
    if ((m = /^\/api\/teacher\/sheets\/([A-Z0-9]+)$/.exec(p)) && req.method === "GET") {
      const s = sheets.get(m[1]);
      if (!s) return send(res, 404, { ok: false, error: "weg" });
      const { imageData, fileParts, version, editToken, editUntil, pending, ...rest } = s;
      const submissionCount = subs.filter((x) => x.code === s.code && x.stage === "final").length;
      // wie routeSheetGet im Feibeitsblatt (Nachtrag 72): Stand, feste Kennungen der Aufgaben, laufende Bearbeitung
      return send(res, 200, { ok: true, sheet: { ...rest, submissionCount, ...(old.edit ? {} : { version: version || 1, tids: tidsOf(s), editUntil: editing(s) ? editUntil : null }) } });
    }
    // Live-Bearbeiten (Nachtrag 72) wie routeEditStart/routeEditCancel/routeSheetPublish im Feibeitsblatt (Stand nach PR #46)
    if ((m = /^\/api\/teacher\/sheets\/([A-Z0-9]+)\/edit$/.exec(p)) && !old.edit) {
      const s = sheets.get(m[1]);
      if (!s) return send(res, 404, { ok: false, error: "weg", code: "not_found" });
      const token = typeof body.token === "string" ? body.token.toLowerCase() : "";
      if (!/^[0-9a-f]{32}$/.test(token)) return send(res, 400, { ok: false, error: "Ungültige Kennung der Bearbeitung.", code: "bad_request" });
      if (req.method === "POST") {
        const ver = body.version == null ? 0 : body.version, v = s.version || 1;
        const free = (!s.editToken || s.editToken === token || !editing(s) || body.force === true) && (!ver || ver === v);
        if (!free) {
          edits.push({ op: "start", code: s.code, token, version: ver, force: body.force === true, status: 409 });
          return ver && ver !== v ? send(res, 409, { ok: false, error: "Das Feibeitsblatt wurde inzwischen geändert.", code: "edit_changed", v })
            : send(res, 409, { ok: false, error: "Das Feibeitsblatt wird gerade an anderer Stelle bearbeitet.", code: "edit_busy", until: s.editUntil });
        }
        if (s.editToken !== token) s.pending = { images: {}, files: {} };   // eine neue Bearbeitung: nie veröffentlichte Uploads weg
        s.editToken = token; s.editUntil = Date.now() + 120000;
        edits.push({ op: "start", code: s.code, token, version: ver, force: body.force === true, status: 200 });
        return send(res, 200, { ok: true, version: v, until: s.editUntil });
      }
      if (req.method === "DELETE") {
        const mine = s.editToken === token;
        if (mine) { s.editToken = null; s.editUntil = 0; s.pending = { images: {}, files: {} }; }
        edits.push({ op: "cancel", code: s.code, token, status: 200 });
        return send(res, 200, { ok: true, released: mine });
      }
    }
    if ((m = /^\/api\/teacher\/sheets\/([A-Z0-9]+)$/.exec(p)) && req.method === "PUT" && !old.edit) {
      const s = sheets.get(m[1]);
      if (!s) return send(res, 404, { ok: false, error: "weg", code: "not_found" });
      const token = typeof body.token === "string" ? body.token.toLowerCase() : "", log = { op: "publish", code: s.code, token, version: body.version, body };
      edits.push(log);
      const fail = (status, error, code) => { log.status = status; return send(res, status, { ok: false, error, code }); };
      if (!/^[0-9a-f]{32}$/.test(token) || !Number.isSafeInteger(body.version)) return fail(400, "Ungültige Anfrage.", "bad_request");
      if (!Array.isArray(body.tasks) || !body.tasks.length || body.tasks.length > 30 || body.tasks.some((t) => !t || !String(t.text || "").trim())) return fail(400, "Aufgabe fehlt");
      if (body.tasks.some((t) => t.answer && !["table", "photo", "gap", "map", "wippe"].includes(t.answer.type))) return fail(400, "Antwortart ungültig");
      const bx = boxesOf(body.tasks);
      if (bx.error) return fail(400, bx.error);
      if (s.editToken !== token) return fail(409, "Die Bearbeitung wurde an anderer Stelle übernommen.", "edit_lost");
      if ((s.version || 1) !== body.version) return fail(409, "Das Feibeitsblatt wurde inzwischen geändert.", "edit_changed");
      // Bilder und PDF-Dateien: schon veröffentlichte dieses Blattes oder in dieser Bearbeitung hochgeladene
      const pend = s.pending || { images: {}, files: {} };
      const imgOf = new Map(s.tasks.flatMap((t) => t.images || []).map((x) => [x.id, x])), fileOf = new Map(s.tasks.flatMap((t) => t.files || []).map((x) => [x.id, x]));
      const used = new Set(), oldTids = tidsOf(s), known = new Set(oldTids), tids = [];
      const tasks = [];
      for (const [i, t] of body.tasks.entries()) {
        const images = [], files = [];
        for (const id of t.images || []) {
          const x = imgOf.get(id) || pend.images[id];
          if (!x) return fail(400, "Aufgabe " + (i + 1) + ": Ein Bild bzw. eine PDF-Datei fehlt.", "media_missing");
          if (used.has(id)) return fail(400, "Ein Bild oder eine PDF-Datei steht bei mehreren Aufgaben.");
          used.add(id); images.push(x);
        }
        for (const id of t.files || []) {
          const x = fileOf.get(id) || pend.files[id];
          if (!x) return fail(400, "Aufgabe " + (i + 1) + ": Ein Bild bzw. eine PDF-Datei fehlt.", "media_missing");
          if (used.has(id)) return fail(400, "Ein Bild oder eine PDF-Datei steht bei mehreren Aufgaben.");
          used.add(id); files.push(x);
        }
        if (images.filter((x) => x.mode !== "card").length > 5) return fail(400, "Aufgabe " + (i + 1) + ": Höchstens 5 Bilder je Aufgabe.", "too_many_images");
        let tid = typeof t.tid === "string" && known.has(t.tid) && !tids.includes(t.tid) ? t.tid : "";
        while (!tid) { tid = "t" + randomBytes(4).toString("hex"); if (known.has(tid) || tids.includes(tid)) tid = ""; }
        tids.push(tid);
        const { images: _i, files: _f, tid: _t, ...rest } = t;
        tasks.push({ ...rest, tid, images, files });
      }
      const oldIdx = new Map(oldTids.map((t, i) => [t, i])), from = tids.map((t) => (oldIdx.has(t) ? oldIdx.get(t) : -1));
      const added = [], changed = [];
      tasks.forEach((t, j) => { if (from[j] < 0) added.push(j + 1); else if (fingerprint(s.tasks[from[j]]) !== fingerprint(t)) changed.push(j + 1); });
      const removed = oldTids.flatMap((t, i) => (tids.includes(t) ? [] : [i + 1]));
      const redo = [...changed, ...added].sort((a, b) => a - b);
      s.checklist = remap(s.checklist, from, redo, { points: [] });
      s.solution = remap(s.solution, from, redo, { text: "" });
      s.title = String(body.title || s.title); s.tasks = tasks; s.version = (s.version || 1) + 1; s.editToken = null; s.editUntil = 0; s.pending = { images: {}, files: {} };
      log.status = 200;
      return send(res, 200, { ok: true, version: s.version, title: s.title, taskCount: tasks.length, tids, added, changed, removed,
        ckStale: (s.checklist && s.checklist.stale) || [], solStale: (s.solution && s.solution.stale) || [],
        videoCount: tasks.reduce((k, t) => k + (t.videos ? t.videos.length : 0), 0), boxCount: bx.boxCount });
    }
    // Bild zu einer Aufgabe wie im Feibeitsblatt (validateImageUpload, routeImageUpload): Kennung, Aufgabe, Anzeige, Base64 eines PNG/JPEG ≤ 500 KB; gleiche Kennung → existing
    if ((m = /^\/api\/teacher\/sheets\/([A-Z0-9]+)\/images$/.exec(p)) && req.method === "POST") {
      const s = sheets.get(m[1]);
      if (!s) return send(res, 404, { ok: false, error: "weg", code: "not_found" });
      const { id, task, mode, alt = "", data } = body;
      // task 0 = Upload während einer Bearbeitung (Nachtrag 72): nur mit der Kennung der laufenden Bearbeitung, liegt bis zum Veröffentlichen in s.pending
      if (!/^[0-9a-f]{16}$/.test(String(id)) || !Number.isInteger(task) || task < 0 || task > s.tasks.length || (task === 0 && old.edit) || !["thumb", "inline"].includes(mode) || typeof data !== "string" || typeof alt !== "string" || alt.length > 200)
        return send(res, 400, { ok: false, error: "Ungültige Anfrage." });
      if (task === 0 && (s.editToken !== String(body.edit || "").toLowerCase() || !editing(s))) return send(res, 409, { ok: false, error: "Die Bearbeitung wurde an anderer Stelle übernommen.", code: "edit_lost" });
      const buf = Buffer.from(data, "base64"), info = imageInfo(buf);
      if (buf.toString("base64") !== data || !info) return send(res, 400, { ok: false, error: "Das Bild konnte nicht gelesen werden (erlaubt sind JPG, PNG und WebP).", code: "bad_image" });
      if (buf.length > 500 * 1024) return send(res, 413, { ok: false, error: "Das Bild ist zu groß.", code: "too_large" });
      s.imageData = s.imageData || {};
      if (s.imageData[id]) return send(res, 200, { ok: true, existing: true, image: { id, task, mode } });
      if (mediaFail.image > 0) { mediaFail.image--; return send(res, 503, { ok: false, error: "Feibeitsblatt ist kurz nicht erreichbar." }); }
      if (task === 0) {
        s.imageData[id] = { mime: info.mime, w: info.w, h: info.h, data };
        s.pending.images[id] = { id, mode, w: info.w, h: info.h, alt };
        uploads.push({ kind: "image", code: s.code, id, task, mode, alt, mime: info.mime, w: info.w, h: info.h, bytes: buf.length, edit: s.editToken });
        return send(res, 200, { ok: true, image: { id, task, pos: 0, mode, mime: info.mime, w: info.w, h: info.h, bytes: buf.length, alt } });
      }
      const t = s.tasks[task - 1];
      if ((t.images || []).length >= 5) return send(res, 400, { ok: false, error: "Höchstens 5 Bilder je Aufgabe.", code: "too_many_images" });
      s.imageData[id] = { mime: info.mime, w: info.w, h: info.h, data };
      t.images = [...(t.images || []), { id, mode, w: info.w, h: info.h, alt }];
      uploads.push({ kind: "image", code: s.code, id, task, mode, alt, mime: info.mime, w: info.w, h: info.h, bytes: buf.length });
      return send(res, 200, { ok: true, image: { id, task, pos: t.images.length - 1, mode, mime: info.mime, w: info.w, h: info.h, bytes: buf.length, alt } });
    }
    // Teil einer PDF-Datei wie im Feibeitsblatt (validateFileUpload, routeFileUpload): je 512 KB, Teil 0 beginnt mit %PDF-, vollständig = alle Teile da
    if ((m = /^\/api\/teacher\/sheets\/([A-Z0-9]+)\/files$/.exec(p)) && req.method === "POST") {
      const s = sheets.get(m[1]), CH = 512 * 1024;
      if (!s) return send(res, 404, { ok: false, error: "weg", code: "not_found" });
      const { id, task, name, bytes, chunks, n, data } = body;
      if (!/^[0-9a-f]{16}$/.test(String(id)) || !Number.isInteger(task) || task < 0 || task > s.tasks.length || (task === 0 && old.edit) || !Number.isInteger(bytes) || bytes < 1 || bytes > 6 * 1024 * 1024
        || chunks !== Math.ceil(bytes / CH) || !Number.isInteger(n) || n < 0 || n >= chunks || typeof name !== "string" || !name) return send(res, 400, { ok: false, error: "Ungültige Anfrage." });
      if (task === 0 && (s.editToken !== String(body.edit || "").toLowerCase() || !editing(s))) return send(res, 409, { ok: false, error: "Die Bearbeitung wurde an anderer Stelle übernommen.", code: "edit_lost" });
      const buf = Buffer.from(String(data), "base64");
      if (buf.length !== (n < chunks - 1 ? CH : bytes - n * CH)) return send(res, 400, { ok: false, error: "Teil " + (n + 1) + " der Datei hat nicht die erwartete Größe.", code: "bad_file" });
      if (n === 0 && buf.toString("latin1", 0, 5) !== "%PDF-") return send(res, 400, { ok: false, error: "Das ist keine PDF-Datei.", code: "bad_file" });
      if (mediaFail.file > 0) { mediaFail.file--; return send(res, 503, { ok: false, error: "Feibeitsblatt ist kurz nicht erreichbar." }); }
      s.fileParts = s.fileParts || {};
      const fp = s.fileParts[id] || (n === 0 ? (s.fileParts[id] = { task, name, bytes, chunks, parts: [] }) : null);
      if (!fp) return send(res, 400, { ok: false, error: "Zu dieser Datei fehlt der erste Teil.", code: "bad_request" });
      const existing = !!fp.parts[n];
      fp.parts[n] = buf;
      const complete = fp.parts.filter(Boolean).length === chunks;
      if (complete && !fp.done) {
        fp.done = true;
        if (task === 0) s.pending.files[id] = { id, name, bytes };
        else { const t = s.tasks[task - 1]; t.files = [...(t.files || []), { id, name, bytes }]; }
        uploads.push({ kind: "file", code: s.code, id, task, name, bytes, sha: createHash("sha256").update(Buffer.concat(fp.parts)).digest("hex"), ...(task === 0 ? { edit: s.editToken } : {}) });
      }
      return send(res, 200, { ok: true, ...(existing ? { existing: true } : {}), file: { id, task, n, chunks, complete } });
    }
    if ((m = /^\/api\/teacher\/sheets\/([A-Z0-9]+)\/submissions$/.exec(p))) {
      const list = subs.filter((x) => x.code === m[1]).map((x) => ({ id: x.id, receivedAt: x.receivedAt, stage: x.stage, envelope: x.envelope, finalEnv: x.finalEnv }));
      return send(res, 200, { ok: true, submissions: list, next: null });
    }
    if ((m = /^\/api\/teacher\/sheets\/([A-Z0-9]+)\/checklist$/.exec(p))) {
      const s = sheets.get(m[1]);
      if (!s) return send(res, 404, { ok: false, error: "weg" });   // unbekanntes Blatt (z. B. nur in Unterricks verknüpft) – nie die Attrappe abstürzen lassen
      if (req.method === "POST") return send(res, 200, { ok: true, draft: { v: 1, ai: true, tasks: s.tasks.map((t, i) => ({ n: i + 1, points: ["Punkt A" + (i + 1)] })) }, final: null, generated: true });
      if (req.method === "PUT") {
        // sheetVersion (Nachtrag 72): nur, solange das Blatt noch diesen Stand hat – die Nummern gehören zu ihm
        const { sheetVersion, ...rest } = body;
        if (sheetVersion != null) edits.push({ op: "ck", code: s.code, version: sheetVersion, body: rest, status: sheetVersion === (s.version || 1) ? 200 : 409 });
        if (sheetVersion != null && sheetVersion !== (s.version || 1)) return send(res, 409, { ok: false, error: "Das Feibeitsblatt wurde inzwischen geändert.", code: "edit_changed" });
        s.checklist = rest; return send(res, 200, { ok: true, final: { v: 1, ...rest }, updatedAt: Date.now() });
      }
      if (req.method === "GET") return send(res, 200, { ok: true, checklist: s.checklist ? { draft: null, final: { v: 1, ...s.checklist }, updatedAt: Date.now() } : null, aiFeedback: true, aiReady: true });
    }
    if ((m = /^\/api\/teacher\/sheets\/([A-Z0-9]+)\/solution$/.exec(p)) && !old.solution) {
      const s = sheets.get(m[1]);
      if (!s) return send(res, 404, { ok: false, error: "weg" });
      if (req.method === "PUT") {
        const { sheetVersion, ...rest } = body;
        if (sheetVersion != null) edits.push({ op: "sol", code: s.code, version: sheetVersion, body: rest, status: sheetVersion === (s.version || 1) ? 200 : 409 });
        if (sheetVersion != null && sheetVersion !== (s.version || 1)) return send(res, 409, { ok: false, error: "Das Feibeitsblatt wurde inzwischen geändert.", code: "edit_changed" });
        s.solution = rest; return send(res, 200, { ok: true, final: { v: 1, ...rest }, updatedAt: Date.now() });
      }
      if (req.method === "GET") return send(res, 200, { ok: true, solution: s.solution ? { draft: null, final: { v: 1, ...s.solution }, updatedAt: Date.now() } : null, aiReady: true,
        checklist: { final: !!s.checklist, grade: (s.checklist && s.checklist.grade) || null } });
    }
    send(res, 404, { ok: false, error: "nicht gefunden" });
  });
  // Abgabe einer Schülerin (wie die Schülerseite von Feibeitsblatt sie verschlüsselt) samt serverseitig versiegelter finaler Rückmeldung
  // photos[i] = data:-URL eines JPEG für Foto-Aufgaben (wie das Feibeitsblatt: final „[Foto]“, Bild in answers[i].photo)
  async function addSubmission(code, person, answers, photos = []) {
    const payload = { v: 1, stage: "final", sheetCode: code, sheetTitle: sheets.get(code).title, person, answers: answers.map((a, i) => (photos[i] ? { first: "[Foto]", final: "[Foto]", photo: photos[i] } : { first: a, final: a })),
      feedback: answers.map(() => ({ covered: ["Gute Gliederung"], missing: ["Beispiel ergänzen"] })), feedbackAt: new Date().toISOString(), submittedAt: new Date().toISOString(), finalMode: true };
    const fin = { kind: "feibeitsblatt-final", v: 1, at: new Date().toISOString(), ah: answersDigest(answers.map((a, i) => (photos[i] ? "[Foto]" : a))), results: answers.map(() => ({ covered: ["Normenkontrolle genannt"], missing: ["Verfassungsbeschwerde fehlt"] })) };
    subs.push({ id: nextId++, code, stage: "final", receivedAt: Date.now(), envelope: await makeEnvelope(teacher.publicKey, payload), finalEnv: JSON.stringify(await makeEnvelope(teacher.publicKey, fin)) });
  }
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  return { srv, sheets, addSubmission, uploads, mediaFail, old, edits };
}

/* ---------- Drucker-Attrappe für Cloudflare Browser Run (Quick Action „pdf“, siehe worker/render.js) ----------
 * Nimmt denselben Auftrag an (html, rejectRequestPattern, gotoOptions, pdfOptions) und druckt mit dem Chromium von Playwright.
 * mode: "ok" | "busy" (503) | "rate" (429 ein Mal, dann ok) | "fail" (422) | "quota" (Tageskontingent aufgebraucht) */
export function startMockPrinter(port, browser, { weiter = "" } = {}) {   // weiter: Adresse des echten Drucker-Dienstes (server/druck) – unter Node Vorgabe (E2E_DRUCKER=attrappe schaltet ab)
  const st = { calls: [], blocked: [], mode: "ok" };
  const srv = http.createServer(async (req, res) => {
    if (req.method !== "POST") { res.writeHead(405); res.end(); return; }
    const body = JSON.parse(await readBody(req));
    st.calls.push(body);
    const mode = st.mode;
    if (mode === "rate") st.mode = "ok";
    if (mode === "busy") { res.writeHead(503); res.end("Service unavailable"); return; }
    if (mode === "rate") { res.writeHead(429); res.end("Too many requests"); return; }
    if (mode === "fail") { res.writeHead(422); res.end("Unprocessable: Navigation timeout of 30000 ms exceeded"); return; }
    if (mode === "quota") { res.writeHead(429); res.end("Error processing the request: Unable to create new browser: code: 429: message: Browser time limit exceeded for today"); return; }
    if (weiter) {   // echter Drucker-Dienst: Auftrag weiterreichen (Aufruf und Abweisungen bleiben hier sichtbar)
      try {
        const r = await fetch(weiter, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const ab = r.headers.get("x-druck-abgewiesen");
        if (ab) { try { st.blocked.push(...JSON.parse(decodeURIComponent(ab))); } catch {} }
        const h = {}; for (const k of ["content-type", "x-browser-ms-used", "retry-after"]) if (r.headers.get(k)) h[k] = r.headers.get(k);
        res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
      } catch (e) { res.writeHead(503); res.end("Drucker-Dienst nicht erreichbar: " + String(e && e.message)); }
      return;
    }
    const t0 = Date.now(), ctx = await browser.newContext();
    try {
      const page = await ctx.newPage();
      const pats = (body.rejectRequestPattern || []).map((p) => new RegExp(p));
      await page.route("**/*", (route) => { const u = route.request().url(); if (pats.some((p) => p.test(u))) { st.blocked.push(u); return route.abort(); } return route.continue(); });
      await page.setContent(body.html, { waitUntil: (body.gotoOptions && body.gotoOptions.waitUntil) || "load", timeout: 30000 });
      const o = body.pdfOptions || {};
      const pdf = await page.pdf({ format: o.format || "a4", printBackground: !!o.printBackground, preferCSSPageSize: !!o.preferCSSPageSize, margin: o.margin });
      res.writeHead(200, { "content-type": "application/pdf", "x-browser-ms-used": String(Date.now() - t0) }); res.end(pdf);
    } catch (e) { res.writeHead(500); res.end(String(e && e.message)); }
    finally { await ctx.close(); }
  });
  return new Promise((r) => srv.listen(port, "127.0.0.1", () => r({ srv, get calls() { return st.calls; }, get blocked() { return st.blocked; }, set mode(m) { st.mode = m; }, get mode() { return st.mode; } })));
}
