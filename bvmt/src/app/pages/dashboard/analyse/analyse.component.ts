import { Component, OnInit, HostListener, ElementRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgApexchartsModule } from 'ng-apexcharts';
import { PageBreadcrumbComponent } from '../../../shared/components/common/page-breadcrumb/page-breadcrumb.component';
import { StockService } from '../../../core/services/stock.service';
import { Seance, Stock, SentimentNews, SentimentPrediction } from '../../../core/models/stock.models';

export type HistoryPeriod = '1m' | '3m' | '6m' | '1y';
export type ChartTab = 'price' | 'rsi' | 'macd' | 'volume';

@Component({
  selector: 'app-analyse',
  standalone: true,
  imports: [CommonModule, FormsModule, NgApexchartsModule, PageBreadcrumbComponent],
  templateUrl: './analyse.component.html',
})
export class AnalyseComponent implements OnInit {
  private readonly stockService = inject(StockService);
  private readonly elementRef = inject(ElementRef);

  loading = true;
  error = '';
  stocks: Stock[] = [];
  selectedStock: Stock | null = null;
  stockDropdownOpen = false;
  stockSearchQuery = '';

  selectedPeriod: HistoryPeriod = '3m';
  periods: HistoryPeriod[] = ['1m', '3m', '6m', '1y'];
  seances: Seance[] = [];
  selectedSession: Seance | null = null;

  // Active chart tab in the unified dashboard (Prix + Prévision, RSI, MACD, Volume)
  activeChartTab: ChartTab = 'price';

  // Chart options
  priceChartOptions: any = null;
  volumeChartOptions: any = null;
  rsiChartOptions: any = null;
  macdChartOptions: any = null;

  // Stock-specific news
  stockNews: SentimentNews[] = [];
  loadingNews = false;

  // AI Sentiment Predictor section
  newsInputText = '';
  predicting = false;
  predictionResult: SentimentPrediction | null = null;
  predictionError = '';

