import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-api-docs',
  standalone: true,
  imports: [CommonModule, IconComponent, StatusBadgeComponent],
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">
          <app-icon name="book-open" [size]="24" />
          API Documentation &amp; Database Schema
        </h1>
        <p class="page-subtitle">
          MySQL 8.0 migrations (<code>server/migrations/001_initial.sql</code>), seed data (<code>server/seed.js</code>), and REST API contracts.
        </p>
      </div>
    </div>

    <div class="docs-grid">
      <div class="card">
        <div class="card-header">
          <h3>Database Tables &amp; Constraints</h3>
        </div>
        <div class="card-body schema-list">
          @for (t of tables; track t.name) {
            <div class="schema-card">
              <div class="schema-name">{{ t.name }}</div>
              <p>{{ t.summary }}</p>
              <code>{{ t.columns }}</code>
            </div>
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>REST API Endpoints</h3>
        </div>
        <div class="card-body ep-list">
          @for (ep of endpoints; track ep.path + ep.method) {
            <div class="ep-row">
              <div class="ep-top">
                <app-status-badge
                  [label]="ep.method"
                  [tone]="ep.method === 'GET' ? 'info' : ep.method === 'POST' ? 'success' : 'warning'"
                  [dot]="false"
                />
                <code>{{ ep.path }}</code>
                <span class="auth-tag">{{ ep.auth }}</span>
              </div>
              <div class="ep-desc">{{ ep.desc }}</div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    .docs-grid {
      display: grid;
      grid-template-columns: 1fr 1.25fr;
      gap: 20px;
    }
    @media (max-width: 960px) {
      .docs-grid { grid-template-columns: 1fr; }
    }
    .schema-list, .ep-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .schema-card, .ep-row {
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
    }
    .schema-name { font-weight: 700; font-size: 0.92rem; color: var(--primary); }
    .schema-card p { margin: 4px 0 6px; font-size: 0.82rem; color: var(--text-secondary); }
    code {
      font-family: var(--font-mono);
      font-size: 0.76rem;
      color: var(--text-main);
    }
    .ep-top {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .auth-tag {
      margin-left: auto;
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--text-muted);
    }
    .ep-desc {
      margin-top: 6px;
      font-size: 0.82rem;
      color: var(--text-secondary);
    }
  `,
})
export class ApiDocsComponent {
  readonly tables = [
    {
      name: 'states, locations, cities',
      summary: 'Unique state names, unique location hubs, and cities unique per state with mandatory location_id FK.',
      columns: 'states(id, name, code, is_active) · locations(id, name, is_active) · cities(id, name, state_id, location_id, is_active)',
    },
    {
      name: 'roles',
      summary: 'Data-driven roles with team (Sales|Operation|System), self-referential reports_to_role_id, auto-computed level, and capability flags.',
      columns: 'id, name, team, reports_to_role_id, level, is_admin, is_hr, is_active',
    },
    {
      name: 'users',
      summary: 'Bcrypt-hashed passwords, unique email/phone, parent-role validated reporting_to_id, Sales->city_id / Operation->location_id.',
      columns: 'id, name, email, phone, password_hash, role_id, reporting_to_id, city_id, location_id, is_active',
    },
    {
      name: 'leads',
      summary: 'Sales-owned leads resolved to Operation hubs via owner -> city -> location.',
      columns: 'id, lead_code, customer_name, product_name, amount, stage, owner_user_id',
    },
    {
      name: 'portal_activation_requests & activation_request_audit_logs',
      summary: 'Manager activation requests + immutable audit trail (RAISED / APPROVED / REJECTED) + notifications.',
      columns: 'request_id, target_user_id, raised_by_user_id, reason, status, decided_by_user_id, hr_remark',
    },
  ];

  readonly endpoints = [
    { method: 'POST', path: '/api/auth/login', auth: 'Public', desc: 'Authenticates active users via bcrypt and returns JWT.' },
    { method: 'GET', path: '/api/users', auth: 'Admin', desc: 'Search (name/email/phone), filter (team/role/city/location/status), paginated.' },
    { method: 'POST', path: '/api/users', auth: 'Admin', desc: 'Creates user; validates unique email/phone, team mapping, and parent-role manager.' },
    { method: 'PATCH', path: '/api/users/:id/status', auth: 'Admin', desc: 'Deactivates/activates user without breaking leads or reporting lines.' },
    { method: 'PATCH', path: '/api/locations/cities/:id/status', auth: 'Admin', desc: 'Blocks deactivation if users are mapped and returns blockingUsers.' },
    { method: 'PATCH', path: '/api/locations/hubs/:id/status', auth: 'Admin', desc: 'Blocks deactivation if operation users are mapped and returns blockingUsers.' },
    { method: 'POST', path: '/api/roles', auth: 'Admin', desc: 'Creates/inserts role anywhere in chain, shifts levels automatically, enforces manager reassignment if needed.' },
    { method: 'PUT', path: '/api/roles/:id', auth: 'Admin', desc: 'Updates role & parent; enforces manager reassignment to prevent broken reporting lines.' },
    { method: 'GET', path: '/api/team/my-team', auth: 'Auth', desc: 'Returns expandable downline tree, flat list, filters, and role headcounts.' },
    { method: 'GET', path: '/api/team/users/:id', auth: 'Auth', desc: 'Server-enforced downline scope check (HTTP 403 if outside caller downline).' },
    { method: 'GET', path: '/api/leads/visibility-lookup/:salesUserId', auth: 'Auth', desc: 'Reusable Sales user -> City -> Location -> Operation users lookup.' },
    { method: 'POST', path: '/api/activation-requests', auth: 'Manager', desc: 'Raises request for inactive downline user; blocks duplicate Pending; notifies HR.' },
    { method: 'GET', path: '/api/activation-requests/hr-queue', auth: 'HR Only', desc: 'HR queue with filters for status, team, and date range.' },
    { method: 'POST', path: '/api/activation-requests/:id/decide', auth: 'HR Only', desc: 'Approve or Reject (remark mandatory on reject), activates user on approval, logs audit entry, notifies manager.' },
  ];
}

