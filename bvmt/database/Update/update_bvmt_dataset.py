"""
update_bvmt_dataset.py
=======================

Pipeline unique qui remplace les deux notebooks (Dataset_Preparation.ipynb +
Feature_Engineering_bvmt.ipynb).

A chaque exécution, ce script :
  1. Récupère les OST (opérations sur titres) depuis l'API BVMT
  2. Récupère l'historique des cours (depuis 2022) pour chaque ISIN présent
     dans le fichier de référence Excel
  3. Fusionne (référence + historique + OST) -> bvmt.xlsx
  4. Calcule toutes les features (retours, momentum, tendance, volatilité,
     volume, lags, rolling stats, encodage du Ticker) -> nettoie le dataset
  5. Sauvegarde le résultat final -> bvmt_feature_engineered.xlsx / .csv

Usage
-----
    python update_bvmt_dataset.py
    python update_bvmt_dataset.py --data-dir /chemin/vers/Datasets
    python update_bvmt_dataset.py --skip-fetch   # réutilise bvmt.xlsx existant
                                                  # et refait juste le feature engineering

Le fichier de référence "Codes_ISIN_BVMT_Sous_Secteurs.xlsx" (ou
"Codes_ISIN_BVMT_Sous_Secteurs_2.xlsx") doit déjà exister dans --data-dir.
"""

import argparse
import os
import sys
import time
import warnings
from datetime import datetime

import numpy as np
import pandas as pd
import requests

warnings.filterwarnings("ignore")

URL_OST = "http://stbf.gdf.nacloud.tn:8027/gdfApi/ost"
URL_COURS_BASE = "http://stbf.gdf.nacloud.tn:8027/gdfApi/cours-titre/historique/valeur/isin/"
HISTORIQUE_DEPUIS = 2022  # correspond au "/2022" en dur dans le notebook original

COLS_COURS_A_GARDER = [
    "dateSeance", "isin_code", "prixVeilleAjuste", "prixOuvertureAjuste",
    "dernierPrixAjuste", "prixClotureAjuste", "prixPlusHautAjuste", "prixPlusBasAjuste",
    "cmpAjuste", "qteEchangee", "volume", "capitalisation",
    "perfJournaliere", "perfHebdomadaire", "perfMensuelle", "perfAnnuelle",
    "rendementDividende", "per_n", "pbk_n",
]

RENAME_MASTER = {
    "dateSeance": "Date",
    "isin_code": "isin",
    "prixOuvertureAjuste": "PrixOuverture",
    "prixClotureAjuste": "Close",
    "prixPlusHautAjuste": "High",
    "prixPlusBasAjuste": "Low",
    "cmpAjuste": "cmp",
    "qteEchangee": "Quantite",
    "volume": "Volume",
    "Valeur_Entreprise": "Valeur",
}

COLONNES_FINALES = [
    "Date", "isin", "PrixOuverture", "Close", "High", "Low", "cmp",
    "Quantite", "Volume", "capitalisation", "perfJournaliere", "per_n",
    "pbk_n", "Valeur", "Ticker",
]

MIN_SEANCES = 50  # seuil minimum de sessions depuis 2022 pour garder un ticker


def log(msg):
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}")


# ---------------------------------------------------------------------------
# Etape 1 : localiser le fichier de référence ISIN / secteurs
# ---------------------------------------------------------------------------
def find_reference_excel(data_dir):
    candidates = [
        os.path.join(data_dir, "Codes_ISIN_BVMT_Sous_Secteurs.xlsx"),
        os.path.join(data_dir, "Codes_ISIN_BVMT_Sous_Secteurs_2.xlsx"),
        os.path.join(data_dir, "..", "Codes_ISIN_BVMT_Sous_Secteurs.xlsx"),
    ]
    for path in candidates:
        if os.path.exists(path):
            return path

    try:
        import mysql.connector
        conn = mysql.connector.connect(host="localhost", port=3306, user="root", password="", database="bvmt")
        df_db = pd.read_sql("SELECT s.name AS Valeur_Entreprise, s.ticker AS Ticker, s.Isin AS Code_ISIN, sec.name AS Sous_Secteur FROM stock s LEFT JOIN sector sec ON sec.id_sector = s.id_sector", conn)
        conn.close()
        out_excel = os.path.join(data_dir, "Codes_ISIN_BVMT_Sous_Secteurs.xlsx")
        df_db.to_excel(out_excel, index=False)
        log(f"Fichier de référence généré depuis MySQL -> {out_excel} ({len(df_db)} actions)")
        return out_excel
    except Exception as e:
        log(f"Impossible de générer le fichier de référence depuis MySQL: {e}")

    raise FileNotFoundError(
        f"Fichier Excel de référence introuvable dans {data_dir} "
        f"(cherché : {', '.join(os.path.basename(c) for c in candidates)})"
    )


