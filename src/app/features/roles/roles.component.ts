import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import {
  PermissionCatalogItem,
  RolePermissions,
  RoleRecord,
  RoleTreeNode,
} from '../../core/models/types';
import { DataTableComponent } from '../../shared/components/data-table/data-table.component';
import { TableCellDirective, TableColumn } from '../../shared/components/data-table/data-table.types';
import { GlobalFormComponent } from '../../shared/components/global-form/global-form.component';
import { GlobalFormField } from '../../shared/components/global-form/global-form.types';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { IconComponent } from '../../shared/components/icon/icon.component';

interface ReassignConflict {
  error: string;
  affectedUsers: Array<{
    id: number;
    name: string;
    email: string;
    reporting_to_name?: string;
  }>;
  candidateManagers: Array<{
    id: number;
    name: string;
    email: string;
    role_name: string;
  }>;
  pendingPayload: Record<string, unknown>;
  editingRoleId: number | null;
}

@Component({
  selector: 'app-roles',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DataTableComponent,
    TableCellDirective,
    GlobalFormComponent,
    ModalComponent,
    StatusBadgeComponent,
    IconComponent,
  ],
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">
          <app-icon name="git-branch" [size]="24" />
          Role Master &amp; Hierarchy
        </h1>
        <p class="page-subtitle">
          Roles are pure data. Insert roles anywhere in the chain and hierarchy levels recalculate automatically.
        </p>
      </div>
      <button type="button" class="btn btn-primary" (click)="openCreate()">
        <app-icon name="plus" [size]="16" />
        Create Role
      </button>
    </div>

    <!-- Visual Reporting Hierarchy Tree -->
    <div class="card tree-card">
      <div class="card-header">
        <div>
          <h3>Live Reporting Hierarchy Tree</h3>
          <p class="sub-text">
            Levels are computed bottom-up (Leaf = L1, Parent = 1 + max child level). Click any node to edit.
          </p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" (click)="loadRoles()">
          <app-icon name="refresh" [size]="14" />
          Refresh
        </button>
      </div>
      <div class="card-body tree-canvas">
        @for (root of treeRoots(); track root.id) {
          <ng-container *ngTemplateOutlet="roleNodeTpl; context: { $implicit: root, depth: 0 }" />
        }
      </div>
    </div>

    <ng-template #roleNodeTpl let-node let-depth="depth">
      <div class="tree-branch" [style.margin-left.px]="depth > 0 ? 28 : 0">
        <button type="button" class="role-node" (click)="openEdit(node)">
          <div class="node-left">
            <span class="level-pill">L{{ node.level }}</span>
            <div>
              <div class="node-title">
                <strong>{{ node.name }}</strong>
                <app-status-badge
                  [label]="node.team"
                  [tone]="node.team === 'Sales' ? 'primary' : node.team === 'Operation' ? 'info' : 'neutral'"
                  [dot]="false"
                />
                @if (node.isAdmin) {
                  <app-status-badge label="Admin" tone="warning" [dot]="false" />
                }
                @if (node.isHr) {
                  <app-status-badge label="HR" tone="success" [dot]="false" />
                }
              </div>
              <div class="node-meta">
                Reports to: {{ node.reportsToRoleName || 'None (Top)' }} · {{ node.userCount }} user(s) · {{ permissionSummaryCount(node.permissions) }} permission(s)
              </div>
            </div>
          </div>
          <span class="edit-hint">Edit</span>
        </button>

        @if (node.children && node.children.length > 0) {
          <div class="node-children">
            @for (child of node.children; track child.id) {
              <ng-container
                *ngTemplateOutlet="roleNodeTpl; context: { $implicit: child, depth: depth + 1 }"
              />
            }
          </div>
        }
      </div>
    </ng-template>

    <!-- Flat Roles Table -->
    <div class="table-section">
      <app-data-table
        [columns]="columns"
        [rows]="roles()"
        [loading]="loading()"
        searchPlaceholder="Search role or team..."
      >
        <ng-template appTableCell="name" let-row="row">
          <div class="name-col">
            <strong>{{ row.name }}</strong>
            @if (row.isAdmin) {
              <app-status-badge label="Admin Panel" tone="warning" [dot]="false" />
            }
            @if (row.isHr) {
              <app-status-badge label="HR Verify" tone="success" [dot]="false" />
            }
          </div>
        </ng-template>

        <ng-template appTableCell="team" let-row="row">
          <app-status-badge
            [label]="row.team"
            [tone]="row.team === 'Sales' ? 'primary' : row.team === 'Operation' ? 'info' : 'neutral'"
            [dot]="false"
          />
        </ng-template>

        <ng-template appTableCell="level" let-row="row">
          <span class="level-pill">Level {{ row.level }}</span>
        </ng-template>

        <ng-template appTableCell="reportsToRoleName" let-row="row">
          <span>{{ row.reportsToRoleName || 'None (Top)' }}</span>
        </ng-template>

        <ng-template appTableCell="permissions" let-row="row">
          <div class="perm-pills">
            @for (entry of permissionEntries(row.permissions); track entry.module) {
              <span class="perm-pill">
                <strong>{{ entry.module }}:</strong> {{ entry.shortActions }}
              </span>
            } @empty {
              <span class="muted-perm">None</span>
            }
          </div>
        </ng-template>

        <ng-template appTableCell="isActive" let-row="row">
          <app-status-badge
            [label]="row.isActive ? 'Active' : 'Inactive'"
            [tone]="row.isActive ? 'success' : 'danger'"
          />
        </ng-template>

        <ng-template appTableCell="actions" let-row="row">
          <div class="actions-cell">
            <button type="button" class="btn btn-secondary btn-xs" (click)="openPermissions(row)">
              <app-icon name="shield-check" [size]="13" /> Permissions
            </button>
            <button type="button" class="btn btn-secondary btn-xs" (click)="openEdit(row)">
              <app-icon name="edit" [size]="13" /> Edit
            </button>
            <button
              type="button"
              class="btn btn-xs"
              [class.btn-danger-soft]="row.isActive"
              [class.btn-secondary]="!row.isActive"
              (click)="toggleStatus(row)"
            >
              {{ row.isActive ? 'Deactivate' : 'Activate' }}
            </button>
          </div>
        </ng-template>
      </app-data-table>
    </div>

    <!-- Create / Edit Role Modal -->
    <app-modal
      [open]="formOpen()"
      [title]="editingRole() ? 'Edit Role: ' + editingRole()!.name : 'Create / Insert Role'"
      subtitle="To insert a role between two existing roles (e.g. RTO Zonal Head between RTO and PDD), pick the upper role in Reports To and check the lower role(s) to move under it."
      size="lg"
      (closed)="formOpen.set(false)"
    >
      <app-global-form
        [fields]="formFields()"
        [initialValue]="formInitial()"
        [submitting]="saving()"
        [submitLabel]="editingRole() ? 'Update Role' : 'Create Role'"
        (submitted)="saveRole($event)"
        (cancelled)="formOpen.set(false)"
      />
    </app-modal>

    <!-- Assign Role Permissions Modal -->
    <app-modal
      [open]="!!permModalRole()"
      [title]="'Assign Permissions: ' + (permModalRole()?.name || '')"
      subtitle="Stored as JSON with module as key and actions (Create, View, Update, Delete) as value."
      size="lg"
      (closed)="permModalRole.set(null)"
    >
      @if (permModalRole(); as pRole) {
        <app-global-form
          [fields]="permOnlyFields()"
          [initialValue]="{ permissions: pRole.permissions || {} }"
          [submitting]="saving()"
          submitLabel="Save Permissions"
          (submitted)="saveRolePermissions($event)"
          (cancelled)="permModalRole.set(null)"
        />
      }
    </app-modal>

    <!-- Reporting Manager Reassignment Modal -->
    <app-modal
      [open]="!!reassignConflict()"
      title="Reassign Reporting Managers Required"
      subtitle="Changing this role's parent affects existing users. Assign each user a manager holding the new parent role so no reporting lines break."
      size="md"
      (closed)="reassignConflict.set(null)"
    >
      @if (reassignConflict(); as conflict) {
        <div class="reassign-alert">{{ conflict.error }}</div>

        <div class="reassign-list">
          @for (u of conflict.affectedUsers; track u.id) {
            <div class="reassign-row">
              <div>
                <strong>{{ u.name }}</strong>
                <div class="u-sub">
                  {{ u.email }} · Current: {{ u.reporting_to_name || 'None' }}
                </div>
              </div>
              <select
                class="reassign-select"
                [ngModel]="reassignMap()[u.id] || ''"
                (ngModelChange)="setReassignment(u.id, $event)"
              >
                <option value="">Select New Manager</option>
                @for (mgr of conflict.candidateManagers; track mgr.id) {
                  <option [value]="mgr.id">{{ mgr.name }} ({{ mgr.role_name }})</option>
                }
              </select>
            </div>
          }
        </div>

        <div class="reassign-footer">
          <button type="button" class="btn btn-secondary" (click)="reassignConflict.set(null)">
            Cancel
          </button>
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="saving()"
            (click)="confirmReassignments()"
          >
            Apply Reassignments &amp; Save Role
          </button>
        </div>
      }
    </app-modal>
  `,
  styles: `
    .tree-card {
      margin-bottom: 24px;
    }
    .sub-text {
      margin: 2px 0 0;
      font-size: 0.82rem;
      color: var(--text-muted);
    }
    .tree-canvas {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .tree-branch {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .node-children {
      position: relative;
      padding-left: 16px;
      border-left: 2px dashed #cbd5e1;
      margin-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .role-node {
      width: 100%;
      text-align: left;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 11px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      cursor: pointer;
      transition: all 0.14s ease;

      &:hover {
        background: var(--primary-soft);
        border-color: #c7d2fe;
        .edit-hint { opacity: 1; }
      }
    }
    .node-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .level-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 4px 10px;
      border-radius: 8px;
      background: #0f172a;
      color: #ffffff;
      font-family: var(--font-mono);
      font-size: 0.74rem;
      font-weight: 700;
      flex-shrink: 0;
    }
    .node-title {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      strong { font-size: 0.92rem; color: var(--text-main); }
    }
    .node-meta {
      margin-top: 3px;
      font-size: 0.78rem;
      color: var(--text-muted);
    }
    .edit-hint {
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--primary);
      opacity: 0.55;
    }

    .name-col {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .actions-cell {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }

    .perm-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .perm-pill {
      font-size: 0.72rem;
      padding: 2px 7px;
      border-radius: 6px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      color: var(--text-secondary);
      white-space: nowrap;
      strong { color: var(--primary); }
    }
    .muted-perm {
      font-size: 0.76rem;
      color: var(--text-muted);
    }

    .reassign-alert {
      padding: 12px 14px;
      background: var(--warning-soft);
      border: 1px solid var(--warning-border);
      border-radius: 10px;
      color: #92400e;
      font-size: 0.85rem;
      margin-bottom: 16px;
    }
    .reassign-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-height: 280px;
      overflow-y: auto;
    }
    .reassign-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 12px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .u-sub { font-size: 0.75rem; color: var(--text-muted); }
    .reassign-select {
      padding: 8px 10px;
      border: 1px solid var(--border-strong);
      border-radius: 8px;
      background: var(--bg-surface);
      font-size: 0.84rem;
      min-width: 210px;
    }
    .reassign-footer {
      margin-top: 18px;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
    }
  `,
})
export class RolesComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly roles = signal<RoleRecord[]>([]);
  readonly treeRoots = signal<RoleTreeNode[]>([]);
  readonly permissionCatalog = signal<PermissionCatalogItem[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);

  readonly formOpen = signal(false);
  readonly editingRole = signal<RoleRecord | null>(null);
  readonly formInitial = signal<Record<string, unknown>>({});
  readonly permModalRole = signal<RoleRecord | null>(null);

  readonly reassignConflict = signal<ReassignConflict | null>(null);
  readonly reassignMap = signal<Record<number, number>>({});

  readonly columns: TableColumn[] = [
    { key: 'name', label: 'Role Name', sortable: true },
    { key: 'team', label: 'Team', sortable: true },
    { key: 'level', label: 'Level', sortable: true },
    { key: 'reportsToRoleName', label: 'Reports To' },
    { key: 'permissions', label: 'Permissions (JSON)' },
    { key: 'userCount', label: 'Users' },
    { key: 'isActive', label: 'Status' },
    { key: 'actions', label: 'Actions', align: 'right' },
  ];

  readonly permOnlyFields = computed<GlobalFormField[]>(() => [
    {
      key: 'permissions',
      label: 'Module & Action Permissions',
      type: 'permissions',
      colSpan: 2,
      permissionModules: this.permissionCatalog(),
    },
  ]);

  readonly formFields = computed<GlobalFormField[]>(() => {
    const editingId = this.editingRole()?.id;
    const otherRoles = this.roles().filter((r) => r.id !== editingId);

    return [
      {
        key: 'name',
        label: 'Role Name',
        type: 'text',
        required: true,
        placeholder: 'e.g. RTO Zonal Head',
      },
      {
        key: 'team',
        label: 'Team',
        type: 'select',
        required: true,
        options: [
          { label: 'Sales (Maps to Cities)', value: 'Sales' },
          { label: 'Operation (Maps to Locations)', value: 'Operation' },
          { label: 'System (Admin / HR)', value: 'System' },
        ],
      },
      {
        key: 'reportsToRoleId',
        label: 'Reports To Role',
        type: 'select',
        colSpan: 2,
        emptyOptionLabel: 'None (Top-Level Role)',
        options: otherRoles.map((r) => ({
          label: `${r.name} — ${r.team} (Current Level ${r.level})`,
          value: r.id,
        })),
      },
      {
        key: 'reparentChildRoleIds',
        label: 'Insert Between Roles: Move Subordinate Role(s) Under This Role (Optional)',
        type: 'multiselect',
        colSpan: 2,
        hidden: () => Boolean(editingId),
        options: otherRoles.map((r) => ({
          label: `${r.name} (currently reports to ${r.reportsToRoleName || 'None'})`,
          value: r.id,
        })),
        hint: 'Example: Set Reports To = PDD and select RTO here to insert RTO Zonal Head between RTO and PDD.',
      },
      {
        key: 'isAdmin',
        label: 'Admin Panel Access',
        type: 'toggle',
        hint: 'Allow users with this role to open Admin Panel modules.',
      },
      {
        key: 'isHr',
        label: 'HR Verification Access',
        type: 'toggle',
        hint: 'Allow users with this role to approve/reject portal activation requests.',
      },
      {
        key: 'permissions',
        label: 'Module & Action Permissions',
        type: 'permissions',
        colSpan: 2,
        permissionModules: this.permissionCatalog(),
        hint: 'Stored as JSON mapping each module key (e.g. Lead) to allowed actions (Create, View, Update, Delete).',
      },
    ];
  });

  async ngOnInit(): Promise<void> {
    await this.loadRoles();
  }

  async loadRoles(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await this.api.getRolesTree();
      this.treeRoots.set(res.roots);
      this.roles.set(res.flat);
      if (res.permissionCatalog) {
        this.permissionCatalog.set(res.permissionCatalog);
      }
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(): void {
    this.editingRole.set(null);
    this.formInitial.set({
      team: 'Operation',
      reportsToRoleId: null,
      reparentChildRoleIds: [],
      isAdmin: false,
      isHr: false,
      permissions: { Lead: ['View', 'Update'], Team: ['View'], ActivationRequests: ['View'] },
    });
    this.formOpen.set(true);
  }

  openEdit(role: RoleRecord): void {
    this.editingRole.set(role);
    this.formInitial.set({
      name: role.name,
      team: role.team,
      reportsToRoleId: role.reportsToRoleId,
      isAdmin: role.isAdmin,
      isHr: role.isHr,
      permissions: role.permissions || {},
    });
    this.formOpen.set(true);
  }

  openPermissions(role: RoleRecord): void {
    this.permModalRole.set(role);
  }

  async saveRolePermissions(val: Record<string, unknown>): Promise<void> {
    const role = this.permModalRole();
    if (!role) return;
    this.saving.set(true);
    try {
      const perms = (val['permissions'] || {}) as RolePermissions;
      const res = await this.api.updateRolePermissions(role.id, perms);
      this.toast.success('Permissions Saved', res.message);
      this.permModalRole.set(null);
      await this.loadRoles();
      if (this.auth.currentUser()?.roleId === role.id) {
        await this.auth.refreshMe();
      }
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Could not update permissions.';
      this.toast.error('Permission Error', msg);
    } finally {
      this.saving.set(false);
    }
  }

  permissionEntries(perms?: RolePermissions): Array<{ module: string; shortActions: string }> {
    if (!perms) return [];
    return Object.entries(perms)
      .filter(([, acts]) => Array.isArray(acts) && acts.length > 0)
      .map(([module, acts]) => ({
        module,
        shortActions: acts.map((a) => a[0]).join('·'),
      }));
  }

  permissionSummaryCount(perms?: RolePermissions): number {
    if (!perms) return 0;
    return Object.values(perms).reduce((sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0), 0);
  }

  async saveRole(payload: Record<string, unknown>, reassignments?: Record<number, number>): Promise<void> {
    this.saving.set(true);
    const editing = this.editingRole();
    const finalPayload = reassignments ? { ...payload, reassignments } : payload;

    try {
      const res = editing
        ? await this.api.updateRole(editing.id, finalPayload)
        : await this.api.createRole(finalPayload);

      this.toast.success('Hierarchy Updated', res.message);
      this.formOpen.set(false);
      this.reassignConflict.set(null);
      await this.loadRoles();
      if (editing && this.auth.currentUser()?.roleId === editing.id) {
        await this.auth.refreshMe();
      }
    } catch (err: unknown) {
      const body = (err as {
        error?: {
          code?: string;
          error?: string;
          affectedUsers?: ReassignConflict['affectedUsers'];
          candidateManagers?: ReassignConflict['candidateManagers'];
        };
      })?.error;

      if (body?.code === 'REASSIGNMENT_REQUIRED' && body.affectedUsers) {
        this.reassignMap.set({});
        this.reassignConflict.set({
          error: body.error || 'Manager reassignment required.',
          affectedUsers: body.affectedUsers,
          candidateManagers: body.candidateManagers || [],
          pendingPayload: payload,
          editingRoleId: editing ? editing.id : null,
        });
      } else {
        this.toast.error('Role Error', body?.error || 'Could not save role.');
      }
    } finally {
      this.saving.set(false);
    }
  }

  setReassignment(userId: number, managerId: string): void {
    this.reassignMap.update((prev) => ({ ...prev, [userId]: Number(managerId) }));
  }

  async confirmReassignments(): Promise<void> {
    const conflict = this.reassignConflict();
    if (!conflict) return;
    await this.saveRole(conflict.pendingPayload, this.reassignMap());
  }

  async toggleStatus(role: RoleRecord): Promise<void> {
    try {
      const res = await this.api.toggleRoleStatus(role.id, !role.isActive);
      this.toast.success('Role Status Updated', res.message);
      await this.loadRoles();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Action blocked.';
      this.toast.error('Action Blocked', msg);
    }
  }
}
