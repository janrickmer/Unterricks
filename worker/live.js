// live.js – Live-Synchronisation der Präsentation: ein Durable Object je Sitzung (SQLite-Backend, im Free-Plan verfügbar) mit
// WebSocket-Hibernation. Nur die Lehrkraft kann Folien wechseln; Schüler:innen erhalten nur die aktuelle Folie als signierten Link
// (sie können also nicht vorblättern). Fällt der WebSocket aus, fragt der Browser den Stand alle 2 s über HTTP ab.
// Codefolie (11.11.2026): Folie 0 = Sitzungscode mit QR-Code vor Folie 1, Platzhalterfolien (codeSlides) und „Sitzungscode zeigen“
// (codeShown; seit Nachtrag 73 nur bei Lehrkraft und Beamer) erscheinen als Codefolie (view "code" mit code, title, lines) – Code, Titel und Platzhalter schickt die Lehrkraft beim Start.
// Beamergeräte (Nachtrag 15, worker/beamer.js): dritte Rolle „beamer“ – sehen dasselbe wie die Schüler:innen und zusätzlich die nächste Folie
// zum Vorladen (next), zählen nicht als Schüler:innen (die Lehrkraft bekommt ihre Zahl als beamers) und steuern nichts. Ihre Schlüssel tragen
// die Generation bgen; „Beamer trennen“ (/beamer-reset) erhöht sie und schließt alle Beamer-Verbindungen (Code 4001). Eine Beamer-Verbindung merkt
// sich den Ablauf ihres Schlüssels (Anhang exp): ist er vorbei, schließt die nächste Nachricht an alle sie ebenfalls (4001) – die Kopplung gilt
// so auch bei offenem WebSocket höchstens 6 Stunden.
// Timer (Nachtrag 16): {t:"timer", op} der Lehrkraft (livestate.js) – alle bekommen timer {left, total, paused} mit der Restzeit zum Sendezeitpunkt;
// gesendet wird nur bei Änderungen (Start, Pause, Weiter, Verlängern, Ende), nie im Sekundentakt – den Ablauf zeigen die Seiten selbst.
// Material erscheint mit seiner Materialfolie (Nachtrag 44, Teil 1): Zeigt die Lehrkraft eine Codefolie mit Überschrift, vermerkt das Objekt die Überschrift in
// D1 (lessons.reveals, eine Anweisung – die Kennung der Sitzung trägt die Verbindung der Lehrkraft als Anhang) und schickt allen noch einmal den Stand mit
// revealAt (Zeitpunkt, kein Titel): Die Schüler:innen-Seiten laden dann ihr Material neu (zugeordnet wird erst dort, public/reveal.js). Eine Freigabe von Hand
// stößt /reveal an. Ältere, gecachte Seiten überspringen den Stand (dasselbe v) – es gibt keine neue Art von Nachricht.
// Anonyme Umfrage (Nachtrag 46, public/polls.js): Zeigt die Präsentation eine Umfragefolie, bekommen alle poll (Frage, Antworten, offen/beendet; Lehrkraft mit
// Zahlen, Beamer nur mit der Zahl der Antworten bzw. – nach „Ergebnis am Beamer zeigen“ – der Verteilung, Schüler:innen nie mit Zahlen). Gezählt wird hier im
// Objekt (Speicher „polls“ = Einträge je Umfrage, „pv:<Kennung>“ = Prüfwerte der Geräte, die schon abgestimmt haben – getrennt von den Antworten): /poll-vote
// nimmt eine Stimme nur an, solange genau diese Folie gezeigt wird, je Gerät einmal. 2 Minuten nach der ersten Antwort beendet der Wecker (alarm) die Umfrage,
// schreibt das Ergebnis nach D1 (lessons.polls) und schickt allen den Stand mit pollAt – die Schüler:innen-Seiten laden dann ihr Ergebnis.
// Antworten vorzeitig sichtbar (Nachtrag 68, Änderung 1): „Ergebnis schon jetzt für alle zeigen“ bzw. „Einträge für alle sichtbar machen“ ({t:"poll"|"collect", op:"all", on}
// der Lehrkraft, im Zustand pollForAll/collectForAll) – dann bekommen auch die Schüler:innen die Verteilung bzw. die sichtbaren Einträge, und jede neue Stimme bzw.
// jeder neue Eintrag geht auch an sie (live mitwachsend); sonst wie bisher nur an Lehrkraft und Beamer.
// Wortwolke und Textbündel (Nachtrag 54, public/collects.js): Zeigt die Präsentation eine Sammelfolie, bekommen alle collect (Fragestellung, Höchstzahl je Gerät,
// offen/gesperrt/beendet; Schüler:innen nie Einträge, der Beamer die sichtbaren Einträge nur nach „Am Beamer zeigen“, die Lehrkraft alle samt ausgeblendeten). Gesammelt
// wird hier im Objekt (Speicher „collects“ = Einträge je Sammlung, „cv:<Kennung>“ = je Prüfwert eines Geräts nur die Zahl seiner Einträge – getrennt von den Einträgen,
// „collectr“ = wann die Lehrkraft eine Sammlung zuletzt gelöscht hat): Die Sammlung beginnt, sobald ihre Folie aktuell wird, und endet mit der nächsten Folie (auch
// rückwärts), mit „Präsentation für alle beenden“ bzw. 15 Minuten nach dem Ende der letzten Verbindung der Lehrkraft; beendet bleibt sie beendet, bis die Lehrkraft
// sie wieder öffnet. Dann schreibt das Objekt das Ergebnis nach D1 (lessons.collects) und schickt allen den Stand mit collectAt (wie pollAt). Ein Wecker (alarm) für
// Umfragen und Sammlungen – ein Durable Object hat nur einen.
// Foto vom Tafelbild (Nachtrag 64, public/tafellib.js): Je Präsentation hält das Objekt im Speicher „tafel:<Datei>“ die Sicherungsfolien (Fläche) und die Stände der Fotos –
// gesetzt vom Server nach jedem Hochladen bzw. Entfernen (/tafel, worker/files.js notifyTafel; gilt immer) und beim Start der Präsentation aus den Daten der Lehrkraft
// (nur, wenn noch nichts da ist: eine ältere Seite der Lehrkraft überschreibt nie ein neueres Foto). Zeigt die aktuelle Folie ein Foto, bekommen alle photo {n, url, box, w, h, v}
// (signierter Link) – auch die Schüler:innen; Lehrkraft und Beamer dazu tafel {n, box} (dort steht der QR-Code). Ein neues Foto ändert v nicht (das Folienbild lädt nicht neu).
import { DurableObject } from "cloudflare:workers";
import { HttpError, json, requireSecret, signLink, checkLink, isId, readJson, bad } from "./lib.js";
import { LIVE_IDLE as IDLE, liveReduce, liveView, liveNext, liveTimer, liveVideo, livePoll, liveCollect, collectSlideOf, liveWippe, livePlenum } from "./livestate.js";
import { cleanPlenumEntry, newPlenum, plenumCommand, plenumRate, plenumSums, plenumMessage, unlockedPut, wippeFileOf, ARG_ID_RE, showSpots, questionKey } from "../public/wippe.js";
import { shareSince, SHARE_VALID } from "./db.js";
import { cleanPollEntry, newPoll, pollVote, pollMessage, pollClosed, pollClosesAt, pollResultOf, pollResultsPut, pollResultsDrop, pollFileOf, POLL_KEY_RE, POLL_LIMITS } from "../public/polls.js";
import { cleanCollectEntry, newCollect, collectAdd, collectEnd, collectReopen, collectLock, collectHide, collectMessage, collectOpen, collectEnded, collectResultOf, collectResultsPut,
  collectResultsDrop, collectResultsData, collectFileOf, sortTexts, COLLECT_KEY_RE, COLLECT_LIMITS, COLLECT_IDLE_MS } from "../public/collects.js";
import { cleanVideoReport } from "../public/videoslides.js";
import { REVEAL_SEEN_SQL, REVEAL_LIMITS, revealKeyOf } from "../public/reveal.js";
import { requireTeacher } from "./auth.js";
import { getLesson, updateCollectResults, updateWippeUnlocks } from "./lessons.js";
import { slideUrl, tafelPhotoUrl } from "./files.js";
import { cleanTafelLive, tafelAt } from "../public/tafellib.js";
import { raumSeite } from "./umzug.js";
import { eingefroren, umgezogenApi, WECKER_SPAETER_MS } from "./umgezogen.js";

const SLIDE_TTL = 3 * 3600e3;
/* Paket 4.H7 C: Die Prüfwerte je Gerät („pv:“ abgestimmt, „cv:“ Zahl der Einträge, „pr:“ Punkte) werden so lange nach der letzten Eingabe gelöscht –
   6 Stunden, damit die Nachtsicherung um 1:30 Uhr nichts mehr enthält, was bis 19:30 Uhr eingegeben wurde. [Vorsatz, Speicher der Einträge] */
export const PRUEFWERT_MS = 6 * 3600e3;
export const PRUEFWERT_ARTEN = [["pv:", "polls"], ["cv:", "collects"], ["pr:", "plenums"]];
// letzte Eingabe; fehlt sie (Räume von vor 4.H7), zählt der späteste vorhandene Zeitpunkt – fehlt auch der, ist der Eintrag fällig
const lastInput = (e) => (e ? e.lastAt || Math.max(e.firstAt || 0, e.openedAt || 0, e.endedAt || 0, e.at || 0) : 0);

