import { Injectable, signal } from '@angular/core';

export interface BlockingUserInfo {
  id: number;
  name: string;
  email: string;
  roleName?: string;
  isActive?: boolean;
}

export interface ConfirmDialogConfig {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'primary' | 'danger' | 'warning';
  blockingUsers?: BlockingUserInfo[];
  alertOnly?: boolean;
}

interface ActiveDialogState extends ConfirmDialogConfig {
  resolve: (confirmed: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class ModalService {
  readonly dialog = signal<ActiveDialogState | null>(null);

  confirm(config: ConfirmDialogConfig): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      this.dialog.set({
        confirmText: 'Confirm',
        cancelText: 'Cancel',
        variant: 'primary',
        alertOnly: false,
        ...config,
        resolve,
      });
    });
  }

  alertBlocking(title: string, message: string, blockingUsers: BlockingUserInfo[] = []): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      this.dialog.set({
        title,
        message,
        confirmText: 'Understood',
        variant: 'danger',
        blockingUsers,
        alertOnly: true,
        resolve,
      });
    });
  }

  close(result: boolean): void {
    const active = this.dialog();
    if (active) {
      this.dialog.set(null);
      active.resolve(result);
    }
  }
}

