"""
esporta_dati.py
===============
Prepara i dati del sito a partire dal MODELLO FINALE del gruppo (cartella ../modello_finale):
  modelli/MOVIMENTO.pkl e modelli/PORTIERI.pkl  -> previsioni +1/+2/+3 anni con banda 80% (conformal)
  training_movimento.csv / training_gk.csv      -> i giocatori da prevedere (TUTTI i giocatori del 25/26: il loro valore futuro non e' ancora noto, quindi il modello non li ha mai usati per imparare)
  glance_base.csv                               -> club, campionato, ruolo, minuti, storico del valore, statistiche

Scrive:
  sito/dati/giocatori.json      una riga per giocatore (pagina Esplora)
  sito/dati/schede/<id>.json    la scheda di ogni giocatore
  sito/dati/home.json           numeri chiave, precisione e backtest (home)

Prima vanno lanciati, dentro modello_finale/: 1_base_infortuni.py, 2a_features.py, 2b_players.py.
Uso (dalla cartella glance):  .venv/bin/python sito/esporta_dati.py
"""
import json, math, os, pickle, shutil, sys, warnings
warnings.filterwarnings("ignore")
import numpy as np, pandas as pd
from scipy.stats import spearmanr

QUI = os.path.dirname(os.path.abspath(__file__))
MF = os.path.join(QUI, "..", "modello_finale")
sys.path.insert(0, MF)
import conformal as C                      # lo stesso file del modello finale
import metriche as M                       # Spearman percentile vs percentile

OUT = os.path.join(QUI, "dati")
STEPS = [1, 2, 3]
MINUTI_RADAR = 450
N_BACKTEST = 15
VALORE_MINIMO = 0.5    # sotto 0,5 M i valori Transfermarkt sono quasi simbolici: esclusi dal backtest (come il filtro di Esplora)
STAGIONE = "25/26"
RADAR = {
    "F": ["goals", "shotsOnTarget", "keyPasses", "successfulDribbles", "assists", "aerialDuelsWonPercentage", "touches", "rating"],
    "M": ["keyPasses", "accurateOppositionHalfPasses", "successfulDribbles", "interceptions", "tackles", "assists", "groundDuelsWonPercentage", "rating"],
    "D": ["tackles", "interceptions", "aerialDuelsWonPercentage", "groundDuelsWonPercentage", "accurateLongBallsPercentage", "accurateOwnHalfPasses", "accurateOppositionHalfPasses", "rating"],
    "G": ["saves", "savedShotsFromInsideTheBox", "highClaims", "successfulRunsOut", "accurateLongBallsPercentage", "rating"],
}

