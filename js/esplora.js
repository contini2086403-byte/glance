// Pagina Esplora: filtri -> grafico a manubri (i 25 che crescono di più) + tabella (sempre sincronizzati), CSV della vista filtrata.
import { avviaLingua, t, linguaCorrente, quandoCambiaLingua } from "./lingua.js";
import { caricaJSON, mostraErrore } from "./dati.js";
import { filtra, ordina, pagina, numeroPagine, inCSV, formatoMilioni, formatoPercentuale, PER_PAGINA, formatoIntero,
  topCrescita, topGuadagno, valoreColonna, formatoTacca, sogliaBanda, bandaAmpia } from "./logica.js?v=2";
import { graficoManubri } from "./grafici.js";

const N_GRAFICO = 25;              // righe del grafico: di più diventa una lista illeggibile, la tabella li mostra tutti
const stato = {
  f: { etaMin: 16, etaMax: 23, valoreMin: 0.5, valoreMax: 10, minutiMin: 900, ruoli: [], campionato: "", testo: "" },
  h: 1, colonna: "cresc", verso: "desc", pagina: 1,
};
let tutti = [];
let oggi = [];                     // giocatori del 25/26 (dati/giocatori.json)
const cacheStagioni = {};          // stagioni passate già scaricate (dati/stagioni/<anno>.json)
let stagionePassata = null;        // null = oggi; altrimenti { anno, stagione }
const STAGIONE_OGGI = "25/26";
let filtrati = [];
let larghezzaGrafico = 0;          // larghezza (px) con cui è stato disegnato il grafico l'ultima volta
const $ = s => document.querySelector(s);

function leggiFiltri() {
  stato.f.etaMax = Number($("#f-eta").value);
  stato.f.valoreMin = Number($("#f-valore-min").value);
  stato.f.valoreMax = Number($("#f-valore").value);
  stato.f.minutiMin = Number($("#f-minuti").value);
  stato.f.campionato = $("#f-campionato").value;
  stato.f.testo = $("#f-testo").value;
  stato.f.ruoli = [...document.querySelectorAll("#f-ruoli input:checked")].map(c => c.value);
  stato.h = Number(document.querySelector("#f-orizzonte input:checked").value);
  stato.pagina = 1;
}

// menu "Previsioni fatte a fine ...": oggi + le stagioni passate (previsioni "come allora")
function riempiStagioni(indice) {
  const oggiOpt = document.createElement("option");
  oggiOpt.value = "";
  oggiOpt.textContent = t("esplora.stagione_oggi").replace("{s}", STAGIONE_OGGI);
  $("#f-stagione").replaceChildren(oggiOpt, ...indice.map(s => {
    const o = document.createElement("option");
    o.value = s.anno;
    o.textContent = s.stagione;
    return o;
  }));
  if (stagionePassata) $("#f-stagione").value = stagionePassata.anno;
}

async function cambiaStagione(indice) {
  const anno = $("#f-stagione").value;
  if (!anno) {
    stagionePassata = null;
    tutti = oggi;
  } else {
    if (!cacheStagioni[anno]) cacheStagioni[anno] = await caricaJSON(`dati/stagioni/${anno}.json`);
    stagionePassata = indice.find(s => String(s.anno) === anno);
    tutti = cacheStagioni[anno];
  }
  const campionato = $("#f-campionato").value;
  riempiCampionati();
  if ([...$("#f-campionato").options].some(o => o.value === campionato)) $("#f-campionato").value = campionato;
  document.querySelectorAll(".col-reale").forEach(c => { c.hidden = !stagionePassata; });
  leggiFiltri();
  aggiorna();
}

function mostraNotaStagione() {
  const nota = $("#nota-stagione");
  nota.hidden = !stagionePassata;
  if (!stagionePassata) return;
  const ignoto = filtrati.length > 0 && filtrati.every(g => !g.reale || g.reale[stato.h - 1] === null);
  nota.textContent = t("esplora.nota_passato").replace("{s}", stagionePassata.stagione) + (ignoto ? t("esplora.reale_mancante") : "");
}

