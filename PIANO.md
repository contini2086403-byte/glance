# Sito di Glance: piano di lavoro

> **Per chi esegue (agente):** SOTTO-SKILL RICHIESTA: usare superpowers:subagent-driven-development (consigliata) oppure superpowers:executing-plans per eseguire il piano un task alla volta. I passi usano le caselle (`- [ ]`) per tenere traccia.

**Obiettivo:** costruire il sito di Glance (home vetrina + Esplora + scheda giocatore, IT/EN, stile Apple) che legge le previsioni del modello finale da file JSON già pronti.

**Architettura:** uno script Python (`codice/esporta_sito.py`, con l'aiuto di `codice/sito_previsioni.py`) usa i modelli in `modelli/valore/` e scrive `sito/dati/*.json`. Il sito (`sito/`) è HTML + CSS + JavaScript (moduli ES), senza framework né compilazione. I grafici sono SVG disegnati a mano, senza librerie esterne.

**Tecnologie:** Python 3.14 (`.venv`), pandas, LightGBM 4.7, unittest (libreria standard); HTML5, CSS, JavaScript ES2022; Node 26 solo per i test (`node --test`); ffmpeg per il video.

**Riferimenti:** `sito/DESIGN.md` (design e stile approvati). Tutti i comandi si lanciano dalla cartella `~/Desktop/glance`.

**Nota:** la cartella `glance` **non è un repository git**, quindi nessun passo fa commit. Al posto del commit, ogni task finisce con un controllo.

---

## Mappa dei file

| File | Responsabilità |
|---|---|
| `codice/sito_previsioni.py` (nuovo) | Giocatori del 25/26 con le feature, previsioni +1/+2/+3 del modello finale, banda 80%, "motivi" della previsione |
| `codice/esporta_sito.py` (nuovo) | Assembla e scrive `giocatori.json`, `schede/<id>.json`, `home.json`; verifica i numeri |
| `codice/test_esporta_sito.py` (nuovo) | Test delle funzioni pure di `esporta_sito.py` |
| `sito/package.json` (nuovo) | Dice a Node che i `.js` sono moduli ES (serve solo ai test) |
| `sito/js/logica.js` (nuovo) | Funzioni pure: filtri, ordinamento, pagine, CSV, formati, scale |
| `sito/test/logica.test.mjs` (nuovo) | Test di `logica.js` |
| `sito/js/lingua.js` (nuovo) | Cambio IT/EN, inserisce i testi nelle pagine |
| `sito/js/dati.js` (nuovo) | Caricamento dei JSON e messaggio d'errore |
| `sito/js/grafici.js` (nuovo) | Grafico a punti, storico, radar, barre dei motivi (SVG) |
| `sito/js/home.js`, `esplora.js`, `giocatore.js` (nuovi) | Logica di ogni pagina |
| `sito/lingue/it.json`, `en.json` (nuovi) | Tutti i testi |
| `sito/stile.css` (nuovo) | Stile Apple |
| `sito/index.html`, `esplora.html`, `giocatore.html` (nuovi) | Le tre pagine |
| `sito/img/apertura.mp4`, `apertura.jpg` (nuovi) | Video del logo ridotto + immagine di riserva |
| `README.md` (modifica) | Comandi per esportare e vedere il sito |

---

### Task 1: Video e immagine di apertura

**File:**
- Crea: `sito/img/apertura.mp4`, `sito/img/apertura.jpg`

- [ ] **Passo 1: Ridurre il video per il web (1080p, senza audio)**

```bash
mkdir -p sito/img
ffmpeg -y -i "presentazione/hf_20261122_194355_1121616c-38fa-4f8e-9dca-b7e78fe03766.mp4" -vf "scale=1920:-2,fps=30" -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -movflags +faststart -an sito/img/apertura.mp4
```

- [ ] **Passo 2: Immagine fissa dall'ultimo fotogramma (logo completo)**

```bash
ffmpeg -y -ss 8.5 -i "presentazione/hf_20261122_194355_1121616c-38fa-4f8e-9dca-b7e78fe03766.mp4" -frames:v 1 -vf scale=1920:-2 -q:v 3 sito/img/apertura.jpg
```

- [ ] **Passo 3: Controllo**

Lancia: `ls -la sito/img`
Atteso: `apertura.mp4` sotto i 4 MB e `apertura.jpg` sotto i 400 KB. Se il video supera i 4 MB, rifai il passo 1 con `-crf 32`.

---

### Task 2: Previsioni del modello finale per il 25/26

**File:**
- Crea: `codice/sito_previsioni.py`

- [ ] **Passo 1: Scrivere il modulo**

```python
"""
sito_previsioni.py
==================
Previsioni del MODELLO FINALE (approccio iniziale: percentile di valore tra coetanei, modelli in
modelli/valore/) per i giocatori del 25/26, con banda all'80% e "motivi" della previsione.
Usato da esporta_sito.py; non si lancia da solo.

Il mercato futuro non si conosce: per riconvertire il percentile in euro si usa la tabella dei
coetanei piu' recente (25/26).
"""
import json, pickle
import numpy as np, pandas as pd
import build_dataset_v2 as BD
import train_lgb_v2 as T
import conformal as C
import infortuni_v2 as INJ
import dati_nuovi_v2 as NEW

MODEL_DIR = "modelli/valore"
STEPS = [1, 2, 3]
STAGIONE_COORTE = "25/26"


def feature_cols():
    """Le feature usate dal modello finale (le stesse dell'addestramento)."""
    with open(f"{MODEL_DIR}/feature_cols.json") as f:
        return json.load(f)


def load_models():
    """{passo: {"model", "conf", "spearman_val"}} per +1, +2, +3 anni."""
    with open(f"{MODEL_DIR}/results.json") as f:
        res = {r["step"]: r for r in json.load(f)}
    out = {}
    for k in STEPS:
        with open(f"{MODEL_DIR}/lgb_t{k}.pkl", "rb") as f:
            out[k] = {"model": pickle.load(f), "conf": res[k]["conf"], "spearman_val": res[k]["spearman"]}
    return out


def players_2526():
    """Una riga per ogni giocatore che ha giocato nel 25/26 (con valore di mercato > 0), con le stesse
    feature degli esempi di addestramento (build_dataset_v2 + infortuni + trasferimenti)."""
    df = BD.prepare()
    last = df["season_num"].max()
    rows = []
    for pid, pdf in df.groupby("player_id"):
        pdf = pdf.sort_values("season_num").reset_index(drop=True)
        if pdf.iloc[-1]["season_num"] != last:
            continue
        t = len(pdf) - 1
        row = pdf.iloc[t]
        e = BD._input_vector(pdf, t, row)
        e.update({"player_id": int(pid), "season_num_t": int(last), "age_int_t0": int(round(row["age_exact"])),
                  "nome": row["name"], "club": row["team_name"], "campionato": row["league_name"],
                  "ruolo": row["position"], "eta": float(row["age_exact"]),
                  "minuti": float(row["minutesPlayed"]), "cur_value": float(row["tm_value_mln"])})
        rows.append(e)
    X = pd.DataFrame(rows)
    X = X[X["cur_value"] > 0].reset_index(drop=True)
    X = INJ.add_injury_features(X)
    X = NEW.add_new_features(X, which=("T",))
    return X


def predict(X, models, feats):
    """Per ogni passo k: valore previsto (prev_k), banda 80% (min_k, max_k), crescita (cresc_k)."""
    out = pd.DataFrame(index=X.index)
    for k, m in models.items():
        pct = np.clip(m["model"].predict(X[feats]), 0, 1)
        eur = T.pct_to_eur_vec(pct, (X["age_int_t0"] + k).values, [STAGIONE_COORTE] * len(X))
        q = C.apply_mondrian(X["age_int_t0"].values, X["cur_value"].values, m["conf"])
        out[f"prev_{k}"] = eur
        out[f"min_{k}"] = np.maximum(np.expm1(np.log1p(eur) - q), 0)   # un valore non puo' essere negativo
        out[f"max_{k}"] = np.expm1(np.log1p(eur) + q)
        out[f"cresc_{k}"] = eur / X["cur_value"].values - 1
    return out


def motivi(X, model, feats, n_su=3, n_giu=2):
    """Per ogni giocatore: le feature che spingono di piu' la previsione in su (n_su) e in giu' (n_giu),
    calcolate da LightGBM (pred_contrib=True, l'ultima colonna e' la base e si scarta)."""
    contrib = model.predict(X[feats], pred_contrib=True)[:, :-1]
    out = []
    for riga in contrib:
        ordine = np.argsort(riga)
        su = [i for i in ordine[::-1][:n_su] if riga[i] > 0]
        giu = [i for i in ordine[:n_giu] if riga[i] < 0]
        out.append([{"feature": feats[i], "effetto": round(float(riga[i]), 4)} for i in su + giu])
    return out
```

- [ ] **Passo 2: Prova veloce**

Lancia:
```bash
.venv/bin/python -c "
import os, sys; os.chdir(os.path.expanduser('~/Desktop/glance')); sys.path.insert(0, 'codice')
import warnings; warnings.filterwarnings('ignore')
import sito_previsioni as SP
f = SP.feature_cols(); m = SP.load_models(); X = SP.players_2526(); P = SP.predict(X, m, f)
print(len(X), 'giocatori'); print(P[['prev_1','min_1','max_1','cresc_1']].describe().round(2))
print(SP.motivi(X.head(2), m[1]['model'], f))
assert (P['min_1'] <= P['prev_1']).all() and (P['prev_1'] <= P['max_1']).all()
"
```
Atteso: circa 8.500 giocatori, nessun errore, `min_1 ≤ prev_1 ≤ max_1`, e due liste di motivi con nomi di feature presenti in `modelli/valore/feature_cols.json`.

---

### Task 3: Funzioni pure dell'esportazione (con test)

**File:**
- Crea: `codice/test_esporta_sito.py`
- Crea: `codice/esporta_sito.py` (prima parte)

- [ ] **Passo 1: Scrivere i test (falliscono finché non esiste `esporta_sito.py`)**

```python
"""Test delle funzioni pure di esporta_sito.py.
Uso:  .venv/bin/python -m unittest codice/test_esporta_sito.py -v"""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import esporta_sito as ES


class TestPulisci(unittest.TestCase):
    def test_nan_e_arrotondamento(self):
        self.assertIsNone(ES.pulisci(np.nan))
        self.assertIsNone(ES.pulisci(None))
        self.assertIsNone(ES.pulisci("x"))
        self.assertEqual(ES.pulisci(3.14159), 3.14)
        self.assertEqual(ES.pulisci(0.12345, 3), 0.123)


class TestRigaGiocatore(unittest.TestCase):
    def test_campi(self):
        r = pd.Series({"player_id": 7, "nome": "Anna", "eta": 19.8, "ruolo": "M", "club": "A",
                       "campionato": "Serie A", "minuti": 1500.4, "cur_value": 2.0})
        p = pd.Series({"prev_1": 4.0, "min_1": 3.0, "max_1": 6.0, "cresc_1": 1.0,
                       "prev_2": np.nan, "min_2": 1.0, "max_2": 2.0, "cresc_2": 0.5,
                       "prev_3": 5.0, "min_3": 4.0, "max_3": 7.0, "cresc_3": 1.5})
        g = ES.riga_giocatore(r, p)
        self.assertEqual(g["id"], 7)
        self.assertEqual(g["eta"], 19)
        self.assertEqual(g["minuti"], 1500)
        self.assertEqual(g["prev"], [4.0, None, 5.0])
        self.assertEqual(g["cresc"], [1.0, 0.5, 1.5])


class TestStatistiche(unittest.TestCase):
    def test_media_pesata_e_percentili(self):
        raw = pd.DataFrame({"season": ["25/26"] * 4 + ["24/25"], "player_id": [1, 1, 2, 3, 1],
                            "minutesPlayed": [900, 100, 1000, 300, 2000], "position": ["M"] * 5,
                            "tackles": [1.0, 3.0, 2.0, 5.0, 9.0]})
        m = ES.statistiche_stagione(raw, "25/26", ["tackles"])
        self.assertAlmostEqual(m.loc[1, "tackles"], 1.2)
        self.assertEqual(m.loc[1, "minuti"], 1000)
        radar = ES.percentili_ruolo(m, {"M": ["tackles"]}, 450)
        self.assertEqual(set(radar), {1, 2})                     # il 3 ha meno di 450 minuti
        self.assertEqual(radar[2][0], {"stat": "tackles", "percentile": 1.0})
        self.assertEqual(radar[1][0]["percentile"], 0.5)


class TestStorico(unittest.TestCase):
    def test_ordine_e_doppioni(self):
        raw = pd.DataFrame({"player_id": [1, 1, 1, 2], "season": ["24/25", "23/24", "24/25", "25/26"],
                            "tm_value_mln": [5.0, 2.0, 6.0, 0.0]})
        s = ES.storico_valore(raw)
        self.assertEqual(s[1], [{"stagione": "23/24", "valore": 2.0}, {"stagione": "24/25", "valore": 6.0}])
        self.assertNotIn(2, s)                                   # valore 0 = non disponibile


if __name__ == "__main__":
    unittest.main()
```

- [ ] **Passo 2: Lanciare i test e vederli fallire**

Lancia: `.venv/bin/python -m unittest codice/test_esporta_sito.py -v`
Atteso: ERRORE `ModuleNotFoundError: No module named 'esporta_sito'`.

- [ ] **Passo 3: Scrivere la prima parte di `codice/esporta_sito.py` (solo funzioni pure)**

```python
"""
esporta_sito.py
===============
Il "ponte" tra il modello e il sito: scrive i file di dati in sito/dati/.
  sito/dati/giocatori.json      una riga breve per ogni giocatore del 25/26 (pagina Esplora)
  sito/dati/schede/<id>.json    i dettagli di un giocatore (scheda)
  sito/dati/home.json           numeri chiave, metriche sul test e backtest (home)
Usa il MODELLO FINALE (approccio iniziale, modelli in modelli/valore/).
Alla fine controlla che i numeri scritti coincidano con quelli del modello.

Uso:  python codice/esporta_sito.py
"""
import os as _os
_os.chdir(_os.path.dirname(_os.path.dirname(_os.path.abspath(__file__))))  # lavora sempre dalla cartella glance
import os, json, math, shutil, warnings
warnings.filterwarnings("ignore")
import numpy as np, pandas as pd
from scipy.stats import spearmanr
import train_lgb_v2 as T
import sito_previsioni as SP

RAW_PATH = "dati/grezzi/glance_final.csv"
EXAMPLES_PATH = "dati/preparati/training_examples_v2.csv"
OUT_DIR = "sito/dati"
MINUTI_RADAR = 450                 # sotto questa soglia il radar non e' affidabile
MIN_GIOCATORI_CAMPIONATO = 300     # per contare i 14 campionati del progetto (non chi si e' trasferito altrove)
N_BACKTEST = 15
# statistiche del radar per ruolo (le statistiche del CSV sono gia' per 90 minuti)
RADAR = {
    "F": ["goals", "shotsOnTarget", "keyPasses", "successfulDribbles", "assists",
          "aerialDuelsWonPercentage", "touches", "rating"],
    "M": ["keyPasses", "accurateOppositionHalfPasses", "successfulDribbles", "interceptions",
          "tackles", "assists", "groundDuelsWonPercentage", "rating"],
    "D": ["tackles", "interceptions", "aerialDuelsWonPercentage", "groundDuelsWonPercentage",
          "accurateLongBallsPercentage", "accurateOwnHalfPasses", "accurateOppositionHalfPasses", "rating"],
    "G": ["saves", "savedShotsFromInsideTheBox", "highClaims", "successfulRunsOut",
          "accurateLongBallsPercentage", "rating"],
}


def pulisci(v, cifre=2):
    """Numero pronto per il JSON: NaN, infinito o testo -> None; altrimenti arrotondato."""
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return round(f, cifre)


def riga_giocatore(r, p):
    """Elemento di giocatori.json. r = riga di players_2526(), p = riga di predict()."""
    return {"id": int(r["player_id"]), "nome": str(r["nome"]), "eta": int(math.floor(r["eta"])),
            "ruolo": str(r["ruolo"]), "club": str(r["club"]), "campionato": str(r["campionato"]),
            "minuti": int(round(r["minuti"])), "valore": pulisci(r["cur_value"]),
            "prev": [pulisci(p[f"prev_{k}"]) for k in SP.STEPS],
            "min": [pulisci(p[f"min_{k}"]) for k in SP.STEPS],
            "max": [pulisci(p[f"max_{k}"]) for k in SP.STEPS],
            "cresc": [pulisci(p[f"cresc_{k}"], 3) for k in SP.STEPS]}


def statistiche_stagione(raw, stagione, stats):
    """Statistiche di ogni giocatore nella stagione: media pesata per minuti (unisce le righe doppie
    dei trasferimenti a meta' stagione). Indice = player_id; colonne = stats + minuti + ruolo."""
    d = raw[raw["season"] == stagione].copy()
    d["_w"] = d["minutesPlayed"].fillna(0).clip(lower=0)
    somme = d[stats].multiply(d["_w"], axis=0).groupby(d["player_id"]).sum(min_count=1)
    pesi = d.groupby("player_id")["_w"].sum()
    medie = somme.div(pesi.replace(0, np.nan), axis=0)
    medie["minuti"] = pesi
    medie["ruolo"] = d.groupby("player_id")["position"].agg(lambda s: s.mode().iat[0])
    return medie


def percentili_ruolo(medie, radar, minuti_min):
    """{player_id: [{"stat", "percentile"}]}: percentile tra i giocatori dello stesso ruolo con almeno
    minuti_min minuti (chi ne ha meno non ha radar)."""
    out = {}
    pool = medie[medie["minuti"] >= minuti_min]
    for ruolo, stats in radar.items():
        g = pool[pool["ruolo"] == ruolo]
        if g.empty:
            continue
        pct = g[stats].rank(pct=True)
        for pid, riga in pct.iterrows():
            out[int(pid)] = [{"stat": s, "percentile": pulisci(riga[s], 3)} for s in stats if pd.notna(riga[s])]
    return out


def storico_valore(raw):
    """{player_id: [{"stagione", "valore"}]} in ordine di stagione; con righe doppie tiene il massimo;
    i valori 0 o mancanti non sono storico."""
    d = raw.dropna(subset=["tm_value_mln"])
    d = d[d["tm_value_mln"] > 0].groupby(["player_id", "season"])["tm_value_mln"].max().reset_index()
    d["_ord"] = d["season"].str[:2].astype(int)
    out = {}
    for pid, g in d.sort_values("_ord").groupby("player_id"):
        out[int(pid)] = [{"stagione": s, "valore": pulisci(v)} for s, v in zip(g["season"], g["tm_value_mln"])]
    return out
```

- [ ] **Passo 4: Lanciare i test e vederli passare**

Lancia: `.venv/bin/python -m unittest codice/test_esporta_sito.py -v`
Atteso: `Ran 5 tests ... OK`.

---

### Task 4: Esportazione completa e verifica

**File:**
- Modifica: `codice/esporta_sito.py` (aggiunte in fondo)

- [ ] **Passo 1: Aggiungere scheda, metriche, backtest, scrittura, verifica e `main`**

Aggiungi in fondo a `codice/esporta_sito.py`:

```python
def scheda(r, p, storico, radar, motivi):
    """Contenuto di schede/<id>.json."""
    s = riga_giocatore(r, p)
    s.update({
        "infortuni": {"giorni_stagione": pulisci(r.get("inj_days_t0")), "gravi": pulisci(r.get("inj_severe_t0")),
                      "giorni_carriera": pulisci(r.get("inj_days_career"))},
        "trasferimenti": {"ultimo_costo": pulisci(r.get("tr_ultimo_costo")), "mesi_nel_club": pulisci(r.get("tr_mesi_nel_club")),
                          "prestiti": pulisci(r.get("tr_n_prestiti")), "in_prestito": pulisci(r.get("tr_in_prestito"))},
        "storico": storico, "radar": radar, "motivi": motivi})
    return s


def metriche_test(models, feats):
    """Spearman sul percentile di valore, sul test (giocatori mai visti in addestramento), per +1/+2/+3."""
    ex = pd.read_csv(EXAMPLES_PATH)
    out = []
    for k in SP.STEPS:
        d, _, _ = T._eval_frame(ex[ex["split"] == "test"], k)
        out.append(pulisci(spearmanr(d[f"target_t{k}"], models[k]["model"].predict(d[feats]))[0], 3))
    return out


def backtest(models, feats, nomi, club):
    """La lista che il modello avrebbe fatto a fine 24/25 tra i giocatori del TEST (mai visti in
    addestramento), <= 23 anni e <= 10 M nel 25/26, accanto al valore reale del 25/26."""
    ex = pd.read_csv(EXAMPLES_PATH)
    d = ex[(ex["split"] == "test") & (ex["season_num_t"] == 9)].dropna(subset=["value_t1"])
    d = d[(d["age_int_t0"] + 1 <= 23) & (d["cur_value"] > 0) & (d["cur_value"] <= 10)].copy()
    pct = np.clip(models[1]["model"].predict(d[feats]), 0, 1)
    d["previsto"] = T.pct_to_eur_vec(pct, (d["age_int_t0"] + 1).values, [SP.STAGIONE_COORTE] * len(d))
    d["guadagno"] = d["value_t1"] - d["cur_value"]
    top = d.assign(_c=d["previsto"] / d["cur_value"]).nlargest(N_BACKTEST, "_c")
    giocatori = [{"nome": nomi.get(int(r.player_id), str(r.player_id)), "club": club.get(int(r.player_id), ""),
                  "eta": int(r.age_int_t0 + 1), "valore": pulisci(r.cur_value), "previsto": pulisci(r.previsto),
                  "reale": pulisci(r.value_t1)} for r in top.itertuples()]
    return {"stagione_dati": "24/25", "stagione_reale": "25/26", "giocatori": giocatori,
            "guadagno_reale": pulisci(top["guadagno"].sum(), 1),
            "guadagno_casuale": pulisci(d["guadagno"].mean() * N_BACKTEST, 1),
            "cresciuti": int((top["guadagno"] > 0).sum()), "candidati": int(len(d))}


def scrivi(percorso, oggetto):
    with open(percorso, "w", encoding="utf-8") as f:
        json.dump(oggetto, f, ensure_ascii=False, separators=(",", ":"))


def verifica(giocatori, P):
    """I numeri scritti devono coincidere con quelli del modello e ogni giocatore deve avere la scheda."""
    assert len(giocatori) == len(P), "numero di giocatori diverso dalle previsioni"
    ids = [g["id"] for g in giocatori]
    assert len(ids) == len(set(ids)), "id doppi"
    for k in SP.STEPS:
        scritti = np.array([np.nan if g["prev"][k - 1] is None else g["prev"][k - 1] for g in giocatori], float)
        assert np.allclose(scritti, P[f"prev_{k}"].round(2).values, equal_nan=True), f"previsioni +{k} diverse"
    mancanti = [i for i in ids if not os.path.exists(f"{OUT_DIR}/schede/{i}.json")]
    assert not mancanti, f"schede mancanti: {mancanti[:5]}"
    print(f"[verifica] OK: {len(ids)} giocatori, previsioni identiche al modello, tutte le schede presenti")


def main():
    feats, models = SP.feature_cols(), SP.load_models()
    print("[sito] preparo i giocatori del 25/26...")
    X = SP.players_2526()
    P = SP.predict(X, models, feats)
    mot = SP.motivi(X, models[1]["model"], feats)
    raw = pd.read_csv(RAW_PATH, encoding="utf-8-sig")
    storico = storico_valore(raw)
    stats = sorted({s for v in RADAR.values() for s in v})
    radar = percentili_ruolo(statistiche_stagione(raw, "25/26", stats), RADAR, MINUTI_RADAR)

    if os.path.exists(f"{OUT_DIR}/schede"):
        shutil.rmtree(f"{OUT_DIR}/schede")
    os.makedirs(f"{OUT_DIR}/schede")
    giocatori = []
    for i in range(len(X)):
        r, p = X.iloc[i], P.iloc[i]
        pid = int(r["player_id"])
        giocatori.append(riga_giocatore(r, p))
        scrivi(f"{OUT_DIR}/schede/{pid}.json", scheda(r, p, storico.get(pid, []), radar.get(pid, []), mot[i]))
    scrivi(f"{OUT_DIR}/giocatori.json", giocatori)

    nomi = raw.drop_duplicates("player_id").set_index("player_id")["name"].to_dict()
    club = raw[raw["season"] == "24/25"].drop_duplicates("player_id").set_index("player_id")["team_name"].to_dict()
    campionati = X["campionato"].value_counts()
    home = {"giocatori": len(giocatori), "campionati": int((campionati >= MIN_GIOCATORI_CAMPIONATO).sum()),
            "stagioni": int(raw["season"].nunique()), "spearman_test": metriche_test(models, feats),
            "backtest": backtest(models, feats, nomi, club)}
    scrivi(f"{OUT_DIR}/home.json", home)
    verifica(giocatori, P)
    print(f"[sito] scritti {OUT_DIR}/giocatori.json, {len(giocatori)} schede e home.json")
    print(f"[sito] numeri della home: {json.dumps({k: v for k, v in home.items() if k != 'backtest'})}")


if __name__ == "__main__":
    main()
```

- [ ] **Passo 2: Lanciare l'esportazione**

Lancia: `.venv/bin/python codice/esporta_sito.py`
Atteso: `[verifica] OK: ~8500 giocatori, ...`. Numeri della home: `campionati` intorno a 14 e `spearman_test` vicino a `[0.876, 0.826, 0.773]`.

- [ ] **Passo 3: Controllare i file**

```bash
du -sh sito/dati/giocatori.json sito/dati/schede; ls sito/dati/schede | wc -l
.venv/bin/python -c "import json; g=json.load(open('sito/dati/giocatori.json')); s=json.load(open(f'sito/dati/schede/{g[0][\"id\"]}.json')); print(g[0]); print(sorted(s))"
```
Atteso: `giocatori.json` di qualche MB; tante schede quanti giocatori; la scheda contiene `infortuni, motivi, radar, storico, trasferimenti`.

- [ ] **Passo 4: Rilanciare i test**

Lancia: `.venv/bin/python -m unittest codice/test_esporta_sito.py -v`
Atteso: `OK`.

---

### Task 5: Logica del sito in JavaScript (con test)

**File:**
- Crea: `sito/package.json`, `sito/test/logica.test.mjs`, `sito/js/logica.js`

- [ ] **Passo 1: `sito/package.json`**

```json
{ "name": "glance-sito", "private": true, "type": "module" }
```

- [ ] **Passo 2: Scrivere i test `sito/test/logica.test.mjs`**

```js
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
```

- [ ] **Passo 3: Lanciare i test e vederli fallire**

Lancia: `node --test sito/test/*.test.mjs`
Atteso: FAIL con `Cannot find module .../sito/js/logica.js`.

- [ ] **Passo 4: Scrivere `sito/js/logica.js`**

```js
// Funzioni "pure" (non toccano la pagina): filtri, ordinamento, pagine, CSV, formati, scale.
// Sono testate in sito/test/logica.test.mjs  (node --test sito/test/)
export const PER_PAGINA = 50;

// f = { etaMin, etaMax, valoreMax, minutiMin, ruoli: [], campionato: "", testo: "" }
export function filtra(giocatori, f) {
  const testo = (f.testo || "").trim().toLowerCase();
  return giocatori.filter(g =>
    g.eta >= f.etaMin && g.eta <= f.etaMax &&
    g.valore !== null && g.valore <= f.valoreMax &&
    g.minuti >= f.minutiMin &&
    (f.ruoli.length === 0 || f.ruoli.includes(g.ruolo)) &&
    (!f.campionato || g.campionato === f.campionato) &&
    (!testo || g.nome.toLowerCase().includes(testo))
  );
}

// le colonne prev/min/max/cresc hanno un valore per orizzonte (h = 1, 2, 3)
export function valoreColonna(g, colonna, h) {
  return ["prev", "min", "max", "cresc"].includes(colonna) ? g[colonna][h - 1] : g[colonna];
}

export function ordina(lista, colonna, verso, h) {
  const s = verso === "asc" ? 1 : -1;
  return [...lista].sort((a, b) => {
    const x = valoreColonna(a, colonna, h), y = valoreColonna(b, colonna, h);
    if (x === null || x === undefined) return 1;           // i dati mancanti vanno sempre in fondo
    if (y === null || y === undefined) return -1;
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
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const righe = lista.map(g => [g.nome, g.eta, g.ruolo, g.club, g.campionato, g.minuti, g.valore,
    g.prev[h - 1], g.min[h - 1], g.max[h - 1],
    g.cresc[h - 1] === null ? "" : Math.round(g.cresc[h - 1] * 100)].map(q).join(";"));
  return [intestazione.join(";"), ...righe].join("\n");
}

export function formatoMilioni(v, lingua) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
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
```

- [ ] **Passo 5: Lanciare i test e vederli passare**

Lancia: `node --test sito/test/*.test.mjs`
Atteso: `# pass 6`, `# fail 0`.

---

### Task 6: Testi in italiano e inglese

**File:**
- Crea: `sito/lingue/it.json`, `sito/lingue/en.json`

- [ ] **Passo 1: `sito/lingue/it.json`**

```json
{
  "nav": { "salta": "Vai al contenuto", "come": "Come funziona", "risultati": "Risultati", "esplora": "Esplora" },
  "home": {
    "titolo": "Scopri chi crescerà. Prima degli altri.",
    "sottotitolo": "Glance analizza migliaia di calciatori e prevede il loro valore di mercato nei prossimi tre anni, con un margine di incertezza onesto.",
    "cta": "Esplora i giocatori",
    "cta2": "Come funziona ›",
    "problema_titolo": "Migliaia di talenti. Poco tempo per guardarli tutti.",
    "problema_testo": "Un osservatore non può seguire ogni giovane di 14 campionati. Glance non lo sostituisce: gli dice dove guardare per primo.",
    "come_titolo": "Come funziona.",
    "passo1_t": "Dati",
    "passo1": "Statistiche SofaScore, valori Transfermarkt, forza di club e campionati (ClubElo), infortuni e trasferimenti, dal 2015.",
    "passo2_t": "Contesto",
    "passo2": "Ogni statistica è riportata a 90 minuti e confrontata con i coetanei e con il livello della squadra.",
    "passo3_t": "Modello",
    "passo3": "Un modello LightGBM impara dalle stagioni passate come le prestazioni di oggi si traducono nel valore di domani.",
    "passo4_t": "Previsione",
    "passo4": "Per ogni giocatore: valore previsto a 1, 2 e 3 anni e una banda che contiene il valore reale 8 volte su 10.",
    "numeri_titolo": "Glance in numeri.",
    "n_giocatori": "giocatori nel 25/26",
    "n_campionati": "campionati",
    "n_stagioni": "stagioni di dati",
    "n_spearman": "precisione della classifica sul test (Spearman, 1 = perfetta)",
    "bt_titolo": "Avrebbe funzionato? Dal {da} al {a}.",
    "bt_testo": "I giovani (≤ 23 anni, ≤ 10 M€) che il modello avrebbe indicato un anno prima, scelti tra giocatori che non aveva mai visto, accanto al loro valore reale.",
    "bt_guadagno": "guadagno reale della lista",
    "bt_casuale": "con una scelta a caso",
    "bt_cresciuti": "giocatori cresciuti di valore",
    "bt_col": { "nome": "Giocatore", "club": "Club", "eta": "Età", "valore": "Valore allora", "previsto": "Previsto", "reale": "Reale" },
    "limiti_titolo": "Cosa Glance non sa fare.",
    "limite1": "Non conosce il futuro: un infortunio, un nuovo allenatore o un trasferimento possono cambiare tutto.",
    "limite2": "Capisce bene chi salirà, molto meno di quanto: per i ragazzi che esplodono il valore reale supera spesso la previsione.",
    "limite3": "La banda conta quanto la cifra: una previsione di 5 M€ con banda 2–12 M€ è una scommessa, non una certezza.",
    "chi_titolo": "Chi siamo.",
    "chi_testo": "Glance è un progetto universitario di sports analytics nato per aiutare lo scouting con dati pubblici e modelli trasparenti."
  },
  "esplora": {
    "titolo": "Esplora.",
    "sottotitolo": "In alto a sinistra: chi costa poco e dovrebbe crescere di più.",
    "eta_max": "Età massima",
    "valore_max": "Valore massimo",
    "minuti_min": "Minuti minimi",
    "campionato": "Campionato",
    "tutti_campionati": "Tutti i campionati",
    "cerca": "Cerca un giocatore",
    "ruolo": "Ruolo",
    "orizzonte": "Orizzonte",
    "anno1": "+1 anno",
    "anni2": "+2 anni",
    "anni3": "+3 anni",
    "asse_x": "Valore oggi (scala logaritmica)",
    "asse_y": "Crescita prevista",
    "nota_punti": "Il grafico mostra i {n} giocatori con la crescita prevista più alta; la tabella li contiene tutti.",
    "didascalia": "Giocatori filtrati con valore previsto e banda all'80%",
    "conteggio": "{n} giocatori",
    "prec": "‹ Precedenti",
    "succ": "Successivi ›",
    "scarica": "Scarica CSV"
  },
  "col": { "nome": "Giocatore", "eta": "Età", "ruolo": "Ruolo", "club": "Club", "valore": "Oggi", "prev": "Previsto", "banda": "Banda 80%", "cresc": "Crescita" },
  "ruoli": { "G": "Portiere", "D": "Difensore", "M": "Centrocampista", "F": "Attaccante" },
  "scheda": {
    "indietro": "‹ Esplora",
    "previsione": "Previsione del valore",
    "storico": "Storico del valore",
    "radar": "Profilo statistico",
    "radar_nota": "Percentile tra i giocatori dello stesso ruolo nel 25/26 (almeno 450 minuti).",
    "motivi": "Perché questa previsione",
    "motivi_nota": "Le informazioni che spingono di più la previsione a +1 anno verso l'alto (↑) o verso il basso (↓).",
    "contesto": "Contesto",
    "anni": "anni",
    "anno": "anno",
    "minuti": "minuti",
    "banda": "banda 80%",
    "oggi": "Valore oggi",
    "non_disponibile": "Dato non disponibile",
    "spinge_su": "Spinge la previsione verso l'alto",
    "spinge_giu": "Spinge la previsione verso il basso",
    "infortuni_stagione": "Giorni di infortunio nel 25/26",
    "infortuni_gravi": "Infortuni gravi nel 25/26",
    "infortuni_carriera": "Giorni di infortunio in carriera",
    "ultimo_costo": "Costo dell'ultimo trasferimento",
    "mesi_nel_club": "Mesi nel club attuale",
    "prestiti": "Prestiti in carriera",
    "in_prestito": "In prestito ora",
    "giorni": "giorni",
    "si": "Sì",
    "no": "No"
  },
  "statistiche": {
    "goals": "Gol", "shotsOnTarget": "Tiri in porta", "keyPasses": "Passaggi chiave", "successfulDribbles": "Dribbling riusciti",
    "assists": "Assist", "aerialDuelsWonPercentage": "Duelli aerei %", "touches": "Tocchi", "rating": "Voto",
    "accurateOppositionHalfPasses": "Passaggi metà avversaria", "interceptions": "Intercetti", "tackles": "Contrasti",
    "groundDuelsWonPercentage": "Duelli a terra %", "accurateLongBallsPercentage": "Lanci lunghi %",
    "accurateOwnHalfPasses": "Passaggi propria metà", "saves": "Parate", "savedShotsFromInsideTheBox": "Parate in area",
    "highClaims": "Uscite alte", "successfulRunsOut": "Uscite riuscite"
  },
  "feature": {
    "league_elo_wavg_t0": "Livello del campionato", "tr_ultimo_costo": "Costo dell'ultimo trasferimento",
    "age_exact_t0": "Età", "club_elo_pct_t0": "Forza del club nel campionato", "rating_t0": "Voto medio",
    "pct_appearances_t0": "Presenze rispetto ai coetanei", "club_elo_wavg_t0": "Forza del club",
    "indice_precocita_t0": "Precocità (gioca molto per l'età)", "league_elo_wavg_t1": "Livello del campionato, anno prima",
    "quota_minuti_pct_t0": "Quota di minuti in squadra", "accurateOppositionHalfPasses_p90_t0": "Passaggi nella metà avversaria",
    "matchesStarted_t0": "Partite da titolare", "accurateOwnHalfPasses_p90_t0": "Passaggi nella propria metà",
    "tr_mesi_nel_club": "Mesi nel club attuale", "age_exact_t1": "Età, anno prima", "minutesPlayed_t0": "Minuti giocati",
    "pct_proxy_xg_p90_t0": "Pericolosità al tiro rispetto ai coetanei", "proxy_xg_p90_t0": "Pericolosità al tiro",
    "groundDuelsWonPercentage_t0": "Duelli a terra vinti", "height_t0": "Altezza",
    "pct_appearances_t1": "Presenze rispetto ai coetanei, anno prima", "scarto_minuti_club_t0": "Minuti rispetto ai compagni",
    "inj_days_career": "Giorni di infortunio in carriera", "inj_games_t0": "Partite saltate per infortunio",
    "inj_days_t0": "Giorni di infortunio nella stagione", "league_elo_wavg_t2": "Livello del campionato, due anni prima",
    "club_elo_pct_t1": "Forza del club nel campionato, anno prima", "rating_t1": "Voto medio, anno prima",
    "indice_precocita_t1": "Precocità, anno prima", "interceptions_p90_t0": "Intercetti"
  },
  "errori": { "dati": "Non è stato possibile caricare i dati. Riprova tra poco.", "giocatore": "Giocatore non trovato.", "torna": "Torna a Esplora" },
  "piede": { "testo": "Glance · progetto universitario · dati SofaScore, Transfermarkt, ClubElo e salimt/football-datasets" }
}
```

- [ ] **Passo 2: `sito/lingue/en.json`**

```json
{
  "nav": { "salta": "Skip to content", "come": "How it works", "risultati": "Results", "esplora": "Explore" },
  "home": {
    "titolo": "See who will grow. Before anyone else.",
    "sottotitolo": "Glance analyses thousands of footballers and forecasts their market value over the next three years, with an honest margin of uncertainty.",
    "cta": "Explore the players",
    "cta2": "How it works ›",
    "problema_titolo": "Thousands of talents. Too little time to watch them all.",
    "problema_testo": "A scout cannot follow every young player in 14 leagues. Glance does not replace the scout: it shows where to look first.",
    "come_titolo": "How it works.",
    "passo1_t": "Data",
    "passo1": "SofaScore statistics, Transfermarkt values, club and league strength (ClubElo), injuries and transfers, since 2015.",
    "passo2_t": "Context",
    "passo2": "Every statistic is expressed per 90 minutes and compared with players of the same age and with the team's level.",
    "passo3_t": "Model",
    "passo3": "A LightGBM model learns from past seasons how today's performance turns into tomorrow's value.",
    "passo4_t": "Forecast",
    "passo4": "For each player: forecast value at 1, 2 and 3 years and a band that contains the real value 8 times out of 10.",
    "numeri_titolo": "Glance in numbers.",
    "n_giocatori": "players in 2025/26",
    "n_campionati": "leagues",
    "n_stagioni": "seasons of data",
    "n_spearman": "ranking accuracy on the test set (Spearman, 1 = perfect)",
    "bt_titolo": "Would it have worked? From {da} to {a}.",
    "bt_testo": "The young players (≤ 23, ≤ €10M) the model would have picked one year earlier, chosen among players it had never seen, next to their real value.",
    "bt_guadagno": "real gain of the list",
    "bt_casuale": "with a random pick",
    "bt_cresciuti": "players who grew in value",
    "bt_col": { "nome": "Player", "club": "Club", "eta": "Age", "valore": "Value then", "previsto": "Forecast", "reale": "Real" },
    "limiti_titolo": "What Glance cannot do.",
    "limite1": "It does not know the future: an injury, a new coach or a transfer can change everything.",
    "limite2": "It is good at telling who will rise, much less at telling by how much: for breakout players the real value often beats the forecast.",
    "limite3": "The band matters as much as the number: a €5M forecast with a €2–12M band is a bet, not a certainty.",
    "chi_titolo": "About us.",
    "chi_testo": "Glance is a university sports analytics project built to support scouting with public data and transparent models."
  },
  "esplora": {
    "titolo": "Explore.",
    "sottotitolo": "Top left: cheap players expected to grow the most.",
    "eta_max": "Maximum age",
    "valore_max": "Maximum value",
    "minuti_min": "Minimum minutes",
    "campionato": "League",
    "tutti_campionati": "All leagues",
    "cerca": "Search a player",
    "ruolo": "Position",
    "orizzonte": "Horizon",
    "anno1": "+1 year",
    "anni2": "+2 years",
    "anni3": "+3 years",
    "asse_x": "Value today (log scale)",
    "asse_y": "Forecast growth",
    "nota_punti": "The chart shows the {n} players with the highest forecast growth; the table contains them all.",
    "didascalia": "Filtered players with forecast value and 80% band",
    "conteggio": "{n} players",
    "prec": "‹ Previous",
    "succ": "Next ›",
    "scarica": "Download CSV"
  },
  "col": { "nome": "Player", "eta": "Age", "ruolo": "Position", "club": "Club", "valore": "Today", "prev": "Forecast", "banda": "80% band", "cresc": "Growth" },
  "ruoli": { "G": "Goalkeeper", "D": "Defender", "M": "Midfielder", "F": "Forward" },
  "scheda": {
    "indietro": "‹ Explore",
    "previsione": "Value forecast",
    "storico": "Value history",
    "radar": "Statistical profile",
    "radar_nota": "Percentile among players in the same position in 2025/26 (at least 450 minutes).",
    "motivi": "Why this forecast",
    "motivi_nota": "The factors that push the +1 year forecast up (↑) or down (↓) the most.",
    "contesto": "Context",
    "anni": "years",
    "anno": "year",
    "minuti": "minutes",
    "banda": "80% band",
    "oggi": "Value today",
    "non_disponibile": "Data not available",
    "spinge_su": "Pushes the forecast up",
    "spinge_giu": "Pushes the forecast down",
    "infortuni_stagione": "Injury days in 2025/26",
    "infortuni_gravi": "Serious injuries in 2025/26",
    "infortuni_carriera": "Career injury days",
    "ultimo_costo": "Last transfer fee",
    "mesi_nel_club": "Months at current club",
    "prestiti": "Career loans",
    "in_prestito": "Currently on loan",
    "giorni": "days",
    "si": "Yes",
    "no": "No"
  },
  "statistiche": {
    "goals": "Goals", "shotsOnTarget": "Shots on target", "keyPasses": "Key passes", "successfulDribbles": "Dribbles",
    "assists": "Assists", "aerialDuelsWonPercentage": "Aerial duels %", "touches": "Touches", "rating": "Rating",
    "accurateOppositionHalfPasses": "Passes in opp. half", "interceptions": "Interceptions", "tackles": "Tackles",
    "groundDuelsWonPercentage": "Ground duels %", "accurateLongBallsPercentage": "Long balls %",
    "accurateOwnHalfPasses": "Passes in own half", "saves": "Saves", "savedShotsFromInsideTheBox": "Saves inside box",
    "highClaims": "High claims", "successfulRunsOut": "Successful runs out"
  },
  "feature": {
    "league_elo_wavg_t0": "League strength", "tr_ultimo_costo": "Last transfer fee",
    "age_exact_t0": "Age", "club_elo_pct_t0": "Club strength within league", "rating_t0": "Average rating",
    "pct_appearances_t0": "Appearances vs peers", "club_elo_wavg_t0": "Club strength",
    "indice_precocita_t0": "Precocity (plays a lot for age)", "league_elo_wavg_t1": "League strength, previous season",
    "quota_minuti_pct_t0": "Share of team minutes", "accurateOppositionHalfPasses_p90_t0": "Passes in opposition half",
    "matchesStarted_t0": "Matches started", "accurateOwnHalfPasses_p90_t0": "Passes in own half",
    "tr_mesi_nel_club": "Months at current club", "age_exact_t1": "Age, previous season", "minutesPlayed_t0": "Minutes played",
    "pct_proxy_xg_p90_t0": "Shooting threat vs peers", "proxy_xg_p90_t0": "Shooting threat",
    "groundDuelsWonPercentage_t0": "Ground duels won", "height_t0": "Height",
    "pct_appearances_t1": "Appearances vs peers, previous season", "scarto_minuti_club_t0": "Minutes vs teammates",
    "inj_days_career": "Career injury days", "inj_games_t0": "Games missed through injury",
    "inj_days_t0": "Injury days this season", "league_elo_wavg_t2": "League strength, two seasons ago",
    "club_elo_pct_t1": "Club strength within league, previous season", "rating_t1": "Average rating, previous season",
    "indice_precocita_t1": "Precocity, previous season", "interceptions_p90_t0": "Interceptions"
  },
  "errori": { "dati": "The data could not be loaded. Please try again shortly.", "giocatore": "Player not found.", "torna": "Back to Explore" },
  "piede": { "testo": "Glance · university project · data from SofaScore, Transfermarkt, ClubElo and salimt/football-datasets" }
}
```

- [ ] **Passo 3: Controllare che le due lingue abbiano le stesse chiavi**

```bash
.venv/bin/python -c "
import json
def chiavi(d, p=''):
    return {p+k for k in d if not isinstance(d[k], dict)} | {c for k in d if isinstance(d[k], dict) for c in chiavi(d[k], p+k+'.')}
it, en = (chiavi(json.load(open(f'sito/lingue/{l}.json'))) for l in ['it', 'en'])
print('solo it:', it - en, '| solo en:', en - it)
f = set(json.load(open('modelli/valore/feature_cols.json'))); print('feature senza nome:', f - {c[8:] for c in it if c.startswith('feature.')})"
```
Atteso: `solo it: set() | solo en: set()` e `feature senza nome: set()`. Se l'ultima riga non è vuota, aggiungi i nomi mancanti in tutti e due i file.

---

### Task 7: Stile (Apple)

**File:**
- Crea: `sito/stile.css`

- [ ] **Passo 1: Scrivere `sito/stile.css`**

```css
/* Glance · stile "Apple" (vedi sito/DESIGN.md, sezione 8). Colori e misure sono variabili. */
:root {
  --font: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Inter", "Helvetica Neue", Arial, sans-serif;
  --bianco: #FFFFFF; --grigio: #F5F5F7; --testo: #1D1D1F; --testo-2: #6E6E73; --bordo: #D2D2D7; --linea: #ECECF0;
  --notte: #050B1A; --nero: #000000; --testo-scuro: #F5F5F7; --testo-scuro-2: #A1A1A6;
  --blu: #0071E3; --blu-hover: #0077ED; --blu-luce: #2997FF; --verde: #1E8E3E; --rosso: #D70015;
  --r-card: 18px; --r-pill: 980px; --max: 980px; --durata: 250ms;
}
*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body { margin: 0; font-family: var(--font); font-size: 17px; line-height: 1.47; color: var(--testo); background: var(--bianco); -webkit-font-smoothing: antialiased; }
h1, h2, h3 { margin: 0; font-weight: 700; letter-spacing: -.015em; line-height: 1.08; }
p { margin: 0; }
a { color: var(--blu); }
:focus-visible { outline: 3px solid var(--blu-luce); outline-offset: 2px; border-radius: 6px; }
.salta { position: absolute; left: -999px; top: 8px; background: var(--bianco); padding: 8px 14px; border-radius: 8px; z-index: 100; }
.salta:focus { left: 8px; }
.vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* barra di navigazione */
.barra { position: sticky; top: 0; z-index: 50; height: 48px; display: flex; align-items: center; justify-content: space-between;
  padding: 0 max(22px, calc(50% - 490px)); background: rgba(22, 22, 23, .82);
  backdrop-filter: saturate(180%) blur(20px); -webkit-backdrop-filter: saturate(180%) blur(20px); font-size: 13px; }
.barra a { color: #E8E8ED; text-decoration: none; }
.barra a:hover { color: #FFFFFF; }
.marchio { font-weight: 700; font-size: 17px; letter-spacing: .01em; }
.voci { display: flex; gap: 26px; align-items: center; }
.lingua { display: flex; border: 1px solid #6E6E73; border-radius: var(--r-pill); overflow: hidden; }
.lingua button { background: none; border: 0; color: #E8E8ED; font: inherit; font-size: 12px; padding: 4px 10px; min-height: 28px; cursor: pointer; }
.lingua button[aria-pressed="true"] { background: #F5F5F7; color: #1D1D1F; }

/* pulsanti */
.btn { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; background: var(--blu); color: #FFFFFF; border: 0;
  border-radius: var(--r-pill); padding: 12px 22px; font: inherit; font-size: 17px; text-decoration: none; cursor: pointer; transition: background var(--durata); }
.btn:hover { background: var(--blu-hover); }
.btn.piccolo { font-size: 14px; min-height: 36px; padding: 8px 16px; }
.link-chiaro { color: var(--blu-luce); text-decoration: none; margin-left: 22px; font-size: 17px; }
.link-chiaro:hover { text-decoration: underline; }

/* apertura (scura, come il video del logo) */
.apertura { background: radial-gradient(ellipse at 50% 90%, #0A2A5E 0%, var(--notte) 45%, var(--nero) 100%); color: var(--testo-scuro); text-align: center; padding: 24px 22px 88px; }
.apertura video { display: block; width: min(1100px, 100%); margin: 0 auto; aspect-ratio: 16 / 9; object-fit: cover; }
.apertura h1 { font-size: clamp(40px, 6vw, 64px); margin-top: 8px; }
.apertura p { font-size: clamp(19px, 2.2vw, 24px); color: var(--testo-scuro-2); max-width: 640px; margin: 14px auto 30px; }

/* sezioni */
.sezione { padding: 96px 22px; text-align: center; }
.sezione.grigia { background: var(--grigio); }
.sezione h1, .sezione h2 { font-size: clamp(32px, 4.5vw, 48px); }
.sotto { font-size: clamp(19px, 2vw, 21px); color: var(--testo-2); max-width: 680px; margin: 14px auto 0; }
.passi { list-style: none; padding: 0; margin: 56px auto 0; max-width: var(--max); display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; text-align: left; counter-reset: passo; }
.passi li { background: var(--bianco); border-radius: var(--r-card); padding: 24px; counter-increment: passo; }
.passi li::before { content: counter(passo); display: inline-grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: var(--testo); color: #FFFFFF; font-weight: 700; margin-bottom: 14px; }
.passi b { display: block; font-size: 19px; margin-bottom: 6px; }
.passi p { color: var(--testo-2); font-size: 15px; }
.numeri { display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; max-width: var(--max); margin: 56px auto 0; }
.numeri.tre { grid-template-columns: repeat(3, 1fr); }
.numero b { display: block; font-size: clamp(40px, 5vw, 56px); font-weight: 700; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.numero span { font-size: 15px; color: var(--testo-2); }
.limiti { list-style: none; padding: 0; margin: 48px auto 0; max-width: 720px; text-align: left; display: grid; gap: 14px; }
.limiti li { background: var(--grigio); border-radius: var(--r-card); padding: 20px 24px; }

/* pannelli e tabelle */
.pannello { max-width: var(--max); margin: 48px auto 0; background: var(--bianco); border-radius: var(--r-card); padding: 28px; text-align: left; box-shadow: 0 2px 12px rgba(0, 0, 0, .06); }
.pannello.largo { max-width: 1180px; }
.scorre { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th { text-align: left; color: var(--testo-2); font-weight: 500; padding: 10px 8px; border-bottom: 1px solid var(--bordo); white-space: nowrap; }
th button { background: none; border: 0; font: inherit; color: inherit; cursor: pointer; padding: 0; min-height: 32px; }
th[aria-sort="ascending"] button::after { content: " ▲"; }
th[aria-sort="descending"] button::after { content: " ▼"; }
td { padding: 12px 8px; border-bottom: 1px solid var(--linea); }
td a { color: var(--testo); font-weight: 600; text-decoration: none; }
td a:hover { color: var(--blu); }
.num { text-align: right; font-variant-numeric: tabular-nums; }
td.su { color: var(--verde); font-weight: 600; }
td.giu { color: var(--rosso); font-weight: 600; }

/* esplora */
.filtri { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px 24px; margin: 0 0 24px; }
.campo label, .campo legend { display: block; font-size: 13px; color: var(--testo-2); margin-bottom: 6px; padding: 0; }
.campo b { color: var(--testo); }
.campo input[type=range] { width: 100%; accent-color: var(--blu); }
.campo select, .campo input[type=search] { width: 100%; min-height: 40px; border: 1px solid var(--bordo); border-radius: 10px; padding: 8px 12px; font: inherit; font-size: 15px; background: var(--bianco); }
fieldset.campo { border: 0; padding: 0; margin: 0; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chip { position: relative; }
.chip input { position: absolute; opacity: 0; }
.chip span { display: inline-flex; align-items: center; min-height: 36px; border: 1px solid var(--bordo); border-radius: var(--r-pill); padding: 6px 14px; font-size: 14px; cursor: pointer; transition: background var(--durata), color var(--durata); }
.chip input:checked + span { background: var(--testo); color: #FFFFFF; border-color: var(--testo); }
.chip input:focus-visible + span { outline: 3px solid var(--blu-luce); outline-offset: 2px; }
.contenitore-grafico { position: relative; }
.tooltip { position: absolute; transform: translate(-50%, -130%); background: rgba(29, 29, 31, .92); color: #FFFFFF; font-size: 13px; padding: 6px 10px; border-radius: 8px; pointer-events: none; white-space: nowrap; }
.legenda { list-style: none; padding: 0; margin: 8px 0 0; display: flex; gap: 18px; flex-wrap: wrap; font-size: 13px; color: var(--testo-2); }
.legenda li { display: flex; align-items: center; gap: 6px; }
.nota { font-size: 13px; color: var(--testo-2); margin-top: 8px; }
.pagine { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-top: 18px; font-size: 14px; }
.pagine button:not(.btn) { background: var(--grigio); border: 0; border-radius: var(--r-pill); padding: 8px 16px; min-height: 36px; font: inherit; font-size: 14px; cursor: pointer; }
.pagine button:disabled { opacity: .4; cursor: default; }
.pagine .btn { margin-left: auto; }

/* scheda */
.intestazione { padding-bottom: 40px; }
.indietro { margin-bottom: 18px; }
.indietro a { text-decoration: none; font-size: 15px; }
.griglia-scheda { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; max-width: var(--max); margin: 0 auto 96px; padding: 0 22px; }
.card { background: var(--grigio); border-radius: var(--r-card); padding: 28px; text-align: left; }
.card.larga { grid-column: 1 / -1; }
.card h2 { font-size: 14px; color: var(--testo-2); font-weight: 600; letter-spacing: .02em; text-transform: uppercase; margin-bottom: 14px; }
.oggi { color: var(--testo-2); margin-bottom: 12px; }
.previsione { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
.orizzonte .et { display: block; font-size: 13px; color: var(--testo-2); }
.orizzonte b { display: block; font-size: clamp(32px, 4vw, 44px); letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.orizzonte small { font-size: 14px; color: var(--testo-2); }
.motivo { display: flex; align-items: center; gap: 10px; font-size: 14px; margin: 10px 0; }
.motivo i { display: block; height: 8px; border-radius: 4px; flex: none; }
.motivo i.su { background: #34C759; }
.motivo i.giu { background: #FF3B30; }
.contesto { display: grid; grid-template-columns: auto 1fr; gap: 8px 20px; margin: 0; font-size: 15px; }
.contesto dt { color: var(--testo-2); }
.contesto dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
.nd { color: var(--testo-2); font-style: italic; }
.errore { max-width: 640px; margin: 96px auto; text-align: center; font-size: 19px; }
.errore a { display: inline-block; margin-top: 14px; }
.piede { background: var(--grigio); color: var(--testo-2); font-size: 12px; text-align: center; padding: 24px 22px; border-top: 1px solid var(--bordo); }

/* comparsa delle sezioni (solo se il JavaScript l'ha attivata e l'utente non ha ridotto le animazioni) */
html.anima .rivela { opacity: 0; transform: translateY(24px); transition: opacity 600ms ease, transform 600ms ease; }
html.anima .rivela.visibile { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  html.anima .rivela { opacity: 1; transform: none; transition: none; }
  * { transition: none !important; }
}
@media (max-width: 820px) {
  .passi, .numeri { grid-template-columns: 1fr 1fr; }
  .filtri { grid-template-columns: 1fr 1fr; }
  .griglia-scheda { grid-template-columns: 1fr; }
  .previsione { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .voci a { display: none; }
  .voci a[href="esplora.html"] { display: inline; }
  .filtri, .numeri.tre { grid-template-columns: 1fr; }
  .sezione { padding: 64px 18px; }
  .pannello { padding: 18px; }
}
```

- [ ] **Passo 2: Controllo**

Lancia: `grep -c "{" sito/stile.css; grep -c "}" sito/stile.css`
Atteso: i due numeri sono uguali (parentesi bilanciate).

---

### Task 8: Lingua e caricamento dati

**File:**
- Crea: `sito/js/lingua.js`, `sito/js/dati.js`

- [ ] **Passo 1: `sito/js/lingua.js`**

```js
// Cambio di lingua IT/EN: i testi stanno in lingue/<lingua>.json; nelle pagine ci sono solo le chiavi:
//   data-testo="home.titolo"                 -> textContent
//   data-testo-attr="placeholder:esplora.cerca" -> attributo
const LINGUE = ["it", "en"];
let lingua = "it";
let testi = {};
const ascoltatori = [];

function leggiSalvata() {
  try { return localStorage.getItem("glance-lingua"); } catch { return null; }
}
function salva(l) {
  try { localStorage.setItem("glance-lingua", l); } catch { /* il browser non salva: si riparte dall'italiano */ }
}

export function linguaCorrente() { return lingua; }

export function t(chiave) {
  const v = chiave.split(".").reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), testi);
  return v === undefined ? chiave : v;
}

export function applicaTesti(radice = document) {
  radice.querySelectorAll("[data-testo]").forEach(el => { el.textContent = t(el.dataset.testo); });
  radice.querySelectorAll("[data-testo-attr]").forEach(el => {
    const [attributo, chiave] = el.dataset.testoAttr.split(":");
    el.setAttribute(attributo, t(chiave));
  });
  document.documentElement.lang = lingua;
  document.querySelectorAll(".lingua button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lingua === lingua)));
}

export async function impostaLingua(l) {
  lingua = LINGUE.includes(l) ? l : "it";
  const r = await fetch(`lingue/${lingua}.json`);
  testi = await r.json();
  salva(lingua);
  applicaTesti();
  ascoltatori.forEach(cb => cb(lingua));
}

export function quandoCambiaLingua(cb) { ascoltatori.push(cb); }

export async function avviaLingua() {
  document.querySelectorAll(".lingua button").forEach(b => b.addEventListener("click", () => impostaLingua(b.dataset.lingua)));
  await impostaLingua(leggiSalvata() || "it");
}
```

- [ ] **Passo 2: `sito/js/dati.js`**

```js
// Caricamento dei file JSON e messaggio d'errore al posto della pagina bianca.
import { t } from "./lingua.js";

export async function caricaJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

export function mostraErrore(contenitore, chiave) {
  const box = document.createElement("div");
  box.className = "errore";
  box.setAttribute("role", "alert");
  const p = document.createElement("p");
  p.textContent = t(chiave);
  const a = document.createElement("a");
  a.href = "esplora.html";
  a.textContent = t("errori.torna");
  box.append(p, a);
  contenitore.replaceChildren(box);
}
```

- [ ] **Passo 3: Controllo della sintassi**

Lancia: `node --check sito/js/lingua.js && node --check sito/js/dati.js && echo ok`
Atteso: `ok`.

---

### Task 9: Grafici (SVG)

**File:**
- Crea: `sito/js/grafici.js`

- [ ] **Passo 1: Scrivere `sito/js/grafici.js`**

```js
// Grafici disegnati in SVG, senza librerie: punti (Esplora), storico del valore, radar, barre dei motivi.
import { scalaLog, scalaLineare } from "./logica.js";

const NS = "http://www.w3.org/2000/svg";
export const COLORI_RUOLO = { G: "#AF52DE", D: "#34C759", M: "#0071E3", F: "#FF9F0A" };
const FORME_RUOLO = { G: "quadrato", D: "triangolo", M: "cerchio", F: "rombo" };   // il ruolo non dipende solo dal colore

export function el(nome, attributi = {}) {
  const e = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attributi)) e.setAttribute(k, v);
  return e;
}
function testo(x, y, s, attributi = {}) {
  const e = el("text", { x, y, ...attributi });
  e.textContent = s;
  return e;
}
function simbolo(forma, x, y, r, colore) {
  if (forma === "quadrato") return el("rect", { x: x - r, y: y - r, width: 2 * r, height: 2 * r, fill: colore });
  if (forma === "triangolo") return el("polygon", { points: `${x},${y - r * 1.2} ${x - r * 1.1},${y + r * 0.8} ${x + r * 1.1},${y + r * 0.8}`, fill: colore });
  if (forma === "rombo") return el("polygon", { points: `${x},${y - r * 1.3} ${x + r * 1.1},${y} ${x},${y + r * 1.3} ${x - r * 1.1},${y}`, fill: colore });
  return el("circle", { cx: x, cy: y, r, fill: colore });
}

// punti: [{x: valore oggi, y: crescita, ruolo, id, etichetta}]
export function graficoPunti(contenitore, punti, { etichettaX, etichettaY, formatoX, formatoY, suClic, suPassaggio }) {
  const W = 920, H = 340, m = { s: 64, d: 20, a: 20, b: 48 };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": `${etichettaX} · ${etichettaY}` });
  contenitore.replaceChildren(svg);
  if (punti.length === 0) return;
  const xs = punti.map(p => p.x), ys = punti.map(p => p.y);
  const xMin = Math.max(0.01, Math.min(...xs) * 0.9), xMax = Math.max(...xs) * 1.1;
  const yMin = Math.min(0, ...ys), yMax = Math.max(0.01, ...ys) * 1.05;
  const X = v => scalaLog(Math.max(v, xMin), xMin, xMax, m.s, W - m.d);
  const Y = v => scalaLineare(v, yMin, yMax, H - m.b, m.a);
  svg.appendChild(el("line", { x1: m.s, y1: H - m.b, x2: W - m.d, y2: H - m.b, stroke: "#D2D2D7" }));
  svg.appendChild(el("line", { x1: m.s, y1: m.a, x2: m.s, y2: H - m.b, stroke: "#D2D2D7" }));
  [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200].filter(v => v >= xMin && v <= xMax).forEach(v => {
    svg.appendChild(el("line", { x1: X(v), y1: H - m.b, x2: X(v), y2: H - m.b + 5, stroke: "#6E6E73" }));
    svg.appendChild(testo(X(v), H - m.b + 18, formatoX(v), { "font-size": 11, fill: "#6E6E73", "text-anchor": "middle" }));
  });
  for (let i = 0; i <= 4; i++) {
    const v = yMin + (i * (yMax - yMin)) / 4;
    svg.appendChild(el("line", { x1: m.s, y1: Y(v), x2: W - m.d, y2: Y(v), stroke: "#F0F0F2" }));
    svg.appendChild(testo(m.s - 8, Y(v) + 4, formatoY(v), { "font-size": 11, fill: "#6E6E73", "text-anchor": "end" }));
  }
  const cy = (m.a + H - m.b) / 2;
  svg.appendChild(testo((m.s + W - m.d) / 2, H - 8, etichettaX, { "font-size": 12, fill: "#6E6E73", "text-anchor": "middle" }));
  svg.appendChild(testo(14, cy, etichettaY, { "font-size": 12, fill: "#6E6E73", "text-anchor": "middle", transform: `rotate(-90 14 ${cy})` }));
  const g = el("g", { opacity: "0.8" });
  punti.forEach(p => {
    const s = simbolo(FORME_RUOLO[p.ruolo] || "cerchio", X(p.x), Y(p.y), 4.5, COLORI_RUOLO[p.ruolo] || "#6E6E73");
    s.style.cursor = "pointer";
    s.addEventListener("click", () => suClic(p));
    s.addEventListener("mouseenter", () => suPassaggio(p, X(p.x) / W, Y(p.y) / H));
    g.appendChild(s);
  });
  svg.appendChild(g);
}

// storico: [{stagione, valore}], previsioni: [{stagione, prev, min, max}]
export function graficoStorico(contenitore, storico, previsioni, { formatoY, etichetta }) {
  const W = 460, H = 220, m = { s: 56, d: 16, a: 16, b: 32 };
  const stagioni = [...storico.map(s => s.stagione), ...previsioni.map(p => p.stagione)];
  const valori = [...storico.map(s => s.valore), ...previsioni.map(p => p.max)].filter(v => v !== null);
  const yMax = Math.max(0.1, ...valori) * 1.1;
  const X = i => scalaLineare(i, 0, Math.max(1, stagioni.length - 1), m.s, W - m.d);
  const Y = v => scalaLineare(v, 0, yMax, H - m.b, m.a);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": etichetta });
  for (let i = 0; i <= 3; i++) {
    const v = (i * yMax) / 3;
    svg.appendChild(el("line", { x1: m.s, y1: Y(v), x2: W - m.d, y2: Y(v), stroke: "#E8E8ED" }));
    svg.appendChild(testo(m.s - 6, Y(v) + 4, formatoY(v), { "font-size": 10, fill: "#6E6E73", "text-anchor": "end" }));
  }
  stagioni.forEach((s, i) => {
    if (i % 2 === 0 || i === stagioni.length - 1) svg.appendChild(testo(X(i), H - 10, s, { "font-size": 10, fill: "#6E6E73", "text-anchor": "middle" }));
  });
  const n = storico.length;
  if (n && previsioni.length) {
    const inizio = `${X(n - 1)},${Y(storico[n - 1].valore)}`;
    const sopra = previsioni.map((p, j) => `${X(n + j)},${Y(p.max ?? p.prev)}`);
    const sotto = previsioni.map((p, j) => `${X(n + j)},${Y(p.min ?? p.prev)}`).reverse();
    svg.appendChild(el("polygon", { points: [inizio, ...sopra, ...sotto].join(" "), fill: "#0071E3", opacity: "0.12" }));
    const linea = [inizio, ...previsioni.map((p, j) => `${X(n + j)},${Y(p.prev)}`)].join(" ");
    svg.appendChild(el("polyline", { points: linea, fill: "none", stroke: "#0071E3", "stroke-width": 2.5, "stroke-dasharray": "6 5" }));
  }
  if (n) svg.appendChild(el("polyline", { points: storico.map((s, i) => `${X(i)},${Y(s.valore)}`).join(" "), fill: "none", stroke: "#1D1D1F", "stroke-width": 2.5 }));
  contenitore.replaceChildren(svg);
}

// voci: [{etichetta, percentile 0-1}]
export function graficoRadar(contenitore, voci) {
  const W = 380, H = 300, cx = 190, cy = 150, R = 100, n = voci.length;
  const punto = (i, r) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img",
    "aria-label": voci.map(v => `${v.etichetta} ${Math.round(v.percentile * 100)}`).join(", ") });
  [0.25, 0.5, 0.75, 1].forEach(f => svg.appendChild(el("polygon", { points: voci.map((_, i) => punto(i, R * f).join(",")).join(" "), fill: "none", stroke: "#E8E8ED" })));
  svg.appendChild(el("polygon", { points: voci.map((v, i) => punto(i, R * v.percentile).join(",")).join(" "), fill: "#0071E3", "fill-opacity": "0.18", stroke: "#0071E3", "stroke-width": 2 }));
  voci.forEach((v, i) => {
    const [x, y] = punto(i, R + 18);
    const ancora = x < cx - 5 ? "end" : x > cx + 5 ? "start" : "middle";
    svg.appendChild(testo(x, y + 4, `${v.etichetta} ${Math.round(v.percentile * 100)}`, { "font-size": 10.5, fill: "#1D1D1F", "text-anchor": ancora }));
  });
  contenitore.replaceChildren(svg);
}

// motivi: [{feature, effetto}] (effetto > 0 spinge in su)
export function barreMotivi(contenitore, motivi, nomeFeature, testoSu, testoGiu) {
  const massimo = Math.max(1e-9, ...motivi.map(m => Math.abs(m.effetto)));
  contenitore.replaceChildren(...motivi.map(m => {
    const riga = document.createElement("div");
    riga.className = "motivo";
    riga.title = m.effetto > 0 ? testoSu : testoGiu;
    const barra = document.createElement("i");
    barra.className = m.effetto > 0 ? "su" : "giu";
    barra.style.width = `${Math.max(6, Math.round((Math.abs(m.effetto) / massimo) * 140))}px`;
    const s = document.createElement("span");
    s.textContent = `${m.effetto > 0 ? "↑" : "↓"} ${nomeFeature(m.feature)}`;
    riga.append(barra, s);
    return riga;
  }));
}
```

- [ ] **Passo 2: Controllo della sintassi**

Lancia: `node --check sito/js/grafici.js && echo ok`
Atteso: `ok`.

---

### Task 10: Pagina Esplora

**File:**
- Crea: `sito/esplora.html`, `sito/js/esplora.js`

- [ ] **Passo 1: `sito/esplora.html`**

```html
<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Esplora · Glance</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="stile.css">
<script type="module" src="js/esplora.js"></script>
</head>
<body>
<a class="salta" href="#contenuto" data-testo="nav.salta">Vai al contenuto</a>
<nav class="barra" aria-label="Glance">
  <a class="marchio" href="index.html">Glance</a>
  <div class="voci">
    <a href="index.html#come" data-testo="nav.come">Come funziona</a>
    <a href="index.html#risultati" data-testo="nav.risultati">Risultati</a>
    <a href="esplora.html" aria-current="page" data-testo="nav.esplora">Esplora</a>
    <div class="lingua" role="group" aria-label="Lingua / Language"><button type="button" data-lingua="it">IT</button><button type="button" data-lingua="en">EN</button></div>
  </div>
</nav>
<main id="contenuto">
<section class="sezione grigia">
  <h1 data-testo="esplora.titolo">Esplora.</h1>
  <p class="sotto" data-testo="esplora.sottotitolo"></p>
  <div class="pannello largo">
    <form id="filtri" class="filtri" onsubmit="return false">
      <div class="campo"><label for="f-eta"><span data-testo="esplora.eta_max"></span>: <b id="v-eta"></b></label>
        <input id="f-eta" type="range" min="16" max="40" step="1" value="23"></div>
      <div class="campo"><label for="f-valore"><span data-testo="esplora.valore_max"></span>: <b id="v-valore"></b></label>
        <input id="f-valore" type="range" min="0.5" max="100" step="0.5" value="10"></div>
      <div class="campo"><label for="f-minuti"><span data-testo="esplora.minuti_min"></span>: <b id="v-minuti"></b></label>
        <input id="f-minuti" type="range" min="0" max="3000" step="100" value="900"></div>
      <div class="campo"><label for="f-campionato" data-testo="esplora.campionato"></label><select id="f-campionato"></select></div>
      <div class="campo"><label for="f-testo" data-testo="esplora.cerca"></label><input id="f-testo" type="search" autocomplete="off"></div>
      <fieldset class="campo" id="f-ruoli"><legend data-testo="esplora.ruolo"></legend><div class="chips">
        <label class="chip"><input type="checkbox" value="G"><span data-testo="ruoli.G"></span></label>
        <label class="chip"><input type="checkbox" value="D"><span data-testo="ruoli.D"></span></label>
        <label class="chip"><input type="checkbox" value="M"><span data-testo="ruoli.M"></span></label>
        <label class="chip"><input type="checkbox" value="F"><span data-testo="ruoli.F"></span></label>
      </div></fieldset>
      <fieldset class="campo" id="f-orizzonte"><legend data-testo="esplora.orizzonte"></legend><div class="chips">
        <label class="chip"><input type="radio" name="orizzonte" value="1" checked><span data-testo="esplora.anno1"></span></label>
        <label class="chip"><input type="radio" name="orizzonte" value="2"><span data-testo="esplora.anni2"></span></label>
        <label class="chip"><input type="radio" name="orizzonte" value="3"><span data-testo="esplora.anni3"></span></label>
      </div></fieldset>
    </form>
    <div class="contenitore-grafico"><div id="grafico"></div><div id="tooltip" class="tooltip" hidden></div></div>
    <ul class="legenda">
      <li><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="#0071E3"/></svg><span data-testo="ruoli.M"></span></li>
      <li><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><polygon points="6,0.5 11.5,11 0.5,11" fill="#34C759"/></svg><span data-testo="ruoli.D"></span></li>
      <li><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><polygon points="6,0 12,6 6,12 0,6" fill="#FF9F0A"/></svg><span data-testo="ruoli.F"></span></li>
      <li><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="1" y="1" width="10" height="10" fill="#AF52DE"/></svg><span data-testo="ruoli.G"></span></li>
    </ul>
    <p id="nota-grafico" class="nota"></p>
    <div class="scorre">
      <table id="tabella">
        <caption class="vh" data-testo="esplora.didascalia"></caption>
        <thead><tr>
          <th scope="col">#</th>
          <th scope="col" data-colonna="nome"><button type="button" data-testo="col.nome"></button></th>
          <th scope="col" data-colonna="eta"><button type="button" data-testo="col.eta"></button></th>
          <th scope="col" data-colonna="ruolo"><button type="button" data-testo="col.ruolo"></button></th>
          <th scope="col" data-colonna="club"><button type="button" data-testo="col.club"></button></th>
          <th scope="col" class="num" data-colonna="valore"><button type="button" data-testo="col.valore"></button></th>
          <th scope="col" class="num" data-colonna="prev"><button type="button" data-testo="col.prev"></button></th>
          <th scope="col" class="num" data-testo="col.banda"></th>
          <th scope="col" class="num" data-colonna="cresc"><button type="button" data-testo="col.cresc"></button></th>
        </tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <div class="pagine">
      <button id="prec" type="button" data-testo="esplora.prec"></button>
      <span id="pagina" aria-live="polite"></span>
      <button id="succ" type="button" data-testo="esplora.succ"></button>
      <span id="conteggio" aria-live="polite"></span>
      <button id="scarica" type="button" class="btn piccolo" data-testo="esplora.scarica"></button>
    </div>
  </div>
</section>
</main>
<footer class="piede"><p data-testo="piede.testo"></p></footer>
</body>
</html>
```

- [ ] **Passo 2: `sito/js/esplora.js`**

```js
// Pagina Esplora: filtri -> grafico a punti + tabella (sempre sincronizzati), CSV della vista filtrata.
import { avviaLingua, t, linguaCorrente, quandoCambiaLingua } from "./lingua.js";
import { caricaJSON, mostraErrore } from "./dati.js";
import { filtra, ordina, pagina, numeroPagine, inCSV, formatoMilioni, formatoPercentuale, PER_PAGINA } from "./logica.js";
import { graficoPunti } from "./grafici.js";

const MAX_PUNTI = 1500;            // oltre, il grafico diventa illeggibile e lento: la tabella li mostra tutti
const stato = {
  f: { etaMin: 16, etaMax: 23, valoreMax: 10, minutiMin: 900, ruoli: [], campionato: "", testo: "" },
  h: 1, colonna: "cresc", verso: "desc", pagina: 1,
};
let tutti = [];
let filtrati = [];
const $ = s => document.querySelector(s);
const locale = () => (linguaCorrente() === "it" ? "it-IT" : "en-GB");

function leggiFiltri() {
  stato.f.etaMax = Number($("#f-eta").value);
  stato.f.valoreMax = Number($("#f-valore").value);
  stato.f.minutiMin = Number($("#f-minuti").value);
  stato.f.campionato = $("#f-campionato").value;
  stato.f.testo = $("#f-testo").value;
  stato.f.ruoli = [...document.querySelectorAll("#f-ruoli input:checked")].map(c => c.value);
  stato.h = Number(document.querySelector("#f-orizzonte input:checked").value);
  stato.pagina = 1;
}

function mostraValoriFiltri() {
  $("#v-eta").textContent = stato.f.etaMax;
  $("#v-valore").textContent = formatoMilioni(stato.f.valoreMax, linguaCorrente());
  $("#v-minuti").textContent = stato.f.minutiMin.toLocaleString(locale());
}

function disegnaGrafico() {
  const l = linguaCorrente(), h = stato.h;
  const punti = ordina(filtrati, "cresc", "desc", h).slice(0, MAX_PUNTI)
    .filter(g => g.cresc[h - 1] !== null)
    .map(g => ({ x: g.valore, y: g.cresc[h - 1], ruolo: g.ruolo, id: g.id,
      etichetta: `${g.nome} · ${formatoMilioni(g.valore, l)} → ${formatoMilioni(g.prev[h - 1], l)}` }));
  const tip = $("#tooltip");
  graficoPunti($("#grafico"), punti, {
    etichettaX: t("esplora.asse_x"), etichettaY: t("esplora.asse_y"),
    formatoX: v => formatoMilioni(v, l), formatoY: v => formatoPercentuale(v),
    suClic: p => { location.href = `giocatore.html?id=${p.id}`; },
    suPassaggio: (p, fx, fy) => {
      tip.textContent = p.etichetta;
      tip.style.left = `${fx * 100}%`;
      tip.style.top = `${fy * 100}%`;
      tip.hidden = false;
    },
  });
  $("#grafico").onmouseleave = () => { tip.hidden = true; };
  $("#nota-grafico").textContent = filtrati.length > MAX_PUNTI ? t("esplora.nota_punti").replace("{n}", MAX_PUNTI.toLocaleString(locale())) : "";
}

function disegnaTabella() {
  const l = linguaCorrente(), h = stato.h;
  const inizio = (stato.pagina - 1) * PER_PAGINA;
  const righe = pagina(ordina(filtrati, stato.colonna, stato.verso, h), stato.pagina).map((g, i) => {
    const tr = document.createElement("tr");
    const celle = [inizio + i + 1, null, g.eta, t(`ruoli.${g.ruolo}`), g.club, formatoMilioni(g.valore, l),
      formatoMilioni(g.prev[h - 1], l), `${formatoMilioni(g.min[h - 1], l)} – ${formatoMilioni(g.max[h - 1], l)}`,
      formatoPercentuale(g.cresc[h - 1])];
    celle.forEach((c, j) => {
      const td = document.createElement("td");
      if (j === 1) {
        const a = document.createElement("a");
        a.href = `giocatore.html?id=${g.id}`;
        a.textContent = g.nome;
        td.appendChild(a);
      } else {
        td.textContent = c;
      }
      if (j >= 5) td.className = "num";
      if (j === 8 && g.cresc[h - 1] !== null) td.classList.add(g.cresc[h - 1] >= 0 ? "su" : "giu");
      tr.appendChild(td);
    });
    return tr;
  });
  $("#tabella tbody").replaceChildren(...righe);
  $("#conteggio").textContent = t("esplora.conteggio").replace("{n}", filtrati.length.toLocaleString(locale()));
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
  disegnaGrafico();
  disegnaTabella();
}

function scaricaCSV() {
  const csv = inCSV(ordina(filtrati, stato.colonna, stato.verso, stato.h), stato.h);
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `glance_esplora_+${stato.h}.csv`;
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
    tutti = await caricaJSON("dati/giocatori.json");
  } catch {
    mostraErrore($("main"), "errori.dati");
    return;
  }
  riempiCampionati();
  document.querySelectorAll("#filtri input, #filtri select").forEach(c => c.addEventListener("input", () => { leggiFiltri(); aggiorna(); }));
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
  quandoCambiaLingua(aggiorna);
  leggiFiltri();
  aggiorna();
}

avvia();
```

- [ ] **Passo 3: Controllo**

Lancia: `node --check sito/js/esplora.js && echo ok`
Atteso: `ok`. La prova nel browser si fa nel Task 13.

---

### Task 11: Scheda del giocatore

**File:**
- Crea: `sito/giocatore.html`, `sito/js/giocatore.js`

- [ ] **Passo 1: `sito/giocatore.html`**

```html
<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Giocatore · Glance</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="stile.css">
<script type="module" src="js/giocatore.js"></script>
</head>
<body>
<a class="salta" href="#contenuto" data-testo="nav.salta">Vai al contenuto</a>
<nav class="barra" aria-label="Glance">
  <a class="marchio" href="index.html">Glance</a>
  <div class="voci">
    <a href="index.html#come" data-testo="nav.come">Come funziona</a>
    <a href="index.html#risultati" data-testo="nav.risultati">Risultati</a>
    <a href="esplora.html" data-testo="nav.esplora">Esplora</a>
    <div class="lingua" role="group" aria-label="Lingua / Language"><button type="button" data-lingua="it">IT</button><button type="button" data-lingua="en">EN</button></div>
  </div>
</nav>
<main id="contenuto">
  <section class="sezione intestazione">
    <p class="indietro"><a href="esplora.html" data-testo="scheda.indietro">‹ Esplora</a></p>
    <h1 id="nome"></h1>
    <p class="sotto" id="sottotitolo"></p>
  </section>
  <section class="griglia-scheda">
    <article class="card larga"><h2 data-testo="scheda.previsione"></h2><p id="oggi" class="oggi"></p><div id="previsione" class="previsione"></div></article>
    <article class="card"><h2 data-testo="scheda.storico"></h2><div id="storico"></div></article>
    <article class="card"><h2 data-testo="scheda.radar"></h2><div id="radar"></div><p class="nota" data-testo="scheda.radar_nota"></p></article>
    <article class="card"><h2 data-testo="scheda.motivi"></h2><div id="motivi"></div><p class="nota" data-testo="scheda.motivi_nota"></p></article>
    <article class="card"><h2 data-testo="scheda.contesto"></h2><dl id="contesto" class="contesto"></dl></article>
  </section>
</main>
<footer class="piede"><p data-testo="piede.testo"></p></footer>
</body>
</html>
```

- [ ] **Passo 2: `sito/js/giocatore.js`**

```js
// Scheda del giocatore: giocatore.html?id=<player_id> -> dati/schede/<id>.json
import { avviaLingua, t, linguaCorrente, quandoCambiaLingua } from "./lingua.js";
import { caricaJSON, mostraErrore } from "./dati.js";
import { formatoMilioni, formatoPercentuale } from "./logica.js";
import { graficoStorico, graficoRadar, barreMotivi } from "./grafici.js";

const STAGIONI_FUTURE = ["26/27", "27/28", "28/29"];
const $ = s => document.querySelector(s);
let g = null;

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
  const locale = l === "it" ? "it-IT" : "en-GB";
  document.title = `${g.nome} · Glance`;
  $("#nome").textContent = g.nome;
  $("#sottotitolo").textContent = [`${g.eta} ${t("scheda.anni")}`, t(`ruoli.${g.ruolo}`), g.club, g.campionato,
    `${g.minuti.toLocaleString(locale)} ${t("scheda.minuti")}`].join(" · ");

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
    return d;
  }));

  if (g.storico && g.storico.length) {
    const previsioni = STAGIONI_FUTURE.map((s, i) => ({ stagione: s, prev: g.prev[i], min: g.min[i], max: g.max[i] }));
    graficoStorico($("#storico"), g.storico, previsioni, { formatoY: v => formatoMilioni(v, l), etichetta: t("scheda.storico") });
  } else nonDisponibile("#storico");

  if (g.radar && g.radar.length) graficoRadar($("#radar"), g.radar.map(r => ({ etichetta: t(`statistiche.${r.stat}`), percentile: r.percentile })));
  else nonDisponibile("#radar");

  if (g.motivi && g.motivi.length) barreMotivi($("#motivi"), g.motivi, nomeFeature, t("scheda.spinge_su"), t("scheda.spinge_giu"));
  else nonDisponibile("#motivi");

  const righe = [
    ["scheda.infortuni_stagione", g.infortuni?.giorni_stagione, v => `${Math.round(v)} ${t("scheda.giorni")}`],
    ["scheda.infortuni_gravi", g.infortuni?.gravi, v => String(Math.round(v))],
    ["scheda.infortuni_carriera", g.infortuni?.giorni_carriera, v => `${Math.round(v)} ${t("scheda.giorni")}`],
    ["scheda.ultimo_costo", g.trasferimenti?.ultimo_costo, v => formatoMilioni(v, l)],
    ["scheda.mesi_nel_club", g.trasferimenti?.mesi_nel_club, v => String(Math.round(v))],
    ["scheda.prestiti", g.trasferimenti?.prestiti, v => String(Math.round(v))],
    ["scheda.in_prestito", g.trasferimenti?.in_prestito, v => t(v ? "scheda.si" : "scheda.no")],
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
  disegna();
  quandoCambiaLingua(disegna);
}

avvia();
```

- [ ] **Passo 3: Controllo**

Lancia: `node --check sito/js/giocatore.js && echo ok`
Atteso: `ok`.

---

### Task 12: Home

**File:**
- Crea: `sito/index.html`, `sito/js/home.js`

- [ ] **Passo 1: `sito/index.html`**

```html
<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Glance · Predictive Football Scouting</title>
<meta name="description" content="Glance prevede il valore di mercato dei calciatori e aiuta lo scouting.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="stile.css">
<script type="module" src="js/home.js"></script>
</head>
<body>
<a class="salta" href="#contenuto" data-testo="nav.salta">Vai al contenuto</a>
<nav class="barra" aria-label="Glance">
  <a class="marchio" href="index.html">Glance</a>
  <div class="voci">
    <a href="#come" data-testo="nav.come">Come funziona</a>
    <a href="#risultati" data-testo="nav.risultati">Risultati</a>
    <a href="esplora.html" data-testo="nav.esplora">Esplora</a>
    <div class="lingua" role="group" aria-label="Lingua / Language"><button type="button" data-lingua="it">IT</button><button type="button" data-lingua="en">EN</button></div>
  </div>
</nav>
<main id="contenuto">
  <section class="apertura">
    <video id="video-apertura" muted playsinline preload="auto" poster="img/apertura.jpg" aria-hidden="true">
      <source src="img/apertura.mp4" type="video/mp4">
    </video>
    <h1 data-testo="home.titolo">Scopri chi crescerà. Prima degli altri.</h1>
    <p data-testo="home.sottotitolo"></p>
    <a class="btn" href="esplora.html" data-testo="home.cta">Esplora i giocatori</a>
    <a class="link-chiaro" href="#come" data-testo="home.cta2">Come funziona ›</a>
  </section>

  <section class="sezione rivela" id="problema">
    <h2 data-testo="home.problema_titolo"></h2>
    <p class="sotto" data-testo="home.problema_testo"></p>
  </section>

  <section class="sezione grigia rivela" id="come">
    <h2 data-testo="home.come_titolo"></h2>
    <ol class="passi">
      <li><b data-testo="home.passo1_t"></b><p data-testo="home.passo1"></p></li>
      <li><b data-testo="home.passo2_t"></b><p data-testo="home.passo2"></p></li>
      <li><b data-testo="home.passo3_t"></b><p data-testo="home.passo3"></p></li>
      <li><b data-testo="home.passo4_t"></b><p data-testo="home.passo4"></p></li>
    </ol>
  </section>

  <section class="sezione rivela" data-dati-home>
    <h2 data-testo="home.numeri_titolo"></h2>
    <div class="numeri">
      <div class="numero"><b id="n-giocatori">–</b><span data-testo="home.n_giocatori"></span></div>
      <div class="numero"><b id="n-campionati">–</b><span data-testo="home.n_campionati"></span></div>
      <div class="numero"><b id="n-stagioni">–</b><span data-testo="home.n_stagioni"></span></div>
      <div class="numero"><b id="n-spearman">–</b><span data-testo="home.n_spearman"></span></div>
    </div>
  </section>

  <section class="sezione grigia rivela" id="risultati" data-dati-home>
    <h2 id="bt-titolo"></h2>
    <p class="sotto" data-testo="home.bt_testo"></p>
    <div class="numeri tre">
      <div class="numero"><b id="bt-guadagno">–</b><span data-testo="home.bt_guadagno"></span></div>
      <div class="numero"><b id="bt-casuale">–</b><span data-testo="home.bt_casuale"></span></div>
      <div class="numero"><b id="bt-cresciuti">–</b><span data-testo="home.bt_cresciuti"></span></div>
    </div>
    <div class="pannello scorre">
      <table id="bt-tabella">
        <thead><tr>
          <th scope="col" data-testo="home.bt_col.nome"></th>
          <th scope="col" data-testo="home.bt_col.club"></th>
          <th scope="col" data-testo="home.bt_col.eta"></th>
          <th scope="col" class="num" data-testo="home.bt_col.valore"></th>
          <th scope="col" class="num" data-testo="home.bt_col.previsto"></th>
          <th scope="col" class="num" data-testo="home.bt_col.reale"></th>
        </tr></thead>
        <tbody></tbody>
      </table>
    </div>
  </section>

  <section class="sezione rivela" id="limiti">
    <h2 data-testo="home.limiti_titolo"></h2>
    <ul class="limiti">
      <li data-testo="home.limite1"></li>
      <li data-testo="home.limite2"></li>
      <li data-testo="home.limite3"></li>
    </ul>
  </section>

  <section class="sezione grigia rivela" id="chi">
    <h2 data-testo="home.chi_titolo"></h2>
    <p class="sotto" data-testo="home.chi_testo"></p>
  </section>
</main>
<footer class="piede"><p data-testo="piede.testo"></p></footer>
</body>
</html>
```

- [ ] **Passo 2: `sito/js/home.js`**

```js
// Home: numeri chiave e backtest da dati/home.json; video di apertura e comparsa delle sezioni.
import { avviaLingua, t, linguaCorrente, quandoCambiaLingua } from "./lingua.js";
import { caricaJSON } from "./dati.js";
import { formatoMilioni } from "./logica.js";

const $ = s => document.querySelector(s);
let home = null;

function animazioni() {
  const ridotto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const video = $("#video-apertura");
  if (video && !ridotto) video.play().catch(() => { /* il browser blocca l'avvio: resta l'immagine fissa */ });
  if (ridotto || !("IntersectionObserver" in window)) return;
  document.documentElement.classList.add("anima");
  const osservatore = new IntersectionObserver(voci => voci.forEach(v => {
    if (v.isIntersecting) { v.target.classList.add("visibile"); osservatore.unobserve(v.target); }
  }), { threshold: 0.15 });
  document.querySelectorAll(".rivela").forEach(s => osservatore.observe(s));
}

function disegna() {
  const l = linguaCorrente();
  const locale = l === "it" ? "it-IT" : "en-GB";
  $("#n-giocatori").textContent = home.giocatori.toLocaleString(locale);
  $("#n-campionati").textContent = home.campionati.toLocaleString(locale);
  $("#n-stagioni").textContent = home.stagioni.toLocaleString(locale);
  $("#n-spearman").textContent = home.spearman_test[0].toFixed(2).replace(".", l === "it" ? "," : ".");
  const b = home.backtest;
  $("#bt-titolo").textContent = t("home.bt_titolo").replace("{da}", b.stagione_dati).replace("{a}", b.stagione_reale);
  $("#bt-guadagno").textContent = formatoMilioni(b.guadagno_reale, l);
  $("#bt-casuale").textContent = formatoMilioni(b.guadagno_casuale, l);
  $("#bt-cresciuti").textContent = `${b.cresciuti} / ${b.giocatori.length}`;
  $("#bt-tabella tbody").replaceChildren(...b.giocatori.map(g => {
    const tr = document.createElement("tr");
    [g.nome, g.club, g.eta, formatoMilioni(g.valore, l), formatoMilioni(g.previsto, l), formatoMilioni(g.reale, l)].forEach((c, j) => {
      const td = document.createElement("td");
      td.textContent = c;
      if (j >= 3) td.className = "num";
      if (j === 5 && g.reale !== null) td.classList.add(g.reale >= g.valore ? "su" : "giu");
      tr.appendChild(td);
    });
    return tr;
  }));
}

async function avvia() {
  animazioni();
  await avviaLingua();
  try {
    home = await caricaJSON("dati/home.json");
  } catch {
    document.querySelectorAll("[data-dati-home]").forEach(s => { s.hidden = true; });   // le sezioni con numeri spariscono
    return;
  }
  disegna();
  quandoCambiaLingua(disegna);
}

avvia();
```

- [ ] **Passo 3: Controllo**

Lancia: `node --check sito/js/home.js && echo ok`
Atteso: `ok`.

---

### Task 13: Prove finali e documentazione

**File:**
- Modifica: `README.md`

- [ ] **Passo 1: Tutti i test**

```bash
.venv/bin/python -m unittest codice/test_esporta_sito.py -v
node --test sito/test/*.test.mjs
```
Atteso: `OK` per Python e `# fail 0` per JavaScript.

- [ ] **Passo 2: Avviare il sito in locale**

Lancia (in background): `cd sito && ../.venv/bin/python -m http.server 8765`
Poi apri `http://localhost:8765/` nel browser.

- [ ] **Passo 3: Confronto filtri sito ↔ Python**

```bash
.venv/bin/python -c "
import json; g = json.load(open('sito/dati/giocatori.json'))
print(sum(1 for x in g if 16 <= x['eta'] <= 23 and x['valore'] is not None and x['valore'] <= 10 and x['minuti'] >= 900))"
```
Atteso: lo stesso numero che Esplora mostra in "N giocatori" con i filtri iniziali.

- [ ] **Passo 4: Prove nel browser**

Controlla e annota cosa funziona:
1. **Home** in IT e in EN: il video parte e si ferma sul logo; i numeri e la tabella del backtest sono pieni; le sezioni compaiono scorrendo.
2. **Esplora:** muovendo un filtro cambiano insieme grafico, conteggio e tabella; il clic su un punto e su un nome apre la scheda; l'ordinamento per colonna funziona; "Scarica CSV" scarica un file che si apre in Excel.
3. **Scheda** di un giocatore giovane con molti minuti: tutti e 5 i riquadri sono pieni. Scheda di un giocatore con meno di 450 minuti: il radar dice "Dato non disponibile".
4. **Casi limite:** `giocatore.html?id=1` e `giocatore.html?id=abc` mostrano "Giocatore non trovato" con il link a Esplora.
5. **Telefono:** a 375 px di larghezza niente scorrimento orizzontale della pagina (la tabella scorre dentro il suo riquadro).
6. **Animazioni ridotte:** con "riduci movimento" attivo il video non parte e le sezioni sono subito visibili.

- [ ] **Passo 5: Aggiornare `README.md`**

Nella tabella dei comandi aggiungi, dopo il passo 9:

```
python codice/esporta_sito.py                # 10. dati per il sito web                  → sito/dati/
```

e in fondo alle note aggiungi:

```
- **Sito web** (`sito/`, design in `sito/DESIGN.md`): per vederlo in locale, dentro `sito/` lancia `python -m http.server 8765` e apri http://localhost:8765. Per pubblicarlo, carica la cartella `sito/` su GitHub Pages o Netlify. Dopo ogni nuovo modello: `python codice/esporta_sito.py` e ricarica `sito/dati/`.
```

- [ ] **Passo 6: Fermare il server locale** del passo 2.
