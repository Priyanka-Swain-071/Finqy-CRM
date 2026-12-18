import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';

export type ThemeMode = 'light' | 'dark';

const GUEST_THEME_KEY = 'nexus_theme_guest';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly auth = inject(AuthService);

  private readonly _theme = signal<ThemeMode>('light');
  readonly theme = this._theme.asReadonly();
  readonly isDark = computed(() => this._theme() === 'dark');
  private themeSwitchFrame: number | null = null;

  constructor() {
    effect(() => {
      const user = this.auth.currentUser();
      const stored = this.readThemeForUser(user?.id ?? null);
      this._theme.set(stored);
      this.applyToDocument(stored);
    });
  }

  setTheme(mode: ThemeMode): void {
    const userId = this.auth.currentUser()?.id ?? null;
    this.saveThemeForUser(userId, mode);
    this._theme.set(mode);
    this.applyToDocument(mode);
  }

  toggle(): void {
    this.setTheme(this._theme() === 'dark' ? 'light' : 'dark');
  }

  private storageKey(userId: number | null): string {
    return userId !== null ? `nexus_theme_user_${userId}` : GUEST_THEME_KEY;
  }

  private readThemeForUser(userId: number | null): ThemeMode {
    try {
      const val = localStorage.getItem(this.storageKey(userId));
      return val === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  }

  private saveThemeForUser(userId: number | null, mode: ThemeMode): void {
    try {
      localStorage.setItem(this.storageKey(userId), mode);
    } catch {
    }
  }

  private applyToDocument(mode: ThemeMode): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.add('theme-switching');
    root.setAttribute('data-theme', mode);
    void root.offsetHeight;
    if (this.themeSwitchFrame !== null) {
      cancelAnimationFrame(this.themeSwitchFrame);
    }
    this.themeSwitchFrame = requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
      this.themeSwitchFrame = null;
    });
  }
}
