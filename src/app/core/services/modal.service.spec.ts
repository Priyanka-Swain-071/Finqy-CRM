import { TestBed } from '@angular/core/testing';
import { ModalService } from './modal.service';

describe('ModalService', () => {
  let service: ModalService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ModalService);
  });

  it('should start with no active dialog', () => {
    expect(service.dialog()).toBeNull();
  });

  it('should open a confirm dialog with default options and resolve true on confirm', async () => {
    const promise = service.confirm({
      title: 'Delete item?',
      message: 'This action cannot be undone.',
    });

    const state = service.dialog();
    expect(state).not.toBeNull();
    expect(state?.title).toBe('Delete item?');
    expect(state?.confirmText).toBe('Confirm');
    expect(state?.cancelText).toBe('Cancel');
    expect(state?.variant).toBe('primary');
    expect(state?.alertOnly).toBeFalse();

    service.close(true);

    expect(service.dialog()).toBeNull();
    expect(await promise).toBeTrue();
  });

  it('should resolve false when cancelled', async () => {
    const promise = service.confirm({
      title: 'Deactivate?',
      message: 'Confirm deactivation.',
      variant: 'danger',
    });

    service.close(false);
    expect(await promise).toBeFalse();
  });

  it('should open an alertBlocking dialog with blocking users list', async () => {
    const blockingUsers = [
      { id: 1, name: 'Alice', email: 'alice@company.com', roleName: 'Sales Exec', isActive: true },
    ];
    const promise = service.alertBlocking('Blocked', 'Users are mapped here.', blockingUsers);

    const state = service.dialog();
    expect(state?.alertOnly).toBeTrue();
    expect(state?.variant).toBe('danger');
    expect(state?.confirmText).toBe('Understood');
    expect(state?.blockingUsers).toEqual(blockingUsers);

    service.close(true);
    expect(await promise).toBeTrue();
  });

  it('should safely ignore close() when no dialog is active', () => {
    expect(() => service.close(false)).not.toThrow();
    expect(service.dialog()).toBeNull();
  });
});
