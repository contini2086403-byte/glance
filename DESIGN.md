# Sito di Glance: documento di design

*Data: 26/11/2026 · Stato: design approvato; stile scuro editoriale con apertura a sequenza*

## 1. Obiettivo

Un sito con due anime:
- **Vetrina** (home): racconta il progetto a professori, colleghi e recruiter.
- **Strumento** (Esplora + scheda giocatore): permette a un DS di filtrare i giocatori, vedere chi dovrebbe crescere di più e aprire la scheda di ognuno.

## 2. Decisioni prese

| Tema | Decisione |
|---|---|
| Pubblico | Vetrina **e** strumento per il DS |
| Dati | **Già pronti**: il modello gira in Python sul computer, il sito legge solo file JSON. Nessun server |
| Giocatori | **Tutti** quelli del 25/26 (~8.500, 14 campionati). In Esplora i filtri partono da "≤ 23 anni, ≤ 10 M" |
| Lingue | **Italiano e inglese**, con un pulsante IT/EN |
| Tecnologia | Sito semplice: **HTML + CSS + JavaScript**, senza framework e senza compilazione |
| Pubblicazione | Gratis su GitHub Pages (o Netlify) |
| Escluso per ora | Giocatori simili (gemelli storici), contratti, login, previsioni "dal vivo" |

## 3. Architettura

```
dati/ ──► modello finale (Python) ──► codice/esporta_sito.py ──► sito/dati/*.json ──► pagine del sito
```

