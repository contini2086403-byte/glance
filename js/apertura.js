// Apertura della home, in tre tempi.
// 1) ROTOLAMENTO comandato dallo scorrimento: i primi fotogrammi del video (il pallone che rotola) sono
//    immagini disegnate su un canvas; scorrendo avanti e indietro il pallone rotola avanti e indietro.
// 2) Quando il pallone "schizza via" la pagina si ferma e parte il VIDEO vero (il file originale 4K, la massima
//    qualita'), da quel punto fino al logo formato. Scorrere mentre va lo accelera; "Salta" va subito alla fine.
// 3) Finito il video la pagina si sblocca: la barra compare e, scorrendo, il logo grande vola nella barra
//    e compare il titolo.
const FOTOGRAMMI_ROTOLAMENTO = 48;   // fotogrammi 1..48 = i primi 2 secondi del video (24 al secondo)
const FPS = 24;
const ATTESA_MASSIMA = 2500;         // l'intro (colonne blu) aspetta al massimo 2,5 secondi
const VELOCITA_MASSIMA = 3;          // scorrendo durante il video lo si accelera fino a 3x
const CARICATORI = 6;
// posizione del logo (senza sottotitolo) nell'ultimo fotogramma, in frazioni dell'immagine 16:9
const LOGO = { x: 365 / 3840, y: 465 / 2160, w: 3040 / 3840, h: 970 / 2160 };
const RAPPORTO = 16 / 9;

const sezione = document.getElementById("apertura");
const canvas = document.getElementById("seq-canvas");
const video = document.getElementById("seq-video");
const logoVolo = document.getElementById("seq-logo");
const titolo = document.querySelector(".seq-titolo");
const scorri = document.querySelector(".seq-scorri");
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

// ---------- misure: tutto in pixel CSS; l'altezza della sezione e' 100vh + rotolamento + volo (stile.css) ----------
const corsaRotola = () => window.innerHeight * 1.2;   // quanto si scorre per far rotolare il pallone
const corsaVolo = () => window.innerHeight * 1.5;     // quanto si scorre per far volare il logo nella barra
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
    scorri.style.opacity = String(1 - limita(p / 0.1));
    scorri.style.visibility = p > 0.1 ? "hidden" : "";
    nav.classList.add("nascosta", "logo-in-volo");
    logoVolo.style.opacity = "0";
    titolo.style.opacity = "0";
    titolo.style.visibility = "hidden";
    if (stato === "finito") { video.style.opacity = "1"; }
    if (sfondo) sfondo.style.opacity = "0";
    return;
  }
  if (stato === "rotola") { partiVideo(); return; }      // arrivati in fondo al rotolamento: parte il video

  // FINITO: il logo vola nella barra, poi compare il titolo
  video.classList.add("visibile");
  canvas.classList.add("dietro");
  scorri.style.visibility = "hidden";
  const p = limita((s - corsaRotola()) / corsaVolo());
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
  if (sfondo) sfondo.style.opacity = String(0.9 * limita((p - 0.2) / 0.4));   // e al suo posto compare il pallone
  const tt = limita((p - 0.35) / 0.3);
  titolo.style.opacity = String(tt);
  titolo.style.transform = `translateY(${(1 - tt) * 24}px)`;
  titolo.style.pointerEvents = tt > 0.5 ? "auto" : "none";
  titolo.style.visibility = tt > 0 ? "" : "hidden";
}

function avviaStatico() {
  // animazioni ridotte: ultimo fotogramma attenuato, barra, logo e titolo subito visibili
  document.documentElement.classList.add("apertura-statica");
  nav.classList.remove("nascosta", "logo-in-volo");
  colonne.remove();
  scorri.remove();
  video.poster = "img/apertura_fine.webp";
  video.classList.add("visibile");
  dimensiona();
  window.addEventListener("resize", dimensiona);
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
  scorri.addEventListener("click", e => {
    e.preventDefault();
    window.scrollTo({ top: sezione.offsetTop + corsaRotola() * 0.5, behavior: "smooth" });
  });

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
