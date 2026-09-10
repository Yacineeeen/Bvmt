import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { MarketOverview, Seance, Sector, Stock, ForecastPoint, ForecastMetrics, DatabaseUpdateStatus, DatabaseUpdateResult, SentimentNews, SentimentPrediction } from '../models/stock.models';

@Injectable({ providedIn: 'root' })
export class StockService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  getSectors(): Observable<Sector[]> {
    return this.http.get<Sector[]>(`${this.baseUrl}/sectors`);
  }

  getStocks(sectorId?: number): Observable<Stock[]> {
    let params = new HttpParams();
    if (sectorId) {
      params = params.set('sector_id', sectorId);
    }
    return this.http.get<Stock[]>(`${this.baseUrl}/stocks`, { params });
  }

  getSeance(stockId: string, limit = 90): Observable<Seance[]> {
    const params = new HttpParams()
      .set('stock_id', stockId)
      .set('limit', limit);
    return this.http.get<Seance[]>(`${this.baseUrl}/seance`, { params });
  }

  getMarketOverview(): Observable<MarketOverview> {
    return this.http.get<MarketOverview>(`${this.baseUrl}/market/overview`);
  }

  getSentimentNews(limit = 20, stockId?: string, sentiment?: string): Observable<SentimentNews[]> {
    let params = new HttpParams().set('limit', limit);
    if (stockId) params = params.set('stock_id', stockId);
    if (sentiment) params = params.set('sentiment', sentiment);
    return this.http.get<SentimentNews[]>(`${this.baseUrl}/sentiment/news`, { params });
  }

  predictSentiment(text: string, stockName?: string): Observable<SentimentPrediction> {
    return this.http.post<SentimentPrediction>(`${this.baseUrl}/sentiment/predict`, {
      text,
      stock_name: stockName || '',
    });
  }

  getForecastModels(): Observable<Stock[]> {
    return this.http.get<Stock[]>(`${this.baseUrl}/forecast/models`);
  }

  getForecast(slug: string): Observable<ForecastPoint[]> {
    const params = new HttpParams().set('slug', slug);
    return this.http.get<ForecastPoint[]>(`${this.baseUrl}/forecast`, { params });
  }

  getForecastMetrics(slug: string): Observable<ForecastMetrics> {
    const params = new HttpParams().set('slug', slug);
    return this.http.get<ForecastMetrics>(`${this.baseUrl}/forecast/metrics`, { params });
  }

  getDatabaseUpdateStatus(): Observable<DatabaseUpdateStatus> {
    return this.http.get<DatabaseUpdateStatus>(`${this.baseUrl}/database/update-status`);
  }

  updateDatabase(formData?: FormData, force = false, runFetch = true): Observable<DatabaseUpdateResult> {
    let params = new HttpParams();
    if (force) params = params.set('force', 'true');
    if (runFetch && !formData) params = params.set('fetch', 'true');
    
    return this.http.post<DatabaseUpdateResult>(`${this.baseUrl}/database/update`, formData || {}, { params });
  }

  static toModelSlug(name: string): string {
    return (name || '')
      .toLowerCase()
      .trim()
      .replace(/[\s\-\'\’]+/g, '_')
      .replace(/[^a-z0-9_()]/g, '')
      .replace(/^_+|_+$/g, '');
  }
}