export class LiveRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); } catch {}
  }
  async state() { return { ...IDLE, ...((await this.ctx.storage.get("state")) || {}) }; }   // ältere Stände ohne die neuen Felder
  async message(role, st, gone = []) {
    st = st || (await this.state());
    const out = { t: "state", active: !!st.active, slide: st.slide, pages: st.pages, v: st.v, updatedAt: st.updatedAt };
    // Folienbild nur für echte Seiten; Codefolie vor Folie 1, an Platzhalterfolien und bei „Sitzungscode zeigen“ – das nur bei Lehrkraft und Beamer (Nachtrag 73:
    // die Schüler:innen sehen weiter die Folie und schreiben bzw. stimmen weiter ab)
    const view = liveView(st, role);
    // am Beamer steht unter „Sitzungscode zeigen“ nur die Codefolie: keine Umfrage, Sammlung oder Plenum darüber (gezeigte Ergebnisse kommen mit „Zurück zu Folie n“ wieder)
    const over = !(role === "beamer" && view.code && view.code.codeShown);
    if (view.slide) out.url = await slideUrl(requireSecret(this.env), st.fileId, view.slide, SLIDE_TTL);
    if (view.code) Object.assign(out, { view: "code", ...view.code });
    // Foto vom Tafelbild (Nachtrag 64): nur über einem echten Folienbild (keine Codefolie, nicht unter „Sitzungscode zeigen“)
    if (view.slide && !view.code) {
      const tf = await this.tafel(st.fileId), mark = tf ? tafelAt(tf.slides, view.slide) : null, ph = mark ? tafelAt(tf.photos, view.slide) : null;
      if (ph) out.photo = { n: ph.n, url: await tafelPhotoUrl(requireSecret(this.env), st.fileId, ph.n, ph.v, SLIDE_TTL), box: mark.box, w: ph.w, h: ph.h, v: ph.v };
      if (mark && role !== "student") out.tafel = { n: mark.n, box: mark.box };
    }
    // Timer (Nachtrag 16): Restzeit zum Sendezeitpunkt nach der Uhr des Servers – nur, wenn einer läuft (sonst bleibt die Nachricht wie bisher)
    const timer = liveTimer(st, Date.now());
    if (timer) out.timer = timer;
    // Video einer Videofolie (Nachtrag 38): nur Lehrkraft und Beamer – die Schüler:innen sehen live nur die Folie
    const video = role === "student" ? null : liveVideo(st, Date.now());
    if (video) out.video = video;
    // Material freigegeben (Nachtrag 44): nur der Zeitpunkt – für alle Rollen gleich (nie Titel oder Daten des Materials)
    if (st.revealAt > 0) out.revealAt = st.revealAt;
    // Umfrage der aktuellen Folie (Nachtrag 46): je Rolle (pollMessage) – und für alle der Zeitpunkt, zu dem zuletzt eine Umfrage beendet wurde
    const spec = over ? livePoll(st) : null;
    // (Nachtrag 68: pollForAll = vorzeitig für alle sichtbar – dann auch die Schüler:innen mit Zahlen)
    if (spec) out.poll = pollMessage(role, spec, (await this.polls())[spec.k] || null, st.pollShown === spec.n, Date.now(), ((await this.ctx.storage.get("pollr")) || {})[spec.k] || 0,
      st.pollForAll === spec.n);
    if (st.pollAt > 0) out.pollAt = st.pollAt;
    // Wortwolke bzw. Textbündel der aktuellen Folie (Nachtrag 54): je Rolle (collectMessage – Schüler:innen nie Einträge) – und für alle der Zeitpunkt, zu dem
    // zuletzt eine Sammlung beendet, ihr Ergebnis geändert oder gelöscht wurde (die Schüler:innen-Seiten laden dann ihre Daten neu)
    const cs = over ? liveCollect(st) : null;
    if (cs) {
      const r = ((await this.ctx.storage.get("collectr")) || {})[cs.k] || 0, e = (await this.collects())[cs.k] || null, devices = role === "teacher" ? await this.deviceCount(cs.k, e) : 0;
      out.collect = collectMessage(role, cs, e, st.collectShown === cs.n, r, devices, st.collectForAll === cs.n);   // (Nachtrag 68: collectForAll)
    }
    if (st.collectAt > 0) out.collectAt = st.collectAt;
    // Argumentationswippe (Nachtrag 70): die Wippe der aktuellen Folie schaltet bei allen das Fenster frei (nur Folie, Frage, Aufgabe – die Argumente bleiben auf den Geräten)
    const wp = over ? liveWippe(st) : null;
    if (wp) out.wippe = wp;
    // Plenums-Argumente der aktuellen Folie: alle die Tabelle; Summen die Lehrkraft immer, Beamer und Schüler:innen nur bei sichtbarem Gruppenergebnis (plenumMessage)
    const pl = over ? livePlenum(st) : null;
    if (pl) {
      const e = (await this.plenums())[pl.k] || null, shown = st.plenumShown === pl.n;
      out.plenum = plenumMessage(role, pl, e, role === "teacher" || shown ? plenumSums(e, (await this.ctx.storage.get("pr:" + pl.k)) || {}) : null, shown);
    }
    // Folie zum Zeigen (Paket 4.H4 D): Frage; die gewählte Wippe wird hier aus der Datenbank gelesen (der Raum behält keine Kopie), nie mit Kürzel und nie an Schüler:innen
    if (role !== "student" && st.active && st.wzOn && over) {
      const q = showSpots(st.wippeSlides).get(st.slide);
      if (q) out.wz = { q, ...(st.wippeShare ? await this.sharedWippe(st.wippeShare, q) : null) };
    }
    if (role === "teacher" && st.sharesAt) out.sharesAt = st.sharesAt;
    if (role === "student" && st.sharesGone) out.sharesAt = st.sharesGone;
    if (role === "teacher") { out.fileId = st.fileId; out.students = this.ctx.getWebSockets("student").length; out.beamers = this.ctx.getWebSockets("beamer").filter((ws) => !gone.includes(ws)).length; }
    if (role === "beamer") { const k = liveNext(st); if (k) out.next = await slideUrl(requireSecret(this.env), st.fileId, k, SLIDE_TTL); }   // vorladen
    return out;
  }
  // students: false = nur Lehrkraft und Beamer (Befehle zum Video – die Nachricht an die Schüler:innen änderte sich nicht); beamers: false = auch die Beamer nicht
  // (Bewertungen der Plenums-Argumente bei verborgenem Gruppenergebnis, Nachtrag 70 – nur die Summen der Lehrkraft ändern sich); skip = eine gerade geschlossene Verbindung
  async broadcast(st, { students = true, beamers = true, skip = null } = {}) {
    // Beamer mit abgelaufenem Schlüssel: schließen statt weiter Folien schicken (das Gerät zeigt dann einen neuen Beamer-Code)
    const now = Date.now(), expired = this.ctx.getWebSockets("beamer").filter((ws) => beamerExpired(ws, now));
    for (const ws of expired) { try { ws.close(4001, "abgelaufen"); } catch {} }
    const forStudents = JSON.stringify(await this.message("student", st)), forTeachers = JSON.stringify(await this.message("teacher", st, skip ? [...expired, skip] : expired));
    const all = this.ctx.getWebSockets().filter((ws) => !expired.includes(ws) && ws !== skip);
    const role = (ws) => { const t = this.ctx.getTags(ws); return t.includes("teacher") ? "teacher" : t.includes("beamer") ? "beamer" : "student"; };
    const bm = all.some((ws) => role(ws) === "beamer") ? await this.message("beamer", st) : null;
    const forBeamers = bm ? JSON.stringify(bm) : forStudents;
    // mehrere Beamergeräte (Nachtrag 38): nur das erste spielt das Video mit Ton – sonst liefe es doppelt hörbar
    const forMuted = bm && bm.video ? JSON.stringify({ ...bm, video: { ...bm.video, mute: true } }) : forBeamers;
    const acks = (await this.ctx.storage.get("plmacks")) || [];
    let lead = true;
    for (const ws of all) {
      const r = role(ws);
      if ((r === "student" && !students) || (r === "beamer" && !beamers)) continue;
      const ack = r === "teacher" ? ackFor(acks, ws) : null;
      try { ws.send(ack && ack.plmAck ? JSON.stringify({ ...JSON.parse(forTeachers), ...ack }) : r === "teacher" ? forTeachers : r === "beamer" ? (lead ? forBeamers : forMuted) : forStudents); } catch {}
      if (r === "beamer") lead = false;
    }
  }
  // Zahl der Schüler:innen und Beamer an die Lehrkraft; gone = gerade geschlossene Verbindungen (zählen nicht mehr mit)
  countToTeachers(gone = []) {
    const n = (role) => this.ctx.getWebSockets(role).filter((ws) => !gone.includes(ws)).length;
    const msg = JSON.stringify({ t: "count", students: n("student"), beamers: n("beamer") });
    for (const ws of this.ctx.getWebSockets("teacher")) { try { ws.send(msg); } catch {} }
  }
  // Geräte einer Sammlung: die schon gelöschten Prüfwerte (e.devices) und die vorhandenen
  async deviceCount(k, e) { return ((e && e.devices) || 0) + Object.keys((await this.ctx.storage.get("cv:" + k)) || {}).length; }
  /* ---------- Anonyme Umfrage (Nachtrag 46) ---------- */
  async polls() {
    const raw = (await this.ctx.storage.get("polls")) || {}, out = {};
    for (const k of Object.keys(raw)) { const e = cleanPollEntry(raw[k]); if (e) out[e.k] = e; }
    return out;
  }
  // Wecker auf das früheste Ende einer laufenden Umfrage (bzw. auf einen neuen Versuch, das Ergebnis zu speichern). Ein Wecker für Umfragen und Sammlungen
  // (Nachtrag 54 – setAlarm ersetzt den vorigen): dazu Sammlungen, deren Ergebnis noch nach D1 muss, und – ohne verbundene Lehrkraft (gone = gerade geschlossene
  // Verbindungen) – das Ende noch offener Sammlungen COLLECT_IDLE_MS nach dem Ende der letzten Verbindung der Lehrkraft
  async armAlarm(polls, now, retryAt = null, gone = []) {
    // überfällige (beendet, Ergebnis noch nicht gespeichert): gleich bzw. zum neuen Versuch (retryAt) – laufende: zu ihrem Ende
    let at = null;
    for (const p of Object.values(polls)) {
      if (p.saved) continue;
      const c = pollClosesAt(p);
      if (c === null) continue;
      const cand = c > now ? c : retryAt !== null ? retryAt : now + 50;
      if (at === null || cand < at) at = cand;
    }
    const cand = await this.collectAlarmAt(now, gone);
    if (cand !== null && (at === null || cand < at)) at = cand;
    for (const p of await this.proofs()) if (at === null || p.at < at) at = p.at;
    if (at === null) return;
    try { await this.ctx.storage.setAlarm(Math.max(at, now + 50)); } catch {}
  }
  /* Beendete Umfragen abschließen: Ergebnis nach D1 (lessons.polls) – danach bekommen alle den Stand mit pollAt (die Schüler:innen-Seiten laden ihr Ergebnis).
     Während der D1-Anfragen können weitere Stimmen (anderer Umfragen) ankommen: der Speicher wird deshalb danach frisch gelesen und nur der Vermerk gesetzt.
     Scheitert D1, bleibt die Umfrage beendet (der Stand geht trotzdem an alle) und der Wecker versucht es erneut. → true = alles gespeichert */
  async settlePolls() {
    const now = Date.now(), all0 = await this.polls(), due = Object.values(all0).filter((p) => !p.saved && pollClosed(p, now));
    // nichts fällig (der Wecker kam zu früh, oder seine Umfrage wurde inzwischen gelöscht): für eine noch laufende Umfrage neu stellen – sonst bliebe ihr Ergebnis aus
    if (!due.length) { await this.armAlarm(all0, now); return true; }
    const saved = [];
    for (const p of due) {
      let ok = !this.env || !this.env.DB || !isId(p.lid);   // ohne Datenbank bzw. Sitzung: nichts zu speichern
      if (!ok) try {
        const row = await this.env.DB.prepare("SELECT polls FROM lessons WHERE id=?1").bind(p.lid).first();
        if (row) await this.env.DB.prepare("UPDATE lessons SET polls=?2 WHERE id=?1").bind(p.lid, pollResultsPut(row.polls, pollResultOf(p, now))).run();
        ok = true;
      } catch {}
      if (ok) saved.push(p.k);
    }
    const fresh = await this.polls();
    for (const k of saved) if (fresh[k]) fresh[k].saved = true;
    const st = await this.state();
    if (saved.length) st.pollAt = Math.max(now, (st.pollAt || 0) + 1);
    await this.ctx.storage.put({ polls: fresh, state: st });
    await this.broadcast(st);
    const all = saved.length === due.length;
    this.pollRetryAt = all ? 0 : now + 20000;   // (für den gemeinsamen Wecker, Nachtrag 54: die Sammlungen stellen ihn sonst gleich wieder auf „sofort“)
    await this.armAlarm(fresh, now, all ? null : now + 20000);
    return all;
  }
  async alarm() {
    // Eingefroren (2.H1): nichts abschließen und nichts speichern. Nur den Wecker weiterstellen – er ist mit dem Klingeln verbraucht, und ohne ihn schlösse
    // weder der neue Server (er übernimmt den Zeitpunkt) noch dieses System nach einem Rückweg eine offene Umfrage je ab.
    if (eingefroren(this.env)) { await this.ctx.storage.setAlarm(Date.now() + WECKER_SPAETER_MS); return; }
    await this.expire(Date.now()); await this.settlePolls(); await this.settleCollects();
  }
  async rearm() { const now = Date.now(); await this.armAlarm(await this.polls(), now, this.pollRetry(now)); }
  // alle Prüfwerte im Raum: [{pre, k, at = wann sie gelöscht werden}]
  async proofs() {
    const out = [], s = this.ctx.storage;
    for (const [pre, name] of PRUEFWERT_ARTEN) {
      const raw = (await s.get(name)) || {};
      const keys = typeof s.list === "function" ? [...(await s.list({ prefix: pre })).keys()].map((x) => x.slice(pre.length)) : Object.keys(raw);
      for (const k of keys) if ((await s.get(pre + k)) !== undefined) out.push({ pre, k, at: lastInput(raw[k]) + PRUEFWERT_MS });
    }
    return out;
  }
  /* Fällige Prüfwerte löschen. Übrig bleiben die Zahlen im Eintrag: Geräte je Sammlung (devices), Summen und Bewertende je Plenum (kept – damit ist das Bewerten
     abgeschlossen). Eine noch offene Sammlung endet vorher; ihr Ergebnis geht wie sonst nach D1. */
  async expire(now) {
    const due = (await this.proofs()).filter((p) => p.at <= now);
    if (!due.length) return;
    const of = (pre) => due.filter((p) => p.pre === pre).map((p) => p.k);
    let ended = false;
    if (of("cv:").length) {
      const all = await this.collects();
      for (const k of of("cv:")) {
        const e = all[k];
        if (!e) continue;
        if (collectEnd(e, now)) ended = true;
        e.devices = (e.devices || 0) + Object.keys((await this.ctx.storage.get("cv:" + k)) || {}).length;
        e.items = sortTexts(e);
      }
      await this.ctx.storage.put("collects", all);
    }
    if (of("pr:").length) {
      const all = await this.plenums();
      for (const k of of("pr:")) {
        const votes = (await this.ctx.storage.get("pr:" + k)) || {};   // ohne eine Bewertung (nur Argumente eingetragen) wird nichts abgeschlossen
        if (all[k] && Object.keys(votes).length) all[k].kept = plenumSums(all[k], votes);
      }
      await this.ctx.storage.put("plenums", all);
    }
    await this.ctx.storage.delete(due.map((p) => p.pre + p.k));
    if (this.ctx.getWebSockets().length) await this.broadcast(await this.state());
    if (ended) await this.settleCollects();
  }
  // Einträge entfernen: eine Umfrage (k), alle einer Präsentation (fileId) bzw. alle (all) – samt den Prüfwerten der Geräte
  async dropPolls({ k = null, fileId = null, all = false }) {
    const raw = (await this.ctx.storage.get("polls")) || {}, gone = Object.keys(raw).filter((x) => all || x === k || (fileId !== null && pollFileOf(x) === fileId));
    if (!gone.length) return false;
    for (const x of gone) delete raw[x];
    await this.ctx.storage.put("polls", raw);
    await this.ctx.storage.delete(gone.map((x) => "pv:" + x));
    return true;
  }
  /* ---------- Wortwolke und Textbündel (Nachtrag 54) ---------- */
  async collects() {
    const raw = (await this.ctx.storage.get("collects")) || {}, out = {};
    for (const k of Object.keys(raw)) { const e = cleanCollectEntry(raw[k]); if (e) out[e.k] = e; }
    return out;
  }
  // wann der Wecker für die Sammlungen klingeln muss (null = nie): ein noch nicht gespeichertes Ergebnis gleich bzw. zum neuen Versuch nach einem Fehler von D1;
  // eine offene Sammlung ohne verbundene Lehrkraft COLLECT_IDLE_MS nach dem Ende ihrer letzten Verbindung (tgone)
  async collectAlarmAt(now, gone = []) {
    const list = Object.values(await this.collects());
    if (!list.length) return null;
    let at = null;
    const take = (t) => { if (at === null || t < at) at = t; };
    if (list.some((e) => collectEnded(e) && !e.saved)) take(this.collectRetryAt > now ? this.collectRetryAt : now + 50);
    if (list.some((e) => !collectEnded(e)) && !this.ctx.getWebSockets("teacher").filter((t) => !gone.includes(t)).length)
      take(Math.max(now + 50, ((await this.ctx.storage.get("tgone")) || 0) + COLLECT_IDLE_MS));
    return at;
  }
  // ein noch ausstehender neuer Versuch, ein Umfrage-Ergebnis zu speichern (settlePolls) – sonst null
  pollRetry(now) { return this.pollRetryAt > now ? this.pollRetryAt : null; }
  // Was D1 für die Sammlungen schreibt (Abschließen, Löschen), läuft nacheinander – während einer D1-Anfrage können weitere Nachrichten ankommen
  collectQueue(fn) { const run = (this.cq || Promise.resolve()).then(fn, fn); this.cq = run.catch(() => {}); return run; }
  // sehr viele Einträge (alte Präsentationen): die ältesten gespeicherten fallen weg (nie die Sammlung keep) – verändert all, → die entfernten Kennungen
  trimCollects(all, keep = null) {
    const old = Object.values(all).filter((x) => x.saved && collectEnded(x) && x.k !== keep).sort((a, b) => a.openedAt - b.openedAt || a.endedAt - b.endedAt);
    const drop = old.slice(0, Math.max(0, Object.keys(all).length - COLLECT_LIMITS.results)).map((x) => x.k);
    for (const x of drop) delete all[x];
    return drop;
  }
  async putCollects(all, drop = []) {
    await this.ctx.storage.put("collects", all);
    if (drop.length) await this.ctx.storage.delete(drop.map((x) => "cv:" + x));
  }
  /* Noch offene Sammlungen beenden (außer keep) – verändert all. Eine Sammlung ohne einen einzigen Eintrag hinterlässt dabei nichts: Sie beginnt beim nächsten
     Zeigen der Folie neu (sonst stünde sie nach einem Probelauf zu Hause oder nach einem versehentlichen Weiterblättern im Unterricht als „beendet“ da – ohne
     Ergebnis, das sich zeigen ließe). → {changed, ended (eine mit Einträgen endete: ihr Ergebnis muss nach D1), gone (entfernte Kennungen)} */
  endCollects(all, now, keep = null) {
    let changed = false, ended = false;
    const gone = [];
    for (const e of Object.values(all)) {
      if (e.k === keep || collectEnded(e)) continue;
      if (!e.total) { delete all[e.k]; gone.push(e.k); changed = true; }
      else if (collectEnd(e, now)) changed = ended = true;
    }
    return { changed, ended, gone };
  }
  /* Beginn und Ende beim Folienwechsel (start, goto): before/after = collectSlideOf vor bzw. nach der Nachricht der Lehrkraft. Dieselbe Sammlung (resume, dieselbe
     Folie, „Sitzungscode zeigen“) bleibt, wie sie ist. Die bisherige endet – ebenso jede andere noch offene (z. B. aus einer früheren Verbindung der Lehrkraft); die
     neue beginnt, wenn es sie noch nicht gibt – eine schon beendete bleibt beendet (Rückfrage 2: erst „Wieder öffnen“ sammelt weiter).
     → true = eine Sammlung wurde beendet (ihr Ergebnis muss nach D1) */
  async collectStep(before, after, lid, now) {
    const kb = before ? before.k : null, ka = after ? after.k : null;
    if (kb === ka) return false;
    const all = await this.collects(), r = this.endCollects(all, now, ka);
    let changed = r.changed;
    if (after && !all[ka]) { all[ka] = newCollect(ka, after, lid, now); changed = true; }
    if (!changed) return false;
    await this.putCollects(all, [...r.gone, ...this.trimCollects(all, ka)]);
    return r.ended;
  }
  // alle noch offenen Sammlungen beenden („Präsentation für alle beenden“) → true = eine mit Einträgen wurde beendet
  async endOpenCollects(now) {
    const all = await this.collects(), r = this.endCollects(all, now);
    if (r.changed) await this.putCollects(all, r.gone);
    return r.ended;
  }
  // Ergebnis einer Sammlung in D1 eintragen (lessons.collects): nur, wenn sich die Spalte seit dem Lesen nicht geändert hat (die Lehrkraft kann gleichzeitig ein
  // Ergebnis löschen) – sonst noch einmal mit dem frischen Stand (updateCollectResults). → true = eingetragen bzw. nichts einzutragen (Sitzung gelöscht)
  async writeCollectResult(e, now) {
    return !!(await updateCollectResults(this.env.DB, e.lid, (raw) => collectResultsPut(raw, collectResultOf(e, now))));
  }
  /* Beendete Sammlungen abschließen: Ergebnis nach D1 – danach bekommen alle den Stand mit collectAt (die Schüler:innen-Seiten laden ihre Daten neu). Ohne
     verbundene Lehrkraft enden noch offene Sammlungen COLLECT_IDLE_MS nach dem Ende ihrer letzten Verbindung. Während der D1-Anfragen können weitere Nachrichten
     ankommen (Einträge, Ausblenden, Wieder öffnen): der Speicher wird deshalb danach frisch gelesen, und gespeichert gilt nur, was sich seitdem nicht geändert hat
     (seq). Scheitert D1, bleibt die Sammlung beendet (der Stand geht trotzdem an alle) und der Wecker versucht es in 20 s erneut. → true = alles gespeichert */
  settleCollects() { return this.collectQueue(() => this.settleCollectsNow()); }
  async settleCollectsNow() {
    const now = Date.now(), all0 = await this.collects();
    let ended = false;
    if (!this.ctx.getWebSockets("teacher").length && now - ((await this.ctx.storage.get("tgone")) || 0) >= COLLECT_IDLE_MS) {
      const r = this.endCollects(all0, now);
      if (r.changed) await this.putCollects(all0, r.gone);
      ended = r.ended;
    }
    const due = Object.values(all0).filter((e) => collectEnded(e) && !e.saved);
    if (!due.length && !ended) return true;
    const saved = [];
    for (const e of due) {
      let ok = !this.env || !this.env.DB || !isId(e.lid);   // ohne Datenbank bzw. Sitzung: nichts zu speichern
      if (!ok) try { ok = await this.writeCollectResult(e, now); } catch {}
      if (ok) saved.push(e);
    }
    const fresh = await this.collects();
    let n = 0;
    for (const e of saved) if (fresh[e.k] && fresh[e.k].seq === e.seq && collectEnded(fresh[e.k])) { fresh[e.k].saved = true; n++; }
    const st = await this.state();
    if (n) st.collectAt = Math.max(now, (st.collectAt || 0) + 1);
    this.collectRetryAt = saved.length === due.length ? 0 : now + 20000;
    await this.ctx.storage.put("collects", fresh);
    if (n) await this.ctx.storage.put("state", st);
    await this.broadcast(st);
    await this.armAlarm(await this.polls(), now, this.pollRetry(now));
    return saved.length === due.length;
  }
  // Einträge entfernen: eine Sammlung (k), alle einer Präsentation (fileId) bzw. alle (all) – samt den Zahlen der Geräte. → die entfernten Einträge
  async dropCollects({ k = null, fileId = null, all = false }) {
    const raw = (await this.ctx.storage.get("collects")) || {}, gone = Object.keys(raw).filter((x) => all || x === k || (fileId !== null && collectFileOf(x) === fileId));
    if (!gone.length) return [];
    const out = gone.map((x) => cleanCollectEntry(raw[x])).filter(Boolean);
    for (const x of gone) delete raw[x];
    await this.ctx.storage.put("collects", raw);
    await this.ctx.storage.delete(gone.map((x) => "cv:" + x));
    return out;
  }
  // gelöschte Sammlungen auch aus D1 (falls ein Abschließen dazwischenkam, das sie gerade noch eingetragen hatte) – je Sitzung bedingt geschrieben
  // (updateCollectResults: sonst überschriebe das Löschen ein Ergebnis, das gleichzeitig eingetragen wird), Fehler still
  async dropCollectResults(entries, { k = null, fileId = null }) {
    if (!this.env || !this.env.DB) return;
    for (const lid of [...new Set(entries.map((e) => e.lid).filter(isId))]) {
      try { await updateCollectResults(this.env.DB, lid, (raw) => collectResultsDrop(raw, { k, fileId })); } catch {}
    }
  }
  /* Aus- bzw. Einblenden in einer wieder geöffneten Sammlung (Prüfbefund): Ihr früheres Ergebnis steht noch in D1 und damit ganz unten bei den Schüler:innen – dort
     das Merkmal des einen Eintrags nachziehen (neue, noch nicht veröffentlichte Einträge kommen erst mit dem nächsten Ende dazu). Geändert → collectAt rückt vor und
     alle bekommen den Stand (die Schüler:innen-Seiten laden neu); sonst nur Lehrkraft und Beamer. Scheitert D1, gilt das Merkmal dort spätestens mit dem nächsten Ende. */
  async hideInResult(e, item, on) {
    let w = false;
    if (this.env && this.env.DB && isId(e.lid)) { try { w = (await updateCollectResults(this.env.DB, e.lid, (raw) => resultHide(raw, e.k, e.kind, item, on))) === "written"; } catch {} }
    const st = await this.state();
    if (w) { st.collectAt = Math.max(Date.now(), (st.collectAt || 0) + 1); await this.ctx.storage.put("state", st); }
    await this.broadcast(st, { students: w || collectForAllOf(st, e.k) });
  }
  // „Eingabe sperren“, „Wieder öffnen“ (nur die Sammlung der aktuellen Folie) und „Ausblenden“ (auch beendete) der Lehrkraft. → {ok, changed}
  async collectCommand(m, lid, now) {
    if (m.op === "hide") {
      if (typeof m.k !== "string" || !COLLECT_KEY_RE.test(m.k) || typeof m.item !== "string" || m.item.length > 200 || typeof m.on !== "boolean") return { ok: false, changed: false };
      const all = await this.collects(), e = all[m.k];
      if (!e || !collectHide(e, m.item, m.on)) return { ok: !!e, changed: false };
      await this.ctx.storage.put("collects", all);
      // beendet: das Ergebnis in D1 neu schreiben (dann bekommen alle den Stand mit collectAt); wieder geöffnet (saved: ihr früheres Ergebnis steht noch in D1): dort
      // nur dieses Merkmal nachziehen; sonst nur Lehrkraft und Beamer (Schüler:innen sehen live keine Einträge)
      if (collectEnded(e)) await this.settleCollects();
      else if (e.saved) await this.collectQueue(() => this.hideInResult(e, m.item, m.on));
      else { const st = await this.state(); await this.broadcast(st, { students: collectForAllOf(st, e.k) }); }   // für alle sichtbar (Nachtrag 68): auch die Schüler:innen
      return { ok: true, changed: true };
    }
    if (m.op !== "lock" && m.op !== "reopen") return { ok: false, changed: false };
    const st = await this.state(), spec = liveCollect(st);
    if (!spec) return { ok: false, changed: false };
    const all = await this.collects(), e = all[spec.k] || newCollect(spec.k, spec, lid, now);
    if (!(m.op === "lock" ? collectLock(e, m.on) : collectReopen(e))) return { ok: true, changed: false };
    if (m.op === "reopen") e.lastAt = now;   // sonst beendete der Wecker die gerade wieder geöffnete Sammlung (Paket 4.H7)
    if (isId(lid) && !e.lid) e.lid = lid;
    all[spec.k] = e;
    await this.putCollects(all, this.trimCollects(all, spec.k));
    await this.broadcast(st);
    return { ok: true, changed: true };
  }
  /* ---------- Plenums-Argumente (Nachtrag 70) ---------- */
  async plenums() {
    const raw = (await this.ctx.storage.get("plenums")) || {}, out = {};
    for (const k of Object.keys(raw)) { const e = cleanPlenumEntry(raw[k]); if (e) out[e.k] = e; }
    return out;
  }
  // höchstens PLENUM_KEEP Plenen bleiben (die ältesten fallen samt ihren Bewertungen weg, nie keep) – verändert all, → die entfernten Kennungen
  trimPlenums(all, keep) {
    const old = Object.values(all).filter((x) => x.k !== keep).sort((a, b) => a.at - b.at);
    const drop = old.slice(0, Math.max(0, Object.keys(all).length - PLENUM_KEEP)).map((x) => x.k);
    for (const x of drop) delete all[x];
    return drop;
  }
  /* Befehl der Lehrkraft zu den Plenums-Argumenten der aktuellen Folie (hinzufügen, ändern, entfernen, Phase, leeren) – danach bekommen alle den Stand (die Schüler:innen
     lesen die Tabelle mit). Ein Fehler (zu lang, zu viele …) geht nur an die Verbindung der Lehrkraft zurück. Endet das Bewerten bzw. wird geleert, endet auch das
     sichtbare Gruppenergebnis. */
  async plenumCommand(ws, m, lid, now) {
    const st = await this.state();
    /* Quittung (Paket 4.H4 A): je Seite der Lehrkraft die höchste angewendete Nummer – ein Befehl läuft nie zweimal, und jeder Stand an diese Seite nennt sie
       (auch nach „nichts geändert“ und „abgelehnt“). Gemerkt werden die letzten PLENUM_PAGES Seiten. Ohne Nummer (ältere Seite) wie bisher. */
    const page = pageOf(ws), no = page && Number.isSafeInteger(m.no) && m.no > 0 ? m.no : 0;
    const acks = no ? (await this.ctx.storage.get("plmacks")) || [] : [], old = acks.find((a) => a[0] === page);
    if (old && no <= old[1]) return this.answer(ws, st);
    const ack = no ? { plmacks: [...acks.filter((a) => a[0] !== page), [page, no]].slice(-PLENUM_PAGES) } : null;
    const done = async () => { if (!ack) return; await this.ctx.storage.put(ack); await this.answer(ws, st); };
    // mit k gilt der Befehl der Folie k, auch wenn inzwischen eine andere läuft – solange k eine Plenums-Folie der laufenden Präsentation ist
    const spec = m.k === undefined ? livePlenum(st) : livePlenum({ ...st, slide: Number(String(m.k).split(":")[1]), codeShown: false });
    if (!spec || (m.k !== undefined && m.k !== spec.k)) return done();
    if (m.op === "show") {   // „Gruppenergebnis sichtbar machen“: nur für die laufende Folie und erst, wenn bewertet wird
      const cur = livePlenum(st), e = cur && cur.k === spec.k && m.on === true ? (await this.plenums())[spec.k] : null;
      if (!cur || cur.k !== spec.k || (m.on === true && (!e || (e.phase !== "rate" && !e.kept))) || !liveReduce(st, m, now)) return done();
      await this.ctx.storage.put({ state: st, ...ack });
      return this.broadcast(st);
    }
    const all = await this.plenums(), e = all[spec.k] || newPlenum(spec.k, spec, lid, now), votes = (await this.ctx.storage.get("pr:" + spec.k)) || {};
    const own = typeof m.id === "string" && ARG_ID_RE.test(m.id);
    const id = m.op !== "add" ? m.id : own && !e.args.some((x) => x.id === m.id) ? m.id : [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (m.op !== "add" && m.id !== undefined && !own) return done();
    const r = plenumCommand(e, votes, { ...m, id });
    if (r.error) { try { ws.send(JSON.stringify({ t: "plenumerr", code: r.error, op: m.op })); } catch {} return done(); }
    if (!r.changed) return done();
    if (isId(lid) && !e.lid) e.lid = lid;
    all[spec.k] = e;
    const drop = this.trimPlenums(all, spec.k);
    await this.ctx.storage.put({ plenums: all, ["pr:" + spec.k]: byVoter(votes), ...ack });
    if (drop.length) await this.ctx.storage.delete(drop.map((x) => "pr:" + x));
    if ((m.fresh === true || (e.phase !== "rate" && !e.kept)) && st.plenumShown === spec.n) { st.plenumShown = null; st.v = (st.v || 0) + 1; st.updatedAt = now; await this.ctx.storage.put("state", st); }
    await this.broadcast(st);
  }
  // die gewählte freigegebene Wippe {id, num, items} – nur, solange es sie gibt und sie zur Frage passt (sonst leer)
  async sharedWippe(pick, q) {
    if (!this.env || !this.env.DB) return null;
    try {
      const r = await this.env.DB.prepare("SELECT id, num, items FROM wippe_shares WHERE id=?1 AND lesson_id=?2 AND qk=?3 AND " + SHARE_VALID + "4")
        .bind(pick.id, pick.lid, questionKey(q), shareSince(Date.now())).first();
      return r ? { id: r.id, num: r.num, items: JSON.parse(r.items) } : null;
    } catch { return null; }
  }
  // Stand an eine Seite der Lehrkraft, mit ihrer Quittung (plmAck)
  async answer(ws, st) {
    try { ws.send(JSON.stringify({ ...(await this.message("teacher", st)), ...ackFor((await this.ctx.storage.get("plmacks")) || [], ws) })); } catch {}
  }
  // Plenen entfernen: alle einer Präsentation (fileId) bzw. alle (all) – samt den Bewertungen
  async dropPlenums({ fileId = null, all = false }) {
    const raw = (await this.ctx.storage.get("plenums")) || {}, gone = Object.keys(raw).filter((x) => all || (fileId !== null && wippeFileOf(x) === fileId));
    if (!gone.length) return false;
    for (const x of gone) delete raw[x];
    await this.ctx.storage.put("plenums", raw);
    await this.ctx.storage.delete(gone.map((x) => "pr:" + x));
    return true;
  }
  /* Zeigt die aktuelle Folie eine Argumentationswippe, sie in D1 vermerken (lessons.wippes) – so bekommen auch Geräte, die später dazukommen, das Fenster. Nur mit der
     Kennung aus dem Anhang der Verbindung der Lehrkraft; ohne Datenbank oder bei einem Fehler still (wie markReveal). */
  async markWippe(ws, st) {
    const w = liveWippe(st), lid = teacherLid(ws);
    if (!w || !this.env || !this.env.DB || !isId(lid)) return;
    const key = lid + "|" + w.k + "|" + w.q + "|" + w.task;
    if (this.wippeMarked === key) return;   // dieselbe Folie noch einmal (Wiederverbindung, „Sitzungscode zeigen“ aus): schon vermerkt
    try { if (await updateWippeUnlocks(this.env.DB, lid, (raw) => unlockedPut(raw, w, Date.now()))) this.wippeMarked = key; } catch {}
  }
  /* ---------- Foto vom Tafelbild (Nachtrag 64) ---------- */
  async tafel(fileId) {
    if (!isId(fileId)) return null;
    const t = await this.ctx.storage.get("tafel:" + fileId);
    return t && typeof t === "object" ? cleanTafelLive(t) : null;
  }
  async beamerGen() { return (await this.ctx.storage.get("bgen")) || 0; }
  // „Beamer trennen“ (und beim Löschen der Sitzung): neue Generation – alle Beamer-Schlüssel dieser Sitzung gelten nicht mehr
  async resetBeamers() {
    await this.ctx.storage.put("bgen", (await this.beamerGen()) + 1);
    const gone = this.ctx.getWebSockets("beamer");
    for (const ws of gone) { try { ws.close(4001, "getrennt"); } catch {} }
    this.countToTeachers(gone);
  }
  async fetch(request) {
    const url = new URL(request.url);
    // Eingefroren (2.H1): nur der Export liest noch – auch wenn während des Deploys noch eine Anfrage des vorigen Stands ankommt
    if (eingefroren(this.env) && url.pathname !== "/umzug-speicher") return umgezogenApi();
    const r = url.searchParams.get("role"), role = r === "teacher" || r === "beamer" ? r : "student";
    // Beamer: nur mit der aktuellen Generation (ein Schlüssel von vor „Beamer trennen“ gilt nicht mehr)
    if (role === "beamer" && (url.pathname === "/ws" || url.pathname === "/state") && url.searchParams.get("gen") !== String(await this.beamerGen()))
      return new Response("getrennt", { status: 403 });
    if (url.pathname === "/ws") {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") return new Response("WebSocket erwartet", { status: 426 });
      const exp = Number(url.searchParams.get("exp"));   // Beamer: Ablauf des Schlüssels (aus dem signierten Ticket)
      if (role === "beamer" && !(Number.isFinite(exp) && exp > Date.now())) return new Response("abgelaufen", { status: 403 });
      const pair = new WebSocketPair(), [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server, [role]);
      if (role === "beamer") server.serializeAttachment({ exp });
      // Lehrkraft (Nachtrag 44): die Sitzung, zu der dieses Objekt gehört – damit es gezeigte Materialfolien in D1 vermerken kann (markReveal)
      if (role === "teacher" && isId(url.searchParams.get("lid"))) server.serializeAttachment({ lid: url.searchParams.get("lid") });
      const first = await this.message(role);
      // ein weiteres Beamergerät (es gibt schon eins): das Video stumm (Nachtrag 38)
      if (role === "beamer" && first.video && this.ctx.getWebSockets("beamer").length > 1) first.video = { ...first.video, mute: true };
      server.send(JSON.stringify(first));
      if (role !== "teacher") this.countToTeachers();
      return new Response(null, { status: 101, webSocket: client });
    }
    if (url.pathname === "/state") return Response.json(await this.message(role));
    // der stündliche Auftrag der Laufzeit (Paket 4.H7): Netz unter dem Wecker
    if (url.pathname === "/pruefwerte" && request.method === "POST") { await this.expire(Date.now()); await this.rearm(); return Response.json({ ok: true }); }
    if (url.pathname === "/beamer-gen") return Response.json({ gen: await this.beamerGen() });
    if (url.pathname === "/beamer-reset" && request.method === "POST") { await this.resetBeamers(); return Response.json({ ok: true }); }
    // Freigabe von Hand (Nachtrag 44, worker/lessons.js routeLessonReveal): revealAt vorrücken und allen den Stand schicken – die Schüler:innen-Seiten laden ihr Material neu
    if (url.pathname === "/reveal" && request.method === "POST") {
      const at = Number(url.searchParams.get("at")), st = await this.state();
      if (Number.isFinite(at) && at > (st.revealAt || 0)) { st.revealAt = at; await this.ctx.storage.put("state", st); await this.broadcast(st); }
      return Response.json({ ok: true });
    }
    /* Anonyme Umfrage (Nachtrag 46): eine Stimme (worker/student.js routeStudentPollVote) – nur für die Umfrage der gerade gezeigten Folie, je Gerät einmal
       (voter = Prüfwert aus Gerät und Umfrage), nicht mehr nach dem Ende. Zwischen Lesen und Schreiben stehen nur Speicherzugriffe – zwei gleichzeitige
       Stimmen überschreiben einander nicht. Danach bekommen Lehrkraft und Beamer die neue Zahl – die Schüler:innen nur, wenn die Lehrkraft das Ergebnis schon für alle
       sichtbar geschaltet hat (Nachtrag 68: die Balken wachsen dann auch bei ihnen live). */
    if (url.pathname === "/poll-vote" && request.method === "POST") {
      let b = null; try { b = await request.json(); } catch {}
      const now = Date.now(), st = await this.state(), spec = livePoll(st), lid = url.searchParams.get("lid");
      const k = b && typeof b.k === "string" ? b.k : "", voter = b && typeof b.voter === "string" && b.voter.length >= 20 && b.voter.length <= 100 ? b.voter : "";
      if (!spec || spec.k !== k || !voter) return Response.json({ ok: false, code: "not_open" });
      // nur während der Live-Präsentation: eine Lehrkraft ist verbunden (bzw. ihre Verbindung ist erst seit höchstens 90 s weg, z. B. WLAN) – eine Präsentation, die
      // nur „geschlossen“ wurde und auf der Umfragefolie stehen blieb, nimmt später (z. B. zu Hause) keine Stimmen mehr an
      if (!this.ctx.getWebSockets("teacher").length && !(now - ((await this.ctx.storage.get("tgone")) || 0) < TEACHER_GRACE_MS)) return Response.json({ ok: false, code: "not_open" });
      const polls = await this.polls(), p = polls[k] || newPoll(k, spec, isId(lid) ? lid : null);
      const voters = (await this.ctx.storage.get("pv:" + k)) || [];
      const r = pollVote(p, voters, voter, b.choice, now);
      if (r.error) return Response.json({ ok: false, code: r.error });
      if (isId(lid)) p.lid = lid;
      p.lastAt = now;
      voters.sort();   // nie in der Reihenfolge der Stimmen (Paket 4.H7)
      polls[k] = p;
      // sehr viele Einträge (alte Präsentationen): die ältesten gespeicherten fallen weg
      const old = Object.values(polls).filter((x) => x.saved && x.k !== k).sort((a, b2) => a.firstAt - b2.firstAt);
      const drop = old.slice(0, Math.max(0, Object.keys(polls).length - POLL_LIMITS.results)).map((x) => x.k);
      for (const x of drop) delete polls[x];
      await this.ctx.storage.put({ polls, ["pv:" + k]: voters });
      if (drop.length) await this.ctx.storage.delete(drop.map((x) => "pv:" + x));
      await this.armAlarm(polls, now);
      await this.broadcast(st, { students: st.pollForAll === spec.n });
      return Response.json({ ok: true });
    }
    // Stand aller Umfragen dieser Sitzung für die Lehrkraft (Sitzungsseite): Zahlen je Antwort, läuft bzw. beendet; überfällige werden dabei abgeschlossen
    if (url.pathname === "/polls") {
      await this.settlePolls();
      const now = Date.now(), st = await this.state(), cur = livePoll(st);
      const list = Object.values(await this.polls()).sort((a, b) => a.n - b.n || a.firstAt - b.firstAt)
        .map((p) => ({ k: p.k, n: p.n, q: p.q, options: p.options, counts: p.counts, total: p.total, firstAt: p.firstAt || null, open: !pollClosed(p, now), left: pollClosesAt(p) === null ? null : Math.max(0, pollClosesAt(p) - now) }));
      return Response.json({ polls: list, current: cur ? cur.k : null, fileId: st.active ? st.fileId : null });
    }
    // „Ergebnis löschen und Umfrage neu öffnen“ (Lehrkraft): Eintrag und Prüfwerte weg; alle bekommen den Stand (die Schüler:innen-Seiten laden ihr Ergebnis neu)
    if (url.pathname === "/poll-reset" && request.method === "POST") {
      const k = url.searchParams.get("k") || "";
      if (!POLL_KEY_RE.test(k)) return Response.json({ ok: false }, { status: 400 });
      await this.dropPolls({ k });
      const st = await this.state(), now = Date.now();
      // gemerkt, wann diese Umfrage neu geöffnet wurde: die Seiten der Schüler:innen vergessen damit ihr „schon abgestimmt“ (höchstens 50 Einträge)
      const pr = (await this.ctx.storage.get("pollr")) || {};
      pr[k] = now;
      const keys = Object.keys(pr).sort((a, b) => pr[a] - pr[b]);
      for (const x of keys.slice(0, Math.max(0, keys.length - 50))) delete pr[x];
      await this.ctx.storage.put("pollr", pr);
      st.pollAt = Math.max(now, (st.pollAt || 0) + 1);
      if (livePoll(st) && livePoll(st).k === k) { st.pollShown = null; st.pollForAll = null; }
      await this.ctx.storage.put("state", st);
      await this.broadcast(st);
      return Response.json({ ok: true });
    }
    /* Wortwolke bzw. Textbündel (Nachtrag 54): ein Eintrag (worker/student.js routeStudentCollect) – nur für die Sammlung der gerade gezeigten Folie, je Gerät
       höchstens so viele, wie die Lehrkraft festgelegt hat (voter = Prüfwert aus Gerät und Sammlung; gespeichert wird je Prüfwert nur die Zahl seiner Einträge,
       getrennt von den Einträgen – welcher Eintrag von welchem Gerät kam, nie). Zwischen Lesen und Schreiben stehen nur Speicherzugriffe. Danach bekommen Lehrkraft
       und Beamer den neuen Stand – die Schüler:innen nur, wenn die Lehrkraft die Einträge für alle sichtbar geschaltet hat (Nachtrag 68: dann wächst die Wolke bzw. das
       Bündel auch bei ihnen live; sonst bekommen sie Einträge und Zahlen nie). */
    if (url.pathname === "/collect-add" && request.method === "POST") {
      let b = null; try { b = await request.json(); } catch {}
      const now = Date.now(), st = await this.state(), spec = liveCollect(st), lid = url.searchParams.get("lid");
      const k = b && typeof b.k === "string" ? b.k : "", voter = b && typeof b.voter === "string" && b.voter.length >= 20 && b.voter.length <= 100 ? b.voter : "";
      if (!spec || spec.k !== k || !voter) return Response.json({ ok: false, code: "not_open", kind: spec && spec.k === k ? spec.kind : null });
      // nur während der Live-Präsentation: eine Lehrkraft ist verbunden (bzw. erst seit höchstens 90 s weg) – wie bei der Umfrage
      if (!this.ctx.getWebSockets("teacher").length && !(now - ((await this.ctx.storage.get("tgone")) || 0) < TEACHER_GRACE_MS)) return Response.json({ ok: false, code: "not_open", kind: spec.kind });
      const all = await this.collects(), e = all[k] || newCollect(k, spec, isId(lid) ? lid : null, now);
      const devices = (await this.ctx.storage.get("cv:" + k)) || {};
      const r = collectAdd(e, devices, voter, b.text, b.id);
      if (r.error) return Response.json({ ok: false, code: r.error, kind: e.kind });
      if (isId(lid)) e.lid = lid;
      e.lastAt = now;
      all[k] = e;
      const drop = this.trimCollects(all, k);
      await this.ctx.storage.put({ collects: all, ["cv:" + k]: byVoter(devices) });   // nach Prüfwert geordnet – nie in der Reihenfolge des Eingangs (byVoter)
      if (drop.length) await this.ctx.storage.delete(drop.map((x) => "cv:" + x));
      await this.rearm();
      await this.broadcast(st, { students: st.collectForAll === spec.n });
      return Response.json({ ok: true, used: r.used, max: e.max, kind: e.kind });
    }
    // Stand aller Sammlungen dieser Sitzung für die Lehrkraft (Sitzungsseite): alle Einträge samt ausgeblendeten; fällige werden dabei abgeschlossen
    if (url.pathname === "/collects") {
      await this.settleCollects();
      const st = await this.state(), cur = liveCollect(st), list = [];
      for (const e of Object.values(await this.collects()).sort((a, b) => a.n - b.n || a.openedAt - b.openedAt)) {
        const devices = await this.deviceCount(e.k, e), m = collectMessage("teacher", e, e, false, 0, devices);
        list.push({ k: e.k, n: e.n, kind: e.kind, q: e.q, max: e.max, total: e.total, visible: m.total, devices, open: collectOpen(e), locked: m.locked, ended: collectEnded(e),
          openedAt: e.openedAt || null, endedAt: e.endedAt || null, items: m.items });
      }
      return Response.json({ collects: list, current: cur ? cur.k : null, fileId: st.active ? st.fileId : null });
    }
    // Plenen der Argumentationswippen dieser Sitzung: je Plenum nur die Zahl der Argumente und der Geräte, die bewertet haben (Umbau 3.H4: Gibt es Ergebnisse?)
    if (url.pathname === "/plenums") {
      const list = [];
      for (const e of Object.values(await this.plenums())) list.push({ k: e.k, args: e.args.length, voters: plenumSums(e, (await this.ctx.storage.get("pr:" + e.k)) || {}).voters });
      return Response.json({ plenums: list });
    }
    // einen Eintrag aus- bzw. einblenden (Sitzungsseite der Lehrkraft) – wie {t:"collect", op:"hide"} aus der Präsentationsansicht
    if (url.pathname === "/collect-hide" && request.method === "POST") {
      let b = null; try { b = await request.json(); } catch {}
      const r = await this.collectCommand({ ...(b && typeof b === "object" ? b : {}), op: "hide" }, null, Date.now());
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    // „Ergebnis löschen“ (Lehrkraft): Eintrag und Zahlen der Geräte weg; alle bekommen den Stand (die Schüler:innen-Seiten laden ihre Daten neu und vergessen ihre
    // Einträge). Zeigt die Präsentation gerade diese Folie, beginnt die Sammlung neu
    if (url.pathname === "/collect-reset" && request.method === "POST") {
      const k = url.searchParams.get("k") || "", lid = url.searchParams.get("lid");
      if (!COLLECT_KEY_RE.test(k)) return Response.json({ ok: false }, { status: 400 });
      await this.collectQueue(async () => {
        const gone = await this.dropCollects({ k });
        await this.dropCollectResults(gone, { k });
        const st = await this.state(), now = Date.now();
        // gemerkt, wann diese Sammlung gelöscht wurde: die Seiten der Schüler:innen vergessen damit ihre Einträge (höchstens 50 Einträge)
        const cr = (await this.ctx.storage.get("collectr")) || {};
        cr[k] = now;
        const keys = Object.keys(cr).sort((a, b) => cr[a] - cr[b]);
        for (const x of keys.slice(0, Math.max(0, keys.length - 50))) delete cr[x];
        await this.ctx.storage.put("collectr", cr);
        const cur = collectSlideOf(st);
        // (nur, wenn während der D1-Anfrage nicht schon ein neuer Eintrag die Sammlung neu angelegt hat)
        if (cur && cur.k === k) { const all = await this.collects(); if (!all[k]) { all[k] = newCollect(k, cur, isId(lid) ? lid : null, now); await this.putCollects(all, this.trimCollects(all, k)); } }
        st.collectAt = Math.max(now, (st.collectAt || 0) + 1);
        if (cur && cur.k === k) { st.collectShown = null; st.collectForAll = null; }   // (auch „für alle sichtbar“, Nachtrag 68)
        await this.ctx.storage.put("state", st);
        await this.broadcast(st);
      });
      return Response.json({ ok: true });
    }
    /* Plenums-Argumente (Nachtrag 70): eine Bewertung (worker/student.js routeStudentPlenum) – nur für das Plenum der gerade gezeigten Folie, nur während bewertet wird,
       je Gerät und Argument eine (voter = Prüfwert aus Gerät und Plenum; änderbar, w = 0 nimmt sie zurück). Danach bekommt die Lehrkraft die neuen Summen – Beamer und
       Schüler:innen nur, wenn das Gruppenergebnis sichtbar ist (dann ändert es sich bei allen sofort). */
    if (url.pathname === "/plenum-rate" && request.method === "POST") {
      let b = null; try { b = await request.json(); } catch {}
      const now = Date.now(), st = await this.state(), spec = livePlenum(st);
      const k = b && typeof b.k === "string" ? b.k : "", voter = b && typeof b.voter === "string" && b.voter.length >= 20 && b.voter.length <= 100 ? b.voter : "";
      if (!spec || spec.k !== k || !voter || typeof b.arg !== "string" || !Number.isInteger(b.w)) return Response.json({ ok: false, code: "not_open" });
      // nur während der Live-Präsentation: eine Lehrkraft ist verbunden (bzw. erst seit höchstens 90 s weg) – wie bei der Umfrage
      if (!this.ctx.getWebSockets("teacher").length && !(now - ((await this.ctx.storage.get("tgone")) || 0) < TEACHER_GRACE_MS)) return Response.json({ ok: false, code: "not_open" });
      const e = (await this.plenums())[k], votes = (await this.ctx.storage.get("pr:" + k)) || {};
      const r = plenumRate(e || null, votes, voter, b.arg, b.w);
      if (r.error) return Response.json({ ok: false, code: r.error });
      if (r.changed) {
        const all = await this.plenums();
        all[k].lastAt = now;
        await this.ctx.storage.put({ plenums: all, ["pr:" + k]: byVoter(votes) });   // nach Prüfwert geordnet – nie in der Reihenfolge des Eingangs
        await this.rearm();
        const shown = st.plenumShown === spec.n;
        await this.broadcast(st, { students: shown, beamers: shown });
      }
      return Response.json({ ok: true });
    }
    /* Foto vom Tafelbild (Nachtrag 64): neuer Stand der Sicherungsfolien und Fotos einer Präsentation (worker/files.js nach dem Hochladen bzw. Entfernen) – gilt immer;
       zeigt die laufende Präsentation diese Datei, bekommen alle den Stand (v bleibt: das Folienbild lädt nicht neu) */
    if (url.pathname === "/tafel" && request.method === "POST") {
      const fileId = url.searchParams.get("file");
      let b = null; try { b = await request.json(); } catch {}
      if (!isId(fileId) || !b || typeof b !== "object") return Response.json({ ok: false }, { status: 400 });
      await this.ctx.storage.put("tafel:" + fileId, cleanTafelLive(b));
      const st = await this.state();
      if (st.active && st.fileId === fileId) await this.broadcast(st);
      return Response.json({ ok: true });
    }
    if (url.pathname === "/reset" && request.method === "POST") {
      // pollAt bleibt wie revealAt; Umfragen einer gelöschten bzw. ersetzten Präsentation (pollsFile) und einer gelöschten Sitzung (beamers=1) verschwinden
      const pf = url.searchParams.get("pollsFile"), wipe = url.searchParams.get("beamers") === "1";
      // Fotos vom Tafelbild (Nachtrag 64): die gemerkten Stände der gelöschten bzw. ersetzten Präsentation (bzw. aller, wenn die Sitzung gelöscht wurde)
      try {
        if (isId(pf)) await this.ctx.storage.delete("tafel:" + pf);
        else if (wipe && typeof this.ctx.storage.list === "function") { const keys = [...(await this.ctx.storage.list({ prefix: "tafel:" })).keys()]; if (keys.length) await this.ctx.storage.delete(keys); }
      } catch {}
      const dropped = wipe ? await this.dropPolls({ all: true }) : isId(pf) ? await this.dropPolls({ fileId: pf }) : false;
      // Plenums-Argumente (Nachtrag 70) ebenso
      if (wipe) await this.dropPlenums({ all: true }); else if (isId(pf)) await this.dropPlenums({ fileId: pf });
      // Sammlungen (Nachtrag 54) ebenso – die übrigen noch offenen enden („Präsentation für alle beenden“) und ihr Ergebnis kommt nach D1
      let droppedC = false, endedC = false;
      await this.collectQueue(async () => {
        const gone = wipe ? await this.dropCollects({ all: true }) : isId(pf) ? await this.dropCollects({ fileId: pf }) : [];
        if (gone.length && !wipe) await this.dropCollectResults(gone, { fileId: pf });   // eine gelöschte Sitzung (wipe) hat keine Zeile mehr
        droppedC = gone.length > 0;
        endedC = await this.endOpenCollects(Date.now());
      });
      const old = await this.state(), now = Date.now();
      const st = { ...IDLE, v: (old.v || 0) + 1, updatedAt: now, revealAt: old.revealAt || 0, pollAt: dropped ? Math.max(now, (old.pollAt || 0) + 1) : old.pollAt || 0,   // revealAt bleibt (Nachtrag 44)
        collectAt: droppedC ? Math.max(now, (old.collectAt || 0) + 1) : old.collectAt || 0 };
      await this.ctx.storage.put("state", st);
      await this.broadcast(st);
      if (endedC) await this.settleCollects();
      if (url.searchParams.get("beamers") === "1") await this.resetBeamers();   // Sitzung gelöscht: auch die Beamer trennen
      return Response.json({ ok: true });
    }
    // Freigaben von Wippen haben sich geändert (Paket 4.H4): die Lehrkraft lädt ihre Liste neu, am Beamer verschwindet eine zurückgenommene bzw. geänderte
    if (url.pathname === "/shares" && request.method === "POST") {
      const st = await this.state();
      st.sharesAt = Date.now();
      const removed = url.searchParams.get("removed") === "1";
      if (removed) st.sharesGone = st.sharesAt;
      if (st.wzOn) st.v = (st.v || 0) + 1;
      await this.ctx.storage.put("state", st);
      await this.broadcast(st, { students: removed });
      return Response.json({ ok: true });
    }
    // Umzug (Paket 1.H7): den ganzen Speicher seitenweise lesen – nur lesend; aufgerufen nur von worker/umzug.js nach geprüfter Signatur
    if (url.pathname === "/umzug-speicher" && request.method === "GET") return Response.json(await raumSeite(this.ctx.storage, url.searchParams.get("nach")));
    return new Response("nicht gefunden", { status: 404 });
  }
  async webSocketMessage(ws, raw) {
    if (raw === "ping") { try { ws.send("pong"); } catch {} return; }
    if (eingefroren(this.env)) { try { ws.close(1001, "umgezogen"); } catch {} return; }   // offene Verbindung von vor dem Einfrieren (2.H1)
    const tags = this.ctx.getTags(ws);
    if (tags.includes("beamer")) { this.relayVideo(ws, raw); return; }   // ein Beamer meldet nur, wie das Video bei ihm läuft (Nachtrag 38)
    if (!tags.includes("teacher")) return;   // Schüler:innen können nichts steuern
    let m; try { m = JSON.parse(String(raw)); } catch { return; }
    if (!m || typeof m !== "object") return;
    const st = await this.state(), now = Date.now();
    // Kennung der Seite (Paket 4.H4 A) zur Verbindung merken – für die Quittung der Plenums-Befehle
    if (typeof m.page === "string" && ARG_ID_RE.test(m.page) && pageOf(ws) !== m.page) {
      let a = null; try { a = ws.deserializeAttachment(); } catch {}
      try { ws.serializeAttachment({ ...a, page: m.page }); } catch {}
    }
    if (m.t === "hello") {
      await this.answer(ws, st);
      return;
    }
    // „Ergebnis am Beamer zeigen“ (Nachtrag 46) erst nach dem Ende der Abstimmung – sonst sähe die Klasse das Ergebnis, während noch abgestimmt wird. Vorher nur
    // ausdrücklich mit „Ergebnis schon jetzt für alle zeigen“ (Nachtrag 68, op "all": am Beamer und auf den Geräten der Schüler:innen; die Abstimmung läuft weiter)
    if (m.t === "poll" && m.op !== "all" && m.on === true) { const spec = livePoll(st), p = spec ? (await this.polls())[spec.k] : null; if (!p || !pollClosed(p, now)) return; }
    // Wortwolke bzw. Textbündel (Nachtrag 54): sperren, wieder öffnen und ausblenden ändern den Eintrag im Objekt, nicht den Zustand (nur „Am Beamer zeigen“ und – Nachtrag 68 –
    // „für alle sichtbar“ gehen über liveReduce)
    if (m.t === "collect" && m.op !== "show" && m.op !== "all") { await this.collectCommand(m, teacherLid(ws), now); return; }
    // „Am Beamer zeigen“ bzw. „Vom Beamer nehmen“ (Paket 4.H4 D): nur auf der Folie zum Zeigen, nur eine Freigabe zu ihrer Frage
    if (m.t === "wippeshow") {
      const q = st.active && st.wzOn ? showSpots(st.wippeSlides).get(st.slide) : null, lid = teacherLid(ws);
      if (!q || !lid) return;
      st.wippeShare = typeof m.id === "string" && (await this.sharedWippe({ id: m.id, lid }, q)) ? { id: m.id, lid } : null;
      st.v = (st.v || 0) + 1; st.updatedAt = now;
      await this.ctx.storage.put("state", st);
      await this.broadcast(st, { students: false });
      return;
    }
    // Plenums-Argumente (Nachtrag 70): alle Befehle, auch „Gruppenergebnis sichtbar machen“, mit Quittung (Paket 4.H4 A)
    if (m.t === "plenum") { await this.plenumCommand(ws, m, teacherLid(ws), now); return; }
    const before = m.t === "start" || m.t === "goto" ? collectSlideOf(st) : null;   // vor liveReduce (verändert st)
    const forAll0 = forAllKey(st);   // „für alle sichtbar“ (Nachtrag 68) vor liveReduce: ändert es sich, bekommen auch die Schüler:innen den Stand
    // Foto vom Tafelbild (Nachtrag 64): die Seite der Lehrkraft schickt beim Start die Sicherungsfolien und Fotos, die sie kennt – nur, wenn das Objekt zu dieser
    // Präsentation noch nichts hat (ein Stand vom Server nach dem Hochladen gilt immer vor dem der Seite)
    if (m.t === "start" && m.tafel && typeof m.tafel === "object" && isId(m.fileId) && (await this.ctx.storage.get("tafel:" + m.fileId)) === undefined)
      await this.ctx.storage.put("tafel:" + m.fileId, cleanTafelLive(m.tafel, Number.isInteger(m.pages) ? m.pages : 300));
    if (!liveReduce(st, m, now)) return;
    await this.ctx.storage.put("state", st);
    // Beginn und Ende der Sammlungen: mit dem Folienwechsel bzw. „Präsentation für alle beenden“ – nicht mit „Sitzungscode zeigen“ (das blendet nur den Code ein)
    const ended = m.t === "stop" ? await this.endOpenCollects(now) : m.t === "start" || m.t === "goto" ? await this.collectStep(before, collectSlideOf(st), teacherLid(ws), now) : false;
    // Video, „Ergebnis am Beamer zeigen“ und „Sitzungscode zeigen“ (Nachtrag 73: die Schüler:innen sehen dabei weiter die Folie): nur Lehrkraft und Beamer –
    // „für alle sichtbar“ an und aus (Nachtrag 68) auch die Schüler:innen
    await this.broadcast(st, { students: (m.t !== "video" && m.t !== "poll" && m.t !== "collect" && m.t !== "code") || forAllKey(st) !== forAll0 });
    if (m.t === "start" || m.t === "goto" || m.t === "code") { await this.markReveal(ws, st); await this.markWippe(ws, st); }   // erst die Folie, dann (falls neu) die Vermerke
    if (ended) await this.settleCollects();   // dann das Ergebnis nach D1 (danach bekommen alle den Stand mit collectAt)
  }
  /* Nachtrag 44, Teil 1: Zeigt die aktuelle Folie eine Codefolie mit Überschrift (Materialfolie), ihre Überschrift in D1 vermerken (lessons.reveals.seen) – nur
     mit der Kennung aus dem Anhang der Verbindung der Lehrkraft (routeLiveSocket). War sie neu, bekommen alle den Stand noch einmal mit revealAt (frisch gelesen:
     während der D1-Anfrage können weitere Nachrichten angekommen sein). Ohne Datenbank oder bei einem Fehler still – die Live-Präsentation hängt nie davon ab. */
  async markReveal(ws, st) {
    let a = null; try { a = ws.deserializeAttachment(); } catch {}
    if (!this.env || !this.env.DB || !a || !isId(a.lid) || !(st.slide >= 1) || st.codeShown) return;
    const view = liveView(st), key = view.code ? revealKeyOf(view.code.lines) : "";
    if (!key) return;
    const now = Date.now();
    try {
      const r = await this.env.DB.prepare(REVEAL_SEEN_SQL).bind(a.lid, JSON.stringify({ k: key, at: now }), key, REVEAL_LIMITS.seen).run();
      if (!r || !(r.results || []).length) return;
      const cur = await this.state();
      if ((cur.revealAt || 0) >= now) return;
      cur.revealAt = now;
      await this.ctx.storage.put("state", cur);
      await this.broadcast(cur);
    } catch {}
  }
  // Rückmeldung eines Beamergeräts zum Video (spielt, pausiert, blockiert, Fehler …) – geprüft an die Lehrkraft weitergereicht, nie gespeichert. Nur vom
  // ersten Beamer (er gibt den Ton, siehe broadcast) – sonst widersprächen sich die Meldungen mehrerer Geräte.
  relayVideo(ws, raw) {
    const now = Date.now();
    if (beamerExpired(ws, now) || String(raw).length > 2000) return;
    if (this.ctx.getWebSockets("beamer").find((b) => !beamerExpired(b, now)) !== ws) return;
    let m; try { m = JSON.parse(String(raw)); } catch { return; }
    if (!m || m.t !== "vstate") return;
    const r = cleanVideoReport(m);
    if (!r) return;
    const msg = JSON.stringify({ t: "vstate", ...r });
    for (const t of this.ctx.getWebSockets("teacher")) { try { t.send(msg); } catch {} }
  }
  async webSocketClose(ws, code, reason) {
    const tags = this.ctx.getTags(ws), counted = !tags.includes("teacher");   // Schüler:innen und Beamer
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, reason); } catch {}
    if (counted) this.countToTeachers([ws]);
    // die letzte Verbindung einer Lehrkraft endet: Zeitpunkt merken (Umfrage, /poll-vote) – eine noch offene Sammlung endet COLLECT_IDLE_MS danach (Nachtrag 54)
    else if (!this.ctx.getWebSockets("teacher").some((t) => t !== ws)) await this.teacherGone(ws);
    // der erste Beamer ist weg, während ein Video läuft (Nachtrag 38): der nächste gibt jetzt den Ton – er erfährt es mit dem Stand
    if (tags.includes("beamer") && this.ctx.getWebSockets("beamer").some((b) => b !== ws)) {
      const st = await this.state();
      if (liveVideo(st, Date.now())) await this.broadcast(st, { students: false, skip: ws });
    }
  }
  async webSocketError(ws) {
    if (this.ctx.getTags(ws).includes("teacher") && !this.ctx.getWebSockets("teacher").some((t) => t !== ws)) await this.teacherGone(ws);
    try { ws.close(1011, "Fehler"); } catch {}
  }
  // die letzte Verbindung einer Lehrkraft (ws) ist zu: Zeitpunkt merken; gibt es eine offene Sammlung, den Wecker auf ihr Ende stellen (der Wecker prüft dann, ob
  // inzwischen wieder eine Lehrkraft verbunden ist)
  async teacherGone(ws) {
    if (eingefroren(this.env)) return;   // 2.H1
    try {
      await this.ctx.storage.put("tgone", Date.now());
      if (Object.values(await this.collects()).some((e) => !collectEnded(e))) await this.armAlarm(await this.polls(), Date.now(), this.pollRetry(Date.now()), [ws]);
    } catch {}
  }
}