function mostraValoriFiltri() {
  $("#v-eta").textContent = stato.f.etaMax;
  $("#v-valore-min").textContent = formatoMilioni(stato.f.valoreMin, linguaCorrente());
  $("#v-valore").textContent = formatoMilioni(stato.f.valoreMax, linguaCorrente());
  $("#v-minuti").textContent = formatoIntero(stato.f.minutiMin, linguaCorrente());
}

// Grafico a manubri: i 25 giocatori (della lista filtrata) con la crescita prevista più alta per l'orizzonte scelto.
// Ogni riga va dal valore di oggi a quello previsto; la tabella sotto contiene comunque tutti i filtrati.
function disegnaGrafico() {
  const l = linguaCorrente(), h = stato.h;
  const contenitore = $("#grafico");
  larghezzaGrafico = contenitore.clientWidth;
  // di solito i 25 con la crescita prevista più alta; se la tabella è ordinata per valore, i 25 più costosi (i nomi noti)
  const scelti = stato.colonna === "valore" ? ordina(filtrati, "valore", stato.verso, h).slice(0, N_GRAFICO) : topCrescita(filtrati, h, N_GRAFICO);
  const righe = scelti.map(g => {
    const valori = {
      nome: g.nome, oggi: formatoMilioni(g.valore, l), previsto: formatoMilioni(g.prev[h - 1], l),
      crescita: formatoPercentuale(g.cresc[h - 1]), min: formatoMilioni(g.min[h - 1], l), max: formatoMilioni(g.max[h - 1], l),
    };
    return { id: g.id, nome: g.nome, oggi: g.valore, previsto: g.prev[h - 1], min: g.min[h - 1], max: g.max[h - 1],
      crescita: g.cresc[h - 1], testoCrescita: valori.crescita, descrizione: riempi(t("esplora.riga_aria"), valori) };
  });
  graficoManubri(contenitore, righe, {
    formatoTacca: v => formatoTacca(v, l),
    titoloAsse: t("esplora.asse_valore"),
    intestazioneNome: t("col.nome"),
    intestazioneCrescita: t("col.cresc"),
    descrizione: riempi(t("esplora.grafico_aria"), { n: righe.length, h: t(h === 1 ? "esplora.anno1" : `esplora.anni${h}`) }),
    testoVuoto: t("esplora.vuoto"),
  });
  $("#nota-grafico").textContent = filtrati.length > righe.length && righe.length > 0
    ? riempi(t(stato.colonna === "valore" ? "esplora.nota_punti_valore" : "esplora.nota_punti"), { n: formatoIntero(righe.length, l) }) : "";
}

// guadagno previsto in euro con il segno, es. "+79 M€"
function guadagnoTesto(g, h, l) {
  const v = valoreColonna(g, "guadagno", h);
  if (v === null) return "–";
  return (v >= 0 ? "+" : "−") + formatoMilioni(Math.abs(v), l);
}

// sostituisce {nome}, {n}, ... in un testo delle lingue con i valori dati
function riempi(s, valori) {
  return s.replace(/\{(\w+)\}/g, (tutto, k) => (k in valori ? valori[k] : tutto));
}

// il grafico è disegnato sulla larghezza vera del contenitore: se la larghezza cambia (finestra, telefono ruotato) si ridisegna
function seguiLarghezza() {
  let attesa = 0;
  const controlla = () => {
    if ($("#grafico").clientWidth === larghezzaGrafico) return;   // cambia solo l'altezza: niente da rifare
    cancelAnimationFrame(attesa);
    attesa = requestAnimationFrame(disegnaGrafico);
  };
  if ("ResizeObserver" in window) new ResizeObserver(controlla).observe($("#grafico"));
  else window.addEventListener("resize", controlla);
  // i nomi lunghi si accorciano misurando il testo: quando il font Inter è arrivato le misure cambiano, quindi si ridisegna
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(disegnaGrafico);
}

