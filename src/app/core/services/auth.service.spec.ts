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

  it('should start logged out when localStorage is empty', () => {
    expect(service.isLoggedIn()).toBeFalse();
    expect(service.currentUser()).toBeNull();
    expect(service.isAdmin()).toBeFalse();
    expect(service.isHr()).toBeFalse();
    expect(service.canViewTeam()).toBeFalse();
  });

  it('should restore session from localStorage on creation', () => {
    const admin = makeUser({ isAdmin: true, roleLevel: 1 });
    localStorage.setItem('nexus_admin_token', 'jwt-token');
    localStorage.setItem('nexus_admin_user', JSON.stringify(admin));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: routerSpy },
      ],
    });
    const restored = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);

    expect(restored.isLoggedIn()).toBeTrue();
    expect(restored.isAdmin()).toBeTrue();
    expect(restored.canViewTeam()).toBeTrue();
    expect(restored.canViewLeadVisibilityExplorer()).toBeTrue();
  });

  it('should log in, persist token/user, and refresh /api/auth/me', async () => {
    const user = makeUser({ isHr: true });
    const loginPromise = service.login('hr@company.com', 'Password@123');

    const loginReq = httpMock.expectOne('/api/auth/login');
    expect(loginReq.request.method).toBe('POST');
    expect(loginReq.request.body).toEqual({ email: 'hr@company.com', password: 'Password@123' });
    loginReq.flush({ token: 'abc-token', user });

    await Promise.resolve();

    const meReq = httpMock.expectOne('/api/auth/me');
    expect(meReq.request.method).toBe('GET');
    meReq.flush({ user: { ...user, name: 'Refreshed User' }, unreadNotifications: 3 });

    const returned = await loginPromise;
    expect(returned.email).toBe('test@company.com');
    expect(service.token()).toBe('abc-token');
    expect(service.currentUser()?.name).toBe('Refreshed User');
    expect(service.unreadNotifications()).toBe(3);
    expect(localStorage.getItem('nexus_admin_token')).toBe('abc-token');
  });

  it('should evaluate module permissions for regular users and admins', async () => {
    const regularUser = makeUser({
      isAdmin: false,
      permissions: { Lead: ['View', 'Update'], Team: [] },
    });
    const loginPromise = service.login('user@company.com', 'Password@123');
    httpMock.expectOne('/api/auth/login').flush({ token: 't1', user: regularUser });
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
    httpMock.expectOne('/api/auth/login').flush({ token: 't2', user: adminUser });
    await Promise.resolve();
    httpMock.expectOne('/api/auth/me').flush({ user: adminUser, unreadNotifications: 0 });
    await adminPromise;

    expect(service.hasPermission('Users', 'Delete')).toBeTrue();
    expect(service.canAccessModule('Anything')).toBeTrue();
  });

  it('should clear state and navigate to /login on logout', async () => {
    const user = makeUser();
    const p = service.login('a@b.com', 'pass');
    httpMock.expectOne('/api/auth/login').flush({ token: 'tok', user });
    await Promise.resolve();
    httpMock.expectOne('/api/auth/me').flush({ user, unreadNotifications: 2 });
    await p;

    service.logout(true);

    expect(service.isLoggedIn()).toBeFalse();
    expect(service.token()).toBeNull();
    expect(service.currentUser()).toBeNull();
    expect(service.unreadNotifications()).toBe(0);
    expect(localStorage.getItem('nexus_admin_token')).toBeNull();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/login']);
  });
});
