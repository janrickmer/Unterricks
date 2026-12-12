// haken.mjs – Lade-Haken der Node-Laufzeit (Paket 1.H2): Der Worker importiert „cloudflare:workers“ (worker/live.js); die Laufzeit stellt das Modul
// selbst bereit (cloudflare-workers.mjs). Der Worker bleibt unverändert und importiert nichts aus server/. Registriert von laufzeit.mjs.
export async function resolve(spezifizierer, kontext, weiter) {
  if (spezifizierer === "cloudflare:workers") return { url: new URL("./cloudflare-workers.mjs", import.meta.url).href, shortCircuit: true };
  return weiter(spezifizierer, kontext);
}