# ---------------- nomi leggibili delle feature del modello (per "perche' questa previsione") ----------------
BASE_NOMI = {
    "age_exact": ("Età", "Age"), "indice_precocita": ("Precocità (gioca molto per l'età)", "Precocity (plays a lot for age)"),
    "appearances": ("Presenze", "Appearances"), "matchesStarted": ("Partite da titolare", "Matches started"),
    "minutesPlayed": ("Minuti giocati", "Minutes played"), "rating": ("Voto medio", "Average rating"),
    "club_elo": ("Forza del club", "Club strength"), "league_elo": ("Livello del campionato", "League strength"),
    "elo_momentum_1": ("Crescita del club (1 anno)", "Club momentum (1 year)"), "elo_momentum_2": ("Crescita del club (2 anni)", "Club momentum (2 years)"),
    "delta_lega": ("Cambio di campionato", "League change"), "club_elo_pct": ("Forza del club nel campionato", "Club strength within league"),
    "scarto_perf_club": ("Rendimento rispetto ai compagni", "Performance vs teammates"), "scarto_minuti_club": ("Minuti rispetto ai compagni", "Minutes vs teammates"),
    "quota_minuti_pct": ("Quota di minuti in squadra", "Share of team minutes"), "quota_titolare": ("Quota da titolare", "Share of starts"),
    "inj_days_t": ("Giorni di infortunio", "Injury days"), "inj_games_t": ("Partite saltate per infortunio", "Games missed through injury"),
    "inj_days_cum_t": ("Giorni di infortunio in carriera", "Career injury days"), "inj_games_cum_t": ("Partite saltate in carriera", "Career games missed"),
    "inj_count_cum_t": ("Infortuni in carriera", "Career injuries"), "rating_mean_cum": ("Voto medio in carriera", "Career average rating"),
    "accurateCrossesPercentage": ("Cross riusciti %", "Accurate crosses %"), "accurateLongBallsPercentage": ("Lanci lunghi %", "Long balls %"),
    "aerialDuelsWonPercentage": ("Duelli aerei vinti %", "Aerial duels won %"), "groundDuelsWonPercentage": ("Duelli a terra vinti %", "Ground duels won %"),
    "goalConversionPercentage": ("Conversione dei tiri %", "Shot conversion %"), "touches": ("Tocchi", "Touches"),
    "successfulDribbles": ("Dribbling riusciti", "Dribbles"), "keyPasses": ("Passaggi chiave", "Key passes"),
    "accurateOppositionHalfPasses": ("Passaggi nella metà avversaria", "Passes in opposition half"), "accurateOwnHalfPasses": ("Passaggi nella propria metà", "Passes in own half"),
    "totalShots": ("Tiri", "Shots"), "shotsOnTarget": ("Tiri in porta", "Shots on target"), "shotsOnTargetPct": ("Tiri in porta %", "Shots on target %"),
    "headedGoals": ("Gol di testa", "Headed goals"), "tackles": ("Contrasti", "Tackles"), "errorLeadToShot": ("Errori che portano al tiro", "Errors leading to shot"),
    "proxy_xg_p90": ("Pericolosità al tiro", "Shooting threat"), "proxy_xa_p90": ("Pericolosità negli assist", "Chance creation"),
    "wasFouled": ("Falli subiti", "Fouls won"), "interceptions": ("Intercetti", "Interceptions"),
    "pct_appearances": ("Presenze rispetto ai coetanei", "Appearances vs peers"), "pct_proxy_xg_p90": ("Pericolosità al tiro vs coetanei", "Shooting threat vs peers"),
    "pct_proxy_xa_p90": ("Creazione di occasioni vs coetanei", "Chance creation vs peers"), "pct_touches": ("Tocchi vs coetanei", "Touches vs peers"),
    "pct_successfulDribbles": ("Dribbling vs coetanei", "Dribbles vs peers"), "pct_keyPasses": ("Passaggi chiave vs coetanei", "Key passes vs peers"),
    "pct_wasFouled": ("Falli subiti vs coetanei", "Fouls won vs peers"), "pct_interceptions": ("Intercetti vs coetanei", "Interceptions vs peers"),
    "pct_aerialDuelsWonPercentage": ("Duelli aerei vs coetanei", "Aerial duels vs peers"), "pct_groundDuelsWonPercentage": ("Duelli a terra vs coetanei", "Ground duels vs peers"),
    "height": ("Altezza", "Height"), "pos_D": ("Ruolo: difensore", "Position: defender"), "pos_F": ("Ruolo: attaccante", "Position: forward"),
    "pos_G": ("Ruolo: portiere", "Position: goalkeeper"), "pos_M": ("Ruolo: centrocampista", "Position: midfielder"), "pos_other": ("Ruolo: altro", "Position: other"),
    "saves": ("Parate", "Saves"), "savedShotsFromInsideTheBox": ("Parate in area", "Saves inside box"), "savedShotsFromOutsideTheBox": ("Parate da fuori", "Saves outside box"),
    "goalsConcededInsideTheBox": ("Gol subiti in area", "Goals conceded inside box"), "goalsConcededOutsideTheBox": ("Gol subiti da fuori", "Goals conceded outside box"),
    "highClaims": ("Uscite alte", "High claims"), "runsOut": ("Uscite", "Runs out"), "successfulRunsOut": ("Uscite riuscite", "Successful runs out"),
    "successfulRunsOutPct": ("Uscite riuscite %", "Successful runs out %"), "penaltySavePct": ("Rigori parati %", "Penalties saved %"),
    "contract_years_left": ("Anni di contratto rimasti", "Contract years left"), "n_stagioni_input": ("Stagioni di dati", "Seasons of data"),
}
SUFFISSI = {"_t0": ("", ""), "_t1": (", anno prima", ", previous season"), "_t2": (", due anni prima", ", two seasons ago")}


def etichetta(f):
    """Nome leggibile (it, en) di una feature del modello, es. 'delta_rating_t0t1' -> 'Voto medio: variazione in un anno'."""
    tipo = None
    for pref in ("delta_", "slope_", "std_"):
        if f.startswith(pref):
            tipo, f = pref, f[len(pref):]
    if f.endswith("_t0t1"):
        f = f[:-5]
    suff = ("", "")
    for s, v in SUFFISSI.items():
        if f.endswith(s):
            f, suff = f[: -len(s)], v
            break
    it, en = BASE_NOMI.get(f, (f, f))
    if tipo == "delta_":
        return [f"{it}: variazione in un anno", f"{en}: change over one year"]
    if tipo == "slope_":
        return [f"{it}: tendenza", f"{en}: trend"]
    if tipo == "std_":
        return [f"{it}: costanza", f"{en}: consistency"]
    return [it + suff[0], en + suff[1]]


