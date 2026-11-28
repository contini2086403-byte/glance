import { test } from "node:test";
import assert from "node:assert/strict";
import { filtra, ordina, pagina, numeroPagine, inCSV, formatoMilioni, formatoPercentuale, scalaLog } from "../js/logica.js";

const G = [
  { id: 1, nome: "Anna Rossi", eta: 19, ruolo: "M", club: "A", campionato: "Serie A", minuti: 1500, valore: 2,
    prev: [4, 5, 6], min: [3, 3, 3], max: [6, 8, 9], cresc: [1, 1.5, 2] },
  { id: 2, nome: "Bruno Neri", eta: 25, ruolo: "D", club: "B", campionato: "LaLiga", minuti: 2000, valore: 8,
    prev: [9, 9, 9], min: [6, 6, 6], max: [12, 12, 12], cresc: [0.125, 0.125, 0.125] },
  { id: 3, nome: "Carlo Bianchi", eta: 21, ruolo: "F", club: "C", campionato: "Serie A", minuti: 400, valore: 12,
    prev: [15, 16, 17], min: [10, 10, 10], max: [20, 22, 24], cresc: [0.25, 0.33, 0.42] },
];
const BASE = { etaMin: 16, etaMax: 23, valoreMax: 10, minutiMin: 900, ruoli: [], campionato: "", testo: "" };

test("filtra applica età, valore e minuti", () => {
  assert.deepEqual(filtra(G, BASE).map(g => g.id), [1]);
});

test("filtra per ruolo, campionato e nome", () => {
  const largo = { ...BASE, etaMax: 40, valoreMax: 100, minutiMin: 0 };
  assert.deepEqual(filtra(G, { ...largo, ruoli: ["D", "F"] }).map(g => g.id), [2, 3]);
  assert.deepEqual(filtra(G, { ...largo, campionato: "Serie A" }).map(g => g.id), [1, 3]);
  assert.deepEqual(filtra(G, { ...largo, testo: "BIANCHI" }).map(g => g.id), [3]);
});

test("ordina per colonna e orizzonte", () => {
  assert.deepEqual(ordina(G, "cresc", "desc", 1).map(g => g.id), [1, 3, 2]);
  assert.deepEqual(ordina(G, "nome", "asc", 1).map(g => g.id), [1, 2, 3]);
  assert.deepEqual(ordina(G, "prev", "asc", 3).map(g => g.id), [1, 2, 3]);
});

test("pagina e numeroPagine", () => {
  const molti = Array.from({ length: 120 }, (_, i) => ({ id: i }));
  assert.equal(numeroPagine(molti), 3);
  assert.equal(pagina(molti, 3).length, 20);
  assert.equal(pagina(molti, 1)[0].id, 0);
  assert.equal(numeroPagine([]), 1);
});

test("inCSV usa ; e le virgolette", () => {
  const righe = inCSV([G[0]], 1).split("\n");
  assert.equal(righe.length, 2);
  assert.ok(righe[0].startsWith("nome;eta;ruolo"));
  assert.ok(righe[1].startsWith('"Anna Rossi";"19";"M"'));
  assert.ok(righe[1].endsWith('"100"'));
});

test("formati e scala logaritmica", () => {
  assert.equal(formatoMilioni(4.5, "it"), "4,5 M€");
  assert.equal(formatoMilioni(12.3, "en"), "€12M");
  assert.equal(formatoMilioni(null, "it"), "–");
  assert.equal(formatoPercentuale(0.784, "it"), "+78%");
  assert.equal(formatoPercentuale(-0.2, "en"), "-20%");
  assert.ok(Math.abs(scalaLog(10, 1, 100, 0, 200) - 100) < 1e-9);
});

test("formatoMilioni mostra '< 0,1' per valori positivi molto piccoli o zero", () => {
  assert.equal(formatoMilioni(0, "it"), "< 0,1 M€");
  assert.equal(formatoMilioni(0.04, "it"), "< 0,1 M€");
  assert.equal(formatoMilioni(0, "en"), "< €0.1M");
  assert.equal(formatoMilioni(0.05, "it"), "0,1 M€");
});

test("ordina: due valori mancanti sono pari (comparatore coerente)", () => {
  const A = [{ id: 1, nome: "A", valore: null }, { id: 2, nome: "B", valore: null }, { id: 3, nome: "C", valore: 5 }];
  assert.deepEqual(ordina(A, "valore", "asc", 1).map(g => g.id), [3, 1, 2]);
  assert.deepEqual(ordina(A, "valore", "desc", 1).map(g => g.id), [3, 1, 2]);
});

import { formatoIntero } from "../js/logica.js";
test("formatoIntero mette sempre il separatore delle migliaia", () => {
  assert.equal(formatoIntero(8517, "it"), "8.517");
  assert.equal(formatoIntero(8517, "en"), "8,517");
  assert.equal(formatoIntero(14, "it"), "14");
  assert.equal(formatoIntero(1234567, "it"), "1.234.567");
});

