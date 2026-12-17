import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { LeadsComponent } from './leads.component';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ModalService } from '../../core/services/modal.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthUser, LeadRecord } from '../../core/models/types';

describe('LeadsComponent', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;
  let toastSpy: jasmine.SpyObj<ToastService>;
  let modalSpy: jasmine.SpyObj<ModalService>;
  let currentUserSig = signal<AuthUser | null>(null);
  let hasPermissionSpy: jasmine.Spy;

  const sampleLead: LeadRecord = {
    id: 1,
    lead_code: 'LD-1001',
    customer_name: 'Ramesh Gupta',
    customer_phone: '9911001101',
    vehicle_number: 'MH01AB1001',
    product_name: 'Fleet Loan',
    amount: 1450000,
    stage: 'New',
    ops_status: 'Pending RTO',
    owner_user_id: 8,
    owner_name: 'TM1',
    owner_role_name: 'TM',
    city_id: 1,
    city_name: 'Mumbai',
    state_name: 'Maharashtra',
    location_id: 10,
    location_name: 'West Hub',
    visibilityReason: 'Owner downline',
    created_at: '2026-12-01',
  };

  beforeEach(async () => {
    currentUserSig = signal<AuthUser | null>({
      id: 1,
      name: 'Admin',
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
    });
    hasPermissionSpy = jasmine.createSpy('hasPermission').and.returnValue(true);

    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getLeads',
      'lookupLeadVisibility$',
      'createLead',
      'updateLead',
      'deleteLead',
      'performLeadOpsAction',
    ]);
    apiSpy.getLeads.and.resolveTo({
      leads: [sampleLead],
      salesUsers: [{ id: 8, name: 'TM1', email: 'tm1@company.com', roleName: 'TM', cityId: 1, cityName: 'Mumbai', locationName: 'West Hub', isActive: true }],
      assignableSalesUsers: [],
      cities: [{ id: 1, name: 'Mumbai', stateName: 'Maharashtra', locationId: 10, locationName: 'West Hub' }],
    });
    apiSpy.lookupLeadVisibility$.and.returnValue(
      of({ salesUser: null, salesReportingChain: [], city: null, location: null, visibleOperationUsers: [], hiddenOperationUsers: [] })
    );
    apiSpy.deleteLead.and.resolveTo({ message: 'Lead deleted' });

    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);
    modalSpy = jasmine.createSpyObj<ModalService>('ModalService', ['confirm', 'alertBlocking', 'close']);

    await TestBed.configureTestingModule({
      imports: [LeadsComponent],
      providers: [
        { provide: ApiService, useValue: apiSpy },
        {
          provide: AuthService,
          useValue: {
            currentUser: currentUserSig,
            canViewLeadVisibilityExplorer: signal(true),
            hasPermission: hasPermissionSpy,
          },
        },
        { provide: ToastService, useValue: toastSpy },
        { provide: ModalService, useValue: modalSpy },
      ],
    }).compileComponents();
  });

  it('should load leads and compute stage hints & ops tones', async () => {
    const fixture = TestBed.createComponent(LeadsComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();

    expect(comp.leads().length).toBe(1);
    expect(comp.opStageHint('RTO')).toBe('Step 1: RTO');
    expect(comp.opStageHint('PDD')).toBe('Step 1: RTO');
    expect(comp.opStageHint('Deputy Checker')).toBe('Step 2: Checker');
    expect(comp.opStageHint('Finance')).toBe('Location Ops');
    expect(comp.opsTone('Pending RTO')).toBe('warning');
    expect(comp.opsTone('Checker Approved')).toBe('success');
  });

  it('should enforce RTO and Checker action eligibility', () => {
    const fixture = TestBed.createComponent(LeadsComponent);
    const comp = fixture.componentInstance;

    expect(comp.canRtoVerify(sampleLead)).toBeTrue();
    expect(comp.canCheckerApprove(sampleLead)).toBeFalse();

    const checkerLead: LeadRecord = { ...sampleLead, ops_status: 'Pending Checker' };
    expect(comp.canCheckerApprove(checkerLead)).toBeTrue();
  });

  it('should confirm before deleting a lead', async () => {
    modalSpy.confirm.and.resolveTo(false);
    const fixture = TestBed.createComponent(LeadsComponent);
    const comp = fixture.componentInstance;

    await comp.deleteLead(sampleLead);
    expect(apiSpy.deleteLead).not.toHaveBeenCalled();

    modalSpy.confirm.and.resolveTo(true);
    await comp.deleteLead(sampleLead);
    expect(apiSpy.deleteLead).toHaveBeenCalledWith(1);
    expect(toastSpy.success).toHaveBeenCalledWith('Lead Deleted', 'Lead deleted');
  });
});
