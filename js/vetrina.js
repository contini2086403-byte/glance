// Giostra di previsioni della home (accanto al titolo; js/apertura.js la fa comparire nel quarto tempo).
// Una scheda per giocatore, con i numeri veri di dati/home.json ("vetrina": giovani fino a 21 anni con la crescita
// prevista piu' alta). Le schede stanno su un cerchio visto di lato e girano da sole verso destra: quella davanti
// e' grande e nitida, quelle dietro piu' piccole, piu' in alto e sfumate. Il cerchio rallenta un po' quando una
// scheda e' davanti, cosi' si fa in tempo a leggerla. Ogni volta che una scheda passa dietro prende il giocatore
// successivo della lista: cosi' arrivano sempre giocatori nuovi.
// Si ferma col mouse sopra (o col tasto Tab), quando non si vede e con "riduci animazioni" (resta ferma).
import { t, linguaCorrente, quandoCambiaLingua } from "./lingua.js";
import { formatoMilioni, formatoPercentuale, formatoIntervallo } from "./logica.js?v=3";

const N = 7;                                  // schede sul cerchio (meno se i giocatori sono pochi)
const DURATA_PASSO = 3.4;                     // secondi perche' il cerchio avanzi di una scheda
const ridotto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const limita = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// avanzamento dentro un passo (0..1) con una pausa morbida quando la scheda e' davanti (mai ferma del tutto)
const morbido = x => x - (0.42 * Math.sin(2 * Math.PI * x)) / (2 * Math.PI);

function el(tag, classe, testo) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (testo !== undefined) e.textContent = testo;
  return e;
}

// iniziali per il "ritratto": prima lettera del primo e dell'ultimo nome
const iniziali = nome => {
  const p = nome.trim().split(/\s+/);
  return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
};

function riempi(a, g) {
  const l = linguaCorrente();
  const ruolo = t(`ruoli_breve.${g.ruolo}`);
  a.href = `giocatore.html?id=${g.id}`;
  const testa = el("div", "carta-testa");
  const sx = el("div");
  sx.append(el("span", "carta-cresc", formatoPercentuale(g.cresc)), el("span", "carta-cresc-et", t("home.carta_cresc")),
    el("span", "carta-ruolo", ruolo === `ruoli_breve.${g.ruolo}` ? g.ruolo : ruolo));
  const eta = el("div", "carta-eta");
  eta.append(el("b", "", String(g.eta)), t("home.carta_anni"));
  testa.append(sx, eta);
  const dati = el("dl", "carta-dati");
  [["home.carta_oggi", formatoMilioni(g.valore, l), ""], ["home.carta_prev", formatoMilioni(g.prev, l), "forte"],
    ["home.carta_banda", formatoIntervallo(g.min, g.max, l), ""]].forEach(([k, v, c]) => {
    const riga = el("div", c);
    riga.append(el("dt", "", t(k)), el("dd", "", v));
    dati.append(riga);
  });
  a.replaceChildren(testa, el("div", "carta-sigla", iniziali(g.nome)), el("div", "carta-nome", g.nome), el("div", "carta-club", g.club), dati);
  a.setAttribute("aria-label", t("home.carta_aria").replace(/\{(\w+)\}/g, (tutto, k) => ({
    nome: g.nome, eta: g.eta, ruolo: t(`ruoli.${g.ruolo}`), club: g.club, oggi: formatoMilioni(g.valore, l),
    prev: formatoMilioni(g.prev, l), banda: formatoIntervallo(g.min, g.max, l), cresc: formatoPercentuale(g.cresc),
  })[k] ?? tutto));
}

export function avviaVetrina(box, giocatori) {
  if (!box || !giocatori || !giocatori.length) return false;
  const blocco = box.closest(".seq-blocco");
  let prossimo = 0;
  const schede = Array.from({ length: Math.min(N, giocatori.length) }, () => {
    const a = el("a", "carta");
    a.setAttribute("role", "listitem");
    box.append(a);
    const s = { a, g: giocatori[prossimo++ % giocatori.length], giro: null };
    riempi(a, s.g);
    return s;
  });
  const passo = (2 * Math.PI) / schede.length;           // angolo tra due schede

  let u = 0;                // quanti passi ha fatto il cerchio
  let fermo = false;        // mouse sopra o tasto Tab dentro
  let ultimo = null;

  function disponi() {
    const W = box.clientWidth;
    const fattore = limita(W / 460, 0.62, 1);            // schede piu' piccole se lo spazio e' poco
    const R = Math.min(250, W * 0.48);                    // raggio del cerchio (px)
    const fase = passo * (Math.floor(u) + morbido(u - Math.floor(u)));
    schede.forEach((s, i) => {
      const ang = fase - i * passo;                       // 0 = davanti; cresce: la scheda va verso destra
      const giro = Math.floor((ang + Math.PI) / (2 * Math.PI));
      if (s.giro !== null && giro !== s.giro) {           // e' appena passata dietro: giocatore nuovo
        s.g = giocatori[prossimo++ % giocatori.length];
        riempi(s.a, s.g);
      }
      s.giro = giro;
      const d = Math.cos(ang);                            // 1 davanti, -1 dietro
      const x = Math.sin(ang) * R;
      const y = -(1 - d) * 26 * fattore;                  // quelle dietro un po' piu' in alto: cerchio visto dall'alto
      const sc = (0.55 + 0.45 * Math.pow((d + 1) / 2, 2)) * fattore;   // davanti piena, ai lati ~0,88, dietro ~0,55
      s.a.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
      s.a.style.opacity = (0.12 + 0.88 * Math.pow((d + 1) / 2, 1.8)).toFixed(3);
      s.a.style.zIndex = String(Math.round(d * 100) + 100);
      const davanti = d > 0.8;
      s.a.tabIndex = davanti ? 0 : -1;                    // col tasto Tab si raggiunge solo quella davanti
      s.a.setAttribute("aria-hidden", davanti ? "false" : "true");
      s.a.style.pointerEvents = d > 0.4 ? "auto" : "none";
    });
  }

  function gira(ora) {
    const dt = ultimo === null ? 0 : Math.min(0.1, (ora - ultimo) / 1000);
    ultimo = ora;
    const visibile = !document.hidden && (!blocco || blocco.classList.contains("visibile"));
    if (!fermo && visibile) { u += dt / DURATA_PASSO; disponi(); }
    requestAnimationFrame(gira);
  }

  box.addEventListener("pointerenter", () => { fermo = true; });
  box.addEventListener("pointerleave", () => { fermo = false; });
  box.addEventListener("focusin", () => { fermo = true; });
  box.addEventListener("focusout", e => { if (!box.contains(e.relatedTarget)) fermo = false; });
  quandoCambiaLingua(() => schede.forEach(s => riempi(s.a, s.g)));
  window.addEventListener("resize", disponi);
  disponi();
  if (!ridotto) requestAnimationFrame(gira);
  return true;
}
