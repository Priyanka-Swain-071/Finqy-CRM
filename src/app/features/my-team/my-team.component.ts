import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthService } from '../../core/services/auth.service';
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
  ],
  templateUrl: './my-team.component.html',
  styleUrl: './my-team.component.scss',
})
export class MyTeamComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly viewMode = signal<'tree' | 'list'>('tree');
  readonly loading = signal(false);
  readonly teamData = signal<MyTeamResponse | null>(null);
  readonly collapsedIds = signal<Set<number>>(new Set());

  readonly roles = signal<RoleRecord[]>([]);
  readonly cities = signal<CityRecord[]>([]);
  readonly locations = signal<LocationHubRecord[]>([]);
  readonly scopeManagers = signal<TeamMember[]>([]);

  readonly managerFilter = signal('');
  readonly search = signal('');
  readonly roleFilter = signal('');
  readonly cityFilter = signal('');
  readonly locationFilter = signal('');
  readonly statusFilter = signal('');

  readonly selectedMember = signal<{
    user: TeamMember;
    directReports: TeamMember[];
    totalSubordinates: number;
  } | null>(null);
  readonly scopeError = signal<string | null>(null);

  readonly columns: TableColumn[] = [
    { key: 'name', label: 'Name', sortable: true },
    { key: 'roleName', label: 'Role' },
    { key: 'mappedLabel', label: 'Mapped City / Location' },
    { key: 'reportingToName', label: 'Reporting Manager' },
    { key: 'isActive', label: 'Status' },
    { key: 'actions', label: 'Action', align: 'right' },
  ];

  async ngOnInit(): Promise<void> {
    const [rRes, cRes, lRes] = await Promise.all([
      this.api.getRoles(),
      this.api.getCities(),
      this.api.getLocations(),
    ]);
    this.roles.set(rRes.items);
    this.cities.set(cRes.items);
    this.locations.set(lRes.items);

    await this.loadTeam();

    this.route.paramMap.subscribe(async (params) => {
      const idParam = params.get('id');
      if (idParam) {
        await this.fetchMemberDetail(Number(idParam));
      } else {
        this.selectedMember.set(null);
        this.scopeError.set(null);
      }
    });
  }

  async loadTeam(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await this.api.getMyTeam({
        managerId: this.managerFilter(),
        search: this.search(),
        roleId: this.roleFilter(),
        cityId: this.cityFilter(),
        locationId: this.locationFilter(),
        status: this.statusFilter(),
      });
      this.teamData.set(res);
      if (
        this.scopeManagers().length === 0 &&
        !this.managerFilter() &&
        !this.search() &&
        !this.roleFilter() &&
        !this.cityFilter() &&
        !this.locationFilter() &&
        !this.statusFilter()
      ) {
        const mgrIds = new Set(res.flatList.map((u) => u.reportingToId).filter(Boolean));
        this.scopeManagers.set(res.flatList.filter((u) => mgrIds.has(u.id)));
      }
    } finally {
      this.loading.set(false);
    }
  }

  openMember(id: number): void {
    this.router.navigate(['/my-team', id]);
  }

  clearDetailSelection(): void {
    this.selectedMember.set(null);
    this.scopeError.set(null);
    this.router.navigate(['/my-team']);
  }

  private async fetchMemberDetail(id: number): Promise<void> {
    this.scopeError.set(null);
    try {
      const res = await this.api.getTeamUserDetail(id);
      this.selectedMember.set(res);
    } catch (err: unknown) {
      this.selectedMember.set(null);
      const msg =
        (err as { error?: { error?: string } })?.error?.error ||
        'Access denied: User is outside your reporting downline.';
      this.scopeError.set(msg);
      this.toast.error('Out of Downline Scope', msg);
    }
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

