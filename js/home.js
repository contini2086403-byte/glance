// Home: numeri chiave, backtest, "come e' stato calcolato" e giostra di previsioni (js/vetrina.js) da dati/home.json;
// comparsa delle sezioni (l'apertura e' in js/apertura.js).
import { avviaLingua, t, linguaCorrente, quandoCambiaLingua } from "./lingua.js";
import { caricaJSON } from "./dati.js";
import { formatoMilioni, formatoIntero } from "./logica.js";
import { avviaVetrina } from "./vetrina.js?v=2";
import { disegnaCaso } from "./caso.js?v=2";

const $ = s => document.querySelector(s);
let home = null;
const riempi = (s, v) => s.replace(/\{(\w+)\}/g, (tutto, k) => (k in v ? v[k] : tutto));
const decimale = (x, l) => x.toFixed(2).replace(".", l === "it" ? "," : ".");
const annoFine = stagione => 2000 + Number(stagione.split("/")[1]);   // "24/25" -> 2025 (30 giugno 2025)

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
  const nGiocatori = home.giocatori_stagione ?? home.giocatori;      // tutti i giocatori del 25/26 nel dataset
  $("#n-giocatori").textContent = formatoIntero(nGiocatori, linguaCorrente());
  $("#n-campionati").textContent = formatoIntero(home.campionati, linguaCorrente());
  $("#n-stagioni").textContent = formatoIntero(home.stagioni, linguaCorrente());
  // numeri che contano nella prima schermata dell'apertura (js/apertura.js li anima fino a data-conta)
  [["#conta-giocatori", nGiocatori], ["#conta-campionati", home.campionati], ["#conta-stagioni", home.stagioni]].forEach(([id, v]) => {
    const b = $(id);
    if (b) { b.dataset.conta = v; b.textContent = formatoIntero(v, l); }
  });
  $("#n-spearman").textContent = `${Math.round(home.spearman_test[0] * 100)}%`;   // Spearman 0,90 mostrato come 90% (il metodo e' spiegato sotto)
  const v = home.verifica;
  $("details.metodo").hidden = !v;                    // dati vecchi senza "verifica": niente elenco vuoto
  if (v) disegnaMetodo({ n: formatoIntero(v.previsioni, l), g: formatoIntero(v.giocatori, l), da: v.da, a: v.a,
    base: decimale(v.spearman_base, l) });
  const b = home.backtest;
  $("#bt-titolo").textContent = t("home.bt_titolo").replace("{da}", b.stagione_dati).replace("{a}", b.stagione_reale);
  $("#bt-guadagno").textContent = formatoMilioni(b.guadagno_reale, l);
  $("#bt-casuale").textContent = formatoMilioni(b.guadagno_casuale, l);
  $("#bt-cresciuti").textContent = `${b.cresciuti} / ${b.giocatori.length}`;
  $("#bt-sintesi").textContent = riempi(t("home.bt_sintesi"),
    { reale: `+${formatoMilioni(b.guadagno_reale, l)}`, casuale: `+${formatoMilioni(b.guadagno_casuale, l)}` });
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
  disegnaCaso();                       // caso di studio Juventus: numeri fissi del documento, non serve home.json
  quandoCambiaLingua(disegnaCaso);
  try {
    home = await caricaJSON("dati/home.json");
  } catch {
    document.querySelectorAll("[data-dati-home]").forEach(s => { s.hidden = true; });   // le sezioni con numeri spariscono
    $(".vetrina-box").hidden = true;                                                     // e anche la giostra (senza dati)
    const avviso = $("#errore-home");
    if (avviso) avviso.hidden = false;       // al loro posto un avviso (tradotto da data-testo)
    return;
  }
  disegna();
  quandoCambiaLingua(disegna);
  // giostra di previsioni: senza dati (file vecchio) il riquadro sparisce
  if (!avviaVetrina($("#vetrina"), home.vetrina)) $(".vetrina-box").hidden = true;
}

avvia();