// so viele Plenen der Plenums-Argumente (Nachtrag 70) hält das Objekt höchstens (je Plenum die Tabelle und getrennt davon die Bewertungen)
export const PLENUM_KEEP = 30;
// für so viele Seiten der Lehrkraft merkt sich das Objekt die Quittung der Plenums-Befehle (Paket 4.H4 A)
export const PLENUM_PAGES = 8;
function pageOf(ws) {
  let a = null; try { a = ws.deserializeAttachment(); } catch {}
  return a && typeof a.page === "string" ? a.page : null;
}
function ackFor(acks, ws) {
  const hit = acks.find((a) => a[0] === pageOf(ws));
  return hit ? { plmAck: hit[1] } : {};
}
// so lange nach dem Ende der letzten Verbindung einer Lehrkraft nimmt eine Umfrage noch Stimmen an (Nachtrag 46: kurzer Verbindungsabbruch im WLAN)
export const TEACHER_GRACE_MS = 90e3;
function beamerExpired(ws, now) {
  let a = null; try { a = ws.deserializeAttachment(); } catch {}
  return !!a && Number.isFinite(a.exp) && a.exp <= now;
}
// Zahl der Einträge je Gerät (Speicher „cv:<Kennung>“, Nachtrag 54) nach dem Prüfwert geordnet (Prüfbefund zur Anonymität): In der Reihenfolge des Eingangs gehörte
// der i-te Prüfwert zum Gerät, das den i-ten neuen Eintrag schickte – die Einträge stehen ebenfalls in der Reihenfolge des Eingangs (beim Textbündel mit Höchstzahl 1
// eine Eins-zu-eins-Zuordnung). Die Prüfwerte sind HMACs: ihre Ordnung sagt nichts über den Eingang
export const byVoter = (d) => Object.fromEntries(Object.keys(d).sort().map((x) => [x, d[x]]));
/* das schon veröffentlichte Ergebnis einer wieder geöffneten Sammlung (lessons.collects): nur das Merkmal „ausgeblendet“ des einen Eintrags ändern (Wortwolke:
   Schlüssel des Begriffs, Textbündel: Kennung des Texts). → JSON-Text bzw. undefined (nichts zu ändern: kein Ergebnis, Eintrag nicht darin, schon so) */
