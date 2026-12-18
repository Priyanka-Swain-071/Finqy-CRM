import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ThemeService } from './theme.service';
import { AuthService } from './auth.service';
import { AuthUser } from '../models/types';

describe('ThemeService', () => {
  let currentUserSig = signal<AuthUser | null>(null);
  let service: ThemeService;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    currentUserSig = signal<AuthUser | null>(null);

    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            currentUser: currentUserSig,
          },
        },
      ],
    });

    service = TestBed.inject(ThemeService);
    TestBed.flushEffects();
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('should default to light theme and apply data-theme attribute', () => {
    expect(service.theme()).toBe('light');
    expect(service.isDark()).toBeFalse();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('should toggle theme and persist preference per user independently', () => {
    // User 1 sets dark mode
    currentUserSig.set({ id: 1, name: 'Admin' } as AuthUser);
    TestBed.flushEffects();
    expect(service.theme()).toBe('light');

    service.toggle();
    expect(service.theme()).toBe('dark');
    expect(service.isDark()).toBeTrue();
    expect(localStorage.getItem('nexus_theme_user_1')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    // Switch to User 8 (should default to light without overwriting User 1)
    currentUserSig.set({ id: 8, name: 'Arjun' } as AuthUser);
    TestBed.flushEffects();
    expect(service.theme()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    // Switch back to User 1 (restores dark mode automatically)
    currentUserSig.set({ id: 1, name: 'Admin' } as AuthUser);
    TestBed.flushEffects();
    expect(service.theme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
