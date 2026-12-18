import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { BehaviorSubject, of } from 'rxjs';
import { MyTeamComponent } from './my-team.component';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthUser, MyTeamResponse } from '../../core/models/types';

describe('MyTeamComponent', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;
  let toastSpy: jasmine.SpyObj<ToastService>;
  let router: Router;
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const mockTeam: MyTeamResponse = {
    scopeRootUserId: 5,
    isAdminScope: false,
    tree: [],
    flatList: [
      {
        id: 6,
        name: 'Priya Nair',
        email: 'am1@company.com',
        phone: '9800000006',
        roleId: 4,
        roleName: 'AM',
        team: 'Sales',
        roleLevel: 2,
        reportingToId: 5,
        reportingToName: 'RH1',
        cityId: 1,
        cityName: 'Mumbai',
        locationId: null,
        locationName: null,
        resolvedLocationId: 1,
        resolvedLocationName: 'West Hub',
        mappedLabel: 'Mumbai (West Hub)',
        isActive: true,
      },
    ],
    counts: { total: 1, active: 1, inactive: 0, byRole: [] },
  };

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject(convertToParamMap({}));
    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getMyTeam$',
      'getTeamUserDetail$',
      'getRoles',
      'getCities',
      'getLocations',
    ]);
    apiSpy.getMyTeam$.and.returnValue(of(mockTeam));
    apiSpy.getTeamUserDetail$.and.returnValue(
      of({ user: mockTeam.flatList[0], directReports: [], totalSubordinates: 0 })
    );
    apiSpy.getRoles.and.resolveTo({
      items: [
        { id: 3, name: 'RH', team: 'Sales', reportsToRoleId: null, reportsToRoleName: null, level: 3, isAdmin: false, isHr: false, isActive: true, permissions: {}, userCount: 1 },
        { id: 4, name: 'AM', team: 'Sales', reportsToRoleId: 3, reportsToRoleName: 'RH', level: 2, isAdmin: false, isHr: false, isActive: true, permissions: {}, userCount: 1 },
      ],
    });
    apiSpy.getCities.and.resolveTo({ items: [] });
    apiSpy.getLocations.and.resolveTo({ items: [] });

    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['error', 'info', 'success', 'warning']);

    await TestBed.configureTestingModule({
      imports: [MyTeamComponent],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: apiSpy },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal<AuthUser | null>({
              id: 5,
              name: 'RH1',
              email: 'rh1@company.com',
              phone: '9800000005',
              roleId: 3,
              roleName: 'RH',
              team: 'Sales',
              roleLevel: 3,
              reportsToRoleId: 2,
              reportingToId: 2,
              reportingToName: 'ZH',
              cityId: 1,
              cityName: 'Mumbai',
              locationId: null,
              locationName: null,
              isActive: true,
              isAdmin: false,
              isHr: false,
            }),
            isAdmin: signal(false),
          },
        },
        { provide: ToastService, useValue: toastSpy },
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
  });

  it('should filterableRoles exclude roles at or above current user level for non-admin', async () => {
    const fixture = TestBed.createComponent(MyTeamComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();

    expect(comp.filterableRoles().map((r) => r.name)).toEqual(['AM']);
  });

  it('should toggle tree node collapse state and compute initials', () => {
    const fixture = TestBed.createComponent(MyTeamComponent);
    const comp = fixture.componentInstance;

    expect(comp.isExpanded(10)).toBeTrue();
    comp.toggleNode(10);
    expect(comp.isExpanded(10)).toBeFalse();
    comp.toggleNode(10);
    expect(comp.isExpanded(10)).toBeTrue();

    expect(comp.initials('Priya Nair')).toBe('PN');
  });

  it('should load member detail and update URL in-place when openMember is called', () => {
    const fixture = TestBed.createComponent(MyTeamComponent);
    const location = TestBed.inject(Location);
    const replaceSpy = spyOn(location, 'replaceState');

    fixture.componentInstance.openMember(6);
    expect(replaceSpy).toHaveBeenCalledWith('/my-team/6');
    expect(apiSpy.getTeamUserDetail$).toHaveBeenCalledWith(6);
  });
});