import { topCrescita, taccheLog, formatoTacca } from "../js/logica.js";
test("topCrescita: i primi n per crescita prevista dell'orizzonte, senza i dati mancanti", () => {
  const L = [
    { id: 1, cresc: [0.5, 0.1, null] },
    { id: 2, cresc: [null, 0.9, 0.2] },
    { id: 3, cresc: [2, -0.3, 0.4] },
    { id: 4, cresc: [-0.1, 0.2, 0.1] },
  ];
  assert.deepEqual(topCrescita(L, 1).map(g => g.id), [3, 1, 4]);          // il 2 non ha la previsione a +1
  assert.deepEqual(topCrescita(L, 2, 2).map(g => g.id), [2, 4]);
  assert.deepEqual(topCrescita(L, 3, 10).map(g => g.id), [3, 2, 4]);
  assert.deepEqual(L.map(g => g.id), [1, 2, 3, 4]);                       // la lista originale non cambia
  assert.equal(topCrescita(Array.from({ length: 40 }, (_, i) => ({ id: i, cresc: [i, i, i] })), 1).length, 25);
  assert.deepEqual(topCrescita([], 1), []);
});

test("taccheLog: 1-2-5 se c'è spazio, altrimenti solo potenze di 10", () => {
  assert.deepEqual(taccheLog(0.3, 30, 20), [0.5, 1, 2, 5, 10, 20]);
  assert.deepEqual(taccheLog(0.03, 300, 20), [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200]);
  assert.deepEqual(taccheLog(0.03, 300, 5), [0.1, 1, 10, 100]);
  assert.deepEqual(taccheLog(0.008, 900, 3), [0.01, 1, 100]);             // una potenza di 10 sì e una no
  assert.deepEqual(taccheLog(1.5, 9, 10), [2, 5]);
});

test("formatoTacca: etichette corte per l'asse (k€ sotto 0,1 M€, niente ',0')", () => {
  assert.equal(formatoTacca(0.05, "it"), "50 k€");
  assert.equal(formatoTacca(0.02, "en"), "€20k");
  assert.equal(formatoTacca(0.2, "it"), "0,2 M€");
  assert.equal(formatoTacca(1, "it"), "1 M€");
  assert.equal(formatoTacca(5, "en"), "€5M");
  assert.equal(formatoTacca(50, "it"), "50 M€");
});

import { dominioLog } from "../js/logica.js";
test("dominioLog: range della scala log con un po' di margine, ignorando zeri e mancanti", () => {
  const [a, b] = dominioLog([0.5, 0, null, 8, 2]);
  assert.ok(Math.abs(a - 0.4) < 1e-9 && Math.abs(b - 10) < 1e-9);         // 0,5 / 1,25 e 8 × 1,25
  const [c, d] = dominioLog([3, 3]);                                       // tutti uguali: almeno un fattore 4
  assert.ok(Math.abs(d / c - 4) < 1e-9 && Math.abs(Math.sqrt(c * d) - 3) < 1e-9);
  assert.deepEqual(dominioLog([0, null]), [0.1, 10]);                      // niente di positivo: un range di riserva
});

import { topGuadagno, valoreColonna as valoreCol2 } from "../js/logica.js";
test("topGuadagno: i primi n per guadagno previsto in euro (previsto - oggi), senza i dati mancanti", () => {
  const L = [
    { id: 1, valore: 0.1, prev: [2, 2, 2] },      // +1,9 M (tanta crescita %, pochi euro)
    { id: 2, valore: 20, prev: [35, null, 30] },  // +15 M
    { id: 3, valore: 5, prev: [9, 6, 4] },        // +4 M
    { id: 4, valore: 8, prev: [null, 9, 9] },
  ];
  assert.deepEqual(topGuadagno(L, 1).map(g => g.id), [2, 3, 1]);
  assert.deepEqual(topGuadagno(L, 2, 2).map(g => g.id), [1, 3]);
  assert.equal(valoreCol2(L[1], "guadagno", 1), 15);
  assert.equal(valoreCol2(L[1], "guadagno", 2), null);
});

test("filtra: valore minimo (esclude i valori quasi simbolici)", () => {
  const G2 = [{ id: 1, eta: 19, valore: 0.2, minuti: 1000, ruolo: "M", campionato: "A", nome: "a" },
              { id: 2, eta: 19, valore: 0.5, minuti: 1000, ruolo: "M", campionato: "A", nome: "b" }];
  const f = { etaMin: 16, etaMax: 23, valoreMin: 0.5, valoreMax: 10, minutiMin: 0, ruoli: [], campionato: "", testo: "" };
  assert.deepEqual(filtra(G2, f).map(g => g.id), [2]);
  const { valoreMin, ...senzaMin } = f;                         // senza valoreMin: nessun minimo
  assert.deepEqual(filtra(G2, senzaMin).map(g => g.id), [1, 2]);
});

test("intervallo ampio: soglia al 75% del rapporto massimo/minimo", async () => {
  const { rapportoBanda, sogliaBanda, bandaAmpia } = await import("../js/logica.js");
  const L = [1, 2, 3, 4, 5, 6, 7, 8].map(r => ({ min: [1], max: [r] }));
  assert.equal(rapportoBanda(L[3], 1), 4);
  assert.equal(rapportoBanda({ min: [0], max: [5] }, 1), Infinity);
  assert.equal(sogliaBanda(L, 1), 7);                      // 8 previsioni: le 2 piu' larghe (7 e 8) sono "ampie"
  assert.deepEqual(L.filter(g => bandaAmpia(g, 1, 7)).map(g => g.max[0]), [7, 8]);
});

test("formatoIntervallo: forma compatta della banda", async () => {
  const { formatoIntervallo } = await import("../js/logica.js");
  assert.equal(formatoIntervallo(2.64, 18.39, "it"), "2,6–18 M€");
  assert.equal(formatoIntervallo(2.64, 18.39, "en"), "€2.6–18M");
  assert.equal(formatoIntervallo(null, 3, "it"), "–");
});
