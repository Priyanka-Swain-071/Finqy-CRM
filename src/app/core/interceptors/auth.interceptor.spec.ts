import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { authInterceptor, SILENT_AUTH_CHECK } from './auth.interceptor';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let refreshSessionSpy: jasmine.Spy;
  let clearSessionSpy: jasmine.Spy;
  let toastSpy: jasmine.SpyObj<ToastService>;

  beforeEach(() => {
    refreshSessionSpy = jasmine.createSpy('refreshSession').and.resolveTo(false);
    clearSessionSpy = jasmine.createSpy('clearSession');
    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['warning', 'error', 'success', 'info']);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            refreshSession: refreshSessionSpy,
            clearSession: clearSessionSpy,
          },
        },
        { provide: ToastService, useValue: toastSpy },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should send requests with withCredentials and without Authorization header', () => {
    http.get('/api/users').subscribe();
    const req = httpMock.expectOne('/api/users');
    expect(req.request.withCredentials).toBeTrue();
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({});
  });

  it('should silently refresh and retry the request once on 401', async () => {
    refreshSessionSpy.and.resolveTo(true);
    let responseBody: unknown = null;

    http.get('/api/roles').subscribe((res) => {
      responseBody = res;
    });

    const firstReq = httpMock.expectOne('/api/roles');
    firstReq.flush({ error: 'Expired' }, { status: 401, statusText: 'Unauthorized' });

    await Promise.resolve();
    await Promise.resolve();

    const retryReq = httpMock.expectOne('/api/roles');
    expect(retryReq.request.withCredentials).toBeTrue();
    retryReq.flush({ items: ['Admin'] });

    expect(refreshSessionSpy).toHaveBeenCalledTimes(1);
    expect(responseBody).toEqual({ items: ['Admin'] });
    expect(toastSpy.warning).not.toHaveBeenCalled();
    expect(clearSessionSpy).not.toHaveBeenCalled();
  });

  it('should warn and clearSession on 401 when refresh fails', async () => {
    refreshSessionSpy.and.resolveTo(false);
    let caughtStatus = 0;

    http.get('/api/roles').subscribe({
      error: (err) => {
        caughtStatus = err.status;
      },
    });

    const req = httpMock.expectOne('/api/roles');
    req.flush({ error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    await Promise.resolve();
    await Promise.resolve();

    expect(caughtStatus).toBe(401);
    expect(refreshSessionSpy).toHaveBeenCalledTimes(1);
    expect(toastSpy.warning).toHaveBeenCalledWith('Session Expired', 'Please log in again to continue.');
    expect(clearSessionSpy).toHaveBeenCalledWith(true);
  });

  it('should NOT refresh or clearSession on 401 from /api/auth/login', () => {
    http.post('/api/auth/login', {}).subscribe({ error: () => {} });
    const req = httpMock.expectOne('/api/auth/login');
    req.flush({ error: 'Bad credentials' }, { status: 401, statusText: 'Unauthorized' });

    expect(refreshSessionSpy).not.toHaveBeenCalled();
    expect(toastSpy.warning).not.toHaveBeenCalled();
    expect(clearSessionSpy).not.toHaveBeenCalled();
  });

  it('should NOT refresh or warn on 401 when SILENT_AUTH_CHECK is set', () => {
    http
      .get('/api/auth/me', { context: new HttpContext().set(SILENT_AUTH_CHECK, true) })
      .subscribe({ error: () => {} });
    const req = httpMock.expectOne('/api/auth/me');
    req.flush({ error: 'Unauthenticated' }, { status: 401, statusText: 'Unauthorized' });

    expect(refreshSessionSpy).not.toHaveBeenCalled();
    expect(toastSpy.warning).not.toHaveBeenCalled();
    expect(clearSessionSpy).not.toHaveBeenCalled();
  });
});
