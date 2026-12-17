import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { BlockingUserInfo, ModalService } from '../../core/services/modal.service';
import { CityRecord, LocationHubRecord, StateRecord } from '../../core/models/types';
import { DataTableComponent } from '../../shared/components/data-table/data-table.component';
import { TableCellDirective, TableColumn } from '../../shared/components/data-table/data-table.types';
import { GlobalFormComponent } from '../../shared/components/global-form/global-form.component';
import { GlobalFormField } from '../../shared/components/global-form/global-form.types';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { IconComponent } from '../../shared/components/icon/icon.component';

type MasterTab = 'cities' | 'locations' | 'states';

@Component({
  selector: 'app-locations',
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
          <app-icon name="map-pin" [size]="24" />
          Location Master
        </h1>
        <p class="page-subtitle">
          Manage States, Cities, and Locations. Every city maps to one location hub; deactivation is blocked if users are mapped.
        </p>
      </div>

      <button type="button" class="btn btn-primary" (click)="openAdd()">
        <app-icon name="plus" [size]="16" />
        @switch (activeTab()) {
          @case ('cities') { Add City }
          @case ('locations') { Add Location }
          @case ('states') { Add State }
        }
      </button>
    </div>

    <div class="tabs-wrap">
      <div class="tabs-bar">
        <button
          type="button"
          class="tab-btn"
          [class.active]="activeTab() === 'cities'"
          (click)="activeTab.set('cities')"
        >
          Cities ({{ cities().length }})
        </button>
        <button
          type="button"
          class="tab-btn"
          [class.active]="activeTab() === 'locations'"
          (click)="activeTab.set('locations')"
        >
          Locations ({{ locations().length }})
        </button>
        <button
          type="button"
          class="tab-btn"
          [class.active]="activeTab() === 'states'"
          (click)="activeTab.set('states')"
        >
          States ({{ states().length }})
        </button>
      </div>
    </div>

    @if (activeTab() === 'cities') {
      <app-data-table
        [columns]="cityColumns"
        [rows]="cities()"
        [loading]="loading()"
        searchPlaceholder="Search city, state or location..."
      >
        <ng-template appTableCell="name" let-row="row">
          <strong>{{ row.name }}</strong>
        </ng-template>
        <ng-template appTableCell="locationName" let-row="row">
          <app-status-badge [label]="row.locationName" tone="info" [dot]="false" />
        </ng-template>
        <ng-template appTableCell="userCount" let-row="row">
          <span>{{ row.userCount }} mapped user(s)</span>
        </ng-template>
        <ng-template appTableCell="isActive" let-row="row">
          <app-status-badge
            [label]="row.isActive ? 'Active' : 'Inactive'"
            [tone]="row.isActive ? 'success' : 'danger'"
          />
        </ng-template>
        <ng-template appTableCell="actions" let-row="row">
          <div class="actions-cell">
            <button type="button" class="btn btn-secondary btn-xs" (click)="editCity(row)">
              <app-icon name="edit" [size]="13" /> Edit
            </button>
            <button
              type="button"
              class="btn btn-xs"
              [class.btn-danger-soft]="row.isActive"
              [class.btn-secondary]="!row.isActive"
              (click)="toggleCity(row)"
            >
              {{ row.isActive ? 'Deactivate' : 'Activate' }}
            </button>
          </div>
        </ng-template>
      </app-data-table>
    }

    @if (activeTab() === 'locations') {
      <app-data-table
        [columns]="locationColumns"
        [rows]="locations()"
        [loading]="loading()"
        searchPlaceholder="Search location hub..."
      >
        <ng-template appTableCell="name" let-row="row">
          <div>
            <strong>{{ row.name }}</strong>
            @if (row.description) {
              <div class="sub-line">{{ row.description }}</div>
            }
          </div>
        </ng-template>
        <ng-template appTableCell="cities" let-row="row">
          <div class="city-chips">
            @for (c of row.cities; track c.id) {
              <span class="city-chip">{{ c.name }}</span>
            } @empty {
              <span class="muted">No cities linked</span>
            }
          </div>
        </ng-template>
        <ng-template appTableCell="userCount" let-row="row">
          <span>{{ row.userCount }} ops user(s)</span>
        </ng-template>
        <ng-template appTableCell="isActive" let-row="row">
          <app-status-badge
            [label]="row.isActive ? 'Active' : 'Inactive'"
            [tone]="row.isActive ? 'success' : 'danger'"
          />
        </ng-template>
        <ng-template appTableCell="actions" let-row="row">
          <div class="actions-cell">
            <button type="button" class="btn btn-secondary btn-xs" (click)="editLocation(row)">
              <app-icon name="edit" [size]="13" /> Edit
            </button>
            <button
              type="button"
              class="btn btn-xs"
              [class.btn-danger-soft]="row.isActive"
              [class.btn-secondary]="!row.isActive"
              (click)="toggleLocation(row)"
            >
              {{ row.isActive ? 'Deactivate' : 'Activate' }}
            </button>
          </div>
        </ng-template>
      </app-data-table>
    }

    @if (activeTab() === 'states') {
      <app-data-table
        [columns]="stateColumns"
        [rows]="states()"
        [loading]="loading()"
        searchPlaceholder="Search state..."
      >
        <ng-template appTableCell="name" let-row="row">
          <strong>{{ row.name }}</strong>
        </ng-template>
        <ng-template appTableCell="code" let-row="row">
          <code>{{ row.code || '—' }}</code>
        </ng-template>
        <ng-template appTableCell="isActive" let-row="row">
          <app-status-badge
            [label]="row.isActive ? 'Active' : 'Inactive'"
            [tone]="row.isActive ? 'success' : 'danger'"
          />
        </ng-template>
        <ng-template appTableCell="actions" let-row="row">
          <div class="actions-cell">
            <button type="button" class="btn btn-secondary btn-xs" (click)="editState(row)">
              <app-icon name="edit" [size]="13" /> Edit
            </button>
            <button
              type="button"
              class="btn btn-xs"
              [class.btn-danger-soft]="row.isActive"
              [class.btn-secondary]="!row.isActive"
              (click)="toggleState(row)"
            >
              {{ row.isActive ? 'Deactivate' : 'Activate' }}
            </button>
          </div>
        </ng-template>
      </app-data-table>
    }

    <!-- Shared Modal + Global Form for State / Location / City -->
    <app-modal
      [open]="modalOpen()"
      [title]="modalTitle()"
      [subtitle]="modalSubtitle()"
      size="md"
      (closed)="modalOpen.set(false)"
    >
      <app-global-form
        [fields]="activeFormFields()"
        [initialValue]="formInitial()"
        [submitting]="saving()"
        (submitted)="saveEntity($event)"
        (cancelled)="modalOpen.set(false)"
      />
    </app-modal>
  `,
  styles: `
    .tabs-wrap {
      margin-bottom: 18px;
    }
    .actions-cell {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }
    .sub-line {
      font-size: 0.77rem;
      color: var(--text-muted);
    }
    .city-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .city-chip {
      font-size: 0.74rem;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      color: var(--text-secondary);
    }
    .muted {
      color: var(--text-muted);
      font-size: 0.8rem;
    }
  `,
})
export class LocationsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly modal = inject(ModalService);

  readonly activeTab = signal<MasterTab>('cities');
  readonly loading = signal(false);
  readonly saving = signal(false);

  readonly states = signal<StateRecord[]>([]);
  readonly locations = signal<LocationHubRecord[]>([]);
  readonly cities = signal<CityRecord[]>([]);

  readonly modalOpen = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly formInitial = signal<Record<string, unknown>>({});

  readonly cityColumns: TableColumn[] = [
    { key: 'name', label: 'City', sortable: true },
    { key: 'stateName', label: 'State', sortable: true },
    { key: 'locationName', label: 'Linked Location', sortable: true },
    { key: 'userCount', label: 'Mapped Users' },
    { key: 'isActive', label: 'Status' },
    { key: 'actions', label: 'Actions', align: 'right' },
  ];

  readonly locationColumns: TableColumn[] = [
    { key: 'name', label: 'Location Hub', sortable: true },
    { key: 'cities', label: 'Grouped Cities' },
    { key: 'userCount', label: 'Operation Users' },
    { key: 'isActive', label: 'Status' },
    { key: 'actions', label: 'Actions', align: 'right' },
  ];

  readonly stateColumns: TableColumn[] = [
    { key: 'name', label: 'State Name', sortable: true },
    { key: 'code', label: 'Code' },
    { key: 'cityCount', label: 'Cities' },
    { key: 'isActive', label: 'Status' },
    { key: 'actions', label: 'Actions', align: 'right' },
  ];

  readonly modalTitle = computed(() => {
    const mode = this.editingId() ? 'Edit' : 'Add';
    if (this.activeTab() === 'cities') return `${mode} City`;
    if (this.activeTab() === 'locations') return `${mode} Location`;
    return `${mode} State`;
  });

  readonly modalSubtitle = computed(() => {
    if (this.activeTab() === 'cities') {
      return 'City name must be unique within its state, and linking a location is mandatory.';
    }
    if (this.activeTab() === 'locations') {
      return 'Location name must be unique and groups one or more cities for operations visibility.';
    }
    return 'State name must be unique.';
  });

  readonly activeFormFields = computed<GlobalFormField[]>(() => {
    if (this.activeTab() === 'states') {
      return [
        { key: 'name', label: 'State Name', type: 'text', required: true, placeholder: 'e.g. Rajasthan' },
        { key: 'code', label: 'State Code', type: 'text', placeholder: 'e.g. RJ' },
      ];
    }
    if (this.activeTab() === 'locations') {
      return [
        {
          key: 'name',
          label: 'Location Name',
          type: 'text',
          required: true,
          colSpan: 2,
          placeholder: 'e.g. Location 4 - Central Hub',
        },
        {
          key: 'description',
          label: 'Description',
          type: 'textarea',
          colSpan: 2,
          placeholder: 'Optional hub coverage notes',
        },
      ];
    }
    return [
      {
        key: 'name',
        label: 'City Name',
        type: 'text',
        required: true,
        colSpan: 2,
        placeholder: 'e.g. Nashik',
      },
      {
        key: 'stateId',
        label: 'State',
        type: 'select',
        required: true,
        options: this.states()
          .filter((s) => s.isActive)
          .map((s) => ({ label: s.name, value: s.id })),
      },
      {
        key: 'locationId',
        label: 'Location (Mandatory)',
        type: 'select',
        required: true,
        options: this.locations()
          .filter((l) => l.isActive)
          .map((l) => ({ label: l.name, value: l.id })),
      },
    ];
  });

  async ngOnInit(): Promise<void> {
    await this.loadAll();
  }

  async loadAll(): Promise<void> {
    this.loading.set(true);
    try {
      const [sRes, lRes, cRes] = await Promise.all([
        this.api.getStates(),
        this.api.getLocations(),
        this.api.getCities(),
      ]);
      this.states.set(sRes.items);
      this.locations.set(lRes.items);
      this.cities.set(cRes.items);
    } finally {
      this.loading.set(false);
    }
  }

  openAdd(): void {
    this.editingId.set(null);
    this.formInitial.set({});
    this.modalOpen.set(true);
  }

  editCity(row: CityRecord): void {
    this.editingId.set(row.id);
    this.formInitial.set({ name: row.name, stateId: row.stateId, locationId: row.locationId });
    this.modalOpen.set(true);
  }

  editLocation(row: LocationHubRecord): void {
    this.editingId.set(row.id);
    this.formInitial.set({ name: row.name, description: row.description || '' });
    this.modalOpen.set(true);
  }

  editState(row: StateRecord): void {
    this.editingId.set(row.id);
    this.formInitial.set({ name: row.name, code: row.code || '' });
    this.modalOpen.set(true);
  }

  async saveEntity(val: Record<string, unknown>): Promise<void> {
    this.saving.set(true);
    try {
      const id = this.editingId();
      const tab = this.activeTab();
      let res: { message: string };

      if (tab === 'states') {
        res = id
          ? await this.api.updateState(id, val as { name: string; code?: string })
          : await this.api.createState(val as { name: string; code?: string });
      } else if (tab === 'locations') {
        res = id
          ? await this.api.updateLocation(id, val as { name: string; description?: string })
          : await this.api.createLocation(val as { name: string; description?: string });
      } else {
        const payload = {
          name: String(val['name']),
          stateId: Number(val['stateId']),
          locationId: Number(val['locationId']),
        };
        res = id
          ? await this.api.updateCity(id, payload)
          : await this.api.createCity(payload);
      }

      this.toast.success('Saved', res.message);
      this.modalOpen.set(false);
      await this.loadAll();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Could not save record.';
      this.toast.error('Save Failed', msg);
    } finally {
      this.saving.set(false);
    }
  }

  async toggleCity(row: CityRecord): Promise<void> {
    const next = !row.isActive;
    try {
      const res = await this.api.toggleCityStatus(row.id, next);
      this.toast.success('Updated', res.message);
      await this.loadAll();
    } catch (err: unknown) {
      const body = (err as { error?: { error?: string; blockingUsers?: BlockingUserInfo[] } })
        ?.error;
      if (body?.blockingUsers?.length) {
        await this.modal.alertBlocking(
          `Cannot Deactivate "${row.name}"`,
          body.error || 'Users are currently mapped to this city.',
          body.blockingUsers
        );
      } else {
        this.toast.error('Action Blocked', body?.error || 'Unable to update city status.');
      }
    }
  }

  async toggleLocation(row: LocationHubRecord): Promise<void> {
    const next = !row.isActive;
    try {
      const res = await this.api.toggleLocationStatus(row.id, next);
      this.toast.success('Updated', res.message);
      await this.loadAll();
    } catch (err: unknown) {
      const body = (err as { error?: { error?: string; blockingUsers?: BlockingUserInfo[] } })
        ?.error;
      if (body?.blockingUsers?.length) {
        await this.modal.alertBlocking(
          `Cannot Deactivate "${row.name}"`,
          body.error || 'Operation users are currently mapped to this location.',
          body.blockingUsers
        );
      } else {
        this.toast.error('Action Blocked', body?.error || 'Unable to update location status.');
      }
    }
  }

  async toggleState(row: StateRecord): Promise<void> {
    const next = !row.isActive;
    try {
      const res = await this.api.toggleStateStatus(row.id, next);
      this.toast.success('Updated', res.message);
      await this.loadAll();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Action blocked.';
      this.toast.error('Action Blocked', msg);
    }
  }
}

