import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { ActivationRequestsComponent } from './activation-requests.component';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ActivationRequest } from '../../core/models/types';

describe('ActivationRequestsComponent', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;
  let toastSpy: jasmine.SpyObj<ToastService>;
  let isHrSig = signal(false);
  let refreshMeSpy: jasmine.Spy;

  const mockRequest: ActivationRequest = {
    id: 101,
    targetUserId: 9,
    targetUserName: 'Inactive User',
    targetUserEmail: 'inactive@company.com',
    targetUserPhone: '9800000009',
    targetUserIsActive: false,
    targetRoleName: 'Sales Exec',
    targetTeam: 'Sales',
    targetMappedLabel: 'Mumbai',
    raisedByUserId: 2,
    raisedByName: 'Manager One',
    raisedByEmail: 'mgr@company.com',
    raisedByRoleName: 'Area Manager',
    reason: 'KYC completed',
    status: 'Pending',
    decidedByUserId: null,
    decidedByName: null,
    decidedByEmail: null,
    hrRemark: null,
    raisedAt: '2026-12-01T10:00:00Z',
    decidedAt: null,
    auditTrail: [],
  };

  beforeEach(async () => {
    isHrSig = signal(false);
    refreshMeSpy = jasmine.createSpy('refreshMe').and.resolveTo();

    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getEligibleUsersForActivation',
      'getMyActivationRequests',
      'getHrQueue$',
      'raiseActivationRequest',
      'decideActivationRequest',
    ]);
    apiSpy.getEligibleUsersForActivation.and.resolveTo({
      items: [
        {
          id: 9,
          name: 'Inactive User',
          email: 'inactive@company.com',
          phone: '9800000009',
          roleName: 'Sales Exec',
          team: 'Sales',
          mappedLabel: 'Mumbai',
          hasPendingRequest: false,
        },
        {
          id: 10,
          name: 'Already Pending',
          email: 'pending@company.com',
          phone: '9800000010',
          roleName: 'Sales Exec',
          team: 'Sales',
          mappedLabel: 'Pune',
          hasPendingRequest: true,
        },
      ],
    });
    apiSpy.getMyActivationRequests.and.resolveTo({ items: [mockRequest] });
    apiSpy.getHrQueue$.and.returnValue(of({ items: [mockRequest] }));
    apiSpy.raiseActivationRequest.and.resolveTo({ message: 'Raised', request: mockRequest });
    apiSpy.decideActivationRequest.and.resolveTo({ message: 'Approved', request: { ...mockRequest, status: 'Approved' } });

    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);

    await TestBed.configureTestingModule({
      imports: [ActivationRequestsComponent],
      providers: [
        { provide: ApiService, useValue: apiSpy },
        {
          provide: AuthService,
          useValue: {
            isHr: isHrSig,
            isAdmin: signal(false),
            refreshMe: refreshMeSpy,
          },
        },
        { provide: ToastService, useValue: toastSpy },
      ],
    }).compileComponents();
  });

  it('should filter actionable eligible users to exclude users with pending requests', async () => {
    const fixture = TestBed.createComponent(ActivationRequestsComponent);
    const comp = fixture.componentInstance;

    await comp.ngOnInit();

    expect(comp.activeTab()).toBe('manager');
    expect(comp.eligibleUsers().length).toBe(2);
    expect(comp.actionableEligibleUsers().length).toBe(1);
    expect(comp.actionableEligibleUsers()[0].id).toBe(9);
  });

  it('should default to HR tab and load HR queue when user is HR', async () => {
    isHrSig.set(true);
    const fixture = TestBed.createComponent(ActivationRequestsComponent);
    const comp = fixture.componentInstance;

    await comp.ngOnInit();

    expect(comp.activeTab()).toBe('hr');
    expect(apiSpy.getHrQueue$).toHaveBeenCalled();
    expect(comp.hrQueue().length).toBe(1);
  });

  it('should require remark only when rejecting a request', () => {
    const fixture = TestBed.createComponent(ActivationRequestsComponent);
    const comp = fixture.componentInstance;

    comp.openDecision(mockRequest, 'Approved');
    expect(comp.decisionFields()[0].required).toBeFalse();

    comp.openDecision(mockRequest, 'Rejected');
    expect(comp.decisionFields()[0].required).toBeTrue();
  });

  it('should submit activation request and refresh data', async () => {
    const fixture = TestBed.createComponent(ActivationRequestsComponent);
    const comp = fixture.componentInstance;
    comp.openRaiseModal(9);

    await comp.submitRaise({ targetUserId: 9, reason: 'Onboarding verified' });

    expect(apiSpy.raiseActivationRequest).toHaveBeenCalledWith({
      targetUserId: 9,
      reason: 'Onboarding verified',
    });
    expect(toastSpy.success).toHaveBeenCalledWith('Request Raised', 'Raised');
    expect(comp.raiseOpen()).toBeFalse();
    expect(refreshMeSpy).toHaveBeenCalled();
  });
});
