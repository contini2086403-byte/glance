// Apertura della home, in quattro tempi (tutto sta fermo sullo schermo finche' l'apertura non e' finita).
// 1) ROTOLAMENTO comandato dallo scorrimento: i primi fotogrammi del video (il pallone che rotola) sono
//    immagini disegnate su un canvas; scorrendo avanti e indietro il pallone rotola avanti e indietro.
// 2) Quando il pallone "schizza via" la pagina si ferma e parte il VIDEO vero (il file originale 4K, la massima
//    qualita'), da quel punto fino al logo formato. Scorrere mentre va lo accelera; "Salta" va subito alla fine.
// 3) Finito il video la pagina si sblocca: la barra compare e, scorrendo, il logo grande vola nella barra,
//    resta solo il pallone sotto e compare una riga ("Scopri chi crescera'. Prima degli altri.").
// 4) Scorrendo ancora la riga sale e sparisce e al suo posto arrivano il titolo, i pulsanti e la giostra di
//    previsioni (js/vetrina.js); intanto il pallone scende un po', per lasciare spazio alle schede.
// 5) Prima di lasciare l'apertura il pallone rotola via verso destra ed esce dallo schermo. Il pallone dello
//    sfondo e' dentro l'immagine (insieme al pavimento): al suo posto si mette il pallone ritagliato
//    (img/pallone_vero.png) esattamente sopra, lo sfondo si spegne e il ritaglio rotola fuori.
const FOTOGRAMMI_ROTOLAMENTO = 48;   // fotogrammi 1..48 = i primi 2 secondi del video (24 al secondo)
const FPS = 24;
const ATTESA_MASSIMA = 2500;         // l'intro (colonne blu) aspetta al massimo 2,5 secondi
const VELOCITA_MASSIMA = 3;          // scorrendo durante il video lo si accelera fino a 3x
const CARICATORI = 6;
// posizione del logo (senza sottotitolo) nell'ultimo fotogramma, in frazioni dell'immagine 16:9
const LOGO = { x: 365 / 3840, y: 465 / 2160, w: 3040 / 3840, h: 970 / 2160 };
const RAPPORTO = 16 / 9;
// il pallone nell'immagine di sfondo (img/apertura_inizio.webp, prima di girarla a specchio): centro e diametro
// in frazioni dell'immagine (x e diametro sulla larghezza, y sull'altezza)
const PALLA = { x: 0.326, y: 0.709, d: 0.155 };

const sezione = document.getElementById("apertura");
const canvas = document.getElementById("seq-canvas");
const video = document.getElementById("seq-video");
const logoVolo = document.getElementById("seq-logo");
const titolo = document.querySelector(".seq-titolo");
const blocco = document.querySelector(".seq-blocco");   // titolo, pulsanti e giostra (tempo 4)
const palla = document.querySelector(".seq-palla");     // pallone ritagliato che rotola via (tempo 5)
const salta = document.querySelector(".seq-salta");
const sfondo = document.querySelector(".seq-sfondo");   // il pallone sul pavimento, dietro al titolo
const colonne = document.querySelector(".intro-colonne");
const nav = document.getElementById("nav-vetro");
const logoNav = document.querySelector(".nav-logo img");
const ridotto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ctx = canvas ? canvas.getContext("2d") : null;

let stato = "rotola";                 // "rotola" -> "video" -> "finito"
const fotogrammi = new Array(FOTOGRAMMI_ROTOLAMENTO);
let ultimoDisegnato = -1;
const limita = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const morbido = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);   // easeInOutCubic
const aspetta = ms => new Promise(r => setTimeout(r, ms));

// ---------- misure: tutto in pixel CSS; l'altezza della sezione e' 100vh + rotolamento + volo + cambio (stile.css) ----------
const corsaRotola = () => window.innerHeight * 1.2;   // quanto si scorre per far rotolare il pallone
const corsaVolo = () => window.innerHeight * 1.4;     // quanto si scorre per far volare il logo nella barra (e leggere la riga)
const corsaCambio = () => window.innerHeight * 0.9;   // quanto si scorre per passare dalla riga al titolo con la giostra
const corsaUscita = () => window.innerHeight * 0.6;   // quanto si scorre mentre il pallone rotola via
const pixelNecessari = () => areaCover().w * Math.min(window.devicePixelRatio || 1, 2);

