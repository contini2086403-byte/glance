// Cambio di lingua IT/EN: i testi stanno in lingue/<lingua>.json; nelle pagine ci sono solo le chiavi:
//   data-testo="home.titolo"                 -> textContent
//   data-testo-attr="placeholder:esplora.cerca" -> attributo
const LINGUE = ["it", "en"];
let lingua = "it";
let testi = {};
const ascoltatori = [];

function leggiSalvata() {
  try { return localStorage.getItem("glance-lingua"); } catch { return null; }
}
function salva(l) {
  try { localStorage.setItem("glance-lingua", l); } catch { /* il browser non salva: si riparte dall'italiano */ }
}

export function linguaCorrente() { return lingua; }

export function t(chiave) {
  const v = chiave.split(".").reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), testi);
  return v === undefined ? chiave : v;
}

export function applicaTesti(radice = document) {
  // se una chiave manca nel file (es. file vecchio nella cache del browser) resta il testo scritto nell'HTML
  radice.querySelectorAll("[data-testo]").forEach(el => {
    const v = t(el.dataset.testo);
    if (v !== el.dataset.testo) el.textContent = v;
  });
  radice.querySelectorAll("[data-testo-attr]").forEach(el => {
    const [attributo, chiave] = el.dataset.testoAttr.split(":");
    const v = t(chiave);
    if (v !== chiave) el.setAttribute(attributo, v);
  });
  document.documentElement.lang = lingua;
  document.querySelectorAll(".lingua button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lingua === lingua)));
}

export async function impostaLingua(l) {
  const nuova = LINGUE.includes(l) ? l : "it";
  try {
    const r = await fetch(`lingue/${nuova}.json`);
    if (!r.ok) throw new Error(`lingue/${nuova}.json: ${r.status}`);
    testi = await r.json();
    lingua = nuova;
    salva(lingua);
  } catch {
    // file mancante o rotto: restano i testi precedenti (o il testo scritto nell'HTML) e la pagina carica comunque i dati
  }
  applicaTesti();
  ascoltatori.forEach(cb => cb(lingua));
}

export function quandoCambiaLingua(cb) { ascoltatori.push(cb); }

export async function avviaLingua() {
  document.querySelectorAll(".lingua button").forEach(b => b.addEventListener("click", () => impostaLingua(b.dataset.lingua)));
  try {
    await impostaLingua(leggiSalvata() || "it");
  } catch { /* impostaLingua non dovrebbe lanciare: in ogni caso la pagina prosegue */ }
}
