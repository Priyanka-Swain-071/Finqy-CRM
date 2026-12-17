import { TestBed } from '@angular/core/testing';
import { ConfirmDialogComponent } from './confirm-dialog.component';
import { ModalService } from '../../../core/services/modal.service';

describe('ConfirmDialogComponent', () => {
  let modalService: ModalService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ConfirmDialogComponent],
    }).compileComponents();

    modalService = TestBed.inject(ModalService);
  });

  it('should render nothing when no dialog is active', () => {
    const fixture = TestBed.createComponent(ConfirmDialogComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.dialog-backdrop')).toBeNull();
  });

  it('should render dialog content and resolve true on confirm button click', async () => {
    const fixture = TestBed.createComponent(ConfirmDialogComponent);
    const promise = modalService.confirm({
      title: 'Deactivate User?',
      message: 'User will lose access.',
      confirmText: 'Deactivate',
      variant: 'danger',
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h3')?.textContent?.trim()).toBe('Deactivate User?');
    const dangerBtn = el.querySelector('.btn-danger') as HTMLButtonElement;
    expect(dangerBtn.textContent?.trim()).toBe('Deactivate');

    dangerBtn.click();
    fixture.detectChanges();
    expect(await promise).toBeTrue();
    expect(el.querySelector('.dialog-backdrop')).toBeNull();
  });

  it('should render blocking users and hide cancel button in alertOnly mode', async () => {
    const fixture = TestBed.createComponent(ConfirmDialogComponent);
    const promise = modalService.alertBlocking('Cannot Deactivate', 'Mapped users exist.', [
      { id: 1, name: 'Ravi Kumar', email: 'ravi@company.com', roleName: 'RTO', isActive: true },
    ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.btn-secondary')).toBeNull();
    expect(el.querySelector('.user-name')?.textContent?.trim()).toBe('Ravi Kumar');

    (el.querySelector('.btn-danger') as HTMLButtonElement).click();
    expect(await promise).toBeTrue();
  });
});
