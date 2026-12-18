import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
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
import { FormFieldChangeEvent, GlobalFormField } from '../../shared/components/global-form/global-form.types';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { IconComponent } from '../../shared/components/icon/icon.component';
import {
  CustomSelectComponent,
  CustomSelectOption,
} from '../../shared/components/custom-select/custom-select.component';

interface ReassignGroup {
  roleName?: string;
  newParentRoleName?: string;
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
}

interface ReassignConflict {
  error: string;
  groups: ReassignGroup[];
  mode: 'save' | 'swap';
  pendingPayload: Record<string, unknown>;
  editingRoleId: number | null;
  swapRole?: RoleRecord;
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
    CustomSelectComponent,
  ],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.scss',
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
  readonly selectedTeam = signal<string>('Operation');
  readonly formInitial = signal<Record<string, unknown>>({});
  readonly permModalRole = signal<RoleRecord | null>(null);
  readonly roleForm = viewChild<GlobalFormComponent>('roleForm');

  readonly reassignConflict = signal<ReassignConflict | null>(null);
  readonly reassignMap = signal<Record<number, number>>({});

  readonly columns: TableColumn[] = [
    { key: 'name', label: 'Role Name', sortable: true },
    { key: 'team', label: 'Team', sortable: true },
    { key: 'level', label: 'Level', sortable: true },
    { key: 'reportsToRoleName', label: 'Reports To' },
    { key: 'permissions', label: 'Permissions' },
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
      hint: 'Check or uncheck any action to save permissions immediately.',
    },
  ]);

  private getDescendantIds(roleId: number): Set<number> {
    const childrenMap = new Map<number, number[]>();
    for (const r of this.roles()) {
      if (r.reportsToRoleId) {
        if (!childrenMap.has(r.reportsToRoleId)) childrenMap.set(r.reportsToRoleId, []);
        childrenMap.get(r.reportsToRoleId)!.push(r.id);
      }
    }
    const result = new Set<number>();
    const queue = [roleId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const childId of childrenMap.get(curr) || []) {
        if (!result.has(childId)) {
          result.add(childId);
          queue.push(childId);
        }
      }
    }
    return result;
  }

  private getAncestorIds(roleId: number): Set<number> {
    const parentMap = new Map<number, number | null>(
      this.roles().map((r) => [r.id, r.reportsToRoleId])
    );
    const result = new Set<number>();
    let curr = parentMap.get(roleId) || null;
    while (curr && !result.has(curr)) {
      result.add(curr);
      curr = parentMap.get(curr) || null;
    }
    return result;
  }

  readonly formFields = computed<GlobalFormField[]>(() => {
    const editingId = this.editingRole()?.id;
    const descendants = editingId ? this.getDescendantIds(editingId) : new Set<number>();
    const ancestors = editingId ? this.getAncestorIds(editingId) : new Set<number>();
    const parentCandidates = this.roles().filter((r) => r.id !== editingId && !descendants.has(r.id));
    const activeTeam = this.selectedTeam();
    const childCandidates = this.roles()
      .filter((r) => r.id !== editingId && !ancestors.has(r.id) && r.team === activeTeam)
      .sort((a, b) => a.level - b.level);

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
        options: parentCandidates.map((r) => ({
          label: `${r.name} — ${r.team} (Current Level ${r.level})`,
          value: r.id,
        })),
      },
      {
        key: 'reparentChildRoleIds',
        label: 'Insert Between / Move Subordinate Role(s) Under This Role (Optional)',
        type: 'multiselect',
        colSpan: 2,
        options: childCandidates.map((r) => ({
          label: r.name,
          badge: r.team,
          hint: `Reports to: ${r.reportsToRoleName || 'None'} · Level ${r.level}`,
          value: r.id,
        })),
        hint:
          activeTeam === 'Sales'
            ? 'Showing Sales department roles only. Example: Set Reports To = RH and select AM here to insert a role between AM and RH.'
            : activeTeam === 'Operation'
              ? 'Showing Operation department roles only. Example: Set Reports To = PDD and select RTO here to insert RTO Zonal Head between RTO and PDD.'
              : 'Showing System department roles only.',
      },
      {
        key: 'permissions',
        label: 'Module & Action Permissions',
        type: 'permissions',
        colSpan: 2,
        permissionModules: this.permissionCatalog(),
        hint: 'Select Create, View, Update, or Delete actions per module.',
      },
    ];
  });

  async ngOnInit(): Promise<void> {
    await this.loadRoles();
  }

  async loadRoles(showFeedback = false): Promise<void> {
    this.loading.set(true);
    try {
      const [res] = await Promise.all([
        this.api.getRolesTree(),
        showFeedback ? new Promise((r) => setTimeout(r, 300)) : Promise.resolve(),
      ]);
      this.treeRoots.set(res.roots);
      this.roles.set(res.flat);
      if (res.permissionCatalog) {
        this.permissionCatalog.set(res.permissionCatalog);
      }
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(parentRole: RoleRecord | null = null): void {
    this.editingRole.set(null);
    this.selectedTeam.set(parentRole?.team || 'Operation');
    this.formInitial.set({
      team: parentRole?.team || 'Operation',
      reportsToRoleId: parentRole?.id ?? null,
      reparentChildRoleIds: [],
      permissions: { Lead: ['View', 'Update'], Team: ['View'], ActivationRequests: ['View'] },
    });
    this.formOpen.set(true);
  }

  openEdit(role: RoleRecord): void {
    this.editingRole.set(role);
    this.selectedTeam.set(role.team);
    const directChildIds = this.roles()
      .filter((r) => r.reportsToRoleId === role.id && r.team === role.team)
      .map((r) => r.id);
    this.formInitial.set({
      name: role.name,
      team: role.team,
      reportsToRoleId: role.reportsToRoleId,
      reparentChildRoleIds: directChildIds,
      permissions: role.permissions || {},
    });
    this.formOpen.set(true);
  }

  onRoleFormFieldChange(ev: FormFieldChangeEvent): void {
    if (ev.key === 'team' && ev.value) {
      const nextTeam = String(ev.value);
      if (nextTeam !== this.selectedTeam()) {
        this.selectedTeam.set(nextTeam);
        this.roleForm()?.setFieldValue('reparentChildRoleIds', []);
      }
    }
  }

  openPermissions(role: RoleRecord): void {
    this.permModalRole.set(role);
  }

  async onPermCheckboxChange(ev: FormFieldChangeEvent): Promise<void> {
    if (ev.key !== 'permissions') return;
    const role = this.permModalRole();
    if (!role) return;
    try {
      const perms = (ev.value || {}) as RolePermissions;
      const res = await this.api.updateRolePermissions(role.id, perms);
      this.toast.success('Permission Saved', res.message);
      this.roles.set(res.roles);
      this.permModalRole.set(res.role);
      const treeRes = await this.api.getRolesTree();
      this.treeRoots.set(treeRes.roots);
      if (this.auth.currentUser()?.roleId === role.id) {
        await this.auth.refreshMe();
      }
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Could not update permissions.';
      this.toast.error('Permission Error', msg);
    }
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

  permissionEntries(perms?: RolePermissions): Array<{ module: string; actionsLabel: string }> {
    if (!perms) return [];
    return Object.entries(perms)
      .filter(([, acts]) => Array.isArray(acts) && acts.length > 0)
      .map(([module, acts]) => ({
        module,
        actionsLabel: acts.join(', '),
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
          groups?: ReassignGroup[];
          affectedUsers?: ReassignGroup['affectedUsers'];
          candidateManagers?: ReassignGroup['candidateManagers'];
        };
      })?.error;

      if (body?.code === 'REASSIGNMENT_REQUIRED' && (body.groups?.length || body.affectedUsers)) {
        const groups: ReassignGroup[] = body.groups?.length
          ? body.groups
          : [
              {
                affectedUsers: body.affectedUsers || [],
                candidateManagers: body.candidateManagers || [],
              },
            ];
        this.reassignMap.set({});
        this.reassignConflict.set({
          error: body.error || 'Manager reassignment required.',
          groups,
          mode: 'save',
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

  async swapWithParent(role: RoleRecord, reassignments?: Record<number, number>): Promise<void> {
    if (!role.reportsToRoleId) return;
    this.saving.set(true);
    try {
      const res = await this.api.swapRoleWithParent(role.id, reassignments);
      this.toast.success('Hierarchy Updated', res.message);
      this.reassignConflict.set(null);
      await this.loadRoles();
      const currentRoleId = this.auth.currentUser()?.roleId;
      if (currentRoleId === role.id || currentRoleId === role.reportsToRoleId) {
        await this.auth.refreshMe();
      }
    } catch (err: unknown) {
      const body = (err as {
        error?: {
          code?: string;
          error?: string;
          groups?: ReassignGroup[];
          affectedUsers?: ReassignGroup['affectedUsers'];
          candidateManagers?: ReassignGroup['candidateManagers'];
        };
      })?.error;

      if (body?.code === 'REASSIGNMENT_REQUIRED' && (body.groups?.length || body.affectedUsers)) {
        const groups: ReassignGroup[] = body.groups?.length
          ? body.groups
          : [
              {
                affectedUsers: body.affectedUsers || [],
                candidateManagers: body.candidateManagers || [],
              },
            ];
        this.reassignMap.set({});
        this.reassignConflict.set({
          error: body.error || 'Manager reassignment required.',
          groups,
          mode: 'swap',
          pendingPayload: {},
          editingRoleId: role.id,
          swapRole: role,
        });
      } else {
        this.toast.error('Move Blocked', body?.error || 'Could not move role above parent.');
      }
    } finally {
      this.saving.set(false);
    }
  }

  candidateManagerOptions(group: ReassignGroup): CustomSelectOption[] {
    return [
      {
        label: group.candidateManagers.length === 0 ? 'No active parent-role users' : 'Select New Manager',
        value: '',
      },
      ...group.candidateManagers.map((mgr) => ({
        label: `${mgr.name} (${mgr.role_name})`,
        value: String(mgr.id),
      })),
    ];
  }

  setReassignment(userId: number, managerId: string): void {
    this.reassignMap.update((prev) => ({ ...prev, [userId]: Number(managerId) }));
  }

  hasMissingCandidates(conflict: ReassignConflict): boolean {
    return conflict.groups.some((g) => g.affectedUsers.length > 0 && g.candidateManagers.length === 0);
  }

  allReassignmentsSelected(conflict: ReassignConflict): boolean {
    if (this.hasMissingCandidates(conflict)) return false;
    const map = this.reassignMap();
    return conflict.groups.every((g) => g.affectedUsers.every((u) => Boolean(map[u.id])));
  }

  async confirmReassignments(): Promise<void> {
    const conflict = this.reassignConflict();
    if (!conflict) return;
    if (conflict.mode === 'swap' && conflict.swapRole) {
      await this.swapWithParent(conflict.swapRole, this.reassignMap());
      return;
    }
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
