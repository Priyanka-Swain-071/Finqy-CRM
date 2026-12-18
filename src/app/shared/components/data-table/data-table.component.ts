import {
  ChangeDetectionStrategy,
  Component,
  ContentChildren,
  HostListener,
  QueryList,
  TemplateRef,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged, filter, skip } from 'rxjs/operators';
import { debouncedSignal } from '../../../core/utils/reactive.utils';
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
  templateUrl: './data-table.component.html',
  styleUrl: './data-table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
  readonly debouncedSearchQuery = debouncedSignal(this.searchQuery, 220);
  readonly filterValues = signal<Record<string, string>>({});
  readonly localPage = signal<number>(1);
  readonly localPageSize = signal<number>(10);
  readonly sortKey = signal<string>('');
  readonly sortDir = signal<'asc' | 'desc'>('asc');
  readonly openDropdown = signal<string | null>(null);

  @HostListener('document:click')
  closeDropdowns(): void {
    if (this.openDropdown() !== null) {
      this.openDropdown.set(null);
    }
  }

  toggleDropdown(id: string, event: Event): void {
    event.stopPropagation();
    this.openDropdown.update((cur) => (cur === id ? null : id));
  }

  selectedFilterLabel(f: TableFilterConfig): string {
    const val = this.filterValues()[f.key] || '';
    if (!val) return `All ${f.label}`;
    const match = (f.options || []).find((o) => String(o.value) === String(val));
    return match ? match.label : `All ${f.label}`;
  }

  isFilterSelected(key: string, value: string | number): boolean {
    return String(this.filterValues()[key] || '') === String(value);
  }

  pickFilter(key: string, value: string | number): void {
    this.onFilterChange(key, String(value));
    this.openDropdown.set(null);
  }

  pickPageSize(size: number): void {
    this.onPageSizeChange(size);
    this.openDropdown.set(null);
  }

  constructor() {
    toObservable(this.searchQuery)
      .pipe(
        skip(1),
        debounceTime(280),
        distinctUntilChanged(),
        filter(() => this.serverSide()),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.emitState(1);
      });
  }

  readonly currentPage = computed(() => (this.serverSide() ? this.page() : this.localPage()));
  readonly currentPageSize = computed(() =>
    this.serverSide() ? this.pageSize() : this.localPageSize()
  );

  readonly clientFilteredRows = computed(() => {
    const raw = this.rows() || [];
    if (this.serverSide()) return raw;

    const q = this.debouncedSearchQuery().trim().toLowerCase();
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
    }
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

