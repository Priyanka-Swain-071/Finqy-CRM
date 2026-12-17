import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { ApiService } from '../core/services/api.service';
import { ToastService } from '../core/services/toast.service';
import { DemoAccount, NotificationItem } from '../core/models/types';
import { IconComponent, IconName } from '../shared/components/icon/icon.component';
import { StatusBadgeComponent } from '../shared/components/status-badge/status-badge.component';

interface NavItem {
  label: string;
  route: string;
  icon: IconName;
  badge?: string;
  adminOnly?: boolean;
}

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive, IconComponent, StatusBadgeComponent],
  template: `
    <div class="app-layout">
      @if (mobileMenuOpen()) {
        <div class="mobile-backdrop" (click)="mobileMenuOpen.set(false)"></div>
      }

      <!-- Sidebar -->
      <aside class="sidebar" [class.open]="mobileMenuOpen()">
        <div class="brand">
          <div class="brand-logo">
            <app-icon name="sparkles" [size]="20" />
          </div>
          <div>
            <div class="brand-name">NexusAdmin</div>
            <div class="brand-sub">Hierarchy & Access</div>
          </div>
        </div>

        <nav class="nav-scroll">
          <div class="nav-section-label">Workspace</div>
          @for (item of workspaceNav(); track item.route) {
            <a
              [routerLink]="item.route"
              routerLinkActive="active"
              class="nav-link"
              (click)="mobileMenuOpen.set(false)"
            >
              <app-icon [name]="item.icon" [size]="18" />
              <span>{{ item.label }}</span>
            </a>
          }

          @if (adminNav().length > 0) {
            <div class="nav-section-label">Administration</div>
            @for (item of adminNav(); track item.route) {
              <a
                [routerLink]="item.route"
                routerLinkActive="active"
                class="nav-link"
                (click)="mobileMenuOpen.set(false)"
              >
                <app-icon [name]="item.icon" [size]="18" />
                <span>{{ item.label }}</span>
              </a>
            }
          }

          <div class="nav-section-label">Documentation</div>
          <a
            routerLink="/api-docs"
            routerLinkActive="active"
            class="nav-link"
            (click)="mobileMenuOpen.set(false)"
          >
            <app-icon name="book-open" [size]="18" />
            <span>API & DB Schema</span>
          </a>
        </nav>

        @if (auth.currentUser(); as user) {
          <div class="sidebar-footer">
            <div class="user-pill">
              <div class="avatar">{{ initials(user.name) }}</div>
              <div class="user-info">
                <div class="user-name">{{ user.name }}</div>
                <div class="user-role">{{ user.roleName }} · {{ user.team }}</div>
              </div>
            </div>
            <button type="button" class="logout-btn" (click)="logout()" title="Sign out">
              <app-icon name="log-out" [size]="17" />
            </button>
          </div>
        }
      </aside>

      <!-- Main Column -->
      <div class="main-column">
        <header class="topbar">
          <div class="topbar-left">
            <button
              type="button"
              class="menu-toggle"
              (click)="mobileMenuOpen.set(!mobileMenuOpen())"
              aria-label="Toggle navigation"
            >
              <app-icon name="menu" [size]="20" />
            </button>

            @if (auth.currentUser(); as user) {
              <div class="context-pills">
                <app-status-badge [label]="user.roleName" tone="primary" [dot]="false" />
                @if (user.cityName) {
                  <app-status-badge [label]="'City: ' + user.cityName" tone="info" [dot]="false" />
                } @else if (user.locationName) {
                  <app-status-badge [label]="'Hub: ' + user.locationName" tone="info" [dot]="false" />
                }
                @if (user.isHr) {
                  <app-status-badge label="HR Verifier" tone="success" />
                }
              </div>
            }
          </div>

          <div class="topbar-right">
            <!-- Quick Persona Switcher for testing all roles easily -->
            <div class="dropdown-wrap">
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                (click)="togglePersonaMenu()"
              >
                <app-icon name="users" [size]="15" />
                <span>Switch Persona</span>
                <app-icon name="chevron-down" [size]="14" />
              </button>

              @if (personaMenuOpen()) {
                <div class="dropdown-panel persona-panel animate-in">
                  <div class="dropdown-head">
                    <span>Demo Persona Switcher</span>
                    <small>Password&#64;123</small>
                  </div>
                  <div class="dropdown-list">
                    @for (acc of activeDemoAccounts(); track acc.id) {
                      <button
                        type="button"
                        class="persona-item"
                        [class.current]="acc.id === auth.currentUser()?.id"
                        (click)="switchPersona(acc)"
                      >
                        <div>
                          <div class="p-name">{{ acc.name }}</div>
                          <div class="p-meta">
                            {{ acc.roleName }} · {{ acc.cityName || acc.locationName || acc.team }}
                          </div>
                        </div>
                        @if (acc.id === auth.currentUser()?.id) {
                          <app-status-badge label="Active" tone="success" />
                        }
                      </button>
                    }
                  </div>
                </div>
              }
            </div>

            <!-- Notifications Bell -->
            <div class="dropdown-wrap">
              <button
                type="button"
                class="icon-btn"
                (click)="toggleNotifications()"
                aria-label="Notifications"
              >
                <app-icon name="bell" [size]="19" />
                @if (auth.unreadNotifications() > 0) {
                  <span class="notif-badge">{{ auth.unreadNotifications() }}</span>
                }
              </button>

              @if (notifOpen()) {
                <div class="dropdown-panel notif-panel animate-in">
                  <div class="dropdown-head">
                    <span>Notifications</span>
                    <button
                      type="button"
                      class="link-btn"
                      (click)="markAllRead()"
                      [disabled]="notifications().length === 0"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div class="dropdown-list">
                    @if (notifications().length === 0) {
                      <div class="notif-empty">No notifications yet.</div>
                    } @else {
                      @for (n of notifications(); track n.id) {
                        <button
                          type="button"
                          class="notif-item"
                          [class.unread]="!n.isRead"
                          (click)="openNotification(n)"
                        >
                          <div class="notif-title">{{ n.title }}</div>
                          <div class="notif-msg">{{ n.message }}</div>
                          <div class="notif-time">{{ n.createdAt }}</div>
                        </button>
                      }
                    }
                  </div>
                </div>
              }
            </div>
          </div>
        </header>

        <main class="page-content" (click)="closeDropdowns()">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: `
    .app-layout {
      display: flex;
      min-height: 100vh;
    }

    .sidebar {
      width: 264px;
      flex-shrink: 0;
      background:
        radial-gradient(circle at top left, rgba(99, 102, 241, 0.22), transparent 45%),
        var(--sidebar-bg);
      color: #ffffff;
      display: flex;
      flex-direction: column;
      border-right: 1px solid var(--sidebar-border);
      position: sticky;
      top: 0;
      height: 100vh;
      z-index: 40;
      transition: transform 0.22s ease;
    }

    .brand {
      padding: 20px 20px 18px;
      display: flex;
      align-items: center;
      gap: 12px;
      border-bottom: 1px solid var(--sidebar-border);
    }

    .brand-logo {
      width: 38px;
      height: 38px;
      border-radius: 11px;
      background: linear-gradient(135deg, #6366f1 0%, #0ea5e9 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      box-shadow: 0 6px 16px rgba(99, 102, 241, 0.35);
    }

    .brand-name {
      font-family: var(--font-display);
      font-weight: 800;
      font-size: 1.08rem;
      letter-spacing: -0.02em;
    }

    .brand-sub {
      font-size: 0.72rem;
      color: var(--sidebar-text);
    }

    .nav-scroll {
      flex: 1;
      overflow-y: auto;
      padding: 16px 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .nav-section-label {
      padding: 12px 12px 6px;
      font-size: 0.68rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #64748b;
    }

    .nav-link {
      display: flex;
      align-items: center;
      gap: 11px;
      padding: 10px 13px;
      border-radius: 10px;
      color: var(--sidebar-text);
      text-decoration: none;
      font-weight: 500;
      font-size: 0.875rem;
      transition: all 0.15s ease;

      &:hover {
        background: rgba(255, 255, 255, 0.06);
        color: #f8fafc;
      }

      &.active {
        background: linear-gradient(135deg, rgba(79, 70, 229, 0.9), rgba(99, 102, 241, 0.85));
        color: #ffffff;
        font-weight: 600;
        box-shadow: 0 4px 12px rgba(79, 70, 229, 0.35);
      }
    }

    .sidebar-footer {
      padding: 14px;
      border-top: 1px solid var(--sidebar-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: rgba(15, 23, 42, 0.6);
    }

    .user-pill {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .avatar {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: linear-gradient(135deg, #4f46e5, #0ea5e9);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 0.8rem;
      flex-shrink: 0;
    }

    .user-info {
      min-width: 0;
    }

    .user-name {
      font-size: 0.83rem;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .user-role {
      font-size: 0.72rem;
      color: var(--sidebar-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .logout-btn {
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.1);
      color: #cbd5e1;
      width: 34px;
      height: 34px;
      border-radius: 9px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      &:hover {
        background: rgba(239, 68, 68, 0.2);
        color: #fecaca;
        border-color: rgba(239, 68, 68, 0.35);
      }
    }

    .main-column {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }

    .topbar {
      height: 64px;
      background: rgba(255, 255, 255, 0.9);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--border);
      padding: 0 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      position: sticky;
      top: 0;
      z-index: 30;
    }

    .topbar-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .menu-toggle {
      display: none;
      background: transparent;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 6px;
      color: var(--text-main);
      cursor: pointer;
    }

    .context-pills {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .topbar-right {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .dropdown-wrap {
      position: relative;
    }

    .icon-btn {
      position: relative;
      width: 38px;
      height: 38px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg-surface);
      color: var(--text-secondary);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;

      &:hover {
        background: var(--bg-subtle);
        color: var(--text-main);
      }
    }

    .notif-badge {
      position: absolute;
      top: -5px;
      right: -5px;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: var(--danger);
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 2px solid #ffffff;
    }

    .dropdown-panel {
      position: absolute;
      top: calc(100% + 10px);
      right: 0;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-lg);
      z-index: 60;
      overflow: hidden;
    }

    .persona-panel { width: 320px; }
    .notif-panel { width: 360px; }

    .dropdown-head {
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
      background: var(--bg-subtle);
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-weight: 700;
      font-size: 0.84rem;

      small {
        font-weight: 500;
        color: var(--text-muted);
      }
    }

    .link-btn {
      background: transparent;
      border: none;
      color: var(--primary);
      font-weight: 600;
      font-size: 0.78rem;
      cursor: pointer;
      &:disabled { opacity: 0.45; cursor: not-allowed; }
    }

    .dropdown-list {
      max-height: 340px;
      overflow-y: auto;
    }

    .persona-item,
    .notif-item {
      width: 100%;
      text-align: left;
      background: transparent;
      border: none;
      border-bottom: 1px solid var(--border);
      padding: 11px 16px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      transition: background 0.14s ease;

      &:hover { background: var(--bg-subtle); }
      &:last-child { border-bottom: none; }
    }

    .persona-item.current {
      background: var(--primary-soft);
    }

    .p-name {
      font-weight: 600;
      font-size: 0.84rem;
      color: var(--text-main);
    }

    .p-meta {
      font-size: 0.74rem;
      color: var(--text-muted);
    }

    .notif-item {
      flex-direction: column;
      align-items: flex-start;
      gap: 3px;

      &.unread {
        background: #f5f7ff;
      }
    }

    .notif-title {
      font-weight: 700;
      font-size: 0.82rem;
      color: var(--text-main);
    }

    .notif-msg {
      font-size: 0.78rem;
      color: var(--text-secondary);
      line-height: 1.4;
    }

    .notif-time {
      font-size: 0.7rem;
      color: var(--text-muted);
    }

    .notif-empty {
      padding: 28px 16px;
      text-align: center;
      color: var(--text-muted);
      font-size: 0.85rem;
    }

    .page-content {
      flex: 1;
      padding: 26px 28px 42px;
      max-width: 1440px;
      width: 100%;
      margin: 0 auto;
    }

    .mobile-backdrop {
      display: none;
    }

    @media (max-width: 960px) {
      .sidebar {
        position: fixed;
        left: 0;
        top: 0;
        transform: translateX(-100%);

        &.open {
          transform: translateX(0);
        }
      }

      .mobile-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.5);
        z-index: 35;
      }

      .menu-toggle {
        display: flex;
      }

      .page-content {
        padding: 18px 16px 32px;
      }
    }
  `,
})
export class ShellComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly mobileMenuOpen = signal(false);
  readonly personaMenuOpen = signal(false);
  readonly notifOpen = signal(false);
  readonly demoAccounts = signal<DemoAccount[]>([]);
  readonly notifications = signal<NotificationItem[]>([]);

  readonly activeDemoAccounts = computed(() => this.demoAccounts().filter((a) => a.isActive));

  readonly workspaceNav = computed<NavItem[]>(() => {
    const items: NavItem[] = [{ label: 'Dashboard', route: '/dashboard', icon: 'dashboard' }];
    if (this.auth.hasPermission('Team', 'View')) {
      items.push({ label: 'My Team', route: '/my-team', icon: 'network' });
    }
    if (this.auth.hasPermission('Lead', 'View')) {
      items.push({ label: 'Lead Visibility', route: '/leads', icon: 'target' });
    }
    if (this.auth.hasPermission('ActivationRequests', 'View')) {
      items.push({ label: 'Portal Activations', route: '/activation-requests', icon: 'shield-check' });
    }
    return items;
  });

  readonly adminNav = computed<NavItem[]>(() => {
    const items: NavItem[] = [];
    if (this.auth.hasPermission('Users', 'View')) {
      items.push({ label: 'User Management', route: '/users', icon: 'users' });
    }
    if (this.auth.hasPermission('Locations', 'View')) {
      items.push({ label: 'Location Master', route: '/locations', icon: 'map-pin' });
    }
    if (this.auth.hasPermission('Roles', 'View')) {
      items.push({ label: 'Roles & Hierarchy', route: '/roles', icon: 'git-branch' });
    }
    return items;
  });

  async ngOnInit(): Promise<void> {
    await this.auth.refreshMe();
    try {
      const demo = await this.auth.getDemoAccounts();
      this.demoAccounts.set(demo.accounts);
    } catch {
      // ignore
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

  closeDropdowns(): void {
    this.personaMenuOpen.set(false);
    this.notifOpen.set(false);
  }

  togglePersonaMenu(): void {
    this.notifOpen.set(false);
    this.personaMenuOpen.update((v) => !v);
  }

  async toggleNotifications(): Promise<void> {
    this.personaMenuOpen.set(false);
    const next = !this.notifOpen();
    this.notifOpen.set(next);
    if (next) {
      await this.loadNotifications();
    }
  }

  async loadNotifications(): Promise<void> {
    try {
      const res = await this.api.getNotifications();
      this.notifications.set(res.items);
      this.auth.unreadNotifications.set(res.unreadCount);
    } catch {
      // ignore
    }
  }

  async markAllRead(): Promise<void> {
    await this.api.markAllNotificationsRead();
    await this.loadNotifications();
  }

  async openNotification(n: NotificationItem): Promise<void> {
    if (!n.isRead) {
      await this.api.markNotificationRead(n.id);
      await this.loadNotifications();
    }
    this.notifOpen.set(false);
    if (n.relatedRequestId) {
      this.router.navigate(['/activation-requests']);
    }
  }

  async switchPersona(acc: DemoAccount): Promise<void> {
    this.personaMenuOpen.set(false);
    try {
      const user = await this.auth.login(acc.email, 'Password@123');
      this.toast.info('Switched Session', `Signed in as ${user.name} (${user.roleName})`);
      // Reload current route cleanly
      const url = this.router.url;
      await this.router.navigateByUrl('/dashboard', { skipLocationChange: true });
      await this.router.navigateByUrl(url);
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Could not switch user.';
      this.toast.error('Switch Failed', msg);
    }
  }

  logout(): void {
    this.auth.logout(true);
    this.toast.info('Signed Out', 'You have been logged out securely.');
  }
}
