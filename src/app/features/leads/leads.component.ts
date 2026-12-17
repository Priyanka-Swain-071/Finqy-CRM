import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { LeadRecord, LeadVisibilityLookup } from '../../core/models/types';
import { DataTableComponent } from '../../shared/components/data-table/data-table.component';
import { TableCellDirective, TableColumn } from '../../shared/components/data-table/data-table.types';
import { GlobalFormComponent } from '../../shared/components/global-form/global-form.component';
import { GlobalFormField } from '../../shared/components/global-form/global-form.types';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { IconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-leads',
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
          <app-icon name="target" [size]="24" />
          Lead Visibility Rule &amp; Explorer
        </h1>
        <p class="page-subtitle">
          Reusable lookup: <strong>Sales User → City → Location → Operation Users</strong>. Switch personas in the top bar to see Location-based visibility live.
        </p>
      </div>
      <button type="button" class="btn btn-primary" (click)="openCreateLead()">
        <app-icon name="plus" [size]="16" />
        Add Demo Lead
      </button>
    </div>

    <!-- Reusable Lookup Explorer -->
    <div class="card lookup-card">
      <div class="card-header">
        <div>
          <h3>Reusable Visibility Lookup Simulator</h3>
          <p class="sub-text">
            Select any Sales user to trace which Operation users can see their leads.
          </p>
        </div>

        <select
          class="sales-select"
          [ngModel]="selectedSalesId()"
          (ngModelChange)="runLookup($event)"
        >
          @for (su of salesUsers(); track su.id) {
            <option [value]="su.id">
              {{ su.name }} ({{ su.roleName }} · {{ su.cityName || 'No City' }})
            </option>
          }
        </select>
      </div>

      @if (lookup(); as lk) {
        <div class="card-body">
          <div class="chain-strip">
            <div class="chain-step">
              <span class="c-label">1. Sales Owner</span>
              <strong>{{ lk.salesUser?.name }}</strong>
              <small>{{ lk.salesUser?.roleName }}</small>
            </div>
            <div class="chain-arrow">→</div>
            <div class="chain-step">
              <span class="c-label">2. Mapped City</span>
              <strong>{{ lk.city?.name || 'None' }}</strong>
              <small>{{ lk.city?.stateName || '' }}</small>
            </div>
            <div class="chain-arrow">→</div>
            <div class="chain-step highlight">
              <span class="c-label">3. Linked Location Hub</span>
              <strong>{{ lk.location?.name || 'None' }}</strong>
              <small>Decides Operation access</small>
            </div>
          </div>

          <div class="ops-split">
            <div class="ops-box visible-box">
              <div class="ops-head">
                <app-icon name="check-circle" [size]="17" />
                <span>Operation Users Who CAN See Leads ({{ lk.visibleOperationUsers.length }})</span>
              </div>
              @for (op of lk.visibleOperationUsers; track op.id) {
                <div class="op-row">
                  <div>
                    <strong>{{ op.name }}</strong>
                    <small>{{ op.email }} · {{ op.role_name }}</small>
                  </div>
                  <app-status-badge [label]="op.location_name" tone="success" [dot]="false" />
                </div>
              } @empty {
                <div class="empty-op">No active operation users mapped to this location.</div>
              }
            </div>

            <div class="ops-box hidden-box">
              <div class="ops-head">
                <app-icon name="lock" [size]="17" />
                <span>Operation Users HIDDEN From Leads ({{ lk.hiddenOperationUsers.length }})</span>
              </div>
              @for (op of lk.hiddenOperationUsers; track op.id) {
                <div class="op-row">
                  <div>
                    <strong>{{ op.name }}</strong>
                    <small>{{ op.role_name }} · {{ op.reason }}</small>
                  </div>
                  <app-status-badge [label]="op.location_name || 'None'" tone="danger" [dot]="false" />
                </div>
              } @empty {
                <div class="empty-op">No hidden operation users.</div>
              }
            </div>
          </div>
        </div>
      }
    </div>

    <!-- Leads Visible to Current Logged-in User -->
    <app-data-table
      [columns]="columns"
      [rows]="leads()"
      [loading]="loading()"
      searchPlaceholder="Search visible leads..."
      emptyTitle="No leads visible for your account"
      emptyMessage="Operation users only see leads whose sales owner's city links to their mapped location."
    >
      <ng-template appTableCell="lead_code" let-row="row">
        <code>{{ row.lead_code }}</code>
      </ng-template>
      <ng-template appTableCell="customer_name" let-row="row">
        <div>
          <strong>{{ row.customer_name }}</strong>
          <div class="sub-line">{{ row.customer_phone }} · {{ row.product_name }}</div>
        </div>
      </ng-template>
      <ng-template appTableCell="amount" let-row="row">
        <strong>₹{{ row.amount | number }}</strong>
      </ng-template>
      <ng-template appTableCell="owner_name" let-row="row">
        <div>
          <strong>{{ row.owner_name }}</strong>
          <div class="sub-line">{{ row.city_name }} → {{ row.location_name }}</div>
        </div>
      </ng-template>
      <ng-template appTableCell="stage" let-row="row">
        <app-status-badge [label]="row.stage" tone="primary" [dot]="false" />
      </ng-template>
      <ng-template appTableCell="visibilityReason" let-row="row">
        <span class="reason-pill">{{ row.visibilityReason }}</span>
      </ng-template>
    </app-data-table>

    <app-modal
      [open]="createOpen()"
      title="Create Demo Lead"
      subtitle="Assign a lead to a Sales user and test visibility across Operation Locations."
      size="md"
      (closed)="createOpen.set(false)"
    >
      <app-global-form
        [fields]="leadFields()"
        [initialValue]="{ stage: 'New', amount: 750000 }"
        [submitting]="saving()"
        submitLabel="Create Lead"
        (submitted)="createLead($event)"
        (cancelled)="createOpen.set(false)"
      />
    </app-modal>
  `,
  styles: `
    .lookup-card { margin-bottom: 24px; }
    .sub-text { margin: 2px 0 0; font-size: 0.82rem; color: var(--text-muted); }

    .sales-select {
      padding: 9px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border-strong);
      background: var(--bg-surface);
      font-size: 0.86rem;
      font-weight: 600;
      min-width: 260px;
    }

    .chain-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      margin-bottom: 20px;
    }
    .chain-step {
      flex: 1 1 180px;
      padding: 13px 16px;
      border-radius: 12px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 2px;

      &.highlight {
        background: var(--primary-soft);
        border-color: #c7d2fe;
      }
      strong { font-size: 0.95rem; }
      small { font-size: 0.77rem; color: var(--text-muted); }
    }
    .c-label {
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      color: var(--primary);
    }
    .chain-arrow {
      font-size: 1.2rem;
      font-weight: 800;
      color: var(--text-muted);
    }

    .ops-split {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }
    @media (max-width: 780px) {
      .ops-split { grid-template-columns: 1fr; }
    }

    .ops-box {
      border-radius: 12px;
      padding: 14px;
      border: 1px solid var(--border);
    }
    .visible-box {
      background: #f0fdf4;
      border-color: #bbf7d0;
      .ops-head { color: #047857; }
    }
    .hidden-box {
      background: #fef2f2;
      border-color: #fecaca;
      .ops-head { color: #b91c1c; }
    }
    .ops-head {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
      font-size: 0.84rem;
      margin-bottom: 10px;
    }
    .op-row {
      background: #ffffff;
      border-radius: 9px;
      padding: 9px 12px;
      margin-bottom: 7px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      border: 1px solid rgba(15, 23, 42, 0.06);

      strong { display: block; font-size: 0.84rem; }
      small { display: block; font-size: 0.74rem; color: var(--text-muted); }
    }
    .empty-op { font-size: 0.8rem; color: var(--text-muted); }
    .sub-line { font-size: 0.76rem; color: var(--text-muted); }
    .reason-pill {
      font-size: 0.78rem;
      color: var(--text-secondary);
      background: var(--bg-subtle);
      padding: 4px 9px;
      border-radius: 8px;
      border: 1px solid var(--border);
      display: inline-block;
    }
  `,
})
export class LeadsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly leads = signal<LeadRecord[]>([]);
  readonly salesUsers = signal<
    Array<{
      id: number;
      name: string;
      email: string;
      roleName: string;
      cityName: string | null;
      locationName: string | null;
      isActive: boolean;
    }>
  >([]);
  readonly selectedSalesId = signal<number | null>(null);
  readonly lookup = signal<LeadVisibilityLookup | null>(null);
  readonly loading = signal(false);
  readonly createOpen = signal(false);
  readonly saving = signal(false);

  readonly columns: TableColumn[] = [
    { key: 'lead_code', label: 'Code', sortable: true },
    { key: 'customer_name', label: 'Customer & Product', sortable: true },
    { key: 'amount', label: 'Amount', sortable: true },
    { key: 'owner_name', label: 'Sales Owner & Route' },
    { key: 'stage', label: 'Stage' },
    { key: 'visibilityReason', label: 'Why You Can See This Lead' },
  ];

  readonly leadFields = computed<GlobalFormField[]>(() => [
    { key: 'customerName', label: 'Customer Name', type: 'text', required: true },
    { key: 'customerPhone', label: 'Customer Phone', type: 'tel', required: true },
    { key: 'productName', label: 'Product / Loan Type', type: 'text', required: true },
    { key: 'amount', label: 'Amount (INR)', type: 'number', required: true },
    {
      key: 'stage',
      label: 'Stage',
      type: 'select',
      required: true,
      options: [
        { label: 'New', value: 'New' },
        { label: 'Docs Submitted', value: 'Docs Submitted' },
        { label: 'Verification', value: 'Verification' },
        { label: 'Credit Review', value: 'Credit Review' },
      ],
    },
    {
      key: 'ownerUserId',
      label: 'Sales Owner',
      type: 'select',
      required: true,
      options: this.salesUsers().map((u) => ({
        label: `${u.name} (${u.cityName || 'No City'})`,
        value: u.id,
      })),
    },
  ]);

  async ngOnInit(): Promise<void> {
    await this.loadLeads();
  }

  async loadLeads(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await this.api.getLeads();
      this.leads.set(res.leads);
      this.salesUsers.set(res.salesUsers);
      if (!this.selectedSalesId() && res.salesUsers.length > 0) {
        const tm1 = res.salesUsers.find((u) => u.email.startsWith('tm1')) || res.salesUsers[0];
        await this.runLookup(tm1.id);
      }
    } finally {
      this.loading.set(false);
    }
  }

  async runLookup(salesUserId: number | string): Promise<void> {
    const id = Number(salesUserId);
    if (!id) return;
    this.selectedSalesId.set(id);
    const res = await this.api.lookupLeadVisibility(id);
    this.lookup.set(res);
  }

  openCreateLead(): void {
    this.createOpen.set(true);
  }

  async createLead(val: Record<string, unknown>): Promise<void> {
    this.saving.set(true);
    try {
      const res = await this.api.createLead(val);
      this.toast.success('Lead Created', res.message);
      this.createOpen.set(false);
      await this.loadLeads();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Could not create lead.';
      this.toast.error('Failed', msg);
    } finally {
      this.saving.set(false);
    }
  }
}

