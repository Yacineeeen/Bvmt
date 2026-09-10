"""
sync_db_from_dataset.py
========================
Synchronisation automatique du dataset feature engineered vers la table MySQL `seance`.

Usage:
    python sync_db_from_dataset.py
    python sync_db_from_dataset.py --file /path/to/bvmt_feature_engineered.xlsx
    python sync_db_from_dataset.py --run-fetch
"""

import argparse
import json
import os
import sys
import warnings
from datetime import datetime
import numpy as np
import pandas as pd
import mysql.connector

warnings.filterwarnings("ignore")

DB_CONFIG = {
    "host": "localhost",
    "port": 3306,
    "user": "root",
    "password": "",
    "database": "bvmt",
}

SEANCE_COLUMNS = [
    "Isin", "Date", "PrixOuverture", "Close", "High", "Low", "cmp",
    "Quantite", "Volume", "capitalisation", "Daily_Return", "Log_Return",
    "Cumulative_Return", "RSI_14", "MACD", "Signal_Line", "MACD_Histogram",
    "SMA_5", "SMA_10", "SMA_20", "EMA_10", "EMA_20", "EMA_50", "ATR_14",
    "Rolling_STD_20", "Rolling_VAR_20", "BB_Middle", "BB_Upper", "BB_Lower",
    "OBV", "VWAP", "Volume_MA_20", "Close_Lag_1", "Close_Lag_2", "Close_Lag_3",
    "Volume_Lag_1", "Volume_Lag_2", "Volume_Lag_3", "Rolling_Mean_20",
    "Rolling_Max_20", "Rolling_Min_20", "Ticker_encoded", "Secteur_encoded",
    "Year", "Month", "Quarter", "Week", "Day", "DayOfWeek", "DayOfYear",
    "IsMonthStart", "IsMonthEnd", "IsQuarterStart", "IsQuarterEnd",
    "Month_sin", "Month_cos", "DayOfWeek_sin", "DayOfWeek_cos",
]


def get_db_connection():
    return mysql.connector.connect(**DB_CONFIG)


def get_db_stocks(conn):
    cursor = conn.cursor(dictionary=True)
    cursor.execute("SELECT Isin, ticker, name, id_sector FROM stock")
    rows = cursor.fetchall()
    cursor.close()
    return {r["Isin"]: r for r in rows}


def get_existing_seance_keys(conn):
    cursor = conn.cursor()
    cursor.execute("SELECT Isin, Date FROM seance")
    existing = set((str(r[0]).strip(), str(r[1]).strip()) for r in cursor.fetchall())
    cursor.close()
    return existing


def enrich_calendar_features(df, stocks_map):
    df["Date"] = pd.to_datetime(df["Date"])
    
    if "Year" not in df.columns:
        df["Year"] = df["Date"].dt.year
    if "Month" not in df.columns:
        df["Month"] = df["Date"].dt.month
    if "Quarter" not in df.columns:
        df["Quarter"] = df["Date"].dt.quarter
    if "Week" not in df.columns:
        df["Week"] = df["Date"].dt.isocalendar().week.astype(int)
    if "Day" not in df.columns:
        df["Day"] = df["Date"].dt.day
    if "DayOfWeek" not in df.columns:
        df["DayOfWeek"] = df["Date"].dt.dayofweek
    if "DayOfYear" not in df.columns:
        df["DayOfYear"] = df["Date"].dt.dayofyear
    if "IsMonthStart" not in df.columns:
        df["IsMonthStart"] = df["Date"].dt.is_month_start.astype(int)
    if "IsMonthEnd" not in df.columns:
        df["IsMonthEnd"] = df["Date"].dt.is_month_end.astype(int)
    if "IsQuarterStart" not in df.columns:
        df["IsQuarterStart"] = df["Date"].dt.is_quarter_start.astype(int)
    if "IsQuarterEnd" not in df.columns:
        df["IsQuarterEnd"] = df["Date"].dt.is_quarter_end.astype(int)

    if "Month_sin" not in df.columns:
        df["Month_sin"] = np.sin(2 * np.pi * df["Month"] / 12)
    if "Month_cos" not in df.columns:
        df["Month_cos"] = np.cos(2 * np.pi * df["Month"] / 12)
    if "DayOfWeek_sin" not in df.columns:
        df["DayOfWeek_sin"] = np.sin(2 * np.pi * df["DayOfWeek"] / 7)
    if "DayOfWeek_cos" not in df.columns:
        df["DayOfWeek_cos"] = np.cos(2 * np.pi * df["DayOfWeek"] / 7)

    if "Secteur_encoded" not in df.columns:
        isin_col = "isin" if "isin" in df.columns else "Isin"
        df["Secteur_encoded"] = df[isin_col].map(
            lambda isin: stocks_map.get(str(isin).strip(), {}).get("id_sector", 0) or 0
        )

    return df


