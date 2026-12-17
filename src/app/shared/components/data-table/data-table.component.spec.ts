import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { DataTableComponent } from './data-table.component';
import { TableColumn, TableStateChange } from './data-table.types';

describe('DataTableComponent', () => {
  const columns: TableColumn[] = [
    { key: 'name', label: 'Name', sortable: true },
    { key: 'team', label: 'Team', sortable: true },
  ];

  const sampleRows = [
    { id: 1, name: 'Charlie', team: 'Sales' },
    { id: 2, name: 'Alice', team: 'Operation' },
    { id: 3, name: 'Bob', team: 'Sales' },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DataTableComponent],
    }).compileComponents();
  });

  it('should filter rows on client-side search after debounce', fakeAsync(() => {
    const fixture = TestBed.createComponent(DataTableComponent);
    fixture.componentRef.setInput('columns', columns);
    fixture.componentRef.setInput('rows', sampleRows);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp.displayedRows().length).toBe(3);

    comp.onSearchChange('alice');
    fixture.detectChanges();
    tick(250);

    expect(comp.displayedRows().length).toBe(1);
    expect(comp.displayedRows()[0].name).toBe('Alice');
  }));

  it('should filter rows by filter dropdown and clear all filters', () => {
    const fixture = TestBed.createComponent(DataTableComponent);
    fixture.componentRef.setInput('columns', columns);
    fixture.componentRef.setInput('rows', sampleRows);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.onFilterChange('team', 'Sales');
    expect(comp.clientFilteredRows().length).toBe(2);
    expect(comp.hasActiveFilters()).toBeTrue();

    comp.clearAllFilters();
    expect(comp.clientFilteredRows().length).toBe(3);
    expect(comp.hasActiveFilters()).toBeFalse();
  });

  it('should sort rows ascending and descending on toggleSort', () => {
    const fixture = TestBed.createComponent(DataTableComponent);
    fixture.componentRef.setInput('columns', columns);
    fixture.componentRef.setInput('rows', sampleRows);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.toggleSort('name');
    expect(comp.clientFilteredRows().map((r) => r.name)).toEqual(['Alice', 'Bob', 'Charlie']);

    comp.toggleSort('name');
    expect(comp.clientFilteredRows().map((r) => r.name)).toEqual(['Charlie', 'Bob', 'Alice']);
  });

  it('should paginate rows locally and calculate range start/end', () => {
    const fixture = TestBed.createComponent(DataTableComponent);
    fixture.componentRef.setInput('columns', columns);
    fixture.componentRef.setInput('rows', sampleRows);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.onPageSizeChange(2);
    expect(comp.totalPages()).toBe(2);
    expect(comp.displayedRows().length).toBe(2);
    expect(comp.rangeStart()).toBe(1);
    expect(comp.rangeEnd()).toBe(2);

    comp.goToPage(2);
    expect(comp.displayedRows().length).toBe(1);
    expect(comp.rangeStart()).toBe(3);
    expect(comp.rangeEnd()).toBe(3);
  });

  it('should emit stateChange in serverSide mode on page change and debounced search', fakeAsync(() => {
    const fixture = TestBed.createComponent(DataTableComponent);
    const emitted: TableStateChange[] = [];
    fixture.componentInstance.stateChange.subscribe((e) => emitted.push(e));

    fixture.componentRef.setInput('columns', columns);
    fixture.componentRef.setInput('rows', sampleRows);
    fixture.componentRef.setInput('serverSide', true);
    fixture.componentRef.setInput('totalItems', 30);
    fixture.componentRef.setInput('pageSize', 10);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.goToPage(2);
    expect(emitted.length).toBe(1);
    expect(emitted[0].page).toBe(2);

    comp.onSearchChange('bob');
    fixture.detectChanges();
    tick(300);
    expect(emitted.length).toBe(2);
    expect(emitted[1].search).toBe('bob');
    expect(emitted[1].page).toBe(1);
  }));
});
