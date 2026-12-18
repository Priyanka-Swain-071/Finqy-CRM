import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { catchError, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { AuthService } from '../core/services/auth.service';
import { ApiService } from '../core/services/api.service';
import { ModalService } from '../core/services/modal.service';
import { ThemeService } from '../core/services/theme.service';
import { ToastService } from '../core/services/toast.service';
import { environment } from '../../environments/environment';
import { debouncedSignal } from '../core/utils/reactive.utils';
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
  imports: [AsyncPipe, RouterOutlet, RouterLink, RouterLinkActive, IconComponent, StatusBadgeComponent],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  private readonly api = inject(ApiService);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly mobileMenuOpen = signal(false);
  readonly personaMenuOpen = signal(false);
  readonly personaSearch = signal('');
  readonly debouncedPersonaSearch = debouncedSignal(this.personaSearch, 180);
  readonly notifOpen = signal(false);
  readonly demoAccounts = signal<DemoAccount[]>([]);

  private readonly notificationsRefresh$ = new BehaviorSubject<void>(undefined);
  readonly notifications$ = this.notificationsRefresh$.pipe(
    switchMap(() =>
      this.api.getNotifications$().pipe(
        tap((res) => this.auth.unreadNotifications.set(res.unreadCount)),
        map((res) => res.items),
        catchError(() => of([] as NotificationItem[]))
      )
    ),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  readonly canFetchPersonaAccounts = computed(() => {
    if (!environment.enablePersonaSwitcher) return false;
    const u = this.auth.currentUser();
    if (!u) return false;
    if (u.isAdmin || u.isHr) return true;
    return u.team === 'Sales' && u.roleLevel > 1;
  });

  readonly canShowPersonaSwitcher = computed(() => {
    const u = this.auth.currentUser();
    if (!u || !this.canFetchPersonaAccounts()) return false;
    if (u.isAdmin || u.isHr || u.roleName.trim().toUpperCase() === 'BH') return true;
    return this.demoAccounts().some((a) => a.id !== u.id && a.isActive);
  });

  readonly activeDemoAccounts = computed(() => {
    const active = this.demoAccounts().filter((a) => a.isActive);
    const q = this.debouncedPersonaSearch().trim().toLowerCase();
    if (!q) return active;
    return active.filter((a) =>
      `${a.name} ${a.email} ${a.roleName} ${a.team} ${a.cityName || ''} ${a.locationName || ''}`
        .toLowerCase()
        .includes(q)
    );
  });

  readonly workspaceNav = computed<NavItem[]>(() => {
    const items: NavItem[] = [{ label: 'Dashboard', route: '/dashboard', icon: 'dashboard' }];
    if (this.auth.canViewTeam() && this.auth.hasPermission('Team', 'View')) {
      items.push({ label: 'My Team', route: '/my-team', icon: 'network' });
    }
    if (this.auth.hasPermission('Lead', 'View')) {
      items.push({
        label: this.auth.canViewLeadVisibilityExplorer() ? 'Lead Visibility' : 'All Leads',
        route: '/leads',
        icon: 'target',
      });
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
    await this.loadDemoAccountsIfAllowed();
  }

  private async loadDemoAccountsIfAllowed(): Promise<void> {
    if (!this.canFetchPersonaAccounts()) {
      this.demoAccounts.set([]);
      return;
    }
    try {
      const demo = await this.auth.getDemoAccounts();
      this.demoAccounts.set(demo.accounts);
    } catch {
      this.demoAccounts.set([]);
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
    this.personaSearch.set('');
    this.notifOpen.set(false);
  }

  togglePersonaMenu(): void {
    this.notifOpen.set(false);
    const next = !this.personaMenuOpen();
    this.personaMenuOpen.set(next);
    if (next) {
      this.personaSearch.set('');
      this.auth
        .getDemoAccounts()
        .then((demo) => this.demoAccounts.set(demo.accounts))
        .catch(() => {});
    }
  }

  toggleNotifications(): void {
    this.personaMenuOpen.set(false);
    const next = !this.notifOpen();
    this.notifOpen.set(next);
    if (next) {
      this.loadNotifications();
    }
  }

  loadNotifications(): void {
    this.notificationsRefresh$.next();
  }

  async markAllRead(): Promise<void> {
    await this.api.markAllNotificationsRead();
    this.loadNotifications();
  }

  async openNotification(n: NotificationItem): Promise<void> {
    if (!n.isRead) {
      await this.api.markNotificationRead(n.id);
      this.loadNotifications();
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
      await this.loadDemoAccountsIfAllowed();
      this.loadNotifications();
      // Reload current route cleanly (bounce via a different route so Dashboard also refreshes)
      const url = this.router.url;
      const bounceUrl = url.startsWith('/dashboard') ? '/api-docs' : '/dashboard';
      await this.router.navigateByUrl(bounceUrl, { skipLocationChange: true });
      await this.router.navigateByUrl(url);
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Could not switch user.';
      this.toast.error('Switch Failed', msg);
    }
  }

  async logout(): Promise<void> {
    const user = this.auth.currentUser();
    const confirmed = await this.modal.confirm({
      title: 'Sign out of NexusAdmin?',
      message: user
        ? `You are currently signed in as ${user.name} (${user.roleName}). You will need to sign in again to access the workspace.`
        : 'You will need to sign in again to access the workspace.',
      confirmText: 'Sign Out',
      cancelText: 'Stay Signed In',
      variant: 'danger',
    });
    if (!confirmed) return;

    await this.auth.logout(true);
    this.toast.info('Signed Out', 'You have been logged out securely.');
  }
}
