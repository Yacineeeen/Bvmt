import { Component, OnInit, HostListener, ElementRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgApexchartsModule } from 'ng-apexcharts';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PageBreadcrumbComponent } from '../../../shared/components/common/page-breadcrumb/page-breadcrumb.component';
import { DatabaseUpdateWidgetComponent } from '../../../shared/components/database-update-widget/database-update-widget.component';
import { StockService } from '../../../core/services/stock.service';
import {
  ForecastDayMetrics,
  ForecastMetrics,
  ForecastPoint,
  Seance,
  Stock,
} from '../../../core/models/stock.models';

type HistoryPeriod = 'week' | 'month' | '6months' | 'year';

export interface ForecastRowView extends ForecastPoint {
  direction: 'up' | 'down' | 'flat';
  direction_pct: number;
  prev_price: number;
}

@Component({
  selector: 'app-stocks',
  standalone: true,
  imports: [CommonModule, FormsModule, NgApexchartsModule, PageBreadcrumbComponent, DatabaseUpdateWidgetComponent],
  templateUrl: './stocks.component.html',
})
export class StocksComponent implements OnInit {
  private readonly stockService = inject(StockService);
  private readonly elementRef = inject(ElementRef);

  loading = true;
  forecastLoading = false;
  error = '';
  stocks: Stock[] = [];
  filteredStocksList: Stock[] = [];
  modelSlugs = new Set<string>();
  
  selectedStockId = '';
  selectedHorizon = 5;
  historyPeriod: HistoryPeriod = 'month';

  // Custom stock dropdown state
  stockDropdownOpen = false;
  stockSearchQuery = '';

  forecast: ForecastPoint[] = [];
  metrics: ForecastMetrics | null = null;
  seances: Seance[] = [];
  chartConfig: any = null;

  readonly horizonOptions = [
    { value: 5, label: '5 jours' },
    { value: 21, label: '21 jours' },
  ];

  readonly historyPeriods: { value: HistoryPeriod; label: string; limit: number }[] = [
    { value: 'week', label: '1 semaine', limit: 7 },
    { value: 'month', label: '1 mois', limit: 30 },
    { value: '6months', label: '6 mois', limit: 130 },
    { value: 'year', label: '1 an', limit: 252 },
  ];

