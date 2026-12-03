// Filo luminoso della home: una linea blu sottile che "si disegna da sola" mentre si scorre la pagina
// (idea presa da dakshgajjar.com). Parte subito sotto l'apertura, attraversa le sezioni e accanto ad
// alcune fa un disegno: un campo da calcio e un gol (Il problema), una lampadina e un cerchietto per ognuno dei
// 4 passi (Come funziona), una curva che sale con la freccia e il contorno delle due prove (Risultati),
// la timeline con l'esplosione finale (Prossimi passi). Finisce sulla scheda "Esplora i giocatori" (Chi siamo), che si accende.
//
// Come funziona, in breve:
// 1. ricostruisci() misura dove stanno sezioni, titoli e liste e costruisce il percorso con l'oggetto
//    Penna. Mentre "disegna", la penna scrive il comando SVG (attributo d del <path>) e si segna anche
//    una lista di punti (uno ogni ~3 px) con la lunghezza di filo percorsa fino a li'.
// 2. Per ogni punto si calcola a quale scorrimento deve comparire (array "chiave", sempre crescente).
// 3. A ogni scorrimento (al massimo una volta per fotogramma) si cerca nella lista quanta parte del filo
//    mostrare e la si "scopre" con stroke-dasharray / stroke-dashoffset: un tratteggio fatto di un solo
//    trattino, lungo quanto la parte gia' disegnata.
// Durante lo scorrimento non si misura niente nella pagina: solo conti sugli array (veloce).
//
// Alcuni pezzi dei disegni (meta' della lampadina, i raggi, gli assi, i rami del bivio...) sono "rami":
// piccoli percorsi a parte che partono quando il filo principale arriva in un certo punto e crescono
// insieme a lui. Il filo principale invece e' un unico tratto continuo, senza mai staccare la penna.
import { quandoCambiaLingua } from "./lingua.js";

const NS = "http://www.w3.org/2000/svg";
const ALTEZZA_PUNTA = 0.6;   // la punta del filo sta al 60% dell'altezza dello schermo
const LENTEZZA = 0.32;       // nei tratti che non scendono (disegni, righe orizzontali): px di scorrimento per px di filo
const SCIA = 240;            // gli ultimi 240 px dietro la punta sono piu' luminosi...
const PUNTA = 70;            // ...e gli ultimi 70 quasi bianchi
const PASSO = 3;             // distanza massima tra due punti della lista (px)

const main = document.getElementById("contenuto");
const ridotto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const limita = (v, a, b) => Math.min(b, Math.max(a, v));
const tondo = v => Math.round(v * 100) / 100;
const rad = g => g * Math.PI / 180;

// ---------------------------------------------------------------------------------------------------
// La penna: disegna linee, curve e archi; scrive il "d" del <path> e la lista di punti (px, py, pl).
// Gli angoli degli archi sono in gradi, misurati come in SVG: 0 = destra, 90 = giu', -90 = su.
// ---------------------------------------------------------------------------------------------------
class Penna {
  constructor(x, y) {
    this.d = `M${tondo(x)} ${tondo(y)}`;
    this.x = x; this.y = y;
    this.px = [x]; this.py = [y]; this.pl = [0];
    this.lunghezza = 0;
  }

  // aggiunge un punto alla lista (il disegno lo scrivono linea/curva/arco)
  punto(x, y) {
    const l = Math.hypot(x - this.x, y - this.y);
    if (l < 0.001) return;
    this.lunghezza += l;
    this.px.push(x); this.py.push(y); this.pl.push(this.lunghezza);
    this.x = x; this.y = y;
  }

  linea(x, y) {
    const x0 = this.x, y0 = this.y, l = Math.hypot(x - x0, y - y0);
    if (l < 0.05) return this;
    this.d += ` L${tondo(x)} ${tondo(y)}`;
    const n = Math.ceil(l / PASSO);
    for (let i = 1; i <= n; i++) this.punto(x0 + (x - x0) * i / n, y0 + (y - y0) * i / n);
    return this;
  }

  // curva di Bezier cubica: (ax, ay) e (bx, by) sono i due punti di controllo
  curva(ax, ay, bx, by, x, y) {
    const x0 = this.x, y0 = this.y;
    this.d += ` C${tondo(ax)} ${tondo(ay)} ${tondo(bx)} ${tondo(by)} ${tondo(x)} ${tondo(y)}`;
    const stima = Math.hypot(ax - x0, ay - y0) + Math.hypot(bx - ax, by - ay) + Math.hypot(x - bx, y - by);
    const n = Math.max(4, Math.ceil(stima / 2));
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      this.punto(a * x0 + b * ax + c * bx + d * x, a * y0 + b * ay + c * by + d * y);
    }
    return this;
  }

  // arco di cerchio con centro (cx, cy) e raggio r, dall'angolo da all'angolo a (anche oltre 360 gradi)
  arco(cx, cy, r, da, a) {
    const x0 = cx + r * Math.cos(rad(da)), y0 = cy + r * Math.sin(rad(da));
    if (Math.hypot(x0 - this.x, y0 - this.y) > 0.5) this.linea(x0, y0);
    const verso = a > da ? 1 : -1;
    let g = da;
    while (g !== a) {
      const h = verso > 0 ? Math.min(g + 90, a) : Math.max(g - 90, a);   // a pezzi di 90 gradi al massimo
      const fx = cx + r * Math.cos(rad(h)), fy = cy + r * Math.sin(rad(h));
      this.d += ` A${tondo(r)} ${tondo(r)} 0 0 ${verso > 0 ? 1 : 0} ${tondo(fx)} ${tondo(fy)}`;
      const n = Math.max(3, Math.ceil(r * rad(Math.abs(h - g)) / 1.5));
      for (let i = 1; i <= n; i++) {
        const k = rad(g + (h - g) * i / n);
        this.punto(cx + r * Math.cos(k), cy + r * Math.sin(k));
      }
      g = h;
    }
    return this;
  }

  // curva a "S" verso il basso: parte e arriva in verticale (se x non cambia e' una linea dritta)
  scendi(x, y) {
    if (Math.abs(x - this.x) < 0.5) return this.linea(x, y);
    const h = Math.max(y - this.y, 1);
    return this.curva(this.x, this.y + h / 2, x, y - h / 2, x, y);
  }
}

