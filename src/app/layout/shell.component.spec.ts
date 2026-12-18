import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { ShellComponent } from './shell.component';
import { AuthService } from '../core/services/auth.service';
import { ApiService } from '../core/services/api.service';
import { ModalService } from '../core/services/modal.service';
import { ToastService } from '../core/services/toast.service';
import { AuthUser, DemoAccount } from '../core/models/types';

describe('ShellComponent', () => {
  let authMock: {
    currentUser: ReturnType<typeof signal<AuthUser | null>>;
    unreadNotifications: ReturnType<typeof signal<number>>;
    canViewTeam: ReturnType<typeof signal<boolean>>;
    canViewLeadVisibilityExplorer: ReturnType<typeof signal<boolean>>;
    hasPermission: jasmine.Spy;
    refreshMe: jasmine.Spy;
    getDemoAccounts: jasmine.Spy;
    login: jasmine.Spy;
    logout: jasmine.Spy;
  };
  let apiSpy: jasmine.SpyObj<ApiService>;
  let modalSpy: jasmine.SpyObj<ModalService>;
  let toastSpy: jasmine.SpyObj<ToastService>;
  let router: Router;

  beforeEach(async () => {
    authMock = {
      currentUser: signal<AuthUser | null>({
        id: 1,
        name: 'Super Admin',
        email: 'admin@company.com',
        phone: '9800000001',
        roleId: 1,
        roleName: 'Admin',
        team: 'System',
        roleLevel: 1,
        reportsToRoleId: null,
        reportingToId: null,
        reportingToName: null,
        cityId: null,
        cityName: null,
        locationId: null,
        locationName: null,
        isActive: true,
        isAdmin: true,
        isHr: false,
      }),
      unreadNotifications: signal(0),
      canViewTeam: signal(true),
      canViewLeadVisibilityExplorer: signal(true),
      hasPermission: jasmine.createSpy('hasPermission').and.returnValue(true),
      refreshMe: jasmine.createSpy('refreshMe').and.resolveTo(),
      getDemoAccounts: jasmine.createSpy('getDemoAccounts').and.resolveTo({
        defaultPassword: 'Password@123',
        accounts: [
          {
            id: 1,
            name: 'Active Demo',
            email: 'active@company.com',
            isActive: true,
            roleName: 'Admin',
            team: 'System',
            isAdmin: true,
            isHr: false,
            cityName: null,
            locationName: null,
          },
          {
            id: 2,
            name: 'Inactive Demo',
            email: 'inactive@company.com',
            isActive: false,
            roleName: 'Sales',
            team: 'Sales',
            isAdmin: false,
            isHr: false,
            cityName: 'Mumbai',
            locationName: 'West',
          },
        ] as DemoAccount[],
      }),
      login: jasmine.createSpy('login'),
      logout: jasmine.createSpy('logout'),
    };

    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getNotifications$',
      'markAllNotificationsRead',
      'markNotificationRead',
    ]);
    apiSpy.getNotifications$.and.returnValue(of({ unreadCount: 1, items: [] }));
    apiSpy.markAllNotificationsRead.and.resolveTo({ message: 'OK' });
    apiSpy.markNotificationRead.and.resolveTo({ message: 'OK' });

    modalSpy = jasmine.createSpyObj<ModalService>('ModalService', ['confirm', 'alertBlocking', 'close']);
    modalSpy.confirm.and.resolveTo(true);

    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['info', 'error', 'success', 'warning']);

    await TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authMock },
        { provide: ApiService, useValue: apiSpy },
        { provide: ModalService, useValue: modalSpy },
        { provide: ToastService, useValue: toastSpy },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
  });

  it('should compute workspace and admin navigation based on permissions', () => {
    const fixture = TestBed.createComponent(ShellComponent);
    const comp = fixture.componentInstance;

    expect(comp.workspaceNav().map((i) => i.route)).toEqual([
      '/dashboard',
      '/my-team',
      '/leads',
      '/activation-requests',
    ]);
    expect(comp.adminNav().map((i) => i.route)).toEqual(['/users', '/locations', '/roles']);
  });

  it('should filter demo accounts to only active ones and compute initials', async () => {
    const fixture = TestBed.createComponent(ShellComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();

    expect(comp.activeDemoAccounts().length).toBe(1);
    expect(comp.activeDemoAccounts()[0].email).toBe('active@company.com');
    expect(comp.initials('Super Admin User')).toBe('SA');
  });

  it('should mark notification read and navigate to /activation-requests when relatedRequestId exists', async () => {
    const fixture = TestBed.createComponent(ShellComponent);
    const comp = fixture.componentInstance;
    const navSpy = spyOn(router, 'navigate');

    await comp.openNotification({
      id: 7,
      title: 'Activation Request',
      message: 'Pending review',
      type: 'info',
      relatedRequestId: 42,
      isRead: false,
      createdAt: '2026-01-01',
    });

    expect(apiSpy.markNotificationRead).toHaveBeenCalledWith(7);
    expect(navSpy).toHaveBeenCalledWith(['/activation-requests']);
  });

  it('should confirm via dialog before calling auth.logout on logout()', async () => {
    modalSpy.confirm.and.resolveTo(false);
    const fixture = TestBed.createComponent(ShellComponent);
    await fixture.componentInstance.logout();

    expect(modalSpy.confirm).toHaveBeenCalled();
    expect(authMock.logout).not.toHaveBeenCalled();

    modalSpy.confirm.and.resolveTo(true);
    await fixture.componentInstance.logout();

    expect(authMock.logout).toHaveBeenCalledWith(true);
    expect(toastSpy.info).toHaveBeenCalled();
  });

  it('should refresh scoped demo accounts immediately after switching persona', async () => {
    const fixture = TestBed.createComponent(ShellComponent);
    const comp = fixture.componentInstance;
    const rhAccount: DemoAccount = {
      id: 5,
      name: 'Rajesh Sharma (RH1)',
      email: 'rh1@company.com',
      isActive: true,
      roleName: 'RH',
      team: 'Sales',
      isAdmin: false,
      isHr: false,
      cityName: 'Mumbai',
      locationName: null,
    };

    authMock.login.and.resolveTo({
      id: 5,
      name: 'Rajesh Sharma (RH1)',
      roleName: 'RH',
    } as AuthUser);
    authMock.getDemoAccounts.and.resolveTo({
      defaultPassword: 'Password@123',
      accounts: [rhAccount],
    });
    spyOn(router, 'navigateByUrl').and.resolveTo(true);

    await comp.switchPersona(rhAccount);

    expect(authMock.login).toHaveBeenCalledWith('rh1@company.com', 'Password@123');
    expect(authMock.getDemoAccounts).toHaveBeenCalled();
    expect(comp.demoAccounts()).toEqual([rhAccount]);
  });

  it('should hide Switch Persona dropdown for TM and Operation roles, and show for Admin/HR/Sales managers with reports', () => {
    const fixture = TestBed.createComponent(ShellComponent);
    const comp = fixture.componentInstance;

    // Admin sees it
    expect(comp.canShowPersonaSwitcher()).toBeTrue();

    // TM (Sales level 1) does not see it
    authMock.currentUser.set({
      ...authMock.currentUser()!,
      id: 8,
      roleName: 'TM',
      team: 'Sales',
      roleLevel: 1,
      isAdmin: false,
      isHr: false,
    });
    expect(comp.canShowPersonaSwitcher()).toBeFalse();

    // Operation manager (PDD, level 2) does not see it
    authMock.currentUser.set({
      ...authMock.currentUser()!,
      id: 12,
      roleName: 'PDD',
      team: 'Operation',
      roleLevel: 2,
      isAdmin: false,
      isHr: false,
    });
    expect(comp.canShowPersonaSwitcher()).toBeFalse();

    // Sales manager (AM, level 2) sees it only when they have an active report
    authMock.currentUser.set({
      ...authMock.currentUser()!,
      id: 6,
      roleName: 'AM',
      team: 'Sales',
      roleLevel: 2,
      isAdmin: false,
      isHr: false,
    });
    comp.demoAccounts.set([]);
    expect(comp.canShowPersonaSwitcher()).toBeFalse();

    comp.demoAccounts.set([
      {
        id: 8,
        name: 'TM1',
        email: 'tm1@company.com',
        isActive: true,
        roleName: 'TM',
        team: 'Sales',
        isAdmin: false,
        isHr: false,
        cityName: 'Mumbai',
        locationName: null,
      },
    ]);
    expect(comp.canShowPersonaSwitcher()).toBeTrue();
  });
});
