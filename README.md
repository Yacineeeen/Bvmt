<div align="center">

# BVMT Analytics — Tunisian Stock Market Forecasting & Financial NLP

AI platform for the Tunis Stock Exchange (BVMT): per-company LSTM price forecasts with uncertainty bands, French financial-news sentiment (CamemBERT + LSTM), and an Angular dashboard on top of a PHP/MySQL API.

<img src="https://img.shields.io/badge/Internship-NaSoft_2026-14B8A6?style=flat-square" alt="Internship · NaSoft 2026"> <img src="https://img.shields.io/badge/Python-0B2233?style=flat-square&logo=python&logoColor=5EEAD4" alt="Python"> <img src="https://img.shields.io/badge/TensorFlow-0B2233?style=flat-square&logo=tensorflow&logoColor=5EEAD4" alt="TensorFlow"> <img src="https://img.shields.io/badge/CamemBERT-0B2233?style=flat-square&logo=huggingface&logoColor=5EEAD4" alt="CamemBERT"> <img src="https://img.shields.io/badge/Angular-0B2233?style=flat-square&logo=angular&logoColor=5EEAD4" alt="Angular"> <img src="https://img.shields.io/badge/PHP-0B2233?style=flat-square&logo=php&logoColor=5EEAD4" alt="PHP"> <img src="https://img.shields.io/badge/MySQL-0B2233?style=flat-square&logo=mysql&logoColor=5EEAD4" alt="MySQL">

[Demo](#-demo) · [What it does](#what-it-does) · [Architecture](#architecture) · [Tech stack](#tech-stack) · [Models and evaluation](#models-and-evaluation) · [API endpoints](#api-endpoints) · [Run it locally](#run-it-locally) · [Repository layout](#repository-layout)

</div>

<p align="center"><img src="https://capsule-render.vercel.app/api?type=rect&color=0:06131F,50:14B8A6,100:34D399&height=3&section=header" width="100%" alt=""></p>

## 🎬 Demo

<img src="docs/screenshots/market-overview.jpg" width="100%" alt="Market overview">

| LSTM forecast with uncertainty bands | Model metrics |
|---|---|
| <img src="docs/screenshots/forecast-lstm.jpg" alt="LSTM forecast with uncertainty bands"> | <img src="docs/screenshots/forecast-metrics.jpg" alt="Model metrics"> |
| **Technical indicators and sentiment** | **News sentiment** |
| <img src="docs/screenshots/technical-sentiment.jpg" alt="Technical indicators and sentiment"> | <img src="docs/screenshots/news-sentiment.jpg" alt="News sentiment"> |

Built during my Data Science internship at **NaSoft** (Jul – Aug 2026).

## What it does

- **Price forecasting** — one LSTM model per listed company (39 companies), forecasting up to 21 trading days ahead. The API serves the median forecast with P10 / P25 / P75 / P90 bands.
- **News sentiment** — French financial news is embedded with **CamemBERT** and scored by an LSTM into negative / neutral / positive, then linked to the stock it mentions.
- **Market dashboard** — sectors, stocks, trading sessions, market overview, forecasts and sentiment in one Angular app, with sign-in.
- **Data refresh** — a Python pipeline pulls BVMT price history and corporate actions, rebuilds the features and syncs the database.

## Architecture

```text
BVMT API ──► update_bvmt_dataset.py ──► features (returns, momentum, volatility, lags…)
                                              │
                                   per-company LSTM (Keras)  ──► forecasts + P10–P90 bands
French news ──► CamemBERT embeddings ──► sentiment LSTM ──► sentiment score
                                              │
                          MySQL ◄── PHP REST API (api/index.php) ──► Angular dashboard
```

## Tech stack

| Layer | Tools |
|---|---|
| Models | TensorFlow / Keras (LSTM), Hugging Face Transformers (CamemBERT), PyTorch, scikit-learn scalers |
| Data | Python, pandas, MySQL |
| API | PHP 8 REST API, Python sentiment server |
| Frontend | Angular 21, Tailwind CSS 4, ApexCharts, amCharts |

## Models and evaluation

Each company model uses a 60-day input window and a two-layer LSTM (64 → 32 units, dropout, L2), trained on about 3,000 daily observations. For every company, `api/Models/<company>_p1_percompany_metrics.json` reports:

- one-step test MAE, RMSE, R² and directional accuracy
- walk-forward results for each horizon from day 1 to day 21
- the same metrics for a **naive baseline** (tomorrow's price = today's), plus an overfitting check (train vs. test R²)

Summary over the 39 companies:

| Horizon | LSTM MAE ÷ naive MAE (median) | Mean directional accuracy | Companies above 50% directional accuracy |
|---|---|---|---|
| 1 day | 1.08 | 48.1% | 15 |
| 5 days | 1.21 | 47.7% | 11 |
| 21 days | 1.71 | 41.1% | 8 |

**What this shows:** R² is high, but prices barely move from one day to the next, so R² alone is misleading. On MAE, the naive baseline is still ahead for almost every company, and its lead grows with the horizon. The forecasts are best read as an uncertainty range, not as a trading signal. The overfitting check passes for 34 of the 39 models.

## API endpoints

| Method | Route | Purpose |
|---|---|---|
| GET | `/sectors`, `/stocks`, `/seance` | Market reference data and trading sessions |
| GET | `/market/overview` | Market summary |
| GET | `/forecast?ticker=…`, `/forecast/metrics`, `/forecast/models` | Forecasts, model metrics, available models |
| GET / POST | `/sentiment/news`, `/sentiment/predict` | Scored news, live sentiment prediction |
| GET / POST | `/database/update-status`, `/database/update` | Data refresh |
| POST / GET / PUT | `/auth/login`, `/auth/register`, `/auth/me`, `/auth/profile` | Accounts |

## Run it locally

```bash
# 1. Database: create a MySQL database named "bvmt" and import bvmt/database/users.sql
#    (set the connection in bvmt/api/config.php)

# 2. API: serve bvmt/api with PHP 8.1+ (for example XAMPP / Apache)

# 3. Sentiment server
cd bvmt/api/Sentiment_Model
pip install tensorflow keras torch transformers numpy
python sentiment_server.py

# 4. Frontend
cd bvmt
npm install
npm start        # http://localhost:4200
```

> **Not in this repository:** the training notebook and the forecast CSV files read by the `/forecast` route.

## Repository layout

```text
bvmt/
├── api/                 PHP REST API, trained models (Models/), sentiment server
├── database/            SQL schema, sentiment import, dataset update pipeline
└── src/                 Angular dashboard
```

The dashboard UI is built on the open-source TailAdmin Angular template.

<p align="center"><img src="https://capsule-render.vercel.app/api?type=rect&color=0:06131F,50:14B8A6,100:34D399&height=3&section=header" width="100%" alt=""></p>

<div align="center">

**Mohamed Yassine Abidi** — Data Science & AI Engineering student at ESPRIT

<a href="https://github.com/Yacineeeen"><img src="https://img.shields.io/badge/More_projects-0B2233?style=for-the-badge&logo=github&logoColor=5EEAD4" alt="More projects"></a>
<a href="https://www.linkedin.com/in/mohamed-yassine-abidi/"><img src="https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"></a>

</div>