def get_all_isins(excel_path):
    df_excel = pd.read_excel(excel_path)
    all_isins = []
    for col in df_excel.columns:
        isins = df_excel[col].dropna().astype(str).str.strip()
        all_isins.extend(isins[isins.str.startswith("TN")].tolist())
    all_isins = sorted(set(all_isins))
    log(f"{len(all_isins)} codes ISIN uniques détectés.")
    return all_isins


# ---------------------------------------------------------------------------
# Etape 2 : récupération API (OST + historique des cours)
# ---------------------------------------------------------------------------
def fetch_ost(data_dir):
    log("Récupération OST...")
    out_path = os.path.join(data_dir, "dataset_ost.csv")
    try:
        resp = requests.get(URL_OST, timeout=15)
        resp.raise_for_status()
        df_ost = pd.json_normalize(resp.json())
        df_ost.to_csv(out_path, index=False, encoding="utf-8")
        log(f"OST sauvegardé -> {out_path} ({len(df_ost)} lignes)")
    except Exception as e:
        log(f"ERREUR OST : {e}")
        if not os.path.exists(out_path):
            raise
        log("Réutilisation du dataset_ost.csv existant.")
    return out_path


def fetch_historique(all_isins, data_dir):
    log(f"Récupération historique des cours (depuis {HISTORIQUE_DEPUIS})...")
    out_path = os.path.join(data_dir, "dataset_historique_cours_complet.csv")
    historical_data_list = []

    for idx, isin in enumerate(all_isins, 1):
        url_isin = f"{URL_COURS_BASE}{isin}/{HISTORIQUE_DEPUIS}"
        try:
            resp = requests.get(url_isin, timeout=15)
            if resp.status_code == 200:
                data = resp.json()
                if isinstance(data, list) and len(data) > 0:
                    df_temp = pd.json_normalize(data)
                    df_temp["isin_code"] = isin
                    historical_data_list.append(df_temp)
                    log(f"[{idx}/{len(all_isins)}] {isin} OK ({len(df_temp)} lignes)")
                else:
                    log(f"[{idx}/{len(all_isins)}] {isin} vide")
            else:
                log(f"[{idx}/{len(all_isins)}] {isin} erreur HTTP {resp.status_code}")
        except Exception:
            log(f"[{idx}/{len(all_isins)}] {isin} erreur réseau")

        time.sleep(0.2)

    if not historical_data_list:
        if os.path.exists(out_path):
            log("Aucune donnée récupérée, réutilisation du fichier existant.")
            return out_path
        raise RuntimeError("Aucune donnée historique récupérée et aucun fichier existant.")

    df_historical_all = pd.concat(historical_data_list, ignore_index=True)
    df_historical_all.to_csv(out_path, index=False, encoding="utf-8")
    log(f"Historique sauvegardé -> {out_path} ({len(df_historical_all)} lignes)")
    return out_path