// soglia dell'"Intervallo ampio" per la stagione mostrata e l'orizzonte scelto (calcolata su tutti i giocatori, non sui filtrati)
const soglie = new Map();
function sogliaAttuale(h) {
  const chiave = `${stagionePassata ? stagionePassata.anno : "oggi"}-${h}`;
  if (!soglie.has(chiave)) soglie.set(chiave, sogliaBanda(tutti, h));
  return soglie.get(chiave);
}
function etichettaAmpia(soglia) {
  const s = document.createElement("span");
  s.className = "ampio";
  s.tabIndex = 0;
  s.textContent = t("esplora.ampio");
  const x = Number.isFinite(soglia) ? soglia.toFixed(1).replace(".", linguaCorrente() === "it" ? "," : ".") : "–";
  s.dataset.tip = t("esplora.ampio_tip").replace("{x}", x);
  s.setAttribute("aria-label", `${t("esplora.ampio")}: ${s.dataset.tip}`);
  return s;
}

// scelte rapide: si riparte dai filtri di base (eta' <= 23, 0,5-10 M€, almeno 900 minuti, tutti i campionati) e si cambia una cosa
function sceltaRapida(nome) {
  $("#f-eta").value = 23; $("#f-valore-min").value = 0.5; $("#f-valore").value = 10; $("#f-minuti").value = 900;
  $("#f-campionato").value = ""; $("#f-testo").value = "";
  document.querySelectorAll("#f-ruoli input").forEach(c => { c.checked = false; });
  if (nome === "u20") $("#f-eta").value = 19;
  const campionato = { serieb: "Serie B", eredivisie: "Eredivisie" }[nome];
  if (campionato && [...$("#f-campionato").options].some(o => o.value === campionato)) $("#f-campionato").value = campionato;
  if (nome === "crescita") $("#f-valore").value = $("#f-valore").max;   // tutti i valori: chi cresce di piu' in assoluto
  stato.colonna = "cresc";
  stato.verso = "desc";
  leggiFiltri();
  aggiorna();
  segnaRapido(nome);
  if (nome === "crescita") $("#grafico").scrollIntoView({ behavior: "smooth", block: "center" });
}
function segnaRapido(nome) {
  document.querySelectorAll("[data-rapido]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.rapido === nome)));
}

function disegnaTabella() {
  const l = linguaCorrente(), h = stato.h;
  const soglia = sogliaAttuale(h);
  const inizio = (stato.pagina - 1) * PER_PAGINA;
  const righe = pagina(ordina(filtrati, stato.colonna, stato.verso, h), stato.pagina).map((g, i) => {
    const tr = document.createElement("tr");
    const celle = [inizio + i + 1, null, g.eta, t(`ruoli.${g.ruolo}`), g.club, formatoMilioni(g.valore, l),
      formatoMilioni(g.prev[h - 1], l), `${formatoMilioni(g.min[h - 1], l)} – ${formatoMilioni(g.max[h - 1], l)}`,
      formatoPercentuale(g.cresc[h - 1])];
    if (stagionePassata) celle.push(formatoMilioni(valoreColonna(g, "reale", h), l));   // valore poi raggiunto
    celle.push(guadagnoTesto(g, h, l));
    const jGuadagno = celle.length - 1;
    celle.forEach((c, j) => {
      const td = document.createElement("td");
      if (j === 7 && bandaAmpia(g, h, soglia)) {     // banda tra il 25% piu' larghe: etichetta "Intervallo ampio"
        td.append(c, " ", etichettaAmpia(soglia));
      } else if (j === 1 && g.scheda === false) {
        td.textContent = g.nome;                      // stagione passata: la scheda esiste solo per i giocatori di oggi
      } else if (j === 1) {
        const a = document.createElement("a");
        a.href = `giocatore.html?id=${g.id}`;
        a.textContent = g.nome;
        td.appendChild(a);
      } else {
        td.textContent = c;
      }
      if (j >= 5) td.className = "num";
      if (j === 8 && g.cresc[h - 1] !== null) td.classList.add(g.cresc[h - 1] >= 0 ? "su" : "giu");
      if (j === jGuadagno && valoreColonna(g, "guadagno", h) !== null) td.classList.add(valoreColonna(g, "guadagno", h) >= 0 ? "su" : "giu");
      if (stagionePassata && j === 9) {               // reale: verde se il giocatore è davvero cresciuto
        const v = valoreColonna(g, "reale", h);
        if (v !== null && v !== undefined) td.classList.add(v >= g.valore ? "su" : "giu");
      }
      tr.appendChild(td);
    });
    return tr;
  });
  $("#tabella tbody").replaceChildren(...righe);
  $("#conteggio").textContent = t("esplora.conteggio").replace("{n}", formatoIntero(filtrati.length, linguaCorrente()));
  $("#pagina").textContent = `${stato.pagina} / ${numeroPagine(filtrati)}`;
  $("#prec").disabled = stato.pagina <= 1;
  $("#succ").disabled = stato.pagina >= numeroPagine(filtrati);
  document.querySelectorAll("#tabella th[data-colonna]").forEach(th => {
    th.setAttribute("aria-sort", th.dataset.colonna === stato.colonna ? (stato.verso === "asc" ? "ascending" : "descending") : "none");
  });
}

function aggiorna() {
  filtrati = filtra(tutti, stato.f);
  mostraValoriFiltri();
  mostraNotaStagione();
  disegnaGrafico();
  disegnaTabella();
}

function scaricaCSV() {
  const csv = inCSV(ordina(filtrati, stato.colonna, stato.verso, stato.h), stato.h);
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `glance_esplora_${stagionePassata ? stagionePassata.stagione.replace("/", "-") : "oggi"}_+${stato.h}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function riempiCampionati() {
  const tuttiOpt = document.createElement("option");
  tuttiOpt.value = "";
  tuttiOpt.dataset.testo = "esplora.tutti_campionati";
  tuttiOpt.textContent = t("esplora.tutti_campionati");
  const nomi = [...new Set(tutti.map(g => g.campionato))].sort((a, b) => a.localeCompare(b));
  $("#f-campionato").replaceChildren(tuttiOpt, ...nomi.map(n => {
    const o = document.createElement("option");
    o.value = n;
    o.textContent = n;
    return o;
  }));
}

async function avvia() {
  await avviaLingua();
  try {
    oggi = tutti = await caricaJSON("dati/giocatori.json");
  } catch {
    mostraErrore($("main"), "errori.dati");
    return;
  }
  riempiCampionati();
  let indice = [];
  try { indice = await caricaJSON("dati/stagioni/indice.json"); } catch { /* senza stagioni passate resta solo "oggi" */ }
  riempiStagioni(indice);
  $("#f-stagione").addEventListener("change", () => cambiaStagione(indice).catch(() => mostraErrore($("main"), "errori.dati")));
  document.querySelectorAll("#filtri input, #filtri select:not(#f-stagione)").forEach(c => c.addEventListener("input", () => {
    if (!c.closest("#f-orizzonte")) segnaRapido(null);     // filtri cambiati a mano: nessuna scelta rapida e' piu' attiva
    leggiFiltri(); aggiorna();
  }));
  document.querySelectorAll("[data-rapido]").forEach(b => b.addEventListener("click", () => sceltaRapida(b.dataset.rapido)));
  document.querySelectorAll("#tabella th[data-colonna] button").forEach(b => b.addEventListener("click", () => {
    const c = b.parentElement.dataset.colonna;
    stato.verso = stato.colonna === c && stato.verso === "desc" ? "asc" : "desc";
    stato.colonna = c;
    stato.pagina = 1;
    disegnaTabella();
  }));
  $("#prec").addEventListener("click", () => { stato.pagina -= 1; disegnaTabella(); });
  $("#succ").addEventListener("click", () => { stato.pagina += 1; disegnaTabella(); });
  $("#scarica").addEventListener("click", scaricaCSV);
  // "Nomi più noti": niente tetto di valore e di minuti, ordinati dal più costoso -> in cima i giocatori conosciuti
  $("#noti").addEventListener("click", () => {
    segnaRapido(null);
    $("#f-valore").value = $("#f-valore").max;
    $("#f-minuti").value = 0;
    leggiFiltri();
    stato.colonna = "valore";
    stato.verso = "desc";
    aggiorna();
    $("#tabella").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  quandoCambiaLingua(() => { riempiStagioni(indice); aggiorna(); });
  leggiFiltri();
  aggiorna();
  seguiLarghezza();
}

avvia();