  ngOnInit(): void {
    this.stockService.getStocks().subscribe({
      next: (stocks) => {
        this.stocks = stocks;
        if (stocks.length) {
          this.selectStock(stocks[0]);
        } else {
          this.loading = false;
        }
      },
      error: (err) => {
        this.error = err?.error?.error || 'Impossible de charger la liste des actions.';
        this.loading = false;
      },
    });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.elementRef.nativeElement.contains(event.target)) {
      this.stockDropdownOpen = false;
    }
  }

  toggleStockDropdown(): void {
    this.stockDropdownOpen = !this.stockDropdownOpen;
    if (this.stockDropdownOpen) {
      this.stockSearchQuery = '';
    }
  }

  filteredStocks(): Stock[] {
    const q = (this.stockSearchQuery || '').toLowerCase().trim();
    if (!q) return this.stocks;
    return this.stocks.filter(
      (s) =>
        s.code?.toLowerCase().includes(q) ||
        s.name?.toLowerCase().includes(q) ||
        (s.isin && s.isin.toLowerCase().includes(q))
    );
  }

  selectStock(stock: Stock): void {
    this.selectedStock = stock;
    this.stockDropdownOpen = false;
    this.predictionResult = null;
    this.predictionError = '';
    this.loadStockData();
  }

  setPeriod(period: HistoryPeriod): void {
    this.selectedPeriod = period;
    this.loadStockData();
  }

  setActiveChartTab(tab: ChartTab): void {
    this.activeChartTab = tab;
  }

  loadStockData(): void {
    if (!this.selectedStock) return;
    this.loading = true;
    this.error = '';

    const limitMap: Record<HistoryPeriod, number> = {
      '1m': 30,
      '3m': 90,
      '6m': 180,
      '1y': 365,
    };

    const limit = limitMap[this.selectedPeriod] || 90;
    const stockId = this.selectedStock.isin || String(this.selectedStock.id || this.selectedStock.code);

    this.stockService.getSeance(stockId, limit).subscribe({
      next: (seances) => {
        this.seances = seances;
        this.selectedSession = seances.length ? seances[seances.length - 1] : null;
        this.buildTechnicalCharts(seances);
        this.loading = false;
      },
      error: (err) => {
        this.error = err?.error?.error || 'Impossible de charger l\'historique des séances.';
        this.loading = false;
      },
    });

    // Load specific news for this stock
    this.loadingNews = true;
    this.stockService.getSentimentNews(8, this.selectedStock.isin || this.selectedStock.code).subscribe({
      next: (news) => {
        this.stockNews = news;
        this.loadingNews = false;
      },
      error: () => {
        this.stockNews = [];
        this.loadingNews = false;
      },
    });
  }

  buildTechnicalCharts(seances: Seance[]): void {
    if (!seances || !seances.length) return;

    const dates = seances.map((s) => s.session_date);
    const closePrices = seances.map((s) => s.close_price ?? 0);
    const openPrices = seances.map((s) => s.open_price ?? 0);
    const volumes = seances.map((s) => s.volume ?? 0);
    const rsiValues = seances.map((s) => s.rsi ?? 50);
    const macdValues = seances.map((s) => s.macd ?? 0);
    const signalValues = seances.map((s) => s.signal_line ?? 0);
    const histValues = seances.map((s) => s.macd_histogram ?? 0);

    // 1. Unified Price & Projection Area Chart
    this.priceChartOptions = {
      series: [
        {
          name: 'Cours de Clôture (TND)',
          type: 'area',
          data: closePrices,
        },
        {
          name: 'Ouverture (TND)',
          type: 'line',
          data: openPrices,
        },
      ],
      chart: {
        type: 'area',
        height: 380,
        fontFamily: 'Outfit, sans-serif',
        toolbar: { show: false },
        zoom: { enabled: false },
      },
      colors: ['#465FFF', '#06B6D4'],
      stroke: { curve: 'smooth', width: [2.5, 1.5], dashArray: [0, 4] },
      fill: {
        type: ['gradient', 'solid'],
        gradient: {
          shadeIntensity: 1,
          opacityFrom: 0.4,
          opacityTo: 0.05,
          stops: [0, 90, 100],
        },
      },
      xaxis: {
        categories: dates,
        labels: {
          show: true,
          rotate: -45,
          style: { fontSize: '11px', colors: '#94A3B8' },
        },
      },
      yaxis: {
        labels: {
          formatter: (v: number) => v.toFixed(3) + ' DT',
          style: { fontSize: '11px', colors: '#94A3B8' },
        },
      },
      grid: { borderColor: '#334155', strokeDashArray: 3, opacity: 0.3 },
      tooltip: {
        y: { formatter: (v: number) => v.toFixed(3) + ' TND' },
      },
    };

    // 2. RSI (14) Chart (matches exactly user screenshot with Suracheté & Survendu lines)
    this.rsiChartOptions = {
      series: [
        {
          name: 'RSI (14)',
          data: rsiValues,
        },
      ],
      chart: {
        type: 'line',
        height: 380,
        fontFamily: 'Outfit, sans-serif',
        toolbar: { show: false },
        zoom: { enabled: false },
      },
      colors: ['#EAB308'], // Warm golden curve like screenshot
      stroke: { curve: 'smooth', width: 2.5 },
      annotations: {
        yaxis: [
          {
            y: 70,
            borderColor: '#EF4444',
            strokeDashArray: 4,
            borderWidth: 1.5,
            label: {
              text: 'Suracheté (70)',
              position: 'center',
              textAnchor: 'middle',
              style: {
                color: '#EF4444',
                background: 'rgba(239, 68, 68, 0.1)',
                fontSize: '11px',
                fontWeight: 600,
              },
            },
          },
          {
            y: 30,
            borderColor: '#10B981',
            strokeDashArray: 4,
            borderWidth: 1.5,
            label: {
              text: 'Survendu (30)',
              position: 'center',
              textAnchor: 'middle',
              style: {
                color: '#10B981',
                background: 'rgba(16, 185, 129, 0.1)',
                fontSize: '11px',
                fontWeight: 600,
              },
            },
          },
        ],
      },
      xaxis: {
        categories: dates,
        labels: {
          show: true,
          rotate: -45,
          style: { fontSize: '11px', colors: '#94A3B8' },
        },
      },
      yaxis: {
        min: 0,
        max: 100,
        tickAmount: 4,
        labels: {
          formatter: (v: number) => Math.round(v).toString(),
          style: { fontSize: '11px', colors: '#94A3B8' },
        },
      },
      grid: { borderColor: '#334155', strokeDashArray: 3, opacity: 0.3 },
      tooltip: {
        y: { formatter: (v: number) => v.toFixed(2) + ' pts' },
      },
    };

    // 3. MACD Chart (MACD, Signal, Histogram)
    this.macdChartOptions = {
      series: [
        { name: 'MACD (12, 26)', type: 'line', data: macdValues },
        { name: 'Signal (9)', type: 'line', data: signalValues },
        { name: 'Histogramme', type: 'bar', data: histValues },
      ],
      chart: {
        height: 380,
        fontFamily: 'Outfit, sans-serif',
        toolbar: { show: false },
        zoom: { enabled: false },
      },
      colors: ['#3B82F6', '#F59E0B', '#10B981'],
      stroke: { width: [2.5, 2, 0], curve: 'smooth' },
      plotOptions: {
        bar: { columnWidth: '55%', borderRadius: 2 },
      },
      xaxis: {
        categories: dates,
        labels: {
          show: true,
          rotate: -45,
          style: { fontSize: '11px', colors: '#94A3B8' },
        },
      },
      yaxis: {
        labels: {
          formatter: (v: number) => v.toFixed(3),
          style: { fontSize: '11px', colors: '#94A3B8' },
        },
      },
      grid: { borderColor: '#334155', strokeDashArray: 3, opacity: 0.3 },
      tooltip: {
        shared: true,
        intersect: false,
      },
    };

    // 4. Volume Bar Chart
    this.volumeChartOptions = {
      series: [
        {
          name: 'Volume Échangé',
          data: volumes,
        },
      ],
      chart: {
        type: 'bar',
        height: 380,
        fontFamily: 'Outfit, sans-serif',
        toolbar: { show: false },
      },
      colors: ['#10B981'],
      plotOptions: {
        bar: { borderRadius: 4, columnWidth: '60%' },
      },
      xaxis: {
        categories: dates,
        labels: {
          show: true,
          rotate: -45,
          style: { fontSize: '11px', colors: '#94A3B8' },
        },
      },
      yaxis: {
        labels: {
          formatter: (v: number) => (v >= 1000 ? (v / 1000).toFixed(0) + 'k DT' : v.toFixed(0) + ' DT'),
          style: { fontSize: '11px', colors: '#94A3B8' },
        },
      },
      grid: { borderColor: '#334155', strokeDashArray: 3, opacity: 0.3 },
      tooltip: {
        y: { formatter: (v: number) => this.formatNumber(v, 2) + ' TND' },
      },
    };
  }

  onAnalyzeText(): void {
    if (!this.newsInputText.trim()) return;

    this.predicting = true;
    this.predictionError = '';
    this.predictionResult = null;

    const stockName = this.selectedStock?.name || this.selectedStock?.code || '';

    this.stockService.predictSentiment(this.newsInputText, stockName).subscribe({
      next: (res) => {
        this.predictionResult = res;
        this.predicting = false;
      },
      error: (err) => {
        this.predictionError =
          err?.error?.error ||
          err?.error?.message ||
          'Erreur lors de l\'analyse du sentiment de l\'actualité.';
        this.predicting = false;
      },
    });
  }

  formatNumber(val: number | null | undefined, decimals = 3): string {
    if (val == null) return '—';
    return new Intl.NumberFormat('fr-TN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(val);
  }

  formatVariation(val: number | null | undefined): string {
    if (val == null) return '—';
    const sign = val > 0 ? '+' : '';
    return `${sign}${val.toFixed(2)}%`;
  }

  variationClass(val: number | null | undefined): string {
    if (val == null) return 'text-gray-500';
    if (val > 0) return 'text-emerald-500 font-semibold';
    if (val < 0) return 'text-rose-500 font-semibold';
    return 'text-gray-500';
  }

  sentimentBadgeClass(label: string): string {
    const l = (label || '').toLowerCase();
    if (l === 'positive') return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300';
    if (l === 'negative') return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300';
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300';
  }

  formatDate(dateStr: string | null | undefined): string {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(d);
    } catch {
      return dateStr;
    }
  }
}
