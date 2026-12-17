import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { DemoAccount } from '../../core/models/types';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, IconComponent, StatusBadgeComponent],
  template: `
    <div class="login-page">
      <div class="hero-panel">
        <div class="hero-content">
          <div class="hero-badge">
            <app-icon name="sparkles" [size]="16" />
            <span>Angular 19 · Enterprise Admin Panel</span>
          </div>
          <h1>User, Location &amp; Dynamic Role Hierarchy</h1>
          <p class="hero-lead">
            Manage multi-tier sales and operations teams, city-to-location lead routing,
            downline-scoped visibility, and HR-verified portal ID activations.
          </p>

          <div class="feature-list">
            <div class="feature-item">
              <div class="f-icon"><app-icon name="git-branch" [size]="18" /></div>
              <div>
                <strong>Data-Driven Role Tree</strong>
                <span>Insert roles anywhere in the chain with automatic level recalculation.</span>
              </div>
            </div>
            <div class="feature-item">
              <div class="f-icon"><app-icon name="target" [size]="18" /></div>
              <div>
                <strong>City → Location Lead Routing</strong>
                <span>Operations users automatically see leads matching their mapped hub.</span>
              </div>
            </div>
            <div class="feature-item">
              <div class="f-icon"><app-icon name="shield-check" [size]="18" /></div>
              <div>
                <strong>HR Portal ID Verification</strong>
                <span>Managers request activation for downlines; HR approves with audit trail.</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="auth-panel">
        <div class="auth-card animate-in">
          <div class="auth-head">
            <h2>Sign in to NexusAdmin</h2>
            <p>Enter your credentials or choose a demo persona below.</p>
          </div>

          <form [formGroup]="form" (ngSubmit)="onSubmit()" class="login-form">
            <div class="field">
              <label for="login-email">Email Address</label>
              <input
                id="login-email"
                type="email"
                formControlName="email"
                placeholder="admin@company.com"
              />
            </div>

            <div class="field">
              <label for="login-pwd">Password</label>
              <div class="pwd-wrap">
                <input
                  id="login-pwd"
                  [type]="showPwd() ? 'text' : 'password'"
                  formControlName="password"
                  placeholder="Enter password"
                />
                <button type="button" class="eye-btn" (click)="showPwd.set(!showPwd())">
                  <app-icon [name]="showPwd() ? 'eye-off' : 'eye'" [size]="16" />
                </button>
              </div>
            </div>

            <button type="submit" class="btn btn-primary login-btn" [disabled]="loading()">
              @if (loading()) {
                Signing in...
              } @else {
                <app-icon name="lock" [size]="16" />
                Sign In
              }
            </button>
          </form>

          @if (accounts().length > 0) {
            <div class="demo-section">
              <div class="demo-title">
                <span>Quick Demo Sign-In</span>
                <code>Password&#64;123</code>
              </div>
              <div class="demo-grid">
                @for (acc of accounts(); track acc.id) {
                  <button
                    type="button"
                    class="demo-chip"
                    [class.inactive-chip]="!acc.isActive"
                    (click)="quickFill(acc)"
                    [title]="acc.isActive ? 'Click to sign in' : 'Inactive user (testing login block)'"
                  >
                    <div class="chip-top">
                      <strong>{{ acc.name }}</strong>
                      <app-status-badge
                        [label]="acc.roleName"
                        [tone]="acc.isAdmin ? 'primary' : acc.isHr ? 'success' : 'info'"
                        [dot]="false"
                      />
                    </div>
                    <div class="chip-sub">
                      {{ acc.email }}
                      @if (!acc.isActive) {
                        · <em>Inactive</em>
                      }
                    </div>
                  </button>
                }
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    .login-page {
      min-height: 100vh;
      display: grid;
      grid-template-columns: 1.05fr 1fr;
      background: var(--bg-app);
    }

    @media (max-width: 960px) {
      .login-page {
        grid-template-columns: 1fr;
      }
      .hero-panel {
        display: none !important;
      }
    }

    .hero-panel {
      background:
        radial-gradient(circle at 20% 20%, rgba(99, 102, 241, 0.35), transparent 45%),
        radial-gradient(circle at 80% 80%, rgba(14, 165, 233, 0.25), transparent 45%),
        #0f172a;
      color: #ffffff;
      padding: 56px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .hero-content {
      max-width: 500px;

      h1 {
        margin-top: 20px;
        font-size: 2.35rem;
        line-height: 1.15;
        font-weight: 800;
      }
    }

    .hero-badge {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 14px;
      border-radius: 999px;
      background: rgba(99, 102, 241, 0.2);
      border: 1px solid rgba(129, 140, 248, 0.35);
      color: #c7d2fe;
      font-size: 0.78rem;
      font-weight: 600;
    }

    .hero-lead {
      margin-top: 16px;
      color: #94a3b8;
      font-size: 1rem;
      line-height: 1.65;
    }

    .feature-list {
      margin-top: 34px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .feature-item {
      display: flex;
      gap: 14px;
      align-items: flex-start;

      strong {
        display: block;
        font-size: 0.94rem;
        color: #f8fafc;
      }

      span {
        font-size: 0.84rem;
        color: #94a3b8;
      }
    }

    .f-icon {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.12);
      color: #818cf8;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .auth-panel {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 32px 24px;
      overflow-y: auto;
    }

    .auth-card {
      width: min(520px, 100%);
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 20px;
      box-shadow: var(--shadow-md);
      padding: 32px;
    }

    .auth-head {
      margin-bottom: 22px;

      h2 {
        font-size: 1.5rem;
        font-weight: 800;
      }

      p {
        margin: 6px 0 0;
        color: var(--text-muted);
      }
    }

    .login-form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;

      label {
        font-size: 0.82rem;
        font-weight: 600;
      }

      input {
        width: 100%;
        padding: 11px 13px;
        border: 1px solid var(--border-strong);
        border-radius: var(--radius-sm);
        font-size: 0.9rem;
        outline: none;

        &:focus {
          border-color: var(--primary);
          box-shadow: 0 0 0 3px var(--primary-ring);
        }
      }
    }

    .pwd-wrap {
      position: relative;
      input { padding-right: 42px; }
    }

    .eye-btn {
      position: absolute;
      right: 8px;
      top: 50%;
      transform: translateY(-50%);
      background: transparent;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      padding: 6px;
    }

    .login-btn {
      width: 100%;
      padding: 12px 18px;
      margin-top: 4px;
    }

    .demo-section {
      margin-top: 26px;
      padding-top: 20px;
      border-top: 1px solid var(--border);
    }

    .demo-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
      font-size: 0.78rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);

      code {
        font-family: var(--font-mono);
        background: var(--bg-subtle);
        padding: 2px 8px;
        border-radius: 6px;
        border: 1px solid var(--border);
        color: var(--text-main);
        text-transform: none;
      }
    }

    .demo-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      max-height: 230px;
      overflow-y: auto;
      padding-right: 2px;
    }

    @media (max-width: 520px) {
      .demo-grid {
        grid-template-columns: 1fr;
      }
    }

    .demo-chip {
      text-align: left;
      padding: 9px 11px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: 10px;
      cursor: pointer;
      transition: all 0.14s ease;

      &:hover {
        background: var(--primary-soft);
        border-color: #c7d2fe;
      }

      &.inactive-chip {
        opacity: 0.72;
        border-style: dashed;
      }
    }

    .chip-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;

      strong {
        font-size: 0.78rem;
        color: var(--text-main);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }

    .chip-sub {
      margin-top: 3px;
      font-size: 0.72rem;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `,
})
export class LoginComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly loading = signal(false);
  readonly showPwd = signal(false);
  readonly accounts = signal<DemoAccount[]>([]);

  readonly form = this.fb.nonNullable.group({
    email: ['admin@company.com', [Validators.required, Validators.email]],
    password: ['Password@123', [Validators.required]],
  });

  async ngOnInit(): Promise<void> {
    if (this.auth.isLoggedIn()) {
      this.router.navigate(['/dashboard']);
      return;
    }
    try {
      const res = await this.auth.getDemoAccounts();
      this.accounts.set(res.accounts);
    } catch {
      // ignore if backend starting
    }
  }

  async quickFill(acc: DemoAccount): Promise<void> {
    this.form.patchValue({ email: acc.email, password: 'Password@123' });
    await this.onSubmit();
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

