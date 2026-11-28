// Funzioni "pure" (non toccano la pagina): filtri, ordinamento, pagine, CSV, formati, scale.
// Sono testate in sito/test/logica.test.mjs  (node --test sito/test/*.test.mjs)
export const PER_PAGINA = 50;

// f = { etaMin, etaMax, valoreMin (facoltativo), valoreMax, minutiMin, ruoli: [], campionato: "", testo: "" }
export function filtra(giocatori, f) {
  const testo = (f.testo || "").trim().toLowerCase();
  return giocatori.filter(g =>
    g.eta >= f.etaMin && g.eta <= f.etaMax &&
    g.valore !== null && g.valore >= (f.valoreMin ?? 0) && g.valore <= f.valoreMax &&
    g.minuti >= f.minutiMin &&
    (f.ruoli.length === 0 || f.ruoli.includes(g.ruolo)) &&
    (!f.campionato || g.campionato === f.campionato) &&
    (!testo || g.nome.toLowerCase().includes(testo))
  );
}

// le colonne prev/min/max/cresc hanno un valore per orizzonte (h = 1, 2, 3)
export function valoreColonna(g, colonna, h) {
  // "guadagno" = quanti milioni guadagna il giocatore secondo la previsione (previsto - valore di oggi)
  if (colonna === "guadagno") {
    const p = g.prev[h - 1];
    return p === null || p === undefined || g.valore === null ? null : Math.round((p - g.valore) * 100) / 100;
  }
  if (colonna === "reale") return g.reale ? g.reale[h - 1] : null;   // valore poi raggiunto (solo stagioni passate)
  return ["prev", "min", "max", "cresc"].includes(colonna) ? g[colonna][h - 1] : g[colonna];
}

export function ordina(lista, colonna, verso, h) {
  const s = verso === "asc" ? 1 : -1;
  return [...lista].sort((a, b) => {
    const x = valoreColonna(a, colonna, h), y = valoreColonna(b, colonna, h);
    const xMancante = x === null || x === undefined, yMancante = y === null || y === undefined;
    if (xMancante && yMancante) return 0;                  // due dati mancanti sono pari
    if (xMancante) return 1;                               // i dati mancanti vanno sempre in fondo
    if (yMancante) return -1;
    if (typeof x === "string") return s * x.localeCompare(y);
    return s * (x - y);
  });
}

export function pagina(lista, n) {
  const inizio = (n - 1) * PER_PAGINA;
  return lista.slice(inizio, inizio + PER_PAGINA);
}

export function numeroPagine(lista) {
  return Math.max(1, Math.ceil(lista.length / PER_PAGINA));
}

// CSV con ";" (si apre bene con Excel in italiano)
export function inCSV(lista, h) {
  const intestazione = ["nome", "eta", "ruolo", "club", "campionato", "minuti", "valore_oggi_mln",
    `previsto_+${h}_mln`, "banda_min_mln", "banda_max_mln", "crescita_pct"];
  const conReale = lista.some(g => g.reale);                 // stagioni passate: anche il valore poi raggiunto
  if (conReale) intestazione.push(`reale_+${h}_mln`);
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const righe = lista.map(g => [g.nome, g.eta, g.ruolo, g.club, g.campionato, g.minuti, g.valore,
    g.prev[h - 1], g.min[h - 1], g.max[h - 1],
    g.cresc[h - 1] === null ? "" : Math.round(g.cresc[h - 1] * 100), ...(conReale ? [g.reale ? g.reale[h - 1] : ""] : [])].map(q).join(";"));
  return [intestazione.join(";"), ...righe].join("\n");
}

export function formatoMilioni(v, lingua) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  if (v >= 0 && v < 0.05) return lingua === "it" ? "< 0,1 M€" : "< €0.1M";   // la banda bassa è tagliata a 0
  const n = v >= 10 ? v.toFixed(0) : v.toFixed(1);
  return lingua === "it" ? `${n.replace(".", ",")} M€` : `€${n}M`;
}

export function formatoPercentuale(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  const n = Math.round(v * 100);
  return `${n > 0 ? "+" : ""}${n}%`;
}

export function scalaLog(v, min, max, a, b) {
  const t = (Math.log(v) - Math.log(min)) / (Math.log(max) - Math.log(min));
  return a + t * (b - a);
}

export function scalaLineare(v, min, max, a, b) {
  return max === min ? (a + b) / 2 : a + ((v - min) / (max - min)) * (b - a);
}

// numero intero con il separatore delle migliaia sempre presente (8.517 / 8,517)
export function formatoIntero(n, lingua) {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, lingua === "it" ? "." : ",");
}

