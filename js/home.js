// Home: numeri chiave, backtest e "come e' stato calcolato" da dati/home.json; la scheda "Esempio di previsione"
// da dati/schede/<ESEMPIO>.json; comparsa delle sezioni (l'apertura e' in js/apertura.js).
import { avviaLingua, t, linguaCorrente, quandoCambiaLingua } from "./lingua.js";
import { caricaJSON } from "./dati.js";
import { formatoMilioni, formatoIntero } from "./logica.js";

const $ = s => document.querySelector(s);
const ESEMPIO = 1961117;             // José Neto (SL Benfica B): l'esempio della scheda accanto al titolo
let home = null;
let esempio = null;
const riempi = (s, v) => s.replace(/\{(\w+)\}/g, (tutto, k) => (k in v ? v[k] : tutto));
const decimale = (x, l) => x.toFixed(2).replace(".", l === "it" ? "," : ".");
const annoFine = stagione => 2000 + Number(stagione.split("/")[1]);   // "24/25" -> 2025 (30 giugno 2025)

// scheda "Esempio di previsione": numeri veri del giocatore (se il file non c'e' restano quelli scritti nell'HTML)
function disegnaEsempio() {
  if (!esempio) return;
  const l = linguaCorrente();
  $("#demo-nome").textContent = esempio.nome;
  $("#demo-info").textContent = [`${esempio.eta} ${t("scheda.anni")}`, t(`ruoli.${esempio.ruolo}`), esempio.club].filter(Boolean).join(" · ");
  $("#demo-oggi").textContent = formatoMilioni(esempio.valore, l);
  $("#demo-prev").textContent = formatoMilioni(esempio.prev[0], l);
  $("#demo-banda").textContent = `${formatoMilioni(esempio.min[0], l).replace(/\s?M€$/, "")}–${formatoMilioni(esempio.max[0], l)}`;
}

// elenco "Come e' stato calcolato": etichetta in grassetto + testo
function disegnaMetodo(v) {
  $("#metodo-spearman").replaceChildren(...["periodo", "campione", "come", "base"].map(k => {
    const li = document.createElement("li");
    const b = document.createElement("b");
    b.textContent = `${t(`home.metodo_${k}_t`)}: `;
    li.append(b, riempi(t(`home.metodo_${k}`), v));
    return li;
  }));
}

function animazioni() {
  const ridotto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (ridotto || !("IntersectionObserver" in window)) return;
  document.documentElement.classList.add("anima");
  const osservatore = new IntersectionObserver(voci => voci.forEach(v => {
    if (v.isIntersecting) { v.target.classList.add("visibile"); osservatore.unobserve(v.target); }
  }), { threshold: 0.15 });
  document.querySelectorAll(".rivela").forEach(s => osservatore.observe(s));
}

function disegna() {
  const l = linguaCorrente();
  $("#n-giocatori").textContent = formatoIntero(home.giocatori, linguaCorrente());
  $("#n-campionati").textContent = formatoIntero(home.campionati, linguaCorrente());
  $("#n-stagioni").textContent = formatoIntero(home.stagioni, linguaCorrente());
  $("#n-spearman").textContent = decimale(home.spearman_test[0], l);   // correlazione di Spearman (non una percentuale)
  const v = home.verifica;
  $("details.metodo").hidden = !v;                    // dati vecchi senza "verifica": niente elenco vuoto
  if (v) disegnaMetodo({ n: formatoIntero(v.previsioni, l), g: formatoIntero(v.giocatori, l), da: v.da, a: v.a,
    base: decimale(v.spearman_base, l) });
  const b = home.backtest;
  $("#bt-titolo").textContent = t("home.bt_titolo").replace("{da}", b.stagione_dati).replace("{a}", b.stagione_reale);
  $("#bt-guadagno").textContent = formatoMilioni(b.guadagno_reale, l);
  $("#bt-casuale").textContent = formatoMilioni(b.guadagno_casuale, l);
  $("#bt-cresciuti").textContent = `${b.cresciuti} / ${b.giocatori.length}`;
  const vb = { n: b.giocatori.length, candidati: formatoIntero(b.candidati, l), da: b.stagione_dati, a: b.stagione_reale,
    anno_da: annoFine(b.stagione_dati), anno_a: annoFine(b.stagione_reale) };
  [1, 2, 3].forEach(i => { $(`#bt-metodo-${i}`).textContent = riempi(t(`home.bt_metodo_${i}`), vb); });
  $("#bt-tabella tbody").replaceChildren(...b.giocatori.map(g => {
    const tr = document.createElement("tr");
    [g.nome, g.club, g.eta, formatoMilioni(g.valore, l), formatoMilioni(g.previsto, l), formatoMilioni(g.reale, l)].forEach((c, j) => {
      const td = document.createElement("td");
      td.textContent = c;
      if (j >= 3) td.className = "num";
      if (j === 5 && g.reale !== null) td.classList.add(g.reale >= g.valore ? "su" : "giu");
      tr.appendChild(td);
    });
    return tr;
  }));
  document.dispatchEvent(new Event("home-pronta"));   // avvisa js/filo.js: numeri e tabella scritti, le misure sono cambiate
}

async function avvia() {
  animazioni();
  await avviaLingua();
  caricaJSON(`dati/schede/${ESEMPIO}.json`).then(g => { esempio = g; disegnaEsempio(); quandoCambiaLingua(disegnaEsempio); }).catch(() => {});
  try {
    home = await caricaJSON("dati/home.json");
  } catch {
    document.querySelectorAll("[data-dati-home]").forEach(s => { s.hidden = true; });   // le sezioni con numeri spariscono
    const avviso = $("#errore-home");
    if (avviso) avviso.hidden = false;       // al loro posto un avviso (tradotto da data-testo)
    return;
  }
  disegna();
  quandoCambiaLingua(disegna);
}

avvia();
