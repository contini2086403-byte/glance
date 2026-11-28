// Scheda del giocatore: giocatore.html?id=<player_id> -> dati/schede/<id>.json
import { avviaLingua, t, linguaCorrente, quandoCambiaLingua } from "./lingua.js";
import { caricaJSON, mostraErrore } from "./dati.js";
import { formatoMilioni, formatoPercentuale, formatoIntero, bandaAmpia } from "./logica.js?v=2";
import { graficoStorico, graficoRadar, barreMotivi } from "./grafici.js";

const STAGIONI_FUTURE = ["26/27", "27/28", "28/29"];
const $ = s => document.querySelector(s);
let g = null;
let soglie = null;   // soglie dell'"Intervallo ampio" per +1/+2/+3 anni (dati/home.json, calcolate su tutti i giocatori del 25/26)

// etichetta "Intervallo ampio" con la spiegazione del criterio (tooltip al passaggio del mouse o col tasto Tab)
function etichettaAmpia(soglia) {
  const s = document.createElement("span");
  s.className = "ampio sopra";
  s.tabIndex = 0;
  s.textContent = t("scheda.ampio");
  s.dataset.tip = t("scheda.ampio_tip").replace("{x}", soglia.toFixed(1).replace(".", linguaCorrente() === "it" ? "," : "."));
  s.setAttribute("aria-label", `${t("scheda.ampio")}: ${s.dataset.tip}`);
  return s;
}

function nonDisponibile(selettore) {
  const p = document.createElement("p");
  p.className = "nd";
  p.textContent = t("scheda.non_disponibile");
  $(selettore).replaceChildren(p);
}

function nomeFeature(f) {
  const n = t(`feature.${f}`);
  return n === `feature.${f}` ? f : n;
}

function disegna() {
  const l = linguaCorrente();
  document.title = `${g.nome} · Glance`;
  $("#nome").textContent = g.nome;
  $("#sottotitolo").textContent = [`${g.eta} ${t("scheda.anni")}`, t(`ruoli.${g.ruolo}`), g.club, g.campionato,
    `${formatoIntero(g.minuti, linguaCorrente())} ${t("scheda.minuti")}`].join(" · ");

  $("#oggi").textContent = `${t("scheda.oggi")}: ${formatoMilioni(g.valore, l)}`;
  $("#previsione").replaceChildren(...[0, 1, 2].map(i => {
    const d = document.createElement("div");
    d.className = "orizzonte";
    const et = document.createElement("span");
    et.className = "et";
    et.textContent = `+${i + 1} ${t(i === 0 ? "scheda.anno" : "scheda.anni")}`;
    const b = document.createElement("b");
    b.textContent = formatoMilioni(g.prev[i], l);
    const small = document.createElement("small");
    small.textContent = `${t("scheda.banda")}: ${formatoMilioni(g.min[i], l)} – ${formatoMilioni(g.max[i], l)} · ${formatoPercentuale(g.cresc[i])}`;
    d.append(et, b, small);
    if (soglie && soglie[i] && bandaAmpia(g, i + 1, soglie[i])) d.append(etichettaAmpia(soglie[i]));
    return d;
  }));

  if (g.storico && g.storico.length) {
    const previsioni = STAGIONI_FUTURE.map((s, i) => ({ stagione: s, prev: g.prev[i], min: g.min[i], max: g.max[i] }));
    graficoStorico($("#storico"), g.storico, previsioni, { formatoY: v => (v === 0 ? "0" : formatoMilioni(v, l)), etichetta: t("scheda.storico") });
  } else nonDisponibile("#storico");

  if (g.radar && g.radar.length) graficoRadar($("#radar"), g.radar.map(r => ({ etichetta: t(`statistiche.${r.stat}`), percentile: r.percentile })));
  else nonDisponibile("#radar");

  if (g.motivi && g.motivi.length) barreMotivi($("#motivi"), g.motivi.map(m => ({ ...m, feature: m.etichetta ? m.etichetta[l === "it" ? 0 : 1] : nomeFeature(m.feature) })), f => f, t("scheda.spinge_su"), t("scheda.spinge_giu"));
  else nonDisponibile("#motivi");

  const righe = [
    ["scheda.infortuni_stagione", g.infortuni?.giorni_stagione, v => `${Math.round(v)} ${t("scheda.giorni")}`],
    ["scheda.infortuni_carriera", g.infortuni?.giorni_carriera, v => `${Math.round(v)} ${t("scheda.giorni")}`],
    ["scheda.infortuni_numero", g.infortuni?.infortuni_carriera, v => String(Math.round(v))],
    ["scheda.contratto", g.contratto?.anni_rimasti, v => (v <= 0 ? t("scheda.in_scadenza") : `${v.toFixed(1).replace(".", l === "it" ? "," : ".")} ${t("scheda.anni")}`)],
  ];
  $("#contesto").replaceChildren(...righe.flatMap(([chiave, v, fmt]) => {
    const dt = document.createElement("dt");
    dt.textContent = t(chiave);
    const dd = document.createElement("dd");
    dd.textContent = v === null || v === undefined ? t("scheda.non_disponibile") : fmt(v);
    return [dt, dd];
  }));
}

async function avvia() {
  await avviaLingua();
  const id = new URLSearchParams(location.search).get("id");
  if (!id || !/^\d+$/.test(id)) {
    mostraErrore($("main"), "errori.giocatore");
    return;
  }
  try {
    g = await caricaJSON(`dati/schede/${id}.json`);
  } catch {
    mostraErrore($("main"), "errori.giocatore");
    return;
  }
  try { soglie = (await caricaJSON("dati/home.json")).soglie_banda || null; } catch { /* senza soglie niente etichetta */ }
  disegna();
  quandoCambiaLingua(disegna);
}

avvia();
