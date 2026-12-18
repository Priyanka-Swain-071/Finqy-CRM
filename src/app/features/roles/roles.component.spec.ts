import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { RolesComponent } from './roles.component';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { RoleRecord, RoleTreeNode } from '../../core/models/types';

describe('RolesComponent', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;
  let toastSpy: jasmine.SpyObj<ToastService>;
  let refreshMeSpy: jasmine.Spy;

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
      isActive: true,
      permissions: { Lead: ['View', 'Update'], Team: ['View'] },
      userCount: 1,
    },
    {
      id: 2,
      name: 'Area Manager',
      team: 'Sales',
      reportsToRoleId: 1,
      reportsToRoleName: 'Regional Head',
      level: 2,
      isAdmin: false,
      isHr: false,
      isActive: true,
      permissions: { Lead: ['View'] },
      userCount: 2,
    },
    {
      id: 3,
      name: 'RTO Officer',
      team: 'Operation',
      reportsToRoleId: null,
      reportsToRoleName: null,
      level: 1,
      isAdmin: false,
      isHr: false,
      isActive: true,
      permissions: {},
      userCount: 1,
    },
  ];

  const sampleRoots: RoleTreeNode[] = [{ ...sampleRoles[0], children: [] }];

  beforeEach(async () => {
    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getRolesTree',
      'createRole',
      'updateRole',
      'swapRoleWithParent',
      'updateRolePermissions',
      'toggleRoleStatus',
    ]);
    apiSpy.getRolesTree.and.resolveTo({
      roots: sampleRoots,
      flat: sampleRoles,
      permissionCatalog: [{ module: 'Lead', label: 'Leads', actions: ['Create', 'View', 'Update', 'Delete'] }],
    });
    apiSpy.createRole.and.resolveTo({ message: 'Role created', role: sampleRoles[0], roles: sampleRoles });
    apiSpy.updateRole.and.resolveTo({ message: 'Role updated', role: sampleRoles[0], roles: sampleRoles });
    apiSpy.swapRoleWithParent.and.resolveTo({
      message: 'Moved "Area Manager" above "Regional Head".',
      role: sampleRoles[1],
      roles: sampleRoles,
    });
    apiSpy.toggleRoleStatus.and.resolveTo({ message: 'Role status changed' });

    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);
    refreshMeSpy = jasmine.createSpy('refreshMe').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [RolesComponent],
      providers: [
        { provide: ApiService, useValue: apiSpy },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ roleId: 1 }),
            refreshMe: refreshMeSpy,
          },
        },
        { provide: ToastService, useValue: toastSpy },
      ],
    }).compileComponents();
  });

  it('should load roles tree, flat roles, and permission catalog on init', async () => {
    const fixture = TestBed.createComponent(RolesComponent);
    const comp = fixture.componentInstance;

    await comp.ngOnInit();

    expect(comp.roles().length).toBe(3);
    expect(comp.treeRoots().length).toBe(1);
    expect(comp.permissionCatalog().length).toBe(1);
  });

  it('should filter reparentChildRoleIds options strictly by selectedTeam and exclude ancestors', async () => {
    const fixture = TestBed.createComponent(RolesComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();

    comp.openEdit(sampleRoles[1]); // Area Manager (Sales, reports to Regional Head)
    const childField = comp.formFields().find((f) => f.key === 'reparentChildRoleIds');
    // Regional Head is ancestor, Area Manager is self, RTO Officer is Operation -> none left
    expect(childField?.options?.length).toBe(0);

    comp.openCreate(sampleRoles[0]); // Sales team
    const salesChildField = comp.formFields().find((f) => f.key === 'reparentChildRoleIds');
    expect(salesChildField?.options?.map((o) => o.label)).toEqual(['Area Manager', 'Regional Head']);
  });

  it('should handle REASSIGNMENT_REQUIRED conflict when saving a role', async () => {
    apiSpy.updateRole.and.rejectWith({
      error: {
        code: 'REASSIGNMENT_REQUIRED',
        error: 'Users need new managers',
        affectedUsers: [{ id: 10, name: 'Bob', email: 'bob@company.com' }],
        candidateManagers: [{ id: 20, name: 'Alice', email: 'alice@company.com', role_name: 'RH' }],
      },
    });

    const fixture = TestBed.createComponent(RolesComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();
    comp.openEdit(sampleRoles[1]);

    await comp.saveRole({ name: 'Area Manager', team: 'Sales' });

    const conflict = comp.reassignConflict();
    expect(conflict).not.toBeNull();
    expect(comp.allReassignmentsSelected(conflict!)).toBeFalse();

    comp.setReassignment(10, '20');
    expect(comp.allReassignmentsSelected(conflict!)).toBeTrue();
  });

  it('should summarize permission entries and counts accurately', () => {
    const fixture = TestBed.createComponent(RolesComponent);
    const comp = fixture.componentInstance;

    expect(comp.permissionSummaryCount({ Lead: ['View', 'Create'], Team: ['View'] })).toBe(3);
    expect(comp.permissionEntries({ Lead: ['View', 'Create'], Team: [] })).toEqual([
      { module: 'Lead', actionsLabel: 'View, Create' },
    ]);
  });

  it('should toggle role status and reload roles', async () => {
    const fixture = TestBed.createComponent(RolesComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();

    await comp.toggleStatus(sampleRoles[0]);
    expect(apiSpy.toggleRoleStatus).toHaveBeenCalledWith(1, false);
    expect(toastSpy.success).toHaveBeenCalledWith('Role Status Updated', 'Role status changed');
  });

  it('should swap a role with its parent and handle grouped REASSIGNMENT_REQUIRED conflicts', async () => {
    apiSpy.swapRoleWithParent.and.rejectWith({
      error: {
        code: 'REASSIGNMENT_REQUIRED',
        error: 'Reassign managers to swap',
        groups: [
          {
            roleName: 'TM',
            newParentRoleName: 'RH',
            affectedUsers: [{ id: 10, name: 'TM One', email: 'tm1@company.com' }],
            candidateManagers: [{ id: 20, name: 'RH One', email: 'rh1@company.com', role_name: 'RH' }],
          },
          {
            roleName: 'AM',
            newParentRoleName: 'TM',
            affectedUsers: [{ id: 11, name: 'AM One', email: 'am1@company.com' }],
            candidateManagers: [{ id: 10, name: 'TM One', email: 'tm1@company.com', role_name: 'TM' }],
          },
        ],
      },
    });

    const fixture = TestBed.createComponent(RolesComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();

    await comp.swapWithParent(sampleRoles[1]);

    const conflict = comp.reassignConflict();
    expect(conflict).not.toBeNull();
    expect(conflict!.mode).toBe('swap');
    expect(conflict!.groups.length).toBe(2);
    expect(comp.allReassignmentsSelected(conflict!)).toBeFalse();

    comp.setReassignment(10, '20');
    expect(comp.allReassignmentsSelected(conflict!)).toBeFalse();

    comp.setReassignment(11, '10');
    expect(comp.allReassignmentsSelected(conflict!)).toBeTrue();

    apiSpy.swapRoleWithParent.and.resolveTo({
      message: 'Moved "Area Manager" above "Regional Head".',
      role: sampleRoles[1],
      roles: sampleRoles,
    });
    await comp.confirmReassignments();

    expect(apiSpy.swapRoleWithParent).toHaveBeenCalledWith(2, { 10: 20, 11: 10 });
    expect(comp.reassignConflict()).toBeNull();
  });
});