# ---------------------------------------------------------------------------
# Etape 3 : construction du dataset maître (bvmt.xlsx)
# ---------------------------------------------------------------------------
def build_master_dataset(data_dir, excel_path):
    log("Construction du dataset maître (bvmt.xlsx)...")

    df_excel_raw = pd.read_excel(excel_path)
    if "Code_ISIN" in df_excel_raw.columns and "Ticker" in df_excel_raw.columns:
        df_ref = df_excel_raw[["Valeur_Entreprise", "Ticker", "Code_ISIN", "Sous_Secteur"]].copy()
    else:
        data_rows = []
        for _, row in df_excel_raw.iterrows():
            isin_val = None
            for item in row:
                s = str(item).strip()
                if s.startswith("TN"):
                    isin_val = s
                    break
            if isin_val:
                data_rows.append({
                    "Valeur_Entreprise": row.iloc[0] if len(row) > 0 else isin_val,
                    "Ticker": row.iloc[1] if len(row) > 1 else isin_val,
                    "Code_ISIN": isin_val,
                    "Sous_Secteur": row.iloc[3] if len(row) > 3 else "Autre",
                })
        df_ref = pd.DataFrame(data_rows)

    df_cours = pd.read_csv(
        os.path.join(data_dir, "dataset_historique_cours_complet.csv"),
        low_memory=False,
    )
    existing_cols_cours = [c for c in COLS_COURS_A_GARDER if c in df_cours.columns]
    df_cours_clean = df_cours[existing_cols_cours].copy()
    df_cours_clean["dateSeance"] = pd.to_datetime(df_cours_clean["dateSeance"])
    df_cours_clean["isin_code"] = df_cours_clean["isin_code"].astype(str).str.strip()

    df_ref["Code_ISIN"] = df_ref["Code_ISIN"].astype(str).str.strip()
    df_cours_clean["isin_code"] = df_cours_clean["isin_code"].astype(str).str.strip()

    df_master = pd.merge(
        df_cours_clean, df_ref, left_on="isin_code", right_on="Code_ISIN", how="left"
    )
    if "Code_ISIN" in df_master.columns:
        df_master.drop(columns=["Code_ISIN"], inplace=True)

    ost_path = os.path.join(data_dir, "dataset_ost.csv")
    if os.path.exists(ost_path):
        try:
            df_ost = pd.read_csv(ost_path)
            ost_cols = [c for c in ["dateEffet", "valeur.codeIsin", "typeOst.libelle", "montant", "coefficientAjustDesc"] if c in df_ost.columns]
            if "valeur.codeIsin" in df_ost.columns and "dateEffet" in df_ost.columns:
                df_ost_clean = df_ost[ost_cols].copy()
                df_ost_clean.rename(columns={
                    "valeur.codeIsin": "isin_code",
                    "dateEffet": "dateSeance",
                    "typeOst.libelle": "type_ost",
                    "montant": "montant_ost",
                    "coefficientAjustDesc": "coef_ajustement_ost",
                }, inplace=True)
                df_ost_clean["dateSeance"] = pd.to_datetime(df_ost_clean["dateSeance"])
                df_ost_clean["isin_code"] = df_ost_clean["isin_code"].astype(str).str.strip()
                df_master = pd.merge(
                    df_master, df_ost_clean, on=["isin_code", "dateSeance"], how="left"
                )
        except Exception as e:
            log(f"Avertissement fusion OST : {e}")

    df_master.rename(columns=RENAME_MASTER, inplace=True)

    colonnes_existantes = [c for c in COLONNES_FINALES if c in df_master.columns]
    df_master = df_master[colonnes_existantes]
    df_master["Date"] = pd.to_datetime(df_master["Date"])
    df_master = df_master.sort_values(by=["isin", "Date"]).reset_index(drop=True)

    master_path = os.path.join(data_dir, "bvmt.xlsx")
    df_master.to_excel(master_path, index=False, engine="openpyxl")

    log(f"Dataset maître créé -> {master_path}")
    log(f"Dimensions : {df_master.shape[0]} lignes, {df_master.shape[1]} colonnes.")
    log(f"Start Date : {df_master['Date'].min().date()} | End Date : {df_master['Date'].max().date()}")
    return master_path


# ---------------------------------------------------------------------------
# Etape 4 : feature engineering
# ---------------------------------------------------------------------------
def compute_rsi(close, period=14):
    delta = close.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1 / period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / period, adjust=False).mean()
    rs = avg_gain / avg_loss
    return 100 - (100 / (1 + rs))


