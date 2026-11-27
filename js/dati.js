// Caricamento dei file JSON e messaggio d'errore al posto della pagina bianca.
import { t } from "./lingua.js";

export async function caricaJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

export function mostraErrore(contenitore, chiave) {
  const box = document.createElement("div");
  box.className = "errore";
  box.setAttribute("role", "alert");
  const p = document.createElement("p");
  p.dataset.testo = chiave;                 // così applicaTesti lo ritraduce al cambio lingua
  p.textContent = t(chiave);
  const a = document.createElement("a");
  a.href = "esplora.html";
  a.dataset.testo = "errori.torna";
  a.textContent = t("errori.torna");
  box.append(p, a);
  contenitore.replaceChildren(box);
}