1. **Progetto Python (com'è oggi).** Il modello finale (approccio iniziale + nuovi dati) produce le previsioni 25/26 con le bande.
2. **Ponte: `codice/esporta_sito.py` (nuovo).** Legge previsioni, dataset, storico del valore e modello, e scrive i file in `sito/dati/`. È l'unico punto di contatto tra il modello e il sito.
3. **Sito: `glance/sito/` (nuovo).**

```
sito/
├── DESIGN.md                    ← questo documento
├── index.html                   ← Home
├── esplora.html                 ← grafico + tabella + filtri
├── giocatore.html               ← scheda (giocatore.html?id=<player_id>)
├── stile.css                    ← colori, caratteri, impaginazione
├── js/
│   ├── lingua.js                ← cambio IT/EN, inserisce i testi nelle pagine
│   ├── dati.js                  ← carica i JSON e gestisce gli errori di caricamento
│   ├── home.js · esplora.js · giocatore.js
├── lingue/it.json · en.json     ← tutti i testi del sito
├── dati/                        ← SOLO generati da esporta_sito.py
│   ├── giocatori.json           ← una riga breve per giocatore (per Esplora)
│   ├── schede/<player_id>.json  ← dettagli, caricati solo all'apertura della scheda
│   └── home.json                ← numeri chiave e backtest
└── img/                         ← logo, immagini, video di apertura (da presentazione/)
```

**Dipendenza:** i dati definitivi richiedono il modello finale. Restano aperte due decisioni: uso del **valore di mercato attuale** e gestione dei **contratti**. Nel frattempo il sito si costruisce e si prova con le previsioni disponibili oggi; `esporta_sito.py` le sostituirà senza cambiare le pagine.

## 4. Dati per il sito

**`giocatori.json`**: un elemento per giocatore, con
id, nome, età (25/26), ruolo, club, campionato, minuti, valore oggi, e per +1/+2/+3 valore previsto, banda 80% (minimo e massimo) e crescita %.

**`schede/<id>.json`**: tutto quello che serve alla scheda:
- contesto: club, campionato, minuti, infortuni (giorni nella stagione, gravi, in carriera), ultimo trasferimento e costo, prestiti;
- storico del valore per stagione;
- radar: 6-8 statistiche in percentile rispetto ai giocatori dello stesso ruolo nella stessa stagione;
- "perché questa previsione": le 3-5 feature con il contributo più forte, in su e in giù. Sono calcolate con LightGBM (`pred_contrib=True`), senza librerie in più, e hanno un nome leggibile nelle due lingue.

**`home.json`**: numero di giocatori, campionati e stagioni; metriche del modello sul test; backtest (la lista fatta in un'estate passata con previsto e reale, più il guadagno totale).

I file si generano **solo** dallo script. Lo script controlla che i numeri esportati coincidano con le previsioni del modello.

## 5. Pagine

### Home (`index.html`): 7 sezioni in ordine
1. **Apertura**: logo/video, la frase principale e il pulsante "Esplora".
2. **Il problema**: tanti giovani in 14 campionati, poco tempo per osservarli.
3. **Come funziona**: 4 passaggi illustrati, cioè dati → statistiche per 90' e contesto → modello → previsione con banda.
4. **Numeri chiave**: presi da `home.json`.
5. **"Avrebbe funzionato?"**: il backtest, previsto contro reale.
6. **Limiti**: cosa il modello non sa fare e come leggere la banda.
7. **Chi siamo**: i testi li fornisce il gruppo.

### Esplora (`esplora.html`)
- **Filtri** (in alto): età, valore, ruolo, campionato, minuti minimi, orizzonte (+1/+2/+3) e ricerca per nome. Partono da età ≤ 23, valore ≤ 10 M, minuti ≥ 900 e orizzonte +1.
- **Grafico a manubri**: i 25 giocatori filtrati con la crescita prevista più alta per l'orizzonte scelto, una riga ciascuno. Su una scala logaritmica in M€ comune: cerchio vuoto bianco = valore di oggi, linea blu luminosa fino al punto blu = valore previsto, barra blu trasparente = banda all'80%; a destra la crescita % (verde/rossa). Tutta la riga è un link alla scheda (anche col tasto Tab). Il grafico si ridisegna sulla larghezza del contenitore (sul telefono la colonna dei nomi è di 110 px).
- **Tabella**: #, giocatore, età, ruolo, club, oggi, previsto, banda 80%, crescita %. Mostra 50 righe per pagina e si ordina cliccando le colonne; il pulsante "Scarica CSV" scarica la vista filtrata.
- Filtri, grafico e tabella restano sempre sincronizzati.

### Scheda (`giocatore.html?id=…`)
- **Intestazione e contesto**: nome, età, ruolo, club e campionato, minuti, infortuni, trasferimenti, prestiti.
- **Previsione**: oggi → +1/+2/+3, con la banda sempre accanto alla cifra.
- **Storico del valore**: linea delle stagioni, con la previsione tratteggiata e la banda in ombra.
- **Radar** delle statistiche (percentili per ruolo).
- **Perché questa previsione**: barre ↑/↓.

## 6. Lingue

- Nelle pagine ci sono solo chiavi (es. `data-testo="home.titolo"`); `lingua.js` le riempie da `it.json` o `en.json`.
- La lingua scelta si ricorda alla visita successiva. Se il browser non la conserva, si parte dall'italiano.
- Nomi di giocatori e club non si traducono; ruoli, etichette e nomi delle feature sì.

## 7. Errori e dati mancanti

- Un dato mancante per un giocatore (storico, infortuni, trasferimenti) mostra "dato non disponibile" nel riquadro, senza rompere la pagina.
- Se un file JSON non si carica, compare un messaggio chiaro, non una pagina bianca.
- Un `id` inesistente nella scheda mostra "giocatore non trovato" e un link a Esplora.

## 8. Stile: scuro "editoriale" (26/11/2026, sostituisce lo stile Apple chiaro)

Riferimento: williamsgptech.com. Tutto lo stile vive in `stile.css` (colori, caratteri, misure come variabili).

**Colori:** fondo blu notte `#010111` (lo stesso dei fotogrammi del logo, cosi' non si vedono bordi), sezioni alterne `#050B1F`,
schede `#0A1228`; testo `#F2F5FA`, secondario `#8E99B3`; accento blu `#2F6BFF` / `#5B8CFF`; crescita verde `#32D583`, calo rosso `#FF5A5F`.

**Caratteri:** titoli in *Inter Tight* sottile (300-400) con spaziatura stretta; testo in *Inter* (Google Fonts).

**Elementi tipici:** etichetta piccola in maiuscolo con **quadratino blu**; paragrafi grandi con la **prima frase bianca e il resto grigio**;
**numeri giganti** sottili con didascalia; righe separate da linee sottili (senza numeri 01, 02, ...); schede scure con freccia →;
pulsanti bianchi con angoli poco arrotondati.

**Barra "liquid glass" (tutte le pagine):** pillola scura semitrasparente con sfocatura, fissa in alto al centro:
logo · Come funziona · Risultati · Chi siamo · IT/EN · [Esplora] (bianco). Dopo 80 px di scorrimento si restringe a logo + Esplora;
si riapre passandoci sopra, con la tastiera o con un tocco. Sul telefono parte gia' compatta; aperta diventa di due righe
(logo + Esplora sopra, voci sotto). Sulla home e' invisibile finche' il logo non si e' formato (classe `nascosta`).
Il logo e' ritagliato dall'ultimo fotogramma del video (`img/logo.png`, sfondo trasparente).

**Apertura della home (rotolamento + video):** (1) il pallone che rotola (primi 48 fotogrammi, 2 s) e' comandato
dallo scorrimento: immagini AVIF disegnate su canvas (`img/sequenza/4k` 3840 px o `telefono` 1440 px, WebP di riserva);
(2) quando il pallone schizza via la pagina si ferma e parte il video vero dal secondo 2 (`img/apertura_4k_hevc.mp4`,
l'originale 4K non ricompresso; `apertura_4k.mp4` H.264 per i browser senza HEVC; `apertura_1440.mp4` per schermi
piccoli). Scorrere mentre va lo accelera, "Salta" va alla fine. (3) A video finito la pagina si sblocca, compare la
barra e, scorrendo, il logo grande vola nella barra e compare il titolo. Il server deve supportare le richieste
"Range" (GitHub Pages si'; in locale `server_locale.py`). Codice: `js/apertura.js`.

**Accessibilita':** contrasto del testo almeno 4,5:1 sul fondo scuro, focus visibile, navigazione da tastiera, testo alternativo.

## 9. Pubblicazione e aggiornamento

- **Vederlo in locale:** `python sito/server_locale.py` e aprire http://localhost:8765 (non tiene i file in cache, cosi' si vedono subito le modifiche).
- **Pubblicare:** caricare la cartella `sito/` su GitHub Pages o Netlify.
- **Aggiornare a ogni stagione:** rilanciare il modello, poi `python codice/esporta_sito.py`, poi ricaricare `sito/dati/`.

## 10. Controlli prima di dire "è pronto"

- `esporta_sito.py` verifica che i giocatori e le previsioni esportate coincidano con l'output del modello.
- Un filtro di prova in Esplora (es. ≤ 23 anni, ≤ 10 M, ≥ 900 minuti) restituisce gli stessi giocatori dello stesso filtro fatto in Python.
- Le tre pagine si provano nel browser, in entrambe le lingue e a larghezza da telefono.
- Si provano i casi limite: giocatore senza storico, `id` inesistente, file dati mancante.
