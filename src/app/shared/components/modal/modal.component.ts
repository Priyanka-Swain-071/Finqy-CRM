import { Component, HostListener, input, output } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-modal',
  standalone: true,
  imports: [IconComponent],
  template: `
    @if (open()) {
      <div class="modal-backdrop" (click)="closeOnBackdrop() && closed.emit()">
        <div
          class="modal-container animate-in"
          [class]="'modal-' + size()"
          (click)="$event.stopPropagation()"
          role="dialog"
          aria-modal="true"
        >
          <div class="modal-header">
            <div>
              <h3 class="modal-title">{{ title() }}</h3>
              @if (subtitle()) {
                <p class="modal-subtitle">{{ subtitle() }}</p>
              }
            </div>
            <button type="button" class="modal-close" (click)="closed.emit()" aria-label="Close modal">
              <app-icon name="x" [size]="18" />
            </button>
          </div>
          <div class="modal-body">
            <ng-content />
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 9000;
      background: rgba(15, 23, 42, 0.52);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 18px;
      overflow-y: auto;
    }

    .modal-container {
      background: var(--bg-surface);
      border-radius: var(--radius-lg);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-lg);
      width: 100%;
      max-height: calc(100vh - 36px);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .modal-sm { max-width: 440px; }
    .modal-md { max-width: 600px; }
    .modal-lg { max-width: 780px; }
    .modal-xl { max-width: 980px; }

    .modal-header {
      padding: 18px 24px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      background: var(--bg-subtle);
    }

    .modal-title {
      font-size: 1.125rem;
      font-weight: 700;
      color: var(--text-main);
    }

    .modal-subtitle {
      margin: 4px 0 0;
      font-size: 0.84rem;
      color: var(--text-muted);
    }

    .modal-close {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      width: 34px;
      height: 34px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--text-secondary);
      cursor: pointer;
      transition: all 0.15s ease;

      &:hover {
        background: var(--bg-hover);
        color: var(--text-main);
      }
    }

    .modal-body {
      padding: 22px 24px;
      overflow-y: auto;
    }
  `,
})
export class ModalComponent {
  readonly open = input<boolean>(false);
  readonly title = input<string>('');
  readonly subtitle = input<string>('');
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');
  readonly closeOnBackdrop = input<boolean>(true);
  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open()) {
      this.closed.emit();
    }
  }
}

