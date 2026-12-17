import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiService } from './api.service';

describe('ApiService', () => {
  let service: ApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should fetch dashboard summary', async () => {
    const promise = service.getDashboardSummary();
    const req = httpMock.expectOne('/api/dashboard/summary');
    expect(req.request.method).toBe('GET');
    req.flush({
      stats: {
        totalUsers: 10,
        activeUsers: 8,
        inactiveUsers: 2,
        totalRoles: 5,
        totalStates: 3,
        totalCities: 6,
        totalLocations: 2,
        pendingActivations: 1,
        totalLeads: 15,
      },
    });
    const res = await promise;
    expect(res.stats.totalUsers).toBe(10);
  });

  it('should omit empty/undefined params when fetching users', async () => {
    const promise = service.getUsers({
      page: 2,
      pageSize: 20,
      search: 'arjun',
      team: '',
      status: undefined,
    });

    const req = httpMock.expectOne((r) => r.url === '/api/users');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('20');
    expect(req.request.params.get('search')).toBe('arjun');
    expect(req.request.params.has('team')).toBeFalse();
    expect(req.request.params.has('status')).toBeFalse();

    req.flush({ items: [], total: 0, page: 2, pageSize: 20, totalPages: 1 });
    const res = await promise;
    expect(res.page).toBe(2);
  });

  it('should send POST, PUT, PATCH requests for user mutations', async () => {
    const createP = service.createUser({ name: 'Arjun' });
    const createReq = httpMock.expectOne('/api/users');
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({ name: 'Arjun' });
    createReq.flush({ message: 'Created', user: { id: 1 } });
    await createP;

    const updateP = service.updateUser(1, { name: 'Arjun Updated' });
    const updateReq = httpMock.expectOne('/api/users/1');
    expect(updateReq.request.method).toBe('PUT');
    updateReq.flush({ message: 'Updated', user: { id: 1 } });
    await updateP;

    const toggleP = service.toggleUserStatus(1, false);
    const toggleReq = httpMock.expectOne('/api/users/1/status');
    expect(toggleReq.request.method).toBe('PATCH');
    expect(toggleReq.request.body).toEqual({ isActive: false });
    toggleReq.flush({ message: 'Deactivated', user: { id: 1 } });
    await toggleP;
  });

  it('should call roles endpoints properly', async () => {
    const treeP = service.getRolesTree();
    const treeReq = httpMock.expectOne('/api/roles/tree');
    expect(treeReq.request.method).toBe('GET');
    treeReq.flush({ roots: [], flat: [] });
    await treeP;

    const permP = service.updateRolePermissions(4, { Lead: ['View'] });
    const permReq = httpMock.expectOne('/api/roles/4/permissions');
    expect(permReq.request.method).toBe('PATCH');
    expect(permReq.request.body).toEqual({ permissions: { Lead: ['View'] } });
    permReq.flush({ message: 'Saved', role: { id: 4 }, roles: [] });
    await permP;
  });

  it('should pass optional cityId when looking up lead visibility', async () => {
    const p1 = service.lookupLeadVisibility(5, 12);
    const r1 = httpMock.expectOne((r) => r.url === '/api/leads/visibility-lookup/5');
    expect(r1.request.params.get('cityId')).toBe('12');
    r1.flush({ salesUser: null, salesReportingChain: [], city: null, location: null, visibleOperationUsers: [], hiddenOperationUsers: [] });
    await p1;

    const p2 = service.lookupLeadVisibility(5, null);
    const r2 = httpMock.expectOne((r) => r.url === '/api/leads/visibility-lookup/5');
    expect(r2.request.params.has('cityId')).toBeFalse();
    r2.flush({ salesUser: null, salesReportingChain: [], city: null, location: null, visibleOperationUsers: [], hiddenOperationUsers: [] });
    await p2;
  });

  it('should call activation request and notification endpoints', async () => {
    const raiseP = service.raiseActivationRequest({ targetUserId: 9, reason: 'KYC done' });
    const raiseReq = httpMock.expectOne('/api/activation-requests');
    expect(raiseReq.request.method).toBe('POST');
    expect(raiseReq.request.body).toEqual({ targetUserId: 9, reason: 'KYC done' });
    raiseReq.flush({ message: 'Raised', request: { id: 1 } });
    await raiseP;

    const decideP = service.decideActivationRequest(1, { decision: 'Approved', remark: 'OK' });
    const decideReq = httpMock.expectOne('/api/activation-requests/1/decide');
    expect(decideReq.request.method).toBe('POST');
    decideReq.flush({ message: 'Approved', request: { id: 1 } });
    await decideP;

    const readAllP = service.markAllNotificationsRead();
    const readAllReq = httpMock.expectOne('/api/notifications/read-all');
    expect(readAllReq.request.method).toBe('PATCH');
    readAllReq.flush({ message: 'Done' });
    await readAllP;
  });
});
