import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { UsersComponent } from './users.component';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { ModalService } from '../../core/services/modal.service';
import { RoleRecord, UserRecord } from '../../core/models/types';

describe('UsersComponent', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;
  let toastSpy: jasmine.SpyObj<ToastService>;
  let modalSpy: jasmine.SpyObj<ModalService>;

  const sampleRoles: RoleRecord[] = [
    {
      id: 1,
      name: 'Regional Head',
      team: 'Sales',
      reportsToRoleId: null,
      reportsToRoleName: null,
      level: 3,
      isAdmin: false,
      isHr: false,
      isSingleUser: true,
      isActive: true,
      permissions: {},
      userCount: 1,
    },
    {
      id: 2,
      name: 'Sales Executive',
      team: 'Sales',
      reportsToRoleId: 1,
      reportsToRoleName: 'Regional Head',
      level: 1,
      isAdmin: false,
      isHr: false,
      isSingleUser: false,
      isActive: true,
      permissions: {},
      userCount: 2,
    },
  ];

  const sampleUser: UserRecord = {
    id: 5,
    name: 'Arjun Patel',
    email: 'arjun@company.com',
    phone: '9800000005',
    roleId: 2,
    roleName: 'Sales Executive',
    team: 'Sales',
    roleLevel: 1,
    reportsToRoleId: 1,
    reportingToId: 1,
    reportingToName: 'RH User',
    cityId: 1,
    cityName: 'Mumbai',
    locationId: null,
    locationName: null,
    isActive: true,
    isAdmin: false,
    isHr: false,
  };

  beforeEach(async () => {
    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getUsers$',
      'getRoles',
      'getCities',
      'getLocations',
      'getReportingCandidatesForRole',
      'createUser',
      'updateUser',
      'toggleUserStatus',
    ]);
    apiSpy.getUsers$.and.returnValue(
      of({ items: [sampleUser], total: 1, page: 1, pageSize: 10, totalPages: 1 })
    );
    apiSpy.getRoles.and.resolveTo({ items: sampleRoles });
    apiSpy.getCities.and.resolveTo({ items: [] });
    apiSpy.getLocations.and.resolveTo({ items: [] });
    apiSpy.getReportingCandidatesForRole.and.resolveTo({
      items: [
        { id: 1, name: 'RH User', email: 'rh@company.com', isActive: true, roleId: 1, roleName: 'Regional Head', isSameRole: false },
      ],
    });
    apiSpy.createUser.and.resolveTo({ message: 'User created', user: sampleUser });
    apiSpy.toggleUserStatus.and.resolveTo({ message: 'User deactivated', user: { ...sampleUser, isActive: false } });

    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);
    modalSpy = jasmine.createSpyObj<ModalService>('ModalService', ['confirm', 'alertBlocking', 'close']);

    await TestBed.configureTestingModule({
      imports: [UsersComponent],
      providers: [
        { provide: ApiService, useValue: apiSpy },
        { provide: ToastService, useValue: toastSpy },
        { provide: ModalService, useValue: modalSpy },
      ],
    }).compileComponents();
  });

  it('should load users and master data on init', async () => {
    const fixture = TestBed.createComponent(UsersComponent);
    const comp = fixture.componentInstance;

    await comp.ngOnInit();

    expect(comp.users().length).toBe(1);
    expect(comp.total()).toBe(1);
    expect(comp.roles().length).toBe(2);
    expect(comp.initials('Arjun Patel')).toBe('AP');
  });

  it('should disable already-assigned single-user roles when creating a new user', async () => {
    const fixture = TestBed.createComponent(UsersComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();

    await comp.openCreate();
    const roleField = comp.formFields().find((f) => f.key === 'roleId');
    const rhOption = roleField?.options?.find((o) => o.value === 1);
    const seOption = roleField?.options?.find((o) => o.value === 2);

    expect(rhOption?.disabled).toBeTrue();
    expect(seOption?.disabled).toBeFalse();
  });

  it('should show Single-User Role Limit error title on 409 single-user conflict', async () => {
    apiSpy.createUser.and.rejectWith({
      status: 409,
      error: { error: 'Only one user can be assigned to Regional Head.' },
    });

    const fixture = TestBed.createComponent(UsersComponent);
    const comp = fixture.componentInstance;
    await comp.saveUser({ name: 'New RH' });

    expect(toastSpy.error).toHaveBeenCalledWith(
      'Single-User Role Limit',
      'Only one user can be assigned to Regional Head.'
    );
  });

  it('should confirm via modal before toggling user status', async () => {
    modalSpy.confirm.and.resolveTo(false);
    const fixture = TestBed.createComponent(UsersComponent);
    const comp = fixture.componentInstance;

    await comp.toggleStatus(sampleUser);
    expect(apiSpy.toggleUserStatus).not.toHaveBeenCalled();

    modalSpy.confirm.and.resolveTo(true);
    await comp.toggleStatus(sampleUser);
    expect(apiSpy.toggleUserStatus).toHaveBeenCalledWith(5, false);
    expect(toastSpy.success).toHaveBeenCalledWith('Status Updated', 'User deactivated');
  });
});
