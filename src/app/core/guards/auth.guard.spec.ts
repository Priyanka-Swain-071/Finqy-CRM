import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { authGuard, adminGuard, permissionGuard, hrGuard, teamAccessGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

describe('Auth Guards', () => {
  let router: Router;
  let toastSpy: jasmine.SpyObj<ToastService>;
  let isLoggedInSig = signal(false);
  let isAdminSig = signal(false);
  let isHrSig = signal(false);
  let canViewTeamSig = signal(false);
  let hasPermissionSpy: jasmine.Spy;

  const dummyRoute = {} as ActivatedRouteSnapshot;
  const dummyState = {} as RouterStateSnapshot;

  beforeEach(() => {
    isLoggedInSig = signal(false);
    isAdminSig = signal(false);
    isHrSig = signal(false);
    canViewTeamSig = signal(false);
    hasPermissionSpy = jasmine.createSpy('hasPermission').and.returnValue(false);
    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['error', 'info', 'success', 'warning']);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isLoggedIn: isLoggedInSig,
            isAdmin: isAdminSig,
            isHr: isHrSig,
            canViewTeam: canViewTeamSig,
            hasPermission: hasPermissionSpy,
          },
        },
        { provide: ToastService, useValue: toastSpy },
      ],
    });

    router = TestBed.inject(Router);
  });

  it('authGuard should allow logged-in users and redirect guests to /login', () => {
    const guestResult = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(guestResult instanceof UrlTree).toBeTrue();
    expect(router.serializeUrl(guestResult as UrlTree)).toBe('/login');

    isLoggedInSig.set(true);
    const loggedInResult = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(loggedInResult).toBeTrue();
  });

  it('adminGuard should allow admins and block non-admins with error toast', () => {
    isLoggedInSig.set(true);
    isAdminSig.set(false);

    const blocked = TestBed.runInInjectionContext(() => adminGuard(dummyRoute, dummyState));
    expect(router.serializeUrl(blocked as UrlTree)).toBe('/dashboard');
    expect(toastSpy.error).toHaveBeenCalled();

    isAdminSig.set(true);
    const allowed = TestBed.runInInjectionContext(() => adminGuard(dummyRoute, dummyState));
    expect(allowed).toBeTrue();
  });

  it('permissionGuard should check module/action permission and redirect when missing', () => {
    isLoggedInSig.set(true);
    hasPermissionSpy.and.returnValue(false);

    const guard = permissionGuard('Roles', 'Update');
    const denied = TestBed.runInInjectionContext(() => guard(dummyRoute, dummyState));
    expect(hasPermissionSpy).toHaveBeenCalledWith('Roles', 'Update');
    expect(router.serializeUrl(denied as UrlTree)).toBe('/dashboard');
    expect(toastSpy.error).toHaveBeenCalled();

    hasPermissionSpy.and.returnValue(true);
    const allowed = TestBed.runInInjectionContext(() => guard(dummyRoute, dummyState));
    expect(allowed).toBeTrue();
  });

  it('hrGuard should allow HR or Admin and redirect others to /activation-requests', () => {
    isLoggedInSig.set(true);
    const denied = TestBed.runInInjectionContext(() => hrGuard(dummyRoute, dummyState));
    expect(router.serializeUrl(denied as UrlTree)).toBe('/activation-requests');

    isHrSig.set(true);
    const allowedHr = TestBed.runInInjectionContext(() => hrGuard(dummyRoute, dummyState));
    expect(allowedHr).toBeTrue();
  });

  it('teamAccessGuard should allow managers with downline and notify others', () => {
    isLoggedInSig.set(true);
    canViewTeamSig.set(false);

    const denied = TestBed.runInInjectionContext(() => teamAccessGuard(dummyRoute, dummyState));
    expect(router.serializeUrl(denied as UrlTree)).toBe('/dashboard');
    expect(toastSpy.info).toHaveBeenCalled();

    canViewTeamSig.set(true);
    const allowed = TestBed.runInInjectionContext(() => teamAccessGuard(dummyRoute, dummyState));
    expect(allowed).toBeTrue();
  });
});
