import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject } from 'rxjs';
import { catchError, finalize, switchMap } from 'rxjs/operators';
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
  templateUrl: './users.component.html',
  styleUrl: './users.component.scss',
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
  private readonly usersLoadTrigger$ = new Subject<Record<string, string | number>>();

  constructor() {
    this.usersLoadTrigger$
      .pipe(
        switchMap((query) => {
          this.loading.set(true);
          return this.api.getUsers$(query).pipe(
            catchError((err: unknown) => {
              const msg =
                (err as { error?: { error?: string } })?.error?.error || 'Failed to load users.';
              this.toast.error('Load Error', msg);
              return EMPTY;
            }),
            finalize(() => this.loading.set(false))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((res) => {
        this.users.set(res.items);
        this.total.set(res.total);
        this.page.set(res.page);
        this.pageSize.set(res.pageSize);
      });
  }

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
        label: 'Mobile Number',
        type: 'tel',
        required: true,
        minLength: 10,
        maxLength: 10,
        pattern: /^\d{10}$/,
        patternMessage: 'Mobile number must be 10 digits (numbers only).',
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
          .map((r) => {
            const singleTaken = Boolean(
              r.isSingleUser && r.userCount > 0 && this.editingUser()?.roleId !== r.id
            );
            return {
              label: singleTaken
                ? `${r.name} — ${r.team} (L${r.level}) [Already Assigned · Max 1]`
                : `${r.name} — ${r.team} (L${r.level})`,
              value: r.id,
              disabled: singleTaken,
            };
          }),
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
          : 'No parent role in hierarchy (None)',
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
    this.loadUsers();
    await this.loadMasters();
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

  loadUsers(): void {
    this.usersLoadTrigger$.next({ ...this.tableQuery });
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
    void this.loadMasters();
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
          this.managerOptions.set([]);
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
    const res = await this.api.getReportingCandidatesForRole(roleId);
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
      this.loadUsers();
      await this.loadMasters();
    } catch (err: unknown) {
      const httpErr = err as { status?: number; error?: { error?: string } };
      const msg = httpErr?.error?.error || 'Could not save user.';
      const title =
        httpErr?.status === 409
          ? msg.toLowerCase().includes('only one user')
            ? 'Single-User Role Limit'
            : 'Duplicate Email / Mobile'
          : 'Validation Error';
      this.toast.error(title, msg);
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
      this.loadUsers();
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