// un ramo parte dal punto (x, y) quando il filo principale ha percorso la lunghezza attuale
// (velocita: quanti px cresce il ramo per ogni px del filo principale; 1 = insieme a lui)
function nuovoRamo(rami, p, x = p.x, y = p.y, velocita = 1) {
  const r = new Penna(x, y);
  rami.push({ penna: r, inizio: p.lunghezza, velocita });
  return r;
}

// ---------------------------------------------------------------------------------------------------
// I disegni. Ognuno ha misure "proprie" (unita') e una scala s; la penna deve gia' trovarsi nel punto
// d'ingresso del disegno.
// ---------------------------------------------------------------------------------------------------

// Campo da calcio visto dall'alto (105 x 68 m). Si entra a meta' della linea laterale in alto e si esce
// a meta' di quella in basso, senza mai staccare la penna: qualche tratto viene ripassato (non si vede,
// e' lo stesso percorso).
function campo(p, sx, sy, larghezza) {
  const s = larghezza / 105;
  const L = (x, y) => p.linea(sx + x * s, sy + y * s);
  const A = (cx, cy, r, da, a) => p.arco(sx + cx * s, sy + cy * s, r * s, da, a);
  const dy = Math.sqrt(9.15 ** 2 - 5.5 ** 2);            // dove la lunetta tocca l'area di rigore
  const ang = Math.atan2(dy, 5.5) * 180 / Math.PI;        // ~53 gradi
  // meta' campo: g = x della linea di porta (0 o 105), v = verso il centro del campo (+1 o -1)
  const lato = (g, v) => {
    const X = m => g + v * m;                              // m metri dalla linea di porta verso il centro
    L(g, 13.84); L(X(16.5), 13.84); L(X(16.5), 34 + dy);   // area di rigore: lato in alto e lato lungo
    if (v < 0) A(X(11), 34, 9.15, 180 - ang, 180 + ang);   // lunetta (centro sul dischetto, a 11 m)
    else A(X(11), 34, 9.15, ang, -ang);
    L(X(16.5), 54.16); L(g, 54.16);                         // resto dell'area di rigore
    L(g, 43.16); L(X(5.5), 43.16); L(X(5.5), 24.84); L(g, 24.84);   // area piccola
    L(g, 13.84); L(g, 68);                                  // linea di porta fino all'angolo in basso
  };
  L(105, 0); lato(105, -1); L(52.5, 68);                     // meta' destra
  L(52.5, 43.15); A(52.5, 34, 9.15, 90, 450); L(52.5, 0);    // cerchio di centrocampo e linea di meta' campo
  L(0, 0); lato(0, 1); L(52.5, 68);                          // meta' sinistra: si esce in basso al centro
}

// Gol (unita': 120 x 88). Porta vista di fronte e un po' in prospettiva: pali e traversa "spessi" (un
// contorno chiuso), dietro la rete con il suo telaio piu' piccolo e i fili che danno profondita'.
// La penna entra in alto a sinistra e fa un tiro a giro che finisce sotto l'incrocio dei pali a destra;
// la porta e' un ramo che parte insieme al tiro. Quando la palla (un cerchietto) tocca la rete partono
// i fili della rete e qualche raggio di luce; poi la penna scende dentro la rete ed esce in basso.
function gol(p, rami, sx, sy, larghezza) {
  const s = larghezza / 120;
  const P = (x, y) => [sx + x * s, sy + y * s];
  nuovoRamo(rami, p, ...P(0, 78)).linea(...P(120, 78));                                  // linea del terreno
  nuovoRamo(rami, p, ...P(12, 78)).linea(...P(12, 18)).linea(...P(108, 18)).linea(...P(108, 78))
    .linea(...P(104, 78)).linea(...P(104, 22)).linea(...P(16, 22)).linea(...P(16, 78));  // pali e traversa spessi
  p.curva(...P(28, -8), ...P(78, -2), ...P(88, 30));                                     // il tiro a giro
  p.arco(...P(88, 35), 5 * s, -90, 270);                                                 // la palla in rete
  // rete: telaio di fondo (piu' piccolo e piu' in alto) e i fili che lo uniscono alla porta
  nuovoRamo(rami, p, ...P(16, 22)).linea(...P(28, 32)).linea(...P(92, 32)).linea(...P(104, 22));
  nuovoRamo(rami, p, ...P(28, 32)).linea(...P(28, 70)).linea(...P(16, 78));
  nuovoRamo(rami, p, ...P(92, 32)).linea(...P(92, 70)).linea(...P(104, 78));
  nuovoRamo(rami, p, ...P(28, 70)).linea(...P(92, 70));
  for (const x of [44, 60, 76]) nuovoRamo(rami, p, ...P(x, 32)).linea(...P(x, 70));      // fili della rete
  nuovoRamo(rami, p, ...P(28, 51)).linea(...P(92, 51));
  for (const g of [-150, -105, -60, -15]) {                                              // raggi di luce
    const c = Math.cos(rad(g)), n = Math.sin(rad(g));
    nuovoRamo(rami, p, ...P(88 + 9 * c, 35 + 9 * n)).linea(...P(88 + 17 * c, 35 + 17 * n));
  }
  p.linea(...P(88, 40)).linea(...P(88, 88));                                             // giu' dentro la rete
}

