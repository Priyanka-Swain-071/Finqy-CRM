import { Component, inject } from '@angular/core';
import { ModalService } from '../../../core/services/modal.service';
import { IconComponent } from '../icon/icon.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [IconComponent, StatusBadgeComponent],
  template: `
    @if (modalService.dialog(); as dlg) {
      <div class="dialog-backdrop" (click)="modalService.close(false)">
        <div class="dialog-box animate-in" (click)="$event.stopPropagation()">
          <div class="dialog-header">
            <div class="dialog-icon" [class]="'icon-' + (dlg.variant || 'primary')">
              <app-icon
                [name]="dlg.variant === 'danger' || dlg.variant === 'warning' ? 'alert-triangle' : 'info'"
                [size]="22"
              />
            </div>
            <div>
              <h3>{{ dlg.title }}</h3>
              <p>{{ dlg.message }}</p>
            </div>
          </div>

          @if (dlg.blockingUsers && dlg.blockingUsers.length > 0) {
            <div class="blocking-panel">
              <div class="blocking-title">
                Mapped Users Blocking This Action ({{ dlg.blockingUsers.length }})
              </div>
              <div class="blocking-list">
                @for (u of dlg.blockingUsers; track u.id) {
                  <div class="blocking-item">
                    <div>
                      <div class="user-name">{{ u.name }}</div>
                      <div class="user-email">{{ u.email }}</div>
                    </div>
                    <div class="user-meta">
                      @if (u.roleName) {
                        <app-status-badge [label]="u.roleName" tone="primary" [dot]="false" />
                      }
                      <app-status-badge
                        [label]="u.isActive === false ? 'Inactive' : 'Active'"
                        [tone]="u.isActive === false ? 'neutral' : 'success'"
                      />
                    </div>
                  </div>
                }
              </div>
            </div>
          }

          <div class="dialog-actions">
            @if (!dlg.alertOnly) {
              <button type="button" class="btn btn-secondary" (click)="modalService.close(false)">
                {{ dlg.cancelText || 'Cancel' }}
              </button>
            }
            <button
              type="button"
              class="btn"
              [class.btn-danger]="dlg.variant === 'danger'"
              [class.btn-primary]="dlg.variant !== 'danger'"
              (click)="modalService.close(true)"
            >
              {{ dlg.confirmText || 'Confirm' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .dialog-backdrop {
      position: fixed;
      inset: 0;
      z-index: 9500;
      background: rgba(15, 23, 42, 0.55);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }

    .dialog-box {
      width: min(500px, 100%);
      background: var(--bg-surface);
      border-radius: var(--radius-lg);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-lg);
      padding: 24px;
    }

    .dialog-header {
      display: flex;
      gap: 14px;
      align-items: flex-start;

      h3 {
        font-size: 1.1rem;
        font-weight: 700;
        color: var(--text-main);
      }

      p {
        margin: 6px 0 0;
        color: var(--text-secondary);
        font-size: 0.9rem;
        line-height: 1.5;
      }
    }

    .dialog-icon {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;

      &.icon-primary { background: var(--primary-soft); color: var(--primary); }
      &.icon-warning { background: var(--warning-soft); color: var(--warning); }
      &.icon-danger { background: var(--danger-soft); color: var(--danger); }
    }

    .blocking-panel {
      margin-top: 18px;
      background: #fff5f5;
      border: 1px solid var(--danger-border);
      border-radius: var(--radius-md);
      padding: 12px;
    }

    .blocking-title {
      font-size: 0.78rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--danger);
      margin-bottom: 8px;
    }

    .blocking-list {
      max-height: 210px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .blocking-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 10px;
      background: #ffffff;
      border-radius: 8px;
      border: 1px solid #fee2e2;
    }

    .user-name {
      font-weight: 600;
      font-size: 0.85rem;
      color: var(--text-main);
    }

    .user-email {
      font-size: 0.76rem;
      color: var(--text-muted);
    }

    .user-meta {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .dialog-actions {
      margin-top: 22px;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
    }
  `,
})
export class ConfirmDialogComponent {
  readonly modalService = inject(ModalService);
}

