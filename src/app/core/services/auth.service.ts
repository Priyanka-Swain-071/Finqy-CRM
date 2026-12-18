import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthUser, DemoAccount, PermissionAction } from '../models/types';

const TOKEN_KEY = 'nexus_admin_token';
const USER_KEY = 'nexus_admin_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiBase = environment.apiBaseUrl;

  private readonly _token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  private readonly _user = signal<AuthUser | null>(this.loadStoredUser());
  readonly unreadNotifications = signal<number>(0);

  readonly token = this._token.asReadonly();
  readonly currentUser = this._user.asReadonly();
  readonly isLoggedIn = computed(() => Boolean(this._token() && this._user()));
  readonly isAdmin = computed(() => Boolean(this._user()?.isAdmin));
  readonly isHr = computed(() => Boolean(this._user()?.isHr));
  readonly canViewTeam = computed(() => {
    const u = this._user();
    return Boolean(u && (u.isAdmin || u.roleLevel > 1));
  });
  readonly canViewLeadVisibilityExplorer = computed(() => Boolean(this._user()?.isAdmin));

  hasPermission(moduleName: string, action: PermissionAction): boolean {
    const user = this._user();
    if (!user) return false;
    if (user.isAdmin) return true;
    const actions = user.permissions?.[moduleName];
    return Array.isArray(actions) && actions.includes(action);
  }

  canAccessModule(moduleName: string): boolean {
    const user = this._user();
    if (!user) return false;
    if (user.isAdmin) return true;
    const actions = user.permissions?.[moduleName];
    return Array.isArray(actions) && actions.length > 0;
  }

  private loadStoredUser(): AuthUser | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  }

  async login(email: string, password: string): Promise<AuthUser> {
    const res = await firstValueFrom(
      this.http.post<{ token: string; user: AuthUser }>(`${this.apiBase}/auth/login`, { email, password })
    );
    localStorage.setItem(TOKEN_KEY, res.token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    this._token.set(res.token);
    this._user.set(res.user);
    await this.refreshMe();
    return res.user;
  }

  async refreshMe(): Promise<void> {
    if (!this._token()) return;
    try {
      const res = await firstValueFrom(
        this.http.get<{ user: AuthUser; unreadNotifications: number }>(`${this.apiBase}/auth/me`)
      );
      localStorage.setItem(USER_KEY, JSON.stringify(res.user));
      this._user.set(res.user);
      this.unreadNotifications.set(res.unreadNotifications);
    } catch {
      // Handled by interceptor if 401
    }
  }

  async getDemoAccounts(): Promise<{ defaultPassword: string; accounts: DemoAccount[] }> {
    return firstValueFrom(
      this.http.get<{ defaultPassword: string; accounts: DemoAccount[] }>(`${this.apiBase}/auth/demo-accounts`)
    );
  }

  logout(redirect = true): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this._token.set(null);
    this._user.set(null);
    this.unreadNotifications.set(0);
    if (redirect) {
      this.router.navigate(['/login']);
    }
  }
}

