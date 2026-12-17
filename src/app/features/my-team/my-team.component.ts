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
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">
          <app-icon name="network" [size]="24" />
          My Team &amp; Downline Visibility
        </h1>
        <p class="page-subtitle">
          @if (auth.isAdmin()) {
            Admin Scope: Viewing all teams and reporting hierarchies.
          } @else {
            Manager Scope: Viewing yourself and everyone below you in the reporting chain (server-enforced).
          }
        </p>
      </div>

      <div class="tabs-bar">
        <button
          type="button"
          class="tab-btn"
          [class.active]="viewMode() === 'tree'"
          (click)="viewMode.set('tree')"
        >
          Expandable Tree
        </button>
        <button
          type="button"
          class="tab-btn"
          [class.active]="viewMode() === 'list'"
          (click)="viewMode.set('list')"
        >
          Flat List
        </button>
      </div>
    </div>

    <!-- Server-Enforced URL Scope Error Alert -->
    @if (scopeError()) {
      <div class="scope-error-card animate-in">
        <div class="err-icon"><app-icon name="lock" [size]="22" /></div>
        <div class="err-copy">
          <h3>Server Access Denied (HTTP 403)</h3>
          <p>{{ scopeError() }}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" (click)="clearDetailSelection()">
          Back to My Team
        </button>
      </div>
    }

    <!-- Selected Downline Member Detail Drawer/Card -->
    @if (selectedMember(); as detail) {
      <div class="card detail-card animate-in">
        <div class="card-header">
          <div>
            <h3>{{ detail.user.name }}</h3>
            <p class="sub-text">
              {{ detail.user.roleName }} · {{ detail.user.team }} · {{ detail.user.mappedLabel }}
            </p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" (click)="clearDetailSelection()">
            Close Detail
          </button>
        </div>
        <div class="card-body detail-grid">
          <div class="d-box"><label>Email</label><span>{{ detail.user.email }}</span></div>
          <div class="d-box"><label>Phone</label><span>{{ detail.user.phone }}</span></div>
          <div class="d-box"><label>Reporting Manager</label><span>{{ detail.user.reportingToName || 'Top Level' }}</span></div>
          <div class="d-box"><label>Downline Size</label><span>{{ detail.totalSubordinates }} subordinate(s)</span></div>
        </div>
      </div>
    }

    <!-- Headcount & Active/Inactive Summary -->
    @if (teamData(); as data) {
      <div class="summary-strip">
        <div class="sum-card total">
          <span class="s-label">Total in Scope</span>
          <strong class="s-val">{{ data.counts.total }}</strong>
          <small>{{ data.counts.active }} active · {{ data.counts.inactive }} inactive</small>
        </div>

        @for (rc of data.counts.byRole; track rc.roleId) {
          <div class="sum-card">
            <span class="s-label">{{ rc.roleName }} ({{ rc.team }})</span>
            <strong class="s-val">{{ rc.total }}</strong>
            <small class="s-split">
              <span class="ok">{{ rc.active }} active</span> ·
              <span class="off">{{ rc.inactive }} inactive</span>
            </small>
          </div>
        }
      </div>

      <!-- Filter Bar for Tree + List -->
      <div class="card filter-bar">
        <input
          type="text"
          class="f-input"
          placeholder="Search name, email or phone..."
          [ngModel]="search()"
          (ngModelChange)="search.set($event); loadTeam()"
        />

        <select class="f-select" [ngModel]="roleFilter()" (ngModelChange)="roleFilter.set($event); loadTeam()">
          <option value="">All Roles</option>
          @for (r of roles(); track r.id) {
            <option [value]="r.id">{{ r.name }} ({{ r.team }})</option>
          }
        </select>

        <select class="f-select" [ngModel]="cityFilter()" (ngModelChange)="cityFilter.set($event); loadTeam()">
          <option value="">All Cities</option>
          @for (c of cities(); track c.id) {
            <option [value]="c.id">{{ c.name }}</option>
          }
        </select>

        <select class="f-select" [ngModel]="locationFilter()" (ngModelChange)="locationFilter.set($event); loadTeam()">
          <option value="">All Locations</option>
          @for (l of locations(); track l.id) {
            <option [value]="l.id">{{ l.name }}</option>
          }
        </select>

        <select class="f-select" [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event); loadTeam()">
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      @if (viewMode() === 'tree') {
        <div class="card">
          <div class="card-header">
            <h3>Reporting Downline Tree</h3>
            <span class="sub-text">Click any user to inspect their profile via /my-team/:id</span>
          </div>
          <div class="card-body tree-container">
            @for (node of data.tree; track node.id) {
              <ng-container *ngTemplateOutlet="teamNodeTpl; context: { $implicit: node, depth: 0 }" />
            } @empty {
              <div class="empty-msg">No team members found in your scope.</div>
            }
          </div>
        </div>

        <ng-template #teamNodeTpl let-node let-depth="depth">
          <div class="t-branch">
            <div class="t-card" [class.dimmed]="node.matchesFilter === false">
              <div class="t-left">
                @if (node.children && node.children.length > 0) {
                  <button
                    type="button"
                    class="expand-btn"
                    (click)="toggleNode(node.id)"
                    [attr.aria-label]="isExpanded(node.id) ? 'Collapse' : 'Expand'"
                  >
                    <app-icon
                      [name]="isExpanded(node.id) ? 'chevron-down' : 'chevron-right'"
                      [size]="16"
                    />
                  </button>
                } @else {
                  <span class="leaf-spacer"></span>
                }

                <div class="t-avatar">{{ initials(node.name) }}</div>
                <div>
                  <div class="t-name-row">
                    <strong>{{ node.name }}</strong>
                    <app-status-badge [label]="node.roleName" tone="primary" [dot]="false" />
                    <app-status-badge
                      [label]="node.isActive ? 'Active' : 'Inactive'"
                      [tone]="node.isActive ? 'success' : 'danger'"
                    />
                  </div>
                  <div class="t-sub">
                    {{ node.mappedLabel }} · Reports to: {{ node.reportingToName || 'Top Level' }}
                  </div>
                </div>
              </div>

              <button type="button" class="btn btn-secondary btn-xs" (click)="openMember(node.id)">
                <app-icon name="eye" [size]="13" />
                Open
              </button>
            </div>

            @if (node.children && node.children.length > 0 && isExpanded(node.id)) {
              <div class="t-children">
                @for (child of node.children; track child.id) {
                  <ng-container
                    *ngTemplateOutlet="teamNodeTpl; context: { $implicit: child, depth: depth + 1 }"
                  />
                }
              </div>
            }
          </div>
        </ng-template>
      } @else {
        <app-data-table
          [columns]="columns"
          [rows]="data.flatList"
          [loading]="loading()"
          [showToolbar]="false"
          [rowClickable]="true"
          (rowClicked)="openMember($event.id)"
        >
          <ng-template appTableCell="name" let-row="row">
            <div>
              <strong>{{ row.name }}</strong>
              <div class="t-sub">{{ row.email }}</div>
            </div>
          </ng-template>
          <ng-template appTableCell="roleName" let-row="row">
            <app-status-badge [label]="row.roleName + ' (' + row.team + ')'" tone="primary" [dot]="false" />
          </ng-template>
          <ng-template appTableCell="reportingToName" let-row="row">
            <span>{{ row.reportingToName || 'Top Level' }}</span>
          </ng-template>
          <ng-template appTableCell="isActive" let-row="row">
            <app-status-badge
              [label]="row.isActive ? 'Active' : 'Inactive'"
              [tone]="row.isActive ? 'success' : 'danger'"
            />
          </ng-template>
          <ng-template appTableCell="actions" let-row="row">
            <button
              type="button"
              class="btn btn-secondary btn-xs"
              (click)="$event.stopPropagation(); openMember(row.id)"
            >
              Open
            </button>
          </ng-template>
        </app-data-table>
      }
    }
  `,
  styles: `
    .scope-error-card {
      margin-bottom: 20px;
      padding: 16px 20px;
      border-radius: var(--radius-md);
      background: var(--danger-soft);
      border: 1px solid var(--danger-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .err-icon {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      background: #fee2e2;
      color: var(--danger);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .err-copy {
      flex: 1;
      h3 { font-size: 0.95rem; color: #991b1b; }
      p { margin: 3px 0 0; font-size: 0.85rem; color: #b91c1c; }
    }

    .detail-card {
      margin-bottom: 20px;
      border-color: #c7d2fe;
    }
    .detail-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }
    @media (max-width: 800px) {
      .detail-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    .d-box {
      padding: 10px 12px;
      background: var(--bg-subtle);
      border-radius: 10px;
      border: 1px solid var(--border);
      label {
        display: block;
        font-size: 0.7rem;
        font-weight: 700;
        text-transform: uppercase;
        color: var(--text-muted);
      }
      span {
        font-size: 0.86rem;
        font-weight: 600;
      }
    }

    .summary-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 18px;
    }
    .sum-card {
      flex: 1 1 160px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      box-shadow: var(--shadow-xs);

      &.total {
        background: linear-gradient(135deg, #eef2ff 0%, #ffffff 100%);
        border-color: #c7d2fe;
      }
    }
    .s-label { font-size: 0.75rem; font-weight: 600; color: var(--text-muted); }
    .s-val { font-family: var(--font-display); font-size: 1.35rem; font-weight: 800; }
    .s-split { font-size: 0.75rem; color: var(--text-secondary); }
    .ok { color: var(--success); font-weight: 600; }
    .off { color: var(--danger); font-weight: 600; }

    .filter-bar {
      padding: 14px 16px;
      margin-bottom: 18px;
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .f-input, .f-select {
      padding: 8px 12px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-surface);
      font-size: 0.84rem;
    }
    .f-input { flex: 1 1 220px; }

    .tree-container {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .t-branch {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .t-children {
      margin-left: 20px;
      padding-left: 16px;
      border-left: 2px dashed #cbd5e1;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .t-card {
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;

      &.dimmed { opacity: 0.45; }
    }
    .t-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .expand-btn {
      width: 26px;
      height: 26px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--bg-surface);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--text-secondary);
    }
    .leaf-spacer { width: 26px; }
    .t-avatar {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: linear-gradient(135deg, #4f46e5, #0ea5e9);
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 0.76rem;
      flex-shrink: 0;
    }
    .t-name-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .t-sub { font-size: 0.77rem; color: var(--text-muted); margin-top: 2px; }
    .sub-text { margin: 2px 0 0; font-size: 0.8rem; color: var(--text-muted); }
    .empty-msg { text-align: center; padding: 32px; color: var(--text-muted); }
  `,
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
        search: this.search(),
        roleId: this.roleFilter(),
        cityId: this.cityFilter(),
        locationId: this.locationFilter(),
        status: this.statusFilter(),
      });
      this.teamData.set(res);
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

