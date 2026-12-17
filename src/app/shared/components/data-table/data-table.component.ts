import {
  Component,
  ContentChildren,
  QueryList,
  TemplateRef,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  TableCellDirective,
  TableColumn,
  TableFilterConfig,
  TableStateChange,
} from './data-table.types';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-data-table',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent],
  template: `
    <div class="table-shell card">
      @if (showToolbar()) {
        <div class="table-toolbar">
          <div class="toolbar-left">
            @if (searchable()) {
              <div class="search-box">
                <app-icon name="search" [size]="16" />
                <input
                  type="text"
                  [placeholder]="searchPlaceholder()"
                  [ngModel]="searchQuery()"
                  (ngModelChange)="onSearchChange($event)"
                />
                @if (searchQuery()) {
                  <button type="button" class="clear-search" (click)="onSearchChange('')">
                    <app-icon name="x" [size]="14" />
                  </button>
                }
              </div>
            }

            @for (f of filters(); track f.key) {
              @if (f.type === 'date') {
                <div class="filter-item">
                  <label class="filter-label">{{ f.label }}</label>
                  <input
                    type="date"
                    class="filter-select"
                    [ngModel]="filterValues()[f.key] || ''"
                    (ngModelChange)="onFilterChange(f.key, $event)"
                  />
                </div>
              } @else {
                <select
                  class="filter-select"
                  [ngModel]="filterValues()[f.key] || ''"
                  (ngModelChange)="onFilterChange(f.key, $event)"
                  [attr.aria-label]="f.label"
                >
                  <option value="">All {{ f.label }}</option>
                  @for (opt of f.options || []; track opt.value) {
                    <option [value]="opt.value">{{ opt.label }}</option>
                  }
                </select>
              }
            }

            @if (hasActiveFilters()) {
              <button type="button" class="btn btn-ghost btn-sm" (click)="clearAllFilters()">
                Reset
              </button>
            }
          </div>

          <div class="toolbar-right">
            <ng-content select="[table-actions]" />
          </div>
        </div>
      }

      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              @for (col of columns(); track col.key) {
                <th
                  [style.width]="col.width || null"
                  [class.text-right]="col.align === 'right'"
                  [class.text-center]="col.align === 'center'"
                  [class.sortable]="col.sortable"
                  (click)="col.sortable && toggleSort(col.key)"
                >
                  <span class="th-inner">
                    {{ col.label }}
                    @if (col.sortable && sortKey() === col.key) {
                      <span class="sort-indicator">{{ sortDir() === 'asc' ? '↑' : '↓' }}</span>
                    }
                  </span>
                </th>
              }
            </tr>
          </thead>

          <tbody>
            @if (loading()) {
              @for (sk of [1, 2, 3, 4, 5]; track sk) {
                <tr class="skeleton-row">
                  @for (col of columns(); track col.key) {
                    <td><div class="skeleton-bar"></div></td>
                  }
                </tr>
              }
            } @else if (displayedRows().length === 0) {
              <tr>
                <td [attr.colspan]="columns().length" class="empty-cell">
                  <div class="empty-state">
                    <div class="empty-icon">
                      <app-icon name="search" [size]="24" />
                    </div>
                    <div class="empty-title">{{ emptyTitle() }}</div>
                    <div class="empty-desc">{{ emptyMessage() }}</div>
                  </div>
                </td>
              </tr>
            } @else {
              @for (row of displayedRows(); track trackRow($index, row)) {
                <tr
                  [class.clickable]="rowClickable()"
                  (click)="rowClickable() && rowClicked.emit(row)"
                >
                  @for (col of columns(); track col.key) {
                    <td
                      [class.text-right]="col.align === 'right'"
                      [class.text-center]="col.align === 'center'"
                    >
                      @if (getTemplate(col.key); as tpl) {
                        <ng-container
                          *ngTemplateOutlet="tpl; context: { $implicit: row, row: row, value: row[col.key] }"
                        />
                      } @else {
                        {{ row[col.key] ?? '—' }}
                      }
                    </td>
                  }
                </tr>
              }
            }
          </tbody>
        </table>
      </div>

      @if (paginated() && effectiveTotal() > 0) {
        <div class="table-pagination">
          <div class="pagination-info">
            Showing <strong>{{ rangeStart() }}–{{ rangeEnd() }}</strong> of
            <strong>{{ effectiveTotal() }}</strong> records
          </div>

          <div class="pagination-controls">
            <select
              class="page-size-select"
              [ngModel]="currentPageSize()"
              (ngModelChange)="onPageSizeChange($event)"
              aria-label="Rows per page"
            >
              @for (size of [5, 10, 20, 50]; track size) {
                <option [ngValue]="size">{{ size }} / page</option>
              }
            </select>

            <div class="page-buttons">
              <button
                type="button"
                class="page-btn"
                [disabled]="currentPage() <= 1"
                (click)="goToPage(currentPage() - 1)"
              >
                <app-icon name="chevron-left" [size]="15" />
              </button>

              @for (p of visiblePages(); track p) {
                <button
                  type="button"
                  class="page-btn"
                  [class.active]="p === currentPage()"
                  (click)="goToPage(p)"
                >
                  {{ p }}
                </button>
              }

              <button
                type="button"
                class="page-btn"
                [disabled]="currentPage() >= totalPages()"
                (click)="goToPage(currentPage() + 1)"
              >
                <app-icon name="chevron-right" [size]="15" />
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .table-shell {
      overflow: hidden;
    }

    .table-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 20px;
      border-bottom: 1px solid var(--border);
      background: var(--bg-subtle);
    }

    .toolbar-left {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      flex: 1;
    }

    .toolbar-right {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .search-box {
      position: relative;
      display: flex;
      align-items: center;
      gap: 8px;
      background: var(--bg-surface);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      padding: 0 12px;
      min-width: 240px;
      max-width: 320px;
      flex: 1;
      color: var(--text-muted);

      &:focus-within {
        border-color: var(--primary);
        box-shadow: 0 0 0 3px var(--primary-ring);
      }

      input {
        border: none;
        outline: none;
        background: transparent;
        padding: 9px 0;
        font-family: var(--font-sans);
        font-size: 0.85rem;
        color: var(--text-main);
        width: 100%;
      }
    }

    .clear-search {
      background: transparent;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      padding: 2px;
      display: flex;
      &:hover { color: var(--text-main); }
    }

    .filter-item {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .filter-label {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--text-muted);
    }

    .filter-select {
      padding: 8px 11px;
      font-family: var(--font-sans);
      font-size: 0.83rem;
      color: var(--text-main);
      background: var(--bg-surface);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      outline: none;
      cursor: pointer;

      &:focus {
        border-color: var(--primary);
      }
    }

    .table-scroll {
      overflow-x: auto;
    }

    .data-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;

      th {
        padding: 12px 18px;
        font-size: 0.75rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--text-muted);
        background: #f8fafc;
        border-bottom: 1px solid var(--border);
        white-space: nowrap;
        user-select: none;

        &.sortable {
          cursor: pointer;
          &:hover { color: var(--text-main); }
        }
      }

      td {
        padding: 14px 18px;
        border-bottom: 1px solid var(--border);
        font-size: 0.875rem;
        color: var(--text-main);
        vertical-align: middle;
      }

      tbody tr:last-child td {
        border-bottom: none;
      }

      tbody tr:hover:not(.skeleton-row) {
        background: #f8fafc;
      }

      tbody tr.clickable {
        cursor: pointer;
      }
    }

    .th-inner {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .sort-indicator {
      color: var(--primary);
      font-weight: 800;
    }

    .text-right { text-align: right !important; }
    .text-center { text-align: center !important; }

    .skeleton-bar {
      height: 16px;
      border-radius: 6px;
      background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
      background-size: 200% 100%;
      animation: shimmer 1.2s infinite;
    }

    @keyframes shimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }

    .empty-cell {
      padding: 48px 20px !important;
    }

    .empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
    }

    .empty-icon {
      width: 48px;
      height: 48px;
      border-radius: 14px;
      background: var(--primary-soft);
      color: var(--primary);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .empty-title {
      font-weight: 700;
      font-size: 0.95rem;
      color: var(--text-main);
    }

    .empty-desc {
      font-size: 0.84rem;
      color: var(--text-muted);
      max-width: 380px;
    }

    .table-pagination {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 20px;
      border-top: 1px solid var(--border);
      background: var(--bg-subtle);
    }

    .pagination-info {
      font-size: 0.82rem;
      color: var(--text-secondary);
    }

    .pagination-controls {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .page-size-select {
      padding: 6px 10px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-surface);
      font-size: 0.8rem;
      color: var(--text-main);
    }

    .page-buttons {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .page-btn {
      min-width: 32px;
      height: 32px;
      padding: 0 8px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg-surface);
      color: var(--text-secondary);
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: all 0.14s ease;

      &:hover:not(:disabled):not(.active) {
        background: var(--bg-hover);
        color: var(--text-main);
      }

      &.active {
        background: var(--primary);
        border-color: var(--primary);
        color: #ffffff;
      }

      &:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
    }
  `,
})
export class DataTableComponent {
  readonly columns = input.required<TableColumn[]>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly rows = input.required<any[]>();
  readonly loading = input<boolean>(false);
  readonly searchable = input<boolean>(true);
  readonly searchPlaceholder = input<string>('Search...');
  readonly filters = input<TableFilterConfig[]>([]);
  readonly showToolbar = input<boolean>(true);
  readonly paginated = input<boolean>(true);
  readonly serverSide = input<boolean>(false);
  readonly totalItems = input<number>(0);
  readonly page = input<number>(1);
  readonly pageSize = input<number>(10);
  readonly rowClickable = input<boolean>(false);
  readonly emptyTitle = input<string>('No records found');
  readonly emptyMessage = input<string>('Try adjusting your search or filter criteria.');

