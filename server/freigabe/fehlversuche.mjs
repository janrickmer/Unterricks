// fehlversuche.mjs – Fehlversuche (Freigabe-Passwort und Systemcode) der letzten Stunde für die Statusseite (1.H8B). Der Dienst der Systemseiten
// trägt jeden Fehlversuch in fehlversuche.json ein, die Statusseite liest die Datei alle zwei Minuten als root. Darin steht deshalb keine fertige
// Zahl – die bliebe nach dem letzten Fehlversuch für immer stehen –, sondern je Minute eine Anzahl: {minuten: [[Minute seit 1970, Anzahl], …]}.
// Gezählt wird beim Lesen. Keine Adressen. Mit der Bremse (geheim.mjs) hat die Datei nichts zu tun.
const MINUTE = 60e3, STUNDE = 3600e3;
const HOECHSTENS = 1e6;   // eine größere Zahl ließe die Feldliste der Statusseite irgendwann wegfallen – dort stünde dann 0

/* Einträge der letzten Stunde. Eine Minute zählt, bis auch ihr letzter Moment eine Stunde her ist: nie zu früh vergessen, höchstens eine Minute zu
   spät. Alles andere zählt nicht – auch nicht die Form bis 1.H8 ({stunde: n}), die keinen Zeitpunkt nennt. */
function gueltige(eintrag, jetzt) {
  return (Array.isArray(eintrag?.minuten) ? eintrag.minuten : []).filter((x) => Array.isArray(x) && x.length === 2 && x.every(Number.isSafeInteger) && x[1] > 0 &&
    x[0] * MINUTE <= jetzt && (x[0] + 1) * MINUTE > jetzt - STUNDE);
}

/** Eintrag mit einem weiteren Fehlversuch – Abgelaufenes und Ungültiges fällt dabei weg (höchstens 61 Minuten, die Datei bleibt klein) */
export function dazu(eintrag, jetzt) {
  const je = new Map();
  for (const [minute, n] of [...gueltige(eintrag, jetzt), [Math.floor(jetzt / MINUTE), 1]]) je.set(minute, Math.min(HOECHSTENS, (je.get(minute) || 0) + n));
  return { minuten: [...je] };
}

/** Zahl der Fehlversuche in der letzten Stunde */
export const anzahlStunde = (eintrag, jetzt) => gueltige(eintrag, jetzt).reduce((s, [, n]) => Math.min(HOECHSTENS, s + n), 0);
