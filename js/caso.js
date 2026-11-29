// Caso di studio "Juventus 2024/25" (valutazione economica fatta da un membro del gruppo, case study 01):
// i numeri sono quelli del documento, in milioni di euro (non vengono dal dataset del sito).
// Disegna i due grafici (SVG) e la tabella degli scambi; passando sopra un punto o una barra compare il dettaglio.
//   1) "Valore dei tre giocatori": due linee dal 23/24 al 25/26 (acquisti reali 155 -> 70, alternative 143 -> 270)
//   2) "Guadagno o perdita di ogni acquisto": barre che partono da zero, a sinistra le perdite, a destra i guadagni
// Colori (validati sul fondo dei pannelli #0A1228): grigio = acquisti reali (contesto), blu = alternative Glance.
import { t, linguaCorrente } from "./lingua.js";

export const CASO = {
  portafoglio: { storico: [155, 70], glance: [143, 270], stagioni: ["23/24", "25/26"] },
  scambi: [
    { storico: { nome: "Koopmeiners", iniziale: 50, previsto: 38.56, osservato: 14 },
      glance: { nome: "Sandro Tonali", iniziale: 38, previsto: 51.08, osservato: 80 } },
    { storico: { nome: "Douglas Luiz", iniziale: 70, previsto: 50.81, osservato: 18 },
      glance: { nome: "Enzo Fernández", iniziale: 75, previsto: 86.19, osservato: 90 } },
    { storico: { nome: "Thuram", iniziale: 35, previsto: 32.97, osservato: 38 },
      glance: { nome: "Fermín López", iniziale: 30, previsto: 62.4, osservato: 100 } },
  ],
};

const COLORE = { storico: "#5C6680", glance: "#4F86FF" };
const FONDO = "#0A1228";                                   // fondo dei pannelli: anello attorno ai punti
const NS = "http://www.w3.org/2000/svg";
const $ = s => document.querySelector(s);

function svg(tag, attr = {}, testo) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v);
  if (testo !== undefined) e.textContent = testo;
  return e;
}
const numero = v => new Intl.NumberFormat(linguaCorrente(), { maximumFractionDigits: 2 }).format(v);
const segno = v => (v > 0 ? "+" : v < 0 ? "−" : "") + numero(Math.abs(v));          // "−36", "+42"
const milioni = v => (linguaCorrente() === "it" ? `${numero(v)} M€` : `€${numero(v)}M`);

// dettaglio al passaggio del mouse: un solo riquadro per grafico, segue il puntatore
function conDettaglio(box) {
  if (box._tip) { box._tip.hidden = true; box.append(box._tip); return; }   // ridisegnato (lingua): stesso riquadro
  const tip = document.createElement("div");
  tip.className = "caso-tip";
  tip.hidden = true;
  box._tip = tip;
  box.append(tip);
  box.addEventListener("pointermove", e => {
    const m = e.target.closest("[data-tip]");
    if (!m) { tip.hidden = true; return; }
    tip.textContent = m.dataset.tip;
    tip.hidden = false;
    const r = box.getBoundingClientRect();
    const x = Math.min(e.clientX - r.left + 12, r.width - tip.offsetWidth - 4);
    tip.style.transform = `translate(${Math.max(4, x)}px, ${e.clientY - r.top - tip.offsetHeight - 10}px)`;
  });
  box.addEventListener("pointerleave", () => { tip.hidden = true; });
}

// 1) due linee: valore complessivo dei tre giocatori all'inizio e due anni dopo
// larghezza del disegno: piu' stretta sul telefono, cosi' le scritte (che scalano con il disegno) restano leggibili
const larghezza = box => (box.clientWidth && box.clientWidth < 420 ? 330 : 440);

function grafico1(box) {
  const W = larghezza(box), H = 270, sx = 64, dx = W - 150, alto = 18, basso = H - 36, MAX = 300;
  const y = v => basso - (v / MAX) * (basso - alto);
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": t("home.caso_g1_aria") });
  for (const v of [0, 100, 200, 300]) {                   // griglia sottile e tacche
    s.append(svg("line", { x1: 44, x2: dx + 14, y1: y(v), y2: y(v), class: v === 0 ? "base" : "griglia" }),
      svg("text", { x: 38, y: y(v) + 4, class: "tacca", "text-anchor": "end" }, String(v)));
  }
  const { stagioni } = CASO.portafoglio;
  [sx, dx].forEach((x, i) => s.append(svg("text", { x, y: H - 12, class: "tacca", "text-anchor": "middle" }, stagioni[i])));
  for (const chi of ["storico", "glance"]) {
    const [a, b] = CASO.portafoglio[chi];
    const nome = t(chi === "storico" ? "home.caso_storico" : "home.caso_glance");
    s.append(svg("line", { x1: sx, y1: y(a), x2: dx, y2: y(b), stroke: COLORE[chi], "stroke-width": 2, "stroke-linecap": "round" }));
    [[sx, a, 0], [dx, b, 1]].forEach(([x, v, i]) => {
      const g = svg("g", { "data-tip": `${nome}, ${stagioni[i]}: ${milioni(v)}` });
      g.append(svg("circle", { cx: x, cy: y(v), r: 14, fill: "transparent" }),           // zona di passaggio piu' grande del punto
        svg("circle", { cx: x, cy: y(v), r: 5, fill: COLORE[chi], stroke: FONDO, "stroke-width": 2 }));
      s.append(g);
    });
    // valori a sinistra (155 sopra, 143 sotto: sono vicini) e a destra con la variazione
    s.append(svg("text", { x: sx - 12, y: y(a) + (chi === "storico" ? -6 : 14), class: "valore", "text-anchor": "end" }, numero(a)));
    s.append(svg("text", { x: dx + 14, y: y(b) + 5, class: "valore" }, milioni(b)));
    s.append(svg("text", { x: dx + 14, y: y(b) + 22, class: "nota-svg" }, `${segno(b - a)} M€`));
  }
  box.replaceChildren(s);
  conDettaglio(box);
}