# ---------------- utilita' ----------------
def pulisci(v, cifre=2):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else round(f, cifre)


def scrivi(percorso, oggetto):
    with open(percorso, "w", encoding="utf-8") as fh:
        json.dump(oggetto, fh, ensure_ascii=False, separators=(",", ":"))


def previsioni(pkl, df):
    """Come in 3_train_conformal.py: valore = valore di oggi x crescita prevista; banda 80% conformal."""
    feats = pkl["feats"]
    out = pd.DataFrame(index=df.index)
    for k in STEPS:
        m = pkl["models"][f"t{k}"]
        pe = np.maximum(np.expm1(np.log1p(df["cur_value"].values) + m["model"].predict(df[feats])), 0)
        q = C.apply_mondrian(df["age_int_t0"].values, df["cur_value"].values, m["conf"])
        out[f"prev_{k}"] = pe
        out[f"min_{k}"], out[f"max_{k}"] = C.banda(pe, q)
        out[f"cresc_{k}"] = pe / df["cur_value"].values - 1
    return out


def motivi(pkl, df, n_su=3, n_giu=2):
    """Le feature che spingono di piu' la previsione a +1 anno in su e in giu' (contributi di LightGBM)."""
    feats = pkl["feats"]
    contrib = pkl["models"]["t1"]["model"].predict(df[feats], pred_contrib=True)[:, :-1]
    out = []
    for riga in contrib:
        ordine = np.argsort(riga)
        scelti = [i for i in ordine[::-1][:n_su] if riga[i] > 0] + [i for i in ordine[:n_giu] if riga[i] < 0]
        out.append([{"feature": feats[i], "etichetta": etichetta(feats[i]), "effetto": round(float(riga[i]), 4)} for i in scelti])
    return out


def statistiche_stagione(base, stagione, stats):
    d = base[base["season"] == stagione].drop_duplicates("player_id").set_index("player_id")
    medie = d[stats].copy()
    medie["minuti"] = d["minutesPlayed"]
    medie["ruolo"] = d["position"]
    return medie


def percentili_ruolo(medie, minuti_min):
    out = {}
    pool = medie[medie["minuti"] >= minuti_min]
    for ruolo, stats in RADAR.items():
        g = pool[pool["ruolo"] == ruolo]
        if g.empty:
            continue
        pct = g[stats].rank(pct=True)
        for pid, riga in pct.iterrows():
            out[int(pid)] = [{"stat": s, "percentile": pulisci(riga[s], 3)} for s in stats if pd.notna(riga[s])]
    return out


def storico_valore(base):
    d = base[base["tm_value_mln"] > 0][["player_id", "season", "tm_value_mln"]].dropna()
    d = d.groupby(["player_id", "season"])["tm_value_mln"].max().reset_index()
    d["_o"] = d["season"].str[:2].astype(int)
    return {int(pid): [{"stagione": s, "valore": pulisci(v)} for s, v in zip(g["season"], g["tm_value_mln"])]
            for pid, g in d.sort_values("_o").groupby("player_id")}


def stagione_testo(anno):
    """2015 -> "15/16" """
    return f"{anno % 100:02d}/{(anno + 1) % 100:02d}"


def soglia_banda(giocatori, k, quota=0.75):
    """rapporto max/min della banda a +k anni che separa il 25% di previsioni con la banda piu' larga"""
    r = sorted(g["max"][k - 1] / g["min"][k - 1] if g["min"][k - 1] and g["min"][k - 1] > 0 else float("inf")
               for g in giocatori if g["max"][k - 1] is not None and g["min"][k - 1] is not None)
    return pulisci(r[min(len(r) - 1, int(quota * len(r)))], 2) if r else None


ESEMPIO_VETRINA = 1961117   # José Neto (SL Benfica B): la prima scheda della giostra, se rispetta i criteri


