// Grafici disegnati in SVG, senza librerie: manubri (Esplora), storico del valore, radar, barre dei motivi.
import { scalaLog, scalaLineare, dominioLog, taccheLog } from "./logica.js";

const NS = "http://www.w3.org/2000/svg";

export function el(nome, attributi = {}) {
  const e = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attributi)) e.setAttribute(k, v);
  return e;
}
function testo(x, y, s, attributi = {}) {
  const e = el("text", { x, y, ...attributi });
  e.textContent = s;
  return e;
}

// larghezza in px di un testo SVG già nella pagina; se il browser non la sa (contenitore nascosto) si stima
function misura(nodo) {
  try {
    const w = nodo.getComputedTextLength();
    if (w > 0) return w;
  } catch { /* nodo non disegnato: si usa la stima sotto */ }
  return nodo.textContent.length * Number(nodo.getAttribute("font-size") || 12) * 0.56;
}

// se il testo è più largo di "larghezza" lo accorcia e mette "…" (ricerca binaria sul numero di lettere)
function accorcia(nodo, s, larghezza) {
  nodo.textContent = s;
  if (misura(nodo) <= larghezza) return;
  let poche = 0, tante = s.length;
  while (poche < tante) {
    const m = Math.ceil((poche + tante) / 2);
    nodo.textContent = `${s.slice(0, m).trimEnd()}…`;
    if (misura(nodo) <= larghezza) poche = m; else tante = m - 1;
  }
  nodo.textContent = `${s.slice(0, poche).trimEnd()}…`;
}

