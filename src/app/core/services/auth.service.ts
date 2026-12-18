import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthUser, DemoAccount, PermissionAction } from '../models/types';
import { SILENT_AUTH_CHECK } from '../interceptors/auth.interceptor';

const LEGACY_TOKEN_KEY = 'nexus_admin_token';
const LEGACY_USER_KEY = 'nexus_admin_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiBase = environment.apiBaseUrl;

  private readonly _user = signal<AuthUser | null>(null);
  private refreshInFlight: Promise<boolean> | null = null;
  readonly unreadNotifications = signal<number>(0);

  readonly currentUser = this._user.asReadonly();
  readonly isLoggedIn = computed(() => Boolean(this._user()));
  readonly isAdmin = computed(() => Boolean(this._user()?.isAdmin));
  readonly isHr = computed(() => Boolean(this._user()?.isHr));
  readonly canViewTeam = computed(() => {
    const u = this._user();
    return Boolean(u && (u.isAdmin || u.roleLevel > 1));
  });
  readonly canViewLeadVisibilityExplorer = computed(() => Boolean(this._user()?.isAdmin));

  constructor() {
    this.purgeLegacyStorage();
  }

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

  private purgeLegacyStorage(): void {
    try {
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      localStorage.removeItem(LEGACY_USER_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  async initializeSession(): Promise<void> {
    const silentContext = new HttpContext().set(SILENT_AUTH_CHECK, true);
    try {
      const res = await firstValueFrom(
        this.http.get<{ authenticated: boolean; user: AuthUser | null; unreadNotifications: number }>(
          `${this.apiBase}/auth/session`,
          {
            withCredentials: true,
            context: silentContext,
          }
        )
      );
      if (res.authenticated && res.user) {
        this._user.set(res.user);
        this.unreadNotifications.set(res.unreadNotifications);
      } else {
        this._user.set(null);
        this.unreadNotifications.set(0);
      }
    } catch {
      this._user.set(null);
      this.unreadNotifications.set(0);
    }
  }

  async login(email: string, password: string): Promise<AuthUser> {
    const res = await firstValueFrom(
      this.http.post<{ user: AuthUser }>(
        `${this.apiBase}/auth/login`,
        { email, password },
        { withCredentials: true }
      )
    );
    this._user.set(res.user);
    await this.refreshMe();
    return res.user;
  }

  async refreshMe(): Promise<void> {
    if (!this._user()) return;
    try {
      const res = await firstValueFrom(
        this.http.get<{ user: AuthUser; unreadNotifications: number }>(`${this.apiBase}/auth/me`, {
          withCredentials: true,
        })
      );
      this._user.set(res.user);
      this.unreadNotifications.set(res.unreadNotifications);
    } catch {
      // Handled by interceptor if 401
    }
  }

  async refreshSession(): Promise<boolean> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    this.refreshInFlight = firstValueFrom(
      this.http.post<{ user: AuthUser }>(`${this.apiBase}/auth/refresh`, {}, { withCredentials: true })
    )
      .then((res) => {
        this._user.set(res.user);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        this.refreshInFlight = null;
      });

    return this.refreshInFlight;
  }

  async getDemoAccounts(): Promise<{ defaultPassword: string; accounts: DemoAccount[] }> {
    return firstValueFrom(
      this.http.get<{ defaultPassword: string; accounts: DemoAccount[] }>(
        `${this.apiBase}/auth/demo-accounts`,
        { withCredentials: true }
      )
    );
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<{ message: string }> {
    return firstValueFrom(
      this.http.post<{ message: string }>(
        `${this.apiBase}/auth/change-password`,
        { currentPassword, newPassword },
        { withCredentials: true }
      )
    );
  }

  async forgotPassword(email: string): Promise<{ message: string; devResetToken?: string }> {
    return firstValueFrom(
      this.http.post<{ message: string; devResetToken?: string }>(
        `${this.apiBase}/auth/forgot-password`,
        { email },
        { withCredentials: true }
      )
    );
  }

  async resetPassword(email: string, token: string, newPassword: string): Promise<{ message: string }> {
    return firstValueFrom(
      this.http.post<{ message: string }>(
        `${this.apiBase}/auth/reset-password`,
        { email, token, newPassword },
        { withCredentials: true }
      )
    );
  }

  clearSession(redirect = true): void {
    this.purgeLegacyStorage();
    this._user.set(null);
    this.unreadNotifications.set(0);
    if (redirect) {
      this.router.navigate(['/login']);
    }
  }

  async logout(redirect = true): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post<{ message: string }>(`${this.apiBase}/auth/logout`, {}, { withCredentials: true })
      );
    } catch {
      // Always clear local session even if server request fails
    } finally {
      this.clearSession(redirect);
    }
  }
}