def vetrina(giocatori, quanti=24, per_campionato=2):
    """Schede della giostra in home: giovani fino a 21 anni, almeno 900 minuti, valore tra 0,5 e 15 M,
    ordinati per crescita prevista a un anno; al massimo 2 per campionato (cosi' si vedono campionati diversi)."""
    ok = [g for g in giocatori if g["eta"] <= 21 and g["minuti"] >= 900 and g["valore"] is not None and 0.5 <= g["valore"] <= 15
          and None not in (g["prev"][0], g["min"][0], g["max"][0], g["cresc"][0])]
    ok.sort(key=lambda g: (g["id"] != ESEMPIO_VETRINA, -g["cresc"][0]))
    scelti, conta = [], {}
    for g in ok:
        if conta.get(g["campionato"], 0) >= per_campionato and g["id"] != ESEMPIO_VETRINA:
            continue
        conta[g["campionato"]] = conta.get(g["campionato"], 0) + 1
        scelti.append({"id": g["id"], "nome": g["nome"], "eta": g["eta"], "ruolo": g["ruolo"], "club": g["club"],
                       "valore": g["valore"], "prev": g["prev"][0], "min": g["min"][0], "max": g["max"][0], "cresc": g["cresc"][0]})
        if len(scelti) == quanti:
            break
    return scelti


