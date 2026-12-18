import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { signal } from '@angular/core';
import { LoginComponent } from './login.component';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthUser } from '../../core/models/types';

describe('LoginComponent', () => {
  let isLoggedInSig = signal(false);
  let loginSpy: jasmine.Spy;
  let toastSpy: jasmine.SpyObj<ToastService>;
  let routerSpy: jasmine.SpyObj<Router>;

  beforeEach(async () => {
    isLoggedInSig = signal(false);
    loginSpy = jasmine.createSpy('login');
    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);
    routerSpy = jasmine.createSpyObj<Router>('Router', ['navigate']);

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        {
          provide: AuthService,
          useValue: {
            isLoggedIn: isLoggedInSig,
            currentUser: signal(null),
            login: loginSpy,
          },
        },
        { provide: ToastService, useValue: toastSpy },
        { provide: Router, useValue: routerSpy },
      ],
    }).compileComponents();
  });

  it('should redirect to /dashboard on init if already logged in', () => {
    isLoggedInSig.set(true);
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();

    expect(routerSpy.navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('should show validation toast and not call auth.login when form is invalid', async () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;
    comp.form.setValue({ email: 'not-an-email', password: '' });

    await comp.onSubmit();

    expect(loginSpy).not.toHaveBeenCalled();
    expect(toastSpy.error).toHaveBeenCalledWith(
      'Validation Error',
      'Please enter both email address and password.'
    );
    expect(comp.hasFieldError('email')).toBeTrue();
    expect(comp.getFieldError('email')).toBe('Please enter a valid email address.');
    expect(comp.getFieldError('password')).toBe('Password is required.');
  });

  it('should sign in and navigate to /dashboard on valid submit', async () => {
    const user = { id: 1, name: 'Admin', roleName: 'Super Admin' } as AuthUser;
    loginSpy.and.resolveTo(user);

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;
    comp.form.setValue({ email: 'admin@company.com', password: 'Password@123' });

    await comp.onSubmit();

    expect(loginSpy).toHaveBeenCalledWith('admin@company.com', 'Password@123');
    expect(toastSpy.success).toHaveBeenCalledWith('Welcome back!', 'Signed in as Admin (Super Admin)');
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/dashboard']);
    expect(comp.loading()).toBeFalse();
  });

  it('should display backend error toast when login fails', async () => {
    loginSpy.and.rejectWith({ status: 401, error: { error: 'Account is inactive' } });

    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    await comp.onSubmit();

    expect(toastSpy.error).toHaveBeenCalledWith('Sign In Blocked', 'Account is inactive');
    expect(comp.loading()).toBeFalse();
  });
});
