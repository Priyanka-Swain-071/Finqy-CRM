import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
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
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly loading = signal(false);
  readonly showPwd = signal(false);

  readonly form = this.fb.nonNullable.group({
    email: ['admin@company.com', [Validators.required, Validators.email]],
    password: ['Password@123', [Validators.required]],
  });

  ngOnInit(): void {
    if (this.auth.isLoggedIn()) {
      this.router.navigate(['/dashboard']);
    }
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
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