  readonly stateChange = output<TableStateChange>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly rowClicked = output<any>();

  @ContentChildren(TableCellDirective) cellDirectives!: QueryList<TableCellDirective>;

  readonly searchQuery = signal<string>('');
  readonly filterValues = signal<Record<string, string>>({});
  readonly localPage = signal<number>(1);
  readonly localPageSize = signal<number>(10);
  readonly sortKey = signal<string>('');
  readonly sortDir = signal<'asc' | 'desc'>('asc');

  private searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  readonly currentPage = computed(() => (this.serverSide() ? this.page() : this.localPage()));
  readonly currentPageSize = computed(() =>
    this.serverSide() ? this.pageSize() : this.localPageSize()
  );

  readonly clientFilteredRows = computed(() => {
    const raw = this.rows() || [];
    if (this.serverSide()) return raw;

    const q = this.searchQuery().trim().toLowerCase();
    const fVals = this.filterValues();

    let result = raw.filter((row) => {
      if (q) {
        const matchesSearch = Object.values(row).some(
          (val) => val !== null && val !== undefined && String(val).toLowerCase().includes(q)
        );
        if (!matchesSearch) return false;
      }

      for (const [k, v] of Object.entries(fVals)) {
        if (!v) continue;
        const cellVal = row[k];
        if (String(cellVal) !== String(v)) return false;
      }
      return true;
    });

    const sk = this.sortKey();
    if (sk) {
      const dir = this.sortDir() === 'asc' ? 1 : -1;
      result = [...result].sort((a, b) => {
        const va = a[sk] ?? '';
        const vb = b[sk] ?? '';
        return String(va).localeCompare(String(vb), undefined, { numeric: true }) * dir;
      });
    }

    return result;
  });

