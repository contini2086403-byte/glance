// Apertura della home: titolo, pulsanti e scheda d'esempio sono nell'HTML e si vedono subito.
// Dietro, su un canvas, il pallone rotola una volta da solo (i primi 48 fotogrammi del video, 2 secondi)
// e si ferma sull'ultimo fotogramma. Niente pagina bloccata, niente intro da aspettare o da saltare.
// Finche' i fotogrammi non sono arrivati lo sfondo resta blu notte.
// Con "riduci animazioni" attivo si disegna solo l'ultimo fotogramma, fermo.
const FOTOGRAMMI = 48;
const DURATA = 2000;                 // ms: 48 fotogrammi a 24 al secondo
const CARICATORI = 6;
const RAPPORTO = 16 / 9;
const ATTESA_MASSIMA = 4000;         // se i fotogrammi tardano troppo il pallone resta fermo (sfondo CSS)

const sezione = document.getElementById("apertura");
const canvas = document.getElementById("seq-canvas");
const ridotto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ctx = canvas ? canvas.getContext("2d") : null;
const fotogrammi = new Array(FOTOGRAMMI);
let corrente = -1;                   // fotogramma disegnato adesso

// Dove disegnare l'immagine 16:9. Sul computer: come "cover" ma un po' piu' piccola e spostata in basso a destra,
// cosi' il pallone rotola nello spazio sotto titolo e scheda invece che dietro al testo (la parte alta del
// fotogramma e' gia' nera: lo spazio scoperto in alto non si vede). Nei riquadri stretti (telefono): larga il 115%.
function areaCover() {
  const W = sezione.clientWidth, H = sezione.clientHeight;
  if (W / H < 1.2) { const w = W * 1.15, h = w / RAPPORTO; return { x: (W - w) / 2, y: (H - h) / 2, w, h }; }
  const w = Math.max(W, H * RAPPORTO) * 0.92, h = w / RAPPORTO;
  return { x: (W - w) / 2 + 0.07 * W, y: (H - h) / 2 + 0.2 * H, w, h };
}

const pixelNecessari = () => areaCover().w * Math.min(window.devicePixelRatio || 1, 2);
let serie = "telefono", estensione = "avif";
const url = i => `img/sequenza/${serie}/f${String(i + 1).padStart(3, "0")}.${estensione}`;
function caricaImmagine(src) {
  return new Promise(ok => { const im = new Image(); im.decoding = "async"; im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
}
async function caricaFotogrammi() {
  serie = pixelNecessari() > 1600 ? "4k" : "telefono";            // AVIF; se il browser non lo legge, le serie WebP
  fotogrammi[0] = await caricaImmagine(url(0));
  if (!fotogrammi[0]) {
    serie = pixelNecessari() > 1200 ? "desktop" : "mobile";
    estensione = "webp";
    fotogrammi[0] = await caricaImmagine(url(0));
  }
  const coda = Array.from({ length: FOTOGRAMMI - 1 }, (_, i) => i + 1);
  await Promise.all(Array.from({ length: CARICATORI }, async () => {
    while (coda.length) { const i = coda.shift(); fotogrammi[i] = await caricaImmagine(url(i)); }
  }));
}

function dimensiona() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(sezione.clientWidth * dpr), h = Math.round(sezione.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }   // assegnare la misura cancella il canvas
  if (corrente >= 0) { const c = corrente; corrente = -1; disegna(c); }
}

function disegna(i) {
  let j = i;
  while (j >= 0 && !fotogrammi[j]) j--;     // se non e' ancora arrivato, il piu' vicino gia' caricato
  if (j < 0 || j === corrente) return;
  const a = areaCover(), k = canvas.width / sezione.clientWidth;
  ctx.fillStyle = "#010111";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(fotogrammi[j], a.x * k, a.y * k, a.w * k, a.h * k);
  if (a.x > 0) {
    // bordo sinistro dell'immagine (computer): sfuma nel blu notte, niente taglio netto sul pavimento illuminato
    const g = ctx.createLinearGradient(a.x * k, 0, (a.x + a.w * 0.18) * k, 0);
    g.addColorStop(0, "#010111");
    g.addColorStop(1, "rgba(1, 1, 17, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(a.x * k, 0, a.w * 0.18 * k, canvas.height);
  }
  if (a.y > 0 && a.x <= 0) {
    // riquadro piu' alto dell'immagine (telefono): i bordi sopra e sotto sfumano nel blu notte
    const fascia = a.h * 0.22 * k;
    for (const [y0, y1] of [[a.y * k, a.y * k + fascia], [(a.y + a.h) * k, (a.y + a.h) * k - fascia]]) {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, "#010111");
      g.addColorStop(1, "rgba(1, 1, 17, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, Math.min(y0, y1), canvas.width, Math.abs(y1 - y0));
    }
  }
  corrente = j;
}

function rotola() {
  const inizio = performance.now();
  const passo = ora => {
    const p = Math.min(1, (ora - inizio) / DURATA);
    const morbido = 1 - Math.pow(1 - p, 2);  // rallenta un po' verso la fine
    disegna(Math.round(morbido * (FOTOGRAMMI - 1)));
    if (p < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

async function avvia() {
  if (!sezione || !canvas || !ctx) return;
  dimensiona();
  window.addEventListener("resize", dimensiona);
  if ("ResizeObserver" in window) new ResizeObserver(dimensiona).observe(sezione);   // anche quando cambia l'altezza del testo
  if (ridotto) { await caricaFotogrammi(); disegna(FOTOGRAMMI - 1); return; }     // niente movimento: solo l'ultimo fotogramma
  const pronti = await Promise.race([caricaFotogrammi().then(() => true), new Promise(ok => setTimeout(() => ok(false), ATTESA_MASSIMA))]);
  if (!fotogrammi[0]) return;
  if (!pronti) { disegna(FOTOGRAMMI - 1); return; }   // fotogrammi troppo lenti: il pallone compare gia' fermo (quelli arrivati)
  disegna(0);
  rotola();
}

avvia();
