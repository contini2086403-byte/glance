"""
esporta_stagioni.py
===================
Previsioni "come allora" per le stagioni passate (pagina Esplora, menu "Previsioni fatte a fine ...").

Per ogni stagione passata S (es. 23/24) e ogni orizzonte k (1, 2, 3 anni):
  - il modello (stesso tipo, stesse informazioni e stessi parametri del modello finale) viene RIADDESTRATO
    usando solo gli esempi il cui valore futuro era gia' noto alla fine di S  (stagione di partenza + k <= S);
  - le bande all'80% vengono tarate (conformal) sui giocatori "calib" dello stesso periodo;
  - poi prevede i giocatori di S (<= 23 anni) e accanto si mette il valore REALE raggiunto dopo k anni.
Cosi' si vede cosa avrebbe detto il modello allora, senza conoscere il futuro.
Parametri: quelli trovati da Optuna per il modello finale (niente nuova ricerca, per fare in pochi minuti).

Scrive: sito/dati/stagioni/<anno>.json  (es. 2023.json = previsioni fatte a fine 23/24)
        sito/dati/stagioni/indice.json  (elenco delle stagioni disponibili)
Uso (dalla cartella glance):  .venv/bin/python sito/esporta_stagioni.py
"""
import json, os, pickle, sys, time, warnings
warnings.filterwarnings("ignore")
import numpy as np, pandas as pd
import lightgbm as lgb

QUI = os.path.dirname(os.path.abspath(__file__))
MF = os.path.join(QUI, "..", "modello_finale")
sys.path.insert(0, MF)
sys.path.insert(0, QUI)
import conformal as C
from esporta_dati import pulisci, scrivi, STEPS

OUT = os.path.join(QUI, "dati", "stagioni")
PRIMA, ULTIMA = 2017, 2024        # stagioni di partenza: 17/18 ... 24/25 (25/26 e' la pagina normale)
ETA_MAX = 23
MIN_ESEMPI = 1500                 # sotto questo numero di esempi di addestramento l'orizzonte non viene mostrato


def nome_stagione(y):
    return f"{y % 100:02d}/{(y + 1) % 100:02d}"


def main():
    t0 = time.time()
    base = pd.read_csv(os.path.join(MF, "glance_base.csv"), usecols=["player_id", "season", "team_name", "league_name", "position"])
    schede = {int(f[:-5]) for f in os.listdir(os.path.join(QUI, "dati", "schede")) if f.endswith(".json") and f[:-5].isdigit()}
    os.makedirs(OUT, exist_ok=True)
    per_stagione = {y: [] for y in range(PRIMA, ULTIMA + 1)}

    for etichetta, csv in [("MOVIMENTO", "training_movimento.csv"), ("PORTIERI", "training_gk.csv")]:
        pkl = pickle.load(open(os.path.join(MF, "modelli", f"{etichetta}.pkl"), "rb"))
        feats = pkl["feats"]
        df = pd.read_csv(os.path.join(MF, csv))
        df = df[(df["cur_value"] > 0) & (df["split"] != "inference")]
        for y in range(PRIMA, ULTIMA + 1):
            gioc = df[(df["season_num_t"] == y) & (df["age_int_t0"] <= ETA_MAX)].reset_index(drop=True)
            if gioc.empty:
                continue
            prev = {k: np.full(len(gioc), np.nan) for k in STEPS}
            lo = {k: np.full(len(gioc), np.nan) for k in STEPS}
            hi = {k: np.full(len(gioc), np.nan) for k in STEPS}
            for k in STEPS:
                vc = f"value_t{k}"
                noti = df[df[vc].notna() & (df["season_num_t"] + k <= y)]       # futuro gia' noto alla fine di y
                cal, tr = noti[noti["split"] == "calib"], noti[noti["split"] != "calib"]
                if len(tr) < MIN_ESEMPI or len(cal) < 100:
                    continue
                m = lgb.LGBMRegressor(objective="regression", metric="rmse", verbosity=-1, **pkl["models"][f"t{k}"]["best_params"])
                m.fit(tr[feats], np.log1p(tr[vc].values) - np.log1p(tr["cur_value"].values))
                pv = lambda d: np.maximum(np.expm1(np.log1p(d["cur_value"].values) + m.predict(d[feats])), 0)
                conf = C.fit_mondrian(cal["age_int_t0"].values, cal["cur_value"].values, pv(cal), cal[vc].values, 4, 0.20)
                prev[k] = pv(gioc)
                lo[k], hi[k] = C.banda(prev[k], C.apply_mondrian(gioc["age_int_t0"].values, gioc["cur_value"].values, conf))
                print(f"  {etichetta:9s} fine {nome_stagione(y)} +{k}: addestrato su {len(tr):5d} esempi, {len(gioc)} giocatori")
            info = base[base["season"] == nome_stagione(y)].drop_duplicates("player_id").set_index("player_id")
            for i, r in gioc.iterrows():
                pid = int(r["player_id"])
                meta = info.loc[pid] if pid in info.index else None
                if all(np.isnan(prev[k][i]) for k in STEPS):
                    continue
                per_stagione[y].append({
                    "id": pid, "nome": str(r["name"]), "eta": int(r["age_int_t0"]),
                    "ruolo": str(meta["position"]) if meta is not None else ("G" if etichetta == "PORTIERI" else ""),
                    "club": str(meta["team_name"]) if meta is not None else "",
                    "campionato": str(meta["league_name"]) if meta is not None else "",
                    "minuti": int(round(r["minutesPlayed_t0"])) if pd.notna(r["minutesPlayed_t0"]) else 0,
                    "valore": pulisci(r["cur_value"]),
                    "prev": [pulisci(prev[k][i]) for k in STEPS], "min": [pulisci(lo[k][i]) for k in STEPS],
                    "max": [pulisci(hi[k][i]) for k in STEPS],
                    "cresc": [pulisci(prev[k][i] / r["cur_value"] - 1, 3) for k in STEPS],
                    "reale": [pulisci(r[f"value_t{k}"]) for k in STEPS],
                    "scheda": pid in schede})

    indice = []
    for y, g in per_stagione.items():
        if g:
            scrivi(os.path.join(OUT, f"{y}.json"), g)
            indice.append({"anno": y, "stagione": nome_stagione(y), "giocatori": len(g)})
    scrivi(os.path.join(OUT, "indice.json"), sorted(indice, key=lambda x: -x["anno"]))
    print(f"[stagioni] {len(indice)} stagioni scritte in {OUT} ({time.time() - t0:.0f} s)")


if __name__ == "__main__":
    main()
