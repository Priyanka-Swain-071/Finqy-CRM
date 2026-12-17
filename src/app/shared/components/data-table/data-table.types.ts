import { Directive, TemplateRef, inject, input } from '@angular/core';

export interface TableColumn {
  key: string;
  label: string;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  width?: string;
}

export interface TableFilterConfig {
  key: string;
  label: string;
  type?: 'select' | 'date';
  options?: Array<{ label: string; value: string | number }>;
}

export interface TableStateChange {
  search: string;
  filters: Record<string, string>;
  page: number;
  pageSize: number;
  sortKey: string;
  sortDir: 'asc' | 'desc';
}

@Directive({
  selector: '[appTableCell]',
  standalone: true,
})
export class TableCellDirective {
  readonly key = input.required<string>({ alias: 'appTableCell' });
  readonly template = inject(TemplateRef<unknown>);
}

