import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageBreadcrumbComponent } from '../../../shared/components/common/page-breadcrumb/page-breadcrumb.component';
import { DatabaseUpdateWidgetComponent } from '../../../shared/components/database-update-widget/database-update-widget.component';
import { StockService } from '../../../core/services/stock.service';
import { MarketOverview, Stock, SentimentNews } from '../../../core/models/stock.models';

@Component({
  selector: 'app-market',
  standalone: true,
  imports: [CommonModule, FormsModule, PageBreadcrumbComponent, DatabaseUpdateWidgetComponent],
  templateUrl: './market.component.html',
})
export class MarketComponent implements OnInit {
  private readonly stockService = inject(StockService);

  loading = true;
  error = '';
  overview: MarketOverview | null = null;
  newsList: SentimentNews[] = [];
  selectedSentimentFilter: string = 'all';
  expandedNewsId: number | null = null;

  ngOnInit(): void {
    this.loadMarketData();
  }

  loadMarketData(): void {
    this.loading = true;
    this.stockService.getMarketOverview().subscribe({
      next: (data) => {
        this.overview = data;
        this.newsList = data.latest_news || [];
        this.loading = false;
      },
      error: (err) => {
        this.error = err?.error?.error || 'Impossible de charger les données de marché.';
        this.loading = false;
      },
    });
  }

  filteredNews(): SentimentNews[] {
    if (this.selectedSentimentFilter === 'all') {
      return this.newsList;
    }
    return this.newsList.filter(
      (n) => n.sentiment_label?.toLowerCase() === this.selectedSentimentFilter.toLowerCase()
    );
  }

  toggleExpandNews(id: number): void {
    this.expandedNewsId = this.expandedNewsId === id ? null : id;
  }

  formatNumber(value: number | null | undefined): string {
    if (value == null) return '—';
    return new Intl.NumberFormat('fr-TN').format(value);
  }

  formatVariation(value: number | null | undefined): string {
    if (value == null) return '—';
    const sign = value > 0 ? '+' : '';
    return `${sign}${value.toFixed(2)}%`;
  }

  variationClass(value: number | null | undefined): string {
    if (value == null) return 'text-gray-500';
    if (value > 0) return 'text-emerald-500 font-semibold';
    if (value < 0) return 'text-rose-500 font-semibold';
    return 'text-gray-500';
  }

  sentimentBadgeClass(label: string): string {
    const l = (label || '').toLowerCase();
    if (l === 'positive') return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60';
    if (l === 'negative') return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60';
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60';
  }

  formatDate(dateStr: string | null | undefined): string {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    } catch {
      return dateStr;
    }
  }
}
