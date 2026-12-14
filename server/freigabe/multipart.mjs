// multipart.mjs – kleiner Leser für multipart/form-data als Datenstrom (Paket 1.H6): hochgeladene Sicherungen können Gigabytes groß sein und
// werden nie ganz in den Arbeitsspeicher gelesen. Die Teile kommen in der Reihenfolge des Formulars – Passwort und Schlüssel stehen dort vor
// der Datei, so lässt sich das Passwort prüfen, bevor die Datei angenommen wird.

export class FormFehler extends Error { constructor(code) { super(code); this.code = code; } }

/** Grenze aus dem Content-Type → Buffer oder null */
export function grenzeAus(contentType) {
  const m = /^multipart\/form-data;\s*(?:.*;\s*)?boundary=(?:"([^"]{1,70})"|([^\s;]{1,70}))/i.exec(String(contentType || ""));
  return m ? Buffer.from("--" + (m[1] || m[2])) : null;
}

/**
 * quelle: async Iterable von Buffern (die Anfrage). Liefert nacheinander {name, dateiname, inhalt} – inhalt ist ein async Iterable und MUSS
 * ganz gelesen (oder mit text() geholt) werden, bevor der nächste Teil kommt. maxKopf: Größe der Kopfzeilen eines Teils.
 */
export async function* teile(quelle, grenze, { maxKopf = 4096, maxTeile = 40 } = {}) {
  const it = quelle[Symbol.asyncIterator]();
  let puf = Buffer.alloc(0), ende = false;
  const mehr = async () => { if (ende) return false; const { value, done } = await it.next(); if (done) { ende = true; return false; } puf = puf.length ? Buffer.concat([puf, value]) : Buffer.from(value); return true; };
  const trenner = Buffer.concat([Buffer.from("\r\n"), grenze]);
  // Anfang: bis zur ersten Grenze
  for (;;) {
    const i = puf.indexOf(grenze);
    if (i >= 0) { puf = puf.subarray(i + grenze.length); break; }
    if (puf.length > 8192) throw new FormFehler("format");
    if (!(await mehr())) throw new FormFehler("format");
  }
  let n = 0;
  for (;;) {
    while (puf.length < 2) if (!(await mehr())) throw new FormFehler("format");
    if (puf[0] === 0x2d && puf[1] === 0x2d) return;   // „--“: Ende
    // Kopfzeilen bis zur Leerzeile
    let k;
    while ((k = puf.indexOf("\r\n\r\n")) < 0) { if (puf.length > maxKopf) throw new FormFehler("kopf"); if (!(await mehr())) throw new FormFehler("format"); }
    if (k > maxKopf) throw new FormFehler("kopf");
    const kopf = puf.subarray(0, k).toString("utf8");
    puf = puf.subarray(k + 4);
    const cd = /content-disposition:\s*form-data;([^\r\n]*)/i.exec(kopf);
    if (!cd) throw new FormFehler("format");
    const name = /\bname="([^"]{1,60})"/.exec(cd[1])?.[1];
    const dateiname = /\bfilename="([^"]{0,255})"/.exec(cd[1])?.[1] ?? null;
    if (!name) throw new FormFehler("format");
    if (++n > maxTeile) throw new FormFehler("zu_viele");
    let fertig = false;
    async function* inhalt() {
      for (;;) {
        const i = puf.indexOf(trenner);
        if (i >= 0) {
          if (i) yield puf.subarray(0, i);
          puf = puf.subarray(i + trenner.length); fertig = true; return;
        }
        // alles bis auf ein mögliches angeschnittenes Trennzeichen herausgeben
        const sicher = puf.length - (trenner.length - 1);
        if (sicher > 0) { yield puf.subarray(0, sicher); puf = puf.subarray(sicher); }
        if (!(await mehr())) throw new FormFehler("unvollstaendig");
      }
    }
    const strom = inhalt();
    yield { name, dateiname, inhalt: strom, async text(max = 4096) {
      const t = []; let l = 0;
      for await (const b of strom) { l += b.length; if (l > max) throw new FormFehler("zu_gross"); t.push(b); }
      return Buffer.concat(t).toString("utf8");
    } };
    if (!fertig) for await (const b of strom) void b;   // nicht gelesenen Rest überspringen
  }
}
