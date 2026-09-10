import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { StockService } from '../../../core/services/stock.service';
import { DatabaseUpdateStatus, DatabaseUpdateResult } from '../../../core/models/stock.models';

@Component({
  selector: 'app-database-update-widget',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './database-update-widget.component.html',
})
export class DatabaseUpdateWidgetComponent implements OnInit {
  private readonly stockService = inject(StockService);

  status: DatabaseUpdateStatus | null = null;
  loadingStatus = true;
  modalOpen = false;

  updating = false;
  updateMode: 'auto' | 'file' = 'auto';
  selectedFile: File | null = null;
  forceOverride = false;

  result: DatabaseUpdateResult | null = null;
  error = '';

  ngOnInit(): void {
    this.fetchStatus();
  }

  fetchStatus(): void {
    this.loadingStatus = true;
    this.stockService.getDatabaseUpdateStatus().subscribe({
      next: (res) => {
        this.status = res;
        this.loadingStatus = false;
      },
      error: (err) => {
        console.warn('Unable to load DB update status:', err);
        this.loadingStatus = false;
      },
    });
  }

  openModal(): void {
    this.modalOpen = true;
    this.result = null;
    this.error = '';
    this.selectedFile = null;
    this.fetchStatus();
  }

  closeModal(): void {
    if (this.updating) return;
    this.modalOpen = false;
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.selectedFile = input.files[0];
    }
  }

  runUpdate(): void {
    this.updating = true;
    this.error = '';
    this.result = null;

    let formData: FormData | undefined;
    if (this.updateMode === 'file' && this.selectedFile) {
      formData = new FormData();
      formData.append('file', this.selectedFile);
    }

    const force = this.forceOverride || (this.status?.is_weekend ? false : true);
    const runFetch = this.updateMode === 'auto';

    this.stockService.updateDatabase(formData, force, runFetch).subscribe({
      next: (res) => {
        this.result = res;
        this.updating = false;
        this.fetchStatus();
      },
      error: (err) => {
        this.error =
          err?.error?.error ||
          err?.error?.message ||
          'Une erreur est survenue lors de la mise à jour de la base de données.';
        this.updating = false;
      },
    });
  }

  formatNumber(val: number | null | undefined): string {
    if (val == null) return '—';
    return new Intl.NumberFormat('fr-TN').format(val);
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
