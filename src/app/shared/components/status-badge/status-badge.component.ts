import { Component, input } from '@angular/core';

export type BadgeTone = 'success' | 'danger' | 'warning' | 'info' | 'primary' | 'neutral';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  template: `
    <span class="badge" [class]="'badge-' + tone()">
      @if (dot()) {
        <span class="badge-dot"></span>
      }
      {{ label() }}
    </span>
  `,
  styles: `
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 600;
      line-height: 1.2;
      white-space: nowrap;
      border: 1px solid transparent;
    }
    .badge-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
    }
    .badge-success {
      background: #ecfdf5;
      color: #047857;
      border-color: #a7f3d0;
    }
    .badge-danger {
      background: #fef2f2;
      color: #b91c1c;
      border-color: #fecaca;
    }
    .badge-warning {
      background: #fffbeb;
      color: #b45309;
      border-color: #fde68a;
    }
    .badge-info {
      background: #e0f2fe;
      color: #0369a1;
      border-color: #bae6fd;
    }
    .badge-primary {
      background: #eef2ff;
      color: #4338ca;
      border-color: #c7d2fe;
    }
    .badge-neutral {
      background: #f1f5f9;
      color: #475569;
      border-color: #cbd5e1;
    }
  `,
})
export class StatusBadgeComponent {
  readonly label = input.required<string>();
  readonly tone = input<BadgeTone>('neutral');
  readonly dot = input<boolean>(true);
}

