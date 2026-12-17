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
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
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
