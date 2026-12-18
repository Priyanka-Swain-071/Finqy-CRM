import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, finalize, switchMap } from 'rxjs/operators';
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
import {
  CustomSelectComponent,
  CustomSelectOption,
} from '../../shared/components/custom-select/custom-select.component';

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
    CustomSelectComponent,
  ],
  templateUrl: './leads.component.html',
  styleUrl: './leads.component.scss',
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
  readonly lookupLoading = signal(false);

  readonly salesSelectOptions = computed<CustomSelectOption[]>(() =>
    this.salesUsers().map((su) => ({
      label: `${su.name} (${su.roleName} · ${su.cityName || 'No City'})`,
      value: su.id,
    }))
  );

  readonly citySelectOptions = computed<CustomSelectOption[]>(() =>
    this.cities().map((c) => ({
      label: `City: ${c.name} (${c.locationName})`,
      value: c.id,
    }))
  );

  private readonly lookupTrigger$ = new Subject<{ salesUserId: number; cityId: number | null }>();

  constructor() {
    this.lookupTrigger$
      .pipe(
        debounceTime(180),
        distinctUntilChanged(
          (a, b) => a.salesUserId === b.salesUserId && a.cityId === b.cityId
        ),
        switchMap(({ salesUserId, cityId }) =>
          this.api.lookupLeadVisibility$(salesUserId, cityId).pipe(
            catchError(() => EMPTY),
            finalize(() => this.lookupLoading.set(false))
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((res) => {
        this.lookup.set(res);
      });
  }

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
    {
      key: 'customerName',
      label: 'Customer / Dealer Name',
      type: 'text',
      required: true,
      placeholder: 'e.g. Ramesh Gupta',
    },
    {
      key: 'customerPhone',
      label: 'Customer Mobile Number',
      type: 'tel',
      required: true,
      minLength: 10,
      maxLength: 10,
      pattern: /^\d{10}$/,
      patternMessage: 'Mobile number must be 10 digits (numbers only).',
      placeholder: '10-digit mobile number',
    },
    {
      key: 'vehicleNumber',
      label: 'Vehicle Number',
      type: 'text',
      required: true,
      placeholder: 'e.g. MH01AB1234',
      pattern: /^[A-Za-z0-9\s-]{4,20}$/,
      patternMessage: 'Enter a valid vehicle registration number (4–20 alphanumeric characters).',
      hint: 'Must be unique across all leads.',
    },
    {
      key: 'productName',
      label: 'Vehicle / Loan Product',
      type: 'text',
      required: true,
      placeholder: 'e.g. Commercial Fleet Loan',
    },
    {
      key: 'amount',
      label: 'Amount (INR)',
      type: 'number',
      required: true,
      placeholder: 'e.g. 750000',
    },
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

  async loadLeads(showFeedback = false): Promise<void> {
    this.loading.set(true);
    try {
      const [res] = await Promise.all([
        this.api.getLeads(),
        showFeedback ? new Promise((r) => setTimeout(r, 300)) : Promise.resolve(),
      ]);
      this.leads.set(res.leads);
      this.salesUsers.set(res.salesUsers);
      this.assignableSalesUsers.set(res.assignableSalesUsers);
      this.cities.set(res.cities);

      if (this.auth.canViewLeadVisibilityExplorer() && !this.selectedSalesId() && res.salesUsers.length > 0) {
        const tm1 = res.salesUsers.find((u) => u.email.startsWith('tm1')) || res.salesUsers[0];
        this.selectedSalesId.set(tm1.id);
        this.selectedLookupCityId.set(tm1.cityId || res.cities[0]?.id || null);
        this.runLookup(tm1.id, this.selectedLookupCityId());
      }
    } finally {
      this.loading.set(false);
    }
  }

  onSimulatorSalesChange(salesUserId: number | string): void {
    const id = Number(salesUserId);
    if (!id) return;
    this.selectedSalesId.set(id);
    const su = this.salesUsers().find((u) => u.id === id);
    const defaultCityId = su?.cityId || this.selectedLookupCityId() || this.cities()[0]?.id || null;
    this.selectedLookupCityId.set(defaultCityId);
    this.runLookup(id, defaultCityId);
  }

  onSimulatorCityChange(cityId: number | string): void {
    const cId = Number(cityId) || null;
    this.selectedLookupCityId.set(cId);
    const sId = this.selectedSalesId();
    if (sId) {
      this.runLookup(sId, cId);
    }
  }

  runLookup(salesUserId: number, cityId: number | null): void {
    this.lookupLoading.set(true);
    this.lookupTrigger$.next({ salesUserId, cityId });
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
      vehicleNumber: lead.vehicle_number || '',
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
      const httpErr = err as { status?: number; error?: { error?: string } };
      const msg = httpErr?.error?.error || 'Could not save lead.';
      this.toast.error(httpErr?.status === 409 ? 'Duplicate Vehicle Number' : 'Save Failed', msg);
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