def sync_dataframe_to_db(df):
    conn = get_db_connection()
    try:
        stocks_map = get_db_stocks(conn)
        existing_keys = get_existing_seance_keys(conn)

        # Normalize column names
        isin_col = "isin" if "isin" in df.columns else "Isin" if "Isin" in df.columns else None
        if not isin_col:
            raise ValueError("Colonne ISIN manquante dans le dataset.")

        df["Isin"] = df[isin_col].astype(str).str.strip()
        df = enrich_calendar_features(df, stocks_map)

        # Filter only rows that don't exist yet in the database
        df["Date_str"] = df["Date"].dt.strftime("%Y-%m-%d")
        
        new_rows = []
        for _, row in df.iterrows():
            key = (row["Isin"], row["Date_str"])
            if key not in existing_keys:
                new_rows.append(row)

        if not new_rows:
            cursor = conn.cursor()
            cursor.execute("SELECT MAX(Date), COUNT(*) FROM seance")
            max_d, total_cnt = cursor.fetchone()
            cursor.close()
            return {
                "status": "success",
                "new_rows_count": 0,
                "total_rows_count": total_cnt,
                "latest_date": str(max_d) if max_d else None,
                "message": "Toutes les séances sont déjà à jour dans la base de données.",
            }

        df_new = pd.DataFrame(new_rows)
        
        # Prepare batch insert
        cols_to_insert = [c for c in SEANCE_COLUMNS if c in df_new.columns]
        placeholders = ", ".join(["%s"] * len(cols_to_insert))
        col_names = ", ".join([f"`{c}`" for c in cols_to_insert])
        sql = f"INSERT INTO seance ({col_names}) VALUES ({placeholders})"

        cursor = conn.cursor()
        batch_data = []
        for _, row in df_new.iterrows():
            vals = []
            for col in cols_to_insert:
                v = row[col]
                if pd.isna(v) or v is None:
                    vals.append(None)
                elif isinstance(v, (np.floating, float)):
                    vals.append(float(v) if not np.isnan(v) else None)
                elif isinstance(v, (np.integer, int)):
                    vals.append(int(v))
                elif isinstance(v, (pd.Timestamp, datetime)):
                    vals.append(v.strftime("%Y-%m-%d"))
                else:
                    vals.append(str(v))
            batch_data.append(tuple(vals))

        # Insert in batches of 1000
        batch_size = 1000
        for i in range(0, len(batch_data), batch_size):
            chunk = batch_data[i:i + batch_size]
            cursor.executemany(sql, chunk)

        conn.commit()

        cursor.execute("SELECT MAX(Date), COUNT(*) FROM seance")
        max_d, total_cnt = cursor.fetchone()
        cursor.close()

        return {
            "status": "success",
            "new_rows_count": len(batch_data),
            "total_rows_count": total_cnt,
            "latest_date": str(max_d) if max_d else None,
            "tickers_updated": int(df_new["Isin"].nunique()),
            "message": f"Succès : {len(batch_data)} nouvelles séances insérées pour {df_new['Isin'].nunique()} actions.",
        }
    finally:
        conn.close()


def main():
    parser = argparse.ArgumentParser(description="Synchronise le dataset BVMT vers MySQL")
    parser.add_argument("--file", help="Chemin vers bvmt_feature_engineered.xlsx ou .csv")
    parser.add_argument("--run-fetch", action="store_true", help="Exécute update_bvmt_dataset.py avant l'import")
    args = parser.parse_args()

    script_dir = os.path.dirname(os.path.abspath(__file__))

    try:
        if args.run_fetch:
            import subprocess
            py_script = os.path.join(script_dir, "update_bvmt_dataset.py")
            res = subprocess.run([sys.executable, py_script, "--data-dir", script_dir], capture_output=True, text=True)
            if res.returncode != 0:
                print(json.dumps({"status": "error", "message": f"Erreur pipeline: {res.stderr}"}))
                sys.exit(1)

        file_path = args.file
        if not file_path:
            candidates = [
                os.path.join(script_dir, "bvmt_feature_engineered.xlsx"),
                os.path.join(script_dir, "bvmt_feature_engineered.csv"),
                os.path.join(script_dir, "bvmt.xlsx"),
            ]
            for c in candidates:
                if os.path.exists(c):
                    file_path = c
                    break

        if not file_path or not os.path.exists(file_path):
            import subprocess
            py_script = os.path.join(script_dir, "update_bvmt_dataset.py")
            res = subprocess.run([sys.executable, py_script, "--data-dir", script_dir], capture_output=True, text=True)
            if res.returncode != 0:
                print(json.dumps({"status": "error", "message": f"Erreur pipeline: {res.stderr or res.stdout}"}))
                sys.exit(1)
            file_path = os.path.join(script_dir, "bvmt_feature_engineered.xlsx")

        if not os.path.exists(file_path):
            print(json.dumps({"status": "error", "message": f"Fichier de données introuvable : {file_path}"}))
            sys.exit(1)

        if file_path.endswith(".csv"):
            df = pd.read_csv(file_path, low_memory=False)
        else:
            df = pd.read_excel(file_path)

        result = sync_dataframe_to_db(df)
        print(json.dumps(result))

    except Exception as e:
        print(json.dumps({"status": "error", "message": str(e)}))
        sys.exit(1)


if __name__ == "__main__":
    main()