// Lampadina (unita': 100 x 130, cima del vetro in (50, 6)). La penna scende lungo la meta' sinistra
// del vetro, un ramo lungo la meta' destra: arrivano insieme al collo. Poi la penna fa la ghiera a
// zig-zag ed esce dal fondo. Filamento e raggi di luce sono altri rami.
function lampadina(p, rami, cx, alto, s) {
  const P = (x, y) => [cx + (x - 50) * s, alto + (y + 4.5) * s];
  const [ox, oy] = P(50, 46);                     // centro del vetro (cerchio di raggio 40)
  const r = 40 * s;
  nuovoRamo(rami, p).arco(ox, oy, r, -90, 45).curva(...P(71.21, 81.35), ...P(64, 90), ...P(64, 100));
  p.arco(ox, oy, r, -90, -225).curva(...P(28.79, 81.35), ...P(36, 90), ...P(36, 100));
  for (const g of [-150, -120, -60, -30]) {      // raggi di luce, quando il vetro e' finito
    const c = Math.cos(rad(g)), n = Math.sin(rad(g));
    nuovoRamo(rami, p, ...P(50 + 49 * c, 46 + 49 * n)).linea(...P(50 + 58 * c, 46 + 58 * n));
  }
  p.linea(...P(44, 100));
  nuovoRamo(rami, p).linea(...P(44, 66)).linea(...P(47, 60)).linea(...P(50, 66)).linea(...P(53, 60))
    .linea(...P(56, 66)).linea(...P(56, 100));   // filamento
  p.linea(...P(64, 100)).linea(...P(64, 107)).linea(...P(36, 107)).linea(...P(36, 114)).linea(...P(64, 114));
  p.curva(...P(64, 120), ...P(50, 120), ...P(50, 126));   // ultimo giro della ghiera: esce in basso al centro
}

// Curva di crescita (unita': 160 x 100). Il filo scende lungo l'asse verticale; dall'origine partono
// due rami: l'asse orizzontale e la curva che sale, con la punta di freccia.
function crescita(p, rami, sx, sy, larghezza) {
  const s = larghezza / 160;
  const P = (x, y) => [sx + x * s, sy + y * s];
  p.linea(...P(0, 100));
  nuovoRamo(rami, p).linea(...P(160, 100));
  const curva = nuovoRamo(rami, p).curva(...P(55, 98), ...P(85, 84), ...P(110, 60)).curva(...P(127.5, 43.2), ...P(142, 25), ...P(152, 10));
  // punta di freccia: due trattini di 11 unita', a +-28 gradi dalla direzione all'indietro della curva
  const lungo = Math.hypot(10, -15), ix = -10 / lungo, iy = 15 / lungo;
  const cima = P(152, 10);
  const barba = g => {
    const c = Math.cos(rad(g)), n = Math.sin(rad(g));
    return [cima[0] + (ix * c - iy * n) * 11 * s, cima[1] + (ix * n + iy * c) * 11 * s];
  };
  curva.linea(...barba(28)).linea(...cima).linea(...barba(-28));
}

// Contorno della scheda "Esplora" (3 px fuori dal bordo): si arriva a meta' del lato sinistro, si fa
// tutto il giro e la punta si ferma li'. La scheda copre il filo, quindi si vede solo il bagliore attorno.
function bordoScheda(p, scheda) {
  const c = pos(scheda), o = 3;
  const r = (parseFloat(getComputedStyle(scheda).borderTopLeftRadius) || 14) + o;
  const L = c.x - o, T = c.y - o, R = c.x + c.w + o, B = c.y + c.h + o, mezzo = c.y + c.h / 2;
  p.linea(p.x, Math.max(p.y, mezzo - 50)).scendi(L, mezzo)
    .linea(L, B - r).arco(L + r, B - r, r, 180, 90)
    .linea(R - r, B).arco(R - r, B - r, r, 90, 0)
    .linea(R, T + r).arco(R - r, T + r, r, 0, -90)
    .linea(L + r, T).arco(L + r, T + r, r, -90, -180)
    .linea(L, mezzo);
}

// ---------------------------------------------------------------------------------------------------
// Misure della pagina (solo dentro ricostruisci, mai durante lo scorrimento).
// Si usano offsetLeft/offsetTop, che ignorano le trasformazioni: cosi' le sezioni non ancora comparse
// (spostate di 32 px dall'animazione .rivela) vengono misurate nel posto dove finiranno.
// ---------------------------------------------------------------------------------------------------
let origineY = 0;   // y (dentro <main>) dell'inizio della prima sezione = y 0 del disegno

