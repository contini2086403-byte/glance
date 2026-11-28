// Animazioni di scorrimento della home (idea presa da opportunity.waltonfamilyfoundation.org):
// 1) [data-colora]: il testo e' diviso in parole; all'inizio sono quasi trasparenti e, mentre si scorre,
//    si "accendono" una dopo l'altra. Tornando su si spengono di nuovo.
// 2) [data-tappe]: gli elementi della lista (i 4 passi di "Come funziona") compaiono uno alla volta
//    man mano che la lista sale nello schermo.
// 3) [data-scena] (Il problema): la sezione resta ferma sullo schermo (CSS sticky) per 90vh di scorrimento.
//    In quel tratto lo scorrimento fa andare avanti una "storia" da 0 a 1 (t): si disegna il campo, si accende
//    la prima frase, poi la seconda, che lascia il posto alla soluzione mentre si disegna il gol.
//    Tutto dipende solo da t, quindi tornando su la storia si riavvolge.
// Con "riduci animazioni" attivo non succede niente e i testi sono subito tutti visibili.
import { quandoCambiaLingua } from "./lingua.js";

const ridotto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const limita = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const tratto = (t, da, a) => limita((t - da) / (a - da));   // 0 prima di "da", 1 dopo "a"

let testi = [];   // [{ el, parole: [span...], ultime: [opacita'...], inScena }]
let liste = [];   // [{ el, voci: [li...] }]
let scene = [];   // [{ el, tracce: [{ el, da, a, ultimo }], prima, battute: [{ el, testi }] }]

// divide il testo di un elemento in <span class="parola"> (si rifa' quando cambia la lingua)
function dividi(el) {
  const testo = el.textContent;
  if (el.dataset.diviso === testo && el.querySelector(".parola")) return;   // gia' diviso (e non riscritto dalla lingua)
  el.replaceChildren(...testo.split(/(\s+)/).filter(Boolean).map(w => {
    if (/^\s+$/.test(w)) return document.createTextNode(w);
    const s = document.createElement("span");
    s.className = "parola";
    s.textContent = w;
    return s;
  }));
  el.dataset.diviso = testo;
}

function prepara() {
  testi = [...document.querySelectorAll("[data-colora]")].map(el => {
    dividi(el);
    const parole = [...el.querySelectorAll(".parola")];
    return { el, parole, ultime: parole.map(() => -1), inScena: !!el.closest("[data-scena]") };
  });
  liste = [...document.querySelectorAll("[data-tappe]")].map(el => ({ el, voci: [...el.children] }));
  const testiDi = box => (box ? testi.filter(t => box.contains(t.el)) : []);
  scene = [...document.querySelectorAll("[data-scena]")].map(el => ({
    el,
    tracce: [...el.querySelectorAll("path[data-da]")].map(p => ({ el: p, da: +p.dataset.da, a: +p.dataset.a, ultimo: -1 })),
    prima: testiDi(el.querySelector(".battuta.prima")),
    battute: [...el.querySelectorAll("[data-racconto] > .battuta")].map(b => ({ el: b, testi: testiDi(b) })),
  }));
  aggiorna();
}

// accende le parole di un testo fino a "p" (0 = tutte spente, 1 = tutte accese)
function accendi(t, p) {
  const k = p * (t.parole.length + 1.5);
  t.parole.forEach((s, i) => {
    const o = Math.round((0.14 + 0.86 * limita(k - i)) * 100) / 100;
    if (o !== t.ultime[i]) { s.style.opacity = o; t.ultime[i] = o; }
  });
}

function aggiorna() {
  const H = window.innerHeight;
  for (const sc of scene) {
    const box = sc.el.getBoundingClientRect();
    const corsa = Math.max(1, box.height - H);             // i 90vh in cui la scena resta ferma
    // t parte un po' prima che la scena si fermi (quando la sezione e' gia' per meta' nello schermo)
    const t = limita((0.5 * H - box.top) / (0.5 * H + corsa));
    for (const tr of sc.tracce) {                           // il disegno: ogni tratto si "scopre" nel suo intervallo
      const v = Math.round((1 - tratto(t, tr.da, tr.a)) * 1000) / 1000;
      if (v !== tr.ultimo) { tr.el.style.strokeDashoffset = v; tr.ultimo = v; }
    }
    sc.prima.forEach(x => accendi(x, tratto(t, 0.02, 0.24)));
    // la seconda frase fino a t = 0.6, poi la soluzione
    const attiva = t < 0.6 ? 0 : 1;
    const fasi = [[0.3, 0.46], [0.6, 0.72]];
    sc.battute.forEach((b, i) => {
      b.el.classList.toggle("attiva", i === attiva);
      b.el.classList.toggle("passata", i < attiva);
      const q = i < attiva ? 1 : i > attiva ? 0 : tratto(t, ...fasi[i]);
      b.testi.forEach(x => accendi(x, q));
    });
  }
  for (const t of testi) {
    if (t.inScena) continue;
    const r = t.el.getBoundingClientRect();
    if (r.bottom < -H || r.top > 2 * H) continue;          // lontano dallo schermo: niente conti
    // 0 quando il testo entra dal basso (88% dello schermo), 1 quando il suo fondo arriva al 50%
    accendi(t, limita((H * 0.88 - r.top) / (H * 0.38 + r.height)));
  }
  for (const l of liste) {
    const r = l.el.getBoundingClientRect();
    // i passi si accendono uno alla volta mentre la lista sale dal 92% al 42% dello schermo
    const p = limita((H * 0.92 - r.top) / (H * 0.5));
    l.voci.forEach((li, i) => li.classList.toggle("acceso", p > i / l.voci.length + 0.02));
  }
}

function avvia() {
  if (ridotto) return;
  document.documentElement.classList.add("racconto-attivo");
  prepara();
  requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add("racconto-pronto")));
  quandoCambiaLingua(prepara);          // testi nuovi: si dividono di nuovo in parole
  let inAttesa = false;
  const programma = () => {
    if (inAttesa) return;
    inAttesa = true;
    requestAnimationFrame(() => { inAttesa = false; aggiorna(); });
  };
  window.addEventListener("scroll", programma, { passive: true });
  window.addEventListener("resize", programma);
}

avvia();
