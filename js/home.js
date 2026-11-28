// Home: numeri chiave e backtest da dati/home.json; comparsa delle sezioni (l'apertura e' in js/apertura.js).
import { avviaLingua, t, linguaCorrente, quandoCambiaLingua } from "./lingua.js";
import { caricaJSON } from "./dati.js";
import { formatoMilioni, formatoIntero } from "./logica.js";

const $ = s => document.querySelector(s);
let home = null;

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
  const rho = home.spearman_test[0];
  $("#n-spearman").textContent = `${Math.round(rho * 100)}%`;    // Spearman 0,90 mostrato come "90%" (spiegato sotto)
  document.querySelector('[data-testo="home.n_spearman"]').textContent =
    t("home.n_spearman").replace("{s}", rho.toFixed(2).replace(".", l === "it" ? "," : "."));
  const b = home.backtest;
  $("#bt-titolo").textContent = t("home.bt_titolo").replace("{da}", b.stagione_dati).replace("{a}", b.stagione_reale);
  $("#bt-guadagno").textContent = formatoMilioni(b.guadagno_reale, l);
  $("#bt-casuale").textContent = formatoMilioni(b.guadagno_casuale, l);
  $("#bt-cresciuti").textContent = `${b.cresciuti} / ${b.giocatori.length}`;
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