// Grafico "a manubri" di Esplora: una riga per giocatore. Su una scala logaritmica in M€ comune a tutte le righe:
// cerchio vuoto bianco = valore di oggi, linea blu luminosa fino al punto blu pieno = valore previsto,
// barra blu trasparente dietro al punto = banda all'80% (da min a max). A destra la crescita in %.
// righe: [{ id, nome, oggi, previsto, min, max, crescita, testoCrescita, descrizione }]
// Le misure partono dalla larghezza vera del contenitore (1 unità SVG = 1 px), così il testo resta nitido
// e della grandezza giusta anche sul telefono: chi lo usa lo ridisegna quando la larghezza cambia (js/esplora.js).
export function graficoManubri(contenitore, righe, { formatoTacca, titoloAsse, intestazioneNome, intestazioneCrescita, descrizione, testoVuoto }) {
  if (righe.length === 0) {
    const p = document.createElement("p");
    p.className = "nota grafico-vuoto";
    p.textContent = testoVuoto;
    contenitore.replaceChildren(p);
    return;
  }
  const W = Math.round(contenitore.clientWidth) || 920;
  const stretto = W < 560;                                   // telefono: colonne e caratteri più piccoli
  const R = stretto ? 28 : 30;                               // altezza di una riga
  const colNome = stretto ? 110 : Math.round(Math.min(230, Math.max(150, W * 0.22)));
  const colCresc = stretto ? 50 : 72;
  const spazio = stretto ? 8 : 16;
  const fNome = stretto ? 12 : 13.5, fPiccolo = stretto ? 10 : 11;
  const alto = 28, basso = 50;                               // spazio per le tacche in alto e tacche + titolo in basso
  const fine = alto + righe.length * R;                      // dove finisce l'ultima riga
  const H = fine + basso;
  const x0 = colNome + spazio + 8, x1 = W - colCresc - spazio - 8;   // +8: i pallini non toccano i bordi della zona

  const [minimo, massimo] = dominioLog(righe.flatMap(r => [r.oggi, r.previsto, r.min, r.max]));
  // lo zero (banda bassa tagliata a 0) e i valori fuori scala finiscono sul bordo della zona del grafico
  const X = v => scalaLog(Math.min(Math.max(v || 0, minimo), massimo), minimo, massimo, x0, x1);
  const c = v => typeof v === "number";

  const svg = el("svg", { class: "manubri", width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": descrizione });
  contenitore.replaceChildren(svg);

  // --- sfondo: separatori delle righe, linee verticali delle tacche, intestazioni (solo decorazione per i lettori di schermo)
  const sfondo = el("g", { "aria-hidden": "true" });
  svg.appendChild(sfondo);
  for (let i = 0; i <= righe.length; i++) {
    sfondo.appendChild(el("line", { x1: 0, x2: W, y1: alto + i * R, y2: alto + i * R, stroke: i === 0 || i === righe.length ? "#2A3352" : "#1B2440" }));
  }
  const stileIntestazione = { "font-size": fPiccolo, fill: "#8E99B3", "letter-spacing": "0.06em", "font-weight": 500 };
  const nomeTesta = sfondo.appendChild(testo(8, 17, intestazioneNome.toUpperCase(), stileIntestazione));
  const crescTesta = sfondo.appendChild(testo(W - 8, 17, intestazioneCrescita.toUpperCase(), { ...stileIntestazione, "text-anchor": "end" }));

  const tacche = taccheLog(minimo, massimo, Math.max(1, Math.floor((x1 - x0) / (stretto ? 44 : 58)) + 1));
  tacche.forEach(v => sfondo.appendChild(el("line", { x1: X(v), x2: X(v), y1: alto, y2: fine, stroke: "#1B2440" })));
  // etichette delle tacche: centrate sulla linea ma dentro i limiti [sinistra, destra]; quelle che si toccherebbero si saltano
  const etichette = (y, sinistra, destra) => {
    let ultimaFine = -Infinity;
    tacche.forEach(v => {
      const et = sfondo.appendChild(testo(0, y, formatoTacca(v), { "font-size": fPiccolo, fill: "#8E99B3" }));
      const w = misura(et);
      const x = Math.min(Math.max(X(v) - w / 2, sinistra), destra - w);
      if (x < ultimaFine + 8 || x < sinistra - 0.5) { et.remove(); return; }
      et.setAttribute("x", x);
      ultimaFine = x + w;
    });
  };
  etichette(17, Math.max(x0 - 8, 8 + misura(nomeTesta) + 10), Math.min(x1 + 8, W - 8 - misura(crescTesta) - 10));
  etichette(fine + 18, x0 - 8, x1 + 8);
  const titolo = sfondo.appendChild(testo(0, H - 8, titoloAsse, { "font-size": fPiccolo, fill: "#8E99B3" }));
  const wTitolo = misura(titolo);
  titolo.setAttribute("x", Math.max(0, Math.min((x0 + x1) / 2 - wTitolo / 2, W - wTitolo)));

  // --- una riga per giocatore: tutta la riga è un link alla sua scheda (raggiungibile col tasto Tab)
  righe.forEach((r, i) => {
    const y = alto + i * R, cy = y + R / 2;
    const a = el("a", { href: `giocatore.html?id=${encodeURIComponent(r.id)}`, class: "riga", "aria-label": r.descrizione });
    const suggerimento = el("title");
    suggerimento.textContent = r.descrizione;               // il riquadro che compare tenendo il mouse fermo sulla riga
    a.appendChild(suggerimento);
    a.appendChild(el("rect", { class: "sfondo-riga", x: 0, y: y + 1, width: W, height: R - 2, rx: 6 }));
    if (c(r.max)) {
      const xa = X(r.min), xb = X(r.max);
      a.appendChild(el("rect", { x: xa, y: cy - 3.5, width: Math.max(2, xb - xa), height: 7, rx: 3.5, fill: "#2F6BFF", "fill-opacity": 0.45, stroke: "#5B8CFF", "stroke-opacity": 0.6 }));
    }
    if (c(r.previsto)) {
      // la "luce": una linea larga e trasparente sotto quella sottile
      a.appendChild(el("line", { x1: X(r.oggi), x2: X(r.previsto), y1: cy, y2: cy, stroke: "#2F6BFF", "stroke-width": 7, "stroke-opacity": 0.3, "stroke-linecap": "round" }));
      a.appendChild(el("line", { x1: X(r.oggi), x2: X(r.previsto), y1: cy, y2: cy, stroke: "#5B8CFF", "stroke-width": 2 }));
    }
    a.appendChild(el("circle", { cx: X(r.oggi), cy, r: 4.5, fill: "#0A1228", stroke: "#F2F5FA", "stroke-width": 1.6 }));
    if (c(r.previsto)) {
      a.appendChild(el("circle", { cx: X(r.previsto), cy, r: 8, fill: "#2F6BFF", "fill-opacity": 0.28 }));
      a.appendChild(el("circle", { cx: X(r.previsto), cy, r: 4.5, fill: "#5B8CFF" }));
    }
    const nome = testo(8, cy + fNome * 0.36, r.nome, { class: "nome", "font-size": fNome, "font-weight": 500 });
    a.appendChild(nome);
    a.appendChild(testo(W - 8, cy + fNome * 0.36, r.testoCrescita, {
      class: "cresc", "font-size": fNome - 0.5, "font-weight": 600, "text-anchor": "end", fill: r.crescita >= 0 ? "#32D583" : "#FF5A5F" }));
    svg.appendChild(a);
    accorcia(nome, r.nome, colNome - 8 - 6);               // va misurato quando è già nella pagina
  });
}

// storico: [{stagione, valore}], previsioni: [{stagione, prev, min, max}]
export function graficoStorico(contenitore, storico, previsioni, { formatoY, etichetta }) {
  const W = 460, H = 220, m = { s: 56, d: 16, a: 16, b: 32 };
  const stagioni = [...storico.map(s => s.stagione), ...previsioni.map(p => p.stagione)];
  const valori = [...storico.map(s => s.valore), ...previsioni.map(p => p.max)].filter(v => v !== null);
  const yMax = Math.max(0.1, ...valori) * 1.1;
  const X = i => scalaLineare(i, 0, Math.max(1, stagioni.length - 1), m.s, W - m.d);
  const Y = v => scalaLineare(v, 0, yMax, H - m.b, m.a);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": etichetta });
  for (let i = 0; i <= 3; i++) {
    const v = (i * yMax) / 3;
    svg.appendChild(el("line", { x1: m.s, y1: Y(v), x2: W - m.d, y2: Y(v), stroke: "#1B2440" }));
    svg.appendChild(testo(m.s - 6, Y(v) + 4, formatoY(v), { "font-size": 10, fill: "#8E99B3", "text-anchor": "end" }));
  }
  const n = storico.length;
  // etichette: prima stagione, una ogni 3, ultima dello storico e ultima prevista; si salta chi è a meno di 36px dalla precedente
  let ultimaX = -Infinity;
  stagioni.forEach((s, i) => {
    const scelta = i === 0 || i % 3 === 0 || i === n - 1 || i === stagioni.length - 1;
    if (!scelta || X(i) - ultimaX < 36) return;
    ultimaX = X(i);
    svg.appendChild(testo(X(i), H - 10, s, { "font-size": 10, fill: "#8E99B3", "text-anchor": "middle" }));
  });
  if (n && previsioni.length) {
    const inizio = `${X(n - 1)},${Y(storico[n - 1].valore)}`;
    const sopra = previsioni.map((p, j) => `${X(n + j)},${Y(p.max ?? p.prev)}`);
    const sotto = previsioni.map((p, j) => `${X(n + j)},${Y(p.min ?? p.prev)}`).reverse();
    svg.appendChild(el("polygon", { points: [inizio, ...sopra, ...sotto].join(" "), fill: "#2F6BFF", opacity: "0.22" }));
    const linea = [inizio, ...previsioni.map((p, j) => `${X(n + j)},${Y(p.prev)}`)].join(" ");
    svg.appendChild(el("polyline", { points: linea, fill: "none", stroke: "#5B8CFF", "stroke-width": 2.5, "stroke-dasharray": "6 5" }));
  }
  if (n) svg.appendChild(el("polyline", { points: storico.map((s, i) => `${X(i)},${Y(s.valore)}`).join(" "), fill: "none", stroke: "#F2F5FA", "stroke-width": 2 }));
  if (n) {   // un punto sull'ultimo valore storico (con una sola stagione è l'unico segno visibile)
    const u = storico[n - 1];
    if (u.valore !== null && u.valore !== undefined) svg.appendChild(el("circle", { cx: X(n - 1), cy: Y(u.valore), r: 4, fill: "#F2F5FA" }));
  }
  contenitore.replaceChildren(svg);
}

// voci: [{etichetta, percentile 0-1}]
export function graficoRadar(contenitore, voci) {
  const W = 560, H = 300, cx = 280, cy = 150, R = 95, n = voci.length;
  const punto = (i, r) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img",
    "aria-label": voci.map(v => `${v.etichetta} ${Math.round(v.percentile * 100)}`).join(", ") });
  [0.25, 0.5, 0.75, 1].forEach(f => svg.appendChild(el("polygon", { points: voci.map((_, i) => punto(i, R * f).join(",")).join(" "), fill: "none", stroke: "#1B2440" })));
  svg.appendChild(el("polygon", { points: voci.map((v, i) => punto(i, R * v.percentile).join(",")).join(" "), fill: "#2F6BFF", "fill-opacity": "0.25", stroke: "#5B8CFF", "stroke-width": 2 }));
  voci.forEach((v, i) => {
    const [x, y] = punto(i, R + 18);
    const ancora = x < cx - 5 ? "end" : x > cx + 5 ? "start" : "middle";
    svg.appendChild(testo(x, y + 4, `${v.etichetta} ${Math.round(v.percentile * 100)}`, { "font-size": 10, fill: "#C8D2E6", "text-anchor": ancora }));
  });
  contenitore.replaceChildren(svg);
}

// motivi: [{feature, effetto}] (effetto > 0 spinge in su)
export function barreMotivi(contenitore, motivi, nomeFeature, testoSu, testoGiu) {
  const massimo = Math.max(1e-9, ...motivi.map(m => Math.abs(m.effetto)));
  contenitore.replaceChildren(...motivi.map(m => {
    const riga = document.createElement("div");
    riga.className = "motivo";
    riga.title = m.effetto > 0 ? testoSu : testoGiu;
    const barra = document.createElement("i");
    barra.className = m.effetto > 0 ? "su" : "giu";
    barra.style.width = `${Math.max(6, Math.round((Math.abs(m.effetto) / massimo) * 140))}px`;
    const s = document.createElement("span");
    s.textContent = `${m.effetto > 0 ? "↑" : "↓"} ${nomeFeature(m.feature)}`;
    riga.append(barra, s);
    return riga;
  }));
}
