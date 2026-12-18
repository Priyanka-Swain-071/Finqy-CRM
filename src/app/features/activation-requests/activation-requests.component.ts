import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject } from 'rxjs';
import { catchError, finalize, switchMap } from 'rxjs/operators';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ActivationRequest } from '../../core/models/types';
import { DataTableComponent } from '../../shared/components/data-table/data-table.component';
import {
  TableCellDirective,
  TableColumn,
  TableFilterConfig,
  TableStateChange,
} from '../../shared/components/data-table/data-table.types';
import { GlobalFormComponent } from '../../shared/components/global-form/global-form.component';
import { GlobalFormField } from '../../shared/components/global-form/global-form.types';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { IconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-activation-requests',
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
  templateUrl: './activation-requests.component.html',
  styleUrl: './activation-requests.component.scss',
})
export class ActivationRequestsComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);

  readonly activeTab = signal<'manager' | 'hr'>('manager');
  readonly loading = signal(false);
  readonly saving = signal(false);

  readonly eligibleUsers = signal<
    Array<{
      id: number;
      name: string;
      email: string;
      phone: string;
      roleName: string;
      team: string;
      mappedLabel: string;
      hasPendingRequest: boolean;
    }>
  >([]);
  readonly myRequests = signal<ActivationRequest[]>([]);
  readonly hrQueue = signal<ActivationRequest[]>([]);

  readonly raiseOpen = signal(false);
  readonly raiseInitial = signal<Record<string, unknown>>({});

  readonly decidingReq = signal<ActivationRequest | null>(null);
  readonly decisionType = signal<'Approved' | 'Rejected'>('Approved');
  readonly viewingHistory = signal<ActivationRequest | null>(null);

  private hrQuery: Record<string, string | undefined> = {};
  private readonly hrQueueTrigger$ = new Subject<Record<string, string | undefined>>();

  constructor() {
    this.hrQueueTrigger$
      .pipe(
        switchMap((query) => {
          this.loading.set(true);
          return this.api.getHrQueue$(query).pipe(
            catchError(() => EMPTY),
            finalize(() => this.loading.set(false))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((res) => {
        this.hrQueue.set(res.items);
      });
  }

  readonly managerColumns: TableColumn[] = [
    { key: 'targetUserName', label: 'User', sortable: true },
    { key: 'raisedByName', label: 'Raised By & Date' },
    { key: 'reason', label: 'Reason' },
    { key: 'status', label: 'Status' },
    { key: 'hrRemark', label: 'HR Remark' },
    { key: 'actions', label: 'Audit', align: 'right' },
  ];

  readonly hrColumns: TableColumn[] = [
    { key: 'targetUserName', label: 'User', sortable: true },
    { key: 'raisedByName', label: 'Raised By & Date' },
    { key: 'reason', label: 'Reason' },
    { key: 'status', label: 'Status' },
    { key: 'hrRemark', label: 'HR Remark' },
    { key: 'actions', label: 'Verification', align: 'right' },
  ];

  readonly hrFilters: TableFilterConfig[] = [
    {
      key: 'status',
      label: 'Status',
      options: [
        { label: 'Pending', value: 'Pending' },
        { label: 'Approved', value: 'Approved' },
        { label: 'Rejected', value: 'Rejected' },
      ],
    },
    {
      key: 'team',
      label: 'Team',
      options: [
        { label: 'Sales', value: 'Sales' },
        { label: 'Operation', value: 'Operation' },
      ],
    },
    { key: 'dateFrom', label: 'From', type: 'date' },
    { key: 'dateTo', label: 'To', type: 'date' },
  ];

  readonly actionableEligibleUsers = computed(() =>
    this.eligibleUsers().filter((u) => !u.hasPendingRequest)
  );

  readonly raiseFields = computed<GlobalFormField[]>(() => [
    {
      key: 'targetUserId',
      label: 'Downline Inactive User',
      type: 'select',
      required: true,
      colSpan: 2,
      hint: 'Populated from inactive users in your reporting downline who do not already have a Pending request.',
      options: this.actionableEligibleUsers().map((u) => ({
        label: `${u.name} (${u.roleName} · ${u.mappedLabel})`,
        value: u.id,
      })),
    },
    {
      key: 'reason',
      label: 'Activation Reason',
      type: 'textarea',
      required: true,
      minLength: 5,
      colSpan: 2,
      placeholder: 'Explain onboarding / KYC verification status for HR...',
    },
  ]);

  readonly decisionFields = computed<GlobalFormField[]>(() => [
    {
      key: 'remark',
      label: this.decisionType() === 'Rejected' ? 'Rejection Remark' : 'Approval Remark (Optional)',
      type: 'textarea',
      required: this.decisionType() === 'Rejected',
      colSpan: 2,
      placeholder:
        this.decisionType() === 'Rejected'
          ? 'Explain why the portal ID cannot be activated yet...'
          : 'Optional verification note...',
    },
  ]);

  async ngOnInit(): Promise<void> {
    if (this.auth.isHr()) {
      this.activeTab.set('hr');
      this.loadHrQueue();
    }
    await this.loadManagerData();
  }

  async loadManagerData(): Promise<void> {
    this.loading.set(true);
    try {
      const [elig, reqs] = await Promise.all([
        this.api.getEligibleUsersForActivation(),
        this.api.getMyActivationRequests(),
      ]);
      this.eligibleUsers.set(elig.items);
      this.myRequests.set(reqs.items);
    } finally {
      this.loading.set(false);
    }
  }

  loadHrQueue(): void {
    if (!this.auth.isHr()) return;
    this.hrQueueTrigger$.next({ ...this.hrQuery });
  }

  onHrFilterChange(ev: TableStateChange): void {
    this.hrQuery = {
      search: ev.search || undefined,
      ...ev.filters,
    };
    this.loadHrQueue();
  }

  openRaiseModal(userId?: number): void {
    this.raiseInitial.set({ targetUserId: userId || null, reason: '' });
    this.raiseOpen.set(true);
  }

  async submitRaise(val: Record<string, unknown>): Promise<void> {
    this.saving.set(true);
    try {
      const res = await this.api.raiseActivationRequest({
        targetUserId: Number(val['targetUserId']),
        reason: String(val['reason']),
      });
      this.toast.success('Request Raised', res.message);
      this.raiseOpen.set(false);
      await this.loadManagerData();
      await this.auth.refreshMe();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Request failed.';
      this.toast.error('Request Blocked', msg);
    } finally {
      this.saving.set(false);
    }
  }

  openDecision(req: ActivationRequest, decision: 'Approved' | 'Rejected'): void {
    this.decidingReq.set(req);
    this.decisionType.set(decision);
  }

  async submitDecision(val: Record<string, unknown>): Promise<void> {
    const req = this.decidingReq();
    if (!req) return;
    this.saving.set(true);
    try {
      const res = await this.api.decideActivationRequest(req.id, {
        decision: this.decisionType(),
        remark: String(val['remark'] || ''),
      });
      this.toast.success(`Request ${this.decisionType()}`, res.message);
      this.decidingReq.set(null);
      await Promise.all([this.loadManagerData(), this.auth.refreshMe()]);
      this.loadHrQueue();
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Decision failed.';
      this.toast.error('Action Failed', msg);
    } finally {
      this.saving.set(false);
    }
  }
}
