import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ApiService } from '../../core/services/api.service';
import { DashboardSummary } from '../../core/models/types';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, IconComponent, StatusBadgeComponent],
  template: `
    <div class="dashboard animate-in">
      @if (auth.currentUser(); as user) {
        <div class="hero-banner">
          <div>
            <div class="eyebrow">Signed-in Workspace</div>
            <h1>Welcome, {{ user.name }}</h1>
            <p>
              Role: <strong>{{ user.roleName }}</strong> (Level {{ user.roleLevel }}) ·
              Team: <strong>{{ user.team }}</strong>
              @if (user.cityName) {
                · Mapped City: <strong>{{ user.cityName }}</strong>
              } @else if (user.locationName) {
                · Mapped Location: <strong>{{ user.locationName }}</strong>
              }
              @if (user.reportingToName) {
                · Reports to: <strong>{{ user.reportingToName }}</strong>
              }
            </p>
          </div>
          <div class="hero-actions">
            <a routerLink="/my-team" class="btn btn-secondary">
              <app-icon name="network" [size]="16" />
              View My Team
            </a>
            @if (auth.isAdmin()) {
              <a routerLink="/users" class="btn btn-primary">
                <app-icon name="users" [size]="16" />
                Manage Users
              </a>
            }
          </div>
        </div>
      }

      @if (stats(); as s) {
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-icon indigo"><app-icon name="users" [size]="22" /></div>
            <div class="kpi-data">
              <div class="kpi-label">Total Users</div>
              <div class="kpi-value">{{ s.totalUsers }}</div>
              <div class="kpi-sub">{{ s.activeUsers }} active · {{ s.inactiveUsers }} inactive</div>
            </div>
          </div>

          <div class="kpi-card">
            <div class="kpi-icon sky"><app-icon name="map-pin" [size]="22" /></div>
            <div class="kpi-data">
              <div class="kpi-label">Location Master</div>
              <div class="kpi-value">{{ s.totalCities }} Cities</div>
              <div class="kpi-sub">{{ s.totalStates }} states · {{ s.totalLocations }} hubs</div>
            </div>
          </div>

          <div class="kpi-card">
            <div class="kpi-icon emerald"><app-icon name="git-branch" [size]="22" /></div>
            <div class="kpi-data">
              <div class="kpi-label">Configured Roles</div>
              <div class="kpi-value">{{ s.totalRoles }}</div>
              <div class="kpi-sub">Data-driven hierarchy levels</div>
            </div>
          </div>

          <div class="kpi-card">
            <div class="kpi-icon amber"><app-icon name="shield-check" [size]="22" /></div>
            <div class="kpi-data">
              <div class="kpi-label">Pending Activations</div>
              <div class="kpi-value">{{ s.pendingActivations }}</div>
              <div class="kpi-sub">Awaiting HR verification</div>
            </div>
          </div>
        </div>
      }

      <div class="two-col">
        <div class="card">
          <div class="card-header">
            <div>
              <h3>Core Modules &amp; Quick Navigation</h3>
              <p class="sub-text">Jump directly into any feature area</p>
            </div>
          </div>
          <div class="card-body module-list">
            @if (auth.isAdmin()) {
              <a routerLink="/users" class="module-row">
                <div class="m-left">
                  <div class="m-dot indigo"></div>
                  <div>
                    <strong>User CRUD &amp; Search</strong>
                    <span>Create, edit, deactivate, search by name/email/phone, filter &amp; paginate</span>
                  </div>
                </div>
                <app-status-badge label="Admin Only" tone="primary" [dot]="false" />
              </a>

              <a routerLink="/locations" class="module-row">
                <div class="m-left">
                  <div class="m-dot sky"></div>
                  <div>
                    <strong>State · City · Location Masters</strong>
                    <span>Enforces mandatory location per city &amp; blocks deactivation if users mapped</span>
                  </div>
                </div>
                <app-status-badge label="Admin Only" tone="primary" [dot]="false" />
              </a>

              <a routerLink="/roles" class="module-row">
                <div class="m-left">
                  <div class="m-dot emerald"></div>
                  <div>
                    <strong>Role Master &amp; Hierarchy Insertion</strong>
                    <span>Insert roles between existing ones (e.g. RTO Zonal Head) with auto-levels</span>
                  </div>
                </div>
                <app-status-badge label="Admin Only" tone="primary" [dot]="false" />
              </a>
            }

            <a routerLink="/my-team" class="module-row">
              <div class="m-left">
                <div class="m-dot indigo"></div>
                <div>
                  <strong>My Team Downline Visibility</strong>
                  <span>Expandable tree + flat list + server-enforced downline ID scope</span>
                </div>
              </div>
              <app-status-badge label="Manager / Team" tone="info" [dot]="false" />
            </a>

            <a routerLink="/leads" class="module-row">
              <div class="m-left">
                <div class="m-dot sky"></div>
                <div>
                  <strong>Lead Visibility Explorer</strong>
                  <span>Reusable User → City → Location → Operation users lookup</span>
                </div>
              </div>
              <app-status-badge label="Sales & Ops" tone="info" [dot]="false" />
            </a>

            <a routerLink="/activation-requests" class="module-row">
              <div class="m-left">
                <div class="m-dot amber"></div>
                <div>
                  <strong>Portal ID Activation &amp; HR Queue</strong>
                  <span>Managers raise requests; HR approves/rejects with audit trail</span>
                </div>
              </div>
              <app-status-badge
                [label]="auth.isHr() ? 'HR Verifier' : 'Manager View'"
                [tone]="auth.isHr() ? 'success' : 'warning'"
                [dot]="false"
              />
            </a>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3>Global Architecture Highlights</h3>
              <p class="sub-text">Built with Angular 19 Signals &amp; MySQL 8 Backend</p>
            </div>
          </div>
          <div class="card-body checklist">
            <div class="check-row">
              <app-icon name="check-circle" [size]="18" />
              <span><strong>Global Form Component:</strong> Config-driven reactive forms with dynamic role-based fields &amp; inline validation.</span>
            </div>
            <div class="check-row">
              <app-icon name="check-circle" [size]="18" />
              <span><strong>Global Data Table:</strong> Reusable search, multi-filter toolbar, sorting, skeletons, and pagination.</span>
            </div>
            <div class="check-row">
              <app-icon name="check-circle" [size]="18" />
              <span><strong>Global Toast &amp; Modal Dialogs:</strong> Real-time success/error toasts and dependency-blocking alerts.</span>
            </div>
            <div class="check-row">
              <app-icon name="check-circle" [size]="18" />
              <span><strong>Server-Side Enforcement:</strong> Bcrypt password hashing, downline URL guard (HTTP 403), and HR-only verification.</span>
            </div>
            <div class="check-row">
              <app-icon name="check-circle" [size]="18" />
              <span><strong>Zero Hardcoded Role Names:</strong> All roles, teams, and hierarchy levels are computed purely from database records.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: `
    .dashboard {
      display: flex;
      flex-direction: column;
      gap: 24px;
    }

    .hero-banner {
      background:
        radial-gradient(circle at right top, rgba(99, 102, 241, 0.16), transparent 50%),
        linear-gradient(135deg, #ffffff 0%, #f8fafc 100%);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      padding: 24px 28px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
      box-shadow: var(--shadow-sm);

      h1 {
        font-size: 1.65rem;
        margin-top: 4px;
      }

      p {
        margin: 6px 0 0;
        color: var(--text-secondary);
        font-size: 0.92rem;
      }
    }

    .eyebrow {
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--primary);
    }

    .hero-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 16px;
    }

    @media (max-width: 1100px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 560px) {
      .kpi-grid { grid-template-columns: 1fr; }
    }

    .kpi-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      padding: 20px;
      display: flex;
      align-items: center;
      gap: 16px;
      box-shadow: var(--shadow-xs);
    }

    .kpi-icon {
      width: 48px;
      height: 48px;
      border-radius: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      &.indigo { background: #eef2ff; color: #4f46e5; }
      &.sky { background: #e0f2fe; color: #0284c7; }
      &.emerald { background: #ecfdf5; color: #059669; }
      &.amber { background: #fffbeb; color: #d97706; }
    }

    .kpi-label {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--text-muted);
    }

    .kpi-value {
      font-family: var(--font-display);
      font-size: 1.5rem;
      font-weight: 800;
      color: var(--text-main);
      line-height: 1.2;
      margin: 2px 0;
    }

    .kpi-sub {
      font-size: 0.78rem;
      color: var(--text-secondary);
    }

    .two-col {
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 20px;
    }

    @media (max-width: 960px) {
      .two-col { grid-template-columns: 1fr; }
    }

    .sub-text {
      margin: 2px 0 0;
      font-size: 0.82rem;
      color: var(--text-muted);
    }

    .module-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .module-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 13px 15px;
      border-radius: var(--radius-md);
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      text-decoration: none;
      color: inherit;
      transition: all 0.15s ease;

      &:hover {
        background: var(--primary-soft);
        border-color: #c7d2fe;
        transform: translateX(2px);
      }
    }

    .m-left {
      display: flex;
      align-items: center;
      gap: 12px;

      strong {
        display: block;
        font-size: 0.88rem;
        color: var(--text-main);
      }

      span {
        display: block;
        font-size: 0.78rem;
        color: var(--text-muted);
      }
    }

    .m-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      flex-shrink: 0;
      &.indigo { background: #4f46e5; }
      &.sky { background: #0ea5e9; }
      &.emerald { background: #10b981; }
      &.amber { background: #f59e0b; }
    }

    .checklist {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .check-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      font-size: 0.87rem;
      color: var(--text-secondary);
      line-height: 1.5;

      app-icon {
        color: var(--success);
        margin-top: 2px;
      }
    }
  `,
})
export class DashboardComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  readonly stats = signal<DashboardSummary | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      const res = await this.api.getDashboardSummary();
      this.stats.set(res.stats);
    } catch {
      // handled
    }
  }
}