  readonly effectiveTotal = computed(() =>
    this.serverSide() ? this.totalItems() : this.clientFilteredRows().length
  );

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.effectiveTotal() / this.currentPageSize()))
  );

  readonly displayedRows = computed(() => {
    if (this.serverSide() || !this.paginated()) {
      return this.clientFilteredRows();
    }
    const start = (this.localPage() - 1) * this.localPageSize();
    return this.clientFilteredRows().slice(start, start + this.localPageSize());
  });

  readonly rangeStart = computed(() => {
    if (this.effectiveTotal() === 0) return 0;
    return (this.currentPage() - 1) * this.currentPageSize() + 1;
  });

  readonly rangeEnd = computed(() =>
    Math.min(this.effectiveTotal(), this.currentPage() * this.currentPageSize())
  );

  readonly visiblePages = computed(() => {
    const total = this.totalPages();
    const cur = this.currentPage();
    const pages: number[] = [];
    const start = Math.max(1, cur - 2);
    const end = Math.min(total, cur + 2);
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  });

  readonly hasActiveFilters = computed(() => {
    if (this.searchQuery().trim()) return true;
    return Object.values(this.filterValues()).some((v) => Boolean(v));
  });

  getTemplate(key: string): TemplateRef<unknown> | null {
    if (!this.cellDirectives) return null;
    const found = this.cellDirectives.find((d) => d.key() === key);
    return found ? found.template : null;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  trackRow(index: number, row: any): unknown {
    return row?.id ?? index;
  }

  onSearchChange(val: string): void {
    this.searchQuery.set(val);
    if (!this.serverSide()) {
      this.localPage.set(1);
      return;
    }
    if (this.searchDebounceTimer) clearTimeout(this.searchDebounceTimer);
    this.searchDebounceTimer = setTimeout(() => {
      this.emitState(1);
    }, 260);
  }

  onFilterChange(key: string, val: string): void {
    this.filterValues.update((prev) => ({ ...prev, [key]: val }));
    if (!this.serverSide()) {
      this.localPage.set(1);
    }
    this.emitState(1);
  }

  clearAllFilters(): void {
    this.searchQuery.set('');
    this.filterValues.set({});
    if (!this.serverSide()) {
      this.localPage.set(1);
    }
    this.emitState(1);
  }

  toggleSort(key: string): void {
    if (this.sortKey() === key) {
      this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortKey.set(key);
      this.sortDir.set('asc');
    }
    if (this.serverSide()) {
      this.emitState(this.currentPage());
    }
  }

  goToPage(p: number): void {
    if (p < 1 || p > this.totalPages()) return;
    if (!this.serverSide()) {
      this.localPage.set(p);
      return;
    }
    this.emitState(p);
  }

  onPageSizeChange(size: number): void {
    const num = Number(size) || 10;
    if (!this.serverSide()) {
      this.localPageSize.set(num);
      this.localPage.set(1);
      return;
    }
    this.stateChange.emit({
      search: this.searchQuery(),
      filters: this.filterValues(),
      page: 1,
      pageSize: num,
      sortKey: this.sortKey(),
      sortDir: this.sortDir(),
    });
  }

  private emitState(pageNum: number): void {
    this.stateChange.emit({
      search: this.searchQuery(),
      filters: this.filterValues(),
      page: pageNum,
      pageSize: this.currentPageSize(),
      sortKey: this.sortKey(),
      sortDir: this.sortDir(),
    });
  }
}

