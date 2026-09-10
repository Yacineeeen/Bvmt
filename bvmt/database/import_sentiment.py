import pandas as pd
import mysql.connector
import json
import os
import re

DB_CONFIG = {
    "host": "localhost",
    "port": 3306,
    "user": "root",
    "password": "",
    "database": "bvmt",
}

def import_sentiment():
    excel_path = r"c:\Users\yassi\OneDrive - ESPRIT\Attachments\Desktop\BvmtWebsite\bvmt\database\sentiment.xlsx"
    df = pd.read_excel(excel_path)
    print(f"Loaded {len(df)} rows from {excel_path}")

    conn = mysql.connector.connect(**DB_CONFIG)
    cursor = conn.cursor()

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS `sentiment` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `isin` VARCHAR(20) DEFAULT NULL,
        `ticker` VARCHAR(20) DEFAULT NULL,
        `valeur` VARCHAR(255) DEFAULT NULL,
        `contenu` TEXT DEFAULT NULL,
        `date_publication` VARCHAR(100) DEFAULT NULL,
        `text_clean` TEXT DEFAULT NULL,
        `lang` VARCHAR(10) DEFAULT 'fr',
        `date` DATETIME DEFAULT NULL,
        `trading_date` DATE DEFAULT NULL,
        `sentiment_score` FLOAT DEFAULT 0,
        `sentiment_label` VARCHAR(20) DEFAULT 'neutral',
        `confidence` FLOAT DEFAULT 0,
        `key_points` TEXT DEFAULT NULL,
        KEY `idx_isin` (`isin`),
        KEY `idx_ticker` (`ticker`),
        KEY `idx_date` (`date`),
        KEY `idx_sentiment_label` (`sentiment_label`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    """)

    cursor.execute("TRUNCATE TABLE `sentiment`")

    sql = """
    INSERT INTO `sentiment` (
        `isin`, `ticker`, `valeur`, `contenu`, `date_publication`,
        `text_clean`, `lang`, `date`, `trading_date`, `sentiment_score`,
        `sentiment_label`, `confidence`, `key_points`
    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
    """

    rows_to_insert = []
    for _, r in df.iterrows():
        dt_val = None
        if pd.notna(r.get("date")):
            try:
                dt_val = pd.to_datetime(r["date"]).strftime("%Y-%m-%d %H:%M:%S")
            except Exception:
                dt_val = None

        td_val = None
        if pd.notna(r.get("trading_date")):
            try:
                td_val = pd.to_datetime(r["trading_date"]).strftime("%Y-%m-%d")
            except Exception:
                td_val = None

        kp = r.get("key_points")
        if pd.isna(kp):
            kp = None
        elif isinstance(kp, list):
            kp = json.dumps(kp, ensure_ascii=False)
        else:
            kp = str(kp)

        rows_to_insert.append((
            str(r.get("ISIN", "")).strip() if pd.notna(r.get("ISIN")) else None,
            str(r.get("Ticker", "")).strip() if pd.notna(r.get("Ticker")) else None,
            str(r.get("Valeur", "")).strip() if pd.notna(r.get("Valeur")) else None,
            str(r.get("Contenu", "")).strip() if pd.notna(r.get("Contenu")) else None,
            str(r.get("Date de publication", "")).strip() if pd.notna(r.get("Date de publication")) else None,
            str(r.get("text_clean", "")).strip() if pd.notna(r.get("text_clean")) else None,
            str(r.get("lang", "fr")).strip() if pd.notna(r.get("lang")) else "fr",
            dt_val,
            td_val,
            float(r.get("sentiment_score", 0)) if pd.notna(r.get("sentiment_score")) else 0.0,
            str(r.get("sentiment_label", "neutral")).strip().lower() if pd.notna(r.get("sentiment_label")) else "neutral",
            float(r.get("confidence", 0.8)) if pd.notna(r.get("confidence")) else 0.8,
            kp
        ))

    cursor.executemany(sql, rows_to_insert)
    conn.commit()

    cursor.execute("SELECT COUNT(*) FROM `sentiment`")
    cnt = cursor.fetchone()[0]
    print(f"Successfully inserted {cnt} rows into `sentiment` table.")

    conn.close()

if __name__ == "__main__":
    import_sentiment()