export function resultHide(raw, k, kind, item, on) {
  const list = collectResultsData(raw), r = list.find((x) => x.k === k), it = r ? r.items.find((y) => (kind === "cloud" ? y.key === item : y.id === item)) : null;
  if (!it || !!it.hidden === on) return undefined;
  if (on) it.hidden = true; else delete it.hidden;
  return JSON.stringify({ v: 1, list });
}
// „für alle sichtbar“ (Nachtrag 68, Änderung 1): Stand beider Schalter (zum Vergleich vor und nach einer Nachricht der Lehrkraft) bzw. ob die Einträge der Sammlung k
// gerade für alle sichtbar sind (dann gehen Änderungen an ihnen auch an die Schüler:innen)
const forAllKey = (st) => (st.pollForAll ?? null) + "|" + (st.collectForAll ?? null);
function collectForAllOf(st, k) { const c = liveCollect(st); return !!c && c.k === k && st.collectForAll === c.n; }
// die Sitzung aus dem Anhang der Verbindung der Lehrkraft (routeLiveSocket) – für das Ergebnis einer Sammlung in D1 (Nachtrag 54)
function teacherLid(ws) {
  let a = null; try { a = ws.deserializeAttachment(); } catch {}
  return a && isId(a.lid) ? a.lid : null;
}