// Grafico di Esplora: i primi n giocatori per crescita prevista all'orizzonte h (1, 2, 3).
// Chi non ha la previsione (crescita null) resta fuori; la lista di partenza non viene modificata.
export function topCrescita(lista, h, n = 25) {
  const conPrevisione = lista.filter(g => g.cresc[h - 1] !== null && g.cresc[h - 1] !== undefined);
  return ordina(conPrevisione, "cresc", "desc", h).slice(0, n);
}

// Tacche di un asse logaritmico tra min e max (esempio: 0,1 · 0,2 · 0,5 · 1 · 2 · 5 · 10 ...).
// Se sono più di maxTacche (poco spazio, per esempio sul telefono) si tengono solo le potenze di 10;
// se sono ancora troppe, una potenza di 10 ogni 2 (o 3, ...), tenendo sempre l'1 quando è nel range.
export function taccheLog(min, max, maxTacche) {
  const limite = Math.max(1, maxTacche);
  const tutte = [], potenze = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
    for (const m of [1, 2, 5]) {
      const v = Number((m * 10 ** e).toPrecision(12));   // toPrecision toglie gli errori di arrotondamento (0.30000000004)
      if (v < min || v > max) continue;
      tutte.push(v);
      if (m === 1) potenze.push({ v, e });
    }
  }
  if (tutte.length <= limite) return tutte;
  const passo = Math.ceil(potenze.length / limite);       // 1 = tutte le potenze di 10, 2 = una sì e una no...
  const scelte = potenze.filter(p => ((p.e % passo) + passo) % passo === 0).map(p => p.v);
  if (scelte.length === 0 && potenze.length) return [potenze[Math.floor(potenze.length / 2)].v];
  return scelte;
}

// Etichetta corta per le tacche dell'asse: sotto 0,1 M€ in migliaia (50 k€), e "1 M€" invece di "1,0 M€"
export function formatoTacca(v, lingua) {
  if (v < 0.1) {
    const k = Math.round(v * 1000);
    return lingua === "it" ? `${k} k€` : `€${k}k`;
  }
  return formatoMilioni(v, lingua).replace(/[.,]0(?!\d)/, "");
}

// Range [min, max] di un asse logaritmico che contiene tutti i valori positivi (lo zero sulla scala log non esiste),
// allargato di un margine da ogni lato e largo almeno un fattore rapportoMinimo (così c'è sempre qualche tacca).
export function dominioLog(valori, margine = 1.25, rapportoMinimo = 4) {
  const positivi = valori.filter(v => typeof v === "number" && v > 0);
  if (positivi.length === 0) return [0.1, 10];
  let min = Math.min(...positivi) / margine, max = Math.max(...positivi) * margine;
  if (max / min < rapportoMinimo) {
    const centro = Math.sqrt(min * max), meta = Math.sqrt(rapportoMinimo);   // si allarga attorno al centro (media geometrica)
    min = centro / meta;
    max = centro * meta;
  }
  return [min, max];
}

// i primi n giocatori per guadagno previsto in euro (previsto - oggi) all'orizzonte h, senza i dati mancanti
export function topGuadagno(lista, h, n = 25) {
  const conPrevisione = lista.filter(g => valoreColonna(g, "guadagno", h) !== null);
  return ordina(conPrevisione, "guadagno", "desc", h).slice(0, n);
}

// ---------- "Intervallo ampio" ----------
// Quanto e' larga la banda all'80%: rapporto massimo / minimo (minimo 0 = larghissima).
export function rapportoBanda(g, h) {
  const mi = g.min[h - 1], ma = g.max[h - 1];
  if (mi === null || mi === undefined || ma === null || ma === undefined) return null;
  return mi > 0 ? ma / mi : Infinity;
}
// Soglia sopra la quale sta il 25% delle previsioni con la banda piu' larga (stesso orizzonte, stessa lista).
export function sogliaBanda(lista, h, quota = 0.75) {
  const r = lista.map(g => rapportoBanda(g, h)).filter(v => v !== null).sort((a, b) => a - b);
  return r.length ? r[Math.min(r.length - 1, Math.floor(quota * r.length))] : Infinity;
}
export function bandaAmpia(g, h, soglia) {
  const r = rapportoBanda(g, h);
  return r !== null && r >= soglia;
}

// Intervallo compatto, es. "2,6–18 M€" (italiano) o "€2.6–18M" (inglese): stessi arrotondamenti di formatoMilioni.
export function formatoIntervallo(min, max, lingua) {
  if ([min, max].some(v => v === null || v === undefined || Number.isNaN(v))) return "–";
  const n = v => (v >= 0 && v < 0.05 ? "<0.1" : v >= 10 ? v.toFixed(0) : v.toFixed(1));
  return lingua === "it" ? `${n(min).replace(".", ",")}–${n(max).replace(".", ",")} M€` : `€${n(min)}–${n(max)}M`;
}
