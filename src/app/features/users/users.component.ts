import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { ModalService } from '../../core/services/modal.service';
import { CityRecord, LocationHubRecord, RoleRecord, UserRecord } from '../../core/models/types';
import { DataTableComponent } from '../../shared/components/data-table/data-table.component';
import {
  TableCellDirective,
  TableColumn,
  TableFilterConfig,
  TableStateChange,
} from '../../shared/components/data-table/data-table.types';
import { GlobalFormComponent } from '../../shared/components/global-form/global-form.component';
import {
  FormFieldChangeEvent,
  GlobalFormField,
  SelectOption,
} from '../../shared/components/global-form/global-form.types';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { IconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [
    CommonModule,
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
          <app-icon name="users" [size]="24" />
          User Management
        </h1>
        <p class="page-subtitle">
          Create, edit, search, filter, and deactivate users across Sales, Operation, and System teams.
        </p>
      </div>
      <button type="button" class="btn btn-primary" (click)="openCreate()">
        <app-icon name="plus" [size]="16" />
        Add New User
      </button>
    </div>

    <app-data-table
      [columns]="columns"
      [rows]="users()"
      [loading]="loading()"
      [serverSide]="true"
      [totalItems]="total()"
      [page]="page()"
      [pageSize]="pageSize()"
      [filters]="filters()"
      searchPlaceholder="Search by name, email or phone..."
      emptyTitle="No matching users"
      emptyMessage="Try clearing filters or add a new user."
      (stateChange)="onTableChange($event)"
    >
      <ng-template appTableCell="name" let-row="row">
        <div class="user-cell">
          <div class="avatar">{{ initials(row.name) }}</div>
          <div>
            <div class="u-name">{{ row.name }}</div>
            <div class="u-sub">{{ row.email }} · {{ row.phone }}</div>
          </div>
        </div>
      </ng-template>

      <ng-template appTableCell="role" let-row="row">
        <div class="role-cell">
          <app-status-badge
            [label]="row.roleName"
            [tone]="row.isAdmin ? 'primary' : row.isHr ? 'success' : 'info'"
            [dot]="false"
          />
          <span class="team-label">{{ row.team }} · L{{ row.roleLevel }}</span>
        </div>
      </ng-template>

      <ng-template appTableCell="mapping" let-row="row">
        @if (row.team === 'Sales') {
          <div class="map-cell">
            <strong>{{ row.cityName || '—' }}</strong>
            @if (row.derivedLocationName) {
              <small>Hub: {{ row.derivedLocationName }}</small>
            }
          </div>
        } @else if (row.team === 'Operation') {
          <div class="map-cell">
            <strong>{{ row.locationName || '—' }}</strong>
            <small>Operation Hub</small>
          </div>
        } @else {
          <span class="muted">System Wide</span>
        }
      </ng-template>

      <ng-template appTableCell="reportingTo" let-row="row">
        <span>{{ row.reportingToName || 'Top Level (None)' }}</span>
      </ng-template>

      <ng-template appTableCell="status" let-row="row">
        <app-status-badge
          [label]="row.isActive ? 'Active' : 'Inactive'"
          [tone]="row.isActive ? 'success' : 'danger'"
        />
      </ng-template>

      <ng-template appTableCell="actions" let-row="row">
        <div class="actions-cell">
          <button type="button" class="btn btn-secondary btn-xs" (click)="openView(row)">
            <app-icon name="eye" [size]="13" />
            View
          </button>
          <button type="button" class="btn btn-secondary btn-xs" (click)="openEdit(row)">
            <app-icon name="edit" [size]="13" />
            Edit
          </button>
          <button
            type="button"
            class="btn btn-xs"
            [class.btn-danger-soft]="row.isActive"
            [class.btn-secondary]="!row.isActive"
            (click)="toggleStatus(row)"
          >
            <app-icon name="power" [size]="13" />
            {{ row.isActive ? 'Deactivate' : 'Activate' }}
          </button>
        </div>
      </ng-template>
    </app-data-table>

    <!-- Create / Edit User Modal -->
    <app-modal
      [open]="formOpen()"
      [title]="editingUser() ? 'Edit User: ' + editingUser()!.name : 'Create New User'"
      subtitle="Sales users map to a City; Operation users map to a Location; Reporting To is restricted to the parent role."
      size="lg"
      (closed)="formOpen.set(false)"
    >
      <app-global-form
        [fields]="formFields()"
        [initialValue]="formInitial()"
        [submitting]="saving()"
        [submitLabel]="editingUser() ? 'Update User' : 'Create User'"
        (fieldChange)="onFormFieldChange($event)"
        (submitted)="saveUser($event)"
        (cancelled)="formOpen.set(false)"
      />
    </app-modal>

    <!-- View User Modal -->
    <app-modal
      [open]="!!viewingUser()"
      [title]="viewingUser()?.name || 'User Profile'"
      subtitle="Full user record and reporting assignment"
      size="md"
      (closed)="viewingUser.set(null)"
    >
      @if (viewingUser(); as u) {
        <div class="detail-grid">
          <div class="d-item"><label>Email</label><span>{{ u.email }}</span></div>
          <div class="d-item"><label>Phone</label><span>{{ u.phone }}</span></div>
          <div class="d-item"><label>Team &amp; Role</label><span>{{ u.team }} · {{ u.roleName }} (Level {{ u.roleLevel }})</span></div>
          <div class="d-item"><label>Reporting Manager</label><span>{{ u.reportingToName || 'None' }}</span></div>
          <div class="d-item"><label>Mapped City</label><span>{{ u.cityName || 'N/A' }}</span></div>
          <div class="d-item"><label>Mapped / Linked Location</label><span>{{ u.derivedLocationName || 'N/A' }}</span></div>
          <div class="d-item">
            <label>Portal Status</label>
            <app-status-badge [label]="u.isActive ? 'Active' : 'Inactive'" [tone]="u.isActive ? 'success' : 'danger'" />
          </div>
          <div class="d-item"><label>Created</label><span>{{ u.createdAt }}</span></div>
        </div>
      }
    </app-modal>
  `,
  styles: `
    .user-cell {
      display: flex;
      align-items: center;
      gap: 11px;
    }
    .avatar {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: linear-gradient(135deg, #4f46e5, #0ea5e9);
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 0.78rem;
      flex-shrink: 0;
    }
    .u-name { font-weight: 600; color: var(--text-main); }
    .u-sub { font-size: 0.76rem; color: var(--text-muted); }

    .role-cell {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
    }
    .team-label { font-size: 0.74rem; color: var(--text-muted); }

    .map-cell {
      display: flex;
      flex-direction: column;
      strong { font-weight: 600; font-size: 0.85rem; }
      small { font-size: 0.74rem; color: var(--text-muted); }
    }
    .muted { color: var(--text-muted); font-size: 0.82rem; }

    .actions-cell {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }

    .detail-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    .d-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 10px 12px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: 10px;

      label {
        font-size: 0.72rem;
        font-weight: 700;
        text-transform: uppercase;
        color: var(--text-muted);
      }
      span {
        font-size: 0.88rem;
        font-weight: 600;
        color: var(--text-main);
      }
    }
  `,
})
export class UsersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly modal = inject(ModalService);

  readonly users = signal<UserRecord[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly loading = signal(false);

  readonly roles = signal<RoleRecord[]>([]);
  readonly cities = signal<CityRecord[]>([]);
  readonly locations = signal<LocationHubRecord[]>([]);

  readonly formOpen = signal(false);
  readonly saving = signal(false);
  readonly editingUser = signal<UserRecord | null>(null);
  readonly viewingUser = signal<UserRecord | null>(null);
  readonly formInitial = signal<Record<string, unknown>>({});

  readonly userForm = viewChild(GlobalFormComponent);
  readonly selectedRoleId = signal<number | null>(null);
  readonly managerOptions = signal<SelectOption[]>([]);

  private tableQuery: Record<string, string | number> = {
    page: 1,
    pageSize: 10,
  };

  readonly columns: TableColumn[] = [
    { key: 'name', label: 'User', sortable: true },
    { key: 'role', label: 'Role & Team' },
    { key: 'mapping', label: 'City / Location' },
    { key: 'reportingTo', label: 'Reporting To' },
    { key: 'status', label: 'Status' },
    { key: 'actions', label: 'Actions', align: 'right' },
  ];

  readonly filters = computed<TableFilterConfig[]>(() => [
    {
      key: 'team',
      label: 'Team',
      options: [
        { label: 'Sales', value: 'Sales' },
        { label: 'Operation', value: 'Operation' },
        { label: 'System', value: 'System' },
      ],
    },
    {
      key: 'roleId',
      label: 'Role',
      options: this.roles().map((r) => ({ label: `${r.name} (${r.team})`, value: r.id })),
    },
    {
      key: 'cityId',
      label: 'City',
      options: this.cities().map((c) => ({ label: c.name, value: c.id })),
    },
    {
      key: 'locationId',
      label: 'Location',
      options: this.locations().map((l) => ({ label: l.name, value: l.id })),
    },
    {
      key: 'status',
      label: 'Status',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Inactive', value: 'inactive' },
      ],
    },
  ]);

  readonly selectedRole = computed(() =>
    this.roles().find((r) => r.id === Number(this.selectedRoleId())) || null
  );

  readonly formFields = computed<GlobalFormField[]>(() => {
    const isEdit = Boolean(this.editingUser());
    const role = this.selectedRole();
    const hasParentRole = Boolean(role?.reportsToRoleId);

    return [
      { key: 'name', label: 'Full Name', type: 'text', required: true, placeholder: 'e.g. Arjun Patel' },
      { key: 'email', label: 'Email Address', type: 'email', required: true, placeholder: 'arjun@company.com' },
      {
        key: 'phone',
        label: 'Phone Number',
        type: 'tel',
        required: true,
        minLength: 7,
        placeholder: '9800000008',
      },
      {
        key: 'password',
        label: isEdit ? 'New Password (optional)' : 'Password',
        type: 'password',
        required: !isEdit,
        minLength: 6,
        placeholder: isEdit ? 'Leave blank to keep existing password' : 'Minimum 6 characters',
        hint: 'Stored securely using bcrypt password hashing.',
      },
      {
        key: 'roleId',
        label: 'Role',
        type: 'select',
        required: true,
        options: this.roles()
          .filter((r) => r.isActive)
          .map((r) => ({ label: `${r.name} — ${r.team} (L${r.level})`, value: r.id })),
      },
      {
        key: 'reportingToId',
        label: hasParentRole
          ? `Reporting To (${role?.reportsToRoleName})`
          : 'Reporting To',
        type: 'select',
        required: hasParentRole,
        emptyOptionLabel: hasParentRole
          ? `Select ${role?.reportsToRoleName} manager`
          : 'No parent role in hierarchy',
        options: this.managerOptions(),
        disabled: () => !hasParentRole,
        hint: hasParentRole
          ? `Filtered to users holding parent role "${role?.reportsToRoleName}".`
          : 'Top-level role has no reporting manager.',
      },
      {
        key: 'cityId',
        label: 'City (Sales Department)',
        type: 'select',
        required: role?.team === 'Sales',
        options: this.cities()
          .filter((c) => c.isActive)
          .map((c) => ({ label: `${c.name} (${c.stateName} → ${c.locationName})`, value: c.id })),
        hidden: () => role?.team !== 'Sales',
        hint: 'Required for Sales roles. Maps user to a city and its linked Location hub.',
      },
      {
        key: 'locationId',
        label: 'Location (Operations Department)',
        type: 'select',
        required: role?.team === 'Operation',
        options: this.locations()
          .filter((l) => l.isActive)
          .map((l) => ({
            label:
              l.cities.length > 0
                ? `${l.name} (${l.cities.map((c) => c.name).join(', ')})`
                : `${l.name} (No cities mapped)`,
            value: l.id,
          })),
        hidden: () => role?.team !== 'Operation',
        hint: 'Required for Operations roles. One location can cover multiple cities.',
      },
      {
        key: 'isActive',
        label: 'Portal Active Status',
        type: 'toggle',
        colSpan: 2,
        defaultValue: true,
        hint: 'Inactive users cannot log in until activated directly or via HR Portal Activation.',
      },
    ];
  });

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadMasters(), this.loadUsers()]);
  }

  async loadMasters(): Promise<void> {
    const [rRes, cRes, lRes] = await Promise.all([
      this.api.getRoles(),
      this.api.getCities(),
      this.api.getLocations(),
    ]);
    this.roles.set(rRes.items);
    this.cities.set(cRes.items);
    this.locations.set(lRes.items);
  }

  async loadUsers(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await this.api.getUsers(this.tableQuery);
      this.users.set(res.items);
      this.total.set(res.total);
      this.page.set(res.page);
      this.pageSize.set(res.pageSize);
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Failed to load users.';
      this.toast.error('Load Error', msg);
    } finally {
      this.loading.set(false);
    }
  }

  onTableChange(state: TableStateChange): void {
    this.tableQuery = {
      search: state.search,
      page: state.page,
      pageSize: state.pageSize,
      ...state.filters,
    };
    this.loadUsers();
  }

  async openCreate(): Promise<void> {
    this.editingUser.set(null);
    this.selectedRoleId.set(null);
    this.managerOptions.set([]);
    this.formInitial.set({ isActive: true });
    this.formOpen.set(true);
  }

  async openEdit(user: UserRecord): Promise<void> {
    this.editingUser.set(user);
    this.selectedRoleId.set(user.roleId);
    await this.refreshManagerOptionsForRole(user.roleId);
    this.formInitial.set({
      name: user.name,
      email: user.email,
      phone: user.phone,
      password: '',
      roleId: user.roleId,
      reportingToId: user.reportingToId,
      cityId: user.cityId,
      locationId: user.locationId,
      isActive: user.isActive,
    });
    this.formOpen.set(true);
  }

  openView(user: UserRecord): void {
    this.viewingUser.set(user);
  }

  async onFormFieldChange(ev: FormFieldChangeEvent): Promise<void> {
    if (ev.key === 'roleId') {
      const prevRole = this.selectedRole();
      const rId = ev.value ? Number(ev.value) : null;
      this.selectedRoleId.set(rId);
      const nextRole = this.selectedRole();

      const form = this.userForm();
      if (form) {
        if (prevRole?.reportsToRoleId !== nextRole?.reportsToRoleId) {
          form.setFieldValue('reportingToId', null);
        }
        if (nextRole?.team !== 'Sales') {
          form.setFieldValue('cityId', null);
        }
        if (nextRole?.team !== 'Operation') {
          form.setFieldValue('locationId', null);
        }
      }

      await this.refreshManagerOptionsForRole(rId);
    }
  }

  private async refreshManagerOptionsForRole(roleId: number | null): Promise<void> {
    if (!roleId) {
      this.managerOptions.set([]);
      return;
    }
    const role = this.roles().find((r) => r.id === roleId);
    if (!role?.reportsToRoleId) {
      this.managerOptions.set([]);
      return;
    }
    const res = await this.api.getUsersByRole(role.reportsToRoleId);
    const editingId = this.editingUser()?.id;
    this.managerOptions.set(
      res.items
        .filter((u) => u.id !== editingId)
        .map((u) => ({
          label: `${u.name} (${u.roleName})${u.isActive ? '' : ' [Inactive]'}`,
          value: u.id,
        }))
    );
  }

  async saveUser(payload: Record<string, unknown>): Promise<void> {
    this.saving.set(true);
    try {
      const editing = this.editingUser();
      if (editing) {
        const res = await this.api.updateUser(editing.id, payload);
        this.toast.success('User Updated', res.message);
      } else {
        const res = await this.api.createUser(payload);
        this.toast.success('User Created', res.message);
      }
      this.formOpen.set(false);
      await this.loadUsers();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Could not save user.';
      this.toast.error('Validation Error', msg);
    } finally {
      this.saving.set(false);
    }
  }

  async toggleStatus(user: UserRecord): Promise<void> {
    const nextActive = !user.isActive;
    const confirmed = await this.modal.confirm({
      title: nextActive ? `Activate ${user.name}?` : `Deactivate ${user.name}?`,
      message: nextActive
        ? 'The user will immediately regain portal login access.'
        : 'User will be deactivated instead of hard-deleted so leads and reporting lines remain intact.',
      confirmText: nextActive ? 'Activate User' : 'Deactivate User',
      variant: nextActive ? 'primary' : 'danger',
    });
    if (!confirmed) return;

    try {
      const res = await this.api.toggleUserStatus(user.id, nextActive);
      this.toast.success('Status Updated', res.message);
      await this.loadUsers();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Action failed.';
      this.toast.error('Action Blocked', msg);
    }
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
