export interface Sector {
  id: number;
  name: string;
}

export interface Stock {
  id: string;
  code: string;
  name: string;
  isin?: string;
  model_slug?: string;
  has_model?: boolean;
  model_file?: string | null;
  scaler_file?: string | null;
  forecast_file?: string | null;
  metrics_file?: string | null;
  sector_id?: number;
  sector_name?: string;
  close_price?: number | null;
  open_price?: number | null;
  high_price?: number | null;
  low_price?: number | null;
  volume?: number | null;
  variation?: number | null;
  session_date?: string | null;
  rsi?: number | null;
}

export interface ForecastPoint {
  target_date: string;
  horizon_day: number;
  predicted_close_median: number;
  p10: number;
  p25: number;
  p75: number;
  p90: number;
}

export interface ForecastHorizonMetrics {
  mae: number;
  rmse: number;
  r2: number;
  da: number;
}

export interface ForecastDayMetrics {
  Horizon_Day: number;
  MAE: number;
  RMSE: number;
  R2: number;
  DA: number;
}

export interface ForecastMetrics {
  Company: string;
  Tag: string;
  Horizon_Report: Record<string, { lstm: ForecastHorizonMetrics; naive: ForecastHorizonMetrics }>;
  Walk_Forward_LSTM_By_Day: ForecastDayMetrics[];
  One_Step_Test_LSTM?: ForecastHorizonMetrics;
}

export interface Seance {
  session_date: string;
  close_price?: number | null;
  open_price?: number | null;
  high_price?: number | null;
  low_price?: number | null;
  volume?: number | null;
  variation?: number | null;
  rsi?: number | null;
  macd?: number | null;
  signal_line?: number | null;
  macd_histogram?: number | null;
  cmp?: number | null;
  quantite?: number | null;
  capitalisation?: number | null;
}

export interface SentimentNews {
  id: number;
  isin: string;
  ticker: string;
  valeur: string;
  contenu: string;
  date: string;
  sentiment_score: number;
  sentiment_label: 'positive' | 'neutral' | 'negative';
  confidence: number;
  impact?: string;
  key_points?: string[];
}

export interface SentimentPrediction {
  status: 'success' | 'error';
  sentiment_label: 'positive' | 'neutral' | 'negative';
  sentiment_score: number;
  confidence: number;
  stock?: string;
  impact?: string;
  action?: string;
  recommendation?: string;
  key_drivers?: string[];
  message?: string;
}

export interface MarketOverview {
  total_stocks: number;
  total_sectors: number;
  total_volume: number;
  average_variation: number;
  top_gainers: Stock[];
  top_losers: Stock[];
  sector_breakdown?: { name: string; stock_count: number }[];
  latest_news?: SentimentNews[];
}

export interface User {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string | null;
}

export interface AuthResponse {
  user: User;
  token: string;
}

export interface DatabaseUpdateStatus {
  is_weekend: boolean;
  current_day: string;
  current_day_fr: string;
  current_datetime: string;
  latest_seance_date: string | null;
  total_seances_count: number;
  stocks_count: number;
  last_file_update: string | null;
  eligible_for_update: boolean;
}

export interface DatabaseUpdateResult {
  status: 'success' | 'error' | 'info';
  new_rows_count?: number;
  total_rows_count?: number;
  latest_date?: string | null;
  tickers_updated?: number;
  message?: string;
  error?: string;
  raw_output?: string;
}