function pos(el) {
  let x = 0, y = 0;
  for (let e = el; e && e !== main; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
  return { x, y: y - origineY, w: el.offsetWidth, h: el.offsetHeight };
}

const visibile = el => !!el && el.offsetParent !== null;

// y del centro della prima riga di testo di un elemento
function primaRiga(el) {
  const cs = getComputedStyle(el);
  const riga = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.35;
  return pos(el).y + (parseFloat(cs.paddingTop) || 0) + riga / 2;
}

function misuraSezione(sez) {
  if (!visibile(sez)) return null;
  const contenuto = sez.querySelector(".contenuto");
  const ed = sez.querySelector(".editoriale");
  const et = ed && ed.querySelector(".etichetta");
  if (!contenuto || !et) return null;
  const r = pos(sez), c = pos(contenuto), e = pos(et), pe = pos(ed);
  const testo = et.lastElementChild ? pos(et.lastElementChild) : e;   // la scritta accanto al quadratino
  const col2el = ed.children[1] || et.nextElementSibling;                 // titolo o testo (colonna 2)
  const secondo = col2el ? pos(col2el) : pe;
  const spazio = parseFloat(getComputedStyle(ed).columnGap) || 48;
  return {
    el: sez,
    alto: r.y, basso: r.y + r.h,
    contenutoAlto: c.y, sinistra: c.x, destra: c.x + c.w,
    etichettaBassa: e.y + e.h, etichettaMezzo: e.y + e.h / 2,
    etichettaFine: testo.x + testo.w,
    col1: pe.x, col2: secondo.x, larghezzaCol1: secondo.x - pe.x - spazio,
    edBasso: pe.y + pe.h,
  };
}

// ---------------------------------------------------------------------------------------------------
// Percorso sul computer: due colonne (etichetta a sinistra, testo a destra). I disegni stanno nella
// colonna sinistra, sotto l'etichetta; tra una sezione e l'altra il filo passa negli spazi vuoti
// (margini laterali e spazi tra le sezioni), mai sopra i testi.
// ---------------------------------------------------------------------------------------------------
function percorsoLargo(S, larghezzaPagina) {
  const rami = [];
  let p = null;
  const rif = S.problema || S.tutte[0];
  const xSinistra = rif.sinistra - Math.min(30, rif.sinistra / 2);                   // margine sinistro
  const xDestra = rif.destra + Math.min(30, (larghezzaPagina - rif.destra) / 2);    // margine destro

  // una x nella colonna sinistra che non tocca la scritta dell'etichetta
  const libera = (s, x) => Math.min(Math.max(x, s.etichettaFine + 32), s.col1 + s.larghezzaCol1 - 8);

  // entra nella sezione s: scende fino allo spazio tra le sezioni, si sposta (curva a S) alla x data
  // e scende accanto all'etichetta fino a poco sotto
  const entra = (s, x, fino = s.etichettaBassa + 10) => {
    if (!p) p = new Penna(x, 0);
    else {
      const margine = s.contenutoAlto - s.alto;
      const ys = Math.max(p.y, s.alto - 0.7 * margine);
      p.linea(p.x, ys);
      p.scendi(x, Math.max(ys + 40, s.contenutoAlto - 14));
    }
    p.linea(x, Math.max(p.y, fino));
  };

  // Il problema: campo da calcio
  if (S.problema) {
    const s = S.problema;
    const alto = s.etichettaBassa + 52;
    const w = Math.min(limita(s.larghezzaCol1 - 56, 140, 280), (s.basso - 40 - alto) * 105 / 68);
    const x0 = s.col1 + s.larghezzaCol1 - 28 - w;
    if (w >= 110) {
      entra(s, libera(s, x0 + w / 2));
      p.scendi(x0 + w / 2, alto);
      campo(p, x0, alto, w);
      // La soluzione: un gol, all'altezza della frase "La soluzione". Se le frasi restano ferme sullo
      // schermo (js/racconto.js) quella frase si vede nell'ultimo terzo della corsa: la porta si mette dove
      // si trova la punta del filo in quel momento (punta al 60% dello schermo).
      const racconto = s.el.querySelector("[data-racconto]");
      const soluzione = s.el.querySelector(".battuta.soluzione");
      if (racconto && soluzione) {
        const H = window.innerHeight, r = pos(racconto);
        const palco = racconto.querySelector(".palco-racconto");
        const fermo = getComputedStyle(palco).position === "sticky";
        const cimaPalco = parseFloat(getComputedStyle(palco).top) || 0, corsa = r.h - palco.offsetHeight;
        const wg = Math.min(Math.max(w, 190), 260, s.larghezzaCol1 - 20), hg = wg * 88 / 120;
        // la soluzione compare a meta' della corsa del riquadro: allora la pagina e' scesa fino a
        // r.y - cimaPalco + corsa/2 e la punta del filo sta al 60% dello schermo
        const altoGol = Math.max(fermo ? r.y - cimaPalco + corsa / 2 + 0.5 * H : pos(soluzione).y, alto + w * 68 / 105 + 60);
        if (altoGol + hg < s.basso - 20) {
          p.scendi(x0, altoGol);
          gol(p, rami, x0, altoGol, wg);
        }
      }
    } else entra(s, libera(s, s.col1 + 40));
  }

  // Come funziona: lampadina, poi la riga sopra i 4 blocchi dei passi, che il filo chiude uno per uno
  if (S.come) {
    const s = S.come;
    const lista = s.el.querySelector(".passi");
    const voci = lista ? [...lista.children].filter(visibile) : [];
    const R = 4.5, q = 10;
    if (voci.length) {
      const altoLista = pos(lista).y;
      const rigaY = altoLista - 7;                 // la riga corre 7 px sopra il bordo alto dei blocchi
      // la lampadina scende sopra il primo blocco (fra 24 px dal suo bordo sinistro e poco prima di quello destro)
      const c0 = pos(voci[0]);
      const nodi = [c0.x + 24, c0.x + c0.w + 14];
      // lampadina a destra nella colonna sinistra, ma tra il cerchietto del passo 1 e quello del passo 2.
      // Due posti possibili: accanto all'etichetta (dalla cima, a destra della scritta) oppure sotto
      // l'etichetta (tutta la colonna): si sceglie quello dove viene piu' grande.
      const xR = s.col1 + s.larghezzaCol1 - 28, fondo = altoLista - 34;
      const altoA = s.contenutoAlto + 4, scA = Math.min((fondo - altoA) / 130.5, (xR - s.etichettaFine - 24) / 100, 1.3);
      const altoB = s.etichettaBassa + 28, scB = Math.min((fondo - altoB) / 130.5, (s.larghezzaCol1 - 60) / 100, 1.3);
      const posto = sc => limita(xR - 50 * sc, nodi[0] + R + q + 14, (nodi.length > 1 ? nodi[1] : Infinity) - R - q - 14);
      let [altoBox, sc] = scA >= scB ? [altoA, scA] : [altoB, scB];
      if (altoBox === altoA && posto(sc) - 50 * sc < s.etichettaFine + 24) [altoBox, sc] = [altoB, scB];
      const bx = posto(sc), cima = altoBox + 10.5 * sc;   // cima del vetro
      entra(s, libera(s, bx), Math.min(s.etichettaBassa + 10, cima));
      // anche piccola (scala 0,4 = 40 px di vetro) la lampadina si disegna: sui computer stretti (901-1000 px)
      // il titolo va su piu' righe e lo spazio sotto l'etichetta e' poco
      if (sc >= 0.4) {
        p.scendi(bx, cima);
        lampadina(p, rami, bx, altoBox, sc);
      }
      // giu' fino alla riga sopra i blocchi dei passi (7 px sopra il loro bordo): li' il filo gira a destra
      // e corre lungo il lato alto dei blocchi. Arrivato all'angolo in alto a sinistra di un blocco parte un
      // ramo veloce che scende, fa il fondo e risale a destra: il blocco si chiude quando il filo arriva
      // all'angolo in alto a destra. Se il primo blocco comincia prima del punto in cui scende il filo,
      // un ramo va a sinistra e fa anche il suo pezzo di lato alto.
      const o = 7, rr = (parseFloat(getComputedStyle(voci[0]).borderBottomLeftRadius) || 14) + o;
      const xg = p.x;
      const scatole = voci.map(li => { const c = pos(li); return { L: c.x - o, R: c.x + c.w + o, B: c.y + c.h + o }; });
      // giro di un blocco con tutti e quattro gli angoli stondati: parte dalla fine dell'angolo in alto a sinistra
      // (dove la riga tocca il blocco), scende, fa il fondo, risale e chiude l'angolo in alto a destra
      const giro = (penna, b) => penna.arco(b.L + rr, rigaY + rr, rr, -90, -180).linea(b.L, b.B - rr)
        .arco(b.L + rr, b.B - rr, rr, 180, 90).linea(b.R - rr, b.B).arco(b.R - rr, b.B - rr, rr, 90, 0)
        .linea(b.R, rigaY + rr).arco(b.R - rr, rigaY + rr, rr, 0, -90);
      const lunghezzaGiro = b => 2 * (b.B - rigaY - 2 * rr) + (b.R - b.L - 2 * rr) + 2 * Math.PI * rr;
      p.linea(xg, rigaY - q);
      const prima = scatole[0];
      if (prima.L + rr < xg - q) {
        const lungo = (xg - prima.L - rr) + lunghezzaGiro(prima);
        const ramo = nuovoRamo(rami, p, xg, rigaY - q, lungo / Math.max(40, prima.R - rr - xg));
        ramo.arco(xg - q, rigaY - q, q, 0, 90).linea(prima.L + rr, rigaY);
        giro(ramo, prima);
      }
      p.arco(xg + q, rigaY - q, q, 180, 90);
      for (const b of scatole) {
        if (b.L + rr < p.x) continue;                  // gia' fatto dal ramo di sinistra
        p.linea(b.L + rr, rigaY);                      // la riga arriva dove comincia l'angolo stondato
        giro(nuovoRamo(rami, p, b.L + rr, rigaY, lunghezzaGiro(b) / Math.max(40, b.R - b.L - 2 * rr)), b);
        p.linea(b.R - rr, rigaY);                      // e il blocco si chiude quando la punta arriva all'altro angolo
      }
      const qq = 24;   // fine della riga: curva e scende nel margine destro
      p.linea(xDestra - qq, rigaY).arco(xDestra - qq, rigaY + qq, qq, -90, 0);
    } else entra(s, libera(s, s.col1 + 40));
  }

  // (In numeri: nessun disegno, il filo scende nel margine)

  // Risultati: curva che sale accanto al titolo; poi il filo scende lungo il lato sinistro delle due "tendine"
  // (le prove) e per ognuna parte un ramo veloce che fa gli altri tre lati: la tendina e' tutta contornata quando
  // la punta arriva in fondo al lato sinistro. Aprendo una tendina il contorno si allunga (il filo si ricalcola).
  if (S.risultati) {
    const s = S.risultati;
    const numeri = s.el.querySelector(".numeri");
    const altoNumeri = visibile(numeri) ? pos(numeri).y : s.edBasso + 40;
    const alto = s.etichettaBassa + 50;
    const xR = s.col1 + s.larghezzaCol1 - 28;
    let w = limita(s.larghezzaCol1 - 80, 120, 230);
    // se c'e' abbastanza posto, l'asse verticale sta dritto accanto all'etichetta (niente curva a S)
    const xDritto = s.etichettaFine + 32;
    let x0 = xR - w;
    if (x0 < xDritto && xR - xDritto >= 0.75 * w) { x0 = xDritto; w = xR - x0; }
    w = Math.min(w, (s.edBasso - 6 - alto) * 1.6);
    if (w >= 96) {
      entra(s, libera(s, x0));
      p.scendi(x0, alto);
      crescita(p, rami, x0, alto, w);
    } else entra(s, libera(s, s.col1 + 40));
    const studi = [...s.el.querySelectorAll(".studio")].filter(visibile);
    if (!studi.length) p.scendi(xSinistra, Math.max(p.y + 60, altoNumeri - 12));
    const o = 7;
    studi.forEach((st, i) => {
      const c = pos(st);
      const L = c.x - o, T = c.y - o, R = c.x + c.w + o, B = c.y + c.h + o;
      const rr = Math.min((parseFloat(getComputedStyle(st).borderTopLeftRadius) || 14) + o, (B - T) / 2);
      if (i === 0) p.scendi(L, T + rr); else p.linea(L, T + rr);
      const lato = Math.max(40, B - T - 2 * rr);                      // il lato sinistro, fatto dal filo
      const giro = 2 * (R - L - 2 * rr) + lato + 2 * Math.PI * rr;    // gli altri tre lati, fatti dal ramo
      nuovoRamo(rami, p, L, T + rr, giro / lato)
        .arco(L + rr, T + rr, rr, 180, 270).linea(R - rr, T).arco(R - rr, T + rr, rr, 270, 360)
        .linea(R, B - rr).arco(R - rr, B - rr, rr, 0, 90).linea(L + rr, B).arco(L + rr, B - rr, rr, 90, 180);
      p.linea(L, B - rr);
    });
  }

  // Prossimi passi: il filo corre sopra le tre fasi della timeline (un pallino per fase, tre puntini piu' piccoli in
  // mezzo: i tempi non sono ancora decisi) e alla fine "esplode": una raggiera di raggi verso l'alto e qualche
  // scintilla, per dire che il progetto crescera'. Poi scende nel margine destro verso Chi siamo.
  if (S.futuro) {
    const s = S.futuro;
    const voci = [...s.el.querySelectorAll(".timeline > li")].filter(visibile);
    const R = 5, r = 2.2;
    if (voci.length) {
      const rigaY = pos(voci[0]).y + 18;
      const nodi = voci.map(li => pos(li).x + R + 1);
      // un anello: si arriva da sinistra, un giro e mezzo, si esce a destra
      const anello = (cx, rg) => p.linea(cx - rg, rigaY).arco(cx, rigaY, rg, 180, 540).arco(cx, rigaY, rg, 540, 720);
      entra(s, libera(s, s.col1 + 30));
      p.linea(p.x, Math.max(p.y, rigaY - 60));
      // scende a sinistra del primo pallino e ci entra in orizzontale
      p.scendi(nodi[0] - 26, rigaY - 30);
      p.curva(nodi[0] - 26, rigaY - 10, nodi[0] - 16, rigaY, nodi[0] - R, rigaY);
      nodi.forEach((nx, k) => {
        anello(nx, R);
        const fine = k + 1 < nodi.length ? nodi[k + 1] : null;
        if (fine) for (let d = 1; d <= 3; d++) anello(nx + (fine - nx) * d / 4, r);   // i puntini dei "tempi" in mezzo
      });
      // l'esplosione alla fine della riga
      const ex = Math.min(s.destra - 18, nodi[nodi.length - 1] + 520), cr = 9;
      anello(ex, cr);
      for (let g = -172; g <= -8; g += 16) {                          // raggi verso l'alto, lunghezze alterne
        const k = (g + 172) / 16, lungo = [30, 46, 36, 54, 40, 50, 34, 48, 38, 44, 32][k % 11];
        const c = Math.cos(rad(g)), n = Math.sin(rad(g));
        nuovoRamo(rami, p, ex + c * (cr + 5), rigaY + n * (cr + 5), 3.2).linea(ex + c * (cr + 5 + lungo), rigaY + n * (cr + 5 + lungo));
      }
      nuovoRamo(rami, p, ex, rigaY - cr - 24, 2.2).arco(ex, rigaY, cr + 24, -90, 270);   // un'onda che si allarga
      const sx = p.x;
      p.linea(sx + 26, rigaY);
      for (const [g, d] of [[-150, 66], [-118, 72], [-90, 70], [-62, 72], [-30, 66]]) {   // scintille in punta ai raggi
        const c = Math.cos(rad(g)), n = Math.sin(rad(g));
        const cx = ex + c * d, cy = rigaY + n * d;
        nuovoRamo(rami, p, cx + 2.4, cy, 2).arco(cx, cy, 2.4, 0, 360);
      }
      const qq = 24;                                                  // poi nel margine destro, verso il basso
      p.linea(Math.max(p.x + 1, xDestra - qq), rigaY).arco(xDestra - qq, rigaY + qq, qq, -90, 0);
    } else entra(s, libera(s, s.col1 + 30));
  }

  // Chi siamo: il filo scende tra le due colonne e finisce attorno alla scheda "Esplora"
  if (S.chi) {
    const s = S.chi;
    entra(s, s.col2 - 40);
    const scheda = s.el.querySelector(".scheda-link");
    if (visibile(scheda)) bordoScheda(p, scheda);
  }
  return { p, rami };
}

// ---------------------------------------------------------------------------------------------------
// Percorso sul telefono e sugli schermi stretti (una colonna): il filo corre vicino al bordo sinistro,
// con onde leggere e un cerchietto all'altezza di ogni etichetta, di ogni passo e di ogni limite.
// Niente disegni grandi, che coprirebbero il testo. Finisce comunque attorno alla scheda "Esplora".
// ---------------------------------------------------------------------------------------------------
function onda(p, x, y, verso) {
  const h = y - p.y, a = Math.min(5, h / 10) * verso;
  p.curva(x + a, p.y + h * 0.35, x - a, p.y + h * 0.65, x, y);
}

function percorsoStretto(S) {
  const rami = [];
  const x = limita(S.tutte[0].sinistra / 2, 8, 16);
  const R = 3.5;
  const fermate = [];
  for (const s of S.tutte) {
    fermate.push(s.etichettaMezzo);
    if (s.el.id === "come") s.el.querySelectorAll(".passi > li > b").forEach(b => { if (visibile(b)) fermate.push(primaRiga(b)); });
    if (s.el.id === "futuro") s.el.querySelectorAll(".timeline > li > b").forEach(b => { if (visibile(b)) fermate.push(primaRiga(b)); });
    if (s.el.id === "risultati") s.el.querySelectorAll(".studio > summary").forEach(sm => {
      if (visibile(sm)) { const c = pos(sm); fermate.push(c.y + c.h / 2); }
    });
  }
  fermate.sort((a, b) => a - b);
  // ultima fase della timeline (Prossimi passi): li' il filo fa una piccola esplosione
  const fasi = S.futuro ? [...S.futuro.el.querySelectorAll(".timeline > li > b")].filter(visibile) : [];
  const yBotto = fasi.length ? primaRiga(fasi[fasi.length - 1]) : null;
  const p = new Penna(x, 0);
  let verso = 1;
  for (const y of fermate) {
    if (y - R - p.y < 14) continue;   // due fermate troppo vicine (es. passi affiancati): basta una
    onda(p, x, y - R, verso);
    verso = -verso;
    p.arco(x, y, R, -90, 90).arco(x, y, R, 90, 270).arco(x, y, R, 270, 450);
    if (yBotto !== null && Math.abs(y - yBotto) < 1) {
      for (let g = -180; g < 180; g += 30) {                         // raggi corti tutto attorno al pallino
        const c = Math.cos(rad(g)), n = Math.sin(rad(g)), l = g % 60 === 0 ? 11 : 7;
        nuovoRamo(rami, p, x + c * (R + 3), y + n * (R + 3), 3).linea(x + c * (R + 3 + l), y + n * (R + 3 + l));
      }
    }
  }
  const scheda = S.chi && S.chi.el.querySelector(".scheda-link");
  if (visibile(scheda)) {
    const c = pos(scheda);
    const y = c.y + c.h / 2 - 50;
    if (y > p.y + 20) onda(p, x, y, verso);
    bordoScheda(p, scheda);
  }
  return { p, rami };
}

// ---------------------------------------------------------------------------------------------------
// L'SVG: per ogni tratto (filo principale + rami) cinque strati dello stesso percorso:
//   alone (largo e tenue), base (la linea sottile che resta), scia-alone + scia (piu' luminosi, solo gli
//   ultimi SCIA px dietro la punta), punta (gli ultimi PUNTA px, quasi bianchi).
// L'attributo pathLength dice al browser di misurare il tratteggio con le NOSTRE lunghezze (quelle
// della lista di punti): cosi' la parte scoperta finisce esattamente dove sta la punta.
// ---------------------------------------------------------------------------------------------------
const svg = document.createElementNS(NS, "svg");
let tratti = [];          // { penna, inizio, L, g, alone, base, sciaAlone, scia, punta, testa }
let principale = null;    // tratti[0]
let chiave = null;        // per ogni punto del filo principale: a quale scorrimento compare
let testa = null;         // la punta luminosa del filo principale
let topSvgPagina = 0;     // y dell'SVG nella pagina
let altezzaPagina = 0;
let scheda = null;
let schedaAccesa = false;

function crea(nome, attributi = {}) {
  const e = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attributi)) e.setAttribute(k, v);
  return e;
}