def main():
    base = pd.read_csv(os.path.join(MF, "glance_base.csv"))
    info = base[base["season"] == STAGIONE].drop_duplicates("player_id").set_index("player_id")
    storico = storico_valore(base)
    tutte = sorted({s for v in RADAR.values() for s in v})
    radar = percentili_ruolo(statistiche_stagione(base, STAGIONE, tutte), MINUTI_RADAR)

    if os.path.exists(os.path.join(OUT, "schede")):
        shutil.rmtree(os.path.join(OUT, "schede"))
    os.makedirs(os.path.join(OUT, "schede"))

    giocatori, prec_calib, backtest_righe = [], {}, []
    verifica = {"previsioni": 0, "giocatori": set(), "stagioni": set(), "base": []}   # per "Come e' stato calcolato" (home)
    for etichetta_modello, csv in [("MOVIMENTO", "training_movimento.csv"), ("PORTIERI", "training_gk.csv")]:
        pkl = pickle.load(open(os.path.join(MF, "modelli", f"{etichetta_modello}.pkl"), "rb"))
        df = pd.read_csv(os.path.join(MF, csv))

        # 1) previsioni per TUTTI i giocatori del 25/26 (16-23 anni), non solo lo split "inference" (<= 21 anni):
        #    per il 25/26 il valore futuro non esiste ancora, quindi queste righe non sono mai servite per l'addestramento
        inf = df[(df["season_num_t"] == 2025) & (df["cur_value"] > 0)].reset_index(drop=True)
        assert inf[[f"value_t{k}" for k in STEPS]].isna().all().all(), "un giocatore del 25/26 ha gia' un valore futuro?"
        P = previsioni(pkl, inf)
        mot = motivi(pkl, inf)
        for i, r in inf.iterrows():
            pid = int(r["player_id"])
            meta = info.loc[pid] if pid in info.index else None
            p = P.iloc[i]
            g = {"id": pid, "nome": str(r["name"]), "eta": int(r["age_int_t0"]),
                 "ruolo": str(meta["position"]) if meta is not None else ("G" if etichetta_modello == "PORTIERI" else ""),
                 "club": str(meta["team_name"]) if meta is not None else "",
                 "campionato": str(meta["league_name"]) if meta is not None else "",
                 "minuti": int(round(r["minutesPlayed_t0"])) if pd.notna(r["minutesPlayed_t0"]) else 0,
                 "valore": pulisci(r["cur_value"]),
                 "prev": [pulisci(p[f"prev_{k}"]) for k in STEPS], "min": [pulisci(p[f"min_{k}"]) for k in STEPS],
                 "max": [pulisci(p[f"max_{k}"]) for k in STEPS], "cresc": [pulisci(p[f"cresc_{k}"], 3) for k in STEPS]}
            giocatori.append(g)
            scheda = dict(g)
            scheda.update({
                "infortuni": {"giorni_stagione": pulisci(r.get("inj_days_t_t0")), "giorni_carriera": pulisci(r.get("inj_days_cum_t_t0")),
                              "infortuni_carriera": pulisci(r.get("inj_count_cum_t_t0"))},
                "contratto": {"anni_rimasti": pulisci(r.get("contract_years_left_t0"), 1)},
                "storico": storico.get(pid, []), "radar": radar.get(pid, []), "motivi": mot[i]})
            scrivi(os.path.join(OUT, "schede", f"{pid}.json"), scheda)

        # 2) precisione sui giocatori "calib": il modello salvato non li ha mai visti in addestramento
        for k in STEPS:
            cal = df[(df["split"] == "calib") & df[f"value_t{k}"].notna() & (df["cur_value"] > 0)]
            pe = previsioni(pkl, cal)[f"prev_{k}"]
            prec_calib.setdefault(k, []).append((len(cal), M.spearman_pct(cal, pe.values, k, df)))   # percentile vs percentile
            if k == 1:
                verifica["previsioni"] += len(cal)
                verifica["giocatori"] |= set(cal["player_id"])
                verifica["stagioni"] |= set(cal["season_num_t"].astype(int))
                verifica["base"].append((len(cal), M.baseline_pct(cal, 1, df)))   # "fra un anno vale come oggi"

        # 3) backtest: giocatori "calib" a fine 24/25 (<= 23 anni, <= 10 M), previsto contro reale del 25/26
        bt = df[(df["split"] == "calib") & (df["season_num_t"] == 2024) & df["value_t1"].notna()
                & (df["cur_value"] >= VALORE_MINIMO) & (df["cur_value"] <= 10)].copy()
        if len(bt):
            bt["previsto"] = previsioni(pkl, bt)["prev_1"].values
            backtest_righe.append(bt)

    scrivi(os.path.join(OUT, "giocatori.json"), giocatori)

    # precisione: media pesata movimento + portieri
    spearman = [pulisci(sum(n * s for n, s in v) / sum(n for n, _ in v), 3) for k, v in sorted(prec_calib.items())]
    bt = pd.concat(backtest_righe)
    bt["guadagno"] = bt["value_t1"] - bt["cur_value"]
    top = bt.assign(_c=bt["previsto"] / bt["cur_value"]).nlargest(N_BACKTEST, "_c")   # i piu' promettenti per crescita prevista in %
    club24 = base[base["season"] == "24/25"].drop_duplicates("player_id").set_index("player_id")["team_name"].to_dict()
    campionati = pd.Series([g["campionato"] for g in giocatori]).value_counts()
    home = {"giocatori": len(giocatori),                                              # giocatori con una previsione (16-23 anni)
            "giocatori_stagione": int(base.loc[base["season"] == STAGIONE, "player_id"].nunique()),   # tutti i giocatori del 25/26
            "campionati": int((campionati >= 30).sum()),
            "stagioni": int(base["season"].nunique()), "spearman_test": spearman,
            "backtest": {"stagione_dati": "24/25", "stagione_reale": "25/26",
                         "giocatori": [{"nome": str(r.name_), "club": club24.get(int(r.player_id), ""), "eta": int(r.age_int_t0) + 1,
                                        "valore": pulisci(r.cur_value), "previsto": pulisci(r.previsto), "reale": pulisci(r.value_t1)}
                                       for r in top.rename(columns={"name": "name_"}).itertuples()],
                         "guadagno_reale": pulisci(top["guadagno"].sum(), 1),
                         "guadagno_casuale": pulisci(bt["guadagno"].mean() * N_BACKTEST, 1),
                         "cresciuti": int((top["guadagno"] > 0).sum()), "candidati": int(len(bt))},
            # come e' stato calcolato lo Spearman a un anno (giocatori "calib", mai usati per addestrare il modello)
            "verifica": {"previsioni": verifica["previsioni"], "giocatori": len(verifica["giocatori"]),
                         "da": stagione_testo(min(verifica["stagioni"])), "a": stagione_testo(max(verifica["stagioni"])),
                         "spearman_base": pulisci(sum(n * b for n, b in verifica["base"]) / max(1, sum(n for n, _ in verifica["base"])), 3)},
            # "intervallo ampio": rapporto massimo/minimo della banda sopra il quale sta il 25% delle previsioni piu' larghe
            "soglie_banda": [soglia_banda(giocatori, k) for k in STEPS],
            # giostra di previsioni accanto al titolo della home
            "vetrina": vetrina(giocatori)}
    scrivi(os.path.join(OUT, "home.json"), home)

    # controlli
    ids = [g["id"] for g in giocatori]
    assert len(ids) == len(set(ids)), "giocatori doppi"
    assert all(os.path.exists(os.path.join(OUT, "schede", f"{i}.json")) for i in ids), "schede mancanti"
    assert all(g["min"][0] is None or g["min"][0] <= g["prev"][0] <= g["max"][0] for g in giocatori), "banda incoerente"
    print(f"[sito] {len(giocatori)} giocatori (movimento + portieri del 25/26), schede e home.json scritti in {OUT}")
    print(f"[sito] home: {json.dumps({k: v for k, v in home.items() if k != 'backtest'})}")
    b = home["backtest"]
    print(f"[sito] backtest 24/25 -> 25/26: top {N_BACKTEST} guadagno {b['guadagno_reale']} M vs casuale {b['guadagno_casuale']} M, cresciuti {b['cresciuti']}/{N_BACKTEST} su {b['candidati']} candidati")


if __name__ == "__main__":
    main()
