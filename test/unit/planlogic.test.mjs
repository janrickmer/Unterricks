// Umbau 3.H2, Teil B (docs/umbau/pakete/3-H2.md B4 und B6–B9, docs/umbau/DATENMODELL.md 3.2, 3.3, 4.2, 5.2–5.5 und 12): die reinen Funktionen hinter den neuen Seiten in
// public/planning.js, public/unitgroup.js und public/shared.js – Nummer und Tauschen der Stunden, Lernschritte verschieben und entfernen, Leupold-Schema, Reihenfolge der
// Einheiten und Sitzungen einer Klasse, Halbjahr, Eintrag von heute, Adressen, Termine in Kurzform und die Woche, die für die Frage nach der A-Woche vorgeschlagen ist.
// Die Eingaben sind eingefroren (fest): Eine Funktion, die sie verändert, fällt hier durch. Klassen, Zeiten und Titel sind erfunden.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
installDom({ hash: "#/lk" });
const P = await import("../../public/planning.js");
const S = await import("../../public/shared.js");
const UG = await import("../../public/unitgroup.js");
const { unitFolders } = await import("../../public/unitfile.js");

const JETZT = Date.parse("2027-01-13T09:00:00Z"), HEUTE = "2027-01-13";   // Mittwoch, 10:00 Uhr in Berlin
const fest = (x) => { if (x && typeof x === "object" && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(fest); } return x; };
/* Zufall mit festem Startwert (mulberry32): Jeder Lauf prüft dieselben Fälle. z(n) → ganze Zahl von 0 bis n − 1 */
const zufall = (s) => (n) => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
};
const gemischt = (z, list) => list.map((x) => [z(1e6), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const bis = (n) => Array.from({ length: n }, (_, i) => i + 1);
const auf = (a, b) => a - b;

/* Eine Stunde der Einheit: Der Platz trägt Datum, Beginn und Dauer, alles andere ist Inhalt (DM 5.4) */
const stunde = (uid, date = null, x = {}) =>
  ({ uid, stundenfrage: "Frage " + uid, ablauf: ["Einstieg " + uid], schritt: null, date, time: date ? "08:00" : null, minutes: 45, ...x });
const platz = (r) => [r.date ?? null, r.time ?? null, r.minutes ?? null];
const inhalt = ({ date, time, minutes, ...x }) => x;
const ohneSchritt = ({ schritt, ...x }) => x;
/* erzeugte Stunden: Termine in beliebiger Folge; manche ohne Termin, Beginn, Dauer oder Lernschritt und manche (neu) noch ohne Kennung. Die Stundenfrage ist eindeutig */
const erzeugt = (z, max = 14) => Array.from({ length: z(max + 1) }, (_, i) => {
  const date = z(5) ? S.addDays("2027-01-04", z(60)) : null, time = date && z(6) ? ["08:00", "09:50", "11:35"][z(3)] : null;
  return stunde(z(6) ? "u" + i : "", date, { stundenfrage: "Frage " + i, schritt: z(4) ? z(6) : null, time, minutes: z(8) ? [45, 90][z(2)] : null });
});

/* ---------- Laufende Nummer (DM 5.2) ---------- */
test("DM 5.2: Eingefügt oder gestrichen rücken die folgenden Stunden nach, ohne Lücke; eine neue Stunde ohne Kennung zählt über ihre Zeile", () => {
  const [a, b, c, d] = [stunde("a", "2027-02-01"), stunde("b"), stunde("c", "2027-01-04"), stunde("d", "2027-01-11")].map(fest);
  const neu = fest({ uid: "", stundenfrage: "", ablauf: [], schritt: null, date: null, minutes: null }), zwilling = fest({ ...neu });   // zwei neue mit gleichem Inhalt
  const nach = (rows) => ["a", "b", "c", "d"].map((uid) => P.rowNumber(rows, uid)), mehr = [a, neu, b, zwilling, c, d];
  assert.deepEqual(mehr.map((r) => P.rowNumber(mehr, r)), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(nach(mehr), [1, 3, 5, 6], "eingefügt: die folgenden rücken nach");
  assert.deepEqual(nach([a, c, d]), [1, null, 2, 3], "gestrichen: die folgenden rücken auf");
  assert.equal(P.rowNumber([a, neu, b], ""), null, "eine leere Kennung meint keine Stunde, auch nicht die neue");
});

/* ---------- Von Hand verschieben (DM 5.4, B7, Kriterium 22) ---------- */
test("DM 5.4: Tauschen zwei Stunden den Platz, bleiben Datum, Beginn und Dauer stehen – Kennung, Stundenfrage, Ablauf, Lernschritt und Kompetenz wandern", () => {
  const a = stunde("a", "2027-01-18", { schritt: 0, kompetenz: { bereich: "Analysekompetenz", text: "" } });
  const b = stunde("b", "2027-01-19", { time: "09:50", minutes: 90, schritt: 2 }), c = stunde("c", "2027-01-25", { time: "11:35" });
  const rows = fest([a, b, c]), eins = fest(P.swapRows(rows, 0, 1));
  assert.deepEqual(eins, [{ ...b, date: "2027-01-18", time: "08:00", minutes: 45 }, { ...a, date: "2027-01-19", time: "09:50", minutes: 90 }, c]);
  assert.deepEqual(P.swapRows(eins, 1, 0), rows, "zurückgetauscht steht alles wie vorher, egal welche Stunde zuerst genannt ist");
  // auch über eine Stunde hinweg; die dazwischen bleibt
  assert.deepEqual(P.swapRows(rows, 0, 2).map((r) => r.uid + " " + r.date + " " + r.time), ["c 2027-01-18 08:00", "b 2027-01-19 09:50", "a 2027-01-25 11:35"]);
});
test("DM 5.4: Auch „ohne Termin“ bleibt am Platz – tauscht eine Stunde mit einer neuen ohne Kennung, gibt sie ihren Termin samt Beginn und Dauer ab", () => {
  const neu = { uid: "", stundenfrage: "Neue Stunde", ablauf: [], schritt: null, date: null, minutes: null };
  const rows = fest([stunde("a", "2027-01-18", { minutes: 90 }), neu]), t = P.swapRows(rows, 0, 1);
  assert.deepEqual(t.map((r) => [r.stundenfrage, ...platz(r)]), [["Neue Stunde", "2027-01-18", "08:00", 90], ["Frage a", null, null, null]]);
  assert.deepEqual(t.map((r) => r.uid), ["", "a"], "die Kennung geht mit dem Inhalt; eine neue Stunde bekommt keine fremde");
  // über den Rand hinaus und mit sich selbst: nichts ändert sich
  for (const [i, j] of [[0, 0], [0, -1], [1, 2], [-1, 5], [0, undefined], [null, 1]]) assert.deepEqual(P.swapRows(rows, i, j), rows, i + " mit " + j);
});
test("DM 5.4: Nach beliebig vielem Tauschen stehen die Termine wie zuvor, jede Stunde behält Kennung und Inhalt, die Nummern laufen von 1 bis n (400 Fälle)", () => {
  const z = zufall(20270104);
  for (let fall = 0; fall < 400; fall++) {
    const rows = fest(erzeugt(z)), n = rows.length, soll = rows.map(inhalt), wege = [];
    let jetzt = rows;
    for (let k = z(40); k > 0; k--) {
      const i = z(n + 2) - 1, j = z(3) ? i + (z(2) ? 1 : -1) : z(n + 2) - 1;   // meist der Nachbar wie mit den Pfeilen, auch über den Rand hinaus
      wege.push(i + "↔" + j);
      jetzt = fest(P.swapRows(jetzt, i, j));
      if (i >= 0 && j >= 0 && i < n && j < n) [soll[i], soll[j]] = [soll[j], soll[i]];
    }
    const wo = "Fall " + fall + ": " + wege.join(" ");
    assert.deepEqual(jetzt.map(platz), rows.map(platz), "Termine am Platz – " + wo);
    assert.deepEqual(jetzt.map(inhalt), soll, "Inhalt und Kennung – " + wo);
    assert.deepEqual(jetzt.map((r) => P.rowNumber(jetzt, r)), bis(n), "Nummern – " + wo);
    assert.equal(P.outOfOrder(jetzt), P.outOfOrder(rows), "Tauschen allein bringt die Termine nie durcheinander – " + wo);
  }
});
test("DM 5.4: Tauschen geht bis zum Beginn der Sitzung, danach nicht mehr – auch wenn nur eine der beiden begonnen hat, in beiden Richtungen", () => {
  // zwei Stunden mit Sitzung um 8:00 Uhr: Zeilen und Sitzungen tragen dieselben Termine
  const paar = (...tage) => { const rows = fest(tage.map((d, i) => stunde("ab"[i], d))); return [rows, fest(rows.map((r) => ({ row: r.uid, date: r.date, time: r.time, minutes: 45 })))]; };
  const darf = ([rows, lessons], i, j) => (now) => P.canSwap(rows, i, j, lessons, now);
  const winter = paar("2027-01-13", "2027-01-14"), acht = Date.parse("2027-01-13T07:00:00Z");   // 8:00 Uhr in Berlin
  for (const [i, j] of [[0, 1], [1, 0]]) assert.deepEqual([acht - 1, acht, acht + 864e5].map(darf(winter, i, j)), [true, false, false], i + " mit " + j);
  const sommer = paar("2027-06-15", "2027-06-16"), frueh = Date.parse("2027-06-15T06:00:00Z");   // Sommerzeit: ebenfalls 8:00 Uhr
  assert.deepEqual([frueh - 1, frueh].map(darf(sommer, 0, 1)), [true, false]);
  // ohne Zeitangabe (so ruft die Seite) zählt der Augenblick des Aufrufs
  const echt = Date.now;
  try { assert.deepEqual([acht - 1, acht].map((um) => { Date.now = () => um; return darf(winter, 0, 1)(); }), [true, false]); } finally { Date.now = echt; }
});
test("DM 5.4: Keine Sitzung rückt an einen Platz, dessen Termin schon begonnen hat – sie wäre damit sofort offen; zwei Stunden ohne Sitzung tauschen auch dann", () => {
  // „a“ und „c“ haben noch keine Sitzung, „b“ hat eine am 20.01.; jetzt ist der 13.01.2027, 10:00 Uhr
  const mitB = (a, extra = {}) => P.canSwap(fest([stunde("a", a, extra), stunde("b", "2027-01-20")]), 0, 1, [{ row: "b", date: "2027-01-20", time: "08:00", minutes: 45 }], JETZT);
  assert.deepEqual([mitB("2027-01-12"), mitB("2027-01-13", { time: "10:00" }), mitB("2027-01-13", { time: null }), mitB("2027-01-13", { time: "10:01" }), mitB("2027-01-14"), mitB(null)], [false, false, false, true, true, true]);
  const ohne = fest([stunde("a", "2027-01-11"), stunde("c", "2027-01-12"), stunde("b", "2027-01-20")]);
  assert.deepEqual([[0, 1], [1, 0], [1, 2], [2, 1]].map(([i, j]) => P.canSwap(ohne, i, j, [{ row: "b", date: "2027-01-20", time: "08:00", minutes: 45 }], JETZT)), [true, true, false, false]);
});
test("DM 5.4: Eine Sitzung ohne Beginn gilt ab 0 Uhr ihres Tages als begonnen – Mitternacht in Berlin, im Winter wie im Sommer", () => {
  const rows = fest([stunde("a"), stunde("b")]);
  for (const [date, nacht] of [["2027-01-13", "2027-01-12T23:00:00Z"], ["2027-06-15", "2027-06-14T22:00:00Z"]]) {
    const lessons = fest([{ row: "a", date, time: null, minutes: 45 }]), um = Date.parse(nacht);
    assert.deepEqual([um - 1, um].map((now) => P.canSwap(rows, 0, 1, lessons, now)), [true, false], date);
  }
});
test("B7: Neue Stunden, solche ohne Sitzung und Sitzungen ohne Termin lassen sich tauschen; Ausfall-Einträge sperren nichts, über den Rand geht es nie", () => {
  const rows = fest([stunde("a", "2027-01-20"), stunde("b"), stunde(""), stunde("d", "2027-01-27")]);
  // „b“ steht ohne Termin da; der Ausfall-Eintrag von letzter Woche und eine alte Sitzung gehören zu keiner Stunde
  const lessons = fest([{ row: "b", date: null, time: null }, { row: null, date: "2027-01-06", time: "08:00", cancelled: true }, { row: null, date: "2026-12-01", time: "08:00" }]);
  const darf = (i, j) => P.canSwap(rows, i, j, lessons, JETZT);
  for (const i of [0, 1, 2, 3]) for (const j of [0, 1, 2, 3]) assert.equal(darf(i, j), i !== j, i + " mit " + j);
  for (const [i, j] of [[0, -1], [3, 4], [4, 5], [0, undefined]]) assert.equal(darf(i, j), false, i + " mit " + j);
});
test("Kriterium 22: Tauschen darf genau, wer noch nicht begonnen hat – so bewegt sich nie eine begonnene Sitzung (300 Fälle)", () => {
  const z = zufall(22);
  for (let fall = 0; fall < 300; fall++) {
    const lessons = [], rows = fest(Array.from({ length: 2 + z(9) }, (_, i) => {
      const mit = z(5) > 0, date = z(7) ? S.addDays(HEUTE, mit ? z(9) - 4 : 1 + z(5)) : null;   // rund um heute; Stunden ohne Sitzung liegen in der Zukunft
      const time = date && z(4) ? ["08:00", "09:59", "10:00", "10:01", "12:00"][z(5)] : null;
      if (mit) lessons.push({ row: "u" + i, date, time, minutes: 45 });
      return stunde("u" + i, date, { time, minutes: [45, 90][z(2)] });
    }));
    // im Januar ist Berlin eine Stunde vor UTC; ohne Beginn zählt der Tag
    const hat = (l) => !!l.date && (l.time ? Date.parse(l.date + "T" + l.time + ":00+01:00") <= JETZT : l.date <= HEUTE);
    const begonnen = new Set(fest(lessons).filter(hat).map((l) => l.row));
    let jetzt = rows;
    for (let k = 0; k < 25; k++) {
      const i = z(rows.length), j = i + (z(2) ? 1 : -1), frei = !!jetzt[j] && !begonnen.has(jetzt[i].uid) && !begonnen.has(jetzt[j].uid);
      assert.equal(P.canSwap(jetzt, i, j, lessons, JETZT), frei, "Fall " + fall + ": " + i + " mit " + j);
      if (frei) jetzt = fest(P.swapRows(jetzt, i, j));
    }
    rows.forEach((r, i) => { if (begonnen.has(r.uid)) assert.deepEqual(jetzt[i], r, "Fall " + fall + ": Stunde " + (i + 1) + " hat begonnen und bleibt"); });
  }
});
test("Kriterium 22: Beginnt eine verschobene Stunde, bevor gespeichert ist, kommt sie an ihren Platz zurück; die anderen behalten ihre neue Reihenfolge, die Termine bleiben stehen", () => {
  const rows = fest(["2027-01-14", "2027-01-18", "2027-01-21", "2027-01-25"].map((date, i) => stunde("abcd"[i], date))), lessons = fest(rows.map((r) => ({ row: r.uid, date: r.date, time: r.time, minutes: 45 })));
  const neu = fest(P.swapRows(P.swapRows(rows, 1, 2), 0, 1)), um = (tag, zeit) => Date.parse(tag + "T" + zeit + ":00+01:00"), kurz = (k) => [k.rows.map((r) => r.uid + " " + r.date.slice(5)).join(", "), k.back];
  const stand = (now, moved = ["a", "b", "c"]) => kurz(P.keepBegun(neu, rows, new Set(moved), lessons, now));
  assert.deepEqual(stand(um("2027-01-14", "07:59")), ["c 01-14, a 01-18, b 01-21, d 01-25", []], "vorher bleibt der Tausch");
  assert.deepEqual(stand(um("2027-01-14", "08:00")), ["a 01-14, c 01-18, b 01-21, d 01-25", [1]]);
  assert.deepEqual(stand(um("2027-01-20", "10:00")), ["a 01-14, b 01-18, c 01-21, d 01-25", [1, 2]], "zwei haben begonnen");
  // nicht mit den Pfeilen verschoben, sondern von Hand umdatiert: Das bleibt
  assert.deepEqual(stand(um("2027-01-20", "10:00"), []), ["c 01-14, a 01-18, b 01-21, d 01-25", []]);
  assert.deepEqual(stand(um("2027-01-20", "10:00"), ["d"]), ["c 01-14, a 01-18, b 01-21, d 01-25", []], "auch wenn eine andere Stunde verschoben wurde");
});
test("Kriterium 22: … auch wenn es ihren alten Platz nicht mehr gibt: gelöscht oder von Hand umdatiert – sie behält ihren Termin, und die Seite erfährt es", () => {
  const rows = fest(["2027-01-13", "2027-01-20", "2027-01-27"].map((d, i) => stunde("abc"[i], d))), neu = P.swapRows(rows, 0, 1), um = Date.parse("2027-01-13T08:50:00+01:00");
  for (const [wie, jetzt, nr] of [["gelöscht", neu.slice(1), 1], ["umdatiert", [{ ...neu[0], date: "2027-01-14" }, ...neu.slice(1)], 2]]) {
    const { rows: r, back } = P.keepBegun(fest(jetzt), rows, new Set(["a", "b"]), [{ row: "a", date: "2027-01-13", time: "08:00", minutes: 45 }], um), a = r.find((x) => x.uid === "a");
    assert.deepEqual([a.date, a.time, back, r.map((x) => x.uid)], ["2027-01-13", "08:00", [nr], jetzt.map((x) => x.uid)], wie);
  }
});
test("Kriterium 22: … gleich, wie oft getauscht wurde und wann gespeichert wird – keine begonnene Sitzung bekommt einen anderen Termin, keine Stunde geht verloren (300 Fälle)", () => {
  const z = zufall(2022), hat = (l, um) => !!l.date && (l.time ? Date.parse(l.date + "T" + l.time + ":00+01:00") : Date.parse(l.date + "T00:00:00+01:00")) <= um;
  let zurueck = 0;
  for (let fall = 0; fall < 300; fall++) {
    const lessons = [], rows = fest(Array.from({ length: 2 + z(8) }, (_, i) => {
      const mit = z(5) > 0, date = z(7) ? S.addDays(HEUTE, mit ? z(9) - 2 : 1 + z(6)) : null, time = date && z(4) ? ["08:00", "10:00", "12:00"][z(3)] : null;   // auch zwei Stunden am selben Termin
      if (mit) lessons.push({ row: "u" + i, date, time, minutes: 45 });
      return stunde("u" + i, date, { time, minutes: [45, 90][z(2)] });
    }));
    const moved = new Set(), spaeter = JETZT + z(7) * 864e5 + z(8) * 36e5;
    let jetzt = rows;
    for (let k = 0; k < 12; k++) {
      const i = z(rows.length), j = i + (z(2) ? 1 : -1);
      if (P.canSwap(jetzt, i, j, lessons, JETZT)) { moved.add(jetzt[i].uid).add(jetzt[j].uid); jetzt = fest(P.swapRows(jetzt, i, j)); }
    }
    const k = P.keepBegun(jetzt, rows, moved, lessons, spaeter), wer = "Fall " + fall, termin = (r) => r.date + " " + r.time;
    assert.deepEqual(k.rows.map(platz), rows.map(platz), wer + ": Termine");
    assert.deepEqual(k.rows.map(inhalt).sort((a, b) => (a.uid < b.uid ? -1 : 1)), rows.map(inhalt).sort((a, b) => (a.uid < b.uid ? -1 : 1)), wer + ": Inhalte");
    for (const l of lessons.filter((x) => hat(x, spaeter))) assert.equal(termin(k.rows.find((r) => r.uid === l.row)), termin(rows.find((r) => r.uid === l.row)), wer + ": " + l.row + " hat begonnen");
    const frei = (list) => list.filter((r) => !lessons.some((l) => l.row === r.uid && hat(l, spaeter))).map((r) => r.uid);
    assert.deepEqual(frei(k.rows), frei(jetzt), wer + ": Reihenfolge der übrigen");
    zurueck += k.back.length ? 1 : 0;
  }
  assert.ok(zurueck > 50, "der Fall kommt vor: " + zurueck);
});
test("B7: Laufen die Termine nicht aufsteigend, nennt der Hinweis die erste Stunde, die zu früh liegt; „ohne Termin“ zählt nur in der Nummer mit", () => {
  const t = (...termine) => P.outOfOrder(fest(termine.map((x, i) => stunde("u" + i, x ? x.slice(0, 10) : null, { time: (x && x.slice(11)) || null }))));
  assert.equal(t("2027-01-11", "2027-01-12", "2027-02-01"), null);
  assert.equal(t("2026-12-18", null, "2027-01-15"), null, "über den Jahreswechsel, eine Stunde ohne Termin dazwischen");
  assert.equal(t(null, null), null);
  assert.equal(t("2027-01-12", "2027-01-11"), 2);
  assert.equal(t("2027-01-11", "2027-01-18", null, "2027-01-12", "2027-01-13"), 4, "die 4. liegt vor der 2.; „ohne Termin“ dazwischen verdeckt es nicht");
  // am selben Tag gilt der Beginn; ohne Beginn gibt es nichts zu beanstanden
  assert.equal(t("2027-01-11 08:00", "2027-01-11 09:50", "2027-01-12 08:00"), null);
  assert.equal(t("2027-01-11 09:50", "2027-01-11 08:00"), 2);
  assert.equal(t("2027-01-11", "2027-01-11"), null);
  assert.deepEqual([t("2027-01-11 09:50", "2027-01-11"), t("2027-01-11", "2027-01-11 08:00"), t("2027-01-11 08:00", "2027-01-11 08:00")], [null, null, null], "ein Beginn fehlt oder beide sind gleich");
});

/* ---------- Lernschritte verschieben, einfügen, entfernen (B6, Kriterium 23) ---------- */
const mitSchritt = (...schritte) => fest(schritte.map((schritt, i) => stunde("u" + i, "2027-01-1" + i, { schritt })));
const schritteVon = (rows) => rows.map((r) => r.schritt);
test("Kriterium 23: Zwei Lernschritte vertauscht UND ein dritter entfernt – jede Stunde zeigt auf denselben wie vorher, die des entfernten auf keinen", () => {
  const rows = mitSchritt(0, 1, 2, 3, null, 0), eins = P.remapSteps(rows, fest([1, 0, 3]));   // aus A B C D wird B A D
  assert.deepEqual(schritteVon(eins), [1, 0, null, 2, null, 1]);
  assert.deepEqual(eins.map(ohneSchritt), rows.map(ohneSchritt), "Termin, Kennung und Inhalt bleiben");
  assert.deepEqual(P.remapSteps(P.remapSteps(rows, [1, 0, 2, 3]), [0, 1, 3]), eins, "nacheinander, wie auf der Seite geklickt: dasselbe");
  assert.deepEqual(schritteVon(P.remapSteps(rows, [])), Array(6).fill(null), "alle Schritte entfernt");
});
test("B6: Ein neuer Lernschritt schiebt die folgenden weiter und bekommt keine Stunde; wer auf einen zeigt, den es nicht gibt, gerät nie an einen fremden", () => {
  assert.deepEqual(schritteVon(P.remapSteps(mitSchritt(0, 1, 2, null), [0, null, 1, 2])), [0, 2, 3, null]);
  assert.deepEqual(schritteVon(P.remapSteps(mitSchritt(7, 3, 1), [0, 1, 2, null])), [null, null, 1], "drei Schritte, der vierte ist neu: Die Stunde mit Schritt 4 gehört nicht dazu");
});
test("Kriterium 23: Nach beliebig vielem Verschieben, Einfügen, Entfernen und dem Speichern zeigt jede Stunde auf ihren alten Lernschritt oder auf keinen (400 Fälle)", () => {
  const z = zufall(23), titel = (schritte, rows) => rows.map((r) => (r.schritt === null ? null : schritte[r.schritt].titel));
  for (let fall = 0; fall < 400; fall++) {
    let schritte = Array.from({ length: z(7) }, (_, i) => ({ titel: "Schritt " + i, beschreibung: "" })), neu = 0;
    const start = fest(Array.from({ length: z(12) }, (_, i) => stunde("0000000" + i.toString(16), "2027-01-18", { schritt: schritte.length && z(5) ? z(schritte.length) : null })));
    const anfangs = titel(schritte, start);
    let rows = start;
    for (let k = z(14); k > 0; k--) {
      const order = schritte.map((_, i) => i), i = z(order.length), was = z(3), alt = schritte;   // order wie auf der Seite: bisherige Stelle je Schritt, null = neu
      if (was === 0 && i > 0) [order[i - 1], order[i]] = [order[i], order[i - 1]];
      else if (was === 1) order.splice(i, 1);
      else if (order.length < P.STEPS_MAX) order.splice(z(order.length + 1), 0, null);
      rows = fest(P.remapSteps(rows, fest(order)));
      schritte = order.map((x) => (x === null ? { titel: z(2) ? "Neu " + ++neu : "", beschreibung: "" } : alt[x]));   // ein neuer bleibt manchmal leer
    }
    const da = new Set(schritte.map((s) => s.titel)), soll = anfangs.map((t) => (t && da.has(t) ? t : null));
    assert.deepEqual(titel(schritte, rows), soll, "Fall " + fall);
    // wie beim Speichern: leere Schritte weg, dann rechnet der Server mit dem, was er bekommt
    const d = P.dropEmptySteps(fest(schritte), rows), plan = P.normalizePlan({ schritte: d.schritte });
    assert.deepEqual(titel(plan.schritte, P.normalizeRows(d.rows, () => "ffffffff")), soll, "Fall " + fall + ", gespeichert");
    assert.deepEqual(d.rows.map(ohneSchritt), start.map(ohneSchritt), "Fall " + fall + ": sonst unverändert");
  }
});
test("B6: Leere Lernschritte speichert der Server nicht – dropEmptySteps lässt genau diese weg und zieht die Stunden mit, sonst zeigten sie auf fremde", () => {
  const leer = { titel: "", beschreibung: "" }, luft = { titel: "  ", beschreibung: "\n" };
  const klaeren = { titel: "Begriffe klären", beschreibung: "" }, urteil = { titel: "", beschreibung: "eine Position beurteilen" };
  const d = P.dropEmptySteps(fest([leer, klaeren, luft, urteil, {}]), mitSchritt(0, 1, 2, 3, null, 4, 1));
  assert.deepEqual(d.schritte, [klaeren, urteil], "ein Titel oder eine Beschreibung genügt");
  assert.deepEqual(schritteVon(d.rows), [null, 0, null, 1, null, null, 0]);
  assert.deepEqual(P.normalizePlan({ schritte: d.schritte }).schritte, [klaeren, urteil], "der Server lässt keinen weiteren weg");
  const voll = fest([klaeren, urteil]), rows = mitSchritt(1, null, 0);
  assert.deepEqual(P.dropEmptySteps(voll, rows), { schritte: voll, rows }, "keiner leer: alles bleibt");
  assert.deepEqual(schritteVon(P.dropEmptySteps(fest([leer, luft]), rows).rows), [null, null, null], "alle leer: jede Stunde steht ohne Lernschritt da");
});

/* ---------- Leupold-Schema (B6, Kriterien 20 und 21) ---------- */
const kurz = (groups) => groups.map((g) => [g.schritt, g.stunden.map((s) => s.n)]);
const schema = (n) => fest(bis(n).map((i) => ({ titel: "Schritt " + i, beschreibung: "" })));
test("B6: Jede Stunde steht einmal da, in ihrem Lernschritt und mit ihrer Nummer; die ohne (oder mit unbekanntem) Lernschritt zuletzt, auch ganz ohne Schema", () => {
  const rows = mitSchritt(1, 0, null, 1, 9, 0);
  assert.deepEqual(kurz(P.stepGroups(schema(3), rows, [])), [[0, [2, 6]], [1, [1, 4]], [2, []], [null, [3, 5]]]);
  assert.deepEqual(kurz(P.stepGroups(schema(3), mitSchritt(2, 0), [])), [[0, [2]], [1, []], [2, [1]]], "alle zugeordnet: kein Block „Noch ohne Lernschritt“");
  for (const keins of [undefined, null, []]) assert.deepEqual(kurz(P.stepGroups(keins, rows, [])), [[null, [1, 2, 3, 4, 5, 6]]], "noch kein Schema");
  assert.deepEqual(kurz(P.stepGroups(schema(2), [], [])), [[0, []], [1, []]], "Schema ohne Stunden");
});
test("B6: Sitzungen finden ihre Stunde über die Kennung – neue Stunden bekommen keine fremde, Sitzungen ohne Stunde stehen am Ende, Ausfall-Einträge gar nicht", () => {
  const rows = fest([stunde("a", "2027-01-11", { schritt: 0 }), stunde("", null, { schritt: 0 }), stunde("c"), stunde("d", "2027-01-18", { schritt: 0 })]);
  const les = (id, row, date, x = {}) => ({ id, row, date, time: "08:00", ...x });
  const lessons = fest([les("alt", null, "2026-12-01"), les("sd", "d", "2027-01-18"), les("weg", "x", "2027-01-12"),
    les("aus", null, "2027-01-12", { cancelled: true }), les("sa", "a", "2027-01-11")]);
  const [erster, rest] = P.stepGroups(schema(1), rows, lessons).map((g) => g.stunden.map((s) => [s.n, s.row && s.row.uid, s.lesson && s.lesson.id]));
  assert.deepEqual(erster, [[1, "a", "sa"], [2, "", null], [4, "d", "sd"]]);
  assert.deepEqual(rest[0], [3, "c", null]);
  assert.deepEqual(rest.slice(1).sort((a, b) => (a[2] < b[2] ? -1 : 1)), [[null, null, "alt"], [null, null, "weg"]], "ohne Nummer, jede einmal");
});
test("Kriterien 20 und 21: Jede Stunde und jede Sitzung genau einmal; Schema, Klassenseite und Ordner der Datei nennen dieselbe Nummer (300 Fälle)", () => {
  const z = zufall(2021), tag = () => (z(5) ? S.addDays("2027-01-04", z(60)) : null), kennungen = (list) => list.map((l) => l.id).sort();
  for (let fall = 0; fall < 300; fall++) {
    const wo = "Fall " + fall, rows = fest(erzeugt(z)), schritte = schema(z(6));
    // die meisten Stunden haben eine Sitzung; dazu Sitzungen, deren Stunde es nicht (mehr) gibt, und Ausfall-Einträge
    const lessons = fest(gemischt(z, [...rows.filter((r) => r.uid && z(4)).map((r) => ({ id: "s-" + r.uid, row: r.uid, date: r.date, time: r.time })),
      ...bis(z(3)).map((i) => ({ id: "lose-" + i, row: z(2) ? "weg" + i : null, date: tag(), time: null })),
      ...bis(z(3)).map((i) => ({ id: "aus-" + i, row: null, date: tag(), time: "08:00", cancelled: true }))]));
    const groups = P.stepGroups(schritte, rows, lessons), alle = groups.flatMap((g) => g.stunden), rest = groups[schritte.length];
    assert.deepEqual(groups.slice(0, schritte.length).map((g) => g.schritt), schritte.map((_, i) => i), wo);
    assert.ok(rest ? groups.length === schritte.length + 1 && rest.schritt === null && rest.stunden.length : true, wo + ": „ohne Lernschritt“ zuletzt und nur, wenn nötig");
    assert.deepEqual(alle.filter((s) => s.row).map((s) => s.n).sort(auf), bis(rows.length), wo + ": jede Nummer genau einmal");
    for (const g of groups) {
      const eigene = g.stunden.filter((s) => s.row), nummern = eigene.map((s) => s.n);
      assert.deepEqual(nummern, [...nummern].sort(auf), wo + ": in der Reihenfolge der Einheit");
      for (const { n, row, lesson } of eigene) {
        assert.equal(row.stundenfrage, rows[n - 1].stundenfrage, wo + ": Nummer " + n);
        assert.equal(g.schritt, row.schritt !== null && row.schritt < schritte.length ? row.schritt : null, wo + ": Lernschritt der Stunde " + n);
        assert.ok(!lesson || lesson.row === row.uid, wo + ": Sitzung der Stunde " + n);
      }
    }
    assert.deepEqual(kennungen(alle.filter((s) => s.lesson).map((s) => s.lesson)), kennungen(lessons.filter((l) => !l.cancelled)), wo + ": jede Sitzung genau einmal");
    // dieselbe Nummer auf der Klassenseite (dort heißen die Felder anders) und im Ordnernamen der gesicherten Einheit
    const liste = fest(lessons.map((l) => ({ id: l.id, unitId: "e", unitRow: l.row, date: l.date, startTime: l.time, cancelled: !!l.cancelled, createdAt: 1 })));
    const nr = new Map(alle.filter((s) => s.lesson).map((s) => [s.lesson.id, s.n])), ordner = new Map(unitFolders(liste, rows).map((x) => [x.lesson.id, x.n]));
    const seite = UG.unitSessions({ id: "e", rows }, liste);
    assert.deepEqual(kennungen(seite.map((x) => x.lesson)), kennungen(lessons), wo + ": auf der Klassenseite jede genau einmal");
    const folge = seite.map((x) => x.n).filter(Boolean);
    assert.deepEqual(folge, [...folge].sort((a, b) => a - b), wo + ": auf der Klassenseite in der Reihenfolge der Einheit");
    for (const { n, lesson } of seite) {
      assert.equal(n, nr.get(lesson.id) ?? null, wo + ": Klassenseite, " + lesson.id);
      if (n) assert.equal(ordner.get(lesson.id), n, wo + ": Ordner, " + lesson.id);
    }
  }
});

/* ---------- Klassenseite: Reihenfolge der Sitzungen und Einheiten (B4, DM 5.5) ---------- */
const einheit = (id, x = {}) => ({ id, title: "Einheit " + id, params: {}, plan: {}, rows: [], createdAt: 0, ...x });
const sitzung = (unitId, unitRow, date, x = {}) => ({ id: unitId + "-" + unitRow, unitId, unitRow, date, startTime: date ? "08:00" : null, durationMin: 45, createdAt: 0, ...x });
/* [Einheit, ihre Sitzungen]: je Termin eine Stunde mit Sitzung; null = ohne Termin */
const gehalten = (id, termine, x = {}) => [einheit(id, { rows: termine.map((d, i) => stunde(id + i, d)), ...x }), termine.map((d, i) => sitzung(id, id + i, d))];
const ids = (list) => list.map((x) => x.u.id), staende = (list) => list.map((x) => x.u.id + " " + x.state);
test("B4: Die Sitzungen einer Einheit stehen nach ihrer Nummer, nicht nach Datum; Ausfall-Einträge und Sitzungen ohne Stunde haben keine und stören nicht", () => {
  const u = fest(einheit("e", { rows: [stunde("a", "2027-02-01"), stunde("b", "2027-01-11"), stunde("c", "2027-01-04"), stunde("d")] }));
  const lessons = fest([sitzung("e", "d", null), sitzung("e", "c", "2027-01-04"), sitzung("x", "a", "2027-01-05"), sitzung("e", "b", "2027-01-12", { id: "aus", cancelled: true }),
    sitzung("e", "weg", "2027-01-20"), sitzung("e", "a", "2027-02-01")]);
  const s = UG.unitSessions(u, lessons).map((x) => [x.n, x.lesson.id]);
  assert.deepEqual(s.filter(([n]) => n), [[1, "e-a"], [3, "e-c"], [4, "e-d"]], "Stunde 2 hat noch keine Sitzung: Die Nummern der anderen bleiben");
  assert.deepEqual(s.filter(([n]) => !n).sort(), [[null, "aus"], [null, "e-weg"]]);
  // laufen die Termine der Reihe nach, steht ein Ausfall an seinem Tag, ohne Termin am Ende
  const [v, ls] = gehalten("v", ["2027-01-04", "2027-01-11", "2027-01-18"]), aus = (id, date) => sitzung("v", null, date, { id, cancelled: true });
  assert.deepEqual(UG.unitSessions(fest(v), fest([aus("ohne", null), aus("mitte", "2027-01-12"), ...ls])).map((x) => x.lesson.id), ["v-v0", "v-v1", "mitte", "v-v2", "ohne"]);
});
test("B4: Zuerst „Aktuell und geplant“ nach Beginn, ohne Termin zuletzt, dann „Abgeschlossen“, die jüngste zuerst – jede Einheit genau einmal", () => {
  const [herbst, h] = gehalten("herbst", ["2026-09-07", "2026-10-02"]), [advent, a] = gehalten("advent", ["2026-11-02", "2026-12-18"]);
  const [jetzt, j] = gehalten("jetzt", ["2027-01-11", "2027-01-18", null]), geplant = (id, start, end) => einheit(id, { params: { start, end } });
  const units = [einheit("offen", { createdAt: 1 }), geplant("mai", "2027-05-03", "2027-06-04"), advent, jetzt, herbst, geplant("maerz", "2027-03-01", "2027-04-23")];
  for (const list of [units, [...units].reverse()]) {
    const r = UG.unitsByState(fest([...list]), fest([...a, ...j, ...h]), "2026/27", JETZT);
    assert.deepEqual(staende(r.active), ["jetzt aktuell", "maerz geplant", "mai geplant", "offen geplant"]);
    assert.deepEqual(staende(r.done), ["advent abgeschlossen", "herbst abgeschlossen"]);
  }
  // überschneiden sich zwei, zählt der Beginn, nicht das Ende
  const zuerst = geplant("zuerst", "2027-02-08", "2027-06-25"), danach = geplant("danach", "2027-03-01", "2027-03-12");
  for (const list of [[zuerst, danach], [danach, zuerst]]) assert.deepEqual(ids(UG.unitsByState(fest(list), [], "2026/27", JETZT).active), ["zuerst", "danach"]);
});
test("B4: Zwei Einheiten mit gleichem Beginn stehen beide da, immer in derselben Reihenfolge – gleich, wie der Server sie liefert", () => {
  const neu = [1, 2].map((n) => einheit("neu" + n, { createdAt: n, params: { start: "2027-02-01", end: "2027-03-05" } }));
  const alt = [1, 2].map((n) => gehalten("alt" + n, ["2026-11-02", "2026-12-18"], { createdAt: n })), lessons = fest(alt.flatMap((x) => x[1]));
  const von = (list) => { const r = UG.unitsByState(fest(list), lessons, "2026/27", JETZT); return [ids(r.active), ids(r.done)]; };
  const units = [...neu, ...alt.map((x) => x[0])], vor = von([...units]);
  assert.deepEqual(vor.map((x) => [...x].sort()), [["neu1", "neu2"], ["alt1", "alt2"]]);
  assert.deepEqual(von([...units].reverse()), vor);
});
test("B4: Von den abgeschlossenen steht die jüngste zuerst – nicht eine alte, die nie einen Termin bekam (ihr Schuljahr ist vorbei)", () => {
  // „nie“ ist auch die zuerst angelegte: Wie man „die jüngste“ auch versteht, sie ist es nicht
  const [mai, m] = gehalten("mai", ["2026-05-04", "2026-05-29"], { createdAt: 2 }), [juni, j] = gehalten("juni", ["2026-06-01", "2026-06-26"], { createdAt: 3 });
  const r = UG.unitsByState(fest([einheit("nie", { createdAt: 1 }), mai, juni]), fest([...m, ...j]), "2025/26", JETZT);
  assert.deepEqual(r.active, []);
  assert.deepEqual(ids(r.done), ["juni", "mai", "nie"]);
});
test("DM 5.5: Ab 0 Uhr am 1. August (Berlin) sind alle Einheiten einer Klasse des alten Schuljahres abgeschlossen, die des neuen nicht", () => {
  const [offen, ls] = gehalten("offen", ["2026-07-01", null]), units = fest([offen, einheit("august", { params: { start: "2026-08-17" } })]), um = Date.parse("2026-07-31T22:00:00Z");
  const stand = (jahr, now) => { const r = UG.unitsByState(units, fest(ls), jahr, now); return [ids(r.active), ids(r.done).sort()]; };
  assert.deepEqual(stand("2025/26", um - 1), [["offen", "august"], []]);
  assert.deepEqual(stand("2025/26", um), [[], ["august", "offen"]]);
  assert.deepEqual(stand("2026/27", um), [["offen", "august"], []]);
});
test("B4 mit DM 5.5: Aufgeklappt ist eine aktuelle Einheit, solange es eine gibt – auch wenn ihr nur noch eine Stunde ohne Termin fehlt und die nächste geplant ist", () => {
  const rest = gehalten("rest", ["2027-01-04", "2027-01-11", null]), frueher = gehalten("frueher", ["2026-12-07", "2026-12-14", null]);   // laufen noch, ihr letzter Termin ist vorbei
  const lang = gehalten("lang", ["2026-12-14", "2027-02-01"]), neu = gehalten("neu", ["2027-01-12", "2027-01-26"]), vorbei = gehalten("vorbei", ["2026-11-02", "2026-12-18"]);
  const geplant = (id, start, createdAt = 0) => [einheit(id, { createdAt, params: { start } }), []], feb = geplant("feb", "2027-02-08"), maerz = geplant("maerz", "2027-03-01");
  for (const [soll, ...paare] of [
    ["rest", vorbei, rest, feb],
    // laufen mehrere, gilt wie bisher (Nachtrag 57): die, in deren Zeitraum heute liegt, sonst die zuletzt begonnene
    ["neu", rest, neu, feb], ["neu", lang, neu, feb], ["rest", frueher, rest, feb],
    // läuft keine: die als Nächstes beginnende, ohne jeden Termin die zuerst angelegte
    ["feb", vorbei, feb, maerz, geplant("offen")], ["b", vorbei, geplant("a", null, 2), geplant("b", null, 1)], [null, vorbei], [null],
  ]) for (const list of [paare, [...paare].reverse()]) {
    const lessons = fest(list.flatMap((x) => x[1])), { active } = UG.unitsByState(fest(list.map((x) => x[0])), lessons, "2026/27", JETZT);
    assert.equal(UG.openUnitId(fest(active), lessons, HEUTE), soll, list.map((x) => x[0].id).join(", "));
  }
});
test("B4: Sitzungen ohne Einheit stehen nach Datum und Beginn, ohne Termin am Ende – wie auch immer sie geliefert werden", () => {
  const termine = [["2026-12-18", "13:30"], ["2027-01-04", "08:00"], ["2027-01-04", "09:50"], ["2027-01-05", null], ["2027-02-01", "08:00"], [null, null]];
  const z = zufall(4), soll = fest(termine.map(([date, startTime], i) => ({ id: "s" + i, date, startTime, createdAt: 9 - i })));
  for (let fall = 0; fall < 50; fall++) assert.deepEqual(gemischt(z, soll).sort(UG.byDate).map((l) => l.id), ["s0", "s1", "s2", "s3", "s4", "s5"], "Fall " + fall);
});

/* ---------- Halbjahr, Eintrag von heute, Adressen (DM 3.2, 3.3, 12, B9) ---------- */
test("DM 3.2: Vorausgewählt ist an jedem Tag des Schuljahres das Halbjahr, in dem er liegt; im kommenden Schuljahr das erste, im vergangenen das zweite", () => {
  let n = 0;
  for (let d = "2027-08-01"; d <= "2028-07-31"; d = S.addDays(d, 1), n++) {
    assert.deepEqual(["2026/27", "2027/28", "2028/29"].map((jahr) => S.klassForNewUnit("Q34-LK", jahr, d)), ["Q4-LK", d <= "2028-01-31" ? "Q3-LK" : "Q4-LK", "Q3-LK"], d);
    for (const k of ["8A", "EH", "8-K", "E-K", "gs1a2b3c4d"]) assert.equal(S.klassForNewUnit(k, "2027/28", d), k, "ohne Halbjahre bleibt es die Klasse selbst: " + d);
  }
  assert.equal(n, 366, "ein ganzes Schuljahr, mit Schalttag");
  const heute = S.berlinToday(), jahr = S.schoolYearOf(heute).label, p = S.klassPeriod(S.klassForNewUnit("Q12-GK", jahr, heute), jahr);
  assert.ok(p.from <= heute && heute <= p.to, "auch heute: " + heute);
});
const eintrag = (id, subject, groupKey, schoolYear, members = null) => ({ id, subject, groupKey, schoolYear, members });
const ziel = (courses, year) => (fach, klasse) => (S.courseForKlass(courses, fach, klasse, year) || { id: null }).id;
test("B9 mit DM 3.3: Eine alte Adresse führt zum Eintrag des laufenden Schuljahres, sonst zum nächsten kommenden, sonst zum jüngsten vergangenen", () => {
  const courses = fest([eintrag("q-alt", "powi", "Q12-GK", "2025/26"), eintrag("q-neu", "powi", "Q12-GK", "2027/28"), eintrag("q", "powi", "Q12-GK", "2026/27"),
    eintrag("q-rel", "evrel", "Q12-GK", "2026/27"), eintrag("q-lk", "powi", "Q12-LK", "2026/27"), eintrag("gs1a2b3c4d", "gs", "gs1a2b3c4d", "2025/26"),
    eintrag("neun-28", "powi", "9B", "2028/29"), eintrag("neun-25", "powi", "9B", "2025/26"), eintrag("neun-27", "powi", "9B", "2027/28"),
    eintrag("acht-24", "powi", "8A", "2024/25"), eintrag("acht-25", "powi", "8A", "2025/26")]), zu = ziel(courses, "2026/27");
  assert.deepEqual(["Q1-GK", "Q2-GK", "Q2-LK"].map((k) => zu("powi", k)), ["q", "q", "q-lk"], "beide Halbjahre führen zum selben Kurs");
  assert.equal(zu("powi", "9B"), "neun-27", "der nächste kommende geht vor dem vergangenen");
  assert.equal(zu("powi", "8A"), "acht-25", "der jüngste vergangene");
  assert.deepEqual([zu("evrel", "Q2-GK"), zu("gs", "gs1a2b3c4d")], ["q-rel", "gs1a2b3c4d"], "je Fach der eigene Eintrag, auch in der Grundschule");
  assert.deepEqual([zu("ethik", "8A"), zu("powi", "Q3-GK"), zu("powi", "10C")], [null, null, null], "ohne Eintrag: die Übersicht");
});
test("B9: Eine Klasse, die nur in einem gemischten Kurs steht, führt zu diesem – hat sie im selben Fach einen eigenen Eintrag, gilt der", () => {
  const courses = fest([eintrag("kurs-25", "evrel", "8-K", "2025/26", ["8A", "8B"]), eintrag("kurs", "evrel", "8-K", "2026/27", ["8A", "8B", "8C"]),
    eintrag("ethik", "ethik", "8-K", "2026/27", ["8D"]), eintrag("eigene", "evrel", "8C", "2025/26"), eintrag("leer", "evrel", "9-K", "2026/27", [])]), zu = ziel(courses, "2026/27");
  assert.deepEqual([zu("evrel", "8B"), zu("evrel", "8-K"), zu("ethik", "8D")], ["kurs", "kurs", "ethik"]);
  assert.equal(zu("evrel", "8C"), "eigene");
  assert.deepEqual([zu("evrel", "8D"), zu("ethik", "8B"), zu("evrel", "9A")], [null, null, null], "nie in den Kurs eines anderen Fachs oder einen ohne eingetragene Klassen");
});
test("DM 12: Die Klassenseite heißt an beiden Schulen #/lk/klassen/<Kennung>; ohne Kennung bleibt am Gymnasium die alte Adresse, die weiterleitet", () => {
  assert.equal(S.classPath(fest({ subject: "powi", klass: "8A", courseId: "gy1a2b3c4d" })), "#/lk/klassen/gy1a2b3c4d");
  assert.equal(S.classPath(fest({ subject: "gs", klass: "gs1a2b3c4d", courseId: "gs1a2b3c4d" })), "#/lk/klassen/gs1a2b3c4d");
  for (const courseId of [null, undefined]) {
    assert.equal(S.classPath({ subject: "gs", klass: "gs1a2b3c4d", courseId }), "#/lk/klassen/gs1a2b3c4d", "in der Grundschule ist die Klasse die Kennung");
    assert.equal(S.classPath({ subject: "evrel", klass: "Q2-GK", courseId }), "#/lk/f/evrel/Q2-GK");
  }
});

/* ---------- Termine in Kurzform, Vorschlag der A-Woche (B2, B8, DM 4.2) ---------- */
test("DM 4.2: Termine in Kurzform – „nur A-Woche“ und „nur B-Woche“ stehen nur bei diesen; auf Wunsch mit Ende, ohne Beginn nur der Tag", () => {
  const w = fest([{ day: 2, minutes: 45, time: "08:00" }, { day: 4, minutes: 90, time: "09:50", week: "A" }, { day: 4, minutes: 45, time: "09:50", week: "B" },
    { day: 5, minutes: 45, time: null }]);
  assert.equal(P.timesShort(w), "Di 08:00, Do 09:50 (nur A-Woche), Do 09:50 (nur B-Woche), Fr");
  assert.equal(P.timesShort(w, true), "Di 08:00–08:45, Do 09:50–11:20 (nur A-Woche), Do 09:50–10:35 (nur B-Woche), Fr");
});
const FREI = fest([["2026-10-05", "2026-10-17", "Herbstferien"], ["2026-12-23", "2027-01-12", "Weihnachtsferien"], ["2027-03-22", "2027-04-02", "Osterferien"],
  ["2027-02-08", "2027-02-10", "Projekttage", "gs"], ["2027-02-11", "2027-02-12", "Winterfest", "gs"], ["2027-05-03", "2027-05-05", "Prüfungstage", "gym"],
  ["2027-05-06", "2027-05-06", "Himmelfahrt"], ["2027-05-07", "2027-05-07", "Brückentag"], ["2027-06-28", "2027-08-06", "Sommerferien"],
].map(([from, to, label, scope = "both"]) => ({ from, to, label, scope })));
test("B8: Vorgeschlagen ist die nächste Woche mit Unterricht – am Wochenende die kommende, in den Ferien die erste danach, auch eine angebrochene", () => {
  const vorschlag = (schule, ...tage) => tage.map((d) => P.schoolWeeks(FREI, schule, d)[0]);
  assert.deepEqual(vorschlag("gym", "2026-11-14", "2026-11-15"), ["2026-11-16", "2026-11-16"], "Samstag und Sonntag");
  assert.deepEqual(vorschlag("gym", "2026-12-23", "2026-12-29", "2027-01-11"), Array(3).fill("2027-01-11"), "Ferien bis Dienstag: ab Mittwoch derselben Woche ist Unterricht");
  // Auslegung, der Auftrag lässt es offen: Solange die laufende Woche noch Unterricht hat, ist sie es selbst – am Freitag vor den Ferien ja, am Samstag nicht mehr
  assert.deepEqual(vorschlag("gym", "2026-10-02", "2026-10-03"), ["2026-09-28", "2026-10-19"]);
  // jede Schule für sich; mehrere Einträge zusammen können eine ganze Woche füllen
  assert.deepEqual([vorschlag("gs", "2027-02-06"), vorschlag("gym", "2027-02-06")], [["2027-02-15"], ["2027-02-08"]]);
  assert.deepEqual([vorschlag("gym", "2027-05-01"), vorschlag("gs", "2027-05-01")], [["2027-05-10"], ["2027-05-03"]]);
});
test("B8: An jedem Tag eines Jahres stehen für jede Schule genau die Wochen ihrer nächsten Schultage zur Wahl, die nächste zuerst", () => {
  const wt = (d) => new Date(d + "T12:00:00Z").getUTCDay(), montag = (d) => S.addDays(d, 1 - wt(d));
  const unterrichtsfrei = (d, schule) => wt(d) % 6 === 0 || FREI.some((f) => (f.scope === "both" || f.scope === schule) && f.from <= d && d <= f.to);
  const schultag = (d, schule) => { while (unterrichtsfrei(d, schule)) d = S.addDays(d, 1); return d; };
  for (const schule of ["gym", "gs"]) for (let d = "2026-08-01"; d <= "2027-08-31"; d = S.addDays(d, 1)) {
    const soll = [montag(schultag(d, schule))];
    while (soll.length < 3) soll.push(montag(schultag(S.addDays(soll[soll.length - 1], 7), schule)));
    assert.deepEqual(P.schoolWeeks(FREI, schule, d, 3), soll, schule + " am " + d);
  }
});

/* ---------- Randfälle ---------- */
test("Leere und fehlende Eingaben: keine Funktion wirft, jede antwortet mit „nichts“ – eine neue Klasse oder Einheit hat noch nichts davon", () => {
  for (const nichts of [undefined, null, fest([])]) {
    assert.deepEqual([P.rowNumber(nichts, "a"), P.outOfOrder(nichts), P.canSwap(nichts, 0, 1, nichts, JETZT), P.timesShort(nichts)], [null, null, false, ""]);
    assert.equal(P.canSwap(fest([stunde("a"), stunde("b")]), 0, 1, nichts, JETZT), true, "noch keine Sitzungen: frei verschiebbar");
    assert.deepEqual([P.swapRows(nichts, 0, 1), P.remapSteps(nichts, []), P.stepGroups(nichts, nichts, nichts), UG.unitSessions({ id: "e", rows: nichts }, nichts)], [[], [], [], []]);
    assert.deepEqual(P.dropEmptySteps(nichts, fest([stunde("a")])), { schritte: [], rows: [stunde("a")] });
    assert.deepEqual(UG.unitsByState(nichts, nichts, "2026/27", JETZT), { active: [], done: [] });
    assert.deepEqual(P.schoolWeeks(nichts, "gym", HEUTE, 2), ["2027-01-11", "2027-01-18"]);
    assert.deepEqual([S.todayEntry(nichts, "2026/27"), S.courseForKlass(nichts, "powi", "8A", "2026/27")], [null, null]);
    assert.equal(ziel(fest([eintrag("x", "powi", "8A", "2026/27")]), "2026/27")("powi", nichts), null, "Adresse ohne Klasse");
  }
  // eine Einheit ganz ohne Rahmendaten und Zeilen, eine Sitzung ohne Stunde
  assert.deepEqual(UG.unitsByState(fest([{ id: "e" }]), null, "2026/27", JETZT), { active: [{ u: { id: "e" }, state: "geplant" }], done: [] });
  assert.deepEqual(UG.unitSessions({ id: "e" }, fest([sitzung("e", null, null)])), [{ n: null, lesson: sitzung("e", null, null) }]);
});