// barra orizzontale che parte da zero: angoli tondi (4 px) solo dalla parte del valore
function barra(x0, x1, yb, h, colore) {
  const r = Math.min(4, Math.abs(x1 - x0), h / 2), v = x1 >= x0 ? 1 : -1;
  const xe = x1 - v * r;
  return svg("path", { fill: colore,
    d: `M${x0} ${yb} H${xe} Q${x1} ${yb} ${x1} ${yb + r} V${yb + h - r} Q${x1} ${yb + h} ${xe} ${yb + h} H${x0} Z` });
}

// 2) per ogni scambio: barra dell'acquisto reale e dell'alternativa, da zero (perdita a sinistra, guadagno a destra)
function grafico2(box) {
  const W = larghezza(box), gutter = W < 400 ? 112 : 124, x0p = gutter + 8, x1p = W - 14, D = 80, h = 15, gap = 2, gruppo = 26, alto = 10;
  const zero = x0p + (x1p - x0p) / 2;
  const x = v => zero + (v / D) * ((x1p - x0p) / 2);
  const H = alto + CASO.scambi.length * (2 * h + gap) + (CASO.scambi.length - 1) * gruppo + 38;
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": t("home.caso_g2_aria") });
  const fondo = H - 30;
  for (const v of [-50, 50]) s.append(svg("line", { x1: x(v), x2: x(v), y1: alto - 4, y2: fondo, class: "griglia" }));
  for (const v of [-50, 0, 50]) s.append(svg("text", { x: x(v), y: H - 10, class: "tacca", "text-anchor": "middle" }, segno(v)));
  CASO.scambi.forEach((c, i) => {
    const y0 = alto + i * (2 * h + gap + gruppo);
    [["storico", c.storico, y0], ["glance", c.glance, y0 + h + gap]].forEach(([chi, g, yb]) => {
      const saldo = g.osservato - g.iniziale;
      const grp = svg("g", { "data-tip": `${g.nome}: ${milioni(g.iniziale)} → ${milioni(g.osservato)} (${segno(saldo)})` });
      grp.append(svg("rect", { x: gutter, y: yb - 2, width: W - gutter, height: h + 4, fill: "transparent" }),   // zona di passaggio
        barra(zero, x(saldo), yb, h, COLORE[chi]));
      s.append(grp);
      s.append(svg("text", { x: gutter - 6, y: yb + h - 3, class: chi === "glance" ? "nome forte" : "nome", "text-anchor": "end" }, g.nome));
      const fuori = saldo >= 0 ? 6 : -6;
      s.append(svg("text", { x: x(saldo) + fuori, y: yb + h - 3, class: "valore", "text-anchor": saldo >= 0 ? "start" : "end" }, segno(saldo)));
    });
  });
  s.append(svg("line", { x1: zero, x2: zero, y1: alto - 6, y2: fondo, class: "base" }));   // lo zero, sopra le barre
  box.replaceChildren(s);
  conDettaglio(box);
}

function tabella() {
  const corpo = $("#caso-tabella tbody");
  if (!corpo) return;
  corpo.replaceChildren(...CASO.scambi.flatMap(c => [["storico", c.storico], ["glance", c.glance]].map(([chi, g]) => {
    const tr = document.createElement("tr");
    if (chi === "glance") tr.className = "alternativa";
    const saldo = g.osservato - g.iniziale;
    [g.nome, numero(g.iniziale), numero(g.previsto), numero(g.osservato), segno(saldo)].forEach((v, j) => {
      const td = document.createElement("td");
      td.textContent = v;
      if (j > 0) td.className = "num";
      if (j === 4) td.classList.add(saldo >= 0 ? "su" : "giu");
      tr.append(td);
    });
    return tr;
  })));
}

let misura = null;
export function disegnaCaso() {
  const a = $("#caso-portafoglio"), b = $("#caso-scambi");
  if (a) grafico1(a);
  if (b) grafico2(b);
  tabella();
  misura = a ? larghezza(a) : null;
}
// se cambia la larghezza (telefono girato, finestra) e serve l'altra versione del disegno, si ridisegna;
// anche all'apertura della tendina, perche' finche' e' chiusa i riquadri non hanno larghezza
function controllaMisura() {
  const a = $("#caso-portafoglio");
  if (a && a.clientWidth && larghezza(a) !== misura) disegnaCaso();
}
window.addEventListener("resize", controllaMisura);
document.addEventListener("toggle", controllaMisura, true);