export const stub = (env, lessonId) => env.LIVE.get(env.LIVE.idFromName(lessonId));

export async function liveTicket(c, lessonId, role, sub) {
  const { e, s } = await signLink(requireSecret(c.env), ["live", lessonId, role, sub], 2 * 60e3, c.now);
  return { url: "/api/live/" + lessonId + "?r=" + role + "&u=" + encodeURIComponent(sub) + "&e=" + e + "&s=" + encodeURIComponent(s) };
}
export async function liveState(c, lessonId, role) {
  const r = await stub(c.env, lessonId).fetch("https://live/state?role=" + role);
  return r.json();
}
// WebSocket-Aufbau: Browser können keine Kopfzeilen setzen → kurzlebiges, signiertes Ticket in der Adresse
export async function routeLiveSocket(c, lessonId) {
  const u = new URL(c.request.url), r = u.searchParams.get("r"), role = r === "teacher" || r === "beamer" ? r : "student", sub = u.searchParams.get("u") || "";
  if (!isId(lessonId) || !(await checkLink(requireSecret(c.env), ["live", lessonId, role, sub], u.searchParams.get("e"), u.searchParams.get("s"), c.now)))
    throw new HttpError(403, "bad_ticket", "Die Verbindung wurde abgelehnt. Bitte die Seite neu laden.");
  if ((c.request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") throw new HttpError(426, "upgrade_required", "WebSocket erwartet.");
  // Beamer: u = „Generation.Ablauf“ seines Schlüssels – das Durable Object lehnt eine veraltete Generation ab und schließt nach dem Ablauf.
  // Lehrkraft: die Sitzung (geprüft, aus dem signierten Ticket) – das Durable Object vermerkt damit gezeigte Materialfolien (Nachtrag 44)
  let extra = role === "teacher" ? "&lid=" + lessonId : "";
  if (role === "beamer") {
    const m = /^(\d{1,9})\.(\d{10,16})$/.exec(sub);
    if (!m) throw new HttpError(403, "bad_ticket", "Die Verbindung wurde abgelehnt. Bitte die Seite neu laden.");
    extra = "&gen=" + m[1] + "&exp=" + m[2];
  }
  return stub(c.env, lessonId).fetch(new Request("https://live/ws?role=" + role + extra, { headers: c.request.headers }));
}
export async function routeTeacherLiveTicket(c, lessonId) {
  await requireTeacher(c);
  await getLesson(c.db, lessonId);
  return json({ ok: true, ...(await liveTicket(c, lessonId, "teacher", "t")) });
}
export async function routeTeacherLiveState(c, lessonId) {
  await requireTeacher(c);
  return json({ ok: true, live: await liveState(c, lessonId, "teacher") });
}
/* Anonyme Umfrage (Nachtrag 46): Stand aller Umfragen der Sitzung für die Sitzungsseite der Lehrkraft (läuft / beendet, Zahlen je Antwort) */
export async function routeTeacherPolls(c, lessonId) {
  await requireTeacher(c);
  await getLesson(c.db, lessonId);
  const r = await stub(c.env, lessonId).fetch("https://live/polls");
  return json({ ok: true, ...(await r.json()), now: c.now });
}
/* „Ergebnis löschen und Umfrage neu öffnen“: Zählung und Ergebnis dieser Umfrage verschwinden (z. B. nach einem Probelauf zu Hause) – danach kann wieder jedes
   Gerät einmal abstimmen, sobald die Folie live gezeigt wird */
export async function routeTeacherPollReset(c, lessonId) {
  await requireTeacher(c);
  const l = await getLesson(c.db, lessonId);
  const body = await readJson(c.request, 2000);
  if (typeof body.k !== "string" || !POLL_KEY_RE.test(body.k)) throw bad("Diese Umfrage gibt es nicht.");
  await c.db.prepare("UPDATE lessons SET polls=?2 WHERE id=?1").bind(lessonId, pollResultsDrop(l.polls, { k: body.k })).run();
  await stub(c.env, lessonId).fetch("https://live/poll-reset?k=" + encodeURIComponent(body.k), { method: "POST" });
  return json({ ok: true });
}
/* Wortwolke und Textbündel (Nachtrag 54): Stand aller Sammlungen der Sitzung für die Sitzungsseite der Lehrkraft (offen / gesperrt / beendet, alle Einträge samt
   ausgeblendeten, Zahl der Geräte) – fällige werden dabei abgeschlossen */
export async function routeTeacherCollects(c, lessonId) {
  await requireTeacher(c);
  await getLesson(c.db, lessonId);
  const r = await stub(c.env, lessonId).fetch("https://live/collects");
  return json({ ok: true, ...(await r.json()), now: c.now });
}
/* einen Eintrag aus- bzw. wieder einblenden (item = Schlüssel des Begriffs bzw. Kennung des Texts): ausgeblendete erscheinen weder am Beamer noch bei den Schüler:innen;
   nach dem Ende schreibt das Durable Object das Ergebnis in D1 neu */
export async function routeTeacherCollectHide(c, lessonId) {
  await requireTeacher(c);
  await getLesson(c.db, lessonId);
  const body = await readJson(c.request, 2000);
  if (typeof body.k !== "string" || !COLLECT_KEY_RE.test(body.k)) throw bad("Diese Wortwolke bzw. dieses Textbündel gibt es nicht.");
  if (typeof body.item !== "string" || !body.item || body.item.length > 200 || typeof body.on !== "boolean") throw bad("Diesen Eintrag gibt es nicht.");
  const r = await stub(c.env, lessonId).fetch("https://live/collect-hide", { method: "POST", body: JSON.stringify({ k: body.k, item: body.item, on: body.on }) });
  if (!r.ok) throw new HttpError(404, "not_found", "Diese Wortwolke bzw. dieses Textbündel gibt es nicht (mehr).");
  return json({ ok: true });
}
/* „Ergebnis löschen“: Einträge, Zahlen der Geräte und Ergebnis dieser Sammlung verschwinden (z. B. nach einem Probelauf zu Hause) – zeigt die Präsentation die Folie
   gerade, beginnt sie neu; sonst, sobald die Folie wieder live gezeigt wird. Erst D1, dann das Durable Object (seine Nachricht lässt die Schüler:innen-Seiten neu laden) */
export async function routeTeacherCollectReset(c, lessonId) {
  await requireTeacher(c);
  await getLesson(c.db, lessonId);
  const body = await readJson(c.request, 2000);
  if (typeof body.k !== "string" || !COLLECT_KEY_RE.test(body.k)) throw bad("Diese Wortwolke bzw. dieses Textbündel gibt es nicht.");
  // bedingt geschrieben (updateCollectResults): schließt das Durable Object gleichzeitig eine andere Sammlung ab, bliebe ihr Ergebnis sonst nicht stehen
  if (!(await updateCollectResults(c.db, lessonId, (raw) => collectResultsDrop(raw, { k: body.k }))))
    throw new HttpError(503, "busy", "Das Ergebnis konnte gerade nicht gelöscht werden. Bitte versuchen Sie es gleich noch einmal.");
  await stub(c.env, lessonId).fetch("https://live/collect-reset?k=" + encodeURIComponent(body.k) + "&lid=" + lessonId, { method: "POST" });
  return json({ ok: true });
}
export async function routeTeacherLiveStop(c, lessonId) {
  await requireTeacher(c);
  await stub(c.env, lessonId).fetch("https://live/reset", { method: "POST" });
  return json({ ok: true });
}
