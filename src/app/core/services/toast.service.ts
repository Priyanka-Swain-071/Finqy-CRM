import { Injectable, signal } from '@angular/core';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: number;
  type: ToastType;
  title: string;
  message: string;
  durationMs: number;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  readonly toasts = signal<ToastItem[]>([]);

  show(type: ToastType, title: string, message = '', durationMs = 4500): void {
    const id = this.nextId++;
    const toast: ToastItem = { id, type, title, message, durationMs };
    this.toasts.update((list) => [toast, ...list].slice(0, 5));

    if (durationMs > 0) {
      setTimeout(() => this.dismiss(id), durationMs);
    }
  }

  success(title: string, message = '', durationMs = 4000): void {
    this.show('success', title, message, durationMs);
  }

  error(title: string, message = '', durationMs = 6000): void {
    this.show('error', title, message, durationMs);
  }

  warning(title: string, message = '', durationMs = 5000): void {
    this.show('warning', title, message, durationMs);
  }

  info(title: string, message = '', durationMs = 4500): void {
    this.show('info', title, message, durationMs);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }
}

