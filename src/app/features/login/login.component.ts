import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { ToastService } from '../../core/services/toast.service';
import { environment } from '../../../environments/environment';
import { IconComponent } from '../../shared/components/icon/icon.component';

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

  readonly loading = signal(false);
  readonly showPwd = signal(false);

  readonly form = this.fb.nonNullable.group({
    email: [environment.prefillDemoLogin ? 'admin@company.com' : '', [Validators.required, Validators.email]],
    password: [environment.prefillDemoLogin ? 'Password@123' : '', [Validators.required, Validators.pattern(/\S/)]],
  });

  ngOnInit(): void {
    if (this.auth.isLoggedIn()) {
      this.router.navigate(['/dashboard']);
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
}

