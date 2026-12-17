import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ModalService } from '../../core/services/modal.service';
import { ToastService } from '../../core/services/toast.service';
import {
  LeadCityOption,
  LeadOpsStatus,
  LeadRecord,
  LeadSalesUserSummary,
  LeadVisibilityLookup,
} from '../../core/models/types';
import { DataTableComponent } from '../../shared/components/data-table/data-table.component';
import { TableCellDirective, TableColumn } from '../../shared/components/data-table/data-table.types';
import { GlobalFormComponent } from '../../shared/components/global-form/global-form.component';
import { FormFieldChangeEvent, GlobalFormField } from '../../shared/components/global-form/global-form.types';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { IconComponent } from '../../shared/components/icon/icon.component';

interface PendingOpsAction {
  lead: LeadRecord;
  action: 'rto_verify' | 'checker_approve' | 'reject';
}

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
          Lead Punch &amp; Visibility Explorer
        </h1>
        <p class="page-subtitle">
          B2B Lead Punch flow: <strong>Sales (TM → AM → RH)</strong> and <strong>City → Location → Operations (RTO → Checker)</strong>.
        </p>
      </div>
      @if (canPunchLead()) {
        <button type="button" class="btn btn-primary" (click)="openCreateLead()">
          <app-icon name="plus" [size]="16" />
          Punch Lead
        </button>
      }
    </div>

    <!-- Reusable Lookup Explorer -->
    <div class="card lookup-card">
      <div class="card-header">
        <div>
          <h3>Reusable Visibility Lookup Simulator</h3>
          <p class="sub-text">
            Select a Sales user &amp; punched City to trace Sales reporting managers (AM / RH) and Location-matched Operations (RTO → Checker).
          </p>
        </div>

        <div class="sim-controls">
          <select
            class="sales-select"
            [ngModel]="selectedSalesId()"
            (ngModelChange)="onSimulatorSalesChange($event)"
          >
            @for (su of salesUsers(); track su.id) {
              <option [ngValue]="su.id">
                {{ su.name }} ({{ su.roleName }} · {{ su.cityName || 'No City' }})
              </option>
            }
          </select>

          <select
            class="sales-select"
            [ngModel]="selectedLookupCityId()"
            (ngModelChange)="onSimulatorCityChange($event)"
          >
            @for (c of cities(); track c.id) {
              <option [ngValue]="c.id">
                City: {{ c.name }} ({{ c.locationName }})
              </option>
            }
          </select>
        </div>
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
              <span class="c-label">2. Sales Reporting Line</span>
              <strong>
                @if (lk.salesReportingChain.length > 0) {
                  {{ formatChain(lk.salesReportingChain) }}
                } @else {
                  Top Level
                }
              </strong>
              <small>Reporting managers see this lead</small>
            </div>
            <div class="chain-arrow">→</div>
            <div class="chain-step">
              <span class="c-label">3. Punched City</span>
              <strong>{{ lk.city?.name || 'None' }}</strong>
              <small>{{ lk.city?.stateName || '' }}</small>
            </div>
            <div class="chain-arrow">→</div>
            <div class="chain-step highlight">
              <span class="c-label">4. Linked Location Hub</span>
              <strong>{{ lk.location?.name || 'None' }}</strong>
              <small>Routes to RTO → Checker</small>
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
                    <small>{{ op.email }} · {{ op.role_name }} ({{ opStageHint(op.role_name) }})</small>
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
      emptyMessage="Sales users see their own and downline leads; Operations users see leads whose punched city links to their assigned location."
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
          <strong>{{ row.owner_name }} ({{ row.owner_role_name }})</strong>
          <div class="sub-line">{{ row.city_name || '—' }} → {{ row.location_name || '—' }}</div>
        </div>
      </ng-template>
      <ng-template appTableCell="ops_status" let-row="row">
        <div class="ops-status-cell">
          <app-status-badge
            [label]="row.ops_status"
            [tone]="opsTone(row.ops_status)"
            [dot]="true"
          />
          @if (row.rto_actor_name) {
            <div class="sub-line">RTO: {{ row.rto_actor_name }}</div>
          }
          @if (row.checker_actor_name) {
            <div class="sub-line">Checker: {{ row.checker_actor_name }}</div>
          }
        </div>
      </ng-template>
      <ng-template appTableCell="visibilityReason" let-row="row">
        <span class="reason-pill">{{ row.visibilityReason }}</span>
      </ng-template>
      <ng-template appTableCell="actions" let-row="row">
        <div class="actions-cell">
          @if (canRtoVerify(row)) {
            <button
              type="button"
              class="btn btn-primary btn-xs"
              (click)="openOpsAction(row, 'rto_verify')"
            >
              RTO Verify → Checker
            </button>
          }
          @if (canCheckerApprove(row)) {
            <button
              type="button"
              class="btn btn-primary btn-xs"
              (click)="openOpsAction(row, 'checker_approve')"
            >
              Checker Approve
            </button>
          }
          @if (canReject(row)) {
            <button
              type="button"
              class="btn btn-danger-soft btn-xs"
              (click)="openOpsAction(row, 'reject')"
            >
              Reject
            </button>
          }
          @if (canEditLead()) {
            <button
              type="button"
              class="btn btn-secondary btn-xs"
              (click)="openEditLead(row)"
            >
              <app-icon name="edit" [size]="13" />
              Edit
            </button>
          }
          @if (canDeleteLead()) {
            <button
              type="button"
              class="btn btn-danger-soft btn-xs"
              (click)="deleteLead(row)"
            >
              Delete
            </button>
          }
          @if (!canRtoVerify(row) && !canCheckerApprove(row) && !canReject(row) && !canEditLead() && !canDeleteLead()) {
            <span class="muted-act">—</span>
          }
        </div>
      </ng-template>
    </app-data-table>

    <!-- Punch / Edit Lead Modal -->
    <app-modal
      [open]="createOpen()"
      [title]="editingLead() ? 'Edit Lead ' + editingLead()!.lead_code : 'Punch New Lead'"
      subtitle="Select Sales Owner and Lead City. Lead will be visible to reporting AM/RH and Location-mapped RTO → Checker."
      size="md"
      (closed)="createOpen.set(false)"
    >
      <app-global-form
        #leadForm
        [fields]="leadFields()"
        [initialValue]="leadInitial()"
        [submitting]="saving()"
        [submitLabel]="editingLead() ? 'Update Lead' : 'Punch Lead'"
        (fieldChange)="onLeadFormFieldChange($event)"
        (submitted)="saveLead($event)"
        (cancelled)="createOpen.set(false)"
      />
    </app-modal>

    <!-- Ops Action Modal (RTO Verify / Checker Approve / Reject) -->
    <app-modal
      [open]="!!pendingOpsAction()"
      [title]="opsModalTitle()"
      [subtitle]="opsModalSubtitle()"
      size="sm"
      (closed)="pendingOpsAction.set(null)"
    >
      @if (pendingOpsAction(); as act) {
        <app-global-form
          [fields]="opsActionFields()"
          [initialValue]="{ remark: '' }"
          [submitting]="saving()"
          [submitLabel]="opsSubmitLabel()"
          (submitted)="submitOpsAction($event)"
          (cancelled)="pendingOpsAction.set(null)"
        />
      }
    </app-modal>
  `,
  styles: `
    .lookup-card { margin-bottom: 24px; }
    .sub-text { margin: 2px 0 0; font-size: 0.82rem; color: var(--text-muted); }

    .sim-controls {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }

    .sales-select {
      padding: 9px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border-strong);
      background: var(--bg-surface);
      font-size: 0.86rem;
      font-weight: 600;
      min-width: 240px;
    }

    .chain-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      margin-bottom: 20px;
    }
    .chain-step {
      flex: 1 1 170px;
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
      strong { font-size: 0.9rem; }
      small { font-size: 0.75rem; color: var(--text-muted); }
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
    .sub-line { font-size: 0.75rem; color: var(--text-muted); }
    .ops-status-cell {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 3px;
    }
    .reason-pill {
      font-size: 0.78rem;
      color: var(--text-secondary);
      background: var(--bg-subtle);
      padding: 4px 9px;
      border-radius: 8px;
      border: 1px solid var(--border);
      display: inline-block;
    }
    .actions-cell {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
      flex-wrap: wrap;
    }
    .muted-act {
      color: var(--text-muted);
      font-size: 0.8rem;
    }
  `,
})
export class LeadsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  readonly leadForm = viewChild<GlobalFormComponent>('leadForm');

  readonly leads = signal<LeadRecord[]>([]);
  readonly salesUsers = signal<LeadSalesUserSummary[]>([]);
  readonly assignableSalesUsers = signal<LeadSalesUserSummary[]>([]);
  readonly cities = signal<LeadCityOption[]>([]);

  readonly selectedSalesId = signal<number | null>(null);
  readonly selectedLookupCityId = signal<number | null>(null);
  readonly lookup = signal<LeadVisibilityLookup | null>(null);

  readonly loading = signal(false);
  readonly createOpen = signal(false);
  readonly editingLead = signal<LeadRecord | null>(null);
  readonly leadInitial = signal<Record<string, unknown>>({});
  readonly saving = signal(false);
  readonly pendingOpsAction = signal<PendingOpsAction | null>(null);

  readonly canPunchLead = computed(() => {
    const u = this.auth.currentUser();
    return Boolean(u && this.auth.hasPermission('Lead', 'Create') && (u.isAdmin || u.team === 'Sales'));
  });
  readonly canEditLead = computed(() => this.auth.hasPermission('Lead', 'Update'));
  readonly canDeleteLead = computed(() => this.auth.hasPermission('Lead', 'Delete'));

  readonly columns: TableColumn[] = [
    { key: 'lead_code', label: 'Code', sortable: true },
    { key: 'customer_name', label: 'Customer & Vehicle/Product', sortable: true },
    { key: 'amount', label: 'Amount', sortable: true },
    { key: 'owner_name', label: 'Sales Owner & Route' },
    { key: 'ops_status', label: 'Ops Pipeline' },
    { key: 'visibilityReason', label: 'Visibility Rule' },
    { key: 'actions', label: 'Ops Action', align: 'right' },
  ];

  readonly leadFields = computed<GlobalFormField[]>(() => [
    { key: 'customerName', label: 'Customer / Dealer Name', type: 'text', required: true },
    { key: 'customerPhone', label: 'Customer Phone', type: 'tel', required: true },
    { key: 'productName', label: 'Vehicle / Loan Product', type: 'text', required: true },
    { key: 'amount', label: 'Amount (INR)', type: 'number', required: true },
    {
      key: 'stage',
      label: 'Sales Stage',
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
      required: !this.editingLead(),
      disabled: () => Boolean(this.editingLead()),
      options: this.assignableSalesUsers().map((u) => ({
        label: `${u.name} (${u.roleName} · ${u.cityName || 'No City'})`,
        value: u.id,
      })),
      hidden: () => Boolean(this.editingLead()),
    },
    {
      key: 'cityId',
      label: 'Lead City',
      type: 'select',
      required: true,
      colSpan: 2,
      options: this.cities().map((c) => ({
        label: `${c.name} (${c.stateName} → ${c.locationName})`,
        value: c.id,
      })),
      hint: 'Defaults to the Sales Owner city; routes to the Location hub mapped to this city.',
    },
  ]);

  readonly opsModalTitle = computed(() => {
    const act = this.pendingOpsAction();
    if (!act) return '';
    if (act.action === 'rto_verify') return `RTO Verify Lead ${act.lead.lead_code}`;
    if (act.action === 'checker_approve') return `Checker Approve Lead ${act.lead.lead_code}`;
    return `Reject Lead ${act.lead.lead_code}`;
  });

  readonly opsModalSubtitle = computed(() => {
    const act = this.pendingOpsAction();
    if (!act) return '';
    if (act.action === 'rto_verify') {
      return `Verifies RTO/RC details for ${act.lead.city_name} and forwards lead subsequently to Checker.`;
    }
    if (act.action === 'checker_approve') {
      return `Completes Checker verification for ${act.lead.city_name} (${act.lead.location_name}).`;
    }
    return 'Provide a clear rejection reason for Sales & Operations records.';
  });

  readonly opsSubmitLabel = computed(() => {
    const act = this.pendingOpsAction();
    if (!act) return 'Confirm';
    if (act.action === 'rto_verify') return 'Verify & Send to Checker';
    if (act.action === 'checker_approve') return 'Approve Lead';
    return 'Confirm Rejection';
  });

  readonly opsActionFields = computed<GlobalFormField[]>(() => {
    const isReject = this.pendingOpsAction()?.action === 'reject';
    return [
      {
        key: 'remark',
        label: isReject ? 'Rejection Reason' : 'Verification Remark (Optional)',
        type: 'textarea',
        required: isReject,
        colSpan: 2,
        placeholder: isReject
          ? 'Explain why this lead is rejected...'
          : 'Optional verification note...',
      },
    ];
  });

  async ngOnInit(): Promise<void> {
    await this.loadLeads();
  }

  async loadLeads(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await this.api.getLeads();
      this.leads.set(res.leads);
      this.salesUsers.set(res.salesUsers);
      this.assignableSalesUsers.set(res.assignableSalesUsers);
      this.cities.set(res.cities);

      if (!this.selectedSalesId() && res.salesUsers.length > 0) {
        const tm1 = res.salesUsers.find((u) => u.email.startsWith('tm1')) || res.salesUsers[0];
        this.selectedSalesId.set(tm1.id);
        this.selectedLookupCityId.set(tm1.cityId || res.cities[0]?.id || null);
        await this.runLookup(tm1.id, this.selectedLookupCityId());
      }
    } finally {
      this.loading.set(false);
    }
  }

  async onSimulatorSalesChange(salesUserId: number | string): Promise<void> {
    const id = Number(salesUserId);
    if (!id) return;
    this.selectedSalesId.set(id);
    const su = this.salesUsers().find((u) => u.id === id);
    const defaultCityId = su?.cityId || this.selectedLookupCityId() || this.cities()[0]?.id || null;
    this.selectedLookupCityId.set(defaultCityId);
    await this.runLookup(id, defaultCityId);
  }

  async onSimulatorCityChange(cityId: number | string): Promise<void> {
    const cId = Number(cityId) || null;
    this.selectedLookupCityId.set(cId);
    const sId = this.selectedSalesId();
    if (sId) {
      await this.runLookup(sId, cId);
    }
  }

  async runLookup(salesUserId: number, cityId: number | null): Promise<void> {
    const res = await this.api.lookupLeadVisibility(salesUserId, cityId);
    this.lookup.set(res);
  }

  formatChain(chain: LeadVisibilityLookup['salesReportingChain']): string {
    return chain.map((m) => `${m.name.split(' ')[0]} (${m.roleName})`).join(' → ');
  }

  opStageHint(roleName: string): string {
    const lower = roleName.toLowerCase();
    if (lower.includes('checker')) return 'Step 2: Checker';
    if (lower.includes('rto') || lower.includes('pdd')) return 'Step 1: RTO';
    return 'Location Ops';
  }

  opsTone(status: LeadOpsStatus): 'warning' | 'info' | 'success' | 'danger' {
    switch (status) {
      case 'Pending RTO':
        return 'warning';
      case 'Pending Checker':
        return 'info';
      case 'Checker Approved':
        return 'success';
      case 'Rejected':
        return 'danger';
    }
  }

  canRtoVerify(lead: LeadRecord): boolean {
    if (lead.ops_status !== 'Pending RTO') return false;
    if (!this.auth.hasPermission('Lead', 'Update')) return false;
    const u = this.auth.currentUser();
    if (!u) return false;
    if (u.isAdmin) return true;
    const isChecker = u.roleName.toLowerCase().includes('checker');
    return u.team === 'Operation' && u.locationId === lead.location_id && !isChecker;
  }

  canCheckerApprove(lead: LeadRecord): boolean {
    if (lead.ops_status !== 'Pending Checker') return false;
    if (!this.auth.hasPermission('Lead', 'Update')) return false;
    const u = this.auth.currentUser();
    if (!u) return false;
    if (u.isAdmin) return true;
    const isChecker = u.roleName.toLowerCase().includes('checker');
    return u.team === 'Operation' && u.locationId === lead.location_id && isChecker;
  }

  canReject(lead: LeadRecord): boolean {
    return this.canRtoVerify(lead) || this.canCheckerApprove(lead);
  }

  openCreateLead(): void {
    this.editingLead.set(null);
    const currentUser = this.auth.currentUser();
    const assignable = this.assignableSalesUsers();
    const defaultOwner =
      assignable.find((u) => u.id === currentUser?.id) || assignable[0] || null;

    this.leadInitial.set({
      stage: 'New',
      amount: 750000,
      ownerUserId: defaultOwner?.id ?? null,
      cityId: defaultOwner?.cityId ?? currentUser?.cityId ?? this.cities()[0]?.id ?? null,
    });
    this.createOpen.set(true);
  }

  openEditLead(lead: LeadRecord): void {
    this.editingLead.set(lead);
    this.leadInitial.set({
      customerName: lead.customer_name,
      customerPhone: lead.customer_phone,
      productName: lead.product_name,
      amount: lead.amount,
      stage: lead.stage,
      ownerUserId: lead.owner_user_id,
      cityId: lead.city_id,
    });
    this.createOpen.set(true);
  }

  onLeadFormFieldChange(ev: FormFieldChangeEvent): void {
    if (ev.key === 'ownerUserId' && !this.editingLead()) {
      const ownerId = Number(ev.value);
      const owner = this.assignableSalesUsers().find((u) => u.id === ownerId);
      if (owner?.cityId) {
        this.leadForm()?.setFieldValue('cityId', owner.cityId);
      }
    }
  }

  async saveLead(val: Record<string, unknown>): Promise<void> {
    this.saving.set(true);
    try {
      const editing = this.editingLead();
      if (editing) {
        const res = await this.api.updateLead(editing.id, val);
        this.toast.success('Lead Updated', res.message);
      } else {
        const res = await this.api.createLead(val);
        this.toast.success('Lead Punched', res.message);
      }
      this.createOpen.set(false);
      await this.loadLeads();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Could not save lead.';
      this.toast.error('Failed', msg);
    } finally {
      this.saving.set(false);
    }
  }

  async deleteLead(lead: LeadRecord): Promise<void> {
    const confirmed = await this.modal.confirm({
      title: `Delete Lead ${lead.lead_code}?`,
      message: `This will permanently delete "${lead.customer_name}" (${lead.product_name}).`,
      confirmText: 'Delete Lead',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      const res = await this.api.deleteLead(lead.id);
      this.toast.success('Lead Deleted', res.message);
      await this.loadLeads();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Delete failed.';
      this.toast.error('Action Blocked', msg);
    }
  }

  openOpsAction(lead: LeadRecord, action: PendingOpsAction['action']): void {
    this.pendingOpsAction.set({ lead, action });
  }

  async submitOpsAction(val: Record<string, unknown>): Promise<void> {
    const act = this.pendingOpsAction();
    if (!act) return;
    this.saving.set(true);
    try {
      const res = await this.api.performLeadOpsAction(act.lead.id, {
        action: act.action,
        remark: String(val['remark'] || '').trim(),
      });
      this.toast.success('Ops Status Updated', res.message);
      this.pendingOpsAction.set(null);
      await this.loadLeads();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Action failed.';
      this.toast.error('Action Blocked', msg);
    } finally {
      this.saving.set(false);
    }
  }
}
