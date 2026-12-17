import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-api-docs',
  standalone: true,
  imports: [CommonModule, IconComponent, StatusBadgeComponent],
  templateUrl: './api-docs.component.html',
  styleUrl: './api-docs.component.scss',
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