function creaTesta(alone, nucleo) {
  const g = crea("g", { class: "testa", visibility: "hidden" });
  g.append(crea("circle", { r: alone, fill: "url(#filo-luce)" }), crea("circle", { r: nucleo, class: "testa-nucleo" }));
  return g;
}

function montaSvg(p, rami) {
  const defs = crea("defs");
  const luce = crea("radialGradient", { id: "filo-luce" });
  [["0", "#DCE7FF", ".95"], [".3", "#5B8CFF", ".5"], ["1", "#5B8CFF", "0"]].forEach(([o, c, a]) =>
    luce.append(crea("stop", { offset: o, "stop-color": c, "stop-opacity": a })));
  defs.append(luce);
  const gruppoTratti = crea("g"), gruppoTeste = crea("g");
  tratti = [{ penna: p, inizio: 0 }, ...rami].map((t, i) => {
    const L = tondo(Math.max(t.penna.lunghezza, 0.01));
    const g = crea("g", { visibility: "hidden" });
    const strato = (classe, finestra) => {
      const e = crea("path", { d: t.penna.d, class: classe, pathLength: L });
      e.style.strokeDasharray = finestra ? `${finestra} ${tondo(L + finestra)}` : `${L} ${L}`;
      g.append(e);
      return e;
    };
    const tratto = {
      penna: t.penna, inizio: t.inizio, velocita: t.velocita || 1, L, g,
      alone: strato("alone", 0), base: strato("base", 0),
      sciaAlone: strato("scia-alone", SCIA), scia: strato("scia", SCIA), punta: strato("punta", PUNTA),
      testa: null, ultimo: NaN, acceso: false, cresce: false,
    };
    gruppoTratti.append(g);
    if (i > 0) { tratto.testa = creaTesta(8, 1.4); gruppoTeste.append(tratto.testa); }   // i rami hanno una puntina piu' piccola
    return tratto;
  });
  principale = tratti[0];
  testa = creaTesta(14, 2);
  gruppoTeste.append(testa);
  svg.replaceChildren(defs, gruppoTratti, gruppoTeste);
}

