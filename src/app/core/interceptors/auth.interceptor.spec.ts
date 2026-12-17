import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let tokenSig = signal<string | null>(null);
  let logoutSpy: jasmine.Spy;
  let toastSpy: jasmine.SpyObj<ToastService>;

  beforeEach(() => {
    tokenSig = signal<string | null>(null);
    logoutSpy = jasmine.createSpy('logout');
    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['warning', 'error', 'success', 'info']);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            token: tokenSig,
            logout: logoutSpy,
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

  it('should attach Authorization header when a token is present', () => {
    tokenSig.set('secret-jwt');

    http.get('/api/users').subscribe();
    const req = httpMock.expectOne('/api/users');
    expect(req.request.headers.get('Authorization')).toBe('Bearer secret-jwt');
    req.flush({});
  });

  it('should not attach Authorization header when token is null', () => {
    http.get('/api/users').subscribe();
    const req = httpMock.expectOne('/api/users');
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({});
  });

  it('should warn and logout on 401 for non-login endpoints', () => {
    tokenSig.set('expired-jwt');
    let caughtStatus = 0;

    http.get('/api/roles').subscribe({
      error: (err) => {
        caughtStatus = err.status;
      },
    });

    const req = httpMock.expectOne('/api/roles');
    req.flush({ error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(caughtStatus).toBe(401);
    expect(toastSpy.warning).toHaveBeenCalledWith('Session Expired', 'Please log in again to continue.');
    expect(logoutSpy).toHaveBeenCalledWith(true);
  });

  it('should NOT logout on 401 from /api/auth/login', () => {
    http.post('/api/auth/login', {}).subscribe({ error: () => {} });
    const req = httpMock.expectOne('/api/auth/login');
    req.flush({ error: 'Bad credentials' }, { status: 401, statusText: 'Unauthorized' });

    expect(toastSpy.warning).not.toHaveBeenCalled();
    expect(logoutSpy).not.toHaveBeenCalled();
  });
});
