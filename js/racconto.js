// Animazioni di scorrimento della home (idea presa da opportunity.waltonfamilyfoundation.org):
// 1) [data-colora]: il testo e' diviso in parole; all'inizio sono quasi trasparenti e, mentre si scorre,
//    si "accendono" una dopo l'altra. Tornando su si spengono di nuovo.
// 2) [data-tappe]: gli elementi della lista (i 4 passi di "Come funziona") compaiono uno alla volta
//    man mano che la lista sale nello schermo.
// 3) [data-racconto] (Il problema): il riquadro .palco-racconto resta fermo sullo schermo (CSS sticky) e le
//    frasi si danno il cambio: scorrendo giu' la frase attuale sale e sparisce e arriva la successiva;
//    scorrendo su succede il contrario (tutto dipende solo da quanto si e' scesi: tornare indietro "riavvolge").
// Con "riduci animazioni" attivo non succede niente e i testi sono subito tutti visibili.
import { quandoCambiaLingua } from "./lingua.js";

const ridotto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const limita = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

let testi = [];   // [{ el, parole: [span...], ultime: [opacita'...], inRacconto }]
let liste = [];   // [{ el, voci: [li...] }]
let racconti = [];  // [{ el, palco, battute: [{ el, testi }] }]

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
    return { el, parole, ultime: parole.map(() => -1), inRacconto: !!el.closest("[data-racconto]") };
  });
  liste = [...document.querySelectorAll("[data-tappe]")].map(el => ({ el, voci: [...el.children] }));
  const testiDi = box => (box ? testi.filter(t => box.contains(t.el)) : []);
  racconti = [...document.querySelectorAll("[data-racconto]")].map(el => ({
    el,
    palco: el.querySelector(".palco-racconto") || el,
    battute: [...el.querySelectorAll(".battuta")].map(b => ({ el: b, testi: testiDi(b) })),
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
  for (const r of racconti) {
    const box = r.el.getBoundingClientRect();
    const cima = parseFloat(getComputedStyle(r.palco).top) || 0;      // dove si ferma il riquadro (CSS "top")
    const corsa = Math.max(1, box.height - r.palco.offsetHeight);     // quanto si scorre mentre e' fermo
    const n = r.battute.length;
    const pos = limita((cima - box.top) / corsa) * n;                 // 0..n: a che punto del racconto siamo
    // finche' il riquadro non si e' fermato non si vede nessuna frase: la seconda compare solo quando la prima
    // (sopra, accanto al campo) sta per uscire dallo schermo
    const attiva = pos <= 0.03 ? -1 : Math.min(n - 1, Math.floor(pos));
    r.battute.forEach((b, i) => {
      b.el.classList.toggle("attiva", i === attiva);
      b.el.classList.toggle("passata", i < attiva);                   // le frasi gia' lette escono verso l'alto
      // parole: si accendono nel primo 35% del tratto della frase, poi la frase resta ferma e tutta accesa
      const q = i === attiva ? limita((pos - i) / 0.35 + 0.15) : i < attiva ? 1 : 0;
      b.testi.forEach(t => accendi(t, q));
    });
  }
  for (const t of testi) {
    if (t.inRacconto) continue;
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