  ngOnInit(): void {
    this.fetchInitialData();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.elementRef.nativeElement.contains(event.target)) {
      this.stockDropdownOpen = false;
    }
  }

  fetchInitialData(): void {
    this.loading = true;
    this.error = '';

    forkJoin({
      models: this.stockService.getForecastModels().pipe(
        catchError((err) => {
          console.warn('Error fetching models from api/Models:', err);
          return of([] as Stock[]);
        })
      ),
      stocks: this.stockService.getStocks().pipe(
        catchError((err) => {
          console.warn('Error fetching stocks from DB:', err);
          return of([] as Stock[]);
        })
      ),
    }).subscribe({
      next: ({ models, stocks }) => {
        const stocksMap = new Map<string, Stock>();
        for (const s of stocks) {
          stocksMap.set(s.id, s);
          stocksMap.set(s.code.toUpperCase(), s);
        }

        if (models.length > 0) {
          this.stocks = models.map((m) => {
            const dbStock = stocksMap.get(m.code.toUpperCase()) || stocksMap.get(m.id);
            return {
              ...m,
              name: dbStock?.name || m.name,
              id: dbStock?.id || m.id,
              close_price: dbStock?.close_price ?? m.close_price,
              sector_name: dbStock?.sector_name ?? m.sector_name,
            };
          });
        } else if (stocks.length > 0) {
          this.stocks = stocks;
        }

        this.filterStocks();

        if (this.stocks.length > 0) {
          const defaultStock = this.stocks.find((s) => s.code === 'AB') || this.stocks[0];
          this.selectedStockId = defaultStock.id;
          this.loadForecastData();
        } else {
          this.loading = false;
          this.error = 'Aucun modèle de prévision trouvé dans le dossier api/Models.';
        }
      },
      error: (err) => {
        this.error = err?.error?.error || 'Impossible de charger les modèles de prévision.';
        this.loading = false;
      },
    });
  }

  filterStocks(): void {
    const q = this.stockSearchQuery.toLowerCase().trim();
    if (!q) {
      this.filteredStocksList = [...this.stocks];
      return;
    }
    this.filteredStocksList = this.stocks.filter(
      (s) =>
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q)
    );
  }

  toggleStockDropdown(): void {
    this.stockDropdownOpen = !this.stockDropdownOpen;
    if (this.stockDropdownOpen) {
      this.stockSearchQuery = '';
      this.filterStocks();
    }
  }

  selectStock(stock: Stock): void {
    this.selectedStockId = stock.id;
    this.stockDropdownOpen = false;
    this.loadForecastData();
  }

  selectedStock(): Stock | undefined {
    return this.stocks.find((s) => s.id === this.selectedStockId);
  }

  onHorizonChange(horizon: number): void {
    this.selectedHorizon = horizon;
    this.buildChart();
  }

  onHistoryPeriodChange(period: HistoryPeriod): void {
    this.historyPeriod = period;
    this.loadHistory();
  }

  private loadForecastData(): void {
    const stock = this.selectedStock();
    if (!stock) return;

    const slug = stock.model_slug || stock.code || StockService.toModelSlug(stock.name);
    this.forecastLoading = true;
    this.error = '';

    const fetchForecast$ = this.stockService.getForecast(slug).pipe(
      catchError(() => {
        if (stock.code && stock.code !== slug) {
          return this.stockService.getForecast(stock.code);
        }
        return this.stockService.getForecast(stock.id);
      }),
      catchError((err) => {
        console.warn('Forecast fetch failed for:', stock, err);
        return of([] as ForecastPoint[]);
      })
    );

    const fetchMetrics$ = this.stockService.getForecastMetrics(slug).pipe(
      catchError(() => {
        if (stock.code && stock.code !== slug) {
          return this.stockService.getForecastMetrics(stock.code);
        }
        return this.stockService.getForecastMetrics(stock.id);
      }),
      catchError((err) => {
        console.warn('Metrics fetch failed for:', stock, err);
        return of(null);
      })
    );

    forkJoin({
      forecast: fetchForecast$,
      metrics: fetchMetrics$,
    }).subscribe({
      next: ({ forecast, metrics }) => {
        this.forecast = forecast;
        this.metrics = metrics;

        if (!forecast || forecast.length === 0) {
          this.error = `Modèle de prévision en cours de chargement ou fichier manquant pour ${stock.code}.`;
        } else {
          this.error = '';
        }

        this.loadHistory();
      },
      error: (err) => {
        this.error =
          err?.error?.error ||
          `Prévisions indisponibles pour ${stock.code}.`;
        this.forecast = [];
        this.metrics = null;
        this.forecastLoading = false;
        this.loading = false;
        this.loadHistory();
      },
    });
  }

  private loadHistory(): void {
    if (!this.selectedStockId) {
      this.loading = false;
      this.forecastLoading = false;
      return;
    }

    const limit = this.historyPeriods.find((p) => p.value === this.historyPeriod)?.limit ?? 30;
    this.stockService.getSeance(this.selectedStockId, limit).pipe(
      catchError((err) => {
        console.warn('History not available for stock id:', this.selectedStockId, err);
        return of([] as Seance[]);
      })
    ).subscribe({
      next: (seances) => {
        // Reverse to chronological order (oldest -> latest)
        this.seances = [...seances].reverse();
        this.buildChart();
        this.loading = false;
        this.forecastLoading = false;
      },
      error: () => {
        this.seances = [];
        this.buildChart();
        this.loading = false;
        this.forecastLoading = false;
      },
    });
  }

  filteredForecast(): ForecastPoint[] {
    return this.forecast.filter((p) => p.horizon_day <= this.selectedHorizon);
  }

  forecastRows(): ForecastRowView[] {
    const rows = this.filteredForecast();
    const basePrice = this.latestHistoricalClose();

    return rows.map((row, index) => {
      const prev =
        index === 0
          ? basePrice
          : rows[index - 1].predicted_close_median;
      const diff = row.predicted_close_median - prev;
      const direction: 'up' | 'down' | 'flat' =
        diff > 0.001 ? 'up' : diff < -0.001 ? 'down' : 'flat';
      const direction_pct = prev > 0 ? (diff / prev) * 100 : 0;

      return {
        ...row,
        direction,
        direction_pct,
        prev_price: prev,
      };
    });
  }

  metricsRows(): (ForecastDayMetrics & { mape: number })[] {
    if (!this.metrics?.Walk_Forward_LSTM_By_Day) return [];
    const ref = this.latestHistoricalClose() || 1;
    return this.metrics.Walk_Forward_LSTM_By_Day.filter(
      (m) => m.Horizon_Day <= this.selectedHorizon
    ).map((m) => ({
      ...m,
      mape: (m.MAE / ref) * 100,
    }));
  }

  firstPredictedDate(): string {
    const d = this.forecast[0]?.target_date;
    if (!d) return '—';
    return this.formatDate(d);
  }

  horizonPredictedPrice(): number | null {
    const point = this.forecast.find((p) => p.horizon_day === this.selectedHorizon);
    return point?.predicted_close_median ?? null;
  }

  horizonPredictedDiff(): { diff: number; pct: number } | null {
    const price = this.horizonPredictedPrice();
    const ref = this.latestHistoricalClose();
    if (price == null || !ref) return null;
    const diff = price - ref;
    const pct = (diff / ref) * 100;
    return { diff, pct };
  }

  horizonDa(): number | null {
    const key = `J+${this.selectedHorizon}`;
    const directDa = this.metrics?.Horizon_Report?.[key]?.lstm?.da;
    if (directDa != null) return directDa;

    const dayMetric = this.metrics?.Walk_Forward_LSTM_By_Day?.find(
      (m) => m.Horizon_Day === this.selectedHorizon
    );
    return dayMetric?.DA ?? null;
  }

  horizonMape(): number | null {
    const key = `J+${this.selectedHorizon}`;
    const mae = this.metrics?.Horizon_Report?.[key]?.lstm?.mae;
    const ref = this.latestHistoricalClose();
    if (mae != null && ref > 0) {
      return (mae / ref) * 100;
    }

    const dayMetric = this.metrics?.Walk_Forward_LSTM_By_Day?.find(
      (m) => m.Horizon_Day === this.selectedHorizon
    );
    if (dayMetric && ref > 0) {
      return (dayMetric.MAE / ref) * 100;
    }

    return null;
  }

  horizonPriceDirection(): 'up' | 'down' | 'flat' {
    const price = this.horizonPredictedPrice();
    const ref = this.latestHistoricalClose();
    if (price == null || !ref) return 'flat';
    const diff = price - ref;
    if (diff > 0.001) return 'up';
    if (diff < -0.001) return 'down';
    return 'flat';
  }

  latestHistoricalClose(): number {
    if (this.seances.length > 0) {
      const last = this.seances[this.seances.length - 1];
      if (last?.close_price != null) {
        return Number(last.close_price);
      }
    }
    return Number(this.selectedStock()?.close_price ?? 0);
  }

  private buildChart(): void {
    // Ensure historical sessions are strictly ascending by date (oldest -> latest)
    const sortedSeances = [...this.seances].sort(
      (a, b) => new Date(a.session_date).getTime() - new Date(b.session_date).getTime()
    );
    const forecastSlice = this.filteredForecast().sort((a, b) => a.horizon_day - b.horizon_day);

    const histDates = sortedSeances.map((s) => s.session_date);
    const histPrices = sortedSeances.map((s) => Number(s.close_price ?? 0));
    const fcDates = forecastSlice.map((p) => p.target_date);
    const fcMedian = forecastSlice.map((p) => Number(p.predicted_close_median ?? 0));
    const fcP90 = forecastSlice.map((p) => Number(p.p90 ?? 0));
    const fcP10 = forecastSlice.map((p) => Number(p.p10 ?? 0));

    // Full chronological timeline: past history on the left -> future horizon on the right
    const allDates = [...histDates, ...fcDates];

    // Bridge price and date at the last historical date to connect curves seamlessly
    const lastHistPrice = histPrices.length > 0 ? histPrices[histPrices.length - 1] : null;
    const lastHistDate = histDates.length > 0 ? histDates[histDates.length - 1] : null;

    // Series 1: Historique (past prices up to last date, then null)
    const histSeries = [...histPrices, ...fcDates.map(() => null)];

    // Series 2: Prévision Médiane (null in past, starts at last historical price to join, then forecast prices)
    const fcMedianSeries = [
      ...histDates.slice(0, -1).map(() => null),
      ...(lastHistPrice != null ? [lastHistPrice] : (histDates.length > 0 ? [null] : [])),
      ...fcMedian,
    ];

    // Series 3: IC Haut P90
    const fcP90Series = [
      ...histDates.slice(0, -1).map(() => null),
      ...(lastHistPrice != null ? [lastHistPrice] : (histDates.length > 0 ? [null] : [])),
      ...fcP90,
    ];

    // Series 4: IC Bas P10
    const fcP10Series = [
      ...histDates.slice(0, -1).map(() => null),
      ...(lastHistPrice != null ? [lastHistPrice] : (histDates.length > 0 ? [null] : [])),
      ...fcP10,
    ];

    const isTrendUp = this.horizonPriceDirection() === 'up';
    const isTrendDown = this.horizonPriceDirection() === 'down';
    const forecastColor = isTrendUp ? '#10B981' : isTrendDown ? '#EF4444' : '#F59E0B';

    this.chartConfig = {
      series: [
        {
          name: 'Historique',
          type: 'line',
          data: histSeries,
        },
        {
          name: 'Prévision (Médiane)',
          type: 'line',
          data: fcMedianSeries,
        },
        {
          name: 'IC Haut (P90)',
          type: 'line',
          data: fcP90Series,
        },
        {
          name: 'IC Bas (P10)',
          type: 'line',
          data: fcP10Series,
        },
      ],
      chart: {
        type: 'line',
        height: 380,
        toolbar: {
          show: true,
          tools: {
            download: true,
            selection: false,
            zoom: false,
            zoomin: false,
            zoomout: false,
            pan: false,
            reset: false,
          },
        },
        fontFamily: 'Outfit, sans-serif',
        animations: {
          enabled: true,
          easing: 'easeinout',
          speed: 400,
        },
      },
      colors: ['#465FFF', forecastColor, '#34D399', '#F87171'],
      stroke: {
        curve: 'smooth',
        width: [3, 3, 1.5, 1.5],
        dashArray: [0, 0, 4, 4],
      },
      markers: {
        size: [0, 4, 0, 0],
        hover: { size: 6 },
      },
      xaxis: {
        categories: allDates,
        tooltip: {
          enabled: true,
          formatter: (val: string, opts?: any) => {
            const dataPointIndex = opts?.dataPointIndex;
            if (dataPointIndex != null && allDates[dataPointIndex]) {
              return this.formatDate(allDates[dataPointIndex]);
            }
            return this.formatDate(val);
          },
        },
        labels: {
          rotate: -45,
          style: { fontSize: '11px', colors: '#94A3B8' },
          formatter: (val: string) => this.formatShortDate(val),
        },
        axisBorder: { show: false },
        axisTicks: { show: false },
      },
      yaxis: {
        labels: {
          formatter: (v: number) => (v != null ? v.toFixed(2) + ' DT' : ''),
          style: { fontSize: '11px', colors: '#94A3B8' },
        },
        title: {
          text: 'Cours de clôture (TND)',
          style: { fontSize: '12px', fontWeight: 500, color: '#64748B' },
        },
      },
      grid: {
        borderColor: '#E2E8F0',
        strokeDashArray: 3,
        xaxis: { lines: { show: false } },
        yaxis: { lines: { show: true } },
      },
      legend: {
        show: false,
      },
      tooltip: {
        shared: true,
        intersect: false,
        theme: 'dark',
        x: {
          formatter: (val: any, opts?: any) => {
            const dataPointIndex = opts?.dataPointIndex;
            if (dataPointIndex != null && allDates[dataPointIndex]) {
              return this.formatDate(allDates[dataPointIndex]);
            }
            if (typeof val === 'number' && allDates[val]) {
              return this.formatDate(allDates[val]);
            }
            return this.formatDate(val);
          },
        },
        y: {
          formatter: (v: number) => (v != null && !isNaN(v) ? v.toFixed(3) + ' TND' : '—'),
        },
      },
      annotations: lastHistDate
        ? {
            xaxis: [
              {
                x: lastHistDate,
                borderColor: '#94A3B8',
                strokeDashArray: 4,
                label: {
                  text: 'Début prévision',
                  style: {
                    fontSize: '11px',
                    color: '#FFFFFF',
                    background: '#465FFF',
                    padding: { left: 6, right: 6, top: 2, bottom: 2 },
                  },
                },
              },
            ],
          }
        : {},
    };
  }

  formatDate(dateStr: string | null | undefined): string {
    if (!dateStr) return '—';
    try {
      const str = String(dateStr).trim();
      const parts = str.split('-');
      if (parts.length === 3) {
        const year = parts[0].padStart(4, '0');
        const month = parts[1].padStart(2, '0');
        const day = parts[2].padStart(2, '0');
        return `${day}/${month}/${year}`;
      }
      if (str.includes('/')) {
        return str;
      }
      const d = new Date(str);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString('fr-TN', { day: '2-digit', month: '2-digit', year: 'numeric' });
      }
      return str;
    } catch {
      return String(dateStr);
    }
  }

  formatShortDate(dateStr: string): string {
    if (!dateStr) return '';
    try {
      const str = String(dateStr).trim();
      const parts = str.split('-');
      if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}`;
      }
      if (str.includes('/')) {
        const slashParts = str.split('/');
        return slashParts.length >= 2 ? `${slashParts[0]}/${slashParts[1]}` : str;
      }
      return str;
    } catch {
      return String(dateStr);
    }
  }

  formatNumber(value: number | null | undefined, decimals = 3): string {
    if (value == null || isNaN(value)) return '—';
    return new Intl.NumberFormat('fr-TN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  }

  formatPercent(value: number | null | undefined, decimals = 2): string {
    if (value == null || isNaN(value)) return '—';
    return `${value >= 0 ? '+' : ''}${value.toFixed(decimals)} %`;
  }

  directionClass(direction: 'up' | 'down' | 'flat'): string {
    if (direction === 'up') return 'text-emerald-500 dark:text-emerald-400';
    if (direction === 'down') return 'text-rose-500 dark:text-rose-400';
    return 'text-gray-500 dark:text-gray-400';
  }

  directionBadgeClass(direction: 'up' | 'down' | 'flat'): string {
    if (direction === 'up')
      return 'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800';
    if (direction === 'down')
      return 'bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800';
    return 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700';
  }

  directionLabel(direction: 'up' | 'down' | 'flat'): string {
    if (direction === 'up') return '↑ Hausse';
    if (direction === 'down') return '↓ Baisse';
    return '→ Stable';
  }
}