def compute_obv(group):
    price_diff = group["Close"].diff()
    direction = np.where(price_diff > 0, 1, np.where(price_diff < 0, -1, 0))
    volume_signed = direction * group["Volume"]
    return pd.Series(volume_signed, index=group.index).cumsum()


def feature_engineer(master_path):
    log("Feature engineering en cours...")
    df = pd.read_excel(master_path)
    df.columns = df.columns.str.strip()
    df["Date"] = pd.to_datetime(df["Date"])

    # --- Filtrage : dataset depuis 2022, tickers avec >= MIN_SEANCES séances ---
    df_2022 = df[df["Date"] >= "2022-01-01"].copy()
    session_counts = df_2022.groupby("Ticker")["Date"].count()
    valid_tickers = session_counts[session_counts >= MIN_SEANCES].index
    dropped_tickers = session_counts[session_counts < MIN_SEANCES].index
    log(f"Tickers gardés : {len(valid_tickers)} | retirés : {len(dropped_tickers)} {list(dropped_tickers)}")
    df = df_2022[df_2022["Ticker"].isin(valid_tickers)].reset_index(drop=True)

    if "PrixCloture" in df.columns or "dateSeance" in df.columns:
        df = df.rename(columns={"PrixCloture": "Close", "dateSeance": "Date"})

    # --- Return-based features ---
    df["Daily_Return"] = df.groupby("Ticker")["Close"].pct_change()
    df["Log_Return"] = np.log(
        df.groupby("Ticker")["Close"].transform(lambda x: x / x.shift(1))
    )
    df["Cumulative_Return"] = df.groupby("Ticker")["Daily_Return"].transform(
        lambda x: (1 + x).cumprod() - 1
    )

    # --- Momentum : RSI, MACD ---
    df["RSI_14"] = df.groupby("Ticker")["Close"].transform(compute_rsi)
    ema12 = df.groupby("Ticker")["Close"].transform(lambda x: x.ewm(span=12, adjust=False).mean())
    ema26 = df.groupby("Ticker")["Close"].transform(lambda x: x.ewm(span=26, adjust=False).mean())
    df["MACD"] = ema12 - ema26
    df["Signal_Line"] = df.groupby("Ticker")["MACD"].transform(lambda x: x.ewm(span=9, adjust=False).mean())
    df["MACD_Histogram"] = df["MACD"] - df["Signal_Line"]

    # --- Trend : SMA, EMA ---
    for window in [5, 10, 20]:
        df[f"SMA_{window}"] = df.groupby("Ticker")["Close"].transform(lambda x: x.rolling(window).mean())
    for span in [10, 20, 50]:
        df[f"EMA_{span}"] = df.groupby("Ticker")["Close"].transform(lambda x: x.ewm(span=span, adjust=False).mean())

    # --- Volatility : ATR, rolling std/var, Bollinger ---
    df.columns = df.columns.str.strip()
    if "PrixPlusHaut" in df.columns:
        df = df.rename(columns={"PrixPlusHaut": "High", "PrixPlusBas": "Low"})

    previous_close = df.groupby("Ticker")["Close"].shift(1)
    tr1 = df["High"] - df["Low"]
    tr2 = (df["High"] - previous_close).abs()
    tr3 = (df["Low"] - previous_close).abs()
    true_range = pd.concat([tr1, tr2, tr3], axis=1).max(axis=1)
    df["ATR_14"] = true_range.groupby(df["Ticker"]).transform(lambda x: x.rolling(14).mean())

    df["Rolling_STD_20"] = df.groupby("Ticker")["Close"].transform(lambda x: x.rolling(20).std())
    df["Rolling_VAR_20"] = df.groupby("Ticker")["Close"].transform(lambda x: x.rolling(20).var())

    rolling_mean = df.groupby("Ticker")["Close"].transform(lambda x: x.rolling(20).mean())
    rolling_std = df.groupby("Ticker")["Close"].transform(lambda x: x.rolling(20).std())
    df["BB_Middle"] = rolling_mean
    df["BB_Upper"] = rolling_mean + (2 * rolling_std)
    df["BB_Lower"] = rolling_mean - (2 * rolling_std)

    # --- Volume-based ---
    df.columns = df.columns.str.strip()
    if "volume" in df.columns:
        df = df.rename(columns={"volume": "Volume"})
    elif "Quantite" in df.columns and "Volume" not in df.columns:
        df = df.rename(columns={"Quantite": "Volume"})

    df["OBV"] = df.groupby("Ticker", group_keys=False).apply(compute_obv)
    df["Typical_Price"] = (df["High"] + df["Low"] + df["Close"]) / 3
    df["VWAP"] = (
        (df["Typical_Price"] * df["Volume"]).groupby(df["Ticker"]).cumsum()
        / df.groupby("Ticker")["Volume"].cumsum()
    )
    df["Volume_MA_20"] = df.groupby("Ticker")["Volume"].transform(lambda x: x.rolling(20).mean())

    # --- Lag features ---
    for lag in [1, 2, 3]:
        df[f"Close_Lag_{lag}"] = df.groupby("Ticker")["Close"].shift(lag)
    for lag in [1, 2, 3]:
        df[f"Volume_Lag_{lag}"] = df.groupby("Ticker")["Volume"].shift(lag)

    # --- Rolling statistical features ---
    df["Rolling_Mean_20"] = df.groupby("Ticker")["Close"].transform(lambda x: x.rolling(20).mean())
    df["Rolling_Max_20"] = df.groupby("Ticker")["Close"].transform(lambda x: x.rolling(20).max())
    df["Rolling_Min_20"] = df.groupby("Ticker")["Close"].transform(lambda x: x.rolling(20).min())

    # --- Cleaning ---
    if "Typical_Price" in df.columns:
        df.drop(columns=["Typical_Price"], inplace=True)
    shape_before = df.shape
    df = df.dropna().reset_index(drop=True)
    log(f"Nettoyage : {shape_before} -> {df.shape}")

    # --- Ticker encoding ---
    from sklearn.preprocessing import LabelEncoder
    le = LabelEncoder()
    df["Ticker_encoded"] = le.fit_transform(df["Ticker"])

    log(f"Dataset final : {df.shape[0]} lignes, {df.shape[1]} colonnes.")
    return df


