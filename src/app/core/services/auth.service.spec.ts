import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { AuthUser } from '../models/types';

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 1,
    name: 'Test User',
    email: 'test@company.com',
    phone: '9800000001',
    roleId: 2,
    roleName: 'Area Manager',
    team: 'Sales',
    roleLevel: 2,
    reportsToRoleId: 1,
    reportingToId: 10,
    reportingToName: 'Regional Head',
    cityId: 1,
    cityName: 'Mumbai',
    locationId: 1,
    locationName: 'West Hub',
    isActive: true,
    isAdmin: false,
    isHr: false,
    permissions: {
      Lead: ['View', 'Create'],
      Team: ['View'],
    },
    ...overrides,
  };
}

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let routerSpy: jasmine.SpyObj<Router>;

  beforeEach(() => {
    localStorage.clear();
    routerSpy = jasmine.createSpyObj<Router>('Router', ['navigate']);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: routerSpy },
      ],
    });

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('should start logged out and purge any legacy localStorage auth keys', () => {
    localStorage.setItem('nexus_admin_token', 'legacy-jwt');
    localStorage.setItem('nexus_admin_user', JSON.stringify(makeUser()));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: routerSpy },
      ],
    });
    const fresh = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);

    expect(fresh.isLoggedIn()).toBeFalse();
    expect(fresh.currentUser()).toBeNull();
    expect(fresh.isAdmin()).toBeFalse();
    expect(fresh.isHr()).toBeFalse();
    expect(fresh.canViewTeam()).toBeFalse();
    expect(localStorage.getItem('nexus_admin_token')).toBeNull();
    expect(localStorage.getItem('nexus_admin_user')).toBeNull();
  });

  it('should restore session via /api/auth/session on initializeSession', async () => {
    const admin = makeUser({ isAdmin: true, roleLevel: 1 });
    const initPromise = service.initializeSession();

    const sessionReq = httpMock.expectOne('/api/auth/session');
    expect(sessionReq.request.withCredentials).toBeTrue();
    sessionReq.flush({ authenticated: true, user: admin, unreadNotifications: 4 });

    await initPromise;

    expect(service.isLoggedIn()).toBeTrue();
    expect(service.isAdmin()).toBeTrue();
    expect(service.canViewTeam()).toBeTrue();
    expect(service.canViewLeadVisibilityExplorer()).toBeTrue();
    expect(service.unreadNotifications()).toBe(4);
  });

  it('should stay logged out silently when /api/auth/session reports unauthenticated', async () => {
    const initPromise = service.initializeSession();

    const sessionReq = httpMock.expectOne('/api/auth/session');
    expect(sessionReq.request.withCredentials).toBeTrue();
    sessionReq.flush({ authenticated: false, user: null, unreadNotifications: 0 });

    await initPromise;

    expect(service.isLoggedIn()).toBeFalse();
    expect(service.currentUser()).toBeNull();
    expect(service.unreadNotifications()).toBe(0);
  });

  it('should log in via HttpOnly cookies without writing to localStorage and refresh /api/auth/me', async () => {
    const user = makeUser({ isHr: true });
    const loginPromise = service.login('hr@company.com', 'Password@123');

    const loginReq = httpMock.expectOne('/api/auth/login');
    expect(loginReq.request.method).toBe('POST');
    expect(loginReq.request.withCredentials).toBeTrue();
    expect(loginReq.request.body).toEqual({ email: 'hr@company.com', password: 'Password@123' });
    loginReq.flush({ user });

    await Promise.resolve();

    const meReq = httpMock.expectOne('/api/auth/me');
    expect(meReq.request.method).toBe('GET');
    expect(meReq.request.withCredentials).toBeTrue();
    meReq.flush({ user: { ...user, name: 'Refreshed User' }, unreadNotifications: 3 });

    const returned = await loginPromise;
    expect(returned.email).toBe('test@company.com');
    expect(service.currentUser()?.name).toBe('Refreshed User');
    expect(service.unreadNotifications()).toBe(3);
    expect(localStorage.getItem('nexus_admin_token')).toBeNull();
    expect(localStorage.getItem('nexus_admin_user')).toBeNull();
  });

  it('should evaluate module permissions for regular users and admins', async () => {
    const regularUser = makeUser({
      isAdmin: false,
      permissions: { Lead: ['View', 'Update'], Team: [] },
    });
    const loginPromise = service.login('user@company.com', 'Password@123');
    httpMock.expectOne('/api/auth/login').flush({ user: regularUser });
    await Promise.resolve();
    httpMock.expectOne('/api/auth/me').flush({ user: regularUser, unreadNotifications: 0 });
    await loginPromise;

    expect(service.hasPermission('Lead', 'View')).toBeTrue();
    expect(service.hasPermission('Lead', 'Delete')).toBeFalse();
    expect(service.canAccessModule('Lead')).toBeTrue();
    expect(service.canAccessModule('Team')).toBeFalse();
    expect(service.canAccessModule('Users')).toBeFalse();

    const adminUser = makeUser({ isAdmin: true, permissions: {} });
    const adminPromise = service.login('admin@company.com', 'Password@123');
    httpMock.expectOne('/api/auth/login').flush({ user: adminUser });
    await Promise.resolve();
    httpMock.expectOne('/api/auth/me').flush({ user: adminUser, unreadNotifications: 0 });
    await adminPromise;

    expect(service.hasPermission('Users', 'Delete')).toBeTrue();
    expect(service.canAccessModule('Anything')).toBeTrue();
  });

  it('should revoke session on server, clear state, and navigate to /login on logout', async () => {
    const user = makeUser();
    const p = service.login('a@b.com', 'pass');
    httpMock.expectOne('/api/auth/login').flush({ user });
    await Promise.resolve();
    httpMock.expectOne('/api/auth/me').flush({ user, unreadNotifications: 2 });
    await p;

    const logoutPromise = service.logout(true);
    const logoutReq = httpMock.expectOne('/api/auth/logout');
    expect(logoutReq.request.method).toBe('POST');
    expect(logoutReq.request.withCredentials).toBeTrue();
    logoutReq.flush({ message: 'Logged out successfully.' });

    await logoutPromise;

    expect(service.isLoggedIn()).toBeFalse();
    expect(service.currentUser()).toBeNull();
    expect(service.unreadNotifications()).toBe(0);
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/login']);
  });
});
