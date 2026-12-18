import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { ToastService } from '../../core/services/toast.service';
import { environment } from '../../../environments/environment';
import { evaluatePasswordStrength, strongPasswordValidator } from '../../core/utils/password.utils';
import { IconComponent } from '../../shared/components/icon/icon.component';

type AuthViewMode = 'login' | 'forgot' | 'reset';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, IconComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly mode = signal<AuthViewMode>('login');
  readonly loading = signal(false);
  readonly showPwd = signal(false);
  readonly showResetPwd = signal(false);
  readonly devResetToken = signal<string | null>(null);
  readonly resetPwdDraft = signal('');

  readonly form = this.fb.nonNullable.group({
    email: [environment.prefillDemoLogin ? 'admin@company.com' : '', [Validators.required, Validators.email]],
    password: [environment.prefillDemoLogin ? 'Password@123' : '', [Validators.required, Validators.pattern(/\S/)]],
  });

  readonly forgotForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  readonly resetForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    token: ['', [Validators.required, Validators.minLength(6)]],
    newPassword: ['', [Validators.required, strongPasswordValidator]],
    confirmPassword: ['', [Validators.required]],
  });

  readonly resetStrength = computed(() => evaluatePasswordStrength(this.resetPwdDraft()));

  ngOnInit(): void {
    if (this.auth.isLoggedIn()) {
      this.router.navigate(['/dashboard']);
    }
  }

  switchMode(next: AuthViewMode): void {
    this.mode.set(next);
    if (next === 'forgot') {
      const currentEmail = this.form.controls.email.value.trim();
      this.forgotForm.patchValue({ email: currentEmail });
      this.devResetToken.set(null);
    } else if (next === 'reset') {
      const email = this.forgotForm.controls.email.value.trim() || this.form.controls.email.value.trim();
      this.resetForm.patchValue({ email });
    } else {
      this.devResetToken.set(null);
    }
  }

  onResetPasswordInput(value: string): void {
    this.resetPwdDraft.set(value);
  }

  applyDevToken(): void {
    const tok = this.devResetToken();
    if (tok) {
      this.resetForm.controls.token.setValue(tok);
    }
  }

  hasFieldError(field: 'email' | 'password'): boolean {
    const ctrl = this.form.controls[field];
    return Boolean(ctrl.invalid && (ctrl.touched || ctrl.dirty));
  }

  getFieldError(field: 'email' | 'password'): string {
    const ctrl = this.form.controls[field];
    if (!ctrl.errors) return '';
    if (field === 'email') {
      if (ctrl.errors['required']) return 'Email address is required.';
      if (ctrl.errors['email']) return 'Please enter a valid email address.';
    }
    if (field === 'password') {
      if (ctrl.errors['required'] || ctrl.errors['pattern']) return 'Password is required.';
    }
    return 'Invalid input.';
  }

  resetPasswordsMismatch(): boolean {
    const { newPassword, confirmPassword } = this.resetForm.getRawValue();
    return Boolean(confirmPassword && newPassword !== confirmPassword);
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const emailErr = this.getFieldError('email');
      const pwdErr = this.getFieldError('password');
      const message =
        emailErr && pwdErr
          ? 'Please enter both email address and password.'
          : emailErr || pwdErr || 'Please check your login credentials.';
      this.toast.error('Validation Error', message);
      return;
    }
    this.loading.set(true);
    try {
      const { email, password } = this.form.getRawValue();
      const user = await this.auth.login(email, password);
      this.toast.success('Welcome back!', `Signed in as ${user.name} (${user.roleName})`);
      this.router.navigate(['/dashboard']);
    } catch (err: unknown) {
      const httpErr = err as { status?: number; error?: { error?: string } };
      const msg =
        httpErr?.error?.error ||
        (httpErr?.status === 0 || (httpErr?.status && httpErr.status >= 502)
          ? 'Backend API is unreachable on port 3000. Check MySQL credentials in .env and run npm run dev.'
          : 'Invalid login credentials.');
      this.toast.error('Sign In Blocked', msg);
    } finally {
      this.loading.set(false);
    }
  }

  async onForgotSubmit(): Promise<void> {
    if (this.forgotForm.invalid) {
      this.forgotForm.markAllAsTouched();
      this.toast.error('Validation Error', 'Please enter a valid email address.');
      return;
    }

    this.loading.set(true);
    try {
      const { email } = this.forgotForm.getRawValue();
      const res = await this.auth.forgotPassword(email);
      this.toast.info('Reset Token Requested', res.message);
      this.devResetToken.set(res.devResetToken || null);
      this.resetForm.reset({
        email,
        token: '',
        newPassword: '',
        confirmPassword: '',
      });
      this.resetPwdDraft.set('');
      this.mode.set('reset');
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Could not initiate password reset.';
      this.toast.error('Reset Failed', msg);
    } finally {
      this.loading.set(false);
    }
  }

  async onResetSubmit(): Promise<void> {
    if (this.resetForm.invalid || this.resetPasswordsMismatch()) {
      this.resetForm.markAllAsTouched();
      const msg = this.resetPasswordsMismatch()
        ? 'New password and confirmation do not match.'
        : !this.resetStrength().isValid
          ? 'Please choose a stronger password that meets all requirements.'
          : 'Please fill in email, reset token, and new password.';
      this.toast.error('Validation Error', msg);
      return;
    }

    this.loading.set(true);
    try {
      const { email, token, newPassword } = this.resetForm.getRawValue();
      const res = await this.auth.resetPassword(email, token, newPassword);
      this.toast.success('Password Reset', res.message);
      this.form.patchValue({ email, password: '' });
      this.devResetToken.set(null);
      this.resetPwdDraft.set('');
      this.mode.set('login');
    } catch (err: unknown) {
      const msg = (err as { error?: { error?: string } })?.error?.error || 'Could not reset password.';
      this.toast.error('Reset Failed', msg);
    } finally {
      this.loading.set(false);
    }
  }
}