// Per ogni punto del filo principale: a quale "altezza della punta" (y nella pagina) deve comparire.
// Dove il filo scende e' semplicemente la sua y. Dove va di lato o risale (disegni, righe) la y non
// cresce: allora la si fa crescere almeno di LENTEZZA px per ogni px di filo, una volta da sinistra
// (yA, in ritardo) e una da destra (yB, in anticipo), e si fa la media. Cosi' ogni disegno viene
// disegnato mentre passa intorno al 60% dello schermo, e l'array e' sempre crescente.
function preparaChiave(penna) {
  const { py, pl } = penna, n = pl.length;
  const yA = new Float64Array(n), yB = new Float64Array(n);
  yA[0] = py[0];
  for (let i = 1; i < n; i++) yA[i] = Math.max(py[i], yA[i - 1] + LENTEZZA * (pl[i] - pl[i - 1]));
  yB[n - 1] = py[n - 1];
  for (let i = n - 2; i >= 0; i--) yB[i] = Math.min(py[i], yB[i + 1] - LENTEZZA * (pl[i + 1] - pl[i]));
  for (let i = 0; i < n; i++) yA[i] = (yA[i] + yB[i]) / 2;
  return yA;
}

// punto del tratto dopo l lunghezza di filo (ricerca binaria nella lista)
function puntoA(penna, l) {
  const { pl, px, py } = penna;
  let a = 0, b = pl.length - 1;
  if (l >= pl[b]) return [px[b], py[b]];
  while (b - a > 1) { const m = (a + b) >> 1; if (pl[m] <= l) a = m; else b = m; }
  const f = (l - pl[a]) / (pl[b] - pl[a]);
  return [px[a] + (px[b] - px[a]) * f, py[a] + (py[b] - py[a]) * f];
}

