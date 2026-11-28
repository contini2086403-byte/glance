// Animazioni di scorrimento della home (idea presa da opportunity.waltonfamilyfoundation.org):
// 1) [data-colora]: il testo e' diviso in parole; all'inizio sono quasi trasparenti e, mentre si scorre,
//    si "accendono" una dopo l'altra. Tornando su si spengono di nuovo.
// 2) [data-tappe]: gli elementi della lista (i 4 passi di "Come funziona") compaiono uno alla volta
//    man mano che la lista sale nello schermo.
// Si muove solo l'opacita' (niente spostamenti): cosi' js/filo.js misura sempre i posti giusti.
// Con "riduci animazioni" attivo non succede niente e i testi sono subito tutti visibili.
import { quandoCambiaLingua } from "./lingua.js";

const ridotto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const limita = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

let testi = [];   // [{ el, parole: [span...], ultime: [opacita'...] }]
let liste = [];   // [{ el, voci: [li...] }]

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
    return { el, parole, ultime: parole.map(() => -1) };
  });
  liste = [...document.querySelectorAll("[data-tappe]")].map(el => ({ el, voci: [...el.children] }));
  aggiorna();
}

function aggiorna() {
  const H = window.innerHeight;
  for (const t of testi) {
    const r = t.el.getBoundingClientRect();
    if (r.bottom < -H || r.top > 2 * H) continue;          // lontano dallo schermo: niente conti
    // 0 quando il testo entra dal basso (88% dello schermo), 1 quando il suo fondo arriva al 50%
    const p = limita((H * 0.88 - r.top) / (H * 0.38 + r.height));
    const k = p * (t.parole.length + 1.5);
    t.parole.forEach((s, i) => {
      const o = Math.round((0.14 + 0.86 * limita(k - i)) * 100) / 100;
      if (o !== t.ultime[i]) { s.style.opacity = o; t.ultime[i] = o; }
    });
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
