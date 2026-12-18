import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, of } from 'rxjs';
import { catchError, distinctUntilChanged, finalize, map, switchMap } from 'rxjs/operators';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthService } from '../../core/services/auth.service';
import { debouncedSignal } from '../../core/utils/reactive.utils';
import {
  CityRecord,
  LocationHubRecord,
  MyTeamResponse,
  RoleRecord,
  TeamMember,
} from '../../core/models/types';
import { DataTableComponent } from '../../shared/components/data-table/data-table.component';
import { TableCellDirective, TableColumn } from '../../shared/components/data-table/data-table.types';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { IconComponent } from '../../shared/components/icon/icon.component';
import {
  CustomSelectComponent,
  CustomSelectOption,
} from '../../shared/components/custom-select/custom-select.component';

@Component({
  selector: 'app-my-team',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DataTableComponent,
    TableCellDirective,
    StatusBadgeComponent,
    IconComponent,
    CustomSelectComponent,
  ],
  templateUrl: './my-team.component.html',
  styleUrl: './my-team.component.scss',
})
export class MyTeamComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly detailTrigger$ = new Subject<number | null>();

  readonly viewMode = signal<'tree' | 'list'>('tree');
  readonly loading = signal(false);
  readonly teamData = signal<MyTeamResponse | null>(null);
  readonly collapsedIds = signal<Set<number>>(new Set());

  readonly roles = signal<RoleRecord[]>([]);
  readonly cities = signal<CityRecord[]>([]);
  readonly locations = signal<LocationHubRecord[]>([]);
  readonly scopeManagers = signal<TeamMember[]>([]);

  readonly filterableRoles = computed(() => {
    const u = this.auth.currentUser();
    if (!u || u.isAdmin) return this.roles();
    return this.roles().filter((r) => r.level < u.roleLevel);
  });

  readonly managerOptions = computed<CustomSelectOption[]>(() => [
    { label: `All My Scope (${this.auth.currentUser()?.name || ''})`, value: '' },
    ...this.scopeManagers().map((m) => ({
      label: `Manager: ${m.name} (${m.roleName})`,
      value: String(m.id),
    })),
  ]);

  readonly roleOptions = computed<CustomSelectOption[]>(() => [
    { label: 'All Roles', value: '' },
    ...this.filterableRoles().map((r) => ({
      label: `${r.name} (${r.team})`,
      value: String(r.id),
    })),
  ]);

  readonly cityOptions = computed<CustomSelectOption[]>(() => [
    { label: 'All Cities', value: '' },
    ...this.cities().map((c) => ({ label: c.name, value: String(c.id) })),
  ]);

  readonly locationOptions = computed<CustomSelectOption[]>(() => [
    { label: 'All Locations', value: '' },
    ...this.locations().map((l) => ({ label: l.name, value: String(l.id) })),
  ]);

  readonly statusOptions: CustomSelectOption[] = [
    { label: 'All Status', value: '' },
    { label: 'Active', value: 'active' },
    { label: 'Inactive', value: 'inactive' },
  ];

  readonly managerFilter = signal('');
  readonly search = signal('');
  readonly debouncedSearch = debouncedSignal(this.search, 300);
  readonly roleFilter = signal('');
  readonly cityFilter = signal('');
  readonly locationFilter = signal('');
  readonly statusFilter = signal('');

  readonly teamQuery = computed(() => ({
    managerId: this.managerFilter(),
    search: this.debouncedSearch().trim(),
    roleId: this.roleFilter(),
    cityId: this.cityFilter(),
    locationId: this.locationFilter(),
    status: this.statusFilter(),
  }));

  readonly selectedMember = signal<{
    user: TeamMember;
    directReports: TeamMember[];
    totalSubordinates: number;
  } | null>(null);
  readonly detailLoading = signal(false);
  readonly scopeError = signal<string | null>(null);

  readonly columns: TableColumn[] = [
    { key: 'name', label: 'Name', sortable: true },
    { key: 'roleName', label: 'Role' },
    { key: 'mappedLabel', label: 'Mapped City / Location' },
    { key: 'reportingToName', label: 'Reporting Manager' },
    { key: 'isActive', label: 'Status' },
    { key: 'actions', label: 'Action', align: 'right' },
  ];

  constructor() {
    toObservable(this.teamQuery)
      .pipe(
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        switchMap((query) => {
          this.loading.set(true);
          return this.api.getMyTeam$(query).pipe(
            catchError(() => EMPTY),
            finalize(() => this.loading.set(false))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((res) => {
        this.teamData.set(res);
        if (
          this.scopeManagers().length === 0 &&
          !this.managerFilter() &&
          !this.debouncedSearch().trim() &&
          !this.roleFilter() &&
          !this.cityFilter() &&
          !this.locationFilter() &&
          !this.statusFilter()
        ) {
          const mgrIds = new Set(res.flatList.map((u) => u.reportingToId).filter(Boolean));
          this.scopeManagers.set(res.flatList.filter((u) => mgrIds.has(u.id)));
        }
      });

    this.detailTrigger$
      .pipe(
        switchMap((userId) => {
          if (!userId) {
            this.detailLoading.set(false);
            this.selectedMember.set(null);
            this.scopeError.set(null);
            return of(null);
          }
          this.detailLoading.set(true);
          this.scopeError.set(null);
          return this.api.getTeamUserDetail$(userId).pipe(
            catchError((err: unknown) => {
              this.selectedMember.set(null);
              const msg =
                (err as { error?: { error?: string } })?.error?.error ||
                'Access denied: User is outside your reporting downline.';
              this.scopeError.set(msg);
              this.toast.error('Out of Downline Scope', msg);
              return of(null);
            }),
            finalize(() => this.detailLoading.set(false))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((res) => {
        if (res) {
          this.selectedMember.set(res);
          this.scrollToTop();
        }
      });

    this.route.paramMap
      .pipe(
        map((params) => params.get('id')),
        distinctUntilChanged(),
        takeUntilDestroyed()
      )
      .subscribe((idParam) => {
        this.detailTrigger$.next(idParam ? Number(idParam) : null);
      });
  }

  async ngOnInit(): Promise<void> {
    const [rRes, cRes, lRes] = await Promise.all([
      this.api.getRoles(),
      this.api.getCities(),
      this.api.getLocations(),
    ]);
    this.roles.set(rRes.items);
    this.cities.set(cRes.items);
    this.locations.set(lRes.items);
  }

  async refreshTeam(): Promise<void> {
    this.loading.set(true);
    try {
      const [res] = await Promise.all([
        this.api.getMyTeam(this.teamQuery()),
        new Promise((r) => setTimeout(r, 300)),
      ]);
      this.teamData.set(res);
      if (!this.managerFilter()) {
        this.scopeManagers.set(res.flatList.filter((m) => m.roleLevel > 1));
      }
    } catch {
      this.toast.error('Team Load Error', 'Could not refresh team downline.');
    } finally {
      this.loading.set(false);
    }
  }

  private scrollToTop(): void {
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      document.documentElement.scrollTo({ top: 0, behavior: 'smooth' });
      document.body.scrollTo({ top: 0, behavior: 'smooth' });
      document.querySelector('.page-content')?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  openMember(id: number): void {
    this.location.replaceState(`/my-team/${id}`);
    this.detailTrigger$.next(id);
    this.scrollToTop();
  }

  clearDetailSelection(): void {
    this.detailTrigger$.next(null);
    this.location.replaceState('/my-team');
  }

  isExpanded(id: number): boolean {
    return !this.collapsedIds().has(id);
  }

  toggleNode(id: number): void {
    this.collapsedIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  initials(name: string): string {
    return name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join('');
  }
}