// mostra D px del filo principale (e dei rami, ognuno dal suo inizio)
function disegna(D) {
  for (const t of tratti) {
    // quanto e' cresciuto questo tratto; prima dell'inizio e dopo la fine (+ la scia) non cambia piu' niente
    const v = limita((D - t.inizio) * t.velocita, 0, t.L + SCIA + 1);
    if (v === t.ultimo) continue;
    t.ultimo = v;
    const acceso = v > 0;
    if (acceso !== t.acceso) { t.g.setAttribute("visibility", acceso ? "visible" : "hidden"); t.acceso = acceso; }
    if (t.testa) {   // la puntina dei rami si vede solo mentre il ramo cresce
      const cresce = acceso && v < t.L;
      if (cresce !== t.cresce) { t.testa.setAttribute("visibility", cresce ? "visible" : "hidden"); t.cresce = cresce; }
      if (cresce) {
        const [x, y] = puntoA(t.penna, v);
        t.testa.setAttribute("transform", `translate(${tondo(x)} ${tondo(y)})`);
      }
    }
    if (!acceso) continue;
    t.alone.style.strokeDashoffset = t.base.style.strokeDashoffset = String(tondo(t.L - Math.min(v, t.L)));
    // finestre luminose [v - SCIA, v] e [v - PUNTA, v]: oltre la fine del tratto (+ la loro lunghezza) sono sparite
    t.sciaAlone.style.strokeDashoffset = t.scia.style.strokeDashoffset = String(tondo(SCIA - v));
    t.punta.style.strokeDashoffset = String(tondo(PUNTA - Math.min(v, t.L + PUNTA + 1)));
  }
}