# ---------------------------------------------------------------------------
# Etape 5 : sauvegarde
# ---------------------------------------------------------------------------
def save_outputs(df, data_dir):
    excel_path = os.path.join(data_dir, "bvmt_feature_engineered.xlsx")
    csv_path = os.path.join(data_dir, "bvmt_feature_engineered.csv")
    df.to_excel(excel_path, index=False)
    df.to_csv(csv_path, index=False)
    log("=" * 60)
    log("Dataset sauvegardé avec succès")
    log(f"Excel : {excel_path}")
    log(f"CSV   : {csv_path}")
    log("=" * 60)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main():
    parser = argparse.ArgumentParser(description="Met à jour bvmt_feature_engineered.xlsx")
    parser.add_argument(
        "--data-dir",
        default=os.environ.get("BVMT_DATA_DIR", "./Datasets"),
        help="Dossier contenant le fichier de référence et où seront écrits tous les fichiers "
             "(défaut : ./Datasets, ou la variable d'environnement BVMT_DATA_DIR)",
    )
    parser.add_argument(
        "--skip-fetch",
        action="store_true",
        help="Ne pas rappeler l'API BVMT : réutilise bvmt.xlsx déjà présent et "
             "refait uniquement le feature engineering.",
    )
    args = parser.parse_args()

    data_dir = args.data_dir
    os.makedirs(data_dir, exist_ok=True)

    try:
        if args.skip_fetch:
            master_path = os.path.join(data_dir, "bvmt.xlsx")
            if not os.path.exists(master_path):
                raise FileNotFoundError(f"{master_path} introuvable, retirez --skip-fetch.")
        else:
            excel_path = find_reference_excel(data_dir)
            all_isins = get_all_isins(excel_path)
            fetch_ost(data_dir)
            fetch_historique(all_isins, data_dir)
            master_path = build_master_dataset(data_dir, excel_path)

        df_features = feature_engineer(master_path)
        save_outputs(df_features, data_dir)

    except Exception as e:
        log(f"ÉCHEC DU PIPELINE : {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