// immagine 16:9 a tutto schermo come "cover"; sul telefono larga il 115% (pallone e logo restano visibili)
function areaCover() {
  const W = window.innerWidth, H = window.innerHeight;
  const w = W / H < 1.2 ? W * 1.15 : Math.max(W, H * RAPPORTO);
  const h = w / RAPPORTO;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

// ---------- fotogrammi del rotolamento (AVIF 4K o telefono; WebP se il browser non legge l'AVIF) ----------
let serie = "telefono", estensione = "avif";
const url = i => `img/sequenza/${serie}/f${String(i + 1).padStart(3, "0")}.${estensione}`;
function caricaImmagine(src) {
  return new Promise(ok => { const im = new Image(); im.decoding = "async"; im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
}
async function scegliSerie() {
  serie = pixelNecessari() > 1600 ? "4k" : "telefono";
  const prova = await caricaImmagine(url(0));
  if (prova) { fotogrammi[0] = prova; return; }
  serie = pixelNecessari() > 1200 ? "desktop" : "mobile";     // niente AVIF: le serie WebP
  estensione = "webp";
  fotogrammi[0] = await caricaImmagine(url(0));
}
async function caricaFotogrammi() {
  await scegliSerie();
  const coda = Array.from({ length: FOTOGRAMMI_ROTOLAMENTO - 1 }, (_, i) => i + 1);
  await Promise.all(Array.from({ length: CARICATORI }, async () => {
    while (coda.length) { const i = coda.shift(); fotogrammi[i] = await caricaImmagine(url(i)); }
  }));
}

let misura = "";
function dimensiona() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
  if (`${w}x${h}` !== misura) {           // assegnare canvas.width lo cancella: solo se la misura cambia davvero
    misura = `${w}x${h}`;
    canvas.width = w; canvas.height = h;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ultimoDisegnato = -1;
  }
  const a = areaCover();                  // il video si posiziona esattamente come il canvas disegna i fotogrammi
  Object.assign(video.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${a.w}px`, height: `${a.h}px` });
  const verticale = a.y > 0;
  video.classList.toggle("verticale", verticale);
  canvas.classList.toggle("verticale", verticale);
}

function disegna(i) {
  let j = i;
  while (j >= 0 && !fotogrammi[j]) j--;   // se non e' ancora arrivato, il piu' vicino gia' caricato
  if (j < 0 || j === ultimoDisegnato) return;
  const a = areaCover(), k = canvas.width / window.innerWidth;
  ctx.fillStyle = "#010111";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(fotogrammi[j], a.x * k, a.y * k, a.w * k, a.h * k);
  if (a.y > 0) {
    // telefono: sfuma i bordi sopra e sotto dell'immagine nel blu notte (come la maschera del video)
    const fascia = a.h * 0.22 * k;
    for (const [y0, y1] of [[a.y * k, a.y * k + fascia], [(a.y + a.h) * k, (a.y + a.h) * k - fascia]]) {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, "#010111");
      g.addColorStop(1, "rgba(1, 1, 17, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, Math.min(y0, y1), canvas.width, Math.abs(y1 - y0));
    }
  }
  ultimoDisegnato = j;
}

// ---------- quale file video: l'originale 4K HEVC se il browser lo legge, poi H.264 4K, poi 2560 px ----------
function sceglieVideo() {
  const hevc = video.canPlayType('video/mp4; codecs="hvc1.2.4.L153.B0"') !== "";
  if (pixelNecessari() > 2600) return hevc ? "img/apertura_4k_hevc.mp4" : "img/apertura_4k.mp4";
  return "img/apertura_1440.mp4";
}
function aspettaVideo() {
  return new Promise(ok => {
    if (video.readyState >= 3) return ok();
    video.addEventListener("canplay", ok, { once: true });
    video.addEventListener("error", ok, { once: true });
  });
}

// ---------- pagina ferma mentre va il video ----------
const TASTI_AVANTI = ["ArrowDown", "PageDown", " ", "End"];
const TASTI_INDIETRO = ["ArrowUp", "PageUp", "Home"];
let yTocco = 0, ultimoGesto = 0;
function gesto() {                        // scorrere durante il video lo accelera (una rotellata = un gesto)
  const ora = performance.now();
  if (ora - ultimoGesto < 120) return;
  ultimoGesto = ora;
  video.playbackRate = Math.min(VELOCITA_MASSIMA, video.playbackRate + 0.5);
}
function suRotella(e) { e.preventDefault(); if (e.deltaY > 0) gesto(); }
function suInizioTocco(e) { yTocco = e.touches[0].clientY; }
function suTocco(e) { e.preventDefault(); if (yTocco - e.touches[0].clientY > 8) gesto(); }
function suTasto(e) {
  if (![...TASTI_AVANTI, ...TASTI_INDIETRO].includes(e.key)) return;
  e.preventDefault();
  if (TASTI_AVANTI.includes(e.key)) gesto();
}
function blocca() {
  document.documentElement.classList.add("apertura-ferma");
  window.addEventListener("wheel", suRotella, { passive: false });
  window.addEventListener("touchstart", suInizioTocco, { passive: true });
  window.addEventListener("touchmove", suTocco, { passive: false });
  window.addEventListener("keydown", suTasto);
}
function sblocca() {
  document.documentElement.classList.remove("apertura-ferma");
  window.removeEventListener("wheel", suRotella);
  window.removeEventListener("touchstart", suInizioTocco);
  window.removeEventListener("touchmove", suTocco);
  window.removeEventListener("keydown", suTasto);
}

function partiVideo() {
  stato = "video";
  window.scrollTo({ top: sezione.offsetTop + corsaRotola(), behavior: "instant" });   // fermi esattamente qui
  blocca();
  salta.hidden = false;
  video.playbackRate = 1;
  video.currentTime = FOTOGRAMMI_ROTOLAMENTO / FPS;     // riparte dal fotogramma in cui il pallone schizza via
  video.classList.add("visibile");
  canvas.classList.add("dietro");
  video.play().catch(() => finisci());
}

function finisci() {
  if (stato === "finito") return;
  stato = "finito";
  sblocca();
  salta.hidden = true;
  video.pause();
  // resta sull'ultimo fotogramma (il logo formato): un attimo prima della fine, perche' alcuni browser a fine
  // video tornano a mostrare l'immagine di copertina (il pallone)
  if (video.duration && !video.ended) video.currentTime = video.duration - 0.04;
  video.removeAttribute("poster");
  video.classList.add("visibile");
  canvas.classList.add("dietro");
  aggiorna();
}

// ---------- ad ogni scorrimento ----------
function aggiorna() {
  const s = window.scrollY - sezione.offsetTop;
  if (stato === "video") return;                          // durante il video la pagina e' ferma

  if (s < corsaRotola()) {
    // ROTOLAMENTO: il pallone segue lo scorrimento; la barra e il titolo non ci sono ancora
    const p = limita(s / corsaRotola());
    disegna(Math.round(p * (FOTOGRAMMI_ROTOLAMENTO - 1)));
    canvas.classList.remove("dietro");
    video.classList.remove("visibile");
    canvas.style.opacity = "1";
    nav.classList.add("nascosta", "logo-in-volo");
    logoVolo.style.opacity = "0";
    titolo.style.opacity = "0";
    titolo.style.visibility = "hidden";
    mostraBlocco(0);
    if (palla) palla.style.opacity = "0";
    if (stato === "finito") { video.style.opacity = "1"; }
    if (sfondo) sfondo.style.opacity = "0";
    return;
  }
  if (stato === "rotola") { partiVideo(); return; }      // arrivati in fondo al rotolamento: parte il video

  // FINITO: il logo vola nella barra, poi compare la riga; piu' giu' (q) la riga lascia il posto al titolo con la giostra
  video.classList.add("visibile");
  canvas.classList.add("dietro");
  const p = limita((s - corsaRotola()) / corsaVolo());
  const q = limita((s - corsaRotola() - corsaVolo()) / corsaCambio());
  nav.classList.remove("nascosta");
  const t = morbido(limita(p / 0.55));
  if (t < 1 && logoVolo.naturalWidth) {
    const da = { x: areaCover().x + LOGO.x * areaCover().w, y: areaCover().y + LOGO.y * areaCover().h, w: LOGO.w * areaCover().w };
    const r = logoNav.getBoundingClientRect();
    const tr = getComputedStyle(nav).transform;
    const m = tr && tr !== "none" && typeof DOMMatrixReadOnly === "function" ? new DOMMatrixReadOnly(tr) : { e: 0, f: 0 };
    const a = { left: r.left - m.e, top: r.top - m.f, width: r.width };
    const x = da.x + (a.left - da.x) * t, y = da.y + (a.top - da.y) * t;
    const scala = (da.w + (a.width - da.w) * t) / logoVolo.naturalWidth;
    logoVolo.style.transform = `translate(${x}px, ${y}px) scale(${scala})`;
    logoVolo.style.opacity = "1";
    nav.classList.add("logo-in-volo");
  } else {
    logoVolo.style.opacity = "0";
    nav.classList.remove("logo-in-volo");
  }
  video.style.opacity = String(1 - limita(t * 12));          // un solo logo in volo; il video sparisce del tutto
  const e = limita((s - corsaRotola() - corsaVolo() - corsaCambio()) / corsaUscita());   // tempo 5
  if (sfondo) {
    // al posto del video compare il pallone; nel quarto tempo sul computer scende un po' (spazio per le schede),
    // sul telefono invece sbiadisce (li' starebbe dietro al sottotitolo); nel quinto tempo lo sfondo si spegne
    const stretto = window.innerWidth <= 900;
    const luce = 0.9 * limita((p - 0.2) / 0.4) * (stretto ? 1 - 0.7 * morbido(q) : 1);
    const giu = stretto ? 0 : morbido(q) * 0.12 * window.innerHeight;
    sfondo.style.opacity = String(luce * (1 - limita(e / 0.15)));
    sfondo.style.transform = `scaleX(-1) translateY(${giu}px)`;
    rotolaVia(e, luce, giu);
  }
  // la riga: compare (p) e poi sale e sparisce (q)
  const entra = limita((p - 0.35) / 0.3), esce = limita(q / 0.35);
  const tt = entra * (1 - esce);
  titolo.style.opacity = String(tt);
  titolo.style.transform = `translateY(${(1 - entra) * 24 - esce * 48}px)`;
  titolo.style.visibility = tt > 0 ? "" : "hidden";
  mostraBlocco(limita((q - 0.3) / 0.4));
}

// Tempo 5: il pallone ritagliato prende il posto di quello dello sfondo (stessa posizione e misura, girato a
// specchio come lo sfondo) e rotola verso destra fino a uscire: ruota di (spostamento / raggio) radianti.
function posizionePalla() {
  const W = window.innerWidth, H = window.innerHeight;
  const verticale = W / H <= 1;                                  // come "max-aspect-ratio: 1/1" nel CSS di .seq-sfondo
  const L = verticale ? 2.8 * W : Math.max(1.25 * W, 2.22 * H);  // larghezza dell'immagine di sfondo (background-size)
  const x0 = (verticale ? 0.30 * W : 0.20 * W) - 0.33 * L;      // background-position
  const y0 = (verticale ? 0.28 * H : 0.65 * H) - 0.7 * L / RAPPORTO;
  return { x: W - (x0 + PALLA.x * L), y: y0 + (PALLA.y * L) / RAPPORTO, d: PALLA.d * L };
}
function rotolaVia(e, luce, giu) {
  if (!palla) return;
  if (e <= 0) { palla.style.opacity = "0"; return; }
  const { x, y, d } = posizionePalla();
  const k = morbido(limita((e - 0.1) / 0.9));
  const dx = k * (window.innerWidth + d - x);                    // fino a uscire del tutto a destra
  palla.style.width = `${d}px`;
  palla.style.transform = `translate(${x - d / 2 + dx}px, ${y + giu - d / 2}px) rotate(${(dx / (d / 2)) * 180 / Math.PI}deg) scaleX(-1)`;
  palla.style.opacity = String(luce);
}

// titolo, pulsanti e giostra: v da 0 (invisibili, piu' in basso) a 1 (al loro posto). "visibile" fa girare la giostra.
function mostraBlocco(v) {
  if (!blocco) return;
  blocco.style.opacity = String(v);
  blocco.style.transform = `translateY(${(1 - v) * 40}px)`;
  blocco.style.visibility = v > 0 ? "visible" : "hidden";   // nel CSS parte nascosto
  blocco.style.pointerEvents = v > 0.5 ? "auto" : "none";
  blocco.classList.toggle("visibile", v > 0.5);
}

function avviaStatico() {
  document.documentElement.classList.add("apertura-statica");
  // animazioni ridotte: niente intro, solo il pallone sotto e subito titolo, pulsanti e giostra (ferma)
  nav.classList.remove("nascosta", "logo-in-volo");
  colonne.remove();
  if (blocco) blocco.classList.add("visibile");
}

async function avvia() {
  if (!sezione || !canvas || !video) { nav?.classList.remove("nascosta", "logo-in-volo"); return; }
  if (ridotto) { avviaStatico(); return; }
  nav.classList.add("nascosta", "logo-in-volo", "volo");
  dimensiona();
  video.src = sceglieVideo();
  video.load();
  video.addEventListener("ended", finisci);
  video.addEventListener("error", () => { if (stato === "video") finisci(); });
  salta.addEventListener("click", finisci);

  let inAttesa = false;
  window.addEventListener("scroll", () => {
    if (inAttesa) return;
    inAttesa = true;
    requestAnimationFrame(() => { inAttesa = false; aggiorna(); });
  }, { passive: true });
  window.addEventListener("resize", () => { dimensiona(); ultimoDisegnato = -1; aggiorna(); });
  if (!logoVolo.complete) logoVolo.addEventListener("load", aggiorna);

  const pronti = caricaFotogrammi().then(() => { ultimoDisegnato = -1; aggiorna(); });
  if (window.scrollY - sezione.offsetTop >= corsaRotola() || location.hash) {
    // si arriva gia' scesi (es. index.html#risultati): niente intro, il logo e' gia' formato
    stato = "finito";
    aspettaVideo().then(() => { video.removeAttribute("poster"); if (video.duration) video.currentTime = video.duration - 0.04; });
  }
  await Promise.race([Promise.all([pronti, aspettaVideo()]), aspetta(ATTESA_MASSIMA)]);
  aggiorna();
  colonne.classList.add("via");
  setTimeout(() => colonne.remove(), 1600);
}

avvia();
