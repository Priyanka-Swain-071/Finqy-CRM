import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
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
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">
          <app-icon name="shield-check" [size]="24" />
          Portal ID Activation Requests
        </h1>
        <p class="page-subtitle">
          Managers request activation for inactive downline users. Only HR can approve or reject with an immutable audit trail.
        </p>
      </div>

      @if (!auth.isHr()) {
        <button
          type="button"
          class="btn btn-primary"
          (click)="openRaiseModal()"
          [disabled]="actionableEligibleUsers().length === 0"
          [title]="
            actionableEligibleUsers().length === 0
              ? 'No inactive downline users without a pending request'
              : 'Raise a new activation request'
          "
        >
          <app-icon name="plus" [size]="16" />
          Raise Activation Request
        </button>
      }
    </div>

    <!-- Tabs if user is HR or Manager -->
    <div class="tabs-wrap">
      <div class="tabs-bar">
        <button
          type="button"
          class="tab-btn"
          [class.active]="activeTab() === 'manager'"
          (click)="activeTab.set('manager')"
        >
          Manager Requests ({{ myRequests().length }})
        </button>
        @if (auth.isHr()) {
          <button
            type="button"
            class="tab-btn"
            [class.active]="activeTab() === 'hr'"
            (click)="activeTab.set('hr'); loadHrQueue()"
          >
            HR Verification Queue ({{ hrQueue().length }})
          </button>
        }
      </div>
    </div>

    @if (activeTab() === 'manager') {
      @if (eligibleUsers().length > 0) {
        <div class="card eligible-card">
          <div class="card-header">
            <div>
              <h3>Inactive Users in Your Downline</h3>
              <p class="sub-text">Raise a portal ID activation request for HR approval.</p>
            </div>
          </div>
          <div class="card-body eligible-grid">
            @for (u of eligibleUsers(); track u.id) {
              <div class="eligible-item">
                <div>
                  <strong>{{ u.name }}</strong>
                  <div class="u-sub">{{ u.roleName }} · {{ u.mappedLabel }} · {{ u.email }}</div>
                </div>
                @if (u.hasPendingRequest) {
                  <app-status-badge label="Pending HR" tone="warning" />
                } @else {
                  <button type="button" class="btn btn-primary btn-xs" (click)="openRaiseModal(u.id)">
                    Request Activation
                  </button>
                }
              </div>
            }
          </div>
        </div>
      }

      <app-data-table
        [columns]="managerColumns"
        [rows]="myRequests()"
        [loading]="loading()"
        searchPlaceholder="Search user or reason..."
        emptyTitle="No activation requests"
        emptyMessage="Requests raised for your downline appear here."
      >
        <ng-template appTableCell="targetUserName" let-row="row">
          <div>
            <strong>{{ row.targetUserName }}</strong>
            <div class="u-sub">{{ row.targetRoleName }} ({{ row.targetTeam }}) · {{ row.targetMappedLabel }}</div>
          </div>
        </ng-template>
        <ng-template appTableCell="raisedByName" let-row="row">
          <div>
            <strong>{{ row.raisedByName }}</strong>
            <div class="u-sub">{{ row.raisedAt }}</div>
          </div>
        </ng-template>
        <ng-template appTableCell="status" let-row="row">
          <app-status-badge
            [label]="row.status"
            [tone]="row.status === 'Approved' ? 'success' : row.status === 'Rejected' ? 'danger' : 'warning'"
          />
        </ng-template>
        <ng-template appTableCell="hrRemark" let-row="row">
          @if (row.hrRemark) {
            <div class="remark-box">
              <span>{{ row.hrRemark }}</span>
              @if (row.decidedByName) {
                <small>— {{ row.decidedByName }}</small>
              }
            </div>
          } @else {
            <span class="muted">Awaiting HR review</span>
          }
        </ng-template>
        <ng-template appTableCell="actions" let-row="row">
          <button type="button" class="btn btn-secondary btn-xs" (click)="viewingHistory.set(row)">
            <app-icon name="clock" [size]="13" />
            History ({{ row.auditTrail.length }})
          </button>
        </ng-template>
      </app-data-table>
    }

    @if (activeTab() === 'hr' && auth.isHr()) {
      <app-data-table
        [columns]="hrColumns"
        [rows]="hrQueue()"
        [loading]="loading()"
        [serverSide]="true"
        [totalItems]="hrQueue().length"
        [paginated]="false"
        [filters]="hrFilters"
        searchPlaceholder="Search user or raising manager..."
        emptyTitle="HR queue is clear"
        emptyMessage="No activation requests match your filters."
        (stateChange)="onHrFilterChange($event)"
      >
        <ng-template appTableCell="targetUserName" let-row="row">
          <div>
            <strong>{{ row.targetUserName }}</strong>
            <div class="u-sub">{{ row.targetRoleName }} · {{ row.targetTeam }} · {{ row.targetMappedLabel }}</div>
          </div>
        </ng-template>
        <ng-template appTableCell="raisedByName" let-row="row">
          <div>
            <strong>{{ row.raisedByName }}</strong>
            <div class="u-sub">{{ row.raisedAt }}</div>
          </div>
        </ng-template>
        <ng-template appTableCell="status" let-row="row">
          <app-status-badge
            [label]="row.status"
            [tone]="row.status === 'Approved' ? 'success' : row.status === 'Rejected' ? 'danger' : 'warning'"
          />
        </ng-template>
        <ng-template appTableCell="actions" let-row="row">
          <div class="actions-cell">
            @if (row.status === 'Pending') {
              <button
                type="button"
                class="btn btn-success btn-xs"
                (click)="openDecision(row, 'Approved')"
              >
                <app-icon name="check" [size]="13" /> Approve
              </button>
              <button
                type="button"
                class="btn btn-danger btn-xs"
                (click)="openDecision(row, 'Rejected')"
              >
                <app-icon name="x" [size]="13" /> Reject
              </button>
            }
            <button type="button" class="btn btn-secondary btn-xs" (click)="viewingHistory.set(row)">
              History
            </button>
          </div>
        </ng-template>
      </app-data-table>
    }

    <!-- Raise Request Modal -->
    <app-modal
      [open]="raiseOpen()"
      title="Raise Portal ID Activation Request"
      subtitle="Select an inactive user from your reporting downline and state the reason for HR verification."
      size="md"
      (closed)="raiseOpen.set(false)"
    >
      <app-global-form
        [fields]="raiseFields()"
        [initialValue]="raiseInitial()"
        [submitting]="saving()"
        submitLabel="Submit to HR"
        (submitted)="submitRaise($event)"
        (cancelled)="raiseOpen.set(false)"
      />
    </app-modal>

    <!-- HR Approve / Reject Modal -->
    <app-modal
      [open]="!!decidingReq()"
      [title]="decisionType() + ' Activation: ' + (decidingReq()?.targetUserName || '')"
      [subtitle]="
        decisionType() === 'Approved'
          ? 'Approving activates the portal ID immediately so the user can log in.'
          : 'Rejecting keeps the user inactive. A clear HR remark is mandatory.'
      "
      size="md"
      (closed)="decidingReq.set(null)"
    >
      <app-global-form
        [fields]="decisionFields()"
        [initialValue]="{ remark: '' }"
        [submitting]="saving()"
        [submitLabel]="decisionType() === 'Approved' ? 'Confirm Approval' : 'Confirm Rejection'"
        (submitted)="submitDecision($event)"
        (cancelled)="decidingReq.set(null)"
      />
    </app-modal>

    <!-- Immutable Audit Trail Modal -->
    <app-modal
      [open]="!!viewingHistory()"
      [title]="'Audit History — Request #' + (viewingHistory()?.id || '')"
      subtitle="Immutable record of who raised and acted on this request. No edits or deletes permitted."
      size="md"
      (closed)="viewingHistory.set(null)"
    >
      @if (viewingHistory(); as req) {
        <div class="timeline">
          @for (entry of req.auditTrail; track entry.id) {
            <div class="t-item">
              <div class="t-dot" [class]="'dot-' + entry.action.toLowerCase()"></div>
              <div class="t-content">
                <div class="t-top">
                  <strong>{{ entry.action }}</strong>
                  <span>{{ entry.actedAt }}</span>
                </div>
                <div class="t-actor">
                  By {{ entry.actorName }} ({{ entry.actorRoleName }} · {{ entry.actorEmail }})
                </div>
                @if (entry.remark) {
                  <div class="t-remark">"{{ entry.remark }}"</div>
                }
              </div>
            </div>
          }
        </div>
      }
    </app-modal>
  `,
  styles: `
    .tabs-wrap { margin-bottom: 18px; }
    .sub-text { margin: 2px 0 0; font-size: 0.82rem; color: var(--text-muted); }

    .eligible-card { margin-bottom: 20px; }
    .eligible-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 12px;
    }
    .eligible-item {
      padding: 12px 14px;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .u-sub { font-size: 0.76rem; color: var(--text-muted); }
    .remark-box {
      display: flex;
      flex-direction: column;
      font-size: 0.82rem;
      small { color: var(--text-muted); font-size: 0.74rem; }
    }
    .muted { color: var(--text-muted); font-size: 0.8rem; }
    .actions-cell { display: flex; justify-content: flex-end; gap: 6px; }

    .timeline {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding-left: 6px;
    }
    .t-item {
      display: flex;
      gap: 14px;
      align-items: flex-start;
    }
    .t-dot {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      margin-top: 5px;
      flex-shrink: 0;
      &.dot-raised { background: var(--primary); }
      &.dot-approved { background: var(--success); }
      &.dot-rejected { background: var(--danger); }
    }
    .t-content {
      flex: 1;
      padding: 10px 14px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .t-top {
      display: flex;
      justify-content: space-between;
      font-size: 0.82rem;
      span { color: var(--text-muted); font-size: 0.75rem; }
    }
    .t-actor { font-size: 0.8rem; color: var(--text-secondary); margin-top: 3px; }
    .t-remark {
      margin-top: 6px;
      font-size: 0.83rem;
      font-style: italic;
      color: var(--text-main);
    }
  `,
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
      label: this.decisionType() === 'Rejected' ? 'Rejection Remark (Mandatory)' : 'Approval Remark (Optional)',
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
      await this.loadHrQueue();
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

  async loadHrQueue(): Promise<void> {
    if (!this.auth.isHr()) return;
    this.loading.set(true);
    try {
      const res = await this.api.getHrQueue(this.hrQuery);
      this.hrQueue.set(res.items);
    } finally {
      this.loading.set(false);
    }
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
      this.toast.error('Blocked', msg);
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
      await Promise.all([this.loadHrQueue(), this.loadManagerData(), this.auth.refreshMe()]);
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Decision failed.';
      this.toast.error('Action Failed', msg);
    } finally {
      this.saving.set(false);
    }
  }
}
