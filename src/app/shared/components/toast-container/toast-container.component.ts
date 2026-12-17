import { Component, inject } from '@angular/core';
import { ToastService } from '../../../core/services/toast.service';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [IconComponent],
  template: `
    <div class="toast-viewport" role="region" aria-label="Notifications">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast-card" [class]="'toast-' + toast.type" role="alert">
          <div class="toast-icon">
            @switch (toast.type) {
              @case ('success') { <app-icon name="check-circle" [size]="20" /> }
              @case ('error') { <app-icon name="alert-triangle" [size]="20" /> }
              @case ('warning') { <app-icon name="alert-triangle" [size]="20" /> }
              @case ('info') { <app-icon name="info" [size]="20" /> }
            }
          </div>
          <div class="toast-content">
            <div class="toast-title">{{ toast.title }}</div>
            @if (toast.message) {
              <div class="toast-message">{{ toast.message }}</div>
            }
          </div>
          <button
            type="button"
            class="toast-close"
            (click)="toastService.dismiss(toast.id)"
            aria-label="Dismiss notification"
          >
            <app-icon name="x" [size]="15" />
          </button>
          <div
            class="toast-progress"
            [style.animation-duration.ms]="toast.durationMs"
          ></div>
        </div>
      }
    </div>
  `,
  styles: `
    .toast-viewport {
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 9999;
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: min(390px, calc(100vw - 32px));
      pointer-events: none;
    }

    .toast-card {
      position: relative;
      overflow: hidden;
      pointer-events: auto;
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 16px;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(12px);
      border-radius: 14px;
      border: 1px solid var(--border);
      box-shadow: 0 16px 32px -8px rgba(15, 23, 42, 0.18);
      animation: toastSlideIn 0.24s cubic-bezier(0.21, 1.02, 0.73, 1);
    }

    .toast-icon {
      flex-shrink: 0;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .toast-success .toast-icon {
      background: #ecfdf5;
      color: #059669;
    }
    .toast-error .toast-icon {
      background: #fef2f2;
      color: #dc2626;
    }
    .toast-warning .toast-icon {
      background: #fffbeb;
      color: #d97706;
    }
    .toast-info .toast-icon {
      background: #eef2ff;
      color: #4f46e5;
    }

    .toast-content {
      flex: 1;
      min-width: 0;
    }

    .toast-title {
      font-weight: 700;
      font-size: 0.875rem;
      color: var(--text-main);
    }

    .toast-message {
      margin-top: 2px;
      font-size: 0.8125rem;
      color: var(--text-secondary);
      line-height: 1.4;
      word-break: break-word;
    }

    .toast-close {
      background: transparent;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      padding: 4px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      &:hover {
        background: var(--bg-hover);
        color: var(--text-main);
      }
    }

    .toast-progress {
      position: absolute;
      left: 0;
      bottom: 0;
      height: 3px;
      width: 100%;
      transform-origin: left;
      animation: shrinkBar linear forwards;
    }

    .toast-success .toast-progress { background: #10b981; }
    .toast-error .toast-progress { background: #ef4444; }
    .toast-warning .toast-progress { background: #f59e0b; }
    .toast-info .toast-progress { background: #4f46e5; }

    @keyframes toastSlideIn {
      from {
        opacity: 0;
        transform: translateX(24px) scale(0.97);
      }
      to {
        opacity: 1;
        transform: translateX(0) scale(1);
      }
    }

    @keyframes shrinkBar {
      from { transform: scaleX(1); }
      to { transform: scaleX(0); }
    }
  `,
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);
}