function aggiorna() {
  if (!principale) return;
  const { pl, px, py } = principale.penna;
  const ultimo = pl.length - 1;
  if (ridotto) {   // animazioni ridotte: tutto il filo, fermo (punte e scie le nasconde il CSS)
    disegna(Infinity);
    accendiScheda(true);
    return;
  }
  const vh = window.innerHeight;
  let T = window.scrollY + ALTEZZA_PUNTA * vh - topSvgPagina;   // dove deve stare la punta (y nel disegno)
  // se la pagina finisce prima che la punta arrivi in fondo (schermi molto alti), l'ultimo mezzo schermo
  // di scorrimento disegna anche il resto: il filo arriva sempre alla scheda
  const fine = chiave[ultimo];
  const massimo = altezzaPagina - (1 - ALTEZZA_PUNTA) * vh - topSvgPagina;
  const da = Math.max(chiave[0], massimo - 0.5 * vh);
  if (fine > massimo && massimo > da && T > da) {
    const Tc = da + (T - da) * (fine - da) / (massimo - da);
    // cosi' la punta corre piu' veloce dello scorrimento: non deve pero' uscire dal fondo dello schermo
    // (es. mentre fa il giro della scheda). Si avanza lungo il filo fino a Tc, fermandosi prima di un punto
    // che finirebbe sotto l'85% dello schermo; in fondo alla pagina si arriva comunque alla fine.
    const limiteY = window.scrollY + 0.85 * vh - topSvgPagina;
    const inFondo = window.scrollY >= altezzaPagina - vh - 2;
    if (inFondo) T = Tc;
    else {
      let a = 0, b = ultimo;   // primo punto con chiave > T (ricerca binaria)
      while (b - a > 1) { const m = (a + b) >> 1; if (chiave[m] <= T) a = m; else b = m; }
      let i = b;
      while (i <= ultimo && chiave[i] < Tc && py[i] <= limiteY) i++;
      T = i > ultimo || chiave[i] >= Tc ? Tc : Math.max(T, chiave[i - 1]);
    }
  }

  let D = 0, x = px[0], y = py[0];
  if (T >= fine) { D = pl[ultimo]; x = px[ultimo]; y = py[ultimo]; }
  else if (T > chiave[0]) {
    let a = 0, b = ultimo;
    while (b - a > 1) { const m = (a + b) >> 1; if (chiave[m] <= T) a = m; else b = m; }
    const f = (T - chiave[a]) / (chiave[b] - chiave[a]);
    D = pl[a] + (pl[b] - pl[a]) * f;
    x = px[a] + (px[b] - px[a]) * f;
    y = py[a] + (py[b] - py[a]) * f;
  }
  disegna(D);
  testa.setAttribute("visibility", D > 0 ? "visible" : "hidden");
  testa.setAttribute("transform", `translate(${tondo(x)} ${tondo(y)})`);
  accendiScheda(D >= pl[ultimo] - 1);
}

function accendiScheda(si) {
  if (!scheda || si === schedaAccesa) return;
  schedaAccesa = si;
  scheda.classList.toggle("filo-acceso", si);
}

// ---------------------------------------------------------------------------------------------------
// Ricostruzione: all'avvio, quando cambiano le misure (finestra, testi, dati, caratteri) o la lingua.
// ---------------------------------------------------------------------------------------------------
function ricostruisci() {
  programmato = false;
  const primo = main.querySelector(":scope > .sezione");   // la prima sezione dopo l'apertura
  if (!visibile(primo)) { svg.replaceChildren(); principale = null; return; }
  origineY = 0;
  origineY = pos(primo).y;              // da qui in poi le y sono misurate dall'inizio della prima sezione
  const larghezza = main.clientWidth;
  const altezza = Math.max(0, main.offsetHeight - origineY);
  const trova = sel => misuraSezione(document.querySelector(sel));
  const S = {
    problema: trova("#problema"), come: trova("#come"), risultati: trova("#risultati"), futuro: trova("#futuro"), chi: trova("#chi"),
    tutte: [...main.querySelectorAll(":scope > .sezione")].map(misuraSezione).filter(Boolean),
  };
  if (!S.tutte.length) return;
  // due colonne (computer) o una (telefono/tablet): lo dice il CSS, qui si guarda dove inizia la colonna 2
  const largo = S.tutte[0].col2 - S.tutte[0].col1 > 150;
  const { p, rami } = largo ? percorsoLargo(S, larghezza) : percorsoStretto(S);
  scheda = S.chi ? S.chi.el.querySelector(".scheda-link") : null;

  svg.style.top = `${origineY}px`;
  svg.style.height = `${altezza}px`;
  svg.setAttribute("width", larghezza);
  svg.setAttribute("height", altezza);
  montaSvg(p, rami);
  chiave = preparaChiave(p);
  topSvgPagina = main.getBoundingClientRect().top + window.scrollY + origineY;
  altezzaPagina = document.documentElement.scrollHeight;
  aggiorna();
}

let programmato = false;
function programma() {          // ricostruisce al prossimo fotogramma (piu' richieste insieme = una sola)
  if (programmato) return;
  programmato = true;
  requestAnimationFrame(ricostruisci);
}

function avvia() {
  if (!main || !main.querySelector(":scope > .sezione")) return;
  main.classList.add("con-filo");
  svg.setAttribute("class", ridotto ? "filo fermo" : "filo");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  main.append(svg);   // in fondo a <main>: sopra gli sfondi delle sezioni, sotto i testi (vedi stile.css)

  if ("ResizeObserver" in window) new ResizeObserver(programma).observe(document.body);
  // sul telefono "resize" arriva anche quando la barra degli indirizzi compare o sparisce: in quel caso cambia
  // solo l'altezza della finestra e il disegno resta uguale (i cambi veri li vede gia' il ResizeObserver)
  let ultimaLarghezza = main.clientWidth;
  window.addEventListener("resize", () => {
    if (main.clientWidth === ultimaLarghezza) return;
    ultimaLarghezza = main.clientWidth;
    programma();
  });
  document.addEventListener("home-pronta", programma);   // home.js ha scritto numeri e tabella
  quandoCambiaLingua(programma);                          // testi nuovi = misure nuove
  if (document.fonts) document.fonts.ready.then(programma);
  programma();

  if (ridotto) return;   // filo fermo: niente da fare durante lo scorrimento
  let inAttesa = false;
  window.addEventListener("scroll", () => {
    if (inAttesa) return;
    inAttesa = true;
    requestAnimationFrame(() => { inAttesa = false; aggiorna(); });
  }, { passive: true });
}

avvia();
